#!/usr/bin/env node
/**
 * ĐO RSS CỦA BẢN CÀI KHI ÔM MỘT LÔ 45 MP — vế WKWebView còn thiếu của ASTRA-AUD-009.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ FILE NÀY, VÀ VÌ SAO NÓ KHÔNG PHẢI MỘT CỔNG
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * AUD-009 đã có số của **sổ job** (registry 21,5 → 15,0 MB; RSS engine +31,2 → +24,4 MB) và số
 * của **engine ở 44,8 MP** (trần 4 735 MB, ba lô cuối +0 MB). Còn đúng
 * một vế chưa ai đo: **RSS của tiến trình `.app`** — tức WKWebView — khi dải phim ôm một lô ảnh
 * 45 MP. Nó không đo được bằng gate: gate chạy dưới jsdom, không có bộ giải mã ảnh nào.
 *
 * File này KHÔNG phán đúng/sai. Nó lấy SỐ, và nó tự từ chối in kết luận khi phép đo không có
 * đối chứng — xem khối dưới.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * THE POSITIVE CONTROL RUNS INSIDE THE MEASUREMENT (§C-39 of `docs/BAY-NATIVE.md`)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * «RSS của app gần như không nhúc nhích» là câu trả lời MONG ĐỢI ở đây (xem dự đoán bên dưới),
 * và đó chính là loại câu dễ bị một máy đo hỏng nguỵ trang. Nên lượt đo bắt buộc phải mang theo
 * một tác động mà hệ CHẮC CHẮN phản ứng, đo cùng lượt cùng máy đo: **tiến trình engine**. Nạp
 * một lô 45 MP là engine phải dựng phiên, và số đo 08/09 nói nó nhảy hàng trăm MB ngay lô đầu.
 * Nếu bảng này cho ra «engine cũng đứng yên» thì máy đo hoặc kịch bản sai — VỨT cả lượt, đừng
 * nộp. Script tự nói câu ấy ở cuối thay vì để người đọc tự nhớ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * DỰ ĐOÁN ĐỌC ĐƯỢC TỪ MÃ (đo 08/09, engine `/thumb` + `/preview` chạy thật) — số để SO, không
 * phải số để tin
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Trình duyệt KHÔNG bao giờ mở file gốc. Mỗi tấm đi qua hai cửa, cả hai đều có TRẦN:
 *   · `/thumb`   engine cắt trần **512 px** (`service._thumb`), app xin `min(512, 160×dpr)` = 320
 *   · `/preview` khổ do `clampPreviewPx` chốt trong dải **1600…2600 px** cạnh dài — bám KHUNG
 *                XEM, không bám ảnh
 * Số đo cùng ngày, cùng engine (ĐC dương: xin `size` khác thì khổ trả về ĐỔI, nên máy đo sống):
 *
 *   | ảnh gốc            | /thumb 320 | RGBA trong RAM | /preview 1600 | RGBA trong RAM |
 *   | 1024×1536  1,6 MP  |   128×192  |   0,09 MB      |   1024×1536   |    6,00 MB     |
 *   | 5464×8192  44,8 MP |   213×320  |   0,26 MB      |   1066×1598   |    6,50 MB     |
 *
 * Ảnh gấp **28×** số điểm ảnh mà ô dải phim chỉ nặng thêm **2,9×** và khung xem thêm **8%**.
 * Nếu WKWebView có ôm ảnh GỐC thì một tấm 44,8 MP là 179,3 MB RGBA — trần cắt đi ~690 lần.
 * Nên dự đoán: **lô 30 tấm 45 MP ≈ 30 × 0,26 + 17 ≈ 25 MB trên nền 109 MB** của `.app` (§4-bis),
 * KHÔNG phải hàng GB. Lượt đo này để xác nhận hay bác bỏ đúng câu ấy trên WKWebView thật.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * DÙNG
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *   node app/scripts/tukiem/do-rss-lo-45mp.mjs --dung-lo [30]
 *        Dựng thư mục «Asset Use For Testing/_LO-45MP» gồm N tấm 44,8 MP để kéo vào app.
 *        Dùng HARD LINK tới `Photos Big Size.jpg` — 30 tấm tốn **0 byte** đĩa, mà với app thì
 *        đó là 30 ĐƯỜNG DẪN khác nhau, tức 30 ô dải phim và 30 phiên engine (đúng thứ cần ép).
 *        Xoá thư mục ấy KHÔNG đụng tới file gốc (hard link chỉ giảm số tham chiếu).
 *
 *   node app/scripts/tukiem/do-rss-lo-45mp.mjs [--giay 180]
 *        Bám tiến trình `.app` đang chạy + tiến trình engine con của nó, lấy mẫu RSS mỗi giây.
 *        Chạy TRƯỚC khi kéo ảnh vào, để có mốc 0. Ctrl-C hoặc hết giờ ⇒ in bảng tổng kết.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const GOC = join(REPO, 'Asset Use For Testing', 'Photos Big Size.jpg');
const LO = join(REPO, 'Asset Use For Testing', '_LO-45MP');

const chet = (m) => { console.error(`✗ ${m}`); process.exit(1); };
const co = (n) => n.toLocaleString('vi-VN', { maximumFractionDigits: 1 });

/* ── DỰNG LÔ ────────────────────────────────────────────────────────────────────────────── */
function dungLo(n) {
  if (!existsSync(GOC)) chet(`không thấy ${GOC}`);
  rmSync(LO, { recursive: true, force: true });
  mkdirSync(LO, { recursive: true });
  for (let i = 1; i <= n; i += 1) {
    linkSync(GOC, join(LO, `45MP-${String(i).padStart(2, '0')}.jpg`));
  }
  const b = statSync(GOC).size;
  console.log(`✓ ${LO}`);
  console.log(`  ${n} tấm 5464×8192 (44,8 MP) — hard link, tốn 0 byte đĩa`);
  console.log(`  mỗi tấm ${co(b / 1048576)} MB nếu đếm theo file; app thấy ${n} đường dẫn khác nhau`);
  console.log('\n  Kéo NGUYÊN THƯ MỤC này vào Retouch, rồi chạy lại script không kèm --dung-lo.');
}

/* ── TÌM TIẾN TRÌNH ─────────────────────────────────────────────────────────────────────────
   Binary tên `retouch-engine` — nhưng CHỈ nhận bản nằm trong `.app/Contents/MacOS/`. Đo 08/09
   trên chính máy này: lúc ấy có HAI tiến trình `target/debug/retouch-engine` đang chạy, và một
   máy đo bám theo mỗi cái tên sẽ lặng lẽ đo bản DEV rồi ghi số ấy vào ô «bản cài». Cả câu hỏi
   của AUD-009 nằm ở chữ «bản cài» (WKWebView thật), nên nhầm bản là hỏng cả phép đo — thà từ
   chối. Tiến trình engine con nhận ra bằng `ppid`: quan hệ cha-con là thứ duy nhất chứng minh
   «đúng engine của app NÀY», không phải một engine dev còn sót cổng. */
const LA_BAN_CAI = /\.app\/Contents\/MacOS\/retouch-engine$/;

function timTienTrinh() {
  let dong = [];
  try {
    dong = execFileSync('ps', ['-Ao', 'pid=,ppid=,rss=,comm='], { encoding: 'utf8' })
      .split('\n').map((d) => d.trim()).filter(Boolean);
  } catch { return null; }
  const cot = dong.map((d) => {
    const m = d.match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/);
    return m ? { pid: +m[1], ppid: +m[2], rss: +m[3], comm: m[4] } : null;
  }).filter(Boolean);
  const ungVien = cot.filter((c) => /\/retouch-engine$/.test(c.comm));
  const app = ungVien.find((c) => LA_BAN_CAI.test(c.comm));
  if (!app) return { app: null, ungVien };
  const engine = cot.filter((c) => c.ppid === app.pid && /python|retouch-engine/i.test(c.comm));
  return { app, engine };
}

/* ── LẤY MẪU ────────────────────────────────────────────────────────────────────────────── */
async function doRss(giay) {
  const dau = timTienTrinh();
  if (!dau || !dau.app) {
    const co1 = (dau?.ungVien ?? []).map((c) => `      pid ${c.pid}  ${c.comm}`).join('\n');
    chet('không thấy BẢN CÀI nào đang chạy (`…/SKY Engine.app/Contents/MacOS/retouch-engine`).\n'
      + '  Mở bản cài trong /Applications rồi chạy lại.'
      + (co1 ? `\n  Đang chạy nhưng KHÔNG phải bản cài — cố tình không đo:\n${co1}` : ''));
  }
  console.log(`▸ app    pid ${dau.app.pid}`);
  console.log(`▸ engine ${dau.engine.map((e) => `pid ${e.pid}`).join(', ') || '(chưa đẻ)'}\n`);
  console.log('  giây      app RSS     engine RSS       tổng');

  const mau = [];
  const t0 = Date.now();
  const in1 = () => {
    const t = timTienTrinh();
    if (!t) return false;
    const app = t.app.rss / 1024;
    const eng = t.engine.reduce((s, e) => s + e.rss, 0) / 1024;
    mau.push({ giay: Math.round((Date.now() - t0) / 1000), app, eng });
    process.stdout.write(`  ${String(mau.at(-1).giay).padStart(4)}  ${co(app).padStart(9)} MB `
      + `${co(eng).padStart(11)} MB ${co(app + eng).padStart(9)} MB\r`);
    return true;
  };
  const tongKet = () => {
    if (mau.length < 2) chet('chưa đủ mẫu — app tắt giữa chừng?');
    const d0 = mau[0];
    const appMax = Math.max(...mau.map((m) => m.app));
    const engMax = Math.max(...mau.map((m) => m.eng));
    console.log('\n\n' + '='.repeat(74));
    console.log(`  mốc đầu   app ${co(d0.app)} MB · engine ${co(d0.eng)} MB`);
    console.log(`  đỉnh      app ${co(appMax)} MB (+${co(appMax - d0.app)}) · `
      + `engine ${co(engMax)} MB (+${co(engMax - d0.eng)})`);
    console.log('='.repeat(74));
    /* ĐỐI CHỨNG DƯƠNG — xem khối đầu file. Engine đứng yên nghĩa là lô chưa hề được nạp
       (chưa kéo ảnh vào, kéo nhầm thư mục, hay app nối vào một engine khác), chứ KHÔNG
       phải «app tiết kiệm bộ nhớ». Số app lúc ấy không nói gì về app. */
    if (engMax - d0.eng < 50) {
      console.log('✗ VỨT LƯỢT NÀY: engine chỉ nhúc nhích '
        + `${co(engMax - d0.eng)} MB — dưới 50 MB thì lô 45 MP CHƯA từng được nạp.`);
      console.log('  Đối chứng dương hỏng ⇒ con số của app không nói gì về app (§C-39 of docs/BAY-NATIVE.md).');
      process.exitCode = 1;
      return;
    }
    console.log(`✓ ĐC dương ĐẠT: engine +${co(engMax - d0.eng)} MB ⇒ lô đã thật sự được nạp.`);
    console.log(`  ⇒ SỐ CẦN GHI: WKWebView (.app) đi từ ${co(d0.app)} MB lên ${co(appMax)} MB `
      + `= +${co(appMax - d0.app)} MB cho lô 45 MP.`);
  };
  process.on('SIGINT', () => { tongKet(); process.exit(); });
  for (let i = 0; i < giay; i += 1) {
    if (!in1()) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  tongKet();
}

const args = process.argv.slice(2);
if (args.includes('--dung-lo')) {
  const n = Number(args[args.indexOf('--dung-lo') + 1]) || 30;
  dungLo(n);
} else {
  const g = Number(args[args.indexOf('--giay') + 1]) || 180;
  await doRss(g);
}
