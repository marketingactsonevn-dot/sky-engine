/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * DẤU TRẠNG THÁI CỦA HÀNG THÔNG TIN — MỘT CHỮ VÀ MỘT GLYPH, KHÔNG CÓ NỀN
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Lệnh Boss 09/09, sau khi xem bản redesign: «Các phần chức năng như tên, chỉnh tên, keep, ect...
 * design cần thu nhỏ lại hoặc redesign lại cho phù hợp hơn với kiến trúc UI mới hiện tại.»
 *
 * ĐO ĐƯỢC CÁI GÌ TRƯỚC KHI SỬA. Hàng thông tin cao 24px của thẻ clip đang chở tới BẢY vật thể trên
 * một hàng — `#1 Clip 02` · viên `✓ KEEP` · tên sản phẩm · viên `⚡ ENC` · dấu sóng · `34s` · loa ·
 * `•••` — và năm trong bảy là `<Chip>`. Một `<Chip>` LUÔN CÓ NỀN (`Chip.tsx`: «A chip is a filled
 * shape», năm tone đều là một `*-tint`), cộng `px-1.5` hai bên. Nên mỗi trạng thái nhỏ trên hàng
 * ấy vẽ ra một khối màu rộng hơn nội dung của nó 12px và nổi hơn nền thẻ một bậc.
 *
 * Ở KIẾN TRÚC CŨ điều đó ĐÚNG: hàng chữ nằm ĐÈ lên ô ảnh, nên một chữ không có nền là một chữ đọc
 * không ra, và cái nền chính là thứ tách chữ khỏi khung hình. Ở kiến trúc MỚI (hai vùng
 * xếp dọc) hàng thông tin có mặt nền RIÊNG của nó, không còn gì để tách khỏi. Cái nền ấy nay chỉ
 * còn làm đúng một việc: tranh trọng lượng thị giác với dải phim, mà yêu cầu gốc nói thẳng dải phim «luôn
 * phải là nội dung thị giác chính».
 *
 * NÊN DẤU Ở ĐÂY KHÔNG PHẢI MỘT `<Chip>` CO NHỎ. Nó là thứ khác: một glyph 12px + (khi thẻ đủ rộng)
 * một chữ 10px, tô bằng MỰC của tone chứ không phải nền của tone. Cùng thông tin, cùng chiều cao
 * hàng, mất đi 12px bề ngang và cả một mảng màu cho mỗi dấu.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO KHÔNG THÊM MỘT `tone="ghost"` VÀO CHÍNH `<Chip>`
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * `Chip.tsx` khai một luật một dòng và đang giữ được: «mỗi tone là `<họ>-tint` + `<họ>-ink`, không
 * ngoại lệ» — bảng năm dòng cùng một hình dạng, thứ mắt đọc được mà không cần đọc chú thích. Một
 * tone thứ sáu KHÔNG có nền là dòng thứ sáu phá đúng cái hình dạng ấy, và nó sẽ được dùng lại ở
 * chỗ khác, nơi cái nền vẫn đang làm việc thật. Một dấu-không-nền là chuyện của MỘT hàng 24px
 * trong MỘT làn timeline; nó ở lại trong thư mục Timeline.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * MỰC LẤY TỪ BẢNG TOKEN, KHÔNG BỊA
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * `*-ink` là bậc «MỰC TRÊN NỀN tint» của `index.css`, và cả bốn đều đạt tương phản như chữ trên
 * NỀN TRẮNG lẫn trên chính tint của nó (bảng đo trong index.css: brand 5.57 · warn 5.20 · ok 5.13
 * · danger 6.05). Thẻ clip có bốn mặt nền — `surface` trắng, `sunken` (clip SKIP), `brand-tint`
 * (đang chọn), `warn-tint` (section header) — nên đây đúng là bậc mực phải dùng: nó là bậc được
 * chọn CHO một mặt tint, và mọi mặt tint của thẻ đều nhạt hơn hoặc bằng tint chuẩn. Dấu chỉ có mực
 * (không nền) nên đứng trên mặt nào của thẻ cũng đọc được.
 */
import React from 'react';

import { cn } from '../ui/cn';

/**
 * Bốn vai của một dấu, đặt theo VIỆC chứ không theo màu — «canh» chứ không phải «amber», vì chỗ
 * gọi phải chọn theo điều nó muốn nói, và ngày màu đổi thì chỗ gọi không phải đổi theo.
 */
export type VaiDau = 'mo' | 'thuong' | 'chinh' | 'canh' | 'nguy';

/**
 * `mo` — có mặt nhưng cố ý lùi lại (clip SKIP: quyết định đã ghi ở mặt nền xám của thẻ rồi).
 * `thuong` — một sự thật trung tính (MASTER, đã tách tiếng, tên LUT).
 * `chinh` — điều người dựng vừa quyết định và cần thấy ngay (KEEP, nhóm gộp).
 * `canh` — một cảnh báo đo được (trôi keyframe, section header).
 * `nguy` — một cái sắp hỏng thật (section header ĐANG bật xuất: cùng thước phim ghi hai lần).
 *
 * `ink-soft` (#475467, 7.6:1) là bậc chữ phụ CÒN ĐỌC ĐƯỢC; `ink-mute` (#98a2b3) thì không, nên vai
 * `mo` vẫn lấy `ink-soft` và lùi lại bằng CỠ + việc bỏ chữ, không bằng cách tụt xuống dưới ngưỡng
 * đọc. Chú thích ở nhánh `bg-sunken` của thẻ đã kể một lần rồi: `opacity-60` cũ kéo tên clip xuống
 * dưới 4.5:1, và một hàng người dựng quyết định KHÔNG xuất vẫn là một hàng họ phải đọc được.
 */
const MUC: Record<VaiDau, string> = {
  mo: 'text-ink-soft',
  thuong: 'text-ink-soft',
  chinh: 'text-brand-ink',
  canh: 'text-warn-ink',
  nguy: 'text-danger-ink',
};

export interface DauNhoProps extends React.HTMLAttributes<HTMLSpanElement> {
  vai?: VaiDau;
  /** Glyph 12px đứng trước chữ. Bắt buộc trên thực tế: ở bậc hẹp CHỈ CÒN nó mang nghĩa. */
  icon?: React.ReactNode;
}

/**
 * MỘT DẤU TRẠNG THÁI PHẲNG.
 *
 * `h-control-micro` (20px) chứ không phải chiều cao tự nhiên của chữ, và đó là điều DUY NHẤT dấu
 * này giữ lại của `<Chip>`: hàng chỉ thẳng được khi mọi món trên nó khai cùng một chiều cao. Một
 * dấu cao bằng nội dung của mình thì dấu có chữ và dấu chỉ có icon sẽ lệch nhau trong cùng hàng —
 * đúng lý do `Chip.tsx` khai chiều cao cố định.
 *
 * `text-label-xs` là token 10px/0.06em cho nhãn VIẾT HOA (KEEP · ENC · MERGE), tự mang letter-
 * spacing của nó — không được dán `tracking-caps` lên (luật T7 của `check:tokens`).
 *
 * `min-w-0 shrink` mặc định, và nó là nửa kia của bài học «KEEF»: trên một thẻ hẹp thì dấu là món
 * DUY NHẤT trên hàng có thể mất một phần mà vẫn nói đúng — glyph mang nghĩa, chữ chỉ nhắc lại. Nút
 * thì không: một nút mất nửa vùng bấm là một cái bẫy, nên nhóm phải của hàng vẫn `shrink-0`.
 */
export const DauNho = React.forwardRef<HTMLSpanElement, DauNhoProps>(function DauNho(
  { vai = 'thuong', icon, className, children, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      {...rest}
      className={cn(
        'inline-flex h-control-micro min-w-0 shrink items-center gap-1 whitespace-nowrap text-label-xs [&>svg]:size-3 [&>svg]:shrink-0',
        MUC[vai],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
});

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * «CHỈ HIỆN KHI RÊ CHUỘT HOẶC THẺ ĐANG CHỌN» — viết thành MỘT chuỗi class
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * nguyên văn yêu cầu: «Normal state phải rất sạch. Controls phụ chỉ xuất hiện khi hover / selected /
 * contextual menu open. Mục tiêu là giảm visual noise.»
 *
 * BA QUYẾT ĐỊNH TRONG BỐN CLASS, VÀ CẢ BA ĐỀU CÓ THỂ SAI KIỂU KHÁC:
 *
 * 1. `opacity-0` CHỨ KHÔNG `hidden`. Một món `hidden` không chiếm chỗ, nên lúc rê chuột vào thẻ nó
 *    mọc ra và ĐẨY tên clip ngắn lại — 34 thẻ trên một làn thì đó là 34 chỗ chữ nhảy mỗi lần con
 *    trỏ đi ngang. `opacity-0` giữ nguyên chỗ: hàng ở trạng thái nghỉ SẠCH mà hình học không đổi,
 *    nên rê chuột chỉ làm hiện chữ chứ không làm dịch chữ. Cái giá là vài chục pixel bề ngang mà
 *    tên clip không được dùng ở bậc ≥300px — chấp nhận được, và là cái giá RẺ hơn.
 *
 * 2. `pointer-events-none` ĐI KÈM. `opacity-0` KHÔNG tắt vùng bấm: một cái nút tàng hình vẫn ăn cú
 *    click. Trên hàng này chuyện ấy đã có tên và có giá — bài học 28/08, «bấm gì đó thì tự nhiên
 *    hiện ra một cái hộp». Ở trạng thái nghỉ thì con trỏ có thể đi ngang thẻ mà `:hover` chưa kịp
 *    ăn (kéo thả đang giữ pointer capture là ca thật), nên không thể tin vào «đằng nào cũng phải
 *    hover mới bấm được».
 *
 * 3. THẺ ĐANG CHỌN THÌ HIỆN THƯỜNG TRỰC, không phải chỉ khi rê. Đó là chỗ người dựng đang làm việc
 *    và là cùng một luật mà tay nắm cắt tỉa của thẻ này đã dùng từ trước
 *    (`isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'`) — hàng thông tin nói
 *    cùng một thứ tiếng với phần còn lại của thẻ chứ không phát minh ngôn ngữ thứ hai.
 *
 * 4. `focus-visible:` ĐỨNG CẠNH `group-hover:`, VÀ NÓ KHÔNG PHẢI MỘT CLASS THỪA. `opacity-0` và
 *    `pointer-events-none` chặn CON CHUỘT; chúng KHÔNG chặn phím Tab — một cái nút vẫn nhận được
 *    tiêu điểm, chỉ là bây giờ nó vô hình lúc nhận. Tức là không có hai class này thì mũi thu gọn
 *    vừa đổi một hàng đầy nút thành một bãi mìn cho người dùng bàn phím: Tab đi qua ba chỗ không
 *    thấy gì, Enter thì clip câm. Món nào nhận tiêu điểm thì món ấy hiện ra.
 *
 * `group-hover:` bám vào class `group` của CHÍNH THẺ (xem `className` của `[data-seg-id]`), nên rê
 * vào bất cứ đâu trên thẻ — kể cả dải phim — là cả hàng hiện đủ. Đó là chủ ý: mục tiêu là «thẻ này
 * đang được để ý», không phải «con trỏ đang đúng trên cái nút 20px».
 */
const HIEN_KHI_RE =
  'opacity-0 pointer-events-none transition-opacity group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto';
const HIEN_LUON = 'opacity-100 pointer-events-auto transition-opacity';

/**
 * Class cho một món PHỤ của hàng thông tin.
 *
 * @param luonHien `true` ⇒ món này đang ở trạng thái phải thấy ngay dù con trỏ ở đâu — thẻ đang
 *   được chọn, hoặc chính món ấy đang báo một trạng thái BẤT THƯỜNG (clip đã câm, clip đang nén).
 *   Một cái loa gạch chéo mà chỉ hiện khi rê chuột thì người dựng phải rê hết 34 thẻ mới biết thẻ
 *   nào câm — tức là đã xoá mất thông tin chứ không phải giấu nó đi.
 */
export function lopPhu(luonHien: boolean): string {
  return luonHien ? HIEN_LUON : HIEN_KHI_RE;
}
