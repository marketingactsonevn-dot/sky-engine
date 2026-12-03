/**
 * ĐỌC FILE PHOTOSHOP `.psd` (8-bit RGB / xám) — HM-RT-36, phần THUẦN (không canvas, không DOM).
 *
 * Việc của file: byte của một `.psd` ⇒ `TaiLieuPsd` — khổ, độ phân giải, hồ sơ màu nhúng, và DANH SÁCH BẢN
 * GHI LỚP theo đúng thứ tự file (dưới → trên, gồm cả thư mục). Điểm ảnh KHÔNG giải sẵn: mỗi bản ghi giữ chỗ
 * của kênh trong file và giải khi được hỏi (`giaiDiemAnh`/`giaiMatNa`) — một mẫu album 40 lớp × 12 MP mà giải
 * hết một lượt là 2 GB RGBA nằm cùng lúc; giải từng lớp rồi thả thì đỉnh bộ nhớ chỉ là MỘT lớp.
 * Ánh xạ sang lớp của tab Thiết kế + báo cáo chuyển đổi ở `psdSangDesign.ts`; bộ vẽ (PNG, đường vector) ở
 * `components/design/psdVe.ts`.
 *
 * PORT từ Compositor (MIT — khối giấy phép chép nguyên ở cuối docstring): `IO/PSD/PSDReader.swift` (đầu file,
 * tài nguyên ảnh, bản ghi lớp, thông tin lớp bổ sung, dựng thư mục từ dấu `lsct`), `PSDChannelCoder.swift`
 * (PackBits theo hàng), `PSDTypes.swift` (loại lớp, bảng khoá hoà trộn), `PSDVector.swift` (bản ghi đường
 * `vmsk`, màu `SoCo` — tìm khoá trong bộ mô tả bằng dò byte). Viết lại theo cách SKY, và đi xa hơn bản Swift ở
 * năm chỗ (đều do đặc tả của Adobe, không chép từ thư viện GPL nào):
 *   1. Nén ZIP (2) và ZIP có dự đoán (3) — Compositor từ chối; ở đây giải bằng `DecompressionStream('deflate')`
 *      có sẵn trong WebView/Node (không thêm thư viện).
 *   2. Ảnh GHÉP cuối file (Image Data) — file phẳng không có bản ghi lớp nào (lưu từ Xem trước/`sips`) vẫn mở
 *      được thành một lớp.
 *   3. Chế độ Xám 8-bit (kênh 0 = xám).
 *   4. Mặt nạ THẬT (`-3`) khi lớp có cả mặt nạ người dùng lẫn mặt nạ vector (đặc tả: «real user mask»).
 *   5. Nội dung chữ (`TySh` › `Txt `), hiệu ứng đang BẬT (`lfx2` › `enab`), khoá lớp (`lspf`), hồ sơ ICC (1039).
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Tham khảo Compositor (https://github.com/robbietilton/Compositor), giấy phép MIT:
 *
 * MIT License
 *
 * Copyright (c) 2026 Wonder Assembly LLC
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 */

/* ================================================================================================
 * KIỂU
 * ============================================================================================== */

/** Mã lỗi — `psdSangDesign`/UI dịch ra câu người đọc được (mỗi mã một lời khuyên riêng). */
export type MaLoiPsd = 'khongPhaiPsd' | 'psb' | 'cheDo' | 'doSau' | 'nen' | 'quaLon' | 'hong';

export class LoiPsd extends Error {
  readonly ma: MaLoiPsd;
  constructor(ma: MaLoiPsd, chiTiet = '') {
    super(`PSD: ${ma}${chiTiet ? ` — ${chiTiet}` : ''}`);
    this.ma = ma;
  }
}

/**
 * Loại lớp theo nghĩa CHUYỂN ĐỔI (không theo Photoshop): cái gì mất đi khi thành một lớp điểm ảnh của SKY.
 * `to` = lớp tô (màu đặc/gradient/hoạ tiết); `vector` = lớp tô có đường vector (hình Photoshop).
 */
export type LoaiLopPsd = 'raster' | 'nhom' | 'chinh' | 'chu' | 'thongminh' | 'to' | 'vector' | 'khac';

export interface HopPsd {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Một điểm neo của đường vector — toạ độ px KHUNG PSD (đã nhân khổ). */
export interface NutDuong {
  vao: { x: number; y: number };
  neo: { x: number; y: number };
  ra: { x: number; y: number };
}
export interface DuongCon {
  kin: boolean;
  nut: NutDuong[];
}
export interface MatNaVector {
  duong: DuongCon[];
  dao: boolean;
  tat: boolean;
}

export interface MatNaPsd {
  hop: HopPsd;
  /** Màu ngoài hộp mặt nạ (0 = ẩn, 255 = hiện). */
  macDinh: number;
  tat: boolean;
  lienKet: boolean;
}

export interface ThamSoBongPsd {
  mau: [number, number, number];
  /** 0..1 */
  doMo: number;
  /** Độ (quy ước Photoshop: 0 = phải, 90 = trên, 120 = trên-trái). */
  goc: number;
  /** px */
  khoangCach: number;
  /** px */
  nhoe: number;
}

export interface ThamSoQuangPsd {
  mau: [number, number, number];
  /** 0..1 */
  doMo: number;
  /** px */
  nhoe: number;
}

export interface ThamSoVienPsd {
  mau: [number, number, number];
  /** 0..1 */
  doMo: number;
  /** px */
  day: number;
  viTri: 'inside' | 'center' | 'outside';
}

export interface ThamSoPhuMauPsd {
  mau: [number, number, number];
  /** 0..1 */
  doMo: number;
}

export interface ThamSoVatNoiPsd {
  /** px */
  co: number;
  /** Độ (quy ước Photoshop). */
  goc: number;
  /** 0..1 */
  doSau: number;
}

/**
 * Tham số chi tiết của các hiệu ứng lớp đọc được từ `lfx2`/`lmfx` và ánh xạ sang `LayerEffects` của SKY.
 * `daChuyen` liệt kê khoá hiệu ứng (`DrSh`, `FrFX`…) đã chuyển ĐỦ (phần còn lại trong `hieuUng` mới vào báo cáo bỏ).
 */
export interface ThamSoHieuUngPsd {
  bongDo?: ThamSoBongPsd;
  quangNgoai?: ThamSoQuangPsd;
  vien?: ThamSoVienPsd;
  bongTrong?: ThamSoBongPsd;
  phuMau?: ThamSoPhuMauPsd;
  vatNoi?: ThamSoVatNoiPsd;
  daChuyen: string[];
}

export interface BanGhiPsd {
  /** Thứ tự trong file (dưới → trên, kể cả dấu thư mục) — khoá ổn định cho báo cáo/gate. */
  stt: number;
  ten: string;
  /** Dấu ĐÓNG thư mục (`lsct` = 3, «</Layer group>») — không phải một lớp. */
  laDauDong: boolean;
  laNhom: boolean;
  /** Thư mục đang đóng trong bảng Layers của Photoshop (`lsct` = 2). */
  nhomDong: boolean;
  hien: boolean;
  /** 0..255 */
  doMo: number;
  /** 0..255 — «Fill» (`iOpa`). */
  doDac: number;
  /** Khoá hoà trộn 4 ký tự (`norm`, `mul `, `pass`…). Thư mục: đọc từ `lsct` nếu có. */
  hoa: string;
  /** Cắt theo lớp dưới (clipping mask). */
  cat: boolean;
  hop: HopPsd;
  loai: LoaiLopPsd;
  khoa: { tatCa: boolean; viTri: boolean; diemAnh: boolean };
  /** Có mặt nạ điểm ảnh (người dùng) — giải bằng `giaiMatNa`. */
  matNa: MatNaPsd | null;
  matNaVector: MatNaVector | null;
  /** Nội dung chữ (lớp chữ) — `\r` của Photoshop đã đổi thành `\n`. */
  chu?: string;
  /** Màu của lớp tô màu đặc (`SoCo`), 0..255. */
  mauTo?: [number, number, number];
  /** Lớp tô là gradient (`GdFl`) / hoạ tiết (`PtFl`). */
  kieuTo?: 'mau' | 'gradient' | 'hoatiet';
  /** Viền của hình vector đang bật (`vstk` › strokeEnabled). */
  vienVector?: boolean;
  /** Khoá hiệu ứng lớp ĐANG BẬT (`DrSh`, `FrFX`…) — rỗng khi không có hoặc công tắc tổng tắt. */
  hieuUng: string[];
  /** Tham số hiệu ứng đọc được từ bộ mô tả `lfx2`/`lmfx` để giữ sống sang tab Thiết kế. */
  thamSoHieuUng?: ThamSoHieuUngPsd;
  /** Khoá chỉnh màu (lớp chỉnh) — `levl`, `curv`… */
  khoaChinh?: string;
  /** Lớp có điểm ảnh thật trong file (hộp > 0 và có kênh màu). */
  coDiemAnh: boolean;
  /** Mọi khoá thông tin bổ sung đã gặp — cho gate/báo cáo gỡ lỗi. */
  khoaThem: string[];
  /** @internal chỗ kênh trong file. */
  _kenh: KenhPsd[];
}

/** @internal */
export interface KenhPsd {
  id: number;
  batDau: number;
  dai: number;
}

export interface TaiLieuPsd {
  rong: number;
  cao: number;
  dpi: number;
  cheDo: 'rgb' | 'xam';
  /** Tên hồ sơ màu nhúng (ICC `desc`), nếu có. */
  icc?: string;
  lop: BanGhiPsd[];
  /** File có vùng thông tin lớp (dù rỗng). Không có ⇒ file phẳng — dùng ảnh ghép. */
  coVungLop: boolean;
  /** @internal */
  _bytes: Uint8Array;
  /** @internal vị trí phần ảnh ghép (Image Data) cuối file. */
  _ghep: number;
  /** @internal số kênh ghép. */
  _soKenh: number;
  /**
   * @internal kênh thứ tư (xám: thứ hai) của ảnh ghép là ĐỘ TRONG SUỐT. Đặc tả: số lớp ÂM ⇔ «kênh alpha đầu tiên
   * chứa độ trong suốt của ảnh ghép»; số lớp dương thì kênh ấy là kênh alpha LƯU VÙNG CHỌN — đọc nó làm độ trong
   * suốt là khoét lỗ vào ảnh (đo 24/09 trên `FFProviderMissingLUT.psd` của iMovie: 58 % điểm ảnh thành trong suốt).
   * File phẳng (không vùng lớp) thì theo số kênh, như Pillow/ImageIO.
   */
  _alphaGhep: boolean;
}

/** Trần bảo vệ — cùng số của Compositor (30 000 px mỗi cạnh, 100 MP tổng). */
export const PSD_CANH_MAX = 30_000;
export const PSD_TRAN_PX = 100_000_000;

/**
 * Hộp của lớp/mặt nạ phải qua CÙNG trần với khổ tài liệu — mọi bộ đệm điểm ảnh cấp theo hộp này. Thiếu chốt:
 * một byte hỏng ở toạ độ hộp (gate FUZZ 24/09 bắt được) xin cấp hàng trăm GB và V8 CHẾT CỨNG («Check failed:
 * change_in_bytes») — không phải một lỗi `try/catch` bắt được, mà là sập cả tiến trình WebView.
 */
function hopHopLe(top: number, left: number, bottom: number, right: number, ten: string): HopPsd {
  /* Hộp ngược (phải < trái) = rỗng, như bản cũ — có bộ ghi PSD viết thế cho lớp trống; không đáng bỏ cả file. */
  const w = Math.max(0, right - left);
  const h = Math.max(0, bottom - top);
  if (w > PSD_CANH_MAX || h > PSD_CANH_MAX || w * h > PSD_TRAN_PX) {
    throw new LoiPsd('hong', `hộp ${ten} bất thường ${w}×${h}`);
  }
  return { x: left, y: top, w, h };
}

/* ================================================================================================
 * CON TRỎ ĐỌC (big-endian)
 * ============================================================================================== */

class ConTro {
  o = 0;
  constructor(readonly b: Uint8Array) {}
  can(n: number): void {
    if (n < 0 || this.o < 0 || this.o + n > this.b.length) throw new LoiPsd('hong', `cần ${n} byte ở ${this.o}`);
  }
  bo(n: number): void {
    this.can(n);
    this.o += n;
  }
  u8(): number {
    this.can(1);
    return this.b[this.o++];
  }
  u16(): number {
    this.can(2);
    const v = (this.b[this.o] << 8) | this.b[this.o + 1];
    this.o += 2;
    return v;
  }
  i16(): number {
    const v = this.u16();
    return v & 0x8000 ? v - 0x10000 : v;
  }
  u32(): number {
    this.can(4);
    const b = this.b;
    const v = b[this.o] * 0x1000000 + ((b[this.o + 1] << 16) | (b[this.o + 2] << 8) | b[this.o + 3]);
    this.o += 4;
    return v;
  }
  i32(): number {
    const v = this.u32();
    return v >= 0x80000000 ? v - 0x100000000 : v;
  }
  chuoi(n: number): string {
    this.can(n);
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.b[this.o + i]);
    this.o += n;
    return s;
  }
  lat(n: number): Uint8Array {
    this.can(n);
    const v = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return v;
  }
}

const u32At = (b: Uint8Array, o: number): number => b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
const i32At = (b: Uint8Array, o: number): number => {
  const v = u32At(b, o);
  return v >= 0x80000000 ? v - 0x100000000 : v;
};

/** Vị trí đầu tiên của chuỗi ASCII `kim` trong `b` từ `tu` — dò byte (cách của `PSDVector.offset`). */
function tim(b: Uint8Array, kim: string, tu = 0): number {
  const n = kim.length;
  const c0 = kim.charCodeAt(0);
  outer: for (let i = Math.max(0, tu); i + n <= b.length; i++) {
    if (b[i] !== c0) continue;
    for (let j = 1; j < n; j++) if (b[i + j] !== kim.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

/** `double` big-endian tại `o`. */
function doubAt(b: Uint8Array, o: number): number {
  const dv = new DataView(b.buffer, b.byteOffset + o, 8);
  return dv.getFloat64(0, false);
}

/* ================================================================================================
 * GIẢI NÉN KÊNH — thô (0) · PackBits theo hàng (1) · ZIP (2) · ZIP + dự đoán (3)
 * ============================================================================================== */

/** PackBits: đầu mỗi hàng một u16 số byte (layer channel) — Compositor `unpackRLE`. */
export function giaiRle(data: Uint8Array, w: number, h: number, dem?: Uint16Array, batDau = 0): Uint8Array {
  const out = new Uint8Array(w * h);
  let o = batDau;
  let soHang: Uint16Array;
  if (dem) {
    soHang = dem;
  } else {
    soHang = new Uint16Array(h);
    if (o + h * 2 > data.length) throw new LoiPsd('hong', 'thiếu bảng số byte của hàng');
    for (let r = 0; r < h; r++) soHang[r] = (data[o + 2 * r] << 8) | data[o + 2 * r + 1];
    o += h * 2;
  }
  for (let r = 0; r < h; r++) {
    const het = o + soHang[r];
    if (het > data.length) throw new LoiPsd('hong', 'hàng PackBits vượt dữ liệu');
    let x = 0;
    const goc = r * w;
    while (x < w) {
      if (o >= het) throw new LoiPsd('hong', 'hàng PackBits thiếu byte');
      const n = data[o++];
      if (n < 128) {
        const dem1 = n + 1;
        if (x + dem1 > w || o + dem1 > het) throw new LoiPsd('hong', 'đoạn chép PackBits tràn hàng');
        out.set(data.subarray(o, o + dem1), goc + x);
        o += dem1;
        x += dem1;
      } else if (n !== 128) {
        const dem2 = 257 - n;
        if (x + dem2 > w || o >= het) throw new LoiPsd('hong', 'đoạn lặp PackBits tràn hàng');
        out.fill(data[o++], goc + x, goc + x + dem2);
        x += dem2;
      }
    }
    o = het;
  }
  return out;
}

/**
 * zlib (RFC 1950) → ĐÚNG `can` byte đầu, bằng `DecompressionStream('deflate')` sẵn có — không thêm thư viện.
 * Đọc theo khúc và DỪNG khi đủ `can` byte: một kênh hỏng/cố ý (bom nén vài KB nở ra vài GB) không được phép
 * nở hết vào bộ nhớ trước khi bị cắt.
 */
async function giaiZlib(data: Uint8Array, can: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new LoiPsd('nen', 'môi trường không có DecompressionStream');
  const vao = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(data.slice());
      c.close();
    },
  });
  const doc = vao.pipeThrough(new DecompressionStream('deflate')).getReader();
  const out = new Uint8Array(can);
  let co = 0;
  try {
    while (co < can) {
      const { value, done } = await doc.read();
      if (done) break;
      const lay = Math.min(value.length, can - co);
      out.set(value.subarray(0, lay), co);
      co += lay;
    }
  } catch (e) {
    throw new LoiPsd('hong', `ZIP: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    void doc.cancel().catch(() => undefined);
  }
  if (co < can) throw new LoiPsd('hong', 'kênh ZIP thiếu byte');
  return out;
}

/** Giải một kênh `w×h` 8-bit theo kiểu nén. */
export async function giaiKenh(nen: number, data: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const n = w * h;
  if (n === 0) return new Uint8Array(0);
  switch (nen) {
    case 0:
      if (data.length < n) throw new LoiPsd('hong', 'kênh thô thiếu byte');
      return data.slice(0, n);
    case 1:
      return giaiRle(data, w, h);
    case 2:
    case 3: {
      const out = await giaiZlib(data, n);
      if (nen === 3) {
        // Dự đoán ngang 8-bit: mỗi byte là hiệu với byte bên trái (mod 256).
        for (let r = 0; r < h; r++) {
          const g = r * w;
          for (let x = 1; x < w; x++) out[g + x] = (out[g + x] + out[g + x - 1]) & 0xff;
        }
      }
      return out;
    }
    default:
      throw new LoiPsd('nen', `kiểu nén ${nen}`);
  }
}

/* ================================================================================================
 * ĐỌC
 * ============================================================================================== */

/** Khoá lớp chỉnh màu (Compositor `adjustmentKeys` + Color Lookup `clrL`). */
export const KHOA_CHINH: ReadonlySet<string> = new Set([
  'levl', 'curv', 'hue2', 'hue ', 'expA', 'grdm', 'brit', 'blnc', 'nvrt', 'thrs', 'post', 'mixr', 'selc', 'blwh', 'phfl', 'vibA', 'clrL',
]);

/** Hiệu ứng lớp — khoá trong bộ mô tả `lfx2` (và bản nhiều hiệu ứng `lmfx`). */
export const KHOA_HIEU_UNG: readonly string[] = ['DrSh', 'IrSh', 'OrGl', 'IrGl', 'ebbl', 'FrFX', 'SoFi', 'GrFl', 'patternFill', 'ChFX'];

export function laPsd(b: Uint8Array): boolean {
  return b.length >= 4 && b[0] === 0x38 && b[1] === 0x42 && b[2] === 0x50 && b[3] === 0x53;
}

/**
 * Đọc cấu trúc một file PSD. Không giải điểm ảnh (xem `giaiDiemAnh`). Ném `LoiPsd` với mã rõ ràng:
 * `psb` (Large Document), `cheDo` (CMYK/Lab/Index…), `doSau` (16/32-bit), `quaLon`, `hong`.
 */
export function docPsd(bytes: Uint8Array): TaiLieuPsd {
  if (!laPsd(bytes)) throw new LoiPsd('khongPhaiPsd');
  const c = new ConTro(bytes);
  c.bo(4);
  const version = c.u16();
  if (version === 2) throw new LoiPsd('psb');
  if (version !== 1) throw new LoiPsd('hong', `phiên bản ${version}`);
  c.bo(6);
  const soKenh = c.u16();
  const cao = c.u32();
  const rong = c.u32();
  const doSau = c.u16();
  const cheDoSo = c.u16();
  if (rong < 1 || cao < 1 || rong > PSD_CANH_MAX || cao > PSD_CANH_MAX || rong * cao > PSD_TRAN_PX) {
    throw new LoiPsd('quaLon', `${rong}×${cao}`);
  }
  if (doSau !== 8) throw new LoiPsd('doSau', String(doSau));
  if (cheDoSo !== 3 && cheDoSo !== 1) throw new LoiPsd('cheDo', String(cheDoSo));
  const cheDo: 'rgb' | 'xam' = cheDoSo === 3 ? 'rgb' : 'xam';
  c.bo(c.u32()); // bảng màu (chỉ Index/Duotone có)

  /* ── Tài nguyên ảnh: 1005 độ phân giải, 1039 hồ sơ ICC ── */
  const taiNguyen = c.u32();
  const hetTN = c.o + taiNguyen;
  c.can(taiNguyen);
  let dpi = 72;
  let icc: string | undefined;
  let gocSang = 120;
  while (c.o + 12 <= hetTN) {
    const sig = c.chuoi(4);
    if (sig !== '8BIM' && sig !== 'MeSa' && sig !== 'PHUT' && sig !== 'AgHg' && sig !== 'DCSR') break;
    const id = c.u16();
    const tenDai = c.u8();
    c.bo(tenDai + ((tenDai + 1) % 2));
    const dai = c.u32();
    const dau = c.o;
    if (dau + dai > hetTN) break;
    if (id === 1005 && dai >= 4) {
      const v = u32At(bytes, dau) / 65536;
      dpi = Number.isFinite(v) && v >= 1 ? Math.min(9600, v) : 72;
    } else if (id === 1037 && dai >= 4) {
      const a = i32At(bytes, dau);
      if (Number.isFinite(a)) gocSang = a;
    } else if (id === 1039 && dai > 132) {
      icc = tenIcc(bytes.subarray(dau, dau + dai));
    }
    c.o = dau + dai + (dai % 2);
  }
  c.o = hetTN;

  /* ── Vùng lớp + mặt nạ ── */
  const vungLop = c.u32();
  const hetVung = c.o + vungLop;
  c.can(vungLop);
  const lop: BanGhiPsd[] = [];
  let coVungLop = false;
  let soLopAm = false;
  if (vungLop >= 4) {
    const daiThongTin = c.u32();
    const hetThongTin = c.o + daiThongTin;
    if (daiThongTin >= 2) {
      coVungLop = true;
      const soLopTho = c.i16();
      soLopAm = soLopTho < 0;
      const soLop = Math.abs(soLopTho);
      if (soLop > 10_000) throw new LoiPsd('quaLon', `${soLop} lớp`);
      const tho: Array<{ bg: BanGhiPsd; kenh: Array<{ id: number; dai: number }>; tho: ThoLop }> = [];
      for (let i = 0; i < soLop; i++) tho.push(docBanGhi(c, i, rong, cao, gocSang));
      // Dữ liệu kênh nằm SAU mọi bản ghi, theo đúng thứ tự bản ghi → thứ tự kênh.
      for (const t of tho) {
        for (const k of t.kenh) {
          if (k.dai < 0 || c.o + k.dai > bytes.length) throw new LoiPsd('hong', `kênh lớp «${t.bg.ten}» vượt file`);
          t.bg._kenh.push({ id: k.id, batDau: c.o, dai: k.dai });
          c.o += k.dai;
        }
        lop.push(t.bg);
      }
      if (c.o > hetThongTin + 1 && hetThongTin > 0) throw new LoiPsd('hong', 'dữ liệu kênh vượt vùng thông tin lớp');
    }
    c.o = hetVung;
  } else {
    c.o = hetVung;
  }
  const _alphaGhep = coVungLop ? soLopAm : soKenh >= (cheDo === 'xam' ? 2 : 4);
  return { rong, cao, dpi, cheDo, icc, lop, coVungLop, _bytes: bytes, _ghep: c.o, _soKenh: soKenh, _alphaGhep };
}

interface ThoLop {
  mangMatNa: boolean;
}

function docBanGhi(c: ConTro, stt: number, rongK: number, caoK: number, gocSang: number): { bg: BanGhiPsd; kenh: Array<{ id: number; dai: number }>; tho: ThoLop } {
  const top = c.i32();
  const left = c.i32();
  const bottom = c.i32();
  const right = c.i32();
  const soKenh = c.u16();
  if (soKenh > 56) throw new LoiPsd('quaLon', `${soKenh} kênh`);
  const kenh: Array<{ id: number; dai: number }> = [];
  for (let i = 0; i < soKenh; i++) kenh.push({ id: c.i16(), dai: c.u32() });
  if (c.chuoi(4) !== '8BIM') throw new LoiPsd('hong', 'thiếu chữ ký hoà trộn của lớp');
  let hoa = c.chuoi(4);
  const doMo = c.u8();
  const cat = c.u8() !== 0;
  const co = c.u8();
  c.bo(1);
  const daiThem = c.u32();
  const hetThem = c.o + daiThem;
  c.can(daiThem);

  /* Mặt nạ: 20 byte (hộp, màu nền, cờ, đệm) hoặc ≥ 36 kèm bộ «thật» khi có cả mặt nạ vector. */
  const daiMN = c.u32();
  const hetMN = c.o + daiMN;
  let matNa: MatNaPsd | null = null;
  let matNaThat: MatNaPsd | null = null;
  if (daiMN >= 18) {
    const mt = c.i32();
    const ml = c.i32();
    const mb = c.i32();
    const mr = c.i32();
    const macDinh = c.u8();
    const coMN = c.u8();
    matNa = { hop: hopHopLe(mt, ml, mb, mr, 'mặt nạ'), macDinh, tat: (coMN & 2) !== 0, lienKet: (coMN & 1) === 0 };
    if (coMN & 8) matNa = null; // «mặt nạ dựng từ dữ liệu khác» — Compositor bỏ qua, làm theo
    if (daiMN >= 36) {
      // Tham số mặt nạ (cờ bit 4) nằm TRƯỚC bộ thật — bỏ qua đúng số byte của chúng.
      if (coMN & 0x10) {
        const thamSo = c.u8();
        for (const [bit, n] of [[1, 1], [2, 8], [4, 1], [8, 8]] as const) if (thamSo & bit) c.bo(n);
      }
      if (c.o + 18 <= hetMN) {
        const coThat = c.u8();
        const nenThat = c.u8();
        const t2 = c.i32();
        const l2 = c.i32();
        const b2 = c.i32();
        const r2 = c.i32();
        matNaThat = { hop: hopHopLe(t2, l2, b2, r2, 'mặt nạ thật'), macDinh: nenThat, tat: (coThat & 2) !== 0, lienKet: (coThat & 1) === 0 };
      }
    }
  }
  c.o = hetMN;
  c.bo(c.u32()); // dải hoà trộn
  const tenDai = c.u8();
  const tenByte = c.lat(tenDai);
  c.bo((4 - ((tenDai + 1) % 4)) % 4);
  let ten = giaiMacRoman(tenByte);

  const them = new Map<string, Uint8Array>();
  while (c.o + 12 <= hetThem) {
    const sig = c.chuoi(4);
    if (sig !== '8BIM' && sig !== '8B64') break;
    const khoa = c.chuoi(4);
    const dai = c.u32();
    if (c.o + dai > hetThem) break;
    them.set(khoa, c.lat(dai));
    if (dai % 2 === 1 && c.o < hetThem) c.bo(1);
  }
  c.o = hetThem;

  const luni = them.get('luni');
  if (luni) ten = tenUnicode(luni) ?? ten;
  const iOpa = them.get('iOpa');
  const doDac = iOpa && iOpa.length ? iOpa[0] : 255;
  const lsct = them.get('lsct') ?? them.get('lsdk');
  const loaiNhom = lsct && lsct.length >= 4 ? u32At(lsct, 0) : 0;
  if ((loaiNhom === 1 || loaiNhom === 2) && lsct && lsct.length >= 12 && String.fromCharCode(...lsct.subarray(4, 8)) === '8BIM') {
    hoa = String.fromCharCode(...lsct.subarray(8, 12));
  }
  const laNhom = loaiNhom === 1 || loaiNhom === 2;
  const laDauDong = loaiNhom === 3;

  /* Khoá (`lspf`): bit 0 trong suốt · bit 1 điểm ảnh · bit 2 vị trí · bit 31 tất cả. */
  const lspf = them.get('lspf');
  const bitKhoa = lspf && lspf.length >= 4 ? u32At(lspf, 0) : 0;
  const khoa = { tatCa: bitKhoa >= 0x80000000, viTri: (bitKhoa & 4) !== 0, diemAnh: (bitKhoa & 2) !== 0 };

  const hop: HopPsd = hopHopLe(top, left, bottom, right, 'lớp');
  const coMau = kenh.some((k) => k.id >= 0 && k.dai > 2);
  const coDiemAnh = !laNhom && !laDauDong && hop.w > 0 && hop.h > 0 && coMau;

  const bg: BanGhiPsd = {
    stt,
    ten: ten || 'Layer',
    laDauDong,
    laNhom,
    nhomDong: loaiNhom === 2,
    hien: (co & 2) === 0,
    doMo,
    doDac,
    hoa,
    cat,
    hop,
    loai: 'raster',
    khoa,
    matNa: null,
    matNaVector: null,
    hieuUng: [],
    coDiemAnh,
    khoaThem: [...them.keys()],
    _kenh: [],
  };

  /* Mặt nạ «thật» (-3) thắng khi có — đó là mặt nạ người dùng khi lớp mang CẢ mặt nạ vector (đặc tả). */
  const coKenh = (id: number): boolean => kenh.some((k) => k.id === id && k.dai > 2);
  if (matNaThat && coKenh(-3) && matNaThat.hop.w > 0 && matNaThat.hop.h > 0) bg.matNa = { ...matNaThat, hop: matNaThat.hop };
  else if (matNa && coKenh(-2) && matNa.hop.w > 0 && matNa.hop.h > 0) bg.matNa = matNa;
  /* Mặt nạ hộp 0 nhưng màu nền 0 = «ẩn hết» không kênh — vẫn là một mặt nạ. */
  else if (matNa && matNa.hop.w === 0 && matNa.macDinh === 0 && !(matNa.tat)) bg.matNa = matNa;

  phanLoai(bg, them, rongK, caoK, gocSang);
  return { bg, kenh, tho: { mangMatNa: bg.matNa !== null } };
}

function phanLoai(bg: BanGhiPsd, them: Map<string, Uint8Array>, rongK: number, caoK: number, gocSang: number): void {
  const co = (...k: string[]): boolean => k.some((x) => them.has(x));
  const vmsk = them.get('vmsk') ?? them.get('vsms');
  if (vmsk) bg.matNaVector = docMatNaVector(vmsk, rongK, caoK);

  if (bg.laNhom || bg.laDauDong) {
    bg.loai = 'nhom';
  } else if (co('TySh', 'tySh')) {
    bg.loai = 'chu';
    const ty = them.get('TySh');
    if (ty) bg.chu = chuTySh(ty);
  } else if (co('SoLd', 'SoLE', 'PlLd', 'plLd')) {
    bg.loai = 'thongminh';
  } else if ([...them.keys()].some((k) => KHOA_CHINH.has(k))) {
    bg.loai = 'chinh';
    bg.khoaChinh = [...them.keys()].find((k) => KHOA_CHINH.has(k));
  } else if (co('SoCo', 'GdFl', 'PtFl')) {
    bg.kieuTo = them.has('SoCo') ? 'mau' : them.has('GdFl') ? 'gradient' : 'hoatiet';
    bg.loai = vmsk ? 'vector' : 'to';
    const soco = them.get('SoCo');
    if (soco) bg.mauTo = mauRgb(soco);
    const vstk = them.get('vstk');
    if (vstk) bg.vienVector = docBool(vstk, 'strokeEnabled') ?? false;
  }

  /* Hiệu ứng: chỉ kể cái ĐANG BẬT — hiệu ứng tắt không mất gì khi bỏ. Ưu tiên đọc cây bộ mô tả `lfx2`/`lmfx`
     có cấu trúc để lấy cả tham số (giữ sống sang tab Thiết kế); bộ mô tả lạ/hỏng thì rơi về dò byte cũ. */
  const lmfx = them.get('lmfx');
  const lfx2 = them.get('lfx2');
  const lfx = lmfx ?? lfx2;
  if (lfx) {
    const kq = (lmfx ? docHieuUngLfx(lmfx, gocSang) : null) ?? (lfx2 ? docHieuUngLfx(lfx2, gocSang) : null);
    if (kq) {
      bg.hieuUng = kq.hieuUng;
      if (kq.thamSo) bg.thamSoHieuUng = kq.thamSo;
    } else {
      const tong = docBool(lfx, 'masterFXSwitch');
      if (tong !== false) {
        for (const k of KHOA_HIEU_UNG) {
          let tu = 0;
          for (;;) {
            const i = tim(lfx, k, tu);
            if (i < 0) break;
            const bat = docBool(lfx, 'enab', i + k.length);
            if (bat !== false) {
              if (!bg.hieuUng.includes(k)) bg.hieuUng.push(k);
              break;
            }
            tu = i + k.length;
          }
        }
      }
    }
  } else if (them.has('lrFX')) {
    bg.hieuUng.push('lrFX');
  }
}

/* ── Bộ đọc mô tả (`Descriptor` / `Objc`) của Photoshop — bounded, không bao giờ ném ── */

type GiaTriMoTa =
  | { k: 'bool'; v: boolean }
  | { k: 'so'; v: number; dv?: string }
  | { k: 'enum'; loai: string; v: string }
  | { k: 'objc'; lop: string; muc: Map<string, GiaTriMoTa> }
  | { k: 'ds'; muc: GiaTriMoTa[] }
  | { k: 'chu'; v: string }
  | { k: 'bo' };

const KHOA_MULTI_HIEU_UNG: ReadonlyArray<[string, string]> = [
  ['dropShadowMulti', 'DrSh'],
  ['innerShadowMulti', 'IrSh'],
  ['frameFXMulti', 'FrFX'],
  ['solidFillMulti', 'SoFi'],
  ['gradientFillMulti', 'GrFl'],
  ['patternFillMulti', 'patternFill'],
];

function asciiAt(b: Uint8Array, o: number, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode(b[o + i]);
  return s;
}

function docIdMoTa(b: Uint8Array, o: number): { id: string; next: number } | null {
  if (o + 4 > b.length) return null;
  const n = u32At(b, o);
  const dai = n === 0 ? 4 : n;
  const dau = o + 4;
  if (dai > 1024 || dau + dai > b.length) return null;
  return { id: asciiAt(b, dau, dai), next: dau + dai };
}

function docUniMoTa(b: Uint8Array, o: number): { s: string; next: number } | null {
  if (o + 4 > b.length) return null;
  const n = u32At(b, o);
  const dau = o + 4;
  if (n > 65536 || dau + n * 2 > b.length) return null;
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode((b[dau + 2 * i] << 8) | b[dau + 2 * i + 1]);
  return { s: s.replace(/\0+$/, ''), next: dau + n * 2 };
}

function docObjcMoTa(b: Uint8Array, o: number, sau: number): { val: Extract<GiaTriMoTa, { k: 'objc' }>; next: number } | null {
  if (sau > 8) return null;
  const ten = docUniMoTa(b, o);
  if (!ten) return null;
  const cls = docIdMoTa(b, ten.next);
  if (!cls || cls.next + 4 > b.length) return null;
  const so = u32At(b, cls.next);
  if (so > 512) return null;
  let p = cls.next + 4;
  const muc = new Map<string, GiaTriMoTa>();
  for (let i = 0; i < so; i++) {
    const k = docIdMoTa(b, p);
    if (!k) return null;
    const gt = docGiaTriMoTa(b, k.next, sau + 1);
    if (!gt) return null;
    muc.set(k.id, gt.val);
    p = gt.next;
  }
  return { val: { k: 'objc', lop: cls.id, muc }, next: p };
}

function docGiaTriMoTa(b: Uint8Array, o: number, sau: number): { val: GiaTriMoTa; next: number } | null {
  if (sau > 8 || o + 4 > b.length) return null;
  const os = asciiAt(b, o, 4);
  let p = o + 4;
  switch (os) {
    case 'Objc':
    case 'GlbO':
      return docObjcMoTa(b, p, sau);
    case 'VlLs': {
      if (p + 4 > b.length) return null;
      const so = u32At(b, p);
      if (so > 512) return null;
      p += 4;
      const muc: GiaTriMoTa[] = [];
      for (let i = 0; i < so; i++) {
        const gt = docGiaTriMoTa(b, p, sau + 1);
        if (!gt) return null;
        muc.push(gt.val);
        p = gt.next;
      }
      return { val: { k: 'ds', muc }, next: p };
    }
    case 'UntF': {
      if (p + 12 > b.length) return null;
      const dv = asciiAt(b, p, 4);
      const v = doubAt(b, p + 4);
      return { val: { k: 'so', v, dv }, next: p + 12 };
    }
    case 'doub': {
      if (p + 8 > b.length) return null;
      return { val: { k: 'so', v: doubAt(b, p) }, next: p + 8 };
    }
    case 'long': {
      if (p + 4 > b.length) return null;
      return { val: { k: 'so', v: i32At(b, p) }, next: p + 4 };
    }
    case 'comp': {
      if (p + 8 > b.length) return null;
      return { val: { k: 'bo' }, next: p + 8 };
    }
    case 'bool': {
      if (p + 1 > b.length) return null;
      return { val: { k: 'bool', v: b[p] !== 0 }, next: p + 1 };
    }
    case 'enum': {
      const loai = docIdMoTa(b, p);
      if (!loai) return null;
      const v = docIdMoTa(b, loai.next);
      if (!v) return null;
      return { val: { k: 'enum', loai: loai.id, v: v.id }, next: v.next };
    }
    case 'TEXT': {
      const u = docUniMoTa(b, p);
      if (!u) return null;
      return { val: { k: 'chu', v: u.s }, next: u.next };
    }
    case 'tdta':
    case 'alis':
    case 'Pth ': {
      if (p + 4 > b.length) return null;
      const dai = u32At(b, p);
      p += 4;
      if (p + dai > b.length) return null;
      return { val: { k: 'bo' }, next: p + dai };
    }
    case 'type':
    case 'GlbC': {
      const u = docUniMoTa(b, p);
      if (!u) return null;
      const id = docIdMoTa(b, u.next);
      if (!id) return null;
      return { val: { k: 'bo' }, next: id.next };
    }
    case 'obj ': {
      if (p + 4 > b.length) return null;
      const so = u32At(b, p);
      if (so > 64) return null;
      p += 4;
      for (let i = 0; i < so; i++) {
        if (p + 4 > b.length) return null;
        const rk = asciiAt(b, p, 4);
        p += 4;
        if (rk === 'prop') {
          const u = docUniMoTa(b, p);
          const a = u ? docIdMoTa(b, u.next) : null;
          const k2 = a ? docIdMoTa(b, a.next) : null;
          if (!k2) return null;
          p = k2.next;
        } else if (rk === 'Clss') {
          const u = docUniMoTa(b, p);
          const a = u ? docIdMoTa(b, u.next) : null;
          if (!a) return null;
          p = a.next;
        } else if (rk === 'Enmr') {
          const u = docUniMoTa(b, p);
          const a = u ? docIdMoTa(b, u.next) : null;
          const t2 = a ? docIdMoTa(b, a.next) : null;
          const v2 = t2 ? docIdMoTa(b, t2.next) : null;
          if (!v2) return null;
          p = v2.next;
        } else if (rk === 'rele') {
          const u = docUniMoTa(b, p);
          const a = u ? docIdMoTa(b, u.next) : null;
          if (!a || a.next + 4 > b.length) return null;
          p = a.next + 4;
        } else if (rk === 'Idnt' || rk === 'indx') {
          if (p + 4 > b.length) return null;
          p += 4;
        } else if (rk === 'name') {
          const u = docUniMoTa(b, p);
          if (!u) return null;
          p = u.next;
        } else {
          return null;
        }
      }
      return { val: { k: 'bo' }, next: p };
    }
    default:
      return null;
  }
}

function soTu(m: Map<string, GiaTriMoTa>, khoa: string): number | undefined {
  const g = m.get(khoa);
  return g && g.k === 'so' && Number.isFinite(g.v) ? g.v : undefined;
}

function boolTu(m: Map<string, GiaTriMoTa>, khoa: string): boolean | undefined {
  const g = m.get(khoa);
  return g && g.k === 'bool' ? g.v : undefined;
}

function enumTu(m: Map<string, GiaTriMoTa>, khoa: string): string | undefined {
  const g = m.get(khoa);
  return g && g.k === 'enum' ? g.v : undefined;
}

function kep255(v: number): number {
  return Math.round(Math.min(255, Math.max(0, v)));
}

function mauTuMoTa(m: Map<string, GiaTriMoTa>): [number, number, number] | undefined {
  const clr = m.get('Clr ');
  if (!clr || clr.k !== 'objc') return undefined;
  const cm = clr.muc;
  const r = soTu(cm, 'Rd  ');
  const g = soTu(cm, 'Grn ');
  const bl = soTu(cm, 'Bl  ');
  if (r !== undefined && g !== undefined && bl !== undefined) {
    const ch = (v: number) => kep255(v <= 1 && v > 0 && !Number.isInteger(v) ? v * 255 : v);
    return [ch(r), ch(g), ch(bl)];
  }
  const gry = soTu(cm, 'Gry ');
  if (gry !== undefined) {
    const v = kep255((1 - Math.min(100, Math.max(0, gry)) / 100) * 255);
    return [v, v, v];
  }
  const c = soTu(cm, 'Cyn ');
  const mg = soTu(cm, 'Mgnt');
  const y = soTu(cm, 'Ylw ');
  const k = soTu(cm, 'Blck');
  if (c !== undefined && mg !== undefined && y !== undefined && k !== undefined) {
    const kk = 1 - Math.min(100, Math.max(0, k)) / 100;
    return [
      kep255(255 * (1 - Math.min(100, Math.max(0, c)) / 100) * kk),
      kep255(255 * (1 - Math.min(100, Math.max(0, mg)) / 100) * kk),
      kep255(255 * (1 - Math.min(100, Math.max(0, y)) / 100) * kk),
    ];
  }
  const h = soTu(cm, 'H   ');
  const s = soTu(cm, 'Strt');
  const br = soTu(cm, 'Brgh');
  if (h !== undefined && s !== undefined && br !== undefined) {
    const hh = (((h % 360) + 360) % 360) / 60;
    const ss = Math.min(100, Math.max(0, s)) / 100;
    const vv = Math.min(100, Math.max(0, br)) / 100;
    const cc = vv * ss;
    const xx = cc * (1 - Math.abs((hh % 2) - 1));
    const mm = vv - cc;
    let rr = 0;
    let gg = 0;
    let bb = 0;
    if (hh < 1) [rr, gg, bb] = [cc, xx, 0];
    else if (hh < 2) [rr, gg, bb] = [xx, cc, 0];
    else if (hh < 3) [rr, gg, bb] = [0, cc, xx];
    else if (hh < 4) [rr, gg, bb] = [0, xx, cc];
    else if (hh < 5) [rr, gg, bb] = [xx, 0, cc];
    else [rr, gg, bb] = [cc, 0, xx];
    return [kep255((rr + mm) * 255), kep255((gg + mm) * 255), kep255((bb + mm) * 255)];
  }
  return undefined;
}

function docHieuUngLfx(b: Uint8Array, gocSang: number): { hieuUng: string[]; thamSo?: ThamSoHieuUngPsd } | null {
  if (b.length < 16) return null;
  const ver = u32At(b, 0);
  const descVer = u32At(b, 4);
  if (ver !== 0 || descVer !== 16) return null;
  const goc = docObjcMoTa(b, 8, 0);
  if (!goc) return null;
  const root = goc.val.muc;
  if (boolTu(root, 'masterFXSwitch') === false) return { hieuUng: [] };

  /* Gom các bản ghi ĐANG BẬT theo từng khoá chuẩn (hỗ trợ cả `lfx2` đơn lẫn `lmfx` *Multi). */
  const nhom = new Map<string, Array<Map<string, GiaTriMoTa>>>();
  const themBan = (khoa: string, m: Map<string, GiaTriMoTa>) => {
    if (boolTu(m, 'present') === false) return;
    if (boolTu(m, 'enab') === false) return;
    let ds = nhom.get(khoa);
    if (!ds) {
      ds = [];
      nhom.set(khoa, ds);
    }
    ds.push(m);
  };

  for (const k of KHOA_HIEU_UNG) {
    const v = root.get(k);
    if (v?.k === 'objc') themBan(k, v.muc);
  }
  for (const [kMulti, kChuan] of KHOA_MULTI_HIEU_UNG) {
    const v = root.get(kMulti);
    if (v?.k !== 'ds') continue;
    for (const item of v.muc) {
      if (item.k === 'objc') themBan(kChuan, item.muc);
    }
  }

  const hieuUng: string[] = [];
  for (const k of KHOA_HIEU_UNG) {
    if (nhom.has(k)) hieuUng.push(k);
  }
  if (!hieuUng.length) return { hieuUng };

  const thamSo: ThamSoHieuUngPsd = { daChuyen: [] };
  const doMo = (m: Map<string, GiaTriMoTa>, macDinh: number): number => {
    const v = soTu(m, 'Opct');
    return v === undefined ? macDinh : Math.min(1, Math.max(0, v / 100));
  };
  const gocAnhSang = (m: Map<string, GiaTriMoTa>): number => {
    if (boolTu(m, 'uglg') === true) return gocSang;
    return soTu(m, 'lagl') ?? gocSang;
  };

  const docBong = (m: Map<string, GiaTriMoTa>): ThamSoBongPsd | undefined => {
    const mau = mauTuMoTa(m);
    const op = soTu(m, 'Opct');
    const dst = soTu(m, 'Dstn');
    const blur = soTu(m, 'blur');
    const lagl = soTu(m, 'lagl');
    if (mau === undefined && op === undefined && dst === undefined && blur === undefined && lagl === undefined) return undefined;
    return {
      mau: mau ?? [0, 0, 0],
      doMo: doMo(m, 0.75),
      goc: gocAnhSang(m),
      khoangCach: Math.max(0, dst ?? 5),
      nhoe: Math.max(0, blur ?? 5),
    };
  };

  const drSh = nhom.get('DrSh');
  if (drSh?.length) {
    const ts = docBong(drSh[0]);
    if (ts) {
      thamSo.bongDo = ts;
      if (drSh.length === 1) thamSo.daChuyen.push('DrSh');
    }
  }

  const irSh = nhom.get('IrSh');
  if (irSh?.length) {
    const ts = docBong(irSh[0]);
    if (ts) {
      thamSo.bongTrong = ts;
      if (irSh.length === 1) thamSo.daChuyen.push('IrSh');
    }
  }

  const orGl = nhom.get('OrGl');
  if (orGl?.length) {
    const m = orGl[0];
    const mau = mauTuMoTa(m);
    const blur = soTu(m, 'blur');
    const op = soTu(m, 'Opct');
    const laGrad = m.has('Grad') && mau === undefined;
    if (!laGrad && (mau !== undefined || blur !== undefined || op !== undefined)) {
      thamSo.quangNgoai = {
        mau: mau ?? [255, 255, 190],
        doMo: doMo(m, 0.75),
        nhoe: Math.max(0, blur ?? 12),
      };
      if (orGl.length === 1) thamSo.daChuyen.push('OrGl');
    }
  }

  const frFx = nhom.get('FrFX');
  if (frFx?.length) {
    const m = frFx[0];
    const pnt = enumTu(m, 'PntT');
    const mau = mauTuMoTa(m);
    const sz = soTu(m, 'Sz  ');
    const styl = enumTu(m, 'Styl');
    const op = soTu(m, 'Opct');
    if ((!pnt || pnt === 'SClr') && (mau !== undefined || sz !== undefined || styl !== undefined || op !== undefined)) {
      const viTri: ThamSoVienPsd['viTri'] = styl === 'InsF' ? 'inside' : styl === 'CtrF' ? 'center' : 'outside';
      thamSo.vien = {
        mau: mau ?? [0, 0, 0],
        doMo: doMo(m, 1),
        day: Math.max(1, sz ?? 3),
        viTri,
      };
      if (frFx.length === 1) thamSo.daChuyen.push('FrFX');
    }
  }

  const soFi = nhom.get('SoFi');
  if (soFi?.length) {
    const m = soFi[0];
    const mau = mauTuMoTa(m);
    const op = soTu(m, 'Opct');
    if (mau !== undefined || op !== undefined) {
      thamSo.phuMau = {
        mau: mau ?? [255, 0, 0],
        doMo: doMo(m, 1),
      };
      if (soFi.length === 1) thamSo.daChuyen.push('SoFi');
    }
  }

  const ebbl = nhom.get('ebbl');
  if (ebbl?.length) {
    const m = ebbl[0];
    const blur = soTu(m, 'blur');
    const srgR = soTu(m, 'srgR');
    const lagl = soTu(m, 'lagl');
    const hglO = soTu(m, 'hglO');
    const sdwO = soTu(m, 'sdwO');
    if (blur !== undefined || srgR !== undefined || lagl !== undefined || hglO !== undefined || sdwO !== undefined) {
      const ratio = srgR === undefined ? 1 : Math.min(2, Math.max(0.05, srgR / 100));
      let doSau: number;
      if (hglO !== undefined || sdwO !== undefined) {
        const avgOp = ((hglO ?? 75) + (sdwO ?? 75)) / 200;
        doSau = Math.min(1, Math.max(0.05, avgOp * ratio));
      } else {
        doSau = Math.min(1, Math.max(0.05, ratio));
      }
      thamSo.vatNoi = {
        co: Math.max(1, blur ?? 5),
        goc: ((Math.round(gocAnhSang(m)) % 360) + 360) % 360,
        doSau,
      };
      if (ebbl.length === 1) thamSo.daChuyen.push('ebbl');
    }
  }

  const coThamSo =
    thamSo.bongDo !== undefined ||
    thamSo.quangNgoai !== undefined ||
    thamSo.vien !== undefined ||
    thamSo.bongTrong !== undefined ||
    thamSo.phuMau !== undefined ||
    thamSo.vatNoi !== undefined;
  return coThamSo ? { hieuUng, thamSo } : { hieuUng };
}

/** Giá trị `bool` ngay sau khoá `khoa` (dò từ `tu`) — `null` khi không có. */
function docBool(b: Uint8Array, khoa: string, tu = 0): boolean | null {
  const i = tim(b, `${khoa}bool`, tu);
  if (i < 0 || i + khoa.length + 5 > b.length) return null;
  return b[i + khoa.length + 4] !== 0;
}

/** `SoCo` › `Clr ` (RGBC): `Rd  `, `Grn `, `Bl  ` kiểu `doub` 0..255. */
function mauRgb(b: Uint8Array): [number, number, number] | undefined {
  const kenh = (k: string): number | null => {
    const i = tim(b, `${k}doub`);
    if (i < 0 || i + 16 > b.length) return null;
    const v = doubAt(b, i + 8);
    return Number.isFinite(v) ? Math.round(Math.min(255, Math.max(0, v <= 1 && v > 0 && !Number.isInteger(v) ? v * 255 : v))) : null;
  };
  const r = kenh('Rd  ');
  const g = kenh('Grn ');
  const bl = kenh('Bl  ');
  return r === null || g === null || bl === null ? undefined : [r, g, bl];
}

/** `TySh` › bộ mô tả › `Txt ` kiểu `TEXT` (UTF-16BE, có số đơn vị đứng trước). */
function chuTySh(b: Uint8Array): string | undefined {
  const i = tim(b, 'Txt TEXT');
  if (i < 0 || i + 12 > b.length) return undefined;
  const n = u32At(b, i + 8);
  const dau = i + 12;
  if (n <= 0 || n > 1_000_000 || dau + n * 2 > b.length) return undefined;
  let s = '';
  for (let k = 0; k < n; k++) s += String.fromCharCode((b[dau + 2 * k] << 8) | b[dau + 2 * k + 1]);
  return s.replace(/\0+$/, '').replace(/\r\n?/g, '\n');
}

/** Đường của mặt nạ vector: bản ghi 26 byte, toạ độ 8.24 chuẩn hoá theo khổ (Compositor `PSDVector.path`). */
export function docMatNaVector(b: Uint8Array, rongK: number, caoK: number): MatNaVector | null {
  if (b.length < 8) return null;
  const co = u32At(b, 4);
  const duong: DuongCon[] = [];
  let hienTai: DuongCon | null = null;
  let conLai = 0;
  for (let o = 8; o + 26 <= b.length; o += 26) {
    const loai = (b[o] << 8) | b[o + 1];
    const d = o + 2;
    if (loai === 0 || loai === 3) {
      conLai = (b[d] << 8) | b[d + 1];
      hienTai = { kin: loai === 0, nut: [] };
      duong.push(hienTai);
    } else if (loai === 1 || loai === 2 || loai === 4 || loai === 5) {
      if (!hienTai || conLai <= 0) continue;
      conLai -= 1;
      const diem = (k: number): { x: number; y: number } => ({
        y: (i32At(b, d + k) / 0x1000000) * caoK,
        x: (i32At(b, d + k + 4) / 0x1000000) * rongK,
      });
      hienTai.nut.push({ vao: diem(0), neo: diem(8), ra: diem(16) });
    }
  }
  const coNut = duong.filter((d) => d.nut.length > 0);
  if (coNut.length === 0) return null;
  return { duong: coNut, dao: (co & 1) !== 0, tat: (co & 4) !== 0 };
}

/** Hộp bao các điểm neo + tay nắm của đường (px khung). */
export function hopDuong(v: MatNaVector): HopPsd | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const d of v.duong) {
    for (const n of d.nut) {
      for (const p of [n.vao, n.neo, n.ra]) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
    }
  }
  if (!Number.isFinite(x0) || x1 - x0 < 0.5 || y1 - y0 < 0.5) return null;
  /* Toạ độ 8.24 chuẩn hoá theo khổ quy ra px mang sai số ~1e-5 px: điểm neo đúng mép điểm ảnh (18 → 18,0000048)
     mà `ceil` thẳng thì hộp phình thêm 1 px mỗi phía (gate C4 bắt: 16×16 thành 17×18). Nhả 1e-3 px trước khi làm tròn. */
  const E = 1e-3;
  const x = Math.floor(x0 + E);
  const y = Math.floor(y0 + E);
  return { x, y, w: Math.ceil(x1 - E) - x, h: Math.ceil(y1 - E) - y };
}

/** Tên Pascal của lớp: Mac Roman (Photoshop Mac cũ), rơi về Latin-1. */
function giaiMacRoman(b: Uint8Array): string {
  if (b.length === 0) return '';
  try {
    return new TextDecoder('macintosh').decode(b);
  } catch {
    return String.fromCharCode(...b);
  }
}

function tenUnicode(b: Uint8Array): string | null {
  if (b.length < 4) return null;
  const n = u32At(b, 0);
  if (n <= 0 || b.length < 4 + n * 2) return null;
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode((b[4 + 2 * i] << 8) | b[5 + 2 * i]);
  return s.replace(/\0+$/, '');
}

/** Tên hồ sơ ICC: thẻ `desc` (v2 ASCII) hoặc `mluc` (v4, UTF-16BE bản ghi đầu). */
function tenIcc(b: Uint8Array): string | undefined {
  if (b.length < 132) return undefined;
  const soThe = u32At(b, 128);
  for (let i = 0; i < soThe && 132 + i * 12 + 12 <= b.length; i++) {
    const o = 132 + i * 12;
    if (String.fromCharCode(...b.subarray(o, o + 4)) !== 'desc') continue;
    const dau = u32At(b, o + 4);
    const dai = u32At(b, o + 8);
    if (dau + dai > b.length || dai < 12) return undefined;
    const kieu = String.fromCharCode(...b.subarray(dau, dau + 4));
    if (kieu === 'desc') {
      const n = u32At(b, dau + 8);
      const s = String.fromCharCode(...b.subarray(dau + 12, Math.min(dau + 12 + n, dau + dai)));
      return s.replace(/\0+$/, '').trim() || undefined;
    }
    if (kieu === 'mluc' && dai >= 28) {
      const n = u32At(b, dau + 20);
      const off = u32At(b, dau + 24);
      let s = '';
      for (let k = 0; k + 1 < n && dau + off + k + 1 < b.length; k += 2) s += String.fromCharCode((b[dau + off + k] << 8) | b[dau + off + k + 1]);
      return s.replace(/\0+$/, '').trim() || undefined;
    }
    return undefined;
  }
  return undefined;
}

/* ================================================================================================
 * GIẢI ĐIỂM ẢNH — theo yêu cầu, từng lớp
 * ============================================================================================== */

async function giaiKenhLop(t: TaiLieuPsd, bg: BanGhiPsd, id: number, w: number, h: number): Promise<Uint8Array | null> {
  const k = bg._kenh.find((x) => x.id === id);
  if (!k || k.dai < 2 || w <= 0 || h <= 0) return null;
  const b = t._bytes;
  const nen = (b[k.batDau] << 8) | b[k.batDau + 1];
  return giaiKenh(nen, b.subarray(k.batDau + 2, k.batDau + k.dai), w, h);
}

/**
 * RGBA thẳng (không nhân alpha — đúng thứ `ImageData` nhận) của một lớp, cỡ `hop.w × hop.h`. `null` khi lớp
 * không có điểm ảnh. Thiếu kênh màu ⇒ 0; thiếu kênh trong suốt ⇒ đặc (lớp «Background»).
 */
export async function giaiDiemAnh(t: TaiLieuPsd, bg: BanGhiPsd): Promise<Uint8ClampedArray | null> {
  const { w, h } = bg.hop;
  if (!bg.coDiemAnh || w <= 0 || h <= 0) return null;
  const n = w * h;
  const out = new Uint8ClampedArray(n * 4);
  const a = await giaiKenhLop(t, bg, -1, w, h);
  if (t.cheDo === 'xam') {
    const g = await giaiKenhLop(t, bg, 0, w, h);
    for (let i = 0; i < n; i++) {
      const v = g ? g[i] : 0;
      out[4 * i] = v;
      out[4 * i + 1] = v;
      out[4 * i + 2] = v;
      out[4 * i + 3] = a ? a[i] : 255;
    }
    return out;
  }
  for (let ch = 0; ch < 3; ch++) {
    const p = await giaiKenhLop(t, bg, ch, w, h);
    if (p) for (let i = 0; i < n; i++) out[4 * i + ch] = p[i];
  }
  if (a) for (let i = 0; i < n; i++) out[4 * i + 3] = a[i];
  else for (let i = 0; i < n; i++) out[4 * i + 3] = 255;
  return out;
}

/** Kênh xám của mặt nạ người dùng, cỡ `matNa.hop`. */
export async function giaiMatNa(t: TaiLieuPsd, bg: BanGhiPsd): Promise<Uint8Array | null> {
  const m = bg.matNa;
  if (!m || m.hop.w <= 0 || m.hop.h <= 0) return null;
  const id = bg._kenh.some((k) => k.id === -3 && k.dai > 2) ? -3 : -2;
  return giaiKenhLop(t, bg, id, m.hop.w, m.hop.h);
}

/**
 * ẢNH GHÉP (Image Data, cuối file) thành RGBA — cho file phẳng. Kênh phẳng theo mặt phẳng; PackBits thì bảng số
 * byte của MỌI hàng MỌI kênh đứng trước (khác lớp: mỗi kênh một bảng).
 */
export async function giaiAnhGhep(t: TaiLieuPsd): Promise<Uint8ClampedArray | null> {
  const b = t._bytes;
  let o = t._ghep;
  if (o + 2 > b.length) return null;
  const nen = (b[o] << 8) | b[o + 1];
  o += 2;
  const { rong: w, cao: h } = t;
  const n = w * h;
  const soKenh = Math.min(t._soKenh, t.cheDo === 'xam' ? 2 : 4);
  const mat: Uint8Array[] = [];
  if (nen === 0) {
    for (let k = 0; k < soKenh; k++) {
      if (o + n > b.length) break;
      mat.push(b.subarray(o, o + n));
      o += n;
    }
  } else if (nen === 1) {
    const tong = t._soKenh * h;
    if (o + tong * 2 > b.length) throw new LoiPsd('hong', 'bảng PackBits ảnh ghép');
    const dem = new Uint16Array(tong);
    for (let i = 0; i < tong; i++) dem[i] = (b[o + 2 * i] << 8) | b[o + 2 * i + 1];
    let p = o + tong * 2;
    for (let k = 0; k < soKenh; k++) {
      const demK = dem.subarray(k * h, (k + 1) * h);
      mat.push(giaiRle(b, w, h, demK, p));
      for (let r = 0; r < h; r++) p += demK[r];
    }
  } else if (nen === 2 || nen === 3) {
    const raw = await giaiKenh(nen, b.subarray(o), w, h * soKenh);
    for (let k = 0; k < soKenh; k++) mat.push(raw.subarray(k * n, (k + 1) * n));
  } else {
    throw new LoiPsd('nen', `ảnh ghép nén ${nen}`);
  }
  if (mat.length === 0) return null;
  const out = new Uint8ClampedArray(n * 4);
  const xam = t.cheDo === 'xam';
  const alpha = t._alphaGhep ? (xam ? mat[1] : mat[3]) : undefined;
  for (let i = 0; i < n; i++) {
    const r = mat[0][i];
    out[4 * i] = r;
    out[4 * i + 1] = xam ? r : (mat[1]?.[i] ?? 0);
    out[4 * i + 2] = xam ? r : (mat[2]?.[i] ?? 0);
    out[4 * i + 3] = alpha ? alpha[i] : 255;
  }
  /* Kênh alpha của ảnh ghép Photoshop là «đã trộn với trắng» (matte): gỡ về màu thẳng để không viền trắng. */
  if (alpha) {
    for (let i = 0; i < n; i++) {
      const a = out[4 * i + 3];
      if (a === 0 || a === 255) continue;
      for (let ch = 0; ch < 3; ch++) {
        const v = out[4 * i + ch];
        out[4 * i + ch] = Math.round(((v - 255) * 255) / a + 255);
      }
    }
  }
  return out;
}
