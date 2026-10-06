/**
 * KEN BURNS BÁM MẶT (HM-AI-07) — phần THUẦN: kiểu + biên độ + hộp mặt ⇒ mốc cỡ/x/y.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG LƯU TÊN PRESET — áp preset = GHI MỐC (`docs/WS-FAST-CUT.md` §3.4 luật 7)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bấm «Vào gần» là ghi hai mốc vào đường cong biến đổi của clip (`bienDoi.duongCong.co/x/y`).
 * Đường cong là sự thật DUY NHẤT: sửa tay như mọi mốc, xuất như mọi mốc, và file dự án không có
 * trường «preset» nào sống song song để cãi nhau với nó. Đổi độ dài clip thì bảng Biến đổi HỎI «áp lại»
 * (`lechDoDai` / `apLaiTheoDoDai`) — suy từ chính mốc, không từ một cái tên đã lưu.
 * Ý «preset trải theo độ dài clip» học từ Concat (AGPL-3.0,
 * `src/crates/concat-project/src/animation.rs:36-60`, `:574-600`) — viết lại theo hình học của SKY,
 * không chép mã; CỐ Ý không theo mô hình lưu tên preset của nó (`:1-11`).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HÌNH HỌC — hợp đồng của kênh biến đổi (`BienDoiVideo.tsx` và khối chuyển động `ffmpegArgs.ts`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Điểm nguồn u (0..1 theo bề ngang khung) ra ở X = x/100 + (u − ½)·s, s = co/100 (cùng thế cho y).
 *
 *  · ZOOM NEO TẠI ĐIỂM a: giữ X(a) = a ở mọi s ⇒ x = 50 − 100·(a − ½)·(s − 1). Cửa sổ nhìn thấy trong
 *    nguồn là [a − a/s, a + (1 − a)/s] ⊂ [0, 1] với MỌI a ∈ [0, 1], s ≥ 1 ⇒ khung phủ kín theo cấu tạo.
 *    Kênh x và kênh cỡ đi CÙNG một hệ số ease giữa CÙNG hai mốc ⇒ x tuyến tính theo s ⇒ điểm neo đứng yên
 *    ở MỌI khung, không chỉ ở hai mốc.
 *  · CHỌN a ĐỂ KHÔNG CẮT ĐẦU: vùng giữ [r0, r1] (hộp mặt nới lên tóc/khăn voan — `vungGiu`) còn trong khung
 *    ở cỡ S khi a ∈ [(r1·S − 1)/(S − 1), r0·S/(S − 1)] ⇒ a = tâm vùng, kẹp vào khoảng ấy. Vùng rộng hơn
 *    1/S ⇒ hạ S về 1/(r1 − r0), không dưới `CO_NEN + ZOOM_TOI_THIEU`.
 *  · TRƯỢT ở cỡ S cố định: tâm cửa sổ c ⇒ x = 50 − 100·S·(c − ½); phủ kín khi c ∈ [1/(2S), 1 − 1/(2S)],
 *    giữ vùng mặt khi c ∈ [r1 − 1/(2S), r0 + 1/(2S)].
 *
 * CÔNG THỨC CHỈ ĐÚNG KHI XOAY = 0: cửa sổ đã xoay không còn là chữ nhật thẳng trục, «phủ kín» phải tính
 * lại bằng bốn góc. `lyDoKhongAp` chặn clip có xoay (tĩnh hay mốc) — nút tắt kèm lý do, không kẹp sai.
 *
 * LỀ AN TOÀN `LE_PHAN_TRAM`: hai đầu mỗi kênh được kẹp vào |x − 50| ≤ 50·(s − 1) − LE (cùng cho y). Vì
 * x và s cùng tuyến tính theo một hệ số, kẹp ở HAI MỐC là đủ cho mọi khung giữa. Lề cần cho đường xuất
 * CŨ (tắt «Chuyển động mượt»): `overlay` trên yuv420 đặt hình ở toạ độ CHẴN làm tròn xuống (hình lệch tới
 * 2 px), `pad`/`scale` làm tròn thêm ≤ 0,75 px. Đo 24/09 ở khung 540 px: cỡ nền 101 % + lề 0,3 % (1,1 px)
 * vẫn lộ mép đen khi neo ở góc dưới-phải; 102 % + 0,5 % (≥ 5,4 px ở cạnh 1080) thì không. Đường mượt
 * (`perspective`) lấy mẫu đúng toạ độ nên không cần lề — lề ở đây là cho đường cũ.
 */
import type { DiemMoc } from './duongCong';
import { chuanHoa, coMoc, giaTriTai } from './duongCong';
import { chuanBienDoi, type BienDoiClip } from './bienDoiClip';

export type KieuKenBurns = 'vao' | 'ra' | 'truot';
/** Lựa chọn của hộp «Biến ảnh thành clip»: một kiểu cho mọi ảnh, hoặc xen kẽ theo thứ tự. */
export type KieuKenBurnsChon = KieuKenBurns | 'xenKe';

/** Hộp chuẩn hoá 0..1 theo khung CLIP (x theo bề ngang, y theo bề cao). */
export interface HopChuan {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Một mặt engine dò được trên MỘT khung của clip — `POST /mat-khung`. `ipd` chuẩn hoá theo bề ngang. */
export interface MatKhung {
  hop: HopChuan;
  ipd: number;
}

/** Cỡ nền (%) — 102 chứ không 100, xem LỀ AN TOÀN ở đầu file. */
export const CO_NEN = 102;
/** Biên độ (điểm % cỡ cộng thêm): nhẹ · vừa · mạnh. `vua` là mặc định. */
export const BIEN_DO_KEN_BURNS = { nhe: 8, vua: 12, manh: 20 } as const;
export type MucBienDo = keyof typeof BIEN_DO_KEN_BURNS;
export const BIEN_DO_MAC_DINH: MucBienDo = 'vua';
/** Zoom nhỏ hơn thế thì mắt không đọc ra là chuyển động — khi vùng mặt quá rộng, dừng hạ S ở đây. */
const ZOOM_TOI_THIEU = 4;
/** Lề (% của cạnh) giữa mép hình và mép khung ở mọi khung — 5,4 px ở cạnh 1080, 9,6 px ở cạnh 1920. */
export const LE_PHAN_TRAM = 0.5;
/** Trượt ngắn hơn chừng này phần của khoảng trượt tối đa (vì mặt rộng) ⇒ đổi sang vào gần. */
const TRUOT_TOI_THIEU = 0.25;
/** Hai mốc lệch biên clip hơn chừng này (giây) mới hỏi «áp lại» — dưới một khung ở mọi nhịp hình. */
const SAN_DO_DAI = 1 / 60;

const kep = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * VÙNG GIỮ từ các mặt dò được: chỉ mặt CHÍNH (IPD ≥ ½ IPD lớn nhất — người đứng xa phía sau không kéo
 * khung đi), mỗi mặt nới lên 45 % chiều cao (tóc, khăn voan, vương miện), xuống 15 % (cằm), hai bên
 * 15 % chiều ngang; lấy hộp bao chung. Không mặt nào ⇒ `null` (preset hướng vào giữa khung).
 */
export function vungGiu(mat: readonly MatKhung[] | null | undefined): HopChuan | null {
  const ds = (mat ?? []).filter((m) => m && m.hop && Number.isFinite(m.ipd) && m.ipd > 0
    && m.hop.x1 > m.hop.x0 && m.hop.y1 > m.hop.y0);
  if (ds.length === 0) return null;
  const lonNhat = Math.max(...ds.map((m) => m.ipd));
  const chinh = ds.filter((m) => m.ipd >= lonNhat * 0.5);
  let hop: HopChuan | null = null;
  for (const { hop: h } of chinh) {
    const w = h.x1 - h.x0;
    const c = h.y1 - h.y0;
    const n = { x0: h.x0 - 0.15 * w, y0: h.y0 - 0.45 * c, x1: h.x1 + 0.15 * w, y1: h.y1 + 0.15 * c };
    hop = hop ? { x0: Math.min(hop.x0, n.x0), y0: Math.min(hop.y0, n.y0), x1: Math.max(hop.x1, n.x1), y1: Math.max(hop.y1, n.y1) } : n;
  }
  return hop && { x0: kep(hop.x0, 0, 1), y0: kep(hop.y0, 0, 1), x1: kep(hop.x1, 0, 1), y1: kep(hop.y1, 0, 1) };
}

/** Điểm neo trên MỘT trục cho zoom tới cỡ S: tâm vùng, kẹp để vùng còn trong khung (xem đầu file). */
function neoTruc(r0: number, r1: number, S: number): number {
  const tam = (r0 + r1) / 2;
  if (!(S > 1)) return tam;
  const lo = (r1 * S - 1) / (S - 1);
  const hi = (r0 * S) / (S - 1);
  return kep(lo <= hi ? kep(tam, lo, hi) : tam, 0, 1);
}

/** x (hay y) của zoom neo tại a, cỡ s — rồi kẹp vào lề phủ kín của CHÍNH cỡ ấy. */
function viTriNeo(a: number, s: number): number {
  const lech = -100 * (a - 0.5) * (s - 1);
  const tran = Math.max(0, 50 * (s - 1) - LE_PHAN_TRAM);
  return 50 + kep(lech, -tran, tran);
}

export interface YeuCauKenBurns {
  kieu: KieuKenBurns;
  /** Độ dài clip (giây RA — cùng đồng hồ với mốc). */
  giay: number;
  bienDo?: MucBienDo;
  /** Vùng giữ (`vungGiu`), hoặc `null` khi không dò được mặt. */
  vung?: HopChuan | null;
  /** Hướng trượt: 1 = khung lia sang PHẢI (hình trôi sang trái), −1 = ngược lại. */
  huong?: 1 | -1;
}

export interface KetQuaKenBurns {
  co: DiemMoc[];
  x: DiemMoc[];
  y: DiemMoc[];
  /** Kiểu THẬT đã dựng — `truot` đổi sang `vao` khi mặt quá rộng để trượt (xem `TRUOT_TOI_THIEU`). */
  kieu: KieuKenBurns;
  /** Cỡ đích (%) sau khi đã hạ theo vùng mặt. */
  coDich: number;
}

function haiMoc(giay: number, a: number, b: number): DiemMoc[] {
  return chuanHoa([{ tSec: 0, giaTri: a, kieu: 'ease' }, { tSec: giay, giaTri: b }]);
}

/**
 * DỰNG ĐƯỜNG CONG hai mốc (ease) cho cỡ/x/y. Thuần — không đọc store, không gọi engine; HM-AI-06
 * (recap) gọi đúng hàm này.
 */
export function dungKenBurns(req: YeuCauKenBurns): KetQuaKenBurns {
  const giay = Math.max(0.1, Number.isFinite(req.giay) ? req.giay : 0.1);
  const vung = req.vung ?? null;
  const A = BIEN_DO_KEN_BURNS[req.bienDo ?? BIEN_DO_MAC_DINH];
  const sNen = CO_NEN / 100;
  let S = (CO_NEN + A) / 100;
  if (vung) {
    const rong = Math.max(vung.x1 - vung.x0, vung.y1 - vung.y0, 1e-6);
    S = Math.max(sNen + ZOOM_TOI_THIEU / 100, Math.min(S, 1 / rong));
  }

  if (req.kieu === 'truot') {
    const nua = 1 / (2 * S);
    // Khoảng tâm cửa sổ được phép trên trục ngang: phủ kín ∩ giữ vùng mặt.
    let lo = nua;
    let hi = 1 - nua;
    if (vung) {
      lo = Math.max(lo, vung.x1 - nua);
      hi = Math.min(hi, vung.x0 + nua);
    }
    if (hi - lo >= TRUOT_TOI_THIEU * (1 - 2 * nua)) {
      const [c0, c1] = (req.huong ?? 1) === 1 ? [lo, hi] : [hi, lo];
      const tran = Math.max(0, 50 * (S - 1) - LE_PHAN_TRAM);
      const xCua = (c: number) => 50 + kep(-100 * S * (c - 0.5), -tran, tran);
      // Trục dọc đứng yên, đặt sao cho vùng mặt còn trong khung (cùng phép chọn tâm cửa sổ).
      const v = vung ? kep((vung.y0 + vung.y1) / 2, Math.max(nua, vung.y1 - nua), Math.min(1 - nua, vung.y0 + nua)) : 0.5;
      const yCua = 50 + kep(-100 * S * (v - 0.5), -tran, tran);
      const coDich = Number((S * 100).toFixed(4));
      return {
        co: haiMoc(giay, coDich, coDich),
        x: haiMoc(giay, xCua(c0), xCua(c1)),
        y: haiMoc(giay, yCua, yCua),
        kieu: 'truot',
        coDich,
      };
    }
    // Mặt quá rộng để trượt mà không cắt ⇒ vào gần (vẫn neo theo mặt).
  }

  const ax = vung ? neoTruc(vung.x0, vung.x1, S) : 0.5;
  const ay = vung ? neoTruc(vung.y0, vung.y1, S) : 0.5;
  const [s0, s1] = req.kieu === 'ra' ? [S, sNen] : [sNen, S];
  const coDich = Number((S * 100).toFixed(4));
  return {
    co: haiMoc(giay, s0 * 100, s1 * 100),
    x: haiMoc(giay, viTriNeo(ax, s0), viTriNeo(ax, s1)),
    y: haiMoc(giay, viTriNeo(ay, s0), viTriNeo(ay, s1)),
    kieu: req.kieu === 'ra' ? 'ra' : 'vao',
    coDich,
  };
}

/**
 * GHI kết quả vào biến đổi của clip: THAY ba kênh cỡ/x/y (mốc cũ của ba kênh ấy bị thay — một bước
 * hoàn tác trả lại), giữ nguyên xoay/độ mờ, và bật `muot` (đường xuất dưới điểm ảnh — `chuyenDongMuot.ts`).
 * Giá trị tĩnh của ba kênh đặt bằng mốc đầu: gỡ hết mốc thì clip đứng ở khung đầu, không nhảy.
 */
export function apKenBurns(cu: BienDoiClip | undefined, kq: KetQuaKenBurns): BienDoiClip | undefined {
  return chuanBienDoi({
    ...(cu ?? {}),
    co: kq.co[0]?.giaTri,
    x: kq.x[0]?.giaTri,
    y: kq.y[0]?.giaTri,
    muot: true,
    duongCong: { ...(cu?.duongCong ?? {}), co: kq.co, x: kq.x, y: kq.y },
  });
}

/**
 * Vì sao KHÔNG áp được (khoá i18n tiếng Anh), hoặc `null` khi áp được. Hôm nay chỉ một lý do: xoay ≠ 0
 * ở bất kỳ đâu (tĩnh hay mốc) — công thức phủ kín chỉ đúng với hình thẳng.
 */
export function lyDoKhongAp(b: BienDoiClip | undefined): string | null {
  const bd = chuanBienDoi(b);
  const moc = bd?.duongCong?.xoay;
  const coXoay = coMoc(moc) ? moc!.some((m) => Math.abs(m.giaTri) > 1e-6) : Math.abs(bd?.xoay ?? 0) > 1e-6;
  return coXoay ? 'Set Rotation to 0° first - Ken Burns frames an upright picture.' : null;
}

/** Ba kênh mà Ken Burns ghi — cũng là ba kênh `lechDoDai` soi. */
const KENH_KB = ['co', 'x', 'y'] as const;

/**
 * CHUYỂN ĐỘNG HAI MỐC ĐANG LỆCH ĐỘ DÀI CLIP? Trả khoảng [tu, den] của hai mốc khi: mọi kênh cỡ/x/y có mốc
 * đều có ĐÚNG hai mốc ở CÙNG hai giây (hình dạng một preset — hay một chuyển động tay cùng hình dạng, và
 * với nó «giãn theo độ dài mới» cũng là điều người dựng muốn), và hai giây ấy không còn là [0, giay].
 * Ngược lại `null` (đường tay nhiều mốc: không hỏi — máy không đoán được ý).
 */
export function lechDoDai(b: BienDoiClip | undefined, giay: number): { tu: number; den: number } | null {
  const dc = b?.duongCong;
  if (!dc) return null;
  let cap: [number, number] | null = null;
  for (const k of KENH_KB) {
    const ds = chuanHoa(dc[k]);
    if (ds.length === 0) continue;
    if (ds.length !== 2) return null;
    if (cap && (Math.abs(cap[0] - ds[0].tSec) > 1e-3 || Math.abs(cap[1] - ds[1].tSec) > 1e-3)) return null;
    cap = [ds[0].tSec, ds[1].tSec];
  }
  if (!cap || !(cap[1] > cap[0])) return null;
  if (Math.abs(cap[0]) <= SAN_DO_DAI && Math.abs(cap[1] - giay) <= SAN_DO_DAI) return null;
  return { tu: cap[0], den: cap[1] };
}

/** «ÁP LẠI THEO ĐỘ DÀI MỚI»: giãn hai mốc của cỡ/x/y về [0, giay], giữ giá trị và kiểu nối. */
export function apLaiTheoDoDai(b: BienDoiClip | undefined, giay: number): BienDoiClip | undefined {
  if (!b?.duongCong || !lechDoDai(b, giay)) return b;
  const dc = { ...b.duongCong };
  for (const k of KENH_KB) {
    const ds = chuanHoa(dc[k]);
    if (ds.length !== 2) continue;
    dc[k] = chuanHoa([{ ...ds[0], tSec: 0 }, { ...ds[1], tSec: Math.max(0.1, giay) }]);
  }
  return chuanBienDoi({ ...b, duongCong: dc });
}

/** Kiểu + hướng của ảnh thứ `i` (0-based) trong một lô — hướng XEN KẼ giữa các cảnh. */
export function kieuTheoThu(chon: KieuKenBurnsChon, i: number): { kieu: KieuKenBurns; huong: 1 | -1 } {
  if (chon === 'xenKe') {
    const vong: Array<{ kieu: KieuKenBurns; huong: 1 | -1 }> = [
      { kieu: 'vao', huong: 1 }, { kieu: 'truot', huong: 1 }, { kieu: 'ra', huong: 1 }, { kieu: 'truot', huong: -1 },
    ];
    return vong[((i % 4) + 4) % 4];
  }
  return { kieu: chon, huong: i % 2 === 0 ? 1 : -1 };
}

/**
 * KHUNG PHỦ KÍN ở mọi khung? — điều kiện để đường xuất mượt (`perspective`) được dùng thay đường cũ:
 * `perspective` KÉO DÀI mép ảnh khi cửa sổ vượt ra ngoài nguồn (đo 24/09: trắng ra trắng), còn đường cũ
 * để lộ nền đen. Soi đúng những giây mà khung ra sẽ có (`soKhung` khung đều trên `giay`), với lề 0.
 * Chỉ đúng khi xoay = 0 (người gọi đã chặn).
 */
export function phuKinMoiKhung(raw: BienDoiClip | undefined, giay: number, soKhung: number): boolean {
  const b = chuanBienDoi(raw);
  const n = Math.max(1, Math.min(20000, Math.ceil(soKhung)));
  // Chuẩn hoá mỗi kênh MỘT lần rồi đọc bằng `giaTriTai` — `bienDoiTai` chuẩn hoá lại ở mỗi lần gọi
  // (đo 24/09: 300 khung ⇒ 0,7 ms/clip; cách này ⇒ vài chục µs). Cùng luật đọc với `giaTriKenh`:
  // kênh có mốc thì đường cong là sự thật, không thì giá trị tĩnh.
  const kenh = (k: 'co' | 'x' | 'y', tinh: number) => {
    const ds = chuanHoa(b?.duongCong?.[k]);
    return coMoc(ds) ? (t: number) => giaTriTai(ds, t, tinh) : () => tinh;
  };
  const co = kenh('co', b?.co ?? 100);
  const x = kenh('x', b?.x ?? 50);
  const y = kenh('y', b?.y ?? 50);
  for (let k = 0; k <= n; k += 1) {
    const t = (giay * k) / n;
    const tran = 50 * (co(t) / 100 - 1) + 1e-6;
    if (Math.abs(x(t) - 50) > tran || Math.abs(y(t) - 50) > tran) return false;
  }
  return true;
}

