#!/usr/bin/env node
/**
 * KHÁM MÁY TRƯỚC KHI DỰNG — bước **2.0** của `docs/BO-CAI-WINDOWS.md`: lệnh ĐẦU TIÊN của trình tự
 * dựng, kèm câu «xong khi: 13 mục toàn [ĐẠT]/[BỎ QUA], exit 0».
 *
 *     node app/scripts/check-windows.mjs
 *
 * Run it before anything else on a new Windows machine. Rule V12 (`BO-CAI-WINDOWS.md` §2, step 2.0):
 * while any line is HỎNG, build nothing.
 * Không kiểm thì vẫn dựng được — nhưng lỗi sẽ nổ ở bước 15 phút biên dịch Rust hoặc lúc
 * mở app, dưới dạng những thông báo không nói thiếu gì (`link.exe` fail, "engine offline",
 * ImportError DLL). Kiểm ở đây thì mỗi thứ thiếu là MỘT dòng HỎNG kèm MỘT dòng sửa.
 *
 * CHẠY ĐƯỢC TRÊN CẢ macOS: các mục chỉ-có-trên-Windows (MSVC, Build Tools, WebView2,
 * long-path) hiện [BỎ QUA] thay vì báo lỗi — để kiểm sống script ngay trên máy Mac hôm nay,
 * và để cùng một lệnh dùng được ở cả hai máy khi so kết quả.
 *
 * Mỗi mục: [ĐẠT] / [HỎNG] / [BỎ QUA] + một dòng sửa khi hỏng. Exit ≠ 0 nếu có mục HỎNG.
 * Toàn bộ kết quả ghi thêm vào `windows-check-report.txt` ở gốc repo — khi bí thì gửi
 * nguyên file đó đi, đừng chép tay từng dòng (chép tay là mất đúng dòng chứa manh mối).
 *
 * KHÔNG import gì ngoài Node chuẩn: script này chạy TRƯỚC `npm install`, nghĩa là
 * `node_modules` chưa tồn tại — thêm một dependency là tự làm gãy chính mình.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENGINE = path.join(ROOT, 'engine');
const IS_WIN = process.platform === 'win32';
const REPORT = path.join(ROOT, 'windows-check-report.txt');

// Dải Python đã chốt cho máy Windows (V4 + mục 14): onnxruntime và pillow-heif bản mới chỉ
// có wheel Windows cho 3.11-3.13. Ngoài dải là pip lặng lẽ chọn phiên bản thư viện KHÁC máy
// Mac — hai máy thành hai engine khác nhau chạy cùng một bộ ảnh.
const PY_MIN = [3, 11];
const PY_MAX = [3, 13];

// ── chạy lệnh con ────────────────────────────────────────────────────────────────────────
// PYTHONUTF8/PYTHONIOENCODING: khi stdout là ống (không phải console), Python trên Windows
// in bằng codepage cũ (cp1252) → một chữ "ế" trong log là UnicodeEncodeError và tiến trình
// con chết giữa chừng. Ép UTF-8 thì log tiếng Việt sống ở mọi đường.
const CHILD_ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: opts.timeout ?? 60_000,
    maxBuffer: 64 * 1024 * 1024,
    env: CHILD_ENV,
    cwd: opts.cwd ?? ROOT,
  });
  return {
    ok: r.status === 0 && !r.error,
    out: ((r.stdout || '') + (r.stderr ? '\n' + r.stderr : '')).trim(),
    stdout: (r.stdout || '').trim(),
    status: r.status,
    error: r.error,
  };
}

// ── sổ kết quả ───────────────────────────────────────────────────────────────────────────
const results = []; // { status: 'ĐẠT'|'HỎNG'|'BỎ QUA', name, detail, fix }
const dat = (name, detail = '') => results.push({ status: 'ĐẠT', name, detail });
const hong = (name, detail, fix) => results.push({ status: 'HỎNG', name, detail, fix });
const boqua = (name, detail = 'bỏ qua trên macOS') => results.push({ status: 'BỎ QUA', name, detail });

// ── 1. Node ≥ 20 ─────────────────────────────────────────────────────────────────────────
// Vite 6 và Tauri CLI 2 đều đòi Node 20+. Node cũ không chết ngay — nó chết ở giữa
// `npm install` với một trang lỗi engine không ai đọc nổi.
function checkNode() {
  const major = Number(process.version.slice(1).split('.')[0]);
  if (major >= 20) dat('Node ≥ 20', process.version);
  else hong('Node ≥ 20', `đang là ${process.version}`,
    'cài Node LTS từ https://nodejs.org (bản 20 trở lên), rồi mở lại cửa sổ lệnh');
}

// ── 2. Rust (rustc + cargo) ──────────────────────────────────────────────────────────────
function checkRust() {
  const rustc = run('rustc', ['--version']);
  const cargo = run('cargo', ['--version']);
  if (rustc.ok && cargo.ok) dat('Rust (rustc + cargo)', `${rustc.stdout} · ${cargo.stdout}`);
  else hong('Rust (rustc + cargo)', 'không gọi được rustc/cargo',
    'cài Rust từ https://rustup.rs (trên Windows chạy rustup-init.exe, cứ Enter theo mặc định), rồi mở lại cửa sổ lệnh');
}

// ── 3. Toolchain MSVC ────────────────────────────────────────────────────────────────────
// Tauri trên Windows PHẢI link bằng MSVC. Toolchain GNU biên dịch được nửa chừng rồi gãy ở
// khâu link với lỗi không nhắc chữ "gnu" nào — kiểm host triple ở đây rẻ hơn 15 phút biên dịch.
function checkMsvc() {
  if (!IS_WIN) {
    const rustc = run('rustc', ['-vV']);
    const host = rustc.ok ? (rustc.stdout.match(/^host:\s*(\S+)/m)?.[1] ?? '?') : '?';
    boqua('Toolchain MSVC cho Rust', `bỏ qua trên macOS (host hiện tại: ${host})`);
    return;
  }
  const rustc = run('rustc', ['-vV']);
  if (!rustc.ok) {
    hong('Toolchain MSVC cho Rust', 'chưa có rustc — xem mục Rust ở trên',
      'cài Rust trước, rustup mặc định trên Windows đã là MSVC');
    return;
  }
  const host = rustc.stdout.match(/^host:\s*(\S+)/m)?.[1] ?? '';
  if (host.includes('-msvc')) dat('Toolchain MSVC cho Rust', host);
  else hong('Toolchain MSVC cho Rust', `host đang là ${host}`,
    'chạy: rustup default stable-x86_64-pc-windows-msvc');
}

// ── 4. Visual Studio Build Tools + workload C++ ──────────────────────────────────────────
// FastCut ghi đây là "chỗ dễ sai nhất": cài Build Tools mà QUÊN TÍCH ô "Desktop development
// with C++" thì link.exe báo lỗi rất khó hiểu, không nói là thiếu gì. vswhere là công cụ
// chính chủ của Microsoft để hỏi đúng câu "có workload C++ chưa".
function checkBuildTools() {
  if (!IS_WIN) { boqua('VS Build Tools (workload C++)'); return; }
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const vswhere = path.join(pf86, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const fix = 'cài Visual Studio Build Tools và TÍCH Ô «Desktop development with C++»: '
    + 'https://visualstudio.microsoft.com/visual-cpp-build-tools/';
  if (!fs.existsSync(vswhere)) {
    hong('VS Build Tools (workload C++)', 'chưa cài Visual Studio Build Tools', fix);
    return;
  }
  const r = run(vswhere, ['-products', '*', '-requires',
    'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-latest', '-property', 'installationPath']);
  if (r.ok && r.stdout) dat('VS Build Tools (workload C++)', r.stdout.split(/\r?\n/)[0]);
  else hong('VS Build Tools (workload C++)', 'Build Tools có nhưng THIẾU workload C++', fix);
}

// ── 5. WebView2 ──────────────────────────────────────────────────────────────────────────
// Tauri không nhúng trình duyệt — nó mượn WebView2 của hệ. Windows 11 có sẵn; Windows 10
// có thể chưa. Thiếu nó thì app cài xong mở ra một cửa sổ TRẮNG, không lỗi, không chữ.
function checkWebView2() {
  if (!IS_WIN) { boqua('WebView2', 'bỏ qua trên macOS (WKWebView có sẵn trong hệ)'); return; }
  const keys = [
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU\\SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
  ];
  for (const key of keys) {
    const r = run('reg', ['query', key, '/v', 'pv']);
    const m = r.ok ? r.stdout.match(/pv\s+REG_SZ\s+(\S+)/) : null;
    if (m && m[1] && m[1] !== '0.0.0.0') { dat('WebView2', `runtime ${m[1]}`); return; }
  }
  hong('WebView2', 'chưa thấy WebView2 Runtime trong registry',
    'tải «Evergreen Bootstrapper» từ https://developer.microsoft.com/microsoft-edge/webview2/ và chạy');
}

// ── 6. Python trong dải ──────────────────────────────────────────────────────────────────
// Trả về lệnh python hệ thống tìm được (mảng [cmd, ...args]) để mục bootstrap dùng lại —
// hai mục mà dò python hai kiểu khác nhau là kiểu bug "check bảo có, bootstrap bảo không".
function checkPython() {
  const candidates = IS_WIN
    ? [['py', '-3'], ['python'], ['python3']]
    : [['python3'], ['python']];
  let found = null; // { cmd, version: [major, minor, patch] }
  for (const cand of candidates) {
    const r = run(cand[0], [...cand.slice(1), '--version']);
    const m = r.ok ? r.out.match(/Python (\d+)\.(\d+)\.(\d+)/) : null;
    if (m) { found = { cmd: cand, version: [Number(m[1]), Number(m[2]), Number(m[3])] }; break; }
  }
  const rangeTxt = `${PY_MIN.join('.')}–${PY_MAX.join('.')}`;
  if (!found) {
    hong(`Python trong dải ${rangeTxt}`, 'không gọi được python nào',
      `cài Python 3.12 từ https://www.python.org/downloads/ — NHỚ TICK «Add python.exe to PATH»`);
    return null;
  }
  const [ma, mi] = found.version;
  const vTxt = found.version.join('.');
  const inRange = (ma > PY_MIN[0] || (ma === PY_MIN[0] && mi >= PY_MIN[1]))
    && (ma < PY_MAX[0] || (ma === PY_MAX[0] && mi <= PY_MAX[1]));
  if (IS_WIN) {
    // Trên Windows dải là LUẬT: ngoài dải thì pip chọn wheel khác máy Mac (hoặc không có
    // wheel nào), và bootstrap sẽ hỏng ở chỗ khó chẩn đoán hơn nhiều so với một dòng ở đây.
    if (inRange) dat(`Python trong dải ${rangeTxt}`, `Python ${vTxt} (${found.cmd.join(' ')})`);
    else hong(`Python trong dải ${rangeTxt}`, `đang là Python ${vTxt}`,
      `cài Python 3.12 từ https://www.python.org/downloads/ — NHỚ TICK «Add python.exe to PATH»`);
  } else {
    // Trên macOS KHÔNG ép dải: python HỆ của máy Mac là chuẩn đo hiện hành — báo hỏng nó là bắt
    // sửa một thứ đang chạy đúng. Dải chỉ ràng máy Windows, nơi venv còn chưa tồn tại.
    //
    // This item checks the SYSTEM `python3` (see `candidates` above), not the venv; the venv is
    // covered by item 7 (`bootstrap.py --check`) and items 9-11 (model loading with the venv
    // Python). The Mac `engine/.venv` is Python 3.12, inside the 3.11–3.13 range, so the two
    // machines do not run different Python ranges on purpose. Windows setup: `docs/BO-CAI-WINDOWS.md`.
    dat(`Python trong dải ${rangeTxt}`,
      `Python ${vTxt} (${found.cmd.join(' ')})${inRange ? '' : ' — ngoài dải nhưng là chuẩn đo macOS; dải chỉ ràng máy Windows'}`);
  }
  return found.cmd;
}

// ── 7. engine/bootstrap.py --check ───────────────────────────────────────────────────────
// bootstrap --check là tầng khám THỨ HAI, phía trong venv: 8 thư viện, 7 model, đọc/ghi ảnh
// đường dẫn có dấu, đuôi đường dẫn dài nhất của repo. Script này không lặp lại các phép đó —
// nó gọi thẳng, vì hai bản kiểm tra trôi khỏi nhau là kiểu bug tệ nhất của khám máy.
let bootstrapOutput = ''; // giữ nguyên văn cho báo cáo — dòng [X] nào cũng là manh mối
function checkBootstrap(pyCmd) {
  if (!pyCmd) {
    hong('engine/bootstrap.py --check', 'chưa có Python để chạy (xem mục Python)',
      'cài Python trước, rồi chạy lại script này');
    return;
  }
  const r = run(pyCmd[0], [...pyCmd.slice(1), path.join(ENGINE, 'bootstrap.py'), '--check'],
    { timeout: 10 * 60_000 });
  bootstrapOutput = r.out;
  if (r.ok) {
    dat('engine/bootstrap.py --check', 'Môi trường sẵn sàng.');
  } else {
    const xLines = (r.out.match(/^\[X\].*$/gm) || []);
    hong('engine/bootstrap.py --check',
      xLines.length ? `${xLines.length} dòng [X] — dòng đầu: ${xLines[0]}` : `exit ${r.status}`,
      'chạy: python engine/bootstrap.py  (dựng venv + cài thư viện + tải model), rồi đọc từng dòng [X] trong windows-check-report.txt');
  }
}

// ── 8. Ghi + đọc lại file ở đường dẫn có dấu tiếng Việt ─────────────────────────────────
// The «C:\Users\Đại Ca\…» case is where Windows breaks most often. Checked in Node because the
// frontend and dev scripts also go through Node's fs, not only Python. Names are compared after
// normalize('NFC'): macOS often returns NFD names, and a different form is not a different name.
function checkVietPath() {
  const dir = path.join(os.tmpdir(), `retouch-check-${process.pid}`,
    'Thư mục có dấu tiếng Việt — kiểm tra', 'ảnh thử');
  const fname = 'bức ảnh chân dung số 1 — thử ghi đọc.txt';
  const payload = 'Đại ca kiểm tra đường dẫn có dấu tiếng Việt: ăn ắng ầu ế ộ ừ đ — 100%';
  try {
    fs.mkdirSync(dir, { recursive: true });
    const fpath = path.join(dir, fname);
    fs.writeFileSync(fpath, payload, 'utf8');
    const names = fs.readdirSync(dir);
    const seen = names.some((n) => n.normalize('NFC') === fname.normalize('NFC'));
    const back = fs.readFileSync(fpath, 'utf8');
    if (seen && back === payload) dat('Ghi + đọc file đường dẫn có dấu tiếng Việt', dir);
    else hong('Ghi + đọc file đường dẫn có dấu tiếng Việt',
      seen ? 'nội dung đọc lại KHÁC nội dung đã ghi' : 'ghi xong mà readdir không thấy đúng tên',
      'gửi windows-check-report.txt đi — đây là lỗi hệ thống file/locale, không tự sửa một dòng được');
  } catch (e) {
    hong('Ghi + đọc file đường dẫn có dấu tiếng Việt', String(e.message || e).slice(0, 160),
      'gửi windows-check-report.txt đi — đây là lỗi hệ thống file/locale, không tự sửa một dòng được');
  } finally {
    fs.rmSync(path.join(os.tmpdir(), `retouch-check-${process.pid}`), { recursive: true, force: true });
  }
}

// ── 9-11. Nạp THẬT ba model bằng python của venv ─────────────────────────────────────────
// "Real" means building the detector/segmenter/session, not counting file bytes. All three load
// from BYTES (model_asset_buffer / InferenceSession(bytes)), which shields an install folder with
// Vietnamese accents in its path; these items prove that shield works on THIS machine. A failed
// import or a broken model only shows when actually loaded, and inside the app it shows in the
// worst form: no face is detected and no error line appears.
function checkModels() {
  const venvPy = path.join(ENGINE, '.venv', IS_WIN ? 'Scripts\\python.exe' : 'bin/python');
  const items = [
    ['Nạp thật model landmarks (face_landmarker.task)', 'LANDMARKS',
      'chạy: python engine/bootstrap.py --model-only'],
    ['Nạp thật model segment (selfie_multiclass_256x256.tflite)', 'SEGMENT',
      'chạy: python engine/bootstrap.py --model-only'],
    ['Nạp thật model faceparse (segformer-fp-1024.onnx)', 'FACEPARSE',
      'model TỰ DỰNG, không tải được — chép engine/models/segformer-fp-1024.onnx từ máy Mac sang, hoặc chạy engine/bench/convert_easyportrait.py'],
  ];
  if (!fs.existsSync(venvPy)) {
    for (const [name] of items) {
      hong(name, `chưa có venv (${venvPy})`, 'chạy: python engine/bootstrap.py  rồi chạy lại script này');
    }
    return;
  }
  // Một lần gọi cho cả ba: import mediapipe mất vài giây, ba lần gọi là ba lần trả giá đó.
  const code = [
    'import sys',
    `sys.path.insert(0, ${JSON.stringify(ENGINE)})`,
    'def go(tag, fn, model):',
    '    try:',
    '        obj = fn()',
    '        if obj is None:',
    // segmenter/faceparse nuốt lỗi bên trong (cờ _load_failed) — tự soi lại file để câu
    // báo chỉ đúng hướng: thiếu file hay nạp trượt là hai đường sửa khác nhau.
    "            print(tag + ('_FAIL thieu file model' if not model.exists() else '_FAIL nap truot (xem stderr)'))",
    '        else:',
    "            print(tag + '_OK')",
    '    except Exception as e:',
    "        print(tag + '_FAIL ' + type(e).__name__ + ': ' + str(e)[:150].replace(chr(10), ' '))",
    'from retouch import landmarks, segment, faceparse',
    "go('LANDMARKS', landmarks._get_detector, landmarks.MODEL)",
    "go('SEGMENT', segment._get_segmenter, segment.MODEL)",
    "go('FACEPARSE', faceparse._get_session, faceparse.MODEL)",
  ].join('\n');
  const r = run(venvPy, ['-c', code], { timeout: 5 * 60_000 });
  for (const [name, tag, fix] of items) {
    const m = r.stdout.match(new RegExp(`^${tag}_(OK|FAIL.*)$`, 'm'));
    if (m && m[1] === 'OK') dat(name, 'nạp bằng bytes, dựng phiên thành công');
    else hong(name, m ? m[1].replace(/^FAIL\s*/, '') : `venv python không chạy tới nơi (exit ${r.status})`, fix);
  }
}

// ── 12. Độ dài đường dẫn xuất ────────────────────────────────────────────────────────────
// pipeline.py trần tên file xuất ở 180 ký tự / 240 byte (`_ten_an_toan`, V10). Mục này ghi
// THẬT một file mang đúng cái tên xấu nhất app có thể sinh, trong một cây thư mục studio có
// dấu tiếng Việt — rồi nói thẳng phần thư mục trên Windows còn được phép dài bao nhiêu.
// Không đo suông: một hệ file từ chối tên này sẽ từ chối cả file xuất thật của khách.
function checkExportPath() {
  const NAME_CAP = 180; // khớp _TEN_TOI_DA_KYTU trong engine/retouch/pipeline.py
  const suffix = '_retouched.jpg';
  let stem = 'Ảnh cưới khách Đại Ca bản hoàn thiện ';
  while ((stem + suffix).length < NAME_CAP) stem += 'x';
  const worst = stem.slice(0, NAME_CAP - suffix.length) + suffix; // đúng 180 ký tự
  const tree = path.join(os.tmpdir(), `retouch-check-${process.pid}-xuat`,
    'Studio Ảnh Xưa', '2026', 'Tháng Tám', 'Khách Đại Ca', 'retouched');
  // 260 − (len("retouched") + 1 + 180) − 1 dấu phân cách = phần còn lại cho thư mục ảnh gốc
  const room = 260 - ('retouched'.length + 1 + NAME_CAP) - 1;
  try {
    fs.mkdirSync(tree, { recursive: true });
    const fpath = path.join(tree, worst);
    fs.writeFileSync(fpath, 'kiểm độ dài tên xuất', 'utf8');
    const ok = fs.readFileSync(fpath, 'utf8').length > 0;
    if (ok) dat('Độ dài đường dẫn xuất',
      `tên trần ${NAME_CAP} ký tự ghi/đọc được — trên Windows, thư mục chứa ảnh gốc phải ngắn hơn ${room} ký tự (C:\\Retouch\\Khach = 16, thoải mái)`);
    else hong('Độ dài đường dẫn xuất', 'ghi được nhưng đọc lại rỗng',
      'gửi windows-check-report.txt đi kèm tên thư mục ảnh đang dùng');
  } catch (e) {
    hong('Độ dài đường dẫn xuất', String(e.message || e).slice(0, 160),
      `để thư mục ảnh ngắn hơn ${room} ký tự (kiểu C:\\Retouch\\Khach), hoặc bật long-path (mục dưới)`);
  } finally {
    fs.rmSync(path.join(os.tmpdir(), `retouch-check-${process.pid}-xuat`), { recursive: true, force: true });
  }
}

// ── 13. Long-path của Windows ────────────────────────────────────────────────────────────
// Trần tên 180 ký tự đã chừa chỗ, nhưng khách để ảnh trong OneDrive công ty (tiền tố 60+ ký
// tự) là vẫn chạm 260. Bật long-path là một dòng PowerShell + một lần khởi động lại — rẻ hơn
// nhiều so với lần đầu tiên một mẻ export chết giữa chừng vì một cái tên dài.
function checkLongPath() {
  if (!IS_WIN) { boqua('Long-path của Windows'); return; }
  const r = run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', '/v', 'LongPathsEnabled']);
  const m = r.ok ? r.stdout.match(/LongPathsEnabled\s+REG_DWORD\s+0x(\d+)/) : null;
  if (m && Number.parseInt(m[1], 16) === 1) dat('Long-path của Windows', 'LongPathsEnabled = 1');
  else hong('Long-path của Windows', m ? 'LongPathsEnabled = 0' : 'chưa có khoá LongPathsEnabled',
    'mở PowerShell (Run as Administrator), dán: New-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force  — rồi khởi động lại máy');
}

// ── chạy tất cả, in, ghi báo cáo ─────────────────────────────────────────────────────────
function main() {
  const stamp = new Date().toLocaleString('vi-VN');
  const head = `KHÁM MÁY TRƯỚC KHI DỰNG — Retouch Engine (V8)\n`
    + `máy: ${process.platform} ${os.release()} (${os.arch()}) · node ${process.version} · ${stamp}\n`
    + `repo: ${ROOT}\n`;
  console.log(head);

  checkNode();
  checkRust();
  checkMsvc();
  checkBuildTools();
  checkWebView2();
  const pyCmd = checkPython();
  checkBootstrap(pyCmd);
  checkVietPath();
  checkModels();
  checkExportPath();
  checkLongPath();

  const lines = [];
  const pad = { 'ĐẠT': '[ĐẠT]   ', 'HỎNG': '[HỎNG]  ', 'BỎ QUA': '[BỎ QUA]' };
  results.forEach((r, i) => {
    const no = String(i + 1).padStart(2, ' ');
    lines.push(`${pad[r.status]} ${no}. ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
    if (r.status === 'HỎNG' && r.fix) lines.push(`            → sửa: ${r.fix}`);
  });
  const nDat = results.filter((r) => r.status === 'ĐẠT').length;
  const nHong = results.filter((r) => r.status === 'HỎNG').length;
  const nSkip = results.filter((r) => r.status === 'BỎ QUA').length;
  const verdict = nHong === 0
    ? `Máy SẴN SÀNG để dựng (${nDat} ĐẠT · ${nSkip} BỎ QUA).`
    : `CHƯA DỰNG VỘI — còn ${nHong} mục HỎNG. Sửa theo từng dòng «sửa:» rồi chạy lại. (V12: đừng dựng gì cho tới khi nó sạch.)`;
  lines.push('', `${results.length} mục: ${nDat} ĐẠT · ${nHong} HỎNG · ${nSkip} BỎ QUA`, verdict);
  console.log(lines.join('\n'));

  // Báo cáo để GỬI ĐI khi hỏng — kèm nguyên văn bootstrap --check, vì dòng [X] trong đó
  // thường là manh mối duy nhất. Ghi đè mỗi lần chạy: báo cáo cũ của một máy đã đổi cấu
  // hình chỉ gây nhiễu.
  try {
    fs.writeFileSync(REPORT,
      head + '\n' + lines.join('\n')
      + '\n\n──── nguyên văn engine/bootstrap.py --check ────\n'
      + (bootstrapOutput || '(chưa chạy được — xem mục Python)') + '\n',
      'utf8');
    console.log(`\nBáo cáo: ${REPORT}`);
  } catch (e) {
    console.log(`\nKhông ghi được báo cáo (${e.message}) — kết quả vẫn ở trên màn hình.`);
  }

  process.exit(nHong > 0 ? 1 : 0);
}

main();
