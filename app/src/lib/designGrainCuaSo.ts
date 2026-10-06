/**
 * CỬA SỔ CHO RUN VẼ RÁP (feTurbulence) — CHIA THEO TRẦN DIỆN TÍCH FILTER CỦA WEBKIT.
 *
 * ==============================================================================================
 * SỰ CỐ MODULE NÀY SINH RA ĐỂ CHỮA (27/08/2026 — «brush mất khỏi file xuất»)
 * ==============================================================================================
 * Đại ca xuất ảnh 6336×7920 (50,2 MP) có MỘT nét bút chì (kit `pencil`, grain 0.5): file ra
 * CÓ text + emoji + ảnh chèn (kể cả mặt nạ cắt vát), MẤT SẠCH nét brush — không một dòng lỗi.
 * Đường raster per-layer (designRaster) vẽ run ráp bằng MỘT tài liệu SVG có
 * feTurbulence + feDisplacementMap với vùng filter khai FULL-KHUNG `x=0 y=0 w h`. Đo thật trên
 * WKWebView máy này (harness `app/scripts/webkit/wk_harness.swift` + wk_a2_*.html, 27/08/2026,
 * macOS Darwin 27):
 *
 *   · tài liệu filter 3168×3960 (12,5 MP) ✔ · 4104×4104 (16,84 MP) ✔
 *   · 6336×2700 (17,1 MP) ✘ TRẮNG        · 6336×7920 (50,2 MP) ✘ TRẮNG
 *   · CÙNG tài liệu 6336×7920 KHÔNG filter ✔ — chết là do FILTER, không do khổ SVG
 *   · `<img>.onload` VẪN NỔ BÌNH THƯỜNG ở ca chết — WebKit từ chối cấp buffer cho filter thì
 *     nó bỏ render NHÓM CÓ FILTER (đúng spec SVG «filter fail = element không vẽ»), ảnh còn
 *     lại trong suốt. Không có lỗi nào để bắt: đây là một ca «chết decode lặng lẽ» nữa,
 *     cùng họ với trần canvas (§C-29 of `docs/BAY-RETOUCH.md` — canvas quá khổ trả canvas rỗng).
 *
 * Trần nằm giữa 16,84 và 17,1 MP — đúng cỡ buffer 4096×4096 của WebKit. Và điểm chết người:
 * vùng filter tính theo con số KHAI trong markup, không theo viewport — nên đường «chia dải»
 * cũ (viewBox trượt dọc nhưng filter vẫn khai full-khung) đo được là VẪN CHẾT ở bề ngang 6336
 * (`B_song_6336: false`). Tức mọi ảnh xuất > ~17 MP có nét cọ ráp đều mất nét, dù có dải.
 *
 * ==============================================================================================
 * CÁCH CHỮA — CỬA SỔ THEO TRẦN DIỆN TÍCH, VÙNG FILTER = LÕI + PAD
 * ==============================================================================================
 * Mỗi run ráp vẽ bằng NHIỀU tài liệu cửa sổ: viewport = LÕI (các lõi ghép khít, không chồng),
 * vùng filter = lõi NỞ thêm `pad` hai đầu dọc — blur/displacement ở mép lõi vẫn đủ hàng xóm,
 * và lúc drawImage KHÔNG phải crop gì (đuôi blur ngoài lõi bị viewport cắt sẵn, không có
 * vùng nào bị dán hai lần). Ba điều kiện giữ cho ranh cửa sổ không lộ vết — ĐÃ ĐO, không đoán:
 *
 *   1. feTurbulence sinh nhiễu theo HỆ TOẠ ĐỘ USER (userSpaceOnUse), không theo gốc vùng
 *      filter — hai cửa sổ khai vùng khác nhau vẫn CÙNG PHA nhiễu, miễn cùng seed + tần số.
 *   2. `pad ≥ 3σ + scale/2 + 2`: 3σ phủ 99,7% Gaussian; scale/2 là xô lệch tối đa của
 *      feDisplacementMap; +2 cho phần lấy mẫu ở mép.
 *   3. Đo khớp pixel bản-cửa-sổ vs bản-một-tài-liệu ở 2000×2400 (dưới trần, có đối chứng):
 *      lệch trung bình 0,109/255, hàng ranh tệ nhất 0,52/255 — dưới mọi ngưỡng mắt thấy.
 *
 * THE CAP IS A MEASURED CONSTANT — §B-5 of `docs/BAY-RETOUCH.md` (a measured constant expires
 * silently): measured 27/08/2026 in WKWebView on macOS (Darwin 27), on Boss's machine, with the
 * harness above. 12 MP sits ~30% below the last working size of 16.84 MP so the constant is not on
 * the cliff edge; the cost is only ~1 extra decode per 12 MP — total decoded area barely changes.
 *
 * Module này là LÁ THUẦN (không DOM, không React ở lúc import) — gate
 * `scripts/retouch/check-grain-kholon.ts` chạy nó thẳng bằng tsx trên node, và designRaster
 * là người dùng duy nhất còn lại. Đổi cấu trúc filter ở đây thì đổi cả bên gate.
 */
import { grainFrequency } from './brushKit';

/**
 * Trần DIỆN TÍCH (px) một vùng filter SVG được khai trong markup — số đo 27/08/2026 ở trên.
 * KHÔNG nâng lên sát 16,8 MP nếu chưa đo lại trên đúng WebKit đang giao cho khách.
 */
export const TRAN_DIEN_TICH_FILTER = 12_000_000;

/** Sàn chiều cao lõi (px): mỏng hơn nữa thì số tài liệu bùng nổ mà pad nuốt hết diện tích. */
const SAN_LOI_PX = 64;

/** Một cửa sổ: lõi [top, top+h) ghép khít với hàng xóm; vùng filter nở `pad` mỗi đầu dọc. */
export interface CuaSoGrain {
  top: number;
  h: number;
  pad: number;
}

/** Pad dọc đủ cho blur + displacement của một run — xem điều kiện 2 ở đầu file. */
export function padGrainPx(sigma: number, grainPx: number): number {
  return Math.ceil(3 * Math.max(0, sigma) + Math.max(0, grainPx) / 2 + 2);
}

/**
 * Chia đoạn dọc [top, top+viewH) thành các lõi sao cho MỌI vùng filter (lõi + 2·pad) ≤ trần.
 *
 * Lõi chia ĐỀU (không phải «cắt khúc maxH rồi mẩu vụn cuối»): mẩu cuối mỏng vài chục px sẽ có
 * tỉ lệ pad/lõi tệ nhất và là chỗ ranh dễ lộ nhất — chia đều thì mọi ranh cùng một chất lượng.
 * Khi cả đoạn lọt trần thì trả ĐÚNG MỘT cửa sổ = hành vi cũ, ảnh nhỏ không trả thêm giá nào.
 */
export function chiaCuaSoGrain(
  w: number,
  top: number,
  viewH: number,
  sigma: number,
  grainPx: number,
): CuaSoGrain[] {
  if (viewH <= 0 || w <= 0) return [];
  let pad = padGrainPx(sigma, grainPx);
  const tranH = Math.floor(TRAN_DIEN_TICH_FILTER / w);
  let loiMax = tranH - 2 * pad;
  if (loiMax < SAN_LOI_PX) {
    /* σ quá lớn so với bề ngang (cọ khổng lồ trên ảnh cực rộng): kẹp pad để lõi còn sống.
       Đuôi blur bị cắt sớm hơn 3σ một chút — ranh có thể mờ nhẹ, vẫn hơn vô hạn tài liệu
       hoặc quay về một tài liệu vượt trần TRẮNG TOÀN BỘ nét. */
    pad = Math.max(0, Math.floor((tranH - SAN_LOI_PX) / 2));
    loiMax = tranH - 2 * pad;
    if (loiMax <= 0) {
      // w một mình đã nuốt cả trần (không xảy ra dưới trần cạnh 16384, nhưng đừng chia cho 0).
      return [{ top, h: viewH, pad: 0 }];
    }
  }
  const soCua = Math.max(1, Math.ceil(viewH / loiMax));
  const out: CuaSoGrain[] = [];
  for (let i = 0; i < soCua; i += 1) {
    const a = top + Math.floor((i * viewH) / soCua);
    const b = top + Math.floor(((i + 1) * viewH) / soCua);
    if (b > a) out.push({ top: a, h: b - a, pad });
  }
  return out;
}

/**
 * RUỘT filter của một run ráp — chép NGUYÊN cấu trúc từ `PaintContent` (DesignOverlay):
 * ráp trước (displacement), ruột lấm tấm nâng nền 0.55, mềm sau (blur). Đổi filter bên overlay
 * thì đổi ở đây — và đổi ở đây thì gate check-grain-kholon đối chiếu lại các bất biến pha.
 * Khác DUY NHẤT với bản cũ trong designRaster: vùng filter khai theo CỬA SỔ, không full-khung —
 * chính con số full-khung là thứ giết cả run ở ảnh > ~17 MP (đầu file).
 */
export function taiLieuGrainCuaSo(
  w: number,
  cs: CuaSoGrain,
  run: { sigma: number; grainPx: number },
  paths: string,
): string {
  const soft = run.sigma > 0.05;
  const blur = soft ? `<feGaussianBlur in="pkSpeckled" stdDeviation="${run.sigma}"/>` : '';
  const fy = cs.top - cs.pad;
  const fh = cs.h + 2 * cs.pad;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${cs.h}" ` +
    `viewBox="0 ${cs.top} ${w} ${cs.h}">` +
    `<filter id="f" filterUnits="userSpaceOnUse" x="0" y="${fy}" width="${w}" height="${fh}">` +
    `<feTurbulence type="fractalNoise" baseFrequency="${grainFrequency(run.grainPx)}" numOctaves="3" seed="7" result="pkNoise"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="pkNoise" scale="${run.grainPx}" xChannelSelector="R" yChannelSelector="G" result="pkRough"/>` +
    `<feComponentTransfer in="pkNoise" result="pkGrain"><feFuncA type="linear" slope="0.45" intercept="0.55"/></feComponentTransfer>` +
    `<feComposite in="pkRough" in2="pkGrain" operator="in" result="pkSpeckled"/>` +
    blur +
    `</filter><g filter="url(#f)">${paths}</g></svg>`
  );
}
