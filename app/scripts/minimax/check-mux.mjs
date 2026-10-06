#!/usr/bin/env node
/**
 * GATE `check:minimax:mux` — ĐƯỜNG GHI MP4 CUỐI CÙNG CÓ SỐNG KHÔNG.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CA SINH RA GATE NÀY (28/08). Đại ca render 1344×768 · 124 frame · Draft trên bản cài
 * `SKY Engine 3.3.dmg`. Chạy 1189,5 giây, tới 100%, rồi:
 *
 *     1189.38  progress {"phase":"FFmpeg","completed":0,"total":124}
 *     1189.39  stderr   Unrecognized option 'preset'.
 *     1189.39  stderr   Error splitting the argument list: Option not found
 *     1189.50  error    H3_GENERATE_FAILED "cannot stream generated A/V to FFmpeg: Broken pipe"
 *
 * h3-metal đóng cứng `-c:v libx264 -preset fast -crf 18` (h3_ffmpeg.c:675), còn ffmpeg SKY
 * đóng gói hồi ấy KHÔNG có libx264 (cố ý: libx264 là GPL, bản sidecar dừng ở `--enable-version3`;
 * từ 31/08 sidecar là bản GPL v3 CÓ libx264 — `app/src-tauri/binaries/README.md`).
 * Nghĩa là **mọi** lượt generate trên bản cài đều chết ở giây cuối, tất định, và người dùng
 * trả hai mươi phút để biết điều đó.
 *
 * VÌ SAO GATE CŨ KHÔNG BẮT ĐƯỢC — và đây mới là bài học đắt nhất. `check:minimax:gen-that` có
 * dòng `const ffmpeg = process.env.H3_FFMPEG ?? 'ffmpeg'`: nó thử engine bằng **ffmpeg trên
 * PATH** (Homebrew, CÓ libx264) chứ không bằng sidecar mà bản cài thật sự chở theo. Gate xanh
 * rực trong khi bản giao cho người dùng hỏng 100%. Một phép thử đi ĐƯỜNG KHÁC với production
 * không phải một phép thử yếu — nó là một phép thử SAI.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GATE NÀY ĐO ĐÚNG BA ĐIỀU, tất cả trên BINARY ĐÃ ĐÓNG GÓI:
 *   1. argv của h3 (chép trong `MUX_ARGV_H3` bên Rust) khớp từng chữ với h3_ffmpeg.c ở pin.
 *   2. Cửa shim của bridge ghi được MP4 h264+aac từ đúng argv ấy, qua đúng sidecar ấy.
 *   3. Shim là THỨ LOAD-BEARING: sidecar gọi TRỰC TIẾP với argv ấy phải HỎNG khi thiếu libx264
 *      (đây chính là ca của Đại ca, đóng đinh lại), và shim phải KHÔNG viết lại gì khi có libx264.
 *
 * ĐỎ ĐƯỢC: bỏ `ffmpeg_shim.o` khỏi Makefile, hoặc đổi `SKY_H3_VENC_THAY_THE` thành một encoder
 * không tồn tại, hoặc đổi một token trong `MUX_ARGV_H3` — mỗi cái làm đỏ một phép khác nhau.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boQuaCaGate } from '../hop-dong-bo-qua.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BRIDGE = join(APP, 'src-tauri', 'binaries', 'sky-h3-bridge-aarch64-apple-darwin');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const RUST = join(APP, 'src-tauri', 'src', 'minimax.rs');
const H3_SRC = join(homedir(), 'Library', 'Caches', 'SKYEngine', 'h3-metal', 'src', 'h3_ffmpeg.c');

for (const [duong, vi] of [[BRIDGE, 'sky-h3-bridge (chạy `bash app/dong-goi-h3.sh` rồi `make` trong native/h3-bridge)'],
                           [FFMPEG, 'sidecar ffmpeg']]) {
  if (!existsSync(duong)) boQuaCaGate(`check:minimax:mux — thiếu ${vi}: ${duong}`);
}

let loi = 0;
const pass = (x) => console.log(`✓ ${x}`);
const fail = (x) => { console.error(`✗ ${x}`); loi += 1; };
const soat = (dieu_kien, nhan) => (dieu_kien ? pass(nhan) : fail(nhan));

/* ── 1 · argv của h3, ba nơi một chữ ────────────────────────────────────────────────────── */
const rust = readFileSync(RUST, 'utf8');
const bang = rust.match(/const MUX_ARGV_H3: &\[&str\] = &\[([\s\S]*?)\];/);
if (!bang) {
  fail('minimax.rs không còn bảng MUX_ARGV_H3 — tiền kiểm mux mất nguồn sự thật');
} else {
  const tokens = [...bang[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const can = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac'];
  soat(can.every((t) => tokens.includes(t)), 'MUX_ARGV_H3 mang đủ cờ codec h3 dùng');
  if (existsSync(H3_SRC)) {
    const c = readFileSync(H3_SRC, 'utf8');
    // Đúng dòng h3 ghép argv mux A/V — nếu upstream đổi ở pin mới, phép này đỏ trước khi
    // người dùng phải phát hiện bằng một lượt render hỏng.
    soat(c.includes('"-c:v", "libx264", "-preset", "fast", "-crf", "18"'),
         'h3_ffmpeg.c ở pin vẫn đóng cứng libx264/-preset fast/-crf 18');
  } else {
    console.log('  (bỏ qua đối chiếu h3_ffmpeg.c — chưa có cache Plan 02)');
  }
}

/* ── Vật tư thử: 1 khung 64×64 + 0,1 s im lặng, đúng khuôn h3 bơm vào ffmpeg ─────────────── */
const san = join(tmpdir(), `sky-mux-gate-${process.pid}`);
rmSync(san, { recursive: true, force: true });
mkdirSync(san, { recursive: true });
const V = join(san, 'v.raw'), A = join(san, 'a.raw');
writeFileSync(V, Buffer.alloc(64 * 64 * 3));
writeFileSync(A, Buffer.alloc(3200 * 2 * 4));

/** argv h3 dùng, chỉ đổi hai input từ `pipe:` sang file (codec giữ NGUYÊN — đó là phần đo). */
const argvH3 = (ra) => ['-y', '-loglevel', 'error',
  '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', '64x64', '-framerate', '24', '-i', V,
  '-f', 'f32le', '-ar', '32000', '-ac', '2', '-i', A,
  '-map', '0:v:0', '-map', '1:a:0',
  '-c:v', 'libx264', '-preset', 'fast', '-crf', '18',
  '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', ra];

const chay = (bin, args, env) => spawnSync(bin, args, { env: { ...process.env, ...env }, encoding: 'utf8' });

/* ── 2 · sidecar có libx264 không (câu hỏi quyết định mọi thứ) ────────────────────────────── */
const encoders = chay(FFMPEG, ['-hide_banner', '-encoders'], {}).stdout ?? '';
const coX264 = encoders.includes(' libx264 ');
console.log(`  sidecar ffmpeg ${coX264 ? 'CÓ' : 'KHÔNG có'} libx264`);

/* ── 3 · CA CỦA ĐẠI CA, đóng đinh: gọi thẳng sidecar bằng argv h3 ─────────────────────────── */
const thang = chay(FFMPEG, argvH3(join(san, 'thang.mp4')), {});
if (coX264) {
  soat(thang.status === 0, 'sidecar có libx264 nên argv h3 chạy thẳng được');
} else {
  soat(thang.status !== 0 && /preset/i.test(thang.stderr ?? ''),
       'sidecar THIẾU libx264 ⇒ argv h3 gọi thẳng CHẾT vì -preset (ca của Đại ca)');
}

/* ── 4 · Cửa shim của bridge ghi được MP4 thật ────────────────────────────────────────────── */
const raShim = join(san, 'shim.mp4');
const shim = chay(BRIDGE, argvH3(raShim), {
  SKY_H3_FFMPEG_REAL: FFMPEG,
  SKY_H3_FFMPEG_X264: coX264 ? '1' : '0',
});
soat(shim.status === 0, 'bridge ở cửa shim thoát 0 với argv h3');
soat(existsSync(raShim) && statSync(raShim).size > 0, 'cửa shim đẻ ra file MP4 không rỗng');
if (existsSync(raShim)) {
  const mo = chay(FFMPEG, ['-hide_banner', '-i', raShim], {});
  const van = `${mo.stdout ?? ''}${mo.stderr ?? ''}`;
  soat(/Video: h264/.test(van), 'MP4 ra có luồng video h264 (mở được ở QuickTime/WebView)');
  soat(/Audio: aac/.test(van), 'MP4 ra có luồng tiếng aac — H3 sinh cả hình lẫn tiếng');
}

/* ── 5 · Shim KHÔNG tự ý viết lại khi ffmpeg thật có libx264 ──────────────────────────────── */
const raGiu = join(san, 'giu.mp4');
const giu = chay(BRIDGE, argvH3(raGiu), { SKY_H3_FFMPEG_REAL: FFMPEG, SKY_H3_FFMPEG_X264: '1' });
if (coX264) {
  soat(giu.status === 0, 'X264=1 + sidecar có x264 ⇒ argv đi thẳng, vẫn ra file');
} else {
  // Nói dối shim rằng có libx264 phải cho ra ĐÚNG cái chết cũ — chứng minh nhánh «giữ nguyên»
  // thật sự giữ nguyên chứ không âm thầm viết lại mọi lúc.
  soat(giu.status !== 0, 'X264=1 (khai gian) ⇒ shim KHÔNG viết lại, argv chết y như cũ');
}

/* ── 6 · Không có SKY_H3_FFMPEG_REAL thì bridge KHÔNG bao giờ là ffmpeg ───────────────────── */
const khong = chay(BRIDGE, ['-y', 'khong-phai-ffmpeg.mp4'], { SKY_H3_FFMPEG_REAL: '' });
soat(!existsSync(join(process.cwd(), 'khong-phai-ffmpeg.mp4')),
     'thiếu SKY_H3_FFMPEG_REAL ⇒ cửa shim đóng, bridge không đụng file nào');
void khong;

rmSync(san, { recursive: true, force: true });
if (loi) {
  console.error(`✗ check:minimax:mux — ${loi} phép đỏ`);
  process.exit(1);
}
console.log('PASS check:minimax:mux');
