/**
 * NGƯỜI LÁI PHẢI NÓI THẬT NÓ ĐÃ LÁI CÁI GÌ (R09, 24/09).
 *
 * Bằng chứng bản 2.6 ghi `veanh`/`doinguon` «xanh trên bản cài» trong lúc hai người lái ấy chạy binary debug +
 * vite 5174 dù `SKY_APP_PATH` đã đặt; lượt `phat` đầu đọc 67 mốc/29 s trong cửa sổ không được kích hoạt và phán
 * ✗; `thumb` đọc `parseFloat('100%')` thành 100 px. Ba lỗi, một khuôn: người lái trả ✓/✗ cho một thứ nó KHÔNG
 * đo. File này là MỘT chủ cho các câu trả lời «không phải ✓ cũng không phải ✗»:
 *
 *   · `nguoiLaiTrangDev` — người lái có trang đo CHỈ vite dev phục vụ (`scripts/tukiem/do-*.html`; `vite build`
 *     chỉ đóng gói `index.html`, nên bản cài không có trang ấy). Có `SKY_APP_PATH`, hay binary nằm trong một
 *     `.app`, ⇒ in `⊘ KHÔNG PHẢI BẢN CÀI —` và thoát `MA_KHONG_PHAI_BAN_CAI` TRƯỚC khi dựng gì. Không bao giờ
 *     lặng lẽ chạy bản dev thay cho bản cài được hỏi.
 *   · `inBienNhan` — biên nhận một dòng: loại người chạy + danh tính binary/bản dựng (đường, cỡ, giờ sửa,
 *     sha256, phiên bản `.app` hay HEAD nguồn). Người đọc log biết số đo là của CÁI GÌ.
 *   · `kiemNhipMau` — mốc lấy mẫu có đủ dày không, rAF có nhịp không, trang có bị ẩn không. Không đủ ⇒
 *     «không đo được» (`KhongDoDuoc`, `MA_KHONG_DO_DUOC`), không bao giờ ✗.
 *   · `kiemODoc` — đối chứng thước của `thumb`: ô ảnh nguồn DỌC 9:16 phải đo ra ≈ 0,5625.
 *   · `kiemXenO` — `thumb`: khung nguồn có bị XÉN/GIÃN không, đọc từ `objectFit` + cỡ ảnh thật + tỉ lệ hộp.
 *   · `phanChuTieng` — ⑦ của `keotay`: ai THẬT SỰ cầm tiếng gốc ở mỗi mẫu (thẻ `<video>` hay PCM).
 *   · `khamNghiem` — app chết/không nộp kết quả: mã + tín hiệu + thời gian sống + crash report + `log show` theo pid.
 *   · `donHoSoCu` — hồ sơ tự kiểm PID cũ: xoá khi chứng minh được CHỦ + NGHỈ, còn lại liệt kê (hồ sơ của con mình: `soHuu`).
 *
 * Các hàm phán là hàm THUẦN để `check:tukiem` chạy chúng trên dữ liệu dựng tay (kể cả số đo hỏng thật của 2.6)
 * mà không dựng app nào.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Mã thoát riêng: khác 0 (không chuỗi `&&` nào đọc được thành xanh), khác 1 (✗) và 2 (người lái ném). */
export const MA_KHONG_DO_DUOC = 3;
export const MA_KHONG_PHAI_BAN_CAI = 4;
export const DAU_KHONG_DO_DUOC = '⊘ KHÔNG ĐO ĐƯỢC —';
export const DAU_KHONG_PHAI_BAN_CAI = '⊘ KHÔNG PHẢI BẢN CÀI —';

/** Số đo không đủ điều kiện để phán — người lái bắt nó, in `DAU_KHONG_DO_DUOC`, thoát `MA_KHONG_DO_DUOC`. */
export class KhongDoDuoc extends Error {
  constructor(nhan, lyDo) {
    super(`${DAU_KHONG_DO_DUOC} ${nhan}: ${lyDo}`);
    this.name = 'KhongDoDuoc';
  }
}

/** `…/X.app` chứa binary này, hay `null`. */
export function appCuaBinary(bin) {
  const i = bin.indexOf('.app/Contents/MacOS/');
  return i < 0 ? null : bin.slice(0, i + 4);
}

function khoaPlist(xml, khoa) {
  const m = new RegExp(`<key>${khoa}</key>\\s*<string>([^<]*)</string>`).exec(xml);
  return m ? m[1] : null;
}

/** HEAD của kho nguồn + dấu bẩn — danh tính của một binary DEV (bản cài mang phiên bản của nó). */
function headNguon() {
  const git = existsSync('/Applications/Xcode.app/Contents/Developer/usr/bin/git')
    ? '/Applications/Xcode.app/Contents/Developer/usr/bin/git' : 'git';
  const h = spawnSync(git, ['-C', APP_DIR, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', timeout: 5000 });
  if (h.status !== 0) return '?';
  const b = spawnSync(git, ['-C', APP_DIR, 'status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8', timeout: 10_000 });
  return `${h.stdout.trim()}${b.status === 0 && b.stdout.trim() ? '+bẩn' : ''}`;
}

/** Danh tính một binary: đường, cỡ, giờ sửa, sha256 (12 ký tự đầu), và phiên bản `.app` khi có. */
export function danhTinhBinary(bin) {
  const st = statSync(bin);
  const sha = createHash('sha256').update(readFileSync(bin)).digest('hex').slice(0, 12);
  const app = appCuaBinary(bin);
  let banCai = null;
  if (app) {
    const plist = join(app, 'Contents/Info.plist');
    const xml = existsSync(plist) ? readFileSync(plist, 'utf8') : '';
    banCai = {
      app,
      id: khoaPlist(xml, 'CFBundleIdentifier'),
      phienBan: khoaPlist(xml, 'CFBundleShortVersionString'),
      build: khoaPlist(xml, 'CFBundleVersion'),
    };
  }
  return { bin, byte: st.size, sua: st.mtime.toISOString(), sha256: sha, banCai, nguon: banCai ? null : headNguon() };
}

/** Nhãn loại người chạy — một từ vựng cho mọi người lái. */
export const LOAI_NGUOI_CHAY = {
  'ban-cai': 'BẢN CÀI (.app)',
  'binary-dev': 'DEV (binary ngoài .app — webview nạp trang từ dev server, không phải bằng chứng bản cài)',
  'dev-vite': 'DEV (binary debug + trang đo vite 5174 — không phải bằng chứng bản cài)',
};

/** In MỘT dòng biên nhận và trả lại nó (người lái nối nhãn vào dòng tổng kết). `ghiChu` nối sau nhãn người chạy. */
export function inBienNhan(gate, loai, bin, ghiChu = '') {
  const d = danhTinhBinary(bin);
  const phan = [
    `runner=${loai}`,
    `binary=${d.bin}`,
    `${(d.byte / 1048576).toFixed(1)} MB`,
    `sửa ${d.sua}`,
    `sha256 ${d.sha256}`,
    d.banCai ? `app ${d.banCai.id ?? '?'} ${d.banCai.phienBan ?? '?'} (build ${d.banCai.build ?? '?'})` : `nguồn HEAD ${d.nguon}`,
  ];
  console.log(`▸ biên nhận ${gate} · ${phan.join(' · ')}`);
  console.log(`▸ người chạy ${LOAI_NGUOI_CHAY[loai] ?? loai}${ghiChu ? ` — ${ghiChu}` : ''}`);
  return { gate, loai, ...d };
}

/** Đuôi dòng tổng kết: số đo DEV không được đọc thành số đo bản cài. */
export function nhanNguoiChay(bn) {
  return bn.loai === 'ban-cai' ? ` · bản cài ${bn.banCai?.phienBan ?? '?'} (build ${bn.banCai?.build ?? '?'})` : ` · ${LOAI_NGUOI_CHAY[bn.loai] ?? bn.loai}`;
}

/**
 * Người lái có trang đo CHỈ vite dev phục vụ. Gọi ở ĐẦU người lái, trước `chanManHinhKhoa` và trước mọi
 * `spawn`/`fetch`. Có `SKY_APP_PATH` — hay binary được chọn nằm trong một `.app` (binary release nạp `dist/`,
 * không có trang này) — ⇒ in `⊘ KHÔNG PHẢI BẢN CÀI —` + biên nhận của binary được hỏi, thoát
 * `MA_KHONG_PHAI_BAN_CAI`. Không thì trả ĐƯỜNG binary dev (có thể chưa có trên đĩa — người lái hỏi `existsSync`
 * trong `main` như cũ, rồi gọi `inBienNhan(gate, 'dev-vite', bin)`).
 *
 * @param {string} gate  tên gate/bàn đo để in
 * @param {{ trang: string, bien?: string[] }} o  `trang` = đường trang đo dev; `bien` = biến môi trường chọn
 *        binary riêng của người lái, theo thứ tự ưu tiên (mặc định: binary debug của kho).
 * @returns {string} đường binary dev
 */
export function nguoiLaiTrangDev(gate, { trang, bien = [] }) {
  const lyDo = `trang đo \`${trang}\` chỉ vite dev phục vụ — \`vite build\` không đóng gói nó, nên bản cài KHÔNG có trang này. `
    + 'Kết quả này không phải ✓ cũng không phải ✗ của bản cài; muốn số DEV thì bỏ SKY_APP_PATH, chạy `npm run desktop` rồi chạy lại.';
  const hoiApp = process.env.SKY_APP_PATH;
  if (hoiApp) {
    const bin = join(hoiApp, 'Contents/MacOS/retouch-engine');
    console.log(`${DAU_KHONG_PHAI_BAN_CAI} ${gate}: SKY_APP_PATH=${hoiApp} — ${lyDo}`);
    if (existsSync(bin)) inBienNhan(gate, 'ban-cai', bin, 'ĐƯỢC HỎI nhưng KHÔNG chạy');
    else console.log(`▸ biên nhận ${gate} · runner=ban-cai · binary=${bin} (KHÔNG có trên đĩa)`);
    process.exit(MA_KHONG_PHAI_BAN_CAI);
  }
  const ten = bien.find((b) => process.env[b]);
  const bin = resolve(ten ? process.env[ten] : join(APP_DIR, 'src-tauri/target/debug/retouch-engine'));
  if (appCuaBinary(bin)) {
    console.log(`${DAU_KHONG_PHAI_BAN_CAI} ${gate}: ${ten}=${bin} là binary của một .app — ${lyDo}`);
    if (existsSync(bin)) inBienNhan(gate, 'ban-cai', bin, 'ĐƯỢC HỎI nhưng KHÔNG chạy');
    process.exit(MA_KHONG_PHAI_BAN_CAI);
  }
  return bin;
}

/**
 * Người lái chạy trang TRONG BẢN DỰNG (`/index.html?kichban=…`). `SKY_APP_PATH` THẮNG mọi biến binary riêng: đặt nó là
 * hỏi «bản cài này», và người lái phải chạy ĐÚNG binary của nó (R09) — trước đây `SKY_*_BIN` còn sót trong môi trường
 * lặng lẽ thắng. Không có `SKY_APP_PATH` thì biến riêng đầu tiên có giá trị (bản dev). Ném khi thiếu cả hai.
 *
 * @returns {{ bin: string, app: string | null, loai: 'ban-cai' | 'binary-dev' }}
 */
export function chonBinary(gate, { bien = [], goiY = '' } = {}) {
  const hoiApp = process.env.SKY_APP_PATH;
  if (hoiApp) {
    const bo = bien.filter((b) => process.env[b]);
    if (bo.length) console.log(`▸ ${gate}: SKY_APP_PATH được đặt ⇒ bỏ qua ${bo.join(', ')} (chạy ĐÚNG binary của bản cài được hỏi)`);
    if (!existsSync(hoiApp)) throw new Error(`không thấy .app tại ${hoiApp}`);
    /* ĐƯỜNG THẬT: LaunchServices giải `/tmp` → `/private/tmp`; kích hoạt cửa sổ và `open -a` phải dùng đường thật, không
       thì phép kích hoạt trượt và `open -a` đường `/tmp` từng đẻ thêm một bản app (người lái `bed` đã đo 19/09). */
    const app = realpathSync(hoiApp);
    const bin = join(app, 'Contents/MacOS/retouch-engine');
    if (!existsSync(bin)) throw new Error(`không thấy binary ${bin}`);
    return { bin, app, loai: 'ban-cai' };
  }
  const ten = bien.find((b) => process.env[b]);
  if (!ten) throw new Error(`thiếu SKY_APP_PATH${bien.length ? ` hoặc ${bien.join('/')}` : ''} — ${gate}.${goiY ? `\n  ${goiY}` : ''}`);
  const bin = resolve(process.env[ten]);
  if (!existsSync(bin)) throw new Error(`${ten} trỏ vào chỗ không có: ${bin}`);
  const app = appCuaBinary(bin);
  return { bin, app, loai: app ? 'ban-cai' : 'binary-dev' };
}

/**
 * Mốc lấy mẫu của MỘT pha có đủ để phán không. `moc[i].t` = ms kể từ đầu pha; `moc[i].raf` = số nhịp rAF
 * tích luỹ (trang đếm); `moc[i].an` = trang đang ẩn (`visibilityState === 'hidden'`).
 *
 * Ba điều kiện, mỗi cái là một cách trang bị bóp mà bàn đo đọc nhầm thành «app chậm»: mốc thưa (bộ hẹn giờ
 * bị hệ điều hành ghìm khi cửa sổ không được kích hoạt — lượt 2.6: 67 mốc/29 s trong khi hẹn 100 ms/mốc),
 * rAF đứng (webview bị che/ẩn không vẽ), và trang ẩn. Ngưỡng mặc định: ≥ 7 mốc/s cho nhịp hẹn 10 mốc/s,
 * ≥ 20 nhịp rAF/s (màn 60 Hz cho ~60; cửa sổ bị ghìm cho 0–1), không mốc nào ẩn.
 *
 * @returns {{ du: boolean, lyDo: string, mocMoiGiay: number, rafMoiGiay: number | null, soAn: number, giay: number }}
 */
export function kiemNhipMau(moc, { mocMoiGiay = 7, rafMoiGiay = 20 } = {}) {
  const ds = Array.isArray(moc) ? moc : [];
  if (ds.length < 2) return { du: false, lyDo: `chỉ ${ds.length} mốc`, mocMoiGiay: 0, rafMoiGiay: null, soAn: 0, giay: 0 };
  const giay = (ds[ds.length - 1].t - ds[0].t) / 1000;
  const mMoiGiay = giay > 0 ? (ds.length - 1) / giay : 0;
  const coRaf = ds.every((m) => typeof m.raf === 'number');
  const rMoiGiay = coRaf && giay > 0 ? (ds[ds.length - 1].raf - ds[0].raf) / giay : null;
  const soAn = ds.filter((m) => m.an === true).length;
  const loi = [];
  if (mMoiGiay < mocMoiGiay) loi.push(`mốc thưa ${mMoiGiay.toFixed(1)}/s < ${mocMoiGiay}/s`);
  if (rMoiGiay === null) loi.push('trang không ghi nhịp rAF');
  else if (rMoiGiay < rafMoiGiay) loi.push(`rAF ${rMoiGiay.toFixed(1)}/s < ${rafMoiGiay}/s`);
  if (soAn > 0) loi.push(`${soAn} mốc lúc trang ẨN`);
  return { du: loi.length === 0, lyDo: loi.join(' · ') || 'đủ', mocMoiGiay: mMoiGiay, rafMoiGiay: rMoiGiay, soAn, giay };
}

/**
 * Đối chứng thước của `thumb`: mọi ô ảnh của nguồn DỌC (tỉ lệ nguồn < 1) phải đo ra tỉ lệ ≈ tỉ lệ nguồn
 * (9:16 ⇒ 0,5625) trong ±`dung`. Thước đọc chữ CSS (`parseFloat('100%')`) cho 1,0 ở mọi ô ⇒ đỏ — đúng thứ phép
 * này phải bắt. Không có ô dọc nào ⇒ đỏ: không có đối chứng thì phép hình học còn lại không chứng minh gì.
 */
export function kiemODoc(dsO, { dung = 0.03 } = {}) {
  const doc = (Array.isArray(dsO) ? dsO : []).filter((r) => r.tiLeNguon > 0 && r.tiLeNguon < 1);
  if (doc.length === 0) return { ok: false, lyDo: 'không có ô ảnh nguồn dọc nào để đối chứng', doc: 0, lech: [] };
  const lech = doc.filter((r) => !(Math.abs(r.tiLeO - r.tiLeNguon) <= dung));
  return {
    ok: lech.length === 0,
    lyDo: lech.length ? `ô dọc đo lệch: ${lech.map((r) => `${r.tiLeO}/${r.tiLeNguon}`).join(', ')}` : 'đủ',
    doc: doc.length,
    lech,
  };
}

/**
 * `thumb` — KHUNG NGUỒN CÓ BỊ XÉN KHÔNG, đọc từ ĐIỂM ẢNH ĐANG BÀY (25/09). Tỉ lệ hộp (`tiLeO`) một mình không trả lời:
 * hộp đúng tỉ lệ mà ảnh `cover` một khung khác tỉ lệ vẫn xén. Mỗi ô: phần khung hiện ra theo `objectFit` — `contain`/
 * `scale-down` ⇒ trọn khung; `cover` ⇒ min(hộp/ảnh, ảnh/hộp); `fill` ⇒ trọn khung nhưng GIÃN |hộp/ảnh − 1|; khác ⇒ không
 * phán được (đỏ). Cộng một vế: ảnh chụp phải cùng tỉ lệ NGUỒN (`naturalW/H` so `tiLeNguon`, ±`dung`) — contain một tấm
 * chụp méo vẫn là hình méo. Ô chưa giải mã (`naturalW` 0) bỏ qua; không ô nào đo được ⇒ đỏ.
 * Số 2.7 thật (`check:tukiem` (e)): ô 16:9 hộp 99×62 cover ⇒ hiện 0,90 khung; ô 9:16 hộp 25×62 cover ⇒ 0,72.
 */
export function kiemXenO(dsO, { dung = 0.02 } = {}) {
  const ds = (Array.isArray(dsO) ? dsO : []).filter((r) => r.naturalW > 0 && r.naturalH > 0 && r.tiLeO > 0);
  if (ds.length === 0) return { ok: false, lyDo: 'không ô nào đã giải mã để phán', soO: 0, hong: [] };
  const hong = [];
  for (const r of ds) {
    const tiLeAnh = r.naturalW / r.naturalH;
    const fit = String(r.objectFit || '');
    let hien = null;
    let gian = 0;
    if (fit === 'contain' || fit === 'scale-down') hien = 1;
    else if (fit === 'cover') hien = Math.min(r.tiLeO / tiLeAnh, tiLeAnh / r.tiLeO);
    else if (fit === 'fill') { hien = 1; gian = Math.abs(r.tiLeO / tiLeAnh - 1); }
    const meoNguon = r.tiLeNguon > 0 ? Math.abs(tiLeAnh / r.tiLeNguon - 1) : null;
    const lyDo = [];
    if (hien === null) lyDo.push(`object-fit «${fit}» không phán được`);
    else if (hien < 1 - dung) lyDo.push(`xén — hiện ${hien.toFixed(3)} khung (${fit})`);
    if (gian > dung) lyDo.push(`giãn ${(gian * 100).toFixed(1)} %`);
    if (meoNguon === null) lyDo.push('thiếu tỉ lệ nguồn');
    else if (meoNguon > dung) lyDo.push(`ảnh chụp ${tiLeAnh.toFixed(3)} lệch nguồn ${r.tiLeNguon}`);
    if (lyDo.length) hong.push({ ten: r.ten, giay: r.giay, lyDo: lyDo.join(' · ') });
  }
  return {
    ok: hong.length === 0,
    lyDo: hong.length ? hong.slice(0, 4).map((h) => `${h.ten}@${h.giay}: ${h.lyDo}`).join(' | ') : 'đủ',
    soO: ds.length,
    hong,
  };
}

/**
 * ⑦ của `keotay` — AI cầm tiếng GỐC ở mỗi mẫu. Hai chủ có thể có: thẻ `<video>` (không câm) và đường PCM
 * (`pcmOwns`: WebAudio có giọng đang lên lịch). Thẻ câm KHÔNG phải lỗi khi PCM cầm tiếng.
 *   · pha trên clip ĐÃ TÁCH tiếng: KHÔNG chủ nào (tiếng gốc lọt ra = lỗi);
 *   · pha trên clip CHƯA tách: ĐÚNG MỘT chủ — không chủ nào = THIẾU tiếng, hai chủ = ĐÔI tiếng.
 * Mẫu thiếu trường `pcmOwns` ⇒ không phán được (trang không ghi chủ tiếng).
 *
 * @param {Array<{ten: string, mau?: Array<{videoMuted: boolean|null, pcmOwns?: boolean|null}>}>} daTach
 * @param {Array<{ten: string, mau?: Array<{videoMuted: boolean|null, pcmOwns?: boolean|null}>}>} chuaTach
 */
export function phanChuTieng(daTach, chuaTach) {
  const loi = [];
  let thieuTruong = 0;
  let soMau = 0;
  const chuCua = (m) => (m.videoMuted === false ? 1 : 0) + (m.pcmOwns === true ? 1 : 0);
  for (const [nhom, mong] of [[daTach, 0], [chuaTach, 1]]) {
    for (const pha of nhom ?? []) {
      for (const [i, m] of (pha.mau ?? []).entries()) {
        soMau += 1;
        if (typeof m.pcmOwns !== 'boolean' || typeof m.videoMuted !== 'boolean') { thieuTruong += 1; continue; }
        const n = chuCua(m);
        if (n === mong) continue;
        const ai = `video ${m.videoMuted ? 'câm' : 'MỞ'} · PCM ${m.pcmOwns ? 'CẦM' : 'không'}`;
        loi.push(mong === 0
          ? `${pha.ten}#${i}: tiếng gốc lọt ra trên clip đã tách (${ai})`
          : `${pha.ten}#${i}: ${n === 0 ? 'THIẾU' : 'ĐÔI'} tiếng gốc (${ai})`);
      }
    }
  }
  if (soMau === 0) return { phan: 'khong-do-duoc', lyDo: 'không có mẫu nào', loi };
  if (thieuTruong > 0) return { phan: 'khong-do-duoc', lyDo: `${thieuTruong}/${soMau} mẫu không ghi chủ tiếng (videoMuted/pcmOwns)`, loi };
  return { phan: loi.length ? 'do' : 'xanh', lyDo: loi.slice(0, 4).join(' | ') || `${soMau} mẫu, đúng chủ`, loi };
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * SỞ HỮU TIẾN TRÌNH (25/09) — MỘT chủ cho mọi người lái sinh app/engine.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Lượt 05:43 (24→25/09) để lại một app mồ côi 61 phút: người lái chỉ giết con trong `finally`, mà `finally` không chạy
 * khi chính node bị giết (hạn `alarm` của `nang.sh` = SIGALRM, Ctrl-C, hết giờ công cụ). Nay con nào cũng sinh
 * `detached` (nhóm tiến trình = pid của nó) và đăng ký ở đây; một hàm dọn ĐỒNG BỘ giết cả nhóm và chạy ở `exit`,
 * SIGINT/SIGTERM/SIGHUP/SIGALRM. KHÔNG BAO GIỜ giết theo tên hay bundle ID — app Boss có thể đang mở cùng bundle ID.
 */
/** con → tín hiệu dọn của nó. */
const CON_SO_HUU = new Map();
/** Mọi con đã đăng ký + giờ sinh — để lúc thoát tìm hồ sơ PID CHÍNH nó dựng (không xoá khỏi đây khi con chết). */
const CON_DA_SINH = [];
let daCaiDon = false;
/** Giết NHÓM tiến trình của một con mình sinh (`detached: true`); rơi về giết riêng con nếu không có nhóm. */
export function giet(con, tin = 'SIGKILL') {
  if (!con?.pid || con.exitCode !== null || con.signalCode !== null) return;
  try { process.kill(-con.pid, tin); } catch { try { con.kill(tin); } catch { /* đã chết */ } }
}
export function donConSoHuu() { for (const [con, tin] of CON_SO_HUU) giet(con, tin); CON_SO_HUU.clear(); }
/** Đăng ký một con (sinh với `detached: true`) để mọi đường ra của người lái đều giết nó. Trả lại chính con.
 *  `tin` — tín hiệu lúc dọn. Mặc định SIGKILL (app, engine). Con là một NGƯỜI LÁI node tự giữ cháu trong nhóm RIÊNG
 *  (vd. `chay-ban-can.mjs` giữ Chrome) thì đưa `'SIGTERM'`: SIGKILL giết nó trước khi nó kịp giết cháu ⇒ cháu mồ côi. */
export function soHuu(con, tin = 'SIGKILL') {
  if (!daCaiDon) {
    daCaiDon = true;
    process.on('exit', (ma) => {
      donConSoHuu();
      // Dọn hồ sơ KHÔNG được đổi phán quyết của người lái: lỗi ở đây chỉ in, không ném.
      try { donHoSoCon(ma); } catch (e) { console.log(`▸ dọn hồ sơ tự kiểm hỏng: ${e.code ?? e.message}`); }
    });
    for (const tinHieu of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGALRM']) process.once(tinHieu, () => { donConSoHuu(); process.exit(130); });
  }
  CON_SO_HUU.set(con, tin);
  CON_DA_SINH.push({ con, t0: Date.now() });
  con.on('exit', () => { con.tChet = Date.now(); CON_SO_HUU.delete(con); });
  return con;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * HỒ SƠ TỰ KIỂM DÙNG MỘT LẦN (C2, 26/09) — MỘT chủ cho `…selftest.p<pid>`.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * App tự kiểm không có `SKY_SELFTEST_HO_SO` nhận app-data `<id>.selftest.p<pid>` (`tukiem.rs::cach_ly_ho_so`): hồ sơ của
 * ĐÚNG một tiến trình, không lần mở nào đọc lại. Không ai xoá ⇒ 25/09 đếm 488 thư mục, 26/09 607 (~1 GB).
 *   · Lúc người lái thoát — mọi đường: xong, ✗, ném, SIGINT/SIGTERM/SIGHUP/SIGALRM (130) — `donHoSoCon` xoá hồ sơ PID của
 *     từng con `soHuu`, CHỈ khi nó do chính con ấy dựng (sinh SAU giờ spawn) và pid chưa về tay tiến trình khác.
 *     Người lái thoát ĐỎ (✗/ném: mã ∉ {0, 3, 4, 130}) ⇒ GIỮ + in đường: trạng thái app lưu lúc hỏng là bằng chứng.
 *   · Hồ sơ CHUNG `…selftest.<tên>` (lượt mở lại) không bao giờ mang tên `p<pid>` của một con ⇒ không bị đụng ở đây;
 *     người lái đặt nó tự xoá sau lượt cuối (`chay-do-gopben.mjs`, `chay-do-maugoi.mjs`).
 *   · Hồ sơ app THẬT `<id>` không có đuôi `.selftest.` ⇒ ngoài tầm mọi phép xoá ở đây.
 *   · `donHoSoCu` — đống cũ (người lái bị SIGKILL: không handler nào chạy; lượt đỏ đã giữ). Chạy cuối mỗi người lái.
 */
const ID_APP = JSON.parse(readFileSync(join(APP_DIR, 'src-tauri/tauri.conf.json'), 'utf8')).identifier;
/** Thứ app tự kiểm dựng trong hồ sơ PID (đếm 26/09 trên 607 thư mục). Mục lạ ⇒ không chứng minh được là của ta. */
const MUC_CUA_APP = new Set(['sessions', 'tien-trinh', 'ytdlp-unpacked']);
/** Cửa sổ giữ bằng chứng: hồ sơ còn file sửa trong 24 h thì `donHoSoCu` không đụng (lượt đỏ vừa giữ, lượt đang chạy). */
const GIU_MS = 24 * 3600_000;
const MA_DON_DUOC = new Set([0, MA_KHONG_DO_DUOC, MA_KHONG_PHAI_BAN_CAI, 130]);
const goc = () => join(homedir(), 'Library/Application Support');
/** pid còn là của một tiến trình nào đó (EPERM = có, của người khác). */
const conSong = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

function donHoSoCon(ma) {
  for (const { con, t0 } of CON_DA_SINH.splice(0)) {
    if (!con.pid) continue;
    const duong = join(goc(), `${ID_APP}.selftest.p${con.pid}`);
    let st;
    try { st = lstatSync(duong); } catch { continue; }
    // Dựng TRƯỚC khi con sinh ⇒ của một tiến trình cũ trùng pid, không phải của con này (để `donHoSoCu` xét).
    if (!st.isDirectory() || st.birthtimeMs < t0 - 1000) continue;
    // Con đã được gặt (node thấy nó thoát) mà pid lại sống ⇒ pid đã cấp cho tiến trình khác: hồ sơ có thể đang dùng.
    if ((con.exitCode !== null || con.signalCode !== null) && conSong(con.pid)) continue;
    if (!MA_DON_DUOC.has(ma)) { console.log(`▸ giữ hồ sơ tự kiểm làm bằng chứng (lượt đỏ, mã ${ma}): ${duong}`); continue; }
    rmSync(duong, { recursive: true, force: true, maxRetries: 3 });
  }
  const cu = donHoSoCu();
  if (cu.xoa.length) console.log(`▸ dọn ${cu.xoa.length} hồ sơ tự kiểm cũ (chủ + nghỉ đã chứng minh)`);
}

/** Giờ sửa mới nhất trong cây (lstat — không theo symlink). */
function suaMoiNhat(duong) {
  const st = lstatSync(duong);
  let moi = st.mtimeMs;
  if (st.isDirectory()) for (const t of readdirSync(duong)) moi = Math.max(moi, suaMoiNhat(join(duong, t)));
  return moi;
}

/** Lý do KHÔNG được xoá một hồ sơ tự kiểm (đuôi sau `.selftest.`), hay `null` khi chủ + nghỉ đều chứng minh được. */
function lyDoGiuHoSo(duong, duoi, bayGio = Date.now()) {
  const m = /^p(\d+)$/.exec(duoi);
  if (!m) return 'hồ sơ CHUNG (SKY_SELFTEST_HO_SO) — người lái đặt nó tự xoá';
  const st = lstatSync(duong);
  if (!st.isDirectory()) return 'không phải thư mục thật';
  if (st.uid !== process.getuid()) return `chủ uid ${st.uid}`;
  const la = readdirSync(duong).filter((t) => !MUC_CUA_APP.has(t));
  if (la.length) return `có mục app không dựng: ${la.slice(0, 3).join(', ')}`;
  if (conSong(Number(m[1]))) return `pid ${m[1]} đang sống`;
  const tt = join(duong, 'tien-trinh');
  for (const f of existsSync(tt) ? readdirSync(tt) : []) {
    let pid;
    try { pid = JSON.parse(readFileSync(join(tt, f), 'utf8')).pid; } catch { return `bản ghi tien-trinh/${f} đọc không được`; }
    if (Number.isInteger(pid) && conSong(pid)) return `con ${pid} (tien-trinh/${f}) đang sống`;
  }
  const tuoi = bayGio - suaMoiNhat(duong);
  if (tuoi < GIU_MS) return `sửa ${Math.round(tuoi / 60_000)} phút trước (< 24 h)`;
  return null;
}

/**
 * Hồ sơ tự kiểm cũ trong `thuMuc` (mặc định `~/Library/Application Support`): XOÁ cái chứng minh được chủ + nghỉ — tên
 * khớp là CHƯA đủ (`lyDoGiuHoSo`: thư mục thật, đúng uid, chỉ chứa thứ app dựng, pid không sống, không con nào trong
 * `tien-trinh/` còn sống, không file nào sửa trong 24 h). Còn lại ⇒ `giu` kèm lý do, không xoá. `xoa: false` = chỉ liệt kê.
 * @returns {{ xoa: string[], giu: Array<{ duong: string, lyDo: string }> }}
 */
export function donHoSoCu({ thuMuc = goc(), xoa = true, bayGio = Date.now() } = {}) {
  const ra = { xoa: [], giu: [] };
  let ten;
  try { ten = readdirSync(thuMuc); } catch { return ra; }
  const dau = `${ID_APP}.selftest.`;
  for (const t of ten) {
    if (!t.startsWith(dau)) continue;
    const duong = join(thuMuc, t);
    let lyDo;
    try { lyDo = lyDoGiuHoSo(duong, t.slice(dau.length), bayGio); } catch (e) { lyDo = `đọc hỏng: ${e.code ?? e.message}`; }
    if (lyDo) { ra.giu.push({ duong, lyDo }); continue; }
    if (xoa) rmSync(duong, { recursive: true, force: true, maxRetries: 3 });
    ra.xoa.push(duong);
  }
  return ra;
}

/**
 * KHÁM NGHIỆM một con (qua `soHuu`) KHÔNG nộp kết quả (sau 3.1): lượt bed 3.0 thoát sau ~9 s, người lái chỉ còn «mã thoát
 * app: 0» — không biết chết vì tín hiệu, crash, hay bị đóng cửa sổ. CHỈ ĐỌC, và CHỈ gọi ở đường hỏng (`log show` tốn vài
 * giây — không chạm lượt đo nào). `t0` = `Date.now()` lúc spawn. Trả các dòng để người lái in:
 *   mã · tín hiệu · pid · thời gian sống; crash report (`.ips`) của retouch-engine/WebKit mới hơn `t0`; đuôi `log show`
 *   theo pid (kèm dòng `runningboardd` nhắc pid — lý do hệ điều hành kết thúc tiến trình), có hạn giờ, tối đa 40 dòng.
 */
export function khamNghiem(con, t0) {
  const ra = [`mã ${con.exitCode} · tín hiệu ${con.signalCode} · pid ${con.pid} · sống ${con.tChet ? `${con.tChet - t0} ms` : '? (chưa thoát lúc khám)'}`];
  const dr = join(homedir(), 'Library/Logs/DiagnosticReports');
  let soBaoCao = 0;
  try {
    for (const f of readdirSync(dr)) {
      if (/^(retouch-engine|com\.apple\.WebKit)/.test(f) && statSync(join(dr, f)).mtimeMs >= t0) { ra.push(`crash report mới: ${join(dr, f)}`); soBaoCao += 1; }
    }
  } catch { /* không đọc được thư mục — kệ, các dòng khác vẫn in */ }
  if (!soBaoCao) ra.push(`không có crash report retouch-engine/WebKit nào mới hơn lúc spawn (${dr})`);
  if (!con.pid) return ra;
  const giay = Math.ceil((Date.now() - t0) / 1000) + 5;
  const r = spawnSync('/usr/bin/log', ['show', '--last', `${giay}s`, '--style', 'compact', '--predicate',
    `processID == ${con.pid} OR (process == "runningboardd" AND eventMessage CONTAINS "${con.pid}")`], { encoding: 'utf8', timeout: 20_000 });
  const dong = String(r.stdout || '').trim().split('\n').filter((d) => d && !d.startsWith('Timestamp'));
  ra.push(`log show pid ${con.pid} (${giay} s cuối): ${r.error ? `lỗi ${String(r.error.message).slice(0, 80)}` : `${dong.length} dòng${dong.length > 40 ? ' — 40 dòng cuối' : ''}`}`, ...dong.slice(-40));
  return ra;
}
