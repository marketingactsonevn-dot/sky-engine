/**
 * ALBUM IN — một QUYỂN có thứ tự trang, khổ giấy và tràn lề (mục 9, phiên 3).
 *
 * ================================================================================================
 * QUYẾT ĐỊNH NỀN: DÙNG LẠI LÕI COLLAGE, TÁCH TÀI LIỆU
 * ================================================================================================
 * Một trang album KHÔNG phải một `Photo{kind:'canvas'}` trong thư viện. 30 trang là 30 tấm ảnh giả
 * trong dải phim, 30 mục trong `retouch-session.json`, và mọi bộ lọc / cull / lô xuất phải học
 * thêm một ngoại lệ. Album là một QUYỂN — có thứ tự, có khổ giấy, có tràn lề — khác nghĩa với
 * «một canvas».
 *
 * Nhưng phần HÌNH HỌC thì dùng lại NGUYÊN `lib/collage.ts` (chỉ import ĐỌC, không sửa một dòng):
 * `CollageDoc` ghi mọi toạ độ ô ở dạng CHUẨN HOÁ 0..1, nên đúng một bố cục chạy được cả ở khổ màn
 * hình lẫn khổ in 300 DPI mà không phải tính lại gì — đó chính xác là bài toán album. Kèm theo đó
 * là cả đường xuất đã nghiệm thu (`collageJobPayload` → `POST /jobs` → `retouch/collage.py`), nên
 * trang album trùng bit với chính ảnh đơn của từng ô.
 *
 * ================================================================================================
 * Ô CHỈ GIỮ `photoId` — Y HỆT `CollageTile` (câu 5 chốt 03/08)
 * ================================================================================================
 * Sửa ảnh bằng chín tab thì trang album đổi theo. Không có bản sao `params`, không có bước «đồng
 * bộ ngược», không có hai bản lệch nhau. Ảnh bị bỏ khỏi thư viện ⇒ ô coi như RỖNG (`tilePhoto()`
 * của `collage.ts` là cửa duy nhất) và app phải NÓI RA, không nổ và cũng không im.
 *
 * ================================================================================================
 * FILE NÀY LÀ HÀM THUẦN
 * ================================================================================================
 * Không đĩa, không store, không React, không `fetch` — cùng luật với `lib/buoiChup.ts`. Nhờ vậy
 * gate `scripts/retouch/check-album.ts` chạy được toàn bộ phép tính hình học mà không phải dựng
 * app, và một phép quy đổi cm→px sai lộ ra ở gate chứ không lộ ra ở nhà in.
 */

import {
  COLLAGE_MAX_SIDE,
  DEFAULT_GUTTER,
  cellRect,
  emptyTile,
  makeCollageDoc,
  tileImageRect,
  type CollageDoc,
  type CollageTile,
  type LayoutCell,
  type LayoutPreset,
  type PixelRect,
} from './collage';
import type { DesignDoc } from './design';
import { ALBUM_LAYOUTS, albumLayoutById } from './layoutCatalog';

/* ================================================================================================
 * 1. KIỂU DỮ LIỆU
 * ============================================================================================== */

/** Khổ MỘT TRANG, đơn vị cm, CHƯA kể tràn lề. */
export interface KhoTrang {
  rongCm: number;
  caoCm: number;
}

/**
 * Bảng khổ dựng sẵn — ba khổ studio ảnh cưới đặt in nhiều nhất.
 *
 * `id` ĐI VÀO FILE ĐÃ LƯU (`AlbumDoc.khoId`) nên không được đổi; thêm khổ mới thì được. Người
 * dùng gõ tay một khổ khác thì `khoId` là `null` và `kho` mới là nguồn sự thật — cùng lẽ với
 * `CollageDoc.layoutId` ↔ `cells` (khi hai bên lệch thì bản đã lưu thắng).
 */
export const KHO_DUNG_SAN: readonly { id: string; nhan: string; kho: KhoTrang }[] = [
  { id: '20x30', nhan: '20 × 30 cm', kho: { rongCm: 20, caoCm: 30 } },
  { id: '30x30', nhan: '30 × 30 cm', kho: { rongCm: 30, caoCm: 30 } },
  { id: '30x45', nhan: '30 × 45 cm', kho: { rongCm: 30, caoCm: 45 } },
];

/** MỘT TRANG. `doc` là một `CollageDoc` thật, không phải bản sao rút gọn — xem đầu file. */
export interface TrangAlbum {
  id: string;
  /**
   * Bố cục + ô + ảnh của trang. `doc.w/h` = pixel trang KỂ CẢ tràn lề (`albumPx`).
   *
   * Không phát minh hệ toạ độ thứ hai chính là chỗ được lớn nhất: `collageJobPayload` chạy
   * nguyên xi, và `gutter`/`radius`/`border` là PHẦN TRĂM nên tự lớn theo khổ in mà không ai
   * phải nhân gì.
   */
  doc: CollageDoc;
  /** Chữ/logo của riêng trang — đợt sau; khai sẵn để cửa đọc file không phải nâng version. */
  design?: DesignDoc | null;
  ghiChu?: string;
}

export interface AlbumDoc {
  format: 'sky-album';
  version: 1;
  id: string;
  ten: string;
  /** Nhãn buổi chụp (`BuoiChup.id`). `null` hợp lệ — album không thuộc buổi nào. */
  buoiId: string | null;
  kho: KhoTrang;
  /** `id` trong `KHO_DUNG_SAN`, hoặc `null` khi người dùng gõ khổ tay. */
  khoId: string | null;
  /** Một `TrangAlbum` phủ HAI trang liền (trải giữa quyển). */
  traiHaiTrang: boolean;
  /** Hằng, ghi ra file để file tự giải thích mình. */
  dpi: 300;
  /** Tràn lề — VÀO pixel trang. Mặc định 3 mm. */
  tranLeMm: number;
  /** Lề an toàn — CHỈ vẽ đường hướng dẫn trên màn hình, không cắt gì, không vào file xuất. */
  leAnToanMm: number;
  trang: TrangAlbum[];
  taoLuc: number;
  suaLuc: number;
}

export const DPI_ALBUM = 300 as const;
export const TRAN_LE_MM_MAC_DINH = 3;
export const LE_AN_TOAN_MM_MAC_DINH = 8;

/** Ô tối đa một trang — bằng số ô của mẫu lớn nhất trong `ALBUM_LAYOUTS`. */
export const O_TOI_DA_MOI_TRANG = ALBUM_LAYOUTS.reduce((n, l) => Math.max(n, l.count), 1);

/* ================================================================================================
 * 2. QUY ĐỔI CM → PIXEL — MỘT CHỖ DUY NHẤT
 * ============================================================================================== */

const CM_MOI_INCH = 2.54;

/**
 * Khổ PIXEL của một trang: cm + tràn lề + DPI.
 *
 * MỘT chỗ duy nhất quy đổi trong cả app, và đó không phải sở thích: khổ này quyết định (1) khổ
 * canvas gửi engine, (2) khổ lớp design nếu có, (3) `resolution` của trang PDF. Ba chỗ tự tính
 * lấy là ba chỗ để lệch nhau một pixel — mà `design.load_layer` bên engine TỪ CHỐI khi tỉ lệ
 * khung lệch quá 0,5%, tức lệch là hỏng giữa lô chứ không phải hơi mờ.
 *
 * TRÀN LỀ cộng vào CẢ HAI chiều, mỗi chiều hai mép: `+2 × tranLeMm`. Trải hai trang thì bề rộng
 * nhân đôi TRƯỚC khi cộng tràn lề — nếp gấp giữa quyển không có mép giấy nên không có tràn lề.
 *
 * Số đối chiếu (hồ sơ rủi ro §3, 23/08): 20×30 + 3 mm ⇒ 2433×3614 · 30×45 + 3 mm ⇒ 3614×5386 ·
 * 20×30 trải hai trang ⇒ 4795×3614. Gate `check:album` so đúng ba con số này.
 *
 * KẸP `COLLAGE_MAX_SIDE`: đó là trần `_jobs_post` của engine kiểm (16..16384). Khổ A0 mới chạm
 * tới, nhưng một ô «rộng cm» gõ nhầm thành 300 thì phải bị chặn ở đây chứ không phải bằng một
 * lỗi 400 sau khi người dùng đã bấm Xuất.
 */
export function albumPx(
  kho: KhoTrang,
  trai: boolean,
  tranLeMm: number,
  dpi: number = DPI_ALBUM,
): { w: number; h: number } {
  const bleedCm = (Math.max(0, tranLeMm) * 2) / 10;
  const rong = Math.max(0.1, kho.rongCm) * (trai ? 2 : 1) + bleedCm;
  const cao = Math.max(0.1, kho.caoCm) + bleedCm;
  const px = (cm: number) => Math.min(COLLAGE_MAX_SIDE, Math.max(16, Math.round((cm / CM_MOI_INCH) * dpi)));
  return { w: px(rong), h: px(cao) };
}

/** Khổ TRANG THÀNH PHẨM tính bằng mm — con số đi vào `POST /album/pdf` và vào lời hứa với nhà in. */
export function albumMm(kho: KhoTrang, trai: boolean, tranLeMm: number): { w: number; h: number } {
  const bleed = Math.max(0, tranLeMm) * 2;
  return {
    w: Math.max(1, kho.rongCm) * (trai ? 2 : 1) * 10 + bleed,
    h: Math.max(1, kho.caoCm) * 10 + bleed,
  };
}

/** Tràn lề quy ra PHẦN TRĂM cạnh — để vẽ đường hướng dẫn trên màn hình mà không cần biết px. */
export function vienPhanTram(
  kho: KhoTrang,
  trai: boolean,
  mm: number,
): { x: number; y: number } {
  const rongMm = Math.max(1, kho.rongCm) * (trai ? 2 : 1) * 10;
  const caoMm = Math.max(1, kho.caoCm) * 10;
  const tongRong = rongMm + Math.max(0, mm) * 2;
  const tongCao = caoMm + Math.max(0, mm) * 2;
  return { x: Math.max(0, mm) / tongRong, y: Math.max(0, mm) / tongCao };
}

/* ================================================================================================
 * 3. ID
 * ============================================================================================== */

/** Cùng khuôn `taoIdBuoi()` — thời điểm base36 + đuôi ngẫu nhiên, không bao giờ là đường dẫn. */
export function taoIdAlbum(): string {
  return `al_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function taoIdTrang(): string {
  return `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/* ================================================================================================
 * 4. RẢI ẢNH VÀO TRANG
 * ============================================================================================== */

/** Một ảnh ứng viên, dưới góc nhìn của thuật toán rải — chỉ cần khoá và hình dáng. */
export interface AnhVao {
  photoId: string;
  /** Khổ THẬT của file (px). Thiếu ⇒ coi như vuông: không đoán bừa hướng ảnh. */
  w?: number | null;
  h?: number | null;
  /**
   * Hộp bao CỤM MẶT đã đo (0..1 trên ảnh nguồn), nếu có.
   *
   * Có mặt ⇒ thuật toán chọn bố cục CÂN CẢ phần mặt bị cắt, không chỉ cân hướng ảnh. Vắng ⇒ chỉ
   * cân hướng, y như trước — nên chưa quét mặt vẫn dựng được quyển (một tính năng chết vì thiếu
   * bước đắt là một tính năng hỏng).
   */
  mat?: HopMat | null;
}

/**
 * Chia N ảnh thành P trang, mỗi trang 1..`O_TOI_DA_MOI_TRANG` ô, GIỮ NGUYÊN THỨ TỰ ảnh.
 *
 * VÌ SAO GIỮ THỨ TỰ chứ không gom ảnh cùng hướng vào một trang: một album cưới kể một câu chuyện
 * theo thời gian (chuẩn bị → lễ → tiệc). Sắp lại theo hướng ảnh cho «đẹp bố cục» là phá mất trình
 * tự — thứ duy nhất người xem album thật sự đọc. Hướng ảnh chỉ được quyền chọn BỐ CỤC của trang
 * và chọn Ô nào trong trang, không được quyền đổi trang.
 *
 * Trả `null` kèm lý do khi không chia được, chứ không tự sửa số trang: đó là quyết định của người
 * dùng và hộp thoại phải nói ra («12 ảnh không xếp được vào 2 trang — mỗi trang tối đa 4 ô»).
 */
export function chiaTrang(
  soAnh: number,
  soTrang: number,
  oToiDa: number = O_TOI_DA_MOI_TRANG,
): number[] | null {
  if (soAnh <= 0 || soTrang <= 0) return null;
  if (soTrang > soAnh) return null;
  if (soAnh > soTrang * oToiDa) return null;
  const co_ban = Math.floor(soAnh / soTrang);
  const du = soAnh - co_ban * soTrang;
  // Phần dư rải vào những trang ĐẦU: album mở ra thì trang đầu là trang người ta nhìn kỹ nhất,
  // và một trang 4 ô ở đầu rồi thưa dần về cuối đọc tự nhiên hơn là ngược lại.
  return Array.from({ length: soTrang }, (_, i) => co_ban + (i < du ? 1 : 0));
}

/** Số trang GỢI Ý cho N ảnh — khoảng 3 ảnh một trang, tối thiểu 1. */
export function soTrangGoiY(soAnh: number, oMoiTrang = 3): number {
  if (soAnh <= 0) return 1;
  return Math.max(1, Math.ceil(soAnh / Math.max(1, oMoiTrang)));
}

/** Tỉ lệ w/h của một ảnh; thiếu số đo ⇒ 1 (vuông) — xem `AnhVao`. */
function tiLeAnh(a: AnhVao): number {
  const w = a.w ?? 0;
  const h = a.h ?? 0;
  return w > 0 && h > 0 ? w / h : 1;
}

/** Tỉ lệ w/h của một Ô trên trang khổ `pageW×pageH`. */
export function tiLeO(cell: LayoutCell, pageW: number, pageH: number): number {
  const w = cell.w * pageW;
  const h = cell.h * pageH;
  return h > 0 ? w / h : 1;
}

/**
 * «Lệch hướng» giữa một ảnh và một ô — 0 là khớp hoàn hảo, càng lớn càng phải cắt nhiều.
 *
 * Đo bằng |ln(tỉ lệ ảnh) − ln(tỉ lệ ô)| chứ không bằng hiệu số: tỉ lệ là một đại lượng NHÂN, nên
 * 2:1 lệch khỏi 1:1 đúng bằng 1:2 lệch khỏi 1:1 — với hiệu số thường thì hai ca ấy ra 1,0 và 0,5,
 * tức thuật toán sẽ thiên vị ảnh ngang một cách vô cớ.
 */
export function lechHuong(anh: AnhVao, cell: LayoutCell, pageW: number, pageH: number): number {
  return Math.abs(Math.log(tiLeAnh(anh)) - Math.log(tiLeO(cell, pageW, pageH)));
}

/**
 * TRỌNG SỐ PHẦN MẶT BỊ CẮT trong điểm chọn ô — 4.
 *
 * ĐO ĐƯỢC 23/08 trên 12 ảnh Demo thật (nghiệm thu mũi B): 12 ảnh cưới đều là ảnh NGANG-sau-EXIF
 * tỉ lệ 0,667 trên trang dọc 30×45. Điểm chỉ-theo-hướng cho hai mẫu 2 ô gần như HOÀ — `alb-2v`
 * (hai ô dọc) 1,376 so với `alb-2h` (hai ô ngang) 1,398 — nên máy chọn `alb-2v` cho cả sáu trang,
 * và một tấm cận cảnh có khuôn mặt rộng 67% khung bị cắt mất 25,3%. Về mặt hình học đó là mức tối
 * thiểu KHÔNG tránh được **của ô đó**; chỗ sai nằm ở việc CHỌN ô, không ở phép canh.
 *
 * Nên phần mặt bị cắt phải vào thẳng điểm chọn. 4 là mức làm cho «mất 25% khuôn mặt» (+1,0) áp
 * đảo khoảng cách hướng 0,022 giữa hai mẫu hoà nhau, mà vẫn không lớn tới mức một ô cắt 2% mặt
 * lật ngược một mẫu khớp hướng hơn hẳn. Đổi con số này thì phải chạy lại phép nghiệm thu 12 ảnh.
 */
export const TRONG_SO_CAT_MAT = 4;

/**
 * ĐIỂM của một cặp (ảnh, ô) — càng nhỏ càng hợp. Lệch hướng + phần mặt bị cắt.
 *
 * Phần mặt bị cắt đo trên ĐÚNG hình học sẽ dán (`cellRect` + `offsetCanhMat` + `tileImageRect`),
 * không trên một phép ước lượng riêng: một điểm chấm bằng công thức khác với công thức vẽ là một
 * điểm chấm cho một bố cục khác.
 */
export function diemO(anh: AnhVao, cell: LayoutCell, pageW: number, pageH: number): number {
  const huong = lechHuong(anh, cell, pageW, pageH);
  if (!anh.mat || !anh.w || !anh.h) return huong;
  const box = cellRect(cell, pageW, pageH, DEFAULT_GUTTER);
  const tile: CollageTile = { ...emptyTile(), photoId: anh.photoId };
  const off = offsetCanhMat(tile, box, anh.w, anh.h, anh.mat);
  const cat = tiLeMatBiCat({ ...tile, offset: off }, box, anh.w, anh.h, anh.mat);
  return huong + cat * TRONG_SO_CAT_MAT;
}

/**
 * Xếp k ảnh vào k ô sao cho TỔNG lệch hướng nhỏ nhất — ảnh dọc vào ô dọc, ảnh ngang vào ô ngang.
 *
 * DUYỆT ĐỦ MỌI HOÁN VỊ, không tham lam: k ≤ `O_TOI_DA_MOI_TRANG` (4–6) nên 6! = 720 phép, chạy
 * trong micro-giây. Tham lam thì rẻ hơn nhưng sai được ở đúng ca hay gặp nhất — hai ảnh dọc và
 * hai ô, một ô dọc hẹp một ô gần vuông: tham lam chiếm mất ô dọc cho ảnh «dọc vừa» rồi ép ảnh
 * «dọc gắt» vào ô vuông.
 *
 * Trả về mảng chỉ số ảnh theo THỨ TỰ Ô: `ketQua[i]` = chỉ số trong `anh` của ảnh đặt vào ô i.
 */
export function xepAnhVaoO(
  anh: readonly AnhVao[],
  cells: readonly LayoutCell[],
  pageW: number,
  pageH: number,
): number[] {
  const k = Math.min(anh.length, cells.length);
  const idx = Array.from({ length: k }, (_, i) => i);
  if (k <= 1) return idx;

  let totNhat: number[] = idx;
  let diemTotNhat = Number.POSITIVE_INFINITY;

  const dangDung: number[] = [];
  const daDung = new Array<boolean>(k).fill(false);

  const duyet = (o: number, diem: number): void => {
    if (diem >= diemTotNhat) return; // nhánh đã tệ hơn bản tốt nhất — cắt sớm
    if (o === k) {
      diemTotNhat = diem;
      totNhat = dangDung.slice();
      return;
    }
    for (let a = 0; a < k; a += 1) {
      if (daDung[a]) continue;
      daDung[a] = true;
      dangDung.push(a);
      duyet(o + 1, diem + diemO(anh[a]!, cells[o]!, pageW, pageH));
      dangDung.pop();
      daDung[a] = false;
    }
  };
  duyet(0, 0);
  return totNhat;
}

/**
 * Bố cục HỢP NHẤT cho một nhóm ảnh: mẫu `count === k` có tổng lệch hướng nhỏ nhất.
 *
 * Không có mẫu nào đúng k ô ⇒ trả mẫu có số ô GẦN NHẤT và ≥ k (thừa ô thì để rỗng, người dùng
 * kéo thêm ảnh vào sau); không có cả cái đó thì mẫu đầu tiên. Không bao giờ trả `undefined` —
 * cùng luật với `layoutById` của `layoutCatalog.ts`.
 */
export function chonBoCuc(
  anh: readonly AnhVao[],
  pageW: number,
  pageH: number,
  kho: readonly LayoutPreset[] = ALBUM_LAYOUTS,
): LayoutPreset {
  const k = Math.max(1, anh.length);
  const dungSo = kho.filter((l) => l.count === k);
  const ungVien = dungSo.length ? dungSo : kho.filter((l) => l.count >= k);
  if (!ungVien.length) return kho[0] ?? albumLayoutById('');

  let tot = ungVien[0]!;
  let diemTot = Number.POSITIVE_INFINITY;
  for (const l of ungVien) {
    const xep = xepAnhVaoO(anh, l.cells, pageW, pageH);
    let diem = 0;
    for (let i = 0; i < xep.length; i += 1) diem += diemO(anh[xep[i]!]!, l.cells[i]!, pageW, pageH);
    // Ô thừa bị phạt nhẹ: giữa hai mẫu khớp bằng nhau thì mẫu vừa khít thắng.
    diem += (l.count - k) * 0.35;
    if (diem < diemTot) {
      diemTot = diem;
      tot = l;
    }
  }
  return tot;
}

/* ================================================================================================
 * 5. CANH MẶT TRONG Ô
 * ============================================================================================== */

/** Hộp bao khuôn mặt trên ảnh NGUỒN, toạ độ chuẩn hoá 0..1 (khuôn `LandmarkFace.bbox` đã có). */
export interface HopMat {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Gộp nhiều khuôn mặt thành MỘT hộp bao — album canh theo «cụm người», không theo một cái đầu.
 *
 * Ảnh cưới hầu như luôn có hai mặt (cô dâu + chú rể) và đôi khi cả nhà; canh vào mặt đầu tiên là
 * đẩy người còn lại ra khỏi khung. Rỗng ⇒ `null` (không có mặt thì không canh gì cả).
 */
export function gopHopMat(mat: readonly HopMat[]): HopMat | null {
  if (!mat.length) return null;
  let x0 = 1;
  let y0 = 1;
  let x1 = 0;
  let y1 = 0;
  for (const m of mat) {
    x0 = Math.min(x0, m.x0);
    y0 = Math.min(y0, m.y0);
    x1 = Math.max(x1, m.x1);
    y1 = Math.max(y1, m.y1);
  }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  return { x0, y0, x1, y1 };
}

/**
 * ĐÍCH DỌC CỦA TÂM MẶT trong ô — 0,42 chứ không phải 0,5.
 *
 * Quy ước bố cục chân dung: mắt nằm hơi trên đường giữa khung, phần dưới để cho thân người. Canh
 * đúng 0,5 làm ảnh chân dung trông như bị tụt xuống. Số này chỉ là ĐÍCH; phép kẹp bên dưới vẫn
 * là thứ quyết định cuối cùng, nên nó không bao giờ tạo ra một dải trống.
 */
const DICH_DOC = 0.42;

/** Lề tối thiểu quanh khuôn mặt, tính theo % cạnh ô — dưới mức này coi là «cắt cụt mặt». */
export const LE_MAT_TOI_THIEU = 0.02;

/**
 * OFFSET CANH MẶT cho một ô — trả về `{x,y}` theo đúng đơn vị của `CollageTile.offset`
 * (phần trăm hộp ô, −1..1, `{0,0}` là canh giữa).
 *
 * BA BƯỚC, theo đúng thứ tự đó:
 *   1. **Đặt đích** — kéo tâm cụm mặt về `(0.5, DICH_DOC)` của ô.
 *   2. **Sửa cho không cắt cụt** — nếu hộp mặt vẫn thò ra ngoài mép ô (mặt quá to so với ô, hay
 *      bước 1 đã kéo lệch), dịch thêm ĐÚNG phần thiếu cộng một lề `LE_MAT_TOI_THIEU`. Đây là
 *      phép nghiệm thu Đại ca đặt («đo bbox, mặt không bị cắt cụt») nên nó phải là một bước
 *      riêng chứ không phải hệ quả may mắn của bước 1.
 *   3. **Kẹp trong biên phủ** — ảnh `cover` không được để hở một dải trắng ở mép ô. Bước này
 *      LUÔN đứng cuối và LUÔN thắng: thà mặt lệch một chút còn hơn trang in có một vệt trắng.
 *
 * `fit: 'contain'` trả `{0,0}`: `tileImageRect` CỐ Ý bỏ qua offset/zoom ở chế độ đó (xem
 * docstring bên `collage.ts`), nên trả số khác là ghi vào tài liệu một con số không ai đọc.
 */
export function offsetCanhMat(
  tile: CollageTile,
  box: PixelRect,
  srcW: number | null,
  srcH: number | null,
  mat: HopMat | null,
): { x: number; y: number } {
  if (!mat || !srcW || !srcH || tile.fit === 'contain') return { x: 0, y: 0 };

  // Khung ảnh khi CHƯA dịch — mọi phép dưới đây đo trên chính khung này.
  const goc = tileImageRect({ ...tile, offset: { x: 0, y: 0 } }, box, srcW, srcH);
  if (!(goc.w > 0) || !(goc.h > 0)) return { x: 0, y: 0 };

  // Biên dịch chuyển tối đa để ảnh vẫn phủ kín ô (đơn vị: % hộp ô, cùng đơn vị `offset`).
  const bienX = Math.max(0, (goc.w - box.w) / 2) / box.w;
  const bienY = Math.max(0, (goc.h - box.h) / 2) / box.h;
  if (bienX <= 0 && bienY <= 0) return { x: 0, y: 0 }; // ảnh vừa khít: không còn chỗ để dịch

  const tamX = (mat.x0 + mat.x1) / 2;
  const tamY = (mat.y0 + mat.y1) / 2;

  // Bước 1 — đích.
  let ox = (goc.w * (0.5 - tamX)) / box.w;
  let oy = (goc.h * (DICH_DOC - tamY)) / box.h;

  // Bước 2 — sửa cho không cắt cụt. Toạ độ hộp mặt trong hệ HỘP Ô sau khi đã dịch `ox/oy`.
  const sua = (o: number, canh0: number, canh1: number, veCanh: number): number => {
    const le = veCanh * LE_MAT_TOI_THIEU;
    const t0 = canh0 + o * veCanh;
    const t1 = canh1 + o * veCanh;
    if (t1 - t0 >= veCanh - 2 * le) {
      /* MẶT TO HƠN Ô — cắt là điều không tránh được, nhưng «không tránh được» KHÔNG có nghĩa là
         «để yên». Mất ít nhất khi mặt nằm CHÍNH GIỮA ô: lệch khỏi giữa bao nhiêu thì mất thêm
         bấy nhiêu ở một phía mà không lấy lại được gì ở phía kia. Đích 0,42 của bước 1 là quy
         ước bố cục cho ca mặt LỌT; ở ca này nó chỉ làm mất thêm pixel — đo 23/08 trên tấm cận
         cảnh của bộ Demo (khuôn mặt rộng 67% khung): giữ 0,42 mất 19,0%, canh giữa mất 8,2%. */
      return o + (veCanh / 2 - (t0 + t1) / 2) / veCanh;
    }
    if (t0 < le) return o + (le - t0) / veCanh;
    if (t1 > veCanh - le) return o - (t1 - (veCanh - le)) / veCanh;
    return o;
  };
  ox = sua(ox, goc.x + mat.x0 * goc.w, goc.x + mat.x1 * goc.w, box.w);
  oy = sua(oy, goc.y + mat.y0 * goc.h, goc.y + mat.y1 * goc.h, box.h);

  // Bước 3 — kẹp trong biên phủ. Luôn cuối cùng.
  return {
    x: Math.max(-bienX, Math.min(bienX, ox)),
    y: Math.max(-bienY, Math.min(bienY, oy)),
  };
}

/**
 * MẶT CÓ BỊ CẮT CỤT KHÔNG — dùng cho phép nghiệm thu và cho chip cảnh báo trên trang.
 *
 * Trả phần TRĂM diện tích hộp mặt bị rơi ra ngoài ô (0 = trọn vẹn). Đây là con số gate đo, nên nó
 * phải tính trên ĐÚNG hình học mà engine sẽ dán (`cellRect` + `tileImageRect`), không phải trên
 * một phép ước lượng riêng.
 */
export function tiLeMatBiCat(
  tile: CollageTile,
  box: PixelRect,
  srcW: number | null,
  srcH: number | null,
  mat: HopMat | null,
): number {
  if (!mat || !srcW || !srcH) return 0;
  const img = tileImageRect(tile, box, srcW, srcH);
  if (!(img.w > 0) || !(img.h > 0)) return 0;
  const x0 = img.x + mat.x0 * img.w;
  const x1 = img.x + mat.x1 * img.w;
  const y0 = img.y + mat.y0 * img.h;
  const y1 = img.y + mat.y1 * img.h;
  const dt = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  if (dt <= 0) return 0;
  const gx = Math.max(0, Math.min(x1, box.w) - Math.max(x0, 0));
  const gy = Math.max(0, Math.min(y1, box.h) - Math.max(y0, 0));
  return Math.max(0, Math.min(1, 1 - (gx * gy) / dt));
}

/* ================================================================================================
 * 6. DỰNG ALBUM
 * ============================================================================================== */

export interface TuyChonDungAlbum {
  ten: string;
  buoiId: string | null;
  kho: KhoTrang;
  khoId: string | null;
  traiHaiTrang: boolean;
  tranLeMm?: number;
  leAnToanMm?: number;
  /** Số trang mong muốn. Không hợp lệ ⇒ `dungAlbum` trả `null` kèm `chiaTrang` là lý do. */
  soTrang: number;
  anh: readonly AnhVao[];
  /** Hộp mặt đã đo (nếu có) theo `photoId` — vắng là chưa quét, KHÔNG phải «ảnh không có mặt». */
  mat?: Readonly<Record<string, HopMat | null | undefined>>;
}

/**
 * Dựng một `AlbumDoc` hoàn chỉnh: chia trang → chọn bố cục từng trang → xếp ảnh vào ô → canh mặt.
 *
 * Trả `null` khi không chia trang được — người gọi hiện lý do bằng `chiaTrang` (hộp thoại đã kiểm
 * trước khi bật nút, đây là lưới đỡ thứ hai).
 */
export function dungAlbum(opt: TuyChonDungAlbum): AlbumDoc | null {
  const phan = chiaTrang(opt.anh.length, opt.soTrang);
  if (!phan) return null;

  const tranLeMm = opt.tranLeMm ?? TRAN_LE_MM_MAC_DINH;
  const { w, h } = albumPx(opt.kho, opt.traiHaiTrang, tranLeMm);
  const luc = Date.now();

  const trang: TrangAlbum[] = [];
  let cursor = 0;
  for (const soO of phan) {
    const nhom = opt.anh.slice(cursor, cursor + soO);
    cursor += soO;
    trang.push(dungTrang(nhom, w, h, opt.mat));
  }

  return {
    format: 'sky-album',
    version: 1,
    id: taoIdAlbum(),
    ten: opt.ten.trim() || 'Album',
    buoiId: opt.buoiId,
    kho: { rongCm: opt.kho.rongCm, caoCm: opt.kho.caoCm },
    khoId: opt.khoId,
    traiHaiTrang: opt.traiHaiTrang,
    dpi: DPI_ALBUM,
    tranLeMm,
    leAnToanMm: opt.leAnToanMm ?? LE_AN_TOAN_MM_MAC_DINH,
    trang,
    taoLuc: luc,
    suaLuc: luc,
  };
}

/** Dựng MỘT trang từ một nhóm ảnh. Nhóm rỗng ⇒ trang một ô trống (người dùng kéo ảnh vào sau). */
export function dungTrang(
  nhom: readonly AnhVao[],
  pageW: number,
  pageH: number,
  mat?: Readonly<Record<string, HopMat | null | undefined>>,
): TrangAlbum {
  /* GẮN HỘP MẶT VÀO ẢNH TRƯỚC KHI CHỌN BỐ CỤC — không phải sau. Bố cục quyết định ô nào rộng ô
     nào hẹp, mà chính bề rộng ô mới quyết định khuôn mặt có lọt hay không; chọn bố cục xong rồi
     mới canh mặt là canh trong một cái ô đã sai từ đầu (đo 23/08, xem `TRONG_SO_CAT_MAT`). */
  const coMat: AnhVao[] = mat
    ? nhom.map((a) => ({ ...a, mat: a.mat ?? mat[a.photoId] ?? null }))
    : [...nhom];
  const bc = chonBoCuc(coMat.length ? coMat : [{ photoId: '' }], pageW, pageH);
  const xep = xepAnhVaoO(coMat, bc.cells, pageW, pageH);

  const ids: (string | null)[] = bc.cells.map(() => null);
  for (let i = 0; i < xep.length; i += 1) ids[i] = coMat[xep[i]!]?.photoId ?? null;

  const doc = makeCollageDoc(bc, { w: pageW, h: pageH }, []);
  doc.gutter = DEFAULT_GUTTER;
  doc.tiles = bc.cells.map((_, i) => ({ ...emptyTile(), photoId: ids[i] }));

  const trang: TrangAlbum = { id: taoIdTrang(), doc };
  if (mat) canhMatCaTrang(trang, coMat, mat);
  return trang;
}

/**
 * CANH MẶT LẠI CHO MỘT VÀI Ô — trả BẢN MỚI, dùng ngay sau một cú kéo-thả.
 *
 * VÌ SAO CÓ HÀM NÀY THAY VÌ GỌI `canhMatCaTrang` HAI LẦN: một cú kéo là MỘT bước undo (luật
 * RT-06). Hoán vị ảnh rồi canh mặt bằng hai lượt `capNhat` là người dùng bấm ⌘Z một lần chỉ gỡ
 * được nửa việc — ảnh về chỗ cũ nhưng khung hình thì không, và đó là một trạng thái chưa từng
 * tồn tại trước đó.
 *
 * `kho` là hàm tra khổ file gốc (store gộp `/render-size` với `photo.meta`); trả `null` ⇒ ô đó
 * giữ nguyên offset, không đoán bừa.
 */
export function canhMatCacO(
  a: AlbumDoc,
  vi: readonly ViTriO[],
  kho: (photoId: string) => { w: number; h: number } | null,
  mat: Readonly<Record<string, HopMat | null | undefined>>,
): AlbumDoc {
  if (!vi.length) return a;
  const trang = a.trang.map((t) => ({ ...t, doc: { ...t.doc, tiles: t.doc.tiles.slice() } }));
  let doi = false;
  for (const v of vi) {
    const t = trang[v.trangIdx];
    const cell = t?.doc.cells[v.oIdx];
    const tile = t?.doc.tiles[v.oIdx];
    if (!t || !cell || !tile || !tile.photoId) continue;
    const k = kho(tile.photoId);
    const box = cellRect(cell, t.doc.w, t.doc.h, t.doc.gutter);
    const off = offsetCanhMat(tile, box, k?.w ?? null, k?.h ?? null, mat[tile.photoId] ?? null);
    t.doc.tiles[v.oIdx] = { ...tile, offset: off, autoCentered: true };
    doi = true;
  }
  return doi ? { ...a, trang, suaLuc: Date.now() } : a;
}

/** Áp `offsetCanhMat` cho MỌI ô của một trang. Sửa TẠI CHỖ — người gọi vừa dựng trang xong. */
export function canhMatCaTrang(
  trang: TrangAlbum,
  nguon: readonly AnhVao[],
  mat: Readonly<Record<string, HopMat | null | undefined>>,
): void {
  const doc = trang.doc;
  const kho = new Map(nguon.map((a) => [a.photoId, a] as const));
  for (let i = 0; i < doc.tiles.length; i += 1) {
    const tile = doc.tiles[i];
    const cell = doc.cells[i];
    if (!tile?.photoId || !cell) continue;
    const a = kho.get(tile.photoId);
    const box = cellRect(cell, doc.w, doc.h, doc.gutter);
    const off = offsetCanhMat(tile, box, a?.w ?? null, a?.h ?? null, mat[tile.photoId] ?? null);
    doc.tiles[i] = { ...tile, offset: off, autoCentered: true };
  }
}

/* ================================================================================================
 * 7. SỬA ALBUM — mọi hàm TRẢ VỀ BẢN MỚI (store ghi bằng phép gán, một bước undo mỗi lần)
 * ============================================================================================== */

function chamAlbum(a: AlbumDoc, trang: TrangAlbum[]): AlbumDoc {
  return { ...a, trang, suaLuc: Date.now() };
}

/** Vị trí một ô trong quyển: trang thứ mấy, ô thứ mấy. */
export interface ViTriO {
  trangIdx: number;
  oIdx: number;
}

/**
 * ĐỔI CHỖ ẢNH GIỮA HAI Ô — hoán vị `photoId`, và CHỈ `photoId`.
 *
 * `offset`/`zoom` KHÔNG đi theo ảnh: chúng là cách một ảnh CỤ THỂ ngồi trong một Ô CỤ THỂ (canh
 * mặt tính theo hộp ô đó). Mang chúng sang ô khác khổ khác là ảnh trôi lệch ngay khi thả — bẫy
 * đã ghi ở `tileImageRect`. Hai ô về mặc định `{0,0}/1`, người gọi canh mặt lại nếu muốn.
 */
export function doiChoAnh(a: AlbumDoc, p: ViTriO, q: ViTriO): AlbumDoc {
  const t1 = a.trang[p.trangIdx];
  const t2 = a.trang[q.trangIdx];
  if (!t1 || !t2) return a;
  const o1 = t1.doc.tiles[p.oIdx];
  const o2 = t2.doc.tiles[q.oIdx];
  if (!o1 || !o2) return a;
  if (p.trangIdx === q.trangIdx && p.oIdx === q.oIdx) return a;

  const trang = a.trang.map((t) => ({ ...t, doc: { ...t.doc, tiles: t.doc.tiles.slice() } }));
  const A = trang[p.trangIdx]!.doc.tiles;
  const B = trang[q.trangIdx]!.doc.tiles;
  A[p.oIdx] = { ...emptyTile(), photoId: o2.photoId };
  B[q.oIdx] = { ...emptyTile(), photoId: o1.photoId };
  return chamAlbum(a, trang);
}

/** Đặt một ảnh vào một ô (kéo từ khay ảnh vào, hoặc chọn ảnh cho ô rỗng). */
export function datAnhVaoO(a: AlbumDoc, v: ViTriO, photoId: string | null): AlbumDoc {
  const t = a.trang[v.trangIdx];
  if (!t || !t.doc.tiles[v.oIdx]) return a;
  const trang = a.trang.slice();
  const tiles = t.doc.tiles.slice();
  tiles[v.oIdx] = { ...emptyTile(), photoId };
  trang[v.trangIdx] = { ...t, doc: { ...t.doc, tiles } };
  return chamAlbum(a, trang);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ẢNH TRONG Ô: DỜI · PHÓNG · KHUNG HÌNH (07/09)
   ══════════════════════════════════════════════════════════════════════════════════════════
   `CollageTile` mang `fit`/`zoom`/`offset` từ 23/08 và `tileImageRect` vẽ đúng theo ba số ấy —
   nhưng cho tới 07/09 KHÔNG một nút hay cử chỉ nào đặt được chúng: ba trường sống mà chết
   (đúng ca «viết xong quên nối», sổ 30/08). Boss bắt được đúng chỗ ấy: «đang không phóng to,
   thu nhỏ hay di chuyển được các ảnh được thả vào layout của album».

   Bốn hàm dưới đây là TOÀN BỘ cửa sửa ba trường đó. Chúng thuần, kẹp biên tại chỗ, và mọi
   đường UI (kéo trong ô, lăn chuột, thanh trượt, nút Reset) đều phải đi qua đây — không đường
   nào được tự nhân chia `offset` lấy, vì kẹp biên sai một lần là ảnh hở khung mà không ai biết
   tại sao.  */

/** Mức phóng cho phép trong một ô. Trên 4× thì ảnh proxy đã vỡ hạt, phóng thêm là phóng nhiễu. */
export const PHONG_O_MIN = 1;
export const PHONG_O_MAX = 4;

/**
 * Biên dịch chuyển tối đa của ảnh trong ô, đơn vị % hộp ô — CÙNG đơn vị `tile.offset`.
 *
 * Cùng phép tính bước 3 của `offsetCanhMat`, tách ra thành hàm riêng vì nay có đường thứ hai
 * (người dùng tự kéo) cần đúng biên ấy. Hai đường lệch biên nhau là ảnh canh mặt thì kín mà ảnh
 * kéo tay thì hở — cùng một quyển, hai luật.
 */
export function bienDichO(
  tile: CollageTile,
  box: PixelRect,
  srcW: number | null,
  srcH: number | null,
): { x: number; y: number } {
  if (tile.fit === 'contain' || !(box.w > 0) || !(box.h > 0)) return { x: 0, y: 0 };
  const goc = tileImageRect({ ...tile, offset: { x: 0, y: 0 } }, box, srcW, srcH);
  return {
    x: Math.max(0, (goc.w - box.w) / 2) / box.w,
    y: Math.max(0, (goc.h - box.h) / 2) / box.h,
  };
}

/** Sửa MỘT ô của một trang bằng một hàm thuần; trả chính `a` nếu ô không tồn tại hoặc không đổi. */
function suaO(a: AlbumDoc, v: ViTriO, f: (t: CollageTile) => CollageTile): AlbumDoc {
  const t = a.trang[v.trangIdx];
  const o = t?.doc.tiles[v.oIdx];
  if (!t || !o) return a;
  const moi = f(o);
  if (moi === o) return a;
  const trang = a.trang.slice();
  const tiles = t.doc.tiles.slice();
  tiles[v.oIdx] = moi;
  trang[v.trangIdx] = { ...t, doc: { ...t.doc, tiles } };
  return chamAlbum(a, trang);
}

/**
 * DỜI ảnh trong ô đi `dx/dy` PIXEL MÀN HÌNH, kẹp trong biên phủ.
 *
 * Nhận pixel chứ không nhận %: người gọi là một cú kéo chuột, và mọi phép đổi pixel→% mà để ở
 * phía gọi là một phép chia `box` chép ra nhiều chỗ — chép ba lần là sai một lần.
 */
export function doiAnhTrongO(
  a: AlbumDoc,
  v: ViTriO,
  dxPx: number,
  dyPx: number,
  box: PixelRect,
  srcW: number | null,
  srcH: number | null,
): AlbumDoc {
  if (!(box.w > 0) || !(box.h > 0)) return a;
  return suaO(a, v, (o) => {
    if (o.fit === 'contain' || !o.photoId) return o; // contain BỎ QUA offset (luật 03/08)
    const bien = bienDichO(o, box, srcW, srcH);
    const x = Math.max(-bien.x, Math.min(bien.x, o.offset.x + dxPx / box.w));
    const y = Math.max(-bien.y, Math.min(bien.y, o.offset.y + dyPx / box.h));
    if (x === o.offset.x && y === o.offset.y) return o;
    return { ...o, offset: { x, y } };
  });
}

/**
 * PHÓNG ảnh trong ô về đúng mức `zoom`, GIỮ NGUYÊN điểm ảnh đang nằm giữa ô.
 *
 * Giữ tâm chứ không giữ `offset`: phóng mà `offset` đứng yên thì ảnh vừa to ra vừa trôi đi, và
 * ở mức 3× cú trôi ấy đủ để mất hẳn khuôn mặt ra khỏi ô. `offset` tính theo % hộp ô nhưng khung
 * ảnh nở theo `zoom`, nên giữ tâm là nhân `offset` theo tỉ lệ hai mức phóng — rồi kẹp lại theo
 * biên MỚI (biên nở ra khi phóng to, co lại khi thu nhỏ; thu về 1× là kẹp về đúng 0).
 */
export function phongAnhTrongO(
  a: AlbumDoc,
  v: ViTriO,
  zoom: number,
  box: PixelRect,
  srcW: number | null,
  srcH: number | null,
): AlbumDoc {
  return suaO(a, v, (o) => {
    if (o.fit === 'contain' || !o.photoId) return o;
    const z = Math.max(PHONG_O_MIN, Math.min(PHONG_O_MAX, zoom));
    if (z === o.zoom) return o;
    const k = o.zoom > 0 ? z / o.zoom : 1;
    const tam = { ...o, zoom: z, offset: { x: o.offset.x * k, y: o.offset.y * k } };
    const bien = bienDichO(tam, box, srcW, srcH);
    return {
      ...tam,
      offset: {
        x: Math.max(-bien.x, Math.min(bien.x, tam.offset.x)),
        y: Math.max(-bien.y, Math.min(bien.y, tam.offset.y)),
      },
    };
  });
}

/**
 * ĐỔI KHUNG HÌNH của ô — `cover` (cắt đầy ô) ↔ `contain` (thấy trọn ảnh).
 *
 * Sang `contain` thì RESET `offset`/`zoom` về mặc định: «thấy trọn ảnh» nghĩa là ảnh canh giữa
 * và chạm khung ở cạnh dài, không hơn không kém (lệnh Boss 03/08). `tileImageRect` cũng tự bỏ
 * qua hai số ấy ở nhánh contain, nên đây là hai lớp giữ cùng một luật — cố ý: dữ liệu sạch thì
 * phép vẽ không phải chống đỡ, mà tài liệu cũ mở lại vẫn không hở khung.
 */
export function datKhungO(a: AlbumDoc, v: ViTriO, fit: CollageTile['fit']): AlbumDoc {
  return suaO(a, v, (o) => {
    if (o.fit === fit) return o;
    return fit === 'contain'
      ? { ...o, fit, zoom: 1, offset: { x: 0, y: 0 } }
      : { ...o, fit };
  });
}

/** Trả ảnh trong ô về mặc định: cover, 1×, không dịch. */
export function resetAnhTrongO(a: AlbumDoc, v: ViTriO): AlbumDoc {
  return suaO(a, v, (o) =>
    o.fit === 'cover' && o.zoom === 1 && o.offset.x === 0 && o.offset.y === 0
      ? o
      : { ...o, fit: 'cover', zoom: 1, offset: { x: 0, y: 0 } },
  );
}

/**
 * ĐỔI BỐ CỤC MỘT TRANG, giữ lại ảnh đã có theo thứ tự.
 *
 * KHÔNG gọi `applyLayout` của `collage.ts` dù nó làm gần đúng việc này: bản đó giữ nguyên
 * `offset/zoom` của ô cũ, mà ô mới khác khổ ⇒ ảnh trôi lệch (cùng bẫy với `doiChoAnh`). Ở đây ô
 * về mặc định rồi canh mặt lại — đó là điều người dùng chờ đợi khi bấm một bố cục khác.
 */
export function datBoCucTrang(a: AlbumDoc, trangIdx: number, layout: LayoutPreset): AlbumDoc {
  const t = a.trang[trangIdx];
  if (!t) return a;
  const giu = t.doc.tiles.map((x) => x.photoId).filter((id): id is string => !!id);
  const trang = a.trang.slice();
  trang[trangIdx] = {
    ...t,
    doc: {
      ...t.doc,
      layoutId: layout.id,
      cells: layout.cells.map((c) => ({ ...c })),
      tiles: layout.cells.map((_, i) => ({ ...emptyTile(), photoId: giu[i] ?? null })),
    },
  };
  return chamAlbum(a, trang);
}

/** Thêm một trang trống ngay SAU `trangIdx` (−1 = thêm vào đầu). */
export function themTrang(a: AlbumDoc, trangIdx: number, layout?: LayoutPreset): AlbumDoc {
  const bc = layout ?? albumLayoutById('alb-1');
  const doc = makeCollageDoc(bc, { w: khoPx(a).w, h: khoPx(a).h }, []);
  const trang = a.trang.slice();
  trang.splice(Math.max(0, Math.min(trang.length, trangIdx + 1)), 0, { id: taoIdTrang(), doc });
  return chamAlbum(a, trang);
}

/** Xoá một trang. Quyển KHÔNG bao giờ về 0 trang — một album rỗng không mở lại được bằng mắt. */
export function xoaTrang(a: AlbumDoc, trangIdx: number): AlbumDoc {
  if (a.trang.length <= 1) return a;
  const trang = a.trang.slice();
  trang.splice(trangIdx, 1);
  return chamAlbum(a, trang);
}

/** Dời một trang tới vị trí khác (kéo trong dải trang). */
export function chuyenTrang(a: AlbumDoc, tu: number, den: number): AlbumDoc {
  if (tu === den || !a.trang[tu]) return a;
  const trang = a.trang.slice();
  const [x] = trang.splice(tu, 1);
  trang.splice(Math.max(0, Math.min(trang.length, den)), 0, x!);
  return chamAlbum(a, trang);
}

/** Khổ pixel của trang theo chính tài liệu — một chỗ hỏi, không rải `albumPx` khắp UI. */
export function khoPx(a: AlbumDoc): { w: number; h: number } {
  return albumPx(a.kho, a.traiHaiTrang, a.tranLeMm, a.dpi);
}

/**
 * ĐỒNG BỘ KHỔ TRANG khi người dùng đổi khổ giấy / tràn lề / trải hai trang.
 *
 * Chỉ ghi `doc.w/h` — `cells` chuẩn hoá 0..1 nên bố cục tự co giãn, và `gutter/radius/border` là
 * phần trăm nên cũng tự lớn theo. Đây chính là món quà của việc dùng lại hệ toạ độ collage; đổi
 * khổ album không phải tính lại một con số nào.
 */
export function dongBoKhoTrang(a: AlbumDoc): AlbumDoc {
  const { w, h } = khoPx(a);
  if (a.trang.every((t) => t.doc.w === w && t.doc.h === h)) return a;
  return chamAlbum(
    a,
    a.trang.map((t) => ({ ...t, doc: { ...t.doc, w, h } })),
  );
}

/* ================================================================================================
 * 8. TRUY VẤN
 * ============================================================================================== */

/** Mọi `photoId` album đang dùng, không trùng, theo thứ tự trang → ô. */
export function anhTrongAlbum(a: AlbumDoc): string[] {
  const ra: string[] = [];
  const thay = new Set<string>();
  for (const t of a.trang) {
    for (const o of t.doc.tiles) {
      if (o.photoId && !thay.has(o.photoId)) {
        thay.add(o.photoId);
        ra.push(o.photoId);
      }
    }
  }
  return ra;
}

/** Số ô còn rỗng trong cả quyển — hộp Xuất phải nói con số này trước khi ghi 30 file. */
export function soORong(a: AlbumDoc): number {
  let n = 0;
  for (const t of a.trang) for (const o of t.doc.tiles) if (!o.photoId) n += 1;
  return n;
}

/**
 * Ảnh của album KHÔNG CÒN trong thư viện — trả danh sách `photoId` treo.
 *
 * Nói ra bằng số chứ không im: một ô bỗng trống giữa trang 12 mà app không nói gì là người dùng
 * tưởng mình lỡ tay xoá. Cùng luật với `tilePhoto` — khoá chết không được phép làm nổ gì cả.
 */
export function anhMatKhoiThuVien(a: AlbumDoc, photos: Readonly<Record<string, unknown>>): string[] {
  return anhTrongAlbum(a).filter((id) => photos[id] === undefined);
}

/* ================================================================================================
 * 9. ĐỌC / GHI TÀI LIỆU — cửa khoan dung, KHÔNG nâng version
 * ============================================================================================== */

function laObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function so(v: unknown, mac: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : mac;
}

/**
 * Chữ → `AlbumDoc` đã kiểm. Ném MỘT CÂU đã dịch khi khung sai; TỪNG TRANG sai thì BỎ trang đó.
 *
 * Cùng độ nghiêm với `parseRetouchSessionDoc`: file này do máy tự ghi mỗi ~1 s, một trang sứt
 * (đĩa đầy giữa chừng) không được kéo 29 trang còn lành xuống theo.
 */
export function parseAlbumDoc(text: string): AlbumDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('the file is not valid JSON');
  }
  if (!laObject(raw) || raw.format !== 'sky-album' || raw.version !== 1) {
    throw new Error('the file is not a saved album');
  }

  const kho: KhoTrang = laObject(raw.kho)
    ? { rongCm: so(raw.kho.rongCm, 20), caoCm: so(raw.kho.caoCm, 30) }
    : { rongCm: 20, caoCm: 30 };
  const traiHaiTrang = raw.traiHaiTrang === true;
  const tranLeMm = Math.max(0, so(raw.tranLeMm, TRAN_LE_MM_MAC_DINH));
  const { w, h } = albumPx(kho, traiHaiTrang, tranLeMm);

  const trang: TrangAlbum[] = [];
  for (const entry of Array.isArray(raw.trang) ? raw.trang : []) {
    if (!laObject(entry) || !laObject(entry.doc)) continue;
    const doc = entry.doc as unknown as CollageDoc;
    if (!Array.isArray(doc.cells) || !Array.isArray(doc.tiles) || !doc.cells.length) continue;
    /* Khổ trang LẤY LẠI TỪ KHỔ GIẤY, không tin số trong file: một bản app sau đổi công thức làm
       tròn (hay người dùng sửa tay `kho`) thì `doc.w/h` cũ lệch với `albumPx` hiện tại — và lệch
       là lớp design bị `load_layer` từ chối giữa lô. `cells` chuẩn hoá nên ghi đè khổ là an toàn. */
    trang.push({
      id: typeof entry.id === 'string' && entry.id ? entry.id : taoIdTrang(),
      doc: { ...doc, w, h },
      ...(laObject(entry.design) ? { design: entry.design as unknown as DesignDoc } : {}),
      ...(typeof entry.ghiChu === 'string' ? { ghiChu: entry.ghiChu } : {}),
    });
  }
  if (!trang.length) throw new Error('the album has no readable page');

  return {
    format: 'sky-album',
    version: 1,
    id: typeof raw.id === 'string' && raw.id ? raw.id : taoIdAlbum(),
    ten: typeof raw.ten === 'string' && raw.ten.trim() ? raw.ten : 'Album',
    buoiId: typeof raw.buoiId === 'string' && raw.buoiId ? raw.buoiId : null,
    kho,
    khoId: typeof raw.khoId === 'string' && raw.khoId ? raw.khoId : null,
    traiHaiTrang,
    dpi: DPI_ALBUM,
    tranLeMm,
    leAnToanMm: Math.max(0, so(raw.leAnToanMm, LE_AN_TOAN_MM_MAC_DINH)),
    trang,
    taoLuc: so(raw.taoLuc, Date.now()),
    suaLuc: so(raw.suaLuc, Date.now()),
  };
}
