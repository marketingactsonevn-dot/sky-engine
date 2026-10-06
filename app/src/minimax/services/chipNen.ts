/**
 * CHIP VIỆC NỀN CHO MINIMAX (HM-AI-02) — GƯƠNG của store MiniMax sang chip header.
 *
 * Rời MiniMax giữa một lượt render 15 phút là việc ĐƯỢC PHÉP (bridge H3 sống ngoài cây React,
 * `App.tsx` không chặn đổi workspace cho nhánh này) — nên trước bản này Boss sang Retouch là
 * không còn một pixel nào nói lượt render còn chạy, và cách duy nhất để biết là quay lại xem.
 * File này phản chiếu BA việc dài của workspace sang sổ `lib/tienTrinhNen.ts`:
 *
 *   · sinh video   — `genStatus` + `genPercent`. Phần trăm ĐỌC NGUYÊN từ store: nó đã đi qua
 *                    `overallPercent` (đơn điệu, trần 99 tới sự kiện `done` — `core/phases.ts`),
 *                    tính lại ở đây là đẻ con số thứ hai cho cùng một lượt. Chưa có nhịp tiến độ
 *                    nào (`genPhase === null`) ⇒ spinner, không phải «0 %».
 *                    Ẩn khi đang đứng ở MiniMax: sân khấu sinh hoặc dải «đang render» (`LuotDangChay`)
 *                    đã in phần trăm ấy ở MỌI tab — chip thứ hai là hai chỗ in một số.
 *   · phóng to     — `upStatus` + `upPercent` (`null` khi không đo được thời lượng nguồn). Chỉ tab
 *                    Phóng to có sân khấu của nó, nên chip chỉ ẩn khi đang đứng ĐÚNG tab ấy.
 *                    Bấm chip KHÔNG đổi tab: một cú bấm xem tiến độ không được kéo người dùng
 *                    khỏi tab đang soạn (từ 26/09 `setModeTab` cất nháp chứ không xoá — nhưng
 *                    nhảy tab ngoài ý muốn vẫn là nhảy).
 *   · tải gói model — `dlPackage` + trạng thái gói. Bấm = mở Config Hub (nơi có thẻ gói).
 *
 * Cắm ở `MiniMaxWorkspace` (idempotent): không lượt nào chạy được trước khi workspace mount lần
 * đầu, và tai nghe store sống tiếp sau khi workspace unmount — đúng như các service cùng thư mục.
 */
import type { MiniMaxPackageId, MiniMaxPackageState } from '../core/types';
import { useStore, type MiniMaxStore } from '../store/useStore';
import { openHostControlCenter } from '../hostShell';
import { noiCau, taoNguoiGhiNen, type CauGuong } from '../../lib/tienTrinhNen';
import { getLang, translate } from '../../lib/i18n';

type Dich = (k: string, v?: Record<string, string | number>) => string;
const dich: Dich = (k, v) => translate(getLang(), k, v);

/** Phần store mà gương đọc — gate dựng thẳng object này, không cần store thật. */
export type AnhMiniMax = Pick<
  MiniMaxStore,
  | 'genStatus' | 'genPercent' | 'genPhase'
  | 'upStatus' | 'upPercent' | 'modeTab'
  | 'dlPackage' | 'dlPercent' | 'fl2vaState' | 'ref2vaState'
>;

/** Huỷ lượt sinh — đúng `cancelRun` của nút Cancel (nạp động: service kéo cả host + store). Nút
 *  của chip chỉ hiện khi Rust báo «có vẻ đứng» (HM-AI-10); bấm lần hai lúc đang `cancelling` vô
 *  hại (Rust trả `NO_ACTIVE_JOB` hoặc đẩy lại `Cancel`, `cancelRun` nuốt êm). */
function huyLuotSinh(): void {
  void import('./generateService').then((m) => m.cancelRun());
}

export function cauSinh(s: AnhMiniMax, t: Dich): CauGuong {
  switch (s.genStatus) {
    case 'generating':
    case 'cancelling':
      return {
        chay: {
          nhan: s.genStatus === 'cancelling' ? t('Stopping…') : t('Rendering video'),
          chiTiet: t('MiniMax is rendering a video. Click to go back to the run.'),
          phanTram: s.genPhase === null ? null : s.genPercent,
          workspace: 'minimax',
          anTrongWorkspace: true,
          huy: huyLuotSinh,
        },
      };
    case 'completed':
      return { xong: { nhan: t('Video ready'), ketCuc: 'ok' } };
    case 'error':
      return { xong: { nhan: t('Video failed'), ketCuc: 'loi' } };
    case 'cancelled':
      return { xong: { nhan: t('Video stopped'), ketCuc: 'dung' } };
    default:
      return { bo: true };
  }
}

export function cauPhong(s: AnhMiniMax, t: Dich): CauGuong {
  switch (s.upStatus) {
    case 'running':
    case 'cancelling':
      return {
        chay: {
          nhan: s.upStatus === 'cancelling' ? t('Stopping…') : t('Upscaling video'),
          chiTiet: t('MiniMax is upscaling a video.'),
          phanTram: s.upPercent,
          workspace: 'minimax',
          anTrongWorkspace: s.modeTab === 'upscale',
        },
      };
    case 'completed':
      return { xong: { nhan: t('Upscale finished'), ketCuc: 'ok' } };
    case 'error':
      return { xong: { nhan: t('Upscale failed'), ketCuc: 'loi' } };
    case 'cancelled':
      return { xong: { nhan: t('Upscale stopped'), ketCuc: 'dung' } };
    default:
      return { bo: true };
  }
}

function trangThaiGoi(s: AnhMiniMax, pkg: MiniMaxPackageId): MiniMaxPackageState {
  return pkg === 'fl2va' ? s.fl2vaState : s.ref2vaState;
}

/**
 * Tải gói. Đang có `dlPackage` mà gói ở trạng thái tải ⇒ chạy. `dlPackage` vừa về `null` ⇒ kết
 * cục đọc từ trạng thái của gói VỪA tải (bản trước giữ tên gói): `ready` · `error` · còn lại là
 * huỷ tay (`cancelDownload` đặt `notInstalled` trước rồi mới dọn job — nhịp giữa hai lượt ghi ấy
 * gương im lặng, không nói gì).
 */
export function cauTai(s: AnhMiniMax, truoc: AnhMiniMax | null, t: Dich, moHub: () => void): CauGuong {
  if (s.dlPackage !== null) {
    const st = trangThaiGoi(s, s.dlPackage);
    if (st !== 'downloading' && st !== 'paused' && st !== 'verifying') return null;
    return {
      chay: {
        nhan: st === 'paused' ? t('Download paused') : st === 'verifying' ? t('Verifying…') : t('Model download'),
        chiTiet: t('{name} — click to open the Config Hub.', { name: `MiniMax ${s.dlPackage.toUpperCase()}` }),
        phanTram: st === 'verifying' ? null : s.dlPercent,
        workspace: 'minimax',
        moLai: moHub,
      },
    };
  }
  if (truoc === null || truoc.dlPackage === null) return null;
  const ket = trangThaiGoi(s, truoc.dlPackage);
  if (ket === 'ready') return { xong: { nhan: t('Model downloaded'), ketCuc: 'ok' } };
  if (ket === 'error') return { xong: { nhan: t('Model download failed'), ketCuc: 'loi' } };
  return { xong: { nhan: t('Download stopped'), ketCuc: 'dung' } };
}

/** Lát store đổi chưa — store MiniMax đổi theo từng phím gõ prompt; gương chỉ thức khi lát này đổi. */
function latDoi(a: AnhMiniMax, b: AnhMiniMax): boolean {
  return a.genStatus !== b.genStatus || a.genPercent !== b.genPercent || a.genPhase !== b.genPhase
    || a.upStatus !== b.upStatus || a.upPercent !== b.upPercent || a.modeTab !== b.modeTab
    || a.dlPackage !== b.dlPackage || a.dlPercent !== b.dlPercent
    || a.fl2vaState !== b.fl2vaState || a.ref2vaState !== b.ref2vaState;
}

let daNoi = false;

/** Cắm gương một lần (idempotent — StrictMode chạy effect hai lần vô hại). */
export function initChipNenMiniMax(): void {
  if (daNoi) return;
  daNoi = true;
  const sinh = taoNguoiGhiNen('minimax', 'minimax-sinh');
  const phong = taoNguoiGhiNen('minimax', 'minimax-phong');
  const tai = taoNguoiGhiNen('model', 'model-minimax');
  useStore.subscribe((s, truoc) => {
    if (!latDoi(s, truoc)) return;
    noiCau(sinh, cauSinh(s, dich));
    noiCau(phong, cauPhong(s, dich));
    noiCau(tai, cauTai(s, truoc, dich, openHostControlCenter));
  });
}
