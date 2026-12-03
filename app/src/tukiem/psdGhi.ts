/**
 * BỘ GHI PSD TỔNG HỢP — CHỈ CHO GATE/BÀN ĐO của HM-RT-36 (không vào app). Dựng file `.psd` nhỏ theo đặc tả
 * «Adobe Photoshop File Formats Specification» (đầu file · tài nguyên · bản ghi lớp · thông tin bổ sung · dữ
 * liệu kênh · ảnh ghép), cùng khuôn `CompositorTests/PSDFixture.swift` (MIT) — viết lại theo cách SKY, thêm
 * mọi thứ gate cần: nén 0/1/2/3, thư mục lồng, mặt nạ, clipping, khoá, chữ (`TySh`), hiệu ứng (`lfx2`), lớp tô
 * màu (`SoCo`) + đường vector (`vmsk`), tên Mac Roman (không `luni`), chế độ xám, ảnh ghép.
 *
 * Đối chứng ĐỘC LẬP rằng bộ ghi này đúng đặc tả (không phải «đọc và ghi cùng sai một kiểu»): khối E của
 * `check:design:psd` cho `sips` (ImageIO của Apple) GHI một file thật để bộ đọc đọc — ảnh ghép phải đúng từng
 * điểm. Pillow (`PsdImagePlugin`) không làm đáp án được: nó bỏ lớp > 4 kênh rồi lệch tile, và `seek()` trên
 * file một lớp vẫn trả ảnh ghép.
 */

export interface MatNaGhi {
  hop: { x: number; y: number; w: number; h: number };
  xam: Uint8Array;
  macDinh?: number;
  tat?: boolean;
}

export interface LopGhi {
  ten: string;
  /** Hộp điểm ảnh; thiếu = lớp rỗng. */
  hop?: { x: number; y: number; w: number; h: number };
  /** RGBA thẳng `hop.w × hop.h` (xám: dùng kênh R). */
  rgba?: Uint8ClampedArray;
  hien?: boolean;
  doMo?: number;
  doDac?: number;
  hoa?: string;
  cat?: boolean;
  nen?: 0 | 1 | 2 | 3;
  matNa?: MatNaGhi;
  them?: Array<[string, Uint8Array]>;
  /** Không ghi `luni` — tên chỉ ở dạng Pascal Mac Roman. */
  chiPascal?: boolean;
  khongAlpha?: boolean;
  /** Thư mục: con dưới → trên. */
  nhom?: { con: LopGhi[]; dong?: boolean };
}

export interface TaiLieuGhi {
  rong: number;
  cao: number;
  lop?: LopGhi[];
  cheDo?: 'rgb' | 'xam';
  /** Ảnh ghép RGBA `rong × cao`. Thiếu = trắng đặc. */
  ghep?: Uint8ClampedArray;
  nenGhep?: 0 | 1;
  /** Ghi đè trường đầu file (để thử lỗi). */
  version?: number;
  doSau?: number;
  cheDoSo?: number;
  dpi?: number;
  /** Tên hồ sơ ICC (ghi một hồ sơ tối thiểu có thẻ `desc`). */
  icc?: string;
  /** Không ghi vùng lớp (file phẳng). */
  phang?: boolean;
  /** Ghi số lớp DƯƠNG (có lớp Background ⇒ kênh thứ tư của ảnh ghép không phải độ trong suốt). */
  soLopDuong?: boolean;
  /** Góc ánh sáng chung tài liệu (resource 1037, độ — mặc định không ghi = 120°). */
  gocSang?: number;
}

class Dem {
  private p: number[] = [];
  u8(v: number): this {
    this.p.push(v & 0xff);
    return this;
  }
  u16(v: number): this {
    return this.u8(v >> 8).u8(v);
  }
  i16(v: number): this {
    return this.u16(v & 0xffff);
  }
  u32(v: number): this {
    return this.u8(Math.floor(v / 0x1000000)).u8(v >> 16).u8(v >> 8).u8(v);
  }
  i32(v: number): this {
    return this.u32(v < 0 ? v + 0x100000000 : v);
  }
  chuoi(s: string): this {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i));
    return this;
  }
  lat(b: ArrayLike<number>): this {
    for (let i = 0; i < b.length; i++) this.p.push(b[i]);
    return this;
  }
  f64(v: number): this {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, v, false);
    return this.lat(b);
  }
  get dai(): number {
    return this.p.length;
  }
  ra(): Uint8Array {
    return Uint8Array.from(this.p);
  }
}

/* ── nén ── */

export function packBits(hang: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < hang.length) {
    let j = i;
    while (j + 1 < hang.length && hang[j + 1] === hang[i] && j - i < 127) j++;
    if (j > i) {
      out.push(257 - (j - i + 1), hang[i]);
      i = j + 1;
      continue;
    }
    let k = i;
    while (k < hang.length && k - i < 128 && !(k + 1 < hang.length && hang[k + 1] === hang[k])) k++;
    if (k === i) k = i + 1;
    out.push(k - i - 1);
    for (let m = i; m < k; m++) out.push(hang[m]);
    i = k;
  }
  return Uint8Array.from(out);
}

async function zlib(b: Uint8Array): Promise<Uint8Array> {
  const vao = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(b.slice());
      c.close();
    },
  });
  return new Uint8Array(await new Response(vao.pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}

async function maKenh(mat: Uint8Array, w: number, h: number, nen: 0 | 1 | 2 | 3): Promise<Uint8Array> {
  const d = new Dem().u16(nen);
  if (nen === 0) return d.lat(mat).ra();
  if (nen === 1) {
    const hang: Uint8Array[] = [];
    for (let r = 0; r < h; r++) hang.push(packBits(mat.subarray(r * w, (r + 1) * w)));
    for (const x of hang) d.u16(x.length);
    for (const x of hang) d.lat(x);
    return d.ra();
  }
  let du = mat;
  if (nen === 3) {
    du = mat.slice();
    for (let r = 0; r < h; r++) for (let x = w - 1; x >= 1; x--) du[r * w + x] = (mat[r * w + x] - mat[r * w + x - 1]) & 0xff;
  }
  return d.lat(await zlib(du)).ra();
}

/* ── khối thông tin bổ sung ── */

export function khoiLuni(ten: string): Uint8Array {
  const d = new Dem().u32(ten.length);
  for (let i = 0; i < ten.length; i++) d.u16(ten.charCodeAt(i));
  if (d.dai % 4) d.u16(0);
  return d.ra();
}

function tenMoTa(d: Dem): void {
  d.u32(1).u16(0);
}
function khoaMoTa(d: Dem, k: string): void {
  if (k.length === 4) d.u32(0).chuoi(k);
  else d.u32(k.length).chuoi(k);
}

/** `TySh` tối thiểu: phiên bản, ma trận, bộ mô tả chữ có `Txt `. */
export function khoiTySh(chu: string): Uint8Array {
  const d = new Dem().u16(1);
  for (const v of [1, 0, 0, 1, 0, 0]) d.f64(v);
  d.u16(50).u32(16);
  tenMoTa(d);
  khoaMoTa(d, 'TxLr');
  d.u32(1);
  khoaMoTa(d, 'Txt ');
  d.chuoi('TEXT').u32(chu.length + 1);
  for (let i = 0; i < chu.length; i++) d.u16(chu.charCodeAt(i));
  d.u16(0);
  return d.ra();
}

/** `lfx2` với các hiệu ứng `[khoá, bật]` + công tắc tổng. */
export function khoiLfx2(hieuUng: Array<[string, boolean]>, tong = true): Uint8Array {
  const d = new Dem().u32(0).u32(16);
  tenMoTa(d);
  khoaMoTa(d, 'null');
  d.u32(1 + hieuUng.length);
  khoaMoTa(d, 'masterFXSwitch');
  d.chuoi('bool').u8(tong ? 1 : 0);
  for (const [k, bat] of hieuUng) {
    khoaMoTa(d, k);
    d.chuoi('Objc');
    tenMoTa(d);
    khoaMoTa(d, k);
    d.u32(1);
    khoaMoTa(d, 'enab');
    d.chuoi('bool').u8(bat ? 1 : 0);
  }
  return d.ra();
}

/** `lfx2` với tham số chi tiết (để thử giữ hiệu ứng lớp sống sang tab Thiết kế). */
export interface HieuUngChiTietGhi {
  khoa: string;
  bat?: boolean;
  mau?: [number, number, number];
  opct?: number;
  goc?: number;
  dungGocChung?: boolean;
  khoangCach?: number;
  blur?: number;
  size?: number;
  viTri?: 'OutF' | 'InsF' | 'CtrF';
  kieuTo?: 'SClr' | 'GrFl' | 'Ptrn';
  srgR?: number;
  hglO?: number;
  sdwO?: number;
}

export function khoiLfx2ChiTiet(ds: HieuUngChiTietGhi[], tong = true): Uint8Array {
  const d = new Dem().u32(0).u32(16);
  tenMoTa(d);
  khoaMoTa(d, 'null');
  d.u32(1 + ds.length);
  khoaMoTa(d, 'masterFXSwitch');
  d.chuoi('bool').u8(tong ? 1 : 0);
  for (const h of ds) {
    khoaMoTa(d, h.khoa);
    d.chuoi('Objc');
    tenMoTa(d);
    khoaMoTa(d, h.khoa);
    const items: Array<() => void> = [];
    items.push(() => {
      khoaMoTa(d, 'enab');
      d.chuoi('bool').u8(h.bat === false ? 0 : 1);
    });
    if (h.mau) {
      const [r, g, b] = h.mau;
      items.push(() => {
        khoaMoTa(d, 'Clr ');
        d.chuoi('Objc');
        tenMoTa(d);
        khoaMoTa(d, 'RGBC');
        d.u32(3);
        khoaMoTa(d, 'Rd  ');
        d.chuoi('doub').f64(r);
        khoaMoTa(d, 'Grn ');
        d.chuoi('doub').f64(g);
        khoaMoTa(d, 'Bl  ');
        d.chuoi('doub').f64(b);
      });
    }
    if (h.opct !== undefined) {
      const v = h.opct;
      items.push(() => {
        khoaMoTa(d, 'Opct');
        d.chuoi('UntF').chuoi('#Prc').f64(v);
      });
    }
    if (h.dungGocChung !== undefined) {
      const v = h.dungGocChung;
      items.push(() => {
        khoaMoTa(d, 'uglg');
        d.chuoi('bool').u8(v ? 1 : 0);
      });
    }
    if (h.goc !== undefined) {
      const v = h.goc;
      items.push(() => {
        khoaMoTa(d, 'lagl');
        d.chuoi('UntF').chuoi('#Ang').f64(v);
      });
    }
    if (h.khoangCach !== undefined) {
      const v = h.khoangCach;
      items.push(() => {
        khoaMoTa(d, 'Dstn');
        d.chuoi('UntF').chuoi('#Pxl').f64(v);
      });
    }
    if (h.blur !== undefined) {
      const v = h.blur;
      items.push(() => {
        khoaMoTa(d, 'blur');
        d.chuoi('UntF').chuoi('#Pxl').f64(v);
      });
    }
    if (h.size !== undefined) {
      const v = h.size;
      items.push(() => {
        khoaMoTa(d, 'Sz  ');
        d.chuoi('UntF').chuoi('#Pxl').f64(v);
      });
    }
    if (h.viTri) {
      const v = h.viTri;
      items.push(() => {
        khoaMoTa(d, 'Styl');
        d.chuoi('enum');
        khoaMoTa(d, 'FStl');
        khoaMoTa(d, v);
      });
    }
    if (h.kieuTo) {
      const v = h.kieuTo;
      items.push(() => {
        khoaMoTa(d, 'PntT');
        d.chuoi('enum');
        khoaMoTa(d, 'FrFl');
        khoaMoTa(d, v);
      });
    }
    if (h.srgR !== undefined) {
      const v = h.srgR;
      items.push(() => {
        khoaMoTa(d, 'srgR');
        d.chuoi('UntF').chuoi('#Prc').f64(v);
      });
    }
    if (h.hglO !== undefined) {
      const v = h.hglO;
      items.push(() => {
        khoaMoTa(d, 'hglO');
        d.chuoi('UntF').chuoi('#Prc').f64(v);
      });
    }
    if (h.sdwO !== undefined) {
      const v = h.sdwO;
      items.push(() => {
        khoaMoTa(d, 'sdwO');
        d.chuoi('UntF').chuoi('#Prc').f64(v);
      });
    }
    d.u32(items.length);
    for (const fn of items) fn();
  }
  return d.ra();
}

/** `SoCo`: màu đặc RGB 0..255. */
export function khoiSoCo(r: number, g: number, b: number): Uint8Array {
  const d = new Dem().u32(16);
  tenMoTa(d);
  khoaMoTa(d, 'null');
  d.u32(1);
  khoaMoTa(d, 'Clr ');
  d.chuoi('Objc');
  tenMoTa(d);
  khoaMoTa(d, 'RGBC');
  d.u32(3);
  khoaMoTa(d, 'Rd  ');
  d.chuoi('doub').f64(r);
  khoaMoTa(d, 'Grn ');
  d.chuoi('doub').f64(g);
  khoaMoTa(d, 'Bl  ');
  d.chuoi('doub').f64(b);
  return d.ra();
}

/** `vstk` tối thiểu: viền bật/tắt. */
export function khoiVstk(bat: boolean): Uint8Array {
  const d = new Dem().u32(16);
  tenMoTa(d);
  khoaMoTa(d, 'strokeStyle');
  d.u32(1);
  khoaMoTa(d, 'strokeEnabled');
  d.chuoi('bool').u8(bat ? 1 : 0);
  return d.ra();
}

/** `vmsk`: các đường con (điểm neo px khung, tay nắm trùng neo = góc nhọn) — toạ độ 8.24 chuẩn hoá. */
export function khoiVmsk(duong: Array<{ kin?: boolean; diem: Array<{ x: number; y: number; vao?: { x: number; y: number }; ra?: { x: number; y: number } }> }>, rong: number, cao: number, co = 0): Uint8Array {
  const d = new Dem().u32(3).u32(co);
  d.u16(6);
  for (let i = 0; i < 24; i++) d.u8(0);
  const toaDo = (p: { x: number; y: number }): void => {
    d.i32(Math.round((p.y / cao) * 0x1000000)).i32(Math.round((p.x / rong) * 0x1000000));
  };
  for (const dc of duong) {
    const kin = dc.kin !== false;
    d.u16(kin ? 0 : 3).u16(dc.diem.length);
    for (let i = 0; i < 22; i++) d.u8(0);
    for (const p of dc.diem) {
      d.u16(kin ? 1 : 4);
      toaDo(p.vao ?? p);
      toaDo(p);
      toaDo(p.ra ?? p);
    }
  }
  return d.ra();
}

export function khoiLspf(tatCa: boolean, viTri: boolean, diemAnh: boolean): Uint8Array {
  return new Dem().u32((tatCa ? 0x80000000 : 0) + (viTri ? 4 : 0) + (diemAnh ? 2 : 0)).ra();
}

function khoiThem(d: Dem, khoa: string, b: Uint8Array): void {
  d.chuoi('8BIM').chuoi(khoa).u32(b.length + (b.length % 2)).lat(b);
  if (b.length % 2) d.u8(0);
}

/* ── lớp ── */

interface BanGhiGhi {
  l: LopGhi;
  dauDong: boolean;
  laNhom: boolean;
  kenh: Array<{ id: number; b: Uint8Array }>;
}

async function chuanBi(l: LopGhi, xam: boolean): Promise<BanGhiGhi> {
  const kenh: Array<{ id: number; b: Uint8Array }> = [];
  const nen = l.nen ?? 1;
  if (l.hop && l.rgba && l.hop.w > 0 && l.hop.h > 0) {
    const { w, h } = l.hop;
    const n = w * h;
    const mat = (ch: number): Uint8Array => {
      const m = new Uint8Array(n);
      for (let i = 0; i < n; i++) m[i] = (l.rgba as Uint8ClampedArray)[4 * i + ch];
      return m;
    };
    if (!l.khongAlpha) kenh.push({ id: -1, b: await maKenh(mat(3), w, h, nen) });
    if (xam) kenh.push({ id: 0, b: await maKenh(mat(0), w, h, nen) });
    else for (let ch = 0; ch < 3; ch++) kenh.push({ id: ch, b: await maKenh(mat(ch), w, h, nen) });
  } else {
    for (const id of xam ? [-1, 0] : [-1, 0, 1, 2]) kenh.push({ id, b: new Uint8Array([0, 0]) });
  }
  if (l.matNa) kenh.push({ id: -2, b: await maKenh(l.matNa.xam, l.matNa.hop.w, l.matNa.hop.h, nen) });
  return { l, dauDong: false, laNhom: !!l.nhom, kenh };
}

function ghiBanGhi(d: Dem, g: BanGhiGhi): void {
  const l = g.l;
  const hop = g.laNhom || g.dauDong ? { x: 0, y: 0, w: 0, h: 0 } : (l.hop ?? { x: 0, y: 0, w: 0, h: 0 });
  d.i32(hop.y).i32(hop.x).i32(hop.y + hop.h).i32(hop.x + hop.w);
  d.u16(g.kenh.length);
  for (const k of g.kenh) d.i16(k.id).u32(k.b.length);
  d.chuoi('8BIM').chuoi(((g.laNhom ? (l.hoa ?? 'pass') : (l.hoa ?? 'norm')) + '    ').slice(0, 4));
  d.u8(l.doMo ?? 255).u8(l.cat ? 1 : 0).u8(l.hien === false ? 2 : 0).u8(0);
  const x = new Dem();
  if (l.matNa && !g.dauDong) {
    const m = l.matNa;
    x.u32(20).i32(m.hop.y).i32(m.hop.x).i32(m.hop.y + m.hop.h).i32(m.hop.x + m.hop.w).u8(m.macDinh ?? 0).u8(m.tat ? 2 : 0).u16(0);
  } else {
    x.u32(0);
  }
  x.u32(0);
  const ten = g.dauDong ? '</Layer group>' : l.ten;
  const pascal: number[] = [];
  for (const ch of ten) {
    const c = ch.charCodeAt(0);
    pascal.push(c < 128 ? c : MAC_ROMAN_NGUOC.get(c) ?? 63);
  }
  const p = pascal.slice(0, 255);
  x.u8(p.length).lat(p);
  const pad = (4 - ((p.length + 1) % 4)) % 4;
  for (let i = 0; i < pad; i++) x.u8(0);
  if (!l.chiPascal || g.dauDong) khoiThem(x, 'luni', khoiLuni(ten));
  if (g.laNhom || g.dauDong) {
    const s = new Dem().u32(g.dauDong ? 3 : l.nhom?.dong ? 2 : 1);
    if (!g.dauDong) s.chuoi('8BIM').chuoi(((l.hoa ?? 'pass') + '    ').slice(0, 4));
    khoiThem(x, 'lsct', s.ra());
  }
  if (l.doDac !== undefined && !g.dauDong) khoiThem(x, 'iOpa', Uint8Array.from([l.doDac, 0, 0, 0]));
  if (!g.dauDong) for (const [k, b] of l.them ?? []) khoiThem(x, k, b);
  d.u32(x.dai).lat(x.ra());
}

/** Mac Roman ngược cho vài ký tự Latin có dấu (gate tên Pascal). */
const MAC_ROMAN_NGUOC = new Map<number, number>([
  [0xe9, 0x8e], // é
  [0xe8, 0x8f], // è
  [0xe0, 0x88], // à
  [0xf4, 0x99], // ô
  [0xe7, 0x8d], // ç
]);

async function trai(ds: readonly LopGhi[], xam: boolean, ra: BanGhiGhi[]): Promise<void> {
  for (const l of ds) {
    if (l.nhom) {
      ra.push({ l, dauDong: true, laNhom: false, kenh: (xam ? [-1, 0] : [-1, 0, 1, 2]).map((id) => ({ id, b: new Uint8Array([0, 0]) })) });
      await trai(l.nhom.con, xam, ra);
      const g = await chuanBi({ ...l, hop: undefined, rgba: undefined }, xam);
      ra.push(g);
    } else {
      ra.push(await chuanBi(l, xam));
    }
  }
}

function hoSoIcc(ten: string): Uint8Array {
  const moTa = new Dem().chuoi('desc').u32(0).u32(ten.length + 1).chuoi(ten).u8(0);
  while (moTa.dai % 4) moTa.u8(0);
  const md = moTa.ra();
  const d = new Dem().u32(132 + 12 + md.length);
  while (d.dai < 128) d.u8(0);
  d.u32(1).chuoi('desc').u32(144).u32(md.length).lat(md);
  return d.ra();
}

export async function ghiPsd(o: TaiLieuGhi): Promise<Uint8Array> {
  const xam = o.cheDo === 'xam';
  const soKenh = xam ? 2 : 4;
  const d = new Dem().chuoi('8BPS').u16(o.version ?? 1);
  for (let i = 0; i < 6; i++) d.u8(0);
  d.u16(soKenh).u32(o.cao).u32(o.rong).u16(o.doSau ?? 8).u16(o.cheDoSo ?? (xam ? 1 : 3));
  d.u32(0);
  const tn = new Dem();
  tn.chuoi('8BIM').u16(1005).u16(0).u32(16).u32(Math.round((o.dpi ?? 300) * 65536)).u16(1).u16(1).u32(Math.round((o.dpi ?? 300) * 65536)).u16(1).u16(1);
  if (o.gocSang !== undefined) {
    tn.chuoi('8BIM').u16(1037).u16(0).u32(4).i32(o.gocSang);
  }
  if (o.icc) {
    const p = hoSoIcc(o.icc);
    tn.chuoi('8BIM').u16(1039).u16(0).u32(p.length).lat(p);
    if (p.length % 2) tn.u8(0);
  }
  d.u32(tn.dai).lat(tn.ra());

  if (o.phang) {
    d.u32(0);
  } else {
    const ban: BanGhiGhi[] = [];
    await trai(o.lop ?? [], xam, ban);
    /* Số lớp ÂM = kênh alpha đầu của ảnh ghép là độ trong suốt (Photoshop ghi thế khi tài liệu không có lớp
       Background) — `soLopDuong` ghi số dương để thử nhánh «kênh thứ tư là vùng chọn lưu». */
    const tt = new Dem().i16(o.soLopDuong ? ban.length : -ban.length);
    for (const g of ban) ghiBanGhi(tt, g);
    for (const g of ban) for (const k of g.kenh) tt.lat(k.b);
    if (tt.dai % 2) tt.u8(0);
    const vung = new Dem().u32(tt.dai).lat(tt.ra()).u32(0);
    d.u32(vung.dai).lat(vung.ra());
  }

  /* Ảnh ghép */
  const n = o.rong * o.cao;
  const mat: Uint8Array[] = [];
  for (let ch = 0; ch < soKenh; ch++) {
    const m = new Uint8Array(n);
    const srcCh = xam ? (ch === 0 ? 0 : 3) : ch;
    for (let i = 0; i < n; i++) m[i] = o.ghep ? o.ghep[4 * i + srcCh] : 255;
    mat.push(m);
  }
  if ((o.nenGhep ?? 1) === 0) {
    d.u16(0);
    for (const m of mat) d.lat(m);
  } else {
    d.u16(1);
    const hang: Uint8Array[] = [];
    for (const m of mat) for (let r = 0; r < o.cao; r++) hang.push(packBits(m.subarray(r * o.rong, (r + 1) * o.rong)));
    for (const x of hang) d.u16(x.length);
    for (const x of hang) d.lat(x);
  }
  return d.ra();
}

/** RGBA đặc một màu. */
export function dac(w: number, h: number, r: number, g: number, b: number, a = 255): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    out[4 * i] = r;
    out[4 * i + 1] = g;
    out[4 * i + 2] = b;
    out[4 * i + 3] = a;
  }
  return out;
}

/** RGBA dốc màu tất định (R theo x, G theo y, B hằng, A theo công thức) — kiểm giải nén từng byte. */
export function doc(w: number, h: number, seed = 1): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      out[i] = (x * 7 + seed * 13) & 0xff;
      out[i + 1] = (y * 5 + seed * 29) & 0xff;
      out[i + 2] = ((x ^ y) * 3 + seed) & 0xff;
      out[i + 3] = x % 9 === 0 ? 0 : 128 + ((x + y + seed) % 128);
    }
  }
  return out;
}
