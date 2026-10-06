/**
 * HIỆU ỨNG CẤP LAYER TRÊN CANVAS 2D — bóng · quầng · bóng nước · viền hộp · nền viên nhộng.
 *
 * Hàm thuần canvas2d, KHÔNG biết Fabric: mọi lớp con trong `doiTuong.ts` gọi chúng bên trong
 * `_render(ctx)` — tức đúng MỘT chỗ vẽ hiệu ứng cho cả khung xem lẫn file xuất. Bản cũ có ba
 * cách vẽ bóng (text-shadow · box-shadow · filter drop-shadow) cho màn hình và một cách thứ tư
 * (shadowBlur canvas) cho file; nay chỉ còn cách thứ tư, ở cả hai nơi.
 *
 * ĐƠN VỊ. Mọi số trong model là PX KHUNG BIÊN TẬP (design.ts khối fx); `k` = fxScale (1 trên
 * màn hình; đường xuất dựng ở khổ khung sửa rồi nhân CTM nên cũng 1 — xem `xuat.ts`). Nhưng bóng
 * của canvas đo bằng PX THIẾT BỊ và KHÔNG ăn CTM (retina 2×, `viewportTransform` của Fabric,
 * multiplier lúc xuất) — nên mỗi hàm đọc CTM hiện tại (`ctmCua`) để nhân thang `s` và quay
 * offset theo góc `goc` của layer (CSS `filter` áp bóng TRƯỚC transform nên bóng xoay theo hình;
 * đường xuất cũ `fxStamp` cũng quay — giữ đúng nghĩa đó).
 *
 * σ. `blur` của model đọc theo nghĩa `text-shadow`/`box-shadow` (blur-radius = 2σ), và canvas
 * `shadowBlur` cũng cho σ = giá trị/2 — nên `shadowBlur = blur · k · s`, không quy đổi. Cùng số
 * đường xuất cũ đã nghiệm thu G1–G7 (`engine/tests/test_g1g7_man_hinh_khop_file.py`).
 *
 * CHIÊU VẼ-XA. Để có RIÊNG cái bóng (không có nội dung đè lên trong cùng một lệnh), nội dung được
 * vẽ HẲN ra ngoài canvas rồi `shadowOffset` kéo bóng về chỗ thật — bản cũ đã dùng và đo sống
 * trên WKWebView. Offset «xa» phải là vector đã quay theo CTM, xem `veVoiBongQuang`.
 */
import { glowOf, type BorderFx, type LayerEffects, type ReflectionFx } from '../../lib/design';
import { hexToRgba, strokePosOf } from '../../lib/designCss';
import { vienNgoaiPx } from '../../lib/designLopPro';
import { getLang, translate } from '../../lib/i18n';

export interface Hop {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Ctx = CanvasRenderingContext2D;

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — caller đưa `message` ra toast / ô lỗi.
 *  Khoá tiếng Anh, bản VI ở `i18n.retouch.ts` (khối câu lỗi vẽ/xuất Thiết kế); tên `tr` để
 *  `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

/** Thang đều + góc quay của CTM hiện tại (px cảnh → px thiết bị). */
export function ctmCua(ctx: Ctx): { s: number; goc: number } {
  const m = ctx.getTransform();
  return { s: Math.hypot(m.a, m.b) || 1, goc: Math.atan2(m.b, m.a) };
}

/** Đường hộp bo góc (không fill/stroke) — `r` kẹp theo nửa cạnh ngắn như `roundRectD` cũ. */
export function duongHopBo(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (rr <= 0.01) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

/** Viền hộp theo VỊ TRÍ NÉT (D.24): outside = vòng ngoài, inside = vòng trong, center = đè mép. */
export function veVienHop(ctx: Ctx, hop: Hop, radius: number, b: BorderFx, k: number): void {
  if (!b.on || b.width <= 0) return;
  const pos = strokePosOf(b.pos);
  const bw = b.width * k;
  ctx.save();
  ctx.strokeStyle = b.color;
  ctx.lineWidth = bw;
  const inf = bw / 2;
  if (pos === 'outside') duongHopBo(ctx, hop.x - inf, hop.y - inf, hop.w + 2 * inf, hop.h + 2 * inf, radius > 0 ? radius + inf : 0);
  else if (pos === 'inside') duongHopBo(ctx, hop.x + inf, hop.y + inf, hop.w - 2 * inf, hop.h - 2 * inf, Math.max(0, radius - inf));
  else duongHopBo(ctx, hop.x, hop.y, hop.w, hop.h, radius);
  ctx.stroke();
  ctx.restore();
}

/**
 * Lề (px cảnh) mà bóng + quầng có thể tràn khỏi hộp nội dung — 3σ + |offset| + 2.
 * HM-RT-29: cộng phần VIỀN THEO HÌNH thò ra ngoài mép (bóng/quầng dựng từ nội dung ĐÃ có viền — viền
 * sticker có bóng, đúng Photoshop). Viền tắt ⇒ +0, số cũ nguyên vẹn.
 */
export function leBongQuang(fx: LayerEffects, k: number): number {
  let m = 0;
  const g = glowOf(fx);
  if (g.on) m = Math.max(m, g.blur * k * 1.5 + 2);
  const sh = fx.shadow;
  if (sh.on) m = Math.max(m, sh.blur * k * 1.5 + Math.max(Math.abs(sh.dx), Math.abs(sh.dy)) * k + 2);
  const vn = vienNgoaiPx(fx, k);
  if (vn > 0) m += vn + 2;
  return Math.ceil(m);
}

export function coBongQuang(fx: LayerEffects): boolean {
  return fx.shadow.on || glowOf(fx).on;
}

interface Tam {
  cv: HTMLCanvasElement;
  c: Ctx;
  /** Góc trên-trái của canvas tạm trong hệ CỤC BỘ (px cảnh). */
  x0: number;
  y0: number;
  /** Khổ px thiết bị. */
  W: number;
  H: number;
  s: number;
}

/**
 * Canvas tạm ở độ phân giải THIẾT BỊ bao trọn `hop` nới thêm `le`, CTM đặt sẵn sao cho vẽ lên nó
 * bằng toạ độ CỤC BỘ (chưa xoay) của layer. Người gọi đóng dấu lại lên ctx thật bằng `dongDau`;
 * ctx thật đang mang phép quay của layer nên tấm tạm tự xoay theo.
 */
export function canvasTam(s: number, hop: Hop, le: number): Tam {
  const x0 = hop.x - le;
  const y0 = hop.y - le;
  const W = Math.max(1, Math.ceil((hop.w + 2 * le) * s));
  const H = Math.max(1, Math.ceil((hop.h + 2 * le) * s));
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  if (!c) throw new Error(tr('Could not open a temporary 2D canvas for the layer effect.'));
  c.setTransform(s, 0, 0, s, -x0 * s, -y0 * s);
  return { cv, c, x0, y0, W, H, s };
}

function dongDau(ctx: Ctx, t: Tam, dx = 0): void {
  ctx.drawImage(t.cv, t.x0 + dx, t.y0, t.W / t.s, t.H / t.s);
}

/** Một bước của bản vẽ ở độ đặc < 1: `nd` = NỘI DUNG (nhân độ đặc), `fx` = hiệu ứng lớp (giữ đặc). */
export type BuocDac = readonly ['nd' | 'fx', (c: Ctx) => void];

/**
 * VẼ LAYER Ở ĐỘ ĐẶC `dac` < 1 (LAYER-PRO — «Fill» của Photoshop).
 *
 * Hai luật, cả hai đã đo ở `src/tukiem/layerPro.ts`:
 *   · NỘI DUNG NHÂN THEO CỤM (P2). Mỗi bước `nd` vẽ ĐẶC lên một tấm riêng rồi mới nhân `dac` một lần —
 *     nhân alpha từng nhát thì chỗ nét chữ chồng ruột chữ, chữ chồng nền viên nhộng ra đậm gấp rưỡi.
 *   · MỌI THỨ QUA MỘT TẤM DẤU (P3). Ghép một tấm đã nhân với vài nét vector vẽ THẲNG lên ctx là màn
 *     hình ≠ file: khung xem vẽ vào cache Fabric (không xoay, lưới nguyên) rồi mới xoay cả tấm, file
 *     vẽ thẳng có xoay — chỗ tấm gặp nét vector lệch nhau 700–900 px ở hình xoay 20° (đo 24/09). Nên
 *     cả nội dung lẫn viền hiệu ứng được ghép vào tấm T (cùng hình học với các tấm nội dung ⇒ ghép
 *     không lấy mẫu lại), rồi T đóng dấu MỘT lần — đúng cách đường bóng/quầng vẫn làm, đường đã đo
 *     màn hình = file 0 px.
 * Gọi chỉ khi `dac < 1`; `dac = 1` các lớp đi đường cũ nguyên từng lệnh.
 */
export function veDac(ctx: Ctx, hop: Hop, le: number, dac: number, buoc: readonly BuocDac[]): void {
  const { s } = ctmCua(ctx);
  const T = canvasTam(s, hop, le);
  for (const [loai, ve] of buoc) {
    if (loai === 'fx') {
      ve(T.c);
      continue;
    }
    if (dac <= 0) continue;
    const G = canvasTam(s, hop, le);
    ve(G.c);
    T.c.save();
    T.c.setTransform(1, 0, 0, 1, 0, 0);
    T.c.globalAlpha = dac;
    T.c.drawImage(G.cv, 0, 0);
    T.c.restore();
    G.cv.width = 1;
    G.cv.height = 1;
  }
  dongDau(ctx, T);
  T.cv.width = 1;
  T.cv.height = 1;
}

/**
 * Vẽ `ve` kèm QUẦNG (F9) + BÓNG. Thứ tự đóng dấu: bóng → quầng → nội dung, đúng thứ tự chuỗi
 * `drop-shadow` cũ (quầng khai trước nên NẰM TRÊN bóng, dưới nội dung). Không hiệu ứng nào bật
 * thì gọi thẳng `ve(ctx)` — không tốn một canvas tạm nào cho layer thường.
 *
 * `veDac` (LAYER-PRO, tuỳ chọn): bản vẽ nội dung ở ĐỘ ĐẶC < 1. Bóng/quầng vẫn dựng từ `ve` (đặc) —
 * đúng Photoshop: Fill không làm nhạt hiệu ứng lớp, Fill 0 % + bóng đổ = chỉ còn cái bóng — rồi nội
 * dung vẽ bằng `veDac` thay cho tấm dấu đặc. Vắng `veDac` ⇒ đường cũ nguyên từng lệnh.
 */
export function veVoiBongQuang(ctx: Ctx, fx: LayerEffects, k: number, hop: Hop, ve: (c: Ctx) => void, veDac?: (c: Ctx) => void): void {
  const g = glowOf(fx);
  const sh = fx.shadow;
  if (!g.on && !sh.on) {
    (veDac ?? ve)(ctx);
    return;
  }
  const { s, goc } = ctmCua(ctx);
  const le = leBongQuang(fx, k);
  const t = canvasTam(s, hop, le);
  ve(t.c);
  /* Dời nội dung đi OFF px cảnh dọc trục x CỤC BỘ: trong hệ thiết bị đó là vector OFF·s theo góc
     `goc`, và ≥ 2·(rộng + cao) nên tấm dời nằm trọn ngoài canvas ở mọi góc — trên canvas chỉ còn
     bóng. shadowOffset = (dời ngược lại) + (offset bóng đã quay theo layer), tất cả px thiết bị. */
  const OFF = (2 * (ctx.canvas.width + ctx.canvas.height)) / s + hop.w + 2 * le + 64;
  const cos = Math.cos(goc);
  const sin = Math.sin(goc);
  const dau = (color: string, blur: number, dx: number, dy: number): void => {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * k * s;
    ctx.shadowOffsetX = ((OFF + dx * k) * cos - dy * k * sin) * s;
    ctx.shadowOffsetY = ((OFF + dx * k) * sin + dy * k * cos) * s;
    dongDau(ctx, t, -OFF);
    ctx.restore();
  };
  if (sh.on) dau(hexToRgba(sh.color, sh.opacity), sh.blur, sh.dx, sh.dy);
  if (g.on) dau(hexToRgba(g.color, g.opacity), g.blur, 0, 0);
  if (veDac) veDac(ctx);
  else dongDau(ctx, t);
}

/**
 * CHỈ BÓNG của `ve`, không nội dung — cho bóng NÂNG lúc kéo (C.1: drop-shadow 0/10/24 rgba(0,0,0,.28)
 * cộng thêm bóng riêng, thả là mất). Vẽ TRƯỚC nội dung thật; nội dung vẽ đè sau như thường.
 */
export function veBongRieng(ctx: Ctx, hop: Hop, ve: (c: Ctx) => void, color: string, blur: number, dx: number, dy: number): void {
  const { s, goc } = ctmCua(ctx);
  const le = Math.ceil(blur * 1.5 + Math.max(Math.abs(dx), Math.abs(dy)) + 2);
  const t = canvasTam(s, hop, le);
  ve(t.c);
  const OFF = (2 * (ctx.canvas.width + ctx.canvas.height)) / s + hop.w + 2 * le + 64;
  const cos = Math.cos(goc);
  const sin = Math.sin(goc);
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * s;
  ctx.shadowOffsetX = ((OFF + dx) * cos - dy * sin) * s;
  ctx.shadowOffsetY = ((OFF + dx) * sin + dy * cos) * s;
  dongDau(ctx, t, -OFF);
  ctx.restore();
}

/**
 * BÓNG NƯỚC (reflection): bản lật dọc của `ve` đặt dưới hộp cách `gap` (âm được), mặt nạ gradient
 * đặc ở mép tiếp giáp, tan hết ở `size` chiều cao. Vẽ SAU nội dung — bản DOM cũ đặt clone sau
 * trong cây nên khi gap âm chồng lên nhau, bóng nước nằm TRÊN; giữ nguyên.
 */
export function veBongNuoc(ctx: Ctx, r: ReflectionFx, k: number, hop: Hop, ve: (c: Ctx) => void, thoRa = 0): void {
  if (!r.on || hop.w <= 0 || hop.h <= 0) return;
  const { s } = ctmCua(ctx);
  // `thoRa` (HM-RT-29) = phần viền theo hình thò khỏi hộp (`vienNgoaiPx`); 0 ⇒ lề 2 như trước.
  const t = canvasTam(s, hop, 2 + thoRa);
  ve(t.c);
  const yDay = hop.y + hop.h;
  const yTan = yDay - hop.h * Math.max(0.01, r.size);
  t.c.globalCompositeOperation = 'destination-in';
  const grad = t.c.createLinearGradient(0, yDay, 0, yTan);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  t.c.fillStyle = grad;
  t.c.fillRect(t.x0, t.y0, t.W / s, t.H / s);
  const gap = r.gap * k;
  ctx.save();
  ctx.globalAlpha *= r.opacity;
  // Lật quanh mép dưới rồi hạ xuống `gap`: y' = 2·yDay + gap − y.
  ctx.translate(0, 2 * yDay + gap);
  ctx.scale(1, -1);
  dongDau(ctx, t);
  ctx.restore();
}

/** Chiều cao bóng nước phải chừa trong cache của object (px cảnh). */
export function leBongNuoc(r: ReflectionFx, hopH: number, k: number): number {
  return r.on ? Math.ceil(hopH + Math.abs(r.gap * k) + 2) : 0;
}
