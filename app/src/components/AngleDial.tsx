/**
 * THƯỚC GÓC — ba chế độ chỉnh góc của tab Crop, kéo ngang như ứng dụng Ảnh của Apple.
 *
 * Ba nút tròn chọn CHẾ ĐỘ (nắn thẳng · phối cảnh dọc · phối cảnh ngang), một thước vạch dài kéo
 * được ở dưới, và vạch chỉ thị đóng đinh ở CHÍNH GIỮA thước.
 *
 * ============================================================================================
 * KIM ĐỨNG YÊN, THANG CHẠY — HAI LÝ DO ĐO ĐƯỢC, KHÔNG PHẢI CHUYỆN THẨM MỸ
 * ============================================================================================
 * `<input type="range">` cho núm chạy còn thang đứng yên. Ở đây ngược lại. Hai hệ quả thật:
 *
 *   1. ĐỘ PHÂN GIẢI KHÔNG CÒN PHỤ THUỘC BỀ RỘNG PANEL. Cột phải co được tới 169px
 *      (design_survey §4, đo ở cửa sổ 447px) ⇒ trừ `px-5` hai bên còn 129px nội dung. Một
 *      slider 129px trải hết dải −45…45 cho 90 / 129 = 0.70° mỗi pixel — bước `0.1°` mà
 *      `CropParams.angle` khai KHÔNG bao giờ chạm tới được bằng chuột, chỉ bằng bàn phím.
 *      Thước trượt tách đôi hai đại lượng: bề rộng quyết định NHÌN thấy bao nhiêu độ, còn
 *      `RANGE_TRAVEL_PX` quyết định kéo 1px đổi bao nhiêu độ. Panel hẹp thì thấy ít vạch hơn,
 *      chứ không mất độ chính xác nào.
 *   2. CON SỐ VÀ CHỖ MẮT ĐANG NHÌN TRÙNG NHAU. Số đọc nằm ngay trên kim, kim nằm giữa thước.
 *      Với slider, núm ở 40/45 thì read-out nằm ở mép phải panel — cách nhau cả một cột.
 *
 * ============================================================================================
 * KÉO SANG PHẢI LÀM GIÁ TRỊ GIẢM, VÀ ĐÓ LÀ CHỦ Ý
 * ============================================================================================
 * Con trỏ là `grab` / `grabbing`. Cặp con trỏ đó hứa một điều rất cụ thể: thứ dưới tay bạn là
 * THƯỚC, và nó đi theo tay. Thước có số tăng dần sang phải, nên đẩy thước sang phải kéo các số
 * NHỎ hơn vào giữa. Làm ngược lại (kéo phải = tăng) thì thước chạy ngược chiều tay và cú kéo
 * biến thành một cái slider vô hình — lúc đó `cursor-grab` là lời nói dối.
 *
 * BÀN PHÍM THÌ NGƯỢC LẠI, VÀ ĐÓ CŨNG LÀ CHỦ Ý: `ArrowRight` TĂNG. Phím mũi tên không cầm nắm
 * gì cả, nó đi trên TRỤC SỐ — cùng quy ước với `<Slider>` và `CompareSlider` (§7). Bắt phím
 * mũi tên chạy theo mô hình vật lý của tay sẽ làm nó lệch với mọi control còn lại trong app.
 *
 * ============================================================================================
 * VẠCH VẼ BẰNG GRADIENT LÁT GẠCH, KHÔNG PHẢI BẰNG NODE
 * ============================================================================================
 * Hai cách đã cân nhắc và một cách đã hỏng:
 *
 *   ✗ MỘT `<div>` MỖI VẠCH. Số vạch cần dựng phụ thuộc bề rộng khung — 129px hay 320px — nên
 *     phải đo bằng `ResizeObserver`, và mỗi lần panel co giãn là một lần dựng lại danh sách.
 *     Đổi lại chẳng được gì: thước này không ghi số lên vạch chính (129px không đủ chỗ cho
 *     "−45"), nên vạch không cần là node.
 *   ✗ `repeating-linear-gradient` + `background-position`. Hỏng ở ĐƯỜNG NỐI: `background-size`
 *     mặc định cho viên gạch rộng bằng cả phần tử, mà bề rộng phần tử gần như không bao giờ
 *     chia hết cho chu kỳ vạch — nên tại chỗ nối hai viên có một khoảng hụt, và khi kéo thì
 *     khoảng hụt đó chạy ngang qua thước như một vạch rộng gấp đôi.
 *   ✓ `linear-gradient` vẽ ĐÚNG MỘT vạch, `background-size` đặt đúng MỘT chu kỳ. Viên gạch giờ
 *     chính là chu kỳ, nên lát bao nhiêu viên cũng khít, ở mọi bề rộng, không cần đo gì.
 *
 * ============================================================================================
 * NỬA PIXEL — VÌ SAO CÓ `- 0.5px` TRONG `left` CỦA THƯỚC
 * ============================================================================================
 * Gradient vẽ vạch bắt đầu TẠI toạ độ và rộng 1px, nên tâm vạch nằm ở toạ độ + 0.5px. Kim thì
 * rộng 2px và căn giữa đúng 50%. Không bù nửa pixel đó thì mọi vạch lệch kim nửa pixel — mắt
 * không đọc ra được là "lệch", nó chỉ thấy kim hơi dày một bên khi giá trị đứng chẵn. Mốc 0
 * (`ZERO`) cũng lùi 0.5px vì lý do y hệt, để nó chồng khít lên vạch gradient của chính nó.
 *
 * ============================================================================================
 * KHÔNG CÓ NAM CHÂM Ở 0
 * ============================================================================================
 * Đã cân nhắc hút giá trị về 0 khi |value| nhỏ, kiểu detent rung của iPhone. Bỏ, vì bước của
 * `crop.angle` là 0.1° — nó tồn tại ĐÚNG để với tới 0.2° hay 0.3°, và một nam châm ±0.3° sẽ
 * nuốt sạch ba giá trị hữu ích nhất của dải. Điểm gốc được "bắt" bằng ba thứ không cướp quyền
 * điều khiển: mốc 0 vẽ đậm và cao hơn mọi vạch khác, nhấp đúp về 0, và phím `Home` về 0.
 */
import React from 'react';
import type { JSX } from 'react';
import { IconButton } from './ui';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';

export type DialMode = 'straighten' | 'vertical' | 'horizontal';

export interface AngleDialProps {
  mode: DialMode;
  onModeChange: (mode: DialMode) => void;
  /** Giá trị của chế độ ĐANG CHỌN. Ba chế độ ba trường khác nhau — cha đưa đúng cái đang mở. */
  value: number;
  min: number;
  max: number;
  step: number;
  /** Ví dụ `'°'`. Dán liền sau số, không có khoảng trắng — `+3.4°`. */
  unit?: string;
  disabled?: boolean;
  onChange: (value: number, phase: 'drag' | 'commit') => void;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÌNH HỌC CỦA THƯỚC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Cả dải `[min, max]` dài bao nhiêu pixel khi kéo. ĐÂY LÀ HẰNG SỐ QUAN TRỌNG NHẤT FILE NÀY.
 *
 * 900px cho dải nắn thẳng −45…45 (rộng 90°) ⇒ 10px mỗi độ ⇒ **1px kéo = đúng 0.1° = đúng
 * `step`**. Không có pixel chết (kéo 1px mà số không đổi) và không có giá trị nào không chạm
 * tới được bằng chuột. Con số này chọn từ `step`, không phải chọn cho "cảm giác mượt".
 *
 * Đổi lại: quét hết 90° mất 900px kéo. Chấp nhận được vì `setPointerCapture` cho kéo ra khỏi
 * panel — cú kéo dùng cả bề rộng cửa sổ chứ không phải 129px của cột phải. Và nắn đường chân
 * trời là việc của ±5°, không phải của ±45°: hạ xuống 300px để quét một lượt sẽ đổi 1px lấy
 * 0.3° và giết luôn lý do tồn tại của bước 0.1°.
 *
 * Cửa sổ nhìn thấy, tính ra từ chính con số này (dải −45…45):
 *   khung 129px (panel hẹp nhất)  → ±6.45°, 12 vạch nhỏ
 *   khung 320px (panel 360 − px-5) → ±16.00°, 32 vạch nhỏ
 */
const RANGE_TRAVEL_PX = 900;

/** Vạch nhỏ không được sát hơn 8px, nếu không thước thành một vệt xám đặc. */
const MIN_TICK_GAP_PX = 8;

/** Cứ 5 vạch nhỏ thì một vạch chính — 5 × 1° = 5° cho chế độ nắn thẳng, đúng như Apple. */
const MAJOR_EVERY = 5;

/** Thang bước "đẹp" để chọn đơn vị vạch. Chỉ 1 / 2 / 5 và bội mười của chúng đếm được bằng mắt. */
const TICK_LADDER = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100] as const;

interface RulerGeometry {
  /** Pixel trên một đơn vị giá trị. */
  pxPerUnit: number;
  /** Khoảng cách giữa hai vạch nhỏ, tính bằng ĐƠN VỊ GIÁ TRỊ. */
  minor: number;
  /** Khoảng cách giữa hai vạch chính, tính bằng ĐƠN VỊ GIÁ TRỊ. */
  major: number;
  /** Bề rộng cả dải, tính bằng pixel. */
  trackPx: number;
}

/**
 * Đơn vị vạch KHÔNG cố định theo `°` — nó suy ra từ `[min, max]` và `step`.
 *
 * Ba chế độ có thể có ba dải khác nhau (nắn thẳng ±45°, phối cảnh có thể là ±100), và một
 * thước vẽ vạch mỗi 1 đơn vị trên dải rộng 200 sẽ cho vạch cách nhau 4.5px — dày quá đọc không
 * ra. Chọn đơn vị nhỏ nhất trong thang mà vẫn thưa hơn 8px, và không bao giờ nhỏ hơn `step`
 * (một vạch mà không dừng lại được ở đó là một lời hứa suông).
 */
function rulerGeometry(min: number, max: number, step: number): RulerGeometry {
  const span = Math.max(max - min, 1e-6);
  const pxPerUnit = RANGE_TRAVEL_PX / span;
  const floor = step > 0 ? step : 0;
  const minor =
    TICK_LADDER.find((unit) => unit >= floor && unit * pxPerUnit >= MIN_TICK_GAP_PX) ?? span / 10;
  return { pxPerUnit, minor, major: minor * MAJOR_EVERY, trackPx: span * pxPerUnit };
}

/**
 * Vạch phải rơi vào BỘI SỐ CỦA ĐƠN VỊ, không phải vào mép trái của thước.
 *
 * Với `min = −45` và đơn vị 1 thì hai chuyện đó trùng nhau nên không thấy gì — pha ra 0, và đó
 * chính là lý do lỗi này dễ lọt. Đo với `[−37, 37]` bước 0.5 (12.162 px/đơn vị, vạch chính mỗi
 * 5 đơn vị): pha = 24.324px, đúng khoảng cách từ −37 tới −35. Không có pha thì vạch chính rơi
 * vào −37, −32, −27… và mốc 0 nằm chính giữa hai vạch.
 */
function tickPhasePx(min: number, unit: number, pxPerUnit: number): number {
  return (((-min % unit) + unit) % unit) * pxPerUnit;
}

/** Số chữ số thập phân cần hiển thị, đọc thẳng từ `step`. `0.1` → 1, `1` → 0, `0.25` → 2. */
function decimalsOf(step: number): number {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : Math.min(text.length - dot - 1, 4);
}

/**
 * Kẹp vào `[min, max]` rồi bắt về lưới `step` tính TỪ `min` (không phải từ 0 — với `min = −37`
 * và bước 0.5, lưới tính từ 0 sẽ không bao giờ chạm được chính −37).
 *
 * `toFixed` ở cuối để dọn rác dấu phẩy động: `-45 + 273 * 0.1` ra `-17.700000000000003`, và con
 * số đó đi thẳng vào `aria-valuenow` lẫn vào tham số gửi cho engine.
 */
function quantize(raw: number, min: number, max: number, step: number): number {
  const bounded = raw < min ? min : raw > max ? max : raw;
  if (!(step > 0)) return bounded;
  const snapped = min + Math.round((bounded - min) / step) * step;
  const clamped = snapped < min ? min : snapped > max ? max : snapped;
  return Number(clamped.toFixed(decimalsOf(step) + 2));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BA BIỂU TƯỢNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * lucide-react không có ba hình này (đã tra: `RotateCw`, `FlipHorizontal`, `Frame`, `Scan` đều
 * nói chuyện khác), nên vẽ tay. Mọi thông số theo đúng lucide để ba cái này đứng cạnh
 * `ChevronDown` / `RotateCcw` trong cùng một panel mà không lộ ra là hàng tự vẽ: viewBox 24,
 * nét 2, đầu tròn, không tô. Cỡ hiển thị do `[&>svg]:size-4` của `IconButton` đặt — KHÔNG khai
 * `width`/`height` ở đây, để lớp CSS đó còn quyền quyết định.
 */
const ICON_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

/** Nắn thẳng: vòng tròn với một gạch NGANG xuyên qua, gạch dài hơn đường kính. */
function StraightenIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M2 12h20" />
    </svg>
  );
}

/**
 * Phối cảnh DỌC: hình thang hẹp ở TRÊN, gạch DỌC ở giữa.
 *
 * Hẹp-trên chứ không hẹp-dưới, vì đó là cái mà người dùng ĐANG NHÌN THẤY khi cần nút này: ngửa
 * máy lên chụp toà nhà thì đỉnh toà nhà chụm lại. Biểu tượng vẽ TRIỆU CHỨNG, không vẽ cách chữa.
 */
function VerticalIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M7 4h10l3 16H4Z" />
      <path d="M12 4v16" />
    </svg>
  );
}

/** Phối cảnh NGANG: cùng hình thang đó nằm xuống — hẹp ở TRÁI — với gạch NGANG ở giữa. */
function HorizontalIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M4 7v10l16 3V4Z" />
      <path d="M4 12h16" />
    </svg>
  );
}

/**
 * `label` là TÊN cho trình đọc màn hình (biểu tượng không tự nói tên nó — quy ước của
 * `IconButton`), `title` là câu giải thích khi rê chuột. Cả ba trường chữ đều viết bằng TIẾNG
 * ANH vì đó là KHOÁ TRA CỨU của i18n (xem đầu `lib/i18n.ts`) — chỗ render bọc `t()`.
 *
 * `angleLabel` là tên của chính CÁI THƯỚC bên dưới, khai thành một trường riêng chứ không ghép
 * `` `${label} angle` `` lúc chạy: một khoá ghép ở thời điểm chạy thì không grep ra được, và
 * người thêm chế độ thứ tư sẽ không có gì nhắc họ rằng có một câu thứ hai cần dịch.
 */
const MODES: ReadonlyArray<{
  mode: DialMode;
  label: string;
  angleLabel: string;
  title: string;
  icon: React.ReactNode;
}> = [
  {
    mode: 'straighten',
    label: 'Straighten',
    angleLabel: 'Straighten angle',
    title: 'Level the horizon — rotates inside the frame',
    icon: <StraightenIcon />,
  },
  {
    mode: 'vertical',
    label: 'Vertical perspective',
    angleLabel: 'Vertical perspective angle',
    title: 'Pulls converging verticals upright — the tilted-up-at-a-building look',
    icon: <VerticalIcon />,
  },
  {
    mode: 'horizontal',
    label: 'Horizontal perspective',
    angleLabel: 'Horizontal perspective angle',
    title: 'Squares up a wall shot from off to one side',
    icon: <HorizontalIcon />,
  },
];

/**
 * Hai đầu thước mờ dần thay vì cụt ngang.
 *
 * Không phải trang trí: mép cụt trông y hệt "hết dải rồi", mà thước thì còn chạy tiếp — trừ khi
 * đã chạm `min`/`max`, lúc đó vạch THẬT SỰ hết và khoảng trống ở mép nói đúng điều đó. Cùng một
 * hiệu ứng phải nói được cả hai chuyện, nên nó phải là mờ dần chứ không phải cắt.
 *
 * Đặt trên lớp CHỨA VẠCH, không đặt trên khung ngoài — kim ở giữa và nền `sunken` phải giữ
 * nguyên độ đậm, và một `mask` trên khung ngoài sẽ ăn cả hai.
 */
const EDGE_FADE: React.CSSProperties = {
  WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent)',
  maskImage: 'linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent)',
};

/** Một vạch 1px ở mép trái viên gạch. Chiều rộng viên gạch (`backgroundSize`) mới là chu kỳ. */
const TICK_IMAGE = 'linear-gradient(90deg, currentColor 0 1px, transparent 1px)';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COMPONENT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export function AngleDial({
  mode,
  onModeChange,
  value,
  min,
  max,
  step,
  unit = '',
  disabled = false,
  onChange,
}: AngleDialProps): JSX.Element {
  const t = useT();

  /**
   * Bản sao thứ ba của `useDragValue` (bản gốc `Group.tsx:203`, bản sao `ColorPanel.tsx:657`).
   *
   * Chép chứ không import vì hai lý do: `useDragValue` không nằm trong danh sách export của
   * `Group.tsx`, và một component ở `components/` mà import từ `components/panels/` là ngược
   * chiều phụ thuộc. Ý nghĩa giữ nguyên: trong lúc tay còn đặt trên thước thì tin giá trị cục
   * bộ (60 khung/giây, `/preview` mất 22–388ms — chờ cha trả lời là thước giật); tay nhả ra mà
   * giá trị từ ngoài đổi (undo, đổi ảnh, nạp preset, ĐỔI CHẾ ĐỘ) thì bỏ giá trị cục bộ, nếu
   * không thước sẽ đứng yên ở số cũ và nói dối.
   */
  const [local, setLocal] = React.useState<number | null>(null);

  /**
   * MỘT phiên tương tác dùng chung cho chuột và bàn phím, giữ trong ref vì nó đổi giữa chừng một
   * trình xử lý sự kiện và không được phép gây render. Hai trường, hai lý do rất cụ thể:
   *
   *   `base` — giá trị TRƯỚC khi phiên bắt đầu, và nó quyết định có sinh bước undo hay không.
   *            Không được thay bằng `value`: sau vài lượt `drag` thì `value` cha gửi xuống đã
   *            bằng giá trị hiện tại, nên phép so "khác giá trị cũ không" luôn sai và bước undo
   *            biến mất sạch. Đây là lỗi dễ mắc nhất của mô hình hai pha.
   *   `live` — giá trị mới nhất đã bắn ra. `pointerup` đọc từ đây chứ không đọc `shown` của lượt
   *            render, để nó không phụ thuộc vào việc React đã kịp flush `setLocal` của
   *            `pointermove` cuối cùng hay chưa — `pointermove` là sự kiện liên tục, React gộp
   *            chúng lại, nên "lượt render mới nhất" và "cú move mới nhất" không phải một.
   */
  const session = React.useRef<{
    kind: 'pointer' | 'key';
    originX: number;
    base: number;
    live: number;
  } | null>(null);

  /** Chỉ để đổi con trỏ `grab` → `grabbing`. Ref không gây render nên nó không làm được việc này. */
  const [active, setActive] = React.useState(false);

  /* Giá trị từ ngoài đổi mà không ai đang tương tác (undo, đổi ảnh, nạp preset, ĐỔI CHẾ ĐỘ) → bỏ
     giá trị cục bộ. Không có nhánh này thì sau khi đổi chế độ, thước vẫn chỉ số của chế độ trước. */
  React.useEffect(() => {
    if (!session.current) setLocal(null);
  }, [value, mode]);

  const shown = local ?? value;
  const { pxPerUnit, minor, major, trackPx } = React.useMemo(
    () => rulerGeometry(min, max, step),
    [min, max, step],
  );

  const dec = decimalsOf(step);
  /* Cùng cách viết với `format` của hàng `crop.angle` trong `CropPanel.tsx:105` — dấu cộng hiện
     rõ, vì một dải hai chiều mà chỉ hiện dấu trừ thì "3.4" trông như một đại lượng một chiều. */
  const readout = `${shown > 0 ? '+' : ''}${shown.toFixed(dec)}${unit}`;

  const snap = React.useCallback((raw: number) => quantize(raw, min, max, step), [min, max, step]);

  /** Đóng phiên: trả `local` về cho `value` của cha, và commit ĐÚNG MỘT LẦN nếu có gì đổi. */
  const closeSession = React.useCallback(() => {
    const live = session.current;
    session.current = null;
    setActive(false);
    setLocal(null);
    if (live && live.live !== live.base) onChange(live.live, 'commit');
  }, [onChange]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || session.current) return;
    // Chặn mặc định để cú kéo không biến thành bôi đen chữ hay kéo-thả của trình duyệt.
    event.preventDefault();
    /* Không cần `stopPropagation` như `CompareSlider.tsx:103` — thước này sống trong cột panel
       bên phải, không nằm trong lớp pan của Viewer, nên không có ai tranh pointer capture. */
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    session.current = { kind: 'pointer', originX: event.clientX, base: shown, live: shown };
    setActive(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const live = session.current;
    if (!live || live.kind !== 'pointer') return;
    /* TRỪ, không phải cộng: thước đi theo tay (xem đầu file). Kéo phải ⇒ số nhỏ vào giữa.
       Tính từ `originX`/`base` của cả phiên chứ không cộng dồn từng khung — cộng dồn thì mỗi
       lần `snap` làm tròn lại bỏ đi phần dư, và kéo chậm 200px sẽ đi được ít hơn kéo nhanh. */
    const next = snap(live.base - (event.clientX - live.originX) / pxPerUnit);
    if (next === live.live) return;
    live.live = next;
    setLocal(next);
    onChange(next, 'drag');
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (session.current?.kind !== 'pointer') return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    /* Luật của `CropOverlay.tsx:475`–478, siết thêm một bậc: ở đó là "bấm mà không di chuyển thì
       không commit", ở đây (trong `closeSession`) là "kết thúc ở đúng chỗ xuất phát thì không
       commit". Kéo đi 5° rồi kéo về đúng chỗ cũ cũng không sinh bước undo — không có gì để hoàn
       tác. Không có luật này thì mỗi cú bấm lấy tiêu điểm là một bước undo rỗng. */
    closeSession();
  };

  /**
   * Bàn phím bắn `drag` lúc nhấn và `commit` lúc NHẢ, y như `Slider` (`onCommit` của nó ra từ
   * `onKeyUp`, không phải từ `change`). Giữ mũi tên cho auto-repeat 20 lần ⇒ 20 lượt vẽ lại
   * nhưng vẫn chỉ MỘT bước undo.
   *
   * `Home` là ngoại lệ: một cú nhảy dứt khoát, không có "trong lúc nhấn" để mà vẽ, nên commit
   * thẳng. Và `Home` ở đây về **0**, không về `min` như quy ước bảng tính — trên một dải hai
   * chiều thì điểm gốc là thứ người ta muốn quay lại, còn −45° thì không ai muốn.
   */
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // Đang kéo chuột mà gõ phím thì bỏ qua: hai nguồn cùng ghi vào một phiên sẽ làm `base` lệch.
    if (disabled || session.current?.kind === 'pointer') return;
    const nudge = event.shiftKey ? step * 10 : step;
    const from = session.current?.live ?? value;
    let raw: number;

    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        raw = from - nudge;
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        raw = from + nudge;
        break;
      case 'Home':
        raw = 0;
        break;
      default:
        // Chỉ nuốt phím khi thật sự xử lý, để Tab và phím tắt toàn cục (§7) đi qua nguyên vẹn.
        return;
    }

    event.preventDefault();
    const next = snap(raw);

    if (event.key === 'Home') {
      const base = session.current?.base ?? value;
      session.current = null;
      setLocal(null);
      if (next !== base) onChange(next, 'commit');
      return;
    }

    if (next === from) return;
    if (session.current) {
      session.current.live = next;
    } else {
      session.current = { kind: 'key', originX: 0, base: value, live: next };
    }
    setLocal(next);
    onChange(next, 'drag');
  };

  const handleKeyUp = () => {
    if (session.current?.kind !== 'key') return;
    closeSession();
  };

  const handleDoubleClick = () => {
    if (disabled) return;
    /* Nhấp đúp về 0 — `snap` kẹp lại phòng khi một chế độ có dải không chứa 0. Cùng đường về
       nhanh với `onDoubleClick` của mọi `<Slider>` trong app (design_survey §4).
       So với `value` chứ không với một `base` nào cả, và điều đó ĐÚNG ở đây: hai cú bấm của một
       cú nhấp đúp không di chuyển pixel nào, nên hai phiên chuột đã đóng mà không commit gì, và
       `value` lúc này vẫn nguyên là giá trị trước khi chạm vào thước. */
    const home = snap(0);
    session.current = null;
    setActive(false);
    setLocal(null);
    if (home !== value) onChange(home, 'commit');
  };

  /* Vị trí mép trái của dải vạch. `- 0.5px` là bù nửa pixel đã giải thích ở đầu file. */
  const trackLeft = `calc(50% - ${(shown - min) * pxPerUnit}px - 0.5px)`;
  const zeroInRange = min <= 0 && max >= 0;

  /* Tên của thước cho trình đọc màn hình. `?? 'Angle'` là chốt kiểu chứ không phải một nhánh
     thật: `DialMode` chỉ có ba giá trị và cả ba đều có mặt trong `MODES`. */
  const angleLabel = t(MODES.find((entry) => entry.mode === mode)?.angleLabel ?? 'Angle');

  return (
    <div className="flex flex-col gap-3">
      {/* Nhóm chọn-một dùng `aria-pressed`, KHÔNG dùng radiogroup — quy ước §4 của design_survey:
          radiogroup nợ người dùng phím mũi tên lăn tiêu điểm, mà mũi tên ở đây đã thuộc về thước. */}
      <div role="group" aria-label={t('Angle mode')} className="flex items-center justify-center gap-1.5">
        {MODES.map((entry) => {
          const selected = entry.mode === mode;
          return (
            <IconButton
              key={entry.mode}
              // `IconButton` không tự đặt `type` (ghi chú của `Button.tsx`), và một <button> không
              // type trong <form> là nút submit.
              type="button"
              aria-label={t(entry.label)}
              aria-pressed={selected}
              title={t(entry.title)}
              disabled={disabled}
              onClick={() => onModeChange(entry.mode)}
              className={cn(
                // Đang chọn = `bg-brand-tint text-brand-ink`, đúng cặp mà `Chip tone="blue"` dùng
                // (`Chip.tsx:56`) và `ChipTabs` gọi cho tab đang mở. Hai `hover:` viết đè lên
                // `hover:bg-sunken` / `hover:text-ink` của variant ghost — cùng nhóm twMerge nên
                // lệnh sau thắng, chứ không phải hai lệnh đua nhau.
                selected && 'bg-brand-tint text-brand-ink hover:bg-brand-tint hover:text-brand-ink',
              )}
            >
              {entry.icon}
            </IconButton>
          );
        })}
      </div>

      <div className={cn('flex flex-col gap-1.5', disabled && 'opacity-50')}>
        {/* Số nằm CHÍNH GIỮA, ngay trên kim — không phải nhãn-trái/số-phải như hàng slider, vì ở
            đây điểm đọc là tâm thước. `text-mono` cho `tabular-nums`: không có nó thì bề rộng
            chuỗi đổi theo chữ số và con số rung ngang trong lúc kéo. */}
        <div className="text-center text-mono text-ink">{readout}</div>

        <div
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={angleLabel}
          aria-orientation="horizontal"
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={shown}
          aria-valuetext={readout}
          aria-disabled={disabled || undefined}
          title={t('Drag the scale — the marker stays put. Double-click to level.')}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onDoubleClick={handleDoubleClick}
          className={cn(
            // Cùng nền và cùng bán kính với track của `SegmentedControl` — đây cũng là một rãnh
            // chứa thứ chạy được, nên nó phải đọc ra là control chứ không phải hình minh hoạ.
            'relative h-control-lg overflow-hidden rounded-control bg-sunken',
            'touch-none select-none',
            disabled ? 'cursor-default' : active ? 'cursor-grabbing' : 'cursor-grab',
          )}
        >
          {/* Không cần `overflow-hidden` ở lớp này — khung ngoài đã cắt, và cắt hai lần cùng một
              hộp chỉ làm người đọc sau tưởng có hai lý do khác nhau. */}
          <div className="absolute inset-0" style={EDGE_FADE} aria-hidden="true">
            <div className="absolute inset-y-0" style={{ left: trackLeft, width: `${trackPx}px` }}>
              {/* Vạch nhỏ: thấp (8px) và `ink-mute`. */}
              <div
                className="absolute top-1/2 h-2 w-full -translate-y-1/2 text-ink-mute"
                style={{
                  backgroundImage: TICK_IMAGE,
                  backgroundSize: `${minor * pxPerUnit}px 100%`,
                  backgroundRepeat: 'repeat-x',
                  backgroundPositionX: `${tickPhasePx(min, minor, pxPerUnit)}px`,
                }}
              />
              {/* Vạch chính: cao gấp đôi (16px) và `ink-soft` — đậm hơn `ink-mute` ở theme sáng
                  (#475467 vs #98a2b3) VÀ sáng hơn ở theme tối (#98a2b3 vs #667085). Cùng một cặp
                  token nói đúng "nổi hơn" ở cả hai chiều, đó là lý do chọn cặp này chứ không
                  phải một cặp xám tự chế. Vẽ SAU vạch nhỏ nên nó phủ lên chỗ hai bên trùng nhau. */}
              <div
                className="absolute top-1/2 h-4 w-full -translate-y-1/2 text-ink-soft"
                style={{
                  backgroundImage: TICK_IMAGE,
                  backgroundSize: `${major * pxPerUnit}px 100%`,
                  backgroundRepeat: 'repeat-x',
                  backgroundPositionX: `${tickPhasePx(min, major, pxPerUnit)}px`,
                }}
              />
              {/* Mốc 0: cao nhất (20px), rộng 2px, `bg-ink` đậm nhất bảng. Là node riêng chứ không
                  phải một lớp gradient nữa vì nó xuất hiện ĐÚNG MỘT LẦN — một gradient chu kỳ
                  bằng cả dải sẽ vẽ thêm một mốc giả ở mép. */}
              {zeroInRange ? (
                <div
                  className="absolute top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-ink"
                  style={{ left: `calc(${(0 - min) * pxPerUnit}px - 0.5px)` }}
                />
              ) : null}
            </div>
          </div>

          {/* KIM. `bg-brand` chứ không phải vàng như Apple: bảng token của repo không có màu nhấn
              vàng nào (design_survey §1.1 — không có `--color-accent*`), và `warn-ink` (#b54708 /
              #fdb022) là màu CẢNH BÁO, mượn nó sẽ nói với người dùng rằng chỉnh góc là chuyện có
              rủi ro. `brand` là màu "chỗ đang tương tác" của cả app.
              Cao hết 40px, đè lên cả mốc 0, nên khi giá trị đúng 0 thì kim vẫn là thứ nhìn thấy. */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-brand"
          />
        </div>
      </div>
    </div>
  );
}
