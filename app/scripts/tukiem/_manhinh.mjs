/**
 * MÀN HÌNH KHOÁ ⇒ BÀN ĐO `.app` KHÔNG ĐO ĐƯỢC (§L-13 `docs/BAY-NATIVE.md`).
 *
 * Mọi người lái `chay-*.mjs` dựng bản cài với `SKY_SELFTEST=1` rồi đợi trang đo nộp JSON. Màn hình
 * đang khoá thì WebKit ngừng vẽ: rAF không nhịp, `<video>` không giải mã khung, và trang đo nộp một
 * kết quả RỖNG mà trông như một lượt chạy xong — không có dòng lỗi nào. Hai hàng rào, cả hai ở đây:
 *
 *   1. `chanManHinhKhoa` — hỏi hệ điều hành TRƯỚC khi dựng app; khoá thì in dấu BỎ QUA của hợp
 *      đồng chung (`hop-dong-bo-qua.mjs`) và thoát, để `check:tatca`/người đọc thấy «⊘ chưa đo»
 *      chứ không phải một ✓ rỗng. Dấu hiệu: khoá `CGSSessionScreenIsLocked` = `<true/>` trong
 *      `ioreg -n Root -d1 -a` (chỉ có mặt lúc màn đang khoá). Không hỏi được (không phải macOS,
 *      `ioreg` lỗi) thì KHÔNG chặn — hàng rào 2 vẫn còn.
 *   2. `docKetQua` — MỌI người lái đọc JSON kết quả qua hàm này, không `JSON.parse` tay. Thiếu file,
 *      file rỗng, JSON hỏng, `{}`/`[]`, hay phần SỐ ĐO rỗng ⇒ ném `ChuaDo` (CHƯA ĐO, thoát ≠ 0),
 *      KHÔNG BAO GIỜ tới được bảng phán: bảng không có hàng nào thì không có phép nào ĐỎ, tức một
 *      «xanh» không đo gì. `check:tukiem` mục 7 ghim cả hai hàng rào cho từng người lái.
 */
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { boQuaCaGate } from '../hop-dong-bo-qua.mjs';

/** `true` khi phiên đăng nhập đang khoá màn hình. */
export function manHinhDangKhoa() {
  if (process.platform !== 'darwin') return false;
  const r = spawnSync('ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8', timeout: 5_000 });
  if (r.status !== 0 || !r.stdout) return false;
  return /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(r.stdout);
}

/** Gọi ở ĐẦU người lái, trước khi dựng fixture hay spawn app. Màn khoá ⇒ in «⊘ BỎ QUA — …», thoát 0. */
export function chanManHinhKhoa(nhan) {
  if (manHinhDangKhoa()) {
    boQuaCaGate(`${nhan}: màn hình đang KHOÁ — WebKit không vẽ, bản cài sẽ nộp kết quả RỖNG (§L-13). Mở khoá rồi chạy lại.`);
  }
}

/**
 * Bản cài KHÔNG nộp số đo — khác «đo được mà ĐỎ». NÉM chứ không `process.exit`: người lái đọc kết
 * quả trong một `try` có `finally` giết app + dọn sân, mà `exit` ở đó bỏ qua `finally` (§C-40).
 * `main().catch` của người lái in `message` (bắt đầu bằng `CHƯA ĐO —`) và thoát ≠ 0.
 */
export class ChuaDo extends Error {
  constructor(nhan, lyDo) {
    super(`CHƯA ĐO — ${nhan}: ${lyDo}`);
    this.name = 'ChuaDo';
  }
}

/** Rỗng theo nghĩa «không có số»: `null`/`undefined`, chuỗi trắng, 0/NaN, `[]`, `{}`. */
export function rongSoDo(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (typeof v === 'number') return v === 0 || Number.isNaN(v);
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v).length === 0;
  return false;
}

/**
 * Đọc JSON kết quả mà bản cài ghi ở `SKY_SELFTEST_OUT`, và chỉ trả về khi có SỐ ĐO.
 *
 * @param {string} duong  file kết quả (`SKY_SELFTEST_OUT`)
 * @param {string} nhan   tên gate/bàn đo để in
 * @param {(kq: any) => unknown} laySo  lấy PHẦN SỐ ĐO của kết quả (bảng phép, `buoc`, `luot`…) —
 *        phải khác rỗng theo `rongSoDo`; mỗi người lái khai đúng phần bảng của nó đọc.
 * @param {() => void} [inThem]  in chẩn đoán (stderr của app, nhịp tim trang) ngay trước khi ném.
 * @returns {any} kết quả đã parse
 * @throws {ChuaDo} thiếu file · file rỗng · không phải JSON · `null`/`{}`/`[]` · `laySo(kq)` rỗng
 */
export function docKetQua(duong, nhan, laySo, inThem) {
  const nem = (lyDo) => {
    if (inThem) inThem();
    throw new ChuaDo(nhan, lyDo);
  };
  if (!existsSync(duong)) nem(`bản cài không ghi file kết quả (${duong})`);
  const tho = readFileSync(duong, 'utf8');
  if (!tho.trim()) nem(`file kết quả RỖNG (${duong})`);
  let kq;
  try {
    kq = JSON.parse(tho);
  } catch (e) {
    nem(`file kết quả không phải JSON (${e.message})`);
  }
  if (rongSoDo(kq) || typeof kq !== 'object') nem(`kết quả không có gì: ${tho.trim().slice(0, 80)}`);
  let so;
  try {
    so = laySo(kq);
  } catch (e) {
    nem(`không đọc được phần số đo (${e.message})`);
  }
  if (rongSoDo(so)) {
    const trang = kq.loi ? ` — trang đo báo: ${String(kq.loi).split('\n')[0]}` : '';
    nem(`trang đo nộp kết quả nhưng phần số đo RỖNG${trang}`);
  }
  return kq;
}

/**
 * ĐƯA CỬA SỔ ĐO LÊN TRƯỚC — MỘT chủ cho khuôn của `chay-do-hieusuat.mjs` (làn Cắt 19/09 tối), trước đây chép nguyên văn
 * ở `chay-do-bed.mjs` và nay còn `chay-do-phat.mjs` cần (R09: lượt `phat` 2.6 đọc 67 mốc/29 s vì cửa sổ không được kích
 * hoạt — bộ hẹn giờ bị ghìm). App được `spawn` thẳng từ binary — macOS 14+ (kích hoạt «hợp tác») KHÔNG cho nó tự giành
 * tiêu điểm khi người dùng đang ở app khác, và cửa sổ bị che kín thì WebKit ngừng lượt vẽ: rAF 0 nhịp (lượt hieusuat
 * 18:22–18:25 ngày 19/09: `manHinh.ve = false` cả hai lượt). `open -a <đúng .app ấy>` là kích hoạt qua LaunchServices — như bấm biểu tượng Dock. CHỈ làm
 * khi có ĐÚNG MỘT tiến trình cùng bundle ID và nó là CHÍNH bản đang đo (không bao giờ dựng thêm app, không chạm app của
 * Boss). Tắt: `SKY_KHONG_KICH_HOAT=1`. Trả một câu để người lái in ra.
 *
 * `pid` (25/09, tuỳ chọn): pid của CHÍNH con người lái sinh ra. Có nó thì bản duy nhất còn phải MANG pid ấy — con vừa chết
 * mà app Boss (cùng đường `.app`) đang mở thì `open -a` sẽ kích hoạt/dựng app của Boss; nay bỏ, và nói ra.
 */
export function kichHoatCuaSo(appPath, { pid = null } = {}) {
  if (process.env.SKY_KHONG_KICH_HOAT === '1') return 'tắt';
  try {
    const ds = banCungBundle();
    if (!ds.length) return 'chưa thấy app';
    // ĐÚNG MỘT bản, ĐÚNG đường thật của bản sân — không thì không kích hoạt (không bao giờ dựng thêm app, không chạm app Boss).
    if (ds.length !== 1 || ds[0].duong !== appPath) return `bỏ: ${ds.length} bản cùng bundle ID (${ds.map((b) => `${b.duong} pid ${b.pid}`).join(' | ')})`;
    if (pid !== null && ds[0].pid !== pid) return `bỏ: bản duy nhất (pid ${ds[0].pid}) KHÔNG phải con của người lái (pid ${pid})`;
    const truoc = (execSync('lsappinfo info -only name "$(lsappinfo front)"', { encoding: 'utf8' }).match(/"([^"]+)"/) ?? [])[1] ?? '?';
    spawnSync('open', ['-a', appPath], { encoding: 'utf8', timeout: 5000 });
    return `đã kích hoạt (trước đó phía trước: ${truoc}; số bản app sau kích hoạt: ${banCungBundle().length})`;
  } catch (e) {
    return `lỗi: ${String(e).slice(0, 120)}`;
  }
}

/** Mọi tiến trình đang chạy cùng bundle ID của app — `[{ pid, duong }]`. CHỈ ĐỌC `lsappinfo list`, không chạm bản nào. */
export function banCungBundle(bundleId = 'com.actsone.retouchengine') {
  const ds = execSync('lsappinfo list', { encoding: 'utf8', maxBuffer: 16 << 20 });
  return ds.split(/\n\s*\d+\) "/).filter((k) => k.includes(`bundleID="${bundleId}"`)).map((k) => ({
    pid: Number((k.match(/\bpid = (\d+)/) ?? [])[1]) || null,
    duong: (k.match(/bundle path="([^"]*)"/) ?? [])[1] ?? null,
  }));
}

/** App đang ở PHÍA TRƯỚC: `{ pid, ten }` (đọc `lsappinfo front`); không hỏi được ⇒ `null`. */
export function phiaTruoc() {
  try {
    // Dạng in: `"Tên" ASN:…: (in front)` rồi dòng `pid = 123 …` (đo trên macOS 27 — `-only` không ghép được hai khoá).
    const kq = execSync('lsappinfo info "$(lsappinfo front)"', { encoding: 'utf8', timeout: 5000 });
    return { pid: Number((kq.match(/\bpid = (\d+)/) ?? [])[1]) || null, ten: (kq.match(/^\s*"([^"]*)"/) ?? [])[1] ?? '?' };
  } catch {
    return null;
  }
}
