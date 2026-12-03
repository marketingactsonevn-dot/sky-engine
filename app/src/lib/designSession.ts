/**
 * PHIÊN CANVAS / COLLAGE / THIẾT KẾ — hình dạng file `design-session.json` (20/08).
 *
 * VÌ SAO CÓ FILE THỨ BA THAY VÌ NÂNG `retouch-session.json` LÊN v2 — ba lý do đo được:
 *
 *  1. GIÁ GHI ĐĨA. `retouch-session.json` đo thật hôm 19/08 là 28 970 byte cho 5 ảnh (~5,8 KB
 *     mỗi ảnh); một lô 300 ảnh ≈ 1,7 MB. `writeRetouchSessionNow` so CHỮ KÝ TRỌN DOC, nên nhét
 *     design vào cùng file nghĩa là MỖI NÉT CỌ làm chữ ký đổi và cả 1,7 MB bị ghi lại mỗi nhịp
 *     debounce suốt lúc vẽ. Hai file = hai chữ ký độc lập: vẽ chỉ ghi phần design.
 *  2. BẢN CŨ KHÔNG VỠ. `parseRetouchSessionDoc` từ chối `version !== 1`; nâng v2 là bản app cũ
 *     đọc file mới sẽ toast lỗi và không khôi phục gì. File riêng thì bản cũ chỉ đơn giản không
 *     biết nó tồn tại — im lặng, đúng.
 *  3. Không phải đụng một dòng nào của đường Retouch đang chạy tốt.
 *
 * VÌ SAO LƯU `srcPath` CHỨ KHÔNG NHÚNG dataURL: trên desktop `ImageLayer.src`/`LogoLayer.src`
 * luôn là `convertFileSrc(path)` (xem `assetLibrary.pickDesignImage`) — tức một HÀM THUẦN của
 * đường dẫn, dựng lại được. Nhúng base64 như `.retouchdesign` là đúng cho file MANG SANG MÁY
 * KHÁC, sai cho file ghi lại mỗi giây: một logo PNG 2 MB thành ~2,7 MB base64 mỗi nhịp.
 * Layer nào không quy được về đường dẫn (blob của bản trình duyệt, doc mở từ `.retouchdesign`)
 * thì `srcPath: null` + `srcLost: true` — khôi phục ra một layer BÁO MẤT NGUỒN chứ không phải
 * một ô trắng im lặng (lời hứa ở đầu `assetLibrary.ts`: file không còn thì phải NÓI RA).
 *
 * VÌ SAO `srcPath`/`srcLost` KHÔNG NẰM TRONG `design.ts`: khối chú thích «SỔ TRA CỦA PHIÊN»
 * trong `assetLibrary.ts` đã chốt là không thêm `path` vào `ImageLayer`, vì hình dạng đó còn đi
 * vào clipboard/preset/file dự án và sẽ chở một đường dẫn máy này sang máy khác. Ở đây hai
 * trường ấy chỉ sống TRONG FILE PHIÊN (một máy, một người dùng) nên chúng được khai tại chỗ
 * này, và `migrateDoc` phía đọc bỏ qua trường lạ một cách vô hại.
 *
 * File này THUẦN: không import store (tránh vòng), đúng khuôn `sessionPersist.ts` đã đặt cho
 * phần Retouch.
 */

import type { CollageDoc } from './collage';
import { migrateDoc, type DesignDoc, type DesignLayer, type ImageLayer, type LogoLayer } from './design';
import { originFor } from './assetLibrary';
import { getLang, translate } from './i18n';
import type { CanvasSpec, Photo } from './types';

export const DESIGN_SESSION_FILE = 'design-session.json';

const DESIGN_FORMAT = 'design-session';
const DESIGN_VERSION = 1;

/** Khổ canvas ngoài khoảng này là dữ liệu hỏng, không phải một tài liệu người ta dựng thật. */
const CANVAS_MIN = 1;
const CANVAS_MAX = 20000;

/**
 * Một tài liệu KHÔNG CÓ FILE trên đĩa: Blank Canvas hoặc Collage.
 *
 * `id` lưu NGUYÊN VĂN (`canvas:1723…` / `collage:1723…`) chứ không sinh lại lúc khôi phục:
 * `useDesignStore.docs` khoá theo chính id này, nên một id mới là bỏ rơi doc thiết kế ngay
 * giây đầu tiên — và với collage thì `CollageTile.photoId` cũng trỏ vào khoá cũ.
 */
export interface DesignSessionCanvas {
  id: string;
  name: string;
  canvas: CanvasSpec;
  collage: CollageDoc | null;
}

/** Một phương án (snapshot layout) lưu kèm trong `design-session.json` — cùng hình dạng `PhuongAn`. */
export interface PersistedPhuongAn {
  id: string;
  so: number;
  doc: DesignDoc;
}

/** Hình dạng `design-session.json` v1. */
export interface DesignSessionDoc {
  format: 'design-session';
  version: 1;
  /** ISO 8601 — chỉ để đọc file bằng mắt; parse bỏ qua, và `build` KHÔNG đắp (xem chữ ký). */
  savedAt?: string;
  /** Canvas/collage phải được dựng lại TRƯỚC khi gắn `docs` — chúng là chủ của doc. */
  canvases: DesignSessionCanvas[];
  /** photoId (đường dẫn ảnh thường, hoặc id tổng hợp của canvas) → doc thiết kế. */
  docs: Record<string, DesignDoc>;
  /** Các phương án (snapshot) đã lưu của từng ảnh/canvas — tuỳ chọn để giữ tương thích v1. */
  phuongAn?: Record<string, PersistedPhuongAn[]>;
  /** Tài liệu đang mở khi nó là canvas — `retouch-session.json` chỉ biết ảnh CÓ đường dẫn. */
  photoId: string | null;
}

/** Phần trạng thái mà phiên thiết kế cần đọc — kiểu CẤU TRÚC để file này không import store. */
export interface DesignSessionSnapshot {
  photos: Record<string, Photo>;
  photoIds: string[];
  photoId: string | null;
  docs: Record<string, DesignDoc>;
  phuongAn?: Record<string, PersistedPhuongAn[]>;
}

/* ================================================================================================
 * SRC ↔ ĐƯỜNG DẪN
 * ============================================================================================== */

/**
 * Quy một `src` layer về đường dẫn file, hoặc `null` khi app không biết.
 *
 * Hai nhánh, và nhánh thứ hai là nhánh DỄ QUÊN NHẤT:
 *  · `originFor` là sổ tra trong RAM, chỉ biết những `src` được tạo TRONG PHIÊN NÀY.
 *  · Vòng lưu THỨ HAI (mở app → khôi phục → lưu lại) có `src` là `asset://` do CHÍNH TA dựng
 *    bằng `convertFileSrc`, và sổ kia không hề biết nó. Thiếu nhánh gỡ URL thì lần lưu thứ hai
 *    đánh rơi hết ảnh — người dùng thấy phiên tốt một lần rồi mất, đúng loại lỗi khó lần nhất.
 */
export function srcToPath(src: string): string | null {
  if (!src) return null;
  const known = originFor(src);
  if (known?.path) return known.path;
  try {
    const url = new URL(src);
    // macOS/Linux: `asset://localhost/<path>`. Windows: `http://asset.localhost/<path>`.
    const isAsset = url.protocol === 'asset:' || url.hostname === 'asset.localhost';
    if (!isAsset) return null;
    /* `convertFileSrc` (Tauri 2) = gốc + '/' + encodeURIComponent(path): dấu '/' ĐẦU của chính đường dẫn POSIX
       tới dưới dạng `%2F` ngay sau dấu gạch của URL. Giải mã cả `pathname` là ra `//Users/…` — mỗi vòng lưu → mở
       lại thêm một gạch (đo 24/09: `//`, `///`, `////`). Gặp đúng dạng ấy thì bỏ dấu gạch CỦA URL trước khi giải
       mã. Dạng khác (ổ đĩa Windows, UNC, URL không mã hoá) đi nguyên đường cũ. */
    let path = decodeURIComponent(/^\/%2F/i.test(url.pathname) ? url.pathname.slice(1) : url.pathname);
    // `/C:\Users\…` — dấu gạch của URL đứng trước ổ đĩa Windows, gỡ ra mới là đường dẫn thật.
    if (/^\/[A-Za-z]:/.test(path)) path = path.slice(1);
    return path || null;
  } catch {
    // `src` không phải URL hợp lệ (chuỗi rỗng, dataURL cụt): KHÔNG đoán, trả null và để tầng
    // trên đánh dấu `srcLost` — thà nói «mất nguồn» còn hơn dựng lại một đường dẫn bịa.
    return null;
  }
}

/** Hai trường CHỈ SỐNG TRONG FILE PHIÊN — xem khối đầu file vì sao không khai ở `design.ts`. */
interface SrcOrigin {
  srcPath?: string | null;
  srcLost?: boolean;
}
type PersistedImageLayer = ImageLayer & SrcOrigin;
type PersistedLogoLayer = LogoLayer & SrcOrigin;

/** Hai loại layer DUY NHẤT mang `src` — text/shape/emoji/paint là JSON thuần, đi qua nguyên vẹn. */
function isSrcLayer(layer: DesignLayer): layer is ImageLayer | LogoLayer {
  return layer.kind === 'image' || layer.kind === 'logo';
}

/**
 * Doc trong RAM → doc ghi được ra đĩa: `src` (objectURL/asset:// của phiên này, chết theo tiến
 * trình) đổi thành `srcPath`. Trả doc MỚI — không được sửa tại chỗ doc đang render.
 */
export function dehydrateDoc(doc: DesignDoc): DesignDoc {
  const layers = doc.layers.map((l): DesignLayer => {
    if (!isSrcLayer(l)) return l;
    const srcPath = srcToPath(l.src);
    if (l.kind === 'image') {
      const out: PersistedImageLayer = { ...l, src: '', srcPath, srcLost: srcPath === null };
      return out;
    }
    const out: PersistedLogoLayer = { ...l, src: '', srcPath, srcLost: srcPath === null };
    return out;
  });
  return { ...doc, layers };
}

/**
 * Chiều ngược: `srcPath` → `src` dựng lại được. `convert` do người gọi cấp (`convertFileSrc`
 * trên desktop) để file này không phải import cầu Tauri — và để bản trình duyệt, nơi không
 * dựng lại được gì, chỉ việc đưa vào một hàm trả chuỗi rỗng.
 */
export function rehydrateDoc(doc: DesignDoc, convert: (path: string) => string): DesignDoc {
  const layers = doc.layers.map((l): DesignLayer => {
    if (!isSrcLayer(l)) return l;
    const saved = l as PersistedImageLayer | PersistedLogoLayer;
    const path = typeof saved.srcPath === 'string' && saved.srcPath ? saved.srcPath : null;
    const src = path ? convert(path) : '';
    if (l.kind === 'image') {
      const out: PersistedImageLayer = { ...l, src, srcPath: path, srcLost: !src };
      return out;
    }
    const out: PersistedLogoLayer = { ...l, src, srcPath: path, srcLost: !src };
    return out;
  });
  return { ...doc, layers };
}

/** Đếm layer không còn nguồn — người gọi dùng để toast MỘT câu gộp thay vì n ô trắng im lặng. */
export function countLostSources(docs: Record<string, DesignDoc>): number {
  let n = 0;
  for (const doc of Object.values(docs)) {
    for (const l of doc.layers) {
      if (isSrcLayer(l) && (l as PersistedImageLayer).srcLost === true) n += 1;
    }
  }
  return n;
}

/* ================================================================================================
 * DỰNG
 * ============================================================================================== */

/**
 * Dựng tài liệu phiên từ trạng thái hai store — KHÔNG có `savedAt`, để người gọi so chuỗi hai
 * lần dựng liên tiếp (cùng bài với `buildRetouchSessionDoc`: `photos` đổi THAM CHIẾU mỗi khung
 * `/preview`, thiếu phép so ấy là ghi đĩa mỗi khung render).
 *
 * Doc MỒ CÔI (chủ của nó đã bị gỡ khỏi thư viện) bị loại ngay tại đây: đó là chỗ trả nợ ở tầng
 * file cho việc `removeAllPhotos` từng bỏ quên `useDesignStore` — dù store có sót, đĩa thì không.
 */
export function buildDesignSessionDoc(state: DesignSessionSnapshot): DesignSessionDoc {
  const canvases: DesignSessionCanvas[] = [];
  for (const id of state.photoIds) {
    const p = state.photos[id];
    if (!p || p.kind !== 'canvas' || !p.canvas) continue;
    canvases.push({ id: p.id, name: p.name, canvas: p.canvas, collage: p.collage ?? null });
  }

  const docs: Record<string, DesignDoc> = {};
  for (const [photoId, doc] of Object.entries(state.docs)) {
    // Doc RỖNG không đáng một byte: mở tab Thiết kế rồi đóng lại không được biến thành một mục
    // trong file phiên (và cũng không được làm chữ ký đổi).
    if (!doc || doc.layers.length === 0) continue;
    if (!state.photos[photoId]) continue;
    docs[photoId] = dehydrateDoc(doc);
  }

  const phuongAn: Record<string, PersistedPhuongAn[]> = {};
  if (state.phuongAn) {
    for (const [photoId, ds] of Object.entries(state.phuongAn)) {
      if (!state.photos[photoId] || !Array.isArray(ds) || ds.length === 0) continue;
      const sach: PersistedPhuongAn[] = [];
      for (const pa of ds) {
        if (!pa?.doc || pa.doc.layers.length === 0) continue;
        sach.push({ id: pa.id, so: pa.so, doc: dehydrateDoc(pa.doc) });
      }
      if (sach.length > 0) phuongAn[photoId] = sach;
    }
  }

  const open = state.photoId;
  return {
    format: DESIGN_FORMAT,
    version: DESIGN_VERSION,
    canvases,
    docs,
    ...(Object.keys(phuongAn).length ? { phuongAn } : {}),
    // Chỉ nhớ tài liệu đang mở KHI nó là canvas — ảnh thường đã có `retouch-session.json` lo,
    // hai file cùng khai một thứ là hai nguồn sự thật cãi nhau lúc khôi phục.
    photoId: open && state.photos[open]?.kind === 'canvas' ? open : null,
  };
}

/* ================================================================================================
 * KIỂM
 * ============================================================================================== */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= CANVAS_MIN && value <= CANVAS_MAX;
}

function parseCanvasEntry(raw: unknown): DesignSessionCanvas | null {
  if (!isRecord(raw)) return null;
  const { id, canvas } = raw;
  if (typeof id !== 'string' || !id) return null;
  if (!isRecord(canvas) || !isSize(canvas.w) || !isSize(canvas.h) || !isRecord(canvas.background)) return null;
  /* Collage đi qua một phép kiểm TỐI THIỂU chứ không kiểm từng ô: `tilePhoto()` (collage.ts) đã
     hứa khoá chết là ô RỖNG chứ không nổ, nên cái duy nhất phải chắc ở đây là hình dạng mảng —
     kiểm sâu hơn chỉ là chép lại một lần nữa luật đã có ở tầng render. */
  const collage = raw.collage;
  const okCollage =
    isRecord(collage) && Array.isArray(collage.tiles) && Array.isArray(collage.cells) &&
    isSize(collage.w) && isSize(collage.h);
  return {
    id,
    name: typeof raw.name === 'string' && raw.name ? raw.name : (okCollage ? 'Collage' : 'Blank Canvas'),
    canvas: canvas as unknown as CanvasSpec,
    collage: okCollage ? (collage as unknown as CollageDoc) : null,
  };
}

/**
 * Chữ → tài liệu đã kiểm. Cùng ĐỘ NGHIÊM với `parseRetouchSessionDoc`: khung sai thì NÉM (một
 * câu đã dịch, người gọi ghép vào toast), còn từng canvas / từng doc sai thì BỎ QUA mục đó —
 * file này do máy tự ghi mỗi giây, một mục sứt không được kéo cả phiên xuống theo.
 */
export function parseDesignSessionDoc(text: string): DesignSessionDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(translate(getLang(), 'the file is not valid JSON'));
  }
  if (!isRecord(raw) || raw.format !== DESIGN_FORMAT || raw.version !== DESIGN_VERSION) {
    throw new Error(translate(getLang(), 'the file is not a saved session'));
  }

  const canvases: DesignSessionCanvas[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.canvases)) {
    for (const entry of raw.canvases) {
      const parsed = parseCanvasEntry(entry);
      if (!parsed || seen.has(parsed.id)) continue;
      seen.add(parsed.id);
      canvases.push(parsed);
    }
  }

  const docs: Record<string, DesignDoc> = {};
  if (isRecord(raw.docs)) {
    for (const [photoId, value] of Object.entries(raw.docs)) {
      if (!isRecord(value) || !Array.isArray(value.layers) || value.layers.length === 0) continue;
      // `migrateDoc` là cửa khoan dung SẴN CÓ cho doc đến từ ngoài (điền field đời mới, giữ
      // `groups`) — dùng lại nó thay vì viết một bộ kiểm layer thứ hai sẽ lệch pha ngay tháng sau.
      docs[photoId] = migrateDoc(value as unknown as DesignDoc);
    }
  }

  const phuongAn: Record<string, PersistedPhuongAn[]> = {};
  if (isRecord(raw.phuongAn)) {
    for (const [photoId, list] of Object.entries(raw.phuongAn)) {
      if (!Array.isArray(list)) continue;
      const sach: PersistedPhuongAn[] = [];
      const daCo = new Set<string>();
      for (const item of list) {
        if (!isRecord(item)) continue;
        const { id, so, doc } = item;
        if (typeof id !== 'string' || !id || daCo.has(id)) continue;
        if (typeof so !== 'number' || !Number.isInteger(so) || so < 1) continue;
        if (!isRecord(doc) || !Array.isArray(doc.layers) || doc.layers.length === 0) continue;
        daCo.add(id);
        sach.push({ id, so, doc: migrateDoc(doc as unknown as DesignDoc) });
      }
      if (sach.length > 0) phuongAn[photoId] = sach;
    }
  }

  return {
    format: DESIGN_FORMAT,
    version: DESIGN_VERSION,
    canvases,
    docs,
    ...(Object.keys(phuongAn).length ? { phuongAn } : {}),
    photoId: typeof raw.photoId === 'string' && seen.has(raw.photoId) ? raw.photoId : null,
  };
}
