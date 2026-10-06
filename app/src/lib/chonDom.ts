/**
 * CHỌN TỪNG ĐỐM (SPOT-01, 18/09) — số học thuần của lớp dấu, không React, không DOM, không store.
 *
 * ==========================================================================================
 * VÌ SAO APP CÓ MỘT BẢN CỦA `engine/retouch/spotpick.py`
 * ==========================================================================================
 * Bấm vào một dấu thì dấu ấy phải đổi trạng thái NGAY (đích 100 ms của hợp đồng §5), mà engine
 * chỉ có một worker: lời hỏi `/blemish/spots` xếp hàng SAU lượt `/preview` do chính cú bấm ấy
 * gây ra — đo được hàng trăm ms tới vài giây khi nhánh LaMa chạy. Nên app tự ghép loại trừ ↔ ứng
 * viên tại chỗ, bằng ĐÚNG luật của `spotpick.match`:
 *
 *   · khớp khi tâm cách nhau ≤ max(r_loại_trừ, r_ứng_viên, SAN_KHOP), đo theo đơn vị CẠNH DÀI;
 *   · ghép THAM LAM theo (khoảng cách, chỉ số loại trừ, chỉ số ứng viên), MỘT-MỘT trong một mặt;
 *   · loại trừ không khớp ai ⇒ MỒ CÔI («cần xem lại») — engine bỏ qua nó, không bao giờ rơi
 *     sang một đốm không liên quan.
 *
 * Bản thứ hai này BỊ RÀNG vào bản gốc bằng gate `check:retouch:chondom` — cùng bộ ca chạy qua
 * Python trong `engine/.venv`, lệch một ô là ĐỎ (cùng bài `check:retouch:crop:toan`).
 *
 * DANH TÍNH LÀ HÌNH HỌC: `blemish.spots_off` lưu bộ ba phẳng `[x, y, r, …]` ở hệ chuẩn hoá của
 * KHUNG CHƯA BIẾN ĐỔI (r theo cạnh dài) — không bao giờ là chỉ số trong danh sách dò.
 */

import type { BlemishSpot } from './api';

/** Một ứng viên của `POST /blemish/spots` — hình dạng khai MỘT lần ở `lib/api.ts`. */
export type DomUngVien = BlemishSpot;

/** 'remove' = sẽ bị xoá · 'kept' = bộ dò thấy nhưng loại của nó đang tắt (nốt ruồi…) · 'off' = Boss tắt. */
export type TrangThaiDom = BlemishSpot['state'];

/** Ba trường của `params.blemish` quyết định một LOẠI đốm có bị xoá không — `blemish._weight`. */
export interface TrongSoDom {
  acne_weight: number;
  freckle_weight: number;
  remove_moles: boolean;
}

/** `spotpick.MAX_OFF`. */
export const TRAN_LOAI_TRU = 4096;

/**
 * `spotpick.SAN_KHOP` — SÀN dung sai, đơn vị cạnh dài chuẩn hoá (2,4 px ở khổ 1600, 12,3 px ở
 * khổ 8192). Có sàn vì độ trôi tâm của bộ dò giữa khổ XEM và khổ XUẤT gần như KHÔNG co theo bán
 * kính, còn `max(r)` thì co: đo 18/09 trên demo_train_19 (1600 ↔ 8192, 41 cặp ghép được) trôi
 * trung vị 0,809 px và cặp chật nhất còn lề 3 % — đủ để một đốm mang vòng xanh «đã giữ» trên màn
 * vẫn bị xoá trong file xuất. Trần trên của sàn là cặp ỨNG VIÊN gần nhau nhất (0,004681, tức
 * 3,1× sàn) nên loại trừ vẫn không với sang đốm kề bên. Đổi số này thì đổi cả `spotpick.py` —
 * gate `check:retouch:chondom` so từng ô.
 */
export const SAN_KHOP = 0.0015;

/** Một loại trừ hợp lệ + vị trí của nó trong mảng phẳng (để gỡ đúng bộ ba, kể cả khi mảng có rác). */
export interface LoaiTru {
  x: number;
  y: number;
  r: number;
  /** Chỉ số của `x` trong mảng phẳng gốc. */
  viTri: number;
}

/** `spotpick.parse_off` — bộ ba thiếu số, NaN/∞ hay r ≤ 0 bị bỏ từng cái một, không ném. */
export function tachLoaiTru(flat: readonly unknown[] | null | undefined): LoaiTru[] {
  const out: LoaiTru[] = [];
  if (!Array.isArray(flat)) return out;
  for (let i = 0; i + 2 < flat.length; i += 3) {
    const x = flat[i];
    const y = flat[i + 1];
    const r = flat[i + 2];
    if (typeof x !== 'number' || typeof y !== 'number' || typeof r !== 'number') continue;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0) continue;
    out.push({ x, y, r, viTri: i });
    if (out.length >= TRAN_LOAI_TRU) break;
  }
  return out;
}

/**
 * `spotpick.match` — trả `chu[i]` = chỉ số (trong `off`) của loại trừ đã ăn ứng viên `i`, hoặc −1.
 * `w`/`h` chỉ cần ĐÚNG TỈ LỆ khung (x chia cho W còn y chia cho H, nên phải nhân lại trước khi
 * lấy cạnh huyền — ảnh dọc 2:3 mà quên là vòng dung sai dẹt 1,5 lần). Dung sai
 * `max(r_loại_trừ, r_ứng_viên, SAN_KHOP)` — xem `SAN_KHOP`.
 */
export function ghepDom(
  cands: ReadonlyArray<{ x: number; y: number; r: number }>,
  off: ReadonlyArray<{ x: number; y: number; r: number }>,
  w: number,
  h: number,
): number[] {
  const chu = new Array<number>(cands.length).fill(-1);
  if (!cands.length || !off.length) return chu;
  const canhDai = Math.max(w, h, 1);
  const kx = w / canhDai;
  const ky = h / canhDai;
  const cap: Array<[number, number, number]> = [];
  for (let j = 0; j < off.length; j += 1) {
    const e = off[j];
    for (let i = 0; i < cands.length; i += 1) {
      const c = cands[i];
      const d = Math.hypot((c.x - e.x) * kx, (c.y - e.y) * ky);
      if (d <= Math.max(e.r, c.r, SAN_KHOP)) cap.push([d, j, i]);
    }
  }
  cap.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const daDung = new Array<boolean>(off.length).fill(false);
  for (const [, j, i] of cap) {
    if (daDung[j] || chu[i] >= 0) continue;
    daDung[j] = true;
    chu[i] = j;
  }
  return chu;
}

/** `blemish._weight(kind, p) > 0` — 'spot' theo cái LỚN HƠN trong hai thanh con, y hệt engine. */
export function loaiDangXoa(kind: DomUngVien['kind'], p: TrongSoDom): boolean {
  if (kind === 'acne') return p.acne_weight > 0;
  if (kind === 'freckle') return p.freckle_weight > 0;
  if (kind === 'mole') return p.remove_moles === true;
  return Math.max(p.acne_weight, p.freckle_weight) > 0;
}

/** `spotpick.classify`. Tắt tay thắng mọi thứ: một đốm đã tắt là 'off' kể cả khi loại của nó đang tắt. */
export function trangThaiDom(kind: DomUngVien['kind'], chu: number, p: TrongSoDom): TrangThaiDom {
  if (chu >= 0) return 'off';
  return loaiDangXoa(kind, p) ? 'remove' : 'kept';
}

export interface BangDom {
  /** Trạng thái từng ứng viên, cùng thứ tự với danh sách vào. */
  trangThai: TrangThaiDom[];
  /** `chu[i]` = chỉ số loại trừ (trong `loaiTru`) đang giữ ứng viên `i`, hoặc −1. */
  chu: number[];
  loaiTru: LoaiTru[];
  /** Loại trừ không khớp ứng viên nào ở BẤT KỲ mặt nào — «cần xem lại». */
  moCoi: LoaiTru[];
}

/**
 * Bảng trạng thái của cả khung. Ghép THEO TỪNG MẶT (cùng lý do với engine: hai mảnh cắt chồng
 * nhau có thể cùng dò ra một đốm vật lý, và tắt nó là tắt ở cả hai).
 */
export function bangDom(
  cands: readonly DomUngVien[],
  flat: readonly unknown[] | null | undefined,
  p: TrongSoDom,
  w: number,
  h: number,
): BangDom {
  const loaiTru = tachLoaiTru(flat);
  const chu = new Array<number>(cands.length).fill(-1);
  const trung = new Array<boolean>(loaiTru.length).fill(false);
  const theoMat = new Map<number, number[]>();
  cands.forEach((c, i) => {
    const ds = theoMat.get(c.face);
    if (ds) ds.push(i);
    else theoMat.set(c.face, [i]);
  });
  for (const ds of theoMat.values()) {
    const con = ghepDom(ds.map((i) => cands[i]), loaiTru, w, h);
    con.forEach((j, k) => {
      if (j < 0) return;
      chu[ds[k]] = j;
      trung[j] = true;
    });
  }
  return {
    trangThai: cands.map((c, i) => trangThaiDom(c.kind, chu[i], p)),
    chu,
    loaiTru,
    moCoi: loaiTru.filter((_, j) => !trung[j]),
  };
}

/** Gỡ bộ ba ở `viTri` khỏi mảng phẳng. Mảng mới — cây params bất biến. */
export function goLoaiTru(flat: readonly number[], viTri: number): number[] {
  return [...flat.slice(0, viTri), ...flat.slice(viTri + 3)];
}

/**
 * BẤM MỘT DẤU: đang tắt ⇒ bật lại (gỡ đúng loại trừ đang giữ nó); đang bật ⇒ tắt (ghi bộ ba của
 * chính ứng viên — engine đã làm tròn 6 chữ số, app KHÔNG làm tròn thêm lần nào). Trả `null` khi
 * không có gì để đổi: ứng viên 'kept' (loại của nó đang tắt — engine vốn không đụng, tắt thêm là
 * ghi một loại trừ vô nghĩa vào recipe) hoặc recipe đã chạm trần.
 */
export function batTatDom(
  flat: readonly number[],
  bang: BangDom,
  i: number,
  cand: DomUngVien,
): number[] | null {
  const j = bang.chu[i];
  if (j >= 0) return goLoaiTru(flat, bang.loaiTru[j].viTri);
  if (bang.trangThai[i] !== 'remove') return null;
  if (bang.loaiTru.length >= TRAN_LOAI_TRU) return null;
  return [...flat, cand.x, cand.y, cand.r];
}
