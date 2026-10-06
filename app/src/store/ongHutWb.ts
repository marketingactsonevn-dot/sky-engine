/**
 * ỐNG HÚT CÂN BẰNG TRẮNG — lõi phía app (HM-RT-01).
 *
 * Một cú bấm trên khung xem (lớp `WbPickOverlay`, điểm đã chiếu về ảnh gốc) ⇒ `POST /wb/pick` ⇒
 * hai con số Nhiệt/Sắc ⇒ `useStore.applyWhiteBalancePick` ghi vào hai thanh SẴN CÓ trong MỘT bước
 * undo. Không trường params mới, không recipe mới: ảnh xuất là ảnh của hai thanh trượt.
 *
 * FILE RIÊNG, KHÔNG NHÉT VÀO `useStore`: việc này đi qua HAI store (`useToolStore` giữ cờ cầm /
 * cỡ ô / lần chấm gần nhất — trạng thái phiên; `useStore` giữ cây params) và một route engine.
 * `useStore` chỉ nhận đúng một cửa ghi có tên, cùng khuôn `applySuggestedColor`.
 *
 * BA LUẬT:
 *   · Engine nói «không đo được» (`ok: false` — ô cháy / quá tối / ngoài ảnh) ⇒ KHÔNG ghi gì, vẫn
 *     cầm ống hút để bấm chỗ khác. Ghi 0/0 hay giữ số cũ «cho có» là nói dối về vùng vừa chấm.
 *   · Có nghiệm ⇒ ghi, rồi NHẢ ống hút (Lightroom: chấm xong là đặt công cụ xuống — một cú bấm lỡ
 *     tay sau đó không được âm thầm đổi màu cả ảnh). Nghiệm có cảnh báo (`mau-dam`/`cham-tran`)
 *     cũng ghi — thẻ xám dưới ám rất mạnh vẫn rơi vào đó và với họ nghiệm là đúng — panel nói rõ
 *     cảnh báo, ⌘Z lùi đúng một bước.
 *   · Hai cú bấm dồn dập: chỉ câu trả lời của cú SAU được ghi (`luot`); ảnh đổi trong lúc chờ thì
 *     `applyWhiteBalancePick` tự từ chối (so `photoId`).
 */
import { wbPick as apiWbPick } from '../lib/api';
import { isCanvas } from '../lib/types';
import { useStore } from './useStore';
import { useToolStore, WB_PICK_RADIUS } from './useToolStore';

/** Cờ `/health.features` của `POST /wb/pick`. Vắng cờ = engine cũ trả 404 ⇒ nút ống hút mờ. */
export const WB_PICK_FEATURE = 'wbPick';

let luot = 0;

/** Chấm ống hút tại (x, y) — 0..1 trên ảnh CHƯA BIẾN ĐỔI của tấm đang mở. */
export async function chamOngHut(x: number, y: number): Promise<void> {
  const s = useStore.getState();
  const photo = s.photoId ? s.photos[s.photoId] : null;
  if (!photo || isCanvas(photo)) return;
  const r = WB_PICK_RADIUS[useToolStore.getState().wbPickSize];
  const cua = ++luot;
  useToolStore.getState().setWbPickBusy(true);
  try {
    const kq = await apiWbPick(photo.path, x, y, r);
    if (cua !== luot) return;
    useToolStore.getState().setWbPickNote({ photoId: photo.id, kq });
    if (!kq.ok) return;
    useStore.getState().applyWhiteBalancePick(photo.id, kq.temperature, kq.tint);
    useToolStore.getState().setWbPick(false);
  } catch (err) {
    if (cua === luot) {
      useToolStore.getState().setWbPickNote({ photoId: photo.id, kq: null, loi: String(err) });
    }
  } finally {
    if (cua === luot) useToolStore.getState().setWbPickBusy(false);
  }
}

/** Dạng `onWbPick` của `Viewer` — MỘT hàm ổn định cấp module, để `ViewerPan` (vẽ lại theo từng khung
 *  pan/zoom) không trao xuống một closure mới mỗi lượt. */
export function chamOngHutTai(p: { x: number; y: number }): void {
  void chamOngHut(p.x, p.y);
}
