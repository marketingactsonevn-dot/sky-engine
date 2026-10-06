/**
 * CỬA IPC CỦA BỘ NGHE (whisper) — lô 1 của `phude.rs`, dùng cho ModelCard trong Trung tâm cấu hình.
 *
 * Bọc các lệnh model nghe + kênh tiến độ `phude-progress`. Catalog (URL · size · sha256 · giấy phép)
 * GHIM BÊN RUST — webview chỉ gửi `id`, KHÔNG BAO GIỜ gửi URL/hash.
 *
 * Tên lệnh gõ THẲNG tại chỗ gọi (`invoke('whisper_…')`) để `check:cut:ipc` đối chiếu được với
 * `generate_handler!`. Huỷ tải = `cancel_cut(taskId)` — cùng sổ `cut::Running` với lượt nghe.
 */

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type ListenFn = <T>(event: string, handler: (e: { payload: T }) => void) => Promise<() => void>;

let invokeRef: InvokeFn | null = null;
let listenRef: ListenFn | null = null;

/** Nạp động — bản trình duyệt (dev `vite`, gate jsdom) không có Tauri; chỉ nổ lúc gọi. */
async function tauri(): Promise<{ invoke: InvokeFn; listen: ListenFn }> {
  if (!invokeRef || !listenRef) {
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const event = await import(/* @vite-ignore */ '@tauri-apps/api/event');
    invokeRef = core.invoke as InvokeFn;
    listenRef = event.listen as unknown as ListenFn;
  }
  return { invoke: invokeRef, listen: listenRef };
}

/** Một model của catalog nhìn từ đĩa — trùng `TrangThaiModelNghe` bên Rust (snake_case). */
export interface ModelNghe {
  id: string;
  /** Tên file trong kho. */
  ten: string;
  nhan: string;
  so_byte: number;
  sha256: string;
  min_ram_gb: number;
  trang_thai: 'da-cai' | 'chua-cai' | 'dang-tai' | 'sai-co';
  duong: string | null;
  byte_co: number;
}

/** Trả lời của `whisper_status` — trùng `TrangThaiNghe` bên Rust. */
export interface TrangThaiNghe {
  co_bo_nghe: boolean;
  duong_bo_nghe: string;
  kho_model: string;
  model_co: Array<[string, number]>;
  mac_dinh: string;
  model_chon: string | null;
  dang_ban: boolean;
  trong_byte: number;
  models: ModelNghe[];
}

/** Nhịp tiến độ của mọi việc dài trong `phude.rs` (tải · nghe · dời kho). */
export interface TienDoPhuDe {
  task_id: string;
  phan_tram: number;
  chu: string;
  viec: 'tai-model' | 'nghe' | 'doi-kho';
  ket: 'xong' | 'loi' | null;
}

export async function whisperStatus(): Promise<TrangThaiNghe> {
  const { invoke } = await tauri();
  return invoke<TrangThaiNghe>('whisper_status');
}

/** Tải theo `id` catalog. Resolve = đường file đã cài (có thể ở kho cũ). Huỷ bằng `huyViecPhuDe`. */
export async function whisperTaiModel(taskId: string, id: string): Promise<string> {
  const { invoke } = await tauri();
  return invoke<string>('whisper_tai_model', { taskId, id });
}

/** Xoá file của MỘT model catalog (+ `.part`). Rust từ chối khi đang bận. */
export async function whisperXoaModel(id: string): Promise<TrangThaiNghe> {
  const { invoke } = await tauri();
  return invoke<TrangThaiNghe>('whisper_xoa_model', { id });
}

export async function whisperChonModel(id: string): Promise<TrangThaiNghe> {
  const { invoke } = await tauri();
  return invoke<TrangThaiNghe>('whisper_chon_model', { id });
}

/** Hộp chọn thư mục — `null` = đóng tay trắng. CHƯA persist; `whisperDatKho` mới ghi. */
export async function whisperChonKho(): Promise<string | null> {
  const { invoke } = await tauri();
  return invoke<string | null>('whisper_chon_kho');
}

/** `chuyenFile=false`: chỉ TRỎ sang kho mới · `true`: DỜI file (chép → so byte/sha → xoá nguồn). */
export async function whisperDatKho(kho: string, chuyenFile: boolean): Promise<TrangThaiNghe> {
  const { invoke } = await tauri();
  return invoke<TrangThaiNghe>('whisper_dat_kho', { kho, chuyenFile });
}

export async function huyViecPhuDe(taskId: string): Promise<void> {
  const { invoke } = await tauri();
  await invoke<void>('cancel_cut', { taskId });
}

export async function onTienDoPhuDe(handler: (e: TienDoPhuDe) => void): Promise<() => void> {
  const { listen } = await tauri();
  return listen<TienDoPhuDe>('phude-progress', (e) => handler(e.payload));
}
