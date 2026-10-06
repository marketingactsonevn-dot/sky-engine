/**
 * HAI KIỂU CHUYỂN CẢNH RIÊNG CỦA SKY — «tim» và «loesang» (HM-FC-13 lát B).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KHÔNG DÙNG KIỂU `custom` CỦA XFADE (tham số `expr`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cách thẳng nhất là đưa phương trình trái tim vào biểu thức của xfade. Đo 24/09 trên sidecar
 * 8.1.2 (hai nguồn 1080p30, cửa sổ 1 s = 30 khung, `-f null`, máy tải 29–60): **8,9–12,3 s** thời
 * gian thật — ~0,3–0,4 s MỖI KHUNG, vì biểu thức được tính cho TỪNG ĐIỂM của cả ba mặt phẳng ở khổ thật
 * (3,1 triệu lượt mỗi khung). `circleopen` có sẵn cùng bàn: 0,21 s. 4K là ×4 nữa.
 *
 * Cách ở đây: tính HÌNH TRÁI TIM ở khổ NHỎ (¼ cạnh, trần 480 px) bằng `geq`, phóng song tuyến lên khổ
 * thật (mép mềm tự nhiên — khử răng cưa miễn phí), rồi `maskedmerge` A/B theo mặt nạ ấy. Cùng bàn đo:
 * **0,43–0,50 s** cho cả lệnh (≈ +8–10 ms mỗi khung cửa sổ so với `circleopen`) — rẻ hơn ~20–40 lần.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỒ THỊ CỬA SỔ — CÙNG HỢP ĐỒNG THỜI GIAN VỚI `xfade`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `xfade` hứa: ra = A[0, offset) · trộn(A[offset, lenA), B[0, d)) · B[d, hết) — dài lenA + lenB − d.
 * Đồ thị ở đây giữ đúng lời hứa ấy bằng `split → trim → concat`: ba khúc nối lại, khúc giữa là phép
 * trộn riêng. Đo 24/09: khúc đầu rỗng (offset 0) và khúc cuối rỗng (d = lenB) đều chạy, đủ khung.
 * `maskedmerge` KHÔNG có tuỳ chọn `shortest` và chạy tới đầu vào DÀI NHẤT (đo: mặt nạ dài hơn cửa sổ
 * 0,2 s ⇒ file dài thêm 6 khung) ⇒ mặt nạ bị CẮT về `floor(d·fps)` khung — không bao giờ dài hơn cửa
 * sổ; thiếu thì khung mặt nạ cuối được lặp (tim đã phủ kín / loé đã tắt — vô hại).
 *
 * Mọi nhãn trong đồ thị mang tiền tố `cc_` để không va nhãn của người gọi.
 *
 * FILE THUẦN, KHÔNG IMPORT `ffmpegArgs.ts` (nó import file này): phép in số được TRUYỀN VÀO (`DoNghe`)
 * — một phép `num`, không bản chép.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PRORES 10-BIT — CHỈ BA MẮT LỌC ĐƯỢC ĐỨNG TRÊN ĐƯỜNG HÌNH CHÍNH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mảnh ProRes tới mối nối ở yuv422p10le. Đo 24/09 (`-loglevel verbose`, dòng `auto_scale`):
 *   · `maskedmerge`, `lutyuv`, `split`/`trim`/`concat` giữ nguyên yuv422p10le;
 *   · `xfade` không nhận 4:2:2 ⇒ đổi sang yuv444p10le (vẫn 10-bit — đường cũ của mọi kiểu xfade);
 *   · NHƯNG `xfade` + `lutyuv` + `maskedmerge` cùng một đồ thị ⇒ ffmpeg chọn yuv444p **8-bit** cho cả
 *     chuỗi; `fade` màu trắng trên 10-bit ⇒ đổi qua **rgb24**. Hai đường ấy bị loại.
 * Nên «loesang» KHÔNG dùng `xfade`: phép hoà tan cũng là một `maskedmerge` với mặt nạ đều (dốc T/d).
 * `check:cut:chuyencanh` khối G dò đúng các dòng `auto_scale` này trên mảnh ProRes thật.
 *
 * HÌNH TRÁI TIM: đường cong đại số công khai (x² + y² − 1)³ − x²y³ = 0 — không dịch mã của repo nào.
 */
import type { KieuChuyenCanh, KieuChuyenCanhRieng } from './types';

/** Hai kiểu riêng — MỘT danh sách; `KIEU_CHUYEN_CANH` (engine/types.ts) liệt kê chúng ở cuối. */
export const KIEU_CHUYEN_CANH_RIENG: readonly KieuChuyenCanhRieng[] = ['tim', 'loesang'];

export function laKieuRieng(kieu: KieuChuyenCanh): kieu is KieuChuyenCanhRieng {
  return kieu === 'tim' || kieu === 'loesang';
}

/** Hằng — MỘT chỗ. ĐỔI CÔNG THỨC THÌ ĐỔI TÊN KIỂU (ô con dấu nhóm chỉ mang tên). */
export const CHUYEN_CANH_RIENG = {
  /** Mặt nạ tim tính ở 1/`chiaMatNa` cạnh khung… */
  chiaMatNa: 4,
  /** …nhưng cạnh ngang không quá chừng này (4K vẫn chỉ tính 480 điểm ngang). */
  matNaToiDa: 480,
  /** Bán kính NHỎ NHẤT của đường tim quanh tâm (0; `tamY`) — tính số 24/09 trên 3 600 hướng: 0,862. */
  banKinhTimNhoNhat: 0.862,
  /** Tâm nhìn của trái tim (đường cong trải y ∈ [−1; 1,236] ⇒ giữa ≈ 0,1) đặt vào tâm khung. */
  tamY: 0.1,
  /** Tim phủ kín khung khi tiến độ ≥ 0,85 — khung cuối cửa sổ (q = 1 − 1/(fps·d)) kín từ d ≥ 0,22 s @30. */
  phuKinTai: 0.85,
  /** Loé sáng: đỉnh trắng ở 35 % cửa sổ — lên nhanh, tắt chậm (ánh đèn loé rồi dịu). */
  dinhLoe: 0.35,
} as const;

/** Khổ + nhịp khung của mối nối — cả hai đầu vào đã chuẩn hoá về đúng khổ này. */
export interface KhungNoi {
  rong: number;
  cao: number;
  fps: number;
}

/** Đồ nghề truyền vào từ `ffmpegArgs.ts` — xem đầu file. */
export interface DoNghe {
  num: (value: number) => string;
}

/** Khổ chẵn ≥ 2 — cùng phép `chan` của `nenMo.ts` (khổ nhóm gộp làm tròn đúng thế). */
function chanSo(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

/**
 * Biểu thức `geq` (0…255) của mặt nạ tim tại khung có thời điểm `T` trong cửa sổ dài `d`.
 * `X/W`, `Y/H` là toạ độ CHUẨN HOÁ của từng mặt phẳng, nên mặt sắc độ (nửa khổ) ra cùng hình với
 * mặt sáng. `tiLe` = rộng/cao của khung RA (khổ mặt nạ có thể lệch vài phần nghìn do làm tròn chẵn).
 */
function bieuThucTim(d: number, tiLe: number, cu: DoNghe): string {
  const { banKinhTimNhoNhat, phuKinTai, tamY } = CHUYEN_CANH_RIENG;
  /* Thang tim tại q = 1: nửa đường chéo khung / bán kính nhỏ nhất / ngưỡng phủ kín. */
  const thang = Math.hypot(tiLe, 1) / 2 / banKinhTimNhoNhat / phuKinTai;
  const k = cu.num(thang / Math.max(0.001, d));
  const ar = cu.num(tiLe);
  return (
    `st(0,max(T*${k},0.0001));` +
    `st(1,(X/W-0.5)*${ar}/ld(0));` +
    `st(2,(0.5-Y/H)/ld(0)+${cu.num(tamY)});` +
    `st(3,ld(1)*ld(1)+ld(2)*ld(2)-1);` +
    `255*lte(ld(3)*ld(3)*ld(3)-ld(1)*ld(1)*ld(2)*ld(2)*ld(2),0)`
  );
}

/** Biểu thức `geq` (0…255, như nhau mọi điểm) của phép hoà tan A → B: dốc thẳng T/d. */
function bieuThucHoa(d: number, cu: DoNghe): string {
  return `255*clip(T/${cu.num(Math.max(0.001, d))},0,1)`;
}

/**
 * Biểu thức `geq` (0…255, như nhau mọi điểm) của độ trắng loé sáng: lên êm (smoothstep) tới đỉnh ở
 * `dinhLoe`, rồi dịu êm về 0 ở cuối cửa sổ.
 */
function bieuThucLoe(d: number, cu: DoNghe): string {
  const dinh = CHUYEN_CANH_RIENG.dinhLoe;
  const u = `(T/${cu.num(Math.max(0.001, d))})`;
  const len = `clip(${u}/${cu.num(dinh)},0,1)`;
  const xuong = `clip((1-${u})/${cu.num(1 - dinh)},0,1)`;
  return `st(0,if(lt(${u},${cu.num(dinh)}),${len},${xuong}));255*ld(0)*ld(0)*(3-2*ld(0))`;
}

/**
 * Chuỗi lọc của một chuyển cảnh riêng: từ hai nhãn vào `vaoA`/`vaoB` (hai luồng CÙNG khổ, cùng fps)
 * tới nhãn ra `ra`. `offset = lenA − d`, đúng nghĩa của `xfade`.
 */
export function chuoiChuyenCanhRieng(
  kieu: KieuChuyenCanhRieng,
  vaoA: string,
  vaoB: string,
  ra: string,
  d: number,
  offset: number,
  khung: KhungNoi,
  cu: DoNghe,
): string[] {
  const { num } = cu;
  const w = chanSo(khung.rong);
  const h = chanSo(khung.cao);
  const fps = num(khung.fps);
  const dd = num(d);
  const off = num(offset);
  /* Số khung của mặt nạ: KHÔNG BAO GIỜ dài hơn cửa sổ (xem đầu file). */
  const soKhung = Math.max(1, Math.floor(d * khung.fps + 1e-6));
  const chains = [
    `[${vaoA}]split[cc_a0][cc_a1]`,
    `[cc_a0]trim=end=${off},setpts=PTS-STARTPTS[cc_atruoc]`,
    `[cc_a1]trim=start=${off},setpts=PTS-STARTPTS[cc_acs]`,
    `[${vaoB}]split[cc_b0][cc_b1]`,
    `[cc_b0]trim=end=${dd},setpts=PTS-STARTPTS[cc_bcs]`,
    `[cc_b1]trim=start=${dd},setpts=PTS-STARTPTS[cc_bsau]`,
  ];
  if (kieu === 'tim') {
    const { chiaMatNa, matNaToiDa } = CHUYEN_CANH_RIENG;
    const mw = chanSo(Math.min(matNaToiDa, w / chiaMatNa));
    const mh = chanSo((mw * h) / w);
    const e = bieuThucTim(d, w / h, cu);
    chains.push(
      `color=c=black:s=${mw}x${mh}:r=${fps}:d=${dd},trim=end_frame=${soKhung},format=yuv420p,` +
        `geq=lum='${e}':cb='${e}':cr='${e}',scale=${w}:${h}:flags=bilinear[cc_mn]`,
      `[cc_acs][cc_bcs][cc_mn]maskedmerge[cc_cs]`,
    );
  } else {
    /* Mặt nạ đều (mọi điểm cùng một số) dựng ở 16×16 rồi phóng — `geq` chỉ tính 384 điểm mỗi khung. */
    const matNaDeu = (bieuThuc: string, nhan: string) =>
      `color=c=black:s=16x16:r=${fps}:d=${dd},trim=end_frame=${soKhung},format=yuv420p,` +
      `geq=lum='${bieuThuc}':cb='${bieuThuc}':cr='${bieuThuc}',scale=${w}:${h}:flags=neighbor[${nhan}]`;
    /* TẤM TRẮNG DỰNG TỪ CHÍNH LUỒNG HÌNH (`lutyuv`) nên mang đúng khổ điểm ảnh của nó ở mọi độ sâu bit:
       `maxval`/`minval` của `lutyuv` là thang VIDEO (8-bit: Y 16–235, sắc 16–240) ⇒ Y = trắng video,
       sắc = (min + max)/2 = trung tính (128 · 512). */
    chains.push(
      matNaDeu(bieuThucHoa(d, cu), 'cc_mh'),
      `[cc_acs][cc_bcs][cc_mh]maskedmerge,split[cc_hoa][cc_hoa2]`,
      `[cc_hoa2]lutyuv=y=maxval:u=(minval+maxval)/2:v=(minval+maxval)/2[cc_trang]`,
      matNaDeu(bieuThucLoe(d, cu), 'cc_mn'),
      `[cc_hoa][cc_trang][cc_mn]maskedmerge[cc_cs]`,
    );
  }
  chains.push(`[cc_atruoc][cc_cs][cc_bsau]concat=n=3:v=1:a=0[${ra}]`);
  return chains;
}
