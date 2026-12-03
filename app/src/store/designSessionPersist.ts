/**
 * TỰ LƯU PHIÊN CANVAS / COLLAGE / THIẾT KẾ (20/08) — ghi `design-session.json` mỗi khi việc đổi,
 * khôi phục lúc mở app.
 *
 * Đứng NGOÀI cả hai store, đúng khuôn `initRetouchSessionPersistence` (useStore.ts) và
 * `initCutSessionAutosave` (cut/services/sessionAutosave.ts): subscribe + debounce là HẠ TẦNG,
 * không phải một action ai gọi cũng được. Guard cấp module để StrictMode mount effect hai lần
 * không subscribe đôi / khôi phục đôi.
 *
 * ĐIỂM KHÁC HAI BẢN KIA: trạng thái nằm ở HAI store — canvas/collage trong `useStore.photos`,
 * doc thiết kế trong `useDesignStore.docs`. Nên có hai đường subscribe, và một chữ ký chung.
 */

import { canPersistSessions, clearSessionFile, dapSavedAt, docFilePhien, saveSessionFile } from '../lib/sessionPersist';
import { registerFlushOnClose } from '../lib/flushOnClose';
import {
  buildDesignSessionDoc,
  countLostSources,
  DESIGN_SESSION_FILE,
  parseDesignSessionDoc,
  rehydrateDoc,
  type DesignSessionDoc,
} from '../lib/designSession';
import type { DesignDoc } from '../lib/design';
import type { Photo } from '../lib/types';
import { getLang, translate } from '../lib/i18n';
import { consumeDesignDeliberateClear, retouchRestoreDone, useStore } from './useStore';
import { useDesignStore } from './useDesignStore';

/**
 * Chậm hơn 800 ms của Retouch một nhịp. Một nét cọ bắn `pointermove` liên tục và MỖI `addStroke`
 * là một lượt ghi store; 1 s là con số `sessionAutosave` của Fast Cut đã dùng cho cú kéo clip —
 * cùng hình dạng thao tác «giữ chuột kéo liên tục», nên dùng lại thay vì bịa số mới.
 */
const SAVE_DEBOUNCE_MS = 1000;

let inited = false;
let saveTimer: number | null = null;
/** Ghi nối đuôi, không chồng: hai lần invoke song song có thể đáp xuống đĩa sai thứ tự. */
let writeChain: Promise<void> = Promise.resolve();
/**
 * Chuỗi doc ĐÃ ghi lần trước. BẮT BUỘC, không phải tối ưu: `useStore.photos` đổi THAM CHIẾU mỗi
 * khung `/preview` (afterUrl ghi vào map) nên đường subscribe bên dưới bắn liên tục suốt lúc kéo
 * slider — thiếu phép so này là SSD ăn một file mỗi khung render.
 */
let lastWritten: string | null = null;
/** Có thay đổi THẬT (thêm/bớt canvas, đổi doc) chưa ghi. LƯU Ý (audit 20/08): cờ này KHÔNG đủ
 *  để cho phép xoá bản lưu — nó bật cả khi người ta THÊM việc (addPhotos đổi photoIds, vẽ đổi
 *  docs), nên một mình nó từng làm nhánh wipe chạy oan trong lúc phiên cũ còn chờ khôi phục.
 *  Giờ nó chỉ là phanh chống wipe lặp; quyền wipe nằm ở `consumeDesignDeliberateClear` +
 *  `restoreConcluded` (xem `writeNow`). */
let dirty = false;
/** Người dùng đã chủ động dọn (xoá hết ảnh) — bản khôi phục đang chờ phải tự huỷ. */
let sessionCleared = false;
/**
 * Lượt khôi phục design đã NGÃ NGŨ và nội dung file (nếu có) đã nằm trong RAM — từ đây trở đi
 * «RAM trống» mới đồng nghĩa «người dùng đã dọn trống». Cần cờ này NGOÀI cờ xoá chủ động vì
 * design có một đường về-trống không đi qua action xoá ảnh nào: xoá từng layer tới hết (doc
 * rỗng bị `buildDesignSessionDoc` bỏ) — sau khôi phục thì đó là dọn thật và file phải được xoá
 * theo, không thì lần mở sau layer đã xoá sống lại. CHỦ Ý để nguyên `false` khi parse file thất
 * bại: file hỏng cứ nằm đó làm bằng chứng, không ai được wipe nó trừ một cú xoá chủ động.
 */
let restoreConcluded = false;

/**
 * Nội dung mà DOC THIẾT KẾ đọc từ thư viện có đổi không — nhìn đúng các trường
 * `buildDesignSessionDoc` dùng: `canvas`, `collage` (mọi ảnh) và `name` (chỉ khi là canvas —
 * ảnh thường không vào doc nên tên nó đổi cũng không ai lưu). So THAM CHIẾU: mọi đường sửa
 * canvas/collage đều tạo object mới. Cùng vai với `retouchNoiDungDoi` bên useStore.ts —
 * xem khối doc ở đó cho con số đo trước/sau (check:phien PH-01).
 */
function designNoiDungDoi(
  truoc: Record<string, Photo>,
  sau: Record<string, Photo>,
  ids: readonly string[],
): boolean {
  for (const id of ids) {
    const a = truoc[id];
    const b = sau[id];
    if (a === b) continue;
    if (!a || !b) return true;
    if (a.canvas !== b.canvas || a.collage !== b.collage) return true;
    if ((a.kind === 'canvas' || b.kind === 'canvas') && a.name !== b.name) return true;
  }
  return false;
}

function schedule(): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    writeChain = writeChain.then(writeNow);
  }, SAVE_DEBOUNCE_MS);
}

async function writeNow(): Promise<void> {
  const designState = useDesignStore.getState();
  const doc = buildDesignSessionDoc({
    ...useStore.getState(),
    docs: designState.docs,
    phuongAn: designState.phuongAn,
  });
  /* Tiêu thụ cờ xoá NGAY ĐẦU, bất kể rẽ nhánh nào — cùng phép với `writeRetouchSessionNow`:
     cú xoá không làm trống phiên (gỡ 1 trong 2 canvas) đi đường ghi thường và cờ phải hạ theo,
     không được nằm chờ một trạng thái trống về sau mượn danh. */
  const deliberate = consumeDesignDeliberateClear();
  if (doc.canvases.length === 0 && Object.keys(doc.docs).length === 0 && !doc.phuongAn) {
    /* Không còn gì để lưu. CHỈ xoá bản lưu khi trống là do NGƯỜI DÙNG: hoặc một action xoá ảnh
       chủ động vừa xưng danh (`deliberate`), hoặc lượt khôi phục đã ngã ngũ nên trạng thái RAM
       là sự thật (dọn bằng cách xoá hết layer cũng phải wipe được — xem `restoreConcluded`).
       Còn «trống vì app vừa mở, phiên cũ chưa kịp dựng lại» (addPhotos/Blank Canvas trong lúc
       chờ engine từng bật `dirty` và wipe oan — audit 20/08) thì tuyệt đối không đụng file:
       phiên hôm qua vẫn nằm đó chờ được dựng lại. */
    if (dirty && (deliberate || restoreConcluded)) {
      dirty = false;
      sessionCleared = true;
      lastWritten = '';
      await clearSessionFile(DESIGN_SESSION_FILE);
    }
    return;
  }
  dirty = false;
  const signature = JSON.stringify(doc);
  if (signature === lastWritten) return;
  // `savedAt` đắp vào LÚC GHI chứ không nằm trong doc — nằm trong là chữ ký đổi mỗi lần dựng và
  // phép so ngay trên thành vô dụng. Đắp bằng GHÉP vào chữ ký sẵn có, không stringify trọn doc
  // lần hai — xem `dapSavedAt` bên sessionPersist (mũi P: một lượt ghi = MỘT lượt serialize).
  const ok = await saveSessionFile(
    DESIGN_SESSION_FILE,
    dapSavedAt(signature, new Date().toISOString()),
  );
  if (ok) {
    sessionCleared = false;
    lastWritten = signature;
  }
}

/** `srcPath` → `src` sống lại. Bản trình duyệt không dựng được gì từ đường dẫn nên trả rỗng —
 *  layer sẽ mang `srcLost` và tầng vẽ nói ra, thay vì một ô trắng không lời giải thích. */
async function makeConverter(): Promise<(path: string) => string> {
  if (!canPersistSessions()) return () => '';
  try {
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    return (path: string) => core.convertFileSrc(path);
  } catch {
    return () => '';
  }
}

async function restoreDesignSession(): Promise<void> {
  // 1. Đọc file NGAY — nội dung vào RAM an toàn trước mọi nhịp tự-lưu chen ngang lúc chờ.
  const { text, loi } = await docFilePhien(DESIGN_SESSION_FILE);
  /* ĐỌC KHÔNG ĐƯỢC ≠ CHƯA CÓ (12/09). Đây là nhánh nguy hiểm nhất trong cả ba mạch khôi phục:
     bật `restoreConcluded` là tuyên bố «RAM đã là sự thật», và từ giây đó nhánh WIPE được mở —
     một cú dọn layer sau đó sẽ XOÁ bản lưu thật. Nếu file CÓ trên đĩa mà đọc không nổi (quyền bị
     đổi sau Migration Assistant, file bị iCloud đẩy lên mây, I/O lỗi) thì phải nói ra VÀ để cổng
     ấy ĐÓNG — đúng luật đã ghi ngay đầu file này cho ca parse hỏng. */
  if (loi) {
    useStore.getState().pushToast(
      'warn',
      translate(getLang(), 'Could not restore the last session: {error}', { error: loi }),
    );
    return; // `restoreConcluded` GIỮ false: không ai được xoá một bản lưu mà ta chưa đọc nổi.
  }
  if (!text) {
    // Chưa có phiên thiết kế / bản web — im lặng, đúng. Không có gì để dựng tức RAM đã là sự
    // thật ngay từ giờ: mở cổng cho nhánh wipe (dọn hết layer sau này phải xoá được file).
    restoreConcluded = true;
    return;
  }

  let doc: DesignSessionDoc;
  try {
    doc = parseDesignSessionDoc(text);
  } catch (error) {
    useStore.getState().pushToast(
      'warn',
      translate(getLang(), 'Could not restore the last session: {error}', {
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return;
  }
  if (doc.canvases.length === 0 && Object.keys(doc.docs).length === 0 && !doc.phuongAn) {
    restoreConcluded = true; // file rỗng tương đương không có file — RAM là sự thật từ đây
    return;
  }

  /* 2. CHỜ LƯỢT RETOUCH XONG — bất biến, đừng ai đảo. `restoreSession` bỏ qua khi thư viện đã
        có việc; dựng canvas trước là giết lượt khôi phục ảnh thường (và làm rỗng mọi ô collage
        vì tile trỏ vào đường dẫn ảnh chưa có mặt). Xem `retouchRestoreDone` ở useStore.ts.
        Chốt ấy có TRẦN từ 12/09: engine không dậy thì nó vẫn mở sau 20 giây, nên tài liệu Thiết
        kế (vẽ trong webview, không cần engine) không còn chết theo engine Python. */
  await retouchRestoreDone;
  // 3. Người dùng vừa bấm «Xoá hết» trong lúc chờ — họ đã nói «bỏ», không dựng lại nữa.
  if (sessionCleared) {
    restoreConcluded = true; // file đã bị chính cú «bỏ» ấy xoá — không còn gì để giữ hộ
    return;
  }

  // 4. Canvas/collage TRƯỚC (chúng là chủ của doc), rồi mới gắn doc + phương án.
  useStore.getState().restoreDesignSession(doc.canvases, doc.photoId);

  const convert = await makeConverter();
  const docs: Record<string, DesignDoc> = {};
  for (const [photoId, d] of Object.entries(doc.docs)) docs[photoId] = rehydrateDoc(d, convert);
  const phuongAn: Record<string, import('./useDesignStore').PhuongAn[]> = {};
  if (doc.phuongAn) {
    for (const [photoId, ds] of Object.entries(doc.phuongAn)) {
      phuongAn[photoId] = ds.map((pa) => ({ ...pa, doc: rehydrateDoc(pa.doc, convert) }));
    }
  }
  useDesignStore.getState().restoreDocs(docs, Object.keys(phuongAn).length ? phuongAn : undefined);
  /* Nội dung file đã nằm trọn trong RAM (`restoreDesignSession` của store GHÉP chứ không bỏ
     qua khi thư viện có việc — đã đọc mã) — từ giờ «trống» là do người dùng dọn, wipe được. */
  restoreConcluded = true;

  /* 5. NÓI RA khi có nguồn không dựng lại được (blob của bản trình duyệt, doc từng mở từ
        `.retouchdesign`). MỘT toast gộp, một lần mỗi đời app — không xoá layer hộ người dùng,
        đúng lời hứa ở đầu `assetLibrary.ts`. Ở đây KHÔNG đi hỏi đĩa từng file: một lượt probe
        n ảnh ngay lúc mở app là n lượt đọc đĩa trước khi màn hình kịp vẽ; layer trỏ vào file đã
        biến mất sẽ lộ ra ở tầng vẽ (`<img>` lỗi), còn cái ta biết CHẮC ngay lúc này thì nói ngay. */
  const lost = countLostSources(docs);
  if (lost > 0) {
    useStore.getState().pushToast(
      'warn',
      translate(getLang(), 'Design session restored: {n} images or logos lost their source file.', {
        n: String(lost),
      }),
    );
  }
}

/** Gọi MỘT lần, từ `initRetouchSessionPersistence` (xem lý do ở chỗ gọi). */
export function initDesignSessionPersistence(): void {
  if (inited || !canPersistSessions()) return;
  inited = true;

  // Doc thiết kế hoặc phương án (snapshot) đổi.
  useDesignStore.subscribe((state, previous) => {
    if (state.docs === previous.docs && state.phuongAn === previous.phuongAn) return;
    dirty = true;
    schedule();
  });

  // Canvas/collage đổi (dựng mới, gỡ, sửa bố cục collage) + tài liệu đang mở đổi.
  useStore.subscribe((state, previous) => {
    const libraryChanged = state.photoIds !== previous.photoIds;
    if (!libraryChanged && state.photos === previous.photos && state.photoId === previous.photoId) return;
    /* KHUNG HIỂN THỊ KHÔNG PHẢI VIỆC ĐỂ LƯU (mũi P, 28/08 — cùng cửa với mạch Retouch): chỉ
       `photos` đổi tham chiếu mà không ảnh nào đổi đúng các trường doc thiết kế đọc
       (canvas · collage · name-của-canvas — xem `buildDesignSessionDoc`), và tài liệu đang mở
       không đổi, thì KHÔNG hẹn lượt ghi: bản cũ dựng + stringify doc thiết kế mỗi nhịp debounce
       suốt lúc kéo slider chỉ để so chữ ký rồi vứt (check:phien PH-01: 12 khung → 2 lượt
       serialize trước khi sửa, 0 sau). Đổi ảnh đang mở giữa hai ảnh THƯỜNG cũng im — doc chỉ
       nhớ `photoId` khi nó là canvas. */
    if (!libraryChanged && state.photoId === previous.photoId && !designNoiDungDoi(previous.photos, state.photos, state.photoIds)) {
      return;
    }
    /* `dirty` CHỈ bật khi danh sách tài liệu đổi thật. `photos` đổi tham chiếu mỗi khung
       `/preview`, nên bật cờ theo nó là nhánh «xoá bản lưu» ở `writeNow` được tháo phanh liên
       tục vô cớ (quyền wipe thật giờ nằm ở cờ xoá chủ động + `restoreConcluded`, nhưng phanh
       vẫn nên chặt). Sửa collage (photos đổi, photoIds không) vẫn được ghi bình thường —
       nhánh ấy đi bằng chữ ký, không cần cờ. */
    if (libraryChanged) dirty = true;
    schedule();
  });

  /* Chốt lúc rời app: còn một nhịp debounce treo mà cửa sổ ẩn đi (⌘H, ⌘Q, đổi app) thì ghi NGAY —
     không thì nét cọ của ~1 s cuối tan theo tiến trình. Cùng đường với bản Retouch. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || saveTimer === null) return;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    writeChain = writeChain.then(writeNow);
  });

  /* ⌘Q đi cửa riêng (20/08) — cùng món nợ với hai mạch kia, trả một thể: xem lib/flushOnClose. */
  registerFlushOnClose(async () => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      writeChain = writeChain.then(writeNow);
    }
    await writeChain;
  });

  void restoreDesignSession();
}
