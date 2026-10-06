/**
 * TỰ LƯU ALBUM — `sessions/album/<id>.json` + `sessions/album/index.json` (mục 9, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO FILE TRONG appDataDir CHỨ KHÔNG PHẢI localStorage
 * ================================================================================================
 * Cùng phép đo đã quyết cho `retouch-session.json` và `buoi-chup.json` (xem đầu
 * `lib/sessionPersist.ts`), chỉ khác con số: một album 30 trang mang 30 `CollageDoc` đầy đủ ô/ảnh
 * ≈ 150–250 KB, và một studio làm 20 quyển một mùa là vài MB — sát hoặc vượt trần ~5 MB của
 * WKWebView, mà trần đó không báo trước: `setItem` ném đúng lúc kho album đầy nhất.
 *
 * Và lý do khác loại, quan trọng hơn con số: album là VIỆC ĐANG LÀM. Nó thuộc về `sessions/`,
 * cạnh phiên Retouch, phiên Fast Cut và sổ buổi chụp — không thuộc về «thói quen của cái máy».
 *
 * ================================================================================================
 * VÌ SAO MỖI ALBUM MỘT FILE, VÀ VÌ SAO PHẢI CÓ `index.json`
 * ================================================================================================
 * Mỗi album một file: sửa một ô ở quyển A không được phép ghi lại cả kho 20 quyển mỗi giây.
 *
 * Nhưng app KHÔNG CÓ lệnh IPC nào liệt kê thư mục — `cut.rs` chỉ có `save_text_file` /
 * `read_text_file`, và mũi B không được thêm lệnh Rust (ranh giới phiên 3). Không có danh sách
 * thì mở app lên là không biết trên đĩa có quyển nào. Nên có `index.json`: một mục lục nhỏ (id ·
 * tên · buổi · số trang · sửa lúc) đủ để vẽ màn chọn album mà không phải đọc 20 file lớn. Album
 * chỉ được đọc đầy đủ khi người dùng MỞ nó.
 *
 * Mục lục có thể LỆCH với đĩa (ghi file album xong thì app bị giết trước khi ghi mục lục). Luật
 * đọc vì thế khoan dung hai chiều: mục lục trỏ vào file không có ⇒ bỏ mục đó khi mở không được,
 * KHÔNG xoá gì; và mọi lượt ghi album đều ghi lại mục lục ngay sau đó, nên một lần mở-sửa là tự
 * lành.
 *
 * ================================================================================================
 * KHÔNG THÊM MỘT LỆNH IPC NÀO
 * ================================================================================================
 * Đi qua đúng `save_text_file` (nhánh `directory`: tự `create_dir_all`, ghi atomic tmp+rename) và
 * `read_text_file` của `cut.rs`, y như `sessionPersist.ts`. Khác một điểm duy nhất và đó là lý do
 * file này không gọi thẳng ba cửa của `sessionPersist`: album nằm trong THƯ MỤC CON `album/`, mà
 * ba cửa kia chốt cứng thư mục `sessions/` và `save_text_file` từ chối mọi `fileName` có dấu `/`
 * (`is_plain_file_name`). Nên ở đây tự ghép `directory` — cùng lệnh, cùng đảm bảo atomic, chỉ
 * khác một tầng thư mục.
 */

import { parseAlbumDoc, type AlbumDoc } from './album';
import { canPersistSessions } from './sessionPersist';

/** Một dòng mục lục — đủ vẽ màn chọn album, không đủ để mở nó. */
export interface MucAlbum {
  id: string;
  ten: string;
  buoiId: string | null;
  soTrang: number;
  soAnh: number;
  suaLuc: number;
  /**
   * ẢNH BÌA — `photoId` của ô ĐẦU TIÊN có ảnh, trang đầu (08/09).
   *
   * VÌ SAO NẰM TRONG MỤC LỤC chứ không suy lúc vẽ: màn «Tất cả album» bày N thẻ cùng lúc, mà
   * suy bìa đòi MỞ từng quyển — 40 quyển là 40 lượt đọc đĩa cho một màn hình chỉ để xem lướt.
   * Mục lục vốn đã được đọc một lần khi vào màn, nên thêm một chuỗi vào đó là không tốn gì.
   *
   * `undefined` LÀ HỢP LỆ và phải sống mãi: mọi `index.json` ghi trước 08/09 không có trường
   * này, và một quyển rỗng thì cũng không có bìa. Người vẽ rơi về hình dựng từ số liệu như cũ —
   * đó là lý do trường này KHÔNG bắt buộc, và đọc file cũ KHÔNG cần một lượt chuyển đổi nào.
   */
  bia?: string;
}

export interface ChiMucAlbum {
  format: 'sky-album-index';
  version: 1;
  muc: MucAlbum[];
}

const TEN_CHI_MUC = 'index.json';

/**
 * BA câu trả lời cho «mục lục nói gì», không phải hai (ASTRA-AUD-003, 06/09).
 *
 * Bản cũ trả thẳng `MucAlbum[]` và trộn ba tình huống vào cùng một `[]`: chưa có file · file
 * hỏng · đọc thất bại. Cái giá không nằm ở lượt ĐỌC mà ở lượt GHI ngay sau nó — `luuAlbum` lấy
 * `[]` ấy làm NỀN rồi ghi đè mục lục bằng đúng MỘT dòng của quyển đang lưu. Một lượt tự-lưu
 * trên máy mà `index.json` tạm thời đọc không được là xoá sổ danh mục của cả studio khỏi màn
 * chọn album (file quyển vẫn còn trên đĩa, nhưng không có cửa nào mở chúng nữa).
 */
export type KetQuaChiMuc =
  /** Đọc được — kể cả `[]` khi file chưa từng tồn tại. */
  | { trangThai: 'doc-duoc'; muc: MucAlbum[] }
  /** Có file nhưng không đọc/không hiểu được: quyền, I/O, JSON hỏng. KHÔNG được ghi đè mù. */
  | { trangThai: 'khong-doc-duoc'; muc: null };

/**
 * Kết quả THẬT của `luuAlbum` — hai file, hai kết quả, không rút thành một `boolean`.
 *
 * `'ok'`            cả quyển lẫn mục lục đã nằm trên đĩa.
 * `'loi-album'`     không ghi nổi file quyển — không có gì được lưu.
 * `'loi-chi-muc'`   quyển ĐÃ ghi, mục lục thì chưa: mở lại app quyển vẫn còn trên đĩa nhưng có
 *                   thể không hiện trong danh sách. Đây chính là ca mà bản cũ báo «Đã lưu».
 */
export type KetQuaLuu = 'ok' | 'loi-album' | 'loi-chi-muc';

/* ================================================================================================
 * ĐƯỜNG DẪN
 * ============================================================================================== */

let thuMucPromise: Promise<string> | null = null;

/** `~/Library/Application Support/<bundle>/sessions/album` — hỏi Rust MỘT lần rồi nhớ. */
async function thuMucAlbum(): Promise<string> {
  if (!thuMucPromise) {
    thuMucPromise = (async () => {
      const { appDataDir, join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
      return join(await appDataDir(), 'sessions', 'album');
    })();
  }
  return thuMucPromise;
}

async function goiTauri<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return core.invoke<T>(cmd, args);
}

/**
 * `id` → tên file an toàn. Lọc thành token `[A-Za-z0-9_-]` chứ không tin: id do app sinh
 * (`taoIdAlbum`) nhưng nó cũng đi qua file JSON mà tay người sửa được, và ở đây nó THÀNH TÊN
 * FILE — chỗ kinh điển để một `../` đi ra ngoài thư mục. Rust cũng từ chối lần hai
 * (`is_plain_file_name`), nhưng lọc ở đây để lỗi là «không lưu được album» chứ không phải một
 * câu lỗi Rust khó hiểu.
 */
function tenFile(id: string): string | null {
  const token = id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
  return token && token === id ? `${token}.json` : null;
}

/* ================================================================================================
 * BA CỬA CHẠM ĐĨA
 * ============================================================================================== */

async function ghi(ten: string, noiDung: string): Promise<boolean> {
  if (!canPersistSessions()) return false;
  try {
    await goiTauri<string | null>('save_text_file', {
      fileName: ten,
      contents: noiDung,
      directory: await thuMucAlbum(),
    });
    return true;
  } catch {
    /* Đĩa đầy / quyền / bản web — người gọi KHÔNG toast: tự lưu chạy mỗi ~1 s và một toast lỗi
       lặp mỗi giây là tra tấn. Album vẫn sống trong RAM, lượt ghi sau có thể lại được. */
    return false;
  }
}

/**
 * «Không có file» KHÁC «không đọc được file» — và đây là chỗ duy nhất phân biệt được.
 *
 * `read_text_file` của `cut.rs` trả `Result<String, String>`, tức phía TS chỉ nhận một CÂU. Câu
 * ấy do `format!("Could not read {}: {e}", …)` dựng, với `{e}` là `std::io::Error` — và
 * `io::Error` LUÔN gắn đuôi `(os error N)` cho lỗi hệ điều hành, bất kể ngôn ngữ máy (phần chữ
 * do `strerror` sinh có thể đổi theo locale, đuôi số thì do chính Rust in ra). Nên đuôi số là
 * thứ duy nhất đáng bắt: **2** = ENOENT / ERROR_FILE_NOT_FOUND, **3** = ERROR_PATH_NOT_FOUND
 * của Windows (thư mục `sessions/album` chưa được `save_text_file` tạo lần nào).
 *
 * KHÔNG nhận diện được thì rơi về «đọc không được» — hướng an toàn: cùng lắm là một dòng cảnh
 * báo thừa, còn đoán nhầm theo hướng kia là ghi đè một mục lục chưa đọc được.
 */
function laChuaCoFile(loi: unknown): boolean {
  const s = loi instanceof Error ? loi.message : String(loi ?? '');
  return /\(os error [23]\)/.test(s);
}

type KetQuaDoc =
  | { trangThai: 'co'; text: string }
  /** Không có file, hoặc file rỗng (nghĩa đen của «đã xoá» ở tầng này). */
  | { trangThai: 'trong' }
  | { trangThai: 'loi'; loi: string };

async function doc(ten: string): Promise<KetQuaDoc> {
  if (!canPersistSessions()) return { trangThai: 'trong' };
  try {
    const { join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
    const path = await join(await thuMucAlbum(), ten);
    const text = await goiTauri<string>('read_text_file', { path });
    return text.trim() ? { trangThai: 'co', text } : { trangThai: 'trong' };
  } catch (e) {
    if (laChuaCoFile(e)) return { trangThai: 'trong' };
    return { trangThai: 'loi', loi: e instanceof Error ? e.message : String(e) };
  }
}

/* ================================================================================================
 * MỤC LỤC
 * ============================================================================================== */

export function mucTuAlbum(a: AlbumDoc): MucAlbum {
  let soAnh = 0;
  /* Bìa = ô ĐẦU TIÊN có ảnh, đi theo đúng thứ tự trang rồi tới thứ tự ô — tức đúng tấm người
     dùng thấy đầu tiên khi mở quyển. Không chọn «ảnh đẹp nhất»: không có định nghĩa nào cho
     điều đó, và một bìa đổi theo thuật toán là một bìa người dùng không đoán được. */
  let bia: string | undefined;
  for (const t of a.trang) {
    for (const o of t.doc.tiles) {
      if (!o.photoId) continue;
      soAnh += 1;
      bia ??= o.photoId;
    }
  }
  return {
    id: a.id, ten: a.ten, buoiId: a.buoiId, soTrang: a.trang.length, soAnh, suaLuc: a.suaLuc,
    ...(bia ? { bia } : {}),
  };
}

/**
 * Đọc mục lục, nói rõ ĐỌC ĐƯỢC hay KHÔNG. `{doc-duoc, []}` = chưa có album nào — trạng thái
 * HỢP LỆ, không phải lỗi. Xem `KetQuaChiMuc` để biết vì sao phải tách hai câu ấy.
 */
export async function docChiMuc(): Promise<KetQuaChiMuc> {
  const kq = await doc(TEN_CHI_MUC);
  if (kq.trangThai === 'loi') return { trangThai: 'khong-doc-duoc', muc: null };
  if (kq.trangThai === 'trong') return { trangThai: 'doc-duoc', muc: [] };
  const text = kq.text;
  try {
    const raw: unknown = JSON.parse(text);
    /* JSON hợp lệ nhưng KHÔNG PHẢI một mục lục (object lạ, `muc` không phải mảng) là file hỏng,
       không phải «kho rỗng» — cùng đường xử lý với parse lỗi ở `catch`. */
    if (typeof raw !== 'object' || raw === null) return { trangThai: 'khong-doc-duoc', muc: null };
    const muc = (raw as { muc?: unknown }).muc;
    if (!Array.isArray(muc)) return { trangThai: 'khong-doc-duoc', muc: null };
    const ra: MucAlbum[] = [];
    for (const m of muc) {
      if (typeof m !== 'object' || m === null) continue;
      const x = m as Record<string, unknown>;
      if (typeof x.id !== 'string' || !x.id) continue;
      ra.push({
        id: x.id,
        ten: typeof x.ten === 'string' && x.ten ? x.ten : 'Album',
        buoiId: typeof x.buoiId === 'string' && x.buoiId ? x.buoiId : null,
        soTrang: typeof x.soTrang === 'number' ? x.soTrang : 0,
        soAnh: typeof x.soAnh === 'number' ? x.soAnh : 0,
        suaLuc: typeof x.suaLuc === 'number' ? x.suaLuc : 0,
        // Vắng = file ghi trước 08/09, hoặc quyển rỗng. Cả hai đều hợp lệ — xem docstring `bia`.
        ...(typeof x.bia === 'string' && x.bia ? { bia: x.bia } : {}),
      });
    }
    // Mới sửa đứng trước — đó là quyển người ta muốn mở lại.
    return { trangThai: 'doc-duoc', muc: ra.sort((a, b) => b.suaLuc - a.suaLuc) };
  } catch {
    /* Mục lục hỏng KHÔNG được kéo cả tính năng xuống — nhưng cũng KHÔNG được im lặng thành `[]`:
       lượt ghi kế tiếp sẽ lấy `[]` ấy làm nền. `luuAlbum` dựng lại mục lục từ danh mục mà app
       còn nhớ, chứ không dựng từ con số không. File album trên đĩa vẫn còn nguyên. */
    return { trangThai: 'khong-doc-duoc', muc: null };
  }
}

/**
 * Cửa MỎNG cho người gọi chỉ cần danh sách để VẼ (màn chọn album): đọc không được ⇒ `[]`, y như
 * bản cũ. Mọi đường GHI phải đi qua `docChiMuc` — xem `KetQuaChiMuc`.
 */
export async function napChiMuc(): Promise<MucAlbum[]> {
  return (await docChiMuc()).muc ?? [];
}

export async function ghiChiMuc(muc: readonly MucAlbum[]): Promise<boolean> {
  const doc_: ChiMucAlbum = { format: 'sky-album-index', version: 1, muc: [...muc] };
  return ghi(TEN_CHI_MUC, JSON.stringify(doc_));
}

/* ================================================================================================
 * ALBUM
 * ============================================================================================== */

/**
 * Đọc MỘT album. `null` = không có file / file rỗng. NÉM khi file có mà hỏng — hoặc khi đĩa từ
 * chối đọc (quyền, I/O): bản cũ nuốt cả hai thành `null`, và người dùng nhận câu «quyển này
 * không còn trên đĩa» cho một quyển vẫn nằm nguyên ở đó, chỉ là ổ ngoài chưa gắn (AUD-003).
 */
export async function napAlbum(id: string): Promise<AlbumDoc | null> {
  const ten = tenFile(id);
  if (!ten) return null;
  const kq = await doc(ten);
  if (kq.trangThai === 'loi') throw new Error(kq.loi);
  if (kq.trangThai === 'trong') return null;
  return parseAlbumDoc(kq.text);
}

/** Ghi MỘT album (không đụng mục lục — `luuAlbum` bên dưới lo cả hai). */
export async function ghiAlbum(a: AlbumDoc): Promise<boolean> {
  const ten = tenFile(a.id);
  if (!ten) return false;
  return ghi(ten, JSON.stringify(a));
}

/**
 * NỀN để dựng lại mục lục. «ĐỌC RA RỖNG» KHÔNG PHẢI BẰNG CHỨNG KHO RỖNG.
 *
 * `docChiMuc` trả `{doc-duoc, []}` cho HAI sự thật khác hẳn nhau, vì `laChuaCoFile` chỉ nhìn
 * thấy `os error 2`: kho chưa từng có quyển nào — và mục lục vừa bị ĐỔI TÊN / dời khỏi thư mục.
 * Đo 08/09 trên chính máy này: `hdiutil detach -force` một ổ rồi đọc file trên nó cũng trả đúng
 * **errno 2**, không phải EIO; nên «không thấy file» không hề đồng nghĩa «không có gì».
 *
 * Lấy `[]` ấy làm nền là ghi đè mục lục bằng ĐÚNG MỘT DÒNG của quyển đang lưu — chính cái hại
 * mà AUD-003 đã chữa cho nhánh «đọc không được», chỉ khác cửa vào: nhánh kia được `kq.muc ===
 * null` chặn, nhánh này lọt vì `[]` không phải `null`.
 *
 * SỐ ĐO (`check-album-loi.ts` LG-13, đối chứng dương cùng lượt: mục lục còn nguyên ⇒ 3 → 4):
 * app nhớ 3 quyển, đổi tên `index.json`, lưu quyển thứ tư ⇒ **trước: 1 dòng** và `luuAlbum`
 * vẫn trả `'ok'` (màn hình nói «Đã lưu») · **sau: 4 dòng**. Đây đúng bước «đổi tên mục lục» của
 * phép thử tay K10.
 *
 * Ranh giới không đổi so với AUD-003: app KHÔNG nhớ gì thì vẫn không có gì để dựng lại, và `[]`
 * lúc ấy đúng là câu trả lời thật.
 */
function nenChiMuc(
  doc: MucAlbum[] | null,
  mucBiet: readonly MucAlbum[],
): readonly MucAlbum[] {
  return doc && doc.length ? doc : mucBiet;
}


/**
 * Ghi album + cập nhật mục lục. THỨ TỰ CÓ Ý NGHĨA: album trước, mục lục sau.
 *
 * Bị giết giữa hai lượt ghi thì trên đĩa có một file album mới mà mục lục chưa biết — mất một
 * dòng trong danh sách, KHÔNG mất quyển. Ngược lại (mục lục trước) là mục lục trỏ vào một file
 * chưa tồn tại: người dùng bấm mở và nhận một lỗi.
 */
export async function luuAlbum(
  a: AlbumDoc,
  mucBiet: readonly MucAlbum[] = [],
): Promise<KetQuaLuu> {
  if (!(await ghiAlbum(a))) return 'loi-album';
  const kq = await docChiMuc();
  if (kq.muc === null) {
    /* MỤC LỤC ĐỌC KHÔNG ĐƯỢC (quyền, I/O, JSON hỏng). Hai đường, và ranh giới giữa chúng là
       «app còn nhớ được gì»:
       · Còn nhớ (`mucBiet` = `danhSach` của store, chính là mục lục đã đọc thành công lúc mở
         màn Album) ⇒ DỰNG LẠI từ trí nhớ ấy. Đây đúng là lời hứa tự-lành ở đầu file, chỉ khác
         bản cũ ở chỗ nó lành bằng CẢ danh mục chứ không bằng mỗi quyển đang mở.
       · Không nhớ gì ⇒ KHÔNG GHI. Ghi một mục lục một dòng đè lên một file chưa đọc được là
         xoá sổ những quyển mà chính app cũng chưa biết tên. Quyển vừa lưu vẫn nằm nguyên trên
         đĩa; lượt đọc thành công đầu tiên sẽ dựng lại mục lục. */
    if (mucBiet.length === 0) return 'loi-chi-muc';
  }
  const khac = nenChiMuc(kq.muc, mucBiet).filter((m) => m.id !== a.id);
  if (!(await ghiChiMuc([mucTuAlbum(a), ...khac]))) return 'loi-chi-muc';
  return 'ok';
}

/**
 * Xoá một album: ghi file rỗng (nghĩa đen của «xoá» ở tầng này — xem `clearSessionFile`) rồi bỏ
 * dòng khỏi mục lục. `mucBiet` cùng vai trò như ở `luuAlbum`: mục lục đọc không được thì dựng
 * lại từ trí nhớ của app, và không nhớ gì thì KHÔNG ghi đè.
 */
export async function xoaAlbumTrenDia(
  id: string,
  mucBiet: readonly MucAlbum[] = [],
): Promise<void> {
  const ten = tenFile(id);
  if (ten) await ghi(ten, '');
  const kq = await docChiMuc();
  if (kq.muc === null && mucBiet.length === 0) return;
  /* Cùng cái bẫy `[]` như `luuAlbum` — xem `nenChiMuc`. Ở đường XOÁ nó còn hại hơn: nền `[]`
     lọc đi một id vẫn là `[]`, tức mục lục bị ghi RỖNG HẲN, mất dòng của mọi quyển khác. */
  await ghiChiMuc(nenChiMuc(kq.muc, mucBiet).filter((m) => m.id !== id));
}
