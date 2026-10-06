/**
 * MỐI NỐI CỦA MỘT NHÓM GỘP — hình học thuần cho tay cầm chuyển cảnh (FC-3, 11/09).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LÀ FILE RIÊNG, VÀ VÌ SAO THUẦN
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Luật của repo ghi bốn lần (gần nhất ở `laneMetrics.ts`): một file component KHÔNG được export
 * thêm một giá trị runtime nào — Fast Refresh sẽ nạp lại cả trang, và trong app này nạp lại là
 * mất cut list đang dựng. Hàm này còn phải gọi được từ gate node không dựng DOM.
 *
 * MỘT MỐI NỐI LÀ MỘT CHỖ CÓ THẬT, KHÔNG PHẢI MỘT Ý TƯỞNG: hai thành viên KỀ NHAU của CÙNG một
 * nhóm gộp. Chuyển cảnh chỉ dựng được ở đó (xfade nối hai mảnh của MỘT file ra), nên tay cầm
 * cũng chỉ mọc ở đó — nới ra là hỏng đúng ca nghiệm thu «transition giữa hai output độc lập
 * ⇒ vẫn hai file».
 *
 * `tranGiay` = min hai độ dài RA, đúng phép `kepChuyenCanh` mà kế hoạch xuất dùng — tay cầm không
 * được cho kéo tới một con số mà lượt render sẽ lặng lẽ kẹp lại.
 */
import type { VideoSegment } from '../../types';
import { exactTimelineDuration } from '../../core/segmentQueries';
import { kepChuyenCanh } from '../../core/chuyenCanh';
import type { KieuChuyenCanh } from '../../engine/types';

export interface MoiNoi {
  /** Clip TRÁI của mối nối — chuyển cảnh là trường `chuyenCanhRa` của chính nó. */
  aId: string;
  bId: string;
  /** Giây trên thước nơi hai thẻ chạm nhau (mép phải của A). */
  giay: number;
  /** Kiểu + độ dài đang đặt, hoặc `null` khi mối nối này chưa có chuyển cảnh. */
  kieu: KieuChuyenCanh | null;
  giayChuyenCanh: number;
  /** Trần kéo được — min hai độ dài RA. */
  tranGiay: number;
}

/**
 * Mọi mối nối của MỌI nhóm gộp trên thước, xếp theo thời gian.
 *
 * `drawnEnd` truyền vào chứ không tự tính: mép phải VẼ RA của một clip là chuyện của
 * `snapping.drawnEnd` (thanh nguồn chưa có probe vẽ 60 s), và hai bản chép tay của nó là hai chỗ
 * để tay cầm đứng lệch thẻ đúng một lần rồi không ai tìm ra vì sao.
 */
export function moiNoiCuaNhom(
  segments: readonly VideoSegment[],
  drawnEnd: (s: VideoSegment) => number,
): MoiNoi[] {
  const theoNhom = new Map<string, VideoSegment[]>();
  for (const seg of segments) {
    if (seg.isSource || seg.isGroup || !seg.mergeGroupId) continue;
    const bo = theoNhom.get(seg.mergeGroupId) ?? [];
    bo.push(seg);
    theoNhom.set(seg.mergeGroupId, bo);
  }
  const ra: MoiNoi[] = [];
  for (const bo of theoNhom.values()) {
    if (bo.length < 2) continue;
    const xep = [...bo].sort((a, b) => a.timelineStart - b.timelineStart);
    for (let i = 0; i < xep.length - 1; i += 1) {
      const a = xep[i];
      const b = xep[i + 1];
      const tranGiay = Math.min(
        exactTimelineDuration(a),
        exactTimelineDuration(b),
      );
      const cc = kepChuyenCanh(a.chuyenCanhRa, tranGiay, tranGiay);
      ra.push({
        aId: a.id,
        bId: b.id,
        giay: drawnEnd(a),
        kieu: cc?.kieu ?? null,
        giayChuyenCanh: cc?.giay ?? 0,
        tranGiay,
      });
    }
  }
  return ra.sort((x, y) => x.giay - y.giay);
}

/** Độ dài mặc định khi thêm một chuyển cảnh bằng tay cầm — nửa giây, kẹp vào trần của mối nối. */
export const GIAY_CHUYEN_CANH_MAC_DINH = 0.5;

/** Kiểu mặc định khi thêm bằng tay cầm: `fade` — phép trộn không màu, đúng cái mọi NLE mở sẵn. */
export const KIEU_CHUYEN_CANH_MAC_DINH: KieuChuyenCanh = 'fade';
