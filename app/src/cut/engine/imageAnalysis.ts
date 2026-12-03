import { baseUrl, engineFeatures } from '../../lib/api';
import { ghiDinhDanhBoDo } from '../store/dinhDanhBamMat';
import type { MatKhung } from '../core/kenBurns';
import { docMauMat, type MauMat } from '../core/banDoc';

/**
 * CHUẨN HOÁ MỘT ẢNH CHO CLIP ẢNH (HM-AI-05) — cửa engine thứ hai của Cut, cùng khuôn
 * `doNhipQuaEngine` ngay trên: union thay vì ném, và hỏi cờ `anhClip` TRƯỚC để engine cũ ra câu
 * «cập nhật engine» chứ không ra «lỗi».
 *
 * Engine đọc ảnh qua `core.imread` (xoay EXIF · ICC → sRGB · HEIC · RAW), hạ cạnh dài về `canh`,
 * ghi PNG vào `<config>/anh-clip` và trả cả thư mục ấy (`dir`) — MP4 của clip ảnh ghi CẠNH nó, nên
 * nguồn mà dự án trỏ tới sống qua lần mở app sau (sân tạm `scene-splitter-*` thì không).
 */
export type KetQuaChuanHoaAnh =
  /* `chupLuc` (HM-AI-06): EXIF `DateTimeOriginal` nguyên văn của ảnh gốc, `null` khi không có / engine cũ. */
  | { ok: true; path: string; dir: string; width: number; height: number; reused: boolean; chupLuc: string | null }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function chuanHoaAnhQuaEngine(path: string, canh: number): Promise<KetQuaChuanHoaAnh> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('anhClip')) return { ok: false, lyDo: 'khongCoCo' };
  try {
    const res = await fetch(`${base}/anh-clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, canh: Math.round(canh) }),
    });
    if (!res.ok) {
      // Engine trả `{error: "<câu tiếng Việt>"}` — bóc câu ấy ra để toast nói đúng chuyện.
      const tho = await res.text().catch(() => '');
      let chiTiet = tho;
      try {
        const loi = (JSON.parse(tho) as { error?: unknown }).error;
        if (typeof loi === 'string' && loi) chiTiet = loi;
      } catch {
        /* thân không phải JSON — giữ nguyên chữ thô */
      }
      return { ok: false, lyDo: 'loi', chiTiet: chiTiet || `HTTP ${res.status}` };
    }
    const j = (await res.json()) as Record<string, unknown>;
    if (
      typeof j.path !== 'string' || typeof j.dir !== 'string' ||
      typeof j.width !== 'number' || typeof j.height !== 'number'
    ) {
      return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    }
    return {
      ok: true, path: j.path, dir: j.dir, width: j.width, height: j.height, reused: j.reused === true,
      chupLuc: typeof j.chup === 'string' && j.chup ? j.chup : null,
    };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}

/**
 * HỘP MẶT TRÊN MỘT KHUNG CLIP (HM-AI-07) — cửa engine thứ ba của Cut, cùng khuôn hai cửa trên:
 * union thay vì ném, hỏi cờ `matKhung` TRƯỚC. Dò trên khung của CHÍNH file nguồn (MP4 clip ảnh hay video
 * thường) ở giây `giay` giờ nguồn — toạ độ ra là toạ độ khung clip, không phải của ảnh gốc (xem
 * `engine/retouch/mat_khung.py`). Ken Burns dùng nó để neo zoom; thất bại thì preset hướng vào giữa.
 */
export type KetQuaDoMat =
  | { ok: true; mat: MatKhung[] }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function doMatQuaEngine(path: string, giay: number): Promise<KetQuaDoMat> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('matKhung')) return { ok: false, lyDo: 'khongCoCo' };
  try {
    const res = await fetch(`${base}/mat-khung`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, giay: Math.max(0, Number.isFinite(giay) ? giay : 0) }),
    });
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: (await res.text().catch(() => '')) || `HTTP ${res.status}` };
    const j = (await res.json()) as { faces?: unknown };
    if (!Array.isArray(j.faces)) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    const mat: MatKhung[] = [];
    for (const f of j.faces as Array<{ box?: unknown; ipd?: unknown }>) {
      const b = f?.box;
      if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      if (typeof f.ipd !== 'number' || !Number.isFinite(f.ipd)) continue;
      mat.push({ hop: { x0: b[0], y0: b[1], x1: b[2], y1: b[3] }, ipd: f.ipd });
    }
    return { ok: true, mat };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}

/**
 * MẪU MẶT 5 KHUNG/S TRÊN MỘT ĐOẠN NGUỒN (HM-AI-22) — cửa engine thứ tư của Cut, cùng khuôn
 * `doMatQuaEngine`: union, hỏi cờ `matQuyDao` TRƯỚC. `t` của mỗi mẫu tính từ `batDau` (giây nguồn) — đúng
 * đồng hồ mắt `crop` của bản dọc đọc. Engine KHÔNG làm mượt; quỹ đạo dựng ở `core/banDoc.ts`.
 */
export type KetQuaQuyDaoMat =
  | { ok: true; width: number; height: number; mau: MauMat[]; dinhDanh: string | null }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function quyDaoMatQuaEngine(path: string, batDau: number, ketThuc: number): Promise<KetQuaQuyDaoMat> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('matQuyDao')) return { ok: false, lyDo: 'khongCoCo' };
  try {
    const res = await fetch(`${base}/mat-quy-dao`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, batDau: Math.max(0, batDau), ketThuc }),
    });
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: (await res.text().catch(() => '')) || `HTTP ${res.status}` };
    const doc = docMauMat(await res.json());
    if (!doc) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    // R06: bộ dò vừa sinh mẫu này là bộ dò phiên đã biết — selector «cắt lại» đọc nó, không hỏi engine.
    ghiDinhDanhBoDo(doc.dinhDanh);
    return { ok: true, ...doc };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}
