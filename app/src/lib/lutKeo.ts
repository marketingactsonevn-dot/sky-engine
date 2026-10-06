/**
 * KÉO MÀU BẰNG KHỐI LUT (17/09) — phía app của `POST /preview-lut` (engine: `retouch/lut_keo.py`).
 *
 * Trong lúc kéo một thanh nhóm màu, scheduler KHÔNG render khung nét; `<LopLutKeo>` dựng khung kéo
 * bằng shader từ hai ảnh đã có sẵn trong Viewer và HAI khối màu tuyệt đối 33³:
 *
 *     ra = After + ( f_mới(Before) − f_cũ(Before) )
 *
 * `f_cũ` = công thức của khung đang hiện (xin MỘT lần mỗi cú kéo), `f_mới` = công thức đang kéo
 * (mỗi bước, latest-wins). Bản đầu trong ngày dùng ánh xạ TƯƠNG ĐỐI `f_mới ∘ f_cũ⁻¹` từ ảnh đã hiện
 * — sai ở gốc khi công thức cũ KẸP (review leader Codex 17/09: +2 EV → 0 EV ám màu 35–61/255; đo
 * trên công thức thật của Boss p95 94/255). Lấy thông tin từ ảnh GỐC thì ca ấy đúng.
 *
 * ĐƯỜNG LÙI (R3 của cùng review) — module này là chỗ DUY NHẤT biết lớp LUT có đang dùng được không:
 *   · lớp GPU báo hỏng (`baoLopHong`: không có WebGL2, link hỏng, mất context, vẽ ném) ⇒
 *     `lutDungDuoc()` = false ⇒ scheduler đi đường khung nét như trước 1.8, tới khi lớp báo lành.
 *   · request khối hỏng ⇒ gọi `khiHong` của cú kéo ấy (scheduler bắn khung nét NGAY cho giá trị cuối)
 *     và nghỉ đường LUT `NGHI_SAU_LOI_MS`.
 *   · mỗi bản ghi LUT mang `nenAfterUrl`: lớp chỉ vẽ khi After ấy còn ĐÚNG là ảnh đang hiện — kết quả
 *     cũ/huỷ không hồi sinh được một lớp phủ lỗi thời. `nenBeforeUrl` là ảnh «trước màu» mà Δf tra
 *     vào: Before của Viewer khi công thức không dời pixel, hoặc B′ (Before ĐÃ qua heal + bóp mặt/
 *     liquify, scheduler xin riêng) khi có — không thế thì Δf(Before) rơi lệch chỗ ở mọi đường viền
 *     bị dời và bóng vật đã xoá hiện lại trong lúc kéo.
 *
 * Sổ nhỏ ngoài store zustand: khối byte 108 KB đổi ~50 lần/giây không nên đi qua `set()` của store.
 */
import { previewLut, type AlphaGhep } from './api';
import { KHAI_CHUOI_MAU, type LoaiPhep } from './khaiLoaiPhep';
import type { GroupId } from './types';

export interface LutKeo {
  khoiCu: Uint8Array;
  khoiMoi: Uint8Array;
  n: number;
  photoId: string;
  /** Hai ảnh mà cặp khối này được tính cho — lớp chỉ vẽ khi Viewer còn đang hiện ĐÚNG hai ảnh ấy. */
  nenAfterUrl: string;
  nenBeforeUrl: string;
  /** `master_amount / 100` — engine trộn ảnh đã xử lý với ảnh gốc theo hệ số này SAU màu, nên Δf phải
   *  nhân đúng chừng ấy (100 ⇒ 1, engine bỏ qua phép trộn). */
  heSo: number;
  /** `performance.now()` lúc khối mới về — thước đo `?kichban=rthieusuat` đọc. */
  luc: number;
  engineMs: number;
  /** Công thức THAY NỀN (25/09): hệ số ghép chủ thể của ĐÚNG khung After — shader nhân Δf với nó (nền mới đứng
   *  yên, mép tóc đổi đúng tỉ lệ). Không có ⇒ Δf phủ cả khung như trước. Xem `lutGhepDuoc`. */
  alpha?: AlphaGhep | null;
}

/**
 * TRẦN «KHUNG ĐÃ CHÁY BAO NHIÊU THÌ THÔI ĐI ĐƯỜNG LUT» (CORE-01 · R2 tồn dư, 18/09).
 *
 * Lớp LUT kéo dựng khung tạm bằng `After_cũ + hệ_số·(f_mới(B′) − f_cũ(B′))`. Ở pixel mà `After_cũ`
 * ĐÃ CHẠM TRẦN, thông tin đã mất — cộng một hiệu số vào 1,0 không dựng lại được cái đã cháy, và
 * audit 17/09 nói thẳng: «an inverse of an already-clipped result cannot recover lost data».
 *
 * NHƯNG «đã chạm trần» KHÔNG ĐỦ để kết tội, và đây là chỗ bản đầu của cửa này sai. Phải tách hai loại:
 *   · cháy SẴN TỪ MÁY ẢNH (nền trời trắng, áo trắng) — B′ cũng đã 1,0 ở đấy, nên đường LUT và đường
 *     khung nét cùng tính từ một giá trị 1,0 và ra gần như nhau. Không mất gì.
 *   · cháy DO CHÍNH CÔNG THỨC đẩy lên — B′ còn 0,6 mà `After_cũ` đã bị xén về 1,0. Hai đường rẽ hẳn.
 * Engine khai đúng loại thứ hai ở `meta.kepMoi` (`pipeline._ti_le_kep_moi`); `meta.kep` tuyệt đối chỉ
 * để chẩn đoán.
 *
 * ĐO, KHÔNG ĐOÁN — hai bảng, và cửa phải qua được CẢ HAI.
 *
 * (1) Cú kéo nào mắt THẤY sai (`evidence/C/p2/do6_r2_vung.json` + `p3/do10_kep_ba_thuoc.json`; công
 * thức TRỘN của Boss có bóp mặt, ảnh «Photos Big Size», so với khung NÉT cùng công thức):
 *
 *      cú kéo                     kẹp DO CÔNG THỨC   |Δ| vùng KẸP (TB · p99)   mắt thấy?
 *      exposure +2,0 → 0,0            2,16 %             12,97 · 32,2          CÓ — môi đỏ gắt hơn,
 *                                                                              quầng đỏ trên môi trên
 *      exposure 0 → −1,5              0,35 %              8,63 · 19,4          không (ảnh cắt khớp
 *                                                                              không phân biệt được)
 *      temperature 23 → −10           0,10 %              5,59 · 11,8          không
 *
 * (2) Ảnh THẬT × công thức Boss đã lưu, 1600 px, tám ảnh (`p3/do10_kep_ba_thuoc.json`) — ở đây cửa
 * KHÔNG được đóng, vì chẳng có gì hỏng:
 *
 *      ảnh                     kẹp NGUỒN   kẹp tuyệt đối   kẹp DO CÔNG THỨC
 *      BCPP_03062026_L3_8       12,91 %        0,52 %           0,23 %
 *      demo_train_1             35,63 %        3,62 %           0,13 %   ← trần tuyệt đối chặn OAN
 *      Test Image00008          34,74 %        2,03 %           0,90 %   ← chặn OAN
 *      Test Image00010          20,30 %        1,10 %           0,40 %   ← chặn OAN
 *
 * Ba trên tám ảnh bị cửa TUYỆT ĐỐI tắt đường LUT trong khi phần do công thức gây ra chỉ 0,13–0,90 %:
 * mất tốc độ mà không bảo vệ gì. Đổi sang `kepMoi` thì bảng (2) không ảnh nào bị chặn và bảng (1)
 * vẫn tách đúng ba cú.
 *
 * Còn hai vùng từng bị nghi: VÀNH HÌNH HỌC (bóp mặt dời pixel, 15,4 % khung) có TB 4,82 · p99 25,0
 * và ảnh cắt khớp KHÔNG phân biệt được — không phải chỗ hỏng; VIỀN (|∇| ≥ p90) có p99 34,5 nhưng
 * lệch nằm ở từng sợi tóc, cũng không phân biệt được bằng mắt. Nên cửa này chỉ chặn ĐÚNG cái đã
 * thấy sai: khung cháy VÌ công thức.
 *
 * 1 % nằm giữa 0,35 % (không thấy) và 2,16 % (thấy rõ), và trên 0,90 % là ảnh thật bẩn nhất trong
 * bảng (2). Một ảnh × ba cú kéo cho cận trên, tám ảnh cho cận dưới — ngưỡng THẬN TRỌNG chứ không
 * phải hằng số đã hiệu chỉnh: rơi khỏi đường LUT chỉ mất tốc độ, không bao giờ mất đúng. Ai có thêm
 * số đo thì siết lại và sửa hai bảng trên.
 *
 * CÚ KÉO BỊ CỬA NÀY CHẶN ĐI ĐÂU (làn Y, 25/09 — feedback sau 3.0 §2): tới 3.1 là khung NÉT mỗi nhịp —
 * trên công thức thật của Boss MỌI cú kéo phơi sáng từ ≥ −0,1 EV đều bị chặn (kẹp do công thức 19–60 %)
 * và mỗi khung nét trả trọn chuỗi. Nay (tầng tương tác bật — `retouch.tuongTac`) nó đi KHUNG TƯƠNG TÁC
 * neo «trước màu»: engine chạy lại màu…hết chuỗi ở khổ tạm từ khung ngay trước bước màu của phiên nét
 * (`pipeline.khoa_truoc_mau`) — đúng ở chính chỗ Δf sai (đo 25/09, hộp mặt so khung nét: p99 6–8, Δf
 * 13–24 dù không lượng tử khối; làn A với khối 33³: 22–29), cờ «đang tinh chỉnh», dừng tay `SETTLE_MS` /
 * buông ⇒ khung nét. Tầng tắt ⇒ khung nét như trước. Cửa GIỮ nguyên: không một khối LUT nào (kể cả khối
 * làm ấm sau khung nét) khi `kepMoi` ≥ trần.
 */
export const KEP_TRAN = 0.01;

/** Khung nét gần nhất cháy VÌ CÔNG THỨC quá trần ⇒ cú kéo màu tới KHÔNG đi lớp LUT (khung tương tác neo «trước
 *  màu» khi tầng bật, không thì khung nét — xem `KEP_TRAN`). Không biết
 *  (engine cũ, khung nháp, lượt trúng ô đệm chưa có số cũ ⇒ undefined) ⇒ false, tức hành vi
 *  trước 18/09: thà chạy nhanh như cũ còn hơn chặn mù. */
export function khungQuaKep(kepMoi: number | undefined): boolean {
  return typeof kepMoi === 'number' && Number.isFinite(kepMoi) && kepMoi >= KEP_TRAN;
}

const NGHI_SAU_LOI_MS = 3000;

type BangKhai = Readonly<Record<string, Readonly<Record<string, LoaiPhep>>>>;
/** Bảng dựng sẵn một lần cho mỗi bảng khai: (nhóm, mọi trường đã khai, trường khai KHÔNG-điểm). Đo 24/09
 *  (tsx, máy tải ~20): duyệt thẳng bảng mỗi sự kiện 1,0–1,2 µs/lời, dựng sẵn ~0,6 µs; bản gõ tay cũ 59–69 ns. */
const sanCache = new WeakMap<BangKhai, ReadonlyArray<readonly [string, ReadonlySet<string>, readonly string[]]>>();
function banSan(khai: BangKhai): ReadonlyArray<readonly [string, ReadonlySet<string>, readonly string[]]> {
  let s = sanCache.get(khai);
  if (!s) {
    s = Object.entries(khai).map(([g, bang]) => [
      g, new Set(Object.keys(bang)), Object.keys(bang).filter((k) => bang[k] !== 'diem'),
    ] as const);
    sanCache.set(khai, s);
  }
  return s;
}

/** Hai giá trị của MỘT trường có như nhau không. Số/chuỗi so như bản trước HM-RT-25 (`?? 0`: thiếu khoá = 0);
 *  trường lồng/mảng so JSON. Chỉ chạy cho trường KHÔNG khai `diem` — vài trường mỗi sự kiện kéo. */
function giongNhau(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' && typeof b !== 'object') return (a ?? 0) === (b ?? 0);
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Công thức có BƯỚC HOÀN THIỆN MUỘN không — đen trắng (`bw.on`, HM-RT-05) hoặc look «cuối chuỗi»
 * (`color.lut_stage = 'cuoi'` có LUT, HM-RT-31); bản sao của `pipeline.hoan_thien_muon_bat` bên engine.
 *
 * Có ⇒ After = g(… f(B) …) với g ≠ đồng nhất đứng SAU son/tóc/phông: cộng Δf = f_mới(B′) − f_cũ(B′) thẳng
 * lên After là tô MÀU lên ảnh xám (đen trắng) hoặc thiếu hẳn phần look (look đã rời khỏi khối `f`). Nên cú
 * kéo màu đi khung nét — chậm mà đúng, như công thức thay nền (`needsMatte`). Hỏi cả hai phía: khung đang
 * hiện (`daVe`) lẫn công thức đang kéo (`moi`).
 */
export function coBuocMuon(plain: Record<string, unknown>): boolean {
  const bw = plain.bw as { on?: unknown; amount?: unknown } | undefined;
  // Cường độ rác/NaN ⇒ mặc định 100 (engine `bw._so`); chỉ ≤ 0 hữu hạn mới là «tắt».
  const a = Number(bw?.amount ?? 100);
  if (bw && Boolean(bw.on) && !(Number.isFinite(a) && a <= 0)) return true;
  const c = plain.color as { lut_path?: unknown; lut_stage?: unknown } | undefined;
  return !!c && c.lut_stage === 'cuoi' && typeof c.lut_path === 'string' && c.lut_path !== '';
}

/**
 * CÔNG THỨC THAY NỀN KÉO MÀU ĐƯỢC BẰNG LUT KHÔNG (25/09 — giật slider 2.8). Bản sao của `background.ghep_tuyen_tinh`
 * bên engine; hai bên phải cùng danh sách.
 *
 * Nền thay thế ghép SAU màu: `ra = F·sub + tấm·(1 − sub)`. Khi `sub` và tấm KHÔNG phụ thuộc màu của F, phép ghép tuyến
 * tính theo F ⇒ `Δra = sub·ΔF`: lớp LUT nhân Δf với hệ số ghép (`/preview-alpha`) là ĐÚNG cùng mức xấp xỉ của đường
 * LUT thường (nền `keep`), và nền mới (trắng) đứng yên từng bit. Đo trên công thức thật của Boss, 1800 px, so khung nét:
 * nền |Δ| TB 0,02 (= nhiễu JPEG, như khung đứng yên), chủ thể TB 1,9 · p99 6 (≡ đường nền `keep`), mép tóc TB 2,0 —
 * còn Δf KHÔNG nhân hệ số (cái `needsMatte` từng chặn) nhuộm cả nền 8/255.
 *
 * Sai (⇒ khung nét, `needsMatte` giữ nguyên vai trò) khi phép ghép đọc màu: khử ám (`spill`), hắt sáng mép
 * (`light_wrap`), làm mờ phông, ba thanh làm sạch/khử dải, cọ rà (`spots`) — hoặc không đổi nền mà chỉ làm mờ.
 */
export function lutGhepDuoc(plain: Record<string, unknown>): boolean {
  const bg = (plain.background ?? {}) as Record<string, unknown>;
  const mode = String(bg.mode ?? 'keep').toLowerCase();
  const thay = mode === 'color' || mode === 'gradient' || mode === 'transparent' || (mode === 'image' && !!bg.image_path);
  if (!thay) return false;
  for (const k of ['spill', 'light_wrap', 'blur', 'clean_backdrop', 'unify_lighting', 'debanding', 'shadow_backdrop']) {
    const v = Number(bg[k] ?? 0);
    if (!Number.isFinite(v) || v > 0) return false;
  }
  return !(Array.isArray(bg.spots) && bg.spots.length > 0);
}

/**
 * Cú kéo này có đi đường LUT được không: chỉ đụng nhóm CHUỖI MÀU, và mọi trường KHÔNG khai `diem` của chuỗi
 * màu vẫn y như ở khung đang hiện. So trên MỌI nhóm chuỗi màu chứ không riêng nhóm vừa đổi: một thanh không
 * gian đã đổi mà khung nét chưa vẽ thì khối LUT — vốn tắt thanh ấy — không dựng lại được nó.
 *
 * Nhóm nào thuộc chuỗi màu, trường nào là phép điểm: SINH từ bản khai engine (`khaiLoaiPhep.ts`, HM-RT-25) —
 * trước đó là hai danh sách gõ tay ở đây (`NHOM_MAU` bảy nhóm, `KHONG_GIAN` bốn thanh) sống song song với
 * `lut_keo._ap`. CHỈ CHO QUA trường khai `diem`: trường lạ (engine vừa thêm, file sinh chưa chạy lại) bị coi
 * như không gian — cú kéo đi khung nét, chậm mà không bao giờ sai. `khai` mở cho gate tiêm bảng giả.
 */
export function laNhomMauLut(
  changed: ReadonlySet<GroupId>,
  daVe: Record<string, unknown>,
  moi: Record<string, unknown>,
  khai: BangKhai = KHAI_CHUOI_MAU,
): boolean {
  if (!laChuoiMau(changed, khai)) return false;
  if (coBuocMuon(daVe) || coBuocMuon(moi)) return false; // HM-RT-05/31 — xem `coBuocMuon`
  for (const [g, biet, khongDiem] of banSan(khai)) {
    const a = (daVe[g] ?? {}) as Record<string, unknown>;
    const b = (moi[g] ?? {}) as Record<string, unknown>;
    for (const k of khongDiem) if (!giongNhau(a[k], b[k])) return false;
    // Trường LẠ (không có trong bảng) cũng là không-điểm — hai vòng vì nó có thể có ở một bên.
    for (const k in b) if (!biet.has(k) && !giongNhau(a[k], b[k])) return false;
    for (const k in a) if (!biet.has(k) && !(k in b) && !giongNhau(a[k], undefined)) return false;
  }
  return true;
}

/** Cú kéo CHỈ đụng nhóm chuỗi màu (không hỏi trường nào) — đủ cho khung tương tác neo «trước màu» (làn Y, 25/09):
 *  engine chạy lại cả chuỗi từ bước màu nên trường không gian/bước muộn không làm nó sai như làm sai Δf. */
export function laChuoiMau(changed: ReadonlySet<GroupId>, khai: BangKhai = KHAI_CHUOI_MAU): boolean {
  if (changed.size === 0) return false;
  for (const g of changed) if (!Object.hasOwn(khai, g)) return false;
  return true;
}

/* ── sổ ─────────────────────────────────────────────────────────────────────────────────────── */
let hienTai: LutKeo | null = null;
const nghe = new Set<() => void>();
let theHe = 0;

export const docLutKeo = (): LutKeo | null => hienTai;
export function theoDoiLutKeo(cb: () => void): () => void {
  nghe.add(cb);
  return () => { nghe.delete(cb); };
}
function dat(v: LutKeo | null): void {
  hienTai = v;
  for (const cb of nghe) cb();
}

/* ── sức khoẻ ───────────────────────────────────────────────────────────────────────────────── */
let lopHong: string | null = null;
let nghiToi = 0;
/** Lớp GPU báo KHÔNG vẽ được (lý do để truy) — đường LUT đóng tới khi `baoLopLanh()`. */
export function baoLopHong(lyDo: string): void {
  lopHong = lyDo;
  const goi = khiHongCuoi;
  xoaLutKeo();
  goi?.(); // lớp hỏng ở ĐÚNG bước kéo cuối: khung nét phải về ngay, không chờ lưới «tay ngừng»
}
/** Hỏng TẠM (ảnh nền chưa nạp được, …): đóng đường LUT `NGHI_SAU_LOI_MS` rồi tự mở lại — KHÔNG khoá tới hết đời
 *  component như `baoLopHong` (review 17/09: một lượt `<img>` lỗi từng đóng đường LUT vĩnh viễn). */
export function baoLopTamHong(): void {
  nghiToi = performance.now() + NGHI_SAU_LOI_MS;
  const goi = khiHongCuoi;
  xoaLutKeo();
  goi?.();
}
export function baoLopLanh(): void { lopHong = null; }
export const lyDoLopHong = (): string | null => lopHong;
/** Scheduler hỏi TRƯỚC khi bỏ khung nét: lớp GPU lành và không đang nghỉ sau một request hỏng. */
export function lutDungDuoc(): boolean {
  return lopHong === null && performance.now() >= nghiToi;
}

/* ── xin khối ───────────────────────────────────────────────────────────────────────────────── */
interface Xin {
  photoId: string; nenAfterUrl: string; nenBeforeUrl: string; heSo: number; alpha?: AlphaGhep | null;
  cu: Record<string, unknown>; moi: Record<string, unknown>;
  khiHong: () => void; theHe: number;
}
let cho: Xin | null = null;
/** `khiHong` của bước kéo MỚI NHẤT — lớp GPU gọi khi nó không vẽ nổi khối vừa về. `xoaLutKeo` dọn. */
let khiHongCuoi: (() => void) | null = null;
let dangBay = false;
let huy: AbortController | null = null;
/** Khối `f_cũ` của cú kéo đang diễn ra — cùng công thức cũ thì không xin lại. */
let nhoCu: { khoa: string; khoi: Uint8Array; n: number } | null = null;
let doiTuning = 0;
/** Tuning engine đổi (Control Center lưu): khối phụ thuộc `_tuning()` ⇒ `f_cũ` đã nhớ là của tuning CŨ — quên. */
export function quenKhoiCu(): void {
  nhoCu = null;
  doiTuning += 1;
}

/* ── làm ấm lúc rảnh ──────────────────────────────────────────────────────────────────────────
   Đo 17/09 (bản hai-khối, chưa làm ấm): phản hồi ĐẦU của cú kéo 170 ms — bước đầu phải xin khối `f_cũ` rồi
   mới tới `f_mới`, và lớp GPU còn phải nạp ảnh «trước màu». Cả hai đều BIẾT TRƯỚC ngay khi khung nét lên:
   công thức đã vẽ và ảnh nền sẽ dùng. Scheduler gọi hàm này sau mỗi khung nét; 350 ms sau (tay vẫn rảnh) khối
   `f_cũ` được xin sẵn vào `nhoCu`, còn URL ảnh nền thành GỢI Ý để `<LopLutKeo>` nạp trước lên GPU. */
let goiYNen: string | null = null;
const ngheGoiY = new Set<() => void>();
export const docGoiYNenTruoc = (): string | null => goiYNen;
export function theoDoiGoiYNenTruoc(cb: () => void): () => void {
  ngheGoiY.add(cb);
  return () => { ngheGoiY.delete(cb); };
}
let amTimer: ReturnType<typeof setTimeout> | null = null;
export function lamAmLutKeo(cu: Record<string, unknown>, nenBeforeUrl: string | null): void {
  if (goiYNen !== nenBeforeUrl) {
    goiYNen = nenBeforeUrl;
    for (const cb of ngheGoiY) cb();
  }
  if (amTimer !== null) clearTimeout(amTimer);
  amTimer = setTimeout(() => {
    amTimer = null;
    const khoa = JSON.stringify(cu);
    if (!lutDungDuoc() || dangBay || nhoCu?.khoa === khoa) return;
    const luot = doiTuning;
    void previewLut(cu).then((r) => { if (!dangBay && luot === doiTuning) nhoCu = { khoa, khoi: r.cube, n: r.n }; }).catch(() => { /* làm ấm hỏng thì cú kéo tự xin */ });
  }, 350);
}

/** Bỏ LUT đang áp, huỷ request đang bay, vô hiệu mọi kết quả về muộn (khung nét về / đổi ảnh / huỷ). */
export function xoaLutKeo(): void {
  theHe += 1;
  cho = null;
  khiHongCuoi = null;
  huy?.abort();
  huy = null;
  if (hienTai) dat(null);
}

/** Một request đang bay, một chờ — bước kéo mới đè bước chờ (latest-wins), không xếp hàng. */
export function xinLutKeo(x: Omit<Xin, 'theHe'>): void {
  cho = { ...x, theHe };
  khiHongCuoi = x.khiHong;
  if (!dangBay) void bay();
}
async function bay(): Promise<void> {
  dangBay = true;
  try {
    while (cho) {
      const x = cho;
      cho = null;
      huy = new AbortController();
      try {
        const khoaCu = JSON.stringify(x.cu);
        const luot = doiTuning;
        if (nhoCu?.khoa !== khoaCu) {
          const r0 = await previewLut(x.cu, huy.signal);
          if (x.theHe !== theHe || luot !== doiTuning) continue;
          nhoCu = { khoa: khoaCu, khoi: r0.cube, n: r0.n };
        }
        // Bản ĐỊA PHƯƠNG: `quenKhoiCu()` (đổi tuning) có thể đặt `nhoCu = null` trong lúc chờ `f_mới` — đọc `nhoCu.n`
        // sau `await` là ném TypeError, và nhánh catch đọc nó thành «engine hỏng» (nghỉ 3 s oan).
        const cu = nhoCu;
        const r = await previewLut(x.moi, huy.signal);
        if (x.theHe !== theHe || luot !== doiTuning || r.n !== cu.n) continue; // tuning đổi giữa bước: bỏ kết quả, KHÔNG phải hỏng
        dat({
          khoiCu: cu.khoi, khoiMoi: r.cube, n: r.n, photoId: x.photoId,
          nenAfterUrl: x.nenAfterUrl, nenBeforeUrl: x.nenBeforeUrl, heSo: x.heSo, luc: performance.now(), engineMs: r.ms,
          alpha: x.alpha ?? null,
        });
      } catch {
        if (x.theHe !== theHe) continue; // bị huỷ có chủ ý (`xoaLutKeo`) — không phải hỏng
        nghiToi = performance.now() + NGHI_SAU_LOI_MS;
        cho = null;
        if (hienTai) dat(null);
        x.khiHong(); // scheduler bắn khung nét cho giá trị cuối — người kéo không bị bỏ lại với ảnh cũ
      }
    }
  } finally {
    dangBay = false;
    huy = null;
  }
}
