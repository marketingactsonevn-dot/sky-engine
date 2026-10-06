/**
 * MẶT NẠ BÁM VẬT — phần THUẦN (HM-AI-15 ≡ HM-FC-29): GỢI Ý người dựng chấm lên MỘT khung của clip.
 *
 * Hình `vat` của mặt nạ clip dùng CHÍNH hợp đồng chuỗi PNG + phép đổi giờ của «Người» (`core/matNaNguoi.ts`) —
 * engine (`engine/retouch/mat_na_vat.py`) bám vật bằng SAM 2.1 rồi ghi chuỗi cùng hình, nên khung xem
 * (`components/veCheNguoi.ts`) và đường xuất (`engine/chuoiMatNa.ts`) không có nhánh thứ hai. Cái RIÊNG của vật
 * là gợi ý: vài điểm (0..1 theo khung media, nhãn 1 = vật · 0 = không phải vật) trên khung ở giây nguồn `giay`.
 *
 * `giay` luôn là MỐC LƯỚI 10/s tính từ đầu clip (`giayLuoiVat`) — đúng khung mà engine nhắc ở mẫu k0 và khung mà
 * «xem khung chấm» vẽ, nên thứ người dựng thấy khi chấm là thứ lượt bám bắt đầu từ đó.
 *
 * LUẬT CHUỖI ↔ GỢI Ý: `chuoi` (nếu có) luôn là chuỗi CỦA gợi ý đang có — mọi cú chấm/xoá điểm ghi gợi ý mới VÀ
 * gỡ chuỗi trong CÙNG một bước undo (`components/ChamDiemVat.tsx`), nên ⌘Z trả cặp cũ về nguyên vẹn, không bao giờ
 * một gợi ý mới đi với chuỗi của gợi ý cũ.
 */

/** Trần số điểm — CÙNG `TRAN_DIEM` của engine. */
export const TRAN_DIEM_VAT = 16;
/** Nhịp lưới — CÙNG `FPS` của `mat_na_nguoi.py`. */
export const FPS_VAT = 10;

export interface GoiYVat {
  /** Giây NGUỒN của khung được chấm (mốc lưới). */
  giay: number;
  /** Điểm `[x, y]` 0..1 theo khung media. */
  diem: [number, number][];
  /** Nhãn từng điểm: 1 = vật, 0 = không phải vật. Ít nhất một điểm 1. */
  nhan: (0 | 1)[];
}

const so01 = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const lam4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/** Đọc khoan dung (file dự án, UI) — sai hình dạng ⇒ `null` (mặt nạ «Vật» về «chưa chấm»). */
export function docGoiYVat(raw: unknown): GoiYVat | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.giay !== 'number' || !Number.isFinite(r.giay) || r.giay < 0) return null;
  if (!Array.isArray(r.diem) || !Array.isArray(r.nhan) || r.diem.length !== r.nhan.length) return null;
  if (r.diem.length < 1 || r.diem.length > TRAN_DIEM_VAT) return null;
  const diem: [number, number][] = [];
  for (const d of r.diem) {
    if (!Array.isArray(d) || d.length !== 2 || !so01(d[0]) || !so01(d[1])) return null;
    diem.push([lam4(d[0]), lam4(d[1])]);
  }
  const nhan = r.nhan.map((v) => (v === 1 || v === true ? 1 : 0)) as (0 | 1)[];
  if (!nhan.includes(1)) return null;
  return { giay: Math.round(r.giay * 1e3) / 1e3, diem, nhan };
}

/**
 * Mốc lưới gần `giayNguon` tính từ đầu đoạn nguồn của clip — CÙNG `giay_luoi`/`moc_luoi` của engine: làm tròn NỬA
 * LÊN (+1e-6 nuốt sai số dấu phẩy động), không phải kiểu ngân hàng.
 */
export function giayLuoiVat(batDauClip: number, giayNguon: number): number {
  const k = Math.floor((giayNguon - batDauClip) * FPS_VAT + 0.5 + 1e-6);
  return Math.round((batDauClip + k / FPS_VAT) * 1e3) / 1e3;
}

/**
 * Một cú chấm: cùng khung với gợi ý đang có ⇒ THÊM điểm (bấm trúng một điểm cũ ⇒ XOÁ nó); khung khác ⇒ gợi ý MỚI
 * trên khung ấy. `am` = điểm «không phải vật» (⌥) — ⌥-bấm ở khung KHÁC không xoá gợi ý cũ (trả nguyên `goiY`: một
 * điểm âm một mình không mở được gợi ý mới). Trả `null` khi gợi ý thành rỗng/không còn điểm dương.
 * `banKinh` (0..1, theo cạnh ngắn) = vùng bấm trúng điểm cũ.
 */
export function chamDiemVat(
  goiY: GoiYVat | null | undefined,
  giay: number,
  x: number,
  y: number,
  am: boolean,
  banKinh = 0.02,
): GoiYVat | null {
  const px = lam4(Math.min(1, Math.max(0, x)));
  const py = lam4(Math.min(1, Math.max(0, y)));
  const cungKhung = goiY && Math.abs(goiY.giay - giay) < 1e-3;
  if (!cungKhung) return am ? (goiY ?? null) : { giay, diem: [[px, py]], nhan: [1] };
  const trung = goiY.diem.findIndex(([dx, dy]) => Math.hypot(dx - px, dy - py) <= banKinh);
  if (trung >= 0) {
    const diem = goiY.diem.filter((_, i) => i !== trung);
    const nhan = goiY.nhan.filter((_, i) => i !== trung);
    return nhan.includes(1) ? { giay, diem, nhan } : null;
  }
  if (goiY.diem.length >= TRAN_DIEM_VAT) return goiY;
  return { giay, diem: [...goiY.diem, [px, py]], nhan: [...goiY.nhan, am ? 0 : 1] };
}

/** Chuỗi ký tự của gợi ý — vào khoá sổ phiên (đổi điểm ⇒ lượt khác). */
export function digestGoiYVat(g: GoiYVat): string {
  return `${g.giay.toFixed(3)}:${g.diem.map(([x, y], i) => `${x.toFixed(4)},${y.toFixed(4)},${g.nhan[i]}`).join(';')}`;
}

/** Khung được chấm còn nằm trong đoạn nguồn [tu, den] của clip không (dung sai nửa mẫu). */
export function goiYTrongClip(g: GoiYVat, tu: number, den: number): boolean {
  const nua = 0.5 / FPS_VAT;
  return g.giay >= tu - nua && g.giay <= den + nua;
}
