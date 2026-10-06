/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:retouch:khai-loai` — NỬA APP (HM-RT-25): `laNhomMauLut` ĐỌC BẢN KHAI, KHÔNG ĐỌC TAY
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Nửa engine (`engine/tests/test_khai_loai.py`, chạy TRƯỚC file này trong cùng lệnh npm) chứng minh lời khai
 * ĐÚNG sự thật và `app/src/lib/khaiLoaiPhep.ts` khớp nguồn. File này chứng minh app QUYẾT theo lời khai:
 *
 *   A. TRÙNG QUYẾT ĐỊNH với bản gõ tay trước HM-RT-25 (chép nguyên văn vào `laNhomMauLutCu` dưới đây làm
 *      thước) — mọi trường cấp 1 của mọi nhóm chuỗi màu, đổi riêng từng trường, cộng các ca chéo: nhóm ngoài
 *      chuỗi, `root`, thanh không gian đổi mà khung chưa vẽ trong lúc kéo nhóm khác, không nhóm nào đổi.
 *   B. PHÉP THỬ HÀNH VI CỦA ĐẶC TẢ: trường giả `color.gia_khong_gian` (engine thêm, TS chưa ai sửa) đổi trong
 *      cú kéo ⇒ bản mới đi khung nét. ĐỐI CHỨNG: bản gõ tay CŨ cho nó đi đường LUT — đúng lỗi «nhanh mà sai»
 *      mà mục này sinh ra để chặn; bản cũ không mù thì kịch bản không chạm gì và gate ĐỎ.
 *   C. BẢNG TIÊM: khai `exposure` là không gian trong một bảng giả ⇒ kéo exposure đi khung nét — quyết định
 *      đi theo bảng, không theo tên trường nào gõ trong `lutKeo.ts`.
 *   D. BẢNG SINH ⟺ CÂY PARAMS CỦA APP: mỗi nhóm chuỗi màu có trong `PARAM_GROUPS`, và trường cấp 1 của nó
 *      trong `TEMPLATE` (qua `toPlainParams(defaultParams())`) TRÙNG tập trường đã khai.
 *   E. GIÁ: ns/lời cũ vs mới trên sự kiện kéo thật (in ra; trần thô 50 µs chỉ để bắt hồi quy cỡ bậc).
 *
 * Chạy: npm run check:retouch:khai-loai   (hoặc: npx tsx scripts/retouch/check-khai-loai.ts)
 */
import { laNhomMauLut } from '../../src/lib/lutKeo';
import { KHAI_CHUOI_MAU, type LoaiPhep } from '../../src/lib/khaiLoaiPhep';
import { PARAM_GROUPS, defaultParams, toPlainParams, type GroupId } from '../../src/lib/types';

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

/* The hand-typed version before HM-RT-25 — copied VERBATIM from the old `lutKeo.ts`, used only as a ruler. */
const NHOM_MAU_CU: ReadonlySet<string> = new Set(['color', 'levels', 'curve', 'hsl', 'selective', 'grading', 'calibration']);
const KHONG_GIAN_CU = ['brilliance', 'texture', 'clarity', 'dehaze'] as const;
/* Trường KHÔNG GIAN thêm SAU HM-RT-25 — bảy thanh tông cục bộ (HM-RT-07). Bản gõ tay cũ không biết chúng nên cho
   cú kéo đi khối LUT (nhanh-mà-sai); bản khai phải nói KHÔNG. Đây là ca lỗi mà bản khai sinh ra để chặn, nên ở A nó
   là ĐỐI CHỨNG DƯƠNG (cũ true · mới false) chứ không phải chỗ lệch. Thêm trường không gian mới ⇒ thêm vào đây. */
const KHONG_GIAN_SAU_HM_RT_25 = ['local_highlights', 'local_shadows', 'toneeq_m8', 'toneeq_m6', 'toneeq_m4',
  'toneeq_m2', 'toneeq_0'] as const;
function laNhomMauLutCu(changed: ReadonlySet<GroupId>, daVe: Record<string, unknown>, moi: Record<string, unknown>): boolean {
  if (changed.size === 0) return false;
  for (const g of changed) if (!NHOM_MAU_CU.has(g)) return false;
  const a = (daVe.color ?? {}) as Record<string, unknown>;
  const b = (moi.color ?? {}) as Record<string, unknown>;
  for (const k of KHONG_GIAN_CU) if ((a[k] ?? 0) !== (b[k] ?? 0)) return false;
  return true;
}

const nen = (): Record<string, unknown> => toPlainParams(defaultParams());
const nhom = (p: Record<string, unknown>, g: string): Record<string, unknown> => p[g] as Record<string, unknown>;

/** Giá trị KHÁC cho một trường bất kỳ của cây plain params (số, chuỗi, mảng điểm, nhóm lồng). */
function khac(v: unknown): unknown {
  if (typeof v === 'number') return v + 7;
  if (typeof v === 'string') return `${v}_khac`;
  if (Array.isArray(v)) return [...v.slice(0, 2), 0.4, 0.55, ...v.slice(2)];
  if (v && typeof v === 'object') {
    const [k0, v0] = Object.entries(v as Record<string, unknown>)[0];
    return { ...(v as Record<string, unknown>), [k0]: khac(v0) };
  }
  return 1;
}

const S = (...g: string[]): ReadonlySet<GroupId> => new Set(g as GroupId[]);

console.log('\nA. TRÙNG QUYẾT ĐỊNH VỚI BẢN GÕ TAY CŨ (mọi trường cấp 1 của chuỗi màu, đổi riêng từng trường)');
{
  let so = 0;
  const lech: string[] = [];
  for (const g of Object.keys(KHAI_CHUOI_MAU)) {
    for (const k of Object.keys(nhom(nen(), g))) {
      const daVe = nen();
      const moi = nen();
      nhom(moi, g)[k] = khac(nhom(daVe, g)[k]);
      so += 1;
      const cu = laNhomMauLutCu(S(g), daVe, moi);
      const mo = laNhomMauLut(S(g), daVe, moi);
      if (g === 'color' && (KHONG_GIAN_SAU_HM_RT_25 as readonly string[]).includes(k)) {
        if (!(cu === true && mo === false)) lech.push(`${g}.${k} (sau HM-RT-25): cần cũ true · mới false, đo cũ ${cu} · mới ${mo}`);
        continue;
      }
      if (cu !== mo) lech.push(`${g}.${k}: cũ ${cu} · mới ${mo}`);
    }
  }
  check(`${so} trường: quyết định mới === quyết định cũ`, lech.length === 0 && so > 50, lech.join(' | ') || `so=${so}`);
  const kg = Object.entries(KHAI_CHUOI_MAU).flatMap(([g, b]) => Object.entries(b).filter(([, l]) => l !== 'diem').map(([k]) => `${g}.${k}`));
  check('bảng sinh có đúng bốn thanh không gian cũ + bảy thanh tông cục bộ (và không gì khác)',
    JSON.stringify(kg.sort()) === JSON.stringify([...KHONG_GIAN_CU, ...KHONG_GIAN_SAU_HM_RT_25].map((k) => `color.${k}`).sort()),
    kg.join(','));
  check('tập nhóm chuỗi màu của bảng sinh === NHOM_MAU cũ',
    JSON.stringify(Object.keys(KHAI_CHUOI_MAU).sort()) === JSON.stringify([...NHOM_MAU_CU].sort()), Object.keys(KHAI_CHUOI_MAU).join(','));

  const ca: Array<[string, ReadonlySet<GroupId>, (d: Record<string, unknown>, m: Record<string, unknown>) => void]> = [
    ['không nhóm nào đổi', S(), () => {}],
    ['nhóm ngoài chuỗi (skin)', S('skin'), (_d, m) => { nhom(m, 'skin').freq_sep = 30; }],
    ['root (master_amount)', S('root'), (_d, m) => { m.master_amount = 80; }],
    ['chuỗi + ngoài chuỗi cùng lúc', S('color', 'skin'), (_d, m) => { nhom(m, 'color').exposure = 0.5; nhom(m, 'skin').freq_sep = 30; }],
    ['kéo HSL trong lúc clarity đổi mà khung chưa vẽ', S('hsl'), (_d, m) => { nhom(m, 'color').clarity = 40; }],
    ['kéo curve, dehaze đã vẽ ≠ 0 và không đổi', S('curve'), (d, m) => { nhom(d, 'color').dehaze = 30; nhom(m, 'color').dehaze = 30; nhom(m, 'curve').para_lights = 20; }],
    ['kéo exposure, brilliance khung cũ 20 → mới 20', S('color'), (d, m) => { nhom(d, 'color').brilliance = 20; nhom(m, 'color').brilliance = 20; nhom(m, 'color').exposure = 1; }],
    ['kéo exposure, texture khung cũ 20 → mới 0', S('color'), (d, m) => { nhom(d, 'color').texture = 20; nhom(m, 'color').exposure = 1; }],
  ];
  for (const [ten, changed, sua] of ca) {
    const d = nen();
    const m = nen();
    sua(d, m);
    const cu = laNhomMauLutCu(changed, d, m);
    const mo = laNhomMauLut(changed, d, m);
    check(`ca chéo «${ten}»: cũ ${cu} === mới ${mo}`, cu === mo);
  }
}

console.log('\nB. TRƯỜNG GIẢ KHÔNG GIAN — app tự đi khung nét, KHÔNG sửa TS (phép thử hành vi của đặc tả)');
{
  const d = nen();
  const m = nen();
  nhom(d, 'color').gia_khong_gian = 0;
  nhom(m, 'color').gia_khong_gian = 50;
  nhom(m, 'color').exposure = 0.3;
  check('bản MỚI: kéo khi `color.gia_khong_gian` đổi ⇒ false (khung nét)', laNhomMauLut(S('color'), d, m) === false);
  check('ĐỐI CHỨNG: bản gõ tay CŨ cho cú ấy đi LUT (true) — «nhanh mà sai», đúng lỗi mục này chặn',
    laNhomMauLutCu(S('color'), d, m) === true);
  const d2 = nen();
  const m2 = nen();
  nhom(d2, 'hsl').gia_long = { hue: 0 };
  nhom(m2, 'hsl').gia_long = { hue: 12 };
  check('trường lồng lạ đổi (hsl.gia_long) ⇒ false', laNhomMauLut(S('hsl'), d2, m2) === false);
  const d3 = nen();
  const m3 = nen();
  nhom(d3, 'color').gia_khong_gian = 50;
  nhom(m3, 'color').gia_khong_gian = 50;
  nhom(m3, 'color').exposure = 0.3;
  check('trường lạ KHÔNG đổi ⇒ kéo exposure vẫn đi LUT (không chặn oan)', laNhomMauLut(S('color'), d3, m3) === true);
}

console.log('\nC. BẢNG TIÊM — quyết định đi theo bảng, không theo tên gõ trong lutKeo.ts');
{
  const gia: Record<string, Record<string, LoaiPhep>> = Object.fromEntries(
    Object.entries(KHAI_CHUOI_MAU).map(([g, b]) => [g, { ...b }]));
  gia.color.exposure = 'khong_gian';
  const d = nen();
  const m = nen();
  nhom(m, 'color').exposure = 1;
  check('bảng thật: kéo exposure ⇒ true', laNhomMauLut(S('color'), d, m) === true);
  check('bảng tiêm exposure = khong_gian ⇒ false', laNhomMauLut(S('color'), d, m, gia) === false);
  const bot: Record<string, Record<string, LoaiPhep>> = { ...gia };
  delete bot.levels;
  const m2 = nen();
  nhom(m2, 'levels').gamma = 1.4;
  check('bảng tiêm bỏ nhóm levels ⇒ kéo levels đi khung nét', laNhomMauLut(S('levels'), nen(), m2, bot) === false);
}

console.log('\nD. BẢNG SINH ⟺ CÂY PARAMS CỦA APP (`PARAM_GROUPS`, `TEMPLATE`)');
{
  const p = nen();
  for (const [g, b] of Object.entries(KHAI_CHUOI_MAU)) {
    const coNhom = (PARAM_GROUPS as readonly string[]).includes(g);
    const app = Object.keys(nhom(p, g) ?? {}).sort();
    const engine = Object.keys(b).sort();
    check(`${g}: có trong PARAM_GROUPS và trường TEMPLATE === trường đã khai (${engine.length})`,
      coNhom && JSON.stringify(app) === JSON.stringify(engine),
      `PARAM_GROUPS ${coNhom} · chỉ app: ${app.filter((k) => !engine.includes(k))} · chỉ engine: ${engine.filter((k) => !app.includes(k))}`);
  }
}

console.log('\nE. GIÁ MỖI SỰ KIỆN KÉO (ns/lời; máy đang tải — số để so hai bản cùng lượt, không phải trần)');
{
  const d = nen();
  const m = nen();
  nhom(m, 'color').exposure = 0.4;
  const changed = S('color');
  const N = 200_000;
  const doLuot = (f: () => boolean): number => {
    const t0 = performance.now();
    let x = 0;
    for (let i = 0; i < N; i += 1) if (f()) x += 1;
    if (x !== N) throw new Error('kịch bản đo không đi LUT');
    return ((performance.now() - t0) * 1e6) / N;
  };
  const cu: number[] = [];
  const mo: number[] = [];
  for (let v = 0; v < 5; v += 1) {
    cu.push(doLuot(() => laNhomMauLutCu(changed, d, m)));
    mo.push(doLuot(() => laNhomMauLut(changed, d, m)));
  }
  const tv = (a: number[]): number => [...a].sort((x, y) => x - y)[2];
  console.log(`    cũ ${tv(cu).toFixed(0)} ns/lời · mới ${tv(mo).toFixed(0)} ns/lời (trung vị 5 lượt × ${N})`);
  check('mới < 50 µs/lời (trần thô chống hồi quy cỡ bậc — một sự kiện kéo ~16 ms)', tv(mo) < 50_000, `${tv(mo)} ns`);
}

console.log(`\n${failed === 0 ? '✓' : '✗'} check:retouch:khai-loai (nửa app) — ${passed} phép đạt · ${failed} đỏ`);
process.exit(failed === 0 ? 0 : 1);
