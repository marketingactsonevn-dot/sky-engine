/**
 * ĐO TAY «KÉO LỚP PHỦ TRÊN KHUNG XEM: KHUNG/GIÂY» (HM-FC-05) — không phải gate (quyết định 32d: gate
 * hiệu năng chạy tay). Chạy: `npx tsx scripts/cut/chrome/do-keo-giong.ts` (thư mục app).
 *
 * Chrome headless THẬT mở `do-keo-giong.html` (`VideoPlayer` thật + `index.css`, ba lớp chữ), người lái gửi chuột
 * THẬT qua CDP `Input.dispatchMouseEvent`: nhấn trên tâm lớp «ten», 240 cú move theo hình sin ±40 px quanh tâm
 * khung (qua vạch tâm liên tục ⇒ hít/nhả liên tục), thả. Trang đếm khung bằng rAF suốt cú kéo.
 * Hai chế độ xen kẽ, cùng bàn, cùng trang: GIỮ ⌘ (không hít — đường cũ) và KHÔNG giữ (hít + vạch gióng).
 * In: khung/giây, p50/p95/max khoảng khung, số khung > 20 ms. Cổng vite/CDP riêng (5401 / 9401).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moViteBanDo } from '../../vite-ban-do.mjs';
import { chonCongMangRoi } from '../../cong-mang.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CHROME = process.env.CHROME_BIN ?? ({ darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', linux: '/usr/bin/google-chrome' } as Record<string, string>)[platform()] ?? '';
const TRANG = 'scripts/cut/chrome/do-keo-giong.html';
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
    const { cong, dong } = await moViteBanDo({ goc: APP, congUaThich: Number(process.env.PORT ?? 5401) });
    donDep.push(dong);
    await cho(async () => (await fetch(`http://localhost:${cong}/${TRANG}`)).ok, 120_000, 'vite dev lên');
    await (await fetch(`http://localhost:${cong}/scripts/cut/chrome/ban-keo-giong.tsx`)).text();
    const hoSo = mkdtempSync(join(tmpdir(), 'do-keo-giong-profile-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const cdpPort = await chonCongMangRoi(Number(process.env.CDP_PORT ?? 9401));
    const chrome = spawn(CHROME, [
      `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${hoSo}`, '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
      '--force-device-scale-factor=1', '--hide-scrollbars', '--window-size=1280,800', '--headless=new',
      `http://localhost:${cong}/${TRANG}`,
    ], { stdio: ['ignore', 'ignore', 'ignore'], detached: true });
    donDep.push(() => { try { process.kill(-chrome.pid!, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } });

    let wsUrl = '';
    await cho(async () => {
      const ds = (await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json()) as Array<{ type: string; url: string; webSocketDebuggerUrl?: string }>;
      wsUrl = ds.find((x) => x.type === 'page' && x.url.includes('do-keo-giong.html'))?.webSocketDebuggerUrl ?? '';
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
    await cho(async () => (await goi('Runtime.evaluate', { expression: 'typeof BKG', returnByValue: true })).result?.result?.value === 'object', 90_000, 'module trang đo');
    await nghi(1500);
    await cho(async () => (await tinh('BKG.san()')) !== null, 30_000, 'stage đo được');
    const san = await tinh('BKG.san()');
    console.log(`\n═══ KÉO LỚP PHỦ TRÊN KHUNG XEM — Chrome headless thật · khung ${san.w.toFixed(0)}×${san.h.toFixed(0)} px`);

    const MOVE = 240;
    const keo = async (meta: boolean) => {
      await tinh('BKG.datLai()');
      await nghi(150);
      const p = await tinh('BKG.san()');
      const tamKhung = p.left + p.w / 2;
      const modifiers = meta ? 4 : 0;
      await goi('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, modifiers });
      await tinh('BKG.batDem()');
      await goi('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1, modifiers });
      /* Tâm lớp đi quanh tâm khung ±40 px: con trỏ dời (tamKhung − p.x) rồi dao động. */
      for (let k = 1; k <= MOVE; k += 1) {
        const x = p.x + (tamKhung - p.x) + 40 * Math.sin((2 * Math.PI * k) / 60);
        await goi('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: p.y, button: 'left', buttons: 1, modifiers });
        await nghi(8);
      }
      await goi('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tamKhung, y: p.y, button: 'left', buttons: 0, clickCount: 1, modifiers });
      await nghi(50);
      return tinh('BKG.dungDem()');
    };
    const kq: Record<'meta' | 'hit', any[]> = { meta: [], hit: [] };
    await keo(true); // hâm nóng
    for (let vong = 0; vong < 4; vong += 1) {
      const thuTu: Array<'meta' | 'hit'> = vong % 2 === 0 ? ['meta', 'hit'] : ['hit', 'meta'];
      for (const che of thuTu) kq[che].push(await keo(che === 'meta'));
    }
    const tv = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    for (const [che, ten] of [['meta', 'giữ ⌘ (không hít — đường cũ)'], ['hit', 'không ⌘ (hít + vạch gióng)']] as const) {
      const a = kq[che];
      console.log(`  ${ten.padEnd(34)} fps ${tv(a.map((x) => x.fps)).toFixed(1)} · p50 ${tv(a.map((x) => x.p50)).toFixed(1)} ms · p95 ${tv(a.map((x) => x.p95)).toFixed(1)} ms · max ${Math.max(...a.map((x) => x.max)).toFixed(1)} ms · khung > 20 ms ${a.map((x) => x.tren20).join('/')} · ${a[0].khung} khung/lượt · thả ở positionX ${a[a.length - 1].positionX.toFixed(3)}`);
    }
    console.log('  (trung vị 4 lượt xen kẽ, 240 move/lượt cách 8 ms; mỗi lượt thả tại tâm khung — có hít ⇒ positionX 50,000)');
  } finally {
    for (const f of donDep.reverse()) {
      try { await f(); } catch { /* dọn tiếp */ }
    }
  }
}

main().then(() => process.exit(0), (e) => {
  console.error(e);
  process.exit(1);
});
