/**
 * GATE «KHO LUT TỰ TÌM RA CHÍNH NÓ» (mũi LUT-CỨNG, 31/08).
 *
 *   npx tsx scripts/retouch/check-kho-lut.ts
 *
 * =================================================================================================
 * MÓN NỢ NÀY CANH CÁI GÌ
 * =================================================================================================
 * `src/lib/lutLibrary.ts` từng mang một đường TUYỆT ĐỐI gõ tay:
 *
 *     const DEFAULT_ROOT = '/Users/<một người>/…/App Retouch Engine/vendor/luts';
 *
 * Chú thích cạnh nó TỰ KỂ rằng bản trước của chính chuỗi ấy — hồi repo còn nằm chỗ khác — đã làm
 * **CẢ TAB LUT chết im lặng**: engine không mở được `.cube`, `cube_for()` nuốt `OSError`, ảnh trả
 * về y nguyên, không một dòng toast. Lần đó chữa bằng cách GÕ LẠI đường mới. Tức là lên cò lại
 * cùng một cái bẫy, chờ lần dời chỗ sau. Sổ ghi ở `docs/TRANG-THAI.md`.
 *
 * Bẫy chưa nổ tới hôm nay chỉ vì engine Python khai `lutRoot` qua `/health`. Nhưng **Fast Cut
 * không dựng engine**, và bên Fast Cut hậu quả nặng hơn hẳn: `lut3d=file=<hư không>` làm ffmpeg
 * BỎ CẢ CLIP và đỏ nguyên dòng render, chứ không im lặng như bên Retouch.
 *
 * =================================================================================================
 * BA ĐỜI, VÀ PHÉP THỬ CỦA TỪNG ĐỜI
 * =================================================================================================
 *   ① dev (trình duyệt lẫn `tauri dev`) → `vite.config.ts` gọi `scripts/tim-kho-lut.mjs` ĐI TÌM.
 *      Phép: cấu hình thật phải nướng ra đúng `vendor/luts` có thật, có `.cube` bên trong.
 *   ② bản `.app` đã đóng gói        → lệnh Rust `cut::lut_root` trả `Contents/Resources/luts`.
 *      Phép: lệnh có mặt, ĐƯỢC ĐĂNG KÝ trong `generate_handler!`, đủ ba nhánh, và
 *      `tauri.conf.json` thật sự chép `../../vendor/luts` → `luts` (chỗ `check:bundle` đếm 311).
 *   ③ repo bị dời chỗ               → dựng một cây repo GIẢ trong thư mục tạm rồi đo lại.
 *      Phép: đường mới sống (trỏ đúng kho trong cây giả), đường cũ chết (hằng nướng cứng cũ
 *      không trỏ tới file nào trong cây ấy).
 *
 * ĐỐI CHỨNG ÂM Ở KHẮP NƠI, và không cái nào là giả vờ: mỗi hàm dò đều được cho ăn một mẫu ĐÃ HỎNG
 * ngay tại chỗ để chứng minh nó biết đỏ. Bộ này chạy 0 phép thử thì chính nó hỏng → đỏ.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { timKhoLut, timKhoLutHoacNull } from '../tim-kho-lut.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = resolve(APP, '..');

/**
 * Hằng ĐÃ BỊ GỠ, giữ lại NGUYÊN VĂN ở đây và chỉ ở đây.
 *
 * Nó không còn là mã chạy — nó là tang vật. Phép thử ③ cần một «đường cũ» thật để chứng minh nó
 * chết trong cây repo đã dời, và phép thử ① cần biết giá trị nào là điều KHÔNG được phép quay lại.
 */
const DUONG_CU_DA_GO = '/Users/nguyenle/Documents/Code App/App Retouch Engine/vendor/luts';

let so = 0;
let hong = 0;

function ok(dieu: boolean, ten: string, chiTiet = ''): void {
  so += 1;
  if (dieu) console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  else {
    hong += 1;
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

function nhom(ten: string): void {
  console.log(`\n${ten}`);
}

const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

/**
 * Có một đường tuyệt đối kiểu `/Users/<ai đó>/…` hay `/home/<ai đó>/…` trong `nguon` không.
 *
 * `C:\Users\` cũng bắt: mũi Windows còn treo, và một hằng nướng cứng ra đời ở đó thì cũng cùng
 * một bệnh. Hàm này được thử ngược ngay dưới bằng chính chuỗi đã gỡ.
 */
function coDuongTuyetDoiCuaMotMay(nguon: string): boolean {
  return /(^|['"`\s(=])(\/Users\/|\/home\/|[A-Z]:\\Users\\)[A-Za-z0-9._-]/.test(nguon);
}

// ══════════════════════════════════════════════════════════════════════════════════════════
nhom('① Không còn chuỗi đường tuyệt đối nào gõ tay trong chuỗi khai kho LUT');
// ══════════════════════════════════════════════════════════════════════════════════════════
{
  // Đối chứng âm TRƯỚC: một hàm dò không biết đỏ thì bốn phép dưới đều vô nghĩa.
  ok(coDuongTuyetDoiCuaMotMay(`const DEFAULT_ROOT = '${DUONG_CU_DA_GO}';`),
     'ĐỐI CHỨNG ÂM: hàm dò bắt được đúng dòng đã gỡ');
  ok(!coDuongTuyetDoiCuaMotMay("const DEFAULT_ROOT = 'vendor/luts';"),
     'ĐỐI CHỨNG ÂM: đường tương đối KHÔNG bị báo nhầm');

  const canh: Array<[string, string]> = [
    ['src/lib/lutLibrary.ts', doc('src', 'lib', 'lutLibrary.ts')],
    ['scripts/gen_lut_library.py', doc('scripts', 'gen_lut_library.py')],
    ['vite.config.ts', doc('vite.config.ts')],
    ['scripts/tim-kho-lut.mjs', doc('scripts', 'tim-kho-lut.mjs')],
    ['src/lib/khoLut.ts', doc('src', 'lib', 'khoLut.ts')],
  ];
  for (const [ten, nguon] of canh) {
    ok(!coDuongTuyetDoiCuaMotMay(nguon), `${ten} không mang đường tuyệt đối của một máy`);
  }

  /* SCRIPT SINH FILE cũng phải sạch — nó là chỗ đường cũ ĐƯỢC SINH RA. Bản trước chèn
     `str(VENDOR)` (thư mục của máy đang chạy script) vào mã nguồn; chạy lại script trên một máy
     khác là nướng lại đúng cái bẫy vừa gỡ, và lần này không ai đọc diff của một file «SINH TỰ
     ĐỘNG, ĐỪNG SỬA TAY». */
  const gen = doc('scripts', 'gen_lut_library.py');
  ok(!/head\.replace\(\s*["']DEFAULT_ROOT_VALUE["']/.test(gen),
     'gen_lut_library.py không còn chèn đường của máy đang chạy vào mã nguồn');
  /* 24/09 (HM-FC-03): script chỉ còn ghi KHỐI SINH (danh sách) giữa hai dấu của `lutLibrary.ts` — phần
     khai gốc kho là mã VIẾT TAY ngoài khối, script không mang bản sao nào của nó nữa. Nên câu hỏi
     «bản sinh ra có đọc `__LUT_DEFAULT_ROOT__` không» chuyển thành hai câu: script không ghi đè
     phần viết tay (chỉ ghi giữa dấu), và phần viết tay ấy đọc `__LUT_DEFAULT_ROOT__`. */
  ok(gen.includes('DAU_KHOI') && gen.includes('CUOI_KHOI') && !/DEFAULT_ROOT\s*[:=]/.test(gen),
     'gen_lut_library.py chỉ ghi KHỐI SINH — không mang bản sao phần khai gốc kho');
  ok(doc('src', 'lib', 'lutLibrary.ts').includes('__LUT_DEFAULT_ROOT__'),
     'lutLibrary.ts (phần viết tay) đọc `__LUT_DEFAULT_ROOT__`');
}

// ══════════════════════════════════════════════════════════════════════════════════════════
nhom('② Đời DEV — `vite.config.ts` nướng ra một kho CÓ THẬT, không phải một chuỗi gõ tay');
// ══════════════════════════════════════════════════════════════════════════════════════════
{
  const viteSrc = doc('vite.config.ts');
  ok(/__LUT_DEFAULT_ROOT__:\s*JSON\.stringify\(/.test(viteSrc),
     'vite.config.ts khai `define.__LUT_DEFAULT_ROOT__`');
  ok(/timKhoLut\(/.test(viteSrc),
     'giá trị ấy do `timKhoLut()` ĐI TÌM, không phải một chuỗi trong cấu hình');

  const goc = timKhoLut(APP);
  ok(goc === join(REPO, 'vendor', 'luts'),
     'kho tìm được đúng là `<repo>/vendor/luts`', goc);
  ok(existsSync(goc) && statSync(goc).isDirectory(),
     'và thư mục ấy CÓ THẬT trên đĩa này');
  ok(existsSync(join(goc, 'seoul', 'After Hours 01.cube')),
     'bên trong có `.cube` thật (mẫu: seoul/After Hours 01.cube)');
  ok(goc !== 'vendor/luts',
     'KHÔNG rơi về đường lùi tương đối — rơi về đó là mọi gate đo một kho khác bản thật');

  /* `lutLibrary.ts` phải ĐỌC hằng ấy, và phải đọc qua `typeof`: gate nào nạp file này bằng một
     cấu hình vite không khai define sẽ gặp một định danh chưa khai, và chỉ `typeof` chạm được
     vào nó mà không ném ReferenceError ngay dòng import. */
  const lib = doc('src', 'lib', 'lutLibrary.ts');
  ok(/typeof __LUT_DEFAULT_ROOT__ === 'string'/.test(lib),
     'lutLibrary.ts đọc `__LUT_DEFAULT_ROOT__` qua `typeof` (không ném khi thiếu define)');
  ok(/'vendor\/luts'/.test(lib),
     'đường lùi cuối cùng là TƯƠNG ĐỐI — trông rõ là chưa ai khai, không giả làm đường thật');

  /* Cổng chạy gate cũng phải khai define ấy, nếu không mọi phép đo `LutPanel` nói dối một cách
     rất khó thấy — đúng vết xe số phiên bản ghim '2.0.0' đã sập 23/08. */
  const runVite = readFileSync(join(APP, 'scripts', 'retouch', 'run-vite.mjs'), 'utf8');
  ok(runVite.includes('__LUT_DEFAULT_ROOT__'),
     'run-vite.mjs khai `__LUT_DEFAULT_ROOT__` cho mọi gate dựng LutPanel');

  /* HÀM TÌM PHẢI LÀ `.mjs`, KHÔNG ĐƯỢC LÀ `.ts` — và đây là một cái bẫy đã suýt sập lúc dựng
     mũi này. `run-vite.mjs` là cổng chạy của MỌI gate Retouch và nó là JavaScript thuần chạy
     bằng `node`; Node chỉ bóc kiểu khỏi `.ts` từ bản 22.18, mà repo này không ghim phiên bản Node
     ở đâu (không `engines`, không `.nvmrc`). Một `import '…/tim-kho-lut.ts'` ở đó là mọi gate
     Retouch chết ngay dòng import trên máy Node cũ. Đổi lại, kiểu đi qua một `.d.mts` — nên
     `.d.mts` ấy phải TỒN TẠI và khai đủ hai hàm, không thì `tsc` mù cả hai. */
  const nguonMjs = readFileSync(join(APP, 'scripts', 'tim-kho-lut.mjs'), 'utf8');
  const khaiKieu = readFileSync(join(APP, 'scripts', 'tim-kho-lut.d.mts'), 'utf8');
  const xuat = [...nguonMjs.matchAll(/export function (\w+)/g)].map((m) => m[1]!);
  ok(xuat.length >= 2, `.mjs xuất ${xuat.length} hàm`, xuat.join(', '));
  for (const ten of xuat) {
    ok(new RegExp(`export function ${ten}\\(`).test(khaiKieu),
       `tim-kho-lut.d.mts khai kiểu cho \`${ten}\` (không khai là tsc mù hàm ấy)`);
  }
  /* Bắt đúng CÂU LỆNH IMPORT, không phải mọi lần chữ ấy xuất hiện: bản đầu của phép này quét chữ
     trần và tự làm mình đỏ — chính dòng thông báo bên dưới có chứa tên file. Một phép thử không
     phân biệt nổi mã với văn xuôi là một phép thử sẽ bị người sau tắt đi. */
  const timImportTs = (t: string) => /from\s+'[^']*tim-kho-lut\.ts'/.test(t);
  /* Quét ĐÚNG hai file chạy bằng `node` trần. Cố ý KHÔNG quét chính gate này: nó chạy bằng `tsx`
     nên một import `.ts` ở đây vô hại — và nó mang một mẫu import `.ts` làm đối chứng âm ngay
     dưới, nên quét cả bản thân là tự bắn vào chân (đã sập thật khi dựng phép này). */
  ok(!timImportTs(runVite) && !timImportTs(viteSrc),
     'không file `node` trần nào còn import `tim-kho-lut.ts` — Node cũ không bóc được kiểu khỏi `.ts`');
  ok(timImportTs("import { x } from '../tim-kho-lut.ts';"),
     'ĐỐI CHỨNG ÂM: phép trên bắt được một dòng import `.ts` thật');
}

// ══════════════════════════════════════════════════════════════════════════════════════════
nhom('③ Đời BẢN CÀI — lệnh Rust `lut_root`, không đợi engine Python');
// ══════════════════════════════════════════════════════════════════════════════════════════
{
  const cutRs = readFileSync(join(APP, 'src-tauri', 'src', 'cut.rs'), 'utf8');
  const libRs = readFileSync(join(APP, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  // Bỏ chú thích dòng TRƯỚC khi tìm tên lệnh — một dòng đăng ký bị comment ra vẫn còn đủ chữ.
  const khongChuThich = (t: string) => t.replace(/\/\/[^\n]*/g, '');

  const daDangKy = (nguon: string) => /generate_handler!\[[\s\S]*?\bcut::lut_root\b/.test(nguon);

  ok(/#\[tauri::command\]\s*\npub fn lut_root\(/.test(cutRs),
     'cut.rs khai `#[tauri::command] pub fn lut_root`');
  ok(daDangKy(khongChuThich(libRs)),
     'lib.rs ĐĂNG KÝ `cut::lut_root` trong generate_handler!');
  ok(!daDangKy(khongChuThich(libRs).replace('cut::lut_root,', '')),
     'ĐỐI CHỨNG ÂM: bỏ dòng đăng ký ấy đi thì phép trên ĐỎ');

  /* Ba nhánh, và thứ tự của chúng. Bản cài PHẢI thắng checkout của người phát triển: đảo lại là
     một app đã cài lặng lẽ đọc kho của một repo nào đó còn sót trên máy. */
  const than = /pub fn lut_root\(app: AppHandle\) -> Option<String> \{[\s\S]*?\n\}/.exec(cutRs)?.[0] ?? '';
  ok(than.length > 0, 'đọc được thân hàm `lut_root`');
  const viTri = (s: string) => than.indexOf(s);
  ok(viTri('RETOUCH_LUT_DIR') >= 0, 'nhánh 1 — cửa đè tay `RETOUCH_LUT_DIR`');
  ok(viTri('resource_dir()') >= 0, 'nhánh 2 — `resource_dir()/luts` của bản cài');
  ok(viTri('CARGO_MANIFEST_DIR') >= 0, 'nhánh 3 — `<repo>/vendor/luts` khi dev');
  ok(viTri('RETOUCH_LUT_DIR') < viTri('resource_dir()')
     && viTri('resource_dir()') < viTri('CARGO_MANIFEST_DIR'),
     'đúng thứ tự: đè tay → bản cài → repo dev');
  ok(/ung_vien_co_that\(/.test(than),
     'chỉ nhận ứng viên CÓ THẬT (`is_dir`), không trả một đường không tồn tại');

  /* Nhánh 2 chỉ đúng nếu bó cài thật sự có `Resources/luts` — cùng một dữ kiện mà `check:bundle`
     đếm 311 `.cube`. Hai gate nhìn hai đầu của cùng một sợi dây. */
  const conf = JSON.parse(readFileSync(join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8')) as {
    bundle?: { resources?: Record<string, string> };
  };
  ok(conf.bundle?.resources?.['../../vendor/luts'] === 'luts',
     'tauri.conf.json chép `../../vendor/luts` → `Resources/luts`');

  // Và phải có người GỌI lệnh ấy, ở tầng khởi động chứ không trong một component của Retouch.
  const khoLut = doc('src', 'lib', 'khoLut.ts');
  const mainTsx = doc('src', 'main.tsx');
  ok(/invoke<[^>]*>\('lut_root'\)/.test(khoLut), 'khoLut.ts gọi `invoke(\'lut_root\')`');
  ok(/setLutRoot\(/.test(khoLut), 'và ghi kết quả vào `setLutRoot`');
  ok(/void initLutRoot\(\);/.test(mainTsx),
     'main.tsx gọi `initLutRoot()` lúc app dậy (Fast Cut cũng phải có câu trả lời)');
  ok(!/await initLutRoot/.test(mainTsx),
     'KHÔNG await trên đường khởi động — một lời hứa trượt ở tầng ấy là màn hình trắng');
}

// ══════════════════════════════════════════════════════════════════════════════════════════
nhom('④ REPO DỜI CHỖ — đường mới sống, đường cũ chết (phép thử của cả mũi này)');
// ══════════════════════════════════════════════════════════════════════════════════════════
{
  /* Dựng một repo GIẢ ở thư mục tạm: không có tổ tiên nào tên «Code App», nên đây đúng là hình
     dạng của «Đại ca kéo repo sang ổ ngoài / đổi tên thư mục / clone về máy khác». */
  const san = mkdtempSync(join(tmpdir(), 'sky-kho-lut-'));
  try {
    const repoDoi = join(san, 'Repo Da Doi Cho');
    const khoThat = join(repoDoi, 'vendor', 'luts', 'seoul');
    mkdirSync(join(repoDoi, 'app', 'scripts'), { recursive: true });
    mkdirSync(khoThat, { recursive: true });
    writeFileSync(join(khoThat, 'After Hours 01.cube'), 'TITLE "gia lap"\nLUT_3D_SIZE 2\n');

    // ĐƯỜNG MỚI SỐNG: đi tìm từ `app/` của cây giả ra đúng kho của cây giả.
    const timDuoc = timKhoLut(join(repoDoi, 'app'));
    ok(timDuoc === join(repoDoi, 'vendor', 'luts'),
       'repo dời chỗ: `timKhoLut` trỏ đúng kho MỚI', timDuoc);
    ok(existsSync(join(timDuoc, 'seoul', 'After Hours 01.cube')),
       'và nối ra một file `.cube` MỞ ĐƯỢC (đúng phép `lutFilePath` sẽ làm)');

    // ĐƯỜNG CŨ CHẾT: hằng nướng cứng không trỏ tới thứ gì trong cây đã dời.
    ok(timDuoc !== DUONG_CU_DA_GO,
       'đường cũ nướng cứng KHÁC đường mới — đây chính là cú chết im lặng ngày 17/08');
    ok(!existsSync(join(DUONG_CU_DA_GO, 'seoul', 'After Hours 01.cube'))
       || !timDuoc.startsWith(DUONG_CU_DA_GO),
       'kho của cây đã dời KHÔNG nằm dưới đường cũ — hằng cũ là một đường chết');

    /* ĐỐI CHỨNG ÂM CỦA CHÍNH PHÉP TRÊN: cây không có `vendor/luts` thì phải trả `null`, chứ
       không được nhặt bừa một thư mục nào đó ở trên. Một hàm tìm luôn tìm thấy là một hàm
       không tìm gì cả. */
    const cayTrong = join(san, 'Cay Khong Co Kho');
    mkdirSync(join(cayTrong, 'app'), { recursive: true });
    ok(timKhoLutHoacNull(join(cayTrong, 'app')) === null,
       'ĐỐI CHỨNG ÂM: cây không có `vendor/luts` ⇒ `null`');
    ok(timKhoLut(join(cayTrong, 'app')) === join(cayTrong, 'vendor', 'luts'),
       'và khi ấy trả chỗ kho PHẢI nằm — suy từ cây đang đứng, không bao giờ từ máy khác');

    /* Kho nằm SÂU hơn một bậc: đi ngược lên phải vượt qua `app/scripts/` mà vẫn tới đúng đích.
       Đây là ca thật của gate — `run-vite.mjs` gọi từ `scripts/retouch/`. */
    ok(timKhoLut(join(repoDoi, 'app', 'scripts')) === join(repoDoi, 'vendor', 'luts'),
       'gọi từ thư mục con sâu hơn vẫn ra đúng kho (ca thật của run-vite.mjs)');
  } finally {
    rmSync(san, { recursive: true, force: true });
  }
}

console.log('='.repeat(72));
if (so === 0) {
  console.error('✗ không chạy phép thử nào — chính gate này đã hỏng');
  process.exit(1);
}
console.log(hong === 0 ? `✓ kho LUT tự tìm ra chính nó: ${so} phép thử` : `✗ ${hong}/${so} phép thử ĐỎ`);
process.exit(hong === 0 ? 0 : 1);
