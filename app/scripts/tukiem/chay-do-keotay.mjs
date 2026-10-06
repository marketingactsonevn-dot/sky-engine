#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `check:cut:keotay:app` — KÉO DẢI TIẾNG BẰNG TAY, ĐO TRONG WEBVIEW THẬT (08/09, Boss báo lần TƯ)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người chạy: `SKY_KEOTAY_BIN=app/src-tauri/target/debug/retouch-engine node
 *              app/scripts/tukiem/chay-do-keotay.mjs`   (cần `npm run desktop` đang chạy)
 *          hoặc `SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-keotay.mjs`
 *
 * Khác `chay-do-bed.mjs` ở ĐÚNG một chỗ, và chỗ ấy là cả món nợ: kịch bản bên kia ghi thẳng
 * `updateMusicTrack({ startTime })` vào store; kịch bản này bắn `pointerdown/move/up` THẬT vào
 * khối trên lane Audio của `<Timeline>` THẬT. Xem đầu `src/cut/tukiem/doKeoTay.tsx`.
 *
 * FIXTURE: 70 s · 1280×720 · 4 Mbps · AAC 48 kHz. KHÔNG cần arm 4K/`moov`-ở-cuối như gate `bed`:
 * bệnh đang đi tìm là «cú kéo bị bỏ qua» (lệch hàng chục giây), không phải «độ trễ khởi động»
 * (lệch phần mười giây). Một fixture nhẹ dựng trong ~5 s, và nó vẫn đi qua `asset://` thật, thẻ
 * `<audio>` thật, `tachAmThanh` thật và lượt trích `.m4a` thật.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, phanChuTieng, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:keotay:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP_DIR, 'src-tauri/binaries/ffprobe-aarch64-apple-darwin');
/* `/private/tmp` — sổ quyền asset protocol khai `/private/tmp/**` tường minh (cùng lẽ với
   `chay-do-bed.mjs`). Một fixture ngoài scope là `asset://` trả 403, và triệu chứng của nó
   TRÔNG GIỐNG HỆT chính cái bệnh đang đi tìm. */
const SAN = '/private/tmp/sky-keotay-do';
const HAN_GIAY = Number(process.env.SKY_KEOTAY_TIMEOUT_S || 240);

/** Sai số cho phép giữa «hình nói dải ở giây nào» và «tiếng đọc tới giây nào». */
const LECH_TOI_DA = 0.6;
/** Cú kéo phải ĐI TỚI NƠI: hình vẽ khối lệch quá chừng này so với 8 s là kịch bản tự hỏng. */
const KEO_SAI_TOI_DA = 0.5;

function chet(msg) { throw new Error(msg); }

function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  const dich = join(SAN, 'fixture-keotay.mp4');
  if (!existsSync(dich)) {
    const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=70',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=70',
      '-c:v', 'h264_videotoolbox', '-b:v', '4M', '-pix_fmt', 'yuv420p', '-g', '60',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', '70', dich],
      { encoding: 'utf8' });
    if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  }
  // ĐỐI CHỨNG: fixture PHẢI có luồng audio, không thì `tachAmThanh` từ chối ở CỬA 3 và cả bảng
  // số nói về một app không làm gì cả.
  const r = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'a:0', '-show_entries',
    'stream=codec_type', '-of', 'csv=p=0', dich], { encoding: 'utf8' });
  if (!String(r.stdout).includes('audio')) chet(`fixture ${dich} KHÔNG có luồng audio`);
  return dich;
}

function timBinary() {
  /* R09: SKY_APP_PATH thắng SKY_KEOTAY_BIN/SKY_BED_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`). Tên binary là
     `retouch-engine` (CFBundleExecutable), KHÔNG phải tên thư mục `.app`. */
  try {
    return chonBinary('check:cut:keotay:app', { bien: ['SKY_KEOTAY_BIN', 'SKY_BED_BIN'],
      goiY: 'Dev: SKY_KEOTAY_BIN="app/src-tauri/target/debug/retouch-engine" (cần `npm run desktop` đang chạy)' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

async function main() {
  const { bin, loai } = timBinary();
  const fixture = dungFixture();
  bn = inBienNhan('check:cut:keotay:app', loai, bin);
  console.log(`▸ fixture  ${fixture}  (${(statSync(fixture).size / 1048576).toFixed(1)} MB)`);

  const raJson = join(SAN, 'ket-qua-keotay.json');
  rmSync(raJson, { force: true });
  const env = {
    ...process.env,
    SKY_SELFTEST: '1',
    SKY_SELFTEST_OUT: raJson,
    SKY_SELFTEST_TRANG: '/index.html?kichban=keotay',
    SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'keotay', path: fixture }]),
    SKY_SELFTEST_TIMEOUT_S: String(Math.max(60, HAN_GIAY - 20)),
  };
  console.log(`▸ chạy     SKY_SELFTEST_TRANG=/index.html?kichban=keotay (hạn ${HAN_GIAY} s)`);
  const loi = [];
  const con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
  con.stdout.on('data', (d) => loi.push(String(d)));
  con.stderr.on('data', (d) => loi.push(String(d)));
  let thoat = null;
  con.on('exit', (code) => { thoat = code; });
  const t0 = Date.now();
  while (Date.now() - t0 < HAN_GIAY * 1000) {
    if (existsSync(raJson) || thoat !== null) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  await new Promise((r) => setTimeout(r, 400));
  giet(con);
  const kq = docKetQua(raJson, 'check:cut:keotay:app', (k) => [...(k.pha?.truoc ?? []), ...(k.pha?.sau ?? [])], () => {
    console.error(loi.join(''));
    console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
  });
  if (!GIU) rmSync(raJson, { force: true });
  bang(kq);
}

function bang(kq) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  const mt = kq.moiTruong || {};
  const keo = kq.keo || {};
  const th = kq.thang || {};
  console.log('');
  console.log('══ MÔI TRƯỜNG ═════════════════════════════════════════════════════════════════');
  console.log(`  engine            ${mt.webkit ? 'WebKit (WKWebView)' : 'KHÔNG PHẢI WebKit'}`);
  console.log(`  giao thức nguồn   ${mt.giaoThuc}   rs hình ${mt.rsHinhTruocKhiPhat}`);
  console.log(`  lỗi capture bị đệm ${mt.soLoiCapture}`);
  console.log(`  tách              daTach=${kq.tach?.daTach}  clipIsMuted=${kq.tach?.clipIsMuted}  `
    + `${kq.tach?.urlBedCuoi}  (${kq.tach?.tachMs} ms${kq.tach?.tachLoi ? ', LỖI ' + kq.tach.tachLoi : ''})`);
  console.log(`  bed lúc đẻ        startTime=${kq.tach?.bedDauTien?.startTime} `
    + `duration=${kq.tach?.bedDauTien?.duration} sourceOffsetSec=${kq.tach?.bedDauTien?.sourceOffsetSec}`);
  console.log('');
  console.log('══ CÚ KÉO BẰNG TAY ════════════════════════════════════════════════════════════');
  console.log(`  thang px→giây     ${th.ppsDoDuoc} px/s  (khối rộng ${th.rongPx} px cho ${th.doDaiBed} s)`);
  console.log(`  hiệu chuẩn        left(0)=${th.hieuChuan?.l0} left(10s)=${th.hieuChuan?.l10} về lại 0 ⇒ ${th.hieuChuan?.veLai0}`);
  console.log(`  nắm ở             (${keo.diemNam?.x}, ${keo.diemNam?.y})  trúng khối: ${keo.trenDiemLaKhoi}`);
  console.log(`  quãng kéo         ${keo.quangPx} px  =  ${keo.quangGiayMongDoi} s`);
  console.log(`  HÌNH  trái khối   ${keo.traiTruocKeo} s  →  ${keo.traiSauKeo} s`);
  console.log(`  STORE startTime   ${keo.startTimeTruocKeo} s  →  ${keo.startTimeSauKeo} s`);
  console.log(`  vệt kéo           ${(keo.veTungBuoc || []).map((v) => `#${v.i}:${v.traiGiay}`).join('  ')}`);

  console.log('');
  console.log('══ SÁU PHA · thước ĐỘC LẬP với mocNhac ════════════════════════════════════════');
  console.log('  pha              | playhead | trái khối (HÌNH) | bed.currentTime | nhịp | NGHE | video câm | PCM cầm | vì sao im');
  console.log('  -----------------|----------|------------------|-----------------|------|------|-----------|---------|----------');
  const moiPha = [...(kq.pha?.truoc || []), ...(kq.pha?.sau || [])];
  for (const p of moiPha) {
    console.log(`  ${String(p.ten).padEnd(16)} | ${String(p.playheadDat).padStart(8)} `
      + `| ${String(p.traiKhoiGiay).padStart(16)} | ${String(p.ctCuoi).padStart(15)} `
      + `| ${String(p.nhip).padStart(4)} | ${(p.ngheDuoc ? 'CÓ' : 'im').padStart(4)} `
      + `| ${String(p.videoMuted).padStart(9)} | ${`${(p.mau || []).filter((m) => m.pcmOwns === true).length}/${(p.mau || []).length}`.padStart(7)} | ${p.viSaoIm ?? ''}`);
  }

  const p = (ten) => moiPha.find((x) => x.ten === ten);
  const phep = [];
  const P = (ten, ok, ct) => phep.push({ ten, ok, ct });

  /* ĐỐI CHỨNG DƯƠNG — ba phép này ĐỎ nghĩa là MÁY ĐO hỏng, không phải app hỏng. */
  P('ĐC+ · trước kéo, playhead trong dải ⇒ NGHE ĐƯỢC',
    p('cuaSoCu-truoc')?.ngheDuoc === true && p('chungCa-truoc')?.ngheDuoc === true,
    `cuaSoCu=${p('cuaSoCu-truoc')?.ngheDuoc} chungCa=${p('chungCa-truoc')?.ngheDuoc}`);
  P('ĐC+ · trước kéo, playhead NGOÀI dải ⇒ IM',
    p('cuaSoMoi-truoc')?.ngheDuoc === false,
    `${p('cuaSoMoi-truoc')?.viSaoIm ?? 'NGHE ĐƯỢC — máy đo không phân biệt được nghe/không'}`);
  P('ĐC+ · cú kéo có tới nơi (hình dịch đúng 8 s)',
    Math.abs((keo.traiSauKeo ?? -99) - (keo.traiTruocKeo ?? 0) - keo.quangGiayMongDoi) <= KEO_SAI_TOI_DA,
    `${keo.traiTruocKeo} → ${keo.traiSauKeo}`);

  /* HAI CÂU CỦA BOSS. */
  P('① sau kéo · cửa sổ CŨ phải IM (tiếng đã dời đi)',
    p('cuaSoCu-sau')?.ngheDuoc === false,
    p('cuaSoCu-sau')?.ngheDuoc ? `VẪN NGHE ở chỗ cũ, ct=${p('cuaSoCu-sau')?.ctCuoi}` : 'im');
  P('② sau kéo · cửa sổ MỚI phải NGHE ĐƯỢC',
    p('cuaSoMoi-sau')?.ngheDuoc === true,
    p('cuaSoMoi-sau')?.viSaoIm ?? 'nghe được');

  /* ③ HIỆU — câu đo được chính xác nhất, và nó không cần biết `sourceOffsetSec` là bao nhiêu:
     kéo dải sang phải 8 s thì tại CÙNG một playhead, đầu đọc phải lùi ĐÚNG 8 s trong file. */
  const a = p('chungCa-truoc')?.ctCuoi;
  const b = p('chungCa-sau')?.ctCuoi;
  const hieu = typeof a === 'number' && typeof b === 'number' ? b - a : null;
  P('③ cùng playhead, sau kéo đầu đọc phải LÙI đúng 8 s trong file',
    hieu !== null && Math.abs(hieu + keo.quangGiayMongDoi) <= LECH_TOI_DA,
    `ct ${a} → ${b}  (hiệu ${hieu === null ? '?' : hieu.toFixed(3)} s, mong −${keo.quangGiayMongDoi})`);

  /* ④ HÌNH và TIẾNG có cùng một nguồn sự thật không — hỏi thẳng bằng con số. */
  P('④ HÌNH (style.left) và STORE (startTime) khớp nhau',
    Math.abs((keo.traiSauKeo ?? 0) - (keo.startTimeSauKeo ?? -99)) <= 0.05,
    `hình ${keo.traiSauKeo} vs store ${keo.startTimeSauKeo}`);

  const mc = kq.manC || {};
  console.log('');
  console.log('══ MÀN C · BẤM «TÁCH ÂM THANH» LẦN THỨ HAI TRÊN CÙNG CLIP ═════════════════════');
  console.log(`  trả về            ${mc.daTachLan2}      số dải ${mc.soDaiTruoc} → ${mc.soDaiSau}`);
  for (const d of mc.dsDai || []) {
    console.log(`    · ${d.id}  startTime=${d.startTime}  duration=${d.duration}  `
      + `sourceOffsetSec=${d.sourceOffsetSec}  ${d.urlLaBanTrich ? '(bản trích)' : '(URL VIDEO)'}`);
  }

  const mb = kq.manB || {};
  console.log('');
  console.log('══ MÀN B · KÉO TRONG LÚC ĐANG PHÁT (ca chưa ai phủ) ═══════════════════════════');
  console.log(`  cú kéo            trái ${mb.keo?.traiTruocKeo} s → ${mb.keo?.traiSauKeo} s   `
    + `(store ${mb.keo?.startTimeTruocKeo} → ${mb.keo?.startTimeSauKeo})`);
  console.log('  mốc            | playhead | trái khối | bed.ct  | mong    | LỆCH   | paused');
  console.log('  ---------------|----------|-----------|---------|---------|--------|-------');
  for (const m of mb.mau || []) {
    console.log(`  ${String(m.nhan).padEnd(14)} | ${String(m.playhead).padStart(8)} `
      + `| ${String(m.trai).padStart(9)} | ${String(m.ct).padStart(7)} | ${String(m.mong).padStart(7)} `
      + `| ${String(m.lech).padStart(6)} | ${m.paused}`);
  }

  /* ⑤ MÀN B — sau khi buông tay, đầu đọc phải bám theo chỗ MỚI của khối. Lấy mẫu CUỐI
     (đã qua `AUDIO_EDIT_SETTLE_MS` + cú seek + cooldown), không lấy mẫu ngay lúc buông. */
  const sauB = (mb.mau || []).filter((m) => String(m.nhan).startsWith('sau-keo-'));
  const lechCuoiB = sauB.length ? sauB[sauB.length - 1].lech : null;
  P('⑤ MÀN B · kéo TRONG LÚC ĐANG PHÁT, tiếng phải theo khối',
    typeof lechCuoiB === 'number' && Math.abs(lechCuoiB) <= LECH_TOI_DA,
    `lệch cuối ${lechCuoiB} s (mong |lệch| ≤ ${LECH_TOI_DA})`);

  P('⑥ MÀN C · bấm «Tách âm thanh» lần hai KHÔNG được đẻ dải thứ hai',
    mc.daTachLan2 === false && mc.soDaiSau === mc.soDaiTruoc,
    `trả về ${mc.daTachLan2}, số dải ${mc.soDaiTruoc} → ${mc.soDaiSau}`);
  /* ⑦ CHỦ TIẾNG GỐC (R09, 24/09). Pha trên C1 (clip ĐÃ tách: `cuaSoCu`/`chungCa`) — tiếng gốc KHÔNG được ra ở bất kỳ
     đường nào; pha trên C2 (clip CHƯA tách: `cuaSoMoi`, giây 20) — ĐÚNG MỘT chủ. Hai chủ có thể có: thẻ `<video>` không câm,
     và đường PCM (`pcmOwns` — `VideoPlayer` CỐ Ý câm thẻ khi PCM cầm tiếng). Bản cũ chỉ hỏi «thẻ câm?» nên đọc thẻ câm trên C2
     thành lỗi khi PCM đang cầm tiếng, và KHÔNG thấy được đôi tiếng (thẻ mở + PCM). Mọi MẪU được hỏi, không chỉ mẫu cuối;
     thiếu cột chủ tiếng ⇒ «không đo được», không phải ✗. Bản đầu của phép (đòi câm ở cả sáu pha) đã đỏ OAN ở C2 — con số
     ấy đã sửa, không nới; vế C2 giữ nó làm ĐỐI CHỨNG ÂM: thiếu/đôi tiếng gốc ở C2 vẫn là ✗. */
  const phaTrenC1 = moiPha.filter((x) => x.ten.startsWith('cuaSoCu') || x.ten.startsWith('chungCa'));
  const phaTrenC2 = moiPha.filter((x) => x.ten.startsWith('cuaSoMoi'));
  const chu = phanChuTieng(phaTrenC1, phaTrenC2);
  if (chu.phan === 'khong-do-duoc') console.log(`⊘ BỎ QUA MỘT PHẦN — ⑦ chủ tiếng gốc KHÔNG ĐO ĐƯỢC: ${chu.lyDo}`);
  else {
    P('⑦ chủ tiếng gốc: clip ĐÃ tách ⇒ không đường nào ra tiếng gốc; clip CHƯA tách ⇒ ĐÚNG MỘT chủ (thẻ <video> HOẶC PCM)',
      chu.phan === 'xanh', chu.lyDo);
  }

  const md = kq.manD || {};
  P('⑧ MÀN D · CỬA 4 chặt hơn KHÔNG chặn nhầm clip khác cùng nguồn',
    md.daTachC2 === true && md.soDaiSau === md.soDaiTruoc + 1,
    `tách C2 trả về ${md.daTachC2}, số dải ${md.soDaiTruoc} → ${md.soDaiSau}`);

  console.log('');
  console.log('══ PHÁN ═══════════════════════════════════════════════════════════════════════');
  let do_ = 0;
  for (const x of phep) {
    if (!x.ok) do_++;
    console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ct ? `  — ${x.ct}` : ''}`);
  }
  console.log('');
  console.log(`check:cut:keotay:app — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
  if (do_) process.exitCode = 1;
}

main().catch((e) => { console.error(String(e.message || e)); process.exitCode = 1; });
