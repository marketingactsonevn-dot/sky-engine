/**
 * Chạy CẢ HAI tiến trình bằng một lệnh: `npm run dev`.
 *
 * Vì sao cần script này thay vì `"dev": "python ... & vite"`:
 *
 *   1. `&` là cú pháp shell POSIX. Trên Windows `cmd.exe` nó KHÔNG chạy nền mà là toán tử
 *      khác hẳn — script sẽ hỏng theo một cách khó đoán. Windows là môi trường phải hỗ trợ.
 *   2. Cổng phải KHỚP với `DEV_FALLBACK` trong `src/lib/api.ts`. Trước khi có script này, quên
 *      điều đó là app hiện "engine offline" trong khi engine đang chạy ngon lành ở cổng khác —
 *      một triệu chứng chỉ thẳng vào chỗ sai.
 *   3. Đóng terminal phải giết cả hai. Bỏ sót thì lần chạy sau cổng đã bị chiếm.
 *
 * Không dùng `concurrently` vì thêm một dependency chỉ để spawn hai tiến trình là không đáng.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const ENGINE = resolve(APP, '..', 'engine');

/** Đọc cổng TỪ `api.ts` để hai bên không thể lệch nhau. */
function devPort() {
  const src = readFileSync(join(APP, 'src', 'lib', 'api.ts'), 'utf8');
  const m = src.match(/DEV_FALLBACK\s*=\s*['"]https?:\/\/[^:]+:(\d+)/);
  if (!m) {
    console.error('Không đọc được DEV_FALLBACK trong src/lib/api.ts');
    process.exit(1);
  }
  return Number(m[1]);
}

function venvPython() {
  const win = process.platform === 'win32';
  const p = join(ENGINE, '.venv', win ? 'Scripts/python.exe' : 'bin/python');
  if (existsSync(p)) return p;
  console.error(
    `Không thấy venv của engine: ${p}\n` +
      'Chạy trước:  python engine/bootstrap.py',
  );
  process.exit(1);
}

const port = devPort();
const children = [];

function run(name, cmd, args, cwd, stdio = 'inherit') {
  // KHÔNG shell (V6): cả hai nhánh đều là đường dẫn tuyệt đối + mảng args, nên shell không
  // mua được gì — mà trên Windows nó là nguồn ngã: tên thư mục có DẤU CÁCH («App chỉnh ảnh»)
  // bị cmd.exe bẻ đôi thành hai token, engine không bao giờ khởi động được.
  const c = spawn(cmd, args, { cwd, stdio });
  // Con chết trước khi mình kịp đóng ống stdin là một EPIPE vô hại — nuốt, đừng để nó
  // thành uncaughtException kéo sập cả script dev.
  if (c.stdin) c.stdin.on('error', () => {});
  c.on('exit', (code) => {
    // Một bên chết thì bên kia không còn nghĩa lý gì — thoát cả cụm thay vì để lại một nửa
    // app chạy mà không ai để ý.
    console.error(`\n[${name}] đã thoát (mã ${code}) — dừng cả hai.`);
    stop();
    process.exit(code ?? 1);
  });
  children.push(c);
}

function stop() {
  for (const c of children) {
    try {
      if (process.platform === 'win32') {
        // Giết CẢ CÂY tiến trình (V6): `kill()` trên Windows chỉ chém đúng tiến trình con,
        // để lại cháu (python của engine) sống mồ côi giữ cổng — lần dev sau báo «cổng bận»
        // mà không ai hiểu vì sao.
        spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        c.kill();
      }
    } catch {
      /* đã chết rồi */
    }
  }
}
// SIGHUP vào danh sách (17/08): đóng cửa sổ terminal là SIGHUP, không phải SIGINT — trước
// đây node chết theo default mà KHÔNG chạy stop(), Python thành mồ côi giữ 8–9GB RAM và cổng
// 8910 (đã xảy ra thật, PPID=1). `exit` là lưới cuối cho mọi đường thoát còn lại (lỗi ném,
// process.exit nội bộ) — stop() gọi hai lần vô hại, kill vào xác chết được nuốt ở try/catch.
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => { stop(); process.exit(0); });
}
process.on('exit', stop);

console.log(`engine → http://127.0.0.1:${port}   (khớp DEV_FALLBACK trong api.ts)`);
// DÂY SINH TỬ (17/08): stdin của engine là một ỐNG do chính script này giữ đầu ghi, và engine
// chạy với --parent-watch (tự tắt khi ống đóng). Signal handler ở trên chỉ đỡ được cái chết
// SẠCH; script này bị SIGKILL, node crash, hay bố nó biến mất thì không handler nào chạy —
// nhưng kernel LUÔN đóng ống khi tiến trình chết, và engine đọc được EOF đó. Không còn kiểu
// chết nào của dev.mjs để lại một Python 8–9GB mồ côi trên cổng 8910.
run('engine', venvPython(),
    ['-m', 'server.serve', '--port', String(port), '--parent-watch'],
    ENGINE, ['pipe', 'inherit', 'inherit']);
// VITE CHẠY TRONG CHÍNH TIẾN TRÌNH NÀY (18/08) — không spawn con nữa. Dây sinh tử 17/08 đã lo
// cho engine (SIGKILL vào node là engine tự chết 0,4s), nhưng vite khi đó vẫn là một process
// con stdio-inherit: đúng ca `kill -9` thẳng vào dev.mjs thì nó sót lại ~300MB. Cách diệt GỐC
// là không còn process nào để mồ côi: vite có JS API chính thức (`createServer`), chạy ngay
// trong node này — dev.mjs chết kiểu gì vite cũng chết theo, theo định nghĩa. `host: true`
// đúng bằng `--host=0.0.0.0` của bản cũ; config vẫn đọc từ vite.config trong APP như CLI.
// Ai cần truyền cờ vite riêng thì dùng `npm run dev:ui` (vite CLI thuần, không kèm engine).
try {
  const { createServer } = await import('vite');
  const vite = await createServer({ root: APP, server: { host: true } });
  await vite.listen();
  vite.printUrls();
} catch (error) {
  console.error('[vite] không khởi động được:', error?.message ?? error);
  stop();
  process.exit(1);
}
