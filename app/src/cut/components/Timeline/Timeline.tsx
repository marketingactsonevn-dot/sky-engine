import { ExportAudioTracksButton } from './ExportAudioTracksButton';
/**
 * The edit timeline — ruler, overlay lane, clip lane, audio lane.
 *
 * Two coordinate systems meet in this file, and keeping them apart is what makes the studio's cut
 * list survive an edit:
 *
 *   • `startTime` / `endTime` are positions in the SOURCE file. FFmpeg cuts on them. Nothing here
 *     writes them — only an explicit trim (in `SegmentCard`) may.
 *   • `timelineStart` is where a clip is *drawn*. Dragging and Magnet move it, and it is never
 *     exported.
 *
 * So every clip below is laid out from `timelineStart` plus `displayDuration()`, never from
 * `startTime`. The playhead, the ruler and the scrub position are all timeline coordinates, which
 * is the same convention `splitSegmentAtCurrentTime` uses in the store.
 *
 * The three CapCut toggles in the header each mean exactly one thing, and each is implemented where
 * that thing actually lives:
 *
 *   • MAGNET  — the video track is one gapless sequence, so dragging changes ORDER and deleting a
 *               clip closes the gap. The behaviour is `packTimeline` in the store plus the reorder
 *               drag in `SegmentCard`; this file owns the button and the sentence explaining it.
 *   • SNAP    — while anything is dragged, its edges stick to the nearest reference edge (0, the
 *               playhead, any other item's start or end) and an amber guide line is drawn at what
 *               they stuck to. The lanes below do the sticking; `SnapGuide` draws the line. Without
 *               the line, snapping reads as the app moving things on its own.
 *   • LINKAGE — an add-in moves with the clip it belongs to. "Belongs to" is the explicit
 *               `segment.overlayIds` / `segment.musicIds` attachment, not proximity, and every lane
 *               item prints the clip that owns it so "why did that move" always has an answer on
 *               screen.
 *
 * Invariants this file keeps:
 *   • Ruler ticks are generated for the visible window only, so the array is bounded whatever the
 *     source reports — an unbounded one from a non-finite duration blanks the whole app with
 *     `RangeError: Invalid array length`.
 *   • The tick interval is chosen from the zoom level (a fixed 15 s tick on a 65-minute master is 260
 *     overlapping labels).
 *   • The playhead is the only thing that watches `currentTime`, and it moves with a transform, not a
 *     layout-triggering `left` — a whole-store subscription re-renders the tree up to 60 times a second.
 *   • Everything that asks "where does this end on screen" goes through `drawnEnd`: `segmentDuration`
 *     is 0.2 s until ffprobe answers, so virtualisation would cull a freshly loaded source bar.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AUDIO_CLIP_PX,
  AUDIO_ROW_PAD_PX,
  AUDIO_ROW_PX,
  OVERLAY_ROW_PAD_PX,
  OVERLAY_ROW_PX,
  caoLaneAudio,
  caoLaneOverlay,
  thaTheoHang,
  uiZoomOf,
  xepHangOverlay,
} from './laneMetrics';
import { coDongPhuDe, coGianOPhuDe, cueTuThuoc, keoOPhuDe, oPhuDeTrongTam, thuocTuCue } from '../../core/phuDeLane';
import type { OPhuDe } from '../../core/phuDeLane';
import type { CuePhuDe } from '../../services/phuDeService';
import {
  AlertTriangle,
  Captions,
  Maximize2,
  Music,
  Video,
  Plus,
  ZoomIn,
  ZoomOut,
  CheckSquare,
  Square,
  Scissors,
  Combine,
  Ungroup,
  Type,
  Trash2,
  Undo2,
  Redo2,
  Magnet,
  Target,
  Link2,
  Link2Off,
  Volume2,
  VolumeX,
  MousePointer2,
  Image as ImageIcon,
  Film,
  Lock,
  EyeOff,
  Sparkles,
  SlidersHorizontal,
  Eraser,
  Diamond,
  Drum,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { MusicTrack, OverlayItem, VideoSegment } from '../../types';
import { useStore } from '../../store/useStore';
import { storeNotice } from '../../store/noticeBridge';
import {
  MIN_SEGMENT_SEC,
  addInHostAt,
  exportableSegmentAt,
  timelineEnd,
} from '../../core/segmentQueries';
import { demClipThatDangChon, demOverlayDangChon, khoaVungChon } from '../../core/vungChon';
import { IS_MAC } from '../../../lib/platform';
import { LUAT_CO_MOI } from '../../core/coKhungHinh';
import { giayDungHinh, quaHetFileBroll, sanTiaTraiBroll, tranTiaPhaiBroll } from '../../core/doDaiBroll';
import { segmentsShareSource } from '../../store/sources';
/* Hai công cụ của bước CUSTOM bấm TỪ ĐÂY. Store tí hon, tách hẳn khỏi `useStore.ts` — lý do ở đầu
   `store/congCu.ts`. */
import { useCongCu } from '../../store/congCu';
import { newId } from '../../core/id';
import { pickMedia, releaseWebMedia } from '../../engine';
import { chuanHoa as chuanHoaMoc, coMoc } from '../../core/duongCong';
import { BangHang } from './BangHang';
import { hangMoChoMon, trackCua, trackKhoa } from '../../core/track';
import { doDoDaiAmThanh, doDoDaiVideo } from '../../services/doDaiAmThanh';
import { SegmentCard } from './SegmentCard';
import { DEFAULT_TEXT_FONT_SIZE } from '../overlayStage';
import {
  collectSnapEdges,
  drawnEnd,
  guideIfLanded,
  snapEdge,
  snapItem,
  SNAP_THRESHOLD_PX,
} from './snapping';
import { GIAY_CHUYEN_CANH_MAC_DINH, KIEU_CHUYEN_CANH_MAC_DINH, moiNoiCuaNhom } from './moiNoi';
import type { MoiNoi } from './moiNoi';
import { bangNhomGop } from '../../core/nhomGop';
import { mocNhipTrenThuoc } from '../../core/mocNhip';
import { BLADE_CURSOR } from './bladeCursor';
import { MocGoiYCat } from './MocGoiYCat';
import { NutGoiYCat } from './NutGoiYCat';
import { HopGiongDoc, MucGiongDoc } from './GiongDocAi';
import { FADE_GIONG_DOC_SEC } from '../../core/giongDoc';
import type { MediaRef } from '../../engine/types';
import { chuanHoaKhung, clipTrongKhung } from './khungChon';
import {
  BUOC_ZOOM_NUT,
  chonBuocThuoc,
  daiThanhZoom,
  neoKhiPhongTo,
  nhanThuoc,
  quyetDinhTuVuaKhung,
  zoomToFitSpan,
  zoomToPixelsPerSecond,
} from './zoom';
import type { BuocThuoc } from './zoom';
import { dragLimitSecOf, tranDauAddInSec } from './dragLimit';
// Đuôi xa nhất của lane Overlay/Audio — MỘT hàm dùng chung với store và phím tắt.
import { mocAddInXaNhat } from '../../core/addInCoverage';
import { hienHuyHieuLink, linkStateOf } from './linkage';
import { laTiengTachRa, xepHangAmThanh } from '../../core/tiengTach';
/* Sổ lượt trích tiếng — huy hiệu «đang tách tiếng…» trên dải, và nút huỷ. */
import { huyTachTieng, thuLaiTachTieng, useTachTieng } from '../../store/tachTieng';
import { useLamSachGiong } from '../../store/lamSachGiong';
import { duongGiongSach, urlGiongSach } from '../../core/giongSach';
import { DauGiongSach, dongGiongSach, MucMenuGiongSach } from './GiongSachKhoi';
import { cn } from '../ui/cn';
import type { LinkState } from './linkage';
import { formatSecondsToTimecode } from '../../services/csvService';
import { Button, Chip, Divider, IconButton, SegmentedControl, Select, Switch, Toolbar, Slider } from '../ui';
import { getLang, translate, useT } from '../../../lib/i18n';
import { latCot, soCotSong } from '../../core/song';
import { giayClipTaiGiayNguon, giayNguonTaiGiayClip, nhanTocDo, rateCuaClip } from '../../core/tocDo';
import { SongVe } from './SongVe';
/* Phép chia hai vùng của khối audio và nửa HÌNH của nó. Lý lẽ đầy đủ ở đầu `songKhoi.ts` và
   `KhoiAudio.tsx` — ở đây chỉ nối dây. */
import { chiaKhoiAudio, FADE_KHOP_EPS, nhanFade, thangFade } from './songKhoi';
import { HangDauAudio, NhanDoDaiAudio, TayNamFade } from './KhoiAudio';
/* Đường âm lượng + mốc trên băng sóng (HM-FC-28) — hình ở `DuongAmLuong.tsx`, toán ở `core/duongAmLuong.ts`. */
import { DuongAmLuong } from './DuongAmLuong';
import {
  amLuongCuaViTri,
  amLuongTai,
  chuAmLuong,
  coDuongAmLuong,
  mocAmLuong,
  viTriCuaAmLuong,
  viTriTuY,
  yTrenBang,
} from '../../core/duongAmLuong';
import { formatShortcutChord } from '../../shortcuts/shortcutBindings';
import { ContextMenu, ContextMenuItem } from '../../../components/ui/ContextMenu';
import { useSongEnvelope } from '../../services/songService';
import { lyDoKhongSong, coNativeWaveform, TRAN_GIAY, type LyDoKhongSong } from '../../services/giaiMaAmThanh';
import { countExportUnits } from '../../services/mediaExportService';

// ─────────────────────────────────────────────────────────────────────────────
// Scale
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Hard ceiling on the width of the scrolling element.
 *
 * Browsers give up somewhere around 17M CSS pixels (Firefox) and silently mis-render past it. At
 * max zoom a 65-minute source would ask for 14M px and a 90-minute one for 19M, so the scale is
 * capped instead of the zoom slider — the operator still gets ~500 px/s, i.e. ~16 px per frame.
 */
const MAX_TIMELINE_WIDTH_PX = 2_000_000;

/* Bậc thang bước thước sống ở `zoom.ts` (`chonBuocThuoc`, khối «THƯỚC THÍCH NGHI»); ở đây chỉ còn TRẦN
   SỐ NODE, vì đó là chuyện của phép ảo hoá chứ không của bậc thang. */

/** Extra pixels rendered either side of the viewport so scrolling does not show bare gaps. */
const OVERSCAN_PX = 800;

/**
 * Ô làm tròn cửa sổ nhìn của DẢI SÓNG ÂM. 512 px = 64 thanh — xem `songViewLeftPx`.
 * Không phải khoảng cách bố cục nên nó không nằm trên lưới 4 px của `check:tokens`; nó là một bước
 * lượng tử của phép cuộn, và 512 là bội của bước thanh 8 px, tức mép ô luôn trùng mép thanh.
 */
const SONG_TILE_PX = 512;

/**
 * BỘ NHỚ CỦA LUẬT «TỰ VỪA KHUNG» — Ở TẦNG MÔ-ĐUN, KHÔNG PHẢI `useRef`.
 *
 * `<Timeline>` UNMOUNT mỗi lần rời workspace Fast Cut (App.tsx đổi nhánh workspace), nên một `useRef`
 * reset về mặc định: nạp 2 video → tự vừa khung (zoom 104) → người dựng phóng lên 160 → sang Retouch →
 * quay lại → zoom bị kéo về 104, tức cãi tay người dùng. Ở tầng mô-đun bộ nhớ sống bằng tuổi PHIÊN LÀM
 * VIỆC, đúng phạm vi của luật («cho tới khi người dùng tự đổi zoom»).
 *
 * Nó KHÔNG rò sang lô sau: `quyetDinhTuVuaKhung` tự nạp lại quyền khi dự án rỗng trở lại (đóng hết
 * nguồn / mở phiên mới), và một lần khởi động app mới thì mô-đun nạp lại từ đầu — lúc ấy `timelineZoom`
 * nhớ-theo-máy là con số của một lô video KHÁC, nên vừa khung lại là đúng. Đây không phải một `export`
 * (luật §I-bis-2 chỉ cấm export thêm giá trị runtime).
 */
const boNhoVuaKhung: {
  zoomTaVuaGhi: number | null;
  conDuocTuVua: boolean;
  /** Dấu vân tay của lô tư liệu đã được vừa khung — xem `TinhHinhVuaKhung.dauVetTuLieu`. */
  dauVetDaVua: string | null;
} = {
  zoomTaVuaGhi: null,
  conDuocTuVua: true,
  dauVetDaVua: null,
};

/** Belt and braces: even a broken scale can never produce more DOM nodes than this. */
const MAX_TICKS = 600;

/** How close to the edge the playhead may get before the view follows it. */
const FOLLOW_MARGIN_PX = 64;

/**
 * A split has to leave a real clip on both sides — cùng sàn `MIN_SEGMENT_SEC` mà store dùng để từ chối
 * một nhát cắt sinh clip rỗng. Tên cục bộ nói thêm một điều (đây là KHE của một nhát SPLIT, đo trên
 * timeline), còn con số lấy từ đúng một nguồn: chép số là mở cửa cho lưỡi dao cắt ra clip mà store sẽ
 * từ chối.
 */
const MIN_SPLIT_GAP_SEC = MIN_SEGMENT_SEC;

// ─────────────────────────────────────────────────────────────────────────────
// Dragging
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Starts a horizontal drag, with the pointer captured by the element being dragged.
 *
 * Capture is the point. `mousemove`/`mouseup` on `window` never end a fast drag that leaves the browser
 * window (or an OS-level gesture cancel, or a `mouseup` dropped over an iframe), and the clip stays
 * glued to the cursor. A captured pointer keeps delivering to this element wherever it goes and always
 * finishes with `pointerup` or `pointercancel`.
 *
 * `onMove` gets the offset from the grab point in pixels, so callers compute an ABSOLUTE position from
 * the value captured at grab time. Never feed a store setter an incremental delta: each mousemove would
 * re-apply the whole accumulated shift (a 100 px drag throws a clip 1,800 seconds down the timeline).
 *
 * Escape abandons the gesture, the way it does in every editor. It works because of the
 * absolute-position contract above: replaying offset 0 puts the item back exactly where it was picked
 * up, so there is no separate "restore" path to keep in step.
 */
function beginPointerDrag(
  event: React.PointerEvent<HTMLElement>,
  /* Tham số THỨ HAI là quãng DỌC (kéo–thả đổi thứ tự chồng). Nó ĐỨNG SAU nên callback khai một tham số
     vẫn hợp lệ — JS bỏ qua đối số thừa, TS coi `(x: number) => void` là gán được cho
     `(x: number, y: number) => void`. */
  onMove: (offsetPx: number, offsetYPx: number) => void,
  onEnd?: (cancelled: boolean) => void,
): void {
  event.stopPropagation();
  // Cancelling pointerdown also suppresses the compatibility mouse events, which is what stops the
  // scrub handler on the scroll pane from moving the playhead at the same time.
  event.preventDefault();

  const element = event.currentTarget;
  const { pointerId } = event;
  const startX = event.clientX;
  const startY = event.clientY;
  // Delta client-space phải chia cho zoom trước khi ai đó nhân với pixelsPerSecond layout-space.
  const zoom = uiZoomOf(element as HTMLElement);

  element.setPointerCapture(pointerId);

  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    // Quãng dọc chia cùng một hệ số zoom với quãng ngang: `zoom` của <html> nở cả hai chiều, mà
    // bên nhận sẽ đem chia cho chiều cao HÀNG tính bằng pixel layout.
    onMove((e.clientX - startX) / zoom, (e.clientY - startY) / zoom);
  };

  const detach = (cancelled: boolean) => {
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', onPointerEnd);
    element.removeEventListener('pointercancel', onPointerEnd);
    window.removeEventListener('keydown', onKeyDown);
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    onEnd?.(cancelled);
  };

  function onPointerEnd(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    detach(false);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    onMove(0, 0);
    detach(true);
  }

  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', onPointerEnd);
  element.addEventListener('pointercancel', onPointerEnd);
  window.addEventListener('keydown', onKeyDown);
}

/** Hand tremor between press and release is not a drag. */
const DRAG_THRESHOLD_PX = 3;

/**
 * A drag that writes exactly one undo entry, and only once it has really moved.
 *
 * `beginHistoryTransaction` snapshots the moment it is called, so opening one on pointerdown would add
 * an undo entry for every click that merely selects a lane item. And the threshold keeps the wobble
 * between pressing and releasing a button inside a clip from registering as a move — with Magnet on, a
 * 2 px wobble would re-pack the whole timeline.
 *
 * The snap guide belongs to the gesture, so it is cleared here rather than by each caller.
 *
 * Escape CANCELS the transaction rather than closing it: closing keeps the snapshot already pushed on
 * the stack, so an abandoned drag would light up UNDO with a step that changes nothing and clear the
 * redo stack for an edit the operator explicitly took back.
 */
function beginHistoryDrag(
  event: React.PointerEvent<HTMLElement>,
  history: { begin: () => void; end: () => void; cancel: () => void },
  onMove: (offsetPx: number, offsetYPx: number) => void,
  /** Chạy khi nhả/huỷ, kể cả cú chưa vượt ngưỡng — để ô số sống của trim tắt đúng lúc. */
  onEnd?: () => void,
): void {
  let opened = false;

  beginPointerDrag(
    event,
    (offsetPx, offsetYPx) => {
      if (!opened) {
        /* NGƯỠNG ĐO THEO QUÃNG THẬT, không theo mỗi trục ngang: một cú kéo overlay THẲNG ĐỨNG sang hàng khác
           có `offsetPx` bằng 0 suốt cả cử chỉ, nên so trục ngang thì nó không bao giờ vượt ngưỡng (kéo–thả đổi
           thứ tự chồng chết lặng). `hypot` giữ nguyên ý nghĩa «run tay giữa nhấn và nhả không phải một cú kéo»
           cho mọi cử chỉ ngang. */
        if (Math.hypot(offsetPx, offsetYPx) < DRAG_THRESHOLD_PX) return;
        opened = true;
        history.begin();
      }
      onMove(offsetPx, offsetYPx);
    },
    (cancelled) => {
      useStore.getState().setSnapGuide(null);
      onEnd?.();
      if (!opened) return;
      if (cancelled) history.cancel();
      else history.end();
    },
  );
}

/**
 * Ô SỐ SỐNG KHI TRIM — cùng câu chữ với readout của `SegmentCard`, để một cử chỉ (kéo mép) cho ba lane
 * cùng một trải nghiệm. Ghi bằng `textContent` qua ref, không qua state: theo con trỏ 60 lần/giây mà
 * không vẽ lại thẻ. Vẽ NGOÀI thẻ (thẻ overlay/nhạc `overflow-hidden`) ở toạ độ lane, bên dưới (overlay)
 * hoặc bên trên (nhạc) — cả hai đều tràn vào lane Video, đúng chỗ readout của clip tràn ngược lên.
 */
function chuReadoutTrim(
  t: (key: string, vars?: Record<string, string | number>) => string,
  startSec: number,
  durationSec: number,
  initialDurationSec: number,
): string {
  const deltaSec = durationSec - initialDurationSec;
  return t('in {inTc}   out {outTc}   {duration}   {delta}', {
    inTc: formatSecondsToTimecode(startSec),
    outTc: formatSecondsToTimecode(startSec + durationSec),
    duration: `${durationSec.toFixed(2)}s`,
    delta: `${deltaSec >= 0 ? '+' : '-'}${Math.abs(deltaSec).toFixed(2)}s`,
  });
}
const LOP_READOUT_TRIM =
  'pointer-events-none absolute z-50 whitespace-nowrap rounded-control border border-hairline bg-surface px-2 py-1 text-mono text-ink shadow-raised';

/** Keeps a dragged item inside the ruler, so it can never be parked where nobody can reach it. */
function clampStart(value: number, maxStartSec: number): number {
  return Math.max(0, Math.min(maxStartSec, value));
}

// ─────────────────────────────────────────────────────────────────────────────
// Playhead and snap guide
// ─────────────────────────────────────────────────────────────────────────────

interface PlayheadProps {
  pixelsPerSecond: number;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  /** False while the operator is scrubbing — see the runaway note on the effect below. */
  follow: boolean;
}

/**
 * The playhead is its own component for one reason: it is the only part of the timeline that has to
 * know `currentTime`, which changes 4–60 times a second during playback. Isolating the subscription
 * here keeps the ruler, the clip cards and the other lanes out of that render loop.
 *
 * It also scrolls the view to follow itself, so the line never leaves the viewport during playback and
 * clicking a clip in the sidebar moves a playhead you can see.
 */
const Playhead = React.memo(function Playhead({
  pixelsPerSecond,
  scrollRef,
  follow,
}: PlayheadProps) {
  const currentTime = useStore((s) => s.currentTime);
  const isPlaying = useStore((s) => s.isPlaying);
  const x = currentTime * pixelsPerSecond;

  /**
   * ĐÃ HÍT VÀO REC — thanh đậm lên trong lúc nhát cắt sắp rơi ĐÚNG trên playhead.
   *
   * `=== currentTime` chứ không phải «gần bằng»: `bladeCutSec` là kết quả của `bladeCutSnap`, mà nam châm
   * khi hít thì GÁN nguyên con số của mốc (`snapEdge` trả `hit.target`), nên trùng là trùng tuyệt đối. Một
   * dung sai ở đây sẽ báo «đã hít» cả khi vừa trượt qua một pixel.
   *
   * Đăng ký thêm MỘT khoá nữa vào component đã tách riêng vì `currentTime`: `bladeCutSec` chỉ đổi khi
   * đang cầm dao và con trỏ đang trên một clip, và nó chỉ vẽ lại đúng cái div hai pixel này — không kéo
   * theo hàng thước, các thẻ clip hay các lane khác.
   */
  const bladeCutSec = useStore((s) => s.bladeCutSec);
  const dinhVaoREC = bladeCutSec !== null && bladeCutSec === currentTime;

  useEffect(() => {
    // Never follow during a scrub. The pointer stays still while the view moves under it, so the
    // next mousemove reads a later time from the same screen position and the playhead accelerates
    // away to the end of the timeline on its own.
    if (!follow) return;

    const el = scrollRef.current;
    if (!el || el.clientWidth === 0) return;

    const leftEdge = el.scrollLeft + FOLLOW_MARGIN_PX;
    const rightEdge = el.scrollLeft + el.clientWidth - FOLLOW_MARGIN_PX;
    if (x >= leftEdge && x <= rightEdge) return;

    // Park it a third of the way in rather than centred: during playback that leaves two thirds of
    // the view ahead of the playhead, so the next clips are visible before they are reached.
    el.scrollTo({
      left: Math.max(0, x - el.clientWidth / 3),
      behavior: isPlaying ? 'auto' : 'smooth',
    });
  }, [x, isPlaying, follow, scrollRef]);

  return (
    <div
      data-cut-playhead
      style={{ transform: `translateX(${x}px)`, willChange: 'transform' }}
      /*
       * z-[45] — thanh REC không được bị thẻ clip CHE. Thẻ clip mang `hover:z-40`, đặc, và KHÔNG tổ tiên nào
       * giữa nó với cha chung tạo ngữ cảnh xếp chồng — nên z-40 của thẻ đấu THẲNG với z của thanh này (jsdom
       * không xếp chồng nên phép này chỉ đỏ được ở Chrome thật, §I-bis 16). Thấp hơn 40 thì rê chuột lên clip
       * là thẻ leo lên che gần nửa thanh REC — đúng đoạn cắt ngang clip SẮP CẮT, mà ở chế độ dao con trỏ LUÔN
       * đứng trên clip.
       *
       * 45 chứ không phải một nấc của thang 0/10/…/60: nó phải nằm HẲN giữa hai con số của chính thẻ clip —
       * trên 40 (cú nhấc khi rê chuột, để thẻ nổi trên HÀNG XÓM) và dưới 50 (`isDragging`, thẻ đang được nhấc
       * khỏi lane). Thẻ đang KÉO vẫn che thanh REC, và đúng như vậy: lúc ấy nó là vật đang bay trên mặt bàn.
       *
       * KHÔNG hạ `hover:z-40` của thẻ để né: nó nổi lên trên hàng xóm là việc có thật, và popover bên trong nó
       * dựa vào đấy.
       */
      className={`pointer-events-none absolute left-0 top-0 bottom-0 z-[45] bg-brand ${
        // ĐÃ HÍT: 2px → 4px + quầng sáng. Rẻ nhất trong mọi tín hiệu (không thêm một node nào)
        // và đọc được ngay ở đuôi mắt, trong lúc mắt đang nhìn chỗ sắp bấm chứ không nhìn REC.
        dinhVaoREC ? 'w-1 ring-2 ring-brand/30' : 'w-0.5'
      }`}
    >
      {/* KHÔNG CÓ HUY HIỆU «● REC» THƯỜNG TRỰC: luật là chỉ hiện khi đang ghi hình, mà Fast Cut KHÔNG ghi
          hình — không có `isRecording` nào trong store — nên không dựng một cờ giả để có chỗ treo huy hiệu
          (luật N-quater-4: tra được thì chặn, không tra được thì ghi sổ, đừng bịa). Vạch giữ mọi thứ
          `check:cut:daorec` đo: `bg-brand`, `z-[45]` nằm hẳn giữa 40 và 50, `w-1 + ring` khi dao hít vào.
          Con số thời gian sống ở `BongTimecode`, hiện khi RÊ hoặc khi con trỏ trên hàng thước. */}
    </div>
  );
});

/**
 * BONG BÓNG TIMECODE CỦA ĐẦU ĐỌC — chỉ hiện khi kéo đầu đọc hoặc khi con trỏ trên hàng thước.
 *
 * VÌ SAO NÓ LÀ MỘT COMPONENT RIÊNG, ĐỨNG CẠNH `Playhead` CHỨ KHÔNG NẰM TRONG NÓ. Cửa «hover» phải KHÔNG
 * tốn một lượt render nào: đặt một `onMouseEnter` lên hàng thước là `Timeline` (cha của mọi thẻ clip) vẽ
 * lại mỗi lần con trỏ đi qua thước. Cách duy nhất không tốn gì là biến thể `peer-hover` của CSS — mà
 * `peer` chỉ với tới ANH EM ĐỨNG SAU (`~`), không với tới con cháu. Nên bong bóng phải là anh em của hàng
 * thước, không phải con của vạch.
 *
 * Nó tự đăng ký `currentTime` đúng như `Playhead` và vì đúng một lý do: một node duy nhất vẽ lại theo
 * nhịp phát, không kéo theo hàng thước hay lane nào. Xếp SAU `Playhead` trong DOM và cùng `z-[45]` — hoà
 * thì cái đứng sau thắng, nên bong bóng nổi trên vạch mà không phải mở thêm một nấc z mới.
 */
const BongTimecode = React.memo(function BongTimecode({
  pixelsPerSecond,
  dangKeo,
}: {
  pixelsPerSecond: number;
  /** Đang rê đầu đọc/scrub — lúc ấy bong bóng hiện bất kể con trỏ ở đâu. */
  dangKeo: boolean;
}) {
  const currentTime = useStore((s) => s.currentTime);
  return (
    <div
      data-cut-playhead-bong
      style={{ transform: `translateX(${currentTime * pixelsPerSecond}px)`, willChange: 'transform' }}
      className={`pointer-events-none absolute left-0 top-1 z-[45] ${
        dangKeo ? 'flex' : 'hidden peer-hover/thuoc:flex'
      }`}
    >
      {/* `-translate-x-1/2` canh tâm bong bóng vào tâm vạch ở MỌI bề rộng chữ — con số biến thiên, nên canh
          bằng số đo chép tay không dùng được. `text-mono-sm` + `tabular-nums` của token: chữ số đổi mà bong
          bóng không co giãn. */}
      <div className="flex h-control-micro -translate-x-1/2 items-center rounded-control bg-brand px-1.5 text-mono-sm text-on-brand shadow-flat">
        {formatSecondsToTimecode(currentTime, true)}
      </div>
    </div>
  );
});

/**
 * CapCut's snap guide: a line across every lane at whatever the dragged edge just stuck to.
 *
 * This is not decoration: snapping without it is a timeline that moves things a few pixels on its own
 * for no visible reason. The line names the reason — it is drawn on the playhead, on 0, or on the
 * neighbour's edge that the item lined up with — and it disappears the instant nothing is snapped.
 *
 * Amber rather than the brand blue, because the blue line is already the playhead and two blue lines a
 * few pixels apart is worse than no line at all. The dark amber ink rather than the pale amber border
 * token: at 1px, #FEDF89 on a #F2F4F7 lane is invisible. It subscribes to `snapGuideSec` on its own for
 * the same reason `Playhead` subscribes to `currentTime` on its own — the value is written from inside a
 * pointermove handler.
 */
const SnapGuide = React.memo(function SnapGuide({
  pixelsPerSecond,
}: {
  pixelsPerSecond: number;
}) {
  const snapGuideSec = useStore((s) => s.snapGuideSec);
  if (snapGuideSec === null || !Number.isFinite(snapGuideSec)) return null;

  return (
    <div
      data-cut-snapguide
      style={{ transform: `translateX(${snapGuideSec * pixelsPerSecond}px)` }}
      /* z-[46]: PHẢI trên thanh REC (45), không thể hoà. Vạch vàng nằm đúng trên vạch xanh chính là tín hiệu
         «cắt trúng REC» — chui xuống dưới là tín hiệu ấy biến mất đúng lúc nó có nghĩa nhất. Hai vạch cùng
         phải trèo qua `hover:z-40` của thẻ, nên thứ hạng nói bằng số chứ không nhờ thứ tự DOM. */
      className="pointer-events-none absolute left-0 top-0 bottom-0 z-[46] w-px bg-warn-ink"
    />
  );
});

/**
 * ĐƯỜNG XEM TRƯỚC NHÁT CẮT — «bấm bây giờ thì đứt ở đây».
 *
 * Không có nó thì nhát cắt của lưỡi dao là một cú bấm MÙ (nam châm chạy mà không vẽ gì), và bấm nhầm là
 * một nhát cắt sai chỗ, phải Ctrl+Z rồi ngắm lại. Thà rõ ràng hơi thừa.
 *
 * NÓ KHÔNG PHẢI VẠCH VÀNG. Vạch vàng (`SnapGuide`) trả lời «đã hít vào một mốc»; vạch này trả lời «lưỡi
 * dao đang ở đâu». Lúc chưa hít thì chỉ có vạch này; khi đã hít thì cả ba — xem trước, REC, vạch vàng —
 * chồng lên nhau đúng một chỗ, và sự chồng khít ấy chính là câu «trúng rồi».
 *
 * z-[44]: trên cú nhấc `hover:z-40` của thẻ (không thì nó nằm dưới đúng cái clip nó đang ngắm), dưới
 * thanh REC (45) — hai vạch trùng nhau thì cái phải thấy là REC. Đứt quãng (`border-dashed`) để phân biệt
 * ngay với hai vạch liền kia: nó nói về một việc CHƯA xảy ra.
 *
 * Tự đăng ký `bladeCutSec` chứ không nhận qua props, cùng lẽ với `SnapGuide` và `Playhead`: giá trị được
 * ghi từ trong một `pointermove`, và cả `Timeline` vẽ lại theo nhịp con chuột là thứ không ai trả nổi.
 */
const BladeCutPreview = React.memo(function BladeCutPreview({
  pixelsPerSecond,
}: {
  pixelsPerSecond: number;
}) {
  const bladeCutSec = useStore((s) => s.bladeCutSec);
  if (bladeCutSec === null || !Number.isFinite(bladeCutSec)) return null;

  return (
    <div
      data-cut-blade-preview
      style={{ transform: `translateX(${bladeCutSec * pixelsPerSecond}px)` }}
      className="pointer-events-none absolute left-0 top-0 bottom-0 z-[44] w-0 border-l border-dashed border-ink-soft"
    />
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Linkage badge, shared by both add-in lanes
// ─────────────────────────────────────────────────────────────────────────────

interface LinkBadgeProps {
  state: LinkState;
  /** The clip this item is attached to, already formatted, or null when it is attached to none. */
  ownerLabel: string | null;
  /** The clip this item is sitting over now, if there is one to attach it to. */
  attachLabel: string | null;
  /**
   * Drop the words and keep the icon.
   *
   * A 4-second caption at the default zoom is 2.7 px wide, floored to 28. A warning about work being
   * silently lost is the last thing that may disappear — ORPHAN_NOTICE tells the operator to "click
   * NO_CLIP on it", so that control must exist at every width — so on a narrow item it shrinks instead.
   */
  compact: boolean;
  onAttach: () => void;
  /**
   * Món nằm trên hàng KHOÁ (B-T2, 25/09): huy hiệu TẮT và tooltip nói VÌ SAO. Không có trường này thì một huy hiệu mồ
   * côi tắt vẫn dặn «kéo nó lên một clip trước» — một việc hàng khoá không cho làm.
   */
  lyDoKhoa?: string | null;
}

/**
 * Says, on the item itself, which clip owns it — and whether that ownership is still true.
 *
 * With nothing on screen saying what an item is linked to, an add-in moving with its clip looks like a
 * glitch. An unattached item is worse than confusing: the exporter builds its add-in list from
 * `segment.overlayIds` / `segment.musicIds`, so an item attached to nothing is never burned in.
 *
 * `moved`: the exporter burns by OVERLAP, not by ownership, so an add-in dragged off its owner is still
 * burned into every clip it covers — what it has lost is only the follow-the-clip linkage. The badge
 * stays amber as a linkage warning with a one-click relink, but it must not claim the work is missing
 * from the files: that claim is true only of `orphan`, which really is exported nowhere.
 */
function LinkBadge({
  state,
  ownerLabel,
  attachLabel,
  compact,
  onAttach,
  lyDoKhoa = null,
}: LinkBadgeProps) {
  const t = useT();
  /* Không có nhánh `owned`: quyền sở hữu không phải một quan hệ người dùng phải nhìn thấy — xem
     `hienHuyHieuLink` trong `./linkage.ts`. Người gọi đã lọc trạng thái này trước khi dựng badge; câu lệnh
     dưới đây là cầu chì cho mọi người gọi tương lai. */
  if (state === 'owned') return null;

  const moved = state === 'moved';

  return (
    <button
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onAttach();
      }}
      disabled={!attachLabel || !!lyDoKhoa}
      data-link-badge=""
      // The button is the hit target and the focus ring; the Chip inside is the paint, so the badge
      // is the same object in both states rather than two look-alikes drawn twice.
      className={`group inline-flex shrink-0 rounded-control ${
        attachLabel && !lyDoKhoa ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
      }`}
      /* MOVED: export nung theo GIAO NHAU nên add-in kéo khỏi chủ cũ VẪN được nung vào những clip nó đang đè
         — thứ nó mất là tính kéo-theo (linkage); tooltip không được nói «không vào file nào». Muốn TẮT một
         add-in thì xoá nó hoặc kéo ra khe trống ngoài mọi clip. NO_CLIP (mồ côi): không gắn ai là không vào
         file nào. */
      title={
        lyDoKhoa
          ? lyDoKhoa
          : moved
            ? attachLabel
              ? t('Moved off clip {owner}. It is still burned into every exported clip it overlaps; click to hand its linkage to {clip}.', { owner: ownerLabel ?? '', clip: attachLabel })
              : t('Moved off clip {owner}, so it no longer follows any clip when the timeline moves. It is still burned into every exported clip it overlaps.', { owner: ownerLabel ?? '' })
            : attachLabel
              ? t('Not attached to any clip yet, so it will not be exported. Click to attach it to {clip}.', { clip: attachLabel })
              : t('Not attached to any clip, so it will not be exported. Drag it over a clip on the video track first.')
      }
      aria-label={moved ? t('Re-attach this item to the clip under it') : t('Attach this item to a clip')}
    >
      <Chip
        size="micro"
        tone="amber"
        icon={<Link2Off />}
        className={attachLabel && !lyDoKhoa ? 'group-hover:bg-warn-line' : undefined}
      >
        {!compact && (moved ? t('Moved') : t('No clip'))}
      </Chip>
    </button>
  );
}

/**
 * A 20px icon button, which is the one control size the primitives do not offer.
 *
 * `<IconButton>` stops at 28px, and 28 is right everywhere else in this file — but not on a lane
 * item, where the delete button shares a row with the 20px micro LinkBadge and, on the audio clip,
 * has to fit one of two 24px bands inside a 56px block. So the primitive is kept (it owns the
 * required aria-label, the disabled styling and the focus ring) and only its height, width, radius
 * and glyph are moved down onto the micro row of the control table. Written once because a row of
 * controls sharing a height is the whole point, and three hand-typed copies would not stay equal.
 */
const MICRO_ICON_BUTTON = 'h-control-micro w-control-micro rounded-chip [&>svg]:size-3';

// ─────────────────────────────────────────────────────────────────────────────
// Overlay lane item
// ─────────────────────────────────────────────────────────────────────────────

/** Below this an overlay is not worth a frame of anyone's attention. */
const MIN_OVERLAY_SEC = 0.5;
/** Narrower than this and the label and buttons would spill over the neighbouring item. */
const OVERLAY_FULL_PX = 130;

interface OverlayClipProps {
  overlay: OverlayItem;
  pixelsPerSecond: number;
  isSelected: boolean;
  /**
   * Hàng dọc trong lane (0-based) — gán bởi `overlayRows`, MỘT HÀNG MỘT LỚP: hàng 0 là lớp trên cùng
   * khung hình. Luật và lý lẽ ở `xepHangOverlay` (laneMetrics.ts).
   */
  row: number;
  /** Tổng số lớp overlay — mẫu số để đổi hàng thả về chỉ số mảng (`thaTheoHang`). */
  soLop: number;
  /** Bao nhiêu HÀNG lane đang vẽ (kể cả hàng RỖNG) — mẫu số của phép kẹp khi kéo dọc. */
  soHangLane: number;
  maxStartSec: number;
  linkageOn: boolean;
  linkState: LinkState;
  ownerLabel: string | null;
  attachToLabel: string | null;
  onAttach: () => void;
  /**
   * Lớp nằm trên hàng lớp phủ KHOÁ (B-T2, 25/09) — cùng luật `MusicClip.khoa` (R05): store đã chặn mọi cửa sửa; ở
   * đây giao diện KHÔNG MỞ cử chỉ nào (kéo ngang, kéo dọc đổi hàng, tỉa), không vẽ tay nắm, không nút Xoá, huy hiệu
   * gắn clip tắt, ổ khoá hiện ra. Chọn được (để đọc bảng Lớp phủ). NGUYÊN THUỶ (boolean) để `React.memo` so đúng.
   */
  khoa: boolean;
}

const OverlayClip = React.memo(function OverlayClip({
  overlay,
  pixelsPerSecond,
  isSelected,
  row,
  soLop,
  soHangLane,
  maxStartSec,
  linkageOn,
  linkState,
  ownerLabel,
  attachToLabel,
  onAttach,
  khoa,
}: OverlayClipProps) {
  const t = useT();
  const {
    updateOverlay,
    deleteOverlay,
    thaOverlayVaoHang,
    setSelectedOverlayId,
    toggleOverlayInSelection,
    selectOverlayRangeTo,
    requestOverlayInspect,
    setSnapGuide,
    beginTransaction,
    endTransaction,
    cancelTransaction,
  } = useStore(
    useShallow((s) => ({
      updateOverlay: s.updateOverlay,
      deleteOverlay: s.deleteOverlay,
      thaOverlayVaoHang: s.thaOverlayVaoHang,
      setSelectedOverlayId: s.setSelectedOverlayId,
      toggleOverlayInSelection: s.toggleOverlayInSelection,
      selectOverlayRangeTo: s.selectOverlayRangeTo,
      requestOverlayInspect: s.requestOverlayInspect,
      setSnapGuide: s.setSnapGuide,
      beginTransaction: s.beginHistoryTransaction,
      endTransaction: s.endHistoryTransaction,
      cancelTransaction: s.cancelHistoryTransaction,
    })),
  );

  /* Ảnh của overlay hỏng (blob URL của phiên trước đã chết khi mở lại dự án) ⇒ lùi về glyph.
     State cục bộ chứ không hỏi store: đây là chuyện của MỘT thẻ trên màn hình, không phải một
     sự thật của dự án — và một trường mới trên `OverlayItem` phải đi qua `projectSchema`. */
  const [anhHong, datAnhHong] = React.useState(false);
  React.useEffect(() => datAnhHong(false), [overlay.contentUrl]);

  const history = { begin: beginTransaction, end: endTransaction, cancel: cancelTransaction };
  /* Giây nào của lớp phủ này có mốc — gộp mọi kênh, mỗi giây một lần. */
  const mocTrenThe = React.useMemo(() => {
    const dc = overlay.duongCong;
    if (!dc) return [] as number[];
    const giay = new Set<number>();
    for (const ds of Object.values(dc)) {
      if (!coMoc(ds)) continue;
      /* CHỈ VẼ CHẤM TRONG THÂN THẺ. Mốc được phép mang giây ÂM (hoặc lớn hơn độ dài): tỉa mép trái chỉ DỜI
         mốc chứ không cắt, nên mốc ngoài mép vẫn sống để cú tỉa trả lại phục hồi được chúng. Chúng KHÔNG đổi
         một pixel nào của khung hình (`giaTriTai` giữ ở hai đầu) — nhưng vẽ ra thì chấm rơi sang thẻ bên
         cạnh. Kẹp ở TẦM NHÌN, không kẹp ở dữ liệu. */
      for (const d of chuanHoaMoc(ds)) if (d.tSec >= 0 && d.tSec <= overlay.duration) giay.add(d.tSec);
    }
    return [...giay].sort((a, b) => a - b);
  }, [overlay.duongCong, overlay.duration]);
  const leftPx = overlay.startTime * pixelsPerSecond;
  const widthPx = Math.max(28, overlay.duration * pixelsPerSecond);
  const showFull = widthPx >= OVERLAY_FULL_PX;
  /* Overlay là LỚP ĐỘC LẬP: chip «🔗 #3 Clip 03» chỉ hiện khi nó nói một điều có thật và đổi được — xem
     `hienHuyHieuLink` (./linkage.ts). */
  const coHuyHieuLink = hienHuyHieuLink(linkState, linkageOn);
  /* HM-FC-31 · ĐUÔI ĐỨNG HÌNH — B-roll (thường là dự án lưu bởi bản cũ) đang dài hơn phần file còn lại:
     FFmpeg và khung xem cùng giữ khung cuối đứng im ở đoạn ấy. BÁO, không tự cắt — cắt là việc của người
     dựng (kéo mép phải, hay nút «Cắt về hết file» ở inspector). 0 = hợp lệ hoặc chưa biết độ dài file. */
  const giayDung = overlay.type === 'video' && quaHetFileBroll(overlay) ? giayDungHinh(overlay) : 0;
  // Always the same pull on screen, whatever the zoom — see SNAP_THRESHOLD_PX.
  const snapThresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;

  /* ── KÉO–THẢ ĐỔI THỨ TỰ CHỒNG, NGAY TRONG CÚ KÉO NGANG ─────────────────────────────────────────
     Một cử chỉ, hai trục, đúng như CapCut/Premiere: kéo NGANG dời lớp theo thời gian, kéo DỌC sang hàng
     khác đổi thứ tự chồng — hàng trên là lớp trên. Không thêm một tay nắm nào, không thêm một chế độ nào
     để nhớ.

     `hangGoc + offsetY / OVERLAY_ROW_PX` rồi làm tròn: mỗi 44 px dọc là một hàng, và `thaTheoHang` kẹp
     vào hai đầu nên thả hụt ra ngoài lane thì hạ cánh ở lớp trên/dưới cùng. Nhớ `hangDaThaRef` để không
     gọi store 60 lần một giây trong lúc con trỏ còn quẩn trong cùng một hàng — `doiThuTuOverlay` cũng tự
     chặn cú không nhích, nhưng chặn sớm ở đây rẻ hơn một lượt `set()` đánh thức mọi subscriber. */
  const hangDaThaRef = React.useRef(row);
  /* Ô số sống khi kéo mép — xem `chuReadoutTrim`. State chỉ bật/tắt; chữ đi qua ref. */
  const readoutRef = React.useRef<HTMLDivElement>(null);
  const [dangTrim, datDangTrim] = React.useState(false);
  const ghiReadout = (startSec: number, durationSec: number, initialDurationSec: number) => {
    const el = readoutRef.current;
    if (el) el.textContent = chuReadoutTrim(t, startSec, durationSec, initialDurationSec);
  };

  const modifierPressRef = React.useRef(false);

  const handleMove = (e: React.PointerEvent<HTMLElement>) => {
    const congDon = e.metaKey || (e.ctrlKey && !IS_MAC);
    const chonDai = e.shiftKey;
    modifierPressRef.current = congDon || chonDai;
    if (chonDai) {
      e.stopPropagation();
      selectOverlayRangeTo(overlay.id);
      return;
    }
    if (congDon) {
      e.stopPropagation();
      toggleOverlayInSelection(overlay.id);
      return;
    }
    setSelectedOverlayId(overlay.id);
    if (khoa) return; // chọn được (để đọc bảng Lớp phủ), không kéo ngang, không kéo dọc sang hàng khác
    // Captured once, at grab time; every move sets an ABSOLUTE position derived from it.
    const initialStart = overlay.startTime;
    const duration = overlay.duration;
    const edges = collectSnapEdges(overlay.id, pixelsPerSecond);
    const hangGoc = row;
    hangDaThaRef.current = row;

    beginHistoryDrag(e, history, (offsetPx, offsetYPx) => {
      const proposed = initialStart + offsetPx / pixelsPerSecond;
      const snapped = snapItem(proposed, duration, edges, snapThresholdSec);
      const startTime = clampStart(snapped.start, maxStartSec);
      setSnapGuide(guideIfLanded(startTime, snapped.start, snapped.guideSec));
      updateOverlay(overlay.id, { startTime });

      /* KÉO DỌC SANG HÀNG KHÁC: `thaTheoHang` trả lời cả «hàng nào» lẫn thứ tự chồng, và một action duy nhất
         ghi cả hai trong MỘT bước undo. Lưới đều 44 px nên phép `round(offsetY / OVERLAY_ROW_PX)` đúng — điều
         kiện ấy là lý do cột nhãn KHÔNG được nhét hàng có chiều cao riêng vào trong lane. */
      const hangMoi = Math.max(0, Math.min(soHangLane - 1, Math.round(hangGoc + offsetYPx / OVERLAY_ROW_PX)));
      if (hangMoi === hangDaThaRef.current) return;
      hangDaThaRef.current = hangMoi;
      /* Đọc THẲNG từ store, không kéo ba prop qua hai tầng: `collectSnapEdges` ngay trên đã đi
         đúng đường ấy, và một cú kéo cần trạng thái MỚI NHẤT chứ không phải bản chụp lúc render. */
      const st = useStore.getState();
      const xep = xepHangOverlay(st.overlays, st.tracks);
      const dich = thaTheoHang(hangMoi, st.overlays, st.tracks, xep.trackCuaHang);
      thaOverlayVaoHang(overlay.id, dich.trackId, dich.chiSo);
    });
  };

  const handleTrimLeft = (e: React.PointerEvent<HTMLElement>) => {
    const initialStart = overlay.startTime;
    const initialDuration = overlay.duration;
    const edges = collectSnapEdges(overlay.id, pixelsPerSecond);
    /* HM-FC-31: kéo lùi quá đầu file B-roll thì phần dôi ra đẩy mép phải trong file đi xa hơn — sàn này
       dừng nó đúng lúc chạm hết file (`-∞` với ảnh/chữ và B-roll chưa đo). Cùng luật store kẹp. */
    const sanBroll = sanTiaTraiBroll(overlay);
    datDangTrim(true);

    beginHistoryDrag(e, history, (offsetPx) => {
      const snapped = snapEdge(initialStart + offsetPx / pixelsPerSecond, edges, snapThresholdSec);
      const newStart = Math.max(sanBroll, clampStart(snapped.value, initialStart + initialDuration - MIN_OVERLAY_SEC));
      setSnapGuide(guideIfLanded(newStart, snapped.value, snapped.guideSec));
      const duration = Math.max(MIN_OVERLAY_SEC, initialDuration - (newStart - initialStart));
      updateOverlay(overlay.id, { startTime: newStart, duration });
      ghiReadout(newStart, duration, initialDuration);
    }, () => datDangTrim(false));
  };

  const handleTrimRight = (e: React.PointerEvent<HTMLElement>) => {
    const initialStart = overlay.startTime;
    const initialDuration = overlay.duration;
    const edges = collectSnapEdges(overlay.id, pixelsPerSecond);
    /* HM-FC-31: mép phải B-roll DỪNG ở hết file (tính cả tốc độ riêng) — cùng trần store kẹp, nên ô số sống
       và vạch hít nói đúng chỗ thả. `+∞` với ảnh/chữ và B-roll chưa đo được: y như trước. Phần file còn lại
       ngắn hơn sàn 0,5 s thì sàn nhường trần — một B-roll 0,3 s là khung thật, 0,5 s là 0,2 s đứng hình. */
    const daiToiDa = tranTiaPhaiBroll(overlay);
    const daiToiThieu = Math.min(MIN_OVERLAY_SEC, daiToiDa);
    datDangTrim(true);

    beginHistoryDrag(e, history, (offsetPx) => {
      const snapped = snapEdge(
        initialStart + initialDuration + offsetPx / pixelsPerSecond,
        edges,
        snapThresholdSec,
      );
      const newEnd = Math.min(initialStart + daiToiDa, Math.max(initialStart + daiToiThieu, snapped.value));
      setSnapGuide(guideIfLanded(newEnd, snapped.value, snapped.guideSec));
      updateOverlay(overlay.id, { duration: newEnd - initialStart });
      ghiReadout(initialStart, newEnd - initialStart, initialDuration);
    }, () => datDangTrim(false));
  };

  return (
    <>
    <div
      // Id lên DOM để gate jsdom (verify-overlay-stage) tìm đúng pill mà bấm bằng chuỗi chuột thật — cùng
      // vai với `data-seg-id` của SegmentCard.
      data-overlay-id={overlay.id}
      data-overlay-khoa={khoa ? '1' : undefined}
      onPointerDown={handleMove}
      // The scrub handler on the scroll pane listens for mousedown; stop it here so grabbing an
      // overlay does not also drag the playhead.
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (modifierPressRef.current) {
          modifierPressRef.current = false;
          return;
        }
        const congDon = e.metaKey || (e.ctrlKey && !IS_MAC);
        if (e.shiftKey) {
          selectOverlayRangeTo(overlay.id);
          return;
        }
        if (congDon) {
          toggleOverlayInSelection(overlay.id);
          return;
        }
        setSelectedOverlayId(overlay.id);
      }}
      /* Nhấp đôi = mở thuộc tính với ô chữ sẵn sàng gõ — cùng cửa mà nhấp đôi trên stage dùng
         (`requestOverlayInspect`: chọn + bung sidebar + focus ô Nội dung). */
      onDoubleClick={(e) => {
        e.stopPropagation();
        requestOverlayInspect(overlay.id);
      }}
      // Dọc theo HÀNG chứ không theo lane: mỗi hàng một khe 44px (clip 40 + khe 4, giữ lưới 4px), hàng 0 bắt
      // đầu ở 4px. Hai con số ĐỌC từ `laneMetrics` chứ không gõ tay: chính chúng là bước mà cú kéo dọc chia để
      // ra số hàng (`handleMove`), và chép tay một khoảng cách là thêm một chỗ để lệch.
      style={{
        left: `${leftPx}px`,
        width: `${widthPx}px`,
        top: `${OVERLAY_ROW_PAD_PX + row * OVERLAY_ROW_PX}px`,
        height: `${OVERLAY_ROW_PX - OVERLAY_ROW_PAD_PX}px`,
      }}
      // `px-2` is the width of the trim handles that overlay it, so the content starts exactly where they end.
      //
      // A RESTING CLIP IS LIFTED, NOT OUTLINED, and its border is reserved rather than drawn:
      // `border-transparent` in the base means the selection border never shifts the label a pixel
      // (`box-sizing: border-box`) — the pixel is always spent and only its colour changes.
      //
      // Hover uses `canvas`, not `sunken`: sunken is the LANE's own fill, so a hovered clip would dissolve
      // into the track behind it.
      //
      // ────────────────────────────────────────────────────────────────────────────────────────
      // EVERY LANE ITEM IS `shadow-flat`, AT REST AND SELECTED. This is the rule for all three lanes; the
      // other two point back here.
      //
      // `--shadow-resting` (a 32px pool pushed 14px down) is the wrong tier on a lane: dozens of clips side by
      // side turn it into one continuous grey smear, and on a 39px item its bottom edge already sits below the
      // clip and bleeds across the lane divider. `--shadow-flat` (at most 6px of blur) is what a 39px box can
      // sit on.
      //
      // SELECTION IS COLOUR HERE, NOT ALTITUDE: `border-brand` + `bg-brand-tint` + z-order, exactly as a
      // selected SegmentCard. That keeps the big tiers meaning one thing each on this pane: `resting` is the
      // toolbar lifting off the lanes, `raised` is something genuinely flying — a card mid-drag, a popover,
      // the trim read-out.
      // ────────────────────────────────────────────────────────────────────────────────────────
      className={`absolute flex select-none items-center justify-between overflow-hidden rounded-control border border-transparent px-2 font-sans text-ink ${
        khoa ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
      } ${
        isSelected
          ? 'z-20 border-brand bg-brand-tint shadow-flat'
          : 'z-10 bg-surface shadow-flat hover:bg-canvas'
      }`}
      title={[
        overlay.text || t('Overlay item'),
        t('{start} for {duration}s', {
          start: formatSecondsToTimecode(overlay.startTime),
          duration: overlay.duration.toFixed(1),
        }),
        /* HẠNG CHỒNG, không phải «On clip #3 Clip 03»: khi hai lớp đè nhau người dựng cần biết lớp nào trên (và
           kéo dọc đổi được). Quyền sở hữu clip chỉ nói ra khi nó THAY ĐỔI ĐIỀU GÌ ĐÓ: mồ côi (không vào file
           nào) hay lệch chủ trong lúc LINKAGE đang bật (không còn đi theo clip nào). */
        t('Layer {index} of {total} - {place}', {
          index: soLop - row,
          total: soLop,
          place: row === 0 ? t('top of the stack') : t('lower down'),
        }),
        ...(linkState === 'orphan'
          ? [t('Not attached to a clip - it will not be exported')]
          : linkState === 'moved' && linkageOn
            ? [t('Moved off clip {owner} - still burned into the clips it overlaps, but it follows no clip when the timeline moves', { owner: ownerLabel ?? '' })]
            : []),
        ...(giayDung > 0
          ? [t('The last {seconds}s runs past the end of the file - that part is a frozen frame', { seconds: giayDung.toFixed(1) })]
          : overlay.type === 'video' && overlay.sourceDurationSec === 0
            ? [t('Could not read the length of this file, so its right edge is not held to it')]
            : []),
        ...(khoa
          ? [t('This layer sits on a locked row. Unlock the row to edit it.')]
          : [t('Drag to move, drag an edge to trim, Escape to cancel'), t('Drag up or down to change which layer is on top')]),
      ].join('\n')}
    >
      {/* Vệt cam CHỈ cho mồ côi: dưới luật nung-theo-giao, một overlay MOVED vẫn vào file của những clip nó
          đè — vẽ vệt «công bị mất» lên nó là màn hình doạ sai. Mồ côi thì thật sự không vào file nào, và vệt
          là thứ duy nhất sống sót ở mọi mức zoom. */}
      {linkState === 'orphan' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-1 bg-warn-ink" />
      )}

      {/* ĐUÔI ĐỨNG HÌNH (HM-FC-31) — gạch chéo 45° cùng khuôn «thứ này không như bạn tưởng» của bed tắt tiếng,
          nhưng màu CẢNH BÁO; vạch trái 2 px đứng đúng chỗ hết file. Nằm ở ĐUÔI thẻ, đúng khúc đứng hình, nên
          đọc được ở mọi mức zoom mà không cần chữ. Không `z-*`: nằm dưới tên/icon (khối nội dung `relative`
          đứng sau nó) và dưới hai tay nắm (`z-30`). `pointer-events-none`: cú kéo/tỉa vẫn rơi vào thẻ. */}
      {giayDung > 0 && (
        <div
          data-broll-dung-hinh={giayDung.toFixed(2)}
          className="pointer-events-none absolute inset-y-0 right-0 border-l-2 border-warn-ink"
          style={{
            width: `${Math.min(100, (giayDung / Math.max(0.001, overlay.duration)) * 100)}%`,
            backgroundImage: 'repeating-linear-gradient(45deg, var(--color-warn-line) 0 5px, transparent 5px 10px)',
          }}
        />
      )}

      {/* ── MỐC ĐƯỜNG CONG trên chính thẻ ──────────────────────────────────────────────────────────
          Không có vệt này thì mốc chỉ tồn tại trong bảng bên phải, và người dựng không có cách nào biết «lớp
          này có chạy không» khi nhìn cả thước — đúng việc mà huy hiệu ENC làm cho clip. Một chấm cho MỖI GIÂY
          CÓ MỐC, không phải mỗi mốc: bốn kênh cùng đặt mốc ở giây 2 là MỘT cột trên màn hình.
          `pointer-events-none`: cú kéo/tỉa vẫn rơi vào thẻ, không vào chấm. */}
      {mocTrenThe.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-1.5" data-overlay-moc-lane>
          {mocTrenThe.map((giay) => (
            <span
              key={giay}
              data-overlay-moc-tick={giay}
              className="absolute bottom-0 size-1.5 -translate-x-1/2 rotate-45 rounded-nub bg-brand"
              style={{ left: `${(giay / Math.max(0.001, overlay.duration)) * 100}%` }}
            />
          ))}
        </div>
      )}

      {/* Left Trim Handle — hàng khoá: không vẽ (cùng luật hai cột tỉa của `MusicClip`). */}
      {!khoa && (
      <div
        onPointerDown={handleTrimLeft}
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute left-0 top-0 bottom-0 z-30 w-2 cursor-ew-resize rounded-l-control bg-hairline hover:bg-brand"
        title={t('Drag to move the moment this overlay appears')}
      />
      )}

      {/* The item is 40px tall, so its glyph is 16px and the gap to the name is 8 — the pairing the
          control table gives that height. The name is a clip name, so it is the clip-name token. */}
      <div className="relative flex min-w-0 items-center gap-2 overflow-hidden">
        {/* Ổ KHOÁ đứng TRƯỚC glyph loại, ở MỌI bề rộng — thẻ hẹp nhất vẫn phải nói «đừng kéo tôi»; glyph loại co lại
            trước nó (xem ngay dưới). Cùng dấu `data-khoa-hang` với khối nhạc. */}
        {khoa && <Lock data-khoa-hang="" className="size-3.5 shrink-0 text-warn-ink" aria-label={t('Locked')} />}
        {/* 16px at every width that has 16px to give. `min-w-0` and no `shrink-0` is what lets the
            glyph scale down on an overlay so short that the item itself is 10px wide — a lucide SVG
            keeps its aspect ratio, so it draws smaller rather than squashed, and the row stops
            overrunning its own box. The name beside it truncates first, so this only happens once
            there is no name left to give. */}
        {/* Ô ẢNH THẬT CHO OVERLAY ẢNH. Overlay ảnh ĐÃ CẦM SẴN file của nó ở `contentUrl` — cùng URL mà stage xem
            trước đang vẽ — nên «thumbnail» ở đây không cần seek, không cần worker, không cần một byte nào của
            `thumbnailService`: chính nó là ảnh. Một biểu tượng chung cho mọi overlay ảnh là bắt mắt đọc tên
            file để biết cái nào là logo, cái nào là khung viền. Overlay CHỮ giữ glyph: chữ đã nằm ngay cạnh
            đó. `onError` lùi về glyph — blob URL của phiên trước đã chết khi mở lại dự án.
            `aria-hidden` + `pointer-events-none`: cú kéo/tỉa vẫn rơi vào khối, không vào ảnh. */}
        {/* Lớp hiệu chỉnh không có ảnh và không có chữ — nó tự nói nó là gì bằng một cái icon và
            tên của nó, và mờ đi khi bị tắt. */}
        {overlay.type === 'adjust' ? (
          <span
            data-overlay-adjust=""
            className={cn('flex min-w-0 items-center gap-1.5 text-label-lc', overlay.tat ? 'text-ink-mute' : 'text-ink')}
          >
            <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{overlay.name || t('Adjustment')}</span>
          </span>
        ) : overlay.type === 'image' && overlay.contentUrl && !anhHong ? (
          <img
            src={overlay.contentUrl}
            alt=""
            aria-hidden
            data-overlay-thumb={overlay.id}
            onError={() => datAnhHong(true)}
            className="pointer-events-none size-4 min-w-0 shrink-0 rounded-nub bg-sunken object-cover"
          />
        ) : overlay.type === 'image' ? (
          <ImageIcon className="size-4 min-w-0 text-warn-ink" />
        ) : overlay.type === 'video' ? (
          /* B-roll: một icon, KHÔNG một khung hình thật. Ảnh overlay cầm sẵn file của nó nên ô thumbnail ở trên
             không tốn gì; một đoạn video thì phải seek + giải mã, và làm thế cho mỗi thẻ trên thước là dựng một
             dàn giải mã song song ngay trong lúc người dựng đang kéo. Tên file ngay cạnh đã đủ phân biệt. */
          <Film className="size-4 min-w-0 shrink-0 text-brand" />
        ) : (
          <Type className="size-4 min-w-0 text-brand" />
        )}
        {showFull && <span className="truncate text-body-md">{overlay.text || t('Overlay Item')}</span>}
      </div>

      {/* Huy hiệu link CHỈ cho hai ca thật sự đổi điều gì đó — luật ở `hienHuyHieuLink` (./linkage.ts).
          Cảnh báo «công đang lặng lẽ không được xuất» là thứ cuối cùng được phép biến mất, nên nó KHÔNG bị
          `showFull` cắt. Badge và nút xoá cùng cao 20px micro, nên nhóm này giữ một đường chân dù vẽ mấy món. */}
      {(showFull || coHuyHieuLink) && (
        <div className="z-30 flex shrink-0 items-center gap-1">
          {coHuyHieuLink && (
            <LinkBadge
              state={linkState}
              ownerLabel={ownerLabel}
              /* Hàng khoá: gắn clip là đổi chủ — store từ chối, nên huy hiệu TẮT thay vì sáng mà bấm không ăn. */
              attachLabel={khoa ? null : attachToLabel}
              lyDoKhoa={khoa ? t('This layer sits on a locked row. Unlock the row to edit it.') : null}
              compact={!showFull}
              onAttach={onAttach}
            />
          )}

          {showFull && !khoa && (
            <IconButton
              size="sm"
              data-overlay-xoa=""
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                deleteOverlay(overlay.id);
              }}
              className={`${MICRO_ICON_BUTTON} cursor-pointer text-danger hover:bg-danger-tint hover:text-danger`}
              title={t('Delete this overlay')}
              aria-label={t('Delete this overlay')}
            >
              <Trash2 />
            </IconButton>
          )}
        </div>
      )}

      {/* Right Trim Handle */}
      {!khoa && (
      <div
        onPointerDown={handleTrimRight}
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute right-0 top-0 bottom-0 z-30 w-2 cursor-ew-resize rounded-r-control bg-hairline hover:bg-brand"
        title={t('Drag to move the moment this overlay disappears')}
      />
      )}
    </div>
    {/* Ô số sống, đặt NGOÀI thẻ (thẻ `overflow-hidden`), ngay dưới hàng của nó. */}
    {dangTrim && (
      <div
        ref={readoutRef}
        className={LOP_READOUT_TRIM}
        style={{ left: `${leftPx}px`, top: `${OVERLAY_ROW_PAD_PX + (row + 1) * OVERLAY_ROW_PX}px` }}
      >
        {chuReadoutTrim(t, overlay.startTime, overlay.duration, overlay.duration)}
      </div>
    )}
    </>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Audio lane item
// ─────────────────────────────────────────────────────────────────────────────

/** A music bed shorter than this is a click, not a bed. */
const MIN_MUSIC_SEC = 1;

/*
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * DẢI SÓNG ÂM — SÓNG THẬT, số liệu đến từ chính file nhạc.
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *     `services/songService.ts`  giải mã (OfflineAudioContext, đường đã có sẵn của nhipService)
 *     `core/song.ts`             toán thuần: pixel ↔ giây, bao hình đỉnh, chiều cao cột
 *
 * HẰNG SỐ HÌNH DẠNG (`SONG_BAR_PX`, `SONG_GAP_PX`, `SONG_INSET_PX`, `SONG_PITCH_PX`) NẰM Ở `core/song.ts`
 * VÀ KHÔNG được chép lại về đây: phép ĐỔI PIXEL SANG GIÂY phải đọc đúng những con số mà CSS dùng; hai bản
 * chép ở hai file lệch pha được, mà lệch ở đây nghĩa là sóng lệch giờ.
 *
 * CHỖ VẼ: `components/Timeline/SongVe.tsx`, dùng chung với thẻ clip — một `<path>` SVG liền nét cho thân
 * và một cho vạch. Bề dày nét (`SONG_NET_PX`) là một NÉT VẼ chứ không phải khoảng cách bố cục — luật T3
 * của `check:tokens` không đụng tới nó.
 *
 * SỐ CỘT PHỦ TOÀN KHỐI; cái chặn DOM nằm ở phần ĐEM VẼ: `latCot` cắt theo cửa sổ đang nhìn
 * (`SONG_TRAN_VE`). Một trần cố định trên số cột để phần sau của khối dài TRỐNG — mắt đọc phần trống là
 * «đoạn này im lặng».
 */

/*
 * HÌNH HỌC HÀNG CỦA LANE AUDIO: số của một hàng sống ở `laneMetrics.ts` và được nhập về, không chép tay
 * ở đây. Một hàng trùng khít lane `h-16` = 64 px, khối top 4, cao 56; hai hàng thì lane cao 124. Cột
 * nhãn bên trái ĐỌC CHUNG biểu thức ấy (xem `audioLaneHeightPx`): hai bên lệch nhau một pixel là mọi nhãn
 * phía dưới trỏ nhầm lane. Lane rỗng cũng vào chung một hàm (`caoLaneAudio(0)`) — lý lẽ đầy đủ ở khối
 * «hai lane co giãn theo số hàng» của `laneMetrics.ts`.
 */

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * HAI VÙNG CỦA KHỐI AUDIO
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * `chiaKhoiAudio(56)` ⇒ hàng đầu 14 px + băng sóng 42 px, đệm 0. Đó là phép chia của KHỐI như mắt
 * thấy nó — 56 px kể cả hai lằn viền, đúng cái hộp thiết kế vẽ.
 *
 * HAI LẰN VIỀN ĂN VÀO BĂNG SÓNG, KHÔNG ĂN VÀO HÀNG ĐẦU — và đây là chỗ rất dễ sai một lần rồi
 * không ai thấy. Khối khai `height: 56` và mang `border` 1 px; cả app chạy `box-sizing:
 * border-box`, nên hộp NỘI DUNG chỉ còn 54 px. Vẽ hàng 14 + băng 42 = 56 vào một hộp 54 thì
 * `overflow-hidden` xén 2 px ở ĐÁY — đúng chỗ nửa dưới của sóng nằm, và hình mất đối xứng qua
 * trục giữa mà không ai đoán ra vì sao.
 *
 * Nên hai px ấy bị trừ Ở BĂNG SÓNG, có chủ ý và theo thứ tự này:
 *   · HÀNG ĐẦU KHÔNG CO ĐƯỢC: 14 px là `SONG_DAU_MIN_PX`, tức chiều cao một dòng `text-label-xs`
 *     cộng nét bao. Dưới ngưỡng ấy nó không còn là một hàng chữ, nó là một vệt.
 *   · BĂNG SÓNG CO ĐƯỢC 2 PX MÀ KHÔNG PHÁ LUẬT 70–80 %: 40/56 = 71,4 %, vẫn trong khoảng 70–80 %. Bất biến
 *     ấy được đo ở `check:cut:songfade §6` trên CHÍNH hai hằng dưới đây, chứ không phải bằng mắt.
 *
 * TÍNH MỘT LẦN Ở TẦM MODULE, không trong thân component: hai con số này không phụ thuộc vào một
 * prop nào, và một `chiaKhoiAudio()` chạy lại trên mỗi lượt vẽ của mỗi khối trên lane là một phép
 * chia miễn phí nhân với số dải đang mở.
 */
const VIEN_KHOI_PX = 1;
export const BANG_AUDIO = chiaKhoiAudio(AUDIO_CLIP_PX);
/** Hàng thông tin — nguyên vẹn con số của phép chia; nó không có chỗ nào để nhường. */
export const CAO_HANG_DAU_PX = BANG_AUDIO.caoDauPx;
/** Băng sóng — phần còn lại của HỘP NỘI DUNG (56 − 2 viền − 14 hàng đầu = 40 px). */
export const CAO_BANG_SONG_PX = AUDIO_CLIP_PX - 2 * VIEN_KHOI_PX - CAO_HANG_DAU_PX;

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * BA BẬC BỀ RỘNG CỦA HÀNG THÔNG TIN KHỐI AUDIO — mỗi con số là một phép CỘNG, không phải một con số
 * tròn cho đẹp.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/** Widths at which the audio clip's controls fit without spilling over its neighbour. */
const MUSIC_COMPACT_PX = 110;

/**
 * Bậc «ĐỦ CHỮ»: in luôn chữ «Detached» cạnh cái mắt xích.
 *
 * 220 = 16 (đệm hai bên) + 12 (glyph loại) + 74 («Clip 02 · AUDIO» ở `text-label-xs-lc` 10px) + 12 (mắt
 * xích) + 40 («Đã tách») + 20 (loa) + 20 (`•••`) + 5 khe × 4 px ≈ 214, làm tròn lên bậc lưới gần nhất.
 * Dưới ngưỡng ấy CẢ HAI chuỗi cùng cụt («Clip 02 · A…» cạnh «Đã t…» — không mẩu nào nói trọn một ý).
 */
const MUSIC_DU_PX = 220;

/**
 * Bậc thấp nhất còn chở được LOA và glyph loại: 76 = 16 (đệm) + 12 (glyph) + 4 + 20 (loa) + 4 +
 * 20 (`•••`). Dưới nó hàng chỉ còn `•••` — xem chú thích `hienLoa` ở `KhoiAudio.tsx` cho lý do
 * chọn giữ cái nút ấy chứ không giữ cái glyph.
 */
const MUSIC_LOA_PX = 76;

/*
 * Hai ô chọn fade sống trong menu `•••` bật ra qua portal, nên không có ngưỡng bề rộng nào canh cửa
 * chúng: một hộp `position: fixed` không bị bề rộng của khối bó lại, và mọi bề rộng — kể cả khối 40 px
 * hẹp nhất — đều có menu fade. Hai menu dùng cùng `<Select>`, cùng `FADE_LADDER`, cùng luật vô hiệu hoá
 * đo trên dải TRỪ fade bên kia, cùng `data-nhac-fade-menu`.
 */

/**
 * NĂM NẤC MÀ HAI Ô CHỌN MỜI — `0 · 0,5 · 1 · 2 · 3` giây, thang đã chốt.
 *
 * Một nấc không vừa vào dải (kể cả sau khi trừ fade BÊN KIA) được mời nhưng `disabled` — ffmpeg không dốc
 * được trên đoạn tiếng không tồn tại, và một giá trị bị kẹp lặng lẽ sẽ làm ô chọn nói khác thứ thật sự
 * nung vào file.
 */
const FADE_LADDER = [0, 0.5, 1, 2, 3];

/** Bước bắt của tay nắm fade — 0,25 s là nấc tai còn phân biệt được. */
const FADE_STEP_SEC = 0.25;

/** Bắt một số giây vào bước 0,25 s, không âm. */
function batFade(sec: number): number {
  return Math.round(Math.max(0, sec) / FADE_STEP_SEC) * FADE_STEP_SEC;
}

/**
 * Kẹp một fade vào `durationSec`, làm tròn XUỐNG theo bước — dùng khi tỉa làm clip ngắn lại. Fade kéo
 * bằng tay nắm là số giây tự do, không phải nấc thang.
 */
function fitFade(sec: number, durationSec: number): number {
  const kep = Math.max(0, Math.min(sec, durationSec));
  return Math.floor(kep / FADE_STEP_SEC + 1e-6) * FADE_STEP_SEC;
}

/**
 * Brings a pair of fades inside the clip, together.
 *
 * Each fade must be checked against the OTHER one, not only against the clip: on a 5 s bed, In 3 s and
 * Out 3 s would make `musicSteps` emit `afade=t=in:st=0:d=3` next to `afade=t=out:st=2:d=3` — the two
 * ramps overlap, the bed never reaches full volume, and the gradients drawn on the clip would show them
 * not overlapping.
 */
function fitFadePair(
  inSec: number,
  outSec: number,
  durationSec: number,
): { fadeInSec: number; fadeOutSec: number } {
  const fadeInSec = fitFade(inSec, durationSec);
  return { fadeInSec, fadeOutSec: fitFade(outSec, Math.max(0, durationSec - fadeInSec)) };
}

interface MusicClipProps {
  music: MusicTrack;
  pixelsPerSecond: number;
  isSelected: boolean;
  maxStartSec: number;
  linkageOn: boolean;
  linkState: LinkState;
  ownerLabel: string | null;
  attachToLabel: string | null;
  onAttach: () => void;
  /**
   * Cửa sổ nhìn của timeline, ĐÃ LÀM TRÒN theo ô — hai SỐ, không phải một object.
   *
   * Hai số nguyên thuỷ chứ không `{left, width}`: `React.memo` so prop bằng `Object.is`, và một
   * object dựng lại mỗi lượt render của `<Timeline>` sẽ kéo mọi khối nhạc vẽ lại theo từng nhịp
   * phát — đúng lớp lỗi mà các selector hẹp ở `<Timeline>` sinh ra để chặn.
   *
   * Làm tròn theo ô là điều kiện của chính phép memo ấy: `view.left` đổi mỗi khung cuộn, còn số
   * đã làm tròn chỉ đổi khi cuộn qua một mép ô.
   */
  viewLeftPx: number;
  viewWidthPx: number;
  /**
   * Vì sao bed này không được vẽ sóng, hoặc `null` khi được.
   *
   * Một CHUỖI lý do, không phải cờ «bed trỏ vào video»: từ chối mọi bed trỏ vào video thì đúng cho một
   * master 6,5 GB nhưng chặn luôn clip 7 MB, mà «Tách âm thanh» đẻ ra toàn bed trỏ vào video. Cha tính hộ vì
   * chỉ cha mới có danh sách nguồn; con chỉ vẽ. Chuỗi (hoặc `null`) là NGUYÊN THUỶ, nên `React.memo` vẫn so
   * đúng — một object `{lyDo, byte}` ở đây là React #185 mặc áo mới.
   */
  songTuChoi: LyDoKhongSong;
  /**
   * Hàng dọc trong lane Audio (0-based) — gán bởi `audioRows`, cùng khuôn `row` của `OverlayClip`. Hai dải
   * trùng giờ phải nằm hai hàng: chồng khít thì tiếng tách ra đè lên bed nhạc đã chèn sẵn. Lý lẽ đầy đủ và
   * phép xếp nằm ở `core/tiengTach.ts`.
   */
  row: number;
  /** Dải này là TIẾNG TÁCH RA từ video (không phải bed nhạc) — đổi nhãn/biểu tượng, không đổi luật. */
  laTieng: boolean;
  /**
   * Dải nằm trên hàng tiếng KHOÁ (R05, 24/09). Store đã chặn mọi cửa sửa; ở đây giao diện KHÔNG MỞ cử chỉ nào
   * (kéo, tỉa, fade, mốc, núm) — mở rồi để store từ chối là con trỏ kéo được mà khối đứng im, và (đo 24/09) một
   * bước undo không đổi gì đã xoá sạch redo. Tay nắm tỉa/fade không vẽ, loa và menu tắt, ổ khoá hiện ra.
   * NGUYÊN THUỶ (boolean) để `React.memo` so đúng.
   */
  khoa: boolean;
}

const MusicClip = React.memo(function MusicClip({
  music,
  pixelsPerSecond,
  isSelected,
  maxStartSec,
  linkageOn,
  linkState,
  ownerLabel,
  attachToLabel,
  onAttach,
  viewLeftPx,
  viewWidthPx,
  songTuChoi,
  row,
  laTieng,
  khoa,
}: MusicClipProps) {
  const t = useT();
  /* SỔ LƯỢT TRÍCH TIẾNG — `undefined` với mọi bed nhạc thường, nên khối
     dưới đây không tồn tại trên lane khi chưa ai tách tiếng. Selector đọc THẲNG một ô của
     `Record` (tham chiếu có sẵn trong store), không dựng object mới — luật `check:selectors`. */
  const tach = useTachTieng((s) => s.muc[music.id]);
  /* Sổ làm sạch giọng (C10) — cùng luật selector ô `Record` như dòng trên. */
  const lamSach = useLamSachGiong((s) => s.muc[music.id]);
  const {
    updateMusicTrack,
    deleteMusicTrack,
    setSelectedMusicTrackId,
    setSnapGuide,
    beginTransaction,
    endTransaction,
    cancelTransaction,
    datMoc,
    xoaMoc,
    doiMocAmLuong,
  } = useStore(
    useShallow((s) => ({
      updateMusicTrack: s.updateMusicTrack,
      deleteMusicTrack: s.deleteMusicTrack,
      setSelectedMusicTrackId: s.setSelectedMusicTrackId,
      setSnapGuide: s.setSnapGuide,
      beginTransaction: s.beginHistoryTransaction,
      endTransaction: s.endHistoryTransaction,
      cancelTransaction: s.cancelHistoryTransaction,
      datMoc: s.datMoc,
      xoaMoc: s.xoaMoc,
      doiMocAmLuong: s.doiMocAmLuong,
    })),
  );

  const history = { begin: beginTransaction, end: endTransaction, cancel: cancelTransaction };
  const leftPx = music.startTime * pixelsPerSecond;
  const widthPx = Math.max(40, music.duration * pixelsPerSecond);
  const showCompact = widthPx >= MUSIC_COMPACT_PX;
  const showDu = widthPx >= MUSIC_DU_PX;
  const showLoa = widthPx >= MUSIC_LOA_PX;
  /* Dải nhạc/tiếng cũng là một làn độc lập — cùng luật huy hiệu với thẻ overlay. */
  const coHuyHieuLink = hienHuyHieuLink(linkState, linkageOn);
  const snapThresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;

  /** How far into the audio file this clip already starts. See `MusicTrack.sourceOffsetSec`. */
  const sourceOffsetSec = music.sourceOffsetSec ?? 0;
  /** The file's measured length, or 0 when the webview could not read it. 0 means "no upper bound". */
  const sourceDurationSec = music.sourceDurationSec ?? 0;
  /**
   * TỐC ĐỘ CỦA DẢI — 1 với mọi bed nhạc; ≠ 1 chỉ ở dải tách từ clip đổi tốc độ. Hai số trên là giây FILE,
   * còn khối, cú tỉa và fade là giây THƯỚC: mọi phép đổi giữa hai hệ dưới đây đi qua
   * `giayNguonTaiGiayClip`/`giayClipTaiGiayNguon` — cùng ánh xạ `nhacMoc` dùng để phát và xuất. Ở 1×
   * nhân/chia 1 là phép chính xác.
   */
  const rateDai = rateCuaClip(music);
  /** Bao nhiêu giây FILE khối này đang phủ — cửa sổ sóng âm và dòng «nguồn» của tooltip. */
  const daiTrongFile = giayNguonTaiGiayClip(music.duration, rateDai);

  /*
   * ─── DẢI SÓNG ÂM THẬT ─────────────────────────────────────────────────────────────────────
   *
   * `soCotSong(widthPx)` đếm cột cho TOÀN khối; `latCot` cắt ra phần đang nằm trong cửa sổ nhìn để DOM chỉ
   * mang chỗ mắt thấy. Cửa sổ đến từ cha đã LÀM TRÒN theo ô (`SONG_TILE_PX`), nên cuộn ngang không đốt một
   * lượt render nào cho tới khi qua mép ô.
   *
   * HAI CỬA TẮT:
   *   · `songTuChoi` — cha đã hỏi hộ ba câu (có tiếng không · dài quá `TRAN_GIAY` không · nặng quá
   *     `TRAN_BYTE_VIDEO` không) bằng `lyDoKhongSong`, TRƯỚC khi tải một byte nào (xem chú thích trên prop);
   *   · khối hẹp tới mức không còn cột nào.
   *
   * `sourceDurationSec` vẫn được hỏi ở đây cho bed NHẠC — cha không có probe của một file mp3 người dựng vừa
   * kéo vào, còn bed thì có (đo lúc thêm). Hai nguồn số cho cùng một trần là chấp nhận được vì cùng MỘT
   * hằng `TRAN_GIAY`; hai HẰNG mới là chỗ lệch pha.
   */
  const songBat =
    songTuChoi === null &&
    Number.isFinite(widthPx) &&
    (coNativeWaveform(music.sourcePath) || sourceDurationSec === 0 || sourceDurationSec <= TRAN_GIAY);
  const soCot = songBat ? soCotSong(widthPx) : 0;
  const latSong = latCot(soCot, viewLeftPx - leftPx, viewWidthPx);
  /* Dải đang phát file giọng sạch (C10 · HM-AI-08) thì SÓNG cũng là sóng của file ấy — hình không hứa khác tiếng. */
  const urlSong = urlGiongSach(music) ?? music.audioUrl;
  const duongSong = duongGiongSach(music) ?? music.sourcePath;
  const { bh: baoHinh, hong: songHong } = useSongEnvelope(
    urlSong,
    duongSong,
    soCot,
    widthPx,
    sourceOffsetSec,
    daiTrongFile,
    songBat && soCot > 0,
    latSong.k0, latSong.k1,
  );
  /**
   * ═══ VẮNG MẶT = 0 GIÂY, VÌ ĐÓ LÀ ĐIỀU MÁY MÓC PHÍA SAU ĐANG LÀM ═════════════════════════════
   *
   * Mọi người tiêu thụ khác coi fade vắng là 0: `musicSteps` (`track.fadeInSec ?? 0`, không `afade` nào),
   * `baoFade` của khung xem trước (`core/nhacMoc.ts`, gain 1 suốt dải), bảng «Nhạc» ở cột phải, và con dấu ô nhạc. Bed KHÔNG
   * có trường fade là chuyện thường ngày: mọi `.fastcut.json` lưu trước khi có fade mở lại đều thế
   * (`projectSchema` chỉ gán khi số hợp lệ), và bed do `HighlightBar` dựng cũng có thể thế.
   *
   * Lane mà đọc `?? 1` thì VẼ một dốc 1 giây và đỗ tay nắm ở mốc 1 giây trong khi file ra không có fade nào
   * — kéo tay nắm đi một chút là âm lượng thật nhảy từ «không fade» sang «fade ~1 giây», không đi theo quãng
   * tay vừa kéo. Nên lane đọc CÙNG một mặc định với người sẽ nung ra file. Hình không được hứa nhiều hơn
   * tiếng.
   */
  const fadeInSec = music.fadeInSec ?? 0;
  const fadeOutSec = music.fadeOutSec ?? 0;

  /**
   * Typed against the extra fields so a trim can record where inside the file it now starts.
   * `updateMusicTrack` spreads its patch, so anything set here survives every later edit.
   */
  const patch = (updates: Partial<MusicTrack>) => updateMusicTrack(music.id, updates);

  /* ═══ MENU `•••` CỦA KHỐI AUDIO ═════════════════════════════════════════════════════════════
     Hàng đầu chỉ cao 14 px nên mọi thứ KHÔNG phải danh tính hay trạng thái đều đi qua một cửa. Ba thứ đi
     vào đây:

       ① HAI MENU SỐ FADE — cùng `<Select>`, cùng năm nấc, cùng luật vô hiệu hoá, cùng
          `data-nhac-fade-menu`; nằm trong menu thì không ăn chỗ của sóng, và mọi bề rộng khối đều có.
       ② NÚT XOÁ — cũng có ở mọi bề rộng.
       ③ TẮT TIẾNG — cửa thứ hai, cạnh cái loa trên hàng.

     Mở ở mép DƯỚI nút chứ không ở tâm con trỏ, và `ContextMenu` tự lật vào trong khi hết chỗ — cùng khuôn
     `moMenuTuNut` của thẻ video, không phát minh hộp bật ra thứ hai. */
  const [menuAt, setMenuAt] = React.useState<{ x: number; y: number } | null>(null);
  const moMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    setSelectedMusicTrackId(music.id);
    setMenuAt({ x: r.left, y: r.bottom });
  };

  const handleMove = (e: React.PointerEvent<HTMLElement>) => {
    setSelectedMusicTrackId(music.id);
    if (khoa) return; // chọn được (để xem bảng Nhạc), không kéo được
    const initialStart = music.startTime;
    const duration = music.duration;
    const edges = collectSnapEdges(music.id, pixelsPerSecond);

    beginHistoryDrag(e, history, (offsetPx) => {
      const proposed = initialStart + offsetPx / pixelsPerSecond;
      const snapped = snapItem(proposed, duration, edges, snapThresholdSec);
      const startTime = clampStart(snapped.start, maxStartSec);
      setSnapGuide(guideIfLanded(startTime, snapped.start, snapped.guideSec));
      patch({ startTime });
    });
  };

  /**
   * Left trim on audio moves the in-point INSIDE the file, not just the block on the track.
   *
   * Two bounds, and both matter. The head cannot go left of the file's own first sample — there is
   * no audio there to reveal, and pretending otherwise would place the bed a second early on
   * export. And it cannot pass the tail, or the clip inverts.
   */
  /* Ô số sống khi kéo mép dải nhạc — cùng `chuReadoutTrim` với overlay và clip. */
  const readoutRef = React.useRef<HTMLDivElement>(null);
  const [dangTrim, datDangTrim] = React.useState(false);
  const ghiReadout = (startSec: number, durationSec: number, initialDurationSec: number) => {
    const el = readoutRef.current;
    if (el) el.textContent = chuReadoutTrim(t, startSec, durationSec, initialDurationSec);
  };

  const handleTrimLeft = (e: React.PointerEvent<HTMLElement>) => {
    const initialStart = music.startTime;
    const initialDuration = music.duration;
    const initialOffset = sourceOffsetSec;
    const edges = collectSnapEdges(music.id, pixelsPerSecond);
    datDangTrim(true);

    beginHistoryDrag(e, history, (offsetPx) => {
      const snapped = snapEdge(initialStart + offsetPx / pixelsPerSecond, edges, snapThresholdSec);
      // Lùi mép trái tối đa tới chỗ điểm vào chạm giây 0 của file — giây FILE ÷ rate ra giây thước.
      const lowerBound = Math.max(0, initialStart - giayClipTaiGiayNguon(initialOffset, rateDai));
      const upperBound = initialStart + initialDuration - MIN_MUSIC_SEC;
      const newStart = Math.max(lowerBound, Math.min(upperBound, snapped.value));
      const shift = newStart - initialStart;
      const duration = initialDuration - shift;

      setSnapGuide(guideIfLanded(newStart, snapped.value, snapped.guideSec));
      patch({
        startTime: newStart,
        duration,
        // Tỉa `shift` giây thước là bỏ `shift × rate` giây file.
        sourceOffsetSec: initialOffset + giayNguonTaiGiayClip(shift, rateDai),
        // A 3 s fade on a clip trimmed to 2 s is a fade FFmpeg cannot honour, so both are brought
        // back to the longest offered lengths that still fit SIDE BY SIDE.
        ...fitFadePair(fadeInSec, fadeOutSec, duration),
      });
      ghiReadout(newStart, duration, initialDuration);
    }, () => datDangTrim(false));
  };

  /** Right trim: how much of the file plays. Never more than the file actually has. */
  const handleTrimRight = (e: React.PointerEvent<HTMLElement>) => {
    const initialStart = music.startTime;
    const initialDuration = music.duration;
    const edges = collectSnapEdges(music.id, pixelsPerSecond);
    // An unmeasured file means no ceiling at all, the same rule the source duration follows: a
    // guessed limit that silently shortens the operator's clip is worse than none.
    // Phần file còn lại sau điểm vào là giây FILE ⇒ ÷ rate ra số giây thước dải được phép dài.
    const maxDuration =
      sourceDurationSec > 0
        ? Math.max(MIN_MUSIC_SEC, giayClipTaiGiayNguon(sourceDurationSec - sourceOffsetSec, rateDai))
        : Number.POSITIVE_INFINITY;
    datDangTrim(true);

    beginHistoryDrag(e, history, (offsetPx) => {
      const snapped = snapEdge(
        initialStart + initialDuration + offsetPx / pixelsPerSecond,
        edges,
        snapThresholdSec,
      );
      const duration = Math.max(
        MIN_MUSIC_SEC,
        Math.min(maxDuration, snapped.value - initialStart),
      );

      setSnapGuide(guideIfLanded(initialStart + duration, snapped.value, snapped.guideSec));
      patch({ duration, ...fitFadePair(fadeInSec, fadeOutSec, duration) });
      ghiReadout(initialStart, duration, initialDuration);
    }, () => datDangTrim(false));
  };

  /**
   * TAY NẮM FADE — kéo theo giây, bắt 0,25 s, ghi qua `fitFadePair` để hai dốc không bao giờ chồng nhau (In
   * 3 s + Out 3 s trên bed 5 s là bed không bao giờ lên hết tiếng). Kéo qua đầu kia thì đầu kia lùi theo.
   * Giá trị số chỉnh được bằng menu số (`•••`); ở đây gradient là hình, tay nắm là tay.
   */
  const handleFadeIn = (e: React.PointerEvent<HTMLElement>) => {
    const initial = fadeInSec;
    const duration = music.duration;
    beginHistoryDrag(e, history, (offsetPx) => {
      patch(fitFadePair(batFade(initial + offsetPx / pixelsPerSecond), fadeOutSec, duration));
    });
  };
  const handleFadeOut = (e: React.PointerEvent<HTMLElement>) => {
    const initial = fadeOutSec;
    const duration = music.duration;
    beginHistoryDrag(e, history, (offsetPx) => {
      // Kéo sang TRÁI là fade ra dài thêm — tay nắm đứng ở mép phải, nên dấu đảo.
      patch(fitFadePair(fadeInSec, batFade(initial - offsetPx / pixelsPerSecond), duration));
    });
  };

  /* ═══ ĐƯỜNG ÂM LƯỢNG — BA CỬ CHỈ (HM-FC-28) ═════════════════════════════════════════════════════
     Hình ở `DuongAmLuong.tsx`; ở đây chỉ cú bấm → cửa store. Giây ↔ px đi theo BỀ RỘNG KHỐI (`widthPx`, kể cả
     sàn 40 px) chứ không theo `pixelsPerSecond` — cùng con số mà đường, sóng và fade đang vẽ bằng.
       ① ⌥-bấm bất kỳ đâu trên băng sóng ⇒ ĐẶT MỐC (`datMoc`), rồi kéo tiếp luôn trong cùng cú bấm.
       ② kéo một mốc ◆ ⇒ DỜI nó (`doiMocAmLuong`, theo CHỈ SỐ); ⌥-bấm một mốc ⇒ GỠ (`xoaMoc`).
       ③ dải chưa có mốc, đang chọn: kéo đường ngang ⇒ vặn núm `volume` tĩnh.
     Mỗi cú một bước undo; Escape huỷ trọn (kể cả mốc vừa đặt ở ①). */
  const docSoAmRef = React.useRef<HTMLDivElement>(null);
  const [docSoAmX, datDocSoAmX] = React.useState<number | null>(null);
  const pxMoiGiayKhoi = widthPx / Math.max(1e-6, music.duration);
  /** Ô số sống «−6.0 dB · 50%» — ghi `textContent` qua ref, cùng nếp ô số tỉa: không vẽ lại khối mỗi pixel. */
  const ghiDocSoAm = (giaTri: number, xPx: number) => {
    const el = docSoAmRef.current;
    if (el) {
      el.textContent = chuAmLuong(giaTri);
      el.style.left = `${leftPx + xPx}px`;
    }
  };
  /** Kéo ngang < ngưỡng này thì mốc KHÔNG đổi giây — tay run khi kéo dọc không được xê dịch mốc theo thời gian. */
  const NGUONG_KEO_NGANG_PX = 4;

  const handleThemMoc = (e: React.PointerEvent<HTMLElement>) => {
    const bang = e.currentTarget.querySelector<HTMLElement>('[data-audio-bangsong]');
    if (!bang) return;
    const r = bang.getBoundingClientRect();
    const zoom = uiZoomOf(bang);
    const x = Math.max(0, Math.min(widthPx, (e.clientX - r.left) / zoom));
    const y = (e.clientY - r.top) / zoom;
    const tSec = x / pxMoiGiayKhoi;
    /* BẤM TRÚNG ĐƯỜNG (± nửa dải bấm) ⇒ mốc mang ĐÚNG mức đường đang có (kiểu Premiere: thêm mốc trên đường
       không làm đường nhúc nhích); bấm chỗ khác trên băng ⇒ mức theo độ cao con trỏ. */
    const mucDuong = amLuongTai(music, tSec);
    const giaTri =
      Math.abs(y - yTrenBang(viTriCuaAmLuong(mucDuong), CAO_BANG_SONG_PX)) <= 4
        ? mucDuong
        : amLuongCuaViTri(viTriTuY(y, CAO_BANG_SONG_PX));
    setSelectedMusicTrackId(music.id);
    beginTransaction();
    const truoc = useStore.getState().musicTracks.find((m) => m.id === music.id)?.duongCong;
    datMoc(music.id, 'amLuong', tSec, giaTri);
    const sau = useStore.getState().musicTracks.find((m) => m.id === music.id);
    if (!sau || sau.duongCong === truoc) {
      // Hàng tiếng đang khoá (store từ chối) ⇒ không để lại một bước undo rỗng.
      cancelTransaction();
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    const ds = mocAmLuong(sau);
    const chiSo = ds.reduce((gan, d, i) => (Math.abs(d.tSec - tSec) < Math.abs(ds[gan].tSec - tSec) ? i : gan), 0);
    const goc = ds[chiSo];
    const yGoc = yTrenBang(viTriCuaAmLuong(goc.giaTri), CAO_BANG_SONG_PX);
    datDocSoAmX(x);
    beginPointerDrag(
      e,
      (dx, dy) => {
        const tMoi = goc.tSec + (Math.abs(dx) < NGUONG_KEO_NGANG_PX ? 0 : dx) / pxMoiGiayKhoi;
        const muc = amLuongCuaViTri(viTriTuY(yGoc + dy, CAO_BANG_SONG_PX));
        doiMocAmLuong(music.id, chiSo, tMoi, muc);
        ghiDocSoAm(muc, tMoi * pxMoiGiayKhoi);
      },
      (huy) => {
        datDocSoAmX(null);
        if (huy) cancelTransaction();
        else endTransaction();
      },
    );
  };

  const handleMocDown = (e: React.PointerEvent<HTMLElement>, chiSo: number) => {
    const goc = mocAmLuong(music)[chiSo];
    if (!goc || khoa) return;
    setSelectedMusicTrackId(music.id);
    if (e.altKey) {
      e.stopPropagation();
      e.preventDefault();
      xoaMoc(music.id, 'amLuong', goc.tSec);
      return;
    }
    const yGoc = yTrenBang(viTriCuaAmLuong(goc.giaTri), CAO_BANG_SONG_PX);
    datDocSoAmX(goc.tSec * pxMoiGiayKhoi);
    beginHistoryDrag(
      e,
      history,
      (dx, dy) => {
        const tMoi = goc.tSec + (Math.abs(dx) < NGUONG_KEO_NGANG_PX ? 0 : dx) / pxMoiGiayKhoi;
        const muc = amLuongCuaViTri(viTriTuY(yGoc + dy, CAO_BANG_SONG_PX));
        doiMocAmLuong(music.id, chiSo, tMoi, muc);
        ghiDocSoAm(muc, tMoi * pxMoiGiayKhoi);
      },
      () => datDocSoAmX(null),
    );
  };

  const handleDuongTinh = (e: React.PointerEvent<HTMLElement>) => {
    if (khoa) return;
    const yGoc = yTrenBang(viTriCuaAmLuong(music.volume), CAO_BANG_SONG_PX);
    const bang = e.currentTarget.closest<HTMLElement>('[data-audio-bangsong]');
    const r = bang?.getBoundingClientRect();
    const xBam = r ? Math.max(0, Math.min(widthPx, (e.clientX - r.left) / uiZoomOf(bang))) : 0;
    datDocSoAmX(xBam);
    beginHistoryDrag(
      e,
      history,
      (_dx, dy) => {
        const muc = amLuongCuaViTri(viTriTuY(yGoc + dy, CAO_BANG_SONG_PX));
        if (muc !== music.volume) patch({ volume: muc });
        ghiDocSoAm(muc, xBam);
      },
      () => datDocSoAmX(null),
    );
  };

  /** Gốc khối: ⌥-bấm trên BĂNG SÓNG là đặt mốc; mọi cú bấm khác vẫn là cầm-kéo dời dải như trước. */
  const handleGocDown = (e: React.PointerEvent<HTMLElement>) => {
    if (khoa) {
      setSelectedMusicTrackId(music.id);
      return;
    }
    if (e.altKey && e.button === 0 && (e.target as Element | null)?.closest?.('[data-audio-bangsong]')) {
      handleThemMoc(e);
      return;
    }
    handleMove(e);
  };
  const coMocAmLuong = coDuongAmLuong(music);
  const soMocAmLuong = coMocAmLuong ? mocAmLuong(music).length : 0;
  const phimAlt = formatShortcutChord('Alt');

  const sourceWindow = `${formatSecondsToTimecode(sourceOffsetSec)} - ${formatSecondsToTimecode(
    sourceOffsetSec + daiTrongFile,
  )}`;

  return (
    <>
    <div
      onPointerDown={handleGocDown}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        setSelectedMusicTrackId(music.id);
      }}
      /* CHUỘT PHẢI = cùng menu `•••`, mở tại con trỏ — lệnh của một dải (làm sạch giọng…) ở menu của chính nó. */
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setSelectedMusicTrackId(music.id);
        setMenuAt({ x: e.clientX, y: e.clientY });
      }}
      data-music-id={music.id}
      data-music-row={row}
      data-music-khoa={khoa ? '1' : undefined}
      /* DỌC THEO HÀNG, KHÔNG THEO LANE — cùng hình học `OverlayClip`, chỉ khác con số: mỗi hàng một khe
         `AUDIO_ROW_PX` (56 khối + 4 khe), hàng 0 bắt đầu ở 4px. Ở đúng MỘT hàng thì ba con số này (top 4, cao
         56, lane 64) trùng khít một lane `h-16` với khối `top-1 bottom-1` — «chưa ai tách tiếng thì không đổi
         một pixel nào», và gate ghim nó lại. */
      style={{
        left: `${leftPx}px`,
        width: `${widthPx}px`,
        top: `${AUDIO_ROW_PAD_PX + row * AUDIO_ROW_PX}px`,
        height: `${AUDIO_CLIP_PX}px`,
      }}
      // Lifted and un-outlined, with the selection border reserved on every clip, and `shadow-flat` at rest
      // AND when selected — the same reasoning as the overlay clip above, written there in full.
      /* KHÔNG có `px-2 py-1` ở khối: khối có đúng hai VÙNG và mỗi vùng tự lo đệm ngang của nó; đệm DỌC thì
         không được tồn tại — 4 px trên + 4 px dưới là 8 px lấy thẳng khỏi phần dành cho sóng. */
      className={`group absolute flex select-none flex-col overflow-hidden rounded-nub border border-transparent font-sans text-ink ${
        /* Hàng khoá: không con trỏ nắm — cùng luật thẻ lớp phủ (B-T2); khối chỉ chọn được. */
        khoa ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
      } ${
        isSelected
          ? 'z-20 border-brand bg-brand-tint shadow-flat'
          : 'z-10 bg-surface shadow-flat hover:bg-canvas'
      }`}
      title={[
        music.title,
        /* NÓI RÕ NÓ LÀ GÌ. Trên lane Audio một dải tiếng tách ra nằm cạnh những bed nhạc thật;
           tiêu đề `<tag> · AUDIO` phân biệt được bằng mắt, nhưng chỉ khi khối đủ rộng để hiện
           tiêu đề. Dòng này trả lời cả khi khối hẹp 40px. */
        laTieng
          ? t('The original sound of this clip, moved down here. The clip itself is muted.')
          : null,
        music.isMuted
          ? t('MUTED - it is neither previewed nor mixed into the clip. Plays {window} of the file when unmuted.', { window: sourceWindow })
          : coMocAmLuong
            /* Dải ĐANG CÓ MỐC thì núm tĩnh đã chết — in «80 %» ở đây là tooltip nói dối (HM-FC-28). */
            ? t('Plays {window} of the file, volume following {n} keyframes', { window: sourceWindow, n: soMocAmLuong })
            : t('Plays {window} of the file, at {volume}% volume', { window: sourceWindow, volume: Math.round(music.volume * 100) }),
        t('On the timeline at {time}', { time: formatSecondsToTimecode(music.startTime) }),
        /* Cùng luật với thẻ overlay: không có dòng «On clip …» — một dải nhạc là một làn độc lập, không phải tài
           sản của clip nằm dưới. Chỉ hai ca ĐỔI ĐIỀU GÌ ĐÓ mới được nói ra. */
        linkState === 'orphan'
          ? t('Not attached to a clip - it will not be exported')
          : linkState === 'moved' && linkageOn
            ? t('Moved off clip {owner} - still burned into the clips it overlaps, but it follows no clip when the timeline moves', { owner: ownerLabel ?? '' })
            : null,
        t('Drag to move, drag an edge to trim, Escape to cancel'),
        t('{key}-click the waveform to add a volume keyframe', { key: phimAlt }),
        /* LƯỢT TRÍCH TIẾNG — hai câu, hai tình trạng. Nó là một tiến trình ffmpeg chạy nền trên
           một file có thể nặng nửa GB, nên nó phải nói được mình đang chạy; và nếu nó hỏng thì
           dải VẪN phát được (nó vẫn trỏ vào file video), chỉ nặng — nên câu lỗi
           phải nói đúng chừng ấy, không doạ người dựng rằng dải đã chết. */
        tach?.pha === 'dang'
          ? t("Pulling this clip's sound out into its own light audio file, so the preview does not have to seek inside the video.")
          : tach?.pha === 'loi'
            ? t('The audio could not be pulled out, so this track still plays from the video file: {loi}', { loi: tach.loi ?? '' })
            : tach?.pha === 'huy'
              ? t('You stopped the detach, so this track still plays from the video file.')
              : null,
        dongGiongSach(t, music, lamSach?.pha),
        // TRẠNG THÁI DẢI SÓNG, nói bằng CHỮ chứ không chỉ bằng một dải mờ: dải mờ nói «chưa có» nhưng không nói
        // VÌ SAO. Bốn lý do, bốn câu — nếp §I-9 («mỗi nguyên nhân một màn hình»): người đọc phải biết mình đang
        // chờ một thứ sắp tới hay một thứ không bao giờ tới. Sóng vẽ xong thì không thêm dòng nào — lúc ấy chính
        // cái sóng là câu trả lời.
        songTuChoi === 'khong-tieng'
          ? t('This file has no audio track, so there is no waveform to draw.')
          : songTuChoi === 'qua-dai'
            ? t('No waveform in browser: this file is longer than 30 minutes.')
            : songTuChoi === 'qua-nang'
              ? t('No waveform: this file is over 1 GB, and reading it whole would stall the app.')
              : songTuChoi === 'chua-do'
                ? t('Reading the waveform...')
                : songHong
                  ? t('Could not read the waveform of this file')
                  : !baoHinh
                    ? t('Reading the waveform...')
                    : '',
      ]
        .filter(Boolean)
        .join('\n')}
    >
      {/* Cùng luật với lane overlay: vệt cam chỉ cho MỒ CÔI — bed MOVED vẫn được trộn vào những clip nó đè,
          chỉ mất tính kéo-theo. */}
      {linkState === 'orphan' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-1 bg-warn-ink" />
      )}

      {/* ═══════════════════════════════════════════════════════════════════════════════════
          VÙNG 1 — HÀNG THÔNG TIN
          ═══════════════════════════════════════════════════════════════════════════════════
          Hình và luật hiển thị ở `KhoiAudio.tsx`; ở đây chỉ nối dây. Nó KHÔNG đè lên sóng: hai VÙNG xếp dọc,
          không phải hai LỚP chồng nhau.

          THẺ HẸP DƯỚI 110px VẪN CÓ HÀNG NÀY, chỉ mất CHỮ (`hienChu={showCompact}`): glyph + loa + `•••` ở lại,
          và `•••` là cửa vào mọi thứ (kể cả nút xoá). */}
      <HangDauAudio
        caoPx={CAO_HANG_DAU_PX}
        /* Dải mang tốc độ nói ra tốc độ ngay trên khối — cùng nhãn `2×` mà thẻ clip đeo; bed nhạc
           thường giữ tiêu đề trần. */
        tieuDe={rateDai === 1 ? music.title : `${music.title} · ${nhanTocDo(rateDai)}`}
        laTieng={laTieng}
        hienChu={showCompact}
        hienChuDay={showDu}
        hienLoa={showLoa}
        cam={music.isMuted}
        onDoiCam={() => patch({ isMuted: !music.isMuted })}
        onMoMenu={moMenu}
        chanBam={(e) => e.stopPropagation()}
        khoa={khoa}
        giua={
          <>
            {/* HUY HIỆU «ĐANG TÁCH TIẾNG…» — bấm vào là HUỶ. Chỉ tồn tại trong lúc ffmpeg chạy,
                nên nó không cướp chỗ của ai cả. `h-3.5` để nó không đội hàng 14 px lên. */}
            {(tach?.pha === 'dang' || tach?.pha === 'loi' || tach?.pha === 'huy') && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (tach.pha === 'dang') huyTachTieng(music.id);
                  else thuLaiTachTieng(music.id);
                }}
                title={
                  tach.pha === 'dang'
                    ? t('Stop detaching the audio of this track')
                    : t('Try detaching the audio of this track again')
                }
                className={cn(
                  'h-3.5 shrink-0 whitespace-nowrap rounded-chip px-1 text-label-xs-lc',
                  tach.pha === 'dang'
                    ? 'animate-pulse bg-brand-tint text-brand'
                    : 'bg-warn-tint text-warn-ink',
                )}
              >
                {tach.pha === 'dang' ? t('Detaching audio...') : t('Detach audio again')}
              </button>
            )}
            <DauGiongSach music={music} />
            {/* Cùng luật hiển thị với thẻ overlay — `hienHuyHieuLink` (./linkage.ts). Cảnh
                báo MỒ CÔI («công không vào file nào») không bao giờ bị bề rộng cắt đi: một bed
                30 s ở zoom mặc định chỉ rộng 20 px, và chính ở đó nó cần nhất. */}
            {coHuyHieuLink && (
              <LinkBadge
                state={linkState}
                ownerLabel={ownerLabel}
                /* Hàng khoá: gắn clip là đổi chủ — store từ chối (`reattachAddIn`), nên huy hiệu TẮT (B-T2). */
                attachLabel={khoa ? null : attachToLabel}
                lyDoKhoa={khoa ? t('This track sits on a locked row. Unlock the row to edit it.') : null}
                compact={!showCompact}
                onAttach={onAttach}
              />
            )}
          </>
        }
      />

      {/* ═══════════════════════════════════════════════════════════════════════════════════
          VÙNG 2 — BĂNG SÓNG (waveform là NỘI DUNG CHÍNH của khối)
          ═══════════════════════════════════════════════════════════════════════════════════
          Cao đúng `CAO_BANG_SONG_PX` — xem khối hằng ở đầu file cho phép trừ hai lằn viền. Không
          một cái NÚT nào được đặt trong vùng này; ba thứ được phép ở đây và cả ba đều là HÌNH:
          sóng, con số độ dài, hai tay nắm fade. Cùng luật mà thẻ video đang giữ cho dải phim. */}
      <div
        data-audio-bangsong=""
        className="relative min-h-0 shrink-0"
        style={{ height: `${CAO_BANG_SONG_PX}px` }}
      >
        {/* DẢI SÓNG ÂM THẬT. `aria-hidden` + `pointer-events-none`: nó không bao giờ chặn một cú kéo hay một cú
            tỉa, và không bao giờ tới tai trình đọc màn hình như một dữ liệu nó không phải.

            Sóng phủ đến hai mép (`SONG_INSET_PX = 0`): trục thời gian của sóng dùng đúng bề rộng khối, không chừa
            lề trang trí làm mất đoạn âm ở đầu/cuối clip.

              · `kieu="lane"` — biên độ rõ, có center line: thân sóng 0,32 thay vì 0,18, và trục giữa mang chính
                màu sóng thay vì màu kẻ ô. Được phép đậm hơn dải đáy thẻ clip vì băng này không có hàng chữ tranh
                chỗ.
              · `fade` — vẽ fade LÊN waveform. Hai đường: BÓNG (biên độ thật trong file) và SỐNG (đã nhân fade);
                khe giữa chúng CHÍNH LÀ cái fade. `fadeInSec`/`fadeOutSec` đã đọc mặc định `?? 0` ở trên — hình
                không được hứa nhiều hơn tiếng. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 inset-y-0 z-0 overflow-hidden"
        >
          <SongVe
            bh={baoHinh}
            k0={latSong.k0}
            k1={latSong.k1}
            cam={music.isMuted}
            hong={songHong}
            kieu="lane"
            fade={{
              vaoSec: fadeInSec,
              raSec: fadeOutSec,
              daiGiay: music.duration,
              rongPx: widthPx,
            }}
          />
        </div>

        {/* ĐƯỜNG ÂM LƯỢNG + MỐC (HM-FC-28) — trên sóng (`z-10` > `z-0`), dưới con số độ dài (`z-20`) và hai tay
            nắm fade (`z-40`); mốc ◆ `z-[41]` thắng tay nắm fade ở chỗ chồng nhau (fade còn menu số ở `•••`,
            mốc thì không có cửa nào khác trên thước). */}
        <DuongAmLuong
          dai={music}
          rongPx={widthPx}
          caoPx={CAO_BANG_SONG_PX}
          cuaSoTraiPx={viewLeftPx - leftPx}
          cuaSoRongPx={viewWidthPx}
          /* Hàng khoá: không dải núm bấm được (dải ấy chỉ vẽ khi «đang chọn»); mốc vẫn vẽ để đọc. */
          dangChon={isSelected && !khoa}
          cam={music.isMuted}
          onMocDown={handleMocDown}
          onDuongDown={handleDuongTinh}
        />

        {/* CON SỐ ĐỘ DÀI — góc phải dưới, đúng chỗ mockup đặt nó. Chỉ từ bậc «đủ chữ»: dưới 110px
            nó phủ kín cả băng sóng, và một con số che mất thứ nó đang đo là một cú đổi tồi. */}
        {showCompact && <NhanDoDaiAudio giay={music.duration} />}

        {/* TAY NẮM FADE — TRÊN TRỤC GIỮA băng sóng, hiện khi rê chuột hoặc đang chọn. Neo vào BĂNG SÓNG vì thứ
            chúng chỉnh là cái dốc VẼ TRÊN sóng, và đáy khối phải trống cho con số độ dài (hai vật thể chồng nhau
            ở góc phải dưới thì tay nắm fade-ra không nắm được). `size-3` + `rounded-nub` (dấu 12–16 px phải đọc
            ra là VUÔNG — LUẬT-GIAO-DIỆN), `bg-brand`, `role="slider"` với `aria-valuenow`.
            `check:cut:hlnhac §A` kéo THẬT vào hai nút này.

            `TayNamFade` phải BẤM ĐƯỢC trên hai cột tỉa ở hai đầu khối (đo bằng `elementFromPoint`):
              (1) `z-40`, không phải `z-30` bằng cột tỉa — hoà z thì ai thắng là do THỨ TỰ DOM, thứ còn đổi;
              (2) mốc là MÉP TRONG của núm, không phải TÂM (`-translate-x-1/2`): khối `overflow-hidden` nên ở
                  fade = 0 núm neo tâm chỉ còn 56 % bề ngang trong khối; mép trong không có nửa nào để mất.
            Vùng bấm 8 px của hai cột tỉa KHÔNG bị bóp; chúng chỉ nhường 12 px ở hai góc TRÊN. */}
        {!khoa && (<>
        <TayNamFade
          ben="vao" giay={fadeInSec} pps={pixelsPerSecond} daiGiay={music.duration}
          ten={music.title} dangChon={isSelected} onPointerDown={handleFadeIn}
          nhan={t('Fade in for {name}', { name: music.title })}
          tieuDe={t('Fade in {seconds}s - drag to change', { seconds: fadeInSec.toFixed(2) })}
        />
        <TayNamFade
          ben="ra" giay={fadeOutSec} pps={pixelsPerSecond} daiGiay={music.duration}
          ten={music.title} dangChon={isSelected} onPointerDown={handleFadeOut}
          nhan={t('Fade out for {name}', { name: music.title })}
          tieuDe={t('Fade out {seconds}s - drag to change', { seconds: fadeOutSec.toFixed(2) })}
        />
        </>)}
      </div>

      {/* A muted bed is silent in the preview AND skipped by the exporter, which reports it on the row; the
          lane must say so too, or it draws identically to an audible one reading "50%". Phủ CẢ khối (kể cả
          hàng đầu) và đứng dưới hàng đầu (`z-10` < `z-20`): vệt sọc là một mặt nền, không phải một lớp che chữ. */}
      {music.isMuted && (
        <div
          className="pointer-events-none absolute inset-0 z-10 bg-ink/5"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(16,24,40,0.10) 0 5px, transparent 5px 10px)',
          }}
        />
      )}

      {/* ═══ TAY NẮM TỈA HAI ĐẦU ══════════════════════════════════════════════
          CÙNG KHUÔN VỚI THẺ VIDEO, không phát minh cái thứ hai: một CỘT BẤM trong suốt cao trọn khối, và bên
          trong nó một vạch 3 px hiện khi rê chuột hoặc khi khối đang chọn — không tô vạch thường trực (hai vạch
          xám ở hai đầu MỌI dải là nhiễu thị giác, và ở khối hẹp 40 px chúng ăn 40 % bề ngang).

          VÙNG BẤM: `w-2` (8 px) và `z-30`. Bóp vùng bấm theo nét vẽ là biến một dải hẹp thành một dải không
          tỉa được — bài học ở tay nắm của thẻ video. */}
      {!khoa && (<>
      <div
        onPointerDown={handleTrimLeft}
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute bottom-0 left-0 top-0 z-30 flex w-2 cursor-ew-resize items-center justify-center rounded-l-nub"
        title={t('Drag to skip further into the music file before it starts playing')}
      >
        <span
          aria-hidden="true"
          className={`h-4 w-[3px] rounded-control transition-opacity ${
            isSelected ? 'bg-brand-ink opacity-100' : 'bg-ink-mute opacity-0 group-hover:opacity-100'
          }`}
        />
      </div>
      <div
        onPointerDown={handleTrimRight}
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute bottom-0 right-0 top-0 z-30 flex w-2 cursor-ew-resize items-center justify-center rounded-r-nub"
        title={t('Drag to change how much of the music file plays')}
      >
        <span
          aria-hidden="true"
          className={`h-4 w-[3px] rounded-control transition-opacity ${
            isSelected ? 'bg-brand-ink opacity-100' : 'bg-ink-mute opacity-0 group-hover:opacity-100'
          }`}
        />
      </div>
      </>)}
    </div>
    {/* Ô số sống, đặt NGOÀI thẻ, ngay trên hàng của nó (tràn vào lane Video như readout của clip). */}
    {dangTrim && (
      <div
        ref={readoutRef}
        className={LOP_READOUT_TRIM}
        style={{ left: `${leftPx}px`, top: `${AUDIO_ROW_PAD_PX + row * AUDIO_ROW_PX - 4}px`, transform: 'translateY(-100%)' }}
      >
        {chuReadoutTrim(t, music.startTime, music.duration, music.duration)}
      </div>
    )}
    {/* Ô số sống của cú kéo âm lượng — cùng khuôn ô số tỉa, đứng trên khối ngay trên chỗ con trỏ. */}
    {docSoAmX !== null && (
      <div
        ref={docSoAmRef}
        data-am-luong-doc-so=""
        className={LOP_READOUT_TRIM}
        style={{ left: `${leftPx + docSoAmX}px`, top: `${AUDIO_ROW_PAD_PX + row * AUDIO_ROW_PX - 4}px`, transform: 'translate(-50%, -100%)' }}
      />
    )}

    {/* ══ MENU `•••` — HAI MENU SỐ FADE, TẮT TIẾNG, XOÁ ═══════════════════════════════════════
        Đường CHÍNH để đặt fade là menu số (drop-down nhập số, không phải cầm núm kéo) — cùng `<Select>`, cùng
        năm nấc `FADE_LADDER`, cùng luật vô hiệu hoá, cùng `data-nhac-fade-menu`; hai tay nắm kéo trên băng
        sóng là cho số lẻ ngoài thang. Nằm trong menu thì không ăn chỗ dành cho sóng.

        «VỪA» ĐƯỢC ĐO TRÊN DẢI TRỪ ĐI FADE BÊN KIA — đo riêng từng cái là cách một bed 5 s nhận được In 3 s +
        Out 3 s, hai dốc chồng nhau và bed không bao giờ lên hết âm lượng; đúng cái bẫy `fitFadePair` chặn.

        `<Select>` KHÔNG mang `data-menu-item`, nên bộ điều hướng ↑/↓ của `ContextMenu` bỏ qua nó và chỉ chạy
        giữa ba dòng nút — đúng: mũi tên trong một ô chọn đang mở là việc của trình duyệt. */}
    {menuAt && (
      <ContextMenu
        x={menuAt.x}
        y={menuAt.y}
        width={224}
        label={music.title}
        onDismiss={() => setMenuAt(null)}
      >
        <div className="flex items-center gap-1.5 px-2 py-1 text-caption text-ink-soft">
          <SlidersHorizontal className="size-3.5 shrink-0 text-brand" />
          <span className="shrink-0">{t('In:')}</span>
          <Select
            size="sm"
            mono
            value={fadeInSec}
            wrapperClassName="w-auto shrink-0"
            className="h-control-micro cursor-pointer rounded-chip border-transparent bg-surface pl-1 pr-6 text-ink"
            onChange={(e) => patch({ fadeInSec: parseFloat(e.target.value) })}
            disabled={khoa}
            data-nhac-fade-menu="in"
            aria-label={t('Fade in for {name}', { name: music.title })}
            title={t('How long the music takes to reach full volume')}
          >
            {/* THANG ĐỘNG — xem `thangFade` ở `songKhoi.ts`. Cú kéo bắt theo bước 0,25 s
                nên nó đẻ ra những số KHÔNG có trên thang năm nấc; một `<select>` được điều
                khiển mà `value` không khớp `<option>` nào thì WebKit rơi về mục đầu, tức ô
                này in «0.0s» trong khi dữ liệu đã ghi đúng 1,25. Chèn đúng
                một mục — giá trị đang có — là đủ, và `disabled` phải CHỪA nó ra: một mục bị
                vô hiệu vẫn hiện được, nhưng chừa ra thì người dựng còn chọn lại được nó sau
                khi lỡ chọn nấc khác. */}
            {thangFade(FADE_LADDER, fadeInSec).map((sec) => (
              <option
                key={sec}
                value={sec}
                disabled={sec > music.duration - fadeOutSec && Math.abs(sec - fadeInSec) > FADE_KHOP_EPS}
              >
                {nhanFade(sec)}
              </option>
            ))}
          </Select>
          <span className="ml-auto shrink-0">{t('Out:')}</span>
          <Select
            size="sm"
            mono
            value={fadeOutSec}
            wrapperClassName="w-auto shrink-0"
            className="h-control-micro cursor-pointer rounded-chip border-transparent bg-surface pl-1 pr-6 text-ink"
            onChange={(e) => patch({ fadeOutSec: parseFloat(e.target.value) })}
            disabled={khoa}
            data-nhac-fade-menu="out"
            aria-label={t('Fade out for {name}', { name: music.title })}
            title={t('How long the music takes to fade to silence at the end')}
          >
            {/* THANG ĐỘNG — xem `thangFade` ở `songKhoi.ts`. Cú kéo bắt theo bước 0,25 s
                nên nó đẻ ra những số KHÔNG có trên thang năm nấc; một `<select>` được điều
                khiển mà `value` không khớp `<option>` nào thì WebKit rơi về mục đầu, tức ô
                này in «0.0s» trong khi dữ liệu đã ghi đúng 1,25. Chèn đúng
                một mục — giá trị đang có — là đủ, và `disabled` phải CHỪA nó ra: một mục bị
                vô hiệu vẫn hiện được, nhưng chừa ra thì người dựng còn chọn lại được nó sau
                khi lỡ chọn nấc khác. */}
            {thangFade(FADE_LADDER, fadeOutSec).map((sec) => (
              <option
                key={sec}
                value={sec}
                disabled={sec > music.duration - fadeInSec && Math.abs(sec - fadeOutSec) > FADE_KHOP_EPS}
              >
                {nhanFade(sec)}
              </option>
            ))}
          </Select>
        </div>
        <Divider />
        <ContextMenuItem
          disabled={khoa}
          onSelect={() => {
            patch({ isMuted: !music.isMuted });
            setMenuAt(null);
          }}
        >
          {music.isMuted ? <Volume2 className="size-3.5 text-brand" /> : <VolumeX className="size-3.5 text-brand" />}
          {music.isMuted ? t('Unmute this track') : t('Mute this track')}
        </ContextMenuItem>
        {/* Hàng khoá: không lệnh sửa nào của menu ăn (store chặn) — giọng sạch không hiện, các dòng còn lại TẮT. */}
        {!khoa && <MucMenuGiongSach music={music} dong={() => setMenuAt(null)} />}
        {/* GỠ MỌI MỐC ÂM LƯỢNG (HM-FC-28) — chỉ khi có. Dải về núm tĩnh `volume` (giá trị trước mốc đầu tiên). */}
        {coMocAmLuong && (
          <ContextMenuItem
            disabled={khoa}
            data-am-luong-go-het=""
            onSelect={() => {
              patch({ duongCong: undefined });
              setMenuAt(null);
            }}
          >
            <Diamond className="size-3.5 text-brand" />
            {t('Remove {n} volume keyframes', { n: soMocAmLuong })}
          </ContextMenuItem>
        )}
        <ContextMenuItem
          disabled={khoa}
          data-nhac-menu-xoa=""
          onSelect={() => {
            setMenuAt(null);
            deleteMusicTrack(music.id);
          }}
          className="text-danger hover:bg-danger-tint focus-visible:bg-danger-tint"
        >
          <Trash2 className="size-3.5" />
          {t('Delete this track')}
        </ContextMenuItem>
      </ContextMenu>
    )}
    </>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Subtitle lane item
// ─────────────────────────────────────────────────────────────────────────────

/**
 * HÌNH HỌC HÀNG PHỤ ĐỀ — một hàng, và một hàng là đủ.
 *
 * Khác lane Overlay và lane Audio ở chỗ KHÔNG cần xếp hàng: hai cue của cùng một clip không bao
 * giờ chồng mốc (whisper xuất tuần tự, `docSrt` giữ nguyên thứ tự), và hai clip khác nhau chiếm
 * hai quãng khác nhau trên thước. Dựng cả bộ máy `xepHangAmThanh` cho một hàng luôn-là-một là
 * thêm một chỗ để sai mà không mua được gì.
 *
 * 24 + 8 = 32 px, ĐÚNG bằng dải nhãn rỗng của hai lane kia (`LANE_EMPTY_H` ở `laneMetrics.ts`) —
 * hàng phụ đề vì thế không bao giờ đắt hơn một lane đang thu mình.
 */
const PHU_DE_O_PX = 24;
const PHU_DE_LANE_PX = PHU_DE_O_PX + 8;

/**
 * Bề rộng tay nắm hai mép — 6px, HẸP HƠN 8px của overlay/nhạc, và có lý do đo được.
 *
 * Ô phụ đề cao 24px chứ không phải 40px, nên tay nắm 8px chiếm tới hai phần ba một câu 24px và
 * gần như không còn chỗ nào để nắm mà KÉO CẢ Ô. 6px vẫn trên ngưỡng chuột với tới được (nó là
 * `w-1.5`, đúng lưới 4px của app khi tính cả viền), mà chừa lại thân ô.
 */
const PHU_DE_TAY_PX = 6;

/**
 * Dưới bề rộng này thì KHÔNG vẽ tay nắm nữa — chỉ còn kéo cả ô.
 *
 * Hai tay nắm 6px + một thân đủ để nắm = 18px. Hẹp hơn thế thì hai tay nắm phủ kín cả ô và cú
 * «kéo cả ô» biến mất hoàn toàn — tức là ở mức zoom rộng (một cue 0,4 giây rộng chưa tới 1px, xem
 * SÀN 2px bên dưới) người dựng mất luôn cái cử chỉ chính. Muốn co giãn một câu ngắn thì phóng to; đó
 * cũng đúng cách CapCut buộc người dùng làm.
 */
const PHU_DE_HIEN_TAY_PX = 18;

/**
 * MỘT Ô PHỤ ĐỀ — kéo cả ô để dời câu, kéo hai mép để câu hiện lâu hơn hay ngắn lại.
 *
 * Xuất khẩu (không chỉ dùng nội bộ) để gate `check:cut:phude:nung` khối R gắn nó vào jsdom với
 * một `pixelsPerSecond` BIẾT TRƯỚC. Mount cả `<Timeline>` thì pps do bề rộng khung cửa quyết
 * định, mà jsdom trả bề rộng 0 — một cú kéo 40px sẽ ra một con số không kiểm được. Cùng nếp mà
 * `verify-tach-tieng.ts` §7 đã dùng cho `SegmentCard`. Nó vẫn là một COMPONENT nên Fast Refresh
 * không phiền (bài học `laneMetrics.ts` là về export NON-component).
 *
 * BA THỨ CHỤP MỘT LẦN LÚC NẮM, không đọc lại giữa cú kéo — hợp đồng ĐỊA CHỈ TUYỆT ĐỐI của
 * `beginPointerDrag`: mỗi `pointermove` tính ra một vị trí tuyệt đối từ giá trị gốc, không cộng
 * dồn delta. Đọc lại `cue` giữa chừng là mỗi khung hình lại lấy mốc VỪA GHI làm
 * gốc ⇒ cú kéo tăng tốc theo cấp số nhân, và Escape không còn chỗ nào để quay về.
 */
export const PhuDeChip = React.memo(function PhuDeChip({
  o,
  pixelsPerSecond,
  isSelected,
  onPick,
}: {
  o: OPhuDe;
  pixelsPerSecond: number;
  isSelected: boolean;
  onPick: () => void;
}) {
  const t = useT();
  const { updateSegment, setSelectedSegmentId, setSnapGuide, beginTransaction, endTransaction, cancelTransaction } =
    useStore(
      useShallow((s) => ({
        updateSegment: s.updateSegment,
        setSelectedSegmentId: s.setSelectedSegmentId,
        setSnapGuide: s.setSnapGuide,
        beginTransaction: s.beginHistoryTransaction,
        endTransaction: s.endHistoryTransaction,
        cancelTransaction: s.cancelHistoryTransaction,
      })),
    );

  const history = { begin: beginTransaction, end: endTransaction, cancel: cancelTransaction };
  const left = o.batDau * pixelsPerSecond;
  /* SÀN 2px BỀ NGANG. Ở mức zoom mặc định một cue 0,4 giây rộng chưa tới một pixel và biến mất —
     mà «có chữ ở đây» là chính cái lane này sinh ra để nói. Thà một vạch mảnh còn hơn không có
     gì; bề ngang thật vẫn đúng ngay khi phóng to. */
  const width = Math.max(2, (o.ketThuc - o.batDau) * pixelsPerSecond);
  const hienTay = width >= PHU_DE_HIEN_TAY_PX;
  // Cùng nam châm, cùng ngưỡng PIXEL với ba lane kia — xem `SNAP_THRESHOLD_PX`.
  const snapThresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;

  /**
   * Cú kéo vừa rồi có thật sự DI CHUYỂN không — để `click` sau đó biết có nên nhảy đầu đọc.
   *
   * Trình duyệt vẫn bắn `click` sau một cú kéo (pointerdown và pointerup cùng một phần tử nhờ
   * pointer capture). Không có cờ này thì mỗi lần kéo xong một câu, đầu đọc lại nhảy tới
   * mốc CŨ đã đóng băng trong closure — hình giật một cái, không ai hiểu vì sao.
   */
  const daKeo = useRef(false);

  /**
   * Trạng thái lúc NẮM: băng phụ đề gốc, cue gốc, và bộ mốc nam châm.
   *
   * Đọc qua `getState()` chứ không đăng ký — y hệt `collectSnapEdges`: đăng ký `segments` ở đây
   * là kéo cả lane phụ đề vào vòng vẽ khi phát.
   *
   * `collectSnapEdges(o.key)` chứ không phải `(o.segmentId)`: khoá ô («c1:3») không bao giờ trùng
   * một id clip nào, nên KHÔNG loại trừ gì cả — và đó là chủ ý. Hai mép của CHÍNH clip chủ là
   * nam châm quan trọng nhất của hàng phụ đề («cho câu này bắt đầu đúng lúc clip bắt đầu»); loại
   * clip chủ ra là vứt đúng cái mốc cần nhất.
   */
  const nam = () => {
    /* CHỌN CLIP NGAY LÚC NẮM, chưa cần thả. Panel «Phụ đề» ở cột phải đọc `selectedSegmentId`;
       không chọn thì kéo một câu của clip 7 mà bảng bên kia vẫn đang hiện clip 3. Chỉ chọn
       clip, KHÔNG dời đầu đọc — đầu đọc là một mốc nam châm (`collectSnapEdges`), dời nó tới đúng
       mốc mình sắp kéo là tự dựng một nam châm ngay tại chỗ xuất phát. Đầu đọc chỉ đi khi cú bấm
       KHÔNG phải một cú kéo (xem `daKeo`). */
    setSelectedSegmentId(o.segmentId);
    const seg = useStore.getState().segments.find((s) => s.id === o.segmentId);
    const bang = seg?.subtitles;
    const cue = bang?.cues[o.chiSo];
    if (!bang || !cue) return null;
    return { bang, cue, edges: collectSnapEdges(o.key, pixelsPerSecond) };
  };

  /* MỘT CỬA GHI DUY NHẤT, và nó là `updateSegment` — không phải một setter phụ đề riêng.
     Vì sao quan trọng: phụ đề là TRƯỜNG CỦA CLIP (`VideoSegment.subtitles`), nên đi qua cửa này
     là tự động được ba thứ mà một cửa mới sẽ phải làm lại từ đầu và sẽ quên:
       · LƯU VÀO DỰ ÁN — `projectSchema.docBangPhuDe` đã đọc/ghi trường ấy;
       · VÀO CON DẤU Ô 13 — `digestPhuDe` băm `batDau`/`ketThuc` tới hai chữ số thập phân, nên
         kéo tay xong là clip stale và nút render sáng lên đúng lúc;
       · HOÀN TÁC — `recordHistory` gộp theo khoá `update:<id>`, và `beginHistoryDrag` bọc cả cú
         kéo trong MỘT transaction ⇒ một mục Undo cho một cú kéo, không phải sáu mươi. */
  const ghi = (bang: NonNullable<VideoSegment['subtitles']>, cues: CuePhuDe[]) => {
    updateSegment(o.segmentId, { subtitles: { ...bang, cues } });
  };

  const keoCaO = (e: React.PointerEvent<HTMLElement>) => {
    const g = nam();
    if (!g) return;
    daKeo.current = false;
    const { bang, cue, edges } = g;
    // Bề rộng ô TRÊN THƯỚC — mốc cue là giờ nguồn, nên câu dài `ketThuc − batDau` chiếm `/ rate` giây thước.
    const daiThuoc = thuocTuCue(0, o.rate, cue.ketThuc) - thuocTuCue(0, o.rate, cue.batDau);

    beginHistoryDrag(e, history, (offsetPx) => {
      if (offsetPx !== 0) daKeo.current = true;
      /* HÚT Ở HỆ TIMELINE rồi mới đổi về hệ cue. Bộ mốc nam châm (mép clip, mép overlay, mép bed, đầu đọc, gốc
         thước) toàn là mốc TIMELINE; hút ở hệ clip là so một quả táo với một quả cam và ô sẽ dính vào những chỗ
         vô nghĩa. Đổi trục qua `thuocTuCue`/`cueTuThuoc`: cue là giờ NGUỒN, clip 2× kéo 1 s thước là dời câu
         2 s trong băng. */
      const deXuat = thuocTuCue(o.dauClip, o.rate, cue.batDau) + offsetPx / pixelsPerSecond;
      const hut = snapItem(deXuat, daiThuoc, edges, snapThresholdSec);
      const cues = keoOPhuDe(bang.cues, o.chiSo, cueTuThuoc(o.dauClip, o.rate, hut.start), o.daiClip);
      setSnapGuide(guideIfLanded(thuocTuCue(o.dauClip, o.rate, cues[o.chiSo].batDau), hut.start, hut.guideSec));
      ghi(bang, cues);
    });
  };

  const keoMep = (mep: 'dau' | 'cuoi') => (e: React.PointerEvent<HTMLElement>) => {
    const g = nam();
    if (!g) return;
    daKeo.current = false;
    const { bang, cue, edges } = g;
    const goc = mep === 'dau' ? cue.batDau : cue.ketThuc;

    beginHistoryDrag(e, history, (offsetPx) => {
      if (offsetPx !== 0) daKeo.current = true;
      const hut = snapEdge(thuocTuCue(o.dauClip, o.rate, goc) + offsetPx / pixelsPerSecond, edges, snapThresholdSec);
      const cues = coGianOPhuDe(bang.cues, o.chiSo, mep, cueTuThuoc(o.dauClip, o.rate, hut.value), o.daiClip);
      const thuc = mep === 'dau' ? cues[o.chiSo].batDau : cues[o.chiSo].ketThuc;
      setSnapGuide(guideIfLanded(thuocTuCue(o.dauClip, o.rate, thuc), hut.value, hut.guideSec));
      ghi(bang, cues);
    });
  };

  return (
    <div
      data-phu-de-o={o.key}
      onPointerDown={keoCaO}
      // Bộ scrub của khung cuộn nghe `mousedown`; chặn ở đây, không thì nắm một câu là kéo luôn
      // cả đầu đọc — đúng cái bẫy mà `OverlayClip` đã ghi.
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        // Kéo xong KHÔNG nhảy đầu đọc — xem `daKeo`.
        if (!daKeo.current) onPick();
      }}
      style={{ left, width, height: PHU_DE_O_PX, top: 4 }}
      /* `shadow-flat` ở mọi trạng thái — luật CHUNG của cả ba lane, lý lẽ đầy đủ nằm ở khối chú
         thích của `OverlayClip`. Chữ `truncate` chứ không xuống hàng: ô cao 24px. */
      className={`absolute flex cursor-grab select-none items-center overflow-hidden rounded-chip px-1.5 text-left text-label-xs shadow-flat active:cursor-grabbing ${
        isSelected ? 'bg-brand text-on-brand' : 'bg-surface text-ink-soft hover:bg-canvas'
      }`}
      title={[
        o.chu,
        t('Drag to move this line, drag an edge to change how long it shows'),
      ].join('\n')}
    >
      {hienTay && (
        <div
          onPointerDown={keoMep('dau')}
          onMouseDown={(e) => e.stopPropagation()}
          data-phu-de-mep="dau"
          style={{ width: PHU_DE_TAY_PX }}
          className="absolute left-0 top-0 bottom-0 z-30 cursor-ew-resize rounded-l-chip bg-hairline hover:bg-brand"
          title={t('Drag to change when this line appears')}
        />
      )}
      <span className="truncate">{o.chu}</span>
      {hienTay && (
        <div
          onPointerDown={keoMep('cuoi')}
          onMouseDown={(e) => e.stopPropagation()}
          data-phu-de-mep="cuoi"
          style={{ width: PHU_DE_TAY_PX }}
          className="absolute right-0 top-0 bottom-0 z-30 cursor-ew-resize rounded-r-chip bg-hairline hover:bg-brand"
          title={t('Drag to change when this line disappears')}
        />
      )}
    </div>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Picking add-in media
// ─────────────────────────────────────────────────────────────────────────────

/** Placed length for an audio file whose real length could not be read. Draggable, and labelled. */
const UNMEASURED_MUSIC_SEC = 30;

/** How long an image overlay is placed for, matching what CapCut drops in. */
const DEFAULT_IMAGE_OVERLAY_SEC = 5;
const DEFAULT_TEXT_OVERLAY_SEC = 4;
/* B-ROLL chưa đo được độ dài. Khác hai hằng trên: đây là ĐƯỜNG LUI, không phải mặc
   định — đường chính là độ dài thật của file. Xem `handleAddBroll`. */
const DEFAULT_BROLL_SEC = 5;

/* Độ dài file âm thanh đo bằng `doDoDaiAmThanh` (`services/doDaiAmThanh.ts`) — bảng «Nhạc» (nút Thay
   nhạc) dùng chung một phép đo, không chép thành hai bản. */

/** True when the picked file really decodes as an image. An overlay nobody can see is not one. */
function probeImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = new Image();
    probe.onload = () => resolve(true);
    probe.onerror = () => resolve(false);
    probe.src = url;
  });
}

/**
 * Said the same way in all three places an add-in can land on nothing, so the operator learns one rule
 * instead of three phrasings of it. It names the badge on the item, which is the fix — and that badge
 * renders at every zoom level, so the instruction can actually be followed. Nhãn chip là `t('No clip')`
 * («Không có clip»); câu này và hai ghi chú của kế hoạch xuất (`mediaExportService`) phải dùng đúng chữ
 * trên thẻ.
 */
const ORPHAN_NOTICE =
  'Added over a gap, so it is not attached to any clip and will not be exported. Drag it onto a clip and click the amber "No clip" chip on it.';

/** Đặt lên thanh master — sự thật là «chưa có clip để nung», không phải «khe trống». */
const MASTER_NOTICE =
  'Placed on the master bar. It will be burned into the clips you cut from it - split or trim the master to make them.';

/** Tauri rejects with plain strings at least as often as with `Error`s. */
function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' && error.trim() ? error : translate(getLang(), 'unknown error');
}

// ─────────────────────────────────────────────────────────────────────────────
// Timeline
// ─────────────────────────────────────────────────────────────────────────────

/* ── TAY CẦM CHUYỂN CẢNH TẠI MỐI NỐI ──
   Ba cử chỉ, và không cái nào lấn cử chỉ đã có:
     · CHƯA có chuyển cảnh ⇒ một chấm mờ; BẤM = thêm `fade` 0,5 s (kẹp vào trần mối nối);
     · ĐÃ có ⇒ một viên thuốc ghi số giây; KÉO NGANG = đổi độ dài, MỘT bước undo cho cả cú kéo;
     · BẤM ĐÔI = gỡ chuyển cảnh.
   KHÔNG tự mở bảng chọn KIỂU: tám preset vẫn chọn ở bảng thuộc tính clip, nơi có tên đầy đủ. Tay cầm trả
   lời đúng câu «dài bao nhiêu» — câu duy nhất chỉ nói được bằng tay.
   Đứng SÁT MÉP TRÊN lane (`top-1.5`), KHÔNG giữa lane: giữa lane là chỗ của tay cầm TRIM hai thẻ hai bên,
   và một cái nút đè lên đó là đổi một cử chỉ cũ lấy một cử chỉ mới. */
function TayCamMoiNoi({ moiNoi, pixelsPerSecond }: { moiNoi: MoiNoi; pixelsPerSecond: number }) {
  const t = useT();
  const setSegmentTransition = useStore((s) => s.setSegmentTransition);
  const beginTransaction = useStore((s) => s.beginHistoryTransaction);
  const endTransaction = useStore((s) => s.endHistoryTransaction);
  const keoRef = useRef<{ x0: number; giay0: number } | null>(null);

  const coChuyenCanh = moiNoi.kieu !== null;
  const nhan = coChuyenCanh ? `${Number(moiNoi.giayChuyenCanh.toFixed(2))}s` : '';

  return (
    <button
      type="button"
      data-moi-noi={moiNoi.aId}
      data-moi-noi-giay={coChuyenCanh ? String(moiNoi.giayChuyenCanh) : undefined}
      title={
        coChuyenCanh
          ? t('Transition {sec} — drag to change how long it is, double-click to remove it.', { sec: nhan })
          : t('No transition at this join — click to blend the two clips.')
      }
      aria-label={t('Transition at this join')}
      className={cn(
        'absolute top-1.5 z-40 -translate-x-1/2 rounded-full border border-hairline text-label-xs-lc',
        coChuyenCanh
          ? 'cursor-ew-resize bg-brand px-2 py-0.5 text-on-brand'
          : 'size-4 cursor-pointer bg-surface text-ink-mute opacity-60 hover:opacity-100',
      )}
      style={{ left: moiNoi.giay * pixelsPerSecond }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (coChuyenCanh) setSegmentTransition(moiNoi.aId, null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (coChuyenCanh) return;
        setSegmentTransition(moiNoi.aId, {
          kieu: KIEU_CHUYEN_CANH_MAC_DINH,
          giay: Math.min(moiNoi.tranGiay, GIAY_CHUYEN_CANH_MAC_DINH),
        });
      }}
      onPointerDown={(e) => {
        if (!coChuyenCanh) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        keoRef.current = { x0: e.clientX, giay0: moiNoi.giayChuyenCanh };
        /* MỘT BƯỚC UNDO CHO CẢ CÚ KÉO. `setSegmentTransition` tự gộp trong 900 ms, nhưng một cú
           kéo dài hơn thế sẽ đẻ hai bước — giao dịch đóng cửa ấy lại hẳn. */
        beginTransaction('Set transition');
      }}
      onPointerMove={(e) => {
        const keo = keoRef.current;
        if (!keo) return;
        e.stopPropagation();
        const giay = keo.giay0 + (e.clientX - keo.x0) / pixelsPerSecond;
        setSegmentTransition(moiNoi.aId, {
          kieu: moiNoi.kieu ?? KIEU_CHUYEN_CANH_MAC_DINH,
          giay: Math.min(moiNoi.tranGiay, Math.max(0.1, Math.round(giay * 100) / 100)),
        });
      }}
      onPointerUp={(e) => {
        if (!keoRef.current) return;
        e.stopPropagation();
        keoRef.current = null;
        endTransaction();
      }}
    >
      {nhan}
    </button>
  );
}

/**
 * BADGE ĐẾM CỦA MỘT LÀN — số món trên làn hiện dạng badge nhỏ, cùng một hình dạng cho mọi làn, để cột nhãn
 * trả lời được «làn này đang có mấy món» ở mọi dòng.
 *
 * `neutral` chứ không `blue`: chip Video mang nghĩa «bấy nhiêu FILE sẽ ra lò» — một con số của kết quả
 * xuất, đáng một màu. Các con số này chỉ đếm món đang nằm trên làn, tức chú thích của chính cái nhãn bên
 * cạnh; tô nhấn cả ba là làm rỗng nghĩa của cái được tô. `text-mono-sm` + `tabular-nums` của token: 9 → 10
 * không làm nhãn bên trái nhích.
 */
function DemLan({ n }: { n: number }) {
  return (
    <Chip size="micro" shape="square" tone="neutral" className="shrink-0 text-mono-sm">
      {n}
    </Chip>
  );
}

export const Timeline: React.FC = () => {
  const t = useT();
  const timelineRef = useRef<HTMLDivElement>(null);
  const overlayMenuRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isOverlayMenuOpen, setIsOverlayMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** A native picker is modal to the shell but not to React; without this a double-click opens two. */
  const [isPicking, setIsPicking] = useState(false);
  /** Menu «+» của lane Audio (Tệp âm thanh… · Giọng đọc AI…) mở ở mép dưới nút — HM-AI-21. */
  const [menuThemAm, setMenuThemAm] = useState<{ x: number; y: number } | null>(null);
  const [moGiongDoc, setMoGiongDoc] = useState(false);

  /** Scroll position and width of the visible window, used to virtualise ticks and clips. */
  const [view, setView] = useState({ left: 0, width: 0 });

  // Narrow selectors, one field each. A bare `useStore()` subscribes to the entire state object, and since
  // every `set()` produces a new object it would re-render this component — every card and hundreds of
  // ruler ticks — on every playback tick.
  const segments = useStore((s) => s.segments);
  const overlays = useStore((s) => s.overlays);
  const tracks = useStore((s) => s.tracks);
  const musicTracks = useStore((s) => s.musicTracks);
  /**
   * Danh sách nguồn — đọc TRẦN, không `.map`/`.filter` trong selector.
   *
   * `state.sources` là mảng NẰM SẴN trong store, nên tham chiếu của nó chỉ đổi khi danh sách
   * nguồn thật sự đổi; zustand so bằng tham chiếu và ra đúng. (Luật `check:selectors` cấm dựng
   * mảng MỚI trong selector — `.filter()`, `[...x]`, `Object.values()` — chứ không cấm trả về
   * chính mảng của store.) Cần cả mảng chứ không chỉ `.length` vì mỗi bed «tách tiếng» phải tra
   * ngược ra nguồn của nó để hỏi probe.
   */
  const cacNguon = useStore((s) => s.sources);

  /**
   * fps THẬT của nguồn đang xem — cái duy nhất cho phép hàng thước in ra nhãn khung hình.
   *
   * `probe.streams[video].fps` là số ffprobe giải từ `r_frame_rate`, tức số của CHÍNH file đang
   * mở. KHÔNG có bản dự phòng «30» ở đây và đó là cả điểm (luật «Không giả định cố định
   * 30fps», luật N-quater-4): thiếu probe ⇒ `null` ⇒ `chonBuocThuoc` dừng ở nấc phần-giây và
   * không in một con số khung nào. In `0:00:02:14` cho một nguồn 24 fps bằng lưới 30 là bịa ra
   * một mốc cắt trông y hệt mốc thật.
   *
   * `.find` trên mảng có sẵn của store — trả về PHẦN TỬ, không dựng mảng mới, nên không phạm
   * luật `check:selectors` (cùng lối với selector `.find` trong `CSVImporterModal.tsx`).
   */
  const fpsNguon = useStore(
    (s) => s.probe?.streams.find((st) => st.codecType === 'video')?.fps ?? null,
  );

  /**
   * DẤU NHẬN NGUỒN VIDEO — url + path của mọi nguồn đang nạp, để hỏi «dải này có phải tiếng tách
   * ra không» (`laTiengTachRa`). `useMemo` theo `cacNguon` vì `audioRows` nhận nó làm phụ thuộc:
   * dựng lại mảng mỗi lượt render là xếp lại hàng theo từng nhịp phát.
   */
  const dauNguon = useMemo(
    () => cacNguon.map((e) => ({ url: e.url, path: e.ref.path })),
    [cacNguon],
  );

  /**
   * Bed này có được vẽ sóng không — TÍNH Ở CHA.
   *
   * Chỉ cha mới có `sources`, tức mới trả lời được «bed này trỏ vào một file VIDEO đang nạp hay một file NHẠC
   * người dựng kéo vào». Hai ca ấy hỏi hai bộ số khác nhau:
   *   · trỏ vào NGUỒN VIDEO (bed do «Tách âm thanh» đẻ ra) ⇒ hỏi probe của nguồn: có luồng âm thanh không,
   *     dài bao nhiêu, NẶNG BAO NHIÊU BYTE — câu cuối video thì bắt buộc, bed nhạc không cần (xem
   *     `TRAN_BYTE_VIDEO`);
   *   · file NHẠC ⇒ không có probe, và cũng không cần: một file nhạc luôn có tiếng, còn độ dài thì
   *     `MusicClip` tự kẹp bằng `sourceDurationSec` mà `doDoDaiAmThanh` đã đo.
   *
   * `useCallback` để tham chiếu ổn định giữa các lượt render; cái thật sự quan trọng là KẾT QUẢ trả về nguyên
   * thuỷ (chuỗi hoặc null), vì CHÍNH NÓ mới là prop.
   */
  const songTuChoiCuaBed = React.useCallback(
    (audioUrl: string, doDaiNguonSec: number, path?: string): LyDoKhongSong => {
      const nguon = cacNguon.find((e) => e.url === audioUrl);
      if (!nguon) return lyDoKhongSong(true, doDaiNguonSec, 0, coNativeWaveform(path));
      return lyDoKhongSong(
        nguon.probe ? !!nguon.probe.audio : null,
        nguon.probe?.durationSec ?? 0,
        nguon.probe?.sizeBytes ?? nguon.ref.sizeBytes ?? 0,
        Boolean(nguon.ref.path && !nguon.ref.path.startsWith('web:')),
      );
    },
    [cacNguon],
  );
  const videoDuration = useStore((s) => s.videoDuration);
  const timelineZoom = useStore((s) => s.timelineZoom);
  const selectedSegmentId = useStore((s) => s.selectedSegmentId);
  /* Chọn clip cho ô phụ đề trên lane — xem `onPick` của `PhuDeChip`. (`setCurrentTime` đã có
     sẵn phía dưới, dùng chung.) */
  const setSelectedSegmentId = useStore((s) => s.setSelectedSegmentId);
  /**
   * Nút MERGE sáng khi ≥2 clip THƯỜNG được chọn (Cmd-click). Mảng id đổi tham chiếu mỗi lần toggle nên số
   * này luôn tươi mà không cần useShallow. Phép đếm là `demClipThatDangChon` (store) — lý do và số đo nằm
   * trong chú thích của hàm ấy.
   */
  const mergeableCount = useStore((s) => demClipThatDangChon(s.segments, s.selectedSegmentIds));
  /* Nhãn nút XOÁ và `hasAnySelection` hỏi `mergeableCount` (đã lọc), không hỏi độ dài THÔ của
     `selectedSegmentIds` — xem khối «BA NGƯỜI DÙNG, MỘT CON SỐ» ở `core/vungChon.ts`. */
  /** Only used to explain the cost: a cross-source merge is allowed, but it must re-encode. */
  const mergeSameSource = useStore(
    (s) => s.selectedSegmentIds.length < 2 || segmentsShareSource(s.segments, s.selectedSegmentIds),
  );

  /** Nhóm gộp của clip đang chọn (anchor) — nuôi nút UNMERGE. */
  const selectedMergeGroupId = useStore(
    (s) => s.segments.find((seg) => seg.id === s.selectedSegmentId)?.mergeGroupId ?? null,
  );
  const selectedOverlayId = useStore((s) => s.selectedOverlayId);
  const selectedOverlayIdsKey = useStore((s) => khoaVungChon(s.selectedOverlayIds));
  const selectedOverlayCount = useStore((s) => demOverlayDangChon(s.overlays, s.selectedOverlayIds));
  const selectedMusicTrackId = useStore((s) => s.selectedMusicTrackId);
  const mainTrackMagnet = useStore((s) => s.mainTrackMagnet);
  const autoSnapping = useStore((s) => s.autoSnapping);
  /* HM-FC-05 · HÍT NHỊP: công tắc chỉ hiện khi CÓ dải đã dò nhịp — không nhịp thì công tắc không làm gì,
     và một nút không làm gì là nút giả. Hai selector nguyên thuỷ (§I-bis-3). */
  const hitNhip = useStore((s) => s.hitNhip);
  const coDaiNhip = useStore((s) => s.musicTracks.some((m) => (m.nhip?.length ?? 0) > 0));
  const trackLinkage = useStore((s) => s.trackLinkage);
  const toolMode = useStore((s) => s.toolMode);
  /* Hai nút công cụ của bước CUSTOM. Bốn selector, mỗi cái một trường NGUYÊN THUỶ (§I-bis-3): thanh này vẽ
     lại theo mỗi nhịp phát, nên không được có selector nào dựng object. `soNguon` là điều kiện mờ DUY NHẤT
     của nút xoá watermark — chưa nạp file nào thì không có gì để dò. Vùng chọn KHÔNG phải điều kiện: không
     chọn gì nghĩa là «mọi nguồn đã nạp» (`nguonChoLuot`) — một nút mờ câm không nói được vì sao. */
  const soNguon = useStore((s) => s.sources.length);
  const allMergeableCount = useStore(
    (s) => s.segments.reduce((count, segment) => count + (segment.isGroup ? 0 : 1), 0),
  );
  const moHighlight = useCongCu((s) => s.moHighlight);
  const moWatermark = useCongCu((s) => s.moWatermark);
  const watermarkDangChay = useCongCu((s) => s.watermarkDangChay);
  /* Công cụ đang cầm trên sân khấu: hai nút dưới bật `aria-pressed` theo nó — hai công
     cụ loại trừ nhau, nên không bao giờ có hai nút cùng «đang bấm». Một chuỗi nguyên thuỷ. */
  const congCuSanKhau = useCongCu((s) => s.congCuSanKhau);
  const setToolMode = useStore((s) => s.setToolMode);
  /* Chỉ lấy HÀM, không lấy `bladeCutSec`: giá trị ấy đổi theo nhịp con chuột và chỉ có
     `BladeCutPreview` với `Playhead` cần đọc — cả `Timeline` vẽ lại theo nó là không trả nổi. */
  const setBladeCut = useStore((s) => s.setBladeCut);
  /* Cùng lẽ: chỉ lấy HÀM. `snapGuideSec` đổi theo nhịp con chuột và chỉ `SnapGuide` cần đọc. */
  const setSnapGuide = useStore((s) => s.setSnapGuide);
  // Only the depth matters here; subscribing to the arrays themselves would re-render on every
  // history push.
  const undoDepth = useStore((s) => s.undoStack.length);
  const redoDepth = useStore((s) => s.redoStack.length);

  // Action identities never change, so this selector never triggers a render of its own.
  const {
    setCurrentTime,
    setTimelineZoom,
    selectAllRetained,
    addOverlay,
    addMusicTrack,
    // Thêm xong là CHỌN ngay món vừa thêm — chữ thì bung inspector + focus ô Nội dung.
    requestOverlayInspect,
    setSelectedOverlayId,
    setSelectedMusicTrackId,
    attachOverlayToSegment,
    attachMusicToSegment,
    reattachAddIn,
    splitSegmentAtCurrentTime,
    xoaVungChon,
    mergeSelectedSegments,
    mergeAllSegments,
    unmergeGroup,
    undo,
    redo,
    toggleMainTrackMagnet,
    toggleAutoSnapping,
    toggleHitNhip,
    toggleTrackLinkage,
  } = useStore(
    useShallow((s) => ({
      setCurrentTime: s.setCurrentTime,
      setTimelineZoom: s.setTimelineZoom,
      selectAllRetained: s.selectAllRetained,
      addOverlay: s.addOverlay,
      addMusicTrack: s.addMusicTrack,
      requestOverlayInspect: s.requestOverlayInspect,
      setSelectedOverlayId: s.setSelectedOverlayId,
      setSelectedMusicTrackId: s.setSelectedMusicTrackId,
      attachOverlayToSegment: s.attachOverlayToSegment,
      attachMusicToSegment: s.attachMusicToSegment,
      reattachAddIn: s.reattachAddIn,
      /* Không có `deleteOverlay` / `deleteMusicTrack` ở đây: nút XOÁ của thanh công cụ đi qua `xoaVungChon`. */
      splitSegmentAtCurrentTime: s.splitSegmentAtCurrentTime,
      xoaVungChon: s.xoaVungChon,
      mergeSelectedSegments: s.mergeSelectedSegments,
      mergeAllSegments: s.mergeAllSegments,
      unmergeGroup: s.unmergeGroup,
      undo: s.undo,
      redo: s.redo,
      toggleMainTrackMagnet: s.toggleMainTrackMagnet,
      toggleAutoSnapping: s.toggleAutoSnapping,
      toggleHitNhip: s.toggleHitNhip,
      toggleTrackLinkage: s.toggleTrackLinkage,
    })),
  );

  /** Upper bound for dragging: overlays and music can be parked anywhere over the footage. Công thức ở
      `dragLimit.ts` để gate `check:cut:src2` gọi được đúng BẢN THẬT — hợp đồng «trần kéo phủ hết đuôi nội
      dung mọi nguồn, không riêng nguồn preview». */
  const dragLimitSec = useMemo(() => dragLimitSecOf(segments, videoDuration), [segments, videoDuration]);

  /**
   * How long the ruler is.
   *
   * `videoDuration` is 0 whenever the source is unknown — the store rejects `Infinity` and `NaN` outright,
   * the first half of the guard against the app-blanking `RangeError`. The cut list is taken into account
   * too: importing the log before the 6.5 GB file has finished copying is normal in this studio, and a
   * 300-second default ruler would hide every clip past 5 minutes.
   *
   * `drawnEnd`, not `timelineEnd`: a source bar whose probe has not landed is 60 s of drawn width and 0.2 s
   * of honest duration, and the ruler has to be long enough for what is on screen.
   *
   * ĐUÔI ADD-IN đọc `mocAddInXaNhat` (core/addInCoverage.ts) — cùng hàm với `setCurrentTime` của store và
   * `rulerSpan` của phím tắt: chép tay ở ba nơi thì thước vẽ tới phút 6 trong khi trần kẹp REC dừng ở phút
   * 5. `rulerDuration` còn là CÒ SÚNG của luật tự-vừa-khung — đổi con số ở đây là đổi zoom lúc nạp tư liệu.
   */
  const addInEndSec = useMemo(() => mocAddInXaNhat(overlays, musicTracks), [overlays, musicTracks]);
  const rulerDuration = useMemo(
    () => Math.max(dragLimitSec, addInEndSec),
    [dragLimitSec, addInEndSec],
  );
  /* Trần ĐẬU của overlay/nhạc — xem `tranDauAddInSec`. Tách khỏi `dragLimitSec` (trần của tư
     liệu hình) vì hai câu hỏi khác nhau: «footage với tới đâu» và «add-in được đứng tới đâu». */
  const tranDauAddIn = useMemo(
    () => tranDauAddInSec(dragLimitSec, addInEndSec),
    [dragLimitSec, addInEndSec],
  );

  // Capped so the scrolling element cannot exceed what browsers can lay out.
  const pixelsPerSecond = Math.min(
    zoomToPixelsPerSecond(timelineZoom),
    MAX_TIMELINE_WIDTH_PX / rulerDuration,
  );
  /**
   * The lanes always span the full width of the pane, even when the footage does not fill it — otherwise
   * the ruler and the lanes stop dead part-way across a wide window, and the empty area to the right is not
   * part of the timeline (clicking it does not scrub). `view.width` is the measured width of the scroll box;
   * it is 0 on the very first render, before the effect below has measured anything, which is what the 800
   * is for.
   */
  const totalTimelineWidthPx = Math.max(view.width || 800, rulerDuration * pixelsPerSecond);
  /**
   * Bậc thang thước cho thang đo hiện tại — bước chính, bước vạch phụ, dạng nhãn, mức zoom.
   *
   * `rulerDuration` đi vào đây vì bề rộng nhãn phải tính trên mốc XA NHẤT thước sẽ in (`9:59:59`
   * dài 7 ký tự, `10:00:00` dài 8); `fpsNguon` mở/đóng nấc khung hình. Cả ba lý lẽ nằm ở khối
   * «THƯỚC THÍCH NGHI» của `zoom.ts` — đây chỉ là chỗ đưa số đo vào.
   */
  const buocThuoc: BuocThuoc = useMemo(
    () => chonBuocThuoc(pixelsPerSecond, fpsNguon, rulerDuration),
    [pixelsPerSecond, fpsNguon, rulerDuration],
  );
  const tickInterval = buocThuoc.buocGiay;
  /** Hai đầu của thanh trượt zoom — xem `daiThanhZoom` và khối chú thích ngay trên thanh ấy. */
  const daiZoom = daiThanhZoom(view.width, rulerDuration, timelineZoom);

  /** Watch the scroll box so ticks and clips can be limited to what is actually on screen. */
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;

    let frame = 0;
    const measure = () => {
      frame = 0;
      setView((prev) =>
        prev.left === el.scrollLeft && prev.width === el.clientWidth
          ? prev
          : { left: el.scrollLeft, width: el.clientWidth },
      );
    };
    // Coalesce to one measurement per frame: scroll fires far faster than React can render.
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };

    measure();
    el.addEventListener('scroll', schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(el);

    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      el.removeEventListener('scroll', schedule);
      observer.disconnect();
    };
  }, []);

  /* ── TỰ VỪA KHUNG KHI TƯ LIỆU MỚI VÀO ──────────────────────────────────────────────────────────
     VÌ SAO: ở zoom mặc định (40 → 0,681 px/s) ba video 6 s đáng lẽ rộng 4,1 px mỗi cái; thẻ clip có bề rộng
     tối thiểu nên ba thẻ chồng gần kín lên nhau, không đặt được đầu đọc, không nắm được tay trim, còn thước
     trải 5 phút cho 18 giây tư liệu. Và `timelineZoom` là THIẾT LẬP THEO MÁY (`services/settingsService.ts`),
     nên zoom của buổi trước không thể đúng cho một lô tư liệu nó chưa từng thấy.

     LUẬT: tự vừa khung **cho tới khi người dùng tự đổi zoom lần đầu trong dự án này**, rồi im — nạp lần lượt
     3 file thì cả ba lần đều vừa khung, nhưng vừa phóng to để tỉa một khớp cắt xong thì không cú thả nào
     được kéo tầm nhìn về nữa.

     CÁCH BIẾT «người dùng tự đổi»: nhớ lại đúng con số CHÍNH LUẬT NÀY vừa ghi. Zoom hiện tại khác con số ấy
     ⇒ nó đến từ một cửa khác (thanh trượt, ±, nút VỪA KHUNG, Shift+Z, ⌘+lăn) ⇒ nhả quyền.

     QUYẾT ĐỊNH NẰM Ở `quyetDinhTuVuaKhung` TRONG `./zoom.ts`, KHÔNG Ở ĐÂY — §I-bis 15/16: jsdom không chạy
     layout, nên một gate dựng cả `<Timeline>` thấy `view.width = 0` và nhánh này không bao giờ chạy; hàm
     thuần thì gate đo đúng cái luật. Chỗ này chỉ đưa số đo vào, ghi zoom, nhớ hai con số cho lượt sau.

     Dùng CHÍNH `rulerDuration` và `zoomToFitSpan` mà nút VỪA KHUNG dùng — một nguồn đáp án, nên
     tự-vừa-khung và bấm-vừa-khung không thể ra hai kết quả khác nhau. */
  const coTuLieu = segments.length > 0 || videoDuration > 0;
  /**
   * «NHỮNG FILE NÀO, MỖI FILE DÀI BAO NHIÊU» — cò súng thật của luật tự-vừa-khung.
   *
   * Đổi đúng hai lúc: một nguồn được thêm/gỡ, và `ffprobe` của một nguồn vừa trả về độ dài (nên
   * thanh nguồn provisional 60 s vẫn được vừa khung lại khi biết nó thật sự dài 6 023 s). KHÔNG
   * cú trim, xoá, dời clip hay kéo overlay nào đổi nó — đó là toàn bộ điểm của luật; lý
   * lẽ đầy đủ ghi ở `TinhHinhVuaKhung.dauVetTuLieu`.
   */
  const dauVetTuLieu = useMemo(
    () => cacNguon.map((n) => `${n.id}:${n.probe?.durationSec ?? 0}`).join('|'),
    [cacNguon],
  );
  useEffect(() => {
    const qd = quyetDinhTuVuaKhung({
      coTuLieu,
      beRongKhung: view.width,
      rulerSec: rulerDuration,
      zoomHienTai: timelineZoom,
      zoomTaVuaGhi: boNhoVuaKhung.zoomTaVuaGhi,
      conDuocTuVua: boNhoVuaKhung.conDuocTuVua,
      dauVetTuLieu,
      dauVetDaVua: boNhoVuaKhung.dauVetDaVua,
    });
    boNhoVuaKhung.conDuocTuVua = qd.conDuocTuVua;
    boNhoVuaKhung.zoomTaVuaGhi = qd.zoomTaVuaGhi;
    boNhoVuaKhung.dauVetDaVua = qd.dauVetDaVua;
    if (qd.zoomMoi !== null) setTimelineZoom(qd.zoomMoi);
  }, [coTuLieu, dauVetTuLieu, rulerDuration, view.width, timelineZoom, setTimelineZoom]);

  /* ── NEO KHUNG NHÌN KHI THANG ĐO ĐỔI ─────────────
     Công thức và lý lẽ chọn neo nằm trọn ở `neoKhiPhongTo` trong `./zoom.ts` (§I-bis 15: jsdom
     không chạy layout, nên quyết định phải là hàm THUẦN mới có gate soi được). Chỗ này chỉ đưa
     số đo vào và ghi `scrollLeft`.

     Nghe theo `pixelsPerSecond` chứ không theo `timelineZoom`: pps là nơi CẢ SÁU cửa đổi zoom
     hợp lưu (thanh trượt, hai nút ±, ⌘+lăn, Shift+Z, nút VỪA KHUNG, luật tự-vừa-khung) VÀ là
     nơi trần `MAX_TIMELINE_WIDTH_PX` đã kẹp xong — neo theo zoom sẽ lệch đúng ở các dự án dài
     mà trần ấy cắn.

     `ppsTruoc` là ref chứ không phải state: nó chỉ để so hai lượt vẽ liên tiếp, đưa vào state
     là đẻ thêm một vòng vẽ cho mỗi cú zoom. */
  const ppsTruocRef = useRef(pixelsPerSecond);
  useEffect(() => {
    const ppsCu = ppsTruocRef.current;
    ppsTruocRef.current = pixelsPerSecond;
    const el = timelineRef.current;
    if (!el) return;
    // Neo ưu tiên = CON TRỎ, chỉ khi cú ⌘+lăn vừa ghi (xem
    // `useKeyboardShortcuts` và `TinhHinhNeoZoom.neoConTro`) — đọc MỘT lần rồi xoá, kẻo cửa khác
    // (thanh trượt, nút ±) neo nhầm vào một chỗ chuột đã rời.
    const congCu = useCongCu.getState();
    const neoConTro = congCu.neoZoomConTro;
    if (neoConTro) congCu.datNeoZoomConTro(null);
    const qd = neoKhiPhongTo({
      ppsCu,
      ppsMoi: pixelsPerSecond,
      scrollLeftPx: el.scrollLeft,
      beRongKhung: el.clientWidth,
      beRongNoiDung: totalTimelineWidthPx,
      playheadSec: useStore.getState().currentTime,
      neoConTro,
    });
    if (qd) el.scrollLeft = qd.scrollLeftMoi;
  }, [pixelsPerSecond, totalTimelineWidthPx]);

  const viewFromSec = Math.max(0, (view.left - OVERSCAN_PX) / pixelsPerSecond);
  const viewToSec = (view.left + (view.width || 1400) + OVERSCAN_PX) / pixelsPerSecond;

  /*
   * CỬA SỔ NHÌN CHO DẢI SÓNG ÂM, LÀM TRÒN THEO Ô 512 px.
   *
   * Khối nhạc có thể rộng hơn màn hình rất nhiều (bài 3 phút ở zoom 130 là 18 000 px), nên dải
   * sóng chỉ dựng DOM cho phần đang nhìn. Nhưng nếu cửa sổ ấy bám sát `view.left` thì mỗi khung
   * cuộn là một lượt render của mọi khối nhạc — nên nó được LÀM TRÒN XUỐNG/LÊN theo ô 512 px và
   * chỉ đổi khi cuộn qua một mép ô. Biên đệm `OVERSCAN_PX` giữ nguyên: cùng con số mà lane clip
   * đang dùng, để hai lane không «hiện ra» ở hai thời điểm khác nhau.
   *
   * Bề rộng lớn nhất có thể sinh ra: 1 400 (cửa sổ mặc định) + 1 600 (hai biên đệm) + 1 024 (hai
   * lần làm tròn) ≈ 4 100 px ⇒ 1 025 điểm mẫu ở bước lưới 4 px, dưới trần `SONG_TRAN_VE` = 1 200
   * (xem `core/song.ts`).
   */
  const songViewLeftPx = Math.floor((view.left - OVERSCAN_PX) / SONG_TILE_PX) * SONG_TILE_PX;
  const songViewWidthPx =
    Math.ceil((view.left + (view.width || 1400) + OVERSCAN_PX) / SONG_TILE_PX) * SONG_TILE_PX -
    songViewLeftPx;

  /**
   * Ruler ticks for the visible window only.
   *
   * Bounding the loop by the viewport makes the array length independent of the duration: a whole-source
   * `Array.from({ length: Math.ceil(duration / 15) + 1 })` throws `RangeError: Invalid array length` for a
   * fragmented MP4 reporting `duration = Infinity` (exactly what `-movflags frag_keyframe+empty_moov`
   * produces — the merged master this tool exists for), and React unmounts the whole app to a white screen.
   */
  /* VẠCH CHÍNH (có nhãn) + VẠCH PHỤ (không nhãn) — luật «zoom xa: tick lớn; zoom gần: tick
     nhỏ hơn». Vạch phụ là thứ làm cho câu ấy có nghĩa mà KHÔNG phải in thêm chữ: ở mức khung
     hình mỗi vạch nhỏ là ĐÚNG MỘT KHUNG, nên mắt đọc được ranh giới khung ở chỗ sắp cắt.
     `bước phụ` do `chonBuocThuoc` quyết và nó tự tắt khi vạch phụ hẹp dưới 8 px — dưới ngưỡng
     ấy chúng thành hoa văn chứ không còn là mốc đo.
     TRẦN `MAX_TICKS` ĐẾM CẢ HAI LOẠI: luật cấm «tạo hàng nghìn DOM nodes khi zoom», và cái
     trần ấy vô nghĩa nếu chỉ đếm một nửa số node đang sinh ra. */
  const timeTicks = useMemo(() => {
    if (!(pixelsPerSecond > 0)) return [];
    const den = Math.min(rulerDuration, viewToSec);
    const ticks: { sec: number; chinh: boolean }[] = [];
    const buocPhu = buocThuoc.buocPhuGiay;
    if (buocPhu > 0) {
      const dau = Math.floor(viewFromSec / buocPhu);
      const cuoi = Math.ceil(den / buocPhu);
      // Bội của bước chính bị bỏ qua ở đây: nó đã có một vạch CHÍNH, và vẽ chồng hai node lên
      // cùng một pixel là hai node cho một mốc.
      const ti = Math.round(tickInterval / buocPhu);
      for (let i = dau; i <= cuoi && ticks.length < MAX_TICKS; i++) {
        if (ti > 0 && i % ti === 0) continue;
        ticks.push({ sec: i * buocPhu, chinh: false });
      }
    }
    const firstIndex = Math.floor(viewFromSec / tickInterval);
    const lastIndex = Math.ceil(den / tickInterval);
    for (let i = firstIndex; i <= lastIndex && ticks.length < MAX_TICKS; i++) {
      ticks.push({ sec: i * tickInterval, chinh: true });
    }
    return ticks;
  }, [pixelsPerSecond, tickInterval, buocThuoc, rulerDuration, viewFromSec, viewToSec]);

  /**
   * Only mount the clips that are on screen (plus the selected one, which may be mid-drag).
   *
   * At 500 px/s a 65-minute timeline is two million pixels wide and all but two or three cards are off
   * screen; keeping every absolutely positioned card (each with seven SVG icons) in the DOM makes every
   * scroll and zoom re-lay-out the lot.
   *
   * The test is `drawnEnd`, not `timelineEnd`: a just-loaded source bar is drawn 60 s wide but its honest
   * duration is the 0.2 s floor, so testing `timelineEnd` culls it as soon as the view scrolls.
   */
  /** Id đang chọn — clip chọn mà cuộn ra ngoài khung nhìn KHÔNG được unmount, kẻo mất vùng chọn. */
  /* `khoaVungChon` chứ không `join(',')` tại chỗ: cùng lý do với `demClipThatDangChon` ở trên — chuỗi
     này được dựng lại trên MỌI `set()`, kể cả 60 nhịp mỗi giây của một cú rê playhead, để rồi ra
     đúng chuỗi cũ. Nhớ theo tham chiếu mảng id (xem hàm ấy trong store). */
  const selectedIdsKey = useStore((s) => khoaVungChon(s.selectedSegmentIds));

  /**
   * DẢI NỐI CỦA TỪNG NHÓM GỘP — thứ cho thấy «hai clip này ra CHUNG một file».
   *
   * Huy hiệu «GỘP 1/2» trên thẻ nói đúng nhưng nói nhỏ; một dải chạy ngang bên trên các thành viên thì nhìn
   * phát biết ngay, đúng cách mọi NLE vẽ một nhóm.
   *
   * Luật gộp đòi các thành viên liền kề theo thứ tự timeline — không clip lạ nào chen giữa. Dải vẫn vẽ đoạn
   * ĐẶC trên từng thành viên và đoạn MỜ nối giữa, vì: khe RỖNG giữa hai mảnh là hợp lệ (concat bỏ qua
   * khoảng trống), và dự án lưu từ trước luật liền kề có thể còn nhóm không liền kề — mã này phải vẽ đúng
   * cho cả hai đời dữ liệu.
   */
  /* MỐI NỐI CỦA MỌI NHÓM GỘP — hình học thuần ở `moiNoi.ts`, cùng `drawnEnd` mà dải nhóm dùng.
     Chỉ vẽ tay cầm khi mối nối đủ rộng để bấm: dưới 48 px thì hai thẻ hai bên còn chưa có tay
     cầm trim, và một cái nút 16 px chồng lên nhau ở mọi mối nối là rác chứ không phải công cụ. */
  const moiNoiGop = useMemo(
    () => moiNoiCuaNhom(segments, drawnEnd).filter((m) => m.tranGiay * pixelsPerSecond >= 48),
    [segments, pixelsPerSecond],
  );

  const dayGopNhom = useMemo(() => {
    const { nhom } = bangNhomGop(segments);
    const ra: { id: string; leftPx: number; widthPx: number; dac: boolean }[] = [];
    for (const [groupId, xep] of nhom) {
      if (xep.length < 2) continue;
      for (let i = 0; i < xep.length; i++) {
        const seg = xep[i];
        ra.push({
          id: `${groupId}-dac-${seg.id}`,
          leftPx: seg.timelineStart * pixelsPerSecond,
          widthPx: Math.max(2, (drawnEnd(seg) - seg.timelineStart) * pixelsPerSecond),
          dac: true,
        });
        const sau = xep[i + 1];
        if (!sau) continue;
        const from = drawnEnd(seg);
        const to = sau.timelineStart;
        if (to <= from + 0.001) continue;
        ra.push({
          id: `${groupId}-noi-${seg.id}`,
          leftPx: from * pixelsPerSecond,
          widthPx: (to - from) * pixelsPerSecond,
          dac: false,
        });
      }
    }
    return ra;
  }, [segments, pixelsPerSecond]);

  const visibleSegments = useMemo(() => {
    if (view.width === 0) return segments;
    // Mọi clip ĐANG CHỌN đều được giữ lại dù cuộn ra ngoài khung nhìn: chọn nhiều clip rồi cuộn
    // sang trái để bấm GỘP mà thẻ bị unmount là vùng chọn mất theo, không ai hiểu vì sao.
    const dangChon = new Set(selectedIdsKey ? selectedIdsKey.split(',') : []);
    return segments.filter(
      (s) =>
        s.id === selectedSegmentId ||
        dangChon.has(s.id) ||
        (drawnEnd(s) >= viewFromSec && s.timelineStart <= viewToSec),
    );
  }, [segments, selectedSegmentId, selectedIdsKey, view.width, viewFromSec, viewToSec]);

  const selectedOverlaySet = useMemo(
    () => new Set(selectedOverlayIdsKey ? selectedOverlayIdsKey.split(',') : []),
    [selectedOverlayIdsKey],
  );

  const visibleOverlays = useMemo(() => {
    const trongTam =
      view.width === 0
        ? overlays
        : overlays.filter(
            (o) =>
              o.id === selectedOverlayId ||
              selectedOverlaySet.has(o.id) ||
              (o.startTime + o.duration >= viewFromSec && o.startTime <= viewToSec),
          );
    /* ═══ THỨ TỰ DOM PHẢI ĐỨNG YÊN KHI THỨ TỰ CHỒNG ĐỔI ════════════
       Kéo–thả đổi z-order ghi lại chính mảng `overlays`, nên nếu lane vẽ theo thứ tự mảng thì
       React sẽ DỜI node đang được kéo sang chỗ khác trong cây. Dời một node là remove + insert,
       và spec pointer events NHẢ CON TRỎ ĐÃ BẮT ngay khi phần tử rời tài liệu — tức cú kéo chết
       giữa chừng đúng vào lúc nó vừa thành công. Sắp theo `id` là một thứ tự KHÔNG bao giờ đổi
       theo z-order, nên node ở yên và cú kéo sống trọn.
       Không mất gì: mỗi thẻ nằm ở HÀNG riêng và được đặt tuyệt đối theo `top`, nên thứ tự trong
       cây không quyết định thứ gì trên màn hình. Thứ tự CHỒNG vẫn hoàn toàn do mảng `overlays`
       nói, qua `overlayRows` — và qua đúng mảng ấy ở khung xem trước lẫn file ra. */
    return [...trongTam].sort((a, b) => a.id.localeCompare(b.id));
  }, [overlays, selectedOverlayId, selectedOverlaySet, view.width, viewFromSec, viewToSec]);

  /**
   * Xếp HÀNG cho lane overlay — MỘT HÀNG MỘT LỚP, hàng 0 là lớp trên cùng khung hình.
   *
   * Hàng = hạng chồng, và hạng chồng là thứ kéo–thả đổi được: thứ tự vẽ THẬT (xem trước và file ra) là thứ
   * tự mảng `overlays`, nên lane không được để thời điểm bắt đầu ngầm quyết định lớp nào nằm trên. Luật,
   * giá phải trả và lý lẽ đầy đủ ở `xepHangOverlay` (laneMetrics.ts) — phép xếp sống ở đó vì sàn timeline ở
   * `CutWorkspace` phải đếm ĐÚNG số hàng này mà không dựng cả `<Timeline>`, và hai bản chép tay của cùng một
   * phép xếp là hai chỗ để sàn thấp hơn lane đang vẽ.
   *
   * Tính trên TOÀN BỘ overlays chứ không phải visibleOverlays — số hàng không được nhảy theo cuộn ngang, và
   * hạng chồng là chuyện của cả dự án chứ không của khung nhìn.
   */
  const overlayRows = useMemo(() => xepHangOverlay(overlays, tracks), [overlays, tracks]);
  /* ═══ NHÓM HÀNG TRÊN LANE LỚP PHỦ ═══════════════════════════════════════════════════════════
     `state.overlays` đã được `sapLaiTheoTrack` sắp theo hàng, và `xepHangOverlay` gán mỗi lớp một hàng theo
     chỉ số mảng — nên các lớp CÙNG MỘT HÀNG luôn nằm liền nhau trong không gian hàng, không cần một phép gom
     nào. Việc còn lại chỉ là tìm hàng TRÊN CÙNG của mỗi nhóm để đặt một vạch và một nhãn.
     HÌNH HỌC CỦA TỪNG HÀNG là một phép mà hai cột cùng đọc (hai cột lệch nhau là một hàng bị cắt đôi).
     CHỈ DỰNG KHI CÓ TỪ HAI HÀNG TRỞ LÊN: một hàng thì thước vẽ đúng như dự án không có nhóm. */
  const vungHang = useMemo(() => {
    const ho = tracks.filter((tr) => tr.kind === 'overlay');
    if (ho.length <= 1) return [] as Array<{ id: string; top: number; cao: number; nhan: string; an: boolean; khoa: boolean }>;
    const ra: Array<{ id: string; top: number; cao: number; nhan: string; an: boolean; khoa: boolean }> = [];
    let hang = 0;
    ho.forEach((tr, i) => {
      const soLopTrong = overlays.filter((ov) => trackCua(ov, tracks, 'overlay') === tr.id).length;
      const cao = Math.max(1, soLopTrong);
      ra.push({
        id: tr.id,
        top: OVERLAY_ROW_PAD_PX + hang * OVERLAY_ROW_PX,
        cao: cao * OVERLAY_ROW_PX,
        nhan: tr.name || t('Overlay {n}', { n: i + 1 }),
        an: tr.hidden === true,
        khoa: tr.locked === true,
      });
      hang += cao;
    });
    return ra;
  }, [overlays, tracks, t]);

  const nhomHang = useMemo(() => {
    const ho = tracks.filter((tr) => tr.kind === 'overlay');
    if (ho.length <= 1 || overlays.length === 0) return [];
    const ra: Array<{ id: string; nhan: string; hangTren: number; khoa: boolean }> = [];
    ho.forEach((tr, i) => {
      const hang = overlays
        .map((ov, idx) => ({ ov, hang: overlays.length - 1 - idx }))
        .filter((x) => trackCua(x.ov, tracks, 'overlay') === tr.id)
        .map((x) => x.hang);
      if (hang.length === 0) return;
      ra.push({
        id: tr.id,
        nhan: tr.name || t('Overlay {n}', { n: i + 1 }),
        hangTren: Math.min(...hang),
        khoa: tr.locked === true,
      });
    });
    return ra;
  }, [overlays, tracks, t]);

  /* MỘT biểu thức chiều cao cho CẢ hàng nhãn «Overlay» (cột trái) LẪN lane vẽ overlay (cột phải) — hai cột
     grid tách rời, lệch 1px là mọi nhãn phía dưới trỏ nhầm lane (rowCount ≥ 2 thì chữ «Audio» + nút thêm
     nhạc nằm ngang lane video). 1 hàng = 44 + 4 = 48px (border-b nằm trong vì border-box); rỗng giữ 32px;
     thêm hàng thì cả pane đã `overflow-y-auto` nên không gặm mất lane khác. Inline style thay class Tailwind
     để jsdom đo được — gate check:cut:stage (mục K) canh hai bên bằng nhau. Cùng luật với
     `CutWorkspace.soHangOverlay` — xem chú thích ở đó. */
  const overlayLaneHeightPx = caoLaneOverlay(
    overlays.length > 0 || tracks.filter((t) => t.kind === 'overlay').length > 1 ? overlayRows.soHang : 0,
  );

  /**
   * XẾP HÀNG CHO LANE AUDIO — dải tiếng tách ra không được đè lên bed nhạc.
   *
   * Cùng khuôn `overlayRows` ngay trên, chỉ khác chỗ phép xếp sống ở `core/tiengTach.ts` (hàm thuần, gate soi
   * được mà không cần dựng React) và nó chia HAI LỚP: bed nhạc ở khối hàng trên, tiếng tách ra từ video ở
   * khối hàng dưới — hai loại không bao giờ chung một hàng.
   *
   * Tính trên TOÀN BỘ `musicTracks` chứ không phải `visibleMusic`: số hàng không được nhảy theo cuộn ngang,
   * không thì lane co giãn dưới tay người dựng khi họ chỉ đang cuộn.
   */
  const audioRows = useMemo(
    () => xepHangAmThanh(musicTracks, (m) => laTiengTachRa(m, dauNguon)),
    [musicTracks, dauNguon],
  );

  /* MỘT biểu thức cho CẢ hàng nhãn «Audio» LẪN lane vẽ — cùng luật (và cùng bài học) với
     `overlayLaneHeightPx`. Rỗng thì thu về dải nhãn 32 px như `h-8` cũ. */
  const audioLaneHeightPx = caoLaneAudio(musicTracks.length > 0 ? audioRows.soHang : 0);

  /**
   * HÀNG PHỤ ĐỀ — phụ đề hiện thành một lane trên timeline.
   *
   * Hai câu hỏi, hai hàm thuần ở `core/phuDeLane.ts` (gate soi được mà không dựng React):
   * lane có tồn tại không, và những ô nào rơi vào cửa sổ nhìn. Cùng phép ảo hoá `viewFromSec`/
   * `viewToSec` mà lane overlay và lane nhạc dùng — một băng lễ có thể có 800 cue.
   *
   * ẨN HẲN KHI CHƯA CÓ DÒNG NÀO, và đây là chỗ DUY NHẤT lệch khỏi khuôn hai lane kia — có lý do
   * đo được, không phải tuỳ hứng. Lane Overlay và lane Audio thu về dải nhãn 32px thay vì biến
   * mất VÌ dải ấy là ĐÍCH THẢ: giấu nó là giấu luôn tính năng. Hàng phụ đề không có đích thả
   * nào — phụ đề sinh ra từ nút «Nghe ra chữ» ở panel bên phải, không ai kéo được gì vào đây.
   * Một dải 32px không nói gì và không nhận gì thì chỉ ăn mất đúng số pixel mà `laneMetrics.ts`
   * vừa giành lại cho khung xem trước.
   */
  const coPhuDe = useMemo(() => coDongPhuDe(segments), [segments]);
  const oPhuDe = useMemo(
    () => (coPhuDe ? oPhuDeTrongTam(segments, viewFromSec, viewToSec) : []),
    [coPhuDe, segments, viewFromSec, viewToSec],
  );
  const phuDeLaneHeightPx = coPhuDe ? PHU_DE_LANE_PX : 0;

  const visibleMusic = useMemo(() => {
    if (view.width === 0) return musicTracks;
    return musicTracks.filter(
      (m) =>
        m.id === selectedMusicTrackId ||
        (m.startTime + m.duration >= viewFromSec && m.startTime <= viewToSec),
    );
  }, [musicTracks, selectedMusicTrackId, view.width, viewFromSec, viewToSec]);

  /**
   * Each clip's place in the cut list, resolved once instead of by search per card — `indexOf` per card is
   * O(n²) over the track on every render. It decides the card's `#N` badge and the slice the ripple pushes,
   * so it is worth being exact and free.
   */
  const segmentIndexById = useMemo(() => {
    const map = new Map<string, number>();
    segments.forEach((s, i) => map.set(s.id, i));
    return map;
  }, [segments]);

  /**
   * Which clip owns each add-in.
   *
   * LINKAGE is only worth having if the operator can see it, so the answer is computed here once per change
   * to the cut list and handed down as a plain string. A callback or an object prop would defeat the
   * `React.memo` on the lane items and put them back in the playback render loop, which is the bug the
   * narrow selectors above exist to prevent.
   */
  const overlayOwners = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    segments.forEach((seg, index) => {
      for (const id of seg.overlayIds ?? []) {
        if (!map.has(id)) map.set(id, { id: seg.id, label: `#${index + 1} ${seg.tag}` });
      }
    });
    return map;
  }, [segments]);

  const musicOwners = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    segments.forEach((seg, index) => {
      for (const id of seg.musicIds ?? []) {
        if (!map.has(id)) map.set(id, { id: seg.id, label: `#${index + 1} ${seg.tag}` });
      }
    });
    return map;
  }, [segments]);

  const updateTimeFromPointer = useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      const el = timelineRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // (client − rect.left) là toạ độ ĐÃ zoom; scrollLeft là layout — chia trước khi cộng.
      const clickX = (e.clientX - rect.left) / uiZoomOf(el) + el.scrollLeft;
      setCurrentTime(Math.max(0, Math.min(rulerDuration, clickX / pixelsPerSecond)));
    },
    [rulerDuration, pixelsPerSecond, setCurrentTime],
  );

  /**
   * Escape trả dao về mũi tên.
   *
   * Nghe ở giai đoạn NỔI và KHÔNG nuốt sự kiện, có chủ ý: huỷ-kéo (`SegmentCard`) và huỷ-trim
   * nghe ở giai đoạn CAPTURE và CÓ nuốt, nên khi một cử chỉ đang chạy thì chúng xử lý trước và
   * effect này không bao giờ tới lượt — đúng thứ tự mong muốn (huỷ cử chỉ trước, bỏ công cụ sau).
   * Một dialog đang mở cũng ăn Escape trước, cùng lý do.
   *
   * A/B đã về registry dùng chung trong `useKeyboardShortcuts`; chỉ Escape ở lại đây vì nó là
   * hành vi huỷ theo ngữ cảnh của công cụ, không phải một shortcut có thể đổi tên.
   *
   * Chỉ sống khi đang cầm dao: cầm mũi tên mà vẫn nghe Escape là một listener không làm gì cả.
   */
  useEffect(() => {
    if (toolMode !== 'blade') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolMode('select');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toolMode, setToolMode]);

  /**
   * Bỏ dao xuống thì đường xem trước nhát cắt phải tắt theo — NGAY, không đợi con chuột.
   *
   * Người dựng gõ `A` (hoặc Escape) trong lúc con trỏ vẫn đứng yên trên một clip: không có `pointermove` nào
   * nữa để dọn, nên thiếu effect này thì vạch đứt và thanh REC đậm ở lại vĩnh viễn, hứa một nhát cắt mà công
   * cụ hiện tại không còn làm được. MỘT effect ở đây chứ không phải một effect trong mỗi `SegmentCard`: cùng
   * một câu hỏi cho mọi thẻ.
   *
   * DỌN CẢ VẠCH VÀNG, KHÔNG CHỈ VẠCH ĐỨT: cú rê dao ghi CẢ HAI trường (`veXemTruocNhatCat` gọi `setBladeCut`
   * rồi `setSnapGuide`), và cầm mũi tên thì không ai còn ghi vào `snapGuideSec` nữa — dọn một nửa là để lại
   * một vạch «đã hít vào mốc này» đứng vĩnh viễn giữa timeline.
   *
   * An toàn cho cú kéo/trim đang dùng chung `snapGuideSec`: đổi công cụ giữa một cử chỉ đang chạy gần như
   * không xảy ra, và nếu có thì cú `pointermove` kế tiếp của chính cử chỉ ấy ghi lại ngay — mất nhiều nhất
   * một khung hình của vạch, đổi lấy việc nó không bao giờ kẹt.
   */
  useEffect(() => {
    if (toolMode !== 'blade') {
      setBladeCut(null);
      setSnapGuide(null);
    }
  }, [toolMode, setBladeCut, setSnapGuide]);

  const handleTimelineMouseDown = (e: React.MouseEvent) => {
    const el = timelineRef.current;
    if (!el || e.button !== 0) return;
    /*
     * LUẬT PHÂN XỬ CHUỘT Ở CHẾ ĐỘ DAO — VÙNG quyết định, không phải khoảng cách.
     *
     * Cầm dao mà bấm vào chỗ TRỐNG của lane thì không cắt gì — nhưng cũng đừng scrub: scrub lúc ấy dời playhead
     * trong khi con trỏ đang là lưỡi dao, tức con trỏ nói một đằng app làm một nẻo. Luật ấy KHÔNG phủ HÀNG
     * THƯỚC: ở đó không có gì để cắt, con trỏ đổi về `ew-resize` và nói «kéo REC» — phủ cả thước là cầm dao thì
     * chuột không còn đường nào dời được playhead.
     *
     * VÙNG hỏi bằng DOM (`closest`), KHÔNG bằng `clientY` so với 32 px: một ngưỡng pixel phải chép lại chiều
     * cao hàng thước, và số chép thì trôi (§A-14) — đổi `h-8` là câu lệnh này sai lặng lẽ.
     *
     * `Alt` là CỬA THOÁT thứ hai: giữ Alt thì kéo REC được ngay trên thân clip, không phải bỏ dao xuống — đúng
     * tiền lệ ⌘/Shift là cửa thoát sang chọn-nhiều (`SegmentCard`), và Alt là phím TỰ DO trên mặt phẳng này.
     * Thẻ clip nhường cú `mousedown` cho pane đúng trong ca ấy — xem `onMouseDown` của `SegmentCard`.
     */
    const trongThuoc = Boolean((e.target as Element | null)?.closest?.('[data-cut-ruler]'));
    if (toolMode === 'blade' && !trongThuoc && !e.altKey) return;
    // Below `clientHeight` is the horizontal scrollbar. Scrubbing on it would fight the drag the
    // operator actually started.
    if (e.clientY - el.getBoundingClientRect().top > el.clientHeight) return;
    setIsScrubbing(true);
    updateTimeFromPointer(e);
    // Cầm mũi tên + bấm chỗ trống (không phải hàng thước): cú kéo sắp tới là KHUNG CHỌN.
    if (toolMode === 'select' && !trongThuoc) batDauKhungChon(e, el);
  };

  /* ── KHUNG CHỌN trên chỗ trống của lane (marquee) ─────────────────────────────────────────────
     Như openvideo-timeline (fabric, `selectionFullyContained: false`) và CapCut: khung CHẠM là chọn. Hợp đồng
     chuột trên chỗ trống: BẤM = đầu đọc tới đó (B6 của `check:cut:daorec`), KÉO quá `DRAG_THRESHOLD_PX` = vẽ
     khung và chọn mọi clip khung chạm (Shift = CỘNG vào vùng chọn cũ), Escape = trả lại vùng chọn trước cú
     kéo. Kéo REC ở HÀNG THƯỚC (`cursor-ew-resize`): «thước = kéo REC, lane = cắt». Vẽ bằng ref + `style`,
     KHÔNG state: một `setState` mỗi pointermove là cả Timeline vẽ lại theo nhịp chuột (cùng lẽ với
     `SnapGuide`). Chọn ghi qua `chonSegmentTheoKhung`, gộp theo khung hình bằng rAF, store tự bỏ qua khi
     tập id không đổi. Hình học nằm ở `./khungChon.ts` (thuần, gate `check:cut:daorec` mục G soi được). */
  const khungRef = useRef<HTMLDivElement>(null);
  const khungChonRef = useRef<{
    x0: number;
    y0: number;
    them: boolean;
    chonTruoc: string[];
    neoTruoc: string | null;
    mo: boolean;
    huy: boolean;
    khoaCu: string;
    khungHienTai: ReturnType<typeof chuanHoaKhung> | null;
    frame: number;
  } | null>(null);

  /** Toạ độ LAYOUT trong hộp nội dung: client đã nhân zoom giao diện — chia trước khi cộng cuộn. */
  const toaDoTrongPane = (e: { clientX: number; clientY: number }, el: HTMLDivElement) => {
    const rect = el.getBoundingClientRect();
    const zoom = uiZoomOf(el);
    return {
      x: (e.clientX - rect.left) / zoom + el.scrollLeft,
      y: (e.clientY - rect.top) / zoom + el.scrollTop,
    };
  };

  const batDauKhungChon = (e: React.MouseEvent, el: HTMLDivElement) => {
    const s = useStore.getState();
    const { x, y } = toaDoTrongPane(e, el);
    khungChonRef.current = {
      x0: x,
      y0: y,
      them: e.shiftKey,
      chonTruoc: s.selectedSegmentIds,
      neoTruoc: s.selectedSegmentId,
      mo: false,
      huy: false,
      // Khoá khởi đầu không thể trùng với bất kỳ tập id nào ⇒ khung hình đầu luôn ghi store
      // (store tự dedup) — kể cả khi tập rỗng phải XOÁ vùng chọn cũ.
      khoaCu: '\u0000',
      khungHienTai: null,
      frame: 0,
    };
  };

  /** Áp khung hiện tại vào vùng chọn — gọi trong rAF và một lần chót lúc thả tay. */
  const apDungKhung = useCallback(
    (k: NonNullable<typeof khungChonRef.current>, el: HTMLDivElement) => {
      const khung = k.khungHienTai;
      if (!khung) return;
      const lane = el.querySelector<HTMLElement>('[data-lane="clip"]');
      const top = lane?.offsetTop ?? 0;
      const bottom = top + (lane?.offsetHeight ?? 0);
      const ids = clipTrongKhung(useStore.getState().segments, khung, pixelsPerSecond, top, bottom);
      const khoa = ids.join(',');
      if (khoa === k.khoaCu) return;
      k.khoaCu = khoa;
      useStore.getState().chonSegmentTheoKhung(ids, k.them);
    },
    [pixelsPerSecond],
  );

  /** Trả true khi con chuột đang thuộc về khung chọn (đã mở, hoặc đã huỷ) — scrub phải đứng yên. */
  const keoKhungChon = useCallback(
    (e: MouseEvent): boolean => {
      const k = khungChonRef.current;
      const el = timelineRef.current;
      if (!k || !el) return false;
      if (k.huy) return true;
      const { x, y } = toaDoTrongPane(e, el);
      if (!k.mo) {
        // Run tay giữa nhấn và nhả không phải một cú kéo — cùng ngưỡng với mọi cử chỉ khác.
        if (Math.hypot(x - k.x0, y - k.y0) < DRAG_THRESHOLD_PX) return false;
        k.mo = true;
      }
      const khung = chuanHoaKhung(k.x0, k.y0, x, y);
      k.khungHienTai = khung;
      const hop = khungRef.current;
      if (hop) {
        hop.hidden = false;
        hop.style.left = `${khung.x1}px`;
        hop.style.top = `${khung.y1}px`;
        hop.style.width = `${khung.x2 - khung.x1}px`;
        hop.style.height = `${khung.y2 - khung.y1}px`;
      }
      if (k.frame === 0) {
        k.frame = requestAnimationFrame(() => {
          k.frame = 0;
          apDungKhung(k, el);
        });
      }
      return true;
    },
    [apDungKhung],
  );

  const ketThucKhungChon = useCallback(() => {
    const k = khungChonRef.current;
    khungChonRef.current = null;
    if (!k) return;
    if (k.frame !== 0) cancelAnimationFrame(k.frame);
    // Khung hình chót còn nằm trong ref: áp nốt để cú thả không mất vài pixel cuối.
    if (k.mo && !k.huy && timelineRef.current) apDungKhung(k, timelineRef.current);
    if (khungRef.current) khungRef.current.hidden = true;
  }, [apDungKhung]);

  const huyKhungChon = useCallback(() => {
    const k = khungChonRef.current;
    if (!k || !k.mo || k.huy) return;
    k.huy = true;
    if (k.frame !== 0) {
      cancelAnimationFrame(k.frame);
      k.frame = 0;
    }
    if (khungRef.current) khungRef.current.hidden = true;
    useStore.getState().chonSegmentTheoKhung(k.chonTruoc, false, k.neoTruoc);
  }, []);

  /**
   * Window-level listeners while scrubbing, so the drag survives the pointer leaving the timeline.
   *
   * `updateTimeFromPointer` is in the dependency list on purpose: it closes over the current zoom,
   * and without it a scrub that started before a zoom change would keep converting pixels to
   * seconds at the old scale.
   */
  useEffect(() => {
    if (!isScrubbing) return;

    const onMove = (e: MouseEvent) => {
      // Khung chọn đã mở thì con chuột thuộc về nó — đầu đọc đứng lại ở chỗ vừa bấm.
      if (keoKhungChon(e)) return;
      updateTimeFromPointer(e);
    };
    const onUp = () => {
      ketThucKhungChon();
      setIsScrubbing(false);
    };
    // Escape giữa cú kéo khung: trả vùng chọn về trước cú kéo, chuột im cho tới khi thả.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') huyKhungChon();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [isScrubbing, updateTimeFromPointer, keoKhungChon, ketThucKhungChon, huyKhungChon]);

  /** Close the overlay menu the way every other menu closes: click away, or Escape. */
  useEffect(() => {
    if (!isOverlayMenuOpen) return;

    const onPointerDown = (e: MouseEvent) => {
      if (!overlayMenuRef.current?.contains(e.target as Node)) setIsOverlayMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOverlayMenuOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOverlayMenuOpen]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  /** Sets the zoom so the whole source fits the visible width. Shared with Shift+Z. */
  const handleFitToWindow = () => {
    const zoom = zoomToFitSpan(timelineRef.current?.clientWidth ?? 0, rulerDuration);
    if (zoom !== null) setTimelineZoom(zoom);
  };

  // Group rows are section headers that contain other rows; they arrive unticked because exporting
  // one would write its children's footage a second time. The source bar is not a clip at all. Both
  // are excluded from the "all kept?" test, so the button does not sit on DESELECT_ALL forever over
  // rows SELECT_ALL is never allowed to tick.
  const exportable = segments.filter((s) => !s.isGroup && !s.isSource);
  const allRetained = exportable.length > 0 && exportable.every((s) => s.isRetained);
  const keepCount = exportable.filter((s) => s.isRetained).length;
  const outputCount = useMemo(() => countExportUnits(segments), [segments]);

  /* ĐO THANH CÔNG CỤ THẬT cho sàn timeline: `<Toolbar wrap>` có thể rớt thành hai hàng (84 px), còn một hằng
     cộng sẵn trong `timelineMinPx` thì xén lane dưới cùng. Đo `offsetHeight` (pixel layout, không nhân zoom —
     cùng hệ với `timelineMinPx`) SAU MỖI COMMIT chứ không chỉ qua ResizeObserver: webview không composite thì
     ResizeObserver im lặng (xem `CutWorkspace`). Ghi vào `useCongCu` (store giao diện) — không phải
     `useStore`, vì con số này không thuộc lịch sử undo. `datTimelineToolbarPx` tự bỏ số trùng. */
  const toolbarRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = toolbarRef.current;
    if (el) useCongCu.getState().datTimelineToolbarPx(el.offsetHeight);
  });
  React.useEffect(() => {
    const el = toolbarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => useCongCu.getState().datTimelineToolbarPx(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /**
   * Whether SPLIT would do anything, computed on the same terms the store uses.
   *
   * `splitSegmentAtCurrentTime` early-returns in silence when nothing straddles the playhead, and Magnet is
   * off by default so gaps are normal — without this the button looks enabled and does nothing over a gap
   * or within a fifth of a second of a clip edge.
   */
  const canSplit = useStore((s) =>
    s.segments.some(
      (seg) =>
        s.currentTime > seg.timelineStart + MIN_SPLIT_GAP_SEC &&
        s.currentTime < timelineEnd(seg) - MIN_SPLIT_GAP_SEC,
    ),
  );

  /**
   * Attaches a new add-in to whichever exportable clip sits under the playhead.
   *
   * This is what makes the add-in visible to the exporter at all: the cut task's add-in list is
   * built from `overlayIds` / `musicIds`, and a clip with either is cut with a re-encode while the
   * others still stream-copy. Without the attachment the operator would place an overlay and the
   * export would silently ignore it — so a failure to attach is reported rather than swallowed.
   */
  const attachToClipUnderPlayhead = (
    kind: 'overlay' | 'music',
    id: string,
    atSec: number,
  ): boolean => {
    // Không có clip xuất được thì thanh MASTER dưới playhead nhận — các mảnh cắt ra sau
    // thừa kế. Thông điệp nói đúng sự thật của từng trường hợp (xem addInHostAt).
    const host = addInHostAt(useStore.getState().segments, atSec);
    if (!host) return false;
    if (kind === 'overlay') attachOverlayToSegment(host.segment.id, id);
    else attachMusicToSegment(host.segment.id, id);
    if (host.kind === 'master') setNotice(t(MASTER_NOTICE));
    else warnIfHostSkipped(host.segment);
    return true;
  };

  /**
   * A clip set to SKIP is never written, so an add-in attached to one is not exported either.
   *
   * `exportableSegmentAt` filters section headers and the source bar but deliberately not
   * `isRetained` — attaching to an unticked clip is a reasonable thing to do while building a list,
   * and refusing it would be worse. What it must not do is claim in the badge that the item is
   * burned in, so the attachment stands and the reason is said out loud.
   */
  function warnIfHostSkipped(clip: VideoSegment): void {
    if (clip.isRetained) return;
    setNotice(
      t('Added to "{clip}", which is set to SKIP - it will not be exported until you tick KEEP on that clip.', { clip: clip.tag }),
    );
  }

  /** The one-click fix behind the NO_CLIP / MOVED badge. `host` is what the item is sitting over. */
  const attachAddIn = (
    kind: 'overlay' | 'music',
    addInId: string,
    host: VideoSegment | undefined,
  ): void => {
    if (!host) return;
    reattachAddIn(kind, addInId, host.id);
    warnIfHostSkipped(host);
  };

  /**
   * Adds a music bed from the engine's picker.
   *
   * The picker, not a throwaway `<input type="file">`: inside the Tauri webview that input hands
   * back a `Blob` with no filesystem path, so the track could be placed, faded, positioned — and
   * then never burned in, because FFmpeg had nothing to open. `MediaRef` carries both halves, the
   * `url` for this preview and the `path` for the render.
   */
  /**
   * ĐẶT MỘT FILE ÂM THANH LÊN LANE AUDIO tại đầu phát — MỘT đường cho hai cửa: «Tệp âm thanh…» (hộp chọn file)
   * và «Giọng đọc AI…» (HM-AI-21, file WAV vừa đọc xong). Thân dưới đây là nguyên văn phần sau-khi-đo của
   * `handleAddMusicFile` cũ; tách ra để giọng đọc không dựng một `MusicTrack` thứ hai bằng tay.
   * `fadeSec`: dải nhạc fade 1 s (như cũ); giọng đọc 0 — xem `FADE_GIONG_DOC_SEC`.
   */
  const datFileAmThanhVaoLane = (media: MediaRef, measured: number | null, fadeSec = 1): void => {
    // Read the playhead now rather than closing over it: the dialog may have been open a while
    // and the operator may have moved on.
    const startTime = useStore.getState().currentTime;
    const id = newId('music');
    const duration = measured ?? UNMEASURED_MUSIC_SEC;

    const track: MusicTrack = {
      id,
      title: media.name,
      audioUrl: media.url,
      sourcePath: media.path,
      // 0 until a left trim moves the in-point into the file. Written now so the field is never
      // undefined on a track the exporter has to reason about.
      sourceOffsetSec: 0,
      sourceDurationSec: measured ?? 0,
      startTime,
      duration,
      volume: 0.8,
      isMuted: false,
      fadeInSec: fitFade(fadeSec, duration),
      fadeOutSec: fitFade(fadeSec, duration),
    };

    /* `false` = mọi hàng tiếng khoá — store đã nói lý do; không chọn, không gắn một id không tồn tại vào clip (B-T2 —
       cùng khuôn bốn nút «Thêm…» của lane Lớp phủ). */
    if (!addMusicTrack(track)) return;
    setSelectedMusicTrackId(id); // Chọn ngay dải vừa thêm, inspector đổi sang Nhạc
    const attached = attachToClipUnderPlayhead('music', id, startTime);

    if (!measured) {
      setNotice(
        t('Could not read the length of {name}. Placed at {seconds}s - drag its right edge to set the real length.', { name: media.name, seconds: UNMEASURED_MUSIC_SEC }),
      );
    } else if (!attached) {
      setNotice(t(ORPHAN_NOTICE));
    }
  };

  /**
   * HẾT HÀNG MỞ THÌ KHÔNG MỞ HỘP CHỌN FILE (B-T2, 25/09). Store vẫn từ chối sau cùng (`addMusicTrack`/`addOverlay`), nhưng
   * mở hộp thoại, bắt chọn file, đo độ dài rồi mới nói «chưa thêm gì» là một nút không nên tồn tại. Cùng lời, cùng loa
   * với lời từ chối của store.
   */
  const hetHangMo = (kind: 'overlay' | 'audio'): boolean => {
    if (hangMoChoMon(useStore.getState().tracks, undefined, kind) !== null) return false;
    storeNotice(
      'warn',
      kind === 'overlay'
        ? 'Every overlay track is locked, so nothing was added. Unlock a track and try again.'
        : 'Every audio track is locked, so nothing was added. Unlock a track and try again.',
    );
    return true;
  };

  const handleAddMusicFile = async () => {
    if (isPicking) return;
    if (hetHangMo('audio')) return;
    setIsPicking(true);

    try {
      const media = await pickMedia('audio');
      // Cancelling a file dialog is not an error and must not produce a message.
      if (!media) return;

      const measured = await doDoDaiAmThanh(media.url);
      datFileAmThanhVaoLane(media, measured);
    } catch (error) {
      setNotice(t('Could not open the audio picker: {error}', { error: describeError(error) }));
    } finally {
      setIsPicking(false);
    }
  };

  /** The image half of the same story. See `handleAddMusicFile`. */
  const handleAddOverlayImage = async () => {
    if (isPicking) return;
    setIsOverlayMenuOpen(false);
    if (hetHangMo('overlay')) return;
    setIsPicking(true);

    try {
      const media = await pickMedia('image');
      if (!media) return;

      if (!(await probeImage(media.url))) {
        // No-op on desktop, where the url is an asset path; in the browser this is the only thing
        // that frees the blob the picker just created.
        releaseWebMedia(media.path);
        setNotice(t('Could not read {name} as an image, so it was not added.', { name: media.name }));
        return;
      }

      const startTime = useStore.getState().currentTime;
      const id = newId('ov');

      const overlay: OverlayItem = {
        id,
        type: 'image',
        contentUrl: media.url,
        sourcePath: media.path,
        text: media.name,
        startTime,
        duration: DEFAULT_IMAGE_OVERLAY_SEC,
        positionX: 50,
        positionY: 50,
        opacity: 1,
        // Lớp mới sinh ra ở ĐỜI LUẬT CỠ 2 — kéo được tới phủ kín khung (core/coKhungHinh.ts).
        luatCo: LUAT_CO_MOI,
      };

      // `false` = mọi hàng lớp phủ khoá — store đã nói lý do; không gắn một id không tồn tại vào clip (B-T2).
      if (!addOverlay(overlay)) return;
      if (!attachToClipUnderPlayhead('overlay', id, startTime)) setNotice(t(ORPHAN_NOTICE));
      setSelectedOverlayId(id); // chọn ngay món vừa thêm, inspector đổi theo
    } catch (error) {
      setNotice(t('Could not open the image picker: {error}', { error: describeError(error) }));
    } finally {
      setIsPicking(false);
    }
  };

  /**
   * THÊM MỘT ĐOẠN B-ROLL — cùng khuôn `handleAddOverlayImage` ngay trên.
   *
   * KHÁC ẢNH ĐÚNG MỘT CHỖ, và chỗ ấy đáng một câu: độ dài mặc định của thẻ là ĐỘ DÀI THẬT CỦA
   * FILE, không phải một hằng số. Một tấm ảnh không có độ dài nên 5 giây là một con số hợp lý
   * tuỳ tiện; một đoạn video thì có, và đặt nó 5 giây là người dựng lập tức phải kéo mép phải —
   * mỗi lần, cho mọi đoạn. Đo không ra (codec thẻ `<video>` không giải được, mà FFmpeg vẫn
   * dựng được) thì rơi về hằng số và nói thẳng ra rằng nó là con số chưa đo.
   */
  const handleAddBroll = async () => {
    if (isPicking) return;
    setIsOverlayMenuOpen(false);
    if (hetHangMo('overlay')) return;
    setIsPicking(true);

    try {
      const media = await pickMedia('video');
      if (!media) return;

      const measured = await doDoDaiVideo(media.url);
      const startTime = useStore.getState().currentTime;
      const id = newId('ov');
      const duration = measured ?? DEFAULT_BROLL_SEC;

      const overlay: OverlayItem = {
        id,
        type: 'video',
        contentUrl: media.url,
        sourcePath: media.path,
        text: media.name,
        startTime,
        duration,
        // 0 cho tới khi mép trái bị kéo. Ghi ngay để trường này không bao giờ undefined trên một
        // đoạn mà exporter phải suy luận — cùng nếp với `sourceOffsetSec` của dải nhạc.
        sourceInSec: 0,
        // HM-FC-31: CÙNG con số vừa làm độ dài mặc định — trần mép phải (core/doDaiBroll.ts). Đo không ra
        // thì để trống: hàng đo lười (useDoDaiBroll) hỏi thêm ffprobe, rồi ghi số hay 0 «không đo được».
        ...(measured ? { sourceDurationSec: measured } : {}),
        positionX: 50,
        positionY: 50,
        opacity: 1,
        luatCo: LUAT_CO_MOI,
      };

      if (!addOverlay(overlay)) return; // mọi hàng lớp phủ khoá (B-T2) — xem `handleAddOverlayImage`
      if (!attachToClipUnderPlayhead('overlay', id, startTime)) setNotice(t(ORPHAN_NOTICE));
      setSelectedOverlayId(id);
      if (!measured) {
        setNotice(
          t('Could not read the length of {name}. Placed at {seconds}s - drag its right edge to set the real length.', { name: media.name, seconds: DEFAULT_BROLL_SEC }),
        );
      }
    } catch (error) {
      setNotice(t('Could not open the video picker: {error}', { error: describeError(error) }));
    } finally {
      setIsPicking(false);
    }
  };

  /**
   * THÊM MỘT LỚP HIỆU CHỈNH — cùng khuôn `handleAddTextOverlay` ngay dưới.
   *
   * Lớp sinh ra RỖNG (không núm nào khác 0, không LUT) và vì thế KHÔNG dựng mắt lọc nào: nó chưa
   * làm clip nào stale, chưa ép clip nào nén lại. Đúng trạng thái «vừa thêm, chưa vặn gì».
   * Gắn vào clip dưới playhead để nó không sinh ra đã mồ côi — cùng câu với chữ và ảnh.
   */
  const handleAddAdjustLayer = () => {
    const startTime = useStore.getState().currentTime;
    const id = newId('ov');
    const daThem = addOverlay({
      id,
      type: 'adjust',
      startTime,
      duration: DEFAULT_TEXT_OVERLAY_SEC,
      /* Lớp hiệu chỉnh KHÔNG có hình học trên khung hình — nó không vẽ gì, không kéo được trên
         stage. Hai con số này chỉ để nó hợp kiểu `OverlayItem`; `overlayBox` trả null cho nó. */
      positionX: 50,
      positionY: 50,
      opacity: 1,
    });
    setIsOverlayMenuOpen(false);
    if (!daThem) return; // mọi hàng lớp phủ khoá (B-T2) — xem `handleAddOverlayImage`
    if (!attachToClipUnderPlayhead('overlay', id, startTime)) setNotice(t(ORPHAN_NOTICE));
    setSelectedOverlayId(id);
  };

  const handleAddTextOverlay = () => {
    const startTime = useStore.getState().currentTime;
    const id = newId('ov');

    const daThem = addOverlay({
      id,
      type: 'text',
      /* CHỮ RỖNG, KHÔNG PHẢI 'Text Overlay': chữ Anh sẽ nung thẳng vào file nếu người dùng quên sửa. «Chưa gõ»
         là một trạng thái thật: exporter coi caption rỗng là «chưa xong, không phải lỗi»
         (`splitLines(...).length === 0` ⇒ bỏ qua), nên rỗng = không nung — không cần so chuỗi mặc định theo
         ngôn ngữ. Stage vẽ mờ `t('Enter text')` để lớp vẫn thấy và bấm được; inspector nhận focus + chọn hết
         ngay khi thêm (`requestOverlayInspect`). */
      text: '',
      startTime,
      duration: DEFAULT_TEXT_OVERLAY_SEC,
      positionX: 50,
      positionY: 80,
      // 40px@720 (≈5,6% khung): 24 trên stage laptop là hạt bụi không bấm nổi. Overlay đã lưu giữ cỡ của nó.
      fontSize: DEFAULT_TEXT_FONT_SIZE,
      color: '#ffffff',
      opacity: 1,
    });
    if (!daThem) {
      setIsOverlayMenuOpen(false);
      return; // mọi hàng lớp phủ khoá (B-T2) — xem `handleAddOverlayImage`
    }
    if (!attachToClipUnderPlayhead('overlay', id, startTime)) setNotice(t(ORPHAN_NOTICE));
    /* Chọn ngay món vừa thêm và bung inspector với ô Nội dung đã focus — CapCut làm vậy, và với chữ mặc định
       rỗng thì đây là bước duy nhất cho người dùng biết «gõ vào đâu». */
    requestOverlayInspect(id);
    setIsOverlayMenuOpen(false);
  };

  /* NÚT XOÁ VÀ NÚT GỘP PHẢI ĐỌC CÙNG MỘT SỰ THẬT: hỏi CON SỐ ĐÃ LỌC (`mergeableCount`) cộng các vùng chọn
     khác, không hỏi riêng `selectedSegmentId` hay độ dài mảng thô. Hỏi thiếu thì quây 4 clip mà nút XOÁ xám
     cạnh «Gộp (4)» sáng; hỏi độ dài mảng thì `selectedSegmentIds = ['c-1']` không clip neo làm nút XOÁ sáng
     mà `xoaVungChon()` không xoá gì. Nút sáng đúng khi có thứ để xoá. */
  const hasAnySelection = Boolean(
    mergeableCount > 0 ||
      selectedSegmentId ||
      selectedOverlayId ||
      selectedOverlayCount > 0 ||
      selectedMusicTrackId,
  );

  /**
   * One plain sentence per toggle, describing what it is doing right now.
   *
   * "Magnet", "Snap" and "Linkage" are editor jargon and the operator is not an editor, so the
   * tooltip states the consequence rather than restating the name. It changes with the state,
   * because "what will happen if I drag something" is a different answer in each.
   */
  // The trim caveat is not a hedge. `updateSegment` deliberately never re-packs (renaming a clip must not
  // move every clip), and both trim paths go through it — so with MAGNET on, right-trimming a clip really
  // does leave a gap on a track this button calls gapless, until the next drag or delete closes it. Saying
  // "no gaps" flatly would contradict the screen.
  /* Mỗi tooltip ≤ MỘT câu, nói hệ quả chứ không nhắc lại tên. */
  const magnetTitle = mainTrackMagnet
    ? t('Magnet on: clips sit in one gapless line - moving or deleting one closes the gap behind it.')
    : t('Magnet off: clips stay exactly where you drop them, gaps allowed.');
  const snapTitle = autoSnapping
    ? t('Snap on: edges jump to the playhead, the start or another clip while you drag.')
    : t('Snap off: nothing jumps - everything lands exactly where you let go.');
  const hitNhipTitle = !autoSnapping
    ? t('Beat snap works while Snap is on.')
    : hitNhip
      ? t('Beat snap on: dragged edges also stick to the beats of the music track.')
      : t('Beat snap off: edges ignore the beats of the music track.');
  const linkageTitle = trackLinkage
    ? t('Linkage on: overlays and audio sitting on a clip move with it.')
    : t('Linkage off: overlays and audio stay put when the clip under them moves.');

  /**
   * All three toggles render the same <Switch>, so on and off read identically across them.
   *
   * The state is never carried by colour alone: the thumb sits at one end of the track or the other, and a
   * position survives greyscale. Each button keeps its own `aria-pressed`, which says the same thing to a
   * screen reader. The icon beside each name does not flip colour with the state — the switch IS the state,
   * and the icon is part of the control's name, so it takes the name's ink.
   */

  /*
   * The caps buttons in this toolbar carry `className="text-label"` directly. That is safe only because
   * `ui/cn.ts` registers the type tokens as font sizes: stock tailwind-merge files a bare theme name under
   * TEXT COLOUR, so `text-label text-danger` would drop one of the two (a button at 13px beside 11px ones).
   */

  return (
    /* NO `border-t`: above this pane is the resize handle strip (`bg-canvas` #F7F6FE) and this pane is
       `bg-surface` #FFFFFF — a line restating a tone change the eye already has is line-work, not information.
       The handle's own 40x6 `rounded-full` grip marks the draggable edge: a shape saying "grab here" rather
       than a rule saying "there is an edge here". */
    <div className="flex h-full select-none flex-col bg-surface text-ink">
      {/* Timeline Control Header (CapCut Toolbar Style).

          Every control in this bar is 28px — the small-button height — so the two ends share one baseline:
          SPLIT / UNDO / REDO / DELETE / SELECT_ALL on the left, the notice, the three state toggles and the
          zoom stepper on the right. `wrap` because at a narrow window the right-hand group drops to a second
          line rather than pushing the zoom slider off the pane.

          SEPARATION BELOW THE BAR IS `shadow-resting`, NOT A HAIRLINE: on a 1280px-wide bar the soft pool
          describes the bar's own shape and reads as lift (the same shadow on dozens of 61px clips reads as
          dirt — which is why lane items take `shadow-flat`). The ruler timecodes under the pool stay above
          5.8:1.

          `relative z-10` IS LOAD-BEARING: the scroll grid below is a later sibling WITH ITS OWN BACKGROUND
          (`bg-canvas`), and in CSS paint order a later in-flow sibling's background is painted over an earlier
          one's shadow — without a stacking context the pool would be drawn and immediately covered up. */}
      <Toolbar
        ref={toolbarRef}
        data-timeline-toolbar=""
        grow
        wrap
        gap="between"
        className="relative z-10 shrink-0 bg-surface px-4 py-2 shadow-resting"
      >
        {/*
          NỬA TRÁI — BA NHÓM THEO LOẠI VIỆC, KHÔNG PHẢI MỘT HÀNG MƯỜI NÚT.
          ════════════════════════════════════════════════════════════════════════════════════════
          Khoảng cách lấy đúng bậc của bảng token — 8 px TRONG một nhóm (`Toolbar` mặc định), 12 px GIỮA hai nhóm
          (`gap="between"` của thẻ bọc) — và HAI vạch `Divider` cắt ở chỗ đổi LOẠI VIỆC, không cắt ngang một nhóm:

              [ CHIA ĐÔI · GỘP · XOÁ ] │ [ ↺ ↻ ] │ [ CHỌN TẤT CẢ · DỰNG HIGHLIGHT · XOÁ WATERMARK ]
                sửa bản cắt              lịch sử     ăn vào VÙNG CHỌN (xem ghi chú của nhóm 3 —
                                                     ba nút này BUỘC phải chung một thẻ cha)

          THỨ BẬC ĐỌC BẰNG HẠNG NÚT, KHÔNG BẰNG MỘT NÚT XANH THỨ HAI. Lệnh sửa bản cắt và hai công cụ lô là
          `secondary` — viên thuốc trắng có viền; lịch sử và chọn-tất-cả là `ghost` — phẳng, không viền (thứ bậc ấy
          sống cả BÊN TRONG nhóm 3). Thêm một nút `primary` ở đây thì sai hai lần: màn này đã có đúng một hành động
          xanh (BẮT ĐẦU RENDER trên header), và CHIA ĐÔI phần lớn thời gian đang `disabled` — một nút xanh mờ 50%
          là lời hứa hỏng chứ không phải một thứ bậc.

          `wrap`: nhóm nào không đủ chỗ thì rớt xuống dòng dưới, thay vì cả hàng tràn ra ngoài. */}
        <Toolbar wrap gap="between">
          <Toolbar>
            {/* NHÓM 1 — LỆNH SỬA BẢN CẮT. Ba việc cùng một loại: cắt đôi, gộp lại, xoá đi. */}
            {/* Disabled rather than silent: the store early-returns when nothing straddles the playhead, so a live
                button would do nothing at all over a gap — and this toolbar owns a notice channel for that. */}
            <Button
              size="sm"
              onClick={() => splitSegmentAtCurrentTime()}
              disabled={!canSplit}
              title={
                canSplit
                  ? t('Split the clip under the playhead in two')
                  : segments.length === 0
                    ? t('Import a cut list first - there is no clip to split')
                    : t('Move the playhead inside a clip to split it. It is over a gap, or too close to a clip edge.')
              }
              icon={<Scissors className="text-brand" />}
            >
              {t('Split')}
            </Button>

            {/* HM-FC-21: gợi ý điểm cắt (cảnh · khung đen) cho băng KHÔNG có nhật ký — tự ẩn khi đã có CSV. */}
            <NutGoiYCat />

            {/* MERGE: các clip đang chọn (Cmd-click từng clip) vào chung MỘT nhóm — render
                sẽ cắt từng mảnh rồi nối thành một file, theo thứ tự trên timeline. UNMERGE gỡ nhóm
                của clip đang chọn. Hai nút chung một chỗ vì là hai chiều của cùng một việc. */}
            {selectedMergeGroupId ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => unmergeGroup(selectedMergeGroupId)}
                title={t('Break this merge group apart - each clip goes back to its own file')}
                icon={<Ungroup className="text-brand" />}
              >
                {t('Unmerge')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => mergeSelectedSegments()}
                disabled={mergeableCount < 2}
                title={
                  mergeableCount < 2
                    ? t('Cmd-click (Ctrl on Windows) two or more clips, or Shift-click to take a whole run')
                    : mergeSameSource
                          ? t('Join the selected clips into ONE exported file, in timeline order')
                          : t('Join clips from different sources into ONE file. They will be normalised and re-encoded so the joins stay playable.')
                }
                icon={<Combine className="text-brand" />}
              >
                {/* Số clip đang chọn nằm ngay trên nút: người dựng biết mình sắp gộp mấy đoạn mà
                    không phải đếm lại các huy hiệu số trên timeline. */}
                {mergeableCount >= 2 ? t('Merge ({n})', { n: mergeableCount }) : t('Merge')}
              </Button>
            )}

            {soNguon > 1 && allMergeableCount >= 2 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => mergeAllSegments()}
                title={t('Merge every video clip and full source on the track into ONE exported file')}
                icon={<Combine className="text-brand" />}
              >
                {t('Merge all sources ({n})', { n: allMergeableCount })}
              </Button>
            ) : null}

            <Button
              size="sm"
              /* MỘT LỜI GỌI, KHÔNG PHẢI BA: `selectedSegmentId` chỉ là clip NEO của vùng chọn, nên
                 `deleteSegment(selectedSegmentId)` quây 5 clip mà mất ĐÚNG MỘT. Cả ba cửa (phím · nút này · mục XOÁ
                 của menu chuột phải) gọi đúng `xoaVungChon()` của store — xem chú thích của nó. */
              onClick={() => xoaVungChon()}
              disabled={!hasAnySelection}
              className="text-danger"
              title={t('Delete the selected clip or layer')}
              icon={<Trash2 />}
            >
              {/* Cái nút NÓI ĐÚNG cái nó sắp làm, đúng nếp nút GỘP ngay bên trái đã in số. Ghép từ khoá `Delete` đã
                  có thay vì khai một khoá `Delete ({n})` mới: bản VI ra «Xoá (5)» mà không đẻ thêm một dòng từ điển.
                  ĐẾM BẰNG `mergeableCount` (đã lọc thanh nguồn + hàng nhóm), KHÔNG bằng độ dài mảng thô:
                  `deleteSelectedSegments` lọc, nên nhãn phải lọc theo — kẻo «Xoá (4)» mà chỉ xoá 2. */}
              {mergeableCount > 1
                ? `${t('Delete')} (${mergeableCount})`
                : selectedOverlayCount > 1
                  ? `${t('Delete')} (${selectedOverlayCount})`
                  : t('Delete')}
            </Button>
          </Toolbar>

          <Divider orientation="vertical" />

          <Toolbar>
            {/* LỊCH SỬ — hai nút chỉ-icon, PHỤ TRỢ chứ không phải lệnh cắt: `ghost` (mặc định của `IconButton`),
                đứng ngoài nhóm lệnh cắt. Một cặp mũi tên có viền chen giữa hai nhãn chữ là chỗ nhịp của cả hàng bị
                gãy. */}
            <IconButton
              size="sm"
              onClick={undo}
              disabled={undoDepth === 0}
              title={t('Undo')}
              aria-label={t('Undo')}
            >
              <Undo2 />
            </IconButton>

            <IconButton
              size="sm"
              onClick={redo}
              disabled={redoDepth === 0}
              title={t('Redo')}
              aria-label={t('Redo')}
            >
              <Redo2 />
            </IconButton>
          </Toolbar>

          <Divider orientation="vertical" />

          {/*
            NHÓM 3 — MỌI THỨ ĂN VÀO VÙNG CHỌN, VÀ BA NÚT NÀY PHẢI CHUNG MỘT THẺ CHA.
            Gate `check:cut:watermark:ui` (tầng E) đòi ĐÚNG `nutHl.parentElement === nutBoChon.parentElement` —
            phép duy nhất chặn ai đó lặng lẽ dời DỰNG HIGHLIGHT / XOÁ WATERMARK về cột Phiên, nơi chúng không được
            nhìn thấy. Cụm ấy có nghĩa thật: CHỌN TẤT CẢ đánh dấu vùng chọn, hai công cụ kia TIÊU THỤ vùng chọn ấy.

            Thứ bậc bên trong cụm: CHỌN TẤT CẢ là `ghost`, hai công cụ là `secondary`. */}
          <Toolbar>
            {/* Select / Deselect All Retained Clips */}
            <Button
              size="sm"
              variant="ghost"
              /* `ghost`: CHỌN TẤT CẢ đánh dấu clip nào được xuất — nó phục vụ lệnh
                 cắt chứ không phải là một lệnh cắt. Phẳng, không viền, đứng cùng hạng với
                 HOÀN TÁC / LÀM LẠI bên cạnh. */
              onClick={() => selectAllRetained(!allRetained)}
              disabled={exportable.length === 0}
              // Same treatment as UNDO / REDO / DELETE beside it: `<Button>` carries `disabled:opacity-50
              // disabled:cursor-not-allowed` itself, so the disabled state is styled once for every button in the app.
              title={t('Keep or skip every clip in the cut list. Section headers and the source bar are never ticked - exporting either would write the same footage twice.')}
              icon={
                allRetained ? (
                  <CheckSquare className="text-brand" />
                ) : (
                  <Square className="text-ink-mute" />
                )
              }
            >
              {allRetained ? t('Deselect all') : t('Select all')}
            </Button>

            {/* ══ HAI CÔNG CỤ CỦA BƯỚC CUSTOM ═════════════════════════════════════════════════════════
                Đứng ở ĐÂY vì cả hai ăn vào VÙNG CHỌN CỦA TIMELINE, và đây là chỗ mọi lệnh về vùng chọn sống: SPLIT ·
                MERGE · DELETE · SELECT/DESELECT ALL. Một lệnh về vùng chọn đặt cách xa vùng chọn 900 px (cuối cột
                Phiên) thì không ai thấy.

                KHÔNG LÊN `PipelineBar`: thanh pipeline là chuỗi bước BẮT BUỘC (SOURCE → LOG → CUT → RENDER); thêm một
                nút vào đó là nói rằng ai cũng phải đi qua nó, mà đa số buổi cắt không có watermark nào để xoá và
                không dựng highlight.

                Hạng `secondary`, không mờ đi: nút mờ là quay lại đúng lỗi «không thấy». Không có `Divider` giữa CHỌN
                TẤT CẢ và hai nút này: nó cắt đôi một cụm mà gate lẫn lý lẽ đều bảo là MỘT (xem ghi chú của nhóm 3). */}
            <Button
              size="sm"
              variant="secondary"
              onClick={moHighlight}
              /* TRẠNG THÁI ĐỌC ĐƯỢC TRÊN NÚT: công cụ đang mở thì nút «đang bấm». Hai công
                 cụ loại trừ nhau (`congCu.ts`), nên bấm nút này khi watermark đang mở là watermark
                 tự đóng — nút kia hạ `aria-pressed` cùng lượt vẽ. */
              aria-pressed={congCuSanKhau === 'highlight'}
              icon={<Sparkles className="text-brand" />}
              /* Tooltip nói NÓ LÀM GÌ, không nói nó tên gì — câu trả lời phải ở ngay trên nút, không nằm trong một
                 tài liệu. */
              title={t('Pick a music track, measure its beat, then lay a draft cut of your best clips on that beat. The result is real clips on the timeline that you keep editing - not a rendered file - and the whole build is one undo step.')}
            >
              {t('Build highlight')}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={moWatermark}
              disabled={soNguon === 0}
              aria-pressed={congCuSanKhau === 'watermark'}
              icon={<Eraser className="text-brand" />}
              /* Chip đếm: lô chạy trong Rust và sống lâu hơn khung duyệt, nên số mục còn chạy phải
                 nhìn thấy được từ ngoài — nếu không thì đóng khung duyệt là mất dấu cả lô. */
              trailing={
                watermarkDangChay > 0 ? (
                  <Chip size="micro" shape="square" tone="blue">
                    {watermarkDangChay}
                  </Chip>
                ) : undefined
              }
              title={
                soNguon === 0
                  ? t('Load a video with SOURCE first - there is no file to scan.')
                  : t('Scan the SELECTED clips for the Gemini / Flow watermark and show the region right on the preview. With nothing selected it scans every loaded source.')
              }
            >
              {t('Remove watermark')}
            </Button>
          </Toolbar>
        </Toolbar>

        {/* CapCut Toggles & Zoom Controls */}
        <Toolbar gap="between">
          {/* The full text lives in `title` as well: the chip truncates, and a truncated reason for
              a missing overlay is no reason at all. The triangle stays: an alert must not be one
              colour and nothing else.

              A red <Chip> raised to the 28px small-control height, because it is the one thing in
              this row that is clickable rather than a label — the button around it owns the handler
              and the focus ring, exactly as the three toggles below wrap a <Switch>. */}
          {notice && (
            <button
              onClick={() => setNotice(null)}
              className="inline-flex rounded-control"
              title={`${notice}\n\n${t('Click to dismiss')}`}
            >
              <Chip
                tone="red"
                icon={<AlertTriangle className="shrink-0 text-danger" />}
                className="h-control-sm max-w-[240px] px-2.5 text-caption"
              >
                <span className="truncate">{notice}</span>
              </Chip>
            </button>
          )}

          {/* CÔNG CỤ ĐANG CẦM — một `SegmentedControl` chứ không phải một `Switch` thứ tư, và đó
              là khác biệt về LOẠI điều khiển chứ không phải về gu. MAGNET / SNAP / LINKAGE là ba
              CỜ độc lập, mỗi cái bật tắt riêng; mũi tên và lưỡi dao là MỘT lựa chọn hai đường, bao
              giờ cũng đúng một cái đang cầm. Vẽ nó thành công tắc là hứa rằng có thể tắt cả hai.
              Vì thế nó cũng đứng thành cụm riêng, ngăn với ba cờ bằng một `Divider` — cùng lý lẽ
              đã ghi cho vạch ngăn giữa ba cờ và cụm zoom.

              Có nút nhìn thấy được chứ không chỉ có phím tắt: một chế độ chỉ đổi được bằng phím B
              là một chế độ mà người dùng rơi vào bằng cách gõ nhầm rồi không biết đường ra. Ở đây
              trạng thái luôn đọc được, và bấm chuột là thoát. */}
          <Toolbar>
            <SegmentedControl
              size="sm"
              value={toolMode}
              onChange={(v) => setToolMode(v)}
              options={[
                {
                  value: 'select' as const,
                  label: <MousePointer2 className="size-3.5" />,
                  'aria-label': t('Select tool'),
                  title: t('SELECT (A): click to pick a clip, drag to move it.'),
                },
                {
                  value: 'blade' as const,
                  label: <Scissors className="size-3.5" />,
                  'aria-label': t('Blade tool'),
                  title: t(
                    'BLADE (B): click a clip to cut it there. Within 8 px of the REC line the cut snaps exactly onto it. Drag REC on the ruler, or hold Alt to drag it over a clip. Escape or A goes back to the arrow.',
                  ),
                },
              ]}
            />
          </Toolbar>

          <Divider orientation="vertical" />

          {/* The three CapCut state toggles are one group, so they sit at the group gap of 8 — 12 belongs between
              them and the zoom stepper, which is a different kind of control.

              EACH BUTTON CARRIES AN `aria-label`, AND THAT IS NOT COSMETIC. The word MAGNET / SNAP / LINKAGE is
              `hidden sm:inline`, so on a narrow window it contributes nothing to the accessible name, and a <Switch>
              draws no words (its track is aria-hidden) — without a label the button announces as unnamed at exactly
              the width where the operator can least guess what it is. */}
          <Toolbar>
            {/* Main Track Magnet Toggle */}
            <button
              onClick={toggleMainTrackMagnet}
              aria-pressed={mainTrackMagnet}
              aria-label={t('Magnet')}
              className="inline-flex rounded-control"
              title={magnetTitle}
            >
              <Switch
                on={mainTrackMagnet}
                name={
                  <span className="inline-flex items-center gap-1.5">
                    <Magnet className="size-3.5" />
                    <span className="hidden sm:inline">{t('Magnet')}</span>
                  </span>
                }
              />
            </button>

            {/* Auto Snapping Toggle */}
            <button
              onClick={toggleAutoSnapping}
              aria-pressed={autoSnapping}
              aria-label={t('Snap')}
              className="inline-flex rounded-control"
              title={snapTitle}
            >
              <Switch
                on={autoSnapping}
                name={
                  <span className="inline-flex items-center gap-1.5">
                    <Target className="size-3.5" />
                    <span className="hidden sm:inline">{t('Snap')}</span>
                  </span>
                }
              />
            </button>

            {/* HM-FC-05 · Hít nhịp — cạnh SNAP vì nó chỉ thêm mốc vào đúng nam châm ấy (luật Q11: một bộ mốc).
                Chỉ hiện khi có dải đã dò nhịp; SNAP tắt thì công tắc mờ đi (nó chưa có gì để làm) nhưng vẫn
                bấm được và tooltip nói vì sao — KHÔNG `disabled`: nút disabled không hiện tooltip. */}
            {coDaiNhip && (
              <button
                onClick={toggleHitNhip}
                aria-pressed={hitNhip}
                aria-label={t('Beat snap')}
                data-hit-nhip
                className={`inline-flex rounded-control ${autoSnapping ? '' : 'opacity-50'}`}
                title={hitNhipTitle}
              >
                <Switch
                  on={hitNhip}
                  name={
                    <span className="inline-flex items-center gap-1.5">
                      <Drum className="size-3.5" />
                      <span className="hidden sm:inline">{t('Beat')}</span>
                    </span>
                  }
                />
              </button>
            )}

            {/* Linkage Toggle. The icon still swaps between linked and broken-link, which is a
                second reading of the state that is not colour — the same pair the LinkBadge on
                every lane item uses, so one glyph means one thing across the whole pane. */}
            <button
              onClick={toggleTrackLinkage}
              aria-pressed={trackLinkage}
              aria-label={t('Linkage')}
              className="inline-flex rounded-control"
              title={linkageTitle}
            >
              <Switch
                on={trackLinkage}
                name={
                  <span className="inline-flex items-center gap-1.5">
                    {trackLinkage ? (
                      <Link2 className="size-3.5" />
                    ) : (
                      <Link2Off className="size-3.5" />
                    )}
                    <span className="hidden sm:inline">{t('Linkage')}</span>
                  </span>
                }
              />
            </button>
          </Toolbar>

          <Divider orientation="vertical" />

          {/* Zoom Controls */}
          <Toolbar>
            <IconButton
              variant="secondary"
              size="sm"
              onClick={handleFitToWindow}
              title={t('Fit the whole source in view')}
              aria-label={t('Fit the whole source in view')}
            >
              <Maximize2 />
            </IconButton>

            {/* The stepper: one sunken track holding out / slider / in, so the three read as one control rather than
                three loose buttons. The track is 28px — the same height as the FIT button and the switches beside it
                — built as the 2px inset around a 24px segment that the segmented control uses, so nothing in this row
                sits a pixel proud. No hairline round it: like <SegmentedControl> it is a bare `bg-sunken` fill, and a
                filled track that also draws a line round itself says the same thing twice. */}
            <div className="flex h-control-sm items-center gap-1 rounded-control bg-sunken px-0.5">
              <IconButton
                size="sm"
                onClick={() => setTimelineZoom(timelineZoom - BUOC_ZOOM_NUT)}
                className="h-control-chip w-control-chip hover:bg-surface"
                title={t('Zoom out')}
                aria-label={t('Zoom out')}
              >
                <ZoomOut />
              </IconButton>
              {/*
                RÃNH `w-40`, VÀ DẢI LÀ `daiThanhZoom` — để cú kéo không QUÁ NHẠY. `<input type=range>` trải thẳng
                (max−min) đơn vị lên bề rộng rãnh, nên hệ số phóng mỗi pixel chuột = 1,055^((max−min)/rãnh): dải 2…200
                trên 96 px là +11,7 % mỗi pixel (rung tay 3 px đổi thang 39 %), còn dải thích nghi trên 160 px (dự án
                210 s / khung 1400 px: 81…154) là +2,5 % mỗi pixel. Phím mũi tên vẫn `step={1}` = một nấc 5,5 %.

                Dải hẹp lại KHÔNG phải cắt bớt quyền: nó cắt bớt HÀNH TRÌNH CHẾT ở hai đầu (dưới sàn chỉ còn khoảng
                trắng, trên trần không thêm thông tin), và `daiThanhZoom` luôn nới ra ôm lấy `timelineZoom` hiện tại nên
                núm không bao giờ nói dối. Lý lẽ đầy đủ + số đo ở `daiThanhZoom` trong `./zoom.ts`.
              */}
              <Slider
                hideValue
                /* DẤU NHẬN CHO BÀN ĐO, không phải một kiểu dáng: vỏ `CutWorkspace` có nhiều `<input type=range>` (âm
                   lượng dải nhạc, tỉ lệ…), nên bàn đo (`chay-do-nut.mjs`) phải nhận đúng thanh zoom. `Slider` chuyển tiếp
                   `...rest` xuống thẻ `<input>` nên một thuộc tính là đủ, và nó không đổi một pixel nào. */
                data-zoom-slider=""
                className="w-40"
                min={daiZoom.min}
                max={daiZoom.max}
                step={1}
                value={timelineZoom}
                onChange={(v) => setTimelineZoom(Math.round(v))}
                aria-label={t('Timeline zoom')}
                title={t('{px} px per second', { px: pixelsPerSecond.toFixed(1) })}
              />
              <IconButton
                size="sm"
                onClick={() => setTimelineZoom(timelineZoom + BUOC_ZOOM_NUT)}
                className="h-control-chip w-control-chip hover:bg-surface"
                title={t('Zoom in')}
                aria-label={t('Zoom in')}
              >
                <ZoomIn />
              </IconButton>
            </div>
          </Toolbar>
        </Toolbar>
      </Toolbar>

      {/*
        Main Multi-Track Scroll Area.

        `overflow-y-auto` on the grid, not `overflow-hidden`: the lanes can be taller than the pane (it can be
        dragged down to 140 px), and a hidden overflow cuts the Audio lane and its + button off with no
        scrollbar. Both columns live in this one scroll box so the labels stay level with their lanes.
      */}
      {/*
        THE HAIRLINES BELOW THIS POINT ARE A GRID, NOT LINE-WORK. The `border-r` on the label column and the
        `border-b` on each row are not separating two surfaces that a tone step or a shadow could separate
        instead — they are the ruled paper a clip is READ AGAINST. The label column's rules and the lane
        column's rules are the same lines continued across the split, which is the only thing guaranteeing that
        "Overlay" is level with the overlay lane; the ruler ticks are `border-l` for the same reason, a tick
        being a measurement mark. Every SURFACE on this pane (the toolbar, the pane's own top edge, the clips)
        carries no border.
      */}
      <div className="grid flex-1 grid-cols-[180px_1fr] overflow-y-auto overflow-x-hidden bg-canvas sm:grid-cols-[204px_1fr]">
        {/* Track Labels Panel (Left Sticky) */}
        <div className="flex flex-col border-r border-hairline bg-surface text-ink">
          {/* Header Spacer for Time Ruler. Its height has to equal the ruler's to the pixel or every
              lane label below sits off its lane — 32 rather than the old off-grid 28. */}
          {/* Ô đệm TRỐNG: cột nhãn chỉ còn tên làn — chữ «TRACKS» /
              «CAPCUT» nói tên cái hộp, không nói nội dung. Giữ đúng 32px để lane khớp thước. */}
          <div aria-hidden="true" className="h-8 border-b border-hairline bg-surface" />

          {/* Track 1: Overlay Layer.
              COLLAPSES WHEN EMPTY — see `laneMetrics.ts`. The header and the lane read the same
              expression, because a one-pixel disagreement between them puts every label below out of
              line with the lane it names. It collapses rather than hides: this strip is the drop
              target for an overlay, and a feature with no visible target is a feature nobody finds. */}
          <div
            data-lane-label="overlay"
            className="relative flex items-center justify-between border-b border-hairline px-3"
            style={{ height: overlayLaneHeightPx }}
          >
            {/* MỘT hàng ⇒ một nhãn. NHIỀU hàng ⇒ mỗi hàng một dòng tên, cùng hình học với
                sub-lane bên phải (`vungHang`) nên hai cột không thể lệch nhau một pixel.
                `data-lane-label="overlay"` Ở LẠI khối bọc — cùng lẽ với `data-lane`. */}
            {vungHang.length === 0 ? (
              <div className="flex min-w-0 items-center gap-2">
                <Type className="size-4 shrink-0 text-ink-soft" />
                <span className="truncate text-body-md">{t('Overlay')}</span>
                {overlays.length > 0 ? <DemLan n={overlays.length} /> : null}
              </div>
            ) : (
              <div className="relative min-w-0 flex-1 self-stretch">
                {vungHang.map((v) => (
                  <div
                    key={v.id}
                    data-lane-label-hang={v.id}
                    className="absolute inset-x-0 flex items-center gap-1.5 overflow-hidden"
                    style={{ top: v.top, height: v.cao }}
                  >
                    <Type className={cn('size-3.5 shrink-0', v.an ? 'text-ink-mute' : 'text-ink-soft')} />
                    <span className={cn('truncate text-label-lc', v.an ? 'text-ink-mute' : 'text-ink')}>{v.nhan}</span>
                    {v.khoa && <Lock className="size-3 shrink-0 text-warn-ink" aria-label={t('Locked')} />}
                    {v.an && <EyeOff className="size-3 shrink-0 text-ink-mute" aria-label={t('Hidden')} />}
                  </div>
                ))}
              </div>
            )}

            {/* Compact Plus Icon Button. Bảng HÀNG đứng ngay cạnh — cùng cụm điều
                khiển của lane, và số trên nút nói ngay lane này đang có mấy hàng. */}
            <div className="flex shrink-0 items-center gap-1">
            <BangHang kind="overlay" />
            <div className="relative" ref={overlayMenuRef}>
              <IconButton
                variant="secondary"
                size="sm"
                onClick={() => setIsOverlayMenuOpen(!isOverlayMenuOpen)}
                disabled={isPicking}
                data-them-lop=""
                title={t('Add text or an image over the clip at the playhead. That clip is re-encoded instead of copied.')}
                aria-label={t('Add an overlay')}
              >
                <Plus />
              </IconButton>

              {/* Popup Dropdown Menu for Adding Text or Image Overlay. `top-8` is the 28px trigger plus a 4px gap.

                  `p-2` AND NOT `p-1`: the nesting rule is a SUBTRACTION here (`index.css` explains why it is a screen
                  fix rather than a token). The shell is `rounded-card` (20) and the <Button> rows inside are
                  `rounded-control` (12), so the inset has to be 20 − 12 = 8px for the two curves to sit concentric.

                  IT KEEPS ITS HAIRLINE: A FLOATING SHELL DRAWS A HAIRLINE ONLY WHEN IT LANDS ON AN UNDIMMED SURFACE OF
                  ITS OWN COLOUR. A dialog lands on a dimming scrim, so its edge is never in doubt; this menu is white
                  and opens over the white track-label column and the white lanes, with no scrim, so without the line
                  white meets white. SegmentCard's popovers and its trim read-out keep theirs on the same test. */}
              {/* `role="menu"` + `menuitem` + focus vào mục đầu: div trần không phải
                  menu với bàn phím/máy đọc; Escape đóng đã có ở nút mở. */}
              {isOverlayMenuOpen && (
                <div role="menu" className="absolute right-0 top-8 z-50 w-40 rounded-card border border-hairline bg-surface p-2 shadow-raised">
                  <Button
                    role="menuitem"
                    autoFocus
                    variant="ghost"
                    size="sm"
                    onClick={handleAddTextOverlay}
                    className="w-full justify-start text-ink"
                    icon={<Type className="text-brand" />}
                  >
                    {t('+ Text')}
                  </Button>

                  <Button
                    role="menuitem"
                    variant="ghost"
                    size="sm"
                    onClick={handleAddOverlayImage}
                    data-them-lop-muc="anh"
                    className="w-full justify-start text-ink"
                    icon={<ImageIcon />}
                  >
                    {t('+ Image')}
                  </Button>

                  {/* B-roll ở CÙNG làn overlay với ảnh và chữ, không đẻ làn thứ năm —
                      cùng lẽ với lớp hiệu chỉnh ngay dưới. */}
                  <Button
                    role="menuitem"
                    variant="ghost"
                    size="sm"
                    onClick={handleAddBroll}
                    data-them-lop-muc="broll"
                    className="w-full justify-start text-ink"
                    icon={<Film />}
                  >
                    {t('+ B-roll')}
                  </Button>

                  {/* Lớp hiệu chỉnh — KHÔNG đẻ làn thứ năm cho nó (cùng lẽ `core/tiengTach.ts` xếp hàng trong một làn
                      thay vì đẻ làn). Nó là một công dân của họ overlay, nên nó ở đúng làn ấy và ăn đúng luật xếp hàng ấy. */}
                  <Button
                    role="menuitem"
                    variant="ghost"
                    size="sm"
                    onClick={handleAddAdjustLayer}
                    className="w-full justify-start text-ink"
                    icon={<SlidersHorizontal />}
                  >
                    {t('+ Adjustment')}
                  </Button>
                </div>
              )}
            </div>
            </div>
          </div>

          {/* Track 2: Main Video Cut Segment Layer */}
          <div
            data-lane-label="video"
            className="flex h-24 items-center justify-between border-b border-hairline px-3"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Video className="size-4 shrink-0 text-ink-soft" />
              <span className="truncate text-body-md">{t('Video')}</span>
            </div>
            {/* Files, then rows. `segments.length` also counts unticked section headers and any source bar; the
                number the operator is given has to be the number of files they will get. Mono, because it is a
                count read against the timeline beside it. */}
            {/* `size="micro"` + `shrink-0`: cột nhãn rộng 140/160 px, và ở ca keepCount ≠ outputCount chip in ra
                cả một câu «31 clip · 28 file». Nhãn `truncate`, chip giữ nguyên bề rộng — con số KHÔNG bao giờ bị
                cắt, chỉ chữ «Video» bị. */}
            <Chip
              size="micro"
              tone="blue"
              shape="square"
              className="shrink-0 text-mono-sm"
              title={t('{clips} kept clip(s) will produce {files} output file(s). Merge groups produce one file; section headers and source bars are never exported.', { clips: keepCount, files: outputCount })}
            >
              {keepCount === outputCount
                ? `${outputCount}`
                : t('{clips} clips · {files} files', { clips: keepCount, files: outputCount })}
            </Chip>
          </div>

          {/* Track 3: Subtitle Layer. Chỉ tồn tại khi có dòng thoại — xem `coPhuDe`. Không có nút `+`: phụ đề
              không thả vào được, nó đến từ nút «Nghe ra chữ» của panel bên phải. */}
          {coPhuDe ? (
            <div
              data-lane-label="phude"
              className="flex items-center justify-between border-b border-hairline px-3"
              style={{ height: phuDeLaneHeightPx }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Captions className="size-4 shrink-0 text-ink-soft" />
                <span className="truncate text-body-md">{t('Subtitles')}</span>
                {/* KHÔNG có badge đếm ở hàng này — cố ý. Con số duy nhất `Timeline` cầm là `oPhuDe.length`, lát cắt
                    ẢO HOÁ theo khung nhìn ngang: một badge «12» tụt xuống «3» khi cuộn sang phải là một con số nói dối.
                    Con số ĐÚNG phải đếm trên cả dự án bằng CÙNG bộ lọc của `phuDeLane.ts` (`clipDungDuoc`, chưa
                    export); chép tay bộ lọc sang đây là dựng bản thứ hai của một luật. */}
              </div>
            </div>
          ) : null}

          {/* Track 4: Audio Music Layer. No `border-b`: it is the last row of the stack, so the line would
              separate the lanes from nothing. Its twin on the lane side has none either — the two columns are one
              row each and have to keep the same rules or they shear. */}
          <div
            data-lane-label="audio"
            className="flex items-center justify-between px-3"
            /* CAO THEO SỐ HÀNG, đọc CHUNG `audioLaneHeightPx` với lane bên phải — inline style
               chứ không class Tailwind vì (a) số hàng là biến thời gian chạy, (b) jsdom đọc được
               `style.height` nên gate đo được hai bên bằng nhau. */
            style={{ height: audioLaneHeightPx }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Music className="size-4 shrink-0 text-ink-soft" />
              <span className="truncate text-body-md">{t('Audio')}</span>
              {musicTracks.length > 0 ? <DemLan n={musicTracks.length} /> : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
            <ExportAudioTracksButton />
            <BangHang kind="audio" />
            {/* «+» MỞ MENU (HM-AI-21) — cùng khuôn «+» của lane Lớp phủ; menu qua `ContextMenu` (portal, tự lật) vì
                hàng này là hàng CUỐI của cột nhãn — một hộp `absolute` mở xuống sẽ bị cột cắt. */}
            <IconButton
              variant="secondary"
              size="sm"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setMenuThemAm({ x: r.left, y: r.bottom });
              }}
              disabled={isPicking}
              title={t('Add a music file under the clip at the playhead. That clip is re-encoded instead of copied.')}
              aria-label={t('Add an audio file')}
              aria-haspopup="dialog"
              data-them-am=""
            >
              <Plus />
            </IconButton>
            {menuThemAm && (
              <ContextMenu x={menuThemAm.x} y={menuThemAm.y} width={224} label={t('Add an audio file')} onDismiss={() => setMenuThemAm(null)}>
                <ContextMenuItem
                  onSelect={() => {
                    setMenuThemAm(null);
                    void handleAddMusicFile();
                  }}
                  data-them-am-file=""
                >
                  <Music className="size-4 shrink-0 text-brand" />
                  {t('Audio file…')}
                </ContextMenuItem>
                <MucGiongDoc
                  onChon={() => {
                    setMenuThemAm(null);
                    setMoGiongDoc(true);
                  }}
                />
              </ContextMenu>
            )}
            {moGiongDoc && (
              <HopGiongDoc
                onDong={() => setMoGiongDoc(false)}
                onXong={(media, giay) => datFileAmThanhVaoLane(media, giay, FADE_GIONG_DOC_SEC)}
              />
            )}
            </div>
          </div>
        </div>

        {/* Horizontal Scrollable Timeline Area */}
        <div
          ref={timelineRef}
          onMouseDown={handleTimelineMouseDown}
          /* Con trỏ đặt trên CẢ pane, không riêng thẻ clip: người dựng phải thấy mình đang cầm dao
             kể cả khi rê qua chỗ trống giữa hai clip, không thì con trỏ đổi hình lúc có lúc không
             và trông như app đang lỗi. Bấm vào chỗ trống thì không cắt gì (xem
             `handleTimelineMouseDown`), nhưng hình con trỏ nói về CÔNG CỤ chứ không nói về việc cú
             bấm tiếp theo có trúng đích hay không. */
          style={toolMode === 'blade' ? { cursor: BLADE_CURSOR } : undefined}
          className="cut-scroll relative overflow-x-auto overflow-y-hidden bg-canvas"
        >
          <div style={{ width: `${totalTimelineWidthPx}px` }} className="relative flex flex-col">
            {/* Time Code Ruler (Top). 32px, matching the TRACKS header in the label column exactly —
                the two are one row across the pane and any difference shears every lane below.
                The labels are timecodes read down the ruler, so they take the dense mono token, and
                they are centred with `items-center` rather than pushed down with a padding nudge. */}
            <div
              /* VÙNG «KÉO REC», hỏi được từ mã (`handleTimelineMouseDown`) và từ gate. Một thuộc
                 tính trên chính hàng thước thay cho phép so `clientY < 32`: chiều cao đọc từ lớp
                 `h-8`, mà một con số chép ở nơi khác thì sẽ trôi khỏi nó (§A-14). */
              data-cut-ruler
              /* CON TRỎ ĐỔI THEO VÙNG: `.cut-scroll` mang ảnh lưỡi dao khi cầm dao và hàng thước thừa kế nó — con
                 trỏ hứa «bấm là cắt» ở đúng nơi không có gì để cắt. `ew-resize` ở đây thắng cái thừa kế ấy ở CẢ HAI
                 chế độ: một cái liếc là biết «thước = kéo REC, lane = cắt». */
              /* `peer/thuoc`: CỬA «HOVER» CỦA BONG BÓNG TIMECODE, và nó là CSS thuần vì một `onMouseEnter` ở đây sẽ vẽ
                 lại `Timeline` — mọi thẻ clip — mỗi lần con trỏ đi qua hàng thước. Xem khối chú thích của `BongTimecode`. */
              className="peer/thuoc relative h-8 cursor-ew-resize border-b border-hairline bg-surface text-mono-sm text-ink-soft"
            >
              {timeTicks.map((v) =>
                v.chinh ? (
                  <div
                    key={`M${v.sec}`}
                    style={{ left: `${v.sec * pixelsPerSecond}px` }}
                    className="pointer-events-none absolute top-0 bottom-0 flex items-center whitespace-nowrap border-l border-hairline pl-1.5"
                  >
                    {/* Dạng nhãn do `chonBuocThuoc` chọn: `H:MM:SS` khi bước ≥ 1 s, thêm chữ số lẻ
                        khi dưới một giây (nếu không thì mọi vạch in ra CÙNG một chuỗi), và
                        `H:MM:SS:FF` theo fps THẬT khi đã đủ gần để bắt khung. */}
                    {nhanThuoc(v.sec, buocThuoc, fpsNguon)}
                  </div>
                ) : (
                  /* VẠCH PHỤ: nét ngắn sát đáy hàng thước, không nhãn, không bắt chuột. Nó nói
                     «giữa hai con số này còn ngần này nấc» mà không thêm một ký tự nào. */
                  <div
                    key={`m${v.sec}`}
                    aria-hidden
                    style={{ left: `${v.sec * pixelsPerSecond}px` }}
                    className="pointer-events-none absolute bottom-0 h-1.5 border-l border-hairline"
                  />
                ),
              )}
              {/* HM-FC-21: mốc cắt cảnh + dải khung đen — cùng con số nam châm hít (`mocGoiYTrenTimeline`). */}
              <MocGoiYCat pixelsPerSecond={pixelsPerSecond} />
            </div>

            <Playhead
              pixelsPerSecond={pixelsPerSecond}
              scrollRef={timelineRef}
              follow={!isScrubbing}
            />
            {/* SAU `Playhead` và cùng `z-[45]` — hoà thì cái đứng sau thắng, nên bong bóng nổi trên
                vạch. Anh em ĐỨNG SAU hàng thước, điều kiện bắt buộc để `peer-hover/thuoc` với tới. */}
            <BongTimecode pixelsPerSecond={pixelsPerSecond} dangKeo={isScrubbing} />

            {/* Track 1 Canvas: Overlays Layer */}
            <div
              data-lane="overlay"
              className="relative border-b border-hairline bg-sunken"
              // Chiều cao đọc CHUNG `overlayLaneHeightPx` với hàng nhãn «Overlay» — lý lẽ và các
              // con số nằm ở chỗ khai biến ấy, cạnh `overlayRows`.
              style={{ height: overlayLaneHeightPx }}
            >
              {/* SUB-LANE MỖI HÀNG. `data-lane="overlay"` Ở LẠI KHỐI BỌC — bốn file cổng
                  tra nó bằng `querySelector` và nhận ĐÚNG MỘT phần tử; chuyển nó xuống đây là
                  chúng lặng lẽ bắn chuột vào sub-lane đầu tiên. Sub-lane chỉ là nền + vạch, không
                  nhận sự kiện (`pointer-events-none`), nên mọi cú kéo/bấm vẫn rơi vào khối bọc. */}
              {vungHang.map((v) => (
                <div
                  key={v.id}
                  data-lane-hang={v.id}
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute inset-x-0 border-t border-hairline',
                    v.an && 'opacity-40',
                  )}
                  style={{ top: v.top, height: v.cao }}
                />
              ))}

              {/* Vạch + nhãn của mỗi nhóm hàng. `pointer-events-none`: marquee, cú kéo và cú bấm
                  vào chỗ trống của lane vẫn rơi vào lane, không vào nhãn. */}
              {nhomHang.map((n) => (
                <div
                  key={n.id}
                  data-overlay-nhomhang={n.id}
                  className="pointer-events-none absolute left-0 right-0 z-10 flex items-center gap-1 border-t border-hairline"
                  style={{ top: OVERLAY_ROW_PAD_PX + n.hangTren * OVERLAY_ROW_PX - 2 }}
                >
                  <span className="sticky left-1 rounded-nub bg-surface/90 px-1 text-label-xs text-ink-soft">
                    {n.khoa ? `🔒 ${n.nhan}` : n.nhan}
                  </span>
                </div>
              ))}

              {visibleOverlays.map((ov) => {
                const owner = overlayOwners.get(ov.id);
                const linkState = linkStateOf(segments, owner?.id, ov.startTime, ov.duration);
                // Only an item that is not really burned in needs somewhere to go.
                const host =
                  linkState === 'owned' ? undefined : exportableSegmentAt(segments, ov.startTime);
                return (
                  <OverlayClip
                    key={ov.id}
                    overlay={ov}
                    pixelsPerSecond={pixelsPerSecond}
                    isSelected={selectedOverlayId === ov.id || selectedOverlaySet.has(ov.id)}
                    row={overlayRows.hangCua.get(ov.id) ?? 0}
                    /* Tổng số LỚP, không phải số overlay đang thấy: `visibleOverlays` là lát cắt
                       ảo hoá theo khung nhìn ngang, mà thứ tự chồng là chuyện của cả dự án. Lấy
                       nhầm là kéo một lớp lên đầu trong lúc cuộn ngang sẽ ném nó vào giữa. */
                    soLop={overlays.length}
                    soHangLane={overlayRows.soHang}
                    maxStartSec={tranDauAddIn}
                    linkageOn={trackLinkage}
                    linkState={linkState}
                    ownerLabel={owner?.label ?? null}
                    attachToLabel={host?.tag ?? null}
                    onAttach={() => attachAddIn('overlay', ov.id, host)}
                    khoa={trackKhoa(tracks, ov.trackId, 'overlay')}
                  />
                );
              })}
            </div>

            {/* Track 2 Canvas: Main Video Cut Segments Layer.
                ONE STEP DARKER THAN THE OTHER LANES, and it is the only lane that gets it: a white clip on `sunken`
                (#F2F4F7) stands off its lane by 1.11:1, not enough for a shadow to read against; on `hairline`
                (#E6EAF0) it stands off by 1.24:1 and the lift is visible. `hairline` is a border token used as a
                fill deliberately rather than a new shade — there is no neutral between #F2F4F7 and #98A2B3, and
                index.css says a screen that seems to need a missing colour almost always needs an existing one used
                differently. The Overlay and Audio lanes keep `sunken`, so the video lane reads as the one that holds
                the work. */}
            <div data-lane="clip" className="relative h-24 border-b border-hairline bg-hairline">
              {/* Dải nhóm gộp nằm SÁT MÉP TRÊN lane, cao 3px, trên mọi thẻ (z-30) nhưng không ăn
                  chuột — xem `dayGopNhom` về vì sao có đoạn đặc và đoạn mờ. */}
              {dayGopNhom.map((d) => (
                <div
                  key={d.id}
                  aria-hidden
                  className={`pointer-events-none absolute top-0 z-30 h-[3px] rounded-full bg-brand ${
                    d.dac ? '' : 'opacity-30'
                  }`}
                  style={{ left: d.leftPx, width: d.widthPx }}
                />
              ))}
              {moiNoiGop.map((m) => (
                <TayCamMoiNoi key={`${m.aId}->${m.bId}`} moiNoi={m} pixelsPerSecond={pixelsPerSecond} />
              ))}
              {visibleSegments.map((seg) => (
                <SegmentCard
                  key={seg.id}
                  segment={seg}
                  // The clip's own number in the cut list, not its position in the visible slice —
                  // virtualising the lane must not renumber the cards as the operator scrolls.
                  index={segmentIndexById.get(seg.id) ?? 0}
                  pixelsPerSecond={pixelsPerSecond}
                  /* CÙNG HAI SỐ mà lane nhạc đang dùng — một cửa sổ, một phép làm tròn, một
                     `SONG_TILE_PX`. Hai lane tính cửa sổ riêng là hai chỗ để lệch nhau, mà lệch
                     ở đây nghĩa là thẻ clip cắt sóng ở một cột còn bed cắt ở cột khác. */
                  viewLeftPx={songViewLeftPx}
                  viewWidthPx={songViewWidthPx}
                />
              ))}
            </div>

            {/* Track 3 Canvas: Subtitles. `bg-sunken` như hai lane add-in kia — chỉ lane video
                mới được một nấc đậm hơn (xem chú thích của nó ngay trên). */}
            {coPhuDe ? (
              <div
                data-lane="phude"
                className="relative border-b border-hairline bg-sunken"
                style={{ height: phuDeLaneHeightPx }}
              >
                {oPhuDe.map((o) => (
                  <PhuDeChip
                    key={o.key}
                    o={o}
                    pixelsPerSecond={pixelsPerSecond}
                    isSelected={selectedSegmentId === o.segmentId}
                    /* BẤM VÀO MỘT DÒNG = chọn clip của nó + đưa đầu đọc tới đúng giây ấy. Chọn
                       clip vì panel «Phụ đề» ở cột phải đọc `selectedSegmentId` — không chọn thì
                       bấm vào một dòng ở lane này mà bảng bên kia vẫn đang hiện clip khác. Đầu
                       đọc đi cùng vì đó là cách DUY NHẤT xem chữ ấy trên khung xem trước. */
                    onPick={() => {
                      setSelectedSegmentId(o.segmentId);
                      setCurrentTime(o.batDau);
                    }}
                  />
                ))}
              </div>
            ) : null}

            {/* Track 4 Canvas: Audio / Music Layer with Fade In / Fade Out. Last lane, so no
                `border-b` — see the matching label row. Heights are unaffected either way:
                `box-sizing: border-box` means `h-16` was already 64px with the line inside it. */}
            <div
              data-lane="audio"
              className="relative bg-sunken"
              style={{ height: audioLaneHeightPx }}
            >
              {visibleMusic.map((m) => {
                const owner = musicOwners.get(m.id);
                const linkState = linkStateOf(segments, owner?.id, m.startTime, m.duration);
                const host =
                  linkState === 'owned' ? undefined : exportableSegmentAt(segments, m.startTime);
                return (
                  <MusicClip
                    key={m.id}
                    music={m}
                    pixelsPerSecond={pixelsPerSecond}
                    isSelected={selectedMusicTrackId === m.id}
                    maxStartSec={tranDauAddIn}
                    linkageOn={trackLinkage}
                    linkState={linkState}
                    ownerLabel={owner?.label ?? null}
                    attachToLabel={host?.tag ?? null}
                    onAttach={() => attachAddIn('music', m.id, host)}
                    viewLeftPx={songViewLeftPx}
                    viewWidthPx={songViewWidthPx}
                    songTuChoi={songTuChoiCuaBed(m.audioUrl, m.sourceDurationSec ?? 0, m.sourcePath)}
                    row={audioRows.hangCua.get(m.id) ?? 0}
                    laTieng={laTiengTachRa(m, dauNguon)}
                    khoa={trackKhoa(tracks, m.trackId, 'audio')}
                  />
                );
              })}
            </div>

            {/* Đường gióng nhịp (beat guides) — hiện mảnh xuyên suốt các lane khi có dải nhạc đã dò nhịp
                và nút hít nhịp bật; dùng chung phép thưa theo zoom của `mocNhipTrenThuoc`, lọc theo viewport. */}
            {coDaiNhip && hitNhip ? (
              (() => {
                const tuPx = Math.max(0, songViewLeftPx - 24);
                const denPx = songViewLeftPx + (songViewWidthPx > 0 ? songViewWidthPx : 2400) + 24;
                const thay = new Set<number>();
                const xs: number[] = [];
                for (const tr of musicTracks) {
                  if (!tr.nhip?.length) continue;
                  for (const sec of mocNhipTrenThuoc(tr, pixelsPerSecond)) {
                    const x = sec * pixelsPerSecond;
                    if (x < tuPx || x > denPx) continue;
                    const khoa = Math.round(sec * 1000);
                    if (thay.has(khoa)) continue;
                    thay.add(khoa);
                    xs.push(x);
                  }
                }
                return xs.map((x) => (
                  <div
                    key={x}
                    aria-hidden="true"
                    data-cut-beatguide=""
                    style={{ transform: `translateX(${x}px)` }}
                    className="pointer-events-none absolute left-0 top-0 bottom-0 z-[5] w-px bg-brand/20"
                  />
                ));
              })()
            ) : null}

            {/* Last in the lane stack: the guide sits over the cards it is lining up with. Its rank is also stated
                as a NUMBER (z-[46]) because it must climb over the clip card's `hover:z-40` lift. */}
            <SnapGuide pixelsPerSecond={pixelsPerSecond} />

            {/* «Bấm bây giờ thì đứt ở đây» — chỉ hiện khi đang cầm dao và con trỏ đang trên một
                clip. Đứng cạnh vạch vàng vì hai cái là một cặp: cái này nói lưỡi dao ở đâu, cái
                kia nói nó đã hít vào mốc nào. */}
            <BladeCutPreview pixelsPerSecond={pixelsPerSecond} />

            {/* KHUNG CHỌN — xem khối chú thích `khungChonRef`. z-[47]: trên vạch vàng (46) và REC
                (45), dưới thẻ đang kéo (50) — nó là nét vẽ tạm trên mặt bàn, không phải vật đang
                bay. Viền `brand` + tô `brand/15`: cùng cặp màu với thẻ đang chọn (`border-brand
                bg-brand-tint`), vì nó đang NÓI về việc chọn. Ẩn bằng `hidden`, bật/tắt qua ref. */}
            <div
              ref={khungRef}
              data-cut-khungchon
              hidden
              className="pointer-events-none absolute z-[47] border border-brand bg-brand/15"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
