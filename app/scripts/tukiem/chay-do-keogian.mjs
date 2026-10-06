#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỜI LÁI MŨI DO-5 · «KÉO GIÃN MẠNH» — cảnh Boss tả, mà `do-nut` và `do-mat` không phủ (09/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cùng cơ chế `chay-do-mat.mjs`: `SKY_SELFTEST=1` ⇒ binary lái webview `main` sang trang đo
 * `app/scripts/tukiem/do-keogian.html` (Vite dev phục vụ ở `/scripts/tukiem/…`) rồi nộp JSON qua
 * `tu_kiem_ket_qua`. Không thêm một dòng nào vào mã sản phẩm.
 *
 * ⚠ CHỈ CHẠY ĐƯỢC KHI `npm run desktop` (vite 5174) ĐANG SỐNG. Số đo là số DEV; có `SKY_APP_PATH` (hay binary của
 *   một `.app`) thì trả `⊘ KHÔNG PHẢI BẢN CÀI` (mã 4) — R09, `_nguoilai.mjs`.
 *
 * VÌ SAO BÀN NÀY TỒN TẠI KHI HAI BÀN KIA ĐÃ XANH — xem khối đầu `do-keogian.tsx`. Tóm tắt:
 * `do-nut` kéo zoom 100→140 (nửa bát độ, không đổi bậc lấy mẫu nào), `do-mat` zoom đúng một bát
 * độ một lần. Bàn này kéo BỐN BÁT ĐỘ LIÊN TỤC trong 3 s — cảnh «kéo giãn ra mạnh» của Boss.
 *
 * DÙNG (bàn đo chạy tay, không nằm trong `check:tatca`):
 *   npm run do:keogian              (= node app/scripts/tukiem/chay-do-keogian.mjs)
 *   node app/scripts/tukiem/chay-do-keogian.mjs --phachoi   ĐỐI CHỨNG ĐỎ: 120 ms vòng bận mỗi
 *                                                            nấc zoom; cổng PHẢI đỏ
 *   … --giu                                                 giữ JSON để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { giet, inBienNhan, nguoiLaiTrangDev, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

/* R09 (24/09): trang đo này CHỈ vite dev phục vụ — có `SKY_APP_PATH` (hay binary của một `.app`) ⇒ `⊘ KHÔNG PHẢI
   BẢN CÀI` mã 4, không bao giờ ✓/✗ của bản cài. Lượt 2.6 từng đọc số DEV thành số bản cài vì người lái lờ biến ấy. */
const BIN_DEV = nguoiLaiTrangDev('do:keogian', { trang: '/scripts/tukiem/do-keogian.html', bien: ['SKY_KEOGIAN_BIN', 'SKY_DOMAT_BIN'] });
/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
chanManHinhKhoa('do:keogian'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const PHA_HOAI = process.argv.includes('--phachoi');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const SAN = '/private/tmp/sky-dokeogian';
const HAN_GIAY = Number(process.env.SKY_KEOGIAN_TIMEOUT_S || 900);

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỠNG — MỘT CÁI THÔI, VÀ NÓ LÀ CÁI ĐÃ CÓ LÝ LẼ SẴN
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * KHE_TRAN_MS = 100 — nguyên văn ngưỡng ① của `chay-do-nut.mjs`, cùng lý lẽ (RAIL: phản hồi kéo
 * dưới 100 ms thì tay còn thấy vật đi theo mình). Dùng lại con số ấy chứ không đặt con số mới:
 * hai bàn đo cùng hỏi «tay có thấy khựng không» thì phải cùng một thước, nếu không thì bàn nào
 * dễ hơn sẽ được chọn để khoe.
 *
 * BỐN CON SỐ CÒN LẠI (node churn · số ảnh · số cú đổi nguồn · phần dải trống) chỉ ĐƯỢC IN, KHÔNG
 * ĐƯỢC PHÁN, và đó là cố ý: chưa ai đo được «bao nhiêu node mỗi giây thì mắt thấy giật». Đặt một
 * ngưỡng bịa ra cho chúng là đúng bẫy N-quater-4 («có ngưỡng tra được thì chặn; không tra được
 * thì ghi sổ, ĐỪNG BỊA»). Chúng ở đây để CHỈ CHỖ, không để chấm điểm.
 */
const KHE_TRAN_MS = 100;

/* NĂM NGUỒN TRỘN KHỔ, một 4K — đúng dàn của `chay-do-mat.mjs` và `chay-do-nut.mjs`. */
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
  const r = await fetch('http://localhost:5174/scripts/tukiem/do-keogian.html').catch(() => null);
  if (!r || !r.ok) {
    chet('vite 5174 không phục vụ /scripts/tukiem/do-keogian.html — `npm run desktop` phải đang chạy');
  }
}

function so(x) { return x === null || x === undefined ? '—' : String(x); }

function inKeo(ten, k) {
  console.log(`\n══ ${ten} ═══════════════════════════════════════════════════════`);
  if (!k) { console.log('  (không đo được)'); return; }
  console.log(`  kéo ${k.ppsTu} → ${k.ppsDen} px/s trong ${k.ms} ms · ${k.soNac} nấc`
    + ` · pps chạy ${k.ppsMin}…${k.ppsMax}`);
  console.log(`  ① KHE rAF DÀI NHẤT ............ ${k.kheRafMax} ms   (nhịp ${k.fpsRaf}/s)`);
  console.log(`  ② NODE Ô dựng/huỷ ............. +${k.nodeThem} / −${k.nodeBo}`
    + `   (${k.nodeThemMoiGiay} node dựng mỗi giây)`);
  console.log(`  ③ MÃ HOÁ JPEG ${String(k.soAnh).padStart(4)} lượt · ĐỔI NGUỒN ${k.soDoiNguon} lượt`);
  console.log(`  ④ DẢI TRỐNG trong lúc kéo ..... trung bình ${k.trongTb} % · lúc tệ nhất ${k.trongMax} %`);
  console.log(`     ô bày ảnh MƯỢN của hàng xóm  trung bình ${k.tamTb} % · lúc tệ nhất ${k.tamMax} %`);
  console.log(`     số ô trên dải ${k.soOMin}…${k.soOMax} (trước ${k.soOTruoc} → sau ${k.soOSau})`);
  console.log(`     THẢ TAY RỒI, dải đầy sau ... ${so(k.tDaySauKhiTha)} ms`
    + `${k.conTrongSauHan ? ` (HẾT HẠN, còn trống ${k.conTrongSauHan})` : ''}`);
}

function bang(kq) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  const m = kq.moiTruong;
  console.log('\n══ MÔI TRƯỜNG ═════════════════════════════════════════════════════════════════');
  console.log(`  bản ${m.ban} · release=${m.release} · màn ${m.man} · dpr ${m.dpr} · visibility=${m.hien}`);
  const d = kq.danCanh;
  console.log(`  dàn cảnh: ${d.soNguonDung} nguồn · cửa sổ ${d.CUA_SO_PX}px · dải cao ${d.CAO_DAI_PX}px`);
  for (const x of d.dan) {
    console.log(`    ${x.ten.padEnd(5)} ${x.soClip} clip × ${x.daiS}s`
      + ` — lấp đầy ở mức đầu sau ${so(d.dayTruocKeo[x.ten])} ms trước khi kéo`);
  }
  console.log(`  cú kéo: ${d.PPS_TU} → ${d.PPS_DEN} px/s = ${d.batDo} BÁT ĐỘ trong ${d.MS_KEO} ms`);
  if (kq.phaHoai) console.log('  ⚠ ĐỐI CHỨNG ĐỎ ĐANG BẬT: 120 ms vòng bận mỗi nấc zoom');

  const dc = kq.doiChung;
  console.log('\n══ ĐỐI CHỨNG DƯƠNG (ra 0 ⇒ VỨT CẢ LƯỢT — §C-39 of docs/BAY-NATIVE.md) ═════════════════════════════');
  console.log(`  PC-1 nhịp rảnh ........... rAF ${dc.nhipRanh.fpsRaf}/s · timer ${dc.nhipRanh.fpsTimer}/s · khe ${dc.nhipRanh.kheRafMax} ms`);
  console.log(`  PC-2 chèn 300 ms bận ..... rAF ${dc.nhipBan.fpsRaf}/s · khe rAF ${dc.nhipBan.kheRafMax} ms`);

  const phep = [];
  const P = (ten, ok, chiTiet = '') => phep.push({ ten, ok, chiTiet });

  for (const x of d.dan) {
    const A = kq.keo[`boss_${x.ten}`];
    const B = kq.keo[`motNguon_${x.ten}`];
    const C = kq.keo[`nen_${x.ten}`];
    console.log(`\n\n████ DÀN «${x.ten.toUpperCase()}» — ${x.soClip} clip × ${x.daiS}s ██████████████████████████████`);
    inKeo('A · KÉO GIÃN MẠNH, NĂM NGUỒN — CA CỦA BOSS', A);
    inKeo('B · CÙNG CÚ KÉO, MỘT NGUỒN — ĐỐI CHỨNG TÁCH BIẾN SỐ', B);
    inKeo('C · CÙNG CÚ KÉO, DẢI TẮT — NỀN', C);
    if (A && C) {
      console.log(`\n  ⇒ GIÁ CỦA CẢ DẢI (A − C): khe rAF ${(A.kheRafMax - C.kheRafMax).toFixed(1)} ms`
        + ` · node +${A.nodeThem - C.nodeThem}`);
    }
    if (A && B) {
      console.log(`  ⇒ GIÁ CỦA RIÊNG VIỆC NHẢY QUA LẠI NĂM NGUỒN (A − B): `
        + `khe rAF ${(A.kheRafMax - B.kheRafMax).toFixed(1)} ms`
        + ` · mã hoá ${A.soAnh - B.soAnh} ảnh · đổi nguồn ${A.soDoiNguon - B.soDoiNguon} lượt`
        + ` · dải trống ${(A.trongTb - B.trongTb).toFixed(1)} điểm %`);
      console.log(`     sau khi thả tay, dải đầy: B ${so(B.tDaySauKhiTha)} ms → A ${so(A.tDaySauKhiTha)} ms`);
      console.log(`  ⇒ MỘT LƯỢT ĐỔI NGUỒN CHO ĐƯỢC ${(A.soAnh / Math.max(1, A.soDoiNguon)).toFixed(2)} ô ảnh`
        + ` (B: một nguồn, ${B.soDoiNguon} lượt đổi)`);
    }

    for (const [ten, k, coDai] of [
      [`A[${x.ten}] năm nguồn`, A, true],
      [`B[${x.ten}] một nguồn`, B, true],
      [`C[${x.ten}] nền`, C, false],
    ]) {
      if (!k) { P(`${ten}: có số đo`, false, 'lượt kéo không chạy'); continue; }
      P(`${ten} · PC-3 cú kéo CÓ THẬT (pps ${k.ppsMin}…${k.ppsMax}, ${k.soNac} nấc)`,
        k.ppsMax / Math.max(1, k.ppsMin) >= 8 && k.soNac >= 30,
        'quãng kéo hoặc số nấc không tới ⇒ ta vừa đo một cú kéo không tới đâu');
      if (coDai) {
        P(`${ten} · PC-3 dải CÓ dựng lại node (+${k.nodeThem}/−${k.nodeBo})`,
          k.nodeThem > 0 && k.nodeBo > 0,
          'không node ô nào dựng/huỷ ⇒ máy đếm mù hoặc dải không sống');
        P(`${ten} · PC-3 dải CÓ mã hoá ảnh mới (${k.soAnh})`, k.soAnh > 0,
          'không lượt mã hoá nào ⇒ hoặc cache đã ấm sẵn, hoặc bộ đếm không cắm được');
      }
      P(`${ten} · ① khe rAF dài nhất ${k.kheRafMax} ms ≤ ${KHE_TRAN_MS}`, k.kheRafMax <= KHE_TRAN_MS,
        'luồng chính bị chặn quá lâu trong lúc kéo — ĐÂY LÀ «GIẬT LAG» BOSS TẢ');
    }
  }

  /* ── CHI PHÍ CÓ ĐỔI THEO KHỐI LƯỢNG KHÔNG (luật đo 3) ─────────────────────────────────── */
  if (d.dan.length === 2) {
    const t = kq.keo[`boss_${d.dan[0].ten}`];
    const y = kq.keo[`boss_${d.dan[1].ten}`];
    if (t && y) {
      console.log('\n══ CHI PHÍ ĐỔI THEO KHỐI LƯỢNG? (luật đo 3) ═══════════════════════════════════');
      console.log(`  số thẻ            ${t.soClip} → ${y.soClip}  (×${(y.soClip / t.soClip).toFixed(1)})`);
      console.log(`  khe rAF dài nhất  ${t.kheRafMax} → ${y.kheRafMax} ms`);
      console.log(`  node dựng         ${t.nodeThem} → ${y.nodeThem}   (×${(y.nodeThem / Math.max(1, t.nodeThem)).toFixed(1)})`);
      console.log(`  mã hoá JPEG       ${t.soAnh} → ${y.soAnh}   (×${(y.soAnh / Math.max(1, t.soAnh)).toFixed(1)})`);
      console.log(`  đổi nguồn         ${t.soDoiNguon} → ${y.soDoiNguon}`);
      console.log(`  dải trống tb      ${t.trongTb} % → ${y.trongTb} %`);
      console.log(`  ảnh mượn tb       ${t.tamTb} % → ${y.tamTb} %`);
      console.log(`  đầy sau khi thả   ${so(t.tDaySauKhiTha)} → ${so(y.tDaySauKhiTha)} ms`);
    }
  }

  P(`PC-1 rAF có chạy (${dc.nhipRanh.fpsRaf}/s)`, dc.nhipRanh.fpsRaf > 20,
    'cửa sổ KHÔNG được composite — §C-39 of docs/BAY-NATIVE.md, mọi số trên đây vô nghĩa');
  P(`PC-1 rAF và timer khớp nhau (${dc.nhipRanh.fpsRaf} vs ${dc.nhipRanh.fpsTimer})`,
    Math.abs(dc.nhipRanh.fpsRaf - dc.nhipRanh.fpsTimer) / Math.max(1, dc.nhipRanh.fpsTimer) < 0.3,
    'hai nhịp lệch nhau ⇒ môi trường đo sai');
  P(`PC-2 máy đo BẮT ĐƯỢC cú chèn 300 ms (khe ${dc.nhipBan.kheRafMax} ms)`,
    dc.nhipBan.kheRafMax >= 250,
    'thước mù với đúng thứ nó sinh ra để đo ⇒ mọi số «không khựng» vô nghĩa');

  console.log('\n══ PHÁN ═══════════════════════════════════════════════════════════════════════');
  let do_ = 0;
  for (const x of phep) {
    console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ok ? '' : ` — ${x.chiTiet}`}`);
    if (!x.ok) do_ += 1;
  }
  console.log(`\ndo-keogian — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
  return do_;
}

async function main() {
  await chacVite();
  const bin = timBinary();
  bn = inBienNhan('do:keogian', 'dev-vite', bin);
  const fixtures = dungFixture();
  console.log(`▸ binary   ${bin}`);
  for (const f of fixtures) {
    console.log(`▸ fixture  ${f.nhanh.padEnd(8)} ${(statSync(f.path).size / 1048576).toFixed(1)} MB  ${f.path}`);
  }
  const raJson = join(SAN, 'ket-qua.json');
  rmSync(raJson, { force: true });
  let con = null;
  try {
    const trang = `/scripts/tukiem/do-keogian.html${PHA_HOAI ? '?phahoai=1' : ''}`;
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: trang,
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     ${trang} (hạn ${HAN_GIAY} s)`);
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
    return bang(docKetQua(raJson, 'do:keogian', (k) => k.keo, () => {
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
