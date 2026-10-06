/**
 * NÚM ĐANG KÉO — kênh rất mỏng đưa giá trị THEO TAY vào lớp xem thử, KHÔNG qua store.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO MÀU CHỈ LÊN KHUNG LÚC NHẢ TAY, VÀ VÌ SAO KHÔNG CHỮA BẰNG CÁCH GHI STORE MỖI KHUNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `BangChonMau` và nhóm Da của `BangThuocTinhClip` giữ giá trị đang kéo trong state cục bộ
 * (`nhapNum`, `nhapDa`) và chỉ ghi vào store ở `onCommit` — đúng luật của `<Slider>` («onChange:
 * move local state here; do NOT request a preview»), và đúng vì mỗi lần ghi store là một lần con
 * dấu clip đổi, cả timeline vẽ lại, và sổ phiên ghi xuống đĩa. Nhưng lớp xem thử WebGL
 * (`VideoPlayer` → `thongSoXemThu(clip)`) đọc CLIP TRONG STORE, nên suốt cú kéo nó không biết gì:
 * Đại ca kéo «Phơi sáng» và khung xem lớn đứng im cho tới khi nhả tay.
 *
 * Chữa bằng cách ghi store mỗi khung là đổi một nợ lấy một nợ nặng hơn (đã ghi lý do ở chính hai
 * bảng ấy). Nên đây là một KÊNH RIÊNG: bảng nào có núm đang kéo thì đặt giá trị vào đây; lớp xem
 * thử đọc kênh này, ĐÈ lên clip trong store TRƯỚC khi hỏi `thongSoXemThu` — nên đường xuất, con
 * dấu, sổ phiên không nhìn thấy một byte nào của cú kéo. Nhả tay ⇒ `nhaNum()` xoá kênh cùng lúc
 * `onCommit` ghi store: hai bước ấy hội tụ về cùng một giá trị nên không có khung nào nhấp nháy.
 *
 * ── TIẾT LƯU THEO KHUNG MÀN HÌNH ─────────────────────────────────────────────────────────
 * `pointermove` bắn 120 lần/giây trên màn ProMotion; mỗi lần báo là một lượt render React của
 * `VideoPlayer` + một effect + một lượt vẽ WebGL. Giá trị được ghi NGAY (`hienTai`) nhưng người
 * nghe chỉ được gọi tối đa MỘT lần mỗi `requestAnimationFrame` — ai render sau đó đọc giá trị
 * mới nhất, các bước giữa chừng không tốn một lượt vẽ nào. `setTimeout` là đường lùi cho jsdom
 * của gate (không có rAF) — ở đó không ai vẽ, chỉ cần không ném.
 *
 * KHÔNG dùng `useState` chung hay context: hai bảng và lớp xem thử ở ba nhánh khác nhau của cây,
 * và một context bọc cả workspace chỉ để chở một con số đang kéo là bắt cả workspace render lại.
 */
import { useSyncExternalStore } from 'react';
import type { ChinhMau, MinDa } from '../engine/types';
import type { VideoSegment } from '../types';

/** Một núm đang kéo: của clip nào, nhóm nào, khoá nào, giá trị (thang của chính núm ấy). */
export type NumDangKeo =
  | { clipId: string; nhom: 'mau'; khoa: keyof ChinhMau; gia: number }
  | { clipId: string; nhom: 'da'; khoa: keyof MinDa; gia: number }
  /** Cường độ LUT — thang 0…1 như `lutCuong` của clip. */
  | { clipId: string; nhom: 'lut'; gia: number }
  /** Một núm của hiệu ứng hình mới (HM-KT-07) — thang của chính núm trong bản khai. */
  | { clipId: string; nhom: 'hieuUng'; id: string; khoa: string; gia: number };

let hienTai: NumDangKeo | null = null;
const nguoiNghe = new Set<() => void>();
let daHen = false;

function baoNguoiNghe(): void {
  if (daHen) return;
  daHen = true;
  const chay = () => {
    daHen = false;
    for (const f of nguoiNghe) f();
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(chay);
  else setTimeout(chay, 16);
}

/** Đặt (hay đổi) núm đang kéo. Gọi từ `onChange` của thanh trượt — rẻ, gọi bao nhiêu lần cũng được. */
export function keoNum(num: NumDangKeo): void {
  hienTai = num;
  baoNguoiNghe();
}

/** Nhả tay. Gọi TRƯỚC khi ghi store ở `onCommit`, để lớp xem thử đọc store ở lượt render kế. */
export function nhaNum(): void {
  if (hienTai === null) return;
  hienTai = null;
  baoNguoiNghe();
}

/** Núm đang kéo lúc này, hay `null`. Không tạo object mới — `useSyncExternalStore` so bằng `Object.is`. */
export function numDangKeo(): NumDangKeo | null {
  return hienTai;
}

function theoDoi(f: () => void): () => void {
  nguoiNghe.add(f);
  return () => {
    nguoiNghe.delete(f);
  };
}

/** Hook cho lớp xem thử: render lại khi có núm kéo (tối đa một lần mỗi khung màn hình). */
export function useNumDangKeo(): NumDangKeo | null {
  return useSyncExternalStore(theoDoi, numDangKeo, numDangKeo);
}

/**
 * Đè giá trị đang kéo lên một clip — trả về CLIP MỚI (không đụng object trong store), hay chính
 * clip ấy khi núm không thuộc về nó. Người gọi đưa kết quả vào `thongSoXemThu` như mọi khi.
 */
export function apNumDangKeo<T extends Pick<VideoSegment, 'id' | 'mau' | 'da' | 'lutId' | 'lutCuong' | 'hieuUng'>>(
  clip: T,
  num: NumDangKeo | null,
): T {
  if (!num || num.clipId !== clip.id) return clip;
  if (num.nhom === 'mau') return { ...clip, mau: { ...(clip.mau ?? {}), [num.khoa]: num.gia } };
  if (num.nhom === 'da') return { ...clip, da: { ...(clip.da ?? {}), [num.khoa]: num.gia } };
  if (num.nhom === 'hieuUng') {
    return { ...clip, hieuUng: { ...(clip.hieuUng ?? {}), [num.id]: { ...(clip.hieuUng?.[num.id] ?? {}), [num.khoa]: num.gia } } };
  }
  return { ...clip, lutCuong: num.gia };
}
