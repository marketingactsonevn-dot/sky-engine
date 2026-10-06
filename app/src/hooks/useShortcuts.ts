/**
 * APP-WIDE SHORTCUTS — Boss decision I7: the full set of basic shortcuts for the features that
 * exist, Photoshop style.
 *
 * ============================================================================================
 * TRƯỚC BẢN NÀY, HEADER HỨA BẢY PHÍM TẮT MÀ KHÔNG PHÍM NÀO TỒN TẠI
 * ============================================================================================
 * Đo được: `grep -rn "addEventListener('key" src/` chỉ ra BỐN chỗ nghe phím, cả bốn đều là cục
 * bộ (Escape của ba hộp thoại, và ⌘Z của nét vẽ khi đang cầm cọ). Trong khi đó `Header.tsx` in
 * ra tooltip `Undo (⌘Z)`, `Redo (⌘⇧Z)`, `Open photos (⌘O)`, `Export settings (⌘⇧E)`,
 * `Export … (⌘E)`, `Control Center (⌘,)`, `Clear all edits (⌘⇧R)`. Bảy lời hứa, không cái nào
 * bấm được. File này là chỗ trả nợ đúng bảy cái đó, cộng phần I7 đòi thêm.
 *
 * ============================================================================================
 * BẢNG PHÍM
 * ============================================================================================
 *   ⌘Z / ⌘⇧Z          hoàn tác / làm lại
 *   ⌘O                 mở ảnh            ⌘E xuất ngay      ⌘⇧E hộp thoại xuất
 *   ⌘,                 Control Center    ⌘⇧R xoá hết chỉnh sửa
 *   ⌘A                 chọn mọi ảnh đang hiện trên dải phim (UX-06)
 *   ⌘⇧C / ⌘⇧V          chép chỉnh sửa của ảnh đang mở / dán lên lô đã chọn (RT-09)
 *   1 … 9              đổi tab, ĐÚNG THỨ TỰ RAIL
 *                      (color·portrait·reshape·lut·makeup·bg·crop·design·ai)
 *   , / .              ảnh trước / ảnh sau  (mnemonic « ‹ › », xem "VÌ SAO KHÔNG DÙNG MŨI TÊN")
 *   ← / →              ảnh trước / ảnh sau khi focus KHÔNG ở thanh trượt/dial/ô nhập và không ở
 *                      tab Design (UX-11, 22/08 — xem `ownsArrowKeys`)
 *   ⇧1 … ⇧5            gắn 1–5 sao        ⇧0 bỏ sao
 *   P / X / U          CULL (UX-11): giữ · loại · gỡ cờ — đúng ba phím của Lightroom. Áp cho lô
 *                      ĐANG CHỌN, không chọn gì thì cho tấm đang mở; một cú bấm = MỘT bước undo
 *                      dù lô 300 ảnh. Nhả ở tab Thiết kế và khi đang cầm cọ (U là phím thêm hình
 *                      chữ nhật của DesignPanel).
 *   G                  lưới ↔ một ảnh (UX-11), cùng hàng rào Thiết kế/cọ
 *   H                  bật/tắt bảng lịch sử
 *   F                  vừa khung — trả lời cho tooltip «Fit to window (F)» ở cụm zoom
 *   B                  so sánh trước/sau — trả lời cho tooltip «Compare (B)» trên dải phim
 *   \  (GIỮ)           xem ảnh gốc — I3. KHÔNG nằm ở đây: nó sống trong `Viewer` cùng chỗ với
 *                      `clip-path` mà nó điều khiển. Xem khối GIỮ PHÍM XEM ẢNH GỐC ở Viewer.
 *
 * VÌ SAO SỐ THÌ DÙNG `event.code` CHỨ KHÔNG DÙNG `event.key`: `⇧1` cho `key === '!'` trên bàn
 * phím Mỹ, `'"'` trên bàn phím Pháp… `code === 'Digit1'` là VỊ TRÍ PHÍM, không đổi theo bố cục.
 *
 * VÌ SAO KHÔNG DÙNG MŨI TÊN CHO ẢNH TRƯỚC/SAU: đo được 8 component đã nghe `ArrowLeft/Right`
 * trên chính phần tử của chúng (`Slider`, `CropOverlay`, `AngleDial`, `ColorWheel`,
 * `ColorPickerPopover` ×3, `CurveEditor`, `RulerStrip`, `CompareSlider`). Một listener toàn cục
 * cho mũi tên sẽ chạy CÙNG LÚC với chúng: đang tinh chỉnh một thanh trượt bằng bàn phím thì mỗi
 * phím mũi tên vừa nhích giá trị vừa NHẢY SANG ẢNH KHÁC. Không có cách nào phân biệt đáng tin từ
 * tầng window, nên chọn cặp phím chưa ai dùng.
 *
 * ============================================================================================
 * BA CỬA CHẶN — KHÔNG ĐƯỢC CƯỚP PHÍM CỦA NGƯỜI ĐANG GÕ
 * ============================================================================================
 *   1. Tiêu điểm đang ở ô nhập / vùng sửa chữ  → nhả hết, kể cả phím có ⌘ (⌘Z trong một ô text
 *      là hoàn tác CỦA Ô ĐÓ; cướp nó là làm hỏng thao tác gõ).
 *   2. Một hộp thoại modal đang mở (`[role="dialog"][aria-modal="true"]`: Xuất ảnh, Control
 *      Center, New Document) → nhả hết. Bấm `3` trong hộp thoại Xuất mà tab phía sau đổi là một
 *      thay đổi người dùng không nhìn thấy lúc nó xảy ra. Bảng lịch sử CỐ Ý không mang
 *      `aria-modal` nên nó không chặn gì — nó là popover, không phải modal.
 *   3. Đang GIỮA một nét cọ (`dangVeNet`) thì ⌘Z chờ — nét chưa chốt thành bước. (Trước HM-KT-15
 *      cửa này là «đang cầm cọ ⇒ nhường ⌘Z cho nhật ký nét của DesignPanel»; nhật ký ấy đã nhập vào
 *      ngăn xếp chung — một nét là một bước — nên nay chỉ còn một người nghe ⌘Z: file này.)
 */
import React from 'react';
import { isTypingTarget, ownsArrowKeys } from '../lib/typingTarget';

import { ZOOM_MIN } from '../components/ZoomControls';
import { dangVeNet } from '../components/canvas/khoaKhungXem';
import { bumpUiScale } from '../lib/uiScale';
import { docPhim, khopPhim, PHIM_TAT_CUT_DOI, PHIM_TAT_DOI } from '../lib/phimTat/dangKy';
import type { Workspace } from '../lib/types';
import { useStore } from '../store/useStore';
import { useDesignStore } from '../store/useDesignStore';
import { useVungNetStore } from '../store/useVungNetStore';
import { useToolStore } from '../store/useToolStore';
import type { Rating, SectionId } from '../lib/types';

/**
 * ĐÚNG thứ tự các ô trên Rail — phím `1`..`9` phải khớp mắt nhìn từ trên xuống.
 *
 * `ai` thêm 01/08 cùng lúc với tab AI. Bảng này và hằng `SECTIONS_WITH_DIGIT_SHORTCUT` bên
 * `Rail.tsx` phải đi CÙNG NHAU: bảng quyết định phím nào mở tab nào, hằng kia quyết định ô nào
 * được in số trong tooltip. Lệch nhau là tooltip hứa một phím không tồn tại — hoặc tệ hơn, có
 * phím chạy mà không ô nào nói ra.
 *
 * `makeup` TỤT XUỐNG VỊ TRÍ 5 (dưới `lut`) ngày 01/08 theo lệnh Đại ca. Đây là bản SAO của thứ
 * tự trong `Rail.RAIL_SECTIONS` — sửa một bên mà quên bên kia thì phím `3` mở Trang điểm trong
 * khi ô thứ ba mà mắt nhìn thấy là Bóp mặt, và không có bài kiểm nào bắt được chuyện đó.
 */
const SECTION_ORDER: readonly SectionId[] = [
  'color',
  'portrait',
  'reshape',
  'lut',
  'makeup',
  'bg',
  'crop',
  'design',
  'ai',
];

export interface ShortcutHandlers {
  onUndo?: () => void;
  onRedo?: () => void;
  onOpenPhotos?: () => void;
  onExport?: () => void;
  onOpenExportDialog?: () => void;
  onOpenControlCenter?: () => void;
  onClearAll?: () => void;
  onToggleHistory?: () => void;
  /** ĐỔI WORKSPACE bằng ⌘1…⌘4 (07/09). Header nối vào đúng `onWorkspaceChange` mà thanh chuyển
      đang dùng, nên phím tắt đi qua CÙNG cửa với cú bấm — kể cả những cửa chặn mà `App` đặt ở đó
      (đang tải dở thì không cho rời Download). Một luật chặn, một chỗ giữ. */
  onDoiWorkspace?: (w: Workspace) => void;
}


function modalOpen(): boolean {
  return document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

/**
 * Con số của phím vừa bấm, hoặc `null`.
 *
 * `event.code` là đường CHÍNH (`'Digit4'`): nó là VỊ TRÍ phím, nên `⇧4` vẫn ra 4 dù bố cục bàn
 * phím in ra `$`, `"` hay `¤`.
 *
 * Đường LÙI về `event.key` không phải để phòng xa — nó đã đo được: bộ điều khiển trình duyệt
 * dùng để kiểm bản này bắn sự kiện tổng hợp với `code: ""` (log nguyên văn:
 * `{"key":"4","code":"","target":"BODY"}`), và mọi cách gõ đi qua một tầng tổng hợp (một số IME,
 * điều khiển từ xa, kịch bản tự động) cũng vậy. Có đường lùi thì `1..9` vẫn đổi tab ở những nơi
 * đó; `⇧1..⇧5` thì KHÔNG cứu được bằng cách này vì `key` lúc ấy là `!`/`@`/… tuỳ bố cục, và đoán
 * bảng ký tự theo bố cục là đoán bừa. Bàn phím thật luôn có `code`, nên chỗ này không ai chạm tới.
 */
function digitOf(event: KeyboardEvent): number | null {
  const byCode = /^Digit([0-9])$/.exec(event.code);
  if (byCode) return Number(byCode[1]);
  if (!event.code && /^[0-9]$/.test(event.key)) return Number(event.key);
  return null;
}

export function useShortcuts(handlers: ShortcutHandlers): void {
  /* Handler đi qua REF, không qua deps của effect: `Header` dựng lại các arrow function này mỗi
     lượt render, nên để chúng trong deps là gỡ + gắn lại listener theo mỗi lượt render của app.
     Listener thì chỉ cần gắn MỘT lần cho cả phiên. */
  const ref = React.useRef(handlers);
  ref.current = handlers;

  /* BẢNG PHÍM ĐANG ÁP, giữ trong một REF vì cùng lý do với `ref` ngay trên: listener gắn MỘT lần
     cho cả phiên (deps `[]`), nên nó không được đọc một biến state — nó sẽ đọc mãi giá trị của
     lượt render đầu. Đọc lại khi một trong hai sổ đổi (sổ chung và sổ Fast Cut), không đọc
     localStorage trong từng cú gõ phím. */
  const bangRef = React.useRef(docPhim('retouch'));
  React.useEffect(() => {
    const lam = (): void => {
      bangRef.current = docPhim('retouch');
    };
    window.addEventListener(PHIM_TAT_DOI, lam);
    window.addEventListener(PHIM_TAT_CUT_DOI, lam);
    return () => {
      window.removeEventListener(PHIM_TAT_DOI, lam);
      window.removeEventListener(PHIM_TAT_CUT_DOI, lam);
    };
  }, []);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (isTypingTarget(event.target)) return;

      const mod = event.metaKey || event.ctrlKey;
      const store = useStore.getState();

      /* ── PHÓNG/THU LÀ CỦA TOÀN APP ────────────────────────────────────────────────────────
       * Header là component duy nhất có mặt ở cả Retouch, Fast Cut, Download và MiniMax, nên
       * listener này là cửa đúng để bốn workspace dùng chung Shift+Cộng / Shift+Trừ. Đặt trước
       * hàng rào Retouch dưới đây; nếu đặt sau thì Download/MiniMax lại im lặng. Không nhận thêm
       * Cmd/Ctrl: Fast Cut đời cũ dùng Cmd+Cộng và đã bỏ để tránh hai quy ước cho một việc. */
      /* TỪ 07/09 BỐN PHÍM «CHUNG» ĐI QUA SỔ `lib/phimTat` — Boss: «ngoài các chức năng có thể
         universal cho toàn app thì mỗi workspace sẽ có những phím tắt riêng». Phóng/thu, ⌘, và
         ⌘1…⌘4 là bốn thứ sống ở CẢ BỐN workspace, nên chúng phải nằm trong sổ để bảng phím của
         workspace nào cũng kê được chúng và gán lại được chúng.
         Đứng ĐÚNG CHỖ CŨ trong thứ tự: trước cửa `modalOpen()` (thu giao diện phải chạy được cả
         khi một hộp dài đang mở — lý do đầy đủ ở khối ngay dưới) và trước hàng rào workspace. */
      const idChung = khopPhim(event, 'retouch', bangRef.current);
      if (idChung === 'chung.toHon') {
        event.preventDefault();
        bumpUiScale(1);
        return;
      }
      if (idChung === 'chung.nhoHon') {
        event.preventDefault();
        bumpUiScale(-1);
        return;
      }
      if (idChung === 'chung.wsCut' || idChung === 'chung.wsRetouch'
          || idChung === 'chung.wsDownload' || idChung === 'chung.wsMiniMax') {
        event.preventDefault();
        ref.current.onDoiWorkspace?.(
          idChung === 'chung.wsCut' ? 'cut'
            : idChung === 'chung.wsRetouch' ? 'retouch'
              : idChung === 'chung.wsDownload' ? 'download'
                : 'minimax',
        );
        return;
      }

      /* Dialog chặn phím NGHIỆP VỤ (Undo, đổi ảnh, Export...) nhưng không chặn cỡ của chính
         dialog. Album và các hộp Export cũng là một phần của app; nếu đặt cửa này trước UI scale
         thì lời hứa “Shift+Cộng/Trừ cho toàn app” lại hỏng đúng khi người dùng cần thu giao diện
         để thấy trọn một hộp dài. Ô nhập vẫn được nhả ở cửa `isTypingTarget` phía trên. */
      if (modalOpen()) return;

      /* ── CỬA CHẶN THỨ TƯ: PHẦN CÒN LẠI CHỈ THUỘC WORKSPACE RETOUCH ───────────────────────
       * Fast Cut có bảng dựng riêng; Download và MiniMax không được để P/1–9/⌘E âm thầm sửa
       * phiên Retouch đang khuất. Hai lệnh toàn app được đi qua là UI scale ở trên và ⌘, mở
       * Control Center ở dưới. Đọc bằng `getState()` ngay lúc bấm, không đăng ký selector. */
      if (store.workspace !== 'retouch') {
        if (idChung === 'chung.hub') {
          event.preventDefault();
          ref.current.onOpenControlCenter?.();
        }
        return;
      }

      /* ── ESCAPE = BUÔNG CỌ (05/09, R-08) ──────────────────────────────────────────────────
         Tay quen Lightroom/Photoshop bấm Esc rồi kéo ảnh; không nhả cọ thì cú kéo ấy là một nét
         vẽ nhầm. MỘT cửa cho bốn cây cọ, mỗi cọ ở store của nó — chỉ một cọ cầm được một lúc
         (useHealStore/useToolStore đã loại trừ nhau), nên nhánh nào trúng trước là xong. Cọ VÁ
         (HealOverlay) tự lo trong overlay của nó: Esc ở đó trước hết bỏ vùng đang khoanh, không
         khoanh dở gì mới buông cọ — thứ tự Photoshop dành cho lasso, và chỉ overlay mới biết đang
         khoanh hay không. `preventDefault` để DesignPanel (nghe sau) không bỏ chọn layer trong
         CÙNG cú Esc: mỗi cú Esc lùi một nấc. Đang giữa nét thì để yên — cùng lẽ với zoom. */
      if (event.key === 'Escape' && !mod && !event.shiftKey) {
        if (dangVeNet()) return;
        const design = useDesignStore.getState();
        const tool = useToolStore.getState();
        if (design.brush.on) design.setBrush({ on: false });
        else if (tool.liquifyOn) tool.setLiquifyOn(false);
        else if (tool.maskGroup !== null) tool.setMaskGroup(null);
        else if (tool.wbPick) tool.setWbPick(false);           // ống hút WB (HM-RT-01)
        else if (tool.tat !== null) tool.setTat(null);        // kéo trên ảnh (HM-RT-09)
        else if (store.bgSpotPick) store.setBgSpotPick(false);
        else return;
        event.preventDefault();
        return;
      }

      /* ══════════════════════════════════════════════════════════════════════════════════
         ĐIỀU PHỐI THEO HÀNH ĐỘNG, KHÔNG THEO HÌNH DÁNG TỔ HỢP (sửa 08/09 — audit Astra R2-005)
         ══════════════════════════════════════════════════════════════════════════════════
         Bản 07/09 đưa Retouch qua sổ phím nhưng vẫn GIỮ hai nhánh chia theo `mod`: một switch
         trong `if (mod)`, một switch cho phím trần, cộng hai cửa `if (altKey) return` và
         `if (shiftKey) return` đứng chắn ở giữa. Hình dáng ấy đúng khi tổ hợp là HẰNG SỐ trong
         mã — và sai ngay khi người dùng gán lại được, tức đúng thứ vừa hứa với Boss:

           · gán Undo (một dòng «có ⌘») sang phím `Q` trần ⇒ rơi qua `if (mod)`, xuống switch
             phím trần, không có nhánh nào tên `retouch.undo` ⇒ **im lặng không làm gì**;
           · gán Keep (một dòng phím trần) sang `⌘K` ⇒ vào `if (mod)`, trúng `default: return`;
           · gán bất cứ dòng nào sang một tổ hợp có Shift ⇒ chết ở `if (shiftKey) return`.

         Audit đo được đúng ba ca ấy (Undo mặc định 1 lần chạy · Undo gán `Q` **0** · Keep gán
         `⌘K` **0**). Một bảng cho gán mà lệnh không chạy còn tệ hơn không có bảng: người dùng
         tin là đã đổi.

         Nay: sổ trả `idChung` xong thì đi THẲNG vào một bảng theo HÀNH ĐỘNG. Mọi cửa chặn theo
         ngữ cảnh giữ nguyên từng dòng và bám vào chính hành động của nó (cọ đang cầm ⌘Z, tab
         Thiết kế nuốt ← →, thư viện rỗng…) — chúng là luật của VIỆC, không phải luật của phím.
         Các cửa chia theo modifier chỉ còn ở DƯỚI bảng, và chỉ để không nuốt phím KHÔNG ai gán.
         ══════════════════════════════════════════════════════════════════════════════════ */
      if (idChung !== null) {
        switch (idChung) {
          case 'chung.hub':
            event.preventDefault();
            ref.current.onOpenControlCenter?.();
            return;

          case 'retouch.undo':
            // Giữa một nét cọ thì chờ — xem cửa chặn 3 ở đầu file.
            if (dangVeNet()) return;
            event.preventDefault();
            ref.current.onUndo?.();
            return;
          case 'retouch.redo':
            if (dangVeNet()) return;
            event.preventDefault();
            ref.current.onRedo?.();
            return;
          case 'retouch.xoaHet':
            event.preventDefault();
            ref.current.onClearAll?.();
            return;
          /* ⌘⇧C / ⌘⇧V (RT-09, 22/08): chép chỉnh sửa của ảnh đang mở (mở hộp chọn tab) / dán lên
             lô đã chọn. ⌘C/⌘V trần vẫn là của trình duyệt (chép chữ trong ô nhập đã bị cửa 1 nhả). */
          case 'retouch.chepChinh':
            if (!store.photoId) return;
            event.preventDefault();
            store.setCopyEditsOpen(true);
            return;
          case 'retouch.danChinh':
            event.preventDefault();
            store.pasteEdits();
            return;

          case 'retouch.moAnh':
            event.preventDefault();
            ref.current.onOpenPhotos?.();
            return;
          case 'retouch.xuatNgay':
            event.preventDefault();
            ref.current.onExport?.();
            return;
          case 'retouch.hopXuat':
            event.preventDefault();
            ref.current.onOpenExportDialog?.();
            return;
          /* ⌘A (UX-06, 22/08): chọn mọi ảnh ĐANG HIỆN trên dải phim. Cửa chặn 1 ở đầu hàm đã nhả
             phím khi tiêu điểm ở ô nhập, nên ⌘A trong ô «Khuôn tên file» vẫn là chọn-hết-chữ. */
          case 'retouch.chonHet':
            if (store.photoIds.length === 0) return;
            event.preventDefault();
            store.selectAllVisible();
            return;

          /* ĐỔI ẢNH — `,`/`.` và ← → là CÙNG một dòng sổ, nhưng MŨI TÊN phải qua thêm ba cửa mà
             `,`/`.` không cần (UX-11, 22/08): tab Thiết kế và cọ đang cầm nuốt mũi tên, và một ô
             nhập/thanh trượt đang giữ tiêu điểm cũng vậy. Cửa bám vào PHÍM VỪA BẤM, không bám
             vào hành động — vì cùng một hành động có thể được gán cả hai kiểu. */
          case 'retouch.anhTruoc':
          case 'retouch.anhSau': {
            const laMuiTen = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
            if (laMuiTen) {
              if (store.section === 'design' || useDesignStore.getState().brush.on) return;
              if (ownsArrowKeys(event.target)) return;
            }
            if (!store.photoId) return;
            event.preventDefault();
            store.selectPhotoBy(idChung === 'retouch.anhTruoc' ? -1 : 1);
            return;
          }

          /* ── CULL KIỂU LIGHTROOM: P giữ · X loại · U gỡ cờ (UX-11, 22/08) ────────────────────
             Ba phím, MỘT lô: `cullTargetIds()` — đang chọn thì cả lô chọn, không thì tấm đang mở
             (§5.1, cùng luật với preset lô và nút Xuất). Mỗi cú bấm là MỘT bước undo dù lô 300 ảnh
             (`setCull` → `pushCullHistory`, khuôn RT-06).

             BA PHÍM NÀY NHẢ Ở TAB THIẾT KẾ VÀ KHI ĐANG CẦM CỌ — cùng hàng rào với ← →, và ở đây
             nó KHÔNG phải phòng xa: `panels/DesignPanel.tsx` đã nghe phím `U` trần để thêm một
             layer hình chữ nhật (và `V`/`T` cho hai layer khác). Hook này gắn listener sớm hơn
             (Header mount trước panel), nên `event.defaultPrevented` của DesignPanel chưa kịp bật
             khi tới đây — không tự chặn thì một cú U ở tab Thiết kế vừa gỡ cờ vừa đẻ ra một hình
             chữ nhật giữa trang. */
          case 'retouch.giu':
          case 'retouch.loai':
          case 'retouch.boCo': {
            if (store.section === 'design' || useDesignStore.getState().brush.on) return;
            const targets = store.cullTargetIds();
            if (targets.length === 0) return;
            event.preventDefault();
            if (idChung === 'retouch.giu') store.togglePick(targets);
            else if (idChung === 'retouch.loai') store.toggleReject(targets);
            else store.setCull(targets, 'none');
            return;
          }

          /* ── LƯỚI ↔ MỘT ẢNH (UX-11) ─────────────────────────────────────────────────────────
             Cùng hàng rào Thiết kế/cọ với ba phím trên — không vì tranh phím (⌘G mới là của
             Design, `g` trần chưa ai nghe) mà vì lưới THAY chỗ khung xem: bật nó giữa lúc đang
             kéo một layer là mất luôn cái đang kéo khỏi tầm mắt.
             Không cần ảnh nào đang MỞ, chỉ cần thư viện có ảnh: lưới chính là chỗ để mở tấm đầu. */
          case 'retouch.luoi':
            if (store.section === 'design' || useDesignStore.getState().brush.on) return;
            if (store.photoIds.length === 0) return;
            event.preventDefault();
            store.setGridMode(!store.gridMode);
            return;
          case 'retouch.lichSu':
            event.preventDefault();
            ref.current.onToggleHistory?.();
            return;
          case 'retouch.soiNet': {
            // Lớp phủ vùng nét (HM-AI-28/RT-17) — cờ XEM, cùng cờ với nút trên ô histogram.
            if (!store.photoId) return;
            event.preventDefault();
            const vn = useVungNetStore.getState();
            vn.datBat(!vn.bat);
            return;
          }
          case 'retouch.vuaKhung':
            // Cùng một việc với nút «Vừa khung» ở cụm zoom (`Viewer.applyZoom(ZOOM_MIN)`), nhưng
            // đi thẳng qua store nên phải tự trả pan về tâm: `applyZoom` reset pan khi zoom chạm
            // đáy, bỏ vế đó là ảnh co về fit mà vẫn nằm lệch góc theo cú kéo trước.
            if (!store.photoId) return;
            /* ĐANG CÓ NÉT VẼ ⇒ KHUNG XEM ĐỨNG YÊN. `Viewer.applyZoom` đã có cửa này, nhưng phím
               `F` đi THẲNG qua store nên nó vòng qua cửa ấy — và co ảnh về fit giữa một nét thì
               tấm ảnh nhảy một quãng dưới tay đang vẽ. Xem `components/canvas/khoaKhungXem.ts`. */
            if (dangVeNet()) return;
            event.preventDefault();
            store.setZoom(ZOOM_MIN);
            store.setPan({ x: 0, y: 0 });
            return;
          case 'retouch.soSanh':
            // Từ 03/08 phím này XOAY VÒNG ba chế độ so sánh: after → split → ab → after (A/B là
            // hai khung cạnh nhau, thêm cùng đợt). Vẫn NÉ 'orig' như bản đảo đôi cũ — xem ảnh gốc
            // đã có GIỮ `\` bên Viewer lo, nhét 'orig' vào vòng chỉ bắt người dùng bấm thêm một
            // nhịp mù để quay lại chỗ đang so. Đang đứng ở 'orig' thì `b` nhảy vào 'after' — đầu vòng.
            if (!store.photoId) return;
            event.preventDefault();
            store.setViewMode(
              store.viewMode === 'after' ? 'split' : store.viewMode === 'split' ? 'ab' : 'after',
            );
            return;

          default:
            break; // dòng của workspace khác — rơi xuống các cửa dưới
        }
      }

      /* ── PHÍM KHÔNG NẰM TRONG SỔ ────────────────────────────────────────────────────────────
         Tới đây là những cú bấm KHÔNG ai gán. Ba cửa dưới chỉ để KHÔNG NUỐT chúng, và một nhánh
         cho hai dòng `coDinh` (đổi tab · chấm sao) — `khopPhim` cố ý bỏ qua dòng cố định, nên
         chúng không bao giờ đi qua bảng trên. */

      // Mọi tổ hợp ⌘ còn lại là của trình duyệt / hệ điều hành. Không đụng.
      if (mod) return;
      if (event.altKey) return; // Alt+phím là ký tự đặc biệt ở nhiều bố cục — để yên

      /* ── Số: đổi tab (trần) hoặc gắn sao (⇧) ───────────────────────────────────────────── */
      const digit = digitOf(event);
      if (digit !== null) {
        const n = digit;
        if (event.shiftKey) {
          if (n > 5) return; // chỉ có 0..5 sao
          if (!store.photoId) return;
          event.preventDefault();
          store.setRating(store.photoId, n as Rating);
          return;
        }
        const section = SECTION_ORDER[n - 1];
        if (!section) return; // `0` không ứng với ô nào — để yên còn hơn nhảy bừa
        event.preventDefault();
        store.setSection(section);
        return;
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
