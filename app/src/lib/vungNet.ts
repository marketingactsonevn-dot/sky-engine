/**
 * LỚP PHỦ VÙNG NÉT (HM-AI-28 (b) · HM-RT-17 lớp phủ) — phép tính thuần cho `LopVungNet`.
 *
 * CÙNG CÔNG THỨC với `engine/retouch/sharpness.py` (vùng nét hai thang, học từ lớp phủ «focus mask»
 * của RawTherapee — GPL-3, viết lại, không chép mã): độ sáng Rec.601 thang 0..255; σ₃ / σ₉ là độ
 * lệch chuẩn trong cửa 3×3 / 9×9 cùng tâm; pixel «nét» khi `NGUONG_TREN ≥ σ₃ > σ₉ > NGUONG_DUOI`.
 *
 * HAI BẢN CỦA MỘT CÔNG THỨC — VÌ SAO VÀ AI CANH: engine chấm GỢI Ý trên ảnh GỐC (chuẩn IPD), còn lớp
 * phủ phải thẳng hàng với tấm ĐANG HIỆN (đã cắt/xoay, ≤ 1600 px) — cùng lý do `LopCanhBaoClip` tính
 * ở app. Hai hằng ngưỡng được `check:vungnet` đọc CHÉO từ file Python và so; lõi mặt nạ được so với
 * một vòng lặp thô trên ảnh tổng hợp. Lệch một bên là gate đỏ.
 *
 * MÉP ẢNH: cửa bị cắt theo biên (đếm đúng số pixel có thật trong cửa) — engine dùng BORDER_REFLECT.
 * Khác nhau ở dải 4 px sát mép, nơi lớp phủ không mang thông tin gì đáng kể; phần lõi trùng.
 *
 * MÀU: xanh lục đặc, độ đậm theo σ₃ / max(σ₃) của khung (kẹp ≤ 80) — cùng ý «càng nhiều chi tiết
 * càng đậm» của nguồn. Không bao giờ vào bản xuất: chỉ là một canvas đè lên khung xem.
 */

/** Chép tay từ `engine/retouch/sharpness.py` — `check:vungnet` so hai bên. */
export const NGUONG_TREN = 80;
export const NGUONG_DUOI = NGUONG_TREN / 10;
/** Màu lớp phủ (RGB). */
export const MAU_VUNG_NET: readonly [number, number, number] = [40, 220, 90];

export interface KetQuaVungNet {
  /** RGBA cùng khổ ảnh vào — trong suốt ngoài vùng nét. */
  matNa: Uint8ClampedArray;
  /** Số pixel «nét». */
  soNet: number;
}

/** Ảnh tích luỹ (w+1)×(h+1) của L và L² — Float64 vì tổng L² của 1,7 MP vượt độ chính xác Float32. */
function tichLuy(data: Uint8ClampedArray, rong: number, cao: number): { S: Float64Array; S2: Float64Array } {
  const W = rong + 1;
  const S = new Float64Array(W * (cao + 1));
  const S2 = new Float64Array(W * (cao + 1));
  for (let y = 0; y < cao; y += 1) {
    let hang = 0;
    let hang2 = 0;
    const o = y * rong * 4;
    for (let x = 0; x < rong; x += 1) {
      const i = o + x * 4;
      const L = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      hang += L;
      hang2 += L * L;
      const k = (y + 1) * W + x + 1;
      S[k] = S[k - W] + hang;
      S2[k] = S2[k - W] + hang2;
    }
  }
  return { S, S2 };
}

/** σ trong cửa bán kính `r` quanh (x, y), cắt theo biên. */
function sigma(S: Float64Array, S2: Float64Array, W: number, rong: number, cao: number, x: number, y: number, r: number): number {
  const x0 = x - r < 0 ? 0 : x - r;
  const y0 = y - r < 0 ? 0 : y - r;
  const x1 = x + r + 1 > rong ? rong : x + r + 1;
  const y1 = y + r + 1 > cao ? cao : y + r + 1;
  const n = (x1 - x0) * (y1 - y0);
  const a = y0 * W + x0;
  const b = y0 * W + x1;
  const c = y1 * W + x0;
  const d = y1 * W + x1;
  const m = (S[d] - S[b] - S[c] + S[a]) / n;
  const m2 = (S2[d] - S2[b] - S2[c] + S2[a]) / n;
  const v = m2 - m * m;
  return v > 0 ? Math.sqrt(v) : 0;
}

/** Mặt nạ «pixel nét» (0/1) — lõi dùng chung cho lớp phủ và cho gate. */
export function vungNetBool(data: Uint8ClampedArray, rong: number, cao: number): { net: Uint8Array; s3: Float32Array } {
  const { S, S2 } = tichLuy(data, rong, cao);
  const W = rong + 1;
  const net = new Uint8Array(rong * cao);
  const s3 = new Float32Array(rong * cao);
  for (let y = 0; y < cao; y += 1) {
    for (let x = 0; x < rong; x += 1) {
      const a = sigma(S, S2, W, rong, cao, x, y, 1);
      s3[y * rong + x] = a;
      if (a > NGUONG_TREN || a <= NGUONG_DUOI) continue; // σ₃ ≤ σ₉ ≤ 8 thì khỏi tính σ₉
      const b = sigma(S, S2, W, rong, cao, x, y, 4);
      if (a > b && b > NGUONG_DUOI) net[y * rong + x] = 1;
    }
  }
  return { net, s3 };
}

export function matNaVungNet(data: Uint8ClampedArray, rong: number, cao: number): KetQuaVungNet {
  const { net, s3 } = vungNetBool(data, rong, cao);
  let maxS3 = 0;
  for (let i = 0; i < net.length; i += 1) if (net[i] && s3[i] > maxS3) maxS3 = s3[i];
  const tran = Math.min(maxS3, NGUONG_TREN) || 1;
  const matNa = new Uint8ClampedArray(rong * cao * 4);
  let soNet = 0;
  const [r, g, b] = MAU_VUNG_NET;
  for (let i = 0; i < net.length; i += 1) {
    if (!net[i]) continue;
    soNet += 1;
    const o = i * 4;
    matNa[o] = r;
    matNa[o + 1] = g;
    matNa[o + 2] = b;
    // Tối thiểu 45 % để pixel nét yếu vẫn đọc được trên da sáng; tối đa 90 % để còn thấy ảnh dưới.
    matNa[o + 3] = Math.round(255 * (0.45 + 0.45 * Math.min(s3[i] / tran, 1)));
  }
  return { matNa, soNet };
}
