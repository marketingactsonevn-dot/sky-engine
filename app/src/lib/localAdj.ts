/**
 * LỚP CHỈNH CỤC BỘ (HM-RT-08, pha 1) — phần số học thuần của phía app: dựng lớp mới, sửa một lớp trong danh sách,
 * đổi hình học giữa hệ ảnh GỐC (nơi lớp sống — `engine/retouch/localadj.py`) và hệ khung ĐANG HIỆN (qua
 * `khungNet.ts`, cùng phép chiếu mà năm cây cọ dùng). Không React, không DOM — gate `check-localadj.ts` nạp thẳng.
 *
 * MỘT NGUỒN: danh sách lớp nằm trong `params.local.layers` của ảnh (theo TỪNG ẢNH, như nét cọ — không vào preset,
 * không có tên trong `SECTION_SCOPE`); lớp đang chọn là trạng thái công cụ (`store/localAdj.ts`), không vào params.
 */
import { laChieuDay, raDiem, veDiem, type ChieuNet } from './khungNet';
import type { LocalAdjLayer } from './types';

/** Bốn thanh của pha 1 — tên trường, khoảng, bước. Một bảng cho panel lẫn gate. */
export const LOP_THANH: ReadonlyArray<{
  key: 'exposure' | 'temperature' | 'tint' | 'saturation';
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'exposure', label: 'Exposure', min: -4, max: 4, step: 0.05 },
  { key: 'temperature', label: 'Temp', min: -100, max: 100, step: 1 },
  { key: 'tint', label: 'Tint', min: -100, max: 100, step: 1 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100, step: 1 },
];

/** Mặc định của một lớp — trùng `LocalLayer()` bên engine (mọi thanh 0 ⇒ lớp nằm im tới khi kéo). */
export const LOP_MAC_DINH: Omit<LocalAdjLayer, 'id' | 'kind'> = {
  enabled: true,
  invert: false,
  cx: 0.5,
  cy: 0.5,
  rx: 0.2,
  ry: 0.2,
  angle: 0,
  feather: 50,
  x0: 0.5,
  y0: 0.25,
  x1: 0.5,
  y1: 0.6,
  exposure: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  luma_min: 0,
  luma_max: 100,
  luma_smooth: 15,
};

let dem = 0;
/** Id mới, duy nhất trong danh sách hiện có (chỉ để chọn lớp — engine không đọc). */
export function idMoi(ds: readonly LocalAdjLayer[]): string {
  const co = new Set(ds.map((l) => l.id));
  let id = '';
  do {
    dem += 1;
    id = `lop-${Date.now().toString(36)}-${dem}`;
  } while (co.has(id));
  return id;
}

/** Lớp mới đặt giữa khung đang hiện (chiếu ngược về hệ gốc): tròn quanh tâm, gradient từ trên xuống. */
export function taoLop(kind: LocalAdjLayer['kind'], ds: readonly LocalAdjLayer[], chieu?: ChieuNet | null): LocalAdjLayer {
  const lop: LocalAdjLayer = { ...LOP_MAC_DINH, id: idMoi(ds), kind };
  if (chieu && !laChieuDay(chieu)) {
    const [cx, cy] = veDiem(chieu, 0.5, 0.5);
    const [x0, y0] = veDiem(chieu, 0.5, 0.25);
    const [x1, y1] = veDiem(chieu, 0.5, 0.6);
    Object.assign(lop, { cx, cy, x0, y0, x1, y1 });
  }
  return lop;
}

/** Danh sách mới với lớp `id` đã vá — không đổi tham chiếu các lớp khác (undo so JSON). */
export function vaLop(ds: readonly LocalAdjLayer[], id: string, va: Partial<LocalAdjLayer>): LocalAdjLayer[] {
  return ds.map((l) => (l.id === id ? { ...l, ...va } : l));
}

/** Tên hiện trên danh sách: «Gradient 1», «Tròn 2» — số thứ tự theo loại. */
export function tenLop(ds: readonly LocalAdjLayer[], id: string): { kind: LocalAdjLayer['kind']; so: number } {
  const lop = ds.find((l) => l.id === id);
  const kind = lop?.kind ?? 'radial';
  const cung = ds.filter((l) => l.kind === kind);
  return { kind, so: cung.findIndex((l) => l.id === id) + 1 };
}

/** Lớp có làm gì không — trùng `localadj._co_gia_tri` (bốn thanh). */
export function lopCoGiaTri(l: LocalAdjLayer): boolean {
  return LOP_THANH.some((t) => Math.abs(Number(l[t.key]) || 0) > 1e-9);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÌNH TRÊN MÀN — lớp phủ tay nắm
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Khổ pixel của hệ ảnh GỐC mà lớp sống trong đó. Chiếu đồng nhất ⇒ khung đang hiện CHÍNH LÀ ảnh gốc: tỉ lệ
 *  khung vẽ là đủ (mọi toạ độ là tỉ lệ; chỉ tỉ lệ cạnh có nghĩa). */
export function khoGoc(chieu: ChieuNet, drawW: number, drawH: number): { w: number; h: number } {
  return laChieuDay(chieu) ? { w: drawW, h: drawH } : chieu.goc;
}

export interface HopVe {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
}

/** Điểm tỉ lệ của ảnh gốc → pixel màn (hệ của `<svg>` phủ lên khung). */
export function raMan(chieu: ChieuNet, hop: HopVe, u: number, v: number): [number, number] {
  const [a, b] = raDiem(chieu, u, v);
  return [hop.left + a * hop.drawW, hop.top + b * hop.drawH];
}

/** Pixel màn → điểm tỉ lệ của ảnh gốc. */
export function veGoc(chieu: ChieuNet, hop: HopVe, x: number, y: number): [number, number] {
  return veDiem(chieu, (x - hop.left) / hop.drawW, (y - hop.top) / hop.drawH);
}

/** Đầu mút hai bán trục của elip ở hệ tỉ lệ ảnh gốc — [trục rx, trục ry]. Góc quay trong hệ PIXEL gốc. */
export function dauTruc(l: LocalAdjLayer, goc: { w: number; h: number }, k = 1): [[number, number], [number, number]] {
  const L = Math.max(goc.w, goc.h);
  const a = (l.angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const rx = l.rx * L * k;
  const ry = l.ry * L * k;
  return [
    [l.cx + (rx * c) / goc.w, l.cy + (rx * s) / goc.h],
    [l.cx + (-ry * s) / goc.w, l.cy + (ry * c) / goc.h],
  ];
}

/** Kéo tay nắm trục rx tới điểm (u,v) của ảnh gốc ⇒ rx + góc mới (giữ ry). */
export function keoTrucX(l: LocalAdjLayer, goc: { w: number; h: number }, u: number, v: number): Partial<LocalAdjLayer> {
  const L = Math.max(goc.w, goc.h);
  const dx = (u - l.cx) * goc.w;
  const dy = (v - l.cy) * goc.h;
  const r = Math.hypot(dx, dy) / L;
  return { rx: Math.max(0.005, r), angle: Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10 };
}

/** Kéo tay nắm trục ry ⇒ ry mới = hình chiếu lên pháp tuyến của trục rx (giữ góc). */
export function keoTrucY(l: LocalAdjLayer, goc: { w: number; h: number }, u: number, v: number): Partial<LocalAdjLayer> {
  const L = Math.max(goc.w, goc.h);
  const a = (l.angle * Math.PI) / 180;
  const dx = (u - l.cx) * goc.w;
  const dy = (v - l.cy) * goc.h;
  const r = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) / L;
  return { ry: Math.max(0.005, r) };
}
