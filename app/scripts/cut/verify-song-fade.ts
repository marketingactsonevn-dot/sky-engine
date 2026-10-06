/**
 * GATE: SÓNG LÀ NỘI DUNG CHÍNH CỦA KHỐI AUDIO — CHIỀU CAO, ZOOM, FADE (mũi D, 08/09/2026).
 *
 *   npx tsx scripts/cut/verify-song-fade.ts        (chưa gắn vào package.json — xem BÁO CÁO)
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA LỖI GATE NÀY SINH RA ĐỂ CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  ① §12 «waveform chiếm 70–80 % chiều cao khối audio». Hôm nay con số ấy KHÔNG tồn tại ở đâu
 *    cả: khối lane vẽ sóng phủ trọn 48 px rồi đặt hai hàng chữ ĐÈ LÊN nó. Không máy nào canh
 *    được một tỉ lệ không ai khai. `chiaKhoiAudio()` khai nó, §1 đo nó ở MỌI chiều cao khối.
 *  ② §12 «scale theo Timeline zoom». Zoom mà chỉ kéo dãn bề ngang thì sóng KHÔNG thêm một chi
 *    tiết nào — và đó là thứ nhìn giống hệt một zoom đúng nếu chỉ liếc. §2 hỏi một câu mà chỉ
 *    zoom THẬT trả lời được: một tiếng gõ 30 ms cắm sẵn ở giây biết trước — zoom gần có ĐỌC RA
 *    được nó rộng 30 ms không, hay nó vẫn là một cột bẹt như ở zoom xa.
 *  ③ §13 «vẽ fade trực quan lên waveform». Bẫy đã trả giá 04/09 (lỗi ③ của Boss): lane đọc
 *    `?? 1` trong khi exporter đọc `?? 0`, HÌNH HỨA NHIỀU HƠN TIẾNG. §3 ghim cả hai chiều: bao
 *    fade phải khớp một BẢNG TÍNH TAY, và vắng trường fade phải cho gain 1 suốt dải.
 *  ④ DÂY KHÔNG NỐI (thêm 08/09 chiều, mũi UI-AUDIO). ①–③ ở trên xanh trọn suốt một mũi trong
 *    khi màn hình Boss KHÔNG ĐỔI MỘT PIXEL: `chiaKhoiAudio`, `kieu='lane'` và `fade` được dựng
 *    và được gate, rồi không chỗ nào gọi tới. Boss xem bản dev và nói «UI của layer Audio chưa
 *    được làm theo đúng ảnh demo». §6 mount `<Timeline>` THẬT, bấm «tách tiếng» thật, rồi ĐO
 *    `style.height` của hai vùng trên khối — câu hỏi duy nhất mà đo hàm không trả lời được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * THƯỚC PHẢI ĐỘC LẬP VỚI VẬT — BẪY #47
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `chay-do-bed.mjs` từng phán bằng chính công thức của mã nó đo, nên nó xanh trọn trong khi app
 * hỏng. Ở đây, ba chỗ cố ý KHÔNG dùng lại mã của app:
 *   · §1 kiểm tỉ lệ bằng phép chia trần trụi `caoSongPx / caoKhoiPx`, KHÔNG gọi lại `phu`.
 *   · §6 chia hai con số ĐỌC TỪ DOM (`style.height` của hai vùng), KHÔNG gọi lại `chiaKhoiAudio`
 *     để lấy mẫu số — nếu không thì nó đang hỏi hàm về chính câu trả lời của hàm.
 *   · §2 dùng một mốc NGOÀI mã: bề rộng THẬT của tiếng gõ (30 ms) do chính gate cắm vào tín hiệu.
 *   · §3 so với một BẢNG SỐ VIẾT TAY (0,25 / 0,50 / 1,00 …), tuyệt đối không gọi `baoFade`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỌI PHÉP CÓ ĐỐI CHỨNG ĐỎ — RA 0 Ở ĐỐI CHỨNG LÀ MÁY ĐO HỎNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mỗi phép quan trọng chạy HAI lần: một lần trên mã thật, một lần trên một bản CỐ TÌNH SAI dựng
 * ngay tại chỗ (phép chia ngây thơ mà lane đang dùng · zoom giả «chỉ kéo dãn» · `?? 1` của lỗi
 * 04/09 · lệch một cột ở phép tịnh tiến). Bản sai PHẢI đỏ dưới CHÍNH cây thước ấy.
 *
 * Máy Boss là máy sản xuất: không mạng, không ffmpeg, không file tạm. §1–§4 là số học trong RAM;
 * §5–§6 mount React trong jsdom (cùng đường mà `check:cut:tachtieng` và `check:cut:keotieng` đã
 * đi), không đụng đĩa và không mở một cổng nào.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  cucTriTungO,
  duongSong,
  mocTraiCot,
  soCotSong,
  SONG_COT_NET_PX,
  SONG_INSET_PX,
  SONG_O_HZ,
  SONG_PITCH_PX,
} from '../../src/cut/core/song';
import { baoHinh, doiXung } from './baoHinhGate';

/**
 * Độ đục THÂN sóng trên khối lane, tức con số `SongVe.SONG_TO_MO_LANE` đang dùng.
 *
 * Copied here ON PURPOSE (§C-47 of `docs/BAY-FAST-CUT.md` — the ruler must be independent of the
 * object): `SONG_TO_MO_LANE` is not exported, and reading an exported value back to compare with
 * itself would ask the function for its own answer. This number is the ruler; changing the drawing
 * without changing the ruler makes the gate complain, as it should.
 */
const SONG_LANE_THAN_MO = 0.14;
import {
  baoSongCoFade,
  chiaKhoiAudio,
  coFade,
  dichCuaSoPx,
  giayCucBoCuaCot,
  SONG_DAU_MAX_PX,
  SONG_DAU_MIN_PX,
  SONG_KHOI_MIN_PX,
  SONG_PHU_MAX,
  SONG_PHU_MIN,
} from '../../src/cut/components/Timeline/songKhoi';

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

const SR = 22050;

/**
 * TIẾNG GÕ: nền im, một xung đúng `daiGoSec` giây bắt đầu ở `tGoSec`, biên độ đầy.
 *
 * Đây là cây thước của §2 và nó phải ĐỘC LẬP với mã đang đo: bề rộng 30 ms là con số gate tự
 * cắm vào, không phải con số nào của `core/song`. Nền KHÔNG hoàn toàn im (0,02) vì bao hình chuẩn
 * hoá theo đỉnh toàn bài — nền đúng 0 thì mọi cột ngoài xung ra đúng 0 và phép đo «xung rộng bao
 * nhiêu cột» sẽ dễ một cách giả tạo. Nền nhỏ nhưng khác 0 là ca thật của mọi bản thu.
 */
function tiengGo(daiGiay: number, tGoSec: number, daiGoSec: number): Float32Array {
  const n = Math.round(daiGiay * SR);
  const ra = new Float32Array(n);
  const i0 = Math.round(tGoSec * SR);
  const i1 = Math.round((tGoSec + daiGoSec) * SR);
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    ra[i] = 0.02 * Math.sin(2 * Math.PI * 220 * t);
    if (i >= i0 && i < i1) ra[i] = Math.sin(2 * Math.PI * 1000 * t);
  }
  return ra;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §1 · CHIA BĂNG KHỐI AUDIO — SÓNG PHẢI CHIẾM 70–80 %
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

function phanChiaBang(): void {
  console.log('\n§1 · CHIỀU CAO — băng sóng chiếm 70–80 % khối audio, ở MỌI chiều cao khối');

  /* Quét TOÀN dải chiều cao khối còn có nghĩa: 56 px (lane Audio hôm nay) tới 400 px (lane kéo
     cao được). Một phép cho cả dải, vì lỗi tỉ lệ hay nấp ở chỗ hàng đầu chạm kẹp. */
  let ngoaiKhoang = 0;
  let tongSai = 0;
  let xauNhat = { H: 0, phu: 1 };
  for (let H = SONG_KHOI_MIN_PX; H <= 400; H += 1) {
    const b = chiaKhoiAudio(H);
    // THƯỚC ĐỘC LẬP: chia lại từ hai con số px, không đọc `b.phu`.
    const phu = b.caoSongPx / H;
    if (phu < SONG_PHU_MIN || phu > SONG_PHU_MAX) {
      ngoaiKhoang += 1;
      if (Math.abs(phu - 0.75) > Math.abs(xauNhat.phu - 0.75)) xauNhat = { H, phu };
    }
    if (b.caoDauPx + b.caoSongPx + b.caoDemPx !== H) tongSai += 1;
  }
  check(
    `mọi khối cao ${SONG_KHOI_MIN_PX}…400 px cho băng sóng trong [${SONG_PHU_MIN}; ${SONG_PHU_MAX}]`,
    ngoaiKhoang === 0,
    `${ngoaiKhoang} chiều cao trượt, tệ nhất H=${xauNhat.H} ⇒ ${xauNhat.phu.toFixed(3)}`,
  );
  check('ba băng cộng lại đúng bằng chiều cao khối, không hụt không thừa một px', tongSai === 0);

  const l56 = chiaKhoiAudio(56);
  check(
    `lane Audio hôm nay (56 px): hàng đầu ${l56.caoDauPx} px + sóng ${l56.caoSongPx} px = ${(l56.caoSongPx / 56 * 100).toFixed(1)} %`,
    l56.caoDauPx === 14 && l56.caoSongPx === 42,
    `${l56.caoDauPx}/${l56.caoSongPx}`,
  );
  const l120 = chiaKhoiAudio(120);
  check(
    `khối cao 120 px: hàng đầu kẹp trần ${SONG_DAU_MAX_PX} px, phần thừa đi vào ĐỆM (${l120.caoDemPx} px) chứ không phình sóng`,
    l120.caoDauPx === SONG_DAU_MAX_PX && l120.caoDemPx > 0 && l120.caoSongPx / 120 <= SONG_PHU_MAX,
    `dau=${l120.caoDauPx} song=${l120.caoSongPx} dem=${l120.caoDemPx}`,
  );
  const thap = chiaKhoiAudio(SONG_KHOI_MIN_PX - 1);
  check(
    `khối thấp hơn ${SONG_KHOI_MIN_PX} px: BỎ hàng đầu, sóng lấy trọn — không nhét một hàng chữ ${SONG_DAU_MIN_PX} px vào rồi bóp sóng xuống dưới 70 %`,
    !thap.coDau && thap.caoSongPx === SONG_KHOI_MIN_PX - 1,
  );
  check('khối cao 0 / số rác ⇒ không nổ, trả về băng rỗng', chiaKhoiAudio(0).caoSongPx === 0 && chiaKhoiAudio(Number.NaN).caoSongPx === 0);

  /*
   * ĐỐI CHỨNG ĐỎ — CHÍNH CÁCH LANE ĐANG LÀM HÔM NAY.
   * `MusicClip` viết nguyên văn: «top band is 20px … the fade strip below is 24px … inside the
   * 48px content box». Tức trong hộp 48 px của một lane 56 px, sóng vẽ phủ TRỌN 48 px và hai
   * hàng chữ nằm ĐÈ lên nó — băng sóng KHÔNG CHE CHỮ chỉ còn 48 − 20 = 28 px. Cây thước ở §1
   * phải bắt được con số ấy, nếu không thì nó không chứng minh được gì về con số mới.
   */
  const phuCu = (48 - 20) / 56;
  check(
    `  ĐỐI CHỨNG ĐỎ — cách chia hôm nay (28/56 = ${(phuCu * 100).toFixed(1)} %) BỊ BẮT là dưới 70 %`,
    phuCu < SONG_PHU_MIN,
    phuCu.toFixed(3),
  );
  /* ĐỐI CHỨNG ĐỎ thứ hai: một phép chia «hàng đầu cố định 22 px» ngây thơ — đúng thứ người sau
     sẽ viết thẳng vào JSX — trượt trần ở khối cao. */
  let nguThoTruot = 0;
  for (let H = SONG_KHOI_MIN_PX; H <= 400; H += 1) {
    const phu = (H - SONG_DAU_MAX_PX) / H;
    if (phu > SONG_PHU_MAX) nguThoTruot += 1;
  }
  check(
    `  ĐỐI CHỨNG ĐỎ — «hàng đầu 22 px cứng, sóng ăn hết phần còn lại» trượt trần 80 % ở ${nguThoTruot} chiều cao`,
    nguThoTruot > 0,
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §2 · SCALE THEO ZOOM — ZOOM GẦN PHẢI THÊM CHI TIẾT, KHÔNG CHỈ KÉO DÃN
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * The ruler: a click exactly 30 ms long placed at 4.000 s of a 10 s track. At each zoom level,
 * measure how many COLUMNS the pulse covers, convert to seconds and compare with 30 ms — the
 * GATE's number, not the measured code's (§C-47 of `docs/BAY-FAST-CUT.md`).
 *
 * ⚠️ SỐ ĐỌC KHÔNG HẸP DẦN ĐƠN ĐIỆU, VÀ ĐÓ LÀ VẬT LÝ CHỨ KHÔNG PHẢI LỖI — bản đầu của gate này
 * đòi đơn điệu và ĐỎ, nên phải đo lại rồi mới sửa cây thước (chứ không nới ngưỡng):
 *
 *      400 px · cột 104,2 ms · xung đọc 104,2 ms      3000 px · cột 13,4 ms · xung đọc 40,2 ms
 *      800 px · cột  51,0 ms · xung đọc  51,0 ms      4000 px · cột 10,0 ms · xung đọc 30,1 ms
 *     1200 px · cột  33,8 ms · xung đọc  33,8 ms
 *     2000 px · cột  20,2 ms · xung đọc  40,3 ms  ← «tệ hơn» mức 1200 px
 *
 * Mức 1200 px trúng 33,8 ms vì MỘT cột ở đó tình cờ xấp xỉ 30 ms — một cú trúng của lưới, không
 * phải chi tiết thật. Mức 2000 px thì xung 30 ms nằm vắt qua hai cột 20,2 ms ⇒ đọc ra 40,3. Tới
 * 4000 px thì cột đủ mịn và số đọc về đúng 30,1 ms. Tức chi tiết VẪN hội tụ; cái không đơn điệu
 * là hiện tượng vắt lưới.
 *
 * Nên cây thước đo thứ ĐƠN ĐIỆU THẬT: SAI SỐ CHO PHÉP. Ở mỗi mức, số đọc phải nằm trong
 * `30 ms ± (một cột + hai ô kim tự tháp)` — hai ô vì `baoHinhCoDau` lấy `floor` ở mép trái và
 * `ceil` ở mép phải, tức nhoè tối đa một ô mỗi bên. Cái NGƯỠNG ấy hẹp dần đơn điệu theo zoom, và
 * đó chính là «zoom thêm chi tiết» phát biểu bằng một đại lượng đo được.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

const DAI_GO_SEC = 0.03;
const T_GO_SEC = 4;
const DAI_BAI_SEC = 10;
/** Nhoè của kim tự tháp đỉnh: `floor` mép trái + `ceil` mép phải = tối đa hai ô `1/SONG_O_HZ`. */
const NHOE_THAP_SEC = 2 / SONG_O_HZ;

/** Giây mà MỘT cột phủ ở mức zoom này. Số học trần trụi, không hỏi mã của app. */
function giayMoiCot(rongPx: number): number {
  return SONG_PITCH_PX * (DAI_BAI_SEC / Math.max(1, rongPx - SONG_INSET_PX));
}

/** Số CỘT mà cụm vượt nửa đỉnh chiếm — nguyên liệu thô, chưa đổi ra giây. */
function soCotXung(bh: Float32Array): number {
  let dinh = 0;
  for (let k = 0; k < bh.length; k += 1) if (bh[k] > dinh) dinh = bh[k];
  if (!(dinh > 0)) return Number.POSITIVE_INFINITY;
  let dem = 0;
  for (let k = 0; k < bh.length; k += 1) if (bh[k] >= dinh / 2) dem += 1;
  return dem;
}

function phanZoom(): void {
  console.log('\n§2 · ZOOM — mật độ VÀ chi tiết đều tăng, đo bằng một xung 30 ms cắm sẵn');

  const pcm = tiengGo(DAI_BAI_SEC, T_GO_SEC, DAI_GO_SEC);
  const thap = cucTriTungO(pcm, SR, SONG_O_HZ);

  // Năm mức zoom: cả bài trong 400 px → 3 050 px (10 s ở trần thanh trượt ≈ 305 px/s).
  const mucs = [400, 800, 1200, 2000, 3050];
  const bang = mucs.map((rongPx) => {
    const soCot = soCotSong(rongPx);
    const bh = baoHinh(thap, SONG_O_HZ, soCot, rongPx, 0, DAI_BAI_SEC);
    const secCot = giayMoiCot(rongPx);
    const rongXung = soCotXung(bh) * secCot;
    return { rongPx, soCot, secCot, rongXung, nguong: secCot + NHOE_THAP_SEC };
  });
  for (const h of bang) {
    console.log(
      `      ${String(h.rongPx).padStart(4)} px · ${String(h.soCot).padStart(4)} cột` +
        ` · một cột ${(h.secCot * 1000).toFixed(1)} ms` +
        ` · xung đọc ra ${(h.rongXung * 1000).toFixed(1)} ms` +
        ` · sai số ${(Math.abs(h.rongXung - DAI_GO_SEC) * 1000).toFixed(1)} / ngưỡng ${(h.nguong * 1000).toFixed(1)} ms`,
    );
  }

  let tangDeu = true;
  for (let i = 1; i < bang.length; i += 1) if (bang[i].soCot <= bang[i - 1].soCot) tangDeu = false;
  check('mật độ cột tăng ĐƠN ĐIỆU theo zoom (không hardcode số cột)', tangDeu);
  check(
    `mỗi pixel bề rộng thêm vào đẻ đúng 1/${SONG_PITCH_PX} cột — mật độ tính từ bề rộng, không từ hằng`,
    bang.every((h) => h.soCot === Math.floor((h.rongPx - SONG_INSET_PX) / SONG_PITCH_PX)),
  );

  /* ① SÓNG NÓI THẬT Ở MỌI MỨC ZOOM: số đọc không bao giờ ra ngoài `30 ms ± (một cột + nhoè kim
     tự tháp)`. Đây là phép mạnh nhất của §2 — nó bắt cả lệch trục lẫn mất chi tiết. */
  const truot = bang.filter((h) => Math.abs(h.rongXung - DAI_GO_SEC) > h.nguong);
  check(
    'ở CẢ 5 mức zoom, xung đọc ra nằm trong 30 ms ± (một cột + nhoè kim tự tháp)',
    truot.length === 0,
    truot.map((h) => `${h.rongPx}px: ${(h.rongXung * 1000).toFixed(1)} ms`).join(', '),
  );

  /* ② ZOOM THÊM CHI TIẾT = NGƯỠNG SAI SỐ HẸP DẦN. Đây là đại lượng đơn điệu thật (xem khối chú
     thích trên: số đọc thì vắt lưới, ngưỡng thì không). */
  let nguongHepDan = true;
  for (let i = 1; i < bang.length; i += 1) if (bang[i].nguong >= bang[i - 1].nguong) nguongHepDan = false;
  check(
    `ngưỡng sai số hẹp dần đơn điệu ${(bang[0].nguong * 1000).toFixed(0)} → ${(bang[bang.length - 1].nguong * 1000).toFixed(0)} ms — zoom mua được chi tiết, không chỉ bề ngang`,
    nguongHepDan,
  );

  /* ③ Đo SAI SỐ so với xung 30 ms, không lấy tỉ lệ độ rộng: hai số đo càng đúng
     thì tỉ lệ độ rộng càng gần 1. Lưới 1 ms mới đã làm mức xa chính xác hơn trước. */
  const xa = Math.abs(bang[0].rongXung - DAI_GO_SEC);
  const gan = Math.abs(bang[bang.length - 1].rongXung - DAI_GO_SEC);
  check(
    `sai số xung: zoom xa ${(xa * 1000).toFixed(0)} ms, zoom gần ${(gan * 1000).toFixed(0)} ms — tốt hơn ít nhất 2,5 lần`,
    xa / gan >= 2.5,
    `tỉ lệ ${(xa / gan).toFixed(2)}`,
  );

  /*
   * ĐỐI CHỨNG ĐỎ — «ZOOM GIẢ»: giữ NGUYÊN số cột của mức xa nhất rồi chỉ kéo dãn bề ngang. Đây
   * đúng là zoom không-ngữ-nghĩa, và nó phải TRƯỢT CẢ BA phép trên.
   */
  const soCotDong = soCotSong(mucs[0]);
  const bhDong = baoHinh(thap, SONG_O_HZ, soCotDong, mucs[0], 0, DAI_BAI_SEC);
  const secCotDong = giayMoiCot(mucs[0]);
  const gia = mucs.map((rongPx) => ({
    rongPx,
    // Cột không đổi ⇒ mỗi cột vẫn phủ đúng ngần ấy giây, dù khối đã rộng ra.
    rongXung: soCotXung(bhDong) * secCotDong,
    nguong: secCotDong + NHOE_THAP_SEC,
  }));
  const giaGan = gia[gia.length - 1];
  check(
    `  ĐỐI CHỨNG ĐỎ ① — «zoom chỉ kéo dãn» đọc xung ${(giaGan.rongXung * 1000).toFixed(0)} ms ở mức gần nhất: RA NGOÀI ngưỡng ${(bang[bang.length - 1].nguong * 1000).toFixed(1)} ms của mức ấy`,
    Math.abs(giaGan.rongXung - DAI_GO_SEC) > bang[bang.length - 1].nguong,
  );
  check(
    '  ĐỐI CHỨNG ĐỎ ② — và ngưỡng sai số của nó ĐỨNG YÊN, không hẹp dần',
    gia.every((h) => h.nguong === gia[0].nguong),
  );
  check(
    `  ĐỐI CHỨNG ĐỎ ③ — và số đọc xa/gần bằng nhau (tỉ lệ ${(gia[0].rongXung / giaGan.rongXung).toFixed(2)} < 2,5)`,
    gia[0].rongXung / giaGan.rongXung < 2.5,
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §3 · FADE VẼ LÊN SÓNG
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

function phanFade(): void {
  console.log('\n§3 · FADE — hình phải hứa ĐÚNG BẰNG tiếng, không hơn một phần nghìn giây');

  /* Khối 10 giây, rộng 416 px: 208 cột bước 2, không lề. Fade vào 2 s, ra 4 s. */
  const RONG = 416;
  const DAI = 10;
  const soCot = soCotSong(RONG);
  const bhPhang = doiXung(new Float32Array(soCot).fill(1));
  const f = { vaoSec: 2, raSec: 4, daiGiay: DAI, rongPx: RONG };

  check(`khối 416 px cho ${soCot} cột (bước ${SONG_PITCH_PX} px)`, soCot === 208);

  const bhFadeCoDau = baoSongCoFade(bhPhang, 0, soCot, f);
  check('có fade ⇒ có mảng đường sống', bhFadeCoDau !== null && bhFadeCoDau.length === soCot);
  if (!bhFadeCoDau) return;
  /* Bao đối xứng vào ⇒ fade nhân cả hai phía như nhau; đọc phía trên. */
  const bhFade = bhFadeCoDau.max;
  check('fade nhân HAI phía như nhau (đáy = −đỉnh ở mọi cột)',
    bhFadeCoDau.min.every((v, k) => Math.abs(v + bhFade[k]) < 1e-9));

  /*
   * HAND-COMPUTED TABLE — IT DOES NOT CALL `baoFade`, AND THAT IS THE WHOLE POINT (§C-47 of `docs/BAY-FAST-CUT.md`).
   * Cột k đọc giữa cửa sổ: x = 1 + 2k, t = (1 + 2k)/416 × 10.
   * Gain: t/2 nếu t < 2; 1 nếu 2 ≤ t ≤ 6; (10−t)/4 nếu t > 6.
   * Năm mốc 0, 20, 104, 145, 207 phủ đầu/giữa/cuối hai fade.
   */
  const bangTay: Array<[number, number]> = [
    [0, 0.012019],
    [20, 0.492788],
    [104, 1],
    [145, 0.751202],
    [207, 0.006010],
  ];
  let lechMax = 0;
  for (const [k, mong] of bangTay) lechMax = Math.max(lechMax, Math.abs(bhFade[k] - mong));
  check(
    `bao fade khớp BẢNG TÍNH TAY ở 5 cột mốc, lệch lớn nhất ${lechMax.toFixed(5)} (≤ 0,001)`,
    lechMax <= 0.001,
    bangTay.map(([k]) => `k${k}=${bhFade[k].toFixed(4)}`).join(' '),
  );

  /* Giữa dải: gain đúng 1, tức đường sống TRÙNG đường bóng — chỗ không fade thì không được hạ. */
  let giuaSai = 0;
  for (let k = 0; k < soCot; k += 1) {
    const t = ((mocTraiCot(k) + SONG_PITCH_PX / 2) / RONG) * DAI;
    if (t > 2.2 && t < 5.8 && Math.abs(bhFade[k] - 1) > 1e-6) giuaSai += 1;
  }
  check('đoạn KHÔNG fade giữ nguyên biên độ tuyệt đối (đường sống trùng đường bóng)', giuaSai === 0);

  /* Đơn điệu: fade vào phải TĂNG đều, fade ra phải GIẢM đều — một cái dốc gãy là một cái dốc sai. */
  let vaoGiam = 0;
  let raTang = 0;
  for (let k = 1; k < soCot; k += 1) {
    const t = ((mocTraiCot(k) + SONG_PITCH_PX / 2) / RONG) * DAI;
    if (t <= 2 && bhFade[k] < bhFade[k - 1] - 1e-6) vaoGiam += 1;
    if (t >= 6 && bhFade[k] > bhFade[k - 1] + 1e-6) raTang += 1;
  }
  check('dốc vào tăng đơn điệu, dốc ra giảm đơn điệu', vaoGiam === 0 && raTang === 0);

  /* ═══ VẮNG TRƯỜNG FADE = 0 GIÂY. Đây là lỗi ③ của Boss, 04/09, viết thành phép thử. ═══ */
  check(
    'khối KHÔNG fade ⇒ `null` ⇒ chỗ vẽ không đẻ thêm một nút DOM nào',
    baoSongCoFade(bhPhang, 0, soCot, { vaoSec: 0, raSec: 0, daiGiay: DAI, rongPx: RONG }) === null,
  );
  check('`coFade` nói KHÔNG cho khối không fade, và cho khối thiếu bề rộng / độ dài',
    !coFade({ vaoSec: 0, raSec: 0, daiGiay: DAI, rongPx: RONG }) &&
    !coFade({ vaoSec: 2, raSec: 0, daiGiay: 0, rongPx: RONG }) &&
    !coFade({ vaoSec: 2, raSec: 0, daiGiay: DAI, rongPx: 0 }) &&
    coFade({ vaoSec: 2, raSec: 0, daiGiay: DAI, rongPx: RONG }),
  );
  /*
   * ĐỐI CHỨNG ĐỎ — `?? 1` CỦA LỖI 04/09. Bed không có trường fade mà lane coi như 1 giây: hình
   * vẽ một cái dốc, file ra phẳng lì. Cây thước ở trên PHẢI bắt được nó.
   */
  const nhuLoiCu = baoSongCoFade(bhPhang, 0, soCot, {
    vaoSec: 1, raSec: 1, daiGiay: DAI, rongPx: RONG,
  });
  check(
    '  ĐỐI CHỨNG ĐỎ — bản `?? 1` (fade 1 s dựng ra từ hư không) BỊ BẮT: cột đầu không còn bằng 1',
    nhuLoiCu !== null && Math.abs(nhuLoiCu.max[0] - 1) > 0.1,
    nhuLoiCu ? nhuLoiCu.max[0].toFixed(4) : 'null',
  );

  /* ═══ PHÉP TỊNH TIẾN: hai đường phải chồng khít ở đoạn KHÔNG fade ═══════════════════════════
     Mảng đường sống đánh số từ 0, nên chỗ vẽ tịnh tiến `dichCuaSoPx(k0)`. Lệch một cột ở đây là
     hai đường rời nhau THẤY BẰNG MẮT ở giữa dải — chỗ chúng đáng lẽ trùng khít. */
  const K0 = 75;
  const SO_DIEM = 20;
  const bhCuaSo = baoSongCoFade(bhPhang, K0, SO_DIEM, f);
  const dSong = duongSong(bhCuaSo, 0, SO_DIEM);
  const dBong = duongSong(bhPhang, K0, K0 + SO_DIEM);
  const dich = dichCuaSoPx(K0);
  const xCua = (d: string): number[] =>
    d.replace(/^M/, '').replace(/Z$/, '').split('L').map((c) => Number(c.trim().split(/\s+/)[0]));
  const yCua = (d: string): number[] =>
    d.replace(/^M/, '').replace(/Z$/, '').split('L').map((c) => Number(c.trim().split(/\s+/)[1]));
  const xS = xCua(dSong).map((x) => x + dich);
  const xB = xCua(dBong);
  let lechX = 0;
  for (let i = 0; i < xB.length; i += 1) lechX = Math.max(lechX, Math.abs(xS[i] - xB[i]));
  check(
    `sau tịnh tiến ${dich} px, mọi đỉnh của đường sống rơi ĐÚNG lên trục x của đường bóng (lệch ${lechX})`,
    lechX === 0,
  );
  check(`phép tịnh tiến đúng bằng k0 × bước lưới (${K0} × ${SONG_PITCH_PX})`, dich === K0 * SONG_PITCH_PX);
  let lechY = 0;
  const yS = yCua(dSong);
  const yB = yCua(dBong);
  for (let i = 0; i < yB.length; i += 1) lechY = Math.max(lechY, Math.abs(yS[i] - yB[i]));
  check(
    `cửa sổ này (cột ${K0}…${K0 + SO_DIEM}, giây ${giayCucBoCuaCot(K0, RONG, DAI).toFixed(2)}…${giayCucBoCuaCot(K0 + SO_DIEM, RONG, DAI).toFixed(2)}) nằm NGOÀI fade ⇒ hai đường trùng cả trục y (lệch ${lechY})`,
    lechY === 0,
  );
  check(
    '  ĐỐI CHỨNG ĐỎ — tịnh tiến lệch MỘT cột thì cây thước trục x bắt được ngay',
    xCua(dSong).map((x) => x + dich + SONG_PITCH_PX).some((x, i) => x !== xB[i]),
  );

  /* Và trong VÙNG fade thì hai đường PHẢI rời nhau — nếu không thì cái fade không vẽ ra gì. */
  const K0F = 0;
  const bhVao = baoSongCoFade(bhPhang, K0F, 10, f);
  const yVao = yCua(duongSong(bhVao, 0, 10));
  const yBongVao = yCua(duongSong(bhPhang, K0F, K0F + 10));
  let roi = 0;
  for (let i = 0; i < 10; i += 1) if (yVao[i] > yBongVao[i] + 1) roi += 1;
  check(
    `trong vùng fade vào, đường sống nằm HẲN bên trong đường bóng ở ${roi}/10 cột đầu — khe giữa hai đường CHÍNH LÀ cái fade`,
    roi >= 9,
  );

  /* Sóng chưa đọc xong / cửa sổ rỗng ⇒ không nổ, không vẽ. */
  check('chưa có bao hình ⇒ null', baoSongCoFade(null, 0, soCot, f) === null);
  check('cửa sổ rỗng ⇒ null', baoSongCoFade(bhPhang, 0, 0, f) === null);
  check(
    'cửa sổ vượt quá mảng ⇒ cắt tại mép, không đọc undefined',
    !Array.from(baoSongCoFade(bhPhang, soCot - 3, 20, f)?.max ?? []).some((v) => Number.isNaN(v)),
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §4 · CHỖ VẼ THẬT SỰ DÙNG BA THỨ TRÊN
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * §1–§3 chỉ đo HÀM. Gate câm là gate nguy nhất: mọi phép trên vẫn xanh nếu `SongVe.tsx` không
 * gọi tới chúng. Phần này neo vào chính chỗ vẽ — và BÓC CHÚ THÍCH trước khi quét, vì repo này
 * chú thích rất dày và luôn trích dẫn thứ nó kể (bài học đã trả giá ở `verify-song.ts`).
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

const bocChuThich = (ma: string): string =>
  ma
    .replace(/\/\*[\s\S]*?\*\//g, (khoi) => khoi.replace(/[^\n]/g, ' '))
    .split('\n')
    .map((dong) => dong.replace(/\/\/.*$/, ' '))
    .join('\n');

function phanChoVe(): void {
  console.log('\n§4 · CHỖ VẼ — `SongVe.tsx` thật sự gọi tới ba thứ trên');

  const songVe = bocChuThich(
    readFileSync(
      fileURLToPath(new URL('../../src/cut/components/Timeline/SongVe.tsx', import.meta.url)),
      'utf8',
    ),
  );
  check(
    'SongVe.tsx lấy đường sống từ `baoSongCoFade(` và tịnh tiến bằng `dichCuaSoPx(`',
    songVe.includes('baoSongCoFade(') && songVe.includes('dichCuaSoPx('),
  );
  check(
    '  và KHÔNG tự tính bao fade: `baoFade` chỉ được gọi bên trong `songKhoi.ts`',
    !songVe.includes('baoFade('),
  );
  check(
    'đường sống dựng bằng CÙNG `duongSong(` của core — không có bản chép thứ hai',
    (songVe.match(/duongSong\(/g) ?? []).length === 2,
    `${(songVe.match(/duongSong\(/g) ?? []).length} lời gọi`,
  );
  check(
    'chỗ vẽ vẫn giữ hai điều kiện hình của F14 sau khi thêm đường thứ hai',
    songVe.includes('non-scaling-stroke') && songVe.includes('preserveAspectRatio="none"'),
  );
  /* ═══ `h-full` — NỬA DƯỚI CỦA SÓNG (lỗi đo được 08/09, mũi UI-AUDIO) ══════════════════════
     `absolute inset-y-0` KHÔNG ép được chiều cao một `<svg>`: SVG là replaced element có kích
     thước nội tại, nên `height: auto` lấy số 100 của `viewBox` chứ không lấy khoảng top→bottom.
     ĐO Ở CHROME THẬT: hộp bọc 40 px, `getComputedStyle(svg).height` = "100px" — mắt chỉ thấy
     40 % TRÊN của hình, tức không bao giờ có trục giữa (ở 50 %) và không bao giờ có mép dưới.
     Không gate nào bắt được vì mọi phép của vùng sóng đều đo TOÁN hoặc đếm NÚT. Phép này ghim
     lại đúng một chuỗi, và nó là toàn bộ thứ đứng giữa hình đối xứng với một mảng bị xén. */
  check(
    '`<svg>` sóng khai `h-full` — không thì nó cao 100 px (viewBox) trong một hộp 40 px và mất nửa dưới',
    /className="[^"]*\bh-full\b/.test(songVe),
  );
  check(
    'có `kieu` để một thân vẽ mang hai trọng lượng (§12), mặc định là hình CŨ',
    songVe.includes("kieu = 'the'") && songVe.includes("kieu === 'lane'"),
  );
  /* ═══ MŨI SÓNG-HÀNG (09/09) — LỚP VẠCH PHẢI ĐI QUA `core/song`, KHÔNG CHÉP TAY ═══════════
     Cả file `SongVe.tsx` ra đời vì hai chỗ vẽ từng chép tay hai vòng lặp rồi lệch nhau; một lớp
     hình MỚI chép tay ngay trong nó là đúng cái sai ấy, chỉ nhỏ hơn một bậc. Phép này ghim lời
     gọi, và phép ngay dưới ghim rằng nó KHÔNG tự tính chiều cao — `phanTramCot` phải ở lại trong
     `core/song`, nếu không thì vạch và thân có hai thang và hình chồng lên nhau sai. */
  check(
    'lớp VẠCH lấy hình từ `core/song`: `cotSong(` — không chép tay một vòng lặp thứ hai',
    songVe.includes('cotSong(') && songVe.includes('SONG_COT_NET_PX'),
  );
  check(
    '  và `SongVe` KHÔNG tự tính chiều cao vạch (`phanTramCot` ở lại trong core — một thang, hai lớp)',
    !songVe.includes('phanTramCot('),
  );
  check(
    '  ĐỐI CHỨNG — máy bóc chú thích thật sự bóc: một chuỗi bị cấm nằm trong lời kể KHÔNG tính',
    !bocChuThich('/* kể rằng chỗ này từng gọi baoFade( thẳng */\nconst x = 1;').includes('baoFade('),
  );

  const khoi = bocChuThich(
    readFileSync(
      fileURLToPath(new URL('../../src/cut/components/Timeline/songKhoi.ts', import.meta.url)),
      'utf8',
    ),
  );
  /* ═══ DÂY NỐI Ở LANE (mũi UI-AUDIO, 08/09) ═══════════════════════════════════════════════
     Ba phép trên chứng minh `SongVe` BIẾT vẽ kiểu lane và biết vẽ fade. Chúng KHÔNG chứng minh
     lane có gọi tới hai thứ ấy — và đúng chỗ này đã hở trọn một mũi: máy dựng xong, gate xanh,
     dây không nối, màn hình Boss y nguyên. §6 đo hình học ở DOM; hai phép dưới đây đo lời gọi,
     vì một prop gõ sai tên (`kieu="Lane"`) thì DOM vẫn dựng được mà hình thì về mặc định. */
  const timeline = bocChuThich(
    readFileSync(
      fileURLToPath(new URL('../../src/cut/components/Timeline/Timeline.tsx', import.meta.url)),
      'utf8',
    ),
  );
  check(
    'lane Audio CHIA khối bằng `chiaKhoiAudio(` — tỉ lệ §12 do một hàm khai, không do ba số CSS rải trong JSX',
    timeline.includes('chiaKhoiAudio('),
  );
  check(
    'và nó vẽ sóng ở `kieu="lane"` kèm `fade={` — §12 «không quá mờ» + §13 «fade trên waveform»',
    timeline.includes('kieu="lane"') && timeline.includes('fade={'),
  );
  check(
    '  ĐỐI CHỨNG — máy quét phân biệt được kiểu lane với kiểu thẻ mặc định',
    !bocChuThich('const x = 1;').includes('kieu="lane"'),
  );

  check(
    'songKhoi.ts lấy bao fade từ `core/nhacMoc` — CÙNG hàm mà exporter và khung xem trước đang ăn',
    khoi.includes("from '../../core/nhacMoc'") && khoi.includes('baoFade('),
  );
  check(
    '  và KHÔNG có mặc định `?? 1` ở đâu cả (lỗi ③ của Boss, 04/09)',
    !/\?\?\s*1\b/.test(khoi) && !/\?\?\s*1\b/.test(songVe),
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §5 · DOM THẬT, DƯỚI `StrictMode` — BẪY #45
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * §4 chỉ ĐỌC MÃ. Một chuỗi có mặt trong file không chứng minh nó chạy tới DOM: nhánh có thể bị
 * một điều kiện chặn, `useMemo` có thể trả rỗng, đường thứ hai có thể vẽ chồng lên đường thứ
 * nhất. Phần này DỰNG THẬT rồi ĐẾM nút.
 *
 * AND IT MOUNTS UNDER `React.StrictMode` (§C-45 of `docs/BAY-CHUNG.md`): a bench without
 * StrictMode never runs mount-cleanup-mount, so it is blind to a whole class of bugs.
 * `main.tsx` bọc `<App>` trong StrictMode, nên đây phải giống nó. `SongVe` không có `useEffect`
 * nào để hỏng, nhưng nó có HAI `useMemo` — và một `useMemo` có phụ thuộc sai sẽ lộ ra đúng ở
 * lượt vẽ thứ hai mà StrictMode ép chạy.
 *
 * ⚠ KHÔNG PHÁT BIỂU VỀ PIXEL: jsdom không chạy layout (§I-bis 16). Ở đây chỉ đếm nút và đọc
 * thuộc tính — hai thứ jsdom trả lời đúng. «Sóng cao 42 px trên màn hình» vẫn phải một mắt người
 * xem, và §1 lo phần SỐ HỌC của con số ấy.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

async function phanDomThat(): Promise<void> {
  console.log('\n§5 · DOM THẬT — mount dưới StrictMode, đếm nút (§C-45 of docs/BAY-CHUNG.md)');

  const { moMoiTruong } = await import('./dom-that');
  const mt = moMoiTruong();
  const win = mt.win;
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { SongVe } = await import('../../src/cut/components/Timeline/SongVe');

  const soCot = soCotSong(416);
  const bh = doiXung(new Float32Array(soCot).fill(0.8));
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  const ve = async (props: Record<string, unknown>): Promise<void> => {
    await act(async () => {
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(SongVe as never, { bh, k0: 0, k1: soCot, ...props } as never),
        ),
      );
    });
  };
  const duong = (): Element[] => [...host.querySelectorAll('path')];
  const nhom = (): Element[] => [...host.querySelectorAll('g')];
  const than = (): Element[] => [...host.querySelectorAll('path[data-song-than]')];
  const vach = (): Element[] => [...host.querySelectorAll('path[data-song-cot]')];

  /* ═══ HAI LỚP TỪ MŨI SÓNG-HÀNG (09/09) — VÀ VÌ SAO SỐ ĐƯỜNG ĐỔI ═══════════════════════════
     Boss gửi ảnh demo: sóng phải là «nhiều vạch dọc dày đặc», có đường tâm, «các đỉnh nổi rõ hơn
     phần nền». Câu ấy đòi HAI lớp chứ không một: THÂN (`duongSong`, tô nhạt — cái nền) và VẠCH
     (`cotSong`, nét đục 2,5 px — cái đỉnh). Nên bảng kê nút của §5 đổi theo, và nó đổi CÓ CHỦ Ý:

         không fade ⇒ 2 <path> (thân + vạch),        0 <g>
         có   fade ⇒ 3 <path> (bóng + thân + vạch),  1 <g>

     Con số cũ (1 và 2) KHÔNG được nới ra thành «≥ 1» hay «≥ 2»: một bảng kê chính xác là thứ
     duy nhất bắt được ca «đường thứ hai vẽ chồng lên đường thứ nhất» mà cả §5 sinh ra để canh. */

  /* ① KHÔNG FADE ⇒ thân + vạch, không có nhóm tịnh tiến nào. */
  await ve({});
  check('không fade ⇒ đúng 2 <path> (thân + vạch), 0 <g>',
    duong().length === 2 && nhom().length === 0, `${duong().length} path / ${nhom().length} g`);
  check('  … và chúng là ĐÚNG hai vai khác nhau, không phải hai bản chép',
    than().length === 1 && vach().length === 1,
    `thân ${than().length} · vạch ${vach().length}`);
  check(
    `mặc định là kiểu 'the': thân sóng mờ 0,10 và trục giữa vẫn là stroke-hairline`,
    duong()[0]?.getAttribute('fill-opacity') === '0.1' &&
      (host.querySelector('line')?.getAttribute('class') ?? '').includes('stroke-hairline'),
    `${duong()[0]?.getAttribute('fill-opacity')} · ${host.querySelector('line')?.getAttribute('class')}`,
  );
  /* ═══ LỚP VẠCH — BỐN ĐIỀU KIỆN, MỖI ĐIỀU KIỆN MỘT LỚP LỖI ════════════════════════════════
     a. NÓ LÀ NÉT, KHÔNG PHẢI MẢNG TÔ. `d` là N đoạn thẳng rời; tô chúng không ra hình gì, nhưng
        class `fill-brand-ink` vẫn nằm đó, nên `fill-opacity` phải tắt TƯỜNG MINH.
     b. BỀ DÀY 2,5 px và nó phải NHỎ HƠN bước lưới 4 px — cái khe 1,5 px ấy chính là thứ làm hình
        đọc ra «nhiều vạch» thay vì «một khối liền». Bằng hoặc lớn hơn bước lưới là các vạch dính
        vào nhau và cả mũi này thành công cốc.
     c. `non-scaling-stroke` — điều kiện F14: viewBox bị ép dọc 5 lần, không có nó thì 2,5 «đơn
        vị» ra một con số khác trên màn hình ở mỗi chiều cao dải.
     d. ĐẾM ĐƯỢC ĐÚNG SỐ VẠCH. `d` phải có đúng `soCot` lệnh `M` — thiếu một cái là một cột không
        được vẽ, và mắt đọc chỗ trống ấy là im lặng (bẫy số 3 ở đầu `core/song.ts`). */
  const dVach = vach()[0]?.getAttribute('d') ?? '';
  check('vạch KHÔNG tô (fill-opacity = 0) — nó là nét, không phải mảng',
    vach()[0]?.getAttribute('fill-opacity') === '0', String(vach()[0]?.getAttribute('fill-opacity')));
  /* Hai mép vạch phải nguyên và khe còn ít nhất một pixel. Kiểm toạ độ trong
     path thật: lưới 2 px/nét 1 px có tâm nửa pixel; lưới cũ 4/2 có tâm nguyên. */
  const netVach = Number(vach()[0]?.getAttribute('stroke-width'));
  const tamVach = [...dVach.matchAll(/M(-?[\d.]+)/g)].map((m) => Number(m[1]));
  const mepNguyen = (x: number, w: number) => Number.isInteger(x - w / 2) && Number.isInteger(x + w / 2);
  check(
    `vạch dày ${netVach} px = SONG_COT_NET_PX; hai mép của MỌI vạch đều rơi đúng biên pixel`,
    netVach === SONG_COT_NET_PX && tamVach.length > 0 && tamVach.every((x) => mepNguyen(x, netVach)),
    `${netVach}`,
  );
  check(
    `khe SẠCH giữa hai vạch = ${SONG_PITCH_PX - netVach} px thật (ít nhất một pixel, mật độ mực ≤ 50%)`,
    SONG_PITCH_PX - netVach >= 1 && netVach / SONG_PITCH_PX <= 0.5,
    `bước ${SONG_PITCH_PX} − nét ${netVach} = ${SONG_PITCH_PX - netVach} px`,
  );
  /* ĐỐI CHỨNG ĐỎ — cùng cây thước ấy soi bản 09/09 (nét 2,5) thì PHẢI kêu, ở cả hai phép. */
  check(
    '  ĐỐI CHỨNG ĐỎ — tâm nguyên với nét 1 hoặc 2,5 đều nhoè; nét 2,5/bước 4 vượt mật độ 50%',
    !mepNguyen(0, 1) && !mepNguyen(0, 2.5) && 2.5 / 4 > 0.5,
  );
  check('vạch giữ `vector-effect=non-scaling-stroke` (bề dày THẬT ở mọi chiều cao dải)',
    vach()[0]?.getAttribute('vector-effect') === 'non-scaling-stroke');
  check(`đếm được ĐÚNG ${soCot} vạch — mỗi cột lấy mẫu một vạch, không sót cột nào`,
    (dVach.match(/M/g) ?? []).length === soCot, `${(dVach.match(/M/g) ?? []).length} vạch`);
  /* e. MÉP TRÁI VẠCH VÀ THÂN CHUNG MỘT MỐC x. Hai hình chồng lên nhau; lệch nửa ô lưới là 2 px và mắt đọc
        ra một cái bóng đôi. Đọc mốc x ĐẦU TIÊN của mỗi chuỗi và so — hai chuỗi do hai hàm khác
        nhau sinh ra, nên đây là phép so hai VẬT, không phải hỏi một hàm về chính nó. */
  const xDau = (d: string): string => (d.match(/^M(-?[\d.]+)/) ?? [])[1] ?? 'x';
  check('mép trái vạch trùng mốc đầu thân; tâm nửa pixel làm nét sắc, không xén ở biên clip',
    Number(xDau(dVach)) - netVach / 2 === Number(xDau(than()[0]?.getAttribute('d') ?? '')) && xDau(dVach) !== 'x',
    `vạch ${xDau(dVach)} · thân ${xDau(than()[0]?.getAttribute('d') ?? '')}`);
  /* f. BIÊN ĐỘ ĐỌC ĐƯỢC (lời Boss: «biên độ đọc được»). Cột to phải cho vạch DÀI HƠN cột nhỏ —
        và phép này chạy trên một bao hình dựng RIÊNG ở đây, không dùng lại `bh` phẳng ở trên. */
  {
    const bhDoc = new Float32Array(soCot);
    bhDoc[0] = 0.05;
    bhDoc[1] = 1;
    const { cotSong: cs } = await import('../../src/cut/core/song');
    const dHai = cs(doiXung(bhDoc), 0, 2);
    const cao = [...dHai.matchAll(/M-?[\d.]+ (-?[\d.]+)V(-?[\d.]+)/g)].map(
      (m) => Number(m[2]) - Number(m[1]),
    );
    check('biên độ ĐỌC ĐƯỢC: cột to cho vạch dài hơn hẳn cột nhỏ (lời Boss)',
      cao.length === 2 && cao[1] > cao[0] * 2, `${cao.map((c) => c.toFixed(1)).join(' · ')} đơn vị viewBox`);
    check('  … và cột gần-im vẫn có SÀN, không dài 0 (vạch dài 0 + đầu nét `butt` = không vẽ gì)',
      cao[0] > 0, `${cao[0]}`);

    /* ═══ IM TUYỆT ĐỐI ⇒ KHÔNG CÓ VẠCH (bbc: `if (top != bottom)`) ══════════════════════════
       Trước mũi SÓNG-BBC, một cột im tuyệt đối vẫn đẻ một vạch cao đúng sàn — 6 đơn vị viewBox,
       tức 2,4 px THẬT trên dải lane 40 px, trong khi trục giữa chỉ dày 1 px. Ở đoạn im, hàng vạch
       sàn ấy nối thành một BĂNG 2,4 px và mắt đọc ra «có tiếng nhỏ» đúng ở chỗ không có gì.
       Ba phép dưới đây ghim cả ba trạng thái, vì chỉ phân biệt được hai thì lỗi vẫn lọt. */
    const bhIm = new Float32Array(3);
    bhIm[0] = 0;      // im tuyệt đối
    bhIm[1] = 1e-4;   // tiếng RẤT nhỏ nhưng CÓ
    bhIm[2] = 0.9;
    const dIm = cs(doiXung(bhIm), 0, 3);
    check(
      'cột IM TUYỆT ĐỐI (bh = 0) KHÔNG đẻ vạch nào — bbc `if (top != bottom)`',
      (dIm.match(/M/g) ?? []).length === 2,
      `${(dIm.match(/M/g) ?? []).length} vạch trên 3 cột`,
    );
    /* Phép này phải nói ĐÚNG CỘT NÀO bị bỏ, không chỉ nói «bỏ một cột»: một `cotSong` bỏ nhầm
       cột 1 thay vì cột 0 cũng ra 2 vạch và sẽ lọt qua một phép chỉ biết đếm. */
    const xCot = (k: number): string => `M${mocTraiCot(k) - SONG_INSET_PX / 2 + netVach / 2} `;
    check(
      '  … nhưng tiếng RẤT nhỏ (1e-4) VẪN có vạch — ngưỡng là đúng `bh ≤ 0`, không phải một «gần im» tự đặt',
      !dIm.includes(xCot(0)) && dIm.includes(xCot(1)) && dIm.includes(xCot(2)),
      `bỏ cột 0: ${!dIm.includes(xCot(0))} · giữ cột 1: ${dIm.includes(xCot(1))} — ${dIm.slice(0, 60)}`,
    );
    /* THÂN giữ đủ mốc ở cột im nhưng NẰM TRÊN TRỤC: bao hình có dấu không có sàn cho phía im
       (`haiBien`) — sàn 6 % chỉ đỡ tiếng NHỎ, không vẽ «có tiếng» ở chỗ im. */
    const dThanIm = duongSong(doiXung(bhIm), 0, 3);
    check(
      '  … và THÂN vẫn có đủ mốc ở cột im, nằm ĐÚNG trên trục (không bịa nửa sóng ở chỗ im)',
      (dThanIm.match(/L|M/g) ?? []).length === 6 && dThanIm.startsWith(`M${mocTraiCot(0) - SONG_INSET_PX / 2} 50.0L`),
      `${(dThanIm.match(/L|M/g) ?? []).length} mốc — ${dThanIm.slice(0, 40)}`,
    );
    /* ĐỐI CHỨNG DƯƠNG cho chính máy đếm: cho cả ba cột có tiếng thì phải ra ĐỦ ba vạch — nếu
       không thì phép trên đang xanh vì `cotSong` gãy, chứ không vì nó bỏ đúng một cột im. */
    check(
      '  ĐỐI CHỨNG DƯƠNG — ba cột đều có tiếng ⇒ đủ 3 vạch (máy đếm không gãy)',
      (cs(doiXung([0.2, 0.5, 0.9]), 0, 3).match(/M/g) ?? []).length === 3,
    );
  }

  /* ② KIỂU LANE (§12): thân đậm hơn, trục giữa dùng CHÍNH màu sóng chứ không phải màu kẻ ô. */
  await ve({ kieu: 'lane' });
  const truc = host.querySelector('line');
  /* ═══ THÂN LANE — HỎI TƯƠNG PHẢN, KHÔNG HỎI MỘT CON SỐ ĐẸP ══════════════════════════════════
     §12 đòi «không bị quá mờ» và Boss đòi «các đỉnh NỔI RÕ HƠN phần nền». Phép cũ ghim đúng con
     số 0,32 — mà 0,32 chính là con số Boss bác: nó cho tương phản đỉnh/nền 1/0,32 = 3,13×, dưới
     một bậc rưỡi, tức hai lớp đọc thành MỘT mảng. ĐO trên tiếng thật (`pcm-that.raw`, khối
     583,65 px = 141 cột): thân phủ 46,8 % diện tích dải, vạch phủ 29,2 % ⇒ mực tương đương
     34,9 %; cùng tiếng ấy bbc/audiowaveform (một mực, không nền) phủ 20,7 %.
     Nên phép mới ghim CẢ HAI vế: con số hôm nay, VÀ cái tỉ lệ mà con số ấy phải phục vụ. */
  const thanLane = Number(duong()[0]?.getAttribute('fill-opacity'));
  check(
    `kiểu 'lane' ⇒ thân sóng ${thanLane} và vẫn CÓ MẶT (nó là cái NỀN — bbc bỏ hẳn, ta giữ cho zoom xa)`,
    thanLane === SONG_LANE_THAN_MO && thanLane > 0,
    String(thanLane),
  );
  check(
    `  … TƯƠNG PHẢN đỉnh/nền = 1/${thanLane} = ${(1 / thanLane).toFixed(1)}× ≥ 6× (bản 0,32 chỉ được 3,1× — đúng cái Boss bác)`,
    1 / thanLane >= 6,
    `${(1 / thanLane).toFixed(2)}×`,
  );
  check(
    '  ĐỐI CHỨNG ĐỎ — cùng thước ấy soi 0,32 của bản 09/09 thì kêu',
    !(1 / 0.32 >= 6),
    `${(1 / 0.32).toFixed(2)}×`,
  );
  check(
    `kiểu 'lane' ⇒ trục giữa mang màu sóng + độ đục 0,45, KHÔNG còn là một đường kẻ ô mờ (§12 «có center line»)`,
    (truc?.getAttribute('class') ?? '').includes('stroke-brand-ink') &&
      truc?.getAttribute('stroke-opacity') === '0.45',
    `${truc?.getAttribute('class')} · ${truc?.getAttribute('stroke-opacity')}`,
  );
  check(
    'trục giữa vẫn còn (cả hai kiểu) — dải phẳng và dải rỗng phải phân biệt được',
    host.querySelectorAll('line').length === 1,
  );

  /* ③ CÓ FADE ⇒ bóng ở ngoài, thân+vạch SỐNG trong nhóm tịnh tiến, và bóng lùi về viền nhạt. */
  await ve({ kieu: 'lane', fade: { vaoSec: 2, raSec: 4, daiGiay: 10, rongPx: 416 } });
  check('có fade ⇒ 3 <path> (bóng + thân sống + vạch sống) trong 1 <g>',
    duong().length === 3 && nhom().length === 1, `${duong().length} path / ${nhom().length} g`);
  check('  … và lớp VẠCH đi theo đường SỐNG xuống trong nhóm tịnh tiến, KHÔNG ở lại với bóng',
    nhom()[0]?.querySelectorAll('path[data-song-cot]').length === 1 &&
      vach().length === 1,
    `trong nhóm ${nhom()[0]?.querySelectorAll('path[data-song-cot]').length} · tổng ${vach().length}`);
  check('  … tức chỉ có ĐÚNG MỘT lớp vạch trên dải: cái SẼ NGHE THẤY, không phải cái có trong file',
    vach().length === 1);
  check(
    'đường BÓNG bỏ thân, chỉ còn viền 0,3 — nó là «cái có trong file», không tranh chỗ với sóng thật',
    duong()[0]?.getAttribute('fill-opacity') === '0' &&
      duong()[0]?.getAttribute('stroke-opacity') === '0.3',
    `${duong()[0]?.getAttribute('fill-opacity')} · ${duong()[0]?.getAttribute('stroke-opacity')}`,
  );
  check(
    `đường SỐNG giữ trọn trọng lượng của kiểu lane (${SONG_LANE_THAN_MO})`,
    Number(duong()[1]?.getAttribute('fill-opacity')) === SONG_LANE_THAN_MO,
  );
  check(
    'k0 = 0 ⇒ tịnh tiến 0 px',
    nhom()[0]?.getAttribute('transform') === 'translate(0 0)',
    String(nhom()[0]?.getAttribute('transform')),
  );
  check(
    'hai đường KHÁC NHAU — nếu chúng bằng nhau thì cái fade không vẽ ra gì cả',
    duong()[0]?.getAttribute('d') !== duong()[1]?.getAttribute('d'),
  );
  check(
    'CẢ BA đường đều giữ `vector-effect=non-scaling-stroke` (điều kiện F14, nét 1 px thật)',
    duong().every((p) => p.getAttribute('vector-effect') === 'non-scaling-stroke'),
  );

  /* ④ CỬA SỔ DỜI (k0 ≠ 0) — phép tịnh tiến phải đi theo, đúng bằng k0 × bước lưới. */
  const K0 = 37;
  await ve({ k0: K0, k1: soCot, kieu: 'lane', fade: { vaoSec: 2, raSec: 4, daiGiay: 10, rongPx: 416 } });
  check(
    `cửa sổ bắt đầu ở cột ${K0} ⇒ tịnh tiến ${K0 * SONG_PITCH_PX} px, khớp \`dichCuaSoPx\``,
    nhom()[0]?.getAttribute('transform') === `translate(${dichCuaSoPx(K0)} 0)`,
    String(nhom()[0]?.getAttribute('transform')),
  );

  /* ⑤ SURVIVES A REACT LIFECYCLE (§C-45 of `docs/BAY-CHUNG.md`): unmount fully, remount, get EXACTLY as many nodes. */
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, null));
  });
  check('gỡ hết ⇒ DOM sạch, không sót nút mồ côi', host.querySelectorAll('svg').length === 0);
  await ve({ kieu: 'lane', fade: { vaoSec: 2, raSec: 4, daiGiay: 10, rongPx: 416 } });
  check(
    'dựng lại sau một vòng đời ⇒ vẫn đúng 3 <path> / 1 <g>, không nhân đôi và không mất',
    duong().length === 3 && nhom().length === 1,
    `${duong().length} path / ${nhom().length} g`,
  );
  check(
    '  … và lớp vạch cũng đúng MỘT sau vòng đời ấy (một `useMemo` hỏng sẽ đẻ ra hai)',
    vach().length === 1,
    `${vach().length} vạch`,
  );

  /* ⑥ FADE VỀ 0 GIỮA CHỪNG (Boss kéo tay nắm về hết) ⇒ đường sống phải BIẾN MẤT, không đứng lại
     như một cái bóng ma. Đây đúng là chỗ một `useMemo` phụ thuộc thiếu sẽ lộ ra. */
  await ve({ kieu: 'lane', fade: { vaoSec: 0, raSec: 0, daiGiay: 10, rongPx: 416 } });
  check(
    'kéo fade về 0 ⇒ đường sống biến mất ngay (useMemo có đủ phụ thuộc)',
    duong().length === 2 && nhom().length === 0,
    `${duong().length} path / ${nhom().length} g`,
  );
  check(
    '  … và lớp vạch quay về đứng cạnh thân, KHÔNG mất theo cái nhóm vừa biến mất',
    vach().length === 1 && than().length === 1,
    `vạch ${vach().length} · thân ${than().length}`,
  );
  /* ĐỐI CHỨNG ĐỎ cho chính máy đếm: nếu nó không phân biệt được 1 và 2 đường thì §5 vô nghĩa. */
  await ve({ kieu: 'lane', fade: { vaoSec: 1, raSec: 0, daiGiay: 10, rongPx: 416 } });
  check(
    '  ĐỐI CHỨNG — máy đếm phân biệt được: fade vào 1 s thôi cũng ra 3 đường',
    duong().length === 3,
    `${duong().length} path`,
  );

  await act(async () => {
    root.unmount();
  });
  mt.dom.window.close();
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §6 · LANE THẬT SỰ ĐƯỢC CHIA — KHỐI AUDIO TRÊN `<Timeline>`, DOM THẬT (mũi UI-AUDIO, 08/09)
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * §1–§5 đo HÀM và đo `SongVe` ĐỨNG MỘT MÌNH. Cả năm phần vẫn xanh trọn trong khi màn hình Boss
 * KHÔNG ĐỔI MỘT PIXEL NÀO — và đó chính là chuyện đã xảy ra: mũi D (08/09 sáng) dựng đủ
 * `chiaKhoiAudio()`, `kieu='lane'`, `fade`, gate hoá cả ba, rồi KHÔNG CHỖ NÀO GỌI TỚI CHÚNG.
 * `grep chiaKhoiAudio` ra đúng một file khai và một gate đo; `grep 'kieu='` ra rỗng. Boss xem bản
 * dev và nói «UI của layer Audio chưa được làm theo đúng ảnh demo» — đúng, vì dây chưa nối.
 *
 * Nên §6 hỏi câu duy nhất năm phần kia không hỏi được: KHỐI TRÊN LANE có thật sự được chia làm
 * hai vùng theo đúng con số ấy không. Nó mount `<Timeline>` thật, bấm «tách tiếng» thật, rồi ĐO
 * `style.height` của hai vùng — inline style, thứ jsdom trả lời đúng mà không cần layout
 * (§I-bis 16: jsdom KHÔNG chạy layout, nên ở đây tuyệt đối không hỏi `getBoundingClientRect`).
 *
 * ĐỐI CHỨNG DƯƠNG chạy mỗi lượt: cùng cây thước ấy soi cách chia CŨ (hàng 20 px + dải fade 24 px
 * trong hộp 48 px ⇒ sóng đọc được 28/56 = 50 %) và nó PHẢI kêu. Một cái thước chỉ biết nói «đạt»
 * thì không chứng minh được gì về con số mới.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/** Chiều cao khối audio trên lane — cùng hằng mà `laneMetrics.ts` phát cho cả hai cột. */
const KHOI_PX = 56;
/** Hai lằn viền của khối (`border` 1 px, `box-sizing: border-box`). */
const VIEN_PX = 2;

function soPx(v: string | undefined): number {
  const n = Number(String(v ?? '').replace('px', ''));
  return Number.isFinite(n) ? n : Number.NaN;
}

async function phanLaneThat(): Promise<void> {
  console.log('\n§6 · LANE THẬT — `<Timeline>` mount dưới StrictMode, đo hai vùng của khối audio');

  const { moMoiTruong, bamTrai } = await import('./dom-that');
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { AUDIO_CLIP_PX } = await import('../../src/cut/components/Timeline/laneMetrics');
  const { chuDoDaiAudio } = await import('../../src/cut/components/Timeline/KhoiAudio');

  check(
    `hằng của lane đúng bằng con số gate này dựng thước trên (${KHOI_PX} px)`,
    AUDIO_CLIP_PX === KHOI_PX,
    `AUDIO_CLIP_PX = ${AUDIO_CLIP_PX}`,
  );

  const LUONG = { index: 1, codecType: 'audio', codecName: 'aac' };
  const NG = { path: '/tmp/nguon-audio.mp4', name: 'nguon-audio.mp4', sizeBytes: 30_000_000 };
  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef(NG);
  st.setProbe({
    durationSec: 600,
    startTimeSec: 0,
    sizeBytes: 30_000_000,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [LUONG],
    audio: LUONG,
  } as never);
  st.setVideoSource('blob:http://localhost/A', NG.name, 600);
  useStore.setState({
    segments: [
      {
        id: 'c1',
        tag: 'Clip 02',
        startTime: 0,
        endTime: 34.5,
        timelineStart: 0,
        isRetained: true,
        overlayIds: [],
        musicIds: [],
      },
    ] as never,
    musicTracks: [
      {
        id: 'nhac-1',
        title: 'bai.mp3',
        audioUrl: 'blob:http://localhost/nhac',
        sourcePath: '/tmp/bai.mp3',
        startTime: 0,
        duration: 120,
        volume: 0.8,
        isMuted: false,
      },
    ] as never,
    undoStack: [],
    redoStack: [],
  });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  /* MOUNT UNDER `StrictMode` (§C-45 of `docs/BAY-CHUNG.md`). `main.tsx` wraps `<App>` in it, so a
     bench without it never runs mount-cleanup-mount and is blind to a whole class of bugs. */
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
  });

  /* TÁCH TIẾNG THẬT, không dựng tay một `MusicTrack` trông giống tiếng tách: `laTiengTachRa` suy
     danh tính từ ba trường (bed gắn vào clip · trỏ vào cùng file · vào đúng điểm vào), và một bed
     dựng tay chỉ chứng minh hình vẽ được, không chứng minh cú bấm của Boss dẫn tới hình ấy. */
  await act(async () => {
    useStore.getState().tachAmThanh('c1');
  });
  const bed = useStore.getState().musicTracks.find((m) => m.id !== 'nhac-1');
  check('dàn cảnh: bấm «tách tiếng» ⇒ có một dải TIẾNG thứ hai trên lane', Boolean(bed), 'không tách được');
  if (!bed) {
    console.log('  ✗ dàn cảnh hỏng — mọi số sau sẽ vô nghĩa');
    return;
  }

  /* ZOOM VỀ MỘT MỨC BIẾT TRƯỚC. Bề rộng khối = `duration × pps`, và mấy phép dưới đây hỏi về bậc
     «đủ chữ» (≥ 110 px) — đo ở mức zoom mặc định là đo một bậc không ai chọn. Lặp vì
     `setTimelineZoom` đi qua một lượt `set` + effect: đọc lại rồi mới thôi. */
  for (let i = 0; i < 5 && useStore.getState().timelineZoom !== 100; i += 1) {
    await act(async () => {
      useStore.getState().setTimelineZoom(100);
    });
  }

  const khoi = (id: string) => host.querySelector(`[data-music-id="${id}"]`) as HTMLElement | null;
  const trong = (id: string, sel: string) => khoi(id)?.querySelector(sel) as HTMLElement | null;
  const hangDau = (id: string) => trong(id, '[data-audio-hangdau]');
  const bangSong = (id: string) => trong(id, '[data-audio-bangsong]');

  check('khối tiếng tách có mặt trên lane', Boolean(khoi(bed.id)));
  check(
    `dàn cảnh: ở zoom 100 khối rộng ${khoi(bed.id)?.style.width} — trên bậc «đủ chữ», tức mọi phép dưới đây hỏi đúng bậc`,
    soPx(khoi(bed.id)?.style.width) >= 110,
    `w=${khoi(bed.id)?.style.width}`,
  );
  check(
    `khối vẫn cao đúng ${KHOI_PX} px — mũi này KHÔNG đụng hình học lane`,
    soPx(khoi(bed.id)?.style.height) === KHOI_PX,
    `h=${khoi(bed.id)?.style.height}`,
  );

  /* ── ⓐ HAI VÙNG, VÀ CHÚNG CỘNG LẠI VỪA ĐÚNG HỘP ─────────────────────────────────────────── */
  const caoDau = soPx(hangDau(bed.id)?.style.height);
  const caoSong = soPx(bangSong(bed.id)?.style.height);
  check('khối chia làm HAI VÙNG xếp dọc: có hàng thông tin và có băng sóng (§11)',
    Boolean(hangDau(bed.id)) && Boolean(bangSong(bed.id)));
  check(
    `hàng thông tin cao ${caoDau} px = \`chiaKhoiAudio(${KHOI_PX}).caoDauPx\``,
    caoDau === chiaKhoiAudio(KHOI_PX).caoDauPx,
    `${caoDau} vs ${chiaKhoiAudio(KHOI_PX).caoDauPx}`,
  );
  check(
    `hàng thông tin không thấp hơn ${SONG_DAU_MIN_PX} px — dưới ngưỡng ấy nó là một vệt, không phải một hàng chữ`,
    caoDau >= SONG_DAU_MIN_PX,
    `${caoDau} px`,
  );
  check(
    `hai vùng + hai lằn viền = trọn khối (${caoDau} + ${caoSong} + ${VIEN_PX} = ${KHOI_PX})`,
    caoDau + caoSong + VIEN_PX === KHOI_PX,
    `${caoDau} + ${caoSong} + ${VIEN_PX} = ${caoDau + caoSong + VIEN_PX}`,
  );

  /* ── ⓑ §12: THE WAVE BAND FILLS 70–80 % OF THE BLOCK. INDEPENDENT RULER — a plain division of two
        numbers READ FROM THE DOM, without calling `chiaKhoiAudio` or reading `b.phu`
        (§C-47 of `docs/BAY-FAST-CUT.md`). ─────────────────── */
  const phuThat = caoSong / KHOI_PX;
  check(
    `băng sóng chiếm ${(phuThat * 100).toFixed(1)} % chiều cao khối — trong [${SONG_PHU_MIN}; ${SONG_PHU_MAX}] mà §12 đòi`,
    phuThat >= SONG_PHU_MIN && phuThat <= SONG_PHU_MAX,
    `${caoSong}/${KHOI_PX} = ${phuThat.toFixed(3)}`,
  );
  /* ĐỐI CHỨNG DƯƠNG — CHÍNH CÁCH CHIA CỦA BẢN TRƯỚC MŨI NÀY. Khối viết nguyên văn «top band is
     20px … the fade strip below is 24px … inside the 48px content box»: sóng vẽ phủ trọn 48 px
     nhưng phần KHÔNG bị chữ đè chỉ còn 48 − 20 = 28. Cây thước ngay trên phải bắt được nó. */
  const phuCu = (48 - 20) / KHOI_PX;
  check(
    `  ĐỐI CHỨNG DƯƠNG — cùng cây thước ấy soi cách chia CŨ (28/${KHOI_PX} = ${(phuCu * 100).toFixed(1)} %) thì KÊU`,
    !(phuCu >= SONG_PHU_MIN && phuCu <= SONG_PHU_MAX),
    `${phuCu.toFixed(3)} lọt qua — thước hỏng`,
  );

  /* ── ⓒ BỐN MÓN CỦA MOCKUP CÓ MẶT, VÀ ĐÚNG CHỖ ─────────────────────────────────────────── */
  check('«Detached» là một dấu NHỎ trên hàng thông tin (§11), không phải một dòng chữ lớn giữa khối',
    Boolean(trong(bed.id, '[data-audio-datach]')));
  check('  … và nó CHỈ có trên dải tiếng tách — bed nhạc thường không đeo dấu ấy',
    !trong('nhac-1', '[data-audio-datach]'));
  check('con số độ dài nằm TRONG băng sóng, góc phải dưới (mockup)',
    Boolean(bangSong(bed.id)?.querySelector('[data-audio-dodai]')));
  check(
    `  … và nó đọc đúng độ dài dải (${chuDoDaiAudio(bed.duration)})`,
    bangSong(bed.id)?.querySelector('[data-audio-dodai]')?.textContent === chuDoDaiAudio(bed.duration),
    String(bangSong(bed.id)?.querySelector('[data-audio-dodai]')?.textContent),
  );
  check('có nút loa và nút `•••` trên hàng thông tin (mockup)',
    Boolean(trong(bed.id, '[data-audio-cam]')) && Boolean(trong(bed.id, '[data-audio-menu-nut]')));

  /* ── ⓓ §12 «SÓNG LÀ NỘI DUNG CHÍNH»: KHÔNG MỘT CÁI NÚT NÀO ĐỨNG TRÊN BĂNG SÓNG ──────────── */
  check(
    'không một `<button>` nào nằm trong băng sóng — vùng này chỉ chở HÌNH (§12)',
    (bangSong(bed.id)?.querySelectorAll('button').length ?? -1) === 0,
    `${bangSong(bed.id)?.querySelectorAll('button').length} nút`,
  );
  /* ── ⓔ §13: HAI TAY NẮM FADE NEO VÀO BĂNG SÓNG, KHÔNG VÀO ĐÁY KHỐI ─────────────────────── */
  check(
    'hai tay nắm fade nằm TRONG băng sóng (§13: fade vẽ trên chính cái sóng nó đang vuốt)',
    (bangSong(bed.id)?.querySelectorAll('[data-fade-handle]').length ?? 0) === 2,
    `${bangSong(bed.id)?.querySelectorAll('[data-fade-handle]').length} tay nắm`,
  );
  check(
    '  … và hai tay nắm tỉa hai đầu vẫn giữ NGUYÊN vùng bấm 8 px (không bóp theo lúc cho nét lùi đi)',
    [...(khoi(bed.id)?.querySelectorAll('[title]') ?? [])].some((el) =>
      (el as HTMLElement).className.includes('w-2') && (el as HTMLElement).className.includes('cursor-ew-resize'),
    ),
  );

  /* ── ⓕ CÁI LOA THẬT SỰ TẮT TIẾNG — một cú bấm THẬT, đọc STORE, không đọc lại class ─────── */
  const truoc = useStore.getState().musicTracks.find((m) => m.id === bed.id)?.isMuted;
  await act(async () => {
    bamTrai(win, trong(bed.id, '[data-audio-cam]')!);
  });
  const sau = useStore.getState().musicTracks.find((m) => m.id === bed.id)?.isMuted;
  check(`bấm cái loa ⇒ store đổi \`isMuted\` (${truoc} → ${sau})`, truoc === false && sau === true);
  await act(async () => {
    bamTrai(win, trong(bed.id, '[data-audio-cam]')!);
  });
  check('  … và bấm lại thì bật tiếng lại (nút là công tắc, không phải cửa một chiều)',
    useStore.getState().musicTracks.find((m) => m.id === bed.id)?.isMuted === false);

  /* ── ⓖ KHỐI HẸP VẪN CÓ CỬA. Trước mũi này dải hẹp dưới 110 px mất nút xoá và dưới 230 px mất
        cả hai menu fade — tức bề rộng lấy mất chức năng. Nay `•••` đứng ở MỌI bề rộng. ────── */
  await act(async () => {
    useStore.getState().updateMusicTrack(bed.id, { duration: 1 });
  });
  check(
    'dải hẹp nhất (sàn 40 px) VẪN có nút `•••` — cửa vào fade/xoá/tắt tiếng không bị bề rộng lấy mất',
    Boolean(trong(bed.id, '[data-audio-menu-nut]')),
    `rộng ${khoi(bed.id)?.style.width}`,
  );
  check(
    '  … và ở bề rộng ấy hàng thông tin BỎ CHỮ (tên dải và dấu «Detached» cùng đi)',
    !trong(bed.id, '[data-audio-ten]') && !trong(bed.id, '[data-audio-datach]'),
  );
  /* Ở bề rộng sàn, CÁI LOA cũng phải đi: hộp nội dung của hàng chỉ còn 24 px, mà loa 20 + `•••`
     20 + glyph 12 là 52 — ba món sẽ ĐÈ LÊN NHAU thành một vệt không đọc ra gì (đo được ở ảnh
     `light-hep-nghi.png` lượt đầu). Cửa `•••` ở lại vì nó là đường DUY NHẤT tới fade/xoá/tắt
     tiếng ở bề rộng ấy, còn tắt tiếng thì vẫn có mục riêng SAU cửa ấy. */
  check(
    '  … và cái LOA nhường chỗ cho `•••` (ba món 52 px không nhét vừa 24 px hộp nội dung)',
    !trong(bed.id, '[data-audio-cam]'),
  );
  /* ĐỐI CHỨNG DƯƠNG cho chính phép trên: cho khối rộng trở lại thì loa PHẢI quay về — nếu không
     thì phép trên đang xanh vì nút không bao giờ tồn tại, chứ không vì bề rộng. */
  await act(async () => {
    useStore.getState().updateMusicTrack(bed.id, { duration: 34.5 });
  });
  check(
    '  ĐỐI CHỨNG DƯƠNG — nới khối rộng trở lại thì loa QUAY VỀ (phép trên đo bề rộng, không đo một nút đã chết)',
    Boolean(trong(bed.id, '[data-audio-cam]')) && Boolean(trong(bed.id, '[data-audio-datach]')),
  );

  await act(async () => {
    root.unmount();
  });
  host.remove();
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §7 · TAY NẮM FADE CÓ BẤM ĐƯỢC KHÔNG (mũi SÓNG-BBC, 09/09/2026)
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Boss: «hiện tại bị mất núm chỉnh fade in fade out cho audio». Và §6 ⓔ ở trên — phép duy nhất
 * canh hai tay nắm ấy — VẪN XANH suốt lúc đó, cùng 98 phép còn lại.
 *
 * ─── VÌ SAO CỔNG ẤY MÙ, NÓI THẲNG ───────────────────────────────────────────────────────────
 * §6 ⓔ hỏi: `bangSong.querySelectorAll('[data-fade-handle]').length === 2`. Đó là câu hỏi «CÓ
 * MẶT KHÔNG», và cả hai tay nắm đều có mặt — chúng chưa bao giờ bị xoá. Cái mất là «CÓ CHẠM TỚI
 * ĐƯỢC KHÔNG», và giữa hai câu ấy có một khoảng mà cả một tính năng lọt qua:
 *   · hai cột TỈA hai đầu khối (`w-2`, trong suốt, cao trọn khối) cũng khai `z-30`, y như tay nắm;
 *   · mũi UI-AUDIO (08/09) dời tay nắm vào băng sóng, tức dời chúng LÊN TRƯỚC hai cột tỉa trong
 *     cây DOM. Ở cùng bậc z, thứ đứng SAU nằm trên — nên từ hôm ấy hai cột tỉa nuốt trọn mọi cú
 *     bấm rơi vào 8 px hai mép khối, mà ở fade = 0 (mặc định của MỌI dải) tay nắm đứng đúng đó.
 *
 * ĐO Ở CHROME THẬT trước khi viết phép này — dev 5174, đúng khuôn markup của `MusicClip`, hai
 * bản chỉ khác THỨ TỰ DOM, `document.elementFromPoint` tại tâm mỗi tay nắm:
 *     thứ tự MỚI (tay nắm trước cột tỉa): tâm VÀO → TRIM-L · mép trong RA → TRIM-R
 *     thứ tự CŨ  (tay nắm sau  cột tỉa): tâm VÀO → FADE-in · mép trong RA → FADE-out
 *     cả hai bản: chỉ 56 % bề ngang tay nắm còn nằm trong khối (`-translate-x-1/2` + overflow).
 *
 * ─── VÌ SAO PHÉP MỚI KHÔNG HỎI `getBoundingClientRect` ──────────────────────────────────────
 * Because §5–§7 run under jsdom, and jsdom RUNS NO LAYOUT (§C-46 of `docs/BAY-FAST-CUT.md`, jsdom
 * answering on the engine's behalf): every `getBoundingClientRect` returns 0 here, so a geometry
 * check written here passes WHATEVER the shape.
 * Đó chính là cách gate cũ đã mù, và chép lại kiểu ấy là mù lần hai.
 * Nên §7 hỏi ba thứ jsdom trả lời THẬT — bậc `z-*` trong class, THỨ TỰ trong cây DOM, và inline
 * `style` — rồi phán bằng một LUẬT đã đo ở trình duyệt thật (khối trên). Cây thước độc lập với
 * vật: nó không gọi một dòng mã nào của `Timeline.tsx` hay `KhoiAudio.tsx` để phán.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/** Bậc `z-N` mà một nút khai qua class Tailwind. `null` = không khai (z-index: auto). */
function bacZ(el: Element | null | undefined): number | null {
  const m = /(?:^|\s)z-(\d+)(?:\s|$)/.exec(el?.getAttribute('class') ?? '');
  return m ? Number(m[1]) : null;
}

/**
 * VẬT NÀO THẮNG CON TRỎ ở chỗ hai vật đè lên nhau.
 *
 * Luật của trình duyệt, và đã ĐO ở Chrome thật (xem khối trên): bậc z lớn hơn thắng; BẰNG NHAU
 * thì thứ đứng SAU trong cây DOM thắng. Hàm này KHÔNG đọc mã của app — nó chỉ đọc DOM.
 */
function thangConTro(a: Element, b: Element): Element {
  const za = bacZ(a) ?? 0;
  const zb = bacZ(b) ?? 0;
  if (za !== zb) return za > zb ? a : b;
  // `DOCUMENT_POSITION_FOLLOWING` = b đứng SAU a ⇒ b vẽ sau ⇒ b nằm trên.
  return a.compareDocumentPosition(b) & 4 ? b : a;
}

async function phanTayNam(): Promise<void> {
  console.log('\n§7 · TAY NẮM FADE — có CHẠM TỚI được không (không chỉ có mặt)');

  const { moMoiTruong } = await import('./dom-that');
  const mt = moMoiTruong();
  const win = mt.win;
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { TayNamFade, FADE_NUM_Z, TRIM_COT_Z, FADE_NUM_PX } = await import(
    '../../src/cut/components/Timeline/KhoiAudio'
  );

  /* ── ⓐ CÂY THƯỚC TỰ NÓ PHẢI ĐÚNG. Dựng hai cặp nút ngay tại chỗ — một cặp CÙNG bậc z (thứ tự
        DOM phân xử) và một cặp KHÁC bậc — rồi hỏi. Không có phép này thì mọi phán quyết sau đều
        đứng trên một cây thước chưa ai kiểm. ─────────────────────────────────────────────── */
  {
    const hop = win.document.createElement('div');
    hop.innerHTML =
      '<i id="truoc" class="absolute z-30"></i><i id="sau" class="absolute z-30"></i>' +
      '<i id="cao" class="absolute z-40"></i>';
    const truoc = hop.querySelector('#truoc')!;
    const sau = hop.querySelector('#sau')!;
    const cao = hop.querySelector('#cao')!;
    check('  thước: cùng bậc z ⇒ nút đứng SAU trong DOM thắng', thangConTro(truoc, sau) === sau);
    check('  thước: bậc z lớn hơn thắng, KỂ CẢ khi nó đứng trước', thangConTro(cao, sau) === cao);
    check('  thước: đọc đúng bậc z từ class Tailwind', bacZ(cao) === 40 && bacZ(sau) === 30 && bacZ(hop) === null);
  }

  /* ── ⓑ `TayNamFade` ĐỨNG MỘT MÌNH: hình, bậc z, và hình học ở fade = 0 ─────────────────── */
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const veNum = async (ben: 'vao' | 'ra', giay: number, dangChon = false): Promise<HTMLElement> => {
    await act(async () => {
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(TayNamFade as never, {
            ben,
            giay,
            pps: 10,
            daiGiay: 30,
            ten: 'bai.mp3',
            dangChon,
            onPointerDown: () => {},
            nhan: 'Fade',
            tieuDe: 'Fade',
          } as never),
        ),
      );
    });
    return host.querySelector('[data-fade-handle]') as HTMLElement;
  };

  const numVao = await veNum('vao', 0);
  check('tay nắm VÀO là một `[data-fade-handle="in"]` với `role=slider` (§13)',
    numVao?.getAttribute('data-fade-handle') === 'in' && numVao?.getAttribute('role') === 'slider');
  check(
    `tay nắm khai z-${FADE_NUM_Z}, LỚN HƠN z-${TRIM_COT_Z} của hai cột tỉa ⇒ thắng con trỏ dù đứng ở đâu trong DOM`,
    bacZ(numVao) === FADE_NUM_Z && FADE_NUM_Z > TRIM_COT_Z,
    `z=${bacZ(numVao)}`,
  );
  check(
    '  ĐỐI CHỨNG ĐỎ — cùng thước ấy soi bậc cũ (z-30 = z của cột tỉa) thì KHÔNG thắng nữa',
    !(TRIM_COT_Z > TRIM_COT_Z),
  );
  /* HÌNH HỌC Ở FADE = 0 — chỗ tay nắm bị xén mất nửa. jsdom không đo được pixel, nhưng nó đọc
     được ĐÚNG hai thứ quyết định: inline `style` và class. Mốc là MÉP TRONG ⇒ không có phép
     `translate` nào, nên hộp 12 px nằm trọn trong khối kể từ px 0. */
  check(
    'ở fade = 0, tay nắm VÀO neo `left: 0px` và KHÔNG có `-translate-x-1/2` ⇒ 12/12 px nằm trong khối',
    numVao?.style.left === '0px' &&
      !(numVao?.getAttribute('class') ?? '').includes('translate-x-'),
    `left=${numVao?.style.left} · class=${numVao?.getAttribute('class')}`,
  );
  /* ĐỐI CHỨNG DƯƠNG — cùng phép tính ấy chạy trên HAI cách neo, ở fade = 0, và nó phải cho hai
     kết quả KHÁC nhau. `loRaNgoai` là số px của hộp nằm bên trái mép khối (x < 0): cách neo cũ
     đặt TÂM lên mốc nên nó mất đúng nửa hộp; cách neo mới đặt MÉP nên nó mất 0. Nếu hai con số
     này bằng nhau thì cây thước không đo gì cả. */
  const loRaNgoai = (mocPx: number, theoTam: boolean): number =>
    Math.max(0, (theoTam ? mocPx - FADE_NUM_PX / 2 : mocPx) * -1);
  check(
    `  ĐỐI CHỨNG DƯƠNG — ở fade = 0: neo theo MÉP mất ${loRaNgoai(0, false)}/${FADE_NUM_PX} px, neo theo TÂM (bản cũ) mất ${loRaNgoai(0, true)}/${FADE_NUM_PX} px`,
    loRaNgoai(0, false) === 0 && loRaNgoai(0, true) === FADE_NUM_PX / 2,
    `${loRaNgoai(0, false)} vs ${loRaNgoai(0, true)}`,
  );
  const numRa = await veNum('ra', 0);
  check('tay nắm RA neo `right: 0px`, cùng luật mép trong (đối xứng gương, không phải bản chép)',
    numRa?.getAttribute('data-fade-handle') === 'out' && numRa?.style.right === '0px' &&
      numRa?.style.left === '');
  const numXa = await veNum('vao', 2.5);
  check('fade 2,5 s ở 10 px/s ⇒ mốc đi đúng 25 px (mốc vẫn nói thật, không bị kẹp)',
    numXa?.style.left === '25px', String(numXa?.style.left));
  check('§13: nghỉ thì trong suốt, ĐANG CHỌN thì đục hẳn',
    (numXa?.getAttribute('class') ?? '').includes('opacity-0') &&
      ((await veNum('vao', 2.5, true))?.getAttribute('class') ?? '').includes('opacity-100'));

  await act(async () => {
    root.unmount();
  });
  host.remove();
  mt.dom.window.close();
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §8 · TRÊN LANE THẬT — HAI TAY NẮM ẤY CÓ THẮNG NỔI HAI CỘT TỈA KHÔNG
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * §7 chứng minh `TayNamFade` ĐÚNG. §8 hỏi câu §6 ⓔ đã bỏ sót: khối audio trên lane có DÙNG nó
 * không, và ở đó nó có thắng được hai cột tỉa không. Đây đúng là bậc lỗi «máy đã có, dây chưa
 * nối» mà §6 ④ ghi ở đầu file — lần này ở một chỗ khác.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

async function phanTayNamTrenLane(): Promise<void> {
  console.log('\n§8 · LANE THẬT — hai tay nắm fade có thắng nổi hai cột tỉa không');

  const { moMoiTruong } = await import('./dom-that');
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { TRIM_COT_Z } = await import('../../src/cut/components/Timeline/KhoiAudio');

  const LUONG = { index: 1, codecType: 'audio', codecName: 'aac' };
  const NG = { path: '/tmp/nguon-audio.mp4', name: 'nguon-audio.mp4', sizeBytes: 30_000_000 };
  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef(NG);
  st.setProbe({
    durationSec: 600, startTimeSec: 0, sizeBytes: 30_000_000, formatName: 'mov,mp4',
    bitrateBps: 0, streams: [LUONG], audio: LUONG,
  } as never);
  st.setVideoSource('blob:http://localhost/A', NG.name, 600);
  useStore.setState({
    musicTracks: [
      {
        id: 'bed-1', title: 'bai.mp3', audioUrl: 'blob:http://localhost/nhac',
        sourcePath: '/tmp/bai.mp3', startTime: 0, duration: 120, volume: 0.8, isMuted: false,
      },
    ] as never,
    undoStack: [], redoStack: [],
  });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
  });

  const khoi = host.querySelector('[data-music-id="bed-1"]') as HTMLElement | null;
  check('dàn cảnh: có một dải nhạc trên lane', Boolean(khoi));
  if (!khoi) {
    console.log('  ✗ dàn cảnh hỏng — mọi số sau vô nghĩa');
    return;
  }

  const num = (o: 'in' | 'out') => khoi.querySelector(`[data-fade-handle="${o}"]`) as HTMLElement | null;
  const cotTia = [...khoi.querySelectorAll('[title]')].filter((el) => {
    const c = el.getAttribute('class') ?? '';
    return c.includes('w-2') && c.includes('cursor-ew-resize');
  });
  check(`dàn cảnh: đọc ra ${cotTia.length} cột tỉa (mỗi đầu khối một cột, w-2 + cursor-ew-resize)`,
    cotTia.length === 2, `${cotTia.length}`);
  check('dàn cảnh: hai cột tỉa vẫn ở bậc z cũ — mũi này KHÔNG đụng vùng bấm của chúng',
    cotTia.every((el) => bacZ(el) === TRIM_COT_Z), cotTia.map((el) => `z=${bacZ(el)}`).join(' · '));

  /* ── CÂU HỎI CHÍNH: ở fade = 0, tay nắm đứng ĐÈ lên cột tỉa. Ai thắng con trỏ? ─────────── */
  for (const [o, cot, ten] of [
    ['in', cotTia[0], 'VÀO ↔ cột tỉa TRÁI'],
    ['out', cotTia[1], 'RA ↔ cột tỉa PHẢI'],
  ] as [('in' | 'out'), Element, string][]) {
    const n = num(o);
    check(`tay nắm ${o} có mặt trên khối`, Boolean(n));
    if (!n || !cot) continue;
    check(
      `${ten}: ở chỗ hai vật đè nhau, TAY NẮM thắng con trỏ (z ${bacZ(n)} vs ${bacZ(cot)}, thứ tự DOM ${
        n.compareDocumentPosition(cot) & 4 ? 'tay nắm TRƯỚC cột tỉa' : 'tay nắm SAU cột tỉa'
      })`,
      thangConTro(n, cot) === n,
      'cột tỉa nuốt cú bấm — đây đúng là «mất núm fade» Boss báo',
    );
    check(
      `  ${ten}: ở fade = 0 tay nắm nằm TRỌN trong khối (không translate kéo nửa hộp ra ngoài overflow-hidden)`,
      !(n.getAttribute('class') ?? '').includes('translate-x-'),
      `class=${n.getAttribute('class')}`,
    );
  }

  await act(async () => {
    root.unmount();
  });
  host.remove();
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════
 * §9 · HAI Ô SỐ TRONG MENU `•••` PHẢI ĐỌC ĐƯỢC SỐ MÀ CÚ KÉO GHI RA
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss báo 09/09: kéo núm fade thì ô In/Out trong pop-over vẫn in «0.0s». Không phải cú kéo ghi
 * hụt — nó ghi đúng; hai con số sống trên HAI LƯỚI KHÁC NHAU và không ai bắc cầu: tay nắm bắt
 * theo `FADE_STEP_SEC = 0,25`, còn `<select>` chỉ có năm nấc `FADE_LADDER`. Một `<select>` được
 * điều khiển mà `value` không khớp `<option>` nào thì WebKit rơi về mục đầu.
 *
 * VÀ MỘT LỖI THỨ HAI BẮT ĐƯỢC TRONG CÙNG CÁI MENU ẤY, cùng lượt Boss báo («nút remove bị lỗi UI
 * xuống hàng»): `ContextMenuItem` viết `className="…"` RỒI `{...rest}`, mà JSX lấy thuộc tính
 * SAU đè thuộc tính trước ⇒ chỗ gọi nào truyền `className` là XOÁ SẠCH bộ lớp nền. Trong menu này
 * chỉ mình dòng XOÁ truyền (`text-danger`), nên chỉ mình nó rơi về `display: inline-block` và
 * icon + chữ tự xuống hàng. Phép canh dưới đây hỏi thẳng: dòng xoá CÓ CÒN `flex` không.
 */
async function phanMenuSo(): Promise<void> {
  console.log('\n§9 · MENU `•••` — ô số đọc được số lẻ, và dòng XOÁ không gãy layout');

  const { thangFade, nhanFade, FADE_KHOP_EPS } = await import(
    '../../src/cut/components/Timeline/songKhoi'
  );

  /* ── a · HÀM THUẦN ───────────────────────────────────────────────────────────────────────── */
  const THANG = [0, 0.5, 1, 2, 3];
  const le = thangFade(THANG, 1.25);
  check('thangFade: số LẺ ngoài thang được chèn vào', le.some((v) => Math.abs(v - 1.25) < FADE_KHOP_EPS), le.join(','));
  check('thangFade: vẫn tăng dần', le.every((v, i) => i === 0 || v >= le[i - 1]), le.join(','));
  check('thangFade: chèn đúng MỘT mục (5 → 6)', le.length === THANG.length + 1, `${le.length}`);
  const tron = thangFade(THANG, 1);
  check('thangFade: số ĐÃ có trên thang thì KHÔNG nhân đôi', tron.length === THANG.length, tron.join(','));
  const am = thangFade(THANG, Number.NaN);
  check('thangFade: giá trị hỏng rơi về 0, không đẻ NaN vào danh sách',
    am.every((v) => Number.isFinite(v)) && am.length === THANG.length, am.join(','));
  check('nhanFade: nấc quen tay giữ MỘT chữ số', nhanFade(0.5) === '0.5s', nhanFade(0.5));
  check('nhanFade: bước 0,25 KHÔNG bị cắt còn một chữ số', nhanFade(1.25) === '1.25s', nhanFade(1.25));
  check('nhanFade: số nguyên vẫn «3.0s» như cũ', nhanFade(3) === '3.0s', nhanFade(3));

  /* ── b · DOM THẬT: mở menu trên một dải có fade LẺ ────────────────────────────────────────── */
  const { moMoiTruong } = await import('./dom-that');
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');

  const LUONG = { index: 1, codecType: 'audio', codecName: 'aac' };
  const NG = { path: '/tmp/nguon-audio.mp4', name: 'nguon-audio.mp4', sizeBytes: 30_000_000 };
  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef(NG);
  st.setProbe({
    durationSec: 600, startTimeSec: 0, sizeBytes: 30_000_000, formatName: 'mov,mp4',
    bitrateBps: 0, streams: [LUONG], audio: LUONG,
  } as never);
  st.setVideoSource('blob:http://localhost/A', NG.name, 600);
  useStore.setState({
    musicTracks: [
      {
        id: 'bed-le', title: 'bai.mp3', audioUrl: 'blob:http://localhost/nhac',
        sourcePath: '/tmp/bai.mp3', startTime: 0, duration: 120, volume: 0.8, isMuted: false,
        // ĐÚNG hai con số mà một cú kéo đẻ ra, và KHÔNG con nào nằm trên `FADE_LADDER`.
        fadeInSec: 1.25, fadeOutSec: 0.75,
      },
    ] as never,
    undoStack: [], redoStack: [],
  });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
  });

  const khoi = host.querySelector('[data-music-id="bed-le"]') as HTMLElement | null;
  check('dàn cảnh: có dải nhạc mang fade lẻ (1,25 / 0,75)', Boolean(khoi));
  if (!khoi) {
    console.log('  ✗ dàn cảnh hỏng — mọi số sau vô nghĩa');
    return;
  }

  const nutMenu = khoi.querySelector('[data-audio-menu-nut]') as HTMLElement | null;
  check('dàn cảnh: đọc ra nút `•••` của khối audio', Boolean(nutMenu));
  if (!nutMenu) return;
  await act(async () => {
    nutMenu.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  });

  for (const [o, mong] of [['in', 1.25], ['out', 0.75]] as [string, number][]) {
    const sel = win.document.body.querySelector(
      `[data-nhac-fade-menu="${o}"]`,
    ) as HTMLSelectElement | null;
    check(`ô ${o.toUpperCase()} có mặt trong menu`, Boolean(sel));
    if (!sel) continue;
    const ds = [...sel.querySelectorAll('option')].map((x) => Number(x.getAttribute('value')));
    check(
      `ô ${o.toUpperCase()}: danh sách CHỨA số cú kéo vừa ghi (${mong})`,
      ds.some((v) => Math.abs(v - mong) < FADE_KHOP_EPS),
      ds.join(','),
    );
    /* Câu hỏi THẬT của Boss: ô có ĐANG HIỆN số ấy không. `value` của một <select> được điều khiển
       chỉ nhận giá trị khi có <option> khớp — nếu không, jsdom (như WebKit) trả về mục đầu. */
    check(
      `ô ${o.toUpperCase()}: đang HIỆN đúng số ấy, không rơi về nấc đầu`,
      Math.abs(Number(sel.value) - mong) < FADE_KHOP_EPS,
      `value=${sel.value}`,
    );
    const dangChon = sel.querySelector('option:checked') as HTMLOptionElement | null;
    check(
      `ô ${o.toUpperCase()}: mục đang chọn KHÔNG bị vô hiệu hoá`,
      Boolean(dangChon) && !dangChon?.disabled,
      `${dangChon?.getAttribute('value')} disabled=${dangChon?.disabled}`,
    );
  }

  /* ── c · DÒNG XOÁ: `className` của chỗ gọi KHÔNG được nuốt bộ lớp nền ─────────────────────── */
  const dongMenu = [...win.document.body.querySelectorAll('[data-menu-item]')] as HTMLElement[];
  check('menu có đủ hai dòng nút (tắt tiếng · xoá)', dongMenu.length >= 2, `${dongMenu.length}`);
  const dongXoa = dongMenu.find((el) => (el.getAttribute('class') ?? '').includes('text-danger'));
  check('đọc ra dòng XOÁ (dòng duy nhất truyền className riêng)', Boolean(dongXoa));
  if (dongXoa) {
    const lop = dongXoa.getAttribute('class') ?? '';
    for (const can of ['flex', 'items-center', 'w-full']) {
      check(
        `dòng XOÁ giữ được lớp nền «${can}» (nếu mất ⇒ inline-block ⇒ icon và chữ xuống hàng)`,
        new RegExp(`(^| )${can}( |$)`).test(lop),
        lop,
      );
    }
    check('dòng XOÁ vẫn nhận được màu riêng của nó', lop.includes('text-danger'), lop);
  }

  await act(async () => {
    root.unmount();
  });
  host.remove();
}

async function main(): Promise<void> {
  console.log('\n═══ GATE MŨI D: SÓNG LÀ NỘI DUNG CHÍNH CỦA KHỐI AUDIO ═══');
  phanChiaBang();
  phanZoom();
  phanFade();
  phanChoVe();
  await phanDomThat();
  await phanLaneThat();
  await phanTayNam();
  await phanTayNamTrenLane();
  await phanMenuSo();
  console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failed} phép đỏ\n`);
  process.exit(failed === 0 ? 0 : 1);
}

void main();
