/**
 * ═══ TIẾNG CỦA B-ROLL (HM-FC-27) — một núm, ba người đọc ═════════════════════════════════════════
 *
 * Trước hôm nay B-roll là lớp CÂM ở cả hai đầu: `planAddIns` chỉ lấy nhánh `:v` của file, thẻ `<video>`
 * xem thử đặt `muted = true`. B-roll phỏng vấn, tiếng cười trong clip phụ không bao giờ vào file ra.
 *
 * `OverlayItem.tiengBroll` là ÂM LƯỢNG tiếng của chính file B-roll, khuếch đại tuyến tính **0…1**:
 *   · vắng / 0 — CÂM, đúng hành vi cũ: không add-in nào mang khoá tiếng ⇒ argv trùng từng byte, con dấu y
 *     nguyên, thẻ xem thử vẫn câm. «0» KHÔNG được ghi (cửa ghi gỡ khoá), để lớp chưa ai đụng tới giữ đúng
 *     hình dạng cũ trong file dự án;
 *   · (0, 1] — trộn vào file ra bằng `amix normalize=0` sẵn có, cùng cửa sổ với hình.
 * Trần 1 = trần `<audio>.volume` của khung xem (cùng lẽ trần 100 % của đường âm lượng dải nhạc, HM-FC-28):
 * cho 150 % ở file mà tai nghe thử chỉ 100 % là màn hình nói dối.
 *
 * BA NGƯỜI ĐỌC, MỘT PHÉP CHUẨN HOÁ (`tiengBrollCua`): `resolveClipAddIns` (add-in `VideoAddIn.tieng`),
 * con dấu overlay (`addInCoverage`, ô có nhãn `tieng=`), vòng vẽ khung xem (`amLuongXemThuBroll`). Bộ đọc
 * dự án đi qua `docTiengBroll` (cùng phép kẹp + làm tròn), nên file sửa tay mở ra đúng số sẽ được nung.
 *
 * «FILE CÓ LUỒNG TIẾNG KHÔNG» KHÔNG Ở ĐÂY, cố ý: `[N:a]` trong filtergraph là lỗi CỨNG khi file không có
 * tiếng, mà câu trả lời chỉ đúng với file trên đĩa lúc xuất. Nó là việc của lượt dọn sân `stagePlanTiengBroll`
 * (hỏi ffprobe ngay trước lô), không phải một trường lưu trong dự án có thể cũ đi sau một lần nối lại nguồn.
 *
 * Tham khảo: sổ trộn tiếng (`mix_graph`) của repo Concat (AGPL-3.0) — chỉ học cấu trúc «mọi đầu vào của
 * amix phải có luồng tiếng, hỏi trước»; không chép mã.
 */
import type { OverlayItem } from '../types';

/** Trần âm lượng tiếng B-roll — trùng trần `<audio>.volume` của khung xem. */
export const TRAN_TIENG_BROLL = 1;

/** Kẹp vào [0, 1] và làm tròn 1 % (bước của thanh trượt) — rác / NaN / âm ⇒ 0. */
function chuanTieng(so: unknown): number {
  if (typeof so !== 'number' || !Number.isFinite(so) || so <= 0) return 0;
  return Math.round(Math.min(TRAN_TIENG_BROLL, so) * 100) / 100;
}

/**
 * Âm lượng tiếng của một lớp, đã chuẩn hoá. 0 = câm (mặc định). Chỉ họ `video` — ảnh/chữ/lớp hiệu chỉnh
 * không có tiếng, một khoá lạc vào chúng (file sửa tay) không được đẻ nhánh tiếng.
 */
export function tiengBrollCua(ov: Pick<OverlayItem, 'type' | 'tiengBroll'>): number {
  return ov.type === 'video' ? chuanTieng(ov.tiengBroll) : 0;
}

/** Vế ĐỌC của file dự án: số hợp lệ > 0 ⇒ số đã chuẩn hoá; còn lại ⇒ `undefined` (vắng = câm). */
export function docTiengBroll(raw: unknown): number | undefined {
  const v = chuanTieng(raw);
  return v > 0 ? v : undefined;
}

/** Bản vá cho cửa ghi: 0 ⇒ GỠ khoá (lớp về đúng hình dạng cũ), còn lại ⇒ số đã chuẩn hoá. */
export function banVaTiengBroll(giaTri: number): Pick<OverlayItem, 'tiengBroll'> {
  const v = chuanTieng(giaTri);
  return { tiengBroll: v > 0 ? v : undefined };
}

/**
 * Âm lượng thẻ `<video>` B-roll của khung xem ở khung này — cùng luật cửa với file ra:
 *   · lớp không có tiếng (0) ⇒ 0;
 *   · lớp không vào file nào ở giây này (`vaoFile` false — lớp mồ côi, hay đầu phát đang trên khe trống) ⇒ 0:
 *     file ra không có tiếng ấy thì tai nghe thử cũng không;
 *   · loa tổng câm ⇒ 0; còn lại nhân âm lượng tổng, kẹp [0, 1] (`<audio>.volume` ném khi ngoài miền).
 */
export function amLuongXemThuBroll(
  ov: Pick<OverlayItem, 'type' | 'tiengBroll'>,
  tong: { volume: number; muted: boolean },
  vaoFile: boolean,
): number {
  const v = tiengBrollCua(ov);
  if (v <= 0 || !vaoFile || tong.muted) return 0;
  const m = Number.isFinite(tong.volume) ? tong.volume : 1;
  return Math.min(1, Math.max(0, v * m));
}

/**
 * Add-in B-roll này có được dựng nhánh tiếng không — MỘT câu cho ba người hỏi: `planAddIns` (dựng chuỗi),
 * `khoTiengCuaManh` (phân loại khổ mẫu của mảnh) và `duToanNhomGop` (nhóm có tiếng không). Hai vế: người
 * dựng bật tiếng (> 0) VÀ lượt dọn sân đã thấy luồng tiếng trong file (`coTieng`). Thiếu vế sau thì câm —
 * không bao giờ `[N:a]` vào một file có thể không có tiếng.
 */
export function tiengBrollDungDuoc(v: Pick<import('../engine/types').VideoAddIn, 'path' | 'tieng' | 'coTieng'>): boolean {
  return !!v.path && v.coTieng === true && chuanTieng(v.tieng) > 0;
}
