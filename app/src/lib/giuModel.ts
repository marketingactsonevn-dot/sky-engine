/**
 * GIỮ MODEL KHI TAB CÒN MỞ (HM-AI-13) — một hook, một nhịp gia hạn, không trạng thái treo.
 *
 * Engine nhả model AI rảnh quá N phút (núm «Nhả model AI khi rảnh», Config Hub › Nâng cao › Hiệu
 * năng; mặc định TẮT) và nút «Dọn RAM» nhả mọi model đang rảnh. Tab Phông nền là chỗ BiRefNet
 * (model tốn RAM nhất — ~11 GB kho cấp phát sau hai lượt, đo ở đầu `engine/retouch/nha_model.py`)
 * được dùng lại theo từng ảnh: người dùng ngồi trong tab mà bị nhả thì ảnh kế tiếp trả thêm phí
 * nạp lại. Nên khi tab còn mở, app gia hạn «đừng nhả» mỗi phút.
 *
 * VÌ SAO LÀ HẠN CHỨ KHÔNG PHẢI CỜ BẬT/TẮT: cờ «đang mở» cần một lời «đã đóng» — app chết, webview
 * tải lại, unmount lỡ nhịp là cờ kẹt mãi và model không bao giờ được nhả. Hạn 180 s gia hạn mỗi
 * 60 s thì chịu được hai nhịp lỡ, và tự hết khi không ai gia hạn nữa.
 *
 * Gate bằng cờ `nhaModel` của `/health.features`: engine cũ không có route, gọi mù là một dòng 404
 * mỗi phút trong log. Không có engine (bản trình duyệt) ⇒ `engineFeatures()` trả `[]` ⇒ im lặng.
 *
 * CỬA SỔ BỊ CHE THÌ THÔI GIA HẠN (§A-13, nhịp qua `moNhip`): gia hạn không phải vai canh chừng một
 * việc nền đang chạy, nên nó NGỦ HẲN — hạn tự hết sau ≤ 180 s, đúng ý núm nhả model (che cửa sổ lâu
 * là rảnh thật). Hiện lại là gia hạn ngay trong nhịp đầu.
 */
import React from 'react';
import { engineFeatures, giuModel } from './api';
import { moNhip } from './nhipKhiHien';

export const NHA_MODEL_FEATURE = 'nhaModel';
/** Nhịp gia hạn — bằng chu kỳ quét của engine (`nha_model.CHU_KY_QUET_GIAY`). */
export const GIU_NHIP_MS = 60_000;
/** Hạn xin mỗi nhịp (giây) — `nha_model.GIU_MAC_DINH_GIAY`: ba nhịp, chịu được hai nhịp lỡ. */
export const GIU_GIAY = 180;

/** Giữ model `ten` (tên module engine, vd `subject` = BiRefNet) chừng nào component còn mount. */
export function useGiuModel(ten: string): void {
  React.useEffect(() => {
    let thoi = false;
    let dong: (() => void) | null = null;
    void (async () => {
      const co = (await engineFeatures()).includes(NHA_MODEL_FEATURE);
      if (thoi || !co) return;
      /* Lỗi gia hạn nuốt im: tệ nhất là model bị nhả và ảnh kế trả phí nạp lại — một tiện nghi
         lỡ, không phải một hỏng hóc đáng một thông báo đỏ. */
      const xin = (): void => { void giuModel(ten, GIU_GIAY).catch(() => undefined); };
      dong = moNhip(xin, { msHien: GIU_NHIP_MS, chayNgay: true });
    })();
    return () => {
      thoi = true;
      dong?.();
    };
  }, [ten]);
}
