/**
 * Runs the real parsing/validation pipeline against a CSV file and prints what it found.
 *
 * This is a verification harness, not a unit test suite: it exercises the exact code the app uses,
 * on the studio's real shooting log, and asserts the handful of facts that must hold. If any
 * assertion fails the process exits non-zero, so it is safe to run before every release.
 *
 *   npm run check:cut:csv -- scripts/cut/fixtures/demo-raw-source-log.csv
 */

import { readFileSync } from 'node:fs';
import { parseCsv, enabledSegments } from '../../src/cut/core/csv';
import {
  DEFAULT_LOG_SCHEMA,
  dungColumns,
  dungSchema,
  logSchemaEquals,
  normalizeLogSchema,
  sinhFileMau,
} from '../../src/cut/core/logSchema';
import { buildFileNames } from '../../src/cut/core/naming';
import { validateSegments } from '../../src/cut/core/validate';
import { formatDuration, formatTimecode } from '../../src/cut/core/timecode';

const file = process.argv[2] ?? 'scripts/cut/fixtures/demo-raw-source-log.csv';
const text = readFileSync(file, 'utf8');

const result = parseCsv(text);
const exported = enabledSegments(result.segments);
const issues = validateSegments(result.segments);
const names = buildFileNames(
  exported.map((s) => ({ id: s.id, rawName: s.rawName, part: s.part, start: s.start })),
  '.mp4',
);

const parents = result.segments.filter((s) => s.role === 'parent');
const sourceEnd = Math.max(...result.segments.map((s) => s.end));
const exportedDuration = exported.reduce((sum, s) => sum + (s.end - s.start), 0);

const line = (label: string, value: string | number) =>
  console.log(`  ${label.padEnd(34)} ${value}`);

console.log(`\n═══ ĐỌC CSV: ${file}\n`);
line('Dòng đã xét (từ dòng 3)', result.rowsExamined);
line('Đoạn đọc được', result.segments.length);
line('Dòng bị bỏ qua', result.skipped.length);
line('Nhận diện là dòng cha', parents.length);
line('Sẽ xuất ra file', exported.length);
line('Độ dài nguồn (theo CSV)', formatTimecode(sourceEnd));
line('Tổng thời lượng xuất', `${formatDuration(exportedDuration)} (${(exportedDuration / sourceEnd * 100).toFixed(0)}% nguồn)`);

if (result.skipped.length) {
  console.log('\n─── Dòng bỏ qua');
  result.skipped.forEach((s) => console.log(`  dòng ${s.rowNumber}: ${s.reason}`));
}

console.log('\n─── Dòng cha (không xuất)');
parents.forEach((p) =>
  console.log(
    `  dòng ${p.source.rowNumber}  ${formatTimecode(p.start)} → ${formatTimecode(p.end)}  ` +
      `"${p.part}"  (${p.childRowNumbers.length} bước con)`,
  ),
);

console.log(`\n─── Kiểm tra dữ liệu (${issues.length} mục)`);
for (const issue of issues) {
  const badge = issue.level === 'error' ? 'LỖI ' : issue.level === 'warning' ? 'CẢNH' : 'INFO';
  console.log(`  [${badge}] ${issue.title}`);
  console.log(`         ${issue.detail}`);
  if (issue.resolution) console.log(`         → ${issue.resolution}`);
}

console.log('\n─── Tên file xuất ra (5 dòng đầu + 3 dòng bị sửa nhiều nhất)');
const byChange = [...names].sort((a, b) => b.reasons.length - a.reasons.length);
[...names.slice(0, 5), ...byChange.slice(0, 3)].forEach((n, i, arr) => {
  if (arr.findIndex((x) => x.id === n.id) !== i) return;
  console.log(`  ${n.fileName}`);
  if (n.reasons.length) console.log(`      (${n.reasons.join('; ')})`);
});

// ── Assertions ───────────────────────────────────────────────────────────────
const failures: string[] = [];
const expect = (label: string, condition: boolean, detail: string) => {
  if (!condition) failures.push(`${label}: ${detail}`);
};

expect('không mất dòng', result.segments.length + result.skipped.length === result.rowsExamined,
  `${result.segments.length} + ${result.skipped.length} ≠ ${result.rowsExamined}`);

expect('tên file hợp lệ', names.every((n) => !/[:/\\<>"|?*]/.test(n.fileName)),
  `còn tên chứa ký tự cấm: ${names.filter((n) => /[:/\\<>"|?*]/.test(n.fileName)).map((n) => n.fileName).join(', ')}`);

expect('tên file không trùng', new Set(names.map((n) => n.fileName.toLowerCase())).size === names.length,
  'có tên file trùng nhau');

expect('tên file không quá dài', names.every((n) => Buffer.byteLength(n.fileName, 'utf8') <= 255),
  'có tên vượt 255 byte');

expect('không xuất trùng thời lượng', exportedDuration <= sourceEnd * 1.05,
  `xuất ${exportedDuration}s từ nguồn ${sourceEnd}s`);

expect('mọi đoạn đều có độ dài dương', exported.every((s) => s.end > s.start),
  'có đoạn end <= start');

// ── TEMPLATE CỘT THEO THỨ TỰ (lệnh Đại ca 04/09) ─────────────────────────────
/*
 * VÌ SAO phần này tồn tại: mô hình cột đã ĐẢO — nguồn sự thật về vị trí giờ là `cot` (cột 1, cột
 * 2, cột 3…), còn `columns`/`fallbackIndex` là dẫn xuất. Ba thứ có thể vỡ trong im lặng và không
 * gate nào khác chạm tới: (1) `fallbackIndex` không còn theo thứ tự mảng, (2) file cài đặt/dự án
 * ĐỜI CŨ (chỉ có `columns`) đọc ra template rỗng, (3) file KHÔNG có tiêu đề đọc lệch cột. Mỗi lỗi
 * ấy đều cắt ĐÚNG số clip với NỘI DUNG SAI — thứ chỉ phát hiện ra khi xem lại footage đã render.
 */
console.log('\n─── Template cột theo thứ tự (mô hình `cot`)');
{
  // 1. Hợp đồng 04/09 phải nguyên vẹn: `DEFAULT_COT` + `ALIAS_GOC` dựng lại đúng sáu spec cũ.
  const macDinh = JSON.stringify(DEFAULT_LOG_SCHEMA.columns);
  const dongBang =
    '{"start":{"aliases":["START","TC IN","IN","Time in","Bắt đầu","Vào","Từ"],"required":true,"format":"timecode","fallbackIndex":0},' +
    '"end":{"aliases":["END","TC OUT","OUT","Time out","Kết thúc","Ra","Đến"],"required":true,"format":"timecode","fallbackIndex":1},' +
    '"part":{"aliases":["PART","Step","Scene","Bước","Phần","Cảnh"],"required":false,"format":"text","fallbackIndex":2},' +
    '"product":{"aliases":["PRODUCT","Sản phẩm","SP"],"required":false,"format":"text","fallbackIndex":3},' +
    '"detail":{"aliases":["DETAIL INFOR","Detail info","Detail","Details","Description","Notes","Note","Chi tiết","Mô tả","Ghi chú"],"required":false,"format":"text","fallbackIndex":4},' +
    '"fileName":{"aliases":["File Name","Filename","Name","Output","Clip","Tên file","Tên"],"required":false,"format":"text","fallbackIndex":5}}';
  expect('DEFAULT_LOG_SCHEMA.columns không đổi một byte sau khi đảo mô hình',
    macDinh === dongBang, macDinh);

  // 2. `fallbackIndex` SINH RA từ chỉ số trong `cot` — đổi thứ tự là đổi cột, không có bước tay.
  const daoNguoc = dungColumns([
    { vai: 'fileName', tieuDe: 'File Name' },
    { vai: null, tieuDe: 'Ghi chú' },
    { vai: 'start', tieuDe: 'START' },
    { vai: 'end', tieuDe: 'END' },
  ]);
  expect('vị trí đi theo thứ tự mảng `cot`',
    daoNguoc.fileName.fallbackIndex === 0 && daoNguoc.start.fallbackIndex === 2 && daoNguoc.end.fallbackIndex === 3,
    JSON.stringify([daoNguoc.fileName.fallbackIndex, daoNguoc.start.fallbackIndex, daoNguoc.end.fallbackIndex]));
  expect('vai không có cột ⇒ fallbackIndex null và không còn bí danh',
    daoNguoc.part.fallbackIndex === null && daoNguoc.part.aliases.length === 0,
    JSON.stringify(daoNguoc.part));
  expect('tiêu đề rỗng ⇒ chỉ đọc theo vị trí (không dò tiêu đề)',
    dungColumns([{ vai: 'start', tieuDe: '' }]).start.aliases.length === 0, 'vẫn còn bí danh');

  // 3. Schema ĐỜI CŨ (chỉ có `columns`) phải suy ra được `cot` — không được vỡ, không được rỗng.
  const doiCu = normalizeLogSchema({
    id: 'cu', name: 'Đời cũ', headerRow: 'auto', dataStartRow: 'auto', delimiter: 'auto',
    columns: {
      start: { aliases: ['START'], required: true, format: 'timecode', fallbackIndex: 2 },
      end: { aliases: ['END'], required: true, format: 'timecode', fallbackIndex: 0 },
      part: { aliases: [], required: false, format: 'text', fallbackIndex: null },
      product: { aliases: [], required: false, format: 'text', fallbackIndex: null },
      detail: { aliases: [], required: false, format: 'text', fallbackIndex: null },
      fileName: { aliases: ['File Name'], required: false, format: 'text', fallbackIndex: 1 },
    },
  });
  expect('blob đời cũ đọc ra `cot` theo đúng fallbackIndex đã lưu',
    JSON.stringify(doiCu?.cot.map((c) => c.vai)) === JSON.stringify(['end', 'fileName', 'start']),
    JSON.stringify(doiCu?.cot));
  expect('blob đời cũ giữ nguyên vị trí sau khi dựng lại',
    doiCu?.columns.start.fallbackIndex === 2 && doiCu?.columns.end.fallbackIndex === 0,
    JSON.stringify(doiCu?.columns.start.fallbackIndex));
  expect('blob KHÔNG có columns lẫn cot ⇒ về template mặc định, không rỗng',
    normalizeLogSchema({ id: 'x', name: 'X' })?.cot.length === 6, 'template rỗng');
  expect('round-trip JSON của mặc định trả lại đúng mặc định',
    logSchemaEquals(normalizeLogSchema(JSON.parse(JSON.stringify(DEFAULT_LOG_SCHEMA)))!, DEFAULT_LOG_SCHEMA),
    'khác mặc định sau round-trip');

  // 4. File KHÔNG tiêu đề đi theo ĐÚNG thứ tự Đại ca đặt — đây là cả lý do của lệnh 04/09.
  const tuDat = dungSchema({
    id: 'daica', name: 'Đại ca', headerRow: 'auto', dataStartRow: 'auto', delimiter: ',',
    cot: [
      { vai: 'detail', tieuDe: '' },
      { vai: 'start', tieuDe: '' },
      { vai: 'end', tieuDe: '' },
      { vai: null, tieuDe: '' },
      { vai: 'fileName', tieuDe: '' },
    ],
  });
  const khongTieuDe = 'Cảnh mở,0:00:00,0:00:10,bỏ qua tôi,CLIP_A\nBước 1,0:00:10,0:00:25,bỏ qua tôi,CLIP_B\n';
  const doc = parseCsv(khongTieuDe, { schema: tuDat });
  expect('file không tiêu đề: đọc đủ hàng theo thứ tự cột đã đặt',
    doc.segments.length === 2 && doc.skipped.length === 0,
    `${doc.segments.length} đoạn / ${doc.skipped.length} bỏ qua`);
  expect('file không tiêu đề: mốc thời gian lấy đúng cột B và C',
    doc.segments[0]?.start === 0 && doc.segments[0]?.end === 10 && doc.segments[1]?.start === 10,
    JSON.stringify(doc.segments.map((s) => [s.start, s.end])));
  expect('cột «bỏ qua» không làm lệch cột sau nó',
    doc.segments[0]?.rawName === 'CLIP_A' && doc.segments[1]?.rawName === 'CLIP_B',
    JSON.stringify(doc.segments.map((s) => s.rawName)));
  // Đối chứng: cùng file, template mặc định (A=start) ⇒ KHÔNG đọc được — chứng minh thứ tự có tác dụng.
  expect('đối chứng: cùng file với template mặc định thì hỏng',
    parseCsv(khongTieuDe).segments.length === 0,
    'template mặc định vẫn đọc được — thứ tự cột không có tác dụng');

  // 5. FILE MẪU tải về phải nạp lại được bằng chính template đã sinh ra nó.
  const mau = sinhFileMau(tuDat);
  const docMau = parseCsv(mau, { schema: tuDat });
  expect('file mẫu nạp lại bằng chính template ⇒ đọc ra 2 hàng ví dụ',
    docMau.segments.length === 2, `${docMau.segments.length} đoạn`);
  const mauMacDinh = sinhFileMau(DEFAULT_LOG_SCHEMA);
  expect('file mẫu của template mặc định mở hàng đầu bằng đúng tiêu đề studio',
    mauMacDinh.split('\n')[0] === 'START,END,PART,PRODUCT,DETAIL INFOR,File Name',
    mauMacDinh.split('\n')[0]);
  expect('file mẫu của template mặc định nạp lại được',
    parseCsv(mauMacDinh).segments.length === 2, `${parseCsv(mauMacDinh).segments.length} đoạn`);

  // 6. Fixtures 04/09 — cột đảo, tiêu đề VI + dấu «;», và log KHÔNG có hàng tên dự án.
  const fixtures = [
    // Cột đảo lung tung, tiêu đề EN ở hàng 2 — vai phải đi theo TIÊU ĐỀ, không theo vị trí.
    { ten: 'log-shuffled-columns.csv', soDoan: 5, hangDau: 3, tenDau: 'DEMO_L2 Intro - Before/after' },
    // Tiêu đề tiếng Việt + dấu «;».
    { ten: 'log-vi-headers.csv', soDoan: 3, hangDau: 3, tenDau: 'DEMO_L4 Mở đầu' },
    // KHÔNG có hàng tên dự án: dữ liệu bắt đầu ở hàng 2, không phải hàng 3 (lỗi cũ nuốt hàng đầu).
    { ten: 'log-no-title-row.csv', soDoan: 3, hangDau: 2, tenDau: 'DEMO_L3 Intro' },
  ] as const;
  for (const { ten, soDoan, hangDau, tenDau } of fixtures) {
    let r;
    try {
      r = parseCsv(readFileSync(`scripts/cut/fixtures/${ten}`, 'utf8'));
    } catch {
      expect(`fixture ${ten} đọc được`, false, 'không mở được file');
      continue;
    }
    expect(`fixture ${ten}: không mất hàng nào`, r.skipped.length === 0,
      r.skipped.map((s) => `dòng ${s.rowNumber}: ${s.reason}`).join(' | '));
    expect(`fixture ${ten}: đọc ra ${soDoan} đoạn`, r.segments.length === soDoan,
      `${r.segments.length} đoạn`);
    expect(`fixture ${ten}: dữ liệu bắt đầu ở hàng ${hangDau}`, r.resolution.dataStartRow === hangDau,
      `hàng ${r.resolution.dataStartRow}`);
    expect(`fixture ${ten}: cột tên file lấy đúng ô`, r.segments[0]?.rawName === tenDau,
      `đọc ra "${r.segments[0]?.rawName}"`);
  }
}

console.log('');
if (failures.length) {
  console.log(`✗ ${failures.length} KIỂM TRA THẤT BẠI`);
  failures.forEach((f) => console.log(`  - ${f}`));
  process.exit(1);
}
console.log('✓ Tất cả kiểm tra đều đạt');
