/**
 * NHỚ THIẾT LẬP DOWNLOAD GIỮA CÁC PHIÊN — `localStorage['download.settings.v1']`.
 *
 * Theo lệ `fastcut.settings.v1` (`cut/services/settingsService.ts`): mọi cửa vào đều phòng thủ —
 * `localStorage` NÉM trong cửa sổ riêng tư và trong webview tắt storage, và một giá trị hỏng không
 * bao giờ được kéo app chết theo. Lưu là TỰ ĐỘNG khi đổi (lệ của app chủ, không có nút SAVE);
 * việc nghe-và-lưu nằm ở `host.ts::initDownloadSettings`, file này chỉ biết đọc/ghi.
 *
 * WHAT IS SAVED: exactly `DownloadSettings` + the clipboard-suggestion switch. The queue is NOT
 * saved — it lives only for the session and is not restored after relaunch (`WS-DOWNLOAD.md` §3.2).
 */

import {
  COOKIE_BROWSERS,
  DEFAULT_SETTINGS,
  type AudioFormat,
  type CookieBrowser,
  type DownloadSettings,
  type QualityLevel,
} from '../core/types';

const STORAGE_KEY = 'download.settings.v1';

export interface PersistedDownloadSettings {
  settings: DownloadSettings;
  /** The «suggest a link from the clipboard» switch in Control Center. ON by default. */
  clipboardSuggest: boolean;
}

const QUALITY_LEVELS: ReadonlySet<string> = new Set(['best', '1080', '720', '480', 'audio']);
const AUDIO_FORMATS: ReadonlySet<string> = new Set(['mp3', 'm4a', 'wav']);
/* Dựng TỪ `COOKIE_BROWSERS` chứ không gõ lại bốn chuỗi: hai bảng chép tay của cùng một tập là hai
   thứ sẽ lệch đúng vào ngày ai đó thêm Edge — và cái lệch ấy im lặng, vì giá trị lạ chỉ rơi về
   mặc định chứ không báo lỗi. (`quality`/`audioFormat` ở trên là mã có trước, để nguyên.) */
const COOKIE_BROWSER_SET: ReadonlySet<string> = new Set(COOKIE_BROWSERS);

/**
 * Đọc lại thiết lập đã lưu. `null` khi chưa từng lưu / hỏng / storage bị chặn.
 *
 * TỪNG TRƯỜNG được kiểm kiểu rồi mới nhận, trường lạ bị bỏ: một bản app cũ hơn đọc file của bản
 * mới hơn (hoặc ngược lại) phải ra một bộ thiết lập chạy được, không phải một exception lúc render.
 */
export function loadDownloadSettings(): PersistedDownloadSettings | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  const s = (typeof record.settings === 'object' && record.settings !== null
    ? record.settings
    : {}) as Record<string, unknown>;

  const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

  const settings: DownloadSettings = {
    outputDir: str(s.outputDir, DEFAULT_SETTINGS.outputDir),
    quality: (QUALITY_LEVELS.has(str(s.quality, ''))
      ? s.quality
      : DEFAULT_SETTINGS.quality) as QualityLevel,
    audioFormat: (AUDIO_FORMATS.has(str(s.audioFormat, ''))
      ? s.audioFormat
      : DEFAULT_SETTINGS.audioFormat) as AudioFormat,
    subtitles: bool(s.subtitles, DEFAULT_SETTINGS.subtitles),
    autoSubtitles: bool(s.autoSubtitles, DEFAULT_SETTINGS.autoSubtitles),
    subtitleLangs: str(s.subtitleLangs, DEFAULT_SETTINGS.subtitleLangs) || DEFAULT_SETTINGS.subtitleLangs,
    thumbnail: bool(s.thumbnail, DEFAULT_SETTINGS.thumbnail),
    idInFileName: bool(s.idInFileName, DEFAULT_SETTINGS.idInFileName),
    /* THIẾT LẬP CŨ (ghi trước 22/08) KHÔNG CÓ TRƯỜNG NÀY → rơi về `'off'`, đúng thứ phải xảy ra:
       một bản nâng cấp KHÔNG ĐƯỢC tự trao cho mình quyền đọc cookie của người dùng. Cùng lẽ, giá
       trị lạ (bản app tương lai ghi `'edge'`, hoặc file bị sửa tay) cũng về `'off'` — chỗ duy nhất
       an toàn để rơi xuống là chỗ không cầm chìa khoá nào. */
    cookieBrowser: (COOKIE_BROWSER_SET.has(str(s.cookieBrowser, ''))
      ? s.cookieBrowser
      : DEFAULT_SETTINGS.cookieBrowser) as CookieBrowser,
  };

  return { settings, clipboardSuggest: bool(record.clipboardSuggest, true) };
}

/** Ghi xuống. Trả `false` khi storage bị chặn — thiết lập vẫn sống trong phiên, không đáng ồn ào. */
export function saveDownloadSettings(value: PersistedDownloadSettings): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
