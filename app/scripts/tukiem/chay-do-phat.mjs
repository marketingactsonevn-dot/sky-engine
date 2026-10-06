#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:cut:phat:app` — PHÁT LIÊN TỤC QUA NHIỀU NGUỒN, ĐO TRONG WEBVIEW THẬT (06/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ THÊM MỘT GATE NẶNG NỮA. Ba mục FC-01/02/03 của Đại ca đều là chuyện của ĐỒNG HỒ và
 * của ĐỘ TRỄ: hình có chạy tiếp qua mối nối không, nhạc có bám thước không, và khi lướt REC thì
 * kết quả seek về muộn có ghi đè vị trí vừa chọn không. Trong jsdom không có thứ nào trong ba
 * thứ ấy — `currentTime` là một ô nhớ, `play()` không bao giờ bị từ chối, và khe rỗi luôn sẵn
 * sàng nên cú publish ngay sau mối nối tự sửa trạng thái, che mất bệnh (đo 06/09). §L-10 và
 * §L-12 của `BAY-NATIVE.md` đã trả giá hai lần cho đúng lớp lỗi này.
 *
 * Cơ chế dùng lại nguyên `check:cut:bed:app`: `SKY_SELFTEST=1` ⇒ app không mở giao diện, nó lái
 * webview `main` sang `/index.html?kichban=phat` (`src/cut/tukiem/doPhat.tsx`) rồi nộp JSON qua
 * `tu_kiem_ket_qua`. Trang đo chỉ ĐO; mọi phán quyết nằm ở đây.
 *
 * FIXTURE: ba video ĐỘ DÀI KHÁC NHAU (6 / 4 / 5 s) + một file nhạc dài hơn cả ba (25 s). Độ dài
 * khác nhau là điều kiện CẦN của FC-01: bệnh sinh ra khi đồng hồ của element nguồn cũ LỚN HƠN
 * `endTime` của clip nguồn mới, tức khi nguồn trước dài hơn nguồn sau. Ba nguồn để đi qua HAI
 * mối nối — bản lỗi qua được mối nối thứ nhất.
 *
 * DÙNG:
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-phat.mjs
 *   SKY_PHAT_BIN="…/target/debug/retouch-engine" node app/scripts/tukiem/chay-do-phat.mjs   (dev)
 *   … --giu   giữ sân tạm (fixture + JSON) để soi tay
 *
 * R09 (24/09) — HAI ĐIỀU KIỆN TRƯỚC KHI PHÁN. (1) Cửa sổ đo được KÍCH HOẠT (`kichHoatCuaSo`, cùng khuôn
 * `chay-do-bed.mjs`): lượt 2.6 đầu tiên chạy trong cửa sổ không được kích hoạt, bộ hẹn giờ bị ghìm, 67 mốc/29 s
 * thay vì ~290, và bàn đo phán ✗ 11,07 s — một con số của CÁI HẸN GIỜ, không phải của app. (2) Mỗi pha lấy mẫu
 * phải qua `kiemNhipMau` (mốc ≥ 7/s · rAF ≥ 20/s · không mốc nào lúc trang ẩn); thiếu ⇒ `⊘ KHÔNG ĐO ĐƯỢC` mã 3,
 * không bao giờ ✗. Mỗi lượt in biên nhận (loại người chạy + danh tính binary/bản dựng).
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, KhongDoDuoc, kiemNhipMau, MA_KHONG_DO_DUOC, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:phat:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');

/* `/private/tmp` chứ không `os.tmpdir()`: sổ quyền asset protocol khai `/private/tmp/**` TƯỜNG
   MINH. Một fixture ngoài scope là `asset://` trả 403, và triệu chứng của nó trông y hệt bệnh. */
const SAN = '/private/tmp/sky-phat-do-gate';
const HAN_GIAY = Number(process.env.SKY_PHAT_TIMEOUT_S || 600);

/**
 * Ba nguồn ĐỘ DÀI GIẢM DẦN + một dải nhạc dài hơn cả ba — và thứ tự giảm dần là ĐIỀU KIỆN CẦN,
 * không phải một lựa chọn cho đẹp. Bệnh FC-01 sinh ra khi đồng hồ của element nguồn CŨ lớn hơn
 * `endTime` của clip nguồn MỚI; ở mối nối CUỐI (nguồn 3 ngắn nhất, phía sau không còn clip nào)
 * điều đó thành «hết timeline» ⇒ vào máy đuôi sớm, hình đứng, nút vẫn sáng. Đảo thứ tự lại là
 * gate xanh trong lúc bệnh còn nguyên — đúng lớp gate chết mà §L-10 đã kể.
 */
const HINH = [
  { ten: 'hinh1', giay: 6 },
  { ten: 'hinh2', giay: 4 },
  { ten: 'hinh3', giay: 3 },
  /* ═══ 09/09 — MƯỜI BA NGUỒN NỮA, VÀ CHÚNG KHÔNG PHẢI ĐỂ CHO NHIỀU ══════════════════════════
     Boss báo bệnh FC-01 TÁI PHÁT sau khi trần `MAX_SOURCES = 6` được gỡ, và mô tả kèm một dữ kiện
     mà gate cũ không thể chạm tới: «hơn sáu nguồn». Gate cũ dựng đúng BA — nếu bệnh chỉ nổ từ
     nguồn thứ tư trở đi thì nó xanh vĩnh viễn trong lúc bệnh còn nguyên (đúng lớp gate chết của
     §L-10). Mười sáu nguồn cho lượt 8 · 12 · 16, và độ dài vẫn theo luật cũ — mỗi bộ ba GIẢM DẦN,
     vì bệnh sinh khi đồng hồ nguồn CŨ lớn hơn `endTime` của clip nguồn MỚI. */
  /* BỐN TRONG SỐ ẤY LÀ FILE «KHÓ», và đó mới là phần đáng giá. Fixture cũ toàn `testsrc2` +
     `h264_videotoolbox` + `-t` chẵn: ba luồng dài BẰNG NHAU, `format.duration` bằng đúng đuôi
     video, không edit list, fps nguyên. Máy quay thật thì không bao giờ như thế. `probe.durationSec`
     đọc `format.duration` (`engine/ffmpegArgs.ts` › `parseProbeOutput`) = luồng DÀI NHẤT, còn `<video>.duration`
     của WebKit là độ dài PHIM. Hai số ấy lệch nhau là clip khai `endTime` xa hơn chỗ thẻ có thể
     tới — và `autoAdvanceDecision` khi đó trả `wait` VĨNH VIỄN (xem `store/timeMap.ts` › `autoAdvanceDecision`). Bốn kiểu
     dưới đây là bốn cách lệch thường gặp nhất ngoài đời. */
  { ten: 'hinh4', giay: 5, kieu: 'tiengdai' },
  { ten: 'hinh5', giay: 4 },
  { ten: 'hinh6', giay: 2 },
  { ten: 'hinh7', giay: 5, kieu: 'ntsc' },
  { ten: 'hinh8', giay: 3 },
  { ten: 'hinh9', giay: 2 },
  { ten: 'hinh10', giay: 4, kieu: 'hinhdai' },
  { ten: 'hinh11', giay: 3 },
  { ten: 'hinh12', giay: 2 },
  { ten: 'hinh13', giay: 5, kieu: 'bframe' },
  { ten: 'hinh14', giay: 4 },
  { ten: 'hinh15', giay: 3 },
  { ten: 'hinh16', giay: 2 },
];

/** Bộ tham số ffmpeg cho mỗi kiểu file khó — trả về [args-vào, args-ra] quanh đích. */
function argsKieu(kieu, giay) {
  const v = (d, r = '30') => ['-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=${r}:d=${d}`];
  const a = (d) => ['-f', 'lavfi', '-i', `sine=frequency=330:sample_rate=48000:duration=${d}`];
  const raVT = ['-c:v', 'h264_videotoolbox', '-b:v', '4M', '-pix_fmt', 'yuv420p', '-g', '30',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'];
  const raX264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-bf', '3', '-g', '30',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'];
  switch (kieu) {
    // Tiếng SỐNG LÂU HƠN hình: `format.duration` = đuôi TIẾNG, còn khung cuối đứng im nửa giây.
    case 'tiengdai': return [[...v(giay - 0.5), ...a(giay)], [...raVT]];
    // Hình sống lâu hơn tiếng — chiều ngược lại của cùng một cái lệch.
    case 'hinhdai': return [[...v(giay), ...a(giay - 0.5)], [...raVT]];
    // 29,97 fps: `format.duration` thành 5,005 s trong khi tiếng dừng ở 5,000.
    case 'ntsc': return [[...v(giay, '30000/1001'), ...a(giay)], [...raX264]];
    // B-frame ⇒ ffmpeg ghi edit list bù DTS âm; WebKit tôn edit list, ffprobe đếm cả track.
    case 'bframe': return [[...v(giay), ...a(giay)], [...raX264]];
    default: return [[...v(giay), ...a(giay)], [...raVT, '-t', String(giay)]];
  }
}
const NHAC_GIAY = 25;

/**
 * SỐ NGUỒN CỦA CÁC LƯỢT PHỤ — «3» ĐỨNG HAI ĐẦU LÀ CHỦ Ý, KHÔNG PHẢI THỪA.
 *
 * Lượt 3 ĐẦU danh sách là ĐỐI CHỨNG DƯƠNG: cấu hình đã biết là xanh (06/09) phải xanh lại, không
 * thì máy đo hỏng và cả lượt bị vứt. Lượt 3 CUỐI danh sách tách hai giả thuyết khác hẳn nhau mà
 * cùng một triệu chứng: «đỏ theo SỐ NGUỒN» (thì 16 đỏ, 3-cuối xanh) và «đỏ theo TÍCH LUỸ rác qua
 * các lượt» (thì 3-cuối cũng đỏ). Không có nó thì một kết luận «lỗi phụ thuộc số nguồn» chỉ là
 * một lời kể.
 *
 * VÀ SỐ 4 LÀ CON SỐ QUAN TRỌNG NHẤT TRONG DANH SÁCH — nó là CÂU TRẢ LỜI cho câu hỏi «có phải lỗi
 * theo số nguồn không». `hinh4` là file lệch độ dài đầu tiên, nên BỐN nguồn là cấu hình NHỎ NHẤT
 * còn dựng lại được bệnh. Đo 09/09 với bản vá gỡ ra: 3 nguồn XANH, 4 nguồn ĐỎ. Tức số nguồn KHÔNG
 * phải biến số — hình dạng của FILE mới là. Càng thả nhiều file thì càng dễ vớ phải một file lệch,
 * và đó là toàn bộ lý do bệnh chỉ lộ ra khi Boss thả hơn sáu nguồn.
 */
const SO_NGUON_LUOT = (process.env.SKY_PHAT_SO_NGUON || '3,4,8,16,3')
  .split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x >= 2);

/** Đứng yên bao lâu thì gọi là HÌNH ĐỨNG (FC-01) — rộng gấp nhiều lần một cú hoán đổi khe. */
const DUNG_TOI_DA_MS = 1500;

function chet(msg) { throw new Error(msg); }

function ff(args, ten) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${ten}: ${r.stderr || r.error}`);
}

function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  const ra = [];
  for (const h of HINH) {
    const dich = join(SAN, `${h.ten}-${h.giay}s${h.kieu ? `-${h.kieu}` : ''}.mp4`);
    if (!existsSync(dich)) {
      const [vao, raArgs] = argsKieu(h.kieu, h.giay);
      ff(['-y', '-hide_banner', '-loglevel', 'error', ...vao, ...raArgs, dich], dich);
    }
    ra.push({ nhanh: h.ten, path: dich });
  }
  const nhac = join(SAN, `nhac-${NHAC_GIAY}s.m4a`);
  if (!existsSync(nhac)) {
    ff(['-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=44100:duration=${NHAC_GIAY}`,
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-t', String(NHAC_GIAY), nhac], nhac);
  }
  ra.push({ nhanh: 'nhac', path: nhac });
  /* Nhánh giả `soNguon`: `SKY_SELFTEST_FIXTURE` là kênh DUY NHẤT người gọi nói được với trang đo
     (xem `tukiem.rs`), nên danh sách số nguồn đi nhờ đúng kênh ấy thay vì mọc thêm một biến môi
     trường thứ hai mà `tukiem.rs` phải biết. Trang đo lọc nhánh `hinh*` nên nó không lẫn vào. */
  ra.push({ nhanh: 'soNguon', path: SO_NGUON_LUOT.join(',') });
  return ra;
}

function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_PHAT_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:cut:phat:app', { bien: ['SKY_PHAT_BIN'],
      goiY: 'Ví dụ: SKY_APP_PATH="app/src-tauri/target/release/bundle/macos/SKY Engine.app"\n'
        + '  Đang dựng dở? SKY_PHAT_BIN="app/src-tauri/target/debug/retouch-engine" + `npm run dev` đang chạy.' });
  } catch (e) { return chet(e.message); }
}

async function main() {
  const { bin, app } = timBinary();
  const fixtures = dungFixture();
  bn = inBienNhan('check:cut:phat:app', app ? 'ban-cai' : 'binary-dev', bin);
  for (const f of fixtures) {
    if (f.nhanh === 'soNguon') { console.log(`▸ lượt     ${f.path} nguồn`); continue; }
    console.log(`▸ fixture  ${f.nhanh.padEnd(6)} ${f.path} (${(statSync(f.path).size / 1048576).toFixed(1)} MB)`);
  }

  const raJson = join(SAN, 'ket-qua.json');
  rmSync(raJson, { force: true });
  let con = null;
  /* NHỊP TIM: trang tự kiểm không có stdout. Cổng HTTP cục bộ này nhận một dòng mỗi pha / mỗi ~1 s phát; chỉ IN RA
     khi trang không nộp kết quả hoặc khi gọi `--nhip` — lượt xanh không thêm một chữ nào vào log. */
  const nhipTim = [];
  const tNhip0 = Date.now();
  const mayNhip = createServer((req, res) => {
    nhipTim.push(`  +${((Date.now() - tNhip0) / 1000).toFixed(1).padStart(6)} s  ${decodeURIComponent((req.url || '').split('?')[1] || '')}`);
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
    res.end();
  });
  await new Promise((ok) => mayNhip.listen(0, '127.0.0.1', ok));
  fixtures.push({ nhanh: 'nhipTim', path: `http://127.0.0.1:${mayNhip.address().port}/nhip` });
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=phat',
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(90, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     SKY_SELFTEST_TRANG=/index.html?kichban=phat (hạn ${HAN_GIAY} s)`);
    const log = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    const batDau = Date.now();
    let kichHoat = null;
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      // Cửa sổ đã có ⇒ đưa lên trước MỘT lần (R09). Bản dev (SKY_PHAT_BIN) không có `.app` để kích hoạt.
      if (kichHoat === null && app && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(app); console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, 'check:cut:phat:app', (k) => k.mocPhat, () => {
      console.error(log.join('').slice(-6000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    // Trang KHÔNG nộp được kết quả (`het-gio`, ném lỗi): stderr/stdout của app là manh mối duy nhất — lượt 22:18
    // (17/09) hết 580 s mà không ai biết vì sao, vì nhánh này từng vứt log đi.
    if (!kq.ok || process.argv.includes('--nhip')) {
      console.error(log.join('').slice(-6000));
      console.error(`── nhịp tim của trang (${nhipTim.length} dòng; 40 dòng cuối) ──\n${nhipTim.slice(-40).join('\n')}`);
    }
    kiemNhip(kq);
    return phan(kq);
  } finally {
    giet(con);
    mayNhip.close();
    mayNhip.closeAllConnections?.();
    if (!GIU) rmSync(raJson, { force: true });
  }
}

/**
 * ĐỐI CHỨNG NHỊP (R09) — mỗi pha lấy mẫu 100 ms phải đủ dày, rAF phải có nhịp, trang không được ẩn. Thiếu ⇒ NÉM
 * `KhongDoDuoc` (⊘, mã 3): phán ✗ trên mốc thưa là đọc bộ hẹn giờ bị ghìm thành «hình đứng» — đúng lỗi lượt 2.6.
 */
function kiemNhip(kq) {
  if (!kq.ok) return; // trang báo hỏng — `phan` nói ra
  const pha = [['phát chính', kq.mocPhat], ...(kq.nhieuNguon || []).map((L) => [`lượt #${L.thuTu} · ${L.soNguon} nguồn`, L.moc])];
  const ds = pha.map(([ten, moc]) => ({ ten, ...kiemNhipMau(moc) }));
  console.log('');
  console.log('══ ĐỐI CHỨNG NHỊP (mốc/s · rAF/s · mốc lúc ẩn) ═══════════════════════════════════════');
  for (const d of ds) {
    console.log(`  ${d.ten.padEnd(22)} ${d.mocMoiGiay.toFixed(1).padStart(5)} mốc/s · ${d.rafMoiGiay === null ? '   —' : d.rafMoiGiay.toFixed(1).padStart(5)} rAF/s · ẩn ${d.soAn} · ${d.giay.toFixed(1)} s — ${d.du ? 'đủ' : d.lyDo}`);
  }
  const thieu = ds.filter((d) => !d.du);
  if (thieu.length) throw new KhongDoDuoc('check:cut:phat:app', thieu.map((d) => `${d.ten}: ${d.lyDo}`).join(' | '));
}

function phan(kq) {
  const phep = [];
  const P = (ten, ok, chiTiet = '') => phep.push({ ten, ok, chiTiet });
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 3000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  const phat = kq.mocPhat || [];
  const luot = kq.mocLuot || [];
  const [noi1, noi2] = kq.moiNoi;

  console.log('');
  console.log('══ PHA PHÁT ═══════════════════════════════════════════════════════════════════');
  console.log(`  nguồn        ${kq.nguon.join(' · ')}  (${kq.daiNguon.join(' / ')} s ⇒ tổng ${kq.tongHinh} s)`);
  console.log(`  nhạc ngoài   ${kq.daiNhac} s   ·  mối nối tại ${noi1} s và ${noi2} s`);
  console.log(`  mốc          ${phat.length} (100 ms/mốc)`);

  // ── FC-01 ────────────────────────────────────────────────────────────────────────────────
  const nguonDaChieu = [];
  for (const m of phat) if (m.nguon && nguonDaChieu[nguonDaChieu.length - 1] !== m.nguon) nguonDaChieu.push(m.nguon);
  P(`cả BA nguồn đều lên hình, đúng thứ tự dựng (đo: ${nguonDaChieu.join(' → ') || '—'})`,
    nguonDaChieu.length >= 3 && nguonDaChieu[0] === kq.nguon[0] && nguonDaChieu[1] === kq.nguon[1] && nguonDaChieu[2] === kq.nguon[2]);

  const quaNoi = (t) => phat.some((m) => m.playhead > t + 0.15) ;
  P(`playhead đi QUA mối nối 1 (${noi1} s)`, quaNoi(noi1));
  P(`playhead đi QUA mối nối 2 (${noi2} s)`, quaNoi(noi2));
  P(`playhead tới cuối thước hình (${kq.tongHinh} s)`, phat.some((m) => m.playhead >= kq.tongHinh - 0.4));

  // «Hình đứng» = playhead không nhích trong lúc còn phát và KHÔNG ở trong máy đuôi.
  let dungLauNhat = 0; let dungTai = null; let moc = null;
  for (const m of phat) {
    if (!m.dangPhat || m.duoi) { moc = null; continue; }
    if (moc && Math.abs(m.playhead - moc.playhead) < 0.02) {
      const d = m.t - moc.t;
      if (d > dungLauNhat) { dungLauNhat = d; dungTai = moc.playhead; }
    } else moc = m;
  }
  P(`hình KHÔNG đứng quá ${DUOI(DUNG_TOI_DA_MS)} khi đang phát (lâu nhất ${dungLauNhat} ms${dungTai === null ? '' : ` tại ${dungTai} s`})`,
    dungLauNhat <= DUNG_TOI_DA_MS);

  /* CÚ NHẢY VỌT = dấu vân tay của FC-01: đồng hồ nguồn CŨ đọc qua bản đồ clip nguồn MỚI tuyên
     «clip này xong rồi» ⇒ máy phát hoặc nuốt trọn một clip, hoặc vào máy đuôi sớm — cả hai đều
     hiện ra thành một bước nhảy của playhead lớn hơn nhiều lần khoảng 100 ms giữa hai mốc. */
  let voNhat = 0; let voTai = null;
  for (let i = 1; i < phat.length; i += 1) {
    const a = phat[i - 1]; const b = phat[i];
    if (!a.dangPhat || !b.dangPhat) continue;
    const d = b.playhead - a.playhead;
    if (d > voNhat) { voNhat = d; voTai = a.playhead; }
  }
  P(`playhead KHÔNG nhảy vọt giữa hai mốc 100 ms (lớn nhất ${voNhat.toFixed(2)} s tại ${voTai === null ? '—' : voTai.toFixed(2)} s ≤ 1,5)`,
    voNhat <= 1.5, 'nuốt một clip hoặc vào máy đuôi sớm');

  const cuoi = phat[phat.length - 1] || {};
  P(`tới cuối: trạng thái nút khớp với hình (isPlaying=${cuoi.dangPhat}, đuôi=${cuoi.duoi}, playhead=${cuoi.playhead})`,
    cuoi.dangPhat === false || cuoi.duoi === true);

  // ── FC-02 ────────────────────────────────────────────────────────────────────────────────
  /* HAI PHÉP, VÀ CHÚNG NÓI HAI CHUYỆN KHÁC NHAU — đừng gộp.
     · VÒNG LẶP (bệnh Đại ca nghe thấy): nhạc tua NGƯỢC trong lúc THƯỚC KHÔNG NHÍCH. Đó là cầu
       chì `AUDIO_RESYNC_SEC` nắn về một `wanted` đã đứng yên, rồi lặp lại mỗi ~2 s. Phải là 0.
     · CÚ NẮN Ở MỐI NỐI (bản vá cố ý làm): nhạc lùi MỘT lần đúng lúc thước vừa chạy lại sau nhịp
       khựng của cú hoán đổi khe — nó là cách trả lại chỗ, không phải vòng lặp. Trần = số mối nối. */
  let tuaNguoc = 0; let vongLap = 0; let truoc = null;
  /** Chỗ của TỪNG cú tua ngược (thước · nhạc trước → sau · mối nối gần nhất) — để một ✗ nói được nó ở đâu (19/09 tối). */
  const cho = [];
  const oMoiNoi = (t) => kq.moiNoi.some((n) => Math.abs(t - n) <= 1.0);
  for (const m of phat) {
    if (m.bedCt === null || m.bedPaused !== false) { truoc = null; continue; }
    if (truoc !== null && m.bedCt < truoc.bedCt - 0.2) {
      tuaNguoc += 1;
      const gan = kq.moiNoi.reduce((g, n) => (Math.abs(m.playhead - n) < Math.abs(m.playhead - g) ? n : g), kq.moiNoi[0] ?? NaN);
      cho.push(`thước ${truoc.playhead.toFixed(2)}→${m.playhead.toFixed(2)} s · nhạc ${truoc.bedCt.toFixed(2)}→${m.bedCt.toFixed(2)} s · mối nối gần ${gan} s`);
      // Ngoài vùng mối nối = không có gì để trả lại ⇒ đó là vòng lặp, không phải cú nắn.
      if (!oMoiNoi(m.playhead) && !oMoiNoi(truoc.playhead)) vongLap += 1;
    }
    truoc = m;
  }
  P(`nhạc KHÔNG tự lặp: 0 lần tua ngược NGOÀI vùng mối nối (đo ${vongLap})`, vongLap === 0,
    `đúng vòng lặp 1–2 giây Đại ca nghe thấy — ${cho.join(' | ') || 'không có cú tua nào'}`);
  P(`cú nắn ở mối nối không quá số mối nối (đo ${tuaNguoc} ≤ 2)`, tuaNguoc <= 2);
  const lech = phat.filter((m) => m.bedPaused === false && m.bedCt !== null).map((m) => Math.abs(m.bedCt - m.playhead));
  const lechMax = lech.length ? Math.max(...lech) : null;
  /* 0,6 s: số đo sau bản vá là 0,35 s tối đa (trung vị 0,14) trên ba nguồn / hai mối nối. Trước
     bản vá nắn-ở-mối-nối: 1,02 s và KHÔNG bao giờ về — mỗi mối nối cộng thêm ~0,5 s vĩnh viễn. */
  P(`nhạc bám thời gian thước (lệch tối đa ${lechMax === null ? '—' : lechMax.toFixed(2)} s ≤ 0,6)`,
    lechMax !== null && lechMax <= 0.6, 'nhạc chạy theo canh riêng');

  // ── FC-03 ────────────────────────────────────────────────────────────────────────────────
  console.log('');
  console.log('══ PHA LƯỚT REC ═══════════════════════════════════════════════════════════════');
  const buoc = luot.filter((m) => m.pha === 'luot');
  let keoLech = 0;
  for (const m of buoc) {
    if (typeof m.xin === 'number' && Math.abs(m.playhead - m.xin) > 0.35) keoLech += 1;
  }
  let soManCho = 0; let truocCho = false;
  for (const m of luot) { if (m.manCho && !truocCho) soManCho += 1; truocCho = m.manCho; }
  const nha = luot.filter((m) => m.pha === 'nha');
  const nhaCuoi = nha[nha.length - 1] || {};
  console.log(`  bước lướt ${buoc.length} · lệch quá 0,35 s: ${keoLech} · màn chờ hiện ${soManCho} lần`);
  P(`REC bám vị trí vừa chọn trong lúc lướt (số bước lệch > 0,35 s = ${keoLech} ≤ ${Math.ceil(buoc.length * 0.1)})`,
    keoLech <= Math.ceil(buoc.length * 0.1));
  P(`nhả tay: REC dừng ĐÚNG chỗ (xin ${nhaCuoi.xin}, đo ${nhaCuoi.playhead})`,
    typeof nhaCuoi.playhead === 'number' && Math.abs(nhaCuoi.playhead - nhaCuoi.xin) <= 0.35);
  P(`màn chờ «Opening preview…» không nhấp nháy liên tục (${soManCho} lần ≤ 2)`, soManCho <= 2);

  /* ══ HAI CON SỐ ĐỘ DÀI (09/09) ═══════════════════════════════════════════════════════════
     `probe.durationSec` (= `format.duration`, luồng dài nhất) so với `<video>.duration` của
     WebKit (= độ dài phim). `probe > thẻ` là bẫy chết: clip khai `endTime` xa hơn chỗ thẻ có thể
     tới ⇒ `autoAdvanceDecision` trả `wait` mãi mãi ⇒ máy phát đứng ngay mép nguồn với nút vẫn
     sáng. Không nới ngưỡng: 1 ms là đúng con số `EPS_SEC` mà `timeMap.ts` dùng để so. */
  const dd = kq.doDai || [];
  if (dd.length) {
    console.log('');
    console.log('══ ĐỘ DÀI: ffprobe ↔ WKWebView ════════════════════════════════════════════════');
    const xau = [];
    for (const d of dd) {
      const lech = d.probe !== null && d.the !== null ? d.probe - d.the : null;
      if (lech !== null && lech > 0.001) xau.push(`${d.ten} (+${lech.toFixed(3)} s)`);
      console.log(`  ${d.ten.padEnd(30)} probe ${String(d.probe).padEnd(8)} thẻ ${String(d.the).padEnd(8)}`
        + `${lech === null ? '—' : (lech > 0.001 ? `LỆCH +${lech.toFixed(3)} s ⇒ kẹt wait` : 'ok')}`);
    }
    /* ĐỐI CHỨNG DƯƠNG CỦA CHÍNH BÀN ĐO — và nó là một phép «PHẢI CÓ», không phải «PHẢI KHÔNG».
       File lệch KHÔNG phải lỗi cần chặn: nó là hình dạng có thật của mọi file quay bằng máy thật,
       và app phải SỐNG QUA nó. Cái phải canh là bàn đo còn giữ được ít nhất một file như thế —
       mất nó thì mọi phép dưới đây xanh trong khi bệnh còn nguyên, đúng lớp gate chết §L-10. */
    P(`bàn đo còn ÍT NHẤT MỘT file khai độ dài xa hơn đuôi phim — đối chứng dương (đo ${xau.length})`,
      xau.length >= 1, 'mất fixture lệch thì cả pha phát dưới đây không còn canh được gì');
  }

  /* ══ PHA NHIỀU NGUỒN (09/09) ══════════════════════════════════════════════════════════════
     Boss: «play hết đoạn 1 source thì PAUSE lại không chạy tiếp sang source kế, nhưng nút pause
     vẫn chưa dừng; click vào vị trí source kế thì nó play tiếp.» Ba dấu vân tay của lời tả ấy đo
     được riêng rẽ, nên chúng thành BA phép riêng chứ không gộp thành một chữ «mượt»:
       ① thước ĐỨNG trong lúc `isPlaying` còn bật (hình đứng, nút vẫn sáng);
       ② thước KHÔNG qua được một mối nối nào đó (dừng lại đúng ở mép source);
       ③ tới hết hạn mà `isPlaying` vẫn bật (nút không bao giờ tự tắt) — ở lượt phụ KHÔNG có nhạc
          nên không có máy đuôi nào để bênh cho việc ấy.
     Và một phép CHẨN ĐOÁN đứng cạnh: `src` của thẻ đang hoạt động có khớp `videoUrl` của store
     không. Lệch một lượt commit là đúng thiết kế của bản vá FC-01; lệch MÃI thì effect play đứng
     yên vĩnh viễn — đó là cơ chế, không phải triệu chứng, nên nó được đo riêng để khỏi đoán. */
  const luots = kq.nhieuNguon || [];
  if (luots.length) {
    console.log('');
    console.log('══ PHA NHIỀU NGUỒN ════════════════════════════════════════════════════════════');
    console.log('  lượt  nguồn  thước tới   mối nối qua   đứng lâu nhất   isPlaying cuối   lệch src↔store   kết thúc');
    for (const L of luots) {
      const mo = L.moc || [];
      const cuoiL = mo[mo.length - 1] || {};
      const toiDa = mo.reduce((a, m) => Math.max(a, m.playhead), 0);
      const quaBao = L.moiNoi.filter((n) => mo.some((m) => m.playhead > n + 0.15)).length;

      let dungLau = 0; let dungO = null; let neo = null;
      for (const m of mo) {
        if (!m.dangPhat || m.duoi) { neo = null; continue; }
        if (neo && Math.abs(m.playhead - neo.playhead) < 0.02) {
          const d = m.t - neo.t;
          if (d > dungLau) { dungLau = d; dungO = neo.playhead; }
        } else neo = m;
      }
      // Lệch `src`↔`videoUrl` liên tục lâu nhất — cơ chế của cửa sổ nói dối, đo bằng ms.
      let lechLau = 0; let lechTu = null;
      for (const m of mo) {
        if (m.khop === false) { if (lechTu === null) lechTu = m.t; lechLau = Math.max(lechLau, m.t - lechTu); }
        else lechTu = null;
      }
      const nguonLen = [];
      for (const m of mo) if (m.nguon && nguonLen[nguonLen.length - 1] !== m.nguon) nguonLen.push(m.nguon);

      console.log(`  #${String(L.thuTu).padEnd(4)} ${String(L.soNguon).padEnd(6)} `
        + `${toiDa.toFixed(2)}/${L.tongHinh}s`.padEnd(12)
        + `${quaBao}/${L.moiNoi.length}`.padEnd(14)
        + `${dungLau} ms${dungO === null ? '' : ` @${dungO}s`}`.padEnd(16)
        + `${String(cuoiL.dangPhat)}`.padEnd(17)
        + `${lechLau} ms`.padEnd(17)
        + `${L.ketThuc}`);

      const nhan = `lượt #${L.thuTu} · ${L.soNguon} nguồn`;
      P(`${nhan}: qua HẾT ${L.moiNoi.length} mối nối (đo ${quaBao})`, quaBao === L.moiNoi.length,
        `đứng lại ở mối nối thứ ${quaBao + 1} (${L.moiNoi[quaBao]} s)`);
      P(`${nhan}: thước tới cuối (${L.tongHinh} s; đo ${toiDa.toFixed(2)})`, toiDa >= L.tongHinh - 0.5,
        'không chạy hết thước');
      P(`${nhan}: hình KHÔNG đứng quá ${DUOI(DUNG_TOI_DA_MS)} khi đang phát (lâu nhất ${dungLau} ms${dungO === null ? '' : ` tại ${dungO} s`})`,
        dungLau <= DUNG_TOI_DA_MS, 'hình đứng mà nút vẫn sáng — đúng lời Boss tả');
      /* HẾT HẠN ≠ BỆNH. Bàn đo cắt ngang một lượt còn đang chạy thì `isPlaying` tất nhiên còn
         bật — đọc nó là bệnh chính là cái đồng hồ chờ đã làm hỏng lượt đo đầu tiên (09/09). */
      P(`${nhan}: máy phát TỰ DỪNG trong hạn (kết thúc: ${L.ketThuc})`, L.ketThuc === 'dung',
        'hết hạn mà vẫn chưa dừng — hoặc bệnh, hoặc hạn quá ngắn: đọc cột «thước tới» để tách');
      P(`${nhan}: hết lượt thì nút TỰ TẮT (isPlaying=${cuoiL.dangPhat})`, cuoiL.dangPhat === false,
        'nút treo ở trạng thái đang phát');
      P(`${nhan}: đủ ${L.soNguon} nguồn lên hình (đo ${nguonLen.length})`, nguonLen.length >= L.soNguon,
        `chỉ chiếu được ${nguonLen.length}`);
      P(`${nhan}: src thẻ ↔ videoUrl store không lệch quá ${DUOI(DUNG_TOI_DA_MS)} (đo ${lechLau} ms)`,
        lechLau <= DUNG_TOI_DA_MS, 'cửa sổ nói dối không đóng — effect play đứng yên vĩnh viễn');
    }
  }

  console.log('');
  let do_ = 0;
  for (const p of phep) {
    console.log(`  ${p.ok ? '✓' : '✗'} ${p.ten}${p.ok ? '' : ` — ${p.chiTiet}`}`);
    if (!p.ok) do_ += 1;
  }
  console.log('');
  console.log(`check:cut:phat:app — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
  return do_;
}

const DUOI = (ms) => `${ms} ms`;
/** Biên nhận của lượt chạy (R09) — gán trong `main`. */
let bn = null;

main()
  .then((n) => { if (n) process.exitCode = 1; })
  .catch((e) => {
    if (e instanceof KhongDoDuoc) { console.log(e.message); process.exitCode = MA_KHONG_DO_DUOC; return; }
    console.error(String(e.message || e));
    process.exitCode = 1;
  });
