#!/usr/bin/env node
/**
 * QUÉT GIẢ ĐỊNH macOS TRONG MÃ NGUỒN — `npm run check:windows`
 *
 * ==========================================================================================
 * VÌ SAO CÓ FILE NÀY, VÀ VÌ SAO NÓ KHÁC `check-windows.mjs`
 * ==========================================================================================
 * Đã có `app/scripts/check-windows.mjs`: nó KHÁM MÁY (Node, Rust, MSVC, WebView2, Python,
 * model nạp được chưa) và chỉ nói được sự thật khi đứng TRÊN máy Windows. File này khám
 * MÃ NGUỒN, và chạy được ngay hôm nay trên máy Mac — trước khi có máy Windows nào.
 *
 * Bẫy nó canh không phải bẫy biên dịch. Mã có `/Users/...` nướng cứng, `format!("{}/{}")` nối
 * đường dẫn bằng gạch chéo, `Command::new("open")`, hay `#[cfg(target_os = "macos")]` không có
 * nhánh nào khác — tất cả BIÊN DỊCH XANH. Chúng chỉ chết lúc chạy, ở nhà khách, dưới dạng
 * «bấm không thấy gì xảy ra»: `cube_for()` nuốt OSError trả None, `Popen(["open"])` ném rồi bị
 * nuốt, hàm `#[cfg(macos)]` không có bản Windows nên lệnh IPC trả «unknown command».
 *
 * ==========================================================================================
 * SÁU RỔ, VÀ CHỈ MỘT RỔ LÀM ĐỎ
 * ==========================================================================================
 *   · PHẢI SỬA      — mã SẢN XUẤT, chưa ai xử. Rổ này ≠ rỗng ⇒ gate ĐỎ.
 *   · NỢ            — đã xét, có tên, có việc, nhưng chưa tới lượt: ngoài vùng của mũi đang làm,
 *                     hoặc phải có máy Windows thật mới kiểm được. In đầy đủ mỗi lượt chạy.
 *   · CÓ NHÁNH RỒI  — máy tự nhận: dòng nằm trong một cổng nền đã có đường cho hệ khác
 *                     (`#[cfg(unix)]`, item song sinh `not(macos)`, `if cfg!(target_os = …)`,
 *                     cổng `sys.platform` của Python). Không cần người đọc lại.
 *   · CỐ Ý macOS    — sẽ không bao giờ chạy hai hệ (công cụ dựng .dmg, Finder, TCC).
 *   · BẮT OAN       — luật quét bắt nhầm: chuỗi ấy là một ID hay dữ liệu thử, không phải đường dẫn.
 *   · PHÉP THỬ      — trong `#[cfg(test)]`, cây `engine/tests`, các file `verify-…` / `test_…`.
 *                     Không đi theo bản cài nên không chặn đường hôm nay, NHƯNG phải chạy được
 *                     trên máy Windows khi tới lượt. In ra thành danh sách việc, không giấu.
 *
 * Bốn rổ giữa đến từ bảng `DA_XET` bên dưới — MỖI DÒNG MỘT LÝ DO, cấm ghi «biết rồi».
 *
 * THE REVIEWED TABLE MUST NOT ROT: a row that no longer matches any code line turns the gate RED.
 * That is the only way «reviewed» cannot silently become «forgotten», and a PAID debt cannot stay
 * in the table — same rule as `MIEN_TRU` in `check:tatca`. The key is (file + rule + TEXT SNIPPET),
 * never a line number: a ledger keyed on line numbers lies after the first code move (§P-16 of
 * `docs/BAY-CHUNG.md`).
 *
 * SELF-TEST ON EVERY RUN (`tuKiem()` at the end of the file): each of the seven scan rules is fed
 * one BAD line and one CLEAN line and must tell them apart. A regex gate without a negative
 * control can go completely mute — change one bracket and it stops matching while printing
 * «green» forever. A leaky net is more dangerous than a red one (§P-10 of `docs/BAY-CHUNG.md`).
 *
 * ==========================================================================================
 * CÁI GATE NÀY KHÔNG LÀM
 * ==========================================================================================
 * Nó không chứng minh app chạy trên Windows. Nó chứng minh mã KHÔNG CÒN chỗ nào giả định macOS
 * mà chưa ai nhìn tới. Việc cần máy Windows thật (binary .exe, shim Python, NSIS, kéo-thả, dây
 * sinh tử tiến trình) nằm ngoài tầm nó — xem `docs/BO-CAI-WINDOWS.md`.
 *
 * ==========================================================================================
 * ĐỢT 30/08 (mũi WINDOWS) — BA THỨ THÊM VÀO, MỖI THỨ VÌ MỘT CHỖ TRỐNG CÓ THẬT
 * ==========================================================================================
 * Bản Windows HOÃN có chủ đích từ 24/08, nhưng app không đứng yên: từ đó tới nay mọc thêm
 * workspace MiniMax + sidecar h3 native + watermark + chế độ tự kiểm. Rà lại thì gate cũ in
 * «xanh» trên một cái nền đã dịch khá xa:
 *
 *   ① LUẬT `thu-muc-macos` — quy ước thư mục Apple viết ở dạng ĐƯỜNG TƯƠNG ĐỐI
 *      (`home.join("Library/Application Support/…")`, `home.join("Movies/…")`). Không luật cũ
 *      nào chạm tới, mà đây đúng là hạng hỏng tệ nhất: xanh mọi nơi, sai lặng lẽ ở nhà khách.
 *      Bật lên: 16 chỗ hiện ra trong một lượt chạy.
 *   ② MỞ VÙNG QUÉT — `app/*.sh` (năm script `dong-goi-*`), `app/native` (sidecar h3 bằng C),
 *      `app/src-tauri/binaries/*.sh`, `.py`/`.js` trong `app/scripts`, `app/public/*.js`.
 *      Trớ trêu nhất: `docs/BO-CAI-WINDOWS.md` §7 (prompt mở phiên) bảo người kế nhiệm đọc `dong-goi-ffmpeg.sh` và
 *      `dong-goi-ytdlp.sh` — đúng hai file gate chưa từng mở. Bật lên: 22 chỗ nữa.
 *   ③ KHỐI **CẤU HÌNH ĐÓNG GÓI** (cuối file) — `tauri.conf.json` + `package.json`. Không phải
 *      mã, nhưng là hai chỗ CHẶN ĐƯỜNG SỚM NHẤT: `externalBin` có `sky-h3-bridge` (link Metal,
 *      không thể có bản Windows) làm `tauri build` dừng trước dòng Rust đầu tiên; tám npm
 *      script dùng cú pháp POSIX hoặc `.venv/bin/python` làm `npm run check:tatca` gãy trước
 *      khi nghiệm thu bắt đầu.
 *
 * Tổng: gate đi từ 497 phép (0 phải sửa) lên 623 phép — 38 chỗ mới lộ ra ở lượt đầu, phân loại
 * xong còn 0 phải sửa, 17 nợ ghi tên, 18 mục đóng gói đã khai. Xem phép nghịch ở `tuKiem()`.
 *
 * KHÔNG import gì ngoài Node chuẩn — cùng lý do với `check-windows.mjs`: gate này phải chạy
 * được trên một máy vừa giải nén mã, trước cả `npm install`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOI = fileURLToPath(import.meta.url);
const APP = path.resolve(path.dirname(TOI), '..');
const ROOT = path.resolve(APP, '..');

/* ────────────────────────────────────────────────────────────────────────────────────────
   VÙNG QUÉT
   ──────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Cây mã thật của app. `app/scripts` có mặt vì tên sidecar darwin sống trong đó; `build.rs`
 * nằm NGOÀI `src-tauri/src` nhưng là mã chạy lúc dựng — nó từng giấu một lệnh `date` chỉ có trên
 * Unix, đúng loại bẫy gate này sinh ra để bắt.
 *
 * MỞ VÙNG 30/08 (mũi WINDOWS) — bốn vùng cũ bỏ sót ĐÚNG những chỗ người dựng bản Windows phải
 * đọc đầu tiên. Mỗi dòng thêm dưới đây là một chỗ trống có thật, không phải quét cho nhiều:
 *
 *   ① `app/*.sh` (NÔNG) — năm script `dong-goi-*.sh`. `docs/BO-CAI-WINDOWS.md` §7 bảo thẳng người
 *      kế nhiệm «xem cách macOS làm ở app/dong-goi-ffmpeg.sh và dong-goi-ytdlp.sh», mà vùng cũ
 *      chỉ lấy `.sh` DƯỚI `app/scripts` — nên đúng năm file được chỉ đường tới lại là năm file
 *      gate chưa từng đọc. `dong-goi-engine.sh` nướng cứng
 *      `/Library/Frameworks/Python.framework/…`, `dong-goi-*.sh` nướng cứng bộ ba
 *      `-aarch64-apple-darwin`: toàn thứ luật đã có bắt được, chỉ là chưa ai đưa file tới.
 *   ② `app/native` (.c/.h/Makefile) — sidecar `sky-h3-bridge` (28/08). Makefile của nó link
 *      `-framework Metal -framework MetalPerformanceShadersGraph`: KHÔNG THỂ có trên Windows.
 *      Đây là mã C thật đi theo bản cài, không phải công cụ dựng — im lặng về nó là để người
 *      dựng bản Windows tự phát hiện ở phút thứ 90.
 *   ③ `app/src-tauri/binaries/*.sh` (NÔNG) — các script dựng sidecar (ffmpeg LGPL cũ, ffmpeg GPL v3
 *      đầy đủ, whisper-cli), nướng cứng cả đường
 *      `/Users/nguyenle/…` của máy này.
 *   ④ `.py` + `.js` trong `app/scripts` — vùng cũ khai `.mjs/.ts/.tsx/.sh` và bỏ rơi bốn file
 *      `.py` (sinh LUT, vẽ nền DMG) cùng `do-khuon.js`. Một phần mở rộng bị quên là một lỗ
 *      lưới, không phải một quyết định.
 *   ⑤ `app/public/*.js` — trang tự kiểm (§L-6, 29/08) chạy TRONG webview của bản cài.
 *
 * Vẫn KHÔNG quét `app/src-tauri/engine-payload/**`: nó là BẢN CHÉP của `engine/` do
 * `dong-goi-engine.sh` sinh ra. Quét cả hai là mỗi phát hiện bị đếm hai lần và bảng DA_XET phải
 * nuôi hai dòng cho cùng một sự thật — sửa ở `engine/` mới là sửa.
 */
const VUNG = [
  { goc: path.join(APP, 'src'), duoi: ['.ts', '.tsx'] },
  { goc: path.join(APP, 'src-tauri', 'src'), duoi: ['.rs'] },
  { goc: path.join(APP, 'src-tauri'), duoi: ['build.rs'], nong: true },
  { goc: path.join(APP, 'src-tauri', 'binaries'), duoi: ['.sh'], nong: true },
  { goc: path.join(APP, 'scripts'), duoi: ['.mjs', '.ts', '.tsx', '.sh', '.py', '.js'] },
  { goc: path.join(APP, 'native'), duoi: ['.c', '.h', 'Makefile'] },
  { goc: path.join(APP, 'public'), duoi: ['.js'] },
  { goc: APP, duoi: ['.sh'], nong: true },
  { goc: path.join(ROOT, 'engine'), duoi: ['.py'] },
];

/**
 * Thư mục KHÔNG phải mã của mình. `.venv*` là thư viện bên thứ ba (một mình nó hàng nghìn dòng
 * `/System/Library/…` của pip/PIL — quét vào là gate chết chìm trong nhiễu), `bench` là hồ sơ ĐO
 * trên máy Mac chứ không đi theo bản cài, `target`/`dist`/`node_modules` là sản phẩm.
 */
const BO_QUA_THU_MUC = new Set([
  '.venv', '.venv-39-backup', '__pycache__', '.pytest_cache', 'node_modules',
  'target', 'dist', 'bench', 'models', 'fixtures', 'corpus',
]);

/* ────────────────────────────────────────────────────────────────────────────────────────
   LUẬT QUÉT — mỗi luật một cái bẫy có thật
   ──────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Đường tuyệt đối kiểu Unix nướng cứng. Trên Windows chúng không tồn tại; chuyện xảy ra không
 * phải một lỗi to mà là một `is_file()` trả false, một `OSError` bị nuốt, một tính năng im lặng
 * biến mất. `/tmp` trong danh sách vì Windows không có nó — `std::env::temp_dir()` / `tempfile`
 * mới là đường đúng ở cả hai hệ.
 *
 * `/bin/ /sbin/ /etc/ /var/` are listed because each was a real gap: with `/usr/bin/` listed and
 * `/bin/` missing, `Command::new("/bin/kill")` in `lenh.rs::kill_group` passed unseen. That call is
 * harmless (it sits under `#[cfg(unix)]` and has a `not(unix)` twin), but the next `/bin/…` line may
 * sit under no cfg while the gate still prints «green» — a leaky net is more dangerous than a red
 * one (§P-10 of `docs/BAY-CHUNG.md`). Windows has none of these trees; `/var/folders/` is also
 * macOS's private temp dir, like `/private/tmp`.
 */
const DUONG_CUNG = /(?:^|[^A-Za-z0-9_.-])(\/Users\/|\/Library\/|\/System\/|\/Volumes\/|\/Applications\/|\/opt\/homebrew|\/usr\/local\/|\/usr\/bin\/|\/private\/tmp|\/tmp\/|\/bin\/|\/sbin\/|\/etc\/|\/var\/)/;

/** Lệnh CHỈ CÓ trên macOS, ở dạng token thực thi (trong nháy, đầu mảng lệnh). */
const LENH_MACOS = /(?:Command::new|execFileSync|execSync|spawnSync|spawn|subprocess\.(?:run|call|check_call|check_output|Popen)|chay|run)\s*\(\s*\[?\s*["'](?:\/usr\/bin\/|\/bin\/)?(open|hdiutil|sw_vers|ditto|osascript|xattr|codesign|sips|pbcopy|pbpaste|defaults|sysctl|SetFile|diskutil|plutil|mdfind|ps)["']/;

/** Tên sidecar nướng cứng theo bộ ba máy Mac. Trên Windows là `…-x86_64-pc-windows-msvc.exe`. */
const SIDECAR_DARWIN = /-aarch64-apple-darwin/;

/**
 * Nối đường dẫn bằng dấu `/` thủ công. CHỈ bắt khi có mùi đường dẫn thật (một đầu là biến tên
 * root/dir/path/…, hoặc đuôi là một phần mở rộng file) — nếu không, mọi `${xong}/${tong}` trong
 * câu thông báo tiếng Việt đều thành báo động giả và gate mất giá trị.
 */
const MUI_DUONG = /root|dir|path|folder|thu_?muc|duong|goc|file|base|home|engine|venv|luts?/i;
const NOI_CHUOI_TS = /\$\{([A-Za-z_][\w.()[\]]*)\}\/(?:\$\{([A-Za-z_][\w.()[\]]*)\}|[\w.-]+\.\w{2,5})/;
const NOI_CHUOI_RS = /format!\(\s*"[^"]*\{[\w.]*\}\/(?:\{[\w.]*\}|[\w.-]+\.\w{2,5})/;
const NOI_CHUOI_PY = /f["'][^"']*\{[\w.()[\]]+\}\/(?:\{[\w.()[\]]+\}|[\w.-]+\.\w{2,5})/;

/**
 * QUY ƯỚC THƯ MỤC CỦA RIÊNG macOS, viết ở dạng ĐƯỜNG TƯƠNG ĐỐI — luật mới 30/08 (mũi WINDOWS).
 *
 * VÌ SAO CẦN MỘT LUẬT RIÊNG, KHI ĐÃ CÓ `duong-cung`: luật kia bắt đường TUYỆT ĐỐI (`/Users/…`).
 * Nhưng chỗ nguy hiểm nhất trong mã này lại không có dấu gạch chéo mở đầu — nó là
 * `home.join("Library/Application Support/…")`. Chuỗi ấy:
 *   · KHÔNG khớp `duong-cung` (không bắt đầu bằng `/`),
 *   · KHÔNG khớp `noi-chuoi` (một literal duy nhất trong `.join`, không có `format!`/`${}`),
 *   · biên dịch xanh trên Windows, chạy xanh trên Windows, và TẠO RA
 *     `C:\Users\<tên>\Library\Application Support\…` — một thư mục hợp lệ ở SAI CHỖ.
 * Không có gì nổ. Người dùng Windows chỉ thấy cài đặt không được nhớ, log không tìm thấy, và
 * video xuất ra một thư mục `Movies` mà Explorer không biết là gì (Windows dùng `Videos`).
 * Đó đúng là hạng hỏng mà cả gate này sinh ra để bắt: sai lặng lẽ, lộ ở nhà khách.
 *
 * Bốn cây `~/Library/*` là quy ước Apple; Windows tương ứng là `%APPDATA%` (Application Support),
 * `%LOCALAPPDATA%` (Caches), `%LOCALAPPDATA%\…\Logs` (Logs). `Movies/` là tên thư mục media của
 * macOS; Windows là `Videos`. `.app/Contents` là ruột một bundle — trên Windows không tồn tại.
 *
 * Chặn `[^\w.-]` trước `Movies/` để «Home Movies/» hay `x.Movies/` không kêu oan.
 */
const THU_MUC_MACOS = /Library\/(?:Application Support|Caches|Preferences|Logs)\b|(?:^|[^\w.-])Movies\/|\.app\/Contents/;

/** API chỉ có trên POSIX — trên Windows KHÔNG tồn tại (`AttributeError` / không biên dịch). */
const API_POSIX = /\b(os\.geteuid|os\.getuid|os\.fork|os\.statvfs|os\.killpg|os\.setsid|fcntl\.|resource\.getrusage|signal\.SIGKILL|signal\.SIGHUP|preexec_fn|std::os::unix)\b/;

/* ────────────────────────────────────────────────────────────────────────────────────────
   BẢNG «ĐÃ XÉT» — mỗi dòng một phán quyết có lý do, và mỗi dòng phải còn khớp
   ──────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Khoá = `<đường tương đối gốc repo>` + `<luật>` (hoặc `*`) + `<mẩu chữ phải có trong dòng>`.
 * Mẩu chữ chứ không phải số dòng: mã dịch chỗ thì miễn trừ vẫn đúng, còn mã BIẾN MẤT thì miễn
 * trừ thành mồ côi và gate đỏ — đúng ý muốn.
 *
 * `ket_luan` chỉ nhận ba giá trị, và ba cái đó nói ba chuyện KHÁC HẲN nhau:
 *   · `'co-y'`          — cố ý macOS-only, sẽ KHÔNG bao giờ sửa cho chạy hai hệ (công cụ .dmg).
 *   · `'khong-phai-loi'`— luật bắt oan: chuỗi ấy không phải một đường dẫn sẽ mở (id, dữ liệu thử,
 *                         chuỗi tấn công trong đối chứng âm).
 *   · `'no'`            — NỢ THẬT. Chưa sửa được hôm nay (ngoài vùng mũi này, hoặc phải có máy
 *                         Windows mới kiểm được), nhưng có tên có việc. Bắt buộc kèm `viec`.
 *
 * Nợ KHÔNG làm gate đỏ — nếu làm thì gate đỏ vĩnh viễn và mọi người học cách bỏ qua nó. Nhưng nó
 * được IN RA thành danh sách việc mỗi lượt chạy, và số nợ nằm ngay dòng tổng kết.
 */
const DA_XET = [
  // ══ 27/09 · bàn tự kiểm native của lô sau 3.5 (nghiệm thu gom · ✦ · MiniMax bridge giả · Fast Cut) ══
  { file: 'app/scripts/tukiem/nang.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'khoá máy cho việc nặng/đo native (dời từ thư mục nháp 27/09): flock trên /tmp của máy dev macOS — công cụ điều phối lượt đo, không nằm trong bản cài' },
  { file: 'app/scripts/tukiem/tao-lan.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'dựng worktree làn + symlink môi trường chưa theo dõi (dời từ thư mục nháp 27/09) — công cụ máy dev macOS, không nằm trong bản cài' },
  { file: 'app/scripts/tukiem/cho-ranh.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'chờ máy rảnh trước lượt đo native (ioreg/pmset của macOS) — dời từ thư mục nháp 27/09, không nằm trong bản cài' },
  { file: 'app/scripts/tukiem/chay-do-chuai.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'người lái bản cài macOS (lô sau 3.5, 26/09): dựng hồ sơ/thư mục tạm, soi tiến trình, đọc `.app` — chỉ có nghĩa trên bản cài macOS đang đo; bộ cài Windows có người lái riêng khi mở lại nền ấy' },
  { file: 'app/scripts/tukiem/chay-do-mmgia.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'người lái bản cài macOS (lô sau 3.5, 26/09): dựng hồ sơ/thư mục tạm, soi tiến trình, đọc `.app` — chỉ có nghĩa trên bản cài macOS đang đo; bộ cài Windows có người lái riêng khi mở lại nền ấy' },
  { file: 'app/scripts/tukiem/chay-do-nghiemthu.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'người lái bản cài macOS (lô sau 3.5, 26/09): dựng hồ sơ/thư mục tạm, soi tiến trình, đọc `.app` — chỉ có nghĩa trên bản cài macOS đang đo; bộ cài Windows có người lái riêng khi mở lại nền ấy' },
  { file: 'app/scripts/tukiem/kiem-bocuc-dmg.py', luat: '*', ket_luan: 'co-y',
    ly_do: 'đọc `.DS_Store` bố cục cửa sổ DMG (hdiutil gắn chỉ đọc) — bộ cài .dmg chỉ có trên macOS' },
  { file: 'app/src/tukiem/doNghiemThu.tsx', luat: '*', ket_luan: 'khong-phai-loi',
    ly_do: 'trang TỰ KIỂM (chỉ chạy với SKY_SELFTEST=1, lô sau 3.5): đường giả là KHOÁ/đích ghi trong hồ sơ tạm của lượt đo, không phải đường thật của app' },
  { file: 'app/src/cut/tukiem/doNghiemThuFx.tsx', luat: '*', ket_luan: 'khong-phai-loi',
    ly_do: 'trang TỰ KIỂM (chỉ chạy với SKY_SELFTEST=1, lô sau 3.5): đường giả là KHOÁ/đích ghi trong hồ sơ tạm của lượt đo, không phải đường thật của app' },
  // ══ 25/09 · cửa sổ tự kiểm nhập mọi Space (chỉ chế độ SKY_SELFTEST=1) ══
  { file: 'app/src-tauri/src/tukiem.rs', luat: 'cfg-macos', ket_luan: 'co-y',
    ly_do: 'NSWindowCollectionBehavior::FullScreenAuxiliary cho cửa sổ TỰ KIỂM: khái niệm Space/app toàn màn hình chỉ có ở macOS; mọi nền đã có set_visible_on_all_workspaces + set_always_on_top ngay trên, Windows/Linux không cần nhánh thay' },
  // ══ 25/09 · B-T1 (gộp/nhập/mở lại app) — bàn đo bản cài + bản Chrome, bản cài không mang byte nào của chúng ══
  { file: 'app/src/cut/tukiem/doKhoaHang.tsx', luat: '*', mau: "'/private/tmp/sky-khoahang/", ket_luan: 'khong-phai-loi',
    ly_do: 'trang đo native (25/09, B-T2): đường giả chỉ là KHOÁ dữ liệu trong store của lượt đo (không mở file nào) — không phải đường thật của app' },
  { file: 'app/scripts/tukiem/chay-do-khoahang.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'người lái bản cài macOS (khoá :app): `codesign -v` kiểm chữ ký CHÍNH .app được hỏi — gate chỉ có nghĩa trên bản cài macOS, Windows có bộ cài riêng' },
  { file: 'app/src/tukiem/gopBenGia.ts', luat: '*', mau: "'/private/tmp/p11-gopben'", ket_luan: 'khong-phai-loi',
    ly_do: 'KHOÁ ĐĨA GIẢ của P11 (bản Chrome của B-T1): `/import` và asset:// được giả trong trang bằng một Map (engine giả của P10); chuỗi chỉ là khoá của Map, không lệnh nào đọc/ghi đường ấy' },
  { file: 'app/scripts/tukiem/chay-do-gopben.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'gate `check:design:gopben:app` (B-T1, 25/09): cùng họ và cùng lý do với `chay-do-cove.mjs` — chạy CHÍNH binary + engine ĐÓNG GÓI trong `.app` đã ký (shim `.venv/bin/python` của payload macOS), sân `/private/tmp` trong phạm vi `asset:`, hồ sơ dưới `~/Library/…`, rồi `codesign -v` xem seal còn nguyên. Bản Windows đo WebView2 + Authenticode + `%TEMP%` — một script khác hẳn, không phải bản dịch của file này' },
  // ══ 24/09 · đợt hoàn tất audit 2.6 — bàn đo và fixture thử đường dẫn, bản cài không mang byte nào của chúng ══
  { file: 'app/src/tukiem/layerProGop.ts', luat: '*', mau: '/Users/p10/Library/Application Support/RetouchEngine/imported/', ket_luan: 'khong-phai-loi',
    ly_do: 'KHOÁ ĐĨA GIẢ của trang tự kiểm Gộp xuống (R03): `/import` và asset:// được giả trong trang bằng một Map; chuỗi chỉ là khoá của Map, không lệnh nào đọc/ghi đường ấy' },
  { file: 'app/scripts/check-tukiem.mjs', luat: '*', mau: "'#!/bin/sh", ket_luan: 'co-y',
    ly_do: 'BINARY GIẢ của phép đối chứng người lái (R09): gate dựng một file thực thi rỗng để chứng minh người lái chạy ĐÚNG SKY_APP_PATH chứ không lẳng lặng chạy vite dev. Chỉ chạy trên máy dựng macOS' },
  { file: 'app/scripts/design/check-layer-pro.ts', luat: '*', mau: "['POSIX", ket_luan: 'co-y',
    ly_do: 'MẪU ĐƯỜNG DẪN của phép khứ hồi srcToPath (R03): các dòng POSIX có dấu cách/Unicode/imported đứng CẠNH mẫu ổ đĩa Windows trong cùng bảng — đó chính là phép thử đa nền, không phải đường cứng' },
  { file: 'app/scripts/tukiem/_nguoilai.mjs', luat: '*', mau: '.app/Contents/MacOS/', ket_luan: 'no',
    ly_do: 'NGƯỜI LÁI BẢN CÀI macOS (R09): tách tên bundle từ đường binary để ghi danh tính bản đo vào biên nhận. Bản Windows chưa có người lái bản cài — BO-CAI-WINDOWS' },
  { file: 'app/scripts/tukiem/_nguoilai.mjs', luat: '*', mau: '/Applications/Xcode.app/Contents/Developer/usr/bin/git', ket_luan: 'co-y',
    ly_do: 'git của Xcode khi `git` hệ thống bị khoá bởi điều khoản Xcode (bẫy máy dựng đã đo); vắng file thì rơi về `git` trên PATH — nhánh đa nền có sẵn ngay dòng dưới' },
  { file: 'app/scripts/tukiem/_nguoilai.mjs', luat: '*', mau: "'Library/Logs/DiagnosticReports'", ket_luan: 'co-y',
    ly_do: '`khamNghiem` (sau 3.1) — KHÁM NGHIỆM app macOS đã dựng chết không nộp kết quả: crash report `.ips` chỉ có ở thư mục này. Chỉ chạy ở đường hỏng của người lái bản cài; bản cài không mang byte nào của `scripts/`. Windows: Windows Error Reporting — người lái song sinh, BO-CAI-WINDOWS' },
  { file: 'app/scripts/tukiem/_nguoilai.mjs', luat: '*', mau: "spawnSync('/usr/bin/log'", ket_luan: 'co-y',
    ly_do: '`khamNghiem` đọc unified log của macOS theo pid (`log show`) — khái niệm riêng macOS, cùng lẽ dòng DiagnosticReports ngay trên. Windows: Event Log' },
  { file: 'app/scripts/tukiem/_nguoilai.mjs', luat: '*', mau: "'Library/Application Support'", ket_luan: 'co-y',
    ly_do: 'C2 (26/09): hồ sơ tự kiểm `<id>.selftest.p<pid>` là app-data Tauri TRÊN macOS — người lái bản cài dọn đúng chỗ app dựng. Windows: `%APPDATA%\\<id>` — người lái song sinh, BO-CAI-WINDOWS' },
  { file: 'app/scripts/check-tukiem.mjs', luat: '*', mau: "'Library/Application Support'", ket_luan: 'co-y',
    ly_do: 'C2 (26/09): phép thử dọn hồ sơ tự kiểm dựng lại ĐÚNG cây app-data macOS trong một HOME giả dưới thư mục tạm — cùng lẽ dòng `_nguoilai.mjs` ngay trên' },
  { file: 'app/scripts/tukiem/chay-do-xemthu-khop.mjs', luat: '*', mau: "darwin: '/Applications/Google Chrome.app", ket_luan: 'co-y',
    ly_do: 'bảng Chrome theo hệ (cùng khuôn `CHROME_THEO_HE` của `chay-ban-can.mjs`): darwin/linux nằm cạnh nhau, CHROME_BIN đè được' },
  // ══ 12/09 · ĐỐI CHỨNG ĐỎ CỦA MỘT CỔNG KHÁC — không phải mã sản phẩm ═══════════════════════
  { thuMuc: 'app/scripts/check-rust-khuon.mjs', luat: '*', mau: '"/tmp/x"', ket_luan: 'no',
    ly_do: 'CHUỖI MÃ GIẢ trong đối chứng đỏ của `check:rust:khuon`: nó nhồi ba lệnh Tauri bịa vào bộ dò để chứng minh bộ dò còn cắn (một lệnh đồng bộ chạm đĩa, một lệnh async đã bọc `spawn_blocking`, một lệnh sạch). Không file nào tồn tại ở `/tmp/x`, không dòng nào đọc/ghi vào đó, và bản cài không mang một byte của `scripts/`. Windows mở lại nền này thì KHÔNG phải đổi gì ở đây — chuỗi chỉ cần khác nhau, không cần chạy được' },
  // ══ 09/09 · LƯỢT TRẢ SỔ NỢ ĐÊM — bốn dòng BẮT OAN + một fixture chỉ-macOS ══════════════════
  // ── 09/09 · TÁM BÀN ĐO trong `scripts/tukiem/` cùng MỘT lý do vật lý ─────────────────────
  { thuMuc: 'app/scripts/tukiem/', luat: '*', mau: 'ffprobe-aarch64-apple-darwin', ket_luan: 'no',
    ly_do: 'cùng lẽ với dòng ffmpeg ngay dưới — bàn đo gọi `ffprobe` để đọc độ dài fixture nó vừa dựng. Windows đổi cùng một chỗ' },
  { thuMuc: 'app/scripts/tukiem/', luat: '*', mau: "spawnSync('ps'", ket_luan: 'no',
    ly_do: '`ps -axo pid=,rss=,comm=` là cách ĐỌC RSS của tiến trình app — chính con số quyết định trần nguồn còn hay bỏ. Đây là phép ĐO trên máy dựng, không phải mã sản phẩm; bản cài không chạy dòng này. Windows: `Get-Process` / `tasklist`, đổi khi mở lại nền ấy' },
  { thuMuc: 'app/scripts/tukiem/', luat: '*', mau: 'ffmpeg-aarch64-apple-darwin', ket_luan: 'no',
    ly_do: 'BÀN ĐO, không phải mã sản phẩm — bản cài không mang một byte nào của thư mục này. Tên sidecar ấy là đúng tên file Tauri đóng vào bundle macOS (Windows: `ffmpeg-x86_64-pc-windows-msvc.exe`). Khai theo THƯ MỤC vì cùng một khuôn đã phải khai lẻ bốn lượt cho tám file; khai lẻ lượt thứ năm là bắt đầu mục ruỗng bảng bằng bản mẫu. Windows mở lại nền này thì đổi MỘT chỗ: hàm chọn tên sidecar' },
  { thuMuc: 'app/scripts/tukiem/', luat: '*', mau: '/private/tmp/sky-', ket_luan: 'no',
    ly_do: 'sân dựng fixture của bàn đo. `/private/tmp` là CỐ Ý chứ không lười: sổ quyền asset protocol khai `/private/tmp/**` TƯỜNG MINH, nên fixture đặt ở `os.tmpdir()` sẽ bị `asset://` trả 403 — và triệu chứng của 403 trông y hệt chính con bug đang đo. Windows: `%TEMP%`, đổi cùng lúc với sổ quyền' },
  { file: 'app/scripts/retouch/chrome/ban-xuat.tsx', luat: '*', mau: '/Users/nguyenle/Pictures', ket_luan: 'no',
    ly_do: 'CHUỖI FIXTURE của bàn đo hộp Xuất — không file nào tồn tại ở đó, và không lệnh nào đọc/ghi vào đó. Chúng chỉ để BÀY RA trong hộp cho phép đo kiểm việc cắt tên dài và dòng «nơi đến» ở 1024×700. Windows: khi mở lại nền ấy, đổi thành một gốc giả kiểu `C:\\Users\\studio\\Pictures` — cùng một việc, đổi mỗi chuỗi' },
  { file: 'app/scripts/check-engine-payload.mjs', luat: '*', mau: '/bin/sh', ket_luan: 'no',
    ly_do: 'KHÔNG phải một đường dẫn được DÙNG — nó nằm trong chuỗi THÔNG BÁO LỖI mô tả cái mồi shell mà dong-goi-engine.sh:96-116 sinh ra. Cổng đang đọc chữ trong lời nhắn chứ không đọc mã chạy. Windows: cả tầng payload engine còn gác (BO-CAI-WINDOWS §3.1)' },
  { file: 'app/scripts/fixture-payload-cu.sh', luat: '*', mau: 'ln -s /usr/bin/python3', ket_luan: 'no',
    ly_do: 'FIXTURE dựng một gói payload GIẢ để đối chứng đỏ cho check:engine:payload — nó cố ý bắt chước cái lối tắt sai mà cổng phải bắt được. Chạy trên máy dựng (macOS), không nằm trong bản cài. Windows sẽ cần một fixture riêng khi mở lại nền ấy' },
  { file: 'app/scripts/cut/chrome/ban-keo-giong.tsx', luat: '*', mau: "'/tmp/nguon-do.mp4'", ket_luan: 'no',
    ly_do: 'GIÁ TRỊ GIẢ của bàn đo kéo giọng (HM-AI-08/HM-FC-17, 24/09): nguồn giả nhồi vào store để dựng khung trong Chrome, không file nào được đọc ở đường ấy' },
  { file: 'app/scripts/cut/chrome/do-keo-giong.ts', luat: '*', mau: "darwin: '/Applications/Google Chrome.app", ket_luan: 'no',
    ly_do: 'BÀN ĐO chạy Chrome headless: bảng đường Chrome theo từng hệ (darwin/linux), `CHROME_BIN` đè được — cùng khuôn các bàn đo Chrome khác; Windows thêm một khoá win32 khi mở nền ấy' },
  { file: 'app/scripts/design/check-nhap-psd.ts', luat: '*', mau: "execFileSync('sips'", ket_luan: 'no',
    ly_do: 'BÀN ĐO nhập PSD (HM-RT-36, 24/09): khối E dùng `sips` của macOS làm BỘ GHI PSD ĐỘC LẬP để đối chiếu bộ đọc; thiếu sips (Windows) thì khối E tự ⊘ — thử `sips --help` trong try/catch trước khi dùng' },
  { file: 'app/scripts/cut/chrome/ban-scope-khung.tsx', luat: '*', mau: "'/tmp/do-scope.mp4'", ket_luan: 'no',
    ly_do: 'GIÁ TRỊ GIẢ của bàn đo scope Fast Cut (24/09): nguồn giả nhồi vào store để dựng khung trong Chrome, không file nào được đọc ở đường ấy' },
  { file: 'app/scripts/cut/chrome/do-scope-khung.ts', luat: '*', mau: "darwin: '/Applications/Google Chrome.app", ket_luan: 'no',
    ly_do: 'BÀN ĐO Chrome headless: bảng đường Chrome theo từng hệ, `CHROME_BIN` đè được — cùng khuôn do-keo-giong.ts; Windows thêm khoá win32 khi mở nền ấy' },
  { file: 'app/scripts/tukiem/doAnimation.ts', luat: '*', mau: "'/tmp/yt-dlp'", ket_luan: 'no',
    ly_do: 'GIÁ TRỊ GIẢ của một phép thử (`as never`) — chưa bao giờ có file nào ở đường ấy, nó chỉ để nhồi vào chỗ kiểu dữ liệu đòi một chuỗi. Không có hành vi nào phụ thuộc nó' },
  { file: 'app/scripts/check-ghi-nguon.mjs', luat: '*', mau: '${biChe.length}/${files.length}', ket_luan: 'no',
    ly_do: 'BẮT OAN rõ ràng: đây là một PHÂN SỐ trong câu thông báo («3/12 file bị che»), không phải phép nối đường dẫn. Luật «nối đường bằng dấu / thủ công» khớp nhầm vì hai vế đều là biểu thức ${}' },
  // ══ 04/09 · LỆNH MODEL (xoá/đổi/dời/tải) — Windows đang GÁC (TRANG-THAI §6), mỗi dòng một nợ thật ═
  { file: 'app/src-tauri/src/minimax/models.rs', luat: '*', mau: '/usr/bin/shasum', ket_luan: 'no',
    ly_do: 'sha256_file dùng /usr/bin/shasum như sdcpp.rs (không kéo crate băm vào build). Khi mở lại Windows: nhánh cfg(windows) gọi `certutil -hashfile <f> SHA256` hoặc crate sha2 — ghi ở BO-CAI-WINDOWS §3' },
  { file: 'app/src-tauri/src/phude.rs', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/Whisper', ket_luan: 'no',
    ly_do: 'gốc model chung của máy studio (cùng khuôn KHO_CHUNG của sdcpp.rs/minimax/paths.rs đã xét). Windows sẽ là %PUBLIC%\\AI_LIBRARY — chưa có máy để chọn, nợ cùng chỗ với hai KHO_CHUNG kia' },
  { file: 'app/src-tauri/src/phude.rs', luat: '*', mau: '/usr/bin/curl', ket_luan: 'no',
    ly_do: 'tải model whisper bằng curl hệ thống qua lenh() với --continue-at (nối tiếp) — cùng khuôn máy tải chung `kho_model::tai`. Windows 10+ có curl.exe trong System32; nhánh cfg(windows) đổi đường khi mở lại Windows' },
  /* ── MÁY TẢI MODEL DÙNG CHUNG (12/09, gộp C43) — BA dòng dưới đây THAY 27 dòng cũ.
        Trước lượt gộp, mỗi họ trong bảy họ mang một bản `/usr/bin/shasum` + `/usr/bin/curl` +
        `/usr/bin/open` + đường file cài đặt riêng, và bảng này phải khai đủ bảy lần cùng một món
        nợ. Câu «MỘT nhánh cfg(windows) chữa cả bảy» viết trong những dòng ấy nay đúng theo nghĩa
        đen: chỉ còn MỘT chỗ để chữa. ── */
  { file: 'app/src-tauri/src/kho_model.rs', luat: '*', mau: '/usr/bin/shasum', ket_luan: 'no',
    ly_do: 'bam_sha256 kiểm trọng số của CẢ BẢY họ model sau khi tải. Cùng nợ với models.rs sha256_file — một nhánh cfg(windows) ở đây chữa cả bảy họ. Windows: `certutil -hashfile <f> SHA256` hoặc crate sha2, ghi ở BO-CAI-WINDOWS §3' },
  { file: 'app/src-tauri/src/kho_model.rs', luat: '*', mau: '/usr/bin/curl', ket_luan: 'no',
    ly_do: 'kho_model::tai tải trọng số của cả bảy họ bằng curl hệ thống có --continue-at (resume). Cùng nợ với phude.rs curl. Windows 10+ có curl.exe trong System32; nhánh cfg(windows) đổi đường ở ĐÚNG một chỗ này' },
  { file: 'app/src-tauri/src/kho_model.rs', luat: '*', mau: '/usr/bin/open', ket_luan: 'no',
    ly_do: 'kho_model::mo_kho hiện kho trong Finder — đã bọc cfg(target_os = "macos"). Windows: explorer.exe, một chỗ cho cả bảy thẻ model' },
  { file: 'app/src-tauri/src/phude.rs', luat: '*', mau: 'Library/Application Support/SKY Engine/whisper-settings.json', ket_luan: 'no',
    ly_do: 'file cài đặt gốc model whisper đặt cạnh minimax-settings.json / sdcpp-settings.json (cùng thư mục đã xét). Windows: %APPDATA%\\SKY Engine — theo hai file kia' },
  { file: 'app/src-tauri/src/esrgan.rs', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN', ket_luan: 'no',
    ly_do: 'kho trọng số phóng to, cạnh SDCPP/MiniMax-H3 trong cùng gốc AI_LIBRARY đã xét. Windows sẽ là %PUBLIC%\\AI_LIBRARY — nợ cùng chỗ với ba KHO_CHUNG kia. LƯU Ý: chuỗi này còn nằm ở engine/retouch/upscale.py và app/src/lib/esrgan/model.ts, ba nơi phải đổi cùng lúc' },
  { file: 'app/src/lib/esrgan/model.ts', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ HAI của KHO_CHUNG ở esrgan.rs, cố ý: file này là phần THUẦN mà bộ kiểm nạp thẳng bằng tsx nên không được import Tauri để hỏi Rust. Cùng khuôn lib/sdcpp/model.ts đã xét. Windows: đổi CẢ BA nơi (esrgan.rs · model.ts · engine/retouch/upscale.py) trong một lượt' },
  { file: 'engine/retouch/upscale.py', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ BA của cùng hằng — engine Python phải tự tìm được kho khi chạy ngoài vỏ app (bench, tests, dòng lệnh). Windows: %PUBLIC%\\AI_LIBRARY, đổi cùng lượt với esrgan.rs và model.ts' },
  { file: 'engine/retouch/upscale.py', luat: '*', mau: 'Library/Application Support/SKY Engine/esrgan-settings.json', ket_luan: 'no',
    ly_do: 'engine ĐỌC file cài đặt do esrgan.rs ghi, để biết Đại ca đã dời kho đi đâu — một sự thật, hai tầng đọc. Windows: %APPDATA%\\SKY Engine, đổi cùng lượt với esrgan.rs' },
  /* ── KHO DÒ VẬT THỂ (YOLOX, 04/09) — cùng KHUÔN esrgan, nên cùng bộ nợ và cùng một lượt chữa.
        Chuỗi `KHO_CHUNG` sống ở BA tầng (yolox.rs · lib/yolox/model.ts · engine/retouch/detect.py)
        và phải trùng từng ký tự; ngày mở Windows thì ba nơi đổi CÙNG LÚC, không nơi nào trước. */
  { file: 'app/src-tauri/src/yolox.rs', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX', ket_luan: 'no',
    ly_do: 'kho trọng số dò vật thể, cạnh ESRGAN/SDCPP/MiniMax-H3 trong cùng gốc AI_LIBRARY đã xét. Windows sẽ là %PUBLIC%\\AI_LIBRARY. LƯU Ý: chuỗi này còn nằm ở engine/retouch/detect.py và app/src/lib/yolox/model.ts, ba nơi phải đổi cùng lúc' },
  { file: 'app/src/lib/yolox/model.ts', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ HAI của KHO_CHUNG ở yolox.rs, cố ý: file này là phần THUẦN mà bộ kiểm nạp thẳng bằng tsx nên không được import Tauri để hỏi Rust. Cùng khuôn lib/esrgan/model.ts đã xét. Windows: đổi CẢ BA nơi trong một lượt' },
  { file: 'engine/retouch/detect.py', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ BA của cùng hằng — engine Python phải tự tìm được kho khi chạy ngoài vỏ app (bench, tests, dòng lệnh). Windows: %PUBLIC%\\AI_LIBRARY, đổi cùng lượt với yolox.rs và lib/yolox/model.ts' },
  { file: 'engine/retouch/detect.py', luat: '*', mau: 'Library/Application Support/SKY Engine/yolox-settings.json', ket_luan: 'no',
    ly_do: 'engine ĐỌC file cài đặt do yolox.rs ghi, để biết Đại ca đã dời kho đi đâu — một sự thật, hai tầng đọc. Windows: %APPDATA%\\SKY Engine, đổi cùng lượt với yolox.rs' },
  /* ── KHO TRỌNG SỐ CHỌN VÙNG (SAM 2.1 tiny, 04/09 chiều) — cùng KHUÔN esrgan/yolox, nên cùng
     bảy dòng ấy, cùng những món nợ ấy. KHÁC một chỗ đáng ghi: bộ này BỐN file (hai cặp
     `.onnx` + `.onnx_data`), nên nhánh Windows phải chép cả bốn tên chứ không một. ── */
  { file: 'app/src-tauri/src/sam.rs', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2', ket_luan: 'no',
    ly_do: 'kho trọng số chọn vùng, cạnh YOLOX/ESRGAN/SDCPP/DEPTH trong cùng gốc AI_LIBRARY đã xét. Windows sẽ là %PUBLIC%\\AI_LIBRARY. LƯU Ý: chuỗi này còn nằm ở engine/retouch/segment_anything.py và app/src/lib/sam/model.ts, ba nơi phải đổi cùng lúc' },
  { file: 'app/src/lib/sam/model.ts', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ HAI của KHO_CHUNG ở sam.rs, cố ý: file này là phần THUẦN mà bộ kiểm nạp thẳng bằng tsx nên không được import Tauri để hỏi Rust. Cùng khuôn lib/yolox/model.ts đã xét. Windows: đổi CẢ BA nơi trong một lượt' },
  { file: 'engine/retouch/segment_anything.py', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ BA của cùng hằng — engine Python phải tự tìm được kho khi chạy ngoài vỏ app (bench, tests, dòng lệnh). Windows: %PUBLIC%\\AI_LIBRARY, đổi cùng lượt với sam.rs và lib/sam/model.ts' },
  { file: 'engine/retouch/segment_anything.py', luat: '*', mau: 'Library/Application Support/SKY Engine/sam-settings.json', ket_luan: 'no',
    ly_do: 'engine ĐỌC file cài đặt do sam.rs ghi, để biết Đại ca đã dời kho đi đâu — một sự thật, hai tầng đọc. Windows: %APPDATA%\\SKY Engine, đổi cùng lượt với sam.rs' },
  /* ── KHO TRỌNG SỐ DÒ THEO MÔ TẢ (Grounding DINO tiny, 05/09) — cùng KHUÔN sam (nhiều file, URL
     ghim SHA commit), nên cùng bảy dòng nợ ấy. HAI file: `.onnx` 719 MB + `vocab.txt` BERT. ── */
  { file: 'app/src-tauri/src/gdino.rs', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO', ket_luan: 'no',
    ly_do: 'kho trọng số dò theo mô tả, cạnh SAM2/YOLOX/ESRGAN/SDCPP/DEPTH trong cùng gốc AI_LIBRARY đã xét. Windows sẽ là %PUBLIC%\\AI_LIBRARY. LƯU Ý: chuỗi này còn nằm ở engine/retouch/ground.py và app/src/lib/gdino/model.ts, ba nơi phải đổi cùng lúc' },
  { file: 'app/src/lib/gdino/model.ts', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ HAI của KHO_CHUNG ở gdino.rs, cố ý: file này là phần THUẦN mà bộ kiểm nạp thẳng bằng tsx nên không được import Tauri để hỏi Rust. Cùng khuôn lib/sam/model.ts đã xét. Windows: đổi CẢ BA nơi trong một lượt' },
  { file: 'engine/retouch/ground.py', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ BA của cùng hằng — engine Python phải tự tìm được kho khi chạy ngoài vỏ app (bench, tests, dòng lệnh). Windows: %PUBLIC%\\AI_LIBRARY, đổi cùng lượt với gdino.rs và lib/gdino/model.ts' },
  { file: 'engine/retouch/ground.py', luat: '*', mau: 'Library/Application Support/SKY Engine/gdino-settings.json', ket_luan: 'no',
    ly_do: 'engine ĐỌC file cài đặt do gdino.rs ghi, để biết Đại ca đã dời kho đi đâu — một sự thật, hai tầng đọc. Windows: %APPDATA%\\SKY Engine, đổi cùng lượt với gdino.rs' },
  /* ── KHO MODEL CHIỀU SÂU (Depth Anything V2 Small, 04/09) — cùng KHUÔN esrgan/yolox, nên cùng
        bộ nợ và cùng một lượt chữa. `KHO_CHUNG` sống ở BA tầng (depth.rs · lib/depth/model.ts ·
        engine/retouch/relight.py) và phải trùng từng ký tự. */
  { file: 'app/src-tauri/src/depth.rs', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH', ket_luan: 'no',
    ly_do: 'kho model chiều sâu, cạnh ESRGAN/YOLOX/SDCPP trong cùng gốc AI_LIBRARY đã xét. Windows sẽ là %PUBLIC%\\AI_LIBRARY. LƯU Ý: chuỗi này còn nằm ở engine/retouch/relight.py và app/src/lib/depth/model.ts, ba nơi phải đổi cùng lúc' },
  { file: 'app/src/lib/depth/model.ts', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ HAI của KHO_CHUNG ở depth.rs, cố ý: file này là phần THUẦN mà bộ kiểm nạp thẳng bằng tsx nên không được import Tauri để hỏi Rust. Cùng khuôn lib/esrgan/model.ts đã xét. Windows: đổi CẢ BA nơi trong một lượt' },
  { file: 'engine/retouch/relight.py', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ BA của cùng hằng — engine Python phải tự tìm được kho khi chạy ngoài vỏ app (bench, tests, dòng lệnh). Windows: %PUBLIC%\\AI_LIBRARY, đổi cùng lượt với depth.rs và lib/depth/model.ts' },
  { file: 'engine/retouch/relight.py', luat: '*', mau: 'Library/Application Support/SKY Engine/depth-settings.json', ket_luan: 'no',
    ly_do: 'engine ĐỌC file cài đặt do depth.rs ghi, để biết Đại ca đã dời kho đi đâu — một sự thật, hai tầng đọc. Windows: %APPDATA%\\SKY Engine, đổi cùng lượt với depth.rs' },
  /* ── KHO TRỌNG SỐ PHỤC HỒI CHI TIẾT (RestoreFormer, 04/09) — cùng KHUÔN esrgan/yolox/depth,
        nên cùng bộ nợ và cùng MỘT lượt chữa. `KHO_CHUNG` sống ở BA tầng (facerestore.rs ·
        lib/facerestore/model.ts · engine/retouch/face_restore.py) và phải trùng từng ký tự. */
  { file: 'app/src-tauri/src/facerestore.rs', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore', ket_luan: 'no',
    ly_do: 'kho trọng số phục hồi chi tiết, cạnh ESRGAN/YOLOX/DEPTH/SDCPP trong cùng gốc AI_LIBRARY đã xét. Windows sẽ là %PUBLIC%\\AI_LIBRARY. LƯU Ý: chuỗi này còn nằm ở engine/retouch/face_restore.py và app/src/lib/facerestore/model.ts, ba nơi phải đổi cùng lúc' },
  { file: 'app/src/lib/facerestore/model.ts', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ HAI của KHO_CHUNG ở facerestore.rs, cố ý: file này là phần THUẦN mà bộ kiểm nạp thẳng bằng tsx nên không được import Tauri để hỏi Rust. Cùng khuôn lib/esrgan/model.ts đã xét. Windows: đổi CẢ BA nơi trong một lượt' },
  { file: 'engine/retouch/face_restore.py', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore', ket_luan: 'no',
    ly_do: 'BẢN SAO THỨ BA của cùng hằng — engine Python phải tự tìm được kho khi chạy ngoài vỏ app (bench, tests, dòng lệnh). Windows: %PUBLIC%\\AI_LIBRARY, đổi cùng lượt với facerestore.rs và lib/facerestore/model.ts' },
  { file: 'engine/retouch/face_restore.py', luat: '*', mau: 'Library/Application Support/SKY Engine/facerestore-settings.json', ket_luan: 'no',
    ly_do: 'engine ĐỌC file cài đặt do facerestore.rs ghi, để biết Đại ca đã dời kho đi đâu — một sự thật, hai tầng đọc. Windows: %APPDATA%\\SKY Engine, đổi cùng lượt với facerestore.rs' },
  { file: 'engine/retouch/registry.py', luat: '*', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH', ket_luan: 'co-y',
    ly_do: 'CHỮ CHO NGƯỜI ĐỌC, không phải đường được mở: ghi chú của mục «Depth Anything V2 Small» trong sổ đăng ký nói cho Đại ca biết model nằm ở đâu (hai bản VI + EN). Sổ này là lời khai, và lời khai phải nói đúng đường THẬT của bản đang chạy — ngày có bản Windows thì câu ấy đổi cùng lượt với ba hằng KHO_CHUNG' },
  { file: 'app/scripts/check-bao-mat.mjs', luat: '*', mau: '/Users/Shared/**', ket_luan: 'co-y',
    ly_do: 'gate bảo mật ghim scope asset protocol của bản macOS ($HOME, $RESOURCE, $TEMP, /tmp, /Users/Shared, /Volumes). Bản Windows có scope riêng (%PUBLIC%, ổ đĩa) và gate riêng — không sửa danh sách này cho chạy hai hệ' },
  { file: 'app/scripts/sdcpp/check-day.ts', luat: '*', mau: '/usr/bin/shasum', ket_luan: 'co-y',
    ly_do: 'gate soi CHUỖI /usr/bin/shasum trong sdcpp.rs để chắc bộ tải có kiểm SHA-256 — nó soi mã macOS hiện hành; khi có nhánh windows thì phép này mở rộng, không phải lỗi của gate' },
  // ══ CỐ Ý macOS-ONLY ══════════════════════════════════════════════════════════════════════
  // Công cụ đóng gói của riêng macOS: bản Windows sẽ có bộ script riêng, không dùng chung.
  { file: 'app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'script DỰNG sidecar ffmpeg bản GPL đầy đủ cho macOS arm64 (31/08) — nó gọi otool, brew, /System/Library/Fonts và dựng trong /tmp. Bản Windows KHÔNG dựng ffmpeg: BO-CAI-WINDOWS §3.2 đã chốt là tải bản dựng sẵn `ffmpeg-x86_64-pc-windows-msvc.exe` từ BtbN/FFmpeg-Builds. Đây là công cụ của một hệ, không phải mã chạy trong app' },
  { file: 'app/src-tauri/binaries/build-whisper-macos.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'script DỰNG whisper-cli cho macOS arm64 với Metal nhúng shader (31/08). Bản Windows dựng bằng CMake không cờ Metal — sẽ là `build-whisper-windows.ps1` riêng, xem dòng externalBin `binaries/whisper-cli`. Cùng lẽ với build-ffmpeg-day-du-macos.sh' },
  { file: 'app/dong-goi-whisper.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'script ĐÓNG GÓI whisper-cli vào binaries/ theo khuôn 5 script dong-goi-*.sh sẵn có — mọi script ấy đều macOS-only và đã được xét cùng một lẽ. Tên `-aarch64-apple-darwin` là hậu tố Tauri BẮT BUỘC cho sidecar macOS' },
  /* 04/09 tối — bộ lái của gate `check:cut:bed:app`. Nó CHẠY BẢN .app ĐÃ DỰNG của macOS: tên bộ
     ba `aarch64-apple-darwin` và sân tạm `/private/tmp` là ĐÚNG BẢN CHẤT, không phải chỗ quên.
     Gate này sinh ra vì jsdom ba lần nói xanh trong khi tiếng vẫn câm trên máy Đại ca — xem
     `docs/BAY-NATIVE.md` §L-10. */
  { file: 'app/scripts/tukiem/chay-do-bed.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'bộ lái chạy .app macOS đã dựng, cùng lẽ vật lý với `check:tukiem:app` và `check:bundle`: không có .app thì không có gì để đo',
    viec: 'bản Windows viết bộ lái song sinh: sidecar `*-x86_64-pc-windows-msvc.exe`, sân tạm `%TEMP%`, `SKY_APP_PATH` trỏ `.exe` đã dựng' },
  { file: 'app/scripts/check-whisper-bundle.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'gate nghiệm thu whisper-cli TRONG bản .app macOS: soi otool xem có liên kết dylib Homebrew không, và soi chuỗi Metal nhúng. Cả hai phép đều là khái niệm của macOS; bản Windows cần gate riêng soi DLL. Cùng lẽ với check-bundle.mjs' },
  { file: 'app/scripts/make-dmg.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'dựng .dmg — công cụ đóng gói RIÊNG của macOS. Bản Windows cần script NSIS riêng, không sửa file này cho chạy hai hệ' },
  { file: 'app/scripts/check-bundle.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'nghiệm thu bản .app đã ký (codesign / defaults / LSMinimumSystemVersion). Bản Windows cần check-bundle riêng soi .exe + chữ ký Authenticode' },
  { file: 'app/scripts/sinh-updates-json.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'mount .dmg bằng hdiutil để đọc dấu build trong binary — bản Windows đọc từ .exe, là script khác' },
  { file: 'app/scripts/tukiem/chay-do-crop.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'gate `check:retouch:crop:app` (06/09 vòng 4, RT-03): cùng họ và cùng lý do với `chay-do-cove.mjs` ngay dưới — chạy CHÍNH binary trong bản `.app` đã ký để bắn con trỏ thật lên ảnh ĐÃ CROP trong WKWebView (lỗi «bật cọ là ảnh về khung gốc» chỉ đo được ở đó), rồi `codesign -v` xem seal còn nguyên. Bản Windows sẽ đo bằng WebView2 và chữ ký Authenticode — một script khác hẳn, không phải bản dịch của file này' },
  { file: 'app/scripts/tukiem/chay-do-cove.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'gate `check:design:cove:app` (05/09 vòng 3): cùng cơ chế và cùng lý do với `chay-tu-kiem.mjs` ngay dưới — chạy CHÍNH binary trong bản `.app` đã ký để bắn con trỏ thật vào mặt vẽ trong WKWebView (hồi quy cọ 2.4 CHỈ lộ ở đó, không lộ trong Chrome), rồi `codesign -v` xem seal còn nguyên sau lượt chạy. Bản Windows sẽ đo bằng WebView2 và chữ ký Authenticode, tức một script khác hẳn, không phải bản dịch của file này' },
  { file: 'app/scripts/tukiem/do-rss-lo-45mp.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'máy đo RSS của bản cài cho vế WKWebView của ASTRA-AUD-009: cùng họ với bốn bộ lái `.app` ngay trên. Hai mẫu bị bắt LÀ nội dung phép đo, không phải chi tiết cài đặt — `.app/Contents/MacOS/retouch-engine` là dấu nhận biết BẢN CÀI (đo 08/09: máy này đang chạy hai bản `target/debug` cùng tên, bám theo tên trần là lặng lẽ đo nhầm bản dev rồi ghi số ấy vào ô «bản cài»), và `ps -Ao rss=` là cách duy nhất trên macOS đọc RSS của một tiến trình khác. Bản Windows đo WebView2 và lấy Working Set bằng `Get-Process`/`tasklist` — một script RIÊNG, không phải bản dịch của file này' },
  { file: 'app/scripts/tukiem/chay-tu-kiem.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'gate `check:tukiem:app` (29/08, §L-6): chạy CHÍNH binary trong bản `.app` đã ký để đo khung hình trong WKWebView, rồi `codesign -v` xem seal còn nguyên. Cả ba thứ nó chạm — bộ ba sidecar `*-apple-darwin`, đường sân build `/private/tmp`, lệnh `codesign` — LÀ nội dung của phép đo chứ không phải chi tiết cài đặt: bản Windows đo WebView2 chứ không đo WKWebView, nên nó cần một script RIÊNG (cùng hạng với check-bundle.mjs ngay trên). Vỏ Rust `tukiem.rs` và trang `public/tu-kiem.{html,js}` thì KHÔNG có gì riêng của macOS và chạy được cả hai hệ' },

  // Rust: nhánh macOS không có bản song sinh CÙNG TÊN, nhưng đường Windows đã kín ở tầng trên.
  { file: 'app/src-tauri/src/vongdoi.rs', luat: 'cfg-macos', mau: 'liet_ke_ung_vien', ket_luan: 'co-y',
    ly_do: 'chỉ được gọi từ `open_python_installer`, mà hàm đó CÓ bản `#[cfg(not(macos))]` trả Err("macOS only.") — Windows không bao giờ đi tới đây' },
  { file: 'app/src-tauri/src/vongdoi.rs', luat: 'cfg-macos', mau: 'dong_goi_log', ket_luan: 'co-y',
    ly_do: 'HM-KT-20 (26/09): thân ĐĨA của `bundle_logs` tách ra để cargo test gọi thẳng; chỉ `bundle_logs` gọi, mà hàm đó CÓ bản `#[cfg(not(macos))]` trả Err("macOS only.") — cùng lẽ `liet_ke_ung_vien`' },
  { file: 'app/src-tauri/src/vongdoi.rs', luat: '*', mau: 'let st = Command::new("/usr/bin/ditto")', ket_luan: 'co-y',
    ly_do: '`ditto` nén gói log trong `dong_goi_log` (macOS-only, dòng trên) — y như `bundle_crash_report` cạnh nó; Windows nén bằng công cụ khác khi có bản Windows của «Gửi log»' },
  { file: 'app/src-tauri/src/download.rs', luat: 'cfg-macos', mau: 'reveal_sync', ket_luan: 'co-y',
    ly_do: 'thân chung của «hiện trong Finder»; hai chỗ gọi (`reveal_in_finder`, `open_path`) đều là `#[cfg(macos)]` và đều CÓ bản `not(macos)` trả Err("macOS only.")' },
  { file: 'app/src-tauri/src/download.rs', luat: 'lenh-macos', mau: 'Command::new("/usr/bin/open")', ket_luan: 'co-y',
    ly_do: 'thân `reveal_sync` — cùng lý do dòng trên; Finder là khái niệm của riêng macOS' },
  { file: 'app/src-tauri/src/download.rs', luat: 'duong-cung', mau: 'Command::new("/usr/bin/open")', ket_luan: 'co-y',
    ly_do: 'thân `reveal_sync` — cùng lý do dòng trên' },
  { file: 'app/src-tauri/src/minimax/download.rs', luat: 'duong-cung', mau: 'lenh("/usr/bin/curl")', ket_luan: 'co-y',
    ly_do: 'downloader model MiniMax (Plan 04, 28/08): /usr/bin/curl có mặt trên MỌI macOS, và path tuyệt đối là chủ ý — GUI app nhận PATH cụt nên «curl» trần có thể không thấy gì (đúng bẫy FFmpeg 15/08). Windows HOÃN 24/08; khi làm sẽ trỏ C:\\Windows\\System32\\curl.exe (có sẵn từ Win10 1803) qua hằng theo hệ' },
  { file: 'app/src-tauri/src/minimax.rs', luat: 'duong-cung', mau: '"/usr/bin/open"', ket_luan: 'co-y',
    ly_do: '`minimax_open_model_folder` — thân lệnh đã nằm trong `#[cfg(target_os = "macos")]` (luật lenh-macos vì thế đã tự xếp «có nhánh»), hệ khác rơi qua Ok(()); Finder là khái niệm riêng macOS, cùng lý do reveal_sync của download.rs' },

  // Engine: nhánh macOS có cổng `sys.platform` chặn trước, hệ khác đi đường sạch.
  { file: 'engine/server/service.py', luat: 'lenh-macos', mau: '"open"', ket_luan: 'co-y',
    ly_do: '`_reveal` — ngay trên nó là `if sys.platform != "darwin": return self._err(501, …)`; Windows nhận 501 sạch chứ không nổ' },
  { file: 'engine/server/service.py', luat: 'lenh-macos', mau: '"osascript"', ket_luan: 'co-y',
    ly_do: '`_pick_folder` — cùng cổng `sys.platform != "darwin"` → 501. Bản Tauri có hộp thoại riêng, đường này chỉ phục vụ bản dev trong trình duyệt' },
  { file: 'engine/retouch/core.py', luat: 'lenh-macos', mau: '"sysctl"', ket_luan: 'co-y',
    ly_do: 'đếm lõi hiệu năng Apple Silicon, nằm trong `if sys.platform == "darwin"`; hệ khác đi nhánh os.cpu_count()' },
  { file: 'engine/server/quyen_tcc.py', luat: 'api-posix', mau: 'os.geteuid', ket_luan: 'co-y',
    ly_do: 'chỉ trong khối `if __name__ == "__main__"` (phép thử tự chạy trên máy Mac). Hàm sản xuất `giai_thich_loi_quyen` là hàm thuần, không gọi geteuid' },

  // ══ LUẬT BẮT OAN — không phải đường dẫn sẽ được mở ═══════════════════════════════════════
  { file: 'app/src/cut/engine/script.ts', luat: 'duong-cung', mau: "'#!/usr/bin/env bash'", ket_luan: 'khong-phai-loi',
    ly_do: 'dòng shebang GHI VÀO file .sh mà app sinh ra cho người dùng; nhánh `else` ngay dưới sinh bản .bat với `@echo off` + `chcp 65001`. Hai hệ đã đủ' },
  { file: 'engine/server/service.py', luat: 'noi-chuoi', mau: 'rec["id"]', ket_luan: 'khong-phai-loi',
    ly_do: 'đây là ID của mục thư viện (`<thư mục>/<tên>`), không phải đường dẫn trên đĩa — dấu «/» là quy ước của khoá, giống khoá LUT bên frontend' },
  { file: 'app/src/components/panels/LutPanel.tsx', luat: 'noi-chuoi', mau: 'row(`${group.dir}/${file}`', ket_luan: 'khong-phai-loi',
    ly_do: 'dựng ID của LUT (`<nhóm>/<tên>`), không phải đường dẫn; đường thật do `lutFilePath()` ghép từ gốc kho' },

  // Bàn cân «mượt» chạy trong Chrome thật (mũi MƯỢT, 30/08) — hai loại chuỗi, hai lý do khác nhau.
  { file: 'app/scripts/retouch/chrome/ban-can.tsx', luat: 'duong-cung', mau: "path: '/tmp/nguon-A.mp4'", ket_luan: 'khong-phai-loi',
    ly_do: 'đường dẫn GIẢ của một nguồn video không tồn tại. Bàn cân chặn engine ở tầng `fetch` (không có ffprobe, không có `<video>` giải mã), nên chuỗi này KHÔNG BAO GIỜ được mở — nó chỉ là khoá nhận dạng nguồn trong store. Trên Windows nó vẫn là một khoá hợp lệ y như vậy' },
  { file: 'app/scripts/retouch/chrome/ban-can.tsx', luat: 'duong-cung', mau: '`/tmp/anh/IMG_', ket_luan: 'khong-phai-loi',
    ly_do: 'cùng lẽ dòng trên: N đường dẫn ảnh GIẢ để nạp thư viện; `/thumb` và `/preview` trả một JPEG 8×8 nội tuyến, không một byte nào đọc từ đĩa. Đây là khoá ảnh, không phải đường dẫn sẽ được mở' },
  { file: 'app/scripts/retouch/chrome/chay-ban-can.mjs', luat: '*', mau: 'darwin:', ket_luan: 'co-y',
    ly_do: 'bảng `CHROME_THEO_HE` — chính chỗ này LÀ nhánh theo hệ: `darwin` / `win32` / `linux` nằm cạnh nhau, `os.platform()` chọn, và `CHROME_BIN` đè được cả ba. Một đường cài đặt chuẩn của macOS nằm trong bảng ấy là nội dung của bảng, không phải giả định macOS' },
  { file: 'app/scripts/retouch/chrome/chay-ban-can.mjs', luat: 'duong-cung', mau: 'linux:', ket_luan: 'co-y',
    ly_do: 'cùng bảng `CHROME_THEO_HE`, dòng Linux' },
  // Hai người lái Chrome mới của lượt đêm 09/09 mang ĐÚNG bảng `CHROME_THEO_HE` ấy — cùng lý lẽ.
  { file: 'app/scripts/retouch/chrome/chay-do-xuat.mjs', luat: '*', mau: 'darwin:', ket_luan: 'co-y',
    ly_do: 'bảng `CHROME_THEO_HE` chép nguyên từ `chay-ban-can.mjs`: `darwin`/`win32`/`linux` nằm cạnh nhau, `os.platform()` chọn, `CHROME_BIN` đè được cả ba. Đường macOS ở đây là NỘI DUNG của bảng, không phải giả định macOS' },
  { file: 'app/scripts/retouch/chrome/chay-do-xuat.mjs', luat: 'duong-cung', mau: 'linux:', ket_luan: 'co-y',
    ly_do: 'cùng bảng `CHROME_THEO_HE`, dòng Linux' },
  { file: 'app/scripts/retouch/chrome/do-lna.mjs', luat: '*', mau: 'darwin:', ket_luan: 'co-y',
    ly_do: 'cùng bảng `CHROME_THEO_HE` — xem dòng của `chay-ban-can.mjs`' },
  { file: 'app/scripts/retouch/chrome/do-lna.mjs', luat: 'duong-cung', mau: 'linux:', ket_luan: 'co-y',
    ly_do: 'cùng bảng `CHROME_THEO_HE`, dòng Linux' },
  // ══ HAI GATE ĐO (`check:cut:xemthu:khop`, `check:lut:cuoi`) ════════════════════════════════════
  // `scripts/cut/chrome/` sâu hơn một tầng nên `laFilePhepThu` không nhận ra (luật chỉ nhận
  // `scripts/cut/<file>`); file `.py` ở gốc `scripts/` cũng vậy. Cả hai đều là bàn đo, bản cài không
  // mang byte nào của chúng — mỗi chỗ chạm nền dưới đây khai một lần với lý do thật.
  { file: 'app/scripts/cut/chrome/do-xemthu-khop.ts', luat: '*', mau: 'darwin:', ket_luan: 'co-y',
    ly_do: 'bảng `CHROME_THEO_HE` cùng khuôn `chay-ban-can.mjs`: `darwin`/`win32`/`linux` nằm cạnh nhau, `os.platform()` chọn, `CHROME_BIN` đè được cả ba — đường macOS là NỘI DUNG của bảng' },
  { file: 'app/scripts/cut/chrome/do-xemthu-khop.ts', luat: 'duong-cung', mau: 'linux:', ket_luan: 'co-y',
    ly_do: 'cùng bảng `CHROME_THEO_HE`, dòng Linux' },
  { file: 'app/scripts/cut/chrome/khopXuat.ts', luat: '*', mau: 'ffmpeg-aarch64-apple-darwin', ket_luan: 'no',
    ly_do: 'BÀN ĐO — tên sidecar đúng là file Tauri đóng vào bundle macOS; `CUT_FFMPEG` đè được, thiếu file thì gate ⊘. Windows (`ffmpeg-x86_64-pc-windows-msvc.exe`) đổi cùng lượt với các gate verify-* khác' },
  { file: 'app/scripts/cut/chrome/khopXuat.ts', luat: 'duong-cung', mau: "outputDir: '/tmp/khong-ghi'", ket_luan: 'khong-phai-loi',
    ly_do: 'GIÁ TRỊ GIẢ của `RenderSettings`: gate chỉ bóc `-filter_complex` từ argv rồi cho sidecar xuất MỘT khung vào sân tạm riêng (`mkdtempSync`) — không lệnh nào đọc/ghi `/tmp/khong-ghi`' },
  { file: 'app/scripts/check-look-cuoi.py', luat: '*', mau: 'ffmpeg-aarch64-apple-darwin', ket_luan: 'no',
    ly_do: 'BÀN ĐO độ trung thực `.cube` qua `lut3d` của chính sidecar macOS; thiếu file thì khối E in ⊘ MỘT PHẦN và chỉ đo đường Retouch. Windows đổi tên sidecar cùng lượt với `do-xemthu-khop.ts`' },

  // ══ NỢ THẬT — có tên, có việc, chưa tới lượt ═════════════════════════════════════════════
  // Ngoài vùng mũi Windows (mũi này chỉ được đụng `app/src-tauri/**` + `app/scripts/**`).
  /* NỢ ĐÃ TRẢ 31/08 (mũi LUT-CỨNG) — dòng cũ ở đây là:
         { file: 'app/src/lib/lutLibrary.ts', luat: 'duong-cung', mau: 'const DEFAULT_ROOT', … }
     «đường máy dev làm mặc định khi chưa có /health», với việc để lại là «đặt VITE_LUT_DIR cho
     bản dev Windows». Nay KHÔNG CÒN đường nào để đặt: `DEFAULT_ROOT` đọc `__LUT_DEFAULT_ROOT__`
     mà `vite.config.ts` ĐI TÌM lúc build (`scripts/tim-kho-lut.mjs`), còn bản cài hỏi lệnh Rust
     `cut::lut_root`. Cả hai đường ấy đúng trên Windows y như trên macOS — `resource_dir()` và
     `Path::join` là API của Rust, không phải chuỗi. Gate: `check:lut:kho` (44 phép).
     Dòng `noi-chuoi` ngay dưới thì VẪN LÀ NỢ: ghép bằng «/» chưa ai đo trên Windows. */
  { file: 'app/src/lib/lutLibrary.ts', luat: 'noi-chuoi', mau: 'return `${lutRootLive}/${id}.cube`', ket_luan: 'no',
    ly_do: 'ghép gốc kho + id bằng «/». `pathlib` trên Windows nhận «/» như dấu phân cách, nên nhiều khả năng vẫn chạy — nhưng đó là suy đoán, chưa đo',
    viec: 'máy Windows: bấm một LUT, xem engine có mở đúng file .cube không; nếu không thì ghép theo dấu phân cách của chính `lutRootLive`' },
  /* Mũi F6 (31/08) — «/» ở đây KHÔNG phải dấu phân cách thư mục, nó là dấu phân cách của một ID.
     Kho LUT đánh id theo dạng `<nhóm>/<tên file>` (`seoul/Peach 01`) và id ấy đi vào con dấu clip,
     vào file dự án, vào `lutGroupOf`/`lutLabel` — tức nó là một KHOÁ, không phải một đường dẫn.
     Đường dẫn THẬT do Rust dựng bằng `Path::join` trong `cut::stage_lut_cube`, và JS không bao giờ
     chạm tới nó (gate `check:cut:lut` cấm `src/cut/**` import `lutFilePath`). Đây là ca «bắt oan»
     đúng nghĩa: đổi «/» thành `path.sep` ở đây sẽ làm mọi file dự án cũ không đọc được id nào. */
  { file: 'app/src/cut/components/BangChonMau.tsx', luat: 'noi-chuoi', mau: '`${g.dir}/${f}`', ket_luan: 'co-y',
    ly_do: 'dựng ID của LUT (`seoul/Peach 01`) để bày lên bảng chọn màu, KHÔNG dựng đường dẫn. Id là khoá ổn định đi vào con dấu clip và file dự án; đường dẫn thật do `cut::stage_lut_cube` dựng bằng `Path::join` bên Rust. Đổi sang `path.sep` là làm mọi dự án cũ mất màu trên Windows' },

  { file: 'app/src/lib/telemetry.ts', luat: 'duong-cung', mau: "'/System/'", ket_luan: 'no',
    ly_do: 'cùng danh sách trên', viec: 'cùng việc trên' },
  { file: 'app/src/lib/telemetry.ts', luat: 'duong-cung', mau: "'/Library/'", ket_luan: 'no',
    ly_do: 'cùng danh sách trên', viec: 'cùng việc trên' },
  { file: 'app/src/lib/telemetry.ts', luat: 'duong-cung', mau: "'/Applications/'", ket_luan: 'no',
    ly_do: 'cùng danh sách trên', viec: 'cùng việc trên' },
  // 04/09: dòng ControlCenter «…/RetouchEngine/logs» ĐÃ XOÁ — thẻ «Bảo trì & nhật ký» nay đọc
  // đường THẬT từ Rust (`engine_logs_info`), không còn câu nướng cứng nào để mà nợ.
  // Hai dòng từ điển còn sót lại của tooltip ấy — khoá EN «Open ~/Library/
  // Application Support/RetouchEngine/logs in Finder» + bản dịch Việt — nay cũng đã xoá khỏi
  // `i18n.ts`: `check:i18n:mocoi` bắt được chúng vì không còn ai đọc. Nợ trả HẾT, nên dòng
  // DA_XET của `app/src/lib/i18n.ts` bỏ theo — giữ lại là một dòng khai mồ côi, đúng thứ chính
  // gate này kêu ở mục «DÒNG MỒ CÔI».
  /* 04/09: hai câu MÔ TẢ trong registry nói kho model chung nằm đâu — chữ cho người đọc trong
     Trung tâm cấu hình, không phải đường dẫn mã chạy theo. */
  { file: 'engine/retouch/registry.py', luat: 'duong-cung', mau: '/Users/Shared/AI_LIBRARY/SKY_Engine/', ket_luan: 'no',
    ly_do: 'câu mô tả song ngữ hiện trên thẻ «Model AI» của Config Hub: nó NÓI cho Đại ca biết kho chung nằm đâu trên máy này. Mã chạy đọc kho qua `esrgan/depth/yolox/facerestore-settings.json` do Rust ghi, không đọc chuỗi này',
    viec: 'bản Windows đổi câu theo hệ (`C:\\ProgramData\\AI_LIBRARY\\SKY_Engine\\`) cùng lúc với `KHO_CHUNG` bên Rust — một chỗ chữ, một chỗ mã, sửa cùng lượt' },
  // MiniMax workspace: its engine is h3-metal — Metal/MPSGraph on Apple Silicon only (target: macOS
  // Apple Silicon; WS-MINIMAX.md). The workspace will NOT exist in a future Windows build, so the macOS
  // paths inside it are intentional, not debt.
  { file: 'app/src/minimax/components/SettingsPanel.tsx', luat: '*', mau: 'DEFAULT_MODEL_ROOT', ket_luan: 'co-y',
    ly_do: 'placeholder HIỂN THỊ default của spec §13 ở phase mock (nút đổi đang mờ, không có gì mở đường này); Plan 04 thay bằng modelRoot thật từ Rust — và MiniMax là workspace macOS-only vì h3-metal chạy Metal/Apple Silicon' },
  { file: 'app/src/minimax/services/mockAdapter.ts', luat: '*', mau: '/Users/demo/Movies/SKY Engine/MiniMax/', ket_luan: 'khong-phai-loi',
    ly_do: 'dữ liệu MẪU deterministic của mock dev-only (5 outputPath demo cho History/Library/completed) — chữ hiện trên UI duyệt, không bao giờ được mở/ghi, và mock bị khoá ngoài production bằng import.meta.env.DEV' },
  // 28/08 (mũi DỌN): kho model chung của máy. Hằng nằm ở đầu module nên luật không thấy nhánh,
  // nhưng CẢ HAI chỗ đọc nó đều vô hại ngoài macOS — xem lý do.
  { file: 'app/src-tauri/src/minimax/paths.rs', luat: 'duong-cung', mau: 'pub const KHO_CHUNG', ket_luan: 'co-y',
    ly_do: 'kho model dùng chung của máy (/Users/Shared là quy ước RIÊNG của macOS — Windows không có nó). Hằng khai ở đầu module nên luật không thấy nhánh, nhưng chỉ có hai chỗ đọc: `kho_mac_dinh` gọi `.is_dir()` (trên Windows trả false, sạch, không nổ) và `kho_mac_dinh_voi` dùng nó CHỈ trong nhánh `cfg!(target_os = "macos")` — hệ khác rơi xuống nhánh `.local/share/sky-engine`. Ngoài ra workspace MiniMax là macOS-only vì h3-metal chạy Metal/MPSGraph trên Apple Silicon (spec 01 §0), cùng lý do dòng SettingsPanel.tsx ở trên' },

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // 30/08 (mũi WINDOWS) — MỞ VÙNG QUÉT + LUẬT `thu-muc-macos`. Bốn nhóm dưới đây KHÔNG phải nợ
  // mới sinh ra: chúng đã nằm trong mã từ lâu, chỉ là gate chưa với tới. Phân loại từng dòng
  // theo đúng ba giá trị cũ, không nới một chữ nào.
  // ══════════════════════════════════════════════════════════════════════════════════════════

  // ── ① Công cụ ĐÓNG GÓI của riêng macOS (cùng hạng make-dmg.sh / check-bundle.mjs) ─────────
  { file: 'app/dong-goi-engine.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'dựng payload engine từ framework python.org của macOS (`/Library/Frameworks/Python.framework/…`, ứng viên Homebrew). Bản Windows cần một script RIÊNG đặt `python.exe` vào `engine/.venv/Scripts/` — xem docs/BO-CAI-WINDOWS.md §3.1, đó là VIỆC CHÍNH chưa ai làm, không phải một dòng sửa trong file này' },
  { file: 'app/dong-goi-ffmpeg.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'staging sidecar ffmpeg/ffprobe bộ ba `-aarch64-apple-darwin`. Windows cần `*-x86_64-pc-windows-msvc.exe` từ một bản GPL v3 dựng riêng cho Windows (BO-CAI-WINDOWS §3.2) — script khác, không phải nhánh if trong file này' },
  { file: 'app/dong-goi-ytdlp.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'tải yt-dlp + deno bản macOS arm64 từ GitHub release. Cùng lẽ dòng trên: tên tài sản tải về khác hẳn trên Windows (`yt-dlp.exe`, `deno-x86_64-pc-windows-msvc.zip`)' },
  { file: 'app/dong-goi-h3.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'build engine h3-metal từ pin, qua cache `~/Library/Caches/SKYEngine/h3-metal`. h3 là Metal/MPSGraph — KHÔNG TỒN TẠI trên Windows (xem Makefile của bridge ngay dưới)' },
  { file: 'app/dong-goi-sdcpp.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'dựng stable-diffusion.cpp bản Metal từ pin, qua cache `~/Library/Caches/SKYEngine/sdcpp`. Metal KHÔNG TỒN TẠI trên Windows — bản Windows lấy tài sản phát hành sẵn win-cuda12-x64 hoặc win-vulkan-x64, script khác, không phải nhánh if trong file này. Hậu tố `-aarch64-apple-darwin` của sidecar là khuôn Tauri BẮT BUỘC cho macOS, cùng lẽ bốn dòng dong-goi-* ngay trên' },
  { file: 'app/src-tauri/src/chu_llm.rs', luat: 'duong-cung', mau: '"/var/empty"', ket_luan: 'co-y',
    ly_do: 'XDG_CONFIG_HOME của bộ chạy llama-server trỏ vào `/var/empty` (thư mục rỗng thuộc root trên macOS) để b11191 không bao giờ đọc config.ini của người dùng — sidecar này chỉ có bản Metal aarch64-apple-darwin. Bản Windows (khi có sidecar win-cpu/vulkan) đọc `%APPDATA%` chứ không đọc XDG: đổi thành đường rỗng của nền ấy trong cùng lượt dựng sidecar' },
  { file: 'app/dong-goi-llama.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'dựng llama-server (llama.cpp) bản Metal tĩnh từ tag ghim, qua cache `~/Library/Caches/SKYEngine/llama`; soi `otool` (chỉ thư viện `/System`/`/usr/lib`). Metal KHÔNG TỒN TẠI trên Windows — bản Windows lấy bản phát hành chính thức win-cpu/win-vulkan cùng tag hoặc dựng CMake không cờ Metal, script khác. Hậu tố `-aarch64-apple-darwin` là khuôn Tauri BẮT BUỘC cho macOS, cùng lẽ dong-goi-sdcpp.sh ngay trên' },
  { file: 'app/src-tauri/src/kho_model.rs', luat: 'thu-muc-macos', mau: 'Library/Application Support/SKY Engine', ket_luan: 'co-y',
    ly_do: '`duong_cai_dat` — file nhớ kho trọng số Boss chọn trong Config Hub. Từ 12/09 nó là MỘT hàm cho cả bảy họ, ghép thư mục chung với `HoModel::ten_cai_dat` (sdcpp-settings.json · yolox-settings.json …); trước đó bảy bản sao, bảy dòng trong bảng này. `~/Library/Application Support` là quy ước RIÊNG của macOS; đặt CẠNH `minimax-settings.json` là cố ý, mỗi kho một file vì mỗi kho dời được độc lập. Hàm trả `Option`, và mọi chỗ gọi đã có đường rơi về `HoModel::kho_chung` khi không lấy được home — ngoài macOS nó chỉ trỏ vào một đường không tồn tại rồi rơi về mặc định, không nổ. Bản Windows đổi thành `%APPDATA%\\SKY Engine\\`, cùng lượt với `minimax/paths.rs::duong_cai_dat` đã xét ở trên' },
  { file: 'app/src-tauri/src/giong_doc.rs', luat: 'duong-cung', mau: 'const OSASCRIPT', ket_luan: 'co-y',
    ly_do: 'HM-AI-21 (24/09): giọng đọc tiếng Việt chạy bằng giọng của CHÍNH macOS (AVSpeechSynthesizer qua `/usr/bin/osascript -l JavaScript`) — không có bản Windows của bộ đọc này. Đường tuyệt đối là cố ý (không đi qua PATH, không ai thay được bằng một osascript khác). Hai lệnh đã có nhánh: `giong_doc_danh_sach` trả `hoTro: false` khi `!cfg!(target_os = "macos")` hoặc không có file ⇒ mục menu mờ kèm câu «máy này không phải Mac»; `giong_doc_tao` trả `khong-ho-tro`. Bản Windows cần bộ đọc khác (SAPI/OneCore hoặc model trong kho) — việc riêng, không phải nhánh if trong file này' },
  { file: 'app/src-tauri/src/sdcpp.rs', luat: 'duong-cung', mau: 'const KHO_CHUNG', ket_luan: 'co-y',
    ly_do: 'BẢN RUST của cùng hằng kho trọng số đã xét ở `app/src/lib/sdcpp/model.ts` ngay dưới — `/Users/Shared` là quy ước RIÊNG của macOS. Hai bản phải khớp nhau (JS dựng đường để bày ra màn hình, Rust dựng đường để spawn `sd-cli`), nên sửa một bên mà quên bên kia là app bày một đường và chạy một đường khác. Bản Windows đổi CẢ HAI thành `%PROGRAMDATA%\\AI_LIBRARY`, cùng lượt với `minimax/paths.rs`' },
  { file: 'app/scripts/sdcpp/do-sinh-that.ts', luat: '*', ket_luan: 'co-y',
    ly_do: 'phép ĐO tay của macOS: spawn chính `sd-cli-aarch64-apple-darwin` rồi nuôi khối byte vào `BoDocTienDo` để chứng minh đường sinh ảnh thông. Hậu tố `-aarch64-apple-darwin` là khuôn Tauri BẮT BUỘC cho sidecar macOS, và `pgrep` cũng là lệnh của Unix. Bản Windows cần phép đo riêng soi `sd-cli-x86_64-pc-windows-msvc.exe`, cùng lẽ với `app/dong-goi-sdcpp.sh` ngay trên' },
  { file: 'app/src/lib/sdcpp/model.ts', luat: '*', ket_luan: 'co-y',
    ly_do: 'hằng KHO_CHUNG = kho trọng số dùng chung của máy (/Users/Shared là quy ước RIÊNG của macOS — Windows không có nó), xếp cạnh MiniMax-H3 theo đúng lệ `minimax/paths.rs` › `KHO_CHUNG` đã xét ở dòng trên. Giao diện chỉ BÀY nó (thẻ kho model); đường thật do Rust dựng (`sdcpp.rs` · `kho_model::kho_dang_dung`). Bản Windows đổi hằng thành `%PROGRAMDATA%\\AI_LIBRARY` cùng lượt với bản Rust' },
  { file: 'app/scripts/sdcpp/check-huy.ts', luat: '*', ket_luan: 'khong-phai-loi',
    ly_do: 'dữ liệu MẪU của gate: sân tạm `/tmp/sky-ai/<id>` và một đường ảnh cưới giả để diễn phép che-ở-nguồn (§11.3). Không đường nào được mở hay ghi — gate chỉ so chuỗi. Cùng hạng mockAdapter.ts đã xét ở trên' },
  { file: 'app/scripts/sdcpp/check-model.ts', luat: '*', ket_luan: 'khong-phai-loi',
    ly_do: 'gate chỉ SO CHUỖI kho mặc định `/Users/Shared/…` (trọng số sống ngoài .app, lệ MiniMax). Không đường nào được mở hay ghi' },
  { file: 'app/scripts/sdcpp/check-tiendo.ts', luat: '*', ket_luan: 'khong-phai-loi',
    ly_do: 'một dòng log GIẢ của engine, dùng làm đầu vào cho bộ đọc tiến độ để chứng minh «dòng không phải tiến độ KHÔNG làm đổi pha». Chuỗi thuần, không phải đường được mở' },
  { file: 'app/scripts/sdcpp/check-bundle-sdcpp.mjs', luat: '*', ket_luan: 'co-y',
    ly_do: 'gate soi bó cài macOS: `strings`/`otool -L` là dụng cụ Mach-O, và ba lớp soi Metal chỉ có nghĩa trên Apple Silicon. Cùng hạng check-bundle.mjs / check-bundle-minimax.mjs. Bản Windows cần gate riêng soi `dumpbin` + backend CUDA/Vulkan' },
  { file: 'app/src-tauri/binaries/build-ffmpeg-lame-macos.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'biên dịch ffmpeg LGPL + libmp3lame CHO macOS (tên file tự khai `-macos`); `otool -L` soi phụ thuộc động là công cụ Mach-O. Windows dùng `dumpbin`/bản dựng khác' },
  { file: 'app/src-tauri/binaries/build-ffmpeg-sidecar-macos.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'cùng lẽ dòng trên — bản dựng ffmpeg sidecar cho macOS' },
  { file: 'app/scripts/ve-nen-dmg.py', luat: '*', ket_luan: 'co-y',
    ly_do: 'vẽ ảnh NỀN của cửa sổ .dmg, đọc font hệ `/System/Library/Fonts`. DMG là khái niệm của riêng macOS — installer NSIS không có màn nền kiểu này' },
  { file: 'app/scripts/build_face_glyph_assets.py', luat: '*', ket_luan: 'co-y',
    ly_do: 'công cụ MỘT LẦN sinh asset glyph khuôn mặt từ `~/Downloads` của máy này; sản phẩm của nó (file asset) đã nằm trong repo và đi theo cả hai hệ. Không chạy trên máy khách, không đi theo bản cài' },

  // ── ② Sidecar h3-bridge: mã C thật, nhưng link thẳng vào Metal ────────────────────────────
  { file: 'app/native/h3-bridge/Makefile', luat: '*', ket_luan: 'co-y',
    ly_do: 'CHỖ NÓI THẲNG NHẤT về giới hạn bản Windows: bridge link `-framework Metal -framework MetalPerformanceShaders -framework MetalPerformanceShadersGraph -framework Accelerate -licucore`. Bốn framework ấy là của Apple, KHÔNG có bản Windows và không có thứ thay thế nào dịch thẳng sang. Vì vậy `sky-h3-bridge` không thể tồn tại trên Windows, và workspace MiniMax đi theo nó — quyết định + hệ quả ghi ở docs/BO-CAI-WINDOWS.md §3.4' },
  { file: 'app/scripts/minimax/verify-h3-engine-install.sh', luat: '*', ket_luan: 'co-y',
    ly_do: 'nghiệm thu bản h3-metal đã cài trong cache Plan 02 — đo đúng cái thứ macOS-only ở trên. Không phải «phép thử chưa chạy trên Windows»: nó KHÔNG BAO GIỜ chạy trên Windows vì thứ nó đo không có ở đó' },
  { file: 'app/src-tauri/src/minimax.rs', luat: 'thu-muc-macos', mau: 'Library/Caches/SKYEngine/h3-metal/src', ket_luan: 'co-y',
    ly_do: 'ứng viên CUỐI của `minimax.rs::san_h3` — cache build h3 của bản dev. Ba ứng viên trước là env `SKY_H3_RESOURCES`, `Resources/h3` cạnh app, rồi `resources/h3` trong repo; nhánh này chỉ đỡ máy dev. Cùng lẽ Makefile: shader `.metal` không có nghĩa ngoài Metal' },
  { file: 'app/src-tauri/src/minimax/models.rs', luat: 'thu-muc-macos', mau: 'Library/Caches/SKYEngine/h3-metal/src/h3', ket_luan: 'co-y',
    ly_do: '`duong_h3()` — binary `h3` build ở Plan 02, env `SKY_H3_BIN` đè được. Binary ấy LÀ engine Metal; trên Windows `is_file()` trả false và `probe_h3` trả `KhongCo` sạch (không nổ), đúng hành vi mong muốn của một workspace bị ẩn' },
  { file: 'app/src-tauri/src/minimax/paths.rs', luat: 'thu-muc-macos', mau: 'Library/Application Support/SKY Engine/Models/MiniMax-H3', ket_luan: 'co-y',
    ly_do: '`kho_cu_mac_dinh` — kho model TRƯỚC đợt dời 28/08, còn là chỗ chứa thật trên máy đã tải sớm. Chỉ được đọc từ `kho_mac_dinh` (một `.is_dir()`, trên Windows trả false, sạch) và từ nhánh `cfg!(macos)` của `kho_mac_dinh_voi`. Cùng một lẽ với `KHO_CHUNG` ở trên: kho model của một workspace macOS-only' },
  { file: 'app/src-tauri/src/minimax/paths.rs', luat: 'thu-muc-macos', mau: 'home.join("Movies/SKY Engine/MiniMax")', ket_luan: 'co-y',
    ly_do: '`thu_muc_xuat_mac_dinh` (spec §21). `Movies` là tên thư mục media của macOS — Windows dùng `Videos`, và hàm này KHÔNG có nhánh cfg như `duong_cai_dat`/`nhatky::thu_muc` cạnh nó. Xếp `co-y` chứ không `phải sửa` vì nó chỉ được gọi để xuất video H3, mà H3 không chạy trên Windows. NGÀY NÀO WORKSPACE NÀY LÊN WINDOWS thì đây là dòng đầu tiên phải sửa — và nó sẽ lộ ra ngay, vì luật `thu-muc-macos` giữ nó trong sổ' },
  { file: 'app/src/minimax/components/SettingsPanel.tsx', luat: 'thu-muc-macos', mau: 'DEFAULT_OUTPUT_DIR', ket_luan: 'no',
    ly_do: 'chữ `~/Movies/SKY Engine/MiniMax/` HIỆN cho người dùng đọc (spec §21), cặp với DEFAULT_MODEL_ROOT dòng trên. Đây là chỗ móc CÂU HỎI LỚN của bản Windows, nên nó là NỢ chứ không phải «cố ý»',
    viec: 'QUYẾT ĐỊNH ĐÃ ĐỀ NGHỊ 30/08 (mũi WINDOWS): bản Windows **ẨN HẲN** workspace MiniMax, không hiện tab rồi báo lỗi. Vì sao: engine h3 là Metal/MPSGraph (xem Makefile của bridge) — không có bản Windows, không có đường thay thế; một tab hiện ra chỉ để nói «máy bạn không chạy được» là 268 GB kỳ vọng đặt sai chỗ, và mọi nút trong đó đều là nút chết. Thi công thuộc mũi UI (`app/src/App.tsx` + `app/src/minimax/**`): cổng đăng ký workspace theo `cfg!/platform`, và bỏ luôn `binaries/sky-h3-bridge` khỏi `externalBin` của tauri.conf.json cho bản Windows (xem mục CẤU HÌNH ĐÓNG GÓI cuối gate này). Ghi lại ở docs/BO-CAI-WINDOWS.md §3.4' },

  // ── ③ Telemetry: cùng DANH SÁCH đường hệ thống đã xét, thêm ba mục sau khi vá lỗ `/bin/` ──
  { file: 'app/src/lib/telemetry.ts', luat: 'duong-cung', mau: "'/bin/'", ket_luan: 'no',
    ly_do: 'cùng danh sách trên (lọc đường hệ thống khỏi log)', viec: 'cùng việc trên' },
  { file: 'app/src/lib/telemetry.ts', luat: 'duong-cung', mau: "'/sbin/'", ket_luan: 'no',
    ly_do: 'cùng danh sách trên', viec: 'cùng việc trên' },
  { file: 'app/src/lib/telemetry.ts', luat: 'duong-cung', mau: "'/etc/'", ket_luan: 'no',
    ly_do: 'cùng danh sách trên', viec: 'cùng việc trên' },

  // ── ④ Luật bắt oan trong vùng mới mở ──────────────────────────────────────────────────────
  { file: 'app/scripts/gen_lut_thumbs.py', luat: 'noi-chuoi', mau: 'ids.append(f"{gdir}/{name}")', ket_luan: 'khong-phai-loi',
    ly_do: 'dựng ID của LUT (`<nhóm>/<tên>`) cho manifest — cùng một quy ước khoá với LutPanel.tsx và `rec["id"]` của service.py ở trên. Đường thật trên đĩa ghép bằng pathlib ở chỗ khác' },
  { file: 'app/scripts/retouch/chrome/chay-do-clip.mjs', luat: '*', mau: "darwin: '/Applications/Google Chrome.app", ket_luan: 'khong-phai-loi',
    ly_do: 'một hàng của bảng `CHROME_THEO_HE` — bảng có sẵn hàng `win32` (Program Files) và `CHROME_BIN` đè được cả bảng; Windows chạy đúng hàng của nó' },
  { file: 'app/scripts/retouch/chrome/chay-do-clip.mjs', luat: '*', mau: "linux: '/usr/bin/google-chrome'", ket_luan: 'khong-phai-loi',
    ly_do: 'cùng bảng `CHROME_THEO_HE` ở trên — hàng của Linux, không phải đường nướng cứng cho mọi hệ' },
  { file: 'app/scripts/sdcpp/check-image-input.ts', luat: 'duong-cung', mau: '/tmp/staged-', ket_luan: 'khong-phai-loi',
    ly_do: 'giá trị TRẢ VỀ của một `invoke` giả trong gate: đường dẫn chỉ đi qua bộ đếm «file tạm nào đã được dọn», không file nào được mở hay ghi' },
  { file: 'app/scripts/sdcpp/check-image-input.ts', luat: 'duong-cung', mau: "'/tmp/raw.png'", ket_luan: 'khong-phai-loi',
    ly_do: 'cùng `invoke` giả ở dòng trên — tên ảnh thô giả để soát thứ tự dọn' },
  { file: 'app/scripts/tim-git.mjs', luat: '*', mau: '/Applications/Xcode.app/Contents/Developer/usr/bin/git', ket_luan: 'khong-phai-loi',
    ly_do: 'ứng viên DỰ PHÒNG, chỉ thử sau `SKY_GIT` và `git` trên PATH; trên Windows lời gọi thử trượt im lặng và `git` của PATH đã thắng từ trước' },
  { file: 'app/scripts/tim-git.mjs', luat: '*', mau: '/Library/Developer/CommandLineTools/usr/bin/git', ket_luan: 'khong-phai-loi',
    ly_do: 'cùng danh sách ứng viên dự phòng ở dòng trên' },
  { file: 'app/scripts/tukiem/_manhinh.mjs', luat: 'lenh-macos', mau: "spawnSync('open', ['-a', appPath]", ket_luan: 'co-y',
    ly_do: 'bàn đo hiệu suất lái CHÍNH bản `.app` macOS (đưa cửa sổ lên trước để WKWebView composite) — không có bản Windows của bàn đo này' },
  { file: 'app/scripts/do-khuon.js', luat: 'duong-cung', mau: '/tmp/do-khuon/IMG_', ket_luan: 'khong-phai-loi',
    ly_do: 'đường dẫn GIẢ của hai ảnh không tồn tại, nạp vào store để máy đo khuôn có gì mà đo — cùng hạng với `ban-can.tsx` ở trên. Máy đo chạy TRONG TRÌNH DUYỆT trên app đang sống và không đọc một byte nào từ đĩa; đây là khoá ảnh, không phải đường dẫn sẽ mở' },
];

/* ────────────────────────────────────────────────────────────────────────────────────────
   ĐỌC CÂY THƯ MỤC
   ──────────────────────────────────────────────────────────────────────────────────────── */

function duyet(goc, duoi, ra, nong = false) {
  let items;
  try {
    items = fs.readdirSync(goc, { withFileTypes: true });
  } catch {
    return; // vùng chưa tồn tại (máy vừa giải nén mã) — không phải lỗi của gate
  }
  for (const it of items) {
    if (it.name.startsWith('.')) continue;
    const p = path.join(goc, it.name);
    if (it.isDirectory()) {
      if (nong || BO_QUA_THU_MUC.has(it.name)) continue; // `nong`: chỉ lấy file ngay tại gốc
      duyet(p, duoi, ra);
    } else if (duoi.some((d) => it.name.endsWith(d)) && p !== TOI) {
      ra.push(p);
    }
  }
}

const tuongDoi = (p) => path.relative(ROOT, p).split(path.sep).join('/');

/* ────────────────────────────────────────────────────────────────────────────────────────
   BỎ CHÚ THÍCH — đường dẫn trong chú thích là VĂN, không phải mã sẽ chạy
   ──────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Trả mảng cờ «dòng này là chú thích». Máy trạng thái thật chứ không `startsWith('//')`: khối
 * `/** … *\/` của dự án này dài hàng chục dòng và phần lớn KHÔNG mở đầu bằng dấu `*`, nên phép
 * thử theo ký tự đầu dòng bỏ sót gần hết — lượt chạy đầu tiên của gate báo 149 «phải sửa» mà
 * quá nửa là chữ trong chú thích.
 */
function danhDauChuThich(dong, ext) {
  const co = new Array(dong.length).fill(false);
  if (ext === '.py') {
    let trongDoc = null; // dấu docstring đang mở: `"""` hoặc `'''`
    for (let i = 0; i < dong.length; i += 1) {
      const l = dong[i];
      if (trongDoc) {
        co[i] = true;
        if (l.includes(trongDoc)) trongDoc = null;
        continue;
      }
      const m = l.match(/("""|''')/);
      if (m) {
        const sau = l.slice(l.indexOf(m[1]) + 3);
        co[i] = true;
        if (!sau.includes(m[1])) trongDoc = m[1];
        continue;
      }
      co[i] = l.trim().startsWith('#');
    }
    return co;
  }
  // `.sh` VÀ Makefile: cùng dùng `#`. Makefile vào đây từ 30/08 (vùng `app/native`) — `path.extname`
  // của một file tên trần «Makefile» trả chuỗi RỖNG, nên không gắn nó vào nhánh này thì mọi dòng
  // chú thích của nó bị đọc là mã và gate kêu oan ngay dòng đầu tiên.
  if (ext === '.sh' || ext === '.mk') {
    for (let i = 0; i < dong.length; i += 1) co[i] = dong[i].trim().startsWith('#');
    return co;
  }
  let trongKhoi = false;
  for (let i = 0; i < dong.length; i += 1) {
    const l = dong[i];
    if (trongKhoi) {
      co[i] = true;
      if (l.includes('*/')) trongKhoi = false;
      continue;
    }
    const t = l.trim();
    if (t.startsWith('//')) { co[i] = true; continue; }
    const mo = l.indexOf('/*');
    if (mo >= 0) {
      // Mã đứng TRƯỚC dấu mở khối thì dòng này vẫn là mã — chỉ đánh dấu khi cả dòng là chú thích.
      co[i] = l.slice(0, mo).trim().length === 0;
      if (!l.includes('*/', mo + 2)) trongKhoi = true;
    }
  }
  return co;
}

/* ────────────────────────────────────────────────────────────────────────────────────────
   NHẬN DIỆN «ĐÃ CÓ NHÁNH» — phần khiến gate này khác một lệnh grep
   ──────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Với một file Rust, trả:
 *   · `vungNen[i]`  — dòng i đã nằm trong MỘT cổng nền nào đó; `'co-nhanh'` khi cổng ấy có
 *     đường cho hệ khác, `'thieu-nhanh'` khi là `#[cfg(target_os = "macos")]` trơ trọi.
 *   · `vungTest[i]` — dòng i nằm trong `#[cfg(test)]`.
 *   · `moc`         — các `#[cfg(target_os = "macos")]` chính, để báo cáo riêng.
 *
 * BA LOẠI CỔNG ĐƯỢC NHẬN, và phải nhận đủ cả ba thì gate mới hết kêu oan:
 *   ① `#[cfg(unix)]` / `#[cfg(windows)]` / `#[cfg(not(target_os = "macos"))]` / `any(...)`…
 *      — bất cứ cfg nào NHẮC TỚI nền mà không phải macos-trơ-trọi: bên trong nó, một đường
 *      `/usr/...` là đúng chỗ, không phải giả định.
 *   ② `#[cfg(target_os = "macos")]` có item CÙNG TÊN dưới một cfg khác — khuôn song sinh mà cả
 *      `lib.rs`, `vongdoi.rs`, `download.rs` đang dùng.
 *   ③ `if cfg!(target_os = "…")` — cổng lúc CHẠY chứ không lúc biên dịch (`interpreter()` của
 *      `lib.rs` chọn ứng viên Python kiểu này). Không nhận loại này thì cả nhánh else của nó
 *      bị đọc là mã macOS trần.
 *
 * Phạm vi tính bằng ĐẾM NGOẶC từ dòng khai báo — không cần parser Rust: mọi item ở đây đều mở
 * `{` trên dòng khai báo hoặc dòng kế và đóng ở cột 0, khuôn rustfmt.
 */
function ratRust(noiDung) {
  const dong = noiDung.split('\n');
  const n = dong.length;
  const vungNen = new Array(n).fill(null);
  const vungTest = new Array(n).fill(false);
  const moc = [];

  const laCfgMacos = (l) => /#\[cfg\(\s*target_os\s*=\s*"macos"\s*\)\]/.test(l);
  const laCfgNen = (l) => /#\[cfg(_attr)?\([^)]*(target_os|target_family|\bunix\b|\bwindows\b)/.test(l);
  const tenItem = (l) => l.match(/\b(?:fn|const|static|struct|enum|type|mod)\s+(\w+)/)?.[1] ?? null;

  /**
   * Từ dòng `khai` (bỏ `boQua` ký tự đầu), đếm ngoặc tới khi cân bằng; item một dòng thì dừng ở
   * dấu `;`. `boQua` tồn tại cho dòng `} else {`: không cắt bỏ dấu `}` của khối trước thì bộ đếm
   * âm ngay ký tự đầu và trả về chính dòng ấy — một vòng lặp vô tận rất khó thấy.
   */
  const phamVi = (khai, boQua = 0) => {
    let sau = 0;
    let daMo = false;
    for (let j = khai; j < n; j += 1) {
      const s = j === khai ? dong[j].slice(boQua) : dong[j];
      for (const ch of s) {
        if (ch === '{') { sau += 1; daMo = true; } else if (ch === '}') sau -= 1;
      }
      if (daMo && sau <= 0) return j;
      if (!daMo && /;\s*$/.test(s)) return j;
    }
    return n - 1;
  };

  /* Lượt 1: tên mọi item khai báo dưới một cfg KHÔNG-phải-macos-trơ-trọi — tra O(1) ở lượt 2. */
  const coBanKhac = new Set();
  for (let i = 0; i < n; i += 1) {
    if (!/#\[cfg\(/.test(dong[i]) || laCfgMacos(dong[i])) continue;
    for (let j = i + 1; j < Math.min(i + 5, n); j += 1) {
      const t = tenItem(dong[j]);
      if (t) { coBanKhac.add(t); break; }
    }
  }

  /* Lượt 2: attribute — `#[cfg(test)]`, `#[cfg(macos)]`, và mọi cổng nền khác. */
  for (let i = 0; i < n; i += 1) {
    const laTest = /#\[cfg\(\s*test\s*\)\]/.test(dong[i]);
    const laNen = laCfgNen(dong[i]);
    if (!laTest && !laNen) continue;

    let khai = -1;
    let ten = null;
    for (let j = i + 1; j < Math.min(i + 6, n); j += 1) {
      if (dong[j].trim().startsWith('#[')) continue;
      khai = j;
      ten = tenItem(dong[j]);
      break;
    }
    if (khai < 0) continue;
    const ketThuc = phamVi(khai);

    if (laTest) {
      for (let j = i; j <= ketThuc; j += 1) vungTest[j] = true;
      continue;
    }
    /* Attribute đứng ngay trước một `{` trần là KHỐI BẢO VỆ bên trong hàm (`lib.rs` kiểm
       framework 3.12 trước khi spawn). Nó chỉ THÊM một phép kiểm cho macOS; thiếu nó thì Windows
       chạy tiếp bình thường — đúng hành vi mong muốn, không cần nhánh else. */
    const laKhoi = dong[khai].trim() === '{';
    const macosTro = laCfgMacos(dong[i]);
    const loai = !macosTro || laKhoi || (ten && coBanKhac.has(ten)) ? 'co-nhanh' : 'thieu-nhanh';
    for (let j = i; j <= ketThuc; j += 1) if (!vungNen[j]) vungNen[j] = loai;
    if (macosTro) {
      moc.push({ dong: i + 1, ten: ten ?? (laKhoi ? '(khối bảo vệ trong hàm)' : '?'), loai });
    }
  }

  /* Lượt 3: cổng lúc chạy `if cfg!(target_os = …) { … } else { … }` — lấy cả nhánh else, nên
     đếm ngoặc từ dòng `if` và đi tiếp chừng nào dòng đóng còn dính `else`. */
  for (let i = 0; i < n; i += 1) {
    if (!/\bcfg!\(\s*target_os\s*=/.test(dong[i])) continue;
    let ketThuc = phamVi(i);
    // Nối các nhánh `} else if … {` / `} else {` cho tới hết chuỗi.
    for (let vong = 0; vong < 8 && /\}\s*else\b/.test(dong[ketThuc]); vong += 1) {
      const tiep = phamVi(ketThuc, dong[ketThuc].indexOf('else'));
      if (tiep <= ketThuc) break;
      ketThuc = tiep;
    }
    for (let j = i; j <= ketThuc; j += 1) if (!vungNen[j]) vungNen[j] = 'co-nhanh';
  }

  return { vungNen, vungTest, moc };
}

/**
 * Python: một dòng là «đã có nhánh» khi trong 14 dòng phía trên có cổng `sys.platform` —
 * `== "darwin"` mở nhánh riêng, hoặc `!= "darwin"` chặn trước rồi return.
 */
function pyDuocChan(dong, i) {
  const quanh = dong.slice(Math.max(0, i - 14), i + 1).join('\n');
  return /sys\.platform\s*(==|!=)\s*["']darwin["']|sys\.platform\.startswith\(["']win/.test(quanh);
}

/** Python: dòng nằm sau `if __name__ == "__main__":` là mã chạy tay, không phải mã sản xuất. */
function pyMocMain(dong) {
  const i = dong.findIndex((l) => /^if __name__\s*==\s*["']__main__["']/.test(l));
  return i < 0 ? Number.POSITIVE_INFINITY : i;
}

/**
 * File có phải mã PHÉP THỬ (không đi theo bản cài) hay không.
 *
 * CẨN THẬN VỚI `check-*.mjs` NGAY DƯỚI `app/scripts`: chúng KHÔNG phải phép thử mà là CỔNG DỰNG —
 * `check-engine-payload.mjs` chạy trong `beforeBuildCommand` của tauri.conf.json, nên một cái tên
 * sidecar sai trong đó chặn đứng bản dựng Windows. Bản đầu của gate này xếp nhầm nó vào rổ phép
 * thử và suýt để lọt đúng chỗ đau nhất. Chỉ các gate NẰM TRONG thư mục workspace
 * (`cut/`, `download/`, `retouch/`, `shell/`) mới là mã dựng dữ liệu giả để thử.
 */
function laFilePhepThu(rel) {
  // `tests.rs` (30/08): `watermark/tests.rs` là THÂN của `#[cfg(test)] mod tests;` khai ở
  // `watermark.rs` (`#[cfg(test)] mod tests;` gần cuối file). Cờ cfg nằm ở FILE CHA, nên `ratRust` đọc file con không thấy gì và xếp
  // mọi dòng vào «mã sản xuất» — kể cả dãy chuỗi tấn công `"/etc/hosts"` của một đối chứng âm.
  // Một file tên trần `tests.rs` trong cây Rust không có nghĩa nào khác.
  return /(?:^|\/)tests\.rs$/.test(rel)
    || /(?:^|\/)engine\/tests\//.test(rel)
    || /(?:^|\/)scripts\/(?:cut|download|retouch|shell|minimax)\/[\w.-]+\.(?:ts|tsx|mjs)$/.test(rel)
    || /(?:^|\/)verify-[\w.-]+\.(?:ts|tsx|mjs)$/.test(rel)
    || /(?:^|\/)test_[\w]+\.py$/.test(rel)
    || /\.test\.(?:ts|tsx)$/.test(rel);
}

/* ────────────────────────────────────────────────────────────────────────────────────────
   QUÉT
   ──────────────────────────────────────────────────────────────────────────────────────── */

/** @type {{file:string,dong:number,luat:string,van:string,ro:string,ly_do?:string,viec?:string}[]} */
const phatHien = [];
const daDung = new Set(); // index DA_XET đã khớp — để bắt dòng mồ côi

function daXet(fileRel, luat, van) {
  for (let i = 0; i < DA_XET.length; i += 1) {
    const e = DA_XET[i];
    /* HAI CÁCH KHAI ĐỊA CHỈ (thêm 09/09):
       · `file` — khớp CHÍNH XÁC một file, như xưa. Mặc định, và là cách nên dùng.
       · `thuMuc` — khớp mọi file dưới một thư mục. Sinh ra sau khi cùng MỘT khuôn phải khai lẻ
         bốn lượt cho tám file bàn đo; lượt thứ tư là lúc bảng bắt đầu mục ruỗng bằng bản mẫu.
       Dòng `thuMuc` BẮT BUỘC có `mau`: không có nó thì một dòng sẽ miễn trừ TRỌN thư mục, tức
       đúng thứ cổng này sinh ra để chặn. Có `mau` thì nó chỉ miễn đúng chuỗi đã xét, ở đúng
       nhóm file có cùng một lý do vật lý. */
    if (e.thuMuc) {
      if (!e.mau) continue;                       // cấm khai thư mục mà không nói rõ chuỗi nào
      if (!fileRel.startsWith(e.thuMuc)) continue;
    } else if (e.file !== fileRel) continue;
    if (e.luat !== '*' && e.luat !== luat) continue;
    if (e.mau && !van.includes(e.mau)) continue;
    daDung.add(i);
    return e;
  }
  return null;
}

function them(fileRel, soDong, luat, van, roMacDinh) {
  const e = daXet(fileRel, luat, van);
  phatHien.push({
    file: fileRel,
    dong: soDong,
    luat,
    van: van.trim().slice(0, 140),
    ro: e ? e.ket_luan : roMacDinh,
    ly_do: e?.ly_do,
    viec: e?.viec,
  });
}

for (const { goc, duoi, nong } of VUNG) {
  const files = [];
  duyet(goc, duoi, files, nong);
  files.sort();
  for (const file of files) {
    const rel = tuongDoi(file);
    // Makefile không có phần mở rộng — quy về `.mk` để bộ bỏ chú thích nhận ra nó dùng dấu `#`.
    const ext = path.extname(file) || (path.basename(file) === 'Makefile' ? '.mk' : '');
    const noiDung = fs.readFileSync(file, 'utf8');
    const dong = noiDung.split('\n');
    const chuThich = danhDauChuThich(dong, ext);
    const filePhepThu = laFilePhepThu(rel);
    const mocMain = ext === '.py' ? pyMocMain(dong) : Number.POSITIVE_INFINITY;
    const rust = ext === '.rs' ? ratRust(noiDung) : null;

    /** Rổ mặc định của một dòng: phép thử thì không chặn đường, mã macOS-only có song sinh thì xanh. */
    const roCua = (i) => {
      if (filePhepThu) return 'phep-thu';
      if (rust?.vungTest[i]) return 'phep-thu';
      if (ext === '.py' && i >= mocMain) return 'phep-thu';
      const v = rust?.vungNen[i];
      if (v === 'co-nhanh') return 'co-nhanh';
      if (v === 'thieu-nhanh') return 'phai-sua';
      if (ext === '.py' && pyDuocChan(dong, i)) return 'co-nhanh';
      return 'phai-sua';
    };

    for (let i = 0; i < dong.length; i += 1) {
      const l = dong[i];
      const soDong = i + 1;

      if (SIDECAR_DARWIN.test(l)) {
        // Chú thích cũng tính: chú thích chỉ sai tên file là chỉ sai đường cho người sau.
        them(rel, soDong, 'sidecar-darwin', l, chuThich[i] ? 'co-nhanh' : roCua(i));
      }
      if (chuThich[i]) continue;          // các luật còn lại chỉ soi mã CHẠY được
      if (/^#!/.test(l.trim())) continue; // shebang: `#!/usr/bin/env` là khuôn Unix chuẩn, không phải đường dẫn app mở

      if (DUONG_CUNG.test(l)) them(rel, soDong, 'duong-cung', l, roCua(i));
      if (THU_MUC_MACOS.test(l)) them(rel, soDong, 'thu-muc-macos', l, roCua(i));
      if (LENH_MACOS.test(l)) them(rel, soDong, 'lenh-macos', l, roCua(i));
      if (API_POSIX.test(l)) them(rel, soDong, 'api-posix', l, roCua(i));

      const noi = ext === '.rs' ? NOI_CHUOI_RS : ext === '.py' ? NOI_CHUOI_PY : NOI_CHUOI_TS;
      const mNoi = l.match(noi);
      if (mNoi && MUI_DUONG.test(mNoi[0])) them(rel, soDong, 'noi-chuoi', l, roCua(i));

      if (ext === '.py' && /sys\.platform\s*==\s*["']darwin["']/.test(l)) {
        them(rel, soDong, 'py-darwin', l, roCua(i));
      }
    }

    for (const m of rust?.moc ?? []) {
      if (rust.vungTest[m.dong - 1]) continue;
      them(rel, m.dong, 'cfg-macos', `#[cfg(target_os = "macos")] → ${m.ten}`,
        m.loai === 'co-nhanh' ? 'co-nhanh' : 'phai-sua');
    }
  }
}

/* ────────────────────────────────────────────────────────────────────────────────────────
   CẤU HÌNH ĐÓNG GÓI — phần KHÔNG phải mã, nhưng chặn bản dựng Windows sớm nhất
   ──────────────────────────────────────────────────────────────────────────────────────── */

/**
 * VÌ SAO PHẢI SOI HAI FILE JSON (mũi WINDOWS, 30/08).
 *
 * Mọi luật ở trên quét MÃ. Nhưng hai chỗ chặn đường bản Windows sớm nhất lại không phải mã:
 *
 *   ① `tauri.conf.json` → `bundle.externalBin`. Tauri đòi MỖI mục có một file mang đúng hậu tố
 *      target triple của máy đang dựng. Ngày 28/08 mục `binaries/sky-h3-bridge` được thêm vào —
 *      mà bridge ấy link `-framework Metal` (xem `app/native/h3-bridge/Makefile`), nên trên
 *      Windows KHÔNG THỂ có `sky-h3-bridge-x86_64-pc-windows-msvc.exe`. `tauri build` sẽ dừng
 *      trước cả dòng Rust đầu tiên, với một câu không nhắc chữ «Metal» nào. Người dựng bản
 *      Windows phải BIẾT TRƯỚC điều này, không phải phát hiện ở phút thứ 90.
 *
 *   ② `package.json` → `scripts`. npm trên Windows chạy thân script bằng **cmd.exe**, không
 *      phải sh. Tám script hiện dùng cú pháp POSIX (`if test -f …; then … fi`, `bash …`) hoặc
 *      nướng cứng `../engine/.venv/bin/python` (Windows là `.venv\Scripts\python.exe`). Chúng
 *      KHÔNG đỏ trên máy Mac và không có gate nào đọc `package.json`, nên chúng sẽ đỏ lần đầu
 *      tiên đúng vào lúc người bên kia chạy `npm run check:tatca` để nghiệm thu — tức lúc tệ
 *      nhất, khi không còn biết cái nào hỏng vì Windows và cái nào hỏng vì mình vừa sửa.
 *
 * CÁCH LÀM: cùng khuôn `DA_XET` — mỗi mục macOS-only phải có MỘT DÒNG khai nó, kèm việc Windows
 * sẽ làm gì. Mục nào KHÔNG được khai thì gate ĐỎ. Nghĩa là: thêm một sidecar thứ sáu, hay một
 * script `bash` mới, là gate bắt người thêm phải trả lời «trên Windows cái này thành gì» ngay
 * hôm ấy — chứ không để câu hỏi đó rơi vào người kế nhiệm sáu tháng sau.
 */

/** Dấu hiệu một thân script npm chỉ chạy được dưới shell POSIX. */
const VO_SHELL_POSIX = [
  [/\bif\s+test\s+/, 'cú pháp `if test …; then … fi` — cmd.exe của Windows không hiểu'],
  [/(?:^|\s|&&\s*)bash\s+/, 'gọi `bash` — máy Windows sạch không có bash trên PATH'],
  [/\.venv\/bin\//, 'nướng cứng `.venv/bin/` — trên Windows venv là `.venv\\Scripts\\python.exe`'],
];

/**
 * Sổ khai cho cấu hình đóng gói. Khoá = `<nơi>` + `<tên mục>`; `viec` bắt buộc — một dòng khai
 * mà không nói Windows làm gì thì chỉ là chữ «biết rồi» trá hình.
 */
const DONG_GOI_DA_XET = [
  // ── externalBin ───────────────────────────────────────────────────────────────────────────
  { noi: 'externalBin', ten: 'binaries/ffmpeg',
    viec: 'thay bằng `ffmpeg-x86_64-pc-windows-msvc.exe` bản GPL v3 đầy đủ như bản Mac (có libx264 + libmp3lame + h264_mf — thiếu libx264 là mất nấc mềm cuối của thang encoder Cut). BO-CAI-WINDOWS §3.2' },
  { noi: 'externalBin', ten: 'binaries/ffprobe',
    viec: 'cùng bộ với ffmpeg — `ffprobe-x86_64-pc-windows-msvc.exe`' },
  { noi: 'externalBin', ten: 'binaries/yt-dlp',
    viec: '`yt-dlp-x86_64-pc-windows-msvc.exe` từ release chính chủ (bản .exe, không phải gói PyInstaller macOS)' },
  { noi: 'externalBin', ten: 'binaries/deno',
    viec: '`deno-x86_64-pc-windows-msvc.exe` từ release deno' },
  { noi: 'externalBin', ten: 'binaries/whisper-cli',
    viec: 'CÓ bản Windows — whisper.cpp dựng được bằng CMake trên Windows (CPU, hoặc CUDA/Vulkan nếu máy có). Bản Mac hiện tại dựng với Metal nhúng shader (`-DGGML_METAL_EMBED_LIBRARY=ON`), Windows phải bỏ cờ Metal và thay bằng backend khác — xem `app/src-tauri/binaries/build-whisper-macos.sh` để biết bộ cờ gốc rồi soạn bản `-windows`. Model `.bin` KHÔNG vào bộ cài (tải riêng, theo lệ MiniMax) nên không có gì phải chuyển. Đặt tên `whisper-cli-x86_64-pc-windows-msvc.exe`. BO-CAI-WINDOWS §3.2' },
  { noi: 'externalBin', ten: 'binaries/sd-cli',
    viec: 'CÓ bản Windows nhưng KHÁC BACKEND — stable-diffusion.cpp dựng được trên Windows, chỉ là Metal KHÔNG TỒN TẠI ở đó. Bản Mac hiện tại dựng bằng `app/dong-goi-sdcpp.sh` với `-DSD_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON`; bản Windows phải bỏ hai cờ ấy và lấy tài sản phát hành sẵn win-cuda12-x64 hoặc win-vulkan-x64 (hoặc dựng lại với `-DSD_CUDA=ON`/`-DSD_VULKAN=ON`). ⚠️ Cùng lượt phải soạn lại CỔNG METAL của gate `check:sdcpp:bundle`: nó soi `ggml_backend_metal_init` + `Metal.framework`, ba phép ấy sẽ đỏ oan trên Windows và phải đổi sang dấu vết backend tương ứng. Trọng số FLUX.2-klein-4B (6,97 GB) KHÔNG vào bộ cài (tải riêng, lệ MiniMax) nên không có gì phải chuyển. Đặt tên `sd-cli-x86_64-pc-windows-msvc.exe`. BO-CAI-WINDOWS §3.2' },
  { noi: 'externalBin', ten: 'binaries/llama-server',
    viec: 'Windows build uses a different backend (CPU or Vulkan; no Metal). A stock release asset is not enough: build the pinned tag (`binaries/llama-server.lock.json`) plus `app/src-tauri/binaries/llama-server.patch`, which stops the server reading config.ini. `check:bundle` rejects an unpatched binary. Name it `llama-server-x86_64-pc-windows-msvc.exe`. The Qwen3-4B model is not in the installer (it lives in the image-generation store). BO-CAI-WINDOWS §3.2' },
  { noi: 'externalBin', ten: 'binaries/sky-h3-bridge',
    viec: 'KHÔNG THỂ CÓ TRÊN WINDOWS — bridge link Metal/MPSGraph/Accelerate (app/native/h3-bridge/Makefile). Bản Windows phải **BỎ HẲN** mục này khỏi externalBin, nếu không `tauri build` dừng ngay với lỗi «binary not found» không nhắc chữ Metal nào. Đi kèm: ẩn workspace MiniMax (xem dòng SettingsPanel.tsx trong DA_XET)' },

  // ── resources ─────────────────────────────────────────────────────────────────────────────
  { noi: 'resources', ten: 'engine-payload',
    viec: 'payload phải là bản Windows (python.exe + wheel win-amd64) — BO-CAI-WINDOWS §3.1, VIỆC CHÍNH chưa ai làm' },
  { noi: 'resources', ten: '../../vendor/luts',
    viec: 'không có gì riêng hệ — file .cube thuần dữ liệu, chép nguyên' },
  { noi: 'resources', ten: 'resources/sdcpp',
    viec: 'chỉ chứa LICENSE (MIT của stable-diffusion.cpp) — thuần chữ, KHÔNG có gì riêng hệ, chép nguyên sang bản Windows. Notice MIT phải đi kèm bản cài dù backend là Metal hay CUDA/Vulkan' },
  { noi: 'resources', ten: 'resources/llama',
    viec: 'chỉ chứa LICENSE MIT của llama.cpp + nlohmann/json + cpp-httplib — thuần chữ, KHÔNG riêng hệ, chép nguyên sang bản Windows' },
  { noi: 'resources', ten: 'resources/whisper',
    viec: 'model VAD Silero dạng ggml (ggml-silero-v6.2.0.bin, 885 KB, 04/09) — file dữ liệu thuần, KHÔNG riêng hệ; chép nguyên sang bản Windows, whisper-cli bản Windows đọc cùng định dạng (--vad -vm)' },
  { noi: 'resources', ten: 'resources/h3',
    viec: 'chỉ chứa `h3_shaders.metal` (200 KB shader Metal) + LICENSE. Bỏ hẳn khỏi bản Windows cùng lượt với sky-h3-bridge' },

  // ── các khoá khác của bundle ──────────────────────────────────────────────────────────────
  { noi: 'bundle', ten: 'targets',
    viec: 'hiện `["app"]` (macOS đóng DMG bằng script ngoài). Bản Windows KHÔNG sửa conf — truyền `--bundles nsis` lúc build, đúng như BO-CAI-WINDOWS đã chốt' },
  { noi: 'bundle', ten: 'macOS',
    viec: 'khối riêng macOS (minimumSystemVersion, signingIdentity, `files` chép plugin yt-dlp vào Resources). Windows đã có khối `windows` cạnh nó; plugin TikTok chưa lên được Windows — BO-CAI-WINDOWS §3.3' },

  // ── package.json scripts ──────────────────────────────────────────────────────────────────
  { noi: 'scripts', ten: 'desktop:dmg',
    viec: 'đường phát hành RIÊNG của macOS (make-dmg.sh). Bản Windows cần `desktop:nsis` riêng — không sửa script này cho chạy hai hệ' },
  { noi: 'scripts', ten: 'check:minimax:h3-preflight',
    viec: 'khám máy trước khi build h3-metal — macOS/Apple Silicon only, cùng lẽ với sky-h3-bridge. Bản Windows không có gate này' },
  { noi: 'scripts', ten: 'check:cut:args:sidecar',
    viec: 'ĐỔI SANG NODE: `if test -f … ; then … fi` chết dưới cmd.exe. Chuyển phần dò sidecar vào chính `verify-cut.ts` (nó tự bỏ qua khi thiếu file), rồi thân script chỉ còn một lệnh `tsx` — chạy được cả hai hệ' },
  { noi: 'scripts', ten: 'check:cut:render-that',
    viec: 'cùng cách chữa dòng trên — đưa phép dò sidecar vào `verify-render-that.ts`' },
  { noi: 'scripts', ten: 'check:doc-treo',
    viec: 'nướng cứng `../engine/.venv/bin/python`. Chữa MỘT LẦN cho cả NĂM script python: thêm `app/scripts/py.mjs` trả đúng đường theo hệ (`bin/python` ↔ `Scripts\\python.exe`) rồi gọi `node scripts/py.mjs <file test>`' },
  { noi: 'scripts', ten: 'check:xuat:cheolo', viec: 'cùng cách chữa `check:doc-treo`' },
  { noi: 'scripts', ten: 'check:baomat', viec: 'cùng cách chữa `check:doc-treo` (gate bảo mật chạy pytest test_cors_policy.py qua `../engine/.venv/bin/python`)' },
  // 30/08 (mũi F0): `test_browse.py` có sẵn từ 22/08 nhưng MỒ CÔI — không nằm trong package.json
  // nên `check:tatca` không chạy nó, tức hành vi của `/browse` không có máy nào canh. Nay đã
  // thành gate; nó thừa hưởng đúng món nợ Windows của bốn script python kia, không thêm nợ mới.
  /* 12/09 — SÁU khoá mới của lượt «14 phát hiện» thừa hưởng ĐÚNG món nợ Windows ấy, không thêm
     nợ mới: cả sáu chỉ gọi một script Python qua `../engine/.venv/bin/python`, thân bài thuần
     Python. Khi `app/scripts/py.mjs` ra đời thì sáu dòng này chữa cùng một lượt với năm dòng trên.
     Ba khoá đuôi `:phachoi` là ĐỐI CHỨNG ĐỎ chạy tay, CỐ Ý không mang tiền tố `check:` (cổng cha
     nhặt mọi khoá `check:*`, mà ba cái này luôn đỏ theo thiết kế). */
  { noi: 'scripts', ten: 'check:raw:giaima', viec: 'cùng cách chữa `check:doc-treo` — giải mã RAW bằng `rawpy`, thuần Python' },
  { noi: 'scripts', ten: 'check:gpu:congtac', viec: 'cùng cách chữa `check:doc-treo` — soi công tắc GPU màu, thuần Python' },
  { noi: 'scripts', ten: 'check:xuat:songsong', viec: 'cùng cách chữa `check:doc-treo` — đo thông lượng xuất lô, thuần Python' },
  { noi: 'scripts', ten: 'raw:giaima:phachoi', viec: 'cùng cách chữa `check:doc-treo` — đối chứng đỏ chạy tay của `check:raw:giaima`' },
  { noi: 'scripts', ten: 'gpu:congtac:phachoi', viec: 'cùng cách chữa `check:doc-treo` — đối chứng đỏ chạy tay của `check:gpu:congtac`' },
  { noi: 'scripts', ten: 'xuat:songsong:phachoi', viec: 'cùng cách chữa `check:doc-treo` — đối chứng đỏ chạy tay của `check:xuat:songsong`' },
  { noi: 'scripts', ten: 'check:browse', viec: 'cùng cách chữa `check:doc-treo` — thuần Python, không có gì riêng macOS trong thân bài (chỉ dựng thư mục tạm + symlink; `os.symlink` chạy trên Windows 10 khi bật Developer Mode, nếu không thì bọc phép symlink bằng `pytest.skip` tương đương)' },
  { noi: 'scripts', ten: 'check:wm:hao', viec: 'cùng cách chữa `check:doc-treo`' },
  // 10/09 · gói A (WM-01): pool 2 session ORT so pixel với đường tuần tự — cùng khuôn `check:wm:hao`.
  { noi: 'scripts', ten: 'check:wm:pool', viec: 'cùng cách chữa `check:doc-treo` — thuần Python + numpy, model giả; `SKY_WM_THAT=1` mới đụng ONNX' },
  { noi: 'scripts', ten: 'check:cheo-cay', viec: 'cùng cách chữa `check:doc-treo` (script này gọi python BA lần)' },
  // ── 09/09 · hai cổng mới của lượt trả sổ nợ đêm ──────────────────────────────────────────
  { noi: 'scripts', ten: 'check:bienghi',
    viec: 'cùng cách chữa `check:doc-treo` — pytest thuần trên `test_bien_request_ghi.py`, chỉ đường gọi venv phải đổi sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'do:rt01',
    viec: 'BÀN ĐO chạy tay (không nằm trong `check:tatca`) — memo K=1 của `subject_alpha`. Cùng cách chữa `check:doc-treo`; ngoài ra cần ảnh 8k trong «Asset Use For Testing», thứ máy Windows sẽ phải có bản riêng' },
  { noi: 'scripts', ten: 'do:chammu',
    viec: 'CÔNG CỤ chạy tay (không nằm trong `check:tatca`) — bàn chấm mù A/B `engine/bench/cham_mu.py` (HM-AI-17 + HM-KT-22). Cùng cách chữa `check:doc-treo` cho đường venv; hai chỗ POSIX (đỉnh RSS qua `resource`, tên sidecar ffmpeg) đã ghi ở dòng `check:bench:chammu`' },
  { noi: 'scripts', ten: 'do:sdcpp:anhvao',
    viec: 'BÀN ĐO chạy tay — img2img/mặt nạ/outpaint của sd-cli, cần trọng số 6,97 GB trên đĩa. Cùng cách chữa `check:doc-treo` cho đường venv; bản Windows còn phải đổi `sd-cli` sang `.exe` (BO-CAI-WINDOWS §3)' },
  { noi: 'scripts', ten: 'check:look:engine',
    viec: 'cùng cách chữa `check:doc-treo` — `test_makeup_looks.py` thuần Python + numpy, thân bài không có gì riêng macOS; chỉ đường gọi venv phải đổi sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:engine:payload:doichung',
    viec: 'đối chứng đỏ của `check-engine-payload.mjs` (tầng payload của `check:bundle`) — dựng một gói payload GIẢ bằng `fixture-payload-cu.sh`. Windows cần viết lại fixture ấy bằng PowerShell (`if (Test-Path …)` thay `if test …; then`), hoặc gọi qua Git Bash nếu máy dựng có. Cùng nợ với chính tầng payload engine, đang gác — BO-CAI-WINDOWS §3.1' },
  { noi: 'scripts', ten: 'check:autocrop', viec: 'cùng cách chữa `check:doc-treo` — test cắt khung tự động (04/09) thuần Python + numpy/cv2, không có gì riêng macOS trong thân bài' },
  { noi: 'scripts', ten: 'check:bodomat', viec: 'cùng cách chữa `check:doc-treo` — pytest bộ dò mặt theo khoá số mặt (HM-AI-24, 24/09); thân bài thuần Python + numpy/cv2 + MediaPipe CPU, tiến trình con gọi `sys.executable` nên bản Windows chỉ đổi đường venv. Ảnh FFHQ không nằm trong git nên các ca cần ảnh TỰ BỎ QUA khi máy không có' },
  { noi: 'scripts', ten: 'check:cull', viec: 'cùng cách chữa `check:bodomat` — pytest gợi ý lọc ảnh (HM-AI-04 · C16, 24/09); thân bài thuần Python + numpy/cv2 + MediaPipe CPU, route thật trên ThreadingHTTPServer trong tiến trình, nên bản Windows chỉ đổi đường venv. Ảnh FFHQ không nằm trong git nên các ca cần ảnh TỰ BỎ QUA khi máy không có' },
  { noi: 'scripts', ten: 'check:cut:matnanguoi', viec: 'cùng cách chữa `check:cull` — nửa JS (`tsx`, jsdom) chạy nguyên trên Windows (render thật dùng sidecar ffmpeg theo tên `-aarch64-apple-darwin`, không có thì khối ấy TỰ BỎ QUA); nửa engine là pytest `engine/tests/test_mat_na_nguoi.py` (HM-AI-27, 24/09): thân bài Python + numpy/cv2 + MediaPipe CPU, route thật trên ThreadingHTTPServer cổng 0 trong tiến trình — bản Windows chỉ đổi đường venv. Ảnh FFHQ không nằm trong git nên ca model thật TỰ BỎ QUA khi máy không có' },
  { noi: 'scripts', ten: 'check:cut:matnavat', viec: 'cùng cách chữa `check:cut:matnanguoi` — nửa JS (`tsx`, jsdom, fetch giả) chạy nguyên trên Windows; nửa engine là pytest `engine/tests/test_mat_na_vat.py` (HM-AI-15, 24/09): thân bài Python + numpy/cv2 (fixture tự dựng bằng `cv2.VideoWriter`), SAM giả cho luật bám/huỷ/kho, route thật trên ThreadingHTTPServer cổng 0 — bản Windows chỉ đổi đường venv. Trọng số SAM 2.1 nằm ngoài bản cài nên ca model thật TỰ BỎ QUA khi máy không có (không tải gì)' },
  { noi: 'scripts', ten: 'check:ai:ghep', viec: 'cùng cách chữa `check:doc-treo` — nửa JS (`tsx`) chạy nguyên trên Windows; nửa engine là pytest `engine/tests/test_ai_ghep.py` (HM-AI-09, 24/09): thân bài Python + numpy/cv2/scikit-image, máy phục vụ `ThreadingHTTPServer` cổng 0 trong tiến trình, sân tạm dựng trong `tempfile` — bản Windows chỉ đổi đường venv' },
  { noi: 'scripts', ten: 'check:bench:chammu', viec: 'cùng cách chữa `check:doc-treo` — pytest bàn chấm mù A/B (HM-AI-17 + HM-KT-22, 24/09); thân bài Python + numpy/cv2/scipy, máy phục vụ `http.server` 127.0.0.1, ca trang chạy `node` + jsdom của `app/node_modules`. Hai chỗ riêng POSIX cần đổi khi dựng Windows: đỉnh RSS của tiến trình con Retouch đọc `resource.getrusage` (Windows: `GetProcessMemoryInfo`), và tên sidecar ffmpeg `-aarch64-apple-darwin` trong `tim_ffmpeg` (chỉ dùng cho tiếng không phải WAV; PATH vẫn là cửa dự phòng). Ảnh FFHQ không nằm trong git nên ca Retouch thật TỰ BỎ QUA khi máy không có' },
  { noi: 'scripts', ten: 'check:upscale', viec: 'cùng cách chữa `check:doc-treo` — test phóng to Real-ESRGAN (04/09); bản Windows đổi backend CoreML sang CPU/DirectML, xem `retouch/upscale.py`' },
  { noi: 'scripts', ten: 'check:relight', viec: 'cùng cách chữa `check:doc-treo` — test ánh sáng 3D (04/09); thân bài thuần Python + numpy/cv2, và EP mặc định ĐÃ LÀ CPU (CoreML đo chậm hơn 4,1 lần ở model này) nên bản Windows không phải đổi backend' },
  { noi: 'scripts', ten: 'check:detect', viec: 'cùng cách chữa `check:doc-treo` — test dò vật thể YOLOX (04/09); thân bài thuần Python + numpy/cv2, và EP mặc định đã là CPU nên bản Windows không phải đổi backend' },
  { noi: 'scripts', ten: 'check:sam', viec: 'cùng cách chữa `check:doc-treo` — test chọn vùng SAM 2.1 (04/09 chiều); thân bài thuần Python + numpy/cv2, và EP mặc định đã là CPU (CoreML đo chậm gấp đôi ở encoder và NGÃ hẳn ở decoder khi gợi ý không có hộp) nên bản Windows không phải đổi backend' },
  { noi: 'scripts', ten: 'check:ground', viec: 'cùng cách chữa `check:doc-treo` — test dò theo mô tả Grounding DINO (05/09); thân bài thuần Python + numpy/cv2 + tokenizer BERT viết tay, EP mặc định CPU nên bản Windows không phải đổi backend; kho model đi cùng nợ %PUBLIC%\\AI_LIBRARY của gdino.rs' },
  { noi: 'scripts', ten: 'check:tocmi', viec: 'cùng cách chữa `check:doc-treo` — test tóc & lông mi + phục hồi tóc (05/09 vòng 2); thân bài thuần Python + numpy/cv2, không model mới, không EP nên bản Windows chỉ đổi đường venv' },
  { noi: 'scripts', ten: 'check:daynum', viec: 'cùng cách chữa `check:doc-treo` — test dây núm app↔engine (05/09 vòng 2): đọc types.ts và params.py rồi so tên trường, thuần Python, không chạy model' },
  { noi: 'scripts', ten: 'check:keomat', viec: 'cùng cách chữa `check:doc-treo` — test kẻ mắt mí trên (05/09 vòng 2); thân bài thuần Python + numpy/cv2 trên ba ảnh demo, không EP riêng macOS' },
  { noi: 'scripts', ten: 'check:rang', viec: 'cùng cách chữa `check:doc-treo` — test làm trắng răng (MK-02, 18/09); thân bài thuần Python + numpy/cv2 trên sáu ảnh demo, dùng lại model phân vùng EasyPortrait sẵn có, không EP riêng macOS' },
  { noi: 'scripts', ten: 'check:chemi', viec: 'cùng cách chữa `check:doc-treo` — test cửa che chắn của phấn mắt/kẻ mắt + mắt nhỏ (MK-03, 18/09); thân bài thuần Python + numpy/cv2 trên ảnh demo, dùng lại segmenter selfie sẵn có, không EP riêng macOS. Ảnh corpus FFHQ không nằm trong git nên phép dùng nó TỰ BỎ QUA khi máy không có — bản Windows không phải chuẩn bị gì thêm' },
  { noi: 'scripts', ten: 'check:mat', viec: 'cùng cách chữa `check:doc-treo` — test «làm sáng lòng trắng» + «độ sáng mắt» (MK-03, 18/09); thân bài thuần Python + numpy/cv2 trên bốn ảnh demo, mặt nạ dựng từ landmark nên không cần model nào, bản Windows chỉ đổi đường venv' },
  { noi: 'scripts', ten: 'check:facerestore', viec: 'cùng cách chữa `check:doc-treo` — test phục hồi chi tiết RestoreFormer (04/09); thân bài thuần Python + numpy/cv2, và EP mặc định đã là CPU (đo được: CoreML chỉ nhận 10/976 node) nên bản Windows không phải đổi backend' },
  { noi: 'scripts', ten: 'check:restore:cache', viec: 'cùng cách chữa `check:doc-treo` — test cache Restore dùng session giả và numpy, không phụ thuộc EP macOS; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:preview:memo', viec: 'cùng cách chữa `check:doc-treo` — test checkpoint preview dùng numpy và pipeline CPU; bản Windows đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:vamun', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần trên hai test thứ tự vá mụn/màu, không EP riêng macOS' },
  { noi: 'scripts', ten: 'check:lamawait', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (chờ LaMa, khung phủ, kẹp độ công thức), không EP riêng macOS' },
  { noi: 'scripts', ten: 'check:ngansach', viec: 'cùng cách chữa `check:doc-treo` — nửa engine là pytest `engine/tests/test_ngan_sach.py` (HM-KT-11, 24/09): đếm lời gọi đọc ảnh / dò mặt / MaskCache / dựng phiên qua `render_preview` thật trên ảnh Demo (vắng ảnh ⇒ tự bỏ), thuần Python + numpy/cv2 + MediaPipe CPU; nửa `node` (`kiem-ngansach.mjs`) chạy nguyên trên Windows. Bản Windows chỉ đổi đường venv' },
  { noi: 'scripts', ten: 'do:ngansach', viec: 'BÀN ĐO chạy tay (không nằm trong `check:tatca`) — `profile_drag.py --check`, ngân sách engine (HM-KT-11). Cùng cách chữa `check:doc-treo` cho đường venv; cơ sở bảng đo trên máy chuẩn macOS nên máy Windows phải đặt lại bảng (`--de-xuat`), và `os.getloadavg` không có trên Windows (cửa «máy bận» phải đọc tải CPU bằng cách khác)' },
  { noi: 'scripts', ten: 'check:engine:nhamodel', viec: 'cùng cách chữa `check:doc-treo` — pytest sổ nhả model khi rảnh (HM-AI-13, 24/09): đồng hồ giả + AST, ca LaMa thật tự bỏ khi thiếu trọng số. Chỗ riêng macOS: `nha_model.footprint_bytes` đọc `proc_pid_rusage` của libproc — máy khác trả `None` (không đo được, không bịa) và phép «footprint giảm > 100 MB» chỉ khẳng định trên darwin; bản Windows muốn có số thì đọc `GetProcessMemoryInfo` (PrivateUsage)' },
  { noi: 'scripts', ten: 'check:album:pdf', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (PDF album bằng Pillow), không EP riêng macOS' },
  { noi: 'scripts', ten: 'check:phienban', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (phiên bản công thức ⇄ params.py/types.ts), không EP riêng macOS' },
  { noi: 'scripts', ten: 'check:retouch:khai-buoc', viec: 'cùng cách chữa `check:doc-treo` — script Python gọi `engine/tests/run_all.py --only` sáu file (AST pipeline, khoá cache, GPU đoạn màu tự bỏ qua khi không có mlx); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:khai-loai', viec: 'cùng cách chữa `check:doc-treo` — `run_all.py --only` hai file pytest thuần (bản khai loại phép, khối LUT kéo — numpy/cv2, LUT tổng hợp) rồi `tsx`; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:wbpick', viec: 'cùng cách chữa `check:doc-treo` — `run_all.py --only` hai file pytest (ống hút WB HM-RT-01: numpy/cv2 + HTTP nội bộ; Tự cân màu trên ảnh demo) rồi `run-vite.mjs` (jsdom); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:tat', viec: 'cùng cách chữa `check:retouch:wbpick` — `run_all.py --only` hai file pytest (kéo trên ảnh HM-RT-09: numpy/cv2 + HTTP nội bộ + một `render_preview` trên ảnh tổng hợp; ống hút WB chung cửa lấy mẫu `lay_mau`) rồi `run-vite.mjs` (jsdom); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:curve:mode', viec: 'cùng cách chữa `check:retouch:khai-loai` — `run_all.py --only` ba file pytest thuần (chế độ áp đường cong HM-RT-04: numpy/cv2 trên ảnh tổng hợp + `pipeline.apply`/khối LUT kéo + đọc nguồn app bằng regex; kéo trên ảnh + bản khai loại phép cùng vùng); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:skinprotect', viec: 'cùng cách chữa `check:retouch:khai-loai` — `run_all.py --only` bốn file pytest thuần (bộ nhận da Lab HM-RT-06: numpy/cv2 trên ảnh tổng hợp + fixture mat_pd + `pipeline.apply`/khối LUT kéo + đọc nguồn app bằng regex; bản khai GPU, cổng đoạn tuyến tính, bản khai loại phép cùng vùng); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:levels', viec: 'cùng cách chữa `check:retouch:tat` — `run_all.py --only` ba file pytest (Levels xếp chồng + tự cân + ống hút HM-RT-10/11: numpy/cv2 trên ảnh tổng hợp + HTTP nội bộ + đọc nguồn app bằng regex; kéo trên ảnh + bản khai loại phép cùng vùng) rồi `run-vite.mjs` (jsdom); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:matchtone', viec: 'cùng cách chữa `check:retouch:levels` — `run_all.py --only` hai file pytest (khớp tông theo ảnh mẫu HM-RT-18: numpy/cv2 trên ảnh tổng hợp + HTTP nội bộ + đọc nguồn app bằng regex; chế độ áp đường cong cùng vùng) rồi `run-vite.mjs` (jsdom); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:cbdl', viec: 'chạy thẳng `test_cbdl.py` bằng python của venv (mịn da đa tầng HM-RT-21: numpy/cv2 trên ảnh thật + tổng hợp); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:album:icc', viec: 'cùng cách chữa `check:retouch:levels` — `run_all.py --only` hai file pytest (hồ sơ ICC đích HM-RT-35: Pillow ImageCms + PDF album; phép dùng `Generic CMYK Profile.icc` của macOS TỰ BỎ QUA khi máy không có) rồi `run-vite.mjs` (jsdom); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:bw', viec: 'cùng cách chữa `check:retouch:khai-loai` — `run_all.py --only` sáu file pytest thuần (đen trắng sáu kênh + look cuối chuỗi HM-RT-05/31: numpy/cv2 trên ảnh tổng hợp + fixture mat_pd + `pipeline.apply`/ROI đuôi + đọc nguồn app bằng regex; bản khai bước/đoạn/loại phép/GPU cùng vùng) rồi `tsx` một script TS thuần; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:kep', viec: 'cùng cách chữa `check:retouch:cbdl` — `run-vite.mjs` (jsdom, kẹp Bóp mặt TAY-A18) rồi chạy thẳng `test_kep_meta_preview.py` bằng python của venv (một `render_preview` thật: landmark MediaPipe + ảnh `Demo/Ảnh Raw demo` nối bằng `pathlib`; warp ngoài darwin-arm64 tự rơi về CPU qua `_gpu_nen_ok`); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:corpus:dieukien', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (logic so của bench/corpus/baseline.py, không đo ảnh)' },
  { noi: 'scripts', ten: 'check:motcua', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần «duyệt sao xuất vậy», không EP riêng macOS' },
  { noi: 'scripts', ten: 'check:preview:huy', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (huỷ hợp tác `/preview` HM-KT-06: sổ lượt thư viện chuẩn + so trùng bit numpy/cv2 trên ảnh Demo, landmark MediaPipe có bản Windows; HTTP nội bộ 127.0.0.1) rồi `tsx` luật cắt thuần; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:lichsu', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (sổ lịch sử preset + tuning.json JSONL, HM-KT-19): thư viện chuẩn, khoá `threading.RLock`, ghi tạm + `os.replace` — không fcntl, không EP riêng macOS; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:lut:cuoi', viec: 'cùng cách chữa `check:doc-treo` — gate look cưới (HM-FC-03, 24/09): nướng + đo `.cube` bằng numpy/cv2 của engine, gọi sidecar ffmpeg một lần mỗi ca; bản Windows đổi đường venv sang `.venv\\Scripts\\python.exe` và tên sidecar' },
  { noi: 'scripts', ten: 'check:engine:nhanh', viec: 'cùng cách chữa `check:doc-treo` — chạy `engine/tests/run_all.py --only` trên một danh sách test engine nhanh (thuần Python + numpy/cv2); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:reshape:hoiquy', viec: 'cùng cách chữa `check:doc-treo` — `engine/tests/test_reshape_regression.py --fast` (bất biến + sổ nợ reshape trên bốn ảnh studio; Python + numpy/cv2, landmark MediaPipe và faceparse ONNX đều có bản Windows); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:bongphong', viec: 'cùng cách chữa `check:doc-treo` — test khử bóng trên phông (04/09 chiều); thân bài thuần Python + numpy/cv2, KHÔNG model nào (nấc LaMa chỉ mở với bóng hơn 3 khẩu, khung thử không chạm tới) nên bản Windows chạy y nguyên' },
  { noi: 'scripts', ten: 'check:xuat:ben', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (ghi bền file xuất HM-KT-23: đếm lần ép đĩa + mắt tĩnh lời đổi tên); hai phép F_FULLFSYNC tự bỏ qua khi không có `fcntl`, E4 cần ffmpeg (sidecar hoặc PATH); bản Windows chỉ đổi đường venv' },
  { noi: 'scripts', ten: 'check:retouch:xuat:net', viec: 'cùng cách chữa `check:doc-treo` — test làm nét đầu ra (HM-RT-03, 24/09) chạy thẳng `engine/tests/test_net_xuat.py`; thân bài thuần Python + numpy/cv2, không model; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:heal:content', viec: 'cùng cách chữa `check:doc-treo` — test vá giữ vân (HM-RT-12, 24/09) chạy thẳng `engine/tests/test_heal_van.py`; lõi C `libheal.dylib` là arm64 macOS: trên Windows `heal_van.kha_dung()` False ⇒ cửa 7/8 (thư viện vắng ⇒ quick, /health không khai `healVan`) vẫn chạy, các cửa pixel cần bản `.dll` biên dịch từ `native/heal_pixels.c` (C99 thuần, không API hệ) — việc của bản Windows' },
  { noi: 'scripts', ten: 'check:xuat:chaytiep', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (sổ lô xuất bền HM-KT-05: route thật + render giả); bốn phép giết engine dùng SIGKILL + `ps` (POSIX) — bản Windows phải đổi sang `TerminateProcess` và bỏ phép L10 (`os.kill(pid, 0)` trên Windows GIẾT tiến trình), ngoài ra chỉ đổi đường venv' },
  { noi: 'scripts', ten: 'check:lo:khongapp', viec: 'cùng cách chữa `check:xuat:chaytiep` — pytest (lệnh lô không mở app HM-KT-21: tsx đường app + lệnh ở tiến trình riêng); phép K5 giết lệnh bằng SIGKILL, K8 gửi SIGINT, K3/K5 dùng symlink ảnh — bản Windows phải đổi sang `TerminateProcess`/`CTRL_C_EVENT` và chép ảnh thay symlink, ngoài ra chỉ đổi đường venv + `tsx.cmd`' },
  { noi: 'scripts', ten: 'check:cut:anhclip', viec: 'cùng cách chữa `check:doc-treo` — hai gate tsx (khối file thật tự BỎ QUA khi thiếu sidecar ffmpeg của máy) + `run_all.py --only test_anh_clip.py` (pytest thuần: core.imread + route HTTP trong tiến trình); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe` (HM-AI-05, 24/09)' },
  { noi: 'scripts', ten: 'check:cut:kenburns', viec: 'cùng cách chữa `check:doc-treo` — hai gate tsx (khối D/E tự BỎ QUA khi thiếu sidecar ffmpeg hay engine/.venv) + `run_all.py --only test_mat_khung.py` (pytest thuần: cv2 + MediaPipe đã có trong engine, route HTTP trong tiến trình); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe` (HM-AI-07, 24/09)' },
  { noi: 'scripts', ten: 'check:cut:reframe', viec: 'cùng cách chữa `check:cut:kenburns` — hai gate tsx (khối E tự BỎ QUA khi thiếu sidecar ffmpeg; phần giao diện chạy jsdom) + `run_all.py --only test_mat_khung.py` (thêm ba ca quỹ đạo mặt HM-AI-22: cv2 + MediaPipe đã có, route HTTP trong tiến trình); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe` (HM-AI-22, 24/09)' },
  { noi: 'scripts', ten: 'check:retouch:nr:wavelet', viec: 'cùng cách chữa `check:doc-treo` — test khử nhiễu màu wavelet + khử đốm (HM-RT-22, 24/09) chạy thẳng `engine/tests/test_nr_wavelet.py`; thân bài thuần Python + numpy/cv2 (à trous tự viết, không PyWavelets), không model, không thư viện C; cửa 1 gọi `git show` lấy bản `noise.py` cũ — Windows có git như macOS; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:luat-exif', viec: 'cùng cách chữa `check:doc-treo` — nửa đầu là pytest thuần (`engine/tests/test_exif_raw.py`: đọc EXIF RAW bằng Pillow + route `/exif` trong tiến trình, không EP riêng macOS), nửa sau là gate jsdom chạy node; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:tonglocal', viec: 'cùng cách chữa `check:doc-treo` — test tông cục bộ (HM-RT-07, 24/09) chạy thẳng `engine/tests/test_tong_cuc_bo.py`; thân bài thuần Python + numpy/cv2 (guided tự viết), không model; cửa 1 gọi `git show` lấy bản `color.py` cũ — Windows có git như macOS; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:localadj', viec: 'cùng cách chữa `check:doc-treo` — test lớp chỉnh cục bộ (HM-RT-08, 24/09) chạy thẳng `engine/tests/test_localadj.py`; thân bài thuần Python + numpy/cv2, không model, không mạng; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:sharpen:rld', viec: 'cùng cách chữa `check:doc-treo` — test làm nét giải chập RL + ngưỡng + khống chế quầng (HM-RT-20, 24/09) chạy thẳng `engine/tests/test_sharpen_rld.py`; thân bài thuần Python + numpy/cv2, đối chiếu `skimage.restoration.richardson_lucy` (scikit-image đã ghim, có bánh xe Windows), không model, không thư viện C; cửa 1 gọi `git show` lấy bản `sharpen.py` cũ — Windows có git như macOS; bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },
  { noi: 'scripts', ten: 'check:retouch:raw:vaisang', viec: 'cùng cách chữa `check:doc-treo` — pytest thuần (`engine/tests/test_raw_vaisang.py`: giải RAW bằng `rawpy` + TIFF/PNG 16-bit bằng OpenCV, không gì riêng macOS); bản Windows chỉ đổi đường venv sang `.venv\\Scripts\\python.exe`' },

];

/** @type {{noi:string,ten:string,van:string,viec?:string}[]} */
const dongGoi = [];
const dongGoiChuaKhai = [];
const dongGoiDaDung = new Set();

function khaiDongGoi(noi, ten, van) {
  const i = DONG_GOI_DA_XET.findIndex((e) => e.noi === noi && e.ten === ten);
  if (i < 0) { dongGoiChuaKhai.push({ noi, ten, van }); return; }
  dongGoiDaDung.add(i);
  dongGoi.push({ noi, ten, van, viec: DONG_GOI_DA_XET[i].viec });
}

/**
 * Soi một cặp (conf, package.json) ĐÃ ĐỌC SẴN. Tách khỏi I/O để `tuKiem()` bắn được vào nó một
 * cấu hình giả — không có phép đó thì chính khối này là một cái lưới không ai chứng minh còn cắn.
 */
function soiDongGoi(conf, pkg) {
  const ra = [];
  for (const b of conf?.bundle?.externalBin ?? []) ra.push(['externalBin', b, b]);
  for (const k of Object.keys(conf?.bundle?.resources ?? {})) ra.push(['resources', k, `${k} → ${conf.bundle.resources[k]}`]);
  // `targets` chỉ đáng hỏi khi nó KHÔNG có mục nào của Windows; `macOS` là khối riêng hệ.
  const targets = conf?.bundle?.targets ?? [];
  if (Array.isArray(targets) && !targets.some((t) => /nsis|msi/.test(String(t)))) {
    ra.push(['bundle', 'targets', JSON.stringify(targets)]);
  }
  if (conf?.bundle?.macOS) ra.push(['bundle', 'macOS', 'khối cấu hình riêng macOS']);
  for (const [ten, than] of Object.entries(pkg?.scripts ?? {})) {
    const lyDo = VO_SHELL_POSIX.filter(([re]) => re.test(than)).map(([, v]) => v);
    if (lyDo.length) ra.push(['scripts', ten, lyDo.join(' · ')]);
  }
  return ra;
}

try {
  const conf = JSON.parse(fs.readFileSync(path.join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8'));
  for (const [noi, ten, van] of soiDongGoi(conf, pkg)) khaiDongGoi(noi, ten, van);
} catch (e) {
  dongGoiChuaKhai.push({ noi: 'đọc file', ten: '(tauri.conf.json / package.json)', van: String(e.message || e) });
}
const dongGoiMoCoi = DONG_GOI_DA_XET.filter((_, i) => !dongGoiDaDung.has(i));

/* ────────────────────────────────────────────────────────────────────────────────────────
   IN
   ──────────────────────────────────────────────────────────────────────────────────────── */

const NHAN_LUAT = {
  'duong-cung': 'đường dẫn tuyệt đối kiểu Unix nướng cứng',
  'thu-muc-macos': 'quy ước thư mục riêng của macOS (~/Library/…, Movies/, .app/Contents)',
  'lenh-macos': 'gọi lệnh chỉ có trên macOS',
  'sidecar-darwin': 'tên sidecar nướng cứng bộ ba apple-darwin',
  'noi-chuoi': 'nối đường dẫn bằng dấu «/» thủ công',
  'api-posix': 'API chỉ có trên POSIX',
  'cfg-macos': '#[cfg(target_os = "macos")] không có nhánh khác',
  'py-darwin': 'sys.platform == "darwin" không có nhánh khác',
};

const ro = (ten) => phatHien.filter((p) => p.ro === ten);
const phaiSua = ro('phai-sua');
const coNhanh = ro('co-nhanh');
const coY = ro('co-y');
const oan = ro('khong-phai-loi');
const no = ro('no');
const phepThu = ro('phep-thu');

function inRo(tieuDe, ds, chiTiet) {
  console.log(`\n${tieuDe} — ${ds.length} chỗ`);
  if (ds.length === 0) { console.log('  (không có)'); return; }
  const theoLuat = new Map();
  for (const p of ds) {
    if (!theoLuat.has(p.luat)) theoLuat.set(p.luat, []);
    theoLuat.get(p.luat).push(p);
  }
  for (const [luat, items] of theoLuat) {
    console.log(`  ▸ ${NHAN_LUAT[luat] ?? luat} (${items.length})`);
    if (!chiTiet) {
      // Gộp theo file: rổ đã xanh thì người đọc cần con số, không cần từng dòng.
      const theoFile = new Map();
      for (const p of items) theoFile.set(p.file, (theoFile.get(p.file) ?? 0) + 1);
      for (const [f, c] of theoFile) console.log(`      ${f} ×${c}`);
      continue;
    }
    for (const p of items) {
      console.log(`      ${p.file}:${p.dong}`);
      console.log(`         ${p.van}`);
      if (p.ly_do) console.log(`         vì: ${p.ly_do}`);
      if (p.viec) console.log(`         việc: ${p.viec}`);
    }
  }
}

/* ────────────────────────────────────────────────────────────────────────────────────────
   TỰ KIỂM — bảy luật phải còn CẮN, và phải cắn ĐÚNG chỗ
   ──────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Mỗi luật: một dòng XẤU phải khớp, một dòng SẠCH phải KHÔNG khớp. Thiếu vế thứ hai thì một luật
 * viết hỏng kiểu `/.*./` vẫn «đạt» — mà một luật khớp mọi thứ cũng vô dụng như luật không khớp gì.
 */
function tuKiem() {
  /* Luật nối chuỗi phải thử ĐÚNG CÁCH VÒNG QUÉT DÙNG NÓ: regex RỒI lọc `MUI_DUONG`. Thử regex
     trần là thử một thứ không tồn tại trong mã chạy — và lượt đầu tiên đã bắt oan
     «${xong}/${tong} ảnh» đúng vì thế. */
  const noi = (re) => (l) => {
    const m = l.match(re);
    return Boolean(m) && MUI_DUONG.test(m[0]);
  };
  const bo = [
    ['duong-cung', (l) => DUONG_CUNG.test(l), 'let p = "/Users/ai/anh.jpg";', 'let p = dir.join("anh.jpg");'],
    ['duong-cung /tmp', (l) => DUONG_CUNG.test(l), 'PathBuf::from("/tmp/x")', 'std::env::temp_dir().join("x")'],
    /* Lỗ vá 30/08: `/bin/` từng lọt lưới vì bản cũ chỉ liệt `/usr/bin/`. Dòng sạch cố ý mang chữ
       «bin» KHÔNG có gạch chéo đầu — `binaries/kill` là đường TƯƠNG ĐỐI, hợp lệ ở cả hai hệ. */
    ['duong-cung /bin', (l) => DUONG_CUNG.test(l), 'Command::new("/bin/kill").arg("-TERM")', 'Command::new(goc.join("binaries/kill"))'],
    /* Luật mới 30/08. Dòng sạch là chính đường ĐÚNG mà Windows phải đi — hỏi hệ điều hành chỗ để
       dữ liệu, thay vì nướng cứng quy ước Apple. Bắt oan nó là gate cấm mất đường sửa. */
    ['thu-muc-macos', (l) => THU_MUC_MACOS.test(l), 'home.join("Library/Application Support/SKY Engine")', 'app.path().app_data_dir()?.join("SKY Engine")'],
    ['thu-muc-macos Movies', (l) => THU_MUC_MACOS.test(l), 'home.join("Movies/SKY Engine")', 'thu_muc_video_cua_he()?.join("SKY Engine")'],
    ['lenh-macos', (l) => LENH_MACOS.test(l), 'Command::new("/usr/bin/open").arg(p)', 'Command::new(duong_curl()).arg(p)'],
    ['lenh-macos py', (l) => LENH_MACOS.test(l), 'subprocess.Popen(["open", str(p)])', 'subprocess.Popen([sys.executable, str(p)])'],
    ['sidecar-darwin', (l) => SIDECAR_DARWIN.test(l), "join('ffmpeg-aarch64-apple-darwin')", "join(tenSidecar('ffmpeg'))"],
    ['noi-chuoi ts', noi(NOI_CHUOI_TS), 'return `${rootDir}/${name}.cube`;', 'return `${xong}/${tong} ảnh`;'],
    ['noi-chuoi rs', noi(NOI_CHUOI_RS), 'format!("{base_dir}/{name}.json")', 'base.join(format!("{name}.json"))'],
    ['noi-chuoi py', noi(NOI_CHUOI_PY), 'f"{thu_muc}/{ten}.png"', 'thu_muc / f"{ten}.png"'],
    ['api-posix', (l) => API_POSIX.test(l), 'if os.geteuid() == 0:', 'if os.name == "nt":'],
  ];
  const hong = [];
  for (const [ten, bat, xau, sach] of bo) {
    if (!bat(xau)) hong.push(`${ten}: KHÔNG bắt được dòng xấu «${xau}»`);
    if (bat(sach)) hong.push(`${ten}: bắt OAN dòng sạch «${sach}»`);
  }
  /* Hai phép cho riêng bộ lọc mùi đường dẫn — nó là thứ giữ luật nối chuỗi khỏi kêu oan trên mọi
     câu «3/10 ảnh» tiếng Việt, nên nó hỏng thì gate ngập báo động giả và mất giá trị. */
  if (!MUI_DUONG.test('${rootDir}/${name}')) hong.push('mui-duong: không nhận ra biến mang mùi đường dẫn');
  if (MUI_DUONG.test('${xong}/${tong}')) hong.push('mui-duong: nhận nhầm câu đếm là đường dẫn');

  /* BỐN PHÉP CHO KHỐI ĐÓNG GÓI. Khối ấy đọc hai file JSON, nên nếu một ngày ai đó đổi hình dạng
     `bundle.externalBin` (hay npm đổi chỗ `scripts`) thì `soiDongGoi` lặng lẽ trả mảng RỖNG và
     gate in «xanh» mãi mãi — đúng cái chết mà `tuKiem` sinh ra để chặn. Bắn một cấu hình giả:
     một sidecar và một script POSIX phải BỊ THẤY, một sidecar sạch và một script thuần node
     phải KHÔNG bị thấy. */
  const confGia = {
    bundle: {
      externalBin: ['binaries/sky-h3-bridge', 'binaries/ffmpeg'],
      targets: ['app'],
      resources: {},
    },
  };
  const pkgGia = { scripts: {
    xau: 'if test -f x; then tsx a.ts; fi',
    xau2: '../engine/.venv/bin/python t.py',
    sach: 'node scripts/check-tokens.mjs && tsc --noEmit',
  } };
  const thay = soiDongGoi(confGia, pkgGia).map(([noi, ten]) => `${noi}:${ten}`);
  for (const can of ['externalBin:binaries/sky-h3-bridge', 'bundle:targets', 'scripts:xau', 'scripts:xau2']) {
    if (!thay.includes(can)) hong.push(`đóng-gói: KHÔNG thấy mục phải thấy «${can}»`);
  }
  if (thay.includes('scripts:sach')) hong.push('đóng-gói: bắt OAN một script thuần node («node … && tsc --noEmit»)');
  // Trả cả SỐ PHÉP đã chạy, không để người sau đếm tay: bản trước ghi cứng `20` ở hai chỗ, nên
  // thêm một luật vào `bo` mà quên sửa hai con số là gate tự khai sai số phép của chính nó.
  return { hong, soPhep: bo.length * 2 + 2 + 5 }; // +5: bốn mục phải thấy + một mục phải KHÔNG thấy của khối đóng gói
}

const { hong: tuKiemHong, soPhep: TU_KIEM_PHEP } = tuKiem();

console.log('▸ check:windows — quét giả định macOS trong MÃ NGUỒN (không dựng gì, không cần máy Windows).');
console.log(`  vùng: ${VUNG.map((v) => tuongDoi(v.goc)).join(' · ')}`);
if (tuKiemHong.length === 0) {
  console.log(`  tự kiểm: ✓ ${TU_KIEM_PHEP} phép (mỗi luật một dòng xấu + một dòng sạch, cộng 2 phép cho bộ lọc mùi đường dẫn) — luật còn cắn đúng chỗ.`);
} else {
  console.log(`  tự kiểm: ✗ ${tuKiemHong.length} phép trượt — LUẬT QUÉT ĐANG HỎNG, mọi con số dưới đây vô nghĩa:`);
  for (const h of tuKiemHong) console.log(`      ${h}`);
}

inRo('PHẢI SỬA (mã sản xuất, chưa ai nhìn tới)', phaiSua, true);
inRo('NỢ ĐÃ GHI TÊN — ngoài vùng mũi này, hoặc phải có máy Windows mới kiểm được', no, true);
inRo('CÓ NHÁNH RỒI (máy tự nhận)', coNhanh, false);
inRo('CỐ Ý macOS-ONLY (bảng DA_XET)', coY, false);
inRo('LUẬT BẮT OAN — đã xét, không phải đường dẫn sẽ mở', oan, false);
inRo('PHÉP THỬ — không chặn đường hôm nay, phải chạy lại trên máy Windows', phepThu, false);

/* CẤU HÌNH ĐÓNG GÓI — in riêng, vì đây là thứ chặn `tauri build` và `npm run check:tatca` trên
   máy Windows TRƯỚC khi một dòng mã nào kịp chạy. Mỗi mục kèm việc phải làm bên kia. */
console.log(`\nCẤU HÌNH ĐÓNG GÓI (tauri.conf.json + package.json) — ${dongGoi.length} mục macOS-only đã khai`);
{
  const theoNoi = new Map();
  for (const d of dongGoi) {
    if (!theoNoi.has(d.noi)) theoNoi.set(d.noi, []);
    theoNoi.get(d.noi).push(d);
  }
  for (const [noi, items] of theoNoi) {
    console.log(`  ▸ ${noi} (${items.length})`);
    for (const d of items) {
      console.log(`      ${d.ten} — ${d.van}`);
      console.log(`         việc: ${d.viec}`);
    }
  }
}
if (dongGoiChuaKhai.length > 0) {
  console.log(`\nĐÓNG GÓI CHƯA KHAI — ${dongGoiChuaKhai.length} mục:`);
  for (const d of dongGoiChuaKhai) console.log(`  ✗ ${d.noi} · ${d.ten} — ${d.van}`);
  console.log('  → thêm một dòng DONG_GOI_DA_XET nói RÕ Windows làm gì với mục này.');
}
if (dongGoiMoCoi.length > 0) {
  console.log(`\nĐÓNG GÓI MỒ CÔI — ${dongGoiMoCoi.length} dòng khai không còn khớp mục nào:`);
  for (const d of dongGoiMoCoi) console.log(`  ✗ ${d.noi} · ${d.ten}`);
  console.log('  → mục đã bị xoá khỏi cấu hình: xoá dòng khai, đừng để sổ nói dối.');
}

/* Orphan rows: a DA_XET row that matches nothing means the code changed and the table did not.
   Left alone, the table starts lying (§P-16 of `docs/BAY-CHUNG.md`). This includes «debt»
   rows: a paid debt whose name stays in the ledger makes nobody trust the ledger again. */
const moCoi = DA_XET.map((e, i) => ({ e, i })).filter(({ i }) => !daDung.has(i));
if (moCoi.length > 0) {
  console.log(`\nDÒNG MỒ CÔI — ${moCoi.length} dòng trong bảng DA_XET không còn khớp chỗ nào:`);
  for (const { e } of moCoi) console.log(`  ✗ ${e.file} · ${e.luat}${e.mau ? ` · «${e.mau}»` : ''}`);
  console.log('  → mã đã đổi: xoá dòng ấy (nếu nợ đã trả), hoặc sửa mẩu chữ cho khớp chỗ mới.');
}

const tong = phatHien.length;
// Mỗi chỗ quét, mỗi dòng đã xét, mỗi phép tự kiểm, mỗi mục cấu hình đóng gói đã soi.
const soPhep = tong + DA_XET.length + TU_KIEM_PHEP + dongGoi.length + dongGoiChuaKhai.length;
console.log(
  `\n${soPhep} phép: ${tong} chỗ chạm nền (${phaiSua.length} phải sửa · ${no.length} nợ · `
  + `${coNhanh.length} có nhánh · ${coY.length} cố ý · ${oan.length} bắt oan · ${phepThu.length} phép thử)`
  + ` + ${DA_XET.length} dòng đã xét (${moCoi.length} mồ côi) + ${TU_KIEM_PHEP} phép tự kiểm`
  + ` + ${dongGoi.length + dongGoiChuaKhai.length} mục đóng gói (${dongGoiChuaKhai.length} chưa khai · ${dongGoiMoCoi.length} mồ côi)`,
);

const dongGoiHong = dongGoiChuaKhai.length + dongGoiMoCoi.length;
if (phaiSua.length === 0 && moCoi.length === 0 && tuKiemHong.length === 0 && dongGoiHong === 0) {
  console.log(
    `✓ check:windows xanh — 0 chỗ chưa ai nhìn tới. CHÚ Ý: xanh KHÔNG có nghĩa là chạy được trên `
    + `Windows; còn ${no.length} món nợ ghi tên ở trên + việc cần máy Win thật (xem docs/BO-CAI-WINDOWS.md).`,
  );
  process.exit(0);
}
console.error(
  '\n✗ check:windows ĐỎ — '
  + (tuKiemHong.length > 0 ? 'TỰ KIỂM TRƯỢT (sửa luật quét trước, đừng tin con số nào ở trên); ' : '')
  + (dongGoiHong > 0 ? 'CẤU HÌNH ĐÓNG GÓI có mục chưa khai hoặc dòng khai mồ côi; ' : '')
  + 'sửa chỗ «PHẢI SỬA», hoặc thêm dòng DA_XET kèm kết luận + LÝ DO thật.',
);
process.exit(1);
