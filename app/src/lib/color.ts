/**
 * SỐ HỌC MÀU — hex ↔ RGB ↔ HSV. Hàm thuần, không React, không DOM (tách 26/08).
 *
 * Nguyên khối này ở trong `components/ColorPickerPopover.tsx` (1 367 dòng) cho tới 26/08. Nó
 * không có JSX, không hook, không `document` — đúng loại mã mà luật của repo bắt phải ra file
 * `.ts` riêng. Lượt tách **không đổi một ký tự nào trong thân hàm**, và chú thích đi theo mã
 * sang đây nguyên vẹn.
 *
 * ==============================================================================================
 * BA HÀM «CŨNG ĐỔI MÀU» Ở NƠI KHÁC — CỐ Ý KHÔNG GỘP VÀO ĐÂY
 * ==============================================================================================
 * Chúng trông như bản chép lười của `parseHex` dưới đây. Đo lại 26/08: **cả ba nhận đầu vào
 * khác nhau và trả kết quả khác nhau ở ca lỗi**, nên gộp là ĐỔI HÀNH VI, không phải dọn rác.
 *
 *   · `components/panels/AiPanel.tsx hexToRgb()` — chỉ nhận **6 ký tự**, không nhận `#abc`, và
 *     trả tuple `[r,g,b]`. Cho nó dùng `parseHex` là `#abc` bỗng đọc được, tức chuỗi gọi tên màu
 *     trong câu lệnh AI đổi kết quả ở những đầu vào hôm nay đang bị từ chối.
 *   · `components/DesignOverlay.tsx hexToRgba()` — **bắt buộc có `#`**, và khi không đọc được
 *     thì **trả nguyên chuỗi vào** (để `rgba(...)`/tên màu người dùng dán vẫn đi tiếp). Ở đây
 *     `parseHex` trả `null` và `normHex` trả trắng — hai đường lùi khác hẳn nhau.
 *   · `components/panels/ColorPanel.tsx hsv()` — không cùng bài toán: nó nhận s/v theo thang
 *     **0..1** và trả một chuỗi CSS `hsl(...)`, còn `Hsv` dưới đây là thang **0..100** số nguyên
 *     kiểu ô H/S/B của Photoshop.
 *
 * Muốn gộp thật thì phải quyết định TRƯỚC mỗi ca lỗi nên ra gì, rồi mới sửa — đừng gộp vì hai
 * hàm trông giống nhau.
 */
import { clamp } from './clamp';

/** 0..255, số nguyên — đúng cái mà một mã hex chứa được, không hơn. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** h 0..359 · s 0..100 · v 0..100, tất cả nguyên (như ô H/S/B của Photoshop). */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

/** Sắc là một VÒNG: 361° là 1°, −1° là 359°. Kẹp hai đầu dựng lên một bức tường không có thật. */
export const wrap360 = (deg: number) => ((deg % 360) + 360) % 360;

/**
 * Chấp nhận `#abc`, `abc`, `#aabbcc`, `aabbcc`, hoa hay thường, có khoảng trắng thừa.
 *
 * Dạng 3 ký tự nở ra bằng cách LẶP mỗi ký tự (`#abc` → `#aabbcc`), không phải chèn số 0. Đây là
 * quy tắc của CSS: `#fff` là trắng tinh, còn `#0f0f0f` gần như đen — nhầm hai cái là biến ô
 * trắng nhanh nhất thành ô đen.
 */
const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseHex(text: string): Rgb | null {
  const m = HEX_RE.exec(text.trim());
  if (!m) return null;
  const d = m[1];
  const full = d.length === 3 ? d[0] + d[0] + d[1] + d[1] + d[2] + d[2] : d;
  const n = Number.parseInt(full, 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

export const byteHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');

export const rgbToHex = ({ r, g, b }: Rgb) => `#${byteHex(r)}${byteHex(g)}${byteHex(b)}`;

/**
 * Đổi MỘT kênh. Viết ba nhánh tường minh chứ không `{ ...rgb, [k]: n }`: khoá tính toán mang kiểu
 * hợp `'r' | 'g' | 'b'` làm TypeScript suy ra một chữ ký chỉ mục, và kết quả tuy vẫn gán được vào
 * `Rgb` nhưng mất luôn phép kiểm "đã ghi đúng ba kênh chưa" — thứ duy nhất bắt được lỗi gõ nhầm ở
 * chỗ này.
 */
export const withChannel = (rgb: Rgb, k: keyof Rgb, n: number): Rgb => ({
  r: k === 'r' ? n : rgb.r,
  g: k === 'g' ? n : rgb.g,
  b: k === 'b' ? n : rgb.b,
});

/**
 * Hex về dạng chuẩn `#rrggbb` thường.
 *
 * Trả TRẮNG khi chuỗi vào không đọc được — cùng giá trị dự phòng với `bgrToHex` bên
 * `BackgroundPanel.tsx` (`[1,1,1]`). Hai chỗ dự phòng khác nhau nghĩa là nạp một preset hỏng thì
 * ô màu và tấm nền nói hai màu khác nhau.
 */
const WHITE = '#ffffff';
export const normHex = (text: string) => {
  const rgb = parseHex(text);
  return rgb ? rgbToHex(rgb) : WHITE;
};

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = h * 60;
  }
  return {
    // `wrap360` sau khi làm tròn: 359.6 làm tròn thành 360, và 360 phải là 0.
    h: wrap360(Math.round(h)),
    s: max === 0 ? 0 : Math.round((d / max) * 100),
    v: Math.round((max / 255) * 100),
  };
}

/**
 * Bản `f(n)` của HSV→RGB (Wikipedia), không phải phép rẽ sáu nhánh theo cung.
 *
 * Sáu nhánh có sáu chỗ để gõ nhầm một biến, và cái nhầm ấy chỉ hiện ra ở đúng một phần sáu vòng
 * sắc — tức là ở một góc mà người kiểm thử có thể không bao giờ kéo tới. Bản này không có nhánh
 * nào, và `k` luôn không âm vì `n + h/60 ∈ [1, 11)` trước khi lấy `% 6`.
 */
export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const sat = s / 100;
  const val = v / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(val * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return { r: f(5), g: f(3), b: f(1) };
}

export const hsvToHex = (hsv: Hsv) => rgbToHex(hsvToRgb(hsv));

/**
 * Hex → HSV, GIỮ LẠI sắc (và độ bão hoà) khi hex không nói được chúng.
 *
 * V = 0 ⇒ cả 360×101 bộ (H,S) đều cho #000000; S = 0 ⇒ cả 360 sắc đều cho cùng một mức xám. Ở
 * hai chỗ đó `atan2` của không gian màu không có câu trả lời, và trả 0 là BỊA ra màu đỏ. Giữ
 * lại số cũ để kéo xuống đen rồi kéo lên vẫn ra đúng màu đang dò — đây là hành vi người dùng
 * Photoshop trông đợi, và là lý do component này giữ HSV trong state chứ không suy lại từ hex
 * mỗi khung hình.
 */
export function hsvFromHex(hex: string, keepH: number, keepS: number): Hsv {
  const raw = rgbToHsv(parseHex(hex) ?? { r: 255, g: 255, b: 255 });
  if (raw.v === 0) return { h: keepH, s: keepS, v: 0 };
  if (raw.s === 0) return { ...raw, h: keepH };
  return raw;
}

/**
 * Chấm đánh dấu ô màu đang chọn phải đọc được TRÊN CHÍNH màu đó, nên nó không dùng token nào:
 * token là màu của giao diện, còn ở đây nền là màu tuỳ ý người dùng chọn.
 *
 * Ngưỡng 0.55 trên luma sRGB (không tuyến tính hoá) — cao hơn 0.5 vì mắt người thấy chữ đen trên
 * nền vừa vừa dễ hơn chữ trắng: ở #808080 (luma 0.50) chấm đen tương phản 3.9:1 còn chấm trắng
 * chỉ 3.0:1. Đây là quy tắc ngón tay cái đủ cho một chấm 6px, không phải phép tính WCAG.
 */
export const markerInk = ({ r, g, b }: Rgb) =>
  (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55 ? '#ffffff' : '#000000';

