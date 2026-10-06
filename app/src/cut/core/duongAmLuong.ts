/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG ÂM LƯỢNG TRÊN DẢI NHẠC — thang vẽ + ba phép ghi mốc (HM-FC-28)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Kênh mốc `amLuong` của dải nhạc đã đi TRỌN đường dữ liệu từ FC-2 (11/09): tai nghe thử
 * (`nhacMoc.mocNhac`), file ra (`musicSteps` → `volume='…':eval=frame`), con dấu clip. Thứ còn thiếu là
 * CÁI TAY: không cửa giao diện nào đặt được một mốc, nên chỉ file dự án sửa tay mới có đường cong. File
 * này là phần THUẦN của cái tay ấy — không React, không store — để gate gọi được đúng bản mã production.
 *
 * ─── THANG VẼ: vị trí ↔ âm lượng ──────────────────────────────────────────────────────────────
 * Tham khảo OpenCut (MIT, © 2025-2026 OpenCut), tag `pre-rewrite`,
 * `apps/web/src/timeline/audio-display.ts` (`getLinePosFromDb` / `getDbFromLinePos`): chuẩn hoá khuếch đại
 * TUYẾN TÍNH trong khoảng [sàn, trần] rồi lấy mũ ½ (`SLIDER_CURVE_EXPONENT = 2`). Mũ ½ làm nửa trên của
 * đường dành cho vùng tai nghe tinh nhất (quanh 0 dB — 100 %→50 % chiếm 29 % chiều cao, 50 %→0 chiếm 71 %),
 * còn im lặng dồn xuống đáy. Chỉ lấy CÔNG THỨC; tên, kiểu và dải là của SKY:
 *   · OpenCut ghi dB (−60…+20). SKY ghi KHUẾCH ĐẠI TUYẾN TÍNH (`MusicTrack.volume`, mốc `giaTri`) — cùng
 *     đơn vị mà `musicSteps` gửi cho `volume=` và mà khung xem nhân vào `<audio>.volume`.
 *   · TRẦN = 1 (100 %, 0 dB), không +20 dB, và đây là một PHÉP ĐO chứ không phải sở thích: khung xem kẹp
 *     `clamp(moc.amLuong × master, 0, 1)` (VideoPlayer, vòng bed) — `<audio>.volume` không lên quá 1. Một
 *     mốc 150 % sẽ vang 150 % trong file ra nhưng chỉ 100 % trong tai nghe thử: màn hình nói dối. Núm
 *     «Âm lượng» của bảng Nhạc cũng dừng ở 100 %. Trần của đường = trần của núm = trần của tai.
 *   · SÀN = 0 (câm hẳn), không −60 dB: núm cho kéo về 0 %, nên đáy đường cũng phải là 0 %.
 *
 * ─── BA PHÉP GHI ──────────────────────────────────────────────────────────────────────────────
 * `themMocAmLuong` · `goMocAmLuong` · `doiMocAmLuong` trả về ĐƯỜNG CONG MỚI của dải (hoặc `undefined` =
 * xoá kênh). Store gọi chúng sau cửa khoá hàng; giao diện không bao giờ tự ráp mảng mốc.
 * Luật mốc neo CHÉP ĐÚNG luật của `datMoc` cho lớp phủ (xem chú thích khai báo ở `useStore.ts`): mốc đầu
 * tiên của một kênh rỗng kéo theo một mốc neo mang GIÁ TRỊ TĨNH đang có, để cú bấm đầu tiên thật sự
 * đổi được thứ gì. `check:cut:duongamluong` §B đem hai cửa so với nhau để chúng không trôi xa.
 */
import { chuanHoa, coMoc, type DiemMoc, type DuongCong } from './duongCong';
import { mocNhac, type DaiNhacMoc } from './nhacMoc';

/** Đáy đường = câm hẳn (núm bảng Nhạc cho về 0 %). */
export const AM_LUONG_SAN = 0;
/** Đỉnh đường = 100 % = 0 dB — trần của núm và của `<audio>.volume` (xem đầu file). */
export const AM_LUONG_TRAN = 1;
/** Mũ của thang — `SLIDER_CURVE_EXPONENT` của OpenCut. */
export const SO_MU_DUONG = 2;
/** Bước ghi: 1 %. Cú kéo 40 px mà ghi 0,4132… là một con số không ai gõ lại được vào ô. */
export const BUOC_AM_LUONG = 0.01;
/**
 * Khe tối thiểu giữa hai mốc khi DỜI một mốc theo giờ, giây. Lớn hơn `SAN_GIAY` (1 ms) của `chuanHoa`
 * mười lần: dời sát tới 1 ms là `chuanHoa` gộp hai mốc làm một, và mốc đang kéo biến mất dưới tay.
 */
export const KHE_MOC_GIAY = 0.01;

const kep = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const so = (x: unknown, mac: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : mac);

/**
 * Lề trên/dưới của đường trong băng sóng, px. Ở 100 % đường KHÔNG nằm sát mép trên: sát mép là trùng lằn
 * `border-b` của hàng thông tin và mắt đọc thành một đường kẻ ô, không phải một đường âm lượng.
 */
export const LE_DUONG_PX = 3;

/** Vị trí `p` (0 = trên) → toạ độ y trong băng cao `caoPx`. */
export function yTrenBang(p: number, caoPx: number): number {
  const cao = Math.max(2 * LE_DUONG_PX + 1, so(caoPx, 0));
  return LE_DUONG_PX + kep(so(p, 0), 0, 1) * (cao - 2 * LE_DUONG_PX);
}

/** Toạ độ y trong băng → vị trí `p` (đảo của hàm trên, kẹp 0…1 — con trỏ ra ngoài băng vẫn đọc được). */
export function viTriTuY(y: number, caoPx: number): number {
  const cao = Math.max(2 * LE_DUONG_PX + 1, so(caoPx, 0));
  return kep((so(y, 0) - LE_DUONG_PX) / (cao - 2 * LE_DUONG_PX), 0, 1);
}

/** Dải nhạc đủ để nói về đường âm lượng của nó. `MusicTrack` hợp. */
export type DaiAmLuong = Pick<DaiNhacMoc, 'duration' | 'volume'> & {
  duongCong?: DuongCong | null;
};

/** Kẹp vào [sàn, trần] và bắt bước 1 %. Số hỏng ⇒ trần (không bao giờ câm vì một NaN). */
export function kepAmLuong(g: number): number {
  const v = kep(so(g, AM_LUONG_TRAN), AM_LUONG_SAN, AM_LUONG_TRAN);
  return Math.round(v / BUOC_AM_LUONG) * BUOC_AM_LUONG;
}

/**
 * ÂM LƯỢNG → VỊ TRÍ trên băng, 0 = mép TRÊN (100 %), 1 = mép DƯỚI (câm). Công thức OpenCut
 * `getLinePosFromDb` viết lại trên khuếch đại tuyến tính: `1 − chuẩnHoá^(1/mũ)`.
 */
export function viTriCuaAmLuong(g: number): number {
  const chuan = (kep(so(g, AM_LUONG_TRAN), AM_LUONG_SAN, AM_LUONG_TRAN) - AM_LUONG_SAN) / (AM_LUONG_TRAN - AM_LUONG_SAN);
  return 1 - chuan ** (1 / SO_MU_DUONG);
}

/** VỊ TRÍ → ÂM LƯỢNG (đảo của hàm trên), đã bắt bước 1 %. */
export function amLuongCuaViTri(p: number): number {
  const tien = 1 - kep(so(p, 0), 0, 1);
  return kepAmLuong(AM_LUONG_SAN + tien ** SO_MU_DUONG * (AM_LUONG_TRAN - AM_LUONG_SAN));
}

/** dB của một khuếch đại tuyến tính. 0 ⇒ `-Infinity`. */
export function dbCuaAmLuong(g: number): number {
  const v = Math.max(0, so(g, 0));
  return v > 0 ? 20 * Math.log10(v) : Number.NEGATIVE_INFINITY;
}

/**
 * CHỮ của một mức: «−6.0 dB · 50%». Số + đơn vị, không lời — không qua i18n (cùng nếp `chuDoDaiAudio`).
 * Dấu trừ là U+2212 như mọi con số âm khác trên thước.
 */
export function chuAmLuong(g: number): string {
  const db = dbCuaAmLuong(g);
  const chuDb = Number.isFinite(db) ? `${db < 0 ? '−' : ''}${Math.abs(db).toFixed(1)}` : '−∞';
  return `${chuDb} dB · ${Math.round(Math.max(0, so(g, 0)) * 100)}%`;
}

/** Mốc âm lượng đã chuẩn hoá (sắp, gộp trùng giây). Rỗng khi dải ở chế độ núm tĩnh. */
export function mocAmLuong(dai: DaiAmLuong): DiemMoc[] {
  return chuanHoa(dai.duongCong?.amLuong);
}

/** Dải có đang ở chế độ MỐC không — `coMoc`, không `laPhang` (xem `coMoc` ở `duongCong.ts`). */
export function coDuongAmLuong(dai: DaiAmLuong): boolean {
  return coMoc(dai.duongCong?.amLuong);
}

/**
 * MỨC ÂM LƯỢNG tại giây `giayTrongDai` (tính từ đầu dải) — ĐÚNG MỘT công thức với tai nghe thử và file ra.
 *
 * Không chép phép nội suy: hỏi thẳng `mocNhac` (cửa duy nhất của khung xem, gate `check:cut:tachtieng §9`
 * đã ghim nó bằng argv) trên một bản dải BỎ FADE — fade vẽ riêng trên sóng (`SongVe`), đường này chỉ nói về
 * núm/mốc. Kẹp giây vào [0, độ dài) vì `mocNhac` trả 0 ngoài khối.
 */
export function amLuongTai(dai: DaiAmLuong, giayTrongDai: number): number {
  const dur = Math.max(0, so(dai.duration, 0));
  const t = kep(so(giayTrongDai, 0), 0, Math.max(0, dur - 1e-9));
  return mocNhac(
    { startTime: 0, duration: Math.max(dur, 1e-6), volume: so(dai.volume, 1), duongCong: dai.duongCong ?? null },
    t,
  ).amLuong;
}

/**
 * THÊM (hoặc ĐÈ) MỘT MỐC tại giây `tSec` của dải. Trả về đường cong mới của dải.
 *
 * Kênh đang RỖNG ⇒ thêm mốc neo mang âm lượng TĨNH đang có — cùng luật neo của `datMoc` lớp phủ: mốc mới
 * sau giây 0 ⇒ neo ở giây 0; mốc mới ĐÚNG giây 0 ⇒ neo ở CUỐI dải. Neo kẹp vào trần 100 %: một dải cũ mang
 * `volume` 1,5 (file sửa tay) vốn đã chỉ vang 100 % trong tai nghe thử, và từ mốc đầu tiên file ra nói
 * cùng câu ấy.
 */
export function themMocAmLuong(dai: DaiAmLuong, tSec: number, giaTri: number): DuongCong {
  const dur = Math.max(0, so(dai.duration, 0));
  const t = kep(so(tSec, 0), 0, dur);
  const dangCo = mocAmLuong(dai);
  const tinh = kepAmLuong(so(dai.volume, 1));
  const neo: DiemMoc[] =
    dangCo.length === 0
      ? t > 0
        ? [{ tSec: 0, giaTri: tinh }]
        : [{ tSec: Math.max(0.001, dur), giaTri: tinh }]
      : [];
  return { ...(dai.duongCong ?? {}), amLuong: chuanHoa([...neo, ...dangCo, { tSec: t, giaTri: kepAmLuong(giaTri) }]) };
}

/**
 * GỠ mốc gần giây `tSec` nhất. Còn dưới hai mốc ⇒ gỡ cả kênh (một mốc đơn là đường phẳng vô nghĩa, và một
 * `duongCong` không rỗng đổi con dấu mà không đổi một mẫu nào — cùng luật `xoaMoc` lớp phủ).
 * `undefined` = dải không còn kênh nào ⇒ người gọi xoá hẳn trường `duongCong`.
 */
export function goMocAmLuong(dai: DaiAmLuong, tSec: number): DuongCong | undefined {
  const dangCo = mocAmLuong(dai);
  const cong: DuongCong = { ...(dai.duongCong ?? {}) };
  if (dangCo.length > 0) {
    let gan = 0;
    dangCo.forEach((d, i) => {
      if (Math.abs(d.tSec - tSec) < Math.abs(dangCo[gan].tSec - tSec)) gan = i;
    });
    const conLai = dangCo.filter((_d, i) => i !== gan);
    if (conLai.length < 2) delete cong.amLuong;
    else cong.amLuong = conLai;
  }
  return Object.keys(cong).length > 0 ? cong : undefined;
}

/**
 * DỜI mốc thứ `chiSo` (theo thứ tự sau `chuanHoa`) tới giây `tSec`, giá trị `giaTri`. `null` = không có
 * mốc ấy.
 *
 * ĐỊNH DANH BẰNG CHỈ SỐ, KHÔNG BẰNG GIÂY, và đó là điều kiện để cú kéo ngang sống được: giây của mốc đổi ở
 * MỖI nhịp kéo, còn chỉ số thì không — vì giây mới bị KẸP giữa hai mốc kề (± `KHE_MOC_GIAY`), mốc không
 * bao giờ vượt qua hàng xóm nên thứ tự không đổi suốt cử chỉ. Tìm theo «giây gần nhất» thì một cú kéo
 * nhanh sát hàng xóm sẽ túm nhầm mốc kia ở nhịp kế.
 * Kiểu nối (`kieu`) của mốc đi theo mốc.
 */
export function doiMocAmLuong(dai: DaiAmLuong, chiSo: number, tSec: number, giaTri: number): DuongCong | null {
  const ds = mocAmLuong(dai);
  if (!Number.isInteger(chiSo) || chiSo < 0 || chiSo >= ds.length) return null;
  const dur = Math.max(0, so(dai.duration, 0));
  const truoc = chiSo > 0 ? ds[chiSo - 1].tSec + KHE_MOC_GIAY : Number.NEGATIVE_INFINITY;
  const sau = chiSo < ds.length - 1 ? ds[chiSo + 1].tSec - KHE_MOC_GIAY : Number.POSITIVE_INFINITY;
  // Trong thân dải trước (mốc ngoài mép là bộ nhớ của cú tỉa — không kéo mốc RA đó), rồi giữa hai hàng xóm.
  const lo = Math.max(0, truoc);
  const hi = Math.min(dur, sau);
  const t = lo <= hi ? kep(so(tSec, ds[chiSo].tSec), lo, hi) : ds[chiSo].tSec;
  const moi = ds.map((d, i) => (i === chiSo ? { ...d, tSec: t, giaTri: kepAmLuong(giaTri) } : d));
  return { ...(dai.duongCong ?? {}), amLuong: chuanHoa(moi) };
}

/**
 * CÁC ĐIỂM ĐỂ VẼ đường trong cửa sổ `[x0, x1)` px của khối rộng `rongPx`: `[x, p]` với `p` = vị trí dọc
 * (0 = trên). Lấy mẫu mỗi `buocPx` px CỘNG đúng giây của từng mốc — thang mũ ½ làm một đoạn nội suy thẳng
 * trong khuếch đại thành một đường CONG trên màn, nên hai đầu mút là không đủ; còn mốc `hold` thì cần thêm
 * một điểm ngay trước mốc kế để bước nhảy đứng thẳng chứ không nghiêng qua một ô mẫu.
 * Không mốc ⇒ đúng hai điểm (đường ngang ở mức núm tĩnh).
 */
export function diemDuongAmLuong(
  dai: DaiAmLuong,
  rongPx: number,
  x0: number,
  x1: number,
  buocPx = 4,
): Array<[number, number]> {
  const dur = so(dai.duration, 0);
  const rong = so(rongPx, 0);
  const a = Math.max(0, so(x0, 0));
  const b = Math.min(rong, so(x1, rong));
  if (!(dur > 0) || !(rong > 0) || !(b > a)) return [];
  const pxCuaGiay = (s: number) => (s / dur) * rong;
  const giayCuaPx = (x: number) => (x / rong) * dur;
  if (!coDuongAmLuong(dai)) {
    const p = viTriCuaAmLuong(so(dai.volume, 1));
    return [[a, p], [b, p]];
  }
  const xs = new Set<number>([a, b]);
  const buoc = Math.max(1, so(buocPx, 4));
  for (let x = Math.ceil(a / buoc) * buoc; x < b; x += buoc) xs.add(x);
  const ds = mocAmLuong(dai);
  ds.forEach((d, i) => {
    const x = pxCuaGiay(d.tSec);
    if (x >= a && x <= b) xs.add(x);
    if (d.kieu === 'hold' && i < ds.length - 1) {
      const xTruoc = pxCuaGiay(ds[i + 1].tSec) - 0.01;
      if (xTruoc >= a && xTruoc <= b) xs.add(xTruoc);
    }
  });
  return [...xs].sort((u, v) => u - v).map((x) => [x, viTriCuaAmLuong(amLuongTai(dai, giayCuaPx(x)))]);
}
