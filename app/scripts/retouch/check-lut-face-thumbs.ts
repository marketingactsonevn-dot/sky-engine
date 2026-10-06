/**
 * GATE Ô MẪU LUT SỐNG (RT-10, 22/08) — chạy `LutFaceThumbStore` THẬT trên ENGINE THẬT.
 *
 *   npx tsx scripts/retouch/check-lut-face-thumbs.ts
 *
 * VÌ SAO PHẢI LÀ MỘT GATE CHỨ KHÔNG PHẢI «nhìn thấy nó chạy». Thứ dễ hỏng nhất ở đây KHÔNG nhìn
 * thấy được: một `URL.createObjectURL` không có `revoke` đối ứng là một cái rò mà giao diện trông
 * vẫn hoàn hảo — nó chỉ hiện ra sau một buổi chụp 300 ảnh, dưới dạng «app càng dùng càng nặng»,
 * và lúc đó không ai lần được về đây. Repo này đã có tiền lệ với blob url, nên nó phải có máy đo.
 *
 * Bốn điều được đo, mỗi điều bằng một con số:
 *   1. cuộn hết kho → đủ ô, không ô nào trống;
 *   2. ĐỔI ẢNH → mọi blob của ảnh cũ được trả lại (tạo = thu, không dư một cái);
 *   3. `dispose()` → sạch tuyệt đối;
 *   4. một look không tồn tại KHÔNG bao giờ được xin lần thứ hai (sổ `failed` làm việc).
 *
 * Chạy được ngoài trình duyệt vì store chỉ chạm bốn API của nền tảng — `atob`, `Blob`,
 * `URL.createObjectURL`, `URL.revokeObjectURL`. Node có hai cái đầu; hai cái sau thay bằng bản
 * đếm ngay dưới đây, và chính chúng LÀ thước đo.
 */
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const ROOT = resolve(APP, '..');

/* ── thước đo: đếm blob url ────────────────────────────────────────────────────────────────── */
let created = 0;
let revoked = 0;
const song = new Set<string>();
// Gán TRƯỚC khi import store: module đọc `URL` lúc gọi, nhưng gán sớm thì không có cửa nào cho
// một lời gọi lọt qua bản thật của Node (nó tồn tại và sẽ giữ Blob sống, làm phép đếm vô nghĩa).
URL.createObjectURL = (b: Blob) => {
  created += 1;
  const u = `blob:test/${created}#${b.size}`;
  song.add(u);
  return u;
};
URL.revokeObjectURL = (u: string) => {
  revoked += 1;
  song.delete(u);
};

const { setBaseUrl } = await import('../../src/lib/api');
const { LutFaceThumbStore } = await import('../../src/lib/lutFaceThumbs');

let failed = false;
const ok = (m: string) => console.log(`  ✓ ${m}`);
const bad = (m: string) => {
  console.log(`  ✗ ${m}`);
  failed = true;
};

function luts(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = resolve(dir, name);
    if (statSync(p).isDirectory()) out.push(...luts(p, base));
    else if (p.endsWith('.cube')) out.push(p.slice(base.length + 1, -'.cube'.length));
  }
  return out.sort();
}

function anhDemo(): string {
  const dir = resolve(ROOT, 'Demo', 'Ảnh Raw demo');
  const names = readdirSync(dir).filter((n) => /\.jpe?g$/i.test(n)).sort();
  if (names.length < 2) throw new Error(`cần ≥2 ảnh demo trong ${dir}`);
  return resolve(dir, names[0]);
}

function anhDemo2(): string {
  const dir = resolve(ROOT, 'Demo', 'Ảnh Raw demo');
  const names = readdirSync(dir).filter((n) => /\.jpe?g$/i.test(n)).sort();
  return resolve(dir, names[1]);
}

/** Chờ tới khi `dieuKien()` đúng, hoặc quá hạn — store làm việc bất đồng bộ theo lô. */
async function cho(dieuKien: () => boolean, hanMs: number, ten: string): Promise<void> {
  const het = Date.now() + hanMs;
  while (!dieuKien()) {
    if (Date.now() > het) throw new Error(`quá hạn ${hanMs} ms khi chờ: ${ten}`);
    await new Promise((r) => setTimeout(r, 40));
  }
}

const engine = spawn(resolve(ROOT, 'engine', '.venv', 'bin', 'python'),
  ['-m', 'server.serve', '--bind', '127.0.0.1', '--port', '0'],
  { cwd: resolve(ROOT, 'engine'), stdio: ['ignore', 'pipe', 'ignore'] });

const url = await new Promise<string>((res, rej) => {
  let buf = '';
  const hen = setTimeout(() => rej(new Error('engine không báo READY trong 90 s')), 90_000);
  engine.stdout.on('data', (c: Buffer) => {
    buf += c.toString();
    const m = /RETOUCH_SERVICE_READY (\S+)/.exec(buf);
    if (m) {
      clearTimeout(hen);
      res(m[1]);
    }
  });
});

try {
  setBaseUrl(url);
  const health = await (await fetch(`${url}/health`)).json() as { features?: string[]; lutRoot?: string };
  if (!health.features?.includes('lutThumbs')) throw new Error('engine không khai cờ lutThumbs');
  const ids = luts(health.lutRoot!);
  const img = anhDemo();

  // Khung đầu tiên — đúng như app vẫn làm, và là thứ nạp sổ dò mặt.
  await fetch(`${url}/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: img, params: {}, maxSize: 1600 }),
  });

  /* ── 1 · cuộn hết kho ──────────────────────────────────────────────────────────────────── */
  let nhip = 0;
  const store = new LutFaceThumbStore(() => { nhip += 1; });
  store.setPhoto(img);
  const t0 = Date.now();
  for (const id of ['', ...ids]) store.request(id);
  await cho(() => ['', ...ids].every((id) => store.state(id).kind !== 'pending'),
    120_000, 'mọi ô rời khỏi trạng thái pending');
  const wall = Date.now() - t0;
  const song1 = [...ids, ''].filter((id) => store.state(id).kind === 'live').length;
  if (song1 === ids.length + 1) ok(`cuộn hết kho: ${song1} ô sống (${ids.length} look + «Màu gốc») trong ${(wall / 1000).toFixed(2)} s, ${nhip} lượt vẽ lại`);
  else bad(`chỉ ${song1}/${ids.length + 1} ô sống`);
  if (created === song1) ok(`blob đã tạo = ô sống: ${created}`);
  else bad(`tạo ${created} blob cho ${song1} ô — có ô bị ghi đè mà không revoke`);

  /* ── 2 · đổi ảnh phải trả lại sạch ─────────────────────────────────────────────────────── */
  const truoc = created;
  store.setPhoto(anhDemo2());
  if (song.size === 0 && revoked === truoc) ok(`đổi ảnh: trả lại đủ ${revoked}/${truoc} blob, còn sống 0`);
  else bad(`đổi ảnh: còn ${song.size} blob chưa trả (tạo ${truoc}, trả ${revoked})`);
  if (store.state(ids[0]).kind === 'pending') ok('đổi ảnh: bảng ô về rỗng, không mang ô của ảnh cũ sang');
  else bad('đổi ảnh: ô của ảnh cũ còn nằm lại');

  /* ── 3 · look không tồn tại: hỏng MỘT LẦN rồi thôi ─────────────────────────────────────── */
  store.setPhoto(img);
  store.request('khong/co/that');
  await cho(() => store.state('khong/co/that').kind === 'failed', 30_000, 'look hỏng vào sổ');
  ok('look không tồn tại → failed (rơi về ảnh demo)');
  const nhipTruoc = nhip;
  for (let i = 0; i < 50; i += 1) store.request('khong/co/that');
  await new Promise((r) => setTimeout(r, 400));
  if (nhip === nhipTruoc) ok('xin lại 50 lần: 0 request mới — sổ `failed` chặn đúng');
  else bad(`xin lại 50 lần vẫn bắn thêm ${nhip - nhipTruoc} lô`);

  /* ── 4 · dispose sạch tuyệt đối ────────────────────────────────────────────────────────── */
  store.request(ids[0]);
  await cho(() => store.state(ids[0]).kind === 'live', 30_000, 'một ô sống trước khi dispose');
  store.dispose();
  if (song.size === 0) ok(`dispose: 0 blob còn sống (tạo ${created}, trả ${revoked})`);
  else bad(`dispose: còn ${song.size} blob chưa trả`);
} finally {
  engine.kill();
}

console.log(failed ? '\n✗ gate ô mẫu LUT sống: ĐỎ' : '\n✓ gate ô mẫu LUT sống: mọi blob tạo ra đều được trả lại');
process.exit(failed ? 1 : 0);
