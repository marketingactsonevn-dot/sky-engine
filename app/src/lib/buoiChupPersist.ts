/**
 * TỰ LƯU SỔ BUỔI CHỤP — `sessions/buoi-chup.json` (mục 7, phiên 2).
 *
 * ================================================================================================
 * VÌ SAO FILE TRONG appDataDir CHỨ KHÔNG PHẢI localStorage
 * ================================================================================================
 * Cùng phép đo đã quyết cho `retouch-session.json` (xem đầu `lib/sessionPersist.ts`), chỉ nhân
 * lên theo số buổi: bản đồ `cull` của MỘT buổi 300 ảnh đã là ~15 KB, và một studio chạy 40 buổi
 * một quý là hàng trăm KB tới vài MB — sát hoặc vượt trần ~5 MB của WKWebView. Mà cái trần ấy
 * không báo trước: `setItem` ném `QuotaExceededError` đúng lúc sổ khách đầy nhất, tức lúc mất
 * nó đau nhất.
 *
 * Và một lý do KHÁC LOẠI, quan trọng hơn con số: buổi chụp là VIỆC ĐANG LÀM, không phải cấu hình
 * của cái máy. Khuôn tên file (`exportName.ts`), thiết lập xuất (`exportPrefs.ts`), khuôn xuất
 * theo kênh (mũi A) đều là thói quen của MÁY nên chúng ở localStorage và cố ý sống qua «xoá
 * phiên». Sổ khách thì đi cùng công việc — nó thuộc về `sessions/`, cạnh phiên Retouch và phiên
 * Fast Cut.
 *
 * KHÔNG THÊM MỘT LỆNH IPC RUST NÀO: đi qua đúng ba cửa sẵn có của `sessionPersist.ts`
 * (`saveSessionFile` / `loadSessionFile` / `clearSessionFile`), vốn đã mượn `save_text_file` /
 * `read_text_file` của `cut.rs`. Mọi đánh đổi của chúng (ghi không atomic, «xoá» = ghi chuỗi
 * rỗng, bản web no-op) đã ghi ở đầu file đó và áp nguyên vào đây.
 *
 * ================================================================================================
 * HAI ĐIỀU FILE NÀY KHÔNG BAO GIỜ LÀM
 * ================================================================================================
 *  1. **Không tự tạo buổi.** Không có bước di trú nào biến thư viện đang mở thành «Buổi #1» lúc
 *     mở app. Buổi đầu tiên chỉ ra đời khi người dùng tự bấm (§4.4 hợp đồng dữ liệu). Vắng file
 *     `buoi-chup.json` là TRẠNG THÁI HỢP LỆ, không phải lỗi, và là đường của 100% người dùng ở
 *     lần mở app đầu tiên sau bản này.
 *  2. **Không xoá ảnh, không xoá file phiên.** Khác `writeRetouchSessionNow` (có nhánh wipe khi
 *     người dùng chủ động «Xoá hết»), sổ buổi KHÔNG có nhánh nào tự xoá: xoá hết ảnh không có
 *     nghĩa là xoá sổ khách. Sổ chỉ rỗng đi khi người dùng xoá từng buổi bằng tay.
 */

import {
  buildBuoiChupDoc,
  nenNhayDangChinh,
  parseBuoiChupDoc,
  timBuoi,
  type BuoiChupDoc,
} from './buoiChup';
import { getLang, translate } from './i18n';
import { registerFlushOnClose } from './flushOnClose';
import {
  canPersistSessions,
  docFilePhien,
  saveSessionFile,
} from './sessionPersist';
import { retouchRestoreDone, useStore } from '../store/useStore';

export const BUOI_CHUP_FILE = 'buoi-chup.json';

/**
 * Debounce ghi. NGẮN hơn 800 ms của phiên Retouch một cách cố ý: doc này nhỏ (một sổ 40 buổi
 * ~vài trăm KB kể cả cull, so với ~1,6 MB của 300 ảnh × params), và nội dung nó thay đổi theo CÚ
 * BẤM (đổi trạng thái, gõ ghi chú, gắn cờ) chứ không theo px kéo — không có nhịp nào để gộp.
 */
const BUOI_SAVE_DEBOUNCE_MS = 400;

let inited = false;
let saveTimer: number | null = null;
/** Chuỗi doc ĐÃ ghi lần trước — cùng phép so của `writeRetouchSessionNow`, cùng lý do: `buois`
 *  đổi tham chiếu theo mọi cú `set` chạm nó, nội dung đáng lưu thì thường không. */
let lastWritten: string | null = null;
/** Ghi NỐI ĐUÔI, không chồng: hai lần invoke song song có thể đáp xuống đĩa sai thứ tự. */
let writeChain: Promise<void> = Promise.resolve();
/** Đọc file xong chưa — trước lúc đó tuyệt đối không được ghi (xem `scheduleSave`). */
let daNap = false;

function scheduleSave(): void {
  /* CHỐT SỐNG CÒN: chưa nạp xong thì KHÔNG ghi. State lúc này là `{ buois: [], buoiId: null }`
     mặc định, và một lượt ghi ở đây đè sổ khách của cả studio bằng một mảng rỗng — đúng loại lỗi
     mà bản trước của `writeRetouchSessionNow` đã dính (nhánh clear chạy oan, xem cờ
     `retouchDeliberateClear`). Ở đây rẻ hơn nhiều: chỉ cần một cái cổng. */
  if (!daNap) return;
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    writeChain = writeChain.then(writeNow);
  }, BUOI_SAVE_DEBOUNCE_MS);
}

async function writeNow(): Promise<void> {
  const { buois, buoiId } = useStore.getState();
  const doc = buildBuoiChupDoc(buois, buoiId);
  const signature = JSON.stringify(doc);
  if (signature === lastWritten) return;
  /* Sổ RỖNG vẫn ghi — khác hẳn phiên Retouch. Người dùng xoá buổi cuối cùng thì file phải phản
     ánh điều đó; không ghi là lần mở app sau buổi đã xoá sống lại. Không có nhánh «xoá file»
     nào cả: một file `{buois: []}` nói đúng sự thật và tốn 60 byte. */
  const ok = await saveSessionFile(
    BUOI_CHUP_FILE,
    // `savedAt` đắp vào LÚC GHI, không nằm trong doc — nằm trong là chữ ký đổi mỗi lần dựng và
    // phép so ngay trên thành vô dụng.
    JSON.stringify({ ...doc, savedAt: new Date().toISOString() }),
  );
  if (ok) lastWritten = signature;
}

/**
 * Đọc sổ từ đĩa. `null` = «chưa có sổ / bản web» — im lặng, đó là đường bình thường.
 * File hỏng ⇒ MỘT toast đã dịch rồi coi như chưa có sổ; tuyệt đối không màn trắng.
 */
async function readDoc(): Promise<BuoiChupDoc | null> {
  /* ĐỌC KHÔNG ĐƯỢC ≠ CHƯA CÓ (12/09): file CÓ trên đĩa mà đọc không nổi phải nói ra, không thì
     Boss thấy trống trơn và kết luận mất việc trong khi JSON vẫn nằm nguyên đó. */
  const { text, loi } = await docFilePhien(BUOI_CHUP_FILE);
  if (loi) {
    useStore.getState().pushToast(
      'warn',
      translate(getLang(), 'Could not read the shoot list: {error}', { error: loi }),
    );
    return null;
  }
  if (!text) return null;
  try {
    return parseBuoiChupDoc(text);
  } catch (error) {
    useStore.getState().pushToast(
      'warn',
      translate(getLang(), 'Could not read the shoot list: {error}', {
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return null;
  }
}

/**
 * TỰ NHẢY «ĐANG CHỈNH» khi buổi đang mở có tấm đầu tiên dirty (hành vi đích (c)).
 *
 * Ở TẦNG SUBSCRIBE chứ không nhét vào `setParam`: `dirty` được ghi ở SÁU chỗ khác nhau trong
 * store (setParam, applyTabPreset, pasteEdits, undo/redo, restoreSession, updateCollage), và một
 * luật nghiệp vụ rải sáu chỗ là một luật sẽ thiếu ở chỗ thứ bảy. Ở đây nó đọc kết quả cuối cùng,
 * bất kể đường nào dẫn tới.
 *
 * KHÔNG LẶP VÔ HẠN: `nenNhayDangChinh` chỉ đúng khi trạng thái đang là `'chua-chinh'`; lượt ghi
 * của chính nó làm vế đó thành sai, nên lần subscribe kế tiếp không làm gì nữa.
 */
function coNhayTrangThai(): void {
  const s = useStore.getState();
  const buoi = timBuoi(s.buois, s.buoiId);
  if (!nenNhayDangChinh(buoi, s.photos) || !buoi) return;
  s.suaBuoi(buoi.id, { trangThai: 'dang-chinh' });
}

/**
 * Gọi MỘT lần từ effect mount của `App`, cạnh `initRetouchSessionPersistence`.
 *
 * Guard module-level: StrictMode chạy effect hai lần không được subscribe đôi (hai lượt ghi đè
 * nhau) hay nạp đôi (`napBuoiChup` tự bỏ qua, nhưng gọi hai lần vẫn là hai lượt đọc đĩa).
 */
export function initBuoiChupPersistence(): void {
  if (inited) return;
  inited = true;

  useStore.subscribe((state, previous) => {
    if (state.buois !== previous.buois || state.buoiId !== previous.buoiId) scheduleSave();
    /* `photos` đổi tham chiếu ở mọi khung `/preview`, nên phép kiểm trạng thái phải RẺ:
       `nenNhayDangChinh` thoát ngay ở vế đầu (`trangThai !== 'chua-chinh'`) mà không duyệt ảnh
       nào — tức 99,9% số lần nó là một phép so chuỗi. Chỉ buổi đang ở nấc đầu mới trả giá một
       vòng `some()`, và nó chỉ trả giá ấy tới tấm dirty đầu tiên. */
    if (state.photos !== previous.photos) coNhayTrangThai();
  });

  /* CỔNG ĐĨA ĐỨNG SAU CÙNG, KHÔNG ĐỨNG Ở ĐẦU HÀM. Bản trình duyệt (dev `vite --host`) không có
     đĩa để lưu, nhưng nó VẪN có buổi trong RAM — và luật «tự nhảy đang chỉnh» là hành vi của
     tính năng, không phải của tầng lưu. Đặt guard ở đầu hàm là mất luật đó ở bản dev, tức mất
     luôn chỗ duy nhất thử nó bằng tay. `scheduleSave` bên trên tự khắc vô hại: `daNap` không
     bao giờ được mở nên nó thoát ngay ở dòng đầu. */
  if (!canPersistSessions()) return;

  /* Chốt lúc rời app — cùng hai cửa với phiên Retouch: `visibilitychange` bắt ⌘H/đổi app, và
     `registerFlushOnClose` bắt ⌘Q (chặn cú đóng tới khi chạm đĩa). */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || saveTimer === null) return;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    writeChain = writeChain.then(writeNow);
  });
  registerFlushOnClose(async () => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      writeChain = writeChain.then(writeNow);
    }
    await writeChain;
  });

  void (async () => {
    // Đọc file NGAY (song song với phiên Retouch) — nội dung nằm an toàn trong RAM.
    const doc = await readDoc();
    /* NHƯNG CHỜ PHIÊN RETOUCH KHÔI PHỤC XONG RỒI MỚI ĐẶT VÀO STORE. `restoreSession` dán
       `photo.buoiId` cho từng ảnh; đặt `buoiId` trước nó là một cửa sổ vài trăm ms mà buổi đã mở
       nhưng chưa ảnh nào mang nhãn — và `addPhotos` chạy trong cửa sổ đó (người dùng kéo ảnh vào
       sớm) sẽ dán nhãn cho lô mới trong khi lô cũ vẫn trắng. Không bao giờ reject, nên không cần
       `catch`.

       DÒNG CŨ Ở ĐÂY VIẾT SAI, VÀ CÁI SAI ẤY TỐN CẢ SỔ KHÁCH (sửa 12/09). Nguyên văn: «engine
       không dậy thì promise treo và ta không đặt gì cả — đúng ý». Vế «không ĐẶT gì cả» đúng; vế
       ngầm «nên không mất gì» thì sai, vì `daNap = true` nằm NGAY DƯỚI dòng này và `scheduleSave`
       mở đầu bằng `if (!daNap) return;`. Promise treo ⇒ cổng GHI của sổ buổi chụp không bao giờ
       mở, mà sổ buổi chụp là JSON thuần, không đụng engine một byte. Nay `whenEngineReady` có
       TRẦN 20 giây (xem `useStore.ts`) nên chốt này luôn mở; gate canh là `check:chotphien`. */
    await retouchRestoreDone;
    if (doc) useStore.getState().napBuoiChup(doc);
    /* MỞ CỔNG GHI SAU CÙNG, kể cả khi không có sổ nào: từ đây trở đi state là sự thật đầy đủ.
       Trước dòng này mọi `scheduleSave` đều bị `daNap` chặn — xem lý do ở đó. */
    daNap = true;
    /* Và chốt một lượt ghi nếu buổi đang mở có ảnh dirty sẵn từ phiên trước (mở app lên là đã ở
       giữa việc). Không có thì hàm này không làm gì. */
    coNhayTrangThai();
  })();
}
