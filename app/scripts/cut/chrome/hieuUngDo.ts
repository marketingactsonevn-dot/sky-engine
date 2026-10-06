/**
 * Đăng ký HIỆU ỨNG THỬ của khung hiệu ứng mới (HM-KT-07) cho gate `check:cut:xemthu:khop` — ở CẢ HAI phía:
 * người lái (qua `caXemThuKhop.ts`) và trang đo (`ban-xemthu-khop.ts`, import ĐẦU TIÊN để sổ có nó trước khi
 * `LopXemThuMau.mo()` dịch shader). App chưa có hiệu ứng thật nào ⇒ không có hiệu ứng thử thì vòng tầng
 * hiệu ứng của lớp xem thử không bao giờ được đo khớp với ffmpeg. Không vào bản cài.
 */
import { dangKyHieuUng, dinhNghiaHieuUng } from '../../../src/cut/hieuUng';
import { HIEU_UNG_THU } from '../hieuUngThu';

if (!dinhNghiaHieuUng(HIEU_UNG_THU.id)) dangKyHieuUng(HIEU_UNG_THU);
