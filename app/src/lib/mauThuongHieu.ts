/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * THE APP'S BRAND COLOUR — ANY COLOUR, AND THE INK ON IT FOLLOWS
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * The user may pick any colour, not one of a fixed set. So:
 *   1. the choice is stored as a hex colour, not as the id of a swatch — every colour is valid;
 *   2. `--color-on-brand` is derived: the ink for text and icons placed ON a brand fill;
 *   3. the picker is a row of unlabelled round swatches plus one «custom» swatch that opens the
 *      system colour panel, the shape of the macOS «Accent colour» setting.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * WHY `--color-on-brand` EXISTS, AND WHY IT IS COMPUTED
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `bg-brand text-white` is only true while the brand is a dark blue. With a yellow or mint brand the
 * primary button becomes a bright block with no readable label — including the button that opens
 * Config Hub, so the user cannot fix it from inside the app.
 *
 * Ink on brand (`mucTrenNen`) stays WHITE while white has a WCAG contrast of at least 4.0:1 on that
 * fill. Below that it takes whichever of white and `#101828` has the higher contrast. It never simply
 * maximises contrast: that flips mid-tones such as green `#12a150` to dark ink while white still
 * reads well there and is what every operating system uses.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * THE OTHER FIVE TOKENS ARE DERIVED, NOT CHOSEN
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * A brand colour is five values with different roles (see `index.css`): `brand` solid fill ·
 * `brand-hover` that fill on hover · `brand-tint` a very light fill · `brand-line` the tint's border ·
 * `brand-ink` ink on the tint. The user picks ONE colour; the five come from formulas fitted to the
 * default blue tokens in `index.css` (`sauToken`):
 *
 *   light   hover = hsl(h, s, 46%)   ·  ink = hsl(h, max(s, 40%), 46%)
 *           tint  = hsl(h, 100%, 97%) ·  line = hsl(h, 100%, 85%)
 *   dark    hover = hsl(h, s, 56%)   ·  ink = hsl(h, max(s, 40%), 76%)
 *           tint  = hsl(h, s, 51%) at 18%  ·  line = hsl(h, 100%, 85%) at 30%
 *
 * ONE EXCEPTION: `brand-ink` is ink on the tint, so it must stay readable. A near-grey brand has `s`
 * near 0, so the ink's saturation is floored at 40%. The default blue is well above the floor, so it
 * keeps its values.
 */

/** Sáu biến CSS mà mọi tiện ích brand của app đọc, cộng mực trên nền brand. */
const BIEN = [
  '--color-brand',
  '--color-brand-hover',
  '--color-brand-tint',
  '--color-brand-line',
  '--color-brand-ink',
  '--color-on-brand',
] as const;

/** Khoá nhớ lựa chọn. `v2` vì v1 lưu ID của một ô cố định — một khuôn đã bị lệnh Boss thay. */
const KHOA = 'sky.mauThuongHieu.v2';

/** Màu mặc định của app — cũng là màu mà công thức phải trả về đúng bộ token cũ. */
export const MAU_MAC_DINH = '#1570ef';

/**
 * TÁM Ô GỢI Ý, KHÔNG PHẢI MỘT DANH SÁCH ĐÓNG.
 *
 * Đây là lối tắt cho người không muốn nghĩ, đúng vai của hàng ô tròn trong «Accent colour» của
 * macOS — và ô thứ chín mở bảng màu hệ điều hành cho mọi màu còn lại. Bảng này KHÔNG còn là giới
 * hạn: `apMau()` nhận bất kỳ hex nào.
 */
export const MAU_GOI_Y: readonly string[] = [
  MAU_MAC_DINH, '#7839ee', '#e31b54', '#e8590c', '#eab308', '#12a150', '#0e9384', '#667085',
];

/* ── chuyển hệ màu, đủ dùng, không kéo thư viện ────────────────────────────────────────────── */

function docHex(hex: string): [number, number, number] | null {
  const n = hex.trim().replace('#', '');
  const d = n.length === 3 ? n.split('').map((c) => c + c).join('') : n;
  if (!/^[0-9a-fA-F]{6}$/.test(d)) return null;
  return [0, 2, 4].map((i) => parseInt(d.slice(i, i + 2), 16)) as [number, number, number];
}

export function hopLe(hex: string): boolean {
  return docHex(hex) !== null;
}

function sangHsl(hex: string): { h: number; s: number; l: number } {
  const rgb = docHex(hex) ?? [21, 112, 239];
  const [r, g, b] = rgb.map((x) => x / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0))
    : max === g ? (b - r) / d + 2
      : (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

/** Độ sáng tương đối theo WCAG 2.x — dùng để CHẤM tương phản, không phải để đoán «sáng/tối». */
function doSang(hex: string): number {
  const rgb = docHex(hex) ?? [21, 112, 239];
  const [r, g, b] = rgb.map((x) => {
    const c = x / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Tỉ lệ tương phản WCAG giữa hai độ sáng. */
const tiLe = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * MỰC ĐẶT TRÊN MỘT NỀN ĐẶC — GIỮ TRẮNG CHỪNG NÀO TRẮNG CÒN ĐỌC ĐƯỢC, rồi mới đổi sang mực đậm.
 *
 * ⚠ BẢN ĐẦU LÀ «CỰC ĐẠI TƯƠNG PHẢN» VÀ NÓ SAI Ở VÙNG GIỮA (sửa ngay trong lượt đo 07/09 v10).
 * Cực đại tương phản lật sang mực đậm sớm hơn nhiều so với mắt người mong: xanh lá `#12a150` cho
 * trắng 3,40 và mực đậm 5,01 ⇒ nó chọn mực đậm, trong khi chữ trắng trên nền xanh lá ấy vẫn đọc
 * tốt và là thứ mọi hệ điều hành đang dùng. Đo được ở bản dev: nền vừa đổi sang xanh lá là chữ
 * nút chính thành đen — đúng luật, sai cảm giác.
 *
 * Luật nay có hai nấc, và nấc đầu là một NGƯỠNG THẬT chứ không phải một cuộc so trần:
 *   · trắng đạt ≥ 4,0 (mức WCAG cho chữ vừa và lớn trên nền màu) ⇒ GIỮ TRẮNG;
 *   · không đạt ⇒ mới so trắng với mực đậm, lấy bên cao hơn.
 * Xanh dương mặc định `#1570ef` cho trắng 4,57 ⇒ trắng, đúng như app vẫn luôn vẽ. Vàng
 * `#eab308` cho trắng 1,7 ⇒ rơi xuống nấc hai và ra mực đậm, đúng ca Boss nêu.
 *
 * `#101828` là `--color-ink` của app, không phải đen tuyền: đen tuyền trên một nền màu đọc ra
 * cứng hơn, và app không dùng đen tuyền ở đâu cả.
 */
export function mucTrenNen(hex: string): string {
  const L = doSang(hex);
  const trang = tiLe(L, 1);
  if (trang >= 4) return '#ffffff';
  return trang >= tiLe(L, doSang('#101828')) ? '#ffffff' : '#101828';
}

const hsl = (h: number, s: number, l: number): string => `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}%)`;
const hslA = (h: number, s: number, l: number, a: number): string => `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}% / ${a})`;

/** Sáu giá trị cho một nền. Công thức, nguồn của nó và cái kẹp đều ở đầu file. */
export function sauToken(goc: string, nen: 'light' | 'dark'): Record<(typeof BIEN)[number], string> {
  const { h, s } = sangHsl(goc);
  const onBrand = mucTrenNen(goc);
  if (nen === 'light') {
    return {
      '--color-brand': goc,
      '--color-brand-hover': hsl(h, s, 46),
      '--color-brand-tint': hsl(h, 100, 97),
      '--color-brand-line': hsl(h, 100, 85),
      '--color-brand-ink': hsl(h, Math.max(s, 40), Math.min(46, 46)),
      '--color-on-brand': onBrand,
    };
  }
  return {
    '--color-brand': goc,
    '--color-brand-hover': hsl(h, s, 56),
    '--color-brand-tint': hslA(h, s, 51, 0.18),
    '--color-brand-line': hslA(h, 100, 85, 0.3),
    '--color-brand-ink': hsl(h, Math.max(s, 40), Math.max(62, 76)),
    '--color-on-brand': onBrand,
  };
}

export function docMau(): string {
  try {
    const v = localStorage.getItem(KHOA);
    return v && hopLe(v) ? v : MAU_MAC_DINH;
  } catch {
    return MAU_MAC_DINH;
  }
}

export function ghiMau(hex: string): void {
  try { localStorage.setItem(KHOA, hex); } catch { /* chế độ riêng tư — mất trí nhớ, không mất chức năng */ }
}

/**
 * Áp màu đang chọn lên cây DOM. Gọi lúc khởi động VÀ mỗi lần `data-theme` đổi — sáu giá trị khác
 * nhau giữa hai nền, quên áp lại là bộ của nền cũ dính lại.
 *
 * Màu MẶC ĐỊNH thì GỠ biến đi chứ không ghi đè: để `index.css` nói tiếng nói của nó, và để người
 * đọc DevTools thấy đúng nguồn sự thật thay vì một lớp ghi đè trùng giá trị.
 */
export function apMau(hex: string = docMau(), nen?: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  const goc = document.documentElement;
  const mau = hopLe(hex) ? hex : MAU_MAC_DINH;
  if (mau.toLowerCase() === MAU_MAC_DINH) {
    for (const b of BIEN) goc.style.removeProperty(b);
    return;
  }
  const theme = nen ?? (goc.dataset.theme === 'light' ? 'light' : 'dark');
  const bang = sauToken(mau, theme);
  for (const b of BIEN) goc.style.setProperty(b, bang[b]);
}
