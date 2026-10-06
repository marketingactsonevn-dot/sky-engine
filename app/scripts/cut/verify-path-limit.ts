/**
 * Proves the Windows 260-character path limit is honoured — on a Mac, which is the only place this
 * project has ever run.
 *
 * Why this needs its own gate rather than a code review: the failure it guards CANNOT HAPPEN HERE.
 * macOS and Linux cap a single filename at 255 bytes and do not care at all how deep the folder is,
 * so every existing test passes on a path that Windows would refuse outright. The defect is
 * therefore invisible to the machine that wrote the code and fatal on the machine that runs it — and
 * it fails in the worst possible shape: part-way through a batch, with clips already on disk, so the
 * output folder looks like a finished delivery.
 *
 * What is proven here is arithmetic and string handling, and that is exactly what can be proven from
 * a Mac. What is NOT proven, and is stated rather than implied: that a real Windows machine refuses
 * the path we predict it refuses. Nothing on this machine can establish that.
 *
 *   npm run check:paths
 */

import { readFileSync } from 'node:fs';

import { parseCsv, enabledSegments } from '../../src/cut/core/csv';
import {
  buildFileNames,
  fileNameCharBudget,
  truncateToChars,
} from '../../src/cut/core/naming';
import { buildExportPlan } from '../../src/cut/services/mediaExportService';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';
// Lý do đổi tên nay DỊCH tại chỗ theo `getLang()` (C-11, 05/09 đêm); node không có localStorage nên
// mặc định là 'vi' — khoá 'en' để các phép `includes('Duplicate name')` dưới đây vẫn đo đúng câu.
import { setLang } from '../../src/lib/i18n';
setLang('en');

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/** The limit Windows actually enforces on a whole path, including the terminating null. */
const MAX_PATH = 260;

/** A studio folder of the shape the operator described, and a deliberately punishing one. */
const NORMAL_DIR = 'D:\\Du an\\2026\\Thang 7\\BCPP\\Glossy Eye Bunny\\clips';
const DEEP_DIR =
  'D:\\Du an khach hang\\2026\\Thang 7 - chien dich mua he\\BCPP - Beauty Camp Product Push\\' +
  'Glossy Eye Bunny - bo suu tap mua he 2026\\Ban dung hoan thien\\clips';

/**
 * A real column-F value from this kind of log: long, Vietnamese, and 2–3 bytes per accented letter.
 * At 180 bytes the existing cap leaves roughly 90 characters — which fits on macOS and, in a deep
 * folder, does not fit on Windows.
 */
const LONG_VN =
  'Close-up Skincare buoc 4 - Thoa kem duong am va primer chuan bi nen cho lop trang diem ' +
  'mua he tuoi mat cua bo suu tap Glossy Eye Bunny quay tai studio tang 3';

function input(id: string, rawName: string, start: number) {
  return { id, rawName, part: id, start };
}

function segment(id: string, rawFileName: string, start: number): VideoSegment {
  return {
    id,
    startTime: start,
    endTime: start + 5,
    timelineStart: start,
    tag: id,
    rawFileName,
    isRetained: true,
    cutMode: null,
    overlayIds: [],
    musicIds: [],
  };
}

/** The full path a clip will be written to, exactly as Windows would count it. */
function fullPath(dir: string, fileName: string): number {
  return dir.replace(/[\\/]+$/, '').length + 1 + fileName.length;
}

console.log('\n═══ GIỚI HẠN ĐƯỜNG DẪN 260 KÝ TỰ CỦA WINDOWS\n');

// ── 1. Tên dài trong thư mục sâu: rút ngắn, không gãy ────────────────────────
console.log('─── Tên tiếng Việt dài trong thư mục sâu');

const deep = buildFileNames([input('a', LONG_VN, 0)], '.mp4', { outputDir: DEEP_DIR });
const deepName = deep[0].fileName;

check(
  'vẫn có tên file để ghi (không bị từ chối)',
  deep[0].refused === undefined && deepName.length > 0,
  deep[0].refused ?? 'tên rỗng',
);
check(
  `cả đường dẫn nằm dưới ${MAX_PATH} ký tự`,
  fullPath(DEEP_DIR, deepName) < MAX_PATH,
  `${fullPath(DEEP_DIR, deepName)} ký tự`,
);
check(
  'tên đã bị rút ngắn thật (không phải trùng hợp)',
  deepName.length < `${LONG_VN}.mp4`.length,
  `${deepName.length} vs ${LONG_VN.length + 4}`,
);
check(
  'người vận hành được báo, kèm lý do đọc được',
  deep[0].changed && deep[0].reasons.some((r) => r.includes('Shortened to fit')),
  deep[0].reasons.join(' / ') || '(không có lý do nào)',
);
check(
  'tên rút gọn là phần ĐẦU của tên trong log, không phải một tên khác',
  LONG_VN.startsWith(deepName.replace(/\.mp4$/, '')),
  deepName,
);
console.log(`     → ${deepName}`);

// ── 2. Cắt đúng ranh giới ký tự ──────────────────────────────────────────────
console.log('\n─── Cắt đúng ranh giới ký tự (không xẻ đôi chữ có dấu)');

// NFC: một ký tự có dấu là MỘT code point.
const NFC = 'Thoa kem dưỡng ẩm và primer chuẩn bị nền cho lớp trang điểm mùa hè'.normalize('NFC');
for (let n = 1; n <= NFC.length; n += 1) {
  const cut = truncateToChars(NFC, n);
  if (cut.length > n) {
    check('NFC: không bao giờ vượt quá số ký tự cho phép', false, `n=${n} → ${cut.length}`);
    break;
  }
  if (!NFC.startsWith(cut) && cut !== '') {
    check('NFC: kết quả luôn là phần đầu của tên gốc', false, `n=${n} → "${cut}"`);
    break;
  }
  if (n === NFC.length) check('NFC: cắt ở mọi độ dài đều hợp lệ', true);
}

// NFD: macOS trả tên file về ở dạng này — "ề" là `e` + hai dấu rời. Cắt vào giữa cụm sẽ biến
// "dưỡng" thành "duong" một cách âm thầm, tức là ĐỔI CHỮ chứ không phải rút gọn.
const NFD = NFC.normalize('NFD');
let nfdOk = true;
for (let n = 1; n <= NFD.length; n += 1) {
  const cut = truncateToChars(NFD, n);
  if (cut.length > n) {
    nfdOk = false;
    check('NFD: không vượt quá số ký tự cho phép', false, `n=${n} → ${cut.length}`);
    break;
  }
  // Không được bắt đầu bằng dấu mồ côi, và không được kết thúc bằng chữ cái vừa bị tước dấu.
  if (/^\p{M}/u.test(cut)) {
    nfdOk = false;
    check('NFD: không để lại dấu mồ côi ở đầu', false, `n=${n}`);
    break;
  }
  const nextIsMark = /^\p{M}/u.test(NFD.slice(cut.length));
  if (nextIsMark) {
    nfdOk = false;
    check('NFD: không cắt giữa chữ cái và dấu của nó', false, `n=${n} → "${cut}"`);
    break;
  }
}
if (nfdOk) check('NFD: mọi vị trí cắt đều giữ nguyên chữ có dấu', true);

check(
  'không để lại dấu chấm hoặc dấu cách ở cuối (Windows không mở được file như vậy)',
  !/[. ]$/.test(truncateToChars('Buoc 4 . Thoa kem duong    xong', 12)),
  `"${truncateToChars('Buoc 4 . Thoa kem duong    xong', 12)}"`,
);

// ── 3. Rút ngắn KHÔNG được tạo ra trùng tên ──────────────────────────────────
console.log('\n─── Rút ngắn không được tạo ra trùng tên');

// Hai dòng chỉ khác nhau ở phần đuôi — đúng chỗ mà lưỡi dao cắt đi.
const twinA = `${LONG_VN} - goc may A`;
const twinB = `${LONG_VN} - goc may B`;
const twins = buildFileNames(
  [input('a', twinA, 0), input('b', twinB, 5)],
  '.mp4',
  { outputDir: DEEP_DIR },
);

check(
  'hai tên bị cắt về cùng một chỗ vẫn ra hai file khác nhau',
  twins[0].fileName !== twins[1].fileName,
  `cả hai đều là ${twins[0].fileName}`,
);
check(
  'file thứ hai được đánh dấu là trùng tên',
  twins[1].reasons.some((r) => r.includes('Duplicate name')),
  twins[1].reasons.join(' / '),
);
check(
  'hậu tố _2 vẫn nằm trong giới hạn đường dẫn',
  twins.every((n) => fullPath(DEEP_DIR, n.fileName) < MAX_PATH),
  twins.map((n) => fullPath(DEEP_DIR, n.fileName)).join(', '),
);
console.log(`     → ${twins[0].fileName}`);
console.log(`     → ${twins[1].fileName}`);

/**
 * Trường hợp âm thầm nhất, và là lý do việc cắt và việc chống trùng phải làm cùng một lượt:
 * một dòng bị cắt thành ĐÚNG cái tên mà một dòng khác vốn đã mang sẵn.
 *
 * Thư mục được dựng dài chính xác để chỗ trống cho phần tên là 40 ký tự — đúng bằng độ dài của
 * `shortened` — nên nếu hai bước làm rời nhau thì hai clip sẽ ghi đè lên nhau, không một lời báo.
 */
const STEALTH_ROOM = 40;
const stealthDir = `D:\\${'x'.repeat(300)}`.slice(0, MAX_PATH - 1 - STEALTH_ROOM - '.mp4'.length - 1);
const shortened = truncateToChars(LONG_VN, STEALTH_ROOM);
const stealth = buildFileNames([input('a', LONG_VN, 0), input('b', shortened, 5)], '.mp4', {
  outputDir: stealthDir,
});

check(
  'bối cảnh dựng đúng: chỗ trống cho tên đúng bằng độ dài tên ngắn',
  fileNameCharBudget(stealthDir) - '.mp4'.length === STEALTH_ROOM,
  `${fileNameCharBudget(stealthDir) - 4} ≠ ${STEALTH_ROOM}`,
);
check(
  'dòng dài bị cắt về đúng tên mà dòng kia đang có (nếu không, phép thử vô nghĩa)',
  truncateToChars(LONG_VN, STEALTH_ROOM) === shortened,
  'không tái hiện được va chạm',
);
check(
  'tên bị cắt không được đè lên một tên đã có sẵn',
  stealth[0].fileName !== stealth[1].fileName,
  `cả hai đều là ${stealth[0].fileName}`,
);
check(
  'clip bị đổi tên vì va chạm được nêu lý do',
  stealth[1].reasons.some((r) => r.includes('Duplicate name')),
  stealth[1].reasons.join(' / ') || '(không có lý do)',
);
console.log(`     → ${stealth[0].fileName}`);
console.log(`     → ${stealth[1].fileName}`);

// Mười dòng cùng tên trong thư mục sâu: mọi file phải khác nhau và đều vừa đường dẫn.
const many = buildFileNames(
  Array.from({ length: 10 }, (_, i) => input(`s${i}`, LONG_VN, i)),
  '.mp4',
  { outputDir: DEEP_DIR },
);
check(
  '10 dòng trùng tên → 10 file khác nhau',
  new Set(many.map((n) => n.fileName.toLowerCase())).size === 10,
  `${new Set(many.map((n) => n.fileName.toLowerCase())).size}/10`,
);
check(
  'cả 10 file đều nằm trong giới hạn đường dẫn',
  many.every((n) => fullPath(DEEP_DIR, n.fileName) < MAX_PATH),
  many.map((n) => fullPath(DEEP_DIR, n.fileName)).join(', '),
);

// ── 4. Thư mục quá sâu: TỪ CHỐI, không cắt cụt ───────────────────────────────
console.log('\n─── Thư mục quá sâu thì từ chối, chứ không cắt cụt');

const impossible = `D:\\${'thu muc rat dai\\'.repeat(15)}clips`;
const refusedNames = buildFileNames([input('a', LONG_VN, 0)], '.mp4', {
  outputDir: impossible,
});

check(
  'clip bị từ chối chứ không nhận một cái tên vô nghĩa',
  refusedNames[0].refused !== undefined,
  `vẫn nhận tên: ${refusedNames[0].fileName}`,
);
check(
  'lời từ chối nói rõ phải làm gì',
  (refusedNames[0].refused ?? '').includes('closer to the top of the drive'),
  refusedNames[0].refused ?? '(không có)',
);
check(
  'lời từ chối nêu đúng con số 260',
  (refusedNames[0].refused ?? '').includes('260'),
  refusedNames[0].refused ?? '(không có)',
);
check(
  'budget âm được nhận ra chứ không bị bỏ qua',
  fileNameCharBudget(impossible) < 12,
  `${fileNameCharBudget(impossible)}`,
);
console.log(`     → ${refusedNames[0].refused}`);

// Và điều đó phải đi tới tận kế hoạch render, nơi người vận hành nhìn thấy nó.
const refusedPlan = buildExportPlan({
  segments: [segment('a', LONG_VN, 0), segment('b', `${LONG_VN} hai`, 10)],
  settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: impossible },
  sourceName: 'master.mp4',
});
check(
  'kế hoạch render không chứa clip nào không ghi được',
  refusedPlan.items.length === 0,
  `${refusedPlan.items.length} clip vẫn được xếp hàng`,
);
check(
  'mọi clip bị loại đều kèm lý do, hiện trong hộp thoại CUT',
  refusedPlan.excluded.length === 2 &&
    refusedPlan.excluded.every((e) => e.reason.includes('output folder path')),
  `${refusedPlan.excluded.length} — ${refusedPlan.excluded[0]?.reason ?? ''}`,
);

// ── 5. Không được đổi bất kỳ tên nào vốn đã vừa ──────────────────────────────
console.log('\n─── Không đổi bất kỳ tên nào vốn đã vừa');

const csv = parseCsv(readFileSync('scripts/cut/fixtures/demo-raw-source-log.csv', 'utf8'));
const rows = enabledSegments(csv.segments).map((s) => ({
  id: s.id,
  rawName: s.rawName,
  part: s.part,
  start: s.start,
}));

const before = buildFileNames(rows, '.mp4');
const afterNormal = buildFileNames(rows, '.mp4', { outputDir: NORMAL_DIR });
const afterMac = buildFileNames(rows, '.mp4', {
  outputDir: '/Users/studio/Documents/Du an/2026/Glossy Eye Bunny/clips',
});

check(
  `${before.length} tên thật từ log: thư mục Windows bình thường không đổi gì`,
  before.every((n, i) => n.fileName === afterNormal[i].fileName),
  before
    .map((n, i) => (n.fileName === afterNormal[i].fileName ? '' : `${n.fileName} → ${afterNormal[i].fileName}`))
    .filter(Boolean)
    .join(', '),
);
check(
  'thư mục macOS bình thường cũng không đổi gì',
  before.every((n, i) => n.fileName === afterMac[i].fileName),
  'có tên bị đổi',
);
check(
  'không tên nào bị gắn lý do "Shortened to fit" một cách thừa thãi',
  afterNormal.every((n) => !n.reasons.some((r) => r.includes('Shortened to fit'))),
  'có lý do thừa',
);
check(
  'không clip nào bị từ chối trong thư mục bình thường',
  afterNormal.every((n) => n.refused === undefined),
  'có clip bị từ chối',
);

// Cùng một log, có tiền tố 01_ và không có: cả hai đều phải giữ nguyên khi thư mục bình thường.
const prefixBefore = buildFileNames(rows, '.mp4', { indexPrefix: true });
const prefixAfter = buildFileNames(rows, '.mp4', { indexPrefix: true, outputDir: NORMAL_DIR });
check(
  'bật tiền tố 01_ cũng không đổi gì',
  prefixBefore.every((n, i) => n.fileName === prefixAfter[i].fileName),
  'có tên bị đổi khi bật tiền tố',
);
check(
  'mọi tên thật đều vừa đường dẫn Windows trong thư mục của studio',
  afterNormal.every((n) => fullPath(NORMAL_DIR, n.fileName) < MAX_PATH),
  `dài nhất: ${Math.max(...afterNormal.map((n) => fullPath(NORMAL_DIR, n.fileName)))}`,
);

console.log('');
if (failures.length) {
  console.log(`✗ ${failures.length} KIỂM TRA THẤT BẠI`);
  process.exit(1);
}
console.log('✓ Giới hạn đường dẫn Windows được tôn trọng — ở đây là kiểm chứng bằng SỐ HỌC,');
console.log('  chạy được trên mọi hệ điều hành. Phần hành vi thật trên đĩa Windows —');
console.log('  FFmpeg ghi tên có dấu, tên bị rút ngắn, hậu tố _2 — nằm ở `npm run check:windows:real`,');
console.log('  và đã chạy đạt trên Windows 11 ngày 28/07/2026.');
