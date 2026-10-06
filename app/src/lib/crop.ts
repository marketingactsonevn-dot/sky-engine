/**
 * SỐ HỌC CỦA HỘP CẮT — hàm thuần, không React, không DOM (tách 26/08).
 *
 * Cả khối này ở trong `components/CropOverlay.tsx` cho tới 26/08, dưới một dải phân mục đã tự
 * khai đúng bản chất của nó: *«không có React ở dưới đây, nên test được mà không cần dựng DOM»*.
 * Luật của repo bảo mã như thế thuộc về một file `.ts` riêng, nên nó về đây. Lượt tách **không
 * đổi một ký tự nào trong thân hàm**; chú thích đi theo mã sang đây nguyên vẹn.
 *
 * Ở LẠI bên `CropOverlay.tsx`: bảng `HANDLES` và kiểu `HandleId` — chúng mang `cursor` và
 * `label`, tức chữ và con trỏ của giao diện, không phải số học.
 *
 * Toàn bộ hệ toạ độ dưới đây là **0..1 theo khổ ảnh**, không phải pixel màn hình.
 */
import { clamp } from './clamp';

/** Đúng hình dạng của `CropParams.rect`: `[x, y, w, h]` trong 0..1. */
export type CropRectArray = [number, number, number, number];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };

/**
 * Cạnh nhỏ nhất của hộp cắt, theo tỉ lệ ảnh.
 *
 * 0.04 chứ không nhỏ hơn: ở mức fit, ảnh 3:2 vẽ ra khoảng 900px ngang, nên 4% là 36px — vừa đủ
 * lớn hơn cụm tám tay nắm 24px, tức là người dùng luôn còn chỗ để nắm mà kéo ngược ra. Nhỏ hơn
 * nữa thì tám tay nắm chồng lên nhau và hộp cắt không thể phóng lại được bằng chuột.
 */
export const MIN_SIDE = 0.04;

/** Làm tròn 5 chữ số: 1e-5 của cạnh 5464px là 0.05px, dưới ngưỡng nhìn thấy, mà chặn được
 *  rác dấu phẩy động kiểu `w = 1.0000000000000002` — thứ làm `x + w > 1` ở phía engine. */
export function snap(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

/** Prop vào có thể là bất cứ thứ gì `from_dict` để lọt. Không tin, chuẩn hoá lại. */
export function toRect(raw?: readonly number[] | null): Rect {
  if (!raw || raw.length < 4) return FULL;
  const [rx, ry, rw, rh] = raw;
  if (![rx, ry, rw, rh].every((n) => typeof n === 'number' && Number.isFinite(n))) return FULL;
  const x = clamp(rx, 0, 1);
  const y = clamp(ry, 0, 1);
  return { x, y, w: clamp(rw, 0, 1 - x), h: clamp(rh, 0, 1 - y) };
}

export function toArray(r: Rect): CropRectArray {
  return [snap(r.x), snap(r.y), snap(r.w), snap(r.h)];
}

/** `'16:9'` → 1.777…  Chuỗi rỗng / rác → `null` = tự do. */
export function parseAspect(aspect?: string | null): number | null {
  if (!aspect) return null;
  const parts = aspect.split(':');
  if (parts.length !== 2) return null;
  const w = Number.parseFloat(parts[0]);
  const h = Number.parseFloat(parts[1]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return w / h;
}

/**
 * Tỉ lệ khung mà một PIXEL vuông yêu cầu, quy về hệ toạ độ chuẩn hoá của `rect`.
 *
 * `rect.w` là phần trăm bề NGANG ảnh, `rect.h` là phần trăm bề DỌC — hai đơn vị khác nhau. Một
 * hộp 1:1 trên ảnh 3:2 có `w/h = 1 / 1.5`. Bỏ phép chia này là mọi preset tỉ lệ đều sai đúng
 * bằng tỉ lệ của tấm ảnh.
 *
 * `frameAspect` = bề ngang chia bề cao của KHUNG mà `rect` sống trong đó, tức là khung SAU
 * `quarter_turns` (xoay một nấc là đảo tỉ lệ khung). Lớp phủ lấy nó từ `drawW/drawH` — thứ đang
 * thật sự hiện trên màn hình; `CropPanel` lấy nó từ `photo.meta` vì lúc bấm chip thì nó không có
 * hình học màn hình nào trong tay. Hai nguồn lệch nhau một chút, xem `RATIO_EPS_REL`.
 */
export function ratioInRectSpace(target: number | null, frameAspect: number): number | null {
  if (target === null || !Number.isFinite(frameAspect) || frameAspect <= 0) return null;
  return target / frameAspect;
}

export function normalizedRatio(target: number | null, drawW: number, drawH: number): number | null {
  if (drawW <= 0 || drawH <= 0) return null;
  return ratioInRectSpace(target, drawW / drawH);
}

/**
 * Lệch tỉ lệ bao nhiêu thì vẫn coi là "hộp đã đúng tỉ lệ". TƯƠNG ĐỐI trên chính `ratioN`, không
 * phải một hằng số tuyệt đối.
 *
 * VÌ SAO PHẢI CÓ NGƯỠNG: hộp do `CropPanel` đặt được tính bằng tỉ lệ ẢNH GỐC (`photo.meta`,
 * 8192×5464 → 1.49927), còn effect bên dưới đo lại bằng tỉ lệ PROXY đang hiển thị (1600×1067 →
 * 1.49953) — cạnh ngắn của proxy bị làm tròn về số nguyên. Đo lại trên bốn ảnh demo: khung lệch
 * 1.76e-4 (tương đối), kéo theo lệch tỉ lệ hộp tối đa 1.75e-4 tương đối (ở 5:4) và 2.08e-4 tuyệt
 * đối (ở 16:9). Không có ngưỡng thì effect ghi đè lại đúng cái hộp panel vừa đặt: thêm một bước
 * undo và thêm một lượt `/preview` cho MỖI lần bấm một chip tỉ lệ.
 *
 * VÌ SAO TƯƠNG ĐỐI: ngưỡng tuyệt đối 1e-3 của bản trước tự thắt chặt lại khi `ratioN` lớn —
 * `ratioN = target / frameAspect`, nên khoá 16:9 trên một khung dọc cho `ratioN ≈ 2.7` và ăn hết
 * 2.7 lần biên so với khoá 1:1 trên cùng tấm ảnh. Trên ảnh 3:2 thì 2.08e-4 còn cách 1e-3 gần 5
 * lần, nhưng biên đó biến mất với khung cao hơn 1:3.2 hoặc proxy có cạnh ngắn dưới ~300px (ảnh
 * panorama 5:1). Dạng tương đối thì không phụ thuộc `ratioN` nữa, và nó đúng nghĩa: "sai số
 * HÌNH DẠNG dưới 0.5%".
 *
 * 5e-3 = 0.5%: lớn hơn sai số làm tròn proxy của mọi ảnh có cạnh ngắn proxy ≥ 100px
 * (0.5/100 = 5e-3), cộng thêm phần làm tròn 1e-5 của `snap()`. Nới ngưỡng KHÔNG làm bản xuất
 * kém chính xác: `rect` gửi đi vẫn là con số panel tính từ tỉ lệ ảnh gốc, chính xác tuyệt đối;
 * ngưỡng này chỉ quyết định có SỬA LẠI nó hay không.
 */
const RATIO_EPS_REL = 5e-3;

export function ratioMatches(rect: Rect, ratioN: number): boolean {
  if (rect.h <= 0 || rect.w <= 0) return false;
  return Math.abs(rect.w / rect.h - ratioN) <= RATIO_EPS_REL * ratioN;
}

/**
 * Kéo MỘT tay nắm. `px`/`py` là vị trí cạnh đang kéo, đã quy về 0..1 toạ độ ảnh.
 *
 * Ba luật, theo đúng thứ tự này:
 *   1. Cạnh ĐỐI DIỆN đứng yên. Đó là cái neo, và là lý do hộp không bao giờ lộn ngược: bề rộng
 *      luôn đo TỪ cái neo, và bị kẹp vào `[MIN_SIDE, chỗ-còn-lại-tới-mép-ảnh]` nên không âm.
 *   2. Khoá tỉ lệ thì cạnh còn lại suy ra chứ không đọc từ con trỏ. Kéo góc → bề rộng dẫn; kéo
 *      cạnh dọc → bề rộng dẫn, chiều cao nở đều hai phía quanh tâm cũ; kéo cạnh ngang → ngược lại.
 *   3. Vượt mép ảnh thì ĐỔI CHIỀU DẪN thay vì cắt cụt một chiều — cắt cụt là làm hỏng tỉ lệ mà
 *      người dùng vừa khoá, và họ chỉ phát hiện ra ở bản xuất.
 */
export function resize(from: Rect, dx: -1 | 0 | 1, dy: -1 | 0 | 1, px: number, py: number, ratioN: number | null): Rect {
  const left = from.x;
  const right = from.x + from.w;
  const top = from.y;
  const bottom = from.y + from.h;
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;

  // Chỗ còn lại tính từ cái neo tới mép ảnh. Trục không bị kéo (`d === 0`) chỉ đổi kích thước khi
  // tỉ lệ ép, và lúc đó nó nở đều hai phía nên trần là hai lần khoảng cách tới mép gần nhất.
  const maxW = dx === 1 ? 1 - left : dx === -1 ? right : 2 * Math.min(cx, 1 - cx);
  const maxH = dy === 1 ? 1 - top : dy === -1 ? bottom : 2 * Math.min(cy, 1 - cy);

  let w = clamp(dx === 1 ? px - left : dx === -1 ? right - px : from.w, MIN_SIDE, maxW);
  let h = clamp(dy === 1 ? py - top : dy === -1 ? bottom - py : from.h, MIN_SIDE, maxH);

  if (ratioN !== null) {
    // CHIỀU CAO dẫn ở đúng một trường hợp: tay nắm cạnh trên/dưới, thứ duy nhất không đụng tới
    // bề ngang (`dx === 0`). Mọi tay nắm còn lại — bốn góc và hai cạnh dọc — đều lấy bề ngang
    // làm chuẩn, vì đó là con số người dùng đang trực tiếp kéo.
    if (dx === 0) {
      w = h * ratioN;
      if (w > maxW) {
        w = maxW;
        h = w / ratioN;
      }
    } else {
      h = w / ratioN;
      if (h > maxH) {
        h = maxH;
        w = h * ratioN;
      }
    }
    if (w > maxW) {
      w = maxW;
      h = w / ratioN;
    }
    if (w < MIN_SIDE) {
      w = MIN_SIDE;
      h = w / ratioN;
    }
    if (h < MIN_SIDE) {
      h = MIN_SIDE;
      w = h * ratioN;
    }
  }

  // Trần tuyệt đối. Với một tỉ lệ cực đoan (100:1 trên một hộp đã chạm cạnh tối thiểu) đường
  // suy tỉ lệ ở trên có thể trả về cạnh > 1; kẹp ở đây rồi mới đặt vị trí thì `x + w ≤ 1` luôn
  // đúng, và hộp cắt không bao giờ đòi engine cắt ra ngoài tấm ảnh.
  w = Math.min(w, 1);
  h = Math.min(h, 1);

  const x = dx === 1 ? left : dx === -1 ? right - w : cx - w / 2;
  const y = dy === 1 ? top : dy === -1 ? bottom - h : cy - h / 2;

  // Chốt cuối. Sau ba luật trên thì hộp đã nằm trong ảnh; hai dòng này bắt sai số làm tròn của
  // đường suy tỉ lệ, thứ đủ để `x + w` vượt 1 ở chữ số thứ mười lăm.
  return { x: clamp(x, 0, Math.max(0, 1 - w)), y: clamp(y, 0, Math.max(0, 1 - h)), w, h };
}

/** Kéo phần RUỘT: dời cả hộp, không đổi kích thước, và dừng lại ở mép ảnh. */
export function translate(from: Rect, dx: number, dy: number): Rect {
  return {
    x: clamp(from.x + dx, 0, Math.max(0, 1 - from.w)),
    y: clamp(from.y + dy, 0, Math.max(0, 1 - from.h)),
    w: from.w,
    h: from.h,
  };
}

/**
 * Hộp lớn nhất có đúng tỉ lệ `ratioN` mà vẫn nằm TRONG hộp hiện tại, cùng tâm.
 *
 * Chỉ CO chứ không nở, nên kết quả chắc chắn còn nằm trong ảnh — không phải kẹp lại lần nữa và
 * không có nguy cơ tỉ lệ bị phá ngay lúc vừa khoá.
 */
export function fitToRatio(r: Rect, ratioN: number): Rect {
  let w = r.w;
  let h = w / ratioN;
  if (h > r.h) {
    h = r.h;
    w = h * ratioN;
  }
  const x = clamp(r.x + r.w / 2 - w / 2, 0, Math.max(0, 1 - w));
  const y = clamp(r.y + r.h / 2 - h / 2, 0, Math.max(0, 1 - h));
  return { x, y, w, h };
}
