/**
 * Đọc byte của file nhật ký quay thành chữ — tách khỏi `CSVImporterModal` (04/09) vì
 * `LogSchemaEditor` («Dò từ file…» trong Trung tâm cấu hình) cần đúng phép đọc này: một file
 * Excel ANSI mà importer đọc đúng còn editor đọc sai thì hai màn hình nhìn hai file khác nhau.
 *
 * VÌ SAO không chỉ `readAsText`: Excel «CSV (Comma delimited)» trên Windows tiếng Việt ghi ANSI,
 * «Unicode Text» ghi UTF-16LE; cả hai từng thành U+FFFD không một lời cảnh báo và âm thầm làm
 * hỏng mọi tên file giao đi (CSV-09).
 */

import type { TFunction } from '../../lib/i18n';

/**
 * Bảng mã một-byte thử khi byte không phải UTF-8 hợp lệ.
 *
 * windows-1258 là code page tiếng Việt Excel ghi trên máy vi-VN; windows-1252 là dự phòng phương
 * Tây. Cả hai nằm trong chuẩn WHATWG, nhưng dựng `TextDecoder` với nhãn máy không biết thì ném —
 * nên từng lần thử đều có bọc.
 */
const LEGACY_ENCODINGS = ['windows-1258', 'windows-1252'];

export interface DecodedFile {
  text: string;
  /** Khác null khi chữ đọc ra có thể không đúng thứ bảng tính đã chứa. */
  warning: string | null;
}

export function decodeCsvBytes(bytes: Uint8Array, t: TFunction): DecodedFile {
  // BOM là bằng chứng chắc — tin nó và bỏ nó, kẻo thành ký tự vô hình đầu ô A1 và timecode
  // hàng 1 không đọc được.
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), warning: null };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), warning: null };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), warning: null };
  }

  // Không BOM: decode UTF-8 nghiêm ngặt hoặc thành công, hoặc chứng minh file là code page cũ.
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), warning: null };
  } catch {
    // Không phải UTF-8. Rơi xuống các code page cũ.
  }

  for (const encoding of LEGACY_ENCODINGS) {
    try {
      const text = new TextDecoder(encoding).decode(bytes);
      return {
        text,
        warning: t(
          `This file is not UTF-8, so it was read as {encoding} (Excel's plain "CSV (Comma delimited)" export). Check the accented names below character by character - if any look wrong, re-export from Excel as "CSV UTF-8".`,
          { encoding },
        ),
      };
    } catch {
      // Trình duyệt này không biết nhãn ấy; thử nhãn kế.
    }
  }

  return {
    text: new TextDecoder('utf-8').decode(bytes),
    warning: t(
      'The file is neither UTF-8 nor a code page this browser can decode. Some characters have been replaced. Re-export from Excel as "CSV UTF-8".',
    ),
  };
}
