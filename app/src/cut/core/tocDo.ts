/**
 * TỐC ĐỘ CLIP — port module `retime` của OpenCut Classic (FC-0/FC-1, gói E, 10/09/2026).
 *
 * NGUỒN: `github.com/OpenCut-app/opencut-classic` @ `cf5e79e919144200294fb9fed22a222592a0aeea`
 * (MIT, © 2025-2026 OpenCut) — `apps/web/src/retime/{rate,resolve,split,presets}.ts` + hai file
 * test. Sổ giấy phép chính thức — SHA pin, khối lấy, khối KHÔNG lấy và vì sao — ở
 * `docs/WS-FAST-CUT-TIMELINE.md` §3.1.
 *
 * HAI CHỖ CỐ Ý KHÁC UPSTREAM:
 *   · dải 0,25…4× (OpenCut 0,01…5) — «rate cố định 0.25×–4×»;
 *   · `giuCaoDo` mặc định TRUE (OpenCut `maintainPitch` mặc định false) — «preserve pitch bật mặc định».
 *
 * MỘT ÁNH XẠ CHO CẢ TIMELINE LẪN XUẤT (brief: «một time mapping chung»):
 *   giâyNguồn = startTime + giâyClipTrênTimeline × rate  ·  độ dài timeline = (end − start) / rate.
 * Mọi nơi đọc «clip dài bao nhiêu» / «giây timeline này là giây nào của nguồn» đi qua
 * `segmentQueries.ts` + `store/timeMap.ts`, và hai file ấy gọi vào đây — không ai tự nhân chia.
 *
 * KHÔNG có reverse (FC-5): rate luôn dương. Freeze là `core/giuKhung.ts` (HM-FC-07). RAMP (HM-FC-08,
 * 24/09) là trường tuỳ chọn `duong` — xem khối «ĐƯỜNG TỐC ĐỘ» cuối file: vắng ⇒ mọi hàm ở đây chạy đúng
 * biểu thức cũ từng bit; có ⇒ `rate` là tốc độ TRUNG BÌNH (diện tích dưới đường) nên mọi phép «clip dài
 * bao nhiêu» vẫn đúng, còn phép «giây này là khung nào» đi qua `giayNguonTheoDuong`/`giayRaTheoDuong`.
 */

export interface TocDoClip {
  /** Bội số tốc độ, 0,25…4. 1 = như nguồn. Có `duong` ⇒ tốc độ TRUNG BÌNH của đường (`tbDuong`), do
   *  `chuanTocDo` ghi — không ai tự đặt. */
  rate: number;
  /** Giữ cao độ khi đổi tốc độ (atempo / preservesPitch). Mặc định true. Có `duong` ⇒ luôn true. */
  giuCaoDo: boolean;
  /** HM-FC-08: ĐƯỜNG TỐC ĐỘ (speed ramp) — các điểm `(x, v)` nối thẳng, đã chuẩn hoá (`chuanDuongTocDo`).
   *  Vắng = tốc độ hằng `rate` (mọi clip trước 24/09). Chỉ clip trên track chính mang trường này; B-roll
   *  và dải nhạc đi qua `tocDoHangSo` nên không bao giờ giữ nó. */
  duong?: readonly DiemTocDo[];
}

export const TOC_DO_MIN = 0.25;
export const TOC_DO_MAX = 4;
export const TOC_DO_MAC_DINH = 1;
/** Bốn nấc trên thanh chọn. */
export const TOC_DO_NAC: readonly number[] = Object.freeze([0.5, 1, 1.5, 2]);
/** Sai số so «bằng 1×» — số thập phân từ ô nhập đi qua parse. */
const EPS = 1e-6;

/** OpenCut `clampRetimeRate`: không hữu hạn / ≤ 0 ⇒ mặc định; ngoài dải ⇒ kẹp. */
export function kepTocDo(rate: unknown): number {
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return TOC_DO_MAC_DINH;
  return Math.min(Math.max(rate, TOC_DO_MIN), TOC_DO_MAX);
}

/** Rate hiệu dụng của một clip — vắng `tocDo` là 1×. Đây là hàm MỌI phép ánh xạ phải gọi.
 *  HM-FC-08: clip có đường tốc độ ⇒ tốc độ TRUNG BÌNH tính LẠI từ chính đường (không tin số `rate` đã lưu —
 *  một nguồn sự thật): bề dài trên thước = đoạn nguồn / trung bình, khớp đúng `giayRaTheoDuong(…, S)`. */
export function rateCuaClip(clip: { tocDo?: (Pick<TocDoClip, 'rate'> & Partial<TocDoClip>) | null } | null | undefined): number {
  const td = clip?.tocDo;
  // Lối tắt «vắng ⇒ 1×» (đa số clip): đúng số `kepTocDo(1)` từng bit, và bù phép đọc `duong` cho đường nóng.
  if (!td) return TOC_DO_MAC_DINH;
  if (td.duong) return tbDuong(td.duong);
  return kepTocDo(td.rate ?? TOC_DO_MAC_DINH);
}

/**
 * GIÂY THỨ MẤY TRONG FILE B-ROLL, tại giây `now` trên thước — MỘT phép cộng, và đúng phép cộng
 * mà `resolveClipAddIns` dùng để tính `sourceInSec` cho ffmpeg.
 *
 * Nó là một phép CỘNG chứ không phải một tích phân tốc độ vì B-roll chạy 1× bất kể clip nền chạy
 * bao nhiêu — xem khối «B-ROLL KHÔNG BỊ CUỐN THEO TỐC ĐỘ» trong `planAddIns`. Ở đây (không còn trong
 * `VideoPlayer.tsx`) để bàn đo «xem thử ≡ file ra» tua B-roll bằng CHÍNH phép của khung xem (R10).
 */
export function giayTrongBroll(ov: { sourceInSec?: number; startTime: number; tocDo?: TocDoClip | null }, now: number): number {
  return Math.max(0, (ov.sourceInSec ?? 0) + (now - ov.startTime) * rateCuaClip(ov));
}

export function laTocDoThuong(tocDo: TocDoClip | null | undefined): boolean {
  // HM-FC-08: đường tốc độ đã chuẩn hoá không bao giờ phẳng (`chuanDuongTocDo`) — có đường là có ramp,
  // kể cả khi trung bình đúng bằng 1×.
  if (tocDo?.duong) return false;
  return Math.abs(kepTocDo(tocDo?.rate ?? 1) - 1) < EPS;
}

/** OpenCut `getSourceTimeAtClipTime`: giây trong NGUỒN kể từ `startTime`, tại giây thứ `clipSec` trên timeline (tính từ đầu clip). */
export function giayNguonTaiGiayClip(clipSec: number, rate: number): number {
  return clipSec * kepTocDo(rate);
}

/** OpenCut `getClipTimeAtSourceTime`: giây trên timeline (tính từ đầu clip) ứng với `sourceSec` kể từ `startTime`. */
export function giayClipTaiGiayNguon(sourceSec: number, rate: number): number {
  return sourceSec / kepTocDo(rate);
}

/** OpenCut `getTimelineDurationForSourceSpan`: đoạn nguồn dài `span` chiếm bao nhiêu giây timeline. `span ≤ 0 ⇒ 0`. */
export function doDaiTimelineCuaDoanNguon(span: number, rate: number): number {
  if (!(span > 0)) return 0;
  return span / kepTocDo(rate);
}

/** OpenCut `buildConstantRetime` — `giuCaoDo` mặc định TRUE (khác upstream). */
export function tocDoHangSo(rate: number, giuCaoDo: boolean = true): TocDoClip {
  return { rate: kepTocDo(rate), giuCaoDo };
}

/**
 * Chuỗi `atempo` cho ffmpeg: một mắt `atempo` chỉ nhận 0,5…100, nên 0,25× phải là hai mắt 0,5×.
 * Trả mảng rỗng khi 1×. Dùng khi `giuCaoDo`; tắt giữ cao độ thì `chuoiDoiCaoDo`.
 */
export function chuoiAtempo(rate: number): string[] {
  let r = kepTocDo(rate);
  const buoc: string[] = [];
  while (r < 0.5 - EPS) {
    buoc.push('atempo=0.5');
    r /= 0.5;
  }
  while (r > 2 + EPS) {
    buoc.push('atempo=2');
    r /= 2;
  }
  if (Math.abs(r - 1) >= EPS) buoc.push(`atempo=${Number(r.toFixed(6))}`);
  return buoc;
}

/**
 * Tắt giữ cao độ: đổi tần số mẫu rồi lấy mẫu lại — tiếng cao/thấp theo tốc độ như băng từ.
 * ĐƯA VỀ 48 kHz TRƯỚC: `asetrate` chỉ nhận một con số, và nguồn 44,1 kHz (đo 10/09: fixture
 * `sine` mặc định 44 100) bị nó coi là 96 000 ⇒ 2,18× thay vì 2× — tiếng ngắn hơn hình 0,16 s.
 */
export function chuoiDoiCaoDo(rate: number, sampleRate: number = 48000): string[] {
  const r = kepTocDo(rate);
  if (Math.abs(r - 1) < EPS) return [];
  return [`aresample=${sampleRate}`, `asetrate=${Math.round(sampleRate * r)}`, `aresample=${sampleRate}`];
}

/** Ô con dấu (ô 21): rỗng khi 1× (clip cũ không stale), `2.000p` = 2× giữ cao độ, `0.500r` = 0,5× không giữ.
 *  HM-FC-08: có đường ⇒ `0.888p@0,1;0.35,1;0.5,0.25;0.65,1;1,1` (trung bình + các điểm đã chuẩn hoá) — clip
 *  không ramp giữ đúng chuỗi cũ từng ký tự. */
export function digestTocDo(tocDo: TocDoClip | null | undefined): string {
  if (laTocDoThuong(tocDo)) return '';
  if (tocDo?.duong) return `${tbDuong(tocDo.duong).toFixed(3)}p@${tocDo.duong.map((d) => `${d.x},${d.v}`).join(';')}`;
  return `${kepTocDo(tocDo?.rate).toFixed(3)}${tocDo?.giuCaoDo === false ? 'r' : 'p'}`;
}

/** Nhãn ngắn trên thẻ clip: `2×`, `0.5×`, `1.5×`. */
export function nhanTocDo(rate: number): string {
  const r = kepTocDo(rate);
  return `${Number(r.toFixed(2))}×`;
}

// ─────────────────────────────────────────────────────────────────────────────
// ĐƯỜNG TỐC ĐỘ (speed ramp) — HM-FC-08, 24/09
// ─────────────────────────────────────────────────────────────────────────────
/*
 * THAM KHẢO repo Concat (AGPL-3.0) — mô-đun retime của concat-core (`SpeedCurve`: điểm `(x, tốc độ)` nối
 * thẳng, `consumed` = diện tích hình thang) và bảng preset của concat-project. Học công thức rồi VIẾT LẠI
 * theo cách SKY: preset là dữ liệu số, diện tích dưới đường là toán. Khác Concat có chủ đích:
 *   · dải tốc độ của đường = dải của tốc độ hằng (0,25…4) — khung xem không bao giờ phải phát ngoài dải nó đã
 *     phát được, và tiếng đi tối đa hai mắt `atempo` (√tempo mỗi mắt); «Jump Cut» của Concat vọt tới 6× nên
 *     đỉnh hạ về 4×;
 *   · tiếng KHÔNG chẻ khúc rồi nối (Concat: khúc 0,1 s, mỗi khúc một `atempo` mới ⇒ pha đứt ở mối) mà là
 *     MỘT mắt `atempo` chạy liền, đổi `tempo` bằng lệnh `asendcmd` tại các mốc nguồn đã canh lưới mẫu;
 *   · hình KHÔNG dựng lại từng khung (Concat `plan_frame`) mà là MỘT `setpts` theo hàm ngược đóng (căn bậc hai
 *     trên từng đoạn thẳng) đặt ở ĐẦU nhánh hình — xem `planAddIns`.
 *
 * ĐƠN VỊ: `x` là PHẦN của bề dài FOOTAGE trên thước (0 = đầu, 1 = đuôi; phần giữ khung đứng ngoài), `v` là
 * tốc độ tại đó. Đường lưu theo phần nên tỉa/nới clip giữ nguyên HÌNH DÁNG, và preset áp được lên clip bất kỳ.
 * Clip có đoạn nguồn S giây nằm L = S / tb giây trên thước (tb = `tbDuong`); tới giây ra t (0…L) clip đã tiêu
 * `L × tieuThuTaiX(t / L)` giây nguồn — hình thang, chính xác, không lấy mẫu.
 */

export interface DiemTocDo {
  /** Vị trí theo PHẦN của bề dài footage trên thước, 0…1. */
  x: number;
  /** Tốc độ tại đó, 0,25…4. */
  v: number;
}

/** Trần số điểm một đường — đủ cho mọi preset (tối đa 7) và một đường tuỳ chỉnh; quá trần ⇒ đường hỏng. */
export const DUONG_TOC_DO_TOI_DA_DIEM = 16;

export type IdDuongMau = 'montage' | 'hero' | 'bullet' | 'jumpCut' | 'flashIn' | 'flashOut';

export interface DuongMau {
  id: IdDuongMau;
  /** Nhãn tiếng Anh — khoá i18n (`i18n.cut.ts`). */
  ten: string;
  diem: readonly DiemTocDo[];
}

const d = (x: number, v: number): DiemTocDo => Object.freeze({ x, v });

/** Sáu preset theo tên dân dựng phim quen (thứ tự menu). Số của Concat, trừ đỉnh Jump Cut (6× ⇒ 4×). */
export const DUONG_TOC_DO_MAU: readonly DuongMau[] = Object.freeze([
  // Nhanh rồi thở, hai lần: nhịp dồn dập của đoạn dựng nhanh.
  { id: 'montage', ten: 'Montage', diem: Object.freeze([d(0, 1), d(0.2, 2), d(0.35, 0.5), d(0.5, 2), d(0.65, 0.5), d(0.8, 2), d(1, 1)]) },
  // Bình thường vào, chậm hẳn ở giữa (trao nhẫn, nụ hôn), bình thường ra.
  { id: 'hero', ten: 'Hero', diem: Object.freeze([d(0, 1), d(0.35, 1), d(0.5, 0.25), d(0.65, 1), d(1, 1)]) },
  // Nhanh, phanh gấp về chậm, bật lại nhanh.
  { id: 'bullet', ten: 'Bullet', diem: Object.freeze([d(0, 3), d(0.4, 3), d(0.5, 0.3), d(0.6, 3), d(1, 3)]) },
  // Bình thường, vọt qua một quãng ở giữa.
  { id: 'jumpCut', ten: 'Jump Cut', diem: Object.freeze([d(0, 1), d(0.45, 1), d(0.5, 4), d(0.55, 1), d(1, 1)]) },
  // Lao vào nhanh rồi lắng về bình thường.
  { id: 'flashIn', ten: 'Flash In', diem: Object.freeze([d(0, 4), d(0.2, 4), d(0.35, 1), d(1, 1)]) },
  // Bình thường rồi lao ra.
  { id: 'flashOut', ten: 'Flash Out', diem: Object.freeze([d(0, 1), d(0.65, 1), d(0.8, 4), d(1, 4)]) },
] as DuongMau[]);

/** Làm tròn 9 chữ số: con dấu/file lưu ổn định, mà nhát cắt giữa dốc (điểm x/xc lẻ) vẫn tái tạo ánh xạ tới ~1e-9 s. */
const lam9 = (n: number) => Number(n.toFixed(9));

/**
 * CHUẨN HOÁ một đường từ bất cứ đâu (store, file dự án, preset): bỏ điểm không phải số, kẹp `x` vào 0…1 và
 * `v` vào 0,25…4, làm tròn 9 chữ số (con dấu và file lưu ổn định), xếp theo `x`, trùng `x` giữ điểm SAU,
 * neo hai đầu (điểm đầu kéo về x = 0, điểm cuối kéo tới x = 1 với cùng tốc độ).
 * `null` khi: không phải mảng · không còn điểm nào · quá `DUONG_TOC_DO_TOI_DA_DIEM` · đường PHẲNG (mọi `v`
 * bằng nhau — đó là tốc độ hằng, `chuanTocDo` hạ nó về `rate` để argv trùng byte clip không ramp).
 */
export function chuanDuongTocDo(raw: unknown): DiemTocDo[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > DUONG_TOC_DO_TOI_DA_DIEM) return null;
  const diem: DiemTocDo[] = [];
  for (const p of raw) {
    if (typeof p !== 'object' || p === null) continue;
    const { x, v } = p as { x?: unknown; v?: unknown };
    if (typeof x !== 'number' || typeof v !== 'number' || !Number.isFinite(x) || !Number.isFinite(v) || v <= 0) continue;
    diem.push({ x: lam9(Math.min(Math.max(x, 0), 1)), v: lam9(kepTocDo(v)) });
  }
  if (diem.length === 0) return null;
  diem.sort((a, b) => a.x - b.x);
  const gon: DiemTocDo[] = [];
  for (const p of diem) {
    if (gon.length > 0 && gon[gon.length - 1].x === p.x) gon[gon.length - 1] = p;
    else gon.push(p);
  }
  if (gon[0].x > 0) gon.unshift({ x: 0, v: gon[0].v });
  if (gon[gon.length - 1].x < 1) gon.push({ x: 1, v: gon[gon.length - 1].v });
  if (gon.every((p) => Math.abs(p.v - gon[0].v) < EPS)) return null;
  return gon;
}

/**
 * CHUẨN HOÁ CẢ TRƯỜNG `tocDo` của clip — cửa duy nhất mà store, luật cập nhật và bộ đọc dự án đi qua.
 * Không đường (hay đường hỏng) ⇒ ĐÚNG `tocDoHangSo(rate, giuCaoDo)` như trước HM-FC-08. Đường phẳng ⇒ tốc độ
 * hằng bằng chính tốc độ ấy. Đường thật ⇒ `rate` = trung bình, `giuCaoDo` = true (ramp chỉ đi đường `atempo`).
 */
export function chuanTocDo(tocDo: { rate: number; giuCaoDo?: boolean; duong?: unknown }): TocDoClip {
  const giu = tocDo.giuCaoDo !== false;
  if (tocDo.duong === undefined || tocDo.duong === null) return tocDoHangSo(tocDo.rate, giu);
  const duong = chuanDuongTocDo(tocDo.duong);
  if (duong) return { rate: tbDuong(duong), giuCaoDo: true, duong };
  const phang = Array.isArray(tocDo.duong) ? chuanPhang(tocDo.duong) : null;
  return tocDoHangSo(phang ?? tocDo.rate, giu);
}

/** Tốc độ của một đường phẳng hợp lệ (mọi điểm cùng `v`), hay `null`. */
function chuanPhang(raw: unknown[]): number | null {
  const vs = raw
    .map((p) => (typeof p === 'object' && p !== null ? (p as { v?: unknown }).v : undefined))
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  if (vs.length === 0 || vs.length > DUONG_TOC_DO_TOI_DA_DIEM) return null;
  const v0 = lam9(kepTocDo(vs[0]));
  return vs.every((v) => Math.abs(lam9(kepTocDo(v)) - v0) < EPS) ? v0 : null;
}

/** Tốc độ tại `x` (0…1) — nội suy thẳng giữa hai điểm kề. */
export function tocDoTaiX(duong: readonly DiemTocDo[], x: number): number {
  const xx = Math.min(Math.max(x, 0), 1);
  for (let i = 0; i + 1 < duong.length; i++) {
    const a = duong[i];
    const b = duong[i + 1];
    if (xx <= b.x) return b.x <= a.x ? b.v : a.v + ((b.v - a.v) * (xx - a.x)) / (b.x - a.x);
  }
  return duong[duong.length - 1].v;
}

/** Diện tích dưới đường từ 0 tới `x` — phần nguồn đã tiêu (đơn vị: bề dài footage × tốc độ). Hình thang, chính xác. */
export function tieuThuTaiX(duong: readonly DiemTocDo[], x: number): number {
  const xx = Math.min(Math.max(x, 0), 1);
  let dt = 0;
  for (let i = 0; i + 1 < duong.length; i++) {
    const a = duong[i];
    const b = duong[i + 1];
    if (xx <= a.x) break;
    const den = Math.min(xx, b.x);
    const vDen = den >= b.x ? b.v : tocDoTaiX(duong, den);
    dt += ((den - a.x) * (a.v + vDen)) / 2;
    if (xx <= b.x) break;
  }
  return dt;
}

/** Tốc độ TRUNG BÌNH = diện tích cả đường. Đây là `rate` của clip có ramp. */
export function tbDuong(duong: readonly DiemTocDo[]): number {
  return tieuThuTaiX(duong, 1);
}

/**
 * Chiều NGƯỢC của `tieuThuTaiX`: đã tiêu `c` thì đang ở `x` nào. Trên đoạn thẳng v = v0 + k·δ, diện tích
 * c = v0·δ + k·δ²/2 ⇒ δ = 2c / (v0 + √(v0² + 2kc)) — dạng này không chia cho k nên đoạn phẳng (k = 0) đi chung.
 */
export function xTaiTieuThu(duong: readonly DiemTocDo[], c: number): number {
  let conLai = Math.max(0, c);
  for (let i = 0; i + 1 < duong.length; i++) {
    const a = duong[i];
    const b = duong[i + 1];
    const rong = b.x - a.x;
    if (rong <= 0) continue;
    const dienTich = (rong * (a.v + b.v)) / 2;
    if (conLai <= dienTich || i + 2 === duong.length) {
      const k = (b.v - a.v) / rong;
      const delta = (2 * conLai) / (a.v + Math.sqrt(Math.max(0, a.v * a.v + 2 * k * conLai)));
      return Math.min(b.x, a.x + delta);
    }
    conLai -= dienTich;
  }
  return 1;
}

/**
 * GIÂY NGUỒN (tính từ `startTime`) tại giây RA `t` của phần footage, trên clip có đoạn nguồn `S` giây.
 * Ngoài [0, L]: ngoại suy thẳng theo tốc độ của đầu/đuôi (cùng lẽ «ngoài clip: ngoại suy» của `giayNguonTaiThuoc`).
 */
export function giayNguonTheoDuong(duong: readonly DiemTocDo[], S: number, t: number): number {
  const tb = tbDuong(duong);
  const L = S / tb;
  if (!(L > 0)) return t * tb;
  if (t <= 0) return t * duong[0].v;
  if (t >= L) return S + (t - L) * duong[duong.length - 1].v;
  return L * tieuThuTaiX(duong, t / L);
}

/** Chiều ngược: giây RA (tính từ đầu footage) của giây nguồn `s` (tính từ `startTime`). */
export function giayRaTheoDuong(duong: readonly DiemTocDo[], S: number, s: number): number {
  const tb = tbDuong(duong);
  const L = S / tb;
  if (!(L > 0)) return s / tb;
  if (s <= 0) return s / duong[0].v;
  if (s >= S) return L + (s - S) / duong[duong.length - 1].v;
  return L * xTaiTieuThu(duong, s / L);
}

/**
 * CHẺ ĐƯỜNG tại `xc` (0…1) cho nhát cắt: nửa trái là đường trên [0, xc], nửa phải trên [xc, 1], mỗi nửa kéo
 * giãn lại về 0…1. Hai nửa tái tạo ĐÚNG ánh xạ cũ (không quy về trung bình như Concat): nửa trái có đoạn
 * nguồn L·C(xc) và trung bình C(xc)/xc ⇒ dài L·xc — đúng chỗ nhát cắt. Nửa phẳng ⇒ `null` (tốc độ hằng — người
 * gọi dùng `chuanTocDo` để hạ về `rate`).
 */
export function cheDuongTocDo(duong: readonly DiemTocDo[], xc: number): { trai: DiemTocDo[]; phai: DiemTocDo[] } {
  const x = Math.min(Math.max(xc, 0), 1);
  const vc = tocDoTaiX(duong, x);
  const trai = [...duong.filter((p) => p.x < x), { x, v: vc }].map((p) => ({ x: x > 0 ? p.x / x : 0, v: p.v }));
  const phai = [{ x, v: vc }, ...duong.filter((p) => p.x > x)].map((p) => ({ x: x < 1 ? (p.x - x) / (1 - x) : 1, v: p.v }));
  return { trai, phai };
}

/** Nhận diện preset của một đường đã chuẩn hoá — `null` là đường tuỳ chỉnh. */
export function duongMauCua(duong: readonly DiemTocDo[] | null | undefined): IdDuongMau | null {
  if (!duong) return null;
  const mau = DUONG_TOC_DO_MAU.find(
    (m) => m.diem.length === duong.length && m.diem.every((p, i) => Math.abs(p.x - duong[i].x) < 1e-9 && Math.abs(p.v - duong[i].v) < 1e-9),
  );
  return mau?.id ?? null;
}

/*
 * SỬA TAY ĐƯỜNG (HM-FC-08 lát 2, W03 — «Tuỳ chỉnh»): bốn phép thuần mà bộ sửa đồ thị của bảng clip gọi. Chúng
 * trả mảng THÔ; cửa ghi vẫn là `chuanTocDo` (store, luật `toc-do`) — nên một đường sửa tay đi đúng con đường của
 * preset: kẹp, neo, trung bình, con dấu, file ra. Số làm tròn ở đây (x 0,001 · v 0,01) để con dấu không đổi theo
 * từng pixel rê chuột.
 */
/** Khoảng tối thiểu giữa hai điểm kề khi sửa tay (phần bề dài footage) — chuẩn hoá gộp điểm trùng `x`. */
export const DUONG_KHOANG_TOI_THIEU = 0.02;
const lamX = (n: number) => Math.round(n * 1000) / 1000;
const lamV = (n: number) => Math.round(kepTocDo(n) * 100) / 100;

/** Dời điểm `i`: hai đầu giữ `x` (0 và 1), điểm giữa kẹp giữa hai điểm kề; `v` kẹp 0,25…4. */
export function suaDiemDuong(duong: readonly DiemTocDo[], i: number, sua: { x?: number; v?: number }): DiemTocDo[] {
  const ra = duong.map((p) => ({ x: p.x, v: p.v }));
  const p = ra[i];
  if (!p) return ra;
  if (sua.v !== undefined && Number.isFinite(sua.v)) p.v = lamV(sua.v);
  if (sua.x !== undefined && Number.isFinite(sua.x) && i > 0 && i < ra.length - 1) {
    const tu = ra[i - 1].x + DUONG_KHOANG_TOI_THIEU;
    const den = ra[i + 1].x - DUONG_KHOANG_TOI_THIEU;
    p.x = tu <= den ? lamX(Math.min(Math.max(sua.x, tu), den)) : p.x;
  }
  return ra;
}

/** Thêm một điểm tại `x` NGAY TRÊN đường (ánh xạ chưa đổi cho tới khi kéo nó). `null` khi đầy hay sát điểm có sẵn. */
export function themDiemDuong(duong: readonly DiemTocDo[], x: number): DiemTocDo[] | null {
  if (duong.length >= DUONG_TOC_DO_TOI_DA_DIEM || !Number.isFinite(x)) return null;
  const xm = lamX(Math.min(Math.max(x, 0), 1));
  if (duong.some((p) => Math.abs(p.x - xm) < DUONG_KHOANG_TOI_THIEU)) return null;
  const moi = { x: xm, v: lamV(tocDoTaiX(duong, xm)) };
  return [...duong.map((p) => ({ x: p.x, v: p.v })), moi].sort((a, b) => a.x - b.x);
}

/** Bỏ điểm giữa `i`; hai đầu không bỏ được (`null`). Còn lại phẳng ⇒ `chuanTocDo` hạ về tốc độ hằng. */
export function boDiemDuong(duong: readonly DiemTocDo[], i: number): DiemTocDo[] | null {
  if (i <= 0 || i >= duong.length - 1) return null;
  return duong.filter((_, k) => k !== i).map((p) => ({ x: p.x, v: p.v }));
}

/** Đường khởi đầu khi chọn «Tuỳ chỉnh» trên clip CHƯA có đường: giữ tốc độ đang có ở hai đầu, chậm một nửa ở giữa. */
export function duongTuyChinhMoi(rate: number): DiemTocDo[] {
  const r = lamV(rate);
  const giua = r > TOC_DO_MIN ? lamV(Math.max(TOC_DO_MIN, r / 2)) : lamV(r * 2);
  return [{ x: 0, v: r }, { x: 0.5, v: giua }, { x: 1, v: r }];
}

/** Số cho biểu thức ffmpeg của đường: 6 chữ số (hệ số `a` của clip dài nhỏ cỡ 1e-3 — 4 chữ số là mất nghĩa). */
const so6 = (n: number) => (Number.isFinite(n) ? String(Number(n.toFixed(6))) : '0');

/**
 * `setpts` CỦA ĐƯỜNG — biểu thức giây RA theo `T` (giây nguồn của khung, đồng hồ đã ghim về 0), hàm NGƯỢC đóng
 * của diện tích: đoạn i (nguồn [sb_i, sb_{i+1}), ra bắt đầu ob_i) cho ob_i + 2(T−sb_i)/(v_i + √(v_i² + a_i(T−sb_i)))
 * với a_i = 2k_i/L; đoạn phẳng rút về ob_i + (T−sb_i)/v_i. Sau đuôi nguồn: ngoại suy theo tốc độ cuối (luồng vào
 * chạy tiếp quá `endTime` — `-t`/`trim` cắt sau). Trả chuỗi GIÂY; người gọi bọc `setpts='(…)/TB'`.
 */
export function bieuThucGiayRaDuong(duong: readonly DiemTocDo[], S: number): string {
  const tb = tbDuong(duong);
  const L = S / tb;
  const cuoi = duong[duong.length - 1];
  let bt = `${so6(L)}+(T-${so6(S)})/${so6(cuoi.v)}`;
  for (let i = duong.length - 2; i >= 0; i--) {
    const a = duong[i];
    const b = duong[i + 1];
    const rong = b.x - a.x;
    if (rong <= 0) continue;
    const sb = L * tieuThuTaiX(duong, a.x);
    const sbKe = L * tieuThuTaiX(duong, b.x);
    const ob = L * a.x;
    const k = (b.v - a.v) / rong;
    const heSo = (2 * k) / L;
    const du = `(T-${so6(sb)})`;
    const doan =
      Math.abs(k) < EPS
        ? `${so6(ob)}+${du}/${so6(a.v)}`
        : `${so6(ob)}+2*${du}/(${so6(a.v)}+sqrt(${so6(a.v * a.v)}${heSo < 0 ? '-' : '+'}${so6(Math.abs(heSo))}*${du}))`;
    bt = `if(lt(T,${so6(sbKe)}),${doan},${bt})`;
  }
  return bt;
}

/** Lưới mốc tiếng: 480 mẫu ở 48 kHz = 10 ms. */
const LUOI_MAU = 480;
const SR_DUONG = 48000;
/** Sai số bậc thang cho phép của một khúc tiếng, giây RA (tempo hằng trên khúc thay cho đường thẳng). */
const SAI_BAC_THANG_SEC = 0.008;
/**
 * Lệnh `tempo` gửi MUỘN 20 ms so với mốc nguồn của khúc. `atempo` đọc trước một cửa sổ (~43 ms ở 48 kHz) nên
 * lệnh tới lúc khung ở mốc s vào bộ lọc thì có hiệu lực trên phần đã nạp TRƯỚC s. Đo 24/09 trên sidecar 8.1.2
 * (chirp 300→3900 Hz, tần số tức thời = giây nguồn): quét 0…80 ms, 20 ms cho lệch lớn nhất nhỏ nhất ở cả sáu
 * preset. Gate `check:cut:tocdo:ramp` (§F) đo lại bằng ffmpeg thật; đặt 0 là gate đỏ (Hero 45 · Bullet 88 ms).
 */
const LECH_LENH_SEC = 0.02;
/**
 * TIẾNG MỒI SIÊU ÂM cho `atempo` của đường (W03, đo 24/09 trên sidecar 8.1.2). Trong KHOẢNG LẶNG tương quan WSOLA
 * phẳng ⇒ `yae_align` chọn lệch ở mép dải tìm (±½ cửa sổ ≈ ±21 ms), và mỗi lệnh `tempo` (`yae_update`) TỰ THA phần
 * trôi ấy ⇒ trôi cộng dồn qua từng lệnh. Nguồn tone 1 kHz ở giây lẻ + lặng ở giây chẵn (đồng hồ màu HM-KT-12), Hero:
 * mép tone ở vùng 1× SAU đoạn chậm sớm 187–328 ms (tone liền không lặng: 8–38 ms; chirp của §F: ≤ 39 ms). Mồi: sweep
 * 21–23 kHz, −50 dBFS, cộng TRƯỚC `atempo` ⇒ khoảng lặng có một đỉnh tương quan duy nhất đúng chỗ; nội dung thật
 * (to hơn nhiều) vẫn quyết canh chỉnh. Cặp `aresample` 40 kHz → 48 kHz SAU `atempo` là bộ lọc thông thấp dốc
 * (~19,4 kHz) bỏ sạch mồi. Đo lại (gate §K, nhóm gộp thật): mép sau đoạn chậm 39 ms (không mồi: −168 ms); §F chirp
 * giữ nguyên số cũ (Montage 36 · Hero 39 ms). Mức −40 dBFS làm Montage của §F xấu đi (54 ms) nên chọn −50. Phần trôi
 * còn lại theo lệnh của nội dung tuần hoàn là giới hạn của `atempo` + lệnh (bộ co giãn thời gian thật: nợ HM-FC-08).
 * Chỉ clip CÓ đường.
 */
const PILOT_SIEU_AM = "aeval=exprs='val(ch)+0.003*sin(2*PI*(21000*t+1000*(t-floor(t))*(t-floor(t))))':c=same";
const LOC_BO_PILOT = ['aresample=40000', `aresample=${SR_DUONG}`];

export interface KhucTiengDuong {
  /** Đoạn NGUỒN của khúc (giây từ `startTime`, đã canh lưới 10 ms). */
  tu: number;
  den: number;
  /** Độ dài RA đích của khúc — tổng các khúc = L chính xác (telescoping qua `giayRaTheoDuong`). */
  ra: number;
}

/** Chẻ đường thành các khúc tốc độ hằng cho nhánh tiếng: mọi điểm gãy + mỗi đoạn dốc chia theo độ dốc (`saiSo`). */
export function khucTiengDuong(duong: readonly DiemTocDo[], S: number, saiSo: number = SAI_BAC_THANG_SEC): KhucTiengDuong[] {
  const L = S / tbDuong(duong);
  const luoi = LUOI_MAU / SR_DUONG;
  const mocRa: number[] = [];
  for (let i = 0; i + 1 < duong.length; i++) {
    const a = duong[i];
    const b = duong[i + 1];
    const tu = L * a.x;
    const den = L * b.x;
    /* Khúc tempo hằng thay đoạn thẳng v(t): lệch nguồn lớn nhất ≈ g·Δ²/8 (g = |dv/dt| theo giây RA), quy ra
       giây RA chia v nhỏ nhất ⇒ Δ ≤ √(8·saiSo·vMin/g). Chia theo độ dốc chứ không đều 0,1 s: ít lệnh hơn
       (mỗi lệnh `tempo` của `atempo` đặt lại gốc trôi — đo 24/09: ~1 ms nguồn mỗi lệnh ở ≤ 1,5×). */
    const g = den > tu ? Math.abs(b.v - a.v) / (den - tu) : 0;
    const n = g < EPS ? 1 : Math.max(1, Math.ceil((den - tu) / Math.sqrt((8 * saiSo * Math.min(a.v, b.v)) / g)));
    for (let j = 0; j < n; j++) mocRa.push(tu + ((den - tu) * j) / n);
  }
  const moc: number[] = [0];
  for (const t of mocRa) {
    const s = Math.round(giayNguonTheoDuong(duong, S, t) / luoi) * luoi;
    if (s > moc[moc.length - 1] + luoi / 2 && s < S - luoi / 2) moc.push(s);
  }
  moc.push(S);
  const khuc: KhucTiengDuong[] = [];
  for (let i = 0; i + 1 < moc.length; i++) {
    khuc.push({ tu: moc[i], den: moc[i + 1], ra: giayRaTheoDuong(duong, S, moc[i + 1]) - giayRaTheoDuong(duong, S, moc[i]) });
  }
  return khuc;
}


/**
 * TIẾNG CỦA ĐƯỜNG — chuỗi mắt lọc TUYẾN TÍNH, cắm NGAY SAU `asetpts` như `chuoiAtempo`:
 *   `aresample=48000 → asetnsamples=480 → asendcmd(lệnh tempo tại mốc nguồn) → atempo@skyrampa`
 *   (+ `asetnsamples=480 → asendcmd → atempo@skyrampb` khi đường xuống dưới 0,5×: B chỉ hai nấc 1 / 0,5).
 * MỘT mắt `atempo` chạy LIỀN suốt clip — không chẻ khúc rồi nối (đo 24/09: chẻ 0,1 s + nối chéo 20 ms cho bao
 * tiếng tone hụt còn 17–39 % ở mối — pha hai khúc WSOLA độc lập triệt nhau). Mốc lệnh canh lưới
 * 10 ms nên lệnh rơi đúng đầu khung; tempo mỗi khúc = đoạn nguồn thật / đoạn RA đích (`giayRaTheoDuong`) nên tổng
 * độ dài RA khớp đường chính xác. Mắt B hai nấc chứ không «2v rồi atempo=0.5 cố định»: đoạn 1× của Hero đi qua
 * `atempo=2,atempo=0.5` méo phổ 6,2 dB LSD (đo 24/09 trên tiếng hài âm 150 Hz); hai mắt ở 1 chỉ 0,05 dB. Và không
 * «√tempo cả hai mắt»: B đổi lệnh mỗi khúc thì gốc trôi cộng dồn hai lần (Hero lệch 56 ms so với 26 ms).
 */
export function chuoiAtempoDuong(duong: readonly DiemTocDo[], S: number, saiSo: number = SAI_BAC_THANG_SEC, lechLenh: number = LECH_LENH_SEC): string[] {
  const hai = Math.min(...duong.map((p) => p.v)) < 0.5 - EPS;
  const khuc = khucTiengDuong(duong, S, saiSo);
  const luoi = LUOI_MAU / SR_DUONG;
  const so = (n: number) => Number(n.toFixed(6));
  /** Một mắt có lệnh: tempo mỗi khúc + mốc (đồng hồ VÀO của mắt ấy) — bỏ lệnh trùng tempo khúc trước. */
  const mat = (ten: string, moc: number[], tempo: number[]): string[] => {
    const lenh: string[] = [];
    for (let i = 1; i < tempo.length; i++) {
      if (tempo[i] !== tempo[i - 1]) lenh.push(`${(moc[i] + lechLenh).toFixed(3)} ${ten} tempo ${tempo[i]}`);
    }
    return [...(lenh.length > 0 ? [`asendcmd=c='${lenh.join(';')}'`] : []), `${ten}=tempo=${tempo[0]}`];
  };
  const buoc = [`aresample=${SR_DUONG}`, PILOT_SIEU_AM, `asetnsamples=n=${LUOI_MAU}:p=0`];
  if (!hai) {
    buoc.push(...mat('atempo@skyrampa', khuc.map((k) => k.tu), khuc.map((k) => so((k.den - k.tu) / k.ra))), ...LOC_BO_PILOT);
    return buoc;
  }
  /* Mắt B chỉ có HAI nấc — 1 (đường ≥ 0,5×) và 0,5 (đoạn dưới 0,5×) — nên chỉ đổi lệnh ở chỗ đường cắt ngưỡng 0,5
     (mỗi lệnh `tempo` đặt lại gốc trôi của `atempo`: ít lệnh là ít trôi). Mắt A gánh phần liên tục: tempo/B ∈
     [0,5; 4], và bù chính xác cho B để mỗi khúc ra đúng đoạn RA đích. Đồng hồ vào của B = RA của A = Σ ra·B. */
  const tempoB = khuc.map((k) => ((k.den - k.tu) / k.ra < 0.5 - EPS ? 0.5 : 1));
  const tempoA = khuc.map((k, i) => so((k.den - k.tu) / (k.ra * tempoB[i])));
  const mocB: number[] = [0];
  for (let i = 0; i + 1 < khuc.length; i++) mocB.push(mocB[i] + khuc[i].ra * tempoB[i]);
  buoc.push(...mat('atempo@skyrampa', khuc.map((k) => k.tu), tempoA));
  buoc.push(`asetnsamples=n=${LUOI_MAU}:p=0`, ...mat('atempo@skyrampb', mocB.map((m) => Math.round(m / luoi) * luoi), tempoB), ...LOC_BO_PILOT);
  return buoc;
}
