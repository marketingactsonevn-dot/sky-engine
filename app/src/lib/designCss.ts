/**
 * HÌNH THỨC CỦA MỘT LAYER, DỊCH SANG CSS/SVG — hàm thuần, không JSX, không DOM (tách 26/08).
 *
 * Cả khối này ở trong `components/DesignOverlay.tsx` (2 592 dòng) cho tới 26/08. Không hàm nào
 * dưới đây chạm `document`, chạm hook, hay trả JSX — chúng chỉ nhận model và trả về CHUỖI CSS,
 * path SVG, hoặc số. Đúng loại mã mà luật của repo bắt phải ra file `.ts` riêng. Lượt tách
 * **không đổi một ký tự nào trong thân hàm**, và mọi chú thích đi theo mã sang đây nguyên vẹn.
 *
 * VÌ SAO LÀ FILE RIÊNG CHỨ KHÔNG NHÉT VÀO `lib/design.ts`: file kia là MODEL + hình học của
 * layer (toạ độ, hộp, nét cọ) — thứ engine cũng phải hiểu. Đây là tầng TRÌNH BÀY: cú pháp
 * `box-shadow`, `paint-order`, `text-transform`. Hai trách nhiệm khác nhau, và trộn chúng là
 * mời ngày mai ai đó gọi một hàm CSS từ đường xuất phía engine.
 *
 * CHO TỚI 05/09/2026 file này CÒN CẢ TẦNG BÓNG/QUẦNG BẰNG CSS (`shadowCss` · `dropShadowCss` ·
 * `glowAsShadow` · `fxFilterCss` · `fxShadowListCss` · `borderShadowCss` · `joinShadows`), vì
 * đường xuất khi ấy **mount chính `<DesignOverlay staticDoc>`** nên đi qua đúng những hàm ấy.
 * Thay khối Fabric.js đã chuyển bóng · quầng · viền sang canvas2d (`components/design/hieuUng.ts`
 * — `veVienHop`, `leBongQuang`, `coBongQuang`); bảy hàm CSS kia chết luôn từ đó và ĐÃ XOÁ ngày
 * 06/09. Còn lại ở đây đúng phần Fabric không làm hộ: hex→rgba, gradient, case chữ,
 * path shape, hình học chữ cong, vị trí nét, và bộ CSS kiểu chữ của Ô SỬA TẠI CHỖ.
 *
 * Lời hứa «một bộ vẽ» thì KHÔNG đổi, chỉ đổi chỗ đứng: nay `components/design/xuat.ts` dựng lại
 * CHÍNH các đối tượng Fabric đang trên màn hình vào `StaticCanvas` khổ file — xem đầu
 * `lib/designRaster.ts`. Đổi một hàm ở đây vẫn là đổi CẢ xem trước LẪN ảnh giao khách.
 */
import type React from 'react';

import {
  CASE_CSS,
  type ShapeLayer,
  type StrokePos,
  type TextCaseMode,
  type TextLayer,
  shapeById,
} from './design';
import { CORNER_SHAPE_IDS, getShapePathData, type CatalogShapeId } from './shapeCatalog';

/* ================================================================================================
 * HELPER MÀU + BÓNG — dùng chung cho mọi loại layer.
 * ============================================================================================== */

/**
 * Hex → rgba với alpha RIÊNG — cùng bài với `hexToRgba` của Design Studio (utils.ts): opacity
 * của bóng tách khỏi alpha của màu để đổi màu không mất độ trong đã chỉnh. Màu không phải hex
 * (người dùng dán rgba/tên màu) trả nguyên: mất kênh opacity riêng nhưng không vỡ hình.
 */
/* ĐỪNG thay bằng `parseHex`/`normHex` của `lib/color.ts` (soát 26/08): hai đường lùi khác hẳn.
   Bản này BẮT BUỘC có `#` và khi không đọc được thì TRẢ NGUYÊN CHUỖI VÀO — nhờ vậy `rgba(…)`
   hay tên màu người dùng dán vẫn đi tiếp (xem câu ngay trên). `parseHex` trả `null`, `normHex`
   trả trắng; cả hai đều làm mất màu người dùng gõ. Lý do đầy đủ ở đầu `lib/color.ts`. */
export function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  let c = m[1];
  if (c.length === 3) c = c.split('').map((ch) => ch + ch).join('');
  const n = parseInt(c, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/*
 * `k` Ở CÁC HÀM DƯỚI = fxScale: mọi giá trị hiệu ứng trong model khai bằng PX KHUNG BIÊN TẬP
 * (design.ts khối fx), nên chỗ ĐỔ SỐ RA phải nhân đúng MỘT lần theo tỉ lệ khổ-đang-vẽ/khổ-biên-
 * tập — không nhân thì bản dựng khổ file nhận nguyên 19px bóng của khung sửa và hiệu ứng teo
 * tương đối (G1–G7 doc chữ đỏ 5 gate, đo 02/08). Trên màn hình k = 1 nên không đổi pixel preview.
 * Từ thay khối Fabric, phép nhân ấy sống ở `components/design/doiTuong.ts` (`fxK`) và
 * `hieuUng.ts`; ở file này chỉ còn `drawnStrokeW` là bên gọi tự nhân.
 */

/**
 * Góc gradient CSS (0° = lên trên, thuận kim đồng hồ) → cặp điểm (x1,y1)-(x2,y2) cho SVG
 * linearGradient trong objectBoundingBox. Vector đơn vị (sin a, −cos a) đặt đối xứng quanh
 * tâm 0.5. Hộp không vuông thì bounding-box units co giãn góc một chút so với CSS px-space —
 * chấp nhận ở overlay duyệt mắt; engine xuất tính trong không gian px thật.
 */
export function gradientPoints(angleDeg: number): { x1: number; y1: number; x2: number; y2: number } {
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(a) / 2;
  const dy = -Math.cos(a) / 2;
  return { x1: 0.5 - dx, y1: 0.5 - dy, x2: 0.5 + dx, y2: 0.5 + dy };
}

/**
 * Case chữ bằng JS — cho SVG clipPath, nơi CSS text-transform không được bảo đảm áp vào
 * hình học clip. Title bắt chước CSS `capitalize`: chỉ HOA chữ đầu từ, phần còn lại giữ nguyên.
 */
export function applyCase(s: string, mode: TextCaseMode): string {
  if (mode === 'upper') return s.toUpperCase();
  if (mode === 'lower') return s.toLowerCase();
  if (mode === 'title') return s.replace(/(^|\s)(\S)/g, (_m, sp: string, ch: string) => sp + ch.toUpperCase());
  return s;
}

/** Path để VẼ shape: bo góc động (Properties C.3) qua generator khi hình thuộc bộ có góc. */
export function shapePathOf(layer: ShapeLayer): string {
  if (layer.cornerRadius != null && (CORNER_SHAPE_IDS as readonly string[]).includes(layer.shapeId)) {
    return getShapePathData(layer.shapeId as CatalogShapeId, 100, 100, layer.cornerRadius);
  }
  return shapeById(layer.shapeId).path;
}

/* ================================================================================================
 * NÉT THEO VỊ TRÍ — Inside · Center · Outside (vòng 4 · C.16 chữ, D.24 ảnh/viền)
 * ================================================================================================
 * Không bộ vẽ nào — CSS lẫn canvas2d — có khái niệm "vị trí nét": ai cũng chỉ vẽ nét CHÍNH GIỮA
 * đường bao. LUẬT HÌNH HỌC vì thế BẤT BIẾN qua mọi đời bộ vẽ, và chính là lý do `drawnStrokeW`
 * tồn tại:
 *
 *   · center  : nét w, vẽ thẳng — nửa trong nửa ngoài, đúng nghĩa "chính giữa mép".
 *   · outside : nét 2w rồi để RUỘT đè lên che đúng nửa nằm trong ⇒ còn lại nửa ngoài dày w.
 *   · inside  : nét 2w rồi CẮT theo chính đường bao ⇒ còn lại nửa trong dày w.
 *
 * CHO TỚI 05/09/2026 ba luật ấy dựng bằng CSS/SVG, và chỗ đó là nơi khó nhất của bản cũ:
 * chữ thẳng dùng `-webkit-text-stroke` + `paint-order: stroke` cho outside, còn inside phải
 * đổi hẳn bản chữ nhìn thấy sang SVG `<text>` tự-clip (clipPath chứa `<use>` trỏ đúng element
 * đó) kèm MỘT bản HTML vô hình giữ hộp layout cho ResizeObserver/khung chọn/align; ảnh · logo ·
 * hộp thì nét là `box-shadow` (`0 0 0 Wpx` / `inset 0 0 0 Wpx`) chứ không `border`, vì border
 * làm đổi khổ hộp và lệch mọi phép align.
 *
 * Từ thay khối Fabric.js, cả ba dựng bằng canvas2d và ngắn hẳn: `components/design/doiTuong.ts`
 * đặt `strokeWidth = drawnStrokeW(...)` rồi `paintFirst`/clip theo đối tượng, `hieuUng.ts`
 * (`veVienHop`) nống/thóp đường hộp đúng nửa nét. Không còn HTML vô hình, không còn hai bản chữ.
 *
 * Bản XUẤT của engine sau này phải dựng lại đúng BA LUẬT TRÊN từ `strokePos`/`border.pos` trong
 * model — không được suy ngược từ hình thức của bất cứ bộ vẽ nào.
 */

/** Vị trí nét, không bao giờ undefined (layer đời cũ = 'center'). */
export function strokePosOf(v: StrokePos | undefined): StrokePos {
  return v ?? 'center';
}

/** Bề rộng nét PHẢI VẼ để nhìn ra đúng `w` px ở vị trí đã chọn — inside/outside cần gấp đôi. */
export function drawnStrokeW(w: number, pos: StrokePos): number {
  return pos === 'center' ? w : w * 2;
}

/**
 * Cỡ chữ px của một text layer. `size` của text điều khiển CỠ CHỮ (hộp chữ dài ngắn theo nội
 * dung nên "cạnh lớn" không phải thứ người dùng muốn giữ). Hệ số 0.22 để size 0.5 mặc định ra
 * một tiêu đề ~11% cạnh ngắn, cùng cữ với title các app design.
 */
export function textFontSize(layer: TextLayer, minSide: number): number {
  return layer.size * minSide * 0.22;
}

/**
 * Bộ CSS kiểu chữ dùng chung cho BẢN VẼ và BẢN SỬA TẠI CHỖ (C.13) — một hàm, hai chỗ gọi:
 * ô sửa phải trùng khít bản vẽ, nếu chép tay hai bộ thì chỉ cần lệch `lineHeight` là chữ nhảy
 * một nhịp ngay lúc nhấp đúp.
 */
export function textCommonCss(layer: TextLayer): React.CSSProperties {
  return {
    fontFamily: layer.font,
    fontWeight: layer.weight,
    fontStyle: layer.italic ? 'italic' : undefined,
    letterSpacing: `${layer.letterSpacing}em`,
    textAlign: layer.align,
    lineHeight: layer.lineHeight,
    whiteSpace: 'pre',
    // Transform lúc vẽ, không sửa `content` — tắt case nào là chữ gốc nguyên vẹn quay lại.
    textTransform: CASE_CSS[layer.caseMode],
    textDecorationLine:
      [layer.underline ? 'underline' : null, layer.strike ? 'line-through' : null]
        .filter(Boolean)
        .join(' ') || undefined,
    /* Màu gạch lấy TƯỜNG MINH từ `color`: khi chữ đang gradient thì `color` CSS là transparent
       (nền clip qua chữ) và một đường gạch theo currentColor sẽ tàng hình. */
    textDecorationColor: layer.underline || layer.strike ? layer.color : undefined,
  };
}
