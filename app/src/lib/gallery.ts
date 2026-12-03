/**
 * GALLERY GIAO KHÁCH — KIỂU + HÀM THUẦN (mục 8, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO CÓ FILE NÀY
 * ================================================================================================
 * Việc thật của studio: chụp xong 300 tấm, gửi cho cô dâu chọn 80 tấm để retouch. Hôm nay họ đẩy
 * cả thư mục lên Drive rồi nhận lại một tin nhắn Zalo kiểu «em chọn tấm 12, 37, 40…» — đọc số từ
 * tên file, gõ tay vào app, sai một số là chỉnh nhầm một tấm. Tính năng này thay đúng khúc đó:
 * app xuất một TRANG WEB TĨNH cho khách tick chọn, rồi ĐỌC NGƯỢC lựa chọn ấy thành cờ GIỮ.
 *
 * ================================================================================================
 * HAI TÀI LIỆU, HAI CHIỀU ĐI, KHÔNG DÙNG CHUNG MỘT KIỂU
 * ================================================================================================
 * `GalleryDoc` (bản STUDIO) biết `photoId` = đường dẫn tuyệt đối trên máy studio.
 * `LuaChonKhach` (bản KHÁCH gửi lại) chỉ biết SỐ THỨ TỰ.
 *
 * Ba lý do khách trả về bằng STT chứ không bằng đường dẫn, cả ba đều là chuyện đã xảy ra ở chỗ
 * khác trong app:
 *   1. `/Users/…/Cưới An-Bình/Thẻ 2/DSC_0431.NEF` là dữ liệu riêng của studio. Gửi cho khách rồi
 *      khách gửi lại qua Zalo là rò rỉ vô cớ — tên khách trước, tên máy, cách đặt thư mục.
 *   2. Khách lưu ảnh về máy rồi đổi tên là khoá-theo-path chết ngay; STT thì không đổi.
 *   3. Bảng STT → photoId đã nằm sẵn trong bản studio, nên chiều về chỉ là một phép tra bảng.
 *
 * ================================================================================================
 * HÀM THUẦN — KHÔNG ĐĨA, KHÔNG STORE, KHÔNG REACT
 * ================================================================================================
 * Cùng luật với `lib/buoiChup.ts`: mọi thứ ở đây phải gọi được từ một script gate chạy trong Node
 * (`scripts/retouch/check-gallery.ts`) mà không cần dựng một cây React hay một cầu Tauri nào. Phần
 * chạm đĩa nằm ở `galleryPersist.ts`, phần gọi engine ở `galleryXuat.ts`, phần dựng chuỗi HTML ở
 * `galleryHtml.ts` — ba file, ba việc, và file này là nền chung của cả ba.
 */

import { sanitizeFileName } from './exportName';
import { getLang, translate } from './i18n';

/* ================================================================================================
 * KIỂU
 * ============================================================================================== */

/** Một tấm trong gallery. `photoId` CHỈ sống ở bản studio — xem khối đầu file. */
export interface AnhGallery {
  /** Khoá về `Photo.id` (= đường dẫn tuyệt đối). KHÔNG BAO GIỜ đi vào `gallery.js` của khách. */
  photoId: string;
  /** 1..N — thứ DUY NHẤT khách nhìn thấy và mã trả về dùng tới. */
  stt: number;
  /** Tên file trong `anh/` (và `thumb/`) sau sanitise. Lấy từ chính file engine ĐÃ ghi. */
  file: string;
  /** Khổ của ảnh xem (kênh `gal-xem`) — trang web cần nó để chừa chỗ đúng tỉ lệ, khỏi giật lưới. */
  w: number;
  h: number;
}

/**
 * BẢN STUDIO — nằm trong `sessions/gallery/<galleryId>.json`.
 *
 * `version: 1` và sẽ còn là 1 rất lâu, đúng lẽ của `BuoiChupDoc`: cửa đọc khoan dung tới mức mọi
 * trường mới đều thêm được mà không nâng số. Nâng version là việc chỉ làm khi phải VỨT dữ liệu cũ.
 */
export interface GalleryDoc {
  format: 'sky-gallery';
  version: 1;
  /** `g_<base36 thời điểm>_<ngẫu nhiên>` — cùng khuôn id với `taoIdBuoi()`. */
  galleryId: string;
  /** Nhãn buổi chụp. `null` hợp lệ và là mặc định: «không buổi» là trạng thái hợp lệ của app. */
  buoiId: string | null;
  tenKhach: string;
  /** `'YYYY-MM-DD'` — chuẩn hoá bằng `chuanHoaNgay()` của `buoiChup.ts` trước khi vào đây. */
  ngayChup: string;
  taoLuc: number;
  /** Thư mục đã ghi bản giao khách — để nút «Mở thư mục» còn biết đường. `''` = chưa xuất xong. */
  thuMuc: string;
  anh: AnhGallery[];
  /** Cho khách tải bản nhỏ về máy hay không (nút Tải trên trang). */
  choTaiBanNho: boolean;
  /** Trần số ảnh khách được chọn; `null` = không giới hạn. */
  soToiDa: number | null;
  loiNhan: string;
}

/** File / mã KHÁCH gửi lại. Không một đường dẫn nào trong đây — xem khối đầu file. */
export interface LuaChonKhach {
  format: 'sky-chon';
  version: 1;
  galleryId: string;
  /** ISO 8601 — chỉ để studio biết «khách gửi lúc nào»; cửa đọc không tin trường này. */
  guiLuc: string;
  /** Theo STT, KHÔNG theo path. Đã sắp tăng dần và bỏ trùng. */
  chon: number[];
  /** `'12'` → `'sáng hơn'`. Khoá là STT ở dạng chuỗi (JSON không có khoá số). */
  ghiChu: Record<string, string>;
}

export const GALLERY_FORMAT = 'sky-gallery';
export const GALLERY_VERSION = 1;
export const CHON_FORMAT = 'sky-chon';
export const CHON_VERSION = 1;

/** Tiền tố mã ngắn dán Zalo. Đổi tiền tố = mọi mã khách đã cầm trong tay thành rác. */
export const MA_NGAN_PREFIX = 'SKY1';
/** Bao nhiêu ký tự đầu của `galleryId` đi vào mã ngắn. */
export const MA_NGAN_ID_LEN = 6;

/* ================================================================================================
 * DỰNG
 * ============================================================================================== */

/**
 * `'g_<base36 thời điểm>_<ngẫu nhiên>'` — cùng khuôn và cùng lý do với `taoIdBuoi()`: phần ngẫu
 * nhiên không thừa, vì hai gallery dựng trong cùng một mili-giây (bấm nhanh hai lần) mà trùng id
 * là hai file `sessions/gallery/*.json` đè nhau, mất một gallery trong im lặng.
 */
export function taoIdGallery(): string {
  return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Tên file của ảnh thứ `stt`: `'0001'`, `'0042'`, `'0300'`.
 *
 * BỐN CHỮ SỐ, KHÔNG PHẢI TÊN GỐC. Ba lý do:
 *   · tên gốc `DSC_0431.NEF` nói cho khách biết máy studio dùng gì và đánh số tới đâu — không cần
 *     thiết, và đôi khi là thông tin của buổi khác (thẻ dùng lại);
 *   · tên gốc có dấu tiếng Việt / khoảng trắng thì URL trong `<img src>` phải encode, và một lỗi
 *     encode trên `file://` là một ô ảnh vỡ trên máy khách mà máy dev không bao giờ thấy;
 *   · STT là thứ khách đọc ra để nhắn «em thích tấm 42» — số trên tên file phải TRÙNG số trên màn
 *     hình, không thì mọi cuộc gọi điện thoại giữa studio và khách đều lệch.
 */
export function tenFileAnh(stt: number): string {
  return String(Math.max(1, Math.floor(stt))).padStart(4, '0');
}

/**
 * Tên thư mục bản giao khách: `Gallery <tên khách> <ngày>`.
 *
 * Qua `sanitizeFileName` (bỏ `\\/:*?"<>|`) chứ KHÔNG bỏ dấu tiếng Việt: thư mục này nằm trên máy
 * studio và trên máy khách, cả hai đều là APFS/NTFS đọc được UTF-8 — bỏ dấu chỉ làm studio khó tìm
 * lại thư mục của chính mình. Tên khách rỗng thì rơi về `Gallery <ngày>`, không bịa chữ nào.
 */
export function tenThuMucGallery(tenKhach: string, ngayChup: string): string {
  const ten = sanitizeFileName(tenKhach).trim();
  const ngay = sanitizeFileName(ngayChup).trim();
  const gop = ['Gallery', ten, ngay].filter(Boolean).join(' ');
  // Trần 200 byte: đường dẫn tuyệt đối còn phải cộng tên file 8 ký tự + thư mục cha, và APFS chặn
  // ở 255 byte MỖI ĐOẠN. Cắt ở đây rẻ hơn nhiều so với một lỗi ENAMETOOLONG giữa lô 300 ảnh.
  return gop.length > 200 ? gop.slice(0, 200).trim() : gop;
}

/* ================================================================================================
 * MÃ NGẮN — đường trả thứ hai, dán được vào một tin nhắn Zalo
 * ============================================================================================== */

/**
 * `[3,4,5,6,7,12,20,21]` → `'3-7,12,20-21'`.
 *
 * VÌ SAO PHẢI NÉN: khách chọn 80/300 tấm. Liệt kê thẳng là ~320 ký tự, mà những tấm được chọn
 * thường ĐI LIỀN NHAU (một pha chụp, một bối cảnh) nên nén dải đưa nó về 200–400 ký tự kể cả
 * trường hợp xấu — vừa một tin nhắn, không bị Zalo cắt dòng thành hai mảnh khách chép thiếu.
 *
 * Đầu vào không cần sắp sẵn và được phép trùng: đây là cửa cuối trước khi chuỗi rời app, và một
 * mảng chưa sắp thì nén ra `'5,3,4'` — vẫn đọc lại được nhưng dài hơn và trông như lỗi.
 */
export function nenDaiStt(stt: readonly number[]): string {
  const so = [...new Set(stt.filter((n) => Number.isFinite(n) && n >= 1).map((n) => Math.floor(n)))]
    .sort((a, b) => a - b);
  if (so.length === 0) return '';
  const doan: string[] = [];
  let dau = so[0]!;
  let cuoi = dau;
  for (let i = 1; i < so.length; i += 1) {
    const n = so[i]!;
    if (n === cuoi + 1) {
      cuoi = n;
      continue;
    }
    doan.push(dau === cuoi ? String(dau) : `${dau}-${cuoi}`);
    dau = n;
    cuoi = n;
  }
  doan.push(dau === cuoi ? String(dau) : `${dau}-${cuoi}`);
  return doan.join(',');
}

/**
 * `'3-7, 12 , 20-21'` → `[3,4,5,6,7,12,20,21]`. Chuỗi rỗng ⇒ mảng rỗng (khách gửi «không chọn tấm
 * nào» là một câu trả lời hợp lệ, không phải một lỗi).
 *
 * KHOAN DUNG CÓ GIỚI HẠN: bỏ khoảng trắng, nhận cả dấu phẩy lẫn chấm phẩy (khách chép tay qua ba
 * ứng dụng), nhận cả gạch ngang dài `–` mà iOS tự sửa từ `-` — đó là ba thứ đã thấy trong thực tế
 * khi người ta chép chữ qua Zalo. Nhưng KHÔNG đoán: một đoạn không đọc được thì NÉM, vì «bỏ qua
 * đoạn hỏng» ở đây nghĩa là im lặng nuốt mất mấy tấm khách đã chọn.
 */
export function giaiNenDai(raw: string): number[] {
  const s = String(raw ?? '').replace(/[‐-―]/g, '-').replace(/\s+/g, '');
  if (!s) return [];
  const ra = new Set<number>();
  for (const phan of s.split(/[,;]+/)) {
    if (!phan) continue;
    const m = /^(\d+)(?:-(\d+))?$/.exec(phan);
    if (!m) {
      throw new Error(translate(getLang(), 'the code has a part this app cannot read: {part}', { part: phan.slice(0, 24) }));
    }
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    if (a < 1 || b < 1 || b < a || b - a > 100000) {
      throw new Error(translate(getLang(), 'the code has a part this app cannot read: {part}', { part: phan.slice(0, 24) }));
    }
    for (let n = a; n <= b; n += 1) ra.add(n);
  }
  return [...ra].sort((x, y) => x - y);
}

/**
 * Một chuỗi có PHẢI mã ngắn không — hỏi trước khi thử `JSON.parse`.
 *
 * Tách thành một hàm riêng vì cả hai đầu đều cần: hộp thoại «Nạp lựa chọn» bật/tắt nút theo nó
 * ngay lúc gõ, và `phanTichLuaChon` rẽ nhánh theo nó. Hai bản `startsWith` viết ở hai chỗ là hai
 * chỗ sẽ lệch khi tiền tố đổi.
 */
export function laMaNgan(raw: string): boolean {
  return String(raw ?? '').trim().toUpperCase().startsWith(`${MA_NGAN_PREFIX}:`);
}

/* ================================================================================================
 * TRA BẢNG STT → ẢNH
 * ============================================================================================== */

/** Kết quả đối chiếu một lựa chọn của khách với bản studio. */
export interface KetQuaDoiChieu {
  /** `Photo.id` của những tấm khách chọn mà CÒN trong tài liệu gallery. */
  photoIds: string[];
  /** STT khách chọn mà bản studio không có (khách sửa tay mã ngắn, hoặc file của gallery khác). */
  sttLa: number[];
  /** `photoId → ghi chú` — chỉ những tấm tra ra được. */
  ghiChu: Record<string, string>;
}

/**
 * STT của khách → `photoId` của studio. KHÔNG kiểm ảnh còn trong thư viện hay không — đó là việc
 * của người gọi (store), vì file này không được biết store tồn tại.
 *
 * `sttLa` KHÔNG BAO GIỜ ĐƯỢC NUỐT: một mã dán nhầm từ gallery khác cho ra 80 số không tra được, và
 * nếu hàm này im lặng trả mảng rỗng thì người dùng bấm «Nạp» xong thấy không có gì xảy ra và không
 * biết vì sao. Đếm được thì mới nói được — cùng luật §K6.
 */
export function doiChieuLuaChon(doc: GalleryDoc, lua: LuaChonKhach): KetQuaDoiChieu {
  const bang = new Map<number, AnhGallery>();
  for (const a of doc.anh) bang.set(a.stt, a);

  const photoIds: string[] = [];
  const sttLa: number[] = [];
  const ghiChu: Record<string, string> = {};
  for (const stt of lua.chon) {
    const anh = bang.get(stt);
    if (!anh) {
      sttLa.push(stt);
      continue;
    }
    photoIds.push(anh.photoId);
  }
  /* Ghi chú đi RIÊNG khỏi vòng trên: khách hoàn toàn có thể ghi chú một tấm mà KHÔNG chọn nó
     («tấm này bỏ đi, mắt em nhắm»), và một ghi chú như thế đáng giá đúng bằng ghi chú của tấm được
     chọn. Gắn nó vào vòng «chon» là mất sạch loại ghi chú ấy. */
  for (const [khoa, chu] of Object.entries(lua.ghiChu)) {
    const stt = Number(khoa);
    if (!Number.isFinite(stt)) continue;
    const anh = bang.get(stt);
    if (!anh || !chu.trim()) continue;
    ghiChu[anh.photoId] = chu.trim();
  }
  return { photoIds, sttLa, ghiChu };
}

/* ================================================================================================
 * ƯỚC TÍNH DUNG LƯỢNG — con số phải nói ra TRƯỚC khi bấm xuất
 * ============================================================================================== */

/**
 * KB/ẢNH — ĐO THẬT 23/08 QUA CHÍNH ĐƯỜNG CỦA APP (engine 2.1.0, một job hai kênh, `fastResize`),
 * KHÔNG phải bằng Pillow trần.
 *
 * Vì sao phải phân biệt hai phép đo ấy: bảng Pillow trần của hồ sơ rủi ro cho thumb 320 = 10 KB,
 * còn ĐO THẬT ra **40 KB**. Chênh 30 KB là **EXIF + ICC mà engine chép sang từ ảnh gốc** (bất biến
 * X7 của `_ghi_file_xuat`) — trên một tấm 213×320 thì metadata chiếm 76% dung lượng file. Lấy con
 * số Pillow trần mà hứa với người dùng là hụt 25% trên cả thư mục.
 *
 * Mẫu: 16 ảnh RAW demo (Canon R5m2, ~45 MP), hai lô 8 ảnh.
 *   1600 q80 → 214 KB/ảnh (ảnh ~183 KB + ~31 KB EXIF/ICC)
 *   1200 q78 → 146 KB/ảnh (ảnh ~115 KB + ~31 KB)
 *    320 q70 →  40 KB/ảnh (ảnh   ~9 KB + ~31 KB)  ← metadata át cả ảnh
 * Đổi ảnh mẫu hay đổi đường ghi metadata thì PHẢI đo lại — luật «hằng số sinh ra từ một phép đo».
 */
export const KB_MOI_ANH: Readonly<Record<number, number>> = {
  320: 40,
  1200: 146,
  1600: 214,
};

/**
 * KB/ẢNH khi engine hỗ trợ `exifOut: 'sach'` (bỏ ~29 KB MakerNote/seri, giữ ~2–3 KB EXIF sạch + ICC).
 * Đo thật 23/08 trên cùng bộ 16 ảnh RAW Canon R5m2 (ghi ở `galleryXuat.ts`): thumb 320 từ 42 414 → 12 294 B
 * (~12 KB, −72%); ảnh xem 1200/1600 nhẹ đi đúng phần MakerNote (~28 KB mỗi tấm).
 */
const KB_MOI_ANH_SACH: Readonly<Record<number, number>> = {
  320: 12,
  1200: 118,
  1600: 186,
};

/** Cạnh dài của ảnh xem mà hộp thoại cho chọn. 1600 mặc định, 1200 là «bản nhẹ» cho khách 3G. */
export const KHO_XEM: readonly number[] = [1200, 1600];
/** Cạnh dài ô lưới. KHÔNG cho chọn: nó không phải chỗ để tiết kiệm (xem bảng trên). */
export const KHO_THUMB = 320;

/**
 * Tổng MB ước tính của cả thư mục gallery. Trả MỘT con số để đặt thẳng vào câu «khách sẽ phải tải
 * về {n} MB» — con số đó quyết định khách có mở nổi bằng 3G hay không, và nó phải nằm trên màn
 * hình TRƯỚC nút Xuất chứ không phải trong một file log.
 * `coExifSach = true` khi engine xác nhận cờ `'exifOut'` (đã gỡ MakerNote ở cả ảnh xem lẫn thumb).
 */
export function uocTinhMb(soAnh: number, khoXem: number, coExifSach = false): number {
  const bang = coExifSach ? KB_MOI_ANH_SACH : KB_MOI_ANH;
  const xem = bang[khoXem] ?? bang[1600]!;
  const thumb = bang[KHO_THUMB]!;
  // +1 MB cho HTML/JS/README: trang tự chứa dữ liệu 300 ảnh vẫn dưới 100 KB, nhưng làm tròn LÊN là
  // cách duy nhất để con số trên màn hình không bao giờ nhỏ hơn sự thật.
  return Math.round(((soAnh * (xem + thumb)) / 1024 + 1) * 10) / 10;
}

/**
 * GIÂY/ẢNH — ĐO THẬT 23/08, cùng hai lô trên, engine 2.1.0 trên máy này:
 *   lô A (1600): 8,1 s tấm đầu (nạp model) rồi p50 **3,3 s** · lô B (1200): p50 **6,7 s**.
 * Hai lô khác nhau ở ẢNH chứ không ở khổ — số mặt trong khung mới là thứ quyết định giá, không
 * phải số pixel ghi ra. Nên hằng dưới đây lấy 4 s: gần đầu dải, và một ước tính THẤP hơn sự thật
 * là một lời hứa bị lỡ.
 */
export const GIAY_MOI_ANH = 4;

/**
 * Phút ước tính cho cả lô. Làm tròn LÊN tới phút.
 *
 * VÌ SAO CON SỐ NÀY PHẢI HIỆN RA: 300 ảnh là **17–35 phút** máy chạy. Người dùng bấm «Dựng
 * gallery» rồi đi pha cà phê là chuyện tốt; bấm rồi ngồi chờ 30 giây và tưởng app treo là chuyện
 * xấu — và khoảng cách giữa hai chuyện đó chỉ là một dòng chữ trước nút bấm.
 */
export function uocTinhPhut(soAnh: number): number {
  return Math.max(1, Math.ceil((soAnh * GIAY_MOI_ANH) / 60));
}

/* ================================================================================================
 * MẬT KHẨU — một tấm rèm, và phải gọi đúng tên nó là tấm rèm
 * ============================================================================================== */

/**
 * Băm FNV-1a 32-bit của `mật khẩu + galleryId`, ra hex 8 ký tự.
 *
 * ĐỌC KỸ TRƯỚC KHI DÙNG: đây KHÔNG PHẢI bảo mật, và mã lẫn hộp thoại lẫn README đều phải nói thẳng
 * như thế. Trang chạy bằng `file://` — mọi tấm ảnh nằm sờ sờ trong thư mục `anh/`, ai mở Finder
 * cũng thấy, và bất cứ ai xem mã nguồn trang đều đọc được cả hàm băm này. Cái nó làm được đúng một
 * việc, và việc đó có thật: người thứ ba mở nhầm thư mục (em chồng, kỹ thuật viên sửa máy) không
 * vô tình xem hết ảnh cưới. Gọi nó là «khoá» là nói dối khách hàng.
 *
 * Vì sao vẫn băm chứ không so chuỗi thẳng: mật khẩu người ta đặt thường TRÙNG với mật khẩu họ dùng
 * chỗ khác. Để nguyên văn trong `gallery.js` là phát tán mật khẩu ấy cho mọi người cầm thư mục.
 * Băm không cứu được nội dung ảnh, nhưng cứu được cái mật khẩu.
 *
 * Thuật toán FNV-1a chọn vì nó viết lại được trong 5 dòng JS thuần bên trang khách — không thư
 * viện, không `crypto.subtle` (bất đồng bộ, và trên `file://` của WebKit thì `crypto.subtle` KHÔNG
 * có mặt ở secure context giả). Hai bản phải cho cùng kết quả, nên chúng phải cùng đơn giản.
 */
export function bamMatKhau(matKhau: string, galleryId: string): string {
  const s = `${matKhau}::${galleryId}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    // Math.imul: nhân 32-bit KHÔNG mất chính xác. `h * 16777619` vượt 2^53 và JS làm tròn — hai
    // máy vẫn ra cùng số sai giống nhau, nhưng bản viết tay bên trang khách thì chưa chắc.
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/* ================================================================================================
 * CỬA ĐỌC / GHI TÀI LIỆU STUDIO
 * ============================================================================================== */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Một mục ảnh từ đĩa. Sai tới mức không cứu được ⇒ `null`, người gọi bỏ ĐÚNG mục đó. */
function locAnh(raw: unknown): AnhGallery | null {
  if (!isRecord(raw)) return null;
  const photoId = typeof raw.photoId === 'string' ? raw.photoId : '';
  const stt = typeof raw.stt === 'number' && Number.isFinite(raw.stt) ? Math.floor(raw.stt) : 0;
  const file = typeof raw.file === 'string' ? raw.file : '';
  if (!photoId || stt < 1 || !file) return null;
  const w = typeof raw.w === 'number' && raw.w > 0 ? Math.round(raw.w) : 0;
  const h = typeof raw.h === 'number' && raw.h > 0 ? Math.round(raw.h) : 0;
  return { photoId, stt, file, w, h };
}

/**
 * Chữ → `GalleryDoc` đã kiểm. Cùng ĐỘ NGHIÊM với `parseBuoiChupDoc`:
 *   · khung sai ⇒ NÉM một câu đã dịch;
 *   · TỪNG mục ảnh sai ⇒ bỏ mục đó, cứu phần còn lại. Một dòng rác không được phép làm mất cả bảng
 *     tra 300 tấm — đó là thứ duy nhất biến lựa chọn của khách thành cờ GIỮ.
 */
export function parseGalleryDoc(text: string): GalleryDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(translate(getLang(), 'the file is not valid JSON'));
  }
  if (
    !isRecord(raw) ||
    raw.format !== GALLERY_FORMAT ||
    raw.version !== GALLERY_VERSION ||
    typeof raw.galleryId !== 'string' ||
    !raw.galleryId ||
    !Array.isArray(raw.anh)
  ) {
    throw new Error(translate(getLang(), 'the file is not a saved client gallery'));
  }
  const anh: AnhGallery[] = [];
  const daCo = new Set<number>();
  for (const m of raw.anh) {
    const a = locAnh(m);
    // STT trùng: bản ĐẦU thắng — cùng lẽ với id buổi trùng, chọn một cách xử lý ĐOÁN TRƯỚC ĐƯỢC.
    if (!a || daCo.has(a.stt)) continue;
    daCo.add(a.stt);
    anh.push(a);
  }
  return {
    format: GALLERY_FORMAT,
    version: GALLERY_VERSION,
    galleryId: raw.galleryId,
    buoiId: typeof raw.buoiId === 'string' && raw.buoiId ? raw.buoiId : null,
    tenKhach: typeof raw.tenKhach === 'string' ? raw.tenKhach : '',
    ngayChup: typeof raw.ngayChup === 'string' ? raw.ngayChup : '',
    taoLuc: typeof raw.taoLuc === 'number' && Number.isFinite(raw.taoLuc) ? raw.taoLuc : Date.now(),
    thuMuc: typeof raw.thuMuc === 'string' ? raw.thuMuc : '',
    anh,
    choTaiBanNho: raw.choTaiBanNho === true,
    soToiDa:
      typeof raw.soToiDa === 'number' && Number.isFinite(raw.soToiDa) && raw.soToiDa > 0
        ? Math.floor(raw.soToiDa)
        : null,
    loiNhan: typeof raw.loiNhan === 'string' ? raw.loiNhan : '',
  };
}

/** `GalleryDoc` → chuỗi JSON để ghi đĩa. Một chỗ duy nhất biết cách xếp trường. */
export function stringifyGalleryDoc(doc: GalleryDoc): string {
  return JSON.stringify(doc, null, 1);
}
