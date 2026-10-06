/**
 * Persisting the operator's defaults between sessions.
 *
 * The Control Center's SAVE_SETTINGS button existed in the prototype and did nothing at all: it set
 * a boolean, painted a green "SETTINGS_SAVED" banner for two seconds, and let it fade. Nothing was
 * written anywhere, so every reload put the output folder back to "Not set", the cut mode back to
 * `copy`, and manifest/overwrite back to their defaults — while the interface had explicitly told
 * the operator their settings were saved. For a studio that runs this on the same machine into the
 * same RAID folder every shoot day, re-picking the folder on every launch is not a small thing, and
 * being told it was remembered when it was not is worse than having no button.
 *
 * What is deliberately NOT persisted:
 *
 *   • The cut list, the source file and the render queue. A `File`/directory handle cannot survive a
 *     reload, and a 34-row cut list restored against a source the operator has not re-opened would
 *     be a cut list pointing at nothing. The audit files that separately (RG-22 / SM-14); it needs
 *     a real project format, not a settings blob.
 *   • `outputDir` on the web build. There it is a directory-handle *name*, not a path anything can
 *     write to, so restoring it would show a folder that does not exist and make the render button
 *     look armed. The desktop build stores an absolute path, which is exactly what should come back.
 *
 * Every entry point is defensive: `localStorage` throws in a private window and in a webview with
 * storage disabled, and a corrupt value must never take the app down with it.
 */

import { DEFAULT_LOG_SCHEMA, normalizeLogSchema } from '../core/logSchema';
import type { LogSchema } from '../core/logSchema';
import { chuanHoaPresetMau } from '../core/presetMau';
import type { PresetMau } from '../core/presetMau';
import type { RenderSettings as CutSettings } from '../core/types';
// C-15: lời «blob hỏng, về mặc định» đi qua loa của store (host dịch + toast), không nuốt lặng.
import { storeNotice } from '../store/noticeBridge';
import { DEFAULT_RENDER_SETTINGS } from '../core/types';
import { isDesktop } from '../engine';

const STORAGE_KEY = 'fastcut.settings.v1';

/**
 * Only these keys round-trip. Anything else in `cutSettings` is derived or per-run.
 *
 * **`mode` is deliberately not one of them, and that is a decision, not an omission.**
 *
 * Every other field here is cheap to get wrong: a stale output folder is one click, a wrong
 * container is one dropdown. `mode: 'precise'` is not. Measured on the studio's own master
 * (2160x3840, 30 fps, 35:29), a stream copy of the whole cut list takes 33 seconds and a re-encode
 * takes about 56 minutes — the same 31 clips, ~100x the wall clock — and the operator has already
 * lived through that once: 26 minutes for 7 clips before they stopped it by hand. Persisting the
 * setting means one SAVE_SETTINGS press with FRAME EXACT selected turns every launch from then on
 * into an hour-long render, with nothing on screen to say a stored preference is the reason. There
 * is no symptom to follow back to the cause.
 *
 * Frame-exactness is also a property of one job — "this particular cut has to land on an exact
 * frame" — not of a studio. The studio's standing preference is what the app exists to do: copy the
 * master's own bytes, losslessly, at disk speed. So the session always opens on `copy`, and choosing
 * FRAME EXACT is a decision made in front of the batch it costs, where the render dialog now prints
 * what it will cost on the button itself.
 *
 * A `mode` written by an older build is read and discarded (see `loadSettings`), so an operator who
 * saved `precise` last week is not left re-encoding for ever with no way to notice.
 */
export interface PersistedSettings {
  cutSettings: Pick<
    CutSettings,
    | 'outputDir'
    | 'container'
    | 'encoder'
    | 'quality'
    | 'concurrency'
    | 'writeManifest'
    | 'overwrite'
    | 'indexPrefix'
  >;
  /**
   * The timeline's SNAP flag — `state.autoSnapping`, the one `collectSnapEdges` actually reads.
   *
   * It used to persist `systemConfig.autoSnapToClips`, a field with no reader anywhere: the Control
   * Center's checkbox wrote it, this service round-tripped it and `main.tsx` restored it, while the
   * timeline obeyed a different flag entirely. So the drawer could sit at OFF while the SNAP chip
   * read ON, and the toggle the operator actually used was never remembered despite SAVE_SETTINGS
   * promising it was.
   */
  autoSnapping: boolean;
  /**
   * Chip LINK trên Timeline — `state.trackLinkage`, quyết định overlay/nhạc có đi theo clip khi
   * kéo. Bổ sung 24/08: nó là toggle DUY NHẤT trong bộ ba CapCut (SNAP/MAGNET/LINK) không được
   * lưu ở đâu cả — người quen tắt LINK để dời clip mà không kéo add-in theo sẽ thấy nó lặng lẽ
   * bật lại sau mỗi lần mở app, và cú kéo đầu tiên lôi cả overlay/nhạc đi ngoài ý muốn. Đi đường
   * settings MÁY (thói quen thao tác, như autoSnapping) và CỐ Ý không vào file dự án — khoá
   * `fastcut.settings.v1` là blob tự do nên thêm trường không đổi format, còn schema dự án thì
   * đổi là chuyện của mọi máy mở file đó.
   */
  trackLinkage: boolean;
  /**
   * HÍT NHỊP (HM-FC-05) — công tắc cạnh SNAP. Thói quen theo MÁY như SNAP. Chỉ ghi khi TẮT
   * (`false`): vắng = bật = mặc định, nên blob của mọi máy chưa từng tắt nó giữ nguyên từng byte.
   */
  hitNhip?: boolean;
  timelineZoom: number;
  /**
   * Cách đọc nhật ký quay (04/09) — slice RIÊNG, không vào `RenderSettings` (nó không
   * phải tham số render) và không vào file dự án (log là thói quen của studio, không của một dự
   * án). Blob đời cũ thiếu trường ⇒ mặc định = hợp đồng hôm nay.
   */
  logSchema: LogSchema;
  logSchemaPresets: LogSchema[];
  /**
   * PRESET MÀU của người dùng — bộ màu một clip cất lại thành một cái tên.
   *
   * Đi đường settings MÁY chứ không file dự án, cùng đúng lý lẽ đã viết cho `trackLinkage` ở
   * trên: khoá `fastcut.settings.v1` là blob tự do nên thêm trường không đổi format của ai, còn
   * schema dự án thì đổi là chuyện của MỌI máy mở file đó. Và một kho preset là thói quen của
   * studio — mở dự án của tháng trước không được nuốt mất nó.
   *
   * TÁM PRESET ĐÓNG KÈM KHÔNG NẰM Ở ĐÂY: chúng là hằng số trong `core/presetMau.ts`. Ghi chúng
   * xuống đĩa là để một blob đời cũ có thể làm mất chúng, và để một bản app sau không sửa được
   * số của chính mình.
   */
  mauPresets: PresetMau[];
}

export interface PersistInput {
  cutSettings: CutSettings;
  autoSnapping: boolean;
  trackLinkage: boolean;
  hitNhip?: boolean;
  timelineZoom: number;
  logSchema: LogSchema;
  logSchemaPresets: LogSchema[];
  mauPresets: PresetMau[];
}

function storage(): Storage | null {
  try {
    // Touching `localStorage` at all throws in a webview with site data blocked, so this has to be
    // inside the try, not just the read.
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads the saved defaults, or null when there are none or they are unusable.
 *
 * Every field is validated against the live default rather than trusted: a settings blob written by
 * an older build (or hand-edited) must not be able to put `mode: undefined` into the object that
 * `engine.run` receives.
 */
export function loadSettings(): PersistedSettings | null {
  const store = storage();
  if (!store) return null;

  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSettings> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const saved = (parsed.cutSettings ?? {}) as Partial<CutSettings>;
    const d = DEFAULT_RENDER_SETTINGS;

    return {
      cutSettings: {
        // A path from a desktop session is meaningless in a browser tab, and vice versa.
        outputDir: isDesktop && typeof saved.outputDir === 'string' ? saved.outputDir : '',
        container: ['same', 'mp4', 'mov', 'mkv'].includes(saved.container as string)
          ? (saved.container as CutSettings['container'])
          : d.container,
        encoder: ['auto', 'h264', 'hevc', 'prores'].includes(saved.encoder as string)
          ? (saved.encoder as CutSettings['encoder'])
          : d.encoder,
        quality: isFiniteInRange(saved.quality, 0, 51) ? (saved.quality as number) : d.quality,
        concurrency: isFiniteInRange(saved.concurrency, 1, 16)
          ? Math.round(saved.concurrency as number)
          : d.concurrency,
        writeManifest:
          typeof saved.writeManifest === 'boolean' ? saved.writeManifest : d.writeManifest,
        overwrite: typeof saved.overwrite === 'boolean' ? saved.overwrite : d.overwrite,
        indexPrefix: typeof saved.indexPrefix === 'boolean' ? saved.indexPrefix : d.indexPrefix,
      },
      autoSnapping: typeof parsed.autoSnapping === 'boolean' ? parsed.autoSnapping : true,
      /* LINKAGE mặc định TẮT (feedback 05/09, mục 2.3): «Lớp chữ và ảnh phải là lớp timeline độc
         lập, như CapCut hay Premiere, không tự động phụ thuộc vào một clip nguồn.» Hợp đồng 24/08
         («blob thiếu trường ⇒ BẬT, đúng hành vi trước đó») bị ghi đè ở đúng một vế: máy CHƯA từng
         lưu LINK (blob đời cũ, hoặc chưa có blob — xem `trackLinkage: false` ở useStore) mở ra là
         TẮT. Vế còn lại giữ nguyên: ai đã lưu true/false thì đọc đúng giá trị đã lưu — không lật
         ngược ý người dùng. Nút LINK trên timeline còn nguyên, bật là đi theo như trước. */
      trackLinkage: typeof parsed.trackLinkage === 'boolean' ? parsed.trackLinkage : false,
      ...(parsed.hitNhip === false ? { hitNhip: false } : {}),
      timelineZoom: isFiniteInRange(parsed.timelineZoom, 2, 200) ? (parsed.timelineZoom as number) : 40,
      // Schema rác (sửa tay, bản cũ) ⇒ mặc định; preset rác ⇒ rơi từng cái, không kéo cả danh sách.
      logSchema: normalizeLogSchema(parsed.logSchema) ?? DEFAULT_LOG_SCHEMA,
      logSchemaPresets: Array.isArray(parsed.logSchemaPresets)
        ? parsed.logSchemaPresets
            .map((p) => normalizeLogSchema(p))
            .filter((p): p is LogSchema => p !== null)
        : [],
      /* Cùng luật «rơi từng cái» với dòng ngay trên, và ở đây nó gánh thêm một việc: preset trỏ
         vào một LUT không có thật bị bỏ tại chỗ này (`chuanHoaPresetMau`), vì `chuoiLut` gặp
         đường dẫn `.cube` không tồn tại thì ffmpeg bỏ CẢ CLIP chứ không bỏ cái LUT. */
      mauPresets: Array.isArray(parsed.mauPresets)
        ? parsed.mauPresets
            .map((p) => chuanHoaPresetMau(p))
            .filter((p): p is PresetMau => p !== null)
        : [],
    };
  } catch {
    // A corrupt blob is dropped rather than repaired: the defaults are known-good and the operator
    // can re-save in one click. C-15 (05/09 đêm): dropped OUT LOUD — the host speaker is plugged in
    // before `loadSettings()` runs (`initCutSettings`), so this toast reaches the screen.
    storeNotice('warn', 'Saved Fast Cut settings could not be read, so the defaults are in use. Change any setting once to overwrite the broken copy.');
    return null;
  }
}

/** Returns false when the browser refused to store anything, so the UI can say so honestly. */
export function saveSettings(input: PersistInput): boolean {
  const store = storage();
  if (!store) return false;

  const payload: PersistedSettings = {
    cutSettings: {
      // No `mode`. See PersistedSettings — a saved `precise` is a silent hour on every future launch.
      outputDir: isDesktop ? input.cutSettings.outputDir : '',
      container: input.cutSettings.container,
      encoder: input.cutSettings.encoder,
      quality: input.cutSettings.quality,
      concurrency: input.cutSettings.concurrency,
      writeManifest: input.cutSettings.writeManifest,
      overwrite: input.cutSettings.overwrite,
      indexPrefix: input.cutSettings.indexPrefix,
    },
    autoSnapping: input.autoSnapping,
    trackLinkage: input.trackLinkage,
    ...(input.hitNhip === false ? { hitNhip: false } : {}),
    timelineZoom: input.timelineZoom,
    logSchema: input.logSchema,
    logSchemaPresets: input.logSchemaPresets,
    mauPresets: input.mauPresets,
  };

  try {
    store.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // Quota exceeded, or storage disabled between the read and the write.
    return false;
  }
}

function isFiniteInRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
