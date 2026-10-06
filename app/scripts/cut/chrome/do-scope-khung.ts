/**
 * BÀN ĐO TAY «BẢNG SCOPE TRÊN KHUNG XEM FAST CUT» (SCOPE-FC, 24/09) — Chrome headless THẬT + `VideoPlayer` thật.
 *
 * Đẻ một clip tổng hợp 1080×1920 H.264 8 s bằng ffmpeg lavfi (testsrc2 — dải màu + chữ số chạy) cạnh trang đo,
 * dựng vite dev riêng (cổng 5410 · CDP 9410), mở `do-scope-khung.html`, gọi `BSK.*` qua CDP rồi
 * XOÁ clip. In: công một lượt chụp khung đang dừng (chép · mã PNG · giải mã · đếm · tô, trung vị/p95) · tua dồn
 * 60 bước lúc dừng (bảng đóng ↔ mở: số lượt chụp, tác vụ dài, nhịp khung) · phát 3 s (đóng ↔ mở: 0 lượt chụp,
 * nhịp khung) · PNG không mất mát · clip có màu ⇒ scope đọc khung đã chỉnh.
 *
 * Chạy tay: `SKY_VITE_CACHE=<scratchpad> npx tsx scripts/cut/chrome/do-scope-khung.ts` — không phải gate.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moViteBanDo } from '../../vite-ban-do.mjs';
import { chonCongMangRoi } from '../../cong-mang.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CHROME = process.env.CHROME_BIN ?? ({ darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', linux: '/usr/bin/google-chrome' } as Record<string, string>)[platform()] ?? '';
const TRANG = 'scripts/cut/chrome/do-scope-khung.html';
const CLIP = join(APP, 'scripts', 'cut', 'chrome', '_do-scope-khung.mp4');
const nghi = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const donDep: Array<() => unknown> = [];
  const cho = async (hoi: () => Promise<boolean>, hanMs: number, ten: string) => {
    const het = Date.now() + hanMs;
    while (Date.now() < het) {
      try { if (await hoi()) return; } catch { /* chưa lên */ }
      await nghi(200);
    }
    throw new Error(`Chờ quá ${hanMs} ms: ${ten}`);
  };
  try {
    if (!existsSync(CLIP)) {
      const ff = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30:duration=8',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-movflags', '+faststart', '-y', CLIP], { stdio: 'inherit' });
      if (ff.status !== 0) throw new Error('ffmpeg không đẻ được clip đo');
    }
    donDep.push(() => rmSync(CLIP, { force: true }));
    const { cong, dong } = await moViteBanDo({ goc: APP, congUaThich: Number(process.env.PORT ?? 5410) });
    donDep.push(dong);
    await cho(async () => (await fetch(`http://localhost:${cong}/${TRANG}`)).ok, 120_000, 'vite dev lên');
    const hoSo = mkdtempSync(join(tmpdir(), 'do-scope-khung-profile-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const cdpPort = await chonCongMangRoi(Number(process.env.CDP_PORT ?? 9410));
    const chrome = spawn(CHROME, [
      `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${hoSo}`, '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--force-device-scale-factor=1', '--hide-scrollbars', '--window-size=1280,800', '--headless=new',
      `http://localhost:${cong}/${TRANG}`,
    ], { stdio: ['ignore', 'ignore', 'ignore'], detached: true });
    donDep.push(() => { try { process.kill(-chrome.pid!, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } });

    let wsUrl = '';
    await cho(async () => {
      const ds = (await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json()) as Array<{ type: string; url: string; webSocketDebuggerUrl?: string }>;
      wsUrl = ds.find((x) => x.type === 'page' && x.url.includes('do-scope-khung.html'))?.webSocketDebuggerUrl ?? '';
      return Boolean(wsUrl);
    }, 30_000, 'Chrome mở trang đo');
    const ws = new WebSocket(wsUrl);
    donDep.push(() => ws.close());
    await new Promise<void>((ok, thoi) => {
      ws.addEventListener('open', () => ok(), { once: true });
      ws.addEventListener('error', () => thoi(new Error('WebSocket CDP không mở được')), { once: true });
    });
    let id = 0;
    const cho1 = new Map<number, (m: { error?: unknown; result?: any }) => void>();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && cho1.has(m.id)) { cho1.get(m.id)!(m); cho1.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') console.error('  [ném] ' + String(m.params.exceptionDetails.exception?.description ?? '').slice(0, 400));
    });
    const goi = (method: string, params: object = {}) => new Promise<any>((ok, thoi) => {
      const n = ++id;
      cho1.set(n, (m) => (m.error ? thoi(new Error(`CDP ${method}: ${JSON.stringify(m.error)}`)) : ok(m)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    const tinh = async (bieu: string): Promise<any> => {
      const kq = await goi('Runtime.evaluate', { expression: `(async () => (${bieu}))().then((r) => JSON.stringify(r ?? null))`, awaitPromise: true, returnByValue: true });
      if (kq.result?.exceptionDetails) throw new Error(JSON.stringify(kq.result.exceptionDetails).slice(0, 800));
      return JSON.parse(kq.result.result.value);
    };
    await goi('Runtime.enable');
    await cho(async () => (await goi('Runtime.evaluate', { expression: 'typeof BSK', returnByValue: true })).result?.result?.value === 'object', 90_000, 'module trang đo');
    await cho(async () => (await tinh('BSK.san()')) === true, 30_000, 'khung video đầu');
    console.log('\n═══ BẢNG SCOPE TRÊN KHUNG XEM FAST CUT — Chrome headless thật · clip 1080×1920 H.264');
    /* `ANH_DIR=<thư mục>`: chụp khung xem (bảng mở, đang dừng) ở chế độ sáng + tối để soi bằng mắt — ảnh không commit. */
    if (process.env.ANH_DIR) {
      await tinh('BSK.mo(true)');
      await tinh('BSK.kieu(\'hs\')');
      for (const [ten, che] of [['sang', 'light'], ['toi', 'dark']] as const) {
        await goi('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: che }] });
        await tinh('(async () => { document.documentElement.dataset.theme = \'' + che + '\'; return 1; })()');
        await nghi(900);
        const anh = await goi('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(process.env.ANH_DIR, `scope-fc-${ten}.png`), Buffer.from(anh.result.data, 'base64'));
      }
      await goi('Emulation.setEmulatedMedia', { features: [] });
      console.log(`  ảnh soi: ${process.env.ANH_DIR}/scope-fc-{sang,toi}.png`);
      return;
    }

    await tinh('BSK.motLuot(6)'); // hâm nóng JIT
    const f = (x: number[]) => `${x[0].toFixed(2)} / ${x[1].toFixed(2)}`;
    for (const kieu of ['hs', 'lab', 'wave', 'parade']) {
      await tinh(`BSK.kieu('${kieu}')`);
      const r = await tinh('BSK.motLuot(20)');
      console.log(`  (1) chụp khung đang dừng · ${String(r.kieu).padEnd(6)} n=${r.n} (trung vị / p95 ms): chép 320 px ${f(r.chep)} · mã PNG (wall, ngoài luồng) ${f(r.ma)} · giải mã+đọc ${f(r.docPixel)} · đếm ${f(r.dem)} · tô ${f(r.to)} · từ lệnh tua tới scope đếm xong ${f(r.tuong)}`);
    }
    await tinh(`BSK.kieu('hs')`);
    const tua: Record<string, any[]> = { dong: [], mo: [] };
    for (let vong = 0; vong < 4; vong += 1) {
      for (const mo of vong % 2 === 0 ? [false, true] : [true, false]) tua[mo ? 'mo' : 'dong'].push(await tinh(`BSK.tuaDon(${mo})`));
    }
    const tvs = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    for (const k of ['dong', 'mo']) {
      const a = tua[k];
      console.log(`  (2) tua dồn 60 bước/16 ms · bảng ${k === 'mo' ? 'MỞ ' : 'ĐÓNG'}: lượt chụp ${a.map((x) => x.chup).join('/')} · tác vụ dài ${a.map((x) => x.banDaiMs).join('/')} ms (${a.map((x) => x.soTacVuDai).join('/')} cái) · nhịp khung p50 ${tvs(a.map((x) => x.p50)).toFixed(1)} · p95 ${tvs(a.map((x) => x.p95)).toFixed(1)} · max ${Math.max(...a.map((x) => x.max)).toFixed(1)} ms`);
    }
    const phat: Record<string, any[]> = { dong: [], mo: [] };
    for (let vong = 0; vong < 4; vong += 1) {
      for (const mo of vong % 2 === 0 ? [false, true] : [true, false]) phat[mo ? 'mo' : 'dong'].push(await tinh(`BSK.phat(${mo})`));
    }
    for (const k of ['dong', 'mo']) {
      const a = phat[k];
      console.log(`  (3) phát 3 s · bảng ${k === 'mo' ? 'MỞ ' : 'ĐÓNG'}: lượt chụp khi phát ${a.map((x) => x.chupKhiPhat).join('/')} · lượt mã ${a.map((x) => x.maKhiPhat).join('/')} · lượt chụp khi dừng ${a.map((x) => x.chupSauKhiDung).join('/')} · nhịp khung p50 ${tvs(a.map((x) => x.p50)).toFixed(1)} · p95 ${tvs(a.map((x) => x.p95)).toFixed(1)} ms · ${a.map((x) => x.khung).join('/')} khung · tác vụ dài ${a.map((x) => x.banDaiMs).join('/')} ms · nhãn «${a[0].nhanLucPhat ?? '—'}»`);
    }
    const cl = await tinh('BSK.chatLuong()');
    console.log(`  (4) PNG: khổ ${cl.kho.join('×')} · lệch tối đa pixel canvas đem mã ↔ ảnh scope giải mã = ${cl.lechPng} (0 = trùng từng byte) · cùng khung chép lại qua canvas CPU: lệch tối đa ${cl.lechMaxPng}`);
    console.log(`  (5) clip +40 phơi sáng: lớp màu ${cl.coLopMau ? 'CÓ' : 'KHÔNG'} · luma trung bình khung trần ${cl.lumaTran} → khung scope đọc sau khi chỉnh ${cl.lumaCoMau} · ${cl.chupSauDoiMau} lượt chụp`);
  } finally {
    for (const fn of donDep.reverse()) {
      try { await fn(); } catch { /* dọn tiếp */ }
    }
  }
}

main().then(() => process.exit(0), (e) => {
  console.error(e);
  process.exit(1);
});
