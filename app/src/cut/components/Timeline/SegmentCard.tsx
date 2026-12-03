/**
 * One clip on the video track.
 *
 * The important distinction this component has to keep straight:
 *
 *   • **Dragging** moves the clip along the timeline. It changes `timelineStart` and nothing else —
 *     the footage the clip points at is untouched.
 *   • **Trimming** changes which footage the clip covers. It changes `startTime` / `endTime`, the
 *     numbers FFmpeg cuts on, and is therefore the only gesture here that alters the output.
 *
 * One pair of numbers for both would make tidying the timeline silently repoint the cut.
 *
 * The card is also the operator's only per-clip readout during a batch, so it has to answer at a glance
 * without a click: what step is this (tag), what product is on screen in it (product), how long is it,
 * is it a section header that must NOT be exported (isGroup), and is it ticked for export (isRetained).
 *
 * It deliberately does NOT print the pair of source timecodes: they are the numbers FFmpeg cuts on, not
 * the ones a person recognises a clip by. Both are on the card's own tooltip, and the numeric editor that
 * writes them is one click away on the length beside the product.
 *
 * ── How the drag works, and why it is built this way ──────────────────────────────────────────
 *
 * A drag writes NOTHING to the clip list until the pointer is released. While the gesture is in flight
 * the store holds only a proposal (`dragState`), the dragged card translates itself, and its neighbours
 * slide by one clip-width to open the gap it will drop into. Calling `reorderSegments` on every mousemove
 * would mean a full array rebuild, a `packTimeline` pass, a history entry and a re-render of every card,
 * sixty times a second.
 *
 * The gap animation on the OTHER cards is not decoration. It is the only thing that tells the operator
 * where the clip will land before they let go.
 */

import { giayClipTaiGiayNguon, giayNguonTaiGiayClip, laTocDoThuong, nhanTocDo, rateCuaClip } from '../../core/tocDo';
import { LUI_KHUNG_CUOI_SEC, giayGiuCuoi, giayGiuDau, tongGiuKhung } from '../../core/giuKhung';
import { uiZoomOf } from './laneMetrics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { chuanHoa as chuanHoaMoc } from '../../core/duongCong';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  AudioLines,
  Ban,
  CheckCircle2,
  Clock,
  Edit3,
  Film,
  Gauge,
  Layers,
  MoreHorizontal,
  Palette,
  Snowflake,
  Trash2,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import { datHopClip, kepBangSoTrim, type ChoDatHop } from './popoverPlacement';
/* DẢI PHIM. Thẻ này CHỈ gọi nó và đổi toạ độ cửa sổ; mọi phép lấy mẫu / cache / hàng chờ
   nằm trong `services/thumbnailService.ts` — xem khối chú thích đầu `Filmstrip.tsx`. */
import { Filmstrip } from './Filmstrip';
import { BAC_DU_PX, BAC_GON_PX, BAC_TEN_PX } from './clipDoRong';
/* DẤU TRẠNG THÁI PHẲNG + luật «chỉ hiện khi rê chuột / đang chọn». */
import { DauNho, lopPhu } from './DauTrangThai';
import { Button, Callout, Card, Field, IconButton, SegmentedControl, Toolbar } from '../ui';
// Import THẲNG chứ không qua barrel `../ui`: hộp này chưa phải primitive dùng chung — xem chú
// thích ở `cut/components/ui/index.ts`.
import { ContextMenu, ContextMenuItem } from '../../../components/ui/ContextMenu';
import { CLIP_COLORS, CLIP_TINT_ALPHA, withAlpha } from './clipColors';
import { BLADE_CURSOR } from './bladeCursor';
import { useT } from '../../../lib/i18n';
import type { VideoSegment } from '../../types';
import {
  countMusicCoveringSegment,
  countOverlaysCoveringSegment,
} from '../../core/addInCoverage';
import { formatDuration, formatTimecode, parseTimecode } from '../../core/timecode';
/* Nhãn LUT suy từ id, KHÔNG đi qua `t()` (tên từng LUT là tên riêng của bộ LUT, dịch
   nó là dịch tên «Kodak Portra 400»). Cường độ lấy qua phép chuẩn hoá dùng chung với con dấu. */
import { lutCuongCuaClip } from '../../core/fingerprint';
/* Hai bảng thuần được nhớ theo tham chiếu, thay cho hai lượt quét cả mảng nằm trong thân selector — lý
   lẽ và số đo ở đầu hai file ấy. */
import { bangDayKhiKeo, dayChoThe } from '../../core/dayKhiKeo';
import { bangNhomGop } from '../../core/nhomGop';
import { lutLabel } from '../../../lib/lutLibrary';
import { useSegmentThumbnail } from '../../services/thumbnailService';
import { useSongEnvelope } from '../../services/songService';
import { lyDoKhongSong } from '../../services/giaiMaAmThanh';
import { latCot, soCotSong } from '../../core/song';
import { SongVe } from './SongVe';
import { useStore } from '../../store/useStore';
import {
  MIN_SEGMENT_SEC,
  displayDuration,
  displayProduct,
  exactTimelineDuration,
  isProvisionalSource,
  segmentDuration,
} from '../../core/segmentQueries';
import { doDaiDoanNguon } from '../../core/segmentQueries';
import { sourceDurationOf, sourceEntryOf, sourceOf } from '../../store/sources';
import {
  bladeCutSnap,
  collectSnapEdges,
  drawnEnd,
  guideIfLanded,
  snapEdge,
  snapItem,
  SNAP_THRESHOLD_PX,
  hopMergeGroup,
  lamTronTheoKhungHinh,
  giaySoiKhung,
} from './snapping';
import { packedSequence } from './laneCensus';
import { demClipThatDangChon, tapVungChon } from '../../core/vungChon';

interface SegmentCardProps {
  segment: VideoSegment;
  index: number;
  pixelsPerSecond: number;
  /**
   * Cửa sổ nhìn của timeline, ĐÃ LÀM TRÒN theo ô — hai SỐ, không phải một object.
   *
   * Cùng hợp đồng với `MusicClip`: `React.memo` so prop bằng `Object.is`, nên một `{left, width}` dựng lại
   * mỗi lượt render của `<Timeline>` sẽ kéo CẢ dải thẻ clip vẽ lại theo từng nhịp phát. Làm tròn theo ô
   * (`SONG_TILE_PX`) là điều kiện của chính phép memo ấy — `view.left` đổi mỗi khung cuộn, số đã làm tròn
   * thì không.
   */
  viewLeftPx: number;
  viewWidthPx: number;
}

/**
 * How far the pointer has to travel before a press counts as a drag.
 *
 * Without it, the few pixels of hand tremor between pressing and releasing KEEP or the bin icon register
 * as a drag: the clip moves, and with Magnet on the whole layout repacks, before the button's own click
 * even fires.
 */
const DRAG_THRESHOLD_PX = 4;

/**
 * macOS biến Ctrl+click thành CHUỘT PHẢI.
 *
 * Đo bằng cú bấm thật: Ctrl+click phát `pointerdown(ctrl) → mousedown → contextmenu →
 * pointerup → mouseup` và KHÔNG có `click`. Nên trên mac phím cộng dồn chỉ là ⌘; Ctrl để dành
 * cho Windows/Linux. Nhận nền tảng một lần, ngoài component — nó không đổi giữa các lần render.
 */
const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iP(hone|ad|od)/.test(
    (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
      navigator.platform ??
      navigator.userAgent,
  );

/**
 * How long a neighbouring card takes to slide out of the way and open the drop gap.
 *
 * Long enough to read as motion rather than a jump, short enough that a fast drag across thirty
 * clips is not chasing a queue of animations. Only the transform is transitioned: `left` is a layout
 * property and animating it would put the whole track through layout on every frame.
 */
const GAP_TRANSITION = 'transform 140ms cubic-bezier(0.22, 0.61, 0.36, 1)';

/** How much the clip grows while it is held. Enough to read as lifted, not enough to hide a neighbour. */
const DRAG_LIFT_SCALE = 1.02;
/** The held clip is translucent so the gap opening underneath it stays visible. */
const DRAG_LIFT_OPACITY = 0.92;

/**
 * Width is the clip's true geometry; this floor exists only so a sub-second clip stays clickable. A large
 * floor (80 px at the minimum zoom of 2.2 px/s is 36 seconds of fake width) draws short clips on top of
 * their neighbour and covers the neighbour's right trim handle.
 */
const MIN_CARD_PX = 6;
/**
 * NGƯỠNG BỀ RỘNG sống ở `clipDoRong.ts` — bốn bậc, một chỗ. Xem file ấy để biết vì sao cái thang phải nằm
 * ngoài component.
 */
const FULL_CARD_PX = BAC_GON_PX;
/**
 * Từ bề rộng này trở lên thẻ mới đeo Ô ẢNH LẺ (nhánh thanh nguồn — clip thật thì đeo DẢI).
 *
 * Một ô ảnh lẻ trên một thẻ hẹp hơn ba lần bề rộng của nó đọc ra là một cái tem dán lệch, không phải một
 * khung hình. Ngưỡng có gate đo (`check:cut:thumbnail`, cảnh thanh nguồn 2.030px).
 */
const THUMB_CARD_PX = 200;
/** Mép trái của ô ảnh — cùng mép chữ (20px), nên ảnh và chữ chung một đường dọc. */
const THUMB_LEFT_PX = 20;
/** Trần bề rộng: video siêu ngang (2.39:1) không được nuốt chỗ của chữ. */
const THUMB_W_MAX_PX = 96;
/** Khe trên + dưới quanh ô ảnh trong vùng dưới — cùng 8px mà hàng huy hiệu đang dùng. */
const THUMB_GAP_PX = 8;
const LABEL_CARD_PX = BAC_TEN_PX;
/** A stream copy always lands on a keyframe; below this the backwards drift is not worth flagging. */
const DRIFT_WARN_SEC = 0.05;

/**
 * ═══ HAI VÙNG CỦA THẺ CLIP ═══════════════════════════════════════════════════════════════
 *
 * HAI vùng xếp dọc, không chồng nhau — chữ, ô ảnh và dải sóng tranh nhau một mặt phẳng là timeline rối và
 * khó nhìn khi zoom:
 *
 *     ┌───────────────────────────────────────┐  ← INFO_BAR_H_PX  (24)
 *     │ #1 Clip 02  ✓KEEP        12.4s 🔊 ••• │
 *     ├───────────────────────────────────────┤
 *     │IMG│IMG│IMG│IMG│IMG│IMG│IMG│IMG│IMG│IMG│  ← DAI_CAO_PX     (62)
 *     └───────────────────────────────────────┘
 *
 * 24px nằm trong dải 22–28px VÀ trên lưới 4px của `check:tokens` — chỉ 24 và 28 thoả cả hai, và 28 lấy mất
 * 4px của dải phim mà không mua thêm được gì: hàng này chở toàn control `h-control-micro` (20px), nên
 * 24 = 20 + 2 + 2 là vừa khít.
 *
 * `CARD_INNER_H_PX` KHÔNG phải một con số ước: làn hình cao 96 (`LANE_VIDEO_H` của `laneMetrics.ts`), thẻ
 * `absolute top-1 bottom-1` ⇒ 96 − 8 = 88 hộp-VIỀN, trừ hai viền 1px ⇒ 86 hộp-NỘI DUNG. `Filmstrip` đòi
 * một `heightPx` là SỐ (nó ghi `height` inline để làm neo cho các ô `position:absolute` của mình), nên chỗ
 * gọi phải biết con số này chứ không thể phó cho flex.
 */
const INFO_BAR_H_PX = 24;
const CARD_INNER_H_PX = 86;
const DAI_CAO_PX = CARD_INNER_H_PX - INFO_BAR_H_PX;

/**
 * ═══ CHIỀU CAO HÀNG SÓNG — một hàng riêng ngay dưới ảnh, KHÔNG đè lên thumbnail ═════════════════
 *
 * 20 px. Đổi con số này là đổi hình sóng cùng lúc với đổi bố cục, và rồi không đọc được cái nào gây ra
 * cái gì.
 *
 * CÁI PHẢI TRẢ: dải phim còn 42 px trên clip CÓ TIẾNG (62 − 20). Luật «filmstrip là nội dung thị giác
 * chính» vẫn giữ: 42 px vẫn gấp hơn hai lần hàng sóng, và ô ảnh 16:9 ở 42 px cao là 75 px rộng — hẹp hơn
 * nên trên cùng một thẻ mắt nhận được NHIỀU khung hơn, không phải ít hơn.
 */
const SONG_HANG_H_PX = 20;

/**
 * Chiều cao Ô ẢNH LẺ (nhánh thanh nguồn) — VÙNG DƯỚI trừ một khe trên và một khe dưới.
 *
 * Đo theo VÙNG DƯỚI (62px), không theo cả thẻ: một ô cao hơn hộp chứa nó bị `overflow-hidden` của vùng
 * XÉN mất phần thừa — không thấy được ở nguồn ngang (16:9 chỉ cao 54) nên chỉ cắn nguồn DỌC. 54 = 62 − 8
 * để cả hai tỉ lệ nằm trọn.
 *
 * BỀ RỘNG KHÔNG cố định: nó suy từ tỉ lệ thật của video (xem `thumbW`/`thumbH`), nên ô luôn ĐÚNG tỉ lệ
 * nguồn ở cả hai chiều — `check:cut:thumbnail` đo đúng điều đó trên thanh nguồn.
 */
const THUMB_H_PX = DAI_CAO_PX - THUMB_GAP_PX;

/**
 * ═══ HẰNG CỦA HÀNG THÔNG TIN ═══════════════════════════════════════════════════════════════════
 *
 * Hàng này dùng dấu phẳng (`DauNho`), không dùng `<Chip>` — xem khối chú thích đầu `DauTrangThai.tsx`.
 *
 * NHÓM TRÁI NHƯỜNG CHỖ, NHÓM PHẢI THÌ KHÔNG. Trên một thẻ giữa 70px (chỗ tên clip bắt đầu hiện) và 150px,
 * hai nhóm cùng khai `shrink-0` là cùng xin nhiều hơn hàng có, và `overflow-hidden` xén mất một trong hai
 * (tới 34px — đủ in chữ «KEEF» lên một thẻ). Dấu trạng thái là món DUY NHẤT trên hàng mất bớt được mà vẫn
 * nói đúng (glyph mang nghĩa, chữ chỉ nhắc lại), nên dấu co — `DauNho` tự khai `min-w-0 shrink`. Nút thì
 * không: một nút mất nửa vùng bấm là một cái bẫy.
 *
 * Hằng ở tầng module chứ không phải `cn()` tại chỗ gọi: JSX này nằm trên đường vẽ MỖI KHUNG HÌNH của thẻ
 * đang kéo (xem chú thích `TrimGesture`), và một chuỗi hằng là một lần cấp phát ít hơn.
 */
/** Hai nút thường trực của hàng (`•••` và loa): cùng hộp 20px, bo `chip`, glyph 12px. */
const NUT_MICRO = 'h-control-micro w-control-micro cursor-pointer rounded-chip [&>svg]:size-3';

/**
 * VỎ CHUNG CHO BA HỘP BẬT RA CỦA THẺ CLIP — portal ra `body`, lật khi hết chỗ, ĐÓNG ĐƯỢC.
 *
 * Ba bệnh mà vỏ này chặn:
 *
 *  (a) CỬA MỞ PHẢI XA TAY NẮM. Cửa vào «Điểm vào / ra nguồn» là con số độ dài ở góc DƯỚI-PHẢI thẻ; nó nhỏ
 *      (≈1% diện tích thẻ) và `stopPropagation` ở `pointerdown`, nên nếu nó sát TAY NẮM CẮT TỈA phải thì
 *      nhắm tay nắm mà lệch vào trong là mở hộp chứ không kéo — «bấm gì đó, chả có gì xảy ra, rồi một cái
 *      hộp hiện ra». Đệm phải của hàng thông tin chừa vùng tay nắm, và có thêm một cửa CỐ Ý ở menu chuột
 *      phải.
 *  (b) BA ĐƯỜNG THOÁT (xem effect đóng bên dưới): bấm ra ngoài, Escape ở bất kỳ đâu, cuộn/đổi cỡ.
 *  (c) KHÔNG BỊ CẮT. Neo `absolute top-full` NGAY TRONG thẻ thì hộp nằm trong `div.cut-scroll` — pane
 *      `overflow-x-auto overflow-y-hidden` — và tràn quá đáy cửa sổ, nút HUỶ / ÁP DỤNG nằm ngoài màn hình
 *      mà KHÔNG sinh thanh cuộn nào (§I-bis-17).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PORTAL RA `body`, KHÔNG PHẢI «cho pane `overflow: visible`»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `.cut-scroll` PHẢI cắt: nó là pane cuộn ngang của timeline, mở khoá nó là mọi thẻ clip ngoài tầm nhìn
 * tràn ra đè lên cả app. Cùng lý lẽ ở đầu `components/ui/ContextMenu.tsx`. Số học đặt hộp (kể cả phép chia
 * `--ui-zoom` mà `position: fixed` KHÔNG thoát khỏi) nằm ở `popoverPlacement.ts` để **đo được bằng số** —
 * jsdom mù layout, §I-bis mục 16.
 *
 * TƯỜNG CHẶN NỔI BỌT: portal chỉ dời hộp trong DOM, sự kiện React vẫn nổi bọt theo CÂY REACT về đúng
 * `SegmentCard` chứa nó. Không chặn thì một cú bấm trong hộp rơi vào `handlePointerDown` của thẻ → mở cử
 * chỉ kéo + `setPointerCapture` → trình duyệt dời `mouseup` về thẻ và cú `click` chỉ nổ ở tổ tiên chung
 * (`body`), tức nút trong hộp «bấm không ăn». Gate `check:cut:pick` (verify-color-pick.ts) giữ chỗ.
 *
 * `role="dialog"`: bảng phím của Cut (`hooks/useKeyboardShortcuts.ts`) nghe ở giai đoạn CAPTURE trên
 * `window` và tự tránh đường khi `isDialogOpen()` thấy `[role="dialog"]`. Không có vai này thì Space vừa
 * gõ vào ô nhập vừa chạy video, ↑/↓ vừa đi trong hộp vừa nhảy cut point.
 */
function HopClip({
  neoRef,
  nhan,
  onDong,
  children,
}: {
  /** Thẻ clip mà hộp neo vào. */
  neoRef: React.RefObject<HTMLDivElement | null>;
  /** Tên hộp cho trình đọc màn hình — hộp không phải lúc nào cũng có tiêu đề nhìn thấy được. */
  nhan: string;
  onDong: () => void;
  children: React.ReactNode;
}) {
  const hopRef = useRef<HTMLDivElement>(null);
  const [cho, setCho] = useState<ChoDatHop | null>(null);

  /* ĐẶT LẠI SAU MỖI LƯỢT VẼ, KHÔNG PHẢI CHỈ LÚC MỞ. Hộp «Điểm vào / ra» CAO THÊM một dòng khi `timeError`
     xuất hiện (gõ sai định dạng, hoặc out vượt cuối nguồn); đặt một lần lúc mở là dòng lỗi ấy mọc ra ngoài
     mép dưới cửa sổ. `useLayoutEffect` được React xả ĐỒNG BỘ trước khi vẽ nên mắt chỉ thấy một vị trí. Không
     mảng phụ thuộc, nhưng chỉ `setState` KHI SỐ ĐỔI — nếu không thì mỗi lượt vẽ sinh một lượt vẽ nữa và đây
     thành vòng lặp vô hạn.

     KHÔNG NHẬN GỢI Ý `[neoRef]` CỦA ESLINT: `timeError` không nằm trong mảng ấy, nên thêm mảng là hộp không
     đặt lại khi dòng lỗi mọc ra. Đây là 1 trong 3 chỗ duy nhất cả kho được phép bịt miệng luật. */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- xem đoạn ngay trên: cố ý KHÔNG có mảng phụ thuộc
  React.useLayoutEffect(() => {
    const hop = hopRef.current;
    const neo = neoRef.current;
    if (!hop || !neo) return;
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    const moi = datHopClip({
      neo: neo.getBoundingClientRect(),
      // offsetWidth/Height là pixel LAYOUT — không chia zoom lần nữa, xem popoverPlacement.ts.
      hop: { rong: hop.offsetWidth, cao: hop.offsetHeight },
      cuaSo: { rong: window.innerWidth, cao: window.innerHeight },
      zoom,
    });
    setCho((cu) =>
      cu && cu.left === moi.left && cu.top === moi.top && cu.lat === moi.lat ? cu : moi,
    );
  });

  /* BA ĐƯỜNG THOÁT, cùng bộ với `ContextMenu` để hai loại hộp bật ra của timeline hành xử như nhau:
       · `mousedown` ngoài hộp — KHÔNG phải `click`: một cú bấm ra ngoài rơi vào nút khác thì `click` chạy
         SAU khi nút kia xử lý xong, nên hộp còn mở thêm một nhịp và người dùng thấy hai thứ chồng nhau (lý
         lẽ ở `PopoverAnchor`).
       · Escape ở giai đoạn CAPTURE trên `window`, có NUỐT: nuốt để cùng phím ấy không huỷ thêm một cử chỉ
         nào khác ở tầng dưới. Escape trên riêng ô nhập thì bấm một nút trong hộp là Escape hết tác dụng.
       · cuộn / đổi cỡ cửa sổ / mất tiêu điểm cửa sổ ⇒ đóng. Hộp neo vào một thẻ đang trôi theo pane cuộn;
         đứng yên tại toạ độ cũ là nó đang trỏ nhầm clip. `capture` để bắt cả cuộn của pane con. */
  /* `onDong` đi qua REF, và mảng phụ thuộc RỖNG. Ba caller đều truyền một arrow dựng tại chỗ, nên `[onDong]`
     sẽ gỡ rồi gắn lại NĂM listener sau MỖI lượt vẽ của thẻ (~4 lần/giây trong lúc phát) — rác thuần tuý
     trên đúng đường mà §I-bis-3 dặn phải giữ sạch. */
  const dongRef = useRef(onDong);
  dongRef.current = onDong;
  useEffect(() => {
    const boc = (e: MouseEvent) => {
      if (hopRef.current && !hopRef.current.contains(e.target as Node)) dongRef.current();
    };
    const phim = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      dongRef.current();
    };
    const diMat = () => dongRef.current();
    document.addEventListener('mousedown', boc);
    window.addEventListener('keydown', phim, true);
    window.addEventListener('scroll', diMat, true);
    window.addEventListener('resize', diMat);
    window.addEventListener('blur', diMat);
    return () => {
      document.removeEventListener('mousedown', boc);
      window.removeEventListener('keydown', phim, true);
      window.removeEventListener('scroll', diMat, true);
      window.removeEventListener('resize', diMat);
      window.removeEventListener('blur', diMat);
    };
  }, []);

  const chan = (e: React.SyntheticEvent) => e.stopPropagation();

  return createPortal(
    <div
      ref={hopRef}
      role="dialog"
      aria-label={nhan}
      data-clip-popover=""
      onPointerDown={chan}
      onPointerUp={chan}
      onMouseDown={chan}
      onMouseUp={chan}
      onClick={chan}
      onDoubleClick={chan}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      /* Lượt vẽ ĐẦU TIÊN chưa có số đo (phải dựng hộp mới đo được chiều cao thật của nó — đoán
         chiều cao là cách chắc chắn để một hộp có dòng lỗi bị cụt). `visibility: hidden` cho lượt
         ấy, và vì `useLayoutEffect` xả trước khi vẽ nên không có nháy nào lọt ra màn hình. */
      style={{
        position: 'fixed',
        left: cho?.left ?? 0,
        top: cho?.top ?? 0,
        visibility: cho ? undefined : 'hidden',
      }}
      className="z-50"
    >
      {children}
    </div>,
    document.body,
  );
}

/**
 * Everything a drag needs, captured once at grab time and then mutated in place.
 *
 * A ref, not state: the pointer fires up to 120 times a second and none of this belongs in a render.
 *
 * The neighbour geometry is deliberately a SNAPSHOT: nothing in the store moves during the gesture, so the
 * midpoints the cursor is measured against cannot shift under it mid-drag.
 */
interface DragGesture {
  pointerId: number;
  startX: number;
  /** `timelineStart` at grab time. Every proposal is absolute from here, so nothing can compound. */
  initialStart: number;
  /** Toàn bộ member được nhấc; một clip thường là mảng một phần tử. */
  memberIds: string[];
  /** Mép trái và bề rộng của block đang kéo. */
  blockStart: number;
  blockDuration: number;
  /** Khoảng từ mép trái block tới clip người dùng thực sự cầm. */
  anchorOffset: number;
  /**
   * Drawn midpoint of each other PACKABLE clip, in array order, in seconds.
   *
   * Section headers are excluded: the counting loop below stops at the first centre the dragged clip has
   * not passed, which is only valid while the centres ascend — and headers are pinned, never packed, so a
   * header spanning 0:01:30-0:25:00 has a centre near 795 s sitting in the array ahead of packed clips at
   * 0-60 s, and the loop would return index 0 for every drop.
   */
  otherCentres: number[];
  /**
   * Where each of those sits in the array WITH THE DRAGGED CLIP LIFTED OUT.
   *
   * The bridge back to the index `reorderedSegments` splices with, which still has the headers in
   * it: counting positions among packable clips is what makes the loop correct, and this is what
   * turns that count into a real array index again.
   */
  otherIndices: number[];
  /**
   * Nhóm gộp của từng clip trong `otherCentres`, CÙNG CHỈ SỐ — thứ cho phép cú kéo biết khe nào
   * đang nằm giữa hai mảnh của một file gộp. `undefined` = clip thường. Chụp một lần lúc nhấc,
   * như mọi hình học hàng xóm khác ở đây.
   */
  otherGroups: (string | undefined)[];
  /** Nhóm của CHÍNH clip đang kéo, hoặc undefined. */
  myGroup: string | undefined;
  /** Every edge this clip may stick to, from `collectSnapEdges`. Empty when SNAP is off. */
  snapEdges: number[];
  /** True on a packed main track, where a drag changes the clip's PLACE IN THE ORDER, not its position. */
  reorderMode: boolean;
  /** Khe trống quanh clip lúc nhấc (magnet TẮT): kéo bị kẹp trong [freeMin, freeMax − dài] để
   *  hai clip không bao giờ đè nhau trên một lane. Track dồn khít không dùng (reorder tự chống đè). */
  freeMin: number;
  freeMax: number;
  /** False until the pointer passes `DRAG_THRESHOLD_PX` — until then this is still a click. */
  opened: boolean;
  /** Latest proposed `timelineStart`. The free-layout commit reads it once, on pointerup. */
  proposedStart: number;
  /** Insertion index among the OTHER clips — the `Array.splice` convention `endSegmentDrag` expects. */
  targetIndex: number;
  /** What the dragged clip stuck to, or null. Drawn by the frame, never by the pointer handler. */
  guideSec: number | null;
  /**
   * Pending `requestAnimationFrame` handle; 0 when no paint is scheduled.
   *
   * A pointer can deliver several events inside one frame — more on a high-rate mouse — and the
   * store cannot show more than one of them. Proposals are therefore accumulated in this ref and
   * published once per frame, which is the most the screen can display anyway.
   */
  frame: number;
}

/**
 * A trim in flight. Same shape of bookkeeping, but this one writes the cut points.
 *
 * ── Why this gesture does not touch the store on every pointer event ──────────────────────────
 *
 * `updateSegment` from inside `pointermove` makes a new `segments` array wake every subscriber, and
 * `Timeline` then rebuilds `cutEnd`, `rulerDuration`, `visibleSegments`, `overlayOwners` and
 * `musicOwners` and reconciles every card — ~6 ms of main-thread work per pointer event, two events per
 * frame. So the trim works the way the drag does: the pointer handler is pure arithmetic into this ref,
 * ONE animation frame paints the card and its neighbours directly through `style`, and the clip list is
 * written exactly once, on release. Same numbers, same clamps, same snapping — roughly a hundred times
 * less work per event.
 */
interface TrimGesture {
  pointerId: number;
  /** The handle holding the pointer capture. Escape has to hand it back by hand; a release does not. */
  captureEl: Element;
  edge: 'left' | 'right';
  startX: number;
  /** Source in/out at grab time, so a re-render mid-gesture cannot move the reference point. */
  initialStart: number;
  initialEnd: number;
  initialTimelineStart: number;
  /**
   * The furthest the out-point may go, and it is NEVER below `initialStart + MIN_SEGMENT_SEC`.
   *
   * That floor is a data-loss guard, not tidiness. A log can describe footage beyond the end of the loaded
   * master (the studio's log runs to 1:05:00 against a 35:29 file). If this ceiling were the bare source
   * length it would sit BELOW such a clip's in-point: the handle proposes an out-point earlier than the
   * in-point, and the store's `kep-nguon` rule (`core/luatCapNhat.ts`, reached through `apLuat`) repairs the
   * impossible interval the only way it can — by dragging the in-point down to the end of the source. One
   * nudge of the right handle on a row logged at 0:50:24-0:52:24 would rewrite it to 0:35:29.30-0:35:29.50:
   * a correctly named clip, 0.2 s long, pointing at the wrong footage, with a plausible timecode printed on
   * the card.
   */
  maxEnd: number;
  /**
   * The furthest the in-point may go. The end of the source, less the minimum clip length.
   *
   * The same failure as `maxEnd` wearing the other hat: on a clip that straddles the end of the master,
   * dragging the head past the end would hand the store an in-point it has to clamp, and the clamp takes the
   * out-point with it. Bounded here, where the number can still be shown to the operator, instead of
   * downstream where it can only be repaired.
   */
  maxStart: number;
  /**
   * Snap references for the edge being dragged — a trim snaps and draws the guide line like every other
   * gesture, so an edge can be lined up with the clip next to it and the SNAP toggle means the same thing
   * everywhere.
   */
  snapEdges: number[];
  /** Biên khe (toạ độ TIMELINE) khi magnet tắt: mép trái vẽ không lùi qua `neighborLeftEnd`,
   *  mép phải vẽ không vượt `neighborRightStart` — trim không được liếm sang clip bên cạnh. */
  neighborLeftEnd: number;
  neighborRightStart: number;
  /**
   * Tổng giây GIỮ KHUNG của clip lúc bấm (HM-FC-07) — phần thẻ dài thêm ngoài footage. Mép phải vẽ = `timelineStart +
   * đoạn nguồn / rate + giu`; không cộng thì thẻ co lại đúng phần giữ trong lúc kéo và nam châm mép phải hít lệch.
   * 0 khi không giữ ⇒ mọi phép dưới trùng từng bit bản cũ.
   */
  giu: number;
  /**
   * False until the pointer has actually moved, exactly like the drag gesture beside it.
   *
   * `beginHistoryTransaction` snapshots the moment it is called; opening it on pointerdown would turn a
   * single stray click on a 10 px trim handle (precisely where the hand lands when reaching for a narrow
   * card) into a no-op undo step AND clear the whole redo stack.
   */
  opened: boolean;

  /** The scale at grab time. A zoom cannot change under a gesture, so this is captured, not read. */
  pps: number;
  /**
   * TỐC ĐỘ CỦA CLIP lúc cầm tay — MỌI phép đổi giây thước ↔ giây nguồn của cú trim đi qua nó
   * (`giayNguonTaiGiayClip` / `giayClipTaiGiayNguon`). Đổi một-đổi-một thì clip 2× kéo mép phải ra 1 s
   * CHỒNG lên clip kề sau 0,5 s, clip 0,5× kéo vào 1 s thước chỉ bớt 0,5 s thước, ripple dời clip sau sai
   * đúng `rate` lần (`check:cut:magnet` mục 8 đo bằng SegmentCard thật). Ở 1× nhân/chia cho 1 là phép
   * chính xác.
   */
  rate: number;

  /**
   * FPS CỦA NGUỒN MÀ CLIP NÀY TRỎ VÀO — lưới mà mốc cắt phải đậu lên lúc thả. `undefined` = nguồn
   * chưa khai, `lamTronTheoKhungHinh` lui về 30.
   *
   * Bắt MỘT LẦN lúc cầm tay, đúng nếp bốn số đo bên dưới và cùng lý do: một cú probe chạy xong
   * giữa chừng cú kéo mà đổi lưới thì hai nửa của cùng một cử chỉ tròn theo hai lưới khác nhau.
   *
   * Đọc theo ĐÚNG đường mà `thumbFloorSec` đang dùng cho sàn seek ô ảnh — `sourceEntryOf(...)
   * .probe.video.fps`, không phải gương `probe` của nguồn đang preview. Một clip không được lấy
   * fps của nguồn A cho ô ảnh rồi fps của nguồn B cho mốc cắt; và với nhiều nguồn thì
   * gương preview thường KHÔNG phải nguồn của clip.
   */
  fps: number | undefined;

  /**
   * MAGNET was on at grab time, so this track is one gapless sequence and the trim has to RIPPLE.
   *
   * On a packed track a clip's position is not a free parameter — it is the sum of the durations before it.
   * So the head cannot move, and a trim can only change this clip's LENGTH; everything after it slides by
   * that change and the run stays gapless. Deliberately a ripple and not a roll: a roll would move the
   * boundary by trimming the NEIGHBOUR's out-point, and in a log-driven cut list every row is a named
   * deliverable, so silently re-pointing row 11's footage because row 12's in-point was nudged is exactly
   * the kind of invisible cut-point rewrite this codebase refuses. A ripple moves only `timelineStart` on
   * the other clips, which is never exported. (Without either, `updateSegment` does not re-pack, so a clip
   * trimmed longer would draw ON TOP of its neighbour on a track that promises no gaps.)
   */
  ripple: boolean;
  /**
   * The cards drawn after this one, in the order the packer will lay them out.
   *
   * Captured as DOM nodes at grab time and translated directly, so the live ripple costs no React
   * render at all. Section headers are absent on purpose: `packTimeline` pins them, because a header
   * spans the rows inside it rather than sitting in the sequence with them.
   */
  followers: HTMLElement[];
  /**
   * The ids of ALL of those (mounted or not): the commit shifts every one by Δ. Shifting only the first — the old
   * `firstFollowerId` — let a growth longer than that clip sort it past the next one (`packTimeline` orders by
   * `timelineStart`), reordering the track in silence.
   */
  followerIds: string[];

  /** The live proposal. Written by the pointer handler; read by the frame and by the commit. */
  nextStart: number;
  nextEnd: number;
  nextTimelineStart: number;
  /** What the dragged edge stuck to, or null. Drawn by the frame, never by the pointer handler. */
  guideSec: number | null;
  /** Pending `requestAnimationFrame` handle; 0 when no paint is scheduled. */
  frame: number;

  /* ─────────────────────────────────────────────────────────────────────────────────────────
   * KẸP BẢNG SỐ — BỐN SỐ ĐO MỘT LẦN MỖI CÚ KÉO, VÌ CHỖ DÙNG CHÚNG LÀ ĐƯỜNG VẼ 60 FPS
   * ─────────────────────────────────────────────────────────────────────────────────────────
   * Bảng số neo vào thẻ nên tràn ra khỏi khung nhìn khi thẻ hẹp (bảng 297 px trên thẻ 79 px thò 218 px
   * sang trái — chui dưới cột nhãn lane, hay ra hẳn ngoài cửa sổ). Phép kẹp ở `popoverPlacement.ts`.
   *
   * Đo LÚC NHẤC chứ không mỗi khung: `paintTrim` chạy mỗi khung sau khi đã GHI `left`/`width` lên thẻ, nên
   * một `getBoundingClientRect()` ở đó là một lượt bắt trình duyệt tính lại layout — mỗi khung, cho đúng cái
   * đường mà `TrimGesture` được viết ra để giữ cho rẻ. Ba con số dưới đây không đổi trong một cú kéo: pane
   * không cuộn (không có auto-scroll nào trong cử chỉ trim) và viền thẻ không đổi giữa chừng.
   */
  /** Khung nhìn ngang của `.cut-scroll`, toạ độ NỘI DUNG. ±Infinity = không tìm thấy pane ⇒ không kẹp. */
  khungTrai: number;
  khungPhai: number;
  /** Viền trái thẻ (`clientLeft`): `left-0`/`right-0` bám hộp-ĐỆM, còn `style.left` là hộp-VIỀN. */
  vienThe: number;
  /**
   * Bề ngang bảng và SỐ KÝ TỰ đã đo ra nó. `-1` = chưa đo.
   *
   * Bảng chưa tồn tại lúc nhấc (React mới `setIsTrimming*` xong), nên nó được đo ở khung vẽ đầu
   * tiên. Đo lại CHỈ khi số ký tự đổi — chữ là `text-mono` (`--font-mono`, monospace), nên cùng
   * số ký tự là cùng bề ngang, chính xác chứ không xấp xỉ. Chuỗi đổi độ dài vài lần một cú kéo
   * («6s» → «1m 6s», «+9.99s» → «+10.01s»), tức vài lượt `offsetWidth` chứ không phải 60/giây.
   */
  bangRong: number;
  bangChu: number;
}

/** Gạch chéo phần GIỮ KHUNG (HM-FC-07) — đúng khuôn gạch của clip tắt tiếng: phần giữ im tiếng trong file ra. */
const GACH_GIU_KHUNG = 'repeating-linear-gradient(45deg, rgba(16,24,40,0.10) 0 5px, transparent 5px 10px)';
/** Ô phần giữ hẹp hơn chừng này thì chỉ còn gạch chéo — icon 14 px + 2 px thở mỗi bên. */
const GIU_KHUNG_ICON_MIN_PX = 18;

const SegmentCardImpl: React.FC<SegmentCardProps> = ({
  segment,
  index,
  pixelsPerSecond,
  viewLeftPx,
  viewWidthPx,
}) => {
  const t = useT();
  /**
   * Narrow selectors, one field each: a bare `useStore()` subscribes to the whole state object (zustand v5)
   * and every `set` makes a new object — so `setCurrentTime` firing 4-60 times a second would re-render every
   * card (~7 lucide SVGs each) during plain playback. Narrow selectors plus the `React.memo` below mean a
   * card re-renders only when its own clip changes.
   *
   * `currentTime`, `segments` and `autoSnapping` are deliberately absent: they are needed once, at grab
   * time, and are read from `useStore.getState()` inside the drag handler (`mainTrackMagnet` is the
   * exception — see its selector below).
   */
  // Anchor ĐƠN hoặc thành viên vùng chọn NHIỀU (Cmd-click) — cùng một lớp áo brand-tint:
  // người dựng cần thấy rõ những clip nào sắp vào chung một file trước khi bấm MERGE.
  const isAnchor = useStore((s) => s.selectedSegmentId === segment.id);
  /**
   * Số thứ tự của clip trong vùng chọn NHIỀU (0-based), -1 khi không thuộc vùng chọn nhiều.
   *
   * Chọn đúng một clip thì trả -1: áo brand-tint đã nói "đang chọn" rồi, thêm một con số «1»
   * chỉ là nhiễu. Từ hai clip trở lên thì con số mới có nghĩa — nó chính là thứ tự các mảnh sẽ
   * được nối khi bấm GỘP.
   */
  const multiIndex = useStore((s) =>
    s.selectedSegmentIds.length > 1 ? s.selectedSegmentIds.indexOf(segment.id) : -1,
  );
  const isSelected = isAnchor || multiIndex >= 0;
  const setSelectedSegmentId = useStore((s) => s.setSelectedSegmentId);
  const toggleSegmentInSelection = useStore((s) => s.toggleSegmentInSelection);
  const selectSegmentRangeTo = useStore((s) => s.selectSegmentRangeTo);
  const toggleSegmentRetain = useStore((s) => s.toggleSegmentRetain);
  const setSegmentColor = useStore((s) => s.setSegmentColor);
  const promoteSourceBar = useStore((s) => s.promoteSourceBar);
  const splitSegmentAt = useStore((s) => s.splitSegmentAt);
  /**
   * Công cụ đang cầm — ĐĂNG KÝ THEO DÕI chứ không đọc `getState()` như magnet/snap của cú kéo.
   *
   * Ba thứ kia chỉ cần biết một lần, tại thời điểm nhấc chuột. Cái này thì đổi HÌNH của card ngay
   * khi gõ B: con trỏ phải thành lưỡi dao trước khi người dựng bấm, không thì họ bấm thử một cái
   * để xem app đã đổi chế độ chưa — và cú bấm thử ấy cắt mất một clip. Đổi khi gõ phím chứ không
   * đổi theo playhead, nên cái giá là hai lượt render mỗi lần chuyển công cụ.
   */
  const toolMode = useStore((s) => s.toolMode);
  const updateSegment = useStore((s) => s.updateSegment);
  const tachAmThanh = useStore((s) => s.tachAmThanh);
  const deleteSegment = useStore((s) => s.deleteSegment);
  /* XOÁ CẢ VÙNG CHỌN — cùng một hàm store mà phím Delete và nút XOÁ của thanh công cụ gọi. */
  const xoaVungChon = useStore((s) => s.xoaVungChon);
  /**
   * Bao nhiêu clip đang trong vùng chọn nhiều, NHƯNG chỉ khi clip này nằm trong đó — 1 nếu không.
   *
   * Đọc như vậy để mục XOÁ của menu không bao giờ hứa «Xoá các clip (5)» trên một clip đứng
   * ngoài vùng chọn: `handleContextMenu` đã chọn lại clip bị bấm nếu nó chưa được chọn, nên khi
   * menu mở trên clip ngoài vùng thì vùng chọn đã chỉ còn chính nó.
   */
  /* HAI SELECTOR RẺ, KHÔNG MỘT SELECTOR BẬC HAI: `.includes()` trong thân selector là mỗi thẻ mounted × mỗi
     `set()` ⇒ O(N·K) (0,832 ms mỗi `set()` ở N=1000 khi quây hết). `tapVungChon` dựng `Set` MỘT lần cho mỗi
     tham chiếu mảng rồi mọi thẻ hỏi O(1), còn con số mượn đúng phép đếm ĐÃ LỌC mà nút XOÁ trên thanh công
     cụ dùng — nên ba cửa xoá in cùng một con số. */
  const trongVungChon = useStore((s) => tapVungChon(s.selectedSegmentIds).has(segment.id));
  const soClipDaLoc = useStore((s) => demClipThatDangChon(s.segments, s.selectedSegmentIds));
  const soDangChon = trongVungChon ? soClipDaLoc : 1;
  /* Đầu đọc đi qua `useStore.getState().setCurrentTime` trong `handleCardClick` — TỚI GIÂY DƯỚI CON TRỎ,
     không về mép clip. Không đăng ký selector cho nó: xem lý lẽ tại chỗ gọi. */
  const moveSegment = useStore((s) => s.moveSegment);
  const moveSegments = useStore((s) => s.moveSegments);
  const beginSegmentDrag = useStore((s) => s.beginSegmentDrag);
  const updateSegmentDrag = useStore((s) => s.updateSegmentDrag);
  const endSegmentDrag = useStore((s) => s.endSegmentDrag);
  const setSnapGuide = useStore((s) => s.setSnapGuide);
  const setBladeCut = useStore((s) => s.setBladeCut);
  const beginHistoryTransaction = useStore((s) => s.beginHistoryTransaction);
  const endHistoryTransaction = useStore((s) => s.endHistoryTransaction);
  const setSegmentCutMode = useStore((s) => s.setSegmentCutMode);
  const videoDuration = useStore((s) => s.videoDuration);
  /** Named in the refusal below, because "past the end of the source" means nothing without it. */
  const videoName = useStore((s) => s.videoName);
  /* Mảng `sources` chỉ đổi khi thêm/gỡ/đo nguồn — zustand trả cùng tham chiếu giữa các lần set,
     nên subscribe thẳng không phá React.memo của card (khác các selector object bị cấm ở trên). */
  const sources = useStore((s) => s.sources);
  /**
   * TRẦN TRIM CỦA CHÍNH CLIP NÀY — KHÔNG PHẢI GƯƠNG `videoDuration`.
   *
   * `videoDuration` là gương của NGUỒN ĐANG PREVIEW. Với nhiều nguồn, một clip cắt từ đoạn sau của nguồn B
   * có `startTime` vượt độ dài nguồn A — đang preview nguồn A thì mọi phép kẹp dưới đây (từ chối «Not in
   * this video», trần `maxEnd`/`maxStart`, ô out-point) lấy NHẦM mốc của nguồn A áp lên footage của nguồn B:
   * tay nắm chết cứng, ô in/out chối giá trị có thật. Store kẹp theo từng clip (`updateSegment` →
   * `sourceDurationOf`); component phải nhìn cùng một mốc, không thì màn hình từ chối thứ store cho phép.
   * Quy ước: 0 = nguồn chưa đo = KHÔNG kẹp trần.
   */
  const clipSourceDuration = sourceDurationOf(sources, segment, videoDuration);
  /** Tên file NGUỒN CỦA CLIP cho câu từ chối — chối bằng tên file khác là câu nói dối có địa chỉ. */
  const clipSourceName = sourceOf(sources, segment)?.ref.name || videoName;
  /**
   * Subscribed, unlike the other three gesture inputs, because it changes what the handles DO.
   *
   * The drag reads Magnet from `getState()` at grab time and that is right — it is needed once, and
   * subscribing to it would be one more thing waking every card. But the trim now behaves visibly
   * differently on a packed track, and a tooltip that describes the other behaviour is worse than no
   * tooltip. Magnet moves on a button press, not on a playhead tick, so the cost is two renders per
   * press.
   */
  const mainTrackMagnet = useStore((s) => s.mainTrackMagnet);
  /** How far before the requested in-point a stream copy will really start, if it was measured. */
  const driftSec = useStore((s) => s.keyframeDrift[segment.id]?.driftSec ?? 0);

  /**
   * The two drag subscriptions, both deliberately reduced to a PRIMITIVE.
   *
   * `dragState` itself is a new object on every pointer move; subscribing to it would re-render every card
   * per move. Selecting a number out of it instead means zustand's `Object.is` check drops the update for
   * every card whose own answer has not changed: the held card re-renders per move (it has to, it is
   * moving), and a neighbour re-renders only on the two frames where the gap actually opens or closes.
   */
  const dragOffsetPx = useStore((s) =>
    s.dragState && s.dragState.memberIds.includes(segment.id) ? s.dragState.offsetPx : null,
  );
  const isDragging = dragOffsetPx !== null;

  /**
   * How far this card has to slide, in seconds, to open the gap the held clip will drop into.
   *
   * Derived rather than stored, because it is a pure function of the proposal. On a packed track the
   * clip that is lifted out takes its own width out of the run, so every card the drag has passed
   * moves by exactly that width — the same arithmetic `reorderedSegments` will do for real on drop,
   * which is why the card does not jump when the gesture commits: `left` gains precisely what the
   * transform gives up.
   */
  /* Phép tính nằm ngoài thân selector: quét TRỌN `s.segments` trong mỗi thẻ mounted trên mỗi `set()` là
     2N² phép một nhịp rê (48 % thời gian một nhịp ở N=1000). `bangDayKhiKeo` dựng đáp án cho MỌI thẻ bằng
     một lượt quét và nhớ theo `(segments, memberIds)` — hai thứ đứng yên suốt cú kéo — nên cả cú kéo chỉ
     còn MỘT lượt quét. Công thức ở `core/dayKhiKeo.ts`; gate `check:cut:daykeo` buộc nó vào cái mà cú thả
     thật sự làm. Vẫn trả một SỐ nguyên thuỷ, và thân không có `.filter/.map/.sort` — `check:selectors` xanh. */
  const gapShiftSec = useStore((s) => {
    const drag = s.dragState;
    // The fast path, and the one that runs on every playhead tick: no drag, no work.
    if (!drag || drag.memberIds.includes(segment.id)) return 0;
    // Section headers are pinned by `reorderedSegments` — they span the rows inside them and
    // are never renumbered — so one never slides, and dragging one moves nothing else either.
    if (segment.isGroup) return 0;
    // With MAGNET off, free layout never packs neighbours on drop — preview must promise 0.
    if (!s.mainTrackMagnet) return 0;
    return dayChoThe(bangDayKhiKeo(s.segments, drag.memberIds), segment.id, drag.targetIndex);
  });

  /**
   * True for every card while any drag is in flight. A boolean, so it costs each card exactly two
   * re-renders per gesture — but it is what arms the slide transition BEFORE `gapShiftSec` changes,
   * and what disarms it on drop so the card lands instead of drifting.
   */
  const isDragActive = useStore((s) => s.dragState !== null);

  const [isEditingTag, setIsEditingTag] = useState(false);
  const [tagInput, setTagInput] = useState(segment.tag);
  const [isEditingTimes, setIsEditingTimes] = useState(false);
  const [inInput, setInInput] = useState('');
  const [outInput, setOutInput] = useState('');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [isTrimmingLeft, setIsTrimmingLeft] = useState(false);
  const [isTrimmingRight, setIsTrimmingRight] = useState(false);
  /**
   * Set when a handle is grabbed on a clip whose footage is not in the loaded master at all (a log can run
   * past the end of the file). Such a row cannot be trimmed against this file; writing a cut point anyway
   * would make the store repair it by moving the in-point to the end of the source. Saying so is the only
   * honest answer.
   */
  const [beyondSourceNotice, setBeyondSourceNotice] = useState(false);
  /** Open while a section header is one click away from being queued for export. See below. */
  const [confirmGroupKeep, setConfirmGroupKeep] = useState(false);
  /**
   * Toạ độ của cú chuột phải, hoặc null khi menu đóng.
   *
   * Toạ độ CLIENT chứ không phải offset trong card: menu đi qua portal ra `body` và định vị
   * `fixed`, và hai thứ ấy cùng một hệ quy chiếu — trộn vào là menu mọc lệch đúng bằng quãng cuộn
   * của pane timeline.
   */
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);

  /** True once a press has passed the drag threshold, so the trailing click does not also seek. */
  const dragMovedRef = useRef(false);
  /**
   * Cú nhấn vừa rồi có kèm phím bổ trợ (⌘/Shift) không — để NUỐT cú `click` đuôi của nó.
   *
   * Một cú ⌘-click THẬT phát đủ pointerdown → mousedown → pointerup → mouseup → **click**, và
   * `handleCardClick` gọi `setSelectedSegmentId`, hàm này đặt lại `selectedSegmentIds = [id]` — cắt sạch
   * vùng chọn vừa cộng. Phép thử chỉ bắn `pointerdown` tổng hợp thì không bao giờ chạm tới cú click đó.
   */
  const modifierPressRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<DragGesture | null>(null);
  const trimRef = useRef<TrimGesture | null>(null);
  /**
   * The live in/out readout, written with `textContent` rather than through React: the numbers have to move
   * with the handle, and putting them in state would put a render back on every pointer event. One node,
   * one string assignment per frame.
   */
  const readoutRef = useRef<HTMLDivElement>(null);
  /**
   * KHUNG của bảng số — cái được `translateX` để kẹp nó lại trong khung nhìn (xem `paintTrim`).
   *
   * Hai node chứ không một: `readoutRef` là dòng CHỮ, và transform phải đặt lên cái hộp có
   * viền/nền/bóng, không thì chữ trượt đi còn cái hộp đứng lại.
   */
  const readoutBoxRef = useRef<HTMLDivElement>(null);

  // Undo, a re-import or an edit elsewhere can change the tag under us; without this the input
  // would keep showing whatever was typed before.
  useEffect(() => {
    if (!isEditingTag) setTagInput(segment.tag);
  }, [segment.tag, isEditingTag]);

  /**
   * Geometry, defended against NaN.
   *
   * A NaN reaching `style.left` collapses the card to the track origin, where it silently stacks on
   * top of clip #1 and looks like a duplicate rather than like corrupt data. `pixelsPerSecond` is
   * derived from the zoom slider and `timelineStart` can arrive from an undo snapshot or a partially
   * parsed row, so neither is trusted here.
   */
  const safePps = Number.isFinite(pixelsPerSecond) && pixelsPerSecond > 0 ? pixelsPerSecond : 1;
  const rawDuration = segmentDuration(segment);
  const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : MIN_SEGMENT_SEC;
  // Mốc dùng giây đầu ra của clip, giống inspector; không chia speed lần thứ hai.
  const mocTrenThe = React.useMemo(() => [...new Set(
    Object.values(segment.bienDoi?.duongCong ?? {}).flatMap(ds => chuanHoaMoc(ds)
      .filter(d => d.tSec >= 0 && d.tSec <= duration + 1e-3).map(d => Math.min(d.tSec, duration))),
  )].sort((a, b) => a - b), [segment.bienDoi?.duongCong, duration]);

  /**
   * How wide the card is DRAWN, which is not always how much footage it cuts.
   *
   * The two differ for exactly one thing: the source bar of a video whose probe has not come back.
   * Its real length is unknown — stored as `endTime: 0`, never as a plausible guess — so
   * `segmentDuration` honestly answers 0.2 s and the bar would be a 6 px sliver the operator reads
   * as "adding the video did nothing". `displayDuration` draws it as a provisional block instead.
   * Never compute a cut, a timecode or a snap target from this number.
   */
  const rawDrawn = displayDuration(segment);
  const drawnDuration = Number.isFinite(rawDrawn) && rawDrawn > 0 ? rawDrawn : MIN_SEGMENT_SEC;
  const isProvisional = isProvisionalSource(segment);

  /**
   * The master recording sitting on the track as one bar, before any log has been imported.
   *
   * IT NEEDS ITS OWN LOOK. `isSource` is not retained — it is not a clip and nothing exports it — so without
   * its own branch it would fall into the SKIP look: `bg-sunken` (#F2F4F7) on a lane that is also #F2F4F7, a
   * 1.00:1 fill, invisible except for its hairline. It is also the ONLY thing on screen at that moment, the
   * worst possible time for the app to look like nothing happened.
   */
  const isSourceBar = Boolean(segment.isSource);

  const safeTimelineStart = Number.isFinite(segment.timelineStart)
    ? Math.max(0, segment.timelineStart)
    : 0;

  const widthPx = Math.max(MIN_CARD_PX, drawnDuration * safePps);
  const leftPx = safeTimelineStart * safePps;
  /* GIỮ KHUNG (HM-FC-07): thẻ dài thêm phần giữ đầu/cuối (`drawnDuration` đã gồm nó), nhưng dải phim và dải sóng là
     FOOTAGE — chúng đứng GIỮA hai phần giữ, đúng giây thước của mình; kéo giãn ra cả thẻ là sóng nói có tiếng trong
     phần giữ (file ra im) và mọi đỉnh sóng lệch sớm đúng phần giữ đầu. 0 khi không giữ ⇒ mọi phép dưới trùng bản cũ,
     DOM không thêm một thuộc tính (các nhánh `coGiu`). */
  const giuDauPx = giayGiuDau(segment) * safePps;
  const giuCuoiPx = giayGiuCuoi(segment) * safePps;
  const coGiu = giuDauPx + giuCuoiPx > 0;
  const footagePx = coGiu ? Math.max(0, widthPx - giuDauPx - giuCuoiPx) : widthPx;



  // Progressive disclosure: a card narrower than its own controls must not render them — they would
  // overflow the card and sit over the neighbouring clip.
  const showActions = widthPx >= FULL_CARD_PX;
  const showLabels = widthPx >= LABEL_CARD_PX;
  /**
   * BẬC «ĐỦ CHỮ» (≥ 300px): số thứ tự, CHỮ «KEEP», hàng huy hiệu phụ (MERGE / GROUP / ENC / LUT / trôi
   * keyframe), con số độ dài, tên sản phẩm và nút tắt tiếng chỉ hiện từ đây. Bậc 150–300 chỉ có
   * `Clip 02 ✓ … •••` — tên, một dấu, một menu; mọi món còn lại lùi lên bậc này chứ không «truncate nhỏ đi».
   */
  const laDu = widthPx >= BAC_DU_PX;
  /**
   * A source bar whose length has not come back from the probe has no in/out points to trim.
   *
   * Its `endTime` is 0, which is this codebase's convention for "not measured yet" rather than a
   * duration — so a trim would write a real number into the field that says the number is not known
   * and the bar would stop redrawing itself when ffprobe answered. Handles come back with the
   * measurement.
   */
  const showHandles = widthPx >= 40 && !isProvisional;

  /*
   * Badge ENC đếm theo GIAO NHAU, không theo `overlayIds` sở hữu: exporter nung một overlay gắn đâu đó vào
   * MỌI clip nó đè. `segmentNeedsReencode` (câu-trả-lời-khi-mù cho caller không có thư viện) ở đây sẽ làm
   * badge im lặng trên những clip đang thật sự bị ép re-encode. Hai selector trả SỐ — luật check-selectors.
   */
  const burnedOverlayCount = useStore((st) =>
    segment.isSource || segment.isGroup
      ? 0
      : countOverlaysCoveringSegment(segment, st.segments, st.overlays),
  );
  const burnedMusicCount = useStore((st) =>
    segment.isSource || segment.isGroup
      ? 0
      : countMusicCoveringSegment(segment, st.segments, st.musicTracks),
  );
  /* Khử ồn đứng cùng hàng với overlay/nhạc ở đây, và phải đứng: nó là thứ THỨ BA
     làm clip mất «tốc độ đĩa». Badge ENC im lặng trên một clip đang bị nén lại là đúng cái làm
     con số «17 mảnh, nhanh gấp 113 lần thời gian thực» thành một lời hứa app không giữ được.
     Gate `check:cut:nenlai` khẳng định badge này và cửa `planAddIns` nói cùng một câu. */
  const khuOnBat = !!segment.khuOn && !segment.isMuted;
  /* LUT màu — thứ THỨ TƯ làm clip mất «tốc độ đĩa», và là thứ duy nhất trong bốn mà người dựng THẤY ĐƯỢC hệ
     quả bằng mắt. Cùng lẽ với khử ồn ngay trên: badge im lặng trên một clip đang bị nén lại là một lời hứa
     app không giữ được. Không hỏi `isMuted` — màu chẳng liên quan gì tới tiếng. */
  const lutBat = !!segment.lutId;
  const needsReencode =
    segment.cutMode === 'precise' ||
    !laTocDoThuong(segment.tocDo) || // khác 1× là setpts/atempo ⇒ re-encode, không có đường copy
    burnedOverlayCount > 0 ||
    burnedMusicCount > 0 ||
    khuOnBat ||
    lutBat;
  const showDrift = !needsReencode && driftSec >= DRIFT_WARN_SEC;
  /**
   * ═══ «ĐANG NÉN» — MỘT TRẠNG THÁI THẬT, KHÔNG PHẢI MỘT DỰ BÁO ═════════════════════════════════
   *
   * ENC nói ở thì HIỆN TẠI TIẾP DIỄN: clip ĐANG được encode / process, và khi hoàn tất thì status TỰ BIẾN
   * MẤT. `needsReencode` ngay trên là một câu về TƯƠNG LAI («clip này sẽ bị nén lại khi bấm render») — đúng
   * và cần, nhưng không bao giờ biến mất vì nó không mô tả một việc đang chạy.
   *
   * Trạng thái thật có sẵn trong store: `BulkRenderModal` soi gương `renderJobs` vào store để phần còn lại
   * của app thấy một lô đang chạy, và ĐÓNG hộp render KHÔNG dừng lô (X và CLOSE không bao giờ bị khoá) —
   * người dựng có thể nhìn timeline hàng chục phút trong khi FFmpeg chạy.
   *
   * SELECTOR TRẢ MỘT CHUỖI, KHÔNG TRẢ JOB. `check:selectors` cấm selector dựng object/mảng mới (React #185 —
   * sập cả workspace Fast Cut). `.find(...)` được tha vì nó trả phần tử CÓ SẴN, nhưng ở đây kể cả thế cũng
   * thừa: thẻ chỉ cần một chữ, nên nó lấy đúng một chữ và mọi lần ghi tiến độ (`progress` nhảy 60 lần một
   * phút cho MỖI clip) không đánh thức mọi thẻ.
   */
  const trangThaiNen = useStore(
    (st) => st.renderJobs.find((j) => j.segmentId === segment.id)?.status ?? '',
  );
  const dangNen = trangThaiNen === 'running';
  const isGroup = Boolean(segment.isGroup);
  /**
   * ═══ AI ĐEO Ô ẢNH ═══════════════════════════════════════════════════════════════════════════
   *
   * Ranh giới là «một khung ≠ một dải», viết thẳng ra chứ không suy ra từ `isSource`. Một DẢI FRAME (nhiều
   * khung, cuộn theo thước) vẽ trên thanh master 6,5 GB đã làm SẬP app, nên thanh nguồn không bao giờ đeo
   * dải. Nhưng MỘT ô ảnh (một cú seek, một khung, có `requestVideoFrameCallback` xác nhận, hàng đợi một
   * luồng, cache LRU 200 ô) thì rẻ như mọi clip thường; cấm cả nó là thanh nguồn vừa nạp không có ảnh, chỉ
   * các mảnh cắt ra mới có.
   *
   * `!isGroup`: section header không phải footage, nó là một cái nhãn ôm mấy dòng — không có khung hình nào
   * để chụp cho nó.
   */
  /* NGƯỠNG LỚN THEO BỀ RỘNG Ô ẢNH: lời hứa của `THUMB_CARD_PX` là «200 = 64 ô ảnh + 8 khe + 128 cho chữ»,
     nhưng ô ảnh rộng tới `THUMB_W_MAX_PX` = 96 với nguồn ngang/vuông (thẻ 201 px đeo ảnh 96 ⇒ nhãn còn 27 px
     và in «#…»). Phần vượt 64 phải cộng vào ngưỡng, để chữ luôn có đúng 128 px; ô ảnh hẹp hơn 64 (nguồn
     dọc) giữ ngưỡng 200. `showThumb` cần `thumbW`, nên khối ấy đứng ở đây. */
  /**
   * Bề rộng ô ảnh, suy từ TỈ LỆ THẬT của nguồn (selector trả một SỐ — luật check-selectors).
   *
   * Không có probe thì đoán 16:9, vì đó là thứ trả về một ô ngang bình thường thay vì một cột vô lý. Trần
   * `THUMB_W_MAX_PX` giữ cho video siêu ngang không ăn hết chỗ của chữ.
   */
  const tiLeNguon = useStore((st) => {
    // Cùng luật per-source với ba selector trên: tỉ lệ khung là của nguồn CỦA CLIP.
    const e = sourceEntryOf(st.sources, segment.sourceId);
    const probe = e ? e.probe : st.probe;
    const w = probe?.video?.width;
    const h = probe?.video?.height;
    return w && h && h > 0 ? w / h : 16 / 9;
  });
  /*
   * BỀ RỘNG **VÀ** BỀ CAO, cả hai suy từ một tỉ lệ. Trần bề rộng có việc thật (chữ phải còn chỗ), nên khi
   * trần cắn thì bề CAO phải co theo để ô luôn ĐÚNG tỉ lệ nguồn: ô cao cứng với bề rộng bị trần chặn thì
   * nguồn NGANG ra một ô sai tỉ lệ và `object-cover` xén mất tới 32% bề ngang (thấy khoảng GIỮA khung hình
   * chứ không phải khung hình), trong khi nguồn dọc vẫn đẹp nên lỗi chỉ lộ nửa số ca. Không xén một cạnh
   * nào, ở mọi tỉ lệ.
   */
  const thumbW = Math.min(THUMB_W_MAX_PX, Math.max(24, Math.round(THUMB_H_PX * tiLeNguon)));
  const thumbH = Math.min(THUMB_H_PX, Math.max(24, Math.round(thumbW / tiLeNguon)));
  // Nguồn và sàn seek lấy từ store TẠI ĐÂY rồi truyền xuống hook: `thumbnailService` cố ý không biết gì về
  // store (nếu nó import store thì thành vòng tròn — xem chú thích của hook).
  //
  // SELECTOR TRẢ PRIMITIVE (string/number), KHÔNG GỘP OBJECT: zustand so kết quả selector bằng tham chiếu,
  // một `{ url, path }` dựng mới mỗi lần chạy là lần nào cũng «đã đổi» → re-render vô hạn → React #185 (sập
  // Fast Cut).
  // Ô ảnh lấy theo NGUỒN CỦA CLIP (`segment.sourceId`), không theo gương preview — clip nguồn B đeo frame của
  // nguồn A là ảnh nói dối. Gương (videoUrl/sourceRef/probe) là fallback khi danh sách nguồn chưa dựng (dữ
  // liệu cũ).
  const thumbUrl = useStore((st) => {
    const e = sourceEntryOf(st.sources, segment.sourceId);
    return (e ? e.url : st.videoUrl) ?? '';
  });
  const thumbPath = useStore((st) => {
    const e = sourceEntryOf(st.sources, segment.sourceId);
    return e?.ref.path ?? st.sourceRef?.path ?? '';
  });
  const thumbFloorSec = useStore((st) => {
    // Sàn seek là CỦA TỪNG FILE (probe.startTimeSec — clip điện thoại đo được 0,166 s): lấy
    // probe của nguồn mà clip trỏ vào, không phải của nguồn đang preview.
    const e = sourceEntryOf(st.sources, segment.sourceId);
    const probe = e ? e.probe : st.probe;
    const start = probe?.startTimeSec ?? 0;
    const fps = probe?.video?.fps;
    const frame = fps && Number.isFinite(fps) && fps > 0 ? 1 / fps : 1 / 30;
    return start > 0 ? start + frame * 1.5 : 0;
  });

  /**
   * ═══ AI ĐEO DẢI PHIM, AI ĐEO MỘT Ô ẢNH ═══════════════════════════════════════════════════════
   *
   * DẢI PHIM cho CLIP THẬT. Một chuỗi ô liên tục, mỗi ô một thời điểm khác nhau, mật độ đổi theo zoom —
   * toàn bộ phép ấy nằm ở `<Filmstrip>`/`thumbnailService`, thẻ chỉ nói «có» và đưa toạ độ.
   *
   * MỘT Ô ẢNH cho THANH NGUỒN — không phải chỗ tiết kiệm mà là ranh giới «một khung ≠ một dải» (khối «AI
   * ĐEO Ô ẢNH»): thanh nguồn là cả cuốn băng gốc chứ không phải một clip đã cắt. `check:cut:thumbnail` đo
   * đúng ô ảnh của thanh nguồn (bề rộng, bề cao, tỉ lệ 16:9, trần 96).
   *
   * NHÓM (section header) không có cái nào: nó là một cái nhãn ôm mấy dòng, không có footage. THANH CHƯA ĐO
   * (`isProvisional`, `endTime = 0`) cũng không có dải: `tinhDaiAnh` sẽ lấy khoảng [start, 0] làm cửa sổ lấy
   * mẫu, tức một dải nói dối về footage chưa ai đo.
   */
  const daiPhimBat =
    !isSourceBar &&
    !isGroup &&
    !isProvisional &&
    widthPx >= MIN_CARD_PX &&
    Boolean(thumbUrl && thumbPath);
  /* NGƯỠNG LỚN THEO BỀ RỘNG Ô ẢNH giữ nguyên cho nhánh MỘT Ô; thêm `!daiPhimBat` để hai
     nhánh loại trừ nhau — một thẻ không bao giờ đeo cả dải lẫn ô lẻ. */
  const showThumb =
    !daiPhimBat && widthPx >= THUMB_CARD_PX + Math.max(0, thumbW - 64) && !isGroup;
  const thumb = useSegmentThumbnail(thumbUrl, thumbPath, segment.startTime, thumbFloorSec, showThumb);
  /* ẢNH KHUNG TĨNH CHO VÙNG GIỮ KHUNG (HM-FC-07): cùng hàng đợi + LRU cache `thumbnailService`,
     không mở decoder thứ hai. Khi clip không giữ khung thì `enabled = false` ⇒ 0 chi phí. */
  const giuDauThumb = useSegmentThumbnail(
    thumbUrl,
    thumbPath,
    segment.startTime,
    thumbFloorSec,
    daiPhimBat && giuDauPx > 0,
  );
  const giuCuoiThumb = useSegmentThumbnail(
    thumbUrl,
    thumbPath,
    Math.max(segment.startTime, segment.endTime - LUI_KHUNG_CUOI_SEC),
    thumbFloorSec,
    daiPhimBat && giuCuoiPx > 0,
  );
  /**
   * CỬA SỔ NHÌN ĐỔI SANG TOẠ ĐỘ CLIP — nguyên văn hợp đồng của `<Filmstrip>`.
   *
   *     cuaSoTraiPx = viewLeftPx − segment.timelineStart × pixelsPerSecond
   *
   * Số ÂM là hợp lệ (clip bắt đầu bên phải mép trái cửa sổ) và tuyệt đối không kẹp về 0: kẹp là
   * nói dối về chỗ cửa sổ đang đứng, và dải sẽ lấy mẫu sai đoạn.
   *
   * `viewWidthPx <= 0` ⇒ KHÔNG truyền cửa sổ nào (bỏ trống hai prop) chứ không truyền một cửa sổ
   * rộng 0. Khung hình đầu tiên (pane chưa đo được) và mọi gate cũ đều rơi vào ca ấy; một cửa sổ
   * rộng 0 nghĩa là «không ô nào lọt», tức dải trống trơn cho tới lượt vẽ sau. Bỏ trống thì
   * `Filmstrip` lấy trọn clip và để `TRAN_O_DAI` chặn — thưa hơn, nhưng có hình.
   */
  const coCuaSo = Number.isFinite(viewWidthPx) && viewWidthPx > 0;

  /*
   * ═══════════════════════════════════════════════════════════════════════════════════════
   * DẢI SÓNG ÂM CỦA CHÍNH CLIP VIDEO NÀY — clip có tiếng thì thẻ phải thấy sóng
   * ═══════════════════════════════════════════════════════════════════════════════════════
   * DÙNG LẠI NGUYÊN HẠ TẦNG SÓNG CỦA LANE NHẠC, KHÔNG VIẾT ĐƯỜNG THỨ HAI: `useSongEnvelope` +
   * `services/songService.ts` (hàng chờ một luồng, hai tầng cache, LRU) + `core/song.ts` (phép đổi
   * pixel↔giây). Ba lý do:
   *   · KHOÁ CACHE LÀ KHOÁ NGUỒN, không phải khoá clip: mọi clip cắt ra từ MỘT master dùng chung MỘT kim tự
   *     tháp — giải mã đúng một lần cho cả timeline.
   *   · Phép gióng trục ở mọi mức zoom là bài khó nhất của cả món này và đã có gate canh; một thư viện vẽ
   *     sóng khác là thay một thứ đang đúng bằng một thứ phải chỉnh lại từ đầu.
   *   · `check:cut:ipc` giữ nguyên hợp đồng lệnh: không `showwavespic`, không file PNG tạm.
   *
   * BA CỬA TẮT ĐI TRƯỚC, ĐO BẰNG `probe`, KHÔNG TẢI MỘT BYTE NÀO ĐỂ HỎI: có luồng âm thanh không, dài quá
   * `TRAN_GIAY` không, nặng quá `TRAN_BYTE_VIDEO` không (xem `lyDoKhongSong`) — fetch cả master 6,5 GB là
   * một cú treo máy, nhưng chặn mọi bed trỏ vào video thì chặn luôn clip 7 MB.
   *
   * BỐN SELECTOR TRẢ NGUYÊN THUỶ, TUYỆT ĐỐI KHÔNG GỘP OBJECT — cùng luật `check:selectors` mà các selector ô
   * ảnh ngay trên giữ (React #185). `songCoTieng` trả `1 | 0 | -1` chứ không `boolean | null` vì `-1`
   * («chưa probe») phải phân biệt được với `0` («đã hỏi, không có tiếng»): một cái là dải mờ đang chờ, cái
   * kia là im lặng sạch không vẽ gì.
   */
  const songUrl = thumbUrl;
  const songPath = thumbPath;
  const songCoTieng = useStore((st) => {
    const e = sourceEntryOf(st.sources, segment.sourceId);
    const probe = e ? e.probe : st.probe;
    if (!probe) return -1;
    return probe.audio ? 1 : 0;
  });
  const songGiayNguon = useStore((st) => {
    const e = sourceEntryOf(st.sources, segment.sourceId);
    return (e ? e.probe : st.probe)?.durationSec ?? 0;
  });
  const songByteNguon = useStore((st) => {
    const e = sourceEntryOf(st.sources, segment.sourceId);
    return (e ? e.probe?.sizeBytes : st.probe?.sizeBytes) ?? e?.ref.sizeBytes ?? 0;
  });

  /**
   * Vì sao thẻ này không có sóng — `null` nghĩa là có.
   *
   * `isProvisional` đi vào đây chứ không đứng riêng: thanh master chưa đo xong có `endTime = 0`,
   * nên `duration` là 0,2 s bịa ra để vẽ. Lấy 0,2 s ấy làm cửa sổ nguồn thì sóng vẽ 0,2 giây đầu
   * của file kéo giãn ra cả thanh — tức sóng lệch giờ.
   */
  const songTuChoi = isProvisional || isGroup
    ? 'chua-do'
    : lyDoKhongSong(
        songCoTieng === -1 ? null : songCoTieng === 1,
        songGiayNguon,
        songByteNguon,
        Boolean(songPath && !songPath.startsWith('web:')),
      );

  /**
   * Thẻ hẹp hơn ngần này thì sóng thành MỘT VỆT ĐẶC, không còn là thông tin. Ngưỡng trùng `LABEL_CARD_PX` +
   * nửa bậc — dưới mức ấy thẻ đã bỏ cả tên clip, và thẻ không đủ chỗ cho tên thì không đủ chỗ cho sóng.
   */
  const SONG_THE_MIN_PX = 120;

  /**
   * ĐÃ TÁCH TIẾNG CHƯA — cửa tắt thứ tư của dải sóng.
   *
   * TÁCH khác CÂM. Tắt tiếng thì tiếng vẫn nằm trong file nguồn, bật lại là nó về, nên người dựng cần thấy
   * mình vừa tắt cái gì: CÂM ⇒ sóng xám + gạch chéo. Tách thì tiếng đã DỜI xuống lane Audio và sống ở đó
   * (kéo được, tỉa được, dời đi được); một thẻ vẫn ôm nguyên hình sóng sau khi dải tiếng đã đi chỗ khác là
   * hình nói sai về CHỖ tiếng đang nằm. Nên ĐÃ TÁCH ⇒ THÔI vẽ sóng, và thẻ đeo một huy hiệu nói ra điều đó.
   */
  /* ONE SOURCE OF TRUTH (`docs/BAY-FAST-CUT.md` §C-48): `segment.tiengTachSang` is the ONLY answer,
     `tachAmThanh` the only writer, and `projectSchema` derives it ONCE when loading an old file. No selector
     re-derives it from the store — a derivation running beside the playback layer's `isMuted` flag would
     disagree with it. */
  const daTachTieng = Boolean(segment.tiengTachSang);

  const songBat =
    songTuChoi === null &&
    !isSourceBar &&
    !daTachTieng &&
    widthPx >= SONG_THE_MIN_PX &&
    Number.isFinite(widthPx);
  const songSoCot = songBat ? soCotSong(footagePx) : 0;
  const songLat = latCot(songSoCot, viewLeftPx - leftPx - giuDauPx, viewWidthPx);
  /* Bề rộng là bề rộng ĐANG VẼ của hộp sóng: `widthPx` của thẻ, hay phần footage của nó khi clip giữ khung
     (`footagePx` = `widthPx` trừ hai ô đứng hình) — không bao giờ là duration × pps. */
  const { bh: songBaoHinh, hong: songHong } = useSongEnvelope(
    songUrl,
    songPath,
    songSoCot,
    coGiu ? footagePx : widthPx,
    /* CỬA SỔ NGUỒN LÀ `startTime`/`endTime` — điểm VÀO/RA trong file, không phải `timelineStart`.
       Đây đúng là chỗ dễ gán chéo nhất của cả file này (xem docstring đầu file: kéo đổi
       `timelineStart`, tỉa đổi `startTime`). Gán nhầm thì kéo một clip sang chỗ khác trên thước
       là sóng của nó đổi hình — trong khi footage nó trỏ vào không đổi một byte. */
    segment.startTime,
    Math.max(0, doDaiDoanNguon(segment)),
    songBat && songSoCot > 0,
    songLat.k0, songLat.k1,
  );

  /**
   * ═══ HÀNG SÓNG LÀ MỘT HÀNG THẬT, KHÔNG PHẢI MỘT LỚP PHỦ ════════════════════════════════════════
   *
   * Sóng nằm ở MỘT HÀNG RIÊNG ngay dưới dải phim, không đè lên thumbnail: filmstrip LUÔN là nội dung thị
   * giác chính, và không gì được đè lên nó. Một băng sóng mờ đục vắt ngang khung hình vi phạm điều ấy mà
   * gate §2 (đếm `<button>` trong vùng dải) không bao giờ thấy, vì nó không phải control.
   *
   * Vùng dưới của thẻ chia làm HAI BĂNG XẾP DỌC, không một pixel chồng nhau. Ba con số lợp kín lòng thẻ và
   * gate ghim tổng ấy:
   *
   *     24 (hàng thông tin) + 42 (dải phim) + 20 (hàng sóng) = 86 (lòng thẻ)
   *
   * ── VÌ SAO HÀNG NÀY CÓ ĐIỀU KIỆN ─────────────────────────────────────────────────────────────
   * Nó ăn 20 px của dải phim, nên nó chỉ mọc khi thật sự có gì để nói:
   *   · `songBat`      — clip có tiếng và thẻ đủ rộng để sóng còn là thông tin (≥ 120 px);
   *   · `daTachTieng`  — tiếng đã xuống lane Audio, và chỗ này phải nói ra điều đó bằng nét đứt.
   * Clip KHÔNG có luồng tiếng (`songTuChoi === 'khong-tieng'`) thì KHÔNG có hàng, và dải phim ăn trọn 62 px:
   * một hàng rỗng bị mắt đọc là «đoạn này im lặng» chứ không phải «file này không có tiếng».
   *
   * `showLabels` là điều kiện thứ ba và KHÔNG thừa dù `songBat` đã đòi 120 px > 70 px: nhánh `daTachTieng`
   * KHÔNG có ngưỡng bề rộng nào. Thiếu vế này thì một thẻ 40 px đã tách tiếng cắt 20 px trong 86 px của mình
   * cho một nét đứt dài 24 px — dưới 70 px thẻ chỉ còn dải phim.
   */
  const hangSongBat = !isSourceBar && showLabels && (songBat || daTachTieng);
  /**
   * Chiều cao THẬT của dải phim, px. `Filmstrip` đòi một SỐ (nó ghi `height` inline để làm neo
   * cho các ô `position:absolute`), nên phép trừ này phải nằm ở chỗ gọi chứ không phó cho flex —
   * cùng lý do đã ghi ở `CARD_INNER_H_PX`.
   */
  const daiCaoPx = (showLabels ? DAI_CAO_PX : CARD_INNER_H_PX) - (hangSongBat ? SONG_HANG_H_PX : 0)
    - (mocTrenThe.length ? 8 : 0);

  /**
   * Vị trí của clip trong nhóm gộp, dạng «thứ mấy trên tổng mấy».
   *
   * Hai selector trả SỐ chứ không một selector trả object — luật của `check-selectors.mjs` (React #185).
   * Đếm theo `timelineStart` vì đó chính là thứ tự các mảnh sẽ được nối khi render. Không `filter`/`.sort()`
   * trọn mảng trong thân selector (mỗi thẻ mỗi `set()`): một bảng thuần nhớ theo tham chiếu
   * (`core/nhomGop.ts`) dựng bằng một lượt quét cho MỌI nhóm.
   */
  const gopThuMay = useStore((st) =>
    segment.mergeGroupId ? (bangNhomGop(st.segments).thu.get(segment.id) ?? 0) : 0,
  );
  const gopTongSo = useStore((st) =>
    segment.mergeGroupId ? (bangNhomGop(st.segments).tong.get(segment.mergeGroupId) ?? 0) : 0,
  );

  /** Why this clip leaves stream copy, in the operator's terms rather than the engine's. */
  // Cùng cặp số đếm-theo-giao ở trên — «carries» giờ nghĩa là «bị đè lên», khớp file ra.
  const reencodeReason =
    !laTocDoThuong(segment.tocDo)
      ? t('its speed is not 1×')
      : segment.cutMode === 'precise'
      ? t('set to frame-exact')
      : burnedOverlayCount > 0 && burnedMusicCount > 0
        ? t('it carries an overlay and music')
        : burnedOverlayCount > 0
          ? t('it carries an overlay or caption')
          : t('it carries music');

  /**
   * Everything the operator might need but the card is too small to show. Groups spell out which rows they
   * contain, because "why is this one unticked" is the first question a section header provokes.
   *
   * The re-encode flag and the measured drift are in here as well as on their badges: at the default zoom
   * most cards are under the 150 px the ENC and drift badges need, and on those cards this tooltip is the
   * only place a batch that silently left stream-copy shows up.
   */
  const tooltip = [
    `#${index + 1} ${segment.tag}`,
    segment.csvRow ? t('CSV row {row}', { row: segment.csvRow }) : null,
    // Same normalisation as the row below draws — a tooltip reading "Product: -" is the same
    // non-information, and the two must not disagree about whether the clip has one.
    displayProduct(segment) ? t('Product: {product}', { product: displayProduct(segment) }) : null,
    segment.rawFileName ? t('Output name: {name}', { name: segment.rawFileName }) : null,
    // A provisional bar has no honest timecodes to print, and printing 0:00:00 - 0:00:00 would read
    // as a measurement rather than as a pending one.
    isProvisional
      ? t('Source video on the track. Length is still being measured.')
      : t('Source {start} - {end} ({duration})', {
          start: formatTimecode(segment.startTime),
          end: formatTimecode(segment.endTime),
          duration: formatDuration(duration),
        }),
    isGroup
      ? t('Section header covering row(s) {rows} — excluded from export by default', {
          rows: segment.childRows?.join(', ') || '-',
        })
      : null,
    needsReencode
      ? t('Re-encoded, not copied ({reason}). Slower, and only this clip is affected.', {
          reason: reencodeReason,
        })
      : null,
    driftSec >= DRIFT_WARN_SEC
      ? t('A stream copy starts {drift}s before the requested in-point (the previous keyframe).', {
          drift: driftSec.toFixed(2),
        })
      : null,
    segment.isRetained ? t('Included in the export') : t('Excluded from the export'),
    /* TIẾNG CỦA CLIP, NÓI BẰNG CHỮ. Gạch chéo trên thẻ nói «clip này câm» nhưng không nói câm
       tới đâu — người dựng phải biết là câm CẢ TRONG FILE RA, không chỉ trong preview. */
    daTachTieng
      ? t('Audio detached: this clip\'s sound now lives on the audio track below, where it can be moved and trimmed on its own. The clip itself is silent.')
      : segment.isMuted && !isSourceBar
        ? t('MUTED: this clip is written with -an, so the exported file has no audio at all. Click to bring its sound back.')
        : null,
    /* TRẠNG THÁI DẢI SÓNG — bốn nguyên nhân, bốn câu, cùng nếp §I-9 với lane nhạc. Sóng vẽ xong
       thì không thêm dòng nào: lúc ấy chính cái sóng là câu trả lời. */
    songTuChoi === 'khong-tieng'
      ? t('This file has no audio track, so there is no waveform to draw.')
      : songTuChoi === 'qua-dai'
        ? t('No waveform in browser: this file is longer than 30 minutes.')
        : songTuChoi === 'qua-nang'
          ? t('No waveform: this file is over 1 GB, and reading it whole would stall the app.')
          : songBat && songHong
            ? t('Could not read the waveform of this file')
            : songBat && !songBaoHinh
              ? t('Reading the waveform...')
              : null,
  ]
    .filter(Boolean)
    .join('\n');

  const handleSaveTag = () => {
    if (tagInput.trim()) updateSegment(segment.id, { tag: tagInput.trim() });
    setIsEditingTag(false);
  };

  const openTimeEditor = () => {
    // Hundredths, so opening and closing the editor without typing cannot round the cut point.
    setInInput(formatTimecode(segment.startTime, 2));
    setOutInput(formatTimecode(segment.endTime, 2));
    setTimeError(null);
    setIsEditingTimes(true);
  };

  /**
   * The only other deliberate trim besides the handles: a handle resolves to 1/13 s per pixel at maximum
   * zoom (about 2.3 frames), so an exact in-point has to be typeable. This writes `startTime`/`endTime` and
   * is therefore an explicit trim, not a layout edit.
   */
  const commitTimes = () => {
    const nextIn = parseTimecode(inInput);
    const nextOut = parseTimecode(outInput);

    if (nextIn === null || nextOut === null) {
      setTimeError(t('Use H:MM:SS or H:MM:SS.ss'));
      return;
    }
    if (nextOut - nextIn < MIN_SEGMENT_SEC) {
      setTimeError(t('Out must be at least {min}s after in', { min: MIN_SEGMENT_SEC }));
      return;
    }
    // Reject rather than clamp: silently shortening a clip to fit the source turns a 1:05:00 out-point into
    // 1:00:00 while still showing a plausible timecode. Mốc là nguồn CỦA CLIP, không phải gương preview —
    // xem chú thích `clipSourceDuration`.
    if (clipSourceDuration > 0 && nextOut > clipSourceDuration + 0.001) {
      setTimeError(t('Past the end of the source ({end})', { end: formatTimecode(clipSourceDuration) }));
      return;
    }

    /* Nam châm BẬT (track khít): CÙNG đường commit của tay nắm ripple — mép trái đứng, MỌI clip sau dời đúng Δ bề dài qua
       `moveSegments` (dồn + LINKAGE), một bước undo. Trước đây bộ nhập số để clip đè/hở clip kế (ca biên của `WS-FAST-CUT-TIMELINE.md` §2.2).
       Dời CẢ đoàn, không riêng clip kế: `packTimeline` xếp theo `timelineStart`, nên chỉ dời clip kế Δ > bề dài của nó là
       nó vượt clip sau nữa ⇒ ĐẢO THỨ TỰ lặng lẽ (A·B·C thành A·C·B). */
    const st = useStore.getState();
    const ripple = packedSequence(st.mainTrackMagnet, st.segments);
    const sau = ripple ? st.segments.slice(index + 1).filter((s) => !s.isGroup).map((s) => s.id) : [];
    beginHistoryTransaction();
    updateSegment(segment.id, {
      startTime: nextIn,
      endTime: nextOut,
      // Keep the card under the cursor: the timeline position follows the in-point, same as a left
      // trim, so re-timing does not appear to teleport the clip.
      // Δ điểm vào là giây NGUỒN; mép vẽ dời Δ / rate giây THƯỚC (HM-KT-13). Cộng thẳng như bản
      // cũ thì clip 2× đổi điểm vào 2 s là mép PHẢI trôi 1 s dù điểm ra không đổi (`check:cut:luat` H).
      timelineStart: ripple ? safeTimelineStart : Math.max(0, safeTimelineStart + giayClipTaiGiayNguon(nextIn - segment.startTime, rateCuaClip(segment))),
    });
    const moi = useStore.getState().segments.find((s) => s.id === segment.id);
    if (sau.length > 0 && moi) moveSegments(sau, exactTimelineDuration(moi) - exactTimelineDuration(segment));
    endHistoryTransaction();
    setIsEditingTimes(false);
  };

  /**
   * KEEP / SKIP, with one guard.
   *
   * Ticking a section header is the single most expensive mis-click on this card: it writes the footage of
   * every row inside it a second time, under another filename, and the exporter has no `isGroup` filter to
   * catch it. The toolbar's SELECT_ALL refuses the same operation outright; here a confirm step guards that
   * one direction — unticking is always free.
   */
  const handleRetainClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isGroup && !segment.isRetained) {
      setConfirmGroupKeep(true);
      return;
    }
    toggleSegmentRetain(segment.id);
  };

  /**
   * Chuột phải mở menu của clip.
   *
   * `preventDefault` là BẮT BUỘC: không chặn thì menu mặc định của webview bật ra chồng lên menu của app.
   *
   * KHÔNG đọc `toolMode`: lưỡi dao chỉ đổi hành vi của NÚT TRÁI. Cầm dao mà vẫn đổi được màu là đúng thói
   * quen NLE, và nó cũng tránh cái bẫy «đang cầm dao thì mất một nửa số chức năng».
   */
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    /* Chuột phải lên clip CHƯA chọn thì chọn nó trước — nếu không, «đổi màu» sẽ nói về một clip
       khác cái đang bị trỏ. Clip đã nằm trong vùng chọn nhiều thì KHÔNG đụng vào vùng chọn, vì cả
       vùng chính là thứ sắp được đổi màu (xem `setSegmentColor` trong store). */
    if (!isSelected) setSelectedSegmentId(segment.id);
    setMenuAt({ x: e.clientX, y: e.clientY });
  };

  /**
   * NÚT `•••` MỞ ĐÚNG CÁI MENU CHUỘT PHẢI.
   *
   * MỘT danh sách hành động, hai cửa. Không dựng menu thứ hai và không chép mục nào: cả hai cửa ghi vào cùng
   * `menuAt`, nên thêm một mục là thêm cho cả hai. Hai bản chép của cùng một danh sách là hai bản sẽ lệch
   * nhau.
   *
   * TOẠ ĐỘ LÀ `getBoundingClientRect()` CỦA CHÍNH NÚT — cùng hệ với `clientX/clientY` mà `handleContextMenu`
   * đưa vào, tức cùng hệ mà `ContextMenu` chia cho `--ui-zoom`. Trộn một hệ khác vào đây là menu mọc lệch
   * đúng bằng quãng zoom (người dùng bấm trượt vào khoảng trống cạnh ô màu).
   *
   * Mở ở mép DƯỚI nút, không phải ở tâm con trỏ: menu của một nút thì treo dưới nút ấy, và `ContextMenu` tự
   * lật vào trong khi hết chỗ.
   */
  const moMenuTuNut = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    if (!isSelected) setSelectedSegmentId(segment.id);
    setMenuAt({ x: r.left, y: r.bottom });
  };

  /**
   * ═══ BẤM VÀO THẺ = CHỌN THẺ, VÀ ĐẦU ĐỌC TỚI ĐÚNG CHỖ BẤM (KHÔNG VỀ MÉP CLIP). ══════════════
   *
   * Cửa người dựng dùng để đặt đầu đọc là BẤM LÊN CHÍNH CLIP, không phải hàng thước 32 px; thanh nguồn phủ
   * kín làn hình, và thân clip `stopPropagation` cả `mousedown` (xem `onMouseDown` ở JSX dưới) nên cú scrub
   * của pane không tới. Hai cách sai, cả hai đều thành «PLAY nhảy về giây đầu tiên»:
   *   · đầu đọc về MÉP clip (`setCurrentTime(safeTimelineStart)`) — thanh nguồn / clip đầu có
   *     `timelineStart = 0`;
   *   · đầu đọc không đi đâu — nó nằm lại ở 0 và PLAY phát từ 0.
   * Nên đầu đọc tới ĐÚNG GIÂY DƯỚI CON TRỎ: bấm giây 10 thì đầu đọc ở giây 10.
   *
   * NAM CHÂM: đầu đọc vẫn là mốc hít (`collectSnapEdges`), và nó đậu GIỮA clip nơi con trỏ vừa chỉ — đúng
   * nếp mọi NLE, và cũng là nếp của hàng thước.
   *
   * Cú bấm có phím bổ trợ (⌘/Shift, chọn nhiều) và cú click ĐUÔI của một lần kéo đều thoát ở trên ⇒ chúng
   * không dời đầu đọc. Lane phụ đề, khối overlay và dải nhạc giữ luật riêng của chúng. Các cửa khác vẫn còn:
   * hàng thước / nền pane (`handleTimelineMouseDown` → `data-cut-ruler`), Alt-bấm khi đang cầm dao, phím mũi
   * tên.
   */
  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    // Cầm lưỡi dao thì cú click đuôi của nhát cắt phải CÂM — không thì nó xoá vùng chọn sau mỗi nhát.
    if (toolMode === 'blade') return;
    // Cú click đuôi của một ⌘/Shift-click: để nó chạy là xoá đúng vùng chọn vừa dựng (xem
    // `modifierPressRef`).
    if (modifierPressRef.current) {
      modifierPressRef.current = false;
      return;
    }
    // A drag ends in a click too, and it must not collapse the multi-selection it just moved.
    if (dragMovedRef.current) return;
    setSelectedSegmentId(segment.id);
    /*
     * ĐẦU ĐỌC TỚI ĐÚNG GIÂY DƯỚI CON TRỎ — xem khối chú thích trên.
     *
     * `secDuoiChuot` là CÙNG phép đổi toạ độ mà lưỡi dao dùng (đã chia `uiZoomOf`), nên chỗ bấm,
     * chỗ cắt và chỗ đầu đọc đậu là MỘT con số; chép lại ba dòng ấy ở đây là dựng chỗ thứ hai để
     * trôi khỏi nhau. KẸP TRONG THÂN CLIP vì thẻ hẹp hơn `MIN_CARD_PX` được vẽ RỘNG RA
     * (`widthPx`): không kẹp thì bấm vào phần vẽ thừa của một clip 0,2 s là đầu đọc rơi ra sau
     * đuôi nó. `setCurrentTime` của store còn kẹp trần một lần nữa theo đuôi nội dung.
     *
     * `getState()` chứ không phải một selector: thẻ này đã tính từng lượt render (xem khối
     * `React.memo` đầu file) và một cú bấm không cần đăng ký theo dõi gì thêm.
     */
    useStore
      .getState()
      .setCurrentTime(
        Math.min(Math.max(secDuoiChuot(e), safeTimelineStart), safeTimelineStart + drawnDuration),
      );
  };

  /** Swallows a press so it cannot reach the card's drag handler. See DRAG_THRESHOLD_PX. */
  const stopPress = (e: React.SyntheticEvent) => e.stopPropagation();

  /**
   * What the handle will do, in the operator's terms, for the track they are actually on. MAGNET changes the
   * answer, so the tooltip does too — and it says that a clip can be made LONGER than its logged row (the
   * first question anyone asks at this step): the CSV is where this cut list starts, not a boundary it has to
   * stay inside.
   */
  const trimHint = (which: 'in-point' | 'out-point') =>
    [
      which === 'in-point'
        ? t("Drag to move this clip's in-point in the source.")
        : t("Drag to move this clip's out-point in the source."),
      t('It can go anywhere in the master, including outside the span the CSV row described.'),
      mainTrackMagnet
        ? t('MAGNET is on, so this clip keeps its place and every clip after it slides to stay butted up.')
        : t('MAGNET is off, so only this clip changes; the others stay where they are.'),
      t('Escape cancels.'),
    ].join(' ');

  // ───────────────────────────────────────────────────────────────────────────
  // Drag along the timeline. Layout only — the source in/out points are never touched.
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Ends the gesture exactly once, whichever way it ended.
   *
   * `commit` false is Escape, a `pointercancel` from the OS, or the card being unmounted mid-drag:
   * the store drops the proposal, the transform goes back to zero and the clip is where it was. The
   * whole edit — the reorder, or the one absolute `moveSegment` — happens here and only here, which
   * is what makes a three-second drag across thirty clips a single undo entry.
   */
  const finishDrag = useCallback(
    (commit: boolean) => {
      const gesture = gestureRef.current;
      gestureRef.current = null;
      if (gesture && gesture.frame !== 0) cancelAnimationFrame(gesture.frame);
      // A press that never passed the threshold never opened a drag: there is nothing to end, and
      // calling `endSegmentDrag` here would be paired with no `beginSegmentDrag`.
      if (!gesture || !gesture.opened) return;

      // The last pointer event of a gesture usually lands in the same frame as the release, so its
      // proposal is still sitting unpublished in the ref. Publishing it here is what stops a drop
      // from silently losing the final few pixels of pointer travel.
      if (commit && gesture.reorderMode) {
        updateSegmentDrag(
          (gesture.proposedStart - gesture.initialStart) * safePps,
          gesture.targetIndex,
        );
      }

      if (commit && !gesture.reorderMode) {
        // Free layout. `moveSegment` takes the position the clip should END UP at, not a delta, so a
        // dropped pointer event cannot make the offsets accumulate — see the store's own note on it.
        // KHỐI nhiều thẻ (vùng chọn nhiều / nhóm gộp) đi cùng một quãng qua `moveSegments`: quãng
        // tính từ vị trí CẦM, nên vẫn là tuyệt đối theo nghĩa trên — thả hai lần không cộng dồn.
        if (gesture.memberIds.length > 1) {
          moveSegments(gesture.memberIds, gesture.proposedStart - gesture.initialStart);
        } else {
          moveSegment(segment.id, gesture.proposedStart);
        }
      }
      // In reorder mode this is the splice. In free mode the target index never moved, so it only
      // tears the gesture down. Either way the store clears `snapGuideSec` itself.
      endSegmentDrag(commit);
    },
    [endSegmentDrag, moveSegment, moveSegments, segment.id, updateSegmentDrag, safePps],
  );

  /**
   * Give the pointer back, if we still hold it. Escape has to do this by hand; a drop does not,
   * because releasing the button releases the capture implicitly.
   */
  const releaseCapture = useCallback((pointerId: number | undefined) => {
    const el = cardRef.current;
    if (el && pointerId !== undefined && el.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  }, []);

  /**
   * Giây trên timeline ngay dưới con trỏ — THÔ, chưa qua nam châm.
   *
   * Một hàm chứ hai lần chép ba dòng: lúc RÊ (vẽ đường xem trước) và lúc BẤM (cắt thật) phải đọc
   * ra cùng một con số, không thì vạch nói một chỗ mà nhát cắt rơi chỗ khác.
   *
   * ĐỔI TOẠ ĐỘ: `getBoundingClientRect` trả pixel ĐÃ nhân zoom giao diện, `safePps` là pixel
   * LAYOUT — chia cho `uiZoomOf` trước. Bỏ phép chia này thì ở 120% mọi nhát cắt lệch 20% quãng
   * đường tính từ mép trái clip.
   */
  /* Nhận `MouseEvent` chứ không riêng `PointerEvent` (`PointerEvent` là con của nó): cú bấm chọn
     ở `handleCardClick` cần đúng con số này, và nó tới bằng một `click` chứ không phải `pointer*`. */
  const secDuoiChuot = (e: React.MouseEvent<HTMLDivElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    return safeTimelineStart + (e.clientX - rect.left) / uiZoomOf(e.currentTarget) / safePps;
  };

  /**
   * RÊ DAO TRÊN CLIP: vẽ chỗ SẼ cắt, và nói ra khi nó đã hít vào một mốc.
   *
   * Nam châm của nhát cắt không vẽ gì thì «hít rồi» và «trượt rồi» trông y hệt nhau, và người dựng kết luận
   * là không có nam châm. Hai giá trị vì hai câu khác nhau: `bladeCutSec` = «lưỡi dao đang ở đây» (luôn có
   * khi rê trên clip), `snapGuideSec` = «đã hít vào một mốc» (chỉ khi trúng). Cả hai setter đều bỏ qua giá
   * trị không đổi, nên rê ngang một pixel không sinh lượt vẽ nào.
   *
   * Giữ Alt thì KHÔNG vẽ: lúc ấy nút trái kéo REC chứ không cắt, mà một vạch «sẽ cắt ở đây» trong lúc cú bấm
   * không cắt là màn hình nói dối.
   */
  const veXemTruocNhatCat = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.altKey) {
      setBladeCut(null);
      setSnapGuide(null);
      return;
    }
    const { sec, guideSec, hopLe } = bladeCutSnap(secDuoiChuot(e), segment, safePps);
    /* KHÔNG HỨA CHỖ KHÔNG CẮT ĐƯỢC. `hopLe` sai nghĩa là `splitSegmentAt` sẽ từ chối im lặng vì mảnh sinh ra
       ngắn hơn `MIN_SEGMENT_SEC` — xem `bladeCutRange`. Vẽ vạch ở đó là hứa một nhát cắt không bao giờ tới, mà
       ở zoom sâu dải ấy rộng hàng trăm px mỗi mép, nên không phải ca hiếm. `null` là đúng cùng một câu mà rê
       ra ngoài clip nói: «ở đây không có nhát cắt nào». */
    setBladeCut(hopLe ? sec : null);
    setSnapGuide(hopLe ? guideSec : null);
  };

  /**
   * HAI TAY TRIM PHẢI TRÔNG ĐÚNG NHƯ CHÚNG CƯ XỬ khi đang cầm dao.
   *
   * Trong chế độ dao tay trim nhường cú `pointerdown` cho lưỡi dao (xem `handleTrimPointerDown`), nên hai
   * cột 10 px ấy KHÔNG trim. Để nguyên `cursor-ew-resize` và vệt `hover:bg-sunken` thì mép clip vẫn hiện ra
   * như một tay kéo — con trỏ nói một đằng app làm một nẻo.
   *
   * `cursor-[inherit]` chứ không phải một hình khác: thừa kế thì chính ảnh lưỡi dao của `.cut-scroll` chảy
   * xuống, nên mép clip trở lại là một phần của clip, đúng như nó cư xử.
   */
  const tayTrimTrongVaiDao = toolMode === 'blade' ? 'cursor-[inherit]' : 'cursor-ew-resize';
  const tayTrimNenSang = toolMode === 'blade' ? '' : 'hover:bg-sunken';

  /** Rê ra khỏi clip thì cả hai vạch phải tắt — chúng nói về một nhát cắt không còn ngắm ai. */
  const handlePointerLeave = () => {
    if (toolMode !== 'blade') return;
    setBladeCut(null);
    setSnapGuide(null);
  };

  /**
   * Two behaviours, because a main track and a free track are different things:
   *
   *   • **Magnet on (the default, and how CapCut's main track works).** The clips are a sequence with no
   *     gaps, so dragging changes a clip's PLACE IN THE ORDER. Cross the midpoint of a neighbour and the gap
   *     opens on the other side of it. There is nowhere to drop a clip that is not a slot, so a clip can
   *     never be left overlapping another or stranded in a gap.
   *   • **Magnet off.** A free drag, with snapping to the playhead and to other clips' edges, for laying
   *     clips out by hand.
   *
   * On a packed track a drag must never move by absolute position: the packer would yank the clip back to a
   * slot that is not the one under the cursor.
   */
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isEditingTag || isEditingTimes) return;
    // Primary button only: a right-click has to stay free for a context menu, and a second finger
    // must not hijack a gesture already in flight.
    if (e.button !== 0 || gestureRef.current || trimRef.current) return;
    e.stopPropagation();
    // No blanket preventDefault: it would also cancel focus, so none of the card's own buttons
    // could be focused with the mouse. Text selection is already suppressed by `select-none`.

    // ĐẶT TRƯỚC MỌI RETURN: nếu lượt trước là một cú kéo thật thì `dragMovedRef` còn true, và một nhánh return
    // sớm (⌘) sẽ để cú click đuôi bị nuốt oan — ⌘-click «lúc được lúc không».
    dragMovedRef.current = false;

    // ⌘ (mac) / Ctrl (Windows) cộng dồn; Shift chọn cả dải. Cả hai KHÔNG mở gesture kéo, và cả
    // hai đều đặt cờ nuốt cú click đuôi. Gán VÔ ĐIỀU KIỆN (không phải `if (...) = true`) để
    // nhánh thường tự dọn cờ — nếu không, một cú bấm không sinh `click` sẽ để cờ kẹt lại và
    // nuốt oan cú click kế tiếp. Source bar đứng ngoài: nó không bao giờ được gộp.
    const congDon = (e.metaKey || (e.ctrlKey && !IS_MAC)) && !segment.isSource;
    const chonDai = e.shiftKey && !segment.isSource;
    modifierPressRef.current = congDon || chonDai;
    if (chonDai) {
      selectSegmentRangeTo(segment.id);
      return;
    }
    if (congDon) {
      toggleSegmentInSelection(segment.id);
      return;
    }

    /*
     * LƯỠI DAO: bấm là CẮT, không mở cử chỉ kéo nào.
     *
     * ĐỨNG SAU HAI NHÁNH ⌘/Shift Ở TRÊN, CÓ CHỦ Ý. Phím bổ trợ là đường thoát khỏi công cụ đang cầm, đúng như
     * Premiere: người dựng đang chặt clip mà muốn nhặt thêm hai mảnh vào vùng chọn để MERGE thì không phải gõ
     * A rồi gõ lại B. Đặt nhánh này lên trước là ⌘-click trong chế độ dao sẽ CẮT.
     *
     * `return` ngay sau khi cắt là cái làm cho «kéo thì không dời clip» thành sự thật — không `gestureRef` nào
     * được mở, nên `handlePointerMove` phía dưới không có gì để làm. Cũng KHÔNG `preventDefault`: chặn trọn
     * gói ở pointerdown huỷ luôn focus và không nút nào trong card focus được bằng chuột nữa.
     *
     * ĐỔI TOẠ ĐỘ: `getBoundingClientRect` trả pixel ĐÃ nhân zoom giao diện, còn `safePps` là pixel LAYOUT —
     * chia cho `uiZoomOf` trước khi chia cho pps (cùng phép với `handlePointerMove` và `updateTimeFromPointer`
     * của Timeline). Bỏ phép chia này thì ở 120% mọi nhát cắt lệch 20% quãng đường tính từ mép trái clip.
     *
     * SNAP: `collectSnapEdges` TRẢ MẢNG RỖNG khi công tắc SNAP tắt, nên một dòng dưới đây phục vụ cả hai
     * trạng thái mà không cần `if`. Bật SNAP thì nhát cắt hít vào playhead hoặc mép clip khác trong 8px.
     */
    if (toolMode === 'blade') {
      /* ALT = CỬA THOÁT SANG KÉO REC ngay trên thân clip khi đang cầm dao. Không cắt, không mở cử chỉ kéo — chỉ
         đứng ra một bên và để cú `mousedown` đi tiếp lên pane, nơi `handleTimelineMouseDown` scrub.
         `onMouseDown` của thẻ (dưới kia) là chỗ thực sự nhường đường; ở đây chỉ cần KHÔNG cắt. Cùng tiền lệ với
         ⌘/Shift ngay trên: phím bổ trợ là đường thoát khỏi công cụ đang cầm, không phải bỏ công cụ xuống. */
      if (e.altKey) {
        setBladeCut(null);
        return;
      }
      /* MỘT phép tính duy nhất cho cả lúc rê lẫn lúc bấm — xem `bladeCutSnap`: hai chỗ tính riêng là hai bộ nam
         châm trôi khỏi nhau. */
      const { sec, hopLe } = bladeCutSnap(secDuoiChuot(e), segment, safePps);
      // Cắt xong thì lưỡi dao đang đứng trên MỘT CLIP KHÁC (mảnh vừa sinh ra): vạch xem trước cũ
      // nói về clip đã không còn nữa. Cú `pointermove` kế tiếp sẽ vẽ lại đúng chỗ. Vạch VÀNG dọn
      // cùng lúc và cùng lý do — nó trỏ vào một mốc của một clip vừa thôi tồn tại.
      setBladeCut(null);
      setSnapGuide(null);
      /* Chỗ store sẽ từ chối thì ở đây cũng không gọi — và quan trọng hơn, lúc rê đã KHÔNG hứa gì
         (xem `veXemTruocNhatCat`), nên cú bấm không làm gì là đúng cái màn hình vừa nói. Gọi vào
         cũng chỉ ra một `return` im lặng; viết thẳng ra để ý định đọc được và gate canh được. */
      if (!hopLe) return;
      splitSegmentAt(segment.id, sec);
      return;
    }

    /* Bấm vào một thẻ ĐÃ nằm trong vùng chọn nhiều thì GIỮ vùng chọn — để cú kéo sắp mở kéo cả
       nhóm (xem `moving` bên dưới). Thẻ ngoài vùng chọn mới thu vùng chọn về một mình nó. Cú click
       đuôi không kéo (`handleCardClick`) vẫn thu về một — đúng nết Finder/CapCut: bấm suông vào
       một mục đang chọn-nhiều là chọn riêng mục ấy. */
    {
      const dangChon = useStore.getState().selectedSegmentIds;
      if (!(dangChon.length > 1 && dangChon.includes(segment.id))) setSelectedSegmentId(segment.id);
    }

    // Read live, once, at grab time. Subscribing to these would re-render every card on every
    // playhead tick; capturing them here is fine because a drag is a single gesture.
    const { segments, mainTrackMagnet, selectedSegmentIds } = useStore.getState();
    /* KÉO NHÓM CHỌN NHIỀU (như `primaryMovingObjects` / `secondaryMovingObjects` của openvideo-timeline
       `DragStateManager`, và CapCut): cầm một thẻ ĐANG NẰM TRONG vùng chọn ⌘/Shift/khung thì cả vùng chọn đi
       theo — cộng trọn nhóm gộp của từng thành viên, vì nhóm gộp là một khối không kéo nửa. Cầm thẻ NGOÀI
       vùng chọn thì khối ở trên đã thu vùng chọn về một mình nó, nên nhánh này rơi về nhóm gộp hoặc một mình.
       Thanh nguồn không bao giờ vào khối nhiều thẻ: nó không được chọn-nhiều. */
    const trongVungChon =
      selectedSegmentIds.length > 1 && selectedSegmentIds.includes(segment.id) && !segment.isSource;
    const nhomCuaKhoi = new Set(
      (trongVungChon
        ? segments.filter((s) => selectedSegmentIds.includes(s.id) && !s.isSource)
        : [segment]
      ).flatMap((s) => (s.mergeGroupId !== undefined ? [s.mergeGroupId] : [])),
    );
    const laThanhVien = (item: VideoSegment): boolean =>
      !item.isGroup &&
      (item.id === segment.id ||
        (trongVungChon && !item.isSource && selectedSegmentIds.includes(item.id)) ||
        (item.mergeGroupId !== undefined && nhomCuaKhoi.has(item.mergeGroupId)));
    const moving = segments
      .filter(laThanhVien)
      .slice()
      .sort((a, b) => a.timelineStart - b.timelineStart);
    const memberIds = moving.map((item) => item.id);
    const memberSet = new Set(memberIds);
    const blockStart = Math.min(...moving.map((item) => item.timelineStart));
    const blockEnd = Math.max(...moving.map((item) => item.timelineStart + displayDuration(item)));
    const blockDuration = Math.max(MIN_SEGMENT_SEC, blockEnd - blockStart);
    const anchorOffset = safeTimelineStart - blockStart;

    // «Đơn độc» đo bằng SỐ segment dồn được, KHÔNG bằng cờ isSource: với nhiều nguồn, thanh nguồn phụ đứng
    // cạnh thanh/clip khác và phải reorder + dồn khít như clip.
    const reorderMode = packedSequence(mainTrackMagnet, segments);

    // Captured once, at grab time. Recomputing them mid-drag would include this clip's own moving
    // edges and make it stick to itself. A packed main track has no free positions to snap to in the
    // first place, so reorder mode takes none.
    const ownEdges = new Set(
      moving.flatMap((item) => [item.timelineStart, item.timelineStart + displayDuration(item)]),
    );
    const snapEdges = reorderMode
      ? []
      : collectSnapEdges(segment.id, safePps).filter((edge) => !ownEdges.has(edge));

    /* KHE TRỐNG QUANH CLIP — kẹp chồng lấn khi MAGNET TẮT. Track dồn khít tự chống đè bằng reorder; track TỰ DO
       thì không gì chặn hai clip đè nhau — mà một track video hai clip cùng chỗ là thứ không render nổi thành
       một câu chuyện. Kẹp trong khe giữa hai HÀNG XÓM tại thời điểm nhấc: kéo tới đâu dừng ở mép tới đó, giống
       trim chạm trần. (Snap vẫn hoạt động BÊN TRONG khe.) */
    let freeMin = 0;
    let freeMax = Number.POSITIVE_INFINITY;
    // Không miễn cho isSource (M1): thanh nguồn phụ cũng không được kéo đè lên hàng xóm — và
    // thanh nguồn chính đơn độc thì vòng dưới không tìm ra hàng xóm nào, khe vẫn là [0, ∞).
    if (!reorderMode) {
      const myStart = blockStart;
      const myEnd = blockEnd;
      /*
       * NHÓM GỘP LẠ CHẮN NHƯ MỘT THÂN, từ mép trái mảnh đầu tới mép phải mảnh cuối. Chắn theo TỪNG mảnh là không
       * đủ: khe rỗng giữa hai mảnh vẫn vừa một clip lạ, và thả xuống đó là một clip chen vào giữa nhóm gộp. Mảnh
       * CÙNG NHÓM với clip đang kéo nằm trong `memberSet` (kéo trọn nhóm) nên không chắn.
       */
      const than: { start: number; end: number }[] = [];
      const cum = new Map<string, { start: number; end: number }>();
      for (const other of segments) {
        // Thanh nguồn (kể cả nguồn phụ) LÀ hàng xóm chắn khe — không thì clip kéo được đè thẳng vào lòng thanh
        // nguồn phụ bên cạnh.
        if (memberSet.has(other.id) || other.isGroup) continue;
        const oStart = other.timelineStart;
        const oEnd = oStart + displayDuration(other);
        const g = other.mergeGroupId;
        if (g) {
          const co = cum.get(g);
          cum.set(
            g,
            co
              ? { start: Math.min(co.start, oStart), end: Math.max(co.end, oEnd) }
              : { start: oStart, end: oEnd },
          );
        } else {
          than.push({ start: oStart, end: oEnd });
        }
      }
      for (const b of [...than, ...cum.values()]) {
        if (b.end <= myStart + 0.001 && b.end > freeMin) freeMin = b.end;
        if (b.start >= myEnd - 0.001 && b.start < freeMax) freeMax = b.start;
      }
    }

    // Drawn midpoints, so the index the operator sees the clip cross is the index it lands on.
    // Section headers are stepped over: they are pinned in time and `reorderedSegments` never
    // renumbers them, so their centres do not ascend with the rest and would break the count.
    const otherCentres: number[] = [];
    const otherIndices: number[] = [];
    const otherGroups: (string | undefined)[] = [];
    segments
      .filter((s) => !memberSet.has(s.id))
      .forEach((s, reducedIndex) => {
        if (s.isGroup) return;
        otherCentres.push(s.timelineStart + displayDuration(s) / 2);
        otherIndices.push(reducedIndex);
        // Thanh nguồn không bao giờ mang mergeGroupId (store chặn gộp isSource) — đọc thẳng.
        otherGroups.push(s.mergeGroupId);
      });

    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      initialStart: safeTimelineStart,
      memberIds,
      blockStart,
      blockDuration,
      anchorOffset,
      otherCentres,
      otherIndices,
      otherGroups,
      myGroup: segment.mergeGroupId,
      snapEdges,
      reorderMode,
      freeMin,
      freeMax,
      opened: false,
      proposedStart: safeTimelineStart,
      targetIndex: segments
        .slice(0, segments.findIndex((item) => memberSet.has(item.id)))
        .filter((item) => !memberSet.has(item.id)).length,
      guideSec: null,
      frame: 0,
    };

    /**
     * Capture up front rather than listening on `window`: a captured pointer keeps delivering move/up/cancel
     * to THIS element even when it leaves the window, crosses another app, or is taken away by the OS, whereas
     * window listeners stop arriving in those cases and the clip stays welded to the cursor.
     */
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    /* Cầm dao thì cú rê KHÔNG BAO GIỜ là một cú kéo clip (`handlePointerDown` cắt rồi `return`,
       không mở `gestureRef` nào), nên nhánh này ăn trọn và thoát — không có gì để tranh với
       phần kéo bên dưới. Đứng TRƯỚC chốt `gestureRef` vì đúng điều nó cần là chạy khi KHÔNG có
       cử chỉ nào: rê tay không, chưa bấm gì. */
    if (toolMode === 'blade') {
      veXemTruocNhatCat(e);
      return;
    }
    const gesture = gestureRef.current;
    if (!gesture || e.pointerId !== gesture.pointerId) return;

    // Chia cho zoom: startX/clientX là toạ độ đã nhân ⌘-zoom, còn mọi phép đổi px→giây phía dưới
    // dùng pixelsPerSecond layout — không chia là kéo clip ở 120% trượt xa con trỏ 20%.
    const deltaPx = (e.clientX - gesture.startX) / uiZoomOf(e.currentTarget);
    if (!gesture.opened) {
      if (Math.abs(deltaPx) < DRAG_THRESHOLD_PX) return;
      gesture.opened = true;
      dragMovedRef.current = true;
      beginSegmentDrag(segment.id, gesture.memberIds);
    }

    /**
     * Snapping, on the same terms as every other lane. See `./snapping`.
     *
     * The threshold is derived from the live scale on every move, so the pull is 8 px on screen at any zoom.
     * A fixed time threshold is wrong at both ends: 0.3 s is 0.20 px at the default zoom (below the 4 px this
     * gesture must clear before it even opens, so nothing would ever snap) and 43 px at frame zoom.
     */
    const snapThresholdSec = SNAP_THRESHOLD_PX / safePps;
    const snapped = snapItem(
      gesture.blockStart + deltaPx / safePps,
      gesture.blockDuration,
      gesture.snapEdges,
      snapThresholdSec,
    );
    // Kẹp vào khe trống trước rồi mới kẹp 0 — thứ tự ngược lại cho phép lách qua biên trái.
    const clampedHi = Math.min(snapped.start, gesture.freeMax - gesture.blockDuration);
    const proposedBlockStart = Math.max(0, gesture.freeMin, clampedHi);
    const proposedStart = proposedBlockStart + gesture.anchorOffset;
    // The guide is drawn only if the clamp above left the clip where it snapped. Drawing it anyway marks an
    // alignment that did not happen, which is worse than no line — the other lanes guard this the same way.
    const snappedAt = guideIfLanded(proposedBlockStart, snapped.start, snapped.guideSec);

    if (gesture.reorderMode) {
      // Where the clip's centre now sits decides its index: past a neighbour's centre means it
      // belongs on the other side of it. The neighbours are still where they were at grab time —
      // only their transforms have moved — so this counts against fixed ground.
      const centre = proposedBlockStart + gesture.blockDuration / 2;
      let passed = 0;
      for (const otherCentre of gesture.otherCentres) {
        if (centre <= otherCentre) break;
        passed += 1;
      }
      /*
       * NHÓM GỘP LÀ MỘT KHỐI: thành viên không bao giờ đi lẻ (cầm một mảnh là kéo trọn nhóm — `laThanhVien`
       * ở trên), còn clip LẠ nhảy qua trọn cụm của người khác. Chỉ sửa `passed`, nên phép quy đổi sang chỉ số
       * mảng bên dưới không cần biết gì về nhóm gộp.
       */
      passed = hopMergeGroup(passed, gesture.otherGroups, gesture.otherCentres, centre, gesture.myGroup);
      // `passed` counts positions among the other PACKABLE clips; the store splices into an array
      // that still holds the pinned section headers, so it is mapped back to a real index here.
      const last = gesture.otherIndices.length - 1;
      gesture.targetIndex =
        last < 0
          ? index
          : passed > last
            ? gesture.otherIndices[last] + 1
            : gesture.otherIndices[passed];
    }

    gesture.proposedStart = proposedStart;
    gesture.guideSec = snappedAt;

    /**
     * Publish once per frame, not once per pointer event.
     *
     * Everything above is arithmetic on a ref and costs nothing. The two store writes below are what
     * every other subscriber pays for, and a pointer that delivers two or eight events inside one
     * frame cannot show more than the last of them. Coalescing here caps the cost of a drag at the
     * refresh rate no matter how fast the mouse reports.
     */
    if (gesture.frame === 0) {
      gesture.frame = requestAnimationFrame(() => {
        gesture.frame = 0;
        // The card is translated by the SNAPPED distance, not by raw pointer travel, so a snapped
        // clip visibly sticks to the guide line instead of hovering a few pixels off it.
        updateSegmentDrag((gesture.proposedStart - gesture.initialStart) * safePps, gesture.targetIndex);
        setSnapGuide(gesture.guideSec);
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    finishDrag(true);
  };

  /**
   * `pointercancel` is the OS taking the pointer away (a gesture recogniser, a lost tablet pen).
   * `lostpointercapture` is the belt-and-braces case — it also fires after a normal drop, where
   * `finishDrag` has already cleared the gesture and this is a no-op.
   */
  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    finishDrag(false);
  };

  /** Escape aborts the drag and puts the clip back where it was picked up. */
  useEffect(() => {
    if (!isDragging) return;

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      // Capture phase and stopped here: while a clip is in the air, Escape belongs to the drag and
      // must not also close a dialog or clear the selection behind it.
      ev.preventDefault();
      ev.stopPropagation();
      releaseCapture(gestureRef.current?.pointerId);
      finishDrag(false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isDragging, finishDrag, releaseCapture]);

  /**
   * The lane is virtualised, so a card can in principle be unmounted mid-gesture. Leaving `dragState` set
   * would freeze every other card in its shifted position with nothing left alive to end the drag; leaving a
   * scheduled frame alive would paint a card that no longer exists, and leaving a ripple transform on the
   * followers would strand every following clip one clip-width out.
   */
  useEffect(
    () => () => {
      if (gestureRef.current?.frame) cancelAnimationFrame(gestureRef.current.frame);
      if (gestureRef.current?.opened) endSegmentDrag(false);
      if (trimRef.current) {
        // `endSegmentDrag` clears the guide itself; a trim has no store gesture to clear it, so an
        // unmount mid-trim would strand the line across every lane. Nothing is committed: a trim
        // writes only on release, and a card that has been culled from the lane is not holding a
        // pointer any more. The followers are still mounted, so their transforms have to go back.
        if (trimRef.current.frame) cancelAnimationFrame(trimRef.current.frame);
        for (const node of trimRef.current.followers) node.style.transform = '';
        setSnapGuide(null);
      }
      gestureRef.current = null;
      trimRef.current = null;
    },
    [endSegmentDrag, setSnapGuide],
  );

  // ───────────────────────────────────────────────────────────────────────────
  // Trim. THE ONLY GESTURE IN THIS FILE THAT WRITES startTime / endTime.
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Paints the trim, directly, once per frame. No React, no store, no layout read.
   *
   * Three things move together and all three are written here: the card's own geometry, the clips
   * the ripple pushes along, and the readout the operator is reading the new cut point off. The
   * snap guide is the one exception — it lives in the store because it is drawn across every lane —
   * and `setSnapGuide` already refuses an unchanged value, so it costs nothing while nothing snaps.
   */
  const paintTrim = useCallback((trim: TrimGesture) => {
    const card = cardRef.current;
    // Độ dài TRÊN THƯỚC — cùng phép `segmentDuration` (đoạn nguồn / rate, sàn vẽ) mà thẻ vẽ lúc nghỉ.
    const durationSec = Math.max(MIN_SEGMENT_SEC, giayClipTaiGiayNguon(trim.nextEnd - trim.nextStart, trim.rate) + trim.giu);
    const doDaiThuocBanDau = giayClipTaiGiayNguon(trim.initialEnd - trim.initialStart, trim.rate) + trim.giu;
    const theTraiPx = trim.nextTimelineStart * trim.pps;
    const theRongPx = Math.max(MIN_CARD_PX, durationSec * trim.pps);

    if (card) {
      card.style.left = `${theTraiPx}px`;
      card.style.width = `${theRongPx}px`;
    }

    if (trim.ripple) {
      // Every clip after this one slides by the change in THIS clip's length, which is exactly what
      // `packTimeline` will do for real on release — so the track does not jump when the gesture
      // commits, it simply stops moving.
      const shiftPx = (durationSec - doDaiThuocBanDau) * trim.pps;
      for (const node of trim.followers) {
        node.style.transform = shiftPx === 0 ? '' : `translateX(${shiftPx}px)`;
      }
    }

    const readout = readoutRef.current;
    if (readout) {
      const deltaSec = durationSec - doDaiThuocBanDau;
      const delta = `${deltaSec >= 0 ? '+' : '-'}${Math.abs(deltaSec).toFixed(2)}s`;
      const chu = t('in {inTc}   out {outTc}   {duration}   {delta}', {
        inTc: formatTimecode(trim.nextStart, 2),
        outTc: formatTimecode(trim.nextEnd, 2),
        duration: formatDuration(durationSec),
        delta,
      });
      readout.textContent = chu;

      /*
       * KẸP BẢNG LẠI TRONG KHUNG NHÌN — ngay sau khi chữ đã lên, vì bề ngang bảng là hàm của chữ.
       *
       * Bảng neo `right-0`/`left-0` vào THẺ, mà thẻ vừa được vẽ lại ngay trên: thẻ hẹp đeo bảng rộng thì bảng
       * thò ra ngoài khung nhìn (chui dưới cột nhãn lane, hay ra ngoài cửa sổ). Số học ở `kepBangSoTrim`.
       *
       * Đây là ĐƯỜNG VẼ 60 FPS nên không có phép đo nào ở đây ngoài một `offsetWidth` khi CHUỖI ĐỔI ĐỘ DÀI — xem
       * `TrimGesture.bangRong`. Mọi số còn lại đã có sẵn: hai mép khung nhìn đo lúc nhấc, còn mép thẻ chính là
       * hai con số vừa ghi lên `card.style` ở đầu hàm. Không một `getBoundingClientRect()` nào.
       */
      const bang = readoutBoxRef.current;
      if (bang) {
        if (trim.bangChu !== chu.length) {
          trim.bangChu = chu.length;
          trim.bangRong = bang.offsetWidth;
        }
        // `left-0`/`right-0` bám hộp-ĐỆM của thẻ, còn `theTraiPx`/`theRongPx` là hộp-VIỀN.
        const mepDau =
          trim.edge === 'right'
            ? theTraiPx + theRongPx - trim.vienThe
            : theTraiPx + trim.vienThe;
        const du = kepBangSoTrim({
          khungTrai: trim.khungTrai,
          khungPhai: trim.khungPhai,
          mepDau,
          ben: trim.edge,
          rong: trim.bangRong,
        });
        bang.style.transform = du === 0 ? '' : `translateX(${du}px)`;
      }
    }

    setSnapGuide(trim.guideSec);
  }, [setSnapGuide, t]);

  /**
   * Left trim moves the clip's in-point in the SOURCE. With MAGNET off `timelineStart` moves by the
   * same amount so the card's left edge follows the cursor; with MAGNET on it cannot, because on a
   * packed track a clip's position IS the sum of the durations before it — see `TrimGesture.ripple`.
   * Right trim moves the out-point and never moves the timeline position.
   */
  const handleTrimPointerDown =
    (edge: 'left' | 'right') => (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || gestureRef.current || trimRef.current) return;
      // Tay trim chiếm 10px mỗi mép và nuốt cả pointerdown lẫn click. Nhưng khi có phím bổ trợ
      // thì người dựng đang CHỌN chứ không trim — nhả sự kiện cho thẻ cha (không stopPropagation)
      // để ⌘/Shift-click vào mép clip vẫn cộng được vào vùng chọn.
      if (e.metaKey || e.shiftKey || (e.ctrlKey && !IS_MAC)) return;
      /*
       * ĐANG CẦM DAO THÌ TAY TRIM NHƯỜNG ĐƯỜNG — cùng cửa, cùng cách, như hai dòng trên.
       *
       * Hai tay trim là hai cột 10 px `z-30` ở hai mép MỌI clip, và `pointerdown` của chúng `stopPropagation` +
       * `preventDefault`; nhưng `pointermove` thì VẪN nổi bọt lên thẻ, nên rê dao qua đó vẫn vẽ vạch đứt, bật
       * vạch vàng, làm thanh REC đậm lên — rồi bấm thì không cắt. Tức 10 px sát mỗi mối nối (nơi người dựng hay
       * đặt REC nhất) là chỗ lưỡi dao HỨA mà không cắt.
       *
       * CÔNG CỤ QUYẾT ĐỊNH CỬ CHỈ, đó là hợp đồng của mọi NLE và là hợp đồng B/A của app này: cầm dao thì cú bấm
       * là nhát cắt, ở đâu trên clip cũng vậy. Muốn trim thì bỏ dao xuống (A). Không `stopPropagation` ⇒
       * `handlePointerDown` của thẻ chạy tiếp và cắt — đúng cơ chế ⌘/Shift ngay trên, không đẻ thêm đường nào.
       */
      if (toolMode === 'blade') return;
      // Without this the card's own pointerdown would fire too and the clip would slide along the
      // timeline at the same time as its cut point moved.
      e.stopPropagation();
      e.preventDefault();

      /**
       * A row whose footage is not in this master at all cannot be trimmed against it.
       *
       * Not a refusal on principle — every other clamp here gives way and this one explains itself. The store
       * repairs any in/out pair that ends before it begins by pulling the in-point back to the end of the
       * source, so on such a row a handle does not adjust a cut, it destroys one (see `TrimGesture.maxEnd`).
       */
      // So với nguồn CỦA CLIP: clip nguồn B mở đầu ở giây 90 là footage thật của file B, dù
      // nguồn đang preview chỉ dài 60 s — từ chối theo gương là khoá tay cả vùng nguồn 2.
      if (clipSourceDuration > 0 && segment.startTime >= clipSourceDuration - MIN_SEGMENT_SEC) {
        setBeyondSourceNotice(true);
        return;
      }

      e.currentTarget.setPointerCapture(e.pointerId);

      const st = useStore.getState();
      const { segments, mainTrackMagnet } = st;

      // Cùng phép thử với reorderMode của cú kéo, cùng lý do: track dồn khít là MỘT DÃY. Thanh nguồn phụ không
      // được miễn — trim mép trái nó với magnet bật mà đi nhánh «mép theo chuột» là để lại KHE sau thanh trước.
      // Thanh nguồn chính đơn độc đi nhánh ấy vì `packableCount` = 1.
      const ripple = packedSequence(mainTrackMagnet, segments);

      /**
       * The cards the ripple will push, resolved from the DOM once, at grab time.
       *
       * The lane is virtualised, so only the mounted ones can be painted — which is all that is
       * needed, since the rest are off screen. Section headers are skipped because `packTimeline`
       * pins them: a header spans the rows inside it instead of queueing behind them.
       */
      const followers: HTMLElement[] = [];
      const followerIds = ripple ? segments.slice(index + 1).filter((s) => !s.isGroup).map((s) => s.id) : [];
      if (ripple) {
        const lane = cardRef.current?.parentElement;
        if (lane) {
          const wanted = new Set(followerIds);
          for (const node of Array.from(lane.children)) {
            const id = (node as HTMLElement).dataset?.segId;
            if (id && wanted.has(id)) followers.push(node as HTMLElement);
          }
        }
      }

      /* KHUNG NHÌN NGANG CỦA TIMELINE — đo ở đây, một lần, xem `TrimGesture.khungTrai`.
         `scrollLeft` / `clientWidth` / `clientLeft` đều là pixel LAYOUT: cùng hệ với `style.left`
         mà `paintTrim` ghi, nên KHÔNG chia `uiZoomOf` (chia là lệch đúng `(1 − zoom)`). */
      const pane = cardRef.current?.closest('.cut-scroll') as HTMLElement | null;

      trimRef.current = {
        pointerId: e.pointerId,
        captureEl: e.currentTarget,
        edge,
        startX: e.clientX,
        initialStart: segment.startTime,
        initialEnd: segment.endTime,
        initialTimelineStart: safeTimelineStart,
        // Never let a clip claim footage past the end of the source: FFmpeg would simply stop early and the clip
        // would be shorter than the timeline promised. An unknown duration means no upper bound at all (a guessed
        // `|| 3600` chops a 1:05:00 clip to 1:00:00). And the floor is the clip's own in-point plus the minimum
        // length: a ceiling below the in-point is not a limit, it is an instruction to the store to move the
        // in-point. See the field's note.
        maxEnd: Math.max(
          segment.startTime + MIN_SEGMENT_SEC,
          clipSourceDuration > 0 ? clipSourceDuration : Number.POSITIVE_INFINITY,
        ),
        maxStart:
          clipSourceDuration > 0 ? clipSourceDuration - MIN_SEGMENT_SEC : Number.POSITIVE_INFINITY,
        /*
         * MỐC NAM CHÂM CỦA CÚ TRIM — TRỪ ĐI HAI MÉP CỦA CHÍNH CLIP NÀY.
         *
         * `collectSnapEdges` loại clip đang thao tác theo `id` — nhưng trên track DỒN KHÍT, mép trái của clip BÊN
         * CẠNH là cùng một con số với mép phải của clip này. Không trừ thì mép đang kéo luôn tìm thấy một mốc trùng
         * đúng chỗ nó vừa rời, và mọi cú tỉa ngắn hơn `SNAP_THRESHOLD_PX` (8 px) bị hút NGƯỢC về vị trí cũ («thu
         * gọn xong nó tự bung ra lại»), mà cử chỉ vẫn ghi store — một bậc UNDO rỗng (gate `check:cut:magnet`). Cú
         * KÉO CLIP có đúng phép trừ này (`ownEdges`). Nam châm chỉ được HÚT VÀO hàng xóm; nó không bao giờ được kéo
         * một mép về đúng chỗ nó vừa rời.
         */
        snapEdges: (() => {
          const mepMinh = new Set([
            safeTimelineStart,
            // Mép phải THẬT trên thước: đoạn nguồn / rate — cộng thẳng đoạn nguồn thì clip 2× loại nhầm một mốc hàng
            // xóm và KHÔNG loại mép phải của mình.
            safeTimelineStart + exactTimelineDuration(segment),
            drawnEnd(segment),
          ]);
          return collectSnapEdges(segment.id, safePps).filter((edge) => !mepMinh.has(edge));
        })(),
        /* Cùng phép kẹp khe với cú kéo: magnet TẮT thì mép trim không được liếm sang clip bên cạnh — trần/floor
           tính MỘT lần lúc nhấc, theo toạ độ TIMELINE. */
        // Thanh nguồn phụ cũng là hàng xóm của mép trim — không được liếm sang nó.
        neighborLeftEnd: segments.reduce((v, other) => {
          if (other.id === segment.id || other.isGroup) return v;
          const oEnd = other.timelineStart + displayDuration(other);
          return oEnd <= safeTimelineStart + 0.001 && oEnd > v ? oEnd : v;
        }, 0),
        neighborRightStart: segments.reduce((v, other) => {
          if (other.id === segment.id || other.isGroup) return v;
          const myEnd = safeTimelineStart + exactTimelineDuration(segment);
          return other.timelineStart >= myEnd - 0.001 && other.timelineStart < v
            ? other.timelineStart
            : v;
        }, Number.POSITIVE_INFINITY),
        opened: false,
        pps: safePps,
        rate: rateCuaClip(segment),
        giu: tongGiuKhung(segment),
        fps: (() => {
          const e = sourceEntryOf(st.sources, segment.sourceId);
          return (e ? e.probe : st.probe)?.video?.fps;
        })(),
        ripple,
        followers,
        followerIds,
        nextStart: segment.startTime,
        nextEnd: segment.endTime,
        nextTimelineStart: safeTimelineStart,
        guideSec: null,
        frame: 0,
        khungTrai: pane ? pane.scrollLeft : Number.NEGATIVE_INFINITY,
        khungPhai: pane ? pane.scrollLeft + pane.clientWidth : Number.POSITIVE_INFINITY,
        vienThe: cardRef.current?.clientLeft ?? 0,
        bangRong: 0,
        bangChu: -1,
      };

      dragMovedRef.current = true;
      if (edge === 'left') setIsTrimmingLeft(true);
      else setIsTrimmingRight(true);
      // No `beginHistoryTransaction()` here, and none anywhere else in this gesture: the clip list is
      // written exactly once, on release, so a trim is one undo entry by construction and a handle
      // that was grabbed and let go writes nothing at all.
    };

  /**
   * Snapping applies to a trim too, and it has to work in TIMELINE coordinates.
   *
   * The handle drags a source in/out point, but what the operator is lining up is the drawn edge — the
   * neighbouring clip, the playhead, an overlay above. So the proposal is snapped on the timeline and then
   * converted back into the source THROUGH THE CLIP'S RATE: one second on the timeline is `rate` seconds in
   * the file.
   *
   * Nothing below reaches the store. The proposal lands in the ref and one frame publishes it.
   */
  const handleTrimPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const trim = trimRef.current;
    if (!trim || e.pointerId !== trim.pointerId) return;

    const deltaPx = (e.clientX - trim.startX) / uiZoomOf(e.currentTarget);
    // The same gate the drag path uses. Below it this is still a click on a 10 px handle, and a
    // click must not move a cut point.
    if (!trim.opened) {
      if (Math.abs(deltaPx) < DRAG_THRESHOLD_PX) return;
      trim.opened = true;
    }

    const deltaTime = deltaPx / trim.pps;
    const snapThresholdSec = SNAP_THRESHOLD_PX / trim.pps;

    if (trim.edge === 'left') {
      const snapped = snapEdge(
        trim.initialTimelineStart + deltaTime,
        trim.snapEdges,
        snapThresholdSec,
      );
      const wantedStart = trim.initialStart + giayNguonTaiGiayClip(snapped.value - trim.initialTimelineStart, trim.rate);
      /**
       * The only two limits on the in-point, and both are real.
       *
       * Zero, because there is no footage before the start of the file. And the out-point less the
       * minimum length, because a clip that ends before it begins is not a clip. Note what is NOT
       * here: the row the CSV imported. The log is where this cut list starts, not a cage — a clip
       * may be trimmed to any part of the master, including well outside the span its row described,
       * which is the whole point of having an adjust step at all.
       */
      const newStart = Math.max(
        0,
        Math.min(trim.initialEnd - MIN_SEGMENT_SEC, trim.maxStart, wantedStart),
      );

      trim.nextStart = newStart;
      trim.nextEnd = trim.initialEnd;
      // With MAGNET on the head is pinned by the clips before it, so only the length changes and the
      // ripple takes up the difference. With MAGNET off the card's left edge follows the cursor.
      trim.nextTimelineStart = trim.ripple
        ? trim.initialTimelineStart
        : Math.max(0, trim.neighborLeftEnd, trim.initialTimelineStart + giayClipTaiGiayNguon(newStart - trim.initialStart, trim.rate));
      if (!trim.ripple) {
        // Mép vẽ bị kẹp thì điểm vào nguồn kẹp THEO — hai con số là một mép nhìn từ hai hệ toạ độ.
        // (Vẫn tôn trọng sàn/trần của nguồn: không âm, không ăn qua out-point.)
        trim.nextStart = Math.max(
          0,
          Math.min(
            trim.initialEnd - MIN_SEGMENT_SEC,
            trim.initialStart + giayNguonTaiGiayClip(trim.nextTimelineStart - trim.initialTimelineStart, trim.rate),
          ),
        );
      }
      trim.guideSec = trim.ripple
        ? null
        : guideIfLanded(trim.nextTimelineStart, snapped.value, snapped.guideSec);
    } else {
      // The right edge sits at `timelineStart + (end - start) / rate`, and `timelineStart` never moves
      // during a right trim.
      // HM-FC-07: mép phải vẽ còn gồm phần GIỮ KHUNG (`trim.giu`, 0 khi không giữ) — footage kết thúc sớm hơn đúng chừng ấy.
      const initialTimelineEnd = trim.initialTimelineStart + giayClipTaiGiayNguon(trim.initialEnd - trim.initialStart, trim.rate) + trim.giu;
      const snapped = snapEdge(initialTimelineEnd + deltaTime, trim.snapEdges, snapThresholdSec);
      const wantedEnd = trim.initialStart + giayNguonTaiGiayClip(snapped.value - trim.initialTimelineStart - trim.giu, trim.rate);
      // Magnet tắt: mép phải vẽ (timelineStart + dài) không được liếm sang clip kế bên phải.
      const capByNeighbor = trim.ripple
        ? Number.POSITIVE_INFINITY
        : trim.initialStart + giayNguonTaiGiayClip(trim.neighborRightStart - trim.initialTimelineStart - trim.giu, trim.rate);
      const newEnd = Math.min(
        trim.maxEnd,
        capByNeighbor,
        Math.max(trim.initialStart + MIN_SEGMENT_SEC, wantedEnd),
      );

      trim.nextStart = trim.initialStart;
      trim.nextEnd = newEnd;
      trim.nextTimelineStart = trim.initialTimelineStart;
      trim.guideSec = guideIfLanded(
        trim.initialTimelineStart + giayClipTaiGiayNguon(newEnd - trim.initialStart, trim.rate) + trim.giu,
        snapped.value,
        snapped.guideSec,
      );
    }

    if (trim.frame === 0) {
      trim.frame = requestAnimationFrame(() => {
        trim.frame = 0;
        paintTrim(trim);
      });
    }
  };

  /**
   * Ends the trim exactly once, whichever way it ended, and is the ONLY place it writes a cut point.
   *
   * `cancelled` is Escape or a lost pointer: the card is put back exactly where it was grabbed and
   * nothing is written, so an abandoned trim leaves neither an edit, an undo step, nor a cleared
   * redo stack. On a commit the whole gesture becomes one store write — two when the track is
   * packed, wrapped in a transaction so they are still a single press of UNDO.
   */
  const finishTrim = useCallback(
    (cancelled: boolean) => {
      const trim = trimRef.current;
      if (!trim) return;
      trimRef.current = null;
      if (trim.frame !== 0) cancelAnimationFrame(trim.frame);
      setIsTrimmingLeft(false);
      setIsTrimmingRight(false);
      // The guide belongs to the gesture. A yellow line left drawn across the lanes after the handle
      // is released is the first thing anyone notices.
      setSnapGuide(null);
      if (trim.captureEl.hasPointerCapture(trim.pointerId)) {
        trim.captureEl.releasePointerCapture(trim.pointerId);
      }

      /**
       * Hand the geometry back to React before anything else.
       *
       * The gesture painted `left`, `width` and the followers' `transform` straight onto the DOM, and
       * React does not know those properties were touched — it will not clear what it never set. So
       * a cancelled trim would keep the abandoned width for ever, and a committed one would keep a
       * stale ripple transform on top of the position the commit just wrote.
       *
       * Recomputed from the live clip rather than from a snapshot taken at grab time, because an
       * undo or an edit elsewhere can move this clip while a handle is held, and putting back a
       * number that was true two seconds ago would leave the card drawn somewhere the cut list does
       * not agree with. The store is the authority; this only stops React from being contradicted.
       */
      const card = cardRef.current;
      const live = useStore.getState().segments.find((s) => s.id === segment.id);
      if (card && live) {
        card.style.left = `${Math.max(0, live.timelineStart) * trim.pps}px`;
        card.style.width = `${Math.max(MIN_CARD_PX, displayDuration(live) * trim.pps)}px`;
      }
      for (const node of trim.followers) node.style.transform = '';

      if (cancelled || !trim.opened) return; // Never moved, or taken back: nothing was ever written.

      /* ═══════════════════════════════════════════════════════════════════════════════════
       * MỐC CẮT ĐẬU VỀ RANH GIỚI KHUNG HÌNH — CHỈ Ở ĐÂY, VÀ CHỈ LÚC THẢ
       * ═══════════════════════════════════════════════════════════════════════════════════
       * `handleTrimPointerMove` đổi mốc bằng `deltaPx / trim.pps`, tức một số giây LẺ theo đúng pixel chuột dừng
       * lại (zoom 120: một pixel = 0,0202 s, hơn nửa khung 30 fps — gate `check:cut:daorec`). Không đậu về khung
       * thì:
       *   · `-ss/-to` chỉ đậu được vào khung, nên số in trên thẻ và khung xuất ra lệch nhau tới nửa khung; huy
       *     hiệu trôi keyframe (`keyframeDrift`) đọc chính con số lệch ấy.
       *   · Hai clip cắt ở cùng một mối nối, mỗi cái lệch một phía ⇒ khe DƯỚI MỘT KHUNG.
       *   · Cùng một cú kéo ở hai mức zoom cho hai con số khác nhau ⇒ cắt lại không ra như cũ.
       *
       * CHỈ LÚC THẢ, tuyệt đối không trong `handleTrimPointerMove`: tròn theo từng lượt rê thì thẻ giật ngược lại
       * con trỏ mỗi khung và bảng số thôi bám tay (§Q11). omniclip cũng chuẩn-hoá-timebase lúc thả, cùng lý do.
       *
       * CHỈ MÉP ĐANG KÉO. Mép kia giữ NGUYÊN con số cũ, không tròn ké: `nextStart` của cú trim phải là
       * `initialStart` y hệt, và `initialStart` của một clip nhập từ log là mốc người ta gõ vào bảng tính — với
       * nguồn 29,97 fps thì 12,000 s tròn thành 12,012 s, tức TỰ VIẾT LẠI một mốc cắt mà không ai chạm vào.
       *
       * BƯỚC MỘT KHUNG, KHÔNG KẸP THẲNG. Phép tròn dịch tối đa NỬA khung, nên khi nó vừa ăn qua một sàn/trần mà
       * `handleTrimPointerMove` đã kẹp, lùi/tiến ĐÚNG MỘT khung là đủ về trong bờ — bước theo khung thì mốc vẫn
       * nằm trên lưới, còn `Math.min/max` thẳng vào bờ thì ném nó ra khỏi lưới.
       */
      const soiKhung = giaySoiKhung(trim.fps);
      const EPS = 1e-9;
      let start = trim.nextStart;
      let end = trim.nextEnd;
      let tlStart = trim.nextTimelineStart;
      if (trim.edge === 'right') {
        end = lamTronTheoKhungHinh(end, trim.fps);
        if (end < start + MIN_SEGMENT_SEC - EPS) end += soiKhung;
        // Magnet TẮT thì mép phải vẽ không được liếm sang clip kế bên — cùng trần với `pointermove`.
        const tranHangXom = trim.ripple
          ? Number.POSITIVE_INFINITY
          : trim.initialStart + giayNguonTaiGiayClip(trim.neighborRightStart - trim.initialTimelineStart - trim.giu, trim.rate);
        if (end > Math.min(trim.maxEnd, tranHangXom) + EPS) end -= soiKhung;
        // Chốt chặn cuối: thà lệch lưới còn hơn giao cho store một khoảng kết thúc TRƯỚC khi bắt
        // đầu — luật `kep-nguon` (`core/luatCapNhat.ts`, qua `apLuat`) chữa ca ấy bằng cách kéo điểm vào
        // xuống cuối nguồn, tức phá clip. Chỉ với tay trim thì nhánh này không tới được (`pointerdown`
        // đã từ chối clip nằm ngoài nguồn), nó là dây bảo hiểm chứ không phải đường đi.
        end = Math.max(start + MIN_SEGMENT_SEC, end);
      } else {
        start = lamTronTheoKhungHinh(start, trim.fps);
        if (start > Math.min(end - MIN_SEGMENT_SEC, trim.maxStart) + EPS) start -= soiKhung;
        start = Math.max(0, Math.min(end - MIN_SEGMENT_SEC, start));
        if (!trim.ripple) {
          // Magnet TẮT: mép VẼ đi cùng điểm vào qua `rate` — một giây nguồn là `1 / rate` giây thước. Lưới được
          // chọn là lưới NGUỒN (chỗ `-ss/-to` cắt); `timelineStart` chỉ là toạ độ vẽ/xếp, không xuất ra.
          tlStart = trim.initialTimelineStart + giayClipTaiGiayNguon(start - trim.initialStart, trim.rate);
          const sanVe = Math.max(0, trim.neighborLeftEnd);
          // Tròn XUỐNG có thể đẩy mép vẽ lùi qua mép phải của hàng xóm tối đa nửa khung (0,017 s ở
          // 30 fps). Khe hở thì magnet-tắt cho phép, CHỒNG LÊN thì không: lùi một khung về phía an
          // toàn, và điểm vào lùi theo để hai con số vẫn là một mép nhìn từ hai hệ toạ độ.
          if (tlStart < sanVe - EPS) {
            tlStart += giayClipTaiGiayNguon(soiKhung, trim.rate);
            start += soiKhung;
          }
        }
      }

      beginHistoryTransaction();
      updateSegment(segment.id, {
        startTime: start,
        endTime: end,
        timelineStart: tlStart,
      });
      if (trim.ripple && trim.followerIds.length > 0) {
        /**
         * Commits the ripple by asking the store to re-pack.
         *
         * `moveSegments` is the store's own layout path: with MAGNET on it runs `packTimeline`, which lays every
         * clip end to end in timeline order — precisely the positions the gesture has been drawing — and then
         * `relayout`, so each clip's attached overlays and music beds travel the distance that clip actually
         * travelled. Writing positions directly would produce the same picture and leave every add-in behind.
         */
        /* `end - start`, KHÔNG `trim.nextEnd - trim.nextStart`: con số đưa cho store phải là độ dài VỪA GHI, không
         * phải độ dài lẽ-ra-nếu-không-làm-tròn. Không gate nào bắt được dòng này (`packTimeline` dựng lại vị trí mọi
         * clip từ ĐỘ DÀI đã ghi, nên Δ chỉ quyết định THỨ TỰ, và chênh dưới một khung không đổi
         * được thứ tự) — giữ vì hai lời gọi kề nhau phải nói cùng một con số: `moveSegments` mà thôi repack là khe
         * dưới-một-khung, một lỗi câm.
         */
        moveSegments(
          trim.followerIds,
          giayClipTaiGiayNguon(end - start, trim.rate) - giayClipTaiGiayNguon(trim.initialEnd - trim.initialStart, trim.rate),
        );
      }
      endHistoryTransaction();
    },
    [
      beginHistoryTransaction,
      endHistoryTransaction,
      moveSegments,
      segment.id,
      setSnapGuide,
      updateSegment,
    ],
  );

  const handleTrimPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const trim = trimRef.current;
    if (!trim || e.pointerId !== trim.pointerId) return;
    finishTrim(false);
  };

  /** Escape abandons a trim, the way it does every other gesture in the timeline. */
  useEffect(() => {
    if (!isTrimmingLeft && !isTrimmingRight) return;

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      // Capture phase and stopped here: while a handle is held, Escape belongs to the trim and must
      // not also close a dialog or clear the selection behind it.
      ev.preventDefault();
      ev.stopPropagation();
      finishTrim(true);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isTrimmingLeft, isTrimmingRight, finishTrim]);

  /**
   * `segment.color` is assigned by both import paths; without it clips with near-identical `Close-up: ...`
   * names all look the same. It is drawn as a spine down the card's left edge — enough to tell scenes
   * apart, and the one colour on this card that does not come from the design palette, because it is
   * per-clip data rather than a state.
   */
  const colorSpine = segment.color;

  const gapShiftPx = gapShiftSec * safePps;

  /**
   * Position is `left` + a transform, never `left` alone.
   *
   * While a drag is live the held card is translated by the pointer and its neighbours by one
   * clip-width, and `left` — the committed truth — does not move at all. On drop the two swap over:
   * `left` gains exactly what the neighbour's transform gives up, both under the same 75 ms
   * transition, so the sum stays constant and a card that was already showing its destination does
   * not flicker back through its old position on the way there.
   */
  const cardStyle: React.CSSProperties = {
    left: `${leftPx}px`,
    width: `${widthPx}px`,
    transform: isDragging
      ? `translateX(${dragOffsetPx}px) scale(${DRAG_LIFT_SCALE})`
      : gapShiftPx !== 0
        ? `translateX(${gapShiftPx}px)`
        : undefined,
    // The held card must not lag the pointer by even one frame, so it gets no transition at all.
    // Its neighbours get the slide. When no drag is live both fall back to the class's `transition-all`.
    /*
     * CÚ TRIM ĐI CHUNG LUẬT ẤY — VÀ ĐÓ LÀ ĐIỀU KIỆN ĐỂ PHÉP KẸP BẢNG SỐ NÓI THẬT.
     *
     * Thẻ đang trim cũng là thẻ đang cầm: `paintTrim` ghi `left`/`width` mỗi khung, nhưng `transition-all
     * duration-75` làm hình VẼ RA đuổi theo sau con số VỪA GHI (mép phải chậm ~7 px giữa cú kéo). Bảng số neo
     * vào mép ấy, còn phép kẹp tính theo con số vừa ghi, nên bảng thò qua cột nhãn lane. Bỏ transition thì mép
     * đang kéo bám sát con trỏ (§Q11) và `style.left`/`style.width` là hình thật của thẻ — thứ duy nhất làm
     * cho «bảng nằm trọn trong khung nhìn» đo được.
     */
    transition:
      isDragging || isTrimmingLeft || isTrimmingRight
        ? 'none'
        : isDragActive
          ? GAP_TRANSITION
          : undefined,
    opacity: isDragging ? DRAG_LIFT_OPACITY : undefined,
    willChange: isDragging ? 'transform' : undefined,
    /* Con trỏ lưỡi dao đè lên `cursor-grab` của lớp bên dưới. Qua `style` chứ không qua một lớp
       Tailwind thứ hai: `tailwind-merge` không biết một tiện ích tự chế nên nó để cả hai lớp cùng
       sống và thứ tự stylesheet quyết định người thắng — xem chú thích đầu `bladeCursor.ts`. */
    cursor: toolMode === 'blade' ? BLADE_CURSOR : undefined,
  };

  return (
    <div
      ref={cardRef}
      /* How a trim finds the cards it has to ripple without going through React. See `followers`. */
      data-seg-id={segment.id}
      onClick={handleCardClick}
      /* Nhấp đôi = đổi tên ngay trên thẻ — CapCut/Premiere đều vậy. Thẻ hẹp không có hàng nhãn thì không có ô
         để gõ ⇒ đổi tên ở inspector. */
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (showLabels) setIsEditingTag(true);
      }}
      onContextMenu={handleContextMenu}
      onPointerDown={handlePointerDown}
      /**
       * The scrub handler on the scroll pane listens for `mousedown`, so pressing a clip has to stop that event
       * here — exactly the guard `OverlayClip` and `MusicClip` carry.
       *
       * `handlePointerDown` calling `stopPropagation` is not enough: a synthetic `pointerdown` and the
       * compatibility `mousedown` the browser fires after it are separate events, and stopping one says nothing
       * about the other. Without this, pressing a clip jumps the playhead to the pointer, dragging makes the
       * playhead chase the cursor for the whole gesture, and snap-to-playhead (captured at grab time) goes
       * stale.
       *
       * Not `preventDefault` on the pointerdown, which would do the same job but also cancel focus, so none of
       * this card's own buttons could be focused with the mouse.
       */
      /* NHƯỜNG ĐƯỜNG CHO ALT+KÉO REC: đúng một ca được đi tiếp — đang cầm dao và giữ Alt, tức người dựng đã nói
         rõ «lần này tôi muốn kéo REC chứ không cắt». Để nó lên tới `handleTimelineMouseDown` là kéo REC ngay trên
         thân clip mà không viết một vòng scrub thứ hai ở đây — hai chỗ tính giây thì sẽ lệch nhau. */
      onMouseDown={(e) => {
        if (toolMode === 'blade' && e.altKey) return;
        e.stopPropagation();
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      style={cardStyle}
      /*
       * EVERY BRANCH IS THE SAME 1px. Because the box is `border-box`, a thicker selected border would take a
       * pixel of content off all four sides and nudge the clip's own name and length every time it is clicked;
       * one width everywhere means selecting a clip cannot move anything inside it.
       *
       * The line is still there, and it has to be: a selected clip is `brand-tint` on a `sunken` lane, a hue
       * difference with almost no luminance in it, so selection must not rest on fill alone. The brand ink of the
       * line plus the lift carries it.
       *
       * The width stays inside each branch rather than in the base string because this is a plain template
       * literal and not `cn()`: nothing here de-duplicates a repeated utility, so a base `border` plus a branch
       * `border` would simply be emitted twice.
       */
      /*
       * `px-1` and no vertical padding, which is a layout decision and not a taste one. The card is 88 px tall
       * inside a 96 px lane, and its two zones (24 + 62) already add up to the 86 px inside the borders: any
       * vertical padding here would push the sum past the box and flex-shrink would quietly eat the bottom of the
       * filmstrip. Horizontally the 4 px is what puts the info bar's own `pl-4 pr-6` on the grid, and vertically
       * dropping it lets the trim handles — positioned against the PADDING box — run the card's full height.
       *
       * VÙNG DƯỚI GỠ 4 px ẤY RA bằng `-mx-1`, có chủ ý: chữ cần lề, dải phim thì không. Xem chú thích của
       * `data-clip-than`.
       */
      /* Mép clip gần vuông; dải phim và sóng không bị xén. Các nút/popup vẫn dùng token chung. */
      className={`absolute top-1 bottom-1 flex flex-col justify-between rounded-nub px-1 transition-all duration-75 cursor-grab active:cursor-grabbing select-none touch-none overflow-visible group hover:z-40 ${
        // The lift: the raised shadow, so the card reads as further off the page than its
        // neighbours. The scale comes from DRAG_LIFT_SCALE in the transform.
        //
        // THIS IS THE ONLY CLIP STATE THAT KEEPS A BIG SHADOW, and it is the one the tier was
        // written for — `index.css` names "a dragged clip" as a `raised` client. There is exactly
        // one of these at a time and it is genuinely off the lane, so 48px of blur is describing
        // something true. At rest and when selected the card takes `shadow-flat` instead; see the
        // note on the branches below.
        isDragging ? 'z-50 shadow-raised' : ''
      } ${
        // A section header keeps its dashed border even when selected: the whole point of the
        // treatment is that it must never be mistaken for an exportable clip. A source bar whose
        // length has not been measured borrows the same "not final" dashes.
        isGroup || isProvisional ? 'border-dashed' : ''
      } ${
        // `shadow-flat` ON BOTH LIFTED BRANCHES, AND THIS IS THE MAIN REASON THE TIER EXISTS. `shadow-resting` (a
        // 32px pool pushed 14px down) on every card in one 96px lane is one grey smear with card-shaped holes in
        // it, and a 12px corner cannot read as round when the gap between two cards is filled with the blur of
        // both. `flat` tops out at 6px of blur, so each card gets a contact shadow that ends before its neighbour
        // starts.
        // Selected keeps the same tier deliberately — selection here is `border-brand` + `bg-brand-tint` +
        // z-order, i.e. colour, not altitude. On this pane altitude means "in motion or floating": the drag lift
        // above, and the popovers and trim read-out below.
        isSourceBar
          ? // THE MASTER: A WHITE BAR, LIFTED, ON A LANE ONE STEP DARKER THAN THE OTHERS.
            //
            // Not grey (1.00:1 against the lane — invisible), not a solid black block (reads as a hole in the track,
            // not a video), and no strip of decoded frames (a filmstrip on the 6.5 GB master crashed the app on first
            // load).
            //
            // `shadow-resting` and not `flat`: the tier note is about many clip cards overlapping their shadows in one
            // lane, and there is only ever one master bar. It is the one clip-lane card that gets the card shadow.
            'border border-hairline bg-surface text-ink z-10 shadow-resting'
          : isSelected
            ? 'border border-brand bg-brand-tint text-ink z-20 shadow-flat'
            : isGroup
              ? 'border border-warn-line bg-warn-tint text-ink-soft z-0'
              : segment.isRetained
                ? 'border border-hairline bg-surface text-ink z-10 shadow-flat hover:border-brand-line'
                : // Excluded clips are a sunken grey card rather than a faded one.
                  // A faded (`opacity-60`) card takes the clip's name and timecode below 4.5:1, and a row the operator has
                  // decided NOT to export is still a row they have to be able to read. The SKIP chip and its XCircle carry
                  // the meaning, so nothing rests on the shade alone.
                  'border border-hairline bg-sunken text-ink-soft z-0'
      }`}
      title={tooltip}
    >
      {/* Hatching marks a section header as "not a clip" at any zoom, even when it is too narrow
          for the GROUP badge. */}
      {isGroup && (
        <div
          className="pointer-events-none absolute inset-0 rounded-nub"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(16, 24, 40, 0.05) 0 6px, transparent 6px 12px)',
          }}
        />
      )}

      {/*
        MÀU CLIP ĐỌC BẰNG BA THỨ, KHÔNG PHẢI MỘT SỌC 4px: một sọc 4px thì quá mảnh, bị đẩy vào `left: 10` khi
        con trỏ trên card (nhường tay nắm trim), và clip cắt tay thì KHÔNG có màu nào cả (xem
        `masterBecomesClip`). Ba lớp dưới đây đứng NGAY SAU khối gạch chéo của `isGroup` nên tay nắm trim (z-30),
        huy hiệu số thứ tự và mọi chip vẫn nằm trên chúng.

          1. DẢI TRÊN — chạy hết bề ngang nên còn đọc được ở clip 6px (`MIN_CARD_PX`) và không bao giờ bị tay nắm
             trim che, vì tay nắm là hai cột DỌC.
          2. LỚP PHỦ THÂN, cùng hex ở 14% — cái làm cho dải clip thôi trắng đều. TẮT khi card đang được chọn: nền
             lúc ấy là `bg-brand-tint`, và phủ thêm một sắc khác lên là bẻ gãy quy ước «chọn = brand-tint», thứ
             đắt nhất trên pane này. Cũng tắt trên thanh master và trên section header (hai thứ ấy có ngôn ngữ
             hình riêng — trắng-nâng, và gạch chéo warn), và trên clip SKIP (chồng màu lên nền xám ấy kéo chữ
             xuống dưới 4.5:1).
          3. SỌC TRÁI — thứ duy nhất còn đọc được khi clip bị chọn (lúc lớp 2 tắt), nên bỏ nó đi là mất màu đúng
             vào lúc đang thao tác với clip ấy.
      */}
      {colorSpine && (
        <>
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-nub"
            style={{ backgroundColor: colorSpine }}
          />
          {!isSelected && !isSourceBar && !isGroup && segment.isRetained && (
            <div
              className="pointer-events-none absolute inset-0 rounded-nub"
              style={{ backgroundColor: withAlpha(colorSpine, CLIP_TINT_ALPHA) }}
            />
          )}
          <div
            className="pointer-events-none absolute top-1 bottom-1 w-1 rounded-full"
            style={{ left: showHandles ? 10 : 0, backgroundColor: colorSpine }}
          />
        </>
      )}

      {/* DẢI SÓNG ÂM và DẤU «ĐÃ TÁCH TIẾNG» nằm trong VÙNG DƯỚI (xem khối «VÙNG 2» cuối file) và mang
          `data-song-clip` / `data-song-tach` — hợp đồng của `check:cut:tachtieng`. */}

      {/* CLIP ĐANG TẮT TIẾNG — nói bằng HÌNH, không chỉ bằng một icon 12 px trong hàng badge.
          Cùng khuôn gạch chéo 45° mà `MusicClip` dùng cho bed tắt tiếng, và cố ý cùng khuôn: hai
          lane khác nhau nhưng «thứ này sẽ không có tiếng trong file ra» là MỘT ý, và một ý thì
          chỉ được có một hình. Phủ dải sóng luôn — sóng vẫn vẽ (tiếng vẫn nằm trong file nguồn),
          nhưng nó bị gạch để mắt không đọc nhầm «có sóng nghĩa là có tiếng». */}
      {segment.isMuted && !isSourceBar && (
        <div
          className="pointer-events-none absolute inset-0 z-[1] rounded-nub bg-ink/5"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(16,24,40,0.10) 0 5px, transparent 5px 10px)',
          }}
        />
      )}

      {/* Ô ẢNH LẺ của thanh nguồn nằm ở «VÙNG 2»: chữ không nằm cùng mặt phẳng với ảnh (hai VÙNG), nên ô ảnh
          tìm giữa của VÙNG DƯỚI chứ không phải giữa của cả thẻ. */}

      {/* SỐ THỨ TỰ TRONG VÙNG CHỌN NHIỀU — chính là thứ tự các mảnh sẽ nối khi bấm GỘP.
          Áo brand-tint một mình không phân biệt được "clip đang chọn" với "ba clip sắp gộp",
          mà thứ tự thì quyết định hẳn nội dung file ra, nên nó phải đọc được TRƯỚC khi bấm. */}
      {multiIndex >= 0 && (
        <span
          className="pointer-events-none absolute top-1 z-30 flex h-4 min-w-4 items-center justify-center rounded-control bg-brand px-1 text-label-xs text-on-brand"
          style={{ left: showHandles ? 14 : 4 }}
        >
          {multiIndex + 1}
        </span>
      )}

      {showHandles && (
        <>
          {/* Left Trim Handle */}
          <div
            onPointerDown={handleTrimPointerDown('left')}
            onPointerMove={handleTrimPointerMove}
            onPointerUp={handleTrimPointerEnd}
            onPointerCancel={handleTrimPointerEnd}
            onLostPointerCapture={handleTrimPointerEnd}
            onClick={stopPress}
            /*
             * The hit area is still the full 10 px column, unchanged — only its PAINT is quiet
             * until the pointer is on the card. A 10 px target is already the smallest thing on
             * this screen; shrinking it to match the 3 px grip would make a narrow clip untrimmable.
             */
            className={`absolute left-0 top-0 bottom-0 w-2.5 flex items-center justify-center z-30 transition-colors rounded-l-nub touch-none ${tayTrimTrongVaiDao} ${
              isTrimmingLeft ? 'bg-brand-tint' : tayTrimNenSang
            }`}
            style={{ bottom: hangSongBat ? SONG_HANG_H_PX : 0 }}
            title={trimHint('in-point')}
          >
            <span
              aria-hidden="true"
              className={`h-6 w-[3px] rounded-control transition-opacity ${
                /* Tay nắm hiện khi ĐANG CHỌN **hoặc** khi rê chuột tới: chỉ `group-hover` thì một clip đã chọn mà con trỏ
                   ở chỗ khác không có dấu hiệu nào nói «hai đầu này kéo được». Vùng bấm 10px thì KHÔNG đổi ở nhánh nào: nó
                   đã là mục tiêu nhỏ nhất trên màn hình. */
                isTrimmingLeft
                  ? 'bg-brand opacity-100'
                  : isSelected
                    ? 'bg-brand-ink opacity-100'
                    : 'bg-ink-mute opacity-0 group-hover:opacity-100'
              }`}
            />
          </div>

          {/* Right Trim Handle */}
          <div
            onPointerDown={handleTrimPointerDown('right')}
            onPointerMove={handleTrimPointerMove}
            onPointerUp={handleTrimPointerEnd}
            onPointerCancel={handleTrimPointerEnd}
            onLostPointerCapture={handleTrimPointerEnd}
            onClick={stopPress}
            /* Same 10 px hit area as the left handle; see the note there. */
            className={`absolute right-0 top-0 bottom-0 w-2.5 flex items-center justify-center z-30 transition-colors rounded-r-nub touch-none ${tayTrimTrongVaiDao} ${
              isTrimmingRight ? 'bg-brand-tint' : tayTrimNenSang
            }`}
            style={{ bottom: hangSongBat ? SONG_HANG_H_PX : 0 }}
            title={trimHint('out-point')}
          >
            <span
              aria-hidden="true"
              className={`h-6 w-[3px] rounded-control transition-opacity ${
                /* Cùng luật với tay nắm trái — xem chú thích ở đó. */
                isTrimmingRight
                  ? 'bg-brand opacity-100'
                  : isSelected
                    ? 'bg-brand-ink opacity-100'
                    : 'bg-ink-mute opacity-0 group-hover:opacity-100'
              }`}
            />
          </div>
        </>
      )}

      {/* ═════════════════════════════════════════════════════════════════════════════════════
          VÙNG 1 — HÀNG THÔNG TIN
          ═════════════════════════════════════════════════════════════════════════════════════
          MỘT hàng cao 24px, KHÔNG bao giờ đè lên vùng dưới. Trái = số thứ tự + tên clip (+ sản phẩm khi thẻ
          rộng) + trạng thái KEEP. Phải = trạng thái cần thiết, độ dài, tắt tiếng, và nút `•••` mở ĐÚNG cái menu
          mà chuột phải vẫn mở.

          ═══ LUẬT MỘT DÒNG CỦA HÀNG NÀY ═══
          Dải phim phải là nội dung thị giác chính và trạng thái nghỉ phải RẤT SẠCH, nên Ở TRẠNG THÁI NGHỈ hàng
          chỉ chở ba loại thứ —
            (a) DANH TÍNH: số thứ tự + tên clip;
            (b) TRẠNG THÁI KHÔNG ĐỌC ĐƯỢC Ở CHỖ KHÁC — quyết định giữ/bỏ (KEEP/SKIP), nhóm gộp, section header,
                cảnh báo trôi keyframe, VÀ hai thứ đang-diễn-ra: clip đã câm, clip đang được FFmpeg ghi;
            (c) CỬA `•••`.
          MỌI THỨ CÒN LẠI — tên sản phẩm, huy hiệu «sẽ nén lại», tên LUT, dấu đã-tách-tiếng, con số độ dài, nút
          tắt tiếng khi clip CHƯA câm — chỉ hiện khi RÊ CHUỘT hoặc thẻ ĐANG CHỌN (`lopPhu`, xem
          `DauTrangThai.tsx`). Trên một clip thường, hàng ở trạng thái nghỉ còn ĐÚNG BA vật thể: tên · dấu KEEP ·
          `•••`.

          KHÔNG MẤT MỘT CHỨC NĂNG NÀO: mỗi món ẩn đi đều có ít nhất hai cửa khác. Tắt tiếng có mục riêng trong
          menu `•••` ở MỌI bề rộng; độ dài và điểm vào/ra có mục «Type in and out points…»; lý do nén lại, số trôi
          keyframe, tên sản phẩm và câu «tiếng đã tách» đều nằm trong `tooltip` của thẻ (xem `const tooltip`). Ẩn
          không phải xoá — và `opacity-0` chứ không `hidden`, nên rê chuột KHÔNG làm chữ nhảy.

          `pr-6`: món đứng CUỐI hàng là nút `•••`, sát cột tay nắm cắt tỉa phải (`w-2.5`, cao trọn thẻ). Khe
          21,5px layout nghĩa là phải lệch tay quá trọn bề ngang tay nắm mới chạm tới nút («bấm gì đó thì tự
          nhiên hiện ra một cái hộp» — xem `HopClip`).

          `h-6 shrink-0`: hàng không được co khi vùng dưới xin thêm chỗ, nếu không thì chữ bị xén ngang thân. Và
          KHÔNG `py-*`: 24 = 20 (control micro) + 2 + 2 và `items-center` lo phần còn lại.

          THẺ HẸP HƠN 70px KHÔNG CÓ HÀNG NÀY (dưới `BAC_TEN_PX` của `clipDoRong.ts`): dải phim ăn trọn 86px, và
          trạng thái chọn là thứ duy nhất còn nói được điều gì ở bề rộng ấy. */}
      {showLabels && (
        <div
          data-clip-infobar={segment.id}
          className="relative flex h-6 shrink-0 items-center justify-between gap-1 overflow-hidden pl-4 pr-6"
        >
          {/* ── TRÁI: «#1 Clip 02  ✓ KEEP» ─────────────────────────────────────────────────
              `flex-1` (bề ngang gốc 0): nhóm trái chỉ nhận chỗ CÒN LẠI, nhóm phải co khi riêng nó đã rộng hơn
              hàng. Để hai nhóm cùng bề ngang gốc = nội dung thì phần thiếu chia theo tỉ lệ: tên dài trên thẻ 300–400
              px kéo nhóm phải co dưới tổng ba nút `shrink-0` ⇒ nút `•••` tràn vào khe `pr-6` và đè tay nắm trim.
              Giá: thẻ 300–340 px có LUT thì tên còn vài px — nên nhãn LUT có trần riêng (`max-w-24`, bên dưới). */}
          <div className="flex min-w-0 flex-1 items-center gap-1">
            {/* TÊN CLIP, VÀ ĐỔI TÊN NGAY TẠI CHỖ. Nhấp đôi lên thẻ (`onDoubleClick` của thẻ) biến cái `<span>` này
                thành `<input>` — cùng một ô, cùng một chỗ, không hộp thoại nào. Enter lưu · Esc huỷ · rời tiêu điểm
                lưu, cả ba qua `handleSaveTag`. Không có nút bút chì thường trực (nó chiếm 20px của một hàng chỉ cao
                24); cửa thứ hai cho ai chưa quen nhấp đôi là mục «Rename» trong menu `•••`. */}
            {!isEditingTag ? (
              <span data-clip-ten={segment.id} className="truncate text-body-md">
                {/* Số thứ tự chỉ ở bậc «đủ chữ»: yêu cầu gốc vẽ bậc 150–300 đúng bằng `Clip 02 ✓ … •••`,
                    và trên một thẻ 160px thì «#12 » ăn mất một phần tư chỗ của cái tên. */}
                {laDu ? `#${index + 1} ` : ''}
                {segment.tag}
              </span>
            ) : (
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onBlur={handleSaveTag}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveTag();
                  if (e.key === 'Escape') {
                    setTagInput(segment.tag);
                    setIsEditingTag(false);
                  }
                }}
                onClick={stopPress}
                onPointerDown={stopPress}
                onDoubleClick={stopPress}
                aria-label={t('Step name')}
                data-clip-rename=""
                /* Cao 20px = đúng chiều cao hàng trừ hai lằn 2px, nên hàng KHÔNG đổi chiều cao
                   lúc vào/ra chế độ gõ — thẻ không được nhúc nhích chỉ vì đang sửa tên. */
                className="h-control-micro w-full min-w-0 rounded-chip border border-hairline bg-surface px-1.5 text-body-md text-ink"
                autoFocus
              />
            )}

            {isSourceBar ? (
              /*
               * THE MASTER SAYS WHAT IT IS, NOT WHAT IT IS NOT. It shares one fact with a rejected clip — `isRetained` is
               * false — and nothing else: "excluded from the export" is a sentence about a decision the operator made,
               * and nobody decided not to export the master. SKIP is also a BUTTON, which would invite a click that arms
               * the whole recording for export as a single file. A plain mark, no handler.
               */
              <DauNho vai="thuong" icon={<Film />}>
                {laDu && <span className="truncate">{t('MASTER')}</span>}
              </DauNho>
            ) : (
              /*
               * KEEP / SKIP — một STATUS NHỎ, không phải một cái nút to: không nền viên thuốc, chữ chỉ in ở bậc «đủ chữ»
               * (dưới đó còn dấu tick/chéo). Logic nằm ở `handleRetainClick` (cửa xác nhận cho section header, ba câu
               * tooltip); `data-clip-keep` là chỗ `check:cut:theclip` §6 bấm vào.
               *
               * `px-1` Ở NÚT chứ không ở dấu: không có nền chip thì vùng bấm chỉ còn 12px trên một hàng 24px — quá nhỏ cho
               * một cú bấm bằng trackpad. 4px mỗi bên đưa mục tiêu về 20×20.
               */
              <button
                onClick={handleRetainClick}
                onPointerDown={stopPress}
                data-clip-keep={segment.isRetained ? '1' : '0'}
                // `min-w-0` rather than `shrink-0`: this is the half of the row that gives way —
                // see NUT_MICRO. Nothing about when it fires or what it toggles changes with it.
                className="inline-flex min-w-0 shrink-0 cursor-pointer rounded-control px-1"
                title={
                  isGroup && segment.isRetained
                    ? t('WARNING: this is a section header covering row(s) {rows}. It is queued for export, so that footage will be written twice - once here and once by the rows inside it. Click to untick.', {
                        rows: segment.childRows?.join(', ') || '-',
                      })
                    : isGroup
                      ? t('A section header containing other rows. Exporting it would write the same footage twice - clicking KEEP will ask you to confirm.')
                      : segment.isRetained
                        ? t('Included in the export')
                        : t('Excluded from the export')
                }
              >
                {segment.isRetained ? (
                  // An armed section header is the one KEEP state that is probably a mistake, so
                  // it does not get to look like every other kept clip: it takes the danger ink
                  // and the warning triangle instead of the blue tick.
                  <DauNho
                    vai={isGroup ? 'nguy' : 'chinh'}
                    icon={isGroup ? <AlertTriangle /> : <CheckCircle2 />}
                  >
                    {laDu && <span className="truncate">{t('KEEP')}</span>}
                  </DauNho>
                ) : (
                  /* SKIP LÙI LẠI MỘT BẬC (vai `mo`) chứ không biến mất. Yêu cầu gốc nói «clip không có
                     trạng thái KEEP thì không cần hiển thị placeholder», và nếu đây chỉ là một
                     huy hiệu thì nó đã đi rồi — quyết định ấy đã đọc được ở mặt nền `bg-sunken`
                     của cả thẻ. Nhưng nó là CÔNG TẮC: bỏ nó đi là một clip đã bỏ không còn đường
                     nào bật lại ngay trên timeline, tức mất chức năng chứ không phải bớt hình. */
                  <DauNho vai="mo" icon={<XCircle />}>
                    {laDu && <span className="truncate">{t('SKIP')}</span>}
                  </DauNho>
                )}
              </button>
            )}

            {/* SẢN PHẨM TRONG KHUNG — thứ studio dùng để NHẬN RA một clip: các dòng log đều tên «Close-up: …», còn
                cột D thì nói rõ cái gì đang trên màn hình. Nhưng nó là thứ ĐỌC KHI CẦN, nên theo luật: nghỉ thì trong
                suốt, rê chuột / chọn thẻ thì hiện. Câu đầy đủ vẫn nằm trong tooltip của thẻ ở mọi lúc.
                Chỉ ở bậc «đủ chữ», và là thứ ĐẦU TIÊN bị cắt (`min-w-0` của cả nhóm trái + `truncate`), nên nó không
                bao giờ đẩy tên clip hay dấu KEEP ra khỏi hàng. Không có `title` riêng: một con có tooltip là tooltip
                của thẻ tắt, mà tooltip của thẻ mới là chỗ chở đủ dòng CSV, điểm vào/ra và lý do re-encode. */}
            {laDu && !isSourceBar && displayProduct(segment) !== '' && (
              <span
                data-clip-sanpham=""
                className={`min-w-0 truncate text-caption text-ink-soft ${lopPhu(isSelected)}`}
              >
                {displayProduct(segment)}
              </span>
            )}
          </div>

          {/* ── PHẢI: trạng thái · độ dài · tắt tiếng · menu ─────────────────────────────────
              `min-w-0`: NÚT không nhường chỗ (giữ `shrink-0` của chính chúng — một nút mất vùng bấm là một cái bẫy),
              nhưng các huy hiệu chữ bên trong (`DauNho` min-w-0, nhãn LUT `truncate`) phải co được; nhóm `shrink-0`
              thì thẻ 300 px có ENC + LUT dài làm tên clip rộng 0 px và xén menu `•••` tới mức không mở được. Nhãn
              LUT cắt «…» (tên đầy đủ vẫn ở `title`). */}
          <div className="flex min-w-0 items-center gap-1">
            {/* Clip thuộc NHÓM GỘP: render sẽ nối các clip cùng nhóm thành một file. THƯỜNG TRỰC, cố ý đứng ngoài
                luật ở trên: «hai clip này sẽ ra chung một file» phải thấy rõ mà không cần rê chuột. Nó cũng HIẾM — chỉ
                những clip đã được gộp tay mới có — nên không làm hàng ồn. Cùng icon Layers nhưng mực brand — amber là
                của section header CSV, đừng lẫn. */}
            {segment.mergeGroupId && laDu && (
              <DauNho
                vai="chinh"
                icon={<Layers />}
                title={t('In a merge group: clips with this badge are cut and joined into ONE file, in timeline order. Select one and press UNMERGE to split them apart again.')}
              >
                {/* «GỘP 1/2» chứ không phải «ĐÃ GỘP»: người dựng cần biết nhóm có mấy mảnh và mảnh này đứng thứ mấy
                    trước khi bấm render. */}
                <span className="truncate">
                  {t('MERGE')} {gopThuMay}/{gopTongSo}
                </span>
              </DauNho>
            )}
            {/* SECTION HEADER — thường trực: nó nói thẻ này KHÔNG PHẢI một clip, tức là danh
                tính chứ không phải chi tiết. Số hàng con thì có, và nó là thứ trả lời câu hỏi
                đầu tiên mà một dòng nhóm gợi ra («nhóm này ôm mấy hàng?»). */}
            {isGroup && laDu && (
              <DauNho
                vai="canh"
                icon={<Layers />}
                title={t("Section header covering row(s) {rows}. Excluded from the export by default so its children's footage is not written twice.", {
                  rows: segment.childRows?.join(', ') || '-',
                })}
              >
                <span className="truncate">
                  {t('GROUP')}{segment.childRows?.length ? ` ${segment.childRows.length}` : ''}
                </span>
              </DauNho>
            )}

            {/* ═══ ENC — HAI THỨ KHÁC NHAU ═════════════════════════════════════════════════════

                ① ĐANG NÉN (thì hiện tại tiếp diễn). FFmpeg đang ghi ĐÚNG clip này ngay lúc này — `renderJobs` của
                   store nói thế. THƯỜNG TRỰC, vì một việc đang chạy mà phải rê chuột mới thấy thì nó không phải một
                   trạng thái, nó là một bí mật. Và nó TỰ BIẾN MẤT khi xong: `status` rời `running`.

                ② SẼ NÉN LẠI (dự báo). Clip có add-in / khử ồn / LUT / cắt chính xác, nên lô sau sẽ nén nó thay vì
                   chép luồng — một «control phụ», lùi về sau con trỏ (thường trực thì cả làn đầy viên thuốc xanh). Ba
                   cửa khác vẫn mở ở MỌI bề rộng: tooltip của thẻ có nguyên câu «Re-encoded, not copied ({reason})», cột
                   trạng thái của hộp render nói cùng một điều trước khi bấm, và `check:cut:nenlai` §D canh cho hai chỗ
                   ấy không bao giờ lệch nhau.

                Hai cái không bao giờ hiện cùng lúc: đang nén thì ①, còn lại thì ②. */}
            {dangNen ? (
              <DauNho
                vai="chinh"
                icon={<Zap />}
                data-clip-dangnen=""
                className={lopPhu(true)}
                title={t('This clip has add-ins or is set to frame-exact, so it is re-encoded instead of copied. Slower, and only this clip is affected.')}
              >
                <span className="truncate">{t('ENC')}</span>
              </DauNho>
            ) : (
              needsReencode &&
              laDu && (
                <DauNho
                  vai="thuong"
                  icon={<Zap />}
                  data-clip-senen=""
                  className={lopPhu(isSelected)}
                  title={t('This clip has add-ins or is set to frame-exact, so it is re-encoded instead of copied. Slower, and only this clip is affected.')}
                >
                  <span className="truncate">{t('ENC')}</span>
                </DauNho>
              )
            )}

            {/* TỐC ĐỘ — nhãn `2×`: một THUỘC TÍNH người dựng vừa đặt ở bảng phải, đọc
                lại trên dải phim, cùng bậc với LUT ngay dưới. Clip 1× không mang gì. */}
            {!laTocDoThuong(segment.tocDo) && laDu && (
              <DauNho
                vai="thuong"
                icon={<Gauge />}
                data-clip-tocdo=""
                className={lopPhu(isSelected)}
                title={segment.tocDo?.duong
                  // HM-FC-08: clip có đường tốc độ — nhãn là tốc độ TRUNG BÌNH, dấu «~» nói nó không đều.
                  ? t('Speed ramp, average {rate} — set it in the clip panel on the right.', { rate: nhanTocDo(rateCuaClip(segment)) })
                  : t('Clip speed {rate} — set it in the clip panel on the right.', { rate: nhanTocDo(rateCuaClip(segment)) })}
              >
                <span className="truncate">{segment.tocDo?.duong ? `~${nhanTocDo(rateCuaClip(segment))}` : nhanTocDo(rateCuaClip(segment))}</span>
              </DauNho>
            )}

            {/* MÀU — một glyph + tên rút gọn, để nhìn dải phim là biết clip nào
                đã ăn màu và ăn màu NÀO. Cùng bậc với ② ở trên và cùng lý do: đây là một THUỘC
                TÍNH người dựng vừa đặt trong bảng bên phải, đọc lại khi cần chứ không phải một
                cảnh báo. Rê chuột / chọn thẻ là thấy; tên đầy đủ và cường độ nằm trong `title`. */}
            {lutBat && laDu && (
              <DauNho
                vai="thuong"
                icon={<Palette />}
                data-clip-lut=""
                /* `max-w-24`: tên LUT dài («Kodak Portra 400 Film Emulation v2…» 234 px) không được
                   nuốt chỗ của tên clip — cắt «…», tên đầy đủ ở `title`. */
                className={`max-w-24 ${lopPhu(isSelected)}`}
                title={t('Colour LUT "{name}" at {strength}%. Set it in the clip panel on the right.', {
                  name: lutLabel(segment.lutId ?? ''),
                  strength: String(Math.round(lutCuongCuaClip(segment) * 100)),
                })}
              >
                <span className="truncate">{lutLabel(segment.lutId ?? '')}</span>
              </DauNho>
            )}

            {/* Measured stream-copy drift. A copy cut cannot land between keyframes, so it starts
                early; showing the number per clip is what lets the operator flip only the
                offenders to 'precise' instead of re-encoding the whole batch.
                THƯỜNG TRỰC — đây là một CẢNH BÁO ĐO ĐƯỢC, không phải một thuộc tính: nó nói clip
                này sẽ ra khác chỗ người dựng chỉ. Yêu cầu gốc cho phép giấu «controls phụ», không cho
                phép giấu một sai lệch đã đo. Nó cũng hiếm, nên nó không làm hàng ồn. */}
            {showDrift && laDu && (
              <DauNho
                vai="canh"
                icon={<AlertTriangle />}
                title={t('A stream copy starts {drift}s before the requested in-point (the previous keyframe). Switch this clip to frame-exact if that matters.', {
                  drift: driftSec.toFixed(2),
                })}
              >
                {/* The number stays mono: it is a measurement, read down a column of cards. */}
                <span className="truncate text-mono-sm">-{driftSec.toFixed(1)}s</span>
              </DauNho>
            )}

            {/* ĐÃ TÁCH TIẾNG — một STATUS NHỎ. Tiếng ấy đã dời xuống lane Audio và sống ở đó; chỗ nói về nó là lane
                ấy, còn thẻ video chỉ cần một dấu đủ để mắt không đi tìm sóng. Không chữ: hàng 24px không đủ cho hai
                từ, và câu đầy đủ nằm trong `title` + tooltip thẻ. Theo luật «chỉ hiện khi rê chuột / đang chọn», và
                là món có lý do mạnh nhất để lùi: bằng chứng CHÍNH của «tiếng đã tách» là một clip audio nằm ngay dưới
                trên lane Audio, thấy được mà không cần rê vào đâu cả. */}
            {daTachTieng && !isSourceBar && laDu && (
              <DauNho
                vai="thuong"
                icon={<AudioLines />}
                data-clip-datach=""
                className={lopPhu(isSelected)}
                title={t('AUDIO DETACHED')}
              />
            )}

            {/* ĐỘ DÀI — và là cửa tắt vào bộ nhập điểm vào/ra bằng số. Cửa CHÍNH là mục «Type in and out points...»
                của menu (con số này chỉ là một mục tiêu 12×18px); con số ở lại vì nó trả lời «clip này dài bao nhiêu»
                trong một cái liếc, và người đã quen tay không nên mất đường tắt.
                THEO LUẬT «CHỈ HIỆN KHI RÊ CHUỘT / ĐANG CHỌN»: bề dài của clip đã được vẽ bằng chính BỀ RỘNG của thẻ,
                trên một cái thước có số ngay phía trên — con số ở đây là bản sao thứ hai, và là món tốn chỗ nhất
                trong nhóm phải. Nghỉ thì trong suốt; rê chuột / chọn thẻ thì hiện đủ và bấm được.
                `isProvisional` thì KHÔNG in: thanh chưa đo có `endTime = 0`, và một con số dựng ra để vẽ mà in như
                một phép đo là nói dối — chỗ ấy vùng dưới nói «SOURCE · MEASURING». */}
            {laDu && !isProvisional && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  openTimeEditor();
                }}
                onPointerDown={stopPress}
                data-clip-dodai=""
                className={`inline-flex h-control-micro min-w-0 shrink-0 items-center rounded-chip text-mono-sm text-brand-ink underline decoration-dotted underline-offset-2 cursor-pointer hover:text-ink ${lopPhu(isSelected)}`}
                title={t("Length {length}s. Click to type this clip's in and out points in the source.", {
                  length: duration.toFixed(2),
                })}
              >
                {formatDuration(duration)}
              </button>
            )}

            {/* ═══ TẮT TIẾNG CLIP ══════════════════════════════════════════════════════════════
                Nút này chỉ được tồn tại vì file ra THẬT SỰ câm theo nó (gate `check:cut:tachtieng`
                §1 khẳng định, có phép nghịch): `resolveClipAddIns` (mediaExportService.ts) dựng
                `addIns.muteSource` từ chính trường này; `buildCutArgs` (ffmpegArgs.ts) thêm `-an` ở
                đường COPY, `planAddIns` thêm `-an` ở đường LỌC và giữ `keepSource = sourceHasAudio &&
                !addIns.muteSource` để bed nhạc không kéo tiếng gốc trở lại qua `amix`.

                CON DẤU: `core/fingerprint.ts` có ô `segment.isMuted ? 'm' : ''`, nên bật/tắt nút
                này làm clip STALE và RENDER pass 2 cắt lại — không có ca «tắt tiếng xong app bảo
                file cũ còn khớp». (KHÔNG viết tên hàm con dấu ra đây: `check:cut:condau` §A đếm SỐ
                FILE nhắc tới nó; thẻ này không đọc con dấu, chỉ ghi trường mà con dấu băm.)

                BẬC «ĐỦ CHỮ» (300): bậc 150–300 chỉ còn tên + dấu + menu (xem `clipDoRong.ts`). Không
                mất chức năng — mục «Mute this clip» của menu `•••` và chuột phải có ở MỌI bề rộng.

                ĐI THEO TRẠNG THÁI: `lopPhu(segment.isMuted || isSelected)` — clip ĐÃ CÂM giữ cái loa
                gạch chéo thường trực (một trạng thái chỉ hiện khi rê chuột là bắt người dựng rê hết
                mọi thẻ mới biết thẻ nào câm); clip chưa câm thì nó chỉ hiện khi hover / chọn.

                ABSENT ON A CLIP WHOSE AUDIO WAS DETACHED (`!daTachTieng`, `docs/BAY-FAST-CUT.md`
                §C-48). That audio is no longer on the clip (`tiengTachSang`) — it lives on the audio
                lane, and its ONLY switch is the audio block's speaker (`data-audio-cam` in
                `KhoiAudio.tsx`). Keeping this button would mean two switches for one sound. To reattach
                the audio: ⌘Z or the Link button. */}
            {laDu && !isSourceBar && !isGroup && !daTachTieng && (
              <IconButton
                onClick={(e) => {
                  e.stopPropagation();
                  updateSegment(segment.id, { isMuted: !segment.isMuted });
                }}
                onPointerDown={stopPress}
                size="sm"
                /* Cùng hộp 20px / bo `chip` / glyph 12px với nút `•••` bên cạnh — hai nút đứng
                   chung một hàng thì phải cùng một cỡ, nếu không hàng tự cao lên theo cái to
                   nhất và ăn vào dải phim. */
                className={`${NUT_MICRO} hover:bg-danger-tint ${
                  segment.isMuted ? 'text-danger' : 'text-ink-soft hover:text-danger'
                } ${lopPhu(segment.isMuted || isSelected)}`}
                aria-label={
                  segment.isMuted
                    ? t('Unmute {tag}', { tag: segment.tag })
                    : t('Mute {tag}', { tag: segment.tag })
                }
                aria-pressed={segment.isMuted}
                title={
                  segment.isMuted
                    ? t('MUTED: this clip is written with -an, so the exported file has no audio at all. Click to bring its sound back.')
                    : t("Mute this clip: the exported file is written without the source audio (-an). Only this clip is affected.")
                }
              >
                {segment.isMuted ? <VolumeX /> : <Volume2 />}
              </IconButton>
            )}

            {/* ═══ NÚT `•••` — CỬA THỨ HAI VÀO ĐÚNG CÁI MENU CHUỘT PHẢI ═══════════
                KHÔNG dựng một menu thứ hai: `moMenuTuNut` đặt đúng `menuAt` mà `handleContextMenu` đặt, nên một mục
                thêm vào menu có mặt ở CẢ HAI cửa. Hai bản chép của cùng một danh sách hành động là hai bản sẽ lệch
                nhau.

                THƯỜNG TRỰC, và là món duy nhất trong nhóm phải luôn hiện trên một clip thường: nó là CỬA của mọi thứ
                đã lùi về sau con trỏ, và một cửa mà phải rê chuột mới thấy thì những thứ sau cửa ấy không còn đường
                tới ở lần đầu người ta đi tìm.

                Đứng từ bậc 150 (`Clip 02 ✓ … •••`, xem `clipDoRong.ts`) — dưới đó thẻ chỉ còn tên, và chuột phải vẫn
                mở được menu ở mọi bề rộng, kể cả trên một thẻ 6px. */}
            {showActions && (
              <IconButton
                onClick={moMenuTuNut}
                onPointerDown={stopPress}
                size="sm"
                className={`${NUT_MICRO} text-ink-soft hover:text-ink`}
                aria-label={t('More actions')}
                title={t('More actions')}
                data-clip-menu-nut=""
              >
                <MoreHorizontal />
              </IconButton>
            )}
          </div>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════════════════════════════
          VÙNG 2 — DẢI PHIM + HÀNG SÓNG
          ═════════════════════════════════════════════════════════════════════════════════════
          Chiếm TRỌN phần còn lại của thẻ, và không có một cái nút nào nằm trên nó. Hai thứ được phép ở đây, cả
          hai đều là HÌNH chứ không phải control: dải phim, và hàng sóng (chở dải sóng HOẶC dấu «tiếng đã dời
          đi»).

          MỘT CỘT FLEX, KHÔNG PHẢI MỘT MẶT PHẲNG CHỒNG LỚP: dải phim `flex-1`, hàng sóng `shrink-0` cao đúng
          `SONG_HANG_H_PX` — sóng nằm ở một hàng riêng ngay dưới ảnh, không đè lên thumbnail. Không một
          `absolute` nào bắc cầu giữa hai băng. Lý lẽ và phép chia đầy đủ ở khối `hangSongBat`.

          `-mx-1` GỠ ĐÚNG `px-1` CỦA THẺ: bốn pixel ấy là cho hàng chữ, không cho dải phim — các ô phải «không để
          gap» và «fill toàn bộ chiều cao», mà một dải thụt 4px mỗi mép thì mép clip là một vệt nền chứ không
          phải một khung hình. Tay nắm cắt tỉa neo vào hộp-ĐỆM nên vẫn nằm đúng chỗ, đè lên dải — `z-30` của
          chúng lo phần trên/dưới.

          `rounded-none` + `overflow-hidden`: ô đầu và ô cuối bị mép thẻ xén ngang, đúng như mọi filmstrip trong
          nghề, và hai góc dưới của thẻ không bị một cái ảnh vuông phá.

          Nền chọn (`bg-brand-tint`) nằm SAU dải phim (dải là ảnh đặc), nên trạng thái chọn không bao giờ phủ
          xanh lên thumbnail — hệ quả trực tiếp của việc tách hai vùng. */}
      <div data-clip-than={segment.id} className="relative -mx-1 flex min-h-0 flex-1 flex-col overflow-hidden rounded-none">
        {mocTrenThe.length > 0 && <div data-clip-moc-lane className="relative z-40 h-2 shrink-0 bg-sunken">
          {mocTrenThe.map(giay => <button key={giay} type="button" data-clip-moc-tick={giay}
            aria-label={`${t('Keyframe')} · ${giay.toFixed(2)}s`}
            title={`${t('Keyframe')} · ${giay.toFixed(2)}s`}
            className="absolute top-0 flex h-2 w-3 -translate-x-1/2 items-center justify-center focus-visible:outline focus-visible:outline-brand"
            style={{ left: `clamp(3px, ${(giay / duration) * 100}%, calc(100% - 3px))` }}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); setSelectedSegmentId(segment.id); useStore.getState().setCurrentTime(segment.timelineStart + giay); }}>
            <span className="size-1.5 rotate-45 rounded-nub bg-brand" />
          </button>)}
        </div>}
        {/* BĂNG TRÊN — ẢNH. `relative` vì dải phim, ô ảnh lẻ và dòng «SOURCE · MEASURING» đều
            neo tuyệt đối vào nó; `min-h-0` để flex được phép bóp nó chứ không để nội dung nội
            tại đẩy hàng sóng ra ngoài đáy thẻ. */}
        <div
          data-clip-anh=""
          className="relative min-h-0 flex-1 overflow-hidden"
          /* GIỮ KHUNG: dải phim (khối thường trong vùng này) là footage — lề trong đúng hai phần giữ. Con `absolute`
             (ô ảnh thanh nguồn, dòng «ĐANG ĐO») neo vào mép hộp đệm nên không dời. */
          style={coGiu ? { paddingLeft: giuDauPx, paddingRight: giuCuoiPx } : undefined}
        >
        {/* FILMSTRIP. Every hard part — zoom-driven sampling rate, binary steps, tile ceiling,
            single-lane queue, LRU cache, and above all WAITING FOR `seeked` (`docs/BAY-FAST-CUT.md`
            §C-46) — lives in `Filmstrip`/`thumbnailService`. Here there is only the contract: the
            CLIP's source (not the preview mirror), in/out points in the SOURCE (not
            `timelineStart`), the timeline scale, this area's height, and the viewport already
            converted to clip coordinates. */}
        {daiPhimBat && (
          <Filmstrip
            sourceUrl={thumbUrl}
            sourcePath={thumbPath}
            startTime={segment.startTime}
            endTime={segment.endTime}
            pixelsPerSecond={safePps}
            /* Thẻ có hàng thông tin ⇒ 62; thẻ hẹp hơn 70px không có hàng ấy ⇒ dải ăn trọn 86; và
               trừ tiếp 20px khi thẻ có HÀNG SÓNG (xem `daiCaoPx`/`hangSongBat`).
               Con số này cũng là thứ quyết định BỀ RỘNG MỤC TIÊU của một ô (`cao × tỉ lệ`), nên
               nó phải là chiều cao THẬT của băng ảnh, không phải một số tròn cho đẹp — sai ở đây
               là ô ảnh cao hơn hộp chứa rồi bị `overflow-hidden` xén ngầm, đúng cái bẫy mà
               `THUMB_H_PX` đã kể lại ở đầu file. */
            heightPx={daiCaoPx}
            aspectRatio={tiLeNguon}
            floorSec={thumbFloorSec}
            cuaSoTraiPx={coCuaSo ? viewLeftPx - leftPx - giuDauPx : undefined}
            cuaSoRongPx={coCuaSo ? viewWidthPx : undefined}
            className="rounded-none"
          />
        )}

        {showThumb && thumb && (
          <img
            src={thumb}
            alt=""
            aria-hidden
            /*
             * Ô ẢNH KHUNG ĐẦU — nhánh MỘT KHUNG, dành cho THANH NGUỒN (xem `daiPhimBat`). Các dòng log đều tên
             * «Close-up: …», nên mắt tìm bằng HÌNH nhanh hơn bằng chữ.
             *
             * Ô ĐỨNG THEO TỈ LỆ THẬT CỦA VIDEO, CẢ HAI CHIỀU (xem khối `thumbW`/`thumbH`), nên `object-cover` không
             * cắt gì ở MỌI tỉ lệ; `cover` chỉ là lưới an toàn cho khoảnh khắc probe chưa về mà ảnh cũ còn trong cache.
             *
             * `top: 50%` tìm giữa VÙNG NÀY chứ không giữa cả thẻ — chữ ở hàng riêng bên trên. `pointer-events-none`
             * để cú kéo, cú ⌘-click và menu chuột phải vẫn rơi vào thẻ chứ không vào ảnh.
             */
            style={{ left: THUMB_LEFT_PX, width: thumbW, height: thumbH, top: '50%', transform: 'translateY(-50%)' }}
            className="pointer-events-none absolute rounded-control bg-sunken object-cover"
          />
        )}

        {/* THANH CHƯA ĐO XONG. No in/out to print and no length to print: this bar's real duration
            has not come back from the probe yet, and 0:00:00 - 0:00:00 would read as a
            measurement. Neither word is a figure, so neither is mono: they are micro caps, and
            the token gives them the tracking that caps at this size cannot do without. */}
        {isProvisional && showLabels && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-center gap-2 px-4">
            <span className="truncate text-label-xs text-ink-soft">{t('SOURCE')}</span>
            <span className="shrink-0 text-label-xs text-brand-ink">{t('MEASURING')}</span>
          </div>
        )}

        </div>

        {/* ═══════════════════════════════════════════════════════════════════════════════════
            BĂNG DƯỚI — HÀNG SÓNG, một hàng riêng ngay dưới ảnh thumbnail
            ═══════════════════════════════════════════════════════════════════════════════════
            EM RUỘT của băng ảnh, KHÔNG phải một lớp phủ lên nó: hai băng lợp kín vùng và không đè (luật
            «filmstrip LUÔN là nội dung thị giác chính» và «không để thứ gì đè lên thumbnail»).

            NỀN `bg-sunken`, đục hẳn: phía sau hàng này không có khung hình nào, nên một nền trong suốt một phần
            chỉ để lọt màu nền thẻ (kể cả `bg-brand-tint` của thẻ đang chọn) vào sau hình sóng. `bg-sunken` là
            token «mặt lõm» — đây là một RÃNH dưới ảnh, không phải một mảng dán lên ảnh.

            `border-t border-hairline` là cái gạch chia hai băng — cùng lằn mà `HangDauAudio` dùng để chia hai vùng
            của khối audio. Nó KHÔNG ăn thêm chiều cao (`box-sizing: border-box` toàn app), tức 20 px vẫn là 20.

            `pointer-events-none` + `aria-hidden`: hàng này không bao giờ chặn một cú kéo, một cú tỉa hay một cú
            chuột phải, và không tới tai trình đọc màn hình như một dữ liệu nó không phải. §2 của
            `check:cut:theclip` (đếm control trong vùng) vì thế vẫn là 0. */}
        {hangSongBat && (
          <div
            aria-hidden="true"
            data-song-hang=""
            style={{ height: `${SONG_HANG_H_PX}px` }}
            className="pointer-events-none relative z-0 shrink-0 overflow-hidden border-t border-hairline bg-sunken"
          >
            {/* HỘP VẼ SÓNG PHỦ SÁT HAI MÉP (`inset-x-0`) — ĐIỀU KIỆN, KHÔNG PHẢI THÓI QUEN: phần
                thụt của hộp phải bằng `SONG_INSET_PX` (hiện 0), vì `mocTraiCot()` tính mốc pixel của
                cột k theo đúng con số ấy. Hai số lệch nhau là mọi cột lệch giờ — bẫy 1 ở đầu
                `core/song.ts`. */}
            <div
              className="absolute inset-x-0 inset-y-0 overflow-hidden"
              /* GIỮ KHUNG: hộp sóng là footage — thụt đúng hai phần giữ (`footagePx` là bề rộng `soCotSong` đã đo). */
              style={coGiu ? { left: giuDauPx, right: giuCuoiPx } : undefined}
            >
              {/* ═══ DẢI SÓNG ÂM CỦA CLIP ═════════════
                  KHÔNG VẼ GÌ KHI KHÔNG CÓ TIẾNG — `songTuChoi === 'khong-tieng'` là câu trả lời
                  CHẮC CHẮN của ffprobe, và một dải rỗng vẽ ra ở đó bị mắt đọc là «đoạn này im
                  lặng» chứ không phải «file này không có luồng âm thanh». Ở ca ấy `hangSongBat`
                  cũng false, nên thẻ KHÔNG mất 20 px cho một hàng không nói gì. */}
              {songBat && (
                <div data-song-clip={segment.id} className="absolute inset-0">
                  {/* CLIP CÂM ⇒ SÓNG XÁM (`cam`). Chính cái hình vẽ ra tiếng phải nói được là
                      tiếng ấy sẽ KHÔNG có trong file ra — nếu không thì một dải sóng đầy đặn trên
                      một clip câm là hình nói ngược với sự thật. Vẫn vẽ chứ không giấu: tiếng vẫn
                      nằm trong file nguồn, và người dựng cần thấy mình vừa tắt cái gì. */}
                  <SongVe
                    bh={songBaoHinh}
                    k0={songLat.k0}
                    k1={songLat.k1}
                    cam={segment.isMuted}
                    hong={songHong}
                  />
                </div>
              )}

              {/* ĐÃ TÁCH TIẾNG — CHỖ CỦA DẢI SÓNG, GIỜ LÀ MỘT CÂU TRẢ LỜI. Đúng cái hàng mà sóng vẫn nằm: mắt đã quen
                  tìm tiếng của clip ở đây, nên chỗ ấy phải nói được «tiếng đi đâu rồi» thay vì bỏ trống — một khoảng
                  trống chỉ nói «không có gì», và người dựng đọc nó là «app hỏng». Một nét ĐỨT mảnh giữa hàng: cùng ngôn
                  ngữ với mọi vạch đứt trong app («chỗ này rỗng có chủ ý»), và cố ý KHÔNG giống hình sóng nào. Trạng
                  thái đầy đủ là dấu nhỏ trong hàng thông tin và chính dải tiếng dưới lane Audio. */}
              {daTachTieng && !isSourceBar && (
                <div
                  data-song-tach={segment.id}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-hairline" />
                </div>
              )}
            </div>
          </div>
        )}

        {/* PHẦN GIỮ KHUNG (HM-FC-07) — hai ô ĐỨNG HÌNH ở hai đầu vùng dưới, nơi dải phim/sóng đã thụt vào. Gạch chéo 45°
            CÙNG KHUÔN clip tắt tiếng (một ý «đoạn này không có tiếng trong file ra» chỉ có một hình) + bông tuyết
            lucide («đứng hình», soi ở 16 px) khi ô đủ rộng. Là HÌNH, không là control: `pointer-events-none`, không
            nút — cú kéo, cú tỉa, menu chuột phải vẫn rơi vào thẻ. Bắc qua cả băng ảnh lẫn hàng sóng như dấu tắt tiếng. */}
        {coGiu && (
          <>
            {giuDauPx > 0 && (
              <div
                aria-hidden="true"
                data-giu-khung-vung="dau"
                className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex items-center justify-center overflow-hidden border-r border-hairline bg-sunken text-ink-soft"
                style={{ width: giuDauPx }}
              >
                {giuDauThumb && (
                  <img
                    src={giuDauThumb}
                    alt=""
                    aria-hidden
                    draggable={false}
                    data-giu-khung-anh="dau"
                    className="absolute inset-x-0 top-0 w-full object-cover opacity-80"
                    style={{ height: `${daiCaoPx}px` }}
                  />
                )}
                <div className="absolute inset-0" style={{ backgroundImage: GACH_GIU_KHUNG }} />
                {giuDauPx >= GIU_KHUNG_ICON_MIN_PX && (
                  <span className="relative z-10 flex size-5 items-center justify-center rounded-nub bg-surface/80 text-ink shadow-flat">
                    <Snowflake className="size-3.5" aria-hidden />
                  </span>
                )}
              </div>
            )}
            {giuCuoiPx > 0 && (
              <div
                aria-hidden="true"
                data-giu-khung-vung="cuoi"
                className="pointer-events-none absolute inset-y-0 right-0 z-[1] flex items-center justify-center overflow-hidden border-l border-hairline bg-sunken text-ink-soft"
                style={{ width: giuCuoiPx }}
              >
                {giuCuoiThumb && (
                  <img
                    src={giuCuoiThumb}
                    alt=""
                    aria-hidden
                    draggable={false}
                    data-giu-khung-anh="cuoi"
                    className="absolute inset-x-0 top-0 w-full object-cover opacity-80"
                    style={{ height: `${daiCaoPx}px` }}
                  />
                )}
                <div className="absolute inset-0" style={{ backgroundImage: GACH_GIU_KHUNG }} />
                {giuCuoiPx >= GIU_KHUNG_ICON_MIN_PX && (
                  <span className="relative z-10 flex size-5 items-center justify-center rounded-nub bg-surface/80 text-ink shadow-flat">
                    <Snowflake className="size-3.5" aria-hidden />
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/*
        The live cut point, while a handle is held.

        Not a nicety: at the default zoom a 60-second clip can be narrower than the 70 px the card needs before
        it prints any timecode at all, so without this the operator drags a trim handle with no number anywhere
        on screen — and the number is the entire content of the decision.

        It floats above the card so it is legible on a clip of any width, and its text is written by
        `paintTrim` with `textContent` rather than by React, so following the pointer costs no render.
      */}
      {(isTrimmingLeft || isTrimmingRight) && (
        /* THEO TAY (nết CapCut): bảng số đậu ở ĐÚNG MÉP đang kéo — `left-0` khi kéo mép trái, `right-0` khi kéo
           mép phải. Mép phải của thẻ được `paintTrim` vẽ lại theo con trỏ mỗi khung (`card.style.width`), nên
           bảng neo vào mép ấy là bảng đi theo tay mà không cần một phép đo toạ độ nào. */
        /* KẸP TRONG KHUNG NHÌN: `paintTrim` ghi `transform: translateX(...)` lên node này khi bảng
           sắp thò qua cột nhãn lane hoặc ra ngoài mép phải — bảng TRƯỢT (và tự lật sang bên kia
           mốc khi bên này hết chỗ), không bao giờ bị cắt chữ. Lý lẽ + số đo ở `paintTrim`. */
        <div
          ref={readoutBoxRef}
          data-cut-trim-readout={isTrimmingRight ? 'right' : 'left'}
          className={`pointer-events-none absolute bottom-full z-50 mb-2 whitespace-nowrap rounded-control border border-hairline bg-surface px-2 py-1 text-mono text-ink shadow-raised ${
            isTrimmingRight ? 'right-0' : 'left-0'
          }`}
        >
          <div ref={readoutRef}>
            {t('in {inTc}   out {outTc}   {duration}   {delta}', {
              inTc: formatTimecode(segment.startTime, 2),
              outTc: formatTimecode(segment.endTime, 2),
              duration: formatDuration(duration),
              delta: '+0.00s',
            })}
          </div>
        </div>
      )}

      {/*
        Why this clip's handles did not move: a row can begin after its master ends (a log for a longer shoot
        than the file loaded), and a handle on it would write a cut point the store must repair — silently
        turning a two-minute clip into a 0.2 s one pointing at the end of the wrong footage. Refusing is right;
        refusing in silence is not.
      */}
      {beyondSourceNotice && (
        <HopClip
          neoRef={cardRef}
          nhan={t('Not in this video')}
          onDong={() => setBeyondSourceNotice(false)}
        >
        <Card
          onClick={stopPress}
          onPointerDown={stopPress}
          /* All three of this card's popovers are one width, one padding and one line: 288 (`w-72`) is the 4 px grid
             step that holds the DEFAULT / COPY / EXACT track below, and the padding is <Card>'s own.
             The hairline is the one case section 4 of the design guide allows: these do not sit on the canvas — they
             hang off a clip and land on top of the white clips in the lanes below, where a shadow alone has white
             meeting white and no edge between them.
             ĐỊNH VỊ nằm ở `<HopClip>` (portal — `.cut-scroll` sẽ xén một hộp neo tại chỗ), không ở class. Ở lại đây
             đúng cái vốn là HÌNH của hộp: bề ngang, viền, bóng. */
          className="w-72 border border-hairline shadow-raised"
        >
          {/* The triangle is not decoration: the tint and the ink colour are the only other things
              marking this as a refusal, and a colour is not information. It is centred against the
              heading with `items-center`, not nudged onto its line with a margin. */}
          <div className="mb-3 flex items-center gap-2 text-title text-warn-ink">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            {t('Not in this video')}
          </div>
          <p className="text-body text-ink">
            {t('This clip starts at {start}, but {name} is only {length} long. There is no footage here to trim. Load the master this log was written for, or delete the row.', {
              start: formatTimecode(segment.startTime),
              // Tên + độ dài của nguồn CỦA CLIP: câu từ chối không được chỉ vào file preview.
              name: clipSourceName || t('the loaded video'),
              length: formatTimecode(clipSourceDuration),
            })}
          </p>
          <Toolbar className="mt-4 justify-end">
            <Button size="sm" className="text-label" onClick={() => setBeyondSourceNotice(false)}>
              {t('OK')}
            </Button>
          </Toolbar>
        </Card>
        </HopClip>
      )}

      {/* Arming a section header for export. Floats above the card, like the in/out editor, so it
          is readable on a clip too narrow to hold anything. */}
      {confirmGroupKeep && (
        <HopClip
          neoRef={cardRef}
          nhan={t('Export this section header?')}
          onDong={() => setConfirmGroupKeep(false)}
        >
        <Card
          onClick={stopPress}
          onPointerDown={stopPress}
          /* Same width and padding as the other two popovers — see the note on the first. */
          className="w-72 border border-hairline shadow-raised"
        >
          {/* Heading in ink with a red glyph, not red text: #F04438 is under 4.5:1 as type, so the
              danger colour lives in the icon and the button and never in something to be read. */}
          <div className="mb-3 flex items-center gap-2 text-title text-ink">
            <AlertTriangle className="size-4 shrink-0 text-danger" aria-hidden="true" />
            {t('Export this section header?')}
          </div>
          <p className="text-body text-ink">
            {t('It covers row(s) {rows}, which are exported as clips of their own. Keeping it writes that footage a second time, under its own filename.', {
              rows: segment.childRows?.join(', ') || '-',
            })}
          </p>
          <Toolbar className="mt-4 justify-end">
            <Button size="sm" className="text-label" onClick={() => setConfirmGroupKeep(false)}>
              {t('CANCEL')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              className="text-label"
              onClick={() => {
                toggleSegmentRetain(segment.id);
                setConfirmGroupKeep(false);
              }}
            >
              {t('KEEP ANYWAY')}
            </Button>
          </Toolbar>
        </Card>
        </HopClip>
      )}

      {/* Numeric in/out entry. Floats above the card so it stays usable on a narrow clip. */}
      {isEditingTimes && (
        <HopClip
          neoRef={cardRef}
          nhan={t('Source in / out')}
          onDong={() => setIsEditingTimes(false)}
        >
        <Card
          onClick={stopPress}
          onPointerDown={stopPress}
          /* 288 is the grid step that holds the segmented DEFAULT / COPY / EXACT track at the readable 11px with the
             two 32px inputs above — the same width and padding the other two popovers use. */
          className="w-72 border border-hairline shadow-raised"
        >
          <div className="mb-3 text-title text-ink">{t('Source in / out')}</div>
          <Toolbar>
            {/* Two DEFAULT-height inputs, 32px with the 12px padding that height carries, so the
                dash between them lands on their optical centre without being nudged there. */}
            <input
              value={inInput}
              onChange={(e) => setInInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTimes();
                if (e.key === 'Escape') setIsEditingTimes(false);
              }}
              aria-label={t('Source in-point')}
              className="h-control-md w-full rounded-control border border-hairline bg-surface px-3 text-mono text-ink"
              autoFocus
            />
            <span className="text-mono text-ink-soft">-</span>
            <input
              value={outInput}
              onChange={(e) => setOutInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTimes();
                if (e.key === 'Escape') setIsEditingTimes(false);
              }}
              aria-label={t('Source out-point')}
              className="h-control-md w-full rounded-control border border-hairline bg-surface px-3 text-mono text-ink"
            />
          </Toolbar>
          {timeError && (
            /* An error line carries a glyph as well as its colour, and the message itself is ink because #F04438 is
               under 4.5:1 as type — both guaranteed by <Callout tone="error">. The triangle replaces the primitive's
               default circle because it is the glyph this card uses for every other refusal. */
            <Callout tone="error" icon={<AlertTriangle />} className="mt-3">
              {timeError}
            </Callout>
          )}

          {/*
            The escape hatch the drift badge points at, and the only per-clip cut-mode control in the app: flip the
            rows that drift by a second to precise instead of re-encoding the whole batch. It lives beside the
            numeric in/out because that is where an operator already is when a cut point has to be exact.
          */}
          {!isProvisional && !isGroup && (
            /* 16px above and below, because these are two sections inside one card and not two groups. NO
               `border-t`: the popover's outer hairline is an argument about its EDGE (it lands on white clips with no
               scrim — see the note on the shell) and says nothing about ruling its inside. */
            <div className="mt-4 pt-4">
              <Field
                label={t('How this clip is cut')}
                /* The measurement belongs to the control it sits under, which is exactly what a
                   Field hint is — 4px below it, not 8. The warn ink is the only thing this one
                   overrides; the size and the grey line-height come from the primitive. */
                hint={
                  driftSec >= DRIFT_WARN_SEC ? (
                    <span className="text-warn-ink">
                      {t('Measured: a copy of this clip starts {drift}s early.', {
                        drift: driftSec.toFixed(2),
                      })}
                    </span>
                  ) : undefined
                }
              >
                {/*
                  `<SegmentedControl>` của primitive, không dựng lại tại chỗ: một chuẩn thị giác DUY NHẤT chỉ tồn tại được
                  khi nó có một chỗ để đổi. Tuỳ chọn đầu mang nghĩa «theo thiết lập của cả lô» — `setSegmentCutMode(null)`
                  — nên phép quy đổi `'default' ⇄ null` đặt ngay trong JSX: store nhận đúng `null`, không có sentinel nào
                  rò ra ngoài file này.
                */}
                <SegmentedControl<'default' | 'copy' | 'precise'>
                  fullWidth
                  className="text-label"
                  value={segment.cutMode ?? 'default'}
                  onChange={(v) => setSegmentCutMode(segment.id, v === 'default' ? null : v)}
                  options={[
                    {
                      value: 'default',
                      label: t('DEFAULT'),
                      title: t('Use the batch setting in the render dialog.'),
                    },
                    {
                      value: 'copy',
                      label: t('COPY'),
                      title: t('Lossless and fast, but the cut can only begin on a keyframe, so it may open slightly early.'),
                    },
                    {
                      value: 'precise',
                      label: t('EXACT'),
                      title: t('Re-encodes this clip only, so the in-point is exact. Slower, and quality drops slightly.'),
                    },
                  ]}
                />
              </Field>
            </div>
          )}

          <Toolbar className="mt-4 justify-end">
            <Button size="sm" className="text-label" onClick={() => setIsEditingTimes(false)}>
              {t('CANCEL')}
            </Button>
            <Button variant="primary" size="sm" className="text-label" onClick={commitTimes}>
              {t('APPLY TRIM')}
            </Button>
          </Toolbar>
        </Card>
        </HopClip>
      )}

      {/*
        BẢNG MÀU CỦA CHUỘT PHẢI — đặt cuối thân card, sau mọi lớp, vì nó đi qua portal ra `body`
        nên vị trí trong cây JSX chỉ còn là chuyện đọc mã.
      */}
      {/* Chuột phải lên MASTER không phải bảng màu (master trắng, không tô) mà là lối «dùng trọn video» — biến
          thanh thành một clip nguyên không phải kéo mép 1 px rồi kéo lại. */}
      {menuAt && isSourceBar && (
        <ContextMenu
          x={menuAt.x}
          y={menuAt.y}
          label={t('MASTER')}
          onDismiss={() => setMenuAt(null)}
        >
          <ContextMenuItem
            data-promote-master=""
            onSelect={() => {
              promoteSourceBar(segment.id);
              setMenuAt(null);
            }}
          >
            <Film className="size-3.5 text-brand" /> {t('Use the whole video as one clip')}
          </ContextMenuItem>
        </ContextMenu>
      )}
      {menuAt && !isSourceBar && (
        <ContextMenu
          x={menuAt.x}
          y={menuAt.y}
          label={t('CLIP COLOUR')}
          onDismiss={() => setMenuAt(null)}
        >
          {/* CỬA CỐ Ý vào bộ nhập điểm vào/ra. Con số độ dài trên thẻ là một mục tiêu 12×18 px (<1% diện tích thẻ)
              sát tay nắm cắt tỉa: làm cửa duy nhất thì nó vừa KHÓ TÌM khi cần, vừa TỰ HIỆN RA khi không cần. Chuột
              phải là chỗ mọi hành động có chủ ý của thẻ này đã ở sẵn. Con số vẫn bấm được — không lấy đi đường tắt
              của người đã quen tay. */}
          {/* ĐỔI TÊN — cửa thứ hai của đổi-tên-tại-chỗ, cho người chưa quen nhấp đôi.
              Đứng ĐẦU menu, và vì nó là hành động vô hại nhất ở đây. Nó chỉ mở
              được ô gõ khi thẻ CÓ hàng thông tin (`showLabels`): dưới 70px không có chỗ nào để
              đặt một cái `<input>`, và một mục menu bật ra rồi không thấy gì xảy ra tệ hơn là một
              mục menu vắng mặt. Ở bề rộng ấy thanh bên phải (inspector) vẫn đổi tên được. */}
          {showLabels && !isProvisional && (
            <ContextMenuItem
              data-rename-clip=""
              aria-label={t('Rename {tag}', { tag: segment.tag })}
              onSelect={() => {
                setIsEditingTag(true);
                setMenuAt(null);
              }}
            >
              <Edit3 className="size-3.5 text-brand" /> {t('Rename this step')}
            </ContextMenuItem>
          )}
          {!isProvisional && !isGroup && (
            <>
              <ContextMenuItem
                data-open-time-editor=""
                onSelect={() => {
                  openTimeEditor();
                  setMenuAt(null);
                }}
              >
                <Clock className="size-3.5 text-brand" /> {t('Type in and out points...')}
              </ContextMenuItem>
              {/* ═══ TIẾNG CỦA CLIP — hai việc RIÊNG, và chúng phải riêng ═════════════════════════════
                  TẮT TIẾNG là bỏ hẳn tiếng khỏi file ra; TÁCH là giữ nguyên tiếng nhưng cho nó ra một dải riêng để còn
                  chỉnh (CapCut cũng để hai mục cạnh nhau). Một nút «xử lý âm thanh» làm cả hai buộc người dựng đoán xem
                  nó vừa làm cái nào. Chỗ đứng là menu chuột phải, không phải thêm một nút trên thẻ: hàng thông tin đã
                  chật, và chuột phải là chỗ mọi hành động có chủ ý của thẻ này đã ở sẵn.

                  ═══ `!daTachTieng` — THE SECOND DOOR OF THE SAME FLAG, SO IT CLOSES WITH THE FIRST ═══
                  The info-row speaker is absent on a detached clip; keeping this menu item would still let a stray
                  click reach a detached clip's `isMuted` (`docs/BAY-FAST-CUT.md` §C-48 — full reasoning where the
                  speaker is rendered). The audio block's MUTE button acts on `music.isMuted` of the lane that holds
                  the sound, so it is the right switch. */}
              {!daTachTieng && (
                <ContextMenuItem
                  data-mute-clip=""
                  onSelect={() => {
                    updateSegment(segment.id, { isMuted: !segment.isMuted });
                    setMenuAt(null);
                  }}
                >
                  {segment.isMuted ? (
                    <Volume2 className="size-3.5 text-brand" />
                  ) : (
                    <VolumeX className="size-3.5 text-brand" />
                  )}{' '}
                  {segment.isMuted ? t('Unmute this clip') : t('Mute this clip')}
                </ContextMenuItem>
              )}
              <ContextMenuItem
                data-tach-am-thanh=""
                onSelect={() => {
                  tachAmThanh(segment.id);
                  setMenuAt(null);
                }}
              >
                <AudioLines className="size-3.5 text-brand" /> {t('Detach audio')}
              </ContextMenuItem>
              <div className="my-1 h-px bg-hairline" />
            </>
          )}
          <div className="px-2 pt-1 pb-1.5 text-label-xs text-ink-mute">
            {t('CLIP COLOUR')}
          </div>
          {/* TÁM Ô VUÔNG TRÊN MỘT LƯỚI, KHÔNG PHẢI TÁM DÒNG CHỮ: mắt chọn màu bằng MÀU, và tám
              dòng «Xanh dương / Xanh ngọc / …» là bắt người ta đọc tên của chính thứ đang nhìn
              thấy. Tên vẫn còn, ở `title` + `aria-label`, nên bàn phím và trình đọc màn hình không
              mất gì. `h-7` = 28px, đúng chiều cao control nhỏ của bảng token. */}
          <div className="grid grid-cols-4 gap-1 px-1 pb-1">
            {CLIP_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                data-menu-item=""
                title={t(c.name)}
                aria-label={t(c.name)}
                aria-pressed={segment.color === c.hex}
                onClick={() => {
                  setSegmentColor(segment.id, c.hex);
                  setMenuAt(null);
                }}
                className={`h-7 rounded-control transition-transform hover:scale-105 ${
                  segment.color === c.hex ? 'ring-2 ring-brand ring-offset-2 ring-offset-surface' : ''
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
          <ContextMenuItem
            onSelect={() => {
              setSegmentColor(segment.id, null);
              setMenuAt(null);
            }}
          >
            <Ban className="size-3.5 text-ink-mute" /> {t('No colour')}
          </ContextMenuItem>

          {/* ═══ XOÁ — CUỐI MENU, KIỂU PHÁ HUỶ ═══════════════════════════════════
              Không có nút thùng rác trên thân thẻ (không để hàng loạt icon trực tiếp trên clip; info bar chỉ giữ
              mute + menu). Xoá ở đây, ở phím Delete, và ở nút DELETE của thanh công cụ timeline.

              ĐỎ Ở ĐÂU: cái GLYPH, không phải cái CHỮ. `docs/LUAT-GIAO-DIEN.md` §Đ — #F04438 dưới 4.5:1 khi làm chữ,
              nên màu phá huỷ sống trong icon và trong nút, không bao giờ trong thứ phải đọc. Vạch ngăn ở trên để nó
              không dính vào hàng chọn màu — không ai muốn trượt tay từ «không màu» xuống «xoá clip».

              KHÔNG có mục này trong menu của THANH NGUỒN (nhánh `isSourceBar` ở trên): xoá một thanh nguồn là một
              câu hỏi khác («gỡ nguồn khỏi dự án?»), và store cố ý không cho `deleteSegment` mang nghĩa ấy. */}
          <div className="my-1 h-px bg-hairline" />
          {/* VÙNG CHỌN NHIỀU THÌ MỤC NÀY NÓI VỀ CẢ VÙNG — cùng nếp tám ô màu ngay trên (`setSegmentColor` đổi màu
              cả vùng chọn). Chuột phải lên clip NGOÀI vùng chọn vẫn chỉ xoá mình nó: `handleContextMenu` đã
              `setSelectedSegmentId` trước, nên `soDangChon` về 1. Nhãn ghép từ khoá `Delete clips` đã có (không
              khai khoá mới) và in SỐ, để mục menu nói đúng cái nó sắp làm trước khi bấm. */}
          <ContextMenuItem
            data-delete-clip=""
            aria-label={
              soDangChon > 1
                ? `${t('Delete clips')} (${soDangChon})`
                : t('Remove {tag} from the timeline', { tag: segment.tag })
            }
            onSelect={() => {
              if (soDangChon > 1) xoaVungChon();
              else deleteSegment(segment.id);
              setMenuAt(null);
            }}
          >
            <Trash2 className="size-3.5 text-danger" />{' '}
            {soDangChon > 1
              ? `${t('Delete clips')} (${soDangChon})`
              : t('Remove this clip from the timeline')}
          </ContextMenuItem>
        </ContextMenu>
      )}
    </div>
  );
};

/**
 * Memoised because the track renders one of these per CSV row. Props are the clip itself (a new object
 * only when that clip changes), its index and the zoom scale, so an edit to one clip re-renders exactly
 * one card.
 */
export const SegmentCard = React.memo(SegmentCardImpl);
SegmentCard.displayName = 'SegmentCard';
