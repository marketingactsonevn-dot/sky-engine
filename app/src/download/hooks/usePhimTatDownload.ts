/**
 * PHÍM TẮT CỦA WORKSPACE DOWNLOAD (07/09) — lệnh Boss: «mỗi workspace đều cần có Shortcut».
 *
 * ================================================================================================
 * TRƯỚC HÔM NAY WORKSPACE NÀY KHÔNG CÓ MỘT PHÍM TẮT NÀO
 * ================================================================================================
 * Cả `download/` chỉ có hai chỗ nghe bàn phím, và cả hai là phím của MỘT Ô: Enter trong ô link
 * (`UrlBar`) và Enter/Space trên một hàng hàng đợi (`QueueItemRow`) — tức là hành vi mặc định của
 * một ô nhập và của một nút, không phải phím tắt. `hooks/useShortcuts.ts` của Retouch thì đóng
 * cửa ngay từ đầu (`if (store.workspace !== 'retouch') return`, chỉ chừa ⌘, và cỡ giao diện) —
 * đúng, vì P/X/U của Retouch mà lọt sang đây là sửa nhầm phiên Retouch đang khuất.
 *
 * Nên hook này KHÔNG phải là «bật lại» gì cả: nó là cửa đầu tiên của workspace này.
 *
 * ================================================================================================
 * MỌI DÒNG ĐỀU GỌI MỘT ACTION CÓ THẬT
 * ================================================================================================
 * Luật của sổ phím (`lib/phimTat/dangKy.ts`): bảng là bản sao của sự thật. Mười dòng dưới đây gọi
 * đúng mười lối vào đã có trong `store/useStore.ts` từ trước — `startAll`, `stopAll`, `clearDone`,
 * `removeItem`, `startItem`, `cancelItem`, `select`, `checkClipboard`/`acceptSuggestion` — không
 * một hành vi mới nào được bịa ra để có phím mà gán.
 *
 * ================================================================================================
 * BA CỬA NHẢ PHÍM, THEO ĐÚNG NẾP CỦA `useShortcuts`
 * ================================================================================================
 *   1. `isTypingTarget` — đang gõ trong ô link thì Delete là XOÁ CHỮ, không phải bỏ mục.
 *   2. `defaultPrevented` — ai đó đã trả lời cú bấm này rồi.
 *   3. Một hộp thoại `aria-modal` đang mở — phím nghiệp vụ của màn nền không được chạy sau lưng nó.
 * Cửa 3 dùng đúng dấu hiệu mà `useShortcuts`, `Viewer` và `DesignPanel` đang soi; thêm một quy ước
 * thứ hai cho cùng câu hỏi là hai quy ước sẽ lệch nhau.
 */

import React from 'react';

import { khopPhim, PHIM_TAT_DOI, PHIM_TAT_CUT_DOI, docPhim } from '../../lib/phimTat/dangKy';
import { isTypingTarget } from '../../lib/typingTarget';
import { translate, getLang } from '../../lib/i18n';
import { notify } from '../host';
import { useStore } from '../store/useStore';

/** Ô nhập link — hợp đồng DOM để phím «nhảy tới ô link» tìm được nó mà không cần một ref xuyên cây. */
export const O_LINK = 'data-download-o-link';

export function usePhimTatDownload(dangMo: boolean): void {
  /* Bảng phím đọc MỘT lần rồi nghe hai sự kiện đổi (sổ chung + sổ Fast Cut). Đọc localStorage
     trong từng cú bấm là một phép JSON.parse mỗi lần gõ phím. */
  const [bang, setBang] = React.useState(() => docPhim('download'));
  React.useEffect(() => {
    const lam = (): void => setBang(docPhim('download'));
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
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      const id = khopPhim(e, 'download', bang);
      if (!id || !id.startsWith('download.')) return; // phím `chung.*` là của `useShortcuts`
      /* Hook không phải component nên không dùng `useT`; dịch bằng cửa tĩnh, đúng lúc bấm. */
      const t = (k: string): string => translate(getLang(), k);

      const st = useStore.getState();
      const dang = st.selectedId ? st.items.find((x) => x.id === st.selectedId) ?? null : null;
      /** Thứ tự HIỂN THỊ của hàng đợi — mũi tên đi theo đúng thứ tự người ta nhìn thấy. */
      const i = dang ? st.items.findIndex((x) => x.id === dang.id) : -1;

      switch (id) {
        case 'download.oNhap': {
          const o = document.querySelector<HTMLInputElement>(`[${O_LINK}]`);
          if (!o) return; // ô chưa dựng xong: nhả phím còn hơn nuốt nó rồi không làm gì
          e.preventDefault();
          o.focus();
          o.select();
          return;
        }
        case 'download.chayHet':
          e.preventDefault();
          st.startAll();
          return;
        case 'download.dungHet':
          e.preventDefault();
          st.stopAll();
          return;
        case 'download.donXong':
          e.preventDefault();
          st.clearDone();
          return;
        case 'download.boMuc':
          if (!dang) return;
          e.preventDefault();
          st.removeItem(dang.id);
          return;
        case 'download.chayMuc':
          if (!dang) return;
          e.preventDefault();
          /* `startItem` trên một mục ĐÃ KẾT THÚC là «thử lại» — đúng thứ người ta muốn khi bấm
             Enter trên một dòng đỏ, nên không chặn theo trạng thái ở đây. */
          st.startItem(dang.id);
          return;
        case 'download.huyMuc':
          if (!dang) return;
          e.preventDefault();
          st.cancelItem(dang.id);
          return;
        case 'download.mucTruoc':
        case 'download.mucSau': {
          if (!st.items.length) return;
          e.preventDefault();
          /* Chưa chọn gì thì mũi tên LÊN vào mục cuối, mũi tên XUỐNG vào mục đầu — cùng nếp với
             mọi danh sách của macOS, và nó cho người dùng bàn phím một đường vào danh sách mà
             không phải với tay ra chuột. */
          const buoc = id === 'download.mucSau' ? 1 : -1;
          const ke =
            i < 0
              ? (buoc === 1 ? 0 : st.items.length - 1)
              : Math.min(st.items.length - 1, Math.max(0, i + buoc));
          st.select(st.items[ke]?.id ?? null);
          return;
        }
        case 'download.danLink':
          e.preventDefault();
          /* ĐỌC CLIPBOARD CỦA CHÍNH LẦN BẤM NÀY (sửa 08/09, audit Astra R2-006).
             Bản 07/09 gọi `checkClipboard()` rồi «nhận bất cứ gợi ý nào còn trong store» — mà
             hàm ấy có sáu nhánh nhả sớm KHÔNG xoá gợi ý cũ, nên bấm dán lúc clipboard đang là
             một đoạn văn bản vẫn thêm vào cái link của mười phút trước; và nó nhả hẳn khi người
             dùng tắt gợi ý tự động, tức cái tắt ấy giết luôn một lệnh người ta vừa chủ động ra.
             `danTuClipboard` trả kết quả của chính lần đọc ấy, nên phím tắt nói được câu đúng
             thay vì im lặng. */
          void st.danTuClipboard().then((kq) => {
            if (kq === 'khong-co-link') {
              notify('warn', t('No link in the clipboard — copy a video link first.'));
            } else if (kq === 'trung') {
              notify('info', t('Already in the list — every link pasted is a duplicate.'));
            }
          });
          return;
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dangMo, bang]);
}
