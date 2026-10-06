/**
 * GIỌNG SẠCH — mấy câu hỏi THUẦN về một dải mang `giongSach` (C10 · HM-AI-08).
 *
 * Ở `core/` chứ không ở `engine/lamSachGiong.ts` (nơi dựng argv) vì người hỏi là con dấu (`addInCoverage`),
 * exporter, khung xem và sổ — những tầng không được kéo `ffmpegArgs` vào đồ thị import của mình.
 */

/** Phiên bản chuỗi lọc (`CHUOI_LAM_SACH`). ĐỔI MỘT SỐ trong chuỗi / đích âm lượng / trần đỉnh ⇒ tăng số này. */
export const PHIEN_BAN_LAM_SACH = 1;

/**
 * Khoá «cùng nguồn + cùng chuỗi» — hai dải cắt từ MỘT băng MC dùng chung một file sạch đã làm trong phiên
 * (file phủ TRỌN luồng tiếng nên dải nào của nguồn ấy cũng đọc đúng lát của mình).
 */
export function khoaLamSach(sourcePath: string): string {
  return `v${PHIEN_BAN_LAM_SACH}|${sourcePath}`;
}

/** Thứ tối thiểu để hỏi «dải này phát/xuất từ đâu» — không kéo cả `MusicTrack` vào tầng engine. */
interface CoGiongSach {
  giongSach?: { duong?: string; url?: string } | null;
}

/**
 * ĐƯỜNG FILE mà exporter phải `-i` cho dải này, NẾU dải đang dùng file sạch; `null` = dùng đường gốc.
 * MỘT hàm cho mọi cửa xuất (clip lẻ, nhóm gộp, xuất riêng lane Audio) và con dấu — không cửa nào tự đọc
 * `giongSach.duong`.
 */
export function duongGiongSach(track: CoGiongSach): string | null {
  const d = track.giongSach?.duong;
  return typeof d === 'string' && d.trim() !== '' ? d : null;
}

/** URL mà thẻ `<audio>` phải phát cho dải này, NẾU dải đang dùng file sạch; `null` = `audioUrl` gốc. */
export function urlGiongSach(track: CoGiongSach): string | null {
  if (!duongGiongSach(track)) return null;
  const u = track.giongSach?.url;
  return typeof u === 'string' && u !== '' ? u : null;
}
