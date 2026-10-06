#!/usr/bin/env node
/**
 * GATE `check:minimax:gen-that` — SINH VIDEO THẬT ĐỦ BỐN MODE rồi TỰ SOI FILE RA.
 *
 * EXEMPT from check:tatca (see MIEN_TRU in check-tatca.mjs): needs 268 GB of weights on disk + minutes
 * of GPU. It GENERATES REAL VIDEO — agents never run it on their own (WS-MINIMAX.md §4).
 *
 * Thay thế verify-generate-that.mjs (chỉ T2V, chỉ in ra cho người đọc): bài này chạy CẢ BỐN
 * mode qua MỘT bridge sống — đúng đường production, vì app giữ bridge qua nhiều request — và
 * tự kết luận PASS/FAIL bằng ffprobe + giải khung, không cần mắt người đọc log.
 *
 * THE PRODUCTION PATH: spawn `sky-h3-bridge` with CWD = the h3 build cache (h3 opens h3_shaders.metal by a
 * RELATIVE path) and speak JSONL v1 — exactly as Rust does. Never call the `h3` CLI directly.
 *
 * ── modelRoot LÀ THƯ MỤC CHA, KHÔNG PHẢI THƯ MỤC GÓI (đo thật 28/08) ───────────────────────
 * probe `<root>/FL2VA` và `<root>/Ref2VA` đều trả MODEL_LAYOUT_INVALID; CHỈ `<root>` load được
 * (modelBytes 210.296.862.372 = cả hai gói). h3 tự chọn gói theo có/không references. Ai đó
 * «sửa cho gọn» bằng cách nối tên gói vào modelRoot là hỏng toàn bộ — phép 0 dưới đây đóng đinh.
 *
 * ── PRESET NHANH NHẤT HỢP LỆ (để gate chạy vài phút chứ không vài giờ) ─────────────────────
 * 512×288: hai cạnh bội 32, tích dưới trần 768×1344.
 * 22 frame: khuôn temporal 5+17n (timing.ts) VÀ là mốc nhỏ nhất chạy được — upstream đòi trọn
 *   một chunk decoder 22 frame, 5 frame tuy đúng khuôn vẫn bị từ chối (đo thật 28/08).
 * 6 steps · reuse 2 · layers 45 = the «fast» preset level.
 */
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boQuaCaGate } from '../hop-dong-bo-qua.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN = join(APP, 'src-tauri', 'binaries', 'sky-h3-bridge-aarch64-apple-darwin');
const CACHE = join(homedir(), 'Library', 'Caches', 'SKYEngine', 'h3-metal', 'src');
/* Kho model — CHÉP ĐÚNG `paths::kho_mac_dinh`: kho chung của máy trước, kho cũ trong home sau.
 * Bản trước chỉ biết kho cũ, nên trên máy đã dời model sang `/Users/Shared/AI_LIBRARY` gate này
 * lặng lẽ «bỏ qua» — một gate bỏ qua trông y hệt một gate đạt trong log của check:tatca. */
const KHO_CHUNG = join('/Users/Shared/AI_LIBRARY/SKY_Engine', 'MiniMax-H3');
const KHO_CU = join(homedir(), 'Library', 'Application Support', 'SKY Engine', 'Models', 'MiniMax-H3');
const MODEL_ROOT = process.argv[2]
  ?? (existsSync(join(KHO_CHUNG, 'FL2VA')) ? KHO_CHUNG : KHO_CU);

/* Vắng vật tư thì BỎ QUA chứ không báo đỏ oan — gate này chỉ có nghĩa trên máy đã tải model. */
for (const [duong, vi] of [[BIN, 'bridge (chạy `bash app/dong-goi-h3.sh`)'],
                           [join(CACHE, 'h3_shaders.metal'), 'cache Plan 02'],
                           [join(MODEL_ROOT, 'FL2VA'), 'gói FL2VA'],
                           [join(MODEL_ROOT, 'Ref2VA'), 'gói Ref2VA']]) {
  if (!existsSync(duong)) boQuaCaGate(`check:minimax:gen-that — thiếu ${vi}: ${duong}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * BUG CỦA CHÍNH GATE NÀY, SỬA 28/08 (mũi H3) — «gate xanh mà bản cài hỏng 100%».
 *
 * Bản trước viết `const ffmpeg = process.env.H3_FFMPEG ?? 'ffmpeg'` và spawn bridge với
 * `env` MẶC ĐỊNH. Nghĩa là h3 trong gate dùng **ffmpeg trên PATH** — trên máy dựng bản là
 * Homebrew, CÓ libx264 — trong khi bản `.dmg` giao cho Đại ca chở theo sidecar KHÔNG có
 * libx264. Gate xanh rực bốn mode; bản cài chết 100% ở giây cuối của MỌI lượt render
 * («Unrecognized option 'preset'» → Broken pipe → Nothing was saved, sau 19 phút).
 *
 * LUẬT RÚT RA: gate engine phải chạy với ĐÚNG BỘ VẬT TƯ mà bản cài chở theo — sidecar, không
 * phải PATH — và với ĐÚNG bộ env mà `minimax.rs::cau_hinh_bridge` dựng, kể cả cửa shim.
 * Máy chưa có sidecar thì BỎ QUA, chứ không lặng lẽ mượn Homebrew rồi báo xanh.
 * Phép nhanh cho riêng đường mux sống ở `check:minimax:mux` (chạy được không cần model).
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
const SIDECAR = (ten) => join(APP, 'src-tauri', 'binaries', `${ten}-aarch64-apple-darwin`);
if (!existsSync(SIDECAR('ffmpeg'))) boQuaCaGate(`check:minimax:gen-that — thiếu sidecar ffmpeg: ${SIDECAR('ffmpeg')}`);
const ffmpeg = SIDECAR('ffmpeg');
const ffprobe = SIDECAR('ffprobe');
/** env của bridge — CHÉP ĐÚNG `cau_hinh_bridge`: H3_FFMPEG trỏ vào chính bridge (cửa shim). */
const coX264 = (spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '')
  .includes(' libx264 ');
const ENV_BRIDGE = {
  ...process.env,
  H3_FFMPEG: BIN,
  SKY_H3_FFMPEG_REAL: ffmpeg,
  SKY_H3_FFMPEG_X264: coX264 ? '1' : '0',
  H3_FFPROBE: ffprobe,
};
const san = mkdtempSync(join(tmpdir(), 'sky-gen-that-'));
const ANH = join(san, 'anh'); const OUT = join(san, 'out');
mkdirSync(ANH); mkdirSync(OUT);

let loi = 0; let phep = 0;
const fail = (x) => { console.error(`✗ ${x}`); loi += 1; phep += 1; };
const pass = (x) => { console.log(`PASS ${x}`); phep += 1; };

/* Ảnh thử sinh TẠI CHỖ bằng ffmpeg — không cam kết fixture nhị phân vào kho. Bốn tấm khác
 * hẳn nhau về màu nền lẫn hình khối, để phân biệt được tấm nào chui vào video ra. */
const veAnh = (ten, nen, hop) =>
  execFileSync(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=${nen}:s=512x288`,
    '-vf', hop, '-frames:v', '1', join(ANH, ten)]);
veAnh('first.png', '0x101820', 'drawbox=x=40:y=110:w=70:h=70:color=0xffffff@1:t=fill');
veAnh('last.png', '0x101820', 'drawbox=x=400:y=110:w=70:h=70:color=0xffffff@1:t=fill');
veAnh('refA.png', '0x1b3a6b', 'drawbox=x=60:y=44:w=200:h=200:color=0xd94f2b@1:t=fill,drawbox=x=320:y=100:w=120:h=90:color=0xffffff@1:t=fill');
veAnh('refB.png', '0x2f6b34', 'drawbox=x=200:y=60:w=170:h=170:color=0xf2c744@1:t=fill,drawbox=x=30:y=30:w=60:h=228:color=0x8b2fb0@1:t=fill');

const KHO = { width: 512, height: 288, frames: 22, steps: 6 };
const P = (extra) => ({
  ...KHO, seed: 42, firstFrame: null, lastFrame: null, references: [],
  denoiseReuse: 2, ditLayers: 45, coreReuse: 1,
  tokenReduction: false, ssdStreaming: false, previewDenoise: false, ...extra,
});
const CA = [
  { id: 't2v', nhan: 'T2V — chỉ prompt', prompt: 'A red fox walking through fresh snow, golden hour, cinematic', extra: {} },
  { id: 'f2v', nhan: 'F2V — một khung đầu', prompt: 'The white square drifts slowly to the right across the dark room', extra: { firstFrame: join(ANH, 'first.png') } },
  { id: 'f2vlast', nhan: 'F2V — khung đầu + khung cuối', prompt: 'The white square glides from left to right, steady camera', extra: { firstFrame: join(ANH, 'first.png'), lastFrame: join(ANH, 'last.png') } },
  { id: 'ref2va', nhan: 'Ref2VA — hai ảnh có THỨ TỰ', prompt: 'The two objects appear together, slow cinematic dolly-in', extra: { references: [{ kind: 'image', path: join(ANH, 'refA.png') }, { kind: 'image', path: join(ANH, 'refB.png') }] } },
];

/* ── Bridge ────────────────────────────────────────────────────────────────────────────────── */
const child = spawn(BIN, [], { cwd: CACHE, env: ENV_BRIDGE, stdio: ['pipe', 'pipe', 'inherit'] });
const gui = (o) => child.stdin.write(JSON.stringify(o) + '\n');
let dem = ''; let nghe = null;
child.stdout.on('data', (d) => {
  dem += d.toString('utf8');
  let i;
  while ((i = dem.indexOf('\n')) >= 0) {
    const dong = dem.slice(0, i).trim(); dem = dem.slice(i + 1);
    if (!dong) continue;
    let ev; try { ev = JSON.parse(dong); } catch { continue; }
    if (nghe) nghe(ev);
  }
});
const doi = (dk, giay) => new Promise((res, rej) => {
  const hen = setTimeout(() => { nghe = null; rej(new Error(`đợi quá ${giay}s`)); }, giay * 1000);
  nghe = (ev) => { if (dk(ev)) { clearTimeout(hen); nghe = null; res(ev); } };
});

/** YAVG từng khung, giải THẬT qua signalstats — phép duy nhất bắt được «ra file mà đen thui». */
function doSang(path) {
  const ra = execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-vf',
    'signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  return [...ra.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
}

const bang = [];
try {
  await doi((ev) => ev.type === 'ready', 60);

  /* Phép 0 — đóng đinh «modelRoot là thư mục CHA»: gói con PHẢI bị từ chối. */
  gui({ v: 1, id: 'pc', cmd: 'probe', modelRoot: MODEL_ROOT });
  const pc = await doi((e) => e.requestId === 'pc', 180);
  gui({ v: 1, id: 'pg', cmd: 'probe', modelRoot: join(MODEL_ROOT, 'FL2VA') });
  const pg = await doi((e) => e.requestId === 'pg', 180);
  if (pc.type === 'status' && pg.type === 'error')
    pass(`GEN_MODELROOT_LA_THU_MUC_CHA — cha load được (${pc.device}, ${pc.modelBytes} byte), gói con trả ${pg.code}`);
  else
    fail(`modelRoot: cha trả ${pc.type}, gói con trả ${pg.type} — trông đợi status + error`);

  for (const ca of CA) {
    const out = join(OUT, `${ca.id}.mp4`);
    const p = P(ca.extra);
    const bd = Date.now();
    gui({ v: 1, id: ca.id, cmd: 'generate', modelRoot: MODEL_ROOT, prompt: ca.prompt,
          outputPath: out, previewDir: null, cache: true, params: p });
    let kq;
    try { kq = await doi((e) => ['done', 'error', 'cancelled'].includes(e.type) && e.requestId === ca.id, 1800); }
    catch (e) { kq = { type: 'error', message: e.message }; }
    const giay = (Date.now() - bd) / 1000;

    if (kq.type !== 'done') { fail(`${ca.id} (${ca.nhan}) kết thúc ${kq.type}: ${JSON.stringify(kq).slice(0, 200)}`); continue; }
    if (!existsSync(out)) { fail(`${ca.id} báo done mà KHÔNG có file ${out}`); continue; }

    const j = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_format', '-show_streams',
      '-count_frames', '-of', 'json', out], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
    const v = j.streams.find((s) => s.codec_type === 'video');
    const a = j.streams.find((s) => s.codec_type === 'audio');
    const y = doSang(out);
    const soKhung = Number(v?.nb_read_frames ?? 0);
    const yMax = Math.max(...y);
    const xau = [];
    if (!v) xau.push('không có luồng video');
    else {
      if (v.width !== KHO.width || v.height !== KHO.height) xau.push(`khổ ${v.width}×${v.height} ≠ ${KHO.width}×${KHO.height}`);
      if (soKhung !== KHO.frames) xau.push(`${soKhung} khung ≠ ${KHO.frames}`);
      if (v.r_frame_rate !== '24/1') xau.push(`fps ${v.r_frame_rate} ≠ 24/1`);
    }
    if (!a) xau.push('KHÔNG có luồng audio (H3 là mô hình video+audio)');
    if (y.length !== KHO.frames) xau.push(`giải được ${y.length} khung ≠ ${KHO.frames}`);
    if (yMax < 3) xau.push(`ĐEN TOÀN BỘ — YAVG cao nhất chỉ ${yMax.toFixed(2)}`);

    const d = { id: ca.id, nhan: ca.nhan, giay: +giay.toFixed(1), kb: Math.round(statSync(out).size / 1e3),
                khung: soKhung, fps: v?.r_frame_rate, audio: a ? `${a.codec_name}/${a.sample_rate}Hz` : '—',
                yTb: +(y.reduce((s, x) => s + x, 0) / y.length).toFixed(1), yMax: +yMax.toFixed(1) };
    bang.push(d);
    if (xau.length) fail(`${ca.id} (${ca.nhan}): ${xau.join(' · ')}`);
    else pass(`GEN_${ca.id.toUpperCase()} — ${giay.toFixed(1)}s · ${d.kb} KB · ${soKhung} khung @24fps · audio ${d.audio} · YAVG tb ${d.yTb}`);
  }
  gui({ v: 1, id: 'q', cmd: 'shutdown' });
  await new Promise((r) => setTimeout(r, 2000));
} catch (e) {
  fail(`khung ngoài — ${e.message}`);
  try { child.kill('SIGKILL'); } catch { /* đã chết */ }
}

/* Không để bridge mồ côi dù bài gãy giữa chừng. */
if (child.exitCode === null) { try { child.kill('SIGKILL'); } catch { /* kệ */ } }
rmSync(san, { recursive: true, force: true });

if (bang.length) {
  console.log('\n── THỜI GIAN THẬT (preset nhanh nhất hợp lệ, một bridge sống) ──');
  for (const d of bang) console.log(`   ${d.giay.toFixed(1).padStart(6)}s  ${d.id.padEnd(8)} ${d.nhan}`);
}
if (loi) { console.error(`✗ check:minimax:gen-that — ${loi} lỗi / ${phep} phép`); process.exit(1); }
console.log(`✓ check:minimax:gen-that — ${phep} phép (sinh video THẬT đủ 4 mode + soi ffprobe)`);
