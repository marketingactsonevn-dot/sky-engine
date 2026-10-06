#!/usr/bin/env node
/**
 * NGƯỜI LÁI THƯỚC ĐO HIỆU SUẤT TRÊN BẢN CÀI (17/09) — MŨI ĐO, KHÔNG PHẢI CỔNG.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-hieusuat.mjs --cut
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-hieusuat.mjs --retouch
 *
 * `--cut`: nạp project THẬT của Boss (bản sao `phien-moc/baseline-cut-session.json` cạnh file này) rồi đo tua
 * khi dừng / phát / kéo núm lớp / quay lại workspace.
 * `--retouch`: chạy engine của repo (`engine/.venv`, cùng mã với bản cài), nạp phiên Retouch
 * THẬT (bản sao cùng thư mục, `lut_path` trỏ về LUT trong chính `.app` đang đo) rồi đo kéo thanh.
 * `--retouch --dai` (CORE-01, 18/09): KỊCH BẢN DÀI DÙNG CHUNG — 3 ảnh thật (A = tấm 44,8 MP gốc RAW), ~50 thao tác
 * trộn, A→B→C→A→B, undo/redo; trang lấy sổ `/cache` của engine tại mỗi chặng, người lái lấy RSS mỗi giây và ghi
 * CẢ CHUỖI mẫu (ghép với chặng theo `Date.now()`). Engine chạy `RETOUCH_DO_BUOC=1`: meta khai ms từng bước.
 * Kết quả JSON ghi vào `--ra=<thư mục>` (mặc định một thư mục tạm, in ra cuối lượt).
 * `--check` (HM-KT-11): sau bảng số, chấm bảng NGÂN SÁCH của chế độ ấy (`nganSach.mjs`) — vượt/thiếu ⇒ thoát 1.
 * `--kiem=<biên nhận .json>`: CHỈ chấm một biên nhận đã có (không dựng app, không cần SKY_APP_PATH, không hỏi màn khoá).
 * `--retouch --matran|--tangdan --phien=<retouch-session.json> --phienban=6` (25/09, giật slider 2.8): MA TRẬN trên phiên
 * THẬT của Boss (bản sao), engine ĐÓNG GÓI của chính `.app` đang đo (`--engine=goi`, mặc định của hai kịch bản này; `kho`
 * = engine của repo như cũ) — xem `kichBanMaTran`/`kichBanTangDan` ở `doRetouchHieuSuat.tsx`.
 * SỞ HỮU TIẾN TRÌNH (25/09): app và engine của lượt đo chạy trong NHÓM TIẾN TRÌNH riêng; mọi đường ra — xong, ném, hết
 * giờ, Ctrl-C/SIGTERM/SIGHUP/SIGALRM (hạn của `nang.sh`), `exit` — giết đúng hai nhóm ấy, không động tới app nào khác (kể cả app Boss đang mở).
 */
import { execSync, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { chonBinary, donConSoHuu, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';
import { danhGia, inBangNganSach, nhanCheDo } from './nganSach.mjs';

/** Cờ lạ — kể cả cờ ĐÃ GỠ (`--phatlai`, `--thamdo`, `--thamdoam`, `--nhacab`, `--ungvien`, `--pcmaudio` trần) — dừng
 *  ngay: lặng lẽ bỏ qua một cờ là đo SAI chế độ mà biên nhận vẫn trông như thật. */
const CO_TRAN = ['--cut', '--retouch', '--moinoi', '--audioproof', '--giutiengdai', '--dai', '--restore', '--khongnhac', '--check', '--matran', '--tangdan', '--ondinh', '--dongkep'];
const CO_GIA_TRI = ['--ra=', '--giutieng=', '--khoidong=', '--doxacnhan=', '--caodobo=', '--pcmaudio=', '--nhan=', '--phienban=', '--tuongtac=', '--nep=', '--kiem=', '--phien=', '--engine='];
const CO_LA = process.argv.slice(2).filter((a) => !CO_TRAN.includes(a) && !CO_GIA_TRI.some((p) => a.startsWith(p)));
if (CO_LA.length) {
  console.error(`✗ chay-do-hieusuat: cờ không nhận ra: ${CO_LA.join(' ')}\n  nhận: ${[...CO_TRAN, ...CO_GIA_TRI.map((p) => `${p}…`)].join(' ')}`);
  process.exit(2);
}
/** `--check` / `--kiem=` (HM-KT-11): chấm ngân sách — bảng + người chấm ở `nganSach.mjs`. Trả số dòng vượt/thiếu. */
const CHECK = process.argv.includes('--check');
function chamNganSach(kq, nhan) {
  const cheDo = nhanCheDo(kq);
  if (!cheDo) {
    console.log(`⊘ BỎ QUA MỘT PHẦN — ${nhan}: kịch bản này (dài / mối nối) chưa có bảng ngân sách`);
    return 0;
  }
  // Biên nhận Retouch KHÁC dấu bản của cơ sở (bản 5): vẫn chấm (biên nhận lịch sử cũng phải đỏ được), nhưng NÓI RA.
  const ban = cheDo === 'retouch' ? (kq?.buoc?.nap?.phienBan ?? null) : 5;
  if (ban !== 5) console.log(`⚠ ${nhan}: phiên đo ở bản ${ban ?? '1 (không dấu)'} ≠ cơ sở bản 5 — dòng «chốt sau buông» của thanh MÀU không so được (LaMa mụn sau màu); đo lại với --phienban=5`);
  return inBangNganSach(danhGia(kq, cheDo), cheDo);
}
const KIEM = process.argv.find((a) => a.startsWith('--kiem='))?.slice('--kiem='.length);
if (KIEM !== undefined) {
  // Không dựng app ⇒ không hỏi màn khoá. Vẫn đọc qua hàng rào `docKetQua`: biên nhận rỗng là «CHƯA ĐO», không phải ✓.
  try {
    const kq = docKetQua(resolve(KIEM), 'chay-do-hieusuat --kiem', (k) => k.buoc);
    process.exit(chamNganSach(kq, KIEM) ? 1 : 0);
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
chanManHinhKhoa('chay-do-hieusuat'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const KHO = resolve(APP, '..');
/** Two baseline sessions: byte-identical copies of sessions saved by Boss; the paths inside point to Boss's machine. */
const BANG = join(APP, 'scripts', 'tukiem', 'phien-moc');
/** `--ra=<thư mục>`: nơi ghi biên nhận. Mặc định là thư mục tạm — làn song song không được ghi vào thư mục CÓ THEO DÕI. */
const RA = process.argv.find((a) => a.startsWith('--ra='))?.slice(5) ?? join(tmpdir(), 'sky-hieusuat');
/* `/private/tmp`: asset protocol khai `/private/tmp/**` tường minh (cùng lý do với chay-do-bed). */
const SAN = `/private/tmp/sky-hieusuat-${process.pid}`;
const CHE_DO = process.argv.includes('--retouch') ? 'retouch' : 'cut';
/** `--moinoi`: chỉ đo độ đúng giờ của mối nối (R1) trên hai file ngắn dựng tại chỗ bằng ffmpeg của repo. */
const MOI_NOI = process.argv.includes('--moinoi');
/** `--giutieng=0|1`: ép thẻ «giữ đường tiếng» tắt/bật cho CẢ lượt (vd. `--moinoi` xen kẽ trên cùng bản dựng). */
const GIU_TIENG = (() => { const a = process.argv.find((x) => x.startsWith('--giutieng=')); return a ? a.slice(11) !== '0' : null; })();
/** `--khoidong=0|1` (26/09, làn F1): ép KHỞI ĐỘNG BÒ của khe rỗi (`datKhoiDongBo`, `VideoPlayer.tsx`) tắt/bật cho CẢ lượt —
 *  `--moinoi` so bật/tắt trên CÙNG một bản dựng. Không cờ = mặc định của bản build. */
/** `--doxacnhan=0|1|2` (sau 3.5, làn FP): cách XÁC NHẬN CHỖ ĐỖ của khe rỗi (`datCheDoXacNhanDo`) cho CẢ lượt — A/B trên cùng bản. */
const DO_XAC_NHAN = (() => { const a = process.argv.find((x) => x.startsWith('--doxacnhan=')); const v = a ? Number(a.slice(12)) : NaN; return v === 0 || v === 1 || v === 2 ? v : null; })();
/** `--caodobo=0|1` (sau 3.5, làn FP): chính sách CAO ĐỘ của thẻ ẩn lúc bò (`datCaoDoBo`) cho CẢ lượt — A/B trên cùng bản. */
const CAO_DO_BO = (() => { const a = process.argv.find((x) => x.startsWith('--caodobo=')); return a ? a.slice(10) !== '0' : null; })();
const KHOI_DONG = (() => { const a = process.argv.find((x) => x.startsWith('--khoidong=')); return a ? a.slice(11) !== '0' : null; })();
/** `--pcmaudio=0|1`: ép đường tiếng PCM của nguồn tắt/bật cho CẢ lượt — `0` là nhánh ĐỐI CHỨNG (tiếng qua thẻ media),
 *  thứ mặc định của app (bật) không cho ra được. Không cờ = mặc định của bản build. */
const PCM_AUDIO = (() => { const a = process.argv.find((x) => x.startsWith('--pcmaudio=')); return a ? a.slice(11) !== '0' : null; })();
/** `--audioproof` (cùng `--moinoi`): sau phép đo mối nối, chứng minh xuất dải tiếng + sóng native trên file A — xem
 *  `chungMinhTiengNative` ở `doHieuSuat.tsx`. Kết quả ở `buoc.audioArtifacts`, không đánh đỏ lượt đo R1. */
const AUDIO_PROOF = process.argv.includes('--audioproof');
/** `--giutiengdai` (19/09 tối): sau `--moinoi`, phát DÀI 24 s để thẻ «giữ đường tiếng» vượt vòng 20 s của nó (`doGiuTiengDai`). */
const GIU_TIENG_DAI = process.argv.includes('--giutiengdai');
const FFMPEG = join(APP, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const NHAN = process.argv.find((a) => a.startsWith('--nhan='))?.slice(7) ?? 'truoc';
/** `--dai`: kịch bản dài Retouch (CORE-01 · G) — xem đầu file. */
const DAI = process.argv.includes('--dai');
/** `--matran` / `--tangdan` (25/09): ma trận giật slider trên phiên thật — xem đầu file. */
const MA_TRAN = process.argv.includes('--matran');
const TANG_DAN = process.argv.includes('--tangdan');
/** `--ondinh` / `--dongkep` (làn RP 26/09, cùng `--matran`): pha TAY-A11 (một cửa sổ rảnh thật ≥ 120 s — đuổi phiên ảnh
 *  không hiện, giữ ảnh đang hiện, báo vượt trung thực, quay lại dựng đúng) và TAY-A18 (dòng kẹp gọn + nút gợi ý câu lệnh xoá
 *  vật, kiểm bằng DOM trên trang) — xem `kiemOnDinh` / `kiemDongKep` ở `doRetouchHieuSuat.tsx`. Không cờ = ma trận như cũ. */
const ON_DINH = process.argv.includes('--ondinh');
const DONG_KEP = process.argv.includes('--dongkep');
if ((ON_DINH || DONG_KEP) && !MA_TRAN) { console.error('--ondinh/--dongkep cần --matran'); process.exit(2); }
/** `--phien=<file>`: phiên Retouch nạp thay phiên mốc (bản sao — không bao giờ đường dẫn phiên sống của app). */
const PHIEN_FILE = process.argv.find((a) => a.startsWith('--phien='))?.slice('--phien='.length) ?? null;
/** `--engine=goi|kho`: engine ĐÓNG GÓI của `.app` đang đo hay engine của repo. Ma trận mặc định `goi`. */
const ENGINE_NGUON = process.argv.find((a) => a.startsWith('--engine='))?.slice('--engine='.length) ?? (MA_TRAN || TANG_DAN ? 'goi' : 'kho');
if (!['goi', 'kho'].includes(ENGINE_NGUON)) { console.error(`--engine phải là goi|kho (nhận ${ENGINE_NGUON})`); process.exit(2); }
if ((MA_TRAN || TANG_DAN) && (CHE_DO !== 'retouch' || !PHIEN_FILE)) { console.error('--matran/--tangdan cần --retouch và --phien=<retouch-session.json>'); process.exit(2); }
const HAN_MAC_DINH = CHE_DO === 'retouch' ? (DAI || MA_TRAN || TANG_DAN ? 1500 : 420) : 600;
const hanYeuCau = Number(process.env.SKY_PERF_TIMEOUT_S);
const HAN_GIAY = Number.isFinite(hanYeuCau) && hanYeuCau >= 30
  ? Math.min(HAN_MAC_DINH, hanYeuCau) : HAN_MAC_DINH;
/** `--restore`: bật Restore (face/skin detail) trên bản sao phiên — ca «Color with Restore active» của brief. */
const BAT_RESTORE = process.argv.includes('--restore');
/** `--phienban=N` (CORE-01b, 19/09): đóng dấu `pipeline_version = N` lên MỌI ảnh của bản sao phiên Retouch.
 *  Thứ tự chuỗi nay là DỮ LIỆU của công thức: phiên Boss lưu TRƯỚC khi có trường ⇒ bản 1 (thứ tự 1.9, đối
 *  chứng); `--phienban=2` = công thức đã nâng cấp / chỉnh mới (vá cụm mụn trước màu). Không cờ = đúng như
 *  phiên đã lưu — con số của lượt ấy PHẢI so được với các biên lai cũ (`retouch-2.0*.json`). */
/* `--retouch --check` mà không `--phienban` ⇒ đóng dấu bản 5 — ĐIỀU KIỆN của cơ sở (`DIEU_KIEN_DO.retouch`, biên nhận
   2.3 mang `nap.phienBan = 5`). Phiên mẫu lưu trước khi có trường nên tự nó là bản 1: LaMa cụm mụn chạy SAU màu và mỗi
   nấc màu dựng lại ô LaMa (chốt màu ~1,6 s thay vì ~0,4 s) — chấm bản 1 theo cơ sở bản 5 là ba dòng «chốt sau buông»
   đỏ giả (24/09). `--phienban=N` tường minh vẫn thắng. */
const PHIEN_BAN_CO_SO = 5;
const PHIEN_BAN = (() => {
  const a = process.argv.find((x) => x.startsWith('--phienban='));
  if (!a) return CHE_DO === 'retouch' && CHECK ? PHIEN_BAN_CO_SO : null;
  const n = Number(a.slice('--phienban='.length));
  if (!Number.isInteger(n) || n < 1) { console.error(`--phienban phải là số nguyên ≥ 1 (nhận ${a})`); process.exit(2); }
  return n;
})();
/** `--tuongtac=<tỉ lệ|0>` (B1, 19/09): công tắc KHUNG TƯƠNG TÁC (`retouch.tuongTac`) cho cả lượt — '0' = đối chứng:
 *  kéo Da/Bóp mặt vẽ khung NÉT như 2.1; số 0.3–0.95 = tỉ lệ khổ tạm/khổ nét. Không cờ = mặc định của bản build. */
const TUONG_TAC = process.argv.find((x) => x.startsWith('--tuongtac='))?.slice('--tuongtac='.length) ?? null;
/** `--nep=k=v,k=v` (19/09, người sửa lane CORE): GHI ĐÈ các thanh GIẢM NẾP lên MỌI ảnh của bản sao phiên Retouch.
 *  Phiên Boss có nếp = 0 hết, nên mọi biên lai chốt màu cũ không bao giờ chạm lớp LaMa của giảm nếp — đúng lỗ
 *  người phản biện chỉ ra (chip «Nữ» của app: trán 20 · mắt 25 · rãnh cười 25). Ví dụ chip Nữ:
 *  `--nep=forehead=20,eye_wrinkles=25,smile_line_l=25,smile_line_r=25`; đối chứng dương thanh > 50: thêm
 *  `smile_line_l=75,smile_line_r=75`. Không cờ = nếp đúng như phiên đã lưu. */
const NEP = (() => {
  const a = process.argv.find((x) => x.startsWith('--nep='));
  if (!a) return null;
  const ra = {};
  for (const cap of a.slice('--nep='.length).split(',').filter(Boolean)) {
    const [k, v] = cap.split('=');
    const n = Number(v);
    if (!k || !Number.isFinite(n)) { console.error(`--nep: cặp hỏng «${cap}» (dạng k=v,k=v)`); process.exit(2); }
    ra[k] = n;
  }
  return ra;
})();

/* ── BỘ NHỚ (soát report 17/09: brief đòi «memory after repeated switching») ──────────────────────
   RSS của app, của các tiến trình WebKit MỚI sinh sau khi app mở (WebContent/GPU/Networking là dịch
   vụ XPC, không phải con của app — nhận diện bằng hiệu hai lần chụp `ps`), và của cây engine. Mẫu
   mỗi 3 s; ghi đầu · cuối · đỉnh (MB). RSS không phải footprint đầy đủ — đủ để thấy rò theo lượt.
   26/09 (feedback sau 3.3 §A3): thêm `engineFp` = `phys_footprint` tiến trình engine gốc (công cụ `footprint` của macOS,
   ~60 ms/lần) — con số cột «Bộ nhớ» của Activity Monitor, đo được cả trên bản cài CŨ (không cần engine khai). */
function footprintMB(pid) {
  try {
    const m = execSync(`footprint -p ${pid}`, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
      .match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/);
    return m ? Math.round(Number(m[1]) * ({ KB: 1 / 1024, MB: 1, GB: 1024 })[m[2]]) : null;
  } catch { return null; }
}
function psBang() {
  const ra = execSync('ps -axo pid=,ppid=,rss=,comm=', { encoding: 'utf8' });
  return ra.trim().split('\n').map((l) => {
    const m = l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/);
    return m ? { pid: +m[1], ppid: +m[2], rss: +m[3], comm: m[4] } : null;
  }).filter(Boolean);
}
function theoDoiBoNho(pidApp, pidEngine, webkitTruoc, nhipMs = 3000, giuChuoi = false) {
  const mau = [];
  const chup = () => {
    const b = psBang();
    const cay = (goc) => { const ds = new Set([goc]); let doi = true; while (doi) { doi = false; for (const x of b) if (ds.has(x.ppid) && !ds.has(x.pid)) { ds.add(x.pid); doi = true; } } return ds; };
    const tong = (loc) => Math.round(b.filter(loc).reduce((a, x) => a + x.rss, 0) / 1024);
    const moi = (x) => x.comm.includes('com.apple.WebKit') && !webkitTruoc.has(x.pid);
    const cayEngine = pidEngine ? cay(pidEngine) : new Set();
    mau.push({
      t: Date.now(), app: tong((x) => x.pid === pidApp),
      webContent: tong((x) => moi(x) && x.comm.includes('WebContent')), gpu: tong((x) => moi(x) && x.comm.includes('GPU')),
      mang: tong((x) => moi(x) && x.comm.includes('Networking')), engine: tong((x) => cayEngine.has(x.pid)),
      engineFp: pidEngine ? footprintMB(pidEngine) : null,
    });
  };
  const id = setInterval(() => { try { chup(); } catch { /* ps hỏng một nhịp thì thôi */ } }, nhipMs);
  return () => {
    clearInterval(id);
    try { chup(); } catch { /* như trên */ }
    const cot = ['app', 'webContent', 'gpu', 'mang', 'engine', 'engineFp'];
    const dung = mau.filter((m) => m.webContent > 0);
    const kq = { soMau: mau.length, donVi: 'MB RSS' };
    for (const c of cot) kq[c] = dung.length ? { dau: dung[0][c], cuoi: dung[dung.length - 1][c], dinh: Math.max(...dung.map((m) => m[c])) } : null;
    if (giuChuoi) kq.chuoi = mau; // kịch bản dài: cả chuỗi (t = Date.now()) để ghép với các chặng `/cache` của trang
    return kq;
  };
}
function thongTinMay(app, bin) {
  const lay = (lenh) => { try { return execSync(lenh, { encoding: 'utf8' }).trim(); } catch { return null; } };
  return {
    cpu: lay('sysctl -n machdep.cpu.brand_string'), ramGB: Math.round(Number(lay('sysctl -n hw.memsize')) / 2 ** 30), loi: Number(lay('sysctl -n hw.ncpu')),
    macos: lay('sw_vers -productVersion'), app,
    dauBuild: lay(`grep -aoE '[0-9a-f]{7}[+a-z0-9]* 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}' "${bin}" | head -1`),
  };
}

function chet(msg) { throw new Error(msg); }
function timApp() {
  /* R09: chọn binary qua `chonBinary` (một chủ với mọi người lái bản cài) — chỉ nhận SKY_APP_PATH. `app` về ĐƯỜNG THẬT
     (`/tmp` → `/private/tmp`) ngay trong `chonBinary`: LaunchServices ghi app theo đường nó được CHẠY, còn `open -a` giải
     symlink — chạy bằng `/tmp/…` rồi `open -a /tmp/…` là LS không nhận ra và DỰNG THÊM MỘT BẢN APP (đo 19/09 20:44: hai
     tiến trình retouch-engine, bản thừa nằm phía trước suốt gate bed). Chạy bằng đường thật thì hai bên cùng một chuỗi. */
  try {
    return chonBinary('chay-do-hieusuat', { bien: [], goiY: 'mũi đo này chỉ có nghĩa trên bản cài.' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

/* SỞ HỮU TIẾN TRÌNH (25/09): `soHuu`/`giet`/`donConSoHuu` ở `_nguoilai.mjs` — app và engine của lượt chạy trong nhóm
   tiến trình riêng, mọi đường ra giết đúng hai nhóm ấy. */
/** Engine — của repo (`kho`) hoặc ĐÓNG GÓI trong `.app` đang đo (`goi`, đúng lệnh `lib.rs` dùng: shim `.venv/bin/python`
 *  của bundle, cwd = thư mục engine của bundle). Cổng OS cấp, dây sinh tử qua `--parent-watch` + stdin. Nhật ký engine
 *  vào sân của lượt (`RETOUCH_LOG_DIR`) — không trộn vào thư mục log thật của Boss (gói hỗ trợ). */
function chayEngine(app) {
  const thuMuc = ENGINE_NGUON === 'goi' ? join(app, 'Contents', 'Resources', 'engine') : join(KHO, 'engine');
  const py = join(thuMuc, '.venv', 'bin', 'python');
  if (!existsSync(py)) chet(`không có ${py}`);
  mkdirSync(join(SAN, 'log-engine'), { recursive: true });
  const con = soHuu(spawn(py, ['-m', 'server.serve', '--bind', '127.0.0.1', '--port', '0', '--parent-watch'], {
    // RETOUCH_DO_BUOC=1 (CORE-01): `X-Retouch-Meta` khai ms TỪNG BƯỚC của mỗi khung — chỉ thước đo bật; không đổi pixel.
    cwd: thuMuc, env: { ...process.env, PYTHONUNBUFFERED: '1', RETOUCH_DO_BUOC: '1', RETOUCH_LOG_DIR: join(SAN, 'log-engine') }, stdio: ['pipe', 'pipe', 'pipe'], detached: true,
  }));
  con.nguon = { loai: ENGINE_NGUON, python: py };
  const url = new Promise((ok, loi) => {
    let dem = '';
    con.stdout.on('data', (d) => {
      dem += String(d);
      const m = /RETOUCH_SERVICE_READY (http:\/\/\S+)/.exec(dem);
      if (m) { con.nguon.dauDong = dem.split('\n').filter((l) => /build|retouch-engine/i.test(l)).slice(0, 2); ok(m[1]); }
    });
    con.stderr.on('data', (d) => process.stderr.write(String(d)));
    con.on('exit', (code) => loi(new Error(`engine thoát sớm (${code})`)));
    setTimeout(() => loi(new Error('engine không sẵn sàng sau 120 s')), 120_000).unref();
  });
  return { con, url };
}

async function main() {
  const { app, bin } = timApp();
  bn = inBienNhan('chay-do-hieusuat', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  mkdirSync(RA, { recursive: true });
  const raJson = join(SAN, `ket-qua-${CHE_DO}.json`);
  let engine = null;
  let fixture;
  if (CHE_DO === 'cut' && MOI_NOI) {
    // testsrc2 mang sẵn đồng hồ + số khung trong hình; hai file khác hẳn nhau về hình (testsrc2 ↔ smptehdbars) và
    // tiếng (330 ↔ 880 Hz) để mối cắt nghe/nhìn ra ngay. GOP 30 khung: seek không bị phạt oan bởi GOP dài.
    const dung = (ten, nguonHinh, hz) => {
      const dich = join(SAN, ten);
      const r = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `${nguonHinh}=s=1920x1080:r=30:d=30`, '-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=48000:duration=30`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac', '-b:a', '128k', '-shortest', dich], { encoding: 'utf8' });
      if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${ten}: ${r.stderr || r.error}`);
      return dich;
    };
    fixture = [{ nhanh: 'hieusuat', outputDir: join(SAN, 'ra'), r1: { a: dung('r1-a.mp4', 'testsrc2', 330), b: dung('r1-b.mp4', 'smptehdbars', 880) } }];
  } else if (CHE_DO === 'cut') {
    const duAn = readFileSync(join(BANG, 'baseline-cut-session.json'), 'utf8');
    // Bước H (nhạc nền vắt qua mối nối 4K): một sine 40 s — dự án mẫu không có dải nhạc nào vắt qua mối nối nguồn.
    const nhac = join(SAN, 'hs-nhac-40s.m4a');
    const rn = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=40', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', nhac], { encoding: 'utf8' });
    if (rn.status !== 0) chet(`ffmpeg hỏng khi dựng nhạc: ${rn.stderr || rn.error}`);
    fixture = [{ nhanh: 'hieusuat', duAn, outputDir: join(SAN, 'ra'), ...(process.argv.includes('--khongnhac') ? {} : { nhac }) }];
  } else {
    engine = chayEngine(app);
    const engineUrl = await engine.url;
    console.log(`▸ engine   ${engineUrl} · ${engine.con.nguon.loai} ${engine.con.nguon.python}`);
    try { engine.con.nguon.health = await (await fetch(`${engineUrl}/health`)).json(); } catch { /* chỉ để ghi danh tính */ }
    const phien = JSON.parse(readFileSync(PHIEN_FILE ?? join(BANG, 'baseline-retouch-session.json'), 'utf8'));
    // LUT của phiên Boss trỏ vào một volume DMG đã tháo — trỏ lại vào chính .app đang đo.
    for (const p of phien.photos) {
      const lut = p.params?.color?.lut_path;
      if (typeof lut === 'string' && lut.includes('/Contents/Resources/luts/')) {
        p.params.color.lut_path = join(app, 'Contents', 'Resources', 'luts', lut.split('/Contents/Resources/luts/')[1]);
      }
    }
    if (BAT_RESTORE) for (const p of phien.photos) p.params = { ...p.params, restore: { face_detail: 60, skin_detail: 40 } };
    if (PHIEN_BAN !== null) for (const p of phien.photos) p.params = { ...p.params, pipeline_version: PHIEN_BAN };
    if (NEP !== null) for (const p of phien.photos) p.params = { ...p.params, wrinkle: { ...(p.params?.wrinkle ?? {}), ...NEP } };
    const anhA = phien.photoId;
    const khac = phien.photos.filter((p) => p.path !== anhA).map((p) => p.path);
    const anhB = khac[0];
    /* `--tangdan`: ảnh A nạp ở công thức TRẮNG cùng bản; công thức Boss lưu thành ĐÍCH để trang chỉnh dần tới. */
    let dich;
    if (TANG_DAN) {
      const pA = phien.photos.find((p) => p.path === anhA);
      dich = pA.params;
      pA.params = { pipeline_version: pA.params?.pipeline_version ?? PHIEN_BAN };
    }
    fixture = [{ nhanh: 'rthieusuat', engineUrl, phien, anhB, ...(DAI ? { dai: true, anhC: khac[1] } : {}),
      ...(MA_TRAN ? { matran: true } : {}), ...(TANG_DAN ? { tangdan: true, dich } : {}),
      ...(ON_DINH ? { ondinh: true } : {}), ...(DONG_KEP ? { dongkep: true } : {}),
      ...(TUONG_TAC !== null ? { tuongTac: TUONG_TAC } : {}) }];
  }
  console.log(`▸ .app     ${app}\n▸ chế độ   ${CHE_DO} (${NHAN})`);
  /* NHỊP TIM (18/09): trang tự kiểm không có stdout — một lượt `het-gio` trước đây là mù hoàn toàn (lượt 00:06 treo 600 s
     trên bản cuối mà không ai biết ở bước nào). Trang bắn một dòng mỗi bước; LUÔN ghi vào file log cạnh kết quả. */
  const nhipTim = [];
  const tNhip0 = Date.now();
  let kichHoat = null;
  const mayNhip = createServer((req, res) => {
    nhipTim.push(`+${((Date.now() - tNhip0) / 1000).toFixed(1).padStart(6)} s  ${decodeURIComponent((req.url || '').split('?')[1] || '')}`);
    // Nhịp đầu tiên = trang đã chạy, cửa sổ đã có ⇒ đưa nó lên trước MỘT lần (xem `kichHoatCuaSo`).
    if (kichHoat === null) { try { kichHoat = kichHoatCuaSo(timApp().app); } catch (e) { kichHoat = `lỗi: ${String(e).slice(0, 80)}`; } nhipTim.push(`        kích hoạt cửa sổ: ${kichHoat}`); }
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
    res.end();
  });
  await new Promise((ok) => mayNhip.listen(0, '127.0.0.1', ok));
  fixture[0].nhipTim = `http://127.0.0.1:${mayNhip.address().port}/nhip`; // mọi chế độ (18/09): lượt Retouch 03:31 treo 410 s mà mù
  let con = null;
  // Đồng hồ lấy mẫu RSS phải được đóng trên MỌI đường ra: lượt `--restore` 17:47 (17/09) hỏng trước dòng
  // `dungBoNho()` ⇒ `setInterval` giữ Node sống 4 giờ 24 phút sau khi `main()` đã ném.
  let dungBoNho = null;
  const log = [];
  try {
    const env = {
      ...process.env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: `/index.html?kichban=${CHE_DO === 'cut' ? 'hieusuat' : 'rthieusuat'}`,
      SKY_SELFTEST_FIXTURE: JSON.stringify(CHE_DO !== 'cut' ? fixture : fixture.map((f) => ({ ...f, ...(PCM_AUDIO === null ? {} : { pcmAudio: PCM_AUDIO }), ...(GIU_TIENG === null ? {} : { giuTieng: GIU_TIENG }), ...(KHOI_DONG === null ? {} : { khoiDong: KHOI_DONG }), ...(DO_XAC_NHAN === null ? {} : { doXacNhan: DO_XAC_NHAN }), ...(CAO_DO_BO === null ? {} : { caoDoBo: CAO_DO_BO }), ...(GIU_TIENG_DAI ? { giuTiengDai: true } : {}), ...(AUDIO_PROOF ? { audioProof: true } : {}) }))), SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10),
    };
    const webkitTruoc = new Set(psBang().filter((x) => x.comm.includes('com.apple.WebKit')).map((x) => x.pid));
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    dungBoNho = theoDoiBoNho(con.pid, engine?.con.pid ?? null, webkitTruoc, DAI ? 1000 : 3000, DAI || MA_TRAN || TANG_DAN); // ma trận/tăng dần: giữ cả chuỗi RSS (sau 2.9 — RSS engine 14 GB cuối lượt: phẳng hay leo?)
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));
    const batDau = Date.now();
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null || con.signalCode !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    // stderr/stdout của app LUÔN được giữ lại cạnh kết quả — lượt 14:21 (17/09) hết giờ mà không ai biết vì sao.
    const HAU = MOI_NOI ? '-moinoi' : DAI ? '-dai' : MA_TRAN ? '-matran' : TANG_DAN ? '-tangdan' : '';
    writeFileSync(join(RA, `${CHE_DO}${HAU}-${NHAN}.log`), `${log.join('')}\n── nhịp tim của trang (${nhipTim.length} dòng) ──\n${nhipTim.join('\n')}\n`);
    const inNhip = () => console.error(`── nhịp tim của trang: ${nhipTim.length} dòng; 12 dòng cuối ──\n${nhipTim.slice(-12).join('\n')}`);
    const kq = docKetQua(raJson, `chay-do-hieusuat --${CHE_DO}`, (k) => k.buoc, () => {
      console.error(log.join(''));
      inNhip();
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    kq.boNho = dungBoNho();
    kq.kichHoatCuaSo = kichHoat;
    dungBoNho = null;
    kq.may = { ...thongTinMay(app, bin), restore: BAT_RESTORE, ...(CHE_DO === 'retouch' ? { phienBanDongDau: PHIEN_BAN, nepDongDau: NEP, tuongTac: TUONG_TAC, phien: PHIEN_FILE, engine: engine?.con.nguon ?? null } : {}) };
    if (kq.ok === false) { console.error(log.slice(-40).join('')); inNhip(); chet(`trang không nộp kết quả: ${kq.loi} — ${kq.ghiChu ?? ''}`); }
    const dich = join(RA, `${CHE_DO}${HAU}-${NHAN}.json`);
    writeFileSync(dich, JSON.stringify(kq, null, 2));
    inBang(kq);
    console.log(`▸ ghi      ${dich}`);
    if (kq.buoc?.loi) { console.error(`✗ kịch bản ném: ${String(kq.buoc.loi).split('\n')[0]}`); process.exitCode = 1; }
    if (CHECK && chamNganSach(kq, dich)) process.exitCode = 1;
  } finally {
    mayNhip.close();
    mayNhip.closeAllConnections?.();
    if (dungBoNho) { try { dungBoNho(); } catch { /* chỉ cần đồng hồ tắt */ } }
    if (con) giet(con);
    if (engine) { try { engine.con.stdin.end(); } catch { /* đã chết */ } giet(engine.con, 'SIGTERM'); }
    donConSoHuu();
    /* Hồ sơ tự kiểm theo pid của CHÍNH app lượt này (`…selftest.p<pid>`, tukiem.rs) — xoá đúng tên ấy, không quét. */
    if (con?.pid) rmSync(join(process.env.HOME ?? '', 'Library', 'Application Support', `com.actsone.retouchengine.selftest.p${con.pid}`), { recursive: true, force: true });
    rmSync(SAN, { recursive: true, force: true });
  }
}

function inBang(kq) {
  const b = kq.buoc ?? {};
  const dong = (ten, v) => console.log(`  ${ten.padEnd(22)} ${v}`);
  /** Khe khung max quy về mốc timeline (N72 sửa review 19/09) — `@lúc ms · đầu đọc (mốc gần nhất ±ms) · rAF chồng`. */
  const quyKhe = (k) => (k && k.moc ? ` @${k.luc} ms · ${k.ph} s (${k.moc}) · thẻ ${k.el} · rAF chồng ${k.rafChong}` : '');
  if (CHE_DO === 'cut' && b.R1) {
    console.log(`\n══ FAST CUT · MỐI NỐI (R1) — ${b.R1.fps} fps · ${JSON.stringify(b.R1.nguon)} · PCM ${JSON.stringify(b.R1.pcmAudio?.enabled ?? null)}`);
    for (const [k, v] of Object.entries(b.R1)) {
      if (!k.startsWith('X') || Array.isArray(v)) continue;
      dong(k, `${v.hopLe ? 'HỢP LỆ' : 'KHÔNG hợp lệ'} (sớm ${v.somMs} ms${v.dauLaLat ? ', khung LẬT VAI' : ''}; chỉ-rVFC: ${v.theoRvfc ? `${v.theoRvfc.hopLe ? 'hợp lệ' : 'KHÔNG'} bỏ ${v.theoRvfc.boKhung}` : '—'}) · giữ khung đầu ${v.giuDauMs} ms · khe ${v.kheMs} ms · lệch điểm vào ${v.lechVaoMs} ms (bỏ ${v.boKhung} khung) · khung ẩn đã tiến ${v.khungAn} (tới ${v.mtAnMax}) · đổi thẻ ${v.doiThe} · store trễ ${v.treStoreSoVoiKhungRaMs} ms · khoảng khung max QUANH MỐC ${v.khoangKhungMaxQuanhMoc} (cả lượt ${v.khoangKhungMax} @${v.khoangKhungMaxLuc} ms) p95 ${v.khoangKhungP95} · rAF max ${v.kheRafMax} · lệnh ≥ 8 ms ${JSON.stringify(v.tg ?? {})}${v.sauMoc ? ` · SAU MỐC hở tệ nhất ${v.sauMoc.hoMaxMs} ms, sai quỹ đạo đã lắng ${v.sauMoc.saiLangMs} ms (${v.sauMoc.soKhung.join('/')} khung)` : ''}`);
    }
    if (b.R1.X2lapTiengCam) dong('X2 lặp tiếng/câm', JSON.stringify(b.R1.X2lapTiengCam));
    dong('dừng giữa chừng', JSON.stringify(b.R1.dungGiuaChung));
    dong('seek nhỏ sau hoán đổi', JSON.stringify(b.R1.seekNhoSauHoanDoi));
    if (b.giuTiengDai) dong('giữ tiếng phát dài', JSON.stringify(b.giuTiengDai));
    if (b.audioArtifacts) dong('xuất tiếng + sóng', `${b.audioArtifacts.dat ? 'ĐẠT' : '✗ KHÔNG ĐẠT'} ${JSON.stringify(b.audioArtifacts)}`);
  } else if (CHE_DO === 'cut') {
    console.log(`\n══ FAST CUT — ${JSON.stringify(b.moiTruong ?? {}).slice(0, 300)}`);
    dong('nạp project', JSON.stringify(b.nap));
    for (const k of ['A_tuaDoiChung', 'B_tuaBroll', 'C_tuaMoiNoi', 'B2_tuaBrollCoLop', 'C2_tuaMoiNoiCoLop']) {
      const t = b[k]; if (!t) continue;
      dong(k, `khung khi kéo ${t.khungKhiKeo} (${t.khungMoiGiayKhiKeo}/s, khoảng tv ${t.khoangKhungTrungVi} p95 ${t.khoangKhungP95} ms) · chốt sau ${t.doTreChotMs} ms · khe rAF max ${t.kheMax} (>50: ${t.khe50}) · longtask ${JSON.stringify(t.longTask)} · gán ct active ${t.dem.ganCtActive} (thrash ${t.dem.ganCtActiveKhiSeeking}) · store ${t.dem.storeCurrentTime} · tex ${t.dem.texVideo}`);
    }
    for (const k of ['E1_phat', 'E2_phatCoLop', 'G_phatDoiChung']) {
      const t = b[k]; if (!t) continue;
      dong(k, `trình ${t.khungTrinh} khung mới (${t.fpsTrinh} fps, cb dư ${t.callbackDu}, ${t.soThe} thẻ, đang phát ${t.theDangPhat}) · khoảng tv ${t.khoangKhungTrungVi} p95 ${t.khoangKhungP95} max ${t.khoangKhungMax} ms${quyKhe(t.kheMaxTai)} · khe rAF max ${t.kheMax} (>50: ${t.khe50}) · longtask ${JSON.stringify(t.longTask)} · mỗi giây ${JSON.stringify(t.moiGiay)} · tex ${t.texVideoMsTrungBinh} ms/lần`);
      if (t.kheLon) dong(`  ${k} khe ≥80`, `${t.soKheLon} khe: ${t.kheLon.map((x) => `${x.ms}ms ${x.moc} rAF ${x.rafChong}`).join(' · ') || '—'}`);
    }
    if (b.H_tienDo) dong('H (chặng)', b.H_tienDo.join(' → '));
    if (b.H_phatCoNhac) {
      const h = b.H_phatCoNhac;
      dong('H_phatCoNhac', h.loi ? `✗ ${h.loi}` : `nhạc nền vắt qua mối nối ${h.moiNoi}: bed bị NGẮT ${h.bedSoLanNgat} lần ${JSON.stringify(h.bedNgat)} · lệch bed↔thước max ${h.bedLechMaxS} s (tv ${h.bedLechTrungViS}) · khoảng khung max ${h.khoangKhungMax}${quyKhe(h.kheMaxTai)} p95 ${h.khoangKhungP95} ms`);
      if (h.kheLon) dong('  H khe ≥80', `${h.soKheLon} khe: ${h.kheLon.map((x) => `${x.ms}ms ${x.moc} rAF ${x.rafChong}`).join(' · ') || '—'}`);
      if (h.khungDauVao) dong('  H khung đầu clip vào', `giây nguồn ${h.khungDauVao.mt}, điểm vào ${h.khungDauVao.diemVao} ⇒ bỏ đầu ${h.khungDauVao.boDau} s (thẻ ${h.khungDauVao.el}, @${h.khungDauVao.luc} ms, khe trước nó ${h.khungDauVao.kheTruocMs} ms)`);
      if (h.bedLechMaxTai) dong('  H lệch (có dấu)', `max ${h.bedLechMaxTai.coDau} s ở ${h.bedLechMaxTai.ph} (${h.bedLechMaxTai.moc}) · bậc: ${(h.bedBac ?? []).map((x) => `${x.moc} ${x.truoc}→${x.sau} (${x.buoc})`).join(' · ')}`);
    }
    if (b.D_keoNumLop) dong('D_keoNumLop', `khung trình ${b.D_keoNumLop.khungTrinh} · khe rAF max ${b.D_keoNumLop.kheMax} (>50: ${b.D_keoNumLop.khe50}) · tex ${b.D_keoNumLop.dem.texVideo} · store ${b.D_keoNumLop.dem.storeCurrentTime}`);
    for (const [i, q] of (b.F_quayLai ?? []).entries()) dong(`F_quayLai #${i + 1}`, JSON.stringify(q));
  } else if (b.matran || b.tangdan) {
    const tom = (r) => (r?.biBop ? `⊘ KHÔNG ĐO ĐƯỢC — cửa sổ bị bóp nhịp ${JSON.stringify(r.boBop)}` : r ? `nhập ${r.nguonNhap} · điều khiển p95 ${r.dieuKhien?.p95 ?? '—'} max ${r.dieuKhien?.max ?? '—'} · khung đầu ${r.khungDauMs ?? '—'} · trễ khung p50/p95/max ${r.treKhung?.p50 ?? '—'}/${r.treKhung?.p95 ?? '—'}/${r.treKhung?.max ?? '—'} (${r.soKhung} khung ${JSON.stringify(r.tang)}) · lủng max ${r.lungMaxMs} · chốt ${r.chot?.khungCuoiMs ?? '—'} ms đúng=${r.chot?.dung} trùng giá trị=${r.chot?.cuoiDungGiaTri} · rAF max ${r.khe?.kheMax} · trễ luồng max ${r.khe?.treLuongMax} · engine p50/p95 ${r.engine?.p50}/${r.engine?.p95} · ${JSON.stringify(r.hangDoi)}` : '—');
    console.log(`\n══ RETOUCH · ${b.matran ? 'MA TRẬN' : 'TĂNG DẦN'} — nạp ${JSON.stringify(b.nap ?? {})}`);
    const nhomIn = (ten, m) => { for (const [k, v] of Object.entries(m ?? {})) { if (v?.lanh || v?.am) { dong(`${ten} ${k} LẠNH`, tom(v.lanh)); dong(`${ten} ${k} ẤM`, tom(v.am)); } } };
    if (b.matran) {
      nhomIn('M1', b.matran.M1_nenTrang); nhomIn('M2', b.matran.M2_nenGiu);
      const m4 = b.matran.M4_doiAnh ?? {};
      dong('M4 sang B', JSON.stringify(m4.sangB)); dong('M4 về A', JSON.stringify(m4.veA)); dong('M4 kéo lại', tom(m4.keoLai));
      for (const x of m4.lichSu ?? []) dong(`M4 ${x.ve}`, JSON.stringify(x));
      if (b.matran.A18) dong('A18 dòng kẹp · gợi ý', `${b.matran.A18.dung ? '✓' : '✗'} ${JSON.stringify({ kepDai: b.matran.A18.kepDai, goiY: b.matran.A18.goiY })}`);
      if (b.matran.A11) {
        const a = b.matran.A11;
        dong('A11 rảnh ổn định', `${a.dung ? '✓' : '✗'} hiện ${a.anhHien} · rảnh ${a.ranhGiay} s · ${JSON.stringify(a.kiem)} · đuổi ${JSON.stringify(a.onDinh?.phienDuoi ?? null)} · ${a.onDinh?.truocMB} → ${a.onDinh?.bytesMB} MB (trần ${a.onDinh?.tranMB}, vượt ${a.onDinh?.vuotDoAnhDangMo}) · footprint ${a.truoc?.footprintMB} → ${a.sau?.footprintMB} MB`);
        dong('A11 quay lại ảnh bị đuổi', JSON.stringify(a.ve));
      }
    } else {
      const t = b.tangdan;
      dong('tăng dần', `${t.soLa} lá · trùng đích ${t.trungDich} · lịch sử ${t.lichSu}`);
      nhomIn('mẫu', t.mau);
      dong('chỉnh (khung ms)', (t.chinh ?? []).map((c) => `${c.i}:${c.khungMs}/${c.chotMs}`).join(' '));
    }
    dong('chốt hết hạn', String(b.chotHetHan ?? 0));
  } else if (b.dai) {
    const d = b.dai;
    console.log(`\n══ RETOUCH · KỊCH BẢN DÀI — ${d.soSua} thao tác trên ${JSON.stringify(d.anh)} · nạp ${JSON.stringify(b.nap ?? {})}`);
    for (const [k, v] of Object.entries(d.tomTat ?? {})) dong(k, JSON.stringify(v));
    for (const q of d.quayLai ?? []) dong(`→ ${q.sang}`, `giữ khung cũ ${q.giuKhungCu} · khung mới ${q.khungMoiMs} ms · chốt ${q.chotMs} ms`);
    const MB = (x) => (typeof x === 'number' ? `${Math.round(x / 1048576)} MB` : '—');
    for (const c of d.chang ?? []) {
      const rss = (kq.boNho?.chuoi ?? []).reduce((gan, m) => (Math.abs(m.t - c.luc) < Math.abs((gan?.t ?? 0) - c.luc) ? m : gan), null);
      dong(`chặng «${c.ten}»`, `sau ${c.soSua} thao tác · engine sổ ${MB(c.engine?.bytesHeld)} (${c.engine?.sessions} phiên, LaMa ${MB(c.engine?.lamaBytes)}, memo ${MB(c.engine?.omemoBytes)}) · RSS engine ${rss?.engine ?? '—'} MB · WebContent ${rss?.webContent ?? '—'} MB · GPU ${rss?.gpu ?? '—'} MB · sổ app ${JSON.stringify(c.app)}`);
    }
    dong('chốt hết hạn', String(b.chotHetHan ?? 0));
    if (kq.boNho?.chuoi) kq.boNho = { ...kq.boNho, chuoi: `(${kq.boNho.chuoi.length} mẫu — xem file JSON)` };
  } else {
    console.log(`\n══ RETOUCH — nạp ${JSON.stringify(b.nap ?? {})}`);
    for (const k of ['K1_mau', 'K2_da', 'K3_bopMat', 'K4_mauLan2', 'K5_mauNhe']) {
      const t = b[k]; if (!t) continue;
      /* CORE-01b (19/09, soát Codex mục C): tốc độ vẽ khi kéo in `khungMoiGiayThuc` (chia cho thời gian kéo THẬT);
         `khungMoiGiayKhiKeo` chia cho 2 s DANH NGHĨA nên đội ~40 % — không bao giờ in nó như một tốc độ vẽ. Chốt thật
         là `veCuoiSauBuongMs` (lệnh vẽ CUỐI sau buông); `doTreChotMs` là mốc bộ đợi lặng thấy khung cuối. */
      dong(k, `${t.duong}: khung khi kéo ${t.khungKhiKeo} trong ${t.giayThuc} s thật (${t.khungMoiGiayThuc}/s thật, khoảng tv ${t.khoangKhungTrungViMs} ms) · khung đầu ${t.doTreKhungDauMs} ms · khung chốt ${t.doTreKhungChotMs ?? '—'} ms · CHỐT THẬT (vẽ cuối sau buông) ${t.veCuoiSauBuongMs ?? '—'} ms · bộ đợi lặng ${t.doTreChotMs} ms (+${t.khungSauBuong} khung) · engine tv ${t.engineMsTrungVi} ms ${JSON.stringify(t.engineMs)} · dispatch ${t.soDispatch} · khe rAF max ${t.kheMax} (>50: ${t.khe50})`);
      // CORE-01: sổ request sau buông — khung chốt / lượt chờ / lượt hỏi (rỗng = `khongDoi`) / khung ghép, kèm ms từng bước.
      for (const r of t.request ?? []) {
        if (r.loai === 'cho') console.log(`      +${String(r.diMs).padStart(5)} → ${String(r.veMs).padStart(5)} ms  /lama-wait`);
        else console.log(`      +${String(r.diMs).padStart(5)} → ${String(r.veMs).padStart(5)} ms  /preview ${r.lamaPoll ? 'HỎI' : r.khongDem ? 'PHỤ' : r.chot ? 'CHỐT' : 'kéo'} · engine ${r.engineMs} ms · treo ${r.lamaPending} · rỗng ${r.khongDoi} · trúng ô ${r.cacheHit}${r.buoc ? ` · bước ${JSON.stringify(r.buoc)}` : ''}`);
      }
    }
    if (b.chotHetHan) dong('chốt HẾT HẠN', `${b.chotHetHan} lượt — con số chốt của các lượt ấy không đáng tin`);
    /* Nhãn ĐÚNG nghĩa (soát Codex mục C): `tBHienMs` = thời gian HIỆN ảnh B; quay lại A là `tAKhungMoiMs` (khung
       đầu của A) và `tAChotMs` (A chốt) — `tBHienMs` không phải «thời gian quay lại A». */
    if (b.ABA) dong('A→B→A', `hiện B ${b.ABA.tBHienMs} ms · quay lại A: khung đầu ${b.ABA.tAKhungMoiMs} ms, chốt ${b.ABA.tAChotMs ?? '—'} ms · ${JSON.stringify(b.ABA)}`);
  }
  if (b.loiCuaSo?.length) dong('lỗi cửa sổ', JSON.stringify(b.loiCuaSo));
  if (kq.boNho) dong('bộ nhớ (MB RSS)', JSON.stringify(kq.boNho));
  if (kq.may) dong('máy · bản', JSON.stringify(kq.may));
  console.log(`  (${kq.giay} s)${nhanNguoiChay(bn)}`);
}

main().catch((e) => { console.error(`✗ ${e.message}`); process.exitCode = 1; });
