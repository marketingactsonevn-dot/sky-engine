/**
 * BẢN DỌC 9:16 — mắt lọc (HM-AI-22). Tầng DỰNG ARGV, thuần; phần hình học/quỹ đạo ở `core/banDoc.ts`.
 *
 * ĐỨNG Ở ĐÂU TRONG CHUỖI: ngay TRƯỚC khối chuẩn hoá nhóm gộp — tức vẫn là phép hình học CUỐI trên giờ nguồn
 * (sau màu, biến đổi, mặt nạ, chữ, logo, B-roll; trước `setpts=PTS/rate`, fade và hạ khổ). Lý do là lý do
 * của khối chuẩn hoá: chữ và logo đặt theo % khung NGUỒN (khung xem trước dựng như thế), nên bản dọc là
 * phép dựng lại khung của HÌNH ĐÃ XONG. Hệ quả nói thẳng ở hộp RENDER: kiểu bám mặt cắt mất phần ngoài
 * cửa sổ — logo ở góc khung ngang có thể ra ngoài; kiểu nền mờ giữ trọn khung. Nhóm gộp: mảnh ngang đổi
 * khung trước, rồi khối chuẩn hoá co về khổ nhóm (`duToanNhomGop` tính khổ ấy bằng CÙNG `khoBanDoc`).
 * Hạ khổ (`chuoiKhoHinhRa`, cạnh ngắn) vẫn đứng cuối — 1216×2160 xin 1080p ra 1080×1920.
 *
 * `nenMo` gọi ĐÚNG `chuoiNenMo` (C12). `bamMat` là một mắt `crop` có `x` là biểu thức `t` dựng bằng ĐÚNG
 * khuôn biểu thức kênh — bản CÂY `bieuThucDuongCongCay` (cùng giá trị với `bieuThucDuongCong`/`giaTriTai`):
 * quỹ đạo máy sinh có thể quá ~92 khúc, mà bậc thang quá chừng ấy là ffmpeg chết «Missing ')'» (giới hạn
 * lồng 100 của `eval.c`; gate `check:cut:reframe` khối E đo đối chứng).
 *
 * BỀ NGANG CỬA SỔ HỎI FFMPEG (`min(iw,round(ih*9/32)*2)`), KHÔNG tính bằng JS từ probe: nguồn điện thoại
 * mang metadata xoay có probe «ngang» trong khi khung vào đồ thị đã dọc — cùng bẫy `chuoiKhoHinhRa` ghi.
 * Với khung ấy `min(iw, …)` = iw, `iw-ow` = 0 ⇒ mắt `crop` thành phép đồng nhất, không méo.
 * `exact=1`: không ép `x` về số chẵn (4:2:0) — bước 2 px ở nguồn 4K là giật 1,8 px ở 1080 ra.
 */
import { bieuThucDuongCongCay } from '../core/duongCong';
import type { DiemMoc } from '../core/duongCong';
import { khoBanDoc } from '../core/banDoc';
import type { BanDoc } from '../core/types';
import { chuoiNenMo, type KhoGhep } from './nenMo';

/**
 * Các mắt lọc đưa nhãn `vao` ra nhãn `ra` ở khung dọc, hoặc `null` khi tuỳ chọn không áp cho nguồn
 * `w×h` (tắt, nguồn dọc/vuông, không biết khổ). `tien` là tiền tố nhãn trung gian.
 */
export function chuoiBanDoc(
  kieu: BanDoc | null | undefined,
  vao: string,
  ra: string,
  w: number | undefined,
  h: number | undefined,
  quyDao: readonly DiemMoc[] | null | undefined,
  tien: string,
  ghep: KhoGhep = 'yuv420',
): string[] | null {
  const kho = khoBanDoc(kieu, w, h);
  if (!kho) return null;
  if (kieu === 'nenMo') {
    return [...chuoiNenMo(vao, `${tien}_nm`, kho.w, kho.h, tien, ghep), `[${tien}_nm]setsar=1[${ra}]`];
  }
  // Không quỹ đạo (engine vắng / không mẫu) ⇒ cửa sổ đứng GIỮA khung: `(iw-ow)*50/100`.
  const bt = quyDao?.length ? bieuThucDuongCongCay(quyDao, 50) : '50';
  return [
    `[${vao}]crop=w='min(iw,round(ih*9/32)*2)':h='ih':x='(iw-ow)*(${bt})/100':y=0:exact=1,setsar=1[${ra}]`,
  ];
}
