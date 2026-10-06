/**
 * `<StartPopover>` — the «Start from Blank» button of the START SCREEN.
 *
 * ============================================================================================
 * NÓ LÀ GÌ, VÀ VÌ SAO LÀ MỘT COMPONENT RIÊNG
 * ============================================================================================
 * Màn rỗng của `<Viewer>` giờ có hai đường vào: «Choose Photos» (mở ảnh có sẵn) và «Start from
 * Blank» (tạo tài liệu mới từ hư không). Đường thứ hai KHÔNG mở một ảnh — nó rẽ tiếp thành hai
 * ngả: ghép ảnh (Collage) hoặc canvas trắng (Blank Canvas). Chốt HOÃN Collage (31/07) đã được
 * THAY bằng lệnh 03/08 (20 câu đã chốt): Collage đợt 1 làm ngay — mục Collage mở khoá khi người
 * gọi truyền `onCollage`, xem ghi chú «SẮP CÓ» bên dưới.
 *
 * Cả cụm "một nút → bung ra hai lựa chọn" là một mẩu trạng thái sống riêng (mở/đóng, tiêu điểm,
 * bấm-ra-ngoài, Escape). Nhét thẳng vào `Viewer.tsx` là trộn một máy trạng thái nhỏ vào một file
 * vốn đã lo hình học ảnh + ba chế độ so sánh; tách ra đây thì màn rỗng của Viewer chỉ còn là "một
 * nút primary + một nút này".
 *
 * ============================================================================================
 * CƠ CHẾ NỔI — CHÉP ĐÚNG KHUÔN `ColorPickerPopover`, KHÔNG VIẾT LẠI
 * ============================================================================================
 * `ColorPickerPopover` đã trả giá xong cho ba cái bẫy của mọi popover, và cụm này lặp lại y hệt:
 *   · Bấm ra ngoài đóng — nghe `pointerdown` pha CAPTURE trên document, để một phần tử chặn nổi
 *     bọt cũng không giữ popover mở mãi. `pointerdown` chứ không `click`: đóng ngay khi ngón tay
 *     chạm, đúng phản xạ menu.
 *   · Escape đóng + `stopPropagation` — nếu không chặn nổi bọt, một hộp thoại cha nghe Escape sẽ
 *     đóng theo. Đóng xong TRẢ tiêu điểm về nút, nếu không tiêu điểm rơi vào `<body>` và phím Tab
 *     kế tiếp quay lại đầu trang.
 *   · Định vị bằng `absolute` trong một bọc `relative`, KHÔNG portal/`fixed` — popover chỉ có hai
 *     hàng, nút thì nằm giữa khung (placeholder căn giữa stage), nên dưới nút luôn dư chỗ; không
 *     cần đo toạ độ như floating-ui.
 *
 * ============================================================================================
 * COLLAGE MỞ KHOÁ THEO HANDLER (lệnh 03/08 — thay chốt HOÃN C4 01/08)
 * ============================================================================================
 * Mục Collage sống theo đúng luật của mục Blank Canvas ngay trên nó: CÓ handler thì bấm được,
 * THIẾU handler thì `disabled` kèm `title` «sắp có» — một nút xám im lặng để người dùng bấm hoài
 * không hiểu vì sao, còn nút xám CÓ LỜI thì người dùng biết nó sẽ tới. Chỗ duy nhất còn thiếu
 * handler là chỗ người gọi CHƯA nối dây (màn khởi động trong `Viewer` chờ luồng đó truyền
 * xuống), không phải một trạng thái riêng phải nhớ gỡ.
 */
import React from 'react';
import { ChevronDown, FilePlus2, LayoutGrid, Square, Sparkles } from 'lucide-react';

import { Button, IconButton } from './ui';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';

export interface StartPopoverProps {
  /**
   * Bấm «Blank Canvas» → mở New Document.
   *
   * ĐIỂM NỐI: luồng New Document (hộp thoại khổ/DPI/nền) do một luồng khác dựng. Prop này là dây
   * chờ sẵn — App nối nó vào `store.startBlankCanvas()` khi hàm đó có mặt. Thiếu handler thì mục
   * này tự `disabled`, không phải một nút bấm-không-ăn.
   */
  onBlankCanvas?: () => void;
  /**
   * Bấm «Collage» → mở hộp thoại tạo collage (`CollageSetupDialog`).
   *
   * Cùng hợp đồng với `onBlankCanvas` ngay trên: prop là DÂY, thiếu dây thì mục tự `disabled`
   * kèm title «sắp có» — không có nút bấm-không-ăn. App nối nó ở header/footer; màn khởi động
   * nối qua `Viewer` khi luồng đó truyền prop xuống.
   */
  onCollage?: () => void;
  /**
   * Hình dạng nút mồi — CÙNG MỘT MENU, ba chỗ đứng khác nhau (lệnh Đại ca 03/08: có nút này
   * ở cả header lẫn footer).
   *
   *   `'button'`  nút chữ + mũi tên. Màn hình khởi động: chỗ rộng, và đây là một trong hai
   *               đường vào chính nên nó phải đọc được từ xa.
   *   `'icon'`    nút tròn. Header và footer đã đầy icon; một nút chữ chen vào giữa chúng là
   *               phá nhịp cả thanh — đúng lý do header chỉ giữ MỘT nút chữ (EXPORT).
   *
   * Một component cho cả ba chứ không chép menu ra ba chỗ: ba bản chép là ba bản sẽ lệch nhau
   * ngay lần đầu Collage được mở khoá.
   */
  variant?: 'button' | 'icon';
  /**
   * HEADER VÀ FOOTER LÀ HAI QUY ƯỚC KHÁC NHAU, và nút này phải theo quy ước của THANH nó đứng
   * (Đại ca bắt tận tay 03/08 — bản đầu bê nguyên kiểu header xuống footer):
   *
   *   `'header'`  32px · `secondary` — CÓ viền. Header là dải `surface` trắng trên nền canvas,
   *               nên một nút không viền ở đó là 1.000:1 so với chính nền nó nằm lên.
   *   `'footer'`  28px · `ghost` — KHÔNG viền. Cụm trái của dải phim là năm nút liền nhau; viền
   *               quanh từng nút là năm cái hộp, và mắt thôi đọc chúng thành một cụm.
   *
   * Hai giá trị này ánh xạ thẳng sang `size`/`variant` của `IconButton`, không chế thêm cỡ mới.
   */
  tone?: 'header' | 'footer';
  /** Popover mở LÊN hay XUỐNG. Bỏ trống thì tự đo chỗ trống lúc mở (đường của màn khởi động). */
  placement?: 'auto' | 'up' | 'down';
  /** Neo mép nào của nút. Nút ở sát mép phải màn hình thì phải neo phải, kẻo hộp thò ra ngoài. */
  align?: 'left' | 'right';
  className?: string;
}

/** Khoảng tối thiểu (px) dưới nút để popover mở XUỐNG; thiếu thì lật LÊN. Hai hàng + đệm ≈ 140px. */
const POPOVER_MIN_SPACE = 160;

export function StartPopover({
  onBlankCanvas,
  onCollage,
  variant = 'button',
  tone = 'header',
  placement = 'auto',
  align = 'left',
  className,
}: StartPopoverProps): React.ReactElement {
  const t = useT();
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const firstItemRef = React.useRef<HTMLButtonElement>(null);
  const [open, setOpen] = React.useState(false);
  const [flipUp, setFlipUp] = React.useState(placement === 'up');
  const menuId = React.useId();

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    /* Hướng ÉP thì không đo: nút ở footer luôn phải mở lên (dưới nó là mép cửa sổ), nút ở
       header luôn phải mở xuống. Chỉ màn khởi động — nút nằm giữa khung — mới cần đo. */
    if (placement !== 'auto') {
      setFlipUp(placement === 'up');
      setOpen(true);
      return;
    }
    /* Đo MỘT lần lúc mở. Lật lên chỉ khi bên dưới thiếu chỗ VÀ bên trên rộng hơn — thiếu vế thứ
       hai thì ở một cửa sổ thấp popover lật lên rồi vẫn thiếu chỗ, chỉ đổi hướng bị cắt. */
    const r = triggerRef.current?.getBoundingClientRect();
    const below = r ? window.innerHeight - r.bottom : Number.POSITIVE_INFINITY;
    const above = r ? r.top : 0;
    setFlipUp(below < POPOVER_MIN_SPACE && above > below);
    setOpen(true);
  };

  /* Bấm ra ngoài thì đóng — pha CAPTURE, `pointerdown`. Xem ghi chú đầu file. */
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  /* Mở xong đặt tiêu điểm vào mục ĐẦU TIÊN. Khác `ColorPickerPopover` (nó cố ý không cướp tiêu
     điểm vì popover màu chỉ là một bảng để rê chuột) — ở đây popover LÀ một menu hành động, người
     dùng bàn phím vừa bấm Enter/Space để mở thì kỳ vọng con trỏ đã nằm trên lựa chọn đầu. */
  React.useEffect(() => {
    if (open) firstItemRef.current?.focus();
  }, [open]);

  const closeToTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      ref={wrapRef}
      className={cn('relative inline-block', className)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          /* Chặn nổi bọt: một hộp thoại cha nghe Escape sẽ đóng theo, và người dùng mất cả màn
             thay vì đóng một cái popover. */
          e.stopPropagation();
          closeToTrigger();
        }
      }}
    >
      {variant === 'icon' ? (
        /* `FilePlus2` chứ không `Sparkles` của bản nút chữ: trong header/footer, `Sparkles` đã
           là tab Trang điểm trên rail — hai hình lấp lánh cùng màn hình là hai nghĩa chồng
           nhau. Một trang có dấu cộng đọc thẳng ra «tạo tài liệu mới», đúng việc nút này làm.

           Cỡ và kiểu đi theo THANH chứ không cố định — xem `tone`. Nền brand lúc đang mở thì
           dùng chung cho cả hai thanh: đó là dấu hiệu «menu này đang bung», y hệt nút lọc và
           nút lưới ở footer, và nút lưới mặt ở header. */
        <IconButton
          ref={triggerRef}
          variant={tone === 'footer' ? 'ghost' : 'secondary'}
          size={tone === 'footer' ? 'sm' : 'md'}
          aria-label={t('Start from Blank')}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          title={t('Start from Blank — new canvas or collage')}
          onClick={toggle}
          className={open ? 'border-brand-line bg-brand-tint text-brand' : undefined}
        >
          <FilePlus2 />
        </IconButton>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          variant="secondary"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={toggle}
          icon={<Sparkles />}
          trailing={<ChevronDown />}
        >
          {t('Start from Blank')}
        </Button>
      )}

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={t('Start from Blank')}
          className={cn(
            /* `min-w-full`: rộng ÍT NHẤT bằng nút, nhưng cho phép nhãn dài hơn nút đẩy rộng ra
               thay vì xuống dòng. `min-w-44` là sàn cho biến thể ICON — nút mồi chỉ 32px, để
               menu co theo nó thì hai nhãn bị bẻ dòng thành sáu dòng chữ.
               z-50 (không phải 40): header và footer là hai khối TĨNH cạnh thân trong `Shell`,
               cùng lý do với bảng lịch sử — thiếu z là thân vẽ đè lên menu. */
            'absolute z-50 flex min-w-full flex-col gap-1',
            variant === 'icon' ? 'min-w-44' : null,
            align === 'right' ? 'right-0' : 'left-0',
            'rounded-card border border-hairline bg-surface p-1.5 shadow-raised',
            flipUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
          )}
        >
          <Button
            ref={firstItemRef}
            type="button"
            role="menuitem"
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            disabled={!onBlankCanvas}
            icon={<Square />}
            onClick={() => {
              setOpen(false);
              /* Trả tiêu điểm về NÚT MỞ MENU trước khi gọi hộp (05/09, R-10): `DialogShell` ghi
                 `document.activeElement` lúc mount để trả lại khi đóng — mà lúc ấy phần tử đang
                 có tiêu điểm là menuitem này, thứ sắp unmount ⇒ đóng hộp là rơi về `body`. */
              triggerRef.current?.focus({ preventScroll: true });
              onBlankCanvas?.();
            }}
          >
            {t('Blank Canvas')}
          </Button>

          <Button
            type="button"
            role="menuitem"
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            /* Mở khoá theo handler (03/08) — thiếu dây mới «sắp có», xem khối doc đầu file. */
            disabled={!onCollage}
            aria-disabled={!onCollage || undefined}
            icon={<LayoutGrid />}
            title={onCollage ? undefined : t('Collage — coming soon, in development')}
            onClick={() => {
              setOpen(false);
              triggerRef.current?.focus({ preventScroll: true }); // cùng lẽ với nút Khung trống (R-10)
              onCollage?.();
            }}
          >
            {t('Collage')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
