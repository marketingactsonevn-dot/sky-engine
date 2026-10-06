/**
 * VẼ CAPTION LÊN CANVAS — MỘT ngòi bút cho CẢ preview lẫn file ra (FC-11 lát 3, 22/08).
 *
 * VÌ SAO PHẢI CÓ FILE NÀY: từ FC-06 hai đầu đã dùng chung HÌNH HỌC (overlayStage.ts), nhưng nét
 * vẽ thì vẫn là hai đoạn mã chép tay — một trong vòng rAF của `VideoPlayer`, một trong
 * `services/textRender.ts`. Chép tay thì còn sống được khi chỉ có «pill + fillText»; thêm viền,
 * thêm bóng, thêm canh lề là thêm ba cơ hội để hai bản chép lệch nhau, mà triệu chứng thì đúng
 * cái nghề này sợ nhất: preview đẹp, 31 clip render xong mới thấy sai. Nên từ nay pixel cũng có
 * một nguồn sự thật, y như hình học.
 *
 * Cả hai đầu đều là canvas 2D trong CÙNG một webview (rasteriser vẽ bằng OffscreenCanvas của
 * chính WKWebView đang chạy preview), cùng bảng font máy — nên «cùng mã vẽ» ở đây là điều kiện
 * đủ để hai bên ra cùng một hình, không chỉ cùng một ý định.
 *
 * KHÔNG có React, KHÔNG đọc DOM, KHÔNG tự đo khung: nhận ctx đã đặt sẵn transform (xoay/dịch là
 * việc của người gọi) và một bản mô tả, rồi vẽ. Hàm ra file .ts riêng cũng là luật Fast Refresh.
 */
import {
  CAPTION_CORNER_RATIO,
  CAPTION_LINE_HEIGHT_RATIO,
  CAPTION_SHADOW_BLUR_RATIO,
  CAPTION_SHADOW_COLOR,
  CAPTION_SHADOW_OFFSET_RATIO,
  captionLineOffsetX,
  pillFillCss,
} from './overlayStage';
import type { CaptionStyle } from './overlayStage';

/**
 * Phần giao của `CanvasRenderingContext2D` và `OffscreenCanvasRenderingContext2D` mà hàm này
 * đụng tới. Khai tay thay vì union hai kiểu DOM: `roundRect` còn thiếu trên vài lib.dom cũ, và
 * một union hai interface khổng lồ chỉ để gọi tám phương thức là chỗ để TypeScript nhặt sạn.
 */
export interface CaptionCanvasContext {
  font: string;
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineJoin: CanvasLineJoin;
  miterLimit: number;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  measureText(text: string): { width: number };
  beginPath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  roundRect?(x: number, y: number, w: number, h: number, radii: number): void;
  fill(): void;
  fillText(text: string, x: number, y: number): void;
  strokeText(text: string, x: number, y: number): void;
  /* HM-FC-18 — chỉ lượt vẽ THEO TỪ cần bốn thứ dưới (cắt vùng tô karaoke, alpha từng từ). Tuỳ chọn để mọi
     ctx giả cũ vẫn khớp kiểu; thiếu thì phụ đề theo từ vẽ như cả dòng (không vỡ, chỉ không tô). */
  globalAlpha?: number;
  save?(): void;
  restore?(): void;
  clip?(): void;
}

/**
 * HM-FC-18 — vẽ phụ đề THEO TỪ: từng dòng là các từ (nối bằng MỘT dấu cách, đúng như `ngatDong` ghép dòng)
 * kèm trạng thái 0..1 của `trangThaiTu`. Karaoke: phần đã tô của dòng vẽ lại bằng `mauTo` trong một vùng cắt;
 * hiện dần: mỗi từ vẽ riêng với alpha = trạng thái.
 */
export interface VeTheoTu {
  kieu: 'karaoke' | 'hienDan';
  dong: ReadonlyArray<ReadonlyArray<{ chu: string; tt: number }>>;
  mauTo: string;
}

export interface CaptionPaintSpec {
  /** Các dòng đã tách (overlayStage.captionLines) — rỗng thì không vẽ gì. */
  lines: readonly string[];
  /** Cỡ chữ tính bằng px CỦA CHÍNH ctx này (đã nhân tỉ lệ khung). */
  fontSizePx: number;
  /** Bề dày viền px của chính ctx này (đã nhân tỉ lệ khung). 0 = không viền. */
  strokeWidthPx: number;
  /** Kiểu chữ hiệu dụng — `captionStyleOf`. `ctx.font` do người gọi đặt trước. */
  style: CaptionStyle;
  /** Hộp pill, toạ độ của ctx hiện hành (đã gồm đệm + mực tràn). */
  box: { x: number; y: number; w: number; h: number };
  /** Đệm dọc của hộp — dòng đầu bắt đầu từ đây (cùng số `captionPad` đã trả). */
  padY: number;
  /** Phụ đề ASS dùng khoảng bóng theo khung 720; overlay giữ mặc định cũ. */
  shadowDepthPx?: number;
  /**
   * Bề rộng VÙNG CHỮ (px của ctx) để canh lề — chỉ lớp có hộp chữ (HM-FC-19) truyền: dòng canh trái/phải
   * theo mép HỘP, không theo dòng dài nhất, nên lower third canh trái giữ lề khi tên dài/ngắn. Vắng ⇒ đo
   * dòng dài nhất như cũ.
   */
  beRongNoiDung?: number;
  /** HM-FC-18 — phụ đề theo từ. Vắng ⇒ vẽ y như cũ, không một lệnh canvas nào khác. */
  theoTu?: VeTheoTu;
}

/**
 * Vẽ pill + chữ (viền, bóng, canh lề) vào ctx.
 *
 * Thứ tự cố ý: pill trước (nền), rồi từng dòng chữ — mỗi dòng VIỀN trước, RUỘT sau, để nửa viền
 * phía trong bị ruột chữ đè lên đúng như mọi trình dựng làm; kẻ viền sau thì nét đen ăn mất một
 * nửa thân chữ và chữ mảnh đi trông thấy.
 *
 * BÓNG chỉ đi với lượt vẽ NGOÀI CÙNG của mỗi dòng (viền nếu có viền, không thì ruột) rồi tắt
 * ngay: để nguyên thì lượt thứ hai đổ thêm một cái bóng nữa chồng lên, ra vệt đậm gấp đôi mà
 * không tham số nào giải thích được.
 */
export function paintCaption(ctx: CaptionCanvasContext, spec: CaptionPaintSpec): void {
  const { lines, fontSizePx, strokeWidthPx, style, box, padY } = spec;
  if (lines.length === 0) return;

  if (style.pill) {
    ctx.fillStyle = pillFillCss(style.pillColor, style.pillOpacity);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(box.x, box.y, box.w, box.h, fontSizePx * CAPTION_CORNER_RATIO);
    } else {
      ctx.rect(box.x, box.y, box.w, box.h);
    }
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const centreX = box.x + box.w / 2;
  const firstLineY = box.y + padY + fontSizePx / 2;
  /* Bề rộng NỘI DUNG để canh lề = dòng dài nhất (đệm ngang đối xứng nên nó cũng là mép chữ).
     Đo lại ở đây chứ không nhận từ ngoài: hai người gọi làm tròn hộp khác nhau (PNG cần số
     nguyên), và canh lề mà lệch nửa pixel theo đường gọi thì đúng là thứ file này sinh ra để
     dập. 'center' không cần biết bề rộng ⇒ bỏ hẳn vòng đo, giữ nguyên chi phí vòng vẽ cũ. */
  const widest =
    spec.beRongNoiDung ?? (style.align === 'center' ? 0 : lines.reduce((m, line) => Math.max(m, ctx.measureText(line).width), 0));

  const batBong = () => {
    if (!style.shadow) return;
    ctx.shadowColor = CAPTION_SHADOW_COLOR;
    ctx.shadowBlur = spec.shadowDepthPx === undefined ? fontSizePx * CAPTION_SHADOW_BLUR_RATIO : 0;
    ctx.shadowOffsetX = spec.shadowDepthPx ?? 0;
    ctx.shadowOffsetY = spec.shadowDepthPx ?? fontSizePx * CAPTION_SHADOW_OFFSET_RATIO;
  };
  const tatBong = () => {
    if (!style.shadow) return;
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  };

  const theoTu = spec.theoTu && ctx.save && ctx.restore && ctx.clip ? spec.theoTu : null;

  lines.forEach((line, index) => {
    const y = firstLineY + index * fontSizePx * CAPTION_LINE_HEIGHT_RATIO;
    const x =
      style.align === 'center'
        ? centreX
        : centreX + captionLineOffsetX(style.align, ctx.measureText(line).width, widest);

    if (theoTu) {
      veDongTheoTu(ctx, line, x, y, theoTu.dong[index] ?? [], theoTu, spec, batBong, tatBong);
      return;
    }

    if (strokeWidthPx > 0) {
      batBong();
      ctx.lineWidth = strokeWidthPx;
      ctx.strokeStyle = style.strokeColor;
      // `round` + miterLimit thấp: chữ script có góc nhọn, mối nối vát nhọn ở bề dày lớn bắn ra
      // những cái gai dài hơn cả nét chữ.
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeText(line, x, y);
      tatBong();
      ctx.fillStyle = style.color;
      ctx.fillText(line, x, y);
      return;
    }

    batBong();
    ctx.fillStyle = style.color;
    ctx.fillText(line, x, y);
    tatBong();
  });
}

/**
 * Một dòng THEO TỪ (HM-FC-18). Hình học giữ nguyên dòng cả câu (tâm `x`, `textAlign: center`) — libass cũng
 * dàn cả dòng trước rồi mới tô/ẩn từng âm tiết, nên chữ không nhảy chỗ khi từ sau hiện ra.
 */
function veDongTheoTu(
  ctx: CaptionCanvasContext,
  line: string,
  x: number,
  y: number,
  tu: ReadonlyArray<{ chu: string; tt: number }>,
  theoTu: VeTheoTu,
  spec: CaptionPaintSpec,
  batBong: () => void,
  tatBong: () => void,
): void {
  const { style, strokeWidthPx, fontSizePx } = spec;
  const trai = x - ctx.measureText(line).width / 2;
  /* Mép trái từng từ = bề rộng tiền tố «từ trước + một dấu cách» — cùng cách `ngatDong` ghép dòng. */
  let tienTo = '';
  const viTri = tu.map((w) => {
    const dau = ctx.measureText(tienTo).width;
    tienTo += `${w.chu} `;
    return { dau, rong: ctx.measureText(w.chu).width };
  });
  const veChu = (chu: string, cx: number, mau: string) => {
    if (strokeWidthPx > 0) {
      batBong();
      ctx.lineWidth = strokeWidthPx;
      ctx.strokeStyle = style.strokeColor;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeText(chu, cx, y);
      tatBong();
      ctx.fillStyle = mau;
      ctx.fillText(chu, cx, y);
      return;
    }
    batBong();
    ctx.fillStyle = mau;
    ctx.fillText(chu, cx, y);
    tatBong();
  };

  if (theoTu.kieu === 'karaoke') {
    veChu(line, x, style.color);
    let to = 0;
    tu.forEach((w, k) => {
      if (w.tt > 0) to = Math.max(to, viTri[k].dau + viTri[k].rong * Math.min(1, w.tt));
    });
    if (to <= 0) return;
    ctx.save?.();
    ctx.beginPath();
    ctx.rect(trai, y - fontSizePx, to, fontSizePx * 2);
    ctx.clip?.();
    ctx.fillStyle = theoTu.mauTo;
    ctx.fillText(line, x, y);
    ctx.restore?.();
    return;
  }

  const alphaGoc = ctx.globalAlpha ?? 1;
  ctx.textAlign = 'left';
  tu.forEach((w, k) => {
    if (!(w.tt > 0)) return;
    ctx.save?.();
    ctx.globalAlpha = alphaGoc * Math.min(1, w.tt);
    veChu(w.chu, trai + viTri[k].dau, style.color);
    ctx.restore?.();
  });
  ctx.textAlign = 'center';
}
