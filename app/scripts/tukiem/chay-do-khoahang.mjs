#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:cut:khoahang:app` — KHOÁ HÀNG TIẾNG + HÀNG LỚP PHỦ, CỬ CHỈ THẬT TRONG WEBVIEW BẢN CÀI (B-T2, 25/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `check:cut:track` (C2b · C2c · C2d) khẳng định mọi cửa STORE và cây DOM trên jsdom. Gate này hỏi phần jsdom không
 * trả lời được: trong WKWebView THẬT của bản cài, với `<Timeline>` + `<BangNhac>` + `<OverlayInspector>` + hook phím
 * thật, khoá hai hàng bằng NÚT KHOÁ THẬT rồi bắn pointer/phím/chuột phải vào đúng phần tử đang vẽ — kéo, kéo dọc,
 * tỉa, tay fade, ⌥-mốc, loa, menu Xoá/fade, nút Xoá (thẻ + hai bảng), phím Delete, mũi tên, dựng lại highlight (lời
 * gọi store — xem đầu `src/cut/tukiem/doKhoaHang.tsx`) — mọi cửa phải TỪ CHỐI, KHÔNG thêm bước undo, GIỮ redo; mở
 * khoá bằng nút thật thì tay nắm về và cử chỉ ăn lại.
 *
 * PHÁN — ba lớp, không lớp nào tự đặt số cho mình:
 *   · ĐC+ (`dc.*`, hàng mở): mọi cử chỉ phải ĂN (+1 undo). Hỏng ⇒ «⊘ KHÔNG ĐO ĐƯỢC» (mã 3): máy đo không lái được
 *     webview, và một hàng khoá «đứng yên» lúc ấy là đứng yên vì lý do sai — không phải ✓, cũng không phải ✗.
 *   · KHOÁ (`khoa.*`): không đổi · undo +0 · redo giữ (có ≥ 1 bước redo gieo sẵn để đo). DOM: thẻ lớp phủ không tay
 *     nắm, có ổ khoá, không nút; khối nhạc không tay tỉa/fade, loa tắt; bảng Lớp phủ + bảng Nhạc tắt; menu Xoá/fade tắt.
 *   · MỞ LẠI (`mo.*`): cử chỉ ăn (+1 undo); DOM trở lại đủ tay nắm, không ổ khoá.
 *
 * DÙNG:
 *   SKY_APP_PATH="…/SKY Engine.app" npm run check:cut:khoahang:app      (màn MỞ KHOÁ, cửa sổ được kích hoạt)
 *   … --giu        giữ JSON kết quả
 *   … --kho        ĐƯỜNG KHÔ: chạy cùng kịch bản trên jsdom (`scripts/tukiem/kho-khoahang.ts`) rồi phán bằng CÙNG
 *                  bảng — không dựng bản cài, KHÔNG phải bằng chứng bản cài (nhãn người chạy nói rõ).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import {
  DAU_KHONG_DO_DUOC, KhongDoDuoc, MA_KHONG_DO_DUOC, chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu,
} from './_nguoilai.mjs';

const GATE = 'check:cut:khoahang:app';
const KHO = process.argv.includes('--kho');
// §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì. Đường khô không dựng app nên không hỏi.
if (!KHO) chanManHinhKhoa(GATE);

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const HAN_GIAY = Number(process.env.SKY_KHOAHANG_HAN ?? 180);

/** Mọi bước kịch bản PHẢI có mặt — thiếu một bước là trang dừng giữa chừng, không phải «đạt». */
const BUOC_PHAI_CO = [
  'dc.lop.keoThan', 'dc.nhac.keoThan', 'dc.lop.tiaPhai', 'dc.nhac.fadeVao', 'dc.phim.delete',
  'khoa.lop.keoThan', 'khoa.lop.keoDoc', 'khoa.lop.tiaPhai', 'khoa.lop.nutXoaThe', 'khoa.lop.phimDelete',
  'khoa.lop.muiTen', 'khoa.bangLop.nutMoc', 'khoa.bangLop.nutXoa',
  'khoa.nhac.keoThan', 'khoa.nhac.tiaPhai', 'khoa.nhac.fadeVao', 'khoa.nhac.mocAlt', 'khoa.nhac.loa',
  'khoa.nhac.menuXoa', 'khoa.nhac.phimDelete', 'khoa.bangNhac.nutXoa', 'khoa.highlight.dungLai',
  'mo.lop.keoThan', 'mo.lop.keoDoc', 'mo.nhac.keoThan', 'mo.lop.phimDelete',
];

/** Bước KHOÁ mà phần tử đích PHẢI còn (thân thẻ, băng sóng, loa, nút bảng, phím khi không hộp nổi nào mở) — thiếu đích
 *  thì «không đổi» là không đổi vì KHÔNG BẮN ĐƯỢC, không phải vì khoá chặn. Ngoài tập này (tay tỉa/fade, nút Xoá trên thẻ)
 *  vắng mặt chính là hành vi đúng. */
const PHAI_CO_DICH = new Set([
  'khoa.lop.keoThan', 'khoa.lop.keoDoc', 'khoa.lop.phimDelete', 'khoa.lop.muiTen', 'khoa.bangLop.nutMoc', 'khoa.bangLop.nutXoa',
  'khoa.nhac.keoThan', 'khoa.nhac.mocAlt', 'khoa.nhac.loa', 'khoa.nhac.menuXoa', 'khoa.nhac.phimDelete', 'khoa.bangNhac.nutXoa',
  'khoa.highlight.dungLai',
]);

/** Bảng phán — hàm THUẦN trên JSON của trang. Trả danh sách phép `{ ten, ok, ct }`. Ném `KhongDoDuoc` khi ĐC+ hỏng. */
function phanKhoaHang(kq) {
  const phep = [];
  const P = (ten, ok, ct = '') => phep.push({ ten, ok: !!ok, ct });
  const buoc = Array.isArray(kq.buoc) ? kq.buoc : [];
  const theoTen = new Map(buoc.map((b) => [b.ten, b]));
  const ct = (b) => (b ? `đổi ${b.doi} · undo +${b.undo} · redo ${b.redoTruoc}→${b.redoSau}${b.coDich ? '' : ' · (không còn phần tử để bắn)'}${b.loi ? ` · LỖI ${b.loi}` : ''}` : 'THIẾU bước');

  const dcHong = buoc.filter((b) => b.ve === 'dc' && !(b.doi && b.undo === 1 && !b.loi && b.coDich));
  const dcThieu = BUOC_PHAI_CO.filter((t) => t.startsWith('dc.') && !theoTen.has(t));
  if (dcHong.length || dcThieu.length) {
    throw new KhongDoDuoc(GATE, `đối chứng dương hỏng — cử chỉ trên hàng MỞ không ăn, máy đo không lái được webview: ${
      [...dcHong.map((b) => `${b.ten} (${ct(b)})`), ...dcThieu.map((t) => `${t} (thiếu)`)].join(' | ')}`);
  }
  for (const t of BUOC_PHAI_CO.filter((x) => x.startsWith('dc.'))) P(`ĐC+ ${t}: hàng MỞ ⇒ ăn, undo +1`, true, ct(theoTen.get(t)));

  P('khoá hai hàng bằng NÚT KHOÁ THẬT của bảng hàng', kq.khoaQuaUi?.ov1 === true && kq.khoaQuaUi?.au1 === true, JSON.stringify(kq.khoaQuaUi));
  for (const t of BUOC_PHAI_CO.filter((x) => x.startsWith('khoa.'))) {
    const b = theoTen.get(t);
    P(`${t}: hàng KHOÁ ⇒ không đổi · undo +0 · redo giữ${PHAI_CO_DICH.has(t) ? ' (đích có mặt)' : ''}`,
      b && !b.loi && !b.doi && b.undo === 0 && b.redoTruoc >= 1 && b.redoSau === b.redoTruoc && (b.coDich || !PHAI_CO_DICH.has(t)), ct(b));
  }
  P('dựng lại highlight trên bed khoá ⇒ store trả «bedCuKhoa» (lời gọi store, không phải nút)', kq.highlight?.traVe === 'bedCuKhoa',
    String(kq.highlight?.traVe));

  const dk = kq.dom?.khoa;
  const dm = kq.dom?.mo;
  const J = (x) => JSON.stringify(x);
  P('DOM KHOÁ · thẻ lớp phủ: không tay tỉa, có ổ khoá + data-overlay-khoa, không nút Xoá, không con trỏ nắm',
    dk?.lop?.coThe && dk.lop.tia === 0 && dk.lop.khoaIcon && dk.lop.dataKhoa && dk.lop.nut === 0 && !dk.lop.coGrab, J(dk?.lop));
  P('DOM KHOÁ · khối nhạc: không tay tỉa/fade, có ổ khoá, loa tắt',
    dk?.nhac?.coThe && dk.nhac.tia === 0 && dk.nhac.fade === 0 && dk.nhac.khoaIcon && dk.nhac.loaTat === true, J(dk?.nhac));
  P('DOM KHOÁ · bảng Lớp phủ: fieldset tắt, nút mốc + nút Xoá :disabled',
    dk?.bangLop?.coBang && dk.bangLop.fieldsetTat === true && dk.bangLop.mocTat === true && dk.bangLop.xoaTat === true, J(dk?.bangLop));
  P('DOM KHOÁ · bảng Nhạc: fieldset tắt', dk?.bangNhac?.coBang && dk.bangNhac.fieldsetTat === true, J(dk?.bangNhac));
  P('DOM KHOÁ · menu chuột phải: Xoá + hai ô fade tắt', dk?.menu?.coMenu && dk.menu.xoaTat === true && dk.menu.fadeTat === true, J(dk?.menu));

  P('mở khoá hai hàng bằng NÚT KHOÁ THẬT', kq.moQuaUi?.ov1 === false && kq.moQuaUi?.au1 === false, J(kq.moQuaUi));
  P('DOM MỞ · thẻ lớp phủ: hai tay tỉa, không ổ khoá, có nút Xoá, con trỏ nắm',
    dm?.lop?.coThe && dm.lop.tia === 2 && !dm.lop.khoaIcon && !dm.lop.dataKhoa && dm.lop.nut >= 1 && dm.lop.coGrab, J(dm?.lop));
  P('DOM MỞ · khối nhạc: tay tỉa + hai tay fade, không ổ khoá, loa bật',
    dm?.nhac?.coThe && dm.nhac.tia > 0 && dm.nhac.fade === 2 && !dm.nhac.khoaIcon && dm.nhac.loaTat === false, J(dm?.nhac));
  P('DOM MỞ · bảng Lớp phủ: fieldset bật, nút mốc + nút Xoá bật',
    dm?.bangLop?.coBang && dm.bangLop.fieldsetTat === false && dm.bangLop.mocTat === false && dm.bangLop.xoaTat === false, J(dm?.bangLop));
  P('DOM MỞ · bảng Nhạc: fieldset bật', dm?.bangNhac?.coBang && dm.bangNhac.fieldsetTat === false, J(dm?.bangNhac));
  P('DOM MỞ · menu chuột phải: Xoá + hai ô fade bật', dm?.menu?.coMenu && dm.menu.xoaTat === false && dm.menu.fadeTat === false, J(dm?.menu));
  for (const t of BUOC_PHAI_CO.filter((x) => x.startsWith('mo.'))) {
    const b = theoTen.get(t);
    P(`${t}: mở khoá ⇒ ăn lại, undo +1`, b && !b.loi && b.coDich && b.doi && b.undo === 1, ct(b));
  }
  return phep;
}

function inBang(kq, phep) {
  const mt = kq.moiTruong ?? {};
  console.log('');
  console.log('══ MÔI TRƯỜNG ═════════════════════════════════════════════════════════════════');
  console.log(`  engine            ${mt.webkit ? 'WebKit (WKWebView)' : 'KHÔNG PHẢI WebKit'}`);
  console.log(`  thang             ${mt.pps} px/s (thẻ lớp phủ rộng ${mt.rongLop} px)`);
  console.log(`  lỗi capture đệm   ${mt.soLoiCapture}`);
  console.log(`  highlight         ${kq.highlight?.ghiChu ?? ''}`);
  console.log('');
  console.log('══ BƯỚC ═══════════════════════════════════════════════════════════════════════');
  for (const b of kq.buoc ?? []) {
    console.log(`  ${String(b.ten).padEnd(24)} ${b.ve.padEnd(4)} đổi=${String(b.doi).padEnd(5)} undo+${b.undo} redo ${b.redoTruoc}→${b.redoSau}${b.coDich ? '' : ' (không phần tử)'}${b.loi ? ` LỖI ${b.loi}` : ''}`);
  }
  console.log('');
  console.log('══ PHÁN ═══════════════════════════════════════════════════════════════════════');
  for (const x of phep) console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ok ? '' : `  — ${x.ct}`}`);
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

const codesignXanh = (app) => {
  const r = spawnSync('codesign', ['-v', '--strict', app], { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stderr || r.stdout || '').trim() };
};

async function main() {
  const san = mkdtempSync(join(tmpdir(), 'sky-khoahang-'));
  const raJson = join(san, 'ket-qua.json');
  let con = null;
  try {
    let sealTruoc = null;
    let app = null;
    if (KHO) {
      bn = { gate: GATE, loai: 'KHÔ (jsdom — không phải bằng chứng bản cài)' };
      console.log(`▸ người chạy ${bn.loai}`);
      const r = spawnSync('npx', ['tsx', 'scripts/tukiem/kho-khoahang.ts', raJson], { cwd: APP_DIR, encoding: 'utf8', timeout: 300_000 });
      if (r.status !== 0) console.error((r.stderr || r.stdout || '').slice(-4000));
    } else {
      let bin;
      try {
        ({ bin, app } = chonBinary(GATE, { bien: ['SKY_KHOAHANG_BIN'],
          goiY: 'Ví dụ: SKY_APP_PATH="app/src-tauri/target/release/bundle/macos/SKY Engine.app"' }));
      } catch (e) { console.error(`✗ ${e.message}`); process.exitCode = 1; return; }
      bn = inBienNhan(GATE, app ? 'ban-cai' : 'binary-dev', bin);
      if (app) sealTruoc = codesignXanh(app);
      const env = {
        ...process.env,
        SKY_SELFTEST: '1',
        SKY_SELFTEST_OUT: raJson,
        SKY_SELFTEST_TRANG: '/index.html?kichban=khoahang',
        SKY_SELFTEST_FIXTURE: '[]',
        SKY_SELFTEST_TIMEOUT_S: String(Math.max(60, HAN_GIAY - 20)),
      };
      console.log(`▸ chạy     SKY_SELFTEST_TRANG=/index.html?kichban=khoahang (hạn ${HAN_GIAY} s)`);
      const log = [];
      con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
      con.stdout.on('data', (d) => log.push(String(d)));
      con.stderr.on('data', (d) => log.push(String(d)));
      let thoat = null;
      con.on('exit', (ma) => { thoat = ma; });
      const batDau = Date.now();
      let kichHoat = null;
      while (Date.now() - batDau < HAN_GIAY * 1000) {
        if (existsSync(raJson) || thoat !== null) break;
        // Cửa sổ bị che ⇒ bộ hẹn giờ bị ghìm, cú kéo đi rất chậm (R09) — đưa đúng bản cài đang đo lên trước MỘT lần.
        if (kichHoat === null && app && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(app); console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
        await new Promise((r) => setTimeout(r, 300));
      }
      await new Promise((r) => setTimeout(r, 400));
      if (thoat === null && !existsSync(raJson)) console.error(log.join('').slice(-6000));
    }
    const kq = docKetQua(raJson, GATE, (k) => k.buoc, () => console.error(`  (JSON: ${raJson})`));
    if (!kq.ok) console.error(`trang đo báo hỏng: ${String(kq.loi).slice(0, 2000)}`);
    const phep = phanKhoaHang(kq);
    inBang(kq, phep);
    if (app && sealTruoc) {
      const sealSau = codesignXanh(app);
      console.log(`  seal codesign     trước ${sealTruoc.ok ? 'XANH' : 'ĐỎ'} · sau ${sealSau.ok ? 'XANH' : 'ĐỎ'}`);
      if (sealTruoc.ok && !sealSau.ok) phep.push({ ten: 'seal codesign còn nguyên sau lượt chạy (§K12)', ok: false, ct: sealSau.out });
    }
    if (!KHO && !kq.moiTruong?.webkit) phep.push({ ten: 'trang chạy trong WebKit của bản cài', ok: false, ct: 'engine không phải WebKit' });
    const soDo = phep.filter((x) => !x.ok).length;
    if (GIU) console.log(`▸ giữ lại  ${raJson}`);
    console.log('');
    console.log(`${GATE} — ${phep.length} phép · ${soDo} ✗${nhanNguoiChay(bn)}`);
    if (soDo || !kq.ok) process.exitCode = 1;
  } finally {
    giet(con);
    if (!GIU) { try { rmSync(san, { recursive: true, force: true }); } catch { /* kệ */ } }
  }
}

main().catch((e) => {
  if (e instanceof KhongDoDuoc) {
    console.log(String(e.message).startsWith(DAU_KHONG_DO_DUOC) ? e.message : `${DAU_KHONG_DO_DUOC} ${e.message}`);
    process.exitCode = MA_KHONG_DO_DUOC;
    return;
  }
  console.error(String(e?.stack ?? e));
  process.exitCode = 1;
});
