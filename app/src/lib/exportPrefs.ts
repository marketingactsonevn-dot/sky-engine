/**
 * THIẾT LẬP XUẤT NHỚ QUA PHIÊN — localStorage (UX-05 + RT-08, 22/08).
 *
 * VÌ SAO CÓ FILE NÀY: `exportName.ts` chỉ nhớ KHUÔN TÊN và TÊN KHÁCH; thư mục đích, khổ, định
 * dạng, chất lượng, «Nhanh», «Kèm design» thì mỗi lần mở app lại về «Desktop · 2560 · JPG».
 * Kịch bản đo được: hôm qua chọn «Giao khách/Album A» + khổ Gốc để in, sáng nay mở app bấm ⌘E
 * (xuất NGAY, không hộp thoại — Header) → 300 file 2560 px rơi thẳng ra Desktop. Download lưu
 * `download.settings.v1`, Cut lưu `fastcut.settings.v1` — Retouch là workspace duy nhất quên.
 *
 * THƯ MỤC ĐÍCH: chỉ lưu đường dẫn; CÓ CÒN TỒN TẠI hay không thì engine mới biết (webview không
 * đọc được đĩa). Người khôi phục (`App.tsx`, khi `/health` ok lần đầu) hỏi engine rồi mới tin —
 * thư mục mất thì về Desktop KÈM toast, không im lặng xuất vào một nơi người dùng không ngờ.
 *
 * Cùng một khoá một object (không tách 6 khoá) để một bản ghi hỏng thì rơi về mặc định CẢ BỘ,
 * thay vì khổ của hôm qua đi với định dạng của tuần trước.
 */
import type { ExportSizeId } from './designRender';
import type { ExifOut, ExportFormat, JpegChroma, LamNetXuat } from './types';

export interface ExportPrefs {
  outputDir: string | null;
  format: ExportFormat;
  quality: number;
  /**
   * Chroma JPEG (EN-APP, 22/08). `null` = «Tự động» (engine chọn theo quality). Nhớ riêng vì
   * người in ảnh chọn 4:4:4 một lần rồi muốn nó ở đó mãi — giống `size`/`fast`.
   */
  jpegChroma: JpegChroma | null;
  /**
   * Mức EXIF của ĐƯỜNG XUẤT MỘT KÊNH (mũi X, 23/08) — xem `ExifOut` ở `lib/types.ts`.
   *
   * MẶC ĐỊNH `'copy'`, và bản ghi cũ thiếu trường cũng ra `'copy'`: đường này là đường của
   * 100% lô đã giao, nó có thước «xuất ảnh trùng bit» canh, và một bản nâng cấp app không
   * được lặng lẽ đổi nội dung file mà người dùng vẫn xuất hằng ngày. Kênh giao-khách thì
   * ngược lại — `lib/khuonXuat.ts` cho web/social mặc định `'sach'`, vì ở đó ảnh chắc chắn
   * rời khỏi tay studio. Hai đường, hai mặc định, và cả hai đều nói ra trong hộp thoại.
   *
   * OPTIONAL và KHÔNG nâng version khoá — cùng hợp đồng di trú với `khuonXuatId`.
   */
  exifOut?: ExifOut;
  size: ExportSizeId;
  fast: boolean;
  withDesign: boolean;
  /**
   * KHUÔN XUẤT THEO KÊNH (P2-A, 23/08) — id một `KhuonXuat` của `lib/khuonXuat.ts`, hoặc
   * `null` = xuất MỘT kênh y hệt hôm nay.
   *
   * OPTIONAL và KHÔNG nâng version của khoá `retouch.exportPrefs.v1`. Đó là cả hợp đồng di
   * trú: bản ghi cũ thiếu trường ⇒ `sanitizeExportPrefs` cho `null` ⇒ hộp thoại Xuất là hộp
   * thoại một kênh, và payload `POST /jobs` trùng TỪNG BYTE với bản trước đợt này. Nâng số
   * version là vứt thiết lập xuất của mọi người đang dùng, để đổi lấy đúng một trường.
   *
   * Id TREO là chuyện bình thường (người dùng xoá khuôn, chép phiên sang máy khác): hộp thoại
   * chạy như hôm nay VÀ nói ra một dòng — không bao giờ ném, không bao giờ tự xoá trường này.
   */
  khuonXuatId?: string | null;
  /**
   * PHÓNG TO BẰNG AI (04/09) — `2` | `4`, hoặc `null` = không phóng to.
   *
   * OPTIONAL và KHÔNG nâng version khoá, cùng hợp đồng di trú với `khuonXuatId`/`exifOut`:
   * bản ghi cũ thiếu trường ⇒ `null` ⇒ payload `POST /jobs` trùng TỪNG BYTE bản trước đợt này.
   *
   * NHỚ ĐƯỢC DÙ TRỌNG SỐ CÓ THỂ ĐÃ BỊ XOÁ: prefs là TRÍ NHỚ, không phải hàng rào — hộp thoại
   * Xuất hỏi `GET /upscale` mỗi lần mở và tự hạ về «Không» khi tỉ lệ đã nhớ không còn trọng
   * số (cùng lệ `tiff` với cờ 'tiff16').
   */
  upscale?: 2 | 4 | null;
  /**
   * LÀM NÉT ĐẦU RA (HM-RT-03) — xem `LamNetXuat` ở `lib/types.ts`. Mặc định `'tat'`, và bản
   * ghi cũ thiếu trường cũng ra `'tat'` ⇒ payload trùng TỪNG BYTE. OPTIONAL, KHÔNG nâng version
   * khoá — cùng hợp đồng di trú với `upscale`/`exifOut`.
   */
  lamNetXuat?: LamNetXuat;
}

export const EXPORT_PREFS_KEY = 'retouch.exportPrefs.v1';

/** Mặc định = đúng `DEFAULT_EXPORT_SETTINGS` của ExportDialog (Desktop · 2560 · JPG 95 · Nhanh · kèm design). */
export const DEFAULT_EXPORT_PREFS: ExportPrefs = {
  outputDir: null,
  format: 'jpg',
  quality: 95,
  jpegChroma: null,
  exifOut: 'copy',
  size: 'medium',
  fast: true,
  withDesign: true,
  khuonXuatId: null,
  upscale: null,
  lamNetXuat: 'tat',
};

const SIZES: readonly ExportSizeId[] = ['medium', 'large', 'full'];
/* `tiff` nhớ được dù engine lúc khôi phục chưa chắc có cờ 'tiff16' — hộp thoại Xuất tự rơi về
   JPG khi vắng cờ (xem ExportDialog), prefs chỉ là trí nhớ, không phải hàng rào. */
const FORMATS: readonly ExportFormat[] = ['jpg', 'png', 'tiff'];

/**
 * Lọc một bản ghi lạ (JSON hỏng, bản cũ, tay sửa) về `ExportPrefs` hợp lệ — hàm THUẦN, test rời
 * được. Trường nào sai kiểu thì lấy mặc định của riêng trường đó.
 */
export function sanitizeExportPrefs(raw: unknown): ExportPrefs {
  const d = DEFAULT_EXPORT_PREFS;
  if (!raw || typeof raw !== 'object') return { ...d };
  const o = raw as Record<string, unknown>;
  const quality = typeof o.quality === 'number' && Number.isFinite(o.quality) ? Math.min(100, Math.max(1, Math.round(o.quality))) : d.quality;
  return {
    outputDir: typeof o.outputDir === 'string' && o.outputDir.trim() ? o.outputDir : null,
    format: FORMATS.includes(o.format as ExportFormat) ? (o.format as ExportFormat) : d.format,
    quality,
    jpegChroma: o.jpegChroma === '444' || o.jpegChroma === '420' ? o.jpegChroma : null,
    /* Bản ghi cũ (và mọi giá trị lạ) ⇒ `'copy'` = hành vi trước mũi X. Cùng chiều-để-sai với
       `exif.chuan_muc` bên engine: gõ nhầm thì «chưa chặn được rò» (thấy bằng một lượt kiểm),
       chứ không phải «mất sạch ngày chụp của cả lô» (không ai biết tới lúc cần). */
    exifOut: o.exifOut === 'sach' || o.exifOut === 'strip' ? o.exifOut : 'copy',
    size: SIZES.includes(o.size as ExportSizeId) ? (o.size as ExportSizeId) : d.size,
    fast: typeof o.fast === 'boolean' ? o.fast : d.fast,
    withDesign: typeof o.withDesign === 'boolean' ? o.withDesign : d.withDesign,
    /* Bản ghi cũ KHÔNG có trường này ⇒ `null` ⇒ đường một kênh trùng bit. Chỉ nhận chuỗi
       không rỗng: một id rỗng hay một số lạc vào đều quy về «không dùng khuôn», chứ không
       thành một id treo mà hộp thoại phải giải thích. */
    khuonXuatId: typeof o.khuonXuatId === 'string' && o.khuonXuatId.trim() ? o.khuonXuatId : null,
    /* Chỉ nhận đúng 2 hoặc 4 — mọi thứ khác (bản ghi cũ, `3`, chuỗi "4", tay sửa) ⇒ `null` =
       không phóng to. Chiều-để-sai đúng phía: bỏ sót một tính năng người dùng phải bật lại
       bằng một cú bấm, còn nhận liều một số lạ là một lô 300 ảnh chạy sai suốt nửa tiếng. */
    upscale: o.upscale === 2 || o.upscale === 4 ? o.upscale : null,
    /* Chỉ nhận đúng hai chuỗi bật; mọi thứ khác ⇒ `'tat'` — cùng chiều-để-sai với `upscale`. */
    lamNetXuat: o.lamNetXuat === 'web' || o.lamNetXuat === 'in' ? o.lamNetXuat : 'tat',
  };
}

export function loadExportPrefs(): ExportPrefs {
  try {
    const raw = window.localStorage.getItem(EXPORT_PREFS_KEY);
    if (!raw) return { ...DEFAULT_EXPORT_PREFS };
    return sanitizeExportPrefs(JSON.parse(raw));
  } catch {
    /* localStorage bị cấm hoặc JSON hỏng — mất nhớ, không mất chức năng (cùng cách của exportName.ts). */
    return { ...DEFAULT_EXPORT_PREFS };
  }
}

export function saveExportPrefs(prefs: ExportPrefs): void {
  try {
    window.localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* như trên */
  }
}
