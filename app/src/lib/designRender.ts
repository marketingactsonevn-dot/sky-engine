/**
 * DỰNG LỚP DESIGN THÀNH MỘT TẤM PNG — app vẽ, engine chỉ dán.
 *
 * ==============================================================================================
 * SỰ CỐ FILE NÀY SINH RA ĐỂ CHỮA
 * ==============================================================================================
 * Tab Design đã được Đại ca CONFIRM sau 4 vòng feedback và banner DEMO đã gỡ — nhưng ảnh XUẤT
 * chưa hề có design: `grep design` trong `pipeline.py` / `ExportDialog.tsx` / `api.ts` /
 * `useStore.ts` đều rỗng (kiểm 31/07). Người dùng đặt logo, bấm Xuất, ra file sạch trơn và
 * KHÔNG một dòng cảnh báo nào. Banner cũ từng gánh việc nói ra điều đó, nay đã gỡ, nên app
 * đang im lặng nói dối. Đây là nửa APP của đường chữa; nửa ENGINE là `retouch/design.py`.
 *
 * ==============================================================================================
 * MỘT BỘ VẼ, KHÔNG PHẢI HAI — SỐ ĐẮT NHẤT CỦA CẢ ĐỢT ĐO
 * ==============================================================================================
 * `docs/BAY-RETOUCH.md` §C-19 — đo cùng một khối chữ, cùng khổ 1200×400, cùng tham số khai báo,
 * vẽ bằng DOM/CSS và bằng Canvas2D:
 *
 *     DOM/CSS ↔ Canvas2D (CÙNG khổ)      IoU 0.9492 · mean|Δα| 13.08 · p99 152 · phủ lệch 16%
 *     Canvas2D 1600 ↔ 8192 (khác 5.1×)   IoU 0.9864 · mean|Δα|  2.03 · p99  56
 *
 * Tức ĐỔI BỘ VẼ đắt hơn ĐỔI KHỔ GẤP NĂM. Nên file này KHÔNG viết bộ vẽ thứ hai: nó mount CHÍNH
 * `<DesignOverlay staticDoc>` — đúng component đang vẽ trên màn hình — vào một khung ngoài màn
 * hình ở KHỔ FILE, rồi chụp lại. Cùng một hàm, cùng một model, chỉ khác đối số `drawW/drawH`.
 * Đó là toàn bộ nội dung của lời hứa "ảnh xuất khớp thứ đang nhìn"; mọi phương án khác đều là
 * hai bộ vẽ và sẽ trôi khỏi nhau thêm một nấc mỗi lần tab Design có hiệu ứng mới.
 *
 * ==============================================================================================
 * DOM → PIXEL: VÌ SAO PHẢI QUA `<foreignObject>` VÀ BA CÁI BẪY CỦA NÓ
 * ==============================================================================================
 * Trình duyệt không có API "chụp cây DOM này ra ảnh". Đường duy nhất là gói DOM vào một tài
 * liệu SVG (`<foreignObject>`) rồi cho `<img>` rasterise nó. Tài liệu SVG đó là một tài liệu
 * RỜI, và ba thứ không đi theo:
 *
 *   1. CSS của trang. Nội dung overlay dùng class Tailwind (`absolute inset-0 overflow-hidden`,
 *      `relative`, `block`…) — thiếu chúng thì mọi layer chồng đống ở góc trên-trái. Nên toàn
 *      bộ stylesheet đọc được của trang được nhúng vào một `<style>` trong chính SVG. Nhúng
 *      stylesheet chứ KHÔNG sao chép `getComputedStyle` từng phần tử: một tài liệu watermark
 *      900 ô × ~340 thuộc tính là hàng chục MB markup, và nó còn đóng băng cả `<style>` biến.
 *   2. Biến CSS. Chúng khai trên `:root`, mà trong SVG gốc tài liệu là `<svg>` chứ không phải
 *      `<html>` — nên `var(--color-…)` tra hụt và màu rơi về mặc định. Bản sao vì thế mang
 *      theo toàn bộ custom property đọc được của `documentElement`.
 *   3. Tài nguyên ngoài. SVG nạp qua `<img>` chạy ở chế độ "external resource" — KHÔNG được
 *      fetch gì cả, kể cả `blob:` của chính trang. Mọi `<img src>` phải đổi sang `data:`.
 *      Fetch một lần cho mỗi URL rồi dùng lại (watermark 900 ô chỉ có MỘT logo).
 *
 * Bẫy thứ tư, không thuộc SVG: FONT. Chữ của tab Design dùng font HỆ THỐNG (quyết định của Đại
 * ca 31/07: "font ko cần copy, cứ dùng trực tiếp font của máy tính" — xem `fontCatalog.ts`),
 * mà font hệ thống thì tài liệu SVG tra được bằng tên. Nếu sau này app bundle font qua
 * `@font-face` với url tương đối thì url đó sẽ tra theo blob: của SVG và HỎNG — lúc ấy phải
 * nhúng font dạng data: vào cùng `<style>`. Ghi ở đây để người sau khỏi mất buổi chiều.
 *
 * ==============================================================================================
 * DESIGN LAYER SIZE — WHY ONLY THE *RATIO* MUST BE RIGHT
 * ==============================================================================================
 * The engine's `design.load_layer()` scales the design layer UNIFORMLY to the processed photo size,
 * and THROWS when the ratio is off by more than 0.5% instead of stretching. So what the app must
 * get right is the frame RATIO after crop; the pixel count only decides sharpness (building too
 * large then shrinking wastes detail, building too small then enlarging blurs). So the app builds
 * NATIVELY at exactly the expected file size.
 *
 * Tỉ lệ lấy từ đâu, theo thứ tự tin cậy:
 *   1. Khung đang hiện trên màn hình (`useDesignStore.frame`) — CHÍNH XÁC, vì nó là khổ tấm
 *      preview mà engine vừa trả về, tức đã qua crop/xoay/lật thật. Chỉ có cho ảnh ĐANG MỞ.
 *   2. Suy từ `meta` + `crop.rect` + `quarter_turns` cho các ảnh khác. XẤP XỈ: xoay tự do
 *      (`angle`) và perspective cắt vào hộp nội tiếp theo công thức của `geometry.py`, app
 *      không chép lại công thức đó (chép là có hai nguồn chân lý). Đoán sai ⇒ engine ném lỗi
 *      NÓI RA, không có ảnh nào ra lò với logo méo.
 */
import { useDesignStore } from '../store/useDesignStore';
import { useStore } from '../store/useStore';
import { renderSize as apiRenderSize, uploadDesignLayer, type DesignLayerRef } from './api';
import type { DesignDoc } from './design';
import { hienThat } from './designCay';
/* Bộ vẽ per-layer cho WKWebView (07/08) — xem khối «HAI ĐƯỜNG DỰNG» dưới. Import MỘT CHIỀU:
   designRaster chỉ được import type từ file này, hai chiều runtime là vòng import. */
import { DesignSvgInvalidError, renderDesignLayerRaster } from './designRaster';
/* `isCanvas` cho nhánh khung-local của tài liệu canvas trong `buildDesignLayers` — `types.ts`
   là lá thuần dữ liệu, không kéo thêm vòng import nào. */
import { isCanvas } from './types';
/* Khoá cache lớp watermark theo NỘI DUNG doc (P2-A). `khuonXuat.ts` chỉ import KIỂU từ
   `design.ts` + hai hàm thuần của `exportName.ts`, nên chiều import vẫn một chiều. */
import { khoaDoc } from './khuonXuat';

/**
 * "Tài liệu SVG này SAI, không phải MÁY YẾU" — lớp lỗi Ở `designRaster.ts` (hộ khẩu theo chiều
 * import một chiều), re-export để mọi caller cũ giữ nguyên. Ngữ nghĩa không đổi: gặp nó thì
 * DỪNG — tài liệu sai hỏng y hệt ở mọi khổ, thử dải là báo sai bệnh (đường dải nay nằm trong
 * `designRaster.ts`).
 */
export { DesignSvgInvalidError };

/* ================================================================================================
 * EXPORT SIZE — THREE STEPS, CHOSEN BY MEASUREMENT
 *
 * Files need not be heavy; original quality is an option the user picks at export. So the default
 * is MEDIUM, and Full quality has to be chosen.
 *
 * 2560 was chosen by numbers, not feel: ~11× lighter than the original (1.01 MB vs 9.30 MB at
 * jpg95), still ABOVE the Instagram/Facebook ceiling (2048) so social networks never upscale, and
 * a small label at 3.2% of the short edge comes out at 55 px — plenty sharp. 3200 costs 50% more
 * bytes for a resolution no platform keeps; 1600 is too small for a 4K screen.
 * ============================================================================================== */

export type ExportSizeId = 'medium' | 'large' | 'full';

/** Cạnh dài mong muốn của file, px. `null` = giữ khổ gốc (Full quality). */
export const EXPORT_LONG_EDGE: Record<ExportSizeId, number | null> = {
  medium: 2560,
  large: 3200,
  full: null,
};

/**
 * MB mỗi megapixel của JPEG q95 trên ảnh chân dung đã retouch — TRUNG BÌNH của bảng đo §7.1:
 * 0.42 MB @1.71 MP (0.246) · 1.01 MB @4.37 MP (0.231) · 9.30 MB @44.76 MP (0.208). Ảnh càng
 * lớn càng ít byte/MP (chi tiết bị lấy mẫu dư), nên con số này là một khoảng ±10%, không phải
 * một lời hứa — và nó chỉ dùng để hiện CÁI GIÁ của "Full quality" ngay cạnh nút bấm. Không có
 * con số đó thì tuỳ chọn ấy chỉ là một công tắc bí ẩn, mà nó tồn tại chính là vì cái giá.
 */
const JPEG_MB_PER_MP_Q95 = 0.22;
/**
 * Hệ số theo chất lượng, khớp ba mốc đã đo ở 4.37 MP (q95 1.01 · q90 0.66 · q85 0.50 MB):
 * tỉ lệ 1 / 0.653 / 0.495 ⇒ xấp xỉ `exp(0.0852·(q−95))`, sai dưới 1% ở cả ba mốc.
 */
function qualityFactor(quality: number): number {
  return Math.exp(0.0852 * (Math.max(1, Math.min(100, quality)) - 95));
}
/** PNG ảnh chụp: 2–3 byte/pixel là bậc thường gặp. CHƯA đo trên máy này — nhãn là "≈". */
const PNG_MB_PER_MP = 2.6;
/**
 * TIFF 16-bit LZW (EN-08, 22/08): engine đo 45 MP ≈ 150–200 MB (thô 16-bit RGB là 6 B/px =
 * 270 MB, LZW ăn bớt ~1/3 trên ảnh chụp). Lấy giữa khoảng: 3.9 MB/MP.
 */
const TIFF16_MB_PER_MP = 3.9;

/**
 * Megapixel của FILE RA khi giới hạn cạnh dài `longEdge`.
 *
 * Giả định tỉ lệ 3:2 (`long² / 1.5`) — không phải phỏng đoán tuỳ tiện: ảnh demo của repo là
 * 8192×5464, đúng 3:2, và công thức này tái tạo CHÍNH bảng §7.1 (2560 → 4.37 MP, 3200 → 6.83 MP).
 * Ảnh 4:3 lệch khoảng 12%; đây là ước tính hiện trên nhãn, không phải số đi vào file nào.
 */
export function outputMp(mp: number | null, longEdge: number | null): number | null {
  if (mp === null || !Number.isFinite(mp) || mp <= 0) return null;
  if (longEdge === null) return mp;
  return Math.min(mp, (longEdge * longEdge) / 1.5 / 1e6);
}

/** Ước tính dung lượng một file xuất, byte. `null` khi chưa biết megapixel. */
export function estimateBytes(
  mp: number | null,
  format: 'jpg' | 'png' | 'tiff',
  quality = 95,
): number | null {
  if (mp === null || !Number.isFinite(mp) || mp <= 0) return null;
  const mb =
    format === 'tiff'
      ? mp * TIFF16_MB_PER_MP
      : format === 'png'
        ? mp * PNG_MB_PER_MP
        : mp * JPEG_MB_PER_MP_Q95 * qualityFactor(quality);
  return mb * 1024 * 1024;
}

/* ================================================================================================
 * KHUNG SAU CROP — ĐOÁN, VÀ NÓI RÕ MÌNH ĐANG ĐOÁN
 * ============================================================================================== */

export interface FrameGuess {
  /** Tỉ lệ khung sau crop (w/h). */
  aspect: number;
  /** Cạnh dài của ảnh xuất nếu KHÔNG giới hạn khổ — dùng cho nhánh Full quality. */
  fullLongEdge: number | null;
  /** `true` khi tỉ lệ lấy từ khung thật đang hiện; `false` khi phải suy ra. */
  exact: boolean;
}

/**
 * Đoán khung sau crop của một ảnh.
 *
 * Đọc store bằng `getState()` chứ không bằng hook: hàm này chạy trong lúc bấm nút Xuất, không
 * phải trong lúc render — đăng ký một subscription ở đây là bắt hộp thoại vẽ lại theo mỗi cú
 * kéo layer.
 */
export function guessFrame(photoId: string, mp?: number | null): FrameGuess | null {
  const design = useDesignStore.getState();
  const main = useStore.getState();

  // (1) Ảnh ĐANG MỞ: khung trên màn hình chính là tấm preview engine vừa trả về — tỉ lệ này
  //     đã đi qua crop/xoay/lật thật, không có gì để đoán.
  if (main.photoId === photoId && design.frame && design.frame.w > 0 && design.frame.h > 0) {
    const photo = main.photos[photoId];
    const meta = photo?.meta ?? null;
    const fullLong = meta && meta.scale > 0 ? Math.max(meta.width, meta.height) / meta.scale : null;
    return {
      aspect: design.frame.w / design.frame.h,
      fullLongEdge: fullLong ?? longEdgeFromMp(mp ?? meta?.mp ?? null, design.frame.w / design.frame.h),
      exact: true,
    };
  }

  // (2) Ảnh khác trong lô: suy từ meta + hộp cắt. `rect` là [x, y, w, h] chuẩn hoá trên ảnh
  //     ĐÃ xoay 90°, nên quarter_turns phải áp TRƯỚC.
  const photo = main.photos[photoId];
  const meta = photo?.meta ?? null;
  if (!meta || meta.width <= 0 || meta.height <= 0) return null;
  let w = meta.width;
  let h = meta.height;
  const crop = photo?.params?.crop;
  if (crop) {
    if (((crop.quarter_turns % 4) + 4) % 4 % 2 === 1) [w, h] = [h, w];
    const r = crop.rect;
    if (Array.isArray(r) && r.length === 4) {
      const rw = Math.max(1e-6, Number(r[2]) || 1);
      const rh = Math.max(1e-6, Number(r[3]) || 1);
      w *= rw;
      h *= rh;
    }
  }
  if (w <= 0 || h <= 0) return null;
  const aspect = w / h;
  const fullLong = meta.scale > 0 ? (Math.max(w, h) / meta.scale) : Math.max(w, h);
  return { aspect, fullLongEdge: fullLong, exact: false };
}

/** Cạnh dài suy từ megapixel + tỉ lệ — đường lui khi không có `meta.scale`. */
function longEdgeFromMp(mp: number | null, aspect: number): number | null {
  if (mp === null || !Number.isFinite(mp) || mp <= 0 || !Number.isFinite(aspect) || aspect <= 0) {
    return null;
  }
  const px = mp * 1e6;
  const h = Math.sqrt(px / aspect);
  return Math.round(Math.max(h, h * aspect));
}

/** Khổ pixel của lớp design cho một ảnh: cạnh dài đã chọn × tỉ lệ khung. */
export function layerSizeFor(frame: FrameGuess, longEdge: number | null): { w: number; h: number } {
  const target = longEdge ?? frame.fullLongEdge ?? 2560;
  const a = frame.aspect;
  const w = a >= 1 ? target : target * a;
  const h = a >= 1 ? target / a : target;
  // Làm tròn LÊN cùng lúc cả hai chiều rồi kiểm lại tỉ lệ: `Math.round` mỗi chiều một cách có
  // thể đẩy tỉ lệ lệch tới 1/target — ở 2560 là 0.04%, còn xa dung sai 0.5% của engine, nhưng
  // ở những khổ nhỏ (bản dựng thử, ảnh vuông bé) thì không.
  return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
}

/* ================================================================================================
 * CANVAS CEILING — PROBED AT RUN TIME, NEVER A COPIED CONSTANT
 *
 * Chromium in the dev build probes ≥ 268 MP, six times what Full quality needs. But the packaged
 * Tauri app on macOS runs WKWebView, whose canvas ceiling is DIFFERENT — lower, and NOT MEASURED.
 * A hand-copied constant here would hold through every dev build and break on delivery.
 *
 * Phép dò: vẽ một ô đỏ ở góc dưới-phải rồi đọc lại bằng `getImageData`. Canvas quá khổ KHÔNG
 * ném lỗi — nó lặng lẽ trả về một canvas rỗng, nên đọc lại là cách duy nhất biết nó có thật.
 * ============================================================================================== */

let canvasCeiling: number | null = null;

export function probeCanvasCeiling(): number {
  if (canvasCeiling !== null) return canvasCeiling;
  // Thử từ cao xuống: 268 MP (mức Chromium đo được) → 44.8 (Full quality của máy này) → 11 → 4.
  const steps = [16384, 11000, 8192, 5464, 4096, 2560, 1600];
  let found = 1600;
  for (const side of steps) {
    if (probeSide(side)) {
      found = side;
      break;
    }
  }
  canvasCeiling = found;
  return found;
}

function probeSide(side: number): boolean {
  const c = document.createElement('canvas');
  c.width = side;
  c.height = side;
  const ctx = c.getContext('2d', { willReadFrequently: false });
  if (!ctx) return false;
  try {
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(side - 2, side - 2, 2, 2);
    const px = ctx.getImageData(side - 1, side - 1, 1, 1).data;
    return px[0] === 255 && px[3] === 255;
  } catch {
    return false;
  } finally {
    // Trả bộ nhớ ảnh ngay: một canvas 268 MP là ~1 GB, để trình gom rác quyết định lúc nào thả
    // là đỉnh RAM chồng lên nhau qua các bước dò.
    c.width = 1;
    c.height = 1;
  }
}

/* ================================================================================================
 * DỰNG
 * ============================================================================================== */

export interface DesignLayerPng {
  blob: Blob;
  width: number;
  height: number;
  /** ms dựng DOM + serialize. */
  buildMs: number;
  /** ms rasterise + mã hoá PNG. */
  encodeMs: number;
  /**
   * Number of horizontal bands built: 1 = the straight path; 2/4/8 = the fallback when the webview
   * cannot build a canvas at the target size. With this number in the progress log, anyone can
   * trace why one photo took several times longer than another of the same size.
   */
  bands: number;
}

/**
 * Doc có gì để vẽ không — layer ẩn không tính, một doc toàn layer ẩn là một doc rỗng. «Ẩn» tính cả
 * mắt của thư mục tổ tiên (`hienThat`, LAYER-PRO) — cùng câu hỏi khung xem đang hỏi.
 */
export function hasVisibleDesign(doc: DesignDoc | null | undefined): boolean {
  return !!doc && doc.layers.some((l) => hienThat(doc, l));
}

/* ================================================================================================
 * HAI ĐƯỜNG DỰNG — GHI SỬ (07/08/2026)
 * ================================================================================================
 * Từng có đường foreignObject-cả-cụm ở đây (gói TOÀN BỘ overlay vào MỘT foreignObject), giữ sau
 * cờ A/B. ĐÃ XOÁ 07/08 sau khi bản cài được xác nhận sạch bệnh — nó trắng layer ảnh + lớp vẽ
 * trên WKWebView vì ba nguyên tố WebKit không render: <svg> lồng trong foreignObject, <img>
 * data-URI lớn trong foreignObject, và SVG <mask>. Dev là Chromium nên bug chỉ lộ trên bản cài.
 * Ai định dựng lại kiểu cũ PHẢI đọc ma trận đo trong `designRaster.ts` trước — đường sống duy
 * nhất nay là compositor per-layer bên đó.
 * ============================================================================================== */

/**
 * Dựng lớp design của `doc` thành PNG RGBA khổ `w×h`.
 *
 * ALPHA KHÔNG NHÂN SẴN: `canvas.toBlob` khử nhân trước khi mã hoá PNG (spec PNG bắt buộc
 * straight alpha), và `retouch/design.py` composite theo đúng công thức straight. Hai đầu đã
 * khớp nhau; đổi một đầu sang premultiplied thì lỗi CHỈ lộ ở biên khử răng cưa dưới dạng
 * "sáng gấp đôi" — engine có `looks_premultiplied()` canh chuyện đó.
 */
export async function renderDesignLayer(
  doc: DesignDoc,
  w: number,
  h: number,
): Promise<DesignLayerPng> {
  return renderDesignLayerRaster(doc, w, h, probeCanvasCeiling());
}

/* ================================================================================================
 * TỪ DOC TỚI ENGINE — MỘT HÀM, HAI ĐƯỜNG XUẤT GỌI CHUNG
 *
 * App có HAI nút xuất: hộp thoại Xuất (`ExportDialog`) và nút Export nhanh trên header
 * (`useStore.startExport`). Nếu chỉ nối design vào một nút thì nút kia vẫn ra ảnh sạch mà không
 * ai báo — đúng cái lỗi đợt này đang chữa, chỉ dời sang chỗ khác. Nên cả hai gọi hàm này.
 * ============================================================================================== */

export interface DesignBuildPhoto {
  id: string;
  path: string;
  /** Tên file người dùng NHÌN THẤY. Lời lỗi phải gọi đúng tên ảnh, không gọi id hay hàm. */
  name?: string;
  mp?: number | null;
  /** Params hiện tại của ảnh (crop nằm trong) — để hỏi engine khổ xuất THẬT qua /render-size. */
  params?: Record<string, unknown>;
  /**
   * KHỔ FILE ĐÃ BIẾT SẴN — có thì bỏ qua `/render-size` và dựng thẳng ở đây.
   *
   * Mở cho COLLAGE (03/08): một tấm ghép không có file nguồn nào để hỏi «ảnh này xuất ra bao
   * nhiêu pixel» — khổ của nó là khổ CANVAS người dùng gõ, nhân hệ số «chất lượng gốc»
   * (`collage.collageOutputSize`). Trước khối này, `buildDesignLayers` bắt buộc phải có `path`
   * nên collage bị loại thẳng khỏi danh sách và người dùng đặt logo lên tấm ghép rồi xuất ra
   * một file sạch trơn — đúng lỗi Đại ca báo 03/08 chiều.
   *
   * Đường ảnh THƯỜNG không đổi một bit: nó không truyền trường này, nên vẫn đi `/render-size`
   * rồi mới tới `guessFrame` như cũ.
   */
  size?: { w: number; h: number } | null;
}

export interface DesignBuildOutcome {
  /** photoId → tham chiếu lớp đã nạp lên engine. */
  refs: Map<string, DesignLayerRef>;
  /**
   * Ảnh CÓ design nhưng không dựng được, kèm lý do. KHÔNG BAO GIỜ được nuốt: một ảnh rơi khỏi
   * danh sách này trong im lặng là đúng cái lỗi "app nói dối" mà cả đợt đang chữa.
   */
  skipped: Array<{ id: string; reason: string }>;
  totalBytes: number;
  ms: number;
}

/** Id lớp design — engine dùng làm tên file trong `config/design/`, nên chỉ chữ-số-gạch. */
function layerId(photoId: string): string {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  const tail = photoId.replace(/[^a-zA-Z0-9]+/g, '').slice(-8).toLowerCase();
  return `${stamp}-${rand}${tail ? `-${tail}` : ''}`;
}

export async function buildDesignLayers(
  photos: readonly DesignBuildPhoto[],
  docs: Record<string, DesignDoc>,
  longEdge: number | null,
  onProgress?: (done: number, total: number) => void,
): Promise<DesignBuildOutcome> {
  const t0 = performance.now();
  const targets = photos.filter((p) => hasVisibleDesign(docs[p.id]));
  const refs = new Map<string, DesignLayerRef>();
  const skipped: DesignBuildOutcome['skipped'] = [];
  let totalBytes = 0;

  onProgress?.(0, targets.length);
  /* ── KHỔ HỎI TRƯỚC CẢ VÒNG, SONG SONG (03/08 — «export nhanh hơn») ────────────────────────
     Bản cũ xếp ba việc nối đuôi cho TỪNG ảnh: hỏi `/render-size` (một lượt khứ hồi) → rasterize
     (~0,4 s khổ gốc) → upload 6 MB — lô 40 ảnh là 40 lượt khứ hồi chen giữa các lần vẽ. Server
     là ThreadingHTTPServer và `/render-size` chỉ là một câu JSON nhỏ, nên hỏi cả lô một nhịp
     Promise.all; engine cũ / canvas không path rơi êm về `null` = đường đoán, như từng ảnh cũ.
     NGUỒN THẬT TRƯỚC, ĐOÁN SAU vẫn nguyên: cùng công thức với chính đường xuất, kể cả xoay tự
     do và crop bám mặt — hai thứ guessFrame tự nhận không xử được. */
  const askedSizes = await Promise.all(
    targets.map(async (photo): Promise<{ w: number; h: number } | null> => {
      /* KHỔ BIẾT SẴN THẮNG MỌI NGUỒN KHÁC (collage — xem `DesignBuildPhoto.size`): người gọi
         đã tính chính con số mà engine sẽ dựng canvas, hỏi lại `/render-size` bằng một `path`
         rỗng chỉ để nhận `null` rồi rơi xuống `guessFrame` (cũng không biết gì về collage). */
      if (photo.size && photo.size.w > 0 && photo.size.h > 0) {
        return { w: Math.round(photo.size.w), h: Math.round(photo.size.h) };
      }
      /* TÀI LIỆU CANVAS (07/08): khung là CHÍNH `spec.w×h` — nằm sẵn LOCAL trong store, không
         có file nào để hỏi `/render-size` (path rỗng), và `guessFrame` cũng mù vì canvas không
         có `meta`. Engine dựng nền ở đúng khổ spec nên lớp design phải cùng khổ đó. Khổ canvas
         bị chặn ≤ 16384 từ hộp New Document, tức vẫn nằm trong các đường chia dải sẵn có bên
         `designRaster.ts`. Collage (cũng `isCanvas`) không rơi vào đây trong hai đường xuất
         hiện có — người gọi truyền `size` đã nhân hệ số «chất lượng gốc» và nhánh trên thắng;
         lỡ ai quên thì spec w×h vẫn ĐÚNG TỈ LỆ khung, engine chỉ phải phóng lớp lên chứ không
         ném lỗi lệch khung. */
      const storeDoc = useStore.getState().photos[photo.id];
      if (
        storeDoc &&
        isCanvas(storeDoc) &&
        storeDoc.canvas &&
        storeDoc.canvas.w > 0 &&
        storeDoc.canvas.h > 0
      ) {
        return { w: Math.round(storeDoc.canvas.w), h: Math.round(storeDoc.canvas.h) };
      }
      if (!photo.path) return null;
      try {
        const rs = await apiRenderSize(photo.path, photo.params ?? {}, longEdge);
        return rs.width > 0 && rs.height > 0 ? { w: rs.width, h: rs.height } : null;
      } catch {
        return null;
      }
    }),
  );

  /* ── UPLOAD GỐI ĐẦU LÊN RASTERIZE, TỐI ĐA HAI ĐANG BAY ────────────────────────────────────
     Canvas vẫn MỘT-CÁI-MỘT-LÚC (trần WKWebView), nhưng không có lý do gì để lần vẽ ảnh i+1
     đứng chờ 6 MB của ảnh i bò qua dây. Trần 2 vì mỗi suất giữ nguyên blob PNG trong RAM —
     không trần là lô 40 ảnh giữ ~240 MB blob chờ upload. Lỗi upload ghi vào `uploadError`
     (kèm TÊN ảnh) và ném sau: cả lô không được ra lò nửa có design nửa không — đúng luật cũ. */
  const pendingUploads = new Set<Promise<void>>();
  let uploadError: Error | null = null;
  const enqueueUpload = (photo: DesignBuildPhoto, blob: Blob, w: number, h: number) => {
    const task: Promise<void> = uploadDesignLayer(blob, layerId(photo.id))
      .then((ref) => {
        refs.set(photo.id, { ...ref, w, h });
      })
      .catch((error: unknown) => {
        // `||` chứ không `??`: collage có `path` RỖNG (không phải undefined), và `''.split()`
        // trả `['']` — với `??` thì nhãn lỗi là một chuỗi trống, tức lời lỗi không gọi tên ai.
        const label = photo.name || photo.path.split(/[\\/]/).pop() || photo.id;
        uploadError ??= new Error(
          `Không xuất ảnh nào. ${error instanceof Error ? error.message : String(error)} ` +
            `(nạp lớp design của «${label}»)`,
        );
      })
      .finally(() => pendingUploads.delete(task));
    pendingUploads.add(task);
  };

  for (let i = 0; i < targets.length; i += 1) {
    const photo = targets[i]!;
    const doc = docs[photo.id]!;
    if (uploadError) break; // một upload đã hỏng ⇒ vẽ tiếp là phí 0,4 s/tấm cho một lô sẽ bị ném
    let size = askedSizes[i] ?? null;
    if (!size) {
      const frame = guessFrame(photo.id, photo.mp ?? null);
      if (!frame) {
        // Chưa preview lần nào ⇒ không biết ảnh khổ bao nhiêu, mà đoán bừa tỉ lệ là engine ném
        // lỗi giữa lô. Bỏ qua ảnh này và NÓI RA — người dùng chỉ cần mở ảnh đó lên một lượt.
        skipped.push({ id: photo.id, reason: 'the frame size is unknown (this photo was never opened)' });
        onProgress?.(i + 1, targets.length);
        continue;
      }
      size = layerSizeFor(frame, longEdge);
    }
    const { w, h } = size;
    /* LỜI LỖI PHẢI GỌI ĐÚNG TÊN ẢNH. `renderDesignLayer` chỉ biết một khổ w×h; ở đây mới biết
       ảnh nào, và một lô 40 tấm mà lỗi không nói ảnh nào thì người dùng phải tự dò. Ném tiếp
       (không đẩy vào `skipped`) là CỐ Ý: `skipped` dành cho ca "ảnh này xuất được, chỉ thiếu
       design"; hai ca dưới đây thì cả lô không nên ra lò với một nửa có design một nửa không. */
    let png: DesignLayerPng;
    try {
      png = await renderDesignLayer(doc, w, h);
    } catch (error) {
      const label = photo.name || photo.path.split(/[\\/]/).pop() || photo.id; // xem `enqueueUpload`
      if (error instanceof DesignSvgInvalidError) {
        throw new Error(
          `Không xuất ảnh nào. Lớp design của «${label}» có ký tự mà trình duyệt không đọc được, ` +
            'nên nó từ chối vẽ. Đây là lỗi của app, không phải của ảnh — chụp màn hình dòng này ' +
            `gửi kỹ thuật. (chi tiết: ${error.message})`,
        );
      }
      throw new Error(
        `Không xuất ảnh nào. ${error instanceof Error ? error.message : String(error)} ` +
          `(ảnh «${label}»)`,
      );
    }
    totalBytes += png.blob.size;
    enqueueUpload(photo, png.blob, w, h);
    // Trần 2 suất bay: chờ MỘT suất xong (bất kỳ) rồi mới vẽ tấm kế — không phải chờ đúng
    // suất cũ nhất, vì suất nào về cũng nhả đủ một chỗ.
    if (pendingUploads.size >= 2) await Promise.race(pendingUploads);
    onProgress?.(i + 1, targets.length);
  }
  // Vòng vẽ xong không có nghĩa dây đã chuyển xong — job chỉ được gửi khi engine ĐÃ cầm đủ
  // mọi lớp, nên chờ hết suất bay rồi mới trả (và mới được ném lỗi upload nếu có).
  while (pendingUploads.size > 0) await Promise.race(pendingUploads);
  if (uploadError) throw uploadError;
  return { refs, skipped, totalBytes, ms: performance.now() - t0 };
}

/* ================================================================================================
 * LỚP WATERMARK CỦA KÊNH — CACHE THEO `(khoáDoc, w, h)`
 *
 * ================================================================================================
 * CON SỐ BẮT BUỘC PHẢI CÓ KHỐI NÀY
 * ================================================================================================
 * Lô 300 ảnh × 5 kênh làm ngây thơ là 1 500 lớp: rasterize ~0,4 s/lớp ⇒ **10 phút chặn
 * main-thread**, cộng ~6 MB/lớp ⇒ **~9 GB qua dây**. Không ai chờ nổi, và WKWebView chết trước
 * khi chờ xong.
 *
 * Cái cứu là một quan sát về BẢN CHẤT chứ không phải một mẹo tối ưu: **watermark là của KÊNH,
 * không của ẢNH**. Kênh «Instagram 4:5» ép mọi ảnh về đúng một khổ, nên cả 300 ảnh dùng CHUNG
 * một lớp. Kênh không ép tỉ lệ thì khổ chỉ khác nhau theo TỈ LỆ KHUNG của ảnh nguồn — dọc,
 * ngang, vuông — nên tối đa vài khổ. Cả lô 300×5 rút xuống **~15 lớp thật**.
 *
 * Khoá cache là `(khoáDoc, w, h)`: `khoaDoc` của `lib/khuonXuat.ts` băm chính nội dung doc, nên
 * hai kênh cấu hình watermark GIỐNG HỆT nhau cũng chỉ tốn một lớp — và một kênh có watermark
 * riêng thì không bao giờ ăn nhầm lớp của kênh khác.
 *
 * ĐIỀU KIỆN BẮT BUỘC ĐI KÈM: cả lô phải là **MỘT job**. `Jobs._sweep_design` (service.py) xoá
 * file lớp sau MỖI job, nên chia lô thành nhiều job mà dùng chung `DesignLayerRef` là job thứ
 * hai đi tìm một file đã bị xoá.
 * ============================================================================================== */

/** Một lời đặt hàng: «ảnh này, kênh này, dựng doc này ở khổ w×h». */
export interface KenhLayerRequest {
  photoId: string;
  kenhId: string;
  /** Doc ĐÃ GỘP (`gopWatermark(docAnh, docKenh)`) — hàm này không biết gì về khuôn xuất. */
  doc: DesignDoc;
  w: number;
  h: number;
}

export interface KenhLayerOutcome {
  /** photoId → { kenhId → ref }. Đúng hình `JobPhoto.designTheoKenh`. */
  refs: Map<string, Record<string, DesignLayerRef>>;
  /** Số lớp THẬT đã dựng (sau cache) và số lời đặt hàng — hai con số để nói ra cache đỡ được bao nhiêu. */
  soLop: number;
  soYeuCau: number;
  totalBytes: number;
  ms: number;
}

/**
 * Dựng + nạp lớp watermark cho một lô nhiều kênh, dùng lại lớp trùng `(khoáDoc, w, h)`.
 *
 * KHÔNG có danh sách `skipped` như `buildDesignLayers`: ở đó một ảnh thiếu khung là «ảnh này
 * xuất được, chỉ thiếu design»; ở đây khổ do `khoKenh()` tính ra từ khung đã biết, nên một lỗi
 * dựng là lỗi của DOC — và một doc hỏng thì hỏng cho MỌI ảnh trong kênh đó. Ném, kèm tên kênh:
 * thà không xuất còn hơn giao 300 ảnh mà 60 tấm thiếu logo.
 *
 * `onProgress` đếm theo LỚP THẬT, không theo lời đặt hàng — thanh chạy phải nói cái đang xảy ra
 * (15 lớp), không phải cái đã tránh được (1 500).
 */
export async function buildKenhDesignLayers(
  reqs: readonly KenhLayerRequest[],
  tenKenh: (kenhId: string) => string,
  onProgress?: (done: number, total: number) => void,
): Promise<KenhLayerOutcome> {
  const t0 = performance.now();
  const refs = new Map<string, Record<string, DesignLayerRef>>();
  if (reqs.length === 0) return { refs, soLop: 0, soYeuCau: 0, totalBytes: 0, ms: 0 };

  /* Gom theo khoá TRƯỚC khi vẽ một nét nào: đó là toàn bộ chỗ tiết kiệm, và nó phải xảy ra
     trước để `onProgress` biết mẫu số thật ngay từ khung đầu. */
  const nhom = new Map<string, { req: KenhLayerRequest; muc: KenhLayerRequest[] }>();
  for (const r of reqs) {
    const key = `${khoaDoc(r.doc)}|${r.w}x${r.h}`;
    const cu = nhom.get(key);
    if (cu) cu.muc.push(r);
    else nhom.set(key, { req: r, muc: [r] });
  }

  const tong = nhom.size;
  let xong = 0;
  let totalBytes = 0;
  onProgress?.(0, tong);

  /* Cùng khuôn gối đầu với `buildDesignLayers`: canvas MỘT-CÁI-MỘT-LÚC (trần WKWebView),
     nhưng upload 6 MB của lớp trước không được chặn lượt vẽ sau. Trần 2 suất bay vì mỗi suất
     giữ nguyên blob PNG trong RAM. */
  const dangBay = new Set<Promise<void>>();
  let loiUpload: Error | null = null;

  for (const { req, muc } of nhom.values()) {
    if (loiUpload) break;
    let png: DesignLayerPng;
    try {
      png = await renderDesignLayer(req.doc, req.w, req.h);
    } catch (error) {
      const nhan = tenKenh(req.kenhId);
      if (error instanceof DesignSvgInvalidError) {
        throw new Error(
          `Không xuất ảnh nào. Watermark của kênh «${nhan}» có ký tự mà trình duyệt không đọc ` +
            'được, nên nó từ chối vẽ. Đây là lỗi của app, không phải của ảnh — chụp màn hình ' +
            `dòng này gửi kỹ thuật. (chi tiết: ${error.message})`,
        );
      }
      throw new Error(
        `Không xuất ảnh nào. ${error instanceof Error ? error.message : String(error)} ` +
          `(watermark kênh «${nhan}» ở khổ ${req.w}×${req.h})`,
      );
    }
    totalBytes += png.blob.size;
    const w = req.w;
    const h = req.h;
    const task: Promise<void> = uploadDesignLayer(png.blob, layerId(`${req.kenhId}-${w}x${h}`))
      .then((ref) => {
        const day = { ...ref, w, h };
        // MỘT ref cho NHIỀU ảnh — hợp lệ, và là chính chỗ tiết kiệm. Xem khối đầu mục.
        for (const m of muc) {
          const cu = refs.get(m.photoId);
          if (cu) cu[m.kenhId] = day;
          else refs.set(m.photoId, { [m.kenhId]: day });
        }
      })
      .catch((error: unknown) => {
        loiUpload ??= new Error(
          `Không xuất ảnh nào. ${error instanceof Error ? error.message : String(error)} ` +
            `(nạp watermark của kênh «${tenKenh(req.kenhId)}»)`,
        );
      })
      .finally(() => dangBay.delete(task));
    dangBay.add(task);
    if (dangBay.size >= 2) await Promise.race(dangBay);
    xong += 1;
    onProgress?.(xong, tong);
  }
  while (dangBay.size > 0) await Promise.race(dangBay);
  if (loiUpload) throw loiUpload;
  return { refs, soLop: tong, soYeuCau: reqs.length, totalBytes, ms: performance.now() - t0 };
}

/**
 * KHUNG XUẤT của từng ảnh ở một khổ nạp cho trước — `photoId → {w, h}`.
 *
 * Tách ra khỏi `buildDesignLayers` (P2-A) vì đường nhiều kênh cần con số này cho MỘT việc
 * khác: tính khổ file của TỪNG kênh bằng `khoKenh()` để dựng watermark đúng khổ. Cùng thứ tự
 * tin cậy với bản trong `buildDesignLayers`, và cố ý KHÔNG gộp hai chỗ lại: hàm kia đang chạy
 * đúng cho đường một kênh và mọi lần refactor nó là một lần cân nhắc lại một đường đã nghiệm
 * thu, để đổi lấy vài dòng.
 *
 * Ảnh không tra ra khung thì KHÔNG có mặt trong Map — người gọi đọc «không dựng watermark cho
 * ảnh này» và phải nói ra, chứ không được đoán một tỉ lệ rồi để `design.load_layer` ném lỗi
 * giữa lô.
 */
export async function khungXuat(
  photos: readonly DesignBuildPhoto[],
  longEdge: number | null,
): Promise<Map<string, { w: number; h: number }>> {
  const ra = new Map<string, { w: number; h: number }>();
  const hoi = await Promise.all(
    photos.map(async (photo): Promise<{ w: number; h: number } | null> => {
      if (photo.size && photo.size.w > 0 && photo.size.h > 0) {
        return { w: Math.round(photo.size.w), h: Math.round(photo.size.h) };
      }
      const storeDoc = useStore.getState().photos[photo.id];
      if (storeDoc && isCanvas(storeDoc) && storeDoc.canvas
          && storeDoc.canvas.w > 0 && storeDoc.canvas.h > 0) {
        return { w: Math.round(storeDoc.canvas.w), h: Math.round(storeDoc.canvas.h) };
      }
      if (!photo.path) return null;
      try {
        const rs = await apiRenderSize(photo.path, photo.params ?? {}, longEdge);
        return rs.width > 0 && rs.height > 0 ? { w: rs.width, h: rs.height } : null;
      } catch {
        return null;
      }
    }),
  );
  for (let i = 0; i < photos.length; i += 1) {
    const p = photos[i]!;
    let size = hoi[i] ?? null;
    if (!size) {
      const frame = guessFrame(p.id, p.mp ?? null);
      if (!frame) continue;
      size = layerSizeFor(frame, longEdge);
    }
    ra.set(p.id, size);
  }
  return ra;
}
