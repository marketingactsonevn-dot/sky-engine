#!/usr/bin/env node
/**
 * GATE `check:cut:tocdo:ramp:app` — ĐƯỜNG TỐC ĐỘ «TUỲ CHỈNH» TRÊN BẢN `.app` (W03 · TAY-D18 T4, 25/09).
 *
 * Lái bản `.app` qua `SKY_SELFTEST` với `?kichban=tocdoramp` (xem đầu `src/cut/tukiem/doTocDoRamp.tsx`): <App> thật,
 * clip A + clip B kề, «Tuỳ chỉnh», KÉO chấm bằng PointerEvent ở toạ độ màn hình thật (`getScreenCTM` của SVG sống,
 * đối chứng bằng hộp layout), một bước undo, nhấp đúp thêm/bỏ chấm, nam châm tắt + lấn clip kế ⇒ từ chối có lời
 * (0 bước undo) cùng đối chứng dương (ngắn lại ⇒ nhận), rồi phát clip ramp và phát vắt mối nối ramp → clip kế.
 * Tiếng không đo ở đây (tai Boss, TAY-D18 T4).
 *
 * Bản jsdom (`check:cut:tocdo:ramp`) VẪN là hợp đồng trong cổng cha; bàn này chỉ thêm cái jsdom không có: ma trận
 * màn hình và phép thử trúng của WebKit, và thẻ <video> thật chạy theo đường.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-tocdo-ramp.mjs [--giu] [--ra <thư-mục>] [--giutieng=0|1]
 *   node app/scripts/tukiem/chay-do-tocdo-ramp.mjs --kiem=<ket-qua-tocdo-ramp.json>   (chấm lại biên nhận, không dựng app)
 *   (bản dev: SKY_TOCDO_BIN=app/src-tauri/target/debug/retouch-engine + `npm run dev` đang chạy)
 *
 * Mã thoát: 0 xanh · 1 có phép ✗ / người lái ném · 3 `⊘ KHÔNG ĐO ĐƯỢC` (nhịp mẫu lúc phát không đủ — cửa sổ bị ghìm).
 * `--ra <thư-mục>` ghi JSON kết quả của trang (kèm biên nhận người lái) + `tocdo-ramp.log` ra đó, `--giu` giữ sân.
 *
 * BỀN (25/09 — hai lượt chạy lại 2.8 chạm hạn Rust 140 s mà mù, lượt đầy đủ duy nhất chạy cạnh một app mồ côi):
 *   · NHỊP TIM: cổng HTTP cục bộ; trang bắn một dòng mỗi pha + mỗi giây (pha · ẩn/hiện · nhịp rAF). Mọi dòng + stdout/
 *     stderr của app LUÔN ghi vào `tocdo-ramp.log` (thư mục `--ra`, không thì thư mục tạm — đường được in).
 *   · HẠN TRANG: trang nộp phần đã đo với dấu `het-gio-trang` TRƯỚC hạn Rust; trang bị ghìm (nhịp mỗi giây thưa / rAF
 *     đứng / ẩn) lúc ấy ⇒ ⊘, không thì ✗.
 *   · SỞ HỮU TIẾN TRÌNH: app sinh `detached` + `soHuu` ⇒ mọi đường ra (xong, ném, Ctrl-C, SIGTERM, `alarm`) giết cả nhóm.
 *   · BẢN KHÁC CÙNG BUNDLE ID (app Boss có thể đang mở): KHÔNG chạm, KHÔNG đánh hỏng — ghi vào biên nhận; kích hoạt cửa
 *     sổ chỉ khi bản duy nhất là CHÍNH con của người lái (pid), lúc nhịp đầu và lại lúc vào pha phát, rồi hỏi phía trước.
 *   · ĐỐI CHỨNG 4c: tốc độ hằng 1×/2× cùng clip, cùng lượt — in cạnh pha 4 để quy đồng hồ chậm về nấc ramp hay môi trường.
 *     (25/09 tối) + 3× hằng và số callback rVFC của thẻ active mỗi mốc — kiểm «WKWebView không gọi rVFC khi > 2×».
 *   · TREO (25/09 chiều — xem «TREO Ở 4c» đầu `doTocDoRamp.tsx`): trang bắn `play>`/`play<` quanh mỗi `play()`.
 *     `--giutieng=0|1` lật thẻ «giữ đường tiếng» (N72) cho CẢ lượt — A/B của lượt treo. Hạn Rust tới mà nhịp cuối nói
 *     «ẨN» ⇒ ⊘ (WebKit treo tiến trình web của view ẩn — trang không thể nộp); nhịp cuối là `play>` không có `play<` ⇒
 *     người lái nói rõ thẻ nào kẹt trong lời gọi `play()` đồng bộ.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { banCungBundle, chanManHinhKhoa, docKetQua, kichHoatCuaSo, phiaTruoc } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, KhongDoDuoc, kiemNhipMau, MA_KHONG_DO_DUOC, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

const GATE = 'check:cut:tocdo:ramp:app';
/** `--kiem=<ket-qua-tocdo-ramp.json>` (sau 2.9): CHỈ chấm lại một biên nhận đã có — không dựng app, không hỏi màn khoá.
 *  Dùng cho ĐỐI CHỨNG ÂM của các phép (vd. biên nhận thước đứng ở mối nối phải đỏ 4b). */
const KIEM = process.argv.find((a) => a.startsWith('--kiem='))?.slice('--kiem='.length);
if (!KIEM) chanManHinhKhoa(GATE); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-tocdo-ramp-${process.pid}`);
const GIU = process.argv.includes('--giu');
const iRa = process.argv.indexOf('--ra');
const RA = iRa > 0 && process.argv[iRa + 1] ? resolve(process.argv[iRa + 1]) : null;
const HAN_GIAY = 150;
/** Hạn Rust (`SKY_SELFTEST_TIMEOUT_S`) và hạn TRANG — tính từ gốc giờ của trang (mở trang ~ ngay sau `setup`), chừa 20 s
 *  cho khởi động webview + nộp; đồng hồ dự phòng của trang nộp thêm 3 s sau hạn này, vẫn dưới hạn Rust. */
const HAN_RUST_GIAY = HAN_GIAY - 10;
const HAN_TRANG_MS = (HAN_RUST_GIAY - 20) * 1000;
const LOG = RA ? join(RA, 'tocdo-ramp.log') : join(tmpdir(), `sky-tocdo-ramp-${process.pid}.log`);
/** `--giutieng=0|1`: ép thẻ «giữ đường tiếng» tắt/bật cho cả lượt (cùng khoá với `chay-do-hieusuat.mjs`); vắng ⇒ mặc định. */
/** `--doxacnhan=0|1|2` (sau 3.5, làn FP): cách XÁC NHẬN CHỖ ĐỖ của khe rỗi cho CẢ lượt (`datCheDoXacNhanDo`) — A/B trên cùng bản. */
const DO_XAC_NHAN = (() => { const a = process.argv.find((x) => x.startsWith('--doxacnhan=')); const v = a ? Number(a.slice(12)) : NaN; return v === 0 || v === 1 || v === 2 ? v : null; })();
/** `--caodobo=0|1` (sau 3.5, làn FP): chính sách CAO ĐỘ của thẻ ẩn lúc bò cho CẢ lượt (`datCaoDoBo`) — A/B trên cùng bản. */
const CAO_DO_BO = (() => { const a = process.argv.find((x) => x.startsWith('--caodobo=')); return a ? a.slice(10) !== '0' : null; })();
const GIU_TIENG = (() => { const a = process.argv.find((x) => x.startsWith('--giutieng=')); return a ? a.slice(11) !== '0' : null; })();
/** `--nguon=<file>` (26/09, làn F): phát MEDIA THẬT (máy quay, ≥ 10 s) thay fixture testsrc2 320×240 — giá của AVFoundation ở > 2×
 *  trên 4K khác hẳn trên 320×240. Vắng ⇒ fixture như cũ. */
const NGUON = process.argv.find((a) => a.startsWith('--nguon='))?.slice('--nguon='.length) ?? null;

/**
 * Đọc nhịp tim của một lượt KHÔNG nộp được (hạn Rust): nhịp cuối nói «ẨN» ⇒ view ẩn bị WebKit treo tiến trình (lượt l3
 * 25/09: `WebProcess::prepareToSuspend` ~7 s sau khi mở, rAF 0 suốt) — không đo được, không phải lỗi app. Còn nhịp
 * `play>` cuối không có `play<` của cùng thẻ theo sau ⇒ luồng chính trang đứng TRONG lời gọi `play()` đồng bộ ấy.
 */
function chanDoanTreo(nhip) {
  const trang = nhip.filter((d) => / · (AN|hien) · /.test(d));
  const cuoi = trang[trang.length - 1] ?? '';
  const an = / · AN · /.test(cuoi);
  let dungPlay = null;
  for (let i = nhip.length - 1; i >= 0; i -= 1) {
    const m = /play> (\S+)/.exec(nhip[i]);
    if (!m) continue;
    if (!nhip.slice(i + 1).some((d) => d.includes(`play< ${m[1]} `))) dungPlay = nhip[i].trim();
    break;
  }
  return { an, cuoi: cuoi.trim(), dungPlay };
}

function chet(msg) { throw new Error(msg); }
function timBinary() {
  // R09: SKY_APP_PATH thắng mọi biến binary riêng — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary(GATE, { bien: ['SKY_TOCDO_BIN', 'SKY_BED_BIN'],
      goiY: 'gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:cut:tocdo:app).' });
  } catch (e) { return chet(e.message); }
}
/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
function dungFixture() {
  if (NGUON) { if (!existsSync(NGUON)) chet(`không có --nguon ${NGUON}`); return resolve(NGUON); }
  if (!existsSync(FFMPEG)) chet(`không có ffmpeg sidecar ${FFMPEG}`);
  const dich = join(SAN, 'nguon-10s.mp4');
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=10', '-t', '10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', dich], { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  return dich;
}

/** Bản cùng bundle ID lúc khởi (app Boss có thể đang mở) — ghi biên nhận, KHÔNG chạm, KHÔNG đánh hỏng lượt đo. */
function banKhacLucKhoi() {
  try {
    return banCungBundle();
  } catch (e) {
    return [{ pid: null, duong: `không hỏi được lsappinfo: ${String(e).slice(0, 80)}` }];
  }
}

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan(GATE, app ? 'ban-cai' : 'binary-dev', bin);
  const banKhac = banKhacLucKhoi();
  console.log(`▸ bản cùng bundle ID TRƯỚC khi dựng: ${banKhac.length}${banKhac.length ? ` (${banKhac.map((b) => `pid ${b.pid} ${b.duong}`).join(' | ')}) — không chạm; cửa sổ đo có thể không được kích hoạt` : ''}`);
  mkdirSync(SAN, { recursive: true });
  const fixture = dungFixture();
  const raJson = join(SAN, 'ket-qua-tocdo-ramp.json');
  console.log(`▸ binary   ${bin}\n▸ fixture  ${fixture}\n▸ log      ${LOG}`);
  let con = null;
  const loi = [];
  /* NHỊP TIM — cùng khuôn `chay-do-hieusuat.mjs`. Nhịp đầu = trang đã chạy, cửa sổ đã có ⇒ kích hoạt; vào pha phát (4…)
     ⇒ kích hoạt lại; nhịp kế sau mỗi lần kích hoạt ⇒ hỏi app phía trước có phải con của người lái không. */
  const nhipTim = [];
  const tNhip0 = Date.now();
  const kichHoat = [];
  let hoiPhiaTruoc = false;
  let daKichPhat = false;
  const kich = (luc) => {
    if (!app || !con?.pid) return;
    const r = kichHoatCuaSo(app, { pid: con.pid });
    kichHoat.push({ luc, kq: r });
    nhipTim.push(`        kích hoạt cửa sổ (${luc}): ${r}`);
    hoiPhiaTruoc = r.startsWith('đã kích hoạt');
  };
  const mayNhip = createServer((req, res) => {
    const dong = decodeURIComponent((req.url || '').split('?')[1] || '');
    nhipTim.push(`+${((Date.now() - tNhip0) / 1000).toFixed(1).padStart(6)} s  ${dong}`);
    if (hoiPhiaTruoc) {
      hoiPhiaTruoc = false;
      const f = phiaTruoc();
      const dung = !!f && f.pid === con?.pid;
      kichHoat.push({ luc: 'phia-truoc', kq: f ? `${f.ten} pid ${f.pid}${dung ? ' = app đo' : ' ≠ app đo'}` : 'không hỏi được' });
      nhipTim.push(`        phía trước: ${kichHoat[kichHoat.length - 1].kq}`);
    }
    if (!kichHoat.length) kich('nhịp đầu');
    else if (!daKichPhat && /^pha 4/.test(dong)) { daKichPhat = true; kich('vào pha phát'); }
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
    res.end();
  });
  await new Promise((ok) => mayNhip.listen(0, '127.0.0.1', ok));
  const urlNhip = `http://127.0.0.1:${mayNhip.address().port}/nhip`;
  let thoat = null;
  let daGhiLog = false;
  const ghiLog = () => {
    daGhiLog = true;
    try {
      mkdirSync(dirname(LOG), { recursive: true });
      writeFileSync(LOG, `${loi.join('')}\n── nhịp tim của trang (${nhipTim.length} dòng) ──\n${nhipTim.join('\n')}\n── mã thoát app: ${thoat} ──\n`);
    } catch (e) { console.error(`  (không ghi được log ${LOG}: ${e.message})`); }
  };
  const inNhip = () => console.error(`── nhịp tim của trang: ${nhipTim.length} dòng; 16 dòng cuối (đủ ở ${LOG}) ──\n${nhipTim.slice(-16).join('\n')}`);
  try {
    const env = { ...process.env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=tocdoramp',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'tocdoramp', path: fixture, nhipTim: urlNhip, hanTrangMs: HAN_TRANG_MS,
        ...(GIU_TIENG === null ? {} : { giuTieng: GIU_TIENG }), ...(DO_XAC_NHAN === null ? {} : { doXacNhan: DO_XAC_NHAN }), ...(CAO_DO_BO === null ? {} : { caoDoBo: CAO_DO_BO }) }]),
      SKY_SELFTEST_TIMEOUT_S: String(HAN_RUST_GIAY), RUST_BACKTRACE: '1' };
    console.log(`▸ chạy     SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=tocdoramp (hạn người lái ${HAN_GIAY} s · Rust ${HAN_RUST_GIAY} s · trang ${HAN_TRANG_MS / 1000} s)`);
    // `detached` + `soHuu`: nhóm tiến trình riêng, giết được trên MỌI đường ra của người lái (xem `_nguoilai.mjs`).
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));
    const batDau = Date.now();
    con.on('exit', (code, tin) => { thoat = code ?? tin; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      // Trang chưa bắn nhịp nào sau 6 s (cổng nhịp hỏng?) ⇒ vẫn kích hoạt MỘT lần như bản cũ.
      if (!kichHoat.length && Date.now() - batDau > 6000) kich('dự phòng 6 s');
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    ghiLog();
    let kq;
    try {
      kq = docKetQua(raJson, GATE, (k) => (k.buoc && (k.buoc.soPhanTu || k.buoc.loi)) || null, () => {
        console.error(loi.join('').slice(-6000));
        inNhip();
        console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
      });
    } catch (e) {
      const cd = chanDoanTreo(nhipTim);
      if (cd.an) throw new KhongDoDuoc(GATE, `cửa sổ đo ẨN tới nhịp cuối («${cd.cuoi}») — WebKit treo tiến trình web của view ẩn, trang không thể nộp (${e.message})`);
      if (cd.dungPlay) console.error(`▸ trang đứng TRONG play(): nhịp cuối «${cd.dungPlay}» không có «play<» theo sau — luồng chính kẹt trong lời gọi đồng bộ của thẻ media${GIU_TIENG === null ? '' : ` (giữ tiếng ${GIU_TIENG ? 'BẬT' : 'TẮT'})`}`);
      throw e;
    }
    kq.nguoiLai = { banKhacLucKhoi: banKhac, kichHoat, nhipTim: nhipTim.length, log: LOG, hanTrangMs: HAN_TRANG_MS, hanRustGiay: HAN_RUST_GIAY };
    console.log(`▸ kích hoạt: ${kichHoat.map((k) => `${k.luc}: ${k.kq}`).join(' · ') || 'không lần nào'}`);
    if (RA) {
      mkdirSync(RA, { recursive: true });
      writeFileSync(join(RA, 'ket-qua-tocdo-ramp.json'), JSON.stringify(kq, null, 2));
      console.log(`▸ ghi kết quả trang + biên nhận người lái → ${join(RA, 'ket-qua-tocdo-ramp.json')}`);
    }
    const hg = kq.buoc?.hetGioTrang;
    if (hg) {
      console.log(`▸ HẾT GIỜ TRANG (het-gio-trang): dừng ở pha «${hg.pha}» lúc ${(hg.sauMs / 1000).toFixed(1)} s / hạn ${(hg.hanMs / 1000).toFixed(0)} s${hg.duPhong ? ' (đồng hồ dự phòng — kẹt ngoài `ngu`)' : ''}${hg.dangDo ? ` · lượt phát dở «${hg.dangDo.ten}» ${hg.dangDo.moc?.length ?? 0} mẫu` : ''}`);
      inNhip();
    }
    kiemNhip(kq);
    if (hg) {
      // Trang bị ghìm lúc ấy (nhịp mỗi giây thưa / rAF đứng / ẩn) ⇒ hết giờ là của bộ hẹn giờ, không phải của app: ⊘.
      const d = kiemNhipMau(kq.buoc?.nhipGiay, { mocMoiGiay: 0.7, rafMoiGiay: 20 });
      console.log(`▸ nhịp mỗi giây cả lượt: ${d.mocMoiGiay.toFixed(2)} mốc/s · ${d.rafMoiGiay === null ? '—' : d.rafMoiGiay.toFixed(1)} rAF/s · ẩn ${d.soAn} — ${d.du ? 'đủ ⇒ hết giờ tính là ✗' : d.lyDo}`);
      if (!d.du) throw new KhongDoDuoc(GATE, `het-gio-trang ở pha «${hg.pha}» trong lúc trang bị ghìm: ${d.lyDo}`);
    }
    if (bang(kq, loi.join(''))) process.exitCode = 1;
  } finally {
    giet(con);
    mayNhip.close();
    mayNhip.closeAllConnections?.();
    if (!daGhiLog) ghiLog();
    if (!GIU) rmSync(SAN, { recursive: true, force: true }); else console.log(`▸ giữ sân  ${SAN}`);
  }
}

/**
 * ĐỐI CHỨNG NHỊP (R09) cho pha PHÁT — mốc 100 ms phải dày, rAF phải có nhịp, trang không ẩn. Thiếu ⇒ `KhongDoDuoc`
 * (⊘, mã 3): phán «thước không tiến» trên cửa sổ bị ghìm là đọc bộ hẹn giờ thành lỗi app.
 */
function kiemNhip(kq) {
  const thieu = [];
  const dc = kq.buoc?.doiChungTocDo;
  for (const [ten, pha] of [['phát trong clip ramp', kq.buoc?.phat], ['đối chứng 1×', dc?.mot], ['đối chứng 2×', dc?.hai], ['phát vắt mối nối', kq.buoc?.phatMoiNoi],
    ['đường cũ trong clip ramp', kq.buoc?.phatCu], ['đường cũ vắt mối nối', kq.buoc?.phatMoiNoiCu]]) {
    if (!Array.isArray(pha?.moc)) continue; // trang không tới pha này — bảng nói ra
    const d = kiemNhipMau(pha.moc);
    console.log(`▸ nhịp ${ten}: ${d.mocMoiGiay.toFixed(1)} mốc/s · ${d.rafMoiGiay === null ? '—' : d.rafMoiGiay.toFixed(1)} rAF/s · ẩn ${d.soAn} · ${d.giay.toFixed(1)} s — ${d.du ? 'đủ' : d.lyDo}`);
    if (!d.du) thieu.push(`${ten}: ${d.lyDo}`);
  }
  if (thieu.length) throw new KhongDoDuoc(GATE, thieu.join(' | '));
}

/** Tốc độ trung bình của đường (diện tích hình thang) — phép độc lập với `tbDuong` của app, chỉ để đối chiếu độ dài. */
function tbDuongDoc(duong) {
  let s = 0;
  for (let i = 1; i < duong.length; i += 1) s += ((duong[i].v + duong[i - 1].v) / 2) * (duong[i].x - duong[i - 1].x);
  return s;
}
const gan = (a, b, e) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= e;
const toiDich = (p, x, v, ex = 0.015, eo = 0.12) => !!p && gan(p.x, x, ex) && Math.abs(Math.log2(p.v / v)) <= eo;
const J = (x) => JSON.stringify(x);
/** Trần TRÌNH KHUNG của bản dựng (26/09): hở ≤ 2 chu kỳ khung 24 fps + nhịp màn hình; sai quỹ đạo ≤ ~1 khung 24 fps. */
const HO_MAX_MS = 100;
const SAI_MAX_MS = 45;
/** Mỗi cú gán `playbackRate` trong cửa sổ đo: `@ms→rate (ms đồng bộ; hụt ms; mốc tiến +ms)` — xem «GIÁ MỖI NẤC» của
 *  `doTocDoRamp.tsx`: `hutMs` = (∫nấc − Δnguồn)/nấc; `dungMs` chỉ là KHOẢNG LẤY MẪU tới mốc 100 ms kế đã tiến, không phải
 *  thời gian thẻ đứng. Trang cũ không ghi ⇒ im; biên nhận trước 3.1 (`--kiem`) không có `hutMs` ⇒ «—». */
function inDoiRate(q) {
  if (!Array.isArray(q?.doiRate)) return;
  const hut = (h) => (h === undefined ? '—' : h === null ? 'gộp nấc kế/vắt mối' : `${h} ms`);
  const ds = q.doiRate.map((r) => `@${r.t}→${r.v} (${r.ms ?? '?'} ms; hụt ${hut(r.hutMs)}; mốc tiến ${r.dungMs === null ? 'không tới hết cửa sổ' : `+${r.dungMs} ms`})`);
  console.log(`      sau mỗi nấc (gán playbackRate · ${q.suKienRate ?? '?'} ratechange · hụt = (∫nấc − Δnguồn)/nấc · mốc tiến = khoảng lấy mẫu 100 ms, KHÔNG phải thời gian đứng): ${ds.join(' ') || '— không gán lần nào trong cửa sổ'}`);
}

function bang(kq, log) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => { console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`); if (!ok) hong += 1; };
  /* TRÌNH KHUNG của bản dựng (26/09, làn F): hở giữa hai khung đã trình ≤ HO_MAX_MS và sai quỹ đạo ≤ SAI_MAX_MS — chỉ phán khi
     cửa sổ đo phát bản dựng (đường cũ in như đối chứng). Biên nhận cũ (trước 26/09) không có `trinh` ⇒ im. */
  /* Phán TRONG clip ramp (A): mối nối A → B là cú lật khe của MỌI mối nối (giá `play()` thẻ đỗ sẵn — §D), in riêng dưới dạng
     «mối nối» cho cả bản dựng lẫn đường cũ để so, không tính vào trần của đường tốc độ (lượt native đầu 26/09: 4b bản dựng
     hở 198 ms / bước sai −172 ms đúng ở mối, trong A 42 ms / 1 ms; đường cũ cùng lượt: mối 196 ms). */
  const kiemTrinh = (ten, q) => {
    const tr = q?.trinh;
    if (!tr?.proxy) return;
    const a = tr.theoClip?.clipA ?? tr;
    P(`${ten}: TRÌNH KHUNG bản dựng TRONG clip ramp — ${a.soKhung} khung, hở max ${a.hoMaxMs} ms (≤ ${HO_MAX_MS}), sai quỹ đạo max ${a.saiMaxMs} ms (≤ ${SAI_MAX_MS})`,
      a.soKhung >= 10 && a.hoMaxMs <= HO_MAX_MS && a.saiMaxMs <= SAI_MAX_MS, `cả cửa sổ: hở p95 ${tr.hoP95Ms} ms · sai p95 ${tr.saiP95Ms} ms · cuối ${tr.saiCuoiMs} ms · sai nguồn max ${tr.saiNguonMax} s`);
  };
  /* MỐI NỐI A → B (sau 3.5, brief F1): không cú đứng > HO_MAX_MS từ khung ra cuối tới hết cửa sổ (cú lật + clip kế lắng), và
     sai quỹ đạo ĐÃ LẮNG của clip kế (trung vị từ 400 ms sau khung đầu của nó) trong MỘT khung nguồn — thời gian mất ở mối nối mà
     hình không đuổi lại. Biên nhận trước trang sau-3.5 không có `sauMoiNoi` ⇒ ⊘ nói ra, không ✓. */
  const kiemMoiNoi = (ten, q, fps) => {
    const tr = q?.trinh;
    if (!tr) return;
    const s = tr.sauMoiNoi;
    if (!s) { console.log(`  [⊘] ${ten}: biên nhận không có «sauMoiNoi» (trang trước sau-3.5) — mối nối ${J(tr.moiNoi)}`); return; }
    const mot = 1000 / (fps > 0 ? fps : 30);
    P(`${ten}: MỐI NỐI A → B — hở tệ nhất từ khung ra cuối tới hết cửa sổ ${s.hoMaxMs} ms (≤ ${HO_MAX_MS}), sai quỹ đạo đã lắng của B ${s.saiLangMs} ms (|·| ≤ 1 khung ${mot.toFixed(0)} ms; ${s.soKhungLang} khung)`,
      s.hoMaxMs <= HO_MAX_MS && typeof s.saiLangMs === 'number' && Math.abs(s.saiLangMs) <= mot + 1 && s.soKhungLang >= 5, `mối nối ${J(tr.moiNoi)} · lật ${J((q.lat ?? []).filter((e) => 'kind' in e || 'tuChoi' in e || 'duongLui' in e))}`);
    if (Array.isArray(tr.khungNgoai)) P(`${ten}: không khung CẮT BỎ nào được trình trong cửa sổ (khung ngoài mọi clip)`, tr.khungNgoai.length === 0, J(tr.khungNgoai));
  };
  const b = kq.buoc ?? {};
  if (b.loi) { console.error(log.slice(-4000)); P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]); }
  P('app mount được <App> thật trong WKWebView', b.mount === true,
    `${kq.moiTruong?.url ?? ''} · ${b.soPhanTu ?? '?'} phần tử · --ui-zoom ${b.uiZoom ?? '?'} · dpr ${kq.moiTruong?.dpr ?? '?'} · ${b.ngonNgu ?? '?'}${Array.isArray(b.loiCuaSo) && b.loiCuaSo.length ? ' · lỗi: ' + b.loiCuaSo.join(' | ') : ''}`);
  const bd = b.batDau ?? {};
  P(`fixture nạp qua ffprobe thật (${b.doDaiNguon} s); thẻ <video>; bảng clip bày bộ chọn «Đường tốc độ»`, b.doDaiNguon >= 9.9 && bd.coVideo === true && bd.coBoChon === true, J(bd));

  console.log('  — 1 · «Tuỳ chỉnh» qua <select> thật (nam châm BẬT)');
  const tc = b.tuyChinh ?? {};
  P('đường khởi đầu 1 → 0,5 → 1; đồ thị 3 chấm; bộ chọn ở «custom»', J(tc.duong?.map((p) => p.v)) === '[1,0.5,1]' && tc.soCham === 3 && tc.giaTriBoChon === 'custom', `${J(tc.duong)} · ${tc.soCham} chấm · ${tc.giaTriBoChon} · «${tc.nhanCham}»`);
  P('một bước undo «Clip speed»', tc.undoThem === 1 && tc.nhanHoanTac === 'Clip speed', `+${tc.undoThem} · ${tc.nhanHoanTac}`);
  P('chấm vẽ đúng chỗ của đường trong store (mô hình hình học của trang khớp đồ thị sống)', tc.chamKhop?.khop === true, tc.chamKhop?.chiTiet);
  P(`nam châm BẬT ⇒ clip B dồn về đuôi A (${tc.aDoDai} s = 8 / ${tc.tbMong})`, gan(tc.bTimelineStart, tc.aDoDai, 0.01), `B @ ${tc.bTimelineStart}`);

  console.log('  — 2 · KÉO chấm giữa (0,5 · 0,5×) → (0,3 · 2×) bằng PointerEvent ở toạ độ màn hình thật');
  const k = b.keo ?? {};
  if (k.loi) P('kéo được', false, k.loi);
  P(`toạ độ CTM ≡ hộp layout: tâm chấm lệch ${k.lechDauPx} px, điểm đích lệch ${k.lechDichPx} px (≤ 1,5)`, k.lechDauPx <= 1.5 && k.lechDichPx <= 1.5,
    `CTM ${J(k.dauCtm)}→${J(k.dichCtm)} · hộp ${J(k.dauHopCham)}→${J(k.dichHopSvg)}`);
  P('phép thử trúng của WebKit: tâm chấm (theo CTM) trúng CHÍNH chấm ấy; điểm đích nằm trong đồ thị', k.trungDauLaCham === true && k.trungDichTrongSvg === true, `${k.trungDau} · ${k.trungDich}`);
  P('lúc rê: store CHƯA đổi, chấm nháp ĐÃ dời trên đồ thị', k.giua?.storeDoi === false && (Math.abs((k.giua?.chamCx ?? 0) - (k.chamTruoc?.cx ?? 0)) >= 5 || Math.abs((k.giua?.chamCy ?? 0) - (k.chamTruoc?.cy ?? 0)) >= 5),
    `${J(k.chamTruoc)} → nháp ${J(k.giua)}`);
  const d2 = k.duongSauKeo ?? k.duongSau;
  P('nhả ⇒ điểm giữa tới ≈ (0,3 · 2×) (±0,015 · ±0,12 quãng tám); hai đầu giữ 1×', toiDich(d2?.[1], 0.3, 2) && d2?.[0]?.v === 1 && d2?.[2]?.v === 1, J(d2));
  P('ĐÚNG MỘT bước undo «Clip speed»', k.undoSau - k.undoTruoc === 1 && k.nhanHoanTac === 'Clip speed', `${k.undoTruoc} → ${k.undoSau} · ${k.nhanHoanTac}`);
  P('một undo() ⇒ trả ĐÚNG đường trước kéo; một redo() ⇒ đường sau kéo; chấm vẽ theo', J(k.undoMotLan?.duong) === J(k.duongTruoc) && J(k.redoMotLan?.duong) === J(d2)
    && k.undoMotLan?.chamKhop?.khop === true && k.redoMotLan?.chamKhop?.khop === true, `${J(k.undoMotLan?.duong)} · ${J(k.redoMotLan?.duong)}`);
  P('chấm sau nhả: aria-valuenow = tốc độ trong store', Number(k.chamSau?.ariaNow) === d2?.[1]?.v, `${k.chamSau?.ariaNow} / ${d2?.[1]?.v}`);
  P('nam châm BẬT ⇒ B dồn theo độ dài mới của A', gan(k.bTimelineStart, k.aDoDai, 0.01) && d2 && gan(k.aDoDai, 8 / tbDuongDoc(d2), 0.02), `A ${k.aDoDai} s · B @ ${k.bTimelineStart}`);
  console.log(`      miếng đệm pointer capture bắt ${k.soLoiCapture ?? '?'} lỗi (PointerEvent dựng tay không phải con trỏ đang hoạt động)`);

  console.log('  — 2b · nhấp đúp THẬT: lên đường (x 0,7) ⇒ thêm chấm; lên chấm mới ⇒ bỏ');
  const nd = b.nhapDup ?? {};
  if (nd.loi) P('nhấp đúp được', false, nd.loi);
  const th = nd.them ?? {};
  const moi = (th.duong ?? []).find((q) => Math.abs(q.x - 0.7) < 0.02);
  P('nhấp đúp lên đường ⇒ thêm MỘT chấm ở x ≈ 0,7 NGAY TRÊN đường cũ; ĐÚNG MỘT bước undo', th.trongSvg === true && th.soCham === (nd.duongTruoc?.length ?? 0) + 1 && !!moi
    && th.undoThem === 1 && th.chamKhop?.khop === true, `trúng ${th.trung} · ${J(th.duong)} · +${th.undoThem}`);
  const bo = nd.bo ?? {};
  P('nhấp đúp lên chấm mới ⇒ bỏ nó, về ĐÚNG đường cũ; ĐÚNG MỘT bước undo', bo.trungChamMoi === true && bo.veDuongCu === true && bo.undoThem === 1, `trúng ${bo.trung} · ${J(bo.duong)} · +${bo.undoThem}`);

  console.log('  — 3 · nam châm TẮT: kéo XUỐNG 0,25× (A dài ra, lấn B) ⇒ TỪ CHỐI');
  const v = b.vaCham ?? {};
  if (v.loi) P('kéo được', false, v.loi);
  P('nam châm đã TẮT; toạ độ CTM ≡ hộp layout (≤ 1,5 px)', v.nam === false && v.lechDauPx <= 1.5 && v.lechDichPx <= 1.5, `${v.lechDauPx} / ${v.lechDichPx} px`);
  P('cú kéo CÓ diễn ra: lúc rê chấm nháp đã dời (không thì «từ chối» là rỗng)', v.giua?.storeDoi === false && Math.abs((v.giua?.chamCy ?? 0) - (v.chamTruoc?.cy ?? 0)) >= 5, `${J(v.chamTruoc)} → nháp ${J(v.giua)}`);
  P('TỪ CHỐI: mảng clip cùng tham chiếu, đường y nguyên, 0 bước undo, redo không đổi', v.cungThamChieu === true && J(v.duongSau) === J(v.duongTruoc) && v.undoSau === v.undoTruoc && v.redoSau === v.redoTruoc,
    `undo ${v.undoTruoc}→${v.undoSau} · redo ${v.redoTruoc}→${v.redoSau} · ${J(v.duongSau)}`);
  const loiLyDo = (v.toast ?? []).find((t) => t.tone === 'warn' && typeof v.dauLoiMong === 'string' && v.dauLoiMong.trim().length > 10 && t.text.startsWith(v.dauLoiMong.trim()));
  P('toast «warn» nói LÝ DO (bản dịch theo ngôn ngữ đang dùng) và có trên màn hình', !!loiLyDo && loiLyDo.trenManHinh === true && v.coBanDich === true,
    `${J(v.toast)} · mong mở đầu «${v.dauLoiMong}»`);
  P('đồ thị về ĐƯỜNG CŨ (nháp bỏ); clip B không dời', v.chamKhopSauTuChoi?.khop === true && gan(v.bTimelineStart, k.bTimelineStart, 1e-9), `${v.chamKhopSauTuChoi?.chiTiet} · B @ ${v.bTimelineStart}`);

  console.log('  — 3b · đối chứng dương, nam châm vẫn TẮT: kéo LÊN 3× (A ngắn lại) ⇒ NHẬN');
  const dc = b.doiChung ?? {};
  if (dc.loi) P('kéo được', false, dc.loi);
  P('nhận: điểm giữa ≈ (0,3 · 3×), ĐÚNG MỘT bước undo', dc.nam === false && toiDich(dc.duongSau?.[1], 0.3, 3) && dc.undoSau - dc.undoTruoc === 1, `${J(dc.duongSau)} · undo ${dc.undoTruoc}→${dc.undoSau}`);
  P('nam châm tắt ⇒ B ĐỨNG YÊN (khe được phép); A dài đúng 8 / trung bình đường', gan(dc.bTimelineStart, k.bTimelineStart, 1e-9) && dc.duongSau && gan(dc.aDoDai, 8 / tbDuongDoc(dc.duongSau), 0.02) && dc.chamKhop?.khop === true,
    `A ${dc.aDoDai} s · B @ ${dc.bTimelineStart}`);

  console.log('  — 4 · phát clip ramp trong WKWebView');
  const p = b.phat ?? {};
  const giay = p.giayThat > 0 ? p.giayThat : NaN;
  P(`thẻ <video> chạy; thước tiến ${p.dThuoc} s trong ${p.giayThat} s thật (thước đi giờ thật: 0,8…1,2×)`, p.chay === true && p.dThuoc / giay >= 0.8 && p.dThuoc / giay <= 1.2);
  P(`cửa sổ đo nằm trọn trong clip A (${p.clipDau} → ${p.clipCuoi}); nguồn tiến ${p.dNguon} s ≈ ánh xạ của đường ${p.dNguonMong} s (±0,3); lệch tại từng mốc tối đa ${p.lechMocMax} s (≤ 0,4)`,
    p.clipDau === 'clipA' && p.clipCuoi === 'clipA' && typeof p.dNguon === 'number' && p.dNguon > 0.3 && gan(p.dNguon, p.dNguonMong, 0.3) && typeof p.lechMocMax === 'number' && p.lechMocMax <= 0.4);
  /* BẢN DỰNG SẴN (26/09, làn F): clip ramp phát file đã retime ở 1× ⇒ thẻ KHÔNG đổi nấc; đường cũ (bản dựng chưa xong/tắt)
     ⇒ phép cũ «đổi nấc theo đường». Pha 4 đo bản dựng, «4 · đường cũ» là đối chứng cùng lượt. */
  const bdr = b.banDung ?? {};
  P(`bản dựng sẵn của clip ramp XONG trước khi phát (${bdr.trangThai ?? 'không có'} · dựng ${bdr.msDung ?? '?'} ms · chờ ${bdr.msCho ?? '?'} ms${bdr.loi ? ` · ${bdr.loi}` : ''})`, bdr.trangThai === 'xong');
  if (p.trinh?.proxy) {
    P(`bản dựng: thẻ giữ 1× suốt cửa sổ (${J(p.rateThay)}), 0 cú gán playbackRate`, J(p.rateThay) === '[1]' && Array.isArray(p.doiRate) && p.doiRate.length === 0);
  } else {
    P(`playbackRate đổi nấc theo đường: ${J(p.rateThay)} (≥ 2 nấc, đỉnh > 1,2)`, Array.isArray(p.rateThay) && p.rateThay.length >= 2 && Math.max(...p.rateThay) > 1.2);
  }
  kiemTrinh('pha 4', p);
  const inMau = (q) => {
    if (!Array.isArray(q.moc)) return;
    console.log(`      mẫu (ms:thước/nguồn→mong/rate→mong)  ${q.moc.filter((_, i) => i % 3 === 0).map((m) => `${m.t}:${m.tl}/${m.src}→${m.srcMong}/${m.rate}→${m.rateMong}${m.P ? 'P' : ''}${m.S ? 'S' : ''}`).join(' ')}`);
    /* rVFC của thẻ active theo mốc (25/09 tối): chẩn đoán «> 2× không có rVFC» — số khung báo trong mỗi mốc 100 ms, kèm nấc. */
    if (typeof q.khungRvfc === 'number') {
      const giay = q.giayThat > 0 ? q.giayThat : NaN;
      const buoc = q.moc.slice(1).map((m, i) => `${m.k - q.moc[i].k}@${typeof m.rate === 'number' ? m.rate.toFixed(2) : '?'}`);
      console.log(`      rVFC thẻ active: ${q.khungRvfc} lần / ${q.giayThat} s (${(q.khungRvfc / giay).toFixed(1)}/s) · mỗi mốc (số@nấc): ${buoc.join(' ')}`);
    }
    /* TRÌNH KHUNG (26/09, làn F): hở giữa hai khung đã trình + sai quỹ đạo — xem `tomKhungTrinh` của trang. */
    const tr = q.trinh;
    if (tr) {
      const cl = q.chatLuong ?? {};
      const hieu = cl.truoc && cl.sau ? `${cl.sau[0] - cl.truoc[0]} khung hợp thành / ${cl.sau[1] - cl.truoc[1]} rơi` : 'không có';
      console.log(`      TRÌNH KHUNG${tr.proxy ? ' (BẢN DỰNG SẴN)' : ''}: ${tr.soKhung} khung · hở max ${tr.hoMaxMs} ms · p95 ${tr.hoP95Ms} ms · ${tr.hoTren60} hở > 60 ms`
        + ` · sai quỹ đạo max ${tr.saiMaxMs} ms · p95 ${tr.saiP95Ms} ms · cuối ${tr.saiCuoiMs} ms · sai nguồn max ${tr.saiNguonMax} s · getVideoPlaybackQuality ${hieu}`);
      const tc = Object.entries(tr.theoClip ?? {}).map(([c, v]) => `${c}: ${v.soKhung} khung, hở max ${v.hoMaxMs} / p95 ${v.hoP95Ms} ms, sai max ${v.saiMaxMs} ms`);
      const mn = (tr.moiNoi ?? []).map((m) => `${m.tu}→${m.den}: hở ${m.hoMs} ms, bước sai ${m.buocSaiMs} ms`);
      if (tc.length > 1 || mn.length) console.log(`        theo clip — ${tc.join(' · ')}${mn.length ? ` · MỐI NỐI ${mn.join(' · ')}` : ''}`);
    }
  };
  inMau(p);
  inDoiRate(p);
  if (b.phatCu) {
    const q = b.phatCu;
    console.log(`  — 4 · ĐỐI CHỨNG CÙNG LƯỢT: đường cũ (tắt dùng bản dựng — đổi nấc playbackRate): thước ${q.dThuoc} s / ${q.giayThat} s thật · nguồn ${q.dNguon} (mong ${q.dNguonMong}) · lệch mốc max ${q.lechMocMax} s · rate ${J(q.rateThay)}`);
    inMau(q);
    inDoiRate(q);
  }

  /* 4c — ĐỐI CHỨNG, KHÔNG phải phép: không cộng vào `hong`, ngưỡng cũ không đổi. Cùng clip, cùng `phatVaDo`, cùng lượt ⇒
     đồng hồ chậm ở pha 4 mà 1×/2× hằng đúng giờ ⇒ quy cho nấc ramp; hằng cũng chậm ⇒ môi trường/đồng hồ chung. */
  console.log('  — 4c · ĐỐI CHỨNG tốc độ HẰNG (cùng clip A, cùng lấy mẫu, cùng lượt) — in để quy, không phán');
  const hang = b.doiChungTocDo ?? {};
  const tocThuoc = (q) => (q?.giayThat > 0 && typeof q?.dThuoc === 'number' ? q.dThuoc / q.giayThat : NaN);
  const dongDc = (ten, q) => {
    if (!q) { console.log(`      ${ten}: không có (trang không tới pha này)`); return; }
    const tt = tocThuoc(q);
    console.log(`      ${ten}: thước ${q.dThuoc} s / ${q.giayThat} s thật = ${Number.isFinite(tt) ? tt.toFixed(2) : '?'}× · nguồn ${q.dNguon} s (mong ${q.dNguonMong}) · lệch mốc max ${q.lechMocMax} s · rate ${J(q.rateThay)} · ${q.soMocDung} mốc dừng`);
    inMau(q);
    inDoiRate(q);
  };
  dongDc('1× hằng', hang.mot);
  dongDc('2× hằng', hang.hai);
  dongDc('3× hằng (nấc > 2× không có đường)', hang.ba);
  if (hang.mot || hang.hai) console.log(`      trả đường ramp sau đối chứng: ${hang.traDuong === true ? 'đúng' : `SAI ${J(hang.duong)}`}`);
  const tRamp = tocThuoc(p);
  const tHang = [tocThuoc(hang.mot), tocThuoc(hang.hai)].filter(Number.isFinite);
  if (Number.isFinite(tRamp) && tHang.length) {
    const hangDung = tHang.every((x) => x >= 0.8 && x <= 1.2);
    const rampDung = tRamp >= 0.8 && tRamp <= 1.2;
    console.log(`      ⇒ quy: ramp ${tRamp.toFixed(2)}× · hằng ${tHang.map((x) => `${x.toFixed(2)}×`).join(' / ')} — ${rampDung ? 'ramp đúng giờ'
      : hangDung ? 'ramp CHẬM mà tốc độ hằng ĐÚNG giờ trong cùng lượt ⇒ quy cho NẤC `playbackRate` của ramp (xem «sau mỗi nấc» ở trên)'
        : 'tốc độ hằng CŨNG chậm trong cùng lượt ⇒ đồng hồ chung/môi trường, KHÔNG quy được cho ramp'}`);
  }

  console.log('  — 4b · nam châm BẬT (B khít đuôi A), phát VẮT mối nối A(ramp) → B (nguồn B 8,5 s, không liền A)');
  const m = b.phatMoiNoi ?? {};
  const mocM = Array.isArray(m.moc) ? m.moc : [];
  const dauM = mocM[0];
  const cuoiM = mocM[mocM.length - 1];
  const giayM = m.giayThat > 0 ? m.giayThat : NaN;
  P(`B dồn khít đuôi A (B @ ${m.bDau} = đuôi A ${m.aKet}); cửa sổ đo vắt qua mối nối (thước ${dauM?.tl} → ${cuoiM?.tl})`,
    gan(m.bDau, m.aKet, 0.01) && !!dauM && !!cuoiM && dauM.tl < m.aKet - 0.1 && cuoiM.tl > m.aKet + 0.2 && m.clipDau === 'clipA' && m.clipCuoi === 'clipB');
  P(`thước không đứng ở mối nối: tiến ${m.dThuoc} s trong ${m.giayThat} s thật (0,8…1,2×); ${m.soMocDung} mốc thẻ dừng (≤ 1)`,
    m.chay === true && m.dThuoc / giayM >= 0.8 && m.dThuoc / giayM <= 1.2 && m.soMocDung <= 1);
  const sauNoi = mocM.filter((q) => q.clip === 'clipB' && q.tl > m.aKet + 0.15);
  P(`sau mối nối thẻ đọc đúng nguồn B (≥ 8,5 s); lệch tại từng mốc (bỏ ±0,15 s quanh mối) tối đa ${m.lechMocMax} s (≤ 0,4, ${m.soMocDo} mốc)`,
    sauNoi.length >= 2 && sauNoi.every((q) => typeof q.src === 'number' && q.src >= 8.45) && typeof m.lechMocMax === 'number' && m.lechMocMax <= 0.4,
    sauNoi.map((q) => `${q.tl}/${q.src}→${q.srcMong}`).join(' '));
  kiemTrinh('pha 4b', m);
  kiemMoiNoi('pha 4b', m, b.fpsNguon);
  inMau(m);
  inDoiRate(m);
  if (b.phatMoiNoiCu) {
    const q = b.phatMoiNoiCu;
    console.log(`  — 4b · ĐỐI CHỨNG CÙNG LƯỢT: đường cũ: thước ${q.dThuoc} s / ${q.giayThat} s thật · ${q.soMocDung} mốc dừng · lệch mốc max ${q.lechMocMax} s · rate ${J(q.rateThay)} · sau mối nối ${J(q.trinh?.sauMoiNoi ?? null)}`);
    inMau(q);
    inDoiRate(q);
  }

  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ tocdo:ramp:app — kéo chấm ở toạ độ thật, một bước undo, va chạm bị từ chối có lời, clip ramp phát'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}
async function kiemLai(duong) {
  const kq = JSON.parse(readFileSync(resolve(duong), 'utf8'));
  bn = kq.bienNhan ?? { loai: 'chấm lại biên nhận' };
  console.log(`▸ chấm lại biên nhận ${resolve(duong)} (không dựng app)`);
  kiemNhip(kq);
  if (bang(kq, '')) process.exitCode = 1;
}
(KIEM ? kiemLai(KIEM) : main()).catch((e) => {
  if (e instanceof KhongDoDuoc) { console.log(e.message); process.exitCode = MA_KHONG_DO_DUOC; return; }
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
