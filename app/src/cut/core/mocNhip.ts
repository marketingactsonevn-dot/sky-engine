/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * MỐC NHỊP TRÊN THƯỚC — nhịp của một dải nhạc, đổi sang giây thước cho NAM CHÂM (HM-FC-05)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `MusicTrack.nhip` là giây tính từ ĐẦU FILE nhạc (kết quả `POST /nhip`, ghi lúc «Dựng highlight»).
 * Nam châm của timeline (`collectSnapEdges`) làm việc bằng giây THƯỚC. Hàm này là phép đổi duy nhất
 * giữa hai hệ ấy cho nhịp — và nó là phép NGƯỢC của đúng một công thức đã có: `mocNhac` ở
 * `core/nhacMoc.ts` nói giây thước `t` của dải đọc file tại `sourceOffsetSec + (t − startTime) × rate`.
 * Nên nhịp ở giây file `b` nằm ở giây thước `startTime + (b − sourceOffsetSec) / rate`. File này
 * KHÔNG sửa `nhacMoc.ts` (luật audio) — gate `check:cut:magnet` (khối nhịp) lấy từng mốc trả ra
 * đem hỏi lại `mocNhac` thật và đòi `trongFile` bằng đúng giây nhịp tới 1e-9: hai phép lệch nhau là ĐỎ.
 *
 * CHỈ MỐC NẰM TRONG KHỐI VẼ của dải: nhịp của đoạn file đã tỉa đi không có gì để hít vào.
 *
 * ═══ ZOOM RỘNG: THƯA NHỊP, KHÔNG ĐỂ NAM CHÂM «DÍNH» ═══════════════════════════════════════════
 * Nhịp 120 BPM là một mốc mỗi 0,5 s. Ở zoom vừa khung một highlight 3 phút (~6,7 px/s) đó là một mốc
 * mỗi 3,3 px — trong khi tầm hít là 8 px mỗi bên (`SNAP_THRESHOLD_PX`). Tức MỌI chỗ thả đều nằm trong
 * tầm của một nhịp nào đó: nhịp luôn thắng mép clip (gần hơn), vạch vàng luôn sáng, nam châm cũ
 * coi như chết. Nên mật độ đi theo zoom, tính bằng KHOẢNG NHỊP TRÊN MÀN HÌNH:
 *   · khoảng một nhịp ≥ `KHOANG_NHIP_TOI_THIEU_PX` ⇒ mọi nhịp;
 *   · không thì khoảng `NHIP_MOI_O` nhịp đủ ⇒ một nhịp mỗi 4 (nhịp 0, 4, 8… của file — cùng quy ước
 *     «nhịp mạnh mỗi 4» mà engine đoán; `nhipManh` không được lưu vào dự án nên không đọc nó);
 *   · không nữa ⇒ không nhịp nào (ở zoom ấy người dựng không nhắm được một nhịp bằng mắt).
 * 24 px = 3 × tầm hít: ít nhất một phần ba lane KHÔNG nằm trong tầm của nhịp nào.
 * `pps` vắng (script, đường gọi không biết zoom) ⇒ không thưa — mọi nhịp.
 *
 * File THUẦN (không store, không React) — gate gọi đúng bản mã production.
 */

import { giayClipTaiGiayNguon, rateCuaClip, type TocDoClip } from './tocDo';

/** Khoảng tối thiểu giữa hai mốc nhịp được làm nam châm, px màn hình — xem chú thích đầu file. */
export const KHOANG_NHIP_TOI_THIEU_PX = 24;
/** Zoom rộng giữ một nhịp mỗi chừng này — ô 4/4, cùng số với «nhịp mạnh mỗi 4 nhịp» của engine. */
export const NHIP_MOI_O = 4;

/** Thứ tối thiểu của một dải để đặt nhịp lên thước — `MusicTrack` hợp. */
export interface DaiCoNhip {
  startTime: number;
  duration: number;
  sourceOffsetSec?: number | null;
  tocDo?: TocDoClip | null;
  nhip?: readonly number[] | null;
}

/**
 * Bước lấy nhịp ở zoom `pps` (px/giây thước): 1 = mọi nhịp, `NHIP_MOI_O` = mỗi ô, 0 = không nhịp nào.
 * Khoảng nhịp đo bằng TRUNG BÌNH (đầu → cuối) — lưới BPM gõ tay là đều tuyệt đối, lưới dò của engine
 * lệch vài ms quanh một nhịp đều, nên trung bình là đủ và O(1).
 */
export function buocNhipTheoZoom(nhip: readonly number[], rate: number, pps: number | undefined): number {
  if (pps === undefined || nhip.length < 2) return 1;
  if (!(pps > 0) || !Number.isFinite(pps)) return 0;
  const khoangThuoc = giayClipTaiGiayNguon((nhip[nhip.length - 1] - nhip[0]) / (nhip.length - 1), rate);
  const khoangPx = khoangThuoc * pps;
  if (khoangPx >= KHOANG_NHIP_TOI_THIEU_PX) return 1;
  if (khoangPx * NHIP_MOI_O >= KHOANG_NHIP_TOI_THIEU_PX) return NHIP_MOI_O;
  return 0;
}

/**
 * Giây THƯỚC của các nhịp của `dai` nằm trong khối vẽ của nó, đã thưa theo zoom `pps`.
 * Rỗng khi dải chưa dò nhịp (vắng `nhip` = «chưa dò», không phải «không nhịp»).
 */
export function mocNhipTrenThuoc(dai: DaiCoNhip, pps?: number): number[] {
  const nhip = dai.nhip;
  if (!nhip || nhip.length === 0 || !(dai.duration > 0)) return [];
  const rate = rateCuaClip(dai);
  const buoc = buocNhipTheoZoom(nhip, rate, pps);
  if (buoc === 0) return [];
  const vao = dai.sourceOffsetSec ?? 0;
  const dau = dai.startTime;
  const cuoi = dai.startTime + dai.duration;
  const ra: number[] = [];
  for (let i = 0; i < nhip.length; i += buoc) {
    const t = dau + giayClipTaiGiayNguon(nhip[i] - vao, rate);
    if (t < dau) continue;
    if (t > cuoi) break; // nhịp tăng dần (bộ đọc dự án đã đòi) ⇒ qua đuôi là hết
    ra.push(t);
  }
  return ra;
}
