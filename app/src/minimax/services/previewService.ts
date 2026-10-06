/**
 * ĐƯỜNG DẪN TRÊN ĐĨA → MỘT URL WEBVIEW HIỆN ĐƯỢC (28/08, phản hồi Đại ca điểm 2).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ FILE NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `pickOnePath` (lib/pick.ts) trả về ĐƯỜNG DẪN TUYỆT ĐỐI trên đĩa. Trỏ `<img src>` vào một
 * đường dẫn đĩa là một ô ảnh vỡ — cùng bài học đã ghi trong khối «Ô ẢNH THAM CHIẾU» của
 * `AiPanel.tsx`. Hai bản dựng có hai lối ra khác hẳn nhau, và khác biệt đó là TOÀN BỘ lý do
 * file này tồn tại:
 *
 *   desktop (Tauri)   `convertFileSrc` → `asset://…` — webview đọc thẳng file gốc, KHÔNG chép
 *                     một byte nào, KHÔNG có URL nào phải thu hồi.
 *   web / dev / gate  không có asset protocol; nhưng ảnh vừa chọn ĐÃ nằm trên máy engine
 *                     (`pickOnePath` bản trình duyệt đẩy nó qua `POST /import`), nên
 *                     `api.thumb` — CHÍNH đường lấy ô ảnh của filmstrip Retouch, đúng lệnh
 *                     «đọc cách repo lấy thumbnail sẵn có trước khi tự viết» — trả về một Blob
 *                     nhỏ. Blob thành `objectURL`, và objectURL thì PHẢI revoke.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `revoke` LÀ MỘT TRƯỜNG CỦA KẾT QUẢ, KHÔNG PHẢI MỘT QUY ƯỚC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hai lối trên trả hai LOẠI URL với hai vòng đời khác nhau. Người gọi mà phải tự đoán «cái này
 * có phải blob không» thì hoặc quên revoke (rò vài MB mỗi lần đổi ảnh — tiền lệ đã ghi ở
 * AiPanel), hoặc revoke nhầm một `asset://` (vô hại hôm nay, nhưng là một dòng mã nói dối).
 * Nên hàm này NÓI RA: `revoke: true` là «URL này của bạn, dọn đi khi thay/gỡ».
 *
 * KHÔNG dùng `cut/services/thumbnailService.ts` (ô ảnh khung đầu của timeline): nó dựng một
 * `<video>` worker + canvas để chụp khung ở giây thứ N của một clip ĐÃ nằm trong timeline —
 * bài toán khác. Ở đây một thẻ `<video preload="metadata">` trỏ vào `asset://` đã tự vẽ khung
 * đầu và tự nói ra thời lượng, không tốn một pipeline thứ hai (và điều 3 của file đó cảnh báo
 * đúng chuyện mở thêm pipeline media).
 */

import { thumb } from '../../lib/api';
import { isTauri, toFileSrc } from '../host';
import type { MiniMaxReferenceKind } from '../core/types';

/** Cạnh dài của ô ảnh xin từ engine — đủ nét cho ô 96px ở màn Retina, không hơn. */
const THUMB_PX = 240;

export interface MiniMaxMediaPreview {
  /** URL webview hiện được — `asset://…` hoặc `blob:…`. */
  url: string;
  /** `true` = URL này do `createObjectURL` sinh, người gọi PHẢI `revokeObjectURL` khi bỏ. */
  revoke: boolean;
}

/**
 * Giải một đường dẫn thành URL xem trước, hoặc `null` khi môi trường này không hiện nổi.
 *
 * `null` KHÔNG phải lỗi: bản trình duyệt không có cách nào vẽ khung đầu của một file video nằm
 * trên máy engine, và thẻ gọi hàm này đã có sẵn mặt dự phòng (icon + tên file). Ném lỗi cho một
 * chuyện bình thường là bắt mọi chỗ gọi phải bọc try/catch để rồi nuốt im lặng.
 */
export async function resolveMediaPreview(
  kind: MiniMaxReferenceKind,
  path: string,
): Promise<MiniMaxMediaPreview | null> {
  if (path === '') return null;

  // Âm thanh không có gì để nhìn — thẻ vẽ icon; nhưng URL vẫn cần để ĐO thời lượng, nên vẫn giải.
  if (isTauri()) {
    return { url: await toFileSrc(path), revoke: false };
  }

  // Ngoài vỏ Tauri chỉ có đường ảnh: `/thumb` giải nén ảnh, nó không mở container video/audio.
  if (kind !== 'image') return null;
  const blob = await thumb(path, THUMB_PX);
  return { url: URL.createObjectURL(blob), revoke: true };
}
