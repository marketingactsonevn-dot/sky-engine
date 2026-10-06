/**
 * BUỔI CHỤP / KHÁCH — lớp nhãn nằm TRÊN thư mục (mục 7, phiên 2).
 *
 * ================================================================================================
 * VÌ SAO CÓ FILE NÀY
 * ================================================================================================
 * Đơn vị làm việc của app hôm nay là THƯ MỤC: mở một thư mục, chỉnh, xuất, đóng. Nhưng đơn vị
 * làm việc của một studio ảnh cưới là BUỔI CHỤP của một KHÁCH — và một buổi thường nằm trên hai
 * ba thẻ nhớ, tức hai ba thư mục; nó có ngày chụp, có ghi chú («cô dâu muốn da sáng hơn»), có
 * trạng thái đi từ «chưa chỉnh» tới «đã giao», và nó sống qua nhiều ngày làm việc chứ không phải
 * một lần mở app. Thư mục không mang nổi một thứ nào trong số đó.
 *
 * ================================================================================================
 * HAI BẤT BIẾN, ĐỌC TRƯỚC KHI SỬA
 * ================================================================================================
 *  1. **BUỔI LÀ NHÃN, KHÔNG PHẢI KHO.** Xoá một buổi là xoá cái nhãn: ảnh trên đĩa không bị đụng
 *     tới một byte, và ảnh đang mở trong phiên cũng không bị gỡ ra. Cùng lời hứa với `CullFlag`
 *     và với `removePhoto` (quyết định #3 01/08).
 *  2. **KHÔNG CÓ BUỔI LÀ MỘT TRẠNG THÁI HỢP LỆ, VÀ LÀ TRẠNG THÁI MẶC ĐỊNH.** `buoiId === null`
 *     ⇒ toàn app chạy y hệt bản trước tính năng này. Không hộp thoại chặn đường, không bắt đặt
 *     tên, không một nhánh nào của lô xuất bị đổi. Đây là con đường của 100% người dùng ở lần mở
 *     app đầu tiên sau bản này.
 *
 * ================================================================================================
 * NGÀY CHỤP LÀ CHUỖI 'YYYY-MM-DD', KHÔNG PHẢI `Date`
 * ================================================================================================
 * Ba lý do, cả ba đều đã cắn ở chỗ khác trong app: `Date` không JSON hoá được (đi qua
 * `JSON.stringify` thành ISO rồi về là một `string` giả dạng), so sánh hai `Date` bằng `===` luôn
 * sai, và sort theo `Date` phải nhớ `.getTime()`. Chuỗi `YYYY-MM-DD` thì so sánh bằng `<`, sort
 * bằng `localeCompare`, và ghi ra file đọc được bằng mắt. Đổi lại phải tự chuẩn hoá — đó là việc
 * của `chuanHoaNgay` dưới đây.
 *
 * MÚI GIỜ: mọi phép dựng ngày ở đây dùng giờ ĐỊA PHƯƠNG (`getFullYear`…), không dùng
 * `toISOString()`. Ở Việt Nam (UTC+7) `toISOString()` của 0h–7h sáng trả về NGÀY HÔM QUA — một
 * buổi chụp bấm tạo lúc 6h sáng sẽ mang sai ngày, và không ai hiểu vì sao.
 *
 * ================================================================================================
 * FILE NÀY LÀ HÀM THUẦN
 * ================================================================================================
 * Không đĩa, không store, không React. Đọc/ghi đĩa nằm ở `lib/buoiChupPersist.ts`; state + hành
 * động nằm ở `store/useStore.ts`. Nhờ vậy `check:retouch` gọi thẳng được từng hàm ở đây mà không
 * phải dựng cả app.
 *
 * KHÔNG import `khuonXuat.ts` (mũi A, phiên 2) — CỐ Ý, xem §3 hợp đồng dữ liệu: buổi chỉ giữ
 * `khuonXuatId` là một CHUỖI. Hai thứ nằm ở hai kho khác nhau (file vs localStorage) nên id treo
 * là chuyện bình thường, và nếu file này import file kia thì mũi B không dựng được cho tới khi
 * mũi A xong.
 */

import { CULL_FLAGS, type CullFlag } from './types';
import { sanitizeExportPrefs, type ExportPrefs } from './exportPrefs';
import { getLang, translate } from './i18n';

/* ================================================================================================
 * KIỂU
 * ============================================================================================== */

/**
 * BA TRẠNG THÁI, ĐÚNG BA — và chúng là ba nấc của một QUY TRÌNH GIAO HÀNG, không phải ba nhãn
 * tuỳ thích. «chưa chỉnh» = ảnh đã về máy, chưa ai đụng; «đang chỉnh» = có ít nhất một tấm khác
 * mặc định; «đã giao» = đã xuất và đưa khách, đừng đụng nữa.
 *
 * Nấc giữa TỰ NHẢY (xem `nenNhayDangChinh`), hai nấc kia đổi TAY: máy biết được «đã có người sửa
 * một tấm», nhưng «đã giao khách» thì chỉ người mới biết — đoán hộ chỗ đó là nói dối.
 */
export type TrangThaiBuoi = 'chua-chinh' | 'dang-chinh' | 'da-giao';

/** Theo đúng thứ tự người dùng đi qua — dùng cho bộ chọn trong hộp thoại và cho phép kiểm. */
export const TRANG_THAI_BUOI: readonly TrangThaiBuoi[] = ['chua-chinh', 'dang-chinh', 'da-giao'];

/** Nhãn tiếng Anh (= khoá từ điển i18n) cho ba trạng thái. Một bảng, mọi màn hình đọc chung. */
export const NHAN_TRANG_THAI: Record<TrangThaiBuoi, string> = {
  'chua-chinh': 'Not started',
  'dang-chinh': 'In progress',
  'da-giao': 'Delivered',
};

export interface BuoiChup {
  /**
   * `'b_<base36 thời điểm>_<ngẫu nhiên>'` — KHÔNG phải đường dẫn.
   *
   * Khác hẳn `Photo.id` (vốn CHÍNH LÀ path): một buổi có thể có nhiều thư mục gốc, có thể đổi
   * tên khách, có thể mất sạch thư mục vì Đại ca rút ổ cứng — mà nhãn vẫn phải trỏ đúng vào nó.
   * Một id sinh ra một lần rồi bất biến là thứ duy nhất chịu được cả ba chuyện đó.
   */
  id: string;
  tenKhach: string;
  /** `'YYYY-MM-DD'`. Xem khối «NGÀY CHỤP LÀ CHUỖI» ở đầu file. */
  ngayChup: string;
  ghiChu: string;
  trangThai: TrangThaiBuoi;
  /**
   * Thư mục gốc của buổi — để MỞ LẠI buổi sau khi đã xoá phiên. MẢNG chứ không một chuỗi: một
   * buổi cưới thường về từ hai ba thẻ nhớ (máy chính, máy phụ, máy quay chụp thêm), và ép nó
   * thành một thư mục là bắt thợ gộp file bằng tay trước khi được dùng tính năng này.
   */
  thuMucGoc: string[];
  /** id của một `TabPreset` (lib/types.ts). `null` = buổi này không có preset mặc định. */
  presetMacDinh: string | null;
  /**
   * Kênh giao của buổi — id một `KhuonXuat` của mũi A. CHỈ LƯU ID, không bao giờ lưu bản sao
   * khuôn (§3 hợp đồng). `null` = dùng thiết lập xuất lẻ như hôm nay.
   *
   * ID TREO LÀ BÌNH THƯỜNG: hai kho khác nhau (file này vs `localStorage` của khuôn), chép phiên
   * sang máy khác hay xoá khuôn là id trỏ vào hư không. Luật đọc: coi như `null` + nói ra một
   * dòng, KHÔNG BAO GIỜ ném và KHÔNG BAO GIỜ tự xoá trường này (khuôn có thể quay lại).
   */
  khuonXuatId: string | null;
  /**
   * Thiết lập xuất riêng của buổi. `null` = theo prefs chung của máy.
   *
   * TÁI DÙNG `ExportPrefs` của `lib/exportPrefs.ts`, không khai lại: hai định nghĩa cho cùng một
   * bộ sáu trường là hai định nghĩa sẽ lệch nhau vào ngày ai đó thêm trường thứ bảy.
   */
  exportPrefs: ExportPrefs | null;
  /**
   * Cờ giữ/loại NHỚ THEO BUỔI: `đường dẫn ảnh → CullFlag`.
   *
   * VÌ SAO Ở ĐÂY CHỨ KHÔNG CHỈ Ở PHIÊN: `retouch-session.json` chỉ nhớ những ảnh ĐANG MỞ. Đóng
   * buổi A (removeAll) để mở buổi B rồi hôm sau quay lại A là mất sạch một buổi cull — đúng cái
   * việc tốn nhất và ít muốn làm lại nhất.
   *
   * CHỈ GHI CỜ KHÁC `'none'`. 300 ảnh chưa xét mà ghi đủ 300 dòng `'none'` là ~20 KB rác cho một
   * thông tin bằng không; thiếu khoá ĐÃ có nghĩa là «chưa xét».
   */
  cull: Record<string, CullFlag>;
  /**
   * GALLERY GIAO KHÁCH đã xuất cho buổi này (mục 8, phiên 3) — `GalleryDoc.galleryId`.
   *
   * OPTIONAL, và VẮNG LÀ MẶC ĐỊNH: mọi buổi đời trước tính năng này đọc thành `[]` ở cửa dưới,
   * `version` KHÔNG nâng. Cùng luật với mọi trường sinh sau trong file này.
   *
   * CHỈ LƯU ID, không lưu bản sao gallery: tài liệu thật (bảng tra 300 dòng `STT → đường dẫn`)
   * nằm ở `sessions/gallery/<id>.json`, và nhét nó vào đây là mỗi buổi phình thêm ~36 KB × số
   * gallery trong chính cái file mà `buoiChupPersist` ghi lại mỗi 400 ms.
   *
   * ID TREO LÀ BÌNH THƯỜNG — y hệt `khuonXuatId`: người dùng xoá tay file trong `sessions/`, hay
   * chép sổ sang máy khác. Luật đọc: bỏ qua id không mở được, KHÔNG ném, và KHÔNG tự xoá khỏi
   * mảng (file có thể quay lại khi họ chép nốt thư mục `sessions/`).
   */
  galleryIds?: string[];
  /**
   * GHI CHÚ CỦA KHÁCH sau khi nạp lựa chọn (mục 8) — `đường dẫn ảnh → câu khách gõ`.
   *
   * KHOÁ LÀ ĐƯỜNG DẪN, đúng như `cull` ngay trên và vì đúng lý do đó: bản đồ này phải sống qua
   * nhiều lần mở app, nên nó khoá theo thứ có nghĩa trên ĐĨA. (Hôm nay `Photo.id === path` nên
   * hai cách viết cho cùng một chuỗi, nhưng chỉ một trong hai còn đúng vào ngày `id` đổi.)
   *
   * Ở ĐÂY CHỨ KHÔNG Ở PHIÊN, cùng lý lẽ với `cull`: `retouch-session.json` chỉ nhớ ảnh ĐANG MỞ,
   * mà ghi chú của khách là thứ studio đọc lại nhiều ngày sau, khi đã đóng buổi này mở buổi khác.
   */
  ghiChuKhach?: Record<string, string>;
  taoLuc: number;
  suaLuc: number;
}

/**
 * Hình dạng `buoi-chup.json`.
 *
 * `version: 1` và sẽ CÒN là 1 rất lâu: cửa đọc dưới đây khoan dung tới mức mọi trường mới đều
 * thêm được mà không cần nâng số (thiếu trường ⇒ mặc định của riêng trường đó). Nâng version là
 * việc chỉ làm khi phải VỨT dữ liệu cũ — và với sổ khách của một studio thì đó là chuyện không
 * bao giờ được phép xảy ra.
 */
export interface BuoiChupDoc {
  format: 'buoi-chup';
  version: 1;
  /** ISO 8601 — chẩn đoán khi mở file bằng mắt; cửa đọc bỏ qua. */
  savedAt?: string;
  buois: BuoiChup[];
  /** Buổi đang mở. `null` = «không buổi» (mọi hành vi hôm nay). */
  buoiId: string | null;
}

export const BUOI_CHUP_FORMAT = 'buoi-chup';
export const BUOI_CHUP_VERSION = 1;

/** Ảnh NHÌN TỪ FILE NÀY — kiểu cấu trúc, để `buoiChup.ts` không phải import cả `Photo`. */
export interface AnhCoNhanBuoi {
  path: string;
  cull: CullFlag;
  buoiId?: string;
}

/* ================================================================================================
 * DỰNG
 * ============================================================================================== */

/**
 * `'b_<base36 thời điểm>_<ngẫu nhiên>'`.
 *
 * Phần ngẫu nhiên KHÔNG thừa dù `Date.now()` đã gần như đủ: đường «gộp mỗi thư mục thành một
 * buổi» dựng nhiều buổi trong cùng một vòng lặp đồng bộ, tức cùng một mili-giây, và hai buổi
 * trùng id là hai buổi đè nhau trong `Record` — mất một buổi, im lặng.
 */
export function taoIdBuoi(): string {
  return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Hôm nay theo giờ ĐỊA PHƯƠNG, `'YYYY-MM-DD'`. Xem khối «MÚI GIỜ» ở đầu file. */
export function homNay(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * Bất kỳ thứ gì → `'YYYY-MM-DD'` hợp lệ, hoặc `null`.
 *
 * Kiểm tới mức NGÀY CÓ THẬT (`2026-02-30` bị loại), không chỉ đúng khuôn chữ: chuỗi ngày ở đây
 * đi thẳng vào sort và vào nhãn trên header, và một ngày không tồn tại thì hiện ra vẫn «trông
 * đúng» — loại lỗi không ai bắt được bằng mắt.
 */
export function chuanHoaNgay(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const probe = new Date(y, mo - 1, d);
  if (probe.getFullYear() !== y || probe.getMonth() !== mo - 1 || probe.getDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/**
 * EXIF `DateTimeOriginal` → `'YYYY-MM-DD'`.
 *
 * Engine trả nguyên văn chuỗi EXIF trong `analysis.exif.shot_at` (`engine/retouch/exif.py`), và
 * khuôn chuẩn EXIF là `'YYYY:MM:DD HH:MM:SS'` — HAI DẤU HAI CHẤM ở phần ngày, không phải gạch
 * ngang. `new Date(chuỗi đó)` trả `Invalid Date` trên WebKit, nên phải tự cắt chứ không parse.
 */
export function ngayTuExif(shotAt: unknown): string | null {
  if (typeof shotAt !== 'string') return null;
  const m = /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})/.exec(shotAt.trim());
  return m ? chuanHoaNgay(`${m[1]}-${m[2]}-${m[3]}`) : null;
}

/**
 * Ngày ĐOÁN TỪ TÊN THƯ MỤC — thợ đặt tên thư mục theo ngày còn nhiều hơn theo khách.
 *
 * Ba khuôn thật hay gặp trên máy studio, thử theo đúng thứ tự đó:
 *   `2026-08-22 Cuoi An Binh` · `22-08-2026 Cuoi An Binh` · `20260822_Cuoi_An_Binh`
 *
 * Khuôn `DD-MM-YYYY` đặt SAU `YYYY-MM-DD` một cách cố ý, và khuôn `MM-DD-YYYY` thì KHÔNG có mặt:
 * ở Việt Nam ngày đi trước tháng, và đoán nhầm hai thứ đó cho ra một ngày vẫn hợp lệ (03-04 →
 * 4 tháng 3 hay 3 tháng 4?) — sai mà không lộ. Đoán trượt thì trả `null` và người gọi rơi về
 * hôm nay; người dùng sửa một ô ngày dễ hơn nhiều so với phát hiện một ngày sai.
 */
export function ngayTuTenThuMuc(ten: string): string | null {
  const s = ten.trim();
  let m = /(?:^|[^\d])(\d{4})[-_.](\d{2})[-_.](\d{2})(?:[^\d]|$)/.exec(s);
  if (m) return chuanHoaNgay(`${m[1]}-${m[2]}-${m[3]}`);
  m = /(?:^|[^\d])(\d{2})[-_.](\d{2})[-_.](\d{4})(?:[^\d]|$)/.exec(s);
  if (m) return chuanHoaNgay(`${m[3]}-${m[2]}-${m[1]}`);
  m = /(?:^|[^\d])(\d{4})(\d{2})(\d{2})(?:[^\d]|$)/.exec(s);
  if (m) return chuanHoaNgay(`${m[1]}-${m[2]}-${m[3]}`);
  return null;
}

/**
 * Tên khách ĐOÁN TỪ TÊN THƯ MỤC: bỏ phần ngày, đổi `_`/`-`/`.` thành khoảng trắng, gộp trắng.
 *
 * KHÔNG viết hoa lại, KHÔNG bỏ dấu, KHÔNG cắt ngắn: chữ thợ gõ là chữ thợ đọc, và một cái tên bị
 * máy «sửa cho đẹp» là cái tên tìm không ra ở lần sau. Đoán ra chuỗi rỗng (thư mục tên toàn số,
 * `2026-08-22`) thì trả chuỗi rỗng — người gọi tự quyết dùng gì thay, ở đây không bịa.
 */
export function doanTenKhach(tenThuMuc: string): string {
  let s = tenThuMuc.trim();
  // Cắt phần ngày ở ĐẦU tên (khuôn phổ biến nhất) — ngày ở giữa tên thì để nguyên, nó là một
  // phần của cái tên thật («Cuoi An Binh 22-08» là tên người ta cố ý viết thế).
  s = s.replace(/^\d{4}[-_.]\d{2}[-_.]\d{2}[-_.\s]*/, '');
  s = s.replace(/^\d{2}[-_.]\d{2}[-_.]\d{4}[-_.\s]*/, '');
  s = s.replace(/^\d{8}[-_.\s]+/, '');
  return s.replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * THƯ MỤC CHUNG SÂU NHẤT của một lô đường dẫn — «buổi này về từ đâu».
 *
 * VÌ SAO PHẢI TỰ TÍNH thay vì hỏi bộ chọn file: `pickFolder` trả về `PickedBatch` không mang
 * theo thư mục người dùng đã chọn, và đường kéo-thả (`droppedPaths`) thì thậm chí không có một
 * thư mục nào để mà mang. Lấy `dirName` của tấm ĐẦU cũng không được: khi tầng ngoài trống,
 * `listFolder` tự gom hai tầng con, nên tấm đầu nằm trong `.../Cưới An-Bình/Thẻ 1/` chứ không
 * phải trong thư mục người dùng chọn.
 *
 * Cắt theo ĐOẠN đường dẫn, không theo ký tự: so chuỗi thô thì `/a/buoi-1` và `/a/buoi-10` có
 * tiền tố chung `/a/buoi-1` — một thư mục không tồn tại. Nhận cả `/` lẫn `\` để bản Windows
 * (mục 14) không phải sửa lại hàm này.
 *
 * Một đường dẫn duy nhất ⇒ trả thư mục CHỨA nó. Không đường dẫn nào, hoặc chúng không chung một
 * gốc nào (hai ổ đĩa) ⇒ `null`, và người gọi tự biết là «không đoán được».
 */
export function thuMucChung(paths: readonly string[]): string | null {
  const cac = paths.filter((p) => typeof p === 'string' && p.length > 0);
  if (cac.length === 0) return null;
  const tach = (p: string) => p.split(/[\\/]/);
  const dau = tach(cac[0]).slice(0, -1); // bỏ tên file, chỉ giữ phần thư mục
  let chung = dau;
  for (const p of cac.slice(1)) {
    const doan = tach(p).slice(0, -1);
    let i = 0;
    while (i < chung.length && i < doan.length && chung[i] === doan[i]) i += 1;
    chung = chung.slice(0, i);
  }
  // `['', 'Users', …]` — phần tử đầu rỗng là dấu `/` gốc trên POSIX; còn đúng nó thôi nghĩa là
  // không có thư mục chung nào có nghĩa.
  if (chung.length === 0 || (chung.length === 1 && chung[0] === '')) return null;
  return chung.join('/');
}

/** Đoạn cuối của một đường dẫn thư mục — tên hiển thị của nó. Nhận cả `/` lẫn `\`. */
export function tenThuMuc(duongDan: string): string {
  const doan = duongDan.split(/[\\/]/).filter(Boolean);
  return doan[doan.length - 1] ?? '';
}

export interface TaoBuoiInput {
  tenKhach: string;
  ngayChup?: string;
  ghiChu?: string;
  trangThai?: TrangThaiBuoi;
  thuMucGoc?: readonly string[];
  presetMacDinh?: string | null;
  khuonXuatId?: string | null;
  exportPrefs?: ExportPrefs | null;
  cull?: Record<string, CullFlag>;
}

/** Một buổi MỚI, mọi trường có giá trị hợp lệ. `id`/`taoLuc`/`suaLuc` do hàm này cấp. */
export function taoBuoiChup(input: TaoBuoiInput, now: number = Date.now()): BuoiChup {
  return {
    id: taoIdBuoi(),
    tenKhach: input.tenKhach.trim(),
    ngayChup: chuanHoaNgay(input.ngayChup) ?? homNay(new Date(now)),
    ghiChu: input.ghiChu ?? '',
    trangThai: input.trangThai ?? 'chua-chinh',
    thuMucGoc: locThuMuc(input.thuMucGoc ?? []),
    presetMacDinh: input.presetMacDinh ?? null,
    khuonXuatId: input.khuonXuatId ?? null,
    exportPrefs: input.exportPrefs ?? null,
    cull: input.cull ? { ...input.cull } : {},
    taoLuc: now,
    suaLuc: now,
  };
}

/** Bỏ trùng + bỏ rỗng, GIỮ THỨ TỰ. Thứ tự là thứ tự thợ cắm thẻ, và nó có nghĩa với họ. */
function locThuMuc(raw: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/* ================================================================================================
 * HÀM THUẦN — TRA CỨU, SẮP XẾP, ĐỒNG BỘ CỜ CULL
 * ============================================================================================== */

export function timBuoi(buois: readonly BuoiChup[], id: string | null): BuoiChup | null {
  if (!id) return null;
  return buois.find((b) => b.id === id) ?? null;
}

/**
 * Mới sửa gần nhất lên đầu — đây là thứ tự của một danh sách «nhảy nhanh», không phải của một sổ
 * lưu trữ. Thợ quay lại buổi vừa làm dở, không quay lại buổi cũ nhất.
 *
 * KHÔNG sửa mảng của người gọi (`slice()` trước `sort()`): `buois` là mảng nằm thẳng trong state
 * zustand, và `sort` tại chỗ đổi nội dung mà KHÔNG đổi tham chiếu — mọi selector so tham chiếu sẽ
 * không thấy gì đổi, màn hình đứng im trong khi dữ liệu đã khác.
 */
export function sapXepBuoi(buois: readonly BuoiChup[]): BuoiChup[] {
  return buois.slice().sort((a, b) => b.suaLuc - a.suaLuc);
}

/**
 * Lọc theo chữ gõ: tên khách · ngày · ghi chú. Chuỗi rỗng ⇒ trả nguyên danh sách (không sao chép
 * thừa — người gọi có thể so tham chiếu để bỏ qua một lượt vẽ).
 *
 * `toLowerCase()` cả hai vế và KHÔNG bỏ dấu: gõ «bình» phải ra «Bình», nhưng gõ «binh» KHÔNG ra
 * «Bình» — bỏ dấu nghe thì tiện, mà nó làm «Bình» và «Bính» thành một, tức hai khách khác nhau
 * trộn vào nhau trong một sổ khách. Sai chỗ đó tệ hơn phải gõ đúng dấu.
 */
export function locBuoiTheoChu(buois: readonly BuoiChup[], chu: string): readonly BuoiChup[] {
  const q = chu.trim().toLowerCase();
  if (!q) return buois;
  return buois.filter(
    (b) =>
      b.tenKhach.toLowerCase().includes(q) ||
      b.ngayChup.includes(q) ||
      b.ghiChu.toLowerCase().includes(q),
  );
}

/**
 * Gộp cờ cull đang có trên màn hình vào bản ghi của buổi — trả về MẢNG MỚI chỉ khi thật sự đổi.
 *
 * VÌ SAO PHẢI GỘP CHỨ KHÔNG THAY: những ảnh của buổi mà lúc này KHÔNG mở (thẻ nhớ thứ hai chưa
 * cắm, người dùng vừa removeAll một nửa) không có mặt trong `photos`, và thay thẳng bằng bản gom
 * được là xoá cờ của chúng. Gộp thì cờ cũ ở lại, cờ mới đè lên.
 *
 * Khoá theo ĐƯỜNG DẪN chứ không phải `Photo.id`: hai thứ đó chỉ trùng nhau hôm nay (`makePhoto` đặt
 * `id = path`), còn bản ghi này phải sống qua nhiều lần mở app. Canvas/collage (`path === ''`) tự
 * rơi ra ngoài. `'none'` không bao giờ được GHI (thiếu khoá ĐÃ là «chưa xét» — docstring
 * `BuoiChup.cull`): ảnh ĐANG MỞ thuộc buổi mà cờ `'none'` thì khoá của nó bị RÚT khỏi bản ghi.
 * Thiếu vế rút này thì bấm gỡ cờ xong tắt app mở lại là cờ quay về.
 *
 * Trả TÁI DÙNG tham chiếu cũ khi không có gì đổi: hàm này chạy ở mỗi nhịp tự-lưu, và một mảng
 * mới mỗi nhịp là mọi selector đọc `buois` vẽ lại mỗi giây.
 */
export function dongBoCullBuoi(
  buois: readonly BuoiChup[],
  buoiId: string | null,
  photos: Readonly<Record<string, AnhCoNhanBuoi>>,
): readonly BuoiChup[] {
  if (!buoiId) return buois;
  const index = buois.findIndex((b) => b.id === buoiId);
  if (index < 0) return buois;
  const buoi = buois[index];

  const next: Record<string, CullFlag> = { ...buoi.cull };
  for (const p of Object.values(photos)) {
    if (!p || p.buoiId !== buoiId || !p.path) continue;
    if (p.cull === 'none') delete next[p.path];
    else next[p.path] = p.cull;
  }

  const cu = Object.keys(buoi.cull);
  const moi = Object.keys(next);
  if (cu.length === moi.length && moi.every((k) => buoi.cull[k] === next[k])) return buois;

  const ra = buois.slice();
  ra[index] = { ...buoi, cull: next };
  return ra;
}

/**
 * Hai bộ `ExportPrefs` có bằng nhau không — so TỪNG trường, không `JSON.stringify`.
 *
 * `JSON.stringify` phụ thuộc THỨ TỰ khoá, mà hai bộ prefs ở đây đến từ hai đường khác nhau (một
 * dựng tay trong store, một qua `sanitizeExportPrefs` từ đĩa) nên thứ tự khoá không có gì bảo
 * đảm — hai bộ giống hệt nhau vẫn có thể ra hai chuỗi khác nhau, và mỗi lần kéo thanh Chất lượng
 * là một lần ghi lại cả sổ buổi.
 */
export function exportPrefsBang(a: ExportPrefs, b: ExportPrefs): boolean {
  return (
    a.outputDir === b.outputDir &&
    a.format === b.format &&
    a.quality === b.quality &&
    a.jpegChroma === b.jpegChroma &&
    // Mũi X 23/08: thiếu dòng này thì đổi mức EXIF không ghi vào sổ buổi — mở lại buổi là mất
    // lựa chọn, và một buổi «giao khách» quay về `copy` trong im lặng.
    (a.exifOut ?? 'copy') === (b.exifOut ?? 'copy') &&
    // HM-RT-03: mức làm nét đầu ra cũng là lựa chọn của buổi (giao web hay giao lab in).
    (a.lamNetXuat ?? 'tat') === (b.lamNetXuat ?? 'tat') &&
    a.size === b.size &&
    a.fast === b.fast &&
    a.withDesign === b.withDesign
  );
}

/**
 * Buổi có đang «chưa chỉnh» mà đã có ảnh dirty không — tức có nên tự nhảy sang «đang chỉnh».
 *
 * Hàm THUẦN, tách rời khỏi chỗ gọi, vì đây là một luật nghiệp vụ chứ không phải một dòng `if`
 * tiện tay: chỉ nhảy nấc GIỮA, chỉ nhảy MỘT chiều, và chỉ khi đang ở nấc đầu. Buổi «đã giao» mà
 * người dùng mở lại sửa một tấm thì KHÔNG bị kéo ngược về «đang chỉnh» — «đã giao» là một sự
 * thật về thế giới bên ngoài (ảnh đã tới tay khách), máy không được phép rút lại lời đó.
 */
export function nenNhayDangChinh(
  buoi: BuoiChup | null,
  photos: Readonly<Record<string, { dirty: boolean; buoiId?: string }>>,
): boolean {
  if (!buoi || buoi.trangThai !== 'chua-chinh') return false;
  return Object.values(photos).some((p) => p && p.buoiId === buoi.id && p.dirty);
}

/* ================================================================================================
 * CỬA ĐỌC / GHI TÀI LIỆU
 * ============================================================================================== */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Bảng `path → CullFlag` từ đĩa. Khoá lạ / cờ lạ bị bỏ TỪNG CÁI, không kéo cả bảng xuống. */
function locCull(raw: unknown): Record<string, CullFlag> {
  if (!isRecord(raw)) return {};
  const out: Record<string, CullFlag> = {};
  for (const [path, flag] of Object.entries(raw)) {
    if (!path) continue;
    // Danh sách trắng, đúng lẽ `readCull` của `sessionPersist.ts`: một chuỗi lạ lọt vào
    // `photo.cull` làm ảnh biến mất khỏi MỌI chip lọc mà không một lỗi nào nổ.
    if (typeof flag === 'string' && flag !== 'none' && (CULL_FLAGS as readonly string[]).includes(flag)) {
      out[path] = flag as CullFlag;
    }
  }
  return out;
}

/**
 * Danh sách id gallery từ đĩa (mục 8). Bỏ trùng, bỏ rỗng, GIỮ THỨ TỰ — thứ tự là thứ tự studio đã
 * xuất, và «gallery mới nhất» là mục CUỐI, thứ mà hộp «nạp lựa chọn» mời trước.
 */
function locGalleryIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/** Bảng `đường dẫn → ghi chú khách` từ đĩa. Khoá rỗng / giá trị không phải chuỗi bị bỏ TỪNG CÁI. */
function locGhiChuKhach(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [path, chu] of Object.entries(raw)) {
    if (!path || typeof chu !== 'string') continue;
    const s = chu.trim();
    // Cắt 500 ký tự ở CỬA ĐỌC nữa (cửa ghi đã cắt): file này người dùng sửa tay được, và một
    // chuỗi 2 MB trong một tooltip là một khung hình đứng hình.
    if (s) out[path] = s.slice(0, 500);
  }
  return out;
}

/**
 * MỘT bản ghi buổi từ đĩa → `BuoiChup` hợp lệ, hoặc `null` khi hỏng tới mức không cứu được.
 *
 * Cùng khuôn `sanitizeExportPrefs`: trường nào sai kiểu thì lấy mặc định của RIÊNG trường đó.
 * Chỉ HAI thứ làm cả bản ghi thành `null`, vì thiếu chúng thì bản ghi không còn là một buổi:
 *   · `id` — không có id thì không tham chiếu được, và không xoá được;
 *   · tên khách rỗng SAU khi trim VÀ không có thư mục gốc nào — một cái nhãn trắng trơn không
 *     trỏ vào đâu cả thì giữ lại chỉ để làm bẩn danh sách.
 */
export function locBuoiChup(raw: unknown): BuoiChup | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : null;
  if (!id) return null;

  const tenKhach = typeof raw.tenKhach === 'string' ? raw.tenKhach.trim() : '';
  const thuMucGoc = Array.isArray(raw.thuMucGoc) ? locThuMuc(raw.thuMucGoc) : [];
  if (!tenKhach && thuMucGoc.length === 0) return null;

  const taoLuc = typeof raw.taoLuc === 'number' && Number.isFinite(raw.taoLuc) ? raw.taoLuc : Date.now();
  const suaLuc = typeof raw.suaLuc === 'number' && Number.isFinite(raw.suaLuc) ? raw.suaLuc : taoLuc;

  return {
    id,
    tenKhach,
    ngayChup: chuanHoaNgay(raw.ngayChup) ?? homNay(new Date(taoLuc)),
    ghiChu: typeof raw.ghiChu === 'string' ? raw.ghiChu : '',
    trangThai: TRANG_THAI_BUOI.includes(raw.trangThai as TrangThaiBuoi)
      ? (raw.trangThai as TrangThaiBuoi)
      : 'chua-chinh',
    thuMucGoc,
    presetMacDinh: typeof raw.presetMacDinh === 'string' && raw.presetMacDinh ? raw.presetMacDinh : null,
    khuonXuatId: typeof raw.khuonXuatId === 'string' && raw.khuonXuatId ? raw.khuonXuatId : null,
    /* `sanitizeExportPrefs` KHÔNG phân biệt được «thiếu» với «hỏng» — cả hai trả bộ mặc định.
       Nên phải tự hỏi trước: chỉ khi có một object thật thì mới lọc, vắng hẳn ⇒ `null` = «theo
       prefs chung của máy». Nhầm chỗ này là mọi buổi cũ bỗng ghim cứng «Desktop · 2560 · JPG». */
    exportPrefs: isRecord(raw.exportPrefs) ? sanitizeExportPrefs(raw.exportPrefs) : null,
    cull: locCull(raw.cull),
    /* HAI TRƯỜNG CỦA MỤC 8, cả hai đều KHOAN DUNG và cả hai đều KHÔNG nâng `version` (xem
       docstring của chúng): thiếu ⇒ mặc định của riêng trường đó, sai kiểu ⇒ cũng thế. Một buổi
       ghi bởi bản app cũ đọc lên ở bản mới phải giống hệt như trước, không một toast nào. */
    galleryIds: locGalleryIds(raw.galleryIds),
    ghiChuKhach: locGhiChuKhach(raw.ghiChuKhach),
    taoLuc,
    suaLuc,
  };
}

/**
 * Chữ → tài liệu đã kiểm. Cùng ĐỘ NGHIÊM với `parseRetouchSessionDoc`, và cùng lý do:
 *   · khung sai (không phải JSON, sai `format`/`version`, `buois` không phải mảng) ⇒ NÉM một câu
 *     đã dịch — file lạ/hỏng nặng thì thà nói thẳng;
 *   · TỪNG buổi sai ⇒ bỏ qua buổi đó, cứu được gì cứu. Đây là sổ khách của cả studio; một bản
 *     ghi sứt không được phép kéo 39 buổi còn lành xuống theo.
 *
 * Id trùng: bản ĐẦU thắng, bản sau bỏ. Trùng id là hỏng dữ liệu, và chọn bản đầu là chọn một
 * cách xử lý CÓ THỂ ĐOÁN TRƯỚC — quan trọng hơn chọn «bản mới hơn» (một suy đoán nữa trên nền
 * dữ liệu vốn đã không tin được).
 */
export function parseBuoiChupDoc(text: string): BuoiChupDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(translate(getLang(), 'the file is not valid JSON'));
  }
  if (
    !isRecord(raw) ||
    raw.format !== BUOI_CHUP_FORMAT ||
    raw.version !== BUOI_CHUP_VERSION ||
    !Array.isArray(raw.buois)
  ) {
    throw new Error(translate(getLang(), 'the file is not a saved shoot list'));
  }

  const buois: BuoiChup[] = [];
  const seen = new Set<string>();
  for (const entry of raw.buois) {
    const buoi = locBuoiChup(entry);
    if (!buoi || seen.has(buoi.id)) continue;
    seen.add(buoi.id);
    buois.push(buoi);
  }

  return {
    format: BUOI_CHUP_FORMAT,
    version: BUOI_CHUP_VERSION,
    buois,
    // Buổi đang mở phải CÒN TỒN TẠI sau khi lọc — trỏ vào một buổi vừa bị bỏ là một thanh header
    // hiện tên rỗng và không cách nào bấm ra khỏi trạng thái đó.
    buoiId: typeof raw.buoiId === 'string' && seen.has(raw.buoiId) ? raw.buoiId : null,
  };
}

/**
 * State → tài liệu. KHÔNG có `savedAt` — người gọi so chuỗi hai lần dựng liên tiếp để bỏ qua
 * lượt ghi thừa (đúng khuôn `buildRetouchSessionDoc`); một dấu thời gian nằm trong doc là chữ ký
 * đổi mỗi lần dựng và phép so đó thành vô dụng.
 */
export function buildBuoiChupDoc(buois: readonly BuoiChup[], buoiId: string | null): BuoiChupDoc {
  return {
    format: BUOI_CHUP_FORMAT,
    version: BUOI_CHUP_VERSION,
    buois: buois.slice(),
    buoiId: buoiId && buois.some((b) => b.id === buoiId) ? buoiId : null,
  };
}

/* DỌN 30/08 — `docBuoiChupRong()` đã gỡ. Nó dựng `{buois: [], buoiId: null}` cho trạng thái
   «chưa có sổ buổi nào», nhưng không đường nào trong app đi qua nó (grep 30/08: một lần xuất
   hiện, chính dòng khai). Đường ĐỌC không cần: `readDoc()` của `buoiChupPersist.ts` trả thẳng
   `null` khi vắng file, và `null` mới là thứ chỗ gọi phân biệt được với «sổ rỗng có thật».
   Đường GHI cũng không: `writeNow()` luôn gọi `buildBuoiChupDoc(buois, buoiId)` với state thật,
   kể cả khi `buois` rỗng — đó là nhánh «sổ RỖNG vẫn ghi» có chú thích tại chỗ. Còn state khởi
   đầu thì `useStore.ts:1513` khai `buois: []` tại chỗ. Tức hàm này là bản thứ tư của một hằng
   đã có ba chỗ dựng đúng; giữ là mời người sau chọn nhầm bản. */
