/**
 * KÉO TRỰC TIẾP TRÊN ẢNH (TAT) — lõi phía app (HM-RT-09).
 *
 * Cầm công cụ ở nhóm HSL hoặc Curves (nút trên tiêu đề nhóm, `panels/TatNut.tsx`) rồi:
 *   · RÊ trên ảnh ⇒ `POST /tat/pick` theo nhịp ⇒ panel hiện dải dưới con trỏ (HSL) / chấm trên đường cong
 *     đúng giá trị pixel TRƯỚC đường cong (Curves). Engine đọc số trong CHÍNH pipeline — xem
 *     `engine/retouch/lay_mau.py` (khối TAT).
 *   · NHẤN ⇒ lấy mẫu NGAY tại điểm nhấn và KHOÁ: HSL khoá dải có trọng số lớn nhất (panel nhảy tới dải ấy),
 *     Curves khoá tông (dời điểm có sẵn trong ±`TAT_BAT_DIEM`, không thì chèn điểm mới ĐÚNG trên nét).
 *   · KÉO DỌC (lên = tăng) ⇒ đổi đúng một trường qua `useStore.setParam` pha 'drag'; NHẢ ⇒ pha 'commit' ⇒ MỘT
 *     bước undo cho cả cử chỉ (mốc lùi = trạng thái trước cú nhấn — hợp đồng `setParam`). Nhấn mà không kéo ⇒
 *     không ghi gì, không bước undo.
 *
 * VÌ SAO KHOÁ LÚC NHẤN (bài của Compositor, MIT — `Document/HueSaturation.swift`: nó lấy mẫu trên ảnh ĐÃ chỉnh,
 * nên phải khoá để dải khỏi trượt sang dải bên sau mỗi nấc kéo). SKY lấy mẫu TRƯỚC bước nên số không trôi theo
 * chính cú kéo, nhưng khoá vẫn là hợp đồng: một cử chỉ = một trường = một bước undo.
 *
 * KÉO DỌC, KHÔNG NGANG — lựa chọn của SKY (đặc tả ghi rõ «kéo dọc, có Lum là kiểu Lightroom»): Compositor kéo
 * NGANG chỉ đổi Sat. Ở SKY một chiều cho cả HSL lẫn Curves (đường cong vốn đọc lên = sáng), và phím bổ trợ chọn
 * trường HSL lúc nhấn: trần = Saturation · ⌘ = Hue · ⌥ = Luminance. Độ nhạy: HSL 1 nấc / `TAT_HSL_PX` px
 * (Compositor /2), Curves trọn thang 0..1 trên `TAT_CONG_PX` px.
 *
 * NHỊP RÊ (BAY-RETOUCH §I mục 1 — preview một request bay): tối đa MỘT request đang bay; các cú rê dồn
 * lại, cú mới nhất đi sau `TAT_NHIP_MS`. Kết quả cũ về muộn (đã rời ảnh / đổi nhóm / cú rê sau đã bắn) bị bỏ.
 */
import { levelsPick as apiLevelsPick, tatPick as apiTatPick, type TatDai, type TatPickResult } from '../lib/api';
import { clamp, clamp01 } from '../lib/clamp';
import { chuanHoaLevels } from '../lib/levelsXepChong';
import { isCanvas, toPlainParams, type HSLParams, type LevelsParams, type RetouchParams } from '../lib/types';
import { giaTriCong, insertPoint, movePoint, toCurveFlat, toCurvePoints, type CurvePoint } from '../components/panels/CurveEditor';
import type { TatPhim, TatTay } from '../components/TatOverlay';
import { useStore } from './useStore';
import { useToolStore, type KenhCong, type TatNhom } from './useToolStore';

/** Cờ `/health.features` của `POST /tat/pick`. Vắng = engine cũ trả 404 ⇒ hai nút TAT mờ. */
export const TAT_FEATURE = 'tatPick';
/** Khoảng nghỉ giữa hai lượt hỏi khi rê — ≤ ~20 lượt/giây, luôn ≤ 1 lượt đang bay. */
export const TAT_NHIP_MS = 50;
/** Bán kính ô (tỉ lệ cạnh dài) — ~3 px ở khổ xem thử 1600, «ô 3×3» của đặc tả (= `lay_mau.R_TAT`). */
export const TAT_R = 0.002;
/** HSL: số px kéo cho MỘT nấc thanh trượt (thang −100..100). */
export const TAT_HSL_PX = 2;
/** Curves: số px kéo cho trọn thang 0..1 (500 px ≈ 0,5 mức 8-bit mỗi px). Xem thử trên app dev 24/09 với 300 px:
 *  một cú kéo 54 px nhấc điểm 46 mức — quá gắt cho việc tinh chỉnh tông; 500 px cho cú kéo 60 px ≈ 30 mức. */
export const TAT_CONG_PX = 500;
/** Curves: điểm có sẵn cách tông vừa nhấn ≤ ngần này (theo x, 0..1 ≈ 5 mức 8-bit) thì DỜI nó, không chèn thêm. */
export const TAT_BAT_DIEM = 0.02;

/* Kiểu của api (không nhập `types.ts`) phải trùng tên trường HSL của app — sai một tên là lỗi build ở đây. */
type _DaiTrung = [TatDai] extends [keyof HSLParams] ? ([keyof HSLParams] extends [TatDai] ? true : never) : never;
const _daiTrung: _DaiTrung = true;
void _daiTrung;

/** Bốn nhóm màu mà engine đọc cho câu hỏi này + phiên bản xử lý — qua CHÍNH `toPlainParams` (một cách lên dây).
 *  Levels đi ở dạng ĐÃ CHUẨN HOÁ (HM-RT-11): cùng pixel với dạng cũ, và là hợp đồng của `/levels/pick` (ống hút
 *  chỉ đổi ba bộ kênh — bộ cũ `channel` = r/g/b phải dời vào bộ kênh trước, không thì ghi lại là chồng hai bộ). */
export function phanMauTat(params: RetouchParams): Record<string, unknown> {
  const plain = toPlainParams(params);
  return {
    pipeline_version: plain.pipeline_version,
    color: plain.color,
    calibration: plain.calibration,
    levels: chuanHoaLevels(plain.levels as Partial<LevelsParams>),
    curve: plain.curve,
  };
}

/** Giá trị trên trục hoành của KÊNH đang hiện: RGB = điểm đường RGB đọc theo CHẾ ĐỘ đường cong — engine trả
 *  `truocCurve.x` (HM-RT-04: «luminance» đọc độ sáng Rec.709; standard/filmlike = trung bình ba kênh, quy ước
 *  RawTherapee); engine cũ không trả ⇒ trung bình. R/G/B = đầu vào đường kênh ấy. */
export function xTrenCong(kq: Extract<TatPickResult, { ok: true }>, kenh: KenhCong): number {
  if (kenh === 'rgb') {
    const x = kq.truocCurve.x;
    return typeof x === 'number' && Number.isFinite(x) ? x
      : (kq.truocCurve.rgb[0] + kq.truocCurve.rgb[1] + kq.truocCurve.rgb[2]) / 3;
  }
  return kq.truocCurve.kenh[kenh === 'r' ? 0 : kenh === 'g' ? 1 : 2];
}

function anhDangMo() {
  const s = useStore.getState();
  const photo = s.photoId ? s.photos[s.photoId] : null;
  return photo && !isCanvas(photo) ? photo : null;
}

/* ── RÊ ───────────────────────────────────────────────────────────────────────────────────── */

let henRe: ReturnType<typeof setTimeout> | null = null;
let dangBay = false;
let choRe: { x: number; y: number } | null = null;
let luotRe = 0;

function lenLichRe(): void {
  if (henRe === null && !dangBay && choRe) henRe = setTimeout(bayRe, TAT_NHIP_MS);
}

async function bayRe(): Promise<void> {
  henRe = null;
  const p = choRe;
  choRe = null;
  const photo = anhDangMo();
  if (!p || !photo || useToolStore.getState().tat === null || cuChi) return;
  const luot = ++luotRe;
  dangBay = true;
  let kq: TatPickResult | null = null;
  try {
    kq = await apiTatPick(photo.path, phanMauTat(photo.params), p.x, p.y, TAT_R, useStore.getState().previewNonce);
  } catch {
    kq = null;
  } finally {
    dangBay = false;
  }
  if (luot === luotRe && useToolStore.getState().tat !== null && useStore.getState().photoId === photo.id) {
    useToolStore.getState().setTatMau({ photoId: photo.id, x: p.x, y: p.y, kq });
  }
  lenLichRe();
}

/** Con trỏ rê trên ảnh — điểm 0..1 trên ảnh CHƯA BIẾN ĐỔI; `null` = rời ảnh (chấm tắt). */
export function tatRe(p: { x: number; y: number } | null): void {
  if (!p) {
    choRe = null;
    if (henRe !== null) clearTimeout(henRe);
    henRe = null;
    luotRe += 1; // lượt đang bay về sau khi đã rời ảnh không được vẽ lại chấm
    if (!cuChi && useToolStore.getState().tatMau) useToolStore.getState().setTatMau(null);
    return;
  }
  choRe = p;
  lenLichRe();
}

/* ── CỬ CHỈ NHẤN–KÉO–NHẢ ──────────────────────────────────────────────────────────────────── */

type Khoa =
  | { loai: 'hsl'; path: string; v0: number }
  | { loai: 'curve'; path: string; diem: CurvePoint[]; idx: number; y0: number };

interface CuChi {
  luot: number;
  photoId: string;
  nhom: TatNhom;
  phim: TatPhim;
  dy: number;
  khoa: Khoa | null;
  /** Giá trị cuối đã ghi (pha 'drag') — `undefined` = chưa ghi gì ⇒ nhả không commit. */
  cuoi: unknown;
  daNha: boolean;
}

let cuChi: CuChi | null = null;
let luotCuChi = 0;

/** Khoá của cử chỉ từ mẫu tại điểm nhấn. `null` = không có gì để kéo (ô trung tính ở HSL). */
export function khoaTuMau(nhom: TatNhom, kq: Extract<TatPickResult, { ok: true }>, phim: TatPhim,
  params: RetouchParams, kenh: KenhCong): Khoa | null {
  if (nhom === 'hsl') {
    if (!kq.dai) return null;
    const truong = phim.hue ? 'hue' : phim.lum ? 'luminance' : 'saturation';
    const path = `hsl.${kq.dai}.${truong}`;
    const v = (params.hsl[kq.dai] as unknown as Record<string, unknown>)[truong];
    return { loai: 'hsl', path, v0: typeof v === 'number' && Number.isFinite(v) ? v : 0 };
  }
  const x0 = clamp01(xTrenCong(kq, kenh));
  const diem = toCurvePoints((params.curve as unknown as Record<KenhCong, number[]>)[kenh]);
  /* Điểm có sẵn gần nhất theo x trong tầm bắt ⇒ DỜI nó (kể cả hai đầu mút: x khoá ở 0/1, chỉ y đổi). */
  let gan = -1;
  let ganD = TAT_BAT_DIEM;
  diem.forEach((p, i) => {
    const d = Math.abs(p.x - x0);
    if (d <= ganD) { ganD = d; gan = i; }
  });
  if (gan >= 0) return { loai: 'curve', path: `curve.${kenh}`, diem, idx: gan, y0: diem[gan].y };
  /* Chèn ĐÚNG trên nét đang vẽ ⇒ cú kéo bắt đầu từ chính chỗ mắt đang thấy, không nhảy. (Một điểm mới trên nét
     vẫn đổi hệ số góc Fritsch–Carlson ở hai bên nên hình KHÔNG trùng tuyệt đối — vì thế nhấn mà không kéo
     thì không ghi gì cả.) */
  const chen = insertPoint(diem, x0, giaTriCong(diem, x0));
  if (chen) return { loai: 'curve', path: `curve.${kenh}`, diem: chen.points, idx: chen.index, y0: chen.points[chen.index].y };
  /* Đủ 16 điểm: dời điểm gần nhất theo x, bất kể xa — còn hơn một cử chỉ câm. */
  let i0 = 0;
  diem.forEach((p, i) => { if (Math.abs(p.x - x0) < Math.abs(diem[i0].x - x0)) i0 = i; });
  return { loai: 'curve', path: `curve.${kenh}`, diem, idx: i0, y0: diem[i0].y };
}

/** Giá trị cần ghi cho độ dời dọc `dy` (px, xuống là dương) — lên = tăng. */
export function giaTriKeo(khoa: Khoa, dy: number): unknown {
  if (khoa.loai === 'hsl') return clamp(Math.round(khoa.v0 - dy / TAT_HSL_PX), -100, 100);
  const next = movePoint(khoa.diem, khoa.idx, khoa.diem[khoa.idx].x, khoa.y0 - dy / TAT_CONG_PX);
  return toCurveFlat(next);
}

function apDung(c: CuChi, phase: 'drag' | 'commit'): void {
  if (!c.khoa || useStore.getState().photoId !== c.photoId) return;
  const v = phase === 'commit' ? c.cuoi : giaTriKeo(c.khoa, c.dy);
  if (v === undefined) return;
  if (phase === 'drag') {
    if (c.cuoi !== undefined && JSON.stringify(c.cuoi) === JSON.stringify(v)) return;
    c.cuoi = v;
  }
  useStore.getState().setParam(c.khoa.path as never, v as never, phase);
}

function ketThuc(c: CuChi): void {
  if (cuChi === c) cuChi = null;
  if (c.cuoi !== undefined) apDung(c, 'commit');
}

/* ── ỐNG HÚT LEVELS (HM-RT-11) — cùng lớp bắt chuột, KHÁC cử chỉ: bấm–nhả (không kéo) ⇒ `/levels/pick` ⇒ cả nhóm
   Levels vào thanh, MỘT bước undo; thành công thì NHẢ công cụ (luật ống hút WB: chấm xong là đặt xuống — cú bấm lỡ
   tay sau đó không được âm thầm đổi màu). `ok:false` ⇒ không ghi, vẫn cầm, panel nói lý do. Chấm lúc NHẢ tay như
   ống hút WB; hai cú dồn ⇒ chỉ cú sau được ghi. ──────────────────────────────────────────────────────────── */

let choLevels: { photoId: string; x: number; y: number } | null = null;
let luotLevels = 0;

async function chamLevels(photoId: string, x: number, y: number): Promise<void> {
  const tool = useToolStore.getState();
  const photo = anhDangMo();
  if (!photo || photo.id !== photoId || tool.tat !== 'levels') return;
  const diem = tool.levelsOngHut;
  const cua = ++luotLevels;
  tool.setLevelsBan(true);
  tool.setLevelsNote(null);
  try {
    const kq = await apiLevelsPick(photo.path, phanMauTat(photo.params), x, y, TAT_R, diem,
      useStore.getState().previewNonce);
    if (cua !== luotLevels) return;
    if (!kq.ok) {
      useToolStore.getState().setLevelsNote({ photoId, loai: 'pick', ma: kq.lyDo });
      return;
    }
    useStore.getState().applyLevels(photoId, kq.levels, 'levels picker');
    if (kq.canhBao.includes('cham-tran')) useToolStore.getState().setLevelsNote({ photoId, loai: 'pick', ma: 'cham-tran' });
    if (useToolStore.getState().tat === 'levels') useToolStore.getState().setTat(null);
  } catch {
    if (cua === luotLevels) useToolStore.getState().setLevelsNote({ photoId, loai: 'pick', ma: 'im' });
  } finally {
    if (cua === luotLevels) useToolStore.getState().setLevelsBan(false);
  }
}

/** Nhấn trên ảnh — điểm 0..1 (ảnh chưa biến đổi) + phím bổ trợ lúc nhấn. */
export function tatNhan(p: { x: number; y: number }, phim: TatPhim): void {
  const photo = anhDangMo();
  const tool = useToolStore.getState();
  const nhom = tool.tat;
  if (!photo || !nhom) return;
  choRe = null;
  if (henRe !== null) clearTimeout(henRe);
  henRe = null;
  luotRe += 1;
  if (nhom === 'levels') {
    choLevels = { photoId: photo.id, x: p.x, y: p.y };
    return;
  }
  const c: CuChi = { luot: ++luotCuChi, photoId: photo.id, nhom, phim, dy: 0, khoa: null, cuoi: undefined, daNha: false };
  cuChi = c;
  void apiTatPick(photo.path, phanMauTat(photo.params), p.x, p.y, TAT_R, useStore.getState().previewNonce).then((kq) => {
    if (cuChi !== c && !c.daNha) return;
    if (useStore.getState().photoId !== c.photoId || useToolStore.getState().tat !== nhom) return;
    useToolStore.getState().setTatMau({ photoId: c.photoId, x: p.x, y: p.y, kq });
    if (!kq.ok) return;
    const now = anhDangMo();
    if (!now) return;
    c.khoa = khoaTuMau(nhom, kq, phim, now.params, useToolStore.getState().curveKenh);
    if (c.khoa?.loai === 'hsl' && kq.dai) useToolStore.getState().setHslDai(kq.dai);
    if (c.dy !== 0) apDung(c, 'drag');
    if (c.daNha) ketThuc(c);
  }).catch(() => {
    if (cuChi === c) useToolStore.getState().setTatMau({ photoId: c.photoId, x: p.x, y: p.y, kq: null });
  });
}

/** Độ dời từ điểm nhấn, px màn hình (bố cục). Chỉ trục dọc có nghĩa. */
export function tatKeo(_dx: number, dy: number): void {
  const c = cuChi;
  if (!c) return;
  c.dy = dy;
  if (c.khoa) apDung(c, 'drag');
}

/** Nhả tay. Mẫu lúc nhấn chưa về ⇒ chốt khi nó về (xem `tatNhan`). Ống hút Levels: chấm tại điểm nhấn. */
export function tatNha(): void {
  const l = choLevels;
  choLevels = null;
  if (l) void chamLevels(l.photoId, l.x, l.y);
  const c = cuChi;
  if (!c) return;
  c.daNha = true;
  cuChi = null;
  if (c.khoa) ketThuc(c);
}

/** Bốn tay cầm cho `Viewer` — MỘT đối tượng ổn định cấp module (cùng lẽ `chamOngHutTai`). */
export const TAT_TAY: TatTay = { re: tatRe, nhan: tatNhan, keo: tatKeo, nha: tatNha };

/** Cho gate: trạng thái module về như mới nạp. */
export function datLaiTat(): void {
  if (henRe !== null) clearTimeout(henRe);
  henRe = null;
  dangBay = false;
  choRe = null;
  cuChi = null;
  choLevels = null;
}
