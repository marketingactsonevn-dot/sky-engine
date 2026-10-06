/** Biến đổi hình video chính. Mốc tính bằng giây đầu ra kể từ đầu clip. */
import { chuanHoa, coMoc, giaTriKenh, type DiemMoc, type DuongCong } from './duongCong';

export const KENH_BIEN_DOI = ['x', 'y', 'co', 'xoay', 'mo'] as const;
export type KenhBienDoi = typeof KENH_BIEN_DOI[number];
export const BIEN_DOI_GOC = { x: 50, y: 50, co: 100, xoay: 0, mo: 1 } as const;
export const GIOI_HAN_BIEN_DOI: Record<KenhBienDoi, readonly [number, number]> = {
  x: [-100, 200], y: [-100, 200], co: [10, 200], xoay: [-180, 180], mo: [0, 1],
};
/**
 * `muot` (HM-AI-07): XUẤT chuyển động dưới điểm ảnh (`engine/chuyenDongMuot.ts`) thay vì đường
 * `overlay` cũ — đường cũ đặt hình ở toạ độ chẵn nên zoom/trượt chậm nhảy bậc 0↔2 px. Vắng = đường cũ,
 * argv trùng từng byte. Preset Ken Burns bật nó; bảng Biến đổi có công tắc. Chỉ có hiệu lực khi
 * `muotHieuLuc` — xoay/độ mờ có mốc hay khác mặc định thì đường cũ vẫn chạy.
 */
export type BienDoiClip = Partial<Record<KenhBienDoi, number>> & { duongCong?: DuongCong; muot?: boolean };

export function chuanBienDoi(raw: unknown): BienDoiClip | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const b = raw as BienDoiClip;
  const out: BienDoiClip = {};
  const curves: DuongCong = {};
  let edited = false;
  for (const key of KENH_BIEN_DOI) {
    const [lo, hi] = GIOI_HAN_BIEN_DOI[key];
    const clamp = (n: number) => Math.max(lo, Math.min(hi, n));
    const value = typeof b[key] === 'number' && Number.isFinite(b[key]) ? clamp(b[key]!) : BIEN_DOI_GOC[key];
    out[key] = value;
    const points = chuanHoa(b.duongCong?.[key]).map(p => ({ ...p, giaTri: clamp(p.giaTri) }));
    if (coMoc(points)) {
      curves[key] = points;
      edited ||= points.some(p => Math.abs(p.giaTri - BIEN_DOI_GOC[key]) > 1e-6);
    } else edited ||= value !== BIEN_DOI_GOC[key];
  }
  if (Object.keys(curves).length) out.duongCong = curves;
  if (b.muot === true) out.muot = true;
  // Giữ mốc phẳng để người dựng có thể đặt mốc trước khi thay giá trị.
  return edited || out.duongCong ? out : undefined;
}

/**
 * Zoom kẹp về dải núm [10, 200] (HM-FC-09): bezier «nảy» đi quá mốc — CSS `scale` âm lật hình, còn
 * exporter kẹp cùng dải (`kepZoomBezier` trong ffmpegArgs). Mốc đã kẹp sẵn ở `chuanBienDoi` nên với
 * đường không bezier phép kẹp này không đổi gì.
 */
export function bienDoiTai(b: BienDoiClip | undefined, sec: number): Record<KenhBienDoi, number> {
  const [lo, hi] = GIOI_HAN_BIEN_DOI.co;
  return Object.fromEntries(KENH_BIEN_DOI.map(k => {
    const v = giaTriKenh(b?.duongCong, k, sec, b?.[k] ?? BIEN_DOI_GOC[k]);
    return [k, k === 'co' ? Math.min(hi, Math.max(lo, v)) : v];
  })) as Record<KenhBienDoi, number>;
}

/** Giá trị tĩnh chết khi kênh có mốc; mốc toàn mặc định không làm clip cũ stale. */
export function dauBienDoi(raw: BienDoiClip | undefined): string {
  const b = chuanBienDoi(raw);
  if (!b) return '';
  const values = KENH_BIEN_DOI.map(k => {
    const p = b.duongCong?.[k];
    if (coMoc(p)) {
      if (p!.every(v => v.giaTri === BIEN_DOI_GOC[k])) return null;
      if (p!.every(v => v.giaTri === p![0].giaTri)) return [k, p![0].giaTri];
      return [k, p];
    }
    return b[k] !== BIEN_DOI_GOC[k] ? [k, b[k]] : null;
  }).filter(Boolean);
  // `muot` chỉ vào con dấu khi nó ĐỔI file ra (xem `muotHieuLuc`) — clip cũ không mang nó giữ con dấu cũ.
  return values.length ? JSON.stringify(b.muot && muotHieuLucDaChuan(b) ? [...values, ['muot', 1]] : values) : '';
}

const phangTai = (p: readonly DiemMoc[] | undefined, v: number) => !coMoc(p) || p!.every(m => Math.abs(m.giaTri - v) < 1e-6);

/**
 * CỜ `muot` CÓ ĐỔI FILE RA KHÔNG — một câu trả lời cho cả con dấu (`dauBienDoi`) lẫn argv
 * (`chuyenDongMuot.ts`): cờ bật · có ÍT NHẤT một kênh cỡ/x/y thật sự cong · xoay luôn 0 · độ mờ luôn 1.
 * Clip đứng yên không cần đường mượt (không có gì để nhảy bậc); xoay/độ mờ thì đường mượt không dựng.
 */
export function muotHieuLuc(raw: BienDoiClip | undefined): boolean {
  // Cửa nhanh TRƯỚC khi chuẩn hoá: clip không mang cờ (mọi clip cũ) không trả thêm đồng nào.
  return raw?.muot === true && muotHieuLucDaChuan(chuanBienDoi(raw));
}

/** Như `muotHieuLuc` nhưng nhận biến đổi ĐÃ qua `chuanBienDoi` — cho con dấu, khỏi chuẩn hoá hai lần. */
function muotHieuLucDaChuan(b: BienDoiClip | undefined): boolean {
  if (!b?.muot) return false;
  const dc = b.duongCong;
  const cong = (['co', 'x', 'y'] as const).some(k => coMoc(dc?.[k]) && !phangTai(dc![k], dc![k]![0].giaTri));
  const xoay0 = coMoc(dc?.xoay) ? phangTai(dc!.xoay, 0) : (b.xoay ?? 0) === 0;
  const mo1 = coMoc(dc?.mo) ? phangTai(dc!.mo, 1) : (b.mo ?? 1) === 1;
  return cong && xoay0 && mo1;
}

/**
 * `WS-FAST-CUT-TIMELINE.md` §7.5 (chốt 26/09): mốc X/Y/Zoom TAY đầu tiên — clip chưa có đường cỡ/x/y nào — là animation MỚI ⇒ `muot`
 * bật sẵn. Clip đã có mốc giữ cờ đã lưu (vắng = tắt, argv cũ từng byte); kênh xoay/độ mờ không bật gì.
 */
export function muotChoMocMoi(b: BienDoiClip | undefined, kenh: KenhBienDoi): boolean | undefined {
  if (kenh !== 'x' && kenh !== 'y' && kenh !== 'co') return b?.muot;
  return (['co', 'x', 'y'] as const).some(k => coMoc(b?.duongCong?.[k])) ? b?.muot : true;
}

export function doiNhipBienDoi(b: BienDoiClip | undefined, factor: number): BienDoiClip | undefined {
  if (!b?.duongCong) return b;
  return { ...b, duongCong: Object.fromEntries(Object.entries(b.duongCong).map(([k, p]) => [k, p?.map(m => ({ ...m, tSec: m.tSec * factor }))])) };
}
