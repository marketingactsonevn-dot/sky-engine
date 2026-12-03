/*
 * GATE `check:whisper:bundle` — binary nghe-ra-chữ đã đóng gói ĐÚNG chưa.

 * Ba câu hỏi, và cả ba đều là loại «máy dev không bao giờ thấy sai»: */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(dirname(fileURLToPath(import.meta.url)));
const BINARIES = join(APP, 'src-tauri', 'binaries');
const BIN = join(BINARIES, 'whisper-cli-aarch64-apple-darwin');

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

console.log('─── Bộ nghe (whisper-cli) trong bó cài');

const co = existsSync(BIN);
check('whisper-cli-aarch64-apple-darwin có mặt', co, `không thấy ${BIN} — chạy: bash app/dong-goi-whisper.sh`);

if (co) {
  check('binary chạy được (bit thực thi)', (statSync(BIN).mode & 0o111) !== 0);

  // `strings` có sẵn trên mọi macOS (Xcode CLT). Không có nó thì gate KHÔNG được im lặng bỏ qua:
  // một phép thử tự tắt khi thiếu dụng cụ là một phép thử luôn xanh.
  const dau = execFileSync('strings', ['-a', BIN], { maxBuffer: 1 << 28 }).toString();
  check(
    'shader Metal NHÚNG trong binary (không đi tìm .metal cạnh file lúc chạy)',
    dau.includes('kernel void kernel_add'),
    'không thấy mã nguồn shader — dựng lại với -DGGML_METAL_EMBED_LIBRARY=ON',
  );
  check(
    'binary tự khai có backend Metal',
    dau.includes('ggml_backend_metal_init'),
    'bản dựng này không có Metal — sẽ chạy CPU, chậm nhiều lần',
  );

  const lk = execFileSync('otool', ['-L', BIN]).toString();
  check(
    'KHÔNG liên kết dylib Homebrew (/opt/homebrew, /usr/local/lib)',
    !/\/opt\/homebrew|\/usr\/local\/lib/.test(lk),
    'binary sẽ chết trên máy Mac không có Homebrew:\n      ' + lk.split('\n').slice(1, 6).join('\n      '),
  );
}

console.log('\n─── Model KHÔNG được đi theo bản cài');
{
  const binFiles = existsSync(BINARIES) ? readdirSync(BINARIES).filter((f) => f.endsWith('.bin')) : [];
  check(
    '0 file .bin trong src-tauri/binaries/',
    binFiles.length === 0,
    `thấy ${binFiles.length} file: ${binFiles.join(', ')} — model phải tải về appDataDir, không đóng gói`,
  );

  const cauHinh = JSON.parse(readFileSync(join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const ngoai = cauHinh?.bundle?.externalBin ?? [];
  check(
    'whisper-cli đã khai trong bundle.externalBin (thiếu là Tauri không chép vào .app)',
    ngoai.some((p) => String(p).includes('whisper-cli')),
    `externalBin đang có: ${ngoai.join(', ')}`,
  );
  check(
    'externalBin KHÔNG khai file model nào',
    !ngoai.some((p) => String(p).includes('.bin') || /model|ggml/i.test(String(p))),
    `externalBin: ${ngoai.join(', ')}`,
  );
  const res = cauHinh?.bundle?.resources ?? [];
  const resList = Array.isArray(res) ? res : Object.keys(res);
  check(
    'bundle.resources KHÔNG khai file model nào',
    !resList.some((p) => /\.bin$|ggml|whisper.*model/i.test(String(p))),
    `resources: ${resList.join(', ')}`,
  );
}

console.log('');
if (failed > 0) {
  console.log(`✗ BÓ CÀI BỘ NGHE THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log('  Xem app/src-tauri/binaries/build-whisper-macos.sh — cờ, dấu vết Metal và lý do\n  của từng chốt đều ghi ở đầu file ấy.');
  process.exit(1);
}
console.log(`✓ Bộ nghe đóng gói đúng — ${passed} phép thử: binary có mặt · Metal nhúng · không dylib lạ · 0 byte model trong bản cài.`);
