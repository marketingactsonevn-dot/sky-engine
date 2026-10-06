/**
 * MÃ LỖI TẢI MODEL → CÂU TRÊN MÀN HÌNH (12/09, phát hiện C41). Hàm THUẦN, có gate.
 *
 * =================================================================================================
 * BỆNH: BẢY THẺ IN **MỘT** CÂU CHO **NĂM** MÃ LỖI, VÀ HAI CA CÂU ẤY NÓI DỐI
 * =================================================================================================
 * Tầng Rust (`src-tauri/src/kho_model.rs`) trả về năm mã khác nhau; cả năm đi qua cùng một đường
 * — promise reject → `loiViec(cau)` → `modelRegistry` đặt `trangThai='failed'` → thẻ in đúng một
 * câu CỨNG «The download stopped before finishing — press Retry to continue from where it left
 * off.» Mã máy chỉ nằm trong `title=` của thẻ, tức phải rê chuột mới thấy.
 *
 * Hai ca câu ấy KHÔNG chỉ mơ hồ mà SAI:
 *
 *   ① **ĐĨA ĐẦY** (`thieu-dung-luong`). Rust từ chối TRƯỚC khi chạy `curl` — chưa một byte nào
 *      được tải. Màn hình vẫn nói «dừng giữa chừng, bấm Tải lại để tiếp tục từ chỗ đang dở». Bấm
 *      Tải lại là đỏ ngay lập tức, vòng vô tận, và chữ «đĩa» không xuất hiện ở đâu cả.
 *
 *   ② **SAI BĂM** (`sai-bam`). Rust `remove_file(&part)` XOÁ SẠCH bản tải dở ngay trước khi trả
 *      mã này (kiểm được ở `kho_model::tai`, chỗ duy nhất còn giữ luật ấy sau lượt gộp C43), rồi
 *      màn hình hứa «tiếp tục từ chỗ đang dở» — trong khi cú bấm sau tải LẠI TỪ BYTE 0. Với
 *      sdcpp đó là 6,97 GB; với gdino 719 MB.
 *
 * =================================================================================================
 * KHUÔN LÀ `engineFailCopy.ts`, KHÔNG PHẢI MỘT PHÁT MINH MỚI
 * =================================================================================================
 * File ấy đã làm đúng việc này cho lỗi khởi động engine từ 22/08: `kind` → caption + nút. Và bản
 * MiniMax `ModelPanel.tsx::humanModelError` đã có sẵn ba nhánh cho đúng lớp lỗi này. Bảy thẻ
 * Retouch là bộ DUY NHẤT còn in một câu cho mọi mã — nên đây là chép một khuôn đã sống, không
 * phải dựng một tầng mới.
 *
 * HÀM THUẦN: không `t()`, không React, không `invoke`. Mọi chuỗi trả về là KHOÁ i18n (câu tiếng
 * Anh), chỗ render bọc `t(caption, captionVars)`. Nhờ thuần nên `check:model:loitai` chạy thẳng
 * nó dưới `tsx` và soi được cả năm nhánh + nhánh mã lạ.
 *
 * ⚠️ HỢP ĐỒNG HAI ĐẦU: năm tiền tố dưới đây phải khớp từng chữ với `kho_model.rs`. Đổi một đầu mà
 * quên đầu kia thì KHÔNG có lỗi biên dịch nào — câu chỉ lặng lẽ rơi về nhánh mặc định, tức quay
 * về đúng cái bệnh file này sinh ra để chữa. Gate đọc CẢ HAI file và so.
 */

import { formatBytes } from '../formatBytes';

export interface LoiTaiCopy {
  /** Khoá i18n (câu tiếng Anh) — chỗ render bọc `t()`. */
  caption: string;
  /** Biến thế cho `t()`: dung lượng đã định dạng sẵn bằng `formatBytes`. */
  captionVars?: Record<string, string | number>;
  /**
   * Nhãn chẩn đoán cho phép thử và cho log — KHÔNG lên màn hình. Có nó thì gate nói được «mã này
   * rơi vào nhánh nào» mà không phải so nguyên câu tiếng Anh.
   */
  nhanh: 'thieu-dung-luong' | 'sai-bam' | 'thieu-byte' | 'mang' | 'bo-tai-khong-chay' | 'khac';
}

/** Câu MẶC ĐỊNH — dùng lại khoá đã có trong `i18n.ts`, không khai thêm một nhà thứ hai. */
const CAU_MAC_DINH = 'The download stopped before finishing — press Retry to continue from where it left off.';

/**
 * `ma` là chuỗi lỗi thô từ Rust (hoặc `null` khi chưa có lỗi). `tongByte` là cỡ CẢ BỘ của họ
 * model ấy — chỉ dùng cho câu `sai-bam`, nơi người dùng cần biết cú bấm sau tốn bao nhiêu.
 */
export function loiTaiCopy(ma: string | null | undefined, tongByte?: number): LoiTaiCopy {
  const s = (ma ?? '').trim();
  if (s === '') return { caption: CAU_MAC_DINH, nhanh: 'khac' };

  /* ① ĐĨA ĐẦY — `thieu-dung-luong:{trong}:{con_lai}`. Hai con số đều là SỰ THẬT Rust vừa đo, nên
     câu nói được đúng việc phải làm: dọn bao nhiêu, chứ không phải «dọn bớt chỗ». */
  if (s.startsWith('thieu-dung-luong:')) {
    const [, trong, conLai] = s.split(':');
    return {
      caption: 'Not enough room in the model folder — {conLai} still to download but only {trong} free. Free up space, then press Retry.',
      captionVars: { conLai: formatBytes(Number(conLai)), trong: formatBytes(Number(trong)) },
      nhanh: 'thieu-dung-luong',
    };
  }

  /* ② SAI BĂM — bản tải dở ĐÃ BỊ XOÁ ở tầng Rust, nên câu tuyệt đối không được hứa «tiếp tục từ
     chỗ đang dở». Nói thẳng con số phải tải lại: đó là thứ quyết định người dùng bấm hay không. */
  if (s.startsWith('sai-bam')) {
    return tongByte && Number.isFinite(tongByte)
      ? {
          caption: 'The downloaded file did not match its signature, so it was removed — Retry starts over and downloads {tong} again.',
          captionVars: { tong: formatBytes(tongByte) },
          nhanh: 'sai-bam',
        }
      : {
          caption: 'The downloaded file did not match its signature, so it was removed — Retry starts the download over from the beginning.',
          nhanh: 'sai-bam',
        };
  }

  /* ③ THIẾU BYTE — `.dangtai` được GIỮ, nên ở đây câu cũ là câu ĐÚNG. Giữ nguyên khoá cũ. */
  if (s.startsWith('thieu-byte')) return { caption: CAU_MAC_DINH, nhanh: 'thieu-byte' };

  /* ④ MẠNG — curl thoát khác 0. `.dangtai` còn đó, lần sau nối tiếp; việc phải làm là xem mạng. */
  if (s.startsWith('tai-that-bai')) {
    return {
      caption: 'The download could not finish — check the network, then press Retry to continue from where it left off.',
      nhanh: 'mang',
    };
  }

  /* ⑤ KHÔNG CHẠY ĐƯỢC CURL — không phải lỗi mạng mà lỗi MÁY: không spawn nổi `/usr/bin/curl`.
     Bấm Tải lại mười lần cũng thế, nên câu phải chỉ sang một việc khác. */
  if (s.startsWith('khong-chay-duoc-curl')) {
    return {
      caption: 'The downloader could not start on this machine — restart the app, then press Retry.',
      nhanh: 'bo-tai-khong-chay',
    };
  }

  return { caption: CAU_MAC_DINH, nhanh: 'khac' };
}

/** Năm tiền tố mã lỗi — gate so danh sách này với `kho_model.rs`, không để hai đầu trôi khỏi nhau. */
export const TIEN_TO_LOI_TAI = [
  'thieu-dung-luong:',
  'sai-bam',
  'thieu-byte',
  'tai-that-bai',
  'khong-chay-duoc-curl',
] as const;
