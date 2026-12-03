import { BienDoiVideo } from './BienDoiVideo';
/**
 * The source preview.
 *
 * Invariants this file keeps:
 *
 * 1. Only `Number.isFinite` may adopt a duration. Fragmented MP4s (`-movflags frag_keyframe+empty_moov`,
 *    OBS, piped concat) report `<video>.duration === Infinity`; in the store that makes the Timeline ask
 *    for `Math.ceil(Infinity / 15)` ruler ticks and the tab dies with `RangeError: Invalid array length`.
 *    An unusable duration is reported, never swallowed.
 *
 * 2. Every failure path ends in a message the operator can read. Without that a ProRes / DNxHR / 10-bit
 *    master the webview refuses shows a black stage, a `0:00:00` clock and STATUS: READY.
 *
 * 3. The framing bar is PREVIEW ONLY. Cutting is `ffmpeg -c copy` on the source's own geometry, so no
 *    control in that bar changes a delivered pixel. It defaults to 9:16 (the studio shoots vertical);
 *    SOURCE shows a landscape master at its real shape.
 *
 * 4. NOTHING in this file reaches an exported pixel: it owns framing, transport and preview volume. It
 *    COMPOSITES the timeline's overlay lane onto the preview but never writes an overlay.
 *
 * 5. This component owns NO keyboard shortcuts. `useKeyboardShortcuts` is the one listener and it stands
 *    down behind open dialogs; a window `keydown` here would double-handle Space and the arrows.
 *
 * 6. WebKit (the desktop shell) does NOT paint the first frame from `preload="metadata"`: it stops at
 *    `readyState 1` with nothing decoded, and at load the seek effect has nothing to move, so the stage
 *    would stay black until PLAY. The element is primed with one explicit seek when metadata lands
 *    (`primeFirstFrame`), and the stage says what it is doing until a frame actually exists.
 */

import { giayTrongBroll, rateCuaClip } from '../core/tocDo';
import { moNhip } from '../../lib/nhipKhiHien';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import {
  Crop,
  FileVideo,
  Film,
  ListVideo,
  Monitor,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Smartphone,
  Square,
  TriangleAlert,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Button,
  Callout,
  Card,
  Chip,
  Divider,
  IconButton,
  InfoDot,
  SegmentedControl,
  Toolbar,
} from './ui';
import { useStore } from '../store/useStore';
import { clipXemThuAt, displayDuration, exportableSegmentAt, segmentAtTimeline, segmentDuration } from '../core/segmentQueries';
import { exactTimelineDuration, giayNguonTaiThuoc } from '../core/segmentQueries';
import type { VideoSegment } from '../types';
/* Map timeline↔source PHẢI biết nguồn: bản mù `sourceId` đẩy đầu đọc ngược về nguồn 1 và khoá người
   dựng ở đó. Hàm thuần ở file riêng để `check:cut:player` nghiệm đúng hàm component này chạy. */
import {
  autoAdvanceDecision,
  locateTimeline,
  previewKeyOf,
  previewSeekTarget,
  publishTimelineTarget,
  renderPreviewAdvance,
  renderPreviewOrderOf,
  renderPreviewPublishGate,
  renderPreviewUpcomingSwitch,
  upcomingJump,
  upcomingSourceSwitch,
} from '../store/timeMap';
import type { UpcomingJump } from '../store/timeMap';
/* XEM NHƯ FILE RA: danh sách phát của chế độ trích THẲNG từ buildExportPlan — cùng một
   nguồn sự thật với nút BẮT ĐẦU RENDER, không chép tay luật retained/past-end/gộp ở đây. */
import { buildExportPlan } from '../services/mediaExportService';
/* LỚP XEM THỬ CÓ MÀU: núm sáng/màu/làm mịn da phải hiện trên video ở canvas, không chỉ trên
   thumbnail. Phép quyết định có bật hay không (`thongSoXemThu`) và shader nằm ở file riêng, để file
   này chỉ ĐIỀU KHIỂN phát và để gate nghiệm được công tắc mà không cần GPU. */
import { VeMatNaLop } from './matNaLop';
import { VeCheTuDo } from './veCheTuDo';
import { VeCheNguoi } from './veCheNguoi';
import { TayNamMatNaTuDo } from './TayNamMatNaTuDo';
import { ChamDiemVat } from './ChamDiemVat';
import { useTachNguoi } from '../store/tachNguoi';
import { MauBroll } from './mauBroll';
/* SCOPE-FC: bảng scope CHUNG gắn vào khung xem — nút + cột phải sân khấu; phần chụp khung ở file riêng. */
import { BangScopeKhungXem, DemCotScope, NutScopeKhungXem, baoKhungXemVeLai } from './ScopeKhungXem';
import type { KhungScope, LyDoGiuScope } from './ScopeKhungXem';

/** Canvas + lớp màu DÙNG CHUNG cho mọi lượt mount của VideoPlayer — xem ghi chú ở effect lớp màu. */
const canvasMauChung: HTMLCanvasElement =
  typeof document !== 'undefined' ? document.createElement('canvas') : (null as unknown as HTMLCanvasElement);
if (canvasMauChung) {
  canvasMauChung.setAttribute('data-xemthu-mau', ''); // selector của gate `check:cut:stage`
  canvasMauChung.setAttribute('aria-hidden', 'true');
  /* Nghe mất context NGAY Ở TẦNG MODULE: canvas này sống cả khi VideoPlayer unmount (đang ở Retouch,
     máy ngủ/thức, WebKit thu hồi context) — lúc ấy effect lớp màu không mount nên không ai
     `preventDefault()` và context không bao giờ được khôi phục. Listener của effect lo phần ref + dựng lại. */
  canvasMauChung.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lopMauChung?.lop.huy(false);
    lopMauChung = null;
  });
}
let lopMauChung: { lop: LopXemThuMau } | null = null;
/** MauBroll dùng chung — cùng lý do (context thứ hai của mỗi lượt quay lại). */
let mauBrollChung: MauBroll | null = null;
import { LopXemThuMau, lopXemThuTaiGiay, napCubeTheoId, thongSoXemThu } from './xemThuMau';
import type { CubeDaDoc, ThongSoXemThu } from './xemThuMau';
/* Núm ĐANG KÉO đè lên clip trong store trước khi hỏi `thongSoXemThu` — xem `xemThuTay.ts`. */
import { apNumDangKeo, useNumDangKeo } from './xemThuTay';
import { sourceOf } from '../store/sources';
import type { SourceEntry } from '../store/sources';
/* Hai <video> xen kẽ — khe nào giữ URL nào là hàm thuần ở file riêng. */
import { EMPTY_SLOTS, deriveSlots, otherSlot } from './videoSlots';
import type { SlotIndex, VideoSlots } from './videoSlots';
// §P-5 of `docs/BAY-CHUNG.md`: `position: fixed` does not escape an ancestor's `zoom`.
// Shift+Plus/Shift+Minus set `zoom` on :root — getBoundingClientRect/clientX return ZOOMED
// coordinates while style px are LAYOUT pixels; mixing the two without dividing by uiZoomOf
// offsets every stage click by exactly the zoom factor. Same division as Timeline/SegmentCard.
import { uiZoomOf } from './Timeline/laneMetrics';
// Luật giao nhau add-in: alpha «sẽ ship» của vòng vẽ phải cùng luật với exporter.
import { exportWindowsOf, isInsideExportWindows } from '../core/addInCoverage';
/* PHÁT QUA ĐUÔI HÌNH: hết hình mà add-in còn xa ⇒ máy đuôi, không `done`. Phần thuần ở file riêng
   để gate hỏi được ở node; phần đồng hồ/rAF nằm dưới, cạnh `playheadEchoRef`. */
import { giayDuoi, quyetDinhHetHinh } from '../core/phatDuoi';
/* GIỮ KHUNG (HM-FC-07): phần giữ im tiếng và hình đứng — cùng số `giuKhung` mà file ra đọc. */
import { coGiuKhung, giayGiuCuoi, giayGiuDau } from '../core/giuKhung';
import { doDaiFootageTrenThuoc, vungGiuTai } from '../core/segmentQueries';
/* ĐƯỜNG TỐC ĐỘ (HM-FC-08): tốc độ thẻ phát theo vị trí trên đường; clip không ramp ⇒ đúng `rateCuaClip`. */
import { giayThuocTaiNguon, tocDoDauClip, tocDoDuoiClip, tocDoPhatGiu } from '../core/segmentQueries';
import type { VungGiu } from '../core/segmentQueries';
import { formatSecondsToTimecode } from '../services/csvService';
import { mocNhac } from '../core/nhacMoc';
/* ÂM LƯỢNG TIẾNG GỐC CỦA CLIP: preview đọc ĐÚNG hàm mà con dấu và argv đọc — `amLuongCuaClip` —
   nên «nghe thử» và «file ra» không thể lệch nhau một cách âm thầm. */
import { amLuongCuaClip } from '../core/fingerprint';
/* GAIN TRÊN 100 %: mức mong muốn chia làm hai tầng; thẻ media giữ phần ≤ 1 (luật câm/mở tiếng
   KHÔNG đổi), `GainNode` mang phần dư. Mức ≤ 100 % ⇒ boost = 1 ⇒ không `AudioContext` nào được dựng. */
import { chiaGain, sourceFadeGain } from '../core/khuechDai';
import { datKhuechDai, retainAmplifier } from '../services/khuechDaiService';
import { prepareSourceAudio, syncSourceAudio, retainSourceAudio, sourceAudioEnabled, sourceAudioReady, sourceAudioRequestSupported, sourceAudioSapNhan, datDauRaPhat, type PcmAudioRequest } from '../services/sourceAudioPcm';
import type { MusicTrack, OverlayItem, PreviewFraming, VideoAspectRatio, VideoFitMode } from '../types';
import { clipConTiengGoc, doToiFadeHinh, hinhCoFade } from '../types';
import { laMatNaChuoi, matNaCuaClip, sigmaFeather, veHinhMatNa } from '../core/matNa';
import {
  CORNER_HANDLES,
  CO_TAY_NAM,
  DAI_THANH_MEP,
  DAY_BAT_MEP,
  DAY_THANH_MEP,
  EDGE_HANDLES,
  DEFAULT_IMAGE_HEIGHT_PERCENT,
  REFERENCE_FRAME_HEIGHT,
  ROTATE_HANDLE_GAP,
  angleDeg,
  captionBlockHeight,
  captionFontCss,
  captionInkBleed,
  captionLines,
  captionPad,
  captionStyleOf,
  distance,
  dragPosition,
  estimateTextWidth,
  hitTestBoxes,
  isOverlayVisibleAt,
  overlayBox,
  coNhinThayDoi1,
  imageHeightCeiling,
  laKhungHinh,
  resizeAnchored,
  rotateHandleBelow,
  rotateHandlePoint,
  rotationFromDrag,
  rotationOf,
  scaledStrokeWidth,
  stageFontSize,
  boTriChuStage,
  keoBeRongHop,
  stageHandlePoint,
} from './overlayStage';
import { coMoc, giaTriKenh } from '../core/duongCong';
import { NGUONG_BAT_HIT_PX, giongKhung, type DuongGiong } from './giongKhung';
import { kichThuocKhungHinh, laCoDong, lenDoi2 } from '../core/coKhungHinh';
import { heSoCoChu } from '../core/coChu';
import { lopPhuHienThi, nhacNgheDuoc, trackCam, trackKhoa } from '../core/track';
import { thuTuLopPhu } from '../core/thuTuLop';
import { hoaTronCua } from '../core/hoaTron';
import { amLuongXemThuBroll } from '../core/tiengBroll';
import { TangHoaTron } from './tangHoaTron';
import { manChuyenCanhTai, xemThuDuoc } from '../core/chuyenCanh';
import { moiNoiCuaNhom } from './Timeline/moiNoi';
import { drawnEnd } from './Timeline/snapping';
import type { OverlayBox, Rect, ResizeHandle } from './overlayStage';
/* Mã VẼ caption dùng chung với rasteriser — xem đầu file captionPaint.ts. */
import { paintCaption } from './captionPaint';
import { khoiPhuDeXuatDuoc, khoiTaiGiay } from '../core/phuDeLane';
import { fontCssPhuDe, tiLeKhungPhuDe, cuePhuDeTaiGiay, hinhHocPhuDe, kieuChuPhuDe, veTheoTuPhuDe } from '../services/phuDeSanKhau';
import { kieuHieuDung, MAC_DINH_KIEU_PHU_DE } from '../services/phuDeService';
import { getLang, translate, useT } from '../../lib/i18n';
import { storeNotice } from '../store/noticeBridge';
import { NHIP_DOC_MS, SO_BED } from '../services/bedChanDoan';
import { urlGiongSach } from '../core/giongSach';
// `chuStageCua`: chữ thật hoặc placeholder «Nhập chữ» — cùng nguồn với `overlayBox` (khung chọn).
import { chuStageCua } from './overlayStage';
/* BẢN DỰNG SẴN CỦA CLIP RAMP (26/09): khung xem phát clip có đường tốc độ ở 1× trên file đã retime — xem đầu file dịch vụ. */
import { TIEN_TO_BAN_DUNG, dangKyBanDung, dongBoBanDung, phatQuaBanDung, phienBanDung } from '../services/banDungRamp';

/** Clip + nguồn MÀ KHUNG XEM PHÁT (clip ramp có bản dựng sẵn ⇒ clip 1× của nguồn ảo). Mọi phép ánh xạ thẻ ↔ thước, khe rỗi,
 *  mối nối đi qua đây; phép theo NGUỒN THẬT (xuất, PCM, mặt nạ, câm/fade theo thước) đọc thẳng store. */
const phatCua = (st: { segments: VideoSegment[]; sources: SourceEntry[] }) => phatQuaBanDung(st.segments, st.sources);

/**
 * How the preview box is shaped. `source` uses the loaded file's real dimensions; the four ratios
 * letterbox the picture into a frame the operator can judge a delivery against.
 */
/* Kiểu sống ở `../types` vì store và `projectSchema` cũng gọi tên nó (khung xem trước đi vào file
   dự án). Tái xuất ở đây cho các chỗ đang import. */
export type { PreviewFraming };

const FRAMING_RATIO: Record<VideoAspectRatio, number> = {
  '9:16': 9 / 16,
  '16:9': 16 / 9,
  '1:1': 1,
  '4:5': 4 / 5,
};

const FRAMING_OPTIONS: { id: PreviewFraming; label: string; Icon: LucideIcon }[] = [
  { id: 'source', label: 'SOURCE', Icon: Film },
  { id: '9:16', label: '9:16', Icon: Smartphone },
  { id: '16:9', label: '16:9', Icon: Monitor },
  { id: '1:1', label: '1:1', Icon: Square },
  { id: '4:5', label: '4:5', Icon: Crop },
];

/**
 * The modern slider skin, as classes only.
 *
 * PURELY COSMETIC. `<input type="range">` cannot be skinned by a wrapper and the design system has no
 * slider primitive, so the vendor pseudo-elements are addressed through Tailwind arbitrary variants.
 * Track `bg-sunken`, fill painted by `sliderFill` below, thumb = the white disc with a hairline.
 * Nothing here touches `value`, `onChange`, `min`, `max` or `step`.
 *
 * THE THUMB TAKES `shadow-flat`, NOT `shadow-resting`: `resting` is a 32px pool pushed 14px down, which
 * on a 14px disc over a 6px track reads as a grey smudge trailing the handle. `flat` is the tier for
 * dense controls (under ~40px). The hairline stays: white-on-`sunken` is 1.07:1, so the border is the
 * only thing that makes the handle findable.
 */
const SLIDER_CLASS =
  'h-1.5 cursor-pointer appearance-none rounded-control ' +
  '[&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-control ' +
  '[&::-webkit-slider-runnable-track]:bg-transparent ' +
  '[&::-webkit-slider-thumb]:-mt-1 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 ' +
  '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-control ' +
  '[&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-hairline ' +
  '[&::-webkit-slider-thumb]:bg-surface [&::-webkit-slider-thumb]:shadow-flat ' +
  '[&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-control [&::-moz-range-track]:bg-transparent ' +
  '[&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-control ' +
  '[&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-hairline [&::-moz-range-thumb]:bg-surface';

/** Blue up to `percent`, sunken grey after it. Display only — it reads the value, never writes it. */
function sliderFill(percent: number): React.CSSProperties {
  const p = clamp(percent, 0, 100);
  return {
    background: `linear-gradient(to right, var(--color-brand) 0%, var(--color-brand) ${p}%, var(--color-sunken) ${p}%, var(--color-sunken) 100%)`,
  };
}

/**
 * How an image overlay is sized, in percentages of the picture.
 *
 * Contract with the exporter: what is previewed is what is burned in. Both ends call ONE function
 * (`kichThuocKhungHinh`, core/coKhungHinh.ts) whose width ceiling depends on the overlay's size-rule
 * generation — this file carries no copy.
 */
const OVERLAY_HEIGHT_PERCENT = DEFAULT_IMAGE_HEIGHT_PERCENT;

/**
 * ẢNH OVERLAY ĐÃ GIẢI MÃ XONG — sổ riêng, vì `complete` KHÔNG trả lời câu hỏi ấy.
 *
 * `complete` chỉ nói «đã tải hết byte». WebKit (webview của bản desktop) giải mã ảnh BẤT ĐỒNG BỘ:
 * một `drawImage` ngay sau `load` có thể lấy được một bitmap còn dở — vệt ngang, nửa ảnh, hoặc
 * không gì cả — và vì vòng vẽ NGỦ ngay sau đó (xem `treo`), cái khung dở ấy đứng nguyên trên
 * stage tới khi có một cú bấm. `HTMLImageElement.decode()` là lời hứa duy nhất nói «đã có bitmap»;
 * webview/jsdom nào không có nó thì rơi về hợp đồng cũ (`complete`), không mất gì so với trước.
 *
 * WeakSet chứ không phải cờ trên chính element: không thêm một trường lạ vào DOM node, và ảnh bị
 * `imageCacheRef` bỏ đi thì mục ở đây tự biến mất theo.
 */
const anhDaGiaiMa = new WeakSet<HTMLImageElement>();

/**
 * THẺ <video> ẨN CHO MỘT ĐOẠN B-ROLL — tạo một lần, dùng lại mãi.
 *
 * `muted = true` lúc sinh là hợp đồng với exporter: lớp chưa bật tiếng (`tiengBroll` vắng) thì `planAddIns`
 * chỉ lấy nhánh `:v`, nên phát tiếng ở đây là cho nghe một thứ file ra không có. Lớp BẬT tiếng (HM-FC-27) thì
 * vòng vẽ mở tiếng + đặt âm lượng mỗi khung qua `amLuongXemThuBroll` — cùng phép với file ra.
 *
 * `playsInline` để WebKit không nhảy trình phát toàn màn hình khi `play()` được gọi.
 */
export function theBrollCho(
  cache: Map<string, HTMLVideoElement>,
  /** Khoá là ID CỦA LỚP PHỦ, không phải đường dẫn — xem `brollCacheRef` để biết vì sao. */
  id: string,
  url: string,
  danhThuc: () => void,
): HTMLVideoElement {
  const san = cache.get(id);
  // Cùng lớp phủ nhưng người dựng vừa đổi file: dùng lại thẻ, chỉ đổi `src`.
  if (san) {
    if (san.getAttribute('src') !== url) san.src = url;
    return san;
  }
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  /* KHÔNG đặt `crossOrigin` — cố ý. `crossOrigin='anonymous'` biến một phản hồi thiếu header CORS thành
     một cú NẠP HỎNG (B-roll không hiện gì). Bỏ nó thì cái có thể mất là `getImageData` trên canvas lớp
     phủ (canvas «nhuộm»); trên bản cài thì không mất: `asset://` gửi `Access-Control-Allow-Origin:
     tauri://localhost` và WKWebView không nhuộm canvas (kịch bản `.app` `?kichban=fc2` đọc
     `getImageData` ngay sau khi vẽ B-roll). Đường ẢNH overlay cũng không đặt cờ này. */
  // Cả hai đều cần: `loadeddata` cho khung đầu tiên, `seeked` cho mọi lần tua khi ĐANG DỪNG —
  // vòng vẽ ngủ ngay sau khung hiện tại, nên không ai đánh thức thì khung mới tua tới sẽ chỉ hiện
  // ra ở lần bấm kế tiếp. Cùng bẫy mà `ganNhanDaGiaiMa` đã trả giá cho ảnh.
  el.onloadeddata = danhThuc;
  el.onseeked = danhThuc;
  /* KHUNG ĐÃ TRÌNH — `requestVideoFrameCallback` (gate `check:cut:fc2:app`).
   *
   * `loadeddata`/`seeked` KHÔNG chứng minh có khung để vẽ trên WebKit: thẻ báo `readyState 4` mà một
   * `drawImage` ngay lúc ấy có thể KHOÁ LUỒNG CHÍNH ~1 s và không ra pixel, rồi không ai đánh thức vòng
   * vẽ ⇒ khung xem trống tới khi người dựng kéo đầu đọc. Đó là một cuộc đua với bộ giải mã, nên đừng tin
   * một phép đo đơn lẻ nào ở chỗ này.
   *
   * Chờ khung được TRÌNH rồi mới vẽ (`brollSanSangVe`) và để rVFC đánh thức vòng vẽ — rVFC tự bắn cho thẻ
   * ngoài DOM này, không cần `drawImage` mồi. Hẹn lại sau mỗi khung, nhưng chỉ ĐÁNH THỨC ở khung đầu hoặc
   * khi thẻ đang dừng (tua): lúc phát vòng vẽ tự hẹn khung. Đánh thức ở mọi khung thì khi player bị ẩn
   * (chế độ watermark, hộp 0) thẻ ngoài DOM chạy tiếp và mỗi khung đẻ một lượt rAF + một lượt vẽ hụt.
   * Sổ «đã trình» xoá ở `emptied` (đổi file trên cùng lớp).
   * Nơi không có rVFC (jsdom, WebKit cũ) dùng `readyState` — xem `brollSanSangVe`. */
  if (typeof el.requestVideoFrameCallback === 'function') {
    const khiTrinh = () => {
      const khungDau = !brollDaTrinhKhung.has(el);
      brollDaTrinhKhung.add(el);
      if (khungDau || el.paused) danhThuc();
      brollHenKhung.set(el, el.requestVideoFrameCallback(khiTrinh));
    };
    brollHenKhung.set(el, el.requestVideoFrameCallback(khiTrinh));
    el.addEventListener('emptied', () => brollDaTrinhKhung.delete(el));
  }
  /* `onerror`: WKWebView TỪ CHỐI giải mã vỏ `.mkv` và `.avi` (lỗi code 4, MEDIA_ERR_SRC_NOT_SUPPORTED —
   * kể cả `.mkv` đổi tên thành `.mp4`: WebKit đọc VỎ, không đọc đuôi), trong khi bộ chọn B-roll mời hai
   * vỏ ấy (`media_filter` ở src-tauri/src/cut.rs) và ffmpeg NUNG được chúng thật. Không đánh thức ở đây
   * thì `brollSanSangVe` mãi false và vòng vẽ lặng lẽ bỏ lớp ấy: khung xem trống trong khi file ra có
   * hình. Vòng vẽ hỏi `brollHongGiaiMa` và nói ra.
   *
   * KHÔNG thu hẹp danh sách đuôi ở `media_filter`: cắt đi là mất một khả năng có thật của ffmpeg.
   * KHÔNG dựng danh sách đuôi ở đây để đoán trước: `el.error` là vật duy nhất mang sự thật ấy (đuôi nói
   * dối — xem vụ đổi tên ở trên), còn `canPlayType` trả `"maybe"` cho `video/x-msvideo`, tức bỏ sót đúng
   * cái `.avi` mà thẻ này từ chối nạp. */
  el.onerror = danhThuc;
  el.src = url;
  cache.set(id, el);
  return el;
}

/** Thẻ B-roll đã TRÌNH ít nhất một khung kể từ lần nạp gần nhất — ghi bởi rVFC, xoá ở `emptied`. */
const brollDaTrinhKhung = new WeakSet<HTMLVideoElement>();
/** Lời hẹn rVFC đang chờ của từng thẻ — `thaTheBroll` huỷ nó, không để lời hẹn nằm lại trên thẻ đã thả. */
const brollHenKhung = new WeakMap<HTMLVideoElement, number>();

/**
 * Khung của B-roll vẽ được chưa — có khổ thật, và (nơi có rVFC) đã TRÌNH một khung. Thiếu vế sau thì
 * WKWebView khoá luồng chính ~1 s cho một `drawImage` không ra pixel — xem khối rVFC ở `theBrollCho`.
 */
function brollSanSangVe(el: HTMLVideoElement): boolean {
  if (!(el.readyState >= 2 && el.videoWidth > 0)) return false;
  return typeof el.requestVideoFrameCallback !== 'function' || brollDaTrinhKhung.has(el);
}

/**
 * THẢ một thẻ B-roll — MỘT chỗ cho cả hai đường (lớp bị xoá · player unmount). Thẻ <video> nặng hơn một
 * `Image` nhiều bậc (bộ giải mã, bộ đệm), nên nó không được phép chỉ «rơi khỏi Map»: gỡ `src` rồi
 * `load()` để WebKit thả bộ giải mã; và huỷ lời hẹn rVFC đang chờ.
 */
function thaTheBroll(el: HTMLVideoElement): void {
  const hen = brollHenKhung.get(el);
  if (hen !== undefined && typeof el.cancelVideoFrameCallback === 'function') el.cancelVideoFrameCallback(hen);
  brollHenKhung.delete(el);
  el.pause();
  el.removeAttribute('src');
  el.load();
}

/**
 * THẺ NÀY ĐÃ BỊ WEBVIEW TỪ CHỐI CHƯA — xem khối đo ở `theBrollCho`.
 *
 * Một hàm bốn chữ, tồn tại để CẢ vòng vẽ lẫn gate gọi cùng một câu hỏi: `el.error` là vật duy
 * nhất mang sự thật ấy, và không có vật thứ hai nào được phép mọc ra bên cạnh nó.
 */
export function brollHongGiaiMa(el: HTMLVideoElement): boolean {
  return el.error !== null;
}

/** Ảnh này vẽ được chưa — đã giải mã xong VÀ có khổ thật. */
function anhSanSangVe(img: HTMLImageElement): boolean {
  return anhDaGiaiMa.has(img) && img.naturalWidth > 0;
}

/**
 * Handler `load` cho một ảnh overlay: đợi `decode()` rồi mới ghi sổ và đánh thức vòng vẽ.
 *
 * `decode()` hỏng (ảnh vỡ, hay `src` đổi giữa chừng) vẫn ghi sổ: vế `naturalWidth > 0` của
 * `anhSanSangVe` vẫn chặn ảnh vỡ, nên nhánh hỏng chỉ rơi về luật `complete`, không giấu một logo tốt.
 */
function ganNhanDaGiaiMa(img: HTMLImageElement, danhThuc: () => void): () => void {
  return () => {
    const xong = () => {
      anhDaGiaiMa.add(img);
      danhThuc();
    };
    const hua = typeof img.decode === 'function' ? img.decode() : null;
    if (hua) void hua.then(xong, xong);
    else xong();
  };
}

/** Shape of the box before the first frame is decoded, so it is never zero-sized. */
const FALLBACK_RATIO = 16 / 9;

/** Frame rate used only until ffprobe reports the real one. */
const FALLBACK_FPS = 30;

/**
 * How long a source may sit without producing either `loadedmetadata` or `error`.
 *
 * Chromium neither decodes nor rejects some containers — it never answers — so without this a ProRes
 * master leaves the app on READY forever.
 */
const LOAD_TIMEOUT_MS = 20000;

/**
 * How long the stage may say "opening" before it admits there will be no picture.
 *
 * Shorter than `LOAD_TIMEOUT_MS` on purpose: the twenty-second rule above decides whether the file
 * ever answered at all, which is a fact about the container. This one decides what the operator is
 * looking at, and eight seconds of a box that says LOADING is already the outer edge of believable.
 */
const FIRST_FRAME_TIMEOUT_MS = 8000;

/**
 * How long a priming seek gets before another one is tried.
 *
 * NEVER escalate to `preload="auto"`. The studio's masters sit in containers this webview cannot demux,
 * so no frame ever arrives and this timer fires on every source they open; `preload="auto"` then asks
 * the media stack to buffer the whole resource — 6.5 GB through Tauri's asset protocol for a still frame
 * that will never decode — and the app crashes when a video is added. A seek is ONE range request; if
 * two do not produce a picture a third will not either, and the honest answer is the one the panel
 * already gives: no preview, the cut runs FFmpeg and does not care.
 */
const FIRST_FRAME_RETRY_MS = 1500;

/**
 * How many priming seeks are worth trying, in total, before admitting there will be no picture.
 *
 * Two. The first runs from `loadedmetadata`; this is the budget for the retries after it. Each is a
 * single range request against the head of the file, so the whole budget costs a few hundred KB
 * whatever the master weighs.
 */
const FIRST_FRAME_MAX_RETRIES = 2;

/**
 * Nấc lùi vào của cú seek mồi khi KHÔNG có `probe.startTimeSec` làm sàn (bản web, hoặc ffprobe không về).
 *
 * Nấc phải vượt edit list của clip: clip điện thoại có edit list 0,166 s không trình khung nào trước
 * 0,167 s. Hai nấc dưới đây phủ mọi edit list thường gặp; mỗi nấc đúng một range request, và KHÔNG đụng
 * `preload` — xem FIRST_FRAME_RETRY_MS.
 */
const FIRST_FRAME_NUDGE_SEC = [0.25, 0.75];

/**
 * Playhead publish interval while playing, in ms.
 *
 * `timeupdate` fires ~4 times a second, so the timecode would trail the picture;
 * `requestVideoFrameCallback` fires per presented frame, and writing the store at 60 Hz would re-render
 * every card and every ruler tick. ~15 Hz is accurate to about a frame and cheap.
 */
const PUBLISH_INTERVAL_MS = 66;

/**
 * THẺ CHẠY MÀ KHÔNG TRÌNH KHUNG: rVFC im chừng này (và đồng hồ thẻ đã trôi ≥ 2 khung nguồn kể từ khung cuối được
 * báo) thì thước thôi chờ rVFC, đăng theo `currentTime` ở nhịp `PUBLISH_INTERVAL_MS` — xem effect «THẺ CÂM KHUNG».
 * 100 ms: trên khoảng cách hai khung ở mọi tốc độ ≤ 2× của nguồn ≥ 24 fps (≤ 42 ms ở 1×); ở 0,25× khung cách nhau
 * 167 ms nhưng đồng hồ chỉ trôi MỘT khung giữa hai lần báo, nên vế «≥ 2 khung» giữ đường thường y nguyên.
 */
const THE_CAM_KHUNG_MS = 100;

/**
 * Trần số lượt ghi lại CỠ SÂN KHẤU trong một khung hình — cái phanh của vòng lặp bố cục.
 *
 * Ba chứ không một: một lượt là cú đo mở màn (0 → cỡ thật), lượt hai là lượt bố cục đáp lại cú
 * đo ấy, lượt ba là chỗ dư cho một cú đổi UI zoom rơi đúng vào giữa. Lượt thứ tư trong CÙNG một
 * khung hình thì không còn là hội tụ nữa, nó là hồi tiếp — xem khối chú thích tại `measureStage`.
 */
const TRAN_DO_MOI_KHUNG = 3;

const MEDIA_ERROR_TEXT: Record<number, string> = {
  1: 'Loading was aborted.',
  2: 'A network error interrupted the file.',
  3: 'The browser could not decode this video.',
  4: 'This container or codec is not supported by the browser.',
};

/** Turns a `MediaError` into something an operator can act on. */
function describeMediaError(error: MediaError | null): string {
  const base = translate(
    getLang(),
    (error && MEDIA_ERROR_TEXT[error.code]) || 'Unknown media error.',
  );
  const detail = error?.message?.trim();
  return detail ? `${base} ${detail}` : base;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

type LoadState = 'idle' | 'loading' | 'ready' | 'stalled' | 'error';

// ─────────────────────────────────────────────────────────────────────────────
// The music beds, actually audible
// ─────────────────────────────────────────────────────────────────────────────

/**
 * How far a bed may sit from the picture before a seek is worth what a seek costs.
 *
 * The COARSE band. Generous on purpose: a scrub, a jump between clips or a clock that has genuinely
 * come apart is worth a correction, but correcting every frame would stutter far worse than a small
 * fixed drift. Two seconds makes this an emergency guard for a stalled decoder; deliberate timeline
 * jumps are detected separately (`NHAY_DU_SEC` + the store's `nhayGen` stamp) and aligned once while
 * stopped.
 */
const AUDIO_RESYNC_SEC = 2;

/**
 * The FINE band — about one frame. A bed is aligned to this while it is STOPPED, never while it runs.
 *
 * A coarse band alone leaves a CONSTANT lag (65–150 ms behind the picture, flat for a whole session),
 * because the error the sync itself introduces is smaller than the band. Two things produce it:
 *
 *   1. Aiming at the STORE playhead. `publishFromElement` refreshes it at most every
 *      PUBLISH_INTERVAL_MS, so it trails the picture; a bed must be aimed at where the picture is.
 *   2. Starting an `<audio>` element costs decoder spin-up, and unless that is measured and taken back
 *      out it is frozen into the bed's position for the session.
 *
 * SEEKING A RUNNING ELEMENT DOES NOT FIX (2): the seek costs about the latency it removes, and it
 * clicks. So the element is only ever seeked while it is stopped, and it is aimed AHEAD by
 * `AUDIO_START_LEAD_*` so that it arrives on the picture rather than behind it.
 */
const AUDIO_SETTLE_SEC = 0.04;

/**
 * How long a bed must have been genuinely running before its residual offset is worth reading.
 *
 * `paused` goes false the instant `play()` is called and the clock starts moving a frame or two
 * after that, neither of which is the element's settled offset. Measured too early the residual
 * reads 20-30 ms; a quarter-second later it reads the 41-105 ms that is actually there.
 */
const AUDIO_SETTLE_AFTER_MS = 250;

/**
 * ĐỌC SAI SỐ BẰNG TRUNG VỊ MỘT CỬA SỔ, KHÔNG BẰNG MỘT MẪU SỚM.
 *
 * `runningSince` là khung đầu tiên thấy `element.currentTime` NHÍCH — mà một cú seek vừa xong cũng làm
 * nó nhích một nhịp, rồi đồng hồ còn đứng thêm ~0,3 s mới chạy thật. Một mẫu đọc sớm rơi vào lúc thẻ
 * `<audio>` còn đứng, nên bộ học hội tụ về «drift TẠI MỐC ĐO = 0» chứ không phải «drift THẬT = 0» và
 * dừng ở một phần ba quãng đường.
 *
 * 800 ms: dài hơn hẳn đoạn còn khởi động, nên trung vị rơi trọn vào vùng sai số đã đứng yên, và đủ ngắn
 * để một pha 2,5 giây của `check:cut:bed:app` chốt được số (sai số khởi động ~0,30 s → ~0,10 s; nới lên
 * 1500 ms không đổi gì — chỗ nghẽn còn lại là bước học nửa). Trung vị chứ không trung bình: mấy mẫu đầu
 * cửa sổ còn nằm trên đoạn dốc.
 *
 * Chỉ CÁI ĐƯỢC ĐO thay đổi: bước học vẫn nửa (`AUDIO_START_LEAD_DAMPING`), trần vẫn
 * `AUDIO_START_LEAD_MAX_SEC` — bẫy phải chặn là bù quá tay ⇒ bed chạy TRƯỚC hình. Cái giá: cầu chì
 * `AUDIO_RESYNC_SEC` nằm ở nhánh `else` của `settled`, nên vào cuộc muộn thêm 800 ms mỗi lượt khởi
 * động — chấp nhận được vì nó chỉ mở khi lệch quá 2 giây.
 */
const AUDIO_SETTLE_WINDOW_MS = 800;

/**
 * Trần số mẫu `drift` giữ trong một cửa sổ đo.
 *
 * Cửa sổ 800 ms ở nhịp rAF 60 Hz là ~48 mẫu; 120 là trần rộng gấp đôi cả màn 120 Hz. Nó có mặt
 * vì mảng này sống TRONG vòng rAF: một bed không bao giờ chốt được cửa sổ (thước đứng rồi chạy
 * lắt nhắt, hay `runningSince` cứ bị đặt lại) mà mảng vẫn mọc là đúng họ lỗi «720 lần play()
 * trong 6 giây» ghi ở `PLAY_RETRY_MS` — một mạch trong vòng lặp không có trần là một rò rỉ.
 */
const AUDIO_SETTLE_MAU_TOI_DA = 120;

/**
 * The learned aim-ahead, per bed, and its ceiling.
 *
 * A stopped element seeked to X and told to play begins at X only once the decoder has spun up, by
 * which time the picture has moved on. That cannot be known in advance (41 ms for a decoded blob,
 * 105 ms for a file the webview is range-fetching), so it is MEASURED once the bed has settled and
 * spent on the bed's next start. Every pause/play and every re-entry into the bed's window re-aligns,
 * so the second pass over a mix is the accurate one and costs no clicks. The ceiling stops a wrong
 * estimate from launching a bed half a second into the future.
 *
 * It moves HALF way to each new reading: spin-up is not a constant (the same bed read 182 ms then
 * 252 ms on consecutive starts), and a full step chases that noise instead of settling on its middle.
 */
const AUDIO_START_LEAD_MAX_SEC = 0.5;
const AUDIO_START_LEAD_DAMPING = 0.5;

/**
 * How often a bed that will not start may be asked again.
 *
 * `play()` sits in the per-frame loop: unguarded, a bed the webview cannot open is asked 720 times in
 * 6 s, with a swallowed rejection each, for as long as the project stays open. A refusing element is
 * still retried — an autoplay refusal clears the moment the operator clicks anything — but once a
 * second rather than once a frame.
 */
const PLAY_RETRY_MS = 1000;

/**
 * Khoảng nghỉ tối thiểu giữa hai lần nắn KHẨN CẤP một bed ĐANG CHẠY.
 *
 * VÌ SAO: một cú `currentTime =` trên element đang phát là một lần dựng lại bộ đệm — nghe thành
 * tiếng «cụp». Nhánh nắn nằm trong vòng rAF, nên nếu điều kiện nắn còn đúng ở khung kế tiếp thì
 * nó nắn tiếp, 60 lần một giây: đó KHÔNG còn là đồng bộ mà là tiếng bị băm. Mốc lệch 2 giây và
 * khoảng nghỉ 1 giây giữ nhánh này làm cầu chì; di chuyển dải/seek playhead đi qua phép thử
 * «nhảy» (`NHAY_DU_SEC`), pause rồi seek đúng một lần.
 */
const AUDIO_RESYNC_COOLDOWN_MS = 1000;

/**
 * ĐỒNG HỒ THƯỚC ĐỨNG BAO LÂU THÌ BED PHẢI ĐỖ LẠI.
 *
 * Bed không có đồng hồ riêng (luật đầu của `AudioBed`): thước đứng thì bed phải đứng. Thiếu cửa này
 * thì thước đứng ⇒ `wanted` đứng yên, thẻ `<audio>` vẫn chạy ⇒ `drift` lớn dần; qua
 * `AUDIO_RESYNC_SEC` cầu chì tua bed về đúng chỗ cũ, chạy tiếp, lại tua về — cầu chì chống-băm-tiếng
 * thành máy phát vòng («nhạc chạy thêm 1–2 giây rồi lặp quanh điểm nối»). Đỗ chứ không xoá: bed nằm
 * sẵn tại giây sẽ phát, thước nhúc nhích là chạy tiếp ngay, không trả lại ~0,3 s khởi động của thẻ
 * `<audio>` trong WKWebView.
 *
 * 1,2 s: TRÊN cú đứng ~0,3 s của một mối nối nguồn 4K (cộng một lượt commit hoán đổi khe) và DƯỚI 2 s
 * của `AUDIO_RESYNC_SEC`, nên vòng lặp không bao giờ khép lại.
 */
const DONG_HO_DUNG_MS = 1200;

/**
 * THƯỚC ĐỨNG QUÁ CHỪNG NÀY RỒI CHẠY LẠI ⇒ NẮN BED ĐÚNG MỘT LẦN.
 *
 * Mỗi mối nối nguồn giữ đồng hồ hình đứng ~0,3–0,5 s (hoán đổi khe + lượt commit) mà bed không đứng
 * theo. Mỗi cú đứng lẻ chưa chạm `DONG_HO_DUNG_MS`, cầu chì `AUDIO_RESYNC_SEC` thì 2 s, nên qua hai mối
 * nối nhạc đi TRƯỚC hình ~1 s và ở lại đó (`check:cut:phat:app`). Vì vậy đúng lúc THƯỚC VỪA CHẠY LẠI
 * sau một nhịp đứng, bed nhận MỘT cú nắn về `wanted`. Cú seek rơi vào lúc hình cũng đang khựng nên
 * không nghe thành «băm tiếng», và `AUDIO_RESYNC_COOLDOWN_MS` vẫn là trần chống lặp.
 *
 * 150 ms: trên mọi khoảng nghỉ rAF thường (16–66 ms, kể cả nhịp 15 Hz của máy đuôi), dưới mọi cú đứng
 * thật ở mối nối.
 *
 * «ĐỨNG» = giờ thật trôi TRỪ quãng thước đi được, KHÔNG phải khoảng cách giữa hai nhịp: một nhịp rAF
 * trễ 250 ms mà thước đi đủ 0,25 s không phải cú đứng — hỏi bằng khoảng cách nhịp thì chính nhịp trễ ấy
 * đẻ ra một cú seek lẻ trên bed đang chạy.
 */
const KHUNG_DUNG_NAN_MS = 150;

/** Vòng kín tốc độ ramp: thước lệch giờ thật quá chừng này (không phải cú vắt 2× ~0,1 s) ⇒ neo lại, không đuổi. */
const NEO_RAMP_LECH_SEC = 0.3;

/**
 * CỬA BÀN GIAO PCM (P01, đo bản cài 24–25/09, `chay-do-hieusuat --cut` bước E1 + nhật ký lời gọi media có mốc).
 *
 * Hết chờ đồng hồ hình (xem `pcmChoRef`) mà PCM chưa nhận tiếng NGAY nhịp ấy (đo 30–95 ms), luật câm/mở cũ thả thẻ
 * video vào ra — `muted=false`, `volume=1` — rồi câm lại khi PCM nhận. Trên WKWebView cú mở tiếng một thẻ video đang
 * khởi phát bắt WebKit dựng đường tiếng của thẻ: luồng chính đứng 69–101 ms, khe khung ở mối nối 99–117 ms (2.6) thành
 * 142–184 ms; đối chứng cùng bản dựng, tắt luật chờ ⇒ 87–115 ms. Và tiếng đổi nguồn giữa từ. Nên thẻ giữ câm từ lúc chờ
 * tới khi PCM nhận, trần ngần này sau khi hình đã chạy; quá trần (PCM hỏng) thì thẻ tự nói như cũ.
 */
const PCM_BAN_GIAO_MS = 250;

/**
 * MỐI NỐI HÌNH ⇒ NEO LẠI BED MỘT LẦN (P01, đo 24/09 — bàn chớp/bíp Chrome, `24-hoan-tat-audit/ht-avsync`).
 *
 * Bed chạy theo giờ thật; hình qua mỗi mối nối (lật khe, hoán đổi theo URL, nhảy cùng nguồn) KHÔNG liền giờ: đồng hồ thẻ
 * VÀO bắt đầu sớm/muộn so với lúc thẻ RA lẽ ra chạm điểm ra — đo được −33…+50 ms mỗi mối nối (độ trễ khởi phát của thẻ
 * vào; khe rỗi chưa đỗ ⇒ đường lui khựng thêm). Các cú nắn sẵn có không bắt được cỡ ấy: cầu chì 2 s, và «vừa chạy lại»
 * cần thước đứng > `KHUNG_DUNG_NAN_MS` VÀ lệch > 3·`AUDIO_SETTLE_SEC`. Nên sai số CỘNG DỒN qua từng mối nối: nhạc trước
 * hình 21 → 160 ms sau 5 mối nối (6 nguồn), 33 → 100 ms sau 2 (3 nguồn); bản bố cục thanh nguồn cùng bàn: −20 → −87 ms.
 *
 * Luật: sang CLIP MỚI trên thước (mọi kiểu mối nối, cùng một phép hỏi — không móc vào từng đường lật), đợi đồng hồ hình
 * CHẠY qua đầu clip ít nhất `NEO_NOI_CHAY_SEC` (khung điểm vào đứng yên không phải chỗ để đo), rồi đúng MỘT lần: lệch >
 * `AUDIO_SETTLE_SEC` ⇒ nắn về `wanted` — cùng cú nắn của nhánh «vừa chạy lại», cùng trần `AUDIO_RESYNC_COOLDOWN_MS`. Nắn
 * NGAY sau mối nối là chỗ hình vừa đổi cảnh nên không ai nghe ra một cú seek; lệch ≤ `AUDIO_SETTLE_SEC` thì không đụng.
 */
const NEO_NOI_CHAY_SEC = 0.05;
/**
 * NẮN MỘT THẺ ĐANG CHẠY KHÔNG MIỄN PHÍ — học giá ấy, ngắm trước đúng bấy nhiêu (chỉ cho cú neo mối nối).
 *
 * Đo Chrome 24/09: nắn về đúng `wanted` thì bed đáp SAU hình ~45–56 ms ổn định (thẻ đứng trong lúc seek, hình vẫn đi) —
 * đúng câu «the seek costs about the latency it removes» ở `AUDIO_SETTLE_SEC`. Nên cú neo ngắm `wanted + mocNeoPhien`,
 * và `NEO_DO_SAU_MS` sau mỗi cú neo, lệch còn lại được học nửa bước (cùng nhịp học `AUDIO_START_LEAD_DAMPING`), kẹp
 * [0; `NEO_NGAM_TRAN_SEC`]. Chung cả phiên như `mocLeadPhien`: là giá của thẻ `<audio>` trên máy này, không của file.
 * Hai cú nắn cũ (cầu chì 2 s, «vừa chạy lại») giữ nguyên `wanted`.
 */
const NEO_DO_SAU_MS = 300;
const NEO_NGAM_TRAN_SEC = 0.25;
let mocNeoPhien = 0;

/**
 * THƯỚC «NHẢY» LÀ GÌ: phần dịch chuyển mà GIỜ THẬT KHÔNG GIẢI THÍCH ĐƯỢC.
 *
 * KHÔNG phải một khoảng cách cứng giữa hai nhịp rAF (`|wanted − lastWanted| > 0,2`): hai nhịp cách nhau
 * 300 ms (main thread bận ở một mối nối nguồn 4K) thì thước đi 0,3 s là ĐI ĐÚNG GIỜ, mà phép so khoảng
 * cách gọi nó là «người dựng vừa seek» ⇒ nhạc `pause()` rồi seek lại sau một mối nối bình thường — tức
 * nó đo độ trễ của nhịp. Còn so bằng giây FILE thì dải 2×/4× nhảy ở mọi nhịp đăng.
 *
 * LUẬT — tính MỘT LẦN mỗi nhịp, trên THƯỚC (giây timeline, không phụ thuộc tốc độ dải):
 *   · `dWall` = giờ thật trôi giữa hai nhịp, `dNow` = thước đi được giữa hai nhịp;
 *   · đi LÙI quá dải này, hoặc đi TỚI quá `dWall` + dải này ⇒ NHẢY (seek xa, khoảng trống trên thước,
 *     xem-như-file-ra bỏ qua clip, ai đó `setState` thẳng);
 *   · đi tới trong phạm vi giờ thật giải thích được ⇒ KHÔNG nhảy, dù nhịp trễ bao lâu;
 *   · cú seek NHỎ có chủ ý (dưới dải này) nhận ra bằng DẤU `nhayGen` của store — xem `NHAY_CHO_DAP_MS`
 *     (thiếu dấu thì seek 0,15 s khi đang phát để bed lệch 0,15 s tới tận cầu chì 2 giây).
 * Dời/sửa CHÍNH DẢI (đích của dải dịch mà thước không dịch) cũng là «nhảy», cùng dải này.
 *
 * 0,2 s: quanh mối nối, phần thước đi nhanh/chậm hơn giờ thật (store đăng trễ rồi đuổi kịp) đo được lớn
 * nhất 0,146 s — dưới dải, nên mối nối bình thường không chạm cửa.
 */
const NHAY_DU_SEC = 0.2;

/**
 * DẤU SEEK CỦA STORE CÒN HIỆU LỰC BAO LÂU. `setCurrentTime` đóng dấu NGAY, nhưng thước vòng này đọc là
 * đồng hồ của thẻ `<video>`, mà thẻ chỉ được seek ở lượt commit KẾ của React (effect «hình đi theo
 * playhead»). Nhịp rAF rơi vào giữa hai mốc ấy thấy dấu đổi mà thước chưa dịch — tiêu dấu ngay ở đó là bỏ
 * sót cú seek. Nên dấu được GIỮ, cộng dồn phần thước lệch khỏi giờ thật, tới khi vượt `AUDIO_SETTLE_SEC`
 * (⇒ nắn) hoặc hết hạn (⇒ seek về đúng chỗ cũ, bỏ qua).
 * 500 ms: trên mọi lượt commit đo được ở mối nối 4K (≤ 445 ms), dưới `PLAY_RETRY_MS`.
 *
 * CÙNG con số cho «giờ thước còn nợ» (`noThuoc` trong vòng bed): thước đứng rồi ĐI BÙ trong quãng này là
 * đi đúng giờ, không phải nhảy — hai việc là một câu hỏi: thước được đáp trễ bao lâu.
 */
const NHAY_CHO_DAP_MS = 500;

/** Tham số `setCurrentTime` cho MỌI cú ghi của chính player — xem `nhayGen` ở `store/useStore.ts`. */
const LIEN_TUC = { lienTuc: true } as const;

/**
 * KẾT QUẢ VỀ MUỘN ĐƯỢC LỆCH BAO NHIÊU THÌ VẪN COI LÀ «CÂU TRẢ LỜI CHO CÚ SEEK MỚI NHẤT».
 *
 * Luật: vị trí seek mới nhất thắng; khung cũ hay kết quả về muộn KHÔNG được ghi đè vị trí vừa chọn. Lúc
 * lướt REC, mỗi `mousemove` là một cú `currentTime =` mới; WebKit trả `seeked` cho cú TRƯỚC ĐÓ khi con trỏ
 * đã đi xa, và `publishFromElement` (tồn tại để đường PHÁT kéo playhead theo hình) nghe theo nó thì kéo REC
 * lùi về chỗ cũ.
 *
 * Phép phân biệt KHÔNG phải một dải chết theo khoảng cách (một dải 0,3 s nuốt mọi cú seek ngắn hơn 9 khung
 * — xem `playheadEchoRef`). Nó là phép HỎI THẾ HỆ: effect sync ghi vị trí VỪA XIN element đi tới; kết quả
 * quanh con số ấy là câu trả lời của lượt hiện tại (kể cả khi element chỉ hạ được xuống khung gần nhất —
 * nên không sinh vòng seek đuổi nhau), kết quả ở tận đâu là tin của lượt đã bị bỏ.
 *
 * 0,25 s: rộng hơn một khung ở mọi fps thực tế (1/24 = 42 ms) hàng bậc, hẹp hơn nhiều một bước lướt tay.
 */
const TRE_SEEK_SEC = 0.25;

/**
 * MỐI NỐI QUA KHE RỖI: ĐỖ ĐÚNG ĐIỂM VÀO → LẬT VAI ĐÚNG KHUNG → PHÁT.
 *
 * BẤT BIẾN: thẻ rỗi KHÔNG BAO GIỜ tiến qua điểm vào lúc còn ẩn. Cho nó phát trước để giấu thời gian giải mã (hâm nóng,
 * `play()` sớm) là các khung ĐẦU của clip vào được TRÌNH khi chưa ai thấy — đo trên bản cài, fixture đánh số khung:
 * X3/X4/X5 mất 2–4 khung đầu, vì việc lật vai đi vòng React (thước vượt mốc → effect đổi preview → `deriveSlots`) nên
 * tới SAU. Ba luật:
 *   1. ĐỖ ĐÚNG ĐIỂM VÀO. Khe rỗi seek tới CHÍNH điểm vào của clip kế rồi đứng (khung điểm vào được trình, ẩn). Không
 *      phát trước, không bấm phát sớm. (Đã đo và bỏ: đỗ «tốc độ 0 + play()» — không nhanh hơn, thêm một đường hỏng.)
 *   2. LẬT VAI ĐỒNG BỘ, THEO KHUNG CỦA THẺ RA. rVFC của thẻ đang xem báo khung HỢP LỆ CUỐI (khung kế sẽ ≥ điểm ra)
 *      ⇒ hẹn lật ngay trước lúc khung ấy hết thời lượng (`LAT_TRUOC_MS`); tới hẹn (rVFC kế, hoặc rAF nếu thẻ ra không
 *      còn khung — đuôi file) thì trong MỘT lượt: thẻ ra `pause()`, `flushSync` hoán đổi khe + thước + nguồn preview.
 *      Khung điểm vào (đã trình lúc đỗ) hiện ở lượt vẽ ấy. `play()` của thẻ vào đi SAU lượt vẽ đó (task kế) và thẻ còn
 *      CÂM tới khung tiến đầu: `play()` trong app chặn luồng chính 65–233 ms — gọi nó trong lượt lật là giữ lượt vẽ của
 *      cú lật lại, thẻ vào kịp TIẾN trước khi lên màn.
 *   3. MỌI mối nối KHÔNG LIỀN đi đường này — đổi nguồn LẪN nhảy cùng nguồn (thẻ thứ hai cùng `src` đỗ ở điểm đến; seek
 *      tại chỗ trên thẻ có tiếng tốn ~400 ms, xem `NHAY_QUA_KHE_CACH_SEC`). Khe rỗi chưa sẵn sàng (vừa seek, chưa trình
 *      khung, nguồn mới chưa có metadata) ⇒ đường lui: hoán đổi theo URL rồi seek vào điểm vào (đổi nguồn) · seek tại chỗ
 *      theo khung (cùng nguồn). Đường lui ĐÚNG khung, chỉ chậm.
 *
 * GIÁ PHẢI TRẢ: khung điểm vào đứng trên màn thêm đúng độ trễ «đỗ-rồi-phát» của nền tảng (~75 ms trên thẻ trần) — sai về
 * phía GIỮ một khung, không bao giờ về phía BỎ khung hay chiếu khung đã cắt. Số đo từng lượt: WS-FAST-CUT-TIENG §3.1.
 */
/** Nhịp màn giả định (ms) cho hẹn lật — màn 60 Hz; màn nhanh hơn thì cú lật chỉ sớm hơn, không muộn hơn. */
const NHIP_MAN_MS = 1000 / 60;
/**
 * LẬT TRƯỚC khung đã-cắt đầu tiên của thẻ ra MỘT nhịp màn 60 Hz (ms), nhưng KHÔNG BAO GIỜ trong chính lượt vẽ của khung
 * hợp lệ cuối. Lật đúng hẹn thì rVFC của thẻ ra có thể báo khung đã cắt TRONG CÙNG lượt vẽ với cú lật — một lượt commit
 * trễ là đủ để nó lọt một nhịp (đã đo). Lật sớm một nhịp thì khung ấy (nếu thẻ còn kịp trình) rơi trên thẻ ĐÃ ẩn; giá:
 * khung hợp lệ cuối (30 khung/s trên màn 60 Hz) đứng 1 nhịp thay vì 2 — vẫn được CHIẾU, không mất. Khung chỉ dài một
 * nhịp (2×, 60 khung/s) thì lượt kế chính là lượt của khung đã cắt — không sớm hơn được.
 */
const LAT_TRUOC_MS = NHIP_MAN_MS * 1.5;
/** Sổ lật cho thước tự kiểm: chỉ trang `?kichban=hieusuat` gắn mảng `__skyNhatKyLat`; không có ⇒ không tốn gì. */
function ghiSoLat(e: Record<string, unknown>): void {
  const so = (globalThis as { __skyNhatKyLat?: unknown[] }).__skyNhatKyLat;
  if (so && so.length < 2000) so.push({ t: Math.round(performance.now()), ...e });
}
/**
 * Tới hẹn lật chưa (`t` = `performance.now()`)? Hai điều kiện: đã sang LƯỢT VẼ KHÁC lượt của khung hợp lệ cuối, và khung
 * đã-cắt đầu tiên còn không quá `LAT_TRUOC_MS` nữa là tới. MỘT đồng hồ (`performance.now()`) cho cả người hẹn lẫn người
 * kiểm: `now` của rVFC và dấu của rAF lệch nhau vài ms trong WebKit, và lệch quá 3,4 ms là lỡ lượt vẽ sớm.
 */
function toiHenLat(hen: { han: number; tu: number; luot: number | null }, t: number): boolean {
  /* CÙNG LƯỢT VẼ với khung hợp lệ cuối thì KHÔNG BAO GIỜ lật (lật ở đó là giấu chính khung ấy). Phép nhận diện chắc nhất là
     DẤU LƯỢT VẼ `document.timeline.currentTime` — một số cho MỌI callback của một lượt: chỉ đo «đã trôi ≥ nửa nhịp» thì
     một lượt vẽ nặng (> nửa nhịp giữa rVFC và rAF) bị tưởng là đã sang lượt kế (đo trên dự án 4K: 4/12 lượt). */
  const luot = luotVeHienTai();
  if (luot !== null && hen.luot !== null && Math.abs(luot - hen.luot) < 0.5) return false;
  // Nửa nhịp vẫn giữ làm lưới đỡ: nếu dấu lượt vẽ của WebKit không đứng yên trong một lượt thì phép trên vô hại, phép này đỡ.
  if (t - hen.tu < NHIP_MAN_MS / 2) return false;
  return t >= hen.han - LAT_TRUOC_MS;
}
/** Dấu lượt vẽ hiện hành (ms) — `document.timeline.currentTime`; `null` nơi không có (jsdom của gate). */
function luotVeHienTai(): number | null {
  const tl = typeof document !== 'undefined' ? (document as Document & { timeline?: { currentTime?: unknown } }).timeline : undefined;
  const v = tl?.currentTime;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
/** Thước phải đứng trong chừng này (giây) TRƯỚC mốc của mục tiêu thì mới được lật — xem cửa đầu `latKheRoi`. Một khung
 *  ra dài hơn thế (fps × tốc độ < 4) thì cửa nới ra đúng một khung — xem `kheRoiSanSang`. */
const LAT_CUA_SO_SEC = 0.25;
/**
 * Giây NGUỒN của khung rVFC vừa báo — `mediaTime` chỉ được tin khi KHỚP đồng hồ thẻ (≤ 0,5 s); lệch hơn là
 * khung CŨ (chỗ thẻ đứng TRƯỚC cú seek đỗ — gate swap §12) ⇒ dùng đồng hồ thẻ. MỘT phép cho mọi người đọc
 * khung: onFrame (còn-lại tới mốc) và chờ mở tiếng sau lật (khung TIẾN đầu — tin thẳng `mediaTime` thì một
 * khung cũ mở tiếng thẻ vừa lật trước `play()`).
 */
function giayKhungTheoDongHo(mediaTime: unknown, dongHo: number): number {
  return typeof mediaTime === 'number' && Math.abs(mediaTime - dongHo) < 0.5 ? mediaTime : dongHo;
}
/** Cú nhảy CÙNG NGUỒN chỉ được mượn khe rỗi khi mối nối NGUỒN kế còn cách ít nhất chừng này (giây timeline): sau khi
 *  lật, khe rỗi (thẻ cũ) phải kịp chờ hết `HOAN_NAP_SAU_LAT_MS` rồi nạp + đỗ nguồn kia. Gần hơn ⇒ cú nhảy seek tại
 *  chỗ (đường lui: đúng khung, chậm), còn khe rỗi giữ nguồn kế — một cú đổi nguồn LẠNH đắt hơn nhiều một cú seek. */
const NHAY_QUA_KHE_CACH_SEC = 2.5;
/** Sau một lần lật: khe rỗi (thẻ vừa rời vai) ĐỨNG YÊN chừng này — không đổi `src`, không seek đỗ. Đổi `src` là tháo
 *  decoder đồng bộ 210–280 ms (xem `deriveSlots`); rơi ngay sau mối nối là đúng chỗ người xem đang nhìn. */
const HOAN_NAP_SAU_LAT_MS = 1000;
/** Thẻ vào không báo khung tiến trong chừng này ⇒ vẫn mở tiếng (không bao giờ câm luôn). */
const MO_TIENG_TRAN_MS = 400;
/**
 * KHỞI ĐỘNG BÒ (26/09, làn F1). Bước còn lại ở mối nối sau 3.4 là độ trễ «đứng → chạy» của thẻ đỗ: từ `play()` sau cú
 * lật tới khung TIẾN đầu 50–180 ms (đồng hồ thẻ chạy ngay, khung tiến tới sau) — khung điểm vào đứng thêm chừng ấy.
 * Nên: khe rỗi đã đỗ + đã trình khung điểm vào, thước còn ≤ `KHOI_TRUOC_SEC` tới mốc ⇒ `play()` nó ở tốc độ BÒ — đồng
 * hồ tiến tối đa `tranBo` (≤ nửa khung, không qua ¾ khung tính từ pts khung đã trình lúc đỗ) trong `KHOI_TRAN_MS`
 * × 1,5 ⇒ không khung nào sau khung điểm vào được trình lúc còn ẩn (bất biến giữ nguyên). Cú lật chỉ trả tốc độ clip:
 * thẻ đã chạy. Quá `KHOI_TRAN_MS` mà chưa lật (dừng · tua · đường lui) ⇒ dừng tại chỗ, tốc độ clip (`doKheRoi`) — vẫn
 * khung điểm vào nên không seek lùi, cú lật đi đường cũ; tổng các lần bò của một chỗ đỗ ≤ `tranBo`. Clip giữ khung · fps nguồn kế chưa probe ⇒ không bò.
 */
const KHOI_TRUOC_SEC = 0.6;
const KHOI_TRAN_MS = 1000;
/** Bò bật/tắt cho CẢ phiên — chỉ trang tự kiểm (`?kichban=hieusuat`, `--khoidong=0`) đổi, để so trên CÙNG một bản dựng. */
let khoiDongBo = true;
export function datKhoiDongBo(bat: boolean): void {
  khoiDongBo = bat;
}
/**
 * XÁC NHẬN CHỖ ĐỖ (sau 3.5, làn FP — N72 «chỗ đỗ kẹt»). Vòng đời khung của thẻ DỪNG trong WKWebView (mã WebKit:
 * `QueuedVideoOutput.mm`, `MediaPlayerPrivateAVFoundationObjC.mm`): rVFC chỉ bắn khi khung MỚI vào hàng đợi video-output
 * — sau một cú seek trên thẻ dừng là đúng MỘT lần — và khung được báo chọn theo giờ CACHE của tiến trình GPU. Cache ấy
 * chỉ bị xoá khi đổi tốc độ / trạng thái phát; seek trên thẻ dừng không xoá. Khung sau seek tới TRƯỚC lượt cập nhật giờ
 * ⇒ WebKit báo khung cũ còn trong hàng (khung ngay sau điểm ra của vai trước — sổ đỗ 26/09: đỗ 5 báo 4), hay không báo
 * gì, rồi thẻ dừng không bao giờ báo nữa: cú lật từ chối «chuaDo», mối nối đi đường lui 150–260 ms.
 * Nên, lúc cú seek đỗ đã tới engine (`seeking`), khe rỗi được BẤM PHÁT Ở TỐC ĐỘ VI MÔ (ẩn, câm): đổi trạng thái phát
 * xoá cache ⇒ khung sau seek đọc theo giờ THẬT (điểm vào). rVFC báo khung điểm vào ⇒ dừng ngay; quá `KHOI_DO_TRAN_MS`
 * ⇒ dừng, chỗ đỗ chưa xác nhận (đường lui như cũ — không seek lại, không vòng). Đồng hồ tiến ≤ ¼ `tranBo` tính trên lưới
 * khung DANH ĐỊNH (fps + giây đầu của probe) ⇒ không khung nào sau khung điểm vào được trình lúc ẩn; rVFC xác nhận thay
 * pts danh định bằng pts thật. Khung xác nhận nhận theo DANH TÍNH (pts của khung chứa điểm vào) dù cờ `seeking` của
 * trang còn bật: khung sau seek tới trước tin «seek xong» của tiến trình GPU — từ chối nó là mất lần báo duy nhất.
 * Cú lật vẫn đòi thẻ hết seeking + đứng trong khung điểm vào (`kheRoiSanSang`). fps chưa probe ⇒ không bấm phát.
 */
const KHOI_DO_TRAN_MS = 300;
/** 0 = cách cũ (đòi hết `seeking`, không bấm phát) · 1 = nhận theo danh tính · 2 = 1 + bấm phát vi mô. Chỉ trang tự kiểm đổi. */
let cheDoXacNhanDo: 0 | 1 | 2 = 2;
export function datCheDoXacNhanDo(m: 0 | 1 | 2): void {
  cheDoXacNhanDo = m;
}
/**
 * CAO ĐỘ CỦA THẺ ẨN LÚC BÒ / BẤM PHÁT VI MÔ (sau 3.5, làn FP). WebKit đặt thuật toán co giãn tiếng của AVPlayerItem MỖI lần
 * đặt tốc độ phát, theo (preservesPitch, tốc độ): Varispeed ở 1× hay khi không giữ cao độ, Spectral ở mọi tốc độ khác
 * (`MediaSessionManagerCocoa::audioTimePitchAlgorithmFor…`). Thẻ bò ở ~0,01× mà giữ cao độ ⇒ Spectral; cú lật trả 1× ⇒
 * Varispeed — đổi thuật toán trên thẻ ĐANG PHÁT dựng lại đường tiếng AVFoundation và hình đứng NGAY SAU mối nối (ramp 4K:
 * mối nối 33–51 ms mà clip B đứng 92–259 ms; X4 đích 2× — Spectral cả hai phía — không đứng). Nên thẻ ẩn bò với cao độ cho
 * ra ĐÚNG thuật toán của tốc độ đích; thẻ câm + ẩn nên cao độ lúc bò không ai nghe. Sau lật effect TỐC ĐỘ CLIP trả cao độ
 * của clip — cùng thuật toán ở tốc độ đích.
 */
function caoDoKhiBo(giuCaoDo: boolean, rateDich: number): boolean {
  return giuCaoDo && rateDich !== 1;
}
/** Chính sách cao độ lúc bò bật/tắt cho CẢ phiên — chỉ trang tự kiểm đổi (`--caodobo=0`), để so trên cùng bản dựng. */
let caoDoBo = true;
export function datCaoDoBo(bat: boolean): void {
  caoDoBo = bat;
}
/** Giây nguồn thẻ đỗ được BÒ qua điểm vào mà vẫn đứng trong khung điểm vào — 0 khi pts khung đỗ chưa biết. */
function tranBo(ds: { diem: number; pts: number; frameSec: number }): number {
  return Number.isFinite(ds.pts) ? Math.max(0, Math.min(ds.frameSec / 2, ds.pts + ds.frameSec * 0.75 - ds.diem)) : 0;
}
/** Thẻ đỗ còn ĐÚNG điểm vào: không trước quá 1 ms (trước = đang chiếu khung đã cắt); sau: 1 ms — hay tới `tranBo` nếu
 *  chỗ đỗ này đã BÒ (dừng giữa lúc bò thì thẻ vẫn khung điểm vào: không seek lùi, vẫn lật được). */
function dungDiemVao(ds: { diem: number; pts: number; frameSec: number; daBo: boolean }, ct: number): boolean {
  return ct >= ds.diem - 1e-3 && ct - ds.diem <= (ds.daBo ? Math.max(1e-3, tranBo(ds)) : 1e-3);
}

/** Mục tiêu của khe rỗi — mối nối KHÔNG LIỀN kế tiếp mà thẻ thứ hai phục vụ (xem khối trên). */
interface KheRoiInfo {
  slot: SlotIndex;
  url: string;
  /** Giây TRONG FILE của điểm vào clip kế = CHỖ ĐỖ. */
  prime: number;
  /** Giây timeline nơi cú lật XẢY RA (đuôi chuỗi clip đang phát) — `UpcomingSwitch.spliceAt`. */
  boundary: number;
  /** Giây timeline nơi clip kế BẮT ĐẦU — thước đặt vào đây lúc lật. */
  timelineStart: number;
  rate: number;
  frameSec: number;
  /** 'nguon' = đổi nguồn (store đổi preview lúc lật) · 'nhay' = cùng nguồn, hai vùng rời của một file. */
  kind: 'nguon' | 'nhay';
  /** Khoá nguồn của clip kế ('' = nguồn chính) — chỉ dùng khi `kind === 'nguon'`. */
  sourceKey: string;
}

/**
 * Có phải ĐẶT thước vào mốc nhảy không? Thước còn ĐỨNG TRƯỚC mốc thì luôn phải nhảy, dù chỉ cách một phần
 * nghìn giây: thước publish ở mốc − 0,9 ms (vẫn thuộc clip CŨ) mà coi cú nhảy là «trùng» thì không ai đổi
 * nguồn preview, thẻ cũ chạy ra ngoài clip, `timeline === null` mãi mãi — thước ĐỨNG ở 15,999 s với nút vẫn
 * sáng. Dung sai 1 ms chỉ còn nghĩa cho phía SAU mốc (đã ở trong clip kế).
 */
function canNhayToi(moc: number, thuoc: number): boolean {
  return thuoc < moc || Math.abs(moc - thuoc) > 1e-3;
}

/** Tốc độ phát của clip đứng ngay SAU mốc `t` trên timeline (1 nếu là khe trống). */
function rateTaiMoc(segments: readonly VideoSegment[], t: number, mainId: string | null): number {
  const hit = locateTimeline(segments, t + 1e-3, mainId);
  // HM-FC-08: clip kế có đường tốc độ ⇒ thẻ đỗ sẵn ở tốc độ ĐẦU đường (không ramp: đúng `rateCuaClip`).
  return hit ? tocDoDauClip(hit.segment) : 1;
}

/**
 * BAO LÂU KHÔNG CÓ ẢNH THÌ MỚI ĐƯỢC NÓI «Opening preview…».
 *
 * Mỗi lần vượt một mối nối NGUỒN là một lượt `loadstart` ⇒ `hasFrame` về false ⇒ tấm bảng chữ hiện; lướt
 * nhanh qua sáu nguồn là sáu lần bảng chữ nhấp nháy đè lên đúng khung người ta đang tìm.
 *
 * Cửa này KHÔNG giấu trạng thái: tấm che `bg-canvas` vẫn phủ ngay (khung trống phải hiện là trống — không
 * lộ ô caro, không giữ khung CŨ như thể nó vừa cập nhật). Chỉ LỜI là đợi: dưới 250 ms thì cú vượt mối nối
 * đã xong trước khi ai kịp đọc, còn một lượt nạp thật lâu hơn thế nhiều lần.
 */
const CHO_NOI_MS = 250;

/**
 * Bao lâu KHÔNG có thêm một cú sửa nào nữa thì coi là cú kéo ĐÃ BUÔNG, và bed được nắn về chỗ mới.
 *
 * Dời một dải nhạc rồi bấm play phải nghe ở chỗ MỚI. Hai cửa kia không bắt được một cú kéo tay: cầu chì
 * chỉ nắn khi lệch quá `AUDIO_RESYNC_SEC` = 2 s, còn phép «nhảy» (`NHAY_DU_SEC`) cần đích dịch 0,2 s mà
 * thước không giải thích được — một cú kéo đi ~0,02 s mỗi khung, tổng thường dưới 2 s, nên bed cứ chạy theo
 * canh cũ.
 *
 * Cửa này không hỏi ĐỘ LỆCH mà hỏi «dữ liệu của dải có ĐỔI không» (vị trí trên thước · điểm vào trong file ·
 * độ dài): một cú sửa là một sự kiện có chủ ý, không phải sai số cần dung sai. 150 ms không có cú sửa nào
 * nữa = tay đã buông ⇒ nắn ĐÚNG MỘT LẦN. Trong lúc còn kéo thì không đụng gì, kẻo tiếng bị băm 60 lần một
 * giây theo từng khung của cú kéo.
 */
const AUDIO_EDIT_SETTLE_MS = 150;

/** What the sync loop remembers about one bed between frames. Never rendered. */
type BedRun = {
  /** This run's residual has been read and folded into the bed's start lead. */
  settled: boolean;
  /** Last observed element clock, so "is it actually running yet" is a fact and not a guess. */
  lastCt: number;
  /** `performance.now()` at which this bed's clock first moved, or 0 while it has not. */
  runningSince: number;
  /** `performance.now()` of the last `play()` attempt — see `PLAY_RETRY_MS`. */
  lastPlayAttempt: number;
  /** `performance.now()` của lần NẮN LẠI gần nhất khi đang chạy — xem `AUDIO_RESYNC_COOLDOWN_MS`. */
  lastResyncAt: number;
  /** Đích ở khung trước (giây FILE); −1 = lượt chạy mới, chưa có gì để so. Phần nó dịch mà thước
   *  không giải thích được = người dựng vừa dời/sửa chính dải này — xem `NHAY_DU_SEC`. */
  lastWanted: number;
  /** Dấu vân của DỮ LIỆU dải (thước · file · dài) — đổi = người dựng vừa sửa, xem AUDIO_EDIT_SETTLE_MS. */
  bienTap: string;
  /** `performance.now()` của cú sửa gần nhất còn CHỜ nắn; 0 = không nợ cú nắn nào. */
  suaLuc: number;
  /** Các mẫu `drift` gom trong cửa sổ đo — xem `AUDIO_SETTLE_WINDOW_MS`. Rỗng khi đã chốt. */
  mauDrift: number[];
  /** `performance.now()` của cú NEO MỐI NỐI còn chờ đo lệch còn lại; 0 = không chờ — xem `NEO_DO_SAU_MS`. */
  neoLuc: number;
};

/**
 * TRUNG VỊ, không phải trung bình — xem `AUDIO_SETTLE_WINDOW_MS`.
 *
 * Sắp một bản SAO: mảng gốc là bộ đệm đang dùng lại của `BedRun`, sắp tại chỗ là đổi thứ tự
 * thời gian của chính thứ vừa đo. Cửa sổ tối đa 120 phần tử nên một lần sắp là rẻ, và nó chỉ
 * xảy ra ĐÚNG MỘT LẦN cho mỗi lượt khởi động của một bed.
 */
function trungViSo(ds: readonly number[]): number {
  const s = [...ds].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * ĐỘ TRỄ KHỞI ĐỘNG ĐÃ HỌC ĐƯỢC TRONG PHIÊN NÀY — MỘT SỐ CHUNG, KHÔNG THEO TỪNG DẢI.
 *
 * VÌ SAO CHUNG: độ trễ ấy là của thẻ `<audio>` trong WKWebView + cái máy, KHÔNG phải của file (bed đổi từ
 * file 551 MB sang bản trích 3,93 MB, độ trễ không đổi). Nên dải thứ hai không phải học lại từ 0, và một
 * lượt `AudioBed` dựng lại (đổi nguồn, đổi workspace) không đánh rơi số đã học.
 *
 * VÌ SAO KHÔNG GHI RA ĐĨA (cố ý): `localStorage` vá được lượt khởi động đầu của phiên sau nhưng làm mù
 * `check:cut:bed:app` — gate chạy app nhiều lượt, và một giá trị tốt sót lại từ lượt trước giữ gate XANH cả
 * khi bộ ước lượng đã hỏng. Biến module chết theo tiến trình nên mỗi lượt đo là tờ giấy trắng, mà người
 * dựng vẫn chỉ trả độ trễ ấy một lần mỗi phiên.
 */
let mocLeadPhien = 0;

/** Dấu vân biên tập của một dải: đúng ba con số quyết định «giây này đọc tới đâu trong file». */
function dauBienTap(track: MusicTrack): string {
  return `${track.startTime}|${track.sourceOffsetSec ?? 0}|${track.duration}`;
}

/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * ĐỒNG HỒ NGUỒN — `video.currentTime`, NHƯNG CHỈ KHI THẺ ẤY ĐANG GIỮ ĐÚNG NGUỒN ĐANG PREVIEW
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `setPreviewSource` ghi `previewSourceId` + `videoUrl` vào store NGAY (zustand set đồng bộ), còn thẻ
 * `<video>` chỉ đổi ở lượt render KẾ. Giữa hai mốc ấy có một CỬA SỔ NÓI DỐI dài đúng một lượt commit:
 * `video.currentTime` cùng `previewKeyOf(st.previewSourceId)` ghép đồng hồ của nguồn CŨ với bản đồ clip
 * của nguồn MỚI — và effect play chạy 15 lần/giây nên rơi vào đó ở gần như MỌI mối nối. Hậu quả (xem
 * `autoAdvanceDecision` ở `store/timeMap.ts`): đồng hồ nguồn B đọc qua cửa sổ source của clip C ⇒ «C phát
 * xong» ⇒ vào máy đuôi sớm, hình đứng, `isPlaying` treo bật, nhạc chạy một mình.
 *
 * PHÉP SO LÀ `src` CỦA CHÍNH THẺ: React ghi `src` ở đúng lượt commit mà `videoRef` được trỏ lại, nên hai vế
 * luôn nói về cùng một khoảnh khắc. `currentSrc` KHÔNG dùng được — nó còn kể URL cũ cho tới khi trình
 * duyệt chọn xong tài nguyên mới.
 *
 * `urlStore` rỗng/`null` (chưa mở nguồn nào) trả đồng hồ thẻ: ở đó không có hai nguồn để lệch.
 */
function dongHoNguon(video: HTMLVideoElement | null, urlStore: string | null): number | null {
  if (!video || !Number.isFinite(video.currentTime)) return null;
  if (urlStore && (video.getAttribute('src') ?? '') !== urlStore) return null;
  return video.currentTime;
}

/**
 * MÁY ĐUÔI: trạng thái sống của một cú phát QUA đuôi hình.
 *
 * Hình đã hết ở `hetHinh` mà add-in (tiếng tách dời xa, nhạc dài hơn video) còn ở phía trước: máy phát
 * KHÔNG hạ `isPlaying`; đồng hồ đổi từ thẻ `<video>` sang `performance.now()` neo tại (`tu`, `mocMs`),
 * đăng playhead vào store ở nhịp `PUBLISH_INTERVAL_MS`, và vòng bed đọc playhead ấy (xem `trongDuoi` trong
 * `AudioBed`). Sống trong một ref chứ không trong store: nó là đồng hồ, đổi 15 lần một giây, và store đã
 * có `currentTime` làm mặt đồng hồ rồi.
 */
interface DuoiPhat {
  /** Giây timeline nơi HÌNH đã hết — REC kéo lùi qua mốc này là hết đuôi, hình phát lại. */
  hetHinh: number;
  /** Neo đồng hồ: giây timeline `tu` ứng với `performance.now()` = `mocMs`. Kéo REC trong đuôi ⇒ neo lại. */
  tu: number;
  mocMs: number;
  /** Giá trị máy đuôi đăng vào store lần cuối — store khác nó nghĩa là có người kéo REC. */
  daDang: number;
}

/**
 * MÁY GIỮ KHUNG (HM-FC-07): trạng thái sống của một cú phát QUA phần giữ khung đầu/cuối của một clip.
 *
 * Cùng khuôn máy đuôi — hình ĐỨNG (thẻ `<video>` dừng ở khung biên: khung đầu / khung cuối của clip, đúng khung
 * `tpad` nhân bản trong file ra), đồng hồ đổi sang `performance.now()`, playhead store tiến theo nó ở nhịp
 * `PUBLISH_INTERVAL_MS`, vòng bed đọc playhead ấy (`trongDuoi` của `AudioBed` gồm cả máy này). Khác máy đuôi ở hai
 * chỗ: KHÔNG che đen (khung đứng là HÌNH của clip), và hết phần giữ thì phát TIẾP — đầu ⇒ `play()` footage; cuối ⇒
 * đúng việc thẻ làm khi ra khỏi clip (nhảy clip kế / vào đuôi / dừng).
 */
interface GiuPhat {
  phan: 'dau' | 'cuoi';
  segId: string;
  /** Giây thước kết thúc phần giữ. */
  den: number;
  /** Neo đồng hồ: giây thước `tu` ứng với `performance.now()` = `mocMs`. Kéo REC trong phần giữ ⇒ neo lại. */
  tu: number;
  mocMs: number;
  /** Giá trị máy đăng vào store lần cuối — store khác nó nghĩa là có người kéo REC. */
  daDang: number;
}

type AudioBedProps = {
  masterVolume: number;
  masterMuted: boolean;
  /**
   * The element the picture is playing on. The beds are held against ITS clock, live, rather than
   * against the store playhead — see `AUDIO_SETTLE_SEC`.
   */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Máy đuôi đang chạy (khác null) ⇒ đồng hồ của bed là playhead store, không phải `<video>`. */
  duoiRef: React.RefObject<DuoiPhat | null>;
  /** Máy GIỮ KHUNG đang chạy (HM-FC-07) ⇒ cùng luật với máy đuôi: hình đứng, đồng hồ của bed là playhead store. */
  giuRef: React.RefObject<GiuPhat | null>;
};

/**
 * ═══ CỬA ĐO CHO GATE `check:cut:bed:app` ═══════════════════════════════════════════════════════
 *
 * jsdom coi `currentTime` như một Ô NHỚ (gán là xong), còn đường thật là một cú SEEK BẤT ĐỒNG BỘ trên
 * `asset://` có quyền từ chối — gate jsdom xanh không chứng minh bed nghe đúng chỗ, nên phép đo phải chạy
 * trong WKWebView thật, nơi không có `act()` để soi biến cục bộ. `audible` là biểu thức BA VẾ
 * (`!track.isMuted && !masterRef.muted && moc.nghe`) sống trọn trong vòng rAF này; không có cửa thì từ
 * ngoài chỉ thấy HẬU QUẢ (bed câm), không thấy VẾ NÀO sai.
 *
 * Giá: một lần đọc thuộc tính trên `globalThis` mỗi KHUNG (không phải mỗi dải); cửa đóng thì không object
 * nào được dựng.
 */
export interface MauDoBed {
  trackId: string;
  /** Giây trên thước mà vòng lặp đang tính cho — đồng hồ CỦA HÌNH, không phải playhead store. */
  now: number;
  nghe: boolean;
  trongFile: number;
  amLuong: number;
  trackMuted: boolean;
  masterMuted: boolean;
  masterVolume: number;
  audible: boolean;
  /** `element.currentTime − moc.trongFile` — lệch thật giữa cái đang đọc và cái phải đọc. */
  drift: number;
  /**
   * Lượng NGẮM TRƯỚC bed này đang mang — xem `AUDIO_START_LEAD_MAX_SEC`.
   *
   * Cửa «bed đỗ sẵn đúng chỗ» của gate phải trừ ĐÚNG con số này chứ không phải một hằng đoán; suy `lead` từ
   * cột «lệch đầu» chỉ đúng khi mốc đầu pha tình cờ rơi vào lúc bed đã đỗ mà chưa spin-up xong.
   */
  lead: number;
  /** Lượt khởi động này đã chốt xong cửa sổ đo `drift` chưa — xem `AUDIO_SETTLE_WINDOW_MS`. */
  settled: boolean;
  ct: number;
  paused: boolean;
  rs: number;
  seeking: boolean;
  loi: number | null;
}
type ChuDoBed = { __skyDoBed?: (mau: MauDoBed) => void };

/**
 * TỐC ĐỘ CỦA DẢI lên thẻ <audio>. Trả về `rate`.
 *
 * Dải tách từ clip đổi tốc độ phát ở `playbackRate = rate`, giữ cao độ theo công tắc của clip — cùng cặp
 * thuộc tính mà thẻ <video> của clip ấy dùng, và cùng con số `atempo`/`asetrate` mà `musicSteps` dựng, nên
 * nghe thử ≡ file ra.
 *
 * ĐƠN VỊ CỦA CẦU CHÌ KHÔNG ĐỔI, và đó là lý do có hàm này thay vì một dòng gán: mọi ngưỡng của `AudioBed`
 * (`AUDIO_SETTLE_SEC`, `AUDIO_RESYNC_SEC`, `lead` và trần của nó) đo bằng giây đồng hồ thật — độ trễ
 * spin-up của thẻ trong WKWebView. Thẻ chạy 2× thì 0,2 s đồng hồ là 0,4 s file, nên người gọi CHIA độ lệch
 * file cho `rate` trước khi so và NHÂN `lead` với `rate` khi ngắm. Ở 1× phép chia/nhân là chính xác, và bed
 * nhạc thường không có ghi nào mới (`playbackRate` vốn là 1, `preservesPitch` không bị đụng).
 */
function datTocDoThe(element: HTMLAudioElement, track: MusicTrack): number {
  const rate = rateCuaClip(track);
  if (element.playbackRate !== rate) element.playbackRate = rate;
  if (rate !== 1) {
    const giu = track.tocDo?.giuCaoDo !== false;
    const the = element as HTMLAudioElement & { preservesPitch?: boolean };
    if (the.preservesPitch !== giu) the.preservesPitch = giu;
  }
  return rate;
}

/**
 * Plays the music beds under the picture, so the mix can be heard before it is committed.
 *
 * It honours exactly what the exporter honours, and the two must not diverge: `sourceOffsetSec` (where
 * inside the file the bed starts), `volume`, `fadeInSec` / `fadeOutSec`, and the bed's window on the
 * timeline. It deliberately does NOT invent a clock — the playhead belongs to the `<video>` element (or
 * the tail machine), so with no source loaded the beds stay silent rather than drifting off on their own.
 *
 * Its own component so the per-frame loop cannot pull the player's render tree with it, and a ref map
 * rather than state so a bed appearing or disappearing is the only thing that re-renders. `memo` on top,
 * because the player re-renders on every published playhead tick: without it React re-creates the
 * `<audio>` ref callbacks ~15 times a second and detaches and re-attaches every bed on each commit.
 */
const AudioBed = React.memo(function AudioBed({
  masterVolume,
  masterMuted,
  videoRef,
  duoiRef,
  giuRef,
}: AudioBedProps) {
  // Only beds that have something to play. A placeholder track with an empty `audioUrl` would give
  // `<audio src="">`, which resolves to the document itself and fires a media error.
  const musicTracks = useStore((s) => s.musicTracks).filter((track) => Boolean(track.audioUrl));
  const isPlaying = useStore((s) => s.isPlaying);
  const elementsRef = useRef(new Map<string, HTMLAudioElement>());
  const runRef = useRef(new Map<string, BedRun>());
  /**
   * Callback ref phải ổn định theo id. Nếu dựng inline trong `.map`, mỗi lần kéo bed làm component
   * render lại thì React gọi callback cũ với null rồi callback mới với cùng element; teardown ở
   * nhánh null sẽ biến một cú MOVE thành bỏ src/load lại — chính là tiếng khựng đang cần loại.
   */
  const elementRefCallbacks = useRef(
    new Map<string, (element: HTMLAudioElement | null) => void>(),
  );
  /**
   * Per bed, how far ahead of the picture to place it when starting it — see
   * `AUDIO_START_LEAD_MAX_SEC`. Deliberately NOT cleared when the loop stops: a stop/start is
   * exactly the moment the number it learned last time pays for itself.
   */
  const leadsRef = useRef(new Map<string, number>());
  /** Dải nào đã kêu «không phát được» trong lượt chạy này — xem chỗ gọi `play()`. */
  const daBaoPhat = useRef(new Set<string>());
  const masterRef = useRef({ volume: masterVolume, muted: masterMuted });
  /* HÀNG CÂM đi qua REF, không qua deps của vòng lặp — cùng lẽ với `masterRef` ngay dưới: một
     cú bấm câm mà dựng lại cả vòng là trả lại độ trễ khởi động ~0,3 s của thẻ <audio> trong
     WKWebView. Và câm KHÔNG gỡ element (y như `track.isMuted` xưa nay), chỉ hạ `audible`. */
  const tracks = useStore((s) => s.tracks);
  const tracksRef = useRef(tracks);

  // Through a ref, so moving the preview fader does not tear down and rebuild the loop below.
  useEffect(() => {
    masterRef.current = { volume: masterVolume, muted: masterMuted };
  }, [masterVolume, masterMuted]);
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  const hasTracks = musicTracks.length > 0;

  /* Vòng rAF chỉ chạy khi ĐANG PHÁT, mà câu hỏi «vì sao dải này im» hay được hỏi lúc đang DỪNG.
     Nhịp 250 ms này lấp đúng khoảng ấy: nó không tính toán gì, chỉ chép năm con số của thẻ ra
     sổ. Dừng hẳn khi không còn dải nào. */
  useEffect(() => {
    if (!hasTracks) return;
    const chep = () => {
      for (const [id, el] of elementsRef.current.entries()) {
        const cu = SO_BED.get(id);
        SO_BED.set(id, {
          co: true,
          paused: el.paused,
          readyState: el.readyState,
          volume: el.volume,
          muted: el.muted,
          currentTime: el.currentTime,
          loi: el.error ? el.error.code : null,
          mang: el.networkState,
          // Hai vế này chỉ vòng rAF biết; giữ lại giá trị gần nhất thay vì bịa ra `null`.
          nghe: cu?.nghe ?? null,
          mong: cu?.mong ?? null,
        });
      }
    };
    chep();
    /* NHỊP CHỈ ĐỂ VẼ ⇒ NGỦ KHI BỊ CHE (§A-13). `SO_BED` là sổ CHẨN ĐOÁN, người đọc duy nhất là ô chẩn đoán
       trong `BangNhac` — cũng ngủ theo cùng luật. Không quyết định phát/dừng nào đọc sổ này (vòng rAF mới
       điều khiển tiếng), nên ngủ ở đây không đóng băng việc nền nào; `chep()` chạy lại ngay lúc hiện để
       mẫu không ôi. */
    return moNhip(chep, { msHien: NHIP_DOC_MS });
  }, [hasTracks, musicTracks.length]);

  const refCuaTrack = (id: string): ((element: HTMLAudioElement | null) => void) => {
    const daCo = elementRefCallbacks.current.get(id);
    if (daCo) return daCo;
    const cb = (element: HTMLAudioElement | null) => {
      if (element) {
        /* AN ELEMENT TAKING THE ROLE MUST BE CLEAN: reset `muted` to `false` on attach. Nothing else resets it
           (the rAF loop only writes `volume`, and only WHILE PLAYING), so an element still `muted` here is a lane
           that is SILENT FOREVER — «detached the audio and hear nothing». The element goes through the detach
           branch below AT MOUNT: `main.tsx` wraps `<App>` in `React.StrictMode`, which attaches the ref →
           DETACHES → attaches again; a bench mounting `VideoPlayer` without StrictMode never runs that detach
           (`docs/BAY-CHUNG.md` §C-45). */
        element.muted = false;
        elementsRef.current.set(id, element);
        return;
      }
      /* NHÁNH DỌN CHỈ ĐƯỢC LÀM THỨ VÔ HẠI NẾU THẺ QUAY LẠI: chỉ `pause()`.
         Callback ref nhận `null` KHÔNG có nghĩa thẻ sắp biến mất: React gọi nó cả khi GỠ RỒI GẮN LẠI cùng
         một thẻ, và dưới `StrictMode` chuyện ấy xảy ra NGAY LÚC MOUNT, mọi lần. Dọn thêm ở đây là hai bệnh IM
         LẶNG (mọi con số khác vẫn đẹp: `volume` đúng, `paused` false, `readyState` 4):
           · `muted = true` — dải câm vĩnh viễn (xem nhánh gắn ở trên);
           · `removeAttribute('src')` — React chỉ ghi thuộc tính khi PROP ĐỔI, nên gắn lại mà url không đổi
             thì thẻ ở lại KHÔNG CÓ NGUỒN.
         Thu hồi tài nguyên do React lo: bed bị xoá thật thì thẻ rời cây DOM và trình duyệt giải phóng nó. */
      const cu = elementsRef.current.get(id);
      if (cu) cu.pause();
      elementsRef.current.delete(id);
      runRef.current.delete(id);
      leadsRef.current.delete(id);
    };
    elementRefCallbacks.current.set(id, cb);
    return cb;
  };

  /* ═══ ĐỖ SẴN BED KHI TRANSPORT ĐANG DỪNG ═══════════════════════════════════════════════════════
   *
   * `currentTime =` + `play()` gọi CÙNG LÚC người dựng bấm play, trên một element chưa đọc byte nào của
   * đoạn ấy, thì đồng hồ thẻ còn đứng thêm ~300 ms sau `playing` (sổ sự kiện của thẻ, `check:cut:bed:app`)
   * và bed lệch đều ~0,33 s suốt lượt — không cầu chì nào nắn, vì `AUDIO_RESYNC_SEC` là 2 s còn
   * `AUDIO_START_LEAD_*` chỉ học nửa bước mỗi lần khởi động. Element đang DỪNG thì một cú seek là MIỄN
   * PHÍ (không mẫu nào ra loa), nên cú seek được dời lên SỚM: bed đỗ sẵn tại điểm sẽ phát ngay khi thước
   * dừng ở đó, và bấm play chỉ còn là `play()`.
   *
   * BA CẦU CHÌ:
   *   · effect chỉ sống khi `!isPlaying` — không thêm mạch nào vào lúc đang phát;
   *   · `AUDIO_EDIT_SETTLE_MS` hoãn: một cú kéo dải là ~60 lần `set` một giây, seek theo từng lần là
   *     «262 cú seek trong 3 giây» mà nhánh `paused` bên dưới kể;
   *   · đỗ tại `trongFile + lead` — CÙNG con số nhánh `paused` sẽ nhắm tới, nên lúc bấm play
   *     `|drift − lead|` đã dưới `AUDIO_SETTLE_SEC` và KHÔNG có cú seek thứ hai nào.
   *
   * `useStore.subscribe` chứ không `useStore(selector)`: một selector `currentTime` ở đây là `AudioBed`
   * render lại 15 lần một giây — đúng thứ `React.memo` ở trên sinh ra để chặn.
   */
  useEffect(() => {
    if (!hasTracks || isPlaying) return;
    const elements = elementsRef.current;
    const leads = leadsRef.current;
    let hen = 0;
    const doXe = () => {
      const { currentTime, musicTracks: live } = useStore.getState();
      for (const track of live) {
        const element = elements.get(track.id);
        // `!element.paused` là bed của một mạch khác (đổi nguồn giữa chừng): không giành element.
        if (!element || !element.paused) continue;
        const moc = mocNhac(track, currentTime);
        if (!moc.nghe) continue;
        // `lead` là giây ĐỒNG HỒ ⇒ ×rate khi ngắm trong file; độ lệch file ÷rate trước khi so.
        const rateDai = datTocDoThe(element, track);
        const dich = moc.trongFile + (leads.get(track.id) ?? mocLeadPhien) * rateDai;
        if (Math.abs(element.currentTime - dich) / rateDai > AUDIO_SETTLE_SEC) element.currentTime = dich;
      }
    };
    const hoan = () => {
      window.clearTimeout(hen);
      hen = window.setTimeout(doXe, AUDIO_EDIT_SETTLE_MS);
    };
    hoan();
    const huy = useStore.subscribe(hoan);
    return () => {
      window.clearTimeout(hen);
      huy();
    };
  }, [hasTracks, isPlaying]);

  /**
   * `isPlaying` is a dependency: stopped means stopped. Gated on `hasTracks` alone, the loop runs at the
   * display refresh rate for the rest of the session once a bed exists (120 iterations a second with the
   * transport stopped and the app idle). The teardown pauses every bed, which is all those frames would
   * have discovered.
   */
  useEffect(() => {
    if (!hasTracks || !isPlaying) return;
    const elements = elementsRef.current;
    const runs = runRef.current;
    let frame = 0;
    /** Giây thước mà vòng lặp thấy lần trước, và `performance.now()` lúc nó ĐỔI. */
    const mocThuoc = { giay: Number.NaN, luc: 0 };
    /** MẪU NHỊP TRƯỚC của thước (giây · giờ thật · dấu seek của store) — xem `NHAY_DU_SEC`.
     *  `NaN` = nhịp đầu của lượt chạy: chưa có gì để so ⇒ không có cú nhảy nào. */
    const mauTruoc = { now: Number.NaN, gio: 0, gen: 0 };
    /** Dấu seek đã thấy mà thước CHƯA đáp — xem `NHAY_CHO_DAP_MS`. `han` 0 = không nợ dấu nào. */
    const seekCho = { han: 0, du: 0 };
    /** GIỜ THƯỚC CÒN NỢ: quãng giờ thật vừa trôi mà thước CHƯA đi — nó được quyền đi bù trong
     *  `NHAY_CHO_DAP_MS` mà không bị gọi là nhảy. Hai ngăn nửa-cửa-sổ (`truoc` · `nay`, ngăn `nay`
     *  mở lúc `moc`): khoản nợ cũ rơi ra sau 250–500 ms mà không cần một mảng nào trong vòng rAF.
     *  Xem khối «THƯỚC CÓ NHẢY KHÔNG» dưới. */
    const noThuoc = { truoc: 0, nay: 0, moc: 0 };
    /** Clip trên thước ở nhịp trước + mối nối đang CHỜ neo lại bed — xem `NEO_NOI_CHAY_SEC`. `tu`/`den` nhớ khoảng của
     *  clip vừa tra (cùng mẹo `clipDaTraRef`): nhịp sau còn trong khoảng ấy và `segments` cùng tham chiếu ⇒ không duyệt mảng. */
    const noi = { segs: null as unknown, id: '', tu: 0, den: -1, cho: false, dau: 0 };

    const step = () => {
      // Cửa đo, đọc MỘT LẦN mỗi khung (không phải mỗi dải) — xem khối `MauDoBed` ở trên.
      const doBed = (globalThis as ChuDoBed).__skyDoBed;
      // Read live rather than subscribing: this runs per frame and a subscription would put the
      // whole player back in the playback render loop the narrow selectors exist to keep it out of.
      const stBed = useStore.getState();
      const { currentTime, musicTracks: live, previewSourceId, overlays, nhayGen } = stBed;
      const { segments, sources } = phatCua(stBed);

      /**
       * The PICTURE's own clock, mapped to the timeline exactly as `publishFromElement` maps it.
       *
       * The store playhead is that same number republished at 15 Hz; aiming a bed at it plants every bed a
       * frame or two late — see `AUDIO_SETTLE_SEC`. It stays as the fallback when there is no element to
       * read: a bed must never invent a clock of its own.
       *
       * Map NGƯỢC phải giới hạn theo nguồn đang preview: element chứa file B mà map mù qua cửa sổ source của
       * clip file A là bed được đặt theo một đồng hồ nói dối. Ngoài mọi clip của nguồn preview thì element
       * không có quyền phát biểu: rơi về playhead store.
      */
      const video = videoRef.current;
      const mainSourceId = sources[0]?.id ?? null;
      const previewKey = previewKeyOf(previewSourceId, mainSourceId);
      // Cầu chì: WebKit có thể báo hết file trước nhịp state-machine kế tiếp. Một clock hình đã
      // `ended` và không còn clip kế tiếp thì không bao giờ được tiếp tục làm master cho audio bed.
      // Nếu còn clip nguồn khác, giữ nhạc liền mạch trong lúc player hoán đổi source.
      /* Cùng CỬA SỔ NÓI DỐI của `dongHoNguon`: `video?.ended` của element nguồn CŨ đọc qua bản đồ clip của
         nguồn MỚI tuyên «hết timeline» sớm cả một clip. `null` = chưa có đồng hồ đáng tin ⇒
         `autoAdvanceDecision` trả `wait`, bed giữ nguyên nhịp trong lúc player hoán đổi khe (không pause ⇒
         không trả lại ~0,3 s khởi động của thẻ `<audio>` trong WKWebView). */
      const dongHoHinh = dongHoNguon(video, useStore.getState().videoUrl);
      const endedDecision = video?.ended
        ? autoAdvanceDecision(
            segments,
            currentTime,
            dongHoHinh,
            previewKey,
            mainSourceId,
          )
        : null;
      /* ĐUÔI HÌNH: hình đã hết nhưng add-in còn xa hơn ⇒ KHÔNG dừng bed. Đồng hồ đổi sang playhead store —
         chính nhánh fallback «không có element để đọc» ngay dưới, lần này cố ý — và máy đuôi trong
         VideoPlayer đẩy playhead ấy đi. Hỏi `quyetDinhHetHinh` ngay tại khung `ended` đầu tiên chứ không đợi
         `duoiRef` được gắn: bed bị pause giữa hai khung ấy thì lúc chạy lại phải trả ~0,3 s khởi động của
         thẻ <audio> — một lỗ tiếng đúng ở mối nối hết hình. */
      const trongDuoi =
        duoiRef.current !== null ||
        giuRef.current !== null ||
        (endedDecision?.kind === 'done' &&
          quyetDinhHetHinh(endedDecision.timelineEnd, overlays, live).kind === 'duoi');
      if (endedDecision?.kind === 'done' && !trongDuoi) {
        for (const element of elements.values()) {
          if (!element.paused) element.pause();
        }
        // Không có thước ở nhịp này ⇒ nhịp sau không có gì để so.
        mauTruoc.now = Number.NaN;
        seekCho.han = 0;
        noThuoc.truoc = 0;
        noThuoc.nay = 0;
        frame = requestAnimationFrame(step);
        return;
      }
      const mapped =
        !trongDuoi && dongHoHinh !== null
          ? publishTimelineTarget(
              segments,
              dongHoHinh,
              previewKey,
              mainSourceId,
              // Cùng gợi ý với `publishFromElement`: bed phải đọc CÙNG một thước với người đăng
              // nó, nếu không thì ở bố cục trùng vùng file bed thấy một bước lùi 2 giây mỗi vòng.
              currentTime,
            )
          : null;
      const now = mapped ?? currentTime;

      /* THƯỚC CÓ ĐANG CHẠY KHÔNG — xem `DONG_HO_DUNG_MS`. Đo trên chính con số vòng lặp này dùng
         (`now`), không phải trên `isPlaying`: cờ ấy có thể treo bật trong khi không còn gì nhích. */
      const gio = performance.now();
      /** Thước vừa chạy lại sau một nhịp ĐỨNG đáng kể — xem `KHUNG_DUNG_NAN_MS`. */
      let vuaChayLai = false;
      if (!(Math.abs(now - mocThuoc.giay) < 1e-6)) {
        /* «ĐỨNG» = GIỜ THƯỚC MẤT (xem `KHUNG_DUNG_NAN_MS`): giờ thật trôi từ lần cuối thước đổi, TRỪ quãng
           thước vừa đi. Nhịp rAF trễ 300 ms mà thước đi đủ 0,3 s ⇒ mất 0 ⇒ không phải «vừa chạy lại». Đi lùi
           thì vế trừ âm ⇒ vẫn đúng, nhưng ca ấy phép «nhảy» dưới nhận trước và bed đã `pause()` nên nhánh
           nắn-khi-đang-chạy không tới lượt. */
        if (mocThuoc.luc > 0 && (gio - mocThuoc.luc) - (now - mocThuoc.giay) * 1000 > KHUNG_DUNG_NAN_MS) {
          vuaChayLai = true;
          /* NỢ GIỜ ĐÃ ĐƯỢC THANH TOÁN — XOÁ SỔ (gate `check:cut:tachtieng` §16k″). Thước đã CHỨNG MINH nó MẤT
             quãng giờ ấy chứ không nợ: nó chạy lại mà không đi bù, và nhánh 5 ngay dưới nắn bed về chỗ mới. Để
             khoản ấy nằm lại trong sổ là phát cho một cú nhảy THẬT ngay sau đó tấm vé qua cửa (hình khựng 0,3 s
             rồi thước tự sang clip kế qua khe trống 0,4 s ⇒ 0 pause, 0 nắn, nhạc lệch 400 ms tới tận cầu chì 2 s).
             Ca «đứng rồi ĐI BÙ» (§16j) không đi qua đây: đi bù ⇒ vế trừ triệt tiêu ⇒ không phải «vừa chạy lại»,
             nợ giữ nguyên và vẫn được tiêu. */
          noThuoc.truoc = 0;
          noThuoc.nay = 0;
        }
        mocThuoc.giay = now;
        mocThuoc.luc = gio;
      }
      const dongHoDung = mocThuoc.luc > 0 && gio - mocThuoc.luc > DONG_HO_DUNG_MS;

      /* ═══ THƯỚC CÓ NHẢY KHÔNG — MỘT LẦN MỖI NHỊP, TRÊN THƯỚC ═══════════════════════════════════════
         Xem `NHAY_DU_SEC`. Giây TIMELINE, nên không dính tốc độ của dải nào; giờ thật trôi giữa hai nhịp
         được TRỪ RA, nên nhịp trễ không đóng vai cú seek.

         `noThuoc` — THƯỚC ĐẾN TRỄ MỘT NHỊP VẪN LÀ ĐI ĐÚNG GIỜ. Khi thước là playhead của store (máy đuôi,
         cửa sổ nói dối của `dongHoNguon`, thẻ vừa ra khỏi clip) thì người ĐĂNG nó là một callback KHÁC, chạy
         SAU vòng này trong cùng khung (effect con đăng rAF trước effect cha). Sau một nhịp trễ 300 ms: nhịp k
         thước đứng (chưa ai đăng), nhịp k+1 thước đi 0,3 s trong 16 ms — nhìn từng nhịp là «nhảy», nhìn cả
         hai thì thước chỉ ĐI BÙ quãng giờ thật nó vừa nợ. Mối nối nguồn cùng hình dạng: store đứng tại mốc
         cắt suốt lượt commit hoán đổi khe, rồi đồng hồ thẻ MỚI nhận vai ở đúng chỗ giờ thật đã tới. Bed chạy
         theo giờ thật suốt quãng ấy, nên đi bù xong là hai bên KHỚP — pause lúc ấy mới là làm lệch.
         Nợ sống tối đa `NHAY_CHO_DAP_MS` (hai ngăn nửa cửa sổ), có trần: hình khựng THẬT (mất giờ không đòi
         lại) không được để dành làm vé cho một cú nhảy về sau. Đi bù thì trả ngăn CŨ trước. */
      const coMau = Number.isFinite(mauTruoc.now);
      const dWall = coMau ? (gio - mauTruoc.gio) / 1000 : 0;
      const dNow = coMau ? now - mauTruoc.now : 0;
      if (gio - noThuoc.moc >= NHAY_CHO_DAP_MS / 2) {
        noThuoc.truoc = gio - noThuoc.moc >= NHAY_CHO_DAP_MS ? 0 : noThuoc.nay;
        noThuoc.nay = 0;
        noThuoc.moc = gio;
      }
      const thuocNhay =
        coMau && (dNow < -NHAY_DU_SEC || dNow - dWall > NHAY_DU_SEC + noThuoc.truoc + noThuoc.nay);
      if (thuocNhay) {
        noThuoc.truoc = 0;
        noThuoc.nay = 0;
      } else if (dWall > dNow) {
        // TRẦN ĐẶT TRÊN TỔNG hai ngăn, không trên từng ngăn: trần từng ngăn cho dải chạy tới 0,2 + 2 × 0,5 =
        // 1,2 s, gấp sáu lần quãng commit lớn nhất đo được (445 ms).
        noThuoc.nay = Math.max(0, Math.min(NHAY_CHO_DAP_MS / 1000 - noThuoc.truoc, noThuoc.nay + (dWall - dNow)));
      } else {
        const tra = dNow - dWall;
        const tuCu = Math.min(noThuoc.truoc, tra);
        noThuoc.truoc -= tuCu;
        noThuoc.nay = Math.max(0, noThuoc.nay - (tra - tuCu));
      }
      if (coMau && nhayGen !== mauTruoc.gen) {
        seekCho.han = gio + NHAY_CHO_DAP_MS;
        seekCho.du = 0;
      }
      /** Cú seek NHỎ có chủ ý: store đã đóng dấu VÀ thước lệch khỏi giờ thật quá một khung. */
      let seekNho = false;
      if (seekCho.han > 0) {
        seekCho.du += dNow - dWall;
        if (thuocNhay || Math.abs(seekCho.du) > AUDIO_SETTLE_SEC) {
          seekNho = !thuocNhay;
          seekCho.han = 0;
          // Một cú seek có chủ ý mở sổ mới: giờ thước nợ TRƯỚC nó không còn nghĩa gì.
          noThuoc.truoc = 0;
          noThuoc.nay = 0;
        } else if (gio > seekCho.han) {
          seekCho.han = 0;
        }
      }
      mauTruoc.now = now;
      mauTruoc.gio = gio;
      mauTruoc.gen = nhayGen;

      /* MỐI NỐI HÌNH — một lần mỗi nhịp (xem `NEO_NOI_CHAY_SEC`). Trong đuôi/giữ khung không có hình để neo. */
      let neoNoi = false;
      if (!trongDuoi) {
        if (!(noi.segs === segments && now >= noi.tu && now < noi.den)) {
          /* Clip xuất được; chưa cắt thì THANH NGUỒN (xem nguồn thô nối nhau cũng qua mối nối hình). Không hỏi nhóm: đầu
             mục trùm cả hàng con nên sẽ thắng phép tra và không bao giờ «đổi clip». */
          const clip = exportableSegmentAt(segments, now) ?? segments.find(
            (x) => x.isSource && !x.isGroup && now >= x.timelineStart && now < x.timelineStart + displayDuration(x),
          );
          noi.segs = segments;
          if (clip) {
            if (noi.id !== '' && clip.id !== noi.id && !thuocNhay && !seekNho) { noi.cho = true; noi.dau = clip.timelineStart; }
            noi.id = clip.id;
            noi.tu = clip.timelineStart;
            noi.den = clip.timelineStart + (clip.isSource ? displayDuration(clip) : segmentDuration(clip));
          } else {
            noi.tu = 0;
            noi.den = -1;
          }
        }
        if (noi.cho && now >= noi.dau + NEO_NOI_CHAY_SEC) {
          noi.cho = false;
          neoNoi = true;
        }
      }
      // Cú nhảy/seek có chủ ý tự nắn bed ở nhánh của nó — mối nối đang chờ (nếu có) hết nghĩa.
      if (thuocNhay || seekNho) noi.cho = false;

      for (const track of live) {
        const element = elements.get(track.id);
        if (!element) continue;

        let run = runs.get(track.id);
        if (!run) {
          run = {
            settled: false,
            lastCt: -1,
            runningSince: 0,
            // −∞ chứ không 0: `performance.now()` đếm từ lúc TRANG nạp, nên `at - 0 >= 1000` là
            // SAI trong đúng giây đầu tiên của phiên — bed bấm play ngay sau khi mở app không có
            // quyền khởi động, và ngồi im tới khi đồng hồ trang qua mốc 1 s.
            lastPlayAttempt: Number.NEGATIVE_INFINITY,
            lastResyncAt: 0,
            lastWanted: -1,
            bienTap: dauBienTap(track),
            suaLuc: 0,
            mauDrift: [],
            neoLuc: 0,
          };
          runs.set(track.id, run);
        }

        /* MỘT CÔNG THỨC, DÙNG CHUNG VỚI EXPORTER — `core/nhacMoc.ts`: «giây này đọc tới đâu, to nhỏ bao
           nhiêu». Hai bản chép tay chỉ khớp nhau ở ca dải nằm khít clip; gate `check:cut:tachtieng §9` lấy
           mẫu CẢ HAI tại N mốc và bắt bằng nhau. */
        const moc = mocNhac(track, now);
        /* Hàng CÂM cũng phải im — cùng luật với `isMuted` của chính dải: nghe thấy một thứ file ra không có
           là màn hình nói dối bằng tai. */
        const audible =
          !track.isMuted && !trackCam(tracksRef.current, track.trackId) && !masterRef.current.muted && moc.nghe;
        /* Sổ chẩn đoán — xem `services/bedChanDoan.ts`. Ghi vào một `Map` trần, KHÔNG qua store: nhịp này là
           60 lần/giây mỗi dải, một `set()` ở đây kéo cả cây React chạy theo rAF, đúng thứ `AudioBed` được tách
           ra để tránh. */
        SO_BED.set(track.id, {
          co: true,
          paused: element.paused,
          readyState: element.readyState,
          volume: element.volume,
          muted: element.muted,
          currentTime: element.currentTime,
          loi: element.error ? element.error.code : null,
          mang: element.networkState,
          nghe: moc.nghe,
          mong: moc.trongFile,
        });
        if (doBed) {
          doBed({
            trackId: track.id,
            now,
            nghe: moc.nghe,
            trongFile: moc.trongFile,
            amLuong: moc.amLuong,
            trackMuted: track.isMuted,
            masterMuted: masterRef.current.muted,
            masterVolume: masterRef.current.volume,
            audible,
            drift: Number.isFinite(element.currentTime) ? element.currentTime - moc.trongFile : NaN,
            lead: leadsRef.current.get(track.id) ?? mocLeadPhien,
            settled: run.settled,
            ct: element.currentTime,
            paused: element.paused,
            rs: element.readyState,
            seeking: element.seeking,
            loi: element.error ? element.error.code : null,
          });
        }
        const at = performance.now();
        // DẤU BIÊN TẬP đọc TRƯỚC cửa `audible`: một dải vừa bị kéo ra ngoài cửa sổ nghe rồi kéo
        // trở lại vẫn phải nhớ là nó đã đổi, chứ không được coi như chưa ai đụng vào.
        const dau = dauBienTap(track);
        if (run.bienTap !== dau) {
          run.bienTap = dau;
          run.suaLuc = at;
        }

        if (!audible) {
          if (!element.paused) element.pause();
          // Leaving the bed's window ends the run, so re-entering it aligns and settles again —
          // including the retry gate, or coming back to a bed would wait up to a second in silence.
          run.settled = false;
          // Bộ đệm cửa sổ đo phải rỗng theo: mấy mẫu dở dang của lượt vừa chết là mẫu đo một
          // `lead` KHÁC, trộn vào lượt sau là làm bẩn đúng con số cả bản sửa bộ học lead dựa vào.
          run.mauDrift.length = 0;
          run.lastCt = -1;
          run.runningSince = 0;
          run.lastPlayAttempt = Number.NEGATIVE_INFINITY;
          run.lastResyncAt = 0;
          run.lastWanted = -1;
          run.neoLuc = 0;
          // Ra khỏi cửa sổ nghe = hết một lượt chạy ⇒ lần vào lại được quyền kêu lần nữa.
          daBaoPhat.current.delete(track.id);
          // `suaLuc` CỐ Ý không xoá: ra khỏi cửa sổ rồi vào lại vẫn phải nắn theo số mới.
          continue;
        }

        /* LƯỚI THỨ HAI cho `muted` — cùng lẽ với dòng `element.volume` ngay dưới: đây là chỗ
           DUY NHẤT biết chắc dải này phải nghe được, nên nó cũng phải là chỗ sửa nếu trạng thái
           thẻ lệch. Rẻ: một phép so mỗi khung, ghi chỉ khi thật sự lệch. */
        if (element.muted) element.muted = false;
        const level = clamp(moc.amLuong * masterRef.current.volume, 0, 1);
        // Only on a change. With no fade running this is the same number every frame: measured
        // 7484 writes across one 62 s playback, of which 0 changed the value.
        if (element.volume !== level) element.volume = level;

        const wanted = moc.trongFile;
        /* TỐC ĐỘ CỦA DẢI — xem `datTocDoThe`. Từ dòng này `drift` và `lead` là giây ĐỒNG HỒ; mọi cú seek ngắm
           `wanted + lead × rateDai`. Ở 1× mọi phép giữ nguyên. */
        const rateDai = datTocDoThe(element, track);
        /* NHẢY = thước nhảy (tính một lần ở trên) · cú seek nhỏ có dấu · hoặc ĐÍCH CỦA RIÊNG DẢI NÀY dịch mà
           thước không dịch (người dựng dời/sửa dải > 0,2 s trong một nhịp). Vế thứ ba ÷`rateDai` rồi trừ
           `dNow`: giây đồng hồ, không dính tốc độ dải, không dính nhịp trễ. Lượt chạy mới (`lastWanted` −1)
           không có gì để so. */
        const timelineNhay =
          run.lastWanted >= 0 &&
          (thuocNhay || seekNho || Math.abs((wanted - run.lastWanted) / rateDai - dNow) > NHAY_DU_SEC);
        run.lastWanted = wanted;
        // Nhảy playhead là một thay đổi có chủ ý: dừng trước rồi seek đúng một lần. Không để nhánh
        // đồng bộ đều đều đuổi theo vị trí cũ trong lúc element chạy.
        if (timelineNhay && !element.paused) element.pause();
        const drift = Number.isFinite(element.currentTime) ? (element.currentTime - wanted) / rateDai : 0;
        const lead = leadsRef.current.get(track.id) ?? mocLeadPhien;

        /* ═══ THƯỚC ĐỨNG ⇒ BED ĐỖ ═══════════════════════════════════════════════════════════════════
           Đứng TRƯỚC cả nhánh `paused` lẫn cầu chì `AUDIO_RESYNC_SEC`, vì nó trả lời câu hỏi mà cả hai nhánh
           ấy đều giả định đã có câu trả lời. `lastPlayAttempt` về −∞ để lúc thước chạy lại bed được phát
           NGAY, không phải xếp hàng sau cổng thử-lại 1 giây. */
        if (dongHoDung) {
          if (!element.paused) element.pause();
          const dich = wanted + lead * rateDai;
          if (Math.abs(element.currentTime - dich) / rateDai > AUDIO_SETTLE_SEC) element.currentTime = dich;
          run.settled = false;
          run.mauDrift.length = 0;
          run.lastCt = -1;
          run.runningSince = 0;
          run.lastResyncAt = 0;
          run.lastPlayAttempt = Number.NEGATIVE_INFINITY;
          run.neoLuc = 0;
          continue;
        }

        /* MỐI NỐI VỪA QUA (xem `KHUNG_DUNG_NAN_MS`): trong nhịp thước đứng, bed chạy một mình và giờ đi trước
           hình đúng chừng ấy. Nắn ĐÚNG MỘT LẦN, ngay tại mối nối — chỗ hình cũng đang khựng nên không ai nghe
           ra một cú seek. */
        if (
          vuaChayLai
          && !element.paused
          && Math.abs(drift) > AUDIO_SETTLE_SEC * 3
          && at - run.lastResyncAt >= AUDIO_RESYNC_COOLDOWN_MS
        ) {
          run.lastResyncAt = at;
          run.neoLuc = 0;
          element.currentTime = wanted;
        }

        /* MỐI NỐI HÌNH VỪA QUA ⇒ NEO LẠI MỘT LẦN (xem `NEO_NOI_CHAY_SEC`), ngắm trước giá của cú nắn (`mocNeoPhien`). */
        if (
          neoNoi
          && !element.paused
          && Math.abs(drift) > AUDIO_SETTLE_SEC
          && at - run.lastResyncAt >= AUDIO_RESYNC_COOLDOWN_MS
        ) {
          run.lastResyncAt = at;
          run.neoLuc = at;
          element.currentTime = wanted + mocNeoPhien * rateDai;
        } else if (run.neoLuc > 0 && at - run.neoLuc >= NEO_DO_SAU_MS) {
          // Đo lệch còn lại MỘT lần sau cú neo — thẻ đã đáp và chạy lại. Đang seek/dừng thì bỏ lượt đo này.
          if (!element.paused && !element.seeking) {
            mocNeoPhien = clamp(mocNeoPhien - drift * AUDIO_START_LEAD_DAMPING, 0, NEO_NGAM_TRAN_SEC);
          }
          run.neoLuc = 0;
        }

        /* ═══ CÚ KÉO ĐÃ BUÔNG ⇒ NẮN ĐÚNG MỘT LẦN ═══════════════════════════════════════════════════
           Không đi qua `AUDIO_RESYNC_SEC` (2 s) và không đi qua `AUDIO_RESYNC_COOLDOWN_MS`: hai cầu chì ấy
           canh SAI SỐ TRÔI của một bed đang chạy, còn đây là một CÚ SỬA của người dựng — dời 0,5 s vẫn phải
           nghe thấy dời 0,5 s. Chờ `AUDIO_EDIT_SETTLE_MS` để cả cú kéo chỉ tốn MỘT cú seek, không phải một cú
           mỗi khung (tiếng bị băm). */
        if (run.suaLuc > 0 && at - run.suaLuc >= AUDIO_EDIT_SETTLE_MS && !element.paused) {
          run.suaLuc = 0;
          if (Math.abs(drift) > AUDIO_SETTLE_SEC) {
            run.lastResyncAt = at;
            run.neoLuc = 0;
            element.currentTime = wanted;
          }
        }

        if (element.paused) {
          run.settled = false;
          run.mauDrift.length = 0;
          run.lastCt = -1;
          run.runningSince = 0;
          run.neoLuc = 0;
          // Element ĐANG DỪNG thì một cú seek là MIỄN PHÍ (không có mẫu nào đang ra loa), nên cú
          // sửa được phục vụ NGAY chứ không xếp hàng sau cổng thử-lại 1 giây.
          const suaCho = run.suaLuc > 0;
          if (suaCho) run.suaLuc = 0;
          // Both halves are behind the retry gate, and the alignment has to be: a bed whose block on the
          // timeline outlives its file (which `sourceDurationSec: 0` explicitly allows) sits paused past its
          // own end for ever, and seeking it every frame to a position the file does not contain measured 262
          // seeks in 3 s. `lastPlayAttempt` starts at −∞, so the first frame of a run still goes straight through.
          if (suaCho || at - run.lastPlayAttempt >= PLAY_RETRY_MS) {
            run.lastPlayAttempt = at;
            // The one seek taken by choice: a stopped element makes no sound, so it is free. Aimed
            // ahead by the lead this bed cost on its previous start, so it arrives ON the picture
            // rather than behind it — see AUDIO_START_LEAD_MAX_SEC.
            if (Math.abs(drift - lead) > AUDIO_SETTLE_SEC) element.currentTime = wanted + lead * rateDai;
            /* ═══ KHÔNG NUỐT CÚ TỪ CHỐI ═══════════════════════════════════════════════════════════════
               `play()` bị từ chối có hai nguyên nhân: chính sách autoplay, hoặc webview không giải mã nổi
               container. Cả hai làm dải CÂM VĨNH VIỄN trong khi dải vẫn vẽ sóng, không câm, 100% âm lượng, và
               mọi bàn đo đọc `audible === true` — vì `audible` là một PHÉP TÍNH, không phải quan sát về thẻ media.
               Nên `catch` phải NÓI. Nói ĐÚNG MỘT LẦN mỗi dải mỗi lượt chạy: cổng thử-lại bắn `play()` mỗi giây, và
               một hộp thoại mỗi giây tệ hơn im lặng. `daBaoPhat` được xoá khi lượt chạy của dải kết thúc (ra khỏi
               cửa sổ nghe / thước dừng), nên lần sau nó lại được quyền kêu. */
            void element.play().catch((err: unknown) => {
              if (daBaoPhat.current.has(track.id)) return;
              daBaoPhat.current.add(track.id);
              const ten = err instanceof Error ? err.name : String(err);
              storeNotice(
                'warn',
                'This track cannot be played ({reason}), so it stays silent.',
                { reason: ten || 'unknown' },
              );
            });
          }
          continue;
        }

        // `paused` goes false the instant `play()` is called, long before a sample is produced. The
        // clock advancing is the only honest signal that the bed is really running, and the residual
        // has to be read after that — and after AUDIO_SETTLE_AFTER_MS — or it measures the spin-up
        // rather than the offset the spin-up left behind.
        if (run.runningSince === 0 && run.lastCt >= 0 && element.currentTime > run.lastCt) {
          run.runningSince = performance.now();
        }
        run.lastCt = element.currentTime;

        if (!run.settled) {
          // Read, not corrected. Pulling a running element in costs another seek's worth of the same latency
          // and clicks while it does it; what the residual is genuinely good for is telling this bed's NEXT
          // start how far ahead to aim.
          //
          // GOM CẢ MỘT CỬA SỔ RỒI MỚI CHỐT — xem `AUDIO_SETTLE_WINDOW_MS`. `runningSince` là khung đầu tiên
          // thấy đồng hồ NHÍCH, mà một cú seek `asset://` vừa đáp cũng làm nó nhích — nên một mẫu đơn tại đó
          // đo đúng lúc bệnh chưa lộ, và `lead` chỉ học được một phần ba quãng đường.
          const doiDuoc = run.runningSince > 0 ? performance.now() - run.runningSince : -1;
          if (doiDuoc >= AUDIO_SETTLE_AFTER_MS) {
            // Trần `AUDIO_SETTLE_MAU_TOI_DA`: mảng này sống trong vòng rAF, một bed không bao giờ
            // chốt được cửa sổ mà mảng vẫn mọc là một rò rỉ — xem chú thích của hằng ấy.
            if (run.mauDrift.length < AUDIO_SETTLE_MAU_TOI_DA) run.mauDrift.push(drift);
            if (doiDuoc >= AUDIO_SETTLE_AFTER_MS + AUDIO_SETTLE_WINDOW_MS && run.mauDrift.length > 0) {
              // BƯỚC HỌC: đi NỬA đường (`AUDIO_START_LEAD_DAMPING`), kẹp trong [0; `AUDIO_START_LEAD_MAX_SEC`].
              // Cái bẫy phải chặn là «bù quá tay ⇒ bed chạy TRƯỚC hình»: tai người nhạy với tiếng đi trước hơn
              // tiếng đi sau, nên nới bước hay nới trần là đổi một bệnh nhẹ lấy một bệnh nặng.
              const moi = clamp(
                lead - trungViSo(run.mauDrift) * AUDIO_START_LEAD_DAMPING,
                0,
                AUDIO_START_LEAD_MAX_SEC,
              );
              leadsRef.current.set(track.id, moi);
              // Dải kéo vào SAU không phải trả lại tiền học phí — xem `mocLeadPhien`.
              mocLeadPhien = moi;
              run.mauDrift.length = 0;
              run.settled = true;
            }
          }
        } else if (Math.abs(drift) > AUDIO_RESYNC_SEC) {
          /* ═══ NẮN BED ĐANG CHẠY VỀ ĐÚNG `wanted`, KHÔNG PHẢI `wanted + lead` ═══════════════════════════
             `lead` là lượng NGẮM TRƯỚC cho lúc KHỞI ĐỘNG — bù độ trễ spin-up của một element vừa đứng yên. Một
             element ĐANG CHẠY không có độ trễ ấy, nên nắn về `wanted + lead` để lại đúng `drift = lead`; khi
             `lead` học vượt dải nắn thì khung sau lại nắn tiếp — sáu mươi cú seek một giây trên cùng một
             element, tiếng bị băm. Nắn về `wanted` thì sau cú nắn `drift ≈ 0`, không khung nào phải nắn nữa;
             `AUDIO_RESYNC_COOLDOWN_MS` là cầu chì cho mọi ca khác.

             Độ trễ spin-up là của thẻ `<audio>` trong WKWebView, không phải của file (bed đọc bản trích 3,93 MB
             thay cho file 551 MB vẫn lệch cùng cỡ) — nên cầu chì này KHÔNG được nới chỉ vì file nay đã nhẹ. */
          const at = performance.now();
          if (at - run.lastResyncAt >= AUDIO_RESYNC_COOLDOWN_MS) {
            run.lastResyncAt = at;
            element.currentTime = wanted;
          }
        }
      }

      frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      for (const element of elements.values()) element.pause();
      runs.clear();
    };
  }, [hasTracks, isPlaying, videoRef, duoiRef, giuRef]);

  return (
    <>
      {musicTracks.map((track) => (
        <audio
          key={track.id}
          ref={refCuaTrack(track.id)}
          /* File giọng sạch (C10) nếu dải đang dùng — CÙNG câu hỏi (`urlGiongSach`) mà exporter hỏi bằng
             `duongGiongSach`, nên xem thử và file ra không bao giờ một bên sạch một bên gốc. */
          src={urlGiongSach(track) ?? track.audioUrl}
          /* `preload="metadata"`: (a) bed NHẠC là file người dựng tự kéo vào — không ai hứa nó nhỏ, và "auto"
             là bảo webview đọc trước cả file; (b) có một khe vài trăm ms giữa lúc bed sinh ra và lúc bản trích
             `.m4a` xong (`services/tachTiengService.ts`), trong khe ấy bed vẫn trỏ vào file video. Với bản
             trích vài MB thì `readyState=4` và `seekable` phủ trọn file ngay khi trích xong — "auto" không mua
             thêm được gì. */
          preload="metadata"
          /* ═══ THẺ NÀY HỎNG THÌ PHẢI KÊU LÊN ══════════════════════════════════════════════════════
             `<audio>` là thứ DUY NHẤT biết chắc nó có nạp được hay không. Không nghe `onError` thì một dải
             không giải mã được — vẽ được sóng, không câm, 100% âm lượng — trông y hệt một dải đang chạy tốt, và
             bàn đo không thấy. KHÔNG phải mã gỡ lỗi tạm: một dải không phát được là chuyện người dựng PHẢI biết
             ngay, không phải phát hiện lúc nghe lại bản render. */
          onError={() => {
            const el = elementsRef.current.get(track.id);
            const ma = el?.error?.code ?? 0;
            const vi =
              ma === 1 ? 'huỷ giữa chừng'
              : ma === 2 ? 'lỗi đọc file'
              : ma === 3 ? 'không giải mã được'
              : ma === 4 ? 'định dạng không phát được'
              : 'không rõ';
            storeNotice(
              'warn',
              'This track cannot be played ({reason}), so it stays silent.',
              { reason: `${vi} · code ${ma}` },
            );
          }}
          className="hidden"
        />
      ))}
    </>
  );
});

export const OpenSourceContext = React.createContext<(() => void) | undefined>(undefined);

export const VideoPlayer: React.FC<{ onOpenSource?: () => void }> = ({ onOpenSource }) => {
  const ctxOpenSource = React.useContext(OpenSourceContext);
  const openSource = onOpenSource ?? ctxOpenSource;
  const t = useT();
  /**
   * `videoRef` = element ĐANG HOẠT ĐỘNG. Có HAI `<video>` (khe 0/1, xem `videoSlots.ts`); mọi
   * handler/effect bên dưới chỉ nói chuyện với `videoRef.current`, còn ref này được TRỎ LẠI mỗi khi khe
   * hoạt động đổi (callback ref của khe + layout effect theo `slots.active`) — nên phần thân component
   * không phải biết có hai element.
   */
  const videoRef = useRef<HTMLVideoElement>(null);
  const slotElsRef = useRef<[HTMLVideoElement | null, HTMLVideoElement | null]>([null, null]);
  const [slots, setSlots] = useState<VideoSlots>(EMPTY_SLOTS);
  const activeSlotRef = useRef<SlotIndex>(0);
  activeSlotRef.current = slots.active;
  /** Khe rỗi đã TRÌNH được một khung tại vị trí mồi (rVFC, hoặc readyState nơi không có rVFC). */
  const standbyFrameRef = useRef(false);
  /** Lượt `videoUrl` đổi gần nhất được phục vụ bằng HOÁN ĐỔI khe (không có loadstart nào tới). */
  const swapServedRef = useRef(false);
  /** `currentTime` (timeline) của ĐÚNG commit hoán đổi — effect seek bỏ qua một lần duy nhất ở commit ấy
   *  (thẻ vừa lên đang phát từ điểm vào, lệch ≤ vài khung do trễ commit; publish sẽ neo thước theo nó).
   *  Dấu DANH TÍNH chứ không phải cửa sổ thời gian: cú seek nhỏ của người dùng ngay sau hoán đổi mang
   *  `currentTime` khác ⇒ được tôn trọng, còn một cửa sổ thời gian thì nuốt mọi seek nhỏ trong nó. */
  const swapTokenRef = useRef<number | null>(null);
  /** `isPlaying` của LƯỢT CHẠY TRƯỚC của effect play + cửa vào hàm `ended` — xem «THẺ HẾT PHIM GIỮA LÚC ĐANG PHÁT». */
  const dangPhatTruocRef = useRef(false);
  const xuLyHetPhimRef = useRef<() => void>(() => {});
  /** Ảnh chụp mỗi lượt render của MỤC TIÊU khe rỗi (`onFrame` chạy ngoài React) — xem `KheRoiInfo`. */
  const standbyInfoRef = useRef<KheRoiInfo | null>(null);
  /** Cú nhảy CÙNG NGUỒN sắp tới — dù khe rỗi có phục vụ nó hay không (đường lui seek tại chỗ đọc ref này). */
  const nhayInfoRef = useRef<UpcomingJump | null>(null);
  /** Khe rỗi đã TRÌNH một khung tại CHỖ ĐỖ HIỆN HÀNH (rVFC sau cú seek đỗ) — điều kiện cần để lật vai. */
  const doSanRef = useRef<{ slot: SlotIndex; url: string; diem: number; daTrinh: boolean; pts: number; rate: number; frameSec: number; daBo: boolean } | null>(null);
  /** Khe rỗi đang BÒ (xem `KHOI_TRUOC_SEC`): thẻ · hẹn đỗ lại · chỗ đỗ lúc bắt đầu bò. */
  const boRef = useRef<{ el: HTMLVideoElement; hen: number; ds: NonNullable<typeof doSanRef.current>; khoi?: boolean } | null>(null);
  /** Bấm phát vi mô khe rỗi vừa seek đỗ — xem `KHOI_DO_TRAN_MS`. Gán sau `huyBo` (doKheRoi khai trước nó). */
  const khoiDoRef = useRef<(el: HTMLVideoElement, ds: NonNullable<typeof doSanRef.current>) => void>(() => {});
  /** Hẹn lật: khung hợp lệ cuối của thẻ ra đã được trình — lật khi `toiHenLat` (đồng hồ `performance.now()`). `thuoc` =
   *  giây timeline của CHÍNH khung hẹn; `thuocLucHen` = thước store lúc hẹn — xem cửa sổ trong `kheRoiSanSang`. */
  const latHenRef = useRef<{
    han: number; tu: number; luot: number | null; slot: SlotIndex; url: string; prime: number; thuoc: number; thuocLucHen: number;
  } | null>(null);
  /** Khe của thẻ vừa lật lên còn CHỜ MỞ TIẾNG — `applyMute` và prop `muted` giữ nó câm tới khung tiến đầu. */
  const choMoTiengRef = useRef<SlotIndex | null>(null);
  /** Khe của thẻ vừa lật lên mà `play()` được HOÃN tới sau lượt vẽ của cú lật — effect play không gọi `play()` lên nó. */
  const hoanPhatRef = useRef<SlotIndex | null>(null);
  /** `play()` + xử lý lỗi của effect play — MỘT chỗ, dùng cho cả cú phát hoãn sau lật (`latKheRoi`). Gán ở effect play. */
  const goiPhatRef = useRef<(v: HTMLVideoElement) => void>(() => {});
  const luotPhatRef = useRef(0);
  /** `performance.now()` của lần lật gần nhất — xem `HOAN_NAP_SAU_LAT_MS`. */
  const latLucRef = useRef(Number.NEGATIVE_INFINITY);
  /** Chẩn đoán mục tiêu khe rỗi của lượt render gần nhất — chỉ để ghi sổ lật khi một mối nối đi đường lui. */
  const chanDoanKheRoiRef = useRef<Record<string, unknown> | null>(null);
  /** Hết `HOAN_NAP_SAU_LAT_MS` thì cần MỘT lượt render để khe rỗi nhận mục tiêu kế (đang dừng thì không ai render). */
  const [, setNapLai] = useState(0);
  /**
   * CÚ NHẢY CÙNG NGUỒN VỪA BẮN MÀ THẺ CHƯA ĐÁP.
   *
   * Cú nhảy đặt thước ở điểm đến NGAY, nhưng thẻ chỉ đáp cú seek sau ~120–140 ms. Trong cửa sổ ấy con
   * số của thẻ KHÔNG nói về clip đang giữ thước, và ở bố cục TRÙNG VÙNG FILE (xếp lại rồi cắt lẹm:
   * T1 = A[0,10)@0, T2 = A[8,18)@10) nó vẫn map được qua cả hai clip — sai theo cả hai hướng (hai mục gate):
   *   · thẻ đáp HỤT nửa khung (7,9833 thay vì 8 — mốc khung 29,97 fps không rơi trúng số nguyên giây)
   *     ⇒ gợi ý «clip đang giữ thước» trượt, thứ tự mảng trả T1 ⇒ thước LÙI 2 giây về giữa T1, phát tới
   *     mốc 10, lại nhảy, lại hụt: VÒNG PHÁT LẠI vĩnh viễn + một cú seek mỗi vòng;
   *   · khung CŨ còn trên đường (9,967) ⇒ map qua T2 ra 11,967, `playheadEcho` khoá luôn effect seek ⇒
   *     nhảy cóc 2 giây, mất trắng đoạn [8,10) của T2.
   * Trong lúc sổ còn hiệu lực, chỉ khung nào là CÂU TRẢ LỜI của cú seek vừa xin (lệch ≤ `TRE_SEEK_SEC`)
   * mới được publish, và publish qua CLIP ĐÍCH chứ không qua bản đồ chung. Sổ đóng khi thẻ đã QUA điểm
   * vào (`lech ≥ 0` — không chỉ «đã tới gần», vì cú đáp hụt có thể kéo dài vài khung), khi thước đi chỗ
   * khác (người dựng seek đè), hoặc khi hết `NHAY_CHO_DAP_MS`: một cú seek chết không được giữ thước đứng
   * mãi.
   */
  const nhayChoDapRef = useRef<{ den: number; nguon: number; rate: number; han: number } | null>(null);
  /** Vị trí TRONG FILE mà khe rỗi phải mồi tới khi metadata về — ghi ở render, đọc ở media event. */
  const standbyPrimeRef = useRef<(Omit<KheRoiInfo, 'slot' | 'prime'> & { sourceTime: number; fpsBiet: boolean; goc: number; giu: boolean }) | null>(null);
  /** Đặt cao độ của thẻ ẩn TRƯỚC khi bò / bấm phát vi mô — xem `caoDoKhiBo`. Chỗ đỗ không khớp mục tiêu ⇒ để yên. */
  const datCaoDoAn = (el: HTMLVideoElement, ds: { url: string; diem: number; rate: number }): void => {
    const p = standbyPrimeRef.current;
    if (!caoDoBo || !p || p.url !== ds.url || Math.abs(p.sourceTime - ds.diem) > 1e-6) return;
    const v = el as HTMLVideoElement & { preservesPitch?: boolean };
    const pp = caoDoKhiBo(p.giu, ds.rate);
    if (v.preservesPitch !== pp) v.preservesPitch = pp;
  };
  /** URL khe rỗi vừa từ chối (decode lỗi) — không nạp lại mãi; đổi nguội khi tới ranh giới. */
  const [standbyFailedUrl, setStandbyFailedUrl] = useState<string | null>(null);
  const slotRefCallbacks = useMemo(
    () =>
      [0, 1].map((i) => (el: HTMLVideoElement | null) => {
        slotElsRef.current[i as SlotIndex] = el;
        if (i === activeSlotRef.current) videoRef.current = el;
      }),
    [],
  );
  useLayoutEffect(() => {
    videoRef.current = slotElsRef.current[slots.active];
  }, [slots.active]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** Hộp rỗng ngay sau canvas lớp phủ — chỗ `TangHoaTron` gắn tầng `mix-blend-mode` (HM-FC-11). */
  const hopTangRef = useRef<HTMLDivElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  /* B-ROLL — một thẻ <video> ẩn cho MỖI LỚP PHỦ, khoá theo `ov.id`.
     KHÔNG khoá theo đường dẫn file, dù nghe tiết kiệm hơn: cắt một đoạn B-roll làm đôi rồi đặt hai nửa ở
     hai chỗ là ca thường gặp nhất, và hai nửa ấy cùng hiện trong một khung hình sẽ tranh nhau
     `currentTime` của cùng một thẻ — mỗi khung một nửa thắng, khung xem trước rung lên như hỏng. Xem
     `theBrollCho`. */
  const brollCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());

  // One narrow selector per field. A bare `useStore()` subscribes to the whole state object, and since
  // every action returns a new object it would re-render this component — plus the modals, every segment
  // card and the ruler — on every playback tick.
  const videoUrl = useStore((s) => s.videoUrl);
  const videoName = useStore((s) => s.videoName);
  const videoDuration = useStore((s) => s.videoDuration);
  const currentTime = useStore((s) => s.currentTime);
  const isPlaying = useStore((s) => s.isPlaying);
  const segments = useStore((s) => s.segments);
  const overlays = useStore((s) => s.overlays);
  const tracks = useStore((s) => s.tracks);
  const probe = useStore((s) => s.probe);
  /* Danh sách nguồn + nguồn đang preview — `sources` trả THAM CHIẾU mảng của store (như
     `segments` ngay trên), hai cái kia primitive/hàm ổn định: đúng luật check-selectors. */
  const sources = useStore((s) => s.sources);
  const previewSourceId = useStore((s) => s.previewSourceId);
  /* Bản phát (xem `phatCua`): đổi khi store đổi mảng hay một bản dựng sẵn xong/bị huỷ. `segments`/`sources` ở trên giữ
     NGUỒN THẬT cho mọi thứ không phải ánh xạ thẻ (lớp màu, mặt nạ, câm, xuất). */
  const phienBd = useSyncExternalStore(dangKyBanDung, phienBanDung);
  const { segments: segmentsPhat, sources: sourcesPhat } = useMemo(
    () => phatQuaBanDung(segments, sources), [segments, sources, phienBd]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { dongBoBanDung(segments, sources); }, [segments, sources]);
  /* XEM NHƯ FILE RA: mảng id đóng băng trong store — tham chiếu ổn định, hợp lệ với
     check:selectors; `null` = chế độ thường, mọi nhánh mới dưới đây tắt hẳn. */
  const renderPreviewOrder = useStore((s) => s.renderPreviewOrder);
  /* B-ROLL WEBVIEW TỪ CHỐI GIẢI MÃ, tại khung vừa vẽ — tên file, để nhãn dưới mép sân khấu gọi đúng đoạn
     nào. Vòng vẽ là nơi DUY NHẤT biết điều này (nó cầm thẻ <video>), nên nó ghi vào đây;
     `brollHongKhoaRef` là cái phanh để một câu không đổi không đẻ 60 setState/giây. */
  const [brollHong, setBrollHong] = useState<string[]>([]);
  const brollHongKhoaRef = useRef('');
  const videoScale = useStore((s) => s.videoScale);
  const videoOffsetX = useStore((s) => s.videoOffsetX);
  const videoOffsetY = useStore((s) => s.videoOffsetY);
  const setVideoDuration = useStore((s) => s.setVideoDuration);
  const setCurrentTime = useStore((s) => s.setCurrentTime);
  const setIsPlaying = useStore((s) => s.setIsPlaying);
  const setVideoScale = useStore((s) => s.setVideoScale);
  const setVideoOffset = useStore((s) => s.setVideoOffset);
  const resetVideoTransform = useStore((s) => s.resetVideoTransform);
  const updateOverlay = useStore((s) => s.updateOverlay);
  const setSelectedOverlayId = useStore((s) => s.setSelectedOverlayId);
  const selectedOverlayId = useStore((s) => s.selectedOverlayId);
  /* «Lớp nào inspector đang nói tới» ≠ «người dựng đang CẦM lớp nào». Khung + tám tay nắm
     chỉ theo cái thứ hai — xem `khungOverlayHien` trong store. */
  const khungOverlayHien = useStore((s) => s.khungOverlayHien);
  const requestOverlayInspect = useStore((s) => s.requestOverlayInspect);
  const beginHistoryTransaction = useStore((s) => s.beginHistoryTransaction);
  const endHistoryTransaction = useStore((s) => s.endHistoryTransaction);
  const cancelHistoryTransaction = useStore((s) => s.cancelHistoryTransaction);

  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  // Source health
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  /**
   * Whether there is a decoded picture on the stage — not merely a readable file.
   *
   * `loadState === 'ready'` means the container was parsed; it says nothing about whether anything
   * has been drawn, and in WebKit those are two different moments. Every "is the preview up?"
   * decision on the stage keys off this, so a black rectangle can never be presented as a picture.
   */
  const [hasFrame, setHasFrame] = useState(false);
  /** Priming seeks spent on THIS source. Reset with the source; see the retry effect. */
  const [primeRetries, setPrimeRetries] = useState(0);
  /** The picture has been waited for long enough that "loading" has stopped being the truth. */
  const [waitedTooLong, setWaitedTooLong] = useState(false);

  // Video Drag Pan State
  const [isPanningVideo, setIsPanningVideo] = useState(false);

  /* KHUNG XEM TRƯỚC — see the file header. It changes nothing that ships, so it opens on the shape the
     studio works in rather than on whatever the file happens to be.
     TỪ STORE, KHÔNG `useState`: đổi workspace là gỡ cây React của tab Cut, nên một `useState('9:16')` ở
     đây đặt lại khung mỗi lần quay lại tab (đang dựng 16:9 quay lại thấy 9:16). Xem `previewFraming`
     trong store. */
  const framing = useStore((s) => s.previewFraming);
  const setFraming = useStore((s) => s.setPreviewFraming);
  const [fitMode, setFitMode] = useState<VideoFitMode>('contain');

  /*
   * THE STAGE MEASURES ITSELF, AND UNTIL IT HAS, IT DRAWS NOTHING.
   *
   * Zero means UNMEASURED. Every measurement callback is accepted, the zero ones included, and
   * `canvasDim` returns a zero box until a real number arrives — one frame later, invisible to the eye.
   * Never seed an invented size (such as `{800, 500}`) or refuse zero readings: the first render happens
   * before layout, so a guarded update finds a 0 px box and declines, the invented height survives
   * whenever the window opens at its final size, and the frame overflows the stage (clipped top and
   * bottom). A stage that reports 0 has nothing to show, never something 500 px tall.
   */
  const displayAreaRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  /**
   * SỐ ĐO ĐÃ ÁP GẦN NHẤT — bản sao của `containerSize` để so NGOÀI hàm cập nhật của React.
   *
   * Phép so bằng phải nằm ngoài `setContainerSize(prev => …)` vì cái phanh ngay dưới phải ĐẾM số
   * lượt ghi thật, mà React được phép gọi hàm cập nhật nhiều lần cho một lượt ghi (StrictMode gọi
   * đúp trong dev). Đếm bên trong hàm ấy là đếm sai. Chỉ `measureStage` ghi `containerSize`, nên
   * ref này luôn bằng state — không có người ghi thứ hai để lệch.
   */
  const coDaApRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  /** Số lượt đã ghi cỡ TRONG khung hình này; về 0 mỗi khi trình duyệt kịp vẽ một khung. */
  const luotDoTrongKhungRef = useRef(0);

  const measureStage = useCallback(() => {
    const container = displayAreaRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    /* Divide by uiZoomOf BEFORE subtracting: the rect is already scaled by UI zoom (Shift+Plus/Minus,
       §P-5 of `docs/BAY-CHUNG.md`) while this number becomes the stage box's CSS width/height —
       LAYOUT pixels (canvasDim). Without dividing, the stage is zoomed TWICE: at 120–150% the edge
       spills and `overflow-hidden` crops the frame, at 80% it falls ~20% short of the pane. The final
       −10 is last because `p-1` + slack are layout pixels. */
    const z = uiZoomOf(container);
    // `p-1` on the stage, and a hair of slack so a fractional box never rounds up into its own
    // border and starts a feedback loop.
    const next = {
      width: Math.max(0, Math.floor(rect.width / z - 10)),
      height: Math.max(0, Math.floor(rect.height / z - 10)),
    };
    const truoc = coDaApRef.current;
    // Không đổi thì không ghi — đây là thứ làm cho việc đo sau MỌI commit gần như miễn phí.
    if (truoc.width === next.width && truoc.height === next.height) return;
    /*
     * ═══ PHANH: TRẦN LƯỢT GHI CỠ TRONG MỘT KHUNG HÌNH ═══════════════════════════════════════════
     *
     * Phép so bằng ở trên chỉ chặn vòng lặp khi số đo KHÔNG phụ thuộc vào thứ vừa ghi. Ở đây có:
     * `containerSize` → `canvasDim` → chiều cao hộp khung → chiều cao vùng stage → `containerSize`. CSS
     * thật cắt vòng ấy (vùng stage là `flex-1` trong một cột `min-h-0 overflow-hidden`, nên không cao theo
     * con nó) — nhưng cái cắt nằm ở file khác, và một `min-h-0` rơi mất ở bất cứ tầng nào là vòng lặp sống
     * lại: vùng stage cao thêm mỗi lượt, không hội tụ, tới «Maximum update depth exceeded» và CẢ APP rơi
     * xuống màn lỗi (§A-14 of `docs/BAY-CHUNG.md`).
     *
     * Trong MỘT khung hình, bố cục là bài toán điểm bất động: hai lượt đo là đủ, ba là rộng rãi. Lượt thứ
     * tư = có hồi tiếp, và câu trả lời đúng là NHƯỜNG cho trình duyệt vẽ xong một khung rồi đo lại. Bộ đếm
     * về 0 ở `doLaiKhungMoi` (rAF + ResizeObserver + resize) — mọi đường vào đều là khung hình mới.
     *
     * KHÔNG BAO GIỜ ĐỨNG IM: layout effect dưới luôn hẹn một rAF, nên lượt bị phanh được đo lại ở khung
     * kế; xấu nhất số đo chậm một khung (16 ms). Phép canh: `check:cut:vonglap`.
     */
    if (luotDoTrongKhungRef.current >= TRAN_DO_MOI_KHUNG) return;
    luotDoTrongKhungRef.current += 1;
    coDaApRef.current = next;
    setContainerSize(next);
  }, []);

  /** Đo lại với bộ đếm ĐÃ VỀ 0 — dùng cho mọi đường vào bắt đầu một khung hình mới. */
  const doLaiKhungMoi = useCallback(() => {
    luotDoTrongKhungRef.current = 0;
    measureStage();
  }, [measureStage]);

  /*
   * MEASURED AFTER EVERY COMMIT, and a ResizeObserver on top of that rather than instead of it.
   *
   * The observer alone is not enough: it does not deliver before the first paint (the frame would render
   * 0x0), and it is not guaranteed to deliver at all — it runs from the rendering lifecycle, and a
   * webview that is not compositing never reaches that step (instrumented: ZERO callbacks while the box
   * went from 139 px to 340 px).
   *
   * `useLayoutEffect` with no dependency array runs after every render, before paint, and this component
   * re-renders whenever anything that can change the stage does: the interface zoom, the timeline
   * divider, the sidebar, the window. One `getBoundingClientRect` per commit is nothing beside what the
   * rest of this component does, and `measureStage` writes nothing when the numbers match.
   *
   * This loop CAN feed itself: the per-frame brake in `measureStage` is what stops it — read that block
   * before touching either place.
   */
  useLayoutEffect(() => {
    measureStage();
    // And again after the browser has laid this commit out. A layout effect runs BEFORE that, so on
    // the render that changes the interface zoom it still measures the old box and the frame lags a
    // step behind the pane. The identity guard in `measureStage` makes the extra pass free whenever
    // nothing moved.
    //
    // Đây cũng là ĐƯỜNG VỀ của cái phanh: rAF chạy khi trình duyệt đã vẽ xong một khung, nên nó
    // vừa mở lại hạn mức vừa đo lại — một lượt bị phanh chặn không bao giờ bị bỏ quên.
    const frame = requestAnimationFrame(doLaiKhungMoi);
    return () => cancelAnimationFrame(frame);
  });

  /* Dừng phát ⇒ không còn mối nối nào đang chờ: huỷ hẹn lật, và thẻ nào còn chờ mở tiếng thì trả luật câm/mở thường
     (dừng thì thẻ đứng yên — lượt phát sau không được thừa hưởng một cửa câm của mối nối cũ). */
  useEffect(() => {
    if (isPlaying) return;
    latHenRef.current = null;
    choMoTiengRef.current = null;
    hoanPhatRef.current = null;
  }, [isPlaying]);

  useEffect(() => {
    const container = displayAreaRef.current;
    if (!container) return;

    /* RO và `resize` đều được trình duyệt phát ở ĐẦU một khung hình mới (RO đi ra từ vòng đời
       dựng hình), nên cả hai đi qua `doLaiKhungMoi` — mỗi khung một hạn mức mới. */
    const observer = new ResizeObserver(doLaiKhungMoi);
    observer.observe(container);
    window.addEventListener('resize', doLaiKhungMoi);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', doLaiKhungMoi);
    };
  }, [doLaiKhungMoi]);

  /**
   * The wheel zooms the picture, over the picture. Asked for directly, and it is what every viewer
   * the operator uses already does.
   *
   * A NATIVE LISTENER WITH `passive: false`, NOT React's `onWheel`. React registers wheel on its
   * root as passive, so `preventDefault` inside an `onWheel` prop is ignored with a console warning
   * — and without it the browser scrolls the page, and a Cmd-held wheel zooms the whole webview,
   * which on the desktop build means the app's own interface jumping about while the operator is
   * trying to look at a frame. This element does not scroll, so nothing is taken away by claiming
   * the gesture.
   *
   * MULTIPLICATIVE, NOT A FIXED STEP. The +/- buttons move 0.1 at a time, which is right for a
   * button and wrong for a wheel: a fixed step is coarse near 20% and glacial near 400%. A ratio
   * keeps every notch the same SIZE of change to the eye. `deltaY` is clamped first because one
   * mouse notch reports ~100 and a trackpad flick reports thousands, and an unclamped ratio makes
   * the first flick land on either end of the range.
   *
   * It zooms about the CENTRE, exactly like the buttons — anchoring to the pointer would need the
   * pan offsets moved in step with it, and those are clamped against the current overflow elsewhere
   * in this file. Panning is already a drag on this same box.
   *
   * Cmd/Ctrl+wheel is claimed here too. The one other wheel handler in the app (the timeline's, in
   * `useKeyboardShortcuts`) only acts when the pointer is inside the timeline pane, so the two
   * cannot both fire; taking the modifier as well means a trackpad pinch — which arrives as
   * `wheel` with `ctrlKey` — zooms the frame instead of the webview.
   */
  useEffect(() => {
    const container = displayAreaRef.current;
    if (!container) return;

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const step = Math.max(-120, Math.min(120, event.deltaY));
      const current = useStore.getState().videoScale;
      // The store clamps to [0.2, 4.0]; this only decides the ratio.
      useStore.getState().setVideoScale(current * Math.exp(-step * 0.0016));
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, []);

  // ───────────────────────────────────────────────────────────────────────────
  // Source health
  // ───────────────────────────────────────────────────────────────────────────

  const durationKnown = videoDuration > 0;

  /**
   * Adopts the element's duration — but only a finite, positive one.
   *
   * It never writes 0: ffprobe may already have supplied the real length for a container the element
   * cannot measure, and that answer must survive the element's `Infinity`.
   */
  const adoptElementDuration = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const dur = video.duration;
    // Bản dựng sẵn của clip ramp KHÔNG phải số đo của nguồn — `videoDuration` nuôi trần tỉa/cảnh báo quá đuôi của nguồn.
    if (useStore.getState().previewSourceId?.startsWith(TIEN_TO_BAN_DUNG)) return;
    if (Number.isFinite(dur) && dur > 0) setVideoDuration(dur);
  }, [setVideoDuration]);

  /**
   * Where in the SOURCE the picture should be sitting, read without re-subscribing.
   *
   * The priming seek below runs from a media event, so it cannot close over a value that changes on
   * every playback tick without rebuilding its handler on every playback tick.
   */
  const sourceTimeRef = useRef(0);

  /**
   * Mốc sớm nhất mà seek tới đó CHẮC CHẮN có ảnh — sàn cho mọi cú seek mồi.
   *
   * = `probe.startTimeSec` + một khung rưỡi. Cộng thêm vì mốc chính xác nằm ĐÚNG ranh giới mẫu đầu tiên
   * (0,167 ra ảnh với `start_time` 0,165990, 0,084 thì không), nên đứng lùi vào trong một chút cho chắc —
   * vẫn là cùng một khung hình.
   */
  const firstFrameSecRef = useRef(0);

  /**
   * Ghi nhận rằng ĐÃ CÓ ảnh — gọi từ mọi sự kiện có thể là sự kiện đầu tiên có ảnh. Ở WebKit `readyState`
   * KHÔNG chứng minh được điều đó: seek cho `loadeddata`/`canplay` ở readyState 2/4 trong khi canvas luma
   * vẫn 0 và compositor vẫn 100% nền trang. Tin nhầm là gỡ tấm che `bg-canvas` và lộ ô caro trần.
   * `requestVideoFrameCallback` chỉ bắn khi một khung ĐÃ ĐƯỢC TRÌNH RA, nên ở đâu có nó thì nó là trọng
   * tài; readyState chỉ dùng cho trình duyệt không có API này.
   */
  const noteFrameReady = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (typeof video.requestVideoFrameCallback === 'function') return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) setHasFrame(true);
  }, []);

  /**
   * Asks the element for a picture — invariant 6 of the file header.
   *
   * WebKit treats `preload="metadata"` as literally metadata: it reaches `HAVE_METADATA` and decodes
   * nothing, so the element is transparent over the stage's black background (`readyState 1`, canvas
   * luma 0). Assigning `currentTime` — even the zero it already holds — runs the seek algorithm, which
   * decodes and presents a frame (`readyState 4`). Chromium paints either way, so this costs the browser
   * build nothing.
   *
   * It seeks to the playhead rather than to zero because the operator may have loaded a log first and
   * clicked a clip: the frame that appears should be the one the timecode claims.
   */
  const primeFirstFrame = useCallback((nudgeSec = 0) => {
    const video = videoRef.current;
    if (!video) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      setHasFrame(true);
      return;
    }
    const base = Number.isFinite(sourceTimeRef.current) ? Math.max(0, sourceTimeRef.current) : 0;
    // SÀN: xem `firstFrameSecRef`. Seek xuống dưới mốc đó là seek vào quãng KHÔNG CÓ mẫu hình
    // nào — WebKit vẫn báo `seeked`, readyState vẫn lên 4, và khung vẫn trống trơn.
    const wanted = Math.max(base, firstFrameSecRef.current) + nudgeSec;
    try {
      seekDaXinRef.current = wanted; // cú mồi cũng là một cú xin, xem `TRE_SEEK_SEC`
      video.currentTime = wanted;
    } catch {
      // Not seekable yet. The escalation timer is the second attempt; throwing here would take the
      // whole `loadedmetadata` handler down with it and lose the duration as well.
    }
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setLoadState('ready');
    setLoadError(null);
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      setNaturalSize({ width: video.videoWidth, height: video.videoHeight });
    }
    adoptElementDuration();
    primeFirstFrame();
  }, [adoptElementDuration, primeFirstFrame]);

  /** A fragmented MP4 can produce a real duration long after `loadedmetadata`. */
  const handleDurationChange = useCallback(() => {
    adoptElementDuration();
  }, [adoptElementDuration]);

  const handleMediaError = useCallback(() => {
    const video = videoRef.current;
    setLoadState('error');
    setLoadError(describeMediaError(video?.error ?? null));
    setHasFrame(false);
    setIsPlaying(false);
  }, [setIsPlaying]);

  /**
   * The new source's health starts here rather than in an effect on `videoUrl`, because the media
   * element guarantees `loadstart` precedes `loadedmetadata` while an effect does not — resetting
   * from an effect can land after a fast blob has already reported ready and leave the player
   * claiming it is still loading.
   */
  const handleLoadStart = useCallback(() => {
    setLoadError(null);
    setNaturalSize(null);
    setHasFrame(false);
    setLoadState('loading');
  }, []);

  /**
   * A new source always gets a fresh verdict, and refuses to sit on "loading" indefinitely.
   *
   * The reset is unconditional on purpose. `handleLoadStart` lives on the `<video>` element, which is
   * UNMOUNTED while `loadState === 'error'`, so it cannot clear a decode failure; without this reset any
   * caller that swaps one non-empty URL for another (a retry, a recents list, React batching two header
   * calls into one tick) locks the preview into DECODE_FAILED with PLAY disabled until the app restarts.
   */
  useEffect(() => {
    /* `videoUrl` đổi mà được phục vụ bằng HOÁN ĐỔI khe — element mới đã có metadata (và thường đã có ảnh tại
       vị trí mồi); sẽ KHÔNG có loadstart/loadedmetadata nào tới nữa, nên trạng thái nguồn chép thẳng từ
       element thay vì chờ sự kiện. Publish một lần để playhead neo đúng vị trí element (như cú seeked mồi
       của đường nguội), effect sync không seek lại. */
    const served = swapServedRef.current;
    swapServedRef.current = false;
    const swappedIn = videoRef.current;
    if (served && videoUrl && swappedIn && swappedIn.readyState >= HTMLMediaElement.HAVE_METADATA) {
      setLoadError(null);
      setLoadState('ready');
      setNaturalSize(
        swappedIn.videoWidth > 0 && swappedIn.videoHeight > 0
          ? { width: swappedIn.videoWidth, height: swappedIn.videoHeight }
          : null,
      );
      setHasFrame(standbyFrameRef.current);
      standbyFrameRef.current = false;
      setPrimeRetries(0);
      swapTokenRef.current = useStore.getState().currentTime;
      adoptElementDuration();
      /* THẺ VỪA LÊN CÒN ĐỨNG TRƯỚC ĐIỂM VÀO. Khe rỗi đỗ đúng điểm vào (xem «MỐI NỐI QUA KHE RỖI»), nhưng hoán đổi
         theo đường lui — khe rỗi chưa đỗ xong — có thể đưa lên một thẻ còn ở trước điểm vào. Khi ấy:
           · publish từ đồng hồ của thẻ có thể rơi vào MỘT CLIP KHÁC của cùng nguồn (Y[0–10] | X | Y[10–20] — một cú
             insert thường ngày): thước, bed tiếng và khe rỗi nhảy về đuôi Y1 rồi bật lại;
           · effect seek bên dưới lại nuốt cú seek sửa (dấu hoán đổi) ⇒ khung ĐÃ CẮT BỎ lên hình.
         Nên: còn trước điểm vào ⇒ KHÔNG publish, seek thẳng vào điểm vào (đường lui vốn chậm, không có gì để mất);
         `seeked` sẽ publish và neo thước đúng clip. */
      const st0 = useStore.getState();
      const main0 = st0.sources[0]?.id ?? null;
      const dich = previewSeekTarget(segmentsRef.current, st0.currentTime, previewKeyOf(st0.previewSourceId, main0), main0);
      // Dung sai 1 ms, KHÔNG phải nửa khung: thẻ đứng ở điểm vào − 15 ms đang CHIẾU khung [điểm vào − 1 khung, điểm vào)
      // — một khung đã cắt bỏ (đo trên fixture R1: nó đứng trên màn 467 ms sau hoán đổi).
      if (dich !== null && swappedIn.currentTime < dich - 1e-3) {
        swapTokenRef.current = null;
        seekDaXinRef.current = dich;
        try { swappedIn.currentTime = dich; } catch { /* chưa seek được — effect seek ngay sau sẽ thử lại */ }
        return;
      }
      publishFromElement();
      /* ĐANG DỪNG mà thẻ vừa lên đã đứng đúng chỗ (khe rỗi GIỮ decoder ⇒ ca «bấm về clip đầu của nguồn cũ»):
         không có cú seek nào ⇒ không khung nào được TRÌNH ⇒ rVFC im, `hasFrame` và cửa màu `khungDaTrinhRef`
         đóng vĩnh viễn — tấm che «Opening preview…» nằm trên một khung hình tốt. Gán `currentTime` cho chính
         nó chạy thuật toán seek ⇒ một khung được trình (cùng mẹo với `primeFirstFrame`). */
      if (!st0.isPlaying && !swappedIn.seeking) {
        try {
          const cho = swappedIn.currentTime;
          seekDaXinRef.current = cho;
          swappedIn.currentTime = cho; // CỐ Ý gán lại CHÍNH chỗ đang đứng — không phải thừa: đó là cách duy nhất bắt thẻ chạy thuật toán seek
        } catch { /* chưa seek được */ }
      }
      return;
    }
    standbyFrameRef.current = false;
    seekDaXinRef.current = null; // nguồn mới, chưa xin gì — xem `TRE_SEEK_SEC`
    setLoadError(null);
    setNaturalSize(null);
    setHasFrame(false);
    setLoadState(videoUrl ? 'loading' : 'idle');
    setPrimeRetries(0);
    if (!videoUrl) return;

    const timer = window.setTimeout(() => {
      const video = videoRef.current;
      if (video && video.readyState >= HTMLMediaElement.HAVE_METADATA) return;
      setLoadState((state) => (state === 'loading' ? 'stalled' : state));
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
    // `adoptElementDuration`/`publishFromElement` ổn định (useCallback trên setter store).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl]);

  /**
   * Whether the operator is waiting for a first picture, and has been told so.
   *
   * `videoUrl === ''` is not the same as `null`. The loader publishes the source with an empty URL the
   * moment the file is picked, so the timeline draws while the probe runs; reading that as "no source"
   * shows the empty state over a file that is opening. `null` is the real empty state; `''` plus a name
   * is a file on its way.
   */
  const isOpening = videoUrl === '' && Boolean(videoName);
  const awaitingPicture =
    (isOpening || (Boolean(videoUrl) && !hasFrame)) && loadState !== 'error';

  /**
   * One timer, so "LOADING" cannot become a permanent claim.
   *
   * Two real files end up here: a container the webview parses but cannot decode, and a source the
   * shell could not hand back a playable URL for at all. Both are the same thing to the operator —
   * no preview — and neither stops the cut, which is what the panel has to say.
   */
  useEffect(() => {
    setWaitedTooLong(false);
    if (!awaitingPicture) return;
    const timer = window.setTimeout(() => setWaitedTooLong(true), FIRST_FRAME_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [awaitingPicture, videoUrl]);

  /**
   * LỜI thì đợi, TẤM CHE thì không — xem `CHO_NOI_MS`.
   *
   * `awaitingPicture` là SỰ THẬT về khung hình và mọi thứ khác vẫn đọc nó; `noiDangCho` chỉ là «đã chờ
   * đủ lâu để đáng nói ra». Lướt REC qua sáu nguồn thì mỗi lượt vượt mối nối kéo dài vài chục mili-giây
   * — dưới cửa này, nên không tấm bảng chữ nào kịp nhấp nháy; một nguồn nạp thật (0,5–2 s trong
   * WKWebView) thì vẫn có đủ lời giải thích.
   */
  const [noiDangCho, setNoiDangCho] = useState(false);
  useEffect(() => {
    if (!awaitingPicture) {
      setNoiDangCho(false);
      return;
    }
    const timer = window.setTimeout(() => setNoiDangCho(true), CHO_NOI_MS);
    return () => window.clearTimeout(timer);
  }, [awaitingPicture, videoUrl]);

  /** Real frame duration, from ffprobe. A render-settings dropdown is not a source of truth. */
  /* Khai TRƯỚC khối mồi khung đầu: khối ấy kê `frameSec` vào mảng phụ thuộc (tính lúc RENDER), nên một
     `const` khai bên dưới rơi vào vùng chết (TS2448). Không chép thêm một phép tính fps thứ hai: một vật
     mang sự thật. */
  const frameSec = useMemo(() => {
    const fps = probe?.video?.fps;
    return fps && Number.isFinite(fps) && fps > 0 ? 1 / fps : 1 / FALLBACK_FPS;
  }, [probe]);
  const frameSecRef = useRef(frameSec);
  frameSecRef.current = frameSec;

  /**
   * Retry the priming seek a bounded number of times — see `FIRST_FRAME_RETRY_MS`.
   *
   * `primeRetries` is state rather than a ref because the effect has to re-run to schedule the next
   * attempt, and it resets to zero with every new source (below), so the budget is per-file.
   *
   * NOTHING HERE TOUCHES `preload`. That is the whole point of this block; see the constant.
   */
  useEffect(() => {
    if (!videoUrl || hasFrame || loadState === 'error') return;
    if (primeRetries >= FIRST_FRAME_MAX_RETRIES) return;
    const timer = window.setTimeout(() => {
      const video = videoRef.current;
      if (!video) return;
      // A picture that arrived without any of the events firing still counts as arrived; leaving
      // this as a bare `return` would strand the stage on LOADING over a perfectly good frame.
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        noteFrameReady();
        return;
      }
      // Lùi vào theo thang thật (xem FIRST_FRAME_NUDGE_SEC), và KHÔNG vượt quá đuôi file: seek
      // ra ngoài thời lượng thì rVFC không bao giờ bắn, khung treo mãi ở trạng thái chờ.
      const ceiling =
        videoDuration > 0 ? Math.max(0, videoDuration - frameSec) : Number.POSITIVE_INFINITY;
      primeFirstFrame(Math.min(FIRST_FRAME_NUDGE_SEC[primeRetries] ?? 0.75, ceiling));
      setPrimeRetries((n) => n + 1);
    }, FIRST_FRAME_RETRY_MS);
    return () => window.clearTimeout(timer);
    /* `videoDuration` + `frameSec` phải có trong mảng: trần seek ở trên đọc cả hai trong lòng hẹn giờ,
       thiếu chúng thì cú lùi khung đầu tính theo THỜI LƯỢNG CŨ — file vừa đổi mà thời lượng chưa kịp về là
       seek ra ngoài đuôi và rVFC không bao giờ bắn. */
  }, [
    videoUrl,
    hasFrame,
    loadState,
    primeRetries,
    primeFirstFrame,
    noteFrameReady,
    videoDuration,
    frameSec,
  ]);

  /*
   * NO TEARDOWN VIA CALLBACK REF — tempting, and it breaks the preview outright.
   *
   * The idea: a `<video>` removed from the DOM is not guaranteed to abort its load, so shut the outgoing
   * element down from a callback ref. But under StrictMode's double-invoke, mount calls `ref(node)`, the
   * simulated unmount calls `ref(null)` — which strips `src` — and the remount calls `ref(node)` with the
   * SAME element whose `src` prop has not changed, so React never puts it back: the element sits mounted
   * with no `src` and `readyState 0` for every file. A cleanup keyed on `videoUrl` has the same flaw. The
   * real teardown is the unmount effect below, scoped to the player going away.
   */


  // Hand the decoder back when the player unmounts; a forgotten pipeline holds a 6.5 GB file open.
  // (The blob URL itself belongs to the store, which revokes it when the source changes.)
  useEffect(() => {
    const els = slotElsRef.current;
    return () => {
      // Cả hai khe: khe rỗi cũng đang giữ một decoder.
      for (const video of els) {
        if (!video) continue;
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
  }, []);

  /**
   * The one line the operator needs when something is wrong with the source.
   *
   * A browser that cannot decode the master is not a blocked job — FFmpeg cuts ProRes and DNxHR
   * happily — so the wording says the preview failed, not the render.
   */
  const sourceNotice = useMemo(() => {
    if (!videoUrl) return null;
    if (loadState === 'error') {
      return t('SOURCE ERROR — {error} FFmpeg can still cut it; the preview cannot show it.', {
        error: loadError ?? t('the browser refused this file.'),
      });
    }
    if (loadState === 'stalled') {
      return t('NO METADATA AFTER 20S — the preview cannot decode this container (ProRes, DNxHR and 10-bit 4:2:2 never decode in a browser). Cutting is unaffected.');
    }
    if (loadState === 'ready' && !durationKnown) {
      return t('DURATION UNKNOWN — this container reports no length (fragmented MP4 / MKV). Probe the source so the timeline and the cut list have a real length.');
    }
    return null;
  }, [videoUrl, loadState, loadError, durationKnown, t]);

  // ───────────────────────────────────────────────────────────────────────────
  // Preview geometry
  // ───────────────────────────────────────────────────────────────────────────

  const sourceRatio =
    naturalSize && naturalSize.height > 0 ? naturalSize.width / naturalSize.height : null;

  // Exact stage dimensions, so the box is a strict mathematical ratio at any container size.
  const canvasDim = useMemo(() => {
    const ratioNum = framing === 'source' ? (sourceRatio ?? FALLBACK_RATIO) : FRAMING_RATIO[framing];

    /*
     * No floor. The box must never be larger than the box it is inside: a `Math.max(100, …)` hands a
     * 55 px stage a 100 px frame. The honest answer to "the stage has no room" is to draw nothing, which is
     * what the zero below does.
     */
    const maxW = containerSize.width;
    const maxH = containerSize.height;
    if (maxW <= 0 || maxH <= 0) return { width: 0, height: 0, ratioStr: '1 / 1' };

    /*
     * The stage is whatever the pane gives it. A separate stage-height control could only ever make the
     * picture SMALLER than the space available (`Math.min(maxH, stageHeight)`); the way to a bigger preview
     * is the timeline divider.
     */
    let calcW = maxH * ratioNum;
    let calcH = maxH;

    // If width exceeds container width, constrain width & strictly recalculate height
    if (calcW > maxW) {
      calcW = maxW;
      calcH = calcW / ratioNum;
    }

    return {
      width: Math.floor(calcW),
      height: Math.floor(calcH),
      ratioStr: `${Math.max(1, Math.floor(calcW))} / ${Math.max(1, Math.floor(calcH))}`,
    };
  }, [framing, sourceRatio, containerSize]);

  /**
   * The picture's real size inside the stage box, and how far it may be panned.
   *
   * Pan offsets are clamped to exactly the overflow (`limitX`/`limitY`), so the picture can never be
   * pushed off the stage and leave a black box with no hint of how to get it back.
   */
  const fitted = useMemo(() => {
    const W = canvasDim.width;
    const H = canvasDim.height;
    const vw = naturalSize?.width ?? 0;
    const vh = naturalSize?.height ?? 0;
    if (vw <= 0 || vh <= 0) return { width: W, height: H, limitX: 0, limitY: 0 };

    /**
     * COVER IS THE STAGE BOX, not the uncropped picture.
     *
     * `object-cover` has already cropped the content to the element, and the CSS `transform` moves that
     * cropped W×H box — so the geometry comes from W×H, never from `max(W/vw, H/vh)` (the size the picture
     * would be if it were NOT cropped). The uncropped size gives limits far larger than the real overflow
     * (a 1080x1920 source in an 800x450 stage: `limitY = 486px` against a 450px-tall picture, so one drag
     * leaves pure black), and `frameRect` would inherit it, putting a "Top Center" overlay off-canvas while
     * the exporter burns it at 12% of the frame.
     *
     * At `videoScale === 1` cover therefore has no reachable travel at all, which is correct: the picture
     * already fills the stage exactly.
     */
    if (fitMode === 'cover') {
      const width = W * videoScale;
      const height = H * videoScale;
      return {
        width,
        height,
        limitX: Math.max(0, (width - W) / 2),
        limitY: Math.max(0, (height - H) / 2),
      };
    }

    const scaled = Math.min(W / vw, H / vh) * videoScale;
    const width = vw * scaled;
    const height = vh * scaled;

    // Reachable travel is exactly the overflow, so the picture can never leave the stage.
    return { width, height, limitX: Math.abs(width - W) / 2, limitY: Math.abs(height - H) / 2 };
  }, [canvasDim.width, canvasDim.height, naturalSize, fitMode, videoScale]);

  const offsetX = clamp(videoOffsetX, -fitted.limitX, fitted.limitX);
  const offsetY = clamp(videoOffsetY, -fitted.limitY, fitted.limitY);
  const canPan = fitted.limitX > 0.5 || fitted.limitY > 0.5;

  /**
   * Where the picture actually sits inside the stage, in stage pixels.
   *
   * Overlay positions are percentages of THIS rect, not of the container: measured against the
   * container, a "Bottom Right" overlay on a 9:16 stage showing 16:9 footage lands on the letterbox,
   * outside the picture it was meant to brand.
   */
  const frameRect = useMemo(
    () => ({
      x: (canvasDim.width - fitted.width) / 2 + offsetX,
      y: (canvasDim.height - fitted.height) / 2 + offsetY,
      width: fitted.width,
      height: fitted.height,
    }),
    [canvasDim.width, canvasDim.height, fitted, offsetX, offsetY],
  );

  // ───────────────────────────────────────────────────────────────────────────
  // Transport
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Nạp sàn seek từ probe. Đặt ở đây, sau `frameSec`, vì công thức cần số khung/giây; bản thân
   * ref khai trên cao để `primeFirstFrame` — chạy từ media event, không được dựng lại theo tick —
   * đọc được nó. Cùng khuôn với cặp `sourceTimeRef` bên trên.
   */
  useEffect(() => {
    const start = probe?.startTimeSec ?? 0;
    firstFrameSecRef.current = start > 0 ? start + frameSec * 1.5 : 0;
  }, [probe, frameSec]);

  const segmentsRef = useRef(segmentsPhat);
  useEffect(() => {
    segmentsRef.current = segmentsPhat;
  }, [segmentsPhat]);
  /* GIỮ KHUNG (HM-FC-07): track có clip nào giữ khung không — tính MỘT lần mỗi khi `segments` đổi, không mỗi nhịp
     phát. Dự án không dùng giữ khung (mọi dự án cũ) ⇒ máy giữ không hỏi gì trên đường nóng: đường phát y như cũ. */
  const coClipGiuRef = useRef(false);
  useEffect(() => {
    coClipGiuRef.current = segments.some((s) => !!s.giuKhung);
  }, [segments]);

  /**
   * The playhead is a timeline position; the `<video>` element plays source positions.
   *
   * With Magnet off these are the same number and the conversion is free. With Magnet on they diverge,
   * and seeking straight to `currentTime` would show whatever footage happened to sit at the packed
   * position — scrub to clip #12, watch clip #3.
   *
   * `null` nghĩa là ELEMENT NÀY KHÔNG ĐƯỢC SEEK — playhead đang đứng trên clip của nguồn khác (effect đổi
   * preview ngay dưới sẽ thay src, lượt sau mới seek), hoặc đứng ở khe trống khi preview là nguồn phụ
   * (timeline không phải toạ độ trong file phụ). Seek mù toạ-độ-file-B vào element-đang-chứa-file-A là
   * kéo đầu đọc ngược về nguồn cũ.
   */
  const mainSourceId = sources[0]?.id ?? null;
  const previewKey = previewKeyOf(previewSourceId, mainSourceId);
  const sourceTime = useMemo(
    () => previewSeekTarget(segmentsPhat, currentTime, previewKey, mainSourceId),
    [segmentsPhat, currentTime, previewKey, mainSourceId],
  );

  // Read by `primeFirstFrame`, which runs from a media event and must not be rebuilt per tick.
  // Giữ số CŨ khi null: cú seek mồi sau một lần đổi src phải nhắm vào vị trí có nghĩa gần nhất.
  useEffect(() => {
    if (sourceTime !== null) sourceTimeRef.current = sourceTime;
  }, [sourceTime]);

  /*
   * ── KHE RỖI NẠP SẴN NGUỒN KẾ ──────────────────────────────────────────────────────────────────
   * `upcomingSourceSwitch` nhìn trước PRELOAD_AHEAD_SEC: clip kế thuộc nguồn khác ⇒ khe rỗi nhận URL của
   * nguồn ấy (preload=metadata, KHÔNG auto — cùng luật 6,5 GB của khe chính) và mồi tới startTime của clip
   * kế ngay khi metadata về. Tới ranh giới, store đổi `videoUrl` sang đúng URL đó ⇒ `deriveSlots` chỉ
   * HOÁN ĐỔI khe — không loadstart, không seek.
   *
   * Quyết định khe nằm NGAY TRONG RENDER (setState-trong-render, khuôn «derive state from props» của
   * React): để sang effect thì có một lượt vẽ mà khe hoạt động mang src SAI rồi mới đổi — React đổi
   * attribute `src` là element huỷ tải và nạp lại, đúng cái khựng đang tránh.
   */
  const standbySwitch = useMemo(
    /* XEM NHƯ FILE RA: mối nối sắp tới là mối nối CỦA DANH SÁCH XUẤT (đuôi clip đang phát → clip kế trong
       plan), không phải clip kề trên timeline — khe rỗi phải mồi đúng nguồn đó thì cú nhảy theo danh sách
       mới liền mạch. */
    () =>
      renderPreviewOrder
        ? renderPreviewUpcomingSwitch(segmentsPhat, renderPreviewOrder, currentTime, previewKey, mainSourceId)
        : upcomingSourceSwitch(segmentsPhat, currentTime, previewKey, mainSourceId),
    [segmentsPhat, currentTime, previewKey, mainSourceId, renderPreviewOrder],
  );
  /* MỐI NỐI CÙNG NGUỒN — xem `upcomingJump` ở `store/timeMap.ts`.
     HỎI ĐỘC LẬP với `standbySwitch`, KHÔNG gác «chỉ khi không có mối nối nguồn»: hai mốc SỐNG CÙNG LÚC và
     mốc này luôn GẦN HƠN. Dàn cảnh X2 của fixture R1 — S2 = A[6,9)@4 → S3 = A[20,23)@7 → S4 = B@10: khe
     rỗi đã đỗ sẵn B cho mối nối NGUỒN ở thước 10 (còn 3,1 s, trong PRELOAD_AHEAD_SEC) trong khi cú nhảy
     cùng nguồn phải xảy ra ở thước 7; gác `standbySwitch ? null : …` là tắt hẳn cú nhảy đúng ở ca ấy.
     `upcomingJump` trả null khi clip kế thuộc nguồn khác, nên khi cả hai cùng khai thì `spliceAt` của nó
     luôn NHỎ HƠN `sb.boundary` (đuôi cả chuỗi clip cùng nguồn). */
  const jumpAhead = useMemo(
    () => upcomingJump(segmentsPhat, currentTime, previewKey, mainSourceId, renderPreviewOrder ?? null),
    [segmentsPhat, currentTime, previewKey, mainSourceId, renderPreviewOrder],
  );
  nhayInfoRef.current = jumpAhead;

  /* ── MỤC TIÊU CỦA KHE RỖI (xem khối «MỐI NỐI QUA KHE RỖI») ─────────────────────────────────────────────────────
     Mối nối KHÔNG LIỀN gần nhất mà thẻ thứ hai phục vụ:
       · cú nhảy CÙNG NGUỒN (`jumpAhead`, luôn gần hơn mối nối nguồn) — khe rỗi giữ CHÍNH file đang xem, đỗ ở điểm
         đến — khi mối nối nguồn kế (nếu có) còn cách nó ≥ `NHAY_QUA_KHE_CACH_SEC`; gần hơn thì cú nhảy seek tại chỗ
         (đường lui) và khe rỗi giữ nguồn kế;
       · không thì mối nối NGUỒN (`standbySwitch`).
     `HOAN_NAP_SAU_LAT_MS` sau một lần lật: không mục tiêu nào (thẻ vừa rời vai đứng yên — không tháo decoder, không
     seek ngay sau mối nối) — trừ khi mối nối kế tới quá gần để chờ. */
  const nhayQuaKhe =
    jumpAhead !== null && !!videoUrl && videoUrl !== standbyFailedUrl &&
    (standbySwitch === null || standbySwitch.spliceAt - jumpAhead.spliceAt >= NHAY_QUA_KHE_CACH_SEC);
  const mucTieuNhay = nhayQuaKhe ? jumpAhead : null;
  const mucTieuNguon = mucTieuNhay ? null : standbySwitch;
  const mocMucTieu = mucTieuNhay?.spliceAt ?? mucTieuNguon?.spliceAt ?? null;
  const trongHoanNap =
    performance.now() - latLucRef.current < HOAN_NAP_SAU_LAT_MS &&
    (mocMucTieu === null || mocMucTieu - currentTime > HOAN_NAP_SAU_LAT_MS / 1000 + NHAY_QUA_KHE_CACH_SEC / 2);
  const standbyBoundary = trongHoanNap ? null : mocMucTieu; // nơi cú lật XẢY RA, không phải nơi clip kế bắt đầu — xem `UpcomingSwitch.spliceAt`
  const mucTieuVao = mucTieuNhay?.timelineStart ?? mucTieuNguon?.timelineStart ?? null;
  const standbyRate = mucTieuVao !== null ? rateTaiMoc(segmentsPhat, mucTieuVao, mainSourceId) : 1;
  const khoaMucTieu = mucTieuNhay ? previewKey : mucTieuNguon?.sourceKey ?? null;
  const standbyEntry: SourceEntry | null =
    khoaMucTieu === null ? null : khoaMucTieu === '' ? sourcesPhat[0] ?? null : sourcesPhat.find((e) => e.id === khoaMucTieu) ?? null;
  const urlMucTieu = mucTieuNhay ? videoUrl || null : standbyEntry?.url ?? null;
  const standbyUrlWanted = !trongHoanNap && urlMucTieu && urlMucTieu !== standbyFailedUrl ? urlMucTieu : null;
  /* Độ dài khung của NGUỒN KẾ. `frameSec` của component là của nguồn ĐANG XEM; chỗ đỗ tính bằng nó thì sai với
     nguồn khác fps. */
  const sbFpsKe = standbyEntry?.probe?.video?.fps;
  /* fps CHƯA probe ⇒ khung dự phòng (1/30) có thể DÀI hơn khung thật (60 fps) — trần bò tính theo nó là bò qua khung
     điểm vào lúc còn ẩn ⇒ `fpsBiet` false thì chỗ đỗ không ghi pts (`tranBo` = 0, không bò). */
  const sbFpsBiet = !!sbFpsKe && Number.isFinite(sbFpsKe) && sbFpsKe > 0;
  const standbyFrameSec = sbFpsBiet ? 1 / sbFpsKe! : 1 / FALLBACK_FPS;
  {
    // Sàn seek mồi của NGUỒN KẾ — cùng công thức `firstFrameSecRef` nhưng theo probe của nó.
    const sbStart = standbyEntry?.probe?.startTimeSec ?? 0;
    const sbFloor = sbStart > 0 ? sbStart + standbyFrameSec * 1.5 : 0;
    const mt = mucTieuNhay ?? mucTieuNguon;
    standbyPrimeRef.current =
      standbyUrlWanted && mt && standbyBoundary !== null
        ? {
            url: standbyUrlWanted,
            sourceTime: Math.max(mt.sourceTime, sbFloor),
            rate: standbyRate,
            frameSec: standbyFrameSec,
            fpsBiet: sbFpsBiet,
            goc: sbStart,
            giu: locateTimeline(segmentsPhat, mt.timelineStart, mainSourceId)?.segment.tocDo?.giuCaoDo !== false,
            boundary: standbyBoundary,
            timelineStart: mt.timelineStart,
            kind: mucTieuNhay ? 'nhay' : 'nguon',
            sourceKey: mucTieuNhay ? previewKey : mucTieuNguon!.sourceKey,
          }
        : null;
  }
  /* Khe rỗi GIỮ nguồn cũ ⇒ phải có người thả khi nguồn ấy KHÔNG CÒN trong dự án (gỡ nguồn, mở dự án khác): URL
     không thuộc `sources` nào nữa là một decoder mồ côi, không phải thứ sẽ được hoán đổi trở lại. */
  const urlKheRoi = slots.urls[otherSlot(slots.active)];
  const kheRoiMoCoi =
    urlKheRoi !== null && urlKheRoi !== standbyUrlWanted && urlKheRoi !== videoUrl && !sourcesPhat.some((e) => e.url === urlKheRoi)
      ? urlKheRoi
      : null;
  // Mồ côi ĐI TRƯỚC: `standbyFailedUrl` không bao giờ được xoá, để nó đứng trước là tắt luật mồ côi tới hết phiên.
  const derived = deriveSlots(slots, videoUrl || null, standbyUrlWanted, kheRoiMoCoi ?? standbyFailedUrl, mucTieuNhay !== null);
  if (derived.slots !== slots) {
    /* HOẶC chứ không GÁN: setState-trong-render có thể chạy HAI lượt liền (lượt hoán đổi, rồi một lượt chỉnh khe
       rỗi — thả URL mồ côi, nhận nguồn kế) trước khi effect `[videoUrl]` kịp đọc cờ. Gán thẳng thì lượt sau ghi
       `false` đè lên `true` và cú hoán đổi bị xử như đổi NGUỘI: `loadState = 'loading'` chờ một `loadstart` không
       bao giờ tới. Effect ấy tự hạ cờ khi đọc; cờ lạc sang một cú đổi nguội thật thì cửa `readyState` chặn. */
    swapServedRef.current = swapServedRef.current || derived.swapped;
    setSlots(derived.slots);
  }
  const standbySlot = otherSlot(slots.active);
  const standbyUrl = slots.urls[standbySlot];

  /**
   * ĐỖ khe rỗi ĐÚNG điểm vào (luật 1 của «MỐI NỐI QUA KHE RỖI»): dừng, tốc độ clip kế (đặt lúc còn ẨN — không
   * bao giờ đổi rate trên thẻ đang hiện), seek tới CHÍNH `diem`, rồi chờ rVFC báo khung tại chỗ ấy đã được
   * TRÌNH ⇒ `doSanRef.daTrinh`. Chỉ khi có cờ ấy thì onFrame mới được lật sang thẻ này; chưa có ⇒ đường lui.
   * Đã đỗ đúng chỗ (cùng khe, cùng URL, cùng điểm, không đang seek) thì không seek lại.
   */
  const doKheRoi = useCallback((el: HTMLVideoElement, slot: SlotIndex, url: string, diem: number, rate: number, frameSec: number, fpsBiet: boolean) => {
    if (el.playbackRate !== rate) el.playbackRate = rate;
    if (!el.paused) el.pause();
    const cu = doSanRef.current;
    if (cu && cu.slot === slot && cu.url === url && Math.abs(cu.diem - diem) < 1e-6 && !el.seeking) {
      // Đỗ sẵn đúng chỗ: tốc độ/khung là của mục tiêu HIỆN HÀNH, không giữ số lúc đỗ — cú lật và `huyBo` đọc lại chúng.
      cu.rate = rate;
      cu.frameSec = frameSec;
      if (dungDiemVao(cu, el.currentTime)) return;
    }
    const ghi = { slot, url, diem, daTrinh: false, pts: Number.NaN, rate, frameSec, daBo: false };
    doSanRef.current = ghi;
    // Sổ vòng đời chỗ đỗ (chỉ trang tự kiểm): cú seek đỗ và MỌI rVFC sau nó — chỗ đỗ kẹt (N72) đọc từ đây.
    ghiSoLat({ doSeek: diem, slot, ct: Math.round(el.currentTime * 1e4) / 1e4, paused: el.paused, rs: el.readyState });
    try {
      el.currentTime = diem;
    } catch {
      return; // chưa seek được — metadata về sẽ gọi lại
    }
    if (typeof el.requestVideoFrameCallback !== 'function') return;
    if ((globalThis as { __skyNhatKyLat?: unknown }).__skyNhatKyLat) {
      el.addEventListener('seeked', () => ghiSoLat({ doSeeked: diem, ct: Math.round(el.currentTime * 1e4) / 1e4, cu: doSanRef.current !== ghi }), { once: true });
    }
    const cho = (_n: number, m: { mediaTime?: number }): void => {
      if (doSanRef.current !== ghi) return;
      const mt = typeof m?.mediaTime === 'number' ? m.mediaTime : el.currentTime;
      ghiSoLat({ doCb: diem, mt: Math.round(mt * 1e4) / 1e4, ct: Math.round(el.currentTime * 1e4) / 1e4, seeking: el.seeking, paused: el.paused });
      // Khung CHỨA điểm vào: pts ≤ điểm vào < pts + 1 khung (điểm vào giữa khung vẫn là khung ấy). Nhận theo DANH TÍNH
      // khung cả khi `seeking` còn bật — xem `KHOI_DO_TRAN_MS`.
      if ((cheDoXacNhanDo >= 1 || !el.seeking) && mt <= diem + 1e-3 && mt > diem - frameSec - 1e-3) {
        ghi.daTrinh = true;
        ghi.pts = fpsBiet ? mt : Number.NaN; // ranh khung điểm vào — trần bò (`tranBo`); fps chưa probe ⇒ NaN, không bò
        const b = boRef.current;
        if (b?.khoi && b.ds === ghi) { // bấm phát vi mô xong việc ⇒ dừng tại chỗ, tốc độ clip (không seek lại)
          boRef.current = null;
          window.clearTimeout(b.hen);
          el.pause();
          if (el.playbackRate !== ghi.rate) el.playbackRate = ghi.rate;
        }
      } else el.requestVideoFrameCallback(cho);
    };
    el.requestVideoFrameCallback(cho);
    if (cheDoXacNhanDo >= 2 && fpsBiet) el.addEventListener('seeking', () => khoiDoRef.current(el, ghi), { once: true });
  }, []);
  /** Hết bò mà chưa lật (quá hạn · dừng · đường lui) ⇒ dừng + tốc độ clip (`doKheRoi`: còn trong trần bò ⇒ không seek
   *  lùi, vẫn lật được bằng đường `play()` sau lật); thẻ đã lên vai thì chỉ xoá sổ. */
  const huyBo = useCallback((): void => {
    const b = boRef.current;
    if (!b) return;
    boRef.current = null;
    window.clearTimeout(b.hen);
    // Chỗ đỗ đã đổi (mục tiêu mới) ⇒ `doKheRoi` của mục tiêu ấy đã dừng thẻ.
    if (b.el !== videoRef.current && doSanRef.current === b.ds) doKheRoi(b.el, b.ds.slot, b.ds.url, b.ds.diem, b.ds.rate, b.ds.frameSec, Number.isFinite(b.ds.pts));
  }, [doKheRoi]);
  /** Bấm phát vi mô khe rỗi mà cú seek đỗ vừa tới engine — xem `KHOI_DO_TRAN_MS`. Hết hạn chưa xác nhận ⇒ chỉ dừng
   *  (không `huyBo` → `doKheRoi`: không seek lại). */
  khoiDoRef.current = (el: HTMLVideoElement, ds: NonNullable<typeof doSanRef.current>): void => {
    const p = standbyPrimeRef.current;
    if (doSanRef.current !== ds || ds.daTrinh || boRef.current || !el.paused || el === videoRef.current) return;
    if (!p || p.url !== ds.url || Math.abs(p.sourceTime - ds.diem) > 1e-6) return;
    const ptsDanh = p.goc + Math.floor((ds.diem - p.goc) / ds.frameSec + 1e-6) * ds.frameSec; // khung danh định chứa điểm vào
    const tran = tranBo({ diem: ds.diem, pts: ptsDanh, frameSec: ds.frameSec }) / 4;
    if (tran < 5e-4) return;
    ds.pts = ptsDanh; // tạm — rVFC xác nhận thay bằng pts thật
    ds.daBo = true;
    datCaoDoAn(el, ds);
    el.playbackRate = tran / (KHOI_DO_TRAN_MS / 1000);
    const b = { el, ds, khoi: true, hen: 0 };
    b.hen = window.setTimeout(() => {
      if (boRef.current !== b) return;
      boRef.current = null;
      ghiSoLat({ khoiDoHet: ds.diem, ct: Math.round(el.currentTime * 1e4) / 1e4 });
      if (el !== videoRef.current) {
        el.pause();
        if (el.playbackRate !== ds.rate) el.playbackRate = ds.rate;
      }
    }, KHOI_DO_TRAN_MS);
    boRef.current = b;
    ghiSoLat({ khoiDo: ds.diem, toc: el.playbackRate, ptsDanh: Math.round(ptsDanh * 1e4) / 1e4 });
    void el.play().catch(() => {}); // bị dừng giữa chừng ⇒ AbortError — đúng ý
  };
  /** Bắt đầu BÒ khe rỗi đã đỗ (xem `KHOI_TRUOC_SEC`). Mọi điều kiện không đủ ⇒ không làm gì (đường cũ: `play()` sau lật). */
  const batDauBo = useCallback((el: HTMLVideoElement): void => {
    const ds = doSanRef.current;
    if (!khoiDongBo || boRef.current || coClipGiuRef.current || !ds || !ds.daTrinh || !el.paused || el.seeking) return;
    if (!dungDiemVao(ds, el.currentTime)) return;
    const con = tranBo(ds) - Math.max(0, el.currentTime - ds.diem); // lần bò trước (bị dừng) đã tiêu một phần trần
    if (con < 2e-3) return;
    ds.daBo = true;
    datCaoDoAn(el, ds);
    el.playbackRate = con / ((KHOI_TRAN_MS / 1000) * 1.5);
    ghiSoLat({ bo: el.playbackRate, diem: ds.diem, pts: ds.pts });
    boRef.current = { el, ds, hen: window.setTimeout(huyBo, KHOI_TRAN_MS) };
    void el.play().catch(() => {}); // bị dừng giữa chừng (`huyBo`) ⇒ AbortError — đúng ý
  }, [huyBo]);
  /** Khe rỗi có metadata ⇒ đỗ tới điểm vào clip kế (WebKit không vẽ gì nếu không seek — finding 6). */
  const handleStandbyLoadedMetadata = useCallback(() => {
    const slot = otherSlot(activeSlotRef.current);
    const el = slotElsRef.current[slot];
    const prime = standbyPrimeRef.current;
    if (!el || !prime || el.getAttribute('src') !== prime.url) return;
    doKheRoi(el, slot, prime.url, prime.sourceTime, prime.rate, prime.frameSec, prime.fpsBiet);
  }, [doKheRoi]);
  /** Khe rỗi đã có ảnh: nơi không có rVFC thì readyState là bằng chứng duy nhất. */
  const noteStandbyFrame = useCallback(() => {
    const el = slotElsRef.current[otherSlot(activeSlotRef.current)];
    if (!el) return;
    if (typeof el.requestVideoFrameCallback === 'function') return;
    if (el.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) standbyFrameRef.current = true;
  }, []);
  /** Khe rỗi từ chối file: ghi nhớ để không nạp lại; ranh giới ấy sẽ đổi nguồn NGUỘI (đường lui). */
  const handleStandbyError = useCallback(() => {
    const el = slotElsRef.current[otherSlot(activeSlotRef.current)];
    setStandbyFailedUrl(el?.getAttribute('src') ?? null);
  }, []);

  // Khe rỗi đổi URL: quên ảnh cũ; URL về null thì THẢ decoder thật (gỡ attribute `src` không
  // tự huỷ tài nguyên đã nạp — phải `load()` lại để element về EMPTY). rVFC báo ảnh đã trình.
  /** Khe nào đã từng nhận src — để biết lúc URL về null là có tài nguyên cần thả. */
  const slotLoadedRef = useRef<[boolean, boolean]>([false, false]);
  useEffect(() => {
    standbyFrameRef.current = false;
    const el = slotElsRef.current[standbySlot];
    if (!el) return;
    if (!standbyUrl) {
      // React đã gỡ attribute `src`; `currentSrc` có thể vẫn kể URL cũ (trình duyệt) hoặc rỗng
      // (jsdom) — cờ riêng mới là bằng chứng chắc rằng khe này đang cầm decoder.
      if (slotLoadedRef.current[standbySlot]) {
        slotLoadedRef.current[standbySlot] = false;
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
      return;
    }
    slotLoadedRef.current[standbySlot] = true;
    el.muted = true;
    el.pause();
    const ds = doSanRef.current;
    if (ds && (ds.slot !== standbySlot || ds.url !== standbyUrl)) doSanRef.current = null; // chỗ đỗ cũ là của thẻ/URL khác
    if (typeof el.requestVideoFrameCallback !== 'function') return;
    let handle = 0;
    const onFrame = () => {
      standbyFrameRef.current = true;
    };
    handle = el.requestVideoFrameCallback(onFrame);
    return () => el.cancelVideoFrameCallback(handle);
  }, [standbyUrl, standbySlot]);

  // Mục tiêu đổi khi khe rỗi đã có metadata (người dựng kéo playhead tới một clip khác của cùng nguồn kế, hay mối
  // nối kế đổi) ⇒ ĐỖ lại đúng điểm vào mới. `doKheRoi` tự bỏ qua khi đã đỗ đúng chỗ.
  const standbyPrimeTime = standbyPrimeRef.current?.sourceTime ?? null;
  const standbyPrimeUrl = standbyPrimeRef.current?.url ?? null;
  useEffect(() => {
    const el = slotElsRef.current[standbySlot];
    if (!el || !standbyUrl || standbyPrimeTime === null || standbyPrimeUrl !== standbyUrl) return;
    if (el.readyState < HTMLMediaElement.HAVE_METADATA) return;
    doKheRoi(el, standbySlot, standbyUrl, standbyPrimeTime, standbyRate, standbyFrameSec, sbFpsBiet);
  }, [standbyPrimeTime, standbyPrimeUrl, standbyUrl, standbySlot, standbyFrameSec, sbFpsBiet, standbyRate, doKheRoi]);

  /* Chẩn đoán cho sổ lật (chỉ đọc khi một mối nối rơi về đường lui): vì sao lượt render này KHÔNG có mục tiêu khe rỗi. */
  chanDoanKheRoiRef.current = {
    hoanNap: trongHoanNap, nhay: mucTieuNhay !== null, nguon: mucTieuNguon !== null, url: urlMucTieu !== null,
    loi: urlMucTieu !== null && urlMucTieu === standbyFailedUrl, khe: standbyUrl === null ? null : standbyUrl === urlMucTieu,
    prime: standbyPrimeRef.current !== null, moc: standbyBoundary,
  };
  /* Ảnh chụp mục tiêu cho `onFrame` — CHỈ khi khe rỗi đang cầm ĐÚNG URL của mục tiêu (lượt render vừa đổi mục tiêu
     thì khe rỗi còn cầm URL cũ tới commit kế: lật sang nó là lật sang sai nguồn). */
  {
    const p = standbyPrimeRef.current;
    standbyInfoRef.current =
      standbyUrl && p && p.url === standbyUrl && standbyBoundary !== null
        ? { slot: standbySlot, url: standbyUrl, prime: p.sourceTime, boundary: p.boundary, timelineStart: p.timelineStart,
            rate: p.rate, frameSec: p.frameSec, kind: p.kind, sourceKey: p.sourceKey }
        : null;
  }
  // Khe hoạt động có src ⇒ ghi cờ (khi nó thành khe rỗi rồi URL về null, effect trên thả nó).
  const activeUrlHeld = slots.urls[slots.active];
  useEffect(() => {
    if (activeUrlHeld) slotLoadedRef.current[activeSlotRef.current] = true;
  }, [activeUrlHeld]);

  // Hoán đổi khe: element rời khỏi vai hoạt động phải im (pause + mute) — nó có thể còn đang
  // phát đuôi A khi playhead đã sang B.
  useEffect(() => {
    const idle = slotElsRef.current[otherSlot(slots.active)];
    if (!idle) return;
    idle.muted = true;
    idle.pause();
  }, [slots.active]);

  /**
   * PREVIEW ĐI THEO PLAYHEAD: playhead đứng vào clip của nguồn nào thì `<video>` phải chứa file nguồn ấy —
   * qua gương `setPreviewSource` (CẤM `setVideoSource`: nó releaseUrl + clearThumbs, đốt cache của nguồn kia).
   *
   * Chỉ chạy khi PLAYHEAD ĐỔI CHỖ (ref chặn mọi lượt render khác), vì chiều ngược lại phải sống được: bấm tên
   * nguồn trong sidebar đổi preview bằng tay trong lúc playhead vẫn nằm trên clip nguồn cũ — effect này mà
   * chạy theo `previewSourceId` thì nó đảo ngay cú bấm ấy. Khe trống: GIỮ nguồn hiện tại.
   *
   * `keepPlaying`: đây là đường đi của cú phát-xuyên-ranh-giới — dừng phát ở đây là đoạn nối hai nguồn
   * không bao giờ phát liền được; còn đổi tay từ sidebar vẫn dừng.
   */
  const autoSwitchAtRef = useRef<{ t: number; segs: readonly VideoSegment[] } | null>(null);
  useEffect(() => {
    const cu = autoSwitchAtRef.current;
    if (cu && cu.t === currentTime && cu.segs === segmentsPhat) return;
    /* Playhead ĐỨNG YÊN mà bản phát đổi — bản dựng sẵn vừa xong, hay bị huỷ vì clip vừa sửa (26/09): đổi sang/khỏi nguồn
       ảo NGAY, kể cả lúc dừng — để tới lúc bấm phát mới đổi là một cú nạp nguội ngay khung đầu. Chỉ khi clip dưới playhead
       hay preview đang là nguồn ảo: cú chọn nguồn bằng tay ở sidebar vẫn được giữ. */
    const chiBanDung = cu !== null && cu.t === currentTime;
    autoSwitchAtRef.current = { t: currentTime, segs: segmentsPhat };
    const st = useStore.getState();
    const phat = phatCua(st);
    const mainId = st.sources[0]?.id ?? null;
    const hit = locateTimeline(phat.segments, currentTime, mainId);
    if (!hit) return; // khe trống: giữ nguồn đang preview
    if (chiBanDung && !hit.segment.sourceId?.startsWith(TIEN_TO_BAN_DUNG) && !st.previewSourceId?.startsWith(TIEN_TO_BAN_DUNG)) return;
    const entry = sourceOf(phat.sources, hit.segment);
    if (entry && entry.id !== (st.previewSourceId ?? mainId)) {
      st.setPreviewSource(entry.id, { keepPlaying: true });
    }
  }, [currentTime, segmentsPhat]);

  /** Neo giờ thật của vòng kín tốc độ ramp (xem `tocDoPhatTai`): clip · dấu nhảy của store · (thước, giờ tường) lúc neo
      và lúc effect chạy trước. `null` = không phát clip ramp. */
  const neoRampRef = useRef<{ id: string; gen: number; tl: number; luc: number; tlTruoc: number; lucTruoc: number; tam: boolean } | null>(null);
  /* TỐC ĐỘ CLIP: thẻ <video> phát ở rate của clip DƯỚI playhead, giữ cao độ bằng `preservesPitch` của
     WebKit — cùng con số `setpts`/`atempo` mà exporter dựng, nên xem thử và file ra cùng một tốc độ. Khe
     trống hay clip 1× ⇒ 1. Đọc theo `currentTime` + `segments` để đổi rate giữa lúc đang phát cũng ăn ngay. */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const st = useStore.getState();
    const mainIdRate = st.sources[0]?.id ?? null;
    const hit = locateTimeline(phatCua(st).segments, currentTime, mainIdRate);
    /* Ở commit ĐẦU của một mối nối, playhead đã sang clip kế mà thẻ đang hiện vẫn là thẻ của nguồn CŨ — đặt
       tốc độ của clip kế lên nó là một cú đổi `playbackRate` trên thẻ 4K đang phát, đồng bộ ~250–280 ms, rơi
       ĐÚNG mốc cắt. Thẻ của clip kế đã mang sẵn tốc độ từ lúc còn đỗ ẩn; thẻ cũ sắp bị dừng.
       Canh bằng DANH TÍNH THẺ, không bằng store: effect «preview đi theo playhead» khai TRƯỚC effect này và
       `setPreviewSource` là đồng bộ, nên lúc tới đây store ĐÃ nói nguồn kế — so `sourceKey` với
       `previewSourceId` không bao giờ bắt được mối nối. Thẻ có `src` ≠ `videoUrl` của store = thẻ SẮP RỜI
       VAI: để yên. Commit kế (dep `videoUrl`, `videoRef` đã trỏ thẻ mới) mới đặt tốc độ + cao độ cho đúng thẻ. */
    if (dongHoNguon(video, st.videoUrl) === null) return;
    /* HM-FC-08: clip có đường tốc độ ⇒ tốc độ của đường tại đầu đọc, lượng tử 1/6 quãng tám (`tocDoPhatTai`) —
       effect này chạy mỗi lần thước đăng, và phép gán dưới chỉ xảy ra khi NẤC đổi. Không ramp ⇒ `rateCuaClip`. */
    /* Clip ramp ĐANG PHÁT ⇒ vòng kín: thước trễ giờ thật bao nhiêu kể từ lúc neo (`tocDoPhatTai` đuổi phần ấy). Neo lại
       — không đuổi — khi: đổi clip · cú nhảy có chủ ý (`nhayGen`) · thước ĐỨNG > `KHUNG_DUNG_NAN_MS` giữa hai lần chạy
       (đúng luật «vừa chạy lại» của bed: bed đã nắn về hình thì vòng kín cũng lấy hình làm gốc, không kéo hình đi
       trước nhạc) · lệch > `NEO_RAMP_LECH_SEC`. Clip không ramp, dừng, thẻ dừng/đang seek (cả phần giữ khung) ⇒ bỏ neo. */
    const seg = hit?.segment;
    let tre = 0;
    /* Cú nhảy cùng nguồn CÒN CHỜ ĐÁP (`nhayChoDapRef`) ⇒ không neo: đồng hồ thẻ chưa nói về clip này, và mối nối bed đã
       nắn theo cú seek — tính nó thành «trễ» là kéo hình đi trước bed (rà soát cuối 3.2). Neo MỚI là neo TẠM: lần chạy kế
       neo lại một lần nữa ở vị trí thật của hình (phủ cả nhánh nhảy `timeline === null` của `publishFromElement`). */
    if (seg?.tocDo?.duong && st.isPlaying && !video.paused && !video.seeking && nhayChoDapRef.current === null) {
      const now = performance.now();
      const neo = neoRampRef.current;
      const cungNeo = neo !== null && neo.id === seg.id && neo.gen === st.nhayGen;
      const dung = cungNeo && now - neo.lucTruoc - (currentTime - neo.tlTruoc) * 1000 > KHUNG_DUNG_NAN_MS;
      tre = cungNeo ? neo.tl + (now - neo.luc) / 1000 - currentTime : Number.NaN;
      if (!cungNeo || neo.tam || dung || !(Math.abs(tre) <= NEO_RAMP_LECH_SEC)) {
        neoRampRef.current = { id: seg.id, gen: st.nhayGen, tl: currentTime, luc: now, tlTruoc: currentTime, lucTruoc: now,
          tam: !cungNeo };
        tre = 0;
      } else {
        neo.tlTruoc = currentTime;
        neo.lucTruoc = now;
      }
    } else neoRampRef.current = null;
    const rate = seg ? tocDoPhatGiu(seg, currentTime, tre, video.playbackRate) : 1;   // trễ 20 ms khi rời nấc — xem hàm
    const giu = hit?.segment.tocDo?.giuCaoDo !== false;
    if (video.playbackRate !== rate) video.playbackRate = rate;
    const v = video as HTMLVideoElement & { preservesPitch?: boolean };
    if (v.preservesPitch !== giu) v.preservesPitch = giu;
  }, [currentTime, segmentsPhat, videoUrl]);

  /**
   * The last playhead value this component published from the element.
   *
   * It is what tells "the operator asked to jump" apart from "the element reported where it is". A dead
   * zone instead (0.3 s) silently drops every seek shorter than 9 frames: clicking a clip logged at 0:06:30
   * while the picture sits at 0:06:30.20 moves nothing, and the timecode then lies about what is on screen.
   */
  const playheadEchoRef = useRef<number>(Number.NaN);

  /**
   * Vị trí TRONG FILE mà chỗ này vừa XIN element đi tới — xem `TRE_SEEK_SEC`.
   * `null` = chưa xin gì cho nguồn đang gắn (vừa đổi `src`), lúc ấy phép so rơi về playhead.
   */
  const seekDaXinRef = useRef<number | null>(null);

  /* ═══ MÁY ĐUÔI — phát QUA đuôi hình tới mốc add-in xa nhất ═══════════════════════════════════
   *
   * `duoiRef` là đồng hồ (ref: đổi 15 lần/giây, không được kéo cả component render theo); `dangPhatDuoi`
   * là MẶT của nó cho JSX (tấm che đen) và cho effect vòng rAF bên dưới.
   *
   * Ba cửa VÀO, cùng đi qua `vaoDuoiNeuCon`: `publishFromElement` và `handleEnded` (hai chỗ trả `done` khi
   * đang phát) và effect play (bấm PLAY khi REC đã đứng sau đuôi hình). Ba cửa RA: tới `mocAddInXaNhat`
   * (dừng thật, hạ isPlaying), bấm PAUSE (effect `[isPlaying]`), kéo REC lùi vào hình (effect
   * `[currentTime]` — hình phát lại qua đúng effect play thường).
   */
  const duoiRef = useRef<DuoiPhat | null>(null);
  const [dangPhatDuoi, setDangPhatDuoi] = useState(false);

  /* ═══ MÁY GIỮ KHUNG (HM-FC-07) — xem `GiuPhat`. `vaoGiuCuoiRef` là cửa vào phần giữ CUỐI cho
     `publishFromElement`/`handleEnded` (khai trước chúng); thân gán ở dưới, sau `applyMute`. */
  const giuRef = useRef<GiuPhat | null>(null);
  const [dangGiu, setDangGiu] = useState(false);
  const vaoGiuCuoiRef = useRef<(dongHo: number) => boolean>(() => false);
  /** `latKheRoi` khai SAU máy giữ; máy giữ gọi nó lúc hết phần giữ cuối qua ref này (gán cạnh `latKheRoi`). */
  const latKheRoiRef = useRef<(tg: KheRoiInfo) => boolean>(() => false);

  /**
   * Hình hết ở `timelineEnd`: còn add-in xa hơn thì vào đuôi và trả `true`; không thì trả `false` và người
   * gọi tự dừng (mã dừng nằm tại chỗ gọi, không chép vào đây). Đang trong đuôi rồi mà bị gọi lại (vd.
   * `seeked` sau một cú kéo REC trong đuôi) ⇒ chỉ trả `true`; vòng rAF tự neo lại đồng hồ theo playhead mới.
   */
  const vaoDuoiNeuCon = useCallback(
    (timelineEnd: number): boolean => {
      const st = useStore.getState();
      const qd = quyetDinhHetHinh(timelineEnd, st.overlays, st.musicTracks);
      if (qd.kind !== 'duoi') return false;
      if (duoiRef.current === null) {
        // Hình ĐỨNG: element đang trôi quá đuôi clip (clip cắt ngắn hơn file) thì dừng nó; effect
        // play phía dưới thấy `duoiRef` là không gọi play() lại chừng nào còn đuôi.
        const video = videoRef.current;
        if (video && !video.paused) video.pause();
        duoiRef.current = { hetHinh: qd.tu, tu: qd.tu, mocMs: performance.now(), daDang: qd.tu };
        playheadEchoRef.current = qd.tu;
        setCurrentTime(qd.tu, LIEN_TUC);
        duoiRef.current.daDang = useStore.getState().currentTime;
        setDangPhatDuoi(true);
      }
      return true;
    },
    [setCurrentTime],
  );

  /**
   * Ghi sổ cú nhảy cùng nguồn VỪA BẮN — xem `nhayChoDapRef`. Điểm vào lấy bằng ĐÚNG hàm mà effect «hình đi
   * theo playhead» dùng để seek (`previewSeekTarget`), nên người bắn và người chờ không thể nói hai điểm vào
   * khác nhau; `null` (thước không thuộc clip nào của nguồn đang xem) ⇒ không mở sổ, đường thường lo.
   */
  const ghiNhayChoDap = useCallback((den: number) => {
    const st = useStore.getState();
    const mainId = st.sources[0]?.id ?? null;
    const key = previewKeyOf(st.previewSourceId, mainId);
    const nguon = previewSeekTarget(segmentsRef.current, den, key, mainId);
    if (nguon === null) {
      nhayChoDapRef.current = null;
      return;
    }
    const rate = rateTaiMoc(segmentsRef.current, den, mainId);
    nhayChoDapRef.current = {
      den,
      nguon,
      rate: rate > 0 ? rate : 1,
      han: performance.now() + NHAY_CHO_DAP_MS,
    };
  }, []);

  /**
   * Một cú LẬT đã được HẸN cho đúng mục tiêu khe rỗi hiện hành (và chưa quá hạn)? Khi đó đường lui «thẻ ra đã ra khỏi
   * clip ⇒ nhảy thước» của `publishFromElement` PHẢI nhường: đồng hồ thẻ ra có thể đã qua đuôi (thẻ ở 2×: `currentTime`
   * 16,004 khi khung đang trình vẫn là khung hợp lệ cuối 15,967) trong lúc cú lật đã hẹn cho lượt vẽ kế — để đường lui
   * đổi khe theo URL trước hẹn là thẻ vào `play()` có tiếng ngay và khung đầu đứng ~0,5 s. Hẹn bị từ chối/quá hạn thì sổ
   * hẹn được xoá và đường lui lấy lại quyền.
   */
  const dangChoLat = useCallback((): boolean => {
    const hen = latHenRef.current;
    const sb = standbyInfoRef.current;
    return !!(hen && sb && hen.slot === sb.slot && hen.url === sb.url && hen.prime === sb.prime && performance.now() <= hen.han + 250);
  }, []);

  const publishFromElement = useCallback(() => {
    const video = videoRef.current;
    const st = useStore.getState();
    /* Element chưa phải element của nguồn đang preview ⇒ nó KHÔNG có quyền phát
       biểu gì cả — không publish, không auto-advance. Xem khối `dongHoNguon` ở đầu file. */
    const dongHo = dongHoNguon(video, st.videoUrl);
    if (!video || dongHo === null) return;
    const mainId = st.sources[0]?.id ?? null;
    const key = previewKeyOf(st.previewSourceId, mainId);
    /* Đang XEM NHƯ FILE RA thì mọi quyết định đi qua cặp hàm renderPreview* — cùng guard
       với đường thường, chỉ khác ĐÍCH nhảy (clip kế của danh sách xuất, không phải timeline). */
    const previewOrder = st.renderPreviewOrder;
    /* ═══ CÚ NHẢY VỪA BẮN — CHỜ THẺ ĐÁP RỒI HÃY MAP ═════════════════════════════════════════════
       Xem `nhayChoDapRef`. Giữa lúc cú seek chưa đáp, đồng hồ thẻ KHÔNG nói về clip đang giữ thước; ở bố cục
       trùng vùng file nó vẫn map được qua CẢ HAI clip, nên map nó là sai theo cả hai hướng (lùi 2 giây ⇒ vòng
       phát lại · tới 2 giây ⇒ mất đoạn đầu clip đích). Khung nào lệch khỏi điểm vào quá `TRE_SEEK_SEC` thì
       không phải câu trả lời của cú seek này ⇒ GIỮ thước, không publish. Khung đúng thì publish qua CLIP ĐÍCH
       (cộng thẳng vào `den`), không qua bản đồ chung. Chế độ XEM NHƯ FILE RA có cổng
       `renderPreviewPublishGate` riêng nên sổ này đứng ngoài. */
    const cho = nhayChoDapRef.current;
    if (cho !== null) {
      if (
        !st.isPlaying ||
        previewOrder !== null ||
        performance.now() > cho.han ||
        Math.abs(st.currentTime - cho.den) > 1e-3
      ) {
        nhayChoDapRef.current = null; // dừng · file-ra · hết hạn · thước đã đi chỗ khác (người dựng seek đè)
      } else {
        const lech = dongHo - cho.nguon; // giây FILE kể từ điểm vào của clip ĐÍCH
        if (Math.abs(lech) > TRE_SEEK_SEC) return; // khung CŨ còn trên đường: giữ thước ở điểm đến
        // Thẻ đã QUA điểm vào ⇒ đóng sổ, đường thường (có gợi ý clip) nhận lại từ khung sau. Còn
        // hụt (đáp về TRƯỚC điểm vào, thường non nửa khung) ⇒ giữ sổ: cú đáp hụt có thể vài khung.
        if (lech >= 0) nhayChoDapRef.current = null;
        const t = cho.den + Math.max(0, lech) / cho.rate;
        playheadEchoRef.current = t;
        setCurrentTime(t, LIEN_TUC);
        return;
      }
    }
    /* GIỮ KHUNG (HM-FC-07): đang trong phần giữ thì hình ĐỨNG — thẻ (đã dừng ở khung biên) không có quyền phát
       biểu; thẻ vừa chạy tới đuôi FOOTAGE của clip có giữ cuối ⇒ vào phần giữ thay vì nhảy clip kế. */
    if (giuRef.current !== null) return;
    if (coClipGiuRef.current && st.isPlaying && vaoGiuCuoiRef.current(dongHo)) return;
    // Gợi ý «thước đang ở clip nào» — xem `publishTimelineTarget`: hai clip trùng vùng file thì
    // thứ tự mảng không phải câu trả lời, clip đang giữ thước mới là.
    const timeline = publishTimelineTarget(segmentsRef.current, dongHo, key, mainId, st.currentTime);
    if (timeline === null) {
      /* Vị trí element KHÔNG thuộc clip nào của nguồn đang preview — CẤM kéo playhead theo nó: element file A
         publish qua map mù là giật playhead từ vùng clip B về vùng A ngay tick đầu. Đang PHÁT thì đây là lúc
         chạy hết clip cuối của nguồn: nhảy tới clip kế trên timeline — KHÔNG ghi echo, để effect sync còn được
         phép seek element vào clip mới. */
      if (!st.isPlaying) return;
      if (dangChoLat()) return; // cú lật đã hẹn sẽ đưa thước sang clip kế — xem `dangChoLat`
      if (previewOrder) {
        const adv = renderPreviewAdvance(
          segmentsRef.current,
          previewOrder,
          st.currentTime,
          dongHo,
          key,
          mainId,
        );
        if (adv.kind === 'jump' && canNhayToi(adv.timelineStart, st.currentTime)) {
          setCurrentTime(adv.timelineStart, LIEN_TUC);
        } else if (adv.kind === 'done') {
          st.exitRenderPreview(); // hết danh sách — buổi chiếu xong, trả nguyên trạng
        }
        return;
      }
      const adv = autoAdvanceDecision(
        segmentsRef.current,
        st.currentTime,
        dongHo,
        key,
        mainId,
      );
      if (adv.kind === 'jump' && canNhayToi(adv.timelineStart, st.currentTime)) {
        ghiSoLat({ duongLui: 'nhayThuoc', den: adv.timelineStart, thuoc: Math.round(st.currentTime * 1000) / 1000, dongHo: Math.round(dongHo * 1000) / 1000,
          coMucTieu: standbyInfoRef.current !== null, chanDoan: chanDoanKheRoiRef.current });
        setCurrentTime(adv.timelineStart, LIEN_TUC);
      } else if (adv.kind === 'done' && !vaoDuoiNeuCon(adv.timelineEnd)) {
        // Hết hình VÀ không còn add-in xa hơn: dừng. Còn add-in ⇒ máy đuôi nhận.
        playheadEchoRef.current = adv.timelineEnd;
        setCurrentTime(adv.timelineEnd, LIEN_TUC);
        setIsPlaying(false);
      }
      return;
    }
    /* ═══ «MAP ĐƯỢC» KHÔNG PHẢI «ĐÚNG CHỖ» ═════════════════════════════════════════════════════════
       Thẻ đã đi QUA đuôi clip dưới thước mà con số VẪN map được — vì một clip KHÁC của cùng nguồn phủ đúng
       vùng file ấy (hai clip trùng vùng sau khi xếp lại rồi cắt lẹm: A[0,10)@0 và A[8,18)@10 ⇒ giây 10,033
       map ra thước 12,033). Publish nó là bắn thước đi 2 giây vào GIỮA clip kế, đúng mốc cắt; và vì thước đi
       tới xa hơn giờ thật giải thích được, bed nhạc đọc đó là một cú seek (`NHAY_DU_SEC`) rồi dừng/seek lại —
       mất ~0,3 s tiếng ở một mối nối thường. Cú TRÔI liền mạch vẫn đi qua: `upcomingJump` trả null đúng ở ca
       clip kế nối liền trong file, nên phép hỏi này không đụng vào một nhát SPLIT nào. Chế độ XEM NHƯ FILE RA
       có cổng riêng ngay dưới (`renderPreviewPublishGate`) nên không đi đường này. */
    if (st.isPlaying && !previewOrder) {
      const dang = locateTimeline(segmentsRef.current, st.currentTime, mainId);
      if (
        dang &&
        dang.sourceKey === key &&
        dongHo >= dang.segment.endTime - 1e-3 &&
        upcomingJump(segmentsRef.current, st.currentTime, key, mainId, null, Number.POSITIVE_INFINITY)
      ) {
        if (dangChoLat()) return; // cú lật đã hẹn (khe rỗi đỗ ở điểm đến) sẽ lo cú nhảy — xem `dangChoLat`
        const adv = autoAdvanceDecision(segmentsRef.current, st.currentTime, dongHo, key, mainId);
        if (adv.kind === 'jump' && canNhayToi(adv.timelineStart, st.currentTime)) {
          setCurrentTime(adv.timelineStart, LIEN_TUC); // KHÔNG ghi echo: effect sync phải được seek thẻ vào clip mới
          ghiNhayChoDap(adv.timelineStart); // …và từ đây tới lúc thẻ đáp, đừng map con số của nó
        }
        return;
      }
    }
    if (previewOrder && st.isPlaying) {
      /* Cổng chống «trôi lậu»: hai clip cùng nguồn nằm sát nhau thì element trôi thẳng từ đuôi
         clip giữ sang đầu clip BỎ TICK mà publishTimelineTarget vẫn map được — chế độ thường cho
         qua (và đó là lý do clip skip bị phát lẫn), chế độ file-ra phải bẻ về clip kế của danh
         sách. KHÔNG ghi echo ở nhánh jump — effect sync cần quyền seek element về điểm đến. */
      const gate = renderPreviewPublishGate(
        segmentsRef.current,
        previewOrder,
        st.currentTime,
        timeline,
        mainId,
      );
      if (gate.kind === 'jump') {
        if (Math.abs(gate.timelineStart - st.currentTime) > 1e-3) {
          setCurrentTime(gate.timelineStart, LIEN_TUC);
        } else {
          /* Đích trùng đúng chỗ playhead đang đứng (layout chồng lấn khi tắt magnet): set cùng
             giá trị không đổi state → effect sync không chạy lại — seek thẳng element ở đây. */
          const sameSourceSeek = previewSeekTarget(segmentsRef.current, gate.timelineStart, key, mainId);
          if (sameSourceSeek !== null) video.currentTime = sameSourceSeek;
        }
        return;
      }
      if (gate.kind === 'done') {
        st.exitRenderPreview();
        return;
      }
      // `wait`: publish của element CŨ giữa cú đổi nguồn — bỏ qua, không publish không nhảy.
      if (gate.kind === 'wait') return;
    }
    /* ═══ ƯU TIÊN VỊ TRÍ SEEK MỚI NHẤT ═══════════════════════════════════════════════════════════
       Đang DỪNG thì thước là chủ, element là kẻ đi theo: một `seeked` về muộn của cú seek đã bị bỏ không có
       quyền kéo REC về chỗ cũ. Nó vẫn được publish khi là CÂU TRẢ LỜI của lượt hiện tại (kể cả lệch một khung
       do element hạ xuống khung gần nhất — chặn cả ca ấy thì effect sync và element seek đuổi nhau vô tận).
       Đang PHÁT thì không áp: ở đó element MỚI là đồng hồ. */
    if (!st.isPlaying) {
      const xin = seekDaXinRef.current;
      const laCauTraLoi = xin !== null && Math.abs(dongHo - xin) <= TRE_SEEK_SEC;
      if (!laCauTraLoi && Math.abs(timeline - st.currentTime) > TRE_SEEK_SEC) return;
    }
    playheadEchoRef.current = timeline;
    setCurrentTime(timeline, LIEN_TUC);
  }, [setCurrentTime, setIsPlaying, vaoDuoiNeuCon, ghiNhayChoDap, dangChoLat]);

  useEffect(() => {
    const video = videoRef.current;
    /* Dấu hoán đổi dùng ĐÚNG MỘT lượt chạy của effect này — tiêu ở ĐẦU, trước mọi cửa return: để nó sống qua một
       lượt thoát sớm (echo, lệch dưới nửa khung) là để một cú bấm sau đó vào đúng mốc mối nối bị nuốt oan. */
    const dauHoanDoi = swapTokenRef.current;
    swapTokenRef.current = null;
    if (!video || loadState === 'error') return;
    // Playhead thuộc nguồn khác / khe trống của nguồn phụ: element này không có quyền seek.
    if (sourceTime === null) return;
    // Our own echo: acting on it would make the component fight the element for the playhead.
    if (Math.abs(currentTime - playheadEchoRef.current) < 1e-3) return;
    // Sub-frame differences are not seeks. Anything larger is honoured exactly.
    if (Math.abs(video.currentTime - sourceTime) < frameSec / 2) return;
    /* ĐÚNG commit hoán đổi: thẻ vừa lên đang phát từ điểm vào, lệch vài khung so với mốc do trễ commit —
       publish của chính commit này sẽ neo thước theo nó; seek ở đây là dựng lại cú khựng. Nhận diện bằng
       DANH TÍNH `currentTime` của commit ấy (dùng một lần), nên mọi seek của người dùng đều đi qua. */
    if (dauHoanDoi !== null) {
      const laCommitHoanDoi = Math.abs(currentTime - dauHoanDoi) < 1e-9;
      // Chỉ nuốt khi thẻ đã Ở/QUA điểm vào (đỗ xong, hay đang phát từ đó). Thẻ còn TRƯỚC điểm vào (đường lui) ⇒ seek như thường.
      if (laCommitHoanDoi && useStore.getState().isPlaying && video.currentTime >= sourceTime - 1e-3 &&
          video.currentTime - sourceTime < TRE_SEEK_SEC) return;
    }
    seekDaXinRef.current = sourceTime; // dấu thế hệ của cú seek mới nhất
    video.currentTime = sourceTime;
  }, [currentTime, sourceTime, frameSec, loadState]);

  const activeSegment = segmentAtTimeline(segments, currentTime);
  const audibleSegment = exportableSegmentAt(segments, currentTime);

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * LỚP XEM THỬ CÓ MÀU
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * KHOÁ LÀ MỘT CHUỖI, KHÔNG PHẢI MỘT OBJECT. `thongSoXemThu` dựng object MỚI mỗi lượt render; để nó vào
   * deps của effect là dựng lại cả context WebGL (và nạp lại một `.cube` 885 KB) mỗi lần thước chạy một
   * khung. Chuỗi JSON so bằng GIÁ TRỊ, nên effect chỉ chạy lại khi người dựng thật sự đụng vào một núm.
   *
   * `null` ở đây nghĩa là KHÔNG MOUNT canvas — xem khối cuối chú thích đầu `xemThuMau.ts`: đường
   * không-hiệu-ứng giữ nguyên thẻ `<video>` trần, không một context, không một texture, không một lượt vẽ.
   *
   * CLIP XUẤT ĐƯỢC THẮNG: `segmentAtTimeline` trả phần tử ĐẦU TIÊN phủ đầu đọc, mà tiêu đề nhóm gộp
   * (`isGroup`) đứng TRƯỚC các con và phủ trọn nhóm — hỏi nó thì clip trong nhóm gộp không bao giờ được xem
   * thử màu. Hỏi `exportableSegmentAt` (chính hàm exporter hỏi) trước; chỉ khi không có clip xuất được
   * (master chưa cắt) mới rơi về `activeSegment` — để gate stage V4 (núm màu trên master chưa cắt) vẫn đúng.
   */
  const clipTrongStore = exportableSegmentAt(segments, currentTime) ?? activeSegment ?? null;
  /* NÚM ĐANG KÉO đè lên clip TRƯỚC khi hỏi `thongSoXemThu`: store vẫn chỉ nhận giá trị lúc nhả tay, nhưng
     khung xem lớn đổi theo ngón tay. Hook này chỉ báo tối đa một lần mỗi khung màn hình, và trả `null` khi
     không ai kéo — tức đường không-kéo không tốn thêm gì. */
  const numKeo = useNumDangKeo();
  const clipXemThu = clipTrongStore ? apNumDangKeo(clipTrongStore, numKeo) : null;
  /* LỚP HIỆU CHỈNH ĐANG PHỦ ĐẦU ĐỌC cũng vào khoá xem thử: chỉ đọc clip thì kéo Phơi sáng của lớp làm file
     ra sáng lên mà khung xem đứng im. `lopXemThuTaiGiay` đi qua đúng bốn cửa của đường xuất (hàng ẩn ·
     gắn clip · clip xuất được · cửa sổ + lớp dùng được), nên cái khung xem nhuộm là cái file ra nhuộm.
     Khoá vẫn là chuỗi JSON: đầu đọc chạy mà không lớp nào đổi thì chuỗi không đổi, effect không chạy. */
  const lopXemThu = useMemo(
    () => lopXemThuTaiGiay(overlays, tracks, segments, currentTime),
    [overlays, tracks, segments, currentTime],
  );
  const khoaXemThu = JSON.stringify(thongSoXemThu(clipXemThu, lopXemThu));
  const thongSoMau = useMemo<ThongSoXemThu | null>(
    () => (khoaXemThu === 'null' ? null : (JSON.parse(khoaXemThu) as ThongSoXemThu)),
    [khoaXemThu],
  );
  /** Hộp React chứa `canvasMauChung` (canvas màu dùng chung, sống qua unmount). */
  const hopMauRef = useRef<HTMLDivElement>(null);
  const lopMauRef = useRef<LopXemThuMau | null>(null);
  /** Giây của khung đã vẽ lần cuối. `-1` = «vẽ lại đi» (đổi núm, đổi LUT, vừa dựng lớp). */
  const giayDaVeRef = useRef(-1);
  /* Thông số + `.cube` ĐANG hiệu lực, giữ ngoài lớp: một context bị thu hồi rồi dựng lại phải
     nạp lại đúng chúng, mà lúc ấy effect «đổi núm» không chạy lại (thongSoMau không đổi). */
  const thongSoMauRef = useRef<ThongSoXemThu | null>(null);
  /**
   * Bảng `.cube` THEO ID cho MỌI tầng — LUT của clip lẫn của từng lớp hiệu chỉnh. MỘT sổ chứ không hai: giữ
   * LUT clip và LUT lớp ở hai ô riêng thì khi clip và một lớp dùng CÙNG id, đổi LUT clip xoá luôn texture
   * của lớp và lớp chớp mất màu cho tới khi bảng mới nạp xong. Id không còn tầng nào dùng thì rơi khỏi sổ.
   */
  const cubeTheoIdRef = useRef<Map<string, CubeDaDoc | null>>(new Map());

  /* Renderer thuộc về canvas, không thuộc về URL. Đổi nguồn chỉ yêu cầu vẽ lại. */
  const batXemThu = thongSoMau !== null && !!videoUrl && loadState !== 'error';
  useEffect(() => {
    if (!batXemThu) return;
    const hop = hopMauRef.current;
    if (!hop) return;
    /* CONTEXT WEBGL DÙNG CHUNG, SỐNG QUA UNMOUNT. Cú nạp khung 4K ĐẦU TIÊN vào một context MỚI tốn ~1 s
       (`gl.texImage2D`; cùng context thì 0,2 ms/lần), nên dựng context mới mỗi lượt mount là ~1,3 s «quay lại
       chưa có hình». Canvas là `canvasMauChung` (một cái cho cả module, không thuộc React): mount thì cắm vào
       hộp `hopMauRef`, unmount thì rút ra — lớp, context và texture ở lại. Gate `check:cut:stage` tìm
       `[data-xemthu-mau]` trong DOM và bắn `webglcontextlost` lên đúng canvas này. */
    if (canvasMauChung.parentElement !== hop) hop.appendChild(canvasMauChung);

    /** Dựng (hoặc nhận lại) lớp dùng chung và nạp lại đúng thông số/`.cube` đang có. */
    const dungLop = (): void => {
      if (!lopMauChung?.lop.dangSong) {
        const moi = LopXemThuMau.mo(canvasMauChung);
        lopMauChung = moi ? { lop: moi } : null;
      }
      const lop = lopMauChung?.lop ?? null;
      /* Không có WebGL2 (jsdom của gate, webview quá cũ): im lặng về lại thẻ `<video>` trần.
         Canvas chưa vẽ gì thì nó trong suốt, nên người dùng thấy đúng hình như trước — mất màu
         xem thử, không mất gì ở file ra. */
      if (!lop) return;
      lopMauRef.current = lop;
      const ts = thongSoMauRef.current;
      if (ts) lop.datThongSo(ts, ts.lut ? (cubeTheoIdRef.current.get(ts.lut.id) ?? null) : null, cubeTheoIdRef.current);
      giayDaVeRef.current = -1;
    };

    /*
     * ═══ MẤT CONTEXT WEBGL — nghe và DỰNG LẠI ═══════════════════════════════════════════════════
     * WebKit chỉ cho một số ít context WebGL sống cùng lúc và tự thu hồi khi thiếu tài nguyên (đóng/mở
     * workspace nhiều lượt, máy chuyển GPU, ngủ/thức). Không gọi `preventDefault()` trong `webglcontextlost`
     * thì trình duyệt KHÔNG BAO GIỜ bắn `webglcontextrestored` — mất là mất hẳn. Và vì vòng vẽ dưới có cửa
     * «khung này vẽ rồi thì thôi» (`giayDaVeRef`), một context chết để lại khung cuối đứng nguyên trên màn
     * cho tới khi đầu phát dời. Đây là phòng: chưa đo được cú mất context nào trên máy thật.
     */
    const matContext = (e: Event) => {
      e.preventDefault();
      lopMauRef.current = null;
      // Context mất ⇒ texture/program của lớp chung cũng mất: bỏ nó, `restored` dựng cái mới.
      lopMauChung?.lop.huy(false);
      lopMauChung = null;
      giayDaVeRef.current = -1;
    };
    const laiCoContext = () => dungLop();
    canvasMauChung.addEventListener('webglcontextlost', matContext);
    canvasMauChung.addEventListener('webglcontextrestored', laiCoContext);

    dungLop();
    let khung = requestAnimationFrame(function buoc() {
      khung = requestAnimationFrame(buoc);
      const v = videoRef.current;
      const l = lopMauRef.current;
      if (!v || !l) return;
      if (usesFrameCallbackRef.current && !khungDaTrinhRef.current) return; // chưa có khung trình: đừng chặn luồng chính
      /* CỬA HIỆU NĂNG: khung nào đã vẽ rồi thì không vẽ lại. Lúc dừng, vòng lặp này tốn đúng một
         phép so số mỗi khung màn hình — bằng vòng vẽ overlay đã chạy sẵn cạnh nó. */
      if (v.currentTime === giayDaVeRef.current) return;
      try {
        if (l.ve(v)) giayDaVeRef.current = v.currentTime;
      } catch (e) {
        /* NÓI TO MỘT LẦN rồi lùi về thẻ `<video>` trần — không ném lại ở 60 khung/giây. Ca đã gặp: media
           cross-origin không CORS ⇒ `texImage2D` ném SecurityError mỗi khung, console ngập mà màn hình không nói
           gì. Giữ `lopMauRef = null` để vòng lặp thoát ở cửa `!l`; effect đổi núm vẫn ghi `thongSoMauRef` nên một
           cú dựng lại (mất/có context) vẫn đủ thông số. Đây là lối thoát, KHÔNG phải cách chữa: thuốc là
           `crossOrigin` trên thẻ. */
        console.error('xemThuMau: lớp xem thử màu tắt vì không đọc được khung video —', e);
        /* NÓI LÊN MÀN HÌNH một lần: im lặng là «không thấy màu» mà không ai biết vì sao. Loa host dịch
           (`translate`) rồi toast. */
        storeNotice('warn', 'Colour preview is off for this video - its frames could not be read. The exported file is not affected.');
        lopMauRef.current = null;
        lopMauChung = null;
        l.huy(false);
      }
    });
    return () => {
      cancelAnimationFrame(khung);
      canvasMauChung.removeEventListener('webglcontextlost', matContext);
      canvasMauChung.removeEventListener('webglcontextrestored', laiCoContext);
      lopMauRef.current = null; // lớp và context ở lại trong `lopMauChung` cho lượt mount sau
      if (canvasMauChung.parentElement === hop) hop.removeChild(canvasMauChung);
    };
  }, [batXemThu, videoRef]);
  // Lớp canvas dùng chung mang class theo chế độ vừa khung — đặt imperative vì React không sở hữu nó.
  useEffect(() => {
    if (!canvasMauChung) return;
    canvasMauChung.className = `pointer-events-none absolute inset-0 h-full w-full ${fitMode === 'cover' ? 'object-cover' : 'object-contain'}`;
  }, [fitMode]);

  useEffect(() => {
    giayDaVeRef.current = -1;
  }, [videoUrl]);

  /* Đổi núm / đổi LUT: đẩy thông số vào lớp đang sống, và nạp `.cube` nếu cần. KHÔNG dựng lại
     context — đó là cả lý do effect này tách khỏi effect trên. */
  useEffect(() => {
    thongSoMauRef.current = thongSoMau;
    if (!thongSoMau) {
      cubeTheoIdRef.current = new Map();
      return;
    }
    /* GIỮ bảng nào id còn dùng. Xoá rồi nạp lại ở mỗi lượt đổi núm là xoá rồi cấp lại một texture 3D, và
       giữa hai nhịp đó khung xem vẽ một khung KHÔNG LUT — nhân lên theo số lớp có LUT. */
    const idDung = new Set<string>([
      ...(thongSoMau.lut ? [thongSoMau.lut.id] : []),
      ...(thongSoMau.lop ?? []).flatMap((l) => (l.lut ? [l.lut.id] : [])),
    ]);
    cubeTheoIdRef.current = new Map([...cubeTheoIdRef.current].filter(([id]) => idDung.has(id)));
    const day = () => {
      const so = cubeTheoIdRef.current;
      lopMauRef.current?.datThongSo(thongSoMau, thongSoMau.lut ? (so.get(thongSoMau.lut.id) ?? null) : null, so);
      giayDaVeRef.current = -1;
    };
    day();
    let boQua = false;
    /* TỪNG ID MỘT, không `Promise.all`: một bảng đã có trong sổ `napCubeTheoId` (vài ms) không được
       phải đợi một bảng 885 KB chưa đọc — mỗi bảng về là vẽ lại ngay. */
    for (const id of idDung) {
      if (cubeTheoIdRef.current.has(id)) continue;
      void napCubeTheoId(id).then((cube) => {
        if (boQua) return;
        /* Nhớ `.cube` kể cả khi lớp đang chết: một cú dựng lại sau khi mất context phải có đủ
           thông số + LUT để vẽ ra ĐÚNG khung cũ, không phải khung chưa áp LUT. */
        cubeTheoIdRef.current.set(id, cube);
        if (!lopMauRef.current?.dangSong) return;
        day();
        baoKhungXemVeLai(); // SCOPE-FC: khung xem đổi mà khoá không đổi — bảng scope đang dừng chụp lại
      });
    }
    return () => {
      boQua = true;
    };
  }, [thongSoMau, batXemThu]);

  /* SCOPE-FC: khung ĐANG DỪNG cho bảng scope của khung xem (`ScopeKhungXem.tsx`). Có lớp màu ⇒ vẽ khung
     qua CHÍNH `LopXemThuMau.ve` của vòng trên (cùng thông số, cùng khung ⇒ đúng pixel khung xem đang hiện) rồi
     ghi `giayDaVeRef` y như vòng ấy, để vòng khỏi vẽ lại cùng khung; canvas WebGL không giữ bộ đệm nên người gọi
     chép NGAY. Không lớp màu ⇒ thẻ `<video>` trần — đúng thứ trên màn. Đang phát ⇒ 'cho' (bảng không đọc gì lúc
     phát, kể cả khung trình ra giữa cú bấm PLAY và lượt commit hạ khoá). Cửa «chưa trình khung» của vòng màu giữ
     nguyên: chỉ lượt gọi từ rVFC — bằng chứng khung đã trình — được qua. */
  const layKhungScope = useCallback((tuKhungTrinh: boolean): KhungScope => {
    const v = videoRef.current;
    if (!v || useStore.getState().isPlaying || v.readyState < 2 || v.seeking) return 'cho';
    if (!tuKhungTrinh && usesFrameCallbackRef.current && !khungDaTrinhRef.current) return 'cho';
    const l = lopMauRef.current;
    if (!l) return { nguon: v, rong: v.videoWidth, cao: v.videoHeight };
    try {
      if (!l.ve(v)) return 'cho';
    } catch {
      return null; // vòng vẽ tự báo và lùi về thẻ trần ở nhịp kế — bảng chỉ nói «không đọc được»
    }
    giayDaVeRef.current = v.currentTime;
    return { nguon: canvasMauChung, rong: canvasMauChung.width, cao: canvasMauChung.height };
  }, []);
  /* Khoá khung đang dừng: đổi ⇒ chụp lại. Đang phát / đang kéo núm màu / chưa có hình ⇒ `null`: bảng giữ khung. */
  const lyDoGiuScope: LyDoGiuScope = !videoUrl || loadState === 'error' ? 'trong' : isPlaying ? 'phat' : numKeo ? 'keo' : null;
  const khoaScope = lyDoGiuScope ? null : `${videoUrl}|${slots.active}|${currentTime}|${khoaXemThu}`;

  const clipMuteRef = useRef(false);
  /**
   * ÂM LƯỢNG TIẾNG GỐC của clip dưới thước, 0…2 — cùng ô mà slider «Âm lượng» của `BangThuocTinhClip` ghi
   * và cùng số mà `resolveClipAddIns` gửi cho `volume=` của ffmpeg. `applyMute` phải đọc ô này, không chỉ
   * `seg.isMuted`: đường GHI đúng mà đường ÁP của preview không hỏi thì kéo thanh chỉ đổi số trên UI.
   *
   * Trên 100 %: `HTMLMediaElement.volume` kẹp ở 1,0, nên mức mong muốn CHIA HAI TẦNG (`core/khuechDai.ts`):
   * `element.volume` giữ phần ≤ 1 (đúng luật câm/mở tiếng), phần DƯ đi qua một `GainNode`
   * (`services/khuechDaiService.ts`). Mức ≤ 100 % ⇒ `boost = 1` ⇒ KHÔNG một `AudioContext` nào được dựng.
   * Chỉ kẹp thì clip 100 % và 150 % nghe giống hệt trong khung xem trong khi file xuất lệch +3,50 dB.
   *
   * Bed nhạc và tiếng đã tách KHÔNG đi đường ấy: thẻ `<audio>` của chúng không mang `crossOrigin`, và một
   * media khác origin không xin CORS đi vào Web Audio thì trả về IM LẶNG — đổi một cái kẹp thành một cái
   * câm. Chi tiết ở đầu `khuechDaiService.ts`.
   */
  const clipVolRef = useRef(1);
  const pcmOwnsAudioRef = useRef(false);
  /**
   * PCM CHỜ ĐỒNG HỒ HÌNH CHẠY (P01, đo 24/09 — bàn chớp/bíp Chrome, `24-hoan-tat-audit/ht-avsync`).
   *
   * Giây NGUỒN nơi đồng hồ thẻ active vừa được ĐẶT/KHỞI — `play()`, lật khe, seek — mà chưa thấy nó CHẠY qua; `null` =
   * đồng hồ đang chạy. Trước bản này PCM mở giọng ngay lúc ấy, tại giây của một đồng hồ CÒN ĐỨNG (thẻ còn khởi phát ~50 ms
   * trong Chrome, 65–233 ms trong WKWebView; lật khe còn đứng khung điểm vào), và dung sai 0,10 s của `PcmWindowPlayer`
   * giữ nguyên độ lệch ấy suốt clip: tiếng gốc TRƯỚC hình 47–69 ms mỗi clip (3 nguồn), −5…+62 ms (6 nguồn). Cùng luật
   * thẻ media vẫn có sẵn (tiếng của thẻ ra cùng đồng hồ của chính nó; thẻ vừa lật câm tới khung tiến đầu): PCM chỉ mở
   * giọng MỚI khi đồng hồ hình đã chạy, tại đúng giây của nó. Trong lúc chờ thẻ vẫn câm nếu PCM sắp nhận tiếng.
   */
  const pcmChoRef = useRef<number | null>(null);
  /** `performance.now()` lúc hết chờ gần nhất — mở `PCM_BAN_GIAO_MS`. */
  const pcmHetChoRef = useRef(0);
  useEffect(() => retainSourceAudio(), []);
  useEffect(() => {
    if (!isPlaying) {
      syncSourceAudio(null, false, 0);
      pcmOwnsAudioRef.current = false;
      pcmChoRef.current = null;
    }
  }, [isPlaying]);

  const pcmRequest = useCallback((seg: VideoSegment | undefined, timeline: number): PcmAudioRequest | null => {
    if (!sourceAudioEnabled() || !seg || !clipConTiengGoc(seg)) return null;
    // Nguồn ảo (bản dựng sẵn clip ramp): tiếng đã retime NẰM TRONG file ⇒ đường thẻ media, như clip ramp.
    if (seg.sourceId?.startsWith(TIEN_TO_BAN_DUNG)) return null;
    const entry = sourceOf(useStore.getState().sources, seg);
    if (!entry || entry.ref.path.startsWith('web:')) return null;
    /* HM-FC-08: clip có đường tốc độ đi đường THẺ MEDIA như mọi clip đổi tốc độ (PCM chỉ phục vụ 1×) — cửa này
       đứng trước phép tính: trung bình của đường có thể đúng 1× và PCM sẽ phát đều trong khi hình chạy theo đường. */
    if (seg.tocDo?.duong) return null;
    const rate = rateCuaClip(seg);
    return {
      key: `${entry.id}:${entry.ref.sizeBytes}:${entry.url ?? ''}`,
      inputPath: entry.ref.path,
      // HM-FC-07: footage (và tiếng) bắt đầu SAU phần giữ đầu — `- 0` khi không giữ, trùng số cũ từng bit.
      sourceTime: seg.startTime + Math.max(0, timeline - seg.timelineStart - giayGiuDau(seg)) * rate,
      sourceEnd: entry.probe?.durationSec || seg.endTime,
      rate, preservePitch: seg.tocDo?.giuCaoDo !== false, seekGeneration: useStore.getState().nhayGen,
    };
  }, []);
  /* ĐẦU RA LÚC BẤM PHÁT — MỘT cửa cho ngữ cảnh PCM (P01/E1) và nút giữ đường tiếng (N72): `datDauRaPhat` ở
     `sourceAudioPcm.ts`. Khai TRƯỚC effect gọi `play()` của thẻ hình: effect cùng component chạy theo thứ tự khai, nên cú
     dựng/`resume()` ngữ cảnh và nút giữ rơi vào lúc khung còn đứng, không phải ở mối nối đầu tiên.
     `pcm`: timeline CÓ clip PCM phục vụ được VÀ nguồn có luồng tiếng. `nghe`: xem trước không câm, âm lượng > 0 và
     timeline có thứ phát ra tiếng (clip còn tiếng gốc ở nguồn có luồng tiếng, nhạc/tiếng tách, lớp phủ) — không giữ thiết
     bị âm thanh khi chẳng có gì phát (soát 25/09). Dừng/câm ⇒ nút giữ tắt. */
  useEffect(() => {
    if (!isPlaying || isMuted || !(volume > 0)) { datDauRaPhat(isPlaying); return; }
    const st = useStore.getState();
    let pcm = false;
    let nghe = st.musicTracks.some((m) => Boolean(m.audioUrl)) || st.overlays.length > 0;
    for (const s of st.segments) {
      if (s.isGroup || !(amLuongCuaClip(s) > 0) || !clipConTiengGoc(s)) continue;
      const probe = sourceOf(st.sources, s)?.probe ?? st.probe;   // nguồn đơn kiểu cũ: probe nằm ở store
      if (probe && !probe.audio) continue;
      nghe = true;                                                // clip nguồn chưa cắt (`isSource`) cũng phát tiếng
      if (s.isSource) continue;
      const req = pcmRequest(s, s.timelineStart);
      if (req !== null && sourceAudioRequestSupported(req)) { pcm = true; break; }
    }
    datDauRaPhat(true, { pcm, nghe });
  }, [isPlaying, pcmRequest, isMuted, volume]);
  // Decode only a bounded current/next audio window. Video frames still use exact-in-point slots.
  useEffect(() => {
    if (!isPlaying) return;
    const st = useStore.getState();
    const seg = exportableSegmentAt(st.segments, currentTime);
    if (!sourceAudioEnabled()) return;
    const req = pcmRequest(seg ?? undefined, currentTime);
    if (req) void prepareSourceAudio(req).catch(() => {});
    const next = st.segments.filter((s) => !s.isSource && !s.isGroup &&
      s.timelineStart > currentTime && s.timelineStart - currentTime < 3)
      .sort((a, b) => a.timelineStart - b.timelineStart)[0];
    const future = next && pcmRequest(next, next.timelineStart);
    if (future) void prepareSourceAudio(future).catch(() => {});
  }, [currentTime, isPlaying, segments, pcmRequest]);

  const muteInputsRef = useRef({ volume, isMuted });
  muteInputsRef.current = { volume, isMuted };

  /**
   * NHỚ LẠI CLIP VỪA TRA — `applyMute` chạy MỖI KHUNG VIDEO.
   *
   * Nó phải chạy mỗi khung: công tắc câm đổi đúng tại mép clip, và một nhịp 15 Hz thì tiếng lọt ra vài
   * chục mili giây ở mỗi mối nối. Nhưng ba lượt `.find()` trên `segments` mỗi khung là 30 lần/giây × độ
   * dài timeline (dự án 500 clip: 45 000 lượt duyệt mảng mỗi giây) cho một câu trả lời hầu như không đổi.
   *
   * Nên: nhớ clip vừa tra CÙNG khoảng thời gian của nó. Khung sau còn nằm trong khoảng ấy và `segments`
   * vẫn là CÙNG THAM CHIẾU thì trả lời ngay. Đổi tham chiếu (thêm/xoá/kéo clip) là bộ nhớ tự hết hiệu lực
   * — store thay mảng mỗi lần sửa. Cùng clip ⇒ cùng `isMuted`/`amLuongCuaClip`.
   */
  const clipDaTraRef = useRef<{ segments: unknown; tu: number; den: number; seg: VideoSegment } | null>(null);

  /** Ghi công tắc câm cho vị trí THƯỚC đã biết; `null` = chưa biết ⇒ giữ nguyên câu trả lời cũ. */
  const applyMute = useCallback((timelinePos: number | null) => {
    const st = useStore.getState();
    const pos = timelinePos ?? st.currentTime;
    const nho = clipDaTraRef.current;
    const conDung = nho !== null && nho.segments === st.segments && pos >= nho.tu && pos < nho.den;
    const seg = conDung ? nho.seg : exportableSegmentAt(st.segments, pos) ?? st.segments.find(
      (s) =>
        !s.isSource &&
        !s.isGroup &&
        Math.abs(pos - s.timelineStart) < 0.05,
    ) ?? st.segments.find(
      (s) =>
        !s.isSource &&
        !s.isGroup &&
        pos >= s.timelineStart &&
        pos < s.timelineStart + segmentDuration(s),
    );
    if (seg) {
      /* `clipConTiengGoc`, not `!seg.isMuted` (`docs/BAY-FAST-CUT.md` §C-48): a detached clip has NO audio
         left to play, whatever the mute flag says. This is one of the three doors where the question used to be
         asked by half — see the function's comment in `types.ts`. */
      clipMuteRef.current = !clipConTiengGoc(seg);
      clipVolRef.current = amLuongCuaClip(seg);
      /* Ghi nhớ CÙNG khoảng thời gian của clip — xem docstring `clipDaTraRef`. Chỉ ghi ở nhánh
         vừa tra thật; nhánh trúng bộ nhớ thì bản ghi đã đúng sẵn. */
      if (!conDung) {
        clipDaTraRef.current = {
          segments: st.segments,
          tu: seg.timelineStart,
          den: seg.timelineStart + segmentDuration(seg),
          seg,
        };
      }
    }
    const { volume: vol, isMuted: uiMuted } = muteInputsRef.current;
    // Kéo thanh về 0 là CÂM thật, không phải «volume 0 mà element vẫn mở»: cùng cách nút loa của
    // thanh transport đã xử lý `volume === 0`, nên hai đường tắt tiếng cho cùng một kết quả.
    const wanted = uiMuted || vol === 0 || clipMuteRef.current || clipVolRef.current === 0;
    /* HAI TẦNG, NHÂN LẠI ĐÚNG BẰNG MỘT SỐ. `volThe` = `clamp(vol × amLuong, 0, 1)` — đường ≤ 100 % chỉ dùng
       tầng này — và `boost` là phần dư, bằng 1 ở mọi mức ≤ 100 %. Gate `check:cut:amluong §4` giữ bất biến
       `volThe × boost === mong`. */
    /* HM-FC-07: clip giữ khung — phong bì đo trên phần FOOTAGE (fade tác động lên TIẾNG, như `sourceAudioSteps`),
       và ra 0 trong phần giữ (`local` ngoài [0, dài)) — phần giữ im tiếng như file ra. Không giữ: đúng dòng cũ. */
    const envelope = seg
      ? coGiuKhung(seg)
        ? sourceFadeGain(pos - seg.timelineStart - giayGiuDau(seg), doDaiFootageTrenThuoc(seg), seg.tiengVao ?? 0, seg.tiengRa ?? 0)
        : sourceFadeGain(pos - seg.timelineStart, segmentDuration(seg), seg.tiengVao ?? 0, seg.tiengRa ?? 0)
      : 1;
    const audibleGain = wanted ? 0 : vol * clipVolRef.current * envelope;
    const { volThe, boost } = chiaGain(audibleGain);
    // PCM chờ đồng hồ hình CHẠY qua chỗ vừa đặt — xem `pcmChoRef`.
    const hinh = videoRef.current;
    if (pcmChoRef.current !== null && hinh && !hinh.paused && !hinh.seeking && hinh.currentTime > pcmChoRef.current + 1e-3) {
      pcmChoRef.current = null;
      pcmHetChoRef.current = performance.now();
    }
    const choHinh = pcmChoRef.current !== null;
    const reqPcm = pcmRequest(seg, pos);
    // Chờ hình thì KHÔNG mở giọng nhưng vẫn HÂM cửa sổ: hết chờ là PCM nhận được ngay (gộp lượt gọi trùng).
    const coPcm = reqPcm !== null && st.isPlaying && !wanted && sourceAudioRequestSupported(reqPcm);
    if (choHinh && coPcm && !sourceAudioReady(reqPcm)) void prepareSourceAudio(reqPcm);
    const ownsPcm = syncSourceAudio(reqPcm, st.isPlaying && !wanted && !choHinh, audibleGain);
    // Thẻ giữ câm CHỈ khi PCM sắp nhận thật (cửa sổ đã hâm / đang giải mã) — giải mã hỏng thì thẻ nói ngay như cũ.
    const giuChoPcm = coPcm && !ownsPcm && sourceAudioSapNhan(reqPcm)
      && (choHinh || performance.now() - pcmHetChoRef.current < PCM_BAN_GIAO_MS);
    pcmOwnsAudioRef.current = ownsPcm;
    for (const [slot, el] of slotElsRef.current.entries()) {
      if (el) {
        // Khe dự phòng không bao giờ được phát tiếng. Khi đổi nguồn, element cũ có thể còn chạy
        // thêm một nhịp trước effect pause; câm ngay tại đây chặn tiếng cũ lọt sang clip mới.
        /* `choMoTiengRef`: thẻ vừa LẬT lên còn câm tới khung tiến đầu (`moTieng = 'khungDau'`) — hình chạy trước,
           tiếng theo ngay sau; KHÔNG đổi luật câm/mở nào của clip, chỉ lùi thời điểm mở của đúng một thẻ. */
        const slotMuted = slot !== activeSlotRef.current || wanted || ownsPcm || giuChoPcm || choMoTiengRef.current === slot;
        if (el.muted !== slotMuted) el.muted = slotMuted;
        const slotVolume = slotMuted ? 0 : volThe;
        if (el.volume !== slotVolume) el.volume = slotVolume;
        /* Khe câm xin `boost = 1`: một khe không được nghe thì cũng không được mang sẵn một hệ
           số khuếch đại chờ tới lượt hoán đổi khe. */
        datKhuechDai(el, slotMuted ? 1 : boost);
      }
    }
  }, [pcmRequest]);

  /* Retain the irreversible audio graph through StrictMode effect replay on the same DOM.
     The final real unmount closes it after one microtask, when no player owner remains. */
  useEffect(() => retainAmplifier(), []);

  /** Hỏi ĐỒNG HỒ CỦA CHÍNH ELEMENT — đường dùng khi đang phát. */
  const applyMuteFromElement = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const st = useStore.getState();
    /* Cùng CỬA SỔ NÓI DỐI của `dongHoNguon`: element nguồn cũ đọc qua bản đồ clip của nguồn mới
       là một cú câm/mở tiếng theo clip KHÔNG có thật. Không có đồng hồ đáng tin ⇒ hỏi playhead. */
    const dongHo = dongHoNguon(video, st.videoUrl);
    if (dongHo === null) {
      applyMute(st.currentTime);
      return;
    }
    const mainId = st.sources[0]?.id ?? null;
    const mapped = publishTimelineTarget(
      phatCua(st).segments,
      dongHo,
      previewKeyOf(st.previewSourceId, mainId),
      mainId,
      // Cùng gợi ý: câm/mở tiếng phải theo clip ĐANG xem, không theo clip đầu tiên trong mảng
      // cũng phủ giây nguồn ấy (bố cục trùng vùng file ⇒ cờ câm của clip KHÁC).
      st.currentTime,
    );
    applyMute(mapped ?? st.currentTime);
  }, [applyMute]);

  /* ═══ MÁY GIỮ KHUNG (HM-FC-07) — vào / chạy / ra ════════════════════════════════════════════════════
   *
   * VÀO: (1) effect play — đang phát mà thước nằm trong phần giữ (vừa nhảy tới đầu clip có giữ đầu, bấm PLAY
   * giữa phần giữ); (2) `vaoGiuCuoiRef` — thẻ vừa chạy tới đuôi footage của clip có giữ cuối (`publishFromElement`,
   * `handleEnded`). RA: hết phần giữ (đầu ⇒ `play()` footage qua effect play; cuối ⇒ nhảy clip kế / đuôi / dừng),
   * PAUSE, kéo REC ra ngoài phần giữ. Không có clip nào giữ khung ⇒ không cửa nào mở: đường phát y như trước.
   */
  const vaoGiu = useCallback(
    (seg: VideoSegment, sourceKey: string, vung: VungGiu, t: number) => {
      const st = useStore.getState();
      const video = videoRef.current;
      if (video && !video.paused) video.pause();
      nhayChoDapRef.current = null;
      latHenRef.current = null;
      giuRef.current = { phan: vung.phan, segId: seg.id, den: vung.den, tu: t, mocMs: performance.now(), daDang: t };
      playheadEchoRef.current = t;
      setCurrentTime(t, LIEN_TUC);
      giuRef.current.daDang = useStore.getState().currentTime;
      /* Khung ĐỨNG = khung biên của clip (khung `tpad` nhân bản). Thẻ của đúng nguồn có thể đã trôi vài khung qua đuôi
         footage (hay vào footage, nếu vừa được `play()`) ⇒ đưa về. Thẻ của nguồn khác: effect đổi preview + effect
         seek lo (`previewSeekTarget` trong phần giữ trả đúng khung biên). */
      const mainId = st.sources[0]?.id ?? null;
      if (
        video &&
        dongHoNguon(video, st.videoUrl) !== null &&
        sourceKey === previewKeyOf(st.previewSourceId, mainId) &&
        Math.abs(video.currentTime - vung.nguon) > 1e-4 // 13,000 vs 12,999 là HAI khung khác nhau — ngưỡng dưới 1 ms
      ) {
        seekDaXinRef.current = vung.nguon;
        video.currentTime = vung.nguon;
      }
      applyMute(t); // phong bì tiếng ra 0 trong phần giữ — phần giữ im tiếng, như file ra
      setDangGiu(true);
    },
    [setCurrentTime, applyMute],
  );

  /** Thước `t` đang trong phần giữ của clip dưới nó ⇒ vào máy giữ và trả `true`. */
  const vaoGiuTaiThuoc = useCallback(
    (t: number): boolean => {
      const st = useStore.getState();
      const mainId = st.sources[0]?.id ?? null;
      const hit = locateTimeline(segmentsRef.current, t, mainId);
      const vung = hit ? vungGiuTai(hit.segment, t) : null;
      if (!hit || !vung) return false;
      vaoGiu(hit.segment, hit.sourceKey, vung, t);
      return true;
    },
    [vaoGiu],
  );

  vaoGiuCuoiRef.current = (dongHo: number): boolean => {
    if (nhayChoDapRef.current !== null) return false; // đang chờ cú nhảy đáp: đồng hồ thẻ chưa nói về clip dưới thước
    const st = useStore.getState();
    const mainId = st.sources[0]?.id ?? null;
    const dang = locateTimeline(segmentsRef.current, st.currentTime, mainId);
    if (!dang || dang.sourceKey !== previewKeyOf(st.previewSourceId, mainId)) return false;
    const seg = dang.segment;
    if (giayGiuCuoi(seg) <= 0) return false;
    // Thẻ VỪA qua đuôi footage của chính clip này (không phải một vị trí xa lạ của cùng file).
    if (dongHo < seg.endTime - 1e-3 || dongHo > seg.endTime + 0.5) return false;
    const hetFootage = seg.timelineStart + giayGiuDau(seg) + doDaiFootageTrenThuoc(seg);
    if (st.currentTime < hetFootage - 0.5) return false;
    const t = Math.max(st.currentTime, hetFootage);
    const vung = vungGiuTai(seg, t);
    if (!vung || vung.phan !== 'cuoi') return false;
    vaoGiu(seg, dang.sourceKey, vung, t);
    return true;
  };

  /** Hết phần giữ: đầu ⇒ thước sang điểm vào footage (effect play gọi `play()`); cuối ⇒ việc của «thẻ ra khỏi clip». */
  const hetGiu = useCallback(
    (giu: GiuPhat) => {
      giuRef.current = null;
      setDangGiu(false);
      if (giu.phan === 'dau') {
        playheadEchoRef.current = giu.den; // thẻ đã đứng đúng điểm vào — effect seek không được động vào
        setCurrentTime(giu.den, LIEN_TUC);
        return;
      }
      const st = useStore.getState();
      const mainId = st.sources[0]?.id ?? null;
      const key = previewKeyOf(st.previewSourceId, mainId);
      const seg = segmentsRef.current.find((x) => x.id === giu.segId);
      /* Hỏi ĐÚNG hai hàm mà `handleEnded` hỏi, tại một điểm còn TRONG clip (đuôi phần giữ − 0,1 ms), với thẻ coi như
         đã hết clip — `elementHetFile` tắt cửa «thẻ chỉ đang trễ». */
      const t = giu.den - 1e-4;
      const nguon = seg ? seg.endTime : t;
      if (st.renderPreviewOrder) {
        const adv = renderPreviewAdvance(segmentsRef.current, st.renderPreviewOrder, t, nguon, key, mainId, true);
        if (adv.kind === 'jump') setCurrentTime(adv.timelineStart, LIEN_TUC);
        else st.exitRenderPreview();
        return;
      }
      const adv = autoAdvanceDecision(segmentsRef.current, t, nguon, key, mainId, true);
      if (adv.kind === 'jump') {
        /* Mối nối NGUỒN có khe rỗi đỗ sẵn đúng ở đuôi phần giữ ⇒ LẬT như mọi mối nối (liền, không seek). Thước đặt ở
           mốc trước để `kheRoiSanSang` thấy nó trong cửa sổ lật. Không lật được ⇒ đường lui thường: đặt thước (không
           echo) cho effect đổi preview / effect seek lo. */
        const sb = standbyInfoRef.current;
        if (sb && Math.abs(sb.boundary - giu.den) < 1e-3) {
          setCurrentTime(t, LIEN_TUC);
          if (latKheRoiRef.current(sb)) return;
        }
        setCurrentTime(adv.timelineStart, LIEN_TUC);
        return;
      }
      if (adv.kind === 'done') {
        if (vaoDuoiNeuCon(adv.timelineEnd)) return;
        playheadEchoRef.current = adv.timelineEnd;
        setCurrentTime(adv.timelineEnd, LIEN_TUC);
        setIsPlaying(false);
        return;
      }
      playheadEchoRef.current = giu.den;
      setCurrentTime(giu.den, LIEN_TUC);
    },
    [setCurrentTime, setIsPlaying, vaoDuoiNeuCon],
  );

  /* Hai cửa RA (PAUSE · REC kéo ra NGOÀI phần giữ) nằm NGAY TRONG effect play — nó vốn chạy lại ở mỗi đổi
     `currentTime`/`isPlaying`, nên không thêm effect nào vào lượt commit của đường phát thường. */
  useEffect(() => {
    if (!dangGiu) return;
    let frame = 0;
    let lastPublish = 0;
    const step = () => {
      const giu = giuRef.current;
      if (giu === null) return;
      const now = performance.now();
      const st = useStore.getState();
      // Có người kéo REC TRONG phần giữ ⇒ neo lại đồng hồ ở đó (ra ngoài thì effect trên đã nhả máy).
      if (Math.abs(st.currentTime - giu.daDang) > 1e-3) {
        giu.tu = st.currentTime;
        giu.mocMs = now;
        giu.daDang = st.currentTime;
      }
      // Đích đọc lại MỖI khung: đổi số giây giữ ngay giữa lúc phát thì phần giữ dài/ngắn theo.
      const seg = segmentsRef.current.find((x) => x.id === giu.segId);
      const vung = seg ? vungGiuTai(seg, giu.tu) : null;
      if (vung && vung.phan === giu.phan) giu.den = vung.den;
      const t = Math.min(giu.den, giu.tu + Math.max(0, now - giu.mocMs) / 1000);
      if (!vung || t >= giu.den - 1e-6) {
        hetGiu(giu);
        return;
      }
      // Cùng nhịp 15 Hz với rVFC và máy đuôi.
      if (now - lastPublish >= PUBLISH_INTERVAL_MS) {
        lastPublish = now;
        playheadEchoRef.current = t;
        setCurrentTime(t, LIEN_TUC);
        giu.daDang = useStore.getState().currentTime;
        applyMute(t);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [dangGiu, setCurrentTime, applyMute, hetGiu]);

  /* ═══ MÁY ĐUÔI — vòng rAF và hai cửa ra ═══════════════════════════════════════════════════════
   *
   * Hai effect RA đứng TRƯỚC effect play trong mã nguồn vì React chạy effect theo thứ tự khai báo: REC kéo
   * lùi vào hình ⇒ effect này xoá `duoiRef` ⇒ effect play (cùng lượt commit, chạy sau) thấy ref trống và
   * gọi `play()` như một cú seek-khi-đang-phát thường. Đảo thứ tự là hình đứng im tới lần đổi state kế.
   */
  useEffect(() => {
    if (!isPlaying && duoiRef.current !== null) {
      duoiRef.current = null;
      setDangPhatDuoi(false);
    }
  }, [isPlaying]);
  useEffect(() => {
    const duoi = duoiRef.current;
    if (duoi !== null && currentTime < duoi.hetHinh - 1e-3) {
      duoiRef.current = null;
      setDangPhatDuoi(false);
    }
  }, [currentTime]);
  useEffect(() => {
    if (!dangPhatDuoi) return;
    let frame = 0;
    let lastPublish = 0;
    const step = () => {
      const duoi = duoiRef.current;
      if (duoi === null) return;
      // `performance.now()` chứ không phải tham số của rAF: cùng đồng hồ với `mocMs` ở
      // `vaoDuoiNeuCon` và với vòng bed. Trình duyệt thì hai số ấy là một; jsdom (gate) thì không.
      const now = performance.now();
      const st = useStore.getState();
      // Có người kéo REC trong đuôi (store lệch khỏi số máy đuôi vừa đăng) ⇒ neo lại đồng hồ ở đó.
      if (Math.abs(st.currentTime - duoi.daDang) > 1e-3) {
        duoi.tu = st.currentTime;
        duoi.mocMs = now;
        duoi.daDang = st.currentTime;
      }
      // Đích đọc lại MỖI khung: kéo dải nhạc ngắn đi hay xoá nó giữa đuôi thì đuôi ngắn theo.
      const toi = quyetDinhHetHinh(duoi.hetHinh, st.overlays, st.musicTracks);
      const dich = toi.kind === 'duoi' ? toi.toi : duoi.hetHinh;
      const t = giayDuoi(duoi.tu, duoi.mocMs, now, dich);
      if (t >= dich - 1e-6) {
        // Hết đuôi: dừng THẬT — cùng ba dòng mà nhánh `done` của publishFromElement vẫn làm.
        duoiRef.current = null;
        playheadEchoRef.current = dich;
        setCurrentTime(dich, LIEN_TUC);
        setDangPhatDuoi(false);
        setIsPlaying(false);
        return;
      }
      // Cùng nhịp 15 Hz với rVFC — 34 thẻ clip và thước không được thấy đuôi «nặng» hơn hình.
      if (now - lastPublish >= PUBLISH_INTERVAL_MS) {
        lastPublish = now;
        playheadEchoRef.current = t;
        setCurrentTime(t, LIEN_TUC);
        duoi.daDang = useStore.getState().currentTime;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [dangPhatDuoi, setCurrentTime, setIsPlaying]);

  useEffect(() => {
    const video = videoRef.current;
    const dangPhatTruoc = dangPhatTruocRef.current;
    dangPhatTruocRef.current = isPlaying;
    if (!video) return;

    if (isPlaying) {
      // Nothing to play from a source the browser rejected; without this the PLAY button would sit
      // latched on forever.
      if (loadState === 'error') {
        setIsPlaying(false);
        return;
      }
      /* ĐUÔI: đang chạy đuôi thì hình ĐỨNG — mỗi nhịp playhead của máy đuôi đều chạy lại effect này (dep
         `currentTime`), và `play()` trên một element đã `ended` là quay về giây 0 theo spec HTML («bấm play là
         phát lại từ đầu»). */
      if (duoiRef.current !== null) {
        if (!video.paused) video.pause();
        return;
      }
      /* GIỮ KHUNG (HM-FC-07): đang giữ ⇒ hình ĐỨNG (không `play()`); thước vừa vào phần giữ (nhảy tới đầu clip có
         giữ đầu, bấm PLAY giữa phần giữ) ⇒ máy giữ nhận. Không clip nào giữ khung ⇒ `vungGiuTai` trả null ngay. */
      const giu = giuRef.current;
      if (giu !== null) {
        const segG = segmentsRef.current.find((x) => x.id === giu.segId);
        const conTrong = Math.abs(currentTime - giu.daDang) <= 1e-3 || (segG ? vungGiuTai(segG, currentTime)?.phan === giu.phan : false);
        if (conTrong) {
          if (!video.paused) video.pause();
          return;
        }
        // REC kéo ra NGOÀI phần giữ ⇒ nhả máy; lượt này đi tiếp đường thường (hay vào phần giữ khác ngay dưới).
        giuRef.current = null;
        setDangGiu(false);
      }
      if (coClipGiuRef.current && vaoGiuTaiThuoc(currentTime)) return;
      /* Bấm PLAY khi REC đã đứng SAU đuôi hình (vd. pause giữa đuôi rồi bấm lại, hay kéo REC ra
         phút 5:30 rồi bấm): hình không có gì để phát, vào thẳng đuôi từ chỗ REC đứng. Chỉ hỏi khi
         element đang DỪNG — lúc đang phát thường, effect này chạy 15 lần/giây và câu hỏi là thừa. */
      /* CỬA SỔ NÓI DỐI (xem `dongHoNguon`): effect này chạy 15 lần/giây theo `currentTime`, nên ở MỌI mối nối nó
         rơi đúng vào một lượt mà store đã đổi sang nguồn kế còn thẻ `<video>` thì chưa — đồng hồ của nguồn khác
         nói «clip này chiếu xong rồi». Element chưa phải của nguồn đang preview ⇒ ĐỨNG YÊN cả lượt: không hỏi,
         và KHÔNG `play()` (`play()` trên element đã `ended` tua về giây 0, tức phát lại nguồn CŨ ngay trước khi
         khe hoạt động đổi). Lượt commit kế (dep `slots.active`/`loadState`) chạy lại với đúng element. */
      const stNguon = useStore.getState();
      const dongHo = dongHoNguon(video, stNguon.videoUrl);
      if (dongHo === null && stNguon.videoUrl) return;
      /* THẺ HẾT PHIM GIỮA LÚC ĐANG PHÁT ⇒ CẤM `play()` (`check:cut:phat:app`). Effect này chạy lại theo
         `currentTime`; khi luồng chính TRỄ (một lượt commit chậm sát mối nối) thì lượt chạy ấy rơi SAU lúc thẻ đã
         đi hết file — và `play()` trên thẻ `ended` là tua về giây 0: thước về 0 và phát LẠI cả clip, rồi
         `handleEnded` tới sau đọc đồng hồ 0 ⇒ `wait` ⇒ vòng lặp. File dài ĐÚNG bằng clip (quay rồi thả thẳng vào)
         là ca thường. Nên: đã phát từ lượt trước mà thẻ `ended` ⇒ giao cho ĐÚNG hàm của sự kiện `ended` (nhảy
         clip kế / vào đuôi / dừng) — gọi hai lần vô hại: lần sau gặp `wait` (chế độ thường: `return`; XEM NHƯ
         FILE RA: `return` khi thẻ không còn `ended` — xem nhánh ấy trong `handleEnded`) hoặc `dongHo === null`.
         Vừa BẤM PLAY trên một thẻ đã hết (lượt trước chưa phát) thì đi đường bên dưới. */
      if (video.ended && dangPhatTruoc) {
        /* HOÃN sang microtask, KHÔNG gọi ngay trong effect: hàm `ended` có thể LẬT (`latKheRoi` → `flushSync`), mà
           `flushSync` gọi từ trong passive effect KHÔNG flush được — cú hoán đổi bị xếp hàng, `latKheRoi` tưởng
           React từ chối nên xoá hẹn phát + chờ mở tiếng, và commit xếp hàng `play()` thẻ vào CÓ TIẾNG ngay trong
           commit lật. Microtask chạy khi React đã xong lượt effect, trước lượt vẽ kế; thẻ đã rời vai giữa chừng ⇒
           bỏ (sự kiện `ended` thật, nếu tới, vẫn đi cùng hàm). */
        queueMicrotask(() => {
          if (videoRef.current === video) xuLyHetPhimRef.current();
        });
        return;
      }
      if (video.paused && !stNguon.renderPreviewOrder) {
        const st = useStore.getState();
        const mainId = st.sources[0]?.id ?? null;
        /* `video.ended` cùng lý do với `handleEnded`: clip CUỐI khai `endTime` xa hơn đuôi phim thì chỉ so thời
           gian sẽ trả `wait` thay vì `done`, cửa vào MÁY ĐUÔI không bao giờ được hỏi và hết hình mà còn nhạc thì
           nhạc chết theo. Giữa file `ended` luôn false nên đường phát thường không bị ảnh hưởng. */
        const adv = autoAdvanceDecision(
          phatCua(st).segments,
          currentTime,
          dongHo,
          previewKeyOf(st.previewSourceId, mainId),
          mainId,
          video.ended,
        );
        if (adv.kind === 'done' && vaoDuoiNeuCon(adv.timelineEnd)) return;
      }
      // Thẻ đang DỪNG sắp được `play()` ⇒ PCM đợi đồng hồ nó chạy (xem `pcmChoRef`). Đang phát thì effect này chạy
      // 15 lần/giây — không đặt lại, kẻo PCM bị chặn một nhịp ở mỗi lượt.
      if (video.paused) pcmChoRef.current = video.currentTime;
      applyMute(currentTime);
      goiPhatRef.current = (v: HTMLVideoElement) => {
        const luot = ++luotPhatRef.current;
        const src = v.getAttribute('src');
        v.play().catch((err: unknown) => {
          // A rejection from a paused/replaced request cannot stop a newer session (including on the same node).
          if (luot !== luotPhatRef.current || v !== videoRef.current || v.getAttribute('src') !== src || !useStore.getState().isPlaying) return;
          console.warn('Playback was prevented or interrupted:', err);
          setIsPlaying(false);
          /* Nút PLAY không được bật rồi tắt mà không một chữ. `AbortError` là chuyện thường (đổi nguồn /
             pause ngay sau play) — im; các lỗi khác (autoplay bị chặn, codec) thì nói. */
          const ten = err instanceof Error ? err.name : '';
          if (ten !== 'AbortError') storeNotice('warn', 'Playback did not start ({reason}). Press PLAY again.', { reason: ten || 'unknown' });
        });
      };
      /* Thẻ vừa LẬT lên: `play()` đã hoãn tới sau lượt vẽ của cú lật (xem `latKheRoi`) — gọi ở đây là chặn chính lượt vẽ ấy. */
      if (hoanPhatRef.current === activeSlotRef.current) return;
      goiPhatRef.current(video);
    } else {
      luotPhatRef.current += 1;
      video.pause();
      huyBo(); // khe rỗi đang bò (xem `KHOI_TRUOC_SEC`) ⇒ đỗ lại
      if (giuRef.current !== null) {
        giuRef.current = null; // PAUSE ⇒ máy giữ nhả (PLAY lại giữa phần giữ ⇒ vào lại từ chỗ thước đứng)
        setDangGiu(false);
      }
    }
    // `slots.active`: hoán đổi khe mà loadState vẫn 'ready' ⇒ vẫn phải play() element mới.
  }, [isPlaying, loadState, setIsPlaying, slots.active, applyMute, currentTime, vaoDuoiNeuCon, vaoGiuTaiThuoc, huyBo]);

  /**
   * Volume and mute are derived state: the element is written from exactly one place.
   */
  useEffect(() => {
    applyMute(currentTime);
  }, [volume, isMuted, currentTime, segments, applyMute, videoUrl, slots.active]);

  /**
   * Drives the playhead from the frames actually presented, where the browser supports it.
   *
   * `timeupdate` fires ~4 times a second and always trails the picture, so the timecode's hundredths
   * would take four values per second and never match the frame the operator is setting a cut against.
   */
  const usesFrameCallbackRef = useRef(false);
  /** Khung cuối rVFC báo trên thẻ active: thẻ nào · giờ tường · đồng hồ thẻ lúc ấy — xem effect «THẺ CÂM KHUNG». */
  const khungCuoiRef = useRef<{ the: HTMLVideoElement | null; luc: number; giay: number }>({ the: null, luc: 0, giay: 0 });
  /* Thẻ hoạt động ĐÃ TRÌNH ít nhất một khung (rVFC) kể từ lần đổi nguồn gần nhất. Lớp màu chờ cờ này trước
     cú `texImage2D` đầu: nạp từ một thẻ vừa tạo (metadata đã về, khung chưa giải mã xong giữa file 4K) chặn
     luồng chính ~1 s — decoder chạy từ keyframe tới vị trí, trả trên luồng chính. Chờ rVFC thì việc ấy chạy
     ở nền, khung đầu vẫn tới lúc nó tới, còn UI không đóng băng. */
  const khungDaTrinhRef = useRef(false);
  /* Thẻ vừa được LẬT lên (`latKheRoi`, ghi TRƯỚC `flushSync`) — nó ĐÃ trình khung điểm vào lúc còn đỗ
     (`doSanRef.daTrinh` là điều kiện lật). Effect rVFC đọc rồi xoá: đúng thẻ này ⇒ cửa màu MỞ luôn thay vì
     hạ. Hạ cửa ở cú lật thì canvas màu (phủ CẢ HAI thẻ) chờ rVFC kế của thẻ vào — là khung TIẾN đầu, sau
     `play()` hoãn 66–219 ms: người xem thấy khung ra cuối đứng rồi MẤT khung điểm vào. */
  const latTrinhSanRef = useRef<HTMLVideoElement | null>(null);

  /**
   * Khe rỗi có LẬT ĐƯỢC ngay bây giờ không — MỘT phép hỏi cho cả `latKheRoi` lẫn cửa gác đường lui trong `onFrame`
   * (trả `null` = được, hay lý do từ chối). Hai phép khác nhau ở hai chỗ là kẽ hở: `onFrame` thấy khe «sẵn» nên TẮT
   * đường lui, còn `latKheRoi` TỪ CHỐI lật ⇒ không ai làm gì, thẻ ra chiếu tiếp khung đã cắt tới nhịp publish kế.
   */
  const kheRoiSanSang = useCallback((tg: KheRoiInfo, thuocKhung?: number): string | null => {
    const ra = videoRef.current;
    const vao = slotElsRef.current[tg.slot];
    const st = useStore.getState();
    if (!ra || !vao || vao === ra || activeSlotRef.current === tg.slot || !st.isPlaying) return 'khongThe';
    /* CHỈ lật ở ĐÚNG mốc của mục tiêu: thước phải đứng trong cửa sổ trước mốc. Không có cửa này thì một cú lật thứ hai
       sang mục tiêu KẾ bắn ngay sau cú lật vừa xong và bỏ qua trọn một clip (đã đo). Cửa làm cú lật sai mốc KHÔNG THỂ xảy
       ra, bất kể đường nào gọi tới. MỘT phép cửa sổ cho cả cú lật lẫn cửa gác đường lui (hai phép lệch nhau thì đường lui
       tắt mà cú lật bị từ chối, khung đã cắt đứng suốt cú seek):
         · RỘNG = `LAT_CUA_SO_SEC`, nới tới MỘT khung ra + ε khi khung ra dài hơn (fps × tốc độ < 4 — 15 khung/s ở 0,25× là
           0,267 s): lúc lật, thước đứng ở khung hợp lệ cuối, cách mốc tới đúng một khung. Cùng công thức `khungTl` của onFrame.
         · VỊ TRÍ = thước store, hay vị trí của CHÍNH khung hẹn khi có hẹn cho mục tiêu này mà store chưa ai ghi từ lúc hẹn
           (khung hợp lệ cuối không publish được: đồng hồ thẻ đã quá đuôi ⇒ `dangChoLat` nhường; luồng chính vừa kẹt ⇒ lượt
           đăng trước đã cũ > 0,25 s). Người dùng tua đi thì store đổi ⇒ về lại store. Cửa gác đường lui đưa thêm `thuocKhung`
           = vị trí khung ĐANG xét: khung trong vùng bắn đường lui luôn đi qua publish ngay sau (`sapToiMoiNoi` cùng ngưỡng),
           và khi publish nhường cú lật đã hẹn thì chính hẹn mang vị trí ấy ⇒ đó là thước cú lật sẽ thấy. */
    const mainId = st.sources[0]?.id ?? null;
    const hitRa = locateTimeline(segmentsRef.current, tg.boundary - 1e-3, mainId);
    // HM-FC-08: một khung ra ở ĐUÔI clip — clip có đường dùng tốc độ cuối đường (không ramp: `rateCuaClip`).
    const cuaSo = Math.max(LAT_CUA_SO_SEC, frameSecRef.current / Math.max(0.25, hitRa ? tocDoDuoiClip(hitRa.segment) : 1) + 1e-3);
    const hen = latHenRef.current;
    const theoHen = hen !== null && hen.slot === tg.slot && hen.url === tg.url && hen.prime === tg.prime && st.currentTime === hen.thuocLucHen;
    const viTri = Math.max(st.currentTime, theoHen ? hen.thuoc : Number.NEGATIVE_INFINITY, thuocKhung ?? Number.NEGATIVE_INFINITY);
    if (viTri < tg.boundary - cuaSo || viTri > tg.boundary + 1e-3) return 'ngoaiCuaSo';
    if (vao.getAttribute('src') !== tg.url) return 'saiSrc';
    const ds = doSanRef.current;
    if (!ds || !ds.daTrinh || ds.slot !== tg.slot || ds.url !== tg.url || Math.abs(ds.diem - tg.prime) > 1e-6) return 'chuaDo';
    // Phải đứng ĐÚNG điểm vào (dung sai 1 ms — cùng luật nhánh hoán đổi): nhích qua là đã TRÌNH khung đầu lúc còn ẩn.
    // Chỗ đỗ đã BÒ (`batDauBo`) được tiến tới `tranBo` — vẫn trong khung điểm vào.
    if (vao.seeking || !dungDiemVao(ds, vao.currentTime)) return 'lechDiem';
    return null;
  }, []);

  /**
   * LẬT VAI (luật 2 của «MỐI NỐI QUA KHE RỖI»). Gọi từ `onFrame` của thẻ ra (khung đã qua điểm ra, hoặc tới hẹn), từ
   * rAF hẹn giờ (thẻ ra không còn khung nào — đuôi file) và từ `ended`. Trả `true` khi ĐÃ lật; `false` = khe rỗi chưa
   * sẵn sàng (chưa trình khung ở chỗ đỗ, đang seek, nhích khỏi điểm vào, sai URL…) ⇒ người gọi đi đường lui.
   *
   * MỘT lượt, theo thứ tự: thẻ ra `pause()` (khung ra cuối đứng yên — không khung đã cắt, không tiếng thừa) →
   * `flushSync` { hoán đổi khe · thước = điểm đầu clip kế · nguồn preview (đổi nguồn) } — commit, layout effect (trỏ
   * `videoRef`) và passive effect (effect play `play()` thẻ vào, effect `[slots.active]` câm + dừng thẻ ra, onFrame
   * gắn sang thẻ vào) chạy XONG trong lượt này, trước lượt vẽ kế — nên lượt vẽ kế đã là thẻ vào với khung điểm vào.
   * Thước KHÔNG ghi echo: effect seek phải thấy thẻ vào ĐÃ ở đúng điểm vào (lệch < nửa khung ⇒ không seek).
   */
  const latKheRoi = useCallback((tg: KheRoiInfo): boolean => {
    const ra = videoRef.current;
    const vao = slotElsRef.current[tg.slot];
    const st = useStore.getState();
    const ly = kheRoiSanSang(tg);
    if (ly !== null || !ra || !vao) {
      ghiSoLat({ tuChoi: ly ?? 'khongThe', moc: tg.boundary, thuoc: Math.round(st.currentTime * 1000) / 1000,
        vaoCt: vao ? Math.round(vao.currentTime * 1e4) / 1e4 : null, seeking: vao?.seeking ?? null,
        ds: doSanRef.current ? { ...doSanRef.current, url: doSanRef.current.url === tg.url } : null, prime: tg.prime });
      huyBo(); // đường lui không nhận một thẻ đang bò
      return false;
    }

    latHenRef.current = null;
    latLucRef.current = performance.now();
    const bo = boRef.current;
    const dangBo = !!bo && bo.el === vao && !vao.paused;
    if (bo && bo.el === vao) {
      boRef.current = null;
      window.clearTimeout(bo.hen);
    }
    // Thẻ vào đang BÒ ⇒ nó đã chạy: trả tốc độ clip (còn ẩn — không đổi rate trên thẻ đang hiện), không cần `play()`.
    // Tốc độ của MỤC TIÊU hiện hành, không của lúc đỗ (người dựng đổi tốc độ clip kế sau khi đỗ ⇒ số cũ là một cú ghi thừa).
    if (dangBo) vao.playbackRate = tg.rate;
    /* Thẻ ra DỪNG ngay. Đo 19:28 (`thu-5`): câm-ngay-dừng-sau («cam») dời cú chặn luồng chính của việc dừng một thẻ
       VỪA CÓ TIẾNG sang ngay sau khung tiến đầu của thẻ vào (216–365 ms) và một lượt X2 rơi về seek tại chỗ ⇒ bỏ. */
    ra.pause();
    choMoTiengRef.current = tg.slot;
    hoanPhatRef.current = tg.slot;
    latTrinhSanRef.current = vao; // effect rVFC của commit lật mở cửa màu cho khung điểm vào (C1)
    pcmChoRef.current = Math.max(tg.prime, vao.currentTime); // PCM của clip vào đợi đồng hồ thẻ vào CHẠY (qua chỗ bò tới) — xem `pcmChoRef`
    if (tg.kind === 'nguon') swapServedRef.current = true;
    const mainId = st.sources[0]?.id ?? null;
    flushSync(() => {
      setSlots((sl) => (sl.active === tg.slot ? sl : { active: tg.slot, urls: sl.urls }));
      st.setCurrentTime(tg.timelineStart, LIEN_TUC);
      if (tg.kind === 'nguon') {
        const id = tg.sourceKey === '' ? mainId : tg.sourceKey;
        if (id) st.setPreviewSource(id, { keepPlaying: true });
      }
    });
    ghiSoLat({ kind: tg.kind, moc: tg.boundary, den: tg.timelineStart, prime: tg.prime, thuoc: Math.round(st.currentTime * 1000) / 1000,
      raCt: Math.round(ra.currentTime * 1000) / 1000, active: activeSlotRef.current === tg.slot, bo: dangBo, vaoCt: Math.round(vao.currentTime * 1e4) / 1e4 });
    if (activeSlotRef.current !== tg.slot) { // React từ chối hoán đổi (không nên xảy ra) — effect tự lo phần còn lại
      hoanPhatRef.current = null;
      choMoTiengRef.current = null;
      latTrinhSanRef.current = null;
      return true;
    }
    if (dangBo) hoanPhatRef.current = null;
    /* `play()` SAU lượt vẽ của cú lật (task kế — lượt vẽ hiện hành xong và đưa khung điểm vào lên màn trước). Trong lúc
       chờ, effect play gặp `hoanPhatRef` thì không gọi `play()`; dừng/tua/lật tiếp giữa chừng ⇒ hàm này tự bỏ lượt. */
    else window.setTimeout(() => {
      if (hoanPhatRef.current !== tg.slot) return;
      hoanPhatRef.current = null;
      const v = slotElsRef.current[tg.slot];
      if (!v || activeSlotRef.current !== tg.slot || !useStore.getState().isPlaying || !v.paused) return;
      goiPhatRef.current(v);
    }, 0);
    {
      let xong = false;
      const moTieng = (): void => {
        if (xong) return;
        xong = true;
        if (choMoTiengRef.current !== tg.slot) return;
        choMoTiengRef.current = null;
        applyMute(null);
      };
      if (typeof vao.requestVideoFrameCallback === 'function') {
        const cho = (_n: number, m: { mediaTime?: number }): void => {
          if (xong || choMoTiengRef.current !== tg.slot) return;
          const mt = giayKhungTheoDongHo(m?.mediaTime, vao.currentTime); // khung CŨ không phải khung tiến (C4)
          if (mt > tg.prime + 1e-3) {
            ghiSoLat({ tienDau: Math.round(mt * 1e4) / 1e4, sauLatMs: Math.round(performance.now() - latLucRef.current) });
            moTieng(); // khung TIẾN đầu tiên: hình đã chạy ⇒ trả tiếng theo luật câm/mở
          } else vao.requestVideoFrameCallback(cho);
        };
        vao.requestVideoFrameCallback(cho);
      }
      window.setTimeout(moTieng, MO_TIENG_TRAN_MS);
    }
    // Hết thời gian hoãn ⇒ một lượt render để khe rỗi nhận mục tiêu kế (xem `HOAN_NAP_SAU_LAT_MS`).
    window.setTimeout(() => setNapLai((n) => n + 1), HOAN_NAP_SAU_LAT_MS + 20);
    return true;
  }, [applyMute, kheRoiSanSang, huyBo]);
  latKheRoiRef.current = latKheRoi;

  useEffect(() => {
    const video = videoRef.current;
    usesFrameCallbackRef.current = false;
    /* Cú LẬT đưa lên một thẻ ĐÃ trình khung điểm vào ⇒ cửa màu mở ngay + vẽ lại: lượt vẽ kế của lớp màu nạp CHÍNH khung
       điểm vào (lật trong callback rVFC của thẻ ra thì đó là cùng lượt vẽ với cú lật). Mọi lần đổi thẻ/nguồn khác vẫn chờ
       rVFC (thẻ chưa trình gì thì `texImage2D` đầu chặn luồng chính — khối chú thích ngay trên). */
    const vuaLat = !!video && latTrinhSanRef.current === video;
    latTrinhSanRef.current = null;
    khungDaTrinhRef.current = vuaLat;
    if (vuaLat) giayDaVeRef.current = -1;
    if (!video || !videoUrl) return;
    if (typeof video.requestVideoFrameCallback !== 'function') return;

    usesFrameCallbackRef.current = true;
    let handle = 0;
    let lastPublish = 0;
    let henRaf = 0;
    let conSong = true;

    /** Hẹn lật cho thẻ ra không còn khung nào nữa (đuôi file, thẻ đứng): rAF kiểm hẹn mỗi nhịp vẽ. */
    const canhHen = (): void => {
      if (henRaf) return;
      const buoc = (): void => {
        henRaf = 0;
        const ts = performance.now();
        const hen = latHenRef.current;
        if (!conSong || !hen) return;
        const sb = standbyInfoRef.current;
        if (!sb || sb.slot !== hen.slot || sb.url !== hen.url || sb.prime !== hen.prime || !useStore.getState().isPlaying) {
          latHenRef.current = null;
          return;
        }
        if (toiHenLat(hen, ts)) {
          if (!latKheRoi(sb)) latHenRef.current = null; // chưa sẵn sàng ⇒ đường lui khi thẻ ra khỏi clip
          return;
        }
        if (ts > hen.han + 500) { latHenRef.current = null; return; }
        henRaf = requestAnimationFrame(buoc);
      };
      henRaf = requestAnimationFrame(buoc);
    };

    const onFrame = (now: number, meta?: { mediaTime?: number }) => {
      khungDaTrinhRef.current = true;
      // Dấu «thẻ còn trình khung» cho effect THẺ CÂM KHUNG (giờ tường, không `now` của rVFC: gate giả `now`).
      const kc = khungCuoiRef.current;
      kc.the = video;
      kc.luc = performance.now();
      kc.giay = video.currentTime;
      // Khung đầu tiên mà rVFC báo LÀ bằng chứng có ảnh — xem `noteFrameReady`. Gọi lặp lại vô
      // hại: React bỏ qua khi giá trị không đổi, nên không tốn một lượt render nào.
      setHasFrame(true);
      // currentTime đổi trước khi decoder có khung mới. Làm mới màu khi khung được trình,
      // kể cả thời gian đã bằng lượt vẽ trước (tua khi dừng hoặc trở lại workspace).
      giayDaVeRef.current = -1;
      // Mỗi khung, không đợi nhịp đăng 15 Hz: xem khối chú thích ở effect âm lượng/câm.
      applyMuteFromElement();
      /* MỐI NỐI THEO KHUNG — xem «MỐI NỐI QUA KHE RỖI». `conLai` = giây TIMELINE tới mối nối kế tính từ KHUNG VỪA TRÌNH
         (`mediaTime` của rVFC, không phải `currentTime` — đồng hồ phát chạy trước khung vài ms); đang phát thì giây
         timeline = giây tường (tốc độ clip chỉ co giãn giây NGUỒN). Theo thứ tự thời gian:
           · khung HỢP LỆ CUỐI (khung kế sẽ ≥ điểm ra) ⇒ HẸN lật ở lượt vẽ cuối TRƯỚC khung đã cắt (`LAT_TRUOC_MS`);
           · khung đã ở/qua điểm ra, hoặc tới hẹn ⇒ LẬT NGAY (không publish khung này, không gắn lại rVFC lên thẻ ra);
           · còn ≤ 1,5 khung ⇒ publish NGAY khung này (thước khỏi chờ nhịp 66 ms).
         Khe rỗi không sẵn sàng ⇒ không lật: mối nối nguồn đi đường hoán đổi theo URL, cú nhảy cùng nguồn seek tại chỗ. */
      let sapToiMoiNoi = false;
      const sb = standbyInfoRef.current;
      const nj = nhayInfoRef.current;
      const stt = useStore.getState();
      if ((sb || nj) && stt.isPlaying) {
        const mainId = stt.sources[0]?.id ?? null;
        const key = previewKeyOf(stt.previewSourceId, mainId);
        const dh = dongHoNguon(video, stt.videoUrl);
        /* `mediaTime` của rVFC chỉ được tin khi nó KHỚP đồng hồ thẻ (≤ 0,5 s): một khung cũ báo chỗ thẻ đứng TRƯỚC cú seek
           đỗ (vd 23,0 của lượt X3 khi thẻ đã đỗ ở 12) mà đem tính còn-lại là «đã qua điểm ra» ⇒ lật sai mốc (gate §12). */
        const dhKhung = dh === null ? null : giayKhungTheoDongHo(meta?.mediaTime, dh);
        const tl = dhKhung === null ? null : publishTimelineTarget(segmentsRef.current, dhKhung, key, mainId, stt.currentTime);
        /* Mốc GẦN NHẤT quyết định nhịp publish: cú nhảy cùng nguồn (nếu có) luôn đứng trước mối nối
           nguồn — xem khối `jumpAhead` ở phần render. */
        const moc = nj ? nj.spliceAt : sb!.boundary;
        const conLai = tl === null ? 0 : moc - tl;
        sapToiMoiNoi = conLai <= frameSecRef.current * 1.5 && conLai > -1; // âm sâu = mốc hỏng, không phải «sắp tới»: đừng publish mỗi khung
        const el = sb ? slotElsRef.current[sb.slot] : null;
        const ds = doSanRef.current;
        const sbSan = !!(sb && el && ds && ds.daTrinh && ds.slot === sb.slot && ds.url === sb.url && Math.abs(ds.diem - sb.prime) < 1e-6);
        if (sb && el && dh !== null && activeSlotRef.current !== sb.slot) {
          const hit = locateTimeline(segmentsRef.current, stt.currentTime, mainId);
          /* Thước còn ở CHUỖI CLIP RA (nguồn đang xem, trước mốc): khung ngoài mọi clip (`tl` null — thẻ đã trôi qua
             đuôi clip cuối của nguồn) chỉ tính là «tới mốc» khi thước đã trong giây cuối trước mốc. */
          const trenChuoiRa = hit !== null && hit.sourceKey === key && stt.currentTime <= sb.boundary + 1e-3;
          const rateRa = hit ? rateCuaClip(hit.segment) : 1;
          /* Thước đang ở CLIP CUỐI của chuỗi ra (đuôi nó = mốc lật) ⇒ đo thẳng bằng giây NGUỒN của khung vừa trình so
             với điểm ra của chính clip ấy — không qua bản đồ (khung quá đuôi có thể map vào clip KHÁC cùng nguồn, hay
             không map vào đâu). Chưa tới clip cuối (còn split cùng nguồn phía trước) ⇒ qua bản đồ như mọi nhịp. */
          const cuoiChuoi = hit !== null && Math.abs(hit.segment.timelineStart + exactTimelineDuration(hit.segment) - sb.boundary) < 1e-3;
          /* HM-FC-07: clip cuối chuỗi có GIỮ CUỐI ⇒ mốc lật còn cách đuôi footage đúng phần giữ (máy giữ khung chạy
             phần ấy rồi mới lật) — `+ 0` khi không giữ. */
          const conLaiLat = cuoiChuoi && dhKhung !== null
            ? (hit!.segment.tocDo?.duong
              // HM-FC-08: giây thước còn lại tới đuôi footage qua chiều ngược của đường (không chia hằng).
              ? giayThuocTaiNguon(hit!.segment, hit!.segment.endTime) - giayThuocTaiNguon(hit!.segment, dhKhung)
              : (hit!.segment.endTime - dhKhung) / Math.max(1e-6, rateRa)) + giayGiuCuoi(hit!.segment)
            : tl === null ? Number.POSITIVE_INFINITY : sb.boundary - tl;
          const khungTl = frameSecRef.current / Math.max(0.25, rateRa); // thời lượng một khung RA, giây timeline
          if (conLaiLat <= 1e-3 && conLaiLat > -1 && !(trenChuoiRa && sbSan)) {
            ghiSoLat({ tuChoi: trenChuoiRa ? 'kheRoiChuaSan' : 'ngoaiChuoiRa', moc: sb.boundary, thuoc: Math.round(stt.currentTime * 1000) / 1000,
              ds: ds ? { ...ds, khop: ds.slot === sb.slot && ds.url === sb.url && Math.abs(ds.diem - sb.prime) < 1e-6 } : null, prime: sb.prime });
          }
          if (trenChuoiRa && sbSan) {
            // Còn ≤ `KHOI_TRUOC_SEC` tới mốc (nhưng hơn một khung ra — `play()` không được rơi vào lượt của cú lật) ⇒ BÒ.
            if (conLaiLat <= KHOI_TRUOC_SEC && conLaiLat > khungTl + 1e-3) batDauBo(el);
            const hen = latHenRef.current;
            const toiHen = hen !== null && hen.slot === sb.slot && hen.url === sb.url && hen.prime === sb.prime &&
              toiHenLat(hen, performance.now());
            if (conLaiLat <= 1e-3 || toiHen) {
              if (latKheRoi(sb)) return; // thẻ ra đã dừng + đã rời vai: KHÔNG publish khung này, KHÔNG gắn lại rVFC
              latHenRef.current = null; // bị từ chối ⇒ trả quyền cho đường lui NGAY (xem `dangChoLat`)
            } else if (conLaiLat <= khungTl + 1e-3) {
              const tu = performance.now();
              latHenRef.current = { han: tu + conLaiLat * 1000, tu, luot: luotVeHienTai(), slot: sb.slot, url: sb.url, prime: sb.prime,
                thuoc: sb.boundary - conLaiLat, thuocLucHen: stt.currentTime };
              canhHen();
            }
          }
        }
        /* ── ĐƯỜNG LUI: CÚ NHẢY CÙNG NGUỒN SEEK TẠI CHỖ, THEO KHUNG ──────────────────────────────────
           CHỈ khi khe rỗi KHÔNG phục vụ chính cú nhảy này (mối nối nguồn kế quá gần — `NHAY_QUA_KHE_CACH_SEC` — hoặc
           thẻ thứ hai chưa trình khung ở điểm đến). Bắn ở khung HỢP LỆ CUỐI (còn ≤ 1,5 khung tới mốc) chứ không đợi
           thẻ trôi RA NGOÀI clip — khung kế của nó là khung ĐÃ CẮT BỎ và nó sẽ đứng trên màn suốt cú seek.
           KHÔNG đi qua `publishFromElement`: cửa «element chỉ đang trễ một cú seek» của `autoAdvanceDecision` sẽ trả
           `wait` vì thẻ chưa tới mốc ra. Một khung CŨ có thể tới giữa lúc cú seek chưa đáp; sổ `nhayChoDapRef` giữ thước. */
        /* Khe rỗi phục vụ CHÍNH cú nhảy này VÀ lật được ngay (CÙNG phép hỏi của `latKheRoi`) ⇒ tắt đường lui. Chỉ «đã
           đỗ» là chưa đủ: phép hỏi trả một lý do bất kỳ (thẻ lệch điểm vào, đang seek, thước ngoài cửa sổ…) thì đường lui
           seek tại chỗ giữ quyền ở khung hợp lệ cuối — không bao giờ để cả hai cùng đứng nhìn. */
        const khePhucVuNhay = !!(nj && sb && sb.kind === 'nhay' && Math.abs(sb.boundary - nj.spliceAt) < 1e-6 && kheRoiSanSang(sb, tl ?? undefined) === null);
        if (nj && tl !== null && stt.isPlaying && !khePhucVuNhay) {
          const conLaiNj = nj.spliceAt - tl;
          if (conLaiNj <= frameSecRef.current * 1.5 && conLaiNj > -1 && canNhayToi(nj.timelineStart, stt.currentTime)) {
            setCurrentTime(nj.timelineStart, LIEN_TUC);
            /* …và mở sổ CHỜ THẺ ĐÁP (xem `nhayChoDapRef`): tới khi thẻ qua điểm vào, con số của nó
               không được map — ở bố cục trùng vùng file nó map được qua cả clip cũ lẫn clip đích. */
            ghiNhayChoDap(nj.timelineStart);
            /* KHÔNG publish trong chính khung này: publish map thẻ (vẫn ở clip cũ) về lại vị trí cũ
               và ghi đè đúng cú nhảy vừa bắn — hai người cùng ghi một con số. */
            handle = video.requestVideoFrameCallback(onFrame);
            return;
          }
        }
      }
      if (sapToiMoiNoi || now - lastPublish >= PUBLISH_INTERVAL_MS) {
        lastPublish = now;
        publishFromElement();
      }
      handle = video.requestVideoFrameCallback(onFrame);
    };

    handle = video.requestVideoFrameCallback(onFrame);
    return () => {
      conSong = false;
      video.cancelVideoFrameCallback(handle);
      if (henRaf) cancelAnimationFrame(henRaf);
    };
  }, [videoUrl, slots.active, publishFromElement, applyMuteFromElement, setCurrentTime, ghiNhayChoDap, latKheRoi, kheRoiSanSang, batDauBo]);

  /* ═══ THẺ CÂM KHUNG — đồng hồ thẻ chạy mà rVFC im ⇒ thước đi theo `currentTime` ═══════════════════════════════
     ĐO (bản cài 2.9.0, 25/09 — `check:cut:tocdo:ramp:app`, biên nhận b29/ramp-l2 + b29/ramp-khonggiu): clip có đường
     tốc độ [(0 · 1×) (0,3 · 3×) (1 · 1×)] phát từ 0 — thẻ chạy ĐÚNG đường (nguồn +3,10 s, nấc 1,41 → 2,52), còn thước
     tiến 0,706 s trong 1,504 s thật rồi ĐỨNG HẲN ngay sau nấc đầu tiên > 2×; lượt vắt mối nối A → B đứng từ nhịp đầu
     và thẻ chạy lố đuôi A sang vùng nguồn đã cắt. Không lỗi cửa sổ nào; tốc độ hằng 1× / 2× cùng lượt đúng giờ.
     GỐC: đang phát, thước CHỈ tiến trong `onFrame` (rVFC) — `timeupdate` tự tắt khi có rVFC. Ở ca này `publishFromElement`
     không có cửa nào chặn, nên thước đứng = KHÔNG có callback rVFC: WKWebView không gọi rVFC khi thẻ phát > 2× (suy từ hai
     lượt đo; trang đo nay đếm rVFC mỗi mốc để lượt native kế xác nhận) trong khi `currentTime` vẫn chạy đúng tốc độ. Mà nấc
     `playbackRate` (effect TỐC ĐỘ CLIP) chỉ đổi khi thước đổi, và mối nối cùng nguồn chỉ được hỏi khi có khung/thước ⇒
     KHOÁ CHẾT: thẻ kẹt ở nấc > 2× mãi, thước đứng mãi. Ánh xạ đường (`giayThuocTaiNguon`) không liên quan — `check:cut:
     tocdo:ramp` §L1 cho thấy với rVFC khoẻ thước bám đúng đường từng nhịp.
     Nên: rVFC im ≥ `THE_CAM_KHUNG_MS` VÀ đồng hồ thẻ đã trôi ≥ 2 khung nguồn kể từ khung cuối được báo ⇒ đăng thước
     từ `currentTime` (cùng `publishFromElement`: bản đồ đường, cú nhảy mối nối, sổ chờ đáp, máy giữ, máy đuôi y nguyên)
     ở nhịp `PUBLISH_INTERVAL_MS`. rVFC có lại (thước qua nấc ≤ 2×) là cửa tự đóng. Đường thường KHÔNG đổi: thẻ còn trình
     khung thì luôn có dấu mới hơn `THE_CAM_KHUNG_MS`, và thẻ dừng/đang seek thì đồng hồ không trôi (dấu được làm mới).
     Chỉ sống khi ĐANG PHÁT — không thêm vòng rAF nào lúc đứng yên. */
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let dangLuc = 0;
    const buoc = (): void => {
      raf = requestAnimationFrame(buoc);
      const video = videoRef.current;
      if (!video || !usesFrameCallbackRef.current) return; // không rVFC ⇒ `timeupdate` đang đăng thước
      const t = performance.now();
      const kc = khungCuoiRef.current;
      if (kc.the !== video || video.paused || video.seeking) {
        // Thẻ vừa lên vai / dừng / đang seek: đồng hồ không «chạy mà không trình» — neo lại dấu ở đây.
        kc.the = video;
        kc.luc = t;
        kc.giay = video.currentTime;
        return;
      }
      if (t - kc.luc < THE_CAM_KHUNG_MS || Math.abs(video.currentTime - kc.giay) < 2 * frameSecRef.current) return;
      if (t - dangLuc < PUBLISH_INTERVAL_MS) return;
      dangLuc = t;
      applyMuteFromElement();
      publishFromElement();
    };
    raf = requestAnimationFrame(buoc);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, publishFromElement, applyMuteFromElement]);

  const handleTimeUpdate = useCallback(() => {
    // Nơi không có rVFC thì `timeupdate` là nhịp duy nhất — công tắc câm phải đi nhờ nó.
    applyMuteFromElement();
    if (!usesFrameCallbackRef.current) publishFromElement();
  }, [publishFromElement, applyMuteFromElement]);

  /**
   * A completed seek is both a playhead fact and, on the first one, the arrival of the picture.
   *
   * The priming seek's `seeked` is the earliest reliable moment WebKit has decoded anything, so the
   * stage's "loading" panel comes off here rather than on a timer.
   */
  /** Thẻ active bắt đầu seek khi đang phát ⇒ đồng hồ hình đứng tới khi nó đáp và chạy lại — PCM đợi (xem `pcmChoRef`). */
  const handleSeeking = useCallback(() => {
    const v = videoRef.current;
    if (v && useStore.getState().isPlaying) pcmChoRef.current = v.currentTime;
  }, []);

  const handleSeeked = useCallback(() => {
    giayDaVeRef.current = -1;
    publishFromElement();
    applyMuteFromElement();
    noteFrameReady();
  }, [publishFromElement, applyMuteFromElement, noteFrameReady]);

  /**
   * `ended`: element chạy HẾT FILE — một cú «element báo đã ra khỏi clip» như bao cú khác: có clip kế thì
   * đặt playhead vào đó và GIỮ isPlaying; hết đường mới hạ cờ. KHÔNG hạ `isPlaying` vô điều kiện: với clip
   * cuối của nguồn có endTime == duration file, rVFC chỉ bắn khung ĐÃ trình (mediaTime < duration, vẫn
   * thuộc clip A) nên `publishFromElement` không bao giờ thấy vị trí «ngoài clip»; `ended` tới trước, và
   * dừng ở đây là phát xuyên mối nối A→B tự tắt ngay giây cuối của A.
   *
   * Cùng nguồn: theo spec, tới đuôi file element tự `paused = true`; effect play không chạy lại (isPlaying
   * không đổi) nên phải seek + play() ngay tại đây. Khác nguồn: swap src đổi loadState ⇒ effect play tự
   * play() lại, không được gọi thêm kẻo play() trên src cũ bị AbortError.
   */
  const handleEnded = useCallback(() => {
    const video = videoRef.current;
    const st = useStore.getState();
    const mainId = st.sources[0]?.id ?? null;
    const key = previewKeyOf(st.previewSourceId, mainId);
    /* GIỮ KHUNG (HM-FC-07): `ended` giữa phần giữ không có quyền nhảy; clip dài tới đuôi file có giữ cuối ⇒ vào phần
       giữ TRƯỚC cả cú lật (mốc lật nằm ở đuôi phần giữ, không ở đuôi file). */
    if (giuRef.current !== null) return;
    if (coClipGiuRef.current) {
      const dhGiu = dongHoNguon(video, st.videoUrl);
      if (video && st.isPlaying && dhGiu !== null && vaoGiuCuoiRef.current(dhGiu)) return;
    }
    /* Thẻ ra hết FILE đúng ở mối nối mà khe rỗi đã đỗ sẵn (clip dài bằng file — ca thường): lật như mọi mối nối. */
    const sb = standbyInfoRef.current;
    if (sb && video && st.isPlaying && dongHoNguon(video, st.videoUrl) !== null && st.currentTime >= sb.boundary - 1 &&
        st.currentTime <= sb.boundary + 1e-3 && latKheRoi(sb)) return;
    /* `ended` của element KHÔNG còn là element của nguồn đang preview là TIN CŨ — nó tới sau khi store đã
       sang nguồn kế, và hành động theo nó là bỏ qua nguyên một clip (hay thoát chế độ XEM NHƯ FILE RA giữa
       buổi chiếu). Xem `dongHoNguon`. */
    const dongHo = dongHoNguon(video, st.videoUrl);
    if (dongHo === null && st.videoUrl) return;
    /* XEM NHƯ FILE RA — `ended` cũng chỉ là «element báo đã ra khỏi clip», nhưng đích nhảy theo danh sách
       xuất. Không nhảy được (hết danh sách, hay kẹt `wait` vì clip khai endTime quá đuôi file) thì buổi chiếu
       kết thúc: thoát chế độ trả nguyên trạng — KHÔNG để isPlaying treo bật trên một element đã dừng vĩnh viễn. */
    if (st.renderPreviewOrder) {
      const adv =
        video && st.isPlaying
          ? renderPreviewAdvance(
              segmentsRef.current,
              st.renderPreviewOrder,
              st.currentTime,
              dongHo,
              key,
              mainId,
              video.ended,
            )
          : null;
      /* `ended` CŨ: effect play vừa gọi hàm này cho một thẻ `ended` giữa lúc đang phát, nhảy sang clip kế CÙNG
         NGUỒN và seek thẻ đi rồi; sự kiện `ended` THẬT tới sau gặp `wait` trên một thẻ KHÔNG còn ở đuôi file ⇒
         buổi chiếu đang chạy tiếp, KHÔNG được thoát. `wait` mà thẻ VẪN `ended` thì thoát (thẻ đứng vĩnh viễn ở
         đuôi file — đúng ca khối chú thích trên bảo vệ). */
      if (video && adv?.kind === 'wait' && !video.ended) return;
      if (!video || adv === null || adv.kind !== 'jump') {
        st.exitRenderPreview();
        return;
      }
      setCurrentTime(adv.timelineStart, LIEN_TUC);
      const previewSeek = previewSeekTarget(segmentsRef.current, adv.timelineStart, key, mainId);
      if (previewSeek !== null) {
        video.currentTime = previewSeek;
        // HM-FC-07: điểm đến là phần GIỮ ĐẦU của clip kế ⇒ để máy giữ nhận (effect play), không `play()` ở đây.
        if (!(coClipGiuRef.current && vaoGiuTaiThuoc(adv.timelineStart))) void video.play().catch(() => setIsPlaying(false));
      }
      return;
    }
    /* `video.ended` — xem khối `elementHetFile` ở `store/timeMap.ts`. Thẻ có thể hết phim TRƯỚC `endTime` mà
       clip khai (4,977 s so với 5,000 s khi probe đọc `format.duration`); chỉ so thời gian thì ra `wait`,
       `handleEnded` lặng lẽ `return`, và KHÔNG CÒN AI HỎI LẠI — `currentTime` đứng nên effect play không chạy
       lại, `slots.active` không đổi nên cũng không: hình đứng mãi với `isPlaying` treo bật. Cờ này KHÔNG nới
       ngưỡng nào: nó nói rằng cái cửa kia đang tiên đoán («element sẽ tới đuôi clip») đã hết đường xảy ra. */
    const adv =
      video && st.isPlaying
        ? autoAdvanceDecision(segmentsRef.current, st.currentTime, dongHo, key, mainId, video.ended)
        : null;
    if (adv === null || !video) {
      setIsPlaying(false);
      return;
    }
    if (adv.kind === 'wait') return;
    if (adv.kind === 'done') {
      // `ended` với clip endTime == đuôi file: cửa vào đuôi thứ hai, cùng hàm với rVFC.
      if (vaoDuoiNeuCon(adv.timelineEnd)) return;
      setCurrentTime(adv.timelineEnd, LIEN_TUC);
      setIsPlaying(false);
      return;
    }
    setCurrentTime(adv.timelineStart, LIEN_TUC);
    const sameSourceSeek = previewSeekTarget(segmentsRef.current, adv.timelineStart, key, mainId);
    if (sameSourceSeek !== null) {
      video.currentTime = sameSourceSeek;
      // HM-FC-07: điểm đến là phần GIỮ ĐẦU của clip kế ⇒ để máy giữ nhận, không `play()` ở đây.
      if (!(coClipGiuRef.current && vaoGiuTaiThuoc(adv.timelineStart))) void video.play().catch(() => setIsPlaying(false));
    }
  }, [setCurrentTime, setIsPlaying, vaoDuoiNeuCon, latKheRoi, vaoGiuTaiThuoc]);
  xuLyHetPhimRef.current = handleEnded;

  const togglePlay = useCallback(() => {
    if (!videoUrl || loadState === 'error') return;
    setIsPlaying(!isPlaying);
  }, [videoUrl, loadState, isPlaying, setIsPlaying]);

  /**
   * XEM NHƯ FILE RA: dựng plan bằng ĐÚNG buildExportPlan mà nút BẮT ĐẦU RENDER dùng — cùng
   * segments/settings/add-in/sources — rồi trải thành danh sách phát. Nhờ vậy «phát thử» và «file ra»
   * không thể lệch nhau ở luật retained / past-end / thứ tự / nhóm gộp: chỉ có một bộ luật, nằm ở
   * mediaExportService. Danh sách rỗng thì store từ chối CÓ LỜI (toast).
   */
  const toggleRenderPreview = useCallback(() => {
    const st = useStore.getState();
    if (st.renderPreviewOrder) {
      st.exitRenderPreview();
      return;
    }
    const mainRef = st.sources[0]?.ref ?? st.sourceRef;
    const mainProbe = st.sources.length > 0 ? st.sources[0].probe : st.probe;
    const plan = buildExportPlan({
      segments: st.segments,
      settings: st.cutSettings,
      sourceName: mainRef?.name ?? 'source.mp4',
      indexPrefix: st.cutSettings.indexPrefix,
      // «Xem như file ra» mà còn vẽ lớp của hàng đã ẩn thì cái tên ấy là một lời nói dối.
      addIns: { overlays: lopPhuHienThi(st.overlays, st.tracks), musicTracks: nhacNgheDuoc(st.musicTracks, st.tracks) },
      // Cùng chú thích BulkRenderModal: trần past-end đo theo NGUỒN CHÍNH, không phải gương preview.
      sourceDurationSec: mainProbe?.durationSec ?? 0,
      sources: st.sources,
    });
    st.enterRenderPreview(renderPreviewOrderOf(plan));
  }, []);

  /** Có gì để chiếu không — chỉ để nút mờ đi sớm; câu từ chối thật nằm ở enterRenderPreview. */
  const hasExportableClip = useMemo(
    () => segments.some((s) => !s.isSource && !s.isGroup && s.isRetained),
    [segments],
  );
  const renderPreviewActive = renderPreviewOrder !== null;

  /**
   * Steps the playhead from where the ELEMENT is, not from the store clock.
   *
   * The two are allowed to differ by up to a frame, and stepping off the store value accumulated
   * that difference on every press of the ±5 s buttons.
   */
  const seekRelative = useCallback(
    (seconds: number) => {
      const st = useStore.getState();
      const video = videoRef.current;
      const base = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const target = Math.max(0, base + seconds);
      const mainId = st.sources[0]?.id ?? null;
      const key = previewKeyOf(st.previewSourceId, mainId);
      // Gợi ý playhead: bước ±5 s mà vẫn nằm trong clip ĐANG xem thì đích là của clip ấy, không
      // phải của một clip khác trùng vùng file đứng trước nó trong mảng.
      const mapped = publishTimelineTarget(segmentsRef.current, target, key, mainId, st.currentTime);
      // Bước ra ngoài mọi clip của nguồn đang preview thì bước theo TIMELINE từ playhead — không được «dịch
      // hộ» qua cửa sổ source của nguồn khác (map mù kéo đầu đọc ngược về nguồn cũ).
      setCurrentTime(mapped ?? Math.max(0, st.currentTime + seconds));
    },
    [setCurrentTime],
  );

  /**
   * The last audible level, so the speaker button has something to restore.
   *
   * Dragging the slider to 0 sets `volume: 0` and `isMuted: true`, and `video.muted` is written as
   * `isMuted || volume === 0` — so unmuting must also restore a non-zero volume, or the button clears the
   * flag while the element (and the music beds with it) stays silent.
   */
  const lastAudibleVolumeRef = useRef(1);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (val > 0) lastAudibleVolumeRef.current = val;
    setVolume(val);
    setIsMuted(val === 0);
  };

  /** Mute restores a LEVEL, not just a flag — see `lastAudibleVolumeRef`. */
  const toggleMute = () => {
    const silent = isMuted || volume === 0;
    if (!silent) {
      if (volume > 0) lastAudibleVolumeRef.current = volume;
      setIsMuted(true);
      return;
    }
    setIsMuted(false);
    if (volume === 0) setVolume(lastAudibleVolumeRef.current || 1);
  };

  useEffect(() => {
    const cache = imageCacheRef.current;
    const brolls = brollCacheRef.current;
    return () => {
      cache.clear();
      for (const el of brolls.values()) thaTheBroll(el);
      brolls.clear();
    };
  }, []);

  // Drop cached images for overlays that no longer exist, instead of growing all session.
  useEffect(() => {
    const live = new Set(
      overlays.map((ov) => ov.contentUrl).filter((url): url is string => Boolean(url)),
    );
    for (const key of Array.from(imageCacheRef.current.keys())) {
      if (!live.has(key)) imageCacheRef.current.delete(key);
    }
    /* Thẻ <video> không được phép chỉ «rơi khỏi Map» — xem `thaTheBroll`. Bỏ bước ấy thì mỗi lần xoá rồi thêm
       lại một đoạn B-roll là một bộ giải mã nữa nằm lại trong webview (tiến trình rò). */
    const lopConSong = new Set(overlays.map((ov) => ov.id));
    for (const key of Array.from(brollCacheRef.current.keys())) {
      if (lopConSong.has(key)) continue;
      const el = brollCacheRef.current.get(key);
      if (el) thaTheBroll(el);
      brollCacheRef.current.delete(key);
    }
  }, [overlays]);

  // ───────────────────────────────────────────────────────────────────────────
  // Overlay compositor (preview only)
  // ───────────────────────────────────────────────────────────────────────────

  // Live values for the draw loop. The loop itself must start once: listing `currentTime` in the
  // dependencies would make React tear it down and rebuild it on every playback tick, cancelling each
  // frame it had just scheduled.
  /* HÀNG ẨN KHÔNG ĐƯỢC VẼ, và ẩn cũng KHÔNG được nung — cả hai đầu đọc CÙNG một danh sách đã lọc, nên
     không đầu nào nói dối đầu kia. `lopPhuHienThi` trả CHÍNH mảng cũ khi không hàng nào ẩn, nên `useMemo`
     này không đẻ một lượt vẽ lại nào cho dự án thường. */
  const lopHienThi = useMemo(() => lopPhuHienThi(overlays, tracks), [overlays, tracks]);
  /* MỐI NỐI của mọi nhóm gộp — cùng HÀM THUẦN mà thước dùng để mọc tay cầm (`moiNoiCuaNhom`),
     nên khung xem và thước không thể kể hai chuyện khác nhau về cùng một mối nối. */
  const moiNoiXemThu = useMemo(() => moiNoiCuaNhom(segments, drawnEnd), [segments]);
  const overlaysRef = useRef(lopHienThi);
  const moiNoiRef = useRef(moiNoiXemThu);
  const timeRef = useRef(currentTime);
  const frameRectRef = useRef(frameRect);
  const isPlayingRef = useRef(isPlaying);
  /**
   * ĐÁNH THỨC vòng vẽ overlay đang TREO. Vòng vẽ bên dưới không tự hẹn rAF vô điều kiện: pause mà khung đã
   * vẽ đúng trạng thái hiện tại thì nó dừng hẹn — vẽ lại ở nhịp màn hình suốt phiên cho MỘT khung không
   * đổi pixel là hàng trăm nghìn lượt vẽ vô ích mỗi buổi dựng, đốt máy đúng lúc thumbnail worker cần. Mọi
   * input của draw đều đi qua ref, nên chính các effect ghi ref ấy là chỗ biết «có gì đổi» — chúng gọi hàm
   * này. Qua ref chứ không qua deps của effect vòng vẽ, để giữ hợp đồng «loop khởi động một lần» ghi ngay
   * trên đây.
   */
  const wakeDrawRef = useRef<() => void>(() => {});
  /**
   * BỀ RỘNG CHỮ ĐÃ ĐO của từng overlay chữ, dưới dạng TỶ LỆ width/fontSizePx.
   *
   * Hình học hit-test sống ở `overlayStage.ts` (hàm thuần — khung chọn/tay nắm dựng bằng DOM, gate bấm được
   * trong jsdom); vòng vẽ chỉ đóng góp đúng thứ hàm thuần không biết: `measureText` thật. Ghi tỷ lệ chứ
   * không ghi px để lúc kéo tay nắm (fontSize đổi từng khung) bề rộng tự co giãn theo mà không phải chờ vòng
   * vẽ đo lại. Chưa đo thì `estimateTextWidth` đỡ — sai lệch vài px, khung kế đúng lại.
   */
  const textMetricsRef = useRef<Map<string, { ratio: number; text: string }>>(new Map());
  /** Nhích một lần mỗi khi vòng vẽ đo được số mới — để khung chọn (DOM) render lại theo số thật. */
  const [measureTick, setMeasureTick] = useState(0);
  const selectedOverlayIdRef = useRef(selectedOverlayId);
  useEffect(() => {
    selectedOverlayIdRef.current = selectedOverlayId;
  }, [selectedOverlayId]);
  /* HM-AI-15: clip đang CHẤM VẬT — vòng vẽ bỏ tấm che «Vật» của clip ấy (xem nhánh `laMatNaChuoi`). Đổi thì đánh
     thức vòng vẽ: «Sửa điểm» không đổi `segments`, nên không effect nào khác biết phải vẽ lại. */
  const dangChamRef = useRef<string | null>(useTachNguoi.getState().dangCham);
  useEffect(
    () =>
      useTachNguoi.subscribe((st) => {
        if (st.dangCham === dangChamRef.current) return;
        dangChamRef.current = st.dangCham;
        wakeDrawRef.current();
      }),
    [],
  );

  /** Bề rộng chữ của overlay tại cỡ stage `fs` — số đo thật nếu đã có, không thì ước lượng. */
  const textWidthOf = useCallback((ov: OverlayItem, fs: number): number => {
    const chu = chuStageCua(ov);
    const m = textMetricsRef.current.get(ov.id);
    if (m && m.text === chu) return m.ratio * fs;
    return estimateTextWidth(chu, fs);
  }, []);
  const imageAspectOf = useCallback((ov: OverlayItem): number | null => {
    if (!ov.contentUrl) return null;
    // B-roll trả lời cùng câu hỏi bằng `videoWidth/videoHeight` — hộp chọn, tay nắm và trần ngang
    // vì thế ăn đúng một đường với ảnh, không rẽ nhánh ở bốn chỗ gọi.
    if (ov.type === 'video') {
      /* Khoá là `ov.id`, KHÔNG phải `contentUrl` — cùng khoá với `brollCacheRef` (hai nửa của cùng một đoạn
         B-roll không được tranh nhau một thẻ). Đổi khoá cache thì phải đổi CẢ HAI chỗ cùng lượt. */
      const el = brollCacheRef.current.get(ov.id);
      return el && el.videoWidth > 0 ? el.videoWidth / el.videoHeight : null;
    }
    const img = imageCacheRef.current.get(ov.contentUrl);
    return img && img.complete && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : null;
  }, []);
  /**
   * Hộp của mọi overlay ĐANG hiển thị, theo thứ tự vẽ (hệ toạ độ stage = toạ độ canvas, vì canvas
   * phủ `inset-0` đúng khung stage). Đọc qua ref để gọi được từ handler chuột không cần re-render.
   */
  const computeBoxes = useCallback(
    (list: readonly OverlayItem[], frame: Rect, now: number): OverlayBox[] => {
      const out: OverlayBox[] = [];
      if (frame.width <= 0 || frame.height <= 0) return out;
      for (const ov of list) {
        if (!isOverlayVisibleAt(ov, now)) continue;
        const b = overlayBox(ov, frame, (fs) => textWidthOf(ov, fs), imageAspectOf(ov), now - ov.startTime);
        if (b) out.push(b);
      }
      return out;
    },
    [textWidthOf, imageAspectOf],
  );
  /** Toạ độ stage của một sự kiện chuột — stage box là `currentTarget`/ref, không cần canvas. */
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const stagePoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const el = stageBoxRef.current;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return null;
    /* Divide by uiZoomOf because clientX/rect are ZOOMED coordinates while computeBoxes/frameRect work in
       the stage's LAYOUT pixels (§P-5 of `docs/BAY-CHUNG.md`) — without it, at 80% the pointer
       reaches only 0.8×S: overlays near the right/bottom edge can NEVER be hit («clicking the text does
       nothing») and dragged text lags behind the cursor. Same pattern as beginPointerDrag (Timeline)
       and the SegmentCard blade; uiZoomOf returns 1 while the stage is unmeasured (offsetWidth ≤ 0),
       so no extra guard is needed. */
    const z = uiZoomOf(el);
    return { x: (clientX - box.left) / z, y: (clientY - box.top) / z };
  };

  /**
   * Which overlays a clip actually claims.
   *
   * Only these are burned in — `resolveClipAddIns` builds its list from `segment.overlayIds` — so an
   * overlay that lost its clip (an undo, a deleted clip, one dropped onto a gap) must not be painted as if
   * it ships.
   */
  const attachedOverlayIds = useMemo(
    () => new Set(segments.flatMap((seg) => seg.overlayIds ?? [])),
    [segments],
  );
  const attachedRef = useRef(attachedOverlayIds);

  /**
   * Cửa sổ [start, end) của các clip SẼ ĐƯỢC GHI RA FILE — nửa thứ hai của câu «overlay này có ship không».
   * Gắn-vào-đâu-đó thôi chưa đủ: exporter nung theo GIAO NHAU, nên tại giây `now` overlay chỉ vào file khi
   * `now` đang nằm trên một clip xuất được. Chỉ kiểm `attachedRef` thì overlay phủ full timeline vẽ alpha 1
   * suốt cả khoảng dù export chỉ nung phần giao — preview nói dối export (vi phạm A-1).
   */
  const exportWindows = useMemo(() => exportWindowsOf(segments), [segments]);
  const exportWindowsRef = useRef(exportWindows);

  /**
   * PHỤ ĐỀ TRÊN KHUNG XEM TRƯỚC — vẽ bằng CÙNG hình học mà `sinhAss` khai cho libass
   * (`services/phuDeSanKhau.ts` giữ phép quy đổi và ba chỗ nó không khớp tuyệt đối), để biết một dòng thoại
   * nằm đúng chỗ mà không phải render.
   *
   * Đi qua một mảng dựng sẵn chứ không quét `segments` trong vòng vẽ: vòng ấy chạy ở nhịp màn hình, còn cut
   * list chỉ đổi khi có người sửa. Cùng nếp `exportWindows` ngay trên — và cùng bộ lọc «clip có thật sự được
   * ghi ra file không», nên preview không vẽ chữ cho một clip bỏ tick.
   */
  const khoiPhuDe = useMemo(() => khoiPhuDeXuatDuoc(segments), [segments]);
  const khoiPhuDeRef = useRef(khoiPhuDe);
  const kieuPhuDeDuAn = useStore(s => s.cutSettings.phuDeKieu);
  useEffect(() => { wakeDrawRef.current(); }, [kieuPhuDeDuAn]);

  // Mỗi effect ghi ref cũng là một nguồn «có gì đổi» của vòng vẽ — ghi xong thì đánh thức.
  // Lúc vòng đang chạy (playing) cú gọi là no-op rẻ tiền, nên không cần phân biệt.
  useEffect(() => {
    attachedRef.current = attachedOverlayIds;
    wakeDrawRef.current();
  }, [attachedOverlayIds]);
  useEffect(() => {
    exportWindowsRef.current = exportWindows;
    wakeDrawRef.current();
  }, [exportWindows]);
  useEffect(() => {
    khoiPhuDeRef.current = khoiPhuDe;
    wakeDrawRef.current();
  }, [khoiPhuDe]);

  useEffect(() => {
    moiNoiRef.current = moiNoiXemThu;
    wakeDrawRef.current();
  }, [moiNoiXemThu]);

  /* `lopHienThi` CHỨ KHÔNG PHẢI `overlays`. `lopHienThi = lopPhuHienThi(overlays, tracks)`: tắt công tắc ẩn
     của một HÀNG lớp phủ đổi `tracks` mà KHÔNG đụng `overlays`, nên ghi theo `[overlays]` thì ô ref giữ
     danh sách cũ — vòng vẽ và hit-test tiếp tục kể chuyện hàng đã ẩn. `check:lint` (exhaustive-deps) canh
     chỗ này; một phép regex trên mã nguồn thì không canh được — nó đo dòng chữ có mặt, không đo cái chạy. */
  useEffect(() => {
    overlaysRef.current = lopHienThi;
    wakeDrawRef.current();
  }, [lopHienThi]);
  // Fade hình đọc `segmentsRef` (đã ghi ở effect riêng phía trên) — chỉ cần đánh thức vòng vẽ để
  // kéo số giây fade lúc PAUSE thấy ngay, không đợi tới lần đổi state kế.
  useEffect(() => {
    wakeDrawRef.current();
  }, [segments]);
  useEffect(() => {
    timeRef.current = currentTime;
    wakeDrawRef.current();
  }, [currentTime]);
  useEffect(() => {
    frameRectRef.current = frameRect;
    wakeDrawRef.current();
  }, [frameRect]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
    wakeDrawRef.current();
  }, [isPlaying]);

  const hasOverlays = overlays.length > 0;
  /* VÒNG VẼ PHẢI CHẠY CHO CẢ PHỤ ĐỀ, không riêng overlay: băng chỉ có phụ đề (không overlay nào) là ca phổ
     biến, và tắt vòng khi không có overlay là chữ không bao giờ hiện dù mọi phép vẽ bên dưới đều đúng. */
  /* FADE HÌNH cũng là một thứ để vẽ: lớp phủ đen theo dốc của clip dưới đầu phát. */
  const coFadeHinh = segments.some(hinhCoFade);
  /* MẶT NẠ cũng là một thứ để vẽ — và nó là thứ DUY NHẤT trong nhóm này xoá pixel đi thay vì thêm pixel
     vào, nên quên nó ở đây là khung xem nói dối theo chiều nguy hiểm nhất: người dựng thấy nguyên khung hình
     rồi mở file ra thấy một cái elip. */
  const coMatNa = segments.some((s) => matNaCuaClip(s.matNa) !== null);
  const mauBrollRef = useRef<MauBroll | null>(null);
  useEffect(() => {
    if (!mauBrollChung) mauBrollChung = new MauBroll(() => storeNotice('warn', 'B-roll colour preview is unavailable. Check the LUT and retry.'));
    mauBrollRef.current = mauBrollChung;
    return () => { mauBrollRef.current = null; }; // không `huy()`: context sống qua unmount
  }, []);

  /* Có mối nối nào MÀN VẼ LẠI ĐƯỢC không — thiếu vế này thì một dự án chỉ có chuyển cảnh (không
     lớp phủ, không phụ đề, không fade, không mặt nạ) sẽ không dựng canvas nào và tấm màn không
     bao giờ được vẽ. Cùng bẫy mà `coMatNa` đã phải vá một lần. */
  const coManChuyenCanh = moiNoiXemThu.some(
    (mn) => mn.kieu !== null && mn.giayChuyenCanh > 0 && xemThuDuoc(mn.kieu),
  );
  const coGiDeVe = hasOverlays || khoiPhuDe.length > 0 || coFadeHinh || coMatNa || coManChuyenCanh;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    /*
     * ĐỒNG BỘ BỘ ĐỆM VỚI HỘP CSS THẬT — trả `false` khi hộp CHƯA CÓ CỠ.
     *
     * Assigning width/height reallocates and clears the backing store, so only do it when the size really
     * changed — not 60 times a second on projects with no overlays at all.
     *
     * ═══ VẾ «0 ⇒ KHÔNG VẼ» ═══
     * Hộp chưa có cỡ mà vẫn vẽ (`Math.max(1, …)`) là vẽ overlay bằng toạ độ của `frameRect` (253×450) vào một
     * tấm 1×1 rồi NGỦ; CSS kéo tấm ấy phình ra 253×450: khung chọn (DOM) đúng chỗ, nội dung bên trong xé
     * mảnh/nhân đôi (mục V của `check:cut:stage` đo trong jsdom). Hộp 0 KHÔNG phải lỗi — đó là một khung hình
     * mà stage chưa đo xong (vừa quay lại workspace) hay đang trong 150 ms `transition-all` của khung. Câu trả
     * lời đúng là ĐỪNG VẼ và giữ nguyên tấm cũ.
     */
    const matNaLop = new VeMatNaLop();
    // HM-FC-24: mặt nạ TỰ DO của clip tô CHÍNH tấm che của đường xuất (components/veCheTuDo.ts).
    const cheTuDo = new VeCheTuDo();
    // HM-AI-27: mặt nạ NGƯỜI tô CHÍNH chuỗi PNG của đường xuất; ảnh về trễ thì đánh thức vòng vẽ.
    const cheNguoi = new VeCheNguoi(() => wakeDrawRef.current());
    /* HM-FC-11: lớp có chế độ hoà trộn vẽ lên tầng canvas riêng mang `mix-blend-mode` (components/tangHoaTron.ts).
       Không lớp nào có chế độ ⇒ mọi ngòi là `ctx` và không một canvas nào được tạo. */
    const tang = new TangHoaTron(() => hopTangRef.current);

    const sizeToBox = (): boolean => {
      const w = Math.round(canvas.clientWidth);
      const h = Math.round(canvas.clientHeight);
      if (w <= 0 || h <= 0) return false;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return true;
    };

    // Không có gì để vẽ: xoá một lần rồi thôi, không hẹn một rAF nào.
    if (!coGiDeVe) {
      if (sizeToBox()) ctx.clearRect(0, 0, canvas.width, canvas.height);
      textMetricsRef.current.clear();
      // Không còn lớp phủ nào ⇒ không còn câu nào để nói về B-roll hỏng.
      if (brollHongKhoaRef.current !== '') {
        brollHongKhoaRef.current = '';
        setBrollHong([]);
      }
      return;
    }

    let animFrameId = 0;
    /*
     * `treo` = vòng vẽ đang NGỦ: không có rAF nào hẹn, chờ wakeDrawRef đánh thức. Chỉ ngủ khi PAUSE — lúc đó
     * mọi input (timeRef, overlaysRef, frameRectRef, attachedRef) đứng yên giữa hai lần wake, nên khung vừa
     * vẽ chính là khung đúng của trạng thái hiện tại; khi đang phát thì thời gian tự trôi và vòng tự hẹn.
     * Wake khi đã thức là no-op nên không có cửa hẹn đúp.
     */
    let treo = false;
    /**
     * KHỔ BỘ ĐỆM CỦA LƯỢT VẼ TRƯỚC — cái phanh thứ hai của bệnh «xé mảnh», độc lập với ResizeObserver bên dưới.
     *
     * Hộp của canvas đổi cỡ MÀ KHÔNG QUA MỘT STATE REACT NÀO trong suốt 150 ms `transition-all` của khung hình
     * (class ở JSX cuối file): React đã có số cuối cùng ngay lập tức, nên `frameRect` chỉ đánh thức đúng MỘT
     * lượt vẽ — lượt ấy rơi vào giữa transition, đo một hộp dở dang, vẽ vào đó rồi ngủ. Nên: lượt nào thấy khổ
     * vừa đổi thì KHÔNG ngủ, hẹn thêm đúng một khung. Chuỗi ấy tự tắt khi cỡ thôi chạy, và nó cứu cả trường
     * hợp webview không phát ResizeObserver (xem khối «MEASURED AFTER EVERY COMMIT»).
     */
    let khoDaVe = { w: 0, h: 0 };
    /**
     * Số khung còn được phép CHỜ hộp CSS hiện ra, khi React đã có cỡ mà hộp thật thì chưa.
     *
     * Đây là hai đồng hồ khác nhau và bệnh nằm đúng ở khoảng lệch: `canvasDim` nhảy tới số cuối
     * NGAY trong một commit, còn hộp thật bò tới đó trong 150 ms `transition-all`. Cú đánh thức
     * duy nhất (`frameRect` đổi) rơi vào lúc hộp còn 0 ⇒ không vẽ được gì; sau đó không state
     * nào đổi nữa, và nếu ngủ luôn thì khung xem đứng TRẮNG cho tới cú bấm kế — cùng một bệnh
     * với «xé mảnh», chỉ khác mặt. ResizeObserver bên dưới là ngả sạch nhất, nhưng chính file
     * này đã ghi lại lần một webview KHÔNG phát RO nào trong khi hộp đi từ 139 lên 340 px.
     *
     * Nên: chờ có TRẦN. 120 khung ≈ 2 giây — thừa cho một transition 150 ms, và hết trần thì
     * ngủ chứ không quay không tải cả phiên (`check:pin` đếm rAF treo lúc app rảnh). Chờ CHỈ khi
     * React tin là có cỡ: pane bị kéo sập thật thì `frameRect` cũng 0, và lúc ấy ngủ là đúng.
     */
    const TRAN_CHO_HOP = 120;
    let choHop = 0;

    const draw = () => {
      animFrameId = 0;
      if (!sizeToBox()) {
        const mongDoiCoCo = frameRectRef.current.width > 0 && frameRectRef.current.height > 0;
        if (mongDoiCoCo && choHop < TRAN_CHO_HOP) {
          choHop += 1;
          animFrameId = requestAnimationFrame(draw);
          return;
        }
        /* Hộp thật sự không có chỗ (pane kéo sập): giữ nguyên tấm cũ và NGỦ. `frameRect` rời 0
           hay ResizeObserver báo hộp đổi cỡ là hai ngả gọi dậy. */
        treo = true;
        return;
      }
      choHop = 0;
      const doiKho = canvas.width !== khoDaVe.w || canvas.height !== khoDaVe.h;
      khoDaVe = { w: canvas.width, h: canvas.height };
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let metricsChanged = false;

      const rect = frameRectRef.current;
      const now = timeRef.current;

      ctx.save();
      // Clip to the picture: an overlay that would land on the letterbox is not in the frame.
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.width, rect.height);
      ctx.clip();
      tang.batDau(ctx, rect);

      /* ═══ PHỤ ĐỀ TRƯỚC, OVERLAY SAU — thứ tự này là thứ tự của CHUỖI LỌC ffmpeg ═══
         `setpts → vidstabtransform → lut3d → ass → overlay(chữ · ảnh · B-roll THEO THỨ TỰ MẢNG)` (WS-FAST-CUT-XUAT §1).
         libass luôn đặt phụ đề ở ĐÁY khung còn caption đặt được bất kỳ đâu, nên khi hai thứ chồng nhau thì cái
         người dựng KÉO TAY phải nằm TRÊN cái máy tự đặt. Vẽ phụ đề sau overlay là đảo thứ tự đường render đã chốt. */
      const tai = khoiTaiGiay(khoiPhuDeRef.current, now);
      const cue = tai ? cuePhuDeTaiGiay(tai.khoi.cues, tai.giayTrongClip) : null;
      if (tai && cue) {
        // Mặc định phụ đề của DỰ ÁN (cutSettings.phuDeKieu) — đọc thẳng từ store trong vòng vẽ để
        // preview và bản nung (stagePlanPhuDe) cùng một kiểu hiệu dụng.
        const macDinhDuAn = useStore.getState().cutSettings.phuDeKieu;
        const style = kieuChuPhuDe(tai.khoi.kieu, macDinhDuAn);
        // `ctx.font` phải đặt TRƯỚC khi đo — `measureText` đọc font đang cài trên ctx, mà
        // `hinhHocPhuDe` ngắt dòng bằng chính hàm đo ấy. Cỡ chữ qua `coChuPhuDe` để hai bên
        // không bao giờ đo bằng một cỡ và vẽ bằng cỡ khác.
        ctx.font = fontCssPhuDe(tai.khoi.kieu, rect.height, macDinhDuAn);
        const hh = hinhHocPhuDe(
          { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          cue.chu,
          tai.khoi.kieu,
          style,
          (chuoi) => ctx.measureText(chuoi).width,
          macDinhDuAn,
        );
        if (hh) {
          ctx.save();
          ctx.globalAlpha = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, tai.khoi.kieu).opacity;
          // Dùng cùng kiểu hiệu dụng với libass; phần đệm thuộc hộp nền đã được tính ở hh.
          paintCaption(ctx, {
            lines: hh.lines,
            fontSizePx: hh.fontSizePx,
            strokeWidthPx: hh.strokeWidthPx,
            style,
            box: hh.box,
            padY: hh.padY,
            shadowDepthPx: kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, tai.khoi.kieu).shadowDepth * tiLeKhungPhuDe(rect.height),
            // HM-FC-18: karaoke / hiện dần — cùng `mocTuCue` với `sinhAss`; kiểu 'dong' ⇒ undefined, vẽ như cũ.
            theoTu: veTheoTuPhuDe(cue, hh.lines, tai.giayTrongClip, tai.khoi.kieu, macDinhDuAn) ?? undefined,
          });
          ctx.restore();
        }
      }

      /* ═══ MẶT NẠ CỦA CLIP DƯỚI ĐẦU PHÁT — vẽ TRƯỚC chữ và logo ═══════════════════════════
         Đúng thứ tự chuỗi lọc của đường xuất (`planAddIns`: mặt nạ đứng sau màu, TRƯỚC `ass=` và
         trước vòng overlay), nên chữ và logo nằm TRÊN mặt nạ ở cả hai đầu. Đặt sau vòng overlay
         là preview cắt mất chữ mà file ra thì không — một lời nói dối theo đúng chiều khó thấy.

         Vẽ bằng «lấp phần NGOÀI hình bằng đen» với luật tô `evenodd`, chứ không cắt `clip()`:
         canvas này nằm TRÊN thẻ `<video>`, nên thứ duy nhất nó làm được là ĐÈ đen lên phần bị
         loại — đúng cái đường xuất làm: một khung đen mang alpha «che» phủ lên hình (engine/chuoiMatNa.ts).

         `ctx.filter` cho mép mềm: WebKit có, nhưng nếu một ngày nào đó không có thì mặt nạ vẫn
         vẽ ra đúng hình học, chỉ mất độ mềm — hỏng mềm còn hơn hỏng hình. */
      /* Hỏi clip SẼ ĐƯỢC GHI trước. `segmentAtTimeline` trả thanh ĐẦU TIÊN phủ mốc này — tiêu đề nhóm gộp hay
         thanh nguồn nằm trước trong mảng sẽ thắng, chúng không mang `matNa`, và clip có mặt nạ bên dưới xem thử
         KHÔNG có mặt nạ trong khi file xuất CÓ — cùng lẽ lớp màu hỏi `exportableSegmentAt` (gate
         `check:cut:xemtruoc`). */
      const clipMatNa = clipXemThuAt(useStore.getState().segments, now);   // NGUỒN THẬT: mặt nạ tra theo giây nguồn
      const matNa = clipMatNa ? matNaCuaClip(clipMatNa.matNa) : null;
      if (matNa?.hinh === 'tuDo') {
        cheTuDo.ve(ctx, matNa, rect);
      } else if (laMatNaChuoi(matNa?.hinh)) {
        /* Chưa tách xong (không `chuoi`) ⇒ không vẽ gì — đúng như file ra (`planAddIns` coi như vắng). Giây
           NGUỒN qua `giayNguonTaiThuoc` (`WS-FAST-CUT.md` §3.4 luật 4) — cùng đồng hồ mà `dauVaoXuat` dời
           chuỗi theo. «Vật» (HM-AI-15) đi CÙNG nhánh; riêng lúc ĐANG CHẤM clip ấy thì không phủ đen — người dựng
           phải thấy cả khung để chấm (file ra không đổi: chuỗi cũ đã gỡ ngay cú chấm đầu). */
        const dangChamClip = matNa?.hinh === 'vat' && clipMatNa && dangChamRef.current === clipMatNa.id;
        if (clipMatNa && matNa?.chuoi && !dangChamClip) cheNguoi.ve(ctx, matNa, rect, giayNguonTaiThuoc(clipMatNa, now), isPlayingRef.current);
      } else if (matNa) {
        ctx.save();
        const sigma = sigmaFeather(matNa, rect.height);
        if (sigma > 0) ctx.filter = `blur(${sigma.toFixed(1)}px)`;
        ctx.beginPath();
        if (matNa.dao) {
          /* ĐẢO: phần bị bỏ là phần TRONG hình — tô kín chính nó, không cần hình chữ nhật ngoài
             và không cần `evenodd`. Đây là chỗ `dao` được xử, chứ không phải trong `veHinhMatNa`:
             với luật `evenodd`, «đảo» là BỎ đường bao ngoài đi, không phải vẽ một đường khác. */
          veHinhMatNa(ctx, matNa, rect);
          ctx.fillStyle = '#000';
          ctx.fill();
        } else {
          // Hình chữ nhật NGOÀI nới rộng theo bán kính mờ, để mép mờ không hở một viền sáng ở rìa.
          const no = sigma > 0 ? sigma * 3 : 0;
          ctx.rect(rect.x - no, rect.y - no, rect.width + no * 2, rect.height + no * 2);
          veHinhMatNa(ctx, matNa, rect);
          ctx.fillStyle = '#000';
          ctx.fill('evenodd');
        }
        ctx.restore();
      }

      /* ═══ THẺ B-ROLL PHẢI ĐƯỢC DỪNG KHI ĐẦU PHÁT ĐI QUA ĐUÔI LỚP PHỦ ════════════════════════════
         Vòng dưới `continue` ngay khi lớp phủ ra khỏi cửa sổ, nên nhánh vẽ B-roll — nơi duy nhất gọi
         `el.pause()` — không chạy nữa: thẻ <video> ẩn CỨ PHÁT TIẾP tới hết file, giải mã một luồng 4K mà không
         ai nhìn (tiến trình rò trong webview). Quét ở đây, TRƯỚC vòng vẽ, vì đây là chỗ duy nhất biết «lớp nào
         đang ngoài cửa sổ». */
      for (const [idLop, el] of brollCacheRef.current) {
        if (el.paused) continue;
        const lop = overlaysRef.current.find((o) => o.id === idLop);
        if (!lop || now < lop.startTime || now > lop.startTime + lop.duration) el.pause();
      }

      /* Sổ của ĐÚNG KHUNG NÀY: tên những đoạn B-roll mà webview từ chối giải mã và vì thế không
         có một pixel nào trên sân khấu. Dựng lại mỗi khung thay vì nhớ trong một `Set` sống lâu —
         đổi file cho lớp phủ là `el.error` tự về null, nên cái sổ không bao giờ kẹt một câu cũ. */
      const brollHongNay: string[] = [];

      /* THỨ TỰ CHỒNG = thứ tự mảng, qua CÙNG hàm mà đường xuất và con dấu đọc (`core/thuTuLop.ts`):
         lớp sau vẽ sau, đè lên. Nhớ theo tham chiếu ⇒ mỗi khung chỉ một lượt tra WeakMap. */
      for (const ov of thuTuLopPhu(overlaysRef.current)) {
        const ovEnd = ov.startTime + ov.duration;
        if (now < ov.startTime || now > ovEnd) continue;
        /* NGÒI CỦA LỚP NÀY (HM-FC-11): `ctx` trong thân vòng là tầng mà lớp thuộc về — canvas lớp phủ, hay
           một tầng `mix-blend-mode` khi lớp có chế độ hoà trộn (`hoaTronCua`, cùng hàm đường xuất đọc). */
        const ctx = tang.choLop(hoaTronCua(ov));

        ctx.save();
        // An unattached overlay is drawn faint, because it is not going into any file. Silently painting it
        // at full strength is the preview asserting something the export will not do — and the timeline's
        // amber «No clip» chip (`t('No clip')`) is the place to fix it.
        // Vế thứ hai: `now` phải nằm trên một clip xuất được, vì exporter nung theo GIAO NHAU. Overlay phủ qua
        // khe trống giữa hai clip mờ đi đúng ở đoạn khe: những giây không có mặt trong file ra nào.
        const willShip =
          attachedRef.current.has(ov.id) && isInsideExportWindows(exportWindowsRef.current, now);
        /* ĐƯỜNG CONG: bốn con số dưới đây hỏi `giaTriKenh` thay vì đọc thẳng trường tĩnh. Kênh vắng/phẳng ⇒ trả
           về đúng trường tĩnh ấy, nên một lớp phủ chưa ai đặt mốc vẽ ra KHÔNG khác một pixel. `tCong` tính từ ĐẦU
           LỚP PHỦ — cùng gốc với mốc. */
        const tCong = now - ov.startTime;
        // Kẹp [0, 1] (HM-FC-09): «nảy» vượt 1 ⇒ canvas BỎ QUA giá trị ngoài dải và giữ alpha của lớp vẽ trước.
        ctx.globalAlpha = Math.min(1, Math.max(0, giaTriKenh(ov.duongCong, 'mo', tCong, ov.opacity ?? 1))) * (willShip ? 1 : 0.35);

        const posX = rect.x + (giaTriKenh(ov.duongCong, 'x', tCong, ov.positionX) / 100) * rect.width;
        const posY = rect.y + (giaTriKenh(ov.duongCong, 'y', tCong, ov.positionY) / 100) * rect.height;

        // XOAY: xoay hệ toạ độ quanh TÂM overlay rồi vẽ như thường. Mọi hình học bên dưới vì thế vẫn sống
        // trong hệ CHƯA XOAY — đúng hệ mà overlayBox/hit-test/tay nắm và rasteriser dùng, nên thêm góc xoay
        // không đẻ ra công thức thứ hai ở bất cứ đâu.
        const rotationDeg = giaTriKenh(ov.duongCong, 'xoay', tCong, rotationOf(ov));
        if (rotationDeg !== 0) {
          ctx.translate(posX, posY);
          ctx.rotate((rotationDeg * Math.PI) / 180);
          ctx.translate(-posX, -posY);
        }

        if (ov.type === 'text') {
          /* CHỮ CHƯA GÕ VẪN PHẢI THẤY: lớp chữ mới tạo có `text` rỗng (không nung chữ mặc định vào file), nhưng một
             lớp vô hình trên stage là lớp không bấm được, không kéo được. Vẽ placeholder `t('Enter text')` mờ một
             nửa — cùng chuỗi với ô Nội dung — để người dùng thấy CHỖ của nó; exporter không bao giờ thấy chuỗi này
             (nó đọc `ov.text`). */
          const chu = chuStageCua(ov);
          if (!ov.text) ctx.globalAlpha *= 0.5;
          // Cùng công thức `stageFontSize` mà khung chọn/hit-test dùng — một nguồn sự thật.
          const fontSize = stageFontSize(ov, rect);
          // Màu chữ / pill / họ chữ qua cùng hai hàm mà textRender.ts dùng cho PNG.
          const style = captionStyleOf(ov);
          ctx.font = captionFontCss(fontSize, style.fontFamily);

          /* Caption nhiều dòng vẽ TỪNG DÒNG như exporter (textRender.ts) — canvas `fillText` một cú sẽ đổi \n
             thành khoảng trắng, preview một dòng / file ra hai dòng. Đệm + góc bo theo tỉ lệ cỡ chữ, cùng ba hằng
             của overlayStage. */
          /* HỘP CHỮ (HM-FC-19): dòng + bề rộng vùng chữ từ `boTriChuStage` — CÙNG bố trí mà khung chọn và
             tấm PNG của file ra dùng (nhớ theo nội dung ⇒ không đo lại mỗi khung). Không hộp ⇒ `null` ⇒ cũ. */
          const boTri = boTriChuStage(ov);
          const lines = boTri ? boTri.dong : captionLines(chu);
          const widest = boTri
            ? boTri.rongNoiDung * (rect.height / REFERENCE_FRAME_HEIGHT)
            : lines.reduce((m, line) => Math.max(m, ctx.measureText(line).width), 0);
          // Viền/bóng nới hộp ra đúng bằng `captionInkBleed` — cùng số rasteriser
          // cấp thêm cho PNG, nên khung chọn trên stage bằng đúng tấm PNG sẽ đè lên khung hình.
          const strokeWidthPx = scaledStrokeWidth(style.strokeWidth, rect.height / REFERENCE_FRAME_HEIGHT);
          const { padX, padY } = captionPad(fontSize, captionInkBleed(fontSize, strokeWidthPx, style.shadow));
          const blockH = captionBlockHeight(fontSize, lines.length);

          // Góp số đo thật cho hình học DOM (xem textMetricsRef). Chỉ báo đổi khi lệch thật
          // (>0,5%) để không ép khung chọn render lại mỗi khung phát.
          if (fontSize > 0) {
            const ratio = widest / fontSize;
            const prev = textMetricsRef.current.get(ov.id);
            if (!prev || prev.text !== chu || Math.abs(prev.ratio - ratio) > ratio * 0.005) {
              textMetricsRef.current.set(ov.id, { ratio, text: chu });
              metricsChanged = true;
            }
          }

          /* CỠ ĐỘNG (HM-FC-33): chữ vẽ ở cỡ ĐỈNH (`stageFontSize`) rồi thu quanh tâm — đúng phép ffmpeg
             làm với tấm PNG vẽ ở đỉnh, nên viền (không tỉ lệ theo cỡ) mảnh đi cùng hệ số ở cả hai đầu. */
          const heSoCo = heSoCoChu(ov, tCong);
          if (heSoCo !== 1) {
            ctx.translate(posX, posY);
            ctx.scale(heSoCo, heSoCo);
            ctx.translate(-posX, -posY);
          }
          // MỘT ngòi bút với rasteriser: pill, viền, bóng, canh lề đều do `paintCaption` vẽ
          // (components/captionPaint.ts). Preview và PNG không còn hai đoạn mã vẽ chép tay.
          matNaLop.ve(ctx, ov.matNa, { x: posX - widest / 2 - padX, y: posY - blockH / 2 - padY, w: widest + padX * 2, h: blockH + padY * 2 }, (c) =>
          paintCaption(c, {
            lines,
            fontSizePx: fontSize,
            strokeWidthPx,
            style,
            box: {
              x: posX - widest / 2 - padX,
              y: posY - blockH / 2 - padY,
              w: widest + padX * 2,
              h: blockH + padY * 2,
            },
            padY,
            ...(boTri ? { beRongNoiDung: widest } : {}),
          }));
        } else if (ov.type === 'image' && ov.contentUrl) {
          let img = imageCacheRef.current.get(ov.contentUrl);
          if (!img) {
            img = new Image();
            // Khi PAUSE vòng vẽ ngủ ngay sau khung này — ảnh nạp xong phải tự gọi dậy, không
            // thì logo chỉ hiện ra ở lần đổi state kế tiếp. Bản cũ không cần vì rAF quét mãi.
            img.onload = ganNhanDaGiaiMa(img, () => wakeDrawRef.current());
            img.src = ov.contentUrl;
            imageCacheRef.current.set(ov.contentUrl, img);
          }
          if (anhSanSangVe(img)) {
            // 18% of the picture height by default, never wider than the width ceiling. `heightPercent` is
            // per-overlay (the Inspector writes it) and the export reads the SAME field through resolveClipAddIns →
            // overlayScaleFilter, so sizing here is sizing in the output file. The percentage is read over time
            // (`duongCong`); the width clamp lives in `kichThuocKhungHinh`, shared by both ends.
            const { w: targetW, h: targetH } = kichThuocKhungHinh(
              giaTriKenh(ov.duongCong, 'co', tCong, ov.heightPercent ?? OVERLAY_HEIGHT_PERCENT),
              ov.luatCo,
              rect.width,
              rect.height,
              img.naturalWidth / img.naturalHeight,
              laCoDong(ov),
            );
            const box = { x: posX - targetW / 2, y: posY - targetH / 2, w: targetW, h: targetH };
            matNaLop.ve(ctx, ov.matNa, box, (c) => c.drawImage(img!, box.x, box.y, box.w, box.h));
          }
        } else if (ov.type === 'video' && ov.contentUrl) {
          /* ═══ B-ROLL ═════════════════════════════════════════════════════════════════════════════
             Cùng hai luật cỡ với ảnh (18 % cao, trần ngang theo đời luật) — cố ý dùng lại nguyên khối bên trên chứ
             không viết công thức thứ hai, vì exporter cũng chỉ có MỘT (`overlayScaleFilter`).

             KHÁC ẢNH Ở CHỖ NÓ CÓ ĐỒNG HỒ, nên mỗi khung phải hỏi «thẻ này đang đứng đúng giây chưa». Hai chế độ,
             hai ngưỡng:

               ĐANG PHÁT  — thả cho thẻ tự chạy, chỉ tua khi lệch quá 250 ms. Tua mỗi khung là ép WebKit dựng lại
                            bộ giải mã 60 lần/giây: khung xem trước giật thành slideshow, mà nguyên nhân không hiện
                            ra ở bất cứ log nào.
               ĐANG DỪNG  — tua theo đích mới nhất, chờ cú seek trước giải mã xong và để `onseeked` đánh thức vòng
                            vẽ. Đứng yên thì độ chính xác mới là thứ đáng tiền. */
          const el = theBrollCho(brollCacheRef.current, ov.id, ov.contentUrl, () => wakeDrawRef.current());
          const dich = giayTrongBroll(ov, now);
          if (el.playbackRate !== rateCuaClip(ov)) el.playbackRate = rateCuaClip(ov);
          /* TIẾNG CỦA B-ROLL (HM-FC-27): thẻ câm trừ khi lớp bật tiếng — cùng cửa «vào file» (`willShip`) và loa
             tổng với file ra / bed nhạc (`amLuongXemThuBroll`). Ghi chỉ khi đổi: lớp câm (mọi lớp cũ) không chạm
             thẻ một lần nào. Giữ cao độ theo tốc độ riêng của lớp, cùng chọn lựa `atempo`/`asetrate` của file. */
          const loaTong = muteInputsRef.current;
          const amBroll = amLuongXemThuBroll(
            ov,
            // Cùng hai số `AudioBed` nhận (`masterVolume` / `masterMuted`) — một loa tổng cho mọi tiếng xem thử.
            { volume: loaTong.volume, muted: loaTong.isMuted || loaTong.volume === 0 },
            willShip,
          );
          if (el.muted !== (amBroll <= 0)) el.muted = amBroll <= 0;
          if (amBroll > 0) {
            if (Math.abs(el.volume - amBroll) > 1e-3) el.volume = amBroll;
            const giuCaoDo = ov.tocDo?.giuCaoDo !== false;
            if (el.preservesPitch !== giuCaoDo) el.preservesPitch = giuCaoDo;
          }
          if (brollHongGiaiMa(el)) {
            /* WEBVIEW TỪ CHỐI VỎ NÀY — ghi tên vào sổ của khung này rồi ĐI TIẾP, không vẽ, không tua, không
               `play()`: tua một thẻ đã `error` là 60 lần/giây gọi vào một bộ giải mã không tồn tại. Nói ra thì ở
               ngoài canvas — nhãn `data-broll-chua-ve` dưới mép sân khấu, đúng khuôn `chuyenCanhChuaVe` cho «thứ
               file ra CÓ mà khung xem chưa vẽ được». Vẽ một khung gạch chéo lên sân khấu là ĐẺ PIXEL MỚI cho một
               thứ không có trong file ra. */
            brollHongNay.push(ov.text?.trim() || '');
          } else if (isPlayingRef.current) {
            if (Math.abs(el.currentTime - dich) > 0.25) el.currentTime = dich;
            if (el.paused) void el.play().catch(() => {});
          } else {
            if (!el.paused) el.pause();
            // onseeked nhận đích mới nhất từ timeRef. Không huỷ decoder mỗi mousemove.
            if (!el.seeking && Math.abs(el.currentTime - dich) > 0.01) el.currentTime = dich;
          }

          if (brollSanSangVe(el)) {
            // CỠ ĐỘNG: phần trăm đọc THEO GIỜ; phép kẹp trần ngang nằm trong `kichThuocKhungHinh`.
            const { w: targetW, h: targetH } = kichThuocKhungHinh(
              giaTriKenh(ov.duongCong, 'co', tCong, ov.heightPercent ?? OVERLAY_HEIGHT_PERCENT),
              ov.luatCo,
              rect.width,
              rect.height,
              el.videoWidth / el.videoHeight,
              laCoDong(ov),
            );
            const hinhBroll = mauBrollRef.current?.ve(el, ov, () => wakeDrawRef.current()) ?? el;
            const box = { x: posX - targetW / 2, y: posY - targetH / 2, w: targetW, h: targetH };
            matNaLop.ve(ctx, ov.matNa, box, (c) => c.drawImage(hinhBroll, box.x, box.y, box.w, box.h));
          }
        }
        ctx.restore();
      }

      /* Fade hình + màn chuyển cảnh vẽ lên tầng Normal TRÊN CÙNG (HM-FC-11): nằm trên cả lớp hoà trộn, đúng
         chỗ `fade=`/`xfade` đứng sau mọi `overlay` trong chuỗi lọc. Không lớp hoà trộn nào ⇒ chính `ctx`. */
      { const ctx = tang.choDuoi();
      /* FADE HÌNH — SAU CÙNG, đè lên cả chữ lẫn logo: đúng chỗ `fade=` đứng trong chuỗi lọc (cuối nhánh
         hình, sau overlay), nên chữ và logo tối theo hình ở preview cũng như ở file ra. Chỉ clip dưới đầu
         phát; `doToiFadeHinh` là cùng dốc tuyến tính, cùng phép kẹp với `planAddIns`. */
      const clipFade = segmentAtTimeline(segmentsRef.current, now);
      const doToi = clipFade ? doToiFadeHinh(clipFade, now - clipFade.timelineStart) : 0;
      if (doToi > 0) {
        ctx.save();
        ctx.globalAlpha = doToi;
        ctx.fillStyle = '#000';
        ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
        ctx.restore();
      }

      /* ═══ XEM THỬ CHUYỂN CẢNH ═══════════════════════════════════════════════════════════════
         Khung xem không được NHẢY THẲNG từ mảnh A sang mảnh B khi file ra hoà tan.

         CHỈ MỘT `fillRect`: `fadeblack`/`fadewhite` KHÔNG BAO GIỜ trộn hai hình (giải trọng số từ file ffmpeg
         thật — xem `manChuyenCanhTai`). Nên không cần khe <video> thứ ba, không một cú seek nào, không đụng
         vòng phát. Cú đổi khe A→B của player rơi đúng vào khung màn ĐỤC (P = 0,20), nên cái khựng của mối
         nối bị che.

         SAU fade hình, cố ý: fade là thuộc tính của MỘT clip, chuyển cảnh là thuộc tính của MỐI NỐI giữa hai
         clip — và trong file ra `xfade` cũng chạy sau khi hai mảnh đã được cắt xong.

         Bốn kiểu còn lại (`fade` hoà tan · `dissolve` ngưỡng từng pixel · `wipe*` · `slide*`) đòi HÌNH B,
         thứ khung xem chưa có. Chúng KHÔNG được vẽ sai — chúng được NÓI RA bằng một nhãn ngoài canvas
         (`chuyenCanhChuaVe`). */
      for (const mn of moiNoiRef.current) {
        if (!mn.kieu || mn.giayChuyenCanh <= 0) continue;
        const batDau = mn.giay - mn.giayChuyenCanh;
        if (now < batDau || now > mn.giay) continue;
        const man = manChuyenCanhTai(mn.kieu, (now - batDau) / mn.giayChuyenCanh);
        if (!man || man.doDuc <= 0) continue;
        ctx.save();
        ctx.globalAlpha = man.doDuc;
        ctx.fillStyle = man.mau;
        ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
        ctx.restore();
      }
      }

      ctx.restore();
      tang.ket();
      /* MỘT phép so chuỗi mỗi khung, setState CHỈ khi danh sách đổi — cùng phanh với
         `metricsChanged` ngay dưới. Không có phanh này thì mỗi khung là một setState và cả cây
         React render 60 lần/giây chỉ để nói một câu không đổi. */
      const khoaHong = brollHongNay.join('\n');
      if (khoaHong !== brollHongKhoaRef.current) {
        brollHongKhoaRef.current = khoaHong;
        setBrollHong(brollHongNay);
      }
      // Số đo chữ mới ⇒ khung chọn DOM cần vẽ lại. setState từ trong rAF, không phải trong
      // render, nên an toàn; và chỉ nổ khi số đo thật sự đổi (xem trên).
      if (metricsChanged) setMeasureTick((n) => n + 1);
      // Đang phát thì tự hẹn khung kế; pause thì NGỦ — wakeDrawRef sẽ gọi dậy khi có gì đổi.
      // `doiKho`: khổ vừa đổi ⇒ chưa được ngủ (xem `khoDaVe`), hẹn thêm một khung để bám theo
      // hết đường `transition-all` của hộp khung hình.
      if (isPlayingRef.current || doiKho) {
        animFrameId = requestAnimationFrame(draw);
      } else {
        treo = true;
      }
    };

    wakeDrawRef.current = () => {
      if (!treo) return; // vòng đang thức — khung kế nó tự đọc ref mới
      treo = false;
      animFrameId = requestAnimationFrame(draw);
    };
    draw();

    /*
     * VÒNG VẼ PHẢI BÁM HỘP CỦA CHÍNH NÓ, KHÔNG CHỈ BÁM STATE.
     *
     * `frameRect`/`canvasDim` là số React TIN rằng hộp sẽ có; hộp THẬT tới đó chậm hơn (150 ms
     * `transition-all`) và có thể đổi mà không một state nào nhúc nhích. Quan sát chính canvas là ngả duy
     * nhất biết được điều đó ngay. Vẽ KHÔNG đổi hộp (bộ đệm khác cỡ CSS: canvas là
     * `absolute inset-0 h-full w-full`), nên không có vòng hồi tiếp nào ở đây.
     */
    const theoDoiHop =
      typeof ResizeObserver === 'function' ? new ResizeObserver(() => wakeDrawRef.current()) : null;
    theoDoiHop?.observe(canvas);

    return () => {
      matNaLop.huy();
      cheTuDo.huy();
      cheNguoi.huy();
      tang.huy();
      cancelAnimationFrame(animFrameId);
      theoDoiHop?.disconnect();
      // Effect chết (đổi nguồn / decode fail / hết overlay) thì cú wake nào tới sau cũng phải
      // rơi vào khoảng không, không được hẹn rAF trên closure đã bị dọn.
      wakeDrawRef.current = () => {};
    };
    // `loadState` is a dependency because the canvas is unmounted on a decode failure: without it
    // the loop would keep drawing into a detached canvas for the rest of the session.
  }, [coGiDeVe, videoUrl, loadState]);

  // ───────────────────────────────────────────────────────────────────────────
  // Khung chọn + tay nắm overlay
  // ───────────────────────────────────────────────────────────────────────────

  /** Đang có cử chỉ overlay (kéo thân/tay nắm) — onMouseDown của stage phải nhường, không pan. */
  const overlayGestureRef = useRef(false);

  /** Hộp của overlay đang chọn, nếu nó đang hiển thị tại playhead — nuôi khung chọn DOM. */
  const selectedBox = useMemo<OverlayBox | null>(() => {
    if (!selectedOverlayId) return null;
    const ov = overlays.find((o) => o.id === selectedOverlayId);
    if (!ov || !isOverlayVisibleAt(ov, currentTime)) return null;
    const boxes = computeBoxes([ov], frameRect, currentTime);
    return boxes[0] ?? null;
    // `measureTick` cố ý nằm trong deps: số đo chữ thật đến từ vòng vẽ (ref), không phải props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlays, selectedOverlayId, frameRect, currentTime, computeBoxes, measureTick]);

  /**
   * ĐANG CẦM MỘT LỚP (kéo thân · kéo tay nắm · xoay) — nuôi bề dày khung, §Q9: khung chọn 1 px,
   * **2 px lúc kéo**. `overlayGestureRef` là ref (không kéo render), nên cần một state song song;
   * nó chỉ đổi ở hai đầu cử chỉ, không đổi theo từng cú move.
   */
  const [dangCam, datDangCam] = useState(false);

  /* HM-FC-05 · ĐƯỜNG GIÓNG khi kéo thân lớp trên khung xem — vẽ bằng REF, không state: cú kéo ghi store mỗi
     move, thêm một setState nữa là thêm một lượt render cả VideoPlayer mỗi pixel. Hai phần tử cố định (một dọc,
     một ngang — `giongKhung` trả tối đa một đường mỗi trục), bật/tắt bằng `style.display`. */
  const giongDocRef = useRef<HTMLDivElement>(null);
  const giongNgangRef = useRef<HTMLDivElement>(null);
  const veGiong = (duong: readonly DuongGiong[]) => {
    const doc = duong.find((d) => d.truc === 'doc');
    const ngang = duong.find((d) => d.truc === 'ngang');
    const elDoc = giongDocRef.current;
    const elNgang = giongNgangRef.current;
    if (elDoc) {
      elDoc.style.display = doc ? 'block' : 'none';
      if (doc) {
        elDoc.style.left = `${doc.viTri}px`;
        elDoc.style.top = `${doc.tu}px`;
        elDoc.style.height = `${Math.max(0, doc.den - doc.tu)}px`;
        elDoc.dataset.nguon = doc.nguon;
      }
    }
    if (elNgang) {
      elNgang.style.display = ngang ? 'block' : 'none';
      if (ngang) {
        elNgang.style.top = `${ngang.viTri}px`;
        elNgang.style.left = `${ngang.tu}px`;
        elNgang.style.width = `${Math.max(0, ngang.den - ngang.tu)}px`;
        elNgang.dataset.nguon = ngang.nguon;
      }
    }
  };

  /* HM-FC-24 · TAY NẮM MẶT NẠ TỰ DO: clip đang mở ở bảng thuộc tính, CHÍNH clip dưới đầu phát (cùng câu
     hỏi `clipXemThuAt` mà canvas tô tấm che), mặt nạ `tuDo`. Lớp phủ đang cầm khung chọn thì nhường nó. */
  const selectedSegmentId = useStore((s) => s.selectedSegmentId);
  /* HM-AI-15 · CHẤM VẬT: cùng câu hỏi «clip đang mở, dưới đầu phát» như tay nắm tự do, cộng chế độ chấm của sổ. */
  const dangChamVat = useTachNguoi((s) => s.dangCham);
  const clipMatNaVat = useMemo(() => {
    if (!selectedSegmentId || dangChamVat !== selectedSegmentId) return null;
    const clip = clipXemThuAt(segments, currentTime);
    if (!clip || clip.id !== selectedSegmentId) return null;
    const m = matNaCuaClip(clip.matNa);
    return m?.hinh === 'vat' ? { clip, matNa: m } : null;
  }, [segments, currentTime, selectedSegmentId, dangChamVat]);
  const clipMatNaTuDo = useMemo(() => {
    if (!selectedSegmentId) return null;
    const clip = clipXemThuAt(segments, currentTime);
    if (!clip || clip.id !== selectedSegmentId) return null;
    const m = matNaCuaClip(clip.matNa);
    return m?.hinh === 'tuDo' ? { id: clip.id, matNa: m } : null;
  }, [segments, currentTime, selectedSegmentId]);

  /**
   * KHUNG BIẾN ĐỔI — hình học của `selectedBox`, NHƯNG chỉ khi cú chọn là CHỦ ĐỘNG.
   *
   * Vừa thêm một lớp thì `selectedOverlayId` đã có (inspector phải mở ra để gõ chữ) mà khung thì CHƯA
   * hiện. Tách ở đây, một chỗ, để mọi thứ vẽ theo khung (viền, tay xoay, 4 tay góc, 4 tay mép) cùng
   * tắt/bật một lượt và không thể lệch nhau.
   */
  /* Lớp đang chọn nằm trên hàng KHOÁ (B-T2) ⇒ không khung biến đổi: tám tay nắm + tay xoay là tám cử chỉ store sẽ từ
     chối — «nút không nên tồn tại». Thước (ổ khoá trên thẻ) và bảng Lớp phủ (lời nhắc) nói vì sao. */
  const lopChonKhoa = useMemo(() => {
    const ov = selectedOverlayId ? overlays.find((o) => o.id === selectedOverlayId) : undefined;
    return !!ov && trackKhoa(tracks, ov.trackId, 'overlay');
  }, [overlays, selectedOverlayId, tracks]);
  const khungChon = khungOverlayHien && !lopChonKhoa ? selectedBox : null;
  /* Đầu phát đang ở trong một mối nối mà khung xem CHƯA vẽ lại được kiểu của nó — tên kiểu ấy,
     hoặc null. Đọc `currentTime` của store (không phải `timeRef`) vì đây là JSX, không phải vòng
     vẽ: nó chỉ đổi khi đầu phát bước qua mép một mối nối, không phải mỗi khung. */
  const chuyenCanhChuaVe = useMemo(() => {
    for (const mn of moiNoiXemThu) {
      if (!mn.kieu || mn.giayChuyenCanh <= 0) continue;
      if (currentTime < mn.giay - mn.giayChuyenCanh || currentTime > mn.giay) continue;
      if (!xemThuDuoc(mn.kieu)) return mn.kieu;
    }
    return null;
  }, [moiNoiXemThu, currentTime]);

  /**
   * KÉO TAY NẮM GÓC/MÉP = ĐỔI CỠ (chữ: fontSize px@720; ảnh: heightPercent % khung).
   * Mặc định GÓC/MÉP ĐỐI DIỆN ĐỨNG YÊN — cỡ và vị trí cùng đổi trong một cú kéo (xem `resizeAnchored`);
   * giữ Shift (hay Alt) thì neo TÂM, positionX/Y không đổi.
   * Hộp và vị trí lấy lúc NẮM, hệ số tính từ con trỏ tuyệt đối — không cộng dồn sai số mỗi move.
   * Live vào store qua updateOverlay, gộp MỘT bước undo bằng transaction; Escape trả về cỡ cũ.
   * Cũng pointer + capture như kéo thân, cùng lý do.
   */
  const beginCornerResize = (
    e: React.PointerEvent<HTMLDivElement>,
    box: OverlayBox,
    handle: ResizeHandle,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const ov = overlaysRef.current.find((o) => o.id === box.id);
    const pt = stagePoint(e.clientX, e.clientY);
    if (!ov || !pt) return;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const startDist = distance(cx, cy, pt.x, pt.y);
    if (!(startDist > 0)) return;
    overlayGestureRef.current = true;
    datDangCam(true);
    const handleEl = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      handleEl.setPointerCapture(pointerId);
    } catch {
      /* xem kéo thân */
    }
    const frameNow = frameRectRef.current;
    /* LÊN ĐỜI LUẬT CỠ Ở CÚ KÉO ĐẦU: lớp đời 1 (trần ngang 35 %) được đưa lên đời 2 từ cỡ NHÌN THẤY, rồi cả
       cú kéo sống trong đời 2 — tay nắm đi thẳng tới cỡ phủ khung thay vì dừng ở trần đời 1. Lớp đã đời 2
       ⇒ `lenDoi2` trả `{}`. */
    const tiLeKhungNow = frameNow.height > 0 ? frameNow.width / frameNow.height : 0;
    const lenDoi = laKhungHinh(ov) ? lenDoi2(ov, coNhinThayDoi1(tiLeKhungNow, imageAspectOf(ov))) : {};
    const ovDoi2 = { ...ov, ...lenDoi };
    /* KÊNH CỠ ĐÃ CÓ MỐC (HM-FC-33): tay nắm ghi vào MỐC dưới đầu phát — cùng luật «một núm hai chế độ»
       của Inspector (`ghiKenh`). Ghi `fontSize`/`heightPercent` lúc ấy là ghi vào trường CHẾT: kéo góc
       mà chữ đang nảy không nhúc nhích. Cỡ gốc của cú kéo vì thế là cỡ ĐANG VẼ tại đầu phát (hộp
       `box` cũng là hộp lúc ấy), không phải trường tĩnh. Kênh chưa có mốc ⇒ nhánh cũ, từng số y nguyên. */
    const tCongKeo = useStore.getState().currentTime - ov.startTime;
    const coQuaMoc = coMoc(ovDoi2.duongCong?.co);
    const coDangVe = coQuaMoc ? giaTriKenh(ovDoi2.duongCong, 'co', tCongKeo, 0) : undefined;
    const startSize = {
      type: ovDoi2.type,
      fontSize: coQuaMoc && ovDoi2.type === 'text' ? coDangVe : ovDoi2.fontSize,
      heightPercent: coQuaMoc && ovDoi2.type !== 'text' ? coDangVe : ovDoi2.heightPercent,
      luatCo: ovDoi2.luatCo,
      duongCong: ovDoi2.duongCong,
      positionX: ovDoi2.positionX,
      positionY: ovDoi2.positionY,
    };
    const startBox = { x: box.x, y: box.y, w: box.w, h: box.h };
    // Ảnh ngang bị trần bề ngang kẹp — tay nắm chỉ được đi tới cỡ còn nhìn thấy.
    const ceiling =
      laKhungHinh(ov) && frameNow.height > 0
        ? imageHeightCeiling(tiLeKhungNow, imageAspectOf(ov), ovDoi2.luatCo, laCoDong(ovDoi2))
        : undefined;
    /* HỘP CHỮ (HM-FC-19): lớp chữ ĐÃ có hộp thì hai tay nắm mép trái/phải đổi BỀ RỘNG HỘP (chữ tự xuống
       dòng lại), không phóng chữ — góc và mép trên/dưới vẫn phóng như cũ. Đệm ngang lấy lúc nắm. */
    const keoHop = ov.type === 'text' && (handle === 'e' || handle === 'w') && boTriChuStage(ov) !== null;
    const padXLucNam = keoHop
      ? (() => {
          const fsNam = stageFontSize(ov, frameNow);
          const kieuNam = captionStyleOf(ov);
          const vien = scaledStrokeWidth(kieuNam.strokeWidth, frameNow.height / REFERENCE_FRAME_HEIGHT);
          return captionPad(fsNam, captionInkBleed(fsNam, vien, kieuNam.shadow)).padX;
        })()
      : 0;
    let started = false;
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const p2 = stagePoint(moveEvent.clientX, moveEvent.clientY);
      if (!p2) return;
      if (keoHop) {
        const patchHop = keoBeRongHop(startBox, frameNow, handle as 'e' | 'w', p2, {
          padXStage: padXLucNam,
          heSoCo: heSoCoChu(ov, tCongKeo),
          anchorCentre: moveEvent.shiftKey || moveEvent.altKey,
          rotationDeg: box.rotationDeg,
        });
        if (!patchHop) return;
        if (!started) {
          started = true;
          beginHistoryTransaction('Resize overlay');
        }
        updateOverlay(ov.id, patchHop);
        return;
      }
      const patch = resizeAnchored(startSize, startBox, frameNow, handle, p2, {
        anchorCentre: moveEvent.shiftKey || moveEvent.altKey,
        startDistance: startDist,
        imageCeiling: ceiling,
        // Overlay đang nghiêng: con trỏ phải được quy về trục CỦA NÓ, không thì kéo mép «phải»
        // của chữ nghiêng 45° lại đo theo trục màn hình (xem `resizeAnchored`).
        rotationDeg: box.rotationDeg,
      });
      if (!patch) return;
      if (!started) {
        started = true;
        beginHistoryTransaction('Resize overlay');
      }
      if (coQuaMoc) {
        const { fontSize: coChuMoi, heightPercent: coHinhMoi, ...conLai } = patch;
        const coMoi = ov.type === 'text' ? coChuMoi : coHinhMoi;
        if (Object.keys(lenDoi).length > 0 || Object.keys(conLai).length > 0) updateOverlay(ov.id, { ...lenDoi, ...conLai });
        if (coMoi !== undefined) useStore.getState().datMoc(ov.id, 'co', tCongKeo, coMoi);
        return;
      }
      updateOverlay(ov.id, { ...lenDoi, ...patch });
    };
    const detach = () => {
      overlayGestureRef.current = false;
      datDangCam(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey, true);
      try {
        handleEl.releasePointerCapture(pointerId);
      } catch {
        /* đã nhả */
      }
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      detach();
      if (started) endHistoryTransaction();
    };
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.stopPropagation();
      detach();
      if (started) cancelHistoryTransaction();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey, true);
  };

  /**
   * KÉO TAY NẮM XOAY = đổi `rotationDeg`.
   *
   * Nút tròn phía trên khung chọn, đúng chỗ Figma/Canva/CapCut để nó — người dựng đã có sẵn phản xạ ấy.
   * Góc cộng DỒN từ góc lúc nắm (`rotationFromDrag`) nên nút không nhảy về dưới ngón tay lúc vừa chạm;
   * giữ Shift ⇒ nấc 15° để bắt 30/45/90 mà không phải nhìn số.
   *
   * Cùng khuôn cử chỉ với kéo thân và kéo tay nắm cỡ: pointer + capture, transaction mở LƯỜI ở cử động
   * đầu (một cú bấm suông không đẻ bước undo rỗng), Escape trả về góc cũ.
   */
  const beginRotate = (e: React.PointerEvent<HTMLDivElement>, box: OverlayBox) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const ov = overlaysRef.current.find((o) => o.id === box.id);
    const pt = stagePoint(e.clientX, e.clientY);
    if (!ov || !pt) return;
    const centre = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const startPointerDeg = angleDeg(centre.x, centre.y, pt.x, pt.y);
    const startRotation = rotationOf(ov);
    overlayGestureRef.current = true;
    datDangCam(true);
    const handleEl = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      handleEl.setPointerCapture(pointerId);
    } catch {
      /* xem kéo thân */
    }
    let started = false;
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const p2 = stagePoint(moveEvent.clientX, moveEvent.clientY);
      if (!p2) return;
      const next = rotationFromDrag(centre, p2, startPointerDeg, startRotation, moveEvent.shiftKey);
      if (!started) {
        started = true;
        beginHistoryTransaction('Rotate overlay');
      }
      updateOverlay(ov.id, { rotationDeg: next });
    };
    const detach = () => {
      overlayGestureRef.current = false;
      datDangCam(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey, true);
      try {
        handleEl.releasePointerCapture(pointerId);
      } catch {
        /* đã nhả */
      }
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      detach();
      if (started) endHistoryTransaction();
    };
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.stopPropagation();
      detach();
      if (started) cancelHistoryTransaction();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey, true);
  };

  // ───────────────────────────────────────────────────────────────────────────
  // Render
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * What the stage says while there is no picture on it yet.
   *
   * It is laid over the element rather than replacing it, because the element is the thing that is
   * loading — unmounting it to show a message would restart the load it is reporting on. The only case
   * with nothing underneath is a source whose playable URL has not come back yet.
   *
   * The empty-source state is deliberately not reused here: it means "no source has been opened", the
   * wrong fact to show an operator who has just opened a file.
   */
  /*
   * ALL FOUR STAGE PANELS ARE `size="sm"`, WHICH IS A BOX SIZE AND NOT A READING SIZE.
   *
   * The display area is the pane's leftovers (55 px tall with a log loaded on a 1280x800 window). At `md`
   * these callouts are 84 px and the stage's `overflow-hidden` slices their rounded ends; `sm` tightens
   * the padding to 12 and leaves the TYPE alone (see `ui/Callout.tsx`).
   */
  const waitingPanel = waitedTooLong ? (
    <Callout tone="warn" size="sm" title={t('Preview unavailable')} className="shadow-resting">
      {t(
        'Preview could not open {name}. Check the source file or use a compatible preview copy.',
        { name: videoName || t('This source') },
      )}
    </Callout>
  ) : (
    <Callout tone="info" size="sm" title={t('Opening preview…')} className="shadow-resting">
      {t('Opening {name}. The first frame appears here in a moment.', {
        name: videoName || t('the master'),
      })}
    </Callout>
  );

  /**
   * Whatever the stage has to SAY instead of showing a picture — drawn over the whole display area, NOT
   * inside the aspect-ratio frame.
   *
   * The frame box is sized to the chosen framing and carries `overflow-hidden`; at the 9:16 default a
   * launch with no source opens a frame 56 px WIDE, which would clip "Press LOAD_VIDEO to open the
   * master" to "Press LOAD_VI". The frame keeps its geometry because the geometry is the point; the words
   * are not part of the picture. Both states get the SAME max width — a box that changes size when the
   * message changes is not information.
   */
  const stageMessage =
    videoUrl && loadState === 'error' ? (
      /* Sentence case như mọi Callout khác của app — không mã lỗi viết hoa. */
      <Callout tone="warn" size="sm" title={t('Preview unavailable')} className="shadow-resting">
        {t(
          'Preview could not open {name}. Check the source file or use a compatible preview copy.',
          { name: videoName || t('This source') },
        )}
      </Callout>
    ) : noiDangCho ? (
      waitingPanel
    ) : !videoUrl ? (
      <div className="studio-video-empty flex max-w-sm items-center gap-3 rounded-card p-3 shadow-flat">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-control bg-brand-tint text-brand-ink [&>svg]:size-4"
        >
          <FileVideo />
        </span>
        <div className="min-w-0">
          <p className="text-label text-ink">{t('No source loaded')}</p>
          <p className="mt-0.5 text-caption text-ink-soft">
            {segments.length > 0
              ? t('Log loaded - press LOAD_VIDEO to preview the master')
              : t('Drop a video here to start editing.')}
          </p>
          {openSource && containerSize.height >= 160 && (
            <Button size="sm" className="pointer-events-auto mt-2" onClick={openSource}>{t('Open video')}</Button>
          )}
        </div>
      </div>
    ) : null;

  /**
   * The same three states in one line, for a stage too short to hold the panel — see the render.
   *
   * Written out beside the panels rather than derived from them, because a panel is a title plus a
   * sentence and squeezing those into a line is an editorial job, not a string operation.
   */
  const stageMessageLine =
    videoUrl && loadState === 'error'
      ? t('Cannot be decoded by the browser preview — the cut still runs FFmpeg')
      : noiDangCho
        ? t('Opening the master…')
        : segments.length > 0
          ? t('Log loaded — press LOAD_VIDEO to preview the master')
          : t('Press LOAD_VIDEO to open the master');

  return (
    <Card
      /*
       * `sm` PADDING AND AN 8px GAP, AND BOTH ARE BOUGHT FOR THE PICTURE.
       *
       * At 1280x800 the player pane is ~286 px and the card's own chrome would otherwise eat about half of
       * it. `sm` (16) and `gap-2` (8) give 20 px back to the stage. The rest of the budget is the
       * timeline/player split in CutWorkspace.tsx — dragging the divider is the control that moves the most.
       */
      padding="sm"
      /*
       * `pt-2` — ĐỈNH THẺ ĐI THEO KHE, KHÔNG THEO LỀ.
       *
       * Thẻ để `p-4` (16) nhưng khe giữa các hàng bên trong là `gap-2` (8), nên hàng công cụ đầu tiên dính 16
       * ở TRÊN mà chỉ 8 ở DƯỚI — lệch gần gấp đôi, mắt bắt được. Nới `gap-4` cho bằng lề thì cân nhưng ăn mất
       * 16 px chiều cao khung hình (ngược khối chú thích trên); hạ riêng lề đỉnh xuống 8 thì cân y hệt mà còn
       * trả lại 8 px cho hình. Lề trái/phải/đáy giữ 16.
       */
      className="relative flex h-full min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden pt-2"
    >
      {/* The music beds, played under the picture. The preview fader and mute apply to them as well
          as to the source, which is what makes checking a mix possible at all. */}
      <AudioBed
        masterVolume={volume}
        masterMuted={isMuted || volume === 0}
        videoRef={videoRef}
        duoiRef={duoiRef}
        giuRef={giuRef}
      />

      {/*
        ONE ROW ABOVE THE PICTURE. Everything here does a job the picture cannot do without; labels for
        controls that already say what they are, read-outs and no-ops do not belong (the stage can be as
        short as 55 px on a 1280x800 laptop, so every row of chrome is taken from the picture).

        All 28 px, one height across the row: a chip is a label and stays 24.
      */}
      <Toolbar grow wrap gap="between" className="shrink-0">
        <Toolbar wrap>
          {/* One control, five segments — each keeps its own handler and tooltip. `text-label` on the track:
              the segments inherit it, so SOURCE gets the caps tracking in one place rather than five. */}
          <SegmentedControl
            size="sm"
            className="text-label"
            value={framing}
            options={FRAMING_OPTIONS.map(({ id, label, Icon }) => ({
              value: id,
              title:
                id === 'source'
                  ? t('Show the file at its real shape')
                  : t('Frame the preview as {label}', { label }),
              onClick: () => setFraming(id),
              label: (
                // 14px glyph, 6px to its label: the pair the table gives for a 24-28px control.
                <span className="inline-flex items-center gap-1.5">
                  <Icon className="size-3.5" />
                  {/* Only SOURCE is a word; the ratios are tokens and stay as they are. */}
                  <span>{id === 'source' ? t('SOURCE') : label}</span>
                </span>
              ),
            }))}
          />

          {/* Fit Mode */}
          <SegmentedControl
            size="sm"
            className="text-label"
            value={fitMode}
            options={[
              { value: 'contain', label: t('CONTAIN'), onClick: () => setFitMode('contain') },
              { value: 'cover', label: t('COVER'), onClick: () => setFitMode('cover') },
            ]}
          />

          {/* Somebody who has just reframed the preview to 9:16 needs to know the export did not change shape
              with it: an InfoDot «?» (keyboard-readable, translated through t(), no 1.5 s `title` delay). */}
          <InfoDot label={t('About framing')}>
            {t('Framing is a viewing aid only — the export keeps the source geometry.')}
          </InfoDot>

          {/* SCOPE-FC: cuối cụm «dụng cụ nhìn» — vị trí cố định (không đứng sau RESET, thứ hiện/ẩn theo zoom). */}
          <Divider orientation="vertical" />
          <NutScopeKhungXem coHinh={!!videoUrl && loadState !== 'error'} />
        </Toolbar>

        <Toolbar wrap>
          {/* Which clip the picture belongs to — a blue chip beside the preview needs no `TAG:` word. Source
              geometry lives on the SOURCE card; the box size is a number the layout picked, not a setting. */}
          {activeSegment ? (
            <Chip tone="blue">{activeSegment.tag}</Chip>
          ) : (
            <span className="text-caption text-ink-soft">{t('Whole timeline')}</span>
          )}

          <Divider orientation="vertical" />

          {/* Canvas Video Scale Controls */}
          <IconButton
            variant="secondary"
            size="sm"
            onClick={() => setVideoScale(videoScale - 0.1)}
            title={t('Zoom the preview out')}
            aria-label={t('Zoom the preview out')}
          >
            <ZoomOut />
          </IconButton>

          {/* Mono and fixed-width so the two buttons either side do not shift as the number grows
              from 90% to 400% — a control that moves under the pointer is the worst jitter. */}
          <span className="min-w-12 text-center text-mono-sm text-ink">
            {Math.round(videoScale * 100)}%
          </span>

          <IconButton
            variant="secondary"
            size="sm"
            onClick={() => setVideoScale(videoScale + 0.1)}
            title={t('Zoom the preview in')}
            aria-label={t('Zoom the preview in')}
          >
            <ZoomIn />
          </IconButton>

          {/* Tested against the RAW store values, not the clamped ones: `offsetX`/`offsetY` are clamped to the
              current overflow, so at 100% they read 0 while the store may still hold a -300 px pan — RESET must
              stay visible, or zooming in again jumps the picture back to a pan nobody asked for. The scale is
              compared with an epsilon because repeated ±0.1 lands 1e-16 off 1. */}
          {(Math.abs(videoScale - 1) > 0.001 || videoOffsetX !== 0 || videoOffsetY !== 0) && (
            <>
              <Divider orientation="vertical" />
              <Button
                variant="ghost"
                size="sm"
                onClick={resetVideoTransform}
                className="text-label"
                title={t('Reset zoom and pan')}
              >
                {t('RESET')}
              </Button>
            </>
          )}
        </Toolbar>
      </Toolbar>

      {/* Source health notice. */}
      {sourceNotice && loadState === 'ready' && (
        <Callout
          role="status"
          tone="warn"
          icon={<TriangleAlert />}
          className="w-full shrink-0"
        >
          {sourceNotice}
        </Callout>
      )}

      {/*
        SÂN KHẤU — MỘT MÀN CHIẾU TỐI, KHÔNG PHẢI MỘT MẢNG GIẤY TRẮNG.

        Khung 9:16 chỉ chiếm một dải hẹp của vùng này (ở 1280×800: 85 px trong 1 204 px bề ngang), nên phần
        không phải bức hình mang `bg-stage` (xem `--color-stage` trong `index.css`) chứ không phải màu trắng
        của thẻ — mắt rơi thẳng vào bức hình, và nền sau khung tối hơn mọi footage nên mép khung tự hiện ra.
        Chỉ MÀU là của lớp này: `p-1` giữ nguyên nên `measureStage` vẫn đọc `rect − 10`.

        `rounded-card` để mảng tối này là một cái LÕM có hình trong thẻ, không phải một dải màu chạy sát
        mép — cùng bán kính với thẻ chứa nó, trừ đi phần `p-1` không đáng kể.

        SCOPE-FC: sân khấu nằm trong một HÀNG cùng cột bảng scope (`BangScopeKhungXem`, trả `null` khi
        đóng ⇒ hàng chỉ có sân khấu, đúng khổ cũ). Hàng mang `min-h-0 flex-1` của cột thẻ nên chiều cao vẫn do
        thẻ quyết (vòng `measureStage` không có đường hồi tiếp mới); sân khấu thêm `min-w-0` — thiếu nó thì bề
        rộng tối thiểu của sân khấu là bề rộng hộp khung vừa đo, và cột scope mở ra đẩy tràn thay vì co sân khấu.
      */}
      <div className="flex min-h-0 w-full flex-1 gap-2">
      <div
        ref={displayAreaRef}
        data-stage-area
        data-has-source={!!videoUrl}
        className="relative flex min-h-0 min-w-0 w-full flex-1 items-center justify-center overflow-hidden rounded-card bg-stage p-1"
      >
        {/* Video Canvas Box with Exact Aspect Ratio Pixel Dimensions. */}
        <div
          ref={stageBoxRef}
          data-overlay-stage
          onPointerDown={(e) => {
            if (e.button !== 0) return; // Left click only
            /*
             * CỬA CHUỘT DUY NHẤT LÊN OVERLAY, bằng POINTER events + capture: pointer chứ không mouse vì (a) capture
             * giữ cú kéo khi con trỏ rời stage/cửa sổ, và (b) dom-that (gate jsdom) mô phỏng đúng chuỗi pointer +
             * luật capture, nên gate bấm được y như người. Overlay dưới con trỏ ⇒ CHỌN ngay lúc nhấn (không chờ
             * click — click có thể bị capture nuốt) rồi KÉO THÂN = đổi positionX/Y. Trượt hết mọi overlay ⇒ BỎ CHỌN
             * và nhường cú nhấn cho pan (onMouseDown bên dưới).
             *
             * positionX/Y là tâm theo % KHUNG HÌNH (không phải stage) — cùng miền mà preview và ffmpeg `centreExpr`
             * đọc, nên export tự khớp mà không đụng ffmpegArgs.
             */
            const pt = stagePoint(e.clientX, e.clientY);
            const frame = frameRectRef.current;
            if (!pt || frame.width <= 0 || frame.height <= 0) return;
            const boxes = computeBoxes(overlaysRef.current, frame, timeRef.current);
            const hit = hitTestBoxes(boxes, pt.x, pt.y);
            if (!hit) {
              if (selectedOverlayIdRef.current) setSelectedOverlayId(null);
              return;
            }
            const ov = overlaysRef.current.find((o) => o.id === hit.id);
            if (!ov) return;
            /* HÀNG KHOÁ (B-T2, 25/09) — cùng luật thẻ lớp phủ trên thước: CHỌN được (để đọc bảng), KHÔNG kéo. Vẫn
               giữ cờ cử chỉ tới hết cú nhấn để mousedown tương thích không thành pan / bôi chữ ngay trên lớp ấy. */
            if (trackKhoa(useStore.getState().tracks, ov.trackId, 'overlay')) {
              overlayGestureRef.current = true;
              setSelectedOverlayId(ov.id);
              const tha = () => {
                overlayGestureRef.current = false;
                window.removeEventListener('pointerup', tha);
                window.removeEventListener('pointercancel', tha);
              };
              window.addEventListener('pointerup', tha);
              window.addEventListener('pointercancel', tha);
              return;
            }
            overlayGestureRef.current = true;
            datDangCam(true);
            setSelectedOverlayId(ov.id);
            const stageEl = e.currentTarget;
            const pointerId = e.pointerId;
            try {
              stageEl.setPointerCapture(pointerId);
            } catch {
              /* pointer đã mất (test/WKWebView cũ) — window listener bên dưới vẫn đủ */
            }
            const startPosX = ov.positionX;
            const startPosY = ov.positionY;
            const startX = pt.x;
            const startY = pt.y;
            /* HM-FC-05 · GIÓNG: hộp lúc nắm + hộp các lớp khác đang hiện, chụp MỘT lần (lớp khác đứng yên suốt
               cú kéo). Trục có đường cong x/y thì không hít — hộp đi theo đường cong, không theo `positionX/Y`,
               nên đường gióng sẽ hứa một chỗ lớp không tới. SNAP của timeline tắt ⇒ không hít («Snap off:
               nothing jumps»); giữ ⌘ ⇒ tạm tắt cho cú kéo ấy. */
            const lopKhac = boxes.filter((b) => b.id !== ov.id);
            const hitX = !coMoc(ov.duongCong?.x);
            const hitY = !coMoc(ov.duongCong?.y);
            /* Chưa đi đủ `NGUONG_BAT_HIT_PX` thì chưa hít — cú bấm-để-chọn run tay không được làm lớp nhảy. */
            let daKeo = false;
            // Transaction mở LƯỜI ở cử động đầu tiên: một cú click suông không được đẻ ra một bước undo rỗng
            // «Move overlay».
            let started = false;
            const onMove = (moveEvent: PointerEvent) => {
              if (moveEvent.pointerId !== pointerId) return;
              const p2 = stagePoint(moveEvent.clientX, moveEvent.clientY);
              const liveFrame = frameRectRef.current;
              if (!p2 || liveFrame.width <= 0 || liveFrame.height <= 0) return;
              if (!started) {
                started = true;
                beginHistoryTransaction('Move overlay');
              }
              let dx = p2.x - startX;
              let dy = p2.y - startY;
              if (!daKeo && Math.hypot(dx, dy) >= NGUONG_BAT_HIT_PX) daKeo = true;
              if (daKeo && useStore.getState().autoSnapping && !moveEvent.metaKey && (hitX || hitY)) {
                const g = giongKhung({ ...hit, x: hit.x + dx, y: hit.y + dy }, liveFrame, lopKhac, { hitX, hitY });
                dx += g.dx;
                dy += g.dy;
                veGiong(g.duong);
              } else {
                veGiong([]);
              }
              updateOverlay(ov.id, dragPosition({ positionX: startPosX, positionY: startPosY }, dx, dy, liveFrame));
            };
            const detach = () => {
              overlayGestureRef.current = false;
              datDangCam(false);
              veGiong([]);
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              window.removeEventListener('pointercancel', onUp);
              window.removeEventListener('keydown', onKey, true);
              try {
                stageEl.releasePointerCapture(pointerId);
              } catch {
                /* đã nhả */
              }
            };
            const onUp = (upEvent: PointerEvent) => {
              if (upEvent.pointerId !== pointerId) return;
              detach();
              if (started) endHistoryTransaction();
            };
            const onKey = (keyEvent: KeyboardEvent) => {
              if (keyEvent.key !== 'Escape') return;
              keyEvent.stopPropagation();
              detach();
              if (started) cancelHistoryTransaction();
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
            window.addEventListener('keydown', onKey, true);
          }}
          onMouseDown={(e) => {
            if (e.button !== 0) return; // Left click only
            /*
             * Đang có cử chỉ overlay (pointerdown vừa bắt ở trên) ⇒ cú mousedown tương thích này KHÔNG được pan, và
             * PHẢI preventDefault: mousedown (đặc biệt cú thứ hai của double-click) là lúc trình duyệt bắt đầu BÔI
             * CHỌN CHỮ — «bôi xanh cả stage» khi nháy đúp lên chữ. `select-none` trên stage là hàng rào thứ hai.
             */
            if (overlayGestureRef.current) {
              e.preventDefault();
              return;
            }
            if (!canPan) return; // Pan only when there is overflow
            setIsPanningVideo(true);
            const startX = e.clientX;
            const startY = e.clientY;
            const initialX = offsetX;
            const initialY = offsetY;
            const { limitX, limitY } = fitted;

            const onMouseMove = (moveEvent: MouseEvent) => {
              const dx = moveEvent.clientX - startX;
              const dy = moveEvent.clientY - startY;
              // 1:1 with the pointer and bounded — see the `fitted` comment.
              setVideoOffset(
                clamp(initialX + dx, -limitX, limitX),
                clamp(initialY + dy, -limitY, limitY),
              );
            };

            const onMouseUp = () => {
              setIsPanningVideo(false);
              window.removeEventListener('mousemove', onMouseMove);
              window.removeEventListener('mouseup', onMouseUp);
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
          }}
          onDoubleClick={(e) => {
            /*
             * Double-click overlay = MỞ CỬA SỬA: chọn overlay và đòi CutWorkspace bung sidebar, OverlayInspector cuộn
             * tới + focus textarea (`requestOverlayInspect` tăng nonce). Cùng hit-test với pointerdown (lớp trên cùng
             * thắng); trượt ra ngoài mọi overlay thì đây chỉ là double-click lên stage, không làm gì — không được
             * cướp cú click của pan/play.
             */
            const pt = stagePoint(e.clientX, e.clientY);
            const frame = frameRectRef.current;
            if (!pt || frame.width <= 0 || frame.height <= 0) return;
            const hit = hitTestBoxes(computeBoxes(overlaysRef.current, frame, timeRef.current), pt.x, pt.y);
            if (!hit) return;
            e.preventDefault();
            requestOverlayInspect(hit.id);
          }}
          onMouseMove={(e) => {
            // Affordance cho cú kéo: con trỏ 'move' khi rê lên overlay. Ghi thẳng style thay vì
            // setState — chạy theo từng cử động chuột, không được phép re-render.
            const el = e.currentTarget;
            if (overlaysRef.current.length === 0) {
              if (el.style.cursor) el.style.cursor = '';
              return;
            }
            const pt = stagePoint(e.clientX, e.clientY);
            const frame = frameRectRef.current;
            if (!pt) return;
            const hit = hitTestBoxes(computeBoxes(overlaysRef.current, frame, timeRef.current), pt.x, pt.y);
            /* Lớp trên hàng KHOÁ không kéo được (B-T2) ⇒ con trỏ 'move' trên nó là lời hứa sai — cùng luật thẻ trên thước. */
            const over =
              !!hit &&
              !trackKhoa(useStore.getState().tracks, overlaysRef.current.find((o) => o.id === hit.id)?.trackId, 'overlay');
            el.style.cursor = over ? 'move' : '';
          }}
          style={{
            width: `${canvasDim.width}px`,
            height: `${canvasDim.height}px`,
            aspectRatio: canvasDim.ratioStr,
          }}
          /*
           * `min-w-0 min-h-0` IS LOAD-BEARING, not tidying.
           *
           * A flex item defaults to `min-width: auto` (the MIN-CONTENT width). The widest content here is the
           * empty-source panel's sentence (~281 px), so without the floor released the inline width is ignored,
           * `aspect-ratio` derives a height far taller than the stage, and the frame runs past the bottom of its
           * own `overflow-hidden` container. With the floor released the box is exactly the size `canvasDim`
           * computes, and the panel inside wraps to it.
           *
           * ─────────────────────────────────────────────────────────────────────────────────────
           * THE HAIRLINE STAYS HERE, AND NOWHERE ELSE IN THIS CARD.
           *
           * Surfaces are told apart from the page by being LIFTED; this box is not a surface but a HOLE cut in the
           * card, and a hole has an edge you can see. `object-contain` letterboxes into the checkerboard, so the
           * operator judges the crop against this line; a blown-out white shot would otherwise bleed into the
           * white card; and the checkerboard's 20px squares fray a corner with no line around it.
           *
           * THE SHADOW IS `flat`. The stage is `overflow-hidden p-1` and `measureStage` hands `canvasDim` the stage
           * rect LESS 10px, so the frame has 5px of clearance above and below before the clip edge.
           * `shadow-resting` (`0 14px 32px -10px`) reaches 20px past the box and would be guillotined into a
           * dead-straight grey line under the picture — a shadow showing its own edge, which the tokens forbid.
           * `shadow-flat` reaches 3px and fits whole; the `rounded-card` corner (the PICTURE takes the curve too,
           * via `overflow-hidden`) carries the box.
           * ─────────────────────────────────────────────────────────────────────────────────────
           */
          className={`relative mx-auto flex min-h-0 min-w-0 shrink-0 select-none items-center justify-center overflow-hidden rounded-card border border-hairline ${videoUrl ? 'checkerboard-pattern' : 'empty-preview-pattern'} shadow-flat transition-all duration-150 ${
            !canPan ? 'cursor-default' : isPanningVideo ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {videoUrl && loadState !== 'error' ? (
            <>
              {/* HAI KHE <video>. Khe hoạt động = src của store, trong dòng; khe rỗi = nguồn kế nạp sẵn, absolute
                  cùng hộp + opacity 0 (KHÔNG display:none — WebKit không trình khung cho element không vẽ, rVFC sẽ
                  không bao giờ báo «đã có ảnh»). `key` theo KHE, không theo URL: hoán đổi là đổi prop, không phải
                  mount lại. Bộ handler đi theo VAI (hoạt động/rỗi), không theo khe — sự kiện của khe rỗi không được
                  chạm trạng thái nguồn của khe hoạt động. */}
              <BienDoiVideo videoRef={videoRef} rect={frameRect} width={canvasDim.width} height={canvasDim.height}>
              {([0, 1] as const).map((slot) => {
                const url = slots.urls[slot];
                const isActive = slot === slots.active;
                /* Khe trống vẫn MOUNT (không src): gỡ node khỏi DOM không chắc huỷ tải đang chạy (xem khối «NO TEARDOWN
                   VIA CALLBACK REF» phía trên), còn element còn đó thì effect khe rỗi gỡ src + load() để thả decoder thật. */
                return (
                  <video
                    key={slot}
                    ref={slotRefCallbacks[slot]}
                    data-video-slot={slot}
                    data-video-role={url ? (isActive ? 'active' : 'standby') : 'empty'}
                    src={url ?? undefined}
                    // "metadata", ALWAYS. "auto" tells the webview to buffer the whole resource — on a 6.5 GB master,
                    // gigabytes of reading for a still frame that a priming seek fetches in one range request, and for a
                    // container that cannot be demuxed, a still frame that is never coming (the app crashes; see
                    // `FIRST_FRAME_RETRY_MS`). Khe rỗi cùng luật: nó cũng chỉ cần một khung mồi.
                    preload="metadata"
                    /*
                     * `crossOrigin="anonymous"`: trong bản cài `src` là `asset://localhost/…` (convertFileSrc) còn trang là
                     * `tauri://localhost` — HAI ORIGIN. Không xin CORS thì media là «opaque», và `gl.texImage2D(video)` của
                     * lớp xem thử màu (`xemThuMau.ts`) NÉM `SecurityError: cross-origin data` ở MỌI khung — canvas không bao
                     * giờ được vẽ, video trần hiện lên như chưa chỉnh trong khi ô mẫu (ffmpeg) vẫn đổi. Giao thức asset của
                     * Tauri GỬI `Access-Control-Allow-Origin: <origin cửa sổ>` cho mọi phản hồi nên yêu cầu CORS được chấp
                     * nhận; blob: của bản web là same-origin, thuộc tính vô hại. Gate `check:cut:xemtruoc` canh.
                     */
                    crossOrigin="anonymous"
                    /* Vế cuối HỎI CẢ `tiengTachSang`: clip đã tách tiếng không được phát tiếng gốc qua thẻ này — nút Mute
                       TẮT, playhead ở đoạn KHÔNG có khối audio mà vẫn ra tiếng là sai. */
                    muted={
                      !isActive ||
                      isMuted ||
                      volume === 0 ||
                      (audibleSegment ? !clipConTiengGoc(audibleSegment) : false) ||
                      /* Thẻ vừa LẬT lên còn chờ khung tiến đầu (xem `choMoTiengRef`). Thiếu vế này thì chính lượt commit
                         của cú lật MỞ TIẾNG thẻ trước `play()` — khung điểm vào đứng tới 0,5 s thay vì ~60 ms. */
                      choMoTiengRef.current === slot || pcmOwnsAudioRef.current
                    }
                    aria-hidden={isActive ? undefined : true}
                    style={{
                      // `translate` BEFORE `scale`: written the other way round the offset is
                      // multiplied by the zoom factor and the picture runs away from the pointer.
                      transform: `translate(${offsetX}px, ${offsetY}px) scale(${videoScale})`,
                      transition: isPanningVideo ? 'none' : 'transform 0.1s ease-out',
                      ...(isActive ? {} : { opacity: 0 }),
                    }}
                    className={`h-full w-full pointer-events-none ${
                      fitMode === 'cover' ? 'object-cover' : 'object-contain'
                    } ${isActive ? '' : 'absolute inset-0'}`}
                    onLoadStart={isActive ? handleLoadStart : undefined}
                    onLoadedMetadata={isActive ? handleLoadedMetadata : handleStandbyLoadedMetadata}
                    onDurationChange={isActive ? handleDurationChange : undefined}
                    onTimeUpdate={isActive ? handleTimeUpdate : undefined}
                    onLoadedData={isActive ? noteFrameReady : noteStandbyFrame}
                    onCanPlay={isActive ? noteFrameReady : noteStandbyFrame}
                    onSeeking={isActive ? handleSeeking : undefined}
                    onSeeked={isActive ? handleSeeked : noteStandbyFrame}
                    onError={isActive ? handleMediaError : handleStandbyError}
                    onEnded={isActive ? handleEnded : undefined}
                  />
                );
              })}
              {/*
                LỚP XEM THỬ CÓ MÀU — chỉ MOUNT khi clip có ít nhất một hiệu ứng. Không núm nào ⇒ không thẻ này ⇒
                không context WebGL, không texture, và khung xem lớn là thẻ `<video>` trần.

                `object-contain`/`object-cover` + CÙNG `transform` với thẻ `<video>`: canvas là một phần tử thay thế
                (replaced element) nên `object-fit` áp cho NÓ y như cho video, và vì hai bên cùng tỉ lệ khung, hai
                hình chữ nhật TRÙNG KHÍT tới từng pixel — không phải tính lại viền đen bằng tay. Đứng TRƯỚC canvas
                overlay trong DOM nên nó nằm DƯỚI chữ và logo; đứng SAU hai thẻ `<video>` nên nó che chúng. Chưa vẽ
                được khung nào thì nó trong suốt và video trần hiện lên.
              */}
              {thongSoMau && (
                <div
                  ref={hopMauRef}
                  data-hop-xemthu-mau
                  aria-hidden
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px) scale(${videoScale})`,
                    transition: isPanningVideo ? 'none' : 'transform 0.1s ease-out',
                  }}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                />
              )}
              </BienDoiVideo>
              {/* ĐUÔI HÌNH: hết hình mà add-in còn xa ⇒ khung ĐEN như CapCut. Không z-index: đứng SAU hai thẻ
                  <video> và canvas màu, TRƯỚC canvas overlay trong DOM là đủ — chữ/logo còn chạy trong đuôi vẫn vẽ
                  đè lên đen. */}
              {dangPhatDuoi && (
                <div data-phat-duoi aria-hidden className="pointer-events-none absolute inset-0 bg-black" />
              )}
              {/* Canvas overlay layer for top track items */}
              {/* `data-lop-phu-ve`: móc để kịch bản tự kiểm `?kichban=matna` ĐỌC PIXEL của chính
                  lớp này trên bản `.app` — jsdom không có 2D context, nên câu «xem thử có nói dối
                  file ra không» chỉ trả lời được bằng pixel thật. */}
              <canvas
                ref={canvasRef}
                data-lop-phu-ve
                /* `data-khung-hinh`: CHÍNH `frameRect` mà vòng vẽ `clip` theo (x y rộng cao, px của sân khấu). Gate
                   `.app` đọc nó để đặt lưới đo TRONG khung — đếm trên cả canvas là đếm cả viền mà không nét nào được phép
                   chạm tới. */
                data-khung-hinh={`${Math.round(frameRect.x)} ${Math.round(frameRect.y)} ${Math.round(frameRect.width)} ${Math.round(frameRect.height)}`}
                className="absolute inset-0 pointer-events-none h-full w-full"
              />
              {/* TẦNG HOÀ TRỘN (HM-FC-11): hộp RỖNG — `TangHoaTron` gắn vào đây các canvas `mix-blend-mode` của
                  lớp có chế độ hoà trộn. Không `z-index`, không `transform`/`opacity` (không lập ngữ cảnh chồng):
                  tầng phải trộn với `<video>` + canvas màu + canvas lớp phủ ngay trước nó trong DOM. */}
              <div ref={hopTangRef} data-tang-hoa-tron aria-hidden className="pointer-events-none absolute inset-0" />
              {/* NÓI THẲNG VỀ THỨ CHƯA VẼ ĐƯỢC. Bốn kiểu còn lại — `fade` hoà tan · `dissolve` ngưỡng từng pixel ·
                  `wipe*` · `slide*` — đòi HÌNH B, thứ khung xem chưa có. Vẽ chúng SAI còn tệ hơn không vẽ; im lặng
                  cũng vậy, vì người dựng sẽ tin cái mình thấy. Nên khi đầu phát đi vào một mối nối như thế, nói ra. */}
              {chuyenCanhChuaVe && (
                <div
                  data-chuyencanh-chua-ve={chuyenCanhChuaVe}
                  className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex justify-center"
                >
                  <span className="rounded-nub bg-ink/70 px-2 py-1 text-label-xs text-surface">
                    {t('{kind} is not previewed yet - the exported file does blend it.', { kind: chuyenCanhChuaVe })}
                  </span>
                </div>
              )}
              {/* B-ROLL WEBVIEW KHÔNG GIẢI MÃ ĐƯỢC. Cùng chỗ, cùng lớp, cùng chữ với nhãn chuyển cảnh ngay trên — vì
                  nó là CÙNG MỘT câu: «file ra CÓ thứ này, khung xem chưa vẽ được nó» (xem `theBrollCho`: WKWebView
                  từ chối `.mkv`/`.avi` trong khi ffmpeg nung ra đúng). Không một màu mới, không một pixel nào trên
                  canvas: stage labels only say what the viewer cannot draw. `title` mang tên file: một bàn dựng có thể có bốn đoạn
                  B-roll, nhãn thì chỉ có một dòng, và đoán sai đoạn nào hỏng còn tệ hơn không nói. */}
              {brollHong.length > 0 && (
                <div
                  data-broll-chua-ve={String(brollHong.length)}
                  /* Hai nhãn có thể cùng lên một lúc (một mối nối `wipe` ĐÈ lên một đoạn B-roll
                     `.mkv`) — nhãn này nhường chỗ, trèo lên một bậc, chứ không chồng chữ. */
                  className={`pointer-events-none absolute inset-x-0 ${chuyenCanhChuaVe ? 'bottom-6' : 'bottom-2'} z-10 flex justify-center`}
                >
                  <span
                    className="rounded-nub bg-ink/70 px-2 py-1 text-label-xs text-surface"
                    title={brollHong.filter(Boolean).join(' · ') || undefined}
                  >
                    {t('Cannot be decoded by the browser preview — the cut still runs FFmpeg')}
                  </span>
                </div>
              )}
              {/* Over the element, never instead of it — see `waitingPanel`. The words themselves
                  are drawn by the message layer below; this only hides a blank element. */}
              {!hasFrame && <div className="absolute inset-0 z-10 bg-canvas" />}
            </>
          ) : null}

          {/* ══ ĐƯỜNG GIÓNG (HM-FC-05) ══ — vạch 1 px `bg-warn-ink`: CÙNG màu, cùng nghĩa với vạch hít của timeline
              («đã hít vào một mốc»). Luôn gắn, ẩn bằng `display: none`; `veGiong` bật/đặt chỗ bằng ref trong cú
              kéo thân. DOM như khung chọn — không đi vào file ra. z-20 cùng tầng khung chọn, dưới tay nắm. */}
          <div
            ref={giongDocRef}
            data-giong-khung="doc"
            aria-hidden
            className="pointer-events-none absolute z-20 w-px -translate-x-1/2 bg-warn-ink"
            style={{ display: 'none' }}
          />
          <div
            ref={giongNgangRef}
            data-giong-khung="ngang"
            aria-hidden
            className="pointer-events-none absolute z-20 h-px -translate-y-1/2 bg-warn-ink"
            style={{ display: 'none' }}
          />
          {/* ══ KHUNG BIẾN ĐỔI CỦA LỚP ĐANG CẦM (§Q9) ══
              CHỈ HIỆN KHI CHỌN CHỦ ĐỘNG. `khungChon` = `selectedBox` đã đi qua cờ `khungOverlayHien`: vừa thêm
              một lớp thì inspector mở ra (để gõ chữ) mà khung KHÔNG mọc. Bỏ chọn ⇒ khung biến mất, còn chữ/ảnh
              và VIỀN THẬT của nó (stroke, bóng — do `paintCaption` vẽ lên canvas) không suy suyển một pixel.

              KHÔNG ĐI VÀO FILE XUẤT, VÀ ĐÓ LÀ MỘT SỰ THẬT VỀ KIẾN TRÚC CHỨ KHÔNG PHẢI MỘT LỜI HỨA: khung là DOM
              (`<div>`), file ra là ffmpeg dựng từ `resolveClipAddIns` — hai thế giới không có đường nào nối.
              Canvas overlay (thứ DUY NHẤT ở đây trông giống đường vẽ) không vẽ một nét khung nào.

              NGÔN NGỮ DÙNG CHUNG với canvas Design (`components/design/tayCam.ts`) và khung chọn timeline
              (`Timeline/khungChon.ts`), §Q9: viền `--color-brand` 1 px (2 px lúc kéo), tay nắm TRÒN 12 px nền
              `--color-surface` + viền brand + `shadow-flat`, tay xoay cách 30 px CÓ VẠCH NỐI, tay mép là thanh
              24×4 brand. KHÔNG có vòng trắng sát mép chữ (`shadow-[0_0_0_1px_rgba(255,255,255,.7)]`): mắt đọc
              nó thành STROKE của chính chữ, và nó là hex gõ tay, không phải token.

              z-20 — trên canvas và tấm che bg-canvas (z-10), dưới chữ của stage (z-30). Thân khung
              `pointer-events-none` để cú nhấn vào thân vẫn rơi xuống stage (kéo thân = di chuyển); chỉ tay nắm
              bắt pointer. */}
          {khungChon && (
            <div
              data-overlay-frame={khungChon.id}
              data-overlay-rotation={khungChon.rotationDeg || undefined}
              data-overlay-keo={dangCam ? '1' : undefined}
              className={`pointer-events-none absolute z-20 rounded-nub border-brand shadow-flat ${
                dangCam ? 'border-2' : 'border'
              }`}
              style={{
                left: `${khungChon.x}px`,
                top: `${khungChon.y}px`,
                width: `${khungChon.w}px`,
                height: `${khungChon.h}px`,
                // Khung chọn nghiêng theo overlay. `transform` chứ không tính bốn góc rồi vẽ SVG — hộp vẫn là hộp
                // chưa xoay ở mọi chỗ khác, chỉ cái nhìn thấy là nghiêng.
                transform: khungChon.rotationDeg ? `rotate(${khungChon.rotationDeg}deg)` : undefined,
              }}
            />
          )}
          {/* TAY NẮM XOAY: nút tròn phía trên khung, đi theo góc hiện tại nên nó luôn ở «đỉnh đầu» của overlay.
              VẠCH NỐI (§Q9): không có nó thì cái nút tròn lơ lửng cách khung 30 px đọc ra là một chấm rời,
              không ai biết nó thuộc về lớp nào — Fabric vẽ vạch ấy sẵn (`withConnection`), bản DOM này phải tự
              vẽ. Vạch tính từ trung điểm mép trên (`stageHandlePoint(box, 'n')`) tới tâm nút, nên nó tự đúng cả
              khi lớp nghiêng lẫn khi nút lật xuống dưới. `data-overlay-rotate` riêng để gate đếm tay nắm góc/mép
              không đổi nghĩa. */}
          {khungChon &&
            (() => {
              // Chạm đỉnh stage thì nút lật xuống dưới — xem `rotateHandleBelow`.
              const duoi = rotateHandleBelow(khungChon, ROTATE_HANDLE_GAP);
              const p = rotateHandlePoint(khungChon, ROTATE_HANDLE_GAP, duoi);
              const goc = stageHandlePoint(khungChon, duoi ? 's' : 'n');
              const dai = Math.max(0, Math.hypot(p.x - goc.x, p.y - goc.y) - CO_TAY_NAM / 2);
              const nghieng = (Math.atan2(p.y - goc.y, p.x - goc.x) * 180) / Math.PI;
              return (
                <React.Fragment>
                  <div
                    data-overlay-rotate-line
                    aria-hidden
                    className="pointer-events-none absolute z-20 origin-left bg-brand"
                    style={{
                      left: `${goc.x}px`,
                      top: `${goc.y}px`,
                      width: `${dai}px`,
                      height: '1px',
                      transform: `rotate(${nghieng}deg)`,
                    }}
                  />
                  <div
                    data-overlay-rotate
                    role="presentation"
                    onPointerDown={(e) => beginRotate(e, khungChon)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-brand bg-surface shadow-flat"
                    style={{
                      left: `${p.x}px`,
                      top: `${p.y}px`,
                      width: `${CO_TAY_NAM}px`,
                      height: `${CO_TAY_NAM}px`,
                      cursor: 'grab',
                    }}
                    title={t('Drag to rotate; hold Shift for 15° steps.')}
                  />
                </React.Fragment>
              );
            })()}
          {khungChon &&
            CORNER_HANDLES.map((corner) => {
              // Điểm đặt ĐÃ XOAY — tay nắm phải bám đúng góc hộp nghiêng, không lơ lửng cạnh nó.
              const { x: hx, y: hy } = stageHandlePoint(khungChon, corner);
              return (
                <div
                  key={corner}
                  data-overlay-handle={corner}
                  role="presentation"
                  onPointerDown={(e) => beginCornerResize(e, khungChon, corner)}
                  // `stopPropagation` mousedown/dblclick: cú nhấn lên tay nắm không được lọt xuống
                  // stage thành pan hay nháy đúp; pointerdown đã stopPropagation trong handler.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-brand bg-surface shadow-flat"
                  style={{
                    left: `${hx}px`,
                    top: `${hy}px`,
                    width: `${CO_TAY_NAM}px`,
                    height: `${CO_TAY_NAM}px`,
                    cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize',
                  }}
                />
              );
            })}
          {/* TAY NẮM MÉP: kéo một mép thì mép đối diện đứng yên — `data-overlay-edge` riêng, để gate đếm «đúng 4
              tay nắm góc» không đổi nghĩa. HÌNH DẠNG KHÁC HẲN tay nắm góc, và đó là chủ ý §Q9: góc là ĐĨA TRÒN nền
              surface, mép là THANH 24×4 đặc màu brand — hai vai khác nhau thì hai hình khác nhau. Vùng bắt chuột
              dày hơn thanh vẽ (10 px) vì một thanh 4 px là 4 px không ai trỏ trúng; thanh thật nằm trong,
              `pointer-events-none`. */}
          {khungChon &&
            EDGE_HANDLES.map((edge) => {
              const { x: hx, y: hy } = stageHandlePoint(khungChon, edge);
              const ngang = edge === 'n' || edge === 's';
              return (
                <div
                  key={edge}
                  data-overlay-edge={edge}
                  role="presentation"
                  onPointerDown={(e) => beginCornerResize(e, khungChon, edge)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  className="absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                  style={{
                    left: `${hx}px`,
                    top: `${hy}px`,
                    width: ngang ? `${DAI_THANH_MEP}px` : `${DAY_BAT_MEP}px`,
                    height: ngang ? `${DAY_BAT_MEP}px` : `${DAI_THANH_MEP}px`,
                    transform: khungChon.rotationDeg
                      ? `translate(-50%, -50%) rotate(${khungChon.rotationDeg}deg)`
                      : undefined,
                    cursor: ngang ? 'ns-resize' : 'ew-resize',
                  }}
                >
                  <span
                    aria-hidden
                    className="pointer-events-none block rounded-control bg-brand"
                    style={{
                      width: ngang ? `${DAI_THANH_MEP}px` : `${DAY_THANH_MEP}px`,
                      height: ngang ? `${DAY_THANH_MEP}px` : `${DAI_THANH_MEP}px`,
                    }}
                  />
                </div>
              );
            })}
          {!khungChon && clipMatNaTuDo && (
            <TayNamMatNaTuDo clipId={clipMatNaTuDo.id} matNa={clipMatNaTuDo.matNa} rect={frameRect} stagePoint={stagePoint} />
          )}
          {!khungChon && clipMatNaVat && (
            <ChamDiemVat
              clip={clipMatNaVat.clip}
              matNa={clipMatNaVat.matNa}
              rect={frameRect}
              stagePoint={stagePoint}
              giayNguon={giayNguonTaiThuoc(clipMatNaVat.clip, currentTime)}
            />
          )}
        </div>

        {/* The stage's words, over the WHOLE display area rather than inside the frame — see
            `stageMessage`. `p-4` and the max width live here so every panel is inset and wrapped
            identically however narrow the frame beside it happens to be. */}
        {/*
          BELOW 96 px THE PANEL IS REPLACED, NOT SLICED.
          The notice is 68 px of card, and the stage is only as tall as the window leaves it (shrink the window
          and the timeline wins the split by design — `CutWorkspace` sizing). A sliced panel reads "[!] NO
          SIGNAL" with its sentence cut off mid-line — the app looking broken at the exact moment it is trying
          to explain itself. One line of the same words always fits, so that is what a short stage gets.
        */}
        {stageMessage &&
          (containerSize.height >= 96 ? (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4">
              <div className="max-w-sm">{stageMessage}</div>
            </div>
          ) : (
            /* `rounded-card` on the band itself: it is a filled block standing in for the frame box, so square
               corners on it read as a torn-out rectangle. 20px matches the frame box it replaces.

               NỀN `surface`, KHÔNG `canvas`: dải nằm TRONG sân khấu `bg-stage` (mảng tối); ở nền tối `canvas` và
               `stage` là CÙNG một giá trị (#101016), nên dải sẽ tan vào sân khấu và câu báo trôi lơ lửng. `surface`
               lún/nổi so với `stage` ở CẢ HAI chế độ (#ffffff trên #1d2939 · #1b1b23 trên #101016), nên nó luôn đọc
               ra là một tấm biển. */
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-card bg-surface px-3">
              <p className="text-caption text-ink-soft truncate">{stageMessageLine}</p>
            </div>
          ))}
      </div>
        <BangScopeKhungXem khoa={khoaScope} lyDoGiu={lyDoGiuScope} layKhung={layKhungScope} videoRef={videoRef} />
      </div>

      {/* Control Bar below player. One control height across the whole bar — 32 — with the single exception
          the scale grants: the round PLAY button, the primary action, at 40.

          No rule above this row: the card's row gap plus `pt-2` separate the transport from the stage by air,
          the way every other pair of rows in the app is separated. The frame box keeps ITS border because
          that one marks the edge of a picture. */}
      {/*
        PLAY SITS ON THE CENTRE LINE OF THE PICTURE. Order left to right: CLOCK · TRANSPORT · FADER.

        Centring the whole CLUSTER is not enough: the three groups are unequal (the clock is the widest, the
        fader the narrowest), so PLAY would land ~21 px right of the stage's centre — the kind of misalignment
        between two vertically stacked things the eye catches without being able to name. A three-column
        `1fr auto 1fr` grid fixes it by construction: the middle column is pinned to the row's centre whatever
        the sides weigh, and the row is the full width of the card, the same box the stage is centred in.

        THE SIDES ARE JUSTIFIED INWARD — clock `justify-end`, fader `justify-start` — which keeps this a
        compact centred cluster rather than a row with 700 px of nothing in the middle.

        SCOPE-FC: khi cột scope mở, sân khấu hẹp lại và tâm hình dời trái nửa bề cột. `DemCotScope` là ô
        trống CÙNG bề (một hằng với cột) ở cuối hàng này — lưới ba cột co đúng bằng sân khấu, PLAY vẫn trên trục
        giữa hình. Đóng ⇒ `null` ⇒ hàng y như cũ.
      */}
      <div className="flex w-full shrink-0 gap-2 pt-2">
      <div className="grid min-w-0 flex-1 grid-cols-[1fr_auto_1fr] items-center gap-3">
        {/* 3 — THE FADER. Right column, pushed toward the middle. */}
        <Toolbar className="order-3 min-w-0 justify-start">
          <IconButton
            variant="secondary"
            onClick={toggleMute}
            title={isMuted || volume === 0 ? t('Unmute preview') : t('Mute preview')}
            aria-label={isMuted || volume === 0 ? t('Unmute preview') : t('Mute preview')}
            aria-pressed={isMuted || volume === 0}
          >
            {isMuted || volume === 0 ? <VolumeX className="text-danger" /> : <Volume2 />}
          </IconButton>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={isMuted ? 0 : volume}
            onChange={handleVolumeChange}
            style={sliderFill((isMuted ? 0 : volume) * 100)}
            className={`${SLIDER_CLASS} w-20`}
            aria-label={t('Preview volume')}
          />
          <Divider orientation="vertical" />
          {/* XEM NHƯ FILE RA. Ở cột phải chứ KHÔNG chen vào cụm giữa: PLAY phải giữ nguyên trục giữa hình (xem
              chú thích đầu hàng). Trạng thái bật dùng đúng bộ lớp «toggle đang bật» của app
              (CutHeaderActions/Filmstrip) — không chế màu mới. */}
          <IconButton
            variant="secondary"
            onClick={toggleRenderPreview}
            disabled={!videoUrl || loadState === 'error' || (!renderPreviewActive && !hasExportableClip)}
            className={renderPreviewActive ? 'border-brand-line bg-brand-tint text-brand' : undefined}
            aria-pressed={renderPreviewActive}
            title={
              renderPreviewActive
                ? t('Exit export preview - back to where you were')
                : t('Preview as the exported files: only ticked clips, in the exact export order')
            }
            aria-label={
              renderPreviewActive
                ? t('Exit export preview - back to where you were')
                : t('Preview as the exported files: only ticked clips, in the exact export order')
            }
          >
            <ListVideo />
          </IconButton>
        </Toolbar>

        {/* 2 — THE TRANSPORT. The centre column, and PLAY is its middle child. */}
        <Toolbar className="order-2">
          {/* Disabled on the same condition as PLAY: with no `<video>` mounted the handler's base is always 0,
              so `>|` would land on exactly 5 s however many times it is pressed and `|<` always on 0 — it looks
              like it worked once and then broke. The arrow-key description matches `useKeyboardShortcuts`, which
              steps SHIFT_FRAME_STEP = 10 frames.

              The `|<` / `>|` and PLAY / PAUSE labels stay the buttons' accessible names: they are drawn with a
              skip glyph, and the words live in an `sr-only` span.

              The two skip buttons are the DEFAULT 32px control made square and round; `w-control-*` mirrors the
              height the size prop already chose, so the circle cannot drift out of round. */}
          <Button
            onClick={() => seekRelative(-5)}
            disabled={!videoUrl || loadState === 'error'}
            className="w-control-md gap-0 rounded-control p-0"
            /* Nút làm 5 s, phím ← làm một khung — hai việc khác nhau không ghép chung một tooltip; phím đã có chỗ
               của nó ở bảng Phím tắt. */
            title={t('Back 5 seconds')}
            icon={<SkipBack />}
          >
            <span className="sr-only">|&lt;</span>
          </Button>

          {/* The one round filled-blue control on the screen, and the one 40px control: the scale
              reserves that height for the primary action and names this button as the example. Play
              and pause are told apart by the glyph, never by the colour. */}
          <Button
            variant="primary"
            size="lg"
            onClick={togglePlay}
            disabled={!videoUrl || loadState === 'error'}
            className="w-control-lg gap-0 rounded-control p-0"
            title={t('Play / pause (Space)')}
            icon={
              isPlaying ? <Pause className="fill-current" /> : <Play className="fill-current" />
            }
          >
            <span className="sr-only">{isPlaying ? t('PAUSE') : t('PLAY')}</span>
          </Button>

          <Button
            onClick={() => seekRelative(5)}
            disabled={!videoUrl || loadState === 'error'}
            className="w-control-md gap-0 rounded-control p-0"
            title={t('Forward 5 seconds')}
            icon={<SkipForward />}
          >
            <span className="sr-only">&gt;|</span>
          </Button>

        </Toolbar>

        {/* 1 — THE CLOCK, first in the cluster. Mono, because it is a column of digits the operator
            scans, and told apart by ink weight rather than by size: elapsed in `text-ink`, total in
            `text-ink-soft`.

            A FULL PILL, not `rounded-control`. It is a 32px box, so `rounded-control` resolves to a
            16px end — four more than the control radius gives, and the roundest thing the scale
            allows at this height. It earns that over a button because it is a READ-OUT and not a
            target. */}
        <div className="order-1 flex min-w-0 justify-end">
          <div className="flex h-control-md w-fit items-center gap-1 rounded-control bg-sunken px-3 text-mono">
            <span className="text-ink">{formatSecondsToTimecode(currentTime, true)}</span>
            {/* `ink-soft`, not `ink-mute`. #98A2B3 on the sunken box measures 2.34:1, and this slash
                is the only thing telling the operator that 0:00:12.40 is a position inside 0:10:00
                rather than a second clock — it is read, not decoration. #475467 is 7.69:1 here. */}
            <span className="text-ink-soft">/</span>
          {/* An unknown duration says so; `0:00:00` reads as "an empty file". */}
            <span className="text-ink-soft">
              {durationKnown ? formatSecondsToTimecode(videoDuration) : '--:--:--'}
            </span>
          </div>
        </div>
      </div>
        <DemCotScope />
      </div>
    </Card>
  );
};
