/**
 * MẶT NẠ NGƯỜI THEO VIDEO — phần THUẦN (HM-AI-27): hợp đồng chuỗi PNG engine ghi + MỘT phép đổi
 * giây nguồn ↔ số mẫu cho CẢ khung xem lẫn đường xuất.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * CHUỖI LÀ GÌ
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Engine (`engine/retouch/mat_na_nguoi.py`) đọc đoạn nguồn [batDau, ketThuc] của clip ở `fps` mẫu/giây,
 * chạy model selfie sẵn có, ghi `n` PNG xám `m_000000.png…` (255 = người) theo khuôn `mau`. Mẫu k
 * ỨNG VỚI giây nguồn `batDau + k/fps` và CAI QUẢN nửa khoảng hai bên — giữ-gần-nhất, sai lệch giờ tối đa
 * ½/fps (50 ms ở 10/s) thay vì một khoảng trọn.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT PHÉP ĐỔI GIỜ, HAI KHÁCH
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Khung xem hỏi `chiSoMau(chuoi, giây nguồn dưới đầu phát)` rồi vẽ PNG ấy. Đường xuất không «hỏi» từng
 * khung — nó nạp CẢ chuỗi làm một đầu vào ảnh (`-framerate fps -start_number k0 -i m_%06d.png`) rồi dời
 * dấu giờ bằng `setpts` sao cho mẫu k bắt đầu ĐÚNG ở giây mà `chiSoMau` bắt đầu trả k; `overlay` giữ mẫu
 * gần nhất ≤ khung video (framesync mặc định). `dauVaoXuat` tính hai con số ấy TỪ CHÍNH `chiSoMau`, nên
 * hai khách không thể lệch nhau quá một phép làm tròn.
 */

/** Khuôn tên khung — CÙNG `TEN_KHUNG` bên engine (`m_{:06d}.png`). */
export const MAU_TEN_KHUNG = 'm_%06d.png';

export interface ChuoiMatNaNguoi {
  /** Khoá bộ nhớ đệm của engine (nguồn + đoạn + thuật toán) — vào CON DẤU. */
  key: string;
  /**
   * ĐƯỜNG KHUÔN tuyệt đối của `n` PNG (`…/<config>/mat-na-nguoi/<khoá>/m_%06d.png`) — engine dựng bằng `pathlib`
   * (dấu tách đúng hệ); app chỉ THAY `%06d`, không tự nối đường (luật `check:windows`).
   */
  mau: string;
  /** Mẫu/giây (10). */
  fps: number;
  /** Đoạn nguồn đã tính, giây nguồn. */
  batDau: number;
  ketThuc: number;
  /** Số PNG. */
  n: number;
  /** Khổ PNG (cạnh dài 512) — chỉ để chẩn đoán/tỉ lệ; đường xuất phóng theo khung thật. */
  w: number;
  h: number;
  /**
   * CHỈ chuỗi VẬT (HM-AI-15): mẫu đầu tiên MẤT VẬT khi đi tiến / mẫu cuối cùng mất vật khi đi lùi từ khung được
   * chấm (engine ghi RỖNG từ đó) — bảng clip nói ra. Vắng = bám trọn chiều ấy. Chuỗi «Người» không bao giờ có.
   */
  matTu?: number;
  matDen?: number;
}

const soDuong = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * Đọc khoan dung MỘT chuỗi — từ manifest engine (`width/height`) hay từ file dự án (`w/h`). Sai hình dạng ⇒
 * `null` (mặt nạ «Người» về trạng thái «chưa tách», không ném, không vẽ một chuỗi thủng).
 */
export function docChuoiMatNaNguoi(raw: unknown): ChuoiMatNaNguoi | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const w = r.w ?? r.width;
  const h = r.h ?? r.height;
  if (typeof r.key !== 'string' || !/^[0-9a-f]{8,64}$/.test(r.key)) return null;
  // Đúng MỘT `%` và nó là khuôn `%06d` ở tên file — `%` thứ hai trong thư mục sẽ làm image2 của ffmpeg đọc sai.
  if (typeof r.mau !== 'string' || !r.mau.endsWith(MAU_TEN_KHUNG) || r.mau.split('%').length !== 2) return null;
  if (!soDuong(r.fps) || !soDuong(w) || !soDuong(h)) return null;
  if (typeof r.n !== 'number' || !Number.isInteger(r.n) || r.n < 1) return null;
  if (typeof r.batDau !== 'number' || !Number.isFinite(r.batDau) || r.batDau < 0) return null;
  if (typeof r.ketThuc !== 'number' || !Number.isFinite(r.ketThuc) || !(r.ketThuc > r.batDau)) return null;
  const ra: ChuoiMatNaNguoi = {
    key: r.key,
    mau: r.mau,
    fps: r.fps,
    batDau: r.batDau,
    ketThuc: r.ketThuc,
    n: r.n,
    w: Math.round(w as number),
    h: Math.round(h as number),
  };
  // Hai mốc «mất vật» chỉ vào khi là số nguyên trong chuỗi — chuỗi «Người» không mang ⇒ đối tượng y như cũ.
  const moc = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < (r.n as number);
  if (moc(r.matTu)) ra.matTu = r.matTu;
  if (moc(r.matDen)) ra.matDen = r.matDen;
  return ra;
}

/**
 * Số mẫu cai quản giây nguồn `giayNguon` — kẹp về [0, n−1] (ngoài đoạn ⇒ giữ mẫu biên). Đúng biên nửa mẫu
 * thì về mẫu SAU (+1e-6 mẫu nuốt sai số dấu phẩy động: (0,35 − 0,3)·10 = 0,4999…) — cùng chiều framesync của
 * `overlay` (mẫu có dấu giờ ≤ khung là mẫu được dùng).
 */
export function chiSoMau(c: Pick<ChuoiMatNaNguoi, 'fps' | 'batDau' | 'n'>, giayNguon: number): number {
  const k = Math.round((giayNguon - c.batDau) * c.fps + 1e-6);
  return Math.min(c.n - 1, Math.max(0, Number.isFinite(k) ? k : 0));
}

/** Đường tuyệt đối của mẫu `k` — thay `%06d` của khuôn (cùng phép image2 của ffmpeg). */
export function duongMau(c: Pick<ChuoiMatNaNguoi, 'mau'>, k: number): string {
  return c.mau.replace('%06d', String(Math.max(0, Math.floor(k))).padStart(6, '0'));
}

/**
 * Hai con số cho đầu vào ảnh của đường xuất khi clip (hay mảnh) bắt đầu ở giây nguồn `giayBatDau`:
 *   · `startNumber` = mẫu cai quản khung ĐẦU của clip (`-start_number`);
 *   · `lech` (giây) — mẫu thứ j ≥ 1 của đầu vào phải bắt đầu ở giây `j/fps − lech` KỂ TỪ KHUNG ĐẦU của clip,
 *     theo GIỜ NGUỒN (mắt tốc độ `setpts=PTS/rate` đứng CUỐI chuỗi, sau mặt nạ), tức
 *     đúng giây nguồn `batDau + (startNumber + j − ½)/fps` mà `chiSoMau` đổi sang mẫu kế. Mẫu đầu luôn ở 0.
 * `lech` ∈ [0, 1/fps) khi clip bắt đầu trong đoạn đã tính; âm khi clip bắt đầu TRƯỚC đoạn (mẫu 0 giữ lâu hơn).
 */
export function dauVaoXuat(c: Pick<ChuoiMatNaNguoi, 'fps' | 'batDau' | 'n'>, giayBatDau: number): { startNumber: number; lech: number } {
  const startNumber = chiSoMau(c, giayBatDau);
  const lech = giayBatDau - (c.batDau + (startNumber - 0.5) / c.fps);
  return { startNumber, lech: Math.round(lech * 1e6) / 1e6 };
}

/**
 * Đoạn đã tính còn PHỦ đoạn nguồn [tu, den] của clip không (dung sai nửa mẫu mỗi đầu). Tỉa clip RỘNG ra
 * ngoài đoạn đã tính thì phần ngoài giữ mẫu biên — bảng clip nói ra và mời tính lại, không im lặng.
 */
export function phuDoan(c: Pick<ChuoiMatNaNguoi, 'fps' | 'batDau' | 'ketThuc'>, tu: number, den: number): boolean {
  const nua = 0.5 / c.fps;
  return tu >= c.batDau - nua && den <= c.ketThuc + nua;
}

/** Chuỗi ký tự vào con dấu clip — đổi khoá (nguồn/đoạn/thuật toán) ⇒ đổi. */
export function digestChuoi(c: Pick<ChuoiMatNaNguoi, 'key' | 'fps' | 'batDau'>): string {
  return `${c.key}@${c.fps}/${c.batDau.toFixed(3)}`;
}
