import React from 'react';
import { Ban, Crop, Image, Palette, ScanFace, Shapes, Spline, SwatchBook } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useShellNgan } from '../hooks/useShellNgan';
import type { SectionId } from '../lib/types';

/** Glyph for the local AI tools. */
function AiGlyph(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {/* Thân chip. rx 2 cùng bán kính với `Image`/`Crop` trong cột nên cả cột đọc ra một bộ. */}
      <rect x="5" y="5" width="14" height="14" rx="2" />
      {/* Ba chân mỗi cạnh, dài 2.5px ra ngoài thân — đủ để đọc ra "con chip" ở 20px, chưa đủ để
          chạm mép 24 và bị cắt khi trình duyệt làm tròn nửa pixel. */}
      <path d="M9 5V2.5M12 5V2.5M15 5V2.5M9 19v2.5M12 19v2.5M15 19v2.5" />
      <path d="M5 9H2.5M5 12H2.5M5 15H2.5M19 9h2.5M19 12h2.5M19 15h2.5" />
      {/* Chữ A và I trong lòng chip, ô chữ y 9…15. Chữ A không có chân choãi (serif) vì ở cỡ
          này chân choãi lấp mất khoảng trống giữa hai nét. */}
      <path d="M8.4 15.2 10.6 9.3l2.2 5.9M9.1 13.4h3M15.6 9.3v5.9" strokeWidth="1.6" />
    </svg>
  );
}

/**
 * ICON TAB CHỈNH MÀU — BA VÒNG TRÒN CHỒNG NHAU XẾP TAM GIÁC.
 *
 * Lệnh Đại ca 03/08 tối: *"Color Adjustment dùng icon 3 vòng tròn màu nối với nhau kiểu tam
 * giác"*, kèm lệnh dời `Palette` (icon cũ của tab này) sang tab Trang điểm.
 *
 * Ba vòng tròn giao nhau là ký hiệu TRỘN MÀU cộng tính mà ai từng đụng tới màu đều đọc được
 * ngay — cùng ngôn ngữ với biểu đồ Venn RGB. Nó nói "màu" mạnh hơn `Palette`, và quan trọng hơn:
 * `Palette` nay đã có chủ mới trong CÙNG CỘT NÀY, hai ô mang một hình là người dùng phải nhớ vị
 * trí thay vì nhớ hình.
 *
 * VÌ SAO ĐƠN SẮC chứ không tô đỏ-lục-lam thật: cả cột dùng `currentColor`, và trạng thái đang
 * chọn / rê chuột / tắt đổi màu icon theo. Đóng cứng ba màu vào đây là ô này không còn phản hồi
 * trạng thái nữa — một ô chết giữa một cột sống. Nếu sau này Đại ca muốn ba màu thật thì phải
 * giải quyết cả bốn trạng thái đó trước, không phải chỉ đổi mã màu.
 *
 * KÍCH THƯỚC — bản đầu (bán kính 4.2) bị Đại ca trả lại đúng một chữ: "nhỏ". Đo lại thì hình
 * chỉ chiếm 14.4×14.6 trong khung 24, trong khi lucide vẽ tới sát 2…22 (`Circle` của họ là
 * r=10). Ba vòng nhỏ giữa một cột toàn icon lấp đầy khung thì ô này trông như bị thụt vào.
 * Bản này lấp 2.5…21.5 cả hai chiều: bán kính 5.8, tâm dưới lệch ngang ±3.7, hai hàng cách
 * nhau 7.4.
 *
 * Ba con số đó ràng buộc nhau, sửa một cái phải tính lại hai cái kia:
 *   bề ngang = 2·lệch_ngang + 2·bán_kính = 19   ·   bề dọc = khoảng_cách_hàng + 2·bán_kính = 19
 * và tâm hình phải rơi đúng (12,12) thì ô mới không lệch trong nút 48px.
 *
 * Độ chồng còn lại: hai vòng dưới lấn nhau 4.2px, vòng trên lấn mỗi vòng dưới 3.3px — đủ để
 * thấy phần giao (ý "trộn"), chưa đủ để ba đường tròn dính thành một khối đen ở cỡ 20px.
 */
function ColorMixGlyph(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {/* Đỉnh tam giác ở trên, hai đáy ở dưới — cùng bố cục với mọi biểu đồ trộn màu RGB. */}
      <circle cx="12" cy="8.3" r="5.8" />
      <circle cx="8.3" cy="15.7" r="5.8" />
      <circle cx="15.7" cy="15.7" r="5.8" />
    </svg>
  );
}

/**
 * Re-export, KHÔNG khai lại.
 *
 * File này từng khai một `SectionId` thứ hai, chép tay, y hệt bản trong `lib/types.ts`. Hai bảng
 * chép tay là hai bảng sẽ lệch nhau — và nó suýt lệch ngay trong đợt này: thêm `'ai'` ở một nơi
 * mà quên nơi kia thì `PANELS[section]` bên App vẫn biên dịch được (kiểu của App đến từ
 * `lib/types`), còn Rail thì từ chối chính mục nó đang vẽ. Một nguồn, một chỗ sửa.
 */
export type { SectionId };

interface SectionDef {
  id: SectionId;
  icon: React.ReactNode;
  /** Tên đầy đủ — vào `aria-label` và `title`, và là tiêu đề của panel bên phải. */
  title: string;
}

/**
 * Nine entries. The first seven follow the engine's PIPELINE ORDER exactly; `design` sits near the
 * end because it really runs last: logo/text/shapes are composited AFTER every filter and are immune
 * to them (`docs/BAY-RETOUCH.md` §C-18) — the user finishes the photo, then puts the design on top.
 *
 * ═══ `makeup` ĐỨNG DƯỚI `lut` — LỆNH ĐẠI CA 01/08, VÀ NÓ CỐ Ý LỆCH KHỎI THỨ TỰ PIPELINE ═══
 * Nguyên văn: *"Tab Makeup phải xuống dưới tab Color LUT"*. Trong engine, stage makeup vẫn chạy
 * ĐÚNG CHỖ CŨ (`docs/WS-RETOUCH-ANH.md` §1.1: trong vòng lặp mặt, sau skintone.tone, trước
 * reshape) — cột này KHÔNG điều khiển thứ tự chạy, nó chỉ là thứ tự người dùng nhìn thấy.
 *
 * AI ĐỌC ĐẾN ĐÂY MÀ ĐỊNH "TRẢ MAKEUP VỀ ĐÚNG THỨ TỰ PIPELINE": ĐỪNG. Đây là lệnh trực tiếp,
 * không phải sơ suất. Lý do của Đại ca là thói quen làm việc: bốn tab đầu (màu → da → bóp mặt →
 * LUT) là những thứ đụng vào CẢ TẤM ẢNH và làm một lần rồi thôi; trang điểm là việc tỉa tót
 * từng chi tiết, làm sau cùng trên khuôn mặt, nên nó thuộc về nửa dưới của cột.
 *
 * Hệ quả phải giữ đồng bộ: `hooks/useShortcuts.ts` · `SECTION_ORDER` phải mang ĐÚNG thứ tự này,
 * nếu không phím `3` mở một tab khác với ô thứ ba mà mắt nhìn thấy.
 *
 * `Palette` cho Makeup — lệnh Đại ca 03/08 tối: *"Makeup tab dùng icon hiện tại của Color
 * Adjustment là cái bảng màu"*. Bảng màu có ô màu và cây cọ, tức nó vốn nói về việc TÔ chứ không
 * phải việc hiệu chỉnh; đưa sang Trang điểm là trả nó về đúng nghĩa đen của nó, và Chỉnh màu
 * nhận `ColorMixGlyph` nói đúng việc hơn (xem docstring của hàm đó).
 *
 * `Sparkles` — icon cũ của Makeup — nay KHÔNG còn dùng trong cột này. Nó từng được chọn vì
 * "beautify", nhưng lấp lánh là một ẩn dụ chung chung: nó không nói được đây là son-phấn-mày
 * hay là bộ lọc làm đẹp tự động. Ba ứng viên từng bị loại vẫn giữ nguyên lý do loại:
 * `Brush`/`Paintbrush` đã là nút "tô cục bộ" trên đầu MỌI nhóm tham số (Group.tsx) nên đặt ra
 * rail là một icon hai nghĩa; lucide không có hình son môi.
 *
 * `Spline` chứ không phải `Scaling` cho Facial Reshape: `Scaling` vẽ mũi tên chéo thoát ra khỏi
 * khung và mắt đọc ngay thành "mở liên kết ngoài". `Spline` là một đường cong với hai điểm điều
 * khiển ở hai đầu — đúng nghĩa đen của MLS warping, thứ engine thật sự làm khi bóp mặt.
 *
 * `lut` chèn NGAY DƯỚI `reshape` — lệnh B.7 của Đại ca, và nó cũng đúng thứ tự pipeline một cách
 * tình cờ có lý do: `grading.apply_cube()` chạy CUỐI chuỗi màu, tức LUT là lớp phủ sau cùng lên
 * mọi thứ thuộc về ảnh gốc, trước khi tới nền/cắt/thiết kế. File `.cube` mô tả một phép ánh xạ
 * màu ĐÃ HOÀN CHỈNH, nên chèn thêm bước chỉnh nào sau nó là phá đúng cái nó mô tả — đi từ trên
 * xuống vẫn là đi cùng chiều thuật toán.
 *
 * `SwatchBook` cho LUT: tập phiếu màu = một bảng tra màu. `Filter`/`Wand` của lucide mang nghĩa
 * "lọc danh sách" và "tự động" — hai nghĩa khác hẳn. Hình này đã được chọn và giải thích một lần
 * ở tab LUT cũ trong Makeup; tab đó nay bị gỡ (B.7) nên lý do dọn về đây cùng với nó, chứ không
 * viết lại từ đầu. Từ 03/08 tối `Palette` xuống Trang điểm, tức LUT và Trang điểm thành hai ô
 * liền kề cùng họ "phiếu màu" — phân biệt bằng việc `SwatchBook` là XẤP phiếu còn `Palette` có
 * cây cọ, đủ khác ở 20px.
 *
 * `ai` đứng SAU `design` — lệnh 01/08 ("đặt sau tab Thiết kế"), và nó cũng đúng thứ tự xử lý:
 * tab AI cầm tấm ảnh ĐÃ đi hết chuỗi rồi mới gửi đi sinh lại, nên nó là bước sau cùng. Icon của
 * nó là `AiGlyph` vẽ tay ở đầu file — lý do chọn nằm trong docstring của hàm đó.
 *
 * `Shapes` chứ không phải `Layers` cho Design (feedback vòng 1 của Đại ca): `Layers` là icon của
 * MỘT BẢNG QUẢN LÝ LỚP — trong chính panel Design có một khu tên "Layer Manager", để cùng hình đó
 * ngoài rail là đặt hai nghĩa lên một icon. Ba hình cơ bản của `Shapes` đọc ra "design elements":
 * đúng nội dung tab (chữ, hình, logo) chứ không phải cấu trúc của nó.
 */
export const RAIL_SECTIONS: readonly SectionDef[] = [
  { id: 'color', icon: <ColorMixGlyph />, title: 'Color Adjustments' },
  { id: 'portrait', icon: <ScanFace />, title: 'Portrait Retouching' },
  { id: 'reshape', icon: <Spline />, title: 'Facial Reshape' },
  { id: 'lut', icon: <SwatchBook />, title: 'Color LUT' },
  { id: 'makeup', icon: <Palette />, title: 'Makeup' },
  { id: 'bg', icon: <Image />, title: 'Background Adjustments' },
  { id: 'crop', icon: <Crop />, title: 'Crop & Rotate' },
  { id: 'design', icon: <Shapes />, title: 'Design' },
  { id: 'ai', icon: <AiGlyph />, title: 'AI' },
];

/**
 * BAO NHIÊU MỤC ĐẦU CÓ PHÍM TẮT SỐ — và vì sao con số này phải nằm ở đây.
 *
 * `hooks/useShortcuts.ts` giữ bảng `SECTION_ORDER` ánh xạ phím `1`…`9` sang chín ô của cột này.
 * Hai bảng phải là MỘT thứ tự: tooltip của Rail in số ra như một lời hứa phím tắt, và một lời
 * hứa lệch là đúng loại lỗi mà `useShortcuts.ts` sinh ra để trả nợ ("HEADER HỨA BẢY PHÍM TẮT MÀ
 * KHÔNG PHÍM NÀO TỒN TẠI").
 *
 * Hôm nay cả chín ô đều có phím, nên số này bằng 9 và mọi ô đều in số. Ngày nào cột này dài hơn
 * bảng bên kia thì hạ số xuống — ô không có phím thì KHÔNG in số, còn hơn in một phím bấm không ăn.
 */
const SECTIONS_WITH_DIGIT_SHORTCUT = 9;

export interface RailProps {
  section?: SectionId;
  onSectionChange?: (id: SectionId) => void;
  /**
   * Mục nào mang chấm cảnh báo, và vì sao. Ví dụ §6.3: ảnh không có khuôn mặt thì `portrait` và
   * `reshape` mang chấm — KHÔNG bị tắt, vì người dùng vẫn được xem mình đã đặt những gì.
   *
   * Giá trị là câu giải thích và nó đi vào `title`; một chấm không nói lý do là một chấm vô nghĩa.
   */
  warnings?: Partial<Record<SectionId, string>>;
  /**
   * Mục nào bị TẮT, và vì sao (§3.3 · câu C.3 ⇒ (b) làm mờ + tooltip, KHÔNG ẩn hẳn).
   *
   * Sinh ra cho Blank Canvas: 6 tab cần pixel ảnh + khuôn mặt (Color/Portrait/Makeup/Reshape/LUT/
   * Background) vô nghĩa trên một canvas trống — chỉ Design (và Crop) có việc để làm. Làm MỜ chứ
   * không ẩn: ẩn hẳn làm rail NHẢY CHỖ mỗi lần đổi tài liệu, và người dùng mất mốc định vị.
   *
   * KHÁC `warnings`: cảnh báo là "vẫn bấm được, chỉ chưa có tác dụng"; disable là "bấm cũng vô
   * nghĩa nên chặn luôn". Một mục không bao giờ vừa warning vừa disabled — hai trạng thái loại nhau.
   *
   * Giá trị là câu giải thích, đi vào `title`/`aria-label`: một nút xám không lời là một nút xám
   * người dùng bấm hoài không hiểu vì sao.
   */
  disabled?: Partial<Record<SectionId, string>>;
}

export function Rail({ section = 'color', onSectionChange, warnings, disabled }: RailProps) {
  const t = useT();
  const ngan = useShellNgan();
  return (
    <nav aria-label={t('Sections')} className="studio-rail" data-short={ngan || undefined}>
      <div className="tool-index" role="tablist" aria-orientation="vertical" aria-label={t('Sections')}>
        {RAIL_SECTIONS.map((item, index) => {
          const selected = item.id === section;
          const disabledReason = disabled?.[item.id];
          const warning = disabledReason ? undefined : warnings?.[item.id];
          const title = t(item.title);
          const label = disabledReason
            ? `${title} — ${t(disabledReason)}`
            : warning
              ? `${title} — ${t(warning)}`
              : title;

          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              disabled={!!disabledReason}
              aria-label={label}
              title={disabledReason || index >= SECTIONS_WITH_DIGIT_SHORTCUT ? label : `${label} (${index + 1})`}
              className="tool-key"
              onClick={() => onSectionChange?.(item.id)}
            >
              {item.icon}
              {warning && <Ban className="tool-warning" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
