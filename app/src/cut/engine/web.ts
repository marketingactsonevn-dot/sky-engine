/**
 * Browser engine — everything except the cutting.
 *
 * A deliberate decision: this does **not** bundle ffmpeg.wasm.
 *
 * The studio's real source is 6.5 GB. ffmpeg.wasm has to mount its input into a virtual filesystem
 * and holds each output in the WASM heap, which tops out around 2 GB and is roughly an order of
 * magnitude slower than a native binary. Shipping it would produce a button that works on a 200 MB
 * test clip and then fails, slowly, on the file that actually matters — the exact failure mode that
 * made the original prototype useless. It would also add tens of megabytes to the bundle that has
 * to be re-uploaded to AI Studio.
 *
 * So the browser build does the half it is genuinely good at: read the log, validate it, let the
 * user fix timecodes against a preview, resolve all 31 filenames — and then emit a script that runs
 * the real FFmpeg. Same arguments, same output, no false promises.
 */

import type {
  CutOutcome,
  Engine,
  EngineCapabilities,
  MediaKind,
  MediaRef,
  RunOptions,
  SourceRef,
} from './types';
import type { ProbeResult } from '../core/types';

/** Object URLs for picked files, so the preview player can stream them without loading into RAM. */
const objectUrls = new Map<string, { url: string; file: File }>();

/**
 * File dự án `.fastcut.json` vừa chọn, theo nhãn `web:project:…` (thêm 15/08). Tách khỏi
 * `objectUrls` vì đây là File để ĐỌC CHỮ, không có object URL nào để phát và không có gì để revoke;
 * một dự án chỉ vài chục KB nên giữ tới cuối phiên không đáng kể.
 */
const projectFiles = new Map<string, File>();

export function webSourceUrl(path: string): string | null {
  return objectUrls.get(path)?.url ?? null;
}

export function webSourceFile(path: string): File | null {
  return objectUrls.get(path)?.file ?? null;
}

/** Releases a picked file's object URL. Called when a new source replaces the old one. */
export function releaseWebSource(path: string): void {
  const entry = objectUrls.get(path);
  if (entry) {
    URL.revokeObjectURL(entry.url);
    objectUrls.delete(path);
  }
}

/**
 * Releases an overlay image or music file picked with `pickMedia`.
 *
 * The same store as sources, because a `MediaRef.path` on web is the same kind of `web:` sentinel —
 * but named separately so a caller deleting an overlay is not left wondering whether the function
 * for sources is the right one. Deleting an add-in without calling this leaks the blob for the rest
 * of the session, which on a folder of PNGs adds up.
 */
export function releaseWebMedia(path: string): void {
  releaseWebSource(path);
}

/**
 * How long a `<video>` element may sit without answering before the probe gives up.
 *
 * A container the webview neither decodes nor rejects fires **neither** `loadedmetadata` nor
 * `error` — it simply never answers. Without this the returned promise never settles, so the
 * `Promise.all` in the loader never resolves, the `finally` that clears the loading flag never runs,
 * and LOAD_VIDEO stays disabled for the rest of the session with nothing on the timeline. A probe
 * that gives up is a warning on screen; one that hangs is a dead app.
 */
const PROBE_TIMEOUT_MS = 20000;

/** What an `<input accept>` should offer, matching the native picker's extension filters. */
const MEDIA_ACCEPT: Record<MediaKind, string> = {
  image: 'image/*,.png,.jpg,.jpeg,.webp,.gif',
  audio: 'audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg',
  video: 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi',
};

export class WebEngine implements Engine {
  readonly capabilities: EngineCapabilities = {
    canCut: false,
    canProbe: true,
    canChooseOutputDir: false,
    // The browser streams the file from disk for playback, so a large source is fine to *preview*.
    maxSourceBytes: Number.POSITIVE_INFINITY,
    label: 'Browser',
    limitation:
      'This build cannot cut video - a browser cannot run FFmpeg over a file this size. ' +
      'You can still check and fix everything here, then press "Export script" to run the cuts ' +
      'on your machine.',
  };

  /** File THẢ vào (không qua hộp thoại) — cùng sổ objectUrls với pickSources, cùng vòng đời. */
  registerDroppedSource(file: File): SourceRef {
    const path = `web:${file.name}:${file.size}`;
    releaseWebSource(path);
    objectUrls.set(path, { url: URL.createObjectURL(file), file });
    return { path, name: file.name, sizeBytes: file.size };
  }

  /** CHỌN ĐƯỢC NHIỀU (Mũi D, 27/08) — cùng sổ objectUrls với registerDroppedSource; mỗi file
   *  một entry, thứ tự giữ đúng thứ tự `input.files` trả. */
  async pickSources(): Promise<SourceRef[]> {
    const files = await promptForFiles('video/*,.mp4,.mov,.mkv,.mxf,.m4v');
    return files.map((file) => {
      const path = `web:${file.name}:${file.size}`;
      releaseWebSource(path);
      objectUrls.set(path, { url: URL.createObjectURL(file), file });
      return { path, name: file.name, sizeBytes: file.size };
    });
  }

  async pickOutputDir(): Promise<string | null> {
    return null;
  }

  /**
   * `<input type="file">` is the right picker here — a browser has no other one, and unlike inside
   * the Tauri webview there is no path to be had anyway. What matters is that the shape returned is
   * the same `MediaRef` the desktop engine returns, so no caller has to know which build it is in.
   *
   * `path` stays the `web:` sentinel: the exporter already treats that as "no real file", falls
   * back to the script, and writes the asset's name into it for the operator to fix up.
   */
  async pickMedia(kind: MediaKind): Promise<MediaRef | null> {
    const file = await promptForFile(MEDIA_ACCEPT[kind]);
    if (!file) return null;

    // The kind is part of the key so a logo and a jingle that happen to share a name and size do
    // not collide and revoke each other's blob.
    const path = `web:${kind}:${file.name}:${file.size}`;
    releaseWebMedia(path);

    const url = URL.createObjectURL(file);
    objectUrls.set(path, { url, file });

    return { path, name: file.name, url, sizeBytes: file.size };
  }

  /**
   * Reads what a `<video>` element can tell us: duration and pixel dimensions. Codec, bitrate and
   * frame rate are not exposed to script, so those stay undefined rather than being guessed —
   * the UI shows "—" instead of a number that might be wrong.
   */
  async probe(source: SourceRef): Promise<ProbeResult | null> {
    const url = webSourceUrl(source.path);
    if (!url) return null;

    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;

      let settled = false;
      const cleanup = () => {
        window.clearTimeout(timer);
        video.onloadedmetadata = null;
        video.onerror = null;
        video.removeAttribute('src');
        video.load();
      };

      // Exactly once, whichever way it ends — including the way that used to be no way at all.
      const finish = (result: ProbeResult | null) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };

      const timer = window.setTimeout(() => finish(null), PROBE_TIMEOUT_MS);

      video.onloadedmetadata = () => {
        const result: ProbeResult = {
          durationSec: Number.isFinite(video.duration) ? video.duration : 0,
          sizeBytes: source.sizeBytes,
          formatName: source.name.split('.').pop() ?? '',
          bitrateBps: 0,
          streams: [],
          video: {
            index: 0,
            codecType: 'video',
            codecName: 'unknown',
            width: video.videoWidth || undefined,
            height: video.videoHeight || undefined,
          },
        };
        finish(result);
      };

      video.onerror = () => {
        // ProRes and many camera codecs simply will not decode in a browser. That is not an app
        // bug and the UI says so rather than showing a broken player.
        finish(null);
      };

      video.src = url;
    });
  }

  async keyframesNear(): Promise<number[]> {
    // Reading packet headers requires a demuxer the browser does not expose. With no measurement
    // the clip card simply shows no drift badge, instead of inventing a figure.
    return [];
  }

  /**
   * File dự án trên web (thêm 15/08): `<input type=file accept=.json>` là hộp chọn duy nhất trình
   * duyệt có. `File` được giữ trong `projectFiles` dưới một nhãn `web:` — cùng quy ước với nguồn
   * video — để `readTextFile` đọc bằng chính nhãn ấy; nhờ vậy `services/projectFile.ts` viết MỘT
   * đường «chọn → đọc» cho cả hai shell thay vì phân nhánh theo nền tảng.
   */
  async pickProjectFile(): Promise<SourceRef | null> {
    const file = await promptForFile('.json,application/json');
    if (!file) return null;

    const path = `web:project:${file.name}:${file.size}`;
    projectFiles.set(path, file);
    return { path, name: file.name, sizeBytes: file.size };
  }

  async readTextFile(path: string): Promise<string> {
    const file = projectFiles.get(path);
    if (!file) throw new Error(`No file is held for ${path}. Pick it again.`);
    return file.text();
  }

  async run(_options: RunOptions): Promise<CutOutcome[]> {
    throw new Error(
      'This build cannot cut video. Use "Export script" and run the generated file on a machine ' +
        'with FFmpeg, or open the macOS / Windows app.',
    );
  }
}

function promptForFile(accept: string): Promise<File | null> {
  return promptForFiles(accept, false).then((files) => files[0] ?? null);
}

/** Bản NHIỀU FILE của promptForFile (Mũi D, 27/08) — cùng một input, chỉ thêm `multiple`.
 *  Hộp bị đóng ⇒ mảng rỗng, không phải lỗi. */
function promptForFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;

    input.onchange = () => resolve([...(input.files ?? [])]);
    // `cancel` fires in modern browsers when the dialog is dismissed; without it the promise
    // would hang forever and the picker button would appear dead on a second click.
    input.oncancel = () => resolve([]);

    input.click();
  });
}
