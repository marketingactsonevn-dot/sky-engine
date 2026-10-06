/**
 * CHIP VIỆC NỀN CHO MỘT LƯỢT SINH ẢNH sd-cli (HM-AI-02).
 *
 * Lượt sinh chạy tiếp khi panel AI đã unmount (đổi tab Retouch, sang Fast Cut): `sinhAnh` là một
 * promise sống ngoài component, tai nghe `sdcpp-tiendo` của nó chỉ gỡ ở `finally`. Nhưng
 * `AiPanel` giữ tiến độ trong state CỤC BỘ — panel mở lại là một instance mới không biết lượt
 * nào đang chạy, và trước bản này không có gì trên màn nói rằng `sd-cli` còn đang ăn GPU.
 *
 * Người ghi đứng ở `cuaSinhAnh.sinhAnh` — CỬA DUY NHẤT của đường sinh ảnh — nên mọi chỗ gọi sau
 * này có chip mà không phải nhớ. Mỗi lượt một ô riêng (`sdcpp:<id>`): Rust vốn chỉ cho một lượt,
 * nhưng nếu hai lượt từng chồng lên nhau thì hai chip là sự thật, một chip giành giật là lời nói
 * dối. Phần trăm là số của `BoDocTienDo` (đã chặn 99 tới lúc xong — §N-ter-3), không tính lại;
 * pha «đang nạp model» là spinner, không phải 0 %.
 *
 * Tách khỏi `cuaSinhAnh.ts` theo cùng ranh giới đầu file ấy: file này không chạm `invoke`/`listen`.
 */
import type { TrangThaiTienDo } from './tiendo';
import { noiCau, taoNguoiGhiNen, type CauGuong } from '../tienTrinhNen';
import { getLang, translate } from '../i18n';

type Dich = (k: string, v?: Record<string, string | number>) => string;
const dich: Dich = (k, v) => translate(getLang(), k, v);

/** Bấm chip: về tab AI của Retouch. Nạp động — store Retouch không có lý do gì để vào gói của sd-cli. */
function moTabAi(): void {
  void import('../../store/useStore').then((m) => m.useStore.getState().setSection('ai'));
}

/** `huy` = lệnh Huỷ sẵn có của lượt (`huySinhAnh(id)`) — nút trên chip khi Rust báo «có vẻ đứng». */
export function cauSinhAnh(tt: TrangThaiTienDo, t: Dich, huy?: () => void): CauGuong {
  if (tt.pha === 'xong') return { xong: { nhan: t('Image ready'), ketCuc: 'ok' } };
  return {
    chay: {
      nhan: tt.pha === 'nap-model' ? t('Loading image engine') : t('Generating image'),
      chiTiet: t('Generating an image on this Mac. Click to open the AI tab.'),
      phanTram: tt.pha === 'dang-chay' ? tt.phanTram : null,
      workspace: 'retouch',
      moLai: moTabAi,
      huy,
    },
  };
}

/** Mã lỗi của `maLoi` → câu kết. Huỷ tay / app đang thoát là «đã dừng», không phải «hỏng». */
export function cauLoiSinhAnh(ma: string, t: Dich): CauGuong {
  if (ma === 'da-huy' || ma === 'dang-thoat') return { xong: { nhan: t('Image generation stopped'), ketCuc: 'dung' } };
  return { xong: { nhan: t('Image generation failed'), ketCuc: 'loi' } };
}

/** Một lượt: `ve` theo mọi nhịp tiến độ (kể cả nhịp `xong`), `hong` khi promise ném. */
export function batChipSinhAnh(id: string, huy?: () => void): { ve(tt: TrangThaiTienDo): void; hong(ma: string): void } {
  const ghi = taoNguoiGhiNen('sdcpp', `sdcpp:${id}`);
  return {
    ve: (tt) => noiCau(ghi, cauSinhAnh(tt, dich, huy)),
    hong: (ma) => noiCau(ghi, cauLoiSinhAnh(ma, dich)),
  };
}
