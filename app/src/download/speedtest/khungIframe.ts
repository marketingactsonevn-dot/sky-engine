/**
 * KHUNG THẬT = MỘT IFRAME CÙNG GỐC (DL-01, gói D). Xem `trongKhung.ts` cho lý do cô lập.
 *
 * `taoKhungIframe()` trả một `KhungSpeedtest`: `chay(cb)` dựng iframe ẩn trỏ `/speedtest.html`
 * (Vite build nó thành trang thứ hai — `vite.config.ts` `rollupOptions.input`), đợi `load`, rồi gọi
 * `contentWindow.__skySpeedtestKhung.chay(cb)`. `huy()` gỡ iframe — đó là cú huỷ thật.
 *
 * Iframe `sandbox="allow-scripts allow-same-origin"`: cùng gốc để cửa sổ cha gọi thẳng hàm bên
 * trong (không postMessage), `allow-scripts` để module chạy; không form, không popup, không
 * top-navigation. `aria-hidden` + `hidden`: nó không có gì để nhìn.
 */
import type { KhungSpeedtest } from './cauHinhDo';

export const DUONG_TRANG_KHUNG = '/speedtest.html';

export function taoKhungIframe(): KhungSpeedtest {
  let iframe: HTMLIFrameElement | null = null;
  let daHuy = false;
  return {
    chay: (cb) => {
      const el = document.createElement('iframe');
      el.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      el.setAttribute('aria-hidden', 'true');
      el.setAttribute('title', 'speedtest');
      el.setAttribute('data-download-speedtest-khung', '');
      el.hidden = true;
      el.src = new URL(DUONG_TRANG_KHUNG, window.location.href).toString();
      el.addEventListener('load', () => {
        if (daHuy) return;
        const w = el.contentWindow;
        const cua = w?.__skySpeedtestKhung;
        if (!cua) {
          cb.onLoi('speedtest frame did not expose its entry');
          return;
        }
        try {
          cua.chay(cb);
        } catch (e) {
          cb.onLoi(String(e));
        }
      });
      el.addEventListener('error', () => {
        if (!daHuy) cb.onLoi('speedtest frame failed to load');
      });
      iframe = el;
      document.body.appendChild(el);
    },
    huy: () => {
      daHuy = true;
      const el = iframe;
      iframe = null;
      if (el) {
        // Đổi src về blank TRƯỚC khi gỡ: WebKit huỷ mọi fetch của document cũ ngay tại đây.
        try {
          el.src = 'about:blank';
        } catch {
          /* iframe đã rời cây */
        }
        el.remove();
      }
    },
  };
}
