/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG GIÓNG KHI KÉO LỚP PHỦ TRÊN KHUNG XEM — hàm THUẦN (HM-FC-05)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Kéo chữ tên dâu rể / logo trên khung xem: mép trái · tâm · mép phải (và trên · giữa · dưới) của
 * HỘP BAO lớp đang kéo hít vào mép/tâm của KHUNG HÌNH và mép/tâm của các lớp khác đang hiện, mỗi trục
 * một phép riêng, ngưỡng cố định theo pixel MÀN HÌNH (cùng 8 px của nam châm timeline — một cảm giác
 * «dính» cho cả app). Trả về dịch chuyển cần cộng thêm + đường gióng để vẽ.
 *
 * Tham khảo Compositor (MIT, © 2025 Compositor contributors) — `TransformSnap.offset/shift` ở
 * LayerTransform.swift và bộ đích `alignmentSnapTargets` ở Guides.swift: mỗi trục ba ứng viên
 * (min · giữa · max), dịch NHỎ NHẤT thắng, ngang bằng thì ứng viên đến trước giữ chỗ. Viết lại theo
 * cách SKY, không chép mã. Hộp của lớp XOAY là hộp bao của bốn góc đã xoay (Compositor `snappedMove`
 * dựng từ góc; ở đây `rotatedSize` — cùng công thức `rotw()/roth()` mà exporter dùng — nên hộp hít
 * đúng là hộp file ra sẽ có).
 *
 * VÌ SAO HÍT THEO VỊ TRÍ THÔ (chưa hít) MỖI LẦN MOVE, không cộng dồn: cú kéo luôn tính lại từ con trỏ
 * thật, nên ra khỏi tầm 8 px là tự nhả — không cần «giật mạnh» để thoát (cảm giác Compositor/Figma).
 *
 * KHÔNG vào file ra: hàm chỉ đổi SỐ `positionX/Y` mà cú kéo vốn đã ghi. Đường gióng là DOM trên khung
 * xem (cùng thế giới với khung chọn), không phải nét vẽ trên canvas.
 *
 * Sống cạnh `overlayStage.ts` (không ở `core/` như đặc tả gợi ý): nó cần `rotatedSize` của hình học
 * stage, và `core/` không import từ `components/`.
 */

import { rotatedSize } from './overlayStage';

/** Tầm hít, px (hệ toạ độ stage) — cùng số `SNAP_THRESHOLD_PX` của nam châm timeline. */
export const NGUONG_GIONG_PX = 8;
/**
 * Quãng con trỏ phải đi (px) trước khi đường gióng được hít — cùng số `DRAG_THRESHOLD_PX` (3) của cú kéo
 * trên Timeline. Cú bấm để CHỌN một lớp luôn run tay 1–2 px; không có sàn này, cú bấm ấy làm lớp nhảy tới
 * 8 px sang vạch gần nhất — một cú dời người dựng không hề định làm.
 */
export const NGUONG_BAT_HIT_PX = 3;

/** Hộp một lớp trên stage: hộp CHƯA XOAY `x/y/w/h` + góc xoay quanh tâm (đúng `OverlayBox`). */
export interface HopGiongVao {
  x: number;
  y: number;
  w: number;
  h: number;
  rotationDeg?: number;
}

/** Khung hình trên stage (đúng `Rect` của overlayStage). */
export interface KhungGiong {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Một đường gióng: dọc tại `x` (từ `tu` tới `den` theo y) hoặc ngang tại `y` (theo x). */
export interface DuongGiong {
  truc: 'doc' | 'ngang';
  /** Toạ độ của đường — x với đường dọc, y với đường ngang. */
  viTri: number;
  tu: number;
  den: number;
  /** Đích là khung hình hay một lớp khác — để gate đọc, không đổi cách vẽ. */
  nguon: 'khung' | 'lop';
}

export interface KetQuaGiong {
  /** Dịch thêm (px stage) để lớp đậu đúng đường gióng. 0 khi trục ấy không hít. */
  dx: number;
  dy: number;
  duong: DuongGiong[];
}

/** Hộp bao THẲNG của một hộp đã xoay quanh tâm. */
export function hopBao(h: HopGiongVao): { minX: number; minY: number; maxX: number; maxY: number } {
  const cx = h.x + h.w / 2;
  const cy = h.y + h.h / 2;
  const s = rotatedSize(h.w, h.h, h.rotationDeg ?? 0);
  return { minX: cx - s.w / 2, minY: cy - s.h / 2, maxX: cx + s.w / 2, maxY: cy + s.h / 2 };
}

interface Dich {
  /** Toạ độ đích. */
  dich: number;
  nguon: 'khung' | 'lop';
  /** Chỉ số lớp trong `lopKhac` (−1 với khung) — để vẽ đường phủ cả hai hộp. */
  chiSo: number;
}

/** Dịch NHỎ NHẤT đưa một trong `ungVien` lên một trong `dich`, trong tầm `nguong`. */
function dichNhoNhat(ungVien: readonly number[], dich: readonly Dich[], nguong: number): { dich: number; muc: Dich } | null {
  let tot: { dich: number; muc: Dich } | null = null;
  for (const u of ungVien) {
    for (const d of dich) {
      const buoc = d.dich - u;
      if (Math.abs(buoc) > nguong) continue;
      if (tot && Math.abs(tot.dich) <= Math.abs(buoc)) continue;
      tot = { dich: buoc, muc: d };
    }
  }
  return tot;
}

/**
 * Hít lớp đang kéo. `hop` là hộp của lớp ở vị trí THÔ (đã cộng quãng con trỏ, chưa hít);
 * `lopKhac` là hộp của các lớp khác ĐANG HIỆN (không gồm lớp đang kéo). `truc` tắt từng trục (lớp
 * có đường cong x/y — hộp không đi theo `positionX/Y` nên hít trục ấy là nói dối).
 */
export function giongKhung(
  hop: HopGiongVao,
  khung: KhungGiong,
  lopKhac: readonly HopGiongVao[],
  opts: { nguong?: number; hitX?: boolean; hitY?: boolean } = {},
): KetQuaGiong {
  const nguong = opts.nguong ?? NGUONG_GIONG_PX;
  const b = hopBao(hop);
  const bao = lopKhac.map(hopBao);
  const dichX: Dich[] = [
    { dich: khung.x, nguon: 'khung', chiSo: -1 },
    { dich: khung.x + khung.width / 2, nguon: 'khung', chiSo: -1 },
    { dich: khung.x + khung.width, nguon: 'khung', chiSo: -1 },
  ];
  const dichY: Dich[] = [
    { dich: khung.y, nguon: 'khung', chiSo: -1 },
    { dich: khung.y + khung.height / 2, nguon: 'khung', chiSo: -1 },
    { dich: khung.y + khung.height, nguon: 'khung', chiSo: -1 },
  ];
  bao.forEach((o, i) => {
    dichX.push(
      { dich: o.minX, nguon: 'lop', chiSo: i },
      { dich: (o.minX + o.maxX) / 2, nguon: 'lop', chiSo: i },
      { dich: o.maxX, nguon: 'lop', chiSo: i },
    );
    dichY.push(
      { dich: o.minY, nguon: 'lop', chiSo: i },
      { dich: (o.minY + o.maxY) / 2, nguon: 'lop', chiSo: i },
      { dich: o.maxY, nguon: 'lop', chiSo: i },
    );
  });

  const hx = opts.hitX === false ? null : dichNhoNhat([b.minX, (b.minX + b.maxX) / 2, b.maxX], dichX, nguong);
  const hy = opts.hitY === false ? null : dichNhoNhat([b.minY, (b.minY + b.maxY) / 2, b.maxY], dichY, nguong);
  const dx = hx?.dich ?? 0;
  const dy = hy?.dich ?? 0;
  const duong: DuongGiong[] = [];
  /* Đường phủ: khung ⇒ suốt khung; lớp ⇒ từ hộp này tới hộp kia (sau khi đã hít), như Figma/Compositor. */
  if (hx) {
    const o = hx.muc.chiSo >= 0 ? bao[hx.muc.chiSo] : null;
    duong.push({
      truc: 'doc',
      viTri: hx.muc.dich,
      tu: o ? Math.min(o.minY, b.minY + dy) : khung.y,
      den: o ? Math.max(o.maxY, b.maxY + dy) : khung.y + khung.height,
      nguon: hx.muc.nguon,
    });
  }
  if (hy) {
    const o = hy.muc.chiSo >= 0 ? bao[hy.muc.chiSo] : null;
    duong.push({
      truc: 'ngang',
      viTri: hy.muc.dich,
      tu: o ? Math.min(o.minX, b.minX + dx) : khung.x,
      den: o ? Math.max(o.maxX, b.maxX + dx) : khung.x + khung.width,
      nguon: hy.muc.nguon,
    });
  }
  return { dx, dy, duong };
}
