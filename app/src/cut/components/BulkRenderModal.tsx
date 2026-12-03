/**
 * Bulk export dialog — a queue in front of FFmpeg.
 *
 *   • CANCEL is always live while a batch runs, and kills the clip currently being written.
 *   • CLOSE and X are never disabled. Closing does not stop anything — the batch keeps running and the
 *     dialog reopens onto the live queue. The store's `renderJobs` / `renderPhase` are mirrored so the rest
 *     of the app can show that a job is in flight.
 *   • FFmpeg writes each clip straight into the output folder, so cancelling half way keeps the clips
 *     already finished; restarting picks up the rest.
 *   • A failed clip is reported with FFmpeg's own message on its own row and can be retried on its own.
 *     It never stops the queue.
 *
 * The settings column offers only what genuinely changes the output of a cut — cut mode, container,
 * concurrency, output folder, manifest — plus an honest note about what each costs (a stream copy has no
 * opinion about bitrate, resolution or FPS: the clip is the source's own bytes).
 *
 * The queue shows the *resolved filenames* before anything runs, because that is the moment a name
 * collision or an illegal character can still be fixed in the spreadsheet.
 *
 *   • The primary button never presents a dead end (`resolvePrimary`): a blocker either becomes the
 *     button that fixes it (a missing folder turns CUT into CHOOSE_FOLDER) or is spelled out on screen
 *     beside the footer. On a build that cannot cut, EXPORT_SCRIPT *is* the primary action.
 *   • The overlay and music lanes reach the file: the plan resolves each clip's attachments into the
 *     engine's `ClipAddIns`, the queue marks the clips that will be re-encoded because of them, and
 *     anything that cannot be burned in is named with its reason instead of quietly missing from the
 *     output.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNhipKhiHien } from '../../hooks/useNhipKhiHien';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileJson,
  FileText,
  Film,
  Folder,
  Gauge,
  Layers,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { lopPhuHienThi, nhacNgheDuoc, trackKhoa } from '../core/track';
import { quaHetFileBroll, vaCatVeHetFile } from '../core/doDaiBroll';
import { useStore } from '../store/useStore';
import { uncutMasterBars } from '../core/segmentQueries';
import { mergeOrderOf, pendingSegments, segmentFingerprint } from '../core/fingerprint';
import { dinhDanhBamMat, dinhDanhDongDau } from '../core/banDoc';
import { useDinhDanhBamMat } from '../store/dinhDanhBamMat';
// Luật giao nhau add-in — digest cho fingerprint đóng băng của lô.
import { addInsDigestOf, attachedAddInIds } from '../core/addInCoverage';
import {
  beginBatch,
  buildExportPlan,
  buildExportScript,
  cancelActiveBatch,
  describeSaveOutcome,
  endBatch,
  formatThroughput,
  runBulkExport,
  saveTextFile,
  selectOutputFolder,
} from '../services/mediaExportService';
import { notify } from '../host';
import type { AddInLibrary, ExportPlan, ExportPlanItem } from '../services/mediaExportService';
// Ô ảnh của hàng xuất đi CHUNG một đường với ô ảnh thẻ timeline — xem `OAnhHangXuat`.
import { useSegmentThumbnail } from '../services/thumbnailService';
import { engine, hardwareEncoder, isDesktop, nativeFfmpegStatus } from '../engine';
// Giao diện in ra ĐÚNG cờ chất lượng argv mang, chứ không chép lại luật chọn cờ. `epNenLai` — MỘT câu
// trả lời cho «ba ô này có ép clip nén lại không», dùng chung với `mediaExportService` và `buildCutArgs`;
// giao diện không được có bản chép thứ hai của luật ấy.
import { coChatLuongThuc, epNenLai, tiengVomPhaiHa } from '../engine/ffmpegArgs';
import { muoiBitHieuLuc, nhanMauNguon } from '../engine/mauNguon';
import type { HwEncoder } from '../engine/ffmpegArgs';
import { formatDuration, formatTimecode } from '../core/timecode';
import type { FpsRa, JobStatus, KhoHinhRa, ProbeResult, RenderJob, RenderSettings } from '../core/types';
// MỘT thang dung lượng cho cả ba workspace (chia 1000, đúng thang Finder in ra) — xem header file.
import { formatBytes } from '../../lib/formatBytes';
import type { ExportProgress } from '../types';
import { useT } from '../../lib/i18n';
import type { TFunction } from '../../lib/i18n';
import {
  Button,
  Callout,
  Card,
  Chip,
  DialogHeading,
  DialogShell,
  Disclosure,
  Field,
  IconButton,
  InfoDot,
  ListRow,
  ProgressBar,
  Select,
  StatRow,
  Toolbar,
} from './ui';

/**
 * How much faster than realtime a stream copy runs.
 *
 * Measured on the studio's own master (6,965,640,828 bytes, 2160x3840, 30 fps): 21 clips written
 * sequentially in 33 seconds, 6.7 GB, about 203 MB/s — 63x realtime. Quoted at 60 so the estimate
 * reads as a floor rather than a promise. This number is bounded by the disk, not the CPU, which is
 * the whole answer to "find a faster engine": copying bytes is already as fast as the hardware goes.
 */
const COPY_SPEED_X = 60;

/**
 * How fast a re-encode runs **on the CPU**, measured with the exact vector the app emits
 * (`libx264 -crf 20 -preset medium`): 20 s of this studio's 4K vertical master took 34.59 s of wall
 * clock, 0.58x realtime at 633% CPU. A constant cannot be right for every source; this one is right for
 * 4K vertical, which is what this studio shoots, and wrong in the safe direction for anything smaller.
 */
const SOFTWARE_PRECISE_SPEED_X = 0.58;

/**
 * The same measurement with the work handed to the machine's media chip instead.
 *
 * `h264_videotoolbox` on the studio's master: 60 s of source in 32.8 s, 1.83x realtime, 126% CPU —
 * against libx264's 82.2 s for the same 60 s. Quoted at 1.75 rather than 1.83 for the same reason the copy
 * figure is quoted at 60 rather than 63: the estimate should be a floor.
 *
 * Two constants, not one: which applies depends on whether this machine's FFmpeg actually carries a
 * hardware encoder, and that is asked at runtime — a single number would be wrong by 3x for one
 * population.
 */
const HARDWARE_PRECISE_SPEED_X = 1.75;

/**
 * Below this many times realtime, a finished batch is reported as having re-encoded.
 *
 * A copy cannot run this slowly and a software re-encode cannot run this fast, so one measured
 * number separates them with no guessing. The point is that the operator never again spends
 * twenty-six minutes without being told which of the two they are watching.
 */
const SLOW_RUN_SPEED_X = 5;

/**
 * Progress events are coalesced into one React commit at this interval: with four concurrent cuts FFmpeg
 * still reports several updates a second, and one commit per tick per clip re-renders the whole queue for
 * nothing.
 */
const PROGRESS_FLUSH_MS = 150;

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/*
 * The action buttons in this dialog carry `className="text-label"` directly — the design's one uppercase
 * label size (11px / 600 / 0.08em). That is safe only because `ui/cn.ts` registers the type tokens as
 * font sizes: stock tailwind-merge files a bare theme name under TEXT COLOUR, letting <Button>'s own size
 * survive alongside it.
 */

/** What a queue row is doing. `ExportProgress.status` has no `cancelled`, so it is derived here. */
type RowStatus = 'idle' | 'queued' | 'rendering' | 'completed' | 'failed' | 'cancelled';

type ResultTone = 'ok' | 'warn' | 'error';

interface RunResult {
  tone: ResultTone;
  message: string;
  /**
   * ĐUÔI KỸ THUẬT CỦA BĂNG-RÔN KẾT QUẢ — đường dẫn manifest.json và đường dẫn file log, gập sau «Technical
   * details»: câu «đã ghi N clip vào …» là tin, hai đường dẫn tuyệt đối thì không.
   *
   * ⚠ CHỈ ĐUÔI LÀNH TÍNH XUỐNG ĐÂY. Manifest KHÔNG ghi được, manifest CŨ còn sót lại, log KHÔNG ghi được —
   * cả ba là cảnh báo có hậu quả và ở lại `message`, hiện thường trực. Không gập một cảnh báo cho giao diện
   * sạch hơn.
   */
  detail?: string;
}

/** What the one primary button in the footer does right now. */
type PrimaryKind = 'cancel' | 'script' | 'confirm' | 'folder' | 'custom' | 'cut' | 'blocked';

interface PrimaryAction {
  kind: PrimaryKind;
  /**
   * One sentence shown ON SCREEN above the footer — never only in a `title`, which a non-technical
   * operator has no reason to hover for.
   */
  note?: string;
}

interface PrimaryInput {
  rendering: boolean;
  canCut: boolean;
  canChooseDir: boolean;
  limitation?: string;
  hasSource: boolean;
  planReady: boolean;
  issuesHandled: boolean;
  cutConfirmed: boolean;
  /** True only once the host has been asked and answered "no ffmpeg here". */
  ffmpegMissing: boolean;
  /** F2: câu «tiếng vòm không giữ được ở N file» — có ⇒ chặn tới khi người dựng chọn hạ stereo. */
  vomNote?: string | null;
  outputDir: string;
  clipCount: number;
  customCount: number;
  cutCompleted: boolean;
}

/**
 * The primary button, in one function, with one rule: **never present a dead end.**
 *
 * A disabled button with no visible reason is indistinguishable from a broken app (a `title` attribute is
 * invisible to the person who needs it). If one click inside this dialog can resolve the blocker, the
 * primary button *becomes* that click — a missing output folder turns CUT into CHOOSE_FOLDER. If the fix
 * is somewhere else (no video loaded, nothing marked KEEP), the reason is stated on screen in plain
 * English, next to the button that is not working.
 */
function resolvePrimary(input: PrimaryInput, t: TFunction): PrimaryAction {
  if (input.rendering) return { kind: 'cancel' };

  if (!input.planReady) {
    return {
      kind: 'blocked',
      note: input.hasSource
        ? t('Nothing is marked KEEP, so there is nothing to write. Tick at least one clip on the timeline, or import the shooting log.')
        : t('No source video is loaded, and no clip is marked KEEP. Load the master with Open video, then import the log.'),
    };
  }

  /**
   * CONFIRM comes FIRST, on every build. The only caller of `setCutConfirmed(true)` in the app is the
   * `confirm` button below; if `!canCut` returned `script` before this branch, `cutConfirmed` could never
   * become true in the browser and the pipeline bar would be pinned short of RENDER forever. The script IS
   * that build's cut, so the list has to be reviewable before it there too.
   */
  if (!input.cutConfirmed) {
    if (!input.issuesHandled) {
      return {
        kind: 'blocked',
        note: t('The imported log has blocking issues. Read them above and tick the box to export the clips that can still be cut.'),
      };
    }
    return {
      kind: 'confirm',
      note: t('Check the filenames on the right first. Confirming only accepts the list - nothing is written yet.'),
    };
  }

  /* F2 — HẠ KÊNH LÀ LỰA CHỌN TƯỜNG MINH: tiếng vòm không giữ được (trộn nhạc / tiếng B-roll, reel chuẩn hoá, lượt cuối
     của reel) ⇒ chặn, nói lối ra ngay cạnh nút (cả đường script: nó chạy CÙNG argv); bật «Hạ tiếng vòm về stereo» hay gỡ thứ trộn là mở. */
  if (input.vomNote) return { kind: 'blocked', note: input.vomNote };

  // The web build cannot spawn FFmpeg, so the script IS its export - not a secondary way out.
  if (!input.canCut) {
    if (!input.hasSource) {
      return {
        kind: 'blocked',
        note: t('No source video is loaded. The script needs the master it cuts from - load it with Open video first.'),
      };
    }
    return {
      kind: 'script',
      note:
        (input.limitation ?? t('This build cannot cut video.')) +
        ' ' +
        t('Export script saves these exact cuts as a file you run on a machine with FFmpeg.'),
    };
  }

  if (!input.hasSource) {
    return {
      kind: 'blocked',
      note: t('No source video is loaded. The cut points mean nothing without the file they point into - load the master with Open video.'),
    };
  }

  // Checked after the list has been confirmed, so a studio without FFmpeg can still review the cut
  // list and take the script away. Pressing CUT here would produce a queue of red rows saying "No
  // such file", which is a worse dead end than a button that explains itself.
  if (input.ffmpegMissing) {
    return {
      kind: 'blocked',
      note: t('FFmpeg was not found on this machine, so nothing can be cut. Install it (macOS: brew install ffmpeg), restart the app - or use Export script and run the cuts where FFmpeg is.'),
    };
  }

  if (!input.outputDir) {
    if (!input.canChooseDir) {
      return {
        kind: 'blocked',
        note: t('This build cannot write into a folder you choose. Use Export script and run the file next to the source video.'),
      };
    }
    return {
      kind: 'folder',
      note: t('{count} clip(s) are ready and have nowhere to go yet. Choose the folder to write them into.', {
        count: input.clipCount,
      }),
    };
  }

  if (input.cutCompleted && input.customCount > 0) {
    return {
      kind: 'custom',
      note: t('{count} clip(s) changed since the last cut. Only those are written again - the rest keep the files they have.', {
        count: input.customCount,
      }),
    };
  }

  return {
    kind: 'cut',
    note: t('{count} clip(s) into {dir}', { count: input.clipCount, dir: input.outputDir }),
  };
}

/** Maps the service's per-clip status onto the store's job status for the rest of the app. */
function toJobStatus(status: ExportProgress['status']): JobStatus {
  switch (status) {
    case 'rendering':
      return 'running';
    case 'completed':
      return 'done';
    case 'failed':
      return 'failed';
    default:
      return 'pending';
  }
}

/**
 * Names that a partial re-run would change.
 *
 * `buildFileNames` de-duplicates within the list it is given, so re-running a subset can hand a clip the
 * name that a *different, already written* clip holds — `X_2.mp4` becomes `X.mp4` and overwrites it.
 * Retry therefore compares the subset's names against the full plan's and refuses rather than quietly
 * clobbering a finished file. (A task filter on `runBulkExport` would make this check unnecessary.)
 */
function namesChangedBySubset(full: ExportPlan, subset: ExportPlan): string[] {
  const expected = new Map(full.items.map((item) => [item.segmentId, item.fileName]));
  const changed: string[] = [];
  for (const item of subset.items) {
    const before = expected.get(item.segmentId);
    if (before && before !== item.fileName) changed.push(`${before} -> ${item.fileName}`);
  }
  return changed;
}

/**
 * Ô ẢNH NHỎ CỦA MỘT HÀNG TRONG DANH SÁCH XUẤT — ĐÚNG clip ấy (đúng nguồn, đúng đoạn cắt), để nhận diện.
 *
 * DÙNG LẠI ĐÚNG ĐƯỜNG CỦA TIMELINE, KHÔNG ĐẺ ĐƯỜNG THỨ HAI. `services/thumbnailService.ts` có đủ: một
 * worker `<video>` duy nhất, hàng chờ một luồng, cache LRU 200 ô ở RAM khoá theo
 * `${đường dẫn nguồn}|${giây bắt đầu}`, `revokeObjectURL` khi bị đuổi. Khoá là (nguồn, giây) chứ không
 * phải id clip, nên ô ảnh của hàng này và của thẻ cùng clip trên timeline là MỘT mục cache. Một đường
 * sinh ảnh thứ hai là mở lại hai cái bẫy: hai pipeline `<video>` cùng giữ master 6,5 GB (sự cố sập app),
 * và ô ảnh không ai nhả (`check:cut:thumbnail` đếm tạo == thu hồi).
 *
 * BA THAM SỐ NGUYÊN THUỶ, KHÔNG PHẢI MỘT OBJECT `{url, path}` — cùng luật `check:selectors` mà
 * `SegmentCard` đang giữ; xem chú thích trên `useSegmentThumbnail`.
 *
 * `path` + `start` LẤY TỪ CHÍNH `ExportPlanItem`, tức từ thứ sẽ đi vào lệnh ffmpeg: `inputPath` (vắng =
 * nguồn chính, đúng quy ước fallback của plan) và `start` (điểm vào TRONG FILE NGUỒN). Nhờ đó ô ảnh không
 * thể lệch khỏi clip sắp ghi ra. Item GỘP mang nguồn + `start` của mảnh ĐẦU — đúng khung mở đầu của file
 * sẽ ghi.
 *
 * `object-contain` chứ không `object-cover`: studio quay DỌC 9:16, và một ô cắt giữa khung dọc thì mọi
 * clip trông như nhau (xem `CANH_DAI` bên thumbnailService). Thà có hai dải trống hai bên còn hơn ba hàng
 * nhìn giống hệt nhau.
 */
const OAnhHangXuat: React.FC<{
  url: string;
  path: string;
  start: number;
  floorSec: number;
  index: number;
  /**
   * ĐỘ DÀI CLIP, ĐẶT NGAY TRÊN Ô ẢNH: ở đó nó không tranh chỗ với trạng thái của hàng (chip DONE chiếm ổ
   * phải khi lô chạy xong), và đó cũng là chỗ mắt tìm nó (mọi trình phát video đặt ở đấy).
   */
  doDai: string;
}> = ({ url, path, start, floorSec, index, doDai }) => {
  const anh = useSegmentThumbnail(url, path, start, floorSec, Boolean(url && path));
  return (
    <span className="flex items-start gap-2">
      {/* Số thứ tự phát ở cột trái, ngoài ô ảnh: nó là thứ tự của manifest và của tiền tố tên file, không
          phải một nhãn trang trí. `ink-mute` (bậc 5): metadata phụ, không phải nội dung. */}
      <span className="inline-flex h-20 w-5 items-center justify-end text-mono-sm tabular-nums text-ink-mute">
        {index}
      </span>
      {/*
        SÂN ẢNH 64 RỘNG × 80 CAO — SÂN ĐỨNG, vì studio quay 9:16: với `object-contain` (xem lý do ở trên) khung
        dọc được 45 × 80, khung ngang 64 × 36. Một sân vuông 64 chỉ cho khung dọc 36 × 64 — đúng thứ hình studio
        này quay nhiều nhất lại được ít px nhất; một sân thấp hơn thì khung dọc nhỏ hơn một icon và các hàng nhìn
        giống hệt nhau.

        BỀ NGANG CỐ ĐỊNH 64 cho MỌI hàng, không co theo tỉ lệ từng clip: bề ngang ô ảnh là mép trái của tên
        clip, và các hàng phải canh thẳng.
      */}
      <span
        className="relative inline-flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-control bg-sunken"
        data-thumb-key={`${path}|${start.toFixed(2)}`}
      >
        {anh ? (
          <img src={anh} alt="" className="h-full w-full object-contain" />
        ) : (
          /* Chưa có ảnh (đang giải mã, hoặc khung đầu đen thật) — một ô rỗng có hình dạng, không
             phải một khoảng trống nhảy chỗ khi ảnh về. */
          <Film className="size-5 text-ink-mute" aria-hidden="true" />
        )}
        {/* `bg-black/70 text-white` là một trong RẤT ÍT chỗ không dùng token màu, cùng lý do đã
            ghi ở `CropOverlay`/`CanvasSky`: huy hiệu này nằm TRÊN một khung hình, và khung hình
            thì màu gì cũng có. `bg-ink/70` sẽ ĐẢO thành sáng ở dark mode, tức mất tương phản ở
            đúng theme studio đang dùng. */}
        <span
          data-badge-dodai=""
          className="pointer-events-none absolute right-0.5 bottom-0.5 rounded-control bg-black/70 px-1 text-mono-sm text-white"
        >
          {doDai}
        </span>
      </span>
    </span>
  );
};

export const BulkRenderModal: React.FC = () => {
  const t = useT();
  // One selector per field. A bare `useStore()` subscribes to the whole state object, so every
  // `setCurrentTime` during playback (4/s, 60/s while scrubbing) would re-render this dialog even while it
  // is closed.
  const isBulkRenderOpen = useStore((s) => s.isBulkRenderOpen);
  const setIsBulkRenderOpen = useStore((s) => s.setIsBulkRenderOpen);
  const segments = useStore((s) => s.segments);
  const overlays = useStore((s) => s.overlays);
  const updateOverlay = useStore((s) => s.updateOverlay);
  const musicTracks = useStore((s) => s.musicTracks);
  const tracks = useStore((s) => s.tracks);
  const sourceRef = useStore((s) => s.sourceRef);
  const probe = useStore((s) => s.probe);
  /* Danh sách nguồn — plan/run điền inputPath+probe per-clip từ đây; sourceRef/probe ở
     trên chỉ còn là NGUỒN CHÍNH (fallback). Tham chiếu mảng đổi khi thêm/bớt nguồn, đủ cho memo. */
  const sources = useStore((s) => s.sources);
  /* Gương của nguồn đang preview — CHỈ dùng làm URL dự phòng cho ô ảnh khi danh sách nguồn
     chưa dựng (dự án cũ), đúng như `SegmentCard` làm. Không bao giờ dùng nó để cắt. */
  const videoUrl = useStore((s) => s.videoUrl);
  const promoteSourceBar = useStore((s) => s.promoteSourceBar);
  /* Video nạp vào mà CHƯA CẮT — RENDER sẽ bỏ qua không một lời. Nói ngay tại cửa render,
     kèm lối tắt «dùng trọn» (mỗi thanh thành một clip nguyên, cùng luật trim/split). */
  const uncutMasters = useMemo(() => uncutMasterBars(segments), [segments]);

  /* NEO CỦA BATCH = NGUỒN CHÍNH. `sourceRef`/`probe` ở trên là GƯƠNG của nguồn đang PREVIEW — đang xem
     nguồn B mà bấm CUT thì gương là B, và mọi task không mang inputPath (clip nguồn chính) sẽ fallback về
     `RunOptions.source`: dùng gương ở đây là cắt clip nguồn chính TỪ FILE B — file đúng tên, sai footage.
     Batch, plan và script vì thế neo vào sources[0]; gương chỉ còn cho khung preview. */
  const mainSource = sources[0]?.ref ?? sourceRef;
  const mainProbe = sources.length > 0 ? sources[0].probe : probe;

  /**
   * PROBE CỦA CHÍNH MỘT HÀNG XUẤT — một chỗ giải, ba chỗ đọc (ô ảnh · dòng khổ hình/fps/dung lượng · dòng
   * tóm tắt chân hộp). Hai phép giải cho cùng một câu là cách chắc chắn nhất để ô ảnh chụp file A còn dòng
   * số kể thông số file B. Quy ước fallback y hệt plan: `item.probe` (clip nguồn phụ) → probe của nguồn
   * mang `inputPath` → probe nguồn chính.
   */
  const probeCuaHang = useCallback(
    (item: ExportPlanItem): ProbeResult | null => {
      const path = item.inputPath ?? mainSource?.path ?? '';
      const entry = sources.find((s) => s.ref.path === path);
      return item.probe ?? (entry ? entry.probe : mainProbe) ?? null;
    },
    [sources, mainSource, mainProbe],
  );

  const issues = useStore((s) => s.issues);
  const csvFileName = useStore((s) => s.csvFileName);
  const cutSettings = useStore((s) => s.cutSettings);
  const setCutSettings = useStore((s) => s.setCutSettings);
  const proposeOutputDir = useStore((s) => s.proposeOutputDir);
  const setRenderJobs = useStore((s) => s.setRenderJobs);
  const updateRenderJob = useStore((s) => s.updateRenderJob);
  const setRenderPhase = useStore((s) => s.setRenderPhase);
  const cutConfirmed = useStore((s) => s.cutConfirmed);
  const setCutConfirmed = useStore((s) => s.setCutConfirmed);
  const cutCompletedAt = useStore((s) => s.cutCompletedAt);
  const setCutCompletedAt = useStore((s) => s.setCutCompletedAt);
  const cutFingerprints = useStore((s) => s.cutFingerprints);
  const markSegmentsCut = useStore((s) => s.markSegmentsCut);
  const setKeyframeDrifts = useStore((s) => s.setKeyframeDrifts);
  // R06: bộ dò quỹ đạo phiên đang biết — chuỗi có sẵn, không gọi engine.
  const boDoBamMat = useDinhDanhBamMat((s) => s.boDo);
  const dinhDanhHienTai = dinhDanhBamMat(boDoBamMat);

  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState<Record<string, ExportProgress>>({});
  const [overall, setOverall] = useState(0);
  const [finishedCount, setFinishedCount] = useState(0);
  const [runTotal, setRunTotal] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [result, setResult] = useState<RunResult | null>(null);
  const [preflightError, setPreflightError] = useState('');
  const [lastRunCancelled, setLastRunCancelled] = useState(false);
  const [manifest, setManifest] = useState<{ json: string; fileName: string } | null>(null);
  /**
   * The plain-text log of the last run, so it can be saved again from the browser build and named on
   * screen on desktop — the artefact the operator can forward when they cannot describe what went wrong.
   */
  const [renderLog, setRenderLog] = useState<{ text: string; fileName: string; path?: string } | null>(
    null,
  );
  /**
   * The encoder a FRAME EXACT batch would really use on this machine, or null for libx264/libx265.
   *
   * Resolved from the host rather than assumed, because it is worth 2.5x and the two answers are far
   * enough apart that a single quoted figure would be a lie to somebody. Starts null — the software
   * assumption — so the number the operator sees before the answer arrives is the pessimistic one.
   */
  // Kiểu HẸP lại từ `string` — `coChatLuongThuc` phải nhận đúng họ chip để hỏi `encodeArgs`
  // xem nó sinh cờ nào. `hardwareEncoder()` vốn đã trả đúng kiểu này; `string` chỉ là chỗ rộng.
  const [hwEncoder, setHwEncoder] = useState<HwEncoder | null>(null);

  /**
   * The re-encode speed the dialog quotes — this machine's own measurement when it has one.
   *
   * The two constants are one developer machine; printed as "measured on this machine" anywhere else they
   * are a guess, and wrong in the OPTIMISTIC direction on the commonest Windows case (`ffmpeg -encoders`
   * lists NVENC on machines with no NVIDIA card, so the hardware figure is quoted and the batch quietly runs
   * in software). A measured number cannot be wrong about the machine it was measured on, so once one
   * exists it wins, and the constants are a first-run placeholder.
   */
  const measuredPreciseSpeedX = useStore((s) => s.measuredPreciseSpeedX);
  const setMeasuredPreciseSpeedX = useStore((s) => s.setMeasuredPreciseSpeedX);
  const preciseSpeedX =
    measuredPreciseSpeedX ?? (hwEncoder ? HARDWARE_PRECISE_SPEED_X : SOFTWARE_PRECISE_SPEED_X);

  /** Measured speed of the last run. The only way the operator can tell a copy from a re-encode. */
  const [runSpeed, setRunSpeed] = useState<{
    throughputMBps: number | null;
    speedX: number | null;
    copied: number;
    reencoded: number;
    bytes: number;
  } | null>(null);
  // In `cutSettings`, not local state: the CSV importer's OUTPUT FILE column plans from the same value, and
  // a local copy would make the preview and the export disagree on the file name.
  const indexPrefix = cutSettings.indexPrefix;
  const [measureDrift, setMeasureDrift] = useState(false);
  const [acknowledgedIssues, setAcknowledgedIssues] = useState(false);
  /** The plan the running batch was built from, frozen so edits made mid-run cannot rewrite it. */
  const [runPlan, setRunPlan] = useState<ExportPlan | null>(null);

  /** Whether the host has an FFmpeg to spawn. `null` until it has been asked. */
  const ffmpegOk = useStore((s) => s.ffmpegAvailable);
  const setFfmpegOk = useStore((s) => s.setFfmpegAvailable);

  // Held in refs, not state: the abort handle and the progress buffer must survive re-renders
  // without restarting the run or losing an update.
  const abortRef = useRef<AbortController | null>(null);
  const runStartedAtRef = useRef(0);
  const pendingProgressRef = useRef<Map<string, ExportProgress>>(new Map());
  const flushTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const sourceName = mainSource?.name ?? 'source.mp4';

  /**
   * What the operator has placed on the overlay and music lanes, as the exporter sees it.
   *
   * Passing this into the plan is what turns the add-in lanes from a preview into an export: each
   * clip's attachments are resolved to a `ClipAddIns` in clip-relative time, the clips that really
   * burn something in are flipped to a re-encode, and anything that cannot be burned in comes back
   * as a sentence to show rather than a silent omission.
   */
  const addInLibrary: AddInLibrary = useMemo(
    /* Hàng ẨN / CÂM bị bỏ NGAY Ở ĐÂY — thư viện lô là cửa duy nhất mà cả kế hoạch xuất lẫn con
       dấu ghi-lúc-cắt cùng đọc, nên lọc một chỗ là cả hai đường nói cùng một câu. Hai hàm lọc
       trả CHÍNH mảng cũ khi không hàng nào ẩn, nên `useMemo` này không mất tác dụng. */
    () => ({ overlays: lopPhuHienThi(overlays, tracks), musicTracks: nhacNgheDuoc(musicTracks, tracks) }),
    [overlays, musicTracks, tracks],
  );

  /**
   * The plan is recomputed as the operator changes settings, so the queue always shows the names that will
   * actually be written — a collision is visible before it can overwrite a finished clip.
   */
  const plan: ExportPlan | null = useMemo(() => {
    if (!isBulkRenderOpen) return null;
    return buildExportPlan({
      segments,
      settings: cutSettings,
      sourceName,
      indexPrefix,
      addIns: addInLibrary,
      // Load-bearing: the planner refuses a clip that starts past the end of the source, because a copy cut
      // of one exits zero and writes the END of the master under that clip's name. Của NGUỒN CHÍNH — không
      // phải gương preview; xem chú thích `mainSource`.
      sourceDurationSec: mainProbe?.durationSec ?? 0,
      // Past-end kiểm theo probe TỪNG nguồn, và item của clip nguồn phụ mang inputPath.
      sources,
    });
  }, [isBulkRenderOpen, segments, cutSettings, sourceName, indexPrefix, addInLibrary, mainProbe, sources]);

  /**
   * Asks the host which encoder a re-encode would use, whenever the dialog opens or the encoder
   * setting changes.
   *
   * Cheap: `resolveHwEncoder` caches the host's answer for the session, so this is one subprocess
   * per run of the app and a promise resolution thereafter.
   */
  useEffect(() => {
    if (!isBulkRenderOpen) return;
    let cancelled = false;
    void hardwareEncoder(cutSettings.encoder).then((name) => {
      if (!cancelled) setHwEncoder(name);
    });
    return () => {
      cancelled = true;
    };
  }, [isBulkRenderOpen, cutSettings.encoder]);

  /**
   * TÊN BỘ NÉN THẬT SỰ SẼ CHẠY cho lựa chọn đang chọn — thứ duy nhất đáng in dưới ô chọn.
   *
   * `hwEncoder` ngay trên đã được `hardwareEncoder(cutSettings.encoder)` giải theo ĐÚNG lựa chọn
   * hiện hành (effect nghe `cutSettings.encoder`), nên đổi ô chọn là dòng chữ này đổi theo — bằng
   * chứng SỐNG trên màn hình rằng cái nút có nối xuống engine, chứ không phải một giá trị được
   * cất đi rồi thôi. Máy không có chip thì `hwEncoder` là null và nhánh else của `encodeArgs`
   * (ffmpegArgs.ts) ghi `libx264`/`libx265`; chép hai cái tên ấy ở đây chứ không gọi hàm, vì
   * chúng là hai dòng `-c:v` nằm thẳng trong nhánh else, không có hàm nào để hỏi.
   */
  const boNenThuc =
    cutSettings.encoder === 'prores'
      ? 'prores_ks'
      : hwEncoder ?? (cutSettings.encoder === 'hevc' ? 'libx265' : 'libx264');

  /**
   * NHỮNG LỰA CHỌN BỘ NÉN BẤM ĐƯỢC — và vì sao danh sách này KHÔNG có mục «H.264» riêng.
   *
   * ĐO ĐƯỢC, chạy qua chính `hwEncoderCandidates` (native.ts) rồi `buildCutArgs`
   * (ffmpegArgs.ts): `encoder: 'auto'` và `encoder: 'h264'` sinh ARGV GIỐNG NHAU TỪNG KÝ TỰ, trên
   * cả hai loại máy —
   *     có chip   →  -c:v h264_videotoolbox -q:v 72 …
   *     không chip →  -c:v libx264 -crf 20 -preset medium …
   * `hwEncoderCandidates` chỉ tách riêng một hàng cho `'hevc'`; `'auto'` và `'h264'` cùng rơi vào
   * hàng H.264, còn `encodeArgs` chỉ hỏi `=== 'hevc'` và `=== 'prores'`. Hai mục ấy không phải
   * hai lựa chọn — chúng là một.
   *
   * Bày cả hai ra thì TỆ HƠN là chỉ thừa một dòng: `encoder` nằm trong `RENDER_SETTINGS_DOI_BYTE`
   * (core/fingerprint.ts, ô 14) nên bấm từ «Tự động» sang «H.264» làm MỌI clip đã cắt thành stale
   * — app đòi cắt lại cả băng để ghi ra đúng những byte cũ. Một nút không làm gì, mà lại đắt.
   *
   * `Record<RenderSettings['encoder'], …>` chứ không phải một mảng: thêm một họ nén vào kiểu
   * (VP9, AV1…) mà quên nghĩ tới ô chọn này thì `tsc` ĐỎ NGAY tại đây, kèm tên trường thiếu —
   * cùng mẹo mà `RENDER_SETTINGS_DOI_BYTE` đang dùng. Một mảng thì im lặng.
   *
   * `an: true` = KHÔNG bày ra, nhưng vẫn thành `<option>` khi giá trị đang lưu đúng là nó. File
   * dự án (`projectSchema.validateCutSettings`) và blob máy (`settingsService.loadSettings`) đều
   * nhận đủ bốn giá trị, nên 'h264'/'prores' vẫn có đường vào store; mà một `<select>` có `value`
   * không khớp option nào thì trình duyệt vẽ ô TRỐNG — người dùng nhìn vào ô trắng ấy không có
   * cách nào biết mình đang nén bằng gì.
   */
  const LUA_CHON_BO_NEN: Record<RenderSettings['encoder'], { nhan: string; an: boolean }> = {
    auto: { nhan: t('Automatic (H.264)'), an: false },
    hevc: { nhan: t('HEVC / H.265'), an: false },
    h264: { nhan: t('H.264 (identical to Automatic)'), an: true },
    prores: { nhan: t('ProRes 422 HQ (older setting)'), an: true },
  };

  /**
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * NẤC CHẤT LƯỢNG — ô duy nhất GHI `RenderSettings.quality`
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * `ffmpegArgs.encodeArgs` ĐỌC trường này để dựng `-crf`/`-q:v`, con dấu lô băm nó vào ô 14 — nên phải có
   * một ô nhập ghi được nó, không thì nó đứng yên ở giá trị mặc định suốt đời app.
   *
   * BA NẤC CÓ TÊN, KHÔNG PHẢI MỘT THANH TRƯỢT 0–51: người ngồi trước màn hình này là thợ ảnh cưới, không phải
   * người dựng phim biết CRF là gì. «CRF 23» không trả lời được câu duy nhất họ hỏi — «cái này giao khách
   * được không?». Con số vẫn còn, nhưng ở dòng `hint` bên dưới, nơi nó là BẰNG CHỨNG chứ không phải câu hỏi.
   *
   * NẤC GIỮA LÀ 20 = `DEFAULT_RENDER_SETTINGS.quality`: lấy số khác thì mọi bản cài mới lặng lẽ ra file khác
   * chất lượng dưới nhãn «Cân bằng», và mọi bản cài cũ (blob `fastcut.settings.v1` đã lưu 20) mở ra thấy
   * «Tuỳ chỉnh». Ba nấc ra ba file khác nhau trên CẢ HAI đường (phần mềm `-crf 18/20/26`, chip
   * `-q:v 75/72/64`): Giao khách → Cân bằng −21,5 %, Cân bằng → Nhẹ −50,3 % trên đường phần mềm (clip
   * 720×1280 · 24 fps · 6 s, argv do `buildCutArgs` dựng) — không nấc nào là một cái nút không làm gì.
   */
  const NAC_CHAT_LUONG: { crf: number; nhan: string }[] = [
    { crf: 18, nhan: t('Client delivery - sharpest, biggest file') },
    { crf: 20, nhan: t('Balanced - the default') },
    { crf: 26, nhan: t('Light for web - smallest file') },
  ];

  /**
   * CỜ CHẤT LƯỢNG THẬT SỰ SẼ CHẠY — hỏi `engine/ffmpegArgs.ts`, không tự suy.
   *
   * `coChatLuongThuc` dựng argv rồi đọc lại chính argv ấy (lý do đầy đủ ở chỗ khai nó). Nên dòng
   * chữ dưới ô chọn KHÔNG THỂ nói khác cái sẽ chạy: đổi nấc là con số trong dòng ấy đổi theo, đổi
   * bộ nén là cả TÊN CỜ đổi theo (`-crf` ↔ `-q:v`). Đó là bằng chứng sống trên màn hình rằng ô
   * này chạm tới ffmpeg, cùng vai với dòng in tên chip của ô BỘ NÉN.
   *
   * `null` = bộ nén này không có cờ chất lượng nào (ProRes). Lúc ấy ô chọn bị KHOÁ và nói vì sao.
   */
  const coChatLuong = coChatLuongThuc(
    { encoder: cutSettings.encoder, quality: cutSettings.quality, bitrateRa: cutSettings.bitrateRa },
    hwEncoder,
  );

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * BA Ô XUẤT: KHỔ HÌNH · FPS · BITRATE
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Nấc khổ hình nói theo CẠNH NGẮN, và nhãn phải nói ra điều đó: trên master dọc 2160×3840 thì «1080p» là
   * 1080×1920 chứ không phải 608×1080. Số đo ở khối chú thích của `chuoiKhoHinhRa`.
   */
  const NAC_KHO_HINH: { gia: KhoHinhRa; nhan: string }[] = [
    { gia: null, nhan: t('Same as source') },
    { gia: 2160, nhan: t('2160p - 4K') },
    { gia: 1440, nhan: t('1440p - 2K') },
    { gia: 1080, nhan: t('1080p - Full HD') },
    { gia: 720, nhan: t('720p - HD') },
  ];
  const NAC_FPS: { gia: FpsRa; nhan: string }[] = [
    { gia: null, nhan: t('Same as source') },
    { gia: 60, nhan: '60 fps' },
    { gia: 30, nhan: '30 fps' },
    { gia: 25, nhan: t('25 fps - PAL, broadcast') },
    { gia: 24, nhan: t('24 fps - cinema') },
  ];
  /* Bốn trần hay bị đài/nền tảng đặt ra, cộng ô «theo nấc chất lượng» là mặc định. Không mở ô gõ
     tự do: một con số gõ nhầm (80 thay vì 8) là một băng giao khách nặng gấp mười lần. */
  const NAC_BITRATE: { gia: number | null; nhan: string }[] = [
    { gia: null, nhan: t('Follow the quality step (default)') },
    { gia: 25, nhan: t('25 Mbps - broadcast delivery') },
    { gia: 16, nhan: t('16 Mbps - 4K upload') },
    { gia: 8, nhan: t('8 Mbps - 1080p upload') },
    { gia: 4, nhan: t('4 Mbps - light for social') },
  ];
  /* Giá trị lạ (file dự án sửa tay / blob máy cũ) phải có `<option>` của nó — cùng bẫy `nacLa`
     của nấc chất lượng: `<select>` không khớp option nào thì trình duyệt vẽ Ô TRỐNG. */
  const bitrateLa =
    cutSettings.bitrateRa !== null && !NAC_BITRATE.some((n) => n.gia === cutSettings.bitrateRa)
      ? cutSettings.bitrateRa
      : null;

  /* MỘT câu hỏi, MỘT chỗ trả lời — hỏi thẳng engine (`epNenLai`), không chép ba dấu `if` sang
     React. Nó quyết định câu cảnh báo dưới đây VÀ chế độ thật của mọi clip trong lô. */
  const epNenLaiVi = epNenLai(cutSettings);

  /**
   * Nấc đang lưu không nằm trong ba nấc bày ra thì phải có một `<option>` cho nó.
   *
   * Cùng bẫy mà `an: true` của `LUA_CHON_BO_NEN` đã tránh: `<select>` mang `value` không khớp
   * option nào thì trình duyệt vẽ Ô TRỐNG, và người nhìn vào ô trắng ấy không có cách nào biết
   * mình đang giao khách ở chất lượng nào. Đường vào của một giá trị lạ có thật: file dự án
   * (`projectSchema.validateCutSettings` nhận MỌI số hữu hạn) và blob máy
   * (`settingsService`, nhận 0–51). Đây là chỗ DUY NHẤT con số trần được bày ra màn hình, và
   * đúng chỗ: nó là thứ người dựng cần thấy để biết mình đang ở đâu ngoài ba nấc.
   */
  const nacLa =
    NAC_CHAT_LUONG.some((n) => n.crf === cutSettings.quality) ? null : cutSettings.quality;

  /**
   * Clips whose file on disk is stale, once the first cut has been written.
   *
   * After the fast cut the operator keeps working — re-trimming, splitting, adding a row, renaming, dropping
   * an overlay — and every one of those changes the file that clip should be. Comparing each clip against
   * the fingerprint recorded when it was last written says exactly which ones are out of date, so a tweak
   * re-cuts two clips instead of the whole batch.
   *
   * Above the `return null` guard below: every hook has to run on every render, and a hook under the guard
   * crashes the dialog with "rendered more hooks than during the previous render" the moment it opens.
   */
  const customisedIds = useMemo(
    // Stale tính cả NỘI DUNG add-in nung vào clip — sửa caption là clip lên danh sách — và cả thiết lập toàn
    // lô đổi byte file ra (ô 14): đổi encoder/CRF/đuôi/chế độ cắt là MỌI clip lên danh sách, vì file trên đĩa
    // được ghi bằng thiết lập cũ.
    () =>
      pendingSegments(segments, cutFingerprints, lopPhuHienThi(overlays, tracks), nhacNgheDuoc(musicTracks, tracks), cutSettings, dinhDanhHienTai).map(
        (seg) => seg.id,
      ),
    [segments, cutFingerprints, overlays, musicTracks, tracks, cutSettings, dinhDanhHienTai],
  );

  // While a batch runs, the frozen plan is what the queue shows — otherwise the UI describes a configuration
  // the running job is not using.
  const shownPlan = rendering ? (runPlan ?? plan) : plan;

  const closeDialog = useCallback(() => setIsBulkRenderOpen(false), [setIsBulkRenderOpen]);

  /** Applies buffered progress in one commit and mirrors it into the store for the rest of the UI. */
  const flushProgress = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (pendingProgressRef.current.size === 0) return;

    const batch = pendingProgressRef.current;
    pendingProgressRef.current = new Map();

    setProgress((prev) => {
      const next = { ...prev };
      batch.forEach((update, id) => {
        next[id] = update;
      });
      return next;
    });

    batch.forEach((update, id) => {
      updateRenderJob(id, {
        status: toJobStatus(update.status),
        progress: update.progressPercent,
        errorMessage: update.errorMessage,
      });
    });
  }, [updateRenderJob]);

  const queueProgress = useCallback(
    (update: ExportProgress) => {
      pendingProgressRef.current.set(update.segmentId, update);
      if (flushTimerRef.current === null) {
        flushTimerRef.current = window.setTimeout(() => {
          flushTimerRef.current = null;
          flushProgress();
        }, PROGRESS_FLUSH_MS);
      }
    },
    [flushProgress],
  );

  // Kill a running batch if the dialog is unmounted for real (app teardown), so FFmpeg does not keep
  // writing into a folder nobody is watching. Closing the dialog does NOT unmount it — App keeps it
  // mounted — which is what lets the batch survive a CLOSE.
  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current);
    },
    [],
  );

  /**
   * Leaves a usable output folder in place, so opening this dialog never shows a dead CUT button. The store
   * proposes `<source folder>/clips` and refuses to override a chosen one, so calling it here is idempotent.
   * It belongs at the moment the source is picked as well — this is the backstop.
   */
  useEffect(() => {
    if (!isBulkRenderOpen || !sourceRef?.path || cutSettings.outputDir) return;
    proposeOutputDir(sourceRef.path);
  }, [isBulkRenderOpen, sourceRef, cutSettings.outputDir, proposeOutputDir]);

  /**
   * Asks the host once whether it has an FFmpeg at all.
   *
   * Without this the dialog would happily start a batch on a machine with no binary and report it
   * as a queue of failed clips — technically accurate, useless to the operator, and indistinguishable from
   * a broken app. Asked when the dialog opens rather than at start-up because that is the first
   * moment the answer can change what is on screen.
   */
  useEffect(() => {
    if (!isBulkRenderOpen || !isDesktop || ffmpegOk !== null) return;

    let alive = true;
    nativeFfmpegStatus()
      .then((status) => {
        if (alive) setFfmpegOk(status.ok);
      })
      .catch(() => {
        if (alive) setFfmpegOk(false);
      });

    return () => {
      alive = false;
    };
  }, [isBulkRenderOpen, ffmpegOk, setFfmpegOk]);

  // Elapsed clock and, from it, the ETA: a multi-hour job must say whether it will finish in twenty minutes
  // or overnight.
  /* NHỊP CHỈ ĐỂ VẼ ⇒ NGỦ KHI BỊ CHE (§A-13). Lô render KHÔNG treo vào đồng hồ này — nó chỉ nuôi con số
     đã-chạy và cái ETA dẫn xuất từ nó. `runStartedAtRef` là mốc tuyệt đối nên một lô chạy suốt đêm sau lưng
     cửa sổ bị che vẫn hiện đúng giây lúc người dựng quay lại. */
  useNhipKhiHien(() => setElapsedMs(Date.now() - runStartedAtRef.current), rendering, { msHien: 1000 });

  // A reload during a batch loses the queue, not the clips already on disk — say so before it
  // happens rather than after.
  useEffect(() => {
    if (!rendering) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [rendering]);

  /**
   * Dialog semantics: Escape closes, Tab stays inside, focus is restored to whatever opened the dialog —
   * otherwise keyboard users tab straight through to the timeline behind it.
   */
  useEffect(() => {
    if (!isBulkRenderOpen) return;

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      restoreFocusRef.current?.focus();
    };
  }, [isBulkRenderOpen, closeDialog]);

  const canCut = engine.capabilities.canCut;
  const canChooseDir = engine.capabilities.canChooseOutputDir;

  const renamedCount = shownPlan?.items.filter((item) => item.renamed).length ?? 0;
  const blockingIssues = useMemo(() => issues.filter((issue) => issue.level === 'error'), [issues]);

  /**
   * Clips a completed run left behind: the ones that failed, plus the ones a cancellation never
   * started. Both are re-runnable on their own, which is what makes stopping a batch cheap — the
   * clips already on disk are never cut twice. `progress` is empty until a run has started, so these
   * cannot be confused with clips that have simply not been asked for yet.
   */
  const unfinishedIds = useMemo(
    () =>
      Object.values(progress)
        .filter((entry) => entry.status === 'failed' || entry.status === 'pending')
        .map((entry) => entry.segmentId),
    [progress],
  );

  const failedCount = useMemo(
    () => Object.values(progress).filter((entry) => entry.status === 'failed').length,
    [progress],
  );

  /**
   * Notes from clips that SUCCEEDED — today, always the same one: the video chip could not be used
   * and the processor did the work instead.
   *
   * De-duplicated, because a batch that steps down does so for every clip after the first and
   * a column of identical sentences is not a report. Counted, so the operator can tell "one clip did
   * something odd" from "the whole run took the slow road".
   */
  const successNotes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of Object.values(progress)) {
      if (entry.status === 'completed' && entry.note) {
        counts.set(entry.note, (counts.get(entry.note) ?? 0) + 1);
      }
    }
    return [...counts.entries()].map(([note, count]) => ({ note, count }));
  }, [progress]);

  /**
   * The copy / re-encode split and what it costs, stated before the operator commits.
   *
   * This is the whole product decision made visible: a clip with no add-ins is copied out of the
   * master at disk speed with zero quality loss, and only a clip carrying an overlay, caption, music
   * or an explicit FRAME EXACT override pays for a re-encode. `buildExportPlan` resolves that per
   * clip from the add-ins it can actually burn in, so these numbers are the ones the batch will use
   * — an overlay the app cannot find on disk is reported, not silently paid for.
   */
  const workload = useMemo(() => {
    if (!shownPlan) return null;
    const copySeconds = shownPlan.items
      .filter((item) => item.mode === 'copy')
      .reduce((sum, item) => sum + item.durationSec, 0);
    const preciseSeconds = shownPlan.totalSeconds - copySeconds;
    const copyWallSec = copySeconds / COPY_SPEED_X;
    const preciseWallSec = preciseSeconds / preciseSpeedX;

    /**
     * Why each re-encoded clip is re-encoded, counted.
     *
     * "8 clips will be re-encoded" is a number; "8 clips will be re-encoded because you chose FRAME
     * EXACT" is a decision the operator can reverse in one click. `reencodeReason` is already
     * resolved per clip by `buildExportPlan` from the add-ins it can genuinely burn in, so these are
     * the real reasons and not a guess from the flags on the segment.
     */
    const reasons = new Map<string, number>();
    for (const item of shownPlan.items) {
      if (item.mode !== 'precise') continue;
      const reason = item.reencodeReason ?? t('this clip is set to FRAME EXACT');
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    }

    return {
      copyCount: shownPlan.copyCount,
      reencodeCount: shownPlan.reencodeCount,
      copyWallSec,
      preciseWallSec,
      totalWallSec: copyWallSec + preciseWallSec,
      /** What this same batch would cost if nothing were re-encoded. The comparison that matters. */
      allCopyWallSec: shownPlan.totalSeconds / COPY_SPEED_X,
      reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [shownPlan, preciseSpeedX, t]);

  /**
   * What each CUT_MODE button costs for THIS batch, in seconds of the operator's life. "~60x realtime" and
   * "roughly realtime" are not a decision anyone can make: a video editor reads FRAME EXACT as the careful
   * professional choice and cannot convert "roughly realtime" into "fifty-six minutes instead of
   * thirty-five seconds". A minute against an hour is the entire decision and it belongs on the control that
   * makes it.
   */
  const modeCost = useMemo(() => {
    if (!shownPlan || shownPlan.items.length === 0) return null;
    return {
      copyWallSec: shownPlan.totalSeconds / COPY_SPEED_X,
      preciseWallSec: shownPlan.totalSeconds / preciseSpeedX,
      clipCount: shownPlan.items.length,
    };
  }, [shownPlan, preciseSpeedX]);

  /**
   * SỐ ĐO CỦA CẢ LÔ — khổ hình, số khung, codec, dung lượng ước tính.
   *
   * Ba trường đầu là SỰ THẬT ĐO ĐƯỢC — `ffprobe` đã trả chúng trong `probe` từ lúc nạp nguồn.
   *
   * TRƯỜNG THỨ TƯ LÀ MỘT ƯỚC TÍNH, VÀ NÓ PHẢI MANG DẤU ƯỚC TÍNH. Công thức là bitrate của NGUỒN × thời lượng
   * đoạn cắt. Với clip COPY nó gần như đúng từng byte — file ra CHÍNH là byte của nguồn. Với clip NÉN LẠI nó
   * là cận trên: mức «cân bằng» thường ghi ra nhỏ hơn nguồn. Vì thế mọi chỗ in con số này đều mang dấu «≈»
   * và một câu giải thích trong `title`/chấm «?»; app này không in một phỏng đoán như thể nó là sự thật.
   *
   * `null` khi KHÔNG hàng nào có bitrate (bản web, nguồn chưa probe) — chỗ ấy để trống chứ không in số 0, vì
   * «0 MB» là một lời nói dối còn ô trống thì không.
   */
  const soDoLo = useMemo(() => {
    if (!shownPlan || shownPlan.items.length === 0) return null;
    let byte = 0;
    let thieuBitrate = 0;
    const kho = new Set<string>();
    const fps = new Set<string>();
    const codec = new Set<string>();
    for (const item of shownPlan.items) {
      const p = probeCuaHang(item);
      const bps = p?.bitrateBps ?? 0;
      if (bps > 0) byte += (bps / 8) * item.durationSec;
      else thieuBitrate += 1;
      const v = p?.video;
      if (v?.width && v?.height) kho.add(`${v.width} × ${v.height}`);
      if (v?.fps && Number.isFinite(v.fps)) fps.add(String(Math.round(v.fps * 100) / 100));
      if (v?.codecName) codec.add(v.codecName.toUpperCase());
    }
    /* Một giá trị chỉ được in khi CẢ LÔ nói cùng một điều. Lô trộn hai nguồn 1080p và 4K mà in
       «1920 × 1080» là sai với một nửa số hàng; ô trống thì không sai với hàng nào. */
    return {
      byte: thieuBitrate === shownPlan.items.length ? null : byte,
      /** Số hàng không có bitrate — con số trên kia khi ấy là SÀN, không phải tổng. */
      thieuBitrate,
      kho: kho.size === 1 ? [...kho][0] : null,
      fps: fps.size === 1 ? [...fps][0] : null,
      codecNguon: codec.size === 1 ? [...codec][0] : null,
    };
  }, [shownPlan, probeCuaHang]);

  const etaMs = useMemo(() => {
    if (!rendering || overall < 2 || elapsedMs < 2000) return null;
    return (elapsedMs * (100 - overall)) / overall;
  }, [rendering, overall, elapsedMs]);

  /**
   * The log and the master are describing different shoots, said as one sentence naming both.
   *
   * A shooting log that runs past the end of the loaded master (two different recordings) has rows that
   * begin after the video ends, and they are refused. A queue shorter than the log plus a list of refused
   * row names reads as the app losing clips; naming both files and both durations turns it into a question
   * the operator can answer in one look: is this the right master for this log?
   */
  const sourceMismatch = useMemo(() => {
    const sourceSec = mainProbe?.durationSec ?? 0;
    const pastEnd = shownPlan?.excluded.length ?? 0;
    if (!shownPlan || sourceSec <= 0 || pastEnd === 0) return null;

    const logEndSec = segments.reduce(
      (max, seg) => (seg.isRetained && !seg.isSource ? Math.max(max, seg.endTime) : max),
      0,
    );
    if (logEndSec <= sourceSec + 1) return null;

    return {
      pastEnd,
      totalRows: shownPlan.items.length + pastEnd,
      logEndSec,
      sourceSec,
    };
  }, [shownPlan, mainProbe, segments]);

  /** Clips whose out point is past the end of the probed source, so the cut will be short. */
  const pastEndCount = useMemo(() => {
    const duration = mainProbe?.durationSec ?? 0;
    if (!shownPlan || duration <= 0) return 0;
    return shownPlan.items.filter((item) => item.end > duration + 0.5).length;
    /* `mainProbe` CHỨ KHÔNG PHẢI `probe`: thân hàm đọc `mainProbe`, mà khi có nhiều nguồn thì `mainProbe` lấy
       từ `sources[0].probe` — `probe` của store đứng im. Kê `probe` thì dòng cảnh báo «n clip kết thúc sau
       nguồn» giữ con số của nguồn TRƯỚC sau khi đổi nguồn chính. Cùng mảng phụ thuộc với `sourceMismatch`
       ngay trên. */
  }, [shownPlan, mainProbe]);

  /**
   * Stops the batch, from wherever the operator happens to be looking.
   *
   * Defined above the `isBulkRenderOpen` guard because the floating bar below needs it. `cancelActiveBatch`
   * reaches the module-level controller, so this works whether the click came from the footer, the pinned
   * STOP in the progress panel, or the bar that floats over the app once the dialog has been closed. The
   * abort both stops the queue and kills the FFmpeg process writing right now — see `runBulkExport`'s
   * abort handler.
   */
  const stopBatch = () => {
    abortRef.current?.abort();
    cancelActiveBatch();
    setResult({
      tone: 'warn',
      message: t(
        'Stopping. The clip being written right now is killed and its half-finished file is discarded; every clip already finished stays on disk. Press CUT again to carry on from where it stopped.',
      ),
    });
  };

  /**
   * The dialog is closed but FFmpeg is still writing — so the STOP control follows the operator out. A STOP
   * in the dialog footer is below the fold on a laptop for the whole run and gone once the dialog closes;
   * a control nobody can find is a control that does not exist. So this bar is fixed to the viewport, is the
   * only thing on screen wearing the orange, and cannot be scrolled away from.
   */
  if (!isBulkRenderOpen) {
    if (!rendering) return null;
    return (
      /*
        Two groups, 12px apart, inside one pill: the live read-out and the two 28px controls. The
        spinner and its text are one 8px group, so the eye reads "what is happening" before it
        reaches "what you can do about it".
      */
      <Toolbar
        gap="between"
        /* A pill floating over the app: full round ends, `shadow-raised`, and NO outline — a white pill on the
           lavender canvas is separated by its lift already, and an outline makes it look stuck to the page. */
        className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-control bg-surface py-2 pr-2 pl-4 shadow-raised"
      >
        <Toolbar>
          <Loader2 className="size-3.5 shrink-0 animate-spin text-brand" />
          {/* Caps status line, so it carries the label token's tracking; the clock inside it is a
              figure, so it takes the dense-row mono token at the same 11px. */}
          <span className="text-body-md text-ink">
            {t('Cutting {n} / {total} - {percent}% -', {
              n: Math.min(finishedCount + 1, runTotal),
              total: runTotal,
              percent: overall,
            })}{' '}
            <span className="text-mono-sm">{formatDuration(elapsedMs / 1000)}</span>
          </span>
        </Toolbar>
        <Toolbar>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setIsBulkRenderOpen(true)}
            className="rounded-control"
          >
            {t('Show')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="danger"
            onClick={stopBatch}
            className="rounded-control"
            icon={<Ban />}
            title={t('Stop the batch and kill the clip being written. Finished clips are kept.')}
          >
            {t('Stop')}
          </Button>
        </Toolbar>
      </Toolbar>
    );
  }

  /**
   * NGUỒN THẬT CỦA MỘT HÀNG XUẤT — cho ô ảnh nhỏ.
   *
   * Đọc từ chính `ExportPlanItem`, tức từ thứ sẽ đi vào lệnh ffmpeg, không đọc lại store theo
   * `segmentId`: item GỘP mang `groupId` — không có clip nào tên như vậy trong `segments` — nên
   * đường qua store sẽ trả rỗng đúng ở hàng khó nhất. `inputPath` vắng mặt = nguồn chính (quy
   * ước fallback của plan, xem `sourcePatchFor` trong mediaExportService).
   *
   * SÀN SEEK LÀ CỦA TỪNG FILE. `probe.startTimeSec` của clip điện thoại studio đo được 0,166 s;
   * một clip có `start` = 0 trên file ấy rơi đúng vùng chết và ô ảnh sẽ trống vĩnh viễn nếu quên
   * cộng sàn. Cùng phép cộng «sàn + một khung rưỡi» mà `SegmentCard` dùng — hai chỗ hỏi cùng một
   * câu thì phải ra cùng một khoá cache, nếu không mỗi bên giải mã một khung riêng.
   */
  const nguonOAnh = (item: ExportPlanItem): { url: string; path: string; floorSec: number } => {
    const path = item.inputPath ?? mainSource?.path ?? '';
    const entry = sources.find((s) => s.ref.path === path);
    /* Cùng một phép giải với dòng khổ hình/fps/dung lượng — xem `probeCuaHang` trên đầu component. */
    const probeCuaFile = probeCuaHang(item);
    const start = probeCuaFile?.startTimeSec ?? 0;
    const fps = probeCuaFile?.video?.fps;
    const khung = fps && Number.isFinite(fps) && fps > 0 ? 1 / fps : 1 / 30;
    return {
      url: (entry ? entry.url : videoUrl) ?? '',
      path,
      floorSec: start > 0 ? start + khung * 1.5 : 0,
    };
  };

  /**
   * DÒNG THÔNG SỐ CỦA MỘT HÀNG — «1920 × 1080 · 30 fps».
   *
   * Mỗi mẩu chỉ xuất hiện khi có dữ liệu THẬT cho chính hàng ấy: không probe thì không có khổ hình. Dòng
   * rỗng thì không vẽ — một hàng «— · —» đọc ra là app hỏng chứ không phải «chưa đo».
   *
   * DUNG LƯỢNG ƯỚC TÍNH ở ổ phải của hàng (xem `data-co-hang`), không ở dòng này: giờ + khổ + fps + dung
   * lượng là 49 ký tự mono, và ở cột 447 px (cửa sổ 1024) đuôi bị cắt sạch.
   */
  const dongThongSo = (item: ExportPlanItem): string => {
    const v = probeCuaHang(item)?.video;
    const phan: string[] = [];
    if (v?.width && v?.height) phan.push(`${v.width} × ${v.height}`);
    if (v?.fps && Number.isFinite(v.fps)) {
      phan.push(t('{fps} fps', { fps: String(Math.round(v.fps * 100) / 100) }));
    }
    /* MÀU NGUỒN (HM-FC-15): nguồn HDR/BT.2020 nói ra ĐÚNG số phận của hàng — nén lại thì về BT.709, sao chép nhanh
       thì giữ nguyên HDR. `item.mode` là chế độ THẬT của hàng (clip có hiệu ứng đã bị ép precise). */
    const nhanMau = nhanMauNguon(v);
    if (nhanMau) phan.push(item.mode === 'copy' ? t('{label}, kept as is', { label: nhanMau }) : t('{label} → BT.709', { label: nhanMau }));
    if (item.mode !== 'copy' && muoiBitHieuLuc(cutSettings, hwEncoder)) phan.push(t('10-bit'));
    return phan.join(' · ');
  };

  const rowStatus = (segmentId: string): RowStatus => {
    const entry = progress[segmentId];
    if (!entry) return 'idle';
    if (entry.status !== 'pending') return entry.status;
    // A clip the cancellation stopped from ever starting is not a failure and not still queued.
    if (lastRunCancelled && !rendering) return 'cancelled';
    return rendering ? 'queued' : 'idle';
  };

  /**
   * Opens the folder picker and commits the answer. Returns the path so a caller mid-gesture can
   * use it immediately — `cutSettings` in this closure is still the old one until React re-renders.
   */
  const handleSelectFolder = async (): Promise<string | null> => {
    const choice = await selectOutputFolder();
    if (choice.status === 'selected') {
      setCutSettings({ outputDir: choice.path });
      setPreflightError('');
      return choice.path;
    }
    if (choice.status === 'unsupported') {
      // "Cancelled" and "this browser has no picker" are different answers: the reason is shown, so the button
      // is never simply dead on Safari and Firefox.
      setPreflightError(choice.reason);
    }
    return null;
  };

  /**
   * Runs the batch, or re-runs a subset of it.
   *
   * `targetIds` is the retry path. It leaves every finished clip alone, forces `overwrite` on (the operator
   * explicitly asked for these clips again, and a failed cut may have left a partial file), and suppresses
   * the manifest, because a manifest built from three retried clips would replace the one describing the
   * whole batch.
   */
  const runBatch = async (targetIds?: string[]) => {
    if (rendering) return;

    if (!sourceRef) {
      setPreflightError(t('Load a source video first.'));
      return;
    }
    if (!plan || plan.items.length === 0) {
      setPreflightError(t('Nothing to export - no clip is marked KEEP.'));
      return;
    }

    const targets = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;
    let segmentsForRun = segments;
    let settingsForRun = cutSettings;

    if (targets) {
      // NHÓM GỘP cắt-lại theo CẢ NHÓM: một mảnh đổi là file gộp phải ghi lại trọn —
      // giữ nguyên target lẻ là subsetPlan thấy nhóm 1 mảnh, render như clip thường ra một
      // file KHÁC tên trong khi file gộp cũ vẫn stale. Thêm cả mergeGroupId vào targets vì
      // đó chính là segmentId của item nhóm trong plan (progress row + đếm runTotal cần nó).
      for (const seed of [...targets]) {
        const seg = segments.find((s) => s.id === seed);
        if (!seg?.mergeGroupId) continue;
        targets.add(seg.mergeGroupId);
        for (const other of segments) {
          if (other.mergeGroupId === seg.mergeGroupId) targets.add(other.id);
        }
      }
      segmentsForRun = segments.map((segment) =>
        targets.has(segment.id) ? segment : { ...segment, isRetained: false },
      );
      const subsetPlan = buildExportPlan({
        segments: segmentsForRun,
        settings: cutSettings,
        sourceName,
        indexPrefix,
        addIns: addInLibrary,
        sourceDurationSec: mainProbe?.durationSec ?? 0,
        // Cùng danh sách nguồn với plan chính — hai plan không được kể hai chuyện.
        sources,
      });
      const changed = namesChangedBySubset(plan, subsetPlan);
      if (changed.length > 0) {
        setPreflightError(
          t(
            'Cannot retry these clips on their own: their names only avoid a collision because the whole batch is present ({changed}). Run the full batch instead, or fix the duplicate names in column F.',
            { changed: changed.join(', ') },
          ),
        );
        return;
      }
      settingsForRun = { ...cutSettings, overwrite: true, writeManifest: false };
    }

    // A missing output folder is not a reason to refuse the run. Asking for one is a single click,
    // so the run asks — the same rule the primary button follows. A dismissed picker changes
    // nothing and says nothing: the operator just cancelled.
    if (canCut && !settingsForRun.outputDir) {
      const chosen = await handleSelectFolder();
      if (!chosen) return;
      settingsForRun = { ...settingsForRun, outputDir: chosen };
    }

    // `beginBatch` rather than `new AbortController()`: the service keeps the handle at module scope
    // so the floating STOP bar - and anything else outside this component - can reach it once the
    // dialog has been closed.
    const controller = beginBatch();
    abortRef.current = controller;

    setRendering(true);
    setPreflightError('');
    setResult(null);
    setRunSpeed(null);
    setLastRunCancelled(false);
    setOverall(0);
    runStartedAtRef.current = Date.now();
    setElapsedMs(0);
    setFinishedCount(0);
    setRunTotal(
      targets ? plan.items.filter((item) => targets.has(item.segmentId)).length : plan.items.length,
    );
    if (!targets) setManifest(null);

    pendingProgressRef.current.clear();
    setProgress((prev) => {
      const next: Record<string, ExportProgress> = targets ? { ...prev } : {};
      for (const item of plan.items) {
        if (targets && !targets.has(item.segmentId)) continue;
        next[item.segmentId] = {
          segmentId: item.segmentId,
          segmentTag: item.tag,
          status: 'pending',
          progressPercent: 0,
          fileName: item.fileName,
        };
      }
      return next;
    });

    // The queue always displays the plan the run was verified against — including on a retry, whose
    // filenames were just checked against this exact plan.
    setRunPlan(plan);

    if (!targets) {
      const jobs: RenderJob[] = plan.items.map((item) => ({
        segmentId: item.segmentId,
        fileName: item.fileName,
        start: item.start,
        end: item.end,
        mode: item.mode,
        status: 'pending',
        progress: 0,
      }));
      setRenderJobs(jobs);
    }
    setRenderPhase('running');
    // TOKEN THẾ HỆ: ba cửa đổi-nguồn đã có guard, nhưng vành đai thứ hai vẫn cần — một đường nào đó trong
    // tương lai đổi nguồn giữa lô là các dòng «đóng dấu hoàn tất» phía dưới ghi đè lên project KHÔNG phải
    // project của lô này. So bằng danh tính sourceRef lúc bắt đầu, và CẢ mảng sources — thêm/bớt nguồn giữa
    // lô cũng là đổi đất dưới chân batch, dù gương sourceRef (nguồn preview) không nhúc nhích.
    const sourceAtStart = useStore.getState().sourceRef;
    const sourcesAtStart = useStore.getState().sources;

    try {
      const summary = await runBulkExport({
        // NGUỒN CHÍNH, không phải gương preview — xem chú thích mainSource ở trên.
        source: mainSource!,
        segments: segmentsForRun,
        settings: settingsForRun,
        probe: mainProbe,
        // Nguồn per-clip — plan của batch điền inputPath/probe từ danh sách này.
        sources,
        csvName: csvFileName || undefined,
        indexPrefix,
        // The same library the queue was planned against, or the batch would cut something other
        // than what the operator just confirmed.
        addIns: addInLibrary,
        measureDrift,
        signal: controller.signal,
        /**
         * The resolved plan, as the batch will really cut it.
         *
         * `rasterisePlanCaptions` runs AFTER the plan is built and can change it: a caption that failed to draw
         * gets a note pushed onto its row and can flip that clip from `precise` back to `copy`. The queue must
         * show this plan, not the pre-rasterisation one, or a caption that never drew is written out missing
         * while its row still shows the "+1" badge, the RE-ENC badge and no note. It fires once, before the first
         * cut, so the frozen-plan invariant holds.
         */
        onPlan: (resolved) => setRunPlan(resolved),
        onProgress: queueProgress,
        onOverallProgress: (percent, finished, total) => {
          setOverall(percent);
          setFinishedCount(finished);
          setRunTotal(total);
        },
      });

      flushProgress();
      setLastRunCancelled(summary.cancelled);

      // Measured, not estimated. A batch that reports 0.6x realtime re-encoded; one that reports 60x
      // copied. That single number is what nobody could see during the twenty-six-minute run.
      setRunSpeed({
        throughputMBps: summary.throughputMBps,
        speedX: summary.speedX,
        copied: summary.copiedCount,
        reencoded: summary.reencodedCount,
        bytes: summary.bytesWritten,
      });

      /**
       * The one number that makes the next estimate true, kept.
       *
       * Only from a batch that was ALL re-encode: mix in a copy at 60x and the average describes
       * neither. `speedX` is batch wall time against source seconds, which is exactly the shape the
       * estimate needs — it already accounts for however many lanes this machine really ran.
       * Cancelled runs are excluded because their wall clock is not a measurement of anything.
       */
      if (
        !summary.cancelled &&
        summary.reencodedCount > 0 &&
        summary.copiedCount === 0 &&
        summary.speedX !== null &&
        Number.isFinite(summary.speedX) &&
        summary.speedX > 0
      ) {
        setMeasuredPreciseSpeedX(summary.speedX);
      }

      if (summary.logText && summary.logFileName) {
        setRenderLog({
          text: summary.logText,
          fileName: summary.logFileName,
          path: summary.logPath,
        });
      }

      if (summary.manifestJson && summary.manifestFileName) {
        setManifest({ json: summary.manifestJson, fileName: summary.manifestFileName });
        // On desktop `runBulkExport` has already written it beside the clips. Only the browser build is left
        // here, where the download is genuinely the only route the file has.
        if (!isDesktop) {
          await saveTextFile(summary.manifestJson, summary.manifestFileName, {
            mimeType: 'application/json',
          });
        }
      }

      // Record exactly which clips now have a current file on disk. Only the ones that succeeded:
      // a failed clip has no file, or a truncated one that was deleted, and must stay stale so step
      // five still offers to cut it.
      // VÀNH ĐAI TOKEN: nguồn đã đổi giữa lô (không đi qua ba cửa có guard) thì KHÔNG đóng một
      // dấu nào lên project hiện tại — nói ra rồi thôi.
      if (
        useStore.getState().sourceRef !== sourceAtStart ||
        useStore.getState().sources !== sourcesAtStart
      ) {
        notify('warn', t('The source changed while the batch was writing - the finished files belong to the previous master and the plan was not marked as cut.'));
        return;
      }
      {
        // Fingerprint chụp từ DANH SÁCH ĐÃ ĐÓNG BĂNG của lô (`segmentsForRun`) — không phải từ state sống lúc
        // batch xong: người dùng trim clip trong lúc «CLOSE (KEEP CUTTING)» là state sống đã khác file trên đĩa,
        // và tính lại từ đó là nuốt mất cú trim khỏi pass 2. Digest add-in cũng chụp từ THƯ VIỆN LÔ NÀY
        // (`addInLibrary` đã đóng vào closure lúc bấm chạy — đúng cái runBulkExport vừa cắt theo): sửa caption
        // trong lúc chạy thì digest sống khác digest đóng băng ⇒ clip stale.
        const attachedForRun = attachedAddInIds(segmentsForRun);
        /* R06: định danh bám mặt mà file của TỪNG clip thật sự được dựng bằng — lấy từ plan ĐÃ QUA SÂN của
           lô này (`summary.plan`), không từ định danh sống: clip rơi về giữa khung vì engine vắng/lỗi mang
           định danh RỖNG, nên engine sống lại trong phiên là RENDER CHANGED nhặt nó. Chỉ lô bám mặt đọc. */
        const dinhDanhDaDung = dinhDanhDongDau(
          summary.plan.items,
          dinhDanhBamMat(useDinhDanhBamMat.getState().boDo),
        );
        const frozen = new Map(
          segmentsForRun.map((seg) => [
            seg.id,
            segmentFingerprint(
              seg,
              mergeOrderOf(seg, segmentsForRun),
              addInsDigestOf(seg, attachedForRun, addInLibrary.overlays, addInLibrary.musicTracks),
              // `settingsForRun`, KHÔNG phải `cutSettings` sống — cùng một lẽ với `segmentsForRun`
              // ngay trên: con dấu phải kể thiết lập mà lô NÀY thật sự cắt theo. Đường retry
              // còn nhân bản nó với `overwrite`/`writeManifest` khác đi; cả hai trường ấy
              // đứng ngoài `RENDER_SETTINGS_DOI_BYTE` nên con dấu không nhúc nhích vì chúng.
              settingsForRun,
              dinhDanhDaDung(seg.id),
            ),
          ]),
        );
        // Item NHÓM hoàn tất là đóng dấu lên TỪNG thành viên — progress về theo id của item
        // (= mergeGroupId), còn cutFingerprints sống theo id clip. Map nở ra từ pieces của
        // plan lô này.
        const membersByGroup = new Map(
          (runPlan ?? plan).items
            .filter((item) => item.pieces)
            .map((item) => [item.segmentId, item.pieces!.map((piece) => piece.segmentId)]),
        );
        markSegmentsCut(
          summary.progress
            .filter((entry) => entry.status === 'completed')
            .flatMap((entry) => {
              const memberIds = membersByGroup.get(entry.segmentId) ?? [entry.segmentId];
              return memberIds.flatMap((id) => {
                const fingerprint = frozen.get(id);
                return fingerprint ? [{ id, fingerprint }] : [];
              });
            }),
        );
      }

      // The measured keyframe drift, back into the store so the timeline can show it per clip — the drift
      // badge and the "flip only the offenders to frame-exact" workflow read it from there, not from
      // manifest.json.
      const measured = Object.entries(summary.drift);
      if (measured.length > 0) {
        const at = Date.now();
        setKeyframeDrifts(
          Object.fromEntries(
            measured.map(([segmentId, value]) => [segmentId, { ...value, measuredAt: at }]),
          ),
        );
      }

      const firstError = summary.progress.find((entry) => entry.status === 'failed')?.errorMessage;
      const wall = formatDuration(summary.elapsedMs / 1000);
      /**
       * What happened to manifest.json, said out loud in the same banner as the clips.
       *
       * It is the payload the downstream server consumes, so "the clips are written" is only half a delivery
       * report. A retry writes no manifest (see `runBatch`), so the one on disk is now one run out of date; a
       * write that failed has to be louder than a write that worked, because a folder of clips looks finished
       * either way.
       */
      /* Hai vế TÁCH RA. Vế cảnh báo ở lại băng-rôn; vế «đã ghi ở đường dẫn này» là chi tiết kỹ thuật, xuống
         `detail` để gập lại — xem chú thích trên `RunResult.detail`. */
      const manifestNote =
        targets && cutSettings.writeManifest
          ? ' ' +
            t('manifest.json still describes the previous run - re-run the whole batch if it has to list these clips.')
          : summary.manifestError
            ? ' ' +
              t('manifest.json could NOT be written: {error} Use SAVE MANIFEST.JSON below.', {
                error: summary.manifestError,
              })
            : '';
      const manifestChiTiet =
        !targets && !summary.manifestError && summary.manifestPath
          ? t('{path} written beside them.', { path: summary.manifestPath })
          : '';

      /**
       * Where the log is, named in the banner rather than left to be discovered.
       *
       * The whole value of the file is that the operator knows it exists at the moment something has
       * gone wrong, without anyone having to tell them where to look.
       */
      const logNote = summary.logError
        ? ' ' + t('The run log could NOT be written: {error}', { error: summary.logError })
        : '';
      const logChiTiet = summary.logPath
        ? t('A plain-English log of this run is at {path} - send that file if anything looks wrong.', {
            path: summary.logPath,
          })
        : '';
      /**
       * TỜ DUYỆT + ẢNH BÌA (HM-FC-25) — người dựng CHỦ ĐỘNG bật, nên băng-rôn nói số file THẬT đã ghi
       * (đếm từ kết quả, không từ công tắc), và nói to phần thiếu: clip toàn đen không có bìa, file
       * phụ không ghi được. Công tắc tắt ⇒ `summary.toDuyet` vắng ⇒ chuỗi rỗng, băng-rôn y như cũ.
       */
      const toDuyetNote = summary.toDuyet
        ? ' ' +
          [
            t('Contact sheets: {sheets} · cover images: {posters}.', {
              sheets: summary.toDuyet.soToDuyet,
              posters: summary.toDuyet.soAnhBia,
            }),
            summary.toDuyet.soKhongBia > 0
              ? t('{count} clip(s) got no cover image - every frame tried was black.', {
                  count: summary.toDuyet.soKhongBia,
                })
              : '',
            summary.toDuyet.soLoi > 0
              ? t('{count} clip(s) are missing a contact sheet or cover image - the run log says why.', {
                  count: summary.toDuyet.soLoi,
                })
              : '',
          ]
            .filter(Boolean)
            .join(' ')
        : '';
      /** Đuôi gập lại — hai câu đường dẫn, cách nhau một khoảng trắng, rỗng thì không có khối gập. */
      const chiTiet = [manifestChiTiet, logChiTiet].filter(Boolean).join(' ');

      // A batch in which every clip failed must not paint a green banner reading "0 clips rendered".
      if (summary.batchError) {
        // The engine abandoned the queue. Everything already written is still there and is still correct — the
        // part the operator has to be told, or "it did 11 and then errored" is indistinguishable from "the whole
        // render is ruined".
        setResult({
          tone: 'error',
          message:
            t(
              'The render stopped early: {error} {succeeded} clip(s) are finished and correct in {dir}; {remaining} still need cutting. Use CUT_REMAINING below - the finished clips are not touched.',
              {
                error: summary.batchError,
                succeeded: summary.succeeded,
                dir: summary.outputDir,
                remaining: summary.notRun + summary.failed,
              },
            ) + logNote,
          detail: chiTiet,
        });
        setRenderPhase('failed');
        if (summary.succeeded > 0) setCutCompletedAt(Date.now());
      } else if (summary.cancelled) {
        setResult({
          tone: 'warn',
          message:
            t(
              'Stopped. {succeeded} clip(s) are finished and correct on disk{failedPart}, {notRun} were never started. Nothing finished has been lost. Press CUT to carry on with the rest.',
              {
                succeeded: summary.succeeded,
                failedPart: summary.failed > 0 ? t(', {failed} failed', { failed: summary.failed }) : '',
                notRun: summary.notRun,
              },
            ) + logNote,
          detail: chiTiet,
        });
        setRenderPhase('cancelled');
        if (summary.succeeded > 0) setCutCompletedAt(Date.now());
      } else if (summary.succeeded === 0) {
        setResult({
          tone: 'error',
          message:
            t('No clip was written. {error}', { error: firstError ?? t('FFmpeg produced no output.') }) +
            logNote,
          detail: chiTiet,
        });
        setRenderPhase('failed');
      } else if (summary.failed > 0) {
        setResult({
          tone: 'warn',
          message:
            t(
              '{succeeded} clip(s) written to {dir} in {wall}. {failed} failed - each red row below says which clip and why, and RETRY_FAILED re-cuts only those.',
              {
                succeeded: summary.succeeded,
                dir: summary.outputDir,
                wall,
                failed: summary.failed,
              },
            ) +
            manifestNote +
            toDuyetNote +
            logNote,
          detail: chiTiet,
        });
        setRenderPhase('done');
        setCutCompletedAt(Date.now());
      } else {
        setResult({
          tone: 'ok',
          message:
            t('{succeeded} clip(s) written to {dir} in {wall}.', {
              succeeded: summary.succeeded,
              dir: summary.outputDir,
              wall,
            }) +
            manifestNote +
            toDuyetNote +
            logNote,
          detail: chiTiet,
        });
        setRenderPhase('done');
        setCutCompletedAt(Date.now());
      }
    } catch (error) {
      // Only a condition that makes the whole batch impossible lands here; a single bad clip is
      // reported on its own row and the queue carries on.
      flushProgress();
      const message = error instanceof Error ? error.message : String(error);
      setResult({ tone: 'error', message });
      setRenderPhase('failed');
    } finally {
      abortRef.current = null;
      endBatch(controller);
      setRendering(false);
    }
  };

  /** The web build's way out: the same cuts as a script the operator runs locally. */
  const handleExportScript = async () => {
    if (!sourceRef) {
      setPreflightError(t('Load a source video first.'));
      return;
    }
    try {
      const script = buildExportScript({
        source: mainSource!,
        segments,
        settings: cutSettings,
        probe: mainProbe,
        // Clip nguồn phụ trong script cũng phải trỏ đúng file của nó.
        sources,
        indexPrefix,
        csvName: csvFileName || undefined,
        addIns: addInLibrary,
      });

      // Awaited, and the banner reports what actually happened: on desktop a browser download is cancelled by
      // the webview, so a banner printed the instant the call returns would claim a file that does not exist.
      const outcome = await saveTextFile(script.contents, script.fileName);
      setPreflightError('');

      if (outcome.status === 'failed' || outcome.status === 'cancelled') {
        setResult({
          tone: outcome.status === 'failed' ? 'error' : 'warn',
          message: describeSaveOutcome(outcome, script.fileName),
        });
        return;
      }

      setResult({
        // The script cuts; it does not composite. Saying so here is the only chance the operator
        // gets before they run it and find clips with no logo and no music on them.
        tone: script.addInsDropped > 0 ? 'warn' : 'ok',
        message:
          `${describeSaveOutcome(outcome, script.fileName)} ` +
          t('Run it to write {count} clip(s); it has to sit next to the source video.', {
            count: script.plan.items.length,
          }) +
          (script.addInsDropped > 0
            ? ' ' +
              t(
                '{count} clip(s) carry overlays or music: the script performs the cuts only, so those are not burned in. Use the desktop app for that.',
                { count: script.addInsDropped },
              )
            : ''),
      });
    } catch (error) {
      setPreflightError(error instanceof Error ? error.message : String(error));
    }
  };

  /**
   * Step three of the pipeline: the list has to be accepted before it can be run.
   *
   * This dialog is where the resolved filenames, the renamed rows, the warnings and the KEEP rows
   * that cannot be cut all become visible for the first time. Turning that screen into a required
   * stop is the point - it is the last moment a wrong timecode costs nothing to fix. Any later edit
   * clears the confirmation (see recordHistory in the store), so the button cannot stay armed
   * against a list that has since changed.
   */
  const planReady = Boolean(shownPlan && shownPlan.items.length > 0);
  const issuesHandled = blockingIssues.length === 0 || acknowledgedIssues;
  /* F2: file nào tiếng vòm sẽ phải hạ về stereo — CÙNG phép `runBulkExport` từ chối (`tiengVomPhaiHa`); lô đã bật
     «Hạ về stereo» ⇒ rỗng. */
  const vomPhaiHa = tiengVomPhaiHa(shownPlan?.items ?? [], probeCuaHang, cutSettings);
  const vomNote =
    vomPhaiHa.length === 0
      ? null
      : t('Surround sound cannot be kept in {count} file(s): {reasons}. Switch on "Downmix surround sound to stereo" under Advanced to render them in stereo, or take those off the clips.', {
          count: vomPhaiHa.length,
          reasons: [
            ...(vomPhaiHa.some((l) => l.tron) ? [t('music or B-roll sound is mixed in')] : []),
            ...(vomPhaiHa.some((l) => l.chuanHoa)
              ? [t('merged reels even out the sound of their pieces (several sources, transitions or sound effects on some pieces)')]
              : []),
            ...(vomPhaiHa.some((l) => l.nhac) ? [t('a merged reel has a music bed')] : []),
            ...(vomPhaiHa.some((l) => l.canAm) ? [t('a merged reel is loudness-levelled')] : []),
          ].join('; '),
        });
  const clipCount = shownPlan?.items.length ?? 0;

  const primary = resolvePrimary(
    {
      rendering,
      canCut,
      canChooseDir,
      limitation: engine.capabilities.limitation,
      hasSource: Boolean(sourceRef),
      planReady,
      issuesHandled,
      cutConfirmed,
      // `null` means "not asked yet"; only a real "no" blocks, so the button never flickers off while
      // the answer is in flight.
      ffmpegMissing: ffmpegOk === false,
      vomNote,
      outputDir: cutSettings.outputDir,
      clipCount,
      customCount: customisedIds.length,
      cutCompleted: Boolean(cutCompletedAt),
    },
    t,
  );

  /**
   * The result banner's paint. `Callout` has info / warn / error and no success tone, so an `ok` run is
   * marked by a green tick rather than by a green box — the glyph carries the meaning, the tint only
   * supports it.
   *
   * Bốn kết cục phải là bốn thứ khác nhau nhìn từ xa: XONG = nền xám + dấu tích XANH LÁ · thông tin = nền
   * xanh dương · cảnh báo = nền hổ phách · lỗi = nền đỏ. Một lô XONG mà mượn tone `info` thì «đã xuất xong»
   * và «bản dựng này không cắt được» tô cùng một màu. Không phải đụng vào primitive dùng chung để có bậc thứ
   * tư.
   */
  const resultTone =
    result?.tone === 'ok' ? 'neutral' : result?.tone === 'warn' ? 'warn' : 'error';

  /**
   * MỘT KHỐI CẢNH BÁO CHO CẢ LÔ, không phải ba hộp hổ phách rời nhau (mỗi hộp một tiêu đề đậm, một đoạn văn
   * và một khối đệm — chiếm nhiều chiều cao hơn cả danh sách file).
   *
   * BA VIỆC PHẢI GIỮ ĐÚNG:
   *   · KHÔNG MẤT MỘT CẢNH BÁO NÀO. Mỗi mục có một dòng RIÊNG, hiện thường trực, mang con số của nó. Gom là
   *     bớt VỎ HỘP, không phải bớt tin.
   *   · ĐOẠN GIẢI THÍCH DÀI XUỐNG «Technical details». Câu đối chiếu log↔nguồn và danh sách hàng bị loại
   *     nằm trong khối gập — vẫn đọc và chép được, chỉ không chắn đường mắt.
   *   · LỖI CHẶN KHÔNG ĐƯỢC GOM VÀO ĐÂY. `blockingIssues` giữ hộp ĐỎ riêng với ô tick của nó: một thứ chặn
   *     nút cắt mà nằm chung hộp với ba thứ không chặn là màu không còn nói gì (§Q6). Các mục dưới đây đều
   *     là «cảnh báo có ảnh hưởng», nên chúng ở chung được.
   */
  const canhBaoLo: Array<{ key: string; dong: string; chiTiet?: React.ReactNode; sua?: () => void }> = [];
  if (shownPlan && shownPlan.excluded.length > 0) {
    canhBaoLo.push({
      key: 'excluded',
      dong: t('{count} KEEP row(s) cannot be exported', { count: shownPlan.excluded.length }),
      chiTiet: (
        <>
          {/* The log/master mismatch, in one sentence naming both files. */}
          {sourceMismatch && (
            <p className="text-body-md">
              {t(
                '{log} runs to {logEnd}, but {source} is only {sourceLen} long. {pastEnd} of its {total} rows start after the video ends, so they cannot be cut from this file. Is this the right master for this log?',
                {
                  log: csvFileName || t('This log'),
                  logEnd: formatTimecode(sourceMismatch.logEndSec),
                  source: sourceName,
                  sourceLen: formatTimecode(sourceMismatch.sourceSec),
                  pastEnd: sourceMismatch.pastEnd,
                  total: sourceMismatch.totalRows,
                },
              )}
            </p>
          )}
          <ul className="mt-2 space-y-1">
            {shownPlan.excluded.slice(0, 4).map((x) => (
              <li key={x.segmentId} className="truncate">
                {x.tag} - {x.reason}
              </li>
            ))}
            {shownPlan.excluded.length > 4 && (
              <li>{t('+{count} more', { count: shownPlan.excluded.length - 4 })}</li>
            )}
          </ul>
        </>
      ),
    });
  }
  if (pastEndCount > 0) {
    canhBaoLo.push({
      key: 'pastEnd',
      dong: t('{count} clip(s) end after the source does', { count: pastEndCount }),
      chiTiet: (
        <p>
          {t(
            'The source is {duration} long. Those cuts stop at the end of the file, so the clips will be shorter than the log says.',
            { duration: formatTimecode(mainProbe?.durationSec ?? 0) },
          )}
        </p>
      ),
    });
  }
  /*
   * THỨ ĐẮP THÊM KHÔNG TỚI ĐƯỢC FILE — VÀO CHUNG KHỐI GOM: nó kể cùng loại chuyện với các mục trên («có thứ
   * bạn đặt sẽ không ra file»), và hai vỏ hộp hổ phách chồng nhau là hai lần mắt phải quyết định «cái này có
   * phải lỗi không».
   *
   * KHÔNG MẤT MỘT CHỮ NÀO: câu tóm ở dòng thường trực, nguyên văn từng ghi chú vào khối gập «Technical
   * details» — và chúng vẫn in trên CHÍNH HÀNG có add-in ấy, nơi người dựng đọc được lý do ngay cạnh clip.
   */
  if (shownPlan && shownPlan.addInNotes.length > 0) {
    canhBaoLo.push({
      key: 'addIn',
      dong: t('{count} add-in(s) will not reach the clips', { count: shownPlan.addInNotes.length }),
      chiTiet: (
        <ul className="space-y-1">
          {shownPlan.addInNotes.slice(0, 4).map((note) => (
            <li key={note}>{note}</li>
          ))}
          {shownPlan.addInNotes.length > 4 && (
            <li>{t('+{count} more', { count: shownPlan.addInNotes.length - 4 })}</li>
          )}
        </ul>
      ),
    });
  }
  /* Tên đã đổi: chỉ nói khi KHÔNG đang chạy — cùng điều kiện hộp cũ mang, vì trong lúc chạy tên
     đã cố định và dòng này không còn là việc phải quyết. */
  if (renamedCount > 0 && !rendering) {
    canhBaoLo.push({
      key: 'renamed',
      dong: t('{count} name(s) had to be changed to be legal on disk. Hover a row to see why.', {
        count: renamedCount,
      }),
    });
  }
  /* B-ROLL DÀI QUÁ HẾT FILE (TAY-A24, HM-FC-31) — MỘT dòng trong khối gom khi có lớp sẽ đứng hình, không lớp
     nào ⇒ không dòng nào. «Sửa» = CHÍNH «Cắt về hết file» của inspector (`vaCatVeHetFile`), mỗi lớp một bước
     undo; lớp có mép đọc đã sau hết file không cắt được ⇒ còn báo, sửa ở inspector. Đếm trên lớp HIỂN THỊ
     (cùng thư viện lô), không lọc theo clip giữ: lớp nằm ngoài mọi clip cũng được báo. */
  const brollDungHinh = addInLibrary.overlays.filter(quaHetFileBroll);
  if (brollDungHinh.length > 0) {
    /* Hàng khoá: `updateOverlay` từ chối ở cửa store ⇒ «Sửa» không được hứa cho lớp ấy (cùng luật inspector tắt nút);
       lớp vẫn được ĐẾM trong dòng. */
    const catDuoc = brollDungHinh.flatMap((ov) => {
      const va = trackKhoa(tracks, ov.trackId, 'overlay') ? null : vaCatVeHetFile(ov);
      return va ? [{ id: ov.id, va }] : [];
    });
    canhBaoLo.push({
      key: 'brollDungHinh',
      dong: t('{count} B-roll(s) run past the end of their file - the last part will be a frozen frame', {
        count: brollDungHinh.length,
      }),
      ...(catDuoc.length > 0 && !rendering
        ? { sua: () => catDuoc.forEach(({ id, va }) => updateOverlay(id, va)) }
        : {}),
    });
  }
  const chiTietCanhBao = canhBaoLo.filter((c) => c.chiTiet !== undefined);

  /**
   * CODEC CỦA FILE RA — chỉ in khi cả lô đi CÙNG một đường.
   *
   * Lô toàn COPY thì codec ra là codec của NGUỒN (không ai giải mã gì cả). Lô toàn NÉN LẠI thì
   * là bộ nén thật sẽ chạy trên máy này. Lô TRỘN hai loại thì file ra mang hai codec khác nhau,
   * và in một trong hai lên dòng tóm tắt là nói sai về nửa số file — nên khi ấy bỏ trống, còn
   * hai con số «Sao chép N · Nén lại M» ở cột Tóm tắt kể đủ chuyện.
   */
  const codecRa =
    workload === null
      ? null
      : workload.reencodeCount === 0
        ? (soDoLo?.codecNguon ?? null)
        : workload.copyCount === 0
          ? boNenThuc
          : null;

  /**
   * TRẠNG THÁI CỦA LÔ — một tên và (khi có) một dòng phụ, cho khối «Status» ở cột 3.
   *
   * Nó KHÔNG chép lại câu «vì sao nút chính chưa bấm được»: câu ấy đứng sát nút ở chân hộp (`primary.note`),
   * và một câu in hai chỗ cách nhau 600px là thông tin trùng. Nhánh `blocked` vì thế chỉ nói TÊN trạng thái
   * và để chân hộp nói lý do.
   *
   * `total` của dòng «N / M clip sẽ được xử lý» là số hàng GIỮ cộng số hàng plan đã từ chối — nếu không thì
   * nó luôn ra «3 / 3», một con số không nói gì.
   */
  const trangThaiLo: { icon: React.ReactNode; ten: string; dong: string } = rendering
    ? {
        icon: <Loader2 className="size-4 animate-spin text-brand" />,
        ten: t('Rendering'),
        dong: t('Clip {n} / {total}', { n: Math.min(finishedCount + 1, runTotal), total: runTotal }),
      }
    : failedCount > 0
      ? {
          icon: <AlertCircle className="size-4 text-danger" />,
          ten: t('Finished with errors'),
          dong: '',
        }
      : cutCompletedAt
        ? { icon: <CheckCircle2 className="size-4 text-ok" />, ten: t('Done'), dong: '' }
        : primary.kind === 'blocked'
          ? {
              icon: <AlertTriangle className="size-4 text-warn-ink" />,
              ten: t('Not ready yet'),
              dong: '',
            }
          : {
              icon: <CheckCircle2 className="size-4 text-brand" />,
              ten: t('Ready to export'),
              dong: shownPlan
                ? t('{count} of {total} clip(s) will be processed', {
                    count: shownPlan.items.length,
                    total: shownPlan.items.length + shownPlan.excluded.length,
                  })
                : '',
            };

  /* DÒNG TÓM TẮT CHÂN HỘP (§Q12 bậc 4: tiêu đề → lựa chọn → setting → TÓM TẮT → hành động).
     «4 clip · 00:00:31 · 1920 × 1080 · H264 · ≈ 124 MB» — mỗi mẩu vắng mặt khi không có dữ liệu
     thật cho nó, không có mẩu nào là chỗ giữ chỗ. */
  const dongTomTatChan =
    shownPlan && shownPlan.items.length > 0
      ? [
          t('{count} clip(s)', { count: shownPlan.items.length }),
          formatDuration(shownPlan.totalSeconds),
          soDoLo?.kho ?? '',
          codecRa ?? '',
          soDoLo && soDoLo.byte !== null ? `≈ ${formatBytes(soDoLo.byte)}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : '';

  /* Chân hộp ghim — DialogShell nhận nó qua prop, nên dựng trước `return`. */
  const chanHop = (
    <>
        {/*
          What the primary button is waiting for, in plain English, right where the button is. `resolvePrimary`
          decides it; a `title` attribute cannot do this job, because nobody hovers a button that looks broken.
        */}
        {primary.note && (
          primary.kind === 'blocked' ? (
            <Callout tone="warn" size="sm" className="mb-3" icon={<AlertTriangle />}>
              <span data-ly-do-chan="" className="min-w-0 break-words">{primary.note}</span>
            </Callout>
          ) : null
        )}

        {/*
          Modal Footer Actions. Every control in this bar is a 32px Button and every label is caps, so they all
          take the label token — one string at 13px lowercase-weight next to 11px tracked caps reads as unpolished.
        */}
        <Toolbar wrap grow>
          {/* Ổ TRÁI = nút phụ + DÒNG TÓM TẮT (§Q12 bậc 4). `min-w-0` + `flex-1` để dòng tóm tắt
              cắt ba chấm thay vì đẩy cụm nút chính ra khỏi bề ngang hộp ở 1024px. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {/* On a build that cannot cut, the script is the primary action on the right - so this
              slot would only offer the same button twice. */}
          {canCut ? (
            <Button
              onClick={() => void handleExportScript()}
              disabled={!planReady || vomNote !== null}
              variant="secondary"
              className="text-body-md"
              icon={<Terminal className="text-brand" />}
              title={t('Save a script that performs exactly these cuts on any machine with FFmpeg')}
            >
              <span>{t('Export script')}</span>
            </Button>
          ) : (
            <span className="max-w-64 text-caption text-ink-soft">
              {t('{label} build - it can check and name everything, but only FFmpeg can cut.', {
                label: engine.capabilities.label,
              })}
            </span>
          )}
            {dongTomTatChan && (
              <span
                data-tom-tat-chan=""
                className="min-w-0 truncate text-caption text-ink-soft"
                title={dongTomTatChan}
              >
                {dongTomTatChan}
              </span>
            )}
          </span>

          <Toolbar wrap>
            {primary.note && primary.kind !== 'blocked' ? (
              <InfoDot label={t('About this action')} align="end">
                {primary.note}
              </InfoDot>
            ) : null}
            {/* Never disabled: this button being greyed out for hours was the trap itself. */}
            <Button onClick={closeDialog} variant="secondary">
              {rendering ? t('Close (keep rendering)') : t('Close')}
            </Button>

            {!rendering && unfinishedIds.length > 0 && (
              <Button
                onClick={() => runBatch(unfinishedIds)}
                variant="secondary"
                className="text-body-md"
                icon={<RotateCcw className="text-brand" />}
                title={t('Cut only the clips that failed or never started - the finished ones are left untouched')}
              >
                <span>
                  {failedCount === unfinishedIds.length ? t('Retry failed') : t('Render remaining')} (
                  {unfinishedIds.length})
                </span>
              </Button>
            )}

            {/*
              One primary button, one job: every branch below is either an action that moves the operator forward or
              a state whose reason is in the strip above.
            */}
            {primary.kind === 'cancel' && (
              <Button
                onClick={stopBatch}
                variant="danger"
                className="text-body-md"
                icon={<Ban />}
                title={t('Stop the batch and kill the clip being written. Finished clips are kept.')}
              >
                <span>{t('Stop render')}</span>
              </Button>
            )}

            {primary.kind === 'script' && (
              <Button
                onClick={() => void handleExportScript()}
                variant="primary"
                className="text-body-md"
                icon={<Terminal />}
                title={t('Save a script that performs exactly these cuts on any machine with FFmpeg')}
              >
                <span>{t('Export script')} ({clipCount})</span>
              </Button>
            )}

            {primary.kind === 'confirm' && (
              <Button
                onClick={() => setCutConfirmed(true)}
                variant="primary"
                className="text-body-md"
                icon={<ShieldCheck />}
                title={t('Accept this cut list and move on to cutting')}
              >
                <span>{t('Confirm list')} ({clipCount})</span>
              </Button>
            )}

            {/* A missing output folder: the button asks for it instead of sitting greyed out. */}
            {primary.kind === 'folder' && (
              <Button
                onClick={() => void handleSelectFolder()}
                variant="primary"
                className="text-body-md"
                icon={<Folder />}
                title={t('Choose where the clips are written, then press Render')}
              >
                <span>{t('Choose folder')}</span>
              </Button>
            )}

            {/*
              CUT_AGAIN sits BESIDE RENDER_CUSTOM rather than instead of it.

              `resolvePrimary` returns `custom` whenever anything is stale, and only one primary button is rendered —
              so without this the full-batch button would be unreachable while even one clip is stale, and this dialog
              is the only entry point to either. The dead end: two log rows sharing a column-F name produce `X.mp4` /
              `X_2.mp4`, editing the `X_2` clip makes it the only stale one, and `namesChangedBySubset` then correctly
              refuses the subset with "Run the full batch instead".
            */}
            {primary.kind === 'custom' && (
              <>
                <Button
                  onClick={() => runBatch()}
                  variant="secondary"
                  className="text-body-md"
                  icon={<Sparkles className="text-brand" />}
                  title={t(
                    'Cut all {count} clip(s) again, not just the changed ones. Needed when a partial re-run would change filenames, or when a file was deleted outside the app.',
                    { count: clipCount },
                  )}
                >
                  <span>{t('Render all again')} ({clipCount})</span>
                </Button>
                <Button
                  onClick={() => runBatch(customisedIds)}
                  variant="primary"
                  className="text-body-md"
                  icon={<Zap />}
                  title={t(
                    'Re-cut only the clips that changed since the last cut - a re-trim, a split, a rename, or an added overlay. The rest keep the files they already have.',
                  )}
                >
                  <span>{t('Render changed')} ({customisedIds.length})</span>
                </Button>
              </>
            )}

            {primary.kind === 'cut' && (
              <Button
                onClick={() => runBatch()}
                variant="primary"
                className="text-body-md"
                icon={<Sparkles />}
                title={t('Write {count} clip(s) into {dir}', { count: clipCount, dir: cutSettings.outputDir })}
              >
                <span>
                  {cutCompletedAt ? t('Render again') : t('Render')} ({clipCount})
                </span>
              </Button>
            )}
          </Toolbar>
        </Toolbar>
    </>
  );

  return (
    /* Vỏ chung DialogShell: scrim + tấm + header ghim + chân ghim + thân cuộn.
       Tiêu điểm, Escape, bấm scrim và portal đều là việc của vỏ; ở đây chỉ còn bẫy Tab. */
    <DialogShell
      ref={dialogRef}
      width="wide"
      title={
        <span className="inline-flex min-w-0 items-center gap-2">
          {t('Export video')}
          <InfoDot label={t('About export')} align="start">
            {canCut
              ? t('The only place files are written. Nothing before this step touched your disk.')
              : t('This build cannot cut. Save the cuts as a script and run it where FFmpeg is')}
          </InfoDot>
        </span>
      }
      /* BẬC 1b — mục đích của hộp, `text-caption` mờ dưới tiêu đề 20px mà vỏ đã lo.
         Cả bốn hộp của họ đều mang một câu như thế; thiếu nó thì bậc 1 đứng một mình và khoảng
         cách xuống bậc 2 đọc ra như một bước nhảy, không phải một thang. */
      subtitle={t('Render and write the clips to disk')}
      onClose={closeDialog}
      closeLabel={t('Close bulk export dialog')}
      footer={chanHop}
    >
          {/* ══════════════════════════════════════════════════════════════════════════════════
              LƯỚI BA CỘT — ĐO THEO **CHÍNH HỘP**, KHÔNG THEO CỬA SỔ

              Nhịp và hai ngưỡng là của cả họ bốn hộp (`DialogParts.tsx`): khe 16, gãy ở 560. Cái riêng của hộp
              này là ngưỡng BA CỘT, và nó phải riêng vì cột cài đặt của nó có một sàn đo được: dưới 357px hai thẻ chế
              độ cắt cụt chữ. Ba cột + hai khe 16 cần ≥ 360 + 284 + 424 + 32 ≈ 1100px BỀ NGANG LƯỚI, nên
              `@min-[1100px]`.

              `@container` CHỨ KHÔNG `lg:`/`xl:`: app phóng giao diện bằng CSS `zoom`, mà media query đo VIEWPORT
              THẬT — ở zoom 1,25 trên cửa sổ 1440 hộp chỉ còn ~1000px logic mà lưới vẫn tưởng mình rộng 1440, và ba
              cột chen vào chỗ của hai. Truy vấn theo container đo đúng cái đang chia (cùng lý do ở `DialogParts`).

              Cột cài đặt và cột tóm tắt nhận số px CỐ ĐỊNH (trần 360 · 284) — nội dung của chúng là nhãn/giá trị, rộng
              thêm không đọc nhanh hơn — còn tất cả phần dư về CỘT DANH SÁCH (`1fr`), cột duy nhất mang tên file dài
              và ô ảnh 64px.

              `min-h-0` + hàng `minmax(0,1fr)` nối chuỗi flex từ thân vỏ xuống, nên mỗi cột cuộn TRONG CỘT — cuộn
              cài đặt mà danh sách file vẫn đứng yên bên cạnh. Dưới 560 xếp dọc, thân vỏ cuộn.

              `items-start` (luật của `DialogParts`: cột ngắn KHÔNG bị kéo dài bằng cột dài nhất): thẻ danh sách
              cao theo SỐ HÀNG, và `max-h-full` là trần — nhiều clip thì nó chạm trần và cuộn trong chính nó. Một lô
              1 clip không vẽ ra một tấm thẻ cao bằng cột cài đặt chứa đúng một hàng.
              ══════════════════════════════════════════════════════════════════════════════════ */}
          {/* MỘT LỚP BỌC CHO `@container`, VÀ NÓ BẮT BUỘC PHẢI CÓ: một phần tử KHÔNG tự truy vấn
              được chính nó — truy vấn container của một phần tử luôn nhắm vào container TỔ TIÊN
              gần nhất. Đặt `@container` thẳng lên cái lưới thì `@min-[…]:grid-cols-…` của chính
              nó không bao giờ khớp (đo được: ba cột ra 0 / 843 / 373 px, tức lưới rơi về cột tự
              động), trong khi `col-start` của các CON vẫn khớp — một bố cục nửa đúng, thứ khó
              thấy nhất bằng mắt.

              Lớp bọc `flex min-h-0 flex-col` nối tiếp CHUỖI FLEX từ thân vỏ xuống lưới: thân co
              lớp bọc → lớp bọc co lưới → lưới có chiều cao xác định → hàng `minmax(0,1fr)` chia
              đúng phần còn lại, và mỗi cột cuộn TRONG CỘT. Thiếu `min-h-0` ở một mắt xích nào
              trong ba là cả hộp cuộn thay vì từng cột. */}
          <div className="@container flex min-h-0 flex-col">
          <div
            data-luoi-cot=""
            className="grid min-h-0 grid-cols-1 items-start gap-4 @min-[560px]:grid-cols-2 @min-[560px]:grid-rows-[minmax(0,1fr)_auto] @min-[1100px]:grid-cols-[minmax(0,360px)_minmax(0,1fr)_minmax(0,284px)] @min-[1100px]:grid-rows-1"
          >
          {/* ══════════════════════════════════════════════════════════════════════════════════
              CỘT 1 · CÁCH XUẤT

              Đầu mục dùng `DialogHeading` — cùng một primitive với ba hộp kia của họ (`DialogParts`), nên bốn
              popup có CHUNG một hình dạng đầu mục: ô số `size-5` nền `brand-tint` + chữ `text-title` 15/600 `ink`.
              Đè tiêu đề `Card` bằng một cỡ nhỏ hơn là tiêu đề cột tụt xuống ngang tên clip ở cột bên cạnh và không
              dẫn được mắt. Con số không phải trang trí: ba cột là ba bước đọc theo thứ tự — chọn cách xuất → soát
              danh sách file → đọc tổng kết rồi bấm. Không có icon ở đầu mục: ô số đã là mỏ neo thị giác của dòng.
              ══════════════════════════════════════════════════════════════════════════════════ */}
          <Card
            padding="sm"
            /* 360px (trần) từ `@min-[1100px]` — trên sàn 357px, chỗ hai thẻ
               chế độ cắt bắt đầu cụt chữ. Ở hai cột nó là ô (cột 1, hàng 1) và cuộn riêng. */
            className="rounded-control p-3 shadow-none @min-[560px]:col-start-1 @min-[560px]:row-span-1 @min-[560px]:row-start-1 @min-[560px]:max-h-full @min-[560px]:min-h-0 @min-[560px]:overflow-y-auto"
            title={<DialogHeading step={1}>{t('Video export settings')}</DialogHeading>}
          >
            {/* KHE 16 GIỮA HAI NHÓM (`space-y-4`), không phải 12 — nhịp của cả họ bốn hộp. Với
                tiêu đề nhóm 15/600 ở trên, 12px không còn đủ để «nhóm» đọc ra là nhóm. */}
            <div className="space-y-4">

            {/* Cut Mode. <Field> owns the 8px from the label to its control — the `<label>` this
                replaces pointed at nothing, which is why the primitive draws a <span> here. */}
            <Field
              label={t('Cut mode')}
              info={t('Fast copy keeps the source bytes and is fastest. Exact frame re-compresses the picture and is only needed when the cut must land on an exact frame.')}
            >
              {/*
                The cost of each mode, for THIS batch, on the button that chooses it: a video editor reads FRAME EXACT
                as the professional option and cannot turn "roughly realtime" into the hour it actually costs. The
                difference between the two buttons is the difference between a coffee and an afternoon (a batch that
                copies out in 33 seconds re-encodes in ~56 minutes), and it is printed on them.
              */}
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      val: 'copy' as const,
                      label: t('Fast copy'),
                      /*
                       * The estimate is its own field only so it can be its own LINE, at full size: it is the one number that
                       * decides between a coffee and an afternoon, and it must not be run-in text smaller than everything
                       * around it.
                       */
                      estimate: modeCost
                        ? t('All {count} clip(s) in about {duration}.', {
                            count: modeCost.clipCount,
                            duration: formatDuration(modeCost.copyWallSec),
                          })
                        : '',
                      note: t(
                        'Bit-for-bit identical to the master - nothing is re-compressed. Clips may start up to one keyframe early; the end is exact.',
                      ),
                    },
                    {
                      val: 'precise' as const,
                      label: t('Exact frame'),
                      estimate: modeCost
                        ? t('All {count} clip(s) in about {duration} - roughly {factor}x longer than Fast copy.', {
                            count: modeCost.clipCount,
                            duration: formatDuration(modeCost.preciseWallSec),
                            factor: Math.round(modeCost.preciseWallSec / Math.max(1, modeCost.copyWallSec)),
                          })
                        : '',
                      note: t(
                        'The whole picture is re-compressed, so quality drops a generation. Only needed when a cut must land on an exact frame.',
                      ),
                    },
                  ]
                ).map((m) => (
                  <button
                    key={m.val}
                    type="button"
                    disabled={rendering}
                    onClick={() => setCutSettings({ mode: m.val })}
                    /* NO SHADOW ON A CHOICE CONTROL: `shadow-resting` is a 32px pool pushed 14px down, and two of them stacked
                       12px apart smear into each other. These are radio buttons wearing a box — flat, hairline, and the tick
                       is what says "chosen". */
                    title={`${m.estimate} ${m.note}`}
                    /* HAI DÒNG, KHÔNG PHẢI MỘT: nhãn và con số cạnh nhau thì nhãn phải chia bề ngang với đồng hồ và bị cắt
                       («Chính xác từng k…»). Xuống dòng thì nhãn lấy trọn bề ngang thẻ, con số vẫn ở lại thẻ chọn nó — chỗ
                       nó phải ở, vì chênh lệch giữa hai con số ấy CHÍNH LÀ quyết định. Cao 56px, trên lưới 4px. */
                    className={`flex w-full items-start gap-2 rounded-control border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      cutSettings.mode === m.val
                        ? 'border-brand-line bg-brand-tint'
                        : 'border-hairline bg-surface hover:bg-sunken'
                    }`}
                  >
                    {/* The tick, not the tint, is what says "chosen" - the box behind it is only
                        support. Colour on its own is never the signal in this design. */}
                    <span className="inline-flex h-5 shrink-0 items-center">
                      {cutSettings.mode === m.val ? (
                        <CheckCircle2 className="size-4 text-brand" />
                      ) : (
                        <span className="size-4 rounded-full border border-hairline bg-surface" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      {/* KHÔNG `truncate`: cột cài đặt rộng 360px ⇒ mỗi thẻ 164, và một nhãn bị cắt («Chính xác từng k…») là
                          một nhãn phải đoán. Hai thẻ nằm cùng một hàng lưới nên chúng CAO BẰNG NHAU dù một cái xuống hai dòng. */}
                      <span className="block text-body-md text-ink">{m.label}</span>
                      {m.estimate && (
                        <span className="mt-0.5 flex items-center gap-1 text-caption text-brand-ink">
                          <Clock className="size-3 shrink-0" />
                          <span className="truncate">
                            {formatDuration(
                              m.val === 'copy'
                                ? (modeCost?.copyWallSec ?? 0)
                                : (modeCost?.preciseWallSec ?? 0),
                            )}
                          </span>
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </Field>
            {/* ══════════════════════════════════════════════════════════════════════════════
                BỐN Ô «FILE RA ĐƯỢC NÉN THẾ NÀO» LÀ NHÓM THƯỜNG TRỰC, KHÔNG NẰM TRONG «NÂNG CAO»

                Bốn ô này trả lời cùng một câu với CHẾ ĐỘ CẮT ngay trên chúng — «file ra được nén thế nào, đựng trong
                vỏ gì, chạy mấy luồng». Nằm trong một khối GẬP ĐƯỢC thì một cú bấm nhầm vào <summary> có thể giấu mất
                cả bộ nén lẫn nấc chất lượng. «Advanced» chỉ giữ năm ô tick.

                `check:cut:chatluong` đọc «{cờ} {giá trị}» ở dòng `hint` của ô chất lượng.
                ══════════════════════════════════════════════════════════════════════════════ */}


            {/*
              BỘ NÉN — ô duy nhất GHI `RenderSettings.encoder`: hộp thoại này hỏi `hardwareEncoder(cutSettings.encoder)`
              để in tên chip, `engine/ffmpegArgs.ts` dựng `-c:v` theo nó, `core/fingerprint.ts` băm nó vào con dấu lô.

              ĐẶT Ở ĐÂY, ngay dưới CHẾ ĐỘ CẮT, chứ không xuống hàng CONTAINER/SONG SONG: đây là câu hỏi CÙNG LOẠI với
              FAST COPY / FRAME EXACT — «file ra được nén thế nào» — còn hai ô kia là vỏ chứa và chuyện xếp lịch.
              Full-width vì nó cần một dòng `hint` nói tên bộ nén THẬT sẽ chạy.

              KHÔNG khoá ô này khi đang FAST COPY, dù `RenderSettings.encoder` ghi «Only used by precise»: clip tự ghim
              `cutMode: 'precise'` và clip mang overlay/caption/nhạc vẫn bị ép nén lại giữa một lô copy
              (`resolveCutMode` + `planAddIns`), nên ô mờ đi sẽ là nói dối đúng vào những clip mà nó chi phối. Thay vì
              khoá, `hint` nói thẳng nó chạm tới ai.
            */}
            <Field
              label={t('Encoder')}
              htmlFor="bulk-encoder"
              hint={
                cutSettings.mode === 'copy'
                  ? t('Only the clips that must be re-encoded anyway go through {name}.', { name: boNenThuc })
                  : t('Every clip in this batch goes through {name} on this machine.', { name: boNenThuc })
              }
              /* Lời giảng dài (vì sao chỉ chạm clip nén lại · HEVC hơn kém gì) vào chấm «?». */
              info={`${
                cutSettings.mode === 'copy'
                  ? t('Fast copy re-compresses nothing, so this reaches only the clips that must be re-encoded anyway - the ones carrying an overlay, a caption or music.') + ' '
                  : ''
              }${t('HEVC writes a file roughly a third smaller at the same quality, but older players and some editing software cannot open it. Automatic means H.264, which every machine can play. Changing this marks every clip already cut as out of date, because the files on disk were written by the other one.')}`}
            >
              <Select
                id="bulk-encoder"
                value={cutSettings.encoder}
                disabled={rendering}
                onChange={(e) =>
                  setCutSettings({ encoder: e.target.value as RenderSettings['encoder'] })
                }
              >
                {(
                  Object.entries(LUA_CHON_BO_NEN) as [
                    RenderSettings['encoder'],
                    { nhan: string; an: boolean },
                  ][]
                )
                  .filter(([val, o]) => !o.an || cutSettings.encoder === val)
                  .map(([val, o]) => (
                    <option key={val} value={val}>
                      {o.nhan}
                    </option>
                  ))}
              </Select>
            </Field>

            {/*
              NẤC CHẤT LƯỢNG — bảng nấc + con số đo ở khối chú thích của `NAC_CHAT_LUONG` phía trên; ở đây chỉ còn ba
              quyết định về MÀN HÌNH:

              1. ĐẶT NGAY DƯỚI BỘ NÉN. Ba ô CHẾ ĐỘ CẮT → BỘ NÉN → CHẤT LƯỢNG trả lời cùng một câu theo thứ tự hẹp dần:
                 «có nén lại không» → «nén bằng gì» → «nén chặt tới đâu».
              2. FULL-WIDTH vì `hint` của nó là một câu dài phải nói ba chuyện: đang đi đường nào, cờ nào với giá trị
                 nào, và (khi FAST COPY) nó chạm tới những clip nào.
              3. KHOÁ KHI ProRes. `coChatLuongThuc` trả null nghĩa là `encodeArgs` không sinh cờ chất lượng nào cho bộ
                 nén ấy — ProRes 422 HQ ghi ở mức cố định `-profile:v 3`. Để ô bấm được lúc ấy là một cái nút không
                 làm gì; và `quality` nằm trong ô 14 của con dấu nên cú bấm vô nghĩa ấy vẫn làm CẢ BĂNG clip stale.
            */}
            <Field
              label={t('Quality')}
              htmlFor="bulk-quality"
              hint={
                !coChatLuong
                  ? t('ProRes 422 HQ writes at one fixed level of its own, so this dial does not reach it. Pick Automatic or HEVC to use it.')
                  : /* Cờ THẬT engine sẽ dùng — gate check:cut:chatluong đọc «{flag} {value}» ở đây. */
                    `${boNenThuc} · ${coChatLuong.co} ${coChatLuong.giaTri}`
              }
              info={[
                coChatLuong === null
                  ? ''
                  : coChatLuong.co === '-crf'
                    ? t('No video chip in play: {name} takes this as {flag} {value}, the real CRF scale - lower is sharper and heavier.', { name: boNenThuc, flag: coChatLuong.co, value: coChatLuong.giaTri })
                    : t('{name} does not understand CRF. This step becomes {flag} {value} on the chip\'s own scale, which still changes the file but is not the same number as CRF.', { name: boNenThuc, flag: coChatLuong.co, value: coChatLuong.giaTri }),
                cutSettings.mode === 'copy'
                  ? t('Fast copy re-compresses nothing, so this reaches only the clips that must be re-encoded anyway.')
                  : '',
                t('Measured on this machine, one 6-second 720x1280 clip through the software path: client delivery 1858 KB, balanced 1458 KB, light for web 724 KB. Changing this marks every clip already cut as out of date, because the files on disk were written at the other level.'),
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <Select
                id="bulk-quality"
                value={String(cutSettings.quality)}
                disabled={rendering || !coChatLuong}
                onChange={(e) => setCutSettings({ quality: parseInt(e.target.value, 10) })}
              >
                {nacLa !== null && (
                  <option value={String(nacLa)}>
                    {t('Custom - CRF {crf}', { crf: String(nacLa) })}
                  </option>
                )}
                {NAC_CHAT_LUONG.map((n) => (
                  <option key={n.crf} value={String(n.crf)}>
                    {n.nhan}
                  </option>
                ))}
              </Select>
            </Field>

            {/*
              ══════════════════════════════════════════════════════════════════════════════════
              KHỔ HÌNH · FPS · BITRATE
              ══════════════════════════════════════════════════════════════════════════════════
              «Bản 1080p nhẹ để up Facebook» phải làm được trong một lượt nén, không phải ra 4K rồi mở phần mềm khác
              để hạ khổ.

              ĐẶT NGAY DƯỚI BA Ô «NÉN THẾ NÀO», cùng dãy hẹp dần: có nén lại không → nén bằng gì → nén chặt tới đâu →
              RA KHỔ NÀO, MẤY HÌNH MỘT GIÂY, GHIM BAO NHIÊU Mbps.

              HAI Ô ĐẦU MỘT HÀNG (grid-2) chứ không full-width: nhãn của chúng ngắn, và cột cài đặt này đã chật — hộp
              gãy ba cột ở 1100 px. Ô bitrate xuống dòng riêng vì `hint` của nó phải nói ra chuyện loại trừ với nấc
              chất lượng.
            */}
            <div className="grid grid-cols-2 gap-3">
              <Field
                label={t('Output size')}
                htmlFor="bulk-kho-hinh"
                hint={
                  cutSettings.khoHinhRa === null
                    ? undefined
                    : t('Measured on the short edge, so a vertical master comes out {w} wide.', {
                        w: String(cutSettings.khoHinhRa),
                      })
                }
                info={t('The number is the SHORT edge, which is what every platform means by 1080p: a 3840x2160 master comes out 1920x1080, and a 2160x3840 vertical master comes out 1080x1920. Nothing is ever scaled up - a 720p source asked for 1080p stays 720p. Changing this marks every clip already cut as out of date, because the files on disk were written at the other size.')}
              >
                <Select
                  id="bulk-kho-hinh"
                  value={String(cutSettings.khoHinhRa ?? 'nguon')}
                  disabled={rendering}
                  onChange={(e) =>
                    setCutSettings({
                      khoHinhRa: (e.target.value === 'nguon'
                        ? null
                        : parseInt(e.target.value, 10)) as KhoHinhRa,
                    })
                  }
                >
                  {NAC_KHO_HINH.map((n) => (
                    <option key={String(n.gia ?? 'nguon')} value={String(n.gia ?? 'nguon')}>
                      {n.nhan}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label={t('Frame rate')}
                htmlFor="bulk-fps"
                info={t('Frames are dropped or repeated to reach the number you pick; nothing is invented. Going from 60 to 30 halves the frames and roughly halves the file. Changing this marks every clip already cut as out of date.')}
              >
                <Select
                  id="bulk-fps"
                  value={String(cutSettings.fpsRa ?? 'nguon')}
                  disabled={rendering}
                  onChange={(e) =>
                    setCutSettings({
                      fpsRa: (e.target.value === 'nguon'
                        ? null
                        : parseInt(e.target.value, 10)) as FpsRa,
                    })
                  }
                >
                  {NAC_FPS.map((n) => (
                    <option key={String(n.gia ?? 'nguon')} value={String(n.gia ?? 'nguon')}>
                      {n.nhan}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {/*
              NỀN KHI NỐI NGUỒN KHÁC TỈ LỆ (HM-FC-14) — cùng họ «ra khổ nào» nên đứng ngay dưới
              hàng khổ/fps. Mặc định viền đen (quyết định 19); nền mờ dùng CHUNG một filtergraph với
              clip ảnh (`engine/nenMo.ts`). Ô này vào con dấu lô như mọi ô đổi byte khác.
            */}
            <Field
              label={t('Mixed frame shapes')}
              htmlFor="bulk-nen-khac-ti-le"
              hint={
                cutSettings.nenKhacTiLe === 'mo'
                  ? t('Only merged clips that join sources of different shapes change; every other file renders as before.')
                  : undefined
              }
              info={t('When a merged clip joins a horizontal source into a vertical reel (or the other way), the empty part of the frame is filled. Black bars are what every earlier version wrote. Blurred fill uses the same shot, zoomed to cover the frame, blurred and darkened slightly - those clips take about twice as long to render, because the empty part is now picture instead of black. Changing this marks every clip already cut as out of date.')}
            >
              <Select
                id="bulk-nen-khac-ti-le"
                value={cutSettings.nenKhacTiLe ?? 'den'}
                disabled={rendering}
                onChange={(e) => setCutSettings({ nenKhacTiLe: e.target.value === 'mo' ? 'mo' : undefined })}
              >
                <option value="den">{t('Black bars (default)')}</option>
                <option value="mo">{t('Blurred fill')}</option>
              </Select>
            </Field>

            {/*
              BẢN DỌC 9:16 TỪ NGUỒN NGANG (HM-AI-22) — cùng họ «ra khổ nào», đứng ngay dưới ô nền. Quyết
              định 19: TUỲ CHỌN RIÊNG, mặc định giữ khung nguồn; chọn lại mặc định thì GỠ khoá (không ghi 'tat')
              để file dự án chưa từng bật giữ nguyên từng byte. Chỉ clip NGANG đổi khung; vào con dấu lô.
            */}
            <Field
              label={t('Vertical 9:16 version')}
              htmlFor="bulk-ban-doc"
              hint={
                cutSettings.banDoc === 'bamMat'
                  ? t('Faces are read in every horizontal clip before the batch starts. Anything outside the window, such as a logo in a corner or a long caption line, is cut off.')
                  : cutSettings.banDoc === 'nenMo'
                    ? t('Horizontal clips sit whole in the middle of a vertical frame over a blurred copy of themselves.')
                    : undefined
              }
              info={t('For reels from a drone or a horizontal camera. Only horizontal clips change; vertical clips keep their frame but are re-encoded with the batch. Follow faces cuts a 9:16 window the full height of the shot and slides it smoothly after the main face (sampled 5 times a second); the file keeps the source height, so a 4K master comes out 1216x2160 - pick 1080p above for 1080x1920. Blurred fill keeps the whole shot and renders about twice as long. Changing this marks every clip already cut as out of date.')}
            >
              <Select
                id="bulk-ban-doc"
                value={cutSettings.banDoc ?? 'tat'}
                disabled={rendering}
                onChange={(e) =>
                  setCutSettings({
                    banDoc: e.target.value === 'nenMo' || e.target.value === 'bamMat' ? e.target.value : undefined,
                  })
                }
              >
                <option value="tat">{t('Keep the source frame (default)')}</option>
                <option value="bamMat">{t('9:16 - follow faces')}</option>
                <option value="nenMo">{t('9:16 - whole shot, blurred fill')}</option>
              </Select>
            </Field>

            {/*
              BITRATE — KHOÁ KHI ProRes, cùng luật với nấc chất lượng ngay trên: `coChatLuongThuc`
              trả `null` nghĩa là bộ nén ấy không đọc cờ nào trong họ này (ProRes 422 HQ ghi ở mức
              cố định `-profile:v 3`). Để ô bấm được lúc ấy là dựng một cái nút không làm gì — thứ
              luật app cấm — và tệ hơn: ô này nằm trong con dấu lô, nên cú bấm vô nghĩa vẫn bắt cắt
              lại cả băng.
            */}
            <Field
              label={t('Target bitrate')}
              htmlFor="bulk-bitrate"
              hint={
                cutSettings.encoder === 'prores'
                  ? t('ProRes 422 HQ writes at one fixed level of its own, so a bitrate target does not reach it.')
                  : cutSettings.bitrateRa === null
                    ? undefined
                    : `${boNenThuc} · -b:v ${cutSettings.bitrateRa * 1000}k`
              }
              info={t('A bitrate target and the quality step are two modes, not two dials: pick a target and the quality step stops being sent to FFmpeg. Use it when someone asked for a number - "H.264 1080p25, 25 Mbps maximum" - and leave it on the quality step otherwise, which keeps the picture even and lets the size fall where it falls.')}
            >
              <Select
                id="bulk-bitrate"
                value={String(cutSettings.bitrateRa ?? 'crf')}
                disabled={rendering || cutSettings.encoder === 'prores'}
                onChange={(e) =>
                  setCutSettings({
                    bitrateRa: e.target.value === 'crf' ? null : parseInt(e.target.value, 10),
                  })
                }
              >
                {bitrateLa !== null && (
                  <option value={String(bitrateLa)}>
                    {t('Custom - {n} Mbps', { n: String(bitrateLa) })}
                  </option>
                )}
                {NAC_BITRATE.map((n) => (
                  <option key={String(n.gia ?? 'crf')} value={String(n.gia ?? 'crf')}>
                    {n.nhan}
                  </option>
                ))}
              </Select>
            </Field>

            {/*
              NÓI RA, KHÔNG ÂM THẦM. `-c copy` không hạ nổi khổ, không đổi nổi fps, không ghim nổi
              bitrate — nên ba ô trên ÉP cả lô rời khỏi «tốc độ đĩa». Đó là hàng chục phút mỗi lô
              (đo: FAST COPY dưới 30 giây cho lô 21 clip, FRAME EXACT ~50 phút cùng lô), và người
              dựng phải biết TRƯỚC khi bấm, không phải bằng cách ngồi đợi.
            */}
            {/* `text-caption text-warn-ink` — khuôn câu cảnh báo của kho. `amber-*` là TOKEN MA (`index.css` không
                sinh CSS cho nó, câu cảnh báo sẽ hiện KHÔNG MÀU) và `leading-snug` đè line-height của token —
                `check:tokens` bắt cả hai. */}
            {cutSettings.mode === 'copy' && epNenLaiVi && (
              <p className="text-caption text-warn-ink">
                {t('FAST COPY cannot resize, change the frame rate or hold a bitrate, so every clip in this batch will be re-encoded instead. Set all three back to "Same as source" to keep disk speed.')}
              </p>
            )}

            {/* Container + concurrency */}
            {/*
              Two fields on one row, so both selects are the same control: 32px tall with the 12px horizontal padding
              that height carries, labelled with the caps label token — a height nothing else in the dialog shares is
              how rows stop lining up.
            */}
            {/* Neither select carries a shadow: a 32px control with a card's 32px pool under it looks heavy; a
                control is flat and keeps its hairline, like every <Button> beside it. */}
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Container')} htmlFor="bulk-container">
                <Select
                  id="bulk-container"
                  value={cutSettings.container}
                  disabled={rendering}
                  onChange={(e) =>
                    setCutSettings({
                      container: e.target.value as 'same' | 'mp4' | 'mov' | 'mkv',
                    })
                  }
                >
                  <option value="same">{t('Same as source')}</option>
                  <option value="mp4">MP4</option>
                  <option value="mov">MOV</option>
                  <option value="mkv">MKV</option>
                </Select>
              </Field>

              <Field label={t('Parallel')} htmlFor="bulk-parallel">
                <Select
                  id="bulk-parallel"
                  value={cutSettings.concurrency}
                  disabled={rendering}
                  onChange={(e) => setCutSettings({ concurrency: parseInt(e.target.value, 10) })}
                >
                  <option value={1}>{t('1 clip')}</option>
                  <option value={2}>{t('2 clips')}</option>
                  <option value={4}>{t('4 clips')}</option>
                </Select>
              </Field>
            </div>
            {/* THƯ MỤC RA ĐỨNG TRƯỚC «NÂNG CAO»: cột này CUỘN (nội dung ~1 040 px trong khung 660 px ở 1440×900), và
                ở cuối một cột cuộn «ghi clip vào đâu» — câu hỏi bắt buộc phải trả lời trước khi bấm — nằm dưới đáy màn.
                Đặt trên khối gập là chỗ nó luôn nhìn thấy được ngay khi mở hộp. */}

            {/* Destination Output Folder. NO `border-t`, same call as the switch group above. */}
            <div>
              <Field label={t('Output folder')}>
              {/* Not disabled for `!canChooseDir`. A button whose only explanation lives in a
                  `title` is a dead control to the person who needs it; `handleSelectFolder`'s
                  `unsupported` branch already puts the real reason into `preflightError`, which is
                  rendered on screen a few lines below. The Control Center solves it the same way. */}
              <Button
                type="button"
                onClick={handleSelectFolder}
                disabled={rendering}
                variant="secondary"
                className="w-full justify-start"
                icon={<Folder className="text-brand" />}
                title={
                  canChooseDir
                    ? t('Choose where the clips are written')
                    : t('This build cannot write into a folder you choose - click to see why')
                }
              >
                {/* A path is data you read across, not prose: mono, and it truncates from the end. */}
                <span className="min-w-0 truncate text-mono">
                  {cutSettings.outputDir || t('Choose folder…')}
                </span>
              </Button>
              </Field>
              {!canCut && (
                <Callout tone="warn" className="mt-3">
                  {/* Câu giới hạn của engine cũng qua t() — không để Anh–Việt lẫn lộn. */}
                  {engine.capabilities.limitation
                    ? t(engine.capabilities.limitation)
                    : t('This build cannot cut video.')}{' '}
                  {t('Use Export script below and run the file on a machine with FFmpeg.')}
                </Callout>
              )}
            </div>


            {/*
              «ADVANCED» MỞ SẴN KHI VÀO HỘP: không bắt mở thêm mới thấy setting cần chỉnh. Nó là chỗ ở của MANIFEST,
              ĐỘ LỆCH KEYFRAME, GHI ĐÈ, TIỀN TỐ SỐ và CHUẨN ÂM LƯỢNG — năm ô người dựng đụng vào trước mỗi lô, không
              phải nút bí hiểm.

              `defaultOpen` chứ không phải ép `open`: khối vẫn GẬP TAY được. Trạng thái gập không cần nhớ qua các lần
              mở — component này trả `null` khi hộp đóng (xem `if (!isBulkRenderOpen)`), nên mỗi lần mở là một lượt
              mount mới và «mặc định» lại đúng là mặc định.

              `id` để `check:cut:hoprender` đọc thẳng `<details>.open` — không có nó thì phép canh phải dò theo chữ
              «Advanced», tức là gãy ngay lần đổi từ đầu tiên.
            */}
            <Disclosure id="bulk-advanced" tone="sunken" defaultOpen summary={t('Advanced')}>
              <div className="mt-2 space-y-4">

            {/* Switches. NO `border-t`: a rule between two groups inside one white <Card> is line-work; `pt-4` keeps
                the 16px gap. */}
            <div className="space-y-2 pt-4">
              {(
                [
                  {
                    key: 'manifest',
                    label: t('Write manifest.json'),
                    hint: t('Carries the part, product and detail columns beside the clips.'),
                    checked: cutSettings.writeManifest,
                    disabled: rendering,
                    onChange: () => setCutSettings({ writeManifest: !cutSettings.writeManifest }),
                  },
                  /* TỜ DUYỆT + ẢNH BÌA (HM-FC-25) — cạnh manifest vì cùng một loại: file THÊM bên cạnh
                     clip, không đổi byte clip. Chỉ bản cài: bản web không có ffmpeg để làm — «KHÔNG NÚT
                     GIẢ». Mặc định tắt (trường vắng): thêm file vào thư mục giao khách phải là lựa chọn. */
                  ...(canCut
                    ? [
                        {
                          key: 'toduyet',
                          label: t('Contact sheet + cover image'),
                          hint: t(
                            'Beside each clip: a 6 x 5 grid of 30 frames and one full frame for the cover that is never black.',
                          ),
                          checked: cutSettings.toDuyetAnhBia === true,
                          disabled: rendering,
                          onChange: () => setCutSettings({ toDuyetAnhBia: cutSettings.toDuyetAnhBia !== true }),
                          /* Tên hai file và CÁI GIÁ, nói ra màn NGAY DƯỚI hàng khi bật (cùng nếp chuẩn âm
                             lượng): mỗi clip được đọc lại trọn một lượt sau khi ghi. Đặt dưới cả danh sách
                             thì câu này rơi giữa công tắc chuẩn âm lượng và ô «Đích âm lượng» của nó —
                             đọc như lời giải thích của chuẩn âm lượng (thấy trên bàn xem 24/09). */
                          khiBat: t(
                            'Writes <name>_contact.jpg and <name>_poster.jpg next to each clip and lists them in manifest.json. The cover tries the first frame, 1 s in, then the middle, and skips black ones. Each clip is read once more after it is written.',
                          ),
                        },
                      ]
                    : []),
                  {
                    key: 'drift',
                    label: t('Measure keyframe drift'),
                    hint: t(
                      'One extra probe per copied clip. Shows how early each cut really starts, on the clip in the timeline and in the manifest.',
                    ),
                    checked: measureDrift,
                    disabled: rendering,
                    onChange: () => setMeasureDrift((v) => !v),
                  },
                  {
                    key: 'overwrite',
                    /**
                     * On by default, with a warning the moment anyone turns it off. Off emits `-n`, and FFmpeg's `-n` against
                     * an existing file exits ZERO: the row goes green, the old file's size is reported as if it had just been
                     * written, the clip is listed in manifest.json — and a restart after a stopped batch would report clips
                     * "written" while leaving the corrupt half-file in place.
                     */
                    label: t('Overwrite existing files'),
                    hint: t('On (recommended): cutting again really replaces the clips in the folder.'),
                    checked: cutSettings.overwrite,
                    disabled: rendering,
                    onChange: () => setCutSettings({ overwrite: !cutSettings.overwrite }),
                  },
                  {
                    key: 'prefix',
                    label: t('Prefix names with 01_, 02_ ...'),
                    hint: t('Column F names are already complete; this only adds playback order.'),
                    checked: indexPrefix,
                    disabled: rendering,
                    onChange: () => setCutSettings({ indexPrefix: !indexPrefix }),
                  },
                  {
                    /**
                     * CHUẨN ÂM LƯỢNG CẢ BĂNG — mỗi bản giao cùng một mức to nhỏ.
                     *
                     * Ở CẢ LÔ chứ không trên thẻ clip, và đó là chính nội dung của tính năng: đo và nắn MỘT LẦN cho cả reel.
                     * Chuẩn từng clip là mỗi clip to bằng nhau nhưng khác chất, nối lại nghe như thang máy.
                     */
                    key: 'amluong',
                    label: t('Normalise loudness across the whole reel'),
                    hint: t(
                      'Two passes: one listens to the whole reel to measure it, the second sets the level. Only merged reels are levelled - separate clips are left alone on purpose.',
                    ),
                    checked: cutSettings.chuanAmLuong,
                    disabled: rendering,
                    onChange: () => setCutSettings({ chuanAmLuong: !cutSettings.chuanAmLuong }),
                  },
                  /* GIỮ 10-BIT (HM-FC-16) — trường TUỲ CHỌN, tắt là GỠ khoá (`BAY-FAST-CUT.md` §C-63). Khoá
                     hàng khi bộ nén không chở được Main10 — câu trả lời là CHÍNH `muoiBitHieuLuc` với chip thật
                     của máy, không chép luật. */
                  {
                    key: 'muoibit',
                    label: t('Keep 10-bit colour (HEVC Main10)'),
                    hint:
                      cutSettings.encoder !== 'hevc'
                        ? t('Pick HEVC as the encoder first - 10-bit H.264 does not play on Apple devices.')
                        : t('Needs the Mac video chip (VideoToolbox). The software HEVC encoder in this build writes 8-bit only.'),
                    checked: cutSettings.giu10bit === true,
                    disabled: rendering || !muoiBitHieuLuc({ ...cutSettings, giu10bit: true }, hwEncoder),
                    onChange: () => setCutSettings({ giu10bit: cutSettings.giu10bit === true ? undefined : true }),
                    khiBat: t(
                      'Re-encoded clips come out HEVC Main10: smoother skies and skin gradients from 10-bit phone footage, a slightly bigger file. Every clip of the batch gets it, 8-bit sources too, so merged reels join cleanly. Effects that work in 8-bit (colour dials, overlays) still round those clips to 8-bit steps.',
                    ),
                  },
                  /* HẠ VỀ STEREO (TAY-A3) — trường TUỲ CHỌN, tắt là GỠ khoá. Mặc định giữ bố cục kênh (5.1 ⇒ AAC 512k,
                     `BITRATE_AAC_THEO_KENH`); hạ chỉ khi người dựng chọn ở đây, không bao giờ im lặng. */
                  {
                    key: 'hastereo',
                    label: t('Downmix surround sound to stereo'),
                    hint: t(
                      'Off: surround sound keeps every channel (5.1 at 512 kbps), also with volume, fade, noise reduction or speed on the clip. Music, B-roll sound and merged reels that mix it down cannot render until you switch this on. On: every re-encoded clip is downmixed. Copied clips always keep their sound untouched.',
                    ),
                    checked: cutSettings.haStereo === true,
                    disabled: rendering,
                    onChange: () => setCutSettings({ haStereo: cutSettings.haStereo === true ? undefined : true }),
                  },
                ]
              ).map((row) => (
                <div key={row.key}>
                  <label
                    className={`flex items-start gap-2 text-body text-ink ${
                      row.disabled ? 'opacity-50' : 'cursor-pointer'
                    }`}
                    title={row.hint}
                  >
                    {/* The box is centred inside one 20px body line rather than pushed down by a
                        2px margin, so a label that wraps to two lines still has its tick on the
                        first one. */}
                    <span className="inline-flex h-5 shrink-0 items-center">
                      <input
                        type="checkbox"
                        checked={row.checked}
                        disabled={row.disabled}
                        onChange={row.onChange}
                        className="size-4 accent-brand"
                      />
                    </span>
                    <span>{row.label}</span>
                  </label>
                  {/* On screen while the row is greyed, not only in a `title`: the reason a control is dead is the one
                      thing that may never be invisible (see `resolvePrimary`). */}
                  {/* ml-6 is not a guess: 16px box + 8px gap, so the hint starts on the same left
                      edge as the label above it. */}
                  {row.disabled && !rendering && (
                    <p className="mt-1 ml-6 text-caption text-ink-soft">
                      {row.hint}
                    </p>
                  )}
                  {'khiBat' in row && row.checked && !row.disabled && (
                    <p className="mt-1 ml-6 text-caption text-ink-soft">{row.khiBat}</p>
                  )}
                </div>
              ))}
            </div>

            {/* CHUẨN ÂM LƯỢNG — đích, và CÁI GIÁ nói thẳng ra màn hình.
                Cái giá là một lượt đọc HẾT reel trước lượt ghi. Giấu nó đi thì lần render đầu
                tiên sau khi bật ô này trông như app treo giữa chừng — và người đang chờ giao băng
                không có cách nào biết là nó đang làm đúng việc. */}
            {cutSettings.chuanAmLuong && (
              <div className="mt-2 ml-6 space-y-2">
                <Field
                  label={t('Loudness target')}
                  htmlFor="bulk-amluong"
                  info={t(
                    'Turning this on adds a measuring pass at render time - about half a minute on a long reel. The app is not stuck: it is listening to the whole tape to level it.',
                  )}
                >
                  <Select
                    id="bulk-amluong"
                    value={cutSettings.mucAmLuong}
                    disabled={rendering}
                    onChange={(e) =>
                      setCutSettings({ mucAmLuong: e.target.value as 'mang' | 'phatsong' })
                    }
                  >
                    <option value="mang">{t('-14 LUFS - YouTube, Facebook, TikTok')}</option>
                    <option value="phatsong">{t('-23 LUFS - broadcast (EBU R128)')}</option>
                  </Select>
                </Field>
              </div>
            )}

            {/* The one switch in this panel that can make the app lie to you. */}
            {!cutSettings.overwrite && (
              <Callout tone="warn">
                {t(
                  "With overwrite off, a clip whose file is already in the folder is NOT written - and this machine's FFmpeg reports that as a success, so the row will go green anyway. Leave it on unless the folder is empty.",
                )}
              </Callout>
            )}

              </div>
            </Disclosure>

            </div>
          </Card>

          {/* Cột 2: DANH SÁCH FILE SẼ GHI RA — cột duy nhất dài vô hạn theo số clip, nên nó nhận phần bề ngang dư
              (`1fr`) và trọn chiều cao còn lại của cột. */}
          <Card
            padding="sm"
            /* KHÔNG `overflow-y-auto` ở thẻ này: chuỗi flex đi tiếp xuống danh sách file
               (`lg:flex-1`) để chính danh sách cuộn. */
            className="flex max-h-full flex-col overflow-hidden rounded-control p-3 shadow-none @min-[560px]:col-start-2 @min-[560px]:row-span-2 @min-[560px]:row-start-1 @min-[560px]:min-h-0 @min-[1100px]:col-start-2 @min-[1100px]:row-span-1"
            title={
              <DialogHeading step={2}>
                {t('Output files ({count})', { count: shownPlan?.items.length ?? 0 })}
              </DialogHeading>
            }
          >
              {/* THÂN CỘT 2 = ĐÚNG DANH SÁCH FILE, không gì khác: callout nguồn, số của lô, tiến độ và kết quả ở cột 3,
                  nên danh sách không bị bóp lại còn vài hàng đúng lúc có nhiều cảnh báo nhất. */}
              <div className="flex min-h-0 flex-1 flex-col">
              {/* Clip list, showing the name that will actually be written. Từ 560px (container): bỏ trần 256px,
                  `flex-1` lấp hết chiều cao còn lại của cột; hẹp hơn thì giữ trần `max-h-64`. */}
              <div className="max-h-64 min-h-0 space-y-2 overflow-y-auto pr-1 @min-[560px]:max-h-none">
                {!shownPlan || shownPlan.items.length === 0 ? (
                  <div className="py-8 text-center text-body text-ink-soft">
                    {t('No clip is marked KEEP.')}
                  </div>
                ) : (
                  shownPlan.items.map((item) => {
                    const entry = progress[item.segmentId];
                    const status = rowStatus(item.segmentId);
                    const nguon = nguonOAnh(item);
                    return (
                      <ListRow
                        key={item.segmentId}
                        /* Dấu neo của gate `check:cut:hoprender` nhóm H — nó đếm trong PHẠM VI
                           một hàng (ví dụ: độ dài clip chỉ được in một chỗ), nên phải có một
                           cách gọi tên «cái hàng» mà không dò theo className. */
                        data-hang-xuat=""
                        tone={status === 'failed' ? 'error' : 'default'}
                        // items-start because the row is several lines deep; the index below then
                        // carries its own one-line-tall box so it still sits on the filename.
                        className="items-start px-3 py-2"
                        icon={
                          <OAnhHangXuat
                            url={nguon.url}
                            path={nguon.path}
                            start={item.start}
                            floorSec={nguon.floorSec}
                            index={item.index}
                            doDai={formatDuration(item.durationSec)}
                          />
                        }
                        // The tooltip stays on the filename itself, exactly where it was.
                        title={<span title={item.fileName}>{item.fileName}</span>}
                        /* ════════════════════════════════════════════════════════════════════
                           Ổ PHẢI = MỘT CỘT DỌC: HUY HIỆU TRÊN, TRẠNG THÁI DƯỚI

                           Huy hiệu đứng ở MỘT cột phải, canh mép phải, cùng một chỗ ở mọi hàng: quét dọc một lần thấy hết clip
                           nào nén lại, và tên clip giữ trọn bề ngang bên trái (huy hiệu chảy trong thân hàng thì mép trái của nó
                           nhảy theo độ dài từng cái và khối màu nằm sát nội dung chính).

                           HUY HIỆU CHẾ ĐỘ Ở TRÊN, TRẠNG THÁI Ở DƯỚI chứ không ngược: huy hiệu có mặt ở mọi hàng và mọi lúc, trạng
                           thái chỉ mọc khi lô đã chạy — cái luôn có ở trên thì hàng không tự đội tên clip lên xuống 24px giữa lúc
                           render.
                           ════════════════════════════════════════════════════════════════════ */
                        trailing={
                          /* `data-o-phai` là dấu neo của nhóm phép I trong `check:cut:hoprender`: nó đo rằng huy hiệu chế độ NẰM
                             TRONG ổ phải chứ không chảy vào thân hàng — thứ phân biệt là CHA của cái chip, không phải className. */
                          <span data-o-phai="" className="flex flex-col items-end gap-1.5">
                          <span className="flex flex-wrap items-center justify-end gap-1.5">
                          {/* MỘT HUY HIỆU «RE-ENC +2», không phải hai: «+2» là LÝ DO của «RE-ENC» (hai add-in nung vào hình thì
                              clip buộc phải nén lại), và hai huy hiệu kể một chuyện là badge lặp. Không mất một chữ số nào;
                              tooltip nói đủ lý do nén lại lẫn số add-in. */}
                          <Chip
                            tone={item.mode === 'copy' ? 'neutral' : 'blue'}
                            shape="square"
                            icon={item.addInCount > 0 ? <Layers /> : undefined}
                            title={
                              (item.mode === 'copy'
                                ? t('Stream copy - the source bytes, untouched')
                                : t('Re-encoded - {reason}', {
                                    reason: item.reencodeReason ?? t('set to FRAME EXACT'),
                                  })) +
                              (item.addInCount > 0
                                ? ` · ${t('{count} add-in(s) burned into this clip', { count: item.addInCount })}`
                                : '')
                            }
                          >
                            {item.mode === 'copy' ? t('COPY') : t('RE-ENC')}
                            {item.addInCount > 0 ? ` +${item.addInCount}` : ''}
                          </Chip>

                          {/* File gộp: N mảnh nối thành MỘT file — nói ngay trên hàng, vì tổng
                              thời lượng và tên _GOP sẽ khó hiểu nếu không có nó. */}
                          {item.pieces && (
                            <Chip
                              tone="blue"
                              shape="square"
                              icon={<Layers />}
                              title={t('This row is a merged group: the clips are cut and joined into one file, in timeline order')}
                            >
                              {t('MERGED {count}', { count: item.pieces.length })}
                            </Chip>
                          )}

                          {/* The clip's own sound is dropped. Costs no re-encode - `-an` is not a
                              filter - so this badge can sit beside COPY without contradicting it. */}
                          {item.addIns?.muteSource && (
                            <Chip
                              shape="square"
                              title={t('This clip is muted on the timeline, so it is written without the source audio')}
                            >
                              {t('MUTED')}
                            </Chip>
                          )}
                          </span>
                          {status === 'rendering' ? (
                            // 24px, the chip height — this slot shows a Chip on every other row, so
                            // the trailing column has one height all the way down.
                            <span className="inline-flex h-control-chip items-center gap-1.5 text-label-lc text-brand-ink">
                              <Loader2 className="size-3.5 animate-spin" />
                              {/*
                                A stream copy reports no usable timestamp: '-avoid_negative_ts
                                make_zero' rebases the output clock, so FFmpeg prints
                                time=00:00:00.00 from the first stats line to the last (measured,
                                including with -progress). Dropping the flag would fix the number
                                and break the clips - they would open at the source's timecode -
                                so the reporting is what gives. Rather than show a bar frozen at
                                0%, say what is happening. Copy runs at ~60x realtime, so this
                                state lasts a second or two; a re-encode does report real progress
                                and shows the percentage.
                              */}
                              {/* CHẶNG «Đang cân tiếng» đứng TRƯỚC con số phần trăm:
                                  lượt ĐO của chuẩn âm lượng chạy lại thanh tiến độ từ đầu một lần
                                  nữa trên cùng một dòng, và không có chữ này thì nó chỉ trông như
                                  một cú tụt về 0 không ai giải thích. */}
                              {/* Chặng «đang đo rung» — lượt ffmpeg thứ nhất của clip bật
                                  chống rung, chiếm 0…55 của thang; không có chữ này thì hàng trông như
                                  cắt chậm gấp 4,6 lần. Câu thường, không viết hoa. */}
                              {entry?.chang === 'canTieng'
                                ? t('Levelling audio')
                                : entry?.chang === 'doRung'
                                  ? t('Measuring shake')
                                  : entry?.chang === 'toDuyet'
                                    ? t('Making contact sheet')
                                    : (entry?.progressPercent ?? 0) > 0
                                    ? `${entry?.progressPercent}%`
                                    : t('Cutting')}
                            </span>
                          ) : status === 'completed' ? (
                            // Glyphs go in bare: Chip sizes its own marker to 14px, so a pasted
                            // h-3 w-3 would only be an out-of-scale number for it to override.
                            <Chip tone="green" icon={<CheckCircle2 />}>
                              {t('DONE')}
                            </Chip>
                          ) : status === 'failed' ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Chip tone="red" icon={<AlertCircle />}>
                                {t('Error')}
                              </Chip>
                              <IconButton
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => runBatch([item.segmentId])}
                                disabled={rendering}
                                title={t('Cut this clip again (overwrites any partial file)')}
                                aria-label={t('Retry {name}', { name: item.fileName })}
                              >
                                <RotateCcw />
                              </IconButton>
                            </span>
                          ) : status === 'cancelled' ? (
                            <Chip icon={<Ban />}>{t('CANCELLED')}</Chip>
                          ) : status === 'queued' ? (
                            <Chip>{t('QUEUED')}</Chip>
                          ) : /* HÀNG NGHỈ KHÔNG CÓ DÒNG TRẠNG THÁI. Độ dài
                                 clip là HUY HIỆU TRÊN Ô ẢNH — thấy được ở MỌI trạng thái, kể cả
                                 khi chip DONE đang chiếm ổ phải. In cả hai chỗ là kể một chuyện
                                 hai lần trong một hàng. */
                          null}
                          {/* DUNG LƯỢNG ƯỚC TÍNH CỦA HÀNG — canh MÉP PHẢI cùng huy hiệu: ở cuối dòng phụ (dòng dài nhất của hàng)
                              «≈ 470 KB» bị cắt sạch ở cột 447px (cửa sổ 1024), và một con số bị cắt là một con số không có. Ở ổ
                              phải nó có chỗ riêng, thẳng một cột với con số của hàng trên và hàng dưới — so được giữa các hàng. */}
                          {(() => {
                            const p = probeCuaHang(item);
                            return p && p.bitrateBps > 0 ? (
                              <span
                                data-co-hang=""
                                className="text-mono-sm text-ink-mute"
                                title={t(
                                  'Size is worked out from the source bitrate times the length of this cut - a copied clip is close, a re-encoded one usually comes out smaller.',
                                )}
                              >
                                {`\u2248 ${formatBytes((p.bitrateBps / 8) * item.durationSec)}`}
                              </span>
                            ) : null;
                          })()}
                          </span>
                        }
                      >
                        {/* ════════════════════════════════════════════════════════════════
                            MỘT DÒNG PHỤ CHO CẢ HÀNG — GIỜ VÀO/RA · KHỔ HÌNH · SỐ KHUNG · DUNG LƯỢNG ƯỚC TÍNH

                            Tên clip là nội dung chính; thời gian / thông số / badge là phụ. Huy hiệu ở ổ phải (xem `trailing`),
                            còn mọi CON SỐ của hàng về ĐÚNG MỘT dòng `text-mono-sm` màu `ink-mute` — bậc 5 của thang — nên tên
                            clip 13/500 `ink` ở trên nó đọc ra ngay là dòng chính (ba tầng dưới tên thì cái phụ cao gấp đôi cái
                            chính).

                            Mỗi mẩu chỉ xuất hiện khi có dữ liệu THẬT cho chính hàng ấy (xem `dongThongSo`): không probe thì không
                            có khổ hình, không bitrate thì không có dung lượng — một hàng «— · — · —» đọc ra là app hỏng chứ không
                            phải «chưa đo». Dấu giờ thì luôn có, vì nó đến từ chính điểm cắt. `title` nói thẳng dung lượng là ƯỚC
                            TÍNH suy từ bitrate nguồn chứ không phải số đọc từ đĩa. */}
                        {(() => {
                          const thongSo = dongThongSo(item);
                          const gio = `${formatTimecode(item.start)} - ${formatTimecode(item.end)}`;
                          /* Một dấu cách quanh «·», không phải hai: dòng này đã là dòng dài nhất
                             của hàng, và mỗi cặp cách thừa là ~7px bị cắt ở đuôi. */
                          const dong = thongSo ? `${gio} · ${thongSo}` : gio;
                          return (
                            <span
                              data-meta-hang=""
                              className="mt-0.5 block truncate text-mono-sm text-ink-mute"
                              title={t(
                                'Size is worked out from the source bitrate times the length of this cut - a copied clip is close, a re-encoded one usually comes out smaller.',
                              )}
                            >
                              {dong}
                            </span>
                          );
                        })()}

                        {item.renamed && (
                          <span
                            className="mt-2 block truncate text-caption text-warn-ink"
                            title={item.renameReasons.join(' / ')}
                          >
                            {t('renamed: {reasons}', { reasons: item.renameReasons.join(' / ') })}
                          </span>
                        )}

                        {/* An add-in that will not reach the file, and why. Never a silent drop:
                            an operator who placed a logo and got clips without one has no way to
                            tell a broken export from one they configured wrong. */}
                        {item.addInNotes.map((note) => (
                          <span key={note} className="mt-2 block text-caption text-warn-ink">
                            {note}
                          </span>
                        ))}

                        {/* The reason, on the row, carrying its own glyph - the red tint of the row
                            is support, never the message. FFmpeg's text is #101828 so it can
                            actually be read; #F04438 as body text is below 4.5:1. */}
                        {status === 'failed' && entry?.errorMessage && (
                          <span className="mt-2 flex items-start gap-2 text-body text-ink">
                            <span className="inline-flex h-5 shrink-0 items-center text-danger">
                              <AlertCircle className="size-4" />
                            </span>
                            <span className="min-w-0 break-words">{entry.errorMessage}</span>
                          </span>
                        )}

                        {status === 'rendering' && (
                          <span className="mt-2 block">
                            {(entry?.progressPercent ?? 0) > 0 ? (
                              <ProgressBar value={entry?.progressPercent} size="sm" />
                            ) : (
                              // Indeterminate: a moving stripe says "working" without claiming a
                              // percentage nobody measured.
                              <ProgressBar indeterminate size="sm" />
                            )}
                          </span>
                        )}
                      </ListRow>
                    );
                  })
                )}
              </div>
              </div>
          </Card>
          {/* ══════════════════════════════════════════════════════════════════════════════════
              CỘT 3 · TÓM TẮT & TRẠNG THÁI

              Ba cột trả lời BA CÂU KHÁC NHAU — «xuất kiểu gì», «ra những file nào», «tốn bao lâu và có gì phải để
              ý». Cột này gom số clip, tổng thời lượng, đếm copy/nén lại, thời gian ước tính, cảnh báo, băng-rôn kết
              quả, hai nút lưu file; xếp chồng chúng dưới danh sách file thì mỗi cảnh báo mới là một lần danh sách
              ngắn đi.

              BỀ NGANG: cột NGẮN NHẤT (trần 284px) vì nội dung là những cặp nhãn/giá trị — đọc theo chiều dọc. Dưới
              1100px (container) BA CỘT KHÔNG VỪA (cột cài đặt có sàn 357px), nên lưới về HAI cột: danh sách file giữ
              TRỌN cột 2 (cả hai hàng), còn khối tóm tắt này xuống (cột 1, hàng 2) — dưới khối cài đặt, chứ không
              dưới danh sách: cột cài đặt vốn đã cuộn, bóp nó chỉ là cuộn thêm vài dòng; bóp danh sách thì người dựng
              không còn NHÌN THẤY file mình sắp giao.

              `@min-[560px]:max-h-52` (208px) là TRẦN của khối tóm tắt ở khổ hai cột — không có trần thì một lô nhiều
              cảnh báo làm hàng 2 cao vọt và bóp hàng 1 gần hết. Trần gỡ lại ở `@min-[1100px]`, nơi nó là một cột
              đứng riêng.
              ══════════════════════════════════════════════════════════════════════════════════ */}
          <Card
            padding="sm"
            className="rounded-control p-3 shadow-none @min-[560px]:col-start-1 @min-[560px]:row-start-2 @min-[560px]:max-h-52 @min-[560px]:min-h-0 @min-[560px]:overflow-y-auto @min-[1100px]:col-start-3 @min-[1100px]:row-start-1 @min-[1100px]:row-span-1 @min-[1100px]:max-h-full"
            title={<DialogHeading step={3}>{t('Summary')}</DialogHeading>}
          >
            <div className="flex min-h-0 flex-1 flex-col">
              {/*
                KHỐI SỐ CỦA CẢ LÔ — `data-khoi-tin="taiTrong"`, nền `sunken`: luật §Q6/gate F4 — «thông tin và tốc độ
                KHÔNG bao giờ mang nền cảnh báo».

                Hai tầng trong CÙNG một khối xám để cột có TRỌNG TÂM: TẦNG ĐẦU trả lời «xuất bao nhiêu, dài bao lâu»
                bằng số `text-heading` 18/600 + một dòng thời lượng (lớn hơn hẳn tiêu đề cột và nhãn `StatRow`); TẦNG
                SAU, sau một vạch tóc, là chi tiết `StatRow` (khổ · sao chép · nén lại · ước tính · dung lượng — nhãn
                trái, giá trị canh phải, quét dọc một lần thấy hết).

                Câu «N clip sẽ bị NÉN LẠI» ở lại trong khối, mang mực hổ phách + tam giác: một lô nén lại là một CÁI
                GIÁ, không phải một sự cố, nên cảnh báo nằm ở CHỮ chứ không ở nền.
              */}
              {shownPlan && shownPlan.items.length > 0 && (
                <div data-khoi-tin="taiTrong" className="mb-4 rounded-control bg-sunken px-3 py-3">
                  <div className="flex items-baseline gap-2">
                    <span data-tom-tat-so="" className="text-heading text-ink tabular-nums">
                      {shownPlan.items.length}
                    </span>
                    <span className="min-w-0 truncate text-body-md text-ink">
                      {t('clip(s) will be written')}
                    </span>
                  </div>
                  {/* Bậc 4 + bậc 5 trên MỘT hàng, đúng khuôn dòng số dưới `DialogPreview` của ba
                      hộp kia: số đo `text-mono text-ink`, cái tên của nó `text-caption` mờ. */}
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="shrink-0 text-caption text-ink-soft">{t('Total duration')}</span>
                    <span className="min-w-0 truncate text-mono text-ink">
                      {formatDuration(shownPlan.totalSeconds)}
                    </span>
                  </div>
                  <div className="mt-2 border-t border-hairline pt-1">
                  {soDoLo?.kho && <StatRow label={t('Resolution')} value={soDoLo.kho} mono />}
                  {workload && (
                    <>
                      <StatRow label={t('Copy (no re-encode)')} value={String(workload.copyCount)} mono />
                      <StatRow label={t('Re-encode')} value={String(workload.reencodeCount)} mono />
                      <StatRow
                        label={
                          <span className="inline-flex items-center gap-1">
                            {t('Estimated time')}
                            <InfoDot label={t('Render estimate')} align="start">
                              {measuredPreciseSpeedX !== null
                                ? t("Based on this machine's last run: about {speed}x realtime.", { speed: preciseSpeedX.toFixed(2) })
                                : t('Based on 4K reference footage. The first completed run replaces this estimate with a number measured on this machine.')}
                            </InfoDot>
                          </span>
                        }
                        value={formatDuration(workload.totalWallSec)}
                        mono
                      />
                    </>
                  )}
                  {soDoLo && soDoLo.byte !== null && (
                    <StatRow
                      label={
                        <span className="inline-flex items-center gap-1">
                          {t('Output size (estimated)')}
                          {/* Dấu «≈» phải có một câu đứng sau nó — xem chú thích trên `soDoLo`. */}
                          <InfoDot label={t('Output size (estimated)')} align="start">
                            {t('Worked out from the source bitrate times the length of each cut. A copied clip is the source\'s own bytes, so its figure is close; a re-encoded clip usually comes out smaller than this.')}
                            {soDoLo.thieuBitrate > 0
                              ? ` ${t('{count} clip(s) have no measured bitrate, so they are not counted in this total.', { count: soDoLo.thieuBitrate })}`
                              : ''}
                          </InfoDot>
                        </span>
                      }
                      value={`\u2248 ${formatBytes(soDoLo.byte)}`}
                      mono
                    />
                  )}
                  {workload && workload.reencodeCount > 0 && (
                    <p className="mt-2 flex items-start gap-1.5 text-caption text-warn-ink">
                      <span className="inline-flex h-4 shrink-0 items-center">
                        <AlertTriangle className="size-3.5" />
                      </span>
                      <span className="min-w-0">
                        {t('{count} of {total} clip(s) will be RE-ENCODED, not copied', {
                          count: workload.reencodeCount,
                          total: shownPlan.items.length,
                        })}{' '}
                        <InfoDot label={t('Why re-encode')} align="start">
                          <div className="space-y-2">
                            <ul className="space-y-1">
                              {workload.reasons.map(([reason, count]) => (
                                <li key={reason}>{t('{count} clip(s): {reason}', { count, reason })}</li>
                              ))}
                            </ul>
                            <p>{t('Re-encoding decodes and re-compresses every frame. It is slower and can reduce quality, but is required for exact cuts and content burned into the picture.')}</p>
                          </div>
                        </InfoDot>
                      </span>
                    </p>
                  )}
                  </div>
                </div>
              )}

              {/* TRẠNG THÁI CỦA LÔ — một dòng. Nó KHÔNG lặp lại câu «vì sao nút chính chưa bấm được»: câu ấy đứng
                  ngay cạnh nút ở chân hộp (xem `chanHop`), và in hai lần một câu là thông tin trùng.

                  ĐẦU MỤC «Trạng thái» ở BẬC 2 (`DialogHeading`), không phải `SectionLabel size="xs"` 10px hoa mờ — đầu
                  mục nhỏ hơn tên trạng thái 13/500 ngay dưới là «bậc 2 nhỏ hơn bậc 3», đúng cái thang năm bậc chữa.
                  `DialogHeading` KHÔNG đánh số: đây là một nhóm bên trong bước 3, không phải bước thứ tư. */}
              <div className="mb-4">
                <DialogHeading>{t('Status')}</DialogHeading>
                <div className="mt-2 flex items-start gap-2">
                  <span className="inline-flex h-5 shrink-0 items-center">{trangThaiLo.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-body-md text-ink">{trangThaiLo.ten}</span>
                    {trangThaiLo.dong && (
                      <span className="block text-caption text-ink-soft">{trangThaiLo.dong}</span>
                    )}
                  </span>
                </div>
              </div>

              {/* Source status: an unreadable master must be said here, not left as a queue sitting at QUEUED forever
                  while the sidebar says READY. */}
              {uncutMasters.length > 0 && !rendering && (
                <Callout
                  tone="warn"
                  className="mb-3"
                  data-uncut-masters={uncutMasters.length}
                  actions={
                    <Button
                      variant="secondary"
                      size="sm"
                      data-use-whole-videos=""
                      onClick={() => {
                        for (const bar of uncutMasters) promoteSourceBar(bar.id);
                      }}
                    >
                      {t('Use whole videos')}
                    </Button>
                  }
                >
                  {t(
                    '{count} loaded video(s) have not been cut and will not be written: {names}. Split them on the timeline, or use each one whole as a single clip.',
                    { count: uncutMasters.length, names: uncutMasters.map((b) => b.tag).join(', ') },
                  )}
                </Callout>
              )}
              {!sourceRef ? (
                <Callout tone="warn" className="mb-3">
                  {t(
                    'No source video is loaded. The cut points mean nothing without the file they point into - load the master first.',
                  )}
                </Callout>
              ) : !mainProbe ? (
                <Callout tone="warn" className="mb-3">
                  <span className="text-body-md">{mainSource?.name ?? sourceRef.name}</span>{' '}
                  {t(
                    'has not been probed, so its length is unknown and out points cannot be checked against it. The cut will still be attempted.',
                  )}
                </Callout>
              ) : null}

              {/* MỘT hộp hổ phách cho cả BỐN loại cảnh báo có ảnh hưởng — hàng GIỮ không cắt được,
                  clip vượt quá đuôi nguồn, thứ đắp thêm không tới được file, tên phải đổi. Xem
                  `canhBaoLo` để biết vì sao gom và ba điều phải giữ đúng khi gom. */}
              {canhBaoLo.length > 0 && (
                <Callout
                  tone="warn"
                  className="mt-3"
                  data-canh-bao-lo={canhBaoLo.length}
                  title={<>{t('{count} thing(s) to check', { count: canhBaoLo.length })}</>}
                >
                  <ul className="space-y-1">
                    {canhBaoLo.map((c) =>
                      c.sua ? (
                        <li key={c.key} className="flex items-center justify-between gap-2" data-canh-bao={c.key}>
                          <span className="min-w-0">{c.dong}</span>
                          <Button variant="secondary" size="sm" data-canh-bao-sua={c.key} onClick={c.sua}>
                            {t('Fix')}
                          </Button>
                        </li>
                      ) : (
                        <li key={c.key} data-canh-bao={c.key}>{c.dong}</li>
                      ),
                    )}
                  </ul>
                  {chiTietCanhBao.length > 0 && (
                    <Disclosure className="mt-2" summary={t('Technical details')}>
                      <div className="space-y-2 pt-1">
                        {chiTietCanhBao.map((c) => (
                          <div key={c.key}>{c.chiTiet}</div>
                        ))}
                      </div>
                    </Disclosure>
                  )}
                </Callout>
              )}

              {/* Blocking issues from the last import. `Issue.level === 'error'` blocks a render. */}
              {blockingIssues.length > 0 && (
                <Callout
                  tone="error"
                  className="mt-3"
                  title={<>{t('{count} blocking issue(s) in the imported log', { count: blockingIssues.length })}</>}
                >
                  <ul className="space-y-1">
                    {blockingIssues.slice(0, 3).map((issue) => (
                      <li key={issue.id}>
                        <span className="text-body-md">{issue.title}</span> - {issue.detail}
                      </li>
                    ))}
                    {blockingIssues.length > 3 && (
                      <li>{t('+{count} more', { count: blockingIssues.length - 3 })}</li>
                    )}
                  </ul>
                  {/* The same checkbox rhythm as the switches in the left card: 16px box centred in
                      a 20px line box, 8px to its label. */}
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-body-md">
                    <span className="inline-flex h-5 shrink-0 items-center">
                      <input
                        type="checkbox"
                        checked={acknowledgedIssues}
                        disabled={rendering}
                        onChange={() => setAcknowledgedIssues((v) => !v)}
                        className="size-4 accent-brand"
                      />
                    </span>
                    <span>{t('I have read these - export the clips that can be cut')}</span>
                  </label>
                </Callout>
              )}
            {/* Overall progress + result banner */}
            {/* Stacked blocks, 12px apart — the same distance as the callouts above them, so the
                column has one rhythm from the queue down to the footer. */}
            <div className="space-y-3">
              {rendering && (
                <div>
                  {/* Caps count on the left, the clock hard right: the label/value rule, so the
                      figures form one edge with the progress bar's own right end. */}
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-body-md text-ink">
                      {t('Clip {n} / {total}', {
                        n: Math.min(finishedCount + 1, runTotal),
                        total: runTotal,
                      })}
                    </span>
                    <span className="flex items-center gap-1.5 text-caption text-ink-soft">
                      <Clock className="size-3.5" />
                      <span className="text-mono-sm text-ink">
                        {formatDuration(elapsedMs / 1000)}
                      </span>
                      {etaMs !== null &&
                        ` ${t('- about {duration} left', { duration: formatDuration(etaMs / 1000) })}`}
                    </span>
                  </div>
                  <ProgressBar value={overall} />

                  {/*
                    STOP, pinned where the operator is already looking. The footer CANCEL sits under a scrolling queue
                    inside a `max-h-dialog` dialog, off screen on a 900 px window for the whole render — a feature that is
                    there and invisible. This one is two lines under the progress bar and cannot be scrolled past, and it
                    is repeated as a floating bar if the dialog is closed.
                  */}
                  {/* Callout's own shape again — 20px radius, 20px padding, no border — because the
                      block above and the one below it are Callouts. */}
                  {/* XẾP DỌC, KHÔNG PHẢI NGANG. Cột Tóm tắt rộng 284px; một nút 130px
                      đứng CẠNH một câu bốn mệnh đề thì câu ấy còn 120px và rơi thành mười dòng
                      chữ dài bằng hai chữ — đo được ở 1440×900. Nút trên, câu dưới: câu lấy trọn
                      bề ngang cột. `rounded-control p-3` chứ không `rounded-card p-5`: 20px đệm
                      trong một cột 284px là 14% bề ngang đem cho lề. */}
                  <div className="mt-3 flex flex-col items-start gap-2 rounded-control bg-sunken p-3">
                    <Button type="button" onClick={stopBatch} variant="danger" icon={<Ban />}>
                      {t('Stop render')}
                    </Button>
                    <span className="text-caption text-ink-soft">
                      {t(
                        '{percent}% done. Stopping keeps every finished clip and deletes only the half-written one. Closing this dialog does not stop the batch.',
                        { percent: overall },
                      )}
                    </span>
                  </div>

                  {/*
                    A re-encode announces itself while it runs, not only in the estimate: a moving bar alone does not say
                    which of the two paths the batch is on, and the escape — switching to FAST COPY — is two panels away.
                  */}
                  {workload && workload.reencodeCount > 0 && (
                    <Callout tone="warn" className="mt-3">
                      {t(
                        'This batch is re-encoding {count} clip(s), which is why it is slow. Copying them instead would finish the whole batch in about {duration}. Stop render, set Cut mode to Fast copy, and start again - the clips already written are kept.',
                        {
                          count: workload.reencodeCount,
                          duration: formatDuration(workload.allCopyWallSec),
                        },
                      )}
                    </Callout>
                  )}
                </div>
              )}

              {/*
                What the finished run actually achieved, measured. A stream copy is already at the speed of the disk;
                what matters is telling a run that copied from one that re-encoded, or a hundredfold slowdown looks
                like "the app is slow". Numbers taken from the run itself.
              */}
              {!rendering && runSpeed && (runSpeed.speedX !== null || runSpeed.throughputMBps !== null) && (
                <div
                  /* A tinted block, drawn the way <Callout> draws one: fill only, no outline on either tone.

                     NỀN LUÔN LÀ `sunken`, KHÔNG BAO GIỜ `warn-tint`: ở nền tối `--color-warn-tint` là nâu đỏ, trông y hệt
                     khối lỗi thật ngồi cạnh; thông tin và TỐC ĐỘ XỬ LÝ không dùng nền của lỗi. Một con số đo được không
                     phải một sự cố, kể cả khi con số ấy chậm.

                     CẢNH BÁO KHÔNG MẤT THEO CÁI NỀN: lượt nén lại vẫn có đúng câu cảnh báo, mang mực hổ phách và dấu tam
                     giác ngay dưới hàng số (xem nhánh `cham` bên dưới). */
                  /* `rounded-control p-3` — cùng lý do với khối «Dừng render» ngay trên: 20px đệm trong một cột 284px là
                     lề ăn mất nội dung. */
                  className="rounded-control bg-sunken p-3 text-body text-ink"
                  data-do-toc-do={
                    runSpeed.speedX !== null && runSpeed.speedX < SLOW_RUN_SPEED_X ? 'cham' : 'nhanh'
                  }
                >
                  <span className="flex items-center gap-2 text-body-md text-ink">
                    <Gauge className="size-3.5 text-brand" />
                    {t('Measured speed')}
                    {/* Lượt COPY: câu «đây là tốc độ đĩa, không gì cắt nhanh hơn» là lời trấn an,
                        không phải việc phải làm — nó xuống chấm hỏi, đúng luật «bớt đoạn giải
                        thích dài, chi tiết vẫn xem được khi cần». Lượt CHẬM thì ngược lại: câu
                        kia là việc phải làm nên ở lại thường trực. */}
                    {!(runSpeed.speedX !== null && runSpeed.speedX < SLOW_RUN_SPEED_X) && (
                      <InfoDot label={t('Measured speed')} align="start">
                        {t(
                          "That is disk speed - the clips are the master's own bytes. Nothing can cut faster than this, because nothing is being decoded.",
                        )}
                      </InfoDot>
                    )}
                  </span>
                  {/* Throughput, x-realtime and gigabytes are figures you compare between runs. */}
                  <p className="mt-2 text-mono">
                    {runSpeed.throughputMBps !== null && formatThroughput(runSpeed.throughputMBps)}
                    {runSpeed.throughputMBps !== null && runSpeed.speedX !== null && ' - '}
                    {runSpeed.speedX !== null &&
                      t('{speed}x realtime', { speed: runSpeed.speedX.toFixed(1) })}
                    {runSpeed.bytes > 0 &&
                      ` ${t('- {gb} GB written', { gb: (runSpeed.bytes / 1e9).toFixed(2) })}`}
                    {` ${t('({copied} copied, {reencoded} re-encoded).', {
                      copied: runSpeed.copied,
                      reencoded: runSpeed.reencoded,
                    })}`}
                  </p>
                  {runSpeed.speedX !== null && runSpeed.speedX < SLOW_RUN_SPEED_X && (
                    /* Mực hổ phách + tam giác, KHÔNG phải một cái nền — cùng cách hàng lỗi trong
                       danh sách trên kia làm: dấu mang nghĩa, nền chỉ đỡ. */
                    <p className="mt-2 flex items-start gap-2 text-body-md text-warn-ink">
                      <span className="inline-flex h-5 shrink-0 items-center">
                        <AlertTriangle className="size-4" />
                      </span>
                      <span className="min-w-0">
                        {t(
                          'That is re-encode speed. A pure copy on this machine runs at about {copySpeed}x. Set Cut mode to Fast copy, or remove the overlays and music from the clips that carry them, to get that back.',
                          { copySpeed: COPY_SPEED_X },
                        )}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {/*
                Clips that were written, but not the way the dialog said they would be. `ffmpeg -encoders` lists what
                the binary was COMPILED with, not what the machine can OPEN, and the public Windows builds carry NVENC,
                Quick Sync and AMF on every copy — so an Intel-only laptop is told it has an NVIDIA encoder, the batch
                tries it, and the engine steps down to something that works. The clips are correct; the run took longer
                than the estimate promised, and this box says why.
              */}
              {!rendering && successNotes.length > 0 && (
                <Callout tone="warn" title={t('The video chip could not be used')}>
                  <ul className="space-y-1">
                    {successNotes.map(({ note, count }) => (
                      <li key={note}>
                        {note}
                        {count > 1 && (
                          <span className="text-ink-soft"> {t('({count} clips)', { count })}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Callout>
              )}

              {/*
                Every clip that failed, gathered in one place with its reason.

                A red row far down a scrolling list is not a report. When a batch ends with
                failures the operator has to be able to see which clips and why without asking
                anyone, and re-run exactly those.
              */}
              {!rendering && failedCount > 0 && (
                <Callout
                  tone="error"
                  title={<>{t('{count} clip(s) failed - everything else was written', { count: failedCount })}</>}
                >
                  <ul className="space-y-2">
                    {Object.values(progress)
                      .filter((entry) => entry.status === 'failed')
                      .map((entry) => (
                        <li key={entry.segmentId}>
                          {/* A clip name is 13px medium — the same token the queue rows above use
                              for the same file. */}
                          <span className="text-body-md">{entry.fileName ?? entry.segmentTag}</span>
                          {entry.errorMessage && (
                            <span className="block whitespace-pre-line text-ink-soft">
                              {entry.errorMessage}
                            </span>
                          )}
                        </li>
                      ))}
                  </ul>
                  <p className="mt-2 text-body-md">
                    {t('RETRY_FAILED below cuts only these - the finished clips are not touched.')}
                  </p>
                </Callout>
              )}

              {/* «N tên phải đổi…» KHÔNG còn hộp riêng ở đây: nó là một dòng trong khối cảnh báo
                  gom phía trên danh sách file, cạnh chính những hàng bị đổi tên. */}

              {result && (
                <Callout
                  tone={resultTone}
                  role="status"
                  data-ket-qua={result.tone}
                  icon={result.tone === 'ok' ? <CheckCircle2 className="text-ok" /> : undefined}
                >
                  {result.message}
                  {/* Đuôi kỹ thuật gập lại — xem `RunResult.detail`. `<details>` native, nên
                      find-in-page và trình đọc màn hình vẫn với tới hai đường dẫn bên trong. */}
                  {result.detail && (
                    <Disclosure className="mt-2" summary={t('Technical details')}>
                      <p className="pt-1 text-body text-ink-soft">{result.detail}</p>
                    </Disclosure>
                  )}
                </Callout>
              )}

              {manifest && (
                <Button
                  type="button"
                  onClick={() => {
                    void saveTextFile(manifest.json, manifest.fileName, {
                      mimeType: 'application/json',
                    }).then((outcome) => {
                      if (outcome.status === 'downloaded') return;
                      setResult({
                        // `cancelled` is not a failure, but it is not a success either: a dismissed save dialog must not paint a
                        // success banner. Same rule as `handleExportScript`.
                        tone:
                          outcome.status === 'failed'
                            ? 'error'
                            : outcome.status === 'saved'
                              ? 'ok'
                              : 'warn',
                        message: describeSaveOutcome(outcome, manifest.fileName),
                      });
                    });
                  }}
                  variant="secondary"
                  className="w-full justify-start"
                  icon={<FileJson className="text-brand" />}
                  title={
                    isDesktop
                      ? t('A copy is already beside the clips. This saves another one wherever you choose.')
                      : t('Save the manifest again')
                  }
                >
                  {/* A caps action label, so it takes the label token like every other one in the
                      dialog rather than a bare 12px with no tracking. */}
                  <span className="min-w-0 truncate">
                    {t('Save {name}', { name: manifest.fileName })}
                  </span>
                </Button>
              )}

              {/*
                The batch log. On desktop it is already beside the clips and this only says where;
                in the browser build, where there is no folder to write into, the button is the only
                way to get it. Either way the operator ends up holding one file that explains a run
                they could not otherwise describe.
              */}
              {renderLog && (
                <Button
                  type="button"
                  onClick={() => {
                    void saveTextFile(renderLog.text, renderLog.fileName, {
                      mimeType: 'text/plain;charset=utf-8',
                    }).then((outcome) => {
                      if (outcome.status === 'downloaded') return;
                      setResult({
                        tone:
                          outcome.status === 'failed'
                            ? 'error'
                            : outcome.status === 'saved'
                              ? 'ok'
                              : 'warn',
                        message: describeSaveOutcome(outcome, renderLog.fileName),
                      });
                    });
                  }}
                  variant="secondary"
                  className="w-full justify-start"
                  icon={<FileText className="text-brand" />}
                  title={
                    renderLog.path
                      ? t('Already written to {path}. This saves another copy wherever you choose.', {
                          path: renderLog.path,
                        })
                      : t('Save the plain-English log of this run')
                  }
                >
                  <span className="min-w-0 truncate">
                    {t('Save {name}', { name: renderLog.fileName })}
                  </span>
                </Button>
              )}

              {preflightError && <Callout tone="error">{preflightError}</Callout>}
            </div>
            </div>
          </Card>
          </div>
          </div>
    </DialogShell>
  );
};
