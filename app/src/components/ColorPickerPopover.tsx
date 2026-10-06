/**
 * BỘ CHỌN MÀU + BỘ DỰNG GRADIENT — hai control của tab Background, chung một file vì chúng dùng
 * chung toàn bộ số học màu ở nửa trên.
 *
 * Trước file này, chọn màu nền là một `<input type="color">` cộng sáu ô cố định
 * (`BackgroundPanel.tsx`). Ba thứ đo được mà cái đó KHÔNG làm nổi, và đó là lý do có file này:
 *
 *   1. `<input type="color">` mở hộp thoại của HỆ ĐIỀU HÀNH. Trên macOS đó là bảng màu Apple:
 *      nó không nằm trong cửa sổ app, không nhận theme của app, và muốn gõ một mã hex phải mở
 *      thêm một tab thứ hai bên trong nó. Cả cú chọn màu rơi ra khỏi tầm với của bàn phím app.
 *   2. Nó chỉ bắn `change` khi hộp thoại đóng, nên không có pha `drag` — không xem trước được
 *      trong lúc dò màu, mà dò màu nền CHÍNH LÀ việc phải nhìn ảnh mới biết đúng hay sai.
 *   3. Sáu ô cố định là sáu điểm trên một không gian 16.7 triệu màu. Người dùng nói thẳng:
 *      "chỉ đang có 1 số màu đơn sắc".
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NGUỒN SỰ THẬT: HEX Ở NGOÀI, HSV Ở TRONG — VÀ VÌ SAO PHẢI CÓ CẢ HAI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ô vuông SV và thanh Hue sống trong HSV; ô hex và ba ô R/G/B sống trong RGB. Hai hệ KHÔNG song
 * ánh với nhau khi H/S/B là số nguyên như Adobe và như file này:
 *
 *      360 sắc × 101 bậc S × 101 bậc V = 3 672 360 trạng thái
 *      so với                             16 777 216 màu 8-bit
 *
 * tức HSV nguyên chỉ với tới được 22% số màu. Hai hệ quả bắt buộc phải xử, không né được — cả
 * hai đều đã ĐO chứ không suy đoán:
 *
 *   • GÕ HEX PHẢI BẮN RA ĐÚNG HEX ĐÓ. Cho 200 000 màu ngẫu nhiên đi vòng hex → HSV nguyên →
 *     hex: **88% số mẫu quay về một mã KHÁC**, lệch lớn nhất 3/255. Người gõ #123456 nhận về
 *     #123457 là lỗi không ai ngờ tới và không ai tìm ra.
 *   • KÉO Ô SV PHẢI GIỮ HSV TRONG STATE. Vòng ngược HSV → hex → HSV cũng không phải phép đồng
 *     nhất: **111 748 trên 525 200 bộ (21%) có S hoặc V nhảy một bậc**. Suy lại toạ độ chấm từ
 *     hex mỗi khung hình nghĩa là cứ năm vị trí thì một vị trí chấm giật ra khỏi tay.
 *
 * Nên: `hsv` là state (toạ độ của chấm và của thanh), `value` là sự thật của màu, và một
 * `useEffect` hoà giải hai bên. Luật hoà giải chỉ có một dòng, và nó so **hex round-trip** chứ
 * không so từng con số:
 *
 *      hsvToHex(hsv) === value  ⇒  GIỮ NGUYÊN hsv
 *
 * Vì sao so kiểu ấy: hàng nghìn bộ (H,S,V) cho ra cùng một hex — cả 360 sắc ở V=0 đều là
 * #000000. So từng con số sẽ ghi đè sắc mà người dùng đã dò công phu mỗi lần họ kéo xuống đen,
 * rồi kéo ngược lên ra một màu họ chưa từng chọn. Đây đúng là hành vi "sticky hue" của
 * Photoshop, và nó nằm gọn trong `hsvFromHex(hex, giữH, giữS)`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ô VUÔNG SV VẼ BẰNG BA LỚP CSS, VÀ BA LỚP ĐÓ LÀ CÔNG THỨC HSV CHỨ KHÔNG PHẢI GẦN ĐÚNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *      lớp trên : đen alpha (1−V), dốc từ đáy lên
 *      lớp giữa : trắng alpha (1−S), dốc từ trái sang
 *      lớp đáy  : hsl(H, 100%, 50%)
 * Chồng lên nhau ra  V·((1−S)·trắng + S·sắc)  — đúng định nghĩa HSV. Đã đối chiếu chồng lớp ấy
 * với `hsvToRgb` trên 360×21×21 điểm: lệch lớn nhất **0.95/255**, tức chỉ là phép làm tròn về số
 * nguyên, không có sai lệch hệ thống nào. Chấm nằm ở đâu thì màu dưới chấm đúng bằng màu bắn ra.
 *
 * ✗ Đã cân nhắc `<canvas>` (cách mọi thư viện picker làm): phải vẽ lại ở hai thời điểm React
 *   không báo — khi cột panel co (360px → 169px, đo ở cửa sổ 447px) và khi đổi sắc nền. Bỏ sót
 *   một lần là một ô vuông nhoè hoặc sai sắc, mà không phép kiểm nào bắt được. CSS thì trình
 *   duyệt tự lo cả hai. Cùng lập luận với `ColorWheel.tsx`.
 * ✗ Từ khoá `transparent` cho hai lớp phủ: nó là ĐEN-alpha-0. Trình duyệt nào còn nội suy chưa
 *   nhân trước alpha sẽ kéo cả ô qua một quầng bẩn tối. Viết lặp lại chính màu đó với alpha 0
 *   (`rgb(255 255 255 / 0)`) là cách duy nhất không phụ thuộc chuyện đó — cùng cái bẫy đã ghi ở
 *   `ColorWheel.HUB_FADE`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ô VUÔNG THẬT SỰ VUÔNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `aspect-square`, không phải 4/3 cho đỡ cao. S và V là hai thang cùng độ dài (0..100); khung
 * 4/3 cho V thô hơn S đúng 33% mà không đổi lấy được gì. Ở cột 320px nội dung thì 1 bậc = 3.2px,
 * ở cột hẹp nhất 129px thì 1.29px — dưới ngưỡng đặt được số chẵn bằng chuột, nên sáu ô gõ số và
 * phím mũi tên không phải "phần thêm cho trợ năng" mà là đường DUY NHẤT đặt S = 40 chẵn.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * POPOVER NEO THEO BỀ RỘNG NÚT BẤM, KHÔNG PHẢI THEO BỀ RỘNG NỘI DUNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cột panel là `overflow-y-auto`, và `overflow-y: auto` với trục x `visible` tính ra thành
 * `auto` cả hai trục — nghĩa là bất cứ thứ gì thò ra khỏi bề rộng cột đều bị CẮT hoặc sinh thanh
 * cuộn ngang. Nên popover đặt `left-0 right-0`: nó rộng đúng bằng nút mở nó, không bao giờ thò
 * ra ngang. Hệ quả cho người gọi: **đặt nút mở trên một hàng chiếm trọn bề rộng**; nhét nó vào
 * một ô flex 80px thì popover cũng chỉ 80px.
 *
 * ✗ Đã cân nhắc `position: fixed` + đo toạ độ (kiểu floating-ui): đúng ở mọi bề rộng, nhưng phải
 *   nghe `scroll` của cột panel, `resize` của cửa sổ, và cả `--ui-zoom` (app đặt zoom bằng thuộc
 *   tính `zoom`, thứ mà `getBoundingClientRect` có tính nhưng `window.innerHeight` thì không).
 *   Ba nguồn sai lệch để đổi lấy vài chục pixel bề rộng.
 * Chiều DỌC thì có lật: đo một lần lúc mở, thiếu chỗ bên dưới thì thả lên trên. Đo một lần chứ
 * không nghe cuộn — nếu người dùng cuộn khi popover đang mở, nó trôi theo nút, đúng như một cái
 * neo phải làm.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG CÓ ỐNG HÚT MÀU (EYEDROPPER)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `window.EyeDropper` chưa có trong `lib.dom` của TypeScript nên phải ép kiểu `any` một chỗ, chỉ
 * Chromium có, và app này chạy trong WebView của hệ điều hành — nơi không bảo đảm gì. Một nút
 * hiện ra rồi im lặng không làm gì trên nửa số máy tệ hơn là không có nút. Muốn lấy màu từ chính
 * bức ảnh thì đó là việc của một công cụ trên canvas, không phải của cái popover này.
 */
import React from 'react';
import type { JSX } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button, SegmentedControl, Slider } from './ui';
import { cn } from './ui/cn';
import { khungCat } from './ui/khungCat';
import { useNganXep } from './ui/DialogShell';
import { useT } from '../lib/i18n';
/* SỐ HỌC MÀU — tách sang `lib/color.ts` ngày 26/08 (hàm thuần, luật repo). Thân hàm và chú
   thích đi nguyên vẹn; đầu file đó còn ghi vì sao BA hàm «cũng đổi màu» ở nơi khác KHÔNG được
   gộp vào. `clamp` vẫn cần ở đây cho phần kéo con trỏ trong bảng màu. */
import { clamp } from '../lib/clamp';
import {
  byteHex,
  hsvFromHex,
  hsvToHex,
  markerInk,
  normHex,
  parseHex,
  rgbToHex,
  withChannel,
  wrap360,
  type Hsv,
} from '../lib/color';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DẢI Ô MẪU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Dải xám trung tính, cách đều theo **L\*** chứ không cách đều theo giá trị 8-bit.
 *
 * Cách đều 8-bit (0, 26, 51, …) dồn hết một nửa số ô vào vùng sáng: từ #808080 lên #ffffff mắt
 * chỉ thấy hai bậc khác nhau, còn từ #000000 lên #333333 thì thấy bốn. L\* là thang xám ĐỀU
 * THEO CẢM NHẬN, nên mười một ô ở đây trông cách nhau bằng nhau — đó là điều kiện để chọn được
 * "nhạt hơn một bậc" bằng mắt.
 *
 * Phần thưởng đo được: L\* = 50 rơi vào Y = 0.184, tức đúng tấm xám 18% mà mọi máy đo sáng lấy
 * làm mốc — và nó ra **#777777** chẵn. Ô CHÍNH GIỮA dải này là xám trung tính của nghề ảnh,
 * không phải một con số tròn của máy tính.
 *
 * Mười một ô tính ra: 000000 · 1b1b1b · 303030 · 474747 · 5e5e5e · 777777 · 919191 · ababab ·
 * c6c6c6 · e2e2e2 · ffffff. Để ý bước ở đầu tối là 27 mức còn ở đầu sáng là 29 — gần bằng nhau,
 * trong khi cách đều 8-bit sẽ cho bước 26 ở khắp nơi mà MẮT thấy đầu tối nhảy gấp mấy lần đầu
 * sáng.
 */
const NEUTRALS: readonly string[] = (() => {
  const out: string[] = [];
  for (let L = 0; L <= 100; L += 10) {
    // L* → Y (CIE), rồi Y → sRGB có gamma. Hai công thức chuẩn, hằng số 903.3 là κ của CIE.
    const y = L > 8 ? Math.pow((L + 16) / 116, 3) : L / 903.3;
    const c = y <= 0.0031308 ? 12.92 * y : 1.055 * Math.pow(y, 1 / 2.4) - 0.055;
    const hx = byteHex(clamp(c, 0, 1) * 255);
    out.push(`#${hx}${hx}${hx}`);
  }
  return out;
})();

/**
 * Phông studio hay dùng. Tên đi kèm là tên trên cuộn giấy, vì người chụp gọi màu bằng tên đó chứ
 * không bằng mã hex — "Thunder Gray" là một thứ mua được, "#43484d" thì không.
 *
 * Hai mã cuối là chuẩn thật chứ không phải ước lượng: Rosco Chroma Key Green #00b140 và Chroma
 * Key Blue #0047bb. Ai tách nền bằng màu thì cần đúng hai con số ấy, và dò tay trên ô vuông SV
 * thì không bao giờ ra đúng.
 */
const STUDIO: ReadonlyArray<readonly [string, string]> = [
  ['#ffffff', 'Super White'],
  ['#f4f0e8', 'Bone'],
  ['#e3d9c6', 'Sand'],
  ['#cfd2d4', 'Pearl Gray'],
  ['#9a9ea3', 'Fashion Gray'],
  ['#6a7076', 'Storm Gray'],
  ['#43484d', 'Thunder Gray'],
  ['#212327', 'Charcoal'],
  ['#000000', 'Black'],
  ['#8aa6c8', 'Sky Blue'],
  ['#7b2d3b', 'Burgundy'],
  ['#2f5d6e', 'Deep Teal'],
  ['#00b140', 'Chroma Key Green'],
  ['#0047bb', 'Chroma Key Blue'],
];

/**
 * Vòng sắc của thanh Hue, chốt mỗi 15° → 25 chốt.
 *
 * Cùng lý do với `ColorWheel.HUE_DISC`: CSS nội suy hai chốt theo đường THẲNG trong sRGB, mà
 * đường thẳng giữa hai điểm trên mặt cầu màu thì chui vào trong — cách nhau 60° (6 chốt, cách
 * viết phổ biến) để lại một vệt cam xỉn thấy rõ ở quãng đỏ→vàng, đúng chỗ mắt người nhạy nhất.
 * Sai số của dây cung đi theo bình phương của cung, nên 15° còn 1/16 độ chùng của 60°.
 */
const HUE_RAMP: readonly string[] = (() => {
  const out: string[] = [];
  for (let h = 0; h <= 360; h += 15) out.push(`hsl(${h % 360}, 100%, 50%)`);
  return out;
})();

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẢNH DÙNG CHUNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Ô gõ số. Khác `SliderRow` của `Group.tsx` ở một điểm CÓ CHỦ Ý: ở đây nó là `<input>` thường
 * trực, không phải `<span role="button">` bấm-mới-thành-input.
 *
 * Lý do là số lượng. Một hàng slider có MỘT con số, và giấu nó sau một cú bấm giữ cho panel 25
 * hàng khỏi trông như một tờ khai thuế. Bộ chọn màu có BẢY ô (hex + RGB + HSB) đứng liền nhau và
 * chúng là lý do tồn tại của cả cái popover — bắt bấm từng ô trước khi gõ là bảy cú bấm thừa,
 * và nó giết luôn đường đi bằng Tab: Tab tới một `role="button"` rồi vẫn phải Enter mới gõ được.
 *
 * `onFocus` bôi đen sẵn: ô này gần như luôn được GHI ĐÈ chứ không sửa một chữ số.
 */
interface NumFieldProps {
  label: string;
  title: string;
  value: number;
  min: number;
  max: number;
  /** Sắc quấn vòng (359 + 1 = 0); mọi thang khác thì kẹp. */
  wrap?: boolean;
  disabled?: boolean;
  /** Luôn là một `commit` — gõ xong là một ý định đã trọn vẹn. */
  onSubmit: (value: number) => void;
}

function NumField({ label, title, value, min, max, wrap, disabled, onSubmit }: NumFieldProps) {
  const t = useT();
  const [draft, setDraft] = React.useState<string | null>(null);
  const id = React.useId();

  const settle = (n: number) => (wrap ? wrap360(n) : clamp(n, min, max));

  const commit = () => {
    if (draft === null) return;
    // Dấu phẩy thành dấu chấm — bàn phím tiếng Việt cho dấu phẩy ở phím thập phân.
    const parsed = Number.parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    const next = settle(Math.round(parsed));
    if (next !== value) onSubmit(next);
  };

  /* Mũi tên nhích từ con số ĐANG HIỆN (bản nháp nếu nó đọc được), không từ `value`: gõ "40" rồi
     bấm mũi tên lên mà nhảy về 61 vì `value` còn là 60 là một cú giật không giải thích được. */
  const nudge = (delta: number) => {
    const base = draft !== null ? Number.parseFloat(draft.replace(',', '.')) : value;
    const next = settle((Number.isFinite(base) ? Math.round(base) : value) + delta);
    setDraft(null);
    if (next !== value) onSubmit(next);
  };

  return (
    <div className="min-w-0">
      {/* `text-label-xs` đã là chữ hoa sẵn theo token — KHÔNG thêm `tracking-caps` lên nó. */}
      <label htmlFor={id} className="mb-1 block text-label-xs text-ink-soft uppercase">
        {t(label)}
      </label>
      <input
        id={id}
        value={draft ?? String(value)}
        title={title ? t(title) : undefined}
        disabled={disabled}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            return;
          }
          if (e.key === 'Escape') {
            setDraft(null);
            return;
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
          }
        }}
        className={cn(
          'h-control-sm w-full min-w-0 rounded-chip bg-sunken px-1 text-center text-mono text-ink',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      />
    </div>
  );
}

/**
 * Một ô màu mẫu. `aria-pressed` chứ không phải radiogroup — cùng luật với `BandSwatches` và
 * `ChipTabs`: nhóm chọn-một trong repo này không nợ người dùng phím mũi tên lăn tiêu điểm.
 *
 * Ô màu không tự nói tên nó, nên `aria-label` phải mang tên hoặc mã, nếu không trình đọc màn
 * hình chỉ đọc được "nút".
 *
 * NÓ XUẤT RA NGOÀI FILE (05/09, mục 2.10). Dải ô màu nhanh của Text Overlay bên Fast Cut trước
 * đây tự vẽ ô của nó — 20px, `rounded-full`, báo chọn bằng `ring-2` — cạnh một
 * `ColorPickerPopover` mà bên trong popover ô lại 24px, `rounded-chip`, báo chọn bằng một CHẤM.
 * Hai ô màu khác nhau cách nhau 8px trên cùng một hàng là đúng cái Đại ba gọi là «bị bóp và méo».
 * Một component, một hình, mọi chỗ. `rest` để người gọi gắn được móc gate (`data-colour-swatch`)
 * mà không phải chép lại thân hàm.
 */
export function ColorSwatch({
  hex,
  name,
  selected,
  disabled,
  onPick,
  ...rest
}: {
  hex: string;
  name: string;
  selected: boolean;
  disabled?: boolean;
  onPick: (hex: string) => void;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'style' | 'className' | 'type'>) {
  const rgb = parseHex(hex) ?? { r: 255, g: 255, b: 255 };
  return (
    <button
      {...rest}
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`${name} ${hex}`}
      title={`${name} · ${hex.toUpperCase()}`}
      onClick={() => onPick(hex)}
      /* `border-hairline` ở cả hai theme: ô trắng trên `bg-surface` sáng và ô đen trên
         `bg-surface` tối đều là hai bề mặt giáp nhau 1.00:1 — không có đường kẻ thì không ai
         biết ô rộng tới đâu. Cùng ngoại lệ mà `Button.secondary` viện ra cho hairline của nó. */
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-chip border border-hairline',
        'transition-transform hover:scale-110',
        disabled && 'pointer-events-none opacity-50',
      )}
      style={{ background: hex }}
    >
      {selected ? (
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full"
          style={{ background: markerInk(rgb) }}
        />
      ) : null}
    </button>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PHẦN 1 — BỘ CHỌN MÀU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface ColorPickerProps {
  /** Hex `#rrggbb`. Chuỗi không đọc được sẽ hiện thành trắng chứ không làm sập component. */
  value: string;
  disabled?: boolean;
  /** Tên hiện trên nút mở và trong mọi `aria-label`. Mặc định `'Color'`. */
  label?: string;
  /**
   * CHẾ ĐỘ GỌN — nút mở chỉ còn ô màu + mã hex, KHÔNG in tên (05/09, mục 1.8/2.10).
   *
   * Dùng khi control đã nằm trong một `<Field label>` hoặc một hàng inspector đã có nhãn: in tên
   * lần thứ hai ngay dưới chính nó là đúng cái «thông tin lặp» mà mục 2.7 bắt được ở bảng Clip.
   * Tên KHÔNG mất — nó chuyển vào `aria-label` và `title`, nên trình đọc màn hình và chuột rê
   * vẫn nghe/thấy đủ. Nút vẫn TRỌN DÒNG: popover neo theo bề rộng nút (xem đầu file), nên «gọn»
   * ở đây là gọn CHỮ, không phải gọn BỀ NGANG — bóp bề ngang là cách làm méo cả bảng màu.
   */
  compact?: boolean;
  onChange: (hex: string, phase: 'drag' | 'commit') => void;
}

/**
 * Chiều cao ƯỚC LƯỢNG của popover, chỉ để quyết định thả xuống hay thả lên.
 *
 * Đo bản dựng ở cột 320px: ô SV 320 + thanh hue 26 + hex 44 + hai hàng số 2×44 + hai dải ô mẫu
 * 2×28 + trước/sau 44 + khoảng cách ≈ 620px. Nhưng ô SV vuông nên con số này ĐI THEO BỀ RỘNG —
 * ở cột hẹp 129px cả popover chỉ còn ~430px. Lấy 420 làm mốc: đoán thiếu chỗ thì cùng lắm là
 * popover thò xuống dưới mép và cột `overflow-y-auto` cuộn thêm một đoạn — không mất gì, chỉ
 * thêm một cú cuộn. Đoán thừa (lật lên trên khi không cần) mới là cái khó chịu, nên mốc để
 * thấp.
 */
const POPOVER_MIN_SPACE = 420;

/*
 * MÉP TRÊN / DƯỚI THẬT SỰ CÒN CHỖ — của tổ tiên CẮT gần nhất, không phải của cửa sổ (05/09):
 * `khungCat()` — nay ở `ui/khungCat.ts` vì `PopoverAnchor` dùng chung cho chiều ngang (R-02).
 * Lời giải thích vì sao không hỏi `window` nằm ở đầu file ấy.
 */

/**
 * TRONG HỘP THOẠI, POPOVER NEO `fixed` THEO CỬA SỔ (05/09, R-06).
 *
 * Đo ở «Tài liệu mới» 1024×700: nút mở ở y≈371, thân hộp kết thúc ở 599, popover cao 673 ⇒ mọc từ
 * 377 tới 1050 — chỉ thấy ô S-V, thanh hue/hex/mẫu/OK nằm dưới mép, phải cuộn thân hộp «mù» (nút
 * mở trôi mất mới thấy đáy popover). Không hướng nào trong khung cắt đủ chỗ: dưới 228, trên ~270,
 * nên cả lật lẫn kẹp-trong-khung đều bó tay ở màn 11 inch. Figma làm đúng việc này bằng một popover
 * `fixed` kẹp theo viewport; InfoDot của app cũng đã đi đường ấy (portal + fixed + chia `--ui-zoom`).
 *
 * Ở đây KHÔNG portal: popover vẫn là con của khung bọc để `pointerdown` ra ngoài và sổ ngăn xếp giữ
 * nguyên; chỉ đổi cách NEO — `fixed`, rộng đúng bằng nút (giữ luật «rộng bằng nút mở», ô S-V vuông),
 * mở xuống dưới nút, không đủ thì ĐẨY LÊN cho vừa cửa sổ, cao hơn cửa sổ thì trần `100vh − 2×16`
 * và cuộn TRONG chính nó. `overflow-hidden` của tấm hộp không cắt được phần tử `fixed` (không tổ tiên
 * nào mang transform/filter), và popover vẫn nằm trong ngữ cảnh xếp lớp của scrim nên nổi trên
 * tấm hộp, kể cả chân hộp. Cột panel giữ lối cũ (`absolute`, cột dài ra và cuộn tới được — luật Q8).
 */
const LE_CUA_SO_PX = 16;
const KHE_NUT_PX = 6; // = `mt-1.5`, cùng khe với lối `absolute`

/** Đọc `--ui-zoom` như InfoDot: `getBoundingClientRect` trả toạ độ ĐÃ zoom, còn `fixed` tính theo px chưa zoom. */
function uiZoom(): number {
  const raw = Number.parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom'));
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

interface NeoCoDinh {
  left: number;
  width: number;
  top: number;
  maxHeight: number;
}

export function ColorPickerPopover({
  value,
  disabled,
  label,
  compact = false,
  onChange,
}: ColorPickerProps): JSX.Element {
  const t = useT();
  const name = label ?? t('Color');
  const stored = normHex(value);

  /* Toạ độ của chấm và của thanh hue. Xem ghi chú đầu file: đây là state chứ không phải suy ra
     từ `value`, vì HSV nguyên không song ánh với hex và vì sắc phải "dính" ở vùng đen/xám. */
  const [hsv, setHsv] = React.useState<Hsv>(() => hsvFromHex(stored, 0, 0));

  /* Hex vừa bắn ra, chưa thấy dội về. Nó là thứ ô hex và ba ô RGB HIỂN THỊ trong lúc kéo: nếu
     đọc thẳng `value` thì với một cha giữ giá trị chậm hơn một khung (hoặc không dội về chút
     nào, như `GradientEditor` khi nó đang giữ bản nháp của chính nó) con số hex sẽ đứng hình
     trong suốt cú kéo — một read-out nói dối. */
  const [pending, setPending] = React.useState<string | null>(null);

  const dragging = React.useRef(false);
  const gestureStart = React.useRef<Hsv | null>(null);

  /* Hoà giải: giá trị ngoài đổi mà tay KHÔNG đặt trên control (undo, reset nhóm, đổi ảnh, nạp
     preset) ⇒ nạp lại HSV. So bằng hex round-trip, không so từng số — lý do ở đầu file. */
  React.useEffect(() => {
    if (dragging.current) return;
    setPending(null);
    setHsv((prev) => {
      const target = normHex(value);
      if (hsvToHex(prev) === target) return prev;
      const next = hsvFromHex(target, prev.h, prev.s);
      // Trả `prev` khi không có gì đổi để khỏi tốn một lượt render cho một object mới y hệt.
      return next.h === prev.h && next.s === prev.s && next.v === prev.v ? prev : next;
    });
  }, [value]);

  const shownHex = pending ?? stored;
  const shownRgb = parseHex(shownHex) ?? { r: 255, g: 255, b: 255 };

  /* ─────────────────────────── BẮN GIÁ TRỊ ─────────────────────────── */

  /** Từ toạ độ HSV (ô vuông, thanh hue, ba ô H/S/B). */
  const emitHsv = (next: Hsv, phase: 'drag' | 'commit') => {
    const hex = hsvToHex(next);
    /* `setHsv` chạy TRƯỚC mọi lối thoát bên dưới, và đó là chỗ dễ làm sai nhất file này: ở V = 0
       cả 360 sắc đều ra #000000, nên một cú mũi tên đổi S ở vùng đen KHÔNG đổi hex — nhưng nó
       vẫn phải làm chấm dịch đi. Bỏ qua cả `setHsv` khi hex không đổi là dựng lên một bức tường
       vô hình ở mép dưới ô vuông. */
    setHsv(next);
    if (phase === 'drag') {
      dragging.current = true;
      setPending(hex);
      onChange(hex, 'drag');
      return;
    }
    dragging.current = false;
    /* Không có cú kéo nào trước đó (`pending === null`) mà hex vẫn bằng giá trị đang lưu ⇒ không
       có gì để ghi: bấm vào đúng chỗ núm đang đứng, hoặc gõ lại đúng con số cũ. */
    if (hex === stored && pending === null) return;
    setPending(hex);
    onChange(hex, 'commit');
  };

  /** Từ một mã hex CHÍNH XÁC (ô hex, ba ô RGB, ô màu mẫu, ô "trước"). Không đi qua HSV. */
  const emitHex = (hex: string, phase: 'drag' | 'commit') => {
    const norm = normHex(hex);
    /* Bấm lại đúng ô màu đang chọn thì KHÔNG commit: một bước undo rỗng cộng một lượt
       POST /preview (22–388 ms) cho một tấm ảnh không đổi một pixel nào. */
    if (phase === 'commit' && norm === stored && pending === null) return;
    setHsv((prev) => hsvFromHex(norm, prev.h, prev.s));
    setPending(norm);
    dragging.current = phase === 'drag';
    onChange(norm, phase);
  };

  /* ─────────────────────────── Ô VUÔNG SV ─────────────────────────── */

  /**
   * Vị trí con trỏ → (S, V). Trả `null` khi ô chưa có kích thước thật (popover vừa mở, layout
   * chưa chạy): trả {0,0} thay cho `null` là lặng lẽ ném màu về đen vì một tai nạn thời điểm.
   */
  const svAt = (el: HTMLElement, clientX: number, clientY: number): { s: number; v: number } | null => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      s: Math.round(clamp(((clientX - r.left) / r.width) * 100, 0, 100)),
      // Trục y của màn hình hướng XUỐNG, trục V hướng LÊN. Quên phép đảo là ô vuông lộn ngược:
      // kéo lên ra đen.
      v: Math.round(clamp((1 - (clientY - r.top) / r.height) * 100, 0, 100)),
    };
  };

  const svDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const at = svAt(e.currentTarget, e.clientX, e.clientY);
    if (!at) return;
    // Bắt con trỏ vào chính ô: kéo vượt mép (chuyện xảy ra mỗi lần muốn S = 100) vẫn phải nhận
    // `pointermove`, nếu không chấm dừng lại ở chỗ con trỏ rời khỏi phần tử.
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    gestureStart.current = hsv;
    emitHsv({ ...hsv, ...at }, 'drag');
  };

  const svMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const at = svAt(e.currentTarget, e.clientX, e.clientY);
    if (at) emitHsv({ ...hsv, ...at }, 'drag');
  };

  const svUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const at = svAt(e.currentTarget, e.clientX, e.clientY);
    const next = at ? { ...hsv, ...at } : hsv;
    const start = gestureStart.current;
    gestureStart.current = null;
    /* Bấm mà không di chuyển thì KHÔNG commit: mỗi lần bấm để lấy tiêu điểm sẽ là một bước undo
       rỗng cộng một lượt POST /preview (22–388 ms). Luật chép từ `CropOverlay.tsx:475`–478. */
    if (start && start.s === next.s && start.v === next.v) {
      dragging.current = false;
      setPending(null);
      return;
    }
    emitHsv(next, 'commit');
  };

  /**
   * Mũi tên đi theo HAI CON SỐ đang hiện: trái/phải là S, lên/xuống là V. Shift = 10 bậc.
   * Mỗi lần nhấn là một `commit` — nhích bằng phím là một ý định rời rạc, gộp lại thành một bước
   * undo sẽ cần một bộ đếm thời gian, và bộ đếm ấy hoặc nuốt mất bước cuối hoặc chia đôi một
   * chuỗi nhích liền mạch. Cùng lựa chọn với `ColorWheel` và `CurveEditor`.
   */
  const svKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const step = e.shiftKey ? 10 : 1;
    const ds = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    const dv = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if (ds === 0 && dv === 0) return;
    // Chặn trình duyệt cuộn cột panel — cột phải là `overflow-y-auto` và mũi tên xuống trên một
    // phần tử có tiêu điểm sẽ cuộn nó.
    e.preventDefault();
    emitHsv({ ...hsv, s: clamp(hsv.s + ds, 0, 100), v: clamp(hsv.v + dv, 0, 100) }, 'commit');
  };

  /* ─────────────────────────── ĐÓNG / MỞ ─────────────────────────── */

  const [open, setOpen] = React.useState(false);
  const [flipUp, setFlipUp] = React.useState(false);
  /** Neo `fixed` khi nút mở nằm TRONG hộp thoại (R-06) — `null` = neo `absolute` như trong panel. */
  const [coDinh, setCoDinh] = React.useState<NeoCoDinh | null>(null);
  const hopRef = React.useRef<HTMLDivElement>(null);
  /** Màu lúc MỞ popover — nửa "trước" của ô so sánh. */
  const [opened, setOpened] = React.useState(stored);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const dialogId = React.useId();

  const toggle = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    setOpened(stored);
    const r = triggerRef.current?.getBoundingClientRect();
    /* Đo MỘT lần lúc mở, và đo trong KHUNG CẮT chứ không trong cửa sổ — xem `khungCat`.
   
       LẬT LÊN CHỈ KHI BÊN TRÊN THẬT SỰ ĐỦ CHỖ, không phải khi bên trên «rộng hơn bên dưới».
       Hai hướng tràn KHÔNG đối xứng, và đó là cả lý do của vế này: tràn XUỐNG dưới mép một cột
       cuộn thì cột dài ra và cuộn tới được (ghi chú đầu file đã nhận: cùng lắm thêm một cú cuộn);
       tràn LÊN TRÊN thì theo CSS không sinh vùng cuộn nào — nó là mất hẳn. Nên khi cả hai bên
       đều thiếu, hướng ĐÚNG là hướng còn cứu được. */
    const khung = khungCat(triggerRef.current);
    const below = r ? khung.bottom - r.bottom : Number.POSITIVE_INFINITY;
    const above = r ? r.top - khung.top : 0;
    setFlipUp(below < POPOVER_MIN_SPACE && above >= POPOVER_MIN_SPACE);
    /* TRONG HỘP THOẠI thì neo `fixed` theo cửa sổ — xem khối «TRONG HỘP THOẠI…» ở trên (R-06).
       `top` tạm đặt ngay dưới nút; effect bên dưới đo chiều cao thật rồi đẩy lên cho vừa. */
    const trongHop = triggerRef.current?.closest('[role="dialog"][aria-modal="true"]') !== null;
    if (trongHop && r) {
      const zoom = uiZoom();
      setCoDinh({
        left: r.left / zoom,
        width: r.width / zoom,
        top: r.bottom / zoom + KHE_NUT_PX,
        maxHeight: Math.max(0, window.innerHeight / zoom - 2 * LE_CUA_SO_PX),
      });
    } else {
      setCoDinh(null);
    }
    setOpen(true);
  };

  /* Đo chiều cao THẬT sau khi mount rồi đẩy popover lên cho đáy nó ≤ mép dưới cửa sổ (trừ lề), đỉnh
     không vượt lề trên — như InfoDot. Chạy trước khi vẽ (layout effect) nên không nháy. */
  React.useLayoutEffect(() => {
    if (!open || !coDinh || !hopRef.current) return;
    const zoom = uiZoom();
    const cao = hopRef.current.offsetHeight;
    const topToiDa = window.innerHeight / zoom - LE_CUA_SO_PX - cao;
    const top = Math.max(LE_CUA_SO_PX, Math.min(coDinh.top, topToiDa));
    if (Math.abs(top - coDinh.top) > 0.5) setCoDinh({ ...coDinh, top });
  }, [open, coDinh]);

  /* Bấm ra ngoài thì đóng. Pha CAPTURE để một phần tử nào đó chặn nổi bọt không giữ popover mở
     mãi; `pointerdown` chứ không `click` để nó đóng ngay khi ngón tay chạm, giống mọi menu. */
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  /* Không tự đặt tiêu điểm vào popover lúc mở. Popover nằm NGAY SAU nút trong cây DOM, nên một
     phím Tab là vào tới ô SV — đủ cho "đi hết được bằng Tab" mà không cướp tiêu điểm của người
     dùng chuột. Đổi lại phải trả tiêu điểm về nút khi đóng bằng Escape, nếu không tiêu điểm rơi
     vào `<body>` và phím Tab tiếp theo quay lại đầu trang. */
  const closeToTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  /* Escape đi qua SỔ NGĂN XẾP của DialogShell (05/09, R-01). Bản cũ chặn bằng React `onKeyDown`
     + `stopPropagation` trên khung bọc — chạy SAU pha capture của vỏ hộp thoại, nên một cú Escape
     trong bảng màu của «Tài liệu mới» đóng luôn cả hộp. Vào sổ thì thẻ của popover đứng cuối, nó
     trả lời trước, vỏ im; và vì hook nghe trên `document`, tiêu điểm ở đâu cũng đóng được. */
  useNganXep(open, closeToTrigger);

  /* ─────────────────────────── DỰNG HÌNH ─────────────────────────── */

  const svPaint =
    `linear-gradient(to top, rgb(0 0 0) 0%, rgb(0 0 0 / 0) 100%),` +
    `linear-gradient(to right, rgb(255 255 255) 0%, rgb(255 255 255 / 0) 100%),` +
    `hsl(${hsv.h}, 100%, 50%)`;

  const swatchRow = (list: ReadonlyArray<readonly [string, string]>) => (
    /* `flex-wrap` chứ không `grid-cols-n` cố định: ở cột 320px là 11 ô một hàng, ở cột hẹp nhất
       129px là 4 ô — cùng một markup, không cần đo bề rộng. Một lưới cột cố định ở 129px sẽ ép
       mỗi ô còn 15px, nhỏ hơn ngưỡng bấm được. */
    <div className="flex flex-wrap gap-1">
      {list.map(([hex, title]) => (
        <ColorSwatch
          key={hex + title}
          hex={hex}
          name={title}
          selected={hex === shownHex}
          disabled={disabled}
          onPick={(h) => emitHex(h, 'commit')}
        />
      ))}
    </div>
  );

  return (
    <div ref={wrapRef} className="relative w-full">
      <Button
        ref={triggerRef}
        type="button"
        variant="secondary"
        size="md"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={toggle}
        className="w-full justify-between"
        title={`${name} — ${shownHex.toUpperCase()}`}
        aria-label={compact ? `${name} ${shownHex.toUpperCase()}` : undefined}
        icon={
          <span
            className="size-5 rounded-chip border border-hairline"
            style={{ background: shownHex }}
          />
        }
        trailing={<ChevronDown />}
      >
        <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
          {compact ? null : <span className="truncate">{name}</span>}
          <span
            className={cn('shrink-0 text-mono-sm text-ink-soft', compact && 'ml-auto')}
          >
            {shownHex.toUpperCase()}
          </span>
        </span>
      </Button>

      {open ? (
        <div
          id={dialogId}
          role="dialog"
          aria-label={t('{name} picker', { name })}
          ref={hopRef}
          className={cn(
            'z-20 flex flex-col gap-3 rounded-card border border-hairline bg-surface p-3 shadow-raised',
            coDinh
              /* Trong hộp thoại: `fixed` + cuộn trong chính nó — xem khối «TRONG HỘP THOẠI…» (R-06).
                 `overflow-y-auto` chỉ ở nhánh này: không trần mà `overflow-y-auto` là đổi
                 `overflow-x` sang `auto` theo CSS, vô cớ. */
              ? 'fixed overflow-y-auto'
              /* `left-0 right-0`: rộng đúng bằng nút, không bao giờ thò ra khỏi cột
                 `overflow-y-auto` — xem ghi chú đầu file. */
              : cn('absolute right-0 left-0', flipUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'),
          )}
          style={coDinh ? { left: coDinh.left, width: coDinh.width, top: coDinh.top, maxHeight: coDinh.maxHeight } : undefined}
        >
          {/* ── Ô VUÔNG SV ── */}
          <div className="relative aspect-square w-full">
            <div
              role="application"
              tabIndex={disabled ? -1 : 0}
              /* Máy đọc màn hình phải nói CÙNG một thứ tiếng với `title` ngay dưới (12/09): câu
                 này từng là literal tiếng Anh nằm ngay cạnh một `title` đã dịch — mắt đọc tiếng
                 Việt, VoiceOver đọc tiếng Anh. Và phải là MỘT literal, KHÔNG nối chuỗi:
                 `check-i18n-keys.ts` đọc khoá bằng regex MỘT DÒNG nên `t('a ' + 'b')` bị nó hiểu
                 là khoá «a ». Dòng dài là giá phải trả để mã và gate hiểu «khoá» giống hệt nhau. */
              aria-label={t('{name} saturation and brightness field. Saturation {s} of 100, brightness {v} of 100. Left and right arrows change saturation, up and down change brightness.', { name, s: hsv.s, v: hsv.v })}
              title={t('Left–right is saturation, up–down is brightness')}
              /* `touch-none`: không có nó một cú kéo bằng ngón tay sẽ cuộn cột panel thay vì kéo
                 chấm. `select-none`: nhấp đúp trên phần tử không có nó sẽ bôi đen chữ hai bên. */
              className={cn(
                'absolute inset-0 touch-none rounded-control select-none',
                disabled ? 'cursor-not-allowed opacity-50' : 'cursor-crosshair',
              )}
              style={{ background: svPaint }}
              onPointerDown={svDown}
              onPointerMove={svMove}
              onPointerUp={svUp}
              onPointerCancel={svUp}
              onKeyDown={svKey}
            />
            {/* Chấm KHÔNG dùng token màu: nền dưới nó là màu tuỳ ý của người dùng, nên viền trắng
                (đọc được trên vùng tối) lồng trong một viền đen mờ (đọc được trên vùng sáng) là
                cặp duy nhất sống sót ở cả bốn góc ô vuông. Cùng ngoại lệ mà `CropOverlay` viện ra
                cho `bg-black/45`. `pointer-events-none` để mọi sự kiện rơi xuống ô, nơi có
                pointer capture. */}
            <div
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2',
                'rounded-full border-2 border-white outline-1 outline-black/45',
              )}
              style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%` }}
            />
          </div>

          {/* ── THANH HUE ──
              Dùng `<Slider ramp>` của app thay vì tự vẽ một thanh 12px kiểu Photoshop: thanh đó
              đã có `role="slider"`, `aria-valuetext`, phím mũi tên / Home / End / PageUp và bắt
              con trỏ khi kéo ra ngoài. Tự dựng lại nghĩa là tự làm sai một trong số đó — cùng
              lập luận `ColorWheel` dùng cho thanh Luminance của nó.
              Sắc là một vòng nhưng thanh có hai đầu: đi từ 359 về 1 phải quét cả bề ngang. Đó là
              cái giá của mọi bộ chọn màu dạng thanh (Photoshop cũng vậy) và là lý do vẫn có ô
              gõ H bên dưới. */}
          <Slider
            value={hsv.h}
            min={0}
            max={360}
            step={1}
            ramp={HUE_RAMP}
            hideValue
            disabled={disabled}
            aria-label={t('{name} hue', { name })}
            title={t('Hue, 0 to 360 degrees')}
            onPointerDown={() => {
              dragging.current = true;
            }}
            onChange={(h) => emitHsv({ ...hsv, h: wrap360(h) }, 'drag')}
            onCommit={(h) => emitHsv({ ...hsv, h: wrap360(h) }, 'commit')}
          />

          {/* ── HEX ── */}
          <HexField hex={shownHex} disabled={disabled} onSubmit={(h) => emitHex(h, 'commit')} />

          {/* ── R / G / B ── giá trị lấy từ hex đang hiện, và ghi ra cũng là hex CHÍNH XÁC,
              không vòng qua HSV nguyên (xem ghi chú đầu file: vòng đó lệch tới 4/255). */}
          <div className="grid grid-cols-3 gap-2">
            {(['r', 'g', 'b'] as const).map((k) => (
              <NumField
                key={k}
                label={k.toUpperCase()}
                title={t('{channel} channel, 0 to 255', { channel: k.toUpperCase() })}
                value={shownRgb[k]}
                min={0}
                max={255}
                disabled={disabled}
                onSubmit={(n) => emitHex(rgbToHex(withChannel(shownRgb, k, n)), 'commit')}
              />
            ))}
          </div>

          {/* ── H / S / B ── */}
          <div className="grid grid-cols-3 gap-2">
            <NumField
              label="H"
              title={t('Hue in degrees, wraps at 360')}
              value={hsv.h}
              min={0}
              max={360}
              wrap
              disabled={disabled}
              onSubmit={(n) => emitHsv({ ...hsv, h: wrap360(n) }, 'commit')}
            />
            <NumField
              label="S"
              title={t('Saturation, 0 to 100')}
              value={hsv.s}
              min={0}
              max={100}
              disabled={disabled}
              onSubmit={(n) => emitHsv({ ...hsv, s: n }, 'commit')}
            />
            <NumField
              label="B"
              title={t('Brightness, 0 to 100')}
              value={hsv.v}
              min={0}
              max={100}
              disabled={disabled}
              onSubmit={(n) => emitHsv({ ...hsv, v: n }, 'commit')}
            />
          </div>

          <div>
            <div className="mb-1.5 text-label-xs text-ink-soft uppercase">{t('Neutrals')}</div>
            {swatchRow(NEUTRALS.map((hex, i) => [hex, `Neutral L* ${i * 10}`] as const))}
          </div>

          <div>
            <div className="mb-1.5 text-label-xs text-ink-soft uppercase">{t('Studio backdrops')}</div>
            {swatchRow(STUDIO)}
          </div>

          {/* ── TRƯỚC / SAU ──
              Hai nửa DÍNH nhau, không có khe hở. So hai màu gần nhau qua một khe 4px màu
              `bg-surface` là so qua một màu thứ ba: tương phản đồng thời kéo cả hai nửa ra xa
              nhau, và hai màu lệch 1/255 sẽ trông như lệch nhiều hơn thế. Khe hở duy nhất được
              phép là đường hairline bao ngoài cả hai. */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-label-xs text-ink-soft uppercase">{t('Before')}</span>
              <span className="text-label-xs text-ink-soft uppercase">{t('After')}</span>
            </div>
            <div className="flex h-7 w-full rounded-chip border border-hairline">
              <button
                type="button"
                disabled={disabled || opened === shownHex}
                aria-label={t('Back to {hex}', { hex: opened })}
                title={t('Back to the colour this picker opened with · {hex}', { hex: opened.toUpperCase() })}
                onClick={() => emitHex(opened, 'commit')}
                className="h-full flex-1 rounded-l-chip disabled:cursor-default"
                style={{ background: opened }}
              />
              <div
                aria-hidden="true"
                className="h-full flex-1 rounded-r-chip"
                style={{ background: shownHex }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Ô hex. Tách khỏi `NumField` vì nó không phải số: nó nhận `#abc`, `abc`, `#AABBCC`, và nó KHÔNG
 * kẹp, không nhích bằng mũi tên.
 *
 * Bản nháp giữ nguyên chuỗi người dùng gõ cho tới lúc commit — ép về `#` + chữ thường ngay từng
 * phím sẽ nhảy con trỏ về cuối ô sau mỗi ký tự, và xoá một ký tự giữa chuỗi thành việc không làm
 * nổi. Gõ sai (chưa đủ ký tự, ký tự lạ) thì Enter/blur trả ô về giá trị thật, không báo lỗi đỏ:
 * mã hex gõ dở là chuyện thường, không phải sự cố.
 */
function HexField({
  hex,
  disabled,
  onSubmit,
}: {
  hex: string;
  disabled?: boolean;
  onSubmit: (hex: string) => void;
}) {
  const t = useT();
  const [draft, setDraft] = React.useState<string | null>(null);
  const id = React.useId();

  const commit = () => {
    if (draft === null) return;
    const parsed = parseHex(draft);
    setDraft(null);
    if (parsed) {
      const next = rgbToHex(parsed);
      if (next !== hex) onSubmit(next);
    }
  };

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-label-xs text-ink-soft uppercase">
        Hex
      </label>
      <input
        id={id}
        value={draft ?? hex.toUpperCase()}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="off"
        title={t('Type 3 or 6 hex digits, with or without the #')}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
          if (e.key === 'Escape') setDraft(null);
        }}
        className={cn(
          'h-control-sm w-full rounded-chip bg-sunken px-2 text-mono text-ink',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PHẦN 2 — BỘ DỰNG GRADIENT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface GradientValue {
  kind: 'linear' | 'radial';
  from: string;
  to: string;
  /** Độ, theo quy ước ENGINE — xem `ENGINE_ANGLE` ngay dưới. */
  angle: number;
  center: [number, number];
  /** 10..200. 100 = dốc trải đúng hai điểm xa nhau nhất của khung. */
  scale: number;
}

export interface GradientEditorProps {
  value: GradientValue;
  disabled?: boolean;
  onChange: (next: GradientValue, phase: 'drag' | 'commit') => void;
}

/**
 * QUY ƯỚC GÓC — ba hệ toạ độ, và chỉ một chỗ duy nhất trong file này quy đổi.
 *
 * ENGINE (`background._gradient_t`): θ tính bằng độ, y hướng XUỐNG, hướng dốc là (cosθ, sinθ).
 *      θ = 0   → dốc chạy sang PHẢI (`from` ở mép trái)
 *      θ = 90  → dốc chạy XUỐNG    (`from` ở mép trên) ← mặc định, đúng kiểu phông studio rơi
 *                                                        dưới đèn key
 * VÒNG CHỌN GÓC ở đây: `transform: rotate(θdeg)` của CSS cũng quay THEO chiều kim đồng hồ với y
 * hướng xuống ⇒ **trùng khít quy ước engine, không cần quy đổi**. Kim của vòng chỉ đúng hướng
 * mà màu chảy.
 * `linear-gradient()` của CSS thì đo KHÁC: mốc 0 ở 12 giờ, tăng theo chiều kim đồng hồ, tức
 * hướng dốc là (sinA, −cosA). Cân hai vế: sinA = cosθ và −cosA = sinθ ⇒ **A = θ + 90**.
 *      kiểm: θ=0  → A=90  = "to right"        ✓
 *            θ=90 → A=180 = "to bottom"       ✓
 *            θ=45 → A=135 = xuống-phải        ✓
 *
 * ⚠ `BackgroundPanel.cssAngle` hiện dùng `(180 − θ)`, cho A=90 ở θ=90 — tức ô xem trước bên đó
 * vẽ dốc chạy sang phải trong khi engine vẽ dốc chạy xuống. Một trong hai sai, và ba mốc kiểm ở
 * trên nói rõ là cái nào. File này không sửa file kia (khác chủ sở hữu) nhưng cũng không chép
 * theo cái sai.
 */
const cssAngle = (engineDeg: number) => wrap360(engineDeg + 90);

/**
 * Dựng đúng chuỗi CSS cho tấm nền, khớp từng con số với `background._gradient_t`.
 *
 * LINEAR. Engine: `t = 0.5 + 0.5·spread·proj`, `spread = 100/scale`, `proj ∈ [−1, 1]` là hình
 * chiếu chuẩn hoá lên trục dốc. CSS đặt 0% và 100% của đường dốc ĐÚNG tại hai đầu hình chiếu ấy,
 * và hai định nghĩa trùng khít nhau chứ không xấp xỉ: CSS cho đường dốc dài |W·sinA| + |H·cosA|,
 * engine lấy `D = |cosθ|·nửa_rộng + |sinθ|·nửa_cao`; thay A = θ+90 (sinA = cosθ, cosA = −sinθ)
 * là hai biểu thức thành một. Nên `proj → p% = 50 + 50·proj`. Giải `t = 0` và `t = 1`:
 *      chốt `from` ở  50 − scale/2  %
 *      chốt `to`   ở  50 + scale/2  %
 * Ở scale = 200 hai chốt là −50% và 150% — **không kẹp về [0, 100]**. CSS cho phép chốt ngoài
 * dải, và chính hai con số ngoài dải ấy là thứ vẽ ra "hai đầu không bao giờ tới màu thuần" mà
 * scale > 100 nghĩa là. Kẹp lại là vẽ một tấm nền khác hẳn tấm engine sẽ xuất ra.
 *
 * RADIAL. Engine: bán kính R = (scale/100) × NỬA CẠNH DÀI của khung. Ô xem trước là hình VUÔNG,
 * nên nửa cạnh dài = 50% bề rộng ⇒ R = scale/2 phần trăm. Viết bằng `ellipse r% r%` chứ không
 * `circle`: cú pháp CSS không cho `circle` nhận phần trăm (chỉ nhận độ dài tuyệt đối), mà một
 * độ dài tuyệt đối thì phải đo bề rộng ô — đúng thứ `ResizeObserver` mà cả file này tránh. Trong
 * một ô vuông thì `ellipse r% r%` là một đường tròn thật.
 */
function gradientCss(v: GradientValue): string {
  const from = normHex(v.from);
  const to = normHex(v.to);
  if (v.kind === 'radial') {
    const r = v.scale / 2;
    const cx = clamp(v.center[0], 0, 1) * 100;
    const cy = clamp(v.center[1], 0, 1) * 100;
    return `radial-gradient(ellipse ${r}% ${r}% at ${cx.toFixed(1)}% ${cy.toFixed(1)}%, ${from} 0%, ${to} 100%)`;
  }
  return `linear-gradient(${cssAngle(v.angle)}deg, ${from} ${50 - v.scale / 2}%, ${to} ${50 + v.scale / 2}%)`;
}

const sameGradient = (a: GradientValue, b: GradientValue) =>
  a.kind === b.kind &&
  a.from === b.from &&
  a.to === b.to &&
  a.angle === b.angle &&
  a.scale === b.scale &&
  a.center[0] === b.center[0] &&
  a.center[1] === b.center[1];

const KIND_OPTIONS = [
  { value: 'linear', label: 'Linear' },
  { value: 'radial', label: 'Radial' },
] as const;

/** Bậc nhích của tâm: 1% một phím, 10% với Shift. Dưới 1% thì một phím không đổi nổi một pixel
    ở khổ xem trước 216px, tức phím bấm mà không thấy gì. */
const CENTER_STEP = 0.01;
const CENTER_STEP_BIG = 0.1;

export function GradientEditor({ value, disabled, onChange }: GradientEditorProps): JSX.Element {
  const t = useT();
  /* Cùng khuôn `useDragValue` của `Group.tsx:203`, chỉ khác là bản nháp mang cả object: một cú
     kéo trên vòng góc đổi `angle`, một cú kéo trên ô xem trước đổi `center` — hai đường nhưng
     một trạng thái, và trạng thái ấy phải đi cùng nhau vào `onChange`. */
  const [draft, setDraft] = React.useState<GradientValue | null>(null);
  const dragging = React.useRef(false);
  const gestureStart = React.useRef<GradientValue | null>(null);

  React.useEffect(() => {
    if (!dragging.current) setDraft(null);
  }, [value.kind, value.from, value.to, value.angle, value.scale, value.center]);

  const view = draft ?? value;

  const emit = (next: GradientValue, phase: 'drag' | 'commit') => {
    if (phase === 'drag') {
      /* Mốc đầu cử chỉ phải đóng đinh ở khung 'drag' ĐẦU TIÊN, không phải lúc `pointerdown` của
         riêng vòng góc — hai cú kéo ở đây bắt đầu từ CON của component (ô SV bên trong
         `ColorPickerPopover`, và `<Slider>` của Spread), nơi không có `pointerdown` nào chạy qua
         file này. Lấy `view` làm mốc lúc commit thì mốc ấy CHÍNH LÀ giá trị cuối của cú kéo
         (bản nháp đã ghi vào `view` từ khung trước), phép so luôn đúng, và không cú kéo nào
         commit được — tức kéo xong ảnh không render lại và undo không có gì để lùi. */
      if (!dragging.current) gestureStart.current = view;
      dragging.current = true;
      setDraft(next);
      onChange(next, 'drag');
      return;
    }
    const start = gestureStart.current;
    gestureStart.current = null;
    dragging.current = false;
    setDraft(null);
    /* Không đổi gì thì KHÔNG commit — một bước undo rỗng cộng một lượt /preview. Mốc so là điểm
       BẮT ĐẦU cử chỉ nếu có (cú kéo), còn không thì là giá trị đang hiện (bấm lại đúng segment
       đang chọn, gõ lại đúng con số cũ). */
    if (sameGradient(start ?? view, next)) return;
    onChange(next, 'commit');
  };

  /* ─────────────────────────── Ô XEM TRƯỚC / KÉO TÂM ─────────────────────────── */

  const centerAt = (el: HTMLElement, clientX: number, clientY: number): [number, number] | null => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    /* Làm tròn về 3 chữ số: `center` đi thẳng vào khoá cache tấm nền của engine
       (`background._gradient_spec`), và một chuỗi float 17 chữ số đổi ở chữ số cuối là một lần
       dựng lại tấm nền 44.8 MP cho một khác biệt bằng không pixel. */
    const round = (n: number) => Math.round(clamp(n, 0, 1) * 1000) / 1000;
    return [round((clientX - r.left) / r.width), round((clientY - r.top) / r.height)];
  };

  const padDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || view.kind !== 'radial') return;
    const c = centerAt(e.currentTarget, e.clientX, e.clientY);
    if (!c) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    gestureStart.current = view;
    emit({ ...view, center: c }, 'drag');
  };

  const padMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || view.kind !== 'radial') return;
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const c = centerAt(e.currentTarget, e.clientX, e.clientY);
    if (c) emit({ ...view, center: c }, 'drag');
  };

  const padUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const c = centerAt(e.currentTarget, e.clientX, e.clientY);
    emit(c ? { ...view, center: c } : view, 'commit');
  };

  const padKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || view.kind !== 'radial') return;
    const step = e.shiftKey ? CENTER_STEP_BIG : CENTER_STEP;
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
    if (dx === 0 && dy === 0) return;
    e.preventDefault();
    const round = (n: number) => Math.round(clamp(n, 0, 1) * 1000) / 1000;
    emit(
      { ...view, center: [round(view.center[0] + dx), round(view.center[1] + dy)] },
      'commit',
    );
  };

  /* ─────────────────────────── VÒNG CHỌN GÓC ─────────────────────────── */

  const angleAt = (el: HTMLElement, clientX: number, clientY: number, snap: boolean): number | null => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const dx = clientX - (r.left + r.width / 2);
    // KHÔNG đảo dấu y ở đây: engine cũng đo với y hướng xuống. Đảo là cả vòng lật gương và
    // "xuống" thành "lên" — thứ chỉ lộ ra khi nhìn tấm nền, không phép kiểm nào bắt được.
    const dy = clientY - (r.top + r.height / 2);
    // Ngay tâm vòng thì góc nhảy loạn theo từng pixel; giữ nguyên góc cũ, tâm không có góc.
    if (Math.hypot(dx, dy) < 4) return null;
    const deg = wrap360(Math.round((Math.atan2(dy, dx) * 180) / Math.PI));
    // Shift = bám lưới 15°, đúng quy ước Figma/Illustrator. 15° cũng là bước để 90/180/270 đều
    // rơi trúng lưới, tức bốn hướng chính luôn bấm được bằng tay.
    return snap ? wrap360(Math.round(deg / 15) * 15) : deg;
  };

  const dialDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    gestureStart.current = view;
    const a = angleAt(e.currentTarget, e.clientX, e.clientY, e.shiftKey);
    if (a !== null) emit({ ...view, angle: a }, 'drag');
  };

  const dialMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const a = angleAt(e.currentTarget, e.clientX, e.clientY, e.shiftKey);
    if (a !== null) emit({ ...view, angle: a }, 'drag');
  };

  const dialUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const a = angleAt(e.currentTarget, e.clientX, e.clientY, e.shiftKey);
    emit(a !== null ? { ...view, angle: a } : view, 'commit');
  };

  const dialKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const step = e.shiftKey ? 15 : 1;
    // Mũi tên đi trên TRỤC SỐ (phải/lên = tăng), không đi theo hình học của vòng — cùng quy ước
    // với `<Slider>`, `CompareSlider` và `AngleDial`.
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step
      : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step
      : 0;
    if (d === 0) return;
    e.preventDefault();
    emit({ ...view, angle: wrap360(view.angle + d) }, 'commit');
  };

  /* ─────────────────────────── DỰNG HÌNH ─────────────────────────── */

  const radial = view.kind === 'radial';
  const paint = gradientCss(view);
  const cx = clamp(view.center[0], 0, 1) * 100;
  const cy = clamp(view.center[1], 0, 1) * 100;

  return (
    <div className={cn('flex w-full flex-col gap-3', disabled && 'opacity-50')}>
      <SegmentedControl
        options={KIND_OPTIONS}
        value={view.kind}
        fullWidth
        onChange={(kind) => emit({ ...view, kind }, 'commit')}
      />

      {/* ── Ô XEM TRƯỚC ──
          Vuông, và `max-w` giữ nó không cao bằng cả màn hình ở cột 320px. Vuông là ràng buộc
          THẬT chứ không phải thẩm mỹ: bán kính radial của engine đo theo nửa cạnh DÀI, và chỉ ở
          một ô vuông thì `ellipse r% r%` của CSS mới ra đúng đường tròn ấy mà không phải nhân
          thêm một hệ số tỉ lệ khung — một hệ số nằm ở hai chỗ (class và công thức) là một hệ số
          sẽ lệch nhau vào một ngày nào đó. */}
      <div className="mx-auto w-full max-w-60">
        <div
          role={radial ? 'application' : undefined}
          tabIndex={radial && !disabled ? 0 : undefined}
          aria-label={
            radial
              ? t('Gradient centre, {x} percent across and {y} percent down. Arrow keys move it, hold shift for larger steps.', { x: Math.round(cx), y: Math.round(cy) })
              : undefined
          }
          title={radial ? t('Drag to move the centre of the gradient') : t('Gradient preview')}
          className={cn(
            'relative aspect-square w-full rounded-control border border-hairline',
            radial && !disabled && 'cursor-crosshair touch-none select-none',
          )}
          style={{ background: paint }}
          onPointerDown={padDown}
          onPointerMove={padMove}
          onPointerUp={padUp}
          onPointerCancel={padUp}
          onKeyDown={padKey}
        >
          {radial ? (
            // Cùng cặp viền trắng-lồng-đen với chấm của ô SV, và cùng lý do: nền dưới nó là màu
            // của người dùng, không phải một token nào.
            <div
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2',
                'rounded-full border-2 border-white outline-1 outline-black/45',
              )}
              style={{ left: `${cx}%`, top: `${cy}%` }}
            />
          ) : null}
        </div>
      </div>

      {/* ── HAI MÀU ──
          Xếp DỌC, không xếp ngang. Mỗi hàng phải chiếm trọn bề rộng vì popover của bộ chọn màu
          neo theo bề rộng nút mở nó (ghi chú đầu file); hai nút cạnh nhau ở cột hẹp nhất 129px
          cho mỗi popover 62px, tức một ô vuông SV 62px và sáu ô số 18px. */}
      <ColorPickerPopover
        label={t('From')}
        value={view.from}
        disabled={disabled}
        onChange={(hex, phase) => emit({ ...view, from: hex }, phase)}
      />
      <ColorPickerPopover
        label={t('To')}
        value={view.to}
        disabled={disabled}
        onChange={(hex, phase) => emit({ ...view, to: hex }, phase)}
      />

      {/* ── GÓC ── chỉ có nghĩa với linear. Vẫn HIỆN khi đang ở radial nhưng `disabled`, không bị
          gỡ khỏi cây: gỡ đi thì mỗi lần đổi kiểu là panel nhảy cao/thấp, và người đang so hai
          kiểu mất chỗ neo của mắt. Engine cũng giữ `gradient_angle` trong khoá cache ở cả hai
          kiểu vì đúng lý do đó (`_gradient_spec`). */}
      <div className={cn('flex items-end gap-3', radial && 'opacity-50')}>
        <div
          role="application"
          tabIndex={radial || disabled ? -1 : 0}
          aria-label={t('Gradient angle, {deg} degrees. 0 runs left to right, 90 runs top to bottom.', { deg: Math.round(view.angle) })}
          title={t('Drag to set the direction the gradient runs. Hold shift to snap to 15°.')}
          className={cn(
            'relative size-14 shrink-0 touch-none rounded-full border border-hairline bg-sunken select-none',
            radial || disabled ? 'cursor-not-allowed' : 'cursor-grab',
          )}
          onPointerDown={radial ? undefined : dialDown}
          onPointerMove={radial ? undefined : dialMove}
          onPointerUp={radial ? undefined : dialUp}
          onPointerCancel={radial ? undefined : dialUp}
          onKeyDown={radial ? undefined : dialKey}
        >
          {/* Kim: một đường 1px từ tâm ra, quay bằng `rotate(θ)`. CSS quay theo chiều kim đồng hồ
              với y hướng xuống — TRÙNG quy ước engine, nên không có phép quy đổi nào ở đây, và
              cũng không có chỗ nào để quên một phép quy đổi. */}
          <div
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 h-px w-1/2 origin-left bg-ink-mute"
            style={{ transform: `rotate(${view.angle}deg)` }}
          />
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2',
              'rounded-full border border-hairline bg-surface shadow-flat',
            )}
            style={{
              left: `${50 + Math.cos((view.angle * Math.PI) / 180) * 38}%`,
              top: `${50 + Math.sin((view.angle * Math.PI) / 180) * 38}%`,
            }}
          />
        </div>

        <div className="min-w-0 flex-1">
          <NumField
            label={t('Angle')}
            title={t('Degrees. 0 runs left to right, 90 runs top to bottom.')}
            value={Math.round(view.angle)}
            min={0}
            max={360}
            wrap
            disabled={disabled || radial}
            onSubmit={(n) => emit({ ...view, angle: wrap360(n) }, 'commit')}
          />
        </div>
      </div>

      {/* ── SPREAD ── dùng `<Slider>` của app: dải 10..200 khớp đúng khoá `GRADIENT_SCALE` mà
          engine kẹp (`background.py`), và 100 là mốc "trải đúng toàn khung". */}
      <Slider
        label={t('Spread')}
        value={view.scale}
        min={10}
        max={200}
        step={1}
        disabled={disabled}
        format={(v) => `${Math.round(v)}%`}
        aria-label={t('Gradient spread')}
        title={t('Below 100 the falloff is tighter and both ends saturate; above 100 it is gentler than the frame')}
        /* Đóng đinh mốc đầu cử chỉ Ở ĐÂY, không để `emit` tự làm: `emit` chỉ đặt mốc khi
           `dragging` còn `false`, mà dòng dưới đã bật nó lên trước khi khung 'drag' đầu tiên
           chạy. Thiếu dòng trên thì mốc so lúc commit chính là giá trị cuối của cú kéo và
           `sameGradient` nuốt sạch mọi commit của thanh này — kéo xong ảnh không render lại. */
        onPointerDown={() => {
          gestureStart.current = view;
          dragging.current = true;
        }}
        onChange={(v) => emit({ ...view, scale: v }, 'drag')}
        onCommit={(v) => emit({ ...view, scale: v }, 'commit')}
      />
    </div>
  );
}
