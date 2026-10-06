/**
 * BẢN KHAI MỘT HIỆU ỨNG VIDEO MỚI — kiểu dữ liệu + phép chuẩn hoá chung (HM-KT-07 Pha A).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Trước khung bản khai, thêm MỘT hiệu ứng hình vào Fast Cut là sửa ÍT NHẤT SÁU chỗ rời nhau: trường trên
 * `VideoSegment` · bộ đọc `projectSchema` · `resolveClipAddIns` · mắt lọc trong `planAddIns` · tầng
 * shader của `xemThuMau` · một ô con dấu (`fingerprint.ts`) — cộng `segmentNeedsReencode` và bảng
 * thuộc tính. Mỗi chỗ là một bản chép tay của cùng câu «núm nào coi như tắt», và §K15 đã trả giá
 * hai lần cho đúng hạng lỗi ấy.
 *
 * Từ nay hiệu ứng video MỚI được khai MỘT lần, ở một file trong thư mục này, rồi ghi tên vào mảng
 * `HIEU_UNG_CO_SAN` của `index.ts` (mẫu đủ phần: `app/scripts/cut/hieuUngThu.ts` — hiệu ứng THỬ mà các
 * gate đăng ký để đi hết đường ống khi app chưa có hiệu ứng thật nào). Mọi chỗ còn lại đọc sổ: MỘT
 * trường `VideoSegment.hieuUng` (map id → tham số), MỘT ô con dấu (ô 23), MỘT điểm móc trong
 * `planAddIns`, MỘT vòng tầng trong lớp xem thử, MỘT nhóm «Hiệu ứng» tự dựng thanh trượt trong bảng
 * thuộc tính. Gate `check:cut:hieuung` kiểm từng bản khai đủ phần, identity rỗng, fixture
 * min/mặc định/max ghim chuỗi ffmpeg (`app/scripts/cut/fixtures/hieu_ung.json`), bậc nằm trong dải của
 * bảng bậc, nhãn không đụng nhau khi áp nhiều lần; `check:cut:xemthu:khop` tự sinh ca đo khớp cho mọi
 * hiệu ứng có shader.
 *
 * KHÔNG dời hiệu ứng CŨ (màu · da · LUT · mặt nạ · biến đổi…) vào khung — luật «cấm viết lại thứ
 * đang chạy đúng». Hai đường song song (cũ rải, mới qua khung) là cái giá có chủ ý, ghi ở
 * `WS-FAST-CUT.md`. Chuỗi TIẾNG không vào khung.
 *
 * Học khái niệm «hiệu ứng là dữ liệu + fixture ghim» từ Concat (`concat-effects/src/manifest.rs`,
 * sổ EFFECTS ở gốc repo Concat — AGPL-3, chỉ học ý, không chép dòng nào); kiểu mỏng học từ OpenCut bản cũ
 * (`apps/web/src/effects/types.ts`, MIT). Viết lại theo cách SKY.
 *
 * FILE NÀY THUẦN: không DOM, không store, không `invoke`, không import `engine/ffmpegArgs.ts` (người
 * gọi đưa phép viết số `so` qua ngữ cảnh — một nguồn cho cách argv viết số, và không mở vòng import).
 */

/** Một núm của hiệu ứng. Thang của thanh trượt = thang lưu trong file dự án (không đổi đơn vị). */
export interface ThamSoHieuUng {
  /** Khoá trong object tham số, bất biến (đổi tên = file dự án cũ mất núm). */
  readonly khoa: string;
  /** Nhãn — khoá i18n (câu tiếng Anh hiện trên màn). */
  readonly nhan: string;
  /** Lời giải thích (tooltip) — khoá i18n. Vắng = không tooltip. */
  readonly giaiThich?: string;
  readonly min: number;
  readonly max: number;
  readonly macDinh: number;
  /** Bước làm tròn khi đọc — một vị trí thanh trượt phải băm ra MỘT con dấu (bài học ô 10/18). */
  readonly buoc: number;
  /** Hai cực (−…+, núm ở giữa) — chỉ đổi dáng thanh trượt. */
  readonly haiCuc?: boolean;
}

/** Tham số của MỘT hiệu ứng, đã chuẩn hoá: đủ mọi khoá của `thamSo`, số nằm trong dải và đúng bước. */
export type GiaTriHieuUng = Readonly<Record<string, number>>;

/**
 * Cái LƯU trên clip (`VideoSegment.hieuUng`) và trong file dự án: id hiệu ứng → CHỈ những núm khác
 * mặc định. Không lưu núm ở mặc định vì cùng lý do `chinhMauCuaClip` bỏ núm 0: «kéo lên rồi trả về»
 * phải là CÙNG trạng thái với «chưa từng đụng». Id không có trong sổ (bản cài MỚI hơn đã thêm hiệu
 * ứng mà bản này chưa biết) được GIỮ nguyên lúc đọc và lưu lại y nguyên, nhưng không dựng mắt lọc nào,
 * không vào con dấu — mở bằng bản cũ rồi lưu không được làm mất việc của bản mới.
 */
export type HieuUngClip = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** Một hiệu ứng đi xuống exporter: id + tham số ĐẦY ĐỦ đã chuẩn hoá. Thứ tự mảng = thứ tự `bac`. */
export interface HieuUngAddIn {
  readonly id: string;
  readonly p: GiaTriHieuUng;
}

/** Ngữ cảnh dựng mắt lọc cho MỘT lần áp một hiệu ứng trong một filtergraph. */
export interface NguCanhFfmpeg {
  /** Nhãn vào (không ngoặc). */
  readonly vao: string;
  /** Nhãn ra mà chuỗi PHẢI dựng (không ngoặc). */
  readonly ra: string;
  /**
   * Nhãn RIÊNG của lần áp này — `hu<số>_<tên>`. Mọi nhãn trung gian PHẢI đi qua đây: cùng một hiệu
   * ứng áp hai lần trong một đồ thị (clip + lớp hiệu chỉnh sau này) mà dùng nhãn cố định là ffmpeg từ
   * chối cả đồ thị. Gate soi: mọi nhãn ngoài `vao`/`ra` phải mang tiền tố này.
   */
  nhan(ten: string): string;
  /** Viết một số vào argv — CHÍNH `num` của `engine/ffmpegArgs.ts` (4 chữ số, không mũ). */
  so(v: number): string;
  /**
   * Chiều cao khung (px) ở chỗ khe hiệu ứng — `probe` của `planAddIns`, vắng thì theo CÙNG quy ước của mịn
   * da / mặt nạ (1920). Cho mắt lọc không nhận biểu thức mà cần cỡ theo khổ (`gblur=sigma`, sức hạt):
   * bản khai quy «k · H/1080» ra px ở đây, và lớp xem thử quy cùng phép bằng `NguCanhXemThu.cao` của nó.
   * (HM-FC-12.)
   */
  readonly cao: number;
}

/** Ngữ cảnh vẽ xem thử (lớp WebGL2 của `xemThuMau.ts`). */
export interface NguCanhXemThu {
  /** Khổ đích vẽ (khổ xem thử, đã kẹp cạnh dài). */
  readonly rong: number;
  readonly cao: number;
  /** Viết số như argv — để hằng xem thử đi qua CÙNG phép làm tròn mà ffmpeg đọc. */
  so(v: number): string;
  /**
   * Thời điểm của khung đang vẽ (giây của media; 0 khi nguồn là ảnh tĩnh) — hạt giống cho hiệu ứng ĐỔI
   * THEO KHUNG (hạt phim): cùng khung ⇒ cùng hạt (vẽ lại không nhấp nháy khi dừng), khung sau ⇒ hạt mới
   * như `noise` cờ `t` của ffmpeg. (HM-FC-12.)
   */
  readonly giay: number;
}

/** Một bảng tra đưa vào shader: texture R8 `rong × cao`, đọc bằng `texelFetch(bang, ivec2(x, y), 0)`. */
export interface BangTraXemThu {
  readonly rong: number;
  readonly cao: number;
  readonly du: Uint8Array;
}

/**
 * Tầng xem thử của một hiệu ứng: MỘT lượt vẽ toàn khung.
 *
 * Shader nhận `uniform sampler2D anh` (RGB 8-bit — hình SAU tầng màu/LUT/lớp hiệu chỉnh, đúng chỗ
 * `planAddIns` chèn hiệu ứng), `uniform vec2 kho` (khổ đích, px), `uniform highp usampler2D bang`
 * nếu có bảng tra (R8UI), `in vec2 uv`, và ghi `out vec4 ra` RGB. Phải chép PHÉP NGUYÊN + phép cắt
 * của mắt lọc ffmpeg (luật C2 — `check:cut:xemthu:khop` đo), không chép công thức tài liệu.
 */
export interface ShaderXemThu {
  /** Mã GLSL ES 3.00 đầy đủ (`#version 300 es` …). Dịch một lần mỗi context. */
  readonly ma: string;
  /** Uniform float theo tham số. */
  dong(p: GiaTriHieuUng, ctx: NguCanhXemThu): Readonly<Record<string, number>>;
  /** Bảng tra theo tham số (vd bảng `lut2` 256×256) — cache theo `khoaBang`. */
  bang?(p: GiaTriHieuUng, ctx: NguCanhXemThu): BangTraXemThu;
  /** Khoá cache của bảng: hai tham số cùng khoá ⇒ cùng bảng. */
  khoaBang?(p: GiaTriHieuUng): string;
  /**
   * MÃ CÁC LƯỢT PHỤ theo tên (HM-FC-12) — cho hiệu ứng không vẽ được trong một lượt (làm mờ tách
   * ngang/dọc lặp nhiều lần của quầng sáng, halation). Dịch cùng lúc với `ma` (shader hỏng lộ ra ngay).
   */
  readonly maPhu?: Readonly<Record<string, string>>;
  /**
   * Chuỗi lượt phụ chạy TRƯỚC lượt chính, theo thứ tự: mỗi lượt là một tên trong `maPhu` + uniform `int`
   * riêng lượt. Mỗi lượt vẽ toàn khung vào một đích RGBA8 khổ xem; lượt i đọc `uniform sampler2D truoc` =
   * đầu ra lượt i−1 (lượt đầu: chính đầu vào `anh`), cùng `anh`, `bang`, `kho` và các uniform của `dong()`.
   * Lượt chính `ma` đọc thêm `truoc` = đầu ra lượt phụ cuối. Đích RGBA8 LƯỢNG TỬ 8-bit giữa các lượt — đúng
   * như mỗi mắt lọc ffmpeg ghi khung 8-bit, nên phép nguyên của từng mắt chép được từng lượt.
   */
  luotPhu?(p: GiaTriHieuUng, ctx: NguCanhXemThu): readonly LuotPhuXemThu[];
}

/** Một lượt phụ của tầng xem thử — xem `ShaderXemThu.luotPhu`. */
export interface LuotPhuXemThu {
  /** Tên trong `ShaderXemThu.maPhu`. */
  readonly ten: string;
  /** Uniform `int` riêng lượt (vd hướng làm mờ, bán kính). */
  readonly nguyen?: Readonly<Record<string, number>>;
}

/**
 * MỘT HIỆU ỨNG VIDEO MỚI — mọi thứ về nó ở một chỗ.
 *
 * `laIdentity(p)` = true ⇒ KHÔNG mắt lọc, KHÔNG ô con dấu, KHÔNG tầng xem thử, clip giữ `-c copy`.
 * Khung gọi nó trước mọi thứ khác; `ffmpeg`/`oConDau` chỉ được gọi với tham số KHÔNG identity.
 */
export interface DinhNghiaHieuUng {
  /** Id bất biến — khoá trong `VideoSegment.hieuUng`. Chữ + số, bắt đầu bằng chữ thường. */
  readonly id: string;
  /**
   * Tên trong CON DẤU (ô 23). Mặc định = id; đổi CÔNG THỨC mà giữ tham số thì đổi tên này (`toiGoc2`)
   * — cùng lẽ `min` → `min2` của ô 19: chỉ clip dùng hiệu ứng này phải cắt lại, không cả kho.
   */
  readonly tenConDau: string;
  /**
   * Bậc trong khe «hiệu ứng hình» của chuỗi lọc: nhỏ chạy trước. Phải nằm trong MỘT dải của `DAI_BAC`
   * (index.ts — bảng chép từ `docs/WS-FAST-CUT-XUAT.md` §1) và không trùng bậc hiệu ứng khác.
   */
  readonly bac: number;
  /** Tên nhóm con trong bảng thuộc tính — khoá i18n. */
  readonly nhan: string;
  /** Lời giải thích (chấm «?» cạnh tên) — khoá i18n. Vắng = không chấm. */
  readonly giaiThich?: string;
  readonly thamSo: readonly ThamSoHieuUng[];
  laIdentity(p: GiaTriHieuUng): boolean;
  /** Chuỗi mắt lọc (mỗi phần tử một chain, nối bằng `;` ở `buildCutArgs`) — từ `[vao]` tới `[ra]`. */
  ffmpeg(p: GiaTriHieuUng, ctx: NguCanhFfmpeg): string[];
  /** Tầng xem thử, hay `'chua-ve-duoc'` — khi ấy bảng thuộc tính NÓI RA điều đó (không nút giả). */
  readonly xemThu: ShaderXemThu | 'chua-ve-duoc';
  /**
   * Xem thử khớp file ra THEO CÁCH NÀO (gate `check:cut:xemthu:khop`). Vắng = từng điểm ảnh (PSNR, sàn sổ
   * 49,9 dB). `'thongKe'` = hiệu ứng NGẪU NHIÊN mà ffmpeg sinh bằng bộ số riêng (`noise`): không shader nào
   * chép được từng hạt, nên gate đo ĐỘ LỆCH CHUẨN của hạt (file ra so nguồn ↔ xem thử so nguồn) trong
   * ±10 % — và nói ra như vậy chứ không giả vờ khớp điểm ảnh. (HM-FC-12.)
   */
  readonly khopXemThu?: 'thongKe';
  /**
   * Khoá núm DUY NHẤT mở cổng identity (vd `luong` của tối góc — ba núm kia chỉ tạo hình cho một trường
   * nhân với 0). Có khai ⇒ bảng thuộc tính TẮT các núm còn lại khi hiệu ứng đang ở identity: kéo chúng
   * không đổi gì trên hình, và lúc thả `giaTriLuu` bỏ cả hiệu ứng nên thanh nảy về mặc định — một núm
   * «ăn» thao tác mà không nói gì. Vắng ⇒ mọi núm luôn bật. (HM-FC-12.)
   */
  readonly numMoCong?: string;
  /** Mẩu con dấu của hiệu ứng này (không kèm tên — khung ghép `tenConDau:`). Rỗng chỉ khi identity. */
  oConDau(p: GiaTriHieuUng): string;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP CHUẨN HOÁ — MỘT phép cho file dự án, con dấu, exporter, xem thử và bảng thuộc tính
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Làm tròn về bước của núm, rồi cắt đuôi dấu phẩy động (`0.30000000000000004` ⇒ `0.3`). */
function veBuoc(v: number, buoc: number): number {
  const r = Math.round(v / buoc) * buoc;
  return Number(r.toFixed(6));
}

/**
 * Tham số ĐẦY ĐỦ của một hiệu ứng từ một object thô (file dự án sửa tay, store, thanh trượt).
 * Ba luật của `chinhMauCuaClip`: kẹp vào dải · làm tròn về bước · số hỏng/vắng = mặc định. Khoá lạ bị
 * bỏ (duyệt theo `thamSo`, không theo `Object.keys` — thứ tự khoá JSON không được đổi con dấu).
 */
export function giaTriDayDu(dn: DinhNghiaHieuUng, raw: unknown): GiaTriHieuUng {
  const nguon = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const ra: Record<string, number> = {};
  for (const ts of dn.thamSo) {
    const v = nguon[ts.khoa];
    ra[ts.khoa] =
      typeof v === 'number' && Number.isFinite(v) ? veBuoc(Math.min(ts.max, Math.max(ts.min, v)), ts.buoc) : ts.macDinh;
  }
  return ra;
}

/** Phần LƯU của tham số: chỉ núm khác mặc định. `null` khi hiệu ứng ở identity (không lưu gì). */
export function giaTriLuu(dn: DinhNghiaHieuUng, p: GiaTriHieuUng): Readonly<Record<string, number>> | null {
  if (dn.laIdentity(p)) return null;
  const ra: Record<string, number> = {};
  for (const ts of dn.thamSo) if (p[ts.khoa] !== ts.macDinh) ra[ts.khoa] = p[ts.khoa];
  return ra;
}

/**
 * Mẩu con dấu MẶC ĐỊNH theo tham số: `khoa=giá trị` của mọi núm KHÁC mặc định, theo thứ tự `thamSo`.
 * Chỉ núm khác mặc định để một núm mới thêm sau (mặc định = hành vi cũ) không làm clip cũ stale oan.
 */
export function conDauTheoThamSo(dn: Pick<DinhNghiaHieuUng, 'thamSo'>, p: GiaTriHieuUng): string {
  return dn.thamSo
    .filter((ts) => p[ts.khoa] !== ts.macDinh)
    .map((ts) => `${ts.khoa}=${p[ts.khoa]}`)
    .join(',');
}

/** Tham số ở MẶC ĐỊNH của mọi núm. */
export function giaTriMacDinh(dn: Pick<DinhNghiaHieuUng, 'thamSo'>): GiaTriHieuUng {
  return Object.fromEntries(dn.thamSo.map((ts) => [ts.khoa, ts.macDinh]));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * KIỂM MỘT BẢN KHAI — gate `check:cut:hieuung` gọi, và đối chứng dương của nó gọi với bản hỏng
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Id hiệu ứng và khoá núm: chữ + số, bắt đầu bằng chữ thường (an toàn cho nhãn ffmpeg lẫn khoá JSON). */
export const ID_HIEU_UNG_HOP_LE = /^[a-z][A-Za-z0-9]*$/;

/**
 * Trả danh sách LỖI của một bản khai (rỗng = đủ phần). Chạy lúc gate, không lúc app chạy — bản khai là
 * mã nguồn, không phải dữ liệu người dùng; `tsc` đã bắt phần lớn, hàm này bắt phần `tsc` không thấy
 * (định nghĩa dựng bằng `as never`, dải núm vô lý, identity không rỗng).
 */
export function kiemDinhNghia(dn: DinhNghiaHieuUng): string[] {
  const loi: string[] = [];
  const x = dn as Partial<DinhNghiaHieuUng>;
  if (typeof x.id !== 'string' || !ID_HIEU_UNG_HOP_LE.test(x.id)) loi.push(`id «${String(x.id)}» không hợp lệ`);
  if (typeof x.tenConDau !== 'string' || !ID_HIEU_UNG_HOP_LE.test(x.tenConDau)) loi.push('thiếu/sai tenConDau');
  if (typeof x.bac !== 'number' || !Number.isInteger(x.bac) || x.bac <= 0) loi.push('bac phải là số nguyên dương');
  if (typeof x.nhan !== 'string' || !x.nhan) loi.push('thiếu nhan');
  if (typeof x.laIdentity !== 'function') loi.push('thiếu laIdentity');
  if (typeof x.ffmpeg !== 'function') loi.push('thiếu ffmpeg');
  if (typeof x.oConDau !== 'function') loi.push('thiếu oConDau');
  if (x.xemThu !== 'chua-ve-duoc' && (typeof x.xemThu !== 'object' || x.xemThu === null || typeof x.xemThu.ma !== 'string' || typeof x.xemThu.dong !== 'function')) {
    loi.push("thiếu xemThu (shader hoặc 'chua-ve-duoc')");
  }
  if (x.numMoCong !== undefined && !(x.thamSo ?? []).some((ts) => ts.khoa === x.numMoCong)) loi.push(`numMoCong «${x.numMoCong}» không phải khoá núm nào`);
  if (typeof x.xemThu === 'object' && x.xemThu !== null && typeof x.xemThu.luotPhu === 'function' && !x.xemThu.maPhu) loi.push('có luotPhu mà thiếu maPhu');
  if (!Array.isArray(x.thamSo) || x.thamSo.length === 0) {
    loi.push('thamSo rỗng');
    return loi;
  }
  const daCo = new Set<string>();
  for (const ts of x.thamSo) {
    if (!ID_HIEU_UNG_HOP_LE.test(ts.khoa) || daCo.has(ts.khoa)) loi.push(`khoá núm «${ts.khoa}» sai hoặc trùng`);
    daCo.add(ts.khoa);
    if (!(ts.min < ts.max)) loi.push(`núm ${ts.khoa}: min ≥ max`);
    if (!(ts.macDinh >= ts.min && ts.macDinh <= ts.max)) loi.push(`núm ${ts.khoa}: mặc định ngoài dải`);
    if (!(ts.buoc > 0) || veBuoc(ts.macDinh, ts.buoc) !== ts.macDinh) loi.push(`núm ${ts.khoa}: mặc định lệch bước`);
    /* Hai mút lệch bước ⇒ «kẹp rồi làm tròn» đẩy số RA NGOÀI dải (max 0,25 bước 0,1 ⇒ 0,3). */
    if (ts.buoc > 0 && (veBuoc(ts.min, ts.buoc) !== ts.min || veBuoc(ts.max, ts.buoc) !== ts.max)) loi.push(`núm ${ts.khoa}: min/max lệch bước`);
    if (typeof ts.nhan !== 'string' || !ts.nhan) loi.push(`núm ${ts.khoa}: thiếu nhãn`);
  }
  if (loi.length > 0) return loi;
  /* Mặc định PHẢI là identity: «thêm hiệu ứng vào app» không được đổi một byte của clip nào. */
  const md = giaTriMacDinh(x as DinhNghiaHieuUng);
  if (!(x.laIdentity as DinhNghiaHieuUng['laIdentity'])(md)) loi.push('mặc định không phải identity');
  return loi;
}
