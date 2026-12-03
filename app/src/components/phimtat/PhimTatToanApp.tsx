/**
 * BỘ NỐI BẢNG PHÍM VÀO MỌI WORKSPACE (07/09).
 *
 * `HopPhimTat` là cái hộp; đây là sợi dây. Một component nhỏ, gắn ở lớp overlay của MỖI workspace,
 * lo đúng ba việc:
 *   1. Đọc workspace đang mở và truyền xuống làm `phamVi` — bảng luôn nói về màn hình đang đứng.
 *   2. Nghe phím mở bảng (`chung.bangPhim`, mặc định `?`) qua SỔ, nên nó gán lại được như mọi
 *      phím khác. Bản `ShortcutsOverlay` cũ so thẳng `event.key === '?'` — một phím kê trong bảng
 *      mà chính nó không sửa được là một ngoại lệ không ai giải thích nổi.
 *   3. Nghe `MO_BANG_PHIM` để một nút ở Trung tâm cấu hình mở được bảng mà không phải kéo một sợi
 *      state xuyên các nhánh của `app shell` — hub và bảng phím không có quan hệ cha con nào.
 *
 * BA CỬA NHẢ PHÍM giữ nguyên của `ShortcutsOverlay` (đã đo và ghi lại từ Đợt 9): đang gõ trong ô
 * nhập thì `?` là một KÝ TỰ; IME đang ghép vần thì nhả; và một hộp thoại khác đang mở thì im —
 * trừ khi hộp đang mở LÀ CHÍNH NÓ, vì lúc ấy `?` là cửa đóng.
 */

import React from 'react';

import { HopPhimTat } from './HopPhimTat';
import { docPhim, khopPhim, PHIM_TAT_CUT_DOI, PHIM_TAT_DOI } from '../../lib/phimTat/dangKy';
import type { PhamVi } from '../../lib/phimTat/dangKy';
import { isTypingTarget } from '../../lib/typingTarget';
import { useStore } from '../../store/useStore';

/* Sự kiện mở bảng từ nơi khác. KHÔNG export: cửa công khai là `moBangPhimTat()` ngay dưới —
   một cái tên hàm nói rõ việc, còn một chuỗi sự kiện để lộ ra ngoài chỉ mời người ta tự
   `dispatchEvent` và bỏ qua mọi thứ hàm kia lo. */
const MO_BANG_PHIM = 'sky:mo-bang-phim';

/** Mở bảng phím tắt của workspace đang đứng. Dùng được từ bất kỳ đâu trong app. */
export function moBangPhimTat(): void {
  window.dispatchEvent(new CustomEvent(MO_BANG_PHIM));
}

/* ── «BẢNG ĐANG MỞ?» — một tín hiệu bé, cho Fast Cut ────────────────────────────────────────────
   `cut/hooks/useKeyboardShortcuts.ts` TẮT toàn bộ bàn phím timeline khi bảng phím mở (`enabled`),
   và nó có quyền đó: đang gán phím mà `4` vẫn nhảy sang clip 4 thì cú gán nào cũng kèm một tác
   dụng phụ. Trước 07/09 cờ ấy là state cục bộ của `CutWorkspace` vì hộp cũng là của nó; nay hộp
   là của app, nên cờ phải đi cùng hộp.
   `useSyncExternalStore` chứ không Context: một Provider chỉ để mang một boolean là một tầng cây
   thêm cho mọi workspace, trong khi đúng MỘT nơi đọc nó. */
let dangMoBang = false;
const nguoiNghe = new Set<() => void>();

function dangKyNghe(fn: () => void): () => void {
  nguoiNghe.add(fn);
  return () => nguoiNghe.delete(fn);
}

function datDangMo(v: boolean): void {
  if (dangMoBang === v) return;
  dangMoBang = v;
  for (const fn of nguoiNghe) fn();
}

/** Bảng phím tắt có đang mở không. */
export function useBangPhimDangMo(): boolean {
  return React.useSyncExternalStore(dangKyNghe, () => dangMoBang, () => false);
}

export function PhimTatToanApp(): React.ReactElement {
  const workspace = useStore((s) => s.workspace);
  const phamVi = workspace as Exclude<PhamVi, 'chung'>;
  const [mo, setMo] = React.useState(false);
  const moRef = React.useRef(mo);
  moRef.current = mo;

  const bangRef = React.useRef(docPhim(phamVi));
  React.useEffect(() => {
    bangRef.current = docPhim(phamVi);
    const lam = (): void => {
      bangRef.current = docPhim(phamVi);
    };
    window.addEventListener(PHIM_TAT_DOI, lam);
    window.addEventListener(PHIM_TAT_CUT_DOI, lam);
    return () => {
      window.removeEventListener(PHIM_TAT_DOI, lam);
      window.removeEventListener(PHIM_TAT_CUT_DOI, lam);
    };
  }, [phamVi]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing) return;
      if (isTypingTarget(e.target)) return;
      const command = khopPhim(e, phamVi, bangRef.current);
      if (command !== 'chung.bangPhim' && command !== 'chung.command') return;
      if (command === 'chung.command') {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        window.dispatchEvent(new Event('sky:open-commands'));
        return;
      }
      /* Hộp KHÁC đang mở thì im. Bảng ĐANG mở thì hộp modal duy nhất là chính nó, nên `?` vẫn
         đóng được — cùng cửa `aria-modal` mà `useShortcuts`/`Viewer`/`DesignPanel` đang soi. */
      if (!moRef.current && document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      setMo((v) => !v);
    };
    const onMo = (): void => setMo(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(MO_BANG_PHIM, onMo);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(MO_BANG_PHIM, onMo);
    };
  }, [phamVi]);

  React.useEffect(() => {
    datDangMo(mo);
    return () => datDangMo(false); // workspace bị tháo giữa lúc bảng mở ⇒ cờ không kẹt lại
  }, [mo]);

  return <HopPhimTat open={mo} onClose={() => setMo(false)} phamVi={phamVi} />;
}
