/**
 * ĐỌC LỰA CHỌN CỦA KHÁCH — file `.json` hoặc mã ngắn dán tay (mục 8, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO HAI ĐƯỜNG VÀO CHỨ KHÔNG MỘT
 * ================================================================================================
 * Đo thật 23/08 trên hai bộ máy (Chrome `--dump-dom` và WKWebView qua harness Swift): trang mở
 * bằng `file://` KHÔNG `fetch` được file cùng thư mục, và **tải file bằng `<a download>` thì chưa
 * chứng minh được** (Chrome headless không xử lý download, kết quả vô nghĩa cả hai chiều). Nghĩa
 * là đường «khách bấm Xong → tải về `lua-chon.json` → gửi lại studio» có thể chết trên máy khách,
 * và chết theo kiểu tệ nhất: im lặng.
 *
 * Nên trang khách có BA đường trả (tải file · chép mã · ô chữ hiện sẵn mã), và app phải nhận được
 * cả hai HÌNH DẠNG: một file JSON đầy đủ, và một chuỗi `SKY1:…` khách dán từ Zalo. Người dùng
 * không cần biết mình đang ở đường nào — họ dán vào cùng một ô, hoặc chọn cùng một nút.
 *
 * ================================================================================================
 * HÀM THUẦN — cùng luật với `gallery.ts`
 * ================================================================================================
 * Không đĩa, không store. Bộ chọn file (`pickOnePath`) và `setCull` nằm ở người gọi.
 */

import {
  CHON_FORMAT,
  CHON_VERSION,
  giaiNenDai,
  laMaNgan,
  MA_NGAN_ID_LEN,
  MA_NGAN_PREFIX,
  type GalleryDoc,
  type LuaChonKhach,
} from './gallery';
import { getLang, translate } from './i18n';

/**
 * Một lựa chọn đã đọc xong, kèm CÁCH nó tới.
 *
 * `laMaNgan` không phải thông tin trang trí: mã ngắn chỉ mang 6 ký tự đầu của `galleryId`, nên phép
 * so khớp gallery phải khác — so tiền tố chứ không so cả chuỗi. Trộn hai phép so vào một chỗ là
 * hoặc từ chối mọi mã ngắn hợp lệ, hoặc nhận bừa một file `.json` của gallery khác chỉ vì sáu ký tự
 * đầu tình cờ giống nhau.
 */
export interface LuaChonDaDoc {
  lua: LuaChonKhach;
  laMaNgan: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Chuỗi thô (nội dung file, hoặc mã dán) → `LuaChonDaDoc`. NÉM một câu đã dịch khi không đọc được.
 *
 * NÉM CHỨ KHÔNG TRẢ `null`: mọi ca tới được đây đều là «người dùng vừa chủ động đưa một thứ vào»,
 * và một thao tác chủ động không được phép kết thúc bằng «không có gì xảy ra». Câu lỗi phải nói
 * được người dùng cần làm gì tiếp.
 */
export function phanTichLuaChon(raw: string): LuaChonDaDoc {
  const text = String(raw ?? '').trim();
  if (!text) throw new Error(translate(getLang(), 'there is nothing to read — the file or the code is empty'));

  /* ── ĐƯỜNG MÃ NGẮN ─────────────────────────────────────────────────────────────────────────
     Thử TRƯỚC `JSON.parse` vì nó rẻ và vì một mã ngắn không bao giờ là JSON hợp lệ — thứ tự
     ngược lại chỉ đổi một câu lỗi đúng lấy một câu lỗi khó hiểu («Unexpected token S»). */
  if (laMaNgan(text)) {
    // Cắt ĐÚNG hai dấu hai chấm đầu: phần dải STT không chứa dấu hai chấm nào, nhưng một mã bị
    // khách chép dính thêm chữ phía sau thì `split(':')` không giới hạn sẽ vứt mất phần đuôi.
    const dau = text.indexOf(':');
    const hai = text.indexOf(':', dau + 1);
    if (hai < 0) {
      throw new Error(
        translate(getLang(), 'that looks like a short code but it is missing a part — it should look like {sample}', {
          sample: `${MA_NGAN_PREFIX}:abc123:3-7,12`,
        }),
      );
    }
    const id = text.slice(dau + 1, hai).trim();
    const dai = text.slice(hai + 1).trim();
    if (id.length !== MA_NGAN_ID_LEN) {
      throw new Error(
        translate(getLang(), 'that looks like a short code but it is missing a part — it should look like {sample}', {
          sample: `${MA_NGAN_PREFIX}:abc123:3-7,12`,
        }),
      );
    }
    // `giaiNenDai` tự ném câu «đoạn này không đọc được» kèm đúng đoạn hỏng — không bọc lại, vì câu
    // của nó cụ thể hơn bất cứ câu nào viết ở đây.
    const chon = giaiNenDai(dai);
    return {
      laMaNgan: true,
      lua: {
        format: CHON_FORMAT,
        version: CHON_VERSION,
        galleryId: id,
        guiLuc: '',
        chon,
        // Mã ngắn KHÔNG chở ghi chú — trang khách phải nói thẳng điều đó ngay cạnh nút «Chép mã».
        ghiChu: {},
      },
    };
  }

  /* ── ĐƯỜNG FILE JSON ───────────────────────────────────────────────────────────────────── */
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error(
      translate(getLang(), 'this is neither a selection file nor a short code — paste the {prefix}… line, or pick the .json file the client sent', {
        prefix: MA_NGAN_PREFIX,
      }),
    );
  }
  if (!isRecord(doc) || doc.format !== CHON_FORMAT || typeof doc.galleryId !== 'string' || !doc.galleryId) {
    throw new Error(translate(getLang(), 'this JSON file is not a client selection'));
  }
  /* `version` KHÔNG chặn ở đây (khác `parseBuoiChupDoc`): file này do CHÍNH trang web ta phát ra
     ngồi trên máy khách, và một bản app mới đọc file của bản cũ là đường đi bình thường — chứ
     không phải một file lạ cần từ chối. Trường lạ thì bỏ qua, trường thiếu thì mặc định. */

  const chon: number[] = [];
  if (Array.isArray(doc.chon)) {
    for (const n of doc.chon) {
      if (typeof n === 'number' && Number.isFinite(n) && n >= 1) chon.push(Math.floor(n));
    }
  }
  const ghiChu: Record<string, string> = {};
  if (isRecord(doc.ghiChu)) {
    for (const [k, v] of Object.entries(doc.ghiChu)) {
      // Cắt 500 ký tự: ghi chú đi vào sổ buổi chụp (`buoi-chup.json`) và ở lại đó mãi mãi; một ô
      // textarea không giới hạn trên máy khách là một cách vô tình làm phình file sổ của studio.
      if (typeof v === 'string' && v.trim()) ghiChu[k] = v.trim().slice(0, 500);
    }
  }

  return {
    laMaNgan: false,
    lua: {
      format: CHON_FORMAT,
      version: CHON_VERSION,
      galleryId: doc.galleryId,
      guiLuc: typeof doc.guiLuc === 'string' ? doc.guiLuc : '',
      chon: [...new Set(chon)].sort((a, b) => a - b),
      ghiChu,
    },
  };
}

/**
 * Lựa chọn này có phải của gallery `doc` không.
 *
 * TỪ CHỐI THẲNG KHI KHÔNG KHỚP, không «nạp bừa cho chắc»: hai gallery của hai buổi khác nhau có
 * cùng dãy STT 1..N, nên nạp nhầm là gắn cờ GIỮ lên 80 tấm SAI của một buổi khác — và người dùng
 * chỉ phát hiện ra khi đã chỉnh xong. Đây đúng là loại lỗi mà một phép so chuỗi ngăn được.
 */
export function khopGallery(doc: GalleryDoc, ket: LuaChonDaDoc): boolean {
  return ket.laMaNgan
    ? doc.galleryId.slice(0, MA_NGAN_ID_LEN) === ket.lua.galleryId
    : doc.galleryId === ket.lua.galleryId;
}

/**
 * Trong một sổ gallery, tìm cái mà lựa chọn này thuộc về. `null` = không có cái nào khớp.
 *
 * Vì sao app tự tìm thay vì bắt người dùng chọn gallery trước: studio xuất gallery cho khách rồi
 * hai tuần sau mới nhận được file trả lời, lúc đó họ đang mở buổi khác. Bắt họ nhớ «file này thuộc
 * gallery nào» là bắt nhớ đúng thứ mà cái `galleryId` sinh ra để khỏi phải nhớ.
 */
export function timGalleryKhop(docs: readonly GalleryDoc[], ket: LuaChonDaDoc): GalleryDoc | null {
  for (const d of docs) if (khopGallery(d, ket)) return d;
  return null;
}
