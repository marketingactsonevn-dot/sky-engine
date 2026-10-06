/**
 * CẦU IPC CỦA MŨI XOÁ WATERMARK — sáu lệnh + một kênh sự kiện.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO HÀNG ĐỢI SỐNG Ở ĐÂY CHỨ KHÔNG SỐNG TRONG COMPONENT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lô xoá watermark chạy TRONG RUST và chạy tiếp khi hộp thoại đã đóng (đúng như một lô render
 * chạy tiếp khi `BulkRenderModal` đóng — xem `isBatchRunning`/`onBatchRunningChange` của
 * `mediaExportService`, đây là bản cùng khuôn). Nếu ảnh chụp hàng nằm trong state của hộp thoại
 * thì đóng hộp là mất tai nghe: mọi `progress`/`done` phát trong lúc đó rơi xuống đất, và mở lại
 * thì bảng trống trong khi ffmpeg vẫn đang ghi file. Nên: MỘT tai nghe cấp module, sống từ lúc
 * workspace Cut mount, giữ ảnh chụp mới nhất, và ai muốn vẽ thì đăng ký.
 *
 * MỖI LẦN MỞ HỘP THOẠI CÒN ĐI HỎI LẠI `watermark_queue_status`. Tai nghe không đủ: app có thể
 * vừa khởi động lại webview (hot reload lúc dev, hoặc người dùng đổi workspace rồi quay lại)
 * trong khi tiến trình Rust vẫn giữ nguyên sổ. Đây đúng là luật §N4 — «mọi nhánh dọn không phát
 * event phải được người gọi tự đi hỏi lại trạng thái».
 *
 * MỌI IMPORT TAURI ĐỀU ĐỘNG. Cùng một bundle được phục vụ cho bản web, và một
 * `import '@tauri-apps/api'` tĩnh ở đó là cả app chết lúc nạp (lý do đã ghi ở đầu
 * `engine/native.ts`). Bản web không có mũi này — `coEngineWatermark()` trả `false` và hộp thoại
 * nói ra sự thật ấy thay vì bày một nút bấm vào không làm gì.
 */

import {
  HANG_CHO_RONG,
  KENH_WATERMARK,
  gopSuKien,
  type AnhChupHangCho,
  type KetQuaDoClip,
  type SuKienWatermark,
  type ThamSoDo,
  type ThamSoXoa,
  type TomTatMuc,
  type YeuCauMuc,
} from '../core/watermark';

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type ListenFn = (event: string, handler: (e: { payload: SuKienWatermark }) => void) => Promise<() => void>;

/** Có vỏ native để mà gọi không. Đọc lúc dùng, không nhớ: bản web không bao giờ đổi ý. */
export function coEngineWatermark(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

let invokeRef: InvokeFn | null = null;
let listenRef: ListenFn | null = null;

async function tauri(): Promise<{ invoke: InvokeFn; listen: ListenFn }> {
  if (!invokeRef || !listenRef) {
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const event = await import(/* @vite-ignore */ '@tauri-apps/api/event');
    invokeRef = core.invoke as unknown as InvokeFn;
    listenRef = event.listen as unknown as ListenFn;
  }
  return { invoke: invokeRef, listen: listenRef };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỔ CHUNG + TAI NGHE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

let anhChup: AnhChupHangCho = HANG_CHO_RONG;
const nguoiNghe = new Set<(anh: AnhChupHangCho) => void>();
let daCamTai = false;

function phatRa(moi: AnhChupHangCho): void {
  // So THAM CHIẾU: `gopSuKien` trả về CHÍNH object cũ khi sự kiện không ứng với hàng nào (event
  // của một lô đã dọn). Không có phép so này thì mỗi event lạc làm cả bảng vẽ lại.
  if (moi === anhChup) return;
  anhChup = moi;
  for (const cb of nguoiNghe) cb(anhChup);
}

/**
 * Cờ «hàng còn chạy» suy TỪ CHÍNH các mục, không phải một câu đoán.
 *
 * `watermark_run` / `watermark_retry` trả về ảnh chụp CẢ SỔ (không phải phần thêm), nhưng không
 * trả cờ `running` — cờ ấy chỉ có trong `watermark_queue_status`. Suy nó ra ở đây thay vì gán
 * `true`: một lô mà mọi mục bị Rust từ chối ngay (nguồn biến mất) sẽ để lại một spinner quay
 * mãi, và spinner ấy khoá luôn nút chạy lô sau.
 */
function conViec(items: readonly TomTatMuc[]): boolean {
  return items.some((m) => m.status === 'pending' || m.status === 'running');
}

/** Ảnh chụp hàng đợi hiện thời — đọc đồng bộ, cho lần vẽ đầu tiên của component. */
export function hangChoWatermark(): AnhChupHangCho {
  return anhChup;
}

/** Đăng ký nghe. Trả hàm huỷ đăng ký (khuôn `onBatchRunningChange`). */
export function onWatermarkChange(cb: (anh: AnhChupHangCho) => void): () => void {
  nguoiNghe.add(cb);
  return () => {
    nguoiNghe.delete(cb);
  };
}

/**
 * Cắm tai nghe MỘT LẦN cho cả đời tiến trình webview.
 *
 * Gọi từ `CutWorkspace` lúc mount. Không huỷ khi unmount, và đó là chủ ý: lô vẫn chạy trong Rust
 * khi người dùng nhảy sang workspace khác, và một tai nghe bị gỡ giữa lô là một bảng trạng thái
 * chết lặng lúc quay lại. Đổi lại nó tốn đúng một listener — cùng đánh đổi mà
 * `initGenerateService` bên MiniMax đã chọn và đã đo (§C tầng của `verify-ketcuc`).
 */
export function initWatermarkService(): void {
  if (daCamTai || !coEngineWatermark()) return;
  daCamTai = true;
  void tauri()
    .then(({ listen }) =>
      listen(KENH_WATERMARK, (e) => {
        phatRa(gopSuKien(anhChup, e.payload));
      }),
    )
    .catch(() => {
      // Không cắm được tai thì vẫn còn `dongBoHangCho()` mỗi lần mở hộp thoại — mất tiến độ
      // theo thời gian thực, không mất trạng thái. Hạ cờ để lần mount sau thử lại.
      daCamTai = false;
    });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SÁU LỆNH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** DÒ VÙNG cho 1..n clip. Một lệnh cho cả hai ca — xem docstring `watermark_detect`. */
export async function doVungWatermark(
  paths: string[],
  options: ThamSoDo,
): Promise<KetQuaDoClip[]> {
  const { invoke } = await tauri();
  return invoke<KetQuaDoClip[]>('watermark_detect', { paths, options });
}

/** Xếp hàng và chạy. Trả về NGAY: tiến độ đi qua kênh sự kiện. */
export async function chayXoaWatermark(
  items: YeuCauMuc[],
  options: ThamSoXoa,
): Promise<{ accepted: TomTatMuc[]; rejected: [string, string][] }> {
  const { invoke } = await tauri();
  const nhan = await invoke<{ accepted: TomTatMuc[]; rejected: [string, string][] }>(
    'watermark_run',
    { items, options },
  );
  // Rust phát `queued` ngay sau khi nhận, nhưng lời hồi đáp IPC có thể về TRƯỚC event ấy (đúng
  // khoảnh §N1). Cập nhật sổ tại chỗ để bảng không nhấp nháy «rỗng → có hàng».
  phatRa({ ...anhChup, items: nhan.accepted, running: conViec(nhan.accepted) });
  return nhan;
}

/** Huỷ một mục (`clipId`) hoặc CẢ hàng (bỏ trống). Idempotent tới tận UI — §N4. */
export async function huyWatermark(clipId?: string): Promise<void> {
  const { invoke } = await tauri();
  await invoke<null>('watermark_cancel', { clipId: clipId ?? null });
  // Rust KHÔNG phát event cho mục chưa spawn (nó đổi trạng thái tại chỗ) — nên phải tự đi hỏi
  // lại, đúng luật §N4. Thiếu dòng này: bấm Huỷ một mục còn chờ thì bảng vẫn khoe «đang chờ».
  await dongBoHangCho();
}

/** THỬ LẠI mục hỏng/đã huỷ. Bỏ trống = mọi mục thử lại được. */
export async function thuLaiWatermark(clipIds?: string[]): Promise<void> {
  const { invoke } = await tauri();
  const items = await invoke<TomTatMuc[]>('watermark_retry', { clipIds: clipIds ?? null });
  phatRa({ ...anhChup, items, running: conViec(items) });
}

/** Dọn các mục đã xong/hỏng/huỷ khỏi bảng. Mục đang chạy KHÔNG bị đụng. */
export async function donHangChoWatermark(): Promise<void> {
  const { invoke } = await tauri();
  const anh = await invoke<AnhChupHangCho>('watermark_clear_finished');
  phatRa(anh);
}

/**
 * XOÁ file trong SÂN XEM TRƯỚC (mũi FC-LUỒNG, 29/08) — gọi khi bản sạch cũ bị thay bởi lượt
 * xoá mới, hoặc khi dự án bị dọn. Rust tự kiểm «file có nằm trong sân không» (xem
 * `watermark_discard_staged`), nên một đường dẫn lạ lọt vào đây bị từ chối chứ không bị xoá.
 * Trả về số file đã xoá thật; lỗi IPC nuốt tại chỗ — dọn rác hỏng thì `RunEvent::Exit` dọn bù,
 * không đáng chặn luồng chính.
 */
export async function xoaFileStaging(paths: string[]): Promise<number> {
  if (!coEngineWatermark() || paths.length === 0) return 0;
  try {
    const { invoke } = await tauri();
    return await invoke<number>('watermark_discard_staged', { paths });
  } catch {
    return 0;
  }
}

/** Trạng thái worker LaMa — hỏi CHÍNH tiến trình (Rust `try_wait`), cho kịch bản `.app` và sổ. */
export async function trangThaiModelWatermark(): Promise<{ loaded: boolean; pid: number | null; alive: boolean }> {
  if (!coEngineWatermark()) return { loaded: false, pid: null, alive: false };
  const { invoke } = await tauri();
  return invoke('watermark_model_status');
}

/** Hỏi lại Rust ảnh chụp cả hàng — mở lại hộp thoại giữa lô phải dựng đúng bảng. */
export async function dongBoHangCho(): Promise<void> {
  if (!coEngineWatermark()) return;
  const { invoke } = await tauri();
  const anh = await invoke<AnhChupHangCho>('watermark_queue_status');
  phatRa(anh);
}
