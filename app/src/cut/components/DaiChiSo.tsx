/**
 * DẢI CHỈ SỐ — hàng con số đọc-lướt-được đứng đầu mọi panel của cột phải (mũi SIDEBAR-ĐẸP, 29/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY (Đại ca, 29/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «bên side bar tôi ko nói bỏ hết thông tin, nhưng là thông tin trùng nhau thì gom lại sao cho
 * gọn nhưng vẫn ĐẸP, làm app sao cho ĐẸP».
 *
 * Cột phải hôm qua là MỘT BẢNG NHÃN–GIÁ TRỊ THƯA: năm hàng `<StatRow>` xếp chồng, nhãn HOA li ti
 * bên trái, giá trị dính lề phải, và giữa hai đầu là 180 px KHOẢNG TRẮNG CHẾT trên một cột rộng
 * 380 px. Chữ thì đủ, nhưng KHÔNG CÓ THỨ BẬC: con số «12 clip đang giữ» — thứ người dựng liếc
 * một cái là muốn thấy — được in cùng cỡ, cùng cân nặng với «ĐỘ DÀI» và «ĐÃ GHI». Mắt không có
 * chỗ nào để rơi vào trước.
 *
 * Dải này là câu trả lời: hai (hoặc ba) ô, GIÁ TRỊ NẰM TRÊN, nhãn thường nằm dưới, tất cả canh
 * trái trên một nền `sunken` bo `rounded-control`. Ba thứ nó sửa, theo đúng thứ tự người ta
 * nhìn thấy:
 *
 *   1. KHÔNG CÒN KHOẢNG TRẮNG CHẾT. Nhãn và giá trị dính nhau thành MỘT khối, nên bề ngang thừa
 *      của cột rơi vào khe GIỮA các ô — tức thành nhịp, không còn là lỗ hổng.
 *   2. CÓ THỨ BẬC THẬT. Giá trị lấy `text-title` (15/22, 600) còn nhãn lấy `text-caption`
 *      (12/18, 400): chênh nhau một bậc cỡ VÀ hai bậc cân nặng, nên con số nổi lên trước, cái
 *      nhãn chỉ để xác nhận. Bảng cũ chênh nhau đúng 1 px và không chênh cân nặng nào.
 *   3. HẾT NHÃN HOA LI TI. Nhãn ở đây là chữ THƯỜNG, câu ngắn («clip đang giữ»), không phải
 *      `HÀNG ĐỢI:` — Đại ca chỉ mặt đúng cái rừng chữ HOA 11 px ấy. Caps ở lại đúng một chỗ
 *      trong cột: cái nhãn trên đầu cột nói cột đang là gì (DỰ ÁN · CLIP · WATERMARK…).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO `text-title` MÀ KHÔNG PHẢI `text-display`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `docs/LUAT-GIAO-DIEN.md` §1: `text-display` là **MỘT** con số lớn của màn hình, và 600 nghĩa
 * là «một tiêu đề hoặc con số lớn duy nhất ấy». Một dải hai ô đều 28 px là hai con số lớn cãi
 * nhau trong một cái thẻ rộng 340 px — và ở ngữ cảnh `clip` thì là BA. `text-title` giữ đúng
 * vai «tiêu đề của ô này», và so với `text-caption` bên dưới nó đã đủ chênh để dẫn mắt.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NỀN `sunken` LÀ MỘT MẢNG MÀU, KHÔNG PHẢI MỘT CÁI KHUNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LUAT-GIAO-DIEN §4 («The four places a hairline still earns its keep»): hai nhóm trong cùng một thẻ
 * KHÔNG được ngăn bằng đường kẻ — «nếu định viết `border` vì lý do nào khác, câu trả lời là một
 * mảng màu hoặc một cái bóng». Nên dải này là `bg-sunken`, đúng mảng màu mà `SegmentedControl`
 * và lane filmstrip đang dùng, và nó KHÔNG mang bóng: bóng là của bề mặt, mà đây là một mảng
 * nằm TRÊN bề mặt.
 *
 * Mọi con số đều `tabular-nums`: hàng đợi nhảy từ 9 lên 10 mà cả dải không được xê dịch.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — thêm hằng/hàm là Vite Fast Refresh tải lại
 * cả trang và mất cut list đang nằm trong RAM). `interface` là kiểu, bị xoá lúc biên dịch.
 */
import React from 'react';
import { cn } from './ui/cn';

export interface OChiSo {
  /** Nhãn chữ THƯỜNG, câu ngắn — không phải `NHÃN:` viết hoa. */
  nhan: React.ReactNode;
  /** Con số hoặc chữ ngắn. Dài quá thì nó tự cắt đuôi chứ không đẩy ô bên cạnh. */
  giaTri: React.ReactNode;
  /**
   * `blue` là giá trị ĐANG SỐNG (có clip, có thời lượng) — cùng mực `brand-ink` mà `StatRow`
   * dùng, không phải nền brand. `muted` là giá trị vắng mặt, vẫn đọc được (7,6:1), vì «chưa có»
   * cũng là một sự thật người dựng phải đọc.
   */
  tone?: 'default' | 'blue' | 'muted';
  /** Chuỗi đầy đủ cho tooltip khi giá trị bị cắt đuôi. */
  tooltip?: string;
}

const MUC = {
  default: 'text-ink',
  blue: 'text-brand-ink',
  muted: 'text-ink-soft',
} as const;

export function DaiChiSo({ o, className }: { o: OChiSo[]; className?: string }) {
  /* HAI HOẶC BA CỘT, KHÔNG HƠN. Bốn ô trên một cột 380 px là bốn cái đuôi bị cắt; panel nào cần
     nhiều hơn ba con số thì con số thứ tư là CHI TIẾT, và chi tiết đi xuống dưới dải. */
  const baO = o.length >= 3;

  return (
    /*
     * ══════════════════════════════════════════════════════════════════════════════════════
     * BA CỘT LÀ MỘT LỜI HỨA CHỈ GIỮ ĐƯỢC KHI CÒN CHỖ (mũi XẤU-A, 29/08)
     * ══════════════════════════════════════════════════════════════════════════════════════
     * Cột phải Fast Cut kéo được từ 200 px (`SIDEBAR_MIN_PX`) tới 600. Đo bằng Chrome thật ở
     * đúng mốc 200: cột 200 − 32 (`p-4` của <aside>) − 40 (padding thẻ) = dải rộng **128 px**;
     * trừ `p-3` hai bên và hai khe `gap-3` còn 80 px chia ba ⇒ **26,7 px một ô**. Hai mươi sáu
     * phẩy bảy điểm ảnh không đủ cho hai chữ số `text-title`, nên cả ba ô cùng lúc chỉ còn là
     * ba cái đuôi «…» — đúng cái hỏng mà chú thích ở trên bảo `grid-cols-3` phải tránh, chỉ là
     * nó xảy ra ở bề ngang chứ không ở số lượng ô.
     *
     * NÊN NGƯỠNG PHẢI HỎI BỀ NGANG THẬT, chứ không hỏi số ô. `@container` + `@min-[240px]:` đo
     * BỀ NGANG CỦA CHÍNH DẢI NÀY — không phải của cửa sổ: app phóng UI bằng CSS `zoom` nên một
     * breakpoint `md:` sẽ nói dối ở 125 %, và cùng một dải còn phải sống trong bốn khe sidebar
     * rộng hẹp khác nhau (cùng lẽ với `NewDocumentDialog`/`CollageSetupDialog`, đã đi đường này).
     *
     * 240 = 3 × 64 + 2 × 12 + 2 × 12 — ba ô tối thiểu 64 px, hai khe `gap-3`, `p-3` hai bên.
     * 64 px là chỗ vừa đủ cho «2 clip» hoặc «0:05» ở `text-title` mà không phải cắt đuôi.
     * Ở bề ngang mặc định (cột 380 ⇒ dải 308) ngưỡng này KHÔNG đổi gì: vẫn ba cột như trước.
     *
     * DƯỚI NGƯỠNG LÀ 2+1, KHÔNG PHẢI 2 RỒI BỎ RƠI Ô THỨ BA. Ô thứ ba `col-span-2` nên nó chiếm
     * trọn hàng dưới (104 px thay vì 46) — ba con số vẫn còn đủ, chỉ xếp lại thành hai hàng.
     * Bỏ bớt một ô là bỏ một sự thật người dựng cần; xếp lại thì không mất gì.
     *
     * `@container` phải ở phần tử BAO NGOÀI: một phần tử không truy vấn được bề ngang của chính
     * nó. Nên lớp bọc mang `@container`, còn cái lưới (và `data-dai-chi-so`, thứ thước đo và
     * gate bám vào) ở lại đúng chỗ cũ — con của nó vẫn là các Ô, không phải một lớp trung gian.
     */
    <div className={cn('@container', className)}>
      <div
        data-dai-chi-so
        className={cn(
          'grid gap-3 rounded-control bg-sunken p-3',
          baO ? 'grid-cols-2 @min-[240px]:grid-cols-3' : 'grid-cols-2',
        )}
      >
      {o.map((x, i) => (
        <div
          key={i}
          className={cn(
            'min-w-0',
            /* Ô thứ ba ôm trọn hàng dưới khi dải hẹp; về lại một cột khi đủ 240 px. */
            baO && i === 2 && 'col-span-2 @min-[240px]:col-span-1',
          )}
        >
          {/* `truncate` chứ không `break-words`: một ô chỉ số cao đúng hai dòng, luôn luôn — ô
              nào tự cao lên là cả dải lệch và cái thẻ nhảy chiều cao mỗi lần số đổi. */}
          <div
            title={x.tooltip}
            className={cn('truncate text-title tabular-nums', MUC[x.tone ?? 'default'])}
          >
            {x.giaTri}
          </div>
          <div className="truncate text-caption text-ink-soft">{x.nhan}</div>
        </div>
      ))}
      </div>
    </div>
  );
}
