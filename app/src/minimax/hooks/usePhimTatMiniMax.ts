/**
 * PHÍM TẮT CỦA WORKSPACE MINIMAX (07/09) — lệnh Boss: «mỗi workspace đều cần có Shortcut».
 *
 * Cùng khuôn và cùng ba cửa nhả phím với `download/hooks/usePhimTatDownload.ts`; đọc docstring
 * bên đó cho phần chung, ở đây chỉ ghi những gì RIÊNG của MiniMax.
 *
 * ================================================================================================
 * SÁU DÒNG, SÁU LỐI VÀO CÓ THẬT
 * ================================================================================================
 *   · Tạo / Huỷ / Mở kết quả / Nhả RAM → `services/generateService.ts` (`startGenerate`,
 *     `cancelRun`, `openOutput`, `releaseRam`) — đúng bốn hàm mà bốn cái nút đang gọi.
 *   · Nhảy tới ô prompt → `#minimax-prompt`, id có sẵn của `PromptPanel` (nó đã cần id cho
 *     `<Field htmlFor>`, nên đây không phải một hợp đồng DOM mới).
 *   · Mở ngăn thư viện → `[data-minimax-footer-expand]`, hợp đồng đã có sẵn trong `MiniMaxFooter`.
 *
 * ================================================================================================
 * PHÍM TẮT KHÔNG ĐƯỢC PHÉP GIỎI HƠN CÁI NÚT
 * ================================================================================================
 * `startGenerate` không tự kiểm tra điều kiện — `CreateAction` mới là nơi tính `blocked` (thiếu
 * gói model, đang chạy, đang phóng to, prompt sai). Một phím tắt gọi thẳng service là một đường
 * VÒNG QUA mọi cái chặn ấy: ⌘Return khi gói FL2VA chưa tải xong sẽ bắn một lượt chạy mà cái nút
 * đang cố tình mờ đi để ngăn.
 * Nên phím Tạo ở đây đi qua CHÍNH cái nút: tìm nó trong DOM, nếu `disabled` thì nhả phím, còn
 * không thì `click()`. Một luật chặn, một chỗ giữ — và ngày ai thêm điều kiện thứ năm vào
 * `CreateAction`, phím tắt tự biết mà không phải sửa file này.
 *
 * ================================================================================================
 * HỘP MODAL THÌ NHẢ PHÍM — TRỪ ⌘. TRONG NGĂN THƯ VIỆN (26/09)
 * ================================================================================================
 * Ngăn Thư viện là modal (quyết định ở đầu `MiniMaxFooter.tsx`), nên luật chung «thấy
 * `aria-modal` là nhả» vẫn áp cho mọi phím. Ngoại lệ ĐÚNG MỘT: `minimax.huy` khi MỌI hộp modal
 * đang mở đều là ngăn ấy. Huỷ lượt đang chạy là việc ngăn cố ý chừa lại (dải «đang render» nổi
 * trên lớp phủ cho chuột) — bàn phím phải có cùng quyền đó. Không gỡ lá chắn ở bảng phím chung
 * hay bảng workspace khác, không mở phím nào khác. Một lượt, một lệnh huỷ: đã `cancelling` thì
 * bấm lại (kể cả auto-repeat) không gửi lần hai; lượt PHÓNG TO không phải việc của phím này.
 */

import React from 'react';

import { khopPhim, PHIM_TAT_DOI, PHIM_TAT_CUT_DOI, docPhim } from '../../lib/phimTat/dangKy';
import { isTypingTarget } from '../../lib/typingTarget';
import { cancelRun, openOutput, releaseRam } from '../services/generateService';
import { useStore } from '../store/useStore';

export function usePhimTatMiniMax(dangMo: boolean): void {
  const [bang, setBang] = React.useState(() => docPhim('minimax'));
  React.useEffect(() => {
    const lam = (): void => setBang(docPhim('minimax'));
    window.addEventListener(PHIM_TAT_DOI, lam);
    window.addEventListener(PHIM_TAT_CUT_DOI, lam);
    return () => {
      window.removeEventListener(PHIM_TAT_DOI, lam);
      window.removeEventListener(PHIM_TAT_CUT_DOI, lam);
    };
  }, []);

  React.useEffect(() => {
    if (!dangMo) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing) return;
      if (isTypingTarget(e.target)) return;

      const id = khopPhim(e, 'minimax', bang);
      if (!id || !id.startsWith('minimax.')) return; // phím `chung.*` là của `useShortcuts`
      const modal = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')];
      if (modal.length > 0 && !(id === 'minimax.huy' && modal.every((m) => m.hasAttribute('data-minimax-library-drawer')))) return;

      const st = useStore.getState();
      switch (id) {
        case 'minimax.oNhap': {
          const o = document.getElementById('minimax-prompt') as HTMLTextAreaElement | null;
          if (!o) return;
          e.preventDefault();
          o.focus();
          o.select();
          return;
        }
        case 'minimax.tao': {
          // Đi qua CHÍNH cái nút — xem khối «PHÍM TẮT KHÔNG ĐƯỢC PHÉP GIỎI HƠN CÁI NÚT».
          const nut = document.querySelector<HTMLButtonElement>('[data-minimax-tao]');
          if (!nut || nut.disabled) return;
          e.preventDefault();
          nut.click();
          return;
        }
        case 'minimax.huy':
          if (st.genStatus !== 'generating') return; // đang `cancelling` thì bấm nữa là vô nghĩa
          e.preventDefault();
          void cancelRun();
          return;
        case 'minimax.moKetQua':
          if (!st.genOutputPath) return;
          e.preventDefault();
          void openOutput(st.genOutputPath);
          return;
        case 'minimax.nhaRam':
          e.preventDefault();
          void releaseRam();
          return;
        case 'minimax.khay': {
          const nut = document.querySelector<HTMLButtonElement>('[data-minimax-footer-expand]');
          if (!nut) return;
          e.preventDefault();
          nut.click();
          return;
        }
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dangMo, bang]);
}
