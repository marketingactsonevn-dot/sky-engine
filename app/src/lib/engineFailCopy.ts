/**
 * LÝ DO ENGINE KHÔNG DẬY → CÂU + NÚT TRÊN HEADER (SH-03 / UX-01, 22/08). Hàm thuần, có gate.
 *
 * Trước 22/08 máy chưa cài «CAI PYTHON 3.12.pkg» chỉ thấy chip đỏ «engine offline» + nút Restart
 * lặp vô tận; câu chỉ đường nằm ở stderr của Rust — hư không khi mở app từ Finder. Rust nay mang
 * `kind` lên qua `service_status` / sự kiện `service-failed`; bảng này quyết định Header nói gì và
 * đưa nút nào. Mọi chuỗi là KHOÁ i18n (tiếng Anh) — chỗ render bọc `t()`.
 */

import type { EngineFailReason } from './api';

export interface EngineFailCopy {
  /** Dòng chữ cạnh chip (khoá i18n) + biến thế cho `t()` (mã thoát). */
  caption: string;
  captionVars?: Record<string, string | number>;
  /** Nút chính: mở bộ cài (thiếu Python) hay khởi động lại engine. */
  action: 'open-installer' | 'restart';
  /** Nhãn nút chính (khoá i18n). */
  actionLabel: string;
  /** Có nút phụ «Kiểm tra lại» (= restart) không — chỉ ở ca thiếu Python, nơi nút chính không phải restart. */
  retry: boolean;
}

export function engineFailCopy(reason: EngineFailReason | null): EngineFailCopy {
  switch (reason?.kind) {
    case 'no_python312':
      // Restart không chữa được việc thiếu framework — nút chính phải là mở bộ cài.
      return {
        caption: 'Python 3.12 is not installed — run «CAI PYTHON 3.12.pkg» from the installer disk',
        action: 'open-installer',
        actionLabel: 'Open Python installer',
        retry: true,
      };
    case 'no_engine':
      return { caption: 'Engine files are missing from this build', action: 'restart', actionLabel: 'Restart engine', retry: false };
    case 'no_interpreter':
      return { caption: 'No Python for the engine — run engine/bootstrap.py', action: 'restart', actionLabel: 'Restart engine', retry: false };
    case 'exited_before_ready':
      return {
        caption: reason?.code != null
          ? 'Engine exited with code {code} before it was ready — see engine-stderr.log'
          : 'Engine was killed before it was ready — see engine-stderr.log',
        captionVars: reason?.code != null ? { code: reason.code } : undefined,
        action: 'restart',
        actionLabel: 'Restart engine',
        retry: false,
      };
    case 'crashed':
      return { caption: 'Engine crashed twice in a minute — see engine-stderr.log', action: 'restart', actionLabel: 'Restart engine', retry: false };
    case 'spawn_error':
      return { caption: 'Could not start the engine process', action: 'restart', actionLabel: 'Restart engine', retry: false };
    default:
      return { caption: 'engine offline', action: 'restart', actionLabel: 'Restart engine', retry: false };
  }
}
