/**
 * LỊCH SỬ TẢI GẦN ĐÂY — `sessions/download-history.json` trong appDataDir (DL-12, 22/08).
 *
 * WHAT PERSISTS: only RESULTS — title · URL · file path · date — so a downloaded file can be
 * found the next day without digging through Finder. The QUEUE is still NOT saved (queued or
 * in-progress items are not restored after a restart); that half of the old «Download saves
 * nothing» rule still holds. At most `HISTORY_LIMIT` entries, newest first.
 *
 * Đi qua `lib/sessionPersist` (tầng đĩa chung của Retouch/Cut): bản web no-op, lỗi ghi nuốt êm —
 * lịch sử là tiện ích, không được làm một lượt tải thành công trông như lỗi.
 *
 * ĐỌC PHÒNG THỦ từng trường như `settingsService`: file hỏng / bản cũ ra danh sách rỗng, không ném.
 */
import { loadSessionFile, saveSessionFile, clearSessionFile } from '../../lib/sessionPersist';

export const DOWNLOAD_HISTORY_FILE = 'download-history.json';
export const HISTORY_LIMIT = 50;

export interface DownloadHistoryEntry {
  title: string;
  url: string;
  outputPath: string;
  /** Epoch ms lúc tải xong. */
  at: number;
}

interface HistoryDoc {
  version: 1;
  entries: DownloadHistoryEntry[];
}

/** Hàm thuần: parse + kiểm từng trường. Export để `check:download:core` thử được không cần đĩa. */
export function parseHistory(text: string | null): DownloadHistoryEntry[] {
  if (!text) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (typeof parsed !== 'object' || parsed === null) return [];
  const raw = (parsed as { entries?: unknown }).entries;
  if (!Array.isArray(raw)) return [];
  const out: DownloadHistoryEntry[] = [];
  for (const e of raw) {
    if (typeof e !== 'object' || e === null) continue;
    const r = e as Record<string, unknown>;
    if (typeof r.outputPath !== 'string' || !r.outputPath) continue;
    out.push({
      title: typeof r.title === 'string' && r.title ? r.title : r.outputPath,
      url: typeof r.url === 'string' ? r.url : '',
      outputPath: r.outputPath,
      at: typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : 0,
    });
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

/**
 * Hàm thuần: chèn một mục lên ĐẦU, bỏ mục cũ cùng đường dẫn (tải lại cùng file thì một dòng, ngày
 * mới), cắt ở `HISTORY_LIMIT`.
 */
export function pushHistory(
  list: readonly DownloadHistoryEntry[],
  entry: DownloadHistoryEntry,
): DownloadHistoryEntry[] {
  return [entry, ...list.filter((e) => e.outputPath !== entry.outputPath)].slice(0, HISTORY_LIMIT);
}

export async function loadDownloadHistory(): Promise<DownloadHistoryEntry[]> {
  return parseHistory(await loadSessionFile(DOWNLOAD_HISTORY_FILE));
}

/** Ghi thêm một mục; trả danh sách mới (đã đọc lại đĩa để không đè mất mục của cửa sổ khác). */
export async function recordDownload(entry: DownloadHistoryEntry): Promise<DownloadHistoryEntry[]> {
  const next = pushHistory(await loadDownloadHistory(), entry);
  const doc: HistoryDoc = { version: 1, entries: next };
  await saveSessionFile(DOWNLOAD_HISTORY_FILE, JSON.stringify(doc, null, 2));
  return next;
}

export async function clearDownloadHistory(): Promise<void> {
  await clearSessionFile(DOWNLOAD_HISTORY_FILE);
}
