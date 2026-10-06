/**
 * MỘT LƯỢT «KIỂM BẢN APP MỚI», DÙNG CHUNG CHO BA KHỐI ENGINE ĐI-THEO-BẢN-CÀI (28/08, mũi UPDATE).
 *
 * VÌ SAO LÀ MỘT HOOK CHỨ KHÔNG PHẢI CHÉP BA LẦN: ba engine (Retouch Python · FFmpeg sidecar ·
 * MiniMax h3) không tải nóng được, nên câu trả lời cho «có bản mới chưa» của cả ba là MỘT câu
 * duy nhất — có bản cài SKY Engine nào mới hơn không. Ba bản chép của cùng một lượt hỏi là ba
 * chỗ sẽ lệch nhau ở lần sửa thứ hai (đúng bệnh mà `lib/phienBan.ts` đã phải đi dọn).
 *
 * KHÔNG dựng cơ chế kiểm thứ hai: hook này gọi ĐÚNG `checkUpdate()` của `lib/updates.ts`, tức
 * đúng lệnh `vongdoi::check_update` mà dải báo đầu cửa sổ và nút ở chân Control Center đang
 * dùng. Nó chỉ thêm phần *dịch bốn `state` ra bốn câu người đọc được* — phần mà trước 28/08
 * nằm chép tay trong JSX của Control Center.
 *
 * BỐN NGÃ, MỖI NGÃ MỘT CÂU, KHÔNG NGÃ NÀO IM: một nút bấm xong không thấy gì xảy ra là một nút
 * hỏng dưới mắt người dùng — kể cả ngã «chưa cấu hình URL» và ngã lỗi mạng.
 */
import * as React from 'react';
import { checkUpdate } from './updates';
import { useT } from './i18n';

export interface KetQuaKiemBanApp {
  /** Đang hỏi máy chủ — nút phải mờ và quay. */
  checking: boolean;
  /** Câu trả lời của lượt gần nhất; `undefined` = chưa bấm lần nào trong phiên này. */
  message: string | undefined;
  /** `true` khi thật sự CÓ bản mới cài được — chỉ đổi màu chữ, không đổi bố cục. */
  found: boolean;
  check: () => void;
}

/**
 * `resetSau` — số mili-giây rồi xoá câu trả lời. Cùng con số 12 s mà nút ở chân Control Center
 * đang dùng: đủ để đọc một câu, và không để một câu trả lời cũ đứng mãi như thể nó vẫn tươi.
 *
 * ⚠ HẾT HẠN THÌ CẢ `message` LẪN `found` CÙNG RỤNG (sửa 28/08, mũi BUG-B). Bản đầu chỉ xoá
 * `message`; `found` ở lại `true` tới hết phiên. Hậu quả đo được ở chỗ cắm Retouch của Control
 * Center, nơi `restartNeeded={kiemBanApp.found}`:
 *   · sau 12 giây, câu «SKY Engine X đã ra…» biến mất nhưng dải vàng «Cần khởi động lại» Ở LẠI —
 *     một cảnh báo không còn lời giải thích nào bên cạnh;
 *   · bấm đúng cái nút «Khởi động lại engine» trong dải đó, engine dậy lại, dải VẪN đứng nguyên
 *     — app đòi một việc người dùng vừa làm xong.
 * Cả hai đi ngược chính lời khai ở chỗ cắm («CHỈ mời khởi động lại khi lượt kiểm VỪA nói có bản
 * mới… mọc một dải cảnh báo thường trực chỉ dạy người ta bỏ qua nó»). Một lượt kiểm là MỘT sự
 * thật có hạn dùng: câu chữ và cái cờ phải sống chết cùng nhau, nếu không thì đây là hai bản sao
 * của một sự thật — thứ mà chính hook này sinh ra để dẹp.
 */
export function useKiemBanApp(resetSau = 12_000): KetQuaKiemBanApp {
  const t = useT();
  const [checking, setChecking] = React.useState(false);
  const [message, setMessage] = React.useState<string | undefined>(undefined);
  const [found, setFound] = React.useState(false);

  /* Hẹn giờ phải huỷ được khi component chết: gõ vào state của một component đã unmount là
     cảnh báo React, và ở đây còn là một lượt vẽ vô ích mỗi lần đóng Control Center. */
  const hen = React.useRef<number | null>(null);
  React.useEffect(() => () => {
    if (hen.current !== null) window.clearTimeout(hen.current);
  }, []);

  const check = React.useCallback(() => {
    if (checking) return;
    setChecking(true);
    setMessage(undefined);
    setFound(false);
    void (async () => {
      try {
        const kq = await checkUpdate();
        /* `null` = bản trình duyệt (vite 5174), không có Tauri. Nói đúng như thế bằng nhánh
           «chưa cấu hình» thay vì bịa một câu thứ hai cho một ca chỉ máy dev gặp — cùng phép
           với `doCheckUpdate` của Control Center. */
        if (kq === null || kq.state === 'off') {
          setMessage(t('No update location is configured — the app makes no network request (see docs/PHAT-HANH.md).'));
        } else if (kq.state === 'available' && kq.latest) {
          setFound(true);
          setMessage(t('SKY Engine {version} is out — install the new build to update this engine.', { version: kq.latest.version }));
        } else if (kq.state === 'needs-newer-macos' && kq.latest) {
          setMessage(t('Version {version} is out, but it needs macOS {minMacos} or newer.', { version: kq.latest.version, minMacos: kq.latest.minMacos ?? '?' }));
        } else {
          setMessage(t('You are on the latest build.'));
        }
      } catch (error) {
        setMessage(t('Could not reach the server — {e}', { e: error instanceof Error ? error.message : String(error) }));
      } finally {
        setChecking(false);
        if (hen.current !== null) window.clearTimeout(hen.current);
        hen.current = window.setTimeout(() => {
          setMessage(undefined);
          /* Cùng một nhịp, không phải hai — xem khối ⚠ ở docstring trên. */
          setFound(false);
        }, resetSau);
      }
    })();
  }, [checking, resetSau, t]);

  return { checking, message, found, check };
}
