/**
 * THƯỚC ĐO CHỮ — một ngữ cảnh canvas 2D dùng chung, CHỈ để `measureText` (HM-FC-19).
 *
 * Bố trí chữ trong hộp (`boTriChuCua` ở overlayStage.ts) phải đo chữ ở ba chỗ: khung chọn DOM (không
 * có canvas nào trong tay), vòng vẽ khung xem, và rasteriser PNG. Cả ba đo qua ĐÚNG cây thước này —
 * một OffscreenCanvas 1×1 trong CÙNG webview, cùng bảng font máy — nên ba chỗ ra cùng một bộ dòng.
 *
 * File riêng, không import gì: overlayStage (hình học thuần) cần thước mà không được kéo canvas vào
 * chính nó, và `captionPaint.ts` import overlayStage nên không làm nhà cho thước được (vòng import).
 *
 * Không có canvas (jsdom không kèm gói `canvas`, hay môi trường không 2D) ⇒ trả `null`; người gọi rơi
 * về ước lượng `estimateTextWidth` — cùng lối thoát khung chọn đang dùng khi chưa đo được.
 */

interface NguCanhDo {
  font: string;
  measureText(text: string): { width: number };
}

let thuoc: NguCanhDo | null | undefined;
let fontDangDat = '';
let phien = 0;

function taoThuoc(): NguCanhDo | null {
  try {
    if (typeof OffscreenCanvas === 'function') {
      const ctx = new OffscreenCanvas(1, 1).getContext('2d') as NguCanhDo | null;
      if (ctx) return ctx;
    }
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      return (document.createElement('canvas').getContext('2d') as NguCanhDo | null) ?? null;
    }
  } catch {
    /* không có 2D ⇒ ước lượng */
  }
  return null;
}

/**
 * FONT NỘI DUNG NHÚNG (TAY-A24): Dancing Script (OFL) cho chữ lên hình họ «script» — Snell Roundhand của máy vẽ
 * ư/ơ rời nét («Phư ơ ng», đo 26/09: 2 khe 10 px + 3 px ở cỡ 96). `@font-face` ở `index.css`, file ở
 * `public/fonts/` (nguồn + sha256: `DancingScript-NGUON.txt`); rasteriser chờ nạp trước khi vẽ. Gate
 * `check:cut:fontscript`. Sống ở đây (mắt thấp nhất) để `overlayStage` và lượt nạp sớm dưới cùng đọc MỘT tên.
 */
export const FONT_SCRIPT_NHUNG = 'SKY Dancing Script';

/* Font hệ thống đổi danh sách lúc webview mới mở (textRender chờ `document.fonts.ready` vì đúng lý do
   này): số đo trước lúc ấy có thể sai, nên mỗi lần font nạp xong thì PHIÊN tăng — bộ nhớ bố trí khoá
   theo phiên tự bỏ số cũ. */
try {
  const fonts = (globalThis as { document?: Document }).document?.fonts;
  fonts?.addEventListener?.('loadingdone', () => { phien += 1; });
  void fonts?.ready?.then(() => { phien += 1; });
  // Nạp sớm font nội dung nhúng (TAY-A24): khung xem đo/vẽ chữ «script» đúng mặt ngay lần đầu (`loadingdone` ⇒ phiên mới).
  void fonts?.load?.(`400 16px "${FONT_SCRIPT_NHUNG}"`).catch(() => undefined);
  // …và mặt Bold tĩnh (F3): phụ đề «script» đậm vẽ 700 — nạp sẵn để khung xem không vẽ lượt đầu bằng font rơi.
  void fonts?.load?.(`700 16px "${FONT_SCRIPT_NHUNG}"`).catch(() => undefined);
} catch {
  /* không có FontFaceSet ⇒ phiên đứng yên */
}

/** Bề rộng px của `chuoi` khi vẽ bằng `fontCss` (chuỗi `ctx.font`), hoặc `null` khi không có canvas. */
export function doRongChu(chuoi: string, fontCss: string): number | null {
  if (thuoc === undefined) thuoc = taoThuoc();
  if (!thuoc) return null;
  if (fontDangDat !== fontCss) {
    thuoc.font = fontCss;
    fontDangDat = fontCss;
  }
  return thuoc.measureText(chuoi).width;
}

/** Số phiên font — đổi khi bảng font của webview vừa nạp xong (khoá bộ nhớ bố trí). */
export function phienThuocChu(): number {
  return phien;
}

/** Cho gate: dựng lại thước (sau khi cài/gỡ OffscreenCanvas giả) và bỏ mọi số đo cũ. */
export function datLaiThuocChu(): void {
  thuoc = undefined;
  fontDangDat = '';
  phien += 1;
}
