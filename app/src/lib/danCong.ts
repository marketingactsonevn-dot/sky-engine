/**
 * DÁN CỘNG THÊM + CHỈNH ĐỒNG THỜI NHIỀU ẢNH (HM-RT-15) — hàm THUẦN, không đụng store.
 *
 * VIỆC CỦA BOSS: «+0,3 EV cho 40 ảnh ngược sáng», «ấm thêm cho cả buổi tiệc» — mà KHÔNG xoá phần
 * chỉnh riêng của từng tấm. Bảng chép cũ (`editClipboard.ts`) chỉ biết GÁN: dán tab Màu của ảnh A
 * lên 40 tấm là 40 tấm có ĐÚNG bộ số của A, chỉnh tay từng tấm mất sạch.
 *
 * HAI CHẾ ĐỘ, MỘT HỢP ĐỒNG (quyết định 29):
 *   · `'gan'`  — y hệt bản cũ, từng bit (`applySectionValues`). Mặc định ở mọi cửa.
 *   · `'cong'` — với mỗi trường của tab đã chép:
 *       - THANH TRƯỢT (có mặt trong `THANH_CONG`, bảng SINH từ bản khai panel): ảnh đích nhận
 *         `giá trị của nó + (giá trị ảnh nguồn − mặc định)`, kẹp vào `[min, max]` của đúng thanh ấy.
 *         Nguồn ở mặc định ⇒ phần chênh 0 ⇒ ảnh đích đứng yên.
 *       - KHÔNG CỘNG ĐƯỢC (công tắc, lựa chọn, màu, đường cong, đường LUT, bánh xe grading…): ảnh
 *         nguồn ĐỂ mặc định ⇒ ảnh đích giữ của nó; ảnh nguồn ĐÃ ĐỔI ⇒ ghi giá trị của nguồn. Đó là
 *         cùng một câu «áp PHẦN THAY ĐỔI của ảnh nguồn» nói cho thứ không có phép cộng.
 *   Nét cọ và tinh chỉnh per-face vẫn không bao giờ đi theo — `sectionFieldPaths` đã `except` chúng.
 *
 * VÌ SAO DELTA = NGUỒN − MẶC ĐỊNH (không phải số nhập tay): Boss chốt câu 29. Nó giữ nguyên dòng
 * thao tác quen tay — chỉnh MỘT tấm mẫu, ⌘⇧C, chọn lô, dán — và phần chênh đọc ra được ngay trên
 * tấm mẫu (Exposure của nó ĐANG là +0,30). Hệ quả phải nói thẳng: dán cộng HAI lần là cộng HAI lần.
 *
 * CHỈNH ĐỒNG THỜI (pha 2, mô hình bảng sửa lô của RawTherapee — `batchtoolpanelcoord.cc`, GPL-3,
 * chỉ học mô hình, không chép mã): khi bật, mỗi cú chỉnh (nhả tay) trên ảnh đang mở LAN sang các ảnh
 * đang chọn — thanh trượt cộng phần chênh của cú kéo, thứ không cộng được thì gán. `lanChinhSua`
 * dưới đây là toàn bộ luật đó; store chỉ gọi nó.
 */
import { THANH_CONG } from './thanhCong.sinh';
import { chuanHoaLevelsTrong } from './levelsXepChong';
import {
  SECTION_SCOPE,
  cloneParams,
  defaultSectionValues,
  readParam,
  sectionFieldPaths,
  writeParam,
  type ParamPath,
  type ParamValue,
  type RetouchParams,
  type SectionId,
} from './types';

export type CheDoDan = 'gan' | 'cong';

/** Trường số này có phải một thanh trượt cộng được không (có dải khai trong panel). */
export function laThanhCong(path: string): boolean {
  return Object.prototype.hasOwnProperty.call(THANH_CONG, path);
}

/**
 * Bụi số thực: 0,1 + 0,2 = 0,30000000000000004, và ô số của thanh in nguyên chuỗi đó. Sáu chữ số
 * thập phân mịn hơn mọi bước thanh của app (nhỏ nhất 0,01) — không nuốt một chỉnh sửa thật nào.
 */
function tron(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

/** `v + delta` kẹp vào dải của thanh `path`. Chỉ gọi khi `laThanhCong(path)`. */
export function congKep(path: string, v: number, delta: number): number {
  const t = THANH_CONG[path];
  return tron(Math.min(t.max, Math.max(t.min, v + delta)));
}

function giong(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function laNhanh(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

/** Ghi một lá vào cây ĐÃ CLONE (người gọi sở hữu bản sao). Nhánh thiếu thì bỏ qua, không đẻ nhánh. */
function ghiLa(root: RetouchParams, path: string, value: unknown): void {
  const keys = path.split('.');
  let node = root as unknown as Record<string, unknown>;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const con = node[keys[i]];
    if (!laNhanh(con)) return;
    node = con;
  }
  node[keys[keys.length - 1]] = value;
}

/**
 * Đi song song bảng giá trị nguồn và bảng mặc định của MỘT trường tab (có thể là nhánh lồng như
 * `hsl.orange` hay `makeup.lips`), gọi `la` ở từng lá. Nhánh đệ quy theo khoá của MẶC ĐỊNH — khoá
 * lạ trong một bảng chép cũ không đẻ đường mới.
 */
function diLa(path: string, src: unknown, def: unknown, la: (path: string, src: unknown, def: unknown) => void): void {
  if (laNhanh(src) && laNhanh(def)) {
    for (const k of Object.keys(def)) if (k in src) diLa(`${path}.${k}`, src[k], def[k], la);
    return;
  }
  la(path, src, def);
}

/**
 * CỘNG một bảng tab (dạng phẳng `pickSectionValues`) của ảnh nguồn lên tham số ảnh đích. Trả về
 * ĐÚNG đối tượng đã nhận khi không có gì đổi — store dựa vào đó để không đẻ bước undo rỗng.
 *
 * Khác `applySectionValues` ở chỗ quyết định: khoá VẮNG trong bảng thì ảnh đích GIỮ giá trị của nó
 * (gán thì về mặc định). Cộng là «thêm phần thay đổi», không phải «thay cả tab».
 */
export function congSectionValues(
  goc: RetouchParams,
  section: SectionId,
  values: Record<string, unknown>,
): RetouchParams {
  /* Levels dạng cũ (HM-RT-11) đổi dạng TRƯỚC khi đọc số hiện có — không đổi pixel; không có gì cộng thì vẫn trả `goc`. */
  const params = chuanHoaLevelsTrong(goc);
  const def = defaultSectionValues(section);
  let next: RetouchParams | null = null;
  const ghi = (path: string, v: unknown) => {
    if (!next) next = cloneParams(params);
    ghiLa(next, path, v);
  };
  const doc = (path: string) => readParam(next ?? params, path as ParamPath) as unknown;
  for (const field of sectionFieldPaths(section)) {
    if (!(field in values)) continue;
    diLa(field, values[field], def[field], (path, src, d) => {
      if (typeof src === 'number' && typeof d === 'number' && laThanhCong(path)) {
        const delta = src - d;
        if (delta === 0) return;
        const cur = doc(path);
        const moi = congKep(path, typeof cur === 'number' && Number.isFinite(cur) ? cur : d, delta);
        if (moi !== cur) ghi(path, moi);
        return;
      }
      if (giong(src, d)) return; // nguồn không đụng trường này ⇒ ảnh đích giữ của nó
      if (giong(doc(path), src)) return;
      ghi(path, structuredClone(src));
    });
  }
  return next ?? goc;
}

/** Một dòng của bản xem trước «sẽ cộng gì» — menu chuột phải và hộp Chép đọc cùng hàm này. */
export interface DongCong {
  path: string;
  /** Nhãn tiếng Anh của thanh (khoá từ điển), `null` khi panel dựng nhãn bằng biểu thức. */
  nhan: string | null;
  delta: number;
}

export interface TomTatCong {
  /** Thanh sẽ được cộng, theo thứ tự tab rồi thứ tự trường. */
  cong: DongCong[];
  /** Số trường KHÔNG cộng được mà ảnh nguồn đã đổi — sẽ được GÁN. */
  gan: number;
}

/** Phần chênh của bảng chép so với mặc định — cái mà «Dán cộng thêm» sẽ đặt lên mỗi ảnh. */
export function tomTatCong(clip: {
  sections: readonly SectionId[];
  values: Partial<Record<SectionId, Record<string, unknown>>>;
}): TomTatCong {
  const cong: DongCong[] = [];
  let gan = 0;
  for (const s of clip.sections) {
    const values = clip.values[s];
    if (!values) continue;
    const def = defaultSectionValues(s);
    for (const field of sectionFieldPaths(s)) {
      if (!(field in values)) continue;
      diLa(field, values[field], def[field], (path, src, d) => {
        if (typeof src === 'number' && typeof d === 'number' && laThanhCong(path)) {
          if (src !== d) cong.push({ path, nhan: THANH_CONG[path].nhan, delta: tron(src - d) });
        } else if (!giong(src, d)) {
          gan += 1;
        }
      });
    }
  }
  return { cong, gan };
}

/* ── PHA 2 · CHỈNH ĐỒNG THỜI ─────────────────────────────────────────────────────────────────── */

/**
 * Trường được phép LAN khi chỉnh đồng thời: trường của mọi tab có tham số (`SECTION_SCOPE` không
 * rỗng — đúng tập `COPYABLE_SECTIONS`, gate so hai tập), TRỪ `crop` — khung cắt là bố cục từng tấm,
 * cùng lý do `DEFAULT_COPY_SECTIONS` để nó ngoài. Nét cọ / đốm / per-face đã bị `except` sẵn.
 * Dựng lười: module này nằm trên đường import của store, không tốn gì lúc khởi động.
 */
let duongLan: Set<string> | null = null;

export function laDuongDongLoat(path: string): boolean {
  if (!duongLan) {
    duongLan = new Set();
    for (const s of Object.keys(SECTION_SCOPE) as SectionId[]) {
      if (s === 'crop' || SECTION_SCOPE[s].length === 0) continue;
      for (const p of sectionFieldPaths(s)) duongLan.add(p);
    }
  }
  const a = path.indexOf('.');
  if (a <= 0) return false; // `subject`, `master_amount` — không thuộc tab nào
  const b = path.indexOf('.', a + 1);
  return duongLan.has(b === -1 ? path : path.slice(0, b));
}

/** Giá trị ở một đường lá — `readParam` với chữ ký chuỗi, cho store đọc hai mốc trước/sau cú kéo. */
export function giaTriTai(params: RetouchParams, path: string): unknown {
  return readParam(params, path as ParamPath) as unknown;
}

/**
 * Lan MỘT cú chỉnh của ảnh đang mở (`truoc` → `sau` ở đường `path`) sang tham số của một ảnh khác
 * trong nhóm. Thanh trượt: cộng phần chênh, kẹp theo dải. Thứ khác: gán `sau`. Không đổi gì ⇒ trả
 * về đúng đối tượng đã nhận.
 *
 * `cach = 'gan'` (HM-RT-15 pha 2b): cú chỉnh là một GIÁ TRỊ người dùng nói thẳng — gõ số vào ô, nhấp
 * đúp về mặc định — nên thanh trượt cũng GÁN `sau` (kẹp) cho mọi ảnh, bất kể `truoc`. Đó là hợp đồng
 * của ô «—» (khuôn ô «Mixed» của Figma/Photoshop): KÉO là tương đối, GÕ là tuyệt đối. Khi mọi ảnh
 * cùng số thì hai cách cho cùng một kết quả; chúng chỉ khác nhau đúng lúc thanh hiện «—».
 */
export function lanChinhSua(
  goc: RetouchParams,
  path: string,
  truoc: unknown,
  sau: unknown,
  cach: CheDoDan = 'cong',
): RetouchParams {
  /* Levels dạng cũ (HM-RT-11): đọc số hiện có trên dạng CHUẨN (bộ cũ đã về đúng bộ kênh) — không đổi pixel. */
  const params = path.startsWith('levels.') ? chuanHoaLevelsTrong(goc) : goc;
  const cur = readParam(params, path as ParamPath) as unknown;
  if (typeof truoc === 'number' && typeof sau === 'number' && laThanhCong(path)) {
    let moi: number;
    if (cach === 'gan') {
      moi = congKep(path, sau, 0);
    } else {
      const delta = sau - truoc;
      if (delta === 0) return goc;
      moi = typeof cur === 'number' && Number.isFinite(cur) ? congKep(path, cur, delta) : congKep(path, sau, 0);
    }
    return moi === cur ? goc : writeParam(params, path as ParamPath, moi);
  }
  if (sau === undefined || giong(cur, sau)) return goc;
  return writeParam(params, path as ParamPath, structuredClone(sau) as ParamValue);
}

/* ── PHA 2b · THANH «—» KHI NHÓM LỆCH NHAU ────────────────────────────────────────────────────── */

/**
 * NHÓM CHỈNH CÙNG LÚC = ảnh đang mở (đứng đầu) + mọi ảnh đang chọn. MỘT định nghĩa cho cả bốn chỗ
 * cần nó: store lan cú chỉnh sang `nhom.slice(1)`, chip «Đang chỉnh cùng lúc n» và mục menu đếm
 * `nhom.length`, thanh «—» so các ảnh trong đúng tập ấy. Trước pha 2b ba chỗ đầu tự dựng tập
 * (Set / filter) — bốn bản sao của một sự thật là bốn chỗ để lệch nhau.
 */
export function nhomDongLoat(selectedIds: readonly string[], photoId: string | null): string[] {
  const ra = photoId ? [photoId] : [];
  for (const id of selectedIds) if (id !== photoId && !ra.includes(id)) ra.push(id);
  return ra;
}

/** «Các ảnh khác trong nhóm lệch nhau ngay giữa chúng» — khác mọi giá trị thật của một trường. */
const LECH: unique symbol = Symbol('lech');

/**
 * Bộ đo «—» CÓ NHỚ, một bộ cho một store. Thanh hiện «—» khi giá trị ở `path` không cùng một số trên
 * mọi ảnh của nhóm. Phép so tách hai nửa:
 *   · «giá trị chung của các ảnh KHÁC» — chỉ đổi khi tham số của chúng đổi (lúc nhả tay, dán, ⌘Z),
 *     nên được nhớ theo đường; bảng nhớ xoá khi một ảnh khác đổi tham chiếu `params`;
 *   · giá trị của ảnh đang mở — đọc mỗi lần (một lần đọc lá).
 * Panel vẽ lại theo từng tick kéo; nhờ nửa đầu được nhớ, mỗi thanh chỉ tốn MỘT lần đọc lá mỗi lượt
 * vẽ, không phải một lần cho mỗi ảnh trong nhóm (40 ảnh × 60 thanh = 2 400 lần đọc mỗi tick).
 *
 * `mo` phải là tham số ĐÃ CHỐT của ảnh đang mở (trước cú kéo đang chạy — store truyền `dragBase`):
 * so trên tick kéo thì một thanh đang cùng số sẽ nhấp nháy «—» suốt lúc kéo (ảnh mở đã đổi, các ảnh
 * khác chỉ đổi lúc nhả).
 */
export function taoBoDoLech(): (mo: RetouchParams, khac: readonly RetouchParams[], path: string) => boolean {
  let khacDaNho: readonly RetouchParams[] = [];
  let mangDaSo: readonly RetouchParams[] | null = null;
  const chung = new Map<string, unknown>();
  return (mo, khac, path) => {
    if (khac.length === 0 || !laDuongDongLoat(path)) return false;
    /* So tham chiếu từng ảnh MỘT lần cho mỗi mảng `khac` (store dựng lại mảng khi `photos` đổi). */
    if (khac !== mangDaSo) {
      mangDaSo = khac;
      if (khac.length !== khacDaNho.length || khac.some((p, i) => p !== khacDaNho[i])) {
        khacDaNho = khac.slice();
        chung.clear();
      }
    }
    let c = chung.get(path);
    if (c === undefined && !chung.has(path)) {
      c = readParam(khac[0], path as ParamPath) as unknown;
      for (let i = 1; i < khac.length; i += 1) {
        if (!giong(readParam(khac[i], path as ParamPath), c)) {
          c = LECH;
          break;
        }
      }
      chung.set(path, c);
    }
    return c === LECH || !giong(readParam(mo, path as ParamPath), c);
  };
}
