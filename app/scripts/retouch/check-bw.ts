/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:retouch:bw` — NỬA APP (HM-RT-05 + HM-RT-31): BƯỚC HOÀN THIỆN MUỘN ⇒ KHÔNG ĐI KHỐI LUT KÉO
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Nửa engine (`engine/tests/test_bw.py`, chạy TRƯỚC file này trong cùng lệnh npm) chứng minh thuật toán, vị trí
 * trong chuỗi và IDENTITY. File này chứng minh cú kéo MÀU không đi đường khối LUT (`After + Δf(B′)`) khi công
 * thức có bước đứng SAU son/tóc/phông — ở đó Δf cộng thẳng lên After là tô màu lên ảnh xám:
 *
 *   A. ĐỐI CHỨNG: công thức mặc định, kéo `color.exposure` ⇒ đi LUT (hành vi cũ giữ nguyên).
 *   B. `bw.on` ở khung đang hiện HOẶC ở công thức đang kéo ⇒ khung nét; `bw.on` mà cường độ 0 ⇒ vẫn LUT; cường độ
 *      rác ⇒ coi như 100 (cùng luật `bw._so` bên engine) ⇒ khung nét.
 *   C. `color.lut_stage = 'cuoi'` CÓ LUT ⇒ khung nét; «cuoi» KHÔNG LUT ⇒ LUT (không có look nào dời chỗ);
 *      'mau' có LUT ⇒ LUT (hành vi cũ).
 *   D. PHÉP THỬ HÀNH VI: dựng khung kéo theo đúng công thức lớp LUT (`After + Δf(B)`) trên một pixel đỏ, công thức
 *      đen trắng, kéo exposure: bản KHÔNG canh (bỏ `coBuocMuon`) sẽ tô màu lên pixel xám — chứng minh cửa này
 *      chặn một lỗi THẤY ĐƯỢC chứ không phải phòng xa.
 *   E. Nhóm `bw` có trong `PARAM_GROUPS`, không có trong bản khai chuỗi màu (kéo thanh đen trắng ⇒ khung nét).
 *
 * Chạy: npm run check:retouch:bw   (hoặc: npx tsx scripts/retouch/check-bw.ts)
 */
import { coBuocMuon, laNhomMauLut } from '../../src/lib/lutKeo';
import { KHAI_CHUOI_MAU } from '../../src/lib/khaiLoaiPhep';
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

type Plain = Record<string, unknown>;
const nen = (): Plain => toPlainParams(defaultParams());
function voi(p: Plain, nhom: string, v: Record<string, unknown>): Plain {
  return { ...p, [nhom]: { ...(p[nhom] as Record<string, unknown>), ...v } };
}
const KEO_MAU: ReadonlySet<GroupId> = new Set<GroupId>(['color']);
const keoExposure = (p: Plain): Plain => voi(p, 'color', { exposure: 0.5 });

console.log('A · đối chứng — công thức mặc định');
{
  const d = nen();
  check('kéo exposure trên công thức mặc định ⇒ đi LUT (hành vi cũ)', laNhomMauLut(KEO_MAU, d, keoExposure(d)));
  check('coBuocMuon(mặc định) = false', !coBuocMuon(d));
}

console.log('B · đen trắng');
{
  const d = voi(nen(), 'bw', { on: true });
  check('khung đang hiện đen trắng ⇒ khung nét', !laNhomMauLut(KEO_MAU, d, keoExposure(d)));
  const d0 = nen();
  check('vừa bật đen trắng ở công thức đang kéo ⇒ khung nét', !laNhomMauLut(KEO_MAU, d0, keoExposure(voi(d0, 'bw', { on: true }))));
  check('vừa tắt đen trắng (khung đang hiện còn xám) ⇒ khung nét', !laNhomMauLut(KEO_MAU, d, keoExposure(voi(d, 'bw', { on: false }))));
  const a0 = voi(nen(), 'bw', { on: true, amount: 0 });
  check('bật mà cường độ 0 ⇒ không có bước muộn ⇒ LUT', laNhomMauLut(KEO_MAU, a0, keoExposure(a0)));
  check('cường độ rác (NaN) ⇒ coi như 100 ⇒ có bước muộn', coBuocMuon(voi(nen(), 'bw', { on: true, amount: Number.NaN })));
  check('cường độ vắng ⇒ coi như 100', coBuocMuon({ bw: { on: true } }));
}

console.log('C · look cuối chuỗi');
{
  const lut = '/kho/look.cube';
  const cuoi = voi(nen(), 'color', { lut_path: lut, lut_stage: 'cuoi' });
  check("'cuoi' có LUT ⇒ khung nét", !laNhomMauLut(KEO_MAU, cuoi, keoExposure(cuoi)));
  const kl = voi(nen(), 'color', { lut_stage: 'cuoi' });
  check("'cuoi' KHÔNG LUT ⇒ LUT (không look nào dời chỗ)", laNhomMauLut(KEO_MAU, kl, keoExposure(kl)));
  const mau = voi(nen(), 'color', { lut_path: lut, lut_stage: 'mau' });
  check("'mau' có LUT ⇒ LUT (hành vi cũ)", laNhomMauLut(KEO_MAU, mau, keoExposure(mau)));
  const keoCuongDo = voi(cuoi, 'color', { lut_amount: 30 });
  check("'cuoi': kéo Cường độ LUT ⇒ khung nét", !laNhomMauLut(KEO_MAU, cuoi, keoCuongDo));
}

console.log('D · phép thử hành vi — khung kéo dựng theo công thức lớp LUT');
{
  // Một pixel ĐỎ (B), chuỗi màu f = exposure nhân tuyến tính (đủ cho phép thử), bước muộn g = đen trắng Photoshop.
  const B = [0.8, 0.1, 0.1];
  const f = (ev: number) => B.map((c) => Math.min(1, c * 2 ** ev));
  const g = (rgb: number[]) => {
    const [r, gg, b] = rgb;
    const mx = Math.max(r, gg, b);
    const mn = Math.min(r, gg, b);
    const md = r + gg + b - mx - mn;
    const x = mn + (md - mn) * 0.8 + (mx - md) * 0.4; // đỏ trội, xanh lam = kênh nhỏ nhất ⇒ phụ = hồng tía
    return [x, x, x];
  };
  const After = g(f(0));
  const khungLut = After.map((a, i) => a + (f(0.5)[i] - f(0)[i]));
  const tron = Math.max(...khungLut) - Math.min(...khungLut);
  check('không canh: khung kéo là pixel CÓ MÀU trên ảnh đen trắng (đối chứng — lỗi thấy được)', tron > 0.1, `chênh kênh ${tron.toFixed(3)}`);
  const d = voi(nen(), 'bw', { on: true });
  check('có canh: cú kéo ấy đi khung nét', !laNhomMauLut(KEO_MAU, d, keoExposure(d)));
}

console.log('E · nhóm bw');
{
  check("'bw' có trong PARAM_GROUPS", (PARAM_GROUPS as readonly string[]).includes('bw'));
  check('bw KHÔNG thuộc bản khai chuỗi màu', !Object.hasOwn(KHAI_CHUOI_MAU, 'bw'));
  const d = voi(nen(), 'bw', { on: true });
  check('kéo thanh đen trắng ⇒ khung nét', !laNhomMauLut(new Set<GroupId>(['bw']), d, voi(d, 'bw', { reds: 90 })));
  check("TEMPLATE.color.lut_stage = 'mau'", (nen().color as Record<string, unknown>).lut_stage === 'mau');
}

console.log(`\n${failed === 0 ? '✓' : '✗'} check:retouch:bw (nửa app) — ${passed} phép đạt · ${failed} đỏ`);
process.exit(failed === 0 ? 0 : 1);
