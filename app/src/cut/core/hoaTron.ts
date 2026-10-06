/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CHẾ ĐỘ HOÀ TRỘN CỦA LỚP PHỦ ẢNH / B-ROLL — MỘT BẢNG LUẬT, BA NGƯỜI ĐỌC (HM-FC-11)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Thả một file light leak / bokeh / bụi phim NỀN ĐEN lên phim cưới, chọn Screen: nền đen biến mất,
 * ánh sáng ăn vào hình. Không có bảng này thì mọi lớp phủ chỉ là `overlay` thường — nền đen của file che
 * kín hình.
 *
 * Ba người đọc file này, cùng một tên chế độ:
 *   · KHUNG XEM — `components/tangHoaTron.ts`: lớp có chế độ vẽ lên một TẦNG canvas riêng mang CSS
 *     `mix-blend-mode` = đúng tên dưới đây (trộn với `<video>` + canvas màu + các lớp dưới nó).
 *   · FILE RA — `engine/chuoiHoaTron.ts`: `lut2` với biểu thức `bieuThucLut2` rồi ghép bằng alpha
 *     của lớp, đúng công thức W3C Compositing: `αs·B(Cb, Cs) + (1 − αs)·Cb`.
 *   · CON DẤU — `addInsDigestOf` nối ô `hoaTron=<tên>` (chỉ khi khác Normal).
 *
 * TÊN = CHỮ CỦA CSS `mix-blend-mode`, cùng nếp với `BlendMode` của tab Thiết kế (`lib/design.ts`):
 * một chế độ chỉ có một tên trong cả app. Nhãn hiện ra là chữ Photoshop (thợ ảnh gọi đúng những chữ ấy).
 *
 * VẮNG = NORMAL, và Normal KHÔNG BAO GIỜ được ghi xuống: lớp chưa ai đụng tới mang đúng hình dạng cũ ⇒
 * add-in không có khoá mới ⇒ argv trùng từng byte ⇒ con dấu y nguyên ⇒ không clip nào stale oan.
 *
 * «ADD» LÀ `plus-lighter` (Porter–Duff cộng sáng: `min(1, Cb + αs·Cs)`), không phải «B = Cb + Cs rồi
 * nội suy theo αs». Lý do: đó là thứ DUY NHẤT trình duyệt vẽ được (CSS không có «add» dạng tách kênh),
 * và cũng là nghĩa tự nhiên với ánh sáng — lớp 50 % cộng NỬA lượng sáng (như «Fill» của Photoshop với
 * Linear Dodge). File ra theo đúng nghĩa ấy: nhân alpha vào màu trước (`premultiply`), rồi cộng.
 *
 * NGUỒN THAM KHẢO: công thức tách kênh là toán công khai của W3C Compositing and Blending Level 1
 * (§ 10.2 «separable blend modes») — cùng bộ mà OpenCut (MIT, `blend.wgsl`) và Concat (AGPL,
 * `compositor.rs`) cài; KHÔNG chép `Darken` của Concat (nó biến pixel trong suốt thành đen). Soft light
 * theo W3C, KHÔNG theo `softlight` của `vf_blend` (công thức khác).
 *
 * File này THUẦN (node nuốt được) — gate so `tronKenh8` với `lut2` của sidecar trên đủ 256×256 cặp.
 */

/** Bảy chế độ ngoài Normal — tên là chữ CSS `mix-blend-mode`. */
export type HoaTron = 'darken' | 'multiply' | 'lighten' | 'screen' | 'plus-lighter' | 'overlay' | 'soft-light';

/** Nhóm theo bảng Layers của Photoshop: làm tối · làm sáng · tương phản (nhãn nhóm dịch ở inspector). */
export type NhomHoaTron = 'toi' | 'sang' | 'tuongPhan';
export const NHOM_HOA_TRON: readonly { nhom: NhomHoaTron; cheDo: readonly HoaTron[] }[] = [
  { nhom: 'toi', cheDo: ['darken', 'multiply'] },
  { nhom: 'sang', cheDo: ['lighten', 'screen', 'plus-lighter'] },
  { nhom: 'tuongPhan', cheDo: ['overlay', 'soft-light'] },
];

export const CAC_HOA_TRON: readonly HoaTron[] = NHOM_HOA_TRON.flatMap((n) => n.cheDo);

/** Nhãn hiện ra — chữ Photoshop, không dịch (cùng luật `BLEND_LABELS` của tab Thiết kế). */
export const NHAN_HOA_TRON: Record<HoaTron | 'normal', string> = {
  normal: 'Normal',
  darken: 'Darken',
  multiply: 'Multiply',
  lighten: 'Lighten',
  screen: 'Screen',
  'plus-lighter': 'Linear Dodge (Add)',
  overlay: 'Overlay',
  'soft-light': 'Soft Light',
};

export function laHoaTron(v: unknown): v is HoaTron {
  return typeof v === 'string' && (CAC_HOA_TRON as readonly string[]).includes(v);
}

/** Vế ĐỌC file dự án / bản vá: giá trị lạ, `'normal'`, rác ⇒ `undefined` (= Normal). */
export function docHoaTron(v: unknown): HoaTron | undefined {
  return laHoaTron(v) ? v : undefined;
}

/**
 * Họ lớp nào CÓ chế độ hoà trộn: chỉ ẢNH và B-ROLL. Chữ là PNG đã vẽ sẵn nền pill; lớp hiệu chỉnh không
 * có pixel riêng. Inspector hỏi hàm này để KHÔNG bày ô «Hoà trộn» cho họ khác (nút chết — lớp hiệu chỉnh
 * cũng đi qua `OverlayInspector`).
 */
export function coHoaTron(type: string): boolean {
  return type === 'image' || type === 'video';
}

/**
 * Chế độ HIỆU DỤNG của một lớp — `null` = Normal. Ba người đọc (khung xem · file ra · con dấu) cùng hỏi
 * hàm này; họ không có chế độ (`coHoaTron`) luôn là Normal, kể cả khi file dự án ghi bậy.
 */
export function hoaTronCua(ov: { type: string; hoaTron?: unknown }): HoaTron | null {
  if (!coHoaTron(ov.type)) return null;
  return laHoaTron(ov.hoaTron) ? ov.hoaTron : null;
}

/** Chế độ này cộng ánh sáng đã NHÂN ALPHA (plus-lighter) thay vì nội suy theo alpha. */
export function laCongSang(m: HoaTron): boolean {
  return m === 'plus-lighter';
}

/*
 * ═══ HAI BẢN CỦA CÙNG MỘT CÔNG THỨC — gate canh chúng trùng nhau trên cả 65 536 cặp ═══
 * `x` = kênh của NỀN (Cb), `y` = kênh của LỚP (Cs; với plus-lighter là Cs·αs đã nhân), 0…255.
 * Thứ tự phép tính trong hai bản giống hệt nhau (cùng double IEEE) — sửa một bản thì sửa bản kia,
 * `check:cut:hoatron` khối A đỏ ngay ô đầu tiên lệch.
 */

/** Bản JS — tham chiếu của gate và của phép đo chất lượng. */
export function tronKenh8(m: HoaTron, x: number, y: number): number {
  let r: number;
  switch (m) {
    case 'darken':
      return Math.min(x, y);
    case 'lighten':
      return Math.max(x, y);
    case 'multiply':
      r = Math.floor((x * y) / 255 + 0.5);
      break;
    case 'screen':
      r = Math.floor(x + y - (x * y) / 255 + 0.5);
      break;
    case 'plus-lighter':
      return Math.min(x + y, 255);
    case 'overlay':
      r = x <= 127 ? Math.floor((2 * x * y) / 255 + 0.5) : Math.floor(255 - (2 * (255 - x) * (255 - y)) / 255 + 0.5);
      break;
    case 'soft-light':
      r =
        y <= 127
          ? Math.floor(x - ((255 - 2 * y) * x * (255 - x)) / 65025 + 0.5)
          : Math.floor(x + ((2 * y - 255) * ((x <= 63 ? ((((16 * x) / 255 - 12) * x) / 255 + 4) * x : 255 * Math.sqrt(x / 255)) - x)) / 255 + 0.5);
      break;
  }
  return Math.min(255, Math.max(0, r));
}

/**
 * Bản ffmpeg — biểu thức cho `lut2=c0=…:c1=…:c2=…` (bảng 256×256 dựng MỘT lần lúc mở graph, mỗi pixel
 * chỉ còn một phép tra). Bọc trong nháy đơn ở chỗ gọi: bên trong có dấu phẩy.
 */
export function bieuThucLut2(m: HoaTron): string {
  switch (m) {
    case 'darken':
      return 'min(x,y)';
    case 'lighten':
      return 'max(x,y)';
    case 'multiply':
      return 'clip(floor(x*y/255+0.5),0,255)';
    case 'screen':
      return 'clip(floor(x+y-x*y/255+0.5),0,255)';
    case 'plus-lighter':
      return 'min(x+y,255)';
    case 'overlay':
      return 'clip(if(lte(x,127),floor(2*x*y/255+0.5),floor(255-2*(255-x)*(255-y)/255+0.5)),0,255)';
    case 'soft-light':
      return (
        'clip(if(lte(y,127),floor(x-(255-2*y)*x*(255-x)/65025+0.5),' +
        'floor(x+(2*y-255)*(if(lte(x,63),((16*x/255-12)*x/255+4)*x,255*sqrt(x/255))-x)/255+0.5)),0,255)'
      );
  }
}
