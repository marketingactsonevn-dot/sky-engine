/**
 * KẸP BÓP MẶT RA MÀN HÌNH (TAY-A18, chốt 26/09 — vế «ra màn hình» của `BAY-RETOUCH.md` §A-8).
 *
 * Engine báo ba loại kẹp trong `X-Retouch-Meta` của `/preview` (qua `reshape.LAST_GUARD`):
 *   · kẹp DẢI ở cửa vào — `reshape_normalized_values`: `{tên: {requested, effective, min, max}}`, đúng
 *     từng thanh ⇒ app có số áp dụng THẬT để hiện «yêu cầu X · áp dụng Y».
 *   · kẹp HÌNH HỌC — `clamp_reason` + `reshape_clamp_factor` + `blocked`: MỘT hệ số cho CẢ trường bóp
 *     mặt, không thuộc thanh nào ⇒ chỉ hiện lý do đọc được, KHÔNG bịa ra số của một thanh.
 *   · cổng an toàn HEAD POSE — `reshape_groups[name=headpose].gate_scale` (`headpose.pose_gate`, sàn 0,20): hạ CẢ
 *     góc quay đầu, không khai vào `clamp_reason` (rà soát vòng 1, 26/09) ⇒ chỉ phần trăm góc còn giữ, dưới Head Pose.
 * `clamp_reason` là câu kỹ thuật (σ, η, «pixel gấp»), nên app không in nguyên văn — nó đọc hai trường số.
 *
 * Chỉ khung NÉT mang các khoá này (khung tạm `_tuong_tac_jpeg` không có `LAST_GUARD`), nên người ghi
 * duy nhất là nhánh khung nét của `usePreviewScheduler` — SAU hai cửa chặn khung lỗi thời. Mỗi khung nét
 * GHI ĐÈ trọn trạng thái: khung mới không còn kẹp ⇒ dòng biến mất; không cộng dồn, không toast.
 */
import { create } from 'zustand';

export interface KepBopMat {
  /** Kẹp dải: path app (`reshape.<tên>`) → số yêu cầu / số engine áp dụng. */
  dai: Record<string, { yeuCau: number; apDung: number }>;
  /** Kẹp hình học thấy được: `chan` = trả ảnh không bóp; `giu` = % biên độ còn lại (< 100). */
  hinhHoc: { chan: true } | { chan: false; giu: number } | null;
  /** Cổng an toàn Head Pose hạ góc: % góc quay đầu còn giữ (< 100). Vắng = cổng không hạ. */
  dau?: number;
}

const so = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Đọc meta một khung nét. `null` = khung này không kẹp gì thấy được. */
export function docKep(meta: Record<string, unknown>): KepBopMat | null {
  const dai: KepBopMat['dai'] = {};
  const nv = meta.reshape_normalized_values;
  if (nv && typeof nv === 'object') {
    for (const [ten, v] of Object.entries(nv as Record<string, { requested?: unknown; effective?: unknown }>)) {
      if (v && so(v.requested) && so(v.effective) && v.requested !== v.effective) {
        dai[`reshape.${ten}`] = { yeuCau: v.requested, apDung: v.effective };
      }
    }
  }
  let hinhHoc: KepBopMat['hinhHoc'] = null;
  const coLyDo = typeof meta.clamp_reason === 'string' && meta.clamp_reason !== '';
  if (coLyDo && meta.blocked === true) hinhHoc = { chan: true };
  else if (coLyDo && so(meta.reshape_clamp_factor)) {
    /* Nhánh flow khai lý do cả khi giữ ~100 % biên độ («tạo biên an toàn Jacobian») — làm tròn phần trăm
       còn 100 thì người dùng không mất gì thấy được ⇒ không hiện. */
    const giu = Math.round(meta.reshape_clamp_factor * 100);
    if (giu < 100) hinhHoc = { chan: false, giu: Math.max(0, giu) };
  }
  const nhom = Array.isArray(meta.reshape_groups) ? meta.reshape_groups as { name?: unknown; gate_scale?: unknown }[] : [];
  const cong = nhom.filter((r) => r?.name === 'headpose' && so(r.gate_scale)).map((r) => Math.round((r.gate_scale as number) * 100));
  const dau = cong.length ? Math.max(0, Math.min(...cong)) : 100;
  if (dau < 100) return { dai, hinhHoc, dau };
  return Object.keys(dai).length || hinhHoc ? { dai, hinhHoc } : null;
}

interface TrangThai {
  /** Ảnh của khung nét vừa ghi — panel chỉ hiện khi trùng ảnh đang mở. */
  photoId: string | null;
  kep: KepBopMat | null;
  /** Hàng bóp mặt người dùng chạm cuối (path đầu của hàng) — chỗ đặt lý do kẹp hình học. */
  hang: string | null;
}

export const useKepBopMat = create<TrangThai>(() => ({ photoId: null, kep: null, hang: null }));

/** Người ghi DUY NHẤT: khung nét (không tạm, không nền) vừa qua hai cửa chặn của bộ điều phối. */
export function ghiKepBopMat(photoId: string, meta: Record<string, unknown>): void {
  const kep = docKep(meta);
  const cu = useKepBopMat.getState();
  // Cùng nội dung ⇒ giữ tham chiếu cũ: không vẽ lại panel 49 hàng ở mỗi khung khi không có gì đổi.
  if (cu.photoId === photoId && JSON.stringify(cu.kep) === JSON.stringify(kep)) return;
  useKepBopMat.setState({ photoId, kep });
}

export function datHangCham(path: string): void {
  if (useKepBopMat.getState().hang !== path) useKepBopMat.setState({ hang: path });
}

/** Số trên dòng ghi chú — cùng cách làm tròn với ô số của thanh (bỏ đuôi `.0`). */
export function inSo(v: number): string {
  return String(Math.round(v * 10) / 10);
}
