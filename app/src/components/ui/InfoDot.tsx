/**
 * MỘT CHẤM «?» CẠNH MỘT CONTROL — chỗ ở mới của mọi câu giải thích từng nằm thường trực.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lệnh Đại ca (vấn đề 10): «giao diện nên chủ yếu hiện TÊN CHỨC NĂNG · NÚT ĐIỀU KHIỂN · GIÁ TRỊ
 * · TRẠNG THÁI QUAN TRỌNG. Giải thích phụ thì cho vào tooltip khi rê chuột, hoặc icon ? nhỏ cạnh
 * control». Đo được 8304 ký tự văn xuôi giải thích hiện thường trực trên 8 màn — nặng nhất là
 * Config Hub của Cut (2565) và của MiniMax (1588), nơi mỗi núm mang một dòng dạy cách dùng.
 *
 * Điều kiện của lệnh: «ĐỪNG bỏ thông tin người dùng thật sự cần». Nên đây KHÔNG phải cái nút xoá
 * chữ — nó là chỗ CẤT chữ. Câu giải thích vẫn còn nguyên, vẫn dịch được, vẫn đọc được bằng bàn
 * phím và bằng trình đọc màn hình; nó chỉ thôi chiếm một dòng khi không ai hỏi tới.
 *
 * Tooltip is portalled to `body`, clamped to the visible viewport, and its coordinates are divided
 * by the app-wide CSS zoom. This is required: a panel-local absolute bubble is clipped by the
 * Retouch rail and scroll drawers, while uncorrected fixed coordinates drift when UI scale changes.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẪY THỨ HAI — «tooltip» KHÔNG ĐƯỢC CHỈ LÀ HOVER
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một câu chỉ hiện khi rê chuột là một câu mà bàn phím và màn cảm ứng KHÔNG BAO GIỜ đọc được.
 * Chuyển chữ vào một chỗ như thế là xoá chữ, chỉ chậm hơn. Nên chấm này là một `<button>` thật:
 *
 *   · Rê chuột vào  → mở.  Rời ra → đóng.
 *   · Tab tới, focus → mở (bàn phím đi được tới đúng chỗ chuột đi được).
 *   · Bấm            → GHIM mở, bấm lại đóng — cho màn cảm ứng, và cho người muốn đọc kỹ mà
 *                      không phải giữ yên tay trên chuột.
 *   · Escape         → đóng và trả tiêu điểm về chấm.
 *
 * `aria-describedby` nối chấm với hộp chữ khi mở, và hộp mang `role="tooltip"` — trình đọc màn
 * hình đọc được câu ấy như phần mô tả của chính control, không phải như một khối chữ mồ côi.
 * Thêm nữa `title` KHÔNG được dùng: tooltip gốc của trình duyệt không nhận theme, không dịch
 * theo `t()`, và trên macOS nó đợi ~1,5 giây mới hiện.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI NÀY KHÔNG PHẢI CHỖ CHO CẢNH BÁO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mất dữ liệu · ghi đè · xoá · «không chạy được FFmpeg» · lời chỉ đường của MÀN RỖNG: những thứ
 * ấy ở lại `<Callout>` và ở lại thường trực. Một cảnh báo phải giấu sau một cú rê chuột là một
 * cảnh báo đã hỏng. Chấm này chỉ nhận thứ TRẢ LỜI CÂU HỎI «cái này làm gì / dải giá trị là bao
 * nhiêu / vì sao lại thế» — thứ người dùng hỏi MỘT LẦN rồi thôi.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';
import { cn } from './cn';
import { useNganXep } from './DialogShell';

export interface InfoDotProps {
  /** Câu giải thích. Người gọi đã dịch qua `t()` rồi — file này không đụng vào i18n. */
  children: React.ReactNode;
  /**
   * Nhãn của chính cái chấm cho trình đọc màn hình — «Về <tên control>».
   * BẮT BUỘC: mười cái «?» giống hệt nhau trong một danh sách là mười nút không phân biệt được.
   */
  label: string;
  /**
   * `auto` (mặc định, 04/09): bung XUỐNG, và TỰ LẬT LÊN khi dưới không đủ chỗ mà trên rộng hơn —
   * đo bằng chiều cao THẬT của hộp sau khi portal đã mount, không đoán. `down`/`up` là override
   * cho chỗ người viết biết chắc (chấm ở đáy một cột cuộn). Ở mọi kiểu, hộp còn được KẸP DỌC
   * trong cửa sổ — trước 04/09 chấm ở hàng cuối Config Hub mở một hộp thò nửa ra ngoài đáy.
   */
  placement?: 'auto' | 'down' | 'up';
  /** Canh mép TRÁI của hộp vào chấm thay vì mép phải — cho chấm nằm sát lề trái. */
  align?: 'start' | 'end';
  className?: string;
}

/** Đếm để sinh id duy nhất cho `aria-describedby`. `useId` của React 18 có sẵn, dùng luôn. */
export function InfoDot({ children, label, placement = 'auto', align = 'end', className }: InfoDotProps) {
  const [hover, setHover] = React.useState(false);
  /* GHIM tách khỏi HOVER: rê ra khỏi chấm không được đóng một hộp đã bấm để ghim. */
  const [pinned, setPinned] = React.useState(false);
  const nut = React.useRef<HTMLButtonElement>(null);
  /* Ref vào chính hộp chữ để ĐO chiều cao thật — nó phụ thuộc bản dịch và bề ngang 256px. */
  const hop = React.useRef<HTMLSpanElement>(null);
  const id = React.useId();
  const open = hover || pinned;
  const [position, setPosition] = React.useState<{ left: number; top: number } | null>(null);

  /* Tooltip lives above scrolling panels. The old absolutely-positioned bubble was clipped by
     the Retouch rail and could open partly outside the window. Coordinates are converted back
     through the app-wide CSS zoom so the portal still points at the same button at every UI scale. */
  React.useLayoutEffect(() => {
    if (!open || !nut.current) {
      setPosition(null);
      return undefined;
    }

    const place = () => {
      if (!nut.current) return;
      const rect = nut.current.getBoundingClientRect();
      const rawZoom = Number.parseFloat(
        window.getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom'),
      );
      const zoom = Number.isFinite(rawZoom) && rawZoom > 0 ? rawZoom : 1;
      const viewportWidth = window.innerWidth / zoom;
      const viewportHeight = window.innerHeight / zoom;
      const tooltipWidth = 256;
      /* `offsetHeight` đã là px bố cục (không nhân zoom) — khác `getBoundingClientRect`, thứ
         trả toạ độ đã zoom nên mới phải chia. Lần render đầu hộp chưa có (0): vẫn đặt được vị
         trí XUỐNG, và ngay khi hộp có chiều cao thì effect này chạy lại (xem deps). */
      const tooltipHeight = hop.current?.offsetHeight ?? 0;
      const gap = 6;
      const edge = 8;
      const anchorLeft = align === 'start' ? rect.left / zoom : rect.right / zoom - tooltipWidth;
      const anchorTop = rect.top / zoom;
      const anchorBottom = rect.bottom / zoom;
      const choDuoi = viewportHeight - edge - (anchorBottom + gap);
      const choTren = anchorTop - gap - edge;
      /* Lật lên CHỈ KHI dưới thiếu mà trên rộng hơn: nếu cả hai đều thiếu thì kẹp bên dưới còn
         hơn — hộp vẫn nằm trong cửa sổ, chỉ đè lên chấm một phần. */
      const len =
        placement === 'up' || (placement === 'auto' && tooltipHeight > choDuoi && choTren > choDuoi);
      const topMuon = len ? anchorTop - gap - tooltipHeight : anchorBottom + gap;
      setPosition({
        left: Math.min(Math.max(edge, anchorLeft), Math.max(edge, viewportWidth - tooltipWidth - edge)),
        top: Math.min(Math.max(edge, topMuon), Math.max(edge, viewportHeight - tooltipHeight - edge)),
      });
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, placement, align]);

  /* Escape đóng và TRẢ TIÊU ĐIỂM — nếu không, tiêu điểm rơi về `body` và người dùng bàn phím
     mất chỗ đứng, phải Tab lại từ đầu màn hình. Chỉ nghe khi đang ghim: một hộp mở vì hover
     không giữ tiêu điểm, và cướp phím Escape của cả app khi chuột vô tình đi ngang là sai.
     Đi qua SỔ NGĂN XẾP của DialogShell (05/09, R-01): chấm ghim trong hộp Xuất mà nghe riêng thì
     vỏ hộp — đăng ký trước, cùng pha capture — đã đóng cả hộp trước khi tới lượt chấm. */
  useNganXep(pinned, () => {
    setPinned(false);
    nut.current?.focus();
  });

  /* Bấm ra ngoài đóng hộp đã ghim. `mousedown` chứ không `click`, cùng lẽ với PopoverAnchor:
     một cú bấm rơi vào nút khác thì `click` chạy SAU khi nút kia đã xử lý, nên hộp còn mở
     thêm một nhịp và người dùng thấy hai thứ chồng nhau. */
  React.useEffect(() => {
    if (!pinned) return;
    const onDown = (e: MouseEvent) => {
      if (nut.current && !nut.current.parentElement?.contains(e.target as Node)) setPinned(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [pinned]);

  return (
    /* `inline-flex` + `align-middle`: cái chấm đứng cạnh một nhãn trên CÙNG một dòng chữ, nên nó
       phải nằm trên đường baseline của nhãn ấy chứ không đội nhãn lên. */
    <span className={cn('relative inline-flex align-middle', className)}>
      <button
        ref={nut}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        /* RỜI TIÊU ĐIỂM THÌ BỎ LUÔN GHIM (06/09 vòng 6, ASTRA-AUD-007 mục C).
           Vì sao: một hộp đã ghim là một LỚP TRONG SỔ `NGAN_XEP` — nó đứng trước mặt và nuốt phím
           Escape. Khi tiêu điểm đã đi chỗ khác thì cái lớp ấy không còn chủ: người dùng gõ Escape
           để đóng hộp thoại lại chỉ «đóng» một hộp chữ họ không còn nhìn nữa, và phải gõ hai lần.
           Bỏ ghim ở đây trả sổ về đúng thứ tự mắt thấy.
           KHÔNG đụng đường CHUỘT/CẢM ỨNG: WebKit không trao tiêu điểm cho `<button>` khi bấm, nên
           `blur` không hề chạy ở đó — hộp bấm-để-đọc-kỹ vẫn ở nguyên tới khi bấm ra ngoài hoặc gõ
           Escape, đúng điều khối «BẪY THỨ HAI» đầu file hứa. Đây chỉ là luật của bàn phím. */
        onBlur={() => {
          setHover(false);
          setPinned(false);
        }}
        onClick={() => setPinned((v) => !v)}
        /* `p-1 -m-1` nới vùng bấm ra 24px quanh glyph 14px mà KHÔNG xê dịch bố cục — đúng cách
           mũi U đã chữa 41 chip gõ số (gate UX-02 canh chính lớp lỗi này). */
        className={cn(
          'inline-flex shrink-0 items-center rounded-control p-1 -m-1 transition-colors',
          '[&>svg]:size-3.5',
          open ? 'text-ink-soft' : 'text-ink-mute hover:text-ink-soft',
        )}
      >
        <HelpCircle />
      </button>

      {open ? createPortal(
        <span
          ref={hop}
          id={id}
          role="tooltip"
          /* Mount TRƯỚC khi có vị trí (để đo được chiều cao), nhưng giấu bằng `visibility` chứ
             không `display: none` — ẩn kiểu sau thì `offsetHeight` = 0 và không có gì để đo. */
          style={position ? { left: position.left, top: position.top } : { left: 0, top: 0, visibility: 'hidden' }}
          className={cn(
            'pointer-events-none fixed z-[100] w-64 rounded-card border border-hairline bg-surface p-3 shadow-raised',
            /* `normal-case` + `tracking-normal` LÀ HAI CÚ GỠ THỪA KẾ, không phải hai lựa chọn
               hình thức — và chúng ở lại sau khi `font-normal` đi (tề chỉnh 29/08).
               Vì sao gỡ: chấm «?» hầu như luôn đứng trong một hàng tiêu đề `text-label uppercase
               tracking-caps`, mà `text-transform` VÀ `--tw-tracking` đều là thuộc tính THỪA KẾ —
               nên nếu không gỡ, cả đoạn văn trong hộp sẽ VIẾT HOA và giãn 0.04em.
               Vì sao `font-normal` đi được: `--tw-font-weight` cũng thừa kế, nhưng sau đợt này
               trong app KHÔNG CÒN một utility `font-*` nào để mà thừa kế — gate `check:tokens`
               ghim đúng điều đó — nên nó là mã chết, và một mã chết cạnh token chữ chính là cái
               bẫy mà cn.ts cảnh báo. */
            'text-caption normal-case tracking-normal text-ink-soft',
            /* `text-left`: chấm này hay đứng trong một hàng tiêu đề canh giữa/phải, và chữ trong
               hộp phải đọc như một đoạn văn — không thừa hưởng canh lề của hàng chứa nó. */
            'text-left',
          )}
        >
          {children}
        </span>,
        document.body,
      ) : null}
    </span>
  );
}
