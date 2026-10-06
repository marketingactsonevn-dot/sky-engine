/**
 * GATE `check:cut:luat` — LUẬT CẬP NHẬT CLIP + THƯỚC ĐẾM PHÉP TRỪ THÔ (HM-KT-13).
 *
 *   npx tsx scripts/cut/verify-luat-cap-nhat.ts
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ GATE NÀY
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * Mô hình SKY: `startTime`/`endTime` là giây NGUỒN, `timelineStart` là giây THƯỚC, và từ FC-1
 * (10/09) một clip đổi tốc độ dài `đoạn nguồn / rate` trên thước. Lỗi «quên chia tốc độ» đã tái
 * phát hai đợt (khối G: sáu chỗ; khối I: sáu chỗ nữa — `verify-toc-do.ts`), vì nhìn dòng
 * `endTime − startTime` không biết người viết muốn giây nguồn hay giây thước. Grep 24/09: 31 phép
 * trừ thô ở 20 file `app/src/cut` (bỏ chú thích và `segmentQueries.ts`); thêm 7 chỗ tự viết phép
 * đổi thước ↔ nguồn — và HAI trong số đó là lỗi sống (mục G, H dưới).
 *
 *   A · THƯỚC 1 — phép trừ thô `endTime − startTime` ngoài nhà của nó (`core/segmentQueries.ts`).
 *       Mọi chỗ còn lại phải nằm trong danh sách MIỄN TRỪ có lý do; ngoài danh sách: trần 0.
 *   B · THƯỚC 2 — phép đổi thước ↔ nguồn viết tay (`startTime + (x − timelineStart)`,
 *       `timelineStart + (x − startTime)`) ngoài `segmentQueries.ts`: dùng `giayNguonTaiThuoc` /
 *       `giayThuocTaiNguon` / `giayClipTaiGiayNguon`. Trần 0 ngoài miễn trừ.
 *       Danh sách miễn trừ CHỈ ĐƯỢC NGẮN ĐI (`TRAN_MIEN_TRU`), và một mục không còn khớp gì là ĐỎ.
 *   C · ĐỐI CHỨNG ĐỎ CỦA HAI THƯỚC — chạy mỗi lượt, trước khi nộp số: mẩu mã giả có đúng bệnh phải bị
 *       bắt, chú thích không bị đếm, chuỗi chứa `//` không che mã, biểu thức trong template bị đếm.
 *   D · KHUNG `apLuat` (`core/luatCapNhat.ts`): patch không chạm kích hoạt ⇒ đúng `{...cũ, ...patch}`;
 *       SUY trước ÉP; `doiThem` nới tập kích hoạt; không sửa tại chỗ; `{ tocDo: undefined }` kích hoạt.
 *   E · 10 000 CA NGẪU NHIÊN (hạt cố định) qua `apLuat`: bất biến «giây ra = giây nguồn / tốc độ»,
 *       đường cong NEO vào footage (cùng giây nguồn ⇒ cùng giá trị) qua tốc độ · tỉa · tách · tốc độ
 *       và tỉa cùng lúc, kẹp nguồn, chuẩn hoá tốc độ, thước không âm, tách giữ chỗ từng giây nguồn.
 *   F · ĐỐI CHỨNG DƯƠNG của E: gỡ TỪNG luật (và đảo thứ tự hai luật đường cong) ⇒ E phải ĐỎ.
 *   G · CỬA STORE: `updateSegment`/`setSegmentTocDo`/`splitSegmentAt` ra ĐÚNG kết quả `apLuat`;
 *       MAGNET bật + đổi tốc độ ⇒ track vẫn khít (đo 24/09 trên mã cũ: 0,5× ĐÈ 10 s clip kế, 2× để
 *       khe 5 s); phím Q/W (`xoaMotBenDauDoc`) cắt ĐÚNG giây nguồn trên clip 2× / 0,5× (mã cũ
 *       quên nhân `rate`), đối chứng 1×.
 *   H · SegmentCard THẬT trên jsdom: bộ nhập điểm vào/ra bằng số trên clip 2× — đổi điểm vào không
 *       được xê mép PHẢI của thẻ (mã cũ cộng thẳng giây nguồn vào giây thước: mép phải trôi 1 s).
 *
 * Magnet TẮT + đổi tốc độ làm đè clip kế ⇒ TỪ CHỐI (TIMELINE §2.2, chốt 26/09; Ripple chủ ý: `check:cut:tocdo:ramp` §H2).
 * Nợ ghi lại (không sửa ở mục này): bộ nhập số với magnet BẬT không ripple (như ở 1×).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { goInput, goPhim, moMoiTruong } from './dom-that';

const APP = resolve(import.meta.dirname, '..', '..');
const GOC = join(APP, 'src', 'cut');

const failures: string[] = [];
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
// A–C · HAI THƯỚC
// ═════════════════════════════════════════════════════════════════════════════════════════════

/** Trần phép trừ thô NGOÀI miễn trừ. Đo 24/09 trước mục này: 31 (27 ngoài bốn miễn trừ). CHỈ HẠ. */
const TRAN_THO = 0;
/** Trần phép đổi thước ↔ nguồn viết tay NGOÀI miễn trừ. Đo 24/09 trước mục này: 9 (7 ngoài hai miễn trừ,
 *  trong đó HAI là lỗi sống — mục G3, H). CHỈ HẠ. */
const TRAN_TAY = 0;
/** Số mục miễn trừ. CHỈ HẠ — thêm một mục là nới trần, và phải có lý do đọc được trong diff. */
const TRAN_MIEN_TRU = 6;

type Thuoc = 'tho' | 'tay';
interface MienTru { thuoc: Thuoc; file: string; mau: string; lyDo: string }

/** Mỗi mục khớp ĐÚNG MỘT dòng: (file, đoạn mã). Dòng thứ hai giống hệt ở cùng file là KHÔNG được miễn. */
const MIEN_TRU: readonly MienTru[] = [
  {
    thuoc: 'tho', file: 'components/BangChonMau.tsx', mau: 'startTime + Math.max(0, endTime - startTime) * VI_TRI_KHUNG',
    lyDo: 'vị trí khung mẫu trong đoạn NGUỒN (engine.xemThuMau đọc footage); hai số nguyên thuỷ là khoá phụ thuộc của effect',
  },
  {
    thuoc: 'tho', file: 'services/thumbnailService.ts', mau: 'const doDai = endTime - startTime;',
    lyDo: '`tinhDaiAnh` nhận CỬA SỔ NGUỒN làm tham số (không phải clip) — dải ảnh đọc footage theo giây nguồn',
  },
  {
    thuoc: 'tho', file: 'services/projectSchema.ts', mau: 'const doDaiClip = Math.max(0, endTime - startTime);',
    lyDo: 'đọc file dự án: hai số THÔ vừa kiểm, chưa thành clip; chia tốc độ ngay dòng dưới (`tranFade`, N69)',
  },
  {
    thuoc: 'tho', file: 'tukiem/doHieuSuat.tsx', mau: 'const duoiTl = (s: VideoSegment) => s.timelineStart + (s.endTime - s.startTime) / (s.tocDo?.rate ?? 1);',
    lyDo: 'bàn đo tự tính KỲ VỌNG độc lập với hàm của app mà nó đang đo — đi qua `segmentQueries` là tự so mình với mình',
  },
  {
    thuoc: 'tay', file: 'tukiem/doHieuSuat.tsx', mau: 'const duoiTl = (s: VideoSegment) => s.timelineStart + (s.endTime - s.startTime) / (s.tocDo?.rate ?? 1);',
    lyDo: 'cùng dòng trên, thước 2 — kỳ vọng độc lập của bàn đo',
  },
  {
    thuoc: 'tay', file: 'tukiem/doHieuSuat.tsx', mau: 'expected: seg ? seg.startTime + (timeline - seg.timelineStart) * rate : null',
    lyDo: 'bàn đo tự tính giây nguồn KỲ VỌNG độc lập để so với tiếng PCM thật',
  },
];

/** Nhà của hai phép — nơi DUY NHẤT được viết chúng bằng tay. */
const NHA = new Set(['core/segmentQueries.ts']);

const RE_THO = /endTime\s*-\s*[\w.?()[\]]*startTime/;
const RE_TAY = [
  /[sS]tartTime\s*\+\s*\(\s*[\w.]+\s*-\s*[\w.]*[tT]imelineStart\s*\)/,
  /[tT]imelineStart\s*\+\s*\(\s*[\w.]+\s*-\s*[\w.]*[sS]tartTime\s*\)/,
];

/**
 * BỎ CHÚ THÍCH `//` và `/* *\/`, GIỮ NGUYÊN chuỗi và biểu thức trong template, giữ số dòng.
 * Máy quét trạng thái nhỏ: mã · chuỗi '…' "…" · template `…${ mã }…` (có ngăn xếp) · regex literal
 * (heuristic ký tự đứng trước). Chú thích thay bằng khoảng trắng để số dòng không trôi.
 */
function boChuThich(src: string): string {
  const ra: string[] = [];
  type TrangThai = 'ma' | 'chuoi1' | 'chuoi2' | 'template' | 'dong' | 'khoi' | 'regex';
  let tt: TrangThai = 'ma';
  const ngan: number[] = []; // độ sâu `{` của từng `${` đang mở
  let sau = 0;
  let lopRegex = false;
  let truoc = ''; // ký tự mã không trắng gần nhất
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    const k = src[i + 1];
    if (tt === 'dong') {
      if (c === '\n') { tt = 'ma'; ra.push(c); } else ra.push(' ');
      continue;
    }
    if (tt === 'khoi') {
      if (c === '*' && k === '/') { tt = 'ma'; ra.push('  '); i += 1; } else ra.push(c === '\n' ? '\n' : ' ');
      continue;
    }
    if (tt === 'chuoi1' || tt === 'chuoi2') {
      ra.push(c);
      if (c === '\\') { ra.push(k ?? ''); i += 1; continue; }
      if ((tt === 'chuoi1' && c === "'") || (tt === 'chuoi2' && c === '"') || c === '\n') tt = 'ma';
      continue;
    }
    if (tt === 'regex') {
      ra.push(c);
      if (c === '\\') { ra.push(k ?? ''); i += 1; continue; }
      if (c === '[') lopRegex = true;
      else if (c === ']') lopRegex = false;
      else if (c === '/' && !lopRegex) { tt = 'ma'; truoc = '/'; }
      else if (c === '\n') tt = 'ma';
      continue;
    }
    if (tt === 'template') {
      ra.push(c);
      if (c === '\\') { ra.push(k ?? ''); i += 1; continue; }
      if (c === '`') { tt = 'ma'; truoc = '`'; continue; }
      if (c === '$' && k === '{') { ra.push('{'); i += 1; ngan.push(sau); sau += 1; tt = 'ma'; truoc = '{'; }
      continue;
    }
    // tt === 'ma'
    if (c === '/' && k === '/') { tt = 'dong'; ra.push('  '); i += 1; continue; }
    if (c === '/' && k === '*') { tt = 'khoi'; ra.push('  '); i += 1; continue; }
    if (c === '/' && (truoc === '' || '(,=:[!&|?{};+-*%<>~^'.includes(truoc))) { tt = 'regex'; lopRegex = false; ra.push(c); continue; }
    if (c === "'") { tt = 'chuoi1'; ra.push(c); continue; }
    if (c === '"') { tt = 'chuoi2'; ra.push(c); continue; }
    if (c === '`') { tt = 'template'; ra.push(c); continue; }
    if (c === '{') sau += 1;
    if (c === '}') {
      sau -= 1;
      if (ngan.length > 0 && ngan[ngan.length - 1] === sau) { ngan.pop(); ra.push(c); tt = 'template'; continue; }
    }
    ra.push(c);
    if (!/\s/.test(c)) truoc = c;
  }
  return ra.join('');
}

interface Trung { file: string; dong: number; ma: string }

function quet(file: string, src: string, re: RegExp | readonly RegExp[]): Trung[] {
  const ds = Array.isArray(re) ? re : [re];
  const ra: Trung[] = [];
  boChuThich(src).split('\n').forEach((dong, i) => {
    if (ds.some((r) => r.test(dong))) ra.push({ file, dong: i + 1, ma: dong.trim() });
  });
  return ra;
}

/** Chia các dòng trúng thành (được miễn, không được miễn) theo danh sách; báo mục miễn trừ mồ côi. */
function phanLoai(thuoc: Thuoc, trung: readonly Trung[], mienTru: readonly MienTru[]) {
  const cuaThuoc = mienTru.filter((m) => m.thuoc === thuoc);
  const daDung = new Map<MienTru, number>();
  const khongMien: Trung[] = [];
  for (const t of trung) {
    const m = cuaThuoc.find((x) => x.file === t.file && t.ma.includes(x.mau) && !daDung.has(x));
    if (m) daDung.set(m, 1);
    else khongMien.push(t);
  }
  const moCoi = cuaThuoc.filter((m) => !daDung.has(m));
  return { khongMien, moCoi, soMien: daDung.size };
}

function moiFile(d: string, ra: string[] = []): string[] {
  for (const ten of readdirSync(d)) {
    const p = join(d, ten);
    if (statSync(p).isDirectory()) moiFile(p, ra);
    else if (/\.(ts|tsx)$/.test(ten) && !/\.d\.ts$/.test(ten)) ra.push(p);
  }
  return ra;
}

function hoiThuoc(): void {
  console.log('\nC — đối chứng đỏ của hai thước (chạy TRƯỚC khi nộp số)');
  const GIA = [
    'const a = seg.endTime - seg.startTime;',                                  // 1 thô
    '// const b = seg.endTime - seg.startTime;',                               // chú thích dòng
    '/* nhiều dòng',
    '   c.endTime - c.startTime */',                                           // chú thích khối, dòng không có `*`
    'const u = "http://x//y"; const d = d0.endTime - d0.startTime;',            // 2 thô: chuỗi có `//` không che mã
    "const re = /['\"]/; const e = e0.endTime - e0.startTime;",                   // 3 thô: regex có dấu nháy
    'const s = `${(f.endTime - f.startTime).toFixed(1)}s`;',                     // 4 thô: trong template
    'const g = `a ${`b ${h.endTime - h.startTime}`} c`;',                         // 5 thô: template lồng
    'const t1 = x.startTime + (t - x.timelineStart) * rateCuaClip(x);',        // tay 1
    'const t2 = safeTimelineStart + (nextIn - segment.startTime);',             // tay 2
    'const t3 = giayNguonTaiThuoc(x, t);',                                     // sạch
  ].join('\n');
  const tho = quet('GIA', GIA, RE_THO);
  const tay = quet('GIA', GIA, RE_TAY);
  check('thước 1 bắt ĐÚNG 5 dòng giả (không chú thích, có chuỗi/regex/template)', tho.length === 5 && tho.map((t) => t.dong).join(',') === '1,5,6,7,8', JSON.stringify(tho.map((t) => t.dong)));
  check('thước 2 bắt ĐÚNG 2 dòng giả (có và không nhân rate), bỏ qua hàm có tên', tay.length === 2 && tay.map((t) => t.dong).join(',') === '9,10', JSON.stringify(tay.map((t) => t.dong)));
  const m: MienTru[] = [{ thuoc: 'tho', file: 'GIA', mau: 'const a = seg.endTime - seg.startTime;', lyDo: 'thử' }];
  const pl = phanLoai('tho', [...tho, { file: 'GIA', dong: 99, ma: 'const a = seg.endTime - seg.startTime;' }], m);
  check('một mục miễn trừ chỉ che MỘT dòng — dòng giống hệt thứ hai vẫn bị đếm', pl.soMien === 1 && pl.khongMien.length === 5, `${pl.soMien}/${pl.khongMien.length}`);
  const pl2 = phanLoai('tho', [{ file: 'KHAC', dong: 1, ma: 'const a = seg.endTime - seg.startTime;' }], m);
  check('miễn trừ theo FILE — cùng dòng ở file khác không được miễn, và mục không khớp là MỒ CÔI', pl2.khongMien.length === 1 && pl2.moCoi.length === 1);
}

function doThuoc(): void {
  const files = moiFile(GOC);
  const tatCaTho: Trung[] = [];
  const tatCaTay: Trung[] = [];
  let nhaTho = 0;
  for (const f of files) {
    const nhan = relative(GOC, f).split('\\').join('/');
    const src = readFileSync(f, 'utf8');
    const tho = quet(nhan, src, RE_THO);
    const tay = quet(nhan, src, RE_TAY);
    if (NHA.has(nhan)) { nhaTho += tho.length; continue; }
    tatCaTho.push(...tho);
    tatCaTay.push(...tay);
  }
  console.log(`\nA — thước 1: phép trừ thô \`endTime − startTime\` (${files.length} file .ts/.tsx trong src/cut)`);
  check('bàn đo KHÔNG mù: quét > 100 file và thấy phép trừ trong chính nhà `segmentQueries.ts`', files.length > 100 && nhaTho >= 1, `${files.length} file · ${nhaTho} ở nhà`);
  const a = phanLoai('tho', tatCaTho, MIEN_TRU);
  check(`phép trừ thô ngoài miễn trừ ≤ trần ${TRAN_THO} (đo: ${a.khongMien.length}; miễn trừ dùng: ${a.soMien})`, a.khongMien.length <= TRAN_THO,
    a.khongMien.map((t) => `${t.file}:${t.dong}  ${t.ma}`).join('\n      '));
  if (a.khongMien.length < TRAN_THO) console.log(`    · HẠ ĐƯỢC TRẦN_THO xuống ${a.khongMien.length} — sửa hằng trong file này`);

  console.log('\nB — thước 2: phép đổi thước ↔ nguồn viết tay');
  const b = phanLoai('tay', tatCaTay, MIEN_TRU);
  check(`phép đổi viết tay ngoài miễn trừ ≤ trần ${TRAN_TAY} (đo: ${b.khongMien.length}; miễn trừ dùng: ${b.soMien})`, b.khongMien.length <= TRAN_TAY,
    b.khongMien.map((t) => `${t.file}:${t.dong}  ${t.ma}`).join('\n      '));
  const moCoi = [...a.moCoi, ...b.moCoi];
  check('không mục miễn trừ nào MỒ CÔI (mục không khớp dòng nào phải xoá khỏi danh sách)', moCoi.length === 0, moCoi.map((m) => `${m.thuoc} ${m.file}: ${m.mau}`).join(' | '));
  check(`danh sách miễn trừ ≤ trần ${TRAN_MIEN_TRU} mục (chỉ được ngắn đi) — mỗi mục có lý do`, MIEN_TRU.length <= TRAN_MIEN_TRU && MIEN_TRU.every((m) => m.lyDo.length > 20), String(MIEN_TRU.length));
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
// D–F · KHUNG + 10 000 CA
// ═════════════════════════════════════════════════════════════════════════════════════════════

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  hoiThuoc();
  doThuoc();

  const L = await import('../../src/cut/core/luatCapNhat');
  const sq = await import('../../src/cut/core/segmentQueries');
  const td = await import('../../src/cut/core/tocDo');
  const { bienDoiTai } = await import('../../src/cut/core/bienDoiClip');
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  type BangLuat = import('../../src/cut/core/luatCapNhat').BangLuat;

  console.log('\nD — khung apLuat');
  const goc: VideoSegment = { id: 'a', startTime: 10, endTime: 20, timelineStart: 5, tag: 'A', isRetained: true };
  const dongBang = <T,>(o: T): T => { if (o && typeof o === 'object') { Object.values(o).forEach(dongBang); Object.freeze(o); } return o; };
  const gocDong = dongBang(structuredClone({ ...goc, tocDo: { rate: 2, giuCaoDo: true }, bienDoi: { x: 50, duongCong: { x: [{ tSec: 0, giaTri: 0 }, { tSec: 4, giaTri: 100 }] } } }));
  check('patch không chạm kích hoạt (đổi tên) ⇒ đúng `{...cũ, ...patch}`',
    JSON.stringify(L.apLuat(goc, { tag: 'B', isMuted: true }, { giayNguon: 15 })) === JSON.stringify({ ...goc, tag: 'B', isMuted: true }));
  let khongSuaTaiCho = true;
  try {
    L.apLuat(gocDong, { startTime: 12, tocDo: { rate: 0.5, giuCaoDo: true } }, { giayNguon: 30 });
    L.apLuat(gocDong, { tocDo: undefined }, { giayNguon: 0 });
  } catch (e) { khongSuaTaiCho = false; console.log('   ', e); }
  check('luật không sửa tại chỗ (clip cũ đóng băng sâu, áp tỉa + tốc độ không ném)', khongSuaTaiCho);
  const xoa = L.apLuat({ ...goc, tocDo: { rate: 2, giuCaoDo: true } }, { tocDo: undefined }, { giayNguon: 0 });
  check('`{ tocDo: undefined }` kích hoạt luật tốc độ: trường XOÁ hẳn (không chỉ undefined)', !('tocDo' in xoa));
  const ve1 = L.apLuat({ ...goc, tocDo: { rate: 2, giuCaoDo: true } }, { tocDo: { rate: 1, giuCaoDo: true } }, { giayNguon: 0 });
  check('về 1× ⇒ trường XOÁ (file lưu không mang rác, ô 21 con dấu rỗng)', !('tocDo' in ve1));
  const nhatKy: string[] = [];
  const bangThu: BangLuat = {
    suy: [
      { ten: 'X', kichHoat: ['tag'], ap: ({ clip }) => { nhatKy.push('X'); return { clip: { ...clip, notes: 'suy' }, doiThem: ['notes'] }; } },
      { ten: 'Y', kichHoat: ['notes'], ap: ({ clip }) => { nhatKy.push('Y'); return { clip }; } },
    ],
    ep: [{ ten: 'Z', kichHoat: ['notes'], ap: ({ clip }) => { nhatKy.push('Z'); return { clip }; } }],
  };
  L.apLuat(goc, { tag: 'B' }, { giayNguon: 0 }, bangThu);
  check('SUY chạy trước ÉP; `doiThem` của luật trước kích hoạt luật sau (X → Y → Z)', nhatKy.join('') === 'XYZ', nhatKy.join(''));
  nhatKy.length = 0;
  L.apLuat(goc, { isMuted: true }, { giayNguon: 0 }, bangThu);
  check('không trường kích hoạt ⇒ không luật nào chạy', nhatKy.length === 0, nhatKy.join(''));
  const vuot = L.apLuat(goc, { startTime: 40, endTime: 45 }, { giayNguon: 30 });
  check('kẹp nguồn: điểm vào ≥ độ dài nguồn ⇒ TỪ CHỐI phần retime, giữ nguyên dòng log', vuot.startTime === 10 && vuot.endTime === 20);
  const tach = L.apLuat(goc, { startTime: 19.95 }, { giayNguon: null });
  check('`giayNguon: null` (tách) ⇒ không kẹp lại nguồn', tach.startTime === 19.95);
  // HM-FC-07: `giu-khung` chen giữa — dời gốc theo phần giữ đầu TRƯỚC khi `toc-do` đổi nhịp quanh nó.
  // Phép riêng của luật ấy ở `check:cut:giukhung` (khối D); kho 10 000 ca dưới không sinh giữ khung.
  check('bảng luật đông cứng, đúng thứ tự: kep-nguon → goc-duong-cong → giu-khung → toc-do | thuoc-khong-am',
    Object.isFrozen(L.BANG_LUAT) && L.BANG_LUAT.suy.map((l) => l.ten).join(',') === 'kep-nguon,goc-duong-cong,giu-khung,toc-do' && L.BANG_LUAT.ep.map((l) => l.ten).join(',') === 'thuoc-khong-am');

  // ── E · 10 000 ca ─────────────────────────────────────────────────────────────────────────
  const RATE = [0.25, 0.5, 0.75, 1, 1, 1.5, 2, 3, 4];
  const PHEP = ['tocDo', 'tiaDau', 'tiaDuoi', 'tiaHai', 'tach', 'tocDoVaTiaDau', 'thuocAm', 'doiTen'] as const;
  type Phep = typeof PHEP[number];
  /* Dung sai giá trị ở cùng giây nguồn. Hai nguồn sai số CÓ CHỦ Ý của `duongCong.ts`: `chuanHoa` làm
     tròn giây mốc về 1e-4 s, và `doiGocMoc` coi |dịch| < 1 ms (`SAN_GIAY`, dưới một khung) là không
     dịch. Dốc lớn nhất của đường cong sinh ra là 60/s (20 đơn vị / 0,5 s, `ease` × 1,5) ⇒ trần sai số
     60 × 1,05e-3 ≈ 0,063. Gỡ một luật cho sai số cỡ HÀNG CHỤC đơn vị — cách trần ba bậc. */
  const TOL_GIA_TRI = 0.07;

  /** Chạy N ca với một bảng luật; trả số ca vi phạm theo từng bất biến. */
  function chayCa(bang: BangLuat, N: number, hat: number): { vp: Record<string, number>; theoPhep: Record<string, number>; mau: string[] } {
    const rnd = mulberry32(hat);
    const khoang = (a: number, b: number) => a + (b - a) * rnd();
    const chon = <T,>(ds: readonly T[]): T => ds[Math.floor(rnd() * ds.length)];
    const vp: Record<string, number> = {};
    const theoPhep: Record<string, number> = {};
    const mau: string[] = [];
    const sai = (bb: string, phep: Phep, chiTiet: string) => {
      vp[bb] = (vp[bb] ?? 0) + 1;
      theoPhep[phep] = (theoPhep[phep] ?? 0) + 1;
      if (mau.length < 4) mau.push(`${bb} [${phep}] ${chiTiet}`);
    };
    for (let i = 0; i < N; i += 1) {
      const start = Math.round(khoang(0, 60) * 1000) / 1000;
      const span = Math.round(khoang(0.6, 30) * 1000) / 1000;
      const rate = rnd() < 0.2 ? Math.round(khoang(0.25, 4) * 100) / 100 : chon(RATE);
      const tl = Math.round(khoang(0, 100) * 1000) / 1000;
      const len = span / rate;
      // Đường cong: 2–5 mốc cách nhau ≥ 0,5 s giây ra, dốc ≤ 40/s (sai số làm tròn 1e-4 s của `chuanHoa` ≪ TOL).
      const soMoc = 2 + Math.floor(rnd() * 4);
      const moc: Array<{ tSec: number; giaTri: number; kieu?: 'ease' | 'hold' }> = [];
      let t = Math.round(khoang(-1, Math.max(0, len / 2)) * 10000) / 10000;
      let v = khoang(20, 80);
      for (let k = 0; k < soMoc; k += 1) {
        const kieu = chon([undefined, undefined, 'ease', 'hold'] as const);
        moc.push({ tSec: t, giaTri: Math.round(v * 100) / 100, ...(kieu ? { kieu } : {}) });
        t = Math.round((t + khoang(0.5, 3)) * 10000) / 10000;
        v = Math.min(100, Math.max(0, v + khoang(-20, 20)));
      }
      const coCong = rnd() < 0.75;
      const cu: VideoSegment = {
        id: 'a', startTime: start, endTime: start + span, timelineStart: tl, tag: 'A', isRetained: true,
        ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: rnd() < 0.8 } } : {}),
        ...(coCong ? { bienDoi: { x: 50, duongCong: { x: moc } } } : {}),
      };
      const phep = chon(PHEP);
      const rCu = td.rateCuaClip(cu);
      // Giây nguồn dò: điểm GIỮA hai mốc liên tiếp (xa bước nhảy của `hold`), quy về nguồn qua clip cũ.
      const giayDo = moc.slice(1).map((m, k) => start + ((moc[k].tSec + m.tSec) / 2) * rCu);
      const neo = (moi: VideoSegment, nhan: string) => {
        if (!coCong) return;
        const rMoi = td.rateCuaClip(moi);
        for (const s of giayDo) {
          const a = bienDoiTai(cu.bienDoi, (s - cu.startTime) / rCu).x;
          const b = bienDoiTai(moi.bienDoi, (s - moi.startTime) / rMoi).x;
          if (!(Math.abs(a - b) <= TOL_GIA_TRI)) { sai('E2 neo-footage', phep, `${nhan} s=${s.toFixed(3)} cũ=${a.toFixed(4)} mới=${b.toFixed(4)}`); return; }
        }
      };
      const bat1 = (moi: VideoSegment) => {
        // «giây ra = giây nguồn / tốc độ»: bề dài thước × rate hiệu dụng = đoạn nguồn.
        const dai = sq.exactTimelineDuration(moi);
        const doan = moi.endTime - moi.startTime;
        if (!(Math.abs(dai * td.rateCuaClip(moi) - doan) <= 1e-9 * Math.max(1, doan))) sai('E1 giay-ra', phep, `${dai}×${td.rateCuaClip(moi)} ≠ ${doan}`);
        const r = moi.tocDo?.rate;
        if ('tocDo' in moi && (r === undefined || !(r >= td.TOC_DO_MIN && r <= td.TOC_DO_MAX) || td.laTocDoThuong(moi.tocDo))) sai('E4 toc-do-chuan', phep, JSON.stringify(moi.tocDo));
        if (moi.timelineStart < 0) sai('E6 thuoc-am', phep, String(moi.timelineStart));
        if (moi.tag !== 'A' && phep !== 'doiTen') sai('E5 truong-ngoai-luat', phep, moi.tag);
      };
      const kep = (moi: VideoSegment, gioi: number, yeuCauStart: number) => {
        const limit = gioi > 0 ? gioi : Number.POSITIVE_INFINITY;
        if (yeuCauStart >= limit) {
          if (moi.startTime !== cu.startTime || moi.endTime !== cu.endTime) sai('E3 kep-nguon', phep, 'không từ chối dòng ngoài nguồn');
          return;
        }
        if (!(moi.startTime >= 0 && moi.endTime <= limit + 1e-9 && moi.endTime - moi.startTime >= sq.MIN_SEGMENT_SEC - 1e-9)) {
          sai('E3 kep-nguon', phep, `[${moi.startTime}, ${moi.endTime}] trần ${limit}`);
        }
      };
      const gioi = rnd() < 0.3 ? 0 : rnd() < 0.6 ? start + span + khoang(0, 10) : start + span * khoang(0.4, 1);

      if (phep === 'tocDo') {
        const r2 = rnd() < 0.15 ? chon([0.1, 9, Number.NaN, 1]) : rnd() < 0.3 ? khoang(0.25, 4) : chon(RATE);
        const moi = L.apLuat(cu, rnd() < 0.1 ? { tocDo: undefined } : { tocDo: { rate: r2, giuCaoDo: rnd() < 0.8 } }, { giayNguon: 0 }, bang);
        bat1(moi); neo(moi, 'tốc độ');
        if (moi.startTime !== cu.startTime || moi.endTime !== cu.endTime || moi.timelineStart !== cu.timelineStart) sai('E7 toc-do-giu-goc', phep, 'đổi tốc độ không được đụng điểm vào/ra/thước');
      } else if (phep === 'tiaDau' || phep === 'tiaDuoi' || phep === 'tiaHai') {
        const s2 = phep === 'tiaDuoi' ? undefined : start + khoang(-3, span - 0.3);
        const e2 = phep === 'tiaDau' ? undefined : start + khoang(span * 0.5, span + 6);
        const patch: Partial<VideoSegment> = { ...(s2 !== undefined ? { startTime: s2 } : {}), ...(e2 !== undefined ? { endTime: e2 } : {}) };
        const moi = L.apLuat(cu, patch, { giayNguon: gioi }, bang);
        bat1(moi); kep(moi, gioi, s2 ?? start); neo(moi, 'tỉa');
      } else if (phep === 'tocDoVaTiaDau') {
        const s2 = start + khoang(0, span - 0.5);
        const r2 = chon([0.5, 2, 3, 0.25, 1.5]);
        const moi = L.apLuat(cu, { startTime: s2, tocDo: { rate: r2, giuCaoDo: true } }, { giayNguon: 0 }, bang);
        bat1(moi); kep(moi, 0, s2); neo(moi, 'tỉa + tốc độ');
      } else if (phep === 'tach') {
        const T = tl + len * khoang(0.1, 0.9);
        const sTach = sq.giayNguonTaiThuoc(cu, T);
        const dau = L.apLuat(cu, { id: 'p1', endTime: sTach }, { giayNguon: null }, bang);
        const duoi = L.apLuat(cu, { id: 'p2', startTime: sTach, timelineStart: T }, { giayNguon: null }, bang);
        bat1(dau); bat1(duoi); neo(dau, 'nửa đầu'); neo(duoi, 'nửa sau');
        // Tách không dời một khung nào: mỗi giây nguồn nằm đúng chỗ cũ trên thước.
        for (const [nua, s] of [[dau, start + (sTach - start) * 0.5], [duoi, sTach + (start + span - sTach) * 0.5]] as const) {
          const d = Math.abs(sq.giayThuocTaiNguon(nua, s) - sq.giayThuocTaiNguon(cu, s));
          if (!(d <= 1e-9 * (1 + Math.abs(T)))) sai('E8 tach-giu-cho', phep, `lệch ${d}`);
        }
        const tong = sq.exactTimelineDuration(dau) + sq.exactTimelineDuration(duoi);
        if (!(Math.abs(tong - sq.exactTimelineDuration(cu)) <= 1e-9 * (1 + len))) sai('E8 tach-giu-cho', phep, `tổng ${tong} ≠ ${sq.exactTimelineDuration(cu)}`);
      } else if (phep === 'thuocAm') {
        const moi = L.apLuat(cu, { timelineStart: -khoang(0.01, 5) }, { giayNguon: 0 }, bang);
        bat1(moi);
      } else {
        const moi = L.apLuat(cu, { tag: 'B' }, { giayNguon: gioi }, bang);
        if (JSON.stringify(moi) !== JSON.stringify({ ...cu, tag: 'B' })) sai('E5 truong-ngoai-luat', phep, 'đổi tên kéo theo trường khác');
      }
    }
    return { vp, theoPhep, mau };
  }

  console.log('\nE — 10 000 ca ngẫu nhiên qua apLuat (hạt 0x13C19)');
  const N = 10_000;
  const t0 = performance.now();
  const that = chayCa(L.BANG_LUAT, N, 0x13c19);
  const msCa = (performance.now() - t0) / N;
  const tongVp = Object.values(that.vp).reduce((a, b) => a + b, 0);
  check(`10 000 ca: 0 vi phạm (giây ra · neo footage · kẹp · chuẩn tốc độ · thước · tách) — ${(msCa * 1000).toFixed(1)} µs/ca`, tongVp === 0,
    `${JSON.stringify(that.vp)} ${that.mau.join(' | ')}`);

  console.log('\nF — đối chứng dương: gỡ từng luật ⇒ E phải ĐỎ');
  const thieu = (ten: string): BangLuat => ({ suy: L.BANG_LUAT.suy.filter((l) => l.ten !== ten), ep: L.BANG_LUAT.ep.filter((l) => l.ten !== ten) });
  const cho: Array<[string, BangLuat, string]> = [
    ['gỡ `toc-do`', thieu('toc-do'), 'E2 neo-footage'],
    ['gỡ `goc-duong-cong`', thieu('goc-duong-cong'), 'E2 neo-footage'],
    ['gỡ `kep-nguon`', thieu('kep-nguon'), 'E3 kep-nguon'],
    ['gỡ `thuoc-khong-am`', thieu('thuoc-khong-am'), 'E6 thuoc-am'],
    ['ĐẢO thứ tự `toc-do` trước `goc-duong-cong`', { suy: [L.BANG_LUAT.suy[0], L.BANG_LUAT.suy[3], L.BANG_LUAT.suy[1], L.BANG_LUAT.suy[2]], ep: L.BANG_LUAT.ep }, 'E2 neo-footage'],
  ];
  for (const [nhan, bang, bb] of cho) {
    const kq = chayCa(bang, N, 0x13c19);
    check(`${nhan} ⇒ bất biến «${bb}» đỏ (${kq.vp[bb] ?? 0} ca; theo phép ${JSON.stringify(kq.theoPhep)})`, (kq.vp[bb] ?? 0) > 0);
  }
  {
    // Bảng tốc độ gỡ ⇒ còn đỏ cả chuẩn hoá (1× giữ trường, 9× không kẹp).
    const kq = chayCa(thieu('toc-do'), N, 0x13c19);
    check(`gỡ \`toc-do\` ⇒ «E4 toc-do-chuan» đỏ (${kq.vp['E4 toc-do-chuan'] ?? 0} ca)`, (kq.vp['E4 toc-do-chuan'] ?? 0) > 0);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  // G · CỬA STORE
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  const React = await import('react');
  const { act } = React;
  const { useStore } = await import('../../src/cut/store/useStore');
  const st = () => useStore.getState();
  const datMagnet = (bat: boolean) => { if (st().mainTrackMagnet !== bat) st().toggleMainTrackMagnet(); };

  console.log('\nG1 — cửa store ra ĐÚNG kết quả apLuat (300 ca, magnet tắt)');
  {
    const rnd = mulberry32(0xa11);
    let lech = 0;
    let mauLech = '';
    for (let i = 0; i < 300; i += 1) {
      const start = Math.round(rnd() * 50 * 1000) / 1000;
      const span = 0.5 + Math.round(rnd() * 20 * 1000) / 1000;
      const rate = [0.5, 1, 2, 3][i % 4];
      const cu: VideoSegment = {
        id: 'a', startTime: start, endTime: start + span, timelineStart: 3, tag: 'A', isRetained: true,
        ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: true } } : {}),
        bienDoi: { x: 50, duongCong: { x: [{ tSec: 0.2, giaTri: 10 }, { tSec: 2.7, giaTri: 90 }] } },
      };
      const gioi = i % 3 === 0 ? 0 : start + span + rnd() * 5;
      useStore.setState({ segments: [cu], sources: [], videoDuration: gioi, selectedSegmentIds: [], selectedSegmentId: null } as never);
      datMagnet(false);
      const loai = i % 3;
      let mong: VideoSegment;
      if (loai === 0) {
        const p = { startTime: start + rnd() * span * 0.6, endTime: start + span * (0.7 + rnd()) };
        st().updateSegment('a', p);
        mong = L.apLuat(cu, p, { giayNguon: gioi });
      } else if (loai === 1) {
        const r2 = [0.25, 1, 1.5, 4][i % 4];
        st().setSegmentTocDo('a', { rate: r2, giuCaoDo: i % 2 === 0 });
        mong = L.apLuat(cu, { tocDo: { rate: r2, giuCaoDo: i % 2 === 0 } }, { giayNguon: 0 });
      } else {
        st().setSegmentTocDo('a', null);
        mong = L.apLuat(cu, { tocDo: undefined }, { giayNguon: 0 });
      }
      const that2 = st().segments[0];
      if (JSON.stringify(that2) !== JSON.stringify(mong)) { lech += 1; if (!mauLech) mauLech = `${JSON.stringify(that2)} ≠ ${JSON.stringify(mong)}`; }
    }
    check('updateSegment / setSegmentTocDo / về 1× = apLuat từng byte JSON (300/300)', lech === 0, `${lech} lệch — ${mauLech}`);
  }
  {
    // splitSegmentAt ⇒ hai nửa = apLuat với giayNguon null (bỏ id/tên do store đặt).
    const cu: VideoSegment = { id: 'a', startTime: 10, endTime: 20, timelineStart: 4, tag: 'A', isRetained: true, tocDo: { rate: 2, giuCaoDo: true },
      bienDoi: { x: 50, duongCong: { x: [{ tSec: 0, giaTri: 0 }, { tSec: 5, giaTri: 100 }] } } };
    useStore.setState({ segments: [cu], selectedSegmentIds: [], selectedSegmentId: null } as never);
    st().splitSegmentAt('a', 6);
    const [p1, p2] = st().segments;
    const m2 = L.apLuat(cu, { startTime: 14, timelineStart: 6 }, { giayNguon: null });
    check('tách clip 2× tại thước 6 ⇒ nguồn 14; nửa sau mang đường cong đã dời gốc 2 s giây ra (= apLuat)',
      p1.endTime === 14 && p2.startTime === 14 && p2.timelineStart === 6 && JSON.stringify(p2.bienDoi) === JSON.stringify(m2.bienDoi)
        && bienDoiTai(p2.bienDoi, 0).x === 40 && bienDoiTai(p1.bienDoi, 2).x === 40,
      JSON.stringify([p1, p2].map((s) => [s.startTime, s.endTime, s.timelineStart, s.bienDoi])));
  }

  console.log('\nG2 — MAGNET bật + đổi tốc độ ⇒ track vẫn khít (đo 24/09 trên mã cũ: đè 10 s / khe 5 s)');
  const hai = (): VideoSegment[] => [
    { id: 'a', startTime: 0, endTime: 10, timelineStart: 0, tag: 'A', isRetained: true },
    { id: 'b', startTime: 20, endTime: 30, timelineStart: 10, tag: 'B', isRetained: true, overlayIds: ['ov'] },
  ];
  const ov = { id: 'ov', type: 'text', content: 'x', startTime: 12, duration: 3, segmentId: 'b' } as unknown as import('../../src/cut/types').OverlayItem;
  const cho2 = (magnet: boolean, rate: number, linkage: boolean) => {
    useStore.setState({ segments: hai(), overlays: [ov], musicTracks: [], trackLinkage: linkage, selectedSegmentIds: [], selectedSegmentId: null } as never);
    datMagnet(magnet);
    useStore.setState({ segments: hai() } as never);
    st().setSegmentTocDo('a', { rate, giuCaoDo: true });
    const [a, b] = st().segments;
    return { a, b, ov: st().overlays.find((o) => o.id === 'ov')! };
  };
  {
    const k = cho2(true, 0.5, false);
    check('magnet bật · A 0,5× (20 s) ⇒ B dời tới 20, KHÔNG đè', sq.timelineEnd(k.a) === 20 && k.b.timelineStart === 20, `A kết ${sq.timelineEnd(k.a)} · B ${k.b.timelineStart}`);
    const k2 = cho2(true, 2, false);
    check('magnet bật · A 2× (5 s) ⇒ B lùi về 5, KHÔNG khe', sq.timelineEnd(k2.a) === 5 && k2.b.timelineStart === 5, `A kết ${sq.timelineEnd(k2.a)} · B ${k2.b.timelineStart}`);
    const k3 = cho2(true, 0.5, true);
    check('magnet + LINKAGE bật ⇒ lớp phủ gắn B đi cùng B (+10 s)', k3.ov.startTime === 22, String(k3.ov.startTime));
    const k4 = cho2(true, 0.5, false);
    check('magnet + LINKAGE tắt ⇒ lớp phủ đứng yên (như mọi đường dồn khác)', k4.ov.startTime === 12, String(k4.ov.startTime));
    const k5 = cho2(false, 0.5, false);
    check('magnet tắt · A 0,5× sẽ đè B ⇒ TỪ CHỐI (TIMELINE §2.2): A giữ 1×, B đứng yên, không đè', !k5.a.tocDo && sq.timelineEnd(k5.a) === 10 && k5.b.timelineStart === 10,
      `A ${JSON.stringify(k5.a.tocDo)} · B ${k5.b.timelineStart}`);
    const k6 = cho2(false, 2, false);
    check('ĐỐI CHỨNG magnet tắt · A 2× ⇒ nhận, không dồn (khe 5 s được phép khi tắt)', k6.a.tocDo?.rate === 2 && k6.b.timelineStart === 10, String(k6.b.timelineStart));
    useStore.setState({ segments: hai() } as never);
    datMagnet(true);
    useStore.setState({ segments: hai() } as never);
    st().setSegmentTocDo('a', { rate: 0.5, giuCaoDo: true });
    st().undo();
    check('một bước undo trả cả track về cũ (A 10 s, B tại 10)', sq.timelineEnd(st().segments[0]) === 10 && st().segments[1].timelineStart === 10);
  }

  console.log('\nG3 — phím Q/W (`xoaMotBenDauDoc`) cắt đúng giây NGUỒN trên clip đổi tốc độ');
  for (const rate of [1, 2, 0.5]) {
    const len = 10 / rate;
    const P = Math.round(len * 0.4 * 1000) / 1000;
    const mk = (): VideoSegment[] => [
      { id: 'a', startTime: 10, endTime: 20, timelineStart: 0, tag: 'A', isRetained: true, ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: true } } : {}) },
      { id: 'b', startTime: 30, endTime: 40, timelineStart: len, tag: 'B', isRetained: true },
    ];
    const mongNguon = 10 + P * rate;
    // W (xoá bên PHẢI): giữ [10, nguồn(P)], clip kết thúc ĐÚNG ở đầu đọc, B bị xoá.
    useStore.setState({ segments: mk(), currentTime: P, sources: [], videoDuration: 60, selectedSegmentIds: [], selectedSegmentId: null } as never);
    datMagnet(false);
    useStore.setState({ segments: mk(), currentTime: P } as never);
    st().xoaMotBenDauDoc('right');
    const w = st().segments;
    check(`${rate}× · W tại thước ${P}: A giữ nguồn [10, ${mongNguon}] và kết thúc ĐÚNG ở đầu đọc`,
      w.length === 1 && Math.abs(w[0].endTime - mongNguon) < 1e-9 && Math.abs(sq.timelineEnd(w[0]) - P) < 1e-9,
      `nguồn ra ${w[0]?.endTime} (lệch ${((w[0]?.endTime ?? 0) - mongNguon).toFixed(3)} s nguồn) · thước kết ${sq.timelineEnd(w[0]).toFixed(3)}`);
    // Q (xoá bên TRÁI): giữ [nguồn(P), 20], mép trái ở đầu đọc, mép phải KHÔNG đổi.
    useStore.setState({ segments: mk(), currentTime: P } as never);
    st().xoaMotBenDauDoc('left');
    const q = st().segments.find((s) => s.id === 'a')!;
    check(`${rate}× · Q tại thước ${P}: A giữ nguồn [${mongNguon}, 20], mép trái ở đầu đọc, mép phải đứng yên ở ${len}`,
      Math.abs(q.startTime - mongNguon) < 1e-9 && Math.abs(q.timelineStart - P) < 1e-9 && Math.abs(sq.timelineEnd(q) - len) < 1e-9,
      `nguồn vào ${q.startTime} (lệch ${(q.startTime - mongNguon).toFixed(3)} s) · thước [${q.timelineStart}, ${sq.timelineEnd(q).toFixed(3)}]`);
  }

  /* G4 · Ca biên TIMELINE §2.2 (ledger «MIN_SEGMENT_SEC ở guard tách/Q/W đo giây THƯỚC, kẹp nguồn đo giây NGUỒN»): clip 0,25×
     cắt ở thước 0,3 s từng ra nửa 0,075 s NGUỒN (< sàn 0,2 s mà tay nắm, bộ nhập số, luật `kep-nguon` giữ). Nhát cắt
     phải để lại hai nửa ≥ sàn ở CẢ HAI hệ; lưỡi dao (`bladeCutRange`) hỏi cùng một hàm. */
  console.log('\nG4 — sàn MIN_SEGMENT_SEC của nhát tách / Q·W đo cả giây thước lẫn giây NGUỒN');
  {
    const { bladeCutRange } = await import('../../src/cut/components/Timeline/snapping');
    const mk = (rate: number): VideoSegment[] => [
      { id: 'a', startTime: 10, endTime: 20, timelineStart: 0, tag: 'A', isRetained: true, ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: true } } : {}) },
    ];
    const nuaNguonMin = () => Math.min(...st().segments.map((s) => sq.doDaiDoanNguon(s)));
    for (const [rate, t, cat] of [[0.25, 0.3, false], [0.25, 0.9, true], [0.25, 39.7, false], [4, 0.21, true], [1, 0.21, true]] as const) {
      useStore.setState({ segments: mk(rate), sources: [], videoDuration: 60, selectedSegmentIds: [], selectedSegmentId: null, currentTime: t } as never);
      datMagnet(false);
      useStore.setState({ segments: mk(rate), currentTime: t } as never);
      st().splitSegmentAt('a', t);
      const n = st().segments.length;
      check(`${rate}× · tách tại thước ${t} ⇒ ${cat ? 'tách, hai nửa ≥ 0,2 s nguồn' : 'KHÔNG tách (một nửa < 0,2 s nguồn)'}`,
        cat ? n === 2 && nuaNguonMin() >= sq.MIN_SEGMENT_SEC - 1e-9 : n === 1, `${n} clip · nửa ngắn ${nuaNguonMin().toFixed(3)} s nguồn`);
      useStore.setState({ segments: mk(rate), currentTime: t } as never);
      st().xoaMotBenDauDoc('left');
      const q = st().segments[0];
      check(`${rate}× · Q tại thước ${t} ⇒ ${cat ? 'cắt' : 'không cắt'}; clip còn lại ≥ 0,2 s nguồn`,
        cat ? sq.doDaiDoanNguon(q) < 10 && sq.doDaiDoanNguon(q) >= sq.MIN_SEGMENT_SEC - 1e-9 : sq.doDaiDoanNguon(q) === 10, `nguồn ${sq.doDaiDoanNguon(q)}`);
      const r = bladeCutRange(mk(rate)[0]);
      check(`${rate}× · lưỡi dao hít/vẽ đúng vùng store nhận (${t} ${cat ? 'trong' : 'ngoài'} [${r.min.toFixed(2)}, ${r.max.toFixed(2)}])`,
        (t > r.min && t < r.max) === cat, JSON.stringify(r));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  // H · SegmentCard THẬT — bộ nhập điểm vào/ra bằng số trên clip 2×
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\nH — SegmentCard thật: bộ nhập điểm vào bằng số trên clip đổi tốc độ không xê mép phải');
  {
    const { createRoot } = await import('react-dom/client');
    const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');
    const { setLang } = await import('../../src/lib/i18n');
    setLang('en');
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    for (const rate of [2, 0.5, 1]) {
      const len = 10 / rate;
      const cu: VideoSegment = { id: 'a', startTime: 10, endTime: 20, timelineStart: 3, tag: 'A', isRetained: true, ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: true } } : {}) };
      await act(async () => {
        useStore.setState({ segments: [cu], sources: [], videoDuration: 60, selectedSegmentId: 'a', selectedSegmentIds: ['a'] } as never);
        datMagnet(false);
        useStore.setState({ segments: [cu] } as never);
      });
      await act(async () => {
        root.render(React.createElement(SegmentCard, { segment: st().segments[0], index: 0, pixelsPerSecond: 100, viewLeftPx: 0, viewWidthPx: 0 }));
      });
      const nut = host.querySelector('[data-clip-dodai]') as HTMLElement | null;
      if (!nut) { check(`${rate}×: thấy nút độ dài để mở bộ nhập số`, false, 'không có [data-clip-dodai]'); continue; }
      await act(async () => { nut.click(); });
      const oVao = win.document.querySelector('input[aria-label="Source in-point"]') as HTMLInputElement | null;
      if (!oVao) { check(`${rate}×: bộ nhập số mở ra`, false, 'không thấy ô Source in-point'); continue; }
      await act(async () => { goInput(win, oVao, '0:00:12.00'); });
      await act(async () => { goPhim(win, oVao, 'Enter'); });
      const moi = st().segments[0];
      const mepPhaiCu = 3 + len;
      check(`${rate}× · điểm vào 10 → 12 bằng số: nguồn [12, 20], mép TRÁI dời ${(2 / rate).toFixed(2)} s, mép PHẢI đứng yên ở ${mepPhaiCu}`,
        moi.startTime === 12 && Math.abs(moi.timelineStart - (3 + 2 / rate)) < 1e-9 && Math.abs(sq.timelineEnd(moi) - mepPhaiCu) < 1e-9,
        `thước [${moi.timelineStart}, ${sq.timelineEnd(moi)}] — mép phải trôi ${(sq.timelineEnd(moi) - mepPhaiCu).toFixed(3)} s`);
    }
    /* Ca biên TIMELINE §2.2 (ledger «bộ nhập số khi nam châm BẬT không ripple»): nam châm BẬT hứa track khít — bộ nhập số
       phải đi cùng đường commit với tay nắm (mép trái đứng, clip sau dời đúng Δ bề dài, một bước undo). Hai ca cuối: A dài
       thêm HƠN bề dài B (5 s) — chỉ dời riêng B là B vượt C, `packTimeline` xếp lại A·C·B (rà soát vòng 1, 26/09). */
    for (const [nhan, vao, ra, mongB] of [['điểm ra 20 → 24', '0:00:10.00', '0:00:24.00', 14], ['điểm ra 20 → 16', '0:00:10.00', '0:00:16.00', 6],
      ['điểm vào 10 → 13', '0:00:13.00', '0:00:20.00', 7], ['điểm ra 20 → 28 (Δ 8 > B 5 s)', '0:00:10.00', '0:00:28.00', 18],
      ['điểm vào 10 → 3 (Δ 7 > B 5 s)', '0:00:03.00', '0:00:20.00', 17]] as const) {
      const a: VideoSegment = { id: 'a', startTime: 10, endTime: 20, timelineStart: 0, tag: 'A', isRetained: true };
      const b: VideoSegment = { id: 'b', startTime: 30, endTime: 35, timelineStart: 10, tag: 'B', isRetained: true };
      const c: VideoSegment = { id: 'c', startTime: 40, endTime: 42, timelineStart: 15, tag: 'C', isRetained: true };
      await act(async () => {
        useStore.setState({ segments: [a, b, c], sources: [], videoDuration: 60, selectedSegmentId: 'a', selectedSegmentIds: ['a'], undoStack: [], redoStack: [] } as never);
        datMagnet(true);
        useStore.setState({ segments: [a, b, c], undoStack: [] } as never);
      });
      await act(async () => {
        root.render(React.createElement(SegmentCard, { segment: st().segments[0], index: 0, pixelsPerSecond: 100, viewLeftPx: 0, viewWidthPx: 0 }));
      });
      await act(async () => { (host.querySelector('[data-clip-dodai]') as HTMLElement | null)?.click(); });
      const oVao = win.document.querySelector('input[aria-label="Source in-point"]') as HTMLInputElement | null;
      const oRa = win.document.querySelector('input[aria-label="Source out-point"]') as HTMLInputElement | null;
      if (!oVao || !oRa) { check(`nam châm BẬT · ${nhan}: bộ nhập số mở ra`, false, 'không thấy ô'); continue; }
      await act(async () => { goInput(win, oVao, vao); goInput(win, oRa, ra); });
      await act(async () => { goPhim(win, oRa, 'Enter'); });
      const [a2, b2, c2] = ['a', 'b', 'c'].map((id) => st().segments.find((s) => s.id === id)!);
      check(`nam châm BẬT · ${nhan} bằng số ⇒ A giữ mép trái 0, B khít đuôi A ở ${mongB}, C khít đuôi B (thứ tự A·B·C), một bước undo`,
        a2.timelineStart === 0 && Math.abs(b2.timelineStart - mongB) < 1e-9 && Math.abs(sq.timelineEnd(a2) - b2.timelineStart) < 1e-9
          && Math.abs(c2.timelineStart - (mongB + 5)) < 1e-9 && st().segments.map((s) => s.id).join('') === 'abc' && st().undoStack.length === 1,
        `A [${a2.timelineStart}, ${sq.timelineEnd(a2)}] · B ${b2.timelineStart} · C ${c2.timelineStart} · mảng ${st().segments.map((s) => s.id).join('')} · undo ${st().undoStack.length}`);
      await act(async () => { st().undo(); });
      check(`… ⌘Z ⇒ A [10, 20] tại 0, B tại 10`, st().segments.find((s) => s.id === 'a')!.endTime === 20 && st().segments.find((s) => s.id === 'b')!.timelineStart === 10);
    }
    datMagnet(false);
    await act(async () => root.unmount());
  }

  console.log(`\n${checks} phép`);
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} phép thử ĐỎ:\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ check:cut:luat — trọn bộ XANH');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
