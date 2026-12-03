import { baseUrl, engineFeatures } from '../../lib/api';
import { docPhanTich, type PhanTichNhac } from '../core/nhip';

export type KetQuaDoNhip =
  | { ok: true; phanTich: PhanTichNhac }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function doNhipQuaEngine(
  pcm: Float32Array,
  sampleRate: number,
): Promise<KetQuaDoNhip> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  // Hỏi cờ TRƯỚC khi đẩy 21 MB qua socket: engine cũ trả 404 và người dựng chỉ thấy «lỗi» sau
  // khi đã chờ hết một lượt giải mã. `engineFeatures()` trả [] cho mọi thất bại (kể cả engine
  // không trả lời), nên hai nhánh dưới đây phân biệt được đúng hai ca.
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('doNhip')) return { ok: false, lyDo: 'khongCoCo' };

  try {
    const res = await fetch(`${base}/nhip?sr=${Math.round(sampleRate)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      // BODY THÔ, không base64 — cùng khuôn `POST /design/layer`/`/import`. Cắt đúng phần dữ
      // liệu của view: một `Float32Array` cấp phát từ `AudioBuffer` có thể chia chung buffer
      // với kênh khác, và gửi cả buffer là gửi nhầm nhạc của kênh phải sang engine.
      body: pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer,
    });
    if (!res.ok) {
      const chiTiet = await res.text().catch(() => '');
      return { ok: false, lyDo: 'loi', chiTiet: chiTiet || `HTTP ${res.status}` };
    }
    const phanTich = docPhanTich(await res.json());
    if (!phanTich) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    return { ok: true, phanTich };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}
