/**
 * Picks the engine for whichever shell the app is running in.
 *
 * Resolved once at module load. There is no scenario where a running app switches between the
 * browser and the desktop shell, and re-checking on every call would only invite a race where two
 * parts of the UI disagree about whether cutting is possible.
 */

import { isTauri, NativeEngine, resolveHwEncoder } from './native';
import { WebEngine, webSourceUrl } from './web';
import type { HwEncoder as HwEncoderName } from './ffmpegArgs';
import type { RenderSettings as RenderSettingsShape } from '../core/types';
import type {
  Engine,
  MediaKind as MediaKindType,
  MediaRef as MediaRefType,
  SourceRef as SourceRefType,
} from './types';

export const engine: Engine = isTauri() ? new NativeEngine() : new WebEngine();

export const isDesktop = isTauri();

/**
 * File vừa THẢ → SourceRef, bản WEB/dev: cùng sổ objectURL với `pickSources`, path là sentinel
 * `web:` như mọi khi.
 *
 * Bản cài KHÔNG đi lối này nữa — nó không còn nhìn thấy một `File` nào (xem hàm ngay dưới).
 */
export async function droppedSourceRef(file: File): Promise<SourceRefType | null> {
  if (isTauri()) return null;
  return (engine as WebEngine).registerDroppedSource(file);
}

/**
 * ĐƯỜNG DẪN vừa thả → SourceRef, bản CÀI (20/08).
 *
 * Bản 19/08 hỏi Rust đọc DRAG PASTEBOARD sau cú thả rồi đối chiếu tên file. Đường đó là ngõ cụt
 * đã đo — macOS trả `(null)` cho file-flavor của drag pasteboard với tiến trình không phải đích
 * kéo đang hoạt động; số nằm ở doc `cut::source_ref_for_path` trong `src-tauri/src/cut.rs`. Nay
 * đường dẫn tới thẳng từ sự kiện native (`lib/dropRouter.ts`) và Rust chỉ còn phải trả lời một
 * câu duy nhất: thứ này có thật sự là một FILE không.
 *
 * `null` từ đây nghĩa HẸP: path không đọc được / không phải file (kéo cả thư mục vào). Nó KHÔNG
 * còn nghĩa «không lấy được đường dẫn» như bản cũ, nên câu cảnh báo của người gọi cũng phải đổi.
 */
export async function droppedSourceRefFromPath(path: string): Promise<SourceRefType | null> {
  if (!isTauri()) return null;
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return core.invoke<SourceRefType | null>('source_ref_for_path', { path }).catch(() => null);
}

/**
 * A URL the `<video>` element can actually play for a picked source.
 *
 * The two shells reach a file completely differently: the browser has a `Blob` and an object URL,
 * while the desktop shell has an absolute path that a webview refuses to load directly for security
 * reasons and must be routed through Tauri's asset protocol. Every caller wants the same thing —
 * "give me something I can put in `src`" — so the difference is resolved here rather than in each
 * component.
 *
 * Returns null when there is nothing playable, and the caller shows the empty state.
 */
export async function sourcePlaybackUrl(source: SourceRefType | null): Promise<string | null> {
  if (!source) return null;

  if (!isTauri()) return webSourceUrl(source.path);

  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return core.convertFileSrc(source.path);
}

/**
 * Picks an overlay image or a music file, whichever shell we are in.
 *
 * A convenience over `engine.pickMedia` so a component does not have to import the engine instance
 * just to open a picker — and so the one thing callers must not do (build their own
 * `<input type="file">`) has an obvious alternative. Inside the Tauri webview that input yields a
 * `Blob` with no path, which is why overlays could be placed and never exported.
 */
export async function pickMedia(kind: MediaKindType): Promise<MediaRefType | null> {
  return engine.pickMedia(kind);
}

/**
 * Chọn một file dự án `.fastcut.json`, whichever shell we are in (thêm 15/08).
 *
 * Cùng lý do tồn tại với `pickMedia`: người gọi không phải tự dựng `<input type="file">` (thứ
 * trong webview Tauri không cho đường dẫn), và không phải nhớ rằng phương thức trên `Engine` là
 * TUỲ CHỌN — engine nào không cài thì trả `null` ở đây, y như hộp thoại bị đóng.
 */
export async function pickProjectFile(): Promise<SourceRefType | null> {
  return engine.pickProjectFile ? engine.pickProjectFile() : null;
}

/** Đọc file chữ vừa chọn. Ném lỗi bằng lời khi engine không đọc được — toast in nguyên. */
export async function readTextFile(path: string): Promise<string> {
  if (!engine.readTextFile) throw new Error('This build cannot read files from disk.');
  return engine.readTextFile(path);
}

export * from './types';
export { buildScript, buildManifest } from './script';
export type { ManifestEntry, ScriptFlavour } from './script';
export { webSourceUrl, webSourceFile, releaseWebSource, releaseWebMedia } from './web';
export {
  cancelNativeTask,
  nativeFfmpegStatus,
  nativeSaveTextFile,
  nativeQuetChuyenDong,
  nativeQuetRanhCanh,
  nativeWatermarkCapabilities,
} from './native';
export type { WatermarkCapabilities } from './native';
export type { CuaQuetTho, KetQuaQuetRanh } from './native';

/**
 * The hardware encoder a FRAME EXACT batch would use on this machine, or null for a software one.
 *
 * Exposed to the UI for one reason: the render dialog quotes how long a re-encode will take, and the
 * true answer differs by 2.5x depending on this. A fixed constant would have to be wrong for one of
 * the two populations, and the whole point of that estimate is that the last fixed constant said
 * "roughly realtime" for something measured at 0.58x.
 *
 * Answers null on the browser build, where nothing is spawned at all.
 */
export async function hardwareEncoder(
  encoder: RenderSettingsShape['encoder'],
): Promise<HwEncoderName | null> {
  if (!isTauri()) return null;
  return resolveHwEncoder(encoder);
}
