/**
 * GATE `check:minimax:nangluc` — trần năng lực model H3: MỘT nguồn, MỘT gate (HM-KT-14).
 *
 * VÌ SAO CÓ GATE NÀY. Con số «model làm được gì» (trần tham chiếu 12, bội khung 32, trần pixel
 * 768×1344, 24 fps, khuôn 5 + 17n, trần 362 khung) phải sống ở ba tầng không import được lẫn nhau:
 * bảng TS của app (`src/minimax/core/capabilities.ts`), cầu C (`native/h3-bridge/`), và mã engine
 * h3-metal ở pin ghim. Trước 24/09 KHÔNG có lệch nào — nhưng cũng không có gì giữ cho khỏi lệch:
 * số 12 trong cầu là một chữ số trần, gate protocol chép lại số 12 lần thứ ba, và bội 32 có hai
 * hằng TS. Gate này hỏi bảy câu, mỗi câu là một cách lệch có thật:
 *
 *   A · BẢNG tự nhất quán: con số rút ra từ dòng mã trích dẫn (`evidence`) bằng `value`; pin của
 *       bảng trùng `vendor/h3-metal/PINNED_COMMIT.txt` (nâng engine mà chưa soi lại bảng ⇒ đỏ).
 *   B · ENGINE: cache dựng ở đúng pin có trên máy thì đọc lại TỪNG dòng `source` và đòi trùng
 *       `evidence` nguyên văn. Cache vắng/khác pin ⇒ `⊘ BỎ QUA MỘT PHẦN`, nói ra, không xanh câm.
 *   C · TIÊU THỤ TS: mỗi hằng cũ (`MAX_REFERENCES`, `SIZE_STEP`, `RENDER_CANVAS_MULTIPLE`,
 *       `MAX_PIXELS`, `MINIMAX_FPS`, `TEMPORAL_BASE`, `TEMPORAL_STEP`) phải KHAI BẰNG bảng — chép
 *       lại đúng con số cũng đỏ, vì đó là vật thứ hai mang cùng sự thật. Và giá trị import thật trùng.
 *   D · KHÔNG SỐ TRẦN TRONG MÃ MiniMax: quét `src/minimax` (bỏ chú thích) tìm phép tính mang số năng
 *       lực (`768 * 1344`, `% 32`, `/ 24`, `> 12`…) ngoài bảng.
 *   E · QUAN HỆ: lựa chọn của app nằm TRONG trần — 15 giây ra ≤ 362 khung, mọi khổ tỉ lệ qua được.
 *   F · CẦU C: `SKY_H3_ENGINE_MAX_REFERENCES` bằng bảng; mảng `SKY_H3_MAX_REFERENCES` (16) CHỨA được
 *       nó — so ≥ chứ không so bằng (so bằng là đỏ vĩnh viễn: 16 là cỡ mảng, không phải năng lực);
 *       validate dùng hằng có tên, câu báo lỗi không chép số; `% N` và trần pixel trong validate
 *       khớp bảng; gương JS trong `check-protocol.mjs` đọc hằng C chứ không chép số.
 *   G · CÂU CHỮ UI mang con số (`multiple of 32`, `between 1 and 15 seconds`) khớp bảng/hằng.
 *
 * ĐỐI CHỨNG ÂM — CHẠY MỖI LƯỢT, TRONG BỘ NHỚ: tám phép phá (đổi số trong bảng, trong hằng C, chép
 * lại số vào `presets.ts`, engine đổi dòng, pin trôi, câu UI lệch, số trần mới trong mã, cầu quay về
 * chữ số) — mỗi phép phải làm ĐÚNG câu tương ứng đỏ. Một phép không bị bắt ⇒ gate đỏ: bộ so mất răng.
 *
 * `H3_SRC` (cùng tên biến của `native/h3-bridge/Makefile`) trỏ gate sang một bản engine khác để
 * làm đối chứng dương trên đĩa. Offline, không compiler, không binary, < 1 s.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  H3_CAPABILITIES,
  H3_CAPABILITIES_PIN,
  type H3Capability,
  type H3CapabilityName,
} from '../../src/minimax/core/capabilities';
import { ASPECT_ORDER, ASPECT_SIZES, MAX_REFERENCES, RENDER_CANVAS_MULTIPLE } from '../../src/minimax/core/presets';
import { DURATION_PRESETS_S, frameCountForSeconds, MINIMAX_FPS, TEMPORAL_BASE, TEMPORAL_STEP } from '../../src/minimax/core/timing';
import { MAX_DURATION_S, MAX_PIXELS, MIN_DURATION_S, SIZE_STEP, validateOutputSize } from '../../src/minimax/core/validation';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MINIMAX_SRC = join(APP, 'src', 'minimax');
const BRIDGE_DIR = join(APP, 'native', 'h3-bridge');
const H3_SRC = process.env.H3_SRC || join(homedir(), 'Library', 'Caches', 'SKYEngine', 'h3-metal', 'src');

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC SỐ TỪ DÒNG MÃ ENGINE — một cách đọc cho mỗi năng lực
   Record trên union ĐÓNG: thêm năng lực vào bảng mà quên dạy gate đọc nó thì tsc đỏ.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function mot(dong: string, re: RegExp): number | null {
  const m = dong.match(re);
  return m ? Number(m[1]) : null;
}

const DOC_SO: Readonly<Record<H3CapabilityName, (dong: string) => number | null>> = {
  maxReferences: (d) => mot(d, /reference_count > (\d+)\)/),
  canvasMultiple: (d) => mot(d, /^#define H3_CANVAS_MULTIPLE (\d+)$/),
  maxPixels: (d) => {
    const m = d.match(/^#define H3_MAX_PIXELS \((\d+) \* (\d+)\)$/);
    return m ? Number(m[1]) * Number(m[2]) : null;
  },
  fps: (d) => mot(d, /^#define H3_FPS (\d+)$/),
  temporalBase: (d) => mot(d, /\(value - (\d+)\) % \d+;/),
  temporalStep: (d) => mot(d, /\(value - \d+\) % (\d+);/),
  maxFrames: (d) => mot(d, /h3_align_frame_count\(params->frames\) > (\d+)\)/),
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐẦU VÀO — mọi thứ gate soi, gom một chỗ để phép phá sửa được TRONG BỘ NHỚ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Hằng tiêu thụ: file khai · tên hằng · năng lực nó phải trỏ về · giá trị import thật. */
interface HangTieuThu {
  readonly file: string;
  readonly ten: string;
  readonly nangLuc: H3CapabilityName;
  giaTri: number;
}

interface DauVao {
  bang: Record<H3CapabilityName, H3Capability>;
  pinBang: string;
  pinKho: string;
  /** source → dòng engine đã gọt; null = không đọc được engine ở pin (bỏ qua câu B). */
  dongEngine: Record<string, string> | null;
  hang: HangTieuThu[];
  /** file (tương đối APP) → nội dung — ba file khai hằng + mọi file mã của src/minimax. */
  nguon: Record<string, string>;
  quanHe: { maxDurationS: number; minDurationS: number; khungChoMax: number; presets: number[]; khoHong: string[] };
  adapterH: string;
  adapterC: string;
  gateProtocol: string;
  /** Khoá t('…') của src/minimax — câu tiếng Anh gốc, bản dịch VI đi theo khoá. */
  chuoiUi: string[];
}

interface KetQua {
  readonly ten: string;
  readonly ok: boolean;
  readonly chiTiet: string;
}

const HANG: ReadonlyArray<Omit<HangTieuThu, 'giaTri'>> = [
  { file: 'src/minimax/core/presets.ts', ten: 'MAX_REFERENCES', nangLuc: 'maxReferences' },
  { file: 'src/minimax/core/presets.ts', ten: 'RENDER_CANVAS_MULTIPLE', nangLuc: 'canvasMultiple' },
  { file: 'src/minimax/core/validation.ts', ten: 'SIZE_STEP', nangLuc: 'canvasMultiple' },
  { file: 'src/minimax/core/validation.ts', ten: 'MAX_PIXELS', nangLuc: 'maxPixels' },
  { file: 'src/minimax/core/timing.ts', ten: 'MINIMAX_FPS', nangLuc: 'fps' },
  { file: 'src/minimax/core/timing.ts', ten: 'TEMPORAL_BASE', nangLuc: 'temporalBase' },
  { file: 'src/minimax/core/timing.ts', ten: 'TEMPORAL_STEP', nangLuc: 'temporalStep' },
];

const GIA_TRI_IMPORT: Record<string, number> = {
  MAX_REFERENCES,
  RENDER_CANVAS_MULTIPLE,
  SIZE_STEP,
  MAX_PIXELS,
  MINIMAX_FPS,
  TEMPORAL_BASE,
  TEMPORAL_STEP,
};

function moiFileMa(thuMuc: string): string[] {
  const ra: string[] = [];
  for (const ten of readdirSync(thuMuc)) {
    const p = join(thuMuc, ten);
    if (statSync(p).isDirectory()) ra.push(...moiFileMa(p));
    else if (/\.(ts|tsx)$/.test(ten)) ra.push(p);
  }
  return ra.sort();
}

/** Đọc dòng engine ở pin; null + lý do khi không đọc được (thiếu cache, khác pin, không phải repo git). */
function docEngine(pin: string, bang: Record<H3CapabilityName, H3Capability>): { dong: Record<string, string> | null; lyDo: string } {
  if (!existsSync(H3_SRC)) return { dong: null, lyDo: `không có mã engine ở ${H3_SRC} (chưa chạy dong-goi-h3.sh trên máy này)` };
  let head = '';
  try {
    head = execFileSync('git', ['-C', H3_SRC, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return { dong: null, lyDo: `${H3_SRC} không phải repo git — không biết nó ở pin nào` };
  }
  if (head !== pin) return { dong: null, lyDo: `mã engine ở ${H3_SRC} đang ở ${head.slice(0, 12)}, không phải pin ${pin.slice(0, 12)}` };
  const dong: Record<string, string> = {};
  for (const nl of Object.values(bang)) {
    const [file, soDong] = nl.source.split(':');
    const p = join(H3_SRC, file);
    const dongFile = existsSync(p) ? readFileSync(p, 'utf8').split('\n') : [];
    dong[nl.source] = (dongFile[Number(soDong) - 1] ?? '').trim();
  }
  return { dong, lyDo: '' };
}

function docChuoiUi(nguon: Record<string, string>): string[] {
  const ra: string[] = [];
  for (const [file, text] of Object.entries(nguon)) {
    if (!file.startsWith('src/minimax/')) continue;
    for (const m of text.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) ra.push(m[1]);
  }
  return ra;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SOI — hàm thuần trên đầu vào; phép thật và tám phép phá cùng đi qua đây
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Bỏ chú thích mà GIỮ số dòng (khối `/* … *\/` thành dòng trống, `// …` cuối dòng bị gọt). */
function boChuThich(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (khoi) => khoi.replace(/[^\n]/g, ''))
    .replace(/(^|[^:'"])\/\/.*$/gm, '$1');
}

/** Phép tính mang số năng lực — chỉ được sống trong bảng. Hẹp có chủ đích: không bắt `fps: 24` của sổ lịch sử. */
const SO_TRAN: ReadonlyArray<{ ten: string; re: RegExp }> = [
  { ten: 'tích trần pixel', re: /\b768\s*\*\s*1344\b|\b1344\s*\*\s*768\b|\b1_?032_?192\b/ },
  { ten: 'phép chia/nhân/dư với 32 · 24 · 17', re: /[%*/]\s*(32|24|17)\b(?!\s*[:.]\d)|\b(32|24|17)\s*[%*/](?![/*])/ },
  { ten: 'so với trần 12 · 362', re: /[<>]=?\s*(12|362)\b/ },
];

function soi(dv: DauVao): KetQua[] {
  const kq: KetQua[] = [];
  const check = (ten: string, ok: boolean, chiTiet = ''): void => {
    kq.push({ ten, ok, chiTiet });
  };
  const ten = Object.keys(dv.bang) as H3CapabilityName[];

  /* A · BẢNG */
  check('A · pin của bảng trùng vendor/h3-metal/PINNED_COMMIT.txt', dv.pinBang === dv.pinKho,
    `bảng soi ở ${dv.pinBang.slice(0, 12)}, kho ghim ${dv.pinKho.slice(0, 12)} — nâng engine thì soi lại từng dòng rồi mới đổi pin của bảng`);
  for (const n of ten) {
    const nl = dv.bang[n];
    check(`A · ${n}: giá trị là số nguyên dương`, Number.isInteger(nl.value) && nl.value > 0, String(nl.value));
    check(`A · ${n}: nguồn dạng file:dòng của engine`, /^h3[\w]*\.[ch]:\d+$/.test(nl.source), nl.source);
    const doc = DOC_SO[n](nl.evidence);
    check(`A · ${n}: số đọc từ dòng trích dẫn = ${nl.value}`, doc === nl.value, `dòng «${nl.evidence}» cho ${doc}`);
  }

  /* B · ENGINE */
  if (dv.dongEngine) {
    for (const n of ten) {
      const nl = dv.bang[n];
      const dong = dv.dongEngine[nl.source];
      check(`B · ${n}: engine ${nl.source} nói đúng dòng trích dẫn`, dong === nl.evidence, `engine: «${dong}»`);
    }
  }

  /* C · TIÊU THỤ TS */
  for (const h of dv.hang) {
    const text = boChuThich(dv.nguon[h.file] ?? '');
    const m = text.match(new RegExp(`export const ${h.ten}\\b[^=]*=\\s*([^;]+);`));
    const vePhai = m ? m[1].trim() : '(không thấy khai)';
    check(`C · ${h.ten} (${h.file.split('/').pop()}) khai bằng bảng năng lực`, vePhai === `H3_CAPABILITIES.${h.nangLuc}.value`,
      `vế phải «${vePhai}» — chép lại con số là vật thứ hai mang cùng sự thật`);
    check(`C · ${h.ten} import thật = ${dv.bang[h.nangLuc].value}`, h.giaTri === dv.bang[h.nangLuc].value, String(h.giaTri));
  }

  /* D · KHÔNG SỐ TRẦN TRONG MÃ MiniMax */
  const lo: string[] = [];
  for (const [file, text] of Object.entries(dv.nguon)) {
    if (!file.startsWith('src/minimax/') || file.endsWith('core/capabilities.ts')) continue;
    boChuThich(text).split('\n').forEach((dong, i) => {
      for (const s of SO_TRAN) if (s.re.test(dong)) lo.push(`${file}:${i + 1} (${s.ten}) «${dong.trim()}»`);
    });
  }
  check('D · mã src/minimax không mang phép tính với số năng lực ngoài bảng', lo.length === 0, lo.join(' · '));

  /* E · QUAN HỆ */
  const q = dv.quanHe;
  check(`E · độ dài lớn nhất UI cho chọn (${q.maxDurationS} s → ${q.khungChoMax} khung) ≤ trần ${dv.bang.maxFrames.value} khung`,
    q.khungChoMax <= dv.bang.maxFrames.value, String(q.khungChoMax));
  check('E · mọi mốc độ dài sẵn nằm trong [MIN, MAX]', q.presets.every((s) => s >= q.minDurationS && s <= q.maxDurationS), q.presets.join(','));
  check('E · mọi khổ tỉ lệ qua được bội khung + trần pixel', q.khoHong.length === 0, q.khoHong.join(' · '));

  /* F · CẦU C */
  const hDinh = mot(dv.adapterH, /#define\s+SKY_H3_ENGINE_MAX_REFERENCES\s+(\d+)\b/);
  const hMang = mot(dv.adapterH, /#define\s+SKY_H3_MAX_REFERENCES\s+(\d+)\b/);
  check('F · h3_adapter.h khai SKY_H3_ENGINE_MAX_REFERENCES = bảng', hDinh === dv.bang.maxReferences.value,
    `C khai ${hDinh}, bảng ${dv.bang.maxReferences.value} — C không import được TS, sửa tay dòng #define`);
  check('F · mảng SKY_H3_MAX_REFERENCES CHỨA được trần engine (so ≥, không so bằng)',
    hMang !== null && hDinh !== null && hMang >= hDinh, `mảng ${hMang}, trần ${hDinh}`);
  check('F · C tự khẳng định lúc dịch: _Static_assert(trần engine <= cỡ mảng)',
    /_Static_assert\(\s*SKY_H3_ENGINE_MAX_REFERENCES\s*<=\s*SKY_H3_MAX_REFERENCES\b/.test(dv.adapterH));
  const batDau = dv.adapterC.indexOf('const char *sky_h3_validate_generate(');
  const than = batDau < 0 ? '' : dv.adapterC.slice(batDau, dv.adapterC.indexOf('\n}\n', batDau));
  const thanMa = boChuThich(than);
  check('F · validate C chặn bằng hằng có tên', /reference_count > SKY_H3_ENGINE_MAX_REFERENCES\)/.test(thanMa));
  // `> 0` là luật «có tham chiếu» (FL2VA ⊕ Ref2VA), không phải trần — chỉ số ≥ 1 mới là trần chép tay.
  check('F · validate C không so reference_count với chữ số trần', !/reference_count\s*>=?\s*[1-9]/.test(thanMa));
  check('F · câu báo lỗi C lấy số từ hằng, không chép chữ số', !/at most \d+ references/.test(thanMa) &&
    /SKY_H3_XSTR\(SKY_H3_ENGINE_MAX_REFERENCES\)/.test(thanMa));
  const boi = [...thanMa.matchAll(/%\s*(\d+)\b/g)].map((m) => Number(m[1]));
  check(`F · mọi phép % trong validate C là bội khung ${dv.bang.canvasMultiple.value}`,
    boi.length > 0 && boi.every((b) => b === dv.bang.canvasMultiple.value), boi.join(','));
  const tran = thanMa.match(/(\d+)L\s*\*\s*(\d+)L/);
  check(`F · trần pixel trong validate C = ${dv.bang.maxPixels.value}`,
    tran !== null && Number(tran[1]) * Number(tran[2]) === dv.bang.maxPixels.value, tran ? tran[0] : '(không thấy)');
  check('F · gương JS của check-protocol.mjs đọc hằng C, không chép chữ số',
    dv.gateProtocol.includes('SKY_H3_ENGINE_MAX_REFERENCES') && !/references\.length\s*>=?\s*[1-9]/.test(dv.gateProtocol));

  /* G · CÂU CHỮ UI */
  const lech: string[] = [];
  for (const c of dv.chuoiUi) {
    const boiKhung = c.match(/multiple of (\d+)/);
    if (boiKhung && [...c.matchAll(/\b(\d+)\b/g)].some((m) => Number(m[1]) !== dv.bang.canvasMultiple.value)) lech.push(c);
    const thamChieu = c.match(/at most (\d+) references/);
    if (thamChieu && Number(thamChieu[1]) !== dv.bang.maxReferences.value) lech.push(c);
    const doDai = c.match(/between (\d+) and (\d+) seconds/i);
    if (doDai && (Number(doDai[1]) !== q.minDurationS || Number(doDai[2]) !== q.maxDurationS)) lech.push(c);
  }
  check('G · câu chữ UI mang con số khớp bảng/hằng', lech.length === 0, lech.map((c) => `«${c}»`).join(' · '));
  return kq;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẠY
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const nguon: Record<string, string> = {};
for (const p of moiFileMa(MINIMAX_SRC)) nguon[relative(APP, p)] = readFileSync(p, 'utf8');

const engine = docEngine(readFileSync(join(APP, 'vendor', 'h3-metal', 'PINNED_COMMIT.txt'), 'utf8').trim(), H3_CAPABILITIES);

const dauVao: DauVao = {
  bang: structuredClone(H3_CAPABILITIES) as Record<H3CapabilityName, H3Capability>,
  pinBang: H3_CAPABILITIES_PIN,
  pinKho: readFileSync(join(APP, 'vendor', 'h3-metal', 'PINNED_COMMIT.txt'), 'utf8').trim(),
  dongEngine: engine.dong,
  hang: HANG.map((h) => ({ ...h, giaTri: GIA_TRI_IMPORT[h.ten] })),
  nguon,
  quanHe: {
    maxDurationS: MAX_DURATION_S,
    minDurationS: MIN_DURATION_S,
    khungChoMax: frameCountForSeconds(MAX_DURATION_S),
    presets: [...DURATION_PRESETS_S],
    khoHong: ASPECT_ORDER.filter((a) => validateOutputSize(ASPECT_SIZES[a].width, ASPECT_SIZES[a].height).length > 0),
  },
  adapterH: readFileSync(join(BRIDGE_DIR, 'h3_adapter.h'), 'utf8'),
  adapterC: readFileSync(join(BRIDGE_DIR, 'h3_adapter.c'), 'utf8'),
  gateProtocol: readFileSync(join(APP, 'scripts', 'minimax', 'check-protocol.mjs'), 'utf8'),
  chuoiUi: docChuoiUi(nguon),
};

console.log('NĂNG LỰC MODEL H3 — một nguồn (src/minimax/core/capabilities.ts), một gate');
if (!engine.dong) {
  // Hợp đồng `scripts/hop-dong-bo-qua.mjs`: dấu ở ĐẦU dòng để cổng cha liệt kê ca chưa được hỏi.
  console.log(`⊘ BỎ QUA MỘT PHẦN — câu B (đọc lại mã engine): ${engine.lyDo}`);
}

const ketQua = soi(dauVao);
for (const k of ketQua) {
  if (k.ok) console.log(`  ✓ ${k.ten}`);
  else console.error(`  ✗ ${k.ten}${k.chiTiet ? ` — ${k.chiTiet}` : ''}`);
}
const hong = ketQua.filter((k) => !k.ok);

/* ── ĐỐI CHỨNG ÂM — tám phép phá, mỗi phép phải làm ĐÚNG câu của nó đỏ ─────────────────────── */
console.log('\nĐỐI CHỨNG ÂM — phá trong bộ nhớ, mỗi phép phải bị bắt');
const PHA: ReadonlyArray<{ ten: string; mongDo: string; pha: (d: DauVao) => void }> = [
  { ten: 'bảng đổi trần tham chiếu 12 → 13 (dòng trích dẫn giữ nguyên)', mongDo: 'A · maxReferences',
    pha: (d) => { d.bang.maxReferences = { ...d.bang.maxReferences, value: 13 }; } },
  { ten: 'hằng C của cầu 12 → 13', mongDo: 'F · h3_adapter.h khai',
    pha: (d) => { d.adapterH = d.adapterH.replace(/(#define\s+SKY_H3_ENGINE_MAX_REFERENCES\s+)\d+/, '$113'); } },
  { ten: 'presets.ts chép lại ĐÚNG con số 12 (cùng giá trị, vật thứ hai)', mongDo: 'C · MAX_REFERENCES',
    pha: (d) => {
      const f = 'src/minimax/core/presets.ts';
      d.nguon[f] = d.nguon[f].replace(/export const MAX_REFERENCES\b[^;]*;/, 'export const MAX_REFERENCES = 12;');
    } },
  { ten: 'engine ở pin nói 16 thay vì 12', mongDo: 'B · maxReferences',
    pha: (d) => {
      const dong = d.dongEngine ?? Object.fromEntries(Object.values(d.bang).map((nl) => [nl.source, nl.evidence]));
      dong['h3.c:582'] = 'if (params->reference_count > 16) {';
      d.dongEngine = dong;
    } },
  { ten: 'pin kho trôi mà bảng chưa soi lại', mongDo: 'A · pin', pha: (d) => { d.pinKho = '0'.repeat(40); } },
  { ten: 'câu UI nói bội 16', mongDo: 'G · câu chữ UI',
    pha: (d) => { d.chuoiUi = [...d.chuoiUi, 'Each internal render side must be a multiple of 16 pixels, at least 16.']; } },
  { ten: 'thêm một phép tính trần pixel ngoài bảng', mongDo: 'D · mã src/minimax',
    pha: (d) => { d.nguon['src/minimax/services/gia.ts'] = 'export const tran = 768 * 1344;\n'; } },
  { ten: 'cầu C quay về chữ số > 12', mongDo: 'F · validate C không so',
    pha: (d) => { d.adapterC = d.adapterC.replace('reference_count > SKY_H3_ENGINE_MAX_REFERENCES)', 'reference_count > 12)'); } },
];
let batDuoc = 0;
for (const p of PHA) {
  const d = structuredClone(dauVao);
  p.pha(d);
  const doMoi = soi(d).filter((k) => !k.ok).map((k) => k.ten);
  const trung = doMoi.some((t) => t.startsWith(p.mongDo));
  if (trung) batDuoc += 1;
  console.log(`  ${trung ? '✓' : '✗'} ${p.ten} ⇒ ${trung ? `đỏ đúng câu «${p.mongDo}…»` : `KHÔNG bị bắt (đỏ: ${doMoi.join(' | ') || 'không câu nào'})`}`);
}

const tong = ketQua.length + PHA.length;
const dat = ketQua.length - hong.length + batDuoc;
console.log(`\n${dat === tong ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${dat}/${tong} phép thử`);
if (dat !== tong) process.exit(1);
console.log('PASS MINIMAX_CAPABILITIES_ONE_SOURCE');
