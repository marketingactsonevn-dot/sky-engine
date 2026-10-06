/**
 * MỘT CÂU HỎI CHO VỎ APP: «Hộp thoại Xuất có lô nào đang chạy không?»
 *
 * Vì sao phải có file này: job của hộp thoại Xuất sống trong STATE CỤC BỘ của `ExportDialog.tsx`
 * (`const [job, setJob]`), không phải trong store host — còn guard đổi workspace ở `App.tsx` thì
 * chỉ nhìn thấy `s.job`, thứ duy nhất do đường xuất-nhanh ⌘E (`useStore.startExport`) ghi. Hệ quả
 * đã bị soi ra bằng review 16/08: xuất từ HỘP THOẠI rồi bấm sang Cut/Download là cả cây Retouch —
 * kể cả `ExportDialogHost` — unmount, luồng SSE bị abort, và người dùng mất theo dõi một lô đang
 * ghi file thật, đúng cái mà guard sinh ra để chặn.
 *
 * Cùng khuôn với `isBatchRunning` của `cut/services/mediaExportService.ts`: một cờ cấp MODULE,
 * đọc bằng hàm tại thời điểm bấm — không phải selector, vì chỗ hỏi là một handler (switchWorkspace)
 * chứ không phải một component đang render. Không đưa vào store host: §I-7 không cấm (đây là state
 * Retouch hỏi từ vỏ app), nhưng một trường store chỉ để một handler đọc là một subscription không
 * ai cần — và chính `s.job` nằm trong store đã không cứu được ca này.
 *
 * `ExportDialog` là NGƯỜI GHI DUY NHẤT (một effect theo `running` của nó); mọi chỗ khác chỉ đọc.
 */

let dialogExportRunning = false;
let storeJobRunning = false;
let galleryRunning = false;
let albumRunning = false;
let nativeBusy = false;

/**
 * Báo host Tauri «phía engine đang có job» (`set_engine_busy`) — để cú đóng cửa sổ giữa một lô
 * xuất được HỎI trước khi giết engine (lib.rs, 17/08). Job export sống trong RAM của engine
 * Python; Rust tự thấy ffmpeg/yt-dlp của Cut/Download trong sổ Running của nó, riêng job này
 * chỉ frontend biết. Ngoài Tauri (vite dev trong trình duyệt) thì im lặng bỏ qua.
 *
 * BỐN CỜ MỘT CÂU TRẢ LỜI (mũi Y 23/08 thêm `galleryRunning`; 24/08 thêm `albumRunning`): mọi lô
 * nào ĐANG khiến engine ghi file thật đều phải quy về đúng một bit này, vì Rust chỉ có đúng một
 * chỗ để hỏi (`UiBusy` trong `dang_ban()`). Gộp bằng OR chứ không đếm: cờ nào bật cũng là «đang
 * bận», và hai lô cùng bật rồi một lô tắt vẫn còn bận — đúng cái mà một biến đếm dễ làm sai.
 */
function pushNativeBusy(): void {
  const busy = dialogExportRunning || storeJobRunning || galleryRunning || albumRunning;
  if (busy === nativeBusy) return;
  nativeBusy = busy;
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  void import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke('set_engine_busy', { busy }))
    .catch(() => {});
}

/** `App.tsx` là NGƯỜI GHI DUY NHẤT (một subscribe theo `s.job`) — gương của luật một-người-ghi
 *  ngay dưới. Cờ này KHÔNG đi vào `isDialogExportRunning`: guard đổi workspace đã tự đọc `s.job`
 *  từ store, cộng cả hai ở đây là đếm đúp. */
export function setStoreJobRunning(running: boolean): void {
  storeJobRunning = running;
  pushNativeBusy();
}

/** Chỉ `ExportDialog.tsx` gọi. Effect cleanup lúc unmount phải trả cờ về `false` — một cờ kẹt
 *  `true` sau khi dialog đã chết là cửa đổi workspace bị khoá vĩnh viễn, tệ hơn lỗi nó đang vá. */
export function setDialogExportRunning(running: boolean): void {
  dialogExportRunning = running;
  pushNativeBusy();
}

/**
 * LÔ DỰNG GALLERY ĐANG CHẠY (mũi Y, 23/08) — cờ thứ ba, chỉ để phục vụ cú đóng cửa sổ (từ
 * 24/08 có thêm cờ album cùng vai — xem `setAlbumRunning` dưới).
 *
 * VÌ SAO PHẢI THÊM: `galleryXuat.ts` gửi job cho engine y hệt lô của hộp thoại Xuất (chờ
 * `/jobs/...` nghiền xong rồi mới ghi `index.html`), nhưng nó công bố trạng thái qua sổ riêng
 * `galleryRunState.ts` — một sổ mà Rust không biết. Hệ quả người dùng chạm được: ⌘Q hoặc nút đỏ
 * giữa một lô 300 ảnh giết engine NGAY, không một câu hỏi, để lại thư mục gallery dở dang KHÔNG
 * có trang index (tệ hơn lô xuất thường: ở đó file nào ghi xong là dùng được, còn gallery thiếu
 * `index.html` thì cả thư mục vô dụng). Đúng cú ấy giữa lô của hộp thoại Xuất thì có hộp thoại
 * «Thoát / Ở lại» — hai lô cùng một loại việc, hai cách đối xử.
 *
 * KHÔNG PHẢI SỬA GÌ BÊN RUST: `dang_ban()` (lib.rs) đã gộp cờ `UiBusy` này vào CẢ HAI đường —
 * `confirm_quit_if_busy` mà `flushOnClose.ts` gọi lúc CloseRequested, và nhánh log
 * `RunEvent::ExitRequested`. Thiếu đúng một lời khai từ phía frontend, và đây là lời khai đó.
 *
 * TÁC DỤNG PHỤ CÓ CHỦ Ý: `restart_service` từ chối khi `UiBusy` bật (SH-07) — nghĩa là nút «khởi
 * động lại engine» của Control Center nay cũng khoá trong lúc dựng gallery. Đúng: cú restart giữa
 * lô gallery là SIGKILL đúng cái job đang ghi ảnh.
 *
 * NGƯỜI GHI DUY NHẤT là `galleryRunState.datDangChayGallery`, KHÔNG phải `galleryXuat.ts` gọi
 * thẳng vào đây. Lý do: `galleryXuat` bật/tắt cờ ở hai chỗ (đầu lô và `finally`), và hai lời gọi
 * song song ở hai chỗ là chỗ để quên một nửa — mà nửa bị quên ở đây là một cờ kẹt `true`, tức
 * app hỏi «đang có việc chạy dở» mãi mãi. Xâu chuỗi galleryXuat → galleryRunState → file này
 * giữ đúng MỘT người ghi cho mỗi tầng.
 *
 * (`galleryRunState` được phép import file này dù doc của nó cấm thêm import: file này không
 * import TĨNH thứ gì cả, nên không tạo được cạnh nào dẫn ngược về store — đúng cái vòng import
 * mà `galleryRunState` sinh ra để tránh.)
 *
 * Cờ này KHÔNG đi vào `isDialogExportRunning()` — cùng lẽ với `setStoreJobRunning` ở trên: cửa
 * `useStore.startExport` và `GalleryDialog` đã tự đọc `dangChayGallery()`, cộng thêm ở đây là
 * đếm đúp. Việc duy nhất của nó là nói với Rust rằng app đang bận.
 */
export function setGalleryRunning(running: boolean): void {
  galleryRunning = running;
  pushNativeBusy();
}

/**
 * LÔ IN ALBUM ĐANG CHẠY (24/08) — cờ THỨ TƯ, sinh ra đúng một ngày sau cờ gallery và vì đúng
 * một lý do: lô album cũng là một lô engine ghi file thật (mỗi trang một mục `POST /jobs`, rồi
 * `POST /album/pdf`), mà nó vô hình với cả ba cờ trên — job album không đi qua `s.job`, không
 * qua hộp thoại Xuất, không qua sổ gallery. Hệ quả đo được trước khi vá: ⌘Q/nút đỏ giữa một
 * quyển 30 trang 19,5 MP giết engine KHÔNG một câu hỏi (dang_ban trả false), và nút «khởi động
 * lại engine» của Control Center cũng không bị Rust từ chối — SIGKILL đúng job đang ghi trang.
 * Đúng câu hợp đồng ngay trên `pushNativeBusy`: «hai lô cùng một loại việc, hai cách đối xử»
 * là bug, lần này ở lô thứ tư.
 *
 * NGƯỜI GHI DUY NHẤT là `albumRunState.datDangChayAlbum` — cùng lý do dây chuyền một-người-ghi
 * của gallery ngay trên: `xuatAlbum` bật/tắt ở hai chỗ (đầu lô và `finally`), và một nửa bị
 * quên ở đây là một cờ kẹt `true` bên Rust. Cờ này cũng KHÔNG đi vào `isDialogExportRunning()`:
 * các cửa vào lô (`useStore.startExport`, `GalleryDialog`, `ExportDialog`, `AlbumExportDialog`)
 * tự đọc `dangChayAlbum()`, cộng thêm ở đây là đếm đúp.
 */
export function setAlbumRunning(running: boolean): void {
  albumRunning = running;
  pushNativeBusy();
}

/** `true` khi hộp thoại Xuất đang có lô chưa kết thúc — kể cả khi hộp đã ĐÓNG mà lô còn chạy
 *  (`ExportDialog` trả `null` khi đóng nhưng vẫn mounted và vẫn theo dõi job). */
export function isDialogExportRunning(): boolean {
  return dialogExportRunning;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ẢNH CHỤP TIẾN ĐỘ CỦA LÔ TRONG HỘP THOẠI — cho badge % trên Header (17/08).

   Bấm «Hide» khi đang xuất từ hộp thoại: lô 40 ảnh tiếp tục chạy hoàn toàn VÔ HÌNH — badge %
   của Header chỉ đọc `s.job` (đường ⌘E). Hộp thoại vốn có sẵn prop `onProgress` mà chưa ai
   truyền; App truyền nó vào đây, Header đọc ra bằng useSyncExternalStore. Vẫn giữ luật một-
   người-ghi: chỉ effect onProgress của ExportDialogHost gọi setter.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface DialogExportSnapshot {
  state: string;
  done: number;
  total: number;
  frac: number;
  /**
   * SỐ FILE đã ghi — khác `done`, và khác một cách quan trọng (P2-A, 23/08).
   *
   * `done`/`total` đếm ẢNH, và phải giữ nguyên như thế: pipeline chạy đúng MỘT lần cho một
   * ảnh, nên ảnh mới là đơn vị công việc thật và là thứ duy nhất ước tính thời gian bám vào
   * được. Nhưng với một khuôn 5 kênh, 300 ảnh là 1 500 file trong Finder — một thanh chạy
   * đúng mà người dùng đếm file lại thấy con số khác là một màn hình nói dối.
   *
   * OPTIONAL: `Header.tsx` hôm nay không đọc trường này và không phải đổi một dòng nào.
   * Vắng mặt = lô một kênh (số file = số ảnh) hoặc engine cũ không kê theo kênh.
   */
  soFile?: number;
}

let dialogSnapshot: DialogExportSnapshot | null = null;
const snapshotListeners = new Set<() => void>();

export function setDialogExportSnapshot(snapshot: DialogExportSnapshot | null): void {
  dialogSnapshot = snapshot;
  for (const listener of snapshotListeners) listener();
}

export function getDialogExportSnapshot(): DialogExportSnapshot | null {
  return dialogSnapshot;
}

/** Cho useSyncExternalStore của Header — trả hàm huỷ đăng ký. */
export function subscribeDialogExport(listener: () => void): () => void {
  snapshotListeners.add(listener);
  return () => {
    snapshotListeners.delete(listener);
  };
}
