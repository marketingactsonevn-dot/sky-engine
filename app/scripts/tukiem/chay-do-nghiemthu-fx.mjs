#!/usr/bin/env node
/**
 * NGƯỜI LÁI nghiệm thu làn FX trên BẢN CÀI (26/09, brief F3 + F2) — trang `src/cut/tukiem/doNghiemThuFx.tsx`.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-nghiemthu-fx.mjs [--giu]
 *
 * Dựng fixture trong sân tạm (nguồn 5 s có tiếng · B-roll 2 s · dự án HỎNG từ mẫu v4 thật, hỏng như `check:cut:bancuu`),
 * mở app, đợi trang nộp kết quả rồi phán TỪ NGOÀI:
 *   A · Ripple: từ chối + dòng «Không đủ chỗ» + nút; bấm ⇒ A 0,5×, B 10 → 20, một bước undo; ⌘Z trả lại.
 *   B · Bản cứu: đĩa — bản gốc TRÙNG sha256 + mtime; đúng một `…ban-cuu-….fastcut.json` + một `.txt` cạnh nó; bản cứu là
 *       JSON dự án đọc được; không mảnh `.tmp-` nào (ghi tmp → fsync → rename của `save_text_file`).
 *   C · Hộp RENDER: dòng B-roll quá file + «Sửa» ⇒ lớp về 2 s, một bước undo, ⌘Z trả lại; F2: câu chặn tiếng vòm có,
 *       bấm ô «Hạ tiếng vòm về stereo» ⇒ `haStereo` bật và hết chặn.
 *   D · Font: hai asset nạp được; 700 của họ app TRÙNG điểm ảnh file Bold tĩnh, 400 trùng file thường, 0 khe; phụ đề
 *       app ghi ra sân được libass của sidecar đốt: đậm TRÙNG BYTE mốc Bold tĩnh (fontsdir), bỏ Bold khỏi `.ass` ⇒ KHÁC
 *       (đậm giả — đối chứng), thường trùng byte bản chỉ mang file thường.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

const GATE = 'nghiemthu:fx:app';
chanManHinhKhoa(GATE);

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const V4 = join(APP, 'scripts', 'dinhdang', 'fixtures', 'fastcut-project', 'v4.json');
const FONT_DAM = join(APP, 'public', 'fonts', 'DancingScript-Bold.ttf');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-nghiemthu-fx-${process.pid}`);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 150;

function chet(msg) { throw new Error(msg); }
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
let bn = null;

function ff(args, nhan) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) chet(`ffmpeg hỏng (${nhan}): ${String(r.stderr)}`);
  return r.stdout;
}

/** File hỏng như `check:cut:bancuu`: clip #5 sai kiểu · lớp phủ #2 rác · nguồn #5 mất `path` · clip trùng id + trường lạ. */
function dungDuAnHong(dich) {
  const d = JSON.parse(readFileSync(V4, 'utf8'));
  d.tuongLai = { a: 1 };
  d.segments[1].truongMoi = 5;
  d.segments[4].isRetained = 'x';
  d.overlays[1] = 42;
  d.sources[4] = { ...d.sources[4], path: 7 };
  d.segments.push({ ...d.segments[1] });
  writeFileSync(dich, JSON.stringify(d));
}

/** Khung giây 1 của phụ đề `.ass` đốt lên nền đen 1280×720 bằng libass của sidecar ⇒ sha256 + số điểm mực. */
function dot(ass, fontsDir) {
  const vf = `ass=${ass}${fontsDir ? `:fontsdir=${fontsDir}` : ''}`;
  const px = ff(['-f', 'lavfi', '-i', 'color=black:size=1280x720:rate=25:duration=2', '-ss', '1', '-vf', vf, '-frames:v', '1',
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], `đốt ${ass}`);
  let muc = 0;
  for (const v of px) if (v > 96) muc++;
  return { sha: createHash('sha256').update(px).digest('hex'), muc };
}
/** Bỏ khối `fontname: <ten>` (và dữ liệu của nó) khỏi mục [Fonts]. */
function boFont(ass, ten) {
  const i = ass.indexOf(`fontname: ${ten}\n`);
  if (i < 0) return ass;
  const j = ass.indexOf('fontname: ', i + 10);
  return ass.slice(0, i) + (j < 0 ? '' : ass.slice(j));
}

async function main() {
  let dat;
  try { dat = chonBinary(GATE, { bien: ['SKY_BED_BIN'], goiY: 'người lái này chỉ có nghĩa SAU `tauri build`.' }); } catch (e) { return chet(e.message); }
  const { bin, app } = dat;
  bn = inBienNhan(GATE, app ? 'ban-cai' : 'binary-dev', bin);
  const duAn = join(SAN, 'du-an');
  mkdirSync(duAn, { recursive: true });
  const nguon = join(SAN, 'nguon.mp4');
  const broll = join(SAN, 'broll.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=5', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=5',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nguon], 'nguồn');
  ff(['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=2',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', broll], 'B-roll');
  const hong = join(duAn, 'cuoi.fastcut.json');
  dungDuAnHong(hong);
  const truocHong = { sha: sha(hong), mtime: statSync(hong).mtimeMs };
  const raJson = join(SAN, 'ket-qua-nghiemthu-fx.json');
  let con = null;
  const log = [];
  try {
    const env = { ...process.env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=nghiemthufx',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'hong', path: hong }, { nhanh: 'nguon', path: nguon }, { nhanh: 'broll', path: broll }]),
      SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10) };
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));
    const batDau = Date.now();
    let thoat = null;
    let kichHoat = null;
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      if ((kichHoat === null || kichHoat === 'chưa thấy app') && app && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(app); if (kichHoat !== 'chưa thấy app') console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, GATE, (k) => k.buoc, () => { console.error(log.join('')); console.error(`  (mã thoát app: ${thoat})`); });
    /* Sân `.ass` của app có thể bị dọn khi app thoát — chép ra TRƯỚC khi giết. */
    const pd = kq.buoc?.phuDe ?? {};
    const assSan = {};
    for (const k of ['thuong', 'dam']) if (pd[k] && existsSync(pd[k])) { assSan[k] = join(SAN, `app-${k}.ass`); copyFileSync(pd[k], assSan[k]); }
    if (bang(kq, { hong, truocHong, duAn, assSan })) process.exitCode = 1;
  } finally {
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true }); else console.log(`▸ giữ sân  ${SAN}`);
  }
}

function bang(kq, { hong, truocHong, duAn, assSan }) {
  let hongSo = 0;
  const P = (ten, ok, chiTiet = '') => { console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`); if (!ok) hongSo += 1; };
  const b = kq.buoc ?? {};
  if (b.loi) P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]);
  if (Array.isArray(b.loiCuaSo) && b.loiCuaSo.length) console.log(`  · lỗi cửa sổ: ${b.loiCuaSo.join(' | ').slice(0, 300)}`);

  console.log('A · Ripple (bảng clip thật)');
  const r = b.ripple ?? {};
  P('0,5× khi nam châm tắt, clip kế sát ⇒ store y nguyên + dòng «Không đủ chỗ» + nút Ripple',
    r.coNut05 === true && r.magnetTat === true && r.tuChoi === true && /10\.00 s/.test(r.dongThieuCho ?? '') && r.coNutRipple === true, r.dongThieuCho ?? 'không có dòng');
  P('bấm Ripple ⇒ A 0,5×, B 10 → 20 s, dòng tắt, MỘT bước undo', r.sau?.aRate === 0.5 && r.sau?.bStart === 20 && r.sau?.dongConLai === false && r.sau?.undo === 1,
    JSON.stringify(r.sau));
  P('⌘Z ⇒ A 1×, B về 10 s', r.hoan?.aRate === 1 && r.hoan?.bStart === 10, JSON.stringify(r.hoan));

  console.log('B · Bản cứu (ghi file thật)');
  const c = b.banCuu ?? {};
  P('mở dự án hỏng ⇒ toast lỗi mang nút «Tạo bản cứu», store không bị đụng', c.coNut === true && c.storeNguyen === true && (c.toastLoi ?? []).some((t) => t.tone === 'error'),
    JSON.stringify(c.toastLoi ?? []).slice(0, 200));
  P('bấm ⇒ toast «Đã ghi bản cứu…»', c.xong === true, JSON.stringify(c.toastSau ?? []).slice(0, 240));
  const tep = readdirSync(duAn);
  const cuu = tep.filter((t) => /^cuoi\.ban-cuu-\d{8}-\d{6}\.fastcut\.json$/.test(t));
  const bc = tep.filter((t) => /^cuoi\.ban-cuu-\d{8}-\d{6}\.txt$/.test(t));
  P('bản GỐC không đổi: sha256 + mtime y nguyên', sha(hong) === truocHong.sha && statSync(hong).mtimeMs === truocHong.mtime);
  let docDuoc = false;
  let soClip = null;
  try { const d = JSON.parse(readFileSync(join(duAn, cuu[0]), 'utf8')); docDuoc = Array.isArray(d.segments); soClip = d.segments?.length ?? null; } catch { /* phán dưới */ }
  P(`đúng MỘT bản cứu + MỘT báo cáo cạnh bản gốc, bản cứu là JSON dự án (${soClip} clip)`, cuu.length === 1 && bc.length === 1 && docDuoc, tep.join(', '));
  P('không mảnh ghi dở (`.tmp-`) nào nằm lại — ghi tmp → fsync → rename', !tep.some((t) => t.includes('.tmp-')), tep.join(', '));
  if (bc.length === 1) P('báo cáo kể phần bị bỏ', /Phần bị bỏ \(\d+\)|Left out \(\d+\)/.test(readFileSync(join(duAn, bc[0]), 'utf8')));

  console.log('C · Hộp RENDER (F3 «Sửa» B-roll · F2 chặn tiếng vòm)');
  const s = b.brollSua ?? {};
  P('B-roll 4 s trên file 2 s ⇒ MỘT dòng cảnh báo có nút «Sửa»', s.truocSua?.soDong === 1 && s.truocSua?.coSua === true, s.truocSua?.chu ?? '');
  P('bấm «Sửa» ⇒ lớp về 2 s, dòng tắt, MỘT bước undo', s.sauSua?.soDong === 0 && Math.abs((s.sauSua?.doDai ?? 0) - 2) < 1e-6 && s.sauSua?.undo === 1, JSON.stringify(s.sauSua));
  P('⌘Z ⇒ lớp về 4 s, dòng trở lại', s.hoan?.doDai === 4 && s.hoan?.soDong === 1, JSON.stringify(s.hoan));
  const v = b.vom ?? {};
  P('nguồn 5.1 + tiếng B-roll bật (chưa hỏi ffprobe) ⇒ câu CHẶN cạnh nút, lý do «trộn»',
    /^(Surround sound cannot be kept in 1 file|Tiếng vòm không giữ được ở 1 file)/.test(v.chan ?? '') && /B-roll/.test(v.chan ?? ''), v.chan ?? '');
  P('bấm ô «Hạ tiếng vòm về stereo» ⇒ haStereo bật, hết chặn (lựa chọn tường minh)', v.coO === true && v.haStereo === true &&
    !/Surround sound cannot be kept|Tiếng vòm không giữ được/.test(v.sauBam ?? ''), v.sauBam ?? '');

  console.log('D · Font «script» trong WKWebView + phụ đề đốt bằng libass');
  const f = b.font ?? {};
  P('hai asset font nạp được qua giao thức app (133 636 B + 114 240 B)', (f.tep ?? []).length === 2 && f.tep.every((t) => t.ok) && f.tep[0]?.byte === 133636 && f.tep[1]?.byte === 114240,
    JSON.stringify(f.tep));
  P('document.fonts: hai mặt «SKY Dancing Script» (400 600 · 700) đã nạp', (f.mat ?? []).length === 2 && f.mat.every((m) => m.status === 'loaded'), JSON.stringify(f.mat));
  P(`700 TRÙNG điểm ảnh file Bold tĩnh (mực ${f.muc?.app700} = ${f.muc?.mocDam}); 400 trùng file thường; 700 KHÁC instance biến thiên (${f.muc?.bienThien700})`,
    f.app700TrungTinh === true && f.app400TrungThuong === true && f.app700KhacBienThien === true);
  P(`«Phương» liền nét: 0 khe ở 400 và 700 (mực ${f.muc?.app400} → ${f.muc?.app700})`, f.khe?.app400 === 0 && f.khe?.app700 === 0 && f.muc?.app700 > f.muc?.app400, JSON.stringify(f.khe));
  P('`.ass` app ghi ra sân mang CẢ HAI file font ở [Fonts]', b.phuDe?.coHaiFont === true && !!assSan.thuong && !!assSan.dam, JSON.stringify(b.phuDe));
  if (assSan.thuong && assSan.dam) {
    const tNoiDung = readFileSync(assSan.thuong, 'utf8');
    const dNoiDung = readFileSync(assSan.dam, 'utf8');
    const tam = (ten, nd) => { const p = join(SAN, ten); writeFileSync(p, nd); return p; };
    const fontsDam = join(SAN, 'fonts-dam');
    mkdirSync(fontsDam, { recursive: true });
    copyFileSync(FONT_DAM, join(fontsDam, 'DancingScript-Bold.ttf'));
    const dam = dot(assSan.dam);
    const moc = dot(tam('moc-thuong-khong-font.ass', tNoiDung.slice(0, tNoiDung.indexOf('\n[Fonts]\n') + 1)), fontsDam);
    const damGia = dot(tam('dam-chi-thuong.ass', boFont(dNoiDung, 'DancingScript-Bold.ttf')));
    const thuong = dot(assSan.thuong);
    const thuongChi = dot(tam('thuong-chi-thuong.ass', boFont(tNoiDung, 'DancingScript-Bold.ttf')));
    P(`phụ đề ĐẬM (app ghi) TRÙNG BYTE mốc Bold tĩnh (fontsdir) — libass chọn mặt 700 thật (mực ${dam.muc} = ${moc.muc})`, dam.sha === moc.sha,
      `${dam.sha.slice(0, 12)} ≠ ${moc.sha.slice(0, 12)}`);
    P(`ĐỐI CHỨNG: bỏ file Bold khỏi \`.ass\` ⇒ KHÁC byte, đậm giả (mực ${damGia.muc})`, damGia.sha !== dam.sha);
    P(`phụ đề THƯỜNG trùng byte bản chỉ mang file thường (mực ${thuong.muc})`, thuong.sha === thuongChi.sha);
  }
  P('localStorage trả lại', b.localStorageTraLai === true);
  console.log(`\n${hongSo ? `✗ ${hongSo} phép đỏ` : '✓ nghiemthu:fx:app — Ripple · bản cứu ghi thật · «Sửa» B-roll · chặn tiếng vòm · font script thường/đậm'} · ${b.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hongSo;
}

main().catch((e) => { console.error(`✗ ${GATE}: ${e.message}`); process.exitCode = 1; });
