#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * MINIMAX KHÔNG SINH TRÊN BẢN `.app` — BRIDGE GIẢ CÓ DANH TÍNH, CỬA ĐÓNG KHI HỎNG (M1 + M2, 26/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * LUẬT TUYỆT ĐỐI (lệnh Boss 26/09): KHÔNG một lượt sinh video MiniMax thật. Người lái này:
 *   1. dựng một BRIDGE GIẢ (script sh nói đúng dây JSONL v1, không nạp model; danh tính `sky-fake-bridge/1`),
 *      băm sha256, chạy thử một vòng ready → shutdown ĐỂ XÁC MINH trước khi dùng. Thiếu/không xác minh được
 *      ⇒ DỪNG TRƯỚC khi mở app (mã 2) — không bao giờ «thôi thì chạy bridge thật»;
 *   2. mở app với `SKY_H3_BRIDGE` + `SKY_H3_BRIDGE_SHA256` (app kiểm băm lúc dùng và KHÔNG rơi về bridge thật —
 *      `minimax.rs::chon_bridge`), HOME tạm (cài đặt/thư mục xuất/sổ là của lượt này), `SKY_SELFTEST_BRIDGE_THAT`
 *      bị GỠ khỏi môi trường;
 *   3. soi cây tiến trình của app mỗi 250 ms suốt lượt: một tiến trình con nào mang tên `sky-h3-bridge` là ✗.
 *
 *   --doi-chung   ĐỐI CHỨNG ÂM của cửa app: xác minh bridge giả rồi XOÁ nó trước khi mở app ⇒ app phải báo engine
 *                 «missing», nút Tạo ⇒ ENGINE_MISSING, và không tiến trình bridge nào (giả lẫn thật) được sinh.
 *   --gia=<đường> dùng bridge giả có sẵn ở đường này (đối chứng âm của người lái: đường vắng ⇒ dừng, mã 2).
 *   --chi-xac-minh  chỉ dựng + xác minh bridge giả rồi dừng (không mở app) — soi bridge giả/đường dừng của người lái.
 *   --giu         giữ sân (file ra, sổ lệnh bridge) để soi.
 *
 * CHẠY:  SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-mmgia.mjs [--doi-chung] [--giu]
 */
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, khamNghiem, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

const GATE = 'check:minimax:gia:app';
const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const DOI_CHUNG = process.argv.includes('--doi-chung');
const GIU = process.argv.includes('--giu');
const CHI_XAC_MINH = process.argv.includes('--chi-xac-minh');
const GIA_CO_SAN = process.argv.find((a) => a.startsWith('--gia='))?.slice(6) ?? null;
const DANH_TINH = 'sky-fake-bridge/1';
const HAN_GIAY = 600;
const SAN = join(realpathSync(process.env.TMPDIR ?? tmpdir()), `sky-mmgia-${process.pid}`);

// §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì (chỉ xác minh bridge giả thì không cần màn).
if (!CHI_XAC_MINH) chanManHinhKhoa(GATE);

const ffmpeg = (args) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
};
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

/** Bridge giả: đường `sh`, nói dây JSONL v1. Mọi dòng lệnh nhận được ghi vào `lenh.jsonl` (người lái soi đầu vào). */
function dungBridgeGia() {
  const p = join(SAN, 'bridge-gia.sh');
  const s = (x) => x.replaceAll("'", "'\\''");
  writeFileSync(p, `#!/bin/sh
# BRIDGE GIẢ của chay-do-mmgia.mjs — ${DANH_TINH}. Không model, không GPU, không sinh gì.
SAN='${s(SAN)}'
if [ "$#" -gt 0 ]; then
  # Cửa shim ffmpeg: tiền kiểm mux của app gọi bridge như ffmpeg — chuyển thẳng cho ffmpeg thật của app.
  [ -n "$SKY_H3_FFMPEG_REAL" ] || exit 1
  exec "$SKY_H3_FFMPEG_REAL" "$@"
fi
echo $$ >> "$SAN/bridge.pids"
echo '{"v":1,"type":"ready","h3Version":"${DANH_TINH}","device":"fake"}'
dang=''; chau=''
while IFS= read -r dong; do
  printf '%s\\n' "$dong" >> "$SAN/lenh.jsonl"
  id=$(printf '%s' "$dong" | sed -n 's/^{"v":1,"id":"\\([^"]*\\)".*/\\1/p')
  case "$dong" in
    *'"cmd":"generate"'*)
      ra=$(printf '%s' "$dong" | sed -n 's/.*"outputPath":"\\([^"]*\\)".*/\\1/p')
      seed=$(printf '%s' "$dong" | sed -n 's/.*"seed":\\([0-9][0-9]*\\).*/\\1/p')
      echo "{\\"v\\":1,\\"type\\":\\"progress\\",\\"requestId\\":\\"$id\\",\\"phase\\":\\"denoise\\",\\"completed\\":1,\\"total\\":2}"
      case "$dong" in
        *CHET-GIA*)
          if [ ! -f "$SAN/da-chet" ]; then
            : > "$SAN/da-chet"
            sleep 60 >/dev/null 2>&1 &
            echo $! >> "$SAN/chau.pids"
            kill -9 $$
          fi ;;
      esac
      case "$dong" in
        *TREO-GIA*)
          sleep 300 >/dev/null 2>&1 &
          chau=$!; echo $chau >> "$SAN/chau.pids"; dang=$id ;;
        *)
          if cp "$SAN/ra-mau.mp4" "$ra"; then
            echo "{\\"v\\":1,\\"type\\":\\"done\\",\\"requestId\\":\\"$id\\",\\"outputPath\\":\\"$ra\\",\\"width\\":320,\\"height\\":240,\\"frames\\":24,\\"fps\\":24,\\"seed\\":\${seed:-0}}"
          else
            echo "{\\"v\\":1,\\"type\\":\\"error\\",\\"requestId\\":\\"$id\\",\\"code\\":\\"FAKE_IO\\",\\"message\\":\\"cp hỏng\\"}"
          fi ;;
      esac ;;
    *'"cmd":"cancel"'*)
      if [ -n "$dang" ]; then
        kill -9 $chau 2>/dev/null
        echo "{\\"v\\":1,\\"type\\":\\"cancelled\\",\\"requestId\\":\\"$dang\\"}"
        dang=''; chau=''
      fi ;;
    *'"cmd":"status"'*|*'"cmd":"release"'*)
      echo "{\\"v\\":1,\\"type\\":\\"status\\",\\"requestId\\":\\"$id\\",\\"loaded\\":false,\\"busy\\":false,\\"cacheEnabled\\":false}" ;;
    *'"cmd":"shutdown"'*) break ;;
  esac
done
[ -n "$chau" ] && kill -9 $chau 2>/dev/null
exit 0
`);
  chmodSync(p, 0o755);
  return p;
}

/** Xác minh DANH TÍNH trước khi dùng: có mặt, đúng băm đã ghi, và chào đúng tên giả qua một vòng ready → shutdown. */
function xacMinhGia(p, shaMong) {
  if (!existsSync(p)) return `bridge giả VẮNG: ${p}`;
  const sha = sha256(p);
  if (shaMong && sha !== shaMong) return `băm lệch: ${sha.slice(0, 12)} ≠ ${shaMong.slice(0, 12)}`;
  const r = spawnSync(p, [], { input: '{"v":1,"id":"xac-minh","cmd":"shutdown"}\n', encoding: 'utf8', timeout: 10_000 });
  const dau = String(r.stdout ?? '').split('\n')[0];
  if (r.status !== 0 || !dau.includes(`"h3Version":"${DANH_TINH}"`)) return `không chào đúng danh tính (mã ${r.status}): ${dau.slice(0, 80)}`;
  return null;
}

/** Cây tiến trình con của `goc` (ps một lượt). */
function cayCon(goc) {
  const r = spawnSync('/bin/ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' });
  const ds = String(r.stdout ?? '').split('\n').map((d) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(d)).filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), lenh: m[3] }));
  const con = new Set([goc]);
  let them = true;
  while (them) {
    them = false;
    for (const p of ds) if (!con.has(p.pid) && con.has(p.ppid)) { con.add(p.pid); them = true; }
  }
  return ds.filter((p) => p.pid !== goc && con.has(p.pid));
}

const song = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const docPid = (ten) => (existsSync(join(SAN, ten)) ? readFileSync(join(SAN, ten), 'utf8').split('\n').map(Number).filter((n) => n > 0) : []);

function kham(p) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', p], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  const xoay = (v.side_data_list ?? []).find((d) => 'rotation' in d)?.rotation ?? 0;
  return { w: v.width, h: v.height, xoay, khung: Number(v.nb_read_frames), tieng: a?.codec_name ?? null, giay: Number(j.format.duration), the: j.format.tags ?? {} };
}
/** PSNR của `ra` (thu về khổ hiển thị nguồn) so khung nguồn ĐÃ tự xoay — hình đúng chiều mới cao. */
function psnr(ra, nguon, w, h, loc = '') {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-i', ra, '-i', nguon, '-lavfi',
    `[0:v]scale=${w}:${h}:flags=area[a];[1:v]${loc}scale=${w}:${h}:flags=area[b];[a][b]psnr`, '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(/average:([0-9.]+|inf)/.exec(r.stderr ?? '')?.[1]?.replace('inf', '99') ?? 0);
}

function dungFixture() {
  const f = (t) => join(SAN, t);
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=640x360', '-frames:v', '1', f('dau.png')]);
  ffmpeg(['-f', 'lavfi', '-i', 'smptebars=size=640x360', '-frames:v', '1', f('cuoi.png')]);
  ffmpeg(['-f', 'lavfi', '-i', 'mandelbrot=size=640x360', '-frames:v', '1', f('ref.png')]);
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=1', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', f('ra-mau.mp4')]);
  // Nguồn XOAY: lưu 320×240 + ma trận 90° (hiển thị 240×320), có tiếng + title + comment — media tổng hợp thường.
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-metadata', 'title=Nguồn thử',
    '-metadata', 'comment=Quay ở Đà Lạt', f('goc.mp4')]);
  ffmpeg(['-display_rotation', '90', '-i', f('goc.mp4'), '-c', 'copy', f('xoay.mp4')]);
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=3840x2160:rate=24:duration=0.5', '-c:v', 'hevc_videotoolbox', '-q:v', '50', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', f('k4.mp4')]);
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=10', '-f', 'lavfi', '-i', 'sine=frequency=550:duration=10',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f('huy.mp4')]);
  return ['dau', 'cuoi', 'ref'].map((n) => ({ nhanh: n, path: f(`${n}.png`) }))
    .concat(['xoay', 'k4', 'huy'].map((n) => ({ nhanh: n, path: f(`${n}.mp4`) })));
}

async function main() {
  let bin; let app;
  try {
    ({ bin, app } = chonBinary(GATE, { bien: ['SKY_BED_BIN'], goiY: 'chỉ có nghĩa SAU `tauri build` — SKY_APP_PATH="…/SKY Engine.app"' }));
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(2);
  }
  const bn = inBienNhan(GATE, app ? 'ban-cai' : 'binary-dev', bin, DOI_CHUNG ? 'ĐỐI CHỨNG ÂM: bridge giả bị xoá trước khi mở app' : '');
  mkdirSync(SAN, { recursive: true });

  /* ── bridge giả: dựng → băm → xác minh; hỏng ⇒ DỪNG trước khi mở app ── */
  const gia = GIA_CO_SAN ?? dungBridgeGia();
  const loiGia = xacMinhGia(gia, null);
  if (loiGia) {
    console.error(`✗ ${GATE}: ${loiGia} — DỪNG, không mở app (không bao giờ rơi về bridge thật)`);
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
    process.exit(2);
  }
  const sha = sha256(gia);
  rmSync(join(SAN, 'bridge.pids'), { force: true }); // vòng xác minh không tính là lượt của app
  console.log(`▸ bridge giả ${gia} · sha256 ${sha.slice(0, 16)}… · danh tính ${DANH_TINH} ĐÃ XÁC MINH`);
  if (CHI_XAC_MINH) {
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
    return;
  }
  if (DOI_CHUNG) {
    renameSync(gia, join(SAN, 'bridge-gia.da-xoa'));
    console.log('▸ ĐỐI CHỨNG ÂM: đã xoá bridge giả SAU khi băm — app phải đóng cửa');
  }

  const homeTam = join(SAN, 'home');
  mkdirSync(join(homeTam, 'Movies'), { recursive: true });
  const fixtures = dungFixture();
  if (DOI_CHUNG) fixtures.push({ nhanh: 'doichung', path: 'thieu' });
  const raJson = join(SAN, 'ket-qua-mmgia.json');
  const env = { ...process.env, HOME: homeTam, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson,
    SKY_SELFTEST_TRANG: '/index.html?kichban=mmgia', SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
    SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 20), SKY_H3_BRIDGE: gia, SKY_H3_BRIDGE_SHA256: sha };
  delete env.SKY_SELFTEST_BRIDGE_THAT;

  const loi = [];
  const soi = { mau: 0, cam: [], gia: 0, aiCuoi: 0 };
  let con = null;
  let thoat = null;
  const t0 = Date.now();
  try {
    console.log(`▸ chạy     HOME=${homeTam} · kịch bản mmgia (hạn ${HAN_GIAY} s)`);
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - t0 < HAN_GIAY * 1000 && !existsSync(raJson) && thoat === null) {
      const cay = cayCon(con.pid);
      soi.mau += 1;
      for (const p of cay) {
        if (/sky-h3-bridge/.test(p.lenh)) soi.cam.push(p.lenh.slice(0, 160));
        if (p.lenh.includes('bridge-gia.sh')) soi.gia += 1;
        if (p.lenh.includes('retouch.phong_to_video')) soi.aiCuoi = Date.now();
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 600));
    let kq;
    try {
      kq = docKetQua(raJson, GATE, (k) => k.buoc, () => console.error(loi.join('').slice(-4000)));
    } catch (e) {
      console.error(`✗ ${e.message}`);
      for (const d of khamNghiem(con, t0)) console.error(`  ${d}`);
      process.exitCode = 1;
      return;
    }
    process.exitCode = bang(kq.buoc ?? {}, soi, gia) ? 1 : 0;
    console.log(`\n${process.exitCode ? '✗' : '✓'} ${GATE}${DOI_CHUNG ? ' (ĐỐI CHỨNG ÂM)' : ''} · ${kq.giay ?? '?'} s · ${soi.mau} mẫu cây tiến trình${nhanNguoiChay(bn)}`);
  } finally {
    giet(con);
    await new Promise((r) => setTimeout(r, 800));
    // Bridge giả đứng nhóm RIÊNG (bridge.rs) nên giết nhóm app không trúng nó: nó phải tự thoát khi stdin đóng.
    const conSong = [...docPid('bridge.pids'), ...docPid('chau.pids')].filter(song);
    if (conSong.length) {
      console.error(`✗ còn tiến trình của bridge giả sau khi app thoát: ${conSong.join(', ')} — giết`);
      for (const p of conSong) { try { process.kill(p, 'SIGKILL'); } catch { /* đã chết */ } }
      process.exitCode = 1;
    } else console.log('  [✓] không tiến trình bridge giả/cháu nào sống sau lượt');
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
    else console.log(`▸ giữ sân  ${SAN}`);
  }
}

function bang(b, soi, gia) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => {
    console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? `  — ${chiTiet}` : ''}`);
    if (!ok) hong += 1;
  };
  if (b.loi) P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]);
  P('app mount <App> thật', b.mount === true);
  console.log('  — 0 · danh tính + cửa đóng');
  P(`không tiến trình con nào là sky-h3-bridge THẬT (${soi.mau} mẫu, 250 ms)`, soi.cam.length === 0, soi.cam[0] ?? '');
  const lenh = existsSync(join(SAN, 'lenh.jsonl'))
    ? readFileSync(join(SAN, 'lenh.jsonl'), 'utf8').split('\n').filter(Boolean).map((d) => JSON.parse(d)) : [];
  const sinh = lenh.filter((l) => l.cmd === 'generate');
  if (DOI_CHUNG) {
    P('engine «missing» + bridgePath null khi bridge giả vắng', b.engine === 'missing' && b.bridgePath === null, `${b.engine} · ${b.bridgePath}`);
    P('nút Tạo ⇒ ENGINE_MISSING (không rơi về bridge thật)', b.doiChungTao === 'error:ENGINE_MISSING', String(b.doiChungTao));
    P('không tiến trình bridge nào được sinh (giả lẫn thật)', soi.gia === 0 && docPid('bridge.pids').length === 0 && sinh.length === 0);
    return hong;
  }
  P(`app dùng ĐÚNG bridge giả đã băm (${b.bridgePath})`, b.engine === 'ready' && b.bridgePath === gia);
  P(`bridge giả thật sự chạy (${docPid('bridge.pids').length} lần khởi động, ${soi.gia} mẫu thấy nó)`, docPid('bridge.pids').length >= 1);
  console.log('  — 1 · nháp khung đầu/cuối/tham chiếu qua đổi tab (M1a)');
  P('rời F2V/Reference ⇒ trường ĐANG DÙNG trống ở T2V', b.t2vTrong === true);
  P('quay lại F2V ⇒ khung đầu + cuối + công tắc trả đúng, hiện tên file', b.f2vTraLai === true && b.f2vHienTen === true);
  P('quay lại Reference ⇒ ảnh tham chiếu trả đúng, hiện tên file', b.refTraLai === true && b.refHienTen === true);
  console.log('  — 2 · đầu vào gửi đi CÔ LẬP khỏi nháp tab khác (M1b) — đọc từ lệnh bridge giả nhận');
  const tim = (dau) => sinh.find((l) => String(l.prompt).startsWith(dau))?.params;
  const [pT, pF, pR] = [tim('iso-t2v'), tim('iso-f2v'), tim('iso-ref')];
  const fx = (n) => join(SAN, `${n}.png`);
  P(`ba lượt qua nút Tạo xong (${b.taoT2v} · ${b.taoF2v} · ${b.taoRef})`, [b.taoT2v, b.taoF2v, b.taoRef].every((x) => x === 'completed'));
  P('T2V gửi KHÔNG khung, KHÔNG tham chiếu (dù nháp F2V/Reference còn)', !!pT && pT.firstFrame === null && pT.lastFrame === null && pT.references.length === 0);
  P('F2V gửi đúng khung đầu + cuối, KHÔNG tham chiếu', !!pF && pF.firstFrame === fx('dau') && pF.lastFrame === fx('cuoi') && pF.references.length === 0);
  P('Reference gửi đúng một tham chiếu, KHÔNG khung', !!pR && pR.firstFrame === null && pR.lastFrame === null && pR.references.length === 1 && pR.references[0].path === fx('ref'));
  console.log('  — 3 · ngăn Thư viện modal + ⌘. (M1c)');
  P('lượt TREO đang chạy, ngăn mở là modal, tiêu điểm vào ngăn', b.treoChay === true && b.nganMo === true && b.tieuDiemTrongNgan === true);
  P('⌘Return bị NHẢ khi modal mở (không lượt mới)', b.taoBiNha === true && sinh.filter((l) => String(l.prompt).includes('TREO-GIA')).length === 1);
  P(`⌘. huỷ lượt đang chạy qua modal ⇒ ${b.huyGenTrangThai}`, b.huyPhim === true && lenh.some((l) => l.cmd === 'cancel'));
  P('Esc đóng ngăn, tiêu điểm về nút mở', b.nganDong === true && b.tieuDiemVe === true);
  console.log('  — 4 · nút mờ có lý do (M1d)');
  const k = b.thieuKhungDau ?? {}; const r = b.thieuRef2va ?? {};
  P('F2V thiếu khung đầu ⇒ Tạo + Thêm hàng chờ mờ, có câu', k.tat === true && k.hangCho === true && k.cau === true, JSON.stringify(k));
  P('thiếu gói Ref2VA ⇒ Tạo mờ + câu + nút Open Config Hub', r.tat === true && r.hub === true && r.cau === true, JSON.stringify(r));
  P('trả trạng thái model thật ⇒ Tạo sáng lại', b.ref2vaTraLai === true);
  console.log('  — 5 · hàng chờ + bridge chết giữa mục 2 (M1e)');
  P(`3 mục ⇒ ${JSON.stringify(b.hangKetCuc)}`, b.hangSoMuc === 3 && JSON.stringify(b.hangKetCuc) === JSON.stringify(['done', 'failed:BRIDGE_DIED', 'done']));
  P('hết việc ⇒ hàng tự dừng', b.hangTuDung === true);
  P(`mục 3 chạy trên bridge MỚI (${docPid('bridge.pids').length} lần khởi động)`, docPid('bridge.pids').length >= 2);
  P(`Thử lại mục hỏng ⇒ xong (${JSON.stringify(b.hangKetCucSau)})`, b.thuLai === 'ok' && b.thuLaiXong === true);
  console.log('  — 6 · phóng to nguồn XOAY có thẻ (M2)');
  const L = b.phongLanczos ?? {}; const A = b.phongAi ?? {};
  const nguon = kham(join(SAN, 'xoay.mp4'));
  const kL = L.ra && existsSync(L.ra) ? kham(L.ra) : null;
  const kA = A.ra && existsSync(A.ra) ? kham(A.ra) : null;
  const tom = (x) => (x ? `${x.w}×${x.h} xoay ${x.xoay} · ${x.khung} khung · ${x.giay.toFixed(3)} s · tiếng ${x.tieng}` : '∅');
  P(`UI đọc khổ HIỂN THỊ nguồn ${L.khoNguon}`, L.khoNguon === '240×320');
  for (const [ten, x, m] of [['Lanczos', kL, L], ['AI', kA, A]]) {
    // Thước chiều: PSNR so khung nguồn đã tự xoay, và ĐỐI CHỨNG ÂM ngay trong phép — cùng file ra so nguồn
    // xoay NGƯỢC 180° phải thấp hơn hẳn (thước phân biệt được chiều, không chỉ «giống giống»).
    const p = x ? psnr(m.ra, join(SAN, 'xoay.mp4'), 240, 320) : 0;
    const pNguoc = x ? psnr(m.ra, join(SAN, 'xoay.mp4'), 240, 320, 'hflip,vflip,') : 0;
    P(`${ten} ×2 ⇒ ${m.trangThai}: ${tom(x)} · PSNR ${p.toFixed(1)} dB (ngược 180°: ${pNguoc.toFixed(1)})`,
      m.trangThai === 'completed' && !!x && x.w === 480 && x.h === 640 && x.xoay === 0 && p >= 25 && p - pNguoc >= 8);
    P(`${ten}: thời lượng + số khung + tiếng giữ (nguồn ${tom(nguon)})`, !!x && !!nguon && Math.abs(x.giay - nguon.giay) < 0.15 && x.khung === nguon.khung && x.tieng === 'aac');
    P(`${ten}: thẻ nguồn đi theo (title «${x?.the.title}»)`, x?.the.title === 'Nguồn thử');
  }
  P(`Lanczos KHÔNG mang nhãn AI, giữ comment nguồn («${kL?.the.comment}»)`, kL?.the.comment === 'Quay ở Đà Lạt' && !/AI-enhanced/.test(JSON.stringify(kL?.the ?? {})));
  P(`AI mang nhãn «AI-enhanced», comment nguồn đứng đầu («${kA?.the.comment}»)`,
    String(kA?.the.comment ?? '').startsWith('Quay ở Đà Lạt · AI-enhanced') && String(kA?.the.description ?? '').endsWith('compositeWithTrainedAlgorithmicMedia'));
  const S = b.phongAiSinh ?? {};
  const kS = S.ra && existsSync(S.ra) ? kham(S.ra) : null;
  P(`AI trên nguồn MANG NHÃN SINH (file ra của bridge giả, app gắn nhãn lúc chốt) ⇒ ${S.trangThai}: giữ nhãn sinh + nối câu tăng cường`,
    S.trangThai === 'completed' && String(kS?.the.description ?? '').endsWith(': trainedAlgorithmicMedia')
      && String(kS?.the.comment ?? '').startsWith('AI-generated video') && String(kS?.the.comment ?? '').includes('AI-enhanced'),
    `${kS?.the.comment ?? '∅'} | ${kS?.the.description ?? '∅'}`);
  const t4 = b.tran4x ?? {};
  P(`trần 4× trên nguồn ${t4.nguon}: nút mờ + câu vượt 8192 px; 2× sáng`, t4.nguon === '3840×2160' && t4.tat === true && t4.cau === true && b.tran2xSang === true);
  const raHuy = typeof b.huyRa === 'string' ? b.huyRa : null;
  const thuMucRa = raHuy ? dirname(raHuy) : null;
  const tam = thuMucRa && existsSync(thuMucRa) ? readdirSync(thuMucRa).filter((t) => t.endsWith('.dangghi')) : [];
  P(`huỷ lượt AI giữa chừng ⇒ ${b.huyTrangThai}`, b.huyDaChay === true && b.huyXong === true);
  P('sau huỷ: không file ra, không .dangghi', !!raHuy && !existsSync(raHuy) && tam.length === 0, tam.join(', '));
  const sauHuy = typeof b.huyLuc === 'number' ? b.huyLuc : 0;
  P(`sau huỷ 1,5 s: không còn Python/ffmpeg phóng to (thấy lần cuối ${soi.aiCuoi ? soi.aiCuoi - sauHuy : '—'} ms quanh cú huỷ)`,
    sauHuy > 0 && soi.aiCuoi > 0 && soi.aiCuoi < sauHuy + 1500);
  return hong;
}

main().catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
