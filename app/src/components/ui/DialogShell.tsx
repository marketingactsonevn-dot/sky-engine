/**
 * THE SHELL OF EVERY DIALOG — a light dark scrim (NO blur), a raised rounded panel, pinned header,
 * scrolling body, pinned footer.
 *
 *   <DialogShell title={t('Export video')} subtitle={`${n} ${t('clips')}`}
 *                onClose={dong} closeLabel={t('Close')} width="lg"
 *                footer={<Toolbar grow>…</Toolbar>}>
 *     …body, scrolls by itself when taller than the window…
 *   </DialogShell>
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ONE PATTERN FOR EVERY POP-UP
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Dialogs that each built their own `fixed inset-0` + `<Card>` drifted apart: different scrims,
 * paddings, footers, hard-coded widths, title casing and optional round icons. Every dialog now
 * goes through this shell and follows ALL FIVE numbers:
 *
 *   HEAD    `px-4 py-3` · 52px tall (58 at `xl`/`tao`/`wide`) · [lead] · sentence-case title + a
 *           one-line `text-caption` subtitle · [aside] · close `IconButton size="sm"`.
 *           TITLE SIZE FOLLOWS THE WIDTH (`TIEU_DE` table below): `md`/`lg` = `text-title` (15) ·
 *           `xl`/`tao`/`wide` = `text-heading` (18).
 *           NO ROUND ICON. The `icon` prop is removed from the shell: a 32px tile + 8px gap costs
 *           40px of width for a glyph that says nothing the title does not, and a dead prop would
 *           invite dialogs to turn it back on one by one.
 *   BODY    `p-4` (ONE padding, 16px) on `bg-canvas`, `gap-4`, scrolls INSIDE the body
 *           (`min-h-0 flex-1 overflow-y-auto`), capped at `max-h-dialog` = 92vh/zoom.
 *   FOOT    `px-4 py-3` on `bg-surface`. NO divider: the canvas→surface tone step already separates
 *           (`LUAT-GIAO-DIEN.md` §4 — cards lift by tone step, not a border); a `border-t` says it
 *           twice. Callers pass one `<Toolbar grow>`: secondary buttons left, Cancel + primary right.
 *   WIDTH   five steps: `md` 512 · `lg` 672 · `xl` 896 · `tao` min(1080, 92vw) ·
 *           `wide` min(1280, 92vw). A dialog picks one; no `max-w-[820px]`.
 *   SCRIM   `bg-ink/30`, NO `backdrop-blur` (rule T11 of `check:tokens` guards this).
 *
 * WHY PADDING 16, NOT 20: dialogs must fit the 1024×700 screen of an 11-inch laptop. 4px saved on
 * each side is 8px across + 16px down per dialog, and `py-3` in head and foot gives another 16px
 * down — enough for one row of content that used to need a scroll.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * IT IS A REAL DIALOG
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `role="dialog" aria-modal`, title linked through `aria-labelledby`, Escape closes, a scrim press
 * closes (on mousedown, as in PopoverAnchor: `click` arrives AFTER the inner button has handled it),
 * focus moves into the panel on open, is KEPT IN THE PANEL while open (Tab trap, ASTRA-AUD-007 — see
 * its own block below) and RETURNS to where it was on close. Portalled to `body` so no parent panel's
 * `overflow: hidden` can clip it.
 *
 * `aria-modal="true"` is also the SIGNAL the app's shortcut tables read to RELEASE keys while a dialog
 * is open (`useShortcuts`, `DesignPanel`, `Viewer`, Cut's `useKeyboardShortcuts`) — do not remove it.
 *
 * Every other prop and the ref go to the PANEL (not the scrim). Strings arrive through props;
 * `closeLabel` is required because × is icon-only and a nameless button is anonymous to a screen
 * reader.
 *
 * A POP-UP DOES NOT BLUR THE APP: the scrim is `bg-ink/30` — dark enough to separate the dialog and
 * catch the outside press, NO `backdrop-blur-*`. The panel's `shadow-raised` lifts it, not a smeared
 * background; the user still needs to SEE what is behind the dialog while deciding.
 *
 * THE BODY IS `flex flex-col`: a child that should SCROLL WITHIN ITS COLUMN (Export video: two
 * columns, each scrolling) only needs `min-h-0` to chain the flex sizing up to `max-h-dialog`; a
 * child without it is as tall as its content and the body scrolls as before.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import { Toolbar } from './Toolbar';
import { cn } from './cn';

export type DialogWidth = 'md' | 'lg' | 'xl' | 'tao' | 'wide';

export interface DialogShellProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /**
   * Nút ĐỨNG TRƯỚC icon/tiêu đề — chỗ của một mũi tên «quay lại» khi hộp có hai mặt
   * (`BuoiChupDialog`: danh sách ⇄ phiếu). Vào đây chứ không lẫn vào `children` để mọi hộp có
   * cùng một chỗ cho cùng một vai.
   */
  lead?: React.ReactNode;
  /**
   * Chen giữa tiêu đề và nút × — một `Chip` trạng thái («POLLING» của hộp Xuất). Không phải chỗ
   * của nút hành động: nút ở CHÂN hộp.
   */
  aside?: React.ReactNode;
  onClose: () => void;
  /**
   * Hàng nút ghim ở đáy, TỰ DỰNG — cho hộp có chân đổi theo trạng thái (hộp Xuất khi đang chạy
   * lô: «Mở thư mục · Thử lại · Huỷ / Ẩn»). Hộp thường dùng cặp `summary` + `actions` bên dưới
   * để chân của mọi hộp cùng một hình.
   */
  footer?: React.ReactNode;
  /**
   * CHÂN CHUẨN (05/09, FEEDBACK vòng 2 §2 — «tiêu đề & mục đích → lựa chọn chính → setting chi
   * tiết → TÓM TẮT → hành động»): `summary` là MỘT dòng `text-caption` mờ ở ổ trái («3 ảnh · JPG
   * 74 · ~20 s», «1080×1350 px · nền trắng», «Hai ô ngang · 2 ô»), `actions` là cụm nút ở ổ phải
   * (Huỷ + nút chính). Chuỗi thì tự cắt ba chấm kèm `title`; node (chuỗi + `InfoDot`) thì người
   * gọi tự lo. Bỏ qua khi có `footer`.
   */
  summary?: React.ReactNode;
  actions?: React.ReactNode;
  /** `md` 512 · `lg` 672 · `xl` 896 · `tao` min(1080px, 92vw) · `wide` min(1280px, 92vw) for TWO-COLUMN dialogs. */
  width?: DialogWidth;
  /**
   * `md` = lề 16px chuẩn (mặc định). `none` = thân KHÔNG lề, dành cho hộp mà nội dung tự lo lề
   * của nó (lưới ảnh tràn viền, bảng dài nhiều cột). Đây là van thay cho việc một hộp bỏ vỏ
   * chung đi tự vẽ lại — vẫn một khuôn, chỉ khác một tham số.
   */
  bodyPadding?: 'md' | 'none';
  /**
   * `top` đẩy hộp lên z-60: dành cho hộp mở TRÊN một hộp khác (`KhuonXuatDialog` trên hộp Xuất).
   * Mặc định `base` = z-50 như mọi hộp.
   */
  layer?: 'base' | 'top';
  /**
   * Khoá mọi đường đóng (scrim · Escape · nút ×) trong lúc hộp đang chạy một việc không bỏ dở
   * được. KHÔNG giấu nút × — một nút biến mất là một cửa người dùng tưởng mình bấm hụt; nó chỉ
   * `disabled`, còn nguyên chỗ và nói ra bằng con trỏ.
   */
  closeDisabled?: boolean;
  /** Tên a11y của nút X. */
  closeLabel: string;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   NGĂN XẾP HỘP — CHỈ HỘP TRÊN CÙNG NGHE ESCAPE
   ══════════════════════════════════════════════════════════════════════════════════════════════
   Hai hộp chồng nhau là chuyện có thật của app: `KhuonXuatDialog` mount TRONG cây hộp Xuất. Cả
   hai đăng ký `keydown` trên CÙNG `document`, và `stopPropagation` KHÔNG cứu được — nó chặn việc
   sự kiện đi tiếp sang NODE khác, chứ hai listener trên cùng một node vẫn chạy cả hai. Nên một cú
   Escape trong hộp sửa khuôn từng kéo sập luôn hộp Xuất bên dưới (đỏ 24/08), và bản vá cũ là một
   guard `!moKhoDialog` chép tay trong ExportDialog — tức mỗi cặp hộp lồng nhau phải nhớ tự guard.

   Nay vỏ tự giữ sổ: mở thì đẩy một token vào `NGAN_XEP`, đóng thì rút ra, và handler Escape chỉ
   làm việc khi token của CHÍNH nó đang đứng cuối sổ. Hộp mở SAU luôn đứng cuối, nên «hộp trên
   cùng» đúng bằng «hộp mở sau cùng» — không hộp nào phải biết tên hộp nào nữa.

   ══════════════════════════════════════════════════════════════════════════════════════════════
   MỘT SỔ, HAI QUYỀN — vá ASTRA-AUD-007 mục C, 06/09 vòng 6
   ══════════════════════════════════════════════════════════════════════════════════════════════
   BỆNH ĐO ĐƯỢC (Chrome thật, phím Tab thật qua CDP `Input.dispatchKeyEvent`, hộp Xuất ảnh ở
   1024×700): ghim chấm «?» ở CHÂN hộp rồi Tab — nhịp 1 «Huỷ», nhịp 2 «Xuất 2 ảnh», NHỊP 3 RA
   NỀN («Kiểm lại»), rồi đi tiếp qua 27 control của app sau lưng scrim. Không ghim thì 30 nhịp
   Tab vẫn quay vòng trong 22 control của hộp.

   VÌ SAO: bản cũ để MỘT phép thử («thẻ của tôi có đứng cuối sổ không») gác CẢ HAI phím. Nhưng
   Escape và Tab hỏi hai câu khác nhau:
     · Escape hỏi «AI ĐANG ĐỨNG TRƯỚC MẶT» — tooltip ghim đứng trên hộp thì nó phải đóng trước.
     · Tab  hỏi «AI ĐANG GIỮ VÒNG TIÊU ĐIỂM» — mà một tooltip `pointer-events-none`, không một
       phần tử nào Tab dừng lại được, KHÔNG giữ gì cả. Nhường Tab cho nó là nhường vào hư không,
       và ranh giới modal biến mất đúng lúc `aria-modal="true"` vẫn đang khai là có.

   Nên thẻ mang thêm MỘT cờ: `giuTieuDiem`. Chỉ lớp TỰ quản vòng tiêu điểm mới bật cờ ấy — hiện
   đúng một loại: chính `DialogShell` (hộp lồng hộp: `KhuonXuatDialog` trên hộp Xuất). Ba lớp còn
   lại vào sổ với cờ TẮT vì chúng không quản tiêu điểm: tooltip của `InfoDot` (portal, không
   focus được), `PopoverAnchor` và `ColorPickerPopover` (nằm NGAY TRONG cây DOM của tấm hộp, nên
   bẫy của hộp đã bọc chúng — nhường Tab cho chúng chỉ mở thêm một cửa ra nền, không thêm một
   phím nào dùng được).

   Escape keeps its rule (top of the stack, whatever the flag) — two-stage behaviour: the first
   Escape closes the popover/tooltip, the second closes the dialog. Tab asks `dinhGiuTieuDiem()`.
   NO `inert` on child portals — see the «GIỮ TIÊU ĐIỂM TRONG HỘP» block below. */
interface TheNgan {
  /** `useId()` của lớp — React bảo đảm duy nhất và bền qua mọi lượt vẽ. */
  the: string;
  /** Lớp này TỰ quản vòng tiêu điểm của nó (hộp thoại). Tooltip/popover không quản: `false`. */
  giuTieuDiem: boolean;
}
const NGAN_XEP: TheNgan[] = [];

/** Thẻ trên cùng sổ, bất kể loại — chủ của phím Escape. */
const dinhSo = (): TheNgan | undefined => NGAN_XEP[NGAN_XEP.length - 1];

/**
 * Thẻ GIỮ TIÊU ĐIỂM trên cùng — chủ của phím Tab. Bỏ qua mọi lớp chỉ-nhận-Escape nằm đè lên nó,
 * nên một tooltip ghim (hay ba cái chồng nhau) không lấy được ranh giới modal đi đâu cả.
 */
function dinhGiuTieuDiem(): TheNgan | undefined {
  for (let i = NGAN_XEP.length - 1; i >= 0; i -= 1) {
    if (NGAN_XEP[i].giuTieuDiem) return NGAN_XEP[i];
  }
  return undefined;
}

/**
 * POPOVER MỞ TRÊN HỘP CŨNG VÀO SỔ (05/09, R-01).
 *
 * Bệnh: bảng chọn màu trong «Tài liệu mới» mở, gõ Escape ⇒ cả hộp biến mất, mất luôn khổ/nền vừa
 * chọn. Vì sao: handler Escape của vỏ nghe ở `document` pha CAPTURE (để thắng mọi listener của app
 * phía sau), còn popover chặn bằng React `onKeyDown` + `stopPropagation` — chạy SAU capture, nên
 * «chặn nổi bọt» không chặn được gì kể từ khi vỏ có sổ. Vá từng popover là vá ba lần cho một bệnh.
 *
 * Luật: thứ gì MỞ TRÊN hộp (bảng màu, hộp xác nhận, chấm «?» đã ghim) thì đẩy một thẻ vào CÙNG sổ
 * này khi mở, rút ra khi đóng — và Escape đi tới thẻ ĐỨNG CUỐI, đúng như hai hộp chồng nhau. Hook
 * nhận luôn việc nghe Escape (capture trên `document`, cùng pha với vỏ) để popover không phải tự
 * mở một listener thứ hai và không phải đợi tiêu điểm nằm trong nó: gõ Escape khi tiêu điểm đang ở
 * `body` vẫn đóng đúng cái popover.
 *
 * `onEscape` qua ref, KHÔNG vào deps: người gọi truyền closure mới mỗi lượt vẽ, mà rút-rồi-đẩy-lại
 * thẻ ở mỗi lượt vẽ là nhảy xuống cuối sổ — một popover đang mở phía sau sẽ cướp phím của hộp vừa
 * mở đè lên nó.
 *
 * `giuTieuDiem` (06/09 vòng 6, ASTRA-AUD-007 mục C): CHỈ bật khi lớp gọi TỰ quản vòng tiêu điểm
 * của nó. Mặc định `false` là mặc định ĐÚNG cho một popover — và mặc định AN TOÀN, vì đoán sai
 * theo hướng này chỉ làm hộp giữ bẫy chặt hơn, còn đoán sai theo hướng kia mở một cửa ra nền.
 * Xem khối «MỘT SỔ, HAI QUYỀN» trên `NGAN_XEP`.
 */
export function useNganXep(open: boolean, onEscape?: () => void, giuTieuDiem = false): void {
  const the = React.useId();
  const escRef = React.useRef(onEscape);
  escRef.current = onEscape;
  React.useEffect(() => {
    if (!open) return undefined;
    NGAN_XEP.push({ the, giuTieuDiem });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (dinhSo()?.the !== the) return;
      e.stopPropagation();
      escRef.current?.();
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      const at = NGAN_XEP.map((x) => x.the).lastIndexOf(the);
      if (at >= 0) NGAN_XEP.splice(at, 1);
    };
  }, [open, the, giuTieuDiem]);
}

/* Bề ngang là `max-w-*` chứ không `w-[Npx]`: UX-05 cấm bề ngang cứng > 640, và một hộp cứng là thứ
   bẻ gãy cửa sổ 11 inch sau khi trừ lề. */
const RONG: Record<DialogWidth, string> = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  /* Hai utility dưới đây là của riêng `index.css`: có vế vw nên phải chia `--ui-zoom` như
     `max-h-dialog`. `tao` = hai hộp Tạo mới (1080 — lý do đo được ghi ở chính utility ấy). */
  tao: 'max-w-dialog-tao',
  wide: 'max-w-dialog-wide',
};

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   THE TOP STEP OF THE TYPE SCALE FOLLOWS THE DIALOG WIDTH
   ══════════════════════════════════════════════════════════════════════════════════════════════
   `md`/`lg` keep `text-title` (15). `xl`/`tao`/`wide` use `text-heading` (18; the number lives in
   `--text-heading` in `index.css`, so resizing it never touches this table). This is a RULE, not a
   per-dialog choice: a wide dialog holds several content groups, and a 15px title over an 896px
   panel is smaller than the group headings below it. A 512px confirm with a large title shouts.

   Because the rule is tied to the width and not to a dialog's name, every dialog at a wide step
   gets the larger title with no edit, and no `md` dialog is dragged along. */
const TIEU_DE: Record<DialogWidth, string> = {
  md: 'text-title',
  lg: 'text-title',
  xl: 'text-heading',
  /* `tao` (1080) ở cùng hạng nội dung với `xl`/`wide` — nhiều nhóm, nhiều cột — nên cùng bậc chữ. */
  tao: 'text-heading',
  wide: 'text-heading',
};

/** Thứ Tab dừng lại được — dùng cho bẫy tiêu điểm (ASTRA-AUD-007). */
const DUNG_DUOC =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
  'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export const DialogShell = React.forwardRef<HTMLDivElement, DialogShellProps>(function DialogShell(
  {
    title,
    subtitle,
    lead,
    aside,
    onClose,
    footer,
    summary,
    actions,
    width = 'md',
    bodyPadding = 'md',
    layer = 'base',
    closeDisabled = false,
    closeLabel,
    initialFocusRef,
    className,
    children,
    ...rest
  },
  ref,
) {
  const tieuDeId = React.useId();
  const tam = React.useRef<HTMLDivElement | null>(null);

  /* Vào/ra sổ ngăn xếp — xem khối «NGĂN XẾP HỘP» ở trên. Thẻ là chính `useId()` của tiêu đề:
     React đã bảo đảm nó duy nhất cho mỗi instance và bền qua mọi lượt vẽ. */
  React.useEffect(() => {
    /* `giuTieuDiem: true` — ĐÂY là lớp duy nhất trong app tự quản một vòng Tab (khối «GIỮ TIÊU
       ĐIỂM TRONG HỘP» dưới), nên chỉ nó được quyền lấy phím Tab của một hộp bên dưới. */
    NGAN_XEP.push({ the: tieuDeId, giuTieuDiem: true });
    return () => {
      const at = NGAN_XEP.map((x) => x.the).lastIndexOf(tieuDeId);
      if (at >= 0) NGAN_XEP.splice(at, 1);
    };
  }, [tieuDeId]);

  /* Escape đóng — nghe ở `capture` để thắng mọi listener khác của app đang mở phía sau. Chỉ hộp
     TRÊN CÙNG trả lời — và một popover đang mở trên hộp (đã vào sổ qua `useNganXep`) đứng cuối sổ
     nên nó trả lời trước, hộp im; hộp đang khoá thì NUỐT luôn phím (nếu để nổi bọt tiếp, một cú
     Escape trong hộp đang chạy sẽ rơi xuống bảng phím của app phía sau). */
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (dinhSo()?.the !== tieuDeId) return;
      e.stopPropagation();
      if (!closeDisabled) onClose();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose, closeDisabled, tieuDeId]);

  /* Tiêu điểm vào tấm khi mở, trả về phần tử trước đó khi đóng. */
  React.useEffect(() => {
    const truoc = document.activeElement as HTMLElement | null;
    (initialFocusRef?.current ?? tam.current)?.focus({ preventScroll: true });
    return () => {
      /* TRẢ VỀ ĐÚNG CHỖ, và có đường lui: phần tử mở hộp có thể đã bị gỡ khỏi cây trong lúc hộp
         mở (bấm «Xoá quyển» trên chính hàng vừa bị xoá). `focus()` trên một node rời cây là một
         lệnh IM LẶNG không làm gì, và tiêu điểm rơi về `body` — đúng cái bệnh khối này sinh ra để
         chữa. `isConnected` là phép thử rẻ nhất cho việc đó. */
      if (truoc?.isConnected) truoc.focus?.({ preventScroll: true });
    };
  }, [initialFocusRef]);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     GIỮ TIÊU ĐIỂM TRONG HỘP — ASTRA-AUD-007, vá 06/09 vòng 5
     ══════════════════════════════════════════════════════════════════════════════════════════
     BỆNH: vỏ khai `role="dialog" aria-modal="true"` nhưng chỉ quản tiêu điểm ở hai đầu (vào lúc
     mở, ra lúc đóng). Giữa hai đầu ấy, Tab đi thẳng ra sau lưng hộp — người dùng bàn phím lạc
     vào thanh công cụ đang bị scrim che, bấm Enter và kích một lệnh họ không nhìn thấy. `aria-modal`
     nói với trình đọc màn hình rằng nền đã bị cô lập; ở đây đó là một lời khai SAI.

     VÌ SAO KHÔNG `inert` TRÊN NỀN: hộp portal lên `body`, nên «nền» là mọi anh em của tấm —
     trong đó có CHÍNH các portal khác (popover màu, `ConfirmPopover`, tooltip của `InfoDot`).
     Đặt `inert` lên chúng là giết đúng thứ phải sống. Nên vỏ bắt phím Tab thay vì đóng băng cây.

     HỘP NHẢ TAB CHO AI (sửa 06/09 vòng 6 — ASTRA-AUD-007 mục C): chỉ cho lớp THẬT SỰ giữ một
     vòng tiêu điểm, tức thẻ `giuTieuDiem` trên cùng sổ (`dinhGiuTieuDiem()`), hiện đúng là một
     hộp thoại khác mở đè lên (`KhuonXuatDialog`). Bản cũ hỏi «thẻ CUỐI sổ có phải tôi không» —
     cùng phép thử với Escape — nên một tooltip ghim (`InfoDot`, `pointer-events-none`, không một
     phần tử nào Tab dừng lại được) cũng đủ khiến hộp buông Tab, và tiêu điểm đi thẳng ra nền
     sau ba nhịp. Escape VẪN dùng luật cũ: nó hỏi «ai đứng trước mặt», và tooltip ghim thì đứng
     trước mặt thật. Một sổ, hai quyền — xem khối «MỘT SỔ, HAI QUYỀN» trên `NGAN_XEP`.

     `PopoverAnchor`/`ColorPickerPopover` KHÔNG mất gì vì đổi này: cả hai vẽ NGAY TRONG cây DOM
     của tấm hộp, nên chúng vốn đã nằm trong danh sách dừng-được dưới đây; Tab đi vào chúng và
     ra khỏi chúng như mọi control khác của hộp.

     BẮT Ở PHA CAPTURE trên `document`: cùng pha với Escape, nên nó thắng mọi handler Tab của app
     phía sau (bảng phím tắt của Cut/Retouch) mà không phải đợi tiêu điểm nằm trong tấm. Và chính
     vì thế nó xử được ca xấu nhất: tiêu điểm đang ở `body` (người dùng vừa bấm vào scrim) thì
     Tab kéo nó VÀO hộp thay vì rơi ra sau lưng.

     `:not([hidden])` + `offsetParent` lọc phần tử đang ẩn: một `<Disclosure>` đang gập vẫn còn
     nút trong DOM, và một vòng Tab dừng lại ở một nút vô hình là một vòng Tab bị treo. Nút
     `disabled` đã bị chính selector loại (`:not([disabled])`).
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  React.useEffect(() => {
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      if (dinhGiuTieuDiem()?.the !== tieuDeId) return;
      const el = tam.current;
      if (!el) return;
      /* `getClientRects().length` chứ không `offsetParent`: cái sau trả `null` cho MỌI phần tử
         `position: fixed` và cho con của một cây `display:none`, tức nó trộn hai câu hỏi khác
         nhau — và tấm hộp nằm trong một scrim `fixed`. Số hình chữ nhật = 0 đúng nghĩa «không
         chiếm chỗ nào trên màn», đó là điều kiện Tab dừng lại được. */
      const nut = Array.from(el.querySelectorAll<HTMLElement>(DUNG_DUOC)).filter(
        (n) => n.getClientRects().length > 0,
      );
      if (nut.length === 0) return;
      const dau = nut[0];
      const cuoi = nut[nut.length - 1];
      const dang = document.activeElement as HTMLElement | null;
      const trongHop = dang !== null && el.contains(dang);
      if (!trongHop) {
        e.preventDefault();
        (e.shiftKey ? cuoi : dau).focus({ preventScroll: true });
        return;
      }
      if (!e.shiftKey && dang === cuoi) {
        e.preventDefault();
        dau.focus({ preventScroll: true });
      } else if (e.shiftKey && (dang === dau || dang === el)) {
        e.preventDefault();
        cuoi.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onTab, true);
    return () => document.removeEventListener('keydown', onTab, true);
  }, [tieuDeId]);

  const ganRef = (el: HTMLDivElement | null) => {
    tam.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  };

  return createPortal(
    <div
      /* Scrim tối 30%, KHÔNG blur — xem «POP-UP KHÔNG LÀM MỜ APP» đầu file. */
      className={cn(
        'fixed inset-0 flex items-center justify-center bg-scrim/50 p-4',
        layer === 'top' ? 'z-60' : 'z-50',
      )}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !closeDisabled) onClose();
      }}
    >
      <div
        ref={ganRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tieuDeId}
        tabIndex={-1}
        {...rest}
        className={cn(
          'flex max-h-dialog w-full flex-col overflow-hidden rounded-card bg-surface shadow-raised outline-none',
          RONG[width],
          className,
        )}
      >
        <div className="studio-dialog-heading flex shrink-0 items-center gap-2 px-4 py-3">
          {lead}
          <div className="min-w-0 flex-1">
            <h2 id={tieuDeId} className={cn('truncate text-ink', TIEU_DE[width])}>
              {title}
            </h2>
            {subtitle !== undefined ? (
              <div className="truncate text-caption text-ink-soft">{subtitle}</div>
            ) : null}
          </div>
          {aside}
          <IconButton size="sm" aria-label={closeLabel} disabled={closeDisabled} onClick={onClose}>
            <X />
          </IconButton>
        </div>
        {/* `flex flex-col` để con `min-h-0` cuộn trong cột — xem «THÂN LÀ flex flex-col» đầu file. */}
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-canvas',
            bodyPadding === 'none' ? undefined : 'p-4',
          )}
        >
          {children}
        </div>
        {/* CHÂN: `footer` tự dựng thắng; không có thì dựng chân chuẩn từ `summary` + `actions`
            (tóm tắt trái · nút phải) — một hình cho mọi hộp, xem chú thích prop. */}
        {footer !== undefined ? (
          <div className="studio-dialog-foot shrink-0 px-4 py-3">{footer}</div>
        ) : summary !== undefined || actions !== undefined ? (
          <div className="studio-dialog-foot shrink-0 px-4 py-3">
            <Toolbar grow>
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-caption text-ink-soft">
                {typeof summary === 'string' ? (
                  <span className="truncate" title={summary}>
                    {summary}
                  </span>
                ) : (
                  summary
                )}
              </span>
              {actions !== undefined ? <Toolbar>{actions}</Toolbar> : null}
            </Toolbar>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
});
