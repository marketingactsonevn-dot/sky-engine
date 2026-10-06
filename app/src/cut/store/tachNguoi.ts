/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ LƯỢT TÁCH NGƯỜI — trạng thái «đang tách người…» của từng clip mang mặt nạ «Người» (HM-AI-27)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Đúng khuôn `store/lamSachGiong.ts` (sổ làm sạch giọng) và vì cùng những lẽ đã viết ở đó:
 *   · KHÔNG nhét vào `useStore`: «đang tách 40 %» mà vào ⌘Z là rác.
 *   · CÚ BẤM GHI Ý ĐỊNH NGAY, CHUỖI ĐẾN SAU. Chọn «Người» ghi `matNa: { hinh: 'nguoi' }` qua `setSegmentMatNa`
 *     — MỘT bước undo, đồng bộ. Phép soi (`capNhatTachNguoi`) thấy «có ý định mà chưa có chuỗi (hay chuỗi
 *     không còn phủ đoạn clip)» ⇒ hỏi engine ⇒ gắn `chuoi` bằng cửa TRẦN (`datChuoiMatNaNguoi`, không lịch
 *     sử). Kết quả async ghi vào lịch sử có thể rơi GIỮA một cú kéo đang mở giao dịch và bị gộp vào nó.
 *   · MỘT LUẬT CHO MỌI CA: vừa bấm · ⌘Z/⌘⇧Z về một bản chụp chưa có chuỗi · tỉa clip RỘNG ra ngoài đoạn đã
 *     tách · mở dự án mà chuỗi hỏng hình dạng. Cả bốn là «ý định mà chuỗi không phủ», cùng một câu hỏi.
 *     Chuỗi đã tách trong phiên gắn lại tức thì từ `daTach` (engine cũng trả ngay từ đĩa).
 *   · Trong lúc chưa có chuỗi, file ra VÀ khung xem cùng coi như KHÔNG mặt nạ; con dấu chỉ mang ô «người» khi
 *     có chuỗi ⇒ clip xuất trong khe ấy tự thành stale khi chuỗi tới.
 *
 * BÁM VẬT (HM-AI-15 ≡ HM-FC-29) đi CÙNG sổ này — cùng hàng engine, cùng cửa trần, cùng luật «ý định mà chuỗi không
 * phủ». Khác «Người» ba chỗ: (1) ý định chỉ đủ khi có GỢI Ý (điểm chấm) và KHÔNG đang chấm (`dangCham` — đang chấm
 * thì chưa bám, lượt cũ bị huỷ); (2) khoá sổ phiên mang gợi ý; (3) kho đĩa của vật CÓ TRẦN (engine dọn LRU), nên
 * chuỗi mở từ file dự án được hỏi lại MỘT lần mỗi phiên (`xacNhan`) — engine trả ngay nếu còn (và chạm mốc LRU),
 * tính lại ĐÚNG khoá ấy nếu đã bị dọn.
 *
 * File export MỘT giá trị runtime (`useTachNguoi`) cho Fast Refresh — §I-bis-2; các hành động là hàm thường.
 */
import { create } from 'zustand';

import { newId } from '../core/id';
import { matNaCuaClip } from '../core/matNa';
import { phuDoan, type ChuoiMatNaNguoi } from '../core/matNaNguoi';
import { digestGoiYVat, goiYTrongClip, type GoiYVat } from '../core/matNaVat';
import type { VideoSegment } from '../types';

/** Một lượt đang sống hoặc vừa hỏng. Xong thì mục bị gỡ — kết quả nằm ở `daTach` và trên clip. */
export interface MucTachNguoi {
  pha: 'dang' | 'loi';
  taskId: string;
  xong: number;
  tong: number;
  /** Câu engine nói khi hỏng (hay mã `khongCoCo`/`khongGoiDuoc`) — bảng clip in ra, không nuốt. */
  loi?: string;
}

interface TachNguoiState {
  muc: Record<string, MucTachNguoi>;
  /** `khoaDoan(nguồn, đoạn)` → chuỗi đã tách trong phiên. */
  daTach: Record<string, ChuoiMatNaNguoi>;
  /** Nhịp «xin soi lại» — nút «Thử lại» chạm vào để effect chạy lại. */
  nhip: number;
  /** Clip đang ở chế độ CHẤM ĐIỂM vật (khung xem nhận cú bấm) — chưa bám tới khi người dựng bấm «Bám theo». */
  dangCham: string | null;
  /** Khoá chuỗi VẬT engine đã trả trong phiên này (kho vật có trần — chuỗi từ file dự án phải hỏi lại một lần). */
  xacNhan: Record<string, true>;
}

export const useTachNguoi = create<TachNguoiState>(() => ({ muc: {}, daTach: {}, nhip: 0, dangCham: null, xacNhan: {} }));

/** Một yêu cầu tách: nguồn + đoạn nguồn của clip. */
export interface YeuCauTachNguoi {
  taskId: string;
  clipId: string;
  path: string;
  batDau: number;
  ketThuc: number;
  /** Có ⇒ lượt BÁM VẬT (`POST /mat-na-vat`) với gợi ý này; vắng ⇒ tách người. */
  vat?: GoiYVat;
}

/** Kết quả của hàm chạy — hàm chạy KHÔNG ném: hỏng là `{ loi }`, huỷ là `{ huy: true }`. */
export type KetQuaChay = { chuoi: ChuoiMatNaNguoi } | { loi: string } | { huy: true };

export const khoaDoan = (path: string, batDau: number, ketThuc: number, vat?: GoiYVat): string =>
  `${path}|${batDau.toFixed(3)}|${ketThuc.toFixed(3)}${vat ? `|vat:${digestGoiYVat(vat)}` : ''}`;

function datMuc(clipId: string, muc: MucTachNguoi | null): void {
  useTachNguoi.setState((s) => {
    const moi = { ...s.muc };
    if (muc) moi[clipId] = muc;
    else delete moi[clipId];
    return { muc: moi };
  });
}

/* ═════════════════════ CẦU HUỶ — cùng khuôn `setHuyLamSach` ═══════════════════════════════════════
   Sổ là tầng THUẦN (gate chạy nó dưới Node). `useTachNguoiTuDong` cắm hàm huỷ thật lúc mount. */
let huyTask: ((taskId: string) => void) | null = null;

export function setHuyTachNguoi(f: ((taskId: string) => void) | null): void {
  huyTask = f;
}

/** Nút «Thử lại»: gỡ mục lỗi (mở lại cửa phép soi) rồi đánh một nhịp. */
export function thuLaiTachNguoi(clipId: string): void {
  datMuc(clipId, null);
  useTachNguoi.setState((s) => ({ nhip: s.nhip + 1 }));
}

/** Nút «Dừng» khi đang tách: huỷ lượt; mục đổi sang «lỗi = đã dừng» để phép soi KHÔNG tự chạy lại ngay. */
export function dungTachNguoi(clipId: string): void {
  const m = useTachNguoi.getState().muc[clipId];
  if (!m || m.pha !== 'dang') return;
  huyTask?.(m.taskId);
  datMuc(clipId, { ...m, pha: 'loi', loi: 'dung' });
}

/** Đóng dự án / `clearAll`. */
export function quenHetTachNguoi(): void {
  for (const m of Object.values(useTachNguoi.getState().muc)) if (m.pha === 'dang') huyTask?.(m.taskId);
  useTachNguoi.setState({ muc: {}, daTach: {}, dangCham: null, xacNhan: {} });
}

/** Vào chế độ chấm điểm vật cho clip (một clip một lúc). Lượt bám đang chạy của clip ấy bị phép soi huỷ. */
export function batDauChamVat(clipId: string): void {
  useTachNguoi.setState((s) => ({ dangCham: clipId, nhip: s.nhip + 1 }));
}

/** Nút «Bám theo» / rời chế độ chấm: phép soi được phép bắt đầu lượt bám. */
export function xongChamVat(): void {
  if (useTachNguoi.getState().dangCham === null) return;
  useTachNguoi.setState((s) => ({ dangCham: null, nhip: s.nhip + 1 }));
}

type SoSoi = Pick<TachNguoiState, 'dangCham' | 'xacNhan'>;

/**
 * Clip này CẦN một lượt tính không. «Người»: mặt nạ «Người», đoạn có độ dài, chưa có chuỗi PHỦ đoạn clip. «Vật»:
 * có gợi ý (khung chấm còn trong clip), KHÔNG đang chấm, và chưa có chuỗi phủ đoạn — hoặc chuỗi chưa được engine
 * xác nhận trong phiên (kho có trần).
 */
export function canTachNguoi(
  seg: Pick<VideoSegment, 'id' | 'matNa' | 'startTime' | 'endTime'>,
  so: SoSoi = useTachNguoi.getState(),
): boolean {
  // Cửa rẻ TRƯỚC: phép soi chạy mỗi lần `segments` đổi (kể cả từng khung của một cú kéo).
  const hinh = seg.matNa?.hinh;
  if (hinh !== 'nguoi' && hinh !== 'vat') return false;
  const m = matNaCuaClip(seg.matNa);
  if (!m || m.hinh !== hinh || !(seg.endTime > seg.startTime)) return false;
  if (m.hinh === 'nguoi') return !m.chuoi || !phuDoan(m.chuoi, seg.startTime, seg.endTime);
  if (!m.goiY || so.dangCham === seg.id || !goiYTrongClip(m.goiY, seg.startTime, seg.endTime)) return false;
  return !m.chuoi || !phuDoan(m.chuoi, seg.startTime, seg.endTime) || !so.xacNhan[m.chuoi.key];
}

/**
 * SOI cả danh sách: gắn chuỗi đã có, bắt đầu những lượt còn thiếu, huỷ những lượt không còn ai cần. Gọi bao
 * nhiêu lần cũng được. `chay` và `duongCua` được TIÊM (gate tiêm hàm giả); `datChuoi` là cửa TRẦN của store.
 */
export async function capNhatTachNguoi(
  dsClip: readonly VideoSegment[],
  chay: (yc: YeuCauTachNguoi, tienDo: (xong: number, tong: number) => void) => Promise<KetQuaChay>,
  datChuoi: (clipId: string, chuoi: ChuoiMatNaNguoi) => void,
  duongCua: (seg: VideoSegment) => string | null,
): Promise<string[]> {
  const so = useTachNguoi.getState();
  // Dự án không có mặt nạ «Người»/«Vật» nào và sổ trống ⇒ không việc gì (đường của 99 % cú kéo).
  if (Object.keys(so.muc).length === 0 && !dsClip.some((s) => s.matNa?.hinh === 'nguoi' || s.matNa?.hinh === 'vat')) {
    return [];
  }

  /* HUỶ việc thừa: clip bị xoá, ⌘Z gỡ ý định, đổi sang hình khác, vào chế độ chấm lại trong lúc engine còn tính. */
  const conCan = new Set(dsClip.filter((s) => canTachNguoi(s, so)).map((s) => s.id));
  for (const [id, m] of Object.entries(so.muc)) {
    if (conCan.has(id)) continue;
    datMuc(id, null);
    if (m.pha === 'dang') huyTask?.(m.taskId);
  }

  const canLam: YeuCauTachNguoi[] = [];
  for (const seg of dsClip) {
    if (!conCan.has(seg.id) || so.muc[seg.id]) continue;
    const path = duongCua(seg);
    if (!path) continue;
    const m = matNaCuaClip(seg.matNa);
    const vat = m?.hinh === 'vat' ? m.goiY : undefined;
    /* VẬT mở từ file, chuỗi còn phủ đoạn nhưng chưa xác nhận ⇒ hỏi lại ĐÚNG đoạn của chuỗi (cùng khoá engine — trả
       ngay từ đĩa); hỏi theo đoạn clip đã tỉa hẹp là một khoá mới, bám lại cả phút cho một chuỗi vẫn còn nguyên. */
    const [batDau, ketThuc] =
      vat && m?.chuoi && phuDoan(m.chuoi, seg.startTime, seg.endTime) ? [m.chuoi.batDau, m.chuoi.ketThuc] : [seg.startTime, seg.endTime];
    const coSan = so.daTach[khoaDoan(path, batDau, ketThuc, vat)];
    if (coSan) datChuoi(seg.id, coSan);
    else canLam.push({ taskId: newId('tachnguoi'), clipId: seg.id, path, batDau, ketThuc, ...(vat ? { vat } : {}) });
  }

  await Promise.all(
    canLam.map(async (yc) => {
      datMuc(yc.clipId, { pha: 'dang', taskId: yc.taskId, xong: 0, tong: 0 });
      /* «Còn người đợi»: mục vẫn là của lượt này VÀ còn `dang` — sau cú «Dừng» (mục thành «lỗi = dung») một
         kết quả lỡ về KHÔNG được bật mặt nạ lên sau lưng người dựng; nó chỉ vào sổ phiên cho «Thử lại». */
      const conMuc = () => {
        const m = useTachNguoi.getState().muc[yc.clipId];
        return m?.taskId === yc.taskId && m.pha === 'dang';
      };
      const kq = await chay(yc, (xong, tong) => {
        const m = useTachNguoi.getState().muc[yc.clipId];
        if (m?.taskId === yc.taskId && m.pha === 'dang') datMuc(yc.clipId, { ...m, xong, tong });
      });
      if ('chuoi' in kq) {
        // Mục bị gỡ giữa chừng ⇒ vẫn GIỮ chuỗi vào `daTach` (⌘⇧Z lấy lại tức thì) nhưng KHÔNG gắn.
        useTachNguoi.setState((s) => ({
          daTach: { ...s.daTach, [khoaDoan(yc.path, yc.batDau, yc.ketThuc, yc.vat)]: kq.chuoi },
          ...(yc.vat ? { xacNhan: { ...s.xacNhan, [kq.chuoi.key]: true as const } } : {}),
        }));
        if (conMuc()) {
          datMuc(yc.clipId, null);
          /* Xác nhận lại đúng chuỗi đang gắn (vật mở từ file) ⇒ KHÔNG gắn lại: một mảng `segments` mới cho cùng
             một chuỗi là một lượt vô hiệu hoá xác nhận xuất không vì gì. */
          const hienCo = yc.vat ? matNaCuaClip(dsClip.find((x) => x.id === yc.clipId)?.matNa)?.chuoi : undefined;
          if (!(hienCo && hienCo.key === kq.chuoi.key)) datChuoi(yc.clipId, kq.chuoi);
        }
        return;
      }
      // Mục đã gỡ / đã «Dừng» ⇒ không ghi đè. HUỶ không phải lỗi: phép soi huỷ thì mục đã gỡ, «Dừng» thì mục
      // đã là «đã dừng».
      if (!conMuc() || 'huy' in kq) return;
      datMuc(yc.clipId, { pha: 'loi', taskId: yc.taskId, xong: 0, tong: 0, loi: kq.loi });
    }),
  );
  return canLam.map((yc) => yc.clipId);
}
