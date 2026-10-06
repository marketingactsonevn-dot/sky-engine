/**
 * CHUYỂN ĐỘNG MƯỢT DƯỚI ĐIỂM ẢNH (HM-AI-07) — MỘT mắt `perspective` thay chuỗi
 * `split → drawbox đen → scale → overlay` của khối biến đổi video chính, khi `muotHieuLuc(bienDoi)`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO — đo trước khi sửa (phase correlation giữa các khung liền nhau của file ra)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đường cũ đặt hình bằng `overlay` trên khung yuv420 ⇒ toạ độ bị làm tròn XUỐNG số CHẴN, và `scale
 * eval=frame` làm tròn khổ về số nguyên mỗi khung. Trượt 11 % của 1080 px trong 4 s (≈ 1 px/khung):
 * phase correlation giữa hai khung liền nhau đo được 0,00 · 0,00 · … · 2,00 · 0,00 · 2,00 px — hình ĐỨNG
 * IM sáu khung rồi GIẬT 2 px. Lệch so với đường lý tưởng RMS 0,89 px (trượt) · 1,50 px (zoom neo mặt),
 * 496/595 phép đo lệch > 0,5 px. Khung xem (CSS transform, dưới điểm ảnh) thì trơn ⇒ màn hình nói
 * dối về file ra.
 *
 * `perspective` (sense=source, eval=frame, nội suy cubic) lấy mẫu nguồn ở toạ độ THỰC: cùng hai cảnh
 * còn RMS 0,14 · 0,11 px, 0 phép đo lệch > 0,5 px; độ nét (phương sai Laplacian ở cỡ 113 %) 142 so với
 * 136 của đường cũ — cubic, không phải linear (linear 85: mềm thấy rõ).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HÌNH HỌC — cùng hợp đồng kênh với đường cũ và khung xem (`core/kenBurns.ts` đầu file)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Điểm nguồn u ra ở X = x/100 + (u − ½)·s. Nghịch lại: khung ra [0, 1] nhìn cửa sổ nguồn
 * [½ − (x/100)/s, ½ + (1 − x/100)/s] (cùng thế cho y). `perspective` sense=source nhận đúng bốn góc
 * cửa sổ ấy (px) và kéo chúng về bốn góc khung ra.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA ĐIỀU KIỆN — thiếu một thì người gọi giữ đường CŨ (trả `null`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  1. `muotHieuLuc` — cờ bật, có kênh cỡ/x/y cong, xoay ≡ 0, độ mờ ≡ 1 (mắt này không xoay, không trộn).
 *  2. Biết fps nguồn: biểu thức của `perspective` KHÔNG có biến `t` (đo: «Undefined constant … 't*10'»,
 *     mã thoát −22) — chỉ có `in` (số khung vào), và `in` ĐẾM TỪ 1 (đo: dùng `in/fps` thì dấu trên file
 *     ra đi TRƯỚC công thức khung xem đúng một khung — lệch 0,99 px ở giữa cú lia 1 px/khung; `(in-1)/fps`
 *     còn −0,12 px không đổi theo tốc độ). Đồng hồ nhánh = (in − 1)/fps. Clip ảnh (MP4 nhịp đều do
 *     chính app dựng) khớp tuyệt đối; video máy quay nhịp thay đổi lệch vài khung sau mười giây — dưới
 *     ngưỡng thấy của một Ken Burns chậm.
 *  3. Khung PHỦ KÍN ở mọi khung ra (`phuKinMoiKhung`): `perspective` KÉO DÀI mép ảnh khi cửa sổ vượt
 *     nguồn (đo: nền trắng ra trắng), còn đường cũ để lộ ĐEN — clip thu nhỏ (cỡ < 100) phải giữ nền đen.
 *
 * Nhãn ra `vmotion` — trùng đường cũ, mọi mắt sau (mặt nạ, phụ đề, lớp phủ) không đổi một ký tự.
 */
import { bieuThucDuongCong, chuanHoa, coMoc, laPhang, type DiemMoc } from '../core/duongCong';
import { chuanBienDoi, muotHieuLuc, type BienDoiClip } from '../core/bienDoiClip';
import { phuKinMoiKhung } from '../core/kenBurns';

function so(x: number): string {
  return String(Number(x.toFixed(6)));
}

/**
 * Biểu thức MỘT kênh trên đồng hồ khung vào (`in/fps`): cong ⇒ bậc thang `if(lt(T,…))` của
 * `bieuThucDuongCong` với mốc đổi sang giờ nhánh (×rate — mắt này đứng TRƯỚC `setpts=PTS/rate`);
 * phẳng/vắng ⇒ hằng. `t` trần được thay bằng `((in-1)/fps)` — biểu thức ấy chỉ có hai chỗ nhắc `t`:
 * `lt(t,` và `(t-` (xem `bieuThucDuongCong`).
 */
function kenh(diem: DiemMoc[] | undefined, tinh: number, rate: number, fps: number): string {
  const ds = chuanHoa(diem);
  if (!coMoc(ds)) return so(tinh);
  if (laPhang(ds)) return so(ds[0].giaTri);
  const bt = bieuThucDuongCong(ds.map((d) => ({ ...d, tSec: d.tSec * rate })));
  return `(${bt.replace(/\bt\b/g, `((in-1)/${so(fps)})`)})`;
}

export function chuoiChuyenDongMuot(req: {
  bienDoi: BienDoiClip | undefined;
  vao: string;
  ra: string;
  /** Tốc độ clip (mốc tính giờ RA, nhánh này chạy giờ NGUỒN). */
  rate: number;
  /** fps nguồn (probe). */
  fps: number | undefined;
  /** Độ dài nguồn của clip (giây) — để soi phủ kín ở từng khung. */
  doDaiNguon: number;
}): string | null {
  // Cửa nhanh: clip không mang cờ (mọi clip cũ) ra khỏi đây trước mọi phép chuẩn hoá.
  if (req.bienDoi?.muot !== true || !muotHieuLuc(req.bienDoi)) return null;
  const b = chuanBienDoi(req.bienDoi);
  if (!b) return null;
  const fps = req.fps;
  if (!fps || !Number.isFinite(fps) || fps <= 0) return null;
  const rate = req.rate > 0 ? req.rate : 1;
  const doDaiRa = Math.max(0, req.doDaiNguon) / rate;
  if (!phuKinMoiKhung(b, doDaiRa, Math.ceil(req.doDaiNguon * fps))) return null;

  const dc = b.duongCong;
  const s = `(${kenh(dc?.co, b.co ?? 100, rate, fps)}/100)`;
  const xp = `(${kenh(dc?.x, b.x ?? 50, rate, fps)}/100)`;
  const yp = `(${kenh(dc?.y, b.y ?? 50, rate, fps)}/100)`;
  const trai = `W*(0.5-${xp}/${s})`;
  const phai = `W*(0.5+(1-${xp})/${s})`;
  const tren = `H*(0.5-${yp}/${s})`;
  const duoi = `H*(0.5+(1-${yp})/${s})`;
  // Dấu nháy đơn bọc từng biểu thức: bên trong có dấu phẩy của `if(…,…,…)`.
  return (
    `[${req.vao}]perspective=x0='${trai}':y0='${tren}':x1='${phai}':y1='${tren}':` +
    `x2='${trai}':y2='${duoi}':x3='${phai}':y3='${duoi}':interpolation=cubic:sense=source:eval=frame[${req.ra}]`
  );
}
