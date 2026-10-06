#!/usr/bin/env node
/**
 * GATE `check:cut:maugoi:app` — GÓI MẪU DỰNG QUA FILE THẬT CỦA BẢN CÀI (B-T5, 25/09).
 *
 * Lái bản `.app` đã ký qua `SKY_SELFTEST` với `?kichban=maugoi` (xem đầu `src/cut/tukiem/doMauGoi.tsx`) BA LẦN,
 * mỗi lần `HOME` trỏ vào một hồ sơ tạm (Tauri `appDataDir` = `$HOME/Library/Application Support/<id>`):
 *   1. xuat  · hồ sơ A mới — mở dự án mẫu, «Lưu làm mẫu», «Xuất gói» ra `goi/`.
 *      Người lái: gói tự đủ (mọi tài nguyên trong `tai-nguyen/`, logo trùng byte — KHÔNG phải mồi nhử `logo000.png`,
 *      luồng intro/nhạc trùng streamhash), file gốc chưa đổi một byte; rồi DỜI `goc/` sang `cat-giu/` + chmod 000.
 *   2. nhap  · hồ sơ B mới — «Nhập gói». Người lái: thư viện hồ sơ B có mẫu, mọi tài nguyên nằm dưới
 *      `<appData B>/mau-dung/tai-nguyen/<id>/`, không đường nào vào `goc/`/`goi/`; rồi DỜI luôn `goi/` + chmod 000.
 *   3. dung  · hồ sơ B, lần mở MỚI — thư viện còn mẫu; tư liệu khách ngắn hơn ô 1 s + «Giữ khung cuối» + tên dài;
 *      «Tạo từ mẫu»; render thật. Người lái giải mã file ra: intro xanh + logo ĐỎ + nhạc nền có tiếng; clip ô đủ
 *      3 s, 1 s cuối ĐỨNG ở khung cuối của tư liệu khách và IM; chữ khách xuống dòng, nằm gọn vùng an toàn 5–95 %.
 *   Cuối: file gốc, mồi nhử và gói trùng hash lúc đầu; thư viện mẫu THẬT của Boss (nếu có) không đổi byte.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" npm run check:cut:maugoi:app            (tsx; không màn khoá)
 *   node --check scripts/tukiem/chay-do-maugoi.mjs                         (cú pháp)
 *   npx tsx scripts/tukiem/chay-do-maugoi.mjs --dry                        (KHÔNG app: cùng fixture, cùng bộ kiểm,
 *      các bước của app thay bằng hàm thuần + argv sidecar; kèm đối chứng đỏ cho từng bộ đo file ra)
 *   --giu  giữ sân (`$TMPDIR/sky-maugoi-<pid>`) để soi.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

const GATE = 'check:cut:maugoi:app';
const DRY = process.argv.includes('--dry');
const GIU = process.argv.includes('--giu');
if (!DRY) chanManHinhKhoa(GATE); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const ID_APP = JSON.parse(readFileSync(join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8')).identifier;
const HAN_GIAY = 150;

/* Nạp SAU hàng rào màn khoá — vế TS dùng chung với trang (tsx chạy file này). */
const K = await import('../../src/cut/tukiem/mauGoiKichBan.ts');
const M = await import('../../src/cut/core/mauDung.ts');
const PS = await import('../../src/cut/services/projectSchema.ts');
const { argvChepTaiNguyen } = await import('../../src/cut/engine/chepTaiNguyen.ts');

/* ══════════════════════════════ tiện ích ══════════════════════════════ */
let hong = 0;
/** Tên mọi phép đỏ theo thứ tự — đối chứng ở --dry đòi ĐÚNG bộ đo mình nhắm phải đỏ, không chỉ «đủ số phép đỏ». */
const dsDo = [];
const P = (ten, ok, chiTiet = '') => {
  console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? `  — ${chiTiet}` : ''}`);
  if (!ok) { hong += 1; dsDo.push(ten); }
  return ok;
};
const chet = (msg) => { throw new Error(msg); };
function ff(args, { binary = false } = {}) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], { maxBuffer: 512 << 20, encoding: binary ? 'buffer' : 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng (${args.slice(0, 8).join(' ')} …): ${binary ? String(r.stderr) : r.stderr}`);
  return r.stdout;
}
function probeJson(f) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout : '';
}
function doDaiLuong(f, luong) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', `${luong}:0`, '-show_entries', 'stream=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' });
  return Number(r.stdout.trim());
}
const bam = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const bamLuong = (f, map) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', f, '-map', map, '-c', 'copy', '-f', 'streamhash', '-hash', 'md5', '-'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : `lỗi:${r.stderr}`;
};
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : String(x));

/* ─── bộ đo file ra (dùng cho CẢ lượt thật lẫn --dry) ─── */
const LUOI = { w: 160, h: 90 };
/**
 * Ô TRẮNG CHẠY của tư liệu khách: dải giữa y 100…180 px (hàng lưới 25…45) — dưới logo (y ≤ 86) và trên
 * chữ (y ≥ 180). Chuyển động/đứng hình và «khung đứng = khung cuối» chỉ đọc dải này, nên logo và chữ (tĩnh,
 * nung lên sau) không lẫn vào phép so với tư liệu gốc.
 */
const O_TRANG = { y: 100, hang0: 25, hang1: 45 };
/** Mọi khung hình, xám, 160×90 — cho phép so chuyển động/đứng hình. */
function khungXam(f) {
  const buf = ff(['-i', f, '-map', '0:v:0', '-vf', `scale=${LUOI.w}:${LUOI.h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { binary: true });
  const n = LUOI.w * LUOI.h;
  const ra = [];
  for (let i = 0; i + n <= buf.length; i += n) ra.push(buf.subarray(i, i + n));
  return ra;
}
/** Sai khác trung bình tuyệt đối trong vùng hàng [y0,y1) của lưới 160×90. */
function mad(a, b, y0 = 0, y1 = LUOI.h) {
  let s = 0;
  for (let y = y0; y < y1; y++) for (let x = 0; x < LUOI.w; x++) s += Math.abs(a[y * LUOI.w + x] - b[y * LUOI.w + x]);
  return s / ((y1 - y0) * LUOI.w);
}
/** Một khung RGB đầy đủ ở giây `t`. */
function khungRgb(f, t) {
  const j = JSON.parse(probeJson(f) || '{}');
  const v = (j.streams ?? []).find((s) => s.codec_type === 'video');
  if (!v) return null;
  const buf = ff(['-ss', String(t), '-i', f, '-map', '0:v:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { binary: true });
  return { w: v.width, h: v.height, buf };
}
function mauVung(k, cx, cy, r = 5) {
  let R = 0, G = 0, B = 0, n = 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(k.h - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(k.w - 1, cx + r); x++) {
      const i = (y * k.w + x) * 3;
      R += k.buf[i]; G += k.buf[i + 1]; B += k.buf[i + 2]; n += 1;
    }
  }
  return { R: R / n, G: G / n, B: B / n };
}
/** RMS dBFS mỗi cửa sổ 100 ms của luồng tiếng đầu (mono 48 kHz). */
function tiengDb(f) {
  const buf = ff(['-i', f, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { binary: true });
  // Chép sang ArrayBuffer riêng: Buffer của Node có thể nằm lệch byte lẻ trong vùng nhớ chung, Int16Array thì không nhận.
  const mau = new Int16Array(new Uint8Array(buf).buffer, 0, Math.floor(buf.length / 2));
  const cs = 4800;
  const ra = [];
  for (let i = 0; i + cs <= mau.length; i += cs) {
    let s = 0;
    for (let j = i; j < i + cs; j++) s += (mau[j] / 32768) ** 2;
    const rms = Math.sqrt(s / cs);
    ra.push(rms > 0 ? 20 * Math.log10(rms) : -Infinity);
  }
  return ra;
}
const trungVi = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };
/**
 * Chữ trắng (R,G,B ≥ 200) từ 55 % chiều cao trở xuống: hộp bao theo chiều ngang + số CỤM HÀNG (dòng chữ). Ô trắng
 * chạy của tư liệu khách (y 100…180) và logo đỏ góc trên-phải nằm ngoài vùng đọc.
 */
function doChuTrang(k) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, dem = 0;
  for (let y = Math.floor(k.h * 0.55); y < k.h; y++) {
    for (let x = 0; x < k.w; x++) {
      const i = (y * k.w + x) * 3;
      if (k.buf[i] >= 200 && k.buf[i + 1] >= 200 && k.buf[i + 2] >= 200) {
        dem += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { dem, minX, maxX, cao: dem ? maxY - minY + 1 : 0, w: k.w };
}
/**
 * Phán chữ: có chữ; không mép nào ra ngoài vùng an toàn 5–95 % (±2 px khử răng cưa); và NHIỀU DÒNG — đo bằng bề
 * cao mực ≥ 1,8 em. Không đếm cụm hàng: dấu chồng của tiếng Việt («ễ», «ầ») và chân chữ («g», «y») của hai dòng
 * liền nhau có thể chạm nhau ở bước dòng 1,35 em, nên «số cụm» nói sai; một dòng (kể cả dấu + chân) cao ≤ 1,35 em,
 * hai dòng ≥ ~2,4 em.
 */
function phanChu(d, emPx) {
  const le = Math.floor(d.w * 0.05) - 2;
  const bien = Math.ceil(d.w * 0.95) + 2;
  return {
    coChu: d.dem >= 150,
    trongVung: d.minX >= le && d.maxX <= bien,
    nhieuDong: d.cao >= 1.8 * emPx,
    le, bien, cao: d.cao, em: Math.round(emPx * 10) / 10,
  };
}

/* ─── fixture ─── */
/**
 * Clip «ô trắng chạy»: nền đen 640×360, ô trắng 80×80 ở y = 100 trôi ngang `tocDo` px/s, sine 440 Hz. `overlay`
 * (tính lại x MỖI khung) chứ không `drawbox`: `drawbox` của sidecar 8.1.2 tính `x` một lần — ô đứng yên (đo 25/09).
 */
function oChay(dich, giay, tocDo) {
  const W = K.KHUNG_MAU_GOI;
  ff(['-y', '-f', 'lavfi', '-i', `color=c=black:s=${W.width}x${W.height}:r=${W.fps}:d=${giay}`, '-f', 'lavfi', '-i', `color=c=white:s=80x80:r=${W.fps}:d=${giay}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${giay}`,
    '-filter_complex', `[0:v][1:v]overlay=x='20+t*${tocDo}':y=${O_TRANG.y}:shortest=1[v]`, '-map', '[v]', '-map', '2:a',
    '-t', String(giay), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', dich]);
}
function dungFixture(san) {
  const goc = join(san, 'goc');
  const khachDir = join(san, 'khach');
  mkdirSync(goc, { recursive: true });
  mkdirSync(khachDir, { recursive: true });
  const T = K.TEP_GOC_MAU_GOI;
  const G = K.GIAY_MAU_GOI;
  const W = K.KHUNG_MAU_GOI;
  const s = `${W.width}x${W.height}`;
  const x264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15'];
  const duong = { intro: join(goc, T.intro), logo: join(goc, T.logo), nhac: join(goc, T.nhac), mauO: join(goc, T.mauO) };
  ff(['-y', '-f', 'lavfi', '-i', `color=c=0x1e3cff:s=${s}:r=${W.fps}:d=${G.intro}`, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-t', String(G.intro), ...x264, '-c:a', 'aac', duong.intro]);
  // Logo ĐỎ dưới tên `logo%03d.png` + mồi nhử XANH `logo000.png` khớp khuôn — ghi bằng tên tạm rồi đổi tên
  // (chính FFmpeg cũng đọc `%03d` ở ĐẦU RA).
  ff(['-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', join(goc, 'tam-do.png')]);
  renameSync(join(goc, 'tam-do.png'), duong.logo);
  ff(['-y', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64', '-frames:v', '1', join(goc, 'tam-xanh.png')]);
  renameSync(join(goc, 'tam-xanh.png'), join(goc, T.moiNhu));
  ff(['-y', '-f', 'lavfi', '-i', `sine=frequency=660:sample_rate=48000:duration=${G.nhac}`, '-c:a', 'aac', duong.nhac]);
  ff(['-y', '-f', 'lavfi', '-i', `testsrc2=s=${s}:r=${W.fps}:d=${G.mauO}`, '-f', 'lavfi', '-i', `sine=frequency=880:sample_rate=48000:duration=${G.mauO}`,
    '-t', String(G.mauO), ...x264, '-c:a', 'aac', duong.mauO]);
  const khach = join(khachDir, 'khach-ngan.mp4');
  oChay(khach, G.khach, 250);
  const kichThuoc = Object.fromEntries(Object.entries(duong).map(([k, p]) => [k, statSync(p).size]));
  return { goc, duong, khach, moiNhu: join(goc, T.moiNhu), kichThuoc };
}
function bamThuMuc(ds) {
  return Object.fromEntries(ds.map((f) => [f, { sha: bam(f), mtime: statSync(f).mtimeMs }]));
}
function soBam(a, b) {
  const khac = Object.keys(a).filter((f) => !b[f] || a[f].sha !== b[f].sha || a[f].mtime !== b[f].mtime);
  return { ok: khac.length === 0, khac };
}
const khoaChat = (d) => { try { chmodSync(d, 0o000); } catch { /* đã khoá */ } };
const moKhoa = (d) => { try { chmodSync(d, 0o755); } catch { /* không có */ } };
/* Hồ sơ tự kiểm BỀN (khuôn `chay-do-gopben.mjs`, 25/09): không có `SKY_SELFTEST_HO_SO` thì MỖI lần mở app nhận hồ sơ
   `…selftest.p<pid>` riêng ⇒ «khởi động lại» mở một thư viện TRỐNG (lượt native đầu 25/09 đỏ 14 phép vì thế, không phải
   vì sản phẩm). Một tên cho cả lượt; HOME tạm của từng pha vẫn tách hồ sơ A với hồ sơ B. */
const HO_SO_TEN = `maugoi-${process.pid}`;
const appDataCua = (hoSo) => join(hoSo, 'Library', 'Application Support', `${ID_APP}.selftest.${HO_SO_TEN}`);
const thuVienCua = (hoSo) => join(appDataCua(hoSo), 'mau-dung', 'thu-vien-mau.json');

/* ══════════════════════════════ bộ kiểm (dùng chung) ══════════════════════════════ */

/** Gói trên đĩa: tự đủ, đường tương đối, logo đúng file (không phải mồi nhử), luồng trùng. */
function kiemGoi(goiDir, fx, nhan = 'gói') {
  const jsonP = join(goiDir, `${M.tenTepAnToan(K.TEN_MAU_GOI)}${M.DUOI_GOI_MAU}`);
  if (!P(`${nhan}: có ${jsonP.split('/').slice(-2).join('/')}`, existsSync(jsonP))) return null;
  let goi;
  try { goi = M.docGoiMau(readFileSync(jsonP, 'utf8')); } catch (e) { P(`${nhan}: docGoiMau đọc được`, false, e.message); return null; }
  const mau = PS.parseProjectDocument(goi.duAn);
  const tn = M.taiNguyenCuaMau(mau);
  P(`${nhan}: 3 tài nguyên (intro · logo · nhạc), mọi đường trong tài liệu là «tai-nguyen/…»`,
    goi.taiNguyen.length === 3 && tn.length === 3 && tn.every((t) => t.duong.startsWith(`${M.THU_MUC_TAI_NGUYEN_GOI}/`)),
    tn.map((t) => t.duong).join(' | '));
  const thieu = goi.taiNguyen.filter((t) => !existsSync(join(goiDir, t.duong)));
  P(`${nhan}: mọi file tài nguyên có trong gói`, thieu.length === 0, thieu.map((t) => t.duong).join(', '));
  const tep = (loai) => { const t = goi.taiNguyen.find((x) => x.loai === loai); return t ? join(goiDir, t.duong) : ''; };
  const logo = tep('lop');
  const giongByte = (a, b) => !!a && existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));
  P(`${nhan}: logo trùng TỪNG BYTE file gốc \`logo%03d.png\` (không phải mồi nhử \`logo000.png\`)`,
    giongByte(logo, fx.duong.logo) && !giongByte(logo, fx.moiNhu), giongByte(logo, fx.moiNhu) ? 'chép NHẦM mồi nhử' : logo);
  const intro = tep('nguon');
  P(`${nhan}: intro trùng streamhash hình + tiếng`, !!intro && existsSync(intro)
    && bamLuong(intro, '0:v') === bamLuong(fx.duong.intro, '0:v') && bamLuong(intro, '0:a') === bamLuong(fx.duong.intro, '0:a'));
  const nhac = tep('nhac');
  P(`${nhan}: nhạc nền trùng streamhash tiếng`, !!nhac && existsSync(nhac) && bamLuong(nhac, '0:a') === bamLuong(fx.duong.nhac, '0:a'));
  const conGoc = [fx.duong.intro, fx.duong.logo, fx.duong.nhac].filter((p) => goi.duAn.includes(p));
  P(`${nhan}: tài liệu gói không còn đường tuyệt đối nào của tài nguyên gốc`, conGoc.length === 0, conGoc.join(', '));
  const duongO = mau.sources.filter((s) => s.oTrong).map((s) => s.path);
  console.log(`      (giới hạn đã ghi: đường tư liệu mẫu của Ô giữ nguyên trong gói — ${duongO.join(', ')})`);
  return { jsonP, goi, files: goi.taiNguyen.map((t) => join(goiDir, t.duong)) };
}

/** Thư viện hồ sơ B sau khi nhập: mẫu có mặt, tài nguyên nằm trong thư mục của mẫu, trùng gói, không trỏ ra ngoài. */
function kiemThuVien(hoSo, id, goiInfo, cam) {
  const tvP = thuVienCua(hoSo);
  if (!P(`thư viện hồ sơ B ghi ở ${tvP.replace(hoSo, '$HOME')}`, existsSync(tvP))) return null;
  const tv = M.docThuVienMau(readFileSync(tvP, 'utf8'));
  const muc = tv.mau.find((m) => m.id === id);
  if (!P(`thư viện có đúng mẫu vừa nhập (${tv.mau.length} mẫu)`, !!muc && tv.mau.length === 1, JSON.stringify(tv.mau.map((m) => m.ten)))) return null;
  const mau = PS.parseProjectDocument(muc.duAn);
  const tn = M.taiNguyenCuaMau(mau);
  const dich = join(appDataCua(hoSo), 'mau-dung', 'tai-nguyen', id);
  P(`mọi tài nguyên trỏ vào ${dich.replace(hoSo, '$HOME')}/ và có thật`, tn.length === 3 && tn.every((t) => t.duong.startsWith(`${dich}/`) && existsSync(t.duong)),
    tn.map((t) => t.duong.replace(hoSo, '$HOME')).join(' | '));
  // Nguồn Ô giữ đường tư liệu mẫu của máy A (giới hạn đã ghi: lấp ô là thay nó, không ai đọc nó) — soi phần CÒN LẠI.
  const khongO = JSON.stringify({ ...mau, sources: mau.sources.filter((x) => !x.oTrong) });
  const ngoai = cam.filter((d) => khongO.includes(d));
  P('mẫu nhập: ngoài đường tư liệu mẫu của Ô, không đường nào vào thư mục gốc hay thư mục gói', ngoai.length === 0, ngoai.join(', '));
  if (goiInfo) {
    const tenGoi = (p) => p.split('/').pop();
    const trung = tn.every((t) => {
      const g = goiInfo.files.find((x) => tenGoi(x) === tenGoi(t.duong));
      if (!g) return false;
      return /\.png$/i.test(g) ? readFileSync(g).equals(readFileSync(t.duong)) : bamLuong(g, '0:a?') === bamLuong(t.duong, '0:a?') && bamLuong(g, '0:v?') === bamLuong(t.duong, '0:v?');
    });
    P('bản chép trong thư viện trùng gói (ảnh: byte · nhạc/video: streamhash)', trung);
  }
  return { tvP, mau, dich };
}

/** Hai file ra: intro (xanh + logo đỏ + nhạc nền) và clip ô (giữ khung cuối im tiếng + chữ vừa khung). */
function kiemRa(raIntro, raO, khach, { boTriDong = null, coChuPx = null, coChu = true } = {}) {
  const W = K.KHUNG_MAU_GOI;
  const lx = Math.round((K.LOGO_MAU_GOI.positionX / 100) * W.width);
  const ly = Math.round((K.LOGO_MAU_GOI.positionY / 100) * W.height);
  const laDo = (c) => c.R > 170 && c.G < 80 && c.B < 80;
  console.log('  — file ra · clip INTRO (tài nguyên thiết kế từ thư viện hồ sơ B)');
  if (P('file intro có thật', !!raIntro && existsSync(raIntro), raIntro ?? 'không có')) {
    const kIntro = khungRgb(raIntro, 1.0);
    const giua = mauVung(kIntro, W.width / 2, W.height / 2);
    P(`hình intro XANH (${giua.R.toFixed(0)},${giua.G.toFixed(0)},${giua.B.toFixed(0)})`, giua.B > 150 && giua.R < 90 && giua.G < 120);
    const logo = mauVung(kIntro, lx, ly);
    P(`logo ĐỎ ở (${lx},${ly}) — không phải mồi nhử xanh (${logo.R.toFixed(0)},${logo.G.toFixed(0)},${logo.B.toFixed(0)})`, laDo(logo));
    const db = tiengDb(raIntro);
    const giuaDb = trungVi(db.slice(2, 18));
    P(`nhạc nền có tiếng dưới intro (trung vị ${f2(giuaDb)} dBFS > −40; intro tự nó câm)`, giuaDb > -40);
  }
  console.log('  — file ra · clip Ô (tư liệu khách 2 s trong ô 3 s)');
  if (!P('file clip ô có thật', !!raO && existsSync(raO), raO ?? 'không có')) return;
  const G = K.GIAY_MAU_GOI;
  const kx = khungXam(raO);
  const soKhung = kx.length;
  P(`đủ ${soKhung} khung = ${G.clipO} s × ${W.fps} (±1) — nhịp mẫu giữ nguyên`, Math.abs(soKhung - G.clipO * W.fps) <= 1);
  const dA = doDaiLuong(raO, 'a');
  P(`luồng tiếng dài ${f2(dA)} s (≈ ${G.clipO} s: phần giữ được đệm im, không cụt)`, Math.abs(dA - G.clipO) <= 0.08);
  const cuoiFoot = Math.round(G.khach * W.fps);
  const { hang0, hang1 } = O_TRANG;
  const chay = [];
  for (let i = 3; i < cuoiFoot - 3; i++) chay.push(mad(kx[i], kx[i + 1], hang0, hang1));
  const dung = [];
  for (let i = cuoiFoot + 2; i < soKhung - 1; i++) dung.push(mad(kx[i], kx[i + 1], hang0, hang1));
  const tvChay = trungVi(chay);
  const maxDung = dung.length ? Math.max(...dung) : NaN;
  P(`phần footage CHẠY (trung vị sai khác khung liền kề ${f2(tvChay)} ≥ 1)`, tvChay >= 1);
  P(`${dung.length + 1} khung cuối ĐỨNG (sai khác lớn nhất ${f2(maxDung)} ≤ 0,6)`, dung.length >= G.clipO * W.fps - cuoiFoot - 4 && maxDung <= 0.6);
  const kk = khungXam(khach);
  const cuoiKhach = kk[kk.length - 1];
  const dungO = kx[soKhung - 1];
  const vsCuoi = mad(dungO, cuoiKhach, hang0, hang1);
  const vsDau = mad(dungO, kk[0], hang0, hang1);
  P(`khung đứng = khung CUỐI của tư liệu khách (sai khác ${f2(vsCuoi)} ≤ 4; so khung đầu ${f2(vsDau)} ≥ 8 — bàn so phân biệt được)`,
    vsCuoi <= 4 && vsDau >= 8);
  const db = tiengDb(raO);
  const tvFoot = trungVi(db.slice(2, Math.round(G.khach * 10) - 2));
  const phanGiu = db.slice(Math.round(G.khach * 10) + 1, Math.round(G.clipO * 10) - 1);
  const maxGiu = phanGiu.length ? Math.max(...phanGiu) : NaN;
  P(`tiếng tư liệu khách có trong phần footage (trung vị ${f2(tvFoot)} dBFS > −40)`, tvFoot > -40);
  P(`phần giữ IM (${phanGiu.length} cửa sổ 100 ms, to nhất ${f2(maxGiu)} dBFS < −70)`, phanGiu.length >= 7 && maxGiu < -70);
  const kO = khungRgb(raO, 1.0);
  const logoO = mauVung(kO, lx, ly);
  P(`logo ĐỎ cả trên clip ô (${logoO.R.toFixed(0)},${logoO.G.toFixed(0)},${logoO.B.toFixed(0)})`, laDo(logoO));
  if (!coChu) { console.log('      (chữ: bỏ qua ở --dry — tấm PNG chữ chỉ vẽ được trong webview)'); return; }
  const kChu = khungRgb(raO, 2.5);
  const chu = doChuTrang(kChu);
  const ph = phanChu(chu, ((coChuPx ?? K.CHU_VI_TRI_MAU_GOI.fontSize) * kChu.h) / 720);
  P(`chữ khách có trên khung (${chu.dem} px trắng ≥ 150)`, ph.coChu);
  P(`chữ nằm gọn vùng an toàn: x ${chu.minX}…${chu.maxX} ⊂ [${ph.le}, ${ph.bien}] (khung ${chu.w})`, ph.trongVung);
  P(`chữ xuống dòng trên FILE: mực cao ${ph.cao} px ≥ 1,8 × ${ph.em} px (bố trí nói ${boTriDong ?? '?'} dòng)`, ph.nhieuDong);
}

/* ══════════════════════════════ lượt THẬT (3 lần mở bản cài) ══════════════════════════════ */
async function moApp(bin, app, hoSo, fx, san) {
  const raJson = join(san, `ket-qua-${fx.pha}.json`);
  rmSync(raJson, { force: true });
  const env = { ...process.env, HOME: hoSo, SKY_SELFTEST_HO_SO: HO_SO_TEN, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=maugoi',
    SKY_SELFTEST_FIXTURE: JSON.stringify([fx]), SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10) };
  console.log(`▸ mở app · pha ${fx.pha} · HOME=${hoSo}`);
  const log = [];
  const con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
  con.stdout.on('data', (d) => log.push(String(d)));
  con.stderr.on('data', (d) => log.push(String(d)));
  let thoat = null;
  con.on('exit', (code) => { thoat = code; });
  const t0 = Date.now();
  let daKichHoat = false;
  try {
    while (Date.now() - t0 < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      if (!daKichHoat && app && Date.now() - t0 > 2500) { console.log(`  kích hoạt cửa sổ: ${kichHoatCuaSo(app)}`); daKichHoat = true; }
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 500));
    return docKetQua(raJson, `${GATE} · pha ${fx.pha}`, (k) => k.buoc, () => {
      console.error(log.join('').slice(-4000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
  } finally {
    /* Lần mở sau dùng CÙNG hồ sơ — tiến trình này phải chết hẳn trước đó. */
    if (thoat === null) {
      giet(con, 'SIGTERM');
      const tk = Date.now();
      while (thoat === null && Date.now() - tk < 8000) await new Promise((r) => setTimeout(r, 200));
      if (thoat === null) giet(con);
    }
  }
}
function loiTrang(pha, kq) {
  const b = kq.buoc ?? {};
  if (b.loi) P(`pha ${pha}: trang chạy trọn (không ném)`, false, String(b.loi).split('\n')[0]);
  const cs = Array.isArray(b.loiCuaSo) ? b.loiCuaSo.filter(Boolean) : [];
  if (cs.length) console.log(`      lỗi cửa sổ: ${cs.slice(0, 3).join(' | ')}`);
  // localStorage của WKWebView có thể là kho THẬT của tài khoản (không theo HOME) — trang chụp/trả lại toàn bộ.
  const ls = b.localStorage ?? {};
  P(`pha ${pha}: localStorage trả lại nguyên trạng (${ls.soKhoa ?? '?'} khoá · ${ls.doi ?? '?'} ghi lại · ${ls.xoa ?? '?'} gỡ)`, ls.traLai === true, JSON.stringify(ls));
  return b;
}

async function luotThat(san) {
  const { bin, app, loai } = chonBinary(GATE, { bien: ['SKY_BED_BIN'], goiY: 'gate này chỉ có nghĩa SAU `tauri build`.' });
  const bn = inBienNhan(GATE, loai, bin);
  const fx = dungFixture(san);
  const gocDs = [fx.duong.intro, fx.duong.logo, fx.duong.nhac, fx.duong.mauO, fx.moiNhu];
  const bam0 = bamThuMuc(gocDs);
  const hoSoA = join(san, 'hoso-a');
  const hoSoB = join(san, 'hoso-b');
  const goiRoot = join(san, 'goi');
  const raDir = join(san, 'ra');
  const catGiu = join(san, 'cat-giu');
  for (const d of [hoSoA, hoSoB, goiRoot, raDir, catGiu]) mkdirSync(d, { recursive: true });
  const thatP = join(process.env.HOME ?? '', 'Library', 'Application Support', ID_APP, 'mau-dung', 'thu-vien-mau.json');
  const thatTruoc = existsSync(thatP) ? bam(thatP) : null;
  console.log(`▸ binary   ${bin}\n▸ sân      ${san}`);

  /* ── 1 · XUẤT (hồ sơ A) ── */
  console.log('  — 1 · XUẤT GÓI (hồ sơ A mới)');
  const k1 = await moApp(bin, app, hoSoA, { nhanh: 'maugoi', pha: 'xuat', hoSo: hoSoA, gocDir: fx.goc, goc: fx.duong, kichThuoc: fx.kichThuoc, goiRoot }, san);
  const b1 = loiTrang('xuat', k1);
  P(`appDataDir nằm trong hồ sơ A (${String(b1.appData ?? '').replace(hoSoA, '$HOME')})`, String(b1.appData ?? '').startsWith(`${hoSoA}/`));
  P('hồ sơ mới: thư viện mẫu trống trước khi lưu', b1.thuVienTruoc?.so === 0 && b1.thuVienTruoc?.loi === null, JSON.stringify(b1.thuVienTruoc));
  P(`mở dự án mẫu qua applyProjectDocument: ${b1.moDuAn}; hai nguồn đã probe`, b1.moDuAn === 'ok' && b1.nguonDaProbe === true);
  P('«Lưu làm mẫu»: thư viện có 1 mẫu; ô «Clip khách» cần 3 s, có khổ 640×360', b1.luu?.so === 1
    && Array.isArray(b1.oCuaMau) && b1.oCuaMau.length === 1 && Math.abs(b1.oCuaMau[0].doDaiCan - K.GIAY_MAU_GOI.clipO) < 1e-6 && b1.oCuaMau[0].khung?.width === 640,
    JSON.stringify(b1.oCuaMau));
  P(`«Xuất gói» qua run_cut + save_text_file: ${b1.xuat?.soTep ?? '?'} file`, b1.xuat?.ok === true && b1.xuat?.soTep === 3, JSON.stringify(b1.xuat));
  const goiDir = b1.xuat?.duong ?? join(goiRoot, M.tenTepAnToan(K.TEN_MAU_GOI));
  P('gói đọc lại được bằng read_text_file + docGoiMau, mọi tài nguyên «tai-nguyen/…»', Array.isArray(b1.goi?.taiNguyenTrongDuAn)
    && b1.goi.taiNguyenTrongDuAn.length === 3 && b1.goi.taiNguyenTrongDuAn.every((t) => t.duong.startsWith('tai-nguyen/')), JSON.stringify(b1.goi?.taiNguyenTrongDuAn));
  P('thư viện hồ sơ A ghi ra đĩa', existsSync(thuVienCua(hoSoA)));
  const goiInfo = kiemGoi(goiDir, fx);
  const bam1 = bamThuMuc(gocDs);
  const s1 = soBam(bam0, bam1);
  P('file gốc + mồi nhử KHÔNG đổi byte/mtime sau khi xuất', s1.ok, s1.khac.join(', '));
  const goiBam0 = goiInfo ? bamThuMuc([goiInfo.jsonP, ...goiInfo.files]) : {};

  /* Dời file gốc khỏi tầm với. */
  const gocDoi = join(catGiu, 'goc');
  renameSync(fx.goc, gocDoi);
  khoaChat(gocDoi);
  console.log(`  ▸ đã dời ${fx.goc} → ${gocDoi} (chmod 000)`);

  /* ── 2 · NHẬP (hồ sơ B mới) ── */
  console.log('  — 2 · NHẬP GÓI (hồ sơ B mới, file gốc đã biến mất)');
  const goiJson = goiInfo?.jsonP ?? b1.goiJson ?? '';
  const k2 = await moApp(bin, app, hoSoB, { nhanh: 'maugoi', pha: 'nhap', hoSo: hoSoB, gocDir: fx.goc, goiJson }, san);
  const b2 = loiTrang('nhap', k2);
  P('appDataDir nằm trong hồ sơ B', String(b2.appData ?? '').startsWith(`${hoSoB}/`), String(b2.appData));
  P('hồ sơ B mới: thư viện trống trước khi nhập', b2.thuVienTruoc?.so === 0 && b2.thuVienTruoc?.loi === null, JSON.stringify(b2.thuVienTruoc));
  P(`«Nhập gói»: ok, ${b2.nhap?.soTep ?? '?'} file, tên «${b2.nhap?.ten ?? '?'}»`, b2.nhap?.ok === true && b2.nhap?.soTep === 3 && b2.nhap?.ten === K.TEN_MAU_GOI,
    JSON.stringify(b2.nhap));
  P('thư viện đọc lại từ đĩa có mẫu, mẫu đọc được; không tài nguyên nào thiếu', b2.thuVienSau?.coMuc === true && b2.thuVienSau?.docDuoc === true
    && Array.isArray(b2.thieu) && b2.thieu.length === 0, JSON.stringify({ tv: b2.thuVienSau, thieu: b2.thieu }));
  const idMau = b2.nhap?.id ?? '';
  const tvB = idMau ? kiemThuVien(hoSoB, idMau, goiInfo, [fx.goc, goiDir]) : null;

  /* Dời luôn gói. */
  const goiDoi = join(catGiu, 'goi');
  renameSync(goiRoot, goiDoi);
  khoaChat(goiDoi);
  console.log(`  ▸ đã dời ${goiRoot} → ${goiDoi} (chmod 000)`);

  /* ── 3 · DÙNG (hồ sơ B, lần mở mới) ── */
  console.log('  — 3 · KHỞI ĐỘNG LẠI, LẤP Ô, RENDER (gốc và gói đều đã biến mất)');
  const k3 = await moApp(bin, app, hoSoB, { nhanh: 'maugoi', pha: 'dung', hoSo: hoSoB, gocDir: fx.goc, goiDir, idMau, khach: fx.khach, outputDir: raDir }, san);
  const b3 = loiTrang('dung', k3);
  P('sau khởi động lại thư viện hồ sơ B vẫn có mẫu nhập', b3.thuVien?.coMuc === true && b3.thuVien?.loi === null, JSON.stringify(b3.thuVien));
  P('không tài nguyên nào thiếu dù gốc + gói đã dời đi', Array.isArray(b3.thieu) && b3.thieu.length === 0, JSON.stringify(b3.thieu));
  P(`ô cần ${b3.o?.doDaiCan} s, tư liệu khách ${f2(b3.o?.doDaiKhach)} s (ngắn hơn ${K.GIU_CUOI_MAU_GOI} s)`,
    Math.abs((b3.o?.doDaiCan ?? 0) - K.GIAY_MAU_GOI.clipO) < 1e-6 && Math.abs((b3.o?.doDaiKhach ?? 0) - K.GIAY_MAU_GOI.khach) < 0.05);
  P(`mặc định (không giữ) CHẶN ô ngắn: [${(b3.chanKhiMacDinh ?? []).join(', ')}]`, JSON.stringify(b3.chanKhiMacDinh) === '["ngan"]');
  const giuO = Array.isArray(b3.giuCuoiDuKien) ? b3.giuCuoiDuKien.find((x) => x[0] === K.ID_NGUON_O)?.[1] : undefined;
  P(`«Giữ khung cuối»: không lý do chặn; ô giữ ${f2(giuO)} s`, Array.isArray(b3.chanKhiGiu) && b3.chanKhiGiu.length === 0
    && Math.abs((giuO ?? 0) - K.GIU_CUOI_MAU_GOI) < 0.05);
  P(`«Tạo từ mẫu»: ok, ${b3.tao?.giuCuoi} clip giữ khung, ${b3.tao?.vuaChu} lớp chữ nhận hộp`, b3.tao?.ok === true && b3.tao?.giuCuoi === 1 && b3.tao?.vuaChu === 1,
    JSON.stringify(b3.tao));
  const segO = (b3.duAn?.segments ?? []).find((s) => s.sourceId === K.ID_NGUON_O);
  P(`clip ô mang giuKhung.cuoi = ${f2(segO?.giuKhung?.cuoi)} s`, Math.abs((segO?.giuKhung?.cuoi ?? 0) - K.GIU_CUOI_MAU_GOI) < 0.01, JSON.stringify(segO));
  const bt = b3.boTriChu;
  P(`bố trí chữ (font thật WKWebView): ${bt?.dong?.length ?? '?'} dòng, cỡ ${bt?.co ?? '?'}, không tràn, hộp ${bt?.hopRong ?? '?'} px@720`,
    !!bt && bt.tran === false && bt.dong.length >= 2 && typeof bt.hopRong === 'number', JSON.stringify(bt));
  const r = b3.render ?? {};
  P(`render thật: ${r.succeeded ?? '?'} ok · ${r.failed ?? '?'} hỏng · ${r.notRun ?? '?'} không chạy`, r.succeeded === 2 && r.failed === 0 && r.cancelled === false,
    JSON.stringify((r.outcomes ?? []).filter((o) => !o.ok)));
  P('kế hoạch xuất không đọc file nào trong thư mục gốc hay thư mục gói', b3.coKeHoach === true && b3.keHoachCoDuongGoc === false && b3.keHoachCoDuongGoi === false,
    JSON.stringify({ goc: b3.keHoachCoDuongGoc, goi: b3.keHoachCoDuongGoi }));
  const ra = (segId) => {
    const it = (r.items ?? []).find((i) => i.segmentId === segId);
    return it ? join(r.outputDir || raDir, it.fileName) : null;
  };
  kiemRa(ra('i0'), ra('o1'), fx.khach, { boTriDong: bt?.dong?.length ?? null, coChuPx: bt?.co ?? null, coChu: true });

  /* ── cuối: gốc + gói không đổi, thư viện thật không đổi ── */
  moKhoa(gocDoi);
  moKhoa(goiDoi);
  const doiDuong = (m, tu, toi) => Object.fromEntries(Object.entries(m).map(([f, v]) => [f.replace(tu, toi), v]));
  const s2 = soBam(doiDuong(bam0, fx.goc, gocDoi), bamThuMuc(gocDs.map((f) => f.replace(fx.goc, gocDoi))));
  P('file gốc + mồi nhử trùng hash + mtime lúc đầu (sau cả ba lần mở)', s2.ok, s2.khac.join(', '));
  if (goiInfo) {
    const s3 = soBam(doiDuong(goiBam0, goiRoot, goiDoi), bamThuMuc(Object.keys(goiBam0).map((f) => f.replace(goiRoot, goiDoi))));
    P('gói không bị sửa khi nhập', s3.ok, s3.khac.join(', '));
  }
  const thatSau = existsSync(thatP) ? bam(thatP) : null;
  P(`thư viện mẫu THẬT của Boss không đổi (${thatTruoc ? 'có, trùng hash' : 'không có — vẫn không có'})`, thatSau === thatTruoc);
  if (tvB) console.log(`      thư viện hồ sơ B: ${tvB.tvP.replace(hoSoB, '$HOME')}`);
  return bn;
}

/* ══════════════════════════════ lượt KHÔ (không app) ══════════════════════════════ */
async function luotKho(san) {
  const E = await import('../../src/cut/services/mediaExportService.ts');
  const A = await import('../../src/cut/engine/ffmpegArgs.ts');
  const O = await import('../../src/cut/components/overlayStage.ts');
  const fx = dungFixture(san);
  const gocDs = [fx.duong.intro, fx.duong.logo, fx.duong.nhac, fx.duong.mauO, fx.moiNhu];
  const bam0 = bamThuMuc(gocDs);
  const chep = (tu, toi, argv = argvChepTaiNguyen) => { mkdirSync(dirname(toi), { recursive: true }); ff(argv(tu, toi).slice(1)); };
  // ↑ `ff` tự thêm `-hide_banner` — bỏ phần tử đầu của argv (cũng là `-hide_banner`) để không lặp.
  console.log('  — KHÔ 1 · dự án mẫu (cùng hàm trang dùng) → lưu làm mẫu → đóng gói, chép bằng argv run_cut thật');
  const doc = PS.parseProjectDocument(JSON.stringify(K.duAnMauGoi(fx.duong, fx.kichThuoc)));
  const mau = M.danhDauMau(doc, [{ nguonId: K.ID_NGUON_O, ten: K.TEN_O_MAU_GOI, khung: { ...K.KHUNG_MAU_GOI } }]);
  P('dự án mẫu qua parseProjectDocument: 2 nguồn · 2 clip · 2 lớp · 1 dải', doc.sources.length === 2 && doc.segments.length === 2 && doc.overlays.length === 2 && doc.musicTracks.length === 1);
  const oMau = M.cacOCuaMau(mau);
  P('một ô «Clip khách» cần 3 s', oMau.length === 1 && Math.abs(oMau[0].doDaiCan - 3) < 1e-9, JSON.stringify(oMau.map((o) => [o.ten, o.doDaiCan])));
  const goiRoot = join(san, 'goi');
  const goiDir = join(goiRoot, M.tenTepAnToan(K.TEN_MAU_GOI));
  const dong = M.dongGoiMau(mau, K.TEN_MAU_GOI, '2026-09-25T00:00:00.000Z');
  for (const c of dong.chep) chep(c.tu, join(goiDir, c.toi));
  writeFileSync(join(goiDir, `${M.tenTepAnToan(K.TEN_MAU_GOI)}${M.DUOI_GOI_MAU}`), JSON.stringify(dong.goi, null, 2));
  const goiInfo = kiemGoi(goiDir, fx);
  const s1 = soBam(bam0, bamThuMuc(gocDs));
  P('file gốc + mồi nhử KHÔNG đổi sau khi đóng gói', s1.ok, s1.khac.join(', '));

  console.log('  — KHÔ đỏ · bộ kiểm gói phải bắt được gói HỎNG');
  const hongDir = join(san, 'goi-hong', M.tenTepAnToan(K.TEN_MAU_GOI));
  for (const c of dong.chep) chep(c.tu, join(hongDir, c.toi), (tu, toi) => ['-hide_banner', '-nostdin', '-y', '-i', tu, '-map', '0:v?', '-map', '0:a?', '-c', 'copy', '-map_metadata', '0', toi]);
  writeFileSync(join(hongDir, `${M.tenTepAnToan(K.TEN_MAU_GOI)}${M.DUOI_GOI_MAU}`), JSON.stringify({ ...dong.goi, duAn: JSON.stringify(mau) }, null, 2));
  const truocHong = hong;
  const mocDo = dsDo.length;
  kiemGoi(hongDir, fx, 'gói HỎNG (argv cũ + đường tuyệt đối)');
  const soDoHong = hong - truocHong;
  const doGoi = dsDo.slice(mocDo);
  hong = truocHong;
  // Đòi TỪNG bộ đo nhắm tới phải đỏ — «≥ 2 phép» thì hai phép đường tuyệt đối đủ che một bộ đo logo đã chết.
  const doLogo = doGoi.some((t) => /logo trùng TỪNG BYTE/.test(t));
  const doTuyetDoi = doGoi.some((t) => /không còn đường tuyệt đối nào/.test(t));
  P(`đối chứng: gói hỏng làm ĐỎ ${soDoHong} phép, có CẢ phép logo mồi nhử (${doLogo}) LẪN phép đường tuyệt đối (${doTuyetDoi})`,
    doLogo && doTuyetDoi);

  const gocDoi = join(san, 'cat-giu', 'goc');
  mkdirSync(dirname(gocDoi), { recursive: true });
  renameSync(fx.goc, gocDoi);
  khoaChat(gocDoi);

  console.log('  — KHÔ 2 · nhập vào hồ sơ B (như nhapMauTuGoi: chép → đổi đường → thư viện)');
  const hoSoB = join(san, 'hoso-b');
  const id = 'mau-kho-1';
  const dich = join(appDataCua(hoSoB), 'mau-dung', 'tai-nguyen', id);
  const goi = M.docGoiMau(readFileSync(goiInfo.jsonP, 'utf8'));
  const bang = new Map();
  for (const t of goi.taiNguyen) {
    const toi = join(dich, t.duong.split('/').pop());
    chep(join(goiDir, t.duong), toi);
    bang.set(t.duong, toi);
  }
  const mauB = M.doiDuongTaiNguyen(PS.parseProjectDocument(goi.duAn), bang);
  const tv = M.themMau(M.THU_VIEN_MAU_RONG, { id, ten: M.tenMauKhongTrung(M.THU_VIEN_MAU_RONG, goi.ten), luuLuc: goi.luuLuc, duAn: JSON.stringify(mauB) });
  mkdirSync(dirname(thuVienCua(hoSoB)), { recursive: true });
  writeFileSync(thuVienCua(hoSoB), JSON.stringify(tv));
  kiemThuVien(hoSoB, id, goiInfo, [fx.goc, goiDir]);
  const goiDoi = join(san, 'cat-giu', 'goi');
  renameSync(goiRoot, goiDoi);
  khoaChat(goiDoi);

  console.log('  — KHÔ 3 · lấp ô ngắn + «Giữ khung cuối» → kế hoạch xuất → argv sidecar (chữ bỏ qua: không webview)');
  const khachProbe = A.parseProbeOutput(probeJson(fx.khach));
  const dien = { o: { [K.ID_NGUON_O]: { duong: fx.khach, ten: 'khach-ngan.mp4', sizeBytes: statSync(fx.khach).size, doDai: khachProbe.durationSec, diemVao: 0 } },
    chu: { ...K.CHU_KHACH_MAU_GOI } };
  P('mặc định CHẶN ô ngắn', JSON.stringify(M.lyDoChan(mauB, dien).map((x) => x.loai)) === '["ngan"]');
  const dienGiu = { ...dien, khiNgan: 'giuKhung' };
  P('«Giữ khung cuối» không còn lý do chặn', M.lyDoChan(mauB, dienGiu).length === 0);
  const lap = M.lapMau(mauB, dienGiu);
  const vua = M.vuaChuDaThay(mauB, lap.doc, (ov) => ({ rong: O.hopRongKhiBat(ov), soDong: O.captionLines(ov.text).length }));
  P(`lấp: 1 clip giữ khung, 1 lớp chữ nhận hộp (${vua.lop.length})`, lap.giuCuoi.length === 1 && vua.lop.length === 1);
  const d = vua.doc;
  const nguon = d.sources.map((s) => ({ id: s.id, ref: { path: s.path, name: s.name, sizeBytes: s.sizeBytes }, probe: A.parseProbeOutput(probeJson(s.path)) }));
  const raDir = join(san, 'ra');
  mkdirSync(raDir, { recursive: true });
  const plan = E.buildExportPlan({ segments: d.segments, settings: { ...d.cutSettings, outputDir: raDir, overwrite: true }, sourceName: d.sources[0].name,
    addIns: { overlays: d.overlays, musicTracks: d.musicTracks }, sourceDurationSec: nguon[0].probe?.durationSec ?? 0, sources: nguon });
  const pj = JSON.stringify(plan);
  P('kế hoạch không đọc file nào trong thư mục gốc hay thư mục gói', !pj.includes(fx.goc) && !pj.includes(goiDir));
  const tasks = E.toCutTasks(plan);
  const raCua = {};
  for (const t of tasks) {
    const out = join(raDir, t.outputName);
    const args = A.buildCutArgs({ inputPath: t.inputPath ?? nguon[0].ref.path, outputPath: out, start: t.start, end: t.end, mode: t.mode,
      settings: { ...d.cutSettings, outputDir: raDir, overwrite: true }, probe: t.probe ?? nguon[0].probe, addIns: t.addIns ?? null });
    const rr = spawnSync(FFMPEG, args, { encoding: 'utf8', maxBuffer: 64 << 20 });
    if (rr.status !== 0) P(`render ${t.id}`, false, rr.stderr.slice(-300));
    raCua[t.id] = out;
  }
  kiemRa(raCua.i0, raCua.o1, fx.khach, { coChu: false });

  console.log('  — KHÔ đỏ · bộ đo file ra phải bắt được file SAI');
  const sai = join(san, 'sai');
  mkdirSync(sai, { recursive: true });
  // (a) không giữ khung: 3 s chuyển động liên tục + tiếng liên tục; (b) chữ tràn: một vạch trắng kín bề ngang.
  const W = K.KHUNG_MAU_GOI;
  const khongGiu = join(sai, 'khong-giu.mp4');
  oChay(khongGiu, 3, 150);
  const truoc = hong;
  const mocAB = dsDo.length;
  kiemRa(null, khongGiu, fx.khach, { coChu: false });
  const doAB = hong - truoc;
  const tenAB = dsDo.slice(mocAB);
  hong = truoc;
  // Phép «file intro có thật» (truyền null) và «logo» cũng đỏ ở đây — không được đếm thay cho ba bộ đo giữ khung.
  const doGiu = [/khung cuối ĐỨNG/, /khung đứng = khung CUỐI/, /phần giữ IM/].map((re) => tenAB.some((t) => re.test(t)));
  P(`đối chứng: clip KHÔNG giữ khung + tiếng liền làm ĐỎ ${doAB} phép, có ĐỦ ba bộ đo giữ khung (đứng hình · khung cuối · im: ${doGiu.join('/')})`,
    doGiu.every(Boolean));
  const tran = join(sai, 'chu-tran.png');
  const gon = join(sai, 'chu-gon.png');
  ff(['-y', '-f', 'lavfi', '-i', `color=c=black:s=${W.width}x${W.height}`, '-frames:v', '1', '-vf', 'drawbox=x=0:y=280:w=iw:h=14:color=white:t=fill', tran]);
  ff(['-y', '-f', 'lavfi', '-i', `color=c=black:s=${W.width}x${W.height}`, '-frames:v', '1',
    '-vf', 'drawbox=x=60:y=268:w=520:h=14:color=white:t=fill,drawbox=x=90:y=296:w=460:h=14:color=white:t=fill', gon]);
  // em 22 px = cỡ 44 px@720 ở khung 360 — đúng cỡ của lớp chữ mẫu.
  const pTran = phanChu(doChuTrang(khungRgb(tran, 0)), 22);
  const pGon = phanChu(doChuTrang(khungRgb(gon, 0)), 22);
  P('bộ đo chữ: hai dòng gọn ⇒ xanh (có chữ · trong vùng · 2 dòng)', pGon.coChu && pGon.trongVung && pGon.nhieuDong, JSON.stringify(pGon));
  P('đối chứng bộ đo chữ: một dòng kín bề ngang ⇒ ĐỎ (tràn vùng an toàn + chỉ 1 dòng)', !pTran.trongVung && !pTran.nhieuDong, JSON.stringify(pTran));

  moKhoa(gocDoi);
  moKhoa(goiDoi);
  const s2 = soBam(Object.fromEntries(Object.entries(bam0).map(([f, v]) => [f.replace(fx.goc, gocDoi), v])), bamThuMuc(gocDs.map((f) => f.replace(fx.goc, gocDoi))));
  P('file gốc trùng hash + mtime lúc đầu', s2.ok, s2.khac.join(', '));
  const moi = join(gocDoi, K.TEP_GOC_MAU_GOI.moiNhu);
  writeFileSync(moi, Buffer.concat([readFileSync(moi), Buffer.from([0])]));
  const s3 = soBam(Object.fromEntries(Object.entries(bam0).map(([f, v]) => [f.replace(fx.goc, gocDoi), v])), bamThuMuc(gocDs.map((f) => f.replace(fx.goc, gocDoi))));
  P('đối chứng: sửa một byte mồi nhử ⇒ bộ so hash báo khác', !s3.ok && s3.khac.length === 1);
}

async function main() {
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) chet(`thiếu sidecar ffmpeg/ffprobe trong ${dirname(FFMPEG)}`);
  // realpath: HOME của app và mọi đường so sánh dùng CÙNG một chuỗi (TMPDIR của macOS là symlink /var → /private/var).
  const goc = realpathSync(process.env.TMPDIR ?? tmpdir());
  const san = join(goc, `sky-maugoi-${process.pid}`);
  mkdirSync(san, { recursive: true });
  let bn = null;
  const t0 = Date.now();
  try {
    if (DRY) await luotKho(san);
    else bn = await luotThat(san);
  } finally {
    for (const d of [join(san, 'cat-giu', 'goc'), join(san, 'cat-giu', 'goi')]) moKhoa(d);
    if (!GIU) rmSync(san, { recursive: true, force: true }); else console.log(`▸ giữ sân  ${san}`);
  }
  const giay = ((Date.now() - t0) / 1000).toFixed(1);
  const xanh = DRY
    ? '✓ maugoi --dry — fixture, bộ kiểm và đối chứng đỏ xanh trên hàm thuần + sidecar (KHÔNG phải bằng chứng bản cài)'
    : '✓ maugoi:app — gói mẫu xuất/dời gốc/nhập/khởi động lại/lấp/render trên bản cài: đủ bằng chứng';
  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : xanh} · ${giay} s${bn ? nhanNguoiChay(bn) : ''}`);
  if (hong) process.exitCode = 1;
}
main().catch((e) => { console.error(`✗ ${e.message}`); process.exitCode = 1; });
