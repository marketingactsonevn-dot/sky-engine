import { dauBienDoi, chuanBienDoi } from '../core/bienDoiClip';
/**
 * Bulk export — a thin service over the FFmpeg engine.
 *
 * No pixel work happens here. `engine` (native FFmpeg on desktop) cuts byte ranges out of the
 * master: a stream copy never decodes a frame, so clips keep the original audio at zero quality
 * loss and a 6.5 GB master cuts in seconds. Cutting in the browser (seek a hidden `<video>`, draw
 * frames to a canvas, record with `MediaRecorder`) is the wrong tool for this workflow: it records
 * in wall-clock time, drops the audio, buffers whole clips in memory and cannot be cancelled.
 *
 * Overlays, captions and music are optional add-ins: `resolveClipAddIns` turns what is on the
 * timeline into the engine's `ClipAddIns`, and only a clip that actually burns something in is
 * flipped to `precise`, so one customised clip does not cost the whole batch its copy speed.
 *
 * The service's job is therefore small and boring, which is the point: turn retained `VideoSegment`s
 * into `CutTask`s with legal filenames and their add-ins attached, hand them to the engine, relay
 * progress, honour an `AbortSignal`, and describe what happened.
 */

import { digestTocDo, giayRaTheoDuong, laTocDoThuong, rateCuaClip } from '../core/tocDo';
import { chuanGiuKhung, doDaiRaCuaManh } from '../core/giuKhung';
import { chiaKhiCat, chuanHoa, coMoc } from '../core/duongCong';
import type { DuongCong, KenhDuongCong } from '../core/duongCong';
import { matNaCuaClip } from '../core/matNa';
import type { MatNa } from '../core/matNa';
import { LUAT_CO_MOI, laCoDong, laDoi2 } from '../core/coKhungHinh';
import { coChuDinh } from '../core/coChu';
import { hopRongCua, tuCoCua } from '../core/chuHop';
import { lopDieuChinhDungDuoc } from '../core/lopDieuChinh';
import {
  buildManifest,
  buildScript,
  cancelNativeTask,
  engine,
  isDesktop,
  nativeSaveTextFile,
} from '../engine';
import type {
  BedMix,
  ClipAddIns,
  MinDaAddIn,
  CutOutcome,
  CutTask,
  DieuChinhAddIn,
  ImageAddIn,
  VideoAddIn,
  ManifestEntry,
  MusicAddIn,
  ScriptFlavour,
  SourceRef,
  TextAddIn,
} from '../engine';
import { conGiDeNung, duoiRaKhiNenLai, epNenLai, resolveCopyStart, tiengVomPhaiHa } from '../engine/ffmpegArgs';
import { duongGiongSach } from '../core/giongSach';
import { clearStagedCaptions, rasteriseCaptions } from './textRender';
/* Dọn sân `.cube`: cùng khuôn với `stageCaptionPng` — một hàm gọi thẳng lệnh Rust, chứ
   không một phương thức nữa trên `Engine`. Lý do đầy đủ ở đầu `lutStage.ts`. */
import { donSanLut, quenSanLut } from './lutStage';
/* Đặt chỗ `.trf`. Cùng khuôn với `lutStage` và cùng sân tạm — lý do đầy đủ ở đầu
   `chongRungStage.ts`, gồm cả vì sao KHÔNG có lệnh Rust thứ hai. */
import { donSanChongRung, quenSanChongRung } from './chongRungStage';
/* PHỤ ĐỀ — lượt ghi `.ass` xuống sân tạm. Vì sao nó KHÔNG đẻ lệnh Rust thứ ba
   mà mượn `stage_merge_dir` + `save_text_file`: xem đầu `phuDeStage.ts`. */
import { donSanPhuDe, quenSanPhuDe } from './phuDeStage';
import { donSanTrangDa, quenSanTrangDa } from './trangDaStage';
import { donSanMatNaLopTuDo, donSanMatNaTuDo } from './matNaTuDoStage';
import { stagePlanBanDoc, type LayMauMat, type TrangThaiBanDoc } from './banDocStage';
import type { KieuPhuDe } from './phuDeService';
import { digestPhuDe, sinhAss, kieuHieuDung, MAC_DINH_KIEU_PHU_DE } from './phuDeService';
import type { RasterisedCaptions } from './textRender';
import { captionFrameHeightOf } from './captionFrameHeight';
import { buildFileNames } from '../core/naming';
// Luật giao nhau dùng chung: exporter, fingerprint digest và badge ENC cùng một phép toán.
import { KENH_NUNG_CHU, KENH_NUNG_HINH, addInWindow, attachedAddInIds, khoangCongTrongClip, timelineClipStartOf } from '../core/addInCoverage';
import { hangChongCuaClip, viTriChong } from '../core/thuTuLop';
import { hoaTronCua } from '../core/hoaTron';
import { tiengBrollCua } from '../core/tiengBroll';
import type { HoLopChong } from '../core/thuTuLop';
/* Độ dài clip cho phép giao = GIÂY RA trên thước — xem `exactTimelineDuration`. */
import { exactTimelineDuration } from '../core/segmentQueries';
import { doDaiDoanNguon } from '../core/segmentQueries';
import { latNhacTrongClip } from '../core/nhacMoc';
/* Cường độ LUT chuẩn hoá — MỘT phép cho cả con dấu lẫn exporter. Xem `lutCuongCuaClip`. */
import { amLuongCuaClip, chinhMauCuaClip, chuyenCanhCuaClip, fadeHinhCuaClip, fadeTiengCuaClip, lutCuongCuaClip, minDaCuaClip } from '../core/fingerprint';
import { daiMauHopLe } from '../engine/mauNguon';
import { hieuUngCuaClip } from '../hieuUng';
import { tongGiayChuyenCanh } from '../engine/nhomGop';
import type { ChuyenCanh } from '../engine/types';
import type { KetQuaToDuyet } from '../engine/toDuyet';
/* Phép đổi toạ độ timeline → file gộp cho dải nhạc liền mạch. Lý do nó
   phải là một hàm thuần riêng nằm ở đầu `core/bedNhom.ts`. */
import { bedChoNhom } from '../core/bedNhom';
import { formatDuration, formatTimecode } from '../core/timecode';
import type { CutMode, ProbeResult, RenderSettings } from '../core/types';
import { clipConTiengGoc, hinhCoFade, segmentNeedsReencode, tiengGocCoHieuUng } from '../types';
/* Lời TỪ CHỐI của buildExportScript (nhóm gộp) hiện thẳng lên Callout của BulkRenderModal
   (catch → setPreflightError), nên dịch NGAY TẠI CHỖ NÉM như khuôn projectFile.ts — service không
   được ôm hook React, còn chuỗi Error thì không ai t() lại lúc vẽ. */
import { getLang, translate } from '../../lib/i18n';
import type { ExportProgress, MusicTrack, OverlayItem, VideoSegment } from '../types';

/** Written next to the clips so the AI server gets columns C/D/E, not just 31 filenames. */
const MANIFEST_FILE_NAME = 'manifest.json';

/**
 * Written next to the clips as well, for a human rather than a server.
 *
 * The operator is a video editor, not a developer. When a render goes wrong they cannot describe it
 * in the vocabulary an error dialog uses, and the dialog is gone by the time anyone asks. A file in
 * the delivery folder they can attach to a message is worth more than any banner.
 */
const RENDER_LOG_FILE_NAME = 'RENDER_LOG.txt';

/** Seconds of packet headers read either side of a cut point when measuring keyframe drift. */
const DRIFT_WINDOW_SEC = 4;

// ─────────────────────────────────────────────────────────────────────────────
// The running batch — one at a time, cancellable from anywhere
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The controller for the batch that is running right now, or null.
 *
 * CANCEL in the render dialog's footer is not enough: the dialog scrolls with its queue rows, so on
 * a laptop window that footer is below the fold for the entire run — and the dialog can be closed
 * while the batch keeps going, which is precisely the moment someone wants to stop a runaway job. A
 * control that cannot be seen is not a control.
 *
 * Holding the handle here, at module scope rather than in one component's ref, is what lets any part
 * of the app stop the render: the floating STOP bar the dialog puts on screen while it is closed,
 * the header, a keyboard shortcut. There is deliberately only ever one batch — starting a second
 * would have two FFmpeg queues writing into the same folder — so one slot is the whole model.
 */
let activeBatch: AbortController | null = null;

/** Listeners for start/stop, so a component outside the dialog can show a live STOP control. */
const batchListeners = new Set<(running: boolean) => void>();

function announceBatch(running: boolean): void {
  for (const listener of batchListeners) {
    // One bad listener must not stop the others being told a batch has ended.
    try {
      listener(running);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Claims the single batch slot and returns the controller to hand to `runBulkExport`.
 *
 * Callers use this instead of `new AbortController()` so the batch is reachable from outside the
 * component that started it.
 */
export function beginBatch(): AbortController {
  // Belt and braces: a second batch cannot start while one runs, but if it somehow did, the old one
  // must be stopped rather than orphaned with no handle to kill it.
  activeBatch?.abort();
  activeBatch = new AbortController();
  announceBatch(true);
  return activeBatch;
}

/** Releases the slot. Safe to call twice, and ignores a controller that is no longer the current one. */
export function endBatch(controller: AbortController): void {
  if (activeBatch !== controller) return;
  activeBatch = null;
  announceBatch(false);
}

export function isBatchRunning(): boolean {
  return activeBatch !== null;
}

/**
 * Stops the running batch from anywhere in the app. Returns false when nothing was running.
 *
 * Aborting does two things, and both matter: `runBulkExport` stops handing new clips to the engine,
 * and its abort handler calls `cancelNativeTask` on every clip that has not finished, which kills
 * the FFmpeg process currently writing. Without the second half, "cancel" would set a flag and then
 * leave the operator watching a four-minute re-encode finish anyway.
 */
export function cancelActiveBatch(): boolean {
  if (!activeBatch) return false;
  activeBatch.abort();
  return true;
}

/** Subscribes to batch start/stop. Returns the unsubscribe function. */
export function onBatchRunningChange(listener: (running: boolean) => void): () => void {
  batchListeners.add(listener);
  return () => batchListeners.delete(listener);
}

// ─────────────────────────────────────────────────────────────────────────────
// Saying what went wrong, to someone who does not read FFmpeg
// ─────────────────────────────────────────────────────────────────────────────

export interface FailureContext {
  fileName: string;
  outputDir: string;
  sourceName?: string;
}

/**
 * Whether a rejected task is the operator's STOP arriving, rather than something breaking.
 *
 * Kept deliberately loose: the Rust side answers "Cancelled", but a kill can also surface as the
 * process's own termination text, and misreading a stop as a failure is the more expensive mistake
 * of the two — it turns a deliberate action into a red row and an inflated failure count.
 */
function looksCancelled(raw: string | undefined): boolean {
  const probe = (raw ?? '').toLowerCase();
  return (
    probe.includes('cancel') ||
    probe.includes('sigterm') ||
    probe.includes('sigkill') ||
    probe.includes('terminated')
  );
}

/**
 * FFmpeg's own words, plus a sentence saying what to do about them.
 *
 * Two rules, and they pull against each other, so both are stated:
 *
 *  1. **FFmpeg's message is never thrown away.** It is the only text that says what actually
 *     happened, and replacing it with a house style is how "one failed clip" becomes unsupportable.
 *  2. **It is never shown alone.** "Error opening output file /Volumes/RAID/Clips/03 Mat.mp4." tells
 *     a video editor nothing they can act on. The environment failures — the folder is full, the
 *     drive was unplugged, the file is already there, FFmpeg is not installed — are a small, closed
 *     set, and each has exactly one fix. Naming the fix is the difference between a support thread
 *     and a batch that finishes.
 *
 * Matching is on substrings of the whole captured message, not on an exit code: FFmpeg reports these
 * conditions in prose and, in the already-exists case, does not fail at all.
 */
export function explainCutFailure(raw: string | undefined, context: FailureContext): string {
  const message = (raw ?? '').trim();
  const probe = message.toLowerCase();
  const folder = context.outputDir || 'the output folder';

  const plain = ((): string | null => {
    if (!probe) return null;

    if (probe.includes('cancelled') || probe.includes('canceled')) {
      return `Stopped on request. ${context.fileName} was not finished, and the part-written file is removed.`;
    }
    if (probe.includes('already exists')) {
      return (
        `${context.fileName} is already in ${folder} and this run was told not to replace it. ` +
        `Switch on "Overwrite existing files" in CUT_CONFIG, or move the old clips somewhere else ` +
        `and cut again.`
      );
    }
    if (probe.includes('no space left') || probe.includes('enospc')) {
      return (
        `The drive holding ${folder} is full. Free some space, or choose a folder on another ` +
        `drive, then cut the clips that are missing.`
      );
    }
    if (
      probe.includes('permission denied') ||
      probe.includes('read-only file system') ||
      probe.includes('operation not permitted')
    ) {
      return (
        `The app is not allowed to write into ${folder}. Choose a different folder, or open Get ` +
        `Info on that folder in Finder and give yourself Read & Write under Sharing & Permissions.`
      );
    }
    // Before the not-found branch below, deliberately: "moov atom not found" contains "not found"
    // and is a corrupt-file message, not a missing-file one. Matched in the wrong order it told the
    // operator to check their drive was plugged in while the real answer was "the copy off the
    // camera has not finished".
    if (probe.includes('invalid data') || probe.includes('moov atom')) {
      return (
        `FFmpeg could not read the master at this clip's timecode. If the file is still being ` +
        `copied off the camera or the RAID, wait for that to finish and cut again.`
      );
    }
    if (
      probe.includes('cannot find') ||
      probe.includes('not found') ||
      probe.includes('no such file')
    ) {
      // Two very different causes, one message from FFmpeg. Both fixes are named rather than guessed
      // between: an unplugged delivery drive and a moved master look identical from here.
      return (
        `Something this cut needs is not where it was. Check that ${folder} still exists — an ` +
        `external drive that has been unplugged does exactly this — and that ` +
        `${context.sourceName ?? 'the master video'} has not been moved or renamed since it was ` +
        `loaded. If neither is true, FFmpeg itself may not be installed (macOS: brew install ffmpeg).`
      );
    }
    if (probe.includes('does not contain any stream') || probe.includes('output file is empty')) {
      return (
        `Nothing was found between this clip's in and out points, so there was no picture to ` +
        `write. Check the two timecodes for this row in the shooting log.`
      );
    }
    if (probe.includes('unknown encoder') || probe.includes('encoder not found')) {
      return (
        `This machine's FFmpeg has no encoder for that setting. Switch CUT_MODE to FAST COPY, ` +
        `which needs no encoder at all — and is about a hundred times faster.`
      );
    }
    // TAY-A3: bố cục kênh ngoài bảng AAC (kênh trần 5.1.2 · 7.1.2 · 22.2, và mọi nguồn > 8 kênh) — không hạ lén, nói lối ra.
    if (probe.includes('unsupported channel layout')) {
      return (
        `This clip's sound has a channel layout AAC cannot carry (more than 8 channels, or height channels such as 5.1.2). ` +
        `Switch on "Downmix surround sound to stereo" in the Render box (Advanced), then render it again.`
      );
    }
    if (probe.includes('invalid argument') && probe.includes('-ss')) {
      return `This clip's start time is outside the master. Check the row's timecodes in the log.`;
    }
    return null;
  })();

  if (!message) {
    return `${context.fileName} failed and FFmpeg said nothing. Try this clip again with RETRY.`;
  }
  return plain ? `${plain}\nFFmpeg said: ${message}` : message;
}

// ─────────────────────────────────────────────────────────────────────────────
// Add-ins — turning what is on the timeline into what FFmpeg burns in
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Everything the operator has placed on the overlay and music lanes.
 *
 * Passed in rather than imported from the store so this module stays a pure function of its input —
 * the same reason `buildExportPlan` exists at all.
 */
export interface AddInLibrary {
  overlays: OverlayItem[];
  musicTracks: MusicTrack[];
  /**
   * NUNG THEO GIAO NHAU: tập id add-in đang gắn vào ÍT NHẤT một clip (đúng cái Set vòng vẽ
   * VideoPlayer vẫn tính từ `segments.flatMap(overlayIds)`). `buildExportPlan` tự điền hai tập này
   * từ danh sách segment của request khi caller bỏ trống. Có mặt chúng, `resolveClipAddIns` nung
   * một add-in vào MỌI clip nó đè lên thay vì chỉ clip sở hữu; add-in mồ côi (không nằm trong tập)
   * vẫn KHÔNG nung — giữ nguyên hợp đồng badge NO_CLIP.
   */
  attachedOverlayIds?: ReadonlySet<string>;
  attachedMusicIds?: ReadonlySet<string>;
  /**
   * Why captions cannot be burned in on this export path, in plain English, or absent when they can.
   *
   * A caption is not text handed to FFmpeg: it is a PNG this app paints and stages on disk
   * (`cut/services/textRender.ts`), because `drawtext` is an optional filter the studio's build does
   * not carry. That makes "can captions be burned in" a question about *this* path rather than about
   * FFmpeg — the browser cannot write the file, and `buildExportScript` produces its text before any
   * caption has been drawn. Both say so here, and the reason lands on the row.
   */
  captionsUnavailable?: string;
}

export interface ResolvedAddIns {
  /** What the engine burns into this clip, in clip-relative time. Null when there is nothing. */
  addIns: ClipAddIns | null;
  /**
   * True when the add-ins produce a filter graph, which cannot be stream-copied.
   *
   * Muting alone does not count: dropping the source audio is `-an`, not a filter, so a muted clip
   * still copies at disk speed.
   */
  burnsIn: boolean;
  /** Attached items that will NOT reach the file, each with the reason, in plain English. */
  notes: string[];
}

const EMPTY_ADD_INS: ResolvedAddIns = { addIns: null, burnsIn: false, notes: [] };

/**
 * "This export composites nothing", as opposed to "the caller did not say".
 *
 * The two are not the same answer and `buildExportPlan` treats them differently: with no library at
 * all it falls back to `segmentNeedsReencode`, which counts an attached overlay as a reason to
 * re-encode. That is right for a caller that cannot see the add-ins and wrong for one that knows
 * there are none to burn.
 */
const NO_ADD_INS: AddInLibrary = { overlays: [], musicTracks: [] };

/**
 * Why an exported script leaves captions out.
 *
 * A caption is burned in from a PNG staged in a temp directory for the length of one batch. A script
 * is text the operator may run tomorrow, or on the edit workstation, so pointing a filter at that
 * path would produce a file-not-found on a run this app is not present for.
 */
const SCRIPT_CAPTION_LIMIT =
  'a script cuts with the image and music burn-ins only - a caption is drawn by the app itself, ' +
  'which is not running when the script is. Use the desktop render for captions.';

/** How many overlays and music beds the operator attached, whether or not any can be burned in. */
function attachmentCount(segment: VideoSegment | undefined): number {
  return (segment?.overlayIds?.length ?? 0) + (segment?.musicIds?.length ?? 0);
}

const NO_PATH_HINT =
  'the app does not know where that file is on disk. Add it again with the image or music button ' +
  'on the timeline, so the picker records its path.';

/** Hộp chữ của một lớp cho `TextAddIn` (HM-FC-19) — rỗng khi lớp không có hộp hợp lệ; tự co chỉ đi kèm hộp. */
function hopChuCua(overlay: OverlayItem): Pick<TextAddIn, 'hopRong' | 'tuCo'> {
  const hop = hopRongCua(overlay.hopRong);
  if (hop === null) return {};
  const tuCo = tuCoCua(overlay.tuCo);
  return tuCo === null ? { hopRong: hop } : { hopRong: hop, tuCo };
}

/**
 * Turns the overlays and music COVERING one clip into the engine's `ClipAddIns`.
 *
 * Covering, not attached: an add-in attached to any clip is burned into EVERY clip it covers;
 * ownership only decides what linkage drags along. See the block above `overlaysInPlay` below.
 *
 * Two things here are load-bearing:
 *
 * 1. **Add-ins are positioned against the edit timeline, cuts are not.** An overlay's `startTime` is
 *    measured in timeline seconds, so it is converted here using `timelineStart` — where the clip is
 *    *drawn*. `startTime`/`endTime` say where to cut the source file and are never involved in this
 *    arithmetic; conflating the two produces correctly named files of the wrong footage. The engine
 *    then wants clip-relative seconds (0 = the clip's first frame), because a pre-input `-ss` has
 *    already rebased the filter graph's clock.
 *
 * 2. **An add-in FFmpeg cannot open is reported, never guessed at.** The preview URLs (`blob:`,
 *    `asset://`) are not files, so an asset picked with anything other than `engine.pickMedia` has
 *    no path to burn in. That clip keeps its lossless copy and the reason lands on its row, rather
 *    than the operator finding out from a finished folder of clips with no logo on them.
 *
 * Captions come back *described*, not drawn: the PNG each one becomes cannot be painted from a
 * synchronous function. `rasterisePlanCaptions` is the second half of that, and until it has run a
 * caption in the returned `text` is a promise the file cannot yet keep.
 */
export function resolveClipAddIns(
  segment: VideoSegment,
  library?: AddInLibrary | null,
  /**
   * Bỏ QUA nhạc — mảnh của một nhóm gộp có `bedMix` phải để nhạc cho lượt trộn cuối.
   *
   * Đây là bất biến «không hai đường cùng đổ nhạc vào một file», và nó phải là một tham số
   * TƯỜNG MINH chứ không phải một thư viện đã lọc sẵn: lọc `musicTracks: []` trước khi gọi cũng
   * làm mất luôn mọi ghi chú «bed này không có path» / «bed này đang tắt tiếng», tức giấu đúng
   * loại tin mà người dựng cần TRƯỚC khi render. Ở đây nhạc bị bỏ khỏi `addIns`, ghi chú thì
   * không.
   */
  nhacDeChoNhom = false,
): ResolvedAddIns {
  // `isMuted` is honoured: a clip muted on the timeline is written with `-an`, which needs no filter
  // and no re-encode.
  /* `clipConTiengGoc` (`docs/BAY-FAST-CUT.md` §C-48): a clip whose audio was DETACHED must also get
     `-an`, just like a muted clip. Without it the output carries the source audio at the video's position
     AND the detached audio lane at its new position — heard TWICE, offset by exactly how far the editor
     dragged it. */
  const muteSource = !clipConTiengGoc(segment);
  /*
   * KHỬ ỒN — chỉ có nghĩa khi tiếng gốc còn được giữ. Tắt tiếng thì tiếng gốc bị
   * bỏ hẳn (`-an`), và lọc một thứ sắp bị vứt là trả tiền nén lại để nhận đúng cái file câm mà
   * đường `-c copy` đã cho không.
   *
   * KHÔNG hỏi probe ở đây, và đó là chủ ý: hàm này không cầm probe của nguồn (nhiều caller gọi nó
   * trước khi probe xong, bản web thì không bao giờ có), nên câu «nguồn có tiếng không» được trả
   * lời ở ĐÚNG MỘT chỗ biết chắc — `planAddIns` (engine/ffmpegArgs.ts), nơi cầm `request.probe`.
   * Cùng phía an toàn với nhạc: ở đây nói CÓ, và nếu hoá ra nguồn câm thì `planAddIns` lặng lẽ
   * bỏ mắt lọc và clip về lại đường copy.
   */
  const khuOn = muteSource ? null : (segment.khuOn ?? null);
  /*
   * FADE + ÂM LƯỢNG tiếng gốc — đi qua ĐÚNG cửa của khử ồn: tắt tiếng
   * thắng (không có tiếng để fade), probe hỏi ở `planAddIns`. Đọc qua hai phép chuẩn hoá của con
   * dấu (`fadeTiengCuaClip` / `amLuongCuaClip`) để ô 15/16 và argv nói cùng MỘT số — hai bản chép
   * tay của «vắng = 1» là hai chỗ để con dấu bảo «đổi» mà argv bảo «giữ nguyên».
   */
  const fade = muteSource ? { fadeInSec: 0, fadeOutSec: 0 } : fadeTiengCuaClip(segment);
  const volume = muteSource ? 1 : amLuongCuaClip(segment);
  const tieng: Pick<ClipAddIns, 'fadeInSec' | 'fadeOutSec' | 'volume'> = {
    ...(fade.fadeInSec > 0 ? { fadeInSec: fade.fadeInSec } : {}),
    ...(fade.fadeOutSec > 0 ? { fadeOutSec: fade.fadeOutSec } : {}),
    ...(volume !== 1 ? { volume } : {}),
  };
  const coTieng = Object.keys(tieng).length > 0;
  /*
   * FADE HÌNH — cùng khuôn với fade tiếng nhưng trên nhánh HÌNH: KHÔNG hỏi tắt tiếng,
   * KHÔNG hỏi probe. Đọc qua `fadeHinhCuaClip` để ô 17 và argv nói cùng một số.
   */
  const fadeHinh = fadeHinhCuaClip(segment);
  const moHinh: Pick<ClipAddIns, 'moHinh'> =
    fadeHinh.vaoSec > 0 || fadeHinh.raSec > 0
      ? {
          moHinh: {
            ...(fadeHinh.vaoSec > 0 ? { vaoSec: fadeHinh.vaoSec } : {}),
            ...(fadeHinh.raSec > 0 ? { raSec: fadeHinh.raSec } : {}),
          },
        }
      : {};
  const coMoHinh = moHinh.moHinh !== undefined;
  /* MẶT NẠ — mô tả TRỌN VẸN ngay ở đây, cùng khuôn `chinhMau`: không file
     để dọn sân, không lượt ffmpeg chạy trước, không probe phải hỏi. Đọc qua `matNaCuaClip` — CÙNG
     phép mà ô 22 con dấu dùng — nên hình nào không dựng mắt lọc thì cũng không vào con dấu. */
  const matNa = matNaCuaClip(segment.matNa);
  const bienDoi = dauBienDoi(segment.bienDoi) ? chuanBienDoi(segment.bienDoi) : undefined;
  /*
   * LUT MÀU — mô tả ở đây, ĐƯỜNG FILE thì chưa.
   *
   * Cùng khuôn với caption: hàm này ĐỒNG BỘ, còn chép một file `.cube` sang sân tạm thì không.
   * Nên nó chỉ nói «clip này ăn màu nào, mạnh bao nhiêu»; `stagePlanLuts` (dưới) điền `cubePath`
   * trước khi lô chạy, và `planAddIns` bỏ qua LUT nào còn thiếu đường — đúng như nó bỏ qua một
   * caption chưa có `pngPath`, thay vì nén lại để chẳng áp màu nào.
   *
   * KHÔNG hỏi kho có file thật không: hàm thuần, không chạm đĩa (cùng lẽ với `laLutCoThat`).
   * Ca «danh mục khai mà đĩa không có» do lượt dọn sân bắt, và nó viết một câu vào `addInNotes`.
   */
  const lut = segment.lutId ? { id: segment.lutId, cuongDo: lutCuongCuaClip(segment) } : null;
  /*
   * CHỈNH MÀU — mô tả TRỌN VẸN ngay ở đây, không có phần nào «để sau».
   *
   * Đây là add-in ĐƠN GIẢN NHẤT trong cả nhóm hình: không file để chép sang sân tạm (khác LUT),
   * không lượt ffmpeg thứ nhất phải chạy trước (khác chống rung), không probe phải hỏi (khác khử
   * ồn). Chín con số đi thẳng từ clip vào filtergraph.
   *
   * Đọc qua `chinhMauCuaClip` — CÙNG phép mà ô 18 của con dấu dùng — nên núm nào không dựng mắt
   * lọc thì cũng không vào con dấu. Hai bản chép tay của phép kẹp ấy là hai chỗ để con dấu bảo
   * «đổi» trong khi argv bảo «giữ nguyên».
   */
  const chinhMau = chinhMauCuaClip(segment);
  /*
   * MỊN DA — cùng khuôn `chinhMau` ngay trên, và cùng lý do nó đơn giản: không
   * file để chép sang sân tạm, không lượt ffmpeg phải chạy trước, không probe phải hỏi ở đây.
   * Hai con số đi thẳng từ clip vào filtergraph.
   *
   * Đọc qua `minDaCuaClip` — CÙNG phép mà ô 19 của con dấu dùng — nên núm nào không dựng mắt lọc
   * thì cũng không vào con dấu.
   */
  const minDa = minDaCuaClip(segment);
  /* HIỆU ỨNG HÌNH MỚI (HM-KT-07) — cùng khuôn `chinhMau`: không file, không lượt chạy trước. Đọc qua
     `hieuUngCuaClip` — CÙNG phép mà ô 23 con dấu dùng. Rỗng ⇒ không thêm khoá nào (argv trùng byte). */
  const hieuUng = hieuUngCuaClip(segment);
  const coHieuUng = hieuUng.length > 0;
  /* GHI ĐÈ DẢI MÀU NGUỒN (HM-FC-36) — cùng khuôn `chinhMau`: không file, không lượt chạy trước, probe hỏi ở
     `planAddIns`. Đọc qua `daiMauHopLe` — CÙNG phép mà ô 24 con dấu dùng. Vắng ⇒ không khoá nào (argv trùng byte). */
  const daiMau = daiMauHopLe(segment.daiMau);
  /*
   * CHỐNG RUNG — mô tả NẤC ở đây, ĐƯỜNG `.trf` thì chưa, cùng khuôn với LUT
   * ngay trên và với caption: hàm này ĐỒNG BỘ, còn xin sân tạm thì không. `stagePlanChongRung`
   * điền `trfPath` trước khi lô chạy, và `planAddIns` bỏ qua chống rung nào còn thiếu đường —
   * thà cắt không chống rung còn hơn ném `vidstabtransform=input=<hư không>` vào ffmpeg.
   *
   * KHÔNG hỏi tắt tiếng, KHÔNG hỏi probe: `vidstabtransform` chỉ đụng nhánh HÌNH. Một clip câm
   * vẫn chống rung được, và một nguồn không có luồng tiếng cũng vậy.
   */
  const chongRung = segment.chongRung ? { muc: segment.chongRung } : null;
  /*
   * PHỤ ĐỀ ĐỐT LÊN HÌNH — mô tả SỐ DÒNG ở đây, ĐƯỜNG `.ass` thì chưa, cùng
   * khuôn với LUT và chống rung ngay trên: hàm này ĐỒNG BỘ, còn ghi một file xuống sân tạm thì
   * không. `stagePlanPhuDe` điền `assPath` trước khi lô chạy, và `planAddIns` bỏ qua phụ đề nào
   * còn thiếu đường — thà cắt không phụ đề còn hơn ném `ass=<hư không>` vào ffmpeg.
   *
   * KHÔNG chở cue vào đây (xem `PhuDeAddIn` ở engine/types.ts): một băng lễ 40 phút ra vài trăm
   * cue, và `ClipAddIns` đi qua sổ phiên làm việc (ghi mỗi giây) lẫn IPC sang Rust. Chữ chỉ cần
   * tới đúng một nơi — cái file `.ass`.
   *
   * KHÔNG hỏi tắt tiếng, KHÔNG hỏi probe: `ass=` chỉ đụng nhánh HÌNH. Một clip câm vẫn đốt được
   * chữ, và một nguồn không có luồng tiếng cũng vậy — cùng câu đã viết cho chống rung.
   */
  const soCuePhuDe = segment.subtitles?.cues.length ?? 0;
  const phuDe = soCuePhuDe > 0 ? { soCue: soCuePhuDe } : null;
  /* TỐC ĐỘ: rate ≠ 1 là một add-in — nó ép precise và dựng setpts/atempo. Tắt tiếng
     không thắng được nó (hình vẫn phải retime). Cùng `laTocDoThuong` mà ô 21 con dấu dùng. */
  const tocDo = laTocDoThuong(segment.tocDo) ? null : (segment.tocDo ?? null);
  /* GIỮ KHUNG (HM-FC-07): `tpad` + phần tiếng im — ép precise như tốc độ; tắt tiếng không thắng nó. Số đã
     chuẩn hoá (`chuanGiuKhung`) — cùng số mà ô 21 con dấu băm. */
  const giuKhung = chuanGiuKhung(segment.giuKhung) ?? null;
  /* GIÂY RA, không phải đoạn nguồn: mọi cửa sổ dưới đây — lớp phủ, B-roll, lớp hiệu chỉnh, lát nhạc
     — đo trên thước, và engine nhận chúng theo giờ RA của clip (`cuaSoGioNguon` tự nhân `rate` cho
     nhánh hình). Đo bằng đoạn nguồn thì clip 0,5× bỏ lớp/nhạc ở nửa sau và clip 2× nhét lớp của clip
     kế. Xem `exactTimelineDuration`. */
  const clipDuration = exactTimelineDuration(segment);

  if (!library || clipDuration <= 0) {
    if (khuOn || coTieng || coMoHinh || lut || chinhMau || minDa || coHieuUng || chongRung || phuDe || tocDo || giuKhung || matNa || bienDoi || daiMau) {
      return {
        addIns: {
          ...(tocDo ? { tocDo } : {}),
          ...(giuKhung ? { giuKhung } : {}),
          ...(matNa ? { matNa } : {}),
          ...(bienDoi ? { bienDoi } : {}),
          ...(khuOn ? { khuOn } : {}),
          ...tieng,
          ...moHinh,
          ...(chinhMau ? { chinhMau } : {}),
          ...(minDa ? { minDa } : {}),
          ...(lut ? { lut } : {}),
          ...(coHieuUng ? { hieuUng } : {}),
          ...(chongRung ? { chongRung } : {}),
          ...(phuDe ? { phuDe } : {}),
          ...(daiMau ? { daiMau } : {}),
          ...(muteSource ? { muteSource: true } : {}),
        },
        burnsIn: true,
        notes: [],
      };
    }
    return muteSource ? { addIns: { muteSource: true }, burnsIn: false, notes: [] } : EMPTY_ADD_INS;
  }

  const notes: string[] = [];
  const text: TextAddIn[] = [];
  const images: ImageAddIn[] = [];
  /* B-ROLL của clip này. Cùng LUẬT GIAO NHAU với ảnh và caption. */
  const videos: VideoAddIn[] = [];
  const music: MusicAddIn[] = [];
  /* LỚP HIỆU CHỈNH rơi vào clip này — cùng vòng lặp, cùng LUẬT GIAO NHAU với ảnh
     và caption: một lớp phủ 10 clip thì cả 10 clip đều được nhuộm, không phải mỗi clip nó «gắn». */
  const dieuChinh: DieuChinhAddIn[] = [];
  /* THỨ TỰ CHỒNG (HM-FC-01): mỗi add-in chữ/ảnh/B-roll vừa đẩy, kèm vị trí của lớp gốc trong
     `thuTuLopPhu(library.overlays)` — ba mảng họ ở trên làm mất thông tin «ai đè ai», danh sách này
     giữ lại để `hangChongCuaClip` ghi `thuTu` khi thứ tự mảng khác thứ tự họ. */
  const lopChong: Array<{ ho: HoLopChong; viTri: number; addIn: { thuTu?: number } }> = [];
  const viTriCua = (ov: OverlayItem): number => viTriChong(library.overlays).get(ov.id) ?? Number.MAX_SAFE_INTEGER;

  // A caption reaches FFmpeg as a PNG this app draws and writes to disk, so a build with no
  // filesystem cannot burn one in however capable its FFmpeg is. Callers that know something more
  // specific — the script exporter, which is written before any caption is drawn — say so instead.
  const captionsUnavailable =
    library.captionsUnavailable ??
    (isDesktop
      ? null
      : 'the browser build cannot write the caption image FFmpeg has to open. Use the desktop app.');

  // See note 1: the timeline position of the clip, not its cut point. `timelineStart` is a required
  // field, but a project persisted before it existed would arrive without one.
  const clipStart = Number.isFinite(segment.timelineStart)
    ? segment.timelineStart
    : segment.startTime;

  /* Đường cong của MỘT lớp phủ, cắt về lát của clip này. Đóng lên `clipStart` để
     ba nhánh (chữ · B-roll · ảnh) không phải chép lại hai phép trừ — và để chúng không thể lệch
     nhau, vốn là cách mà preview và file ra bắt đầu cãi nhau. */
  const duongCongCua = (ov: OverlayItem, kenhs: readonly KenhDuongCong[]) => {
    const w = clipWindow(ov.startTime, ov.duration, clipStart, clipDuration);
    if (!w) return {};
    const dc = congChoCuaSo(ov.duongCong, kenhs, khoangCongTrongClip(ov.startTime, w, clipStart));
    const mask = matNaCuaClip(ov.matNa);
    return { ...(dc ? { duongCong: dc } : {}), ...(mask ? { matNa: mask } : {}) };
  };

  /* NUNG THEO GIAO NHAU, không theo sở hữu: duyệt TOÀN thư viện — một overlay phủ 10 clip mà gắn
     clip #1 thì cả 10 clip đều mang nó. Gác bằng hai cửa: (1) có gắn vào ít nhất một clip nào đó
     (mồ côi vẫn không nung — hợp đồng NO_CLIP), (2) thật sự giao clip này. Caller không đưa tập
     attached (gọi thẳng, ngoài buildExportPlan) thì rơi về luật sở hữu — thà chật hơn là nung một
     thứ caller không nhìn thấy. */
  const attachedOverlays = library.attachedOverlayIds;
  const overlaysInPlay = attachedOverlays
    ? library.overlays.filter((item) => attachedOverlays.has(item.id))
    : (segment.overlayIds ?? [])
        .map((id) => library.overlays.find((item) => item.id === id))
        .filter((item): item is OverlayItem => item !== undefined);

  for (const overlay of overlaysInPlay) {
    const label = describeOverlay(overlay);
    const visible = clipWindow(overlay.startTime, overlay.duration, clipStart, clipDuration);
    // Ngoài clip này là chuyện BÌNH THƯỜNG của luật giao nhau (nó sẽ vào clip khác) — im lặng.
    // «Gắn mà không giao clip NÀO trong lô» mới đáng một câu, và câu đó ghi ở buildExportPlan,
    // nơi nhìn thấy toàn cục, thay vì lặp «sits outside» trên từng dòng.
    if (!visible) continue;

    if (overlay.type === 'text') {
      const body = (overlay.text ?? '').trim();
      if (!body) continue; // An empty caption is not a failure, it is an unfinished one.

      if (captionsUnavailable) {
        notes.push(translate(getLang(), '{item} is not burned in: {reason}', { item: label, reason: captionsUnavailable }));
        continue;
      }

      // Described here, drawn later: the PNG a caption becomes cannot be painted from a synchronous
      // function, so `rasterisePlanCaptions` fills in the `pngPath` before the batch runs and
      // `buildCutArgs` leaves any caption still missing one out of the filter graph.
      text.push({
        text: body,
        positionX: overlay.positionX,
        positionY: overlay.positionY,
        // 24 is the size `VideoPlayer` falls back to when an overlay carries none, and it draws
        // against a 720-line reference frame; the rasteriser scales from there to the real output
        // height. Both ends have to agree or the burned-in caption is not the one on screen.
        /* CỠ ĐỘNG (HM-FC-33): kênh `co` có mốc ⇒ đây là ĐỈNH của CẢ đường cong (không của lát clip
           này) — tấm PNG vẽ ở cỡ ấy, `planAddIns` thu theo `co(t) / fontSize`. Một đỉnh chung cho
           mọi clip ⇒ cùng một tấm PNG hai bên mối nối (viền không tỉ lệ theo cỡ). Chưa có mốc ⇒
           `coChuTinh` = đúng phép `> 0 ? fontSize : 24` cũ. */
        fontSize: coChuDinh(overlay),
        color: overlay.color ?? '#ffffff',
        /* ĐƯỜNG CONG ĐỘ MỜ THAY NÚM, KHÔNG NHÂN LÊN NÓ — cùng luật với âm
           lượng của dải nhạc, và chỗ này là chỗ duy nhất phải trả giá cho nó.
           Lý do: caption KHÔNG đi đường `colorchannelmixer` như ảnh. Nó là một PNG mà app tự vẽ,
           và độ mờ được NUNG SẴN vào từng pixel lúc vẽ. Để nguyên `opacity` rồi cho `aa=` nhân
           thêm lên là ra TÍCH của hai số, trong khi khung xem trước chỉ vẽ một số — màn hình và
           file ra lệch nhau đúng bằng `opacity`. Nên khi có đường cong, PNG được vẽ ĐỤC (1) và
           cả độ mờ do chuỗi lọc lo. */
        opacity: coMoc(overlay.duongCong?.mo) ? 1 : overlay.opacity,
        // Kiểu chữ CHỈ chép khi overlay có ghi — caption không đụng tới giữ nguyên hình
        // dạng TextAddIn cũ (fixture/plan không đổi byte).
        ...(overlay.pill !== undefined ? { pill: overlay.pill } : {}),
        ...(overlay.pillColor !== undefined ? { pillColor: overlay.pillColor } : {}),
        ...(overlay.pillOpacity !== undefined ? { pillOpacity: overlay.pillOpacity } : {}),
        ...(overlay.fontFamily !== undefined ? { fontFamily: overlay.fontFamily } : {}),
        // Viền chữ và xoay: cùng luật «chỉ chép khi có ghi» — caption chưa đụng tới giữ
        // nguyên hình dạng TextAddIn cũ, nên plan/fixture không đổi byte.
        ...(overlay.strokeWidth !== undefined ? { strokeWidth: overlay.strokeWidth } : {}),
        ...(overlay.strokeColor !== undefined ? { strokeColor: overlay.strokeColor } : {}),
        ...(overlay.shadow !== undefined ? { shadow: overlay.shadow } : {}),
        ...(overlay.align !== undefined ? { align: overlay.align } : {}),
        ...(overlay.rotationDeg ? { rotationDeg: overlay.rotationDeg } : {}),
        // Hộp chữ (HM-FC-19): cùng luật «chỉ chép khi có» — lớp không hộp giữ nguyên hình dạng cũ.
        ...hopChuCua(overlay),
        ...duongCongCua(overlay, KENH_CHU),
        ...visible,
      });
      lopChong.push({ ho: 'text', viTri: viTriCua(overlay), addIn: text[text.length - 1] });
      continue;
    }

    if (overlay.type === 'video') {
      /* ═══ B-ROLL ═══════════════════════════════════════════════════════════════════════════
         Nhánh này dựng một `VideoAddIn`, và nó phải trả lời ĐÚNG cái câu hỏi mà nhạc nền đã trả lời
         (xem «TWO OFFSETS» ở nhánh nhạc bên dưới): một đoạn B-roll trải qua BA clip thì clip thứ hai
         không được phát lại từ đầu đoạn — nó phải đọc tiếp từ chỗ clip thứ nhất bỏ dở.

         `catDau` là khoảng cách TRÊN THƯỚC (giây RA) mà clip này đã bỏ qua của đoạn, và nó đi thẳng
         vào file KHÔNG nhân `rate`: B-roll chạy 1× bất kể clip nền chạy bao nhiêu (phép bù
         `setpts=(PTS-STARTPTS)*rate` trong `planAddIns` giữ lời hứa ấy). Nhờ vậy công thức ở đây là một
         phép CỘNG, không phải một tích phân tốc độ qua từng clip mà đoạn đi ngang. */
      const path = burnablePath(overlay);
      if (!path) {
        notes.push(translate(getLang(), '{item} is not burned in: {reason}', { item: label, reason: translate(getLang(), NO_PATH_HINT) }));
        continue;
      }

      const catDau = Math.max(0, clipStart - overlay.startTime);
      const docTuFile = Math.max(0, overlay.sourceInSec ?? 0) + catDau * rateCuaClip(overlay);

      videos.push({
        path,
        // Cùng luật «chỉ truyền khi khác mặc định» với ảnh, vì cùng một lẽ: một B-roll đọc từ
        // đầu và chưa ai kéo mép trái cho ra argv không mang khoá nào thừa.
        ...(docTuFile > 0 ? { sourceInSec: docTuFile } : {}),
        ...(laTocDoThuong(overlay.tocDo) ? {} : { tocDo: overlay.tocDo }),
        ...(overlay.lutId && lutCuongCuaClip(overlay) > 0 ? { lut: { id: overlay.lutId, cuongDo: lutCuongCuaClip(overlay) } } : {}),
        positionX: overlay.positionX,
        positionY: overlay.positionY,
        opacity: overlay.opacity,
        ...(overlay.heightPercent && overlay.heightPercent !== 18
          ? { heightPercent: overlay.heightPercent }
          : {}),
        ...(laDoi2(overlay) ? { luatCo: LUAT_CO_MOI } : {}),
        ...(laDoi2(overlay) && laCoDong(overlay) ? { coDong: true as const } : {}),
        ...(overlay.rotationDeg ? { rotationDeg: overlay.rotationDeg } : {}),
        // HM-FC-11: chỉ khi khác Normal — lớp chưa ai đụng tới giữ đúng hình dạng add-in cũ.
        ...(hoaTronCua(overlay) ? { hoaTron: hoaTronCua(overlay)! } : {}),
        // HM-FC-27: tiếng B-roll chỉ khi bật (> 0). `coTieng` KHÔNG ghi ở đây — lượt `stagePlanTiengBroll` hỏi ffprobe.
        ...(tiengBrollCua(overlay) > 0 ? { tieng: tiengBrollCua(overlay) } : {}),
        ...duongCongCua(overlay, KENH_HINH),
        ...visible,
      });
      lopChong.push({ ho: 'video', viTri: viTriCua(overlay), addIn: videos[videos.length - 1] });
      continue;
    }

    if (overlay.type === 'adjust') {
      /* ═══ «opacity = 0 LÀ IDENTITY» CÀI Ở ĐÂY, KHÔNG Ở FFMPEG ════════════════
         Bỏ lớp ngay tại biên đọc thì `planAddIns` không dựng một mắt lọc nào và argv trùng TỪNG
         BYTE với một clip chưa từng có lớp nào — tức con dấu không đổi và clip đã cắt không
         stale. Nếu để lớp đi tiếp rồi mới nhân 0 ở ffmpeg thì chuỗi lọc vẫn khác, clip vẫn phải
         nén lại, và «identity» chỉ đúng về pixel chứ không đúng về file.
         Ba cửa, cùng một hạng: TẮT · độ mờ ≤ 0 · không có gì để chỉnh (chín núm đều 0 và không
         LUT). Cửa thứ ba bắt đúng ca một lớp vừa được thêm mà chưa ai vặn núm nào. */
      /* Ba cửa ấy hỏi `lopDieuChinhDungDuoc` — CÙNG hàm mà con dấu và khung xem trước hỏi. */
      const lop = lopDieuChinhDungDuoc(overlay);
      if (!lop) continue;
      dieuChinh.push({
        ...(lop.matNa ? { matNa: lop.matNa } : {}),
        ...(lop.da ? { minDa: lop.da } : {}),
        ...(lop.mau ? { mau: lop.mau } : {}),
        ...(lop.lut ? { lut: lop.lut } : {}),
        opacity: lop.doMo,
        ...(lop.hieuUng.length > 0 ? { hieuUng: lop.hieuUng } : {}),
        ...visible,
      });
      continue;
    }

    const path = burnablePath(overlay);
    if (!path) {
      notes.push(translate(getLang(), '{item} is not burned in: {reason}', { item: label, reason: translate(getLang(), NO_PATH_HINT) }));
      continue;
    }

    // `heightPercent` CHỈ truyền khi khác 18: preview và `buildCutArgs` cùng mặc định 18, nên
    // overlay chưa từng chỉnh cỡ cho ra argv y hệt từng byte với bản trước — fixture
    // check:cut:args không cần regen, và mọi dự án cũ render lại không đổi một pixel.
    images.push({
      path,
      positionX: overlay.positionX,
      positionY: overlay.positionY,
      opacity: overlay.opacity,
      ...(overlay.heightPercent && overlay.heightPercent !== 18
        ? { heightPercent: overlay.heightPercent }
        : {}),
      // ĐỜI LUẬT CỠ: cùng nếp «chỉ truyền khi khác mặc định» — lớp đời 1 cho argv y từng
      // byte như trước, lớp đời 2 mang khoá này để `overlayScaleFilter` đổi trần ngang (xem coKhungHinh).
      ...(laDoi2(overlay) ? { luatCo: LUAT_CO_MOI } : {}),
      /* Cờ CỦA CẢ LỚP, hỏi trên đường cong NGUYÊN VẸN — lát cắt về clip này có thể phẳng. */
      ...(laDoi2(overlay) && laCoDong(overlay) ? { coDong: true as const } : {}),
      // Cùng lẽ: 0 (hay vắng) KHÔNG được truyền, vì `overlayRotateFilter` chỉ im lặng khi khoá
      // vắng hoặc góc quy về 0 — mà argv «không có mắt xích rotate» mới là thứ fixture đang canh.
      ...(overlay.rotationDeg ? { rotationDeg: overlay.rotationDeg } : {}),
      // HM-FC-11: chế độ hoà trộn — cùng luật «chỉ truyền khi khác mặc định» (Normal = vắng).
      ...(hoaTronCua(overlay) ? { hoaTron: hoaTronCua(overlay)! } : {}),
      ...duongCongCua(overlay, KENH_HINH),
      ...visible,
    });
    lopChong.push({ ho: 'image', viTri: viTriCua(overlay), addIn: images[images.length - 1] });
  }

  /* HẠNG CHỒNG chỉ được ghi khi ghép theo họ cũ SAI thứ tự mảng — clip một họ, hay mảng tình cờ đã
     xếp chữ → ảnh → B-roll, giữ nguyên hình dạng add-in và argv từng byte. Ghi thẳng lên object vừa
     dựng ở trên: chúng là của riêng lượt gọi này, chưa ai khác cầm. */
  const hangChong = hangChongCuaClip(lopChong);
  if (hangChong) lopChong.forEach((lop, k) => { lop.addIn.thuTu = hangChong[k]; });

  // Nhạc đi cùng luật giao nhau với overlay — xem khối chú thích trên overlaysInPlay.
  const attachedMusic = library.attachedMusicIds;
  const musicInPlay = attachedMusic
    ? library.musicTracks.filter((item) => attachedMusic.has(item.id))
    : (segment.musicIds ?? [])
        .map((id) => library.musicTracks.find((item) => item.id === id))
        .filter((item): item is MusicTrack => item !== undefined);

  for (const track of musicInPlay) {
    const label = translate(getLang(), 'Music "{title}"', { title: shorten(track.title || 'track') });

    const audible = clipWindow(track.startTime, track.duration, clipStart, clipDuration);
    // Nhạc của nhóm gộp: mảnh vẫn ĐI QUA vòng này để các ghi chú (tắt tiếng, mất path) còn được
    // nói ra một lần, nhưng KHÔNG được đẩy vào `music[]` — xem `nhacDeChoNhom` ở chữ ký.
    if (nhacDeChoNhom && audible) {
      if (track.isMuted) notes.push(translate(getLang(), '{item} is muted, so it is not mixed in.', { item: label }));
      else if (!duongNhacXuat(track)) notes.push(translate(getLang(), '{item} is not mixed in: {reason}', { item: label, reason: translate(getLang(), NO_PATH_HINT) }));
      continue;
    }
    // Cùng lẽ với overlay: ngoài clip này thì im lặng — câu «không giao clip nào» là của plan.
    if (!audible) continue;

    if (track.isMuted) {
      notes.push(translate(getLang(), '{item} is muted, so it is not mixed in.', { item: label }));
      continue;
    }

    const path = duongNhacXuat(track);
    if (!path) {
      notes.push(translate(getLang(), '{item} is not mixed in: {reason}', { item: label, reason: translate(getLang(), NO_PATH_HINT) }));
      continue;
    }

    /**
     * TWO OFFSETS, because one number was being asked two different questions.
     *
     * `placedOffsetSec` is a TIMELINE distance: how far into the bed's drawn block this clip starts,
     * non-zero for a bed laid across several clips. `sourceOffsetSec` is a position INSIDE THE FILE,
     * and it has to add the bed's own in-point — `track.sourceOffsetSec`, which the audio lane's left
     * trim handle writes. Reading only the first would play every bed from 0:00 and the
     * trim the timeline shows would simply not be in the clip.
     */
    const lat = latNhacTrongClip(track, clipStart, clipDuration);
    // `audible` đã khẳng định có giao nhau, nên `lat` không thể null — cửa này chỉ để TypeScript
    // và để một ngày nào đó hai phép giao lệch nhau thì lộ ra ở đây chứ không lộ ra ở tai người.
    if (!lat) continue;

    music.push({
      path,
      sourceOffsetSec: lat.docTuFile,
      volume: track.volume,
      /* ═══ FADE ĐI NGUYÊN VẸN, RỒI MỚI ĐƯỢC CẮT ═══════════════════════════════════════════
         Không hỏi «clip có chứa ĐẦU/ĐUÔI dải không» rồi cho fade hay cho 0: DỜI dải sang phải một chút
         là đuôi thò ra khỏi clip ⇒ fade-ra vừa kéo bị XOÁ TRẮNG khỏi file ra, trong khi lane vẫn vẽ
         gradient và khung xem trước vẫn vuốt nhỏ.

         Hai con số THẬT đi sang engine (`headCutSec`, `fullDurationSec`) và `musicSteps` áp bao fade
         trên CẢ DẢI rồi `atrim` lấy lát của clip. Fade không mất, và cũng không mọc lại ở mỗi nhát cắt
         — vì nó được CẮT chứ không được TÍNH LẠI. Cùng một `baoFade` mà khung xem trước dùng, đặt ở
         `core/nhacMoc.ts`. */
      fadeInSec: track.fadeInSec,
      fadeOutSec: track.fadeOutSec,
      // Vắng khi dải nằm khít clip ⇒ argv không đổi một byte (fixture check:cut:args giữ nguyên).
      ...(lat.catDau > 1e-6 ? { headCutSec: lat.catDau } : {}),
      ...(track.duration > lat.doDaiLat + 1e-6 ? { fullDurationSec: track.duration } : {}),
      /* ĐƯỜNG CONG ÂM LƯỢNG ĐI NGUYÊN DẢI, KHÔNG CẮT — khác hẳn lớp phủ ngay trên.
         `volume` đứng SAU `atrim` thứ nhất trong `musicSteps`, tức tại chỗ ấy `t` đã là «giây thứ
         mấy kể từ đầu dải»; cắt ở đây nữa là cắt hai lần và đường sẽ trượt đúng bằng phần đầu bị
         bỏ. Cùng lẽ đã cho `fadeInSec`/`fadeOutSec` đi nguyên vẹn ở hai dòng trên. */
      ...(coMoc(track.duongCong?.amLuong) ? { duongCong: { amLuong: chuanHoa(track.duongCong?.amLuong) } } : {}),
      /* TỐC ĐỘ CỦA DẢI — chỉ chép khi ≠ 1×: nhạc thường giữ nguyên hình dạng
         `MusicAddIn` cũ, argv không đổi một byte. `lat.docTuFile` ở trên đã nhân rate. */
      ...(laTocDoThuong(track.tocDo) ? {} : { tocDo: track.tocDo }),
      ...audible,
    });
  }

  /* Khử ồn CÓ dựng filtergraph (`afftdn` trên nhánh tiếng gốc) nên nó là `burnsIn` thật — đó là
     thứ đẩy clip sang `precise`, và là thứ hộp RENDER đếm thành «N mảnh sẽ nén lại». Tắt tiếng
     thì không: `-an` không cần mắt lọc nào, nên clip câm vẫn copy ở tốc độ đĩa. */
  /* LUT đứng cùng hàng với khử ồn ở đây, và phải đứng: `lut3d` là một mắt lọc thật trên nhánh
     hình, nên clip có màu KHÔNG copy được. Khác khử ồn ở đúng một điểm — tắt tiếng không thắng
     được nó, vì màu chẳng liên quan gì tới tiếng. */
  /* Chống rung đứng cùng hàng với LUT, và cũng phải đứng: `vidstabtransform` nắn từng pixel của
     từng khung, nên clip bật nó KHÔNG copy được — luật «luôn re-encode, không có
     ngoại lệ». Tắt tiếng cũng không thắng được nó, vì nó không liên quan gì tới tiếng. */
  /* Phụ đề đứng cùng hàng với LUT và chống rung: `ass=` vẽ chữ lên từng khung, nên clip có phụ
     đề KHÔNG copy được. Tắt tiếng cũng không thắng được nó — chữ không liên quan gì tới tiếng,
     dù chữ ấy sinh ra TỪ tiếng. */
  /* Fade / âm lượng đứng cùng hàng với khử ồn: `afade`/`volume=` là mắt lọc thật trên nhánh tiếng,
     nên clip có nó KHÔNG copy được. Tắt tiếng thắng nó, đã xử ở `tieng` phía trên. */
  /* Fade hình đứng cùng hàng với LUT: `fade=` là mắt lọc thật trên nhánh hình, tắt tiếng không
     thắng được nó. */
  /* Lớp hiệu chỉnh đứng cùng hàng với LUT: nó dựng `eq`/`curves`/`lut3d` thật trên nhánh hình,
     nên clip bị một lớp phủ KHÔNG copy được. Tắt tiếng không thắng được nó. */
  const burnsIn =
    text.length > 0 ||
    images.length > 0 ||
    videos.length > 0 ||
    music.length > 0 ||
    dieuChinh.length > 0 ||
    khuOn !== null ||
    coTieng ||
    coMoHinh ||
    matNa !== null ||
    !!bienDoi ||
    lut !== null ||
    chinhMau !== null ||
    minDa !== null ||
    coHieuUng ||
    chongRung !== null ||
    phuDe !== null ||
    tocDo !== null ||
    giuKhung !== null ||
    daiMau !== null;
  if (!burnsIn && !muteSource) return { addIns: null, burnsIn: false, notes: dedupe(notes) };

  return {
    addIns: {
      ...(tocDo ? { tocDo } : {}),
      ...(giuKhung ? { giuKhung } : {}),
      ...(matNa ? { matNa } : {}),
          ...(bienDoi ? { bienDoi } : {}),
      ...(text.length > 0 ? { text } : {}),
      ...(images.length > 0 ? { images } : {}),
      ...(videos.length > 0 ? { videos } : {}),
      ...(music.length > 0 ? { music } : {}),
      ...(dieuChinh.length > 0 ? { dieuChinh } : {}),
      ...(muteSource ? { muteSource: true } : {}),
      ...(khuOn ? { khuOn } : {}),
      ...tieng,
      ...moHinh,
      ...(chinhMau ? { chinhMau } : {}),
      ...(minDa ? { minDa } : {}),
      ...(lut ? { lut } : {}),
      ...(coHieuUng ? { hieuUng } : {}),
      ...(chongRung ? { chongRung } : {}),
      ...(phuDe ? { phuDe } : {}),
      ...(daiMau ? { daiMau } : {}),
    },
    burnsIn,
    notes: dedupe(notes),
  };
}

/** How many add-ins a resolved clip actually burns in. Drives the queue's "+N" badge. */
function countAddIns(addIns: ClipAddIns | null): number {
  if (!addIns) return 0;
  return (
    (addIns.text?.length ?? 0) +
    (addIns.images?.length ?? 0) +
    (addIns.videos?.length ?? 0) +
    (addIns.music?.length ?? 0)
  );
}

/**
 * ĐƯỜNG CONG CỦA MỘT LỚP PHỦ, CẮT LẤY PHẦN RƠI VÀO CLIP NÀY.
 *
 * `khoang` là đoạn của lớp phủ rơi vào clip, giây TỪ ĐẦU LỚP PHỦ (`khoangCongTrongClip` — cùng phép
 * con dấu hỏi). `chiaKhiCat` đóng hai đầu bằng hai mốc tổng hợp, nên đường cong đi TIẾP đúng chỗ nó
 * đang đi thay vì biến mất khi không mốc gốc nào rơi vào lát; đoạn ease bị cắt ngang thì giữ hai mốc
 * gốc để lát giữ hình (HM-FC-32, xem chú thích ở đó).
 *
 * Kênh PHẲNG bị loại ngay tại đây, và cả object trả `undefined` khi không còn kênh nào: đó là
 * điều kiện để một lớp phủ chưa ai đặt mốc cho ra argv trùng TỪNG BYTE với một lớp không có đường cong.
 */
function congChoCuaSo(
  dc: DuongCong | null | undefined,
  kenhs: readonly KenhDuongCong[],
  khoang: { batDau: number; ketThuc: number },
): DuongCong | undefined {
  if (!dc) return undefined;
  const ra: DuongCong = {};
  let co = false;
  for (const kenh of kenhs) {
    /* GIỮ KÊNH KHI ĐƯỜNG GỐC CÓ MỐC, không phải khi LÁT còn cong: lát phẳng KHÔNG có nghĩa «không
       cần áp dụng» — nó có nghĩa «áp một hằng số». Bỏ nó là đường xuất rơi về trường TĨNH, mà trường
       tĩnh đã chết từ lúc kênh có mốc (núm ghi vào mốc, không ghi vào nó): lớp phủ 12 s, mốc x 50 → 90
       trong 4 s đầu, ba clip 4 s ⇒ hai clip sau ffmpeg nhận x = 50 trong khi màn hình vẽ 90. Xem
       `hangCuaKenh` (ffmpegArgs.ts) — nơi hằng ấy được đem qua ĐÚNG khuôn mắt lọc của đường tĩnh. */
    if (!coMoc(dc[kenh])) continue;
    ra[kenh] = chiaKhiCat(dc[kenh], khoang.batDau, khoang.ketThuc);
    co = true;
  }
  return co ? ra : undefined;
}

/* Các kênh NUNG theo họ lớp phủ — chủ duy nhất ở `core/addInCoverage.ts` (HM-FC-32: con dấu cũng
   phải hỏi đúng tập kênh này, không thì một kênh không nung được vẫn làm clip stale oan). */
const KENH_HINH = KENH_NUNG_HINH;
const KENH_CHU = KENH_NUNG_CHU;

/**
 * The slice of an add-in that falls inside this clip, in clip-relative seconds.
 *
 * Chỉ là bí danh của `addInWindow` (core/addInCoverage.ts): fingerprint digest,
 * badge ENC và exporter phải dùng CHUNG một phép giao — hai bản chép tay của cùng phép toán là
 * hai chỗ để một cái sàn 0.02 s bị sửa lệch nhau, và khi đó màn hình với file ra bắt đầu cãi nhau
 * về một overlay chỉ chạm mép clip.
 */
function clipWindow(
  itemStart: number,
  itemDuration: number,
  clipStart: number,
  clipDuration: number,
): { startSec: number; endSec: number } | null {
  return addInWindow(itemStart, itemDuration, clipStart, clipDuration);
}

/**
 * A path FFmpeg can open, if the add-in has one.
 *
 * Read defensively, and deliberately so. `OverlayItem` / `MusicTrack` carry a preview URL (`blob:`
 * on web, `asset://` inside the Tauri webview) which FFmpeg cannot read; the real path only exists
 * when the asset was picked through `engine.pickMedia`, and the field that records it belongs to the
 * add-in lane, not to this service. Any of the usual names is accepted, and anything that is plainly
 * a URL rather than a path is refused — a filter graph pointing at a blob URL fails the whole clip.
 */
/**
 * Đường file mà exporter `-i` cho MỘT DẢI NHẠC/TIẾNG — file giọng sạch nếu dải đang dùng (C10), còn không
 * thì đường gốc. MỌI cửa trộn nhạc (clip lẻ, nhóm gộp) đi qua đây; `planAudioTracks` hỏi cùng `duongGiongSach`.
 */
function duongNhacXuat(track: MusicTrack): string | null {
  return duongGiongSach(track) ?? burnablePath(track);
}

function burnablePath(item: unknown): string | null {
  if (!item || typeof item !== 'object') return null;
  const record = item as Record<string, unknown>;

  // `contentUrl` / `audioUrl` come last and only survive `isLocalPath`: they normally hold a preview
  // URL, but a build that stores the raw path there should still export rather than silently not.
  for (const key of [
    'contentPath',
    'audioPath',
    'mediaPath',
    'filePath',
    'sourcePath',
    'path',
    'contentUrl',
    'audioUrl',
  ]) {
    const value = record[key];
    if (typeof value === 'string' && isLocalPath(value)) return value.trim();

    // The picker's whole `MediaRef` may have been kept instead of just its path.
    if (value && typeof value === 'object') {
      const nested = (value as Record<string, unknown>).path;
      if (typeof nested === 'string' && isLocalPath(nested)) return nested.trim();
    }
  }

  for (const key of ['media', 'asset', 'ref', 'source']) {
    const nested = (record[key] as Record<string, unknown> | undefined)?.path;
    if (typeof nested === 'string' && isLocalPath(nested)) return nested.trim();
  }

  return null;
}

/** `web:` is the browser engine's sentinel; the rest are things to load, not files to open. */
function isLocalPath(value: string): boolean {
  const trimmed = value.trim();
  return trimmed !== '' && !/^(web:|blob:|data:|asset:|https?:|file:)/i.test(trimmed);
}

/* Dịch tại chỗ: ghi chú này lên thẳng hộp Xuất video tiếng Việt. Dịch lúc SINH
   chứ không lúc vẽ vì ghi chú không được lưu đâu cả — nó chỉ sống trong một kế hoạch xuất. */
function describeOverlay(overlay: OverlayItem): string {
  const lang = getLang();
  if (overlay.type === 'text') {
    const body = shorten(overlay.text ?? '');
    return body ? translate(lang, 'Caption "{text}"', { text: body }) : translate(lang, 'Caption');
  }
  if (overlay.type === 'video') return translate(lang, 'Video overlay');
  if (overlay.type === 'adjust') {
    const ten = (overlay.name ?? '').trim();
    return ten ? translate(lang, 'Adjustment layer "{name}"', { name: ten }) : translate(lang, 'Adjustment layer');
  }
  return translate(lang, 'Image overlay');
}

function shorten(value: string, max = 24): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** The same asset on two clips produces the same sentence twice; the operator needs it once. */
function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}

// ─────────────────────────────────────────────────────────────────────────────
// Planning
// ─────────────────────────────────────────────────────────────────────────────

/**
 * MULTI-SOURCE: một nguồn như exporter cần thấy — id để khớp `segment.sourceId`,
 * ref để lấy path/tên, probe để kiểm past-end và đưa vào lệnh cắt của ĐÚNG file ấy.
 * Cùng hình dạng với `SourceEntry` của store (bỏ `url` — FFmpeg không mở blob/asset URL).
 */
export interface ExportSourceEntry {
  id: string;
  ref: SourceRef;
  probe: ProbeResult | null;
}

export interface ExportPlanItem {
  segmentId: string;
  /**
   * Nguồn của RIÊNG item này. Vắng mặt = nguồn chính của request — quy ước fallback
   * xuyên suốt xuống `CutTask.inputPath` (engine/native.ts), nhờ đó plan một-nguồn cũ giữ
   * nguyên từng byte và fixture check:cut:args không xê dịch.
   */
  inputPath?: string;
  probe?: ProbeResult | null;
  /** Final on-disk name: sanitised, extension applied, collisions resolved. */
  fileName: string;
  tag: string;
  /**
   * In/out points in the SOURCE file. Never `timelineStart` — that is where the clip sits on the
   * edit timeline for the operator's benefit and is deliberately not exportable.
   */
  start: number;
  end: number;
  durationSec: number;
  mode: CutMode;
  /** 1-based playback order, so the manifest and any index prefix agree. */
  index: number;
  /** True when column F had to be altered to become a legal, unique filename. */
  renamed: boolean;
  renameReasons: string[];
  /** Overlays and music burned into this clip, in clip-relative time. Null for a plain cut. */
  addIns: ClipAddIns | null;
  /** How many of them are actually drawn or mixed in — 0 for a plain cut. */
  addInCount: number;
  /** Attached add-ins that will NOT reach the file, with the reason. Shown on the row. */
  addInNotes: string[];
  /** Why this clip is re-encoded, in plain English. Undefined when it is stream-copied. */
  reencodeReason?: string;
  /**
   * Item GỘP: file này được ghép từ các mảnh dưới đây, theo đúng thứ tự mảng
   * (= thứ tự timeline lúc build plan). `start`/`end` cấp item khi đó chỉ là đại diện hiển
   * thị (đầu mảnh 1 → cuối mảnh chót); thời lượng thật là `durationSec` = tổng các mảnh.
   * Chảy thẳng vào `CutTask.pieces` — xem engine/native.ts về quy tắc đồng nhất codec.
   */
  pieces?: Array<{
    /** Id clip nguồn của mảnh — cho modal đóng dấu «đã cắt» lên TỪNG thành viên nhóm. */
    segmentId: string;
    start: number;
    end: number;
    mode: CutMode;
    addIns: ClipAddIns | null;
    /** Nguồn riêng của mảnh — cùng quy ước fallback với `ExportPlanItem.inputPath`. */
    inputPath?: string;
    probe?: ProbeResult | null;
    /** Chuyển cảnh HỢP LỆ sang mảnh kế — đã qua `chuyenCanhCuaClip`, mảnh chót không có. */
    chuyenCanhRa?: ChuyenCanh;
  }>;
  /**
   * NHẠC NỀN CỦA CẢ NHÓM — trộn MỘT LẦN sau khi nối, không băm theo mảnh.
   *
   * Chỉ item GỘP mới có. Có nó thì `pieces[].addIns.music` LUÔN rỗng — bất biến «một file, một
   * đường đổ nhạc», gate `verify-highlight-nhac.ts` canh cả hai vế. Vì sao phải như vậy: xem
   * khối chú thích trên `BedMix` (engine/types.ts) — 17 lát nhạc encode độc lập rồi concat là
   * 17 khe im lặng ở 17 mối nối.
   */
  bedMix?: BedMix[];
  /** Mọi mảnh của nhóm đều tắt tiếng gốc ⇒ lượt trộn cuối cũng bỏ tiếng gốc. */
  bedMuteSource?: boolean;
  /** R06: định danh bộ dò đã dựng file bám mặt của item (`stagePlanBanDoc`); RỖNG khi rơi về giữa khung.
   *  Vắng = lô không bám mặt hoặc item không có đích ngang. Hộp RENDER đóng nó vào con dấu clip. */
  dinhDanhBamMat?: string;
  /** Phân biệt bám mặt thành công vs không thấy mặt (giữa cố ý) vs lỗi/thiếu engine (rơi về giữa). */
  banDocTrangThai?: TrangThaiBanDoc;
}

export interface ExcludedSegment {
  segmentId: string;
  tag: string;
  reason: string;
}

export interface ExportPlan {
  items: ExportPlanItem[];
  /** Retained-but-unusable rows, surfaced instead of being dropped in silence. */
  excluded: ExcludedSegment[];
  totalSeconds: number;
  copyCount: number;
  reencodeCount: number;
  /** Clips carrying at least one add-in that will be burned in. */
  addInClipCount: number;
  /** Every reason an attached add-in will not reach a file, de-duplicated across the batch. */
  addInNotes: string[];
  extension: string;
}

export interface ExportPlanRequest {
  segments: VideoSegment[];
  settings: RenderSettings;
  /** Used to derive the output extension when `settings.container` is `same`. */
  sourceName: string;
  /** Prefix every name with its playback position (`01_…`). Off by default. */
  indexPrefix?: boolean;
  /**
   * Overlays and music to burn in. Omit it and the plan describes plain cuts — which is what the
   * CSV importer's preview wants, and what the script exporter has to describe.
   */
  addIns?: AddInLibrary | null;
  /**
   * The source's real length, when it has been measured.
   *
   * Load-bearing, not informational — see the exclusion below. Omit it (0 or undefined) and the
   * check is skipped, which is correct for a fragmented master whose length nothing can read.
   */
  sourceDurationSec?: number;
  /**
   * Danh sách nguồn. Bỏ trống = mọi segment cắt từ nguồn chính, đúng hành vi cũ từng
   * byte. Có nó thì: past-end kiểm theo probe TỪNG nguồn, item mang inputPath/probe riêng khi
   * clip không thuộc nguồn chính, và đuôi container `same` lấy theo tên nguồn của CHÍNH clip.
   */
  sources?: ExportSourceEntry[] | null;
}

type ExportPlanUnit =
  | { kind: 'solo'; segment: VideoSegment }
  | { kind: 'group'; groupId: string; members: VideoSegment[] };

/**
 * Cùng phép gom unit mà planner dùng: một clip thường là một file; mọi member còn giữ của cùng
 * `mergeGroupId` là một file. UI gọi helper này thay vì đếm raw clip rồi nói khác popup render.
 */
function groupExportCandidates(candidates: readonly VideoSegment[]): ExportPlanUnit[] {
  const groupsById = new Map<string, VideoSegment[]>();
  for (const segment of candidates) {
    if (!segment.mergeGroupId) continue;
    const bucket = groupsById.get(segment.mergeGroupId) ?? [];
    bucket.push(segment);
    groupsById.set(segment.mergeGroupId, bucket);
  }
  for (const [groupId, members] of groupsById) {
    if (members.length < 2) groupsById.delete(groupId);
    else members.sort((a, b) => a.timelineStart - b.timelineStart);
  }

  const grouped = new Set([...groupsById.values()].flat().map((s) => s.id));
  const units: ExportPlanUnit[] = [];
  const emittedGroups = new Set<string>();
  // Planner, modal and render loop must all follow the same left-to-right timeline order: a group is
  // emitted when its first member is encountered, so a group at 00:20 never renders ahead of a solo
  // clip at 00:00 while their displayed `index` values say the opposite.
  for (const segment of [...candidates].sort((a, b) => a.timelineStart - b.timelineStart)) {
    const groupId = segment.mergeGroupId;
    const members = groupId ? groupsById.get(groupId) : undefined;
    if (groupId && members && grouped.has(segment.id)) {
      if (!emittedGroups.has(groupId)) {
        units.push({ kind: 'group', groupId, members });
        emittedGroups.add(groupId);
      }
      continue;
    }
    units.push({ kind: 'solo', segment });
  }
  return units;
}

/**
 * Số FILE dự kiến từ các clip hợp lệ cơ bản; planner vẫn quyết định các dòng bị loại chi tiết.
 *
 * KHÔNG loại `isGroup`: `buildExportPlan` CỐ Ý xuất một hàng tiêu đề đã được tick (chú thích tại
 * chỗ: lựa chọn có chủ ý, service không lật lại), nên hàm này cũng phải đếm nó. Với dữ liệu từ CSV
 * hai câu trả lời trùng nhau (hàng tiêu đề luôn KEEP tắt), nhưng người dựng tự tay tick một hàng
 * tiêu đề thì lệch là thanh «QUEUE: N CLIPS» nói N còn đĩa ra N + 1.
 *
 * Bộ dựng kế hoạch là nơi biết sự thật (nó là thứ ghi file), và luật «cờ KEEP là nguồn sự thật
 * duy nhất cho cái gì được xuất» ghi ở đó. `check:cut:sofile` ghim cả hai vế để chúng không lệch.
 */
export function countExportUnits(segments: readonly VideoSegment[]): number {
  return groupExportCandidates(
    segments.filter(
      (segment) =>
        segment.isRetained &&
        !segment.isSource &&
        Number.isFinite(doDaiDoanNguon(segment)) &&
        segment.endTime > segment.startTime,
    ),
  ).length;
}

/**
 * Works out exactly what the batch will write, before anything runs.
 *
 * Exported separately on purpose: the UI renders the plan — real filenames included — before the
 * first clip is written, so a name collision can be fixed in the log instead of overwriting a
 * finished file mid-batch.
 */
export function buildExportPlan(request: ExportPlanRequest): ExportPlan {
  const {
    segments,
    settings,
    sourceName,
    indexPrefix = false,
    addIns: suppliedLibrary = null,
    sourceDurationSec = 0,
  } = request;

  /* Điền tập «gắn-vào-đâu-đó» cho thư viện add-in NGAY TẠI CỬA, từ chính danh sách
     segment của request (kể cả clip tắt KEEP — gắn vào clip SKIP vẫn là gắn, đúng Set vòng vẽ
     preview đang tính). Nhờ điền ở đây, mọi caller (modal, script, gate) tự được luật
     nung-theo-giao mà không đổi một dòng; caller nào đã tự đưa tập thì tôn trọng của họ. */
  const attachedIds = suppliedLibrary ? attachedAddInIds(segments) : null;
  const library: AddInLibrary | null = suppliedLibrary
    ? {
        ...suppliedLibrary,
        attachedOverlayIds: suppliedLibrary.attachedOverlayIds ?? attachedIds!.overlays,
        attachedMusicIds: suppliedLibrary.attachedMusicIds ?? attachedIds!.music,
      }
    : null;

  /* Đuôi MẶC ĐỊNH của cả lô — chế độ của LÔ. Clip nào tự ép `precise` (vì add-in) sẽ được
     `itemExtensionFor` trả đuôi riêng, và `withExt` thay vào. */
  /* `epNenLai` cùng vế với `mode === 'precise'` — một lô ghim 1080p/25 fps/8 Mbps là một lô
     NÉN LẠI, nên đuôi mặc định phải do `duoiRaKhiNenLai` chọn. Thiếu vế này thì lô hạ khổ trên
     nguồn .avi mang encoder HEVC sẽ nhận đuôi .avi của nguồn trong khi engine nén ra HEVC — cặp
     mà bảng `duoiRaKhiNenLai` đã ĐO là chết. */
  const extension = outputExtension(settings, sourceName, settings.mode === 'precise' || epNenLai(settings));
  const excluded: ExcludedSegment[] = [];
  const candidates: VideoSegment[] = [];

  /* ── Tra nguồn của TỪNG clip ─────────────────────────────────────────────────────────
     Không có `request.sources` thì mọi phép dưới trả về đúng đường cũ (limit = sourceDurationSec,
     không inputPath nào được gắn) — caller một-nguồn và fixture check:cut:args nguyên vẹn. */
  const sources = request.sources ?? null;
  const mainEntry = sources && sources.length > 0 ? sources[0] : null;
  const entryFor = (segment: VideoSegment): ExportSourceEntry | null => {
    if (!mainEntry) return null;
    if (!segment.sourceId) return mainEntry;
    return sources!.find((e) => e.id === segment.sourceId) ?? mainEntry;
  };
  /** Trần past-end của MỘT clip: probe của nguồn nó trỏ vào; nguồn phụ chưa đo ⇒ 0 = bỏ kiểm. */
  const durationLimitFor = (segment: VideoSegment): number => {
    const entry = entryFor(segment);
    if (!entry) return sourceDurationSec;
    const measured = entry.probe?.durationSec ?? 0;
    if (Number.isFinite(measured) && measured > 0) return measured;
    // Nguồn chính giữ được số đo từ request.probe cũ; nguồn phụ không đo được thì không bịa.
    return entry === mainEntry ? sourceDurationSec : 0;
  };
  /** Tên file NGUỒN của một clip — nguồn phụ có tên riêng, nguồn chính dùng tên lô. */
  const tenNguonCua = (segment: VideoSegment): string => {
    const entry = entryFor(segment);
    return !entry || entry === mainEntry ? sourceName : entry.ref.name;
  };
  /**
   * Đuôi container `same` theo tên nguồn CỦA CLIP — remux giữ container của đúng file gốc.
   *
   * `nenLai` là chế độ THẬT của clip ấy, không phải của lô: một clip mang add-in bị ép `precise`
   * ngay trong một lô «tốc độ đĩa», và chính nó là clip sẽ chết nếu đuôi nguồn không chở nổi
   * codec ra (xem `outputExtension`).
   */
  const itemExtensionFor = (segment: VideoSegment, nenLai: boolean): string =>
    outputExtension(settings, tenNguonCua(segment), nenLai);
  /* Đổi đuôi SAU khi buildFileNames đã sanitise/dedup — tên (stem) vẫn đi qua một luật duy
     nhất; hai stem trùng nhau đã bị `_2` từ trước nên cú đổi đuôi không tạo ra va chạm mới. */
  const withExt = (fileName: string, ext: string): string =>
    ext === extension ? fileName : fileName.replace(/\.[A-Za-z0-9]+$/, ext);
  /** inputPath/probe chỉ gắn khi clip KHÔNG thuộc nguồn chính — giữ plan cũ từng byte. */
  const sourcePatchFor = (
    segment: VideoSegment,
  ): { inputPath?: string; probe?: ProbeResult | null } => {
    const entry = entryFor(segment);
    if (!entry || entry === mainEntry) return {};
    return { inputPath: entry.ref.path, probe: entry.probe };
  };

  for (const segment of segments) {
    // `isRetained` is the KEEP toggle on the timeline and the single source of truth for what gets
    // exported. Grouping rows arrive unticked from the CSV importer precisely because exporting one
    // alongside its children duplicates that footage; if the operator ticks one anyway, that is a
    // deliberate choice and this service does not overrule it.
    if (!segment.isRetained) continue;

    /**
     * The source bar is never a clip, whatever its KEEP flag says.
     *
     * Belt and braces behind `selectAllRetained`, which refuses to tick it. The bar is the whole
     * master drawn as one block: ticked, it plans one item spanning the entire file and CUT re-writes
     * the master into the clips folder under a doubled extension. Two guards, because there is no
     * acceptable way for this to happen once.
     */
    if (segment.isSource) continue;

    /* Clip trỏ vào sourceId KHÔNG CÒN trong danh sách nguồn thì TỪ CHỐI, không
       fallback về nguồn chính như `entryFor` vẫn làm cho segment cũ không mang sourceId. Fallback
       ở đây là cắt file A theo timecode của file B — đúng tên, sai footage, không dấu vết. Lịch sử
       chụp cả `sources` nên đường undo không còn đẻ ra mồ côi; đây là lưới thứ hai cho file dự
       án sửa tay hoặc bất kỳ đường nào khác. */
    if (sources && segment.sourceId && !sources.some((e) => e.id === segment.sourceId)) {
      excluded.push({
        segmentId: segment.id,
        tag: segment.tag,
        reason: 'Its source is no longer in the source list — add the file back or delete the clip.',
      });
      continue;
    }

    /**
     * A clip that starts past the end of the source is REFUSED, not merely flagged.
     *
     * This is the most dangerous row a shooting log can contain, and it is silent. Measured on
     * FFmpeg 8.1 with a start beyond the end of the file: a copy cut EXITS ZERO and writes a valid
     * 32 KB clip containing real frames — from the END OF THE MASTER. Correct filename, plays fine,
     * completely the wrong scene, and nothing downstream can tell. (A precise cut is only slightly
     * better: exit zero and a 262-byte container with frame=0.)
     *
     * The validator already raises this as an error, but the render dialog lets an operator
     * acknowledge blocking issues and continue — which is reasonable for a gap or an overlap and
     * catastrophic here. So the refusal lives at the point the work is planned, where no
     * acknowledgement can reach it: correctly named files of the wrong footage are the failure this
     * app exists to prevent.
     */
    // Trần lấy theo probe của NGUỒN CỦA CLIP — một request không kèm `sources` thì
    // limitSec === sourceDurationSec và nhánh này là đúng phép kiểm một-nguồn.
    const limitSec = durationLimitFor(segment);
    if (limitSec > 0 && segment.startTime >= limitSec) {
      excluded.push({
        segmentId: segment.id,
        tag: segment.tag,
        reason:
          `Starts at ${formatTimecode(segment.startTime)}, past the end of the source ` +
          `(${formatTimecode(limitSec)})` +
          (segment.csvRow === undefined ? '' : ` — CSV row ${segment.csvRow}`) +
          '. FFmpeg would write the end of the master under this name.',
      });
      continue;
    }

    const duration = doDaiDoanNguon(segment);
    if (!Number.isFinite(duration) || duration <= 0) {
      excluded.push({
        segmentId: segment.id,
        tag: segment.tag,
        reason:
          segment.csvRow === undefined
            ? 'End time is not after start time'
            : `End time is not after start time (CSV row ${segment.csvRow})`,
      });
      continue;
    }

    candidates.push(segment);
  }

  /**
   * GOM NHÓM GỘP — trước khi đặt tên, vì một nhóm là MỘT file và cần đúng một tên.
   *
   * Đơn vị của plan từ đây là «unit»: hoặc một clip thường, hoặc một nhóm ≥2 clip cùng
   * `mergeGroupId` còn sống sót qua vòng lọc ở trên (guard past-end/duration đã chạy TRÊN TỪNG
   * MẢNH — một mảnh trỏ quá cuối source bị loại thì nhóm mất mảnh đó, không mang mảnh bịa vào
   * file gộp). Nhóm chỉ còn 1 mảnh trong plan thì render như clip thường — người dựng đã bỏ
   * KEEP các mảnh kia, file ra vẫn đúng cái họ giữ. Thứ tự mảnh = `timelineStart`: split rồi
   * đảo chỗ trên timeline là file gộp ra theo thứ tự đã đảo.
   */
  const units = groupExportCandidates(candidates);

  // Naming is never invented here. `buildFileNames` owns the ':' and '/' replacements, the 180-byte
  // cap, the Windows reserved names and the `_2` de-duplication — 28 of the studio's 34 rows trip at
  // least one of those rules.
  //
  // `outputDir` is passed because the Windows path limit is a rule about the WHOLE path: the same
  // filename fits in one folder and not in another, so the check is impossible without the folder
  // the clips are going into. Empty here for a caller that has not chosen one yet (the CSV
  // importer's first preview), and `buildFileNames` then applies the byte rule alone.
  //
  // Nhóm gộp đặt tên bằng tag mảnh đầu + «_GOP» — đi qua CHÍNH sanitise/dedup/giới-hạn-đường-dẫn
  // của buildFileNames như mọi tên khác, không có đường tên riêng nào để lệch luật.
  const named = buildFileNames(
    units.map((unit) =>
      unit.kind === 'solo'
        ? {
            id: unit.segment.id,
            rawName: unit.segment.rawFileName ?? '',
            part: unit.segment.tag,
            start: unit.segment.startTime,
            // A clip with neither a column F nor a row number came from SPLIT or a trim, not from
            // a log. The same predicate the store uses to decide how to name the two halves of a
            // split; here it only decides which sentence the render dialog shows, never the
            // filename itself.
            handCut: unit.segment.csvRow === undefined && !unit.segment.rawFileName,
          }
        : {
            id: unit.groupId,
            rawName: '',
            part: `${unit.members[0].tag}_GOP`,
            start: unit.members[0].startTime,
            handCut: true,
          },
    ),
    extension,
    { indexPrefix, outputDir: settings.outputDir },
  );
  const nameById = new Map(named.map((entry) => [entry.id, entry]));

  // Index by source position, matching the order `buildFileNames` uses for its prefix.
  const unitStart = (unit: ExportPlanUnit) =>
    unit.kind === 'solo' ? unit.segment.startTime : unit.members[0].startTime;
  const unitId = (unit: ExportPlanUnit) => (unit.kind === 'solo' ? unit.segment.id : unit.groupId);
  const orderById = new Map(
    [...units].sort((a, b) => unitStart(a) - unitStart(b)).map((u, i) => [unitId(u), i + 1]),
  );

  const items: ExportPlanItem[] = [];

  for (const unit of units) {
    if (unit.kind === 'group') {
      const resolved = nameById.get(unit.groupId);
      if (resolved?.refused) {
        excluded.push({
          segmentId: unit.groupId,
          tag: `${unit.members[0].tag}_GOP`,
          reason: resolved.refused,
        });
        continue;
      }
      /* ── DẢI NHẠC CỦA NHÓM ───────────────────────────────────────────────────────────────
         Mọi bed ĐÈ LÊN nhóm này được gom về ĐÂY, và vì thế các mảnh phải cắt KHÔNG nhạc
         (`nhacDeChoNhom`). Luật giao nhau vẫn là luật giao nhau — chỉ khác chỗ nung: cấp NHÓM
         thay vì cấp MẢNH. Xem `BedMix` (engine/types.ts) về vì sao đây là hợp đồng của tính
         năng chứ không phải một tối ưu. */
      const manhNhom = unit.members.map((m, i) => ({
        timelineStart: timelineClipStartOf(m),
        // GIÂY RA: mảnh cắt ra dài `(end − start) / rate` — bed đặt mốc trên trục file gộp.
        doDai: exactTimelineDuration(m),
        // Chuyển cảnh: mảnh kế bắt đầu sớm `giay` trong file ra — bed phải biết để mốc đúng.
        chuyenCanhRaGiay: chuyenCanhCuaClip(m, unit.members[i + 1])?.giay ?? 0,
      }));
      const bedMix: BedMix[] = [];
      if (library) {
        for (const track of library.musicTracks) {
          if (track.isMuted) continue;
          if (!library.attachedMusicIds!.has(track.id)) continue;
          const path = duongNhacXuat(track);
          if (!path) continue;
          const dai = bedChoNhom(manhNhom, {
            path,
            startTime: track.startTime,
            duration: track.duration,
            sourceOffsetSec: track.sourceOffsetSec,
            volume: track.volume,
            fadeInSec: track.fadeInSec,
            fadeOutSec: track.fadeOutSec,
            // Dải tách từ clip đổi tốc độ — thiếu dòng này thì nhóm gộp phát nó 1× (lệch hình).
            tocDo: track.tocDo,
            // Đường âm lượng (HM-FC-28) — thiếu dòng này thì nhóm gộp ghi núm tĩnh (đo: to hơn 10,1 dB).
            duongCong: track.duongCong,
          });
          if (dai) bedMix.push(dai);
        }
      }
      const pieces = unit.members.map((member, i) => {
        const memberAddIns = resolveClipAddIns(member, library, bedMix.length > 0);
        /* CHUYỂN CẢNH: chỉ sang thành viên KẾ được giữ, cùng nhóm — `chuyenCanhCuaClip`
           trả null cho mảnh chót, và khi ấy kế hoạch BỎ + nói ra (file dự án sửa tay có thể đặt
           nó ở đó; store thì đã từ chối từ đầu). */
        const chuyenCanh = chuyenCanhCuaClip(member, unit.members[i + 1]);
        const notes =
          member.chuyenCanhRa && !chuyenCanh
            ? [
                ...memberAddIns.notes,
                `"${member.tag}": its transition needs a kept clip right after it in the same merge group, so it is skipped.`,
              ]
            : memberAddIns.notes;
        return {
          segmentId: member.id,
          start: member.startTime,
          end: member.endTime,
          mode: resolveCutMode(member, settings, memberAddIns, library !== null),
          addIns: memberAddIns.addIns,
          notes,
          // Mảnh nào nguồn nấy — engine ép precise cả nhóm khi thấy >1 inputPath.
          ...sourcePatchFor(member),
          ...(chuyenCanh ? { chuyenCanhRa: chuyenCanh } : {}),
        };
      });
      /* Σ mảnh RA − Σ giây chồng của chuyển cảnh: mỗi mối nối xfade nuốt đúng `d` giây, và mỗi mảnh RA
         dài `(end − start) / rate` — cùng phép mà thanh tiến độ chia rate. */
      const totalSec =
        pieces.reduce(
          (sum, piece) => sum + doDaiRaCuaManh(piece), // + giữ khung (HM-FC-07)
          0,
        ) - tongGiayChuyenCanh(pieces);
      const addInCount =
        pieces.reduce((sum, piece) => sum + countAddIns(piece.addIns), 0) + bedMix.length;
      /* Nhóm trộn nguồn (chỉ có thể đến từ file dự án cũ/sửa tay — store đã từ chối tạo mới):
         khai đúng điều engine sẽ làm — ép precise cả nhóm — để cột ước tính không nói dối. */
      const crossSource = new Set(pieces.map((p) => p.inputPath ?? '')).size > 1;
      const coChuyenCanh = pieces.some((p) => p.chuyenCanhRa !== undefined);
      // Chuyển cảnh ép cả nhóm nén lại (xfade cần hai luồng cùng profile) — khai đúng để cột
      // ước tính và chip «xử lý» không nói dối.
      const allCopy = !crossSource && !coChuyenCanh && pieces.every((piece) => piece.mode === 'copy');
      /* Đuôi ĐỔI vì nén lại ⇒ phải nói ra một câu, chứ không đổi sau lưng. So «đuôi mong muốn»
         (như thể chỉ remux) với «đuôi thật» — khác nhau là có chuyện để kể. */
      const duoiMongNhom = itemExtensionFor(unit.members[0], false);
      const duoiThatNhom = itemExtensionFor(unit.members[0], !allCopy);
      const doiDuoiCuaNhom = duoiThatNhom === duoiMongNhom ? null : cauDoiDuoi(duoiMongNhom, duoiThatNhom);
      items.push({
        segmentId: unit.groupId,
        fileName: withExt(
          resolved?.fileName ?? `clip${extension}`,
          itemExtensionFor(unit.members[0], !allCopy),
        ),
        // Nguồn đại diện của nhóm = mảnh đầu (engine đọc per-piece, đây chỉ nuôi drift/hiển thị).
        ...sourcePatchFor(unit.members[0]),
        tag: `${unit.members[0].tag}_GOP`,
        start: unit.members[0].startTime,
        end: unit.members[unit.members.length - 1].endTime,
        durationSec: totalSec,
        // Chế độ hiển thị của cả nhóm — engine/native.ts sẽ tự ép «≥1 precise ⇒ cả nhóm
        // precise» lúc chạy; ở đây khai đúng điều đó để cột thời lượng ước tính không nói dối.
        mode: allCopy ? 'copy' : 'precise',
        index: orderById.get(unit.groupId) ?? 1,
        renamed: (resolved?.changed ?? false) || doiDuoiCuaNhom !== null,
        renameReasons: [...(resolved?.reasons ?? []), ...(doiDuoiCuaNhom ? [doiDuoiCuaNhom] : [])],
        addIns: null,
        addInCount,
        addInNotes: dedupe(pieces.flatMap((piece) => piece.notes)),
        reencodeReason: allCopy
          ? undefined
          : crossSource
            ? 'Merged group spans two source files: every piece is re-encoded identically so the join is valid.'
            : coChuyenCanh
              ? 'Merged group has transitions: every piece is re-encoded to one profile so the cross-fades can be built.'
              : 'Merged group: one piece needs a re-encode, so every piece is encoded identically for a valid join.',
        pieces: pieces.map(({ segmentId, start, end, mode, addIns, inputPath, probe, chuyenCanhRa }) => ({
          segmentId,
          start,
          end,
          mode,
          addIns,
          ...(inputPath !== undefined ? { inputPath } : {}),
          ...(probe !== undefined ? { probe } : {}),
          // Chuyển cảnh — chỉ chép khi CÓ, cùng lẽ với inputPath (khoá `undefined` = lệch fixture).
          ...(chuyenCanhRa !== undefined ? { chuyenCanhRa } : {}),
        })),
        /* Khoá VẮNG MẶT khi nhóm không có nhạc — plan của mọi nhóm gộp cũ giữ nguyên từng byte,
           và fixture argv không phải regen vì một khoá `bedMix: undefined`. */
        ...(bedMix.length > 0 ? { bedMix } : {}),
        ...(bedMix.length > 0 && unit.members.every((m) => m.isMuted === true)
          ? { bedMuteSource: true }
          : {}),
      });
      continue;
    }

    const segment = unit.segment;
    const resolved = nameById.get(segment.id);

    /**
     * A folder too deep for the Windows path limit refuses the clip; it does not shorten it away.
     *
     * This is the one naming problem that cannot be solved by editing the name, because the folder
     * has already spent the budget. Left to run, the batch would fail part-way through with clips
     * already on disk — the worst shape a failure can take here, because the folder then looks like
     * a delivery. Refusing at planning time puts it in front of the operator, with the fix, before
     * a single byte is written.
     */
    if (resolved?.refused) {
      excluded.push({ segmentId: segment.id, tag: segment.tag, reason: resolved.refused });
      continue;
    }

    const addIns = resolveClipAddIns(segment, library);
    const mode = resolveCutMode(segment, settings, addIns, library !== null);
    const duoiMongClip = itemExtensionFor(segment, false);
    const duoiThatClip = itemExtensionFor(segment, mode === 'precise');
    const doiDuoiCuaClip = duoiThatClip === duoiMongClip ? null : cauDoiDuoi(duoiMongClip, duoiThatClip);
    items.push({
      segmentId: segment.id,
      fileName: withExt(resolved?.fileName ?? `clip${extension}`, duoiThatClip),
      ...sourcePatchFor(segment),
      tag: segment.tag,
      start: segment.startTime,
      end: segment.endTime,
      // GIÂY RA — clip lẻ đã đổi tốc độ cho file ngắn/dài hơn đoạn nguồn đúng `rate` lần.
      durationSec: exactTimelineDuration(segment),
      mode,
      index: orderById.get(segment.id) ?? 1,
      renamed: (resolved?.changed ?? false) || doiDuoiCuaClip !== null,
      renameReasons: [...(resolved?.reasons ?? []), ...(doiDuoiCuaClip ? [doiDuoiCuaClip] : [])],
      addIns: addIns.addIns,
      addInCount: countAddIns(addIns.addIns),
      addInNotes: addIns.notes,
      reencodeReason:
        mode === 'precise' ? reencodeReason(countAddIns(addIns.addIns), segment, epNenLai(settings)) : undefined,
    });
  }

  /* Câu «add-in này KHÔNG vào file nào» nói MỘT LẦN ở tầm nhìn toàn lô: dưới luật giao nhau, nằm
     ngoài MỘT clip là bình thường (nó vào clip khác) — chỉ «mồ côi» hoặc «gắn mà không đè lên clip
     xuất nào» mới là công bị mất trong im lặng, và chỉ nơi này nhìn thấy đủ cả lô để khẳng định. */
  const planNotes: string[] = [];
  if (library) {
    const coversSomeCandidate = (startTime: number, duration: number): boolean =>
      candidates.some(
        (seg) =>
          // Cùng độ dài clip với `resolveClipAddIns` — lệch là câu «không vào file nào» nói dối.
          clipWindow(startTime, duration, timelineClipStartOf(seg), exactTimelineDuration(seg)) !==
          null,
      );
    /* «Chip cam «Không có clip»» chứ không «huy hiệu cam NO_CLIP»: huy hiệu mồ côi vẽ nhãn
       `t('No clip')` = «Không có clip», và câu hướng dẫn phải gọi đúng cái tên người dùng đọc được
       trên thẻ, không phải mã trạng thái nội bộ. Cùng câu ở `ORPHAN_NOTICE` (Timeline.tsx). Dịch tại
       chỗ như mọi ghi chú khác của kế hoạch. */
    const lang = getLang();
    for (const overlay of library.overlays) {
      if (!library.attachedOverlayIds!.has(overlay.id)) {
        planNotes.push(
          translate(lang, '{item} is not attached to any clip, so it is not burned in anywhere. Click the amber "No clip" chip on it.', { item: describeOverlay(overlay) }),
        );
      } else if (!coversSomeCandidate(overlay.startTime, overlay.duration)) {
        planNotes.push(
          translate(lang, '{item} does not overlap any exported clip, so it is not burned in anywhere.', { item: describeOverlay(overlay) }),
        );
      }
    }
    for (const track of library.musicTracks) {
      if (track.isMuted) continue; // đã tắt tiếng thì «không vào file» là chủ ý, không phải mất công
      const label = translate(lang, 'Music "{title}"', { title: shorten(track.title || 'track') });
      if (!library.attachedMusicIds!.has(track.id)) {
        planNotes.push(
          translate(lang, '{item} is not attached to any clip, so it is not mixed in anywhere. Click the amber "No clip" chip on it.', { item: label }),
        );
      } else if (!coversSomeCandidate(track.startTime, track.duration)) {
        planNotes.push(translate(lang, '{item} does not overlap any exported clip, so it is not mixed in anywhere.', { item: label }));
      }
    }
  }

  return {
    items,
    excluded,
    totalSeconds: items.reduce((sum, item) => sum + item.durationSec, 0),
    copyCount: items.filter((item) => item.mode === 'copy').length,
    reencodeCount: items.filter((item) => item.mode === 'precise').length,
    addInClipCount: items.filter((item) => item.addInCount > 0).length,
    addInNotes: dedupe([...items.flatMap((item) => item.addInNotes), ...planNotes]),
    extension,
  };
}

/**
 * Task id == segment id. Keeping them identical is what lets a progress event coming back from
 * FFmpeg find its row in the queue without a second lookup table that could drift out of sync.
 *
 * Exported alongside `planBulkExport` so `scripts/cut/verify-past-end.ts` can follow a request all the
 * way to the argument vectors the engine will spawn, rather than stopping at the plan.
 */
export function toCutTasks(plan: ExportPlan): CutTask[] {
  return plan.items.map((item) => ({
    id: item.segmentId,
    outputName: item.fileName,
    start: item.start,
    end: item.end,
    mode: item.mode,
    addIns: item.addIns,
    // Chỉ chép khoá khi item THẬT SỰ mang nguồn riêng — task một-nguồn giữ nguyên hình
    // dạng cũ (fixture check:cut:args so từng byte, một khoá `inputPath: undefined` cũng là lệch).
    ...(item.inputPath !== undefined ? { inputPath: item.inputPath } : {}),
    ...(item.probe !== undefined ? { probe: item.probe } : {}),
    // Item gộp mang mảnh theo — engine/native.ts thấy pieces là đi đường cắt-rồi-nối.
    // `segmentId` của mảnh bị lột ở đây: hợp đồng CutTask không cần nó, và giữ gọn khuôn
    // args cho verify-cut đối chiếu.
    ...(item.pieces
      ? {
          pieces: item.pieces.map(({ start, end, mode, addIns, inputPath, probe, chuyenCanhRa }) => ({
            start,
            end,
            mode,
            addIns,
            ...(inputPath !== undefined ? { inputPath } : {}),
            ...(probe !== undefined ? { probe } : {}),
            // Chỉ chép khi CÓ — cùng lẽ với inputPath: một khoá `undefined` cũng là lệch fixture.
            ...(chuyenCanhRa !== undefined ? { chuyenCanhRa } : {}),
          })),
        }
      : {}),
    // Dải nhạc của cả nhóm — chảy thẳng xuống lượt trộn cuối trong native.ts. Khoá VẮNG khi
    // không có nhạc, cùng lệ với `inputPath`: một khoá `undefined` cũng làm lệch fixture argv.
    ...(item.bedMix ? { bedMix: item.bedMix } : {}),
    ...(item.bedMuteSource ? { bedMuteSource: true } : {}),
  }));
}

/**
 * CHẾ ĐỘ CỦA LÔ, như năm lượt DỌN SÂN cần biết.
 *
 * Năm hàm `stagePlan*`/`rasterisePlanCaptions` đều phải TÍNH LẠI `item.mode` khi một add-in dọn
 * sân không xong (LUT thiếu file, caption vẽ hỏng…) — và câu trả lời ấy phụ thuộc cả
 * ba ô khổ/fps/bitrate của lô, không chỉ `settings.mode`. Kiểu HỢP (union) chứ không phải một
 * tham số thứ sáu: hàng chục lời gọi trong các cổng đang truyền thẳng `'copy'` hay `settings.mode`
 * và chúng vẫn đúng nghĩa — «lô không ép gì cả». Người gọi THẬT (`runBulkExport`) truyền cả
 * `settings`, nên đường production không thể quên.
 */
export type CheDoLo =
  | CutMode
  | (Pick<RenderSettings, 'mode'> & Partial<Pick<RenderSettings, 'khoHinhRa' | 'fpsRa' | 'bitrateRa'>>);

/** Mở gói `CheDoLo` — MỘT chỗ đọc kiểu hợp, không năm bản chép tay của cùng một `typeof`. */
function doCheDoLo(lo: CheDoLo): { globalMode: CutMode; epKho: boolean } {
  if (typeof lo === 'string') return { globalMode: lo, epKho: false };
  return { globalMode: lo.mode, epKho: epNenLai(lo) };
}

/**
 * Per-clip cut mode.
 *
 * An overlay, a caption or mixed-in music has to be composited into pixels and audio samples, and
 * neither can be stream-copied — so those clips, and only those, are forced to `precise`.
 *
 * The decision is made from the *resolved* add-ins rather than from the flags on the segment, and
 * that distinction is the difference between an honest estimate and a lie: a clip whose overlay
 * image has no path on disk, or whose caption this export path cannot draw, burns nothing in.
 * Re-encoding it would cost the operator minutes per clip to produce a file indistinguishable from
 * the copy. `segmentNeedsReencode` remains the answer for callers that pass no library and therefore
 * cannot know.
 */
function resolveCutMode(
  segment: VideoSegment,
  caiDatLo: Pick<RenderSettings, 'mode'> &
    Partial<Pick<RenderSettings, 'khoHinhRa' | 'fpsRa' | 'bitrateRa'>>,
  resolved: ResolvedAddIns,
  hasLibrary: boolean,
): CutMode {
  const globalMode = caiDatLo.mode;
  /*
   * KHỔ/FPS/BITRATE CỦA LÔ THẮNG CẢ `segment.cutMode` GHIM TAY, và thứ tự này là
   * một quyết định chứ không phải sơ ý. `-c copy` là remux — nó không hạ nổi khổ, không đổi nổi
   * fps, không ghim nổi bitrate. Một clip ghim «FAST COPY» trong một lô đang giao bản 1080p mà
   * được nghe theo cái ghim ấy sẽ ra một file 4K nằm lẫn giữa 30 file 1080p, và người phát hiện
   * ra là khách. `buildCutArgs` dù sao cũng ép clip ấy sang precise (`epNenLai`); dòng này để KẾ
   * HOẠCH nói cùng một câu với argv — nếu không, đuôi file được chọn theo luật đường copy trong
   * khi engine đang nén lại (`outputExtension(..., nenLai)`), tức đúng cặp codec×đuôi mà bảng
   * `duoiRaKhiNenLai` sinh ra để chặn.
   */
  if (epNenLai(caiDatLo)) return 'precise';
  if (resolved.burnsIn) return 'precise';
  if (segment.cutMode) return segment.cutMode;
  if (!hasLibrary && segmentNeedsReencode(segment)) return 'precise';
  return globalMode;
}

/**
 * Why a clip is being re-encoded, for the operator who is watching it take longer than the rest.
 *
 * Takes the count rather than the resolved add-ins because it is asked twice: once while the plan is
 * built, and again after the captions have been rasterised and a clip may have gained or lost its
 * only reason to be re-encoded.
 */
function reencodeReason(
  addInCount: number,
  segment: VideoSegment | undefined,
  /* Lý do của LÔ đứng TRƯỚC mọi lý do của clip — nó đúng cho MỌI clip trong lô, kể cả clip trơn
     không add-in nào, và là lý do người dựng cần đọc nhất: họ vừa bấm «1080p» và cả lô rời khỏi tốc
     độ đĩa. «the batch is set to FRAME EXACT» sẽ là một câu SAI ở đây — hộp thoại vẫn ghi FAST COPY. */
  epKho = false,
): string {
  if (epKho) return 'the batch has a target size, frame rate or bitrate - that needs a re-encode';
  if (addInCount > 0) {
    return `${addInCount} add-in${addInCount === 1 ? '' : 's'} burned in - that needs a re-encode`;
  }
  // Tốc độ ≠ 1× — lý do THẬT khiến clip mất tốc độ đĩa, nói ra trước cả khử ồn.
  if (segment && !laTocDoThuong(segment.tocDo)) return 'the clip speed is not 1x - that needs a re-encode';
  // Giữ khung (HM-FC-07) — `tpad` là mắt lọc hình thật, cùng hàng với tốc độ.
  if (segment && chuanGiuKhung(segment.giuKhung)) return 'the clip holds a frame - that needs a re-encode';
  /* Khử ồn KHÔNG phải một add-in nên nó không nằm trong `addInCount` (con số ấy nuôi badge «+N»
     đếm overlay/nhạc/caption). Nhưng nó là lý do THẬT làm clip mất tốc độ đĩa, và người dựng
     đang nhìn nó chạy lâu hơn phần còn lại xứng đáng đọc đúng lý do — không phải «the batch is
     set to FRAME EXACT», một câu đúng ngữ pháp và sai sự thật. */
  if (segment?.khuOn && !segment.isMuted) return 'noise reduction is on for this clip - that needs a re-encode';
  /* Fade / âm lượng tiếng gốc — cùng lẽ với khử ồn ngay trên: không phải add-in, nhưng là
     lý do THẬT làm clip mất tốc độ đĩa, và tắt tiếng thì không còn lý do ấy. */
  if (segment && !segment.isMuted && tiengGocCoHieuUng(segment))
    return 'the clip audio is faded or its volume is changed - that needs a re-encode';
  /* Fade hình — cùng lẽ, trên nhánh hình; tắt tiếng không liên quan. */
  if (segment && hinhCoFade(segment)) return 'the picture fades in or out on this clip - that needs a re-encode';
  /* Biến đổi và mặt nạ (tấm che `geq`/PNG + `overlay`) — cùng lẽ: mắt lọc thật trên nhánh hình. */
  if (segment && dauBienDoi(segment.bienDoi)) return 'this clip has a transform - that needs a re-encode';
  if (segment && matNaCuaClip(segment.matNa)) return 'this clip has a mask - that needs a re-encode';
  /* Cùng lẽ với dòng khử ồn ngay trên: LUT không phải một add-in nên nó không vào `addInCount`,
     nhưng nó là lý do THẬT làm clip chạy lâu hơn phần còn lại. Nêu TÊN LUT chứ không chỉ chữ
     «a colour LUT»: khi người dựng chọn năm màu cho năm clip rồi thấy một clip chậm bất thường, câu
     hữu ích là màu nào, không phải «có màu». */
  if (segment?.lutId) return `the colour LUT "${segment.lutId}" is burned in - that needs a re-encode`;
  /* Chống rung ĐỨNG SAU LUT trong dãy này nhưng là lý do ĐẮT NHẤT — nó không chỉ ép nén lại, nó
     bắt clip chạy MỘT LƯỢT FFMPEG NỮA để đo chuyển động (≈ 4,6 lần thời gian cắt thường, số đo
     ở `THAM_SO_CHONG_RUNG`). Nên câu này nói cả cái giá ấy ra, không chỉ nói «cần nén lại»:
     người dựng nhìn một clip chạy lâu gấp mấy lần phần còn lại xứng đáng biết vì sao ngay trên
     hàng của nó, chứ không phải đi hỏi. */
  if (segment?.chongRung)
    return 'stabilisation is on for this clip - it is read once to measure the shake, then cut';
  /* Cùng lẽ với ba dòng trên: phụ đề không phải một add-in nên nó không vào `addInCount`, nhưng
     nó là lý do THẬT làm clip mất tốc độ đĩa. Nêu SỐ DÒNG chứ không chỉ chữ «có phụ đề»: một
     clip 4 dòng và một clip 300 dòng chạy khác hẳn nhau, và con số ấy cũng là cách người dựng nhận
     ra ngay một clip nghe ra chữ hỏng (0 hay 3 dòng cho cả bài giảng). */
  const soCue = segment?.subtitles?.cues.length ?? 0;
  if (soCue > 0)
    return `${soCue} subtitle line${soCue === 1 ? '' : 's'} are burned into the picture - that needs a re-encode`;
  /* Ghi đè dải màu nguồn (HM-FC-36) — cùng lẽ: không phải add-in, nhưng là lý do THẬT, và người dựng bật nó ở
     một clip rồi thấy CẢ NGUỒN nén lại (nút ghi cho mọi clip cùng nguồn) cần đọc đúng câu ấy trên hàng. */
  if (daiMauHopLe(segment?.daiMau)) return 'the source colour range is overridden for this clip - that needs a re-encode';
  if (segment?.cutMode === 'precise') return 'this clip is set to FRAME EXACT';
  return 'the batch is set to FRAME EXACT';
}

/**
 * Draws every planned caption to a PNG on disk and points the plan at the files.
 *
 * The second half of `resolveClipAddIns`, and separate from it for one reason: painting a caption is
 * asynchronous — the browser rasterises it and Rust writes it — while planning is not. FFmpeg is not
 * asked to draw text at all; `cut/services/textRender.ts` explains why, and the short version is that
 * `drawtext` does not exist in the build this studio runs.
 *
 * The plan is edited in place, before the caller is ever shown it, so that:
 *
 *   • a caption that could not be drawn appears as a sentence on its own row, not as a missing
 *     overlay someone notices at delivery;
 *   • a clip left with nothing to composite goes **back** to a stream copy. That matters more than it
 *     looks: a caption-only clip flagged `precise` and then rasterised unsuccessfully would spend
 *     minutes re-encoding to produce the copy's own bytes.
 *
 * Returns whether anything was staged, so the caller knows to clean the files up afterwards.
 */
export async function rasterisePlanCaptions(
  plan: ExportPlan,
  segmentById: Map<string, VideoSegment>,
  cheDoLo: CheDoLo,
  frameHeight?: number,
  /* Khe tiêm để gate `verify-caption-scale` đo chiều cao đưa vào từng lần nung mà không
     cần canvas (node không có OffscreenCanvas). Mặc định = rasteriseCaptions thật. */
  rasterise: (
    items: readonly TextAddIn[],
    frameHeight?: number | null,
  ) => Promise<RasterisedCaptions> = rasteriseCaptions,
): Promise<boolean> {
  const { globalMode, epKho } = doCheDoLo(cheDoLo);
  let staged = false;
  let touched = false;

  /* `frameHeight` truyền vào chỉ là chiều cao NGUỒN CHÍNH. Clip nguồn phụ phải nung theo chiều cao
     của CHÍNH nguồn nó — item/piece đã mang `probe` riêng, ở đây chỉ việc đọc. Không đọc ⇒ clip HD
     720p nhận chữ scale 1080/720, to gấp rưỡi preview. Xem captionFrameHeight.ts về fallback. */
  const heightFor = (probe: ProbeResult | null | undefined) =>
    captionFrameHeightOf(probe, frameHeight);

  for (const item of plan.items) {
    /* Item NHÓM GỘP mang caption trong TỪNG MẢNH (`pieces[].addIns`), không ở cấp item. Chỉ quét
       `item.addIns` thì caption trên clip đã gộp được mô tả, được ép precise, rồi bị `buildCutArgs`
       lột khỏi filter graph vì không bao giờ có `pngPath`: re-encode đủ tiền mà chữ không vào file —
       và với luật nung-theo-giao (overlay phủ cả timeline + render nhóm gộp) đó là ca thường ngày. */
    if (item.pieces?.length) {
      let pieceTouched = false;
      for (const piece of item.pieces) {
        const describedInPiece = piece.addIns?.text;
        if (!describedInPiece?.length) continue;
        touched = true;
        pieceTouched = true;
        const { captions, notes } = await rasterise(describedInPiece, heightFor(piece.probe));
        if (captions.length > 0) staged = true;
        const pieceAddIns: ClipAddIns = {
          ...piece.addIns,
          text: captions.length > 0 ? captions : undefined,
        };
        piece.addIns =
          countAddIns(pieceAddIns) > 0 || pieceAddIns.muteSource ? pieceAddIns : null;
        item.addInNotes = dedupe([...item.addInNotes, ...notes]);
      }
      if (pieceTouched) {
        item.addInCount = item.pieces.reduce((sum, piece) => sum + countAddIns(piece.addIns), 0);
        // `mode` cấp item của nhóm chỉ là con số hiển thị (engine tự ép «≥1 precise ⇒ cả nhóm»),
        // giữ nguyên: caption hỏng làm nhóm re-encode ra bản sao y hệt copy — chậm nhưng đúng,
        // và câu vì sao đã nằm trong notes ngay trên dòng của nó.
      }
      continue;
    }

    const described = item.addIns?.text;
    if (!described?.length) continue;

    touched = true;
    const { captions, notes } = await rasterise(described, heightFor(item.probe));
    if (captions.length > 0) staged = true;

    const addIns: ClipAddIns = { ...item.addIns, text: captions.length > 0 ? captions : undefined };
    const count = countAddIns(addIns);

    item.addIns = conGiDeNung(addIns) || addIns.muteSource ? addIns : null;
    item.addInCount = count;
    item.addInNotes = dedupe([...item.addInNotes, ...notes]);

    const segment = segmentById.get(item.segmentId);
    /* `conGiDeNung` thay chuỗi điều kiện tay — chỗ dễ quên nhất của mỗi hiệu ứng mới:
       lượt rasterise TÍNH LẠI `mode` từ số add-in nung được. Một clip vừa có caption vừa bật khử
       ồn, mà caption vẽ hỏng, sẽ ra `count === 0` và rơi về `copy` — trong khi `buildCutArgs` vẫn
       thấy `khuOn` và vẫn ép `precise`. File ra thì đúng; con số «N mảnh sẽ nén lại» thì nói dối,
       đúng chiều làm người dựng tưởng lô nhanh hơn thực tế. Một hàm, sáu chỗ gọi, không ai quên. */
    item.mode = epKho || conGiDeNung(addIns) ? 'precise' : (segment?.cutMode ?? globalMode);
    item.reencodeReason =
      item.mode === 'precise' ? reencodeReason(count, segment, epKho) : undefined;
  }

  // No caption anywhere in the batch means the totals would only be recomputed to themselves.
  if (!touched) return staged;

  plan.copyCount = plan.items.filter((item) => item.mode === 'copy').length;
  plan.reencodeCount = plan.items.filter((item) => item.mode === 'precise').length;
  plan.addInClipCount = plan.items.filter((item) => item.addInCount > 0).length;
  // HỢP NHẤT chứ không tính lại từ items: plan.addInNotes còn mang các câu toàn-lô («không đè
  // lên clip xuất nào», «mồ côi») do buildExportPlan viết — tính lại từ items là nuốt mất chúng.
  plan.addInNotes = dedupe([...plan.addInNotes, ...plan.items.flatMap((item) => item.addInNotes)]);

  return staged;
}

/**
 * Chép mọi `.cube` mà lô cần sang sân tạm và trỏ plan vào các file ĐÃ DỌN.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NỬA THỨ HAI CỦA `resolveClipAddIns`, ĐÚNG NHƯ `rasterisePlanCaptions` LÀ NỬA THỨ HAI CỦA NÓ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Dựng plan là việc ĐỒNG BỘ; chép một file 885 KB thì không. Nên `resolveClipAddIns` chỉ nói
 * «clip này ăn màu nào, mạnh bao nhiêu», còn hàm này điền `cubePath` — thứ duy nhất
 * `planAddIns` chấp nhận trước khi nó chịu dựng một mắt lọc `lut3d`.
 *
 * SỬA PLAN TẠI CHỖ, TRƯỚC KHI AI NHÌN THẤY NÓ, và cả hai hệ quả đều là cố ý:
 *   · một LUT không dọn được (kho thiếu file, bản cài hỏng) hiện thành MỘT CÂU trên hàng của
 *     clip, không phải một clip lặng lẽ ra đúng màu gốc mà không ai để ý cho tới lúc giao băng;
 *   · clip mất lý do nung của mình QUAY VỀ `-c copy`. Chuyện này quan trọng hơn vẻ ngoài của nó:
 *     một clip chỉ-có-LUT bị ép `precise` rồi dọn sân hỏng sẽ ngồi nén lại vài phút để sinh ra
 *     đúng những byte mà đường copy cho không.
 *
 * ĐI QUA CẢ `item.pieces`, không chỉ `item.addIns`: clip trong một nhóm GỘP mang add-in ở cấp
 * MẢNH. Quét sót chỗ này thì add-in trên clip đã gộp được mô tả, được ép precise, rồi bị lột khỏi
 * filtergraph vì không bao giờ có đường đã dọn — re-encode đủ tiền mà màu không vào file. Cùng
 * cái bẫy, cùng cách vá với caption.
 *
 * `donSan` là khe tiêm để gate đo được đường đi mà không cần Tauri; mặc định là bản thật.
 * Trả về `true` khi có ít nhất một file đã được chép — người gọi dùng nó để biết có phải dọn.
 */
export async function stagePlanLuts(
  plan: ExportPlan,
  segmentById: Map<string, VideoSegment>,
  cheDoLo: CheDoLo,
  donSan: (id: string) => Promise<string> = donSanLut,
): Promise<boolean> {
  const { globalMode, epKho } = doCheDoLo(cheDoLo);
  let staged = false;
  let touched = false;

  /** Một `.cube` chỉ được hỏi MỘT LẦN cho cả lô, kể cả khi 17 clip cùng ăn một màu. */
  const daHoi = new Map<string, string | null>();
  const duongCua = async (id: string): Promise<string | null> => {
    if (daHoi.has(id)) return daHoi.get(id) ?? null;
    try {
      const duong = await donSan(id);
      daHoi.set(id, duong);
      staged = true;
      return duong;
    } catch {
      daHoi.set(id, null);
      return null;
    }
  };

  const cauLoi = (id: string) =>
    `Colour LUT "${id}" could not be prepared, so this clip keeps its original colour.`;

  /**
   * LUT CỦA LỚP HIỆU CHỈNH cũng phải đi qua ĐÚNG lượt dọn sân này — quên là
   * `cubePath` vắng, `lutDungDuoc` im lặng bỏ qua, và lớp ra file KHÔNG có màu mà cũng KHÔNG có
   * một câu nào nói vì sao. Trả về `null` khi không có gì để đổi, để nhánh gọi giữ nguyên object
   * cũ (argv của clip không mang lớp không đổi một byte).
   */
  const donSanLop = async (addIns: ClipAddIns | null | undefined): Promise<{ addIns: ClipAddIns; loi: string[] } | null> => {
    if (!addIns) return null;
    const loiVideo: string[] = [];
    let daDungVideo = false;
    const videos: NonNullable<ClipAddIns['videos']> = [];
    for (const video of addIns.videos ?? []) {
      if (!video.lut || video.lut.cubePath) { videos.push(video); continue; }
      daDungVideo = true;
      touched = true;
      const cubePath = await duongCua(video.lut.id);
      if (cubePath) { videos.push({ ...video, lut: { ...video.lut, cubePath } }); continue; }
      loiVideo.push(cauLoi(video.lut.id));
      videos.push({ ...video, lut: undefined });
    }
    if (daDungVideo) addIns = { ...addIns, videos };
    const ds = addIns.dieuChinh;
    if (!ds?.length || !ds.some((lop) => lop.lut && !lop.lut.cubePath)) {
      return daDungVideo ? { addIns, loi: loiVideo } : null;
    }
    touched = true;
    const loi: string[] = [...loiVideo];
    const moi: DieuChinhAddIn[] = [];
    for (const lop of ds) {
      if (!lop.lut || lop.lut.cubePath) {
        moi.push(lop);
        continue;
      }
      const duong = await duongCua(lop.lut.id);
      if (duong) {
        moi.push({ ...lop, lut: { ...lop.lut, cubePath: duong } });
        continue;
      }
      loi.push(cauLoi(lop.lut.id));
      /* Dọn sân hỏng thì lớp MẤT LUT chứ không mất cả lớp: chín núm màu VÀ ba núm da của nó vẫn
         dựng được, và bỏ luôn cả lớp là im lặng vứt một thứ người dựng đã đặt. Lớp chỉ có LUT thì
         rơi hẳn — nó không còn gì để nung. Hỏi CẢ `lop.minDa`: chỉ hỏi `lop.mau` thì lớp «Mịn da +
         LUT» mà LUT hỏng bị bỏ cả lớp, file ra không mịn chút nào, và câu báo chỉ nói về LUT. Cùng
         phép «còn gì để nung» với `stagePlanTrangDa.quaSan` ngay dưới. */
      if (lop.mau || lop.minDa || lop.hieuUng?.length) moi.push({ ...lop, lut: undefined });
    }
    return { addIns: { ...(addIns as ClipAddIns), ...(moi.length > 0 ? { dieuChinh: moi } : { dieuChinh: undefined }) }, loi };
  };

  for (const item of plan.items) {
    if (item.pieces?.length) {
      let pieceTouched = false;
      for (const piece of item.pieces) {
        const lut = piece.addIns?.lut;
        if (!lut) continue;
        touched = true;
        pieceTouched = true;
        const duong = await duongCua(lut.id);
        if (duong) {
          piece.addIns = { ...piece.addIns, lut: { ...lut, cubePath: duong } };
        } else {
          const conLai: ClipAddIns = { ...piece.addIns, lut: undefined };
          piece.addIns = conGiDeNung(conLai) || conLai.muteSource ? conLai : null;
          item.addInNotes = dedupe([...item.addInNotes, cauLoi(lut.id)]);
        }
      }
      for (const piece of item.pieces) {
        const donLop = await donSanLop(piece.addIns);
        if (!donLop) continue;
        pieceTouched = true;
        piece.addIns = conGiDeNung(donLop.addIns) || donLop.addIns.muteSource ? donLop.addIns : null;
        if (donLop.loi.length > 0) item.addInNotes = dedupe([...item.addInNotes, ...donLop.loi]);
      }
      // `mode` cấp item của nhóm chỉ là con số hiển thị (engine tự ép «≥1 precise ⇒ cả nhóm»),
      // giữ nguyên — cùng lẽ với lượt rasterise caption ở trên.
      if (pieceTouched) {
        item.addInCount = item.pieces.reduce((sum, piece) => sum + countAddIns(piece.addIns), 0);
      }
      continue;
    }

    const donLop = await donSanLop(item.addIns);
    if (donLop) {
      item.addIns = conGiDeNung(donLop.addIns) || donLop.addIns.muteSource ? donLop.addIns : null;
      item.addInCount = countAddIns(item.addIns);
      if (donLop.loi.length > 0) item.addInNotes = dedupe([...item.addInNotes, ...donLop.loi]);
    }

    const lut = item.addIns?.lut;
    if (!lut) continue;
    touched = true;

    const duong = await duongCua(lut.id);
    if (duong) {
      item.addIns = { ...item.addIns, lut: { ...lut, cubePath: duong } };
      continue;
    }

    const addIns: ClipAddIns = { ...item.addIns, lut: undefined };
    const count = countAddIns(addIns);
    item.addIns = conGiDeNung(addIns) || addIns.muteSource ? addIns : null;
    item.addInCount = count;
    item.addInNotes = dedupe([...item.addInNotes, cauLoi(lut.id)]);

    const segment = segmentById.get(item.segmentId);
    item.mode = epKho || conGiDeNung(addIns) ? 'precise' : (segment?.cutMode ?? globalMode);
    /* `reencodeReason` đọc `segment.lutId` — mà clip vẫn còn `lutId`, chỉ là file không dọn được.
       Nên câu «vì LUT» ở đây sẽ SAI. Truyền `undefined` để nó rơi về lý do toàn lô, và lý do
       thật thì đã nằm trong `addInNotes` ngay trên, bằng một câu đọc được. */
    item.reencodeReason =
      item.mode === 'precise' ? reencodeReason(count, count > 0 ? segment : undefined, epKho) : undefined;
  }

  if (!touched) return staged;

  plan.copyCount = plan.items.filter((item) => item.mode === 'copy').length;
  plan.reencodeCount = plan.items.filter((item) => item.mode === 'precise').length;
  plan.addInClipCount = plan.items.filter((item) => item.addInCount > 0).length;
  plan.addInNotes = dedupe([...plan.addInNotes, ...plan.items.flatMap((item) => item.addInNotes)]);

  return staged;
}

/**
 * VẼ TẤM CHE CỦA MẶT NẠ TỰ DO (HM-FC-24) và trỏ `matNa.pngPath` của mọi clip/mảnh mang hình `tuDo` vào
 * đó — nửa thứ hai của `resolveClipAddIns` cho mặt nạ, đúng như `stagePlanLuts` cho LUT. Bốn hình cũ
 * là biểu thức `geq`, không chạm đĩa, không đi qua đây.
 *
 * Vẽ ở khổ nguồn CỦA CHÍNH clip (`item.probe` / `piece.probe` trước probe của lô). Vẽ hay ghi hỏng ⇒
 * clip MẤT mặt nạ, một câu trên hàng của nó, và `mode` tính lại bằng `conGiDeNung` (cùng luật năm lượt
 * dọn sân kia) — không để cả lô đỏ vì một mặt nạ.
 *
 * `ghi` là khe tiêm để gate đo đường đi mà không cần Tauri/canvas; mặc định là bản thật.
 * Trả `true` khi có ít nhất một PNG đã hạ — người gọi dọn sân caption cuối lô.
 */
export async function stagePlanMatNaTuDo(
  plan: ExportPlan,
  segmentById: Map<string, VideoSegment>,
  cheDoLo: CheDoLo,
  probeChung?: ProbeResult | null,
  ghi: (m: MatNa, probe: ProbeResult | null | undefined) => Promise<string> = donSanMatNaTuDo,
  ghiLop: (m: MatNa, probe: ProbeResult | null | undefined) => Promise<string> = ghi === donSanMatNaTuDo ? donSanMatNaLopTuDo : ghi,
): Promise<boolean> {
  const { globalMode, epKho } = doCheDoLo(cheDoLo);
  let staged = false;
  let touched = false;
  // Dịch NGAY khi viết — câu mang tên clip và lý do, cùng khuôn câu caption hỏng của `rasteriseCaptions`.
  const cauLoi = (tag: string, e: unknown) =>
    translate(getLang(), 'The freeform mask of "{tag}" could not be drawn ({reason}), so this clip is cut without it.', {
      tag,
      reason: e instanceof Error ? e.message : String(e),
    });
  /** Dọn sân mặt nạ tự do cho các lớp điều chỉnh / ảnh / B-roll trong một bộ add-in. */
  const donLop = async <T extends { matNa?: { hinh?: string; pngPath?: string } }>(
    ds: readonly T[] | undefined,
    probe: ProbeResult | null | undefined,
    tag: string,
    lois: string[],
  ): Promise<{ ds: T[] | undefined; doi: boolean }> => {
    if (!ds?.length) return { ds: ds as T[] | undefined, doi: false };
    let doi = false;
    const ra: T[] = [];
    for (const item of ds) {
      const m = matNaCuaClip(item.matNa as MatNa | undefined);
      if (m?.hinh !== 'tuDo' || item.matNa?.pngPath) {
        ra.push(item);
        continue;
      }
      doi = true;
      touched = true;
      try {
        const duong = await ghiLop(m, probe ?? probeChung);
        staged = true;
        ra.push({ ...item, matNa: { ...m, pngPath: duong } });
      } catch (e) {
        lois.push(cauLoi(tag, e));
        ra.push({ ...item, matNa: undefined });
      }
    }
    return { ds: doi ? ra : (ds as T[]), doi };
  };
  /** Một bộ add-in: điền PNG, hay gỡ mặt nạ khi hỏng. `null` = không có gì để làm. */
  const don = async (a: ClipAddIns | null | undefined, probe: ProbeResult | null | undefined, tag: string) => {
    if (!a) return null;
    const lois: string[] = [];
    let next: ClipAddIns = a;
    let doi = false;
    const m = matNaCuaClip(a.matNa);
    if (m?.hinh === 'tuDo' && !a.matNa?.pngPath) {
      doi = true;
      touched = true;
      try {
        const duong = await ghi(m, probe ?? probeChung);
        staged = true;
        next = { ...next, matNa: { ...m, pngPath: duong } };
      } catch (e) {
        lois.push(cauLoi(tag, e));
        next = { ...next, matNa: undefined };
      }
    }
    const dc = await donLop(next.dieuChinh, probe, tag, lois);
    if (dc.doi) { doi = true; next = { ...next, dieuChinh: dc.ds }; }
    const imgs = await donLop(next.images, probe, tag, lois);
    if (imgs.doi) { doi = true; next = { ...next, images: imgs.ds }; }
    const vids = await donLop(next.videos, probe, tag, lois);
    if (vids.doi) { doi = true; next = { ...next, videos: vids.ds }; }
    if (!doi) return null;
    return { addIns: next, loi: lois[0] ?? null };
  };

  for (const item of plan.items) {
    if (item.pieces?.length) {
      let pieceTouched = false;
      for (const piece of item.pieces) {
        const ra = await don(piece.addIns, piece.probe ?? item.probe, item.tag);
        if (!ra) continue;
        pieceTouched = true;
        piece.addIns = conGiDeNung(ra.addIns) || ra.addIns.muteSource ? ra.addIns : null;
        if (ra.loi) item.addInNotes = dedupe([...item.addInNotes, ra.loi]);
      }
      if (pieceTouched) item.addInCount = item.pieces.reduce((sum, piece) => sum + countAddIns(piece.addIns), 0);
      continue;
    }
    const ra = await don(item.addIns, item.probe, item.tag);
    if (!ra) continue;
    const count = countAddIns(ra.addIns);
    item.addIns = conGiDeNung(ra.addIns) || ra.addIns.muteSource ? ra.addIns : null;
    item.addInCount = count;
    if (!ra.loi) continue;
    item.addInNotes = dedupe([...item.addInNotes, ra.loi]);
    const segment = segmentById.get(item.segmentId);
    item.mode = epKho || conGiDeNung(ra.addIns) ? 'precise' : (segment?.cutMode ?? globalMode);
    // `segment` vẫn mang mặt nạ — câu «vì mặt nạ» sẽ sai; lý do thật đã nằm trong `addInNotes`.
    item.reencodeReason =
      item.mode === 'precise' ? reencodeReason(count, count > 0 ? segment : undefined, epKho) : undefined;
  }

  if (!touched) return staged;
  plan.copyCount = plan.items.filter((item) => item.mode === 'copy').length;
  plan.reencodeCount = plan.items.filter((item) => item.mode === 'precise').length;
  plan.addInClipCount = plan.items.filter((item) => item.addInCount > 0).length;
  plan.addInNotes = dedupe([...plan.addInNotes, ...plan.items.flatMap((item) => item.addInNotes)]);
  return staged;
}

/**
 * Ghi bảng «trắng da» xuống sân tạm (một lần mỗi phiên) và trỏ `minDa.cubePath` của mọi clip có
 * núm trắng vào đó — nửa thứ hai của `resolveClipAddIns` cho nhóm Da, đúng
 * như `stagePlanLuts` là nửa thứ hai cho LUT màu.
 *
 * KHÁC `stagePlanLuts` ở đường lùi, và khác có chủ ý: LUT không dọn được thì clip MẤT LUT; bảng
 * trắng không ghi được thì clip chỉ mất NÚM TRẮNG — hai núm mịn/đều không đọc file nào nên vẫn
 * nung như thường. Chỉ khi cả cụm da còn lại rỗng và không còn gì khác để nung, clip mới quay về
 * `-c copy` (cùng phép `conGiDeNung`).
 *
 * `ghi` là khe tiêm để gate đo được đường đi mà không cần Tauri; mặc định là bản thật.
 */
export async function stagePlanTrangDa(
  plan: ExportPlan,
  segmentById: Map<string, VideoSegment>,
  cheDoLo: CheDoLo,
  ghi: () => Promise<string> = donSanTrangDa,
): Promise<boolean> {
  const { globalMode, epKho } = doCheDoLo(cheDoLo);
  let staged = false;
  /** Hỏi MỘT lần cho cả lô: cùng một bảng cho mọi clip. `null` = không ghi được. */
  let duongChung: string | null | undefined;
  const duongCua = async (): Promise<string | null> => {
    if (duongChung !== undefined) return duongChung;
    try {
      duongChung = await ghi();
      staged = true;
    } catch {
      duongChung = null;
    }
    return duongChung;
  };
  const cauLoi = 'The skin-whitening table could not be prepared, so this clip keeps its original skin tone (smoothing still applies).';

  /** Bỏ núm trắng khỏi cụm da; `undefined` khi cụm không còn núm nào. */
  const boTrang = (minDa: MinDaAddIn): MinDaAddIn | undefined => {
    const { trang: _trang, cubePath: _cube, ...conLai } = minDa;
    return Object.values(conLai).some((v) => typeof v === 'number' && v > 0) ? conLai : undefined;
  };

  /**
   * Một bộ add-in qua lượt dọn sân: núm trắng của CLIP và núm trắng của từng LỚP HIỆU CHỈNH (lớp cũng
   * có ba núm da) cùng trỏ vào MỘT bảng. `hong` = có núm trắng mà bảng không ghi
   * được: núm ấy bị bỏ, hai núm kia ở lại. Lớp nào sau khi bỏ trắng không còn gì để nhuộm thì rơi
   * khỏi danh sách — để nó lại là một lớp rỗng ép clip nén lại mà chẳng áp gì.
   */
  const coTrang = (da: MinDaAddIn | null | undefined): da is MinDaAddIn => !!da && !!(da.trang && da.trang > 0);
  const quaSan = async (addIns: ClipAddIns): Promise<{ ra: ClipAddIns; cham: boolean; hong: boolean }> => {
    let ra = addIns;
    let cham = false;
    let hong = false;
    if (coTrang(addIns.minDa)) {
      cham = true;
      const duong = await duongCua();
      if (duong) ra = { ...ra, minDa: { ...addIns.minDa, cubePath: duong } };
      else {
        ra = { ...ra, minDa: boTrang(addIns.minDa) };
        hong = true;
      }
    }
    if (addIns.dieuChinh?.some((lop) => coTrang(lop.minDa))) {
      cham = true;
      const duong = await duongCua();
      const lopMoi: DieuChinhAddIn[] = [];
      for (const lop of addIns.dieuChinh) {
        if (!coTrang(lop.minDa)) {
          lopMoi.push(lop);
          continue;
        }
        if (duong) {
          lopMoi.push({ ...lop, minDa: { ...lop.minDa, cubePath: duong } });
          continue;
        }
        hong = true;
        const { minDa: _bo, ...khongDa } = lop;
        const conDa = boTrang(lop.minDa);
        if (conDa || khongDa.mau || khongDa.lut || khongDa.hieuUng?.length) lopMoi.push(conDa ? { ...khongDa, minDa: conDa } : khongDa);
      }
      ra = { ...ra, dieuChinh: lopMoi.length > 0 ? lopMoi : undefined };
    }
    return { ra, cham, hong };
  };

  for (const item of plan.items) {
    if (item.pieces?.length) {
      let pieceTouched = false;
      for (const piece of item.pieces) {
        if (!piece.addIns) continue;
        const { ra, cham, hong } = await quaSan(piece.addIns);
        if (!cham) continue;
        pieceTouched = true;
        if (!hong) {
          piece.addIns = ra;
        } else {
          piece.addIns = conGiDeNung(ra) || ra.muteSource ? ra : null;
          item.addInNotes = dedupe([...item.addInNotes, cauLoi]);
        }
      }
      if (pieceTouched) {
        item.addInCount = item.pieces.reduce((sum, piece) => sum + countAddIns(piece.addIns), 0);
      }
      continue;
    }

    if (!item.addIns) continue;
    const { ra, cham, hong } = await quaSan(item.addIns);
    if (!cham) continue;
    if (!hong) {
      item.addIns = ra;
      continue;
    }

    item.addIns = conGiDeNung(ra) || ra.muteSource ? ra : null;
    item.addInCount = countAddIns(ra);
    item.addInNotes = dedupe([...item.addInNotes, cauLoi]);
    const segment = segmentById.get(item.segmentId);
    item.mode = epKho || conGiDeNung(ra) ? 'precise' : (segment?.cutMode ?? globalMode);
  }

  return staged;
}

/**
 * TIẾNG CỦA B-ROLL (HM-FC-27) — HỎI FFPROBE TRƯỚC KHI `[N:a]` ĐƯỢC PHÉP VÀO ARGV.
 *
 * Nửa thứ hai của nhánh B-roll trong `resolveClipAddIns`, cùng nếp `stagePlanLuts`: hàm đồng bộ kia chỉ nói
 * «lớp này muốn trộn tiếng, mức bao nhiêu» (`VideoAddIn.tieng`); câu «file có luồng tiếng không» chỉ trả
 * lời được bằng một lượt hỏi đĩa, và nó phải xong TRƯỚC `onPlan` lẫn trước `duToanNhomGop` (nhóm gộp đếm tiếng
 * B-roll là tiếng của mảnh — hỏi sau là hai nơi phân loại khổ mẫu khác nhau). Có tiếng ⇒ ghi `coTieng: true`;
 * không có / hỏi không được ⇒ để nguyên (câm như hôm qua) và nói một câu trên hàng của clip. Mỗi file hỏi MỘT
 * lần cho cả lô. Không đổi chế độ cắt: B-roll đã ép nén lại từ trước, tiếng không mở cửa nào mới.
 *
 * `coTiengFile` là khe tiêm cho gate; mặc định là ffprobe của bản cài (bản web không có ⇒ `null` ⇒ câm).
 */
export async function stagePlanTiengBroll(
  plan: ExportPlan,
  coTiengFile: (path: string) => Promise<boolean | null> = coTiengFileThat,
): Promise<boolean> {
  const daHoi = new Map<string, boolean>();
  const hoi = async (path: string): Promise<boolean> => {
    const san = daHoi.get(path);
    if (san !== undefined) return san;
    let co = false;
    try {
      co = (await coTiengFile(path)) === true;
    } catch {
      co = false;
    }
    daHoi.set(path, co);
    return co;
  };
  const cauCam = (path: string) =>
    translate(getLang(), 'B-roll "{name}" has no sound track, so its sound is not mixed in.', {
      name: path.split(/[\\/]/).pop() ?? path,
    });

  let touched = false;
  const gan = async (addIns: ClipAddIns | null | undefined, notes: string[]): Promise<ClipAddIns | null | undefined> => {
    const videos = addIns?.videos;
    if (!addIns || !videos?.some((v) => (v.tieng ?? 0) > 0 && v.coTieng === undefined)) return addIns;
    const moi: VideoAddIn[] = [];
    for (const v of videos) {
      if (!((v.tieng ?? 0) > 0) || v.coTieng !== undefined) {
        moi.push(v);
        continue;
      }
      touched = true;
      if (await hoi(v.path)) moi.push({ ...v, coTieng: true });
      else {
        notes.push(cauCam(v.path));
        // `false` = ĐÃ hỏi, câm: dự báo tiếng vòm (`lyDoHaVomXuLy`) thôi tính lớp này là có trộn (F2).
        moi.push({ ...v, coTieng: false });
      }
    }
    return { ...addIns, videos: moi };
  };

  for (const item of plan.items) {
    const notes: string[] = [];
    if (item.pieces?.length) {
      for (const piece of item.pieces) piece.addIns = (await gan(piece.addIns, notes)) ?? piece.addIns;
    } else {
      item.addIns = (await gan(item.addIns, notes)) ?? item.addIns;
    }
    if (notes.length) item.addInNotes = dedupe([...item.addInNotes, ...notes]);
  }
  if (touched) plan.addInNotes = dedupe([...plan.addInNotes, ...plan.items.flatMap((item) => item.addInNotes)]);
  return touched;
}

/** Phép hỏi thật: ffprobe của bản cài. Bản web không có ffprobe ⇒ `null` (câm, không bao giờ vỡ lô). */
async function coTiengFileThat(path: string): Promise<boolean | null> {
  if (!isDesktop) return null;
  const probe = await engine.probe({ path, name: path, sizeBytes: 0 });
  return probe ? !!probe.audio : null;
}

/**
 * Đặt chỗ `.trf` cho mọi clip bật chống rung và trỏ plan vào các đường ấy.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NỬA THỨ HAI CỦA `resolveClipAddIns`, ĐÚNG NHƯ `stagePlanLuts` LÀ NỬA THỨ HAI CỦA NÓ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Dựng plan là việc ĐỒNG BỘ; xin sân tạm thì không. Nên `resolveClipAddIns` chỉ nói «clip này
 * bật nấc nào», còn hàm này điền `trfPath` — thứ duy nhất `planAddIns` chấp nhận trước khi nó
 * chịu dựng một mắt lọc `vidstabtransform`, và cũng là thứ `buildDoRungArgs` cần để biết ghi
 * kết quả lượt ĐO vào đâu.
 *
 * MỖI CLIP MỘT ĐƯỜNG RIÊNG — khoá là `segmentId`. Hai clip dùng chung một `.trf` là clip thứ hai
 * bị nắn theo chuyển động của clip thứ nhất: hình trôi sai hướng, không gate nào đỏ, chỉ lộ ra
 * trên băng đã giao.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NHÓM GỘP CHƯA CÓ CHỐNG RUNG — VÀ NÓ NÓI RA CÂU ẤY, KHÔNG IM LẶNG BỎ QUA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mảnh của một nhóm gộp không đi qua `buildCutArgs`: chúng do `duToanNhomGop` (engine/nhomGop.ts)
 * dựng argv, và lượt ĐO — lượt ffmpeg thứ nhất — chưa có chỗ đứng trong ba thì của nhóm (cắt
 * mảnh → nối → trộn nhạc). Nên hàm này GỠ chống rung khỏi mọi mảnh và viết MỘT CÂU lên hàng của
 * nhóm.
 *
 * Viết câu ấy ra là bắt buộc, không phải lịch sự: bỏ qua im lặng ở đây là đúng cái bẫy mà cửa
 * `planAddIns` được nới để chữa — công tắc sáng lên, file ra y hệt, không một dòng nào nói gì.
 * Trên nhóm gộp bẫy còn kín hơn, vì reel highlight là thứ được xem cuối cùng.
 *
 * `datCho` là khe tiêm để gate đo được đường đi mà không cần Tauri; mặc định là bản thật.
 * Trả về `true` khi có ít nhất một đường đã được đặt — người gọi dùng nó để biết có phải dọn.
 */
export async function stagePlanChongRung(
  plan: ExportPlan,
  segmentById: Map<string, VideoSegment>,
  cheDoLo: CheDoLo,
  datCho: (khoa: string) => Promise<string> = donSanChongRung,
): Promise<boolean> {
  const { globalMode, epKho } = doCheDoLo(cheDoLo);
  let staged = false;
  let touched = false;

  const cauLoi = (tag: string) =>
    `Stabilisation for "${tag}" could not be prepared, so this clip is cut without it.`;
  /* Câu cho nhóm gộp — xem khối «NHÓM GỘP CHƯA CÓ CHỐNG RUNG» ở đầu hàm. Nó nói cả ĐƯỜNG LÙI
     (tách clip ra khỏi nhóm) chứ không chỉ nói «không làm được»: một câu chỉ báo hỏng để người
     đọc tự đoán cách đi tiếp là nửa câu. */
  const cauChuaLamNhomGop =
    'Stabilisation does not run inside a merged group yet, so these pieces are cut without it. ' +
    'Take the clip out of the group to stabilise it.';

  for (const item of plan.items) {
    if (item.pieces?.length) {
      let pieceTouched = false;
      for (const piece of item.pieces) {
        if (!piece.addIns?.chongRung) continue;
        touched = true;
        pieceTouched = true;
        const conLai: ClipAddIns = { ...piece.addIns, chongRung: undefined };
        piece.addIns = conGiDeNung(conLai) || conLai.muteSource ? conLai : null;
      }
      if (pieceTouched) {
        item.addInNotes = dedupe([...item.addInNotes, cauChuaLamNhomGop]);
        // `mode` cấp item của nhóm chỉ là con số hiển thị (engine tự ép «≥1 precise ⇒ cả nhóm»),
        // giữ nguyên — cùng lẽ với `stagePlanLuts` ngay trên.
        item.addInCount = item.pieces.reduce((sum, piece) => sum + countAddIns(piece.addIns), 0);
      }
      continue;
    }

    const cr = item.addIns?.chongRung;
    if (!cr) continue;
    touched = true;

    try {
      const duong = await datCho(item.segmentId);
      item.addIns = { ...item.addIns, chongRung: { ...cr, trfPath: duong } };
      staged = true;
      continue;
    } catch {
      /* Rơi xuống dưới: clip mất lý do nung của mình và phải được trả về đúng chế độ của nó. */
    }

    const addIns: ClipAddIns = { ...item.addIns, chongRung: undefined };
    const count = countAddIns(addIns);
    item.addIns = conGiDeNung(addIns) || addIns.muteSource ? addIns : null;
    item.addInCount = count;
    item.addInNotes = dedupe([...item.addInNotes, cauLoi(item.tag)]);

    const segment = segmentById.get(item.segmentId);
    item.mode = epKho || conGiDeNung(addIns) ? 'precise' : (segment?.cutMode ?? globalMode);
    /* `reencodeReason` đọc `segment.chongRung` — mà clip vẫn còn nấc, chỉ là không đặt được chỗ.
       Nên câu «vì chống rung» ở đây sẽ SAI. Truyền `undefined` để nó rơi về lý do toàn lô; lý do
       thật đã nằm trong `addInNotes` ngay trên, bằng một câu đọc được. Cùng nước đi, cùng lý do
       như `stagePlanLuts`. */
    item.reencodeReason =
      item.mode === 'precise' ? reencodeReason(count, count > 0 ? segment : undefined, epKho) : undefined;
  }

  if (!touched) return staged;

  plan.copyCount = plan.items.filter((item) => item.mode === 'copy').length;
  plan.reencodeCount = plan.items.filter((item) => item.mode === 'precise').length;
  plan.addInClipCount = plan.items.filter((item) => item.addInCount > 0).length;
  plan.addInNotes = dedupe([...plan.addInNotes, ...plan.items.flatMap((item) => item.addInNotes)]);

  return staged;
}

/**
 * GHI `.ass` CHO MỌI CLIP CÓ PHỤ ĐỀ, RỒI TRỎ PLAN VÀO CÁC FILE ẤY.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NỬA THỨ HAI CỦA `resolveClipAddIns` — người thứ BA làm đúng việc ấy trong file này
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `rasterisePlanCaptions` vẽ PNG, `stagePlanLuts` chép `.cube`, `stagePlanChongRung` đặt chỗ
 * `.trf`. Hàm này SINH nội dung `.ass` rồi hạ xuống đĩa — thứ duy nhất `planAddIns` chấp nhận
 * trước khi nó chịu dựng một mắt lọc `ass=`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KÍCH THƯỚC KHUNG PHẢI ĐI CÙNG NỘI DUNG — ĐÂY LÀ CHỖ DUY NHẤT BIẾT CẢ HAI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `sinhAss` khai `PlayResX` theo TỈ LỆ khung thật (`PlayResY` luôn 720 — xem `ASS_PLAY_RES_Y`).
 * Cùng một băng phụ đề đốt lên 1920×1080 và lên 1080×1920 là HAI file `.ass` khác nhau, và đó
 * chính là cái bẫy mà gate `check:cut:phude:nung` khối A sinh ra để canh. Nên khoá sổ dọn sân
 * mang CẢ tỉ lệ khung, không chỉ nội dung: hai clip cùng lời thoại nhưng khác tỉ lệ phải nhận
 * hai file, còn hai clip cùng lời thoại cùng tỉ lệ thì dùng chung một file.
 *
 * Probe của TỪNG clip đi trước probe của lô (một lô có thể có nhiều nguồn, và nguồn phụ
 * mang probe riêng trên item). Không probe nào ⇒ `sinhAss` rơi về 16:9, đúng như nó tự khai.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NHÓM GỘP CHƯA CÓ PHỤ ĐỀ — VÀ NÓ NÓI RA CÂU ẤY, KHÔNG IM LẶNG BỎ QUA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng câu chuyện và cùng cách xử như `stagePlanChongRung`: mảnh của một nhóm gộp không đi qua
 * `buildCutArgs` — `duToanNhomGop` (engine/nhomGop.ts) dựng argv riêng và chưa biết mắt `ass=`.
 * Nên hàm này GỠ phụ đề khỏi mọi mảnh và viết MỘT CÂU lên hàng của nhóm, kèm ĐƯỜNG LÙI. Bỏ qua
 * im lặng ở đây là đúng cái bẫy mà cửa `planAddIns` được nới để chữa: bảng phụ đề đầy chữ, nút
 * render xanh, file ra không một dòng nào.
 *
 * `ghi` là khe tiêm để gate đo được đường đi mà không cần Tauri; mặc định là bản thật.
 * Trả về `true` khi có ít nhất một file đã được ghi — người gọi dùng nó để biết có phải quên sổ.
 */
/** Tốc độ hiệu dụng của một bộ add-in (1 khi vắng) — dời `.ass` theo đồng hồ nguồn (HM-FC-07). */
function kepTocDoCuaAddIns(addIns: ClipAddIns | null | undefined): number {
  return rateCuaClip({ tocDo: addIns?.tocDo ?? null });
}

export async function stagePlanPhuDe(
  plan: ExportPlan,
  segmentById: Map<string, VideoSegment>,
  cheDoLo: CheDoLo,
  probeChung?: ProbeResult | null,
  /** Kiểu phụ đề MẶC ĐỊNH của dự án (`cutSettings.phuDeKieu`) — gộp vào kiểu clip trước khi nung. */
  macDinhDuAn: KieuPhuDe | null = null,
  ghi: (khoa: string, noiDung: string) => Promise<string> = donSanPhuDe,
): Promise<boolean> {
  const { globalMode, epKho } = doCheDoLo(cheDoLo);
  let staged = false;
  let touched = false;

  const cauLoi = (tag: string) =>
    `The subtitle file for "${tag}" could not be written, so this clip is cut without subtitles.`;
  /* Câu cho nhóm gộp — nói cả đường lui, không chỉ nói «không làm được»: một câu chỉ báo hỏng để
     người đọc tự đoán cách đi tiếp là nửa câu. Cùng khuôn `stagePlanChongRung`. */
  const cauChuaLamNhomGop =
    'Subtitles are not burned in inside a merged group yet, so these pieces are cut without them. ' +
    'Take the clip out of the group to burn its subtitles.';

  for (const item of plan.items) {
    if (item.pieces?.length) {
      let pieceTouched = false;
      for (const piece of item.pieces) {
        if (!piece.addIns?.phuDe) continue;
        touched = true;
        pieceTouched = true;
        const conLai: ClipAddIns = { ...piece.addIns, phuDe: undefined };
        piece.addIns = conGiDeNung(conLai) || conLai.muteSource ? conLai : null;
      }
      if (pieceTouched) {
        item.addInNotes = dedupe([...item.addInNotes, cauChuaLamNhomGop]);
        // `mode` cấp item của nhóm chỉ là con số hiển thị (engine tự ép «≥1 precise ⇒ cả nhóm»),
        // giữ nguyên — cùng lẽ với `stagePlanLuts` và `stagePlanChongRung`.
        item.addInCount = item.pieces.reduce((sum, piece) => sum + countAddIns(piece.addIns), 0);
      }
      continue;
    }

    const pd = item.addIns?.phuDe;
    if (!pd) continue;
    touched = true;

    const segment = segmentById.get(item.segmentId);
    const bang = segment?.subtitles;
    const video = item.probe?.video ?? probeChung?.video;
    const khung = { rong: video?.width, cao: video?.height };

    if (bang?.cues.length) {
      try {
        /* Khoá = con dấu NỘI DUNG (ô 13) + tỉ lệ khung. Đổi một ký tự hay đổi cỡ chữ ⇒ khoá mới
           ⇒ file mới: đúng cái `digestPhuDe` sinh ra để bảo đảm, dùng lại ở đây thay vì băm lần
           thứ hai bằng một hàm thứ hai có thể lệch với nó. */
        /* GIỮ KHUNG ĐẦU (HM-FC-07): `ass=` đứng SAU `tpad` trong chuỗi hình, nên footage (và lời nói) bắt đầu
           muộn `dau × rate` giây đồng hồ nguồn — cue dời đúng chừng ấy, và khoá file mang số dời để hai clip
           cùng phụ đề khác phần giữ không dùng chung một `.ass`. Không giữ ⇒ khoá và nội dung y hệt. */
        /* ĐƯỜNG TỐC ĐỘ (HM-FC-08): clip có ramp retime hình ở ĐẦU chuỗi, nên `ass=` đọc giờ RA — cue (giờ nguồn) đi
           qua `giayRaTheoDuong` (cùng hàm lane/khung xem dùng — `thuocTuCue`), phần giữ đầu cộng bằng giây RA. Khoá
           file mang digest đường. Không ramp ⇒ nhánh cũ nguyên văn. */
        const duongTd = item.addIns?.tocDo?.duong;
        const lechAss = (chuanGiuKhung(item.addIns?.giuKhung)?.dau ?? 0) * (duongTd ? 1 : kepTocDoCuaAddIns(item.addIns));
        const S = segment ? doDaiDoanNguon(segment) : 0;
        const cuesRa = duongTd
          ? bang.cues.map((c) => ({ ...c, batDau: lechAss + giayRaTheoDuong(duongTd, S, c.batDau), ketThuc: lechAss + giayRaTheoDuong(duongTd, S, c.ketThuc) }))
          : lechAss > 0 ? bang.cues.map((c) => ({ ...c, batDau: c.batDau + lechAss, ketThuc: c.ketThuc + lechAss })) : bang.cues;
        const duong = await ghi(
          `${digestPhuDe(bang, macDinhDuAn)}@${khung.rong ?? 0}x${khung.cao ?? 0}${lechAss > 0 ? `+${lechAss.toFixed(3)}` : ''}${duongTd ? `~${digestTocDo(item.addIns?.tocDo)}` : ''}`,
          sinhAss(
            cuesRa,
            kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, bang.kieu),
            khung,
          ),
        );
        item.addIns = { ...item.addIns, phuDe: { ...pd, assPath: duong } };
        staged = true;
        continue;
      } catch {
        /* Rơi xuống dưới: clip mất lý do nung của mình và phải được trả về đúng chế độ của nó. */
      }
    }

    const addIns: ClipAddIns = { ...item.addIns, phuDe: undefined };
    const count = countAddIns(addIns);
    item.addIns = conGiDeNung(addIns) || addIns.muteSource ? addIns : null;
    item.addInCount = count;
    item.addInNotes = dedupe([...item.addInNotes, cauLoi(item.tag)]);

    item.mode = epKho || conGiDeNung(addIns) ? 'precise' : (segment?.cutMode ?? globalMode);
    /* `reencodeReason` đọc `segment.subtitles` — mà clip vẫn còn nguyên băng phụ đề, chỉ là không
       ghi được file. Nên câu «vì phụ đề» ở đây sẽ SAI. Truyền `undefined` để nó rơi về lý do toàn
       lô; lý do thật đã nằm trong `addInNotes` ngay trên, bằng một câu đọc được. Cùng nước đi,
       cùng lý do như `stagePlanChongRung`. */
    item.reencodeReason =
      item.mode === 'precise' ? reencodeReason(count, count > 0 ? segment : undefined, epKho) : undefined;
  }

  if (!touched) return staged;

  plan.copyCount = plan.items.filter((item) => item.mode === 'copy').length;
  plan.reencodeCount = plan.items.filter((item) => item.mode === 'precise').length;
  plan.addInClipCount = plan.items.filter((item) => item.addInCount > 0).length;
  plan.addInNotes = dedupe([...plan.addInNotes, ...plan.items.flatMap((item) => item.addInNotes)]);

  return staged;
}

/**
 * A stream copy remuxes without touching the bitstream, so `same` keeps whatever container the
 * master is in and the clip is guaranteed to mux. An explicit container is honoured, which is what
 * the `precise` path wants.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `nenLai` LÀ THAM SỐ BẮT BUỘC — VÀ ĐÂY LÀ CÁI BẪY NÓ CHỮA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Câu chú thích trên chỉ ĐÚNG cho `copy`. Cùng hàm này phục vụ cả đường `precise`, nơi codec ra
 * do `encodeArgs` chọn chứ KHÔNG do nguồn — nên «giống nguồn» ở đó là lấy đuôi của một hộp chứa
 * có thể không chở nổi thứ sắp ghi vào.
 *
 * ĐO (sidecar thật, CHÍNH argv của `buildCutArgs`, chỉ đổi đuôi file ra):
 *   · `.mts` `.m2ts` `.avi` `.wmv` mã thoát 0 — nên KHÔNG được hạ tất về mp4;
 *   · **`.mxf` mã thoát 234, file 0 byte** («Codec 'aac' … not supported by 'pcm_rechunk'»);
 *   · **`.webm` mã thoát 234, file 264 byte** («Only VP8 or VP9 or AV1 video …»);
 *   · **ProRes ra `.mp4` mã thoát 234, file 0 byte** («Could not find tag for codec prores»);
 *   · ĐỐI CHỨNG DƯƠNG: đúng argv ProRes ấy ra `.mov` ⇒ mã thoát 0, 1 789 547 byte.
 * Cả LÔ đỏ, và câu báo không ai đọc được. `native.ts` còn chủ động khuyên «Try PRORES» — một lời
 * khuyên chết chắc khi hộp chứa còn là «giống nguồn».
 *
 * Bảng codec↔container nằm ở `engine/ffmpegArgs` (`duoiRaKhiNenLai`), CẠNH `encodeArgs` — chỗ
 * duy nhất biết bộ nén nào sẽ thật sự ghi ra.
 */
function outputExtension(settings: RenderSettings, sourceName: string, nenLai: boolean): string {
  const mongMuon =
    settings.container !== 'same'
      ? `.${settings.container}`
      : (() => {
          const ext = sourceName.split('.').pop();
          return ext && /^[a-z0-9]{2,4}$/i.test(ext) ? `.${ext.toLowerCase()}` : '.mp4';
        })();
  if (!nenLai) return mongMuon;
  return duoiRaKhiNenLai(settings.encoder, mongMuon).duoi;
}

/** Câu nói ra vì sao đuôi file ra khác đuôi nguồn — màn hình không được đổi sau lưng người dùng. */
function cauDoiDuoi(mongMuon: string, thuc: string): string {
  return `Source is ${mongMuon}, but this clip is re-encoded and ${mongMuon} cannot carry the chosen codec, so it is written as ${thuc}.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Running the batch
// ─────────────────────────────────────────────────────────────────────────────

export interface BulkExportRequest {
  source: SourceRef;
  /** The whole segment list; `isRetained` decides what actually runs. */
  segments: VideoSegment[];
  settings: RenderSettings;
  probe?: ProbeResult | null;
  /**
   * Danh sách nguồn. Bỏ trống = batch một-nguồn như cũ. Có nó thì plan điền
   * inputPath/probe per-clip và `source`/`probe` ở trên chỉ còn là fallback của nguồn chính.
   */
  sources?: ExportSourceEntry[] | null;
  /** Name of the log this plan came from. Recorded in manifest.json. */
  csvName?: string;
  indexPrefix?: boolean;
  /**
   * Overlays and music to burn in. Must be the same library the UI planned with, or the batch cuts
   * something other than what the operator confirmed.
   */
  addIns?: AddInLibrary | null;
  /**
   * Ask ffprobe where each stream-copy clip will really start. Costs one scoped probe per clip and
   * is off by default; when on, the drift lands in manifest.json so the AI server knows a clip may
   * open up to a GOP early.
   */
  measureDrift?: boolean;
  /** Fires once, before the first cut, with the resolved filenames. */
  onPlan?: (plan: ExportPlan) => void;
  onProgress?: (update: ExportProgress) => void;
  onOverallProgress?: (percent: number, finished: number, total: number) => void;
  /** Aborting stops the queue and kills the clip currently being written. */
  signal?: AbortSignal;
  /** Khe tiêm mẫu mặt cho bản dọc bám mặt (HM-AI-22) — gate dùng; vắng = cầu engine thật. */
  layMauMat?: LayMauMat;
}

export interface BulkExportSummary {
  plan: ExportPlan;
  outcomes: CutOutcome[];
  /** Final state of every queued clip, in plan order. */
  progress: ExportProgress[];
  succeeded: number;
  failed: number;
  /** Clips that never started because the batch was cancelled. */
  notRun: number;
  cancelled: boolean;
  elapsedMs: number;
  outputDir: string;
  /**
   * What the batch actually achieved, measured rather than promised.
   *
   * A stream copy is already at the speed of the disk (197 MB/s, 63x realtime on this machine) and
   * nothing beats copying bytes — but nobody can tell a copy from a re-encode by looking at a progress
   * bar, and the difference can be seconds against half an hour. So the finished banner reports the
   * number: MB/s, and how many times faster than realtime the batch ran. A run that reports 0.6x is a
   * run that re-encoded, and that is visible without asking anyone.
   */
  bytesWritten: number;
  /** Megabytes per second across the whole batch, or null when nothing was written. */
  throughputMBps: number | null;
  /** Seconds of source cut per second of wall clock. ~60+ is a copy; ~1 or less is a re-encode. */
  speedX: number | null;
  /** How many clips were cut by copying bytes, and how many were re-encoded. */
  copiedCount: number;
  reencodedCount: number;
  /**
   * Set when the engine itself gave up part-way, rather than one clip failing.
   *
   * A throw inside the engine's worker loop rejects `Promise.all` and takes every remaining clip with
   * it. A batch that dies this way still wrote clips, and the operator has to be told which ones, get
   * their manifest and their log, and be able to re-run only the rest. Losing all of that to a single
   * rejected promise is what turns a recoverable render into a support call.
   */
  batchError?: string;
  /** The plain-text batch log. Written beside the clips on desktop; here so the caller can re-save it. */
  logText?: string;
  logFileName?: string;
  /** Where RENDER_LOG.txt landed, or why it could not be written. */
  logPath?: string;
  logError?: string;
  /**
   * Tờ duyệt + ảnh bìa (HM-FC-25) — ĐẾM TỪ file thật đã ghi. Vắng khi công tắc tắt, để băng-rôn
   * của lô không bật nói đúng từng chữ như trước.
   */
  toDuyet?: { soToDuyet: number; soAnhBia: number; soKhongBia: number; soLoi: number };
  /** manifest.json contents when `settings.writeManifest` is on. The caller may re-save it. */
  manifestJson?: string;
  manifestFileName?: string;
  /**
   * Where manifest.json was actually written, or absent when it was not written at all.
   *
   * The manifest lands next to the clips so a downstream server gets the step/product/detail columns;
   * clips plus a filename list is exactly the delivery it exists to prevent.
   */
  manifestPath?: string;
  /** Why the manifest could not be written beside the clips, when that is what happened. */
  manifestError?: string;
  /**
   * Where each stream-copy clip really started, keyed by segment id. Empty unless `measureDrift`.
   *
   * Returned as well as written into the manifest so the timeline can show the number per clip: the
   * per-clip drift badge and the "flip the two rows that drift to frame-exact" workflow need it.
   */
  drift: Record<string, { actual: number; driftSec: number }>;
}

/**
 * The plan a batch will actually cut.
 *
 * **This is a named, exported function for one reason: so a gate can call the real thing.**
 *
 * `sourceDurationSec` IS NOT OPTIONAL, whatever the type says. Against a real log and master, the
 * plan with it is 21 items with 10 rows refused; without it, 31 items and nothing refused — the
 * operator confirms a queue of 21 and the batch quietly cuts 31. The ten extra rows begin after the
 * end of the master, and FFmpeg does not object: a copy cut wholly past EOF EXITS ZERO and writes a
 * valid clip **of the end of the master**; a precise one exits zero and writes an empty container.
 * Every downstream check passes, and ten correctly-named files of the wrong footage ship.
 *
 * `scripts/cut/verify-past-end.ts` calls THIS function, the batch's own planning step, rather than
 * `buildExportPlan` with the argument supplied by hand — that would prove the guard works while the
 * batch walks round it. The guard and the caller are tested together or not at all.
 *
 * `?? 0` keeps the documented escape hatch — an unprobed source skips the check rather than
 * refusing everything.
 */
export function planBulkExport(request: BulkExportRequest): ExportPlan {
  return buildExportPlan({
    segments: request.segments,
    settings: request.settings,
    sourceName: request.source.name,
    indexPrefix: request.indexPrefix,
    addIns: request.addIns,
    sourceDurationSec: request.probe?.durationSec ?? 0,
    // Batch và mọi gate đi qua CÙNG một đường plan — kể cả danh sách nguồn.
    sources: request.sources,
  });
}

/**
 * Runs the retained clips through FFmpeg and reports progress per clip.
 *
 * Resolves when every clip has finished, failed, or been skipped by a cancellation — it never
 * rejects on a single clip's failure, because one bad row must not cost the operator the other
 * thirty. Only a condition that makes the whole batch impossible throws.
 */
export async function runBulkExport(request: BulkExportRequest): Promise<BulkExportSummary> {
  const { source, settings, signal } = request;
  const startedAt = Date.now();

  if (!engine.capabilities.canCut) {
    // The browser build says so up front rather than failing halfway through a 6.5 GB source.
    throw new Error(
      'This build cannot cut video. Use "Export script" and run the generated file on a machine ' +
        'with FFmpeg, or open the desktop app.',
    );
  }

  if (!settings.outputDir) {
    throw new Error('Choose an output folder before starting the export.');
  }

  const plan = planBulkExport(request);

  if (plan.items.length === 0) {
    // An empty plan almost always means nothing is ticked — but an output folder too deep for the
    // Windows path limit refuses every clip at once, and telling that operator to tick something
    // would send them looking in exactly the wrong place. The refusal already carries its own fix.
    throw new Error(
      plan.excluded.length > 0
        ? `No clip can be written. ${plan.excluded[0].reason}`
        : 'Nothing to export - no clip is marked KEEP.',
    );
  }

  /* F2 — TIẾNG VÒM KHÔNG BAO GIỜ HẠ LẶNG LẼ: hộp RENDER đã khoá nút với CÙNG hai hàm (dự báo trước lượt dọn sân, B-roll
     chưa hỏi tính là có tiếng); đây là cửa cuối cho mọi đường gọi khác, đứng TRƯỚC mọi sân tạm nên từ chối không để
     lại file nào. */
  const vomPhaiHa = tiengVomPhaiHa(plan.items, (item) => (item.probe !== undefined ? item.probe : request.probe), settings);
  if (vomPhaiHa.length > 0) {
    throw new Error(
      `Surround sound cannot be kept in ${vomPhaiHa.map(({ item }) => item.fileName).join(', ')}: music, B-roll sound, ` +
        `a merged reel or loudness levelling mixes it down to stereo. Switch on "Downmix surround sound to stereo" ` +
        `in the Render box (Advanced) to render them in stereo, or take those off the clips.`,
    );
  }

  const segmentById = new Map(request.segments.map((segment) => [segment.id, segment]));

  // Captions become PNGs before the plan is announced, not after: the queue the operator watches has
  // to show the copy/re-encode split and the failure notes the batch will actually use, and both can
  // change here. Rasterised at the source's own height so the burn-in is as crisp as the master —
  // chiều cao đưa xuống là của NGUỒN CHÍNH; clip nguồn phụ tự lấy theo `item.probe` bên trong
  // — không thì chữ trên clip HD bị nung theo tỉ lệ Full HD.
  const stagedCaptions = await rasterisePlanCaptions(
    plan,
    segmentById,
    settings,
    request.probe?.video?.height,
  );

  /* Sân `.cube` dọn NGAY SAU caption và TRƯỚC `onPlan`, và thứ tự ấy có lý do: hàng đợi người dựng
     nhìn phải mang đúng con số copy/nén-lại và đúng các câu lỗi mà lô sắp chạy sẽ dùng — cả hai
     đều có thể đổi ở đây, y như ở lượt rasterise caption ngay trên (một LUT không dọn được trả
     clip về `-c copy`). Announce trước rồi mới dọn là báo một con số app không giữ. */
  const stagedLuts = await stagePlanLuts(plan, segmentById, settings);

  /* Sân bảng «trắng da» ghi NGAY SAU sân `.cube` màu — cùng mắt lọc `lut3d`, cùng bẫy đường dẫn,
     cùng lý do phải đứng trước `onPlan`: một clip không ghi được bảng thì GIỮ hai núm mịn/đều và
     chỉ mất núm trắng, hàng đợi phải nói câu ấy trước khi lô chạy. */
  const stagedTrangDa = await stagePlanTrangDa(plan, segmentById, settings);

  /* Sân `.trf` đặt chỗ NGAY SAU sân `.cube`, và trước `onPlan` vì cùng một lẽ đã ghi ngay trên:
     hàng đợi người dựng nhìn phải mang đúng con số copy/nén-lại và đúng các câu lỗi của lô sắp chạy,
     mà cả hai đều đổi được ở đây (một clip không đặt được chỗ quay về chế độ thường của nó). */
  const stagedTrf = await stagePlanChongRung(plan, segmentById, settings);

  /* Sân `.ass` ghi NGAY SAU sân `.trf`, và trước `onPlan` vì cùng một lẽ đã ghi hai lần ngay
     trên: hàng đợi người dựng nhìn phải mang đúng con số copy/nén-lại và đúng các câu lỗi của lô
     sắp chạy, mà cả hai đều đổi được ở đây (một clip không ghi được `.ass` quay về chế độ
     thường của nó, và một nhóm gộp nhận một câu «chưa làm»). */
  const stagedAss = await stagePlanPhuDe(plan, segmentById, settings, request.probe, settings.phuDeKieu);

  /* Tấm che của mặt nạ tự do (HM-FC-24) — cùng lẽ đứng trước `onPlan` như bốn sân trên: vẽ hỏng thì
     clip mất mặt nạ và có thể quay về `-c copy`, hàng đợi phải nói điều ấy trước khi lô chạy. */
  const stagedMatNa = await stagePlanMatNaTuDo(plan, segmentById, settings, request.probe);
  /* Quỹ đạo bản dọc bám mặt (HM-AI-22) — cùng lý do đứng trước `onPlan`: câu «cửa sổ đứng giữa» phải
     có trên hàng đợi trước khi lô chạy. Lô không chọn bám mặt ⇒ hàm trả ngay, không gọi engine. */
  await stagePlanBanDoc(plan, settings, source.path, request.probe, request.layMauMat, signal);
  /* Tiếng B-roll (HM-FC-27): hỏi ffprobe TRƯỚC `onPlan`, cùng lẽ các sân trên — câu «B-roll này không có
     tiếng» phải nằm trên hàng đợi trước khi lô chạy. Không ghi file nào ⇒ không có gì phải dọn. */
  await stagePlanTiengBroll(plan);

  request.onPlan?.(plan);

  const progressById = new Map<string, ExportProgress>(
    plan.items.map((item) => [
      item.segmentId,
      {
        segmentId: item.segmentId,
        segmentTag: item.tag,
        status: 'pending' as const,
        progressPercent: 0,
        fileName: item.fileName,
      },
    ]),
  );

  const finished = new Set<string>();

  const emit = (segmentId: string) => {
    const entry = progressById.get(segmentId);
    // A fresh object each time: the modal keeps these in React state and a mutated object would not
    // re-render.
    if (entry) request.onProgress?.({ ...entry });
  };

  const emitOverall = () => {
    if (!request.onOverallProgress) return;
    // Weighted by duration, not by clip count: a 20-second clip and a 6-minute one are not the same
    // amount of work.
    const total = plan.totalSeconds || 1;
    const done = plan.items.reduce((sum, item) => {
      const entry = progressById.get(item.segmentId);
      const percent = entry?.status === 'completed' ? 100 : (entry?.progressPercent ?? 0);
      return sum + (item.durationSec * percent) / 100;
    }, 0);
    request.onOverallProgress(
      Math.min(100, Math.round((done / total) * 100)),
      finished.size,
      plan.items.length,
    );
  };

  // Filled in below when `measureDrift` is on. Declared here because `summarise` closes over it and
  // is called before the measurement on the two abort paths.
  let drift = new Map<string, { actual: number; driftSec: number }>();

  const modeById = new Map(plan.items.map((item) => [item.segmentId, item.mode]));
  const durationById = new Map(plan.items.map((item) => [item.segmentId, item.durationSec]));

  /**
   * Clips the operator stopped, as opposed to clips that broke.
   *
   * Cancelling kills the FFmpeg writing right now, and that kill comes back through the engine as a
   * rejected task — indistinguishable, at the type level, from a real failure. Left alone it would
   * paint the clip red, count it as failed, and tell the operator their render had gone wrong when
   * what happened is that they pressed STOP. It belongs with the clips that never started: not
   * done, nothing wrong, cut it next time.
   */
  const stoppedByHand = new Set<string>();

  const summarise = (
    outcomes: CutOutcome[],
    manifestJson?: string,
    written?: SaveOutcome,
    log?: { text: string; outcome?: SaveOutcome },
    batchError?: string,
  ): BulkExportSummary => {
    const elapsedMs = Date.now() - startedAt;
    const ok = outcomes.filter((o) => o.ok);
    const bytesWritten = ok.reduce((sum, o) => sum + (o.sizeBytes ?? 0), 0);
    const sourceSeconds = ok.reduce((sum, o) => sum + (durationById.get(o.taskId) ?? 0), 0);
    const wallSec = elapsedMs / 1000;

    return {
      plan,
      outcomes,
      progress: plan.items.map((item) => progressById.get(item.segmentId)!),
      succeeded: ok.length,
      failed: outcomes.filter((o) => !o.ok && !stoppedByHand.has(o.taskId)).length,
      notRun: plan.items.length - outcomes.length + stoppedByHand.size,
      cancelled: signal?.aborted === true,
      elapsedMs,
      outputDir: settings.outputDir,
      bytesWritten,
      // Null rather than 0 when there is nothing to measure: "0 MB/s" would read as a slow run.
      throughputMBps: bytesWritten > 0 && wallSec > 0.05 ? bytesWritten / 1e6 / wallSec : null,
      speedX: sourceSeconds > 0 && wallSec > 0.05 ? sourceSeconds / wallSec : null,
      copiedCount: ok.filter((o) => modeById.get(o.taskId) === 'copy').length,
      reencodedCount: ok.filter((o) => modeById.get(o.taskId) === 'precise').length,
      toDuyet: settings.toDuyetAnhBia === true ? demToDuyet(ok) : undefined,
      manifestJson,
      manifestFileName: manifestJson ? MANIFEST_FILE_NAME : undefined,
      manifestPath: written?.status === 'saved' ? written.path : undefined,
      manifestError: written?.status === 'failed' ? written.reason : undefined,
      batchError,
      logText: log?.text,
      logFileName: log ? RENDER_LOG_FILE_NAME : undefined,
      logPath: log?.outcome?.status === 'saved' ? log.outcome.path : undefined,
      logError: log?.outcome?.status === 'failed' ? log.outcome.reason : undefined,
      drift: Object.fromEntries(drift),
    };
  };

  if (signal?.aborted) return summarise([]);

  if (request.measureDrift)
    drift = await measureCopyDrift(source, request.probe ?? null, plan.items, signal);

  if (signal?.aborted) return summarise([]);

  const tasks = toCutTasks(plan);

  /**
   * The engine's own abort handling stops it taking the *next* task off the queue; the FFmpeg
   * process already writing a clip would run to completion regardless. On a 6-minute re-encode that
   * is a long wait after pressing Stop, so the in-flight tasks are killed explicitly.
   */
  const onAbort = () => {
    if (!isDesktop) return;
    for (const item of plan.items) {
      if (finished.has(item.segmentId)) continue;
      // Cancelling a task that never started is a no-op on the Rust side; failing to cancel one is
      // not worth surfacing while the user is already trying to stop.
      cancelNativeTask(item.segmentId).catch(() => {});
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  let outcomes: CutOutcome[] = [];

  /**
   * Every outcome as it arrives, so none of them depends on `engine.run` resolving.
   *
   * `engine.run` returns the whole list at the end. If it rejects instead — see `batchError` — that
   * list is never returned and the twenty clips that did finish disappear from the report along with
   * the manifest and the log, even though they are sitting on disk. Recording them here costs an
   * array push and makes the batch's result independent of the promise's fate.
   */
  const seen: CutOutcome[] = [];
  let batchError: string | undefined;

  try {
    outcomes = await engine.run({
      source,
      tasks,
      settings,
      probe: request.probe ?? null,
      onProgress: (update) => {
        const entry = progressById.get(update.taskId);
        if (!entry || finished.has(update.taskId)) return;
        entry.status = 'rendering';
        entry.progressPercent = update.percent;
        // Nhãn chặng — mang thẳng qua, kể cả khi vắng: chặng ĐO xong mà nhãn còn nằm lại
        // là dòng ấy nói dối cho tới hết lô.
        entry.chang = update.chang;
        emit(update.taskId);
        emitOverall();
      },
      onTaskDone: (outcome) => {
        const entry = progressById.get(outcome.taskId);
        finished.add(outcome.taskId);
        seen.push(outcome);
        if (!entry) return;

        // The clip that was mid-write when STOP was pressed. Reported as never run, because that is
        // what it is: nothing is on disk for it and nothing about it needs fixing.
        if (!outcome.ok && signal?.aborted === true && looksCancelled(outcome.errorMessage)) {
          stoppedByHand.add(outcome.taskId);
          entry.status = 'pending';
          entry.progressPercent = 0;
          entry.errorMessage = undefined;
          emit(outcome.taskId);
          emitOverall();
          return;
        }

        entry.status = outcome.ok ? 'completed' : 'failed';
        entry.progressPercent = outcome.ok ? 100 : entry.progressPercent;
        // A note rides on a SUCCESS. The engine sets it when the clip was written by something
        // other than what the dialog said it would use — a video chip that FFmpeg listed and this
        // machine could not open. Carried here rather than dropped, because it is the only trace.
        entry.note = outcome.note;
        // FFmpeg's real message, kept verbatim, with a sentence in front of it saying what to do. One
        // blanket string for every failure would hide whether the file already existed, the disk was full,
        // or the timecode was out of range — three problems with three different fixes.
        entry.errorMessage = outcome.ok
          ? undefined
          : explainCutFailure(outcome.errorMessage, {
              fileName: entry.fileName ?? entry.segmentTag,
              outputDir: settings.outputDir,
              sourceName: source.name,
            });
        emit(outcome.taskId);
        emitOverall();
      },
      signal,
    });
  } catch (error) {
    /**
     * The engine gave up on the whole queue. The clips it already wrote did not un-write themselves.
     *
     * Propagating would lose the manifest, the log, the per-clip statuses and the "cut only the rest"
     * button for a batch that may have written thirty clips out of thirty-one. So the run is summarised
     * from what actually happened and the engine's message is carried as `batchError`, giving the
     * operator the same recovery path as any other partial run.
     */
    batchError = error instanceof Error ? error.message : String(error);
    outcomes = seen;

    // Anything the engine abandoned mid-flight is left `pending`, which is what it is: not written,
    // not broken, still to do. `notRun` counts it and RETRY picks it up.
    for (const entry of progressById.values()) {
      if (entry.status === 'rendering') {
        entry.status = 'pending';
        entry.progressPercent = 0;
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    // The caption PNGs existed only for the duration of this batch. Left behind they pile up in the
    // app's temp directory across every run of the day; failing to delete them is not worth a word to
    // the operator, whose clips are already written.
    // Tấm che mặt nạ tự do (HM-FC-24) nằm CÙNG sân caption — một người dọn cho cả hai.
    if (stagedCaptions || stagedMatNa) await clearStagedCaptions().catch(() => 0);
    /* Sổ «đã dọn» phải quên CÙNG LƯỢT với thư mục bị xoá — `clear_staged_merges` (engine/native.ts)
       xoá cả sân, nên một sổ còn nhớ đường cũ ở lô sau là `lut3d=file=<file đã bị xoá>`, tức giết
       cả clip sau khi đã làm đúng mọi thứ khác. Xem `lutStage.ts`. */
    if (stagedLuts) quenSanLut();
    /* Cùng luật cho bảng trắng da — một file cho cả phiên, nhưng thư mục thì bị xoá theo lô, nên
       sổ phải quên cùng lượt. Xem `trangDaStage.ts`. */
    if (stagedTrangDa) quenSanTrangDa();
    /* Cùng một luật cho sổ `.trf`, và ở đây nó gắt hơn: `.trf` đo được ≈ 99 KB/giây phim (596 KB
       cho 6 giây), tức một clip 40 phút để lại ≈ 238 MB trong sân tạm. `engine/native.ts` gọi
       `clear_staged_merges` cuối lô khi lô có chống rung — nên sổ phải quên cùng lượt, không thì
       lô sau nạp một `.trf` đã bị xoá và ffmpeg bỏ cả clip. Xem `chongRungStage.ts`. */
    if (stagedTrf) quenSanChongRung();
    /* Và cùng một luật cho sổ `.ass`. Ở đây cái bẫy có một hình dạng RIÊNG, không chép được từ
       hai sổ trên: khoá của sổ này là NỘI DUNG, nên hai lô liên tiếp cùng một băng phụ đề dùng
       CÙNG một khoá. Sổ không quên sau lượt `clear_staged_merges` (lô có nhóm gộp hay có chống
       rung là nó chạy) sẽ trả về đúng cái đường vừa bị xoá, và `ass=<hư không>` giết cả clip —
       trong khi lô đầu vừa chạy xanh. Xem `phuDeStage.ts`. */
    if (stagedAss) quenSanPhuDe();
  }

  // Clips the cancellation stopped from ever starting stay `pending`. They are counted as `notRun`
  // rather than relabelled `failed`: nothing failed, and the operator restarts the batch to cut them.
  //
  // There is no "skip what is already on disk": `overwrite: false` emits `-n`, which on FFmpeg 8.1.2
  // exits ZERO against an existing file. `overwrite` defaults on, so a restart genuinely re-cuts —
  // see the field's comment in `cut/core/types.ts`.
  const manifestJson = settings.writeManifest
    ? buildExportManifest({
        plan,
        outcomes,
        segmentById,
        drift,
        source,
        durationSec: request.probe?.durationSec ?? 0,
        csvName: request.csvName,
      })
    : undefined;

  /**
   * The manifest is written HERE, beside the clips, rather than offered as a button.
   *
   * It is the payload the downstream server is documented to consume — the step, product and detail
   * columns no filename can carry — so leaving it to a click the operator may not make, through a
   * download path the desktop webview cancels anyway, means a delivery of 31 files and nothing to
   * say what any of them shows. A failure here is recorded and surfaced, never swallowed: the clips
   * are already on disk and a missing manifest must not read as a finished delivery.
   */
  const written =
    manifestJson && isDesktop && settings.outputDir
      ? await saveTextFile(manifestJson, MANIFEST_FILE_NAME, {
          mimeType: 'application/json',
          directory: settings.outputDir,
        })
      : undefined;

  emitOverall();

  /**
   * The batch log, written beside the clips whether the run went well or not.
   *
   * `summarise` is called first and its result thrown away, purely so the log can quote the same
   * measured throughput the banner shows — one arithmetic path, so the file and the screen cannot
   * disagree about how fast the run was. Cheap: it maps a 31-element array.
   *
   * Written unconditionally, including after a cancel and after a total failure. Those are exactly
   * the runs someone will be asked about later, and they are the runs where the dialog has the least
   * to say.
   */
  const logText = buildRenderLog({
    summary: summarise(outcomes, manifestJson, written, undefined, batchError),
    source,
    csvName: request.csvName,
    settings,
    sourceDurationSec: request.probe?.durationSec ?? 0,
  });

  const logWritten =
    isDesktop && settings.outputDir
      ? await saveTextFile(logText, RENDER_LOG_FILE_NAME, {
          mimeType: 'text/plain;charset=utf-8',
          directory: settings.outputDir,
        })
      : undefined;

  return summarise(
    outcomes,
    manifestJson,
    written,
    { text: logText, outcome: logWritten },
    batchError,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The render log
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Disk throughput as a sentence fragment. Shared so the log file and the dialog cannot round the
 * same measurement two different ways — `toFixed(0)` alone turns a genuine 0.19 MB/s re-encode into
 * "0 MB/s", which reads as a bug rather than as the number that identifies the problem.
 */
export function formatThroughput(mbPerSec: number): string {
  return `${mbPerSec >= 10 ? mbPerSec.toFixed(0) : mbPerSec.toFixed(1)} MB/s`;
}

interface RenderLogInput {
  summary: BulkExportSummary;
  source: SourceRef;
  settings: RenderSettings;
  csvName?: string;
  sourceDurationSec: number;
}

/**
 * One batch, as plain text a person can read and forward.
 *
 * Not a debug dump and not JSON: manifest.json already exists for a machine. This is for the moment
 * the operator says "it only did 11 clips and then errored" and nobody can tell from that sentence
 * whether the batch re-encoded, whether it was stopped, or which row broke. Everything needed to
 * answer that is here, in order, in words — including the two numbers that identify a slow run
 * at a glance: the cut mode, and the measured speed.
 *
 * Exported so the browser build can offer the same text as a download.
 */
/** Đếm tờ duyệt / ảnh bìa THẬT đã ghi của các clip xong (HM-FC-25) — số cho băng-rôn cuối lô. */
function demToDuyet(ok: CutOutcome[]): NonNullable<BulkExportSummary['toDuyet']> {
  const kq = ok.map((o) => o.toDuyet).filter((k): k is KetQuaToDuyet => k !== undefined);
  return {
    soToDuyet: kq.filter((k) => k.toDuyet).length,
    soAnhBia: kq.filter((k) => k.anhBia).length,
    soKhongBia: kq.filter((k) => k.khongCoBia).length,
    soLoi: kq.filter((k) => (k.loi?.length ?? 0) > 0).length,
  };
}

/**
 * Tờ duyệt + ảnh bìa của MỘT clip, thành dòng nhật ký (HM-FC-25). Rỗng khi công tắc tắt. Kể cả VÌ
 * SAO chọn mốc bìa ấy (mốc nào đã thử, bao nhiêu phần trăm đen) — «sao bìa lại là khung giữa clip?»
 * là câu sẽ được hỏi, và câu trả lời nằm ở đây.
 */
function dongNhatKyToDuyet(kq: KetQuaToDuyet | undefined): string[] {
  if (!kq) return [];
  const dong: string[] = [];
  if (kq.toDuyet) dong.push(`contact sheet: ${kq.toDuyet}`);
  const thu = (kq.daThu ?? [])
    .map((m) => `${m.giay.toFixed(2)}s ${m.phanTramDen === null ? 'unreadable' : `${m.phanTramDen}% black`}`)
    .join(', ');
  if (kq.anhBia) dong.push(`cover image: ${kq.anhBia} (frame at ${(kq.giayAnhBia ?? 0).toFixed(2)}s; tried ${thu})`);
  else if (kq.khongCoBia) dong.push(`cover image: none - every frame tried is black (${thu})`);
  for (const loi of kq.loi ?? []) dong.push(`NOT WRITTEN: ${loi}`);
  return dong;
}

function buildRenderLog(input: RenderLogInput): string {
  const { summary, source, settings } = input;
  const lines: string[] = [];
  const at = new Date();

  const statusById = new Map(summary.progress.map((entry) => [entry.segmentId, entry]));
  const outcomeById = new Map(summary.outcomes.map((outcome) => [outcome.taskId, outcome]));

  lines.push('RENDER LOG — Scene Splitter');
  lines.push(`Finished        ${at.toLocaleString()}`);
  lines.push(`Master          ${source.name}${
    input.sourceDurationSec > 0 ? `  (${formatTimecode(input.sourceDurationSec)} long)` : ''
  }`);
  if (input.csvName) lines.push(`Shooting log    ${input.csvName}`);
  lines.push(`Clips folder    ${summary.outputDir}`);
  lines.push('');
  // Said plainly, because a retry writes a log too and it would otherwise look like the record of
  // the whole batch. One file, always the most recent render.
  lines.push('This file describes ONE render - the most recent one. Cutting again replaces it.');
  lines.push('');

  lines.push('RESULT');
  lines.push(
    `  ${summary.succeeded} clip(s) written, ${summary.failed} failed, ${summary.notRun} never started` +
      (summary.cancelled ? ' (this batch was STOPPED by hand)' : ''),
  );
  if (summary.batchError) {
    lines.push(`  THE BATCH ITSELF STOPPED: ${summary.batchError}`);
    lines.push('  Every clip listed as OK below is finished and correct. The rest still need cutting.');
  }
  lines.push(`  Wall clock      ${formatDuration(summary.elapsedMs / 1000)}`);
  lines.push(
    `  Cut by copying  ${summary.copiedCount} clip(s)   —  the master's own bytes, nothing re-compressed`,
  );
  lines.push(
    `  Re-encoded      ${summary.reencodedCount} clip(s)   —  the slow path; ~100x the wall clock of a copy`,
  );
  if (summary.throughputMBps !== null) {
    lines.push(`  Throughput      ${formatThroughput(summary.throughputMBps)}`);
  }
  if (summary.speedX !== null) {
    lines.push(
      `  Speed           ${summary.speedX.toFixed(1)}x realtime` +
        (summary.speedX < 5
          ? '   <-- this batch RE-ENCODED. A pure copy runs at 60x or better.'
          : ''),
    );
  }
  lines.push(
    `  Bytes written   ${(summary.bytesWritten / 1e9).toFixed(2)} GB`,
  );
  lines.push('');

  lines.push('SETTINGS');
  lines.push(
    `  Cut mode        ${settings.mode === 'copy' && !epNenLai(settings) ? 'FAST COPY' : 'FRAME EXACT (re-encode)'}` +
      /* Sổ giao hàng phải nói VÌ SAO một lô FAST COPY lại nén lại — không thì người đọc
         báo cáo thấy «FRAME EXACT» trong khi hộp thoại họ bấm ghi «FAST COPY». */
      (settings.mode === 'copy' && epNenLai(settings) ? ' - forced by the output size/fps/bitrate below' : ''),
  );
  lines.push(`  Output size     ${settings.khoHinhRa === null ? 'same as source' : `${settings.khoHinhRa}p (short edge)`}`);
  lines.push(`  Frame rate      ${settings.fpsRa === null ? 'same as source' : `${settings.fpsRa} fps`}`);
  lines.push(`  Bitrate         ${settings.bitrateRa === null ? `quality step (CRF ${settings.quality})` : `${settings.bitrateRa} Mbps target`}`);
  lines.push(`  Container       ${settings.container}`);
  lines.push(`  Clips at once   ${settings.concurrency}`);
  lines.push(`  Overwrite       ${settings.overwrite ? 'on' : 'off'}`);
  lines.push(`  Name prefix     ${settings.indexPrefix ? 'on (01_, 02_ ...)' : 'off'}`);
  // HM-FC-25 — chỉ khi BẬT: nhật ký của lô không bật giữ đúng từng dòng như trước.
  if (settings.toDuyetAnhBia === true) lines.push('  Contact sheet   on (<name>_contact.jpg + <name>_poster.jpg beside each clip)');
  lines.push('');

  lines.push(`CLIPS (${summary.plan.items.length})`);
  for (const item of summary.plan.items) {
    const entry = statusById.get(item.segmentId);
    const outcome = outcomeById.get(item.segmentId);
    const state =
      entry?.status === 'completed'
        ? 'OK     '
        : entry?.status === 'failed'
          ? 'FAILED '
          : summary.cancelled
            ? // Stopped and never-started are the same thing to whoever reads this: no file, nothing
              // to fix, cut it next time.
              'STOPPED'
            : 'PENDING';
    const size = outcome?.ok && outcome.sizeBytes ? `${(outcome.sizeBytes / 1e6).toFixed(0)} MB` : '';
    const took = outcome ? `${(outcome.elapsedMs / 1000).toFixed(1)}s` : '';

    lines.push(
      `  ${state} #${String(item.index).padStart(2, '0')}  ` +
        `${formatTimecode(item.start)}-${formatTimecode(item.end)}  ` +
        `${item.mode === 'copy' ? 'copy   ' : 're-enc '} ` +
        `${size.padStart(7)} ${took.padStart(7)}  ${item.fileName}`,
    );

    if (item.mode === 'precise' && item.reencodeReason) {
      lines.push(`           re-encoded because: ${item.reencodeReason}`);
    }
    for (const note of item.addInNotes) lines.push(`           note: ${note}`);
    // A clip that succeeded on something other than the encoder the dialog named. In the log
    // because "why was this run slow" is a question asked days later, from the file.
    if (entry?.note) lines.push(`           note: ${entry.note}`);
    for (const dong of dongNhatKyToDuyet(outcome?.toDuyet)) lines.push(`           ${dong}`);
    if (entry?.status === 'failed' && entry.errorMessage) {
      // Indented but not truncated: the whole explanation, including FFmpeg's own line, is the
      // reason this file is worth sending.
      for (const line of entry.errorMessage.split('\n')) lines.push(`           ${line}`);
    }
  }
  lines.push('');

  if (summary.plan.excluded.length > 0) {
    lines.push(`ROWS THAT COULD NOT BE CUT (${summary.plan.excluded.length})`);
    lines.push('  These are marked KEEP in the log but were refused before anything ran.');
    for (const excluded of summary.plan.excluded) {
      lines.push(`  ${excluded.tag} — ${excluded.reason}`);
    }
    lines.push('');
  }

  if (summary.manifestPath) lines.push(`manifest.json   ${summary.manifestPath}`);
  if (summary.manifestError) lines.push(`manifest.json   NOT WRITTEN: ${summary.manifestError}`);

  lines.push('');
  lines.push('Send this file if a render did not do what you expected.');

  return lines.join('\n');
}

/**
 * Where each stream-copy clip will really start.
 *
 * A copy cut can only begin on a keyframe, so FFmpeg backs up to the previous one — typically 0–2 s
 * on camera footage. Recording that in the manifest means the downstream server knows a clip may
 * open slightly early, and the operator can switch just the offending rows to `precise`.
 */
async function measureCopyDrift(
  source: SourceRef,
  mainProbe: ProbeResult | null,
  items: ExportPlanItem[],
  signal?: AbortSignal,
): Promise<Map<string, { actual: number; driftSec: number }>> {
  const result = new Map<string, { actual: number; driftSec: number }>();
  if (!engine.capabilities.canProbe) return result;

  for (const item of items) {
    if (signal?.aborted) break;
    if (item.mode !== 'copy') continue;

    try {
      // Đo keyframe trên NGUỒN CỦA CLIP — quên là badge drift nói dối đúng kiểu 0,43 s.
      // keyframesNear chỉ đọc `path`, nên một SourceRef tối thiểu từ inputPath là đủ và đúng.
      const itemSource: SourceRef =
        item.inputPath && item.inputPath !== source.path
          ? { path: item.inputPath, name: '', sizeBytes: 0 }
          : source;
      /* Bù `start_time` của nguồn (cùng gốc với cú bù `-to` của buildCutArgs): keyframe
         pts_time là hệ GỐC của file còn `item.start` là giờ người xem — nguồn MTS/M2TS lệch
         ~1.4s thì cửa sổ dò lẫn phép so đều trượt đúng chừng ấy. `item.probe` chỉ có ở nguồn
         PHỤ (sourcePatchFor trả {} cho nguồn chính) nên nguồn chính lấy mốc từ probe fallback. */
      const startTime =
        (item.probe !== undefined ? item.probe : mainProbe)?.startTimeSec ?? 0;
      const keyframes = await engine.keyframesNear(
        itemSource,
        item.start + startTime,
        DRIFT_WINDOW_SEC,
      );
      if (keyframes.length === 0) continue;
      result.set(item.segmentId, resolveCopyStart(item.start, keyframes, startTime));
    } catch {
      // Drift is a nicety. A probe that fails must not take the batch down with it — the manifest
      // simply omits the figure rather than reporting a guessed one.
    }
  }

  return result;
}

interface ManifestInput {
  plan: ExportPlan;
  outcomes: CutOutcome[];
  segmentById: Map<string, VideoSegment>;
  drift: Map<string, { actual: number; driftSec: number }>;
  source: SourceRef;
  durationSec: number;
  csvName?: string;
}

/**
 * Describes only what actually reached the disk.
 *
 * Columns C, D and E of the log say which makeup step a clip shows and which product is used —
 * information no filename can carry. Writing it beside the
 * clips turns "31 videos in a folder" into a labelled dataset.
 */
function buildExportManifest(input: ManifestInput): string | undefined {
  const okIds = new Set(input.outcomes.filter((o) => o.ok).map((o) => o.taskId));
  if (okIds.size === 0) return undefined;
  // Tờ duyệt + ảnh bìa (HM-FC-25) — chỉ tên những file THẬT đã ghi; công tắc tắt thì map rỗng.
  const toDuyetById = new Map(input.outcomes.filter((o) => o.toDuyet).map((o) => [o.taskId, o.toDuyet!]));

  const entries: ManifestEntry[] = input.plan.items
    .filter((item) => okIds.has(item.segmentId))
    .sort((a, b) => a.index - b.index)
    .map((item) => {
      const segment = input.segmentById.get(item.segmentId);
      const measured = input.drift.get(item.segmentId);
      return {
        fileName: item.fileName,
        index: item.index,
        startSec: item.start,
        endSec: item.end,
        durationSec: item.durationSec,
        part: segment?.tag ?? item.tag,
        product: segment?.product ?? '',
        detail: segment?.notes ?? '',
        sourceRow: segment?.csvRow ?? 0,
        cutMode: item.mode,
        actualStartSec: measured?.actual,
        driftSec: measured?.driftSec,
        contactSheet: toDuyetById.get(item.segmentId)?.toDuyet,
        poster: toDuyetById.get(item.segmentId)?.anhBia,
      };
    });

  return buildManifest({
    sourceName: input.source.name,
    sourceDurationSec: input.durationSec,
    csvName: input.csvName,
    entries,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Output folder
// ─────────────────────────────────────────────────────────────────────────────

export type OutputFolderChoice =
  | { status: 'selected'; path: string }
  | { status: 'cancelled' }
  | { status: 'unsupported'; reason: string };

/**
 * Asks the shell for an output folder.
 *
 * Three distinct outcomes, not `null` for both "this browser has no directory picker" (Safari,
 * Firefox) and "the user cancelled": the caller has to say something useful about each, or the
 * button looks dead on half the browsers in the studio.
 */
export async function selectOutputFolder(): Promise<OutputFolderChoice> {
  if (!engine.capabilities.canChooseOutputDir) {
    return {
      status: 'unsupported',
      reason:
        /* Câu này phải TRÙNG TỪNG CHỮ với khoá đã có trong từ điển VI (`lib/i18n.ts`): toast dịch lúc
           vẽ bằng `t(row.text)`, lệch một chữ là rơi về tiếng Anh giữa UI tiếng Việt. `BulkRenderModal`
           dùng đúng literal này trong `t('…')`, và gate `check:i18n` soi seam này. */
        'This build cannot write into a folder you choose. Use EXPORT_SCRIPT and run the file ' +
        'next to the source video.',
    };
  }

  const path = await engine.pickOutputDir();
  return path ? { status: 'selected', path } : { status: 'cancelled' };
}

// ─────────────────────────────────────────────────────────────────────────────
// Script export (the web build's way out)
// ─────────────────────────────────────────────────────────────────────────────

export interface ScriptExportRequest {
  source: SourceRef;
  segments: VideoSegment[];
  settings: RenderSettings;
  probe?: ProbeResult | null;
  /** Danh sách nguồn — script cũng phải cắt clip nguồn phụ từ đúng file của nó. */
  sources?: ExportSourceEntry[] | null;
  csvName?: string;
  indexPrefix?: boolean;
  /**
   * Overlays and music to burn in — burned in by the script exactly as the desktop run would burn
   * them in, because `buildScript` hands each task's resolved add-ins to the same `buildCutArgs`.
   *
   * Omit it and the script performs plain cuts, which is a legitimate thing to want and what the
   * `Header` quick-export does. What it is NOT is a way to make the script faster: the plan then
   * describes plain cuts too, so the two still agree.
   */
  addIns?: AddInLibrary | null;
  /** Defaults to `.bat` on Windows, `.sh` everywhere else. */
  flavour?: ScriptFlavour;
  /**
   * Absolute path to the master on the machine that will run the script. The browser never learns a
   * real path, so without this the script falls back to the bare filename and must be run from the
   * folder holding the video.
   */
  sourcePath?: string;
}

export interface ScriptExport {
  fileName: string;
  contents: string;
  flavour: ScriptFlavour;
  /**
   * What the script will do, clip by clip: the resolved filenames, and `mode` /
   * `reencodeReason` / `addInCount` per item so the caller can say which clips are re-encoded and
   * why. Built from the same add-in library the script was written with, so the two cannot disagree.
   */
  plan: ExportPlan;
  /**
   * Clips carrying an attachment that will NOT reach the file, with `plan.addInNotes` giving the
   * reasons. The script composites like the desktop run, so what is left is the genuinely
   * impossible: a caption (see above), an asset with no path on disk — anything picked in the
   * browser — or an add-in the operator dragged off the clip.
   *
   * Surfaced so the operator is told before they run it, rather than discovering a folder of clips
   * with no logo and no music on them.
   */
  addInsDropped: number;
  /** Clips the script re-encodes in order to burn something in — the slow ones. */
  burnInClipCount: number;
}

/**
 * The same 31 cuts as a runnable script.
 *
 * Both paths call `buildCutArgs` with the same tasks and the same add-ins, so a script run by hand
 * produces byte-identical output to the desktop build — overlay images and music included. This is
 * what makes the browser build genuinely useful instead of a demo: it can do everything except spawn
 * the process.
 *
 * Captions are the one exception, and deliberately so: one is burned in as a PNG this app paints and
 * stages on disk, and a script is a piece of text handed to the operator to run whenever they like,
 * possibly on another machine, long after any temporary file has been cleaned up. Rather than emit a
 * filter pointing at a path that will not be there, captions are reported as not burned in.
 */
export function buildExportScript(request: ScriptExportRequest): ScriptExport {
  const { source, settings } = request;
  const flavour: ScriptFlavour = request.flavour ?? (isWindowsHost() ? 'bat' : 'sh');

  // Planned WITH the add-in library, because `buildScript` passes each task's `addIns` through
  // to `buildCutArgs`. Planning without it would
  // under-report the re-encodes and promise a forty-second run that actually takes an hour.
  //
  // A caller that supplies none gets `NO_ADD_INS` rather than nothing, and the difference matters:
  // "nothing" means "I cannot see the add-ins", which makes `buildExportPlan` trust
  // `segmentNeedsReencode` and flip every clip carrying an overlay id to a re-encode. This script
  // composites nothing at all, so that re-encode would spend an hour producing files identical to
  // the copies. They are counted as dropped instead, which is the honest half of that trade.
  const plan = buildExportPlan({
    segments: request.segments,
    settings,
    sourceName: source.name,
    indexPrefix: request.indexPrefix,
    addIns: request.addIns
      ? { ...request.addIns, captionsUnavailable: SCRIPT_CAPTION_LIMIT }
      : NO_ADD_INS,
    // Cùng danh sách nguồn với đường render — script và batch không được kể hai chuyện.
    sources: request.sources,
  });

  const segmentById = new Map(request.segments.map((segment) => [segment.id, segment]));

  // Attachments that will not be in the finished clips, per clip. With a library, resolution already
  // decided it — a note on a row means something the operator placed cannot be burned in. Without
  // one, every clip carrying an attachment counts, because the script was given nothing to burn.
  const addInsDropped = request.addIns
    ? plan.items.filter((item) => item.addInNotes.length > 0).length
    : plan.items.filter((item) => attachmentCount(segmentById.get(item.segmentId)) > 0).length;

  // `SourceRef.path` is an opaque handle id on the web engine, not something a shell can open.
  const sourcePath =
    request.sourcePath?.trim() || (source.path.startsWith('web:') ? source.name : source.path);

  const outputDir = settings.outputDir || (flavour === 'sh' ? './clips' : '.\\clips');

  /**
   * NHÓM GỘP: SCRIPT LÀM ĐƯỢC — và lời từ chối THU HẸP LẠI ĐÚNG PHẦN script thật sự không làm được.
   *
   * `buildScript` đi qua `duToanNhomGop` — CÙNG hàm thuần mà `engine/native.ts` dùng để chạy nhóm
   * trên desktop — nên script phát ra đúng ba thì của app: cắt mảnh vào sân tạm, nối bằng concat
   * demuxer, trộn nhạc một lần. Cùng bộ đối số, cùng thứ tự, cùng cách đặt tên file trung gian, và
   * dọn sân tạm ở cuối. Một lệnh `-ss…-to` cấp task thay cho các mảnh sẽ ôm trọn khúc footage nằm
   * giữa hai mảnh trong nguồn (exit 0, đúng tên file); và reel highlight là một nhóm gộp, nên từ
   * chối cả nhóm là nuốt luôn tính năng ấy.
   *
   * ── Cái CÒN LẠI mà script thật sự không làm được, và nó không phải «nhóm gộp» ─────────────
   * Một đường dẫn `web:` là HANDLE của trình duyệt, không phải file trên đĩa: không shell nào
   * mở được nó. Clip đơn có đường lùi — `sourcePath` ngay dưới rơi về `source.name`, người chạy
   * script đặt file cạnh script là xong. Mảnh của nhóm gộp thì KHÔNG có đường lùi ấy: mỗi mảnh
   * mang `inputPath` riêng và không có tên nào để rơi về, nên lệnh cắt mảnh sẽ ôm nguyên chuỗi
   * `web:…` vào `-i`. Đó là chỗ DUY NHẤT còn phải từ chối, và câu từ chối gọi tên đúng phần ấy.
   *
   * Cùng nguyên tắc với `SCRIPT_CAPTION_LIMIT`: script không bao giờ được nói dối về thứ nó
   * sắp tạo ra. Câu ném ra được `handleExportScript` bắt và đưa thẳng lên Callout
   * (setPreflightError).
   */
  const nhomKhongMoDuoc = plan.items.filter(
    (item) =>
      item.pieces?.length &&
      // ĐÚNG cái mà `buildScript` sẽ đưa vào `-i` cho từng mảnh: `piece.inputPath` khi mảnh
      // thuộc nguồn phụ, còn không thì rơi về `sourcePath` — thứ đã hạ về `source.name` ở
      // trên. Hỏi trên giá trị ĐÃ GIẢI thay vì trên khoá thô là khác biệt giữa «từ chối đúng
      // ca» và «từ chối oan mọi nhóm của bản web».
      item.pieces.some((p) => (p.inputPath ?? sourcePath).startsWith('web:')),
  );
  if (nhomKhongMoDuoc.length > 0) {
    throw new Error(
      translate(
        getLang(),
        'The script cannot open the sources behind these merged groups: {names}. Those pieces came from a file picked in the browser, which has no path a shell can open. Render with the desktop app.',
        { names: nhomKhongMoDuoc.map((item) => `«${item.fileName}»`).join(', ') },
      ),
    );
  }


  const contents = buildScript({
    sourcePath,
    outputDir,
    tasks: toCutTasks(plan),
    settings,
    probe: request.probe ?? null,
    flavour,
    csvName: request.csvName,
  });

  return {
    fileName: `cut_clips.${flavour}`,
    contents,
    flavour,
    plan,
    addInsDropped,
    burnInClipCount: plan.addInClipCount,
  };
}

function isWindowsHost(): boolean {
  return typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent);
}

/**
 * What became of a generated file. Three outcomes, because the caller has to say three things.
 *
 * `cancelled` is not a failure and must not be reported as one: dismissing a save dialog is a
 * decision, and a red banner for it teaches the operator to distrust the dialog.
 */
export type SaveOutcome =
  | { status: 'saved'; path: string }
  | { status: 'downloaded' }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: string };

export interface SaveTextFileOptions {
  mimeType?: string;
  /**
   * Write straight into this folder with no dialog. Used for manifest.json, which belongs beside
   * the clips it describes; omit it and the operator is asked where the file should go.
   */
  directory?: string | null;
}

/**
 * Saves a small generated text file: the cut script, manifest.json, the crash-boundary rescue.
 *
 * **On desktop this must not go through the browser download path, and that is the whole point of
 * this function.** An object URL clicked on an `<a download>` is answered inside the Tauri webview
 * with `WKNavigationActionPolicy::Cancel` — Tauri installs a download handler only when the app
 * registers one, and this app does not. No file appears anywhere on disk, nothing throws, and the
 * caller goes straight on to print a green "Saved …" banner.
 *
 * The desktop build writes through Rust (`save_text_file`) and reports the real path. The
 * browser build keeps the download, where it genuinely works, and says so with a distinct outcome so
 * the caller does not promise a path it cannot know.
 */
export async function saveTextFile(
  contents: string,
  fileName: string,
  options: SaveTextFileOptions | string = {},
): Promise<SaveOutcome> {
  // The third argument may be a bare MIME type or an options object; both are accepted, so a caller
  // passing the MIME type still writes a real file.
  const settings: SaveTextFileOptions =
    typeof options === 'string' ? { mimeType: options } : options;

  if (isDesktop) {
    try {
      const path = await nativeSaveTextFile(fileName, contents, settings.directory ?? null);
      return path ? { status: 'saved', path } : { status: 'cancelled' };
    } catch (error) {
      return {
        status: 'failed',
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  const url = URL.createObjectURL(
    new Blob([contents], { type: settings.mimeType ?? 'text/plain;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately can cancel the download in Safari; a beat later is safe.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { status: 'downloaded' };
}

/**
 * The sentence to show after a save, in the operator's terms.
 *
 * Shared so the four places that save a file cannot drift into four different vocabularies for the
 * same four outcomes — and so "cancelled" never reads like an error.
 */
export function describeSaveOutcome(outcome: SaveOutcome, fileName: string): string {
  switch (outcome.status) {
    case 'saved':
      return `Saved ${outcome.path}.`;
    case 'downloaded':
      return `${fileName} was downloaded by the browser.`;
    case 'cancelled':
      return `${fileName} was not saved - the save dialog was dismissed.`;
    case 'failed':
      return `${fileName} could not be saved: ${outcome.reason}`;
  }
}
