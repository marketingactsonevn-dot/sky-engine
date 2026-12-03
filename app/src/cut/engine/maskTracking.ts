import { baseUrl, engineFeatures, segmentStatus } from '../../lib/api';
import { docChuoiMatNaNguoi, type ChuoiMatNaNguoi } from '../core/matNaNguoi';
import type { GoiYVat } from '../core/matNaVat';

/**
 * TÁCH NGƯỜI THEO VIDEO (HM-AI-27) — cửa engine thứ năm của Cut, cùng khuôn các cửa trên: union thay
 * vì ném, hỏi cờ `matNaNguoi` TRƯỚC. Khác bốn cửa kia ở chỗ đây là VIỆC DÀI (0,3–0,7 s tính cho mỗi giây
 * video, đo 24/09): engine xếp job vào hàng riêng rồi trả id; cửa này hỏi `GET /mat-na-nguoi/{id}` mỗi
 * `NHIP_HOI_MS` tới khi job về trạng thái cuối (không SSE — một lượt tách là vài chục lần hỏi localhost,
 * và vòng hỏi tự khỏi khi engine khởi động lại: 404 ⇒ «lỗi», không treo). `signal` huỷ ⇒ `DELETE` job.
 */
export type KetQuaTachNguoi =
  | { ok: true; chuoi: ChuoiMatNaNguoi }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi' | 'huy'; chiTiet?: string };

export const NHIP_HOI_MS = 400;

export async function tachNguoiQuaEngine(
  path: string,
  batDau: number,
  ketThuc: number,
  tuy: { onTienDo?: (xong: number, tong: number) => void; signal?: AbortSignal; nhipMs?: number; vat?: GoiYVat } = {},
): Promise<KetQuaTachNguoi> {
  /* BÁM VẬT (HM-AI-15) đi CÙNG cửa: cùng hàng engine, cùng vòng hỏi/huỷ — chỉ khác route, cờ và thân gửi. */
  const route = tuy.vat ? '/mat-na-vat' : '/mat-na-nguoi';
  const co = tuy.vat ? 'matNaVat' : 'matNaNguoi';
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes(co)) return { ok: false, lyDo: 'khongCoCo' };
  const cauLoi = async (res: Response): Promise<string> => {
    const tho = await res.text().catch(() => '');
    try {
      const loi = (JSON.parse(tho) as { error?: unknown }).error;
      if (typeof loi === 'string' && loi) return loi;
    } catch {
      /* thân không phải JSON — giữ chữ thô */
    }
    return tho || `HTTP ${res.status}`;
  };
  let id: string;
  try {
    const res = await fetch(`${base}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path,
        batDau: Math.max(0, batDau),
        ketThuc,
        ...(tuy.vat ? { giay: tuy.vat.giay, diem: tuy.vat.diem, nhan: tuy.vat.nhan } : {}),
      }),
    });
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: await cauLoi(res) };
    const j = (await res.json()) as { id?: unknown };
    if (typeof j.id !== 'string' || !j.id) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    id = j.id;
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
  const nhip = Math.max(10, tuy.nhipMs ?? NHIP_HOI_MS);
  for (;;) {
    if (tuy.signal?.aborted) {
      await fetch(`${base}${route}/${id}`, { method: 'DELETE' }).catch(() => undefined);
      return { ok: false, lyDo: 'huy' };
    }
    try {
      const res = await fetch(`${base}${route}/${id}`);
      if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: await cauLoi(res) };
      const j = (await res.json()) as { state?: unknown; done?: unknown; total?: unknown; error?: unknown; outputs?: unknown };
      if (typeof j.done === 'number' && typeof j.total === 'number') tuy.onTienDo?.(j.done, j.total);
      if (j.state === 'done') {
        const chuoi = docChuoiMatNaNguoi(Array.isArray(j.outputs) ? j.outputs[0] : null);
        return chuoi ? { ok: true, chuoi } : { ok: false, lyDo: 'loi', chiTiet: 'shape' };
      }
      if (j.state === 'failed') return { ok: false, lyDo: 'loi', chiTiet: typeof j.error === 'string' ? j.error : '' };
      if (j.state === 'cancelled') return { ok: false, lyDo: 'huy' };
    } catch (e) {
      return { ok: false, lyDo: 'loi', chiTiet: String(e) };
    }
    await new Promise((r) => setTimeout(r, nhip));
  }
}

/**
 * NĂNG LỰC BÁM VẬT (HM-AI-15) — TRUNG THỰC, hai câu hỏi tách rời: engine BIẾT LÀM (cờ `matNaVat`) và máy ĐÃ CÓ
 * trọng số SAM 2.1 (`GET /segment` — trọng số nằm ngoài bản cài, không tự tải). Thiếu một trong hai ⇒ nút «Vật»
 * mờ kèm lý do; không bao giờ một nút bấm được mà chạy ra lỗi.
 */
export type NangLucBamVat =
  | { san: true }
  | { san: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'thieuTrongSo'; chiTiet?: string };

export async function nangLucBamVat(): Promise<NangLucBamVat> {
  const features = await engineFeatures();
  if (features.length === 0) return { san: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('matNaVat')) return { san: false, lyDo: 'khongCoCo' };
  try {
    const st = await segmentStatus();
    return st.sanSang ? { san: true } : { san: false, lyDo: 'thieuTrongSo', chiTiet: st.thieu.join(', ') };
  } catch (e) {
    return { san: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
}

/** Mặt nạ của KHUNG ĐƯỢC CHẤM (`POST /mat-na-vat/khung`) — PNG RGBA (alpha = vật) dạng data URL, chạy ngay. */
export type KetQuaXemKhungVat =
  | { ok: true; anh: string; dienTich: number; ms: number }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'loi'; chiTiet?: string };

export async function xemKhungVatQuaEngine(path: string, batDau: number, goiY: GoiYVat): Promise<KetQuaXemKhungVat> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  try {
    const res = await fetch(`${base}/mat-na-vat/khung`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, batDau: Math.max(0, batDau), giay: goiY.giay, diem: goiY.diem, nhan: goiY.nhan }),
    });
    const j = (await res.json().catch(() => ({}))) as { anh?: unknown; dienTich?: unknown; ms?: unknown; error?: unknown };
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: typeof j.error === 'string' ? j.error : `HTTP ${res.status}` };
    if (typeof j.anh !== 'string' || !j.anh.startsWith('data:image/png;base64,')) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    return { ok: true, anh: j.anh, dienTich: Number(j.dienTich) || 0, ms: Number(j.ms) || 0 };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}
