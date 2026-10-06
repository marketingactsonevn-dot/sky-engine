import { matNaCuaClip, type MatNa } from './matNa';
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * MỘT LỚP HIỆU CHỈNH «DÙNG ĐƯỢC» LÀ GÌ — MỘT PHÉP, BA NGƯỜI ĐỌC (13/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Boss 13/09: «khi add layer adjustment và chỉnh các thông số về màu hay ánh sáng đang ko hiển thị
 * preview áp dụng như thế nào ; layer adjustment cũng cần có thêm chức năng smooth skin. chỉnh LUT
 * cũng đang chưa thấy áp dụng vào preview».
 *
 * Trước hôm nay câu «lớp này có nhuộm gì không, nhuộm bằng gì» được trả lời ở HAI chỗ chép tay:
 * nhánh `adjust` của `resolveClipAddIns` (đường xuất) và nhánh `adjust` của `addInsDigestOf` (con
 * dấu). Cùng ba cửa — tắt · độ mạnh ≤ 0 · không núm nào và không LUT — viết hai lần. Khung xem
 * trước là người đọc THỨ BA, và nó chưa từng đọc: lớp hiệu chỉnh không bao giờ tới được WebGL, nên
 * kéo núm Phơi sáng của lớp thì file ra đổi mà khung xem đứng im. Viết bản chép thứ ba cho preview
 * là đẻ thêm một chỗ để «xem» và «xuất» lệch nhau — nên ba người cùng hỏi hàm này.
 *
 * MỊN DA (`da`) mở cùng ngày: cùng tên trường, cùng phép chuẩn hoá `minDaCuaClip` với clip — một
 * lớp hiệu chỉnh nhận thẳng ba núm da mà không cần phép kẹp thứ hai.
 */
import type { ChinhMau, MinDa } from '../engine/types';
import type { OverlayItem } from '../types';
import { chinhMauCuaClip, lutCuongCuaClip, minDaCuaClip } from './fingerprint';
import { hieuUngCuaClip, type HieuUngAddIn } from '../hieuUng';

export interface LopDieuChinhDungDuoc {
  matNa?: MatNa;
  /** Độ mạnh của cả lớp, (0, 1]. */
  doMo: number;
  mau: ChinhMau | null;
  da: MinDa | null;
  lut: { id: string; cuongDo: number } | null;
  /** Hiệu ứng hình của lớp (HM-FC-12 lát 3) — `hieuUngCuaClip`, theo bậc; rỗng khi không có. */
  hieuUng: readonly HieuUngAddIn[];
}

/**
 * `null` = lớp KHÔNG dựng mắt lọc nào (tắt · độ mạnh ≤ 0 · không núm màu, không núm da, không LUT, không
 * hiệu ứng hình nào khác mặc định)
 * — và khi ấy nó phải vắng mặt khỏi CẢ argv, CẢ con dấu, CẢ khung xem. Không phải lớp hiệu chỉnh
 * cũng `null`.
 */
export function lopDieuChinhDungDuoc(
  ov: Pick<OverlayItem, 'type' | 'tat' | 'opacity' | 'mau' | 'da' | 'lutId' | 'lutCuong' | 'matNa' | 'hieuUng'>,
): LopDieuChinhDungDuoc | null {
  if (ov.type !== 'adjust' || ov.tat === true) return null;
  const doMo = Math.min(1, Math.max(0, Number.isFinite(ov.opacity) ? ov.opacity : 0));
  if (!(doMo > 0)) return null;
  const mau = chinhMauCuaClip({ mau: ov.mau });
  const da = minDaCuaClip({ da: ov.da });
  const lut = ov.lutId ? { id: ov.lutId, cuongDo: lutCuongCuaClip({ lutCuong: ov.lutCuong }) } : null;
  const hieuUng = hieuUngCuaClip({ hieuUng: ov.hieuUng });
  if (!mau && !da && !lut && hieuUng.length === 0) return null;
  return { doMo, mau, da, lut, hieuUng, ...(matNaCuaClip(ov.matNa) ? { matNa: matNaCuaClip(ov.matNa)! } : {}) };
}
