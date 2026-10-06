/**
 * Thời gian còn lại thành chữ: `48s` · `2:05` · `1:02:30`. Gói model tính bằng GIỜ là chuyện
 * thường, nên khuôn giờ:phút:giây phải có mặt chứ không kẹp trần ở phút như đồng hồ clip.
 * Không dương / không hữu hạn / vắng ⇒ `—`: «0s còn lại» giữa lúc đang tải là một lời nói dối.
 *
 * Tầng `lib/` vì thẻ kho model (`components/model/ModelCard`) là thành phần chung của mọi
 * workspace (§I-7: hai workspace không import chéo, tầng dùng chung chỉ có `lib/` + `components/`).
 */
export function formatEta(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return '—';
  const s = Math.round(sec);
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}
