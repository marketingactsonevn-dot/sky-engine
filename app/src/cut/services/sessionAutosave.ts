/**
 * TỰ LƯU PHIÊN FAST CUT (18/08) — tắt app mở lại còn nguyên cut list đang làm.
 *
 * `.fastcut.json` (Save/Open tay, `projectFile.ts`) đã có đủ đồ nghề: `buildProjectDocument` chụp
 * store, `parseProjectDocument` kiểm từng dòng, `applyProjectDocument` áp lại đúng nhịp
 * `useLoadSource`. THIẾU DUY NHẤT là không ai tự gọi — file này là cái «ai» đó: subscribe store,
 * debounce, ghi `fastcut-session.json` vào appDataDir (tầng đĩa: `lib/sessionPersist.ts` — vì sao
 * file chứ không localStorage, vì sao clear = ghi rỗng, đọc ở đó).
 *
 * File phiên = ĐÚNG `FastCutProject` (v2 từ 20/08; phiên v1 cũ trên đĩa vẫn parse được — nâng
 * cấp tại chỗ trong `parseProjectDocument`) — không phát minh schema thứ hai (luật đầu `projectFile.ts`:
 * hai schema cho một dự án là hai chỗ phải sửa, và chỗ bị quên là chỗ mở ra thiếu layer). Hệ quả
 * biết trước: mở một `.fastcut.json` bằng tay xong, tự-lưu sẽ ghi đè phiên bằng dự án vừa mở —
 * ĐÚNG («phiên» là trạng thái mới nhất, không phải bản sao lưu); Save tay vẫn là đường lưu có tên.
 *
 * `mode` (copy/precise) SỐNG QUA phiên ở đây — ngược với `settingsService.ts` là CÓ CHỦ ĐÍCH,
 * cùng lý lẽ với `.fastcut.json`: frame-exact là tính chất của MỘT việc, và khôi phục phiên là
 * mở lại đúng việc ấy — clip hôm qua cần cắt chính xác thì hôm nay vẫn cần. Nó không rò thành
 * mặc định máy: `saveSettings` của host vẫn bỏ `mode`.
 */

import { useStore } from '../store/useStore';
import { isDesktop } from '../engine';
import {
  applyProjectDocument,
  buildProjectDocument,
  parseProjectDocument,
  projectClipCount,
  ProjectFormatError,
  type FastCutProject,
} from './projectFile';
import {
  catBanSaoPhien,
  clearSessionFile,
  docBanDuPhong,
  FASTCUT_SESSION_FILE,
  docFilePhien,
  saveSessionFile,
} from '../../lib/sessionPersist';
import { ffmpegMissingMessage } from '../hooks/useRenderBlockedReason';
import { notify } from '../host';
import { getLang, translate } from '../../lib/i18n';
import { registerFlushOnClose } from '../../lib/flushOnClose';
import { moiNoiLaiNeuThieu } from './noiLaiService';

/** Debounce ghi — chậm hơn 300 ms của thiết lập (host.ts) vì doc chụp cả ba track, và một cú kéo
 *  clip bắn mousemove liên tục; 1 s là đủ «gần như tức thời» mà không ghi đĩa giữa cú kéo. */
const SAVE_DEBOUNCE_MS = 1000;

let inited = false;
let restoreStarted = false;
let saveTimer: number | null = null;
/** Chuỗi doc đã ghi lần trước (bỏ `savedAt` — nó đổi mỗi lần dựng, giữ nó là phép so vô dụng). */
let lastWritten: string | null = null;
/** Timeline vừa đổi thật (clip/overlay/nhạc/nguồn) — phân biệt với đổi THIẾT LẬP khi timeline
 *  trống, để một cú chỉnh Control Center lúc mới mở app không xoá oan phiên chưa kịp khôi phục. */
let timelineDirty = false;
/** Người dùng đã chủ động CLEAR trong lúc khôi phục còn đang chờ — bản chờ ấy phải huỷ. */
let sessionCleared = false;
/** Ghi nối đuôi: hai invoke song song có thể đáp xuống đĩa sai thứ tự. */
let writeChain: Promise<void> = Promise.resolve();

/** Store có gì đáng lưu không — bốn trường mà `saveProject` cũng dùng để trả lời «có gì để lưu». */
function hasWork(state = useStore.getState()): boolean {
  return !!state.sourceRef || state.segments.length > 0 || state.overlays.length > 0 || state.musicTracks.length > 0;
}

function scheduleSave(): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    writeChain = writeChain.then(writeSessionNow);
  }, SAVE_DEBOUNCE_MS);
}

async function writeSessionNow(): Promise<void> {
  const state = useStore.getState();
  if (!hasWork(state)) {
    /* Trống. CHỈ xoá bản lưu khi chính timeline vừa đổi (nút CLEAR → `clearAll`, hay xoá clip
       cuối) — «clear là xoá luôn bản lưu». Đổi thiết lập khi chưa có gì thì không đụng file. */
    if (timelineDirty) {
      timelineDirty = false;
      sessionCleared = true;
      lastWritten = '';
      await clearSessionFile(FASTCUT_SESSION_FILE);
    }
    return;
  }
  timelineDirty = false;
  const doc = buildProjectDocument(state);
  const signature = JSON.stringify({ ...doc, savedAt: '' });
  if (signature === lastWritten) return;
  if (await saveSessionFile(FASTCUT_SESSION_FILE, JSON.stringify(doc))) {
    sessionCleared = false;
    lastWritten = signature;
  }
}

/**
 * Bật tự lưu. Gọi MỘT lần từ `initCutSettings` (host.ts) — cùng chỗ, cùng đời sống với tự-lưu
 * thiết lập, và đứng ngoài React nên StrictMode mount đôi không subscribe đôi.
 */
export function initCutSessionAutosave(): void {
  if (inited || !isDesktop) return; // bản web: nguồn là Blob, không dựng lại được — không lưu
  inited = true;

  useStore.subscribe((state, previous) => {
    const timelineChanged =
      state.segments !== previous.segments ||
      state.overlays !== previous.overlays ||
      state.musicTracks !== previous.musicTracks ||
      state.sourceRef !== previous.sourceRef ||
      // Mũi M: thêm/bớt nguồn phải kích một lượt lưu — nó đổi sources[] mà gương sourceRef
      // (nguồn đang preview) có thể không nhúc nhích.
      state.sources !== previous.sources ||
      /* FC-2 mũi B2/B3: thêm/đổi tên/khoá/ẩn một HÀNG phải kích một lượt lưu. Không có dòng này
         thì Boss sắp lại cả thước rồi tắt app, và lần mở sau thước trở về như chưa làm gì —
         cùng cửa mà `sources` đã phải học một lần. */
      state.tracks !== previous.tracks ||
      state.csvFileName !== previous.csvFileName;
    if (
      !timelineChanged &&
      state.cutSettings === previous.cutSettings &&
      state.autoSnapping === previous.autoSnapping &&
      state.mainTrackMagnet === previous.mainTrackMagnet
    ) {
      return;
    }
    if (timelineChanged) timelineDirty = true;
    scheduleSave();
  });

  /* Chốt lúc rời app — cùng lẽ với bản Retouch (useStore.ts): còn một nhịp debounce treo mà cửa
     sổ ẩn đi thì ghi ngay, không thì mất ~1 s thao tác cuối. Quyền window cho `onCloseRequested`
     ĐÃ CÓ (`src-tauri/capabilities/default.json` → `core:window:allow-destroy`) và đường ⌘Q đã
     nối ngay dưới — đừng đi xin quyền lại. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || saveTimer === null) return;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    writeChain = writeChain.then(writeSessionNow);
  });

  /* ⌘Q đi cửa riêng (20/08) — món nợ ghi ngay chú thích trên, nay trả: xem lib/flushOnClose. */
  registerFlushOnClose(async () => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      writeChain = writeChain.then(writeSessionNow);
    }
    await writeChain;
  });
}

/**
 * KHÔI PHỤC phiên đã lưu — gọi khi workspace Cut hiện ra lần đầu (cut/workspace.ts), KHÔNG phải lúc app
 * khởi động: `applyProjectDocument` chạy ffprobe qua `restoreSource`, và người chỉ dùng Retouch
 * không phải trả giá ấy lúc mở app. Guard module-level: toggle workspace qua lại / StrictMode
 * chạy effect đôi đều chỉ khôi phục MỘT lần mỗi đời app.
 */
export async function restoreCutSession(): Promise<void> {
  if (restoreStarted || !isDesktop) return;
  restoreStarted = true;

  /* ĐỌC KHÔNG ĐƯỢC ≠ CHƯA CÓ (12/09): file CÓ trên đĩa mà đọc không nổi phải nói ra, không thì
     Boss thấy trống trơn và kết luận mất việc trong khi JSON vẫn nằm nguyên đó. */
  const { text, loi } = await docFilePhien(FASTCUT_SESSION_FILE);
  if (loi) {
    notify('warn', translate(getLang(), 'Could not restore the last session: {error}', { error: loi }));
    return;
  }
  if (!text) return; // chưa có phiên — im lặng

  let doc: FastCutProject;
  let tuDuPhong = false;
  try {
    doc = parseProjectDocument(text);
  } catch (error) {
    /* BẢN MỚI HƠN (HM-KT-04): phiên do một bản cài mới hơn ghi — bản này không mở được nó, và
       nhịp tự-lưu kế tiếp sẽ ghi đè đúng cái tên ấy. Cất nguyên văn sang một tên riêng TRƯỚC, rồi
       mới nói. Tên mang đuôi `.fastcut.json` để bản mới hơn mở lại được bằng «Mở dự án». */
    if (error instanceof ProjectFormatError && error.banMoiHon !== undefined) {
      const tenCat = `fastcut-session-ban-v${error.banMoiHon}.fastcut.json`;
      const duongCat = await catBanSaoPhien(tenCat, text);
      notify('warn', translate(getLang(), 'The last session was saved by a newer version of Fast Cut (format {version}). This version did not open it and will not overwrite it - it was kept at {path}.', {
        version: error.banMoiHon,
        path: duongCat ?? tenCat,
      }));
      return;
    }
    /* HỎNG: ngã sang bản dự phòng `.prev` (một thế hệ trước, HM-KT-04) trước khi chịu mất phiên.
       Dự phòng cũng hỏng / không có ⇒ đúng câu cũ: «không có phiên» + toast, không màn trắng. */
    const duPhong = await docBanDuPhong(FASTCUT_SESSION_FILE);
    let docDuPhong: FastCutProject | null = null;
    if (duPhong) {
      try {
        docDuPhong = parseProjectDocument(duPhong);
      } catch {
        docDuPhong = null;
      }
    }
    if (!docDuPhong) {
      notify('warn', translate(getLang(), 'Could not restore the last session: {error}', {
        error: error instanceof Error ? error.message : String(error),
      }));
      return;
    }
    doc = docDuPhong;
    tuDuPhong = true;
  }
  if (doc.sources.length === 0 && doc.segments.length === 0 && doc.overlays.length === 0 && doc.musicTracks.length === 0) return;

  /* Store phải còn TRỐNG: người dùng đã kịp LOAD_VIDEO/nhập CSV trước khi mở tab Cut (kéo-thả
     từ Retouch chẳng hạn) thì việc mới thắng — `applyProjectDocument` mở đầu bằng `clearAll`,
     áp phiên cũ đè lên là xoá việc đang làm không lời hỏi. Và CLEAR trong lúc đọc file = «bỏ». */
  if (hasWork() || sessionCleared) return;

  /* HM-FC-04: ổ ngoài chưa cắm / đã đổi tên ⇒ hộp «tìm lại file bị thiếu» TRƯỚC khi áp — cùng cửa
     với nút Open. Hỏi lại luật «store còn trống» SAU hộp: người dùng có thể đã chờ lâu trước nó. */
  doc = await moiNoiLaiNeuThieu(doc, translate(getLang(), 'The last session'));
  if (hasWork() || sessionCleared) return;

  // Phiên do chính máy này ghi → thư mục xuất trong đó là thứ đã CHỌN, không phải đề xuất —
  // xem docstring `applyProjectDocument` vì sao nút Open làm ngược lại.
  const outcome = await applyProjectDocument(doc, { treatOutputDirAsProposal: false });
  const clips = projectClipCount(doc);
  // Nói RÕ là bản dự phòng: có thể thiếu thao tác của nhịp tự-lưu cuối cùng trước khi file hỏng.
  if (tuDuPhong) {
    notify('warn', translate(getLang(), 'The last session file was damaged - restored the copy saved just before it. The last few seconds of work may be missing.'));
  }
  if (outcome === 'ok') {
    notify('info', translate(getLang(), 'Last session restored - {count} clip(s)', { count: clips }));
  } else if (outcome === 'no-source') {
    notify('info', translate(getLang(), 'Last session restored - {count} clip(s). No source video is recorded in it - pick one with LOAD_VIDEO.', { count: clips }));
  } else if (outcome === 'no-ffmpeg') {
    notify('error', ffmpegMissingMessage());
  } else {
    // Nguồn không còn ở chỗ cũ: cut list VẪN được phục hồi, toast chỉ đúng đường dẫn — người
    // dùng bấm LOAD_VIDEO chọn lại (đường 'missing' sẵn có của restoreSource, không crash).
    notify('warn', translate(getLang(), 'Last session restored - {count} clip(s). Source not found at {path} - pick it again with LOAD_VIDEO.', { count: clips, path: doc.sources[0]?.path ?? '' }));
  }
}
