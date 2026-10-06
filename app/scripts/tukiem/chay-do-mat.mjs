#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỜI LÁI MŨI DO-3 · «MẮT THẤY GÌ» — đo cảm giác giật của dải filmstrip (09/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cùng cơ chế `chay-do-thumb.mjs`: `SKY_SELFTEST=1` ⇒ binary lái webview `main` sang trang đo rồi
 * nộp JSON qua `tu_kiem_ket_qua`. KHÁC một điểm và nó quan trọng: trang đo KHÔNG nằm trong
 * `src/`, mà là `app/scripts/tukiem/do-mat.html` — Vite dev phục vụ nó ở `/scripts/tukiem/…` và
 * biến đổi cả `.tsx` lẫn import bare, nên trang dựng được `<Filmstrip>` THẬT mà không phải thêm
 * một dòng nào vào mã sản phẩm.
 *
 * ⚠ CHỈ CHẠY ĐƯỢC KHI `npm run desktop` (vite 5174) ĐANG SỐNG — trang đo lấy từ dev server. Số đo là số DEV; có
 *   `SKY_APP_PATH` (hay `SKY_DOMAT_BIN` trỏ vào một `.app`) thì trả `⊘ KHÔNG PHẢI BẢN CÀI` (mã 4) — R09, `_nguoilai.mjs`.
 *
 * DÙNG:
 *   node app/scripts/tukiem/chay-do-mat.mjs
 *   SKY_DOMAT_BIN=… node app/scripts/tukiem/chay-do-mat.mjs      (đường binary khác)
 *   … --giu   giữ JSON để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { giet, inBienNhan, nguoiLaiTrangDev, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

/* R09 (24/09): trang đo này CHỈ vite dev phục vụ — có `SKY_APP_PATH` (hay binary của một `.app`) ⇒ `⊘ KHÔNG PHẢI
   BẢN CÀI` mã 4, không bao giờ ✓/✗ của bản cài. Lượt 2.6 từng đọc số DEV thành số bản cài vì người lái lờ biến ấy. */
const BIN_DEV = nguoiLaiTrangDev('do:mat', { trang: '/scripts/tukiem/do-mat.html', bien: ['SKY_DOMAT_BIN'] });
/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
chanManHinhKhoa('do:mat'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const SAN = '/private/tmp/sky-domat';
const HAN_GIAY = Number(process.env.SKY_DOMAT_TIMEOUT_S || 420);

/* NĂM NGUỒN, TRỘN KHỔ — trong đó MỘT nguồn 4K, vì con số «47 ms/ô» của repo đo trên chính clip
   4K của studio, và vì đó là ca Boss đang dùng. `testsrc2` có nhiễu và chữ chạy nên mỗi giây là
   một khung khác hẳn — không có nguy cơ «hai ô giống nhau» làm nhiễu phép đếm ô. */
const NGUON = [
  { nhanh: 'a-4k', w: 3840, h: 2160, giay: 20 },
  { nhanh: 'b-1080', w: 1920, h: 1080, giay: 20 },
  { nhanh: 'c-doc', w: 1080, h: 1920, giay: 20 },
  { nhanh: 'd-720', w: 1280, h: 720, giay: 20 },
  { nhanh: 'e-1080', w: 1920, h: 1080, giay: 20 },
];

function chet(msg) { throw new Error(msg); }

function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  return NGUON.map((n) => {
    const dich = join(SAN, `${n.nhanh}-${n.w}x${n.h}.mp4`);
    if (!existsSync(dich)) {
      const r = spawnSync(FFMPEG, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `testsrc2=s=${n.w}x${n.h}:r=30:d=${n.giay}`,
        '-c:v', 'h264_videotoolbox', '-b:v', n.w >= 3840 ? '24M' : '8M',
        '-pix_fmt', 'yuv420p', '-g', '30', '-movflags', '+faststart',
        '-t', String(n.giay), dich,
      ], { encoding: 'utf8' });
      if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${n.nhanh}: ${r.stderr || r.error}`);
    }
    return { nhanh: n.nhanh, path: dich, tiLe: n.w / n.h };
  });
}

function timBinary() {
  const p = BIN_DEV;
  if (!existsSync(p)) chet(`không thấy binary ${p} — cần \`npm run desktop\` đã dựng ít nhất một lần`);
  return p;
}

async function chacVite() {
  const r = await fetch('http://localhost:5174/scripts/tukiem/do-mat.html').catch(() => null);
  if (!r || !r.ok) {
    chet('vite 5174 không phục vụ /scripts/tukiem/do-mat.html — `npm run desktop` phải đang chạy');
  }
}

function so(x, d = '—') { return x === null || x === undefined ? d : x; }

function bang(kq) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  const m = kq.moiTruong;
  console.log('\n══ MÔI TRƯỜNG ═════════════════════════════════════════════════════════════════');
  console.log(`  bản ${m.ban} · release=${m.release} · màn ${m.man} · dpr ${m.dpr} · visibility=${m.hien}`);
  console.log(`  ${String(m.ua).slice(0, 110)}`);
  console.log(`  dàn cảnh: ${kq.danCanh.SO_CLIP} clip × ${kq.danCanh.DAI_CLIP_S}s · cửa sổ ${kq.danCanh.CUA_SO_PX}px · dải cao ${kq.danCanh.CAO_DAI_PX}px`);

  const d = kq.doiChung;
  console.log('\n══ ĐỐI CHỨNG DƯƠNG (ra 0 ⇒ VỨT CẢ LƯỢT) ═══════════════════════════════════════');
  console.log(`  PC-1 nhịp rảnh          rAF ${d.nhipRanh.fpsRaf}/s · timer ${d.nhipRanh.fpsTimer}/s`);
  console.log(`  PC-2 chèn vòng bận 300ms rAF ${d.nhipBan.fpsRaf}/s · timer ${d.nhipBan.fpsTimer}/s · khe rAF max ${d.nhipBan.kheRafMax} ms`);
  console.log(`  PC-3 thước dịch chuyển   bắt được ${d.thuocDich.lechMax} px trên ${d.thuocDich.soLech} nhân chứng (chèn khối 24 px)`);

  const phep = [];
  const P = (ten, ok, chiTiet = '') => phep.push({ ten, ok, chiTiet });
  P(`PC-1 rAF có chạy (${d.nhipRanh.fpsRaf}/s)`, d.nhipRanh.fpsRaf > 20,
    'cửa sổ KHÔNG được composite — §C-39 of docs/BAY-NATIVE.md, mọi số nhịp vẽ dưới đây vô nghĩa');
  P(`PC-1 rAF và timer khớp nhau (${d.nhipRanh.fpsRaf} vs ${d.nhipRanh.fpsTimer})`,
    Math.abs(d.nhipRanh.fpsRaf - d.nhipRanh.fpsTimer) / Math.max(1, d.nhipRanh.fpsTimer) < 0.25,
    'hai nhịp lệch nhau ⇒ môi trường đo sai');
  P('PC-2 vòng bận LÀM TỤT cả hai nhịp', d.nhipBan.fpsRaf < d.nhipRanh.fpsRaf * 0.92
    && d.nhipBan.fpsTimer < d.nhipRanh.fpsTimer * 0.92,
    'bộ đếm không nhạy với việc chặn luồng chính ⇒ số ③ vô nghĩa');
  P(`PC-3 thước dịch chuyển bắt được cú chèn 24 px (${d.thuocDich.lechMax})`,
    d.thuocDich.lechMax >= 20, 'thước dịch chuyển hỏng ⇒ số ② vô nghĩa');

  const inLap = (ten, l) => {
    console.log(`\n══ ${ten} ═══════════════════════════════════════════════════════`);
    console.log(`  số ô trên dải (DOM đếm)          ${l.soO}`);
    console.log(`  ô ĐẦU TIÊN có hình               ${so(l.tODau)} ms`);
    console.log(`  một NỬA số ô có hình             ${so(l.t50)} ms`);
    console.log(`  KHÔNG CÒN Ô TRỐNG                ${so(l.tDay)} ms      (còn trống lúc hết hạn: ${l.conTrong})`);
    console.log(`  thẻ CUỐI có hình đầu tiên        ${so(l.tTheCuoiCoHinh)} ms`);
    console.log(`  giá MỘT Ô  tb ${so(l.giaOTb)} ms · trung vị ${so(l.giaOTrungVi)} ms · p90 ${so(l.giaOP90)} ms`);
    console.log(`  dịch chuyển tối đa của nhân chứng ${l.dichMax} px${l.dichTen ? ` (${l.dichTen})` : ''} · số nhân chứng lệch ${l.dichSoNhanChung}`);
  };

  inLap('① LÔ-1 · LẤP DẢI, MỘT NGUỒN, CACHE LẠNH (zoom gần, pps 60)', kq.lo.motNguon);
  inLap('① LÔ-2 · CHÍNH DẢI ẤY, CACHE ẤM (đối chứng dương)', kq.lo.amLai);
  inLap('① LÔ-3 · LẤP DẢI, NĂM NGUỒN TRỘN, CACHE LẠNH (zoom gần)', kq.lo.namNguon);

  console.log('\n══ ① A/B THUẦN — CÙNG SỐ Ô, CHỈ ĐỔI SỐ NGUỒN (zoom xa, pps 18) ═══════════════');
  const xa1 = kq.lo.xaMotNguon; const xa5 = kq.lo.xaNamNguon;
  console.log(`  MỘT nguồn  : ${xa1.soO} ô · ô đầu ${so(xa1.tODau)} ms · đầy ${so(xa1.tDay)} ms · giá/ô trung vị ${so(xa1.giaOTrungVi)} ms`);
  console.log(`  NĂM nguồn  : ${xa5.soO} ô · ô đầu ${so(xa5.tODau)} ms · đầy ${so(xa5.tDay)} ms · giá/ô trung vị ${so(xa5.giaOTrungVi)} ms`);
  console.log(`  ô đầu tiên của TỪNG thẻ (ms): ${JSON.stringify(xa5.theDau)}`);
  if (xa1.tDay !== null && xa5.tDay !== null) {
    console.log(`  ⇒ CHÊNH LỆCH DO ĐỔI NGUỒN: ${xa5.tDay - xa1.tDay} ms cho ${Math.max(0, Math.min(5, kq.danCanh.SO_CLIP) - 1)} cú đổi`);
  }

  console.log('\n══ ③ NHỊP VẼ — BÓC DẦN BỐN CẢNH CUỘN ════════════════════════════════════════');
  const n0 = kq.lo.nen; const c = kq.lo.cuon;
  console.log('  cảnh                                 rAF/s   timer/s   khe rAF dài nhất');
  const dongNhip = (ten, n) => console.log(`  ${ten.padEnd(36)} ${String(n.fpsRaf).padEnd(7)} ${String(n.fpsTimer).padEnd(9)} ${n.kheRafMax} ms`);
  dongNhip('nền — đứng yên, không dải', n0);
  dongNhip('③a CUỘN, không dải nào', c.khongDai);
  dongNhip('③b CUỘN, dải ĐÃ ẤM (1 nguồn)', c.am);
  dongNhip('③c CUỘN, dải LẠNH (1 nguồn)', c.lanh1);
  dongNhip('③d CUỘN, dải LẠNH (5 nguồn) ← ca Boss', c.lanh5);
  dongNhip('③e ZOOM một bát độ, LẠNH (5 nguồn)', kq.lo.zoomLanh.nhip);
  dongNhip('③f ZOOM một bát độ, ĐÃ ẤM (1 nguồn)', kq.lo.zoomAm.nhip);

  console.log('\n══ ④ ZOOM DÙNG LẠI ĐƯỢC BAO NHIÊU ═══════════════════════════════════════════');
  for (const [ten, z] of [['LẠNH 5 nguồn', kq.lo.zoomLanh], ['ĐÃ ẤM 1 nguồn', kq.lo.zoomAm]]) {
    console.log(`  ${ten.padEnd(16)} ô gặp trong lúc zoom ${z.soOGapTrongZoom} · phải giải mã lại ${z.soOPhaiGiaiMaLai} · dùng lại ${z.tiLeDungLai === null ? '—' : `${(z.tiLeDungLai * 100).toFixed(0)} %`}`);
  }

  console.log('\n══ BÓC GIÁ MỘT Ô — THƯỚC ĐỘC LẬP, KHÔNG QUA `thumbnailService` ══════════════');
  console.log('  nguồn      meta (đổi nguồn)   seek×5 (ms)                        drawImage+getImageData (ms)     dọn');
  for (const b of kq.lo.bocGia) {
    console.log(`  ${b.nhanh.padEnd(10)} ${String(`${b.meta} ms`).padEnd(18)} ${b.seek.join(' · ').padEnd(34)} ${b.ve.join(' · ').padEnd(30)} ${b.don} ms`);
  }
  const metaTb = kq.lo.bocGia.reduce((s2, b) => s2 + b.meta, 0) / kq.lo.bocGia.length;
  const seekHet = kq.lo.bocGia.flatMap((b) => b.seek);
  const veHet = kq.lo.bocGia.flatMap((b) => b.ve);
  const tb = (a) => (a.reduce((s2, x) => s2 + x, 0) / a.length).toFixed(1);
  console.log(`  ⇒ trung bình: đổi nguồn ${metaTb.toFixed(0)} ms · một cú seek ${tb(seekHet)} ms · vẽ+đọc pixel ${tb(veHet)} ms`);

  /* ── PHÁN ─────────────────────────────────────────────────────────────────────────────── */
  const l1 = kq.lo.motNguon; const l2 = kq.lo.amLai; const l3 = kq.lo.namNguon;
  P(`LÔ-1 có ô để đo (${l1.soO} ô)`, l1.soO > 0, 'dàn cảnh hỏng');
  P(`cache ẤM nhanh hơn hẳn cache LẠNH (${so(l2.tDay)} ms vs ${so(l1.tDay)} ms)`,
    l2.tDay !== null && l1.tDay !== null && l2.tDay < l1.tDay * 0.35,
    'cache không cứu được gì, HOẶC máy đo không phân biệt được hai ca ⇒ nghi máy đo');
  P(`② ô ảnh về KHÔNG đẩy bố cục (lệch ${Math.max(l1.dichMax, l3.dichMax, xa5.dichMax)} px)`,
    Math.max(l1.dichMax, l3.dichMax, xa5.dichMax) < 1,
    'ô ảnh xuất hiện làm dịch chuyển thứ khác — đây là một lỗi phải sửa');
  P(`③a bàn đo TỰ NÓ không rơi khung khi cuộn (${c.khongDai.fpsRaf}/s)`,
    c.khongDai.fpsRaf > n0.fpsRaf * 0.8,
    'chính vòng cuộn của bàn đo đã ăn hết khung ⇒ mọi số ③ dưới đây nói về BÀN ĐO, không nói về app');
  P(`③b cuộn trên dải ĐÃ ẤM không rơi khung (${c.am.fpsRaf}/s)`,
    c.am.fpsRaf > n0.fpsRaf * 0.8, 'chỉ BÀY ảnh đã có sẵn cũng đủ làm rơi khung');
  P(`③c cuộn trên dải LẠNH 1 nguồn không rơi khung (${c.lanh1.fpsRaf}/s)`,
    c.lanh1.fpsRaf > n0.fpsRaf * 0.8, 'giải mã trong CÙNG một nguồn đã làm rơi khung');
  P(`③d cuộn trên dải LẠNH 5 nguồn không rơi khung (${c.lanh5.fpsRaf}/s)`,
    c.lanh5.fpsRaf > n0.fpsRaf * 0.8, 'ĐÂY LÀ CA CỦA BOSS — nhịp vẽ tụt trong lúc cuộn');
  P(`③e zoom KHÔNG làm rơi khung (${kq.lo.zoomLanh.nhip.fpsRaf}/s)`,
    kq.lo.zoomLanh.nhip.fpsRaf > n0.fpsRaf * 0.8, 'nhịp vẽ tụt trong lúc zoom');

  console.log('\n══ PHÁN ═══════════════════════════════════════════════════════════════════════');
  let do_ = 0;
  for (const x of phep) {
    console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ok ? '' : ` — ${x.chiTiet}`}`);
    if (!x.ok) do_ += 1;
  }
  console.log(`\ndo-mat — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
  return do_;
}

async function main() {
  await chacVite();
  const bin = timBinary();
  bn = inBienNhan('do:mat', 'dev-vite', bin);
  const fixtures = dungFixture();
  console.log(`▸ binary   ${bin}`);
  for (const f of fixtures) {
    console.log(`▸ fixture  ${f.nhanh.padEnd(8)} ${(statSync(f.path).size / 1048576).toFixed(1)} MB  ${f.path}`);
  }
  const raJson = join(SAN, 'ket-qua.json');
  rmSync(raJson, { force: true });
  let con = null;
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/scripts/tukiem/do-mat.html',
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     /scripts/tukiem/do-mat.html (hạn ${HAN_GIAY} s)`);
    const log = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (x) => log.push(String(x)));
    con.stderr.on('data', (x) => log.push(String(x)));
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    const batDau = Date.now();
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 600));
    return bang(docKetQua(raJson, 'do:mat', (k) => k.lo, () => {
      console.error(log.join('').slice(-4000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    }));
  } finally {
    giet(con);
    if (!GIU) rmSync(raJson, { force: true });
  }
}

main().then((n) => { process.exitCode = n > 0 ? 1 : 0; }).catch((e) => {
  console.error(`\n✗ ${e.message}`);
  process.exitCode = 2;
});
