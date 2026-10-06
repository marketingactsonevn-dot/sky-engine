/**
 * GATE LỊCH SỬ BỀN MINIMAX — `npm run check:minimax:history`.
 *
 * Chạy CHÍNH mã sản xuất (`src/minimax/core/history.ts`) qua tsx — không chép lại serializer
 * trong gate (bản chép là bản sẽ lệch). Đóng đinh 5 lời hứa của plan:
 *   1. prompt tiếng Việt (dấu, emoji) round-trip nguyên từng ký tự;
 *   2. seed 64-bit dạng CHUỖI sống sót — không một lượt parse-number nào ăn mất chữ số cuối;
 *   3. >100 bản ghi bị cắt còn 100 MỚI NHẤT;
 *   4. KHÔNG byte media thô / path tham chiếu nào bị serialize ra file;
 *   5. outputPath trỏ file đã mất KHÔNG làm hỏng lượt parse; một bản ghi sứt không kéo cả
 *      file xuống (đọc khoan dung), khung sai thì ném MỘT câu.
 */
import { isDeepStrictEqual } from 'node:util';
import { buildHistoryDoc, HISTORY_PERSIST_LIMIT, libraryTuNguon, parseHistoryDoc, tenFileCuaPath } from '../../src/minimax/core/history';
import type { MiniMaxHistoryItem, MiniMaxUpscaleItem } from '../../src/minimax/core/types';

let dem = 0;
let hong = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) {
    console.log(`  ✓ ${ten}`);
  } else {
    hong += 1;
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

function itemMau(phan: Partial<MiniMaxHistoryItem>): MiniMaxHistoryItem {
  return {
    id: 'id-mau',
    createdAt: '2026-08-28T04:00:00.000Z',
    mode: 't2v',
    prompt: 'a red fox',
    outputPath: '/Users/thu/Movies/SKY Engine/MiniMax/H3_2026-08-28_040000_a1b2c3.mp4',
    width: 512,
    height: 288,
    frames: 22,
    fps: 24,
    seed: '42',
    preset: 'draft',
    memoryMode: 'fast',
    references: [],
    ...phan,
  };
}

/* ── 1 · Round-trip tiếng Việt + đủ trường ─────────────────────────────────────────────────── */
{
  const prompt = 'Cô gái áo dài đứng giữa phố cổ Hội An lúc hoàng hôn 🏮 — máy quay lướt chậm';
  const goc = itemMau({
    id: 'vi-1',
    prompt,
    mode: 'i2v',
    preset: 'high',
    memoryMode: 'lowMemory',
    firstFrameName: 'ảnh đầu vào (bản chụp).jpg',
    lastFrameName: 'khung cuối.png',
    width: 768,
    height: 1344,
    frames: 243,
  });
  const ra = parseHistoryDoc(buildHistoryDoc([goc])).items;
  // So bằng deep-equal chứ không so chuỗi JSON: thứ tự KHOÁ khác nhau (spread thêm trường sau)
  // không phải là khác dữ liệu.
  check('round-trip 1 bản ghi giữ nguyên từng trường', isDeepStrictEqual(ra[0], goc));
  check('prompt tiếng Việt + emoji nguyên vẹn', ra[0]?.prompt === prompt);
  check('tên frame tiếng Việt có dấu cách nguyên vẹn', ra[0]?.firstFrameName === 'ảnh đầu vào (bản chụp).jpg');
}

/* ── 2 · Seed 64-bit là CHUỖI, không mất chữ số ────────────────────────────────────────────── */
{
  // 2^64 - 1 = vượt Number.MAX_SAFE_INTEGER gần 2048 lần — một lượt Number() là sai ngay đuôi.
  const seed = '18446744073709551615';
  const ra = parseHistoryDoc(buildHistoryDoc([itemMau({ id: 's64', seed })])).items;
  check('seed 64-bit round-trip đủ 20 chữ số', ra[0]?.seed === seed);
  check('seed vẫn là string sau parse', typeof ra[0]?.seed === 'string');
  // Đối chứng: bản ghi trên đĩa mà seed là NUMBER (tay ghi khác đã làm tròn) thì bị LOẠI —
  // nhận nó là hợp thức hoá một bản ghi không tái lập được.
  const doc = JSON.parse(buildHistoryDoc([itemMau({ id: 'num' })])) as { items: Array<Record<string, unknown>> };
  doc.items[0].seed = 18446744073709551615;
  check('bản ghi seed-là-number bị loại (đọc khoan dung)', parseHistoryDoc(JSON.stringify(doc)).items.length === 0);
}

/* ── 3 · Trần 100 — giữ 100 MỚI NHẤT ───────────────────────────────────────────────────────── */
{
  const nhieu = Array.from({ length: 130 }, (_, i) => itemMau({ id: `h-${i}`, prompt: `lượt ${i}` }));
  // Trần phải được cắt NGAY LÚC GHI, không chỉ lúc đọc: parse cũng tự cắt (phòng thủ hai lớp),
  // nên soi thẳng doc thô — bỏ phép cắt bên build là dòng này đỏ dù round-trip vẫn ra 100
  // (mutation 1 của 06-pha-thu-gate.log đã chứng minh lớp đọc một mình che được lớp ghi).
  const tho = JSON.parse(buildHistoryDoc(nhieu)) as { items: unknown[] };
  check('doc THÔ trên đĩa cũng chỉ mang tối đa 100 bản ghi (cắt lúc ghi, không ỷ lúc đọc)', tho.items.length === HISTORY_PERSIST_LIMIT);
  const ra = parseHistoryDoc(buildHistoryDoc(nhieu)).items;
  check(`>100 bản ghi bị cắt còn đúng ${HISTORY_PERSIST_LIMIT}`, ra.length === HISTORY_PERSIST_LIMIT);
  check('phần giữ lại là 100 bản ĐẦU danh sách (mới nhất đứng đầu)', ra[0]?.id === 'h-0' && ra[99]?.id === 'h-99');
  check('bản thứ 101 trở đi không còn', !ra.some((h) => h.id === 'h-100'));
}

/* ── 4 · Không byte media thô / path tham chiếu trong file ─────────────────────────────────── */
{
  const doc = buildHistoryDoc([
    itemMau({
      id: 'ref-1',
      mode: 'reference',
      references: [
        { kind: 'image', displayName: 'người mẫu.jpg' },
        { kind: 'videoAudio', displayName: 'clip nền.mp4' },
      ],
    }),
  ]);
  const khoa = new Set<string>();
  JSON.parse(doc, (k, v) => {
    khoa.add(k);
    return v as unknown;
  });
  const cam = ['path', 'firstFramePath', 'lastFramePath', 'bytes', 'data', 'audioPath'];
  check(
    'không khoá nào trong file mang path/byte media thô',
    cam.every((c) => !khoa.has(c)),
    [...khoa].filter((k) => cam.includes(k)).join(', '),
  );
  check('không data-URI nào lọt vào file', !doc.includes('data:image') && !doc.includes('data:video') && !doc.includes(';base64,'));
}

/* ── 5 · File mất + bản ghi sứt + khung sai ────────────────────────────────────────────────── */
{
  const mat = itemMau({ id: 'mat-1', outputPath: '/duong/nay/khong/ton/tai/tren/may-nao-ca.mp4' });
  const ra = parseHistoryDoc(buildHistoryDoc([mat])).items;
  check('outputPath trỏ file KHÔNG tồn tại vẫn parse được (mất file là chuyện của UI)', ra.length === 1 && ra[0].id === 'mat-1');

  const doc = JSON.parse(buildHistoryDoc([itemMau({ id: 'lanh-1' }), itemMau({ id: 'lanh-2' })])) as {
    items: unknown[];
  };
  doc.items.splice(1, 0, { id: 'sut', prompt: 42, mode: 'bay' }, 'không phải object', null);
  const cuu = parseHistoryDoc(JSON.stringify(doc)).items;
  check('bản ghi sứt bị BỎ, hai bản lành được CỨU', cuu.length === 2 && cuu[0].id === 'lanh-1' && cuu[1].id === 'lanh-2');

  for (const [ten, van_ban] of [
    ['JSON cụt', '{"format":"minimax-history","items":['],
    ['khung lạ', '{"format":"retouch-session","version":1,"items":[]}'],
    ['version lạ', '{"format":"minimax-history","version":9,"items":[]}'],
  ] as const) {
    let nem = false;
    try {
      parseHistoryDoc(van_ban);
    } catch {
      nem = true;
    }
    check(`${ten} → ném MỘT câu (không trả mảng bịa)`, nem);
  }
}

/* ── 6 · Library dựng từ HAI sổ — một phép dẫn xuất, không phải sổ thứ ba ──────────────────── */
{
  const h = itemMau({ id: 'lib-1' });
  const lib = libraryTuNguon([h]);
  check('library cùng id + fileName là basename của outputPath', lib[0]?.id === 'lib-1' && lib[0]?.fileName === 'H3_2026-08-28_040000_a1b2c3.mp4');
  check('thẻ dựng từ history mang kind = generate', lib[0]?.kind === 'generate');
  check('tenFileCuaPath chịu path có dấu cách + tiếng Việt', tenFileCuaPath('/Volumes/Ổ Ngoài/Phim Xuất/video cuối.mp4') === 'video cuối.mp4');
}

/* ── 7 · SỔ PHÓNG TO (mũi UPSCALE 28/08) — cùng file, cùng luật khoan dung ─────────────────── */
{
  const u: MiniMaxUpscaleItem = {
    id: 'up-1',
    createdAt: '2026-08-28T05:00:00.000Z',
    outputPath: '/Users/thu/Movies/SKY Engine/MiniMax/H3_2026-08-28_050000_ffee11_x2.mp4',
    sourceName: 'video gốc của Đại ca.mp4',
    factor: 2,
    width: 2688,
    height: 1536,
    sourceWidth: 1344,
    sourceHeight: 768,
    seconds: 6.21,
  };
  const ra = parseHistoryDoc(buildHistoryDoc([itemMau({ id: 'gen-1' })], [u]));
  check('round-trip bản ghi phóng to giữ nguyên từng trường', isDeepStrictEqual(ra.upscales[0], u));
  check('tên nguồn tiếng Việt có dấu cách nguyên vẹn', ra.upscales[0]?.sourceName === 'video gốc của Đại ca.mp4');
  check('hai sổ sống chung một file mà không nuốt nhau', ra.items.length === 1 && ra.upscales.length === 1);

  // FILE CŨ (ghi trước mũi này) KHÔNG có khoá `upscales` — phải đọc ra mảng rỗng, không ném.
  const cu = '{"format":"minimax-history","version":1,"items":[]}';
  check('file cũ thiếu khoá upscales vẫn parse được, ra mảng rỗng', parseHistoryDoc(cu).upscales.length === 0);

  // Bản ghi phóng to SỨT bị bỏ, bản lành được cứu — cùng luật với bên generate.
  const doc = JSON.parse(buildHistoryDoc([], [u])) as { upscales: unknown[] };
  doc.upscales.splice(0, 0, { id: 'sut', factor: 3 }, { id: 'khong-kho', createdAt: 'x', outputPath: '/a.mp4', sourceName: 's', factor: 2 });
  const cuu = parseHistoryDoc(JSON.stringify(doc)).upscales;
  check('mức phóng lạ (3×) và bản thiếu khổ ra bị BỎ, bản lành được cứu', cuu.length === 1 && cuu[0].id === 'up-1');

  // Thư viện trộn hai sổ và sắp MỚI TRƯỚC CŨ — bản phóng to 05:00 phải đứng trên lượt sinh 04:00.
  const lib = libraryTuNguon([itemMau({ id: 'gen-1' })], [u]);
  check('thư viện trộn đủ hai loại', lib.length === 2);
  check('sắp mới-trước-cũ xuyên hai sổ', lib[0]?.id === 'up-1' && lib[1]?.id === 'gen-1');
  check('thẻ phóng to mang kind = upscale + mức phóng', lib[0]?.kind === 'upscale' && lib[0]?.factor === 2);
  check('thẻ phóng to KHÔNG mang frames (nó không có lượt sinh nào)', lib[0]?.frames === undefined);
  check('thẻ generate KHÔNG mang factor', lib[1]?.factor === undefined);

  // PRIVACY: đường dẫn video NGUỒN không bao giờ được ghi xuống — chỉ tên file.
  const chu = buildHistoryDoc([], [u]);
  check('file không mang khoá sourcePath', !chu.includes('sourcePath'));
  check('file không mang đường dẫn tuyệt đối của nguồn', !chu.includes('/Users/thu/Phim rieng'));
}

if (hong > 0) {
  console.error(`✗ TRƯỢT — ${dem - hong}/${dem} phép thử`);
  process.exit(1);
}
console.log(`✓ ĐẠT — ${dem}/${dem} phép thử`);
console.log('PASS MINIMAX_HISTORY_ROUNDTRIP');
console.log('PASS MINIMAX_HISTORY_PRIVACY');
