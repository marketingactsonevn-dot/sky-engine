/**
 * CÂY LAYER CỦA TAB THIẾT KẾ — LAYER-PRO.
 *
 * ==============================================================================================
 * VÌ SAO CÓ FILE NÀY
 * ==============================================================================================
 * Boss cần bảng Layer «chuyên nghiệp như Photoshop» — thư mục lồng thư mục kéo-thả, mắt
 * của thư mục, khoá theo thư mục. Model của tab vẫn PHẲNG (`doc.layers` dưới→trên + `groupId` =
 * nhóm trực tiếp; xem khối NHÓM LAYER trong `design.ts`), và nên giữ phẳng: hoán vị z-order,
 * distribute, chuỗi clipping, xuất file… đều đọc mảng phẳng và không cần biết cây tồn tại.
 *
 * Cây chỉ là một CÁCH NHÌN dựng lại từ mảng phẳng + `DesignGroup.parentId`. Mọi phép đổi cấu trúc
 * (gom, rã, kéo-thả vào/ra thư mục, nhích ⌘[ ⌘], nhân bản/xoá thư mục, gộp xuống) đi MỘT đường:
 *
 *     dungCay(doc) → sửa cây → apCay(doc, cay)
 *
 * `apCay` trải cây về mảng phẳng + ghi lại `groupId`/`parentId`, và dọn thư mục rỗng. Bất biến
 * «mọi layer của một cây con nằm LIỀN KỀ» vì thế đúng THEO CẤU TRÚC (trải một cây thì không thể
 * ra một khối bị chẻ), không phải theo lời hứa của từng hàm — đúng bài «có mấy vật cùng mang sự
 * thật này»: mảng phẳng là sự thật duy nhất, cây là hình chiếu.
 *
 * Bản cũ `nudgeLayer` hoán vị PHẲNG với hàng xóm: nhích thành viên ở mép nhóm ra ngoài là chẻ đôi
 * khối nhóm (nhóm vẽ thành hai mảnh, Layer Manager gom sai). Gate `check:design:layerpro` giữ
 * bản sao hành vi cũ làm đối chứng đỏ cho đúng ca ấy.
 *
 * DOC KHÔNG NHÓM (mọi doc trước LAYER-PRO không lồng): `apCay(doc, dungCay(doc))` trả NGUYÊN
 * THAM CHIẾU doc — IDENTITY, canh bằng gate.
 *
 * File THUẦN: không React, không store, không Fabric.
 */
import { fillOf, groupsOf, nextGroupId, nextLayerId, type DesignDoc, type DesignGroup, type DesignLayer, type PaintLayer } from './design';

/* ================================================================================================
 * KIỂU
 * ============================================================================================== */

export interface NutLop {
  loai: 'lop';
  id: string;
  layer: DesignLayer;
}

export interface NutNhom {
  loai: 'nhom';
  id: string;
  nhom: DesignGroup;
  /** Con theo thứ tự VẼ: dưới → trên (cùng chiều `doc.layers`). */
  con: NutCay[];
}

export type NutCay = NutLop | NutNhom;

/** Vị trí thả so với một hàng đang hiện: TRÊN nó (z cao hơn), DƯỚI nó, hay VÀO thư mục. */
export type ViTriTha = 'tren' | 'duoi' | 'vao';

export interface DichTha {
  loai: 'lop' | 'nhom';
  id: string;
  viTri: ViTriTha;
}

/** Thứ đang được kéo: layer lẻ và/hoặc thư mục nguyên khối. */
export interface KeoNut {
  lop: readonly string[];
  nhom: readonly string[];
}

/* ================================================================================================
 * TRA CỨU — nhóm cha, mắt, khoá (có cache theo tham chiếu doc: doc bất biến nên cache luôn đúng)
 * ============================================================================================== */

/** Nhóm cha đã làm sạch: trỏ vào nhóm không còn / trỏ chính mình / tạo vòng ⇒ gốc (null). */
function bangCha(groups: readonly DesignGroup[]): Map<string, string | null> {
  const ids = new Set(groups.map((g) => g.id));
  const cha = new Map<string, string | null>();
  for (const g of groups) {
    if (cha.has(g.id)) continue; // id trùng trong dữ liệu ngoài: bản đầu thắng
    const p = g.parentId ?? null;
    cha.set(g.id, p && p !== g.id && ids.has(p) ? p : null);
  }
  for (const id of cha.keys()) {
    const qua = new Set<string>([id]);
    for (let p = cha.get(id) ?? null; p; p = cha.get(p) ?? null) {
      if (qua.has(p)) {
        cha.set(id, null); // phá vòng tại chính nút đang xét
        break;
      }
      qua.add(p);
    }
  }
  return cha;
}

export interface TraCuuCay {
  /** Nhóm theo id (bản đầu nếu trùng). */
  nhom: ReadonlyMap<string, DesignGroup>;
  /** Nhóm cha đã làm sạch. */
  cha: ReadonlyMap<string, string | null>;
  /** Chuỗi nhóm TỔ TIÊN của một layer, từ nhóm trực tiếp lên gốc (rỗng nếu không thuộc nhóm). */
  toTien(layer: DesignLayer): DesignGroup[];
}

const cacheTraCuu = new WeakMap<DesignDoc, TraCuuCay>();

export function traCuuCay(doc: DesignDoc): TraCuuCay {
  const cu = cacheTraCuu.get(doc);
  if (cu) return cu;
  const groups = groupsOf(doc);
  const nhom = new Map<string, DesignGroup>();
  for (const g of groups) if (!nhom.has(g.id)) nhom.set(g.id, g);
  const cha = bangCha(groups);
  const tc: TraCuuCay = {
    nhom,
    cha,
    toTien(layer) {
      const out: DesignGroup[] = [];
      let g = layer.groupId && nhom.has(layer.groupId) ? layer.groupId : null;
      while (g) {
        out.push(nhom.get(g)!);
        g = cha.get(g) ?? null;
      }
      return out;
    },
  };
  cacheTraCuu.set(doc, tc);
  return tc;
}

/**
 * LAYER CÓ THẬT SỰ HIỆN KHÔNG — mắt của chính nó VÀ mắt của mọi thư mục tổ tiên. Đây là câu hỏi
 * DUY NHẤT mà khung xem, đường xuất, «doc có gì để xuất không» và hàng panel cùng hỏi.
 * Doc không nhóm: đúng `layer.visible` như trước.
 */
export function hienThat(doc: DesignDoc, layer: DesignLayer): boolean {
  if (!layer.visible) return false;
  if (!layer.groupId || !doc.groups?.length) return true;
  return traCuuCay(doc).toTien(layer).every((g) => g.visible !== false);
}

/** Một thư mục tổ tiên nào đang khoá. */
export function nhomKhoa(doc: DesignDoc, layer: DesignLayer): boolean {
  if (!layer.groupId || !doc.groups?.length) return false;
  return traCuuCay(doc).toTien(layer).some((g) => g.locked === true);
}

/** Khoá tất cả: ổ khoá của chính layer, hoặc thư mục tổ tiên khoá. */
export function khoaTatCa(doc: DesignDoc, layer: DesignLayer): boolean {
  return layer.locked || nhomKhoa(doc, layer);
}

/**
 * KHOÁ CỨNG VỊ TRÍ — không dời bằng BẤT KỲ đường nào, kể cả khi bị kéo THEO (cùng nhóm / nền cắt).
 * Tách khỏi `locked` cũ có chủ ý: ổ khoá cũ (từ 31/07) vẫn cho layer bị cắt đi theo nền của nó để
 * không trượt khỏi mặt nạ — đó là quyết định đã duyệt, giữ nguyên. Khoá vị trí mới thì cứng.
 */
export function khoaCung(doc: DesignDoc, layer: DesignLayer): boolean {
  return layer.lockPos === true || nhomKhoa(doc, layer);
}

/** Không cầm TRỰC TIẾP để dời được (mũi tên, canh, chia đều, tay nắm trên ảnh). */
export function khoaViTri(doc: DesignDoc, layer: DesignLayer): boolean {
  return khoaTatCa(doc, layer) || layer.lockPos === true;
}

/** Nội dung không sửa được (Properties, cọ, sửa chữ tại chỗ, gộp). */
export function khoaDiemAnh(doc: DesignDoc, layer: DesignLayer): boolean {
  return khoaTatCa(doc, layer) || layer.lockPx === true;
}

/* ================================================================================================
 * DỰNG CÂY ⇄ TRẢI PHẲNG
 * ============================================================================================== */

/**
 * Cây từ mảng phẳng. Thư mục đặt ở chỗ layer THẤP NHẤT trong cây con của nó xuất hiện — với
 * bất biến liền kề thì đó đúng là chỗ nó đang vẽ. Dữ liệu vi phạm bất biến (file ai đó tự sửa) thì
 * các mảnh bị gom về khối đầu: z-order được CHUẨN HOÁ thay vì để một thư mục có hai hàng.
 * Logo đứng ngoài cây (khu Brand Logo riêng, luôn vẽ trên cùng).
 */
export function dungCay(doc: DesignDoc): NutCay[] {
  const tc = traCuuCay(doc);
  const goc: NutCay[] = [];
  const nutNhom = new Map<string, NutNhom>();
  const damBao = (gid: string): NutNhom => {
    const co = nutNhom.get(gid);
    if (co) return co;
    const n: NutNhom = { loai: 'nhom', id: gid, nhom: tc.nhom.get(gid)!, con: [] };
    nutNhom.set(gid, n);
    const p = tc.cha.get(gid) ?? null;
    (p ? damBao(p).con : goc).push(n);
    return n;
  };
  for (const l of doc.layers) {
    if (l.kind === 'logo') continue;
    const gid = l.groupId && tc.nhom.has(l.groupId) ? l.groupId : null;
    (gid ? damBao(gid).con : goc).push({ loai: 'lop', id: l.id, layer: l });
  }
  return goc;
}

/** Dấu giữ chỗ khi chèn: đặt trước, nhặt sau, thay sau cùng — chỗ chèn không trôi theo phép nhặt. */
const GIU_CHO: NutLop = { loai: 'lop', id: '\u0000giu-cho', layer: null as unknown as DesignLayer };

/** Số layer trong cây con. */
export function demLop(n: NutCay): number {
  if (n === GIU_CHO) return 0;
  if (n.loai === 'lop') return 1;
  let k = 0;
  for (const c of n.con) k += demLop(c);
  return k;
}

/** Mọi layer trong cây con, dưới → trên. */
export function lopCuaNut(n: NutCay, out: DesignLayer[] = []): DesignLayer[] {
  if (n === GIU_CHO) return out;
  if (n.loai === 'lop') out.push(n.layer);
  else for (const c of n.con) lopCuaNut(c, out);
  return out;
}

/** Bỏ thư mục không còn layer nào trong cây con (tại chỗ). Thư mục một layer vẫn là thư mục — như Photoshop. */
function tiaRong(ds: NutCay[]): void {
  for (let i = ds.length - 1; i >= 0; i -= 1) {
    const n = ds[i];
    if (n.loai !== 'nhom') continue;
    tiaRong(n.con);
    if (n.con.length === 0) ds.splice(i, 1);
  }
}

function giongNhau<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Trải cây về doc: thứ tự layer = thứ tự duyệt cây; `groupId` = thư mục trực tiếp; `parentId` =
 * thư mục cha. Chỉ dựng object MỚI cho layer/nhóm thật sự đổi; không gì đổi ⇒ trả nguyên doc.
 */
export function apCay(doc: DesignDoc, cay: NutCay[], nhomMoi: readonly DesignGroup[] = []): DesignDoc {
  tiaRong(cay);
  const lop: DesignLayer[] = [];
  const nhomRa = new Map<string, DesignGroup>();
  const di = (ds: readonly NutCay[], cha: string | null): void => {
    for (const n of ds) {
      if (n.loai === 'lop') {
        const l = n.layer;
        lop.push((l.groupId ?? null) === cha ? l : { ...l, groupId: cha });
      } else {
        const g = n.nhom;
        nhomRa.set(g.id, (g.parentId ?? null) === cha ? g : { ...g, parentId: cha });
        di(n.con, g.id);
      }
    }
  };
  di(cay, null);
  for (const l of doc.layers) if (l.kind === 'logo') lop.push(l);

  const cu = groupsOf(doc);
  const daCo = new Set<string>();
  const groups: DesignGroup[] = [];
  for (const g of cu) {
    const moi = nhomRa.get(g.id);
    if (moi && !daCo.has(g.id)) {
      groups.push(moi);
      daCo.add(g.id);
    }
  }
  for (const g of [...nhomMoi, ...nhomRa.values()]) {
    const moi = nhomRa.get(g.id);
    if (moi && !daCo.has(g.id)) {
      groups.push(moi);
      daCo.add(g.id);
    }
  }
  const lopGiong = giongNhau(lop, doc.layers);
  const nhomGiong = giongNhau(groups, cu);
  if (lopGiong && nhomGiong) return doc;
  const next: DesignDoc = { ...doc, layers: lopGiong ? doc.layers : lop };
  if (!nhomGiong) {
    if (groups.length || doc.groups !== undefined) next.groups = groups;
  }
  return next;
}

/* ================================================================================================
 * TÌM · NHẶT · CHÈN
 * ============================================================================================== */

interface ChoNut {
  ds: NutCay[];
  i: number;
  nut: NutCay;
  cha: NutNhom | null;
}

function timNut(cay: NutCay[], loai: 'lop' | 'nhom', id: string, cha: NutNhom | null = null): ChoNut | null {
  for (let i = 0; i < cay.length; i += 1) {
    const n = cay[i];
    if (n.loai === loai && n.id === id) return { ds: cay, i, nut: n, cha };
    if (n.loai === 'nhom') {
      const r = timNut(n.con, loai, id, n);
      if (r) return r;
    }
  }
  return null;
}

/** Nút có nằm trong cây con của thư mục `gid` (hoặc chính nó) không. */
function nutTrongNhom(cay: NutCay[], gid: string, loai: 'lop' | 'nhom', id: string): boolean {
  const g = timNut(cay, 'nhom', gid);
  if (!g) return false;
  if (loai === 'nhom' && id === gid) return true;
  return timNut([g.nut], loai, id) !== null;
}

function thayGiuCho(cay: NutCay[], bang: readonly NutCay[]): boolean {
  for (let i = 0; i < cay.length; i += 1) {
    const n = cay[i];
    if (n === GIU_CHO) {
      cay.splice(i, 1, ...bang);
      return true;
    }
    if (n.loai === 'nhom' && thayGiuCho(n.con, bang)) return true;
  }
  return false;
}

/**
 * Nhặt khỏi cây mọi nút thoả `chon` — theo thứ tự vẽ. Một thư mục được nhặt NGUYÊN KHỐI khi
 * `nguyenKhoi(nhom)` đúng; không thì đi vào trong nó nhặt từng phần.
 */
function nhat(
  ds: NutCay[],
  chonLop: (l: DesignLayer) => boolean,
  nguyenKhoi: (n: NutNhom) => boolean,
  out: NutCay[] = [],
): NutCay[] {
  for (let i = 0; i < ds.length; ) {
    const n = ds[i];
    if (n === GIU_CHO) {
      i += 1;
      continue;
    }
    if (n.loai === 'lop') {
      if (chonLop(n.layer)) {
        out.push(n);
        ds.splice(i, 1);
        continue;
      }
    } else if (nguyenKhoi(n)) {
      out.push(n);
      ds.splice(i, 1);
      continue;
    } else {
      nhat(n.con, chonLop, nguyenKhoi, out);
    }
    i += 1;
  }
  return out;
}

/* ================================================================================================
 * PHÉP ĐỔI CẤU TRÚC — doc → doc, không gì đổi thì trả nguyên doc
 * ============================================================================================== */

/**
 * GOM các layer đang chọn thành MỘT thư mục (⌘G) — đúng Photoshop:
 *   · thư mục mới nằm trong thư mục CHUNG sâu nhất của lựa chọn, ngay chỗ layer chọn TRÊN CÙNG;
 *   · một thư mục con mà cả cây con đều đang chọn thì vào NGUYÊN KHỐI (giữ cấu trúc bên trong);
 *   · layer chọn lẻ trong một thư mục con khác thì được rút ra (thư mục kia còn lại phần chưa chọn).
 * Một layer cũng gom được (thư mục một layer là thư mục thật, như Photoshop).
 */
export function gomNhom(doc: DesignDoc, ids: readonly string[], ten: string): { doc: DesignDoc; gid: string } | null {
  const cay = dungCay(doc);
  const chon = new Set(ids);
  const lopChon = doc.layers.filter((l) => l.kind !== 'logo' && chon.has(l.id));
  if (!lopChon.length) return null;

  // Đường thư mục (gốc → lá) của từng layer chọn ⇒ thư mục chung sâu nhất.
  const tc = traCuuCay(doc);
  const duong = lopChon.map((l) => tc.toTien(l).map((g) => g.id).reverse());
  let chung = duong[0];
  for (const d of duong.slice(1)) {
    let k = 0;
    while (k < chung.length && k < d.length && chung[k] === d[k]) k += 1;
    chung = chung.slice(0, k);
  }
  const lca = chung.length ? chung[chung.length - 1] : null;
  const dsLca = lca ? (timNut(cay, 'nhom', lca)!.nut as NutNhom).con : cay;

  // Con của LCA chứa layer chọn TRÊN CÙNG ⇒ thư mục mới đứng ngay trên con đó.
  const tren = lopChon[lopChon.length - 1];
  let iTren = -1;
  for (let i = 0; i < dsLca.length; i += 1) {
    const n = dsLca[i];
    if ((n.loai === 'lop' && n.id === tren.id) || (n.loai === 'nhom' && timNut([n], 'lop', tren.id))) iTren = i;
  }
  if (iTren < 0) return null;
  dsLca.splice(iTren + 1, 0, GIU_CHO);

  /* Thư mục trên ĐƯỜNG tới thư mục chung (kể cả chính nó) KHÔNG bao giờ được nhặt nguyên khối:
     dấu giữ chỗ đang nằm trong nó — nhặt nó là nhặt luôn chỗ chèn, thư mục mới không còn chỗ về và
     cả cụm biến mất (fuzz của gate bắt đúng ca: chọn layer duy nhất của một thư mục rồi ⌘G). Chọn
     trọn thư mục chung thì thư mục mới nằm TRONG nó — như Photoshop. */
  const tuyen = new Set(chung);
  const nguyenKhoi = (n: NutNhom): boolean => !tuyen.has(n.id) && lopCuaNut(n).every((l) => chon.has(l.id));
  const nut = nhat(cay, (l) => chon.has(l.id), nguyenKhoi);
  const gid = nextGroupId();
  const nhom: DesignGroup = { id: gid, name: ten, collapsed: false };
  thayGiuCho(cay, [{ loai: 'nhom', id: gid, nhom, con: nut }]);
  return { doc: apCay(doc, cay, [nhom]), gid };
}

/** RÃ thư mục (⌘⇧G) — con của nó lên đúng chỗ nó đứng, trong thư mục cha của nó. Layer giữ nguyên. */
export function raNhom(doc: DesignDoc, gid: string): DesignDoc {
  const cay = dungCay(doc);
  const cho = timNut(cay, 'nhom', gid);
  if (!cho) {
    // Nhóm không có layer nào (dữ liệu cũ) — chỉ gỡ mục nhóm.
    const groups = groupsOf(doc);
    return groups.some((g) => g.id === gid) ? { ...doc, groups: groups.filter((g) => g.id !== gid) } : doc;
  }
  cho.ds.splice(cho.i, 1, ...(cho.nut as NutNhom).con);
  return apCay(doc, cay);
}

/**
 * KÉO-THẢ trong bảng Layer. `keo` = layer lẻ + thư mục nguyên khối (thứ tự vẽ giữ nguyên giữa
 * chúng); `dich` = hàng đích + TRÊN/DƯỚI/VÀO. Thả vào chính mình hay vào trong cây con của thứ
 * đang kéo ⇒ không đổi gì (trả nguyên doc) — kéo thư mục vào chính nó là phép vô nghĩa.
 */
export function diChuyen(doc: DesignDoc, keo: KeoNut, dich: DichTha): DesignDoc {
  const cay = dungCay(doc);
  const lop = new Set(keo.lop);
  const nhom = new Set(keo.nhom);
  if (dich.loai === 'lop' && lop.has(dich.id)) return doc;
  for (const g of nhom) if (nutTrongNhom(cay, g, dich.loai, dich.id)) return doc;
  const cho = timNut(cay, dich.loai, dich.id);
  if (!cho) return doc;
  if (dich.viTri === 'vao') {
    if (cho.nut.loai !== 'nhom') return doc;
    cho.nut.con.push(GIU_CHO); // thả VÀO thư mục = lên đầu thư mục (như Photoshop)
  } else {
    cho.ds.splice(dich.viTri === 'tren' ? cho.i + 1 : cho.i, 0, GIU_CHO);
  }
  const nut = nhat(cay, (l) => lop.has(l.id), (n) => nhom.has(n.id));
  if (!nut.length) return doc;
  thayGiuCho(cay, nut);
  return apCay(doc, cay);
}

/**
 * NHÍCH một bậc (⌘] lên · ⌘[ xuống) — kiểu Photoshop, trên CÂY chứ không trên mảng phẳng:
 *   · hàng xóm là layer ⇒ đổi chỗ;
 *   · hàng xóm là thư mục ⇒ chui VÀO thư mục ấy (vào đáy khi đi lên, lên đỉnh khi đi xuống);
 *   · đang ở mép thư mục ⇒ ra NGOÀI thư mục, đứng ngay trên/dưới nó.
 * Nhờ vậy không bao giờ chẻ đôi khối thư mục — lỗi của bản hoán vị phẳng cũ.
 */
export function nhich(doc: DesignDoc, id: string, dir: 1 | -1): DesignDoc {
  const cay = dungCay(doc);
  const cho = timNut(cay, 'lop', id);
  if (!cho) return doc;
  const { ds, i, nut } = cho;
  const j = i + dir;
  if (j >= 0 && j < ds.length) {
    const ben = ds[j];
    ds.splice(i, 1);
    if (ben.loai === 'nhom') {
      if (dir === 1) ben.con.unshift(nut);
      else ben.con.push(nut);
    } else {
      ds.splice(j, 0, nut);
    }
    return apCay(doc, cay);
  }
  if (!cho.cha) return doc; // mép của gốc — hết đường
  const chaCho = timNut(cay, 'nhom', cho.cha.id)!;
  ds.splice(i, 1);
  chaCho.ds.splice(dir === 1 ? chaCho.i + 1 : chaCho.i, 0, nut);
  return apCay(doc, cay);
}

/** Đưa lên ĐỈNH / xuống ĐÁY trong thư mục đang chứa nó (⌘⇧] · ⌘⇧[) — như Bring to Front của Photoshop. */
export function dayCung(doc: DesignDoc, id: string, dir: 1 | -1): DesignDoc {
  const cay = dungCay(doc);
  const cho = timNut(cay, 'lop', id);
  if (!cho) return doc;
  cho.ds.splice(cho.i, 1);
  if (dir === 1) cho.ds.push(cho.nut);
  else cho.ds.unshift(cho.nut);
  return apCay(doc, cay);
}

/** Id layer trong cây con của MỌI thư mục, một lượt dựng cây — cho bảng Layer (không dựng cây mỗi hàng). */
export function lopTheoNhom(doc: DesignDoc): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const di = (n: NutCay): string[] => {
    if (n.loai === 'lop') return [n.id];
    const ids = n.con.flatMap(di);
    out.set(n.id, ids);
    return ids;
  };
  for (const n of dungCay(doc)) di(n);
  return out;
}

/** Mọi layer trong cây con của thư mục (dưới → trên). */
export function lopTrongNhom(doc: DesignDoc, gid: string): DesignLayer[] {
  const cho = timNut(dungCay(doc), 'nhom', gid);
  return cho ? lopCuaNut(cho.nut) : [];
}

/**
 * NHÂN BẢN thư mục — sao sâu cây con với id MỚI (layer lẫn thư mục con), chèn ngay TRÊN bản gốc.
 * Trả thêm bảng id cũ → mới để người gọi mồi số đo / chọn bản sao.
 */
export function nhanBanNhom(doc: DesignDoc, gid: string, hauTo: string): { doc: DesignDoc; gid: string; idMoi: Map<string, string> } | null {
  const cay = dungCay(doc);
  const cho = timNut(cay, 'nhom', gid);
  if (!cho) return null;
  const idMoi = new Map<string, string>();
  const nhomMoi: DesignGroup[] = [];
  const sao = (n: NutCay, laGoc: boolean): NutCay => {
    if (n.loai === 'lop') {
      const l = structuredClone(n.layer);
      l.id = nextLayerId();
      idMoi.set(n.id, l.id);
      return { loai: 'lop', id: l.id, layer: l };
    }
    const g: DesignGroup = { ...n.nhom, id: nextGroupId(), name: laGoc ? `${n.nhom.name}${hauTo}` : n.nhom.name };
    idMoi.set(n.id, g.id);
    nhomMoi.push(g);
    return { loai: 'nhom', id: g.id, nhom: g, con: n.con.map((c) => sao(c, false)) };
  };
  const ban = sao(cho.nut, true);
  cho.ds.splice(cho.i + 1, 0, ban);
  return { doc: apCay(doc, cay, nhomMoi), gid: ban.id, idMoi };
}

/** XOÁ thư mục CÙNG mọi layer bên trong. Trả id layer đã đi để người gọi dọn số đo/lựa chọn. */
export function xoaNhom(doc: DesignDoc, gid: string): { doc: DesignDoc; daXoa: string[] } {
  const cay = dungCay(doc);
  const cho = timNut(cay, 'nhom', gid);
  if (!cho) return { doc, daXoa: [] };
  const daXoa = lopCuaNut(cho.nut).map((l) => l.id);
  cho.ds.splice(cho.i, 1);
  return { doc: apCay(doc, cay), daXoa };
}

/** Sau khi thêm/xoá layer bằng đường khác: dọn thư mục rỗng + chuẩn hoá liền kề. */
export function chuanHoa(doc: DesignDoc): DesignDoc {
  if (!doc.groups?.length) return doc;
  return apCay(doc, dungCay(doc));
}

/* ================================================================================================
 * GỘP XUỐNG
 * ============================================================================================== */

/** Layer ngay DƯỚI trong cùng thư mục — chỉ khi đó là một layer (Photoshop tắt Merge Down khi dưới là thư mục). */
export function lopDuoi(doc: DesignDoc, id: string): DesignLayer | null {
  const cho = timNut(dungCay(doc), 'lop', id);
  if (!cho || cho.i === 0) return null;
  const n = cho.ds[cho.i - 1];
  return n.loai === 'lop' ? n.layer : null;
}

/**
 * GỘP XUỐNG CÓ GIỮ ĐƯỢC HÌNH ĐANG THẤY KHÔNG — MỘT quyết định cho nút, mục menu chuột phải VÀ cửa store
 * `mergeDown` (R02, 24/09/2026): gọi bằng mã cũng an toàn đúng như bấm nút. `null` = gộp được; không thì
 * trả KHOÁ câu lý do (tiếng Anh, bản VI ở `i18n.retouch.ts` khối LAYER-PRO — người hiện tự dịch).
 *
 * Hợp đồng gộp (quyết định Boss 24/09, `lopRieng.gopRaster`): nung ĐÓNG GÓP THẬT của hai lớp — độ mờ, độ
 * đặc, hiệu ứng, mặt nạ, hoà trộn giữa hai lớp — thành một lớp thường, độ mờ 1. Hợp đồng ấy CHỈ giữ được hình
 * khi kết quả không còn phụ thuộc thứ gì NGOÀI hai lớp. Năm họ đo được là vỡ (bàn đo kiểm độc lập 24/09,
 * 16 ca) bị từ chối ở đây kèm một câu:
 *   · lớp ẩn: nung là lộ nó ra (hoặc nuốt mất nó) — bật mắt cả hai trước;
 *   · lớp dưới bị cắt mà lớp trên thì không: lớp gộp mang cờ cắt ⇒ phần lớp trên ngoài nền bị xén;
 *   · lớp ngay trên cặp này đang cắt theo nó (cặp là NỀN của một chuỗi cắt): gộp là đổi hình mặt nạ của cả chuỗi.
 *     Chỉ trường hợp cả hai đã nằm TRONG một chuỗi cắt (nền ở dưới cả hai) là nền không đổi;
 *   · hoà trộn khác Thường mà bên dưới còn lớp đang hiện: màu hoà với NỀN NGOÀI — nung vào nền trong suốt
 *     là mất phần ấy. Không có gì bên dưới thì hoà trộn giữa hai lớp nung được trọn.
 * Các ca cắt ĐƯỢC hỗ trợ: lớp trên cắt theo lớp dưới (nung đúng như đang cắt), và cả hai cùng trong một chuỗi
 * (nung lớp trên KHÔNG cắt, lớp gộp tự cắt theo nền chung). Khoá điểm ảnh / khoá tất cả / thư mục khoá và
 * «dưới là thư mục» giữ nguyên luật cũ.
 */
export function lyDoKhongGop(doc: DesignDoc, trenId: string): string | null {
  const tren = doc.layers.find((l) => l.id === trenId);
  const duoi = tren && tren.kind !== 'logo' ? lopDuoi(doc, trenId) : null;
  if (!tren || !duoi) return 'There is no layer directly below to merge into.';
  if (khoaDiemAnh(doc, tren) || khoaDiemAnh(doc, duoi)) return 'A locked layer cannot be merged — unlock it first.';
  if (!tren.visible || !duoi.visible) return 'Show both layers before merging — a hidden layer would change the result.';
  if (duoi.clipped && !tren.clipped) return 'The lower layer is clipped and the upper one is not — merging would clip the upper layer too.';
  const thuong = doc.layers.filter((l) => l.kind !== 'logo');
  const iTren = thuong.findIndex((l) => l.id === tren.id);
  if (thuong[iTren + 1]?.clipped && !(tren.clipped && duoi.clipped)) {
    return 'A clipped layer above uses these layers as its base — merging would change what it clips to.';
  }
  if (tren.blend !== 'normal' || duoi.blend !== 'normal') {
    const iDuoi = thuong.findIndex((l) => l.id === duoi.id);
    if (thuong.slice(0, iDuoi).some((l) => hienThat(doc, l))) {
      return 'A blend mode here mixes with the layers underneath — set it to Normal before merging.';
    }
  }
  return null;
}

/** Không có hiệu ứng lớp nào đang bật. */
function khongFx(l: DesignLayer): boolean {
  const fx = l.fx;
  return !fx.shadow.on && !fx.reflection.on && !fx.border.on && !(fx.glow?.on ?? false);
}

/**
 * GỘP VECTOR hai layer vẽ — không mất gì (nét vẫn là nét), chỉ khi kết quả TRÙNG PIXEL với hai
 * layer rời: cả hai đặc 100 %, hoà trộn thường, không hiệu ứng, layer trên không bị cắt và không
 * có nét TẨY (tẩy trên layer riêng chỉ khoét layer ấy; gộp vào là khoét luôn layer dưới).
 * Không đủ điều kiện ⇒ null, người gọi đi đường gộp raster.
 */
export function gopVeVector(tren: DesignLayer, duoi: DesignLayer): PaintLayer | null {
  if (tren.kind !== 'paint' || duoi.kind !== 'paint') return null;
  /* Mặt nạ lớp (HM-RT-29) là của RIÊNG một lớp: nối nét là mặt nạ lớp dưới phủ luôn nét lớp trên (hay mặt nạ lớp
     trên mất) ⇒ có mặt nạ thì đi đường nung raster, nơi mỗi mặt nạ nhân đúng lớp của nó (R04). */
  const tron = (l: PaintLayer) => l.opacity === 1 && fillOf(l) === 1 && l.blend === 'normal' && khongFx(l) && !l.mask;
  if (!tron(tren) || !tron(duoi)) return null;
  if (tren.clipped || tren.strokes.some((s) => s.mode === 'erase')) return null;
  return { ...duoi, strokes: [...duoi.strokes, ...tren.strokes] };
}

/** Thay cặp (trên, dưới) bằng layer đã gộp: đứng ĐÚNG chỗ layer dưới, cùng thư mục với nó. */
export function thayBangLopGop(doc: DesignDoc, trenId: string, duoiId: string, gop: DesignLayer): DesignDoc {
  const duoi = doc.layers.find((l) => l.id === duoiId);
  if (!duoi || !doc.layers.some((l) => l.id === trenId)) return doc;
  const moi: DesignLayer = { ...gop, groupId: duoi.groupId ?? null, clipped: duoi.clipped };
  const layers = doc.layers.filter((l) => l.id !== trenId).map((l) => (l.id === duoiId ? moi : l));
  return chuanHoa({ ...doc, layers });
}

/* ================================================================================================
 * HÀNG HIỂN THỊ CỦA BẢNG LAYER (trên → dưới, thụt theo độ sâu, lọc theo ô tìm)
 * ============================================================================================== */

export type HangCay =
  | {
      t: 'nhom';
      id: string;
      nhom: DesignGroup;
      sau: number;
      soLop: number;
      /** Thư mục tổ tiên đang TẮT mắt ⇒ hàng mờ đi (mắt riêng của hàng vẫn nói đúng cờ của nó). */
      anTheoCha: boolean;
      /** Đang MỞ trên màn hình (ô tìm đang gõ thì mở hết để thấy chỗ khớp). */
      mo: boolean;
    }
  | { t: 'lop'; layer: DesignLayer; sau: number; anTheoCha: boolean };

/** Bỏ dấu tiếng Việt + hạ chữ — «Tiêu đề» tìm được bằng «tieu de». */
export function chuanTim(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function dungHang(doc: DesignDoc, tim = ''): HangCay[] {
  const cay = dungCay(doc);
  const q = chuanTim(tim);
  const khop = (ten: string) => !q || chuanTim(ten).includes(q);
  const coKhop = (n: NutCay): boolean =>
    n.loai === 'lop' ? khop(n.layer.name) : khop(n.nhom.name) || n.con.some(coKhop);
  const out: HangCay[] = [];
  /* `loc` tắt khi một thư mục tổ tiên đã KHỚP tên: người ta tìm thư mục để thấy đồ bên trong,
     nên cây con của nó bày đủ, không lọc tiếp theo tên từng layer. */
  const di = (ds: readonly NutCay[], sau: number, an: boolean, loc: boolean): void => {
    for (let i = ds.length - 1; i >= 0; i -= 1) {
      const n = ds[i];
      if (loc && !coKhop(n)) continue;
      if (n.loai === 'lop') {
        out.push({ t: 'lop', layer: n.layer, sau, anTheoCha: an });
        continue;
      }
      const mo = q ? true : !n.nhom.collapsed;
      out.push({ t: 'nhom', id: n.id, nhom: n.nhom, sau, soLop: demLop(n), anTheoCha: an, mo });
      if (mo) di(n.con, sau + 1, an || n.nhom.visible === false, loc && !khop(n.nhom.name));
    }
  };
  di(cay, 0, false, q.length > 0);
  return out;
}
