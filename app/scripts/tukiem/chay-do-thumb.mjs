#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * DỰNG LẠI «Ô ẢNH CLIP NGANG HIỆN SAI» — NGƯỜI LÁI (08/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cùng cơ chế `check:cut:phat:app`: `SKY_SELFTEST=1` ⇒ app lái webview `main` sang
 * `/index.html?kichban=thumb` (`src/cut/tukiem/doThumb.tsx`) rồi nộp JSON qua `tu_kiem_ket_qua`.
 * Trang chỉ ĐO; mọi phán quyết nằm ở đây.
 *
 * FIXTURE — NĂM nguồn TRỘN ngang/dọc, đúng ca Boss («Merge all sources (5)»):
 *   hinh1  1920×1080 NGANG, MỞ ĐẦU BẰNG CÚ FADE TỪ ĐEN — khung đầu gần đen. Đây là mồi cho
 *          nhánh (b): nếu `coNoiDung` (ngưỡng > 4, lấy mẫu mỗi 40 px) để lọt thì ô ảnh của
 *          chính nó sẽ ra một tấm gần đen, và số `lumaTb` phải nói ra điều đó.
 *   hinh2  1080×1920 DỌC   — đối chứng của Boss («size dọc thì ok»).
 *   hinh3  1280×720  NGANG — nguồn ngang thứ hai, không fade.
 *   hinh4  720×1280  DỌC.
 *   hinh5  1920×1080 NGANG.
 *
 * DÙNG:
 *   SKY_THUMB_BIN="app/src-tauri/target/debug/retouch-engine" node app/scripts/tukiem/chay-do-thumb.mjs
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-thumb.mjs
 *   … --giu   giữ sân tạm (fixture + JSON) để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, kiemODoc, kiemXenO, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:thumb:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');

/* `/private/tmp` chứ không `os.tmpdir()`: sổ quyền asset protocol khai `/private/tmp/**` TƯỜNG
   MINH. Một fixture ngoài scope là `asset://` trả 403 — triệu chứng trông y hệt bệnh. */
const SAN = '/private/tmp/sky-thumb-do';
const HAN_GIAY = Number(process.env.SKY_THUMB_TIMEOUT_S || 300);

const NGUON = [
  { ten: 'hinh1', w: 1920, h: 1080, giay: 24, fade: true },
  { ten: 'hinh2', w: 1080, h: 1920, giay: 24, fade: false },
  /* THANG XÁM — SÁU BẬC 4 GIÂY, mỗi bậc một mức sáng KHÁC HẲN nhau (20 · 60 · 100 · 140 · 180 ·
     220 trên 255). Đây là cây thước duy nhất trả lời được câu «ô ảnh này là khung ở GIÂY NÀO»:
     đọc `lumaTb` ra 20 thì nó là khung giây 0-4, ra 140 thì giây 12-16. Với `testsrc2` thì bốn
     khung cách nhau 6 giây có thống kê gần bằng nhau nên không phân biệt được. */
  { ten: 'hinh3', w: 1280, h: 720, giay: 24, thang: true },
  { ten: 'hinh4', w: 720, h: 1280, giay: 24, fade: false },
  { ten: 'hinh5', w: 1920, h: 1080, giay: 24, fade: false },
];

/** Sáu mức xám của thang, theo thứ tự thời gian. */
const BAC_THANG = [0x14, 0x3c, 0x64, 0x8c, 0xb4, 0xdc];

function chet(msg) { throw new Error(msg); }

function ff(args, ten) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${ten}: ${r.stderr || r.error}`);
}

function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  const ra = [];
  for (const n of NGUON) {
    const dich = join(SAN, `${n.ten}-${n.w}x${n.h}${n.fade ? '-fade' : ''}${n.thang ? '-thang' : ''}.mp4`);
    if (!existsSync(dich)) {
      if (n.thang) {
        const bac = n.giay / BAC_THANG.length;
        const vao = [];
        for (const m of BAC_THANG) {
          const hex = m.toString(16).padStart(2, '0');
          vao.push('-f', 'lavfi', '-i', `color=c=0x${hex}${hex}${hex}:s=${n.w}x${n.h}:r=30:d=${bac}`);
        }
        const noi = BAC_THANG.map((_, i) => `[${i}:v]`).join('');
        ff(['-y', '-hide_banner', '-loglevel', 'error', ...vao,
          '-filter_complex', `${noi}concat=n=${BAC_THANG.length}:v=1:a=0[v]`, '-map', '[v]',
          '-c:v', 'h264_videotoolbox', '-b:v', '6M', '-pix_fmt', 'yuv420p', '-g', '30',
          '-movflags', '+faststart', '-t', String(n.giay), dich], dich);
      } else {
        const loc = n.fade ? ['-vf', 'fade=t=in:st=0:d=1.2'] : [];
        ff(['-y', '-hide_banner', '-loglevel', 'error',
          '-f', 'lavfi', '-i', `testsrc2=s=${n.w}x${n.h}:r=30:d=${n.giay}`,
          ...loc,
          '-c:v', 'h264_videotoolbox', '-b:v', '6M', '-pix_fmt', 'yuv420p', '-g', '30',
          '-movflags', '+faststart', '-t', String(n.giay), dich], dich);
      }
    }
    ra.push({ nhanh: n.ten, path: dich });
  }
  return ra;
}

function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_THUMB_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:cut:thumb:app', { bien: ['SKY_THUMB_BIN'],
      goiY: 'Dev: SKY_THUMB_BIN="app/src-tauri/target/debug/retouch-engine" (cần `npm run desktop` đang chạy)' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

async function main() {
  const { bin, app } = timBinary();
  const fixtures = dungFixture();
  bn = inBienNhan('check:cut:thumb:app', app ? 'ban-cai' : 'binary-dev', bin);
  for (const f of fixtures) console.log(`▸ fixture  ${f.nhanh.padEnd(6)} ${f.path} (${(statSync(f.path).size / 1048576).toFixed(1)} MB)`);

  const raJson = join(SAN, 'ket-qua.json');
  rmSync(raJson, { force: true });
  let con = null;
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=thumb',
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(90, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     /index.html?kichban=thumb (hạn ${HAN_GIAY} s)`);
    const log = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    const batDau = Date.now();
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 500));
    return bang(docKetQua(raJson, 'check:cut:thumb:app', (k) => k.pha1, () => {
      console.error(log.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    }));
  } finally {
    giet(con);
    if (!GIU) rmSync(raJson, { force: true });
  }
}

function inLo(ten, ds) {
  console.log(`\n══ ${ten} (${ds.length} ô ảnh) ═══════════════════════════════════════════════`);
  if (!ds.length) { console.log('  (không có ô ảnh nào)'); return; }
  console.log('  nguồn                khung      giây    ô ảnh     tỉ lệ ô/nguồn  nat.   fetch          lumaTb  đỉnh  %đen');
  for (const r of ds) {
    console.log(
      `  ${String(r.ten).slice(0, 20).padEnd(20)} ${String(r.khungNguon).padEnd(10)} ${String(r.giay).padEnd(7)} ${String(r.o).padEnd(9)}`
      + ` ${String(r.tiLeO).padEnd(6)}/${String(r.tiLeNguon).padEnd(6)} ${String(`${r.naturalW}×${r.naturalH}`).padEnd(7)}`
      + ` ${String(r.fetchNoi).slice(0, 14).padEnd(14)} ${String(r.lumaTb).padStart(6)} ${String(r.lumaDinh).padStart(5)} ${String(r.tiLeGanDen).padStart(5)}`,
    );
  }
}

function bang(kq) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  console.log('\n══ DÀN CẢNH ══════════════════════════════════════════════════════════════════');
  for (const n of kq.nguon) console.log(`  ${n.ten.padEnd(28)} ${String(n.khung).padEnd(10)} ${n.doc ? 'DỌC ' : 'NGANG'} ${n.dai}s`);
  console.log(`  clip trên timeline: ${kq.soClip} · thẻ dựng: ${kq.soThe} · zoom ${kq.zoom} · có thanh cuộn: ${kq.coCuon}`);
  console.log(`  bề rộng 8 thẻ đầu (px): ${(kq.theRongPx || []).join(' · ')}   (ngưỡng đeo ảnh: 200 dọc / 232 ngang)`);

  inLo('PHA 1 — ô ảnh khi vừa dựng xong', kq.pha1);
  console.log(`  ⇒ ô có src ĐÃ THU HỒI hoặc fetch hỏng: ${kq.pha1SoODaThuHoi}/${kq.pha1SoO}`);
  console.log(`  ⇒ ô GẦN ĐEN (lumaTb < 6): ${kq.pha1SoOGanDen}/${kq.pha1SoO}`);

  console.log(`\n══ SỨC ÉP LRU ════════════════════════════════════════════════════════════════`);
  console.log(`  trần cache ${kq.tranCache} · xin thêm ${kq.epSoKhoaXin} khoá`);
  console.log(`  objectURL trước ép: tạo ${kq.urlTruocEp.daTao} · nhả ${kq.urlTruocEp.daNha} · đang sống ${kq.urlTruocEp.dangSong}`);
  console.log(`  objectURL sau  ép: tạo ${kq.urlSauEp.daTao} · nhả ${kq.urlSauEp.daNha} · đang sống ${kq.urlSauEp.dangSong}`);

  inLo('PHA 2 — CHÍNH những ô ấy sau khi cache vượt trần', kq.pha2);
  console.log(`  ⇒ ô có src ĐÃ THU HỒI hoặc fetch hỏng: ${kq.pha2SoODaThuHoi}/${kq.pha2SoO}`);
  console.log(`  ⇒ ô GẦN ĐEN (lumaTb < 6): ${kq.pha2SoOGanDen}/${kq.pha2SoO}`);

  console.log('\n══ PHÁN ═══════════════════════════════════════════════════════════════════════');
  const phep = [];
  const P = (ten, ok, chiTiet = '') => phep.push({ ten, ok, chiTiet });

  P(`có ô ảnh để hỏi (${kq.pha1SoO} ô, ${kq.soThe} thẻ)`, kq.pha1SoO > 0,
    'không ô nào lên DOM — dàn cảnh hỏng, mọi số dưới đây vô nghĩa');

  /* ── ① MỖI CLIP MỘT KHUNG CỦA CHÍNH NÓ — đọc bằng THANG XÁM, không bằng lập luận ────────
     Bốn clip ở giây 0/6/12/18 rơi vào bốn bậc khác nhau (20 · 60 · 180 · 180 → thực đo sau nén
     19 · 68 · 150 · 188). Bản HỎNG cho CẢ BỐN = 19,06: mọi clip thừa kế khung của clip đầu.
     ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT trên chính máy đo này, trước bản sửa 08/09. */
  const thang = kq.pha1.filter((r) => String(r.ten).includes('thang')).sort((a, b) => a.giay - b.giay);
  P(`thang xám lên đủ bốn clip (đo ${thang.length})`, thang.length >= 4);
  if (thang.length >= 4) {
    const luma = thang.map((r) => r.lumaTb);
    let tang = true;
    for (let i = 1; i < luma.length; i += 1) if (!(luma[i] - luma[i - 1] >= 20)) tang = false;
    P(`mỗi clip đeo khung CỦA CHÍNH NÓ — độ sáng tăng theo giây (${luma.join(' → ')})`, tang,
      'các clip đang dùng chung một khung: cú seek chưa về đích mà đã chụp');
  }

  /* ── ② KHÔNG Ô NÀO TRÊN MÀN TRỎ VÀO blob: URL ĐÃ THU HỒI ────────────────────────────── */
  P(`pha 1 — không ô nào trỏ vào URL đã chết (${kq.pha1SoODaThuHoi}/${kq.pha1SoO})`, kq.pha1SoODaThuHoi === 0);
  /* HỎI «CÒN Ô NÀO ĐỂ HỎI KHÔNG» TRƯỚC. Một lượt chạy 08/09 trả pha 2 = 0/0 — thẻ đã co dưới
     ngưỡng đeo ảnh nên `<img>` rời DOM — và phép dưới xanh mà KHÔNG đo gì. Đó đúng là kiểu cổng
     mù mà cả mũi này sinh ra để chữa, nên nó phải là một phép ĐỎ, không phải một chỗ trống. */
  P(`pha 2 còn ô ảnh để hỏi (${kq.pha2SoO} ô)`, kq.pha2SoO > 0,
    'mọi <img> đã rời DOM trước khi ép — phép LRU bên dưới sẽ xanh oan');
  P(`pha 2 (sau khi cache vượt trần ${kq.tranCache}) — không ô nào trỏ vào URL đã chết (${kq.pha2SoODaThuHoi}/${kq.pha2SoO})`,
    kq.pha2SoODaThuHoi === 0, 'LRU vừa thu hồi một URL mà thẻ đang bày');
  P('sức ép LRU có thật (đã nhả bớt ô)', kq.urlSauEp.daNha > kq.urlTruocEp.daNha);

  /* ── ③ HÌNH HỌC Ô ẢNH — giữ bản sửa 07/09 khỏi hồi quy ─────────────────────────────── */
  /* ĐỐI CHỨNG THƯỚC (R09, 24/09): ô của nguồn DỌC 9:16 phải đo ra ≈ 0,5625. Thước cũ đọc chữ CSS `'100%'` ⇒ 1,0 ở
     mọi ô ⇒ phép này ĐỎ — nên nó đứng TRƯỚC phép hình học: không qua đối chứng thì phép dưới không chứng minh gì. */
  const oDoc = kiemODoc(kq.pha1);
  P(`đối chứng thước: ô ảnh nguồn DỌC đo ra ≈ tỉ lệ nguồn (${oDoc.doc} ô dọc, ±0,03)`, oDoc.ok, oDoc.lyDo);
  const lech = kq.pha1.filter((r) => !(r.tiLeNguon > 0) || Math.abs(r.tiLeO - r.tiLeNguon) / r.tiLeNguon > 0.02);
  P(`ô ảnh đúng tỉ lệ nguồn ở mọi ô (lệch quá 2%: ${lech.length}/${kq.pha1SoO})`, lech.length === 0);
  /* ── ④ KHUNG KHÔNG BỊ XÉN — đọc từ điểm ảnh đang bày (25/09) ─────────────────────────────────
     Hộp đúng tỉ lệ vẫn chưa đủ: `cover` trên một ảnh khác tỉ lệ vẫn xén. `kiemXenO` tính phần khung HIỆN RA từ
     `objectFit` + `naturalW/H` + tỉ lệ hộp, và đòi ảnh chụp cùng tỉ lệ NGUỒN. Bản 2.7 (hộp 99×62 / 25×62, cover) ĐỎ ở
     đây: hiện 0,90 / 0,72 khung — đối chứng chạy trong `check:tukiem` (e). */
  const xen = kiemXenO(kq.pha1);
  P(`không ô nào XÉN hay GIÃN khung nguồn (${xen.hong.length}/${xen.soO} ô hỏng)`, xen.ok, xen.lyDo);

  console.log('');
  let do_ = 0;
  for (const x of phep) {
    console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ok ? '' : ` — ${x.chiTiet}`}`);
    if (!x.ok) do_ += 1;
  }
  /* KHUNG ĐẦU GẦN ĐEN KHÔNG PHẢI MỘT PHÉP — nó là một con số để Boss quyết.
     `coNoiDung` nhận mọi khung có một điểm sáng hơn 4/255; một nguồn mở màn bằng fade từ đen cho
     ô ảnh `lumaTb` 2,89 · đỉnh 5,8 · 100% điểm dưới 8. Đó là KHUNG ĐẦU THẬT của clip ấy, nên siết
     ngưỡng là đánh đổi: mọi cảnh tối thật cũng mất ô ảnh. In ra, không tự quyết. */
  console.log(`\n  (i) ô có khung đầu gần đen: ${kq.pha1SoOGanDen}/${kq.pha1SoO} — khung THẬT của clip, không phải lỗi nạp ảnh`);
  console.log(`\ncheck:cut:thumb:app — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
  return do_;
}

main()
  .then((n) => { if (n) process.exitCode = 1; })
  .catch((e) => { console.error(String(e.message || e)); process.exitCode = 1; });
