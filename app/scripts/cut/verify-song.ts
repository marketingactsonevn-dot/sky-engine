/**
 * GATE: DẢI SÓNG ÂM THẬT TRÊN TIMELINE (mũi F1, 30/08/2026).
 *
 *   npm run check:cut:song
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖI GATE NÀY SINH RA ĐỂ CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Trước mũi F1, sóng dưới khối nhạc là MỘT MẢNG 40 SỐ CỐ ĐỊNH (`WAVEFORM_HEIGHTS_PCT`) vẽ giống
 * hệt nhau cho mọi bed, và chính mã ghi «Decoration only». Nó không nói dối ai vì không ai tin
 * nó. Cái nguy hiểm là bản THẬT: một dải sóng trông thật mà LỆCH GIỜ thì người dựng sẽ cắt theo
 * nó và tin là mình cắt đúng.
 *
 * Lời Đại ca lúc giao mũi: «sóng lệch nửa giây còn tệ hơn không có sóng». Nên gate này dành
 * PHẦN LỚN sức cho MỘT câu hỏi: thanh vẽ ở pixel x có đúng là âm thanh tại time(x) không —
 * ở MỌI mức zoom.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐ CỤC — BỐN PHẦN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   §1 GIÓNG TRỤC THỜI GIAN (Node thuần). Tín hiệu BẬC THANG: im lặng tới mốc T rồi kêu đều.
 *      Đo pixel mà sóng dựng lên, so với pixel mà mốc T đáng lẽ nằm. Năm mức zoom, từ «cả bài
 *      trong 1 200 px» tới zoom kịch trần của thanh trượt. Mỗi phép có ĐỐI CHỨNG ÂM: tính lại
 *      bằng ĐÚNG cái sai mà bản trước sẽ mắc, rồi ĐÒI con số ấy vượt ngưỡng.
 *   §2 HAI PHÉP KẾ HOẠCH ĐẶT (kế hoạch mũi F1, nay ở `docs/WS-FAST-CUT.md`). Hai bài khác nhau ⇒ hai bao
 *      hình khác nhau; bài có 2 giây im đầu ⇒ 20 % cột đầu bằng 0.
 *   §3 KIM TỰ THÁP CỰC TRỊ — cache giữ `cucTriTungO` ở `SONG_O_HZ` chứ không giữ PCM 22 050 Hz.
 *      Phép này chứng minh phép rút gọn ấy KHÔNG làm sóng lệch: bao hình từ kim tự tháp phải
 *      trùng bao hình từ PCM thô trong sai số một ô.
 *
 * Mọi phép một chiều («cột này to bao nhiêu») đọc bao hình CÓ DẤU của app qua `baoHinhGate.ts`
 * (`cucTriTungO` → `baoHinhCoDau` → biên độ) — gate đo đúng đường app chạy.
 *   §4 CACHE + DỌN (jsdom + `OfflineAudioContext` giả). Đổi zoom KHÔNG được giải mã lại; xoá bed
 *      thì bao hình của nó phải biến mất.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO §1–§3 DỰNG TÍN HIỆU BẰNG MÃ CHỨ KHÔNG NẠP FILE `.wav` TRONG FIXTURE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Kế hoạch ghi «nạp hai file WAV dựng sẵn trong fixture». Ở đây tín hiệu được SINH RA tại chỗ,
 * và đó là cố ý — nói ra để người sau khỏi tưởng là quên:
 *
 *   · Bước giải mã (`decodeAudioData`) là của TRÌNH DUYỆT, không phải mã của app. Muốn nạp
 *     `.wav` dưới Node thì phải viết một bộ đọc WAV chỉ sống trong gate — tức gate sẽ canh một
 *     đường mà app KHÔNG BAO GIỜ đi. Đó là một phép thử nói dối.
 *   · Cái app tự viết bắt đầu TỪ `Float32Array` trở đi, và đó đúng là thứ §1–§3 cho ăn.
 *   · Tín hiệu sinh bằng mã thì mốc im lặng là một con số CHÍNH XÁC (2,000000 s), nên ngưỡng
 *     đo được tính bằng pixel chứ không phải ước lượng bằng mắt.
 *   Bù lại, §4 chạy TRỌN chuỗi thật (`taiByte` → `giaiMaMono` → kim tự tháp → bao hình) dưới
 *   jsdom, chỉ thay đúng hai thứ vật lý không có ở Node: `fetch` và `OfflineAudioContext`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * §O — MÁY ĐẠI CA LÀ MÁY SẢN XUẤT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Không mạng, không ffmpeg, không GPU, không file tạm. Toàn bộ là số học trong RAM; cửa sổ jsdom
 * của §4 được đóng ở cuối. Lượt chạy đầy đủ dưới 2 giây.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  baoHinhCoDau,
  cucTriTungO,
  duongSong,
  giayTaiPixel,
  latCot,
  mocTraiCot,
  phanTramCot,
  soCotSong,
  SONG_BAR_PX,
  SONG_GAP_PX,
  SONG_INSET_PX,
  SONG_O_HZ,
  SONG_PITCH_PX,
  SONG_SAN_PCT,
  SONG_TRAN_VE,
} from '../../src/cut/core/song';
import type { SongCoDau } from '../../src/cut/core/song';
import { baoHinh, bienDo, doiXung } from './baoHinhGate';

let passed = 0;
let failed = 0;
function check(ten: string, dieuKien: boolean, chiTiet = ''): void {
  if (dieuKien) {
    passed += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * TÍN HIỆU DỰNG SẴN
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * BẬC THANG: 0 trước mốc `tGiay`, 1 sau mốc. Đây là hình dạng phép nghiệm thu bằng mắt của Đại
 * ca («kéo một bài có intro im lặng, sóng phải phẳng ở đúng đoạn im lặng ấy») viết thành số.
 */
function bacThang(daiGiay: number, srHz: number, tGiay: number): Float32Array {
  const n = Math.round(daiGiay * srHz);
  const ra = new Float32Array(n);
  const moc = Math.round(tGiay * srHz);
  for (let i = moc; i < n; i += 1) ra[i] = 1;
  return ra;
}

/** Sin có rung biên độ — «một bài nhạc» đủ gồ ghề để hai bao hình khác nhau nói lên điều gì đó. */
function sinRung(daiGiay: number, srHz: number, hz: number, imDauGiay = 0): Float32Array {
  const n = Math.round(daiGiay * srHz);
  const ra = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / srHz;
    if (t < imDauGiay) continue;
    const bienDo = 0.3 + 0.7 * Math.abs(Math.sin(2 * Math.PI * 0.5 * t));
    ra[i] = bienDo * Math.sin(2 * Math.PI * hz * t);
  }
  return ra;
}

/**
 * «MỘT FILE VIDEO THẬT» rút gọn: nửa đầu là đoạn ÊM, nửa sau là CAO TRÀO, và một quãng im TUYỆT
 * ĐỐI chen giữa. Đây là hình dạng của ca thường nhất trong Fast Cut — bốn clip cắt từ một video
 * — viết thành số.
 *
 * VÌ SAO GATE PHẢI CÓ MỘT TÍN HIỆU NHƯ THẾ (đợt F15): mọi tín hiệu cũ của file này đều dao động
 * quanh MỘT mức to duy nhất, nên đỉnh của mỗi cửa sổ luôn xấp xỉ đỉnh toàn bài và phép chuẩn hoá
 * theo đỉnh toàn bài KHÔNG BAO GIỜ lộ ra hậu quả của nó. Bệnh Đại ca thấy chỉ hiện khi cửa sổ
 * đang vẽ êm hơn hẳn chỗ to nhất của file — đúng cái mà `tyLeEm` dựng ra ở đây.
 *
 * MEASURED on real audio (PCM extracted from an advertising video): the first 10 s clip card peaks at only
 * **9 %** of the whole file's peak. `tyLeEm = 0.09` is that number, not a round one.
 */
function emRoiCaoTrao(daiGiay: number, srHz: number, tyLeEm = 0.09, imTu = 4, imDen = 5): Float32Array {
  const n = Math.round(daiGiay * srHz);
  const ra = new Float32Array(n);
  const nua = daiGiay / 2;
  for (let i = 0; i < n; i += 1) {
    const t = i / srHz;
    if (t >= imTu && t < imDen) continue; // IM TUYỆT ĐỐI — chỗ ghim «đừng bịa sóng»
    const to = t < nua ? tyLeEm : 1;
    // Nhịp + câu nhạc: đủ gồ ghề để «biên độ trung bình» nói lên một điều gì đó.
    const nhip = 0.35 + 0.65 * Math.exp(-5 * ((t * 2) % 1));
    ra[i] = to * nhip * Math.sin(2 * Math.PI * 220 * t);
  }
  return ra;
}

/** Cosine similarity. Dùng thay Pearson vì một bao hình PHẲNG có phương sai 0 (Pearson vô nghĩa). */
function tuongQuan(a: Float32Array, b: Float32Array): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  if (aa === 0 || bb === 0) return 0;
  return ab / Math.sqrt(aa * bb);
}

/** Cột đầu tiên mà sóng đã dựng lên quá nửa. -1 khi sóng phẳng suốt. */
function cotDungLen(bh: Float32Array): number {
  for (let k = 0; k < bh.length; k += 1) if (bh[k] > 0.5) return k;
  return -1;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §1 · GIÓNG TRỤC THỜI GIAN
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Năm mức zoom, mỗi mức một dòng. `pps` là `pixelsPerSecond` của timeline
 * (`zoom.ts`: 0,08 × 1,055^zoom, clamp 2…200 ⇒ 0,089 … 3 576 px/s).
 */
const MUC_ZOOM = [
  { ten: 'zoom xa — cả bài 5 phút trong 1 200 px', pps: 4 },
  { ten: 'zoom làm việc thường', pps: 20 },
  { ten: 'zoom tỉa mép', pps: 100 },
  { ten: 'zoom sát khung', pps: 400 },
  { ten: 'zoom KỊCH TRẦN của thanh trượt (clamp 200)', pps: 3576 },
];

function phanGiongTruc(): void {
  console.log('\n§1 · GIÓNG TRỤC THỜI GIAN — sóng dựng lên đúng pixel của mốc im lặng');

  /*
   * Tín hiệu ở `SONG_O_HZ` chứ không 22 050 Hz: cache của app giữ kim tự tháp ở đúng nhịp ấy, nên
   * đây là mảng `baoHinhCoDau` nhận trong app. §3 lo phần chứng minh kim tự tháp không làm lệch so
   * với PCM thô.
   */
  const DAI = 300;
  const SR = SONG_O_HZ;
  const MOC = 63; // 21 % vào bài — không rơi đúng mép nào, không rơi đúng giữa.
  const pcm = bacThang(DAI, SR, MOC);

  for (const muc of MUC_ZOOM) {
    const rongPx = DAI * muc.pps;
    const soCot = soCotSong(rongPx);
    const bh = baoHinh(pcm, SR, soCot, rongPx, 0, DAI);
    const k = cotDungLen(bh);
    const xDo = mocTraiCot(k);
    const xKyVong = (MOC / DAI) * rongPx;
    const lechPx = Math.abs(xDo - xKyVong);
    const lechGiay = (lechPx / rongPx) * DAI;
    /*
     * NGƯỠNG LÀ MỘT BƯỚC CỘT, không phải một con số giây cố định. Không thể định vị mịn hơn một
     * cột — đó là giới hạn vật lý của cái hình, không phải chỗ để rộng tay. Một bước cột ở
     * 4 px/s là 2 s; ở 400 px/s là 20 ms. Ai muốn chặt hơn thì phải vẽ dày hơn, không phải hạ
     * ngưỡng.
     */
    const nguongGiay = (SONG_PITCH_PX / rongPx) * DAI;
    check(
      `${muc.ten}: sóng dựng ở ${xDo.toFixed(0)} px, mốc ở ${xKyVong.toFixed(0)} px — lệch ` +
        `${lechPx.toFixed(1)} px = ${(lechGiay * 1000).toFixed(1)} ms (≤ ${(nguongGiay * 1000).toFixed(1)} ms)`,
      k >= 0 && lechGiay <= nguongGiay + 1e-9,
      `k=${k} soCot=${soCot}`,
    );

    /*
     * ĐỐI CHỨNG ÂM 1 — QUÊN `sourceOffsetSec`. Đây là cái lệch NGUY HIỂM nhất và nó không có
     * trần: khối bị tỉa mép trái 40 s mà vẫn vẽ file từ 0:00 thì sóng lệch ĐÚNG 40 GIÂY. Phép
     * dưới đây dựng lại đúng cái sai ấy rồi đòi nó vượt ngưỡng — nếu nó KHÔNG vượt thì thước đo
     * ở trên đang đo một thứ không phải trục thời gian.
     */
    const TIA = 40;
    const daiTia = DAI - TIA;
    // Đúng: khối bắt đầu ở giây 40 BÊN TRONG file. Sai: quên `sourceOffsetSec`, vẽ file từ 0:00.
    const bhDungTia = baoHinh(pcm, SR, soCot, rongPx, TIA, daiTia);
    const bhQuenTia = baoHinh(pcm, SR, soCot, rongPx, 0, daiTia);
    const kDung = cotDungLen(bhDungTia);
    const kQuen = cotDungLen(bhQuenTia);
    // Đọc CẢ HAI pixel bằng CÙNG một thước (thước đúng): đó mới là «sóng nói giờ nào».
    const tDung = giayTaiPixel(mocTraiCot(kDung), rongPx, TIA, daiTia);
    const tQuen = giayTaiPixel(mocTraiCot(kQuen), rongPx, TIA, daiTia);
    const lechTiaGiay = Math.abs(tQuen - tDung);
    check(
      `  ĐỐI CHỨNG — quên sourceOffsetSec trên khối tỉa ${TIA} s ⇒ sóng nói ${tQuen.toFixed(1)} s ` +
        `thay vì ${tDung.toFixed(1)} s, lệch ${lechTiaGiay.toFixed(1)} s (> ${nguongGiay.toFixed(3)} s)`,
      lechTiaGiay > nguongGiay,
      `kQuen=${kQuen} kDung=${kDung}`,
    );
  }

  /*
   * PHỦ HẾT KHỐI. Bản trước chặn 160 thanh với bước cố định 8 px, nên khối rộng hơn 1 276 px chỉ
   * có sóng ở phần đầu — phần sau TRỐNG, mà mắt đọc chỗ trống là «đoạn này im lặng». Phép này
   * đòi cột CUỐI phải chạm tới gần hết khối; đối chứng là chính con số 160 cũ.
   */
  for (const muc of MUC_ZOOM) {
    const rongPx = DAI * muc.pps;
    const soCot = soCotSong(rongPx);
    const phuTruoc = (mocTraiCot(soCot - 1) + SONG_BAR_PX) / rongPx;
    check(
      `${muc.ten}: cột cuối phủ tới ${(phuTruoc * 100).toFixed(1)} % bề rộng khối (≥ 99 %)`,
      phuTruoc >= 0.99,
      `soCot=${soCot} rongPx=${rongPx}`,
    );
  }
  const rongRong = 5000;
  const phuTran160 = (mocTraiCot(159) + SONG_BAR_PX) / rongRong;
  check(
    `  ĐỐI CHỨNG — trần 160 thanh CŨ chỉ phủ ${(phuTran160 * 100).toFixed(1)} % của khối 5 000 px (< 99 %)`,
    phuTran160 < 0.99,
  );

  /*
   * SÀN 40 px CỦA KHỐI. `MusicClip` vẽ `Math.max(40, duration * pps)`, nên khối 0,5 s ở zoom xa
   * được vẽ RỘNG HƠN thời lượng của nó. Ánh xạ phải bám bề rộng ĐANG VẼ; nếu ai đó thay bằng
   * `duration * pps` thì sóng của khối ấy tràn ra ngoài khung.
   */
  const daiNgan = 0.5;
  const ppsNgan = 20;
  const rongVe = Math.max(40, daiNgan * ppsNgan); // 40, chứ không phải 10
  const cuoiTheoRongVe = giayTaiPixel(rongVe, rongVe, 0, daiNgan);
  const cuoiTheoDuration = giayTaiPixel(rongVe, daiNgan * ppsNgan, 0, daiNgan);
  check(
    `sàn 40 px: dùng bề rộng ĐANG VẼ ⇒ mép phải khối = ${cuoiTheoRongVe.toFixed(3)} s (đúng bằng độ dài)`,
    Math.abs(cuoiTheoRongVe - daiNgan) < 1e-9,
  );
  check(
    `  ĐỐI CHỨNG — dùng duration×pps ⇒ mép phải khối = ${cuoiTheoDuration.toFixed(3)} s (tràn ${(
      (cuoiTheoDuration / daiNgan - 1) *
      100
    ).toFixed(0)} %)`,
    cuoiTheoDuration > daiNgan * 1.5,
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §2 · HAI PHÉP KẾ HOẠCH ĐẶT
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

function phanKeHoach(): void {
  console.log('\n§2 · HAI PHÉP mũi F1 đặt ra (`docs/WS-FAST-CUT.md`)');

  const SR = 22050;
  const DAI = 10;
  const IM = 2;
  const baiA = sinRung(DAI, SR, 440, 0); // kêu suốt bài
  const baiB = sinRung(DAI, SR, 440, IM); // 2 giây im ở đầu

  const soCot = 100;
  // Bề rộng khối cho ĐÚNG 100 cột: n thanh + (n−1) khe + hai mép thụt.
  const rongPx = soCot * SONG_BAR_PX + (soCot - 1) * SONG_GAP_PX + SONG_INSET_PX;
  check(
    `bề rộng ${rongPx} px cho đúng ${soCot} cột (soCotSong đồng ý)`,
    soCotSong(rongPx) === soCot,
    `soCotSong=${soCotSong(rongPx)}`,
  );

  const bhA = baoHinh(cucTriTungO(baiA, SR), SONG_O_HZ, soCot, rongPx, 0, DAI);
  const bhB = baoHinh(cucTriTungO(baiB, SR), SONG_O_HZ, soCot, rongPx, 0, DAI);

  const r = tuongQuan(bhA, bhB);
  check(
    `(a) hai bài khác nhau ⇒ hai bao hình khác nhau: tương quan ${r.toFixed(4)} < 0,95`,
    r < 0.95,
  );

  let soCotIm = 0;
  while (soCotIm < bhB.length && bhB[soCotIm] === 0) soCotIm += 1;
  /*
   * «20 % CỘT ĐẦU BẰNG 0» — kế hoạch nói thế, và số học cho ra 19 chứ không 20, vì cột thứ 20
   * (k = 19) trải từ pixel 160 tới 164, tức 1,970…2,019 s: nó LIẾM qua mốc 2 s và bắt được nhịp
   * đầu tiên của tiếng. Không làm tròn cho vừa câu chữ; phát biểu lại bằng thứ thật sự phải
   * đúng — mép im lặng rơi đúng pixel của mốc 2 s, sai số ≤ một bước cột.
   */
  const xIm = mocTraiCot(soCotIm);
  const xKyVong = (IM / DAI) * rongPx;
  /*
   * SỐ CỘT IM PHẢI TÍNH RA, KHÔNG NƯỚNG CỨNG (sửa đợt F14, 31/08).
   * Bản trước đòi `soCotIm >= 19`. Con số 19 ấy đúng với lưới 8 px và CHỈ với lưới 8 px: nó là
   * hệ quả của bước lưới chứ không phải một bất biến. F14 hạ bước xuống 4 px và cùng một tín
   * hiệu cho ra 18 — gate đỏ vì một con số kỷ niệm, trong khi thứ THẬT SỰ phải đúng vẫn đúng.
   * Nay đếm thẳng: cột nào có cửa sổ mẫu nằm TRỌN trước mốc 2 s thì phải bằng 0, không cột nào
   * khác. Đó là phép chặt HƠN `>= 19` (nó đòi bằng đúng, không đòi «ít nhất»), và nó không mục.
   */
  let cotImKyVong = 0;
  while (mocTraiCot(cotImKyVong) + SONG_BAR_PX <= xKyVong) cotImKyVong += 1;
  check(
    `(b) ${soCotIm}/${soCot} cột đầu bằng 0 (= ${((soCotIm / soCot) * 100).toFixed(0)} %, kế hoạch nói ~20 %); ` +
      `mép im lặng ở ${xIm} px, mốc 2 s ở ${xKyVong.toFixed(0)} px — lệch ${Math.abs(xIm - xKyVong).toFixed(1)} px ≤ ${SONG_PITCH_PX}`,
    soCotIm === cotImKyVong && Math.abs(xIm - xKyVong) <= SONG_PITCH_PX,
    `soCotIm=${soCotIm} kyVong=${cotImKyVong}`,
  );
  check(
    `  tỉ lệ cột im vẫn quanh mốc 20 % mà kế hoạch đặt: ${((soCotIm / soCot) * 100).toFixed(0)} % ∈ [15, 25]`,
    soCotIm / soCot >= 0.15 && soCotIm / soCot <= 0.25,
  );
  check(
    `  bao hình bài A KHÔNG có cột 0 nào ở đầu (đối chứng cho phép (b))`,
    bhA[0] > 0,
    `bhA[0]=${bhA[0]}`,
  );

  // Chuẩn hoá theo ĐỈNH TOÀN BÀI: bài B im 2 giây vẫn phải đạt 1,0 ở chỗ to nhất, không được
  // «kéo căng» đoạn im thành sóng cao.
  let dinhB = 0;
  for (const v of bhB) dinhB = Math.max(dinhB, v);
  check(`bao hình chuẩn hoá về [0,1] và chạm 1,0: đỉnh bài B = ${dinhB.toFixed(3)}`, Math.abs(dinhB - 1) < 1e-6);
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §3 · KIM TỰ THÁP ĐỈNH KHÔNG LÀM LỆCH SÓNG
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

function phanKimTuThap(): void {
  console.log(`\n§3 · KIM TỰ THÁP ${SONG_O_HZ} Hz — cực trị có dấu, rút gọn RAM mà không lệch hình`);

  const SR = 22050;
  const DAI = 10;
  const pcm = sinRung(DAI, SR, 440, 2);
  const kim = cucTriTungO(pcm, SR, SONG_O_HZ);

  check(
    `kim tự tháp ${kim.length} ô cho ${DAI} s ở ${SONG_O_HZ} Hz (RAM ${(kim.length * 8) / 1024} KB — hai mảng min/max — thay vì ${(
      (pcm.length * 4) /
      1024 /
      1024
    ).toFixed(1)} MB)`,
    kim.length === DAI * SONG_O_HZ,
    `${kim.length}`,
  );

  const soCot = 200;
  const rongPx = soCot * SONG_BAR_PX + (soCot - 1) * SONG_GAP_PX + SONG_INSET_PX;
  const bhTho = baoHinh(pcm, SR, soCot, rongPx, 0, DAI);
  const bhKim = baoHinh(kim, SONG_O_HZ, soCot, rongPx, 0, DAI);
  let lechMax = 0;
  for (let k = 0; k < soCot; k += 1) lechMax = Math.max(lechMax, Math.abs(bhTho[k] - bhKim[k]));
  check(
    `bao hình từ kim tự tháp khớp bao hình từ PCM thô: lệch lớn nhất ${lechMax.toFixed(4)} (≤ 0,08)`,
    lechMax <= 0.08,
  );
  check(
    `mép im lặng KHÔNG dịch: cột 0 đầu tiên của hai bản trùng nhau`,
    cotDungLen(bhTho) === cotDungLen(bhKim),
    `tho=${cotDungLen(bhTho)} kim=${cotDungLen(bhKim)}`,
  );

  // Bài câm hoàn toàn: trả dải phẳng, KHÔNG chia cho 0 và không đẻ NaN.
  const cam = new Float32Array(SR * 2);
  const bhCam = baoHinh(cam, SR, 50, 420, 0, 2);
  check(
    `bài câm ⇒ dải phẳng 0, không NaN`,
    bhCam.every((v) => v === 0),
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §3b · HÌNH DẠNG — hợp đồng với `check:tokens` và với DOM
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

function phanHinhDang(): void {
  console.log('\n§3b · HẰNG SỐ HÌNH DẠNG + trần DOM');

  check(
    `SONG_BAR_PX = ${SONG_BAR_PX} (cửa sổ thời gian một điểm mẫu, cửa sổ 2 px)`,
    SONG_BAR_PX === 2,
  );
  /*
   * GAP = 0 LÀ MỘT ĐIỀU KIỆN CỦA HÌNH MỚI, KHÔNG PHẢI MỘT CON SỐ TIỆN TAY (đợt F14, 31/08).
   * Sóng nay là một ĐƯỜNG LIỀN NÉT nối các điểm mẫu. Nếu giữa hai điểm còn một khe không được
   * lấy mẫu thì đoạn nối bịa ra một đường thẳng qua chỗ chưa đo — tiếng nằm trong khe biến mất
   * khỏi hình. Với cột rời (bản F1, GAP = 4) khe là chỗ trống nên không ai thấy; với đường liền
   * thì nó là một lời nói dối. Phép dưới đây đòi cửa sổ mẫu của cột k KHÍT mép cột k+1.
   */
  check(
    `SONG_GAP_PX = ${SONG_GAP_PX} — không có khe: đường liền nét không được bỏ sót mẫu nào`,
    SONG_GAP_PX === 0,
  );
  check(
    `cửa sổ mẫu cột k khít mép cột k+1: ${mocTraiCot(7)} + ${SONG_BAR_PX} = ${mocTraiCot(8)}`,
    mocTraiCot(7) + SONG_BAR_PX === mocTraiCot(8),
  );
  check(`SONG_INSET_PX = ${SONG_INSET_PX} (hộp vẽ \`inset-x-0\`, sóng phủ sát hai mép)`, SONG_INSET_PX === 0);
  check(
    `mốc cột 0 nằm ĐÚNG mép trong của phần thụt: ${mocTraiCot(0)} px`,
    mocTraiCot(0) === SONG_INSET_PX / 2,
  );

  // Cửa sổ nhìn lớn nhất mà `<Timeline>` có thể gửi xuống (xem `songViewLeftPx`): 1 400 khung +
  // 1 600 biên đệm + 1 024 hai lần làm tròn ô 512.
  const cuaSoLonNhat = 1400 + 2 * 800 + 2 * 512;
  /*
   * PHÉP NÀY TỪNG LÀ MỘT LỜI TỰ KHEN (sửa 31/08, đợt F14).
   * Bản cũ hỏi `latCot(...).k1 - k0 <= SONG_TRAN_VE`. Mà chính `latCot` kẹp k1 ở
   * `k0 + SONG_TRAN_VE`, nên vế trái KHÔNG BAO GIỜ vượt vế phải — phép ấy xanh với MỌI giá trị
   * của trần, kể cả một cái trần nhỏ đến mức sóng đứt ngang giữa màn hình. Đo được lúc tự làm
   * đỏ: hạ trần 1200 → 600 (tức đúng cái sai mà đợt F14 sẽ mắc nếu quên nâng trần theo bước lưới)
   * và gate vẫn xanh 72/72.
   *
   * Nay hỏi câu THẬT: trần có ĐỦ CHE cửa sổ nhìn rộng nhất không — tính số điểm cần, KHÔNG đi
   * qua `latCot`. Thiếu một điểm là sóng cụt một khúc ở mép phải màn hình.
   */
  const diemCanChe = Math.ceil(cuaSoLonNhat / SONG_PITCH_PX) + 1;
  check(
    `trần ${SONG_TRAN_VE} ĐỦ che cửa sổ rộng nhất (${cuaSoLonNhat} px ⇒ cần ${diemCanChe} điểm ở bước ${SONG_PITCH_PX} px)`,
    diemCanChe <= SONG_TRAN_VE,
  );
  /* Và cái kẹp của `latCot` KHÔNG được chạm vào ở cửa sổ rộng nhất: `k1 − k0` phải nhỏ hơn HẲN
     trần. Bằng đúng trần nghĩa là nó vừa bị cắt — sóng cụt ở mép phải màn hình. */
  const lat = latCot(1_000_000, 0, cuaSoLonNhat);
  check(
    `  \`latCot\` giao ${lat.k1 - lat.k0} điểm — KHÔNG chạm trần ${SONG_TRAN_VE}, tức không bị cắt`,
    lat.k1 - lat.k0 < SONG_TRAN_VE,
    `k0=${lat.k0} k1=${lat.k1}`,
  );
  const latXa = latCot(1_000_000, 500_000, 3000);
  check(
    `khối rộng 8 triệu px, cuộn tới giữa ⇒ vẫn CÓ thanh để vẽ (k0=${latXa.k0}, k1=${latXa.k1})`,
    latXa.k1 > latXa.k0 && latXa.k0 > 60_000,
  );
  check(
    `chưa đo được cửa sổ (jsdom, lượt vẽ đầu) ⇒ vẽ từ cột 0, không vẽ rỗng`,
    latCot(1000, 0, 0).k1 > 0,
  );

  check(`phanTramCot(0) có SÀN nhìn thấy được: ${phanTramCot(0)} %`, phanTramCot(0) === 6);
  check(`phanTramCot(1) = ${phanTramCot(1)} % (kịch trần dải)`, phanTramCot(1) === 100);

  /*
   * GATE CÂM LÀ GATE NGUY HIỂM NHẤT: mọi phép trên đây vẫn XANH nếu ai đó gỡ dải sóng thật ra
   * khỏi giao diện và trả lại mảng cố định, vì §1–§3 chỉ đo hàm chứ không đo màn hình. Hai phép
   * dưới đây neo vào chính chỗ vẽ. Chúng KHÔNG thay được phép nghiệm thu bằng mắt, chỉ chặn
   * đường lui im lặng.
   */
  const timeline = readFileSync(
    fileURLToPath(new URL('../../src/cut/components/Timeline/Timeline.tsx', import.meta.url)),
    'utf8',
  );
  check(
    'Timeline.tsx gọi `useSongEnvelope(` — lane nhạc lấy sóng THẬT',
    timeline.includes('useSongEnvelope('),
  );
  /*
   * ĐỢT F14 (31/08) — CHỖ VẼ DỜI SANG `SongVe.tsx`, VÀ GATE PHẢI ĐI THEO.
   * Phép cũ soi `Timeline.tsx` có `mocTraiCot(`/`phanTramCot(` không. Nay hai lời gọi ấy nằm
   * trong thân vẽ DÙNG CHUNG, nên soi đúng chỗ ấy — và soi thêm rằng CẢ HAI lane thật sự gọi nó.
   * Đây là phép mạnh hơn phép cũ: bản cũ chỉ canh được lane nhạc, thẻ clip (mũi F13) chép tay
   * một vòng lặp thứ hai mà không gate nào ngó tới, và hai bản chép đã lệch nhau thật.
   */
  /*
   * BÓC CHÚ THÍCH TRƯỚC KHI QUÉT — điều kiện, không phải sự cẩn thận thừa.
   * Đo được ngay lượt tự-làm-đỏ đầu tiên (31/08): đổi `vectorEffect` ở CẢ HAI chỗ vẽ sang `none`
   * mà gate vẫn XANH, vì đầu file `SongVe.tsx` có một đoạn giải thích DÙNG chính chuỗi
   * `non-scaling-stroke`. Repo này chú thích rất dày và các chú thích luôn trích dẫn thứ chúng
   * kể, nên một máy quét đọc cả chú thích là một gate CÂM — nguy hơn một gate đỏ. Cùng luật với
   * `bocChuThich()` của `check:tokens`.
   */
  const bocChuThich = (ma: string): string =>
    ma
      .replace(/\/\*[\s\S]*?\*\//g, (khoi) => khoi.replace(/[^\n]/g, ' '))
      .split('\n')
      .map((dong) => dong.replace(/\/\/.*$/, ' '))
      .join('\n');

  const songVe = bocChuThich(
    readFileSync(
      fileURLToPath(new URL('../../src/cut/components/Timeline/SongVe.tsx', import.meta.url)),
      'utf8',
    ),
  );
  const the = bocChuThich(
    readFileSync(
      fileURLToPath(new URL('../../src/cut/components/Timeline/SegmentCard.tsx', import.meta.url)),
      'utf8',
    ),
  );
  check(
    'SongVe.tsx lấy hình từ core/song: `duongSong(` cho đường, `mocTraiCot(` cho mốc pixel',
    songVe.includes('duongSong(') && songVe.includes('mocTraiCot('),
  );
  check(
    '  và KHÔNG tự tính chiều cao: `phanTramCot` chỉ được gọi bên trong `duongSong`',
    !songVe.includes('phanTramCot('),
  );
  check(
    'CẢ HAI lane vẽ bằng CÙNG một thân: `<SongVe` có mặt ở Timeline.tsx và ở SegmentCard.tsx',
    bocChuThich(timeline).includes('<SongVe') && the.includes('<SongVe'),
  );
  /*
   * KHÔNG ĐƯỢC QUAY LẠI CỘT DÀY. Lời Đại ca khi bác bản 4.3: «nhìn ko đẹp, nó bị dày quá ko đẹp,
   * cần design lại kiểu khác, mỏng hơn». Cột cũ là `w-1 … rounded-full` — chính cặp ấy làm nó
   * dày và thô. Phép này đỏ nếu ai đó chép lại vòng lặp `<span>` vào một trong hai chỗ vẽ.
   */
  const veCot = /\bw-1\b[^'"`]*rounded-full/;
  check(
    'không còn vòng lặp cột `w-1 … rounded-full` ở CHỖ VẼ SÓNG (hình mảnh, không phải răng lược)',
    !veCot.test(songVe),
  );
  check(
    'nét vẽ khai `vector-effect="non-scaling-stroke"` — 1 px THẬT dù viewBox bị ép dọc',
    songVe.includes('non-scaling-stroke') && songVe.includes('preserveAspectRatio="none"'),
  );
  check(
    '  ĐỐI CHỨNG — máy quét cột dày bắt được đúng khuôn `<span>` của bản F1',
    veCot.test('<span className="absolute top-1/2 w-1 -translate-y-1/2 rounded-full bg-brand-line" />'),
  );
  check(
    '  ĐỐI CHỨNG — máy bóc chú thích thật sự bóc: một chuỗi bị cấm nằm trong lời kể KHÔNG tính',
    !bocChuThich('/* kể rằng bản cũ vẽ `w-1 rounded-full` */\nconst x = 1;').includes('w-1'),
  );

  /*
   * LỖ MÀ PHÉP THỬ NÀY BỊT, và vì sao nó phải là phép ĐỌC MÃ chứ không phải phép dựng màn hình:
   * §I-bis 16 — jsdom KHÔNG chạy layout, nên một gate dựng cả `<Timeline>` đo được `widthPx = 0`
   * và mọi phép gióng trục sẽ XANH kể cả khi chỗ gọi truyền nhầm. Mà chỗ gọi truyền nhầm là ca
   * NGUY HIỂM NHẤT của cả mũi: §1 đã đo được «quên sourceOffsetSec ⇒ sóng lệch 40 giây» — hàm
   * thì đúng, chỉ người gọi đưa số 0. Nên ở đây soi thẳng lời gọi trong mã.
   */
  const goi = /useSongEnvelope\(([^;]{0,400}?)\)/s.exec(timeline);
  const thamSo = goi?.[1] ?? '';
  check(
    'lời gọi `useSongEnvelope(` truyền `sourceOffsetSec` (cửa sổ NGUỒN, không phải 0)',
    thamSo.includes('sourceOffsetSec'),
    thamSo.replace(/\s+/g, ' ').slice(0, 160),
  );
  check(
    'lời gọi ấy truyền `widthPx` — bề rộng ĐANG VẼ, không phải `duration * pixelsPerSecond`',
    thamSo.includes('widthPx') && !/duration\s*\*\s*pixelsPerSecond/.test(thamSo),
    thamSo.replace(/\s+/g, ' ').slice(0, 160),
  );
  // ĐỐI CHỨNG ÂM cho chính máy quét: một lời gọi CỐ TÌNH SAI phải bị bắt.
  const mauSai = 'const x = useSongEnvelope(\n url, path, soCot, widthPx, 0, music.duration, true,\n);';
  const goiSai = /useSongEnvelope\(([^;]{0,400}?)\)/s.exec(mauSai);
  check(
    '  ĐỐI CHỨNG — máy quét bắt được lời gọi truyền 0 thay cho sourceOffsetSec',
    !(goiSai?.[1] ?? '').includes('sourceOffsetSec'),
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §3c · ĐƯỜNG SÓNG — hình mảnh, liền nét, ĐỐI XỨNG (đợt F14, 31/08)
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * LỖI PHẦN NÀY SINH RA ĐỂ CANH. Đại ca bác hình của bản 4.3: «phần design của sóng âm nhìn ko
 * đẹp, nó bị dày quá ko đẹp, cần design lại kiểu khác, mỏng hơn». Cái đẹp thì gate không đo
 * được — Đại ca chấm bằng mắt, và đó là đúng thẩm quyền. Nhưng BA tính chất làm nên cái hình ấy
 * thì đo được, và chúng là ba chỗ mà một lượt sửa sau có thể phá mà không ai thấy ngay:
 *
 *   1. ĐỐI XỨNG QUA TRỤC GIỮA. Mất đối xứng thì nó thành cái cột dựng từ đáy — hình cũ.
 *   2. LIỀN NÉT VÀ ĐỀU BƯỚC. Mỗi điểm cách nhau đúng một bước lưới; hụt một điểm là hụt một
 *      đoạn tiếng, mà đoạn nối sẽ vẽ đè lên đó một đường thẳng trông như «chỗ này đều đều».
 *   3. KHÉP KÍN. Hình phải đóng (`Z`) thì mới tô được thân; hở thì tô tràn ra cả dải.
 */

function phanDuongSong(): void {
  console.log('\n§3c · ĐƯỜNG SÓNG — mảnh, liền nét, đối xứng qua trục giữa');

  const SR = SONG_O_HZ;
  const DAI = 10;
  const rongPx = 416; // 100 cột ở bước lưới 4 px + hai mép thụt
  const soCot = soCotSong(rongPx);
  /* Bao hình ĐỐI XỨNG dựng từ biên độ THẬT của app: các phép dưới hỏi HÌNH HỌC của `duongSong`
     (đối xứng vào ⇒ đối xứng ra, khép kín, đều bước). Dữ liệu có dấu thì cố ý KHÔNG đối xứng —
     phần ấy `check:cut:song:signed` canh. */
  const bh = doiXung(bienDo(baoHinhCoDau(cucTriTungO(sinRung(DAI, 22050, 440, 2), 22050), SR, soCot, rongPx, 0, DAI)));

  const K0 = Math.floor(soCot * .1);
  const K1 = Math.floor(soCot * .4);
  const d = duongSong(bh, K0, K1);

  /* Đọc lại chuỗi `d` thành số — gate phải đo CHÍNH cái chuỗi đi vào DOM, không đo ý định. */
  const diem = d
    .replace(/^M/, '')
    .replace(/Z$/, '')
    .split('L')
    .map((c) => c.trim().split(/\s+/).map(Number));

  check(
    `đường có ${diem.length} đỉnh cho ${K1 - K0} cột (mép trên + mép dưới, khép kín)`,
    diem.length === 2 * (K1 - K0),
  );
  check(`chuỗi \`d\` mở bằng M và khép bằng Z`, d.startsWith('M') && d.endsWith('Z'));

  const tren = diem.slice(0, K1 - K0);
  const duoi = diem.slice(K1 - K0).reverse();
  let lechDoiXung = 0;
  for (let i = 0; i < tren.length; i += 1) {
    lechDoiXung = Math.max(
      lechDoiXung,
      Math.abs(tren[i][0] - duoi[i][0]),
      Math.abs(50 - tren[i][1] - (duoi[i][1] - 50)),
    );
  }
  check(
    `ĐỐI XỨNG qua trục 50: lệch lớn nhất giữa hai mép ${lechDoiXung.toFixed(3)} (≤ 0,05)`,
    lechDoiXung <= 0.05,
  );

  /* Điểm đầu phải rơi ĐÚNG mốc pixel của cột k0 (đã trừ nửa phần thụt, vì `viewBox` bắt đầu ở
     mép trong của dải) — đây là chỗ nối giữa hình mới và cái bất biến trục thời gian. */
  check(
    `điểm đầu ở x = ${tren[0][0]} px = mocTraiCot(${K0}) − ${SONG_INSET_PX / 2}`,
    tren[0][0] === mocTraiCot(K0) - SONG_INSET_PX / 2,
  );
  let buocSai = 0;
  for (let i = 1; i < tren.length; i += 1) {
    if (tren[i][0] - tren[i - 1][0] !== SONG_PITCH_PX) buocSai += 1;
  }
  check(
    `LIỀN NÉT: cả ${tren.length - 1} đoạn đều dài đúng ${SONG_PITCH_PX} px, không đoạn nào nhảy cóc`,
    buocSai === 0,
    `${buocSai} đoạn sai bước`,
  );
  check(
    `MẬT ĐỘ GẤP BỐN bản F1: bước ${SONG_PITCH_PX} px thay cho 8 px`,
    SONG_PITCH_PX === 2,
  );

  /* Biên độ: cột kịch trần chạm cả hai mép dải, cột im nằm ĐÚNG trên trục — hình phải ĐỌC RA được
     sự khác nhau ấy, nếu không thì «mảnh» đã biến thành «phẳng lì». Bao hình CÓ DẤU không có sàn
     cho phía im (`haiBien`): sàn chỉ đỡ tiếng NHỎ, không bịa ra một nửa sóng ở chỗ không có gì. */
  const cao = tren.map((pt, i) => duoi[i][1] - pt[1]);
  check(
    `biên độ nhấp nhô rõ: mỏng nhất ${Math.min(...cao).toFixed(1)} — dày nhất ${Math.max(...cao).toFixed(1)} (đơn vị 0…100)`,
    Math.max(...cao) - Math.min(...cao) > 30,
  );
  const bd = bienDo(bh);
  const caoIm = cao.filter((_, i) => !(bd[K0 + i] > 0));
  const caoCoTieng = cao.filter((_, i) => bd[K0 + i] > 0);
  check(
    `mẫu có cả cột im lẫn cột có tiếng (${caoIm.length} im · ${caoCoTieng.length} có tiếng)`,
    caoIm.length > 0 && caoCoTieng.length > 0,
  );
  check('chỗ IM nằm ĐÚNG trên trục (cao 0) — không bịa sóng ở chỗ im', caoIm.every((c) => c === 0),
    `cao chỗ im: ${[...new Set(caoIm)].join(',')}`);
  check(
    `chỗ CÓ TIẾNG không mỏng hơn sàn: ≥ ${phanTramCot(0)} đơn vị`,
    Math.min(...caoCoTieng) >= phanTramCot(0) - 0.05,
  );

  check(`dải cột rỗng ⇒ chuỗi rỗng, không vẽ một hình méo`, duongSong(bh, 5, 5) === '');
  check(`chưa có bao hình ⇒ chuỗi rỗng`, duongSong(null, 0, 10) === '');
  check(
    `k1 vượt quá bao hình ⇒ cắt tại mép mảng, không đọc undefined`,
    !duongSong(bh, soCot - 2, soCot + 50).includes('NaN'),
  );

  /*
   * ĐỐI CHỨNG ÂM — máy đo đối xứng phải BẮT ĐƯỢC một hình dựng-từ-đáy (chính hình cũ). Không có
   * phép này thì «lệch ≤ 0,05» vẫn xanh trên một chuỗi mà mọi điểm dưới đều nằm ở đáy dải.
   */
  const dSai = `M${tren.map((pt) => `${pt[0]} ${pt[1]}`).join('L')}L${tren
    .map((pt) => `${pt[0]} 100`)
    .reverse()
    .join('L')}Z`;
  const duoiSai = dSai
    .replace(/^M/, '')
    .replace(/Z$/, '')
    .split('L')
    .map((c) => c.trim().split(/\s+/).map(Number))
    .slice(K1 - K0)
    .reverse();
  let lechSai = 0;
  for (let i = 0; i < tren.length; i += 1) {
    lechSai = Math.max(lechSai, Math.abs(50 - tren[i][1] - (duoiSai[i][1] - 50)));
  }
  check(
    `  ĐỐI CHỨNG — hình dựng-từ-đáy (kiểu cột cũ) bị bắt: lệch đối xứng ${lechSai.toFixed(1)} > 0,05`,
    lechSai > 0.05,
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §3d · BA CON SỐ CỦA «SÓNG BỊ HIDE» — ĐỢT F15 (31/08)
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca báo hai lần, lần sau kèm ảnh: «nó bị hide đi hơn 1 nửa phần sóng âm». Ba bệnh khác nhau
 * cùng cho ra hình ấy, nên phần này ĐO CẢ BA và ghim cả ba — kể cả hai cái hoá ra KHÔNG phải
 * bệnh, để lượt sau khỏi phải dò lại từ đầu:
 *
 *   (a) PHỦ NGANG    — đường có chạy hết bề ngang khối không?
 *   (b) BIÊN ĐỘ      — hình có cao đủ để ĐỌC RA không, hay bẹp vào bề dày đường trục?
 *   (c) MẬT ĐỘ       — bao nhiêu điểm mẫu trên mỗi pixel?
 *
 * Đo ở Chrome thật trên tiếng thật cho ra: (a) 99,3 % · (c) 0,25 điểm/px · (b) biên độ TRUNG
 * BÌNH 8,5 % chiều cao dải, 100 % số điểm dưới 15 %. Bệnh là (b). Phần này dựng lại đúng ba con
 * số ấy dưới Node để chúng có một cái chốt chạy trong mọi lượt `check:cut:song`.
 *
 * ⚠️ MỖI PHÉP Ở ĐÂY ĐỀU CÓ ĐỐI CHỨNG ÂM chạy THANG CŨ (tuyến tính) trên CÙNG bao hình: nếu phép
 * đo không bắt được thang cũ thì nó không chứng minh được gì về thang mới.
 */

/** Thang TUYẾN TÍNH của bản 4.3 — giữ lại ĐÚNG NGUYÊN VĂN làm đối chứng âm, không dùng đi đâu. */
function phanTramCotCu(v: number): number {
  const x = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  return 6 + x * 94;
}

/**
 * Thống kê biên độ đọc được của một dải cột, theo một thang bất kỳ.
 *
 * ⚠️ CHỈ TÍNH NHỮNG CỘT CÓ TIẾNG (`bh[k] > 0`), và đó là một sửa chữa đã trả giá NGAY LƯỢT CHẠY
 * ĐẦU của phép này (31/08): bản đầu đếm cả cột im, nên giây IM TUYỆT ĐỐI mà chính tín hiệu thử
 * cố tình chèn vào bị tính là «10 % số điểm bị hide» và gate ĐỎ trên một hình HOÀN TOÀN ĐÚNG.
 * Cột im PHẢI phẳng — đó là phép ghim ngay dưới, không phải một lỗi. Trộn hai câu hỏi «có bịa
 * sóng ở chỗ im không» và «chỗ có tiếng có đọc ra không» vào một con số là làm hỏng cả hai.
 */
function doBienDo(
  bh: Float32Array,
  k0: number,
  k1: number,
  thang: (v: number) => number,
): { trungBinh: number; dinh: number; phanTramDuoiNguong: number; soCotImLang: number } {
  let tong = 0;
  let dinh = 0;
  let duoi = 0;
  let coTieng = 0;
  let imLang = 0;
  for (let k = k0; k < k1; k += 1) {
    if (!(bh[k] > 0)) {
      imLang += 1;
      continue;
    }
    coTieng += 1;
    const p = thang(bh[k]);
    tong += p;
    if (p > dinh) dinh = p;
    if (p < NGUONG_DOC_DUOC_PCT) duoi += 1;
  }
  if (coTieng === 0) return { trungBinh: 0, dinh: 0, phanTramDuoiNguong: 0, soCotImLang: imLang };
  return {
    trungBinh: tong / coTieng,
    dinh,
    phanTramDuoiNguong: (duoi / coTieng) * 100,
    soCotImLang: imLang,
  };
}

/**
 * NGƯỠNG «ĐỌC RA ĐƯỢC», tính bằng phần trăm chiều cao dải — và nó là một con số ĐO ĐƯỢC chứ
 * không phải một ý thích.
 *
 * Dải sóng trên thẻ clip cao 20 px (`h-5`). Hình đối xứng nên biên độ p % vẽ ra một hình cao
 * `p/100 × 20` px, và hai mép của nó mỗi mép là một nét 1 px (`non-scaling-stroke`). Dưới 3 px
 * tổng thì hai nét ấy chạm nhau và mắt chỉ còn thấy MỘT vạch — đúng thứ Đại ca gọi là «bị hide».
 * 3/20 = 15 %.
 */
const NGUONG_DOC_DUOC_PCT = 15;

function phanBienDoDocDuoc(): void {
  console.log('\n§3d · BA CON SỐ CỦA «SÓNG BỊ HIDE» — phủ ngang · biên độ · mật độ');

  const SR = 22050;
  const DAI_FILE = 20; // «cả file»: 10 s êm rồi 10 s cao trào
  const rongPx = 300; // thẻ clip 10 s ở ~30 px/s — đúng cỡ thẻ trong ảnh Đại ca gửi
  const CAO_DAI_PX = 20; // `h-5` của dải sóng dưới thẻ clip
  const soCot = soCotSong(rongPx);
  const kim = cucTriTungO(emRoiCaoTrao(DAI_FILE, SR), SR, SONG_O_HZ);
  /* CỬA SỔ NGUỒN CHỈ LẤY NỬA ÊM (0…10 s) nhưng bao hình chuẩn hoá theo đỉnh CẢ FILE — đúng như
     app làm với một clip cắt ra từ một video dài. Đây là toàn bộ điều kiện sinh ra bệnh (b). */
  const bhCoDau = baoHinhCoDau(kim, SONG_O_HZ, soCot, rongPx, 0, DAI_FILE / 2);
  const bh = bienDo(bhCoDau);

  /* ── (a) PHỦ NGANG ────────────────────────────────────────────────────────────────────────
     Ở Chrome thật phép này là `getBoundingClientRect(path).width / rect(khối).width`. Dưới Node
     không có layout (§I-bis 16), nên đo đúng cái QUYẾT ĐỊNH bề rộng ấy: điểm cuối của đường,
     cộng bề rộng cửa sổ mẫu của nó, so với chỗ trống thật của dải (bề rộng khối trừ hai mép
     thụt). Hai phép cho cùng một con số — Chrome đo 99,3 %, phép này phải ra xấp xỉ thế. */
  const d = duongSong(bhCoDau, 0, soCot);
  const diem = d
    .replace(/^M/, '')
    .replace(/Z$/, '')
    .split('L')
    .map((c) => c.trim().split(/\s+/).map(Number));
  const tren = diem.slice(0, soCot);
  const choTrong = rongPx - SONG_INSET_PX;
  const phuNgang = ((tren[tren.length - 1][0] + SONG_BAR_PX - tren[0][0]) / choTrong) * 100;
  check(
    `(a) PHỦ NGANG ${phuNgang.toFixed(1)} % bề ngang khối (≥ 99 %) — Chrome thật đo 99,3 %`,
    phuNgang >= 99,
    `${phuNgang.toFixed(2)} %`,
  );
  check(
    `  điểm đầu ở mép TRÁI (x = ${tren[0][0]}), không co về giữa`,
    tren[0][0] === 0,
  );

  /* ── (c) MẬT ĐỘ ─────────────────────────────────────────────────────────────────────────── */
  const diemMoiPx = soCot / choTrong;
  check(
    `(c) MẬT ĐỘ ${diemMoiPx.toFixed(2)} điểm/px (${soCot} điểm trên ${choTrong} px) = một điểm mỗi ${SONG_PITCH_PX} px`,
    Math.abs(diemMoiPx - 1 / SONG_PITCH_PX) < 1e-9,
    `${diemMoiPx}`,
  );
  check(
    `  không quãng nào bị bỏ trống: khe giữa hai cửa sổ mẫu = ${SONG_GAP_PX} px`,
    SONG_GAP_PX === 0,
  );

  /* ── (b) BIÊN ĐỘ — CÁI BỆNH THẬT ───────────────────────────────────────────────────────── */
  const moi = doBienDo(bh, 0, soCot, phanTramCot);
  const cu = doBienDo(bh, 0, soCot, phanTramCotCu);
  const px = (p: number) => ((p / 100) * CAO_DAI_PX).toFixed(1);
  console.log(
    `    thang CŨ (tuyến tính): TB ${cu.trungBinh.toFixed(1)} % = ${px(cu.trungBinh)} px · ` +
      `đỉnh ${cu.dinh.toFixed(1)} % · ${cu.phanTramDuoiNguong.toFixed(0)} % số điểm dưới ${NGUONG_DOC_DUOC_PCT} %`,
  );
  console.log(
    `    thang NAY (căn bậc ba): TB ${moi.trungBinh.toFixed(1)} % = ${px(moi.trungBinh)} px · ` +
      `đỉnh ${moi.dinh.toFixed(1)} % · ${moi.phanTramDuoiNguong.toFixed(0)} % số điểm dưới ${NGUONG_DOC_DUOC_PCT} %`,
  );
  check(
    `(b) ĐOẠN ÊM ĐỌC RA ĐƯỢC: chỉ ${moi.phanTramDuoiNguong.toFixed(0)} % số điểm CÓ TIẾNG nằm dưới ` +
      `${NGUONG_DOC_DUOC_PCT} % chiều cao dải (≤ 5 %; ${moi.soCotImLang} cột im không tính — xem doBienDo)`,
    moi.phanTramDuoiNguong <= 5,
    `${moi.phanTramDuoiNguong.toFixed(1)} %`,
  );
  check(
    `  và biên độ TRUNG BÌNH ${moi.trungBinh.toFixed(1)} % = ${px(moi.trungBinh)} px trên dải ` +
      `${CAO_DAI_PX} px (≥ 25 % — dày hơn hẳn hai nét 1 px chồng nhau)`,
    moi.trungBinh >= 25,
    `${moi.trungBinh.toFixed(1)} %`,
  );
  /*
   * ĐỐI CHỨNG ÂM — CHÍNH LÀ PHÉP CHỨNG MINH RẰNG HAI PHÉP TRÊN ĐỎ ĐƯỢC.
   * Cho cùng một bao hình đi qua thang TUYẾN TÍNH của bản 4.3 (`phanTramCotCu`, chép nguyên văn)
   * thì hai ngưỡng trên PHẢI trượt. Không có phép này thì «≤ 5 %» có thể chỉ là một câu luôn
   * đúng với mọi thang, và gate lại thành đồ trang trí.
   */
  check(
    `  ĐỐI CHỨNG — thang CŨ bị bắt: ${cu.phanTramDuoiNguong.toFixed(0)} % số điểm dưới ngưỡng ` +
      `(> 5 %) và TB chỉ ${px(cu.trungBinh)} px (< 25 %)`,
    cu.phanTramDuoiNguong > 5 && cu.trungBinh < 25,
    `duoi=${cu.phanTramDuoiNguong.toFixed(1)} tb=${cu.trungBinh.toFixed(1)}`,
  );
  check(
    `  thang mới KHÔNG kéo căng: đoạn êm vẫn thấp hơn hẳn kịch trần dải ` +
      `(đỉnh ${moi.dinh.toFixed(1)} % < 100 %) — vẫn đọc ra «clip này êm hơn clip kia»`,
    moi.dinh < 95,
    `${moi.dinh.toFixed(1)}`,
  );

  /* ── GHIM «ĐỪNG BỊA SÓNG Ở CHỖ IM THẬT» ─────────────────────────────────────────────────
     `emRoiCaoTrao` chèn một giây IM TUYỆT ĐỐI (4…5 s). Cửa sổ đang vẽ là 0…10 s, nên giây ấy rơi
     vào khoảng 40…50 % bề ngang. Mọi cột nằm TRỌN trong đó phải phẳng ĐÚNG ở sàn — thang nào
     thổi nó lên là thang nói dối, và đó là lỗi tệ hơn cái đang sửa. */
  let soCotIm = 0;
  let caoNhatTrongIm = 0;
  for (let k = 0; k < soCot; k += 1) {
    const t0 = giayTaiPixel(mocTraiCot(k), rongPx, 0, DAI_FILE / 2);
    const t1 = giayTaiPixel(mocTraiCot(k) + SONG_BAR_PX, rongPx, 0, DAI_FILE / 2);
    if (t0 >= 4 && t1 <= 5) {
      soCotIm += 1;
      caoNhatTrongIm = Math.max(caoNhatTrongIm, phanTramCot(bh[k]));
    }
  }
  check(
    `IM THẬT VẪN PHẲNG: ${soCotIm} cột nằm trọn trong giây im, cao nhất ${caoNhatTrongIm} % = ĐÚNG sàn ${SONG_SAN_PCT} %`,
    soCotIm > 5 && caoNhatTrongIm === SONG_SAN_PCT,
    `soCotIm=${soCotIm} cao=${caoNhatTrongIm}`,
  );
  check(
    `  hai đầu mút của thang không xê dịch: phanTramCot(0) = ${phanTramCot(0)}, phanTramCot(1) = ${phanTramCot(1)}`,
    phanTramCot(0) === SONG_SAN_PCT && phanTramCot(1) === 100,
  );
  /* ĐƠN ĐIỆU TĂNG: to hơn phải vẽ CAO HƠN. Một thang mất tính ấy là một thang nói ngược. */
  let nghichThe = 0;
  for (let i = 1; i <= 1000; i += 1) {
    if (phanTramCot(i / 1000) < phanTramCot((i - 1) / 1000)) nghichThe += 1;
  }
  check(`  thang ĐƠN ĐIỆU TĂNG trên cả 1 000 nấc (to hơn ⇒ vẽ cao hơn)`, nghichThe === 0, `${nghichThe}`);
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §4 · CACHE + DỌN (chuỗi thật dưới jsdom)
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

async function phanCache(): Promise<void> {
  console.log('\n§4 · CACHE + DỌN — chuỗi thật `taiByte → giaiMaMono → kim tự tháp → bao hình`');

  const { moMoiTruong } = await import('./dom-that');
  const mt = moMoiTruong();
  const win: any = mt.win;
  const g: any = globalThis;

  const SR = 22050;
  const DAI = 8;
  const pcm = sinRung(DAI, SR, 440, 1.5);

  // `fetch` giả: trả byte rỗng — bộ giải mã giả bên dưới không đọc byte, nó trả thẳng PCM đã có.
  let soLuotTai = 0;
  /*
   * `treMs` KHÔNG phải để «mô phỏng mạng chậm». Nó là điều kiện để đo được HÀNG CHỜ: hàng chờ
   * một luồng `shift()` việc đầu tiên NGAY trong lời gọi `xinSong` (async chạy đồng bộ tới `await`
   * đầu tiên), nên một việc vừa xin xong thì đã RỜI hàng — không còn gì để rút. Muốn thấy phép
   * rút làm việc thì phải có một việc thứ hai còn NẰM trong hàng, tức việc thứ nhất phải chưa
   * xong. Đây đúng là cảnh thật: giải mã một bài 5 phút mất vài trăm ms.
   */
  let treMs = 0;
  g.fetch = async () => {
    soLuotTai += 1;
    if (treMs > 0) await new Promise((r) => setTimeout(r, treMs));
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) } as any;
  };

  // `OfflineAudioContext` giả — ĐÚNG hình dạng mà `giaiMaMono` dùng: một context mang
  // `sampleRate` và một `decodeAudioData` trả `AudioBuffer` một kênh.
  let soLuotGiaiMa = 0;
  win.OfflineAudioContext = class {
    sampleRate: number;
    constructor(_kenh: number, _dai: number, sr: number) {
      this.sampleRate = sr;
    }
    async decodeAudioData(): Promise<any> {
      soLuotGiaiMa += 1;
      return { numberOfChannels: 1, length: pcm.length, getChannelData: () => pcm };
    }
  };

  /*
   * NẠP THẲNG BẰNG `import()` CỦA tsx — KHÔNG cần vite `ssrLoadModule`, và đó là một sự thật
   * đáng ghi: `songService` chỉ chạm `core/song.ts` (thuần), `services/giaiMaAmThanh.ts`
   * (fetch + OfflineAudioContext) và React. Nó KHÔNG đi qua `cut/host.ts`, nên không kéo theo
   * `src/store/useStore.ts` — module đọc `import.meta.env.DEV` lúc import và làm tsx chết
   * (xem chỗ nạp qua vite trong `verify-source-handoff.ts`). Ngày ai đó thêm một import vào `songService` mà gate
   * này chết đúng câu ấy: đó là dấu hiệu vòng import đã mọc lại, đừng «chữa» bằng cách bọc
   * vite — hãy cắt cái import mới.
   */
  const svc: any = await import('../../src/cut/services/songService');

  const KHOA = svc.khoaNguonNhac(undefined, 'blob:bai-thu-nghiem');
  svc.xinSong(KHOA, 'blob:bai-thu-nghiem', undefined);
  // Hàng chờ một luồng chạy bằng promise; nhường vài nhịp cho nó xong.
  for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0));

  check(`giải mã đúng 1 lượt sau lời xin đầu tiên (tải ${soLuotTai} lượt)`, soLuotGiaiMa === 1, `${soLuotGiaiMa}`);

  // Kéo zoom qua 6 nấc: mỗi nấc là một bề rộng khác ⇒ một bao hình khác. KHÔNG được giải mã lại.
  const nacZoom = [4, 8, 20, 60, 200, 700];
  const bhTheoNac: (SongCoDau | null)[] = [];
  for (const pps of nacZoom) {
    const rongPx = DAI * pps;
    bhTheoNac.push(svc.layBaoHinh(KHOA, soCotSong(rongPx), rongPx, 0, DAI));
  }
  check(
    `kéo zoom qua ${nacZoom.length} nấc ⇒ vẫn 1 lượt giải mã (cache tầng bài giữ được)`,
    soLuotGiaiMa === 1,
    `${soLuotGiaiMa}`,
  );
  check(
    `cả ${nacZoom.length} nấc đều ra bao hình, và số cột tăng theo zoom`,
    bhTheoNac.every((b) => b !== null) &&
      bhTheoNac.every((b, i) => i === 0 || b!.length > bhTheoNac[i - 1]!.length),
    bhTheoNac.map((b) => b?.length).join(','),
  );

  // Cùng một yêu cầu hai lần ⇒ CÙNG một tham chiếu mảng. Đây là điều kiện để
  // `useSyncExternalStore` không coi mỗi lượt đọc là một lượt đổi (React #185).
  const rong1 = DAI * 20;
  const l1 = svc.layBaoHinh(KHOA, soCotSong(rong1), rong1, 0, DAI);
  const l2 = svc.layBaoHinh(KHOA, soCotSong(rong1), rong1, 0, DAI);
  check(`hai lượt đọc cùng khoá trả CÙNG một tham chiếu (điều kiện chống React #185)`, l1 === l2);

  // Cắt mép khối ⇒ cửa sổ nguồn đổi ⇒ bao hình phải ĐỔI THEO (phép ĐỎ của tầng cache).
  const bhNguyen = svc.layBaoHinh(KHOA, soCotSong(rong1), rong1, 0, DAI)!;
  const bhTia = svc.layBaoHinh(KHOA, soCotSong(rong1), rong1, 3, DAI - 3)!;
  check(
    `cắt mép trái 3 s ⇒ bao hình đổi (tương quan ${tuongQuan(bhNguyen.max, bhTia.max).toFixed(4)} < 0,99)`,
    tuongQuan(bhNguyen.max, bhTia.max) < 0.99,
  );

  /*
   * ĐỐI CHỨNG ÂM CHO CHÍNH CÁI ĐỒNG HỒ: xoá cache rồi xin lại thì số lượt giải mã PHẢI TĂNG.
   * Không có phép này thì «vẫn 1 lượt» ở trên có thể chỉ nghĩa là đồng hồ hỏng.
   */
  svc.xoaSongCua(KHOA);
  check(`xoá bed ⇒ bao hình của nó biến mất khỏi cache`, svc.layBaoHinh(KHOA, 100, 820, 0, DAI) === null);
  svc.xinSong(KHOA, 'blob:bai-thu-nghiem', undefined);
  for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0));
  check(
    `  ĐỐI CHỨNG — sau khi xoá, lần xin sau giải mã LẠI (${soLuotGiaiMa} lượt > 1)`,
    soLuotGiaiMa === 2,
    `${soLuotGiaiMa}`,
  );

  /*
   * HAI BED MỘT BÀI. Khoá cache là khoá NGUỒN, nên bed A cuộn khỏi màn không được rút mất việc
   * mà bed B đang chờ — bed B đã xin rồi và `useEffect` của nó sẽ không chạy lại, nên nó sẽ nằm
   * với dải mờ vĩnh viễn. Dựng đúng cảnh ấy: một việc CHẬM chiếm luồng, việc của hai bed nằm
   * chờ trong hàng, rồi thử rút.
   */
  svc.xoaSong();
  treMs = 30;
  const KHOA2 = 'blob:bai-hai-bed';

  svc.xinSong('blob:bai-cham-1', 'blob:bai-cham-1', undefined); // chiếm luồng
  const boB = svc.subscribe(KHOA2, () => {});
  svc.xinSong(KHOA2, KHOA2, undefined); // nằm trong hàng
  svc.huyCho(KHOA2); // bed A rời màn — bed B vẫn nghe
  for (let i = 0; i < 40; i += 1) await new Promise((r) => setTimeout(r, 5));
  check(
    `bed A rời màn nhưng bed B còn nghe ⇒ việc VẪN nằm trong hàng và bài về`,
    svc.layBaoHinh(KHOA2, 100, 820, 0, DAI) !== null,
  );
  boB();

  svc.xoaSong();
  svc.xinSong('blob:bai-cham-2', 'blob:bai-cham-2', undefined); // chiếm luồng
  svc.xinSong(KHOA2, KHOA2, undefined);
  svc.huyCho(KHOA2); // không còn ai nghe
  for (let i = 0; i < 40; i += 1) await new Promise((r) => setTimeout(r, 5));
  check(
    `  ĐỐI CHỨNG — hết người nghe ⇒ việc BỊ RÚT khỏi hàng, không giải mã`,
    svc.layBaoHinh(KHOA2, 100, 820, 0, DAI) === null,
  );
  treMs = 0;

  svc.xoaSong();
  check(`dọn sạch ⇒ không còn bao hình nào tra được`, svc.layBaoHinh(KHOA, 100, 820, 0, DAI) === null);
  check(`đồng hồ giải mã của service cũng đếm được từ ngoài`, svc.demLuotGiaiMa() >= 2, `${svc.demLuotGiaiMa()}`);

  mt.dom.window.close();
}

async function phanVideoDai(): Promise<void> {
  console.log('\n§5 · VIDEO DÀI — tách WAV bằng FFmpeg, không giải mã MP4 trực tiếp');
  const { moMoiTruong } = await import('./dom-that');
  const mt = moMoiTruong();
  const { mockConvertFileSrc, mockIPC, clearMocks } = await import('@tauri-apps/api/mocks');
  const { taiByte } = await import('../../src/cut/services/giaiMaAmThanh');

  const calls: Array<{ cmd: string; args: any }> = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === 'stage_merge_dir') return '/tmp/sky-waveform-test';
    if (cmd === 'run_cut') return 10_000_000;
    throw new Error(`unexpected IPC ${cmd}`);
  });
  mockConvertFileSrc('macos');

  const wav = new ArrayBuffer(32);
  const fetched: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    fetched.push(String(url));
    return { ok: true, arrayBuffer: async () => wav } as any;
  };

  const got = await taiByte('/media/le-9m43.mp4', 'blob:mp4-cu');
  const run = calls.find((x) => x.cmd === 'run_cut');
  const ffargs = (run?.args?.args ?? []) as string[];
  check('video đi qua FFmpeg trước khi vẽ sóng', Boolean(run));
  check('FFmpeg bỏ hình, xuất WAV mono 22.050 Hz',
    ffargs.includes('-vn') && ffargs.includes('1') && ffargs.includes('22050')
      && ffargs.includes('pcm_s16le') && Boolean(ffargs.at(-1)?.endsWith('.wav')));
  check('WebKit chỉ nhận WAV đã tách, không nhận lại MP4 dài',
    got === wav && fetched.length === 1 && fetched[0].includes('.wav'), fetched.join(', '));

  clearMocks();
  calls.length = 0;
  fetched.length = 0;
  mockIPC((cmd) => {
    if (cmd === 'stage_merge_dir') return '/tmp/sky-waveform-test';
    if (cmd === 'run_cut') throw new Error('ffmpeg failed');
    return undefined;
  });
  mockConvertFileSrc('macos');
  let daNem = false;
  try {
    await taiByte('/media/le-9m43.mp4', 'blob:mp4-cu');
  } catch {
    daNem = true;
  }
  check('nếu FFmpeg lỗi thì báo hỏng, KHÔNG quay lại cách giải mã MP4 bị cụt', daNem && fetched.length === 0);

  clearMocks();
  mt.dom.window.close();
}

async function main(): Promise<void> {
  console.log('\n═══ GATE F1: DẢI SÓNG ÂM THẬT TRÊN TIMELINE ═══');
  phanGiongTruc();
  phanKeHoach();
  phanKimTuThap();
  phanHinhDang();
  phanDuongSong();
  phanBienDoDocDuoc();
  await phanCache();
  await phanVideoDai();
  console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failed} phép đỏ\n`);
  process.exit(failed === 0 ? 0 : 1);
}

void main();
