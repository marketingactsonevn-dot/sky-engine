/**
 * TÁM MÀU CHO CLIP — một BẢNG CÓ HẠN, cố ý không có ô chọn màu tự do.
 *
 * VÌ SAO KHÔNG CHO CHỌN MÀU TUỲ Ý (lệnh 19/08 «đổi màu từng đoạn clip để khi biên tập phân
 * biệt»): việc thật ở đây là PHÂN BIỆT, không phải trang trí. Một bảng chọn RGB đầy đủ cho
 * người dựng quyền tạo ra hai clip lệch nhau 3% sắc độ — tức là hai clip vẫn không phân biệt
 * được, và họ mất một phút để tự bắn vào chân mình. Tám màu cách xa nhau về SẮC (hue) là số
 * lớn nhất mà mắt còn gọi tên được ngay trên một dải 34 clip; quá tám thì «tím» với «tím hồng»
 * bắt đầu tranh nhau.
 *
 * VÌ SAO LÀ HEX THÔ CHỨ KHÔNG PHẢI TOKEN CỦA `index.css`: đây là DỮ LIỆU CỦA MỘT CLIP, không
 * phải một TRẠNG THÁI của giao diện — cùng lý lẽ đã ghi ở `SegmentCard` cho `colorSpine`. Token
 * `--color-*` đổi theo theme sáng/tối; màu người dựng gán cho «cảnh quay ngoài trời» thì KHÔNG
 * được đổi khi họ bật chế độ tối, không thì hai phiên làm việc nhớ hai màu khác nhau. Tám hex
 * dưới đây là bậc 500 của cùng họ Untitled UI mà design system lấy `--color-brand` (#1570EF),
 * `--color-ok` (#12B76A) và `--color-danger` ra — nên chúng ĐỦ ĐẬM để đọc trên nền trắng
 * #FFFFFF lẫn nền tối #1B1B23 khi vẽ thành dải đặc, và đủ nhạt để chữ `--color-ink` đọc được
 * khi phủ ở 14% (xem `CLIP_TINT_ALPHA`).
 *
 * HAI VA CHẠM ĐÃ BIẾT VÀ CỐ Ý CHẤP NHẬN: xanh lá #12B76A trùng `--color-ok` và cam #F79009 gần
 * `--color-warn-ink`. Chúng không gây hiểu nhầm vì trạng thái trên card này chưa bao giờ nói
 * bằng một DẢI MÀU — KEEP/SKIP nói bằng chip có chữ và icon, chọn nói bằng viền + nền brand.
 * ĐỎ #F04438 thì bị LOẠI khỏi bảng và thay bằng hồng #F63D68: đỏ chính là `--color-danger`, và
 * một clip đỏ giữa dải sẽ đọc thành «clip này lỗi».
 *
 * Không có component nào trong file này — có một cái là Vite Fast Refresh nạp lại cả trang mỗi
 * lần sửa, và ở app này nạp lại trang là mất bản log đang nằm trong bộ nhớ (xem `snapping.ts`).
 */

export interface ClipColor {
  /**
   * Khoá i18n. Dịch lúc vẽ, không lưu chữ đã dịch vào dự án.
   *
   * ĐÃ ĐỐI CHIẾU BẢNG (19/08): sáu khoá `Blue` `Teal` `Green` `Yellow` `Orange` `Purple` ĐÃ CÓ
   * SẴN trong `lib/i18n.ts` (bảng màu của Retouch) với đúng nghĩa màu, nên dùng lại chứ không
   * khai trùng — một khoá khai hai lần thì object literal lặng lẽ lấy giá trị SAU và không gate
   * nào bắt. Chỉ `Pink` và `Grey` là mới.
   */
  readonly name: string;
  readonly hex: string;
}

export const CLIP_COLORS: readonly ClipColor[] = [
  { name: 'Blue', hex: '#2E90FA' },
  { name: 'Teal', hex: '#15B79E' },
  { name: 'Green', hex: '#12B76A' },
  { name: 'Yellow', hex: '#EAAA08' },
  { name: 'Orange', hex: '#F79009' },
  { name: 'Pink', hex: '#F63D68' },
  { name: 'Purple', hex: '#7A5AF8' },
  { name: 'Grey', hex: '#98A2B3' },
];

/**
 * Độ đục của lớp phủ màu trên thân clip.
 *
 * ĐO CHỨ KHÔNG ĐOÁN: chữ trên card là `--color-ink` #101828 trên `--color-surface` #FFFFFF =
 * 17.4:1. Phủ #F63D68 (màu sáng nhất trong tám) ở 14% cho nền hợp thành ≈ #FDECEF, tương phản
 * còn ≈ 15.9:1 — vẫn gấp ba lần ngưỡng AA 4.5:1. Ở nền tối #1B1B23 với chữ #F2F4F7, cùng 14%
 * cho ≈ #2C2229 và ≈ 12.6:1. Nên 14 là con số cao nhất còn an toàn cho CẢ HAI theme; đừng nâng
 * lên 20 mà không đo lại bằng chính hai cặp trên.
 */
export const CLIP_TINT_ALPHA = 0.14;

/** Hex → `rgba(r,g,b,a)`. Không dùng `#RRGGBBAA` vì chuỗi 8 chữ số vẫn còn webview cũ không nhận. */
export function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Màu cho clip thứ `index` khi KHÔNG ai chọn tay — xoay vòng tám màu.
 *
 * Một hàm chứ không phải hai bảng: đường CẮT (mỗi mảnh mới một màu khác mảnh trước) và đường
 * NHẬP LOG phải rút từ cùng một bảng, không thì cùng một timeline có hai hệ màu và «xanh» của
 * clip cắt tay không phải «xanh» của clip nhập từ CSV.
 *
 * Chỉ số ÂM cũng phải ra màu hợp lệ: `nextHandCutNumber` trả về 1 cho track trống nên chỗ gọi
 * hay truyền `số - 1`, và một `% 8` trần trên số âm trong JS trả về số âm — tức là `undefined`
 * và một clip không màu, đúng cái bug mà bảng màu này sinh ra để dẹp.
 */
export function clipColorAt(index: number): string {
  const n = CLIP_COLORS.length;
  return CLIP_COLORS[((index % n) + n) % n].hex;
}
