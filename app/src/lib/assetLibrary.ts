/**
 * THƯ VIỆN ASSET CỦA TAB THIẾT KẾ — logo · ảnh · khối chữ dùng lại giữa các ảnh.
 *
 * ==========================================================================================
 * BOSS DECISIONS — READ BEFORE CHANGING (C5 is in `docs/BAY-RETOUCH.md` §M1)
 * ==========================================================================================
 *   C5  Point at the original file where it lives; do NOT copy it into a private store.
 *   G3  Organise by USER-DEFINED TAGS ("cưới", "kỷ yếu", "thương hiệu A"…) and filter by tag.
 *
 * So a library entry holds no pixels, only A PATH. Renaming or moving the original loses the
 * asset — an accepted risk. In exchange the app owes one promise: **when the file is gone, SAY
 * SO**, with the old path, and **never delete the entry on the user's behalf**. The whole
 * «SỨC KHOẺ CỦA MỘT ĐƯỜNG DẪN» block below exists for that promise.
 *
 * ==========================================================================================
 * LƯU Ở ĐÂU: `localStorage`, ĐÚNG CÁCH APP ĐANG LƯU THIẾT LẬP — KHÔNG CHẾ CÁCH THỨ HAI
 * ==========================================================================================
 * App đã có sẵn một lối: `lib/i18n.ts` giữ ngôn ngữ (`retouch.ccLang`), `lib/designSnap.ts`
 * giữ công tắc hít (`retouch.designSnap`), `DesignPanel` giữ chiều cao danh sách layer
 * (`retouch.designLayerListH`), `MakeupPanel` giữ bảng màu brand. Tất cả là
 * `localStorage` + đọc KHOAN DUNG (dữ liệu ngoài, hỏng thì trả rỗng chứ không nổ).
 * File này dùng lại đúng lối đó, cùng tiền tố `retouch.`.
 *
 * Vì sao KHÔNG nằm trong `useDesignStore`: store đó chở `docs` — tài liệu của TỪNG ẢNH, thứ đi
 * vào undo, preset và file. Kho asset là tài sản của MÁY, dùng chung cho mọi ảnh và mọi buổi
 * chụp; nhét vào `docs` là mỗi lần gắn một cái nhãn lại đẻ một bước hoàn tác trên tấm ảnh đang
 * mở. Đây đúng lý lẽ đã viết ở đầu `designSnap.ts`.
 *
 * `.v1` trong khoá: mai này đổi hình dạng còn migrate được, thay vì parse hỏng rồi mất kho.
 *
 * ==========================================================================================
 * HAI MÔI TRƯỜNG, HAI ĐƯỜNG LẤY PIXEL — VÀ CHÚNG KHÔNG NGANG NHAU
 * ==========================================================================================
 *   desktop (Tauri)   `convertFileSrc(path)` → `asset://` đọc THẲNG file gốc: đủ độ phân
 *                     giải, giữ nền trong suốt của PNG. Không cần engine chạy.
 *   dev (trình duyệt) không có quyền đọc file theo đường dẫn. Đường duy nhất là hỏi engine
 *                     `POST /thumb`, mà endpoint đó KẸP ở 512px và trả JPEG — tức MẤT nền
 *                     trong suốt của logo. Đó là một sự thật đo được, không phải phỏng đoán:
 *                     `service.py:_thumb()` gọi `min(int(size), 512)` và `imencode('.jpg')`.
 *
 * Nên `AssetProbe.degraded` được mang ra tận giao diện. Bản dựng cho Đại ca là bản desktop
 * (`degraded=false`); bản trình duyệt là bản để phát triển, và nó phải NÓI nó đang đưa hàng
 * hạng hai chứ không lặng lẽ nhét một logo viền đen vào tài liệu.
 *
 * Ngoại lệ tốt: file người dùng vừa chọn/thả TRONG PHIÊN này thì ta còn giữ `File` của nó,
 * nên `sessionSrc` trả về objectURL gốc — đủ nét, đủ alpha, ở cả hai môi trường.
 *
 * ==========================================================================================
 * VÌ SAO PHÉP KIỂM PHẢI PHÂN BIỆT «MẤT FILE» VỚI «CHƯA HỎI ĐƯỢC»
 * ==========================================================================================
 * Ở bản trình duyệt, phép kiểm đi qua engine. Engine tắt thì `thumb()` cũng ném lỗi — và nếu
 * gộp hai ca đó làm một thì mỗi lần quên bật engine, cả kho hiện «mất file» trong khi không
 * mất gì cả. `ApiError.status` phân biệt được: `404` là engine đọc mà không ra file (mất
 * thật), `0` là không tới được engine (chưa biết gì). Hai trạng thái, hai câu, hai màu.
 */

import React from 'react';

import { ApiError, importPhoto, thumb } from './api';
import {
  nextLayerId,
  type BlendMode,
  type DesignDoc,
  type LayerEffects,
  type LayerStyle,
  type StrokePos,
  type TextLayer,
  type TextPillFx,
} from './design';
import { isDesktop } from './pick';
import { baseName } from './pathParts';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÌNH DẠNG DỮ LIỆU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface AssetBase {
  id: string;
  /** Tên hiện trên ô asset — mặc định là tên file, đổi được. */
  name: string;
  /** Nhãn tự đặt (G3). Thứ tự = thứ tự người dùng gõ; so trùng KHÔNG phân biệt hoa/thường. */
  tags: string[];
  addedAt: number;
  /** Lần dùng gần nhất (epoch ms); chưa dùng lần nào = null. Là khoá sắp xếp mặc định. */
  usedAt: number | null;
}

/**
 * Mục TRỎ TỚI FILE — logo và ảnh. `path` là đường dẫn tuyệt đối trên máy chạy engine, cùng hệ
 * quy chiếu với `BrowsePhoto.path` và với mọi đường dẫn khác trong app.
 *
 * `aspect` lưu kèm để dựng hộp layer không méo NGAY LÚC BẤM, không phải chờ tải ảnh xong. Nó
 * được làm mới mỗi lần kiểm đường dẫn thành công, nên file bị thay bằng ảnh khổ khác vẫn tự
 * đúng lại ở lượt mở panel sau.
 */
export interface FileAsset extends AssetBase {
  kind: 'logo' | 'image';
  path: string;
  aspect: number;
}

/**
 * Mục KHỐI CHỮ — không có file nào để trỏ tới, nên nó lưu THẲNG ảnh chụp của layer chữ
 * (font, màu, viền, pill, hiệu ứng…). Vài trăm byte JSON, không phải pixel: đây không phải
 * ngoại lệ của C5, vì C5 nói về chuyện copy FILE vào kho riêng.
 */
export interface TextAsset extends AssetBase {
  kind: 'text';
  layer: TextLayer;
}

export type Asset = FileAsset | TextAsset;

export const ASSET_STORAGE_KEY = 'retouch.designAssets.v1';

/** Đuôi file nhận vào kho — đúng bộ mà `<img>` của webview vẽ được, kể cả SVG cho logo. */
export const ASSET_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'svg'];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC / GHI — KHOAN DUNG Ở CHIỀU ĐỌC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function str(x: unknown): x is string {
  return typeof x === 'string';
}

/**
 * Một mục đọc từ localStorage → `Asset` hợp lệ, hoặc `null` để bị loại.
 *
 * Khoan dung có chủ đích: localStorage là dữ liệu NGOÀI (người dùng sửa tay được, bản cũ ghi
 * được, đồng bộ máy khác ghi được). Một mục hỏng không được kéo cả kho xuống — cùng luật với
 * `loadBrand()` bên MakeupPanel.
 */
function coerce(raw: unknown): Asset | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (!str(o.id) || !str(o.name)) return null;
  const tags = Array.isArray(o.tags) ? o.tags.filter(str).map(normalizeTag).filter(Boolean) : [];
  const addedAt = typeof o.addedAt === 'number' ? o.addedAt : Date.now();
  const usedAt = typeof o.usedAt === 'number' ? o.usedAt : null;
  const base = { id: o.id, name: o.name, tags: dedupeTags(tags), addedAt, usedAt };

  if (o.kind === 'text') {
    const layer = o.layer as Record<string, unknown> | undefined;
    if (!layer || layer.kind !== 'text' || !str(layer.content)) return null;
    // KHÔNG migrate ở đây: `useDesignStore.addLayer` đã chạy `migrateLayer` ở cửa ngõ của nó,
    // và đó là chỗ duy nhất nên biết layer đời cũ trông thế nào.
    return { ...base, kind: 'text', layer: layer as unknown as TextLayer };
  }
  if (o.kind === 'logo' || o.kind === 'image') {
    if (!str(o.path) || !o.path) return null;
    const aspect = typeof o.aspect === 'number' && o.aspect > 0 ? o.aspect : 1;
    return { ...base, kind: o.kind, path: o.path, aspect };
  }
  return null;
}

function readStored(): Asset[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(ASSET_STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.map(coerce).filter((a): a is Asset => a !== null);
  } catch {
    /* Chế độ riêng tư chặn localStorage, hoặc JSON hỏng — mất trí nhớ, không mất app. */
    return [];
  }
}

let assets: Asset[] = readStored();
const listeners = new Set<() => void>();

function commit(next: Asset[]): void {
  assets = next;
  try {
    window.localStorage.setItem(ASSET_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Đầy hoặc bị chặn — kho vẫn sống hết phiên, chỉ không qua được phiên sau. */
  }
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getAssets(): Asset[] {
  return assets;
}

/**
 * Đọc kho trong component; tự vẽ lại khi kho đổi ở bất kỳ đâu.
 *
 * Tham chiếu mảng chỉ đổi trong `commit`, nên `useSyncExternalStore` không bao giờ thấy một
 * snapshot mới ở mỗi lượt render — điều kiện sống còn của hook này.
 */
export function useAssets(): Asset[] {
  return React.useSyncExternalStore(subscribe, getAssets, getAssets);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÃN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Cắt trắng thừa, gộp khoảng trắng liên tiếp, chặn nhãn dài quá một dòng chip. */
export function normalizeTag(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 24);
}

/** Bỏ nhãn trùng, KHÔNG phân biệt hoa/thường — giữ cách viết người dùng gõ lần đầu. */
export function dedupeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

/** Ô nhập một dòng ("cưới, kỷ yếu") → danh sách nhãn sạch. */
export function parseTags(raw: string): string[] {
  return dedupeTags(raw.split(',').map(normalizeTag).filter(Boolean));
}

/**
 * Mọi nhãn đang có + số mục mang nhãn đó, sắp theo SỐ LƯỢNG giảm dần rồi theo bảng chữ cái.
 * Nhãn dùng nhiều đứng trước vì hàng chip lọc chỉ đủ chỗ cho vài cái đầu.
 */
export function tagCounts(list: readonly Asset[]): Array<{ tag: string; count: number }> {
  const map = new Map<string, { tag: string; count: number }>();
  for (const a of list) {
    for (const tag of a.tags) {
      const key = tag.toLowerCase();
      const hit = map.get(key);
      if (hit) hit.count += 1;
      else map.set(key, { tag, count: 1 });
    }
  }
  return [...map.values()].sort((x, y) => y.count - x.count || x.tag.localeCompare(y.tag));
}

/**
 * Bỏ dấu tiếng Việt để ô tìm kiếm gõ "cuoi" vẫn ra "cưới".
 *
 * Studio gõ nhanh, gõ không dấu là thói quen; bắt gõ đủ dấu mới tìm được cái nhãn CHÍNH MÌNH
 * đặt là một ô tìm kiếm nói dối. `đ`/`Đ` phải xử riêng — nó không phải `d` + dấu phụ nên
 * NFD không tách ra được.
 */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/**
 * Lọc theo NHÃN + tìm theo TÊN.
 *
 * Nhiều nhãn cùng chọn = phép VÀ (mục phải mang đủ cả bộ). Chọn thêm một nhãn là THU HẸP —
 * đó là thứ người ta chờ đợi khi bấm nhãn thứ hai; phép HOẶC sẽ làm danh sách phình ra và
 * cái nút bấm trông như hỏng.
 *
 * Ô tìm soi cả tên LẪN nhãn: gõ "cưới" mà chỉ soi tên thì mục tên "logo-01.png" gắn nhãn
 * "cưới" biến mất, dù nó chính là thứ đang tìm.
 */
export function matchAssets(
  list: readonly Asset[],
  opts: { query?: string; tags?: readonly string[] },
): Asset[] {
  const q = fold((opts.query ?? '').trim());
  const need = (opts.tags ?? []).map((x) => x.toLowerCase());
  return list.filter((a) => {
    const have = a.tags.map((x) => x.toLowerCase());
    if (!need.every((tag) => have.includes(tag))) return false;
    if (!q) return true;
    return fold(a.name).includes(q) || a.tags.some((tag) => fold(tag).includes(q));
  });
}

/** Mới dùng nhất lên trước; chưa dùng lần nào thì xét theo lúc thêm vào kho. */
export function sortAssets(list: readonly Asset[]): Asset[] {
  return [...list].sort((a, b) => (b.usedAt ?? b.addedAt) - (a.usedAt ?? a.addedAt));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỬA KHO
   ══════════════════════════════════════════════════════════════════════════════════════════ */

let seq = 0;
function nextAssetId(): string {
  seq += 1;
  return `as${Date.now().toString(36)}${seq.toString(36)}`;
}

/**
 * Thêm một mục TRỎ FILE.
 *
 * Trùng (path, kind) thì KHÔNG đẻ mục thứ hai — nó gộp nhãn vào mục đang có và trả về id cũ.
 * Một cái tên file xuất hiện hai lần trong kho là bắt người dùng tự nhớ hai ô giống nhau khác
 * nhau chỗ nào; còn nhãn thì gộp chứ không đè, vì lần thêm sau thường là để gắn thêm nhãn.
 */
export function addFileAsset(input: {
  kind: 'logo' | 'image';
  path: string;
  aspect: number;
  name: string;
  tags?: readonly string[];
}): string {
  const tags = dedupeTags((input.tags ?? []).map(normalizeTag).filter(Boolean));
  const existing = assets.find((a) => a.kind === input.kind && (a as FileAsset).path === input.path);
  if (existing) {
    commit(
      assets.map((a) =>
        a.id === existing.id ? { ...a, tags: dedupeTags([...a.tags, ...tags]), aspect: input.aspect } as Asset : a,
      ),
    );
    return existing.id;
  }
  const item: FileAsset = {
    id: nextAssetId(),
    kind: input.kind,
    path: input.path,
    aspect: input.aspect > 0 ? input.aspect : 1,
    name: input.name || baseName(input.path),
    tags,
    addedAt: Date.now(),
    usedAt: null,
  };
  commit([...assets, item]);
  return item.id;
}

/** Thêm một KHỐI CHỮ. Ảnh chụp sâu để sửa layer trên ảnh sau đó không đổi mục trong kho. */
export function addTextAsset(layer: TextLayer, name?: string, tags?: readonly string[]): string {
  const item: TextAsset = {
    id: nextAssetId(),
    kind: 'text',
    layer: structuredClone(layer),
    name: name || layer.content.slice(0, 24) || layer.name,
    tags: dedupeTags((tags ?? []).map(normalizeTag).filter(Boolean)),
    addedAt: Date.now(),
    usedAt: null,
  };
  commit([...assets, item]);
  return item.id;
}

export function removeAsset(id: string): void {
  const gone = assets.find((a) => a.id === id);
  commit(assets.filter((a) => a.id !== id));
  if (gone && gone.kind !== 'text') dropProbeIfUnused(gone.path);
}

/**
 * Quên kết quả kiểm của một đường dẫn — CHỈ KHI không còn mục nào trỏ vào nó nữa.
 *
 * Một file có thể nằm trong kho hai lần (một mục «Ảnh», một mục «Logo» — `addFileAsset` chỉ
 * gộp khi TRÙNG CẢ path lẫn kind). Quên vô điều kiện thì xoá mục này làm mất ảnh nhỏ của mục
 * kia: `useAssetProbe` chỉ tự kiểm lại khi `path` ĐỔI, mà path của mục kia có đổi đâu — nó sẽ
 * ngồi đó với một ô xám cho tới lần mở lại panel.
 */
function dropProbeIfUnused(path: string): void {
  if (assets.some((a) => a.kind !== 'text' && a.path === path)) return;
  forgetProbe(path);
}

export function setAssetTags(id: string, tags: readonly string[]): void {
  const clean = dedupeTags(tags.map(normalizeTag).filter(Boolean));
  commit(assets.map((a) => (a.id === id ? { ...a, tags: clean } : a)));
}

/** Ghi lại lần dùng — cột sắp xếp mặc định của kho. */
export function markUsed(id: string): void {
  commit(assets.map((a) => (a.id === id ? { ...a, usedAt: Date.now() } : a)));
}

/**
 * Đổi một mục giữa «Ảnh» và «Logo».
 *
 * Có nút này vì file kéo-thả vào kho không nói được nó là logo hay ảnh minh hoạ, mà hai loại
 * đặt xuống tài liệu bằng hai đường khác hẳn (logo có neo góc + lề + lưới watermark). Không có
 * đường sửa thì một cú kéo-thả nhầm là phải xoá mục rồi thêm lại — mất luôn nhãn đã gắn.
 */
export function setAssetKind(id: string, kind: 'logo' | 'image'): void {
  commit(assets.map((a) => (a.id === id && a.kind !== 'text' ? { ...a, kind } : a)));
}

/**
 * TRỎ LẠI một mục vào file mới sau khi người dùng đi tìm được nó.
 *
 * Đây là đường lui cho đúng cái rủi ro C5 đã chấp nhận: file bị đổi tên/chuyển thư mục thì
 * mục KHÔNG chết hẳn, chỉ cần chỉ lại chỗ. Nhãn và tên giữ nguyên — đó là công người dùng đã
 * bỏ ra, và nó không liên quan gì tới chuyện file nằm ở đâu.
 */
export function relinkAsset(id: string, path: string, aspect: number): void {
  const old = assets.find((a) => a.id === id);
  if (!old || old.kind === 'text') return;
  commit(
    assets.map((a) =>
      a.id === id ? ({ ...a, path, aspect: aspect > 0 ? aspect : (a as FileAsset).aspect } as Asset) : a,
    ),
  );
  dropProbeIfUnused(old.path);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỨC KHOẺ CỦA MỘT ĐƯỜNG DẪN — LỜI HỨA «PHẢI NÓI RA KHI FILE KHÔNG CÒN Ở ĐÓ»
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export type AssetHealth = 'unknown' | 'checking' | 'ok' | 'missing' | 'offline';

export interface AssetProbe {
  health: AssetHealth;
  /** URL vẽ được cho ô asset; null khi chưa có gì để vẽ. */
  src: string | null;
  /** Câu của engine khi hỏng — hiện nguyên văn thay vì dịch lại thành một câu chung chung. */
  detail: string | null;
  /** `src` là bản 512px JPEG của `/thumb` (mất nền trong suốt) chứ không phải file gốc. */
  degraded: boolean;
}

const UNKNOWN: AssetProbe = { health: 'unknown', src: null, detail: null, degraded: false };
const CHECKING: AssetProbe = { health: 'checking', src: null, detail: null, degraded: false };

/** Khổ ảnh nhỏ cho ô trong kho. `/thumb` kẹp trần 512 — xem ghi chú đầu file. */
const PROBE_PX = 160;
/** Khổ dùng khi ĐẶT layer ở bản trình duyệt: kịch trần của `/thumb`, không hơn được. */
const PLACE_PX = 512;

const probes = new Map<string, AssetProbe>();
const probeListeners = new Set<() => void>();
const inflight = new Set<string>();

/**
 * File người dùng vừa chọn/thả TRONG PHIÊN NÀY: path → objectURL của chính `File` đó.
 *
 * Nhờ nó, ảnh vừa thêm vào kho hiện ĐÚNG bản gốc (đủ nét, đủ alpha) ở cả hai môi trường, không
 * phải chờ engine. Map sống theo phiên và cố ý KHÔNG revoke: mấy objectURL này đang được layer
 * trên tài liệu dùng, revoke là bôi đen ảnh người ta vừa đặt.
 */
const sessionSrc = new Map<string, string>();

/** Ghi nhận file gốc của một đường dẫn cho phần còn lại của phiên. */
export function noteSessionSrc(path: string, src: string): void {
  sessionSrc.set(path, src);
}

function setProbe(path: string, p: AssetProbe): void {
  probes.set(path, p);
  for (const fn of probeListeners) fn();
}

function forgetProbe(path: string): void {
  const p = probes.get(path);
  // CHỈ revoke blob của `/thumb` (`degraded`): objectURL trong `sessionSrc` và URL `asset://`
  // của desktop đang được layer trên ảnh dùng — revoke chúng là làm hỏng tài liệu đang mở.
  if (p?.degraded && p.src) URL.revokeObjectURL(p.src);
  probes.delete(path);
}

export function probeOf(path: string | null): AssetProbe {
  return (path && probes.get(path)) || UNKNOWN;
}

/** Tải một URL bằng `<img>` và trả về khổ thật — cũng chính là phép thử «có đọc được không». */
function measure(src: string): Promise<{ aspect: number; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      // SVG không khai khổ nội tại thì naturalWidth = 0 — coi như vuông, còn hơn chia cho 0.
      resolve({ aspect: w > 0 && h > 0 ? w / h : 1, w, h });
    };
    img.onerror = () => reject(new Error(`không đọc được ${src}`));
    img.src = src;
  });
}

async function runCheck(path: string): Promise<void> {
  const local = sessionSrc.get(path);
  if (local) {
    setProbe(path, { health: 'ok', src: local, detail: null, degraded: false });
    return;
  }

  if (isDesktop()) {
    /* Desktop KHÔNG hỏi engine: `asset://` là một lượt đọc file tại chỗ, nên phép kiểm đúng
       cả khi engine chưa chạy. Đó cũng là lý do bản desktop không bao giờ rơi vào 'offline'. */
    try {
      const { convertFileSrc } = await import('@tauri-apps/api/core');
      const url = convertFileSrc(path);
      const { aspect } = await measure(url);
      refreshAspect(path, aspect);
      setProbe(path, { health: 'ok', src: url, detail: null, degraded: false });
    } catch {
      setProbe(path, { health: 'missing', src: null, detail: null, degraded: false });
    }
    return;
  }

  try {
    const blob = await thumb(path, PROBE_PX);
    const url = URL.createObjectURL(blob);
    const { aspect } = await measure(url);
    refreshAspect(path, aspect);
    setProbe(path, { health: 'ok', src: url, detail: null, degraded: true });
  } catch (cause) {
    // 404 = engine đọc mà không ra file → MẤT THẬT. 0 = không tới được engine → CHƯA BIẾT.
    // Gộp hai ca này là mỗi lần quên bật engine cả kho hiện «mất file» — xem đầu file.
    const status = cause instanceof ApiError ? cause.status : -1;
    const detail = cause instanceof Error ? cause.message : String(cause);
    setProbe(
      path,
      status === 404
        ? { health: 'missing', src: null, detail, degraded: false }
        : { health: 'offline', src: null, detail, degraded: false },
    );
  }
}

/** Giữ `aspect` khớp file thật — file bị thay bằng ảnh khổ khác thì hộp layer vẫn dựng đúng. */
function refreshAspect(path: string, aspect: number): void {
  if (!(aspect > 0)) return;
  let changed = false;
  const next = assets.map((a) => {
    if (a.kind === 'text' || a.path !== path) return a;
    if (Math.abs(a.aspect - aspect) < 0.001) return a;
    changed = true;
    return { ...a, aspect };
  });
  if (changed) commit(next);
}

/**
 * Kiểm một đường dẫn (một lần cho mỗi phiên, trừ khi `force`).
 *
 * `inflight` chặn hai ô cùng trỏ một file bắn hai lượt kiểm song song.
 */
export function checkAsset(path: string, force = false): void {
  if (inflight.has(path)) return;
  if (!force && probes.has(path)) return;
  if (force) forgetProbe(path);
  inflight.add(path);
  setProbe(path, CHECKING);
  void runCheck(path).finally(() => inflight.delete(path));
}

function subscribeProbe(fn: () => void): () => void {
  probeListeners.add(fn);
  return () => {
    probeListeners.delete(fn);
  };
}

/**
 * Trạng thái một đường dẫn trong component; tự kiểm lần đầu và tự vẽ lại khi có kết quả.
 *
 * Nhận `null` để MỘT component hàng-asset phục vụ được cả mục khối chữ (không có file nào để
 * kiểm) — tách thành hai component chỉ vì luật hook là nhân đôi phần còn lại của cái hàng.
 */
export function useAssetProbe(path: string | null): AssetProbe {
  const get = React.useCallback(() => probeOf(path), [path]);
  const p = React.useSyncExternalStore(subscribeProbe, get, get);
  React.useEffect(() => {
    if (path) checkAsset(path);
  }, [path]);
  return p;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LẤY PIXEL ĐỂ ĐẶT VÀO TÀI LIỆU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface AssetSrc {
  src: string;
  /** Bản 512px JPEG của `/thumb` — không đủ nét cho khổ xuất, và không còn nền trong suốt. */
  degraded: boolean;
}

/**
 * URL để nhét vào `ImageLayer.src` / `LogoLayer.src`.
 *
 * Ở bản trình duyệt phải TẢI RIÊNG một blob cho layer chứ không dùng lại blob của ô trong kho:
 * `removeAsset` revoke blob của ô, mà layer trên tài liệu thì sống tiếp — dùng chung là xoá
 * một asset khỏi kho làm đen một ảnh đã đặt trên tài liệu khác.
 */
export async function assetLayerSrc(a: FileAsset): Promise<AssetSrc> {
  const local = sessionSrc.get(a.path);
  if (local) return { src: local, degraded: false };
  if (isDesktop()) {
    const { convertFileSrc } = await import('@tauri-apps/api/core');
    return { src: convertFileSrc(a.path), degraded: false };
  }
  const blob = await thumb(a.path, PLACE_PX);
  return { src: URL.createObjectURL(blob), degraded: true };
}

/** Bản sao layer chữ để đặt vào tài liệu — id MỚI, nếu không hai layer trùng id. */
export function textAssetLayer(a: TextAsset): TextLayer {
  return { ...structuredClone(a.layer), id: nextLayerId() };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   «LAYER NÀY ĐẾN TỪ FILE NÀO» — SỔ TRA CỦA PHIÊN
   ══════════════════════════════════════════════════════════════════════════════════════════
   `ImageLayer.src`/`LogoLayer.src` chỉ là một chuỗi URL; bản thân nó KHÔNG nhớ file gốc. Mà
   nút «Thêm layer đang chọn vào kho» thì cần đúng cái file gốc đó (C5: kho trỏ file, không
   copy). Sổ này ghép hai đầu lại: mỗi lần app mở một file ảnh cho tab Thiết kế, cặp
   (src → file gốc) được ghi vào đây.

   VÌ SAO KHÔNG THÊM MỘT FIELD `path` VÀO `ImageLayer`: `lib/design.ts` là hình dạng dữ liệu đi
   vào clipboard, preset và (mai này) file project — thêm field ở đó là một cuộc di trú, và nó
   sẽ chở theo một đường dẫn máy này sang máy khác trong khi cái app cần chỉ là trí nhớ trong
   MỘT phiên. Sổ chết theo phiên là đúng tuổi thọ của thông tin.

   Tra không ra là chuyện BÌNH THƯỜNG, không phải lỗi: layer đã qua «Tách nền» mang một
   objectURL do app tự dựng, không còn file nào đứng sau. Người gọi phải nói ra điều đó chứ
   đừng đoán bừa một đường dẫn. */

const originOf = new Map<string, PickedImage>();

/** Ghi cặp (src → file gốc). `pickDesignImage`/`fromFile` tự gọi, người gọi khỏi phải nhớ. */
export function noteOrigin(p: PickedImage): void {
  originOf.set(p.src, p);
  if (p.path) noteSessionSrc(p.path, p.src);
}

/** File gốc của một `src` layer, hoặc null khi app không biết (xem khối trên). */
export function originFor(src: string): PickedImage | null {
  return originOf.get(src) ?? null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHỌN FILE — MỘT HÀM, HAI MÔI TRƯỜNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface PickedImage {
  /**
   * Đường dẫn tuyệt đối, hoặc `null` khi chưa biết (bản trình duyệt: trình duyệt cố tình giấu).
   * Muốn có đường dẫn ở đó thì gọi `ensurePath()` — nó hỏi engine, và đó là một lần TRUYỀN
   * NỘI DUNG nên chỉ làm khi thật sự cần (lúc cất vào kho), không làm cho mọi lần chèn ảnh.
   */
  path: string | null;
  file: File | null;
  src: string;
  aspect: number;
  name: string;
}

/**
 * Mở hộp thoại chọn MỘT ảnh cho tab Thiết kế.
 *
 * PHẢI gọi TRỰC TIẾP trong trình xử lý click. Nhánh trình duyệt dựng `<input type="file">` rồi
 * `click()` nó, và trình duyệt chỉ cho mở hộp thoại khi còn trong cử chỉ người dùng — đặt sau
 * một `await` là hộp thoại bị chặn IM LẶNG. Nhánh desktop `await import(...)` trước khi mở là
 * an toàn: hộp thoại Tauri là lời gọi hệ thống, không phải popup của trình duyệt (cùng bài
 * `lib/pick.ts`).
 *
 * Không dùng lại `pickOnePath()` của `pick.ts` vì hai chỗ khác nhau ở đúng một điểm quan
 * trọng: ở đây SVG phải đi được (logo thương hiệu hay là SVG), mà `canPickOnePath(['svg'])`
 * trả false ở bản trình duyệt — `/import` của engine không nhận đuôi đó.
 */
export async function pickDesignImage(): Promise<PickedImage | null> {
  if (isDesktop()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const picked = await open({ multiple: false, filters: [{ name: 'Image', extensions: ASSET_EXTENSIONS }] });
    if (typeof picked !== 'string') return null;
    const { convertFileSrc } = await import('@tauri-apps/api/core');
    const src = convertFileSrc(picked);
    const { aspect } = await measure(src);
    const out: PickedImage = { path: picked, file: null, src, aspect, name: baseName(picked) };
    noteOrigin(out);
    return out;
  }

  const file = await chooseFile();
  if (!file) return null;
  return fromFile(file);
}

/** `File` (kéo-thả, hoặc hộp thoại trình duyệt) → cùng hình dạng với `pickDesignImage`. */
export async function fromFile(file: File): Promise<PickedImage> {
  const src = URL.createObjectURL(file);
  const { aspect } = await measure(src);
  const out: PickedImage = { path: null, file, src, aspect, name: file.name };
  noteOrigin(out);
  return out;
}

/** File này có phải ảnh mà tab Thiết kế nhận không — lọc lô kéo-thả trước khi nạp. */
export function isAssetFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ASSET_EXTENSIONS.some((e) => lower.endsWith(`.${e}`));
}

/**
 * Bảo đảm có đường dẫn để cất vào kho.
 *
 * Bản desktop đã có sẵn từ hộp thoại. Bản trình duyệt phải nhờ engine ghi hộ rồi trả đường
 * dẫn (`POST /import`, cùng đường mà mọi ảnh trong app đang đi) — đó là chỗ DUY NHẤT trong
 * luồng này có một bản sao, và nó là hệ quả của việc trình duyệt không cho đọc đường dẫn,
 * không phải là chọn lựa đi ngược C5.
 *
 * Ném lỗi kèm nguyên văn câu của engine khi không đi được (ví dụ `.svg`: `/import` chỉ nhận
 * đuôi ảnh nó mở được) — người gọi phải hiện câu đó, không được nuốt.
 */
export async function ensurePath(picked: PickedImage): Promise<string> {
  if (picked.path) return picked.path;
  if (!picked.file) throw new Error('không có file để hỏi đường dẫn');
  const r = await importPhoto(picked.file);
  // Ghi ngược đường dẫn vào sổ tra: cất cùng một ảnh vào kho lần hai sẽ KHÔNG truyền lại nội
  // dung lên engine nữa (`/import` băm nội dung nên vẫn ra đúng file, chỉ là tốn công vô ích).
  noteOrigin({ ...picked, path: r.path });
  return r.path;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   APP-GENERATED IMAGES MUST SURVIVE AN APP RESTART (R03)
   ══════════════════════════════════════════════════════════════════════════════════════════
   A merged raster layer, an «engine background removal» image, a PSD image layer and an image embedded
   in `.retouchdesign` are all `blob:` URLs the app built itself, with NO file behind them. Session
   autosave (`designSession.srcToPath`) cannot map a blob back to a path, so after a restart the layer
   is «source lost» — and for a merged layer that loses the content of TWO layers that would otherwise
   have survived (merge ⇒ `srcLost` + export blocked).

   No new asset store: take the SAME route every browser-build image takes — `POST /import` (the engine
   writes into `imported/`, never auto-deletes, and tells files apart by content hash; see the
   file-writing traps §B-42…§B-46 of `docs/BAY-RETOUCH.md`) — then record (src → path) in the `noteOrigin`
   lookup. From then on the session layer stores `srcPath` like any image picked from disk and rebuilds
   `asset://` from that path on reopen.

   WRITE FIRST, CHANGE THE DOC AFTER: callers put the returned `src` into the doc only once this call
   has finished. If the engine does not accept it (off, write error) this THROWS, and the doc and undo
   history stay exactly as they were before the click.

   The file name carries 12 characters of content hash: when `/import` meets the same name with
   DIFFERENT content it probes `-2`, `-3`… and re-hashes each existing file, so a hundred merges under
   one name would cost a hundred hashes on the hundred-and-first. */

const DUOI_THEO_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tif',
};

async function bamNgan(blob: Blob): Promise<string> {
  try {
    const so = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    return Array.from(so.slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // Không có WebCrypto (ngữ cảnh không an toàn): tên vẫn phải khác nhau — engine lo phần trùng nội dung.
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
}

/** Byte → `/import` → đường dẫn trên đĩa (ném khi engine không nhận). */
async function ghiQuaImport(blob: Blob, loai: string): Promise<{ path: string; ten: string }> {
  const ten = `design-${loai}-${await bamNgan(blob)}.${DUOI_THEO_MIME[blob.type] ?? 'png'}`;
  const r = await importPhoto(new File([blob], ten, { type: blob.type || 'image/png' }));
  return { path: r.path, ten };
}

/** Ghi một ảnh app vừa sinh qua `/import`; trả `src` (objectURL) ĐÃ gắn đường dẫn — đưa vào doc SAU lời gọi này. */
export async function giuAnhSinh(blob: Blob, loai: string, aspect = 1): Promise<string> {
  const { path, ten } = await ghiQuaImport(blob, loai);
  const src = URL.createObjectURL(blob);
  noteOrigin({ path, file: null, src, aspect, name: ten });
  return src;
}

/**
 * Doc SẮP mở (PSD, `.retouchdesign`): mọi lớp ảnh/logo `blob:` chưa có đường dẫn đi qua `/import` — GIỮ
 * nguyên `src`, chỉ ghi sổ tra. Gọi TRƯỚC `openProject`; ném ⇒ không mở gì (không có tài liệu nửa sống)
 * đồng thời hoàn tác mọi mục vừa ghi vào `originOf`/`sessionSrc` và thu hồi toàn bộ `blob:` tạm của doc
 * để không rò bộ nhớ khi nhập lỗi giữa chừng.
 */
export async function giuAnhCuaDoc(doc: DesignDoc, loai: string): Promise<void> {
  const canNhap = new Set<string>();
  for (const l of doc.layers) {
    if (l.kind !== 'image' && l.kind !== 'logo') continue;
    if (!l.src.startsWith('blob:') || originFor(l.src)?.path) continue;
    canNhap.add(l.src);
  }
  const daThem: Array<{ src: string; path: string; prevSession: string | undefined }> = [];
  try {
    for (const src of canNhap) {
      const { path, ten } = await ghiQuaImport(await (await fetch(src)).blob(), loai);
      const prevSession = sessionSrc.get(path);
      noteOrigin({ path, file: null, src, aspect: 1, name: ten });
      daThem.push({ src, path, prevSession });
    }
  } catch (err) {
    for (let i = daThem.length - 1; i >= 0; i -= 1) {
      const item = daThem[i]!;
      originOf.delete(item.src);
      if (sessionSrc.get(item.path) === item.src) {
        if (item.prevSession !== undefined) sessionSrc.set(item.path, item.prevSession);
        else sessionSrc.delete(item.path);
      }
    }
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const src of canNhap) URL.revokeObjectURL(src);
    }
    throw err;
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   STYLE PRESET CÓ TÊN (F5) — «chuẩn brand» lưu một lần, ảnh sau bấm một phát
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cùng nhà với kho asset vì cùng bản chất: tài sản của MÁY, dùng chung mọi ảnh, sống qua các
   phiên — không phải dữ liệu của một tấm ảnh nên không vào `useDesignStore` (đúng lý lẽ đầu
   file). Nhưng KHÔNG nhét vào union `Asset`: mục asset là «một file/một khối chữ để ĐẶT VÀO
   ảnh» với cả bộ máy probe đường dẫn, còn preset style là vài trăm byte JSON không có file nào
   đứng sau — ép nó qua AssetCard/probe là bắt nó giả vờ có một đường dẫn để kiểm. Danh sách
   hiện trong Properties (chỗ người ta đang nhìn style), không hiện trong khu kho.

   Khoá `.v1` + đọc khoan dung: đúng lệ ASSET_STORAGE_KEY ngay trên — một mục hỏng bị loại,
   không kéo cả kho xuống. Nội dung `style` chỉ kiểm HÌNH DẠNG thô ở đây; sự khoan dung sâu
   (field thiếu, blend lạ) là việc của `applyStyle` bên design.ts — nơi duy nhất biết style
   gồm gì, kiểm hai chỗ là hai nguồn sự thật. */

export interface StylePreset {
  id: string;
  name: string;
  style: LayerStyle;
  addedAt: number;
}

export const STYLE_PRESET_STORAGE_KEY = 'retouch.designStylePresets.v1';

function coercePreset(raw: unknown): StylePreset | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (!str(o.id) || !str(o.name)) return null;
  const st = o.style as Partial<LayerStyle> | null | undefined;
  if (!st || typeof st !== 'object' || typeof st.fx !== 'object' || st.fx === null) return null;
  // Field sai kiểu thì RỚT (áp thiếu), không rớt cả mục — người dùng còn giữ được cái tên
  // và phần style lành; applyStyle lo phần điền mặc định.
  const style: LayerStyle = {
    fx: st.fx as LayerEffects,
    blend: typeof st.blend === 'string' ? (st.blend as BlendMode) : 'normal',
    opacity: typeof st.opacity === 'number' ? st.opacity : 1,
    // Độ đặc (LAYER-PRO) — preset lưu trước đó không có ⇒ vắng ⇒ áp giữ độ đặc của layer đích.
    ...(typeof st.fillOpacity === 'number' ? { fillOpacity: st.fillOpacity } : null),
    ...(typeof st.color === 'string' ? { color: st.color } : null),
    ...(st.gradientTo === null || typeof st.gradientTo === 'string' ? { gradientTo: st.gradientTo } : null),
    ...(typeof st.gradientAngle === 'number' ? { gradientAngle: st.gradientAngle } : null),
    ...(typeof st.strokeColor === 'string' ? { strokeColor: st.strokeColor } : null),
    ...(typeof st.strokeW === 'number' ? { strokeW: st.strokeW } : null),
    ...(st.strokePos === 'inside' || st.strokePos === 'center' || st.strokePos === 'outside'
      ? { strokePos: st.strokePos as StrokePos }
      : null),
    ...(typeof st.pill === 'object' && st.pill !== null ? { pill: st.pill as TextPillFx } : null),
  };
  return { id: o.id, name: o.name, style, addedAt: typeof o.addedAt === 'number' ? o.addedAt : Date.now() };
}

function readStoredPresets(): StylePreset[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STYLE_PRESET_STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.map(coercePreset).filter((p): p is StylePreset => p !== null);
  } catch {
    /* Chế độ riêng tư/JSON hỏng — mất trí nhớ, không mất app. Cùng nhánh readStored() ở trên. */
    return [];
  }
}

let stylePresets: StylePreset[] = readStoredPresets();
const presetListeners = new Set<() => void>();

function commitPresets(next: StylePreset[]): void {
  stylePresets = next;
  try {
    window.localStorage.setItem(STYLE_PRESET_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Đầy hoặc bị chặn — preset sống hết phiên, chỉ không qua được phiên sau. */
  }
  for (const fn of presetListeners) fn();
}

function subscribePresets(fn: () => void): () => void {
  presetListeners.add(fn);
  return () => {
    presetListeners.delete(fn);
  };
}

function getStylePresets(): StylePreset[] {
  return stylePresets;
}

/** Đọc danh sách preset trong component — cùng khế ước useAssets: tham chiếu chỉ đổi khi commit. */
export function useStylePresets(): StylePreset[] {
  return React.useSyncExternalStore(subscribePresets, getStylePresets, getStylePresets);
}

/**
 * Lưu style thành preset có tên. TRÙNG TÊN (không phân biệt hoa/thường) là ĐÈ lên mục cũ,
 * giữ nguyên chỗ: «chuẩn brand» chỉnh lại rồi lưu cùng tên phải là MỘT mục được cập nhật,
 * không phải hai mục cùng tên bắt người dùng tự nhớ cái nào mới — cùng lẽ addFileAsset gộp
 * theo (path, kind).
 */
export function addStylePreset(name: string, style: LayerStyle): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!clean) return '';
  const key = clean.toLowerCase();
  const existing = stylePresets.find((p) => p.name.toLowerCase() === key);
  if (existing) {
    commitPresets(stylePresets.map((p) => (p.id === existing.id ? { ...p, name: clean, style } : p)));
    return existing.id;
  }
  const item: StylePreset = { id: nextPresetId(), name: clean, style, addedAt: Date.now() };
  commitPresets([...stylePresets, item]);
  return item.id;
}

export function removeStylePreset(id: string): void {
  commitPresets(stylePresets.filter((p) => p.id !== id));
}

let presetSeq = 0;
function nextPresetId(): string {
  presetSeq += 1;
  return `sp${Date.now().toString(36)}${presetSeq.toString(36)}`;
}

/** Dựng một `<input type="file">` tạm, mở hộp thoại, chờ chọn xong. Bài của `lib/pick.ts`. */
function chooseFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ASSET_EXTENSIONS.map((e) => `.${e}`).join(',');
    input.style.display = 'none';
    document.body.append(input);

    const done = (file: File | null) => {
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => done(input.files?.[0] ?? null), { once: true });
    // Bấm Cancel KHÔNG bắn 'change'; thiếu nhánh này thì Promise treo và nút chết tới lúc F5.
    input.addEventListener('cancel', () => done(null), { once: true });
    input.click();
  });
}
