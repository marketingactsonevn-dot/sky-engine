/**
 * MẶT NẠ TỪ CÁC LỚP ĐANG CHỌN (HM-RT-29) — «tạo mặt nạ từ vùng chọn» theo cách của tab Thiết kế.
 *
 * Tab Thiết kế không có vùng chọn PIXEL (không marquee/lasso) — «vùng chọn» ở đây là các LAYER đang chọn.
 * Photoshop có đúng thao tác này: ⌘-bấm ảnh mẫu một layer = nạp độ trong suốt của nó thành vùng chọn,
 * rồi «Add Layer Mask» trên layer khác. Ở SKY: chọn layer ĐÍCH sau cùng (layer chính), ⌘/⇧-bấm thêm các
 * layer NGUỒN, bấm «Từ các lớp đang chọn» ⇒ layer đích nhận mặt nạ «ẩn hết» + nền raster là HÌNH của các
 * layer nguồn (hiện đúng chỗ chúng phủ).
 *
 * KHÔNG CÓ BỘ VẼ THỨ HAI: hình của các layer nguồn được dựng bằng CHÍNH `render(ctx)` của đối tượng Fabric
 * đang vẽ chúng trên khung (cùng `_render`, cùng hiệu ứng), qua một CTM đưa toạ độ cảnh về hộp CỤC BỘ của
 * layer đích (bỏ xoay của nó). Bản đồ đối tượng do `CanvasSky` khai lúc gắn (`khaiHoDoiTuong`) — module
 * này không giữ tham chiếu nào sau khi khung gỡ.
 *
 * Độ mờ của layer nguồn KHÔNG vào mặt nạ (Photoshop nạp độ trong suốt của PIXEL, không nạp «Opacity» của
 * layer): lượt dựng ép `opacity = 1` rồi trả lại.
 */
import type { DesignLayer } from '../../lib/design';
import { useDesignStore } from '../../store/useDesignStore';
import type { DoiTuongSkyFabric } from './doiTuong';
import { napAnh } from './nguonAnh';

type HoDoiTuong = ReadonlyMap<string, DoiTuongSkyFabric>;

let layHo: (() => HoDoiTuong) | null = null;

/** `CanvasSky` khai bản đồ đối tượng lúc gắn; trả hàm gỡ cho lúc tháo. */
export function khaiHoDoiTuong(fn: () => HoDoiTuong): () => void {
  layHo = fn;
  return () => {
    if (layHo === fn) layHo = null;
  };
}

/** Cạnh dài tối đa của nền raster — đủ mịn cho mép mặt nạ ở khổ xuất thường, PNG vài chục KB. */
const CANH_TOI_DA = 2048;

/**
 * PNG `data:` (alpha = hình của các layer nguồn) trong HỘP CỤC BỘ của layer đích. `null` khi khung chưa
 * gắn, thiếu đối tượng, hoặc các nguồn không phủ px nào trong hộp đích.
 */
export function dungAnhMatNaTuLop(dichId: string, nguonIds: readonly string[]): string | null {
  const ho = layHo?.();
  const dich = ho?.get(dichId);
  if (!ho || !dich || dich.width <= 0 || dich.height <= 0) return null;
  const w = dich.width;
  const h = dich.height;
  const q = Math.min(4, CANH_TOI_DA / Math.max(w, h), Math.max(2, 1024 / Math.max(w, h)));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * q));
  cv.height = Math.max(1, Math.round(h * q));
  const c = cv.getContext('2d');
  if (!c) return null;
  // cảnh → hộp đích: dời tâm đích về gốc, xoay NGƯỢC góc đích, thang q, đặt gốc giữa canvas.
  c.setTransform(q, 0, 0, q, cv.width / 2, cv.height / 2);
  c.rotate((-(dich.angle ?? 0) * Math.PI) / 180);
  c.translate(-dich.left, -dich.top);
  let coVe = false;
  for (const id of nguonIds) {
    const o = ho.get(id);
    if (!o || id === dichId || !o.visible) continue;
    const op = o.opacity;
    o.opacity = 1;
    try {
      o.render(c);
      coVe = true;
    } finally {
      o.opacity = op;
    }
  }
  if (!coVe) return null;
  const d = c.getImageData(0, 0, cv.width, cv.height).data;
  let phu = false;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] > 0) {
      phu = true;
      break;
    }
  }
  return phu ? cv.toDataURL('image/png') : null;
}

/**
 * Tạo mặt nạ cho `dich` từ các layer đang chọn KHÁC nó. Trả `false` khi không dựng được (khung chưa gắn,
 * nguồn không chạm hộp đích) — người gọi báo một câu, không có gì đổi. Một bước hoàn tác «Mặt nạ lớp».
 */
export async function taoMatNaTuChon(photoId: string, dich: DesignLayer): Promise<boolean> {
  const st = useDesignStore.getState();
  const nguon = st.selectedIds.filter((id) => id !== dich.id);
  if (!nguon.length) return false;
  const anh = dungAnhMatNaTuLop(dich.id, nguon);
  if (!anh) return false;
  // Giải nén TRƯỚC khi ghi store: khung hình kế tiếp đã có nền, không nháy một khung mặt nạ rỗng.
  await napAnh(anh).catch(() => undefined);
  useDesignStore.getState().updateLayer(photoId, dich.id, { mask: { on: true, nen: 'an', dao: false, net: [], anh } });
  useDesignStore.getState().select(dich.id);
  return true;
}
