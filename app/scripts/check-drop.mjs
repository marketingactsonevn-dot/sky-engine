/**
 * HỢP ĐỒNG KÉO-THẢ — kiểm bằng chữ, không cần dựng app.
 *
 * Vì sao có: cả tính năng kéo-thả CHỈ SỐNG TRONG BẢN ĐÓNG GÓI. Không một test nào trên máy này
 * dựng được một phiên kéo thật của Finder (osascript không có API cho nó, CGEvent cần quyền Trợ
 * năng và vỡ liên tục), nên bốn thứ dưới đây là phần LỚN NHẤT của tính năng còn nghiệm thu được
 * bằng máy. Cả bốn đều là loại vỡ IM LẶNG: app build xanh, tsc xanh, cargo xanh, và cú thả biến
 * mất không một lời — đúng cái đã xảy ra suốt bản cài 19/08 và 20/08.
 *
 * Bốn phép thử, đủ đối chứng âm (luật lưới kiểm của kho: một phép thử không thể trượt thì tệ hơn không
 * có — nên tập rỗng ở bất kỳ vế nào cũng là ĐỎ):
 *   1. `dragDropEnabled: true` trong tauri.conf. Ai revert một chữ này là toàn bộ đường native
 *      chết câm, và KHÔNG có lỗi nào ở đâu cả.
 *   2. Mọi `data-drop-zone="X"` phải có `registerDropZone('X'` và ngược lại. Thiếu vế nào cũng
 *      cho ra đúng một triệu chứng: thả vào đó thì không có gì xảy ra.
 *   3. `dataTransfer` chỉ được xuất hiện trong danh sách trắng WEB-ONLY. Một `dataTransfer` mới
 *      lọt vào một component là mã CHẠY TRONG DEV và CHẾT TRÊN BẢN CÀI — loại lỗi tốn nhiều
 *      công nhất để tìm, vì nó chạy đúng ngay trước mắt người viết.
 *   4. Không còn dấu vết của hai ngõ cụt đã trả giá: lệnh `dropped_paths` và literal
 *      `"NSDragPboard"` (tên pasteboard gõ tay tạo ra một pasteboard MỚI luôn rỗng — hằng thật
 *      là `Apple CFPasteboard drag`). Rủi ro số 1 đã được nêu tên: `lib/pick.ts` gọi
 *      `dropped_paths` nhưng nằm NGOÀI tầm quét của `check-invoke-contract.mjs`.
 *   5. Mọi lệnh Rust mà JS ngoài `src/cut` gọi đều nằm trong `generate_handler!`.
 *   6. `keotha.rs` KHÔNG được tra lớp webview bằng TÊN CHÉP CỨNG. (29/08) Bản cài 3.8 phát hành
 *      với móc kéo-thả không cài được vì đúng chuyện đó: mã tra `AnyClass::get(c"WryWebView")`,
 *      còn `define_class!` của objc2 0.6.4 đăng ký tên
 *      `wry::wkwebview::class::wry_web_view::WryWebView0.55.1` (module + tên struct + SỐ BẢN của
 *      crate). Tên ấy đổi mỗi lần `cargo update`, nên chép chuỗi mới vào cũng chỉ là hẹn lại cái
 *      bẫy. Đường đúng — và là đường mã đang đi — là hỏi CHÍNH ĐỐI TƯỢNG webview mà Tauri đưa ra.
 *   7. `dropRouter` phải hỏi KHO của móc **vô điều kiện**, kể cả khi wry đưa về `paths: []`.
 *      (30/08) Bản 3.9 gọi `dragPaths` bên trong `if (paths.length)`, tức vẫn để danh sách của
 *      wry — cái nguồn tin mà cả mũi D3 tồn tại để nói rằng KHÔNG đáng tin — giữ quyền quyết
 *      định «cú thả này có file hay không». Hậu quả đo được trên bản cài: thả 3 file .mp4 vào
 *      Fast Cut ra câu «That is not a video file», vì cú thả FILE bị định tuyến thành cú thả
 *      CHỮ. Phép này là lưới CHỮ; lưới CHẠY THẬT là `check:cut:thanative`
 *      (`scripts/cut/verify-drop-native.ts`), nơi payload đó đi qua CutWorkspace thật.
 *
 *   node scripts/check-drop.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(APP, 'src');
const TAURI_CONF = join(APP, 'src-tauri', 'tauri.conf.json');
const RUST_DIR = join(APP, 'src-tauri', 'src');

/** File được phép còn dùng `dataTransfer` — và LÝ DO, vì một danh sách trắng không kèm lý do
 *  sẽ dài thêm mỗi lần ai đó thấy phiền. */
const DATATRANSFER_ALLOWED = new Map([
  ['src/lib/dropRouter.ts', 'đường vận chuyển WEB/dev của router — chỗ duy nhất còn HTML5 DnD'],
]);

function walk(dir, test, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, test, out);
    else if (test(p)) out.push(p);
  }
  return out;
}

/** Bỏ chú thích trước khi đọc: một dòng bị comment ra vẫn còn nguyên chữ, và phép thử 3/4 sẽ
 *  đỏ vì một câu GIẢI THÍCH — đúng loại báo động giả làm người ta tắt gate. */
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};

const rel = (p) => relative(APP, p).split('\\').join('/');

// ── 1. Cờ trong tauri.conf ───────────────────────────────────────────────────────────────────
const conf = JSON.parse(readFileSync(TAURI_CONF, 'utf8'));
const windows = conf.app?.windows ?? [];
if (!windows.length) fail('tauri.conf.json không khai một cửa sổ nào — regex/hình dạng config đã đổi?');
for (const [i, w] of windows.entries()) {
  if (w.dragDropEnabled !== true) {
    fail(
      `tauri.conf.json app.windows[${i}].dragDropEnabled = ${JSON.stringify(w.dragDropEnabled)}; ` +
        'phải là true, nếu không wry không đọc đường dẫn trong callback kéo-thả của macOS và ' +
        'MỌI cú thả file trên bản cài chết câm.',
    );
  }
}

// ── 2. Cặp data-drop-zone ↔ registerDropZone ────────────────────────────────────────────────
const tsFiles = walk(SRC, (p) => /\.(ts|tsx)$/.test(p));
const sources = new Map(tsFiles.map((p) => [rel(p), stripComments(readFileSync(p, 'utf8'))]));
const joined = [...sources.values()].join('\n');

const marked = new Set([...joined.matchAll(/data-drop-zone="([a-z-]+)"/g)].map((m) => m[1]));
const registered = new Set([...joined.matchAll(/registerDropZone\(\s*'([a-z-]+)'/g)].map((m) => m[1]));

if (marked.size === 0) fail('không tìm thấy một data-drop-zone nào trong src — regex hỏng hay mọi vùng thả đã biến mất?');
if (registered.size === 0) fail('không tìm thấy một registerDropZone() nào trong src');
for (const id of marked) {
  if (!registered.has(id)) fail(`có data-drop-zone="${id}" nhưng không ai registerDropZone('${id}') — thả vào đó là im lặng`);
}
for (const id of registered) {
  if (!marked.has(id)) {
    fail(
      `registerDropZone('${id}') nhưng không phần tử nào mang data-drop-zone="${id}" — ` +
        'vùng chỉ nhận được cú thả rơi vào nhánh mặc định, hit-test không bao giờ trúng nó',
    );
  }
}

// ── 3. dataTransfer chỉ ở danh sách trắng ────────────────────────────────────────────────────
let dataTransferHits = 0;
for (const [path, text] of sources) {
  if (!/\bdataTransfer\b/.test(text)) continue;
  dataTransferHits += 1;
  if (!DATATRANSFER_ALLOWED.has(path)) {
    fail(
      `${path} dùng dataTransfer. HTML5 drag-and-drop KHÔNG chạy trên bản cài (wry nuốt cú kéo ` +
        'trước khi WKWebView thấy) — đi qua lib/dropRouter.ts, hoặc thêm file vào danh sách ' +
        'trắng của gate này KÈM LÝ DO nếu nó thật sự chỉ phục vụ bản web.',
    );
  }
}
if (dataTransferHits === 0) {
  fail('không thấy dataTransfer ở đâu cả — kể cả trong dropRouter.ts; phép thử này đang không thể trượt');
}

// ── 4. Không còn dấu vết hai ngõ cụt đã trả giá ─────────────────────────────────────────────
const rustFiles = walk(RUST_DIR, (p) => p.endsWith('.rs'));
const allFiles = [...tsFiles, ...rustFiles];
for (const p of allFiles) {
  const text = stripComments(readFileSync(p, 'utf8'));
  if (/\bdropped_paths\b/.test(text)) {
    fail(`${rel(p)} còn nhắc lệnh dropped_paths — lệnh đã xoá (đường đọc drag pasteboard là ngõ cụt đã đo)`);
  }
  if (/"NSDragPboard"/.test(text)) {
    fail(`${rel(p)} còn literal "NSDragPboard" — hằng thật là NSPasteboardNameDrag ("Apple CFPasteboard drag"); gõ tay là tạo ra một pasteboard MỚI luôn rỗng`);
  }
}

// Đối chứng âm cho chính phép 4: nếu không quét được file Rust nào thì hai phép trên vô nghĩa.
if (rustFiles.length === 0) fail('không đọc được file .rs nào trong src-tauri/src');

// ── 5. Mọi lệnh Rust mà JS NGOÀI src/cut gọi đều phải nằm trong generate_handler ────────────
//
// VÌ SAO CẦN PHÉP NÀY: check-invoke-contract.mjs chỉ quét src/cut/**, nên một lệnh gọi từ
// src/lib/** hay src/download/** không ai canh. Ngày 20/08 chính chỗ hở đó nuốt mất `drag_text`:
// hàm viết xong, doc viết xong, JS gọi đúng tên — chỉ thiếu một dòng trong generate_handler, và
// vì dropRouter bọc try/catch nên cú kéo link đơn giản là KHÔNG LÀM GÌ. Không gate nào đỏ, không
// một dòng log. Bắt được nhờ soi chuỗi trong binary bản cài, một việc không ai làm mỗi ngày.
const libRs = readFileSync(join(RUST_DIR, 'lib.rs'), 'utf8');
const handlerBlock = libRs.slice(libRs.indexOf('generate_handler!'));
const daDangKy = new Set(
  [...handlerBlock.matchAll(/(?:\w+::)?(\w+)\s*,/g)].map((m) => m[1]),
);
const jsNgoaiCut = tsFiles.filter((p) => !rel(p).includes('/cut/'));
let soLenhKiem = 0;
for (const p of jsNgoaiCut) {
  const text = stripComments(readFileSync(p, 'utf8'));
  for (const m of text.matchAll(/invoke<[^>]*>\(\s*['"`](\w+)['"`]|invoke\(\s*['"`](\w+)['"`]/g)) {
    const ten = m[1] ?? m[2];
    if (!ten) continue;
    soLenhKiem += 1;
    if (!daDangKy.has(ten)) {
      fail(`${rel(p)} gọi lệnh Rust "${ten}" nhưng generate_handler! trong lib.rs KHÔNG đăng ký nó`);
    }
  }
}
// Đối chứng âm: không tìm thấy lời gọi nào thì phép thử này đang tự ru ngủ.
if (soLenhKiem === 0) fail('không thấy lời gọi invoke nào ngoài src/cut — biểu thức quét đã hỏng?');

// ── 6. Móc kéo-thả không được tra lớp webview bằng TÊN CHÉP CỨNG ───────────────────────────
//
// Chính cái bug phát hành 29/08. `AnyClass::get(c"…")` trong `keotha.rs` với một tên chứa
// "WryWebView"/"WebView" là mã tin vào một cái tên do macro sinh ra — nó KHÔNG phải tên struct,
// nó mang cả số bản của crate, và khi nó lệch thì tính năng chết CÂM. Ngoại lệ duy nhất được
// phép: `WKWebView`, tên công khai của Apple, dùng để KHẲNG ĐỊNH lớp tìm được nằm trong cây của
// nó (và để TỪ CHỐI móc lên chính nó).
const keothaRs = readFileSync(join(RUST_DIR, 'keotha.rs'), 'utf8');
const tenLopChepCung = [...stripComments(keothaRs).matchAll(/AnyClass::get\(\s*c"([^"]+)"/g)]
  .map((m) => m[1])
  // Chỉ TÊN LỚP WEBVIEW mới nguy hiểm. `WKWebView` là tên công khai của Apple (dùng để khẳng
  // định cây thừa kế, và để TỪ CHỐI móc lên chính nó); `NSObject` trong test cũng vậy — chúng
  // không phải thứ macro sinh ra nên chúng không lệch theo số bản crate.
  .filter((t) => t !== 'WKWebView' && /wry|webview/i.test(t));
if (tenLopChepCung.length) {
  fail(
    `keotha.rs tra lớp bằng tên chép cứng: ${tenLopChepCung.join(', ')}. Tên lớp do define_class! ` +
      'sinh ra là `module::Struct<SỐ BẢN CRATE>` (vd wry::wkwebview::class::wry_web_view::' +
      'WryWebView0.55.1) — nó đổi mỗi lần nâng wry, và khi lệch thì móc trượt IM LẶNG (bản 3.8). ' +
      'Hỏi lớp từ chính con trỏ webview của Tauri (`with_webview` → `inner()` → `class()`).',
  );
}
// Đối chứng âm: phép trên vô nghĩa nếu file không còn đọc được / không còn dùng runtime ObjC.
if (!/AnyClass::get\(/.test(keothaRs)) {
  fail('keotha.rs không còn lời gọi AnyClass::get nào — phép 6 đang không thể trượt, sửa lại nó');
}
// Và trạng thái móc phải còn đường ra tới người dùng: một cái móc trượt IM LẶNG là nguyên nhân
// gốc của bug 3.8, không phải cái tên lớp. Đọc bản ĐÃ BỎ CHÚ THÍCH ở cả hai vế — nhắc tên lệnh
// trong một dòng doc không phải là còn cái lệnh ấy, và một gate xanh nhờ chú thích thì tệ hơn
// không có gate.
if (!/pub fn drag_moc_trang_thai\s*\(/.test(stripComments(keothaRs))) {
  fail('keotha.rs không còn `pub fn drag_moc_trang_thai` — móc trượt sẽ lại chỉ có một dòng stderr');
}
const routerTxt = stripComments(readFileSync(join(SRC, 'lib/dropRouter.ts'), 'utf8'));
if (!/invoke<[^>]*>\(\s*\n?\s*['"`]drag_moc_trang_thai['"`]|invoke\(\s*['"`]drag_moc_trang_thai['"`]/.test(routerTxt)) {
  fail('dropRouter.ts không gọi lệnh drag_moc_trang_thai — giao diện mất đường biết móc có cài được');
}

// ── 7. Kho của móc phải được hỏi VÔ ĐIỀU KIỆN, không núp sau độ dài danh sách của wry ──────
//
// Xem mục 7 ở đầu file. Hai khẳng định, và cái thứ hai là đối chứng của cái thứ nhất: nếu ai đó
// xoá hẳn `dragPaths` thì phép này phải đỏ chứ không phải xanh vì "không tìm thấy `if` nào".
const GOI_KHO_VO_DIEU_KIEN = 'await dragPaths(payload.paths ?? [])';
if (!routerTxt.includes(GOI_KHO_VO_DIEU_KIEN)) {
  fail(
    `dropRouter.ts không còn gọi \`${GOI_KHO_VO_DIEU_KIEN}\`. Danh sách của wry KHÔNG được quyền ` +
      'quyết định có nên hỏi kho hay không: nó đọc pasteboard bằng type legacy và trả 1/N — có ' +
      'khi 0/N. Bản 3.9 đã phát hành với lời gọi ấy nằm trong `if (paths.length)`, và thả 3 file ' +
      '.mp4 ra câu «That is not a video file». Lưới chạy thật: npm run check:cut:thanative',
  );
}
// `dragText` là nhánh CUỐI (không kho, không wry) — nó phải đứng SAU lời gọi kho trong đường
// native, không phải là một nhánh song song mà một cú thả file có thể rơi vào.
const viTriKho = routerTxt.indexOf(GOI_KHO_VO_DIEU_KIEN);
const viTriChu = routerTxt.indexOf('await dragText()');
if (viTriKho < 0 || viTriChu < 0 || viTriChu < viTriKho) {
  fail(
    'trong dropRouter.ts, `await dragText()` phải nằm SAU `await dragPaths(...)` trong đường ' +
      'native — nó là nhánh cuối cho cú kéo KHÔNG PHẢI file, không phải một nhánh song song',
  );
}

if (failed) process.exit(1);
console.log(
  `✓ Kéo-thả: dragDropEnabled bật ở ${windows.length} cửa sổ; ` +
    `${marked.size} vùng thả khớp ${registered.size} bản đăng ký; ` +
    `dataTransfer chỉ còn ở ${dataTransferHits} file trong danh sách trắng; ` +
    `không còn dropped_paths / "NSDragPboard" trong ${allFiles.length} file; ` +
    `${soLenhKiem} lời gọi lệnh Rust ngoài src/cut đều đã đăng ký; ` +
    'keotha.rs không tra lớp webview bằng tên chép cứng và còn khai báo được trạng thái móc; '+
    'dropRouter hỏi kho của móc vô điều kiện.',
);
