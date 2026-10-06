/**
 * BÁNH XE MÀU — một đĩa cực, đúng kiểu Lightroom / DaVinci Resolve.
 *
 * Bản trước của Color Grading là BA THANH TRƯỢT Hue / Saturation / Luminance. Ba thanh ấy đúng
 * về số nhưng sai về mô hình: hue và sat KHÔNG phải hai đại lượng độc lập, chúng là GÓC và BÁN
 * KÍNH của cùng một điểm. Người sửa ảnh nghĩ "đổ thêm chút hổ phách vào vùng tối" — đó là một cử
 * chỉ hai chiều, một cú kéo. Trên ba thanh nó thành: kéo thanh 1 tìm góc (mà chưa thấy gì vì
 * sat đang 0), rồi kéo thanh 2 mới biết mình chọn đúng chưa, rồi quay lại thanh 1 sửa. Ở đây
 * một cú kéo làm xong cả hai, và VỊ TRÍ CHẤM là bản thân câu trả lời.
 *
 * ==========================================================================================
 * HỆ TOẠ ĐỘ: GÓC = HUE, BÁN KÍNH = SAT — VÀ CHIỀU QUAY LÀ MỘT LỰA CHỌN, KHÔNG PHẢI MẶC ĐỊNH
 * ==========================================================================================
 *   hue 0°   → 3 giờ (bên phải), MÀU ĐỎ
 *   hue tăng → NGƯỢC chiều kim đồng hồ (60° vàng ở trên-phải, 120° lục ở trên-trái, 180° lam
 *              nhạt ở 9 giờ, 240° lam ở dưới-trái, 300° đỏ tía ở dưới-phải)
 *
 * Đây đúng là vòng sắc của `hsl()`, của `tonecurve.HSL_CENTERS` bên engine, và của mọi hình vẽ
 * trong sách màu: `atan2(dy, dx)` trả thẳng ra số độ, không có bảng tra, không có phép trừ nào
 * để quên. Đặt đỏ lên 12 giờ nhìn "cân" hơn nhưng mọi công thức trong file này phải cõng thêm
 * một hằng số lệch, và cái hằng số đó là chỗ hai bên (vẽ ↔ engine) lệch nhau lặng lẽ.
 *
 * ⚠ `conic-gradient` của CSS thì đo NGƯỢC LẠI: mốc 0 ở 12 giờ và chạy THEO chiều kim đồng hồ.
 * Nên chốt màu phải quy đổi: chốt ở góc conic `a` mang sắc `h = (450 − a) mod 360`.
 * Kiểm nhanh: a=90 (3 giờ) → h=0 đỏ ✓ · a=270 (9 giờ) → h=180 lam nhạt ✓ (đối diện đỏ, đúng).
 *
 * ==========================================================================================
 * VÌ SAO LÀ CSS GRADIENT CHỨ KHÔNG PHẢI CANVAS
 * ==========================================================================================
 * Một `<canvas>` vẽ vòng màu phải vẽ lại ở HAI thời điểm mà React không tự báo: khi panel đổi bề
 * rộng (Shell cho cột phải co từ 360px xuống 169px) và khi người dùng lật sáng/tối (màu tâm đĩa
 * đổi theo theme). Bỏ sót một trong hai là một đĩa mờ nhoè hoặc một tâm đĩa trắng nằm giữa panel
 * đen — và cả hai chỉ lộ ra khi nhìn bằng mắt, không phép kiểm nào bắt được. Hai gradient CSS
 * chồng nhau thì trình duyệt tự lo cả hai, và `light-dark()` lo nốt phần theme.
 *
 * ==========================================================================================
 * ĐỘ CHÍNH XÁC ĐO ĐƯỢC — VÌ SAO VẪN PHẢI CÓ BÀN PHÍM
 * ==========================================================================================
 * Đĩa rộng hết cột: panel 360px trừ `px-5` hai bên = 320px → bán kính 160px cho 100 bậc sat =
 * 1.6px/bậc, kéo tay là đủ. Nhưng cột này co được tới 169px (đo ở cửa sổ 447px) → đĩa ~129px →
 * bán kính 64px → 0.64px/bậc, tức là DƯỚI một pixel cho một bậc. Ở bề rộng đó chuột không đặt
 * nổi một con số cụ thể, nên phím mũi tên không phải "phần thêm cho trợ năng" mà là đường DUY
 * NHẤT đặt được sat = 40 chẵn. Cùng lý do với ô gõ số bên cạnh mỗi thanh trượt.
 *
 * ==========================================================================================
 * LUMINANCE KHÔNG NẰM TRÊN ĐĨA
 * ==========================================================================================
 * Mặt phẳng hue/sat đã dùng hết hai bậc tự do của nó. Nhét độ sáng vào làm bậc thứ ba thì phải
 * mượn một cử chỉ khác (bánh xe chuột, hoặc Shift+kéo) — và cả hai đều là thứ không nhìn thấy,
 * không có chỗ để hiện số, không kéo được bằng ngón tay. DaVinci đặt nó thành một thanh RIÊNG
 * ngay dưới đĩa; đây làm y vậy, và dùng lại `<Slider kind="bipolar">` của app thay vì tự vẽ:
 * thanh đó đã có sẵn phím mũi tên / Home / End / PageUp, `role="slider"`, `aria-valuetext`, và
 * bắt con trỏ khi kéo ra ngoài. Tự dựng lại nghĩa là tự làm sai một trong số đó.
 */
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { IconButton, Slider } from './ui';
import { cn } from './ui/cn';
import { RulerStrip } from './RulerStrip';
import { useT } from '../lib/i18n';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NỀN ĐĨA
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Vòng sắc, chốt mỗi 15° → 24 nêm.
 *
 * Vì sao không phải 30° (12 nêm, một nửa số ký tự): CSS nội suy hai chốt trong sRGB, tức là kẻ
 * một đoạn THẲNG giữa hai điểm nằm trên mặt cầu màu. Đoạn thẳng ấy chui vào trong, nên giữa
 * hai chốt cách nhau 30° có một vệt xỉn thấy được — rõ nhất ở quãng đỏ→vàng, chỗ mắt người nhạy
 * nhất. 15° thì độ chùng còn một phần tư (sai số của phép nội suy dây cung đi theo bình phương
 * của cung), và ở bề rộng lớn nhất (đĩa 320px) một nêm 15° chỉ dài 320·π/24 ≈ 42px cung.
 *
 * Đã thử `conic-gradient(in hsl longer hue, …)` — hai chốt là xong, trình duyệt tự đi vòng.
 * Bỏ vì `longer hue` không nói được CHIỀU đi: nó chọn cung dài hơn, và với hai chốt cùng sắc
 * thì cung dài hơn là không xác định. Chuỗi chốt tường minh thì không có chỗ để đoán.
 */
const HUE_DISC = (() => {
  const stops: string[] = [];
  for (let a = 0; a <= 360; a += 15) {
    stops.push(`hsl(${(450 - a) % 360}, 100%, 50%) ${a}deg`);
  }
  return `conic-gradient(${stops.join(', ')})`;
})();

/**
 * Màn xám phủ từ tâm ra: đó là trục SAT.
 *
 * `circle closest-side` trên một ô vuông = bán kính đúng bằng nửa cạnh, tức trùng khít mép đĩa —
 * không phải một con số phải chỉnh tay theo kích thước. Alpha chạy tuyến tính 1 → 0, nên ở bán
 * kính 50% màu là nửa xám nửa sắc: bán kính ĐỌC RA đúng bằng sat, không chỉ tỉ lệ thuận với nó.
 *
 * ⚠ Chốt cuối là CHÍNH MÀU XÁM ĐÓ với alpha 0, không phải từ khoá `transparent`. `transparent`
 * là đen-alpha-0; trình duyệt nào còn nội suy chưa nhân trước alpha sẽ kéo cả đĩa qua một quầng
 * bẩn tối. Viết lặp lại màu là cách duy nhất không phụ thuộc vào chuyện đó.
 *
 * Không dùng `var(--color-sunken)` cho tâm đĩa dù giá trị gần y hệt: cần một bản SONG SINH
 * alpha-0 của chính màu ấy, mà token là hex đặc — muốn tạo bản trong suốt phải nhờ
 * `rgb(from …)` (cú pháp màu tương đối, WebKit mới có gần đây, app này chạy trên WebView của
 * hệ điều hành nên không đảm bảo). `light-dark()` với hai chuỗi hsl là thứ đã có tiền lệ trong
 * repo (dải màu của thanh Luminance ở `ColorPanel.tsx`).
 */
const HUB = 'light-dark(hsl(0, 0%, 88%), hsl(0, 0%, 20%))';
const HUB_FADE = 'light-dark(hsla(0, 0%, 88%, 0), hsla(0, 0%, 20%, 0))';

/** Màn xám nằm TRÊN vòng sắc — lớp đầu trong `background-image` là lớp vẽ sau cùng. */
const WHEEL_PAINT = `radial-gradient(circle closest-side, ${HUB} 0%, ${HUB_FADE} 100%), ${HUE_DISC}`;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   VÒNG MẢNH KIỂU DAVINCI — đĩa tối, sắc chỉ nằm ở MÉP
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bản đầu tô cả đĩa bằng vòng sắc đầy màu. Người dùng đưa thẳng ảnh chụp DaVinci ra so: đĩa
   của họ TỐI, sắc chỉ là một vành mảnh ở mép, giữa có chữ thập và một chấm tâm. Khác biệt đó
   không phải khẩu vị: đĩa đầy màu là một mảng bão hoà 100% chiếm chỗ sáng nhất panel, kéo mắt
   khỏi chính bức ảnh — trong khi thứ nó nói ("hue nào ở hướng nào") chỉ cần cái vành là đủ.
   Colorist nhìn ẢNH khi kéo, không nhìn đĩa.

   Cấu tạo ba lớp, không cần mask CSS (WebView cũ không tin được `mask`):
       lớp 1  div nền = vòng sắc conic (chính `HUE_DISC` cũ)
       lớp 2  div `inset-[9%]` tròn, tô đĩa TỐI — che tất cả trừ một vành 9%%
       lớp 3  chữ thập hairline + chấm tâm, vẽ trong lòng đĩa tối
   Chấm điều khiển và toàn bộ xử lý kéo giữ nguyên — đây là thay áo, không thay tay. */
const RING_DISC = 'light-dark(hsl(0, 0%, 84%), hsl(0, 0%, 13%))';
const RING_DISC_HI = 'light-dark(hsl(0, 0%, 89%), hsl(0, 0%, 17%))';
const DISC_PAINT = `radial-gradient(circle closest-side, ${RING_DISC_HI} 0%, ${RING_DISC} 78%)`;
const CROSS = 'light-dark(hsla(0, 0%, 0%, 0.18), hsla(0, 0%, 100%, 0.14))';

/**
 * Dải màu của thanh Luminance: tối → sáng, và CỐ Ý không chạm hai đầu 0%/100%.
 *
 * Track chỉ dày 4px. Đầu 100% trắng nằm trên `bg-surface` (#ffffff ở theme sáng) là một đoạn
 * track tàng hình, và đầu 0% đen nằm trên #1b1b23 của theme tối cũng vậy — người dùng mất luôn
 * cảm giác thanh dài tới đâu. 28% → 86% thì cả hai đầu còn tách khỏi nền ở CẢ HAI theme, nên
 * dải này không cần `light-dark()`: nó là thang xám thật, và một thang xám đảo chiều theo theme
 * sẽ nói dối về việc bên nào là "sáng hơn".
 */
const LUM_RAMP = ['hsl(0, 0%, 28%)', 'hsl(0, 0%, 86%)'] as const;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BƯỚC NHÍCH BẰNG PHÍM
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** 1° là bậc nhỏ nhất còn ý nghĩa — dưới đó engine cũng làm tròn về cùng một phép biến đổi. */
const HUE_STEP = 1;

/** 15° = đúng một nêm của vòng sắc ở trên; sáu lần Shift+mũi tên là một phần tư vòng. */
const HUE_STEP_BIG = 15;

/** Sat và lum là thang 0..100, nên bậc lớn là 10 — giống Page Up của một `<input type=range>`. */
const SAT_STEP = 1;
const SAT_STEP_BIG = 10;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỐ HỌC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

type Wheel = { hue: number; sat: number; lum: number };

/** Hue là một VÒNG: 361° là 1°, −1° là 359°. Kẹp hai đầu sẽ dựng lên một bức tường không có thật. */
const wrapHue = (deg: number) => ((deg % 360) + 360) % 360;

/** Sat là một ĐOẠN. Kéo ra ngoài mép ⇒ kẹp về bán kính 1, không quấn vòng. */
const clamp01to100 = (v: number) => Math.max(0, Math.min(100, v));

const same = (a: Wheel, b: Wheel) => a.hue === b.hue && a.sat === b.sat && a.lum === b.lum;

/**
 * Vị trí con trỏ → (hue, sat). Trả `null` khi ô chưa có kích thước thật (nhóm vừa mở, layout
 * chưa chạy) — trả {0,0} thay cho `null` là lặng lẽ dí chấm về tâm và ghi đè giá trị của người
 * dùng bằng một tai nạn thời điểm.
 *
 * Chia riêng cho `rx` và `ry` chứ không dùng chung nửa-cạnh: `aspect-square` đảm bảo ô vuông ở
 * trạng thái nghỉ, nhưng trong một khung của phép co panel thì nó chưa vuông, và lúc đó một
 * mẫu số chung biến đường tròn thành hình bầu dục lệch tâm.
 *
 * `fallbackHue`: ở ngay tâm đĩa, `atan2` nhảy loạn theo từng pixel nhưng sat = 0 nên KHÔNG có
 * gì đổi trên ảnh. Nếu vẫn ghi cái góc ngẫu nhiên ấy vào tham số thì người dùng kéo chấm ra
 * lại sẽ nhận một màu họ chưa từng chọn. Giữ nguyên góc cũ: tâm đĩa không có góc.
 */
function polarAt(
  el: HTMLElement,
  clientX: number,
  clientY: number,
  fallbackHue: number,
): { hue: number; sat: number } | null {
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const rx = rect.width / 2;
  const ry = rect.height / 2;
  const dx = (clientX - (rect.left + rx)) / rx;
  // Trục y của màn hình hướng XUỐNG, của vòng màu hướng LÊN. Quên phép đảo này là cả bánh xe
  // lật gương: kéo lên ra màu tím thay vì màu vàng.
  const dy = (rect.top + ry - clientY) / ry;
  const sat = Math.round(clamp01to100(Math.min(1, Math.hypot(dx, dy)) * 100));
  const hue = sat === 0 ? fallbackHue : wrapHue(Math.round((Math.atan2(dy, dx) * 180) / Math.PI));
  return { hue, sat };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COMPONENT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface ColorWheelProps {
  hue: number;
  sat: number;
  lum: number;
  disabled?: boolean;
  label?: string;
  /**
   * Đường kính TỐI ĐA của đĩa, tính bằng px. Không truyền = như cũ: đĩa ăn hết bề rộng cột.
   *
   * Là TRẦN chứ không phải bề rộng cứng: Shell cho cột panel co tới ~169px (đo ở cửa sổ
   * 447px), chia ba cột là ~44px mỗi ô — một `width` cứng 96px ở đó kéo thanh cuộn ngang cho
   * cả panel. `max-width` thì bánh tự co theo ô, không cần một `ResizeObserver` nào.
   */
  size?: number;
  /**
   * Bố cục nén cho hàng ba-bánh-cạnh-nhau kiểu DaVinci: nhãn 10px + nút reset thu nhỏ ở trên,
   * thanh luminance TRẦN (không nhãn, không số) dưới đĩa, và hàng số H° S L dời xuống dưới
   * cùng — vì trong một ô ~96px thì hàng nhãn cũ (chữ 11px + số mono + nút 28px) rộng hơn
   * chính cái đĩa. Chỉ chỗ đứng của chữ đổi; kéo / phím / pointer capture / undo giữ nguyên.
   */
  compact?: boolean;
  onChange: (next: { hue: number; sat: number; lum: number }, phase: 'drag' | 'commit') => void;
  onReset?: () => void;
}

export function ColorWheel({
  hue,
  sat,
  lum,
  disabled,
  label,
  size,
  compact,
  onChange,
  onReset,
}: ColorWheelProps): React.JSX.Element {
  const t = useT();

  /*
   * GIÁ TRỊ CỤC BỘ TRONG LÚC KÉO — cùng khuôn với `useDragValue` ở `Group.tsx:203`.
   * `onChange(…, 'drag')` chỉ vẽ lại; giá trị lưu ngoài kia có thể về chậm hơn một khung, và
   * một khung chấm đứng yên trong lúc tay đang kéo là chấm nói dối.
   */
  const [draft, setDraft] = React.useState<Wheel | null>(null);
  const dragging = React.useRef(false);

  /* Giá trị từ ngoài đổi mà tay KHÔNG đặt trên đĩa (reset nhóm, undo, đổi ảnh, nạp preset)
     → bỏ bản nháp. Thiếu chỗ này thì undo bấm xong mà chấm vẫn nằm nguyên chỗ cũ. */
  React.useEffect(() => {
    if (!dragging.current) setDraft(null);
  }, [hue, sat, lum]);

  const view: Wheel = draft ?? { hue, sat, lum };

  /*
   * Giá trị lúc BẮT ĐẦU cử chỉ, để nhận ra một cú bấm không đổi gì.
   * KHÔNG so với props: trong lúc kéo, panel đã ghi giá trị 'drag' vào tham số cục bộ của nó,
   * nên props ở thời điểm nhả tay ĐÃ BẰNG giá trị mới — so với props sẽ nuốt mất mọi commit,
   * tức là kéo xong không có bước undo nào và ảnh không bao giờ render lại.
   */
  const gestureStart = React.useRef<Wheel | null>(null);

  const emit = (next: Wheel, phase: 'drag' | 'commit') => {
    if (phase === 'drag') {
      dragging.current = true;
      setDraft(next);
      onChange(next, 'drag');
      return;
    }
    const start = gestureStart.current;
    gestureStart.current = null;
    dragging.current = false;
    setDraft(null);
    /* Bấm mà không di chuyển thì KHÔNG commit — nếu không, mỗi lần bấm để lấy tiêu điểm là một
       bước undo rỗng cộng một lượt POST /preview (22–388 ms). Luật này chép từ
       `CropOverlay.tsx:475`–478, nơi nó đã được trả giá một lần rồi. */
    if (start && same(next, start)) return;
    onChange(next, 'commit');
  };

  /* ────────────────────────────────── ĐĨA: CON TRỎ ────────────────────────────────── */

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    /* `detail >= 2` là nửa sau của một cú nhấp đúp. Bỏ qua nó, để `onDoubleClick` xử lý: nếu
       vẫn nhận, chấm nhảy tới chỗ nhấp rồi mới bị kéo về tâm — người dùng thấy một cú giật
       ngay trước động tác mà họ vừa ra lệnh là "về tâm". */
    if (event.detail >= 2) return;
    const next = polarAt(event.currentTarget, event.clientX, event.clientY, view.hue);
    if (!next) return;
    /* Bắt con trỏ vào chính cái đĩa: kéo vượt mép (chuyện xảy ra mỗi lần muốn sat = 100) vẫn
       phải nhận `pointermove`, nếu không chấm dừng lại ở chỗ con trỏ rời khỏi phần tử. */
    event.currentTarget.setPointerCapture(event.pointerId);
    /* Lấy tiêu điểm ngay: bấm xong là bấm mũi tên được luôn. Bấm chuột không kích hoạt
       `:focus-visible`, nên không có vòng sáng lạ nào hiện ra vì dòng này. */
    event.currentTarget.focus();
    gestureStart.current = view;
    emit({ ...view, ...next }, 'drag');
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const next = polarAt(event.currentTarget, event.clientX, event.clientY, view.hue);
    if (!next) return;
    emit({ ...view, ...next }, 'drag');
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const next = polarAt(event.currentTarget, event.clientX, event.clientY, view.hue);
    emit(next ? { ...view, ...next } : view, 'commit');
  };

  /* ────────────────────────────────── ĐĨA: BÀN PHÍM ────────────────────────────────── */

  /**
   * Mũi tên đi theo HAI CON SỐ, không theo hướng trên màn hình: trái/phải đổi GÓC, lên/xuống
   * đổi BÁN KÍNH. Shift = bậc lớn.
   *
   * Đã thử kiểu đề-các (mũi tên đẩy chấm theo đúng hướng trên màn hình) và bỏ, vì hai lý do đo
   * được: (1) ở tâm đĩa nó suy biến — nhích sang phải 1px cho sat ≈ 0.6 và hue = 0°, tức một
   * phím bấm ghi luôn một sắc độ mà người dùng không chọn; (2) ở gần vành, một bậc theo x đổi
   * hue rất ít nhưng đổi sat cũng rất ít, nên không phím nào đi tới được "hue 210 chẵn". Kiểu
   * cực thì mỗi phím đổi ĐÚNG một trong hai con số đang hiện trên màn hình.
   *
   * Mỗi lần nhấn là một `commit` — giống hệt `CurveEditor.onKeyDown`. Nhích bằng phím là một ý
   * định rời rạc, đã xong khi phím xuống; gộp chúng lại thành một bước undo sẽ cần một bộ đếm
   * thời gian, và bộ đếm ấy hoặc nuốt mất bước cuối hoặc chia đôi một chuỗi nhích liền mạch.
   */
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === 'Home') {
      /* Đường về tâm bằng bàn phím — bản sao của cú nhấp đúp, vì người chỉ dùng phím cũng phải
         có đường về đó. */
      event.preventDefault();
      if (view.sat !== 0) emit({ ...view, sat: 0 }, 'commit');
      return;
    }
    const hueStep = event.shiftKey ? HUE_STEP_BIG : HUE_STEP;
    const satStep = event.shiftKey ? SAT_STEP_BIG : SAT_STEP;
    const dHue = event.key === 'ArrowRight' ? hueStep : event.key === 'ArrowLeft' ? -hueStep : 0;
    const dSat = event.key === 'ArrowUp' ? satStep : event.key === 'ArrowDown' ? -satStep : 0;
    if (dHue === 0 && dSat === 0) return;
    /* Chặn trình duyệt cuộn cột panel — cột phải là `overflow-y-auto`, và mũi tên xuống trên
       một phần tử có tiêu điểm sẽ cuộn nó nếu không chặn. */
    event.preventDefault();
    emit({ ...view, hue: wrapHue(view.hue + dHue), sat: clamp01to100(view.sat + dSat) }, 'commit');
  };

  /* ────────────────────────────────── HÌNH HỌC CỦA CHẤM ────────────────────────────────── */

  /*
   * Vị trí chấm tính bằng PHẦN TRĂM chứ không bằng pixel, nên nó đúng ở mọi bề rộng panel mà
   * không cần đọc kích thước ô hay đăng ký `ResizeObserver` nào.
   *
   * Đặt bằng `style` chứ không bằng class Tailwind sinh động: một chuỗi class dựng lúc chạy
   * (`left-[${x}%]`) không có trong mã nguồn lúc build, Tailwind không sinh ra nó, và nó biến
   * mất KHÔNG BÁO LỖI — không đỏ tsc, không đỏ build, chỉ có một cái chấm nằm lì ở góc.
   */
  const rad = (view.hue * Math.PI) / 180;
  const radius = Math.min(1, view.sat / 100);
  const knobLeft = 50 + Math.cos(rad) * radius * 50;
  const knobTop = 50 - Math.sin(rad) * radius * 50;

  const neutral = view.sat <= 0;
  const readout = neutral ? 'Neutral' : `${Math.round(view.hue)}° · ${Math.round(view.sat)}`;
  const name = label ?? 'Colour';
  /* Nút reset tắt khi CẢ BA đã ở mặc định — kể cả `hue`. Nhấp đúp về tâm để lại sat 0 nhưng
     GIỮ hue, và khi ấy tham số vẫn khác mặc định dù ảnh không đổi một pixel; bỏ `hue` ra khỏi
     phép so này sẽ tắt mất nút reset đúng lúc nó còn việc để làm. */
  const untouched = view.hue === 0 && view.sat === 0 && view.lum === 0;

  /* Nút reset dùng chung cho cả hai bố cục — cùng điều kiện tắt, cùng nhãn. Ở compact nó bị
     bóp về 20px bằng token có thật `control-micro`: `IconButton` không có cỡ nào dưới `sm`
     (28px), mà 28px nút cạnh nhãn "HIGHLIGHTS" (~64px chữ 10px) là vượt bề rộng một ô 96px —
     chữ sẽ truncate đúng ở cái tên dài nhất. Thêm size mới vào primitive dùng chung là việc
     của chủ `IconButton.tsx`; override bằng class thì `cn()` trọng tài được vì các token nằm
     cùng scale spacing. */
  const resetButton = onReset ? (
    <IconButton
      variant="ghost"
      size="sm"
      disabled={disabled || untouched}
      aria-label={t('Reset the {name} wheel', { name })}
      title={t('Hue, saturation and luminance back to default')}
      onClick={onReset}
      className={cn(compact && 'h-control-micro w-control-micro [&>svg]:size-3')}
    >
      <RotateCcw />
    </IconButton>
  ) : null;

  return (
    <div
      className={cn('w-full', size !== undefined && 'mx-auto')}
      /* `max-width` đặt bằng `style` vì `size` là số lúc chạy — một class dựng động
         (`max-w-[${size}px]`) không có trong mã nguồn lúc build nên Tailwind không sinh ra nó,
         cùng cái bẫy đã ghi ở chỗ vị trí chấm bên dưới. */
      style={size !== undefined ? { maxWidth: size } : undefined}
    >
      {compact ? (
        /* Nhãn CHỮ HOA nhỏ CĂN GIỮA, một mình một hàng. Nút reset dời lên GÓC ĐĨA (xem dưới) —
           ở ô 74px, nhãn "HIGHLIGHTS" (~62px chữ 10px) cộng nút 20px là cụt chữ ngay, và ảnh
           DaVinci mẫu cũng đặt ↺ ở góc trên phải của từng bánh chứ không chen cạnh nhãn. */
        <div className="mb-1 flex items-center justify-center">
          <span className="min-w-0 truncate text-label-xs text-ink-soft uppercase">{name}</span>
        </div>
      ) : (
        /* Hàng đầu: tên · số · nút về mặc định. Cùng bố cục với hàng nhãn của `<Slider>` để một
           bánh xe nằm cạnh một thanh trượt không đọc ra như hai thứ khác họ. */
        <div className="mb-2 flex h-control-sm items-center justify-between gap-2">
          <span className="min-w-0 truncate text-label text-ink-soft uppercase">{name}</span>
          <div className="flex shrink-0 items-center gap-1">
            {/* `text-mono` mang sẵn `tabular-nums`: con số này đổi 60 lần/giây trong lúc kéo, và
                chữ số tỉ lệ sẽ làm cả hàng co giật theo. */}
            <span className={cn('text-mono-sm', neutral ? 'text-ink-mute' : 'text-ink-soft')}>
              {readout}
            </span>
            {resetButton}
          </div>
        </div>
      )}

      {/* Ô bọc KHÔNG cắt nội dung: ở sat 100 chấm nằm ngay trên vành và một nửa của nó tràn ra
          ngoài đĩa. `overflow-hidden` ở đây sẽ gặm mất nửa chấm đúng lúc người dùng cần thấy
          nó nhất. */}
      <div className="relative aspect-square w-full">
        {compact && onReset ? (
          /* ↺ nổi ở góc trên phải của đĩa — đúng chỗ trong ảnh DaVinci mẫu. `z-10` để thắng
             đĩa; đĩa vẫn nhận kéo ở mọi chỗ khác vì nút chỉ chiếm đúng 20px góc. */
          <div className="absolute -top-0.5 -right-0.5 z-10">{resetButton}</div>
        ) : null}
        <div
          role="application"
          tabIndex={disabled ? -1 : 0}
          aria-label={
            (neutral
              ? t('{name} colour wheel. Neutral, at the centre.', { name })
              : t('{name} colour wheel. Hue {hue} degrees, saturation {sat} of 100.', {
                  name, hue: Math.round(view.hue), sat: Math.round(view.sat),
                })) +
            ' ' +
            t('Angle is hue, distance from the centre is saturation. Left and right arrows turn the hue, up and down change saturation, Home returns to the centre.')
          }
          title={t('Angle is hue, distance from the centre is saturation. Double-click to return to the centre.')}
          className={cn(
            // `touch-none`: không có nó, một cú kéo bằng ngón tay sẽ cuộn cột panel thay vì
            // kéo chấm. `select-none`: nhấp đúp trên một phần tử không có nó sẽ bôi đen chữ
            // ở hai bên.
            //
            // KHÔNG có viền/`ring` quanh đĩa. Vành đĩa luôn là sắc bão hoà 100%, nó tự tách
            // khỏi `bg-surface` ở cả hai theme — một hairline ở đó không thêm thông tin nào.
            // Và `ring-*` của Tailwind ghi vào `box-shadow`, đúng chỗ mà rule `:focus-visible`
            // của `index.css` đặt cái cổ áo 2px của nó: vòng ring sẽ biến mất đúng lúc phần tử
            // có tiêu điểm. Cùng lý do `Filmstrip.tsx:109` chọn `outline` thay cho `ring`.
            'absolute inset-0 touch-none rounded-full select-none',
            disabled ? 'cursor-not-allowed opacity-50' : 'cursor-crosshair',
          )}
          style={{ backgroundImage: compact ? HUE_DISC : WHEEL_PAINT }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          onDoubleClick={() => {
            if (disabled || view.sat === 0) return;
            /* Về tâm = sat 0, GIỮ NGUYÊN hue. Ở sat 0 engine không đổi một pixel nào dù hue
               bằng bao nhiêu, nên hai lựa chọn cho ra ảnh y hệt — nhưng giữ lại hue thì người
               vừa nhấp đúp để so sánh "có / không" chỉ cần kéo ra là về đúng màu họ đã mất công
               dò. Xoá luôn hue là bắt họ dò lại từ đầu để đổi lấy đúng không gì cả.
               Muốn xoá sạch cả ba thì đó là việc của `onReset`.

               Cú nhấp ĐẦU của một nhấp đúp vẫn commit vị trí nó rơi vào, nên một lần nhấp đúp
               tốn hai bước undo. Cách duy nhất để gộp là hoãn mọi commit lại ~250ms chờ xem có
               cú thứ hai không — tức là làm chậm CẢ nghìn cú kéo đơn để cứu một cú nhấp đúp.
               `CurveEditor` cũng chấp nhận đúng cái giá này. */
            emit({ ...view, sat: 0 }, 'commit');
          }}
        />

        {/* Lòng đĩa tối + chữ thập + chấm tâm — chỉ ở bố cục compact (kiểu DaVinci).
            `pointer-events-none` cho CẢ CỤM: mọi cú kéo phải rơi xuống div đĩa bên dưới, nơi
            giữ pointer capture; một lớp phủ nuốt sự kiện là bánh xe chết không dấu vết. */}
        {compact ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-[9%] rounded-full"
               style={{ backgroundImage: DISC_PAINT }}>
            <div className="absolute top-1/2 right-[6%] left-[6%] h-px" style={{ background: CROSS }} />
            <div className="absolute top-[6%] bottom-[6%] left-1/2 w-px" style={{ background: CROSS }} />
            {/* Chấm tâm hình thoi 5px — mốc "trung tính" của DaVinci. Xoay 45° từ một ô vuông:
                một ký tự ◇ sẽ đổi cỡ theo font còn cái div này thì không. */}
            <div className="absolute top-1/2 left-1/2 size-[5px] -translate-x-1/2 -translate-y-1/2 rotate-45 border"
                 style={{ borderColor: CROSS }} />
          </div>
        ) : null}

        {/* Chấm điều khiển. Trắng + viền hairline + `shadow-flat` — đúng bộ ba của núm
            `.ds-range`, và 14px cũng đúng bằng núm đó, nên hai control cạnh nhau có cùng một
            "tay nắm". Đã thử tô chấm bằng chính màu đang chọn (kiểu Lightroom): nó tan vào nền
            đĩa ngay dưới nó — chỗ duy nhất trên đĩa có đúng màu ấy chính là chỗ chấm đang đứng.
            `pointer-events-none` để mọi sự kiện rơi xuống đĩa, nơi có pointer capture. */}
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute size-3.5 rounded-full border border-hairline bg-surface shadow-flat',
            disabled && 'opacity-50',
          )}
          style={{ left: `${knobLeft}%`, top: `${knobTop}%`, transform: 'translate(-50%, -50%)' }}
        />
      </div>

      {/* Thanh Luminance: trục thứ ba, và là trục KHÔNG nằm trên mặt phẳng hue/sat.
          `mt-3` = cùng khoảng cách giữa hai hàng trong thân một nhóm (`gap-3`); compact dồn về
          `mt-2` vì thanh này phải đọc ra là "của" cái đĩa ngay trên nó, không phải một hàng
          tham số mới. Ở compact thanh TRẦN — không nhãn, không số (`Slider` tự bỏ hàng nhãn
          khi thiếu cả hai): "Luminance" ×4 là bốn lần cùng một chữ trong một hàng đã chật,
          còn con số thì hàng H° S L bên dưới lo. */}
      <div className={compact ? 'mt-2' : 'mt-3'}>
        {compact ? (
          /* Cùng MỘT thước với White Balance (`RulerStrip`, cỡ `sm`) — trước đây chỗ này là một
             bản răng cưa riêng, và hai cái thước trong cùng một tab nảy hai kiểu khác nhau là
             thứ người dùng nhận ra ngay khi so với video Photos. */
          <RulerStrip
            value={view.lum}
            lo={-100}
            hi={100}
            step={1}
            origin={0}
            size="sm"
            disabled={disabled}
            label={t('{name} luminance', { name })}
            onStart={() => {
              gestureStart.current = view;
            }}
            onDrag={(next) => emit({ ...view, lum: next }, 'drag')}
            onCommit={(next) => emit({ ...view, lum: next }, 'commit')}
          />
        ) : (
        <Slider
          kind="bipolar"
          label={'Luminance'}
          hideValue={false}
          value={view.lum}
          min={-100}
          max={100}
          ramp={LUM_RAMP}
          disabled={disabled}
          aria-label={t('{name} luminance', { name })}
          title={t('Lifts or drops this zone on its own — additive, so it can lift pure black')}
          onPointerDown={() => {
            gestureStart.current = view;
          }}
          onChange={(next) => emit({ ...view, lum: next }, 'drag')}
          onCommit={(next) => emit({ ...view, lum: next }, 'commit')}
          onDoubleClick={() => {
            if (disabled || view.lum === 0) return;
            emit({ ...view, lum: 0 }, 'commit');
          }}
        />
        )}
      </div>

      {/* Hàng số kiểu DaVinci — họ in `Y R G B` dưới mỗi bánh, model của ta là H° · S · L.
          Chỉ có ở compact: bố cục to đã hiện số trong hàng nhãn. `text-mono-sm` mang
          tabular-nums nên ba con số đổi 60 lần/giây không làm hàng co giật. Mờ đi khi bánh
          chưa đụng tới ẢNH (sat 0 và lum 0) — hue đơn độc không đổi pixel nào, cùng lập luận
          với `neutral` của hàng nhãn to. */}
      {compact ? (
        <div
          title={t('Hue° · Saturation · Luminance')}
          className={cn(
            'mt-1.5 flex items-center justify-center gap-1.5 text-mono-sm',
            neutral && view.lum === 0 ? 'text-ink-mute' : 'text-ink-soft',
          )}
        >
          <span>{Math.round(view.hue)}°</span>
          <span>{Math.round(view.sat)}</span>
          <span>{view.lum > 0 ? `+${Math.round(view.lum)}` : String(Math.round(view.lum))}</span>
        </div>
      ) : null}
    </div>
  );
}
