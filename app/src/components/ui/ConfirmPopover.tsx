/**
 * HAI CÁI HỘP NHỎ BẬT RA TỪ MỘT CÁI NÚT — «đặt tên rồi lưu» và «hỏi lại trước khi phá».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KHÔNG PHẢI `window.confirm()` VÀ KHÔNG PHẢI MỘT DIALOG GIỮA MÀN HÌNH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `window.confirm` không nhận theme của app, không dịch được sang tiếng Việt, và trên macOS nó
 * kéo tiêu điểm ra khỏi cửa sổ. Một dialog phủ toàn màn hình thì che mất chính tấm ảnh mà câu
 * hỏi đang nói về. Hộp nhỏ neo ngay dưới cái nút vừa bấm giữ được cả hai: ảnh vẫn nhìn thấy, và
 * câu hỏi nằm đúng chỗ mắt đang nhìn.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * TIÊU ĐIỂM MẶC ĐỊNH LUÔN VÀO NÚT AN TOÀN. ĐÂY LÀ ĐIỀU QUAN TRỌNG NHẤT TRONG FILE NÀY.
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đêm 01/08 một hộp thoại xoá ảnh đặt `autoFocus` lên nút PHÁ. Người soát bấm nút xoá rồi gõ
 * Enter theo phản xạ — sáu tấm ảnh biến mất trong một nhịp, không có đường lui. Lỗi đó không
 * được phép lặp lại ở đây, nên nó bị chặn bằng KIỂU chứ không bằng lời dặn:
 *
 *   · `<ConfirmPopover>` KHÔNG có prop nào để chọn nút nhận tiêu điểm. Nút Huỷ luôn nhận, hết.
 *   · Escape đóng hộp mà không làm gì. Bấm ra ngoài cũng vậy.
 *   · Enter ở trạng thái mặc định = bấm Huỷ, vì tiêu điểm đang ở Huỷ.
 *
 * Muốn phá thì phải TAB một nhịp rồi mới Enter, hoặc phải trỏ chuột vào nút đỏ. Một nhịp bàn
 * phím thêm vào là cái giá đúng cho một việc không lùi lại được.
 *
 * `<NamePopover>` thì ngược lại — ô nhập nhận tiêu điểm ngay, và Enter là Lưu. Lưu một preset
 * không phá gì cả; bắt người dùng Tab tới nút Lưu chỉ làm chậm việc mà không bảo vệ ai.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NEO BẰNG `absolute`, KHÔNG ĐO TOẠ ĐỘ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cả hai hộp đều sống trong panel phải rộng 360px và mở XUỐNG, canh phải. Ở bề rộng đó không có
 * chỗ nào để hộp tràn ra ngoài màn hình, nên một `absolute right-0 top-full` là đủ — không cần
 * đo `getBoundingClientRect` mỗi khung hình như `floating-ui`. Người gọi chỉ phải cho thẻ bọc
 * một class `relative`; `<PopoverAnchor>` dưới đây làm sẵn việc đó.
 *
 * NGOẠI LỆ DUY NHẤT LÀ HƯỚNG (thêm 28/08): `placement="up"` cho một nút nằm trong thanh SÁT ĐÁY
 * cửa sổ — ở đó `top-full` mở thẳng ra ngoài màn hình. Vẫn là hai class tĩnh, vẫn không đo toạ
 * độ; xem prop `placement` ngay dưới.
 *
 * NGOẠI LỆ THỨ HAI LÀ CANH TRÁI/PHẢI (05/09, R-02): từ khi `<PopoverAnchor>` ra khỏi panel phải
 * mà lên header (Buổi chụp, «…» tràn) và vào hộp thoại, «không có chỗ nào để tràn» không còn đúng.
 * Vẫn KHÔNG đo mỗi khung hình: đo ĐÚNG MỘT LẦN lúc mở, bằng `khungCat` (cùng phép đo với
 * ColorPickerPopover), rồi chọn `left-0` hay `right-0` — vẫn hai class tĩnh.
 */
import React from 'react';
import { Button } from './Button';
import { cn } from './cn';
import { khungCat } from './khungCat';
import { useNganXep } from './DialogShell';

/** Bề ngang của hộp = `w-64`. Một con số, đọc ở một chỗ, dùng cho cả class lẫn phép đo. */
/**
 * HAI BỀ NGANG, và bảng này là chỗ DUY NHẤT biết cả lớp CSS lẫn con số px của chúng.
 *
 * Vì sao phải đi đôi (bài học 08/09): phép lật trái/phải ở dưới đo bằng con số px, còn hộp vẽ
 * bằng lớp Tailwind. Một chỗ gọi tự nhét `w-[560px]` vào NỘI DUNG thì hộp rộng ra mà phép lật
 * vẫn tính theo 256 — nó tưởng bên phải còn đủ chỗ, và hộp mọc thẳng ra ngoài mép cửa sổ, chữ
 * bị cắt. Boss chụp lại đúng ca ấy ở popover log của Download. Nên bề ngang là một PROP có bảng,
 * không phải một lớp gõ tại chỗ gọi.
 */
const RONG: Record<'sm' | 'md', { lop: string; px: number }> = {
  sm: { lop: 'w-64', px: 256 },   // mặc định — hộp xác nhận, menu ngắn
  md: { lop: 'w-104', px: 416 },  // nội dung có dòng dài: log thô, đường dẫn
};
/** Lề tối thiểu tới mép khung cắt, cùng con số `edge` của InfoDot. */
const LE_MEP_PX = 8;
/** Thứ Tab dừng lại được — cùng danh sách với bẫy tiêu điểm của `DialogShell`. */
const NUT_CHAM_NGOI =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),'
  + 'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHUNG CHUNG — bắt Escape, bắt cú bấm ra ngoài
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface PopoverAnchorProps {
  /** Nút châm ngòi. Luôn hiện. */
  children: React.ReactNode;
  /** Nội dung hộp. `null` = đang đóng. */
  popover: React.ReactNode;
  onDismiss: () => void;
  className?: string;
  /**
   * Bề ngang hộp: `sm` 256px (mặc định) · `md` 416px cho nội dung có dòng dài.
   *
   * ĐỪNG gõ một lớp `w-*` vào nội dung để nới hộp — xem docstring bảng `RONG`: phép lật
   * trái/phải đo bằng px và sẽ tính sai, hộp mọc ra ngoài mép cửa sổ.
   */
  rong?: 'sm' | 'md';
  /**
   * Hộp bung XUỐNG (mặc định, đúng chỗ của panel phải) hay BUNG LÊN.
   *
   * THÊM 28/08 (mũi FOOTER) và cố ý là một prop TUỲ CHỌN có mặc định giữ nguyên hành vi cũ: mọi
   * chỗ gọi sẵn có không phải sửa một ký tự. `'up'` sinh ra vì dải đáy của MiniMax nằm sát cạnh
   * dưới cửa sổ — một hộp `top-full` ở đó mở thẳng ra ngoài màn hình, tức nút Huỷ (nút AN TOÀN,
   * xem khối tiêu điểm ở đầu file) là thứ đầu tiên bị cắt mất. Cùng lẽ với `placement="up"` mà
   * `StartPopover` của dải phim Retouch đã dùng: mọi popover của một thanh đáy đều bung lên.
   */
  placement?: 'down' | 'up';
}

/**
 * Bọc một nút + cái hộp bật ra từ nó. Đóng khi bấm ra ngoài hoặc gõ Escape.
 *
 * `mousedown` chứ không `click`: một cú bấm ra ngoài rơi vào một nút khác thì `click` chạy SAU
 * khi nút kia đã xử lý xong, nên hộp còn mở thêm một nhịp và người dùng thấy hai thứ chồng nhau.
 */
export function PopoverAnchor({
  children,
  popover,
  onDismiss,
  className,
  placement = 'down',
  rong = 'sm',
}: PopoverAnchorProps) {
  const box = React.useRef<HTMLDivElement>(null);
  const open = popover !== null && popover !== undefined && popover !== false;

  /* Escape đi qua SỔ NGĂN XẾP của DialogShell (05/09, R-01): hộp này có thể mở TRÊN một hộp thoại
     (nút «Xoá buổi» trong `BuoiChupDialog`), và listener riêng đăng ký SAU vỏ thì chạy sau vỏ —
     tức vỏ đã đóng cả hộp thoại trước khi tới lượt hộp nhỏ. Vào sổ thì thẻ của hộp nhỏ đứng cuối
     và nó trả lời trước; vỏ im. */
  useNganXep(open, onDismiss);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onDismiss();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onDismiss]);

  /* TRẢ TIÊU ĐIỂM VỀ NÚT CHÂM NGÒI KHI HỘP ĐÓNG (06/09 vòng 6, cùng mũi ASTRA-AUD-007).
     `ConfirmPopover` đặt tiêu điểm vào nút Huỷ lúc mở (xem khối tiêu điểm đầu file). Khi hộp
     đóng, nút ấy BỊ GỠ khỏi cây — và tiêu điểm của một phần tử bị gỡ rơi về `<body>`, tức người
     dùng bàn phím mất chỗ đứng và cú Tab kế tiếp bắt đầu lại từ đầu tài liệu. Cùng cái bệnh mà
     `InfoDot` và `ColorPickerPopover` đã chữa bằng `focus()` sau Escape; ở đây vỏ chung chữa hộ
     mọi chỗ gọi, vì `onDismiss` là closure của người gọi và không ai nhớ tự trả.
     CHỈ trả khi tiêu điểm THẬT SỰ rơi (`body`/đã rời cây): một cú bấm sang nút khác đã đặt tiêu
     điểm đúng chỗ người dùng muốn, cướp lại là sai.

     TÌM NÚT CHÂM NGÒI BẰNG CÁCH ĐỌC LẠI DOM, không phải bằng cách nhớ `activeElement` lúc mở:
     lúc effect này chạy với `open === true`, tiêu điểm ĐÃ ở trong hộp rồi — effect của
     `ConfirmPopover` (con) chạy TRƯỚC effect của vỏ (cha) và đã kéo tiêu điểm vào nút Huỷ. Nhớ
     lúc ấy là nhớ đúng cái nút sắp bị gỡ. Còn lúc hộp đã đóng, thứ duy nhất Tab dừng được trong
     `box` chính là nút châm ngòi — đọc nó ra rẻ hơn và không sai được. */
  const daMo = React.useRef(false);
  React.useEffect(() => {
    if (open) {
      daMo.current = true;
      return;
    }
    if (!daMo.current) return;
    daMo.current = false;
    const dang = document.activeElement as HTMLElement | null;
    const roi = dang === null || dang === document.body || !dang.isConnected;
    if (!roi) return;
    box.current?.querySelector<HTMLElement>(NUT_CHAM_NGOI)?.focus({ preventScroll: true });
  }, [open]);

  /* CANH TRÁI HAY PHẢI — đo MỘT lần lúc mở, trong KHUNG CẮT (05/09, R-02).
     Mặc định canh PHẢI (`right-0`): đúng cho panel phải và cho mọi nút ở nửa phải header. Nhưng
     nút «Buổi chụp» ở 1024px đứng tại x≈205, và một hộp 256px canh phải từ đó mọc ở x = −19 — chữ
     đầu dòng «Buổi gần đây» bị cắt. Lật sang `left-0` CHỈ KHI bên trái thiếu mà bên phải đủ —
     cùng lối «đo một lần, lật khi cần» của ColorPickerPopover, cùng `khungCat`. Không đủ cả hai
     bên (cửa sổ hẹp hơn hộp) thì giữ canh phải như cũ: không có hướng nào đúng hơn hướng kia.
     `useLayoutEffect` để lượt vẽ đầu đã đúng hướng — không nháy từ phải sang trái. */
  const [canhTrai, setCanhTrai] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const khung = khungCat(box.current);
    const rongPx = RONG[rong].px;
    const thieuTrai = r.right - rongPx < khung.left + LE_MEP_PX;
    const duPhai = r.left + rongPx <= khung.right - LE_MEP_PX;
    setCanhTrai(thieuTrai && duPhai);
  }, [open, rong]);

  return (
    <div ref={box} className={cn('relative', className)}>
      {children}
      {open ? (
        <div
          role="dialog"
          className={cn(
            'absolute z-30 rounded-card border border-hairline bg-surface p-3 shadow-raised',
            RONG[rong].lop,
            canhTrai ? 'left-0' : 'right-0',
            /* Hai bậc đối xứng, cùng khe 6px (`mt-1.5`/`mb-1.5`) — không con số mới nào. */
            placement === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
          )}
        >
          {popover}
        </div>
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HỎI LẠI TRƯỚC KHI PHÁ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface ConfirmPopoverProps {
  /** Một câu, nói HẬU QUẢ chứ không nói tên hàm. */
  title: string;
  /** Dòng phụ — cái gì sẽ đổi, cái gì thì không. */
  detail?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Nội dung của một hộp xác nhận. Không có prop nào chọn được nút nhận tiêu điểm — xem đầu file.
 */
export function ConfirmPopover({
  title,
  detail,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmPopoverProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  /* `autoFocus` trên JSX không đủ tin: React chỉ đặt nó ở lượt mount đầu, và cái hộp này mount
     lại mỗi lần mở. Gọi tay trong effect thì lần mở thứ hai cũng đúng như lần đầu. */
  React.useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-body-md text-ink">{title}</p>
      {detail ? <p className="text-caption text-ink-soft">{detail}</p> : null}
      <div className="flex justify-end gap-2">
        {/* NÚT HUỶ ĐỨNG TRƯỚC VÀ NHẬN TIÊU ĐIỂM. Đảo hai nút này là dựng lại đúng cái bẫy
            "bấm + Enter" đã xoá sạch sáu tấm ảnh đêm 01/08. */}
        <Button ref={cancelRef} variant="secondary" size="sm" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant="danger" size="sm" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐẶT TÊN RỒI LƯU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface NamePopoverProps {
  title: string;
  placeholder: string;
  saveLabel: string;
  cancelLabel: string;
  /** Gợi ý tên — ô nhập mở ra đã có sẵn chữ này, bôi đen để gõ đè được ngay. */
  defaultValue?: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}

export function NamePopover({
  title,
  placeholder,
  saveLabel,
  cancelLabel,
  defaultValue = '',
  onSave,
  onCancel,
}: NamePopoverProps) {
  const [name, setName] = React.useState(defaultValue);
  const input = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const commit = () => {
    const clean = name.trim();
    if (clean) onSave(clean);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-body-md text-ink">{title}</p>
      <input
        ref={input}
        value={name}
        placeholder={placeholder}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          /* Enter = Lưu. Không phá gì nên không cần chặn — xem đầu file. */
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        className={
          'h-control-md w-full rounded-control border border-hairline bg-sunken px-2.5 ' +
          'text-body-md text-ink outline-none focus:border-brand'
        }
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {cancelLabel}
        </Button>
        {/* TẮT khi ô rỗng: một preset không tên là một dòng không bấm lại được trong danh sách. */}
        <Button variant="primary" size="sm" disabled={!name.trim()} onClick={commit}>
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
