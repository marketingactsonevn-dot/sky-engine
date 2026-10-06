/**
 * PHỤ ĐỀ TRÊN KHUNG XEM TRƯỚC — đặt chữ vào ĐÚNG chỗ libass sẽ đặt nó (mũi F13, 31/08).
 *
 * VÌ SAO CÓ FILE NÀY (lỗi ② Đại ca báo): trước mũi này Đại ca phải RENDER cả băng mới biết chữ
 * có đúng chỗ không. Render 40 phút để xem một dòng chữ nằm đâu là cái giá không ai trả hai lần,
 * nên người ta thôi kiểm — rồi sai lọt ra tới khách.
 *
 * ⚠️ LUẬT SỐNG CÒN CỦA FILE NÀY: **preview phải khớp với thứ sẽ ĐỐT RA**. Chữ đốt ra do libass vẽ
 * từ file `.ass` mà `sinhAss` (phuDeService.ts) sinh, nên mọi con số dưới đây đọc THẲNG từ đó —
 * `ASS_PLAY_RES_Y`, `LE_NGANG_ASS`, `LE_DOC_ASS`, và bốn mặc định của `sinhAss`. Chép tay một con
 * số ở đây là mở lại đúng cái lỗ mà `captionPaint.ts` đã bịt cho caption: preview đẹp, file ra sai.
 *
 * BA CHỖ KHÔNG THỂ KHỚP TUYỆT ĐỐI, nói ra thay vì giả vờ:
 *   1. **Ngắt dòng.** libass `WrapStyle: 0` cân hai dòng cho dòng TRÊN dài hơn; `ngatDongPhuDe`
 *      dưới đây ngắt THAM LAM (đầy dòng thì xuống). Cùng số dòng, cùng chữ trên cùng một dòng
 *      trong đa số câu, nhưng câu vắt đúng mép có thể chia khác một chữ. Nó nói ĐÚNG cái quan
 *      trọng nhất — «câu này phải xuống hai dòng» và «câu này tràn» — mà không phải nhúng cả
 *      thuật toán của libass.
 *   2. **Mặt chữ.** Preview dùng `CAPTION_FONT_STACKS` của canvas, libass dùng `FONT_ASS`. Cùng
 *      họ (sans/serif/script), cùng máy, nhưng không đảm bảo cùng file font từng pixel — trừ «script»:
 *      cả hai đọc CÙNG file font nhúng Dancing Script (lane FA 26/09).
 *   3. **Bóng.** ASS `Shadow: 2` là bóng ĐẶC lệch 2 đơn vị; canvas vẽ bóng NHOÈ. Cùng hướng,
 *      cùng ý, khác nét.
 *
 * Hàm THUẦN, không React, không đọc DOM: nhận số đo và một hàm đo bề rộng chữ, trả hình học.
 */

import {
  captionBlockHeight,
  captionFontCss,
  captionLines,
} from '../components/overlayStage';
import type { CaptionStyle } from '../components/overlayStage';
import { fontPhuDeTheoId } from '../../lib/fontCatalog';
import { ngatDong } from '../core/chuHop';
import { mocTuCue, trangThaiTu } from '../core/phuDeTheoTu';
import type { TuHieuDung } from '../core/phuDeTheoTu';
import type { VeTheoTu } from '../components/captionPaint';
import { ASS_PLAY_RES_Y, MAC_DINH_KIEU_PHU_DE, kieuHieuDung } from './phuDeService';
import type { CuePhuDe, KieuPhuDe } from './phuDeService';

/**
 * Dòng thoại ĐANG tới tại `giay` (gốc = khung đầu clip), hay `null`.
 *
 * `batDau <= t < ketThuc` — nửa mở về bên phải, đúng cách libass đổi mốc sang số khung: một cue
 * kết thúc ở giây 4,0 và cue sau bắt đầu ở 4,0 thì tại đúng 4,0 phải là cue SAU, không thì mỗi
 * mối nối nhấp nháy một khung chữ cũ. Quét ngược từ cuối: cue sinh sau đè cue sinh trước, cùng
 * luật «Dialogue viết sau vẽ đè» của ASS khi hai cue chồng mốc.
 */
export function cuePhuDeTaiGiay(
  cues: readonly CuePhuDe[] | undefined | null,
  giay: number,
): CuePhuDe | null {
  if (!cues?.length) return null;
  for (let i = cues.length - 1; i >= 0; i -= 1) {
    const c = cues[i];
    if (giay >= c.batDau && giay < c.ketThuc) return c;
  }
  return null;
}

/**
 * `KieuPhuDe` (tuỳ chọn hết) → `CaptionStyle` (đầy đủ) để `paintCaption` vẽ được.
 *
 * `pill` = `box` của kiểu hiệu dụng, KHÔNG phải lựa chọn thẩm mỹ: `sinhAss` khai `BorderStyle 3`
 * khi có hộp (libass tô `BackColour` thành hộp sau chữ) và `BorderStyle 1` khi không (khi ấy
 * `BackColour` chỉ là màu bóng, KHÔNG có nền). Preview vẽ pill đúng lúc file ra có hộp, và chỉ
 * lúc ấy — vẽ khác đi là vẽ một thứ file ra không có.
 *
 * `macDinhDuAn` = `settings.phuDeKieu` (04/09): cùng ba tầng mà `sinhAss` và `digestPhuDe` đọc
 * qua `kieuHieuDung` — truyền thiếu nó là preview vẽ mặc định app trong khi băng ra nung mặc
 * định dự án.
 */
export function kieuChuPhuDe(kieu?: KieuPhuDe | null, macDinhDuAn?: KieuPhuDe | null): CaptionStyle {
  const hd = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, kieu);
  return {
    color: hd.color || MAC_DINH_KIEU_PHU_DE.color,
    pill: hd.box,
    pillColor: hd.boxColor || MAC_DINH_KIEU_PHU_DE.boxColor,
    pillOpacity: hd.box ? hd.boxOpacity : 0,
    fontFamily: hd.fontFamily,
    strokeWidth: Math.max(0, hd.strokeWidth),
    strokeColor: hd.strokeColor || MAC_DINH_KIEU_PHU_DE.strokeColor,
    shadow: hd.shadow === true,
    align: hd.align,
  };
}

/**
 * Chuỗi `ctx.font` của phụ đề trên khung đang vẽ — ĐẶT TRƯỚC khi đo, vì `hinhHocPhuDe` ngắt dòng
 * bằng `measureText` của chính ctx ấy.
 *
 * Weight 400 khi không đậm (libass `Bold 0` vẽ nét thường — preview 600 của caption là đậm hơn
 * băng ra), 700 khi đậm; `italic` theo kiểu; `fontId` ⇒ chuỗi CSS của catalog thay họ chữ.
 */
export function fontCssPhuDe(
  kieu: KieuPhuDe | undefined | null,
  chieuCaoKhungPx: number,
  macDinhDuAn?: KieuPhuDe | null,
): string {
  const hd = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, kieu);
  return captionFontCss(coChuPhuDe(kieu, chieuCaoKhungPx, macDinhDuAn), hd.fontFamily, {
    weight: hd.bold ? 700 : 400,
    italic: hd.italic,
    // Họ «script»: chuỗi mặc định mở bằng font NHÚNG — `.ass` mang chính file ấy (`nhungFontNeuCan`), preview = file ra.
    stack: fontPhuDeTheoId(hd.fontId)?.family,
  });
}

/** Cỡ chữ phụ đề trên khung ĐANG VẼ. `ASS_PLAY_RES_Y` = 720 = `REFERENCE_FRAME_HEIGHT`, nên
 *  một hệ số tỉ lệ duy nhất kéo cả cỡ chữ, bề dày viền LẪN hai lề — y như libass ScaledBorderAndShadow. */
export function tiLeKhungPhuDe(chieuCaoKhungPx: number): number {
  return chieuCaoKhungPx > 0 ? chieuCaoKhungPx / ASS_PLAY_RES_Y : 0;
}

/**
 * NGẮT DÒNG THAM LAM theo bề rộng đo được — xem điểm 1 ở đầu file về chỗ nó khác libass.
 *
 * Thân hàm chuyển sang `core/chuHop.ts` (`ngatDong`, HM-FC-19) để lớp chữ trong hộp dùng
 * CHÍNH phép ngắt này thay vì một bản chép thứ hai; tên cũ giữ nguyên cho mọi người gọi hiện có.
 */
export const ngatDongPhuDe = ngatDong;

/** Cỡ chữ px trên khung đang vẽ — MỘT công thức cho cả lượt đặt `ctx.font` lẫn lượt vẽ. */
export function coChuPhuDe(
  kieu: KieuPhuDe | undefined | null,
  chieuCaoKhungPx: number,
  macDinhDuAn?: KieuPhuDe | null,
): number {
  return kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, kieu).fontSize * tiLeKhungPhuDe(chieuCaoKhungPx);
}

export interface HinhHocPhuDe {
  lines: string[];
  fontSizePx: number;
  /** Bề dày `ctx.lineWidth` — đã NHÂN ĐÔI so với `Outline` của ASS, xem `hinhHocPhuDe`. */
  strokeWidthPx: number;
  /** Hộp GIAO CHO `paintCaption`: có hộp nền thì đã nới ra `padY` mỗi phía; không thì ôm sát chữ. */
  box: { x: number; y: number; w: number; h: number };
  /** Đệm dọc phải truyền vào `paintCaption` cùng `box` — 0 khi không có hộp nền. */
  padY: number;
}

/**
 * Chỗ đứng của khối chữ trên khung — hình học ĐẦY ĐỦ để giao thẳng cho `paintCaption`.
 *
 * **Ba hàng của libass, không phải X/Y.** `\an` 1·2·3 neo mép DƯỚI khối chữ cách đáy `MarginV`;
 * 4·5·6 neo TÂM khối vào tâm khung (MarginV không cắn); 7·8·9 neo mép TRÊN cách đỉnh `MarginV`.
 * Ô «Vị trí» của panel (04/09) chỉ chọn một trong ba hàng ấy — đó là lý do hàm này vẫn không
 * nhận toạ độ nào từ ngoài: chỗ đứng là hệ quả của khung + hàng, không phải một điểm tuỳ ý.
 *
 * **Viền ×2.** ASS `Outline` là bề dày đo RA NGOÀI glyph; canvas `strokeText` kẻ đường viền
 * CÂN lên biên glyph — nửa trong bị `fillText` đè mất — nên `lineWidth` phải gấp đôi mới thấy
 * cùng một bề dày. Bản trước truyền thẳng số ASS và preview mảnh bằng nửa băng ra.
 *
 * **Hộp nền.** `BorderStyle 3` của libass tô hộp = khối chữ nới ra `Outline` mỗi phía. Ở đây nới
 * `box` đúng chừng ấy và trả `padY` để `paintCaption` đặt tâm dòng đầu lại đúng chỗ. Không hộp
 * ⇒ `padY` 0, hộp ôm sát chữ, mực viền/bóng tràn ra ngoài như trên khung thật (canvas không xén).
 */
export function hinhHocPhuDe(
  khung: { x: number; y: number; width: number; height: number },
  chu: string,
  kieu: KieuPhuDe | undefined | null,
  style: CaptionStyle,
  doBeRong: (s: string) => number,
  macDinhDuAn?: KieuPhuDe | null,
): HinhHocPhuDe | null {
  const tiLe = tiLeKhungPhuDe(khung.height);
  if (!(tiLe > 0)) return null;
  const hd = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, kieu);
  const fontSizePx = hd.fontSize * tiLe;
  const leNgang = hd.leNgang * tiLe;
  const leDoc = hd.leDoc * tiLe;
  const beRongChoPhep = Math.max(1, khung.width - leNgang * 2);

  const lines = ngatDongPhuDe(captionLines(chu), beRongChoPhep, doBeRong);
  if (lines.length === 0) return null;

  const rongNhat = lines.reduce((m, d) => Math.max(m, doBeRong(d)), 0);
  const cao = captionBlockHeight(fontSizePx, lines.length);

  /* `captionBlockHeight` đo từ TÂM dòng đầu tới tâm dòng cuối cộng một em (xem hàm ấy), mà
     `paintCaption` đặt tâm dòng đầu ở `box.y + padY + fontSize/2` — nên `y + cao` là mép dưới
     thân chữ dòng cuối. Hàng dưới trừ ngược từ đáy; hàng trên cộng từ đỉnh; hàng giữa cân tâm. */
  const y =
    hd.viTri === 'tren' ? khung.y + leDoc
    : hd.viTri === 'giua' ? khung.y + (khung.height - cao) / 2
    : khung.y + khung.height - leDoc - cao;

  const trai =
    style.align === 'left' ? khung.x + leNgang
    : style.align === 'right' ? khung.x + khung.width - leNgang - rongNhat
    : khung.x + (khung.width - rongNhat) / 2;

  const vienAss = Math.max(0, style.strokeWidth) * tiLe;
  const pad = hd.box ? vienAss : 0;

  return {
    lines,
    fontSizePx,
    strokeWidthPx: vienAss * 2,
    box: { x: trai - pad, y: y - pad, w: rongNhat + pad * 2, h: cao + pad * 2 },
    padY: pad,
  };
}

/* Mốc hiệu dụng nhớ theo THAM CHIẾU cue: cue trong store là bất biến (sửa = object mới), nên vòng vẽ 60 lần/giây
   khớp từ nghe ↔ từ hiện đúng một lần cho mỗi bản của cue. */
const NHO_MOC_TU = new WeakMap<CuePhuDe, TuHieuDung[]>();

/**
 * HM-FC-18 — bản vẽ THEO TỪ cho `paintCaption` tại `giay` (giờ cue): trạng thái từng từ (`trangThaiTu` trên
 * `mocTuCue` — CHÍNH cặp hàm `sinhAss` đổi ra `\kf`/`\t`) xếp vào đúng các dòng `hinhHocPhuDe` đã ngắt.
 * Kiểu hiệu dụng 'dong' ⇒ `null` (vẽ y như cũ). Chỗ lệch với libass: chỗ ngắt dòng (điểm 1 đầu file) — tô
 * đúng TỪ, nhưng từ có thể nằm khác dòng ở câu vắt mép.
 */
export function veTheoTuPhuDe(
  cue: CuePhuDe,
  lines: readonly string[],
  giay: number,
  kieu: KieuPhuDe | undefined | null,
  macDinhDuAn?: KieuPhuDe | null,
): VeTheoTu | null {
  const hd = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, kieu);
  if (hd.theoTu === 'dong') return null;
  let ds = NHO_MOC_TU.get(cue);
  if (!ds) {
    ds = mocTuCue(cue);
    NHO_MOC_TU.set(cue, ds);
  }
  const tt = trangThaiTu(ds, giay, hd.theoTu);
  let k = 0;
  const dong = lines.map((line) => line.split(/\s+/).filter(Boolean).map((chu) => ({ chu, tt: tt[k++] ?? 0 })));
  return { kieu: hd.theoTu, dong, mauTo: hd.mauTo };
}
