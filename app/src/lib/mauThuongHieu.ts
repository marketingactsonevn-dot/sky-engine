/** Derive contrast-safe console colours for the operator's saved accent. */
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

/** Màu của SKY. Bảng mặc định cho hai nền nằm trong styles/studio.css. */
export const MAU_MAC_DINH = '#135d83';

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

/** Prefer studio ink where it clears 4.5:1, with black as the mid-luminance fallback. */
export function mucTrenNen(hex: string): string {
  const L = doSang(hex);
  if (tiLe(L, 1) >= 4.5) return '#ffffff';
  if (tiLe(L, doSang('#191614')) >= 4.5) return '#191614';
  return '#000000';
}

const hsl = (h: number, s: number, l: number): string => `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}%)`;
const hslA = (h: number, s: number, l: number, a: number): string => `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}% / ${a})`;

/** Sinh bảng màu cho lựa chọn riêng của người dùng. */
export function sauToken(goc: string, nen: 'light' | 'dark'): Record<(typeof BIEN)[number], string> {
  const { h, s, l } = sangHsl(goc);
  const onBrand = mucTrenNen(goc);
  const hover = hsl(h, s, onBrand === '#ffffff' ? l * .84 : l + (100 - l) * .16);
  if (nen === 'light') {
    return {
      '--color-brand': goc,
      '--color-brand-hover': hover,
      '--color-brand-tint': hsl(h, 100, 97),
      '--color-brand-line': hsl(h, 100, 85),
      '--color-brand-ink': hsl(h, s, 23),
      '--color-on-brand': onBrand,
    };
  }
  return {
    '--color-brand': goc,
    '--color-brand-hover': hover,
    '--color-brand-tint': hslA(h, s, 51, 0.18),
    '--color-brand-line': hslA(h, 100, 85, 0.3),
    '--color-brand-ink': hsl(h, s, 82),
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
