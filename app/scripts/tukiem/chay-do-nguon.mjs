#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * TRẦN SỐ NGUỒN CÓ THẬT KHÔNG — NGƯỜI LÁI (08/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss: «app chỉ cho tối đa 6 source, tôi không muốn giới hạn như vậy». `MAX_SOURCES = 6` trong
 * `src/cut/store/sources.ts` TỰ KHAI là một con số đặt tạm chưa đo. Đây là phép đo.
 *
 * Cùng cơ chế `check:cut:thumb:app`: `SKY_SELFTEST=1` ⇒ app lái webview `main` sang
 * `/index.html?kichban=nguon` (`src/cut/tukiem/doNguon.tsx`) rồi nộp JSON qua `tu_kiem_ket_qua`.
 * Trang chỉ ĐO; mọi phán quyết nằm ở đây.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO RAM: VÌ SAO PHẢI RÌNH PID MỚI, KHÔNG PHẢI ĐỌC RSS CỦA TIẾN TRÌNH APP
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Trên macOS, WKWebView chạy nội dung trong tiến trình `com.apple.WebKit.WebContent` RIÊNG, và
 * tiến trình ấy có `ppid = 1` (launchd) chứ không phải app. Đọc RSS của app là đọc phần vỏ Rust —
 * chỗ đó gần như không nhúc nhích dù webview nuốt 3 GB. Nên: chụp danh sách pid WebKit TRƯỚC khi
 * spawn, pid nào MỚI mọc lên sau đó là của lượt đo này.
 *
 * Cách ấy vẫn có thể vơ nhầm (Boss mở thêm một app WebKit khác đúng lúc), nên nó KHÔNG được tin
 * suông: trang đo cuối lượt phồng 256 MB có chạm trang, và người lái phải THẤY con số ấy. Không
 * thấy ⇒ đang đo nhầm tiến trình ⇒ vứt cả lượt (đối chứng dương DC3).
 *
 * DÙNG:
 *   SKY_NGUON_BIN="app/src-tauri/target/debug/retouch-engine" node app/scripts/tukiem/chay-do-nguon.mjs
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-nguon.mjs
 *   … --giu   giữ sân tạm (fixture + JSON) để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:nguon:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');

/* `/private/tmp` chứ không `os.tmpdir()`: sổ quyền asset protocol khai `/private/tmp/**` TƯỜNG
   MINH. Fixture ngoài scope là `asset://` trả 403 — triệu chứng trông y hệt bệnh. */
const SAN = '/private/tmp/sky-nguon-do';
const SO_NGUON = 96;
const HAN_GIAY = Number(process.env.SKY_NGUON_TIMEOUT_S || 900);

function chet(msg) { throw new Error(msg); }

function ff(args, ten) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${ten}: ${r.stderr || r.error}`);
}

/** 48 nguồn, trộn ngang/dọc, mỗi nguồn một nội dung khác — ô ảnh phải phân biệt được. */
function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  const ra = [];
  for (let i = 0; i < SO_NGUON; i += 1) {
    const doc = i % 4 === 3;
    const w = doc ? 1080 : 1920;
    const h = doc ? 1920 : 1080;
    const nhanh = `n${String(i).padStart(2, '0')}`;
    const dich = join(SAN, `${nhanh}-${w}x${h}.mp4`);
    if (!existsSync(dich)) {
      ff(['-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `testsrc2=s=${w}x${h}:r=30:d=10`,
        '-c:v', 'h264_videotoolbox', '-b:v', '4M', '-pix_fmt', 'yuv420p', '-g', '30',
        '-movflags', '+faststart', '-t', '10', dich], dich);
    }
    ra.push({ nhanh, path: dich });
  }
  return ra;
}

function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_NGUON_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:cut:nguon:app', { bien: ['SKY_NGUON_BIN'],
      goiY: 'Dev: SKY_NGUON_BIN="app/src-tauri/target/debug/retouch-engine" (cần `npm run desktop` đang chạy)' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

/** Ảnh chụp mọi tiến trình: pid → { rss (KB), lenh }. */
function chupTienTrinh() {
  const r = spawnSync('ps', ['-axo', 'pid=,rss=,comm='], { encoding: 'utf8', maxBuffer: 8 << 20 });
  const m = new Map();
  for (const dong of (r.stdout || '').split('\n')) {
    const t = dong.trim();
    if (!t) continue;
    const khop = /^(\d+)\s+(\d+)\s+(.*)$/.exec(t);
    if (!khop) continue;
    m.set(Number(khop[1]), { rss: Number(khop[2]), lenh: khop[3] });
  }
  return m;
}

const LA_WEBKIT = (lenh) => /WebKit\.(WebContent|GPU|Networking)/.test(lenh);

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:cut:nguon:app', app ? 'ban-cai' : 'binary-dev', bin);
  console.log(`▸ binary   ${bin}`);
  if (!app) console.log('⚠ KHÔNG chạy trên bản .app (SKY_NGUON_BIN) — WKWebView và asset protocol vẫn thật');
  console.log(`▸ fixture  dựng/kiểm ${SO_NGUON} nguồn tại ${SAN} …`);
  const fixtures = dungFixture();
  const tongMB = fixtures.reduce((s, f) => s + statSync(f.path).size, 0) / 1048576;
  console.log(`▸ fixture  ${fixtures.length} file · ${tongMB.toFixed(0)} MB tổng`);

  /* CHỤP TRƯỚC — mọi pid WebKit đang sống lúc này là của NGƯỜI KHÁC (app dev Boss đang mở). */
  const truoc = chupTienTrinh();
  const webKitCu = new Set([...truoc.entries()].filter(([, v]) => LA_WEBKIT(v.lenh)).map(([k]) => k));
  console.log(`▸ ram      ${webKitCu.size} tiến trình WebKit đã sống từ trước — sẽ KHÔNG tính vào phép đo`);

  const raJson = join(SAN, 'ket-qua.json');
  rmSync(raJson, { force: true });
  let con = null;
  const chuoi = []; // { t, rssApp, rssWeb, pidWeb }
  let dongHo = null;
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=nguon',
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 30)),
    };
    console.log(`▸ chạy     /index.html?kichban=nguon (hạn ${HAN_GIAY} s)`);
    const log = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });

    const pidApp = con.pid;
    /* KHÔNG ĐOÁN PID — GHI HẾT, RỒI NHẬN RA SAU. Hai lượt đo 08/09 đã chết vì mẹo đoán: «pid
       WebKit mới mọc là của tôi» vơ nhầm bộ tiến trình của app dev Boss đang mở, đọc ra 1250 MB
       ở 6 nguồn và DC3 ra −24 MB. Ở đây chỉ ghi RSS của MỌI tiến trình WebKit chưa có từ trước,
       theo pid; việc khoá vào đúng pid nào là của lượt đo để cho cú HIỆU CHUẨN quyết (xem `bang`):
       trang phồng 256 MB, pid nào phình theo thì pid ấy là của trang. */
    dongHo = setInterval(() => {
      const nay = chupTienTrinh();
      const theoPid = {};
      for (const [pid, v] of nay) {
        if (pid === pidApp) continue;
        if (!LA_WEBKIT(v.lenh) || webKitCu.has(pid)) continue;
        theoPid[pid] = v.rss / 1024;
      }
      chuoi.push({ t: Date.now(), rssApp: (nay.get(pidApp)?.rss ?? 0) / 1024, theoPid });
    }, 250);

    const batDau = Date.now();
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 500));
    return bang(docKetQua(raJson, 'check:cut:nguon:app', (k) => k.moc, () => {
      console.error(log.join('').slice(-4000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    }), chuoi);
  } finally {
    if (dongHo) clearInterval(dongHo);
    giet(con);
    if (!GIU) rmSync(raJson, { force: true });
  }
}

/** RSS lớn nhất của app (vỏ Rust) trong khoảng [t0, t1]. */
function rssAppTrong(chuoi, t0, t1) {
  const trong = chuoi.filter((x) => x.t >= t0 && x.t <= t1);
  return trong.length ? Math.max(...trong.map((x) => x.rssApp)) : null;
}

/** RSS lớn nhất của RIÊNG bộ pid đã hiệu chuẩn, trong khoảng [t0, t1]. */
function rssWebTrong(chuoi, t0, t1, pidCua) {
  const trong = chuoi.filter((x) => x.t >= t0 && x.t <= t1);
  if (!trong.length) return null;
  return Math.max(...trong.map((x) => pidCua.reduce((s, p) => s + (x.theoPid[p] ?? 0), 0)));
}

/**
 * HIỆU CHUẨN — nhận ra tiến trình WebContent CỦA LƯỢT ĐO NÀY bằng tín hiệu 256 MB mà trang phát.
 * Trả `[]` khi không pid nào đáp: khi ấy mọi số RAM phải vứt, và DC3 sẽ đỏ vì đúng lý do đó.
 */
function hieuChuan(chuoi, d3) {
  const nen = chuoi.filter((x) => x.t >= d3.tPhongLen - 5000 && x.t < d3.tPhongLen);
  const phong = chuoi.filter((x) => x.t >= d3.tPhongLen && x.t <= d3.tPhongHet);
  if (!nen.length || !phong.length) return { pid: [], tang: {} };
  const pids = new Set();
  for (const x of [...nen, ...phong]) for (const p of Object.keys(x.theoPid)) pids.add(p);
  const tang = {};
  const nhan = [];
  for (const p of pids) {
    const a = Math.min(...nen.map((x) => x.theoPid[p] ?? Infinity));
    const b = Math.max(...phong.map((x) => x.theoPid[p] ?? 0));
    if (!Number.isFinite(a)) continue;
    tang[p] = b - a;
    if (b - a >= 150) nhan.push(p);
  }
  return { pid: nhan, tang };
}

function bang(kq, chuoi) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  const phep = [];
  const P = (ten, ok, chiTiet = '') => phep.push({ ten, ok, chiTiet });

  console.log('\n══ ĐỐI CHỨNG DƯƠNG ═══════════════════════════════════════════════════════════');
  P(`DC1 · rAF có bắn (${kq.demRaf} khung / 500 ms)`, kq.demRaf > 0,
    'cửa sổ không được composite (§C-39 of docs/BAY-NATIVE.md) — mọi số nhịp vẽ vô nghĩa');
  console.log(`  DC1 rAF: ${kq.demRaf} khung trong 500 ms`);

  const dc2 = (kq.moc || []).map((m) => m.nhip.dc2KhungDot);
  P(`DC2 · thước nhịp THẤY cú đốt 150 ms ở mọi mốc (${dc2.map((x) => `${x}ms`).join(' · ')})`,
    dc2.length > 0 && dc2.every((x) => x >= 120),
    'thước nhịp mù — nó không nhìn thấy một cú kẹt 150 ms thì cũng không thấy cú kẹt thật');

  const d3 = kq.dc3 || {};
  const hc = hieuChuan(chuoi, d3);
  const pidCua = hc.pid;
  console.log(`  DC3 phồng ${d3.mb} MB — mức phình của TỪNG tiến trình WebKit ứng viên:`);
  for (const [p, t] of Object.entries(hc.tang).sort((a, b) => b[1] - a[1])) {
    console.log(`      pid ${p}: ${t >= 0 ? '+' : ''}${t.toFixed(0)} MB ${pidCua.includes(p) ? '← LÀ CỦA TRANG ĐO' : ''}`);
  }
  P(`DC3 · nhận ra được tiến trình của trang đo qua tín hiệu ${d3.mb} MB (${pidCua.length} pid)`,
    pidCua.length > 0,
    'không pid WebKit nào phình theo cú cấp phát của trang ⇒ thước RAM mù ⇒ mọi số RAM là rác');

  console.log('\n══ SỐ ĐO THEO SỐ NGUỒN ═══════════════════════════════════════════════════════');
  console.log('   N   nguồn  clip   thẻ  <video>  ô ảnh |  I/O ms  store ms  vẽ lại ms  dựng TL ms | nhịp p50/p95/đỉnh  khung rơi | RSS web MB  RSS app MB');
  for (const m of kq.moc) {
    const rWeb = pidCua.length ? rssWebTrong(chuoi, m.tMoc, m.tMocHet, pidCua) : null;
    const rApp = rssAppTrong(chuoi, m.tMoc, m.tMocHet);
    console.log(
      `  ${String(m.n).padStart(2)}  ${String(m.soNguon).padStart(5)} ${String(m.soClip).padStart(5)} ${String(m.soThe).padStart(5)}`
      + ` ${String(m.soVideo).padStart(7)} ${String(m.soAnh).padStart(6)} |`
      + ` ${String(m.msIO).padStart(7)} ${String(m.msStore).padStart(9)} ${String(m.msVeLaiSauKhiThem).padStart(10)} ${String(m.msDungLaiTimeline).padStart(11)} |`
      + ` ${String(m.nhip.p50).padStart(6)}/${String(m.nhip.p95).padStart(6)}/${String(m.nhip.dinh).padStart(6)} ${String(m.nhip.khungRoi).padStart(10)} |`
      + ` ${(rWeb === null ? '?' : rWeb.toFixed(0)).padStart(10)} ${(rApp === null ? '?' : rApp.toFixed(0)).padStart(11)}`,
    );
  }
  const sc = kq.sauCat;
  if (sc) {
    console.log(`\n══ SAU KHI CẮT (ca THẬT: mỗi nguồn vài clip) ═════════════════════════════════`);
    const rWeb = pidCua.length ? rssWebTrong(chuoi, sc.tMoc, sc.tMocHet, pidCua) : null;
    console.log(`  ${sc.soNguon} nguồn · ${sc.soClip} clip · ${sc.soThe} thẻ · ${sc.soVideo} <video>`
      + ` | dựng lại timeline ${sc.msDungLaiTimeline} ms`
      + ` | nhịp ${sc.nhip.p50}/${sc.nhip.p95}/${sc.nhip.dinh} ms · ${sc.nhip.khungRoi} khung rơi`
      + ` | RSS web ${rWeb === null ? '?' : rWeb.toFixed(0)} MB`);
    P(`DC2 (sau cắt) · thước nhịp thấy cú đốt 150 ms (${sc.nhip.dc2KhungDot} ms)`, sc.nhip.dc2KhungDot >= 120,
      'thước mù ⇒ số nhịp sau cắt phải vứt');
    P(`cuộn ${sc.soClip} clip trên ${sc.soNguon} nguồn không rơi khung (rơi ${sc.nhip.khungRoi}/${sc.nhip.soKhung})`,
      sc.nhip.khungRoi <= Math.ceil(sc.nhip.soKhung * 0.05),
      'timeline đã giật ở mức tải này — đây là một trần THẬT, phải nói con số cho Boss');
  }
  console.log(`\n  đường nạp đã dùng: ${kq.moc[kq.moc.length - 1]?.duong ?? '?'}`);
  console.log(`  <video> còn sống sau khi gỡ Timeline: ${kq.videoSauGo}`);

  /* ── PHÉP: có trần vật lý nào không ────────────────────────────────────────────────────── */
  const m6 = kq.moc.find((m) => m.n === 6);
  const mMax = kq.moc[kq.moc.length - 1];
  if (m6 && mMax) {
    const rss6 = pidCua.length ? rssWebTrong(chuoi, m6.tMoc, m6.tMocHet, pidCua) : null;
    const rssMax = pidCua.length ? rssWebTrong(chuoi, mMax.tMoc, mMax.tMocHet, pidCua) : null;
    if (rss6 !== null && rssMax !== null) {
      const moiNguon = (rssMax - rss6) / (mMax.n - m6.n);
      console.log(`\n  ⇒ RAM mỗi nguồn thêm vào (6 → ${mMax.n}): ${moiNguon.toFixed(1)} MB/nguồn`);
    }
    console.log(`  ⇒ số thẻ <video> sống: ${m6.soVideo} ở 6 nguồn → ${mMax.soVideo} ở ${mMax.n} nguồn`
      + ` (${m6.soVideo === mMax.soVideo ? 'KHÔNG đổi theo số nguồn' : 'TĂNG theo số nguồn'})`);
  }

  P('số thẻ <video> KHÔNG tăng theo số nguồn (WebKit chỉ giữ khe preview)',
    !!(m6 && mMax) && m6.soVideo === mMax.soVideo,
    'mỗi nguồn đẻ thêm một <video> ⇒ trần thật nằm ở số phần tử media WebKit cho sống');
  P(`nhịp cuộn ở ${mMax?.n} nguồn không tệ hơn 6 nguồn quá 2 lần (p95 ${m6?.nhip.p95} → ${mMax?.nhip.p95} ms)`,
    !!(m6 && mMax) && mMax.nhip.p95 <= Math.max(24, m6.nhip.p95 * 2),
    'cuộn timeline đã nặng hẳn — đây là một trần THẬT, phải nói con số cho Boss');
  P(`dựng lại timeline ở ${mMax?.n} nguồn dưới 1 giây (${mMax?.msDungLaiTimeline} ms)`,
    !!mMax && mMax.msDungLaiTimeline >= 0 && mMax.msDungLaiTimeline < 1000,
    'mở một dự án nhiều nguồn đã chậm thấy được');
  /* Nền = thẻ `<video>` worker singleton của `thumbnailService` (gắn thẳng vào body, không thuộc
     `<Timeline>`). Câu hỏi đúng là «có VỀ LẠI nền không», không phải «có về 0 không». */
  /* `thumbnailService` dựng LƯỜI đúng MỘT thẻ `<video>` worker gắn thẳng vào body — nó không
     thuộc `<Timeline>` nên không chết theo cú unmount, và nó KHÔNG nhân theo số nguồn. Câu hỏi
     đúng là «có phần tử media nào nhân theo N không», không phải «có về 0 không». */
  P(`không rò <video> theo số nguồn (nền ${kq.videoNen} · sau gỡ ${kq.videoSauGo} — worker thumbnail là 1 singleton)`,
    kq.videoSauGo <= kq.videoNen + 1, `còn ${kq.videoSauGo} thẻ sau khi gỡ`);

  console.log('\n══ PHÁN ══════════════════════════════════════════════════════════════════════');
  let do_ = 0;
  for (const x of phep) {
    console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ok ? '' : ` — ${x.chiTiet}`}`);
    if (!x.ok) do_ += 1;
  }
  console.log(`\ncheck:cut:nguon:app — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
  return do_;
}

main().then(
  (do_) => process.exit(do_ > 0 ? 1 : 0),
  (e) => { console.error(`\n✗ ${e.message}`); process.exit(2); },
);
