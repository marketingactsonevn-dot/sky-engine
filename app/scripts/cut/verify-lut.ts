/**
 * GATE «LUT MÀU CHO VIDEO» — mũi F6, 31/08. Chạy: npx tsx scripts/cut/verify-lut.ts
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA CÁI BẪY MŨI NÀY PHẢI ĐI QUA, VÀ CẢ BA ĐỀU GIẾT CẢ CLIP CHỨ KHÔNG CHỈ MẤT MÀU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `lut3d=file=<đường>` KHÔNG hỏng êm. Bên Retouch, `grading.py` `cube_for` nuốt `OSError` và trả
 * `None`, nên một đường sai chỉ làm ảnh không đổi màu. Bên Fast Cut thì ffmpeg **bỏ CẢ CLIP** và
 * đỏ nguyên dòng render. Nên cả ba cái bẫy dưới đây có cùng một hậu quả, và đó là hậu quả nặng
 * nhất mà một tính năng «làm đẹp» có thể gây ra:
 *
 *   (a) GỐC KHO SAI — đã gỡ trước mũi này (mũi LUT-CỨNG, gate `check:lut:kho`, 44 phép). Ở đây
 *       chỉ canh phần THUỘC VỀ FAST CUT: đường đi vào argv phải là đường ĐÃ DỌN SÂN, và đường
 *       của kho (dù đúng) KHÔNG được lọt vào argv.
 *   (b) TÊN FILE CÓ DẤU CÁCH — `vendor/luts/seoul/After Hours 01.cube` có thật. Filtergraph
 *       unescape giá trị tuỳ chọn HAI LẦN, nên escape sai số lần bỏ cả clip. Luật
 *       là DỌN SÂN, không escape — và phép ở đây phải khẳng định đúng chữ ấy: đường trong argv
 *       không mang dấu cách, và nó KHÔNG phải đường của kho.
 *   (c) PREVIEW NÓI DỐI — khung xem lớn không áp được LUT (kiến trúc, xem `BangChonMau.tsx`).
 *       Option C comes with ONE MANDATORY LINE OF TEXT; without it option C is another kind of
 *       lie. On-screen text has no `tsc` to guard it, so the machine must.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP NGHỊCH ĐÃ CHẠY THẬT (không phải suy đoán)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. Gỡ lưới cuối `DUONG_CUBE_AN_TOAN` khỏi `lutDungDuoc` ⇒ nhóm B đỏ ở ĐỐI CHỨNG ÂM, và câu
 *      lỗi IN RA nguyên đường có dấu cách (`…/seoul/After Hours 01.cube`). Gate đỏ mà không nói
 *      được đường nào sai thì người sửa đi tìm nhầm chỗ.
 *   2. Adding `import { lutFilePath } from '../../lib/lutLibrary'` to a file in `src/cut/` ⇒ group B is
 *      red at the import-scan check, and it prints the file that built the library path itself.
 *   3. Bỏ dòng chữ bắt buộc khỏi `BangChonMau.tsx` ⇒ nhóm D đỏ.
 *   4. Chèn `lut3d` SAU vòng caption trong `planAddIns` ⇒ nhóm C đỏ («màu nhuộm luôn logo»).
 *
 * MẪU-SỐ-0 (luật repo): mỗi nhóm tự kiểm mẫu khác rỗng trước khi so — một phép thử không thể
 * trượt thì tệ hơn là không có.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildCutArgs, buildXemThuMauArgs } from '../../src/cut/engine/ffmpegArgs';
import { CURATED_LUTS, LUT_GROUPS, LUT_TOTAL, lutFilePath, lutGroupOf, laLutCoThat } from '../../src/lib/lutLibrary';
import { timKhoLutHoacNull } from '../tim-kho-lut.mjs';
import { translate } from '../../src/lib/i18n';
import type { ProbeResult } from '../../src/cut/core/types';
import type { ClipAddIns } from '../../src/cut/engine/types';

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

/** Mọi file `.ts`/`.tsx` dưới một thư mục. */
function quetTsx(dir: string, ra: string[] = []): string[] {
  for (const ten of readdirSync(dir)) {
    const p = join(dir, ten);
    if (statSync(p).isDirectory()) quetTsx(p, ra);
    else if (/\.tsx?$/.test(p)) ra.push(p);
  }
  return ra;
}

/** LUT có DẤU CÁCH trong tên — ca thật, không phải ca dựng ra để thử. */
const LUT_CO_DAU_CACH = 'seoul/After Hours 01';
/** Đường ĐÃ DỌN SÂN, đúng hình dạng `cut::stage_lut_cube` trả về. */
const CUBE_DA_DON = '/tmp/scene-splitter-merge-4242/lut_000000.cube';

const PROBE: ProbeResult = {
  durationSec: 600,
  sizeBytes: 1_000_000_000,
  formatName: 'mov,mp4,m4a,3gp,3g2,mj2',
  bitrateBps: 16_000_000,
  streams: [],
  video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
  audio: { index: 1, codecType: 'audio', codecName: 'aac', channels: 2, sampleRate: 48000 },
};

function argvCua(addIns: ClipAddIns | null): string[] {
  return buildCutArgs({
    inputPath: '/nguon/master.mp4',
    outputPath: '/ra/clip.mp4',
    start: 10,
    end: 20,
    mode: 'copy',
    settings: { encoder: 'auto', quality: 20, overwrite: true },
    probe: PROBE,
    hwEncoder: null,
    addIns,
  });
}

const doThi = (argv: string[]) =>
  argv.includes('-filter_complex') ? argv[argv.indexOf('-filter_complex') + 1] : '';

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · KHO — danh mục nói cùng một con số với đĩa, và nó biết từ chối một id lạ
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log(`\n─── A · KHO: ${LUT_TOTAL} màu, và cửa từ chối id lạ`);
{
  /* 24/09 (HM-FC-03): phép này từng là `LUT_TOTAL === 311` — một con số gõ tay thứ hai, đỏ đúng lúc
     kho thêm tám look cưới mà không bắt được gì mới. Nay hỏi hai câu thật: danh mục tự cộng có khớp
     mình không, và có khớp ĐĨA không (kho `.cube` nằm ngoài git ⇒ máy không có kho là ⊘ một phần). */
  const demDanhMuc = LUT_GROUPS.reduce((n, g) => n + g.files.length, 0);
  check(`LUT_TOTAL (${LUT_TOTAL}) = tổng file của ${LUT_GROUPS.length} nhóm`, demDanhMuc === LUT_TOTAL, `các nhóm cộng ra ${demDanhMuc}`);
  const kho = timKhoLutHoacNull(APP);
  const demDia = kho
    ? (readdirSync(kho, { recursive: true }) as string[]).filter((f) => String(f).endsWith('.cube')).length
    : 0;
  if (demDia === 0) {
    console.log('⊘ BỎ QUA MỘT PHẦN — kho .cube chưa có trên máy này; không so danh mục với đĩa');
  } else {
    check(`danh mục khai ${LUT_TOTAL} file = đĩa đếm ${demDia}`, demDia === LUT_TOTAL,
      'kho trên đĩa đổi mà chưa chạy lại app/scripts/gen_lut_library.py');
  }
  const cuoi = LUT_GROUPS.find((g) => g.dir === 'sky-cuoi');
  check(
    'nhóm «Cưới & Chân dung» (sky-cuoi) có 8 look, đứng đầu kho và đầu bản tuyển',
    !!cuoi && cuoi.files.length === 8 && LUT_GROUPS[0] === cuoi &&
      CURATED_LUTS.slice(0, 8).every((id) => lutGroupOf(id) === cuoi),
    'nhóm thiếu, sai số look, hay bị đẩy khỏi đầu danh sách',
  );
  check(
    'LUT có DẤU CÁCH trong tên có thật trong danh mục (mẫu khác rỗng)',
    laLutCoThat(LUT_CO_DAU_CACH) && lutFilePath(LUT_CO_DAU_CACH).includes(' '),
    `${LUT_CO_DAU_CACH} không có trong kho — cả nhóm B mất mẫu và không thể trượt`,
  );
  check(
    'một id KHÔNG có trong kho bị từ chối (đối chứng âm)',
    !laLutCoThat('seoul/Khong Co That 99') && !laLutCoThat('bien-mat/abc'),
    'laLutCoThat nói CÓ với một id bịa ra — bộ đọc file dự án sẽ chép nguyên nó vào clip',
  );
  check(
    'nhóm suy được từ id (ba nhóm quen thuộc còn nguyên)',
    lutGroupOf(LUT_CO_DAU_CACH)?.dir === 'seoul' &&
      !!lutGroupOf('melanin/GB LUT_Caramel') &&
      !!lutGroupOf('film-luts/bw/kodak_tri-x_400'),
    'lutGroupOf không nhận ra một trong ba nhóm',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · DỌN SÂN — bẫy (b), và đây là nhóm quan trọng nhất của gate
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── B · DỌN SÂN: đường vào argv đã sạch, và đường của KHO không lọt vào');
{
  const duongKho = lutFilePath(LUT_CO_DAU_CACH);

  // Đường ĐÃ DỌN đi được vào filtergraph.
  const daDon = argvCua({ lut: { id: LUT_CO_DAU_CACH, cuongDo: 1, cubePath: CUBE_DA_DON } });
  const dt = doThi(daDon);
  check(
    'LUT có dấu cách + đường ĐÃ DỌN ⇒ argv mang đúng một `lut3d=file=`',
    (dt.match(/lut3d=file=/g) ?? []).length === 1,
    `filter_complex = [${dt}] — hai lần là mắt lọc bị chèn hai chỗ, không lần nào là cửa đã câm`,
  );
  check(
    'đường trong argv KHÔNG mang dấu cách',
    !/lut3d=file=[^;,\]]*\s/.test(dt),
    `filter_complex = [${dt}] — escape sai số lần thì ffmpeg bỏ CẢ CLIP, và luật là ` +
      `DỌN SÂN chứ không escape`,
  );

  /*
   * THE LIBRARY-PATH CHECK compares STRING VALUES, not variable names: argv carries the RESOLVED path,
   * while `DEFAULT_ROOT` is only a name that `lutRoot()` passes through. The error message prints that
   * path — a red gate that cannot say which path is wrong sends the fixer to the wrong place.
   */
  for (const argv of [daDon]) {
    check(
      'đường CỦA KHO không xuất hiện trong bất kỳ tham số nào',
      !argv.some((a) => a.includes(duongKho)),
      `argv đang mang nguyên đường kho: «${duongKho}» — nghĩa là ai đó đã nối tay ` +
        `lutFilePath(id) vào cubePath và bỏ lượt dọn sân; trên máy khách đường ấy có dấu cách ` +
        `và ffmpeg sẽ bỏ cả clip`,
    );
  }

  /*
   * THE IMPORT-SCAN CHECK — «no path in the Fast Cut branch reads the library root».
   *
   * Đo bằng cách QUÉT IMPORT của cả `src/cut/**`: Fast Cut được phép biết TÊN một LUT (danh mục,
   * nhãn, cửa `laLutCoThat`) nhưng KHÔNG được phép tự nối một ĐƯỜNG DẪN — đường duy nhất hợp lệ
   * là đường do `cut::stage_lut_cube` trả về. `lutFilePath` là đúng cái hàm một người vội sẽ với
   * lấy, và nó trả về đường CÓ DẤU CÁCH; `lutRoot`/`setLutRoot` là gốc sống mà bẫy (a) sinh ra từ
   * đó. Cấm cả ba ở tầng import là cấm ở chỗ `tsc` nhìn thấy được, không phải ở chỗ trí nhớ.
   */
  const CAM = ['lutFilePath', 'lutRoot', 'setLutRoot'];
  const fileCut = quetTsx(join(APP, 'src', 'cut'));
  check(
    'quét được mã nguồn src/cut (mẫu khác rỗng)',
    fileCut.length > 50,
    `chỉ thấy ${fileCut.length} file`,
  );
  const phamLuat = fileCut.filter((f) => {
    const nd = readFileSync(f, 'utf8');
    return nd
      .split('\n')
      .some((d) => /^\s*import\b/.test(d) && CAM.some((ten) => new RegExp(`\\b${ten}\\b`).test(d)));
  });
  check(
    'KHÔNG file nào của Fast Cut import lutFilePath / lutRoot / setLutRoot',
    phamLuat.length === 0,
    `${phamLuat.length} file đang tự nối đường kho: ${phamLuat
      .map((f) => f.slice(APP.length + 1))
      .join(', ')} — đường của kho MANG DẤU CÁCH, và đó là bẫy (b) quay lại nguyên vẹn`,
  );

  // ĐỐI CHỨNG ÂM: nếu người sau nối tay đường kho vào, gate PHẢI đỏ. Chứng minh ngay tại đây.
  const noiTay = argvCua({ lut: { id: LUT_CO_DAU_CACH, cuongDo: 1, cubePath: duongKho } });
  check(
    'ĐỐI CHỨNG ÂM: nối tay đường KHO vào cubePath ⇒ mắt lọc KHÔNG được dựng',
    !doThi(noiTay).includes('lut3d'),
    `filter_complex = [${doThi(noiTay)}] — lưới cuối \`DUONG_CUBE_AN_TOAN\` đã thủng, và một ` +
      `đường có dấu cách vừa lọt xuống ffmpeg`,
  );

  // Lệnh Rust dọn sân phải có mặt, được đăng ký, và tự bảo vệ mình trước một id tới từ front end.
  const cutRs = doc('src-tauri', 'src', 'cut.rs');
  const libRs = doc('src-tauri', 'src', 'lib.rs');
  check(
    '[cut.rs] lệnh `stage_lut_cube` có thật',
    /pub fn stage_lut_cube/.test(cutRs),
    'không thấy lệnh dọn sân — không có nó thì không có đường sạch nào để đưa vào argv',
  );
  check(
    '[lib.rs] `stage_lut_cube` được đăng ký trong generate_handler!',
    /cut::stage_lut_cube/.test(libRs),
    'đăng ký thiếu ⇒ app build xanh, tsc xanh, cargo xanh, và Đại ca nhận «command not found» ' +
      'đúng lúc bấm RENDER',
  );
  check(
    '[cut.rs] `stage_lut_cube` bác `..` trước cả phép nối đường',
    /ParentDir/.test(cutRs.split('pub fn stage_lut_cube')[0].split('fn duong_an_toan')[0]) ||
      /Component::Normal/.test(cutRs.split('pub fn stage_lut_cube')[1] ?? ''),
    'một lệnh chép «bất kỳ file nào tôi bảo» là một cách đọc file tuỳ ý đội lốt dọn sân',
  );
  const thanStage = cutRs.split('pub fn stage_lut_cube')[1] ?? '';
  check(
    '[cut.rs] `stage_lut_cube` GỌI `lut_root`, không tự tính lại gốc kho',
    thanStage.includes('lut_root(app)') &&
      !/RETOUCH_LUT_DIR|resource_dir\(\)|CARGO_MANIFEST_DIR/.test(thanStage.slice(0, 2000)),
    'hai hàm tự tính gốc riêng là hai gốc để lệch nhau: bảng màu hiện kho A, render đọc kho B. ' +
      'Và đừng «sửa» bằng cách tách thân `lut_root` ra một hàm trợ giúp — gate check:lut:kho đọc ' +
      'chính thân hàm ấy để đếm ba nhánh, tách là 5 phép của mũi khác đỏ mà không đổi hành vi nào.',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · THỨ TỰ MẮT LỌC — màu trước, chữ và logo sau
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── C · THỨ TỰ: lut3d sau [vbase] và TRƯỚC caption/overlay');
{
  const lut: ClipAddIns['lut'] = { id: LUT_CO_DAU_CACH, cuongDo: 1, cubePath: CUBE_DA_DON };
  const coCaption = argvCua({
    lut,
    text: [
      {
        // `startSec`/`endSec` là CỬA SỔ TRONG CLIP — `enableExpr` đọc đúng hai trường này, không
        // đọc `startTime`/`duration` (đo được lúc dựng fixture: nhầm cặp cho ra
        // `enable='between(t,0,0)'`, tức một caption không bao giờ hiện).
        startSec: 1,
        endSec: 5,
        text: 'Le cuoi',
        positionX: 50,
        positionY: 80,
        fontSize: 40,
        color: '#ffffff',
        opacity: 1,
        pngPath: '/tmp/scene-splitter-captions-1/caption-000000.png',
      },
    ],
  });
  const dt = doThi(coCaption);

  check(
    'mẫu khác rỗng: filtergraph có CẢ lut3d LẪN overlay',
    dt.includes('lut3d=file=') && dt.includes('overlay='),
    `filter_complex = [${dt}]`,
  );
  check(
    'lut3d đứng SAU `[vbase]` (đồng hồ của clip, không của file gốc)',
    dt.indexOf('[0:v]setpts=PTS-STARTPTS[vbase]') >= 0 &&
      dt.indexOf('lut3d=file=') > dt.indexOf('[vbase]'),
    `filter_complex = [${dt}]`,
  );
  check(
    'lut3d đứng TRƯỚC overlay (không nhuộm logo studio và chữ caption)',
    dt.indexOf('lut3d=file=') < dt.indexOf('overlay='),
    `filter_complex = [${dt}] — một logo có mã màu thương hiệu cố định sẽ ra một màu khác ở mỗi ` +
      `clip, tuỳ LUT của clip ấy`,
  );

  // CƯỜNG ĐỘ < 1: split + blend, và nhánh ĐÃ CÂN MÀU phải là lớp TRÊN — đảo lại thì thanh trượt
  // chạy ngược, và nó chạy ngược một cách khó thấy vì 50% vẫn ra đúng.
  const nua = doThi(argvCua({ lut: { ...lut, cuongDo: 0.4 } }));
  check(
    'cường độ 40% ⇒ split + blend, đúng một lần mỗi thứ',
    (nua.match(/split=2/g) ?? []).length === 1 &&
      (nua.match(/blend=all_mode=normal:all_opacity=0\.4/g) ?? []).length === 1,
    `filter_complex = [${nua}]`,
  );
  const nhanTren = nua.match(/\[([a-zA-Z0-9_]+)\]\[[a-zA-Z0-9_]+\]blend=/)?.[1] ?? '';
  check(
    'nhánh ĐÃ CÂN MÀU là lớp TRÊN của blend (thanh trượt không chạy ngược)',
    !!nhanTren && nua.includes(`[${nhanTren.replace(/g$/, '')}]lut3d=`),
    `lớp trên đang là [${nhanTren}] — nếu đó là nhánh GỐC thì 40% cho ra 60% màu và ngược lại`,
  );
  check(
    'cường độ 100% ⇒ MỘT mắt lọc, KHÔNG split/blend (ca thường phải rẻ)',
    !dt.includes('split=') && !dt.includes('blend='),
    `filter_complex = [${dt}] — giữ hai luồng khung hình song song suốt clip cho một phép trộn ` +
      `không ai yêu cầu`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · PREVIEW KHÔNG ĐƯỢC NÓI DỐI — bẫy (c)
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── D · PREVIEW: dòng chữ bắt buộc dưới ô mẫu');
{
  /* 12/09 — CÂU ĐỔI, VÀ CỔNG PHẢI ĐỔI THEO ĐÚNG HAI CHỖ.
     ① Câu tiếng Anh cũ («the player does NOT show this colour») đã SAI từ 04/09: khung xem lớn
        có lớp xem thử màu WebGL2 (xấp xỉ ~2/255). Chỉ bản VI được sửa, còn câu Anh bị giữ
        nguyên — và chú thích trong `BangChonMau.tsx` tự khai lý do: «gate soi chữ ấy». Tức
        chính phép thử này đang ÉP MỘT LỜI NÓI DỐI ở lại trên màn hình. Nay câu Anh nói đúng.
     ② Phép «có bản tiếng Việt» trước đây soi chuỗi trong `i18n.ts`. Lượt dọn «một khoá, một
        nhà» (12/09) cho thấy khoá ấy khai ở CẢ HAI file, và bản `i18n.cut.ts` mới là bản người
        dùng thấy — tức phép cũ đang soi một bản chép ĐÃ CHẾT và xanh vì lý do sai. Nay hỏi
        `translate` — chính hàm app chạy. */
  const CAU =
    'The player above previews this colour only roughly. These two swatches are the real colour of the exported file.';
  const ui = doc('src', 'cut', 'components', 'BangChonMau.tsx');

  check('[BangChonMau.tsx] đọc được mã nguồn (mẫu khác rỗng)', ui.length > 1000, `${ui.length} ký tự`);
  check(
    '[BangChonMau.tsx] dòng chữ bắt buộc CÓ MẶT dưới ô mẫu',
    ui.includes(CAU),
    'dòng chữ bắt buộc. Không có nó thì Đại ca chọn màu, nhìn khung xem lớn, thấy không ' +
      'đổi gì, và kết luận app hỏng — lối C biến thành một kiểu nói dối khác',
  );
  {
    const vi = translate('vi', CAU);
    check(
      '[translate] dòng chữ ấy có bản tiếng Việt THẬT (hỏi hàm app chạy, không soi file)',
      vi !== CAU && /màu thật của file/.test(vi),
      `translate(vi, CAU) = ${JSON.stringify(vi)} — một câu cảnh báo chỉ có tiếng Anh là một câu cảnh báo Boss không đọc`,
    );
    check(
      '[translate] bản VI KHÔNG nói ngược bản Anh — cả hai phải công nhận khung xem CÓ xem thử màu',
      !/CHƯA áp màu/.test(vi),
      `hai bản từng nói ngược nhau suốt tám ngày: Anh «does NOT show», Việt «nay có xem thử màu». ${JSON.stringify(vi)}`,
    );
  }
  check(
    '[BangChonMau.tsx] có HAI ô mẫu (gốc + đã cân màu), không một',
    /nhan=\{t\('Original'\)\}/.test(ui) && /nhan=\{t\('With colour'\)\}/.test(ui),
    'một khung đã cân màu nhìn MỘT MÌNH thì lúc nào cũng «có vẻ ổn»; câu Đại ca chấm là câu về ' +
      'DA NGƯỜI, và chỉ so sánh mới trả lời được',
  );
  /* Hỏi IMPORT chứ không hỏi CHỮ «VideoPlayer»: chú thích đầu `BangChonMau.tsx` KỂ về
     `VideoPlayer.tsx` để giải thích vì sao ô mẫu tồn tại, và một phép đo quét văn bản không phân
     biệt lời gọi với lời kể — đúng cái bẫy đã làm con số «file đọc con dấu» nhảy oan một lần
     (xem cảnh báo trong `verify-con-dau.ts`). */
  check(
    '[BangChonMau.tsx] KHÔNG import VideoPlayer (kiến trúc khung xem giữ nguyên)',
    !/^\s*import[^;]*VideoPlayer/m.test(ui),
    'lối B đã bị loại: đổi tầng media của một file 3282 dòng đầy sẹo để áp màu preview',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · Ô MẪU DÙNG CHUNG MỘT PHÉP VỚI LƯỢT RENDER
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nếu ô mẫu dựng chuỗi lọc bằng một bản chép tay thì nó trả lời một câu KHÁC câu Đại ca hỏi, và
 * nó sai theo một chiều không ai kiểm được — hai đường không bao giờ gặp nhau.
 */

console.log('\n─── E · Ô MẪU: cùng mắt lọc, cùng cường độ với file ra');
{
  const lut = { id: LUT_CO_DAU_CACH, cuongDo: 0.4, cubePath: CUBE_DA_DON };
  const oMau = buildXemThuMauArgs({
    inputPath: '/nguon/master.mp4',
    outputPath: '/tmp/o-mau.png',
    atSec: 12,
    lut,
  });
  const dtMau = oMau[oMau.indexOf('-filter_complex') + 1] ?? '';
  const dtRa = doThi(argvCua({ lut }));

  check('mẫu khác rỗng: ô mẫu có filtergraph', dtMau.length > 0, `argv = ${oMau.join(' ')}`);
  check(
    'ô mẫu mang ĐÚNG mắt lọc lut3d của lượt render',
    dtMau.includes(`lut3d=file=${CUBE_DA_DON}`) && dtRa.includes(`lut3d=file=${CUBE_DA_DON}`),
    `ô mẫu = [${dtMau}] · file ra = [${dtRa}]`,
  );
  check(
    'ô mẫu mang ĐÚNG cường độ của lượt render',
    dtMau.includes('blend=all_mode=normal:all_opacity=0.4') &&
      dtRa.includes('blend=all_mode=normal:all_opacity=0.4'),
    `ô mẫu = [${dtMau}] · file ra = [${dtRa}]`,
  );
  check(
    'ô mẫu chỉ lấy MỘT khung, và thu nhỏ SAU khi áp màu',
    oMau.includes('-frames:v') &&
      oMau[oMau.indexOf('-frames:v') + 1] === '1' &&
      dtMau.indexOf('scale=') > dtMau.indexOf('lut3d='),
    `argv = ${oMau.join(' ')} — thu nhỏ trước là lấy trung bình màu TRƯỚC khi tra bảng, tức một ` +
      `phép toán khác phép toán của lượt render`,
  );
  const oGoc = buildXemThuMauArgs({
    inputPath: '/nguon/master.mp4',
    outputPath: '/tmp/o-goc.png',
    atSec: 12,
    lut: null,
  });
  check(
    'ô GỐC (vế so sánh) KHÔNG mang lut3d nào',
    !(oGoc[oGoc.indexOf('-filter_complex') + 1] ?? '').includes('lut3d'),
    `argv = ${oGoc.join(' ')} — vế so sánh mà cũng cân màu thì cặp ô mẫu không so được gì`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * F · SỔ DỌN SÂN QUÊN CÙNG LƯỢT VỚI THƯ MỤC BỊ XOÁ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `lutStage.ts` nhớ id → đường đã dọn để 17 clip cùng màu không chép 17 lần một file 885 KB.
 * Nhưng `clear_staged_merges` xoá CẢ THƯ MỤC, nên một sổ sống lâu hơn thư mục sẽ trả về một
 * đường KHÔNG CÒN FILE ở lô sau — và đó là ca duy nhất mũi này còn có thể giết cả clip sau khi
 * đã làm đúng mọi thứ khác. Soi MÃ NGUỒN, không nạp store: cùng lẽ với verify-con-dau C-ter.
 */

console.log('\n─── F · SỔ DỌN SÂN: nhớ theo phiên, và quên đúng lúc');
{
  const kho = doc('src', 'cut', 'services', 'lutStage.ts');
  const xuat = doc('src', 'cut', 'services', 'mediaExportService.ts');

  check('[lutStage.ts] đọc được mã nguồn (mẫu khác rỗng)', kho.length > 500, `${kho.length} ký tự`);
  check(
    '[lutStage.ts] có sổ nhớ theo phiên',
    /new Map<string, string>\(\)/.test(kho) && /export function quenSanLut/.test(kho),
    'không có sổ ⇒ 17 clip cùng màu chép 17 lần cùng một file 885 KB',
  );
  check(
    '[lutStage.ts] dùng lại sân tạm của nhóm gộp, KHÔNG đẻ thư mục mới',
    kho.includes('stage_lut_cube') && !/stage_lut_dir|clear_staged_luts/.test(kho),
    'thêm một thư mục tạm là thêm một thứ không ai dọn — chính lời khuyên `ngheThuTieng` viết ra',
  );
  check(
    '[mediaExportService.ts] gọi `quenSanLut()` ở lượt dọn cuối lô',
    /quenSanLut\(\)/.test(xuat) && /clearStagedCaptions\(\)/.test(xuat),
    'sổ còn nhớ đường cũ sau khi thư mục bị xoá ⇒ `lut3d=file=<file đã bị xoá>` ⇒ mất cả clip',
  );
  check(
    '[mediaExportService.ts] lượt dọn sân chạy TRƯỚC `onPlan`',
    xuat.indexOf('stagePlanLuts(plan') > 0 &&
      xuat.indexOf('stagePlanLuts(plan') < xuat.indexOf('request.onPlan?.(plan)'),
    'announce trước rồi mới dọn là báo cho Đại ca một con số copy/nén-lại mà app không giữ',
  );
}

console.log('');
if (failed > 0) {
  console.log(`✗ LUT MÀU THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log(
    '  Đọc `chuoiLut` + `lutDungDuoc` (src/cut/engine/ffmpegArgs.ts) và `stage_lut_cube`\n' +
      '  (src-tauri/src/cut.rs) trước khi sửa. Nhớ: `lut3d=file=<sai>` KHÔNG hỏng êm bên Fast\n' +
      '  Cut — ffmpeg bỏ CẢ CLIP, không phải bỏ cái LUT.',
  );
  process.exit(1);
}
console.log(
  `✓ LUT màu đi qua cả ba cái bẫy — ${passed} phép thử: kho ${LUT_TOTAL} màu · dọn sân cho tên ` +
    `có dấu cách · thứ tự mắt lọc (màu trước chữ) · dòng chữ bắt buộc dưới ô mẫu · ô mẫu dùng ` +
    `chung mắt lọc với file ra · sổ dọn sân quên đúng lúc.`,
);
