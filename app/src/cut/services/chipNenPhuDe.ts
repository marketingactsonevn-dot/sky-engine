/**
 * CHIP VIỆC NỀN CHO MỘT LƯỢT NGHE RA CHỮ (whisper) — HM-AI-02.
 *
 * Lượt nghe băng lễ dài vài phút chạy tiếp khi `PhuDeInspector` đã unmount (chọn một lớp phủ,
 * gập cột phải, sang Retouch — đổi workspace không bị chặn cho việc này): promise của
 * `ngheRaChuChiTiet` vẫn chạy và vẫn ghi băng vào đúng clip, nhưng tiến độ nằm trong state CỤC
 * BỘ của thẻ — thẻ mở lại là một instance mới, không biết gì. Trước bản này không có pixel nào
 * nói whisper còn đang nghe; người dùng bấm «Nghe» lần hai.
 *
 * Tai nghe `phude-progress` ở ĐÂY, riêng cho lượt, gỡ ở `finally` — cùng khuôn `sinhAnh` của
 * sd-cli; KHÔNG dựa vào tai nghe trong thẻ (thẻ unmount là tai ấy chết theo). Chỉ nhịp `viec:
 * 'nghe'` của đúng `taskId`. Phần trăm của whisper là phần trăm CỦA CHẶNG NGHE — sau nó còn đọc
 * `.srt` và lọc ảo giác — nên chặn ở 99 tới khi promise về (§N-ter-3: 100 là lời hứa «xong»).
 * Trước chặng nghe (tách WAV, đo năng lượng) không có số nào ⇒ spinner.
 */
import { onTienDoPhuDe } from '../engine/nativeModel';
import { cancelNativeTask } from '../engine/native';
import { useStore } from '../store/useStore';
import { taoNguoiGhiNen, type KhungViecNen } from '../../lib/tienTrinhNen';
import { getLang, translate } from '../../lib/i18n';

const t = (k: string, v?: Record<string, string | number>) => translate(getLang(), k, v);

/** Trần phần trăm trước khi promise về — xem đầu file. */
export const TRAN_NGHE = 99;

export async function theoDoiNghe<T>(taskId: string, segmentId: string, chay: () => Promise<T>): Promise<T> {
  const ghi = taoNguoiGhiNen('phude', `phude:${taskId}`);
  const khung = (phanTram: number | null): KhungViecNen => ({
    nhan: t('Speech to text'),
    chiTiet: t('Transcribing a clip into subtitles. Click to open that clip.'),
    phanTram,
    workspace: 'cut',
    moLai: () => useStore.getState().setSelectedSegmentId(segmentId),
    // Nút Huỷ của chip khi Rust báo «có vẻ đứng» (HM-AI-10) — đúng lệnh nút Huỷ của thẻ gọi.
    huy: () => { void cancelNativeTask(taskId).catch(() => undefined); },
  });
  ghi.chay(khung(null));
  let thoi: (() => void) | null = null;
  try {
    thoi = await onTienDoPhuDe((e) => {
      if (e.task_id !== taskId || e.viec !== 'nghe' || e.ket !== null) return;
      ghi.chay(khung(Math.min(TRAN_NGHE, e.phan_tram)));
    });
  } catch {
    /* Ngoài vỏ Tauri không có kênh tiến độ — chip đứng ở spinner, lượt vẫn chạy như cũ. */
  }
  try {
    const kq = await chay();
    ghi.xong({ nhan: t('Subtitles ready'), ketCuc: 'ok' });
    return kq;
  } catch (e) {
    const huy = /cancel/i.test(String((e as Error)?.message ?? e));
    ghi.xong(huy
      ? { nhan: t('Transcription stopped'), ketCuc: 'dung' }
      : { nhan: t('Transcription failed'), chiTiet: String((e as Error)?.message ?? e), ketCuc: 'loi' });
    throw e;
  } finally {
    thoi?.();
  }
}
