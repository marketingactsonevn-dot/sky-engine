/**
 * THƯỚC RĂNG CƯA KIỂU APPLE PHOTOS — bản vẽ TỪNG VẠCH, dùng chung cho White Balance và
 * Color Grading (thanh luminance dưới bánh xe, Blending/Balance).
 *
 * ==========================================================================================
 * VÌ SAO TỪNG VẠCH LÀ MỘT PHẦN TỬ DOM, KHÔNG PHẢI MỘT GRADIENT LẶP
 * ==========================================================================================
 * Bản đầu vẽ vạch bằng `repeating-gradient` — một lớp, rẻ, nhưng nó chết ở đúng hai điểm mà
 * người dùng chỉ ra khi so với video Photos của Apple:
 *
 *   1. "Màu bị chìm quá" — ramp phủ qua mặt nạ vạch với opacity 45% là một lớp VÁNG màu, không
 *      phải những CỘT màu. Muốn vạch Temp bên trái XANH RÕ, bên phải HỔ PHÁCH RÕ thì mỗi vạch
 *      phải tự mang màu của giá trị nó đại diện — tức phải là một phần tử có màu riêng.
 *   2. "Các thanh không NẢY LÊN theo động tác kéo" — soi từng khung video: trong lúc kéo, các
 *      vạch QUANH KIM vươn cao hẳn rồi thoải dần ra hai phía, như mặt nước dâng quanh ngón tay;
 *      thả tay thì hạ về đều. Một gradient lặp có ĐÚNG MỘT chiều cao cho mọi vạch — hiệu ứng
 *      này không thể vẽ bằng nó, dù chỉnh bao nhiêu lớp.
 *
 * Giá của DOM-per-tick: ~45 phần tử một thước, đổi style mỗi khung khi kéo. Đo bằng mắt trên
 * máy 10 nhân: mượt tuyệt đối; và thước chỉ tồn tại ở hai nhóm, không phải cả app.
 *
 * ==========================================================================================
 * MÀU THEO GIÁ TRỊ, KHÔNG THEO VỊ TRÍ MÀN HÌNH
 * ==========================================================================================
 * Mỗi vạch tô bằng trò gradient-cửa-sổ: nền vạch = CHÍNH gradient ramp, `background-size` căng
 * bằng CẢ dải giá trị, `background-position` dịch tới đúng giá trị của vạch. Trình duyệt tự
 * "lấy mẫu" màu — nên chuỗi ramp dùng được cả `light-dark()` mà JS không phải parse màu.
 * Nhờ neo theo GIÁ TRỊ, vạch của Temp = −80 luôn xanh dù nó đang trôi tới đâu trên màn.
 *
 * ==========================================================================================
 * BA MẢNH VẬT LÝ — cùng bộ số với `AngleDial` ở tab Crop
 * ==========================================================================================
 *   quán tính   hất-thả: vận tốc EMA 0.25, decay 0.93/khung, dừng thì hít về gốc trong 0.6 vạch
 *   cao su      kéo quá mép: mỗi px thêm chỉ ăn 0.35px, trần 16px — thuần thị giác, giá trị
 *               tham số đã kẹp cứng nên undo/engine không bao giờ thấy số ngoài dải
 *   lò xo       thả/đập mép: stiffness 0.25 · damping 0.72 — vọt lố một nhịp nhỏ rồi đứng
 */
import React from 'react';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';

const EDGE_FADE = {
  maskImage: 'linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent)',
  WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent)',
} as const;

const LADDER = [1, 2, 5, 10, 20, 50, 100] as const;

export interface RulerStripProps {
  value: number;
  lo: number;
  hi: number;
  step: number;
  /** Giá trị mặc định — chấm gốc đứng ở đây, nhấp đúp/Home quay về đây. */
  origin: number;
  /**
   * Mốc bắt đầu của DẢI TÔ, tách khỏi `origin`. Bỏ trống = tô từ `origin` (hành vi cũ của mọi
   * thước hai cực: Temp/Tint tô từ 0 ra hai phía).
   *
   * Exists because a ONE-WAY 0..100 axis needs two different anchors: double-click returns to the
   * default (LUT: 50), but the eye reads "how much is applied" from 0. With a single shared anchor
   * the fill is empty at the default and every drag — up or down — makes it LONGER: two opposite
   * directions produce the same motion, which reads as inverted UX (seen on the LUT tab).
   */
  fillFrom?: number;
  disabled?: boolean;
  label: string;
  title?: string;
  /** Trục màu (Temp, Tint…): mỗi vạch tự mang màu của giá trị nó đại diện. */
  ramp?: readonly string[];
  /** `sm` cho dây dưới bánh xe grading — thấp hơn, sóng dâng nhỏ hơn. */
  size?: 'md' | 'sm';
  onStart: () => void;
  onDrag: (v: number) => void;
  onCommit: (v: number) => void;
  /**
   * Nhấp đúp / Home — «về mặc định» như một LỆNH riêng, tách khỏi `onCommit` (HM-RT-15 pha 2b: chỉnh
   * cùng lúc nhiều ảnh thì về-mặc-định là GÁN cho cả nhóm, còn một cú nhả tay là CỘNG phần chênh —
   * qua `onCommit(origin)` hai thứ ấy không phân biệt được). Vắng = hành vi cũ:
   * `value !== origin ⇒ onCommit(origin)`. Có thì người gọi tự quyết (kể cả khi đã ở gốc).
   */
  onReset?: () => void;
}

export function RulerStrip({ value, lo, hi, step, origin, fillFrom, disabled, label, title, ramp,
                             size = 'md', onStart, onDrag, onCommit, onReset }: RulerStripProps) {
  /* `label` và `title` do NGƯỜI GỌI dịch sẵn (mỗi hàng biết chữ của mình). Cái duy nhất thước
     tự nói ra là câu hướng dẫn kéo mặc định bên dưới, nên `useT` ở đây chỉ để phục vụ nó. */
  const t = useT();
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = React.useState(0);
  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    /* Đo NGAY một phát bằng layout thay vì chờ ResizeObserver: RO chỉ bắn theo khung vẽ, mà
       một tab đang bị che/nền thì trình duyệt NGỪNG sinh khung — thước sẽ trắng trơn cho tới
       lần vẽ đầu tiên sau khi tab lộ ra. getBoundingClientRect ép layout đồng bộ, không cần
       khung vẽ nào. RO vẫn giữ cho các lần đổi cỡ về sau. */
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* Toàn dải ≈ 300px kéo bất kể thang — Exposure ±5EV và Temp ±100 cùng một quãng tay. */
  const pxu = Math.min(40, Math.max(0.9, 300 / (hi - lo)));
  const minor = LADDER.map((k) => k * step).find((u) => u * pxu >= 7) ?? (hi - lo) / 20;
  const major = minor * 5;

  const drag = React.useRef<{ x: number; v: number; t: number; vel: number } | null>(null);
  const glide = React.useRef<number | null>(null);
  const spring = React.useRef<number | null>(null);
  const [over, setOver] = React.useState(0);
  /* Sóng dâng quanh kim: 0 = nghỉ, 1 = đang tương tác. State chứ không ref vì chính nó là thứ
     phải kích render — chiều cao vạch ăn theo nó, và CSS transition lo phần mượt khi nó đổi. */
  const [live, setLive] = React.useState(false);

  const clampV = (v: number) => Math.max(lo, Math.min(hi, v));
  const quant = (v: number) => Number((Math.round(v / step) * step).toFixed(4));
  const settle = (v: number) =>
    quant(clampV(Math.abs(v - origin) <= minor * 0.6 ? origin : v));

  const stopGlide = () => {
    if (glide.current !== null) cancelAnimationFrame(glide.current);
    glide.current = null;
  };
  const stopSpring = () => {
    if (spring.current !== null) cancelAnimationFrame(spring.current);
    spring.current = null;
  };
  const bounceBack = (from: number) => {
    stopSpring();
    let o = from;
    let sv = 0;
    const tick = () => {
      sv += -0.25 * o;
      sv *= 0.72;
      o += sv;
      if (Math.abs(o) < 0.4 && Math.abs(sv) < 0.4) {
        spring.current = null;
        setOver(0);
        setLive(false);
        return;
      }
      setOver(o);
      spring.current = requestAnimationFrame(tick);
    };
    spring.current = requestAnimationFrame(tick);
  };
  const startGlide = (v0: number, velPxMs: number) => {
    let vu = (velPxMs * 16) / pxu;
    if (Math.abs(vu) < step) {
      onCommit(settle(v0));
      setLive(false);
      return;
    }
    let v = v0;
    const tick = () => {
      vu *= 0.93;
      v = clampV(v + vu);
      const atWall = v === lo || v === hi;
      if (Math.abs(vu) < Math.max(step, minor / 8) || atWall) {
        glide.current = null;
        if (atWall) {
          bounceBack(Math.max(-18, Math.min(18, vu * pxu * 1.4)));
        } else {
          setLive(false);
        }
        onCommit(settle(v));
        return;
      }
      onDrag(quant(v));
      glide.current = requestAnimationFrame(tick);
    };
    glide.current = requestAnimationFrame(tick);
  };
  React.useEffect(() => () => {
    stopGlide();
    stopSpring();
  }, []);

  const sm = size === 'sm';
  const H = sm ? 18 : 26;
  const hMinor = sm ? 6 : 9;
  const hMajor = sm ? 9 : 14;
  /* Biên độ sóng: vạch sát kim cao thêm chừng này px khi đang kéo, thoải theo Gauss σ=52px —
     đo từ khung hình video: vùng dâng rộng ~1/3 thước, đỉnh gấp rưỡi vạch thường. */
  const swell = sm ? 5 : 8;
  const sigma = sm ? 34 : 52;

  /* Dựng danh sách vạch trong khung nhìn. Trục thuận tay như AngleDial: kéo phải là tăng,
     thang chạy THEO ngón tay — vạch của giá trị v nằm tại x = tâm + (value − v)·pxu + nảy. */
  const ticks: React.ReactNode[] = [];
  if (width > 0) {
    const half = width / 2;
    const span = (half + 24) / pxu;
    const vStart = Math.ceil((value - span) / minor) * minor;
    const rangePx = (hi - lo) * pxu;
    const base = fillFrom ?? origin;
    const filledLo = Math.min(base, value);
    const filledHi = Math.max(base, value);
    for (let v = vStart; v <= value + span; v += minor) {
      const vv = Number(v.toFixed(4));
      if (vv < lo - 1e-9 || vv > hi + 1e-9) continue;
      const x = half + (value - vv) * pxu + over;
      if (x < -12 || x > width + 12) continue;
      const isMajor = Math.abs(vv / major - Math.round(vv / major)) < 1e-6;
      const dx = x - half;
      const boost = live ? swell * Math.exp(-(dx * dx) / (2 * sigma * sigma)) : 0;
      const h = (isMajor ? hMajor : hMinor) + boost;
      const filled = vv >= filledLo - 1e-9 && vv <= filledHi + 1e-9;
      ticks.push(
        <div
          key={vv}
          className={cn(
            'absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full',
            /* Chiều cao chuyển 90ms: sóng dâng/hạ mềm như video, mà bám kịp tay kéo. Vị trí thì
               KHÔNG transition — thang phải dính chặt ngón tay, trễ 1 khung là "trơn dầu". */
            'transition-[height] duration-[90ms] ease-out',
            !ramp && (filled ? 'bg-ink' : isMajor ? 'bg-ink-soft/80' : 'bg-ink-mute/70'),
          )}
          style={{
            left: `${x}px`,
            width: isMajor ? 2 : 1.5,
            height: `${h}px`,
            ...(ramp
              ? {
                  /* Gradient-cửa-sổ: nền là CẢ ramp, căng bằng cả dải giá trị, dịch tới đúng
                     giá trị của vạch — vạch Temp âm luôn XANH, dương luôn HỔ PHÁCH, đậm 100%.
                     Vạch ngoài dải đã-kéo chỉ hạ opacity, KHÔNG hạ độ bão hoà — "màu phải thấy
                     sẵn" là yêu cầu nguyên văn. */
                  backgroundImage: `linear-gradient(90deg, ${ramp.join(', ')})`,
                  backgroundSize: `${rangePx}px 100%`,
                  backgroundPositionX: `${-(vv - lo) * pxu}px`,
                  opacity: filled ? 1 : 0.72,
                }
              : undefined),
          }}
        />,
      );
    }
  }

  const bOrigin = width / 2 + (value - origin) * pxu + over;

  return (
    <div
      ref={boxRef}
      role="slider"
      aria-label={label}
      aria-valuemin={lo}
      aria-valuemax={hi}
      aria-valuenow={quant(value)}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      title={title ?? t('Drag sideways — flick for momentum. Double-click returns to default.')}
      className={cn(
        'relative touch-none overflow-hidden select-none',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-grab active:cursor-grabbing',
      )}
      style={{ height: H }}
      onPointerDown={(e) => {
        if (disabled) return;
        stopGlide();
        stopSpring();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* Pointer đã nhấc giữa lúc sự kiện xếp hàng (hoặc pointer tổng hợp của bộ kiểm):
             capture ném NotFoundError. Không capture thì kéo ra ngoài phần tử sẽ đứt sớm —
             chấp nhận được; còn để nó NÉM thì cả handler chết và thanh trượt liệt hẳn. */
        }
        drag.current = { x: e.clientX, v: value, t: performance.now(), vel: 0 };
        setLive(true);
        onStart();
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const now = performance.now();
        const dx = e.clientX - d.x;
        const inst = (e.movementX || 0) / Math.max(1, now - d.t);
        d.vel = d.vel * 0.75 + inst * 0.25;
        d.t = now;
        const raw = d.v + dx / pxu;
        const clamped = clampV(raw);
        setOver(Math.max(-16, Math.min(16, (raw - clamped) * pxu * 0.35)));
        onDrag(quant(clamped));
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        if (over !== 0) bounceBack(over);
        const moved = Math.abs(e.clientX - d.x) >= 3;
        if (!moved) {
          onDrag(quant(value));
          onCommit(quant(value));
          if (spring.current === null) setLive(false);
          return;
        }
        startGlide(clampV(d.v + (e.clientX - d.x) / pxu), d.vel);
      }}
      onPointerCancel={() => {
        drag.current = null;
        stopGlide();
        if (over !== 0) bounceBack(over);
        else setLive(false);
        onCommit(settle(value));
      }}
      onDoubleClick={() => {
        if (disabled) return;
        stopGlide();
        if (onReset) onReset();
        else if (value !== origin) onCommit(origin);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        const k = e.shiftKey ? 10 : 1;
        const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step * k
          : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step * k : null;
        if (d !== null) {
          e.preventDefault();
          stopGlide();
          onStart();
          onCommit(quant(clampV(value + d)));
        } else if (e.key === 'Home') {
          e.preventDefault();
          stopGlide();
          if (onReset) onReset();
          else if (value !== origin) onCommit(origin);
        }
      }}
    >
      <div aria-hidden="true" className="absolute inset-0" style={EDGE_FADE}>
        {ticks}
        {/* Chấm gốc — trượt theo thang, như chấm xám trong video Photos. */}
        {bOrigin > -6 && bOrigin < width + 6 ? (
          <div
            className="absolute top-0 size-1 -translate-x-1/2 rounded-full bg-ink-mute"
            style={{ left: `${bOrigin}px` }}
          />
        ) : null}
      </div>
      {/* Kim đứng yên — `bg-brand`, cao hết thước; cùng kim với AngleDial. */}
      <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-brand" />
    </div>
  );
}
