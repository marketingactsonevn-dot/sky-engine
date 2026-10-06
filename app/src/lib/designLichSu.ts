/**
 * LỊCH SỬ THIẾT KẾ TRONG NGĂN XẾP CHUNG CỦA RETOUCH (HM-KT-15) — phần THUẦN.
 *
 * Trước bản này tab Thiết kế có hai nhật ký riêng (nét cọ 200, dán style 100) và KHÔNG có gì khác:
 * kéo, xoá, sửa chữ, gom thư mục một layer là không lùi được, còn ⌘Z ngoài chế độ vẽ đi lùi THAM
 * SỐ ảnh — hai cái Undo tranh một phím. Nay mỗi thao tác Thiết kế là MỘT bước trong đúng ngăn xếp
 * của `useStore` (`HistoryEntry.design`), nên một ⌘Z đi đúng một hàng cho cả chỉnh ảnh lẫn chữ/logo
 * và bảng lịch sử nhảy tới được mọi bước (xem ghi chú đầu `useDesignStore.ts`).
 *
 * VÌ SAO RẺ: doc Thiết kế vốn BẤT BIẾN (mọi action của store dựng object mới, không sửa tại chỗ),
 * nên ảnh chụp là THAM CHIẾU — bước «kéo layer 3» giữ doc trước/sau, hai doc ấy dùng chung mọi
 * layer không đổi, mọi nét cọ, mọi chuỗi `src` của ảnh chèn. Không `structuredClone` nào ở đây.
 *
 * File này chỉ có hàm thuần (gate `check:design:undo` gọi thẳng, không dựng store):
 *   · `designWalk`     — đi trên ngăn xếp, cùng mô hình trước/sau với `historyWalk`/`cullWalk`;
 *   · `designBang`     — hai doc có khác NỘI DUNG không (bỏ bước không đổi gì);
 *   · `phanLoaiBuoc`   — đọc diff trước/sau thành nhãn bước + khoá gộp (gõ chữ liền mạch = 1 bước);
 *   · `nhanBuocDesign` — nhãn đọc được cho bảng lịch sử (dịch lúc vẽ, không lúc ghi);
 *   · `byteRiengLichSu`— trần byte: CHỈ đếm phần mà riêng lịch sử đang giữ.
 * Phần có trạng thái (nghe cử chỉ, chốt, gộp) ở `store/designGhiLichSu.ts`.
 *
 * ============================================================================================
 * NGUỒN HỌC — Compositor (MIT) `Compositor/Document/DocumentHistory.swift`
 * ============================================================================================
 * Học bốn ý, VIẾT LẠI theo cách SKY (không chép dòng nào): ảnh chụp giá trị dùng chung tài sản
 * bất biến (`:5`), trần theo số bước + theo byte (`:28`), lồng theo độ sâu cho một cử chỉ
 * (`:50-56`), bỏ bước không đổi gì để không cắt nhánh làm lại (`:58-70`), đếm byte chỉ phần ảnh
 * KHÔNG nằm trong tài liệu hiện tại (`:88-119`). Giấy phép của nguồn:
 *
 *   MIT License — Copyright (c) 2026 Wonder Assembly LLC
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 *   and associated documentation files (the "Software"), to deal in the Software without
 *   restriction, including without limitation the rights to use, copy, modify, merge, publish,
 *   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 *   Software is furnished to do so, subject to the following conditions: The above copyright
 *   notice and this permission notice shall be included in all copies or substantial portions of
 *   the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
 *   PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
 *   LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 *   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 *   DEALINGS IN THE SOFTWARE.
 */
import type { DesignDoc, DesignGroup, DesignLayer } from './design';
import type { HistoryEntry } from './types';

/* ================================================================================================
 * ĐI TRÊN NGĂN XẾP
 * ============================================================================================== */

/**
 * Các cặp (ảnh → doc) phải ghi để đi từ `cur` tới `target`. Lùi áp `before` của từng bước bị lùi
 * (bước XA nhất ghi sau cùng và thắng), tiến áp `after`. `null` = ảnh không có doc (xoá mục).
 * Bản song sinh của `historyWalk`/`cullWalk` — cùng mô hình, khác tải; không nhét chung một Map
 * vì kiểu trả về khác nhau (cùng lẽ `cullWalk` đứng riêng).
 */
export function designWalk(
  history: readonly HistoryEntry[],
  cur: number,
  target: number,
): Map<string, DesignDoc | null> {
  const writes = new Map<string, DesignDoc | null>();
  if (target < cur) {
    for (let i = cur; i > target; i -= 1) {
      for (const it of history[i]?.design ?? []) writes.set(it.photoId, it.before);
    }
  } else {
    for (let i = cur + 1; i <= target; i += 1) {
      for (const it of history[i]?.design ?? []) writes.set(it.photoId, it.after);
    }
  }
  return writes;
}

/* ================================================================================================
 * BỎ BƯỚC KHÔNG ĐỔI GÌ
 * ============================================================================================== */

/** So sâu, ĐI TẮT theo tham chiếu ở MỌI tầng — hai doc dùng chung layer thì không đi vào layer. */
function bang(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    // NaN là số duy nhất khác chính nó; một layer mang NaN (lỗi ở đâu đó) không được đẻ bước mãi.
    return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b);
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    if (a.length !== bb.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!bang(a[i], bb[i])) return false;
    return true;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  /* Khoá mang `undefined` ≡ vắng khoá: `{lockPos: undefined}` và `{}` là cùng một layer (cửa ghi
     `locKhoaViTri` và các patch tuỳ chọn đều có thể để lại khoá rỗng). */
  for (const k in ao) if (ao[k] !== undefined && !bang(ao[k], bo[k])) return false;
  for (const k in bo) if (bo[k] !== undefined && ao[k] === undefined) return false;
  return true;
}

/** Nhóm so theo NỘI DUNG — bỏ `collapsed`: mở/đóng hàng thư mục là trạng thái XEM, không phải việc. */
function nhomBang(a: readonly DesignGroup[] | undefined, b: readonly DesignGroup[] | undefined): boolean {
  if (a === b) return true;
  const x = a ?? [];
  const y = b ?? [];
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i += 1) {
    if (x[i] === y[i]) continue;
    const { collapsed: _c1, ...p } = x[i];
    const { collapsed: _c2, ...q } = y[i];
    if (!bang(p, q)) return false;
  }
  return true;
}

/**
 * Hai doc có khác NỘI DUNG không. `null`/doc rỗng là một (ảnh chưa mở Thiết kế ≡ doc không layer).
 * Chỉ `collapsed` của thư mục được bỏ qua — mọi thứ khác (kể cả thứ tự, tên, khoá) là việc thật.
 */
export function designBang(a: DesignDoc | null | undefined, b: DesignDoc | null | undefined): boolean {
  if (a === b) return true;
  const la = a?.layers ?? [];
  const lb = b?.layers ?? [];
  if (la.length !== lb.length) return false;
  for (let i = 0; i < la.length; i += 1) if (la[i] !== lb[i] && !bang(la[i], lb[i])) return false;
  return nhomBang(a?.groups, b?.groups);
}

/* ================================================================================================
 * NHÃN BƯỚC — đọc từ diff, không bắt từng action tự khai
 * ============================================================================================== */

/**
 * Mã loại bước. Nhãn đọc được suy từ DIFF trước/sau chứ không bắt 30 action của store tự khai
 * nhãn: action mới thêm sau này tự có nhãn đúng mà không ai phải nhớ đi ghi (một cửa).
 */
export type MaBuoc =
  | 'them' | 'xoa' | 'gop' | 'thay' | 'thutu' | 'nhom'
  | 've' | 'tay' | 'xoanet'
  | 'doi' | 'xoay' | 'co' | 'cat' | 'chu' | 'ten' | 'an' | 'hien' | 'khoa'
  | 'domo' | 'dodac' | 'hoatron' | 'catlop' | 'hieuung' | 'matna' | 'sua'
  | 'nghieng' | 'phoicanh'
  | 'apall' | 'phuongan';

export interface LoaiBuoc {
  ma: MaBuoc;
  /** Layer bị đụng (theo thứ tự doc) — vào KHOÁ GỘP: gõ chữ ở layer A rồi ở layer B là hai bước. */
  ids: string[];
  /** Tên layer khi đúng MỘT layer bị đụng — hiện trên bảng lịch sử. */
  ten: string;
  n: number;
}

const VI_TRI = new Set(['anchor', 'dx', 'dy']);
const KHOA = new Set(['locked', 'lockPos', 'lockPx']);
/* BIEN-DOI: kéo mép nghiêng còn dời TÂM (mép đối diện đứng yên) ⇒ một bước nghiêng mang cả trường vị trí. */
const BIEN_DOI = new Set(['skewX', 'skewY', 'phoiCanh', ...VI_TRI]);

function chiGom(truong: ReadonlySet<string>, cho: ReadonlySet<string>): boolean {
  for (const k of truong) if (!cho.has(k)) return false;
  return truong.size > 0;
}

/** Đọc diff một ảnh thành loại bước. */
export function phanLoaiBuoc(before: DesignDoc | null, after: DesignDoc | null): LoaiBuoc {
  const bl = before?.layers ?? [];
  const al = after?.layers ?? [];
  const bMap = new Map(bl.map((l) => [l.id, l]));
  const aMap = new Map(al.map((l) => [l.id, l]));
  const them = al.filter((l) => !bMap.has(l.id));
  const xoa = bl.filter((l) => !aMap.has(l.id));
  const motTen = (ds: readonly DesignLayer[]): string => (ds.length === 1 ? ds[0].name : '');
  if (them.length && !xoa.length) return { ma: 'them', ids: them.map((l) => l.id), ten: motTen(them), n: them.length };
  if (xoa.length && !them.length) return { ma: 'xoa', ids: xoa.map((l) => l.id), ten: motTen(xoa), n: xoa.length };
  if (them.length && xoa.length) {
    // Gộp xuống: hai layer ra, một layer vào (vector giữ id layer dưới ⇒ nhánh này là gộp raster).
    const gop = them.length === 1 && xoa.length === 2;
    return { ma: gop ? 'gop' : 'thay', ids: them.map((l) => l.id), ten: gop ? them[0].name : '', n: them.length };
  }

  const doi: DesignLayer[] = [];
  const truong = new Set<string>();
  for (const l of al) {
    const b = bMap.get(l.id)!;
    if (b === l) continue;
    let khac = false;
    const ao = l as unknown as Record<string, unknown>;
    const bo = b as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(ao), ...Object.keys(bo)])) {
      if (!bang(ao[k], bo[k])) {
        truong.add(k);
        khac = true;
      }
    }
    if (khac) doi.push(l);
  }
  const ids = doi.map((l) => l.id);
  const ten = motTen(doi);
  const n = doi.length;

  if (truong.has('groupId') || !nhomBang(before?.groups, after?.groups)) return { ma: 'nhom', ids, ten, n };
  const thuTuDoi = bl.some((l, i) => al[i]?.id !== l.id);
  if (thuTuDoi) return { ma: 'thutu', ids, ten, n };

  if (truong.has('strokes')) {
    const l = doi.find((x) => x.kind === 'paint');
    const b = l ? bMap.get(l.id) : undefined;
    if (l && l.kind === 'paint' && b && b.kind === 'paint') {
      if (l.strokes.length === 0) return { ma: 'xoanet', ids, ten, n };
      if (l.strokes.length > b.strokes.length) {
        return { ma: l.strokes[l.strokes.length - 1].mode === 'erase' ? 'tay' : 've', ids, ten, n };
      }
    }
    return { ma: 'sua', ids, ten, n };
  }
  if (chiGom(truong, VI_TRI)) return { ma: 'doi', ids, ten, n };
  if (chiGom(truong, new Set(['rotation']))) return { ma: 'xoay', ids, ten, n };
  if (chiGom(truong, BIEN_DOI)) {
    if (truong.has('phoiCanh')) return { ma: 'phoicanh', ids, ten, n };
    if (truong.has('skewX') || truong.has('skewY')) return { ma: 'nghieng', ids, ten, n };
  }
  if (truong.has('crop')) return { ma: 'cat', ids, ten, n };
  if (truong.has('size') && chiGom(truong, new Set(['size', ...VI_TRI]))) return { ma: 'co', ids, ten, n };
  if (truong.has('content') && chiGom(truong, new Set(['content', 'name']))) return { ma: 'chu', ids, ten, n };
  if (chiGom(truong, new Set(['name']))) return { ma: 'ten', ids, ten, n };
  if (chiGom(truong, new Set(['visible']))) return { ma: doi.every((l) => l.visible) ? 'hien' : 'an', ids, ten, n };
  if (chiGom(truong, KHOA)) return { ma: 'khoa', ids, ten, n };
  if (chiGom(truong, new Set(['opacity']))) return { ma: 'domo', ids, ten, n };
  if (chiGom(truong, new Set(['fillOpacity']))) return { ma: 'dodac', ids, ten, n };
  if (chiGom(truong, new Set(['blend']))) return { ma: 'hoatron', ids, ten, n };
  if (chiGom(truong, new Set(['clipped']))) return { ma: 'catlop', ids, ten, n };
  if (chiGom(truong, new Set(['fx']))) return { ma: 'hieuung', ids, ten, n };
  // HM-RT-29: thêm/xoá/đảo/tắt mặt nạ và MỖI nét cọ trên mặt nạ.
  if (chiGom(truong, new Set(['mask']))) return { ma: 'matna', ids, ten, n };
  return { ma: 'sua', ids, ten, n };
}

/**
 * Nhãn THÔ ghi vào `HistoryEntry.label`: `design:<mã>|<n>|<tên>`. Thô chứ không dịch sẵn — cùng
 * luật `stepLabel`: ngăn xếp sống lâu hơn một lần bấm công tắc ngôn ngữ. Tên layer là chữ của
 * người dùng nên đi nguyên văn (không qua `t`).
 */
export const DESIGN_LABEL = 'design:';

export function nhanBuoc(ma: MaBuoc, n: number, ten: string): string {
  // `|` trong tên layer không phá được nhãn: phần tên là phần CUỐI, tách bằng hai lần `|` đầu.
  return `${DESIGN_LABEL}${ma}|${n}|${ten}`;
}

/** Mã → câu tiếng Anh (khoá i18n). Một layer / nhiều layer là hai câu vì tiếng Anh cần số nhiều. */
const CAU: Record<MaBuoc, string> = {
  them: 'Add layer',
  xoa: 'Delete layer',
  gop: 'Merge layers',
  thay: 'Replace design',
  thutu: 'Reorder layers',
  nhom: 'Change folders',
  ve: 'Brush stroke',
  tay: 'Eraser stroke',
  xoanet: 'Clear strokes',
  doi: 'Move',
  xoay: 'Rotate',
  co: 'Resize',
  cat: 'Crop',
  chu: 'Edit text',
  ten: 'Rename',
  an: 'Hide layer',
  hien: 'Show layer',
  khoa: 'Lock',
  domo: 'Opacity',
  dodac: 'Fill opacity',
  hoatron: 'Blend mode',
  catlop: 'Clipping mask',
  hieuung: 'Layer effects',
  matna: 'Layer mask',
  nghieng: 'Skew',
  phoicanh: 'Perspective',
  sua: 'Edit layer',
  apall: 'Apply design to {n} photos',
  phuongan: 'Restore version {n}',
};

/** `design:doi|1|Tiêu đề` → `Di chuyển «Tiêu đề»`. Nhãn không phải của Thiết kế ⇒ null. */
export function nhanBuocDesign(
  t: (s: string, v?: Record<string, string | number>) => string,
  raw: string,
): string | null {
  if (!raw.startsWith(DESIGN_LABEL)) return null;
  const body = raw.slice(DESIGN_LABEL.length);
  const a = body.indexOf('|');
  const b = a < 0 ? -1 : body.indexOf('|', a + 1);
  const ma = (a < 0 ? body : body.slice(0, a)) as MaBuoc;
  const n = a < 0 ? 1 : Number(body.slice(a + 1, b < 0 ? undefined : b)) || 1;
  const ten = b < 0 ? '' : body.slice(b + 1);
  const cau = CAU[ma];
  if (!cau) return t('Edit layer');
  if (ma === 'apall') return t(cau, { n });
  if (ma === 'phuongan') return t(cau, { n });
  const nhan = t(cau);
  if (ten) return t('{label} «{name}»', { label: nhan, name: ten });
  if (n > 1) return t('{label} · {n} layers', { label: nhan, n });
  return nhan;
}

/* ================================================================================================
 * TRẦN BYTE — chỉ đếm phần mà RIÊNG lịch sử đang giữ
 * ============================================================================================== */

/**
 * Trần byte phần Thiết kế của ngăn xếp. Số bước đã có trần chung 80 (`HISTORY_LIMIT`); trần byte
 * chặn ca bệnh: xoá liên tiếp nhiều layer mang ảnh nhúng `data:` 4 MB thì 80 bước có thể giữ
 * hàng trăm MB mà không ai thấy. Compositor dùng 256 MB cho ảnh giải nén; ở đây là chuỗi trong
 * heap của WebView nên lấy một nửa.
 */
export const DESIGN_BYTE_TRAN = 128 * 1024 * 1024;

/** Chuỗi dài hơn mức này là TÀI SẢN (ảnh nhúng `data:`…) — đếm theo GIÁ TRỊ một lần, như Compositor đếm theo ảnh. */
const CHUOI_TAI_SAN = 1024;

interface Hinh {
  /** Byte của riêng object này (khoá + giá trị nguyên thuỷ, trừ chuỗi tài sản). */
  rieng: number;
  /** Con là object — đi tiếp. */
  con: object[];
  /** Chuỗi tài sản trực tiếp của object này. */
  taiSan: string[];
}

/** Hình của một object — BẤT BIẾN nên nhớ theo tham chiếu, đo một lần cho cả đời object. */
const HINH = new WeakMap<object, Hinh>();

function hinhCua(v: object): Hinh {
  const cu = HINH.get(v);
  if (cu) return cu;
  let rieng = 16;
  const con: object[] = [];
  const taiSan: string[] = [];
  const mot = (x: unknown): void => {
    if (typeof x === 'number') rieng += 8;
    else if (typeof x === 'boolean') rieng += 4;
    else if (typeof x === 'string') {
      if (x.length > CHUOI_TAI_SAN) taiSan.push(x);
      else rieng += 2 * x.length + 16;
    } else if (x && typeof x === 'object') con.push(x);
  };
  if (Array.isArray(v)) {
    rieng += 8 * v.length;
    for (const x of v) mot(x);
  } else {
    for (const k in v) {
      rieng += 2 * k.length + 8;
      mot((v as Record<string, unknown>)[k]);
    }
  }
  const h = { rieng, con, taiSan };
  HINH.set(v, h);
  return h;
}

function danhDauSong(v: object, song: Set<object>, taiSan: Set<string>): void {
  if (song.has(v)) return;
  song.add(v);
  const h = hinhCua(v);
  for (const s of h.taiSan) taiSan.add(s);
  for (const c of h.con) danhDauSong(c, song, taiSan);
}

function demRieng(v: object, song: Set<object>, taiSanSong: Set<string>, da: Set<object>, taiSanDa: Set<string>): number {
  if (song.has(v) || da.has(v)) return 0;
  da.add(v);
  const h = hinhCua(v);
  let n = h.rieng;
  for (const s of h.taiSan) {
    if (taiSanSong.has(s) || taiSanDa.has(s)) continue;
    taiSanDa.add(s);
    // Tài sản dài là base64/`data:` — ASCII, V8 giữ một byte mỗi ký tự.
    n += s.length;
  }
  for (const c of h.con) n += demRieng(c, song, taiSanSong, da, taiSanDa);
  return n;
}

/**
 * Byte mà ngăn xếp giữ RIÊNG — mọi object/tài sản của doc trong các bước design mà KHÔNG còn nằm
 * trong doc đang sống của ảnh nào. Kéo một layer ảnh 200 lần: doc cũ dùng chung layer còn lại,
 * dùng chung chuỗi `src` ⇒ gần 0. Xoá layer ảnh nhúng 4 MB: đúng 4 MB (một lần, dù 30 bước cùng giữ).
 */
export function byteRiengLichSu(
  history: readonly HistoryEntry[],
  liveDocs: Readonly<Record<string, DesignDoc>>,
): number {
  /* CHỈ đánh dấu doc sống của những ảnh mà ngăn xếp giữ một doc KHÁC doc đang sống — bước của ảnh
     X chỉ có thể dùng chung object với doc của X (dán/áp-mọi-ảnh là bản sao sâu), và một doc
     TRÙNG doc đang sống thì không giữ riêng byte nào (bỏ qua, khỏi dò). Đo 24/09: dò cả 200 ảnh ×
     40 layer mỗi lần đẩy bước (sau một cú «Áp cho mọi ảnh») tốn 10–15 ms — rớt một khung lúc nhả
     chuột; lối này về ~0,2 ms. Doc trùng tham chiếu (after bước i === before bước i+1) đi một lần. */
  const docs: DesignDoc[] = [];
  const daDoc = new Set<DesignDoc>();
  const anh = new Set<string>();
  for (const e of history) {
    for (const it of e.design ?? []) {
      const dangSong = liveDocs[it.photoId];
      for (const d of [it.before, it.after]) {
        if (!d || d === dangSong || daDoc.has(d)) continue;
        daDoc.add(d);
        docs.push(d);
        anh.add(it.photoId);
      }
    }
  }
  if (!docs.length) return 0;
  const song = new Set<object>();
  const taiSanSong = new Set<string>();
  for (const id of anh) if (liveDocs[id]) danhDauSong(liveDocs[id], song, taiSanSong);
  const da = new Set<object>();
  const taiSanDa = new Set<string>();
  let n = 0;
  for (const d of docs) n += demRieng(d, song, taiSanSong, da, taiSanDa);
  return n;
}

/**
 * Cắt ĐẦU ngăn xếp cho tới khi phần giữ riêng ≤ trần (luật Compositor: bỏ bước cũ nhất trước).
 * Chỉ chạy khi vượt — đường thường là một phép đo rồi trả nguyên mảng. Trả số bước đã bỏ để
 * người gọi dời con trỏ. Không bao giờ bỏ bước ĐANG ĐỨNG (con trỏ phải còn chỗ).
 */
export function catTheoByte(
  history: readonly HistoryEntry[],
  index: number,
  liveDocs: Readonly<Record<string, DesignDoc>>,
  tran = DESIGN_BYTE_TRAN,
): { history: readonly HistoryEntry[]; bo: number } {
  if (!history.some((e) => e.design)) return { history, bo: 0 };
  let bo = 0;
  let h = history;
  while (bo < index && byteRiengLichSu(h, liveDocs) > tran) {
    h = h.slice(1);
    bo += 1;
  }
  return { history: h, bo };
}

/** Số bước Thiết kế đụng ảnh `photoId` trong ngăn xếp — thước «một nét = một bước» của các bàn đo. */
export function soBuocDesign(history: readonly HistoryEntry[], photoId: string): number {
  let n = 0;
  for (const e of history) if (e.design?.some((it) => it.photoId === photoId)) n += 1;
  return n;
}
