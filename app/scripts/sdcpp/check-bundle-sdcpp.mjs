/**
 * GATE `check:sdcpp:bundle` — engine ảnh AI (`sd-cli`) đã đóng gói ĐÚNG chưa.
 *
 * Chép khuôn `app/scripts/check-whisper-bundle.mjs` — cùng hạng việc, cùng loại bẫy:
 * «máy dev không bao giờ thấy sai».
 *
 * FIVE QUESTIONS:
 *
 *   1. **sd-cli có mặt trong `binaries/` không** — thiếu là tab AI chết «ENGINE_MISSING», mà app
 *      vẫn dựng xong bình thường. Kiểm cả bit thực thi: bẫy «mất bit +x khi stage» có thật.
 *
 *   2. ⛔ **Binary CÓ METAL không.** Đây là phép quan trọng nhất của gate này, và là lý do nó tồn
 *      tại. Upstream leejet/stable-diffusion.cpp CÓ phát hành sẵn bản Mac
 *      (`sd-master-*-bin-Darwin-macOS-*-arm64.zip`, 49,9 MB) nhưng kịch bản phát hành của họ
 *      KHÔNG bật cờ Metal. Ai tải thẳng file ấy bỏ vào cho nhanh thì tab AI chạy bằng CPU, và
 *      TRIỆU CHỨNG DUY NHẤT LÀ «CHẬM QUÁ» — không lỗi đỏ, không log, không ai truy ra.
 *      Soi BA lớp, vì không lớp nào một mình đủ:
 *        (a) chuỗi `ggml_backend_metal_init` — backend Metal được biên dịch vào;
 *        (b) chuỗi `kernel void kernel_add` — shader NHÚNG trong binary. Không nhúng thì ggml đi
 *            tìm `ggml-metal.metal` CẠNH binary lúc chạy: cây build của máy dev có file ấy nên
 *            mọi thứ nhanh và đúng, còn trong `.app` đã ký thì không có, và Metal IM LẶNG rơi về
 *            CPU. Cùng cái bẫy `check-whisper-bundle.mjs` đã đo thật 31/08;
 *        (c) `otool -L` phải thấy `Metal.framework` — lớp này `strings` không giả được: một bản
 *            CPU KHÔNG liên kết Metal.framework, chấm hết.
 *      Đo thật 31/08 trên bản dựng của `dong-goi-sdcpp.sh` (pin 6b3edaa, 58 196 648 byte):
 *      (a) 1 lần · (b) 1 lần · (c) có Metal.framework + MetalKit.framework.
 *
 *   3. **LICENSE MIT đi theo bản cài** — MIT thì notice PHẢI đi kèm. Soi cả nội dung, không chỉ
 *      tên file: một file tên LICENSE mà ruột là giấy phép phi thương mại thì notice đúng chỗ
 *      nhưng app sai luật.
 *
 *   4. **0 byte trọng số trong bản cài.** Lệ MiniMax, và ở đây nó không phải chuyện dung lượng:
 *      `.app` đã ký là vùng CHỈ ĐỌC (BAY-NATIVE §K12/§L-3) nên model nằm trong đó thì không
 *      tải thêm được, không resume được, và mỗi bản cài mới là tải lại 6,97 GB TỪ ĐẦU.
 *
 *   5. **Không một đường nào trong mã trỏ model vào `Resources/`** — lớp 2 của §N-bis-2. Phép 4
 *      canh hiện tại, phép 5 canh tương lai: người sau «cho chắc» thêm một dòng rsync là phép 4
 *      đỏ ở phút cuối của một lượt build một tiếng; phép 5 bắt ý định ấy từ lúc còn là mã.
 *
 * NEGATIVE CONTROLS — a gate that cannot prove it goes red does not guard what it claims to:
 *   · tải bản CPU 49,9 MB của upstream đè lên `binaries/sd-cli-aarch64-apple-darwin`
 *     ⇒ phép 2 ĐỎ ở cả ba lớp.
 *   · `chmod -x` binary ⇒ phép 1 đỏ ở nhánh bit thực thi.
 *   · `touch src-tauri/binaries/flux.gguf` ⇒ phép 4 đỏ.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const BINARIES = join(APP, 'src-tauri', 'binaries');
const BIN = join(BINARIES, 'sd-cli-aarch64-apple-darwin');
const LICENSE = join(APP, 'src-tauri', 'resources', 'sdcpp', 'LICENSE');

let passed = 0;
let failed = 0;
const check = (label, ok, detail = '') => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
};

console.log('─── Phép 1 · engine ảnh AI (sd-cli) có mặt trong bó cài');

const co = existsSync(BIN);
check(
  'sd-cli-aarch64-apple-darwin có mặt',
  co,
  `không thấy ${BIN} — chạy: bash app/dong-goi-sdcpp.sh`,
);

if (co) {
  check('binary chạy được (bit thực thi)', (statSync(BIN).mode & 0o111) !== 0);
  let thoat0 = false;
  try {
    execFileSync(BIN, ['--help'], { stdio: 'ignore', timeout: 20_000 });
    thoat0 = true;
  } catch {
    thoat0 = false;
  }
  check('`sd-cli --help` thoát 0 (chạy thật, không chỉ tồn tại)', thoat0, 'binary có mặt nhưng không exec được — xem bẫy inode/codesign ở bước 8 của dong-goi-sdcpp.sh');

  console.log('\n─── Phép 2 · ⛔ CỔNG METAL — bản CPU 49,9 MB không được lọt vào đây');
  // `strings` có sẵn trên mọi macOS (Xcode CLT). Không có nó thì gate KHÔNG được im lặng bỏ qua:
  // một phép thử tự tắt khi thiếu dụng cụ là một phép thử luôn xanh.
  const dau = execFileSync('strings', ['-a', BIN], { maxBuffer: 1 << 29 }).toString();
  check(
    '(a) binary tự khai có backend Metal (`ggml_backend_metal_init`)',
    dau.includes('ggml_backend_metal_init'),
    'bản dựng này KHÔNG có Metal — tab AI sẽ chạy CPU, chậm nhiều lần, không một lỗi đỏ nào. Dựng lại: bash app/dong-goi-sdcpp.sh',
  );
  check(
    '(b) shader Metal NHÚNG trong binary (không đi tìm .metal cạnh file lúc chạy)',
    dau.includes('kernel void kernel_add'),
    'không thấy mã nguồn shader — dựng lại với -DGGML_METAL_EMBED_LIBRARY=ON. Thiếu nó thì trong .app đã ký Metal IM LẶNG rơi về CPU',
  );

  const lk = execFileSync('otool', ['-L', BIN]).toString();
  check(
    '(c) liên kết Metal.framework (lớp `strings` không giả được)',
    /Metal\.framework/.test(lk),
    'không thấy Metal.framework trong otool -L ⇒ đây là một bản CPU',
  );
  check(
    'KHÔNG liên kết dylib Homebrew (/opt/homebrew, /usr/local/lib)',
    !/\/opt\/homebrew|\/usr\/local\/lib/.test(lk),
    'binary sẽ chết trên máy Mac không có Homebrew:\n      ' + lk.split('\n').slice(1, 6).join('\n      '),
  );
}

console.log('\n─── Phép 3 · LICENSE MIT đi theo bản cài (stable-diffusion.cpp là MIT)');
{
  const coLic = existsSync(LICENSE);
  check('src-tauri/resources/sdcpp/LICENSE có mặt', coLic, 'chạy: bash app/dong-goi-sdcpp.sh (bước 5)');
  if (coLic) {
    check(
      'nội dung LICENSE đúng là MIT (soi ruột, không chỉ soi tên)',
      readFileSync(LICENSE, 'utf8').includes('MIT License'),
      'file tên LICENSE nhưng ruột không phải MIT — notice đúng chỗ mà app sai luật',
    );
  }
}

const cauHinh = JSON.parse(readFileSync(join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const ngoai = (cauHinh?.bundle?.externalBin ?? []).map(String);
const resRaw = cauHinh?.bundle?.resources ?? [];
const resList = (Array.isArray(resRaw) ? resRaw : Object.keys(resRaw)).map(String);

check(
  'resources/sdcpp đã khai trong bundle.resources (thiếu là notice không vào .app)',
  resList.some((p) => p.includes('sdcpp')),
  `resources đang có: ${resList.join(', ')}`,
);
check(
  'sd-cli đã khai trong bundle.externalBin (thiếu là Tauri không chép vào .app)',
  ngoai.some((p) => p.includes('sd-cli')),
  `externalBin đang có: ${ngoai.join(', ')}`,
);

console.log('\n─── Phép 4 · 0 byte trọng số trong bản cài (lệ MiniMax: weights sống NGOÀI .app)');
{
  // Cùng danh sách cấm với check-bundle-minimax.mjs (`const CAM = [/\.safetensors$/i, /\.gguf$/i]`),
  // cộng `.ckpt` và hai khuôn tên thư mục model riêng của tab AI (`FLUX*`, `*klein*`). CỐ Ý KHÔNG
  // cấm tên `sdcpp`: `resources/sdcpp/` là chỗ ở của LICENSE MIT (phép 3), không phải chỗ trọng số.
  const CAM = [/\.safetensors$/i, /\.gguf$/i, /\.ckpt$/i, /^FLUX/i, /klein/i];
  const lac = existsSync(BINARIES)
    ? readdirSync(BINARIES).filter((f) => CAM.some((r) => r.test(f)))
    : [];
  check(
    '0 file trọng số / thư mục model trong src-tauri/binaries/',
    lac.length === 0,
    `thấy ${lac.length}: ${lac.join(', ')} — model phải sống ở /Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP`,
  );

  const resDir = join(APP, 'src-tauri', 'resources');
  const lacRes = existsSync(resDir)
    ? readdirSync(resDir, { recursive: true }).map(String).filter((f) => CAM.some((r) => r.test(f)))
    : [];
  check(
    '0 file trọng số trong src-tauri/resources/',
    lacRes.length === 0,
    `thấy: ${lacRes.join(', ')} — «ai thêm một dòng rsync cho chắc sẽ bị chặn ở phút cuối»`,
  );

  check(
    'externalBin KHÔNG khai file trọng số nào',
    !ngoai.some((p) => /\.gguf|\.safetensors|flux|klein/i.test(p)),
    `externalBin: ${ngoai.join(', ')}`,
  );
  check(
    'bundle.resources KHÔNG khai file trọng số nào',
    !resList.some((p) => /\.gguf|\.safetensors|flux|klein/i.test(p)),
    `resources: ${resList.join(', ')}`,
  );
}

console.log('\n─── Phép 5 · không một đường nào trong mã trỏ model vào Resources/ (§N-bis-2 lớp 2)');
{
  // Quét mã nguồn: bất kỳ chỗ nào ghép tên file trọng số với thư mục tài nguyên của bó cài đều
  // là mầm của lỗi phép 4 — bắt nó từ lúc còn là mã, đừng đợi một lượt build một tiếng.
  const NGUON = [join(APP, 'src'), join(APP, 'src-tauri', 'src')];
  const XAU = [];
  const duyet = (thuMuc) => {
    if (!existsSync(thuMuc)) return;
    for (const muc of readdirSync(thuMuc, { withFileTypes: true })) {
      const p = join(thuMuc, muc.name);
      if (muc.isDirectory()) {
        if (muc.name === 'node_modules' || muc.name === 'target') continue;
        duyet(p);
        continue;
      }
      if (!/\.(ts|tsx|rs)$/.test(muc.name)) continue;
      const chu = readFileSync(p, 'utf8');
      for (const dong of chu.split('\n')) {
        // Cùng một dòng vừa nói tới thư mục tài nguyên của bó cài, vừa nói tới trọng số.
        if (!/resource_dir|resourceDir|Resources\//.test(dong)) continue;
        if (!/\.gguf|\.safetensors|SDCPP|klein/i.test(dong)) continue;
        XAU.push(`${p.slice(APP.length + 1)}: ${dong.trim().slice(0, 90)}`);
      }
    }
  };
  NGUON.forEach(duyet);
  check(
    'không dòng mã nào ghép trọng số vào thư mục tài nguyên của bó cài',
    XAU.length === 0,
    `\n      ${XAU.join('\n      ')}`,
  );
}

console.log('');
if (failed > 0) {
  console.log(`✗ BÓ CÀI ENGINE ẢNH AI THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log('  Xem app/dong-goi-sdcpp.sh — cờ build, ba lớp soi Metal và lý do của từng chốt\n  đều ghi ở đầu file ấy. Biên bản bản dựng: app/vendor/sdcpp/BUILD-INFO.txt');
  process.exit(1);
}
console.log(`✓ Engine ảnh AI đóng gói đúng — ${passed} phép thử: sd-cli chạy được · Metal ba lớp · MIT notice · 0 byte trọng số trong bản cài · không đường mã nào trỏ model vào Resources/.`);
