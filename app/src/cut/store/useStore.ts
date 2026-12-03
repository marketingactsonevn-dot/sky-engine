/**
 * The application store.
 *
 * One rule shapes this whole file:
 *
 *   `segment.startTime` / `segment.endTime` are the CSV's truth about WHERE TO CUT the source file.
 *   Nothing here may rewrite them except an explicit trim. Layout — Magnet, drag, reorder — moves
 *   `segment.timelineStart` and nothing else.
 *
 * One pair of numbers doing both jobs means a tag rename that repacks the track silently repoints a
 * logged clip minutes into a different scene, and the render writes correctly named files of the
 * wrong footage. `packTimeline()` below is the single place a timeline position is computed, and it
 * writes `timelineStart` only.
 *
 * Cutting is done by FFmpeg through `../engine`, not by canvas + MediaRecorder, so the store also
 * carries what that pipeline needs: the picked source, its `ProbeResult`, the per-clip keyframe
 * drift a stream copy will incur, the output directory, and the live render job list.
 *
 * Pure functions on clips and the track live in `../core/` (`segmentQueries.ts`, `vungChon.ts`,
 * `fingerprint.ts`); the store is one of their callers like any other module, and their
 * explanations live with them.
 */

import { cheDuongTocDo, chuanTocDo, laTocDoThuong, rateCuaClip, type TocDoClip } from '../core/tocDo';
import { matNaCuaClip } from '../core/matNa';
import type { MatNa } from '../core/matNa';
import type { ChuoiMatNaNguoi } from '../core/matNaNguoi';
import { create } from 'zustand';
import { newId } from '../core/id';
import {
  doiThuTuTrack as doiThuTuTrackCore,
  sapLaiTheoTrack,
  themTrack as themTrackCore,
  tracksMacDinh,
  lopPhuHienThi,
  nhacNgheDuoc,
  trackCua,
  trackKhoa,
  hangMoChoMon,
  xoaTrack as xoaTrackCore,
} from '../core/track';
import { chuanHoa as chuanHoaMoc, doiGocDuongCong } from '../core/duongCong';
import type { DiemMoc, KenhDuongCong } from '../core/duongCong';
import { kepBanVaBroll, laCuTiaTraiLop } from '../core/doDaiBroll';
import { chenMoc, doiKieuDoan, type KieuNoiChon } from '../core/duongCong';
import {
  apChuyenDong as apChuyenDongCore,
  datMocQuaNen,
  doiGocChuyenDong,
  dungLaiTheoNen,
  giaTriNen,
  type ChonChuyenDong,
} from '../core/chuyenDongMau';
import { DEFAULT_LOG_SCHEMA } from '../core/logSchema';
import type { LogSchema } from '../core/logSchema';
import { PRESET_MAU_GOC, laPresetGoc, presetRong, truongMauCuaClip } from '../core/presetMau';
import type { PresetMau } from '../core/presetMau';
// Hàm thuần về clip/track — sống ở `../core/`. Store là NGƯỜI DÙNG của chúng như mọi người gọi
// khác; đọc chú thích tại chỗ khai để biết vì sao.
import {
  MIN_SEGMENT_SEC,
  displayDuration,
  doDaiFootageTrenThuoc,
  exactTimelineDuration,
  isProvisionalSource,
  giayNguonTaiThuoc,
  segmentDuration,
  timelineEnd,
  catDuocTai,
  vungGiuTai,
} from '../core/segmentQueries';
import { apLuat } from '../core/luatCapNhat';
import { digestGiuKhung, giayGiuCuoi, giayGiuDau } from '../core/giuKhung';
import { doiMocAmLuong, goMocAmLuong, themMocAmLuong } from '../core/duongAmLuong';
import { timelineOrder } from '../core/vungChon';
// HM-FC-34: ⌘C/⌘V — luật chép/dán thuần ở core, store chỉ đặt tên bản sao + ghi một bước undo.
import { chepVungChon as chepTuVungChon, danClipRipple, danLopPhu } from '../core/boChep';
import type { BoChep } from '../core/boChep';
/* Đuôi xa nhất của lane Overlay/Audio — MỘT hàm dùng chung với thước timeline và phím tắt, để
   trần kẹp REC không bao giờ ngắn hơn thứ đang vẽ ra. */
import { mocAddInXaNhat } from '../core/addInCoverage';
// Con dấu của cả lô — CONFIRM chỉ còn hiệu lực khi chữ ký không đổi (xem `confirmationInvalidation`).
import { exportSignature } from '../core/fingerprint';
/* CỬA 4 của `tachAmThanh` hỏi «clip này đã có dải tiếng của chính nó chưa». Dùng LẠI câu trả lời
   của kho thay vì so `audioUrl` bằng tay — xem chú thích dài tại chính cửa ấy. */
import { laTiengTachRa } from '../core/tiengTach';
import { PHIEN_BAN_LAM_SACH } from '../core/giongSach';
import { clearThumbs, clearThumbsFor, setDangPhat } from '../services/thumbnailService';
// Dải sóng âm là TÀI SẢN SINH RA: nó nằm ở RAM của module `songService`, không
// vào store và không ra đĩa — nên «dọn» đúng nghĩa là gọi hai hàm này ở đúng hai cửa mà ô ảnh
// khung đầu đang được dọn. Cùng lẽ, cùng chỗ, để lần sau không ai phải đi tìm cửa thứ ba.
import { khoaNguonNhac, xoaSong, xoaSongCua } from '../services/songService';
// Loa cho lời TỪ CHỐI của store: store không được import host.ts (vòng module), nhưng một nhát
// SPLIT bị nuốt im lặng là đúng kiểu bug «bấm không thấy gì».
import { storeNotice } from './noticeBridge';
import { purgeStagedPaths } from './stagedBridge';
/* Sổ lượt trích tiếng. Import THẲNG được vì `tachTieng.ts` là tầng thuần
   như store này — phần biết Tauri của nó nằm sau một cầu (`setDonTieng`), y hệt `stagedBridge`. */
import { donHetTachTieng, quenTachTieng } from './tachTieng';
import { quenHetLamSach } from './lamSachGiong';
import { quenHetTachNguoi } from './tachNguoi';
import { sourceDurationOf, sourceOf, tranNguon } from './sources';
import type { SourceEntry } from './sources';
import { TIEN_TO_BAN_DUNG, nguonBanDung } from '../services/banDungRamp';
import { renderPreviewEntryTarget } from './timeMap';
import type { MusicTrack, OverlayItem, PreviewFraming, SystemConfig, Track, VideoSegment } from '../types';
import { DEFAULT_PREVIEW_FRAMING } from '../types';
import { DEFAULT_RENDER_SETTINGS } from '../core/types';
import type {
  CutMode,
  DaiMau,
  Issue,
  ProbeResult,
  RenderJob,
  RenderSettings as CutSettings,
} from '../core/types';
import type { ChuyenCanh, SourceRef } from '../engine/types';
import { KIEU_CHUYEN_CANH } from '../engine/types';
// Imported from the web engine directly rather than through `../engine`, whose barrel constructs an
// engine instance at module load. The store must not decide which shell it is in just to free a blob.
import { releaseWebMedia } from '../engine/web';
import type { CSVParseReport } from '../services/csvService';
import type { TruongLaDuAn } from '../services/projectSchema';
// Bảng màu clip nằm cạnh người VẼ nó (`SegmentCard`) chứ không nằm ở đây, nhưng store là nơi SINH
// ra clip cắt tay, nên nó phải rút màu từ đúng bảng ấy — hai bảng là hai hệ màu trên một timeline.
import { clipColorAt } from '../components/Timeline/clipColors';

/**
 * Công cụ đang cầm trên tay, đúng nghĩa của Premiere/CapCut.
 *
 * `select` = mũi tên: bấm để chọn, kéo để dời. `blade` = lưỡi dao: bấm vào clip là CẮT ngay tại
 * điểm bấm, kéo thì không dời gì cả. Hai chế độ chứ không chỉ một nút SPLIT là vì việc thật của
 * người dựng là «chặt một master thành hai mươi mảnh» — với nút SPLIT đó là hai mươi lượt (đặt
 * playhead → bấm nút), với lưỡi dao là hai mươi cú bấm.
 *
 * Khai ở đây chứ không ở `cut/types.ts` vì nó là TRẠNG THÁI CỦA STORE và không đi vào file dự án
 * (xem `AppState.toolMode`); `types.ts` giữ những hình dạng dữ liệu được ghi ra đĩa.
 */
export type ToolMode = 'select' | 'blade';

/**
 * Lays clips end to end on the timeline, in timeline order, leaving no gaps.
 *
 * Only `timelineStart` is written — never `startTime`/`endTime`, the source cut points: rewriting
 * them repoints every cut at the wrong footage while the UI shows no change at all.
 *
 * Section headers are pinned, not packed. They are not clips in a sequence: a header row of the log
 * spans 0:01:30-0:25:00 *around* the rows inside it, so feeding it to the packer adds its span to the
 * running total and pushes every real clip down the track by time its own children already occupy.
 * Headers keep whatever position they already have, which for an imported log is exactly the span
 * they describe.
 *
 * THE INVARIANT, and the reason packed clips are written back in packed order rather than left where
 * they were in the array: **for everything this packs, array order IS timeline order once this
 * returns.** Everything that counts clips counts them in the array — the card's `#N` badge,
 * `reorderedSegments`, and `SegmentCard`'s drop-index loop, which walks the other clips' midpoints
 * in array order and stops at the first one it has not passed; that loop is only correct while those
 * midpoints ascend. Section headers keep their array slot — they are pinned in time, so sorting them
 * in with the packed clips would only shuffle the header rows away from the children they introduce.
 */
/**
 * HM-FC-08 (W03): clip `id` sau cú sửa (`sau`) lấn bao nhiêu giây sang clip đứng SAU nó trên track chính — chỉ
 * tính phần lấn MỚI (đuôi mới dài hơn đuôi cũ). `0` = không lấn. Header nhóm (`isGroup`) không phải clip thật.
 */
function lanSangClipKe(truoc: VideoSegment[], sau: VideoSegment[], id: string): number {
  const cu = truoc.find((s) => s.id === id);
  const moi = sau.find((s) => s.id === id);
  if (!cu || !moi || cu.isGroup) return 0;
  const EPS = 1e-3;
  const duoiCu = cu.timelineStart + displayDuration(cu);
  const duoiMoi = moi.timelineStart + displayDuration(moi);
  if (duoiMoi <= duoiCu + EPS) return 0;
  let ke = Number.POSITIVE_INFINITY;
  for (const s of truoc) {
    if (s.id === id || s.isGroup) continue;
    if (s.timelineStart >= cu.timelineStart + EPS && s.timelineStart < ke) ke = s.timelineStart;
  }
  return duoiMoi > ke + EPS ? duoiMoi - ke : 0;
}

/**
 * RIPPLE CHỦ Ý (`WS-FAST-CUT-TIMELINE.md` §2.2): mọi clip đứng SAU clip `id` dời đúng phần đuôi mới dài thêm — khe giữa chúng giữ nguyên
 * (khác `packTimeline`, vốn khép mọi khe). Header nhóm đứng yên như ở `packTimeline`.
 */
function rippleSau(truoc: VideoSegment[], sau: VideoSegment[], id: string): VideoSegment[] {
  const cu = truoc.find((s) => s.id === id);
  const moi = sau.find((s) => s.id === id);
  if (!cu || !moi) return sau;
  const delta = moi.timelineStart + displayDuration(moi) - (cu.timelineStart + displayDuration(cu));
  if (!(delta > 0)) return sau;
  return sau.map((s) => (s.id !== id && !s.isGroup && s.timelineStart >= cu.timelineStart + 1e-3
    ? { ...s, timelineStart: s.timelineStart + delta } : s));
}

function packTimeline(segments: VideoSegment[]): VideoSegment[] {
  const packable = segments.filter((s) => !s.isGroup);
  const order = [...packable].sort((a, b) => a.timelineStart - b.timelineStart);

  let cursor = 0;
  const packed = order.map((segment) => {
    const placed =
      segment.timelineStart === cursor ? segment : { ...segment, timelineStart: cursor };
    /* Tiến con trỏ theo bề rộng thanh được VẼ (displayDuration), không phải bề CẮT: pack là bố
       cục thuần — cùng lý lẽ drawnEnd của snapping.ts và nhánh append của loadSourceClip. Bằng
       segmentDuration với mọi clip thật; chỉ khác ở thanh nguồn provisional (endTime 0, vẽ 60s
       nhưng segmentDuration là sàn 0,2s): cộng 0,2 là mọi thứ sau bị vẽ ĐÈ lên 59,8s còn lại
       của thanh — hai nguồn chưa probe + một cú kéo với MAGNET (bật sẵn) là hai thanh 60s chồng
       gần trọn lên nhau, thanh dưới không bấm/trim được. Gate: check:cut:stage mục L. */
    cursor += displayDuration(segment);
    return placed;
  });

  // Unchanged clips are returned by identity, so a pack that moves nothing re-renders nothing.
  let next = 0;
  return segments.map((s) => (s.isGroup ? s : packed[next++]));
}

/**
 * Dồn clip sát nhau theo THỨ TỰ MẢNG — cho những đường vừa tự tay sắp lại mảng.
 *
 * `packTimeline` xếp theo `timelineStart` CŨ, nên đưa một mảng vừa splice cho nó là phép splice
 * bị huỷ ngay: [A,C,B] với A=0, B=10, C=20 quay về [A,B,C], và nhóm {A,C} ra đời với B kẹp giữa —
 * đúng trạng thái mà bất biến nhóm gộp cấm. Ở đây mảng MỚI là ý định, nên `timelineStart`
 * phải được GÁN LẠI theo nó — cùng phép dồn mà `reorderedSegments` làm sau mỗi cú kéo thả, để hai
 * đường không bao giờ dồn hai kiểu khác nhau.
 *
 * Section header được giữ nguyên chỗ, cùng lý do đã ghi trên `packTimeline`. Clip không đổi vị trí
 * được trả về theo identity để một cú dồn không dời gì thì không re-render gì.
 */
function packTimelineByArrayOrder(segments: VideoSegment[]): VideoSegment[] {
  let cursor = 0;
  return segments.map((s) => {
    if (s.isGroup) return s;
    const placed = s.timelineStart === cursor ? s : { ...s, timelineStart: cursor };
    // displayDuration chứ không segmentDuration — cùng luật «tiến con trỏ theo bề VẼ» với
    // packTimeline, lý lẽ ghi ở đó; hai đường dồn không bao giờ được dồn hai kiểu khác nhau.
    cursor += displayDuration(s);
    return placed;
  });
}

/**
 * A merge id only represents a group while at least two clips still carry it.
 *
 * Deleting a member or taking it into a new group can leave the last old member alone with a
 * misleading `MERGE 1/1` badge, and the next click offers UNMERGE for something that is no longer
 * a group. Normalise at mutation boundaries instead of teaching every reader that a one-member
 * group is a special case.
 */
function clearSingletonMergeGroups(segments: VideoSegment[]): VideoSegment[] {
  const counts = new Map<string, number>();
  for (const segment of segments) {
    if (!segment.mergeGroupId) continue;
    counts.set(segment.mergeGroupId, (counts.get(segment.mergeGroupId) ?? 0) + 1);
  }
  return segments.map((segment) =>
    segment.mergeGroupId && (counts.get(segment.mergeGroupId) ?? 0) < 2
      ? { ...segment, mergeGroupId: undefined }
      : segment,
  );
}

/**
 * Moves one clip to another index and renumbers the track from zero in the new array order.
 *
 * Shared by `reorderSegments` and the drag commit, so a clip dropped by hand and one moved
 * programmatically can never land in two different places.
 *
 * `endIndex` is an index in the array with the dragged clip ALREADY LIFTED OUT — the same
 * convention `Array.splice` uses and the same one the drag handler computes when it counts how many
 * of the *other* clips the cursor has passed.
 *
 * Returns null when the move is a no-op or out of range, so the caller can skip the history entry.
 *
 * Section headers are stepped over rather than renumbered, for the reason spelled out on
 * `packTimeline`. Only `timelineStart` is written here — a reorder is layout, and layout never
 * touches a cut point.
 */
function reorderedSegments(
  segments: VideoSegment[],
  startIndex: number,
  endIndex: number,
  pack = true,
): VideoSegment[] | null {
  if (
    startIndex < 0 ||
    startIndex >= segments.length ||
    endIndex < 0 ||
    endIndex >= segments.length ||
    startIndex === endIndex
  ) {
    return null;
  }

  const result = Array.from(segments);
  const [removed] = result.splice(startIndex, 1);
  result.splice(endIndex, 0, removed);

  // Mảng mới là ý định — chỉ dồn khít khi `pack` bật (magnet bật); khi magnet tắt giữ nguyên vị trí
  // tự do như nhánh nhiều clip trong `endSegmentDrag` để xem trước và cú thả không lệch nhau.
  return pack ? packTimelineByArrayOrder(result) : result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Store-only types
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The measured cost of stream-copying one clip.
 *
 * A `copy` cut cannot land between keyframes, so it drifts backwards to the previous one. Showing
 * that number per row is what makes the hybrid cut mode usable: the operator flips the two rows
 * that drift by a second to `precise` instead of re-encoding all 31 and losing the 36-second batch.
 */
export interface KeyframeDrift {
  /** Source seconds the cut will really start at. Always a keyframe, never later than requested. */
  actual: number;
  /** `requested - actual`, straight out of `resolveCopyStart`. Always >= 0. */
  driftSec: number;
  measuredAt: number;
}

export type RenderPhase = 'idle' | 'preparing' | 'running' | 'done' | 'failed' | 'cancelled';

/**
 * A drag in flight.
 *
 * `offsetPx` is how far the pointer has travelled since mousedown, in screen pixels — deliberately
 * pixels and not seconds, so the card can be translated without the store having to know the zoom.
 * `targetIndex` is where the clip would land, counted in the array with the dragged clip lifted out
 * (the `Array.splice` convention `reorderedSegments` expects).
 */
export interface SegmentDragState {
  id: string;
  /** Một clip thường có một id; member merge group có toàn bộ id để lift/drop như một block. */
  memberIds: string[];
  offsetPx: number;
  targetIndex: number;
}

/**
 * One undo step.
 *
 * It carries all three tracks, not just the segments: undoing after deleting an overlay must bring
 * the overlay back, not only the clips.
 *
 * `mainTrackMagnet` is in here for the same reason. Turning Magnet on packs the track and records
 * that pack as one undo step; without the flag, UNDO restores the unpacked positions and leaves the
 * toolbar chip reading ON — a track visibly full of gaps under a button claiming it is glued into
 * one line, with the next drag silently re-packing every clip.
 */
export interface HistoryEntry {
  segments: VideoSegment[];
  overlays: OverlayItem[];
  musicTracks: MusicTrack[];
  /**
   * DANH SÁCH HÀNG — có mặt ở đây vì đúng cái lẽ mà `sources` có mặt.
   *
   * Thiếu nó thì ⌘Z sau một cú xoá track trả lớp phủ về mà KHÔNG trả cái hàng chúng từng nằm:
   * mọi lớp trỏ vào một id ma, `trackCua` quy chúng về track mặc định, và cả một tầng sắp xếp
   * người dựng đã làm bị gộp phẳng — không lỗi, không cảnh báo, chỉ là thước trông khác đi.
   */
  tracks: Track[];
  mainTrackMagnet: boolean;
  /**
   * Metadata của lần import CSV: thiếu chúng thì UNDO một lần «Import log» trả lại
   * clip cắt tay nhưng ĐỂ NGUYÊN hồ sơ của log đã hoàn tác — PipelineBar bước 2 vẫn khoe «N clip
   * planned from log.csv», lỗi mức error của log cũ vẫn chặn CONFIRM_LIST, và manifest ghi nguồn
   * gốc sai. Cùng lối phục hồi `set({ ...entry })` nên chỉ cần nằm trong snapshot là tự về chỗ.
   */
  issues: AppState['issues'];
  skippedRows: AppState['skippedRows'];
  csvGroupCount: AppState['csvGroupCount'];
  csvFileName: AppState['csvFileName'];
  csvImportedAt: AppState['csvImportedAt'];
  /**
   * DANH SÁCH NGUỒN: thiếu nó thì lịch sử và sidebar kể hai chuyện —
   * gỡ nguồn B rồi ⌘Z làm sống lại clip trỏ vào sourceId đã chết, mọi reader fallback về nguồn
   * chính ⇒ render cắt file A theo timecode của file B («đúng tên sai footage»); còn thêm nguồn
   * rồi ⌘Z thì thanh B biến mất khỏi track mà sidebar vẫn liệt kê B. Chụp cả mảng `sources`, và
   * `undo`/`redo` dàn xếp lại gương preview qua `previewReconcile` khi nguồn đang preview không
   * còn trong mục được phục hồi.
   */
  sources: SourceEntry[];
  /**
   * NHÃN CỦA BƯỚC (cho bảng lịch sử — cùng quy ước với `HistoryEntry.label` bên
   * Retouch): tên hành động ĐÃ TẠO RA trạng thái nằm trong mục này. Mục đầu tiên của một phiên
   * vì thế mang «Empty project» / «Load video» (trạng thái trước mọi chỉnh sửa), và bước hiện tại
   * mang nhãn của thao tác vừa làm — đọc từ `state.historyLabel`, không có mục riêng.
   *
   * Cùng tên trường với state (`historyLabel`) là CỐ Ý: `undo`/`redo`/`cancelHistoryTransaction`
   * phục hồi một mục bằng `set({ ...entry })`, nên nhãn tự về đúng chỗ mà không phải sửa ba
   * đường ấy. Bằng TIẾNG ANH và là khoá của `lib/i18n.ts` — dịch lúc VẼ (đổi ngôn ngữ xong thì
   * các bước cũ vẫn dịch đúng), giống `HistoryPanel.tsx` của Retouch.
   */
  historyLabel: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// History bookkeeping
// ─────────────────────────────────────────────────────────────────────────────

/** Undo depth. 31 clips × a few hundred bytes each, so 50 steps is cheap and plenty. */
const HISTORY_LIMIT = 50;

/**
 * Nhãn của trạng thái đầu tiên (chưa mở video) và nhãn dự phòng khi một `pushHistory` không nói
 * nó mở bước gì (transaction chưa có thao tác bên trong). Khoá i18n, đừng viết tiếng Việt ở đây.
 */
const HISTORY_LABEL_EMPTY = 'Empty project';
const HISTORY_LABEL_FALLBACK = 'Edit';

/** Consecutive edits carrying the same tag inside this window collapse into one undo entry. */
const HISTORY_COALESCE_MS = 900;

/**
 * Gesture bookkeeping deliberately lives outside the store: it is not UI state, and holding it in
 * the store would re-render every subscriber twice per drag for something nothing displays.
 */
let transactionDepth = 0;
let coalesceTag: string | null = null;
let coalesceAt = 0;

/**
 * The redo stack as it was before the current transaction opened its snapshot.
 *
 * `pushHistory` clears redo, which is right for an edit that really happened — but a gesture the
 * operator abandons with Escape did not happen, and throwing their redo history away for it is a
 * side effect of a cancelled action. `cancelHistoryTransaction` puts this back.
 */
let transactionRedoStack: HistoryEntry[] | null = null;

/**
 * Transaction đang mở ĐÃ có nhãn chưa. `beginHistoryTransaction(label)` đặt sẵn thì
 * khoá luôn; không thì thao tác ĐẦU TIÊN bên trong đặt nhãn (kéo lớp phủ → «Move overlay», kéo mép
 * → «Trim overlay»), các thao tác sau trong cùng cử chỉ (ripple `moveSegment` sau `updateSegment`)
 * không được ghi đè — một bước, một tên.
 */
let transactionLabelSet = false;

function resetCoalescing(): void {
  coalesceTag = null;
  coalesceAt = 0;
}

function snapshotOf(state: AppState): HistoryEntry {
  return {
    segments: state.segments,
    overlays: state.overlays,
    musicTracks: state.musicTracks,
    // Hàng đi cùng nội dung — lớp phủ không được sống lâu hơn cái hàng nó nằm.
    tracks: state.tracks,
    mainTrackMagnet: state.mainTrackMagnet,
    // Hồ sơ CSV đi cùng cut list — xem chú thích ở `HistoryEntry`.
    issues: state.issues,
    skippedRows: state.skippedRows,
    csvGroupCount: state.csvGroupCount,
    csvFileName: state.csvFileName,
    csvImportedAt: state.csvImportedAt,
    // Nguồn đi cùng clip — clip không được sống lâu hơn nguồn nó trỏ vào.
    sources: state.sources,
    // Nhãn của hành động đã tạo ra trạng thái đang chụp — xem `HistoryEntry.historyLabel`.
    historyLabel: state.historyLabel,
  };
}

/**
 * Nguồn đã bị GỠ khỏi danh sách nhưng còn có thể sống lại qua UNDO. `removeSource` không được
 * releaseUrl/releaseWebMedia ngay: mục lịch sử vẫn giữ entry với chính URL ấy, thu hồi rồi là ⌘Z
 * trả về một nguồn preview đen. Gom vào đây; `clearAll` (điểm duy nhất ngăn xếp lịch sử bị xoá
 * sạch) mới thu hồi thật.
 */
let removedSourceGraveyard: SourceEntry[] = [];

/**
 * Gương preview sau khi `sources` bị lịch sử thay (undo/redo): nguồn đang preview không còn thì
 * lùi về nguồn chính; không còn nguồn nào thì về trạng thái «chưa có video» như removeSource/clearAll
 * vẫn đặt; nguồn đang preview vẫn còn nhưng entry đổi (probe/url về sau) thì gương theo entry mới.
 */
function previewReconcile(state: AppState, sources: SourceEntry[]): Partial<AppState> {
  if (sources === state.sources) return {};
  const kept = sources.find((e) => e.id === state.previewSourceId) ?? null;
  // Nguồn đang preview vẫn là CHÍNH entry ấy ⇒ gương không có gì để đổi, không đụng isPlaying.
  if (kept && kept === state.sources.find((e) => e.id === kept.id)) return {};
  const current = kept ?? sources[0] ?? null;
  if (current) return { ...previewMirrorsOf(current), ...(kept ? {} : { isPlaying: false }) };
  return {
    videoUrl: null,
    videoName: '',
    videoDuration: 0,
    probe: null,
    sourceRef: null,
    previewSourceId: null,
    isPlaying: false,
  };
}

/**
 * Danh sách bước cho bảng lịch sử, cũ → mới: các mục undo, rồi TRẠNG THÁI HIỆN TẠI (chỉ số
 * `undoStack.length`), rồi các mục redo (nhánh còn quay lại được, sẽ mất khi có thao tác mới).
 * Là hàm thuần nhận ba trường ổn định để component `useMemo` — một selector trả mảng mới mỗi lượt
 * gọi làm zustand v5 lặp vô tận (bài học ghi ở `HistoryPanel.tsx` của Retouch).
 */
export function historySteps(
  undoStack: readonly HistoryEntry[],
  historyLabel: string,
  redoStack: readonly HistoryEntry[],
): string[] {
  return [
    ...undoStack.map((entry) => entry.historyLabel),
    historyLabel,
    ...redoStack.map((entry) => entry.historyLabel),
  ];
}

/**
 * Drops a confirmation when the incoming clips would write different files from the confirmed ones.
 *
 * The comparison is on the export signature rather than on "did anything change", because dragging
 * a clip along the timeline changes the state but not one byte of the output — sending the operator
 * back to CONFIRM for rearranging the track would make the step feel arbitrary and train them to
 * click past it.
 *
 * Only before the cut. Afterwards an edit means "this clip is now stale", which RENDER's second pass
 * handles per clip; throwing the whole pipeline back to CONFIRM would undo work already on disk.
 *
 * Lives on its own rather than inside `recordHistory` because `undo` and `redo` swap the whole clip
 * list in with a plain `set` and so never reach `recordHistory`. Without this they could confirm a
 * list, undo a trim, and start a cut whose CONFIRM tick described a list that no longer exists.
 */
function confirmationInvalidation(
  state: AppState,
  nextSegments: VideoSegment[],
  nextOverlays: OverlayItem[],
  nextMusicTracks: MusicTrack[],
  /* THAM SỐ BẮT BUỘC, không có mặc định — cố ý (cùng nếp `sourceAudioSteps`). Ẩn một HÀNG đổi
     file ra y như xoá một lớp phủ, nên chữ ký lô phải nhìn thấy nó; một mặc định `state.tracks`
     ở đây là chỗ để người gọi thứ tư quên truyền mà `tsc` vẫn im. */
  nextTracks: Track[],
): { cutConfirmed: false } | null {
  return state.cutConfirmed &&
    state.cutCompletedAt === null &&
    // CÙNG MỘT `state.cutSettings` vào cả hai vế — cố ý. Câu hỏi ở đây vẫn là
    // «danh sách clip có đổi không», nên số hạng thiết lập triệt tiêu và cái tick CONFIRM không
    // rơi vì một cú đổi encoder. Lỗ thiết lập-toàn-lô được bịt ở RENDER (`pendingSegments`), chỗ
    // câu hỏi là «clip này có phải ghi lại không» — xem chú thích của `exportSignature`.
    exportSignature(nextSegments, lopPhuHienThi(nextOverlays, nextTracks), nhacNgheDuoc(nextMusicTracks, nextTracks), state.cutSettings) !==
      exportSignature(state.segments, lopPhuHienThi(state.overlays, state.tracks), nhacNgheDuoc(state.musicTracks, state.tracks), state.cutSettings)
    ? { cutConfirmed: false }
    : null;
}

/**
 * Wraps a state patch so the pre-edit state becomes an undo entry.
 *
 * `tag` groups a gesture. A drag calls `moveSegment` 60-120 times a second; one entry per call would
 * be hundreds of UNDO presses and megabytes of snapshots for one three-second drag. Tagging
 * collapses a gesture into a single entry without the caller having to do anything;
 * `beginHistoryTransaction` is there for callers that want an explicit boundary instead.
 *
 * `label` (BẮT BUỘC — để không call site nào quên đặt tên cho bước của mình): khoá i18n mô tả
 * thao tác đang ghi; nó thành `historyLabel` của trạng thái MỚI, còn nhãn cũ đi theo snapshot
 * xuống ngăn xếp undo. Cử chỉ gộp theo `tag` GIỮ NHÃN ĐẦU: các lượt gọi sau trong cùng cửa sổ
 * 900 ms không đụng tới `historyLabel`. `tag` đứng sau vì hiếm hơn.
 */
function recordHistory(
  state: AppState,
  patch: Partial<AppState>,
  label: string,
  tag?: string,
): Partial<AppState> {
  // Nội dung overlay/nhạc cũng đổi file ra — một cú sửa caption sau CONFIRM phải rơi tick y như
  // một cú trim, nên cả ba mảng cùng qua một cửa kiểm thay vì chỉ mình segments.
  /* `patch.tracks` cũng phải qua cửa này: ẩn một hàng lớp phủ hay câm một hàng tiếng ĐỔI FILE RA,
     nhưng `datCongTacTrack` chỉ ghi `tracks` — thiếu nó thì CONFIRM xong, ẩn một hàng, và cái tick
     vẫn xanh trong khi chữ ký lô đã khác. */
  const invalidated =
    patch.segments === undefined &&
    patch.overlays === undefined &&
    patch.musicTracks === undefined &&
    patch.tracks === undefined
      ? null
      : confirmationInvalidation(
          state,
          (patch.segments as VideoSegment[] | undefined) ?? state.segments,
          (patch.overlays as OverlayItem[] | undefined) ?? state.overlays,
          (patch.musicTracks as MusicTrack[] | undefined) ?? state.musicTracks,
          (patch.tracks as Track[] | undefined) ?? state.tracks,
        );

  // Inside an explicit transaction the pre-gesture snapshot is already on the stack.
  if (transactionDepth > 0) {
    // Thao tác đầu tiên của transaction đặt tên cho cả cử chỉ, trừ khi người mở đã đặt sẵn.
    const named = transactionLabelSet ? null : { historyLabel: label };
    transactionLabelSet = true;
    return { ...patch, ...invalidated, ...named, redoStack: [] };
  }

  const now = Date.now();
  if (tag && tag === coalesceTag && now - coalesceAt < HISTORY_COALESCE_MS) {
    coalesceAt = now;
    return { ...patch, ...invalidated, redoStack: [] };
  }

  coalesceTag = tag ?? null;
  coalesceAt = now;

  return {
    ...patch,
    ...invalidated,
    undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT),
    redoStack: [],
    historyLabel: label,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/* Kẹp điểm vào/ra vào nguồn: luật `kep-nguon` của `core/luatCapNhat.ts` — mọi cửa sửa clip gọi `apLuat`. */

/**
 * The name a hand-cut clip is born with: `Clip 01`, `Clip 02`, `Clip 03`, …
 *
 * NOT `<source filename>_P1`. Suffixing is right for a log row — `Close-up: Skincare_P1` still says
 * which spreadsheet row the half came from — but the master bar's `tag` is the FILE NAME, extension
 * and all, so suffixing that produced `2026-07-28_CAM_A_MASTER.mp4_P1`: forty identical characters
 * at the front of every card in a list of thirty, the one distinguishing character at the end where
 * a narrow card has already run out of room, and `.mp4_P1.mp4` on disk — `tag` IS the output name
 * whenever there is no column F (`buildFileNames` falls back to it).
 *
 * So: short enough to read whole on a narrow card, and zero-padded so thirty of them sort in the
 * order they play — in the sidebar, in the render dialog, and in the folder afterwards. Two digits
 * covers the thirty-one clips of the studio's real log; a hundredth clip becomes `Clip 100` and
 * still sorts after `Clip 99`.
 */
function handCutName(clipNumber: number): string {
  return `Clip ${String(clipNumber).padStart(2, '0')}`;
}

/** Matches exactly what `handCutName` writes, so a name the operator typed is never counted. */
const HAND_CUT_NAME = /^Clip (\d{1,4})$/;

/**
 * The next free hand-cut number on the track.
 *
 * Read off the names actually present rather than kept as a counter, because the operator renames
 * and deletes: chopping the master into ten and calling one of them `Intro` must not let the
 * eleventh become a second `Clip 04`. A deleted clip therefore retires its number instead of
 * freeing it, which is the right way round — a number that is never used twice is worth more than a
 * gapless sequence.
 */
function nextHandCutNumber(segments: VideoSegment[]): number {
  let highest = 0;
  for (const segment of segments) {
    const match = HAND_CUT_NAME.exec(segment.tag.trim());
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

/**
 * TÊN CỦA MỘT CLIP DÁN (HM-FC-34) — cùng ba họ tên của `splitInto`, để bản sao KHÔNG BAO GIỜ
 * tranh tên file với bản gốc. `buildFileNames` khử trùng theo thứ tự danh sách: hai clip cùng tên thì
 * ai đứng trước giữ tên, nên dán một bản sao lên TRƯỚC bản gốc là tên file ra của BẢN GỐC đổi sang
 * `_2` — con dấu của nó còn khớp, nhưng file trên đĩa mang tên của clip khác.
 *   · clip cắt tay mang tên máy đặt (`Clip 03`) ⇒ số tay kế tiếp (`Clip 08`), như đuôi của một nhát cắt;
 *   · dòng log (cột F / số dòng) ⇒ hậu tố `_copy` trên tag VÀ cột F (cột F là tên file ra);
 *   · tên người dựng tự đặt (`Intro`) ⇒ `Intro_copy`.
 * Hậu tố tăng `_copy2`, `_copy3`… tới khi không trùng tag lẫn cột F nào (so chữ thường — macOS).
 */
function tenBanSao(goc: VideoSegment, daDung: Set<string>, soTay: { tiep: number }): Partial<VideoSegment> {
  const fromLog = goc.csvRow !== undefined || Boolean(goc.rawFileName);
  if (!fromLog && HAND_CUT_NAME.test(goc.tag.trim())) {
    const tag = handCutName(soTay.tiep);
    soTay.tiep += 1;
    daDung.add(tag.toLowerCase());
    return { tag };
  }
  for (let n = 1; ; n += 1) {
    const hau = n === 1 ? '_copy' : `_copy${n}`;
    const tag = `${goc.tag}${hau}`;
    const file = goc.rawFileName ? `${goc.rawFileName}${hau}` : undefined;
    if (daDung.has(tag.toLowerCase()) || (file !== undefined && daDung.has(file.toLowerCase()))) continue;
    daDung.add(tag.toLowerCase());
    if (file === undefined) return { tag };
    daDung.add(file.toLowerCase());
    return { tag, rawFileName: file };
  }
}

/**
 * The patch that turns the master bar into an ordinary clip.
 *
 * THE MASTER IS A DRAWING OF A FILE; A CLIP IS A DECISION ABOUT WHERE TO CUT IT. The moment the
 * operator says where the cut goes — splitting the bar at the playhead, or dragging one of its
 * edges — what is on the track is not the file any more, it is the clip they just defined.
 *
 * Both flags are load-bearing, for different reasons:
 *   · `isSource` is what everything downstream reads to mean "not a clip". `buildExportPlan` refuses
 *     it, SELECT_ALL skips it, reorder and ripple are switched off for it, and the card draws it as
 *     the white master bar. Left set, splitting the master would produce two master bars — two of a
 *     thing there is only ever one of, and no render would ever write either.
 *   · `isRetained` is the render queue. The bar is created unticked because nothing may ever cut the
 *     whole master file; halves that inherited that would look like clips on the track with
 *     QUEUE: 0 CLIPS beside them. A clip the operator cut by hand is a clip they asked for.
 *
 * Two fields are cleared and no others, because the bar carries nothing else the log put there —
 * no `product`, `notes`, `csvRow` or `childRows` exist on this route, and `isMuted` is a choice
 * about this footage that survives the cut:
 *   · `rawFileName` — column F of a log that was never imported. Empty is not a gap here, it is what
 *     makes renaming work: with no column F the exporter falls back to `tag`, so renaming the card
 *     (on the timeline or in the sidebar) renames the file that gets written. Filling it in would
 *     freeze the output at `Clip 01` however many times the operator retyped the name.
 *   · `color` — clip cắt tay CÓ MÀU, do người gọi chọn (thường là màu đầu bảng `clipColorAt(0)` —
 *     xem `splitInto`), và không bao giờ là #475467: xám ấy là của thanh master, không có trong bảng
 *     tám màu. Thiếu màu thì hai mươi mảnh chặt từ master trông như nhau và cái tên `Clip 07` /
 *     `Clip 08` là thứ duy nhất phân biệt.
 *
 * `cutMode` is deliberately KEPT: it is `null` on the bar, which means "follow the global cut
 * setting", and that is exactly right for a clip nobody has made a per-clip decision about.
 * `overlayIds` / `musicIds` are kept too — empty, necessarily, since `exportableSegmentAt` refuses
 * to hand the source bar to a drop.
 */
function masterBecomesClip(name: string, color: string): Partial<VideoSegment> {
  return {
    isSource: false,
    isRetained: true,
    tag: name,
    rawFileName: undefined,
    color,
  };
}

/**
 * Nhát cắt tại `timelineSec` có rơi vào (hay sát trong `MIN_SEGMENT_SEC` của) phần GIỮ KHUNG không
 * (HM-FC-07). Cắt ở đó là đẻ một nửa không có footage nào (0 giây nguồn) — mọi cửa cắt từ chối.
 */
function catTrongPhanGiu(seg: VideoSegment, timelineSec: number): boolean {
  const dau = giayGiuDau(seg);
  const cuoi = giayGiuCuoi(seg);
  if (dau === 0 && cuoi === 0) return false;
  if (vungGiuTai(seg, timelineSec)) return true;
  const vao = seg.timelineStart + dau;
  const het = vao + doDaiFootageTrenThuoc(seg);
  return (dau > 0 && timelineSec < vao + MIN_SEGMENT_SEC) || (cuoi > 0 && timelineSec > het - MIN_SEGMENT_SEC);
}

/**
 * ĐƯỜNG TỐC ĐỘ của hai nửa khi cắt clip có ramp tại `timelineSec` (HM-FC-08) — `null` khi clip không có đường.
 * Chẻ đường theo x của nhát cắt (`cheDuongTocDo`): hai nửa tái tạo ĐÚNG ánh xạ cũ, không quy về trung bình như
 * Concat. Nửa phẳng hạ về tốc độ hằng; nửa 1× ⇒ `undefined` (xoá trường, như luật `toc-do`).
 *
 * VÌ SAO KHÔNG ĐI QUA LUẬT `toc-do` (`apLuat` với `tocDo` trong patch): luật ấy ĐỔI NHỊP mốc đường cong biến đổi
 * theo tỉ số tốc độ cũ/mới — đúng khi người dùng đổi tốc độ, SAI khi cắt: nhát cắt không đổi giây ra của khung
 * nào. Mốc của nửa sau đã được luật `goc-duong-cong` dời đúng L·x (giây ra của điểm vào mới trên ánh xạ cũ).
 */
function tocDoHaiNua(target: VideoSegment, timelineSec: number): { trai: TocDoClip | undefined; phai: TocDoClip | undefined } | null {
  const duong = target.tocDo?.duong;
  if (!duong) return null;
  const L = doDaiFootageTrenThuoc(target);
  const xc = L > 0 ? (timelineSec - target.timelineStart - giayGiuDau(target)) / L : 0;
  const { trai, phai } = cheDuongTocDo(duong, xc);
  const mot = (d: typeof trai): TocDoClip | undefined => {
    const td = chuanTocDo({ rate: d[0]?.v ?? 1, giuCaoDo: true, duong: d });
    return laTocDoThuong(td) ? undefined : td;
  };
  return { trai: mot(trai), phai: mot(phai) };
}

/** Gắn `tocDo` đã chẻ vào một nửa — `undefined` là XOÁ trường (không để khoá rỗng trong file lưu). */
function ganTocDoNua(seg: VideoSegment, td: TocDoClip | undefined): VideoSegment {
  if (td) return { ...seg, tocDo: td };
  const { tocDo: _bo, ...conLai } = seg;
  void _bo;
  return conLai as VideoSegment;
}

/**
 * Cắt `target` tại `timelineSec` — TOÀN BỘ luật đặt tên, cờ và màu của một nhát cắt, một bản duy nhất.
 *
 * Hai đường vào khác nhau ở đúng một việc: bảng phím / nút SPLIT phải TÌM xem playhead đang xuyên
 * qua clip nào, còn lưỡi dao thì ĐÃ BIẾT clip nào vì người dựng vừa bấm thẳng vào nó. Viết
 * `splitSegmentAt` thành một hàm thứ hai chép lại thân này là để hai bản luật `_P1`/`_P2`/
 * `handCutName`/`masterBecomesClip` trôi ra xa nhau.
 *
 * Người gọi tự lo chuyện `timelineSec` có nằm đủ sâu trong clip không; hàm này không kiểm biên.
 */
function splitInto(state: AppState, target: VideoSegment, timelineSec: number): Partial<AppState> {
  const { segments } = state;
  // Điểm cắt trên timeline đổi sang giây NGUỒN qua rate — hai nửa giữ nguyên `tocDo` (spread).
  const sourceSplit = giayNguonTaiThuoc(target, timelineSec);

  /**
   * WHAT THE TWO HALVES ARE CALLED — three answers, because three different things get split.
   *
   * A LOG ROW keeps `_P1` / `_P2`, on the tag and on column F alike. The suffix is provenance —
   * `Close-up: Skincare_P1` still points at the row of the spreadsheet it came from — and it is
   * also what keeps the halves' filenames apart: without it `buildFileNames` would find two clips
   * asking for one name and silently de-duplicate one of them to `..._2`.
   *
   * THE MASTER BAR becomes two hand-cut clips, `Clip 01` and `Clip 02` — see `handCutName` for why
   * not `<filename>_P1`, and `masterBecomesClip` for the flags that make them real clips.
   *
   * A HAND-CUT CLIP splits into itself and one new number: the head keeps its name, the tail takes
   * the next free one. That is what makes chopping a master left to right come out `Clip 01`,
   * `Clip 02`, `Clip 03` … in the order they play, instead of the `Clip 02_P2_P2_P1` that
   * suffixing has produced by the fourth press of SPLIT. The head keeping its name is the half
   * that matters most: once the operator has renamed a clip `Intro`, splitting it must leave
   * `Intro` on the front — a name the app takes back is worse than one it never gave.
   */
  const fromLog = target.csvRow !== undefined || Boolean(target.rawFileName);
  const clipNumber = nextHandCutNumber(segments);

  /**
   * MÀU CỦA HAI NỬA — KHÔNG TỰ ĐỔI. Cắt một clip ra hai nửa thì CẢ HAI GIỮ NGUYÊN màu của clip gốc
   * (spread `...target` tự lo — không đặt `color` là giữ); màu chỉ đổi qua menu chuột phải, do người
   * dựng chủ động. Chặt master thì mọi mảnh mang CÙNG một màu đầu bảng (`clipColorAt(0)`) thay vì
   * dải màu xoay vòng — người dựng tự tô những mảnh cần nổi bật.
   */
  const [firstName, secondName]: [Partial<VideoSegment>, Partial<VideoSegment>] = fromLog
    ? [
        {
          tag: `${target.tag}_P1`,
          rawFileName: target.rawFileName ? `${target.rawFileName}_P1` : undefined,
        },
        {
          tag: `${target.tag}_P2`,
          rawFileName: target.rawFileName ? `${target.rawFileName}_P2` : undefined,
        },
      ]
    : target.isSource
      ? [
          masterBecomesClip(handCutName(clipNumber), clipColorAt(0)),
          masterBecomesClip(handCutName(clipNumber + 1), clipColorAt(0)),
        ]
      : [{}, { tag: handCutName(clipNumber) }];

  /* Hai nửa đi qua CÙNG cửa luật với tỉa/đổi tốc độ (HM-KT-13): nửa sau đổi điểm vào ⇒ luật
     `goc-duong-cong` dời gốc đường cong bằng đúng phép của cú tỉa đầu. `giayNguon: null` = không kẹp
     lại nguồn — xem `NguCanhLuat`. */
  /* GIỮ KHUNG (HM-FC-07): phần giữ ĐẦU đi với nửa trước, phần giữ CUỐI đi với nửa sau — spread nguyên
     `giuKhung` cho cả hai là nhân đôi phần đứng hình. Người gọi đã chặn nhát cắt rơi TRONG phần giữ
     (`vungGiuTai`). Clip không giữ khung: không thêm khoá nào vào patch (luật `giu-khung` không chạy). */
  const coGiu = giayGiuDau(target) > 0 || giayGiuCuoi(target) > 0;
  let first: VideoSegment = apLuat(target, {
    id: newId('seg'),
    endTime: sourceSplit,
    // Half of a section header is not a section header any more.
    isGroup: false,
    childRows: undefined,
    ...firstName,
    ...(coGiu ? { giuKhung: { dau: giayGiuDau(target) } } : {}),
  }, { giayNguon: null });

  let second: VideoSegment = apLuat(target, {
    id: newId('seg'),
    startTime: sourceSplit,
    timelineStart: timelineSec,
    isGroup: false,
    childRows: undefined,
    ...secondName,
    ...(coGiu ? { giuKhung: { cuoi: giayGiuCuoi(target) } } : {}),
  }, { giayNguon: null });

  /* ĐƯỜNG TỐC ĐỘ (HM-FC-08): mỗi nửa mang đúng phần đường của nó — xem `tocDoHaiNua`. Clip không ramp: không
     nhánh nào chạy, hai nửa giữ `tocDo` spread như cũ. */
  const haiNua = tocDoHaiNua(target, timelineSec);
  if (haiNua) {
    first = ganTocDoNua(first, haiNua.trai);
    second = ganTocDoNua(second, haiNua.phai);
  }

  // `flatMap` thay MỘT phần tử bằng HAI tại đúng chỗ cũ. Đừng đổi thành `push`: thứ tự mảng chính
  // là thứ tự render và là cái mà `#${index + 1}` trên lane cùng `reorderSegments` đọc.
  const next = segments.flatMap((seg) => (seg.id === target.id ? [first, second] : [seg]));

  return {
    segments: next,
    selectedSegmentId: second.id,
    /* Clip bị cắt KHÔNG CÒN TỒN TẠI — hai nửa mang id mới, nên id cũ phải rời vùng chọn nhiều, không
       thì nó nằm lại như một cái xác: số clip đang chọn hiển thị thừa một, và `mergeSelectedSegments`
       đếm một clip đã chết. Cùng phép lọc của `deleteSegment`; lưỡi dao gọi đường này hàng chục lần
       một phiên, nên cái xác không phải chuyện hiếm. */
    selectedSegmentIds: state.selectedSegmentIds.filter((sid) => sid !== target.id),
    keyframeDrift: pruneById(state.keyframeDrift, next),
  };
}

/** Drops entries whose segment no longer exists, so a stale measurement cannot be displayed. */
function pruneById<T>(map: Record<string, T>, segments: VideoSegment[]): Record<string, T> {
  const live = new Set(segments.map((s) => s.id));
  const result: Record<string, T> = {};
  for (const [id, value] of Object.entries(map)) {
    if (live.has(id)) result[id] = value;
  }
  return result;
}

/** Frees a blob URL. A 6.5 GB source held by a forgotten object URL survives the whole session. */
function releaseUrl(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
}

/**
 * Frees everything an add-in holds: its preview URL and the engine's own record of the picked file.
 *
 * Two owners, because there are two of them. `contentUrl` / `audioUrl` is the URL this store handed
 * to an `<img>` or an `<audio>`; `sourcePath` is the key the web engine files the picked `File`
 * under, and that map outlives any component. Revoking only the first leaves the engine holding the
 * blob for the life of the tab — invisible on one logo, but a shooting day of PNGs and jingles adds
 * up, and nothing else ever calls this for a deleted add-in.
 *
 * A no-op on desktop, where the path is a real filename and there is nothing to release.
 */
function releaseAddInMedia(url: string | null | undefined, sourcePath: string | undefined): void {
  releaseUrl(url);
  if (sourcePath) releaseWebMedia(sourcePath);
}

/**
 * URL này có phải URL của MỘT NGUỒN VIDEO đang nạp không.
 *
 * ⚠️ HỎI CẢ DANH SÁCH NGUỒN, KHÔNG CHỈ HỎI `videoUrl`. `videoUrl` là URL của nguồn ĐANG PREVIEW, nên
 * một bed tách từ nguồn B — trong khi mắt đang xem nguồn A — có `audioUrl !== videoUrl`; so mỗi
 * `videoUrl` là đưa nó thẳng vào `releaseAddInMedia`, và `URL.revokeObjectURL` trên blob của nguồn B
 * giết preview của B, ô ảnh khung đầu và dải sóng của mọi clip thuộc B — chỉ vì người dựng xoá một
 * dải tiếng. Tách âm thanh là thứ đẻ ra những bed ấy hàng loạt.
 *
 * `sources` là sự thật; `videoUrl` chỉ là cái gương của một trong số chúng — vẫn hỏi nốt cho dữ liệu
 * cũ chưa dựng danh sách nguồn.
 */
function laUrlCuaNguon(state: AppState, url: string | null | undefined): boolean {
  if (!url) return false;
  if (state.videoUrl === url) return true;
  return state.sources.some((entry) => entry.url === url);
}

/**
 * …và câu HỎI ANH EM: ĐƯỜNG DẪN này có phải đường của một nguồn video đang nạp không.
 *
 * `audioUrl` của một dải tiếng tách ra trỏ vào BẢN TRÍCH trong sân tạm, không trỏ vào file video —
 * nên `laUrlCuaNguon(state, track.audioUrl)` trả FALSE với những dải ấy, và hai cửa dọn dưới kia đi
 * thẳng vào `releaseAddInMedia(audioUrl, sourcePath)`. Vế thứ hai là chỗ đau: `sourcePath` của dải
 * ấy vẫn là ĐƯỜNG CỦA FILE VIDEO (cố ý — đó là đường của exporter), nên `releaseWebMedia(sourcePath)`
 * thả blob của CẢ NGUỒN. Trên desktop là no-op; trên bản web là «xoá một dải tiếng ⇒ chết preview
 * của cả master» — đúng lớp lỗi mà `laUrlCuaNguon` chặn, qua cửa còn lại.
 */
function laDuongCuaNguon(state: AppState, path: string | null | undefined): boolean {
  if (!path) return false;
  if (state.sourceRef?.path === path) return true;
  return state.sources.some((entry) => entry.ref.path === path);
}

/** Dải nhạc này có mang tài sản của CHÍNH một nguồn video không — hỏi cả hai vế, thả thì thả cả hai. */
function betNguonCuaDai(state: AppState, track: MusicTrack): boolean {
  return laUrlCuaNguon(state, track.audioUrl) || laDuongCuaNguon(state, track.sourcePath);
}

/**
 * Which add-ins belong to exactly one clip, keyed by add-in id.
 *
 * ATTACHMENT, NOT POSITION. `overlayIds` / `musicIds` already record exactly what belongs to what —
 * the same record `resolveClipAddIns` burns in from — so linkage reads that, and a clip carries
 * precisely the add-ins it will export. Guessing by position (anything whose `startTime` lands within
 * half a second of the clip) drags unrelated neighbours along and leaves behind an add-in that
 * genuinely belongs to the clip but begins a frame outside it.
 *
 * There is deliberately no positional fallback. An add-in attached to nothing is an orphan, the
 * timeline already labels it as one, and it will not be burned into any clip; moving it with
 * whatever clip it happens to overlap would be the positional guess under a new name.
 *
 * An add-in attached to SEVERAL clips is excluded, and that is not an oversight. A bed laid across
 * clips 3 to 7 belongs to all five; dragging clip 5 cannot mean "re-time the whole bed", and if it
 * did, dragging clip 3 as well would move it twice. Shared beds stay put and the clips move under
 * them, which is what a bed is for.
 */
function soleOwners(segments: VideoSegment[], key: 'overlayIds' | 'musicIds'): Map<string, string> {
  const owner = new Map<string, string>();
  const shared = new Set<string>();

  for (const segment of segments) {
    for (const addInId of segment[key] ?? []) {
      if (owner.has(addInId)) shared.add(addInId);
      else owner.set(addInId, segment.id);
    }
  }

  for (const addInId of shared) owner.delete(addInId);
  return owner;
}

/** How far each clip moved on the timeline between two versions of the list. */
function timelineDeltas(before: VideoSegment[], after: VideoSegment[]): Map<string, number> {
  const was = new Map(before.map((s) => [s.id, s.timelineStart]));
  const deltas = new Map<string, number>();

  for (const segment of after) {
    const previous = was.get(segment.id);
    if (previous !== undefined && previous !== segment.timelineStart) {
      deltas.set(segment.id, segment.timelineStart - previous);
    }
  }

  return deltas;
}

function shiftLinked<T extends { id: string; startTime: number; trackId?: string }>(
  items: T[],
  owner: Map<string, string>,
  deltas: Map<string, number>,
  /** Món nằm trên hàng KHOÁ thì đứng yên (R05) — xem chú thích ở `relayout`. */
  khoa: (item: T) => boolean,
): T[] {
  return items.map((item) => {
    if (khoa(item)) return item;
    const segmentId = owner.get(item.id);
    const delta = segmentId === undefined ? 0 : (deltas.get(segmentId) ?? 0);
    // Clamped, because an add-in at a negative timeline position is not a position. This is the one
    // case where a linked item moves by less than its clip did, and it can only happen when the clip
    // is already against the start of the track.
    return delta === 0 ? item : { ...item, startTime: Math.max(0, item.startTime + delta) };
  });
}

/**
 * The one way this store relays out clips: whatever moved takes its attached add-ins with it.
 *
 * Every caller here — a drag, a reorder, a delete that closes the gap, Magnet — writes only
 * `timelineStart`, so nothing in this path can reach a cut point. Linkage has to ride along with all
 * of them rather than with the drag alone, because an add-in's window is measured against
 * `timelineStart`: `resolveClipAddIns` converts overlay times using where the clip is *drawn*, so an
 * overlay left behind by a reorder does not merely look wrong, it falls outside its clip's window
 * and is dropped from the render with a note.
 */
function relayout(
  state: AppState,
  segments: VideoSegment[],
): { segments: VideoSegment[]; overlays: OverlayItem[]; musicTracks: MusicTrack[] } {
  const unchanged = {
    segments,
    overlays: state.overlays,
    musicTracks: state.musicTracks,
  };
  if (!state.trackLinkage) return unchanged;

  const deltas = timelineDeltas(state.segments, segments);
  if (deltas.size === 0) return unchanged;

  /* HÀNG KHOÁ ĐỨNG YÊN (R05, 24/09). Clip nằm ở hàng chính (không khoá) nên cú dời CLIP vẫn đi; dải/lớp gắn
     nó mà nằm trên hàng khoá thì KHÔNG theo — khoá là lời hứa «món này không nhúc nhích», và LINKAGE không
     được là cửa sau của nó (đo 24/09: dời clip kéo dải trên hàng khoá đi 3 s). Lệch đồng bộ là cái giá người
     dựng đã chọn khi khoá (mở khoá rồi dời lại là về khớp). */
  return {
    segments,
    overlays: shiftLinked(state.overlays, soleOwners(state.segments, 'overlayIds'), deltas,
      (o) => trackKhoa(state.tracks, o.trackId, 'overlay')),
    musicTracks: shiftLinked(state.musicTracks, soleOwners(state.segments, 'musicIds'), deltas,
      (m) => trackKhoa(state.tracks, m.trackId, 'audio')),
  };
}

/**
 * GƯƠNG của một nguồn: phần state cũ mà nhiều file đang đọc, suy từ một `SourceEntry`.
 *
 * MỘT hàm cho mọi chỗ ghi gương (`setPreviewSource`, `updateSourceMedia`, `removeSource`) — hai
 * bản chép tay là hai cách «đổi preview» khác nhau, đúng loại lệch không gate nào bắt được.
 * KHÔNG đụng videoUrl cũ (releaseUrl) và KHÔNG clearThumbs: đổi preview không được đốt cache
 * của nguồn kia — đó là việc của removeSource/clearAll.
 */
function previewMirrorsOf(entry: SourceEntry): Pick<
  AppState,
  'videoUrl' | 'videoName' | 'videoDuration' | 'probe' | 'sourceRef' | 'previewSourceId'
> {
  const measured = entry.probe?.durationSec ?? 0;
  return {
    videoUrl: entry.url ?? '',
    videoName: entry.ref.name,
    videoDuration: Number.isFinite(measured) && measured > 0 ? measured : 0,
    probe: entry.probe,
    sourceRef: entry.ref,
    previewSourceId: entry.id,
  };
}

/**
 * XOÁ CLIP = XOÁ KHỎI DỰ ÁN — gỡ mọi nguồn không còn clip nào trỏ vào.
 *
 * Cái mà người dùng gọi là «video này» sống ở `sources`, và preview, hộp xoá watermark, hộp render
 * đều đọc từ đó. Xoá hết clip mà không gỡ nguồn thì preview vẫn chiếu video cũ, Play vẫn chạy, và
 * hộp watermark vẫn dò một clip không tồn tại. Giấu khung xem trước khi không còn clip là vá bề mặt.
 *
 * LUẬT: một nguồn còn được TRỎ VÀO thì ở lại; không còn segment nào của nó (kể cả thanh master) thì
 * đi. Nên xoá 1 trong 3 clip của một nguồn KHÔNG đụng gì tới nguồn; xoá clip CUỐI CÙNG mới gỡ. Cùng
 * luật sở hữu với `removeSource`: segment không mang `sourceId` thuộc về `sources[0]`.
 *
 * KHÔNG `releaseUrl`/`releaseWebMedia` Ở ĐÂY — cùng lý do ghi tại `removeSource`: `recordHistory`
 * vừa chụp `state` CŨ (gồm cả `sources`) vào ngăn xếp undo, nên ⌘Z phải trả về một nguồn còn PHÁT
 * ĐƯỢC; thu hồi objectURL ngay là ⌘Z cho ra một khung đen. Entry vào `removedSourceGraveyard`, và
 * `clearAll` — điểm DUY NHẤT xoá sạch ngăn xếp lịch sử — mới thu hồi thật. Ô ảnh thì dọn ngay:
 * cache dựng lại được, không ai mất gì.
 *
 * KHÔNG SẠCH TUYỆT ĐỐI, VÀ CÓ CHỦ Ý: hàm dọn ô ảnh + đẩy nghĩa địa ngay trong thân. Cùng khuôn với
 * `removeSource`, và lý do giống hệt — hai việc ấy phải xảy ra ĐÚNG MỘT LẦN cho mỗi nguồn bị gỡ, tức
 * phải sống cạnh chỗ QUYẾT ĐỊNH gỡ, không phải ở chỗ gọi.
 *
 * Không nguồn nào phải gỡ ⇒ trả về patch KHÔNG CÓ KHOÁ `sources`: ghi đè `sources` bằng một mảng
 * mới (dù nội dung y hệt) là `previewReconcile` và `exportSignature` thấy «đã đổi».
 */
function goNguonMoCoi(state: AppState, segments: readonly VideoSegment[]): Partial<AppState> {
  if (state.sources.length === 0) return {};
  const mainId = state.sources[0].id;
  const conTro = new Set(segments.map((s) => s.sourceId ?? mainId));
  const giuLai = state.sources.filter((e) => conTro.has(e.id));
  if (giuLai.length === state.sources.length) return {};

  for (const bo of state.sources) {
    if (conTro.has(bo.id)) continue;
    clearThumbsFor(bo.ref.path);
    removedSourceGraveyard.push(bo);
  }

  // Nguồn đang preview vẫn còn ⇒ không đụng gương (đổi gương lúc ấy là dừng phát vô cớ).
  if (state.previewSourceId && conTro.has(state.previewSourceId)) return { sources: giuLai };

  const thayThe = giuLai[0] ?? null;
  return thayThe
    ? // Còn nguồn khác: lùi về nguồn chính còn lại, và DỪNG PHÁT — khung hình sắp đổi sang một
      // file khác, để máy chạy tiếp là phát tiếp bằng đồng hồ của file cũ.
      { sources: giuLai, ...previewMirrorsOf(thayThe), isPlaying: false }
    : // Không còn nguồn nào: đúng trạng thái «chưa có video» mà `removeSource`/`clearAll` đặt.
      // `currentTime: 0` kèm theo, nếu không thì playhead đứng ở giây 412 của một dự án trống.
      {
        sources: giuLai,
        videoUrl: null,
        videoName: '',
        videoDuration: 0,
        probe: null,
        sourceRef: null,
        previewSourceId: null,
        isPlaying: false,
        currentTime: 0,
        // Đầu đọc bị đặt lại KHÔNG qua `setCurrentTime` ⇒ tự đóng dấu một cú nhảy — xem `nhayGen`.
        nhayGen: state.nhayGen + 1,
      };
}

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────

interface AppState {
  // Main Video State
  videoUrl: string | null;
  videoName: string;
  videoDuration: number;
  currentTime: number;
  /**
   * THẾ HỆ CÚ NHẢY của đầu đọc — đếm số lần `currentTime` bị ĐẶT có chủ ý.
   *
   * VÌ SAO PHẢI CÓ: đoán «người dựng vừa seek» bằng khoảng cách giữa hai nhịp rAF thì một nhịp đến
   * trễ 250–300 ms (mối nối nguồn 4K giữ main thread chừng ấy) — thước đi đúng 0,25–0,3 s theo giờ
   * thật — bị gọi là «nhảy»: nhạc bị pause rồi seek lại ngay sau một mối nối bình thường.
   * Đoán từ khoảng cách không phân biệt được «đi đều nhưng lấy mẫu thưa» với «bị đặt lại»; chỉ
   * người ĐẶT mới biết. Nên người đặt đóng dấu, người nghe đọc dấu.
   *
   * LUẬT: `setCurrentTime(t)` TĂNG số này. `setCurrentTime(t, { lienTuc: true })` thì KHÔNG — dành
   * riêng cho các cú ghi của chính player khi nó chỉ ĐĂNG LẠI đồng hồ hình (publish, pin cuối,
   * tự sang clip kế, máy đuôi). Ai thêm một cú ghi nội bộ MỚI trong player phải truyền `lienTuc`,
   * nếu không mỗi nhịp đăng 66 ms là một «cú seek» và nhạc lại bị băm. Mọi chỗ gọi khác (thước,
   * thẻ clip, phím tắt, ±5 s, xem-như-file-ra, bàn đo) đóng dấu mặc định, không phải sửa gì.
   *
   * Trạng thái PHÁT, cùng loại `currentTime`: không vào history, không vào file dự án.
   */
  nhayGen: number;
  isPlaying: boolean;
  // No `playbackRate`: playback is always 1X. A rate nothing can set is still a field every reader
  // has to defend against (the music sync loop's drift tolerance, the `<video>` element on every
  // `src` change).
  videoScale: number; // 0.5 to 3.0 (default 1.0)
  videoOffsetX: number; // in px
  videoOffsetY: number; // in px

  /**
   * XEM NHƯ FILE RA: `null` = chế độ phát thường; mảng = danh sách id clip theo
   * ĐÚNG thứ tự file sẽ ghi (trải từ `ExportPlan` bằng `renderPreviewOrderOf` — timeMap.ts).
   *
   * Đóng băng tại lúc bấm nút, không tính lại theo segments: danh sách xuất là ảnh chụp của
   * «bấm RENDER bây giờ thì ra gì», và giữa buổi chiếu mà track đổi thì các hàm renderPreview*
   * tự bỏ qua id không còn tồn tại thay vì âm thầm đổi kịch bản dưới chân người xem.
   */
  renderPreviewOrder: string[] | null;
  /** Nguyên trạng trước khi vào chế độ — thoát là trả lại đúng chỗ người dựng đang đứng. */
  renderPreviewSnapshot: { currentTime: number; previewSourceId: string | null } | null;

  /** The picked source as the engine sees it. Null in the browser build until a file is chosen. */
  sourceRef: SourceRef | null;
  /** What ffprobe reported about the source. Null when the engine could not read it. */
  probe: ProbeResult | null;

  /**
   * MULTI-SOURCE: danh sách nguồn đã nạp. `sources[0]` là NGUỒN CHÍNH — mọi
   * segment không mang `sourceId` trỏ vào nó (tương thích ngược với toàn bộ dữ liệu cũ).
   *
   * `sourceRef`/`videoUrl`/`videoName`/`videoDuration`/`probe` ở trên KHÔNG bị bỏ: chúng là
   * GƯƠNG của nguồn-đang-preview (`previewSourceId`). Các file đang đọc gương ấy khỏi phải sửa
   * đồng loạt, và cái gương được đồng bộ ở đúng MỘT chỗ (`previewMirrorsOf` + các action ghi nguồn).
   * Đổi preview đi qua `setPreviewSource` — KHÔNG qua `setVideoSource`, vì action ấy là đường
   * THAY nguồn: nó releaseUrl + clearThumbs + xoá probe, tức là đốt cache của nguồn kia.
   */
  sources: SourceEntry[];
  previewSourceId: string | null;
  /**
   * Thêm một nguồn vào danh sách (append). Trả id của entry, hoặc null khi đã chạm trần
   * `tranNguon()` — `Infinity` trên bản cài (đã đo: không có bức tường nào ở 6 nguồn), hữu hạn
   * trên bản web. `opts.id` cho đường mở dự án v2: id trong file phải sống lại y nguyên vì
   * segments đã trỏ vào nó.
   */
  addSourceEntry: (ref: SourceRef, opts?: { id?: string }) => string | null;
  /** Ghi probe/url về cho một nguồn khi đo xong. Nguồn đang preview thì gương cập nhật theo. */
  updateSourceMedia: (id: string, patch: { probe?: ProbeResult | null; url?: string | null }) => void;
  /**
   * Đổi nguồn preview: CHỈ ghi gương. Không releaseUrl, không clearThumbs, không xoá drift.
   * `keepPlaying`: đường phát-xuyên-ranh-giới của player — playhead trôi từ clip cuối
   * nguồn này sang clip đầu nguồn kia thì phải phát tiếp qua cú swap src; đổi TAY từ sidebar
   * vẫn dừng phát như cũ (mặc định).
   */
  setPreviewSource: (id: string, opts?: { keepPlaying?: boolean }) => void;
  /**
   * Gỡ một nguồn. TỪ CHỐI khi còn clip trỏ vào nó (trả `clipCount` để toast gọi đúng số) —
   * xoá nguồn dưới chân clip là biến clip thành kẻ nói dối trỏ vào nguồn chính.
   */
  removeSource: (id: string) => { removed: boolean; clipCount: number };
  /**
   * THAY FILE DƯỚI CHÂN MỘT NGUỒN bằng bản sạch watermark. Clip trên
   * timeline giữ nguyên — chúng trỏ theo `sourceId`, không theo path — chỉ `ref/probe/url` của
   * entry đổi, nên preview + filmstrip + đường render đọc ngay bản sạch. MỘT bước lịch sử:
   * ⌘Z trả lại đúng nguồn gốc (lời hứa «giữ nguồn gốc để hoàn tác được»). `ref.name` GIỮ tên
   * gốc — người dùng vẫn thấy «mascara-1.mp4», không phải tên file tạm trong sân staging.
   * Trả `false` khi nguồn không còn (bị gỡ giữa lúc lô đang chạy) — người gọi bỏ qua êm.
   */
  swapSourceMedia: (
    id: string,
    moi: { path: string; sizeBytes: number; probe: ProbeResult | null; url: string | null },
  ) => boolean;
  /**
   * Nối lại đường dẫn các file đã bị di chuyển giữa phiên (nguồn, lớp phủ, dải nhạc) trong một bước
   * lịch sử ⌘Z duy nhất; dọn cache thumbnail/sóng của đường cũ và cập nhật gương preview. Trả về
   * danh sách `id` các nguồn đã đổi đường để caller chạy probe lại.
   */
  relinkPaths: (
    moi: ReadonlyMap<string, string>,
    urls: ReadonlyMap<string, string>,
  ) => string[];
  /**
   * DÙNG TRỌN VIDEO: biến thanh master thành MỘT clip nguyên (startTime 0 → hết
   * file) — cùng `masterBecomesClip` với trim/split, cùng tên `Clip NN` cùng màu đầu bảng. Ca dùng
   * phổ biến nhất của multi-source là ghép trọn nhiều file máy quay, không bắt ai «kéo mép 1 px rồi
   * kéo lại». Master chưa probe thì từ chối CÓ LỜI (noticeBridge) như SPLIT. Trả true khi đã đổi.
   */
  promoteSourceBar: (id: string) => boolean;
  /**
   * NẠP XONG LÀ DÙNG ĐƯỢC NGAY — biến thanh master của MỘT nguồn vừa nạp thành một clip phủ trọn
   * video, không bắt ai chuột phải trước.
   *
   * Thanh master mang `isSource: true` + `isRetained: false`, mà `buildExportPlan` lọc bỏ đúng hai cờ
   * ấy — nên thiếu bước này, video vừa nạp là thứ RENDER bỏ qua trong im lặng (HÀNG ĐỢI: 0 CLIP).
   *
   * VÌ SAO LÀ MỘT ACTION RIÊNG, KHÔNG NHÉT VÀO `loadSourceClip` HAY `updateSourceClipDuration`:
   *   · `loadSourceClip` được nhiều gate gọi thẳng với thời lượng ĐÃ BIẾT để dựng cảnh «có thanh
   *     master trên track» (`check:cut:multi`, `check:cut:cabien`, `verify-caption-scale`…). Tự
   *     thăng cấp trong đó là xoá cái cảnh ấy khỏi mọi gate cùng lúc.
   *   · `updateSourceClipDuration` cũng chạy khi MỞ LẠI DỰ ÁN (`services/projectFile.ts`). Một dự
   *     án đã lưu có quyền chứa một thanh master mà người dựng CỐ Ý để nguyên; thăng cấp ở đó là
   *     lặng lẽ sửa file dự án của người khác.
   * Nên luật ở đây là của CỬA NẠP, và `hooks/useLoadSource.ts` — cửa nạp DUY NHẤT của Fast Cut
   * (nút SOURCE · thả file · «Mở trong Fast Cut» của Download đều đi qua `routeLoad`) — gọi nó.
   *
   * `sourceId` bỏ trống = nguồn đang preview. Trả `false` khi không có thanh nào để thăng cấp
   * (đã có cut list từ CSV, hoặc probe chưa về nên thanh còn provisional — chưa biết dài bao
   * nhiêu thì chưa có «trọn video» nào để phủ; lệnh chuột phải vẫn ở đó cho lúc số đo tới).
   */
  promoteLoadedMaster: (sourceId?: string | null) => boolean;
  /** Where cut clips are written. Desktop only; the browser build exports a script instead. */
  outputDir: string;
  /**
   * TRUE khi `outputDir` hiện tại chỉ là ĐỀ XUẤT (`<thư mục nguồn>/clips` do `proposeOutputDir` đặt),
   * FALSE khi người dùng tự chọn. Host TỰ LƯU thiết lập mỗi khi đổi (`src/cut/host.ts`), và một đề
   * xuất mà bị lưu sẽ dính qua lần mở sau — clip của buổi quay hôm nay đi vào thư mục của buổi hôm qua
   * mà không ai bấm gì. Cờ này để `host.ts` KHÔNG ghi đề xuất xuống đĩa.
   */
  outputDirProposed: boolean;
  /** Dự án đang mở được nâng cấp từ schema version này — `undefined` = không phải bản cũ. */
  duAnNangCapTu?: number;
  /**
   * TRƯỜNG LẠ của file dự án/phiên đang mở (HM-KT-04) — khoá mà bản này không biết, tách lúc đọc,
   * đắp lại lúc ghi (`buildProjectDocument`), khớp theo `id`. Không vào con dấu, không vào undo,
   * không UI nào đọc: nó chỉ đi qua để bản cài mới hơn không mất dữ liệu vì bản này lưu đè.
   * `undefined` với mọi dự án không mang gì lạ — đường ghi khi ấy trùng từng byte với trước.
   */
  truongLaDuAn?: TruongLaDuAn;
  /** Validation issues from the last import, kept so the render dialog can show them again. */
  issues: Issue[];
  /** Rows the parser refused, with a reason. Shown so a missing clip is never silent. */
  skippedRows: { rowNumber: number; reason: string }[];
  /** Section headers among them. They arrive unticked; exporting them would double the output. */
  csvGroupCount: number;
  /** Name of the imported log, so the report can say what it is reporting on. */
  csvFileName: string;
  csvImportedAt: number | null;

  /**
   * Set once the operator has reviewed the resolved cut list and accepted it.
   *
   * DELIBERATELY NOT A PIPELINE STEP. The bar is four steps — SOURCE, LOG, CUSTOM, RENDER — and this
   * is the CONFIRM_LIST tick inside the render dialog, which is the only screen that resolves and
   * displays exactly what would be written. A confirm step of its own would be a second, divergent
   * description of the same list.
   *
   * Cleared by anything that changes what would be written — a new source, a new log, a trim, a
   * rename — because a confirmation of a list is worthless once the list is not the one that was
   * confirmed. Rearranging the timeline is not such a change and must not clear it; that is what
   * `confirmationInvalidation` compares the export signature for.
   */
  cutConfirmed: boolean;
  setCutConfirmed: (confirmed: boolean) => void;

  /**
   * When the first cut finished writing clips, or null if it never has.
   *
   * RENDER's second pass hangs off this. Add-ins - an overlay, mixed-in music - are burned in during
   * the cut, and after a batch only the clips whose fingerprint has moved since are written again.
   */
  cutCompletedAt: number | null;
  setCutCompletedAt: (at: number | null) => void;

  /**
   * Fingerprint of every clip at the moment it was last written, keyed by segment id.
   *
   * What makes the second pass cheap: comparing this against the live clips says exactly which files
   * are stale, so re-rendering after a tweak touches two clips instead of thirty-one.
   */
  cutFingerprints: Record<string, string>;
  /** Records the clips a finished batch wrote. Merged, so a partial re-run does not forget the rest. */
  markSegmentsCut: (entries: ReadonlyArray<{ id: string; fingerprint: string }>) => void;

  /**
   * Puts the loaded master on the timeline as one bar. Step one of the pipeline.
   *
   * Returns whether a bar was actually added. It is false in exactly one case — a cut list is
   * already on the track, so the clips are kept and no bar is drawn over them — and the caller has
   * to know, because reporting "loaded" over an unchanged timeline is the reported bug wearing a
   * different hat.
   */
  /* `opts`: `append` + `sourceId` vẽ thanh của một nguồn THÊM VÀO — nối sau đuôi nội
     dung, không thay gì, không reset pipeline (file đã cắt của nguồn chính vẫn là sự thật). */
  loadSourceClip: (
    name: string,
    durationSec: number,
    opts?: { append?: boolean; sourceId?: string },
  ) => boolean;

  /**
   * Stretches the source bar to its true length once a slow or failed probe finally reports one.
   *
   * The other half of "the bar always appears": `loadSourceClip` shows a provisional bar
   * immediately, and this resolves it when the number arrives — from a late ffprobe, or from the
   * `<video>` element's `loadedmetadata`. A no-op once a log has been imported.
   *
   * `sourceId`: nhắm đúng thanh của nguồn ấy. Bỏ trống = nguồn đang preview — đúng ngữ
   * nghĩa của người gọi cũ (số đo đến từ gương `videoDuration`/probe của preview).
   */
  updateSourceClipDuration: (durationSec: number, sourceId?: string) => void;

  /**
   * Proposes a default output folder from the source's own location.
   *
   * Call it right after picking a source. CUT is disabled while `cutSettings.outputDir` is empty
   * and the button cannot explain itself, so opening a video on desktop should simply leave a
   * usable folder in place — `<source folder>/clips` — rather than a dead control.
   */
  proposeOutputDir: (sourcePath: string) => void;

  /**
   * Whether the host has an FFmpeg to spawn. `null` until it has been asked.
   *
   * In the store rather than in `Header`'s local state because two buttons in two files decide
   * whether they are live from it, and they must agree: a START_RENDER that honours the full blocker
   * list next to an identical button gated on less makes the same command dead in one place and live
   * in the other at the same moment.
   */
  ffmpegAvailable: boolean | null;
  setFfmpegAvailable: (available: boolean | null) => void;

  /** Default cut mode. A clip with add-ins overrides this to `precise` on its own. */
  globalCutMode: CutMode;
  /** Per-clip stream-copy drift, keyed by segment id. */
  keyframeDrift: Record<string, KeyframeDrift>;

  /**
   * How many times realtime a re-encoding batch actually ran on THIS machine, or null before one has.
   *
   * Constants measured on one Mac are a guess on any other machine: a four-core Windows laptop is
   * plausibly half the software figure, and a machine whose FFmpeg merely LISTS a video chip it cannot
   * open gets quoted the hardware figure and then runs in software. The constants are still the
   * first-run answer, because there is nothing else to say — but from the first finished re-encode
   * onwards the dialog quotes the machine's own number, which is right on every platform without
   * needing to be measured on any of them.
   *
   * Session-lived, deliberately: this store is not persisted, and a figure that survived a restart
   * would also survive the operator moving the project to a different drive or plugging in an
   * eGPU. Re-measuring costs one batch.
   */
  measuredPreciseSpeedX: number | null;
  setMeasuredPreciseSpeedX: (speedX: number | null) => void;
  /**
   * What FFmpeg is actually told to do. This is the shape `engine.run` understands.
   */
  cutSettings: CutSettings;
  setCutSettings: (settings: Partial<CutSettings>) => void;

  /**
   * Cách đọc nhật ký quay: cột nào là bắt đầu/kết thúc/tên file, tiêu đề ở hàng
   * nào. Slice RIÊNG — không vào `cutSettings` (không phải tham số render), không vào lịch sử
   * (đổi cách đọc log không phải một nhát cắt), không vào file dự án; lưu theo MÁY qua
   * `settingsService` như SNAP/LINK. `logSchema` là bản đang dùng (có thể là một preset theo id).
   */
  logSchema: LogSchema;
  logSchemaPresets: LogSchema[];
  setLogSchema: (schema: LogSchema) => void;
  /** Lưu bản đang dùng thành preset tên `name` — trùng tên thì ghi đè, và bản đang dùng trỏ sang nó. */
  saveLogSchemaPreset: (name: string) => void;
  /** Xoá preset; đang dùng chính nó thì về mặc định. */
  deleteLogSchemaPreset: (id: string) => void;

  /**
   * PRESET MÀU — bộ màu của MỘT clip cất lại thành một cái tên, khuôn `PresetSection`
   * bên Retouch. Chỉ preset NGƯỜI DÙNG tự lưu nằm ở đây; tám bản đóng kèm là hằng số trong mã
   * (`PRESET_MAU_GOC`) nên chúng không tốn một byte nào của `localStorage` và không thể bị một
   * blob đời cũ làm mất.
   *
   * Slice RIÊNG, KHÔNG vào lịch sử và KHÔNG vào file dự án — cùng đúng lý lẽ `logSchemaPresets`
   * ngay trên: lưu một preset không phải một nhát cắt (⌘Z sau khi lưu preset mà mất preset là
   * một cái bẫy), và một bộ màu đã cân là thói quen của studio chứ không phải của một dự án —
   * mở dự án của tháng trước không được nuốt mất kho preset đang có.
   */
  mauPresets: PresetMau[];
  /** Cất màu của clip `clipId` thành preset tên `ten`; trùng tên thì GHI ĐÈ (khuôn logSchema). */
  saveMauPreset: (clipId: string, ten: string) => void;
  /** Xoá một preset người dùng. Preset đóng kèm (`goc:…`) không xoá được — lời từ chối im lặng. */
  deleteMauPreset: (id: string) => void;
  /**
   * Áp preset lên clip `clipId` — hoặc lên CẢ VÙNG CHỌN nếu clip ấy đang nằm trong vùng chọn
   * nhiều, đúng khuôn `setSegmentColor` ngay dưới. MỘT bước hoàn tác cho cả lô.
   */
  applyMauPreset: (id: string, clipId: string) => void;
  /**
   * GHI ĐÈ DẢI MÀU NGUỒN (HM-FC-36) cho MỌI clip cùng nguồn với `clipId` — dải màu là tính chất của FILE, nên
   * một cú bấm sửa cả file, MỘT bước hoàn tác. `null` = về «theo cờ file» (gỡ trường). Trả số clip đã ghi.
   */
  setDaiMauNguon: (clipId: string, daiMau: DaiMau | null) => number;

  // Render job status
  renderJobs: RenderJob[];
  renderPhase: RenderPhase;

  // Actions
  setVideoScale: (scale: number) => void;
  setVideoOffset: (x: number, y: number) => void;
  resetVideoTransform: () => void;
  reorderSegments: (startIndex: number, endIndex: number) => void;

  // Timeline Tracks
  segments: VideoSegment[];
  overlays: OverlayItem[];
  musicTracks: MusicTrack[];
  /** HÀNG trên thước. Không mang nội dung — luật ở `core/track.ts`. */
  tracks: Track[];

  // Timeline UI
  selectedSegmentId: string | null;
  /**
   * Chọn NHIỀU clip cho MERGE — Cmd/Ctrl-click cộng dồn trên SegmentCard.
   * `selectedSegmentId` vẫn là anchor đơn cho mọi hành vi cũ (panel thuộc tính, phím tắt);
   * mảng này chỉ nuôi nút MERGE. Click thường đặt lại về đúng một phần tử.
   */
  selectedSegmentIds: string[];
  /**
   * Mỏ neo của Shift-click: clip được bấm gần nhất mà KHÔNG kèm Shift.
   *
   * Không mượn `selectedSegmentId` làm neo, vì nó chạy theo từng lần nới dải — Shift-click lần
   * hai sẽ neo vào chính clip vừa nới ra và không bao giờ thu dải lại được.
   */
  selectionAnchorId: string | null;
  selectedOverlayId: string | null;
  /** Vùng chọn nhiều lớp phủ (⌘/Ctrl-click, Shift-click, dán nhiều lớp); luôn đồng bộ với `selectedOverlayId`. */
  selectedOverlayIds: string[];
  /** Mỏ neo Shift-click cho lớp phủ. */
  overlaySelectionAnchorId: string | null;
  /**
   * KHUNG BIẾN ĐỔI TRÊN KHUNG XEM CÓ ĐƯỢC VẼ KHÔNG.
   *
   * Thêm một lớp Text/Image thì bounding box KHÔNG được tự hiện khi người dựng chưa chủ động chọn.
   * `selectedOverlayId` một mình KHÔNG trả lời được câu ấy, vì nó mang HAI nghĩa: «lớp nào đang được
   * inspector nói tới» (một cú THÊM cũng đặt, và phải đặt — ô Nội dung phải mở ra cho người ta gõ)
   * và «người dựng đang CẦM lớp này trên khung xem». Chỉ nghĩa thứ hai mới được vẽ khung + tám tay
   * nắm.
   *
   * Nên tách ra một cờ riêng, và cờ ấy chỉ BẬT bởi một cú chọn CHỦ ĐỘNG (bấm trên stage, bấm trên
   * lane/danh sách, nháy đúp đòi sửa). Bỏ chọn ⇒ tắt. Thêm lớp ⇒ KHÔNG bật.
   */
  khungOverlayHien: boolean;
  /**
   * Lớp vừa được THÊM và chưa qua cú chọn chủ động nào — cờ MỘT LẦN đi kèm `khungOverlayHien`.
   *
   * VÌ SAO CẦN CÁI THỨ HAI NÀY: hai đường thêm (`Timeline.handleAddImageOverlay` /
   * `handleAddTextOverlay`) đều gọi `addOverlay` RỒI gọi ngay `setSelectedOverlayId` /
   * `requestOverlayInspect` trong cùng một nhịp — cú chọn ấy là HỆ QUẢ của cú thêm, không phải
   * một cú chọn của người dựng, nhưng đứng từ trong cửa store hai cú ấy giống hệt nhau. Dấu này
   * là thứ phân biệt: `addOverlay` đặt nó, đúng cú chọn KẾ TIẾP cho cùng id thì tiêu nó đi và
   * KHÔNG bật khung; mọi cú chọn sau đó (kể cả bấm lại đúng lớp ấy) bật khung như thường.
   */
  overlayVuaThemId: string | null;
  selectedMusicTrackId: string | null;
  /**
   * Đếm số lần «double-click overlay trên stage đòi mở Inspector». CutWorkspace nghe số
   * này để BUNG sidebar khi nó đang collapse — trạng thái collapse là useState cục bộ của
   * CutWorkspace, VideoPlayer không với tới, nên tín hiệu phải đi qua store. Một số đếm chứ không
   * phải boolean, vì hai cú double-click liên tiếp cùng một overlay vẫn phải bung sidebar lần hai.
   */
  overlayInspectNonce: number;
  timelineZoom: number;

  /**
   * Live drag state, or null when nothing is being dragged.
   *
   * WRITTEN MANY TIMES A SECOND. Subscribe with `useStore((s) => s.dragState)` and only from the
   * card being dragged; anything expensive that reads this re-renders on every pointer event and
   * hands back the jank this whole model exists to remove.
   *
   * It holds a *proposal*, never a fact: the clip list is untouched until `endSegmentDrag(true)`, so a
   * mousemove never rebuilds the segments or re-renders every card.
   */
  dragState: SegmentDragState | null;
  /** Opens a drag on `id`. No-op if the id is not on the track. */
  /**
   * `memberIds` (tuỳ chọn): thẻ đưa sẵn danh sách thành viên của KHỐI đang
   * kéo — vùng chọn nhiều + trọn nhóm gộp của từng thành viên. Không đưa thì suy như cũ.
   */
  beginSegmentDrag: (id: string, memberIds?: readonly string[]) => void;
  /** Reports where the drag is now. Ignored when no drag is open, e.g. a stray move after Escape. */
  updateSegmentDrag: (offsetPx: number, targetIndex: number) => void;
  /** Drops (`commit`) or abandons (Escape) the drag. Committing writes exactly one undo entry. */
  endSegmentDrag: (commit: boolean) => void;

  /**
   * Timeline position of the snap line, in seconds, or null when nothing is snapping.
   *
   * Purely a hint for the Timeline to draw CapCut's vertical guide. Setting it changes no clip.
   */
  snapGuideSec: number | null;
  setSnapGuide: (sec: number | null) => void;

  /**
   * NƠI NHÁT CẮT SẼ RƠI nếu bấm ngay bây giờ — giây trên timeline, ĐÃ qua nam châm; null khi
   * không cầm dao hoặc con trỏ không đứng trên clip nào.
   *
   * VÌ SAO PHẢI CÓ: nam châm của lưỡi dao hít trong 8 px, nhưng không vẽ gì thì với người dựng «hít
   * rồi» và «trượt rồi» trông y hệt nhau — tức là nam châm không tồn tại. Trường này là con MẮT của
   * nó: Timeline vẽ vạch xem trước ở đây, và thanh REC tự đậm lên khi con số này TRÙNG `currentTime`.
   *
   * KHÔNG vào `HistoryEntry`, KHÔNG vào file dự án, cùng lý lẽ với `toolMode` và `snapGuideSec`:
   * rê con chuột thì chưa sửa gì cả, mà hoàn tác một nhát cắt để lấy lại vị trí con trỏ cũ là vô
   * nghĩa.
   */
  bladeCutSec: number | null;
  setBladeCut: (sec: number | null) => void;

  // Actions
  moveSegment: (id: string, newTimelineStart: number) => void;
  /**
   * DỜI NHIỀU CLIP CÙNG MỘT QUÃNG — cú kéo VÙNG CHỌN NHIỀU khi magnet TẮT (
   * tham chiếu `primaryMovingObjects` của openvideo-timeline `DragStateManager`, hành vi CapCut).
   * `moveSegment` chỉ biết nhóm GỘP; vùng chọn ⌘-click / khung kéo là một khối khác, lỏng hơn.
   * Một `set`, một mục hoàn tác «Move clip», cùng luật kẹp biên trái (không thành viên nào âm),
   * cùng LINKAGE qua `relayout`.
   */
  moveSegments: (ids: readonly string[], deltaSec: number) => void;

  // Render & Settings
  systemConfig: SystemConfig;

  // Modals & Drawers
  isBulkRenderOpen: boolean;
  isCSVImportOpen: boolean;
  isControlCenterOpen: boolean;

  /**
   * KHUNG XEM TRƯỚC — 9:16 / 16:9 / 1:1 / 4:5 / theo nguồn.
   *
   * Ở STORE, không phải `useState` trong `VideoPlayer`: đổi workspace là gỡ cây React của tab Cut,
   * nên một `useState('9:16')` bị đặt lại mỗi lần mount — chỉnh qua 16:9, sang workspace khác rồi
   * quay lại là về 9:16. Ở store nó sống bằng tuổi thọ của DỰ ÁN; `clearAll` (dọn về dự án trống) là
   * chỗ DUY NHẤT được phép trả nó về mặc định, và `projectSchema` cõng nó qua lần lưu/mở để mở lại
   * một dự án 16:9 không ra 9:16.
   */
  previewFraming: PreviewFraming;
  setPreviewFraming: (framing: PreviewFraming) => void;

  // Timeline CapCut Toggles
  mainTrackMagnet: boolean;
  autoSnapping: boolean;
  /**
   * HÍT NHỊP (HM-FC-05) — khi SNAP bật, mép đang kéo còn hít vào nhịp của dải nhạc đã dò
   * (`MusicTrack.nhip`, xem `core/mocNhip.ts`). Không phải một nam châm thứ hai: chỉ thêm mốc vào
   * `collectSnapEdges`. Thói quen theo MÁY như SNAP (settingsService ghi khoá chỉ khi TẮT).
   */
  hitNhip: boolean;
  trackLinkage: boolean;

  // History for Undo / Redo
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  /**
   * Nhãn của thao tác đã tạo ra TRẠNG THÁI HIỆN TẠI (khoá i18n) — dòng «đang đứng» của bảng lịch
   * sử. Đi theo mỗi snapshot vào ngăn xếp, xem `HistoryEntry.historyLabel`.
   */
  historyLabel: string;
  /** Bảng lịch sử (nút History trên header / phím H) đang mở. */
  isHistoryOpen: boolean;

  /**
   * Công cụ đang cầm trên tay — mũi tên hay lưỡi dao (phím A / B).
   *
   * KHÔNG nằm trong `HistoryEntry` và KHÔNG vào file dự án, CÓ CHỦ Ý. `mainTrackMagnet` phải nằm
   * trong snapshot vì bật nó DỒN cả track, tức là nó tạo ra một lần sửa thật; cầm lưỡi dao thì
   * chưa sửa gì cả. Hoàn tác một nhát cắt mà con trỏ tự về mũi tên là app giật công cụ khỏi tay
   * người đang dùng, ngay giữa loạt hai mươi nhát. Cùng lý lẽ ấy, mở lại dự án luôn khởi động ở
   * `select`: một app mở ra mà con trỏ đã là dao thì cú bấm đầu tiên cắt mất một clip.
   */
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;

  // CapCut Actions
  toggleMainTrackMagnet: () => void;
  toggleAutoSnapping: () => void;
  toggleHitNhip: () => void;
  toggleTrackLinkage: () => void;
  undo: () => void;
  redo: () => void;
  /**
   * Nhảy thẳng tới một dòng của bảng lịch sử (chỉ số trong `historySteps`: 0 = mục undo cũ nhất,
   * `undoStack.length` = hiện tại, sau đó là redo). Cài bằng lặp `undo`/`redo` để mọi bất biến
   * của hai đường ấy (chọn clip, keyframe drift, huỷ xác nhận) vẫn giữ.
   */
  jumpHistory: (index: number) => void;
  setIsHistoryOpen: (open: boolean) => void;

  // History control
  /** `label`: khoá i18n của bước sắp mở; bỏ trống → «Edit» cho tới khi thao tác đầu tiên đặt tên. */
  pushHistory: (label?: string) => void;
  /** `label` đặt tên cho cả cử chỉ; bỏ trống → thao tác đầu tiên bên trong đặt tên. */
  beginHistoryTransaction: (label?: string) => void;
  endHistoryTransaction: () => void;
  /** Closes an open transaction by undoing it, and drops the entry it pushed. Escape's path. */
  cancelHistoryTransaction: () => void;

  // Actions
  setVideoSource: (url: string, name: string, duration?: number) => void;
  setVideoDuration: (duration: number) => void;
  /** `opts.lienTuc` = cú ghi này chỉ ĐĂNG LẠI đồng hồ đang chạy, không phải một cú nhảy — xem `nhayGen`. */
  setCurrentTime: (time: number, opts?: { lienTuc?: boolean }) => void;
  setIsPlaying: (playing: boolean) => void;

  /**
   * Vào chế độ XEM NHƯ FILE RA với danh sách phát đã trải từ ExportPlan. Không có gì phát được
   * (chưa clip nào tick KEEP, hay mọi clip đều bị plan từ chối) thì TỪ CHỐI CÓ LỜI qua
   * noticeBridge và đứng yên — không vào một chế độ rỗng rồi im lặng.
   */
  enterRenderPreview: (order: string[]) => void;
  /** Thoát chế độ: dừng phát, trả playhead + nguồn preview về đúng nguyên trạng trước khi vào. */
  exitRenderPreview: () => void;

  setSourceRef: (source: SourceRef | null) => void;
  setProbe: (probe: ProbeResult | null) => void;
  setOutputDir: (dir: string) => void;
  /** Records what a finished batch measured, so the per-clip drift badge has a number to show. */
  setKeyframeDrifts: (drifts: Record<string, KeyframeDrift>) => void;

  // Render jobs
  setRenderJobs: (jobs: RenderJob[]) => void;
  updateRenderJob: (segmentId: string, updates: Partial<RenderJob>) => void;
  setRenderPhase: (phase: RenderPhase) => void;

  // Segments Management
  setSegments: (segments: VideoSegment[]) => void;
  updateSegment: (id: string, updates: Partial<VideoSegment>) => void;
  retimeSegment: (id: string, startTime: number, endTime: number) => void;
  setSegmentCutMode: (id: string, mode: CutMode | null) => void;
  /**
   * Fade vào/ra (giây) và âm lượng (0…2) của tiếng gốc clip. Có lịch sử;
   * các lần kéo liên tiếp trên cùng clip gộp thành một bước (tag `audio:<id>`), như slider nhạc.
   * `null` = về mặc định (không fade / giữ nguyên âm lượng).
   */
  setSegmentAudio: (
    id: string,
    patch: { tiengVao?: number | null; tiengRa?: number | null; amLuong?: number | null },
  ) => void;
  /**
   * Fade HÌNH (dip-to-black) vào/ra của clip, giây. Có lịch sử; các lần kéo liên tiếp
   * trên cùng clip gộp thành một bước (tag `videofade:<id>`). `null` = bỏ fade.
   */
  setSegmentVideoFade: (id: string, patch: { hinhVao?: number | null; hinhRa?: number | null }) => void;
  /** TỐC ĐỘ CLIP: kẹp 0,25…4; rate 1 ⇒ XOÁ trường. Một bước hoàn tác. */
  /** `tag` (tuỳ chọn): gộp nhiều cú sửa liền nhau vào MỘT bước undo — bộ sửa đường bằng phím mũi tên. */
  /**
   * Trả số giây clip SẼ lấn clip kế khi bị TỪ CHỐI (nam châm tắt, `WS-FAST-CUT-TIMELINE.md` §2.2) — `0` = đã ghi. `ripple` = người dựng
   * CHỦ Ý bấm Ripple: clip sau dời đúng phần bề dài tăng thêm, khe giữ nguyên.
   */
  setSegmentTocDo: (id: string, tocDo: { rate: number; giuCaoDo: boolean; duong?: TocDoClip['duong'] } | null, tag?: string, ripple?: boolean) => number;
  /**
   * GIỮ KHUNG ĐẦU / CUỐI (HM-FC-07). Patch từng đầu (`{ dau }` / `{ cuoi }`; 0 = bỏ đầu ấy), `null` =
   * bỏ cả hai. Đi qua `apLuat` (luật `giu-khung`: chuẩn hoá + dời gốc đường cong); CẤP TRACK như đổi tốc
   * độ (bề dài trên thước đổi ⇒ MAGNET dồn); dải TIẾNG ĐÃ TÁCH của clip dời theo phần giữ ĐẦU (bài học
   * audit Concat: ripple một track là lời lệch hình). Một bước undo.
   */
  setSegmentGiuKhung: (id: string, patch: { dau?: number; cuoi?: number } | null) => void;
  /**
   * ĐẶT MẶT NẠ cho một clip. `null` = gỡ hẳn.
   *
   * Đi qua `matNaCuaClip` ngay tại cửa: một mặt nạ «không che gì» (chữ nhật phủ trọn khung, không
   * đảo) được ghi thành `undefined` chứ không thành một object rỗng — nếu không thì con dấu đổi,
   * clip phải nén lại, và người dựng không hiểu vì sao một thao tác vô hiệu lại bắt cắt lại.
   */
  setSegmentMatNa: (id: string, matNa: MatNa | null) => void;
  /**
   * CỬA TRẦN của mặt nạ «Người» (HM-AI-27): gắn chuỗi engine vừa tách vào clip — KHÔNG lịch sử (xem
   * `store/tachNguoi.ts`: kết quả async vào ⌘Z có thể rơi giữa một cú kéo). Tự bỏ qua clip đã mất ý định
   * «Người» hay đã bị xoá. Đổi file ra ⇒ cái tick CONFIRM rơi như mọi cú sửa clip.
   */
  datChuoiMatNaNguoi: (id: string, chuoi: ChuoiMatNaNguoi) => void;
  /**
   * Chuyển cảnh từ clip `id` SANG clip kế tiếp trong CÙNG nhóm gộp. Trả `false` và không
   * đổi gì khi clip không thuộc nhóm gộp hoặc không có clip kế cùng nhóm — chuyển cảnh chỉ dựng
   * được giữa hai mảnh của một file gộp. `null` = bỏ chuyển cảnh (luôn nhận). Có lịch sử.
   */
  setSegmentTransition: (id: string, chuyenCanh: ChuyenCanh | null) => boolean;
  deleteSegment: (id: string) => void;
  /**
   * DELETE TRÊN VÙNG CHỌN NHIỀU (theo designcombo `use-editor-hotkeys.ts`
   * «backspace, delete → core.clip.remove(selectedIds)» và CapCut): ≥ 2 clip đang chọn ⇒ xoá CẢ
   * vùng chọn trong MỘT giao dịch lịch sử (một ⌘Z trả lại tất cả); không thì xoá clip đang chọn
   * đơn như cũ. Trả `true` khi có xoá. Ở store chứ không ở hook phím: nghĩa của «Delete» là của
   * dữ liệu, và gate `fcstate` soi được mà không phải dựng cả CutWorkspace.
   */
  deleteSelectedSegments: () => boolean;
  /**
   * «XOÁ CÁI ĐANG CHỌN» — MỘT VẬT MANG SỰ THẬT CHO CẢ BA CỬA (phím Delete, nút XOÁ của thanh công cụ
   * timeline, mục XOÁ của menu chuột phải).
   *
   * Chuỗi «clip → lớp phủ → nhạc» sống ở ĐÂY, cạnh `deleteSelectedSegments`, và cả bốn hàm đích đều
   * đã ở trong store. Mỗi cửa tự viết một bản là cùng một ý định mà ba cửa ra hai kết quả (phím xoá
   * cả vùng chọn, nút và menu chỉ xoá clip NEO). Trả `true` khi có xoá thật.
   */
  xoaVungChon: () => boolean;
  /**
   * Q / W — xoá mọi thứ ở MỘT BÊN đầu đọc (HM-KT-13; nằm ở store chứ không ở hook phím — cùng nếp
   * `xoaVungChon`, để gate thử được mà không phải dựng cả CutWorkspace). Clip nằm trọn bên ấy bị xoá;
   * clip đầu đọc đang xuyên qua bị TỈA. Một bước undo.
   */
  xoaMotBenDauDoc: (side: 'left' | 'right') => void;
  splitSegmentAtCurrentTime: () => void;
  /** Cắt clip `id` tại `timelineSec` (giây trên timeline). Cửa của lưỡi dao — xem phần cài đặt. */
  splitSegmentAt: (id: string, timelineSec: number) => void;
  /**
   * Đảo cờ GIỮ/BỎ của clip — và của CẢ VÙNG CHỌN NHIỀU khi clip ấy nằm trong vùng chọn, đúng
   * khuôn `setSegmentColor` / `applyMauPreset` ngay dưới. MỘT bước hoàn tác cho cả lô.
   */
  toggleSegmentRetain: (id: string) => void;
  /** Đổi màu clip; `null` = bỏ màu. Áp cho CẢ vùng chọn nhiều nếu clip nằm trong đó. */
  setSegmentColor: (id: string, color: string | null) => void;
  selectAllRetained: (retained: boolean) => void;

  /**
   * Installs a parsed shooting log together with everything the operator must be told about it.
   *
   * Trả `false` khi BỊ TỪ CHỐI — đang mở >1 nguồn thì chế độ log tắt. Chốt đặt ở store chứ không chỉ
   * ở UI: PipelineBar khoá bước LOG và openCsvImport có guard riêng, nhưng gate cuối không được phụ
   * thuộc màn hình.
   */
  applyCsvImport: (report: CSVParseReport, fileName?: string) => boolean;

  // Clearing `issues`, `skippedRows`, `csvFileName`, `cutConfirmed`, `cutCompletedAt` and
  // `cutFingerprints` TOGETHER — so a stale report cannot describe fresh clips — is load-bearing in
  // `applyCsvImport`, `loadSourceClip` and `clearAll`.

  // Overlay Management
  /**
   * `false` = TỪ CHỐI TRỌN: mọi hàng lớp phủ đang khoá (B-T2, 25/09) — không lớp nào sinh ra đã kẹt. Người gọi
   * (bốn nút «Thêm…» của lane) dừng ở đó, không gắn một id không tồn tại vào clip.
   */
  addOverlay: (overlay: OverlayItem) => boolean;
  updateOverlay: (id: string, updates: Partial<OverlayItem>) => void;
  /**
   * GHI ĐỘ DÀI FILE B-ROLL VỪA ĐO (HM-FC-31) — `{ idLớp: giây }`, một lượt `set()` cho cả mẻ.
   * KHÔNG vào lịch sử, KHÔNG hỏi khoá hàng: đây là một phép ĐO về file, không phải một cú sửa của người
   * dựng, và nó không đổi một pixel nào (cùng lẽ với thanh nguồn ở `loadSourceClip`). Chỉ chạm lớp
   * `video`; con số giống hệt ⇒ không đổi mảng. Người gọi: `services/doDaiBrollLuoi.ts`.
   */
  ghiDoDaiFileBroll: (bang: Readonly<Record<string, number>>) => void;
  deleteOverlay: (id: string) => void;
  /**
   * ĐẶT / DỜI MỘT MỐC trên một kênh của lớp phủ.
   *
   * `tSec` tính TỪ ĐẦU LỚP PHỦ. Đã có mốc ở đúng giây ấy thì mốc mới ĐÈ — cùng luật «mốc sau
   * thắng» mà `chuanHoa` cài, và cùng lẽ: cách người ta tạo ra một cặp trùng giây gần như luôn là
   * «đặt lại mốc ở chỗ cũ với giá trị mới».
   *
   * MỐC ĐẦU TIÊN CỦA MỘT KÊNH SINH RA HAI MỐC, không một. Một mốc đơn độc là đường PHẲNG (xem
   * `laPhang`), tức người dựng bấm «đặt mốc», thấy một chấm hiện ra, và KHÔNG CÓ GÌ đổi cả — nút
   * không nên tồn tại. Nên mốc đầu kéo theo một mốc neo (giây 0, hay cuối lớp khi mốc mới đứng đúng giây 0) mang giá trị TĨNH đang có: từ
   * đó trở đi lớp phủ thật sự đi từ chỗ nó đang đứng tới chỗ vừa đặt.
   */
  datMoc: (id: string, kenh: KenhDuongCong, tSec: number, giaTri: number) => void;
  /** Gỡ mốc gần giây `tSec` nhất trên kênh ấy. Kênh còn < 2 mốc thì gỡ luôn cả kênh. */
  xoaMoc: (id: string, kenh: KenhDuongCong, tSec: number) => void;
  /*
   * DẢI NHẠC ĐI QUA CÙNG HAI CỬA TRÊN (HM-FC-28): `id` không phải lớp phủ ⇒ tìm trong `musicTracks`,
   * chỉ kênh `amLuong`, sau cửa khoá HÀNG TIẾNG. `tSec` tính từ đầu dải, giá trị là khuếch đại tuyến tính
   * kẹp 0…1 (trần của tai nghe thử) — phép ghi thuần ở `core/duongAmLuong.ts`.
   */
  /**
   * DỜI mốc âm lượng thứ `chiSo` của dải nhạc `id` tới giây `tSec`, mức `giaTri` — tay kéo mốc trên băng
   * sóng (HM-FC-28). Chỉ số chứ không giây: xem `doiMocAmLuong` ở `core/duongAmLuong.ts`. Mốc kẹp giữa hai
   * hàng xóm nên không vượt được; một cú kéo = một bước undo nhờ giao dịch của người gọi.
   */
  doiMocAmLuong: (id: string, chiSo: number, tSec: number, giaTri: number) => void;
  /**
   * GHI TRỌN bộ mốc âm lượng cho dải nhạc `id` trong MỘT bước undo (dùng cho «Tự hạ khi có lời» /
   * «Bỏ mốc» về âm lượng phẳng). `diem === null` ⇒ gỡ kênh `amLuong`. Đi qua cửa khoá hàng tiếng.
   */
  datDuongAmLuong: (id: string, diem: DiemMoc[] | null, label?: string) => void;
  /**
   * ĐỔI KIỂU NỐI của đoạn chứa giây `tSec` (tính từ đầu lớp phủ) — đều / giữ / êm / năm đường bezier
   * dựng sẵn (HM-FC-09). Không có đoạn ở đó, hay kiểu không đổi ⇒ không ghi gì (không bước undo rỗng).
   */
  doiKieuMoc: (id: string, kenh: KenhDuongCong, tSec: number, chon: KieuNoiChon) => void;
  /**
   * ÁP CHUYỂN ĐỘNG DỰNG SẴN Vào · Ra · Lặp (HM-FC-10) — ghi MỐC vào đường cong của lớp theo độ dài hiện
   * tại. `chon` chỉ mang khe muốn đổi (`null` = bỏ khe); `{}` = «Áp lại» với biên bản đang có. `ghiDe` =
   * gỡ mốc tay trên các kênh preset cần rồi áp. Không có gì đổi ⇒ không ghi (không bước undo rỗng).
   * `gop` = lời ghi của một cú KÉO (thanh giây): gộp một bước undo theo khe; cú chọn/bấm rời thì không gộp.
   */
  apChuyenDong: (id: string, chon: ChonChuyenDong, tuyChon?: { ghiDe?: boolean; gop?: boolean }) => void;

  /**
   * THẢ MỘT LỚP PHỦ VÀO HÀNG `trackId`, ở vị trí `chiSo` của mảng.
   *
   * MỘT action, không phải `updateOverlay({trackId})` rồi `doiThuTuOverlay` — hai lượt ghi cho
   * một cú thả là hai bước undo, và vị trí trong khối đích lại do chỗ CŨ quyết định chứ không do
   * chỗ người dựng thả. Và nó hỏi khoá ở CẢ HAI đầu: hàng nguồn lẫn hàng đích.
   */
  thaOverlayVaoHang: (id: string, trackId: string, chiSo: number) => void;
  /**
   * NHÂN BẢN một lớp hiệu chỉnh. Bản sao đứng NGAY TRÊN bản gốc trong mảng — mà
   * thứ tự mảng LÀ z-order, nên «ngay trên» ở đây đúng nghĩa đen: lớp mới đè lên lớp cũ. Nó cũng
   * thừa hưởng đúng những clip mà bản gốc đang gắn, để bản sao không sinh ra đã mồ côi.
   * Trả `false` khi id không phải một lớp hiệu chỉnh — nhân bản một caption là việc khác.
   */
  nhanBanLopDieuChinh: (id: string) => boolean;
  /**
   * BỘ CHÉP (HM-FC-34) — bản sâu của vùng chọn lúc ⌘C, luật ở `core/boChep.ts`.
   * NGOÀI lịch sử, NGOÀI file dự án, và SỐNG QUA `clearAll` / mở dự án khác (chép logo từ phim này
   * sang phim kia). `null` = chưa chép gì — bảng phím nhường ⌘V cho trình duyệt.
   */
  boChep: BoChep | null;
  /** Chép vùng chọn (lớp phủ đang chọn, không thì các clip đang chọn). `false` = không có gì để chép. */
  chepVungChon: () => boolean;
  /**
   * Dán bộ chép tại đầu phát — MỘT bước undo «Paste». Lớp phủ: giữ khoảng tương đối, lên trên cùng
   * hàng của nó, gắn vào clip dưới nó. Clip: chèn ripple vào track chính (chỉ `timelineStart` đổi),
   * tên mới không trùng, id mới ⇒ chưa có con dấu ⇒ «chờ cắt». `false` = không dán được gì.
   */
  danBoChep: () => boolean;

  /* ── HÀNG TRÊN THƯỚC — năm cửa, mỗi cửa MỘT bước undo ────────────
     `tracks` nằm trong `HistoryEntry` và trong `snapshotOf`, nên năm action này không phải làm
     gì đặc biệt để ⌘Z chạy: `recordHistory` chụp cả mảng như nó vẫn chụp `sources`. */
  themTrack: (kind: 'overlay' | 'audio', sauId?: string) => void;
  /** Trả `false` khi không xoá được: hàng chính, hay hàng cuối cùng của một họ. */
  xoaTrack: (id: string) => boolean;
  doiTenTrack: (id: string, ten: string) => void;
  doiThuTuTrack: (id: string, buoc: number) => void;
  datCongTacTrack: (id: string, congTac: { locked?: boolean; hidden?: boolean; muted?: boolean }) => void;
  attachOverlayToSegment: (segmentId: string, overlayId: string) => void;

  /**
   * ĐỔI THỨ TỰ CHỒNG của một lớp overlay — `chiSoMoi` là vị trí đích trong mảng `overlays`.
   *
   * Người dựng tự quyết thứ tự chồng bằng kéo–thả; vị trí trên timeline KHÔNG được ngầm quyết định
   * z-order.
   *
   * VÌ SAO KHÔNG THÊM MỘT TRƯỜNG `z` VÀO `OverlayItem`. Thứ tự chồng THẬT của app là THỨ TỰ MẢNG
   * `overlays` — sau đè lên trước — và ba người đọc nó qua `core/thuTuLop.ts`: khung xem
   * (`thuTuLopPhu`), file ra (`thuTu` của add-in → `thuTuGhepLop`), con dấu (`banGhiThuTuChong`). Một
   * trường thứ hai nói cùng một chuyện là hai nguồn sự thật phải giữ khớp ở `projectSchema`, ở undo,
   * ở mọi lượt xoá. Action này chỉ là CÁI TAY để người dựng nắm vào thứ tự đã có.
   *
   * MỘT BƯỚC UNDO cho một cú kéo, như mọi action khác của lane.
   */
  doiThuTuOverlay: (id: string, chiSoMoi: number) => void;

  /**
   * Trỏ một add-in sang clip khác — hoặc sang không clip nào.
   *
   * Đường DUY NHẤT để việc gắn đổi sau khi add-in đã sinh ra, nên nó cũng là đường duy nhất để
   * một overlay/nhạc vừa bị kéo đi thôi trỏ vào một clip nó không còn nằm trên.
   *
   * KHÔNG QUYẾT «NUNG VÀO CLIP NÀO»: việc nung theo GIAO NHAU — `resolveClipAddIns` nung add-in vào
   * MỌI clip nó đè — nên đổi chủ ở đây KHÔNG dời hình ảnh sang clip khác. Hai thứ nó thật sự đổi là
   * LINKAGE (kéo clip thì add-in đi theo) và cửa MỒ CÔI: `segmentId: null` gỡ hết chủ ⇒ add-in không
   * được nung vào đâu nữa, badge NO_CLIP. Hợp đồng đầy đủ ở `core/addInCoverage.ts` và `types.ts`
   * (`overlayIds`).
   */
  reattachAddIn: (
    kind: 'overlay' | 'music',
    addInId: string,
    segmentId: string | null,
  ) => void;

  // Music Track Management
  /**
   * `false` = TỪ CHỐI TRỌN: mọi hàng tiếng đang khoá — cùng hợp đồng `addOverlay` (B-T2, 25/09). Người gọi (nút «Tệp âm
   * thanh…» và giọng đọc AI của lane) dừng ở đó, không chọn và không gắn một id không tồn tại vào clip.
   */
  addMusicTrack: (music: MusicTrack) => boolean;
  /**
   * HIGHLIGHTBAR ĐẶT BẢN NHÁP LÊN THƯỚC — MỘT bước undo: bỏ bed lượt trước (nếu còn), đặt clip mới, thêm bed mới.
   *
   * Từ chối TRỌN, TRƯỚC khi đụng bất cứ thứ gì (R05, 24/09), trả lý do để thanh Highlight nói ra:
   *   · `bedCuKhoa` — bed lượt trước nằm trên hàng tiếng KHOÁ. Xoá nó bị cửa store chặn, nên cứ dựng tiếp là
   *     HAI bed phát chồng nhau (đo 24/09) — thứ chỉ nghe ra khi đã render xong;
   *   · `hetHangTieng` — bản này cần bed mà mọi hàng tiếng đều khoá (`addMusicTrack` sẽ từ chối ⇒ clip mới
   *     nằm đó không nhạc — một bản dựng nửa vời).
   */
  thayBanDungHighlight: (p: { bedCu: string | null; clips: VideoSegment[]; bed: MusicTrack | null }) =>
    'ok' | 'bedCuKhoa' | 'hetHangTieng';
  /**
   * TÁCH ÂM THANH KHỎI MỘT CLIP VIDEO — trả `true` khi đã tách được.
   *
   * Thao tác quen tay của mọi app dựng phim (CapCut «Tách âm thanh», Premiere «Unlink»):
   * tiếng của clip rời xuống lane Audio thành một dải riêng, khớp đúng vị trí thời gian, rồi
   * chỉnh âm lượng / cắt / xoá độc lập với hình.
   */
  tachAmThanh: (segmentId: string) => boolean;
  updateMusicTrack: (id: string, updates: Partial<MusicTrack>) => void;
  /**
   * Trỏ `audioUrl` của một dải sang BẢN TRÍCH nhẹ vừa xong — KHÔNG qua lịch sử.
   *
   * Vì sao có cửa riêng thay vì gọi `updateMusicTrack`: đây không phải một CÚ SỬA của người
   * dựng, nó là cùng một tiếng ấy đọc từ một chỗ rẻ hơn. Cho nó vào ⌘Z thì bấm undo một lần sau
   * khi tách sẽ kéo bed trỏ NGƯỢC lại vào file 551 MB — tức dựng lại nguyên cái lỗi vừa chữa,
   * bằng chính nút sửa lỗi. Và `updateMusicTrack` còn dán nhãn «Edit music» lên một việc không ai
   * làm, đẩy cú sửa thật của người dựng ra khỏi cửa gộp bước (`music:<id>`).
   */
  datUrlPhatThuNhac: (id: string, url: string) => void;
  /**
   * Gắn FILE SẠCH vừa làm xong vào dải đang mang ý định `giongSach` (C10) — KHÔNG qua lịch sử, cùng lẽ
   * `datUrlPhatThuNhac`: ý định đã là một bước undo lúc bấm; file chỉ là cùng ý định ấy vừa có chỗ đọc.
   * Dải đã bị xoá hoặc đã mất ý định (⌘Z) ⇒ không làm gì. Xem `store/lamSachGiong.ts`.
   */
  datFileGiongSach: (id: string, file: { duong: string; url: string }) => void;
  deleteMusicTrack: (id: string) => void;
  attachMusicToSegment: (segmentId: string, musicId: string) => void;

  // UI Selection & Zoom
  setSelectedSegmentId: (id: string | null) => void;
  /** Cmd/Ctrl-click: thêm/bớt một clip khỏi vùng chọn nhiều (giữ anchor là clip vừa bấm). */
  toggleSegmentInSelection: (id: string) => void;
  /** Shift-click: chọn DẢI liên tiếp theo thứ tự TIMELINE, từ mỏ neo tới clip vừa bấm. */
  selectSegmentRangeTo: (id: string) => void;
  /**
   * VÙNG CHỌN TỪ KHUNG KÉO trên chỗ trống của lane (marquee) — tham chiếu
   * `selection` của fabric mà openvideo-timeline dùng (`selectionFullyContained: false` ⇒ CHẠM là
   * chọn) và CapCut. `them` = giữ Shift: CỘNG vào vùng chọn cũ. Gọi mỗi khung trong lúc kéo; tự
   * bỏ qua khi tập id không đổi để không đánh thức mọi thẻ vô ích. Không vào lịch sử: chọn không
   * đổi file ra.
   */
  chonSegmentTheoKhung: (ids: readonly string[], them: boolean, neoUuTien?: string | null) => void;
  /** ⌘⇧A — chọn mọi clip thật (không thanh nguồn, không hàng nhóm), theo thứ tự timeline. */
  selectAllSegments: () => void;
  /** Gom các clip đang chọn (≥2 clip thường) sát nhau rồi gán chung mergeGroupId mới. */
  mergeSelectedSegments: () => boolean;
  /**
   * Turn every real video item on the track into one export group.
   * Source bars are promoted to full-length clips first; a source whose probe is still pending is
   * refused because its real end point is not known yet.
   */
  mergeAllSegments: () => boolean;
  /** Gỡ nhóm gộp — các clip trở lại mỗi clip một file. */
  unmergeGroup: (groupId: string) => void;
  setSelectedOverlayId: (id: string | null) => void;
  /** Cmd/Ctrl-click trên lớp phủ: thêm/bớt một lớp phủ khỏi vùng chọn nhiều. */
  toggleOverlayInSelection: (id: string) => void;
  /** Shift-click trên lớp phủ: chọn dải lớp phủ liên tiếp từ mỏ neo tới lớp vừa bấm. */
  selectOverlayRangeTo: (id: string) => void;
  /** Xoá toàn bộ lớp phủ đang chọn (trừ hàng bị khoá) trong một bước undo. */
  deleteSelectedOverlays: () => boolean;
  /** Double-click overlay trên stage: chọn overlay VÀ đòi CutWorkspace bung sidebar cho Inspector. */
  requestOverlayInspect: (id: string) => void;
  setSelectedMusicTrackId: (id: string | null) => void;
  setTimelineZoom: (zoom: number) => void;

  // Settings & Modals
  setSystemConfig: (config: Partial<SystemConfig>) => void;
  setIsBulkRenderOpen: (open: boolean) => void;
  setIsCSVImportOpen: (open: boolean) => void;
  setIsControlCenterOpen: (open: boolean) => void;

  // Reset / Clear
  clearAll: () => void;
}

/**
 * NHÁNH DẢI NHẠC của ba cửa mốc (`datMoc` · `xoaMoc` · `doiMocAmLuong`) — HM-FC-28.
 *
 * Một hàm cho cả ba để CỬA KHOÁ không thể có ở cửa này mà vắng ở cửa kia (bài học `datMoc` lớp phủ: «khoá chỉ
 * khoá một nửa»). Khoá hỏi HÀNG TIẾNG của dải — cùng `trackKhoa` mà lớp phủ hỏi hàng lớp phủ. `null` = không
 * ghi gì: không phải kênh `amLuong`, không có dải ấy, hàng đang khoá, hoặc phép ghi từ chối (chỉ số hỏng).
 * Nhãn lịch sử và thẻ gộp `moc:<id>:<kênh>` trùng khuôn lớp phủ — bảng lịch sử đọc cùng một câu.
 */
function suaMocNhac(
  state: AppState,
  id: string,
  kenh: KenhDuongCong,
  lam: (m: MusicTrack) => MusicTrack['duongCong'] | null,
  label: string,
): Partial<AppState> | null {
  if (kenh !== 'amLuong') return null;
  const m = state.musicTracks.find((x) => x.id === id);
  if (!m || trackKhoa(state.tracks, m.trackId, 'audio')) return null;
  const cong = lam(m);
  if (cong === null) return null;
  return recordHistory(
    state,
    { musicTracks: state.musicTracks.map((x) => (x.id === id ? { ...x, duongCong: cong } : x)) },
    label,
    `moc:${id}:${kenh}`,
  );
}

/**
 * GIÁ TRỊ TĨNH đang có của một kênh trên một lớp phủ — thứ mốc neo phải mang.
 *
 * Neo phải mang đúng con số mà màn hình ĐANG vẽ, không phải 0 hay một mặc định: đặt mốc đầu tiên
 * cho một logo đang nằm ở 80 % bề ngang mà neo ghi 0 thì logo lập tức nhảy về mép trái — người
 * dựng chưa kéo gì cả và ảnh đã đi mất.
 * Thân hàm dời về `core/chuyenDongMau.ts` (`giaTriNen`, HM-FC-10): preset chuyển động dựng mốc từ ĐÚNG
 * con số này — một hàm, hai người dùng.
 */
const giaTriTinh = giaTriNen;

export const useStore = create<AppState>((set, get) => ({
  videoUrl: null,
  videoName: '',
  videoDuration: 0,
  currentTime: 0,
  nhayGen: 0,
  isPlaying: false,
  renderPreviewOrder: null,
  renderPreviewSnapshot: null,
  videoScale: 1.0,
  videoOffsetX: 0,
  videoOffsetY: 0,

  sourceRef: null,
  probe: null,
  sources: [],
  previewSourceId: null,
  outputDir: '',
  outputDirProposed: false,
  issues: [],
  skippedRows: [],
  csvGroupCount: 0,
  csvFileName: '',
  csvImportedAt: null,
  cutConfirmed: false,
  cutCompletedAt: null,
  cutFingerprints: {},
  ffmpegAvailable: null,
  globalCutMode: 'copy',
  keyframeDrift: {},
  measuredPreciseSpeedX: null,
  cutSettings: { ...DEFAULT_RENDER_SETTINGS },

  logSchema: DEFAULT_LOG_SCHEMA,
  logSchemaPresets: [],
  setLogSchema: (schema) => set({ logSchema: schema }),
  saveLogSchemaPreset: (name) =>
    set((state) => {
      const ten = name.trim();
      if (!ten) return {};
      const cu = state.logSchemaPresets.find((p) => p.name === ten);
      const preset: LogSchema = { ...state.logSchema, id: cu?.id ?? newId(), name: ten };
      const logSchemaPresets = cu
        ? state.logSchemaPresets.map((p) => (p.id === cu.id ? preset : p))
        : [...state.logSchemaPresets, preset];
      return { logSchema: preset, logSchemaPresets };
    }),
  deleteLogSchemaPreset: (id) =>
    set((state) => ({
      logSchemaPresets: state.logSchemaPresets.filter((p) => p.id !== id),
      logSchema: state.logSchema.id === id ? DEFAULT_LOG_SCHEMA : state.logSchema,
    })),

  /* ── PRESET MÀU ──────────────────────────────────────────────────────────────
     Hợp đồng ba dòng, chép nguyên của Retouch (`applyTabPreset`): lưu là chụp ĐÚNG ba trường màu
     của một clip; áp là GHI ĐÈ đúng ba trường ấy; không đụng gì khác của clip. */
  mauPresets: [],
  saveMauPreset: (clipId, ten) =>
    set((state) => {
      const ten2 = ten.trim();
      const clip = state.segments.find((seg) => seg.id === clipId);
      if (!ten2 || !clip) return {};
      const truong = truongMauCuaClip(clip);
      // Không có gì để lưu thì không lưu — một preset rỗng bấm vào chỉ có tác dụng xoá màu, mà
      // việc ấy đã có nút «Đặt lại màu». Giao diện cũng xám nút Lưu, đây là cửa thứ hai.
      if (presetRong(truong)) return {};
      /* Trùng tên là GHI ĐÈ, giữ nguyên id — cùng luật `saveLogSchemaPreset`. Hai preset cùng tên
         với hai nội dung khác nhau là thứ người dùng không có cách nào phân biệt trên màn. */
      const cu = state.mauPresets.find((p) => p.ten === ten2);
      const preset: PresetMau = { id: cu?.id ?? newId('mau'), ten: ten2, ...truong };
      return {
        mauPresets: cu
          ? state.mauPresets.map((p) => (p.id === cu.id ? preset : p))
          : [...state.mauPresets, preset],
      };
    }),
  deleteMauPreset: (id) =>
    set((state) =>
      // Preset đóng kèm là hằng số trong mã, không nằm trong mảng này — lọc theo id vẫn an toàn
      // nếu một id `goc:` lọt vào đây, nhưng chặn sớm cho lời từ chối đọc được ở một chỗ.
      laPresetGoc(id) ? {} : { mauPresets: state.mauPresets.filter((p) => p.id !== id) },
    ),
  applyMauPreset: (id, clipId) => {
    const state = get();
    const preset =
      PRESET_MAU_GOC.find((p) => p.id === id) ?? state.mauPresets.find((p) => p.id === id);
    if (!preset) return;
    /* Bấm preset khi clip đang nằm trong vùng chọn nhiều thì áp cho CẢ VÙNG — cùng cử chỉ mà
       `setSegmentColor` (chuột phải đổi màu clip) đã dạy người dùng, và cùng lý do hàm này tồn
       tại thay vì để bảng thuộc tính gọi `updateSegment` ba mươi lần: ba mươi lần gọi là ba mươi
       mục hoàn tác, ở đây là MỘT. Bấm khi clip NGOÀI vùng chọn thì chỉ mình nó. */
    const targets = state.selectedSegmentIds.includes(clipId) ? state.selectedSegmentIds : [clipId];
    const hit = new Set(targets);
    /* GHI CẢ BA TRƯỜNG, kể cả khi preset không mang LUT — «áp preset X luôn cho ra đúng X» (xem
       core/presetMau.ts). `null` chứ không `undefined`: các trường này đi thẳng vào object clip,
       và `undefined` trong một object đem `JSON.stringify` xuống file dự án là trường BIẾN MẤT,
       tức lần mở sau clip lại mang LUT cũ. */
    const segments = state.segments.map((seg) =>
      hit.has(seg.id)
        ? { ...seg, lutId: preset.lutId, lutCuong: preset.lutCuong, mau: preset.mau }
        : seg,
    );
    set(recordHistory(state, { segments }, 'Apply colour preset'));
  },

  setDaiMauNguon: (clipId, daiMau) => {
    const state = get();
    const goc = state.segments.find((seg) => seg.id === clipId);
    if (!goc) return 0;
    const nguonId = sourceOf(state.sources, goc)?.id ?? null;
    /* Cùng nguồn = cùng `sourceOf` (clip không mang `sourceId` thuộc nguồn chính — một luật, không chép tay).
       Thanh nguồn và dòng tiêu đề mục không bao giờ xuất — không ghi vào chúng. */
    const cungNguon = (seg: VideoSegment) =>
      !seg.isSource && !seg.isGroup && (seg.id === clipId || (nguonId !== null && sourceOf(state.sources, seg)?.id === nguonId));
    let n = 0;
    const segments = state.segments.map((seg) => {
      if (!cungNguon(seg)) return seg;
      n += 1;
      /* GỠ trường khi về mặc định (không ghi `null` xuống file dự án), cùng lẽ `BAY-FAST-CUT.md` §C-63. */
      if (daiMau === null) {
        if (seg.daiMau === undefined) return seg;
        const { daiMau: _bo, ...con } = seg;
        return con as VideoSegment;
      }
      return seg.daiMau === daiMau ? seg : { ...seg, daiMau };
    });
    set(recordHistory(state, { segments }, 'Source colour range'));
    return n;
  },

  setFfmpegAvailable: (ffmpegAvailable) => set({ ffmpegAvailable }),

  setMeasuredPreciseSpeedX: (measuredPreciseSpeedX) => set({ measuredPreciseSpeedX }),

  setCutConfirmed: (cutConfirmed) => set({ cutConfirmed }),
  setCutCompletedAt: (cutCompletedAt) => set({ cutCompletedAt }),

  markSegmentsCut: (entries) => {
    // NHẬN FINGERPRINT ĐÃ CHỤP, KHÔNG TỰ TÍNH TỪ STATE SỐNG. Đọc `state.segments` lúc batch XONG thì
    // một cú trim clip #7 trong lúc lô đang chạy («CLOSE — KEEP CUTTING» là luồng được cổ vũ) gán
    // fingerprint của bản ĐÃ TRIM cho file cắt theo timecode CŨ — cú trim biến mất khỏi bộ theo dõi
    // staleness, pass 2 khẳng định «mọi thứ khớp đĩa» và người dùng giao file sai out-point.
    // Fingerprint phải chụp từ chính danh sách lô đã đóng băng (`segmentsForRun`), tại chỗ lập kế hoạch.
    const state = get();
    const next = { ...state.cutFingerprints };
    for (const { id, fingerprint } of entries) next[id] = fingerprint;
    set({ cutFingerprints: next });
  },

  /**
   * Puts the master on the timeline as a single bar spanning the whole file.
   *
   * Deliberately not exportable and deliberately replaceable: the moment a log is imported this bar
   * is gone, replaced by the log's clips. It exists so that step one of the pipeline produces
   * something visible — a loaded video over an empty timeline reads as "nothing happened".
   *
   * THE BAR IS ADDED EVEN WHEN THE DURATION IS UNKNOWN. On a machine where ffprobe is missing, slow or
   * refuses the container, returning early would put nothing on the track and say nothing about why.
   * An unmeasured bar is stored with `endTime: 0`, which `isProvisionalSource` reads as "length not
   * known yet"; `updateSourceClipDuration` fills it in when the number turns up.
   *
   * Three cases, all of which have to be right:
   *   • empty track      → the bar is added.
   *   • an existing bar  → it is replaced, because this is a different file.
   *   • real clips       → the clips stay. Dropping a full-length bar on top of a cut list somebody
   *                        has been editing would bury it.
   *
   * In all three the cut pipeline is reset. A new source means the confirmation, the "already cut"
   * timestamp and every per-clip fingerprint describe a project that is no longer open, and a
   * confirmation that outlives its list is how an operator cuts 31 files they never reviewed. It
   * resets unconditionally, including on a re-pick of the same file: the worst case is that clips
   * already on disk are offered for cutting again, which `overwrite: false` turns into a skip.
   */
  loadSourceClip: (name, durationSec, opts) => {
    const state = get();

    /* THÊM NGUỒN: thanh của nguồn mới NỐI SAU đuôi nội dung — không thay gì, không
       reset pipeline: các file đã cắt của nguồn chính vẫn nằm trên đĩa và fingerprint của
       chúng vẫn là sự thật. Đo đuôi bằng displayDuration để một thanh provisional (endTime 0,
       vẽ 60 s) không bị thanh mới đè lên chính chỗ nó đang được VẼ. */
    if (opts?.append && opts.sourceId) {
      const known = Number.isFinite(durationSec) && durationSec > 0;
      const contentEnd = state.segments.reduce(
        (end, seg) => Math.max(end, seg.timelineStart + displayDuration(seg)),
        0,
      );
      /* Đi qua recordHistory, CÙNG tag với addSourceEntry vừa gọi ngay trước — hai cú set gộp thành
         MỘT bước «Add source» (cửa sổ coalesce 900 ms). Set trần thì ⌘Z đầu tiên sau khi thêm nguồn
         kéo segments về snapshot TRƯỚC khi có B (mất cả thanh B lẫn nhát cắt trước đó) trong khi
         sidebar vẫn liệt kê B. */
      set(recordHistory(state, {
        segments: [
          ...state.segments,
          {
            id: newId('src'),
            sourceId: opts.sourceId,
            startTime: 0,
            endTime: known ? durationSec : 0,
            timelineStart: contentEnd,
            tag: name,
            isSource: true,
            isRetained: false,
            color: '#475467',
            cutMode: null,
            overlayIds: [],
            musicIds: [],
          },
        ],
      }, 'Add source', `add-source:${opts.sourceId}`));
      return true;
    }

    resetCoalescing();

    const pipelineReset: Partial<AppState> = {
      cutConfirmed: false,
      cutCompletedAt: null,
      cutFingerprints: {},
      // Keyframe drift was measured against the file being replaced, so it is a lie about this one.
      keyframeDrift: {},
      // The job list too. It names the previous project's clips and their output paths, so leaving
      // it up means opening a new video and still reading "31/31 DONE" over footage nothing has cut
      // yet — the render dialog reporting on a file that is no longer open.
      renderJobs: [],
      renderPhase: 'idle',
    };

    // A cut list is already on the track. The clips stay — burying somebody's reviewed log under a
    // full-length bar would be worse than not drawing one — and `false` tells the caller so, rather
    // than letting it announce a load that put nothing on screen.
    if (state.segments.some((s) => !s.isSource)) {
      set(pipelineReset);
      return false;
    }

    const known = Number.isFinite(durationSec) && durationSec > 0;

    // No history entry: this is not an edit the operator made, and undoing back to a bar that
    // points at a file which is no longer loaded is not a state worth being able to reach.
    set({
      ...pipelineReset,
      // Chỉ đổi NHÃN của trạng thái hiện tại, không đẩy mục nào: dòng đầu của bảng lịch sử
      // đọc «Load video» thay vì «Empty project» khi video đã lên — đúng cái vừa xảy ra.
      historyLabel: 'Load video',
      segments: [
        {
          id: newId('src'),
          startTime: 0,
          endTime: known ? durationSec : 0,
          timelineStart: 0,
          tag: name,
          isSource: true,
          isRetained: false,
          color: '#475467',
          cutMode: null,
          overlayIds: [],
          musicIds: [],
        },
      ],
      selectedSegmentId: null,
      selectedSegmentIds: [],
      selectionAnchorId: null,
    });

    return true;
  },

  /**
   * Resolves a provisional source bar once the real length arrives.
   *
   * This writes `endTime`, which layout code may never do — the exception is legitimate because the
   * source bar's `endTime` *is* the file's length rather than a decision about where to cut, and
   * because of the guard below: the instant a log exists, every `endTime` on the track came from
   * column A or B of the operator's spreadsheet and this function refuses to run. It can therefore
   * never reach a logged cut point.
   *
   * Silent about a duration that is not a finite positive number. `Infinity` is a real answer from a
   * `<video>` element on the fragmented MP4s this app exists to cut, and adopting it blanks
   * the app with `RangeError: Invalid array length` while the ruler tried to draw infinite ticks.
   */
  updateSourceClipDuration: (durationSec, sourceId) => {
    const state = get();
    if (!Number.isFinite(durationSec) || durationSec <= 0) return;

    /* Nhắm ĐÚNG thanh của một nguồn. Bỏ trống `sourceId` = nguồn đang preview, vì mọi
       caller cũ đưa số đo từ gương (videoDuration của preview) — đưa số của nguồn A vào thanh
       của nguồn B là đúng lỗi «đo một file, ghi vào file khác». Thanh không mang sourceId là
       thanh của nguồn chính (sources[0]). Guard «có clip thật thì thôi» giữ nguyên hiệu lực
       theo TỪNG nguồn: hàm chỉ map các thanh isSource khớp nguồn, không bao giờ chạm endTime
       đến từ CSV. */
    const mainId = state.sources[0]?.id ?? null;
    const wanted = sourceId ?? state.previewSourceId ?? mainId;
    const matches = (s: VideoSegment) => s.isSource && (s.sourceId ?? mainId) === wanted;

    const bar = state.segments.find(matches);
    if (!bar || bar.endTime === durationSec) return;

    const isPreviewTarget = wanted === (state.previewSourceId ?? mainId);
    set({
      segments: state.segments.map((s) => (matches(s) ? { ...s, endTime: durationSec } : s)),
      // A probe that comes back after the player has already given up leaves `videoDuration` at 0,
      // and that zero is what removes the upper clamp on every trim. Adopt the length we just
      // learned, but never overwrite one that is already established — `setProbe` owns that call.
      // (Chỉ khi số đo thuộc nguồn đang preview: gương chỉ nói về preview.)
      ...(isPreviewTarget && !(state.videoDuration > 0) ? { videoDuration: durationSec } : {}),
    });
  },

  /**
   * Fills in an output folder from the source's own location, so CUT is live on load.
   *
   * The render button is disabled while `cutSettings.outputDir` is empty and cannot say so, which
   * is the whole of "Export is not offered": there is nothing wrong with the batch, the app is just
   * waiting for a folder nobody was asked for. `<source folder>/clips` is what the operator would
   * have picked anyway.
   *
   * Never overrides a chosen folder, and never guesses for the web engine, whose `path` is an
   * opaque `web:` handle id and not a place anything can be written.
   */
  proposeOutputDir: (sourcePath) => {
    const state = get();
    if (state.cutSettings.outputDir || state.outputDir) return;
    if (!sourcePath || sourcePath.startsWith('web:')) return;

    // Take the separator out of the path itself rather than assuming one: the same store runs under
    // a Windows build, where these are backslashes, and a mixed path must not gain a second style.
    const cut = Math.max(sourcePath.lastIndexOf('/'), sourcePath.lastIndexOf('\\'));
    if (cut < 0) return; // A bare filename names no directory, and inventing one would be a guess.

    const outputDir = `${sourcePath.slice(0, cut)}${sourcePath[cut]}clips`;
    set({ outputDir, outputDirProposed: true, cutSettings: { ...state.cutSettings, outputDir } });
  },

  renderJobs: [],
  renderPhase: 'idle',

  setCutSettings: (settings) =>
    set((state) => {
      const cutSettings = { ...state.cutSettings, ...settings };
      // The output folder and the cut mode each live in two places for historical reasons; keep
      // them in step so the render dialog and the control centre never disagree.
      return {
        cutSettings,
        // Đặt qua đây (Control Center, phục hồi từ đĩa) là thư mục CHỌN, không phải đề xuất.
        ...(settings.outputDir !== undefined
          ? { outputDir: settings.outputDir, outputDirProposed: false }
          : {}),
        ...(settings.mode !== undefined ? { globalCutMode: settings.mode } : {}),
      };
    }),

  setVideoScale: (scale) => set({ videoScale: Math.max(0.2, Math.min(4.0, scale)) }),
  setVideoOffset: (x, y) => set({ videoOffsetX: x, videoOffsetY: y }),
  resetVideoTransform: () => set({ videoScale: 1.0, videoOffsetX: 0, videoOffsetY: 0 }),

  /**
   * Ghi handle nguồn của engine + ĐỒNG BỘ danh sách nguồn. Các caller (useLoadSource,
   * restoreSource) đều đi đường THAY nguồn chính/preview, nên: chưa có nguồn nào → sinh entry
   * đầu tiên; có rồi → cập nhật ref của entry đang preview. Không caller nào phải học API mới.
   */
  setSourceRef: (sourceRef) =>
    set((state) => {
      if (!sourceRef) return { sourceRef };
      if (state.sources.length === 0) {
        const entry: SourceEntry = { id: newId('nguon'), ref: sourceRef, probe: null, url: null };
        return { sourceRef, sources: [entry], previewSourceId: entry.id };
      }
      const previewId = state.previewSourceId ?? state.sources[0].id;
      return {
        sourceRef,
        sources: state.sources.map((e) => (e.id === previewId ? { ...e, ref: sourceRef } : e)),
      };
    }),

  addSourceEntry: (ref, opts) => {
    const state = get();
    /* Trần nói ra được: toast của người gọi đọc `tranNguon()`, ở đây chỉ từ chối bằng null.
       Trên bản cài hàm ấy trả `Infinity` nên nhánh này KHÔNG BAO GIỜ chạy — cửa từ chối vẫn để
       nguyên chứ không xoá, vì bản web vẫn còn trần thật (xem `store/sources.ts`). */
    if (state.sources.length >= tranNguon()) return null;
    const entry: SourceEntry = { id: opts?.id ?? newId('nguon'), ref, probe: null, url: null };
    // Thêm nguồn là một bước lịch sử. Tag trùng với loadSourceClip({append}) gọi ngay
    // sau để hai cú set là MỘT bước; đường mở dự án v2 gọi xong thì tự xoá ngăn xếp nên vô hại.
    set(recordHistory(state, {
      sources: [...state.sources, entry],
      // Nguồn ĐẦU TIÊN đi qua đây (đường mở dự án v2) phải thành preview, không thì gương trống.
      ...(state.sources.length === 0 ? previewMirrorsOf(entry) : {}),
    }, 'Add source', `add-source:${entry.id}`));
    return entry.id;
  },

  updateSourceMedia: (id, patch) => {
    const state = get();
    const entry = state.sources.find((e) => e.id === id);
    if (!entry) return;
    const next: SourceEntry = {
      ...entry,
      ...(patch.probe !== undefined ? { probe: patch.probe } : {}),
      ...(patch.url !== undefined ? { url: patch.url } : {}),
    };
    set({
      sources: state.sources.map((e) => (e.id === id ? next : e)),
      // Nguồn đang preview thì gương phải kể cùng một chuyện — nhưng videoDuration đã có số đo
      // tốt thì không để một probe hỏng (null) kéo về 0, cùng luật với setProbe.
      ...(state.previewSourceId === id
        ? {
            ...(patch.url !== undefined ? { videoUrl: next.url ?? '' } : {}),
            ...(patch.probe !== undefined
              ? {
                  probe: next.probe,
                  ...((next.probe?.durationSec ?? 0) > 0
                    ? { videoDuration: next.probe!.durationSec }
                    : {}),
                }
              : {}),
          }
        : {}),
    });
  },

  setPreviewSource: (id, opts) => {
    const state = get();
    if (state.previewSourceId === id) return;
    const entry = state.sources.find((e) => e.id === id);
    /* NGUỒN ẢO của bản dựng sẵn clip ramp (`services/banDungRamp.ts`): chỉ URL + id + probe (sàn seek 0, fps) theo bản dựng;
       độ dài/tên/ref vẫn là của NGUỒN THẬT của clip — `videoDuration` nuôi trần tỉa và cảnh báo quá đuôi của nguồn. */
    const ao = entry ? null : nguonBanDung(id);
    const goc = ao ? sourceOf(state.sources, state.segments.find((s) => TIEN_TO_BAN_DUNG + s.id === id)) : null;
    if (!entry && !(ao && goc)) return;
    // CHỈ gương + dừng phát. Tuyệt đối không đi qua setVideoSource — nó releaseUrl + clearThumbs
    // + xoá probe, tức đốt cache của nguồn đang rời khỏi màn.
    // `keepPlaying` giữ máy chạy cho cú nhảy xuyên nguồn lúc đang phát (xem interface).
    const guongGoc = entry ? null : previewMirrorsOf(goc!);
    const guong = entry ? previewMirrorsOf(entry) : { ...guongGoc!, videoDuration: guongGoc!.videoDuration || state.videoDuration,
      videoUrl: ao!.url ?? '', probe: ao!.probe, previewSourceId: id };
    set({ ...guong, ...(opts?.keepPlaying ? {} : { isPlaying: false }) });
  },

  swapSourceMedia: (id, moi) => {
    const state = get();
    const entry = state.sources.find((e) => e.id === id);
    if (!entry) return false;
    // Ô ảnh của path cũ là cache dựng lại được — dọn để filmstrip vẽ lại từ bản sạch, cùng
    // phép với `removeSource`. KHÔNG releaseUrl/releaseWebMedia: mục lịch sử vừa chụp còn giữ
    // entry cũ, ⌘Z phải trả về một nguồn phát được.
    clearThumbsFor(entry.ref.path);
    const next: SourceEntry = {
      ...entry,
      // Tên GIỮ NGUYÊN tên gốc — xem docstring interface. sizeBytes theo file mới vì trần
      // `maxSourceBytes` và dòng «cỡ file» phải nói về file đang thật sự được đọc.
      ref: { ...entry.ref, path: moi.path, sizeBytes: moi.sizeBytes },
      // Bản sạch cùng thời lượng với nguồn — probe mới hỏng (null) thì GIỮ probe cũ, để
      // videoDuration/kẹp trim không tụt về 0 dưới chân các clip đang sống.
      probe: moi.probe ?? entry.probe,
      url: moi.url,
    };
    resetCoalescing();
    set(recordHistory(state, {
      sources: state.sources.map((e) => (e.id === id ? next : e)),
      // Nguồn đang preview thì gương kể cùng một chuyện ngay — người dùng phải THẤY bản sạch mà
      // không cần bấm gì thêm.
      ...(state.previewSourceId === id ? { ...previewMirrorsOf(next), isPlaying: false } : {}),
    }, 'Remove watermark'));
    return true;
  },

  relinkPaths: (moi, urls) => {
    if (moi.size === 0) return [];
    const state = get();
    const relinkedSourceIds: string[] = [];
    let previewChanged = false;
    let nextPreviewEntry: SourceEntry | null = null;

    const sources = state.sources.map((entry) => {
      const newPath = moi.get(entry.ref.path);
      if (!newPath) return entry;
      clearThumbsFor(entry.ref.path);
      xoaSongCua(khoaNguonNhac(entry.ref.path, entry.url ?? ''));
      relinkedSourceIds.push(entry.id);
      const nextUrl = urls.get(newPath) ?? entry.url;
      const next: SourceEntry = {
        ...entry,
        ref: { ...entry.ref, path: newPath },
        url: nextUrl,
      };
      if (entry.id === state.previewSourceId) {
        previewChanged = true;
        nextPreviewEntry = next;
      }
      return next;
    });

    const overlays = state.overlays.map((ov) => {
      if (!ov.sourcePath) return ov;
      const newPath = moi.get(ov.sourcePath);
      if (!newPath) return ov;
      const nextUrl = urls.get(newPath);
      return {
        ...ov,
        sourcePath: newPath,
        ...(nextUrl ? { contentUrl: nextUrl } : {}),
      };
    });

    const musicTracks = state.musicTracks.map((m) => {
      if (!m.sourcePath) return m;
      const newPath = moi.get(m.sourcePath);
      if (!newPath) return m;
      xoaSongCua(khoaNguonNhac(m.sourcePath, m.audioUrl));
      const nextUrl = urls.get(newPath);
      return {
        ...m,
        sourcePath: newPath,
        ...(nextUrl ? { audioUrl: nextUrl } : {}),
      };
    });

    resetCoalescing();
    set(
      recordHistory(
        state,
        {
          sources,
          overlays,
          musicTracks,
          ...(previewChanged && nextPreviewEntry
            ? { ...previewMirrorsOf(nextPreviewEntry), isPlaying: false }
            : {}),
        },
        'Relink missing files',
      ),
    );
    return relinkedSourceIds;
  },

  removeSource: (id) => {
    const state = get();
    const entry = state.sources.find((e) => e.id === id);
    if (!entry) return { removed: false, clipCount: 0 };
    const mainId = state.sources[0]?.id ?? null;
    const owns = (s: VideoSegment) => (s.sourceId ?? mainId) === id;

    // Còn clip THẬT trỏ vào nguồn này thì từ chối, kèm số clip để toast gọi đúng tên: xoá nguồn
    // dưới chân clip là mọi reader fallback về nguồn chính — clip lặng lẽ trỏ sai file.
    const clipCount = state.segments.filter((s) => owns(s) && !s.isSource).length;
    if (clipCount > 0) return { removed: false, clipCount };

    // KHÔNG thu hồi URL/web media ở đây — mục lịch sử vừa ghi còn giữ entry này
    // và ⌘Z phải trả về một nguồn phát được. Chỉ ô ảnh (cache, dựng lại được) là dọn ngay; URL
    // vào nghĩa địa, clearAll thu hồi thật.
    clearThumbsFor(entry.ref.path);
    /* …và CẢ dải sóng của nguồn ấy. Hai dòng đứng cạnh nhau là có chủ ý, cùng
       nếp với `clearAll`: mỗi lần app mọc thêm một tài sản SINH RA thì đây là một trong những
       chỗ nó phải được ghi tên. Đường này an toàn vì hàm đã từ chối ngay trên khi còn clip thật
       trỏ vào nguồn — tới được đây thì không thẻ nào còn cần kim tự tháp này nữa.
       ⌘Z trả nguồn về thì sóng giải mã lại (vài trăm ms) — đúng cái giá `clearThumbsFor` đã nhận
       cho ô ảnh, và rẻ hơn hẳn việc giữ một kim tự tháp mồ côi trong LRU. */
    xoaSongCua(khoaNguonNhac(entry.ref.path, entry.url ?? ''));
    removedSourceGraveyard.push(entry);

    const sources = state.sources.filter((e) => e.id !== id);
    const segments = state.segments.filter((s) => !owns(s));
    const nextPreview =
      state.previewSourceId === id ? (sources[0] ?? null) : null;

    resetCoalescing();
    set(recordHistory(state, {
      sources,
      segments,
      keyframeDrift: pruneById(state.keyframeDrift, segments),
      // Preview đang đứng trên nguồn vừa xoá thì lùi về nguồn chính; xoá nguồn CUỐI CÙNG thì
      // gương về trạng thái «chưa có video» như clearAll vẫn đặt.
      ...(state.previewSourceId === id
        ? nextPreview
          ? previewMirrorsOf(nextPreview)
          : {
              videoUrl: null,
              videoName: '',
              videoDuration: 0,
              probe: null,
              sourceRef: null,
              previewSourceId: null,
            }
        : {}),
    }, 'Remove source'));
    return { removed: true, clipCount: 0 };
  },

  promoteSourceBar: (id) => {
    const state = get();
    const bar = state.segments.find((s) => s.id === id && s.isSource);
    if (!bar) return false;
    if (isProvisionalSource(bar)) {
      storeNotice('warn', 'Using {name} whole needs its real length - the probe has not come back yet. Wait a moment, then try again.', {
        name: bar.tag,
      });
      return false;
    }
    resetCoalescing();
    const promoted: VideoSegment = {
      ...bar,
      ...masterBecomesClip(handCutName(nextHandCutNumber(state.segments)), clipColorAt(0)),
    };
    set(
      recordHistory(
        state,
        {
          segments: state.segments.map((s) => (s.id === id ? promoted : s)),
          selectedSegmentId: id,
          selectedSegmentIds: [id],
          selectionAnchorId: id,
        },
        'Use whole video',
      ),
    );
    return true;
  },

  promoteLoadedMaster: (sourceId) => {
    const state = get();
    const mainId = state.sources[0]?.id ?? null;
    const wanted = sourceId ?? state.previewSourceId ?? mainId;
    const bar = state.segments.find(
      (s) => s.isSource && !s.isGroup && !isProvisionalSource(s) && (s.sourceId ?? mainId) === wanted,
    );
    if (!bar) return false;

    const promoted: VideoSegment = {
      ...bar,
      ...masterBecomesClip(handCutName(nextHandCutNumber(state.segments)), clipColorAt(0)),
    };
    const patch: Partial<AppState> = {
      segments: state.segments.map((s) => (s.id === bar.id ? promoted : s)),
      selectedSegmentId: bar.id,
      selectedSegmentIds: [bar.id],
      selectionAnchorId: bar.id,
    };

    /* HAI CÂU CHUYỆN UNDO KHÁC NHAU, VÀ ĐÓ LÀ LÝ DO HÀM NÀY KHÔNG GỌI THẲNG `promoteSourceBar`.
       · NGUỒN ĐẦU TIÊN: `loadSourceClip` CỐ Ý không đẩy mục lịch sử nào (nó chỉ đổi nhãn thành
         `Load video`). Nếu ở đây đẩy một mục thì ⌘Z ngay sau khi nạp trả về đúng cái thanh master
         KHÔNG DÙNG ĐƯỢC mà hàm này sinh ra để bỏ đi. Nên: `set` trần, giữ nguyên nhãn `Load video`.
       · NGUỒN THÊM VÀO: `addSourceEntry` + `loadSourceClip({append})` đã đẩy một mục gộp dưới tag
         `add-source:<id>` (cửa sổ coalesce 900 ms). Dùng LẠI đúng tag ấy nên cú thăng cấp nhập vào
         cùng một bước «Add source»: ⌘Z gỡ TRỌN nguồn B, không trả nó về trạng thái nửa vời. */
    const laNguonChinh = wanted === mainId;
    set(laNguonChinh ? patch : recordHistory(state, patch, 'Add source', `add-source:${wanted}`));
    return true;
  },

  /**
   * Stores the ffprobe result and adopts its duration.
   *
   * ffprobe reads the container, so it is right about the fragmented-MP4 masters where the
   * `<video>` element answers `Infinity`. Where the two disagree this one wins — but a probe that
   * came back without a usable duration must not wipe a duration the player already established.
   */
  setProbe: (probe) => {
    const state = get();
    const duration = probe?.durationSec ?? 0;
    const usable = Number.isFinite(duration) && duration > 0;
    // Gương ghi thì entry đang preview ghi theo: probe là CỦA MỘT NGUỒN, và mọi caller
    // cũ của setProbe đều vừa đặt nguồn ấy làm preview (loadFrom/restoreSource).
    const previewId = state.previewSourceId;
    const sources = previewId
      ? state.sources.map((e) => (e.id === previewId ? { ...e, probe } : e))
      : state.sources;
    set(usable ? { probe, videoDuration: duration, sources } : { probe, sources });
  },

  setOutputDir: (outputDir) =>
    set((state) => ({
      outputDir,
      outputDirProposed: false,
      cutSettings: { ...state.cutSettings, outputDir },
    })),

  setKeyframeDrifts: (drifts) =>
    set((state) => ({ keyframeDrift: { ...state.keyframeDrift, ...drifts } })),

  setRenderJobs: (renderJobs) => set({ renderJobs }),

  updateRenderJob: (segmentId, updates) =>
    set((state) => ({
      renderJobs: state.renderJobs.map((job) =>
        job.segmentId === segmentId ? { ...job, ...updates } : job,
      ),
    })),

  /* Không có renderError/renderStartedAt/renderFinishedAt: chữ lỗi người dùng thấy đi qua
     `setResult` của BulkRenderModal, không qua store. Cần mốc thời gian render thì thêm khi CÓ chỗ
     đọc. */
  setRenderPhase: (phase) => set({ renderPhase: phase }),

  /**
   * Moves a clip to another index. Reordering is a timeline operation: positions are renumbered in
   * the new array order and packed if Magnet is on, and source timecodes are untouched.
   *
   * Kept because several callers use it directly. A drag should go through
   * `beginSegmentDrag`/`endSegmentDrag` instead — calling this on every mousemove rebuilds the track
   * and re-renders every card per pointer event.
   */
  reorderSegments: (startIndex, endIndex) => {
    const state = get();
    const relaid = reorderedSegments(state.segments, startIndex, endIndex);
    if (!relaid) return;

    const packed = state.mainTrackMagnet ? packTimeline(relaid) : relaid;
    set(recordHistory(state, relayout(state, packed), 'Reorder clips'));
  },

  segments: [],
  overlays: [],
  musicTracks: [],
  tracks: tracksMacDinh(),
  boChep: null,

  selectedSegmentId: null,
  selectedSegmentIds: [],
  selectionAnchorId: null,
  selectedOverlayId: null,
  selectedOverlayIds: [],
  overlaySelectionAnchorId: null,
  khungOverlayHien: false,
  overlayVuaThemId: null,
  selectedMusicTrackId: null,
  overlayInspectNonce: 0,
  timelineZoom: 40,

  dragState: null,
  snapGuideSec: null,
  bladeCutSec: null,

  beginSegmentDrag: (id, memberIdsTuThe) => {
    const segments = get().segments;
    const index = segments.findIndex((s) => s.id === id);
    if (index < 0) return;
    const held = segments[index];
    /* Thẻ có thể đưa sẵn danh sách thành viên (vùng chọn nhiều + nhóm gộp của từng thành viên —
       xem `handlePointerDown` của SegmentCard). Chỉ nhận khi danh sách CÓ chính clip đang cầm và
       mọi id còn sống; không thì suy như cũ: trọn nhóm gộp, hoặc một mình. */
    const daCho = memberIdsTuThe?.filter((mid) => segments.some((s) => s.id === mid));
    const memberIds =
      daCho && daCho.length > 0 && daCho.includes(id)
        ? daCho
        : held.mergeGroupId
          ? timelineOrder(segments)
              .filter((segment) => segment.mergeGroupId === held.mergeGroupId)
              .map((segment) => segment.id)
          : [id];
    const memberSet = new Set(memberIds);
    const first = segments.findIndex((segment) => memberSet.has(segment.id));
    const targetIndex = segments
      .slice(0, Math.max(0, first))
      .filter((segment) => !memberSet.has(segment.id)).length;
    set({ dragState: { id, memberIds, offsetPx: 0, targetIndex } });
  },

  /**
   * The hot path: this is the only thing a drag writes, and it writes nothing but a proposal.
   *
   * The identity check matters more than it looks. A pointer sitting still still emits events, and
   * a fresh object on each one would re-render the dragged card dozens of times a second for a
   * position that has not changed.
   */
  updateSegmentDrag: (offsetPx, targetIndex) => {
    const { dragState } = get();
    if (!dragState) return;
    if (dragState.offsetPx === offsetPx && dragState.targetIndex === targetIndex) return;
    set({ dragState: { ...dragState, offsetPx, targetIndex } });
  },

  /**
   * Ends the gesture: `commit` drops the clip where it was dragged, `false` puts it back (Escape).
   *
   * The entire reorder happens here, once, from the final index — so a three-second drag across
   * thirty clips costs one array rebuild and one undo entry instead of one of each per mousemove.
   *
   * The snap guide is cleared either way. It belongs to the gesture, and a line left drawn on the
   * timeline after the drop is the first thing anyone notices.
   */
  endSegmentDrag: (commit) => {
    const state = get();
    const drag = state.dragState;
    if (!drag) return;

    if (commit && drag.memberIds.length > 1) {
      const memberSet = new Set(drag.memberIds);
      const byId = new Map(state.segments.map((segment) => [segment.id, segment]));
      const members = drag.memberIds.flatMap((id) => {
        const segment = byId.get(id);
        return segment ? [segment] : [];
      });
      if (members.length === drag.memberIds.length) {
        const remaining = state.segments.filter((segment) => !memberSet.has(segment.id));
        const at = Math.max(0, Math.min(drag.targetIndex, remaining.length));
        const reordered = [...remaining.slice(0, at), ...members, ...remaining.slice(at)];
        const sameOrder = reordered.every((segment, i) => segment.id === state.segments[i]?.id);
        const next = state.mainTrackMagnet ? packTimelineByArrayOrder(reordered) : reordered;
        const changed = !sameOrder || next.some((segment, i) => segment !== state.segments[i]);
        // Nhãn lịch sử nói đúng cái vừa xảy ra: khối là MỘT nhóm gộp, hay là vùng chọn nhiều.
        const cungNhomGop = members.every(
          (m) => m.mergeGroupId !== undefined && m.mergeGroupId === members[0].mergeGroupId,
        );
        if (changed) {
          set({
            ...recordHistory(
              state,
              relayout(state, next),
              cungNhomGop ? 'Reorder merge group' : 'Reorder clips',
            ),
            dragState: null,
            snapGuideSec: null,
          });
          return;
        }
      }
      set({ dragState: null, snapGuideSec: null });
      return;
    }

    const startIndex = commit ? state.segments.findIndex((s) => s.id === drag.id) : -1;
    // A clip deleted mid-drag, or dropped back where it started, reorders nothing.
    const relaid =
      startIndex < 0
        ? null
        : reorderedSegments(state.segments, startIndex, drag.targetIndex, state.mainTrackMagnet);

    if (!relaid) {
      /* THẢ TẠI CHỖ VỚI MAGNET BẬT VẪN DỒN KHÍT. Một khe có sẵn trên track (dự án cũ, phiên v1, hay
         một đường sinh khe chưa ai biết) thì cú kéo-thả-tại-chỗ — thao tác tự nhiên nhất để «cho nó
         dính lại» — phải dồn khít. Pack không đổi gì thì trả về y nguyên tham chiếu (packTimeline bảo
         đảm), nên không đẻ mục hoàn tác rỗng: chỉ ghi lịch sử khi thật sự có clip dời chỗ. */
      if (state.mainTrackMagnet) {
        const packed = packTimeline(state.segments);
        if (packed.some((seg, i) => seg !== state.segments[i])) {
          set({
            ...recordHistory(state, relayout(state, packed), 'Reorder clips'),
            dragState: null,
            snapGuideSec: null,
          });
          return;
        }
      }
      set({ dragState: null, snapGuideSec: null });
      return;
    }

    const packed = state.mainTrackMagnet ? packTimeline(relaid) : relaid;

    set({
      ...recordHistory(state, relayout(state, packed), 'Reorder clips'),
      dragState: null,
      snapGuideSec: null,
    });
  },

  setSnapGuide: (sec) => {
    // Same reason as `updateSegmentDrag`: called from inside a mousemove, so an unchanged value
    // must not produce a store write.
    if (get().snapGuideSec === sec) return;
    set({ snapGuideSec: sec });
  },

  setBladeCut: (sec) => {
    // Cùng lẽ với `setSnapGuide` ngay trên: hàm này bị gọi từ TRONG một `pointermove`, tức vài
    // chục lần mỗi giây khi rê dao dọc một clip. Một giá trị không đổi mà vẫn `set` là một lượt
    // vẽ lại thanh REC và vạch xem trước cho mỗi cái rung tay.
    if (get().bladeCutSec === sec) return;
    set({ bladeCutSec: sec });
  },

  systemConfig: {
    timelineZoom: 40,
  },

  previewFraming: DEFAULT_PREVIEW_FRAMING,
  setPreviewFraming: (previewFraming) => set({ previewFraming }),

  // BẬT SẴN: track chính dồn khít kiểu CapCut là hành vi người dựng mong đợi khi mở app; ai cần xếp
  // tự do thì tắt — công tắc ở ngay trên timeline, và bật lại là một bước hoàn tác được.
  mainTrackMagnet: true,
  autoSnapping: true,
  // BẬT SẴN: chỉ có tác dụng với dải đã dò nhịp (bed của «Dựng highlight»); dải tự kéo vào không có nhịp.
  hitNhip: true,
  // TẮT SẴN: overlay/nhạc là lớp timeline ĐỘC LẬP như CapCut/Premiere — kéo
  // clip không tự lôi chúng theo. Đây là giá trị cho máy CHƯA có blob settings; máy đã lưu LINK
  // thì `host.initCutSettings` đặt lại theo blob (settingsService — cùng luật «không lật ý đã lưu»).
  trackLinkage: false,

  toolMode: 'select',
  setToolMode: (mode) => set({ toolMode: mode }),

  undoStack: [],
  redoStack: [],
  historyLabel: HISTORY_LABEL_EMPTY,
  isHistoryOpen: false,

  toggleMainTrackMagnet: () => {
    const state = get();
    const mainTrackMagnet = !state.mainTrackMagnet;
    if (!mainTrackMagnet) {
      set({ mainTrackMagnet });
      return;
    }
    // Turning Magnet on re-lays the clips immediately, which is a visible change and has to be
    // undoable in one step.
    set(
      recordHistory(
        state,
        {
          mainTrackMagnet,
          ...relayout(state, packTimeline(state.segments)),
        },
        'Magnet on',
      ),
    );
  },

  toggleAutoSnapping: () => set((state) => ({ autoSnapping: !state.autoSnapping })),
  toggleHitNhip: () => set((state) => ({ hitNhip: !state.hitNhip })),
  toggleTrackLinkage: () => set((state) => ({ trackLinkage: !state.trackLinkage })),

  undo: () => {
    const state = get();
    const { undoStack, redoStack } = state;
    if (undoStack.length === 0) return;

    const previous = undoStack[undoStack.length - 1];
    resetCoalescing();

    set({
      ...previous,
      undoStack: undoStack.slice(0, -1),
      redoStack: [snapshotOf(state), ...redoStack].slice(0, HISTORY_LIMIT),
      // The selected clip may not exist in the restored state.
      selectedSegmentId: previous.segments.some((s) => s.id === state.selectedSegmentId)
        ? state.selectedSegmentId
        : null,
      selectedSegmentIds: state.selectedSegmentIds.filter((id) =>
        previous.segments.some((s) => s.id === id),
      ),
      keyframeDrift: pruneById(state.keyframeDrift, previous.segments),
      // Undo restores clips with a plain `set` and so bypasses `recordHistory`. Without this it
      // could confirm a list, undo a trim, and cut a batch whose CONFIRM described other files.
      ...confirmationInvalidation(state, previous.segments, previous.overlays, previous.musicTracks, previous.tracks),
      // Sources về theo mục ⇒ gương preview phải kể cùng một chuyện.
      ...previewReconcile(state, previous.sources),
    });
  },

  redo: () => {
    const state = get();
    const { undoStack, redoStack } = state;
    if (redoStack.length === 0) return;

    const next = redoStack[0];
    resetCoalescing();

    set({
      ...next,
      undoStack: [...undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT),
      redoStack: redoStack.slice(1),
      selectedSegmentId: next.segments.some((s) => s.id === state.selectedSegmentId)
        ? state.selectedSegmentId
        : null,
      selectedSegmentIds: state.selectedSegmentIds.filter((id) =>
        next.segments.some((s) => s.id === id),
      ),
      keyframeDrift: pruneById(state.keyframeDrift, next.segments),
      ...confirmationInvalidation(state, next.segments, next.overlays, next.musicTracks, next.tracks),
      ...previewReconcile(state, next.sources),
    });
  },

  jumpHistory: (index) => {
    const { undoStack, redoStack } = get();
    const current = undoStack.length;
    const target = Math.max(0, Math.min(undoStack.length + redoStack.length, index));
    // Lặp qua chính `undo`/`redo` chứ không ghép một `set` lớn: hai đường ấy còn lo chọn clip, tỉa
    // keyframe drift và huỷ xác nhận CONFIRM — chép lại logic ấy ở đây là hai chỗ để lệch nhau.
    // Mỗi lượt đọc `get()` mới, nên vòng lặp luôn thấy ngăn xếp vừa đổi.
    for (let step = current; step > target; step -= 1) get().undo();
    for (let step = current; step < target; step += 1) get().redo();
  },

  setIsHistoryOpen: (open) => set({ isHistoryOpen: open }),

  /** Explicit checkpoint, for a caller that wants one undo entry around several edits. */
  pushHistory: (label = HISTORY_LABEL_FALLBACK) => {
    const state = get();
    resetCoalescing();
    set({
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT),
      redoStack: [],
      historyLabel: label,
    });
  },

  /**
   * Opens a gesture: every edit until `endHistoryTransaction` folds into the snapshot taken here.
   * Optional — drags and trims coalesce on their own — but useful for a multi-step operation that
   * should undo as one.
   */
  beginHistoryTransaction: (label) => {
    transactionDepth += 1;
    if (transactionDepth !== 1) return;
    transactionRedoStack = get().redoStack;
    // Có nhãn sẵn thì khoá; không thì thao tác đầu tiên bên trong đặt (xem `recordHistory`).
    transactionLabelSet = label !== undefined;
    get().pushHistory(label);
  },

  endHistoryTransaction: () => {
    transactionDepth = Math.max(0, transactionDepth - 1);
    if (transactionDepth === 0) {
      const redoTruoc = transactionRedoStack;
      transactionRedoStack = null;
      transactionLabelSet = false;
      resetCoalescing();
      /* ═══ CỬ CHỈ KHÔNG ĐỔI GÌ ⇒ KHÔNG ĐỂ LẠI BƯỚC UNDO (R05, 24/09) ═══════════════════════════════════════
         `beginHistoryTransaction` chụp ảnh NGAY khi mở, nên một cú kéo mà mọi bản vá bên trong đều bị cửa store
         từ chối (hàng khoá) vẫn để lại một bước «Edit» không đổi gì — VÀ đã xoá sạch redo. Đo 24/09: kéo thân
         lớp phủ trên hàng khoá ⇒ undo +1, redo 1 → 0, ⌘Z không đổi gì. Giao diện nay không mở cử chỉ trên hàng
         khoá, nhưng lời hứa «không bước rỗng» phải đứng ở CỬA ĐÓNG, không ở từng người gọi. So bằng THAM CHIẾU
         từng trường của ảnh chụp: rẻ, và chỉ có thể sai về phía GIỮ thừa (một mảng mới y hệt vẫn tính là đổi) —
         không bao giờ bỏ nhầm một thay đổi thật. */
      const state = get();
      const mo = state.undoStack[state.undoStack.length - 1];
      if (redoTruoc !== null && mo && (Object.keys(mo) as (keyof HistoryEntry)[])
        .every((k) => k === 'historyLabel' || mo[k] === (state as unknown as HistoryEntry)[k])) {
        set({ undoStack: state.undoStack.slice(0, -1), redoStack: redoTruoc, historyLabel: mo.historyLabel });
      }
    }
  },

  /**
   * Abandons the gesture: the state goes back to the snapshot, and the snapshot itself is dropped.
   *
   * Escape during a drag or a trim is the caller. Closing the transaction normally would leave an
   * undo entry that changes nothing visible and — because `pushHistory` clears redo — would also
   * have cost the operator their redo history for an edit they explicitly cancelled.
   */
  cancelHistoryTransaction: () => {
    // Nothing open means nothing of ours on the stack, and popping someone else's undo entry would
    // be far worse than ignoring a stray Escape.
    if (transactionDepth === 0) return;
    transactionDepth -= 1;
    if (transactionDepth > 0) return;

    const state = get();
    const restoredRedo = transactionRedoStack;
    transactionRedoStack = null;
    transactionLabelSet = false;
    resetCoalescing();

    // `opened` mang cả `historyLabel` cũ, nên nhãn cũng về đúng trạng thái trước cử chỉ.
    const opened = state.undoStack[state.undoStack.length - 1];
    if (!opened) return;

    set({
      ...opened,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: restoredRedo ?? state.redoStack,
      selectedSegmentId: opened.segments.some((s) => s.id === state.selectedSegmentId)
        ? state.selectedSegmentId
        : null,
    });
  },

  isBulkRenderOpen: false,
  isCSVImportOpen: false,
  isControlCenterOpen: false,

  /**
   * Points the app at a new preview source.
   *
   * Any probe or keyframe measurement taken against the previous file is a lie about this one, so
   * both are dropped. The engine handle survives only if it names the same file, which means it
   * does not matter whether the caller sets the handle before or after this.
   */
  setVideoSource: (url, name, duration = 0) => {
    const state = get();
    releaseUrl(state.videoUrl);
    // Ô ảnh của clip được khoá theo đường dẫn nguồn, nên nguồn mới là cache cũ thành rác chết:
    // không ai hỏi tới, nhưng vẫn giữ RAM và giữ worker <video> mở trên file cũ.
    clearThumbs();

    set({
      videoUrl: url,
      videoName: name,
      videoDuration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      currentTime: 0,
      nhayGen: state.nhayGen + 1,
      isPlaying: false,
      // THAY nguồn giữa buổi chiếu «xem như file ra»: danh sách phát và snapshot đều nói về
      // thế giới cũ — gỡ chế độ ngay tại đây, đừng để nút transport hiện «đang bật» trên track mới.
      renderPreviewOrder: null,
      renderPreviewSnapshot: null,
      probe: null,
      keyframeDrift: {},
      sourceRef: state.sourceRef && state.sourceRef.name === name ? state.sourceRef : null,
      // Đây là đường THAY nguồn preview, nên entry đang preview nhận url/probe mới theo —
      // nhưng chỉ khi đúng là cùng một cái tên (cùng phép giữ-lại của sourceRef ngay trên).
      sources: state.sources.map((e) =>
        e.id === state.previewSourceId && e.ref.name === name
          ? { ...e, url: url || null, probe: null }
          : e,
      ),
    });
  },

  /**
   * `Infinity` is a real answer from a `<video>` element, not a caller bug: a fragmented MP4 — what
   * `ffmpeg -f concat ... -movflags frag_keyframe+empty_moov`, OBS and every piped concat produce,
   * which is exactly the merged master this app exists to cut — reports it. A check like
   * `dur && !isNaN(dur) && dur > 0` lets `Infinity` through, and the Timeline then builds an infinite
   * array of ruler ticks and blanks the app with `RangeError: Invalid array length`. Anything that is
   * not a finite positive number means "duration unknown" and is stored as 0.
   */
  setVideoDuration: (duration) =>
    set({ videoDuration: Number.isFinite(duration) && duration > 0 ? duration : 0 }),

  setCurrentTime: (time, opts) => {
    const { videoDuration, segments, overlays, musicTracks, nhayGen } = get();
    // No `|| 3600` fallback: a hard-coded ceiling puts the last row of a long log out of reach
    // whenever the CSV is imported before the video has loaded.
    //
    // Trần là MAX(độ dài nguồn, đuôi nội dung timeline): kẹp theo mỗi videoDuration thì một clip được
    // KÉO ra sau mốc đó (timeline cho kéo tự do) là playhead không bao giờ với tới nó nữa: không phát
    // được, không đặt điểm cắt được, mà không có một lời nào giải thích.
    /* Đuôi clip đo bằng GIÂY THƯỚC — `exactTimelineDuration`, không đoạn nguồn: clip 0,5× dài 20 s trên
       thước của một video 10 s phải phát được cả nửa sau. Không sàn vẽ 0,2 s: thanh nguồn chưa probe
       (đoạn 0) vẫn không nới trần. */
    const contentEnd = segments.reduce(
      (end, seg) => Math.max(end, seg.timelineStart + exactTimelineDuration(seg)),
      0,
    );
    /* ĐUÔI ADD-IN CŨNG LÀ NỘI DUNG. Lane Overlay và lane Audio cũng là timeline: tiếng tách dời tới
       phút 6 trên một video 5 phút, hay một file nhạc dài hơn video, đều nằm sau `contentEnd` — kẹp
       REC ở phút 5 là phần sau không nghe thử được, không đặt được điểm cắt, không một lời giải thích.

       CÙNG hàm `mocAddInXaNhat` mà thước (`rulerDuration`) và phím tắt (`rulerSpan`) đọc, nên KHÔNG có
       cảnh thước vẽ tới phút 6 mà đầu đọc dừng ở phút 5. */
    const addInEnd = mocAddInXaNhat(overlays, musicTracks);
    const upper = Math.max(videoDuration > 0 ? videoDuration : 0, contentEnd, addInEnd)
      || Number.POSITIVE_INFINITY;
    const kep = Math.max(0, Math.min(upper, time));
    /* Đóng dấu cú nhảy TRONG CÙNG một `set` — người nghe (`AudioBed`) không bao giờ thấy giây mới
       mà chưa thấy dấu. Kẹp về đúng chỗ cũ vẫn đóng dấu: vô hại, vì bed còn đòi đích phải lệch
       khỏi quãng giờ-thật giải thích được mới nắn. */
    set(opts?.lienTuc ? { currentTime: kep } : { currentTime: kep, nhayGen: nhayGen + 1 });
  },

  setIsPlaying: (playing) => set({ isPlaying: playing }),

  /*
   * XEM NHƯ FILE RA — hai action nhỏ, mọi luật «phát gì, theo thứ tự nào» nằm ở hàm thuần
   * renderPreview* (timeMap.ts) và ở chính buildExportPlan; store chỉ giữ cờ + nguyên trạng.
   * KHÔNG ghi history: đây là trạng thái phát, cùng loại setCurrentTime — undo không được đụng.
   */
  enterRenderPreview: (order) => {
    const state = get();
    if (state.renderPreviewOrder) return; // đã ở trong chế độ — vào chồng là mất snapshot gốc
    const entry = renderPreviewEntryTarget(state.segments, order);
    if (entry === null) {
      storeNotice('warn', 'Nothing to preview - no clip is ticked KEEP, so the render would write no file.');
      return;
    }
    set({
      renderPreviewOrder: order,
      renderPreviewSnapshot: {
        currentTime: state.currentTime,
        previewSourceId: state.previewSourceId,
      },
    });
    // Qua setCurrentTime để ăn đúng phép kẹp trần; effect «preview đi theo playhead» của
    // VideoPlayer tự đổi nguồn nếu clip đầu danh sách thuộc nguồn khác.
    get().setCurrentTime(entry);
    set({ isPlaying: true });
  },

  exitRenderPreview: () => {
    const state = get();
    if (!state.renderPreviewOrder) return;
    const snap = state.renderPreviewSnapshot;
    // Dừng phát thay vì phát tiếp «như trước khi vào»: thoát một buổi chiếu mà app tự chạy
    // tiếp ở chỗ cũ là một cú giật không ai yêu cầu — người dựng bấm PLAY lại chỉ mất một phím.
    set({ renderPreviewOrder: null, renderPreviewSnapshot: null, isPlaying: false });
    if (!snap) return;
    const entry = snap.previewSourceId
      ? state.sources.find((e) => e.id === snap.previewSourceId) ?? null
      : null;
    if (entry && get().previewSourceId !== entry.id) set({ ...previewMirrorsOf(entry) });
    get().setCurrentTime(snap.currentTime);
  },

  setSegments: (segments) => {
    const state = get();
    resetCoalescing();
    set(
      recordHistory(
        state,
        {
          segments: state.mainTrackMagnet ? packTimeline(segments) : segments,
          keyframeDrift: pruneById(state.keyframeDrift, segments),
          selectedSegmentId: segments.some((s) => s.id === state.selectedSegmentId)
            ? state.selectedSegmentId
            : null,
        },
        'Replace clip list',
      ),
    );
  },

  /**
   * Patches one clip.
   *
   * Note what this deliberately does NOT do: re-pack the timeline. Packing on every update would
   * silently move every other clip whenever one is renamed or ticked KEEP.
   *
   * A patch carrying `startTime`/`endTime` is a trim: those values are clamped to the source, and
   * the edit is tagged so dragging a trim handle leaves one undo entry, not one per mousemove.
   *
   * TRIMMING THE MASTER PRODUCES A CLIP, exactly as splitting it does, and for the same reason: a
   * trim is a cut-point decision, and the operator making one has stopped looking at a file and
   * started holding a clip. The alternative — a narrower grey master — is a dead end: a bar that
   * draws a range nothing will ever write. It also has to be this way round to stay consistent with
   * SPLIT, since dragging an edge and splitting-then-deleting are the same intention expressed two
   * ways. The rest of the master's footage is not lost, it is one UNDO away, and SPLIT is the gesture
   * for keeping both sides.
   *
   * Only a retime promotes. Renaming the bar, or muting it, leaves it a master — those say nothing
   * about where to cut.
   */
  updateSegment: (id, updates) => {
    const state = get();
    const retimes = updates.startTime !== undefined || updates.endTime !== undefined;
    const trimmedMaster = retimes
      ? state.segments.find((seg) => seg.id === id && seg.isSource)
      : undefined;

    /**
     * A master whose length has not come back from the probe cannot be trimmed at all.
     *
     * Its `endTime` is 0 — the convention for "not measured yet" — and it is DRAWN at
     * `PROVISIONAL_SOURCE_SEC` (core/segmentQueries.ts), so every number a handle gesture computes
     * on it is derived from a placeholder width rather than from the file. Letting one through would
     * write a cut point out of a drawing and, worse under the rule above, would queue it for render.
     * Refused whole rather than clamped: the `kep-nguon` rule (`core/luatCapNhat.ts`, via `apLuat`) can
     * only clamp against a length that is not known yet either. `SegmentCard` also hides the handles in
     * this state; this is the store's own guarantee, for the numeric editor and for anything the CUSTOM
     * step adds later.
     */
    if (trimmedMaster && isProvisionalSource(trimmedMaster)) return;

    // The promotion goes UNDER the caller's patch, not over it: it supplies what the master lacks,
    // and a caller that names the clip in the same breath as trimming it must not have that name
    // replaced by `Clip 07`.
    // Cùng số thứ tự nuôi cả TÊN lẫn MÀU, tính một lần: kéo mép master ra clip và cắt master ra
    // clip phải cho ra cùng một `Clip 07` cùng một màu, không thì clip sinh từ trim vẫn trắng còn
    // clip sinh từ cắt thì có màu — một sự bất nhất không gate nào bắt được.
    const promotedNumber = trimmedMaster ? nextHandCutNumber(state.segments) : 0;
    const patch = trimmedMaster
      ? {
          // Cùng luật với splitInto: clip sinh từ master mang màu đầu bảng, không xoay vòng.
          ...masterBecomesClip(handCutName(promotedNumber), clipColorAt(0)),
          ...updates,
        }
      : updates;

    /* Kẹp trim theo độ dài NGUỒN CỦA CHÍNH CLIP, không theo gương videoDuration — gương
       chỉ nói về nguồn đang preview, và kẹp clip nguồn B bằng độ dài nguồn A là ghi một cut
       point không tồn tại trong file B. Nguồn chưa đo trả 0 = không kẹp trần, như cũ. */
    const target = state.segments.find((seg) => seg.id === id);
    const clampSec = sourceDurationOf(state.sources, target, state.videoDuration);
    // MỘT cửa luật (HM-KT-13): kẹp nguồn → dời gốc đường cong → … — `core/luatCapNhat.ts`.
    const segments = state.segments.map((seg) =>
      seg.id === id ? apLuat(seg, patch, { giayNguon: clampSec }) : seg,
    );
    // Tên bước suy từ CÁI GÌ trong patch: cùng một cửa nhưng ba ý định — kéo mép / sửa
    // timecode là cắt tỉa, cây bút là đổi tên, còn lại là sửa clip. Đọc patch chứ không đọc tag
    // vì tag chỉ có hai giá trị và không phân biệt được đổi tên với các sửa khác.
    const label = retimes
      ? 'Trim clip'
      : updates.tag !== undefined
        ? 'Rename clip'
        : updates.timelineStart !== undefined
          ? 'Move clip'
          : 'Edit clip';
    set(recordHistory(state, { segments }, label, retimes ? `retime:${id}` : `update:${id}`));
  },

  /** Explicit trim. The only path allowed to change what FFmpeg will cut. */
  retimeSegment: (id, startTime, endTime) => get().updateSegment(id, { startTime, endTime }),

  /**
   * Forces one clip's cut mode; `null` follows the global setting.
   *
   * This is the escape hatch for a clip whose measured keyframe drift is too large: that one clip
   * re-encodes and the other 30 still copy at disk speed.
   */
  setSegmentCutMode: (id, mode) => {
    const state = get();
    set(
      recordHistory(
        state,
        {
          segments: state.segments.map((s) => (s.id === id ? { ...s, cutMode: mode } : s)),
        },
        'Set cut mode',
      ),
    );
  },

  setSegmentAudio: (id, patch) => {
    const state = get();
    // Kẹp ở cửa store để mọi người gọi (inspector, tay nắm) cùng một luật: fade ≥ 0, âm lượng 0…2;
    // `null`/số hỏng = về mặc định. Kẹp vào độ dài clip thì `sourceAudioSteps` làm lúc dựng argv.
    const kep = (v: number | null | undefined, max: number): number | null | undefined =>
      v === undefined ? undefined : v === null || !Number.isFinite(v) ? null : Math.min(max, Math.max(0, v));
    const sua: Partial<VideoSegment> = {
      ...(patch.tiengVao !== undefined ? { tiengVao: kep(patch.tiengVao, 3600) } : {}),
      ...(patch.tiengRa !== undefined ? { tiengRa: kep(patch.tiengRa, 3600) } : {}),
      ...(patch.amLuong !== undefined ? { amLuong: kep(patch.amLuong, 2) } : {}),
    };
    set(
      recordHistory(
        state,
        { segments: state.segments.map((s) => (s.id === id ? { ...s, ...sua } : s)) },
        'Edit clip audio',
        `audio:${id}`,
      ),
    );
  },

  datChuoiMatNaNguoi: (id, chuoi) => {
    const state = get();
    const cu = state.segments.find((s) => s.id === id);
    // HM-AI-15: «Vật» gắn chuỗi qua CÙNG cửa trần (chuỗi của gợi ý đang có — sổ tách chỉ hỏi cho gợi ý hiện hành).
    if (cu?.matNa?.hinh !== 'nguoi' && cu?.matNa?.hinh !== 'vat') return;
    const segments = state.segments.map((s) => (s.id === id ? { ...s, matNa: { ...cu.matNa!, chuoi } } : s));
    set({ segments, ...confirmationInvalidation(state, segments, state.overlays, state.musicTracks, state.tracks) });
  },

  setSegmentMatNa: (id, matNa) => {
    const state = get();
    const chuan = matNa ? matNaCuaClip(matNa) : null;
    set(
      recordHistory(
        state,
        { segments: state.segments.map((s) => (s.id === id ? { ...s, matNa: chuan ?? undefined } : s)) },
        'Clip mask',
        `matna:${id}`,
      ),
    );
  },

  setSegmentTocDo: (id, tocDo, tag, ripple) => {
    const state = get();
    // Chuẩn hoá (kẹp, 1× ⇒ xoá trường) + đổi nhịp đường cong: luật `toc-do` của `core/luatCapNhat.ts`.
    /* HM-FC-08: `duong` đi theo khi có (bộ chọn preset); nút tốc độ hằng không truyền nó ⇒ chọn 2× là bỏ ramp. */
    const patch: Partial<VideoSegment> = {
      tocDo: tocDo === null ? undefined : { rate: tocDo.rate, giuCaoDo: tocDo.giuCaoDo, ...(tocDo.duong ? { duong: tocDo.duong } : {}) },
    };
    const doi = state.segments.map((seg) => (seg.id === id ? apLuat(seg, patch, { giayNguon: 0 }) : seg));
    /* HM-FC-08 (W03) + `WS-FAST-CUT-TIMELINE.md` §2.2 (chốt 26/09): MAGNET TẮT + cú đổi tốc độ — đường HAY hằng — làm clip dài ra lấn sang
       clip kế ⇒ TỪ CHỐI, giữ nguyên trạng thái (không dời clip nào, không cho đè, không kẹp lặng sang tốc độ khác,
       không ghi undo) và nói thiếu bao nhiêu giây. Ripple chỉ khi người dựng CHỦ Ý bấm (`ripple`). */
    const lan = state.mainTrackMagnet ? 0 : lanSangClipKe(state.segments, doi, id);
    if (lan > 0 && !ripple) {
      if (tocDo?.duong) {
        storeNotice('warn', 'Magnet is off, so this speed ramp would run {sec} into the next clip. Nothing was changed - make room after the clip or turn Magnet on.', {
          sec: `${lan.toFixed(2)} s`,
        });
      } else {
        storeNotice('warn', 'Magnet is off, so {rate} would run this clip {sec} into the next one. Nothing was changed - make room after the clip, or choose Ripple to push the later clips along.', {
          rate: `${tocDo?.rate ?? 1}×`,
          sec: `${lan.toFixed(2)} s`,
        });
      }
      return lan;
    }
    /* CẤP TRACK (HM-KT-13, đo 24/09): đổi tốc độ là đổi BỀ DÀI trên thước, và với MAGNET bật track là
       MỘT DÃY khít. Trước đây cửa này không dồn: clip 10 s đặt 0,5× thành 20 s và ĐÈ 10 s đầu của
       clip kế (khung xem chỉ thấy clip trên, file xuất vẫn đủ cả hai — màn hình nói dối); đặt 2× để
       lại khe 5 s trên một track đang hứa «không khe». Dồn qua `packTimeline` + `relayout` — đúng
       đường của kéo/xoá/tỉa-ripple, nên add-in gắn clip đi theo khi LINKAGE bật. Magnet TẮT: không
       dồn; cú làm lấn đã bị từ chối ở trên, trừ khi người dựng chọn Ripple (`rippleSau`). */
    const segments = state.mainTrackMagnet ? packTimeline(doi) : lan > 0 ? rippleSau(state.segments, doi, id) : doi;
    set(recordHistory(state, relayout(state, segments), 'Clip speed', tag));
    return 0;
  },

  setSegmentGiuKhung: (id, patch) => {
    const state = get();
    const cu = state.segments.find((seg) => seg.id === id);
    if (!cu || cu.isSource || cu.isGroup) return;
    const muon = patch === null ? undefined : { ...(cu.giuKhung ?? {}), ...patch };
    const moi = apLuat(cu, { giuKhung: muon }, { giayNguon: 0 });
    if (digestGiuKhung(moi.giuKhung) === digestGiuKhung(cu.giuKhung)) return;
    const doi = state.segments.map((seg) => (seg.id === id ? moi : seg));
    // CẤP TRACK — cùng đường `setSegmentTocDo`: bề dài trên thước đổi, MAGNET bật thì dồn khít.
    const segments = state.mainTrackMagnet ? packTimeline(doi) : doi;
    const bo = relayout(state, segments);
    /* Dải tiếng đã tách của CHÍNH clip này: footage bắt đầu muộn/sớm Δ giây trên thước ⇒ tiếng dời Δ để
       khớp miệng. Dải đã được `relayout` dời theo clip (LINKAGE) thì cộng thêm Δ lên vị trí mới ấy. */
    const them = giayGiuDau(moi) - giayGiuDau(cu);
    // Dải ấy nằm trên hàng KHOÁ ⇒ đứng yên, cùng luật `relayout` (R05).
    const musicTracks = them !== 0 && moi.tiengTachSang
      ? bo.musicTracks.map((m) => (m.id === moi.tiengTachSang && !trackKhoa(state.tracks, m.trackId, 'audio')
        ? { ...m, startTime: Math.max(0, m.startTime + them) } : m))
      : bo.musicTracks;
    set(recordHistory(state, { ...bo, musicTracks }, 'Freeze frame'));
  },

  setSegmentVideoFade: (id, patch) => {
    const state = get();
    // Cùng luật kẹp với `setSegmentAudio`: ≥ 0, `null`/số hỏng = bỏ; kẹp vào độ dài clip thì
    // `planAddIns` làm lúc dựng argv (nó biết độ dài thật).
    const kep = (v: number | null | undefined): number | null | undefined =>
      v === undefined ? undefined : v === null || !Number.isFinite(v) ? null : Math.min(3600, Math.max(0, v));
    const sua: Partial<VideoSegment> = {
      ...(patch.hinhVao !== undefined ? { hinhVao: kep(patch.hinhVao) } : {}),
      ...(patch.hinhRa !== undefined ? { hinhRa: kep(patch.hinhRa) } : {}),
    };
    set(
      recordHistory(
        state,
        { segments: state.segments.map((s) => (s.id === id ? { ...s, ...sua } : s)) },
        'Edit clip video fade',
        `videofade:${id}`,
      ),
    );
  },

  setSegmentTransition: (id, chuyenCanh) => {
    const state = get();
    const seg = state.segments.find((s) => s.id === id);
    if (!seg) return false;
    let giaTri: ChuyenCanh | null = null;
    if (chuyenCanh !== null) {
      /* GUARD: clip kế TRÊN TIMELINE phải cùng nhóm gộp. xfade nối hai mảnh của MỘT file, nên một
         chuyển cảnh «ra khỏi nhóm» không có chỗ nào để dựng — từ chối ở đây, và inspector nói ra,
         thay vì nhận rồi lặng lẽ bỏ lúc render. */
      if (!seg.mergeGroupId) return false;
      const cungNhom = state.segments
        .filter((s) => !s.isSource && s.mergeGroupId === seg.mergeGroupId)
        .sort((a, b) => a.timelineStart - b.timelineStart);
      const ke = cungNhom[cungNhom.findIndex((s) => s.id === id) + 1];
      if (!ke) return false;
      if (!KIEU_CHUYEN_CANH.includes(chuyenCanh.kieu)) return false;
      if (!Number.isFinite(chuyenCanh.giay) || chuyenCanh.giay <= 0) return false;
      /* Kẹp vào mảnh RA ngắn hơn: `offset = lenA − d` âm là xfade từ chối cả lệnh, và
         mảnh ra dài `(end − start) / rate` chứ không bằng đoạn nguồn (xem core/chuyenCanh.ts). */
      const tran = Math.min(exactTimelineDuration(seg), exactTimelineDuration(ke));
      giaTri = { kieu: chuyenCanh.kieu, giay: Math.min(tran, Math.round(chuyenCanh.giay * 100) / 100) };
      if (!(giaTri.giay > 0)) return false;
    }
    set(
      recordHistory(
        state,
        { segments: state.segments.map((s) => (s.id === id ? { ...s, chuyenCanhRa: giaTri } : s)) },
        'Set transition',
        `transition:${id}`,
      ),
    );
    return true;
  },

  deleteSegment: (id) => {
    const state = get();
    const remaining = clearSingletonMergeGroups(state.segments.filter((seg) => seg.id !== id));
    const segments = state.mainTrackMagnet ? packTimeline(remaining) : remaining;

    set(
      recordHistory(
        state,
        {
          // Magnet closes the gap the deleted clip left, which slides every later clip up the
          // track; their add-ins are attached to them and have to slide with them.
          ...relayout(state, segments),
          // Xem `goNguonMoCoi`: xoá clip cuối cùng của một nguồn là
          // gỡ CẢ NGUỒN, và hết nguồn thì gương preview về trống.
          ...goNguonMoCoi(state, segments),
          selectedSegmentId: state.selectedSegmentId === id ? null : state.selectedSegmentId,
          /* CÁI XÁC TRONG VÙNG CHỌN NHIỀU: clip vừa xoá phải rời cả `selectedSegmentIds` lẫn
             `selectionAnchorId`, không chỉ trường một-clip `selectedSegmentId`. Sót thì thanh công cụ vẫn
             đếm «1 clip đang chọn», nút GỘP (đọc duy nhất `selectedSegmentIds`) vẫn ăn, và Shift-click kế
             tiếp nới dải từ một cái neo không tồn tại. `splitInto` lọc cùng mảng này. */
          selectedSegmentIds: state.selectedSegmentIds.filter((sid) => sid !== id),
          selectionAnchorId: state.selectionAnchorId === id ? null : state.selectionAnchorId,
          keyframeDrift: pruneById(state.keyframeDrift, segments),
        },
        'Delete clip',
      ),
    );
  },

  deleteSelectedSegments: () => {
    const state = get();
    /* Chỉ clip thật: thanh nguồn và hàng nhóm không bao giờ được chọn-nhiều, nhưng một id lạc
       vào mảng cũng không được biến thành lệnh gỡ nguồn. Đi qua `deleteSegment` từng clip vì
       đường ấy đã gánh mọi hệ quả (dọn xác trong vùng chọn, gỡ nguồn mồ côi, dồn magnet,
       relayout add-in) — chép lại là dựng chỗ thứ hai để trôi. */
    const nhieu = state.selectedSegmentIds.filter((id) =>
      state.segments.some((s) => s.id === id && !s.isSource && !s.isGroup),
    );
    /* `>= 1`, KHÔNG phải `> 1`: `selectedSegmentIds = ['c-1']` mà `selectedSegmentId` là null — vùng
       chọn có MỘT clip thật và không có clip neo — thì ngưỡng hai để hàm rơi qua cả hai nhánh và trả
       `false`: nút XOÁ sáng, bấm không có gì xảy ra. Một clip vẫn mở giao dịch lịch sử — một bước hoàn
       tác cho một lượt xoá là đúng, và `deleteSegment` bên trong vẫn ghi bước của nó như mọi khi. */
    if (nhieu.length >= 1) {
      state.beginHistoryTransaction('Delete clips');
      for (const id of nhieu) get().deleteSegment(id);
      get().endHistoryTransaction();
      return true;
    }
    if (state.selectedSegmentId && state.segments.some((s) => s.id === state.selectedSegmentId)) {
      state.deleteSegment(state.selectedSegmentId);
      return true;
    }
    return false;
  },

  /* BA CỬA XOÁ, MỘT NGHĨA — xem khai kiểu ở trên.
     Thứ tự clip → lớp phủ → nhạc là thứ tự cũ của hook phím, giữ nguyên từng chữ: chọn một lớp
     phủ là đã xoá cả `selectedSegmentIds`, nên hai nhánh sau không bao giờ tranh với
     nhánh đầu. `deleteSelectedSegments` tự lo phần «≥2 clip thì một giao dịch». */
  xoaVungChon: () => {
    const state = get();
    if (state.deleteSelectedSegments()) return true;
    if (state.deleteSelectedOverlays()) return true;
    if (state.selectedMusicTrackId) {
      state.deleteMusicTrack(state.selectedMusicTrackId);
      return true;
    }
    return false;
  },

  /**
   * Q and W: remove everything on one side of the playhead.
   *
   * Clips wholly on that side are deleted; the clip the playhead stands in is TRIMMED, which is the
   * one keyboard path allowed to write `startTime`/`endTime`. That is legitimate because the
   * operator asked for exactly this - "the footage left of here goes" is a cut-point decision, not
   * layout - and the whole thing is one undo entry.
   *
   * The trim is applied before the deletions, while the geometry on screen is still the geometry the
   * operator was looking at: with Magnet on, deleting first would repack the track and move the clip
   * out from under the playhead. The source bar is never touched - it is not exportable, and Q would
   * otherwise delete the thing the timeline is drawn from.
   */
  xoaMotBenDauDoc: (side) => {
    const state = get();
    const playhead = state.currentTime;
    const EPSILON_SEC = 1e-3;
    const clips = state.segments.filter((segment) => !segment.isSource);

    const doomed = clips.filter((segment) => {
      const drawnEnd = segment.timelineStart + displayDuration(segment);
      return side === 'left'
        ? drawnEnd <= playhead + EPSILON_SEC
        : segment.timelineStart >= playhead - EPSILON_SEC;
    });

    // A playhead within a frame of an edge splits nothing: that clip is already wholly on one side.
    const straddled = clips.find(
      (segment) =>
        playhead > segment.timelineStart + MIN_SEGMENT_SEC &&
        playhead < segment.timelineStart + displayDuration(segment) - MIN_SEGMENT_SEC &&
        // Sàn cả giây NGUỒN (clip chậm) — cùng hàm với nhát tách và lưỡi dao.
        catDuocTai(segment, playhead) &&
        // HM-FC-07: đầu đọc trên phần GIỮ KHUNG không cắt được footage nào — clip ấy để yên (nợ: rút phần giữ).
        !catTrongPhanGiu(segment, playhead),
    );

    if (doomed.length === 0 && !straddled) return;

    // Nhãn cho bảng lịch sử (15/08): đặt ở đây, vì thao tác đầu tiên bên trong chỉ biết «Trim clip»
    // hay «Delete clip» — không nói được cả cử chỉ là «xoá một bên đầu phát».
    state.beginHistoryTransaction(side === 'left' ? 'Delete left of playhead' : 'Delete right of playhead');
    try {
      if (straddled) {
        /* Giây NGUỒN dưới đầu đọc qua `rate` của clip (HM-KT-13). Bản chép tay trong hook cũ
           quên nhân `rate` từ FC-1: W trên clip 2× tại giây thước 2 giữ nguồn [10, 12] thay vì [10, 14]
           — clip kết thúc ở giây 1, hai giây footage bên TRÁI đầu đọc biến mất; 0,5× thì lệch 4 s về
           phía kia (gate `check:cut:luat` mục G3). */
        const sourceSplit = giayNguonTaiThuoc(straddled, playhead);
        const haiNua = tocDoHaiNua(straddled, playhead);
        if (side === 'left') {
          state.retimeSegment(straddled.id, sourceSplit, straddled.endTime);
          // The clip lost its head, so its drawn left edge belongs at the playhead. Without this it
          // would appear to shrink from the right - the opposite end from the one that was cut.
          state.moveSegment(straddled.id, playhead);
        } else {
          state.retimeSegment(straddled.id, straddled.startTime, sourceSplit);
        }
        /* HM-FC-08: phần CÒN LẠI giữ đúng phần đường tốc độ của nó (cùng phép chẻ của nhát cắt) — không thì
           cú tỉa kéo giãn CẢ đường lên đoạn còn lại và khoảnh khắc slow-mo trượt đi chỗ khác. */
        if (haiNua) {
          const st = get();
          const conLai = side === 'left' ? haiNua.phai : haiNua.trai;
          set(recordHistory(st, { segments: st.segments.map((seg) => (seg.id === straddled.id ? ganTocDoNua(seg, conLai) : seg)) }, 'Speed ramp'));
        }
      }
      for (const segment of doomed) state.deleteSegment(segment.id);
    } finally {
      state.endHistoryTransaction();
    }
  },

  /**
   * Splits the clip under the playhead into two.
   *
   * The playhead is a timeline position, so it has to be mapped back into the source before it can
   * become a cut point — through the clip's rate (see `splitInto`).
   *
   * THE MASTER BAR IS A LEGITIMATE TARGET, and it is the whole of the no-log route: with no shooting
   * log there is nothing else on the track to split. Halves built from `{...target}` alone would come
   * out `isSource: true` and unticked — two master bars no render would ever write — so
   * `masterBecomesClip` is what makes them clips.
   *
   * The innermost clip under the playhead wins, the selected one first: a log lists its section
   * headers above their own steps, so "first in array order" would hit an invisible parent row
   * instead of the clip the operator is looking at. Ids come from `newId`, not `Date.now()`, which
   * collides when two splits land in the same millisecond and makes React cross-wire the two cards.
   */
  splitSegmentAtCurrentTime: () => {
    const state = get();
    const { currentTime, segments } = state;

    const candidates = segments.filter(
      (seg) =>
        catDuocTai(seg, currentTime) &&
        !catTrongPhanGiu(seg, currentTime),
    );
    if (candidates.length === 0) {
      const giu = segments.find((seg) => catTrongPhanGiu(seg, currentTime));
      if (giu) {
        storeNotice('warn', 'The playhead is on the frozen part of {name}. Cut on the moving footage, or change the freeze in the clip panel.', { name: giu.tag });
        return;
      }
      /* Thanh nguồn PROVISIONAL (probe chưa về, endTime 0) được VẼ 60 s nhưng
         timelineEnd của nó chỉ dài MIN_SEGMENT_SEC, nên playhead đứng «giữa thanh» trên màn mà
         candidates vẫn rỗng — SPLIT nuốt im lặng đúng chỗ người dựng vừa nạp nguồn phụ. Từ chối
         thì phải CÓ LỜI: nói rõ thiếu gì (độ dài thật) và vì sao (probe chưa về). */
      const provisional = segments.find(
        (seg) =>
          isProvisionalSource(seg) &&
          currentTime >= seg.timelineStart &&
          currentTime < seg.timelineStart + displayDuration(seg),
      );
      if (provisional) {
        storeNotice('warn', 'SPLIT needs the real length of {name} - the probe has not come back yet. Wait a moment, then cut.', {
          name: provisional.tag,
        });
      }
      return;
    }

    const target =
      candidates.find((seg) => seg.id === state.selectedSegmentId) ??
      candidates.reduce((shortest, seg) =>
        segmentDuration(seg) < segmentDuration(shortest) ? seg : shortest,
      );

    set(recordHistory(state, splitInto(state, target, currentTime), 'Split clip'));
  },

  /**
   * Cắt ĐÚNG clip được chỉ, tại đúng giây được chỉ — cửa của lưỡi dao (phím B).
   *
   * Nó KHÔNG dời playhead, và đó là khác biệt duy nhất về hành vi so với nút SPLIT. Ở CapCut lưỡi
   * dao cắt tại con trỏ còn playhead ở đâu thì ở đấy; kéo playhead theo mỗi nhát cắt là mỗi nhát
   * lại làm khung hình preview nhảy đi một chỗ khác, trong khi người dựng đang chặt hai mươi nhát
   * liên tiếp và muốn nhìn cùng một chỗ.
   *
   * Quá gần một trong hai mép (< `MIN_SEGMENT_SEC`) thì IM LẶNG không làm gì — cùng cách
   * `splitSegmentAtCurrentTime` đã im lặng khi không có clip nào bị playhead xuyên qua. Một cú bấm
   * hụt 3px ở mép clip không đáng một hộp thoại.
   *
   * KHÔNG gọi `packTimeline`: hai nửa sát nhau tuyệt đối (`second.timelineStart` = chính điểm cắt,
   * `first` kết thúc đúng ở đó), nên cắt không tạo ra khe nào để MAGNET phải dồn. Đây cũng đúng
   * bằng hành vi `splitSegmentAtCurrentTime` vẫn có.
   */
  splitSegmentAt: (id, timelineSec) => {
    const state = get();
    const target = state.segments.find((seg) => seg.id === id);
    if (!target) return;
    /* Lưỡi dao bấm TRÚNG thanh provisional (nguồn phụ chưa probe) — thanh vẽ 60 s
       nhưng endTime = 0 nên hai guard dưới nuốt im lặng mọi cú bấm. Cùng lời từ chối với nút
       SPLIT: một điều kiện, một câu, hai cửa. */
    if (isProvisionalSource(target)) {
      storeNotice('warn', 'SPLIT needs the real length of {name} - the probe has not come back yet. Wait a moment, then cut.', {
        name: target.tag,
      });
      return;
    }
    if (timelineSec <= target.timelineStart + MIN_SEGMENT_SEC) return;
    if (timelineSec >= timelineEnd(target) - MIN_SEGMENT_SEC) return;
    if (catTrongPhanGiu(target, timelineSec)) {
      storeNotice('warn', 'The playhead is on the frozen part of {name}. Cut on the moving footage, or change the freeze in the clip panel.', { name: target.tag });
      return;
    }
    // Sàn cả giây NGUỒN (clip chậm: nửa < `MIN_SEGMENT_SEC` nguồn) ⇒ im lặng như sát mép — `vungCatDuoc`, cùng lưỡi dao.
    if (!catDuocTai(target, timelineSec)) return;

    set(recordHistory(state, splitInto(state, target, timelineSec), 'Split clip'));
  },

  toggleSegmentRetain: (id) => {
    const state = get();
    const neo = state.segments.find((seg) => seg.id === id);
    if (!neo) return;
    /* ĐÁNH DẤU GIỮ/BỎ ĂN CẢ VÙNG CHỌN, đúng cùng cử chỉ mà
       `setSegmentColor` 12 dòng dưới và `applyMauPreset` đã dạy người dùng.
       Vì sao sửa ở ĐÂY chứ không ở phím V: bốn cửa cùng gọi hàm này (ô tick trên thẻ
       `SegmentCard.tsx`, bảng thuộc tính, hộp xác nhận «KEEP ANYWAY», phím V). Sửa ở hook thì
       chỉ bịt cửa phím, ba cửa chuột vẫn nói dối — quây 12 clip rồi bấm V mà đúng MỘT clip đổi
       cờ, trong khi cả 12 vẫn mang viền «đang chọn». `isRetained` là cờ `buildExportPlan` đọc để
       quyết clip nào được ghi ra đĩa, nên đây không phải một cờ trang trí.

       GIÁ TRỊ TUYỆT ĐỐI, KHÔNG LẬT TỪNG CÁI: cả vùng nhận `!neo.isRetained` — trạng thái mới của
       chính clip bị bấm. Lật từng cái trên một vùng 6 giữ / 6 bỏ thì vẫn ra 6/6: cử chỉ hứa một
       đằng, kết quả một nẻo.

       LỌC `isSource`/`isGroup` KHỎI VÙNG CHỌN — chép nguyên lưới của `deleteSelectedSegments`.
       Mọi cửa vào `selectedSegmentIds` hôm nay đã lọc sẵn, nên đây là phòng xa; nhưng chiều BẬT
       của một hàng nhóm hay thanh master chính là cú bấm đắt nhất file này (xem chú thích
       `selectAllRetained`: 61/65 phút của nguồn ghi lại lần hai dưới một tên file thứ tư).
       `hit.add(id)` giữ nguyên nết CŨ của cửa ĐƠN: bấm thẳng vào ô tick của một hàng nhóm vẫn
       đổi được — cửa ấy đã có hộp xác nhận riêng của nó. */
    const moi = !neo.isRetained;
    const targets = state.selectedSegmentIds.includes(id) ? state.selectedSegmentIds : [id];
    const hit = new Set(
      targets.filter((x) => state.segments.some((s) => s.id === x && !s.isSource && !s.isGroup)),
    );
    hit.add(id);
    set(
      recordHistory(
        state,
        {
          segments: state.segments.map((seg) =>
            hit.has(seg.id) ? { ...seg, isRetained: moi } : seg,
          ),
        },
        'Keep / skip clip',
      ),
    );
  },

  setSegmentColor: (id, color) => {
    const state = get();
    /* Chuột phải lên MỘT clip đang nằm trong vùng chọn nhiều thì đổi màu CẢ VÙNG — đây là cái người
       dựng chờ đợi từ mọi NLE, và nó cũng là lý do hàm này tồn tại thay vì để `SegmentCard` gọi
       `updateSegment` ba mươi lần: ba mươi lần gọi là ba mươi mục hoàn tác, còn ở đây là MỘT.
       Chuột phải lên clip NGOÀI vùng chọn thì chỉ đổi mình nó — không âm thầm nuốt cả vùng. */
    const targets = state.selectedSegmentIds.includes(id) ? state.selectedSegmentIds : [id];
    const hit = new Set(targets);
    const segments = state.segments.map((seg) =>
      hit.has(seg.id) ? { ...seg, color: color ?? undefined } : seg,
    );
    set(recordHistory(state, { segments }, 'Recolor clip'));
  },

  /**
   * SELECT_ALL / DESELECT_ALL.
   *
   * DESELECT_ALL clears every keep flag, so it has to be undoable.
   *
   * SELECT_ALL deliberately skips section headers AND the source bar. Headers are the rows the parser
   * identified as fully containing other rows, and the importer leaves them unticked for exactly that
   * reason: ticking them arms an export that writes 61 of the source's 65 minutes a second time under
   * a fourth filename — a one-click way to undo the importer's most important decision.
   *
   * The source bar is worse. Before a log is imported it is the ONLY thing on the track, so ticking it
   * queues the whole master: both START_RENDER buttons go live and CUT re-writes the entire master
   * into the clips folder under a doubled extension. It is a drawing, not a clip; nothing may ever
   * queue it.
   *
   * Unticking every row is still allowed to reach both, so DESELECT_ALL genuinely clears everything.
   */
  selectAllRetained: (retained) => {
    const state = get();
    set(
      recordHistory(
        state,
        {
          segments: state.segments.map((seg) =>
            retained && (seg.isGroup || seg.isSource) ? seg : { ...seg, isRetained: retained },
          ),
        },
        retained ? 'Keep all clips' : 'Skip all clips',
      ),
    );
  },

  /**
   * Installs a parsed shooting log: the clips and the diagnostics that belong with them, in one
   * step, so the two can never describe different imports.
   *
   * The skipped rows and the row count are stored rather than shown once and dropped. "31 of 34
   * rows imported" is the only thing standing between a typo in the spreadsheet and a clip that
   * quietly never reaches the AI server.
   *
   * A new log is a new cut list, so the pipeline resets with it. `recordHistory` alone is not enough:
   * it leaves `cutConfirmed` standing once a cut has completed, so a second log after a finished batch
   * would leave RENDER in its already-cut state, offering CUT_AGAIN over clips that were never
   * written. The previous log's fingerprints are keyed by its segment ids and can only mislead.
   */
  applyCsvImport: (report, fileName = '') => {
    const state = get();

    /* Chốt cuối: >1 nguồn ⇒ chế độ log TẮT. Timecode của một CSV chỉ khớp MỘT
       file; áp nó lên timeline đang mở nhiều nguồn là mọi dòng ngầm trỏ nguồn chính trong khi
       người quay nghĩ về nguồn nào không ai biết. UI đã khoá (PipelineBar) và cửa vào đã guard
       (openCsvImport), nhưng phím tắt/đường gọi tương lai phải chết ở đây chứ không lọt. */
    if (state.sources.length > 1) return false;

    resetCoalescing();

    set(
      recordHistory(
        state,
        {
          segments: state.mainTrackMagnet ? packTimeline(report.segments) : report.segments,
          selectedSegmentId: null,
          selectedSegmentIds: [],
      selectionAnchorId: null,
          keyframeDrift: {},
          cutConfirmed: false,
          cutCompletedAt: null,
          cutFingerprints: {},
          issues: report.issues,
          skippedRows: report.skipped,
          csvGroupCount: report.groupCount,
          csvFileName: fileName,
          csvImportedAt: Date.now(),
        },
        'Import log',
      ),
    );
    return true;
  },

  addOverlay: (overlay) => {
    const state = get();
    /* SINH RA ĐÃ KẸT là ca tệ nhất của khoá: hàng lớp phủ mặc định bị khoá thì mọi lớp thêm sau
       đó rơi vào đó, rồi không núm nào, không cú kéo nào, không cả nút XOÁ nào ăn — và ô «Hàng»
       để chuyển nó đi chỉ hiện khi có từ HAI hàng. Nên lớp mới tìm hàng KHÔNG khoá đầu tiên. */
    /* `hangMoChoMon` — MỘT luật «tìm hàng mở» cho mọi cửa đẻ món (core/track.ts). Hết hàng mở thì TỪ CHỐI TRỌN:
       bản cũ rơi về chính hàng khoá khi mọi hàng lớp phủ đều khoá (đo 25/09, B-T2) — đúng ca «sinh ra đã kẹt». */
    const hangNhamToi = trackCua(overlay, state.tracks, 'overlay');
    const hang = hangMoChoMon(state.tracks, overlay.trackId, 'overlay');
    if (hang === null) {
      storeNotice('warn', 'Every overlay track is locked, so nothing was added. Unlock a track and try again.');
      return false;
    }
    /* CHỈ đổi hàng khi hàng nhắm tới ĐANG KHOÁ. Người gọi ghi `trackId` tường minh (ô «Hàng»
       của Inspector, và cú nhân bản lớp hiệu chỉnh) phải được tôn trọng — ép mọi lớp mới về
       hàng đầu là một cái khoá thứ hai không ai xin. */
    const lop: OverlayItem = hang !== hangNhamToi ? { ...overlay, trackId: hang } : overlay;
    set({
      /* `sapLaiTheoTrack` — MỘT hàm giữ bất biến z-order, và mọi đường ghi `overlays` phải trả
         qua nó (xem core/track.ts). Thêm vào cuối mảng là «trên cùng», đúng như trước; nhưng nếu
         lớp mới thuộc một track DƯỚI thì nó phải lùi xuống đúng khối của track ấy. */
      ...recordHistory(state, { overlays: sapLaiTheoTrack([...state.overlays, lop], state.tracks) }, 'Add overlay'),
      /* Lớp mới hiện trong preview NGAY, nhưng KHÔNG mang khung biến đổi — xem
         `khungOverlayHien` / `overlayVuaThemId`. Hai cờ này ngoài lịch sử (không phải nội dung
         dự án, không ⌘Z được), nên chúng đứng ngoài `recordHistory`. */
      khungOverlayHien: false,
      overlayVuaThemId: overlay.id,
    });
    return true;
  },

  updateOverlay: (id, updates) => {
    const state = get();
    /* KHOÁ CHẶN Ở CỬA STORE, không chỉ ở giao diện. Giấu một cái nút không phải là
       khoá: phím tắt nudge, cú kéo trên thước và cả undo/redo đều đi thẳng vào đây mà không qua
       cái nút ấy. Đây là bài học «bấm cái nút không nên tồn tại», đọc ngược. */
    const ovCu = state.overlays.find((o) => o.id === id);
    if (ovCu && trackKhoa(state.tracks, ovCu.trackId, 'overlay')) return;
    /* KHOÁ CẢ HÀNG ĐÍCH. Không có vế này thì ô «Hàng» của Inspector THẢ ĐƯỢC một lớp vào hàng
       đã khoá — và từ giây sau nó kẹt vĩnh viễn ở đó, vì mọi cửa sửa đều hỏi hàng NGUỒN. Đo
       thật: `updateOverlay({trackId:'kh'})` đi lọt, rồi `updateOverlay({startTime:9})` bị chặn. */
    if (updates.trackId !== undefined && trackKhoa(state.tracks, updates.trackId, 'overlay')) return;
    /* HM-FC-31 · B-ROLL KHÔNG ĐÒI KHUNG SAU HẾT FILE — lưới an toàn cho MỌI cửa ghi (tay tỉa, ô inspector,
       đường ghi sau này), kẹp TRƯỚC khi suy ra cú tỉa trái bên dưới. Luật «không làm tệ hơn» và vì sao ở
       `core/doDaiBroll.ts`; bản vá hợp lệ đi qua là CHÍNH object cũ. */
    if (ovCu) updates = kepBanVaBroll(ovCu, updates);
    // Kéo mép đổi `duration`; kéo cả clip chỉ đổi `startTime` — hai tên cho hai cử chỉ.
    const label =
      updates.duration !== undefined
        ? 'Trim overlay'
        : updates.startTime !== undefined
          ? 'Move overlay'
          : 'Edit overlay';
    /* ═══ KÉO MÉP TRÁI: MỐC VÀ MÉP ĐỌC PHẢI ĐI THEO ════════════════════════
       Mốc tính từ ĐẦU LỚP PHỦ và `sourceInSec` là vị trí trong FILE B-roll. Kéo mép trái dời
       cái đầu ấy, nên cả hai phải dời cùng — không thì một thao tác KHÔNG đụng tới giây 14 lại
       làm giá trị tại giây 14 đổi từ 50 sang 25 (đo thật).
       NHẬN RA CÚ TỈA TRÁI BẰNG MỘT DẤU HIỆU KHÔNG THỂ NHẦM: nó đổi CẢ `startTime` lẫn
       `duration`, và tổng hai lượng đổi bằng 0 (mép phải đứng yên). Kéo cả lớp chỉ đổi
       `startTime`; tỉa mép phải chỉ đổi `duration`. `handleTrimLeft` (Timeline.tsx) gửi đúng
       cặp ấy. Dấu hiệu sống ở `laCuTiaTraiLop` (core/doDaiBroll.ts) — CÙNG hàm lưới kẹp B-roll ngay
       trên hỏi, để hai bên không nhận ra hai thứ khác nhau. */
    const dichTraiRaw =
      ovCu && updates.startTime !== undefined && updates.duration !== undefined
        ? updates.startTime - ovCu.startTime
        : 0;
    const laTiaTrai = ovCu !== undefined && laCuTiaTraiLop(ovCu, updates);
    const vaTia: Partial<OverlayItem> = laTiaTrai
      ? {
          ...(ovCu?.duongCong
            ? { duongCong: doiGocDuongCong(ovCu.duongCong, dichTraiRaw, updates.duration ?? 0) }
            : {}),
          ...(ovCu?.type === 'video'
            ? { sourceInSec: Math.max(0, (ovCu.sourceInSec ?? 0) + dichTraiRaw * rateCuaClip(ovCu)) }
            : {}),
          // Biên bản chuyển động dựng sẵn dời như mốc (HM-FC-10) — không thì mốc máy dựng hoá «mốc tay».
          ...(ovCu?.chuyenDong ? { chuyenDong: doiGocChuyenDong(ovCu.chuyenDong, dichTraiRaw) } : {}),
        }
      : {};
    /* NỀN ĐỔI ⇒ MỐC MÁY DỰNG ĐI THEO (HM-FC-10): kéo thân một tiêu đề đang «trượt vào» thì cả cú trượt
       dời theo. Lớp không có biên bản chuyển động ⇒ `null` ngay ở phép hỏi đầu, bản vá y như trước. */
    const vaOv = (ov: OverlayItem): OverlayItem => {
      const moi = { ...ov, ...updates, ...vaTia };
      const theoNen = dungLaiTheoNen(ov, moi);
      return theoNen ? { ...moi, ...theoNen } : moi;
    };
    const overlays = state.overlays.map((ov) => (ov.id === id ? vaOv(ov) : ov));
    set(
      recordHistory(
        state,
        {
          /* ĐỔI HÀNG LÀ ĐỔI CHỒNG LỚP, nên phải sắp lại ngay trong CÙNG bước undo. Chỉ gọi khi
             `trackId` thật sự có trong bản vá: `sapLaiTheoTrack` trả về chính mảng cũ khi đã
             đúng thứ tự, nhưng gọi nó ở mọi lượt `updateOverlay` là bắt cả mảng đi qua một vòng
             quét cho mỗi pixel của một cú kéo. */
          overlays: updates.trackId !== undefined ? sapLaiTheoTrack(overlays, state.tracks) : overlays,
        },
        label,
        `overlay:${id}`,
      ),
    );
  },

  ghiDoDaiFileBroll: (bang) => {
    const state = get();
    let doi = false;
    const overlays = state.overlays.map((ov) => {
      const giay = bang[ov.id];
      if (ov.type !== 'video' || giay === undefined || !Number.isFinite(giay) || giay < 0) return ov;
      if (ov.sourceDurationSec === giay) return ov;
      doi = true;
      return { ...ov, sourceDurationSec: giay };
    });
    // Không vào lịch sử — xem khai báo. Thứ tự mảng giữ nguyên nên bất biến chồng lớp không đổi.
    if (doi) set({ overlays });
  },

  datMoc: (id, kenh, tSec, giaTri) => {
    const state = get();
    const ov = state.overlays.find((o) => o.id === id);
    if (!ov) {
      // HM-FC-28: không phải lớp phủ ⇒ có thể là dải nhạc (kênh `amLuong`). Xem `suaMocNhac`.
      const vaNhac = suaMocNhac(state, id, kenh, (m) => themMocAmLuong(m, tSec, giaTri), 'Set keyframe');
      if (vaNhac) set(vaNhac);
      return;
    }
    // Cùng cửa khoá với `updateOverlay`/`deleteOverlay` — thiếu nó thì lớp phủ trên hàng đã khoá
    // không nhích được một pixel nhưng VẪN đặt/gỡ mốc được, tức khoá chỉ khoá một nửa.
    if (trackKhoa(state.tracks, ov.trackId, 'overlay')) return;
    const t = Math.max(0, Math.min(ov.duration, tSec));
    /* KÊNH DO PRESET CHUYỂN ĐỘNG DỰNG (HM-FC-10), còn nguyên: vặn núm / kéo tay nắm là ĐỔI NỀN rồi dựng
       lại, không chèn mốc tay — xem `datMocQuaNen`. Không suy được nền (đáy cú hiện dần) ⇒ đi tiếp như cũ. */
    const quaNen = datMocQuaNen(ov, kenh, t, giaTri);
    if (quaNen) {
      set(recordHistory(state, { overlays: state.overlays.map((o) => (o.id === id ? { ...o, ...quaNen } : o)) }, 'Set keyframe', `moc:${id}:${kenh}`));
      return;
    }
    const dangCo = chuanHoaMoc(ov.duongCong?.[kenh]);
    /* MỐC NEO (xem hợp đồng ở khai báo) chỉ sinh khi kênh đang RỖNG, và mang giá trị TĨNH đang có.
       Mốc mới ở sau giây 0 ⇒ neo ở giây 0; mốc mới ĐÚNG giây 0 (đầu phát ở đầu lớp phủ, hay trước nó
       và bị kẹp về 0 — ca rất thường) ⇒ neo ở CUỐI lớp phủ. Hai mốc phải KHÁC giây thì đường mới có
       chiều dài để đi: một mốc duy nhất là đường phẳng ⇒ `coMoc` false ⇒ bảng vẫn in «Tĩnh» và cái
       nút vừa bấm không làm gì cả. */
    const neo: DiemMoc[] =
      dangCo.length === 0
        ? t > 0
          ? [{ tSec: 0, giaTri: giaTriTinh(ov, kenh) }]
          : [{ tSec: Math.max(0.001, ov.duration), giaTri: giaTriTinh(ov, kenh) }]
        : [];
    /* `chenMoc` (HM-FC-09): đặt lại một mốc giữ KIỂU NỐI của nó; chèn giữa đoạn bezier thì chẻ giữ dáng.
       Đường không kiểu nào ⇒ đúng mảng của phép cũ `chuanHoa([...neo, ...dangCo, mốc mới])`. */
    const moc = chenMoc([...neo, ...dangCo], t, giaTri);
    set(
      recordHistory(
        state,
        {
          overlays: state.overlays.map((o) =>
            o.id === id ? { ...o, duongCong: { ...o.duongCong, [kenh]: moc } } : o,
          ),
        },
        'Set keyframe',
        `moc:${id}:${kenh}`,
      ),
    );
  },

  xoaMoc: (id, kenh, tSec) => {
    const state = get();
    const ov = state.overlays.find((o) => o.id === id);
    if (!ov) {
      // HM-FC-28: nhánh dải nhạc — cùng luật «còn < 2 mốc thì gỡ cả kênh», cùng nhãn lịch sử.
      const vaNhac = suaMocNhac(
        state,
        id,
        kenh,
        (m) => (chuanHoaMoc(m.duongCong?.amLuong).length === 0 ? null : goMocAmLuong(m, tSec)),
        'Delete keyframe',
      );
      if (vaNhac) set(vaNhac);
      return;
    }
    const dangCo = chuanHoaMoc(ov?.duongCong?.[kenh]);
    if (!ov || dangCo.length === 0) return;
    if (trackKhoa(state.tracks, ov.trackId, 'overlay')) return;
    let gan = 0;
    dangCo.forEach((d, i) => {
      if (Math.abs(d.tSec - tSec) < Math.abs(dangCo[gan].tSec - tSec)) gan = i;
    });
    const conLai = dangCo.filter((_d, i) => i !== gan);
    const cong = { ...ov.duongCong };
    // Còn dưới hai mốc là đường PHẲNG: giữ lại chỉ để lại một cái chấm không làm gì, và một
    // `duongCong` không rỗng làm con dấu khác đi mà không một pixel nào khác.
    if (conLai.length < 2) delete cong[kenh];
    else cong[kenh] = conLai;
    set(
      recordHistory(
        state,
        {
          overlays: state.overlays.map((o) =>
            o.id === id ? { ...o, duongCong: Object.keys(cong).length > 0 ? cong : undefined } : o,
          ),
        },
        /* «Delete keyframe» chứ không «Remove keyframe»: khoá thứ hai ĐÃ thuộc về cái nút trong
           Inspector («Gỡ mốc ở đây» — một câu chỉ đúng khi đứng cạnh đầu phát). Một khoá i18n
           chỉ có MỘT bản dịch, nên dùng chung là bảng lịch sử mượn một câu nói về chỗ khác. */
        'Delete keyframe',
        `moc:${id}:${kenh}`,
      ),
    );
  },

  doiMocAmLuong: (id, chiSo, tSec, giaTri) => {
    const vaNhac = suaMocNhac(get(), id, 'amLuong', (m) => doiMocAmLuong(m, chiSo, tSec, giaTri), 'Move keyframe');
    if (vaNhac) set(vaNhac);
  },

  datDuongAmLuong: (id, diem, label) => {
    const vaNhac = suaMocNhac(
      get(),
      id,
      'amLuong',
      (m) => {
        const cong = { ...(m.duongCong ?? {}) };
        if (diem && diem.length >= 2) {
          cong.amLuong = chuanHoaMoc(diem);
        } else {
          if (!cong.amLuong) return null;
          delete cong.amLuong;
        }
        return Object.keys(cong).length > 0 ? cong : undefined;
      },
      label ?? (diem && diem.length >= 2 ? 'Auto-duck music' : 'Clear volume curve'),
    );
    if (vaNhac) set(vaNhac);
  },

  doiKieuMoc: (id, kenh, tSec, chon) => {
    const state = get();
    const ov = state.overlays.find((o) => o.id === id);
    if (!ov || trackKhoa(state.tracks, ov.trackId, 'overlay')) return;
    const moc = doiKieuDoan(ov.duongCong?.[kenh], tSec, chon);
    if (!moc) return;
    set(
      recordHistory(
        state,
        {
          overlays: state.overlays.map((o) =>
            o.id === id ? { ...o, duongCong: { ...o.duongCong, [kenh]: moc } } : o,
          ),
        },
        'Change easing',
        /* Nhãn gộp RIÊNG, không `moc:…`: đổi kiểu là một cú bấm rời, phải là một bước undo của riêng nó —
           dùng chung nhãn với `datMoc` thì một cú kéo núm ngay trước đó (trong cửa gộp) nuốt luôn bước này. */
        `kieu:${id}:${kenh}`,
      ),
    );
  },

  apChuyenDong: (id, chon, tuyChon) => {
    const state = get();
    const ov = state.overlays.find((o) => o.id === id);
    if (!ov || trackKhoa(state.tracks, ov.trackId, 'overlay')) return;
    const va = apChuyenDongCore(ov, chon, tuyChon);
    if (!va) return;
    set(
      recordHistory(
        state,
        { overlays: state.overlays.map((o) => (o.id === id ? { ...o, ...va } : o)) },
        'Apply motion',
        /* Chỉ cú KÉO thanh giây mới gộp (nhãn theo khe — không nuốt bước `moc:`/`kieu:` kề nó). Chọn preset,
           «Áp lại», «Gỡ mốc tay rồi áp» là cú bấm rời: mỗi cú một bước, kể cả khi bấm liền tay. */
        tuyChon?.gop ? `chuyendong:${id}:${Object.keys(chon).join('')}` : undefined,
      ),
    );
  },

  themTrack: (kind, sauId) => {
    const state = get();
    set(recordHistory(state, { tracks: themTrackCore(state.tracks, kind, sauId) }, 'Add track'));
  },

  xoaTrack: (id) => {
    const state = get();
    const ra = xoaTrackCore(state.tracks, state.overlays, state.musicTracks, id);
    if (!ra) {
      /* Từ chối vì không còn hàng MỞ nào hứng món (R05) thì phải nói ra — nút Xoá hàng vẫn sáng trong ca này.
         Hàng KHOÁ thì nút đã tắt kèm lời nhắc ở `BangHang`; hàng cuối/hàng chính cũng thế. */
      const t = state.tracks.find((x) => x.id === id);
      if (t && t.kind !== 'main' && t.locked !== true && state.tracks.filter((x) => x.kind === t.kind).length > 1) {
        storeNotice('warn', 'Every other row of this lane is locked, so this row was not deleted. Unlock a row first.');
      }
      return false;
    }
    set(recordHistory(state, ra, 'Delete track'));
    return true;
  },

  doiTenTrack: (id, ten) => {
    const state = get();
    const sach = ten.trim();
    const cu = state.tracks.find((t) => t.id === id);
    if (!cu || (cu.name ?? '') === sach) return; // không đổi ⇒ không một bước undo rỗng nào
    set(
      recordHistory(
        state,
        { tracks: state.tracks.map((t) => (t.id === id ? { ...t, name: sach || undefined } : t)) },
        'Rename track',
        `track:${id}`,
      ),
    );
  },

  doiThuTuTrack: (id, buoc) => {
    const state = get();
    const tracks = doiThuTuTrackCore(state.tracks, id, buoc);
    if (tracks === state.tracks) return;
    /* Đổi thứ tự HÀNG là đổi thứ tự CHỒNG — nên mảng `overlays` phải được sắp lại NGAY trong
       cùng một bước undo. Tách làm hai bước là ⌘Z một lần trả hàng về mà để nguyên chồng lớp
       đã đảo: hai nửa của cùng một thao tác, và không ai thấy nửa nào sai. */
    set(
      recordHistory(
        state,
        { tracks, overlays: sapLaiTheoTrack(state.overlays, tracks) },
        'Reorder track',
        `track:${id}`,
      ),
    );
  },

  datCongTacTrack: (id, congTac) => {
    const state = get();
    const cu = state.tracks.find((t) => t.id === id);
    if (!cu) return;
    /* `hidden` chỉ có nghĩa với hàng LỚP PHỦ, `muted` chỉ với hàng TIẾNG, và không công tắc nào
       chạm hàng CHÍNH. «Ẩn dòng clip nền» là một câu không có nghĩa — thứ người dựng muốn ở đó
       là bỏ tick KEEP, và nó đã có. Chặn ở CỬA STORE chứ không chỉ giấu nút: phím tắt và undo
       đi thẳng vào đây. */
    if (cu.kind === 'main' && (congTac.hidden !== undefined || congTac.muted !== undefined)) return;
    if (congTac.hidden !== undefined && cu.kind !== 'overlay') return;
    if (congTac.muted !== undefined && cu.kind !== 'audio') return;
    const moi = { ...cu, ...congTac };
    if (moi.locked === cu.locked && moi.hidden === cu.hidden && moi.muted === cu.muted) return;
    set(
      recordHistory(
        state,
        { tracks: state.tracks.map((t) => (t.id === id ? moi : t)) },
        congTac.locked !== undefined ? 'Lock track' : congTac.hidden !== undefined ? 'Hide track' : 'Mute track',
        `track:${id}`,
      ),
    );
  },

  thaOverlayVaoHang: (id, trackId, chiSo) => {
    const state = get();
    const i = state.overlays.findIndex((ov) => ov.id === id);
    const ov = state.overlays[i];
    if (!ov) return;
    // Khoá hai đầu: không kéo được món của hàng khoá, và không thả được vào hàng khoá.
    if (trackKhoa(state.tracks, ov.trackId, 'overlay')) return;
    if (trackKhoa(state.tracks, trackId, 'overlay')) return;
    const den = Math.max(0, Math.min(state.overlays.length - 1, Math.round(chiSo)));
    if (den === i && (ov.trackId ?? trackCua(ov, state.tracks, 'overlay')) === trackId) return;

    const con = [...state.overlays];
    con.splice(i, 1);
    con.splice(Math.min(den, con.length), 0, { ...ov, trackId });
    set(
      recordHistory(
        state,
        // `sapLaiTheoTrack` là chốt cuối: nếu `chiSo` rơi ra ngoài khối của hàng đích thì nó kéo
        // về, nên một phép tính sai ở tầng trên KHÔNG bao giờ phá được bất biến z-order.
        { overlays: sapLaiTheoTrack(con, state.tracks) },
        'Reorder overlay',
        `overlay:${id}`,
      ),
    );
  },

  nhanBanLopDieuChinh: (id) => {
    const state = get();
    const i = state.overlays.findIndex((ov) => ov.id === id);
    const goc = state.overlays[i];
    if (!goc || goc.type !== 'adjust') return false;
    /* BẢN SAO LÀ MỘT MÓN MỚI (B-T2, 25/09): gốc nằm trên hàng khoá thì bản sao sang hàng mở đầu tiên — cùng luật
       `addOverlay`/dán; hết hàng mở ⇒ từ chối trọn. Bản cũ đẻ bản sao NGAY TRÊN hàng khoá: sinh ra đã kẹt, không
       kéo, không xoá được. Đọc bản gốc (chép) không phải sửa nó, nên KHÔNG từ chối khi còn hàng mở. */
    const hangGoc = trackCua(goc, state.tracks, 'overlay');
    const hang = hangMoChoMon(state.tracks, goc.trackId, 'overlay');
    if (hang === null) {
      storeNotice('warn', 'Every overlay track is locked, so nothing was added. Unlock a track and try again.');
      return false;
    }
    const idMoi = newId('ov');
    const ban: OverlayItem = hang === hangGoc ? { ...goc, id: idMoi } : { ...goc, id: idMoi, trackId: hang };
    let overlays = [...state.overlays];
    // Chèn NGAY TRÊN bản gốc: thứ tự mảng là z-order, nên chỉ số i + 1 là «đè lên». Sang hàng khác thì
    // `sapLaiTheoTrack` kéo nó về đúng khối của hàng ấy (bất biến z-order).
    overlays.splice(i + 1, 0, ban);
    if (hang !== hangGoc) overlays = sapLaiTheoTrack(overlays, state.tracks);
    set(
      recordHistory(
        state,
        {
          overlays,
          // Gắn bản sao vào ĐÚNG những clip bản gốc đang gắn — không thì nó mồ côi và không nung.
          segments: state.segments.map((s) =>
            s.overlayIds?.includes(id) ? { ...s, overlayIds: [...s.overlayIds, idMoi] } : s,
          ),
          selectedOverlayId: idMoi,
          selectedOverlayIds: [idMoi],
          overlaySelectionAnchorId: idMoi,
        },
        'Duplicate adjustment layer',
      ),
    );
    return true;
  },

  chepVungChon: () => {
    const state = get();
    const bo = chepTuVungChon({
      ...state,
      selectedOverlayIds: state.selectedOverlayId ? state.selectedOverlayIds : [],
    });
    if (!bo) return false;
    set({ boChep: bo });
    if (bo.loai === 'lop') {
      if (bo.lop.length === 1) storeNotice('info', 'Overlay copied. Press ⌘V to paste it at the playhead.');
      else storeNotice('info', 'Copied {count} overlay(s). Press ⌘V to paste at the playhead.', { count: bo.lop.length });
    } else {
      storeNotice('info', 'Copied {count} clip(s). Press ⌘V to paste at the playhead.', { count: bo.clip.length });
    }
    return true;
  },

  danBoChep: () => {
    const state = get();
    const bo = state.boChep;
    if (!bo) return false;
    const tai = state.currentTime;

    if (bo.loai === 'lop') {
      const kq = danLopPhu(bo.lop, state, tai, newId);
      if (!kq) {
        storeNotice('warn', 'Every overlay track is locked, so nothing was pasted. Unlock a track and paste again.');
        return false;
      }
      set({
        /* MỘT bước undo cho cả lượt dán: lớp mới + các clip vừa nhận id của chúng vào `overlayIds`. */
        ...recordHistory(state, { overlays: kq.overlays, segments: kq.segments }, 'Paste'),
        // Chọn mọi lớp vừa dán (mỏ neo trên cùng là lớp trên cùng), bật khung.
        selectedOverlayId: kq.idMoi[kq.idMoi.length - 1],
        selectedOverlayIds: kq.idMoi,
        overlaySelectionAnchorId: kq.idMoi[0] ?? null,
        selectedSegmentId: null,
        selectedSegmentIds: [],
        selectionAnchorId: null,
        selectedMusicTrackId: null,
        khungOverlayHien: true,
        overlayVuaThemId: null,
      });
      if (kq.moCoi > 0) {
        storeNotice('warn', 'Added over a gap, so it is not attached to any clip and will not be exported. Drag it onto a clip and click the amber "No clip" chip on it.');
      }
      return true;
    }

    const kq = danClipRipple(bo, state, tai, newId);
    if (!kq) {
      storeNotice('warn', 'The copied clips come from a video that is not open in this project, so nothing was pasted.');
      return false;
    }
    const daDung = new Set<string>();
    for (const c of state.segments) {
      daDung.add(c.tag.trim().toLowerCase());
      if (c.rawFileName) daDung.add(c.rawFileName.toLowerCase());
    }
    const soTay = { tiep: nextHandCutNumber(state.segments) };
    const moi = new Set(kq.idMoi);
    const coTen = kq.segments.map((c) => (moi.has(c.id) ? { ...c, ...tenBanSao(c, daDung, soTay) } : c));
    /* Cùng hai bước bố cục của mọi cú kéo/xoá: MAGNET dồn, rồi `relayout` dời add-in đã GẮN theo clip
       vừa bị đẩy (khi LINKAGE bật). Clip dán có id mới nên không mang add-in nào đi theo. */
    const segments = state.mainTrackMagnet ? packTimeline(coTen) : coTen;
    set(
      recordHistory(
        state,
        {
          ...relayout(state, segments),
          selectedSegmentId: kq.idMoi[0],
          selectedSegmentIds: kq.idMoi,
          selectionAnchorId: kq.idMoi[0],
          selectedOverlayId: null,
          selectedOverlayIds: [],
          overlaySelectionAnchorId: null,
          selectedMusicTrackId: null,
        },
        'Paste',
      ),
    );
    if (kq.boQua > 0) {
      storeNotice('warn', 'Pasted {count} clip(s); {skipped} came from a video that is not open in this project and were left out.', {
        count: kq.idMoi.length,
        skipped: kq.boQua,
      });
    }
    return true;
  },

  deleteOverlay: (id) => {
    const state = get();
    const overlay = state.overlays.find((ov) => ov.id === id);
    // Khoá chặn cả cửa XOÁ — xem chú thích ở `updateOverlay`.
    if (overlay && trackKhoa(state.tracks, overlay.trackId, 'overlay')) return;
    /* HM-FC-34: bản DÁN dùng CHUNG url/đường của bản gốc — thả blob khi một lớp khác (hay bộ chép) còn
       giữ nó là giết hình của lớp kia trên bản web. Không lớp nào chung ⇒ đúng đường thả cũ. */
    const cungTaiSan = (o: OverlayItem): boolean =>
      (!!overlay?.contentUrl && o.contentUrl === overlay.contentUrl) ||
      (!!overlay?.sourcePath && o.sourcePath === overlay.sourcePath);
    // Bộ chép giữ bản sâu MANG CÙNG id với lớp gốc — nên vế bộ chép không loại theo id.
    const conNguoiGiu =
      state.overlays.some((o) => o.id !== id && cungTaiSan(o)) ||
      (state.boChep?.loai === 'lop' && state.boChep.lop.some(cungTaiSan));
    if (!conNguoiGiu) releaseAddInMedia(overlay?.contentUrl, overlay?.sourcePath);

    const remainingIds = state.selectedOverlayIds.filter((x) => x !== id);
    const nextSelected =
      state.selectedOverlayId === id ? (remainingIds[remainingIds.length - 1] ?? null) : state.selectedOverlayId;
    set(
      recordHistory(
        state,
        {
          overlays: state.overlays.filter((ov) => ov.id !== id),
          // Detach it from every clip too, otherwise the clip stays flagged for re-encode forever
          // because of an overlay that no longer exists.
          segments: state.segments.map((s) =>
            s.overlayIds?.includes(id)
              ? { ...s, overlayIds: s.overlayIds.filter((x) => x !== id) }
              : s,
          ),
          selectedOverlayId: nextSelected,
          selectedOverlayIds: nextSelected ? remainingIds : [],
          overlaySelectionAnchorId:
            state.overlaySelectionAnchorId === id ? nextSelected : state.overlaySelectionAnchorId,
        },
        'Delete overlay',
      ),
    );
  },

  deleteSelectedOverlays: () => {
    const state = get();
    if (!state.selectedOverlayId) return false;
    const rawIds = new Set(
      state.selectedOverlayIds.length > 0 ? state.selectedOverlayIds : [state.selectedOverlayId],
    );
    rawIds.add(state.selectedOverlayId);
    const doomed = state.overlays.filter(
      (ov) => rawIds.has(ov.id) && !trackKhoa(state.tracks, ov.trackId, 'overlay'),
    );
    if (doomed.length === 0) return false;
    if (doomed.length === 1) {
      state.deleteOverlay(doomed[0].id);
      return true;
    }

    const doomedIds = new Set(doomed.map((ov) => ov.id));
    const surviving = state.overlays.filter((ov) => !doomedIds.has(ov.id));
    const releasedKeys = new Set<string>();
    for (const overlay of doomed) {
      const key = `${overlay.contentUrl ?? ''}|${overlay.sourcePath ?? ''}`;
      if (key === '|' || releasedKeys.has(key)) continue;
      const cungTaiSan = (o: OverlayItem): boolean =>
        (!!overlay.contentUrl && o.contentUrl === overlay.contentUrl) ||
        (!!overlay.sourcePath && o.sourcePath === overlay.sourcePath);
      const conNguoiGiu =
        surviving.some(cungTaiSan) ||
        (state.boChep?.loai === 'lop' && state.boChep.lop.some(cungTaiSan));
      if (!conNguoiGiu) {
        releaseAddInMedia(overlay.contentUrl, overlay.sourcePath);
        releasedKeys.add(key);
      }
    }

    const remainingSelected = state.selectedOverlayIds.filter((id) => !doomedIds.has(id));
    const nextSelected = remainingSelected[remainingSelected.length - 1] ?? null;
    set(
      recordHistory(
        state,
        {
          overlays: surviving,
          segments: state.segments.map((s) =>
            s.overlayIds?.some((x) => doomedIds.has(x))
              ? { ...s, overlayIds: s.overlayIds.filter((x) => !doomedIds.has(x)) }
              : s,
          ),
          selectedOverlayId: nextSelected,
          selectedOverlayIds: nextSelected ? remainingSelected : [],
          overlaySelectionAnchorId:
            state.overlaySelectionAnchorId && !doomedIds.has(state.overlaySelectionAnchorId)
              ? state.overlaySelectionAnchorId
              : nextSelected,
          khungOverlayHien: nextSelected !== null,
        },
        'Delete overlays',
      ),
    );
    return true;
  },

  /**
   * Rút lớp ra khỏi mảng rồi cắm lại ở chỗ mới — splice, không sort.
   *
   * Không đổi một trường nào của `OverlayItem`: sắp lại thứ tự chồng KHÔNG bắt cả kho clip cắt lại.
   * Chỉ clip có hai lớp ĐÈ NHAU về thời gian mới đổi con dấu — vì chỉ ở đó byte file ra đổi — qua
   * bản ghi thứ tự chồng mà `addInsDigestOf` nối sau phần đã sort (HM-KT-24, `core/thuTuLop.ts`).
   *
   * `chiSoMoi` được kẹp chứ không từ chối: chỗ gọi là một cú thả chuột, mà thả hụt ra ngoài lane
   * phải hạ cánh ở lớp trên cùng / dưới cùng, không phải là một cú bấm không làm gì.
   */
  doiThuTuOverlay: (id, chiSoMoi) => {
    const state = get();
    const tu = state.overlays.findIndex((ov) => ov.id === id);
    if (tu === -1) return;
    /* Hạng chồng là một thuộc tính của lớp — lớp trên hàng khoá không đổi hạng (B-T2, 25/09: cửa này lọt khoá). */
    if (trackKhoa(state.tracks, state.overlays[tu].trackId, 'overlay')) return;
    const den = Math.max(0, Math.min(state.overlays.length - 1, Math.round(chiSoMoi)));
    if (den === tu) return; // không nhích ⇒ không một bước undo rỗng nào

    const overlays = [...state.overlays];
    const [lop] = overlays.splice(tu, 1);
    overlays.splice(den, 0, lop);
    /* Sắp lại SAU khi chèn: một cú kéo đổi hạng chồng không được phép đẩy lớp sang khối của
       track khác. Nếu đích nằm ngoài khối của track nó, `sapLaiTheoTrack` kéo nó về — tức cú kéo
       chỉ có hiệu lực TRONG track, đúng như hàng trên thước bày ra. */
    set(recordHistory(state, { overlays: sapLaiTheoTrack(overlays, state.tracks) }, 'Reorder overlay'));
  },

  /** Attaching an overlay is what flips a clip from stream copy to re-encode. */
  attachOverlayToSegment: (segmentId, overlayId) => {
    const state = get();
    /* Gắn = đổi chủ (LINKAGE + clip nung) — cùng cửa khoá với `reattachAddIn` (B-T2, 25/09: cửa này lọt khoá).
       Id KHÔNG có trong `overlays` ⇒ không gắn: một id ma trong `overlayIds` lật clip sang nén lại
       (`segmentNeedsReencode`) và để một bước undo không làm gì — đúng ca một cửa «Thêm…» bị từ chối mà vẫn gắn. */
    const lop = state.overlays.find((o) => o.id === overlayId);
    if (!lop || trackKhoa(state.tracks, lop.trackId, 'overlay')) return;
    set(
      recordHistory(
        state,
        {
          segments: state.segments.map((s) =>
            s.id === segmentId && !s.overlayIds?.includes(overlayId)
              ? { ...s, overlayIds: [...(s.overlayIds ?? []), overlayId] }
              : s,
          ),
        },
        'Attach overlay',
      ),
    );
  },

  /**
   * Moves an add-in's ownership from whatever clip holds it to `segmentId`.
   *
   * The missing half of dragging an item along the lane. Ownership is the `overlayIds` / `musicIds`
   * array and nothing else; written only at creation time, an overlay dragged off clip #3 and parked
   * over clip #10 would still belong to #3 and follow #3 whenever it moves.
   *
   * Detaching everywhere before attaching is deliberate: an add-in owned by two clips is burned into
   * both, and a re-attach that only added would quietly double it. `null` detaches and attaches
   * nothing, which is the orphan state the lane already draws a warning for.
   */
  reattachAddIn: (kind, addInId, segmentId) => {
    const state = get();
    /* Đổi chủ là đổi món ấy đi theo AI (LINKAGE) và nung vào clip NÀO — món trên hàng khoá không đổi chủ
       (R05). Hỏi đúng họ của món: lớp phủ hỏi hàng lớp phủ, dải hỏi hàng tiếng. */
    const mon = kind === 'overlay' ? state.overlays.find((o) => o.id === addInId) : state.musicTracks.find((m) => m.id === addInId);
    if (mon && trackKhoa(state.tracks, mon.trackId, kind === 'overlay' ? 'overlay' : 'audio')) return;
    const key = kind === 'overlay' ? 'overlayIds' : 'musicIds';

    const segments = state.segments.map((s) => {
      const ids = s[key] ?? [];
      const holds = ids.includes(addInId);
      if (s.id === segmentId) return holds ? s : { ...s, [key]: [...ids, addInId] };
      return holds ? { ...s, [key]: ids.filter((x) => x !== addInId) } : s;
    });

    set(recordHistory(state, { segments }, kind === 'overlay' ? 'Attach overlay' : 'Attach music'));
  },

  addMusicTrack: (music) => {
    const state = get();
    /* SINH RA ĐÃ KẸT (R05) — cùng luật `addOverlay`: hàng nhắm tới khoá ⇒ rơi vào hàng tiếng MỞ đầu tiên; ghi
       `trackId` CHỈ khi phải rẽ, nên ca thường y từng byte như trước. Mọi hàng tiếng khoá ⇒ từ chối trọn và nói
       ra — một dải đẻ vào hàng khoá là dải không kéo, không tỉa, không xoá được. */
    const hang = hangMoChoMon(state.tracks, music.trackId, 'audio');
    if (hang === null) {
      storeNotice('warn', 'Every audio track is locked, so nothing was added. Unlock a track and try again.');
      return false;
    }
    const dai = hang === trackCua(music, state.tracks, 'audio') ? music : { ...music, trackId: hang };
    set(recordHistory(state, { musicTracks: [...state.musicTracks, dai] }, 'Add music'));
    return true;
  },

  thayBanDungHighlight: ({ bedCu, clips, bed }) => {
    const state = get();
    const cu = bedCu ? state.musicTracks.find((m) => m.id === bedCu) : undefined;
    if (cu && trackKhoa(state.tracks, cu.trackId, 'audio')) return 'bedCuKhoa';
    if (bed && hangMoChoMon(state.tracks, bed.trackId, 'audio') === null) return 'hetHangTieng';
    // «Dựng lại» phải THAY bed cũ, không chồng thêm — và cả lượt là MỘT bước hoàn tác.
    state.beginHistoryTransaction('Build highlight');
    try {
      if (cu) state.deleteMusicTrack(cu.id);
      state.setSegments(clips);
      if (bed) state.addMusicTrack(bed);
      if (clips[0]) state.setSelectedSegmentId(clips[0].id);
    } finally {
      // `finally`: transaction không đóng là mọi thao tác sau đó rơi vào một cử chỉ không bao giờ kết thúc.
      state.endHistoryTransaction();
    }
    return 'ok';
  },

  updateMusicTrack: (id, updates) => {
    const state = get();
    /* KHOÁ HÀNG TIẾNG CHẶN Ở CỬA STORE (R05, 24/09) — cùng hai vế `updateOverlay`: hàng NGUỒN khoá ⇒ không bản
       vá nào của người dùng ăn (kéo, tỉa, fade, núm, đường cong, tắt tiếng, thay file, giọng sạch, ô «Hàng»);
       hàng ĐÍCH khoá ⇒ không thả vào được (thả lọt là kẹt vĩnh viễn). Đo 24/09 trước bản vá: 11 bản vá qua cửa
       này đều lọt, mỗi bản +1 bước undo. Cửa HỆ THỐNG (URL phát, file giọng sạch xong) đi `datUrlPhatThuNhac` /
       `datFileGiongSach` — KHÔNG qua đây, nên khoá không làm tắt tiếng một dải đang trích. */
    const cuKhoa = state.musicTracks.find((m) => m.id === id);
    if (cuKhoa && trackKhoa(state.tracks, cuKhoa.trackId, 'audio')) return;
    if (updates.trackId !== undefined && trackKhoa(state.tracks, updates.trackId, 'audio')) return;
    // Cùng luật với `updateOverlay`: mép → cắt tỉa, chỉ vị trí → di chuyển, còn lại (fade…) → sửa.
    const label =
      updates.duration !== undefined
        ? 'Trim music'
        : updates.startTime !== undefined
          ? 'Move music'
          : 'Edit music';
    /* ═══ TỈA MÉP TRÁI: MỐC ÂM LƯỢNG PHẢI ĐỨNG YÊN TRÊN THƯỚC (HM-FC-28) ══════════════════════════
       Mốc tính từ ĐẦU DẢI, và tỉa trái là dời cái đầu ấy — cùng lẽ `updateOverlay` đã học 11/09. Đo trên
       mã cũ qua chính bản vá `handleTrimLeft` gửi: chỗ «hạ nhạc» ở giây 5–9 trôi sang 7–11 sau cú tỉa 2 s
       (giây 5,5: 0,25 → 1,00; giây 10,5: 1,00 → 0,25) — nhạc hạ lệch khỏi lời thề đúng bằng quãng vừa
       tỉa. Nhận ra cú tỉa trái bằng cùng dấu hiệu `updateOverlay` dùng: đổi CẢ `startTime` lẫn `duration`,
       tổng hai lượng đổi bằng 0. Dải không mốc ⇒ nhánh này không chạy ⇒ bản ghi y từng byte như trước;
       bản vá tự mang `duongCong` (xoá mốc…) thì nó thắng. */
    const cu = state.musicTracks.find((m) => m.id === id);
    const dichTrai =
      cu?.duongCong && !('duongCong' in updates) && updates.startTime !== undefined && updates.duration !== undefined
        ? updates.startTime - cu.startTime
        : 0;
    const vaMoc =
      cu && dichTrai !== 0 && Math.abs(dichTrai + ((updates.duration ?? cu.duration) - cu.duration)) < 1e-6
        ? { duongCong: doiGocDuongCong(cu.duongCong, dichTrai, updates.duration ?? cu.duration) }
        : {};
    set(
      recordHistory(
        state,
        { musicTracks: state.musicTracks.map((m) => (m.id === id ? { ...m, ...updates, ...vaMoc } : m)) },
        label,
        `music:${id}`,
      ),
    );
  },

  datUrlPhatThuNhac: (id, url) => {
    const state = get();
    // Dải đã bị xoá trong lúc ffmpeg chạy ⇒ KHÔNG dựng lại. `map` trên một mảng không chứa nó là
    // no-op, nhưng câu này nói rõ ý ra và tránh một lượt `set` (và một lượt vẽ) cho không.
    if (!state.musicTracks.some((m) => m.id === id)) return;
    // `set` TRẦN, không `recordHistory` — xem chú thích ở phần khai báo.
    set({ musicTracks: state.musicTracks.map((m) => (m.id === id ? { ...m, audioUrl: url } : m)) });
  },

  datFileGiongSach: (id, file) => {
    const state = get();
    const cu = state.musicTracks.find((m) => m.id === id);
    if (!cu?.giongSach) return;
    const musicTracks = state.musicTracks.map((m) =>
      m.id === id ? { ...m, giongSach: { phienBan: PHIEN_BAN_LAM_SACH, duong: file.duong, url: file.url } } : m,
    );
    // File tới ĐỔI FILE RA (exporter đọc nó) ⇒ cái tick CONFIRM phải rơi như mọi cú sửa nhạc — cùng cửa
    // `confirmationInvalidation` mà `recordHistory` dùng, chỉ không đẩy bản chụp nào lên ngăn undo.
    set({
      musicTracks,
      ...confirmationInvalidation(state, state.segments, state.overlays, musicTracks, state.tracks),
    });
  },

  deleteMusicTrack: (id) => {
    const state = get();
    const track = state.musicTracks.find((m) => m.id === id);
    /* KHOÁ CHẶN XOÁ (R05) — TRƯỚC mọi việc bên dưới: thả media hay xoá sóng rồi mới từ chối là dải còn đó mà
       tiếng/sóng đã chết. Phím Delete (`xoaVungChon`), nút Xoá của menu khối và bảng Nhạc, và HighlightBar
       dựng lại đều đi qua cửa này. */
    if (track && trackKhoa(state.tracks, track.trackId, 'audio')) return;
    // Only release media this track owns. A detached-audio track carries the SOURCE's own path in
    // `sourcePath` (and, until its extraction finishes, the source's url in `audioUrl`); releasing
    // either would kill the preview of the whole 6.5 GB file. See `betNguonCuaDai`.
    if (track && !betNguonCuaDai(state, track)) {
      releaseAddInMedia(track.audioUrl, track.sourcePath);
    }
    /*
     * Bed chết thì dải sóng của nó phải chết theo — NHƯNG chỉ khi không còn bed nào khác trỏ vào
     * cùng một file. Hai bed cắt ra từ MỘT bài là chuyện thường (một đoạn mở đầu, một đoạn kết),
     * và khoá cache là khoá NGUỒN chứ không phải khoá bed: xoá theo bed là bắt bed còn lại giải
     * mã lại cả bài chỉ vì hàng xóm bị xoá.
     */
    if (track) {
      const khoa = khoaNguonNhac(track.sourcePath, track.audioUrl);
      const bedKhacDung = state.musicTracks.some(
        (m) => m.id !== id && khoaNguonNhac(m.sourcePath, m.audioUrl) === khoa,
      );
      /*
       * ⚠️ THẺ CLIP CŨNG LÀ NGƯỜI DÙNG CACHE. Thẻ clip video vẽ sóng bằng CÙNG một kim tự tháp, khoá
       * bằng CÙNG một khoá nguồn (đường dẫn của file video). Chỉ hỏi «còn BED nào dùng khoá ấy không»
       * thì chuỗi này chạy trọn và im lặng: tách âm thanh clip 02 (bed trỏ vào chính file video) → đổi
       * ý, xoá dải tiếng ấy → không còn bed nào ⇒ `xoaSongCua` → kim tự tháp của CẢ MASTER bị xoá, mọi
       * thẻ clip rơi về dải mờ, và nằm đó VĨNH VIỄN trong phiên (`useSongEnvelope` chỉ xin lại khi
       * `[enabled, khoaNguon, url, path]` đổi, mà không cái nào đổi). Cùng lớp lỗi `huyCho` ở
       * `songService.ts` đã kể, ở một cửa khác — nên chặn bằng cùng một câu hỏi: CÒN AI CẦN KHÔNG.
       *
       * Hỏi `sources` chứ không hỏi `segments`: thẻ clip đọc sóng theo NGUỒN của nó, và chừng nào nguồn
       * còn nạp thì chừng ấy còn có thể có thẻ đang vẽ. Nguồn bị gỡ hẳn thì `removeSource` là cửa dọn
       * của nó — cửa ấy gọi `xoaSongCua` ngay cạnh `clearThumbsFor`, nên không có kim tự tháp nào mồ
       * côi.
       */
      const nguonConDung = state.sources.some(
        (e) => e.url && khoaNguonNhac(e.ref.path, e.url) === khoa,
      );
      if (!bedKhacDung && !nguonConDung) xoaSongCua(khoa);
    }

    /*
     * ═══ XOÁ DẢI TIẾNG ⇒ CLIP TỰ ĐỘNG CÓ TIẾNG LẠI ═══════════════════════════════════════════════
     * Xoá dải tiếng tách ra thì clip nguồn TỰ có tiếng lại — để BẢO VỆ DỮ LIỆU của file khi người
     * dựng muốn khôi phục âm thanh.
     *
     * VÌ SAO NÓ PHẢI THẾ: clip mất tiếng vì `tachAmThanh` tự đặt dấu, và đặt vì có một dải cầm tiếng
     * ấy thay clip (xem NỬA 2 ở `tachAmThanh`) — không phải một lựa chọn người dựng đã bấm. Dải đi rồi
     * mà dấu ở lại thì tiếng gốc không còn ai cầm: `-an` đi tới ffmpeg, và người dựng nhận một file
     * CÂM sau một thao tác mà mọi app dựng phim khác đọc là «bỏ bản tách, quay về nguyên bản». Không
     * có nút nào trên màn hình nói cho họ biết phải bấm gì để lấy lại.
     *
     * BA CỬA, VÀ KHÔNG CỬA NÀO THỪA:
     *   1. `betNguonCuaDai` — dải bị xoá phải là TIẾNG TÁCH RA (mang url/đường của một nguồn video
     *      đang nạp), không phải một bed nhạc mp3 người dựng kéo vào. Xoá một bed nhạc mà mở tiếng
     *      clip lên là đổi cả bản trộn sau lưng người dựng.
     *   2. clip đang bị CHÍNH dải này lấy tiếng (`tiengTachSang === id` — xem chú thích tại chỗ).
     *   3. KHÔNG CÒN DẢI TIẾNG NÀO KHÁC của chính clip ấy. Một clip có thể mang hai dải tiếng (tách
     *      rồi cắt đôi dải ra); mở tiếng clip trong lúc dải kia còn sống là nghe ĐÚP — đúng cái mà
     *      NỬA 2 của `tachAmThanh` sinh ra để chặn.
     *
     * Nằm TRONG cùng một `recordHistory` với việc xoá ⇒ ⌘Z trả lại CẢ HAI nửa trong một bước, y
     * như `tachAmThanh` ghi cả hai nửa trong một bước.
     */
    const laTiengCuaNguon = !!track && betNguonCuaDai(state, track);
    const segmentsSau = state.segments.map((s) => {
      if (!s.musicIds?.includes(id)) return s;
      const conLai = s.musicIds.filter((x) => x !== id);
      const conDaiTiengKhac =
        laTiengCuaNguon &&
        conLai.some((mid) => {
          const m = state.musicTracks.find((t) => t.id === mid);
          return !!m && betNguonCuaDai(state, m);
        });
      /* CỬA 2 HỎI `tiengTachSang`, KHÔNG HỎI `isMuted`: câu hỏi là «clip này có đang bị lấy mất tiếng
         không», và tách tiếng không đụng `isMuted` — hỏi `isMuted` thì xoá dải đi mà clip vẫn câm vĩnh
         viễn, không đường nào lấy lại. `s.tiengTachSang === id` còn chặt hơn: chỉ trả tiếng về khi dải
         VỪA XOÁ đúng là dải đang cầm tiếng của clip này — xoá một bed nhạc nền gắn kèm thì không đụng gì. */
      return laTiengCuaNguon && s.tiengTachSang === id && !conDaiTiengKhac
        ? { ...s, musicIds: conLai, tiengTachSang: undefined }
        : { ...s, musicIds: conLai };
    });

    set(
      recordHistory(
        state,
        {
          musicTracks: state.musicTracks.filter((m) => m.id !== id),
          segments: segmentsSau,
          selectedMusicTrackId:
            state.selectedMusicTrackId === id ? null : state.selectedMusicTrackId,
        },
        'Delete music',
      ),
    );

    /* Lượt trích tiếng của dải này (nếu còn đang chạy) chết theo — một ffmpeg đọc 551 MB cho một
       dải không còn trên timeline là công đốt không. File ĐÃ trích thì Ở LẠI cho ⌘Z: lý lẽ đầy
       đủ ở `quenTachTieng`. */
    quenTachTieng(id);
  },

  /**
   * ═══════════════════════════════════════════════════════════════════════════════════════════
   * TÁCH ÂM THANH KHỎI CLIP VIDEO — như «Tách âm thanh» của CapCut, «Unlink» của Premiere
   * ═══════════════════════════════════════════════════════════════════════════════════════════
   * ĐI ĐÚNG KHUÔN CỦA MỌI APP DỰNG PHIM, VÀ ĐÚNG KHUÔN ĐÃ CÓ TRONG NHÀ. Không có loại «dải
   * tiếng» thứ ba nào được đẻ ra ở đây: tiếng tách ra LÀ MỘT `MusicTrack` trên lane Audio, y hệt
   * một bed nhạc kéo vào — chỉ khác chỗ `audioUrl`/`sourcePath` trỏ vào chính FILE VIDEO (`audioUrl`
   * về sau được `datUrlPhatThuNhac` trỏ sang bản trích nhẹ). Nhờ vậy nó thừa hưởng NGUYÊN cả đường
   * đã trả giá: kéo, tỉa hai mép, âm lượng, fade, con dấu add-in, linkage, undo, lưu vào file dự án,
   * và dải sóng âm.
   *
   * FFMPEG KHÔNG PHẢI HỌC GÌ MỚI — tách tiếng không cần gì ở `engine/ffmpegArgs.ts` (fixture của
   * `check:cut:args` không đổi một byte):
   *   · bed vào graph bằng `extraInputs.push('-i', track.path)` rồi `[N:a]atrim=…` — `[N:a]` lấy
   *     luồng âm thanh của một `.mp4` đúng như của một `.mp3`, container không quan trọng;
   *   · `musicSteps` đã có `atrim=start=<sourceOffsetSec>` — tức «phát từ đâu trong file», chính
   *     là điểm VÀO của clip. Gán `sourceOffsetSec = segment.startTime` là xong.
   *
   * ═══ HAI NỬA, VÀ CẢ HAI PHẢI ĐI CÙNG MỘT BƯỚC UNDO ═══════════════════════════════════════
   *   NỬA 1 · đẻ bed trên lane Audio, gắn vào chính clip (`musicIds`) để nó không thành MỒ CÔI —
   *           add-in mồ côi KHÔNG được nung vào đâu cả (`core/addInCoverage.ts`), tức tách xong
   *           mà quên gắn thì file ra IM TIẾNG HOÀN TOÀN.
   *   NỬA 2 · `tiengTachSang = bed.id` trên clip (KHÔNG đụng `isMuted` — xem chú thích tại chỗ). Không có
   *           nửa này thì tiếng gốc và bed vừa tách cùng đi qua `amix` và file ra NGHE ĐÚP — cùng một
   *           tiếng, hai lần, lệch pha 0 nên nó thành to gấp đôi chứ không thành vọng.
   *
   * Hai nửa đi trong MỘT `recordHistory`: ⌘Z một lần trả về đúng trạng thái trước khi tách, chứ
   * không trả về «clip đã tách mà chưa có dải tiếng» — nửa vời ấy còn tệ hơn cả không undo được.
   *
   * ═══ CON DẤU CLIP (bắt buộc) ═════════════════════════════════════════════════════════════
   * Thao tác này ĐỔI BYTE FILE RA theo HAI đường, và cả hai đều có ô trong `segmentFingerprint`:
   *   · `segment.tiengTachSang` → ô riêng (`segment.tiengTachSang ? 't' : ''`);
   *   · bed mới gắn vào clip → `addIns.music`, tính bằng `addInsDigestOf` theo luật giao nhau.
   * Gate `check:cut:tachtieng` §2 khẳng định con dấu ĐỔI sau một lượt tách, và có phép nghịch
   * chạy thật cho từng nửa. Bỏ một trong hai ô là mở lại đúng ca tệ nhất: tách tiếng, bấm render,
   * app bảo «file cũ còn khớp» rồi giao lại file còn nguyên tiếng.
   *
   * ═══ BỐN CỬA TỪ CHỐI, MỖI CỬA MỘT CÂU RIÊNG (nếp §I-9) ═══════════════════════════════════
   * Một cú bấm không làm gì mà không nói vì sao là cách nhanh nhất để người dựng nghĩ app hỏng.
   */
  tachAmThanh: (segmentId) => {
    const state = get();
    const segment = state.segments.find((s) => s.id === segmentId);
    if (!segment) return false;

    // CỬA 1 — thanh master / section header không phải một clip xuất được, nên không có «tiếng
    // của nó» để tách ra. (Thanh master: dùng «Dùng trọn video làm một clip» trước.)
    if (segment.isSource || segment.isGroup) {
      storeNotice('warn', 'Only a real clip can have its audio detached. Turn the master bar into a clip first.');
      return false;
    }

    /* CỬA 1b (HM-FC-08) — clip có ĐƯỜNG tốc độ: dải tiếng chỉ mang được tốc độ HẰNG (`musicSteps`, `nhacMoc`), nên
       dải tách ra sẽ phát đều ở tốc độ trung bình trong khi hình chạy theo đường — lời lệch hình ngay giữa clip.
       Từ chối có lời thay vì đẻ một dải sai. */
    if (segment.tocDo?.duong) {
      storeNotice('warn', 'This clip has a speed ramp, and its audio cannot be moved to the audio track yet. Turn the ramp off first.');
      return false;
    }

    const entry = sourceOf(state.sources, segment);
    const url = entry?.url ?? state.videoUrl;
    const path = entry?.ref.path ?? state.sourceRef?.path;
    const probe = entry ? entry.probe : state.probe;

    // CỬA 2 — chưa có URL phát được thì bed đẻ ra sẽ là một dải câm không preview được, và
    // exporter cũng không có gì để `-i`.
    if (!url) {
      storeNotice('warn', 'The video for {tag} is not loaded, so its audio cannot be detached.', { tag: segment.tag });
      return false;
    }

    /* CỬA 3 — FILE KHÔNG CÓ TIẾNG. Hỏi `probe.audio` chứ không thử rồi đoán: ffprobe đã đọc
       danh sách luồng lúc nạp nguồn, nên câu trả lời có sẵn và chắc chắn. Tách tiếng từ một file
       câm sẽ đẻ ra một dải trông y như thật, mang `-i` vào graph, rồi `[N:a]` KHÔNG TỒN TẠI làm
       ffmpeg bỏ cả lượt render — một dải rỗng trên timeline đổi lấy một cú render chết.
       `probe == null` (chưa probe xong) thì CHO ĐI TIẾP: bản web không có ffprobe, và từ chối ở
       đây là lấy mất chức năng của cả một bản dựng vì một thứ chưa biết. */
    if (probe && !probe.audio) {
      storeNotice('warn', '{tag} has no audio track, so there is nothing to detach.', { tag: segment.tag });
      return false;
    }

    /* CỬA 4 — ĐÃ TÁCH RỒI. Không có trường «bed này sinh ra từ clip kia» trên `MusicTrack`, và
       cố ý không thêm: một trường mới phải đi qua `projectSchema`, phải có đường di trú, và phải
       được dọn ở ba chỗ. Danh tính suy ra được từ thứ đã có — bed gắn vào chính clip này, trỏ
       vào chính file này, và bắt đầu ở chính điểm vào này thì nó CHÍNH LÀ tiếng của clip này.
       Bấm hai lần mà đẻ hai dải chồng nhau là tiếng to gấp đôi, đúng cái nửa 2 ở trên chống.

       ═══ VẾ GIỮA PHẢI LÀ `laTiengTachRa`, KHÔNG ĐƯỢC LÀ `m.audioUrl === url` ══════════
       `datUrlPhatThuNhac` ghi đè `audioUrl` sang bản trích `.m4a` ngay khi ffmpeg xong (vài trăm ms
       trên file lớn). Từ giây ấy KHÔNG dải tách nào còn `audioUrl === url`, nên hỏi thẳng vế ấy thì
       cửa này không nhận ra ai — bấm lần hai đẻ thêm một dải Y HỆT ở ĐÚNG `timelineStart` GỐC: dải
       người dựng vừa kéo nằm ở chỗ mới, còn dải thứ hai — cùng tiếng ấy — nằm im ở chỗ cũ và vẫn
       phát. Lệnh có HAI cửa bấm (`BangThuocTinhClip` và menu của `SegmentCard`), nên bấm hai lần
       không cần cố ý.

       `laTiengTachRa` là câu trả lời CÓ SẴN của kho cho đúng câu hỏi này, và nó nhận cả HAI dấu
       (`audioUrl === n.url` HOẶC `sourcePath === n.path`). `sourcePath` được `tachAmThanh` cố ý
       giữ nguyên ở FILE GỐC vì nó là đường của exporter — nên nó là cái dấu SỐNG SÓT qua lượt
       trích. Vế `sourceOffsetSec` là vế «bắt đầu ở chính điểm vào này» nói ở đầu cửa. */
    const daCo = state.musicTracks.some(
      (m) =>
        (segment.musicIds ?? []).includes(m.id) &&
        laTiengTachRa(m, [{ url, path }]) &&
        Math.abs((m.sourceOffsetSec ?? 0) - segment.startTime) < 0.001,
    );
    if (daCo) {
      storeNotice('info', 'The audio of {tag} is already on the audio track.', { tag: segment.tag });
      return false;
    }

    /* CỬA 5 — HÀNG TIẾNG KHOÁ (R05, 24/09). Dải tách ra không ghi `trackId` ⇒ rơi vào hàng tiếng mặc định; hàng
       ấy khoá thì dải sinh ra đã kẹt (không kéo, không tỉa, không xoá được) — nên rẽ sang hàng MỞ đầu tiên, và
       khi mọi hàng tiếng khoá thì từ chối TRỌN: clip giữ nguyên tiếng, không `tiengTachSang` nửa vời. */
    const hangTach = hangMoChoMon(state.tracks, undefined, 'audio');
    if (hangTach === null) {
      storeNotice('warn', 'Every audio track is locked, so the audio of {tag} was not detached. Unlock a track and try again.', { tag: segment.tag });
      return false;
    }

    /* ĐỘ DÀI TRÊN THƯỚC, không đoạn nguồn: dải tiếng mang tốc độ của clip. Clip 2× nguồn 10 s nằm
       5 s trên thước; một dải dài 10 s phát 1× là lời lệch hình và nửa sau trộn nhầm sang clip kề.
       Nên dải dài đúng bằng clip và mang `tocDo` của clip — `nhacMoc` đọc file × rate, `musicSteps`
       retime. Clip 1× cho đúng số như khi không có tốc độ. */
    /* GIỮ KHUNG (HM-FC-07): phần giữ im tiếng, nên dải chỉ dài bằng phần FOOTAGE và bắt đầu SAU phần giữ
       đầu — `doDaiFootageTrenThuoc` = `exactTimelineDuration` từng bit khi clip không giữ khung. */
    const doDai = Math.max(MIN_SEGMENT_SEC, doDaiFootageTrenThuoc(segment));
    const bed: MusicTrack = {
      id: newId('music'),
      /* Tên nói NÓ TỪ ĐÂU RA, vì trên lane Audio nó nằm cạnh những bed nhạc thật và hai thứ ấy
         phải phân biệt được bằng mắt chứ không phải bằng cách bấm vào từng cái.
         KHÔNG dịch qua `t()`, và đây là chủ ý — cùng luật với `handCutName` ngay trên: `title`
         là DỮ LIỆU, nó đi vào `.fastcut.json` và đi tiếp vào tên file ra. Một tiêu đề đổi theo
         ngôn ngữ đang chọn nghĩa là mở cùng một dự án ở hai máy ra hai kết quả khác nhau. */
      title: `${segment.tag} · AUDIO`,
      audioUrl: url,
      sourcePath: path,
      /* VỊ TRÍ TRÊN THƯỚC là `timelineStart`; ĐIỂM VÀO TRONG FILE là `startTime`. Luật một-dòng
         của Cut, và đây đúng là chỗ dễ gán chéo nhất — gán ngược thì dải tiếng nằm đúng chỗ mà
         phát sai đoạn, hoặc phát đúng đoạn mà nằm sai chỗ. */
      startTime: Math.max(0, segment.timelineStart + giayGiuDau(segment)),
      duration: doDai,
      sourceOffsetSec: segment.startTime,
      sourceDurationSec: probe?.durationSec ?? 0,
      // Tốc độ của clip chép sang dải — chỉ khi ≠ 1× (dải từ clip thường không mang trường này).
      ...(segment.tocDo && !laTocDoThuong(segment.tocDo) ? { tocDo: segment.tocDo } : {}),
      /* ÂM LƯỢNG 1,0 VÀ FADE 0 — tách tiếng KHÔNG phải một hiệu ứng. Bed nhạc mở ở 0,8 vì nhạc
         nền phải nhường lời thoại; tiếng gốc của chính clip thì mặc định phải bằng đúng cái nó
         vốn có, nếu không thì «tách ra» đã âm thầm là «tách ra và vặn nhỏ 20%». */
      volume: 1,
      isMuted: false,
      fadeInSec: 0,
      fadeOutSec: 0,
      // Chỉ ghi khi phải rẽ khỏi hàng mặc định đang khoá (CỬA 5) — ca thường y từng byte như trước.
      ...(hangTach === trackCua({}, state.tracks, 'audio') ? {} : { trackId: hangTach }),
    };

    /* MỘT `set`, MỘT BƯỚC UNDO — không cần `beginHistoryTransaction` ở đây, và cố ý không dùng:
       `recordHistory` chụp `state` TRƯỚC rồi ghi CẢ patch, nên hai nửa đã nằm trong một mục. Mở
       thêm một transaction quanh một lời gọi duy nhất chỉ thêm một cặp begin/end phải nhớ đóng.
       Ngày nào thêm nửa thứ ba (ví dụ tách kèm khử ồn) thì lúc ấy mới cần, và lúc ấy
       phải bọc CẢ BA — chứ đừng gọi ba `set` rời rồi tưởng ⌘Z gỡ hết. */
    resetCoalescing();
    set(
      recordHistory(
        state,
        {
          musicTracks: [...state.musicTracks, bed],
          segments: state.segments.map((s) =>
            s.id === segmentId
              /* ═══ A STRUCTURAL FACT, NOT A FLAG (`docs/BAY-FAST-CUT.md` §C-48) ══════════════
                 «Detach audio» must NOT be expressed as `isMuted: true` («the editor chose to mute the clip»):
                 unmute in the properties panel would bring the source audio back and play it at the VIDEO's
                 position, even where no audio block exists. `tiengTachSang` states what is really happening and
                 NO button can flip it. `isMuted` is left untouched: it is the editor's own choice, and a detach has
                 no right to overwrite it — on reattach they must get back exactly the mute state they set. */
              ? { ...s, tiengTachSang: bed.id, musicIds: [...(s.musicIds ?? []), bed.id] }
              : s,
          ),
          selectedMusicTrackId: bed.id,
        },
        'Detach audio',
      ),
    );
    return true;
  },

  attachMusicToSegment: (segmentId, musicId) => {
    const state = get();
    // Cùng cửa khoá với `reattachAddIn(music)`, cùng luật «id ma không gắn» — xem `attachOverlayToSegment`.
    const dai = state.musicTracks.find((m) => m.id === musicId);
    if (!dai || trackKhoa(state.tracks, dai.trackId, 'audio')) return;
    set(
      recordHistory(
        state,
        {
          segments: state.segments.map((s) =>
            s.id === segmentId && !s.musicIds?.includes(musicId)
              ? { ...s, musicIds: [...(s.musicIds ?? []), musicId] }
              : s,
          ),
        },
        'Attach music',
      ),
    );
  },

  setSelectedSegmentId: (id) =>
    set({
      selectedSegmentId: id,
      selectedSegmentIds: id === null ? [] : [id],
      selectionAnchorId: id,
      selectedOverlayId: null,
      selectedOverlayIds: [],
      overlaySelectionAnchorId: null,
      selectedMusicTrackId: null,
    }),

  toggleSegmentInSelection: (id) =>
    set((state) => {
      const has = state.selectedSegmentIds.includes(id);
      const ids = has
        ? state.selectedSegmentIds.filter((x) => x !== id)
        : [...state.selectedSegmentIds, id];
      return {
        selectedSegmentIds: ids,
        // Anchor đi theo cú bấm mới nhất còn trong vùng chọn — bỏ chọn anchor thì lùi về
        // phần tử cuối, để panel thuộc tính không trỏ vào clip vừa bị bỏ.
        selectedSegmentId: has ? (ids[ids.length - 1] ?? null) : id,
        // Neo là clip VỪA BẤM kể cả khi cú bấm đó bỏ chọn — cùng nết với Finder.
        selectionAnchorId: id,
        selectedOverlayId: null,
        selectedOverlayIds: [],
        overlaySelectionAnchorId: null,
        selectedMusicTrackId: null,
      };
    }),

  chonSegmentTheoKhung: (ids, them, neoUuTien) =>
    set((state) => {
      const hopLe = new Set(
        state.segments.filter((s) => !s.isSource && !s.isGroup).map((s) => s.id),
      );
      const moi = ids.filter((id) => hopLe.has(id));
      const goc = them ? state.selectedSegmentIds.filter((id) => hopLe.has(id)) : [];
      const gop = [...goc, ...moi.filter((id) => !goc.includes(id))];
      const cu = state.selectedSegmentIds;
      // Tập không đổi thì không `set`: hàm này chạy theo nhịp khung trong lúc kéo khung.
      if (gop.length === cu.length && gop.every((id, i) => id === cu[i])) return {};
      // Neo: neo ưu tiên (Escape trả lại neo cũ) → neo hiện tại nếu còn trong vùng → clip cuối
      // vừa chạm khung.
      const neo =
        neoUuTien && gop.includes(neoUuTien)
          ? neoUuTien
          : state.selectedSegmentId && gop.includes(state.selectedSegmentId)
            ? state.selectedSegmentId
            : (gop[gop.length - 1] ?? null);
      return {
        selectedSegmentIds: gop,
        selectedSegmentId: neo,
        selectionAnchorId: neo,
        selectedOverlayId: null,
        selectedOverlayIds: [],
        overlaySelectionAnchorId: null,
        selectedMusicTrackId: null,
      };
    }),

  selectAllSegments: () =>
    set((state) => {
      const tatCa = timelineOrder(state.segments).map((s) => s.id);
      if (tatCa.length === 0) return {};
      const neo =
        state.selectedSegmentId && tatCa.includes(state.selectedSegmentId)
          ? state.selectedSegmentId
          : tatCa[0];
      return {
        selectedSegmentIds: tatCa,
        selectedSegmentId: neo,
        selectionAnchorId: neo,
        selectedOverlayId: null,
        selectedOverlayIds: [],
        overlaySelectionAnchorId: null,
        selectedMusicTrackId: null,
      };
    }),

  /**
   * SHIFT-CLICK CHỌN DẢI.
   *
   * Xếp theo `timelineStart` chứ KHÔNG theo thứ tự mảng `segments`: mảng là thứ tự cut-list, còn
   * người dựng nhìn dải theo vị trí trên timeline — hai thứ lệch nhau ngay lần đầu kéo đổi chỗ
   * một clip, và khi lệch thì dải chọn ra sẽ nhảy cóc qua clip không nằm giữa. Source bar và
   * section header đứng ngoài: hai thứ đó không bao giờ được gộp.
   */
  selectSegmentRangeTo: (id) =>
    set((state) => {
      const order = state.segments
        .filter((s) => !s.isSource && !s.isGroup)
        .slice()
        .sort((a, b) => a.timelineStart - b.timelineStart);
      const to = order.findIndex((s) => s.id === id);
      if (to < 0) return {};
      const anchorId = state.selectionAnchorId ?? state.selectedSegmentId;
      const from = anchorId ? order.findIndex((s) => s.id === anchorId) : -1;
      // Chưa có neo (Shift-click đầu tiên sau khi mở dự án) thì hoá thành một cú click thường.
      if (from < 0) {
        return {
          selectedSegmentId: id,
          selectedSegmentIds: [id],
          selectionAnchorId: id,
          selectedOverlayId: null,
          selectedOverlayIds: [],
          overlaySelectionAnchorId: null,
          selectedMusicTrackId: null,
        };
      }
      const [lo, hi] = from <= to ? [from, to] : [to, from];
      return {
        selectedSegmentIds: order.slice(lo, hi + 1).map((s) => s.id),
        selectedSegmentId: id,
        // GIỮ NGUYÊN neo: Shift-click tiếp theo phải nới/thu CÙNG một dải.
        selectionAnchorId: anchorId,
        selectedOverlayId: null,
        selectedOverlayIds: [],
        overlaySelectionAnchorId: null,
        selectedMusicTrackId: null,
      };
    }),

  mergeSelectedSegments: () => {
    const state = get();
    const ids = new Set(state.selectedSegmentIds);
    const members = timelineOrder(state.segments).filter(
      (s) => !s.isSource && !s.isGroup && ids.has(s.id),
    );
    if (members.length < 2) return false;
    const groupId = newId('gop');
    const memberIds = new Set(members.map((s) => s.id));
    const anchor = members[0].id;
    const remaining = state.segments.filter((s) => !memberIds.has(s.id) || s.id === anchor);
    const at = remaining.findIndex((s) => s.id === anchor);
    const cluster = members.map((s) => ({ ...s, mergeGroupId: groupId }));
    const reordered = [...remaining.slice(0, at), ...cluster, ...remaining.slice(at + 1)];
    const packed = clearSingletonMergeGroups(packTimelineByArrayOrder(reordered));
    set(recordHistory(state, relayout(state, packed), 'Merge clips'));
    return true;
  },

  mergeAllSegments: () => {
    const state = get();
    const editable = state.segments.filter((segment) => !segment.isGroup);
    if (editable.length < 2) return false;

    const waiting = editable.find((segment) => segment.isSource && isProvisionalSource(segment));
    if (waiting) {
      storeNotice(
        'warn',
        'MERGE ALL needs the real length of {name} - wait for the source to finish loading.',
        { name: waiting.tag },
      );
      return false;
    }

    const groupId = newId('gop');
    let clipNumber = nextHandCutNumber(state.segments);
    const selectedIds: string[] = [];
    const segments = state.segments.map((segment) => {
      if (segment.isGroup) return segment;
      selectedIds.push(segment.id);
      if (!segment.isSource) return { ...segment, mergeGroupId: groupId };
      const promoted = {
        ...segment,
        ...masterBecomesClip(handCutName(clipNumber), clipColorAt(clipNumber - 1)),
        mergeGroupId: groupId,
      };
      clipNumber += 1;
      return promoted;
    });

    set(
      recordHistory(
        state,
        {
          segments,
          selectedSegmentIds: selectedIds,
          selectedSegmentId: selectedIds.at(-1) ?? null,
          selectionAnchorId: selectedIds[0] ?? null,
          selectedOverlayId: null,
          selectedOverlayIds: [],
          overlaySelectionAnchorId: null,
          selectedMusicTrackId: null,
        },
        'Merge all sources',
      ),
    );
    return true;
  },

  unmergeGroup: (groupId) => {
    const state = get();
    set(
      recordHistory(
        state,
        {
          segments: state.segments.map((s) =>
            s.mergeGroupId === groupId ? { ...s, mergeGroupId: undefined } : s,
          ),
        },
        'Unmerge clips',
      ),
    );
  },
  /* Chọn overlay/nhạc phải xoá CẢ vùng chọn nhiều (selectedSegmentIds + anchor) như
     setSelectedSegmentId vẫn làm — chỉ xoá selectedSegmentId thì ⌘-click 3 clip rồi click chữ trên
     khung: 3 clip vẫn sáng viền, nút GỘP (đọc duy nhất selectedSegmentIds) vẫn ăn trong khi người
     dựng tưởng đang thao tác với overlay. Chọn `null` (bỏ chọn) thì không đụng. */
  setSelectedOverlayId: (id) =>
    set((state) => ({
      selectedOverlayId: id,
      selectedOverlayIds: id === null ? [] : [id],
      overlaySelectionAnchorId: id,
      selectedSegmentId: null,
      selectedMusicTrackId: null,
      /* Cú chọn NGAY SAU một cú thêm là hệ quả của cú thêm, không phải một cú chọn chủ
         động: nó tiêu dấu `overlayVuaThemId` và KHÔNG bật khung. Mọi cú chọn khác bật. */
      khungOverlayHien: id !== null && id !== state.overlayVuaThemId,
      overlayVuaThemId: null,
      ...(id ? { selectedSegmentIds: [], selectionAnchorId: null } : {}),
    })),
  toggleOverlayInSelection: (id) =>
    set((state) => {
      if (!state.overlays.some((o) => o.id === id)) return {};
      const current =
        state.selectedOverlayIds.length > 0
          ? state.selectedOverlayIds
          : state.selectedOverlayId
            ? [state.selectedOverlayId]
            : [];
      const has = current.includes(id);
      const ids = has ? current.filter((x) => x !== id) : [...current, id];
      const nextSelected = has ? (ids[ids.length - 1] ?? null) : id;
      return {
        selectedOverlayIds: ids,
        selectedOverlayId: nextSelected,
        overlaySelectionAnchorId: id,
        selectedSegmentId: null,
        selectedSegmentIds: [],
        selectionAnchorId: null,
        selectedMusicTrackId: null,
        khungOverlayHien: nextSelected !== null,
        overlayVuaThemId: null,
      };
    }),
  selectOverlayRangeTo: (id) =>
    set((state) => {
      const to = state.overlays.findIndex((o) => o.id === id);
      if (to < 0) return {};
      const anchorId = state.overlaySelectionAnchorId ?? state.selectedOverlayId;
      const from = anchorId ? state.overlays.findIndex((o) => o.id === anchorId) : -1;
      if (from < 0) {
        return {
          selectedOverlayId: id,
          selectedOverlayIds: [id],
          overlaySelectionAnchorId: id,
          selectedSegmentId: null,
          selectedSegmentIds: [],
          selectionAnchorId: null,
          selectedMusicTrackId: null,
          khungOverlayHien: true,
          overlayVuaThemId: null,
        };
      }
      const [lo, hi] = from <= to ? [from, to] : [to, from];
      return {
        selectedOverlayIds: state.overlays.slice(lo, hi + 1).map((o) => o.id),
        selectedOverlayId: id,
        overlaySelectionAnchorId: anchorId,
        selectedSegmentId: null,
        selectedSegmentIds: [],
        selectionAnchorId: null,
        selectedMusicTrackId: null,
        khungOverlayHien: true,
        overlayVuaThemId: null,
      };
    }),
  // Cùng phép chọn ở trên + tăng nonce để CutWorkspace bung sidebar — hai việc một action, vì
  // «double-click để SỬA» mà Inspector không hiện ra là cái cửa vừa mở vào một bức tường.
  requestOverlayInspect: (id) =>
    set((state) => ({
      selectedOverlayId: id,
      selectedOverlayIds: [id],
      overlaySelectionAnchorId: id,
      selectedSegmentId: null,
      selectedSegmentIds: [],
      selectionAnchorId: null,
      selectedMusicTrackId: null,
      overlayInspectNonce: state.overlayInspectNonce + 1,
      /* Cùng luật với `setSelectedOverlayId`: đường THÊM CHỮ gọi thẳng vào đây
         (`handleAddTextOverlay` → `requestOverlayInspect`), nên dấu «vừa thêm» phải được tiêu ở
         cả hai cửa — bỏ sót một cửa là chữ mới thêm lại mọc khung. Nháy đúp để SỬA thì dấu đã
         null từ lâu ⇒ khung hiện, đúng như tay người vừa gọi nó ra. */
      khungOverlayHien: id !== state.overlayVuaThemId,
      overlayVuaThemId: null,
    })),
  setSelectedMusicTrackId: (id) =>
    set({
      selectedMusicTrackId: id,
      selectedSegmentId: null,
      selectedOverlayId: null,
      selectedOverlayIds: [],
      overlaySelectionAnchorId: null,
      ...(id ? { selectedSegmentIds: [], selectionAnchorId: null } : {}),
    }),
  /**
   * CỬA DUY NHẤT ĐẶT ZOOM — và vì thế là chỗ duy nhất phải kín với số bẩn.
   *
   * `Math.max(2, Math.min(200, zoom))` KHÔNG kẹp `NaN`: cả hai hàm trả NaN khi có một toán hạng
   * NaN. Người gọi nào cũng có thể đưa NaN — thanh trượt zoom gọi `parseInt(e.target.value, 10)`,
   * mà `parseInt('')` là NaN — nên kẹp ở cửa này chứ không ở từng người gọi (`Timeline/zoom.ts` cũng
   * cảnh báo đúng câu này).
   *
   * VÌ SAO NÓ NẶNG HƠN MỘT VẾT XƯỚC: NaN vào rồi thì KHÔNG CÓ ĐƯỜNG RA trong cả phiên. Nút +/−,
   * con lăn và phím tắt đều tính từ giá trị hiện tại (`timelineZoom ± 6`), mà NaN ± 6 vẫn là NaN.
   * Trên màn hình: `pixelsPerSecond` thành NaN ⇒ mọi `left`/`width` của clip là `NaNpx` ⇒ trình
   * duyệt bỏ qua thuộc tính ⇒ cả timeline dồn về mép trái và không thao tác nào còn đúng chỗ.
   * Đúng hạng sự cố «app trắng màn» mà file này đã chống một lần ở `videoDuration`.
   *
   * Cách kẹp: hỏi `Number.isFinite` TRƯỚC rồi mới kẹp biên — số bẩn thì GIỮ NGUYÊN zoom đang có,
   * không nhảy về mặc định. Người dùng đang ở zoom 120 mà một cú tính hỏng không được ném họ về
   * 40; đứng yên là câu trả lời đúng cho một lệnh vô nghĩa. `Infinity`/`-Infinity` vẫn là số có
   * hướng nên vẫn được kẹp về 200/2.
   */
  setTimelineZoom: (zoom) =>
    set((state) => ({
      timelineZoom: Number.isNaN(zoom) ? state.timelineZoom : Math.max(2, Math.min(200, zoom)),
    })),

  /**
   * Drags a clip along the timeline. Source timecodes are never touched — dragging changes where a
   * clip is *shown*, not which footage it points at.
   *
   * CONTRACT: `newTimelineStart` is an ABSOLUTE timeline position in seconds, not a delta. The drag
   * handler computes `grabbedTimelineStart + (pointerX - grabX) / pixelsPerSecond` and passes that
   * value on every mousemove; passing the same position twice is a no-op. A delta compounds: a
   * handler sending the cumulative offset since mousedown, added to the LIVE position each time,
   * moves the clip 6 s for three mousemoves of 1 s, 2 s and 3 s. An absolute position cannot compound.
   *
   * Linked add-ins follow the clips they are ATTACHED to — see `relayout` and `soleOwners` — not
   * whatever happens to start near the dragged clip.
   */
  moveSegment: (id, newTimelineStart) => {
    const state = get();
    const seg = state.segments.find((s) => s.id === id);
    if (!seg) return;

    const groupMembers = seg.mergeGroupId
      ? state.segments.filter((candidate) => candidate.mergeGroupId === seg.mergeGroupId)
      : [seg];
    const earliest = Math.min(...groupMembers.map((member) => member.timelineStart));
    const wantedDelta = newTimelineStart - seg.timelineStart;
    const delta = Math.max(wantedDelta, -earliest);
    const target = seg.timelineStart + delta;
    if (target === seg.timelineStart) return;

    const groupIds = new Set(groupMembers.map((member) => member.id));
    const moved = state.segments.map((s) =>
      groupIds.has(s.id) ? { ...s, timelineStart: s.timelineStart + delta } : s,
    );
    // Packing before linkage, not after: Magnet moves the OTHER clips too, and their add-ins have to
    // travel the distance those clips actually ended up travelling rather than the dragged clip's.
    const packed = state.mainTrackMagnet ? packTimeline(moved) : moved;

    // One undo entry per drag, not one per mousemove — see `recordHistory`.
    set(recordHistory(state, relayout(state, packed), 'Move clip', `move:${id}`));
  },

  moveSegments: (ids, deltaSec) => {
    const state = get();
    if (!Number.isFinite(deltaSec) || ids.length === 0) return;
    // Thành viên + trọn nhóm gộp của từng thành viên: nhóm gộp là một khối, không kéo nửa khối.
    const nhomGop = new Set(
      state.segments
        .filter((s) => ids.includes(s.id) && s.mergeGroupId !== undefined)
        .map((s) => s.mergeGroupId as string),
    );
    const chon = new Set(
      state.segments
        .filter(
          (s) =>
            !s.isGroup &&
            (ids.includes(s.id) || (s.mergeGroupId !== undefined && nhomGop.has(s.mergeGroupId))),
        )
        .map((s) => s.id),
    );
    if (chon.size === 0) return;
    const somNhat = Math.min(
      ...state.segments.filter((s) => chon.has(s.id)).map((s) => s.timelineStart),
    );
    // Kẹp biên trái cho CẢ KHỐI: không thành viên nào rơi xuống dưới 0 — cùng luật `moveSegment`.
    const delta = Math.max(deltaSec, -somNhat);
    if (delta === 0) return;
    const moved = state.segments.map((s) =>
      chon.has(s.id) ? { ...s, timelineStart: s.timelineStart + delta } : s,
    );
    const packed = state.mainTrackMagnet ? packTimeline(moved) : moved;
    set(recordHistory(state, relayout(state, packed), 'Move clip'));
  },

  setSystemConfig: (config) =>
    set((state) => ({ systemConfig: { ...state.systemConfig, ...config } })),

  setIsBulkRenderOpen: (open) => set({ isBulkRenderOpen: open }),
  setIsCSVImportOpen: (open) => set({ isCSVImportOpen: open }),
  setIsControlCenterOpen: (open) => set({ isControlCenterOpen: open }),

  clearAll: () => {
    const state = get();
    // Release, not just null: five load/clear cycles in a shooting day would otherwise pin five
    // multi-gigabyte blobs for the life of the tab.
    releaseUrl(state.videoUrl);
    // Mọi nguồn trong danh sách cùng chung số phận — blob của nguồn không-preview không
    // nằm trong videoUrl, quên chúng là appended source 6 GB sống hết phiên trên bản web.
    // Nguồn đã gỡ (nghĩa địa) và nguồn chỉ còn sống trong ngăn xếp lịch sử (thêm rồi ⌘Z)
    // cùng được thu hồi ở đây — đây là điểm duy nhất lịch sử bị xoá sạch nên không ai còn cần chúng.
    const seen = new Set<string>();
    const everySource = [
      ...state.sources,
      ...removedSourceGraveyard,
      ...state.undoStack.flatMap((e) => e.sources),
      ...state.redoStack.flatMap((e) => e.sources),
    ];
    for (const entry of everySource) {
      const key = `${entry.id}|${entry.url ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      releaseUrl(entry.url);
      if (entry.ref.path.startsWith('web:')) releaseWebMedia(entry.ref.path);
    }
    // Nguồn đã bị thay bằng BẢN SẠCH xem trước thì file staging của nó
    // hết người trỏ tới đúng ở đây — báo qua cầu, bên watermarkSwap tự lọc phần là file của
    // sân staging rồi nhờ Rust xoá (Rust tự kiểm sân, xem `watermark_discard_staged`).
    purgeStagedPaths([...new Set(everySource.map((entry) => entry.ref.path))]);
    removedSourceGraveyard = [];
    // Dọn không gian làm việc thì dọn CẢ ô ảnh: cache ở RAM nên đây là xoá Map + huỷ worker,
    // không còn file nào trên đĩa để phải đi tìm.
    clearThumbs();
    // …và CẢ dải sóng âm, cùng lẽ ấy. Hai dòng đứng cạnh nhau là có chủ ý: mỗi
    // lần app mọc thêm một tài sản sinh ra, đây là chỗ nó phải được ghi tên.
    xoaSong();
    for (const overlay of state.overlays) releaseAddInMedia(overlay.contentUrl, overlay.sourcePath);
    for (const track of state.musicTracks) {
      if (!betNguonCuaDai(state, track)) releaseAddInMedia(track.audioUrl, track.sourcePath);
    }
    /* …và CẢ sân bản trích tiếng — dòng thứ ba của cùng danh sách mà
       `clearThumbs`/`xoaSong` mở ra: mỗi lần app mọc thêm một tài sản SINH RA, đây là chỗ nó phải
       được ghi tên. Đây là điểm duy nhất lịch sử bị xoá sạch, nên cũng là điểm duy nhất xoá file
       an toàn — xem `quenTachTieng`. */
    donHetTachTieng();
    // File giọng sạch (C10) nằm CÙNG sân tiếng vừa bị dọn ⇒ sổ phải quên chúng theo.
    quenHetLamSach();
    quenHetTachNguoi();

    transactionDepth = 0;
    transactionRedoStack = null;
    transactionLabelSet = false;
    resetCoalescing();

    set({
      videoUrl: null,
      videoName: '',
      videoDuration: 0,
      currentTime: 0,
      nhayGen: state.nhayGen + 1,
      isPlaying: false,
      // Buổi chiếu «xem như file ra» không được sống sót qua một cú dọn dự án: danh sách phát
      // trỏ vào các clip vừa bị xoá, và snapshot trỏ vào một nguồn không còn tồn tại.
      renderPreviewOrder: null,
      renderPreviewSnapshot: null,
      segments: [],
      overlays: [],
      musicTracks: [],
      // Dọn dự án trả HÀNG về ba hàng mặc định, không về mảng rỗng: một thước không có hàng nào
      // là một thước không thả được gì vào — và `clearAll` là đường mà «Dự án mới» đi qua.
      tracks: tracksMacDinh(),
      selectedSegmentId: null,
      selectedSegmentIds: [],
      selectionAnchorId: null,
      selectedOverlayId: null,
      selectedOverlayIds: [],
      overlaySelectionAnchorId: null,
      selectedMusicTrackId: null,
      // A gesture cannot outlive the clips it was moving.
      dragState: null,
      snapGuideSec: null,
      // Cùng lẽ: vạch «sẽ cắt ở đây» trỏ vào một clip vừa bị xoá là một lời hứa về hư không.
      bladeCutSec: null,
      sourceRef: null,
      probe: null,
      sources: [],
      previewSourceId: null,
      // DỰ ÁN TRỐNG mới được về 9:16 — đây là điểm duy nhất. Xem khối chú thích của `previewFraming`.
      previewFraming: DEFAULT_PREVIEW_FRAMING,
      // Dự án mới không thừa kế trường lạ của dự án vừa dọn (HM-KT-04): id mới không khớp gì,
      // nhưng túi cấp gốc/thiết lập thì khớp mọi tài liệu — phải bỏ ở đúng điểm dọn này.
      truongLaDuAn: undefined,
      keyframeDrift: {},
      issues: [],
      skippedRows: [],
      csvGroupCount: 0,
      csvFileName: '',
      csvImportedAt: null,
      cutConfirmed: false,
      cutCompletedAt: null,
      cutFingerprints: {},
      renderJobs: [],
      renderPhase: 'idle',
      // Undo after a clear would otherwise restore 34 clips into a project that has no video.
      undoStack: [],
      redoStack: [],
      // Bảng lịch sử về một dòng duy nhất, nói đúng cái vừa xảy ra. Cờ mở/đóng của bảng
      // KHÔNG đụng — nó là trạng thái giao diện, không phải của dự án.
      historyLabel: 'Clear project',
    });
  },
}));

/* ĐANG PHÁT THÌ THUMBNAIL NHƯỜNG DECODER. `isPlaying` được ghi từ
   nhiều đường (setIsPlaying, previewReconcile, chọn nguồn, xem trước render…) nên nối cờ sang
   service ở MỘT chỗ — subscribe của chính store — thay vì rải lời gọi theo từng đường ghi.
   Service không import store (vòng import làm sập app — xem đầu `thumbnailService.ts`). */
useStore.subscribe((sau, truoc) => {
  if (sau.isPlaying !== truoc.isPlaying) setDangPhat(sau.isPlaying);
});
