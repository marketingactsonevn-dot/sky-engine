/**
 * MA TRẬN CA của gate `check:cut:xemthu:khop` (HM-FC-02 + HM-KT-03).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT CA = MỘT CLIP (+ lớp hiệu chỉnh), KHÔNG PHẢI HAI BẢN CHÉP TAY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hai bàn đo tay trước gate này (04/09 và 13/09) khai mỗi ca HAI LẦN: một object
 * `thongSo` cho lớp xem thử, một object `addIns` cho `buildCutArgs`. Hai bản chép của cùng một ý là
 * hai chỗ để chúng lệch nhau — và khi lệch, phép đo đo một cặp KHÁC cặp app chạy. Ở đây một ca chỉ
 * khai đúng thứ người dựng đặt lên timeline (núm của clip · lớp hiệu chỉnh), rồi CẢ HAI VẾ đi qua
 * CHÍNH đường của app:
 *   · xem thử — `lopXemThuTaiGiay` + `thongSoXemThu` (đúng hai hàm `VideoPlayer` gọi);
 *   · file ra  — `buildExportPlan` → `stagePlanLuts` → `stagePlanTrangDa` → `buildCutArgs` (đúng
 *     chuỗi của lô xuất; chỉ hai hàm dọn sân được thay bằng bản ghi file của gate).
 * Nên gate đỏ cả khi SHADER lệch lẫn khi HAI ĐƯỜNG ÁNH XẠ núm → thông số lệch nhau.
 *
 * NÚM MÀU SINH TỪ `KHOA_CHINH_MAU`, không liệt kê tay: thêm một núm mới vào `ChinhMau` mà quên
 * dạy shader thì gate có ngay ca của núm ấy và đỏ — chứ không lặng lẽ không hỏi.
 *
 * File này chạy được ở CẢ HAI phía (tsx lẫn trình duyệt): không `node:*`, không đĩa.
 */
import './hieuUngDo';
import { KHOA_CHINH_MAU, NUM_MOT_CUC } from '../../../src/cut/engine/types';
import { giaTriDayDu, soHieuUng, type HieuUngClip } from '../../../src/cut/hieuUng';
import type { ChinhMau, KhoaChinhMau, MinDa } from '../../../src/cut/engine/types';
import type { OverlayItem, VideoSegment } from '../../../src/cut/types';
import { lopXemThuTaiGiay, thongSoXemThu, type ThongSoXemThu } from '../../../src/cut/components/xemThuMau';
import { LUAT_CO_MOI } from '../../../src/cut/core/coKhungHinh';
import type { HoaTron } from '../../../src/cut/core/hoaTron';
import { matNaCuaClip, type MatNa } from '../../../src/cut/core/matNa';
import { thuTuLopPhu } from '../../../src/cut/core/thuTuLop';
import { giayTrongBroll } from '../../../src/cut/core/tocDo';

/**
 * Họ ca — mỗi họ một ngưỡng (xem `NGUONG_HO`). Năm họ cuối (R10, 24/09) là năm ca sổ nợ ghi «thiếu» — thiếu NGAY
 * trong ma trận Chrome, không chỉ ở WKWebView: lớp hiệu chỉnh CÓ mặt nạ · B-roll có LUT · lớp hoà trộn · mặt nạ TỰ DO
 * của clip · nguồn 4K. Mỗi ca của năm họ ấy mang đối chứng ĐỎ riêng (`pha`) — xem `PhaCa`.
 */
export type HoCa = 'san' | 'mau' | 'net' | 'da' | 'lut' | 'lop' | 'ghep' | 'hieuung' | 'hieuungTk'
  | 'matNaLop' | 'broll' | 'hoaTron' | 'matNaClip' | 'kho4k';

/**
 * ĐỐI CHỨNG ĐỎ của một ca năm họ mới: phá ĐÚNG MỘT thuộc tính mà họ canh, CHỈ ở vế xem thử — bản phá PHẢI tụt
 * dưới ngưỡng của họ, không thì ngưỡng ấy mù với đúng lỗi nó sinh ra để bắt.
 *   · `boMatNaLop`   — lớp hiệu chỉnh vẽ KHÔNG mặt nạ (phủ trọn khung);
 *   · `boLutBroll`   — B-roll vẽ KHÔNG LUT;
 *   · `hoaTronThuong`— lớp hoà trộn vẽ Normal;
 *   · `boMatNaClip`  — clip vẽ KHÔNG tấm che tự do;
 *   · `boCuaSoGio`   — lớp hiệu chỉnh vẽ bất kể cửa sổ thời gian của nó (ca chồng lấn THỜI GIAN);
 *   · `boMau`        — clip vẽ KHÔNG núm màu/LUT (ca 4K: đường co phải còn thấy được hiệu ứng).
 */
export type PhaCa = 'boMatNaLop' | 'boLutBroll' | 'hoaTronThuong' | 'boMatNaClip' | 'boCuaSoGio' | 'boMau';

/** Lớp hiệu chỉnh khai trong ca: núm + (R10) mặt nạ hình học và cửa sổ thời gian `[tu, den)` trên thước. */
export type LopKhai = Pick<OverlayItem, 'mau' | 'da' | 'lutId' | 'lutCuong' | 'opacity' | 'hieuUng' | 'matNa'> & { tu?: number; den?: number };

/** Một B-roll phủ trên clip (R10): nguồn là file `broll` của sân đo; mặc định phủ trọn khung, Normal, đặc. */
export interface BrollKhai {
  /**
   * File B-roll: vắng = khổ khung đo (1280×720, phủ trọn khung khi cao 100 %); `'nho'` = 640×360 cho PiP cao 50 % — hộp
   * vẽ TRÙNG khổ file (vị trí rơi đúng điểm ảnh nguyên) ⇒ không có phép co giãn nào xen vào phép so. Bộ lọc co giãn
   * của khung xem (canvas `drawImage`) và của file ra (swscale) là hai bộ lọc khác nhau — không phải thứ họ này canh.
   */
  nguon?: 'nho';
  /* Vị trí PiP chọn là phân số nhị phân đúng (25 · 50 · 75 %): đường xuất cắt cụt `H*0.35-h/2` = 71,99… ⇒ 71 ⇒ chẵn 70
     (lệch 2 điểm ảnh so với khung xem — đo 24/09, ghi nợ riêng), thứ không phải LUT/màu mà họ này canh. */
  lutId?: string;
  lutCuong?: number;
  hoaTron?: HoaTron;
  opacity?: number;
  heightPercent?: number;
  positionX?: number;
  positionY?: number;
  tu?: number;
  den?: number;
  sourceInSec?: number;
}

export interface CaKhop {
  ten: string;
  ho: HoCa;
  /** Núm của CLIP — đúng các trường `VideoSegment` mà app ghi (R10: + mặt nạ của clip, gồm `tuDo`). */
  clip?: { mau?: ChinhMau; da?: MinDa; lutId?: string; lutCuong?: number; hieuUng?: HieuUngClip; matNa?: MatNa };
  /** Lớp hiệu chỉnh — mặc định phủ trọn clip — theo thứ tự mảng `overlays`. */
  lop?: LopKhai[];
  /** B-roll phủ trên clip, theo thứ tự chồng (R10). */
  broll?: BrollKhai[];
  /** Khổ nguồn: vắng = 1280×720 (vế chính); `'4k'` = 3840×2160, chỉ chạy ở vế 4K (R10). */
  kho?: '4k';
  /** Giây ĐO trên thước — vắng = `GIAY_DO`. Ca chồng lấn THỜI GIAN đọc ở giây khác (R10). */
  giay?: number;
  /** Đối chứng ĐỎ riêng của ca (R10) — xem `PhaCa`. */
  pha?: PhaCa;
  /** Ca này cũng chạy ở vế TUA LÚC DỪNG qua `<video>` thật (R10) — xem `do-xemthu-khop.ts` ⑪. */
  tuaDung?: boolean;
  /**
   * Ca của ĐỐI CHỨNG DƯƠNG: có cả núm màu lẫn LUT ở cấp clip ⇒ bản phá (đảo LUT ↔ màu) phải tụt dưới
   * ngưỡng. Khai tay chứ không suy: ca nào được chọn làm đối chứng là quyết định của người viết gate.
   */
  doiChung?: boolean;
}

/**
 * Bốn LUT tiêu biểu của kho: 32³ (Seoul) · 13³ (phim dương bản) · 33³ (Resolve, nhóm ấm) · 33³ SKY tự
 * nướng (nhóm «Cưới & Chân dung», HM-FC-03 24/09 — Golden Hour: dịch R/B mạnh nhất trong tám look, và
 * `.cube` có dòng chú thích `#` trước `LUT_3D_SIZE` mà cả `docCube` lẫn `lut3d` phải bỏ qua đúng).
 */
export const LUT_DO = {
  seoul: 'seoul/After Hours 01',
  phim: 'film-luts/colorslide/fuji_astia_100f',
  am: 'melanin/Tawny',
  cuoi: 'sky-cuoi/Golden Hour',
} as const;

/** Giây TRONG CLIP mà cả hai vế đọc khung. Nguồn là ảnh tĩnh ⇒ khung nào cũng như nhau, chọn 1,0 cho khớp đặc tả. */
export const GIAY_DO = 1;
/** Độ dài clip trên thước — phủ `GIAY_DO` với lề hai phía. */
export const DAI_CLIP = 2;

const mucMau = (k: KhoaChinhMau): number[] => (NUM_MOT_CUC.includes(k) ? [50, 100] : [-100, -50, 50, 100]);

/** Ma trận ca. Thứ tự in = thứ tự ở đây. */
export function maTranCa(): CaKhop[] {
  const ca: CaKhop[] = [{ ten: 'san', ho: 'san' }];
  for (const k of KHOA_CHINH_MAU) {
    for (const v of mucMau(k)) {
      ca.push({ ten: `mau-${k}${v > 0 ? '+' : ''}${v}`, ho: k === 'net' ? 'net' : 'mau', clip: { mau: { [k]: v } } });
    }
  }
  ca.push(
    { ten: 'da-min30', ho: 'da', clip: { da: { min: 30 } } },
    { ten: 'da-min60', ho: 'da', clip: { da: { min: 60 } } },
    { ten: 'da-min100', ho: 'da', clip: { da: { min: 100 } } },
    { ten: 'da-deu100', ho: 'da', clip: { da: { deu: 100 } } },
    { ten: 'da-trang100', ho: 'da', clip: { da: { trang: 100 } } },
    { ten: 'da-ba-num', ho: 'da', clip: { da: { min: 60, deu: 40, trang: 50 } } },
    { ten: 'lut-seoul', ho: 'lut', clip: { lutId: LUT_DO.seoul, lutCuong: 1 } },
    { ten: 'lut-phim', ho: 'lut', clip: { lutId: LUT_DO.phim, lutCuong: 1 } },
    { ten: 'lut-am', ho: 'lut', clip: { lutId: LUT_DO.am, lutCuong: 1 } },
    { ten: 'lut-seoul-60', ho: 'lut', clip: { lutId: LUT_DO.seoul, lutCuong: 0.6 } },
    { ten: 'lut-cuoi', ho: 'lut', clip: { lutId: LUT_DO.cuoi, lutCuong: 1 } },
    { ten: 'lop-mau-50', ho: 'lop', lop: [{ mau: { phoiSang: 60, nhietMau: 40 }, opacity: 0.5 }] },
    { ten: 'lop-lut-50', ho: 'lop', lop: [{ lutId: LUT_DO.seoul, lutCuong: 1, opacity: 0.5 }] },
    /* HIỆU ỨNG TRÊN LỚP (HM-FC-12 lát 3): nhánh không gác → `format=gbrp` → `[gốc][hu]blend` op 1 − độ mạnh. */
    { ten: 'lop-hu-toiGoc-50', ho: 'lop', lop: [{ hieuUng: { toiGoc: { luong: -60 } }, opacity: 0.5 }] },
    { ten: 'lop-hu-quang+mau-70', ho: 'lop', lop: [{ mau: { phoiSang: 20 }, hieuUng: { quangSang: { luong: 60, banKinh: 30 } }, opacity: 0.7 }] },
    { ten: 'lop-hu-halation-100', ho: 'lop', lop: [{ hieuUng: { halation: { luong: 80 } }, opacity: 1 }] },
    { ten: 'lop-hu-da+toiGoc-80', ho: 'lop', lop: [{ da: { min: 50 }, hieuUng: { toiGoc: { luong: 40 } }, opacity: 0.8 }] },
    { ten: 'ghep-mau+lut-seoul', ho: 'ghep', doiChung: true, clip: { mau: { phoiSang: 40, nhietMau: 60, baoHoa: 30 }, lutId: LUT_DO.seoul, lutCuong: 1 } },
    { ten: 'ghep-mau+lut-phim', ho: 'ghep', doiChung: true, clip: { mau: { tuongPhan: 50, vungToi: 60, sacAm: 40 }, lutId: LUT_DO.phim, lutCuong: 1 } },
    { ten: 'ghep-da+mau+lut', ho: 'ghep', doiChung: true, clip: { da: { min: 60, trang: 40 }, mau: { phoiSang: 30, nhietMau: -50 }, lutId: LUT_DO.am, lutCuong: 0.8 } },
  );
  /* HIỆU ỨNG HÌNH MỚI (HM-KT-07): MỌI bản khai có shader trong sổ — mọi núm ở MAX, mọi núm ở MIN (bỏ nếu là
     identity), và một ca ghép màu + LUT + hiệu ứng ở giữa dải (khe hiệu ứng đứng SAU LUT). Thêm hiệu ứng là
     có ca, không sửa file này. Bản khai `'chua-ve-duoc'` không có ca — lớp xem thử không vẽ nó. */
  for (const dn of soHieuUng()) {
    if (dn.xemThu === 'chua-ve-duoc') continue;
    const mut = (chon: (ts: (typeof dn.thamSo)[number]) => number) => Object.fromEntries(dn.thamSo.map((ts) => [ts.khoa, chon(ts)]));
    const max = mut((ts) => ts.max);
    const min = mut((ts) => ts.min);
    const giua = mut((ts) => Math.round((ts.macDinh + ts.max) / 2 / ts.buoc) * ts.buoc);
    /* Hiệu ứng NGẪU NHIÊN (`khopXemThu: 'thongKe'` — hạt phim, HM-FC-12): đo ĐỘ LỆCH CHUẨN chứ không PSNR,
       trên hiệu ứng ĐƠN (max · giữa dải) — ghép màu + LUT thì phần lệch còn lại không còn là hạt thuần. */
    if (dn.khopXemThu === 'thongKe') {
      ca.push({ ten: `hu-${dn.id}-max`, ho: 'hieuungTk', clip: { hieuUng: { [dn.id]: max } } });
      ca.push({ ten: `hu-${dn.id}-giua`, ho: 'hieuungTk', clip: { hieuUng: { [dn.id]: giua } } });
      continue;
    }
    ca.push({ ten: `hu-${dn.id}-max`, ho: 'hieuung', clip: { hieuUng: { [dn.id]: max } } });
    if (!dn.laIdentity(giaTriDayDu(dn, min))) ca.push({ ten: `hu-${dn.id}-min`, ho: 'hieuung', clip: { hieuUng: { [dn.id]: min } } });
    ca.push({ ten: `hu-${dn.id}+mau+lut`, ho: 'hieuung', clip: { mau: { phoiSang: 30, nhietMau: 40 }, lutId: LUT_DO.seoul, lutCuong: 1, hieuUng: { [dn.id]: giua } } });
  }
  ca.push(...caHoMoi());
  return ca;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * NĂM HỌ R10 (24/09) — mỗi ca một CẢNH thật trên thước + một đối chứng ĐỎ (`pha`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chồng lấn có mặt ở cả hai trục: KHÔNG GIAN (hai lớp mặt nạ đè nhau; B-roll PiP đè lên vùng lớp hiệu chỉnh có mặt
 * nạ; hoà trộn trên nền đã chỉnh màu + lớp có mặt nạ; tấm che tự do dưới B-roll) và THỜI GIAN (cửa sổ lớp khép trước
 * giây đo; B-roll vào muộn + đọc từ giữa file ⇒ `giayTrongBroll`). `tuaDung` = ca cũng chạy ở vế TUA LÚC DỪNG. */

/** Elip mép sắc — phủ một phần chân dung và một phần `testsrc2` (vùng bão hoà). */
const ELIP: MatNa = { hinh: 'elip', x: 0.42, y: 0.5, rong: 0.28, cao: 0.38, feather: 0 };
/** Đường tự do năm điểm có tay cầm — Bezier thật, không phải đa giác. */
const TU_DO: MatNa = {
  hinh: 'tuDo', x: 0.46, y: 0.515, rong: 0.25, cao: 0.345, feather: 0,
  diem: [
    { x: 0.3, y: 0.18, vaoX: -0.08, vaoY: 0.03, raX: 0.1, raY: -0.02 },
    { x: 0.62, y: 0.25, vaoX: -0.08, raX: 0.06, raY: 0.08 },
    { x: 0.7, y: 0.62 },
    { x: 0.45, y: 0.85, vaoX: 0.1, raX: -0.1 },
    { x: 0.22, y: 0.55, vaoY: 0.12, raY: -0.12 },
  ],
};

function caHoMoi(): CaKhop[] {
  return [
    /* ── lớp hiệu chỉnh CÓ mặt nạ (`matNaLop`) — ngưỡng họ `lop` (cùng shader) ── */
    { ten: 'mnl-elip-mau', ho: 'matNaLop', pha: 'boMatNaLop', tuaDung: true, lop: [{ mau: { phoiSang: 60, nhietMau: 40 }, opacity: 1, matNa: ELIP }] },
    { ten: 'mnl-elip-mem-lut-80', ho: 'matNaLop', pha: 'boMatNaLop', lop: [{ lutId: LUT_DO.seoul, lutCuong: 1, opacity: 0.8, matNa: { ...ELIP, feather: 0.06 } }] },
    { ten: 'mnl-tuyenTinh-da+mau', ho: 'matNaLop', pha: 'boMatNaLop', lop: [{ da: { min: 60 }, mau: { tuongPhan: 40 }, opacity: 1, matNa: { hinh: 'tuyenTinh', x: 0.45, y: 0.5, rong: 0.3, cao: 0.3, feather: 0.1 } }] },
    { ten: 'mnl-elip-dao-mau', ho: 'matNaLop', pha: 'boMatNaLop', lop: [{ mau: { baoHoa: -80, vungToi: 40 }, opacity: 1, matNa: { ...ELIP, dao: true, feather: 0.03 } }] },
    { ten: 'mnl-chong-hai-lop', ho: 'matNaLop', pha: 'boMatNaLop', tuaDung: true, lop: [
      { mau: { nhietMau: -60 }, opacity: 1, matNa: { ...ELIP, x: 0.35, rong: 0.25, cao: 0.4, feather: 0.03 } },
      { mau: { phoiSang: 50, baoHoa: 40 }, opacity: 0.7, matNa: { ...ELIP, x: 0.58, rong: 0.25, cao: 0.4, feather: 0.03 } },
    ] },
    /* Chồng lấn THỜI GIAN: lớp 1 khép ở 0,8 s (trước giây đo 1,0), lớp 2 mở từ 0,6 s ⇒ chỉ lớp 2 nung. */
    { ten: 'mnl-cuaso-gio', ho: 'matNaLop', pha: 'boCuaSoGio', lop: [
      { mau: { phoiSang: 70 }, opacity: 1, matNa: ELIP, tu: 0, den: 0.8 },
      { mau: { nhietMau: 60 }, opacity: 1, matNa: { ...ELIP, x: 0.6 }, tu: 0.6, den: DAI_CLIP },
    ] },

    /* ── B-roll có LUT (`broll`) — B-roll chỉ mang LUT + cường độ (bảng lớp phủ không có chín núm cho B-roll) ── */
    { ten: 'br-lut-seoul', ho: 'broll', pha: 'boLutBroll', tuaDung: true, broll: [{ lutId: LUT_DO.seoul, lutCuong: 1 }] },
    { ten: 'br-lut-phim-60', ho: 'broll', pha: 'boLutBroll', broll: [{ lutId: LUT_DO.phim, lutCuong: 0.6 }] },
    { ten: 'br-pip-lut+clipmau', ho: 'broll', pha: 'boLutBroll', clip: { mau: { phoiSang: 30, nhietMau: 40 } },
      broll: [{ nguon: 'nho', lutId: LUT_DO.am, lutCuong: 1, heightPercent: 50, positionX: 75, positionY: 50 }] },
    { ten: 'br-pip-tren-lop-matna', ho: 'broll', pha: 'boLutBroll', lop: [{ mau: { baoHoa: 60 }, opacity: 1, matNa: ELIP }],
      broll: [{ nguon: 'nho', lutId: LUT_DO.seoul, lutCuong: 1, heightPercent: 50, positionX: 25, positionY: 50 }] },
    /* B-roll vào ở 0,5 s và đọc từ giây 0,2 của file ⇒ ở giây đo 1,0 khung B-roll là giây 0,7 của file. */
    { ten: 'br-vao-muon-doc-giua', ho: 'broll', pha: 'boLutBroll', tuaDung: true,
      broll: [{ lutId: LUT_DO.cuoi, lutCuong: 1, tu: 0.5, den: DAI_CLIP, sourceInSec: 0.2 }] },

    /* ── lớp hoà trộn (`hoaTron`) — B-roll phủ trọn khung ── */
    { ten: 'ht-screen', ho: 'hoaTron', pha: 'hoaTronThuong', tuaDung: true, broll: [{ hoaTron: 'screen' }] },
    { ten: 'ht-multiply', ho: 'hoaTron', pha: 'hoaTronThuong', broll: [{ hoaTron: 'multiply' }] },
    { ten: 'ht-soft-light', ho: 'hoaTron', pha: 'hoaTronThuong', broll: [{ hoaTron: 'soft-light' }] },
    { ten: 'ht-plus-lighter-60', ho: 'hoaTron', pha: 'hoaTronThuong', broll: [{ hoaTron: 'plus-lighter', opacity: 0.6 }] },
    /* Nền của phép trộn = clip ĐÃ chỉnh màu + lớp có mặt nạ — tầng hoà trộn phải đọc đúng cái nền ấy. */
    { ten: 'ht-screen-lut-tren-mau+matna', ho: 'hoaTron', pha: 'hoaTronThuong', clip: { mau: { tuongPhan: 30, nhietMau: -40 } },
      lop: [{ mau: { phoiSang: 40 }, opacity: 1, matNa: ELIP }], broll: [{ hoaTron: 'screen', lutId: LUT_DO.seoul, lutCuong: 1, opacity: 0.8 }] },

    /* ── mặt nạ TỰ DO của clip (`matNaClip`) ── */
    { ten: 'mnc-tudo-sac', ho: 'matNaClip', pha: 'boMatNaClip', clip: { matNa: TU_DO } },
    { ten: 'mnc-tudo-mem', ho: 'matNaClip', pha: 'boMatNaClip', clip: { matNa: { ...TU_DO, feather: 0.05 } } },
    /* Đảo ⇒ phần NGOÀI đường giữ lại — dải mã khung (góc trên phải) còn thấy được ở vế tua lúc dừng. */
    { ten: 'mnc-tudo-dao+mau', ho: 'matNaClip', pha: 'boMatNaClip', tuaDung: true, clip: { matNa: { ...TU_DO, dao: true, feather: 0.02 }, mau: { phoiSang: 40, baoHoa: 30 } } },
    /* Thứ tự chồng: tấm che đứng TRƯỚC vòng lớp phủ ⇒ B-roll nằm TRÊN phần bị che ở cả hai đầu. */
    { ten: 'mnc-tudo-duoi-broll', ho: 'matNaClip', pha: 'boMatNaClip', clip: { matNa: { ...TU_DO, feather: 0.02 } },
      broll: [{ nguon: 'nho', heightPercent: 50, positionX: 75, positionY: 75 }] },

    /* ── nguồn 4K (`kho4k`) — vế ⑫: khổ xem thử CO 3840 → 1280 ── */
    { ten: '4k-san', ho: 'kho4k', kho: '4k' },
    { ten: '4k-mau', ho: 'kho4k', kho: '4k', pha: 'boMau', tuaDung: true, clip: { mau: { phoiSang: 50, nhietMau: 50 } } },
    { ten: '4k-lut', ho: 'kho4k', kho: '4k', pha: 'boMau', clip: { lutId: LUT_DO.seoul, lutCuong: 1 } },
    /* Mịn da đơn thuần co 3:1 gần như không còn thấy (lượt dò 24/09: bỏ hẳn da vẫn 38,2 dB) — ca 4K của da mang cả trắng da
       (dịch màu) để đối chứng đỏ có cái mà bắt. */
    { ten: '4k-da-ba-num', ho: 'kho4k', kho: '4k', pha: 'boMau', clip: { da: { min: 60, deu: 40, trang: 60 } } },
    { ten: '4k-matnalop', ho: 'kho4k', kho: '4k', pha: 'boMatNaLop', lop: [{ mau: { phoiSang: 60, nhietMau: 40 }, opacity: 1, matNa: { ...ELIP, feather: 0.03 } }] },
  ];
}

/** Mọi id LUT mà ma trận dùng — người lái nạp đúng chừng ấy `.cube` cho trang đo. */
export function lutCuaCa(ca: CaKhop): string[] {
  const ids = [ca.clip?.lutId, ...(ca.lop ?? []).map((l) => l.lutId), ...(ca.broll ?? []).map((b) => b.lutId)];
  return ids.filter((x): x is string => typeof x === 'string');
}

/** Clip của ca — đúng hình `VideoSegment` mà store giữ. */
export function clipCuaCa(ca: CaKhop): VideoSegment {
  return {
    id: 'c1',
    startTime: 0,
    endTime: DAI_CLIP,
    timelineStart: 0,
    tag: ca.ten,
    isRetained: true,
    overlayIds: [...(ca.lop ?? []).map((_, i) => `L${i + 1}`), ...(ca.broll ?? []).map((_, i) => `B${i + 1}`)],
    musicIds: [],
    ...(ca.clip?.mau ? { mau: ca.clip.mau } : {}),
    ...(ca.clip?.da ? { da: ca.clip.da } : {}),
    ...(ca.clip?.lutId ? { lutId: ca.clip.lutId } : {}),
    ...(typeof ca.clip?.lutCuong === 'number' ? { lutCuong: ca.clip.lutCuong } : {}),
    ...(ca.clip?.hieuUng ? { hieuUng: ca.clip.hieuUng } : {}),
    ...(ca.clip?.matNa ? { matNa: ca.clip.matNa } : {}),
  };
}

/** Lớp hiệu chỉnh của ca — phủ trọn clip, gắn vào clip (luật nung-theo-giao). */
export function lopCuaCa(ca: CaKhop): OverlayItem[] {
  return (ca.lop ?? []).map(({ tu, den, ...l }, i) => ({
    id: `L${i + 1}`,
    type: 'adjust',
    startTime: tu ?? 0,
    duration: (den ?? DAI_CLIP) - (tu ?? 0),
    positionX: 50,
    positionY: 50,
    ...l,
    opacity: l.opacity ?? 1,
  }));
}

/**
 * B-roll của ca (R10) — đúng hình `OverlayItem` `type: 'video'` mà store giữ, luật cỡ đời 2 (`LUAT_CO_MOI`). `duong` =
 * đường file B-roll trên đĩa (đường xuất đọc `sourcePath`); vế xem thử không đọc nó — trang nhận khung riêng.
 */
export function brollCuaCa(ca: CaKhop, duong = 'broll.mp4', duongNho = 'brollNho.mp4'): OverlayItem[] {
  return (ca.broll ?? []).map((b, i) => ({
    id: `B${i + 1}`,
    type: 'video',
    sourcePath: b.nguon === 'nho' ? duongNho : duong,
    startTime: b.tu ?? 0,
    duration: (b.den ?? DAI_CLIP) - (b.tu ?? 0),
    positionX: b.positionX ?? 50,
    positionY: b.positionY ?? 50,
    heightPercent: b.heightPercent ?? 100,
    luatCo: LUAT_CO_MOI,
    opacity: b.opacity ?? 1,
    ...(b.lutId ? { lutId: b.lutId, lutCuong: b.lutCuong ?? 1 } : {}),
    ...(b.hoaTron ? { hoaTron: b.hoaTron } : {}),
    ...(typeof b.sourceInSec === 'number' ? { sourceInSec: b.sourceInSec } : {}),
  }) as OverlayItem);
}

/** Mọi lớp phủ của ca theo thứ tự mảng `overlays`: lớp hiệu chỉnh rồi B-roll (R10). */
export function lopPhuCuaCa(ca: CaKhop, duongBroll?: string, duongNho?: string): OverlayItem[] {
  return [...lopCuaCa(ca), ...brollCuaCa(ca, duongBroll, duongNho)];
}

/** Giây đo của ca trên thước. */
export const giayCuaCa = (ca: CaKhop): number => ca.giay ?? GIAY_DO;

/**
 * Vế XEM THỬ của ca: đúng thứ `VideoPlayer` đưa cho `LopXemThuMau.datThongSo` ở giây `GIAY_DO`.
 * Ca «sàn» (không núm nào) trả `null` ở app — nghĩa là KHÔNG vẽ; ở đây trả một thông số rỗng để
 * trang đo vẫn đi đúng một vòng YCbCr ↔ RGB, và con số ấy là sàn của phép đo.
 */
export function thongSoCuaCa(ca: CaKhop): ThongSoXemThu {
  const clip = clipCuaCa(ca);
  const lop = lopXemThuTaiGiay(lopCuaCa(ca), [], [clip], GIAY_DO);
  return thongSoXemThu(clip, lop) ?? { mau: null, da: null, lut: null };
}

/**
 * CẢNH XEM THỬ của một ca ở giây `now` (R10) — đúng những thứ vòng vẽ của `VideoPlayer` đọc ở giây ấy, qua CHÍNH các
 * hàm của app: tầng màu clip + lớp hiệu chỉnh đang phủ (`lopXemThuTaiGiay` → `thongSoXemThu`), mặt nạ của clip
 * (`matNaCuaClip`), và các B-roll đang hiện theo thứ tự chồng (`thuTuLopPhu`) cùng giây FILE của chúng
 * (`giayTrongBroll`). `pha` áp đối chứng đỏ của ca — CHỈ ở vế này, vế file ra không bao giờ bị phá.
 */
export interface CanhXemThu {
  now: number;
  thongSo: ThongSoXemThu;
  clipMatNa: MatNa | null;
  broll: Array<{ ov: OverlayItem; giayNguon: number; nho: boolean }>;
}

export function canhCuaCa(ca: CaKhop, pha = false, now = giayCuaCa(ca)): CanhXemThu {
  const phaNay = pha ? ca.pha ?? null : null;
  const clip0 = clipCuaCa(ca);
  const clip = phaNay === 'boMau' ? { ...clip0, mau: undefined, lutId: undefined, lutCuong: undefined, da: undefined } : clip0;
  const lopDieuChinh = lopCuaCa(ca).map((l) => (phaNay === 'boCuaSoGio' ? { ...l, startTime: 0, duration: DAI_CLIP } : l));
  const lop = lopXemThuTaiGiay(lopDieuChinh, [], [clip], now).map((l) => (phaNay === 'boMatNaLop' ? { ...l, matNa: undefined } : l));
  const thongSo = thongSoXemThu(clip, lop) ?? { mau: null, da: null, lut: null };
  const broll = thuTuLopPhu(brollCuaCa(ca))
    .filter((ov) => now >= ov.startTime && now <= ov.startTime + ov.duration)
    .map((ov) => ({
      ov: phaNay === 'boLutBroll' ? { ...ov, lutId: undefined, lutCuong: undefined } : phaNay === 'hoaTronThuong' ? { ...ov, hoaTron: undefined } : ov,
      giayNguon: giayTrongBroll(ov, now),
      nho: ov.sourcePath === 'brollNho.mp4',
    }));
  return { now, thongSo, clipMatNa: phaNay === 'boMatNaClip' ? null : matNaCuaClip(clip.matNa), broll };
}
