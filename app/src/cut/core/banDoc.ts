/**
 * BẢN DỌC 9:16 TỪ FOOTAGE NGANG (HM-AI-22) — phần THUẦN: khổ ra + quỹ đạo bám mặt.
 *
 * Quyết định 19 của Boss: xuất 9:16 từ 16:9 là TUỲ CHỌN RIÊNG của lô (`RenderSettings.banDoc`), mặc định
 * tắt; studio quay dọc là chính, nên đây là đường cho flycam/máy quay ngang làm reels. Hai kiểu:
 *
 *  · `nenMo` (bước A, rẻ) — cả khung ngang đặt giữa khung dọc, phần trống lấp bằng NỀN MỜ của chính khung
 *    ấy: gọi ĐÚNG `chuoiNenMo` (cụm C12, engine/nenMo.ts), không dựng bản thứ hai. Ý khung 16:9 giữa khung
 *    dọc học từ Pixelle-Video (Apache-2.0, `templates/1080x1920/video_default.html:45-54` — ô cố định giữa
 *    khung; Pixelle KHÔNG có nền mờ cho video, phần ấy là C12 của SKY).
 *  · `bamMat` (bước B) — cắt một cửa sổ 9:16 cao trọn khung, trượt ngang theo mặt người. Không repo nguồn
 *    nào có crop bám mặt — thiết kế mới: engine lấy mẫu mặt 5 khung/s (`POST /mat-quy-dao`), hàm dưới đây
 *    chọn vùng mặt chính, làm mượt, rồi viết quỹ đạo thành MỐC của đường cong (`DiemMoc`) — đường xuất
 *    đem mốc ấy qua ĐÚNG khuôn biểu thức kênh (bản cây `bieuThucDuongCongCay`) vào mắt `crop` (engine/banDoc.ts).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHỔ RA — MỘT HÀM, HAI NGƯỜI GỌI (mắt lọc của clip và khổ chuẩn hoá của nhóm gộp)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  · `nenMo`: bề ngang ra = CẠNH NGẮN của nguồn, bề cao = ngang·16/9 (1920×1080 ⇒ 1080×1920;
 *    3840×2160 ⇒ 2160×3840). Ảnh chính chỉ bị THU (3840 ⇒ 2160 ngang), không bao giờ phóng.
 *  · `bamMat`: cửa sổ cao trọn nguồn, ngang = round(cao·9/32)·2 (1080 ⇒ 608; 2160 ⇒ 1216). KHÔNG PHÓNG
 *    TO lên 1080×1920 — cùng luật «không phóng to» của `chuoiKhoHinhRa`: phóng là bán một file nặng hơn
 *    mà không nét hơn. Master 4K ra 1216×2160; muốn 1080×1920 thì chọn «1080p» ở hộp RENDER như mọi lô.
 *  Công thức bề ngang cửa sổ PHẢI trùng biểu thức ffmpeg của mắt `crop` (`round(ih*9/32)*2`), không thì
 *  khổ chuẩn hoá nhóm gộp lệch cửa sổ 2 px và `pad` vẽ hai sọc đen 1 px.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * QUỸ ĐẠO — BỐN BƯỚC, MỖI BƯỚC MỘT LÝ DO ĐO ĐƯỢC (bàn đo 5 clip ngang có mặt thật)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  1. ĐÍCH mỗi mẫu = tâm VÙNG GIỮ (`vungGiu` của Ken Burns — một định nghĩa «mặt chính» cho cả Fast Cut).
 *     Vùng rộng hơn cửa sổ (hai người đứng xa) ⇒ bám MỘT mặt chính, mặt gần đích trước nhất (bám dính —
 *     không nhảy qua lại giữa hai người có IPD ngang nhau, thứ tự IPD của MediaPipe đổi từng khung).
 *     Mẫu không thấy mặt ⇒ giữ đích trước (đầu clip chưa thấy ⇒ lấy đích thấy đầu tiên; cả clip không thấy
 *     ⇒ giữa khung).
 *  2. TRUNG VỊ 3 mẫu — bỏ một mẫu lạc (bộ dò bắt nhầm một khung) mà không trễ quá 0,2 s.
 *  3. VÙNG CHẾT — máy quay đứng yên khi tâm mặt còn trong ±`vungChet` bề ngang cửa sổ quanh tâm cửa sổ;
 *     mặt ra khỏi đó thì kéo cửa sổ vừa đủ. Đây là thứ làm «đứng yên» thật sự đứng yên (người nói lắc đầu).
 *  4. GAUSS hai chiều (σ = `sigmaGiay`) — pha không, không trễ; biến mọi cú kéo bậc thành một đường cong
 *     gia tốc nhỏ. Rồi kẹp cửa sổ trong khung, đổi sang % của khoảng trượt, rút gọn mốc (RDP, sai số dưới
 *     nửa điểm ảnh nguồn) để biểu thức không mang 300 mốc cho một clip một phút.
 */
import type { DiemMoc } from './duongCong';
import { chuanHoa, giaTriTai } from './duongCong';
import { vungGiu, type MatKhung } from './kenBurns';
import type { BanDoc } from './types';

/** Khổ điểm ảnh (px). */
export interface KhoPx {
  w: number;
  h: number;
}

/** Khổ chẵn ≥ 2 — cùng phép `chan` của engine/nenMo.ts (yuv420p đòi hai cạnh chẵn). */
function chan(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

/** Bề ngang cửa sổ 9:16 của khung cao `h` — TRÙNG biểu thức `round(ih*9/32)*2` của mắt `crop`. */
export function ngangCuaSo(h: number): number {
  return Math.max(2, Math.round((h * 9) / 32) * 2);
}

/**
 * Tuỳ chọn này có ĐỔI khung của nguồn `w×h` không: khác `'tat'` VÀ nguồn NGANG (w > h theo probe).
 * Nguồn dọc/vuông giữ nguyên hình học (vẫn nén lại như mọi lô có khổ ra — `epNenLai`). Không biết khổ
 * (không probe) ⇒ không đổi — thà giữ khung gốc còn hơn đoán.
 */
export function banDocApDung(kieu: BanDoc | null | undefined, w: number | undefined, h: number | undefined): boolean {
  if (!kieu || kieu === 'tat') return false;
  return !!w && !!h && w > h;
}

/** Khổ khung RA của bản dọc cho nguồn `w×h` — xem «KHỔ RA» ở đầu file. `null` khi không áp. */
export function khoBanDoc(kieu: BanDoc | null | undefined, w: number | undefined, h: number | undefined): KhoPx | null {
  if (!banDocApDung(kieu, w, h)) return null;
  const W = w as number;
  const H = h as number;
  if (kieu === 'nenMo') {
    const ngang = chan(H);
    return { w: ngang, h: chan((ngang * 16) / 9) };
  }
  return { w: Math.min(W, ngangCuaSo(H)), h: H };
}

/* ─────────────────────────────── quỹ đạo bám mặt ─────────────────────────────── */

/** Một mẫu engine trả (`POST /mat-quy-dao`): giây tính từ đầu clip (giờ nguồn) + các mặt thấy được. */
export interface MauMat {
  t: number;
  mat: MatKhung[];
}

/**
 * Đọc thân `POST /mat-quy-dao` — THUẦN (cầu `quyDaoMatQuaEngine` ở host.ts gọi, gate gọi thẳng). Hình dạng
 * sai ⇒ `null`; mẫu/mặt hỏng hình bị bỏ từng cái, không ném — cùng lệ `doMatQuaEngine`.
 */
export function docMauMat(
  j: unknown,
): { width: number; height: number; mau: MauMat[]; dinhDanh: string | null } | null {
  const o = j as { width?: unknown; height?: unknown; mau?: unknown; dinhDanh?: unknown } | null;
  if (!o || !Array.isArray(o.mau) || typeof o.width !== 'number' || typeof o.height !== 'number') return null;
  const mau: MauMat[] = [];
  for (const m of o.mau as Array<{ t?: unknown; faces?: unknown }>) {
    if (typeof m?.t !== 'number' || !Number.isFinite(m.t) || !Array.isArray(m.faces)) continue;
    const mat: MatKhung[] = [];
    for (const f of m.faces as Array<{ box?: unknown; ipd?: unknown }>) {
      const b = f?.box;
      if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      if (typeof f.ipd !== 'number' || !Number.isFinite(f.ipd)) continue;
      mat.push({ hop: { x0: b[0], y0: b[1], x1: b[2], y1: b[3] }, ipd: f.ipd });
    }
    mau.push({ t: m.t, mat });
  }
  return { width: o.width, height: o.height, mau, dinhDanh: laDinhDanhEngine(o.dinhDanh) ? o.dinhDanh : null };
}

/** Hằng của quỹ đạo — MỘT chỗ; đổi ở đây là đổi cho cả đường xuất lẫn bàn đo. */
export const QUY_DAO_DOC = {
  /** Mẫu/giây engine lấy (đặc tả: 5 khung/s). */
  fps: 5,
  /** Nửa bề rộng vùng chết, theo PHẦN bề ngang cửa sổ. */
  vungChet: 0.1,
  /** σ Gauss hai chiều, giây. */
  sigmaGiay: 0.5,
  /** Sai số rút gọn mốc, điểm ảnh NGUỒN. */
  saiSoPx: 0.4,
  /** Trần số mốc — biểu thức là CÂY (`bieuThucDuongCongCay`, lồng log₂ tầng) nên trần này giữ ĐỘ DÀI argv
   *  (~50 ký tự/mốc), không phải độ lồng. Quá trần ⇒ nới sai số, không bỏ đoạn. */
  tranMoc: 160,
  /** Vùng an toàn để ĐO: tâm mặt nằm trong phần giữa chừng này của cửa sổ. */
  vungAnToan: 0.8,
} as const;

/* ─────────────────────────────── định danh bám mặt (R06) ─────────────────────────────── */
/*
 * Con dấu clip của lô bám mặt phải nói file được dựng bằng BỘ DÒ NÀO. Hai lỗ nó bịt (đo 24/09, bàn
 * `24-kiem-audit-codex/f4-con-dau-ban-doc`):
 *  · F4a — engine vắng/lỗi ⇒ cửa sổ đứng giữa khung, nhưng con dấu vẫn ghi «xong» ⇒ engine sống lại trong
 *    phiên mà RENDER CHANGED ra 0 clip. Nay đích rơi-về-giữa đóng định danh RỖNG (`dinhDanhBamMat(null)`):
 *    nó chỉ khớp khi phiên CHƯA biết bộ dò nào — engine hiện ra là clip ấy thành «cũ».
 *  · F4b — ba quỹ đạo khác nhau (đổi cạnh dò 960 → 640/1280) cho ba argv khác mà cùng một con dấu. Nay
 *    engine khai định danh tất định (`/health.matQuyDaoDinhDanh`, và `dinhDanh` trong thân `/mat-quy-dao`:
 *    mediapipe/opencv, sha model, hằng lấy mẫu, phiên bản thuật toán) và app ghép phần CỦA MÌNH dưới đây.
 * CẮT GIỮA CỐ Ý (lô không bật bám mặt, clip dọc, mẫu không thấy mặt nào) KHÔNG phải rơi-về-giữa: lô không
 * bám mặt không mở ô nào (K15), còn «không thấy mặt» là bộ dò đã chạy xong ⇒ đóng định danh thật.
 */

/** Phiên bản thuật toán quỹ đạo PHÍA APP (`dichThoMoiMau` → `dungQuyDaoDoc`, `vungGiu`). Đổi phép mà
 *  `QUY_DAO_DOC` đứng yên ⇒ TĂNG số này; đổi một hằng của `QUY_DAO_DOC` thì phần băm dưới tự đổi. */
export const PHIEN_BAN_QUY_DAO_APP = 1;

/** FNV-1a 32 bit, 8 hex — đủ để hai bộ hằng khác nhau ra hai chuỗi; không phải băm bảo mật. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Phần APP của định danh: phiên bản + băm hằng quỹ đạo. Hằng trong một phiên (con dấu chỉ sống một phiên). */
export const DINH_DANH_QUY_DAO_APP = `q${PHIEN_BAN_QUY_DAO_APP}.${fnv1a(JSON.stringify(QUY_DAO_DOC))}`;

/** Định danh engine hợp lệ: 8–64 hex thường — không bao giờ mang `|` (dấu ngăn ô của con dấu). */
export function laDinhDanhEngine(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{8,64}$/.test(v);
}

/**
 * Định danh bám mặt ĐẦY ĐỦ = phần app ⊕ phần engine. Phần engine vắng/hỏng ⇒ rỗng = «không có bộ dò nào»:
 * đó là định danh của một file rơi về giữa khung, và cũng là định danh HIỆN TẠI của một phiên chưa từng
 * thấy engine khai bộ dò — nên hai cái khớp nhau (không đòi cắt lại khi cắt lại cũng chỉ ra đúng file ấy).
 */
export function dinhDanhBamMat(engine: string | null | undefined): string {
  return `${DINH_DANH_QUY_DAO_APP}@${laDinhDanhEngine(engine) ? engine : ''}`;
}

/**
 * Định danh bám mặt đóng vào con dấu TỪNG clip sau một lô: của item chứa clip (item rời, hay item NHÓM mà
 * clip là một mảnh — file gộp là một file), vắng thì `macDinh` (định danh hiện tại của phiên: clip dọc/lô
 * không có đích ngang). `items` là plan ĐÃ QUA SÂN (`stagePlanBanDoc` ghi `dinhDanhBamMat`).
 */
export function dinhDanhDongDau(
  items: ReadonlyArray<{ segmentId: string; pieces?: ReadonlyArray<{ segmentId: string }>; dinhDanhBamMat?: string }>,
  macDinh: string,
): (id: string) => string {
  const theoId = new Map<string, string>();
  for (const it of items) {
    if (it.dinhDanhBamMat === undefined) continue;
    theoId.set(it.segmentId, it.dinhDanhBamMat);
    for (const manh of it.pieces ?? []) theoId.set(manh.segmentId, it.dinhDanhBamMat);
  }
  return (id) => theoId.get(id) ?? macDinh;
}

const kep = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const tamHop = (m: MatKhung) => (m.hop.x0 + m.hop.x1) / 2;

/**
 * BƯỚC 1 — tâm đích thô (0..1 bề ngang nguồn) mỗi mẫu, `null` khi mẫu không có mặt. `r` = bề ngang cửa
 * sổ theo phần bề ngang nguồn.
 */
export function dichThoMoiMau(mau: readonly MauMat[], r: number): Array<number | null> {
  let truoc: number | null = null;
  return mau.map((m) => {
    const vung = vungGiu(m.mat);
    if (!vung) return null;
    let dich: number;
    if (vung.x1 - vung.x0 <= r * 0.9) {
      dich = (vung.x0 + vung.x1) / 2;
    } else {
      // Vùng không vừa cửa sổ ⇒ bám MỘT mặt chính; gần đích trước nhất (bám dính), chưa có thì mặt lớn nhất.
      const lon = Math.max(...m.mat.map((f) => f.ipd));
      const chinh = m.mat.filter((f) => f.ipd >= lon * 0.5);
      const chon = truoc === null
        ? chinh.reduce((a, b) => (b.ipd > a.ipd ? b : a))
        : chinh.reduce((a, b) => (Math.abs(tamHop(b) - (truoc as number)) < Math.abs(tamHop(a) - (truoc as number)) ? b : a));
      dich = tamHop(chon);
    }
    truoc = dich;
    return dich;
  });
}

/** Lấp mẫu trống: giữ đích trước; đầu clip trống ⇒ đích thấy đầu tiên; cả clip trống ⇒ 0,5. */
function lapTrong(ds: ReadonlyArray<number | null>): number[] {
  const dau = ds.find((v): v is number => v !== null);
  if (dau === undefined) return ds.map(() => 0.5);
  let giu = dau;
  return ds.map((v) => (v === null ? giu : (giu = v)));
}

function trungVi3(ds: readonly number[]): number[] {
  return ds.map((v, i) => {
    if (i === 0 || i === ds.length - 1) return v;
    const bo = [ds[i - 1], v, ds[i + 1]].sort((a, b) => a - b);
    return bo[1];
  });
}

/** Vùng chết: tâm cửa sổ đứng yên tới khi đích ra khỏi ±`nua` quanh nó, rồi kéo vừa đủ. */
function vungChet(ds: readonly number[], nua: number): number[] {
  if (ds.length === 0) return [];
  let cam = ds[0];
  return ds.map((v) => {
    if (v > cam + nua) cam = v - nua;
    else if (v < cam - nua) cam = v + nua;
    return cam;
  });
}

/** Gauss hai chiều (pha không), biên phản xạ. `sigma` tính bằng SỐ MẪU. */
function gauss(ds: readonly number[], sigma: number): number[] {
  if (!(sigma > 0) || ds.length < 3) return [...ds];
  const R = Math.ceil(sigma * 3);
  const w: number[] = [];
  for (let k = -R; k <= R; k += 1) w.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  const n = ds.length;
  const lay = (i: number) => {
    let j = i;
    while (j < 0 || j >= n) j = j < 0 ? -j : 2 * (n - 1) - j;
    return ds[j];
  };
  return ds.map((_, i) => {
    let s = 0;
    let tong = 0;
    for (let k = -R; k <= R; k += 1) {
      s += w[k + R] * lay(i + k);
      tong += w[k + R];
    }
    return s / tong;
  });
}

/** Rút gọn Ramer–Douglas–Peucker trên (t, giá trị) — sai số theo trục giá trị. */
function rutGon(ds: readonly DiemMoc[], saiSo: number): DiemMoc[] {
  if (ds.length <= 2) return [...ds];
  const giu = new Array<boolean>(ds.length).fill(false);
  giu[0] = true;
  giu[ds.length - 1] = true;
  const ngan: Array<[number, number]> = [[0, ds.length - 1]];
  while (ngan.length) {
    const [a, b] = ngan.pop() as [number, number];
    const A = ds[a];
    const B = ds[b];
    let xa = -1;
    let iXa = -1;
    for (let i = a + 1; i < b; i += 1) {
      const u = (ds[i].tSec - A.tSec) / (B.tSec - A.tSec || 1);
      const lech = Math.abs(ds[i].giaTri - (A.giaTri + (B.giaTri - A.giaTri) * u));
      if (lech > xa) {
        xa = lech;
        iXa = i;
      }
    }
    if (xa > saiSo && iXa > 0) {
      giu[iXa] = true;
      ngan.push([a, iXa], [iXa, b]);
    }
  }
  return ds.filter((_, i) => giu[i]);
}

export interface TuyChonQuyDao {
  /** `false` = ĐỐI CHỨNG DƯƠNG của bàn đo: đích thô nối thẳng, không trung vị/vùng chết/Gauss/rút gọn. */
  lamMuot?: boolean;
  /** Chỉ cho bàn đo quét tham số — đường xuất luôn dùng `QUY_DAO_DOC`. */
  vungChet?: number;
  sigmaGiay?: number;
}

/**
 * Có ít nhất một mẫu thấy mặt hợp lệ (`vungGiu`) không — dùng để phân biệt clip đã bám mặt thật
 * với clip bộ dò chạy xong nhưng không thấy mặt nào (cắt giữa khung cố ý).
 */
export function coMatTrongMau(mau: readonly MauMat[]): boolean {
  return mau.some((m) => vungGiu(m.mat) !== null);
}

/**
 * QUỸ ĐẠO của cửa sổ bám mặt — mốc (giây từ đầu clip, % của khoảng trượt 0 = sát trái, 100 = sát phải).
 * `[]` khi nguồn không ngang (không có khoảng trượt) hay không có mẫu nào ⇒ người gọi dùng giữa khung.
 */
export function dungQuyDaoDoc(mau: readonly MauMat[], nguon: KhoPx, tuyChon: TuyChonQuyDao = {}): DiemMoc[] {
  const W = nguon.w;
  const cuaSo = Math.min(W, ngangCuaSo(nguon.h));
  const truot = W - cuaSo;
  if (!(truot > 0) || mau.length === 0) return [];
  const r = cuaSo / W;
  const sach = [...mau].filter((m) => Number.isFinite(m.t)).sort((a, b) => a.t - b.t);
  const lamMuot = tuyChon.lamMuot !== false;

  let tam = lapTrong(dichThoMoiMau(sach, r));
  if (lamMuot) {
    const buoc = sach.length > 1 ? (sach[sach.length - 1].t - sach[0].t) / (sach.length - 1) : 1 / QUY_DAO_DOC.fps;
    const nua = (tuyChon.vungChet ?? QUY_DAO_DOC.vungChet) * r;
    tam = gauss(vungChet(trungVi3(tam), nua), (tuyChon.sigmaGiay ?? QUY_DAO_DOC.sigmaGiay) / (buoc || 1 / QUY_DAO_DOC.fps));
  }
  // Tâm cửa sổ ⇒ mép trái kẹp trong khung ⇒ % khoảng trượt.
  const diem: DiemMoc[] = sach.map((m, i) => ({
    tSec: m.t,
    giaTri: (kep(tam[i] - r / 2, 0, 1 - r) / (1 - r)) * 100,
  }));
  const moc = chuanHoa(diem);
  if (!lamMuot) return moc;
  let saiSo = (QUY_DAO_DOC.saiSoPx / truot) * 100;
  let gon = rutGon(moc, saiSo);
  while (gon.length > QUY_DAO_DOC.tranMoc) {
    saiSo *= 1.5;
    gon = rutGon(moc, saiSo);
  }
  return gon;
}

/**
 * Mép trái cửa sổ (px nguồn) tại giây `t` — cùng phép nội suy với biểu thức (`giaTriTai` ⇔
 * `bieuThucDuongCong`), làm tròn GẦN NHẤT như mắt `crop` (`lrint` trong vf_crop.c, `exact=1` nên không
 * bị ép về số chẵn).
 */
export function mepTraiTai(diem: readonly DiemMoc[], nguon: KhoPx, t: number): number {
  const truot = nguon.w - Math.min(nguon.w, ngangCuaSo(nguon.h));
  return Math.round((truot * giaTriTai(diem, t, 50)) / 100);
}

/**
 * HAI SỐ ĐO của một quỹ đạo (đặc tả: «tỉ lệ khung mặt nằm trong vùng an toàn; gia tốc tâm crop»):
 *  · `trongVung` — phần mẫu CÓ mặt mà tâm đích thô nằm trong `vungAnToan` giữa cửa sổ;
 *  · `giaTocRms` / `giaTocMax` — sai phân bậc hai của mép trái (px nguồn, đã làm tròn như `crop`) ở nhịp
 *    `fpsRa` khung/s, px/khung².
 */
export function doQuyDao(
  diem: readonly DiemMoc[],
  mau: readonly MauMat[],
  nguon: KhoPx,
  fpsRa: number,
): { trongVung: number; giaTocRms: number; giaTocMax: number; giaTocLienRms: number; soMoc: number } {
  const cuaSo = Math.min(nguon.w, ngangCuaSo(nguon.h));
  const r = cuaSo / nguon.w;
  const tho = dichThoMoiMau(mau, r);
  let co = 0;
  let trong = 0;
  mau.forEach((m, i) => {
    const d = tho[i];
    if (d === null) return;
    co += 1;
    const trai = mepTraiTai(diem, nguon, m.t) / nguon.w;
    const le = (r * (1 - QUY_DAO_DOC.vungAnToan)) / 2;
    if (d >= trai + le && d <= trai + r - le) trong += 1;
  });
  const cuoi = mau.length ? mau[mau.length - 1].t : 0;
  const truot = nguon.w - cuaSo;
  const x: number[] = [];
  const xLien: number[] = [];
  for (let k = 0; k / fpsRa <= cuoi + 1e-9; k += 1) {
    x.push(mepTraiTai(diem, nguon, k / fpsRa));
    xLien.push((truot * giaTriTai(diem, k / fpsRa, 50)) / 100);
  }
  // Sai phân bậc hai: trên mép ĐÃ LÀM TRÒN (cái `crop` thật làm — sàn lượng tử ~0,7 khi đang trượt đều)
  // và trên mép LIÊN TỤC (độ mượt của chính quỹ đạo).
  const sai2 = (ds: readonly number[]) => {
    let tong = 0;
    let max = 0;
    let n = 0;
    for (let k = 1; k < ds.length - 1; k += 1) {
      const a = Math.abs(ds[k + 1] - 2 * ds[k] + ds[k - 1]);
      tong += a * a;
      max = Math.max(max, a);
      n += 1;
    }
    return { rms: n ? Math.sqrt(tong / n) : 0, max };
  };
  const troN = sai2(x);
  return {
    trongVung: co ? trong / co : 1,
    giaTocRms: troN.rms,
    giaTocMax: troN.max,
    giaTocLienRms: sai2(xLien).rms,
    soMoc: diem.length,
  };
}
