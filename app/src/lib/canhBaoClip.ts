/**
 * CẢNH BÁO CHÁY / BẾT (VIEW-01) — phần THUẦN SỐ: không DOM, không React, để một gate
 * `tsx` trần đo được từng pixel.
 *
 * ==========================================================================================
 * NÓ ĐO CÁI GÌ — VÀ KHÔNG ĐO CÁI GÌ
 * ==========================================================================================
 * Đo trên đúng tấm JPEG xem thử ĐANG HIỆN (`photo.afterUrl`): engine đã quy mọi hồ sơ màu về sRGB
 * ngay ở `core.imread`, nên pixel của tấm ấy CHÍNH LÀ biểu diễn hiển thị/xuất. «Cháy» ở đây nghĩa
 * là «kênh đã chạm trần 8-bit của ảnh ĐẦU RA», «bết» là «cả ba kênh nằm sàn». Nó KHÔNG nói được
 * file RAW còn cứu được bao nhiêu khẩu — nhãn trên nút phải nói đúng thế, và đã nói.
 *
 * ==========================================================================================
 * HAI NGƯỠNG LÀ SỐ ĐO, KHÔNG PHẢI SỐ ĐẸP (đo 18/09, `evidence/T7/nguong/nguong.json`)
 * ==========================================================================================
 * Tấm xem thử đi qua JPEG q88 4:2:0 (`PreviewSession.jpeg`), nên 255 / 0 của engine KHÔNG về
 * nguyên 255 / 0 trong trình duyệt. Ô thử 240×240 qua đúng `render_preview` rồi giải mã lại:
 *   · trắng phẳng 255 → 255 (100 %) · đen phẳng 0 → 0 (100 %)
 *   · ĐỎ BÃO HOÀ (255,0,0) → (254,0,0) TRÊN CẢ Ô — ngưỡng 255 bỏ sót trọn một kênh cháy
 *   · vùng cháy có nhiễu (88 % pixel nguồn = 255): ngưỡng 255 bắt lại 66,7 % (lỗ chỗ), 254 bắt
 *     96,6 %, 253 bắt 99,6 % · vùng bết có nhiễu (91 % = 0): ngưỡng 0 bắt 58 %, ngưỡng 1 bắt 98,5 %
 *   · ĐỐI CHỨNG «sáng mà CHƯA cháy» 246 ± 2 → đỉnh 250 sau JPEG; «tối mà chưa bết» 9 ± 2 → đáy 4:
 *     cả hai ngưỡng dưới đây bắt 0,00 % ở hai ô ấy.
 * ⇒ 254 / 1: kín vùng cháy thật, không lẫn vùng gần-cháy. Nới thêm (253 / 2) không mua được gì
 * đáng kể mà ăn dần vào lề an toàn 250 / 4.
 */

/** Một kênh ≥ ngưỡng này là «chạm trần» trên tấm xem thử đã giải mã. */
export const NGUONG_CLIP_HI = 254;
/** Cả ba kênh ≤ ngưỡng này là «nằm sàn». */
export const NGUONG_CLIP_LO = 1;

/**
 * Sàn bật đèn của hai tam giác trên biểu đồ: phần pixel LẤY MẪU (bản 320 px của `Histogram`) đã
 * chạm biên. 0,02 % của ~68 000 mẫu ≈ 14 mẫu — một đốm bắt sáng trong mắt không bật đèn, một mảng
 * phông cháy thì bật. Không có sàn thì đèn nhấp nháy theo nhiễu trong lúc kéo thanh.
 */
export const SAN_BAT_DEN = 0.0002;

export type BaKenh = [number, number, number];

/**
 * HAI ĐỊNH NGHĨA, MỘT CHỖ — lớp phủ (`phanLoaiClip`) và đèn của biểu đồ (`Histogram.measure`) cùng
 * gọi hai hàm này, nên «đèn sáng» và «có pixel được tô» không bao giờ là hai sự thật khác nhau.
 *   CHÁY = một kênh BẤT KỲ chạm trần: đỏ bão hoà trên da là một kênh đã mất chi tiết thật.
 *   BẾT  = CẢ BA kênh nằm sàn: MỘT kênh bằng 0 là màu bão hoà bình thường (áo đỏ có G = B = 0, tóc
 *          tối có B = 0) — tính nó là bết thì mọi tấm chân dung đều báo động. Bản đầu của chính mũi
 *          này bật đèn bết theo TỪNG kênh từ bin 0 và dính đúng lỗi ấy (Chrome thật, 18/09: tấm hạ
 *          sáng có 17 / 1,7 triệu pixel bết mà đèn SÁNG; bộ ô màu ICC không có pixel đen nào mà đèn
 *          SÁNG) ⇒ đèn bết nay đếm đúng định nghĩa này, trong CÙNG vòng lặp đã có của `measure`.
 */
export function laChay(r: number, g: number, b: number, nguong: number = NGUONG_CLIP_HI): boolean {
  return r >= nguong || g >= nguong || b >= nguong;
}
export function laBet(r: number, g: number, b: number, nguong: number = NGUONG_CLIP_LO): boolean {
  return r <= nguong && g <= nguong && b <= nguong;
}

/** Số đo chạm biên của bản lấy mẫu (0…1 = phần pixel). */
export interface TiLeClip {
  /** Phần pixel CHÁY (định nghĩa `laChay`). */
  hi: number;
  /** Phần pixel BẾT (định nghĩa `laBet`). */
  lo: number;
  /** Phần pixel của TỪNG kênh R·G·B nằm ở trần — chỉ để TÔ MÀU đèn cháy (kênh nào đang mất). */
  hiKenh: BaKenh;
}

/**
 * Gom số đo của `Histogram.measure` thành tỉ lệ. `soChay` / `soBet` đếm ngay trong vòng lặp pixel
 * ĐÃ CÓ (không giải mã thêm, không vòng lặp thứ hai); `hiKenh` đọc từ ba mảng 256 bin THÔ vốn đã
 * đếm — TRƯỚC khi `smooth` kẹp biên làm mất chúng.
 */
export function tiLeClip(binsTho: ArrayLike<number>[], tong: number, soChay: number, soBet: number): TiLeClip {
  const mau = Math.max(1, tong);
  const tran = (bin: ArrayLike<number>): number => {
    let s = 0;
    for (let i = NGUONG_CLIP_HI; i <= 255; i += 1) s += bin[i] ?? 0;
    return s / mau;
  };
  return { hi: soChay / mau, lo: soBet / mau, hiKenh: [tran(binsTho[0]), tran(binsTho[1]), tran(binsTho[2])] };
}

/**
 * Đèn của hai tam giác. `undefined` = TẮT · `null` = sáng, tô bằng token mực («mọi kênh») · chuỗi =
 * sáng, tô bằng màu kênh đang cháy — DỮ LIỆU, cùng ngoại lệ token với `CHANNEL_COLORS` của
 * `Histogram`: một kênh mang màu kênh ấy, hai kênh mang màu cộng của chúng (đỏ + lục = vàng…).
 * Đèn bết không có màu kênh: theo định nghĩa nó luôn là cả ba kênh.
 */
export function denClip(tiLe: TiLeClip, san: number = SAN_BAT_DEN): { hi: string | null | undefined; lo: null | undefined } {
  const lo = tiLe.lo >= san ? null : undefined;
  if (tiLe.hi < san) return { hi: undefined, lo };
  const [r, g, b] = tiLe.hiKenh.map((v) => v >= san);
  let hi: string | null = null; // cả ba kênh, hoặc cháy rải rác không kênh nào riêng vượt sàn
  if (r && g && b) hi = null;
  else if (r && g) hi = 'rgb(228,186,40)';
  else if (r && b) hi = 'rgb(208,84,222)';
  else if (g && b) hi = 'rgb(40,188,220)';
  else if (r) hi = 'rgb(232,60,60)';
  else if (g) hi = 'rgb(60,208,110)';
  else if (b) hi = 'rgb(70,130,246)';
  return { hi, lo };
}

/** Màu tô của lớp phủ: đỏ = cháy, lam = bết — quy ước chung của mọi phần mềm ảnh. */
export const MAU_CLIP_HI: BaKenh = [255, 40, 40];
export const MAU_CLIP_LO: BaKenh = [40, 110, 255];
/** Chu kỳ sọc zebra, tính bằng pixel của MẶT NẠ (khổ tấm xem thử): 8 tô + 8 hở, chéo 45°. */
export const ZEBRA_CHU_KY = 16;

export interface TuyChonClip {
  hi: boolean;
  lo: boolean;
  /** Sọc chéo thay cho mảng đặc: khe hở để lộ ảnh thật bên dưới. */
  zebra?: boolean;
  nguongHi?: number;
  nguongLo?: number;
}

export interface KetQuaClip {
  /** RGBA cùng khổ với ảnh vào; pixel không chạm biên = trong suốt hoàn toàn (0,0,0,0). */
  matNa: Uint8ClampedArray;
  /** Số pixel CHÁY / BẾT (đếm cả pixel rơi vào khe hở của zebra — sọc là cách VẼ, không phải cách ĐẾM). */
  soHi: number;
  soLo: number;
}

/**
 * Một lượt duyệt RGBA → mặt nạ, theo đúng `laChay` / `laBet` ở trên. Cháy thắng bết khi cả hai
 * cùng đúng (không xảy ra với 254 / 1, nhưng thứ tự phải xác định).
 */
export function phanLoaiClip(
  data: ArrayLike<number>,
  rong: number,
  cao: number,
  { hi, lo, zebra = false, nguongHi = NGUONG_CLIP_HI, nguongLo = NGUONG_CLIP_LO }: TuyChonClip,
): KetQuaClip {
  const matNa = new Uint8ClampedArray(rong * cao * 4);
  let soHi = 0;
  let soLo = 0;
  if (!hi && !lo) return { matNa, soHi, soLo };
  const nua = ZEBRA_CHU_KY >> 1;
  for (let y = 0, i = 0; y < cao; y += 1) {
    for (let x = 0; x < rong; x += 1, i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      let mau: BaKenh | null = null;
      if (hi && laChay(r, g, b, nguongHi)) {
        soHi += 1;
        mau = MAU_CLIP_HI;
      } else if (lo && laBet(r, g, b, nguongLo)) {
        soLo += 1;
        mau = MAU_CLIP_LO;
      }
      if (!mau) continue;
      if (zebra && (x + y) % ZEBRA_CHU_KY >= nua) continue;
      matNa[i] = mau[0];
      matNa[i + 1] = mau[1];
      matNa[i + 2] = mau[2];
      matNa[i + 3] = 255;
    }
  }
  return { matNa, soHi, soLo };
}
