/**
 * GATE «CHỐNG RUNG HAI LƯỢT» — mũi F10, 31/08. Chạy: npx tsx scripts/cut/verify-chong-rung.ts
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP QUAN TRỌNG NHẤT CỦA CẢ GATE NÀY LÀ MỘT PHÉP VỀ THỨ TỰ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `vidstabtransform` phải là MẮT ĐẦU TIÊN của chuỗi hình — trước `lut3d`, trước mọi `overlay`.
 * Đặt sai chỗ, mọi thứ khác vẫn đúng: ffmpeg chạy sạch, exit 0, file ra đủ giây, không gate nào
 * khác đỏ, không một dòng cảnh báo nào. Cái sai chỉ lộ ra khi có người NGỒI XEM băng đã giao:
 *
 *   · sau `lut3d`  ⇒ `crop=black` + `zoom` cắt một hình ĐÃ nhuộm, và phần viền đen mà `zoom`
 *     chưa nuốt hết là đen NGUYÊN BẢN cạnh một khung đã đổi màu — một đường viền lệch màu chạy
 *     quanh clip, thứ trông như file hỏng chứ không như một thiết lập sai;
 *   · sau `overlay` ⇒ chữ và logo bị nắn cùng khung hình: chúng nghiêng và trôi theo từng cú
 *     giật của máy quay. Chữ rung là thứ nhìn ra ở giây đầu, và nó nằm trên băng của khách.
 *
 * Đó là lý do gate này tồn tại riêng thay vì thêm một dòng vào `check:cut:args`: một lỗi không
 * đỏ ở đâu cả thì phải có đúng một chỗ canh nó.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP NGHỊCH ĐÃ CHẠY THẬT (không phải suy đoán) — 31/08
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. Chuyển khối `chongRung` xuống DƯỚI khối `lut` trong `planAddIns` ⇒ nhóm B đỏ 2 phép, và
 *      câu lỗi in ra nguyên chuỗi filtergraph để người sửa thấy ngay thứ tự thật.
 *   2. Bỏ `chongRung` khỏi điều kiện «không add-in nào ⇒ trả null» của `planAddIns` ⇒ nhóm A đỏ:
 *      bật công tắc mà argv ra vẫn là `-c copy`, tức file ra không đổi một byte.
 *   3. Cho ba nấc dùng chung một `smoothing` ⇒ nhóm C đỏ (ba nấc phải ra ba chuỗi khác nhau).
 *
 * MẪU-SỐ-0 (luật repo): mỗi nhóm tự kiểm mẫu khác rỗng trước khi so — một phép thử không thể
 * trượt thì tệ hơn là không có.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PHAN_TRAM_CAT_MEP,
  buildCutArgs,
  buildDoRungArgs,
} from '../../src/cut/engine/ffmpegArgs';
import type { ProbeResult } from '../../src/cut/core/types';
import type { ClipAddIns, MucChongRung } from '../../src/cut/engine/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

/** Đường `.trf` ĐÃ ĐẶT CHỖ, đúng hình dạng `donSanChongRung` trả về. */
const TRF = '/tmp/scene-splitter-merge-4242/stab_0.trf';
/** Đường ĐÃ DỌN SÂN của một `.cube`, để dựng ca «vừa chống rung vừa cân màu». */
const CUBE = '/tmp/scene-splitter-merge-4242/lut_000000.cube';

const PROBE: ProbeResult = {
  durationSec: 600,
  sizeBytes: 1_000_000_000,
  formatName: 'mov,mp4,m4a,3gp,3g2,mj2',
  bitrateBps: 16_000_000,
  streams: [],
  video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
  audio: { index: 1, codecType: 'audio', codecName: 'aac', channels: 2, sampleRate: 48000 },
};

const yeuCau = (addIns: ClipAddIns | null) => ({
  inputPath: '/nguon/master.mp4',
  outputPath: '/ra/clip.mp4',
  start: 10,
  end: 20,
  mode: 'copy' as const,
  settings: { encoder: 'auto' as const, quality: 20, overwrite: true },
  probe: PROBE,
  hwEncoder: null,
  addIns,
});

const argvCua = (addIns: ClipAddIns | null) => buildCutArgs(yeuCau(addIns));
const doThi = (argv: string[]) =>
  argv.includes('-filter_complex') ? argv[argv.indexOf('-filter_complex') + 1] : '';

/** Một caption ĐÃ RASTER — `planAddIns` chỉ nung caption nào có `pngPath`. */
const CAPTION = {
  text: 'Nguyễn & Khoa',
  startSec: 0,
  endSec: 5,
  positionX: 50,
  positionY: 80,
  fontSize: 32,
  color: '#ffffff',
  opacity: 1,
  pngPath: '/tmp/scene-splitter-caption/cap_0.png',
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · CÔNG TẮC BẬT ⇒ FILE RA PHẢI ĐỔI (cửa `planAddIns`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Điểm chết chung của F4/F6/F10/F12, và mũi này là mũi thứ ba đi qua nó. Một clip TRƠN bật
 * chống rung mà `planAddIns` trả `null` sẽ đi đường `-c copy`: hộp kiểm sáng lên, file ra y hệt
 * file cũ, không một dòng lỗi nào. Phép ở đây là phép mà nới cửa hụt sẽ trượt.
 */

console.log('\n─── A · Bật chống rung trên clip TRƠN ⇒ phải nén lại, không được `-c copy`');
{
  const tron = argvCua(null);
  check(
    'clip trơn KHÔNG bật gì vẫn đi đường copy (mẫu khác rỗng)',
    tron.includes('-c') && tron.includes('copy') && !tron.includes('-filter_complex'),
    `argv = ${tron.join(' ')} — nếu ca nền cũng nén lại thì phép dưới không chứng minh được gì`,
  );

  const bat = argvCua({ chongRung: { muc: 'vua', trfPath: TRF } });
  check(
    'bật chống rung ⇒ argv có `-filter_complex`, KHÔNG có `-c copy`',
    bat.includes('-filter_complex') && !(bat.includes('-c') && bat.includes('copy')),
    `argv = ${bat.join(' ')} — cửa planAddIns chưa nhận chống rung ⇒ công tắc không làm gì`,
  );
  check(
    'chuỗi lọc thật sự mang `vidstabtransform` nạp đúng file `.trf`',
    doThi(bat).includes(`vidstabtransform=input=${TRF}`),
    `chuỗi = ${doThi(bat)}`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · THỨ TỰ — `vidstabtransform` TRƯỚC `lut3d` VÀ TRƯỚC MỌI `overlay`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Xem khối đầu file: đây là lỗi KHÔNG đỏ ở đâu khác. Phép so bằng CHỈ SỐ trong chuỗi, không so
 * bằng «có chứa»: cả ba mắt đều có mặt trong ca này, câu hỏi duy nhất là thứ tự.
 */

console.log('\n─── B · Thứ tự chuỗi hình: ổn định TRƯỚC, rồi mới cân màu, rồi mới đặt chữ');
{
  const day = doThi(
    argvCua({
      chongRung: { muc: 'manh', trfPath: TRF },
      lut: { id: 'seoul/Peach 01', cuongDo: 1, cubePath: CUBE },
      text: [CAPTION],
    }),
  );

  const iStab = day.indexOf('vidstabtransform');
  const iLut = day.indexOf('lut3d');
  const iOverlay = day.indexOf('overlay=');

  check(
    'ca thử có ĐỦ ba mắt lọc (mẫu khác rỗng)',
    iStab >= 0 && iLut >= 0 && iOverlay >= 0,
    `chuỗi = ${day} — thiếu một mắt thì phép thứ tự không thể trượt`,
  );
  check(
    '`vidstabtransform` đứng TRƯỚC `lut3d`',
    iStab >= 0 && iLut >= 0 && iStab < iLut,
    `chuỗi = ${day} — nắn sau khi nhuộm: viền đen chưa nuốt hết nằm cạnh khung đã đổi màu, ` +
      `tức mép ảnh khác màu trên băng đã giao`,
  );
  check(
    '`vidstabtransform` đứng TRƯỚC mọi `overlay`',
    iStab >= 0 && iOverlay >= 0 && iStab < iOverlay,
    `chuỗi = ${day} — nắn sau khi đặt chữ ⇒ chữ và logo rung theo hình`,
  );
  check(
    'nó đứng ngay sau `setpts`, tức là MẮT ĐẦU TIÊN của chuỗi hình',
    /\[0:v\]setpts=PTS-STARTPTS\[vbase\];\[vbase\]vidstabtransform=/.test(day),
    `chuỗi = ${day}`,
  );
  check(
    '`unsharp` đi kèm ngay sau nó (nắn hình là nội suy, nội suy làm mềm ảnh)',
    /vidstabtransform=[^;]*,unsharp=5:5:0\.8:3:3:0\.4\[vstab\]/.test(day),
    `chuỗi = ${day} — thiếu unsharp thì bản chống rung trông NHOÈ HƠN bản gốc`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · BA NẤC LÀ BA FILE RA KHÁC NHAU — và `crop=black`, không `crop=keep`
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── C · Ba nấc: ba chuỗi khác nhau, và không có `crop=keep`');
{
  const NAC: MucChongRung[] = ['nhe', 'vua', 'manh'];
  const chuoi = NAC.map((muc) => doThi(argvCua({ chongRung: { muc, trfPath: TRF } })));

  check(
    'ba nấc cho BA chuỗi lọc khác nhau',
    new Set(chuoi).size === 3,
    `chỉ ${new Set(chuoi).size} chuỗi khác nhau — ô 12 của con dấu digest nấc, nhưng argv thì không`,
  );
  check(
    'mọi nấc dùng `crop=black`, KHÔNG nấc nào dùng `crop=keep`',
    chuoi.every((c) => c.includes('crop=black')) && !chuoi.some((c) => c.includes('crop=keep')),
    `${chuoi.join(' | ')} — keep lấp mép bằng pixel của khung TRƯỚC, nhìn như một dải bóng ma ` +
      `chạy dọc mép`,
  );
  check(
    '`zoom` của mỗi nấc KHỚP con số giao diện hứa (PHAN_TRAM_CAT_MEP)',
    NAC.every((muc, i) => chuoi[i].includes(`zoom=${PHAN_TRAM_CAT_MEP[muc]}`)),
    `${chuoi.join(' | ')} vs ${JSON.stringify(PHAN_TRAM_CAT_MEP)} — màn hình hứa một số, ffmpeg nuốt một số khác`,
  );
  check(
    'nấc mạnh làm mượt nhiều hơn nấc nhẹ (smoothing tăng dần)',
    chuoi[0].includes('smoothing=10') &&
      chuoi[1].includes('smoothing=15') &&
      chuoi[2].includes('smoothing=25'),
    `${chuoi.join(' | ')}`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · LƯỢT ĐO — argv của lượt ffmpeg THỨ NHẤT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ba chỗ cố ý khác lượt cắt, và mỗi chỗ hỏng theo một kiểu riêng:
 *   · thiếu `-f null -` ⇒ lượt đo ghi ra một file video rồi vứt: trả trọn tiền mã hoá cho thứ
 *     không ai xem, trên clip DÀI NHẤT của lô;
 *   · thiếu `-ss`/`-t` khớp lượt cắt ⇒ đo cả file rồi nắn một đoạn: vidstab đọc `.trf` theo SỐ
 *     THỨ TỰ KHUNG, nên lệch đầu vào là lệch MỌI khung về sau — hình trôi sai hướng cả clip;
 *   · thiếu `-y` ⇒ lô thứ hai đọc lại `.trf` của lô trước; nếu Đại ca đã kéo trim thì đó là
 *     đường đi của MỘT ĐOẠN KHÁC.
 */

console.log('\n─── D · Lượt ĐO: đọc đúng đoạn, không ghi video, luôn ghi đè');
{
  const cr = { chongRung: { muc: 'vua' as MucChongRung, trfPath: TRF } };
  const doArgs = buildDoRungArgs(yeuCau(cr));
  check('lượt đo dựng được argv (mẫu khác rỗng)', !!doArgs && doArgs.length > 5, `${doArgs}`);
  const a = doArgs ?? [];

  check(
    'không ghi video: có `-f null -`',
    a.includes('-f') && a[a.indexOf('-f') + 1] === 'null' && a.at(-1) === '-',
    `argv = ${a.join(' ')}`,
  );
  check(
    'chạy `vidstabdetect` ghi ra ĐÚNG file `.trf` mà lượt cắt sẽ nạp',
    a.some((x) => x.includes(`vidstabdetect=`) && x.includes(`result=${TRF}`)),
    `argv = ${a.join(' ')} — hai lượt nói về hai file là lượt cắt nạp một file không tồn tại`,
  );
  check(
    'đọc ĐÚNG đoạn mà lượt cắt sẽ nắn (`-ss` + `-t` khớp từng ký tự)',
    a[a.indexOf('-ss') + 1] === argvCua(cr)[argvCua(cr).indexOf('-ss') + 1] &&
      a[a.indexOf('-t') + 1] === argvCua(cr)[argvCua(cr).indexOf('-t') + 1],
    `đo: -ss ${a[a.indexOf('-ss') + 1]} -t ${a[a.indexOf('-t') + 1]}`,
  );
  check(
    'luôn `-y` (file trung gian, không phải sản phẩm) và `-an` (không đụng nhánh tiếng)',
    a.includes('-y') && a.includes('-an') && !a.includes('-n'),
    `argv = ${a.join(' ')}`,
  );
  check(
    'clip KHÔNG bật chống rung ⇒ không có lượt đo nào (null)',
    buildDoRungArgs(yeuCau(null)) === null &&
      buildDoRungArgs(yeuCau({ khuOn: 'vua' })) === null,
    'một clip không bật gì mà vẫn đo là đốt gấp đôi thời gian cả lô',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · CHƯA DỌN SÂN, HAY ĐƯỜNG KHÔNG AN TOÀN ⇒ BỎ QUA, KHÔNG NÉM VÀO FFMPEG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `vidstabtransform=input=<hư không>` không mất cái chống rung — nó làm ffmpeg bỏ CẢ CLIP. Cùng
 * cái bẫy `lut3d=file=` đã trả giá, nên cùng một cái lưới.
 */

console.log('\n─── E · Chưa có đường, hay đường có dấu cách ⇒ im lặng bỏ qua, không giết clip');
{
  const chuaDon = argvCua({ chongRung: { muc: 'vua' } });
  check(
    'chưa đặt chỗ `.trf` ⇒ clip về đường copy, KHÔNG có vidstab trong argv',
    !chuaDon.join(' ').includes('vidstab'),
    `argv = ${chuaDon.join(' ')}`,
  );

  const duongXau = argvCua({
    chongRung: { muc: 'vua', trfPath: '/tmp/san tam/stab 0.trf' },
  });
  check(
    'đường có DẤU CÁCH bị chặn ở lưới cuối (filtergraph unescape HAI LẦN)',
    !duongXau.join(' ').includes('vidstab'),
    `argv = ${duongXau.join(' ')} — một đường chưa dọn lọt xuống ffmpeg là mất cả clip`,
  );
  check(
    'lượt ĐO cũng chặn đúng hai ca ấy (hai lượt phải cùng một luật)',
    buildDoRungArgs(yeuCau({ chongRung: { muc: 'vua' } })) === null &&
      buildDoRungArgs(yeuCau({ chongRung: { muc: 'vua', trfPath: '/tmp/a b/x.trf' } })) === null,
    'lượt đo lọt còn lượt cắt chặn ⇒ đo xong rồi cắt không dùng, đốt thời gian không kết quả',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * F · SỔ ĐẶT CHỖ QUÊN CÙNG LƯỢT VỚI THƯ MỤC BỊ XOÁ — và `.trf` THẬT SỰ ĐƯỢC DỌN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `.trf` đo được ≈ 99 KB cho mỗi GIÂY phim, tức một clip 40 phút để lại ≈ 238 MB trong sân tạm.
 * Trước mũi này sân chỉ được dọn khi lô có nhóm gộp — một lô toàn clip thường bật chống rung sẽ
 * chất đống tới lúc thoát app. Soi MÃ NGUỒN, không nạp store: cùng lẽ với verify-lut nhóm F.
 */

console.log('\n─── F · Sổ đặt chỗ nhớ theo phiên, và `.trf` được dọn cuối lô');
{
  const kho = doc('src', 'cut', 'services', 'chongRungStage.ts');
  const native = doc('src', 'cut', 'engine', 'native.ts');
  const xuat = doc('src', 'cut', 'services', 'mediaExportService.ts');

  check('[chongRungStage.ts] đọc được mã nguồn (mẫu khác rỗng)', kho.length > 500, `${kho.length} ký tự`);
  check(
    '[chongRungStage.ts] có sổ nhớ theo phiên + hàm quên',
    /new Map<string, string>\(\)/.test(kho) && /export function quenSanChongRung/.test(kho),
    'không có sổ ⇒ hai lượt của cùng một clip nhận hai đường khác nhau ⇒ lượt cắt nạp file không có',
  );
  check(
    '[chongRungStage.ts] dùng lại sân tạm của nhóm gộp, KHÔNG đẻ lệnh Rust hay thư mục mới',
    kho.includes('stage_merge_dir') && !/stage_trf|clear_staged_trf/.test(kho),
    'thêm một thư mục tạm là thêm một thứ không ai dọn',
  );
  check(
    '[mediaExportService.ts] gọi `quenSanChongRung()` ở lượt dọn cuối lô',
    /quenSanChongRung\(\)/.test(xuat),
    'sổ còn nhớ đường cũ sau khi thư mục bị xoá ⇒ `input=<file đã bị xoá>` ⇒ mất cả clip',
  );
  check(
    '[mediaExportService.ts] lượt đặt chỗ chạy TRƯỚC `onPlan`',
    xuat.indexOf('stagePlanChongRung(plan') > 0 &&
      xuat.indexOf('stagePlanChongRung(plan') < xuat.indexOf('request.onPlan?.(plan)'),
    'announce trước rồi mới đặt chỗ là báo cho Đại ca một con số copy/nén-lại mà app không giữ',
  );
  check(
    '[native.ts] dọn sân cuối lô KHI LÔ CÓ CHỐNG RUNG, không chỉ khi có nhóm gộp',
    /clear_staged_merges/.test(native) &&
      /t\.pieces\?\.length\) \|\| daDoRung\.size > 0/.test(native),
    'điều kiện dọn còn nguyên như cũ ⇒ một lô toàn clip thường bật chống rung để lại hàng trăm MB',
  );
  check(
    '[native.ts] lượt ĐO đi qua `run_cut` với CÙNG taskId (nút STOP với tới được)',
    /const doRungTruoc = async/.test(native) &&
      /doRungTruoc\(task, request\)/.test(native) &&
      /run_cut', \{ taskId: task\.id, args \}/.test(native),
    'một lệnh Rust riêng cho lượt đo là một tiến trình ffmpeg mà nút STOP không với tới — và ' +
      'lượt đo là lượt DÀI NHẤT của clip',
  );
  check(
    '[native.ts] đo MỘT LẦN cho mỗi `.trf` (đường hạ bậc encoder không đo lại)',
    /daDoRung\.has\(trf\)/.test(native) && /daDoRung\.add\(trf\)/.test(native),
    'ba lần thử chip là ba lượt đọc toàn clip để ghi ra đúng cùng một file',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * G · GIAO DIỆN — cái giá phải NÓI RA, và con số % lấy từ bảng tham số
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chữ trên màn hình không có `tsc` nào canh, nên máy phải canh. Hai câu này là hai thứ Đại ca
 * chỉ phát hiện SAU khi render nếu giao diện im lặng: mất thời gian, và mất mép hình.
 */

console.log('\n─── G · Giao diện nói ra cả hai cái giá, và không chép tay con số %');
{
  const ui = doc('src', 'cut', 'components', 'BangThuocTinhClip.tsx');
  /* Cả gốc LẪN mảnh: chữ mới của Fast Cut ghi vào `i18n.cut.ts` (đọc
     mỗi `i18n.ts` là tra hụt đúng những câu vừa dọn sang mảnh). */
  const i18n = doc('src', 'lib', 'i18n.ts') + doc('src', 'lib', 'i18n.cut.ts');
  /* MỘT chuỗi, hai phép soi: câu này phải có TRÊN MÀN HÌNH và phải có BẢN DỊCH. Viết tay hai lần
     là hai chỗ để lệch nhau — đúng cách phép «cả bốn chuỗi» bên dưới đã mục ruỗng suốt (nó soi
     câu đời cũ «LIGHT does not zoom in…» còn nằm chết trong từ điển, trong khi màn hình đã đổi
     lời và dọn sang `i18n.cut.ts`; 08/09 xoá khoá chết ấy thì phép mới lộ ra là rỗng). */
  const CAU_MEP_NHE = 'No crop - a thin black edge can show where the camera jolts hardest.';

  check('[BangThuocTinhClip.tsx] đọc được mã nguồn (mẫu khác rỗng)', ui.length > 500, `${ui.length}`);
  check(
    'có khối chống rung bốn nấc ghi vào `chongRung`',
    /chongRung: v === 'tat' \? null : \(v as MucChongRung\)/.test(ui),
    'không có ô nhập nào ghi trường này ⇒ tính năng không bấm được từ giao diện',
  );
  check(
    'nói trước CÁI GIÁ THỜI GIAN (đọc hết clip một lượt để đo)',
    /reads the whole clip once to measure the camera path/.test(ui),
    'không báo trước ⇒ Đại ca phát hiện bằng cách ngồi đợi một clip lâu gấp 4,6 lần',
  );
  check(
    'nói trước CÁI GIÁ MÉP HÌNH, và nấc NHẸ nói một câu KHÁC (zoom=0 lộ viền đen)',
    /so that much of every edge is cropped away/.test(ui) && ui.includes(CAU_MEP_NHE),
    'rút gọn thành «nhẹ thì không cắt mép» là nói dối: zoom=0 lộ viền đen chỗ máy giật',
  );
  check(
    'con số % lấy TỪ `PHAN_TRAM_CAT_MEP`, không chép tay',
    /PHAN_TRAM_CAT_MEP\[clip\.chongRung\]/.test(ui),
    'hai bản chép tay là hai chỗ để màn hình hứa 1 % trong khi ffmpeg nuốt 3 %',
  );
  check(
    'cả bốn chuỗi mới có bản dịch tiếng Việt trong từ điển',
    /^  Stabilise: /m.test(i18n) &&
      i18n.includes('reads the whole clip once to measure the camera path') &&
      i18n.includes("'The edges of the picture': 'Mép hình'") &&
      i18n.includes(CAU_MEP_NHE),
    'chuỗi thiếu bản dịch hiện nguyên tiếng Anh trên máy Đại ca',
  );
}

console.log('');
if (failed > 0) {
  console.log(`✗ CHỐNG RUNG THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log(
    '  Đọc lại docs/WS-FAST-CUT.md (mục chống rung) trước khi sửa: `vidstabtransform` là MẮT ĐẦU TIÊN\n' +
      '  của chuỗi hình. Đặt sau lut3d là mép ảnh khác màu; đặt sau overlay là chữ rung theo hình.\n' +
      '  Cả hai lỗi chạy sạch, exit 0, và chỉ lộ ra trên băng đã giao.',
  );
  process.exit(1);
}
console.log(
  `✓ Chống rung hai lượt — ${passed} phép thử: thứ tự chuỗi hình · ba nấc · argv lượt ĐO · ` +
    `lưới đường an toàn · sổ đặt chỗ + dọn .trf · hai cái giá trên giao diện.`,
);
