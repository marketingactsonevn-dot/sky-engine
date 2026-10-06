/**
 * ĐẦU MỘT MỤC TRONG TRUNG TÂM CẤU HÌNH — icon · tên mục · số/trạng thái ở mép phải · thân.
 *
 * =================================================================================================
 * VÌ SAO CÓ FILE NÀY (06/09 vòng 7, lệnh Boss «redesign lại toàn bộ UX/UI cho các mục trong Config
 * Hub của TẤT CẢ 4 workspace, không chỉ mục engine và model»)
 * =================================================================================================
 * ĐO TRƯỚC KHI SỬA, trên chính bản 2.8 (trang xem dựng thẳng `ControlCenter`, bốn workspace × mọi
 * tab): hai mươi tư đầu mục của hub đều là `SectionLabel` — tức **10 hoặc 11 px, chữ MỜ**. Ngay
 * dưới chúng là tên thẻ model 13 px và chữ thân 13 px. Thang chữ vì thế **đi ngược**: cái đặt tên
 * cho cả một mục lại nhỏ và nhạt hơn từng dòng nội dung nó gom.
 *
 * Đó đúng bằng căn bệnh mà vòng 5 đã chữa cho bốn hộp thoại và ghi thành luật ở
 * `LUAT-GIAO-DIEN.md` §1 («bậc 2 NHỎ HƠN bậc 3»). Lần ấy chữa cho popup; Config Hub vẫn còn nguyên
 * bệnh, và nó là màn hình người dùng vào để TRA — tức màn hình sống bằng khả năng quét.
 *
 * Nên mục nay có ba vai tách bạch, đọc được từ xa:
 *
 *     [icon]  AI models                                   3 models     ← ĐẦU MỤC (18/600)
 *     ┌──────────────────────────────────────────────────────────┐
 *     │ [tile] Image generation (sd.cpp)          [INSTALLED]     │     ← thẻ (15/600)
 *     │ FLUX.2-klein-4B · 7.0 GB                                  │     ← mono 12
 *     └──────────────────────────────────────────────────────────┘
 *
 * =================================================================================================
 * VÌ SAO `text-heading` (18/24) VÀ KHÔNG PHẢI `text-title` (15/600)
 * =================================================================================================
 * Vì thẻ bên trong ĐÃ là `text-title`. Cho đầu mục cùng bậc với thẻ nó chứa là dựng lại đúng cái
 * thang phẳng vừa gỡ — người đọc không phân biệt được «tên của nhóm» với «tên của một món trong
 * nhóm». Bốn vai (tiêu đề hub · đầu mục · tên thẻ · chữ thân) cần bốn bậc, và thang chỉ có 18 · 15
 * · 13 ở đoạn ấy.
 *
 * ⚠ This is one more use of an existing token, not a new token. The places `text-heading` may be used
 * are listed in `LUAT-GIAO-DIEN.md` §1.1. Any new use changes that list in the same commit; a token
 * that spreads without the rule changing leaves nobody able to say where it is used.
 *
 * =================================================================================================
 * `meta` LÀ SỐ ĐẾM HOẶC TRẠNG THÁI, KHÔNG PHẢI CHỖ CẮM NÚT
 * =================================================================================================
 * Mép phải của đầu mục là chỗ mắt dừng lại sau khi quét tên, nên nó dành cho câu trả lời ngắn nhất
 * của mục ấy: «3 models», «2 gói», «đang hỏi…». Nút thì nằm TRONG thẻ, cạnh thứ nó tác động — một
 * nút ở đầu mục không nói được nó sẽ đụng vào hàng nào bên dưới.
 */
import React from 'react';
import { Card } from './Card';
import { InfoDot } from './InfoDot';
import { cn } from './cn';

export interface HubMucProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  /** Glyph 20px trước tên mục, cùng mực với tên. Ẩn với trình đọc màn hình. */
  icon?: React.ReactNode;
  /** Tên mục — NGƯỜI GỌI ĐÃ DỊCH. Chuỗi chứ không node: nó còn làm `title` khi bị cắt. */
  title: string;
  /** Câu giải thích cất sau chấm «?» ngay sau tên. Người gọi đã dịch. */
  info?: string;
  /** Số đếm hay trạng thái ở mép phải. Xem khối cuối chú thích: KHÔNG cắm nút vào đây. */
  meta?: React.ReactNode;
  /**
   * Thân có được bọc trong MỘT thẻ không (mặc định CÓ).
   *
   * Đặt `false` khi thân VỐN ĐÃ là các thẻ — dãy `ModelCard` chẳng hạn. Bọc thẻ trong thẻ là đúng
   * cái «hộp lồng hộp» mà kiến trúc bốn tab 05/09 cấm, và nó còn dựng ra hai bậc nền chồng nhau
   * (`bg-surface` trên `bg-surface`) mà ở chế độ tối gần như không phân biệt được — tức tốn hai
   * lớp mà không mua được một tín hiệu nào.
   */
  khung?: boolean;
}

export const HubMuc = React.forwardRef<HTMLElement, HubMucProps>(function HubMuc(
  { icon, title, info, meta, khung = true, className, children, ...rest },
  ref,
) {
  return (
    <section ref={ref} {...rest} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex min-w-0 items-center gap-2">
        {icon ? (
          <span className="inline-flex shrink-0 items-center text-ink-soft [&>svg]:size-5" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        {/* `title` để cái tên bị `truncate` vẫn đọc lại được — cùng lẽ với `SectionLabel`. */}
        <h3 className="min-w-0 truncate text-heading text-ink" title={title}>
          {title}
        </h3>
        {info !== undefined ? (
          <InfoDot label={title} align="start">
            {info}
          </InfoDot>
        ) : null}
        {meta !== undefined ? (
          <span className="ml-auto shrink-0 text-caption text-ink-soft">{meta}</span>
        ) : null}
      </div>
      {/* KHÔNG CON THÌ CHỈ CÓ ĐẦU MỤC. Tab «Nâng cao» của Retouch là một vùng cuộn riêng (ô tìm +
          23 thẻ nhóm) sống ngoài cột mục, nên nó cần đúng cái đầu mục chứ không cần cái thân —
          và một `<Card>` rỗng ở đó là một hộp trắng cao 68px không chứa gì. */}
      {children === undefined || children === null ? null : khung ? (
        <Card padding="md" className="flex min-w-0 flex-col gap-4">{children}</Card>
      ) : (
        <div className="flex min-w-0 flex-col gap-3">{children}</div>
      )}
    </section>
  );
});
