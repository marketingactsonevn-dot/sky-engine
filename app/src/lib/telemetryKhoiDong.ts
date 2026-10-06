/**
 * HAI CỬA BẮT SỰ CỐ GẮN Ở TẦNG `main.tsx` (mục 15, 23/08).
 *
 * Tách khỏi `main.tsx` vì `main.tsx` là chỗ KHỞI ĐỘNG, không phải chỗ chứa logic — và vì hai cửa
 * dưới đây có lý do riêng đủ dài để cần chỗ viết ra.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * CỬA 1 · «WEBVIEW VỪA SẬP À?» — hỏi Rust, không đoán
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * WKWebView mất tiến trình nội dung (ảnh 45 MP + canvas lớn ⇒ jetsam) là cửa sổ trắng vĩnh viễn.
 * SH-09 đã chữa: Rust bắt `on_web_content_process_terminate` rồi `wv.reload()`. Nhưng chính cú
 * reload ấy xoá sạch mọi biến trong webview — nên KHÔNG có cách nào để trang tự biết mình vừa
 * sống lại từ một cú sập. Cờ nằm bên Rust thì biết, và `webview_da_sap` là cờ đọc-rồi-xoá nên
 * một tai nạn được kể đúng một lần.
 *
 * Cách sai đã cân nhắc và bỏ: một dấu «đang mở» trong `localStorage`, xoá lúc đóng sạch. Nó
 * KHÔNG phân biệt được sập với ⌘R, với `kill -9`, hay với mất điện — tức nó sẽ báo sự cố cho
 * những lần không có sự cố nào, và một dải báo kêu oan vài lần là một dải báo bị bỏ qua mãi mãi.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * CỬA 2 · NGOẠI LỆ CHƯA BẮT NGOÀI CÂY REACT
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * `ErrorBoundary` chỉ thấy lỗi ném ra TRONG lượt render. Lỗi trong một handler `onClick`, trong
 * một `setTimeout`, hay một promise không ai `.catch()` thì cây React không hay biết — app vẫn
 * vẽ bình thường trong khi một việc vừa chết câm. Hai listener dưới đây là chỗ duy nhất thấy
 * chúng.
 *
 * KHÔNG `preventDefault()`, KHÔNG nuốt: hai listener này chỉ ĐỌC. Console vẫn nhận nguyên stack,
 * hành vi mặc định của trình duyệt giữ nguyên — thêm một máy quan sát không được đổi một hành vi
 * nào đang có.
 */

import { ghiNhanSuCo } from './telemetryRunState';
import { webviewVuaSap } from './telemetryGom';

/** Câu lỗi mang vào báo cáo bị cắt ngắn ở đây nữa (`locBaoCao` cũng cắt) — hai tầng, cùng lẽ. */
const TRAN_CAU_LOI = 300;

function cauLoi(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}`.slice(0, TRAN_CAU_LOI);
  if (typeof v === 'string') return v.slice(0, TRAN_CAU_LOI);
  try {
    return String(v).slice(0, TRAN_CAU_LOI);
  } catch {
    return 'không diễn giải được';
  }
}

let daGan = false;

/** Gắn hai cửa. Gọi được nhiều lần mà chỉ gắn một lần — StrictMode dựng đôi mọi thứ. */
export async function initSuCo(): Promise<void> {
  if (daGan) return;
  daGan = true;

  window.addEventListener('error', (e) => {
    /* `ErrorEvent` của một thẻ `<img>`/`<script>` hỏng cũng bắn vào đây nhưng KHÔNG mang
       `error` — đó là lỗi tải tài nguyên, không phải ngoại lệ, và báo cáo nó là báo nhầm. */
    if (!(e instanceof ErrorEvent) || e.error === undefined || e.error === null) return;
    ghiNhanSuCo('ngoai-le-front', { loi: cauLoi(e.error), nguon: 'window.onerror' });
  });

  window.addEventListener('unhandledrejection', (e) => {
    ghiNhanSuCo('ngoai-le-front', {
      loi: cauLoi((e as PromiseRejectionEvent).reason),
      nguon: 'promise',
    });
  });

  if (await webviewVuaSap()) {
    ghiNhanSuCo('webview-sap', { daNapLai: true });
  }
}
