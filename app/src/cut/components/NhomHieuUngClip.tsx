/**
 * NHÓM «HIỆU ỨNG» CỦA BẢNG THUỘC TÍNH CLIP — dựng TỪ SỔ hiệu ứng video mới (HM-KT-07 Pha A).
 *
 * Thân nhóm (thanh trượt từ sổ, cổng `numMoCong`, «Đặt lại») là `NhomHieuUng` — CHUNG với bảng lớp hiệu
 * chỉnh (HM-FC-12 lát 3). File này chỉ nối nó vào CLIP: kéo = xem thử theo tay qua `xemThuTay` (không qua
 * store), thả = MỘT lần ghi store (`updateSegment`, bước hoàn tác gộp theo clip).
 *
 * VỊ TRÍ: giữa «Da» và «Màu & LUT». Trong file ra hiệu ứng chạy SAU LUT (khe của `planAddIns`), nhưng
 * nhóm Màu là nhóm co giãn DUY NHẤT và phải đứng cuối (Q9) — nên câu «?» của nhóm nói rõ thứ tự thật.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { useStore } from '../store/useStore';
import type { VideoSegment } from '../types';
import { NhomHieuUng } from './NhomHieuUng';
import { keoNum, nhaNum } from './xemThuTay';

export function NhomHieuUngClip({
  clip,
  lopNhom,
  lopTieuDe,
}: {
  clip: VideoSegment;
  /** Khuôn khối chìm và tiêu đề nhóm của bảng cha — một hình cho mọi nhóm. */
  lopNhom: string;
  lopTieuDe: string;
}) {
  const updateSegment = useStore((s) => s.updateSegment);
  return (
    <NhomHieuUng
      tienTo="clip"
      hieuUng={clip.hieuUng}
      lopNhom={lopNhom}
      lopTieuDe={lopTieuDe}
      onKeo={(id, khoa, gia) => keoNum({ clipId: clip.id, nhom: 'hieuUng', id, khoa, gia })}
      onNha={nhaNum}
      onGhi={(moi) => updateSegment(clip.id, { hieuUng: moi })}
    />
  );
}
