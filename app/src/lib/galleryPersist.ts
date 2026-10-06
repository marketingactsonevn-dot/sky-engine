/**
 * SỔ GALLERY TRÊN ĐĨA — `sessions/gallery/<galleryId>.json` (mục 8, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO PHẢI LƯU, VÀ VÌ SAO LƯU Ở ĐÂY
 * ================================================================================================
 * Bảng tra `STT → photoId` là thứ DUY NHẤT biến «khách chọn tấm 12» thành «gắn cờ GIỮ lên
 * /Users/…/DSC_0431.NEF». Nó phải sống lâu hơn một phiên app rất nhiều: studio xuất gallery hôm
 * nay, khách trả lời sau HAI TUẦN. Giữ trong RAM là mất, giữ trong `retouch-session.json` cũng
 * mất (file đó chỉ nhớ ảnh ĐANG MỞ).
 *
 * Con số: 300 dòng × ~120 B ≈ 36 KB một gallery; một studio 40 buổi một quý là vài MB — vượt trần
 * ~5 MB của localStorage trên WKWebView, và vượt đúng vào lúc sổ đầy nhất. Cùng lý lẽ đã quyết cho
 * `buoi-chup.json`, chỉ nhân lên theo số gallery. Chỗ của nó là `sessions/`.
 *
 * ================================================================================================
 * VÌ SAO KHÔNG ĐI QUA `saveSessionFile` CỦA `sessionPersist.ts`
 * ================================================================================================
 * Muốn đi, nhưng KHÔNG ĐI ĐƯỢC, và lý do nằm ở tầng Rust: `save_text_file` từ chối mọi `fileName`
 * có dấu `/` (`is_plain_file_name` trong `cut.rs`), còn `saveSessionFile` thì chỉ nhận một cái TÊN
 * và tự ghép vào đúng `sessions/`. Không có cửa nào truyền được một thư mục con.
 *
 * Ba lựa chọn, và vì sao chọn cái này:
 *   · đổi `sessionPersist.ts` để nhận thư mục con — file ấy nằm ngoài ranh giới của mũi A đợt này
 *     (nó là tầng chung của cả Retouch lẫn Fast Cut), và đổi một tầng chung để phục vụ một tính
 *     năng là cách một tầng chung bắt đầu mục ruỗng;
 *   · nhét mọi gallery vào MỘT file `sessions/gallery.json` — đọc/ghi cả sổ mỗi lần đụng một
 *     gallery, và 40 gallery × 36 KB là 1,4 MB ghi lại cho một cú sửa lời nhắn;
 *   · **tự ghép đường dẫn `sessions/gallery/` rồi gọi thẳng `save_text_file` với `directory`** —
 *     đúng cái mà `sessionPersist` cũng làm bên trong, chỉ khác một đoạn đường dẫn. `create_dir_all`
 *     của nhánh `directory` tự tạo thư mục, và cú ghi là ATOMIC (tmp + rename, 19/08).
 * Đánh đổi phải nói ra: hai chỗ trong app cùng biết cách tìm `appDataDir()/sessions`. Nếu chỗ ấy
 * đổi thì phải sửa hai file — nên tên thư mục `sessions` được viết một lần ở hằng dưới đây và
 * KHÔNG lặp lại ở đâu nữa trong file này.
 *
 * ================================================================================================
 * BẢN WEB (dev `vite --host`) KHÔNG CÓ ĐĨA
 * ================================================================================================
 * Mọi hàm ở đây trả `null` / `false` một cách êm ái, đúng khuôn `sessionPersist`. Gallery vẫn dựng
 * được trong RAM để thử giao diện; chỉ là không nhớ qua lần mở sau — và trên bản web thì không có
 * thư mục nào để mà giao cho khách, nên không mất gì thật.
 */

import { parseGalleryDoc, stringifyGalleryDoc, type GalleryDoc } from './gallery';
import { getLang, translate } from './i18n';
import { canPersistSessions } from './sessionPersist';

/** Cùng thư mục với `retouch-session.json` / `buoi-chup.json`, thêm một tầng con của riêng mũi A. */
const THU_MUC_PHIEN = 'sessions';
const THU_MUC_CON = 'gallery';

async function invokeTauri<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return core.invoke<T>(cmd, args);
}

/** `~/Library/Application Support/<bundle>/sessions/gallery`. Hỏi Rust MỘT lần rồi nhớ. */
let thuMucPromise: Promise<string> | null = null;
async function thuMuc(): Promise<string> {
  if (!thuMucPromise) {
    thuMucPromise = (async () => {
      const { appDataDir, join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
      return join(await appDataDir(), THU_MUC_PHIEN, THU_MUC_CON);
    })();
  }
  return thuMucPromise;
}

/**
 * Tên file của một gallery. `galleryId` do `taoIdGallery()` sinh nên đã an toàn, nhưng lọc lại một
 * lần nữa ở CỬA GHI: id có thể tới từ một file `.json` người dùng sửa tay, và một `../` trong đó là
 * một lượt ghi ra ngoài thư mục phiên. Rust cũng chặn (`is_plain_file_name`), nhưng «hai lớp kiểm
 * cho một đường ghi file» là luật đã trả giá ở `thuMucCon` của khuôn xuất.
 */
function tenFile(galleryId: string): string {
  return `${galleryId.replace(/[^a-zA-Z0-9_-]/g, '')}.json`;
}

/* ================================================================================================
 * MỤC LỤC — vì sao một danh sách id lại nằm ở localStorage
 * ============================================================================================== */

/**
 * Danh sách MỌI galleryId đã xuất trên MÁY NÀY.
 *
 * VÌ SAO PHẢI CÓ, và đây là một lỗ hổng đã suýt lọt: `BuoiChup.galleryIds` chỉ nhớ được gallery
 * của một buổi — nhưng «KHÔNG BUỔI» là trạng thái mặc định của app và là đường của phần lớn người
 * dùng (bất biến 2, `lib/buoiChup.ts`). Xuất gallery khi chưa mở buổi nào thì id không được ghi
 * vào đâu cả, và hai tuần sau hộp «Nạp lựa chọn» không có gì để dò — file `sessions/gallery/*.json`
 * nằm đó mà không ai biết tên nó.
 *
 * VÌ SAO localStorage CHỨ KHÔNG PHẢI MỘT FILE NỮA: đây là một MẢNG ID, không phải dữ liệu việc
 * đang làm — 200 id × ~20 ký tự ≈ 4 KB, xa trần ~5 MB của WKWebView (khác hẳn bản thân các
 * `GalleryDoc`, mỗi cái ~36 KB, thứ bắt buộc phải nằm trong `sessions/`). Và nó là «thói quen của
 * cái máy này», đúng chỗ mà `exportName`/`exportPrefs`/`khuonXuat` đang ở.
 *
 * MẤT MỤC LỤC KHÔNG MẤT GALLERY: file doc vẫn trên đĩa, và một gallery của buổi thì vẫn tra được
 * qua `BuoiChup.galleryIds`. Nên mọi lỗi ở đây đều nuốt êm.
 */
export const GALLERY_MUC_LUC_KEY = 'retouch.galleryIds.v1';
/** Trần mục lục. Studio 40 buổi/quý × vài gallery — 200 là hơn một năm, và cắt CŨ trước. */
const TRAN_MUC_LUC = 200;

export function docMucLucGallery(): string[] {
  try {
    const raw = localStorage.getItem(GALLERY_MUC_LUC_KEY);
    if (!raw) return [];
    const ds = JSON.parse(raw);
    return Array.isArray(ds) ? ds.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];
  } catch {
    return [];
  }
}

function themVaoMucLuc(galleryId: string): void {
  try {
    const ds = docMucLucGallery().filter((id) => id !== galleryId);
    ds.push(galleryId);
    localStorage.setItem(GALLERY_MUC_LUC_KEY, JSON.stringify(ds.slice(-TRAN_MUC_LUC)));
  } catch {
    /* Quota đầy / Safari riêng tư: gallery vẫn xuất xong và vẫn nằm trên đĩa. Không toast — lượt
       xuất sau có thể lại ghi được, và một dòng đỏ ở đây nói về một thứ người dùng không sửa được. */
  }
}

/** Ghi một gallery. `false` = bản web / không ghi được — người gọi phải NÓI RA, xem `galleryXuat`. */
export async function luuGallery(doc: GalleryDoc): Promise<boolean> {
  if (!canPersistSessions()) return false;
  const ten = tenFile(doc.galleryId);
  if (ten === '.json') return false; // id rỗng sau khi lọc — không có gì để đặt tên
  try {
    await invokeTauri<string | null>('save_text_file', {
      fileName: ten,
      contents: stringifyGalleryDoc(doc),
      directory: await thuMuc(),
    });
    // Mục lục ghi SAU khi doc đã nằm trên đĩa: một id trong mục lục mà không có file là một lượt
    // đọc trượt ở hộp «Nạp lựa chọn» — vô hại nhưng vô ích, và tránh được bằng đúng thứ tự này.
    themVaoMucLuc(doc.galleryId);
    return true;
  } catch {
    return false;
  }
}

/** Đọc một gallery theo id. `null` = không có / hỏng / bản web — ba ca, một nghĩa với người gọi. */
export async function docGallery(galleryId: string): Promise<GalleryDoc | null> {
  if (!canPersistSessions()) return null;
  try {
    const { join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
    const path = await join(await thuMuc(), tenFile(galleryId));
    const text = await invokeTauri<string>('read_text_file', { path });
    return text.trim() ? parseGalleryDoc(text) : null;
  } catch {
    return null;
  }
}

/**
 * Đọc NHIỀU gallery theo danh sách id — dùng cho «nạp lựa chọn»: app phải tự tìm gallery nào khớp
 * với file khách gửi (xem `timGalleryKhop`), và danh sách id nằm sẵn ở `BuoiChup.galleryIds`.
 *
 * MỘT ID HỎNG KHÔNG ĐƯỢC KÉO CẢ LÔ XUỐNG: `Promise.all` với một nhánh ném là mất hết. Ở đây mỗi
 * nhánh tự nuốt lỗi của mình (`docGallery` đã trả `null`), và kết quả chỉ gồm những cái đọc được.
 * Id treo là chuyện BÌNH THƯỜNG: người dùng xoá tay file trong `sessions/gallery/`, hoặc chép phiên
 * sang máy khác.
 */
export async function docNhieuGallery(ids: readonly string[]): Promise<GalleryDoc[]> {
  const ra = await Promise.all([...new Set(ids)].map((id) => docGallery(id)));
  return ra.filter((d): d is GalleryDoc => d !== null);
}

/**
 * Đọc NGUYÊN VĂN một file lựa chọn khách vừa chọn bằng hộp thoại (`pickOnePath` trả ĐƯỜNG DẪN chứ
 * không trả nội dung).
 *
 * Đặt ở file này chứ không ở hộp thoại vì đây là một lượt chạm ĐĨA, và cả mũi A chỉ có đúng file
 * này được phép chạm đĩa. Ném khi không đọc được: người dùng vừa chủ động chọn một file, nên «im
 * lặng không có gì xảy ra» là kết cục duy nhất không được phép.
 */
export async function docFileChon(path: string): Promise<string> {
  if (!canPersistSessions()) {
    throw new Error(
      translate(getLang(), 'This build cannot read files from disk — paste the short code instead.'),
    );
  }
  return invokeTauri<string>('read_text_file', { path });
}
