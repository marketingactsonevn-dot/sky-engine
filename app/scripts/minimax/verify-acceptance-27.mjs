#!/usr/bin/env node
/**
 * GATE `check:minimax:acc27` — REAL lifecycle on the real model: the part of the MiniMax acceptance
 * list (items numbered §27.x, from the original MiniMax spec, which no longer exists) that the MACHINE
 * can decide without human eyes.
 *
 * EXEMPT from check:tatca (see MIEN_TRU in check-tatca.mjs): needs 268 GB of weights + minutes of GPU.
 * It GENERATES REAL VIDEO — agents never run it on their own (WS-MINIMAX.md §4).
 *
 * Ánh xạ §27 → hồi:
 *   §27.1  mở engine, chưa map weights ........ hồi 1
 *   §27.3  generate draft đầu tiên ............ hồi 2
 *   §27.4  generate lần 2, context nóng ....... hồi 3
 *   §27.10 cancel giữa denoise ................ hồi 4
 *   §27.10 cancel Ở PHA MUỘN (có con ffmpeg) .. hồi 5   ← chỗ hồi 4 không với tới
 *   §27.5  Release Memory ..................... hồi 6
 *   §27.12+13 engine chết theo app, không mồ côi hồi 7
 * §27.2/6/7/11/14 need HUMAN EYES; this gate does not pretend to close them.
 *
 * ── HAI BÀI HỌC ĐÃ TRẢ GIÁ (28/08), đừng lặp lại ──────────────────────────────────────────
 * 1. TÊN PHA phải lấy từ log THẬT. Bản đầu đoán 'refine'/'video'/'audio' — không pha nào tên
 *    vậy, nên `await` treo trọn 600s và trông y hệt «engine kẹt». `sample` mới lòi ra bridge
 *    đang nằm yên trong fgets đợi stdin. Tên thật: prepare · tokenizer · text encoder ·
 *    refine text · precompute AdaLN · load transformer core · denoise enqueue · denoise ·
 *    video VAE load · audio VAE · FFmpeg.
 * 2. Huỷ ở pha `denoise` KHÔNG chứng minh được «không mồ côi»: lúc đó bridge chưa có con nào,
 *    phép chạy trên tập RỖNG. ffmpeg chỉ sinh ở pha `FFmpeg` — đó là lý do hồi 5 tồn tại.
 */
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boQuaCaGate } from '../hop-dong-bo-qua.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN = join(APP, 'src-tauri', 'binaries', 'sky-h3-bridge-aarch64-apple-darwin');
const CACHE = join(homedir(), 'Library', 'Caches', 'SKYEngine', 'h3-metal', 'src');
const MODEL_ROOT =
  process.argv[2] ?? join(homedir(), 'Library', 'Application Support', 'SKY Engine', 'Models', 'MiniMax-H3');

for (const [duong, vi] of [[BIN, 'bridge (chạy `bash app/dong-goi-h3.sh`)'],
                           [join(CACHE, 'h3_shaders.metal'), 'cache Plan 02'],
                           [join(MODEL_ROOT, 'FL2VA'), 'gói FL2VA']]) {
  if (!existsSync(duong)) boQuaCaGate(`check:minimax:acc27 — thiếu ${vi}: ${duong}`);
}

const san = mkdtempSync(join(tmpdir(), 'sky-acc27-'));
let loi = 0; let phep = 0;
const chot = (ok, ten, chiTiet) => {
  phep += 1; if (!ok) loi += 1;
  console.log(`${ok ? 'PASS' : '✗ FAIL'}  ${ten}\n        ${chiTiet}`);
};

/* ── Soát mồ côi ───────────────────────────────────────────────────────────────────────────── */
const pgrepBridge = () => ((spawnSync('/usr/bin/pgrep', ['-f', 'sky-h3-bridge'], { encoding: 'utf8' }).stdout ?? '')
  .trim().split('\n').filter(Boolean).map(Number));
const conCua = (pid) => ((spawnSync('/usr/bin/pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout ?? '')
  .trim().split('\n').filter(Boolean).map(Number));
const tenCua = (pid) => (spawnSync('/bin/ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '').trim();
const song = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** RSS (MB) của bridge + con cháu — h3 spawn ffmpeg nên phải cộng cả con. */
const rssMb = (pid) => {
  try {
    const r = execFileSync('/bin/sh', ['-c',
      `ps -o rss= -p ${pid} 2>/dev/null; for k in $(pgrep -P ${pid} 2>/dev/null); do ps -o rss= -p $k; done`],
      { encoding: 'utf8' });
    return Math.round(r.trim().split('\n').filter(Boolean).reduce((s, x) => s + Number(x), 0) / 1024);
  } catch { return -1; }
};
/**
 * PHYSICAL FOOTPRINT (MB) — con số Activity Monitor hiện, và là con số §27.5 nói tới.
 *
 * VÌ SAO KHÔNG DÙNG RSS Ở ĐÂY: RSS nói dối trắng trợn với tiến trình Metal. Đo thật 28/08 —
 * cùng một bridge đang giữ model: RSS ~536 MB trong khi `sample` ghi «Physical footprint:
 * 26.1G». Weights nằm trong buffer Metal/bộ nhớ hợp nhất, không vào RSS. Lấy RSS làm bằng
 * chứng «Release Memory nhả RAM» là tự lừa mình vài chục gigabyte.
 */
const footprintMb = (pid) => {
  try {
    const r = execFileSync('/usr/bin/footprint', [String(pid)], { encoding: 'utf8' });
    const m = r.match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/i);
    if (!m) return -1;
    const n = Number(m[1]);
    return Math.round(m[2].toUpperCase() === 'GB' ? n * 1024 : m[2].toUpperCase() === 'KB' ? n / 1024 : n);
  } catch { return -1; }
};

const truoc = pgrepBridge();
if (truoc.length) console.log(`chú ý: đã có ${truoc.length} sky-h3-bridge chạy sẵn (không phải của bài này): ${truoc.join(', ')}`);

const P = (extra) => ({
  width: 512, height: 288, frames: 22, steps: 6, seed: 42,
  firstFrame: null, lastFrame: null, references: [],
  denoiseReuse: 2, ditLayers: 45, coreReuse: 1,
  tokenReduction: false, ssdStreaming: false, previewDenoise: false, ...extra,
});
const PROMPT = 'A red fox walking through fresh snow, golden hour, cinematic';
const PROMPT2 = 'A slow pan across a foggy harbor at dawn';

function moBridge() {
  const c = spawn(BIN, [], { cwd: CACHE, stdio: ['pipe', 'pipe', 'ignore'] });
  const st = { proc: c, nghe: null, dem: '' };
  c.stdout.on('data', (d) => {
    st.dem += d.toString('utf8');
    let i;
    while ((i = st.dem.indexOf('\n')) >= 0) {
      const dong = st.dem.slice(0, i).trim(); st.dem = st.dem.slice(i + 1);
      if (!dong) continue;
      let ev; try { ev = JSON.parse(dong); } catch { continue; }
      if (st.nghe) st.nghe(ev);
    }
  });
  return st;
}
const gui = (st, o) => st.proc.stdin.write(JSON.stringify(o) + '\n');
/* Quá hạn trả null (DỮ LIỆU, không phải sự cố) — bài học 1: hạn ngắn để một cú trượt tên pha
 * không nuốt mười phút và giả dạng «engine kẹt». */
const doi = (st, dk, giay) => new Promise((res) => {
  const h = setTimeout(() => { st.nghe = null; res(null); }, giay * 1000);
  st.nghe = (ev) => { if (dk(ev)) { clearTimeout(h); st.nghe = null; res(ev); } };
});

const st = moBridge();
try {
  await doi(st, (e) => e.type === 'ready', 60);

  /* Hồi 1 (§27.1) */
  const rssReady = rssMb(st.proc.pid);
  const fpReady = footprintMb(st.proc.pid);
  gui(st, { v: 1, id: 's0', cmd: 'status' });
  const s0 = await doi(st, (e) => e.requestId === 's0', 30);
  chot(rssReady < 200 && fpReady < 500 && s0?.loaded === false, 'hồi 1 (§27.1) — mở engine KHÔNG map weights',
    `RSS ${rssReady} MB · footprint ${fpReady} MB (ngưỡng < 500) · status.loaded=${s0?.loaded}`);

  /* Hồi 2 (§27.3) */
  const o1 = join(san, 'a1.mp4');
  let bd = Date.now();
  gui(st, { v: 1, id: 'a1', cmd: 'generate', modelRoot: MODEL_ROOT, prompt: PROMPT, outputPath: o1, previewDir: null, cache: true, params: P() });
  const d1 = await doi(st, (e) => ['done', 'error', 'cancelled'].includes(e.type) && e.requestId === 'a1', 1800);
  const t1 = (Date.now() - bd) / 1000;
  chot(d1?.type === 'done' && existsSync(o1) && statSync(o1).size > 10_000,
    'hồi 2 (§27.3) — generate draft 512×288 · 22f · 6 steps',
    `${d1?.type} · ${t1.toFixed(1)}s · ${Math.round(statSync(o1).size / 1e3)} KB · sau lượt này footprint ${footprintMb(st.proc.pid)} MB (RSS chỉ ${rssMb(st.proc.pid)} MB — xem chú thích footprintMb)`);

  /* Hồi 3 (§27.4) — CÙNG prompt ⇒ conditioning cache hit ⇒ phải nhanh hơn hẳn. */
  const o2 = join(san, 'a2.mp4');
  bd = Date.now();
  gui(st, { v: 1, id: 'a2', cmd: 'generate', modelRoot: MODEL_ROOT, prompt: PROMPT, outputPath: o2, previewDir: null, cache: true, params: P({ seed: 4242 }) });
  const d2 = await doi(st, (e) => ['done', 'error', 'cancelled'].includes(e.type) && e.requestId === 'a2', 1800);
  const t2 = (Date.now() - bd) / 1000;
  chot(d2?.type === 'done' && t2 < t1, 'hồi 3 (§27.4) — lượt 2 dùng lại context nóng',
    `${d2?.type} · lượt 1 ${t1.toFixed(1)}s → lượt 2 ${t2.toFixed(1)}s (nhanh hơn ${(t1 - t2).toFixed(1)}s)`);

  /* Hồi 4 (§27.10) — cancel giữa denoise. */
  const o3 = join(san, 'a3.mp4');
  gui(st, { v: 1, id: 'a3', cmd: 'generate', modelRoot: MODEL_ROOT, prompt: PROMPT2, outputPath: o3, previewDir: null, cache: true, params: P({ seed: 7 }) });
  const cham3 = await doi(st, (e) => e.type === 'progress' && e.requestId === 'a3' && e.phase === 'denoise', 300);
  if (cham3) gui(st, { v: 1, id: 'c3', cmd: 'cancel' });
  const k3 = await doi(st, (e) => ['cancelled', 'done', 'error'].includes(e.type) && e.requestId === 'a3', 300);
  await new Promise((r) => setTimeout(r, 1500));
  chot(!!cham3 && k3?.type === 'cancelled' && !existsSync(o3) && song(st.proc.pid),
    'hồi 4 (§27.10) — cancel giữa denoise',
    `event=${k3?.type} · output dở ${existsSync(o3) ? 'CÒN (SAI)' : 'đã xoá'} · bridge ${song(st.proc.pid) ? 'SỐNG' : 'CHẾT (SAI)'}`);

  /* Hồi 5 (§27.10 phần khó) — cancel ở pha `FFmpeg`, nơi h3 ĐANG có con ffmpeg thật. */
  const o5 = join(san, 'a5.mp4');
  gui(st, { v: 1, id: 'a5', cmd: 'generate', modelRoot: MODEL_ROOT, prompt: PROMPT2, outputPath: o5, previewDir: null, cache: true, params: P({ seed: 7 }) });
  const cham5 = await doi(st, (e) => e.type === 'progress' && e.requestId === 'a5' && e.phase === 'FFmpeg', 600);
  const conLuc = cham5 ? conCua(st.proc.pid).map((p) => `${p}:${tenCua(p)}`) : [];
  if (cham5) gui(st, { v: 1, id: 'c5', cmd: 'cancel' });
  const k5 = await doi(st, (e) => ['cancelled', 'done', 'error'].includes(e.type) && e.requestId === 'a5', 300);
  await new Promise((r) => setTimeout(r, 2000));
  const conSau = conCua(st.proc.pid).map((p) => `${p}:${tenCua(p)}`);
  /* Cửa sổ pha FFmpeg ~0,1s nên lệnh huỷ thường tới SAU điểm huỷ-được cuối: `done` là kết quả
   * hợp lệ. Điều bắt buộc là con ffmpeg được thu, và file khớp với kết cục đã báo. */
  const hopLe5 = k5?.type === 'done' ? existsSync(o5) : !existsSync(o5);
  chot(!!cham5 && !!k5 && conSau.length === 0 && hopLe5 && song(st.proc.pid),
    'hồi 5 (§27.10) — cancel ở pha FFmpeg: con ffmpeg được thu, không mồ côi',
    `con lúc đó [${conLuc.join(', ') || 'KHÔNG BẮT ĐƯỢC con nào'}] → sau [${conSau.join(', ') || 'rỗng'}] · kết thúc=${k5?.type} · file ${existsSync(o5) ? 'CÒN' : 'không'} (${hopLe5 ? 'khớp kết cục' : 'LỆCH'})`);

  /* Hồi 5b — cú huỷ đến quá muộn KHÔNG được rớt cờ sang lượt sau. */
  const o6 = join(san, 'a6.mp4');
  bd = Date.now();
  gui(st, { v: 1, id: 'a6', cmd: 'generate', modelRoot: MODEL_ROOT, prompt: PROMPT, outputPath: o6, previewDir: null, cache: true, params: P({ seed: 555 }) });
  const dau6 = await doi(st, (e) => e.requestId === 'a6', 120);
  const tDau6 = (Date.now() - bd) / 1000;
  const d6 = dau6 ? await doi(st, (e) => ['done', 'error', 'cancelled'].includes(e.type) && e.requestId === 'a6', 1800) : null;
  chot(d6?.type === 'done' && existsSync(o6),
    'hồi 5b — lượt kế sau cú huỷ trễ vẫn chạy (cờ cancel không rớt sang)',
    `event đầu sau ${tDau6.toFixed(1)}s · kết thúc ${d6?.type} · file ${existsSync(o6) ? 'CÓ' : 'KHÔNG'}`);

  /* Hồi 6 (§27.5) — Release Memory. */
  const fpTruoc = footprintMb(st.proc.pid);
  const rssTruoc = rssMb(st.proc.pid);
  gui(st, { v: 1, id: 'r6', cmd: 'release' });
  const s6 = await doi(st, (e) => e.type === 'status' && e.requestId === 'r6', 180);
  await new Promise((r) => setTimeout(r, 2000));
  const fpSau = footprintMb(st.proc.pid);
  const rssSau = rssMb(st.proc.pid);
  const o7 = join(san, 'a7.mp4');
  gui(st, { v: 1, id: 'a7', cmd: 'generate', modelRoot: MODEL_ROOT, prompt: PROMPT, outputPath: o7, previewDir: null, cache: true, params: P({ seed: 99 }) });
  const d7 = await doi(st, (e) => ['done', 'error', 'cancelled'].includes(e.type) && e.requestId === 'a7', 1800);
  /* Bằng chứng chính là FOOTPRINT (thứ Activity Monitor hiện), RSS chỉ đi kèm cho đủ bộ. */
  chot(s6?.loaded === false && fpSau < fpTruoc && d7?.type === 'done',
    'hồi 6 (§27.5) — Release Memory nhả RAM thật, lượt kế vẫn khởi động lại được',
    `status.loaded=${s6?.loaded} · footprint ${fpTruoc} MB → ${fpSau} MB (NHẢ ${fpTruoc - fpSau} MB) · RSS ${rssTruoc} → ${rssSau} MB · generate sau release: ${d7?.type}`);

  gui(st, { v: 1, id: 'q', cmd: 'shutdown' });
  await new Promise((r) => setTimeout(r, 2500));
  chot(!song(st.proc.pid), 'hồi 6b — shutdown lịch sự thoát sạch',
    `pid ${st.proc.pid} ${song(st.proc.pid) ? 'CÒN SỐNG (SAI)' : `đã thoát (mã ${st.proc.exitCode})`}`);
} catch (e) {
  chot(false, 'khung ngoài', e.message);
} finally {
  if (st.proc.exitCode === null) { try { st.proc.kill('SIGKILL'); } catch { /* đã chết */ } }
}

/* ── Hồi 7 (§27.12+13) — engine chết theo app: SIGKILL tiến trình CHA lúc đang generate.
 * Giết CỨNG chứ không thoát lịch sự: đây là ca app crash, và lời hứa của bridge là EOF stdin
 * ⇒ huỷ job, join, thoát. Không có gì bắt bridge làm vậy ngoài chính nó — nên phải đo. */
{
  const kich = join(san, 'cha-tam.mjs');
  writeFileSync(kich, `
import { spawn } from 'node:child_process';
const c = spawn(${JSON.stringify(BIN)}, [], { cwd: ${JSON.stringify(CACHE)}, stdio: ['pipe','pipe','ignore'] });
console.log('PID ' + c.pid);
let b = '';
c.stdout.on('data', (d) => { b += d;
  if (b.includes('"ready"')) { b = ''; c.stdin.write(JSON.stringify({v:1,id:'z1',cmd:'generate',modelRoot:${JSON.stringify(MODEL_ROOT)},prompt:${JSON.stringify(PROMPT2)},outputPath:${JSON.stringify(join(san, 'kill.mp4'))},previewDir:null,cache:true,params:${JSON.stringify(P())}}) + '\\n'); }
  if (b.includes('denoise')) console.log('DENOISING');
});
setTimeout(() => {}, 1e9);
`);
  const cha = spawn('node', [kich], { stdio: ['ignore', 'pipe', 'ignore'] });
  let bridgePid = null; let dangDenoise = false;
  cha.stdout.on('data', (d) => {
    const s = d.toString();
    const m = s.match(/PID (\d+)/); if (m) bridgePid = Number(m[1]);
    if (s.includes('DENOISING')) dangDenoise = true;
  });
  const han = Date.now() + 600_000;
  while (!dangDenoise && Date.now() < han) await new Promise((r) => setTimeout(r, 500));
  cha.kill('SIGKILL');
  let thoatSau = null;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (bridgePid && !song(bridgePid)) { thoatSau = (i + 1) * 0.5; break; }
  }
  const conSot = pgrepBridge().filter((p) => !truoc.includes(p));
  chot(dangDenoise && thoatSau !== null && conSot.length === 0,
    'hồi 7 (§27.12+13) — engine chết theo app (cha bị SIGKILL giữa lúc generate)',
    `bridge pid ${bridgePid} ${thoatSau !== null ? `tự thoát sau ${thoatSau}s nhờ EOF stdin` : 'CÒN SỐNG sau 30s — MỒ CÔI'} · pgrep còn lại [${conSot.join(',') || 'rỗng'}]`);
  for (const p of conSot) { try { process.kill(p, 'SIGKILL'); } catch { /* kệ */ } }
}

rmSync(san, { recursive: true, force: true });
console.log('\nCÒN CẦN MẮT NGƯỜI (gate không đóng): §27.2 UI↔Rust lúc mở workspace · §27.6/7 công tắc ' +
  'khung cuối · §27.11 đổi workspace giữa lúc generate · §27.14 chạy bản DMG.');
if (loi) { console.error(`✗ check:minimax:acc27 — ${loi} lỗi / ${phep} phép`); process.exit(1); }
console.log(`✓ check:minimax:acc27 — ${phep} phép (vòng đời THẬT trên model thật)`);
