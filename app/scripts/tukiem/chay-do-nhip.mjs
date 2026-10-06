#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỜI LÁI CHO MŨI «MILI-GIÂY ĐI ĐÂU» (DO-1, 09/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cùng cơ chế `check:cut:thumb:app`: `SKY_SELFTEST=1` ⇒ app lái webview `main` sang
 * `/index.html?kichban=nhip` (`src/cut/tukiem/doNhipThumb.tsx`) rồi nộp JSON qua `tu_kiem_ket_qua`.
 * Trang chỉ ĐO. Script này chỉ IN. KHÔNG có phép phán nào ở mũi này — nó là mũi đo, không phải cổng.
 *
 * BẪY #44: chạy trong TRÌNH DUYỆT không trả lời được câu này. Đường vào phải là binary của app.
 *
 * DÙNG:
 *   SKY_THUMB_BIN="app/src-tauri/target/debug/retouch-engine" \
 *     node app/scripts/tukiem/chay-do-nhip.mjs
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-nhip.mjs
 *   … --giu   giữ sân tạm (fixture + JSON) để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:nhip:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');

/* `/private/tmp` chứ không `os.tmpdir()`: sổ quyền asset protocol khai `/private/tmp/**` tường
   minh (xem `chay-do-thumb.mjs`). Fixture ngoài scope ⇒ `asset://` trả 403. */
const SAN = '/private/tmp/sky-nhip-do';
const HAN_GIAY = Number(process.env.SKY_NHIP_TIMEOUT_S || 420);

/* BỐN NGUỒN, ĐỦ DÀI ĐỂ MỘT DẢI CÓ NHIỀU Ô. `testsrc2` đổi hình từng khung nên hai ô cạnh nhau
   KHÔNG bao giờ trùng vân tay — đó là ca TỐT NHẤT cho service; ca xấu (cảnh tĩnh) sẽ tệ hơn, và
   con số «số lần vẽ khung mỗi ô» trong báo cáo nói ra khoảng cách ấy. */
const NGUON = [
  { ten: 'hinh1', w: 1920, h: 1080, giay: 32 },
  { ten: 'hinh2', w: 1080, h: 1920, giay: 32 },
  { ten: 'hinh3', w: 1280, h: 720, giay: 32 },
  { ten: 'hinh4', w: 1920, h: 1080, giay: 32 },
];

function chet(msg) { throw new Error(msg); }

function ff(args, ten) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${ten}: ${r.stderr || r.error}`);
}

function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  const ra = [];
  for (const n of NGUON) {
    const dich = join(SAN, `${n.ten}-${n.w}x${n.h}.mp4`);
    if (!existsSync(dich)) {
      ff(['-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `testsrc2=s=${n.w}x${n.h}:r=30:d=${n.giay}`,
        '-c:v', 'h264_videotoolbox', '-b:v', '6M', '-pix_fmt', 'yuv420p', '-g', '30',
        '-movflags', '+faststart', '-t', String(n.giay), dich], dich);
    }
    ra.push({ nhanh: n.ten, path: dich });
  }
  return ra;
}

function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_THUMB_BIN/SKY_NHIP_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:cut:nhip:app', { bien: ['SKY_THUMB_BIN', 'SKY_NHIP_BIN'],
      goiY: 'Dev: SKY_THUMB_BIN="app/src-tauri/target/debug/retouch-engine" (cần `npm run desktop` đang chạy)' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

function inChang(ten, o) {
  console.log(`\n══ ${ten} ═══════════════════════════════════════════════════`);
  if (!o || !o.soXong) { console.log('  (không lượt nào ra ảnh)'); return; }
  console.log(`  đồng hồ tường: ${o.giay_dong_ho_tuong ?? '?'} s · ${o.soXong}/${o.soLuot} lượt ra ảnh`
    + ` · trung bình ${o.msTrungBinhMotO} ms/ô`);
  const pt = o.chang_phan_tram || {};
  const rong = Math.max(...Object.keys(pt).map((k) => k.length));
  for (const [k, v] of Object.entries(pt)) console.log(`    ${k.padEnd(rong)}  ${v}`);
  console.log(`    ${'(khe hở ngoài chặng)'.padEnd(rong)}  ${o.khe_ho_ngoai_chang} ms`);
  console.log(`  TRUNG VỊ mỗi ô (ms): ${JSON.stringify(o.trungVi)}`);
  if (o.soHong) console.log(`  lượt HỎNG (seek bay mà không ra ảnh): ${o.soHong} — mẫu ${JSON.stringify(o.hongMau)}`);
  console.log(`  số lần vẽ khung mỗi ô: tb ${o.soLanVeKhungMoiO?.trungBinh}`
    + ` · phân bố ${JSON.stringify(o.soLanVeKhungMoiO?.phanBo)}`);
  console.log(`  trung bình MỖI Ô (ms): ${JSON.stringify(o.trungBinhMoiO)}`);
  console.log(`  CÚ ĐẮT NHẤT (ms): ${JSON.stringify(o.cuChamNhat)}`);
  console.log(`  số cú trên ngưỡng: ${JSON.stringify(o.soCuTrenNguong)}`);
}

function bang(kq) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 6000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  console.log('\n══ DÀN CẢNH ══════════════════════════════════════════════════════════════════');
  for (const n of kq.nguon) console.log(`  ${n.ten.padEnd(28)} ${n.khung.padEnd(10)} ${n.dai}s`);
  console.log(`  clip: ${kq.soClip} · thẻ: ${kq.soThe} · zoom cuối ${kq.zoomCuoi} · có cuộn: ${kq.coCuon}`
    + ` · sự kiện ghi được: ${kq.soSuKien}`);

  console.log('\n══ ĐỐI CHỨNG DƯƠNG (ra 0 ⇒ vứt cả lượt) ══════════════════════════════════════');
  const d = kq.doiChungDuong;
  console.log(`  DC1 rAF trong 500 ms ............ ${d.DC1_raf_500ms}   ⇒ ${d.DC1_ket}`);
  console.log(`  DC2 cảm biến .................... ${JSON.stringify(d.DC2_cam_bien)}`);
  console.log(`      ⇒ ${d.DC2_ket}`);
  console.log(`  DC3 seeking bật sau cú gán ...... ${d.DC3_seeking_bat_sau_gan}  ⇒ ${d.DC3_ket}`);
  console.log(`  DC4 đốt 150 ms, đo lại .......... ${d.DC4_dot_150ms_do_lai} ms`);
  console.log(`  DC5 MutationObserver thấy ô ..... ${d.DC5_mutation_thay_o}`);
  console.log(`  DC6 số ô trước/sau zoom ......... ${JSON.stringify(d.DC6_so_o_truoc_sau_zoom)}`);
  console.log(`      ⇒ ${d.DC6_ket}`);

  inChang('① PHA 1 — LẤP DẢI LẦN ĐẦU', kq.pha1_lap_dai_lan_dau);
  inChang('① PHA 2 — ZOOM VÀO MỘT BÁT ĐỘ', kq.pha2_zoom_vao_mot_bat_do);
  inChang('① PHA 3 — CUỘN NGANG', kq.pha3_cuon_ngang);
  inChang('① TẤT CẢ CÁC PHA', kq.tat_ca_cac_pha);

  console.log('\n══ CÚ ~1 GIÂY DÍNH VÀO CÁI GÌ ════════════════════════════════════════════════');
  console.log(`  ${JSON.stringify(kq.cuMotGiay, null, 2).replace(/\n/g, '\n  ')}`);

  console.log('\n══ ② HÀNG ĐỢI: TUẦN TỰ HAY SONG SONG ═════════════════════════════════════════');
  console.log(`  ${JSON.stringify(kq.hangDoi, null, 2).replace(/\n/g, '\n  ')}`);

  console.log('\n══ ③ BỎ GIỮA CHỪNG / XIN LẠI ═════════════════════════════════════════════════');
  console.log(`  ${JSON.stringify(kq.boGiuaChung, null, 2).replace(/\n/g, '\n  ')}`);

  console.log('\n══ MẪU THÔ (ms) ══════════════════════════════════════════════════════════════');
  console.log('  pha  giây   nạp    seek   #vẽ  vẽ     đọc    jpeg   commit img    TỔNG');
  for (const m of kq.mauTho || []) {
    console.log(`  ${String(m.pha).padEnd(4)} ${String(m.giay).padEnd(6)} ${String(m.nap).padEnd(6)}`
      + ` ${String(m.seek).padEnd(6)} ${String(m.soVe).padEnd(4)} ${String(m.ve).padEnd(6)}`
      + ` ${String(m.doc).padEnd(6)} ${String(m.jpeg).padEnd(6)} ${String(m.commit).padEnd(6)}`
      + ` ${String(m.img).padEnd(6)} ${m.tong}`);
  }
  console.log('');
  console.log(`check:cut:nhip:app — mũi đo, không phép phán${nhanNguoiChay(bn)}`);
  return 0;
}

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:cut:nhip:app', app ? 'ban-cai' : 'binary-dev', bin);
  const fixtures = dungFixture();
  console.log(`▸ binary   ${bin}`);
  if (!app) console.log('⚠ chạy bằng binary dev (SKY_THUMB_BIN) — WKWebView và asset protocol vẫn THẬT');
  for (const f of fixtures) {
    console.log(`▸ fixture  ${f.nhanh.padEnd(6)} ${f.path} (${(statSync(f.path).size / 1048576).toFixed(1)} MB)`);
  }

  const raJson = join(SAN, 'ket-qua.json');
  rmSync(raJson, { force: true });
  let con = null;
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=nhip',
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     /index.html?kichban=nhip (hạn ${HAN_GIAY} s)`);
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
    await new Promise((r) => setTimeout(r, 500));
    const kq = docKetQua(raJson, 'check:cut:nhip:app', (k) => k.soSuKien, () => {
      console.error(log.join('').slice(-4000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    if (GIU) console.log(`▸ JSON giữ lại tại ${raJson}`);
    return bang(kq);
  } finally {
    giet(con);
    if (!GIU) rmSync(raJson, { force: true });
  }
}

main()
  .then((n) => { if (n) process.exitCode = 1; })
  .catch((e) => { console.error(String(e.message || e)); process.exitCode = 1; });
