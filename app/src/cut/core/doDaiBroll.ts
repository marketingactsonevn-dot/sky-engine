/**
 * ═══ ĐỘ DÀI FILE CỦA B-ROLL — mép phải không được đòi khung sau hết file (HM-FC-31) ══════════════
 *
 * LỖI ĐO ĐƯỢC. 12/09 (WS-FAST-CUT-XUAT §3) và đo lại 24/09 trên đường thật store → `resolveClipAddIns`
 * → `buildCutArgs` → ffmpeg sidecar: nền đen 8 s + B-roll 4 s luma tăng dần, lớp kéo dài 8 s ⇒ luma
 * tâm khung @1·3·5·7 s = **63 · 179 · 235 · 235**. Từ giây 4 là khung CUỐI đứng im (mắt `overlay`
 * của FFmpeg giữ khung cuối khi đầu vào hết), không một câu nào báo. Khung xem cũng vậy: thẻ
 * `<video>` dừng ở khung cuối — hai đầu cùng nói dối một kiểu, nên không ai hay.
 *
 * GỐC: `OverlayItem` không mang độ dài file, thước không có gì để kẹp. Nay có `sourceDurationSec` —
 * CÙNG TÊN, CÙNG HỢP ĐỒNG với `MusicTrack.sourceDurationSec` (khuôn đã có, không đặt tên thứ hai):
 *   · số > 0 — độ dài file đo được, giây FILE;
 *   · 0      — đã thử đo mà không đọc được ⇒ KHÔNG kẹp (trần đoán mò cắt lén clip còn tệ hơn không trần);
 *   · vắng   — chưa đo (dự án lưu bởi bản cũ) ⇒ hàng đo lười (`services/doDaiBrollLuoi.ts`) sẽ đo.
 *
 * HỆ TOẠ ĐỘ — y như dải nhạc tách từ clip đổi tốc độ: `startTime`/`duration` là giây THƯỚC; `sourceInSec`/`sourceDurationSec`
 * là giây FILE; nối hai hệ bằng `rate` của CHÍNH lớp (B-roll chạy tốc độ riêng, không theo clip nền):
 *     giây file cuối cùng lớp đọc tới = sourceInSec + duration × rate
 *
 * BA NGƯỜI HỎI, MỘT BẢNG LUẬT (file này):
 *   · cử chỉ — tay tỉa trên thước, ô «Kết thúc»/«Đọc từ giây» ở inspector: `tranTiaPhaiBroll` (mép phải
 *     DỪNG ở hết file) và `sanTiaTraiBroll` (mép trái kéo lùi quá đầu file thì không được đẩy mép phải
 *     trong file ra sau hết file);
 *   · cửa store `updateOverlay` — `kepBanVaBroll`: lưới an toàn cho MỌI đường ghi. Luật của nó là
 *     «KHÔNG LÀM TỆ HƠN»: không bản vá nào được làm lớp đòi thêm khung sau hết file; lớp cũ đang quá
 *     file thì mọi bản vá khác (dời, đổi độ mờ, đổi tốc độ) đi qua nguyên vẹn — BÁO, không tự cắt;
 *   · hiển thị — `giayDungHinh`/`quaHetFileBroll`: thẻ trên thước gạch vàng phần đứng hình, inspector báo.
 *
 * EXPORTER KHÔNG ĐỔI. Trường mới không vào argv, không vào con dấu (`addInsDigestOf` liệt kê ô tường
 * minh) — dự án hợp lệ ra argv trùng từng byte; dự án cũ đang quá file ra file y như trước (và có báo).
 */
import { OVERRUN_EPSILON_SEC } from './segmentQueries';
import { giayClipTaiGiayNguon, giayNguonTaiGiayClip, rateCuaClip } from './tocDo';
import type { OverlayItem } from '../types';

/** Những trường của một lớp mà luật độ dài file đọc — hàm nhận cả bản vá đã trộn lẫn lớp thật. */
export type LopBroll = Pick<OverlayItem, 'type' | 'duration' | 'sourceInSec' | 'sourceDurationSec' | 'tocDo'>;

/** Dung sai so hai giây FILE trong cửa store: cỡ sai số dấu phẩy động của `× rate ÷ rate`, không hơn. */
const EPS_VA = 1e-6;

/** Độ dài file ĐÃ ĐO (giây FILE); `null` khi không phải B-roll, chưa đo, hay đo không được. */
export function doDaiFileBroll(ov: Pick<OverlayItem, 'type' | 'sourceDurationSec'>): number | null {
  const f = ov.sourceDurationSec;
  return ov.type === 'video' && typeof f === 'number' && Number.isFinite(f) && f > 0 ? f : null;
}

/** Giây FILE cuối cùng lớp đọc tới — `sourceInSec + duration × rate`. */
export function giayCuoiTrongFile(ov: LopBroll): number {
  return Math.max(0, ov.sourceInSec ?? 0) + giayNguonTaiGiayClip(ov.duration, rateCuaClip(ov));
}

/**
 * Lớp được dài tối đa bao nhiêu giây THƯỚC để mép phải chạm đúng hết file. `+∞` khi chưa biết độ dài
 * file. Có thể ≤ 0: mép đọc đã nằm sau hết file (file sửa tay, hay file bị thay bằng bản ngắn hơn).
 */
export function tranDoDaiBroll(ov: LopBroll): number {
  const f = doDaiFileBroll(ov);
  if (f === null) return Number.POSITIVE_INFINITY;
  return giayClipTaiGiayNguon(f - Math.max(0, ov.sourceInSec ?? 0), rateCuaClip(ov));
}

/**
 * TRẦN CỦA CỬ CHỈ kéo mép phải / gõ ô «Kết thúc»: dừng ở hết file. Mép đọc đã ở sau hết file (trần ≤ 0)
 * thì không còn khung thật nào để với tới — không cho dài thêm, chỉ cho ngắn lại.
 */
export function tranTiaPhaiBroll(ov: LopBroll): number {
  const tran = tranDoDaiBroll(ov);
  return tran > 0 ? tran : ov.duration;
}

/**
 * SÀN CỦA CỬ CHỈ kéo mép trái (giây THƯỚC). Trong phần file còn lại phía trước mép đọc thì kéo tự do
 * như trước; kéo lùi QUÁ đầu file thì store giữ `sourceInSec` ở 0 và phần dôi ra đẩy mép phải trong
 * file đi xa hơn — sàn này chặn đúng lúc nó chạm hết file (hoặc chạm chỗ lớp cũ đang đòi, nếu lớp đã
 * quá file từ trước: không làm tệ hơn). `-∞` khi chưa biết độ dài file.
 */
export function sanTiaTraiBroll(ov: LopBroll & Pick<OverlayItem, 'startTime'>): number {
  const f = doDaiFileBroll(ov);
  if (f === null) return Number.NEGATIVE_INFINITY;
  const tran = Math.max(f, giayCuoiTrongFile(ov));
  return ov.startTime + ov.duration - giayClipTaiGiayNguon(tran, rateCuaClip(ov));
}

/** Bao nhiêu giây THƯỚC cuối lớp là khung đứng hình. 0 khi hợp lệ hoặc chưa biết độ dài file. */
export function giayDungHinh(ov: LopBroll): number {
  const tran = tranDoDaiBroll(ov);
  return Number.isFinite(tran) ? Math.max(0, ov.duration - Math.max(0, tran)) : 0;
}

/**
 * Có đáng BÁO không — cùng dung sai `OVERRUN_EPSILON_SEC` (0,05 s, dưới một khung) với «clip chạy quá
 * đuôi nguồn» của thẻ clip: một cú tỉa dừng đúng hết file không bị kêu oan vì sai số dấu phẩy động.
 */
export function quaHetFileBroll(ov: LopBroll): boolean {
  return giayDungHinh(ov) > OVERRUN_EPSILON_SEC;
}

/** Một lớp phủ ngắn hơn thế là một khung hình nháy, không phải lớp phủ — không ghi độ dài nhỏ hơn. */
export const DO_DAI_TOI_THIEU = 0.1;

/**
 * «CẮT VỀ HẾT FILE» — bản vá của MỘT cú (một bước undo), `null` khi lớp không quá file hay mép đọc đã ở
 * sau hết file (còn dưới `DO_DAI_TOI_THIEU` khung thật để giữ). Inspector và nút «Sửa» của hộp RENDER
 * (TAY-A24) gọi CÙNG hàm này — một luật cắt, hai cửa.
 */
export function vaCatVeHetFile(ov: LopBroll): { duration: number } | null {
  const tran = tranDoDaiBroll(ov);
  return quaHetFileBroll(ov) && tran >= DO_DAI_TOI_THIEU && tran < ov.duration ? { duration: tran } : null;
}

/**
 * DẤU HIỆU CÚ TỈA TRÁI: bản vá đổi CẢ `startTime` lẫn `duration`, và tổng hai lượng đổi bằng 0 (mép phải
 * đứng yên). Kéo cả lớp chỉ đổi `startTime`; tỉa mép phải chỉ đổi `duration`. Một hàm cho cả hai người
 * hỏi — `updateOverlay` (dời mốc + mép đọc theo) và `kepBanVaBroll` — để hai bên không thể nhận ra hai
 * thứ khác nhau.
 */
export function laCuTiaTraiLop(
  cu: Pick<OverlayItem, 'startTime' | 'duration'>,
  va: Partial<Pick<OverlayItem, 'startTime' | 'duration'>>,
): boolean {
  if (va.startTime === undefined || va.duration === undefined) return false;
  const dich = va.startTime - cu.startTime;
  return dich !== 0 && Math.abs(dich + (va.duration - cu.duration)) < 1e-6;
}

/** Bốn khoá quyết định cửa sổ đọc trong file. */
const KHOA_CUA_SO = ['startTime', 'duration', 'sourceInSec', 'tocDo'] as const;

/**
 * LƯỚI AN TOÀN Ở CỬA STORE — trả lại bản vá, đã kẹp nếu cần. Gọi TRƯỚC khi `updateOverlay` suy ra cú
 * tỉa trái, để phần dời mốc/mép đọc tính trên con số đã kẹp.
 *
 * IDENTITY: không phải B-roll · chưa biết độ dài file · mép phải trong file không đi xa hơn
 * `max(hết file, chỗ lớp đang đòi)` ⇒ trả về CHÍNH object `va` (không chép, không thêm khoá).
 *
 * Kẹp theo hình dạng bản vá, mỗi dạng giữ đúng ý cử chỉ:
 *   · tỉa trái  ⇒ mép phải trên thước đứng yên, mép trái dừng ở `sanTiaTraiBroll`;
 *   · có `duration`/`tocDo` ⇒ cắt độ dài (giữ mép đọc người dựng vừa gõ);
 *   · chỉ `sourceInSec` ⇒ lùi mép đọc về chỗ còn vừa (giữ độ dài).
 * Không còn khung thật nào để đọc (mép đọc ở sau hết file) ⇒ bỏ phần cửa sổ của bản vá, giữ phần còn lại.
 *
 * ĐỔI FILE (nối lại nguồn, thay B-roll) mà bản vá không mang độ dài mới ⇒ độ dài cũ là của file khác:
 * xoá, để hàng đo lười đo lại — một trần của file cũ áp lên file mới là trần đoán mò.
 */
export function kepBanVaBroll(cu: OverlayItem, va: Partial<OverlayItem>): Partial<OverlayItem> {
  if (cu.type !== 'video') return va;
  const doiFile =
    (va.sourcePath !== undefined && va.sourcePath !== cu.sourcePath) ||
    (va.contentUrl !== undefined && va.contentUrl !== cu.contentUrl);
  if (doiFile && !('sourceDurationSec' in va) && cu.sourceDurationSec !== undefined) {
    return { ...va, sourceDurationSec: undefined };
  }

  const moi: OverlayItem = { ...cu, ...va };
  const f = doDaiFileBroll(moi);
  if (f === null) return va;

  const tiaTrai = laCuTiaTraiLop(cu, va);
  const rate = rateCuaClip(moi);
  const docMoi = tiaTrai
    ? Math.max(0, (cu.sourceInSec ?? 0) + giayNguonTaiGiayClip(moi.startTime - cu.startTime, rateCuaClip(cu)))
    : Math.max(0, moi.sourceInSec ?? 0);
  const tran = Math.max(f, giayCuoiTrongFile(cu));
  if (docMoi + giayNguonTaiGiayClip(moi.duration, rate) <= tran + EPS_VA) return va;

  const daiToiDa = giayClipTaiGiayNguon(tran - docMoi, rate);
  if (!(daiToiDa > EPS_VA)) {
    const conLai: Partial<OverlayItem> = { ...va };
    for (const k of KHOA_CUA_SO) delete conLai[k];
    return conLai;
  }
  if (tiaTrai) return { ...va, startTime: cu.startTime + cu.duration - daiToiDa, duration: daiToiDa };
  if (va.duration !== undefined || 'tocDo' in va) return { ...va, duration: daiToiDa };
  return { ...va, sourceInSec: Math.max(0, tran - giayNguonTaiGiayClip(moi.duration, rate)) };
}
