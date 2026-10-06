/**
 * CHIỀU CAO KHUNG ĐỂ NUNG CHỮ — theo NGUỒN CỦA TỪNG CLIP (Mũi M2, 21/08).
 *
 * Lời Đại ca: «vị trí layer ảnh đúng; nhưng tỉ lệ text với source HD khác tỉ lệ text ở source
 * Full HD». GỐC: `rasterisePlanCaptions` nhận MỘT `frameHeight` — chiều cao nguồn CHÍNH
 * (`request.probe.video.height`) — rồi áp cho MỌI item/piece trong lô. Clip nguồn B 720p vì thế
 * được nung chữ với scale 1080/720 = 1,5 ⇒ chữ to gấp rưỡi so với preview (preview vẽ
 * `fontSize × rect.height/720`, tức là tỉ lệ % khung của CHÍNH clip đang xem, nên preview đúng
 * còn file sai). Ảnh overlay không bệnh vì `overlayScaleFilter` đọc `heightPercent` theo
 * `CutTask.probe` per-task — chữ phải đi cùng một luật.
 *
 * Hàm thuần, tách file để gate `scripts/cut/verify-caption-scale.ts` thử không cần canvas.
 *
 * Hợp đồng khoá `probe` trên item/piece của plan (xem `ExportPlanItem.probe`):
 *   · `undefined`  = clip thuộc nguồn chính (khoá bị LỘT để giữ fixture argv từng byte) ⇒ dùng
 *                    chiều cao nguồn chính như cũ;
 *   · `null`       = clip nguồn phụ CHƯA đo được ⇒ không có số nào thật để dùng, rơi về nguồn
 *                    chính — thà lệch cỡ còn hơn rasterise với scale 1 (720) là một con số bịa
 *                    không dính dáng gì tới file nào;
 *   · ProbeResult  = chiều cao video của CHÍNH nguồn ấy; thiếu stream video (file chỉ tiếng,
 *                    probe cụt) cũng rơi về nguồn chính.
 */
import type { ProbeResult } from '../core/types';

export function captionFrameHeightOf(
  clipProbe: ProbeResult | null | undefined,
  mainFrameHeight: number | undefined,
): number | undefined {
  const own = clipProbe?.video?.height;
  if (own && Number.isFinite(own) && own > 0) return own;
  return mainFrameHeight;
}
