/**
 * «VỎ APP ĐANG NGẮN» — một cờ, đo một lần ở gốc shell, chảy xuống cả cây bằng context (04/09).
 *
 * Cửa sổ 11 inch (1366×768 trừ menu bar + title bar ≈ 715 px, `minHeight` Tauri 640) không đủ
 * cao cho hình học đã ký của ba workspace: rail Retouch 9 ô 48 px, thanh pipeline Cut 106 px,
 * dock MiniMax 128 px. Mỗi nơi ấy có một BẢN NGẮN — nhưng chúng phải cùng lật ở MỘT ngưỡng, từ
 * MỘT phép đo, không thì rail đã co mà thanh pipeline còn cao và người dùng thấy app «giật».
 *
 * VÌ SAO CONTEXT + HOOK NHƯ `useHeaderHep`, KHÔNG PHẢI MEDIA QUERY:
 *   · toàn app đặt `zoom: var(--ui-zoom)` (Shift + «+» / «−»). Dưới `zoom`, `innerHeight` và số
 *     đo CSS của shell là hai đơn vị khác nhau; `@media (max-height)` đọc đơn vị viewport, còn
 *     bố cục viết bằng đơn vị CSS. `ResizeObserver` trên gốc shell trả đúng đơn vị bố cục.
 *   · Rail nhận qua prop `rail` của `<Shell>` nhưng RENDER trong cây Shell — context tới được
 *     mà không xâu prop qua `App.tsx`.
 *
 * NGƯỠNG 680 CSS px: 715 px thật ở 100 % còn ĐỦ cho bố cục đầy (không ngắn); 715 / 1,1 = 650 ở
 * 110 % và 640 (cửa sổ thấp nhất) thì ngắn. Đo bằng `offsetHeight` (CSS px, cùng đơn vị với
 * ngưỡng) chứ không `getBoundingClientRect().height` (pixel màn hình dưới zoom).
 *
 * Trong jsdom (mọi gate) `ResizeObserver` câm và `offsetHeight` = 0, nên cờ ở lại `false` và mọi
 * gate cũ thấy đúng bố cục đầy như trước — không phép nào phải sửa.
 */
import React from 'react';

/** Chiều cao gốc shell (CSS px) mà DƯỚI nó vỏ app chuyển sang bản ngắn. */
export const NGUONG_SHELL_NGAN = 680;

const ShellNganContext = React.createContext(false);

/** Provider — gốc mỗi workspace (Shell · CutWorkspace · MiniMaxWorkspace) bọc cây của nó.
 *  MiniMax chỉ thật sự bọc từ 10/09 (gói C) — trước đó câu này hứa hộ, token `strip-ngan` nằm không. */
export const ShellNganProvider = ShellNganContext.Provider;

/** Đọc cờ từ bất kỳ node nào trong cây workspace. */
export function useShellNgan(): boolean {
  return React.useContext(ShellNganContext);
}

/**
 * Đo gốc shell — cùng khuôn `useHeaderHepDo` ở `Header.tsx`: một phép đo đồng bộ trước lượt sơn
 * đầu (`useLayoutEffect`, không để lộ một khung bố cục đầy trên cửa sổ thấp) rồi `ResizeObserver`
 * theo dõi tiếp. `borderBoxSize.blockSize` trước, `contentRect.height` là đường lui.
 */
export function useShellNganDo(ref: React.RefObject<HTMLElement | null>): boolean {
  const [ngan, setNgan] = React.useState(false);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 0 = chưa có bố cục (jsdom). Đoán bừa lúc ấy là co rail trên một màn 4K — giữ bản đầy.
    if (el.offsetHeight > 0) setNgan(el.offsetHeight < NGUONG_SHELL_NGAN);

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e) return;
      const cao = e.borderBoxSize?.[0]?.blockSize ?? e.contentRect?.height ?? 0;
      if (cao > 0) setNgan(cao < NGUONG_SHELL_NGAN);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  return ngan;
}
