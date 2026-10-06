/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CỠ CỦA MỘT KHUNG HÌNH PHỦ (ảnh · B-roll) — MỘT LUẬT, HAI ĐỜI (13/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Boss 13/09: «add layer B-roll hay Image, đang bị giới hạn về scale kích thước của layer đó, ko
 * thể kéo to hết cỡ canvas».
 *
 * ĐO TRƯỚC KHI SỬA (khung 9:16, 1080×1920, `imageSize` với `heightPercent` 999):
 *   B-roll 16:9  → to nhất 378×213  = 35 % ngang, 11 % cao
 *   ảnh vuông    → to nhất 378×378  = 35 % ngang, 20 % cao
 *   B-roll 9:16  → to nhất 378×672  = 35 % ngang, 35 % cao
 * Cái trần ấy là luật «18 % cao, không rộng quá 35 % khung» của thời logo — đúng cho một con
 * dấu góc hình, sai hẳn cho một đoạn B-roll muốn chiếm cả màn.
 *
 * VÌ SAO KHÔNG CHỈ ĐỔI 35 THÀNH 400. Mọi dự án đã dựng đang lưu `heightPercent` theo luật cũ, và
 * con số lưu KHÔNG phải cỡ nhìn thấy: B-roll 16:9 thêm vào dự án dọc mang 18 mà hiện ở 11 % (trần
 * ngang kẹp nó). Bỏ trần là mọi đoạn B-roll ấy lặng lẽ phình từ 35 % lên 57 % bề ngang lần mở
 * sau, và file render lại khác file đã giao — không ai bấm gì. Nên luật có ĐỜI:
 *
 *   · vắng `luatCo`  = ĐỜI 1 (lịch sử): trần ngang 35 % khung. Dự án cũ mở ra y từng pixel,
 *                      argv y từng byte, con dấu clip không nhúc nhích.
 *   · `luatCo: 2`    = ĐỜI 2, hai nhánh (sửa lại 13/09 sau soát chéo — xem khối «VÌ SAO VẪN CÓ TRẦN»):
 *                      – cỡ TĨNH: KHÔNG trần ngang, trần cao 1 000 % — «Lấp đầy» phủ kín được với
 *                        mọi tỉ lệ file ngang (B-roll 2,39:1 trong khung 9:16 cần 425 % ngang) và
 *                        mọi ảnh dọc tới 1:5,6 trong khung 16:9;
 *                      – cỡ ĐỘNG (kênh cỡ có đường cong không phẳng): trần 400 % mỗi chiều.
 *
 * Lớp MỚI sinh ra ở đời 2. Lớp cũ lên đời 2 ở cú chỉnh cỡ ĐẦU TIÊN của người dựng (`lenDoi2`) —
 * đổi từ cỡ NHÌN THẤY, nên cú kéo ấy liền mạch chứ không nhảy.
 *
 * VÌ SAO VẪN CÓ TRẦN — VÀ CHỈ Ở CỠ ĐỘNG. Exporter phải `pad` lớp phủ cỡ động về một HỘP CỐ ĐỊNH
 * (xem `chuoiCoDong` — `overlay` đóng băng w/h ở khung đầu), và bề ngang hộp phải là một CON SỐ
 * biết trước lúc dựng chuỗi lọc — mà exporter không biết tỉ lệ file ảnh. Trần ngang 400 % cho con
 * số ấy. Cỡ TĨNH thì không cần hộp nào: `scale` tự suy bề ngang từ tỉ lệ file.
 * Bản đầu 13/09 áp 400 % cho CẢ HAI, và soát chéo đo ra đúng lời Boss vẫn tái hiện được: B-roll
 * 2,39:1 trong khung 9:16 bấm «Lấp đầy» chỉ tới 94,1 % cao, hở **113 px**; ảnh 1:3 trong khung 16:9
 * hở **480 px**. «Động hay tĩnh» là CỦA CẢ LỚP (`laCoDong` trên đường cong nguyên vẹn), không của
 * lát trong từng clip — exporter nhận cờ `coDong` từ `resolveClipAddIns`, nên một lớp có đường cong
 * mà lát trong một clip phẳng vẫn theo cùng trần với khung xem.
 *
 * AI ĐỌC FILE NÀY: `overlayStage.imageSize` và vòng vẽ VideoPlayer (preview), `overlayScaleFilter`
 * và `chuoiCoDong` (exporter), slider + tay nắm (trần hiệu dụng). Trước 13/09 bốn chỗ ấy mang
 * BA bản chép của hằng 35 (overlayStage, VideoPlayer, ffmpegArgs) — ba cơ hội để một bên nới
 * trần mà bên kia không, và preview nói dối.
 */

import { chuanHoa, coMoc, cucTriDuongCong, giaTriTai, moRongBezier, type DiemMoc } from './duongCong';

/** Cỡ mặc định lịch sử, % chiều cao khung — cả preview lẫn exporter vốn cùng khai 18. */
export const CO_MAC_DINH_PHAN_TRAM = 18;

/** Đời luật cỡ hiện hành. Lớp mới mang số này; vắng = đời 1. */
export const LUAT_CO_MOI = 2 as const;

export interface TranCo {
  /** Trần bề ngang, % bề ngang khung. */
  ngang: number;
  /** Trần chiều cao, % chiều cao khung — cũng là miền của `heightPercent` và của kênh cỡ. */
  cao: number;
}

/** Đời 1: logo góc hình. `cao` 100 là phép kẹp exporter vốn có (không phải trần slider 60). */
export const TRAN_DOI_1: TranCo = { ngang: 35, cao: 100 };
/**
 * Đời 2, cỡ TĨNH: không trần ngang; trần cao 10× khung. Không phải trần của ffmpeg — đo 13/09 trên
 * sidecar: `scale` 32 768 px và một lớp phủ 17 000 px vẫn chạy — mà là trần BỘ NHỚ: một khung RGBA
 * cao 10× của 4K dọc đã ~330 MB mỗi khung.
 */
export const TRAN_DOI_2: TranCo = { ngang: Number.POSITIVE_INFINITY, cao: 1000 };
/** Đời 2, cỡ ĐỘNG: hộp `pad` rộng/cao tối đa 4× khung. */
export const TRAN_DOI_2_DONG: TranCo = { ngang: 400, cao: 400 };

export function laDoi2(ov: { luatCo?: number } | null | undefined): boolean {
  return ov?.luatCo === LUAT_CO_MOI;
}

/**
 * Lớp này có CỠ ĐỘNG không — kênh `co` có từ hai mốc khác giá trị trở lên, trên đường cong NGUYÊN
 * VẸN của lớp. Khung xem hỏi hàm này; `resolveClipAddIns` hỏi hàm này rồi gửi cờ `coDong` sang
 * exporter — MỘT câu trả lời cho cả hai đầu.
 */
export function laCoDong(ov: { duongCong?: { co?: readonly DiemMoc[] } } | null | undefined): boolean {
  const ds = chuanHoa(ov?.duongCong?.co);
  return ds.length >= 2 && ds.some((d) => d.giaTri !== ds[0].giaTri);
}

/**
 * TRẦN CỦA MỘT LỜI GHI CỠ — câu hỏi khác `laCoDong` (soát lại 13/09). `laCoDong` hỏi đường cong
 * HIỆN TẠI để VẼ và XUẤT; một lời ghi thì phải hỏi đường cong SAU khi ghi. Kênh cỡ đã có mốc ⇒ núm
 * ghi vào MỐC tại đầu phát ⇒ đường gần như chắc chắn thành động ⇒ trần động. Bản trước hỏi
 * `laCoDong` trên đường TRƯỚC lời ghi: một cặp mốc phẳng (vừa bấm «đặt mốc») vẫn là tĩnh ⇒ thang
 * cho tới 711 % và nút Lấp đầy mở ⇒ ghi 711 vào một mốc ⇒ khung xem kẹp 400 % (hở hai bên) và
 * render chết. Người hỏi: thang cỡ + nút Vừa khung/Lấp đầy của `OverlayInspector`.
 */
export function coDongKhiGhi(ov: { duongCong?: { co?: readonly DiemMoc[] } } | null | undefined): boolean {
  return laCoDong(ov) || coMoc(ov?.duongCong?.co);
}

export function tranCoCua(ov: { luatCo?: number } | null | undefined, coDong = false): TranCo {
  if (!laDoi2(ov)) return TRAN_DOI_1;
  return coDong ? TRAN_DOI_2_DONG : TRAN_DOI_2;
}

/**
 * Kích thước (px) của khung hình phủ trên một khung `khungRong × khungCao`: cao `phanTram` % khung,
 * giữ tỉ lệ, rồi kẹp theo trần ngang của đời nó. MỘT công thức cho preview; exporter viết cùng
 * công thức bằng `force_original_aspect_ratio=decrease` (tĩnh) và `min()` (động).
 */
export function kichThuocKhungHinh(
  phanTram: number,
  luatCo: number | undefined,
  khungRong: number,
  khungCao: number,
  tiLeAnh: number,
  /** Lớp có cỡ động (`laCoDong`) — chỉ đổi trần ở đời 2. */
  coDong = false,
): { w: number; h: number } {
  const tran = tranCoCua({ luatCo }, coDong);
  const cao = khungCao * (Math.min(tran.cao, Math.max(0, phanTram)) / 100);
  let w = cao * tiLeAnh;
  let h = cao;
  const wToiDa = khungRong * (tran.ngang / 100);
  if (w > wToiDa) {
    w = wToiDa;
    h = w / tiLeAnh;
  }
  return { w, h };
}

/*
 * HAI NÚT LÀM TRÒN NGƯỢC CHIỀU NHAU, cố ý. Số ghi vào dự án làm tròn 0,1 % cho người đọc được,
 * nhưng hướng làm tròn là lời hứa của nút: «Lấp đầy» làm tròn LÊN — tròn xuống 0,05 % là một
 * đường 1 px của hình nền lộ ra ở mép khung (đúng thứ nút ấy hứa không có); «Vừa khung» làm tròn
 * XUỐNG — tròn lên là mép lớp bị khung xén mất 1 px. Gate F4 của `check:cut:stage` đo cả hai.
 */

/**
 * `heightPercent` mà tại đó lớp VỪA KHÍT trong khung (cạnh dài chạm mép, không tràn chiều nào).
 * `null` khi chưa biết tỉ lệ — nút «Vừa khung» không được đoán.
 */
export function coVuaKhung(tiLeKhung: number, tiLeAnh: number | null): number | null {
  if (!tiLeAnh || !(tiLeAnh > 0) || !(tiLeKhung > 0)) return null;
  return Math.floor(Math.min(100, (100 * tiLeKhung) / tiLeAnh) * 10 + 1e-9) / 10;
}

/** `heightPercent` mà tại đó lớp PHỦ KÍN khung (cạnh ngắn chạm mép, chiều kia tràn và bị khung cắt). */
export function coPhuKhung(tiLeKhung: number, tiLeAnh: number | null): number | null {
  if (!tiLeAnh || !(tiLeAnh > 0) || !(tiLeKhung > 0)) return null;
  return Math.ceil(Math.max(100, (100 * tiLeKhung) / tiLeAnh) * 10 - 1e-9) / 10;
}

/**
 * ĐƯA MỘT LỚP ĐỜI 1 LÊN ĐỜI 2 mà KHÔNG đổi một pixel nhìn thấy: `heightPercent` và mọi mốc của
 * kênh cỡ được kẹp về cỡ HIỆU DỤNG của đời 1 (`tranCaoDoi1` — trần mà người gọi đã tính từ tỉ lệ
 * ảnh). Lớp đã đời 2, hay không phải khung hình, ⇒ `{}`.
 *
 * Người gọi TRỘN patch này TRƯỚC patch cỡ của mình: `{ ...lenDoi2(ov, tran), ...patch }`.
 */
export function lenDoi2<T extends { type: string; luatCo?: number; heightPercent?: number; duongCong?: Record<string, unknown> }>(
  ov: T,
  tranCaoDoi1: number,
): Partial<T> {
  if (laDoi2(ov) || (ov.type !== 'image' && ov.type !== 'video')) return {};
  const tran = Number.isFinite(tranCaoDoi1) && tranCaoDoi1 > 0 ? tranCaoDoi1 : TRAN_DOI_1.cao;
  const out: Partial<T> = { luatCo: LUAT_CO_MOI } as Partial<T>;
  if (ov.heightPercent !== undefined) {
    (out as { heightPercent?: number }).heightPercent = Math.min(ov.heightPercent, tran);
  } else if (CO_MAC_DINH_PHAN_TRAM > tran) {
    (out as { heightPercent?: number }).heightPercent = tran;
  }
  const co = ov.duongCong?.co;
  if (Array.isArray(co) && co.length > 0) {
    (out as { duongCong?: Record<string, unknown> }).duongCong = {
      ...ov.duongCong,
      co: kepDuongCong(co as DiemMoc[], tran),
    };
  }
  return out;
}

/**
 * KẸP MỘT ĐƯỜNG CONG về `min(đường, tran)` mà KHÔNG đổi dáng giữa hai mốc (soát chéo 13/09).
 *
 * Bản đầu kẹp TỪNG MỐC: đường [0 s: 18 → 4 s: 5] với trần 11,07 thành [11,07 → 5] — cỡ nhìn thấy vốn
 * đứng yên ở 11,07 tới giây 2,65 rồi mới co, nay co ngay từ giây 0: ở giây 1 lớp nhỏ đi từ 378×213
 * xuống 326×183 px, trên một khoảng người dựng không hề chạm. Phép đúng là cắt đường tại chỗ nó cắt
 * NGƯỠNG:
 *   · `hold` — kẹp từng mốc là ĐÚNG (đoạn là hằng);
 *   · `linear` — chèn một mốc tại giao điểm ⇒ ĐÚNG tuyệt đối (min của đường thẳng với hằng là hai
 *     đoạn thẳng);
 *   · `ease` (smoothstep) — phần dưới ngưỡng không còn là MỘT đoạn ease ⇒ lấy 32 mẫu nối thẳng. Sai số
 *     ≤ 6/(8·32²) ≈ 0,07 % biên độ của đoạn — dưới 1 px ở 1080 dòng cho mọi biên độ ≤ 100 %.
 * Giao điểm tìm bằng CHÍNH `giaTriTai` (chia đôi 50 lượt), không chép công thức nội suy.
 *
 * MỌI MỐC CHÈN CÁCH HAI MỐC GỐC ≥ `KHOANG_CHEN` (soát lại 13/09). Người đọc nào cũng chạy `chuanHoa`,
 * và nó GỘP hai mốc cách nhau < 1 ms (mốc sau thắng). Bản trước rải 32 mẫu ease đều trên đoạn dưới
 * ngưỡng bất kể đoạn ấy dài bao nhiêu: một cú «bật» cỡ trong một khung 60 fps cắt ngưỡng sau 8 ms ⇒
 * mẫu cách nhau 0,25 ms ⇒ gộp dây chuyền nuốt luôn mốc gốc ⇒ lớp phình dần suốt 3 s người dựng không
 * chạm (giây 1,5: cao 5 → 8,03). Đo trên 3 000 đường ngẫu nhiên: 288 mốc gốc mất, lệch tới 46,7 điểm %.
 * Nay: số mẫu theo độ dài đoạn (≤ 32, cách nhau ≥ `KHOANG_CHEN`), giao điểm bị đẩy vào trong đoạn
 * ≥ `KHOANG_CHEN` tính từ hai đầu — cái giá là góc gãy lệch ≤ 1,2 ms, dưới 1/10 khung 60 fps; đoạn
 * ngắn hơn 2 lần khoảng ấy thì không chèn gì (kẹp từng mốc, sai số nằm trọn trong ≤ 2,4 ms).
 */
/** 1,2 ms: trên sàn gộp 1 ms của `chuanHoa` một khoảng đủ cho phép làm tròn 4 chữ số và sai số dấu phẩy động. */
const KHOANG_CHEN = 0.0012;

/**
 * HM-FC-09 — đoạn BEZIER có điểm mẫu vượt trần mà không nằm trọn trên trần ⇒ trải thành chính mười
 * hai khúc thẳng của nó (`moRongBezier`) rồi để vòng dưới kẹp như `linear`: đúng tuyệt đối, vì đoạn
 * bezier VỐN là đường gấp khúc ấy. «Nảy» có thể cắt trần ở giữa đoạn dù HAI mốc đều dưới trần — hỏi
 * hai đầu mút (như vòng dưới) là để lọt. Mẫu cách mẫu trước < `KHOANG_CHEN` bị bỏ (cùng lẽ ghi ở
 * khối chú thích trên: `chuanHoa` của người đọc sẽ gộp dây chuyền). Không bezier ⇒ chính mảng vào.
 */
function traiBezierVuotTran(ds: DiemMoc[], tran: number): DiemMoc[] {
  if (!ds.some((d) => d.kieu === 'bezier')) return ds;
  const ra: DiemMoc[] = [];
  ds.forEach((a, i) => {
    const b = ds[i + 1];
    const ct = b && a.kieu === 'bezier' ? cucTriDuongCong([a, b]) : null;
    if (!ct || ct.cao <= tran || ct.thap >= tran) {
      ra.push(a);
      return;
    }
    for (const d of moRongBezier([a, b]).slice(0, -1)) {
      const cuoi = ra[ra.length - 1];
      if (cuoi && d.tSec - cuoi.tSec < KHOANG_CHEN) continue;
      ra.push(d);
    }
  });
  return ra;
}

export function kepDuongCong(diem: readonly DiemMoc[], tran: number): DiemMoc[] {
  const ds = traiBezierVuotTran(chuanHoa(diem), tran);
  const kep = (d: DiemMoc): DiemMoc => ({ ...d, giaTri: Math.min(d.giaTri, tran) });
  if (ds.length < 2) return ds.map(kep);
  const ra: DiemMoc[] = [];
  const day = (d: DiemMoc) => {
    const cuoi = ra[ra.length - 1];
    if (cuoi && Math.abs(cuoi.tSec - d.tSec) < 1e-9) ra[ra.length - 1] = d;
    else ra.push(d);
  };
  const linear = (d: DiemMoc): DiemMoc => {
    const { kieu: _bo, ...conLai } = d;
    return conLai;
  };
  for (let i = 0; i < ds.length - 1; i += 1) {
    const a = ds[i];
    const b = ds[i + 1];
    const kieu = a.kieu ?? 'linear';
    const aTren = a.giaTri > tran;
    const bTren = b.giaTri > tran;
    if (kieu === 'hold' || aTren === bTren) {
      day(kep(a));
      continue;
    }
    const doan = [a, b];
    let lo = a.tSec;
    let hi = b.tSec;
    for (let k = 0; k < 50; k += 1) {
      const giua = (lo + hi) / 2;
      const tren = giaTriTai(doan, giua) > tran;
      if (tren === aTren) lo = giua;
      else hi = giua;
    }
    if (b.tSec - a.tSec < 2 * KHOANG_CHEN) {
      day(kep(a));
      continue;
    }
    const tCat = Math.min(b.tSec - KHOANG_CHEN, Math.max(a.tSec + KHOANG_CHEN, (lo + hi) / 2));
    if (kieu === 'linear') {
      day(kep(a));
      day({ tSec: tCat, giaTri: tran });
      continue;
    }
    /* ease: đoạn [a, tCat] hoặc [tCat, b] — phần DƯỚI ngưỡng — lấy mẫu nối thẳng; phần trên là hằng. */
    const soMau = (dai: number) => Math.max(1, Math.min(32, Math.floor(dai / KHOANG_CHEN)));
    if (aTren) {
      day(linear(kep(a)));
      day({ tSec: tCat, giaTri: tran });
      const MAU = soMau(b.tSec - tCat);
      for (let k = 1; k < MAU; k += 1) {
        const t = tCat + ((b.tSec - tCat) * k) / MAU;
        day({ tSec: t, giaTri: Math.min(tran, giaTriTai(doan, t)) });
      }
    } else {
      day(linear(a));
      const MAU = soMau(tCat - a.tSec);
      for (let k = 1; k < MAU; k += 1) {
        const t = a.tSec + ((tCat - a.tSec) * k) / MAU;
        day({ tSec: t, giaTri: Math.min(tran, giaTriTai(doan, t)) });
      }
      day({ tSec: tCat, giaTri: tran });
    }
  }
  day(kep(ds[ds.length - 1]));
  return ra;
}
