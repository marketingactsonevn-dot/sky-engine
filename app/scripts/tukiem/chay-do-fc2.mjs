#!/usr/bin/env node
/**
 * GATE `check:cut:fc2:app` — FC-2 TRÊN BẢN `.app` (11/09 tối).
 *
 * Bốn mũi của FC-2 đều đã có cổng jsdom + render thật bằng sidecar, và chúng chứng minh ĐƯỜNG
 * XUẤT đúng. Cái chúng KHÔNG chứng minh được là LỚP VẼ XEM THỬ, vì jsdom không có
 * `CanvasRenderingContext2D`, không giải mã được một khung `<video>` nào, và không có đồng hồ
 * phát thật:
 *
 *   · B-ROLL vẽ bằng `ctx.drawImage(<video>, …)` — «đoạn có hiện trên khung xem không» chỉ trả
 *     lời được ở đây.
 *   · ĐƯỜNG CONG đọc giá trị theo giờ rồi vẽ — «vẽ ĐÚNG CHỖ» là một con số pixel.
 *   · HÀNG ẨN phải biến lớp phủ khỏi khung xem, không chỉ khỏi file ra.
 *   · MÀN CHUYỂN CẢNH là một `fillRect` có `globalAlpha`, và bảng màn đo từ ffmpeg thật.
 *
 * MỖI PHÉP ĐỀU CÓ ĐỐI CHỨNG: đo lúc TẮT rồi đo lúc BẬT, và đòi hai số khác nhau theo đúng chiều.
 * Một phép chỉ đo lúc bật không phân biệt được «vẽ đúng» với «vẽ bừa».
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-fc2.mjs [--giu]
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:fc2:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-fc2-${process.pid}`);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 150;

function chet(msg) { throw new Error(msg); }
function timBinary() {
  // R09: chọn binary qua `chonBinary` (một chủ với mọi người lái bản cài) — chỉ nhận SKY_APP_PATH.
  try {
    return chonBinary('check:cut:fc2:app', { bien: [], goiY: 'gate này chỉ có nghĩa SAU `tauri build`.' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
function dungFixture() {
  if (!existsSync(FFMPEG)) chet(`không có ffmpeg sidecar ${FFMPEG}`);
  const dich = join(SAN, 'nguon-10s.mp4');
  /* NGUỒN TRẮNG PHẲNG + tiếng: mọi pixel sáng như nhau nên «có vẽ gì lên không» đọc được bằng
     alpha của lớp phủ, không lẫn với nội dung. Mười giây để còn chỗ cho hai mảnh nhóm gộp. */
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=white:size=640x360:rate=30:duration=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=10',
    '-t', '10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', dich],
    { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  return dich;
}

/* BA FILE B-ROLL KHÁC KHỔ cho phép «thêm lớp lúc đang dừng». Lỗi 13/09 là một CUỘC ĐUA giữa khung
   đầu tiên được trình và lượt vẽ ngay sau `seeked`: bộ giải mã NGUỘI thì thua (khoá luồng chính
   1 004 ms, không pixel), ấm thì thắng — trên mã lỗi, một lượt thêm đơn lẻ xanh ~một nửa số lần.
   Mỗi file một khổ là mỗi lần một thẻ mới, một luồng giải mã mới; phép phán đòi CẢ BA sạch. */
function dungBroll() {
  return [[480, 270], [854, 480], [1280, 720], [640, 480]].map(([w, h]) => {
    const dich = join(SAN, `broll-${w}x${h}.mp4`);
    const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', `color=c=white:size=${w}x${h}:rate=30:duration=4`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dich], { encoding: 'utf8' });
    if (r.status !== 0) chet(`ffmpeg hỏng khi dựng B-roll ${w}x${h}: ${r.stderr || r.error}`);
    return dich;
  });
}

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:cut:fc2:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  const fixture = dungFixture();
  const [b1, b2, b3, brollKhongTua] = dungBroll();
  const brolls = [b1, b2, b3];
  const outputDir = join(SAN, 'ra');
  mkdirSync(outputDir, { recursive: true });
  const raJson = join(SAN, 'ket-qua-fc2.json');
  console.log(`▸ binary   ${bin}\n▸ fixture  ${fixture}`);
  let con = null;
  const loi = [];
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=fc2',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'fc2', path: fixture, outputDir, brolls, brollKhongTua }]),
      SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10),
    };
    console.log(`▸ chạy     SKY_SELFTEST=1 …?kichban=fc2 (hạn ${HAN_GIAY} s)`);
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));
    const batDau = Date.now();
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, 'check:cut:fc2:app', (k) => k.buoc, () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    if (bang(kq, loi.join(''))) process.exitCode = 1;
  } finally {
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true }); else console.log(`▸ giữ sân  ${SAN}`);
  }
}

function bang(kq, log) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => {
    console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`);
    if (!ok) hong += 1;
  };
  const b = kq.buoc ?? {};
  if (b.loi) { console.error(log); P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]); }
  P('app mount được <App> thật trong WKWebView', b.mount === true, kq.moiTruong?.url ?? '');
  P('khung xem có LỚP PHỦ 2D thật để đọc pixel', b.coLopPhu === true);

  const m = (v) => (v ? `${v.veO}/${v.tongO} ô · tâm ngang ${v.tamNgang} · alpha TB ${v.alphaTB}` : 'không đọc được');
  const truoc = b.truocBroll ?? {};
  const sau = b.sauBroll ?? {};
  const gan = b.sauGan ?? {};
  const k = b.khung;
  P(`player khai khung hình trên canvas (\`data-khung-hinh\` ${k ? `${k.x} ${k.y} ${k.w}×${k.h}` : '—'} trong canvas ${b.canvas?.join('×') ?? '—'}) — mọi lưới dưới đây đo TRONG khung`,
    !!k && k.w >= 16 && k.h >= 16);
  /* WEBVIEW CÓ VẼ KHÔNG — phán TRƯỚC mọi phép pixel. Cửa sổ bị che/ẩn ⇒ WebKit ngưng rAF lẫn rVFC ⇒
     lưới 0 ô, khe 0 ms: năm phép đỏ giả. Mỗi lượt thêm kéo ≥ 100 ms ⇒ ở 60 Hz phải có ≥ 5 nhịp. */
  const cacLuot = [{ nhipRaf: b.nhipRaf }, ...(Array.isArray(b.thuThem) ? b.thuThem : [])];
  const itNhip = Math.min(...cacLuot.map((l) => (typeof l.nhipRaf === 'number' ? l.nhipRaf : 0)));
  P(`webview VẼ trong lúc đo (ít nhịp rAF nhất trong ${cacLuot.length} lượt thêm: ${Number.isFinite(itNhip) ? itNhip : '—'} ≥ 5)${itNhip < 5 ? ' — CỬA SỔ BỊ CHE/ẨN? mọi phép pixel dưới đây vô nghĩa, đo lại khi màn rảnh' : ''}`,
    itNhip >= 5);
  console.log('  — 1 · B-ROLL vẽ THẬT bằng drawImage(<video>) trong WKWebView');
  P(`trước khi thêm: lớp phủ TRỐNG (${m(truoc)})`, (truoc.veO ?? 99) === 0);
  /* 0,35 × 255 = 89: hệ số «lớp không vào file» của vòng vẽ (VideoPlayer, `willShip`). ±15 là bờ mép
     nội suy + nén h264 của fixture trắng phẳng. */
  P(`sau khi thêm, CHƯA gắn clip: B-roll hiện THẬT sau ${b.msToiHinh ?? '—'} ms (hạn 2 500) và MỜ 35 % — «không vào file» (${m(sau)})`,
    b.msToiHinh != null && (sau.veO ?? 0) >= 8 && Math.abs((sau.alphaTB ?? 0) - 89) <= 15);
  /* Lỗi 13/09: `drawImage` lên thẻ chưa trình khung khoá luồng chính 1 001 ms. Khe bình thường đo được
     dưới tải 20 (máy bận): ≤ ~60 ms. 400 ms tách hai lớp ấy xa cả hai phía. */
  P(`vòng vẽ KHÔNG khoá luồng chính lúc thẻ B-roll vừa nạp: khe rAF dài nhất ${b.kheRafMax ?? '—'} ms ≤ 400`,
    typeof b.kheRafMax === 'number' && b.kheRafMax <= 400);
  P(`xoá ba lớp thử ⇒ lớp phủ trống lại (${m(b.sauThu ?? {})}) — lưới đo không bị lớp cũ đánh lừa`, (b.sauThu?.veO ?? 99) === 0);
  const thu = Array.isArray(b.thuThem) ? b.thuThem : [];
  const moTaThu = thu.map((t) => `${t.kho}: ${t.msToiHinh ?? '∞'} ms · khe ${t.kheRafMax} ms · α ${t.o?.alphaTB ?? '—'}`).join(' | ');
  P(`thêm ${thu.length}/4 lớp B-roll lúc đang dừng — ba file KHÁC KHỔ (có tua) + một lớp đặt TẠI đầu đọc (không tua, đường của thước): lớp nào cũng hiện ≤ 2 500 ms, mờ 35 %, khe rAF ≤ 400 ms (${moTaThu || 'không đo được'})`,
    thu.length === 4 && thu.every((t) => t.msToiHinh != null && (t.o?.veO ?? 0) >= 8 && Math.abs((t.o?.alphaTB ?? 0) - 89) <= 15 && t.kheRafMax <= 400));
  P(`gắn vào clip ⇒ vẽ ĐỦ, đúng chỗ đặt (tâm 0,5) (${m(gan)})`,
    (gan.veO ?? 0) >= 8 && (gan.alphaTB ?? 0) > 150 && Math.abs((gan.tamNgang ?? -9) - 0.5) <= 0.06);

  const dau = b.congDau ?? {};
  const cuoi = b.congCuoi ?? {};
  console.log('  — 2 · ĐƯỜNG CONG đọc theo giờ: lớp phủ đi từ TRÁI sang PHẢI');
  P(`đầu clip tâm ngang ${dau.tamNgang} · cuối clip ${cuoi.tamNgang} — phải TĂNG rõ rệt`,
    (dau.tamNgang ?? 1) > 0 && (cuoi.tamNgang ?? 0) - (dau.tamNgang ?? 0) > 0.15,
    `${m(dau)} → ${m(cuoi)}`);

  console.log('  — 3 · HÀNG ẨN biến lớp phủ khỏi KHUNG XEM, không chỉ khỏi file ra');
  P(`ẩn hàng ⇒ lớp phủ trống (${m(b.khiAn ?? {})})`, (b.khiAn?.veO ?? 99) === 0);
  const vmT = b.vatMepTrong ?? {};
  const vmN = b.vatMepNgoai ?? {};
  P(`lớp VẮT QUA MÉP TRÊN khung: trong khung có vẽ (${m(vmT)}), dải viền ngoài khung ${vmN.veO ?? '—'}/${vmN.tongO ?? '—'} ô — phép cắt khung (\`ctx.clip\`) có mắt`,
    (vmT.veO ?? 0) >= 8 && (vmN.tongO ?? 0) >= 20 && vmN.veO === 0);

  const trong = b.trongChuyenCanh ?? {};
  const trongNgoaiKhung = b.trongChuyenCanhNgoaiKhung ?? {};
  const ngoai = b.ngoaiChuyenCanh ?? {};
  console.log('  — 4 · MÀN CHUYỂN CẢNH «chìm qua đen» vẽ thật trong cửa sổ, và chỉ trong đó');
  /* Màn đục hoàn toàn ở P = 0,20 và phủ TRỌN khung ⇒ ≥ 90 % ô trong khung (bản cũ đếm trên cả canvas
     và đòi > 200/361 — trên khung 9:16 với nguồn 16:9 màn đục vẫn chỉ trúng 133 ô). */
  P(`TRONG cửa sổ có màn phủ khung hình (${m(trong)})`,
    (trong.tongO ?? 0) > 0 && (trong.veO ?? 0) / trong.tongO >= 0.9 && (trong.alphaTB ?? 0) > 60);
  P(`…và màn KHÔNG tràn ra viền quanh khung (${trongNgoaiKhung.veO ?? '—'}/${trongNgoaiKhung.tongO ?? '—'} ô ngoài khung có vẽ)`,
    (trongNgoaiKhung.tongO ?? 0) >= 20 && trongNgoaiKhung.veO === 0);
  P(`NGOÀI cửa sổ KHÔNG có màn (${m(ngoai)}) — đối chứng âm`, (ngoai.veO ?? 99) === 0);

  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ fc2:app — B-roll, đường cong, hàng ẩn và màn chuyển cảnh đều vẽ THẬT'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}
main().catch((e) => { console.error(`✗ ${e.message}`); process.exitCode = 1; });
