/**
 * GATE SỐ RAM PHIÊN — `npm run check:hub:soram`. Năm phép trên hai file engine.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO CÓ FILE NÀY (08/09/2026, mục S5-bytes)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Một con số đo MỘT LẦN hồi tháng 8 — «một phiên 1600px tốn 67,6 MB» — đã sống thêm ba tuần sau
 * khi nó chết, và không phải ở một chỗ:
 *
 *   · `registry.py` núm `preview_max`  → chuỗi HIỆN RA MẮT Boss trong Config Hub;
 *   · `registry.py` núm `session_limit` → «6 phiên nét = 406 MB» (chính là 6 × 67,6);
 *   · `registry.py` cảnh báo ≥ 8 phiên  → «vượt 540 MB» (8 × 67,6);
 *   · `registry.py` cảnh báo > 2000 px  → «mỗi phiên vượt ~100 MB» (cùng lứa);
 *   · `registry.py` thẻ engine nhóm `cache`, và `pipeline.py` bốn chỗ quanh `_SESSION_LIMIT`.
 *
 * Tức MỘT phép đo hết hạn tự nhân lên thành một «ngân sách RAM» mà cả app tin theo. Đo lại
 * 08/09/2026 bằng chính sổ của app (`pipeline.cache_stats()` + `masks.so_ram()`, hai sổ khớp
 * TỪNG BYTE ở mọi mốc) trên `demo_train_36.JPG` (8192×5464 = 44,8 MP), preset đầy đủ 8 nhóm +
 * crop 2,5°, trạng thái dừng sau 7 khung khác giá trị:
 *
 *      1600px  353,3 MB/phiên          900px  160,7 MB/phiên          trần app  480 MB
 *      HAI phiên nét = 688,3 MB  ⇒  đã vượt trần. Không phải sáu.
 *
 * Đối chứng dương của lượt đo ấy: mở thêm một phiên nữa cùng lượt — `sessions` 1→2 và
 * `bytesHeld` +335,0 MB @1600 / +155,7 MB @900; sổ lúc chưa mở phiên nào đọc ra đúng 0.
 *
 * `docs/BAY-RETOUCH.md` §K10 đã viết thẳng «đừng trích lại 67,6 MB» từ 18/08 — mà mã vẫn
 * trích, suốt ba tuần, vì **không cổng nào canh chuyện này**: `grep -n "67" engine/tests/
 * test_registry.py engine/tests/test_hub_knobs.py` trả về rỗng, và `check:cchub` chỉ kiểm bố cục
 * Hub phía app chứ không đọc một chữ nào của `registry.py`. Một luật chỉ nằm trong văn bản thì
 * lần thứ tư vẫn tới. File này là §K10 viết thành máy chạy được.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * BỐN BẪY MÀ CHÍNH CỔNG NÀY PHẢI TRÁNH
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ① «67» KHÔNG PHẢI LÚC NÀO CŨNG LÀ 67,6 MB. Ngay trong cùng núm `session_limit` có một con số
 *    KHÁC và vẫn còn đúng: vách đá LRU «chậm hơn 67 lần» / «67× slower». Bắt số trần là đỏ oan,
 *    và cách duy nhất người sau làm nó xanh lại là XOÁ một con số đúng. Nên mọi mẫu ở đây đều
 *    BẮT BUỘC có đơn vị «MB» ngay sau số. Đối chứng âm ⑤ chốt đúng chuyện ấy.
 * ② QUÉT CẢ FILE LÀ TỰ BẮN VÀO CHÂN — cùng bài học `check-ghi-nguon.mjs` ②. Khối chú thích giải
 *    thích bản sửa BUỘC phải kể lại con số sai («ba dòng cũ ở đây khai 67,6 MB…»); quét thô là
 *    gate đỏ vì một câu KỂ LẠI, và người sau lại phải xoá lời giải thích để lấy màu xanh. Nên
 *    khối chú thích nào TỰ KHAI là kể lại (chứa «số cũ» / «dòng cũ» / «lứa số» / «ĐỜI ĐẦU» /
 *    «hết hạn» / «đừng trích») thì được miễn — và mọi lần miễn đều IN RA màn hình, vì một miễn
 *    trừ vô hình là một miễn trừ bị quên.
 * ③ CHUỖI HIỂN THỊ KHÔNG BAO GIỜ ĐƯỢC MIỄN. Chú thích là chỗ kể lịch sử; chuỗi đi ra Config Hub
 *    thì không — Boss đọc nó như số hiện hành. Nên phép G-2 chỉ miễn cho dòng bắt đầu bằng `#`.
 * ④ SỐ MÀ TÁCH KHỎI ĐIỀU KIỆN ĐO LÀ LẶP LẠI ĐÚNG CÁI BẪY VỪA SỬA (§B). 353 MB chỉ đúng với ảnh
 *    44,8 MP + preset đầy đủ; ai chép mỗi «353 MB» sang một chỗ khác là đẻ ra 67,6 MB thế hệ hai.
 *    G-4 vì thế đòi hai cụm điều kiện phải đứng gần MỌI lần khai 353 MB trong `registry.py`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * GATE NÀY KHÔNG CANH GÌ (nói ra để người sau khỏi tưởng nó canh)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *   · KHÔNG đo RAM. Nó chỉ canh chữ. Muốn đo lại thì chạy sổ của app như lượt 08/09/2026 —
 *     và phép đo nào cũng phải mang theo đối chứng dương, xem §K10.
 *   · KHÔNG cấm những số TRÒN dễ trùng («100 MB», «600 MB») dù lứa 67,6 MB từng đẻ ra chúng.
 *     Cấm số tròn là mua đỏ oan cho tương lai. Danh sách dưới đây chỉ giữ những số CHỈ có thể
 *     đến từ lứa ấy: 67,6 · 42,2 · 406 (=6×67,6) · 540 (=8×67,6).
 *   · KHÔNG đọc `app/src-tauri/target/**`. Bản dựng `.app` còn chứa bản sao cũ của `registry.py`;
 *     đó là SẢN PHẨM DỰNG, tự đúng ở lần dựng sau. Cổng đọc đúng hai file nguồn, liệt kê thẳng.
 *   · KHÔNG canh `masks.py`: các số 613 MB / 532,7 MB ở đó là biên bản đo CỦA CHÍNH NÓ, còn đúng.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const rel = (p) => relative(REPO, p);

/** Hai file nguồn — liệt kê THẲNG, không glob: glob là đường duy nhất `target/` lọt vào (bẫy ④). */
const FILES = [
  join(REPO, 'engine', 'retouch', 'registry.py'),
  join(REPO, 'engine', 'retouch', 'pipeline.py'),
];

/**
 * SỐ RAM ĐÃ HẾT HẠN. Thêm vào đây khi đo lại — ĐỪNG xoá cổng, và đừng xoá dòng cũ: danh sách
 * này chính là trí nhớ của repo về những con số từng lừa được cả nhóm.
 * `so` viết bằng dấu phẩy; máy tự nhận cả dấu chấm (mã có cả hai lối viết).
 */
const SO_HET_HAN = [
  { so: '67,6', ly: 'một phiên 1600px — đo lại 08/09/2026 là 353,3 MB (§K10)' },
  { so: '42,2', ly: 'một phiên 900px — đo lại 08/09/2026 là 160,7 MB (§K10)' },
  { so: '406', ly: '6 × 67,6 — «6 phiên nét»; thực tế ~2 120 MB, mà trần cắt ở 480 MB' },
  { so: '540', ly: '8 × 67,6 — «từ 8 phiên»; thực tế ~2 800 MB' },
];

/** Số HIỆN HÀNH. Đổi ở đây thì phải đổi ở cả hai file — G-3 là thứ ép chuyện đó. */
const SO_HIEN_HANH = '353';
/** Điều kiện đo phải đi kèm số, cả hai thứ tiếng (bẫy ④ / §B). */
const DIEU_KIEN = [
  { ten: 'độ phân giải ảnh đo', re: /44[.,]8\s*MP/ },
  { ten: 'preset đo', re: /preset đầy đủ|full preset/i },
];
/** Khối chú thích tự khai là KỂ LẠI thì được miễn — xem bẫy ②. */
const NHAN_KE_LAI = /số cũ|dòng cũ|lứa số|ĐỜI ĐẦU|hết hạn|đừng trích|sai gấp/;

const dat = [];
const boQua = [];
const loi = [];
const camGate = [];

/** Mẫu bắt một số hết hạn: bắt buộc có đơn vị MB ngay sau (bẫy ①). */
function mauSo(so) {
  const than = so.replace(',', '[.,]');
  return new RegExp(`(?<![\\d.,])${than}\\s*MB`, 'g');
}

/** Dòng `i` (0-based) có nằm trong một khối chú thích tự khai là kể lại không? */
function duocMien(dong, i) {
  const laChu = (d) => /^\s*#/.test(d);
  if (!laChu(dong[i])) return null; // chuỗi hiển thị: KHÔNG bao giờ miễn (bẫy ③)
  let a = i;
  while (a > 0 && laChu(dong[a - 1])) a -= 1;
  let b = i;
  while (b < dong.length - 1 && laChu(dong[b + 1])) b += 1;
  for (let k = a; k <= b; k += 1) if (NHAN_KE_LAI.test(dong[k])) return { a: a + 1, b: b + 1 };
  return null;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-1/G-2 · KHÔNG CÒN SỐ HẾT HẠN
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
for (const f of FILES) {
  if (!existsSync(f)) {
    camGate.push(`thiếu ${rel(f)} — file này được git theo dõi, lẽ ra luôn có`);
    continue;
  }
  if (/(^|\/)(target|node_modules)\//.test(rel(f))) {
    camGate.push(`${rel(f)} nằm trong cây dựng — cổng không được đọc bản sao dựng`);
    continue;
  }
  const dong = readFileSync(f, 'utf8').split('\n');
  let batDuoc = 0;
  for (const { so, ly } of SO_HET_HAN) {
    const re = mauSo(so);
    for (let i = 0; i < dong.length; i += 1) {
      re.lastIndex = 0;
      if (!re.test(dong[i])) continue;
      const mien = duocMien(dong, i);
      if (mien) {
        boQua.push(`${rel(f)}:${i + 1} «${so} MB» — khối chú thích ${mien.a}–${mien.b} tự khai là kể lại`);
        continue;
      }
      batDuoc += 1;
      loi.push(`${rel(f)}:${i + 1} còn khai «${so} MB» — ${ly}\n      ${dong[i].trim()}`);
    }
  }
  if (batDuoc === 0) dat.push(`${rel(f)} — không còn số RAM hết hạn nào ngoài khối kể lại`);
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-3 · SỐ HIỆN HÀNH PHẢI CÓ MẶT Ở CẢ HAI FILE
   Nếu chỉ sửa một file thì hai nguồn sẽ nói hai con số khác nhau — đúng cái bệnh của lứa cũ.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
const reHienHanh = new RegExp(`(?<![\\d.,])${SO_HIEN_HANH}(?:[.,]\\d)?\\s*MB`);
for (const f of FILES) {
  if (!existsSync(f)) continue;
  if (!reHienHanh.test(readFileSync(f, 'utf8'))) {
    loi.push(`${rel(f)} không khai số phiên hiện hành «${SO_HIEN_HANH} MB» — đo lại thì phải sửa CẢ HAI file, và thêm số cũ vào SO_HET_HAN`);
  }
}
if (!loi.some((l) => l.includes('số phiên hiện hành'))) {
  dat.push(`cả hai file cùng khai một con số phiên hiện hành (${SO_HIEN_HANH} MB)`);
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-4 · SỐ KHÔNG ĐƯỢC TÁCH KHỎI ĐIỀU KIỆN ĐO — chỉ áp cho `registry.py`, file đi ra mắt Boss.

   ĐƠN VỊ XÉT LÀ CỤM, KHÔNG PHẢI DÒNG, VÀ CŨNG KHÔNG PHẢI «QUANH ĐÂY N KÝ TỰ».
   · Dòng chuỗi: cụm = một literal Python trọn vẹn (dòng mở + mọi dòng nối bắt đầu bằng `"`),
     tức đúng MỘT ô chữ mà Config Hub hiện ra. Python nối ngầm hai literal liền dòng, nên cụm
     phải được nối lại trước khi tìm — không thì dấu xuống dòng chẻ đôi cụm «preset đầy đủ» và
     cổng đỏ oan vì cách gõ, thứ chẳng liên quan gì tới điều nó canh.
   · Dòng chú thích: cụm = cả khối chú thích (một đoạn văn, điều kiện đo nằm cách vài dòng là
     bình thường và vẫn đọc được).
   Bản đầu của phép này dùng cửa sổ ±500 ký tự trên toàn file và đã BỊ BẮT ngay ở đối chứng đỏ:
   xoá sạch điều kiện khỏi một cảnh báo mà cổng vẫn xanh, vì cụm «preset đầy đủ» của một núm
   KHÁC lọt vào cửa sổ. Cửa sổ theo khoảng cách là một cái cân không biết mình đang cân gì.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
/** Nối literal Python đứng liền dòng (`"a "` ⏎ `"b"` → `"a b"`) — đúng luật nối ngầm của Python. */
const noiLiteral = (van) => van.replace(/"[ \t]*\r?\n[ \t]*"/g, '');

/** Cụm chứa dòng `i`: khối chú thích nếu là chú thích, còn lại là literal trọn vẹn. */
function cumChua(dong, i) {
  const laChu = (d) => /^\s*#/.test(d);
  if (laChu(dong[i])) {
    let a = i;
    while (a > 0 && laChu(dong[a - 1])) a -= 1;
    let b = i;
    while (b < dong.length - 1 && laChu(dong[b + 1])) b += 1;
    return { a, b, loai: 'chú thích' };
  }
  const noi = (d) => /^\s*"/.test(d);
  let a = i;
  while (a > 0 && noi(dong[a])) a -= 1;
  let b = i;
  while (b < dong.length - 1 && noi(dong[b + 1])) b += 1;
  return { a, b, loai: 'chuỗi hiển thị' };
}

const REG = FILES[0];
if (existsSync(REG)) {
  const dong = readFileSync(REG, 'utf8').split('\n');
  const re = new RegExp(`(?<![\\d.,])${SO_HIEN_HANH}(?:[.,]\\d)?\\s*MB`);
  let soLan = 0;
  let thieu = 0;
  for (let i = 0; i < dong.length; i += 1) {
    if (!re.test(dong[i])) continue;
    soLan += 1;
    const { a, b, loai } = cumChua(dong, i);
    const cum = noiLiteral(dong.slice(a, b + 1).join('\n'));
    for (const { ten, re: reDk } of DIEU_KIEN) {
      if (reDk.test(cum)) continue;
      thieu += 1;
      loi.push(`${rel(REG)}:${i + 1} khai «${SO_HIEN_HANH} MB» mà cả cụm ${loai} ${a + 1}–${b + 1} không có ${ten} — số tách khỏi điều kiện đo là đúng cái bẫy §B vừa sửa`);
    }
  }
  if (soLan === 0) camGate.push(`G-4 không tìm được lần khai «${SO_HIEN_HANH} MB» nào trong ${rel(REG)} — phép này đang chạy trên tập rỗng`);
  else if (thieu === 0) dat.push(`${soLan} cụm khai «${SO_HIEN_HANH} MB» trong registry.py đều kèm ảnh 44,8 MP + preset đầy đủ`);
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-5 · ĐỐI CHỨNG ÂM — máy quét phải SỦA đúng chỗ và IM đúng chỗ. Không có khối này thì một
   regex hỏng sẽ in ✓ mãi mãi, và «chưa ai kiểm» hoá thành «đã kiểm rồi».
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
{
  const phaiSua = [
    ['1600px tốn 67,6 MB một phiên', '67,6'],
    ['1600px costs 67.6 MB per session', '67,6'],
    ['900px tốn 42,2 MB', '42,2'],
    ['6 phiên nét = 406 MB', '406'],
    ['the estimate passes 540 MB', '540'],
  ];
  for (const [van, so] of phaiSua) {
    const re = mauSo(so);
    if (!re.test(van)) camGate.push(`đối chứng âm: mẫu «${so} MB» KHÔNG bắt được «${van}»`);
  }
  const phaiIm = [
    'đo được chậm hơn 67 lần',
    'measured 67× slower',
    'khổ nháp 600px do APP chọn',
    'đo thật trên ảnh 44,8 MP',
    'một khung 44,8 MP u8 là 134 MB',
    'trần tổng 480 MB',
  ];
  for (const van of phaiIm) {
    for (const { so } of SO_HET_HAN) {
      const re = mauSo(so);
      if (re.test(van)) camGate.push(`đối chứng âm: mẫu «${so} MB» đỏ OAN trên «${van}»`);
    }
  }
  // Đơn vị «MB» phải là BẮT BUỘC — nếu ai nới mẫu thành số trần thì «chậm hơn 67 lần» và
  // «khổ nháp 600px» sẽ đỏ oan, và người sau sẽ xoá một con số ĐÚNG để lấy màu xanh (bẫy ①).
  for (const { so } of SO_HET_HAN) {
    for (const viet of [so, so.replace(',', '.')]) {
      for (const duoi of ['lần', 'px', 'khung', '%', 'ms']) {
        if (mauSo(so).test(`ngưỡng ${viet} ${duoi}`)) {
          camGate.push(`đối chứng âm: mẫu «${so}» bắt cả «${viet} ${duoi}» — mẫu đã mất đòi hỏi đơn vị MB`);
        }
      }
    }
  }
  // `cumChua` phải cắt đúng ranh literal: nuốt sang literal HÀNG XÓM là cách một cụm điều kiện
  // của núm khác «cho mượn» chữ, và G-4 hoá thành cái cân không biết mình đang cân gì.
  const kh1 = ['                higher_vi="… 44,8 MP, preset đầy đủ …",', '                higher_en="… 353 MB trần trụi …",'];
  const c1 = cumChua(kh1, 1);
  if (c1.a !== 1 || c1.b !== 1) camGate.push('cumChua: nuốt sang literal hàng xóm — G-4 sẽ xanh giả nhờ chữ của núm khác');
  const kh2 = ['                higher_vi="đo trên ảnh 44,8 MP với preset "', '                          "đầy đủ: 353 MB",'];
  const c2 = cumChua(kh2, 1);
  if (c2.a !== 0 || c2.b !== 1) camGate.push('cumChua: không gom dòng nối của cùng một literal — G-4 sẽ đỏ oan vì cách xuống dòng');
  if (!/preset đầy đủ/.test(noiLiteral(kh2.join('\n')))) camGate.push('noiLiteral: không nối lại literal bị ngắt dòng — cụm điều kiện bị chẻ đôi');

  // Miễn trừ phải đúng CHIỀU: khối chú thích tự khai được miễn, chuỗi hiển thị thì không.
  const thu = [
    '# ba dòng cũ ở đây khai «1600px 67,6 MB»',
    '#: phiên nét = 406 MB». Con số ấy là lứa ĐỜI ĐẦU',
  ];
  if (!duocMien(thu, 0)) camGate.push('duocMien: khối chú thích tự khai là kể lại mà KHÔNG được miễn — sẽ ép người sau xoá lời giải thích');
  const thu2 = ['                higher_vi="… 1600px tốn 67,6 MB một phiên, dòng cũ …",'];
  if (duocMien(thu2, 0)) camGate.push('duocMien: MIỄN cho một chuỗi hiển thị — số chết sẽ lại ra tới mắt Boss (bẫy ③)');
  if (!camGate.length) dat.push('5 mẫu sủa đúng chỗ · 6 chuỗi + 40 biến thể thiếu đơn vị đều im · cumChua/noiLiteral/miễn-trừ đúng chiều');
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   BÁO CÁO
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
for (const d of dat) console.log(`  ✓ ${d}`);
for (const b of boQua) console.log(`  ⊘ BỎ QUA — ${b}`);

if (camGate.length) {
  console.error(`✗ GATE CÂM — ${camGate.length} máy quét không làm việc:`);
  for (const c of camGate) console.error('  ' + c);
  process.exit(1);
}
if (loi.length) {
  console.error(`✗ ${loi.length} chỗ còn khai số RAM hết hạn:`);
  for (const l of loi) console.error('  ' + l);
  console.error('\n  Số đúng: docs/BAY-RETOUCH.md §K10 · 1600px 353,3 MB · 900px 160,7 MB · trần 480 MB');
  console.error('  Đo lại thì SỬA CẢ HAI file và THÊM số cũ vào SO_HET_HAN của cổng này — đừng nới cổng.');
  process.exit(1);
}
console.log(
  `✓ số RAM phiên: ${dat.length} phép ✓ · ${boQua.length} ⊘ bỏ qua · ` +
    'không còn 67,6/42,2/406/540 MB ngoài khối kể lại, hai file cùng một con số hiện hành, ' +
    'mọi lần khai đều kèm điều kiện đo — đối chứng âm đều sủa.',
);
