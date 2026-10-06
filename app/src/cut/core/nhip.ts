/**
 * NHỊP NHẠC — phần THUẦN của «Highlight tự động» (mũi C, phiên 3, 23/08/2026).
 *
 * Không DOM, không store, không React, không fetch: gate `scripts/cut/verify-highlight.ts` chạy
 * đúng những hàm dưới đây dưới Node. Phần bẩn (đọc file, giải mã âm thanh, gọi engine) nằm ở
 * `services/nhipService.ts`; phần chấm điểm cảnh nằm ở `core/chonCanh.ts`.
 *
 * HAI ĐIỀU LÀ HỢP ĐỒNG CỦA TÍNH NĂNG, KHÔNG PHẢI CHI TIẾT:
 *
 *   1. MỐC NHỊP LÀ GỢI Ý. `tinCay` phải hiện ra mặt người dựng, ô gõ tay BPM phải có, và bản
 *      nháp chỉ là bản nháp — sửa tiếp trên timeline là ĐƯỜNG ĐI BÌNH THƯỜNG của tính năng,
 *      không phải lối thoát khi máy đoán sai. Nhạc cưới có rubato, intro không trống, tempo đổi
 *      giữa bài; không con số nào ở đây bảo đảm được điều ngược lại.
 *   2. ĐIỂM CẮT RƠI ĐÚNG NHỊP LÀ BẤT BIẾN, và nó được giữ bằng CẤU TRÚC chứ không bằng phép
 *      làm tròn: mọi mốc thời gian của bản nháp đều sinh ra từ chính mảng `nhip[]`, nên sai số
 *      duy nhất là sai số dấu phẩy động của phép trừ hai số thực (~1e-13 s). Bất kỳ ai sau này
 *      thêm một phép cộng «cho tròn» vào đây là phá đúng cái bất biến ấy.
 */

/** Kết quả dò nhịp — cùng hình dạng JSON mà `POST /nhip` (engine/retouch/nhip.py) trả về. */
export interface PhanTichNhac {
  /** Nhịp/phút. 0 = KHÔNG đo được (file câm, quá ngắn) — không phải «chậm». */
  bpm: number;
  /**
   * 0..1 — đỉnh tự tương quan đã chuẩn hoá. PHẢI HIỆN RA MẶT, xem điều 1 ở đầu file.
   * Click track dựng bằng máy cho 0,95–1,00; nhiễu trắng cho < 0,3; nhạc thật nằm ở giữa.
   */
  tinCay: number;
  /** Mốc nhịp, GIÂY tính từ đầu FILE NHẠC (không phải từ đầu timeline). Đã gióng pha. */
  nhip: number[];
  /** Nhịp mạnh (downbeat) mỗi 4 nhịp — ĐOÁN, người dựng sửa được. Tập con của `nhip`. */
  nhipManh: number[];
  /** Độ dài đoạn nhạc đã phân tích, giây. */
  thoiLuong: number;
}

/**
 * Ngưỡng «nhịp đều» của `tinCay` — dưới ngưỡng này chip tin cậy đổi màu cảnh báo (dải Highlight) và hộp
 * recap nói trước rằng vài cú cắt có thể lệch (HM-AI-06 — một con số cho cả hai công cụ, không hai).
 */
export const TIN_CAY_NHIP_DEU = 0.6;

/*
 * BẢN VẼ CÓ MỘT KIỂU `NhapHighlight` GOM (doDaiDich · canh[] · nhacId) — CỐ Ý KHÔNG DỰNG.
 *
 * Đọc mã thật rồi mới bỏ: cái duy nhất tiêu thụ bản nháp là `dungNhapHighlight`, và nó cần đúng
 * hai mảng song song (`moc`, `doDaiCanh`) cùng kho ứng viên. Một struct gom thêm hai trường
 * (`doDaiDich`, `nhacId`) mà không hàm nào đọc là hai trường sẽ lệch với sự thật vào ngày đầu
 * tiên có người sửa một bên — đúng cái §C-8 cấm («không hai nguồn sự thật cho một con số»).
 * `raiTheoNhip` trả thẳng hai mảng ấy; ai cần gom thì gom ở chỗ gọi.
 *
 * Cùng lẽ ấy: độ dài đích của reel CHỈ sống ở `DoDaiDichHL` (`cut/services/highlightSettings.ts`,
 * `'30' | '60' | '90' | 'nhac'`) — đừng khai lại một bảng độ dài ở đây.
 */

/**
 * Số nhịp ít nhất cho một cảnh. Hai nhịp ở 120 BPM là 1,0 s — dưới ngần ấy thì không còn là
 * một cảnh, là một cú nháy, và người xem không kịp đọc khuôn mặt ai trong khung.
 */
export const NHIP_TOI_THIEU_MOT_CANH = 2;

/**
 * Cung bậc của một reel, theo tỉ lệ tiến độ. Đoạn mở CHẬM (8 nhịp/cảnh) cho người xem vào
 * chuyện; giữa bài 4 nhịp; cao trào 2 nhịp. Đây là quy ước dựng phim, không phải hằng số đo
 * được — người dựng đổi tiếp trên timeline, và đó là hợp đồng (điều 1 ở đầu file).
 */
const CUNG_BAC: ReadonlyArray<{ den: number; nhip: number }> = [
  { den: 0.25, nhip: 8 },
  { den: 0.7, nhip: 4 },
  { den: 1.0, nhip: 2 },
];

/**
 * Lưới nhịp ĐỀU dựng từ một BPM gõ tay.
 *
 * Đường này tồn tại vì hai ca thật, không phải để cho đủ bộ: (a) engine chưa dậy / không có cờ
 * `doNhip` — Fast Cut vẫn phải dựng được highlight; (b) máy đoán sai và người dựng gõ đè BPM.
 * Trả mảng rỗng khi bpm ≤ 0 — không bịa lưới, cùng luật với engine.
 */
export function luoiNhipDeu(bpm: number, phaGiay: number, thoiLuong: number): number[] {
  if (!Number.isFinite(bpm) || bpm <= 0 || !Number.isFinite(thoiLuong) || thoiLuong <= 0) return [];
  const chuKy = 60 / bpm;
  if (!Number.isFinite(chuKy) || chuKy <= 0) return [];
  let pha = Number.isFinite(phaGiay) ? phaGiay : 0;
  // Kéo pha về khoảng [0, chuKy) — gõ 3,7 s cho bài 120 BPM nghĩa là lệch 0,2 s, không phải
  // «bỏ 3,7 giây đầu». Đây là chỗ dễ hiểu nhầm nhất của ô nhập pha.
  pha = ((pha % chuKy) + chuKy) % chuKy;
  const ra: number[] = [];
  for (let t = pha; t <= thoiLuong + 1e-9; t += chuKy) ra.push(t);
  return ra;
}

/** Chỉ số mốc nhịp gần `t` nhất. -1 khi lưới rỗng. Tìm nhị phân: lưới có thể vài nghìn mốc. */
export function chiSoNhipGanNhat(nhip: readonly number[], t: number): number {
  if (nhip.length === 0) return -1;
  let lo = 0;
  let hi = nhip.length - 1;
  while (lo < hi) {
    const giua = (lo + hi) >> 1;
    if (nhip[giua] < t) lo = giua + 1;
    else hi = giua;
  }
  // `lo` là mốc đầu tiên ≥ t; mốc trước nó có thể gần hơn.
  if (lo > 0 && Math.abs(nhip[lo - 1] - t) <= Math.abs(nhip[lo] - t)) return lo - 1;
  return lo;
}

/**
 * Khoảng cách từ `t` tới mốc nhịp gần nhất, MILI GIÂY. `Infinity` khi lưới rỗng.
 *
 * Đây là cây thước của phép nghiệm thu «mọi điểm cắt lệch nhịp ≤ 50 ms», và nó nằm trong mã
 * sản phẩm chứ không trong gate: một cây thước chỉ sống trong file kiểm là một cây thước không
 * ai chạy lại được khi nghi ngờ.
 */
export function lechNhipMs(nhip: readonly number[], t: number): number {
  const i = chiSoNhipGanNhat(nhip, t);
  return i < 0 ? Number.POSITIVE_INFINITY : Math.abs(nhip[i] - t) * 1000;
}

/**
 * Bao nhiêu nhịp kể từ `b0` thì gần `doDaiDich` giây nhất.
 *
 * Chọn theo KHOẢNG CÁCH chứ không cắt cụt: một bản 60 s đích mà lưới cho 59,5 hoặc 60,5 thì
 * lấy cái gần hơn — cắt cụt luôn cho ra bản ngắn hơn đích một cách có hệ thống.
 */
export function soNhipChoDoDai(nhip: readonly number[], b0: number, doDaiDich: number): number {
  if (b0 < 0 || b0 >= nhip.length - 1 || doDaiDich <= 0) return 0;
  const goc = nhip[b0];
  let k = 0;
  while (b0 + k + 1 < nhip.length && nhip[b0 + k + 1] - goc <= doDaiDich) k += 1;
  if (b0 + k + 1 >= nhip.length) return k;
  const duoi = nhip[b0 + k] - goc;
  const tren = nhip[b0 + k + 1] - goc;
  return Math.abs(tren - doDaiDich) < Math.abs(doDaiDich - duoi) ? k + 1 : k;
}

/**
 * Chia `soNhip` nhịp thành các cảnh theo cung bậc chậm → nhanh.
 *
 * `tranNhipMotCanh` là TRẦN THẬT SỰ CÓ CĂN CỨ, không phải một tuỳ chọn: nó đến từ đoạn tư liệu
 * DÀI NHẤT mà nguồn có. Không có trần này thì kế hoạch xin một cảnh 8 nhịp (4 s ở 120 BPM)
 * trong khi clip dài nhất chỉ 2 s, và lúc rải sẽ phải cắt ngắn cảnh đó — tức phá đúng bất biến
 * «điểm cắt rơi đúng nhịp», âm thầm, ở đúng chỗ không ai nhìn.
 *
 * Tổng trả về LUÔN bằng `soNhip` (có phép thử canh). Cảnh cuối được gộp khi lẻ ra dưới hai nhịp.
 */
export function keHoachNhip(soNhip: number, tranNhipMotCanh = 8): number[] {
  const tong = Math.floor(soNhip);
  const tran = Math.max(NHIP_TOI_THIEU_MOT_CANH, Math.floor(tranNhipMotCanh));
  if (!Number.isFinite(tong) || tong < NHIP_TOI_THIEU_MOT_CANH) return [];

  const ra: number[] = [];
  let con = tong;
  while (con > 0) {
    const tienDo = (tong - con) / tong;
    const bac = CUNG_BAC.find((b) => tienDo < b.den) ?? CUNG_BAC[CUNG_BAC.length - 1];
    let dai = Math.min(bac.nhip, tran, con);
    // Đừng để lại một mẩu dưới hai nhịp: nuốt nó vào chính cảnh này (cảnh dài thêm một nhịp
    // vẫn nằm trên lưới, còn một cảnh 1 nhịp thì là cú nháy — xem NHIP_TOI_THIEU_MOT_CANH).
    if (con - dai > 0 && con - dai < NHIP_TOI_THIEU_MOT_CANH) dai = con;
    ra.push(dai);
    con -= dai;
  }
  return ra;
}

/**
 * Số nhịp TỐI ĐA cho một cảnh sao cho MỌI khoảng ngần ấy nhịp trong đoạn sắp dùng đều vừa
 * `doDaiToiDa` — tức đoạn tư liệu dài nhất đang có.
 *
 * VÌ SAO KHÔNG TÍNH BẰNG `k · 60/BPM`, VÀ VÌ SAO KHÔNG CHỈ ĐO Ở MỘT CHỖ: lưới dò từ nhạc thật
 * KHÔNG đều — trên bài có rubato, một khoảng 8 nhịp ở đoạn chậm dài hơn hẳn 8 nhịp ở đoạn
 * nhanh. Đo đúng một khoảng ở đầu bài rồi coi là trần cho cả bài là để dành một cảnh không có
 * ứng viên nào đủ dài ở giữa chừng, và lúc ấy chỗ ấy thành một KHE TRỐNG trên timeline. Trần
 * đúng là trần của khoảng DÀI NHẤT trong tầm dùng.
 *
 * Trả ít nhất `NHIP_TOI_THIEU_MOT_CANH` — dưới ngần ấy thì tư liệu không đủ cho bất cứ kế hoạch
 * nào, và người gọi phải nói ra chuyện đó chứ không phải nhận về số 0 rồi im lặng dựng rỗng.
 */
export function nhipToiDaVua(
  nhip: readonly number[],
  b0: number,
  soNhipDich: number,
  doDaiToiDa: number,
  tranCung = 8,
): number {
  const het = Math.min(nhip.length - 1, b0 + Math.max(0, Math.floor(soNhipDich)));
  let tot = NHIP_TOI_THIEU_MOT_CANH;
  for (let k = NHIP_TOI_THIEU_MOT_CANH; k <= tranCung; k += 1) {
    let vua = false;
    let daiNhat = 0;
    for (let i = b0; i + k <= het; i += 1) {
      vua = true;
      daiNhat = Math.max(daiNhat, nhip[i + k] - nhip[i]);
    }
    if (!vua || daiNhat > doDaiToiDa) break;
    tot = k;
  }
  return tot;
}

/**
 * Kế hoạch nhịp → mốc thời gian trên timeline + độ dài từng cảnh.
 *
 * MỌI SỐ Ở ĐÂY LÀ HIỆU CỦA HAI PHẦN TỬ `nhip[]`, không phải tích của BPM với một số đếm: lưới
 * dò từ nhạc thật không đều tuyệt đối, và nhân BPM ra là dựng một lưới THỨ HAI rồi tin nó.
 */
export function raiTheoNhip(
  nhip: readonly number[],
  b0: number,
  keHoach: readonly number[],
): { moc: number[]; doDaiCanh: number[] } {
  const moc: number[] = [];
  const doDaiCanh: number[] = [];
  if (b0 < 0 || b0 >= nhip.length) return { moc, doDaiCanh };
  const goc = nhip[b0];
  let b = b0;
  for (const dai of keHoach) {
    if (b + dai >= nhip.length) break;
    moc.push(nhip[b] - goc);
    doDaiCanh.push(nhip[b + dai] - nhip[b]);
    b += dai;
  }
  return { moc, doDaiCanh };
}

/**
 * Mốc nhịp MẠNH đầu tiên nằm ở hoặc sau `tuGiay` — chỗ vào nhạc của bản nháp.
 *
 * Vào bằng downbeat chứ không bằng nhịp bất kỳ: vào giữa ô nhịp thì cả bản nháp lệch pha với
 * câu nhạc, và đó là thứ tai nghe ra ngay dù mọi cú cắt vẫn đúng nhịp. Không có downbeat nào
 * (bài quá ngắn) thì lùi về mốc nhịp thường — suy giảm, không sập (§C-9).
 */
export function chiSoVaoNhac(phanTich: PhanTichNhac, tuGiay = 0): number {
  const { nhip, nhipManh } = phanTich;
  if (nhip.length === 0) return -1;
  const uuTien = nhipManh.length > 0 ? nhipManh : nhip;
  const chon = uuTien.find((t) => t >= tuGiay - 1e-9) ?? uuTien[0];
  return chiSoNhipGanNhat(nhip, chon);
}

/**
 * Đọc JSON của engine thành `PhanTichNhac`, hoặc `null` nếu hình dạng sai.
 *
 * Kiểm ở đây chứ không tin thẳng: đây là ranh giới giữa hai tiến trình, và một engine phiên bản
 * khác trả thiếu một trường sẽ thành `NaN` chạy suốt xuống `timelineStart` — đúng loại lỗi mà
 * `setVideoDuration` đã phải học một lần (`Infinity` từ `<video>` làm trắng cả app).
 */
export function docPhanTich(raw: unknown): PhanTichNhac | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const so = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  const mang = (v: unknown): number[] | null =>
    Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x))
      ? (v as number[])
      : null;

  const bpm = so(o.bpm);
  const tinCay = so(o.tinCay);
  const thoiLuong = so(o.thoiLuong);
  const nhip = mang(o.nhip);
  const nhipManh = mang(o.nhipManh);
  if (bpm === null || tinCay === null || thoiLuong === null || nhip === null || nhipManh === null) {
    return null;
  }
  // Lưới phải TĂNG NGHIÊM NGẶT — một lưới lộn xộn cho ra clip có độ dài âm, và `<video>` nuốt
  // nó im lặng rồi vẽ một clip rộng 0 px mà không ai hiểu vì sao.
  for (let i = 1; i < nhip.length; i += 1) if (!(nhip[i] > nhip[i - 1])) return null;
  return {
    bpm,
    tinCay: Math.min(1, Math.max(0, tinCay)),
    nhip,
    nhipManh,
    thoiLuong,
  };
}
