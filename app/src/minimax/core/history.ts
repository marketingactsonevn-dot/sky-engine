/**
 * LỊCH SỬ GENERATE BỀN — hình dạng file + dựng + kiểm. KHÔNG React, KHÔNG I/O:
 * đọc/ghi đĩa là việc của `services/historyService.ts`; file này chỉ biết «chữ ↔ bản ghi».
 *
 * File trên đĩa: `~/Library/Application Support/com.actsone.retouchengine/sessions/minimax-history.json`
 * — đi cửa `save_text_file` nhánh `directory` (ghi ATOMIC tmp+rename, xem sessionPersist.ts),
 * KHÔNG localStorage: 100 bản ghi × prompt dài là vượt quota WKWebView lúc nào không hay, và
 * file đọc bằng mắt được là thứ dev cần khi người dùng hỏi «video hôm qua đâu».
 *
 * LUẬT PRIVACY: bản ghi KHÔNG mang path media tham chiếu, KHÔNG mang byte
 * ảnh/video — chỉ kind + tên hiển thị. `outputPath` là ngoại lệ CÓ CHỦ ĐÍCH: nó là địa chỉ
 * chính chủ của video app tự sinh, không có nó thì Library mù. File này cũng bị LOẠI khỏi gói
 * log SH-11 (vongdoi.rs) vì prompt đầy đủ không được rời khỏi máy.
 *
 * ĐỌC KHOAN DUNG như parseRetouchSessionDoc: file do máy ghi mỗi lượt render nhưng người sửa
 * tay được — MỘT bản ghi sứt không được kéo 99 bản còn lành xuống theo; khung sai mới ném.
 */

import { actualSecondsForFrames } from './timing';
import type {
  MiniMaxHistoryItem,
  MiniMaxLibraryItem,
  MiniMaxUpscaleFactor,
  MiniMaxUpscaleItem,
} from './types';

/** Tên file trong `sessions/` — historyService lẫn gate cùng đọc hằng này. */
export const HISTORY_FILE_NAME = 'minimax-history.json';

/** Cap on records ON DISK: the 100 most recent successful runs, newest first. Failed/cancelled jobs
    belong to the log, not history — the store only records on COMPLETION. */
export const HISTORY_PERSIST_LIMIT = 100;

const HISTORY_FORMAT = 'minimax-history';
const HISTORY_VERSION = 1;

/**
 * Khuôn file v1 — thêm trường là thêm OPTIONAL, nâng version là vứt lịch sử của người dùng.
 *
 * `upscales` vào ngày 28/08 (mũi UPSCALE) đúng theo luật ấy: MẢNG THỨ HAI, optional, version
 * GIỮ NGUYÊN 1. File của người dùng đang có mà thiếu khoá này thì đọc ra mảng rỗng và không
 * mất một bản ghi nào; bản app cũ đọc file mới thì bỏ qua khoá lạ và cũng không mất gì.
 *
 * VÌ SAO KHÔNG NHỒI LƯỢT PHÓNG TO VÀO `items`: xem `MiniMaxOutputKind` — một bản ghi phóng to
 * không có mode/prompt/seed/preset, mà bốn trường đó là BẮT BUỘC của `MiniMaxHistoryItem` và
 * `docBanGhi` loại thẳng bản ghi thiếu chúng. Đường duy nhất để trộn chung là bịa bốn giá trị,
 * và bịa `mode: 't2v'` cho một lượt phóng to là dạy nút «Use again» dựng lại một lượt chạy
 * chưa từng xảy ra.
 */
export interface MiniMaxHistoryDoc {
  format: typeof HISTORY_FORMAT;
  version: typeof HISTORY_VERSION;
  /** ISO 8601 — chẩn đoán bằng mắt; parse bỏ qua. */
  savedAt?: string;
  items: MiniMaxHistoryItem[];
  /** Lượt PHÓNG TO (mũi UPSCALE 28/08) — optional để file cũ vẫn đọc được, xem doc ở trên. */
  upscales?: MiniMaxUpscaleItem[];
}

const MODES = ['t2v', 'i2v', 'reference'] as const;
const PRESETS_HOP_LE = ['draft', 'balanced', 'high'] as const;
const MEMORY_MODES = ['fast', 'lowMemory'] as const;
const REF_KINDS = ['image', 'video', 'audio', 'videoAudio'] as const;

/**
 * Dựng CHUỖI file từ danh sách bản ghi (mới nhất đứng đầu — đúng thứ tự store đang giữ).
 * Cắt trần Ở ĐÂY chứ không tin người gọi: mọi đường ghi đều đi qua một phép cắt.
 *
 * SEED LÀ CHUỖI xuyên suốt — 64-bit seed của H3 vượt Number.MAX_SAFE_INTEGER, một lần
 * parse-thành-number là mất chữ số cuối và bản ghi hết tái lập được (gate đóng đinh).
 */
export function buildHistoryDoc(items: MiniMaxHistoryItem[], upscales: MiniMaxUpscaleItem[] = []): string {
  const doc: MiniMaxHistoryDoc = {
    format: HISTORY_FORMAT,
    version: HISTORY_VERSION,
    savedAt: new Date().toISOString(),
    items: items.slice(0, HISTORY_PERSIST_LIMIT),
    upscales: upscales.slice(0, HISTORY_PERSIST_LIMIT),
  };
  return JSON.stringify(doc);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Một bản ghi trên đĩa → bản ghi đã kiểm, hoặc null (bỏ qua bản ghi sứt, giữ phần còn lành). */
function docBanGhi(raw: unknown): MiniMaxHistoryItem | null {
  if (!isRecord(raw)) return null;
  const { id, createdAt, mode, prompt, outputPath, seed, preset } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof createdAt !== 'string' || typeof prompt !== 'string') return null;
  if (typeof outputPath !== 'string' || outputPath === '') return null;
  // Whitelist union, không `as`: một chuỗi lạ lọt vào `mode` là mọi phép so ở panel rơi nhánh câm.
  if (typeof mode !== 'string' || !(MODES as readonly string[]).includes(mode)) return null;
  if (typeof preset !== 'string' || !(PRESETS_HOP_LE as readonly string[]).includes(preset)) return null;
  // Seed phải là CHUỖI chữ số (hoặc rỗng ở file người sửa tay) — number là dấu hiệu một tay ghi
  // khác đã làm tròn 64-bit; nhận nó là hợp thức hoá một bản ghi không tái lập được.
  if (typeof seed !== 'string') return null;
  const so = (v: unknown, mac_dinh: number): number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : mac_dinh;
  const refs: MiniMaxHistoryItem['references'] = [];
  if (Array.isArray(raw.references)) {
    for (const r of raw.references) {
      if (!isRecord(r)) continue;
      const { kind, displayName } = r;
      if (typeof kind !== 'string' || !(REF_KINDS as readonly string[]).includes(kind)) continue;
      if (typeof displayName !== 'string') continue;
      refs.push({ kind: kind as MiniMaxHistoryItem['references'][number]['kind'], displayName });
    }
  }
  return {
    id,
    createdAt,
    mode: mode as MiniMaxHistoryItem['mode'],
    prompt,
    outputPath,
    width: so(raw.width, 512),
    height: so(raw.height, 512),
    frames: so(raw.frames, 22),
    fps: 24, // a literal — whatever the file says, H3 only outputs 24
    seed,
    preset: preset as MiniMaxHistoryItem['preset'],
    memoryMode:
      typeof raw.memoryMode === 'string' && (MEMORY_MODES as readonly string[]).includes(raw.memoryMode)
        ? (raw.memoryMode as MiniMaxHistoryItem['memoryMode'])
        : 'fast',
    ...(typeof raw.firstFrameName === 'string' && raw.firstFrameName ? { firstFrameName: raw.firstFrameName } : {}),
    ...(typeof raw.lastFrameName === 'string' && raw.lastFrameName ? { lastFrameName: raw.lastFrameName } : {}),
    references: refs,
  };
}

/** Mức phóng hợp lệ trên đĩa — file người sửa tay có thể ghi 3, và 3 thì không có đường chạy. */
const MUC_PHONG: readonly number[] = [2, 4];

/**
 * Một bản ghi PHÓNG TO trên đĩa → bản ghi đã kiểm, hoặc null (bỏ bản sứt, giữ phần lành) —
 * cùng luật khoan dung với `docBanGhi`.
 *
 * Khổ và thời lượng là SỐ ĐO của lượt chạy thật (Rust trả về từ ffprobe), nên ở đây chúng
 * KHÔNG có giá trị mặc định như bên generate: một bản ghi phóng to mà thiếu khổ ra thì thẻ
 * Library sẽ vẽ một khung tỉ lệ bịa — thà bỏ bản ghi đó.
 */
function docBanGhiPhongTo(raw: unknown): MiniMaxUpscaleItem | null {
  if (!isRecord(raw)) return null;
  const { id, createdAt, outputPath, sourceName, factor } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof createdAt !== 'string') return null;
  if (typeof outputPath !== 'string' || outputPath === '') return null;
  if (typeof sourceName !== 'string') return null;
  if (typeof factor !== 'number' || !MUC_PHONG.includes(factor)) return null;
  const duong = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const width = duong(raw.width);
  const height = duong(raw.height);
  if (width === null || height === null) return null;
  return {
    id,
    createdAt,
    outputPath,
    sourceName,
    factor: factor as MiniMaxUpscaleFactor,
    width,
    height,
    // Khổ nguồn suy được từ khổ ra khi file cũ không ghi — phép chia đúng vì khổ ra CHÍNH LÀ
    // khổ nguồn nhân mức (sai lệch tối đa 1 px của bước làm chẵn, không đáng một bản ghi bỏ đi).
    sourceWidth: duong(raw.sourceWidth) ?? Math.round(width / factor),
    sourceHeight: duong(raw.sourceHeight) ?? Math.round(height / factor),
    // Thời lượng thiếu → 0, và 0 nghĩa là «không biết»: thẻ giấu huy hiệu giây thay vì in «0.0s».
    seconds: typeof raw.seconds === 'number' && Number.isFinite(raw.seconds) && raw.seconds > 0 ? raw.seconds : 0,
    // Bộ phóng (HM-AI-30): CHỈ chữ `ai` đúng từng ký tự mới là AI. Vắng/lạ ⇒ KHÔNG có trường (UI đọc
    // vắng = Lanczos) — một bản ghi sửa tay không được tự phong mình là AI, mọi bản ghi trước 24/09 là
    // Lanczos thật, và bản ghi cũ đi qua đọc-ghi vẫn TRÙNG từng trường (round-trip của `check:minimax:history`).
    ...(raw.engine === 'ai' || raw.engine === 'lanczos' ? { engine: raw.engine } : {}),
  };
}

/**
 * Chữ → danh sách bản ghi đã kiểm. Khung sai/JSON hỏng → ném Error MỘT CÂU (người gọi quyết
 * toast hay im); từng bản ghi sứt → BỎ, không ném. `outputPath` trỏ file đã mất KHÔNG làm bản
 * ghi sứt — «file not found» là trạng thái hiển thị của UI, không phải
 * lỗi parse.
 *
 * Trả HAI danh sách từ 28/08 (mũi UPSCALE): `items` là lượt sinh, `upscales` là lượt phóng to.
 * Thiếu khoá `upscales` (mọi file ghi trước hôm nay) là mảng rỗng, KHÔNG phải lỗi khung.
 */
export function parseHistoryDoc(text: string): {
  items: MiniMaxHistoryItem[];
  upscales: MiniMaxUpscaleItem[];
} {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('minimax-history.json is not valid JSON');
  }
  if (!isRecord(raw) || raw.format !== HISTORY_FORMAT || raw.version !== HISTORY_VERSION || !Array.isArray(raw.items)) {
    throw new Error('minimax-history.json is not a MiniMax history file');
  }
  const items: MiniMaxHistoryItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw.items) {
    const item = docBanGhi(entry);
    if (item === null || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
    if (items.length >= HISTORY_PERSIST_LIMIT) break;
  }
  const upscales: MiniMaxUpscaleItem[] = [];
  if (Array.isArray(raw.upscales)) {
    for (const entry of raw.upscales) {
      const item = docBanGhiPhongTo(entry);
      // Id đụng nhau XUYÊN HAI DANH SÁCH cũng bị loại: Library trộn chung hai nguồn và dùng id
      // làm khoá React lẫn khoá tra bản ghi — hai thẻ cùng id là một thẻ mất tích.
      if (item === null || seen.has(item.id)) continue;
      seen.add(item.id);
      upscales.push(item);
      if (upscales.length >= HISTORY_PERSIST_LIMIT) break;
    }
  }
  return { items, upscales };
}

/** Tên file từ một path tuyệt đối — không kéo `node:path` vào bundle web chỉ vì một basename. */
export function tenFileCuaPath(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return i >= 0 ? path.slice(i + 1) : path;
}

/**
 * Library dựng TỪ hai sổ bản ghi — KHÔNG phải một sổ thứ ba.
 *
 * Lời hứa cũ «một nguồn sự thật, không nuôi hai sổ song song» vẫn đứng nguyên và đây chính là
 * cách giữ nó: Library không có state riêng, nó là một PHÉP DẪN XUẤT chạy lại mỗi lần một
 * trong hai sổ đổi. Hai sổ vào chứ không phải một là vì hai loại bản ghi có hình dạng khác
 * nhau thật (xem `MiniMaxOutputKind`) — gộp chúng ở tầng lưu trữ mới là nuôi một sổ nói dối.
 *
 * SẮP THEO `createdAt` GIẢM DẦN: trộn hai danh sách mà giữ nguyên thứ tự từng cái thì mọi bản
 * phóng to dồn xuống đáy, và «cái vừa làm xong» — thứ người dùng đang đi tìm — nằm cuối lưới.
 */
export function libraryTuNguon(
  items: MiniMaxHistoryItem[],
  upscales: MiniMaxUpscaleItem[] = [],
): MiniMaxLibraryItem[] {
  const the: MiniMaxLibraryItem[] = [
    ...items.map((h) => ({
      id: h.id,
      kind: 'generate' as const,
      fileName: tenFileCuaPath(h.outputPath),
      outputPath: h.outputPath,
      createdAt: h.createdAt,
      width: h.width,
      height: h.height,
      // Độ dài THẬT của khuôn temporal 5+17n, không phải frames/24 làm tròn — cùng phép mà
      // thẻ vẫn dùng để in huy hiệu giây, chỉ là tính một lần ở đây thay vì tính trong render.
      seconds: actualSecondsForFrames(h.frames),
      frames: h.frames,
    })),
    ...upscales.map((u) => ({
      id: u.id,
      kind: 'upscale' as const,
      fileName: tenFileCuaPath(u.outputPath),
      outputPath: u.outputPath,
      createdAt: u.createdAt,
      width: u.width,
      height: u.height,
      seconds: u.seconds,
      factor: u.factor,
      engine: u.engine ?? 'lanczos',
    })),
  ];
  // `createdAt` là ISO 8601 — so chuỗi là so thời gian, đúng và không phải dựng 200 đối tượng
  // Date. Bản ghi có mốc giờ hỏng (file sửa tay) tự trôi về cuối chứ không làm sort ném.
  return the.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}
