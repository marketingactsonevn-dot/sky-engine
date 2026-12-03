/**
 * GATE «CHỈNH CỤC BỘ» PHÍA APP — `npm run check:retouch:localadj:app` (HM-RT-08 pha 1).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-localadj.ts
 *
 * Nửa engine (mặt nạ, phép màu, khoá đệm, xem = xuất, trùng bit khi không lớp) là `engine/tests/test_localadj.py`
 * qua `check:retouch:localadj`. Nửa này canh LỜI HỨA của giao diện và HỢP ĐỒNG DÂY trên `ColorPanel` THẬT (tab Màu)
 * và `LocalAdjOverlay` THẬT, engine giả:
 *
 *   LA-1  engine KHÔNG khai `localAdj` ⇒ không có nhóm «Chỉnh cục bộ» (giấu, không mờ)
 *   LA-2  ĐỐI CHỨNG CHÉO: có cờ khác (`toneLocal`, `nrWavelet`) mà thiếu `localAdj` ⇒ vẫn giấu
 *   LA-3  có cờ ⇒ nhóm mọc NGAY SAU nhóm tông cuối; hai nút Tuyến tính / Tròn; câu trống
 *   LA-4  bấm «Tròn» ⇒ `local.layers` thêm MỘT lớp radial mặc định (mọi thanh 0), lớp được chọn, bốn thanh + Độ loe
 *         mép + Góc + công tắc Đảo mọc
 *   LA-5  kéo Phơi sáng ⇒ ghi đúng lớp (drag rồi commit), lớp khác không đổi một trường
 *   LA-6  con mắt ⇒ `enabled` false; thùng rác ⇒ lớp biến mất + bỏ chọn
 *   LA-7  dây: TEMPLATE `local.layers = []`; phiên/preset cũ thiếu khoá ⇒ `[]` + identity; `toPlainParams` gửi lớp; KHÔNG
 *         có trong `SECTION_SCOPE` (theo từng ảnh, không preset); `local` không đi khối LUT kéo (khung nét)
 *   LA-8  hình học: `keoTrucX` đặt đúng rx + góc; `raMan`/`veGoc` nghịch đảo nhau qua phép chiếu CÓ cắt + xoay
 *   LA-9  lớp phủ: không chọn ⇒ không có gì; chọn lớp tròn ⇒ ba tay nắm đúng chỗ; kéo tâm ⇒ ghi `drag` rồi `commit` với
 *         tâm dời đúng quãng kéo (từ danh sách CHỤP lúc bấm)
 *
 * ĐỎ ĐƯỢC: chạy trên mã trước HM-RT-08 thì không có `ChinhCucBo`/`localAdj`/`LocalAdjOverlay` ⇒ import hỏng (exit ≠ 0).
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

let features: string[] = [];
g.fetch = async (url: unknown) => {
  const u = String(url);
  if (u.includes('/health')) return { ok: true, status: 200, json: async () => ({ ok: true, features }) };
  throw new Error('no network');
};
g.window.fetch = g.fetch;

export async function main(): Promise<void> {
  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { setLang } = await import('../../src/lib/i18n');
  const { ColorPanel } = await import('../../src/components/panels/ColorPanel');
  const { LocalAdjOverlay } = await import('../../src/components/LocalAdjOverlay');
  const { useLocalAdjStore } = await import('../../src/store/localAdj');
  const { useStore } = await import('../../src/store/useStore');
  const { laNhomMauLut } = await import('../../src/lib/lutKeo');
  const LA = await import('../../src/lib/localAdj');
  const KN = await import('../../src/lib/khungNet');
  const T = await import('../../src/lib/types');
  setLang('vi');

  console.log('\n══ GATE CHỈNH CỤC BỘ (app) — check:retouch:localadj:app ══');

  let params: Record<string, unknown> = {};
  const ghiLai: Array<{ path: string; phase: string; v: unknown }> = [];
  const ctx = {
    get: (p: string) => params[p],
    set: (p: string, v: unknown, phase: string) => { params[p] = v; ghiLai.push({ path: p, phase, v }); },
    openGroups: { 'color.presence': true, 'color.local': true, 'color.localadj': true },
  };
  let host = win.document.createElement('div');
  win.document.body.appendChild(host);
  let root = createRoot(host);
  const render = () => act(async () => { root.render(React.createElement(ColorPanel, ctx as any)); });
  const dungLai = async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    host = win.document.createElement('div');
    win.document.body.appendChild(host);
    root = createRoot(host);
    await render();
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    await render();
  };
  const nhom = () => host.querySelector('#group-body-color\\.localadj') as HTMLElement | null;
  const nut = (chu: string) => (Array.from(nhom()?.querySelectorAll('button') ?? []) as HTMLButtonElement[])
    .find((b) => (b.textContent ?? '').trim() === chu) ?? null;
  const thanh = () => Array.from(nhom()?.querySelectorAll('input[type="range"]') ?? []) as HTMLInputElement[];
  const lop = () => (params['local.layers'] ?? []) as any[];
  const keo = async (r: HTMLInputElement | undefined, v: string) => {
    if (!r) return;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(r, v);
      r.dispatchEvent(new win.Event('input', { bubbles: true }));
      r.dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true, key: 'ArrowRight' }));
    });
  };

  console.log('LA-1 · vắng cờ ⇒ giấu');
  features = [];
  await dungLai();
  check('nhóm Presence dựng được (panel sống)', !!host.querySelector('#group-body-color\\.presence'));
  check('không có nhóm «Chỉnh cục bộ»', !nhom());

  console.log('LA-2 · đối chứng chéo');
  features = ['toneLocal', 'nrWavelet', 'wbPick'];
  await dungLai();
  check('cờ khác mà thiếu localAdj ⇒ vẫn giấu', !nhom());

  console.log('LA-3 · có cờ ⇒ nhóm mọc');
  features = [T.LOCAL_ADJ_FEATURE, T.TONE_LOCAL_FEATURE];
  await dungLai();
  const ids = (Array.from(host.querySelectorAll('[id^="group-body-"]')) as Element[]).map((e) => e.id.replace('group-body-', ''));
  const iL = ids.indexOf('color.localadj');
  check('nhóm «Chỉnh cục bộ» đứng NGAY SAU nhóm tông cuối («Tông cục bộ» khi có cờ)', iL > 0 && ids[iL - 1] === 'color.local', ids.join(' · '));
  check('hai nút «Tuyến tính» · «Tròn»', !!nut('Tuyến tính') && !!nut('Tròn'));
  check('câu trống khi ảnh chưa có lớp', (nhom()?.textContent ?? '').includes('Ảnh này chưa có lớp chỉnh cục bộ nào'));
  check('tiêu đề nhóm dịch «Chỉnh cục bộ»', (host.textContent ?? '').includes('Chỉnh cục bộ'));

  console.log('LA-4 · thêm lớp tròn');
  await act(async () => { nut('Tròn')!.click(); });
  await render();
  check('local.layers có MỘT lớp radial', lop().length === 1 && lop()[0].kind === 'radial', JSON.stringify(lop()).slice(0, 120));
  const l0 = lop()[0] ?? {};
  check('lớp mới = mặc định engine (mọi thanh 0, tâm giữa, rx 0,2, mềm 50)',
    l0.exposure === 0 && l0.temperature === 0 && l0.tint === 0 && l0.saturation === 0 && l0.cx === 0.5
      && l0.rx === 0.2 && l0.feather === 50 && l0.enabled === true && l0.invert === false);
  check('ghi một bước commit', ghiLai.length === 1 && ghiLai[0].phase === 'commit' && ghiLai[0].path === 'local.layers');
  check('lớp mới được CHỌN', useLocalAdjStore.getState().chon === l0.id);
  const nhan = thanh().map((r) => r.getAttribute('aria-label') ?? '?');
  check('bốn thanh + Độ loe mép + Góc + phạm vi độ sáng', JSON.stringify(nhan) === JSON.stringify(['Phơi sáng', 'Nhiệt màu', 'Sắc ám', 'Bão hoà', 'Độ loe mép', 'Góc', 'Ngưỡng sáng thấp', 'Ngưỡng sáng cao']),
    nhan.join(' · '));
  check('công tắc Đảo', !!nhom()?.querySelector('[role="switch"]'));

  console.log('LA-5 · kéo thanh ghi đúng lớp');
  await act(async () => { nut('Tuyến tính')!.click(); });
  await render();
  check('thêm gradient ⇒ hai lớp, lớp mới được chọn', lop().length === 2 && useLocalAdjStore.getState().chon === lop()[1].id);
  const nhanGr = thanh().map((r) => r.getAttribute('aria-label') ?? '?');
  check('gradient KHÔNG có Độ loe mép/Góc', nhanGr.length === 6 && !nhanGr.includes('Độ loe mép') && !nhanGr.includes('Góc'), nhanGr.join(' · '));
  await act(async () => { useLocalAdjStore.getState().datChon(l0.id); });
  await render();
  ghiLai.length = 0;
  const grTruoc = JSON.stringify(lop()[1]);
  await keo(thanh()[0], '1.25');
  const sau = lop();
  check('kéo Phơi sáng tới 1,25 ⇒ lớp tròn exposure 1,25', sau[0].exposure === 1.25,
    `${sau[0].exposure} · ${JSON.stringify(ghiLai.map((x) => [x.phase, (x.v as any[]).map((l) => l.exposure)]))}`);
  check('lớp gradient không đổi một trường', JSON.stringify(sau[1]) === grTruoc);
  check('có ghi drag và commit', ghiLai.some((x) => x.phase === 'drag') && ghiLai.some((x) => x.phase === 'commit'),
    ghiLai.map((x) => x.phase).join(','));

  console.log('LA-6 · mắt + thùng rác');
  const mat = nhom()?.querySelector('button[aria-label="Ẩn lớp chỉnh này"]') as HTMLButtonElement | null;
  if (mat) await act(async () => { mat.click(); });
  await render();
  check('con mắt ⇒ enabled false', lop()[0].enabled === false);
  const xoa = nhom()?.querySelector(`[data-lop-id="${l0.id}"] button[aria-label="Xoá lớp chỉnh này"]`) as HTMLButtonElement | null;
  if (xoa) await act(async () => { xoa.click(); });
  await render();
  check('thùng rác ⇒ còn một lớp (gradient) và bỏ chọn', lop().length === 1 && lop()[0].kind === 'linear'
    && useLocalAdjStore.getState().chon === null);
  await act(async () => { root.unmount(); });

  console.log('LA-7 · dây');
  const d = T.defaultParams();
  check('TEMPLATE local.layers = []', Array.isArray(d.local.layers) && d.local.layers.length === 0);
  const cu = T.mergeParams({ local: { strokes: [] } });
  check('phiên/preset cũ thiếu khoá ⇒ [] và identity', Array.isArray(cu.local.layers) && cu.local.layers.length === 0 && T.isIdentityParams(cu));
  const p1 = T.defaultParams();
  p1.local.layers = [{ ...LA.LOP_MAC_DINH, id: 'x', kind: 'radial', exposure: 0.5 }];
  const plain = T.toPlainParams(p1).local as any;
  check('toPlainParams gửi local.layers', Array.isArray(plain.layers) && plain.layers[0]?.exposure === 0.5);
  check('ảnh có lớp ⇒ KHÔNG còn identity (dirty)', !T.isIdentityParams(p1));
  check('KHÔNG có trong SECTION_SCOPE (theo từng ảnh, không preset)',
    Object.values(T.SECTION_SCOPE).every((ds) => ds.every((e: any) => e.group !== 'local')));
  check('groupOf(local.layers) = local', T.groupOf('local.layers' as any) === 'local');
  const { laDuongDongLoat } = await import('../../src/lib/danCong');
  check('«chỉnh đồng loạt» KHÔNG lan lớp sang ảnh khác (toạ độ của riêng ảnh này)', laDuongDongLoat('local.layers') === false);
  check('kéo lớp ⇒ KHÔNG đi khối LUT (khung nét)',
    laNhomMauLut(new Set(['local'] as any), T.toPlainParams(T.defaultParams()), T.toPlainParams(p1)) === false);

  console.log('LA-8 · hình học');
  const goc = { w: 6000, h: 4000 };
  const lr = { ...LA.LOP_MAC_DINH, id: 'r', kind: 'radial' as const, cx: 0.4, cy: 0.5 };
  const u = 0.4 + (0.3 * 6000 * Math.cos(Math.PI / 6)) / 6000;
  const v = 0.5 + (0.3 * 6000 * Math.sin(Math.PI / 6)) / 4000;
  const kx = LA.keoTrucX(lr, goc, u, v);
  check('keoTrucX ⇒ rx 0,3 · góc 30°', Math.abs((kx.rx ?? 0) - 0.3) < 1e-9 && Math.abs((kx.angle ?? 0) - 30) < 0.05, JSON.stringify(kx));
  const [pa] = LA.dauTruc({ ...lr, ...kx }, goc);
  check('dauTruc sau keoTrucX trả đúng điểm vừa kéo', Math.abs(pa[0] - u) < 1e-4 && Math.abs(pa[1] - v) < 1e-4);
  const chieu = KN.chieuNet({ rect: [0.1, 0.05, 0.8, 0.9], angle: 7 }, { w: 6000, h: 4000 });
  const hop = { left: 12, top: 7, drawW: 480, drawH: 540 };
  let lechMax = 0;
  if (chieu) {
    for (const [a, b] of [[0.3, 0.4], [0.5, 0.5], [0.72, 0.61]]) {
      const [x, y] = LA.raMan(chieu, hop, a, b);
      const [a2, b2] = LA.veGoc(chieu, hop, x, y);
      lechMax = Math.max(lechMax, Math.abs(a2 - a), Math.abs(b2 - b));
    }
  }
  check('raMan ↔ veGoc nghịch đảo qua phép chiếu có cắt + xoay 7°', !!chieu && lechMax < 1e-9, `lệch ${lechMax.toExponential(2)}`);

  console.log('LA-9 · lớp phủ tay nắm');
  const gio: Array<{ phase: string; v: any[] }> = [];
  useStore.setState({ setParam: ((_p: string, v: any, phase: string) => { gio.push({ phase, v }); }) as any });
  const ov = win.document.createElement('div');
  win.document.body.appendChild(ov);
  const r2 = createRoot(ov);
  const lopTron = { ...LA.LOP_MAC_DINH, id: 'tron-1', kind: 'radial' as const, cx: 0.5, cy: 0.5, rx: 0.2, ry: 0.1, exposure: 0.4 };
  const lopKhac = { ...LA.LOP_MAC_DINH, id: 'gr-1', kind: 'linear' as const, saturation: -20 };
  const veOv = () => act(async () => {
    r2.render(React.createElement(LocalAdjOverlay, { left: 0, top: 0, drawW: 400, drawH: 300, chieu: KN.CHIEU_DAY, layers: [lopKhac, lopTron] }));
  });
  await act(async () => { useLocalAdjStore.getState().datChon(null); });
  await veOv();
  check('không chọn ⇒ lớp phủ không có gì', ov.childElementCount === 0);
  await act(async () => { useLocalAdjStore.getState().datChon('tron-1'); });
  await veOv();
  const tay = (ten: string) => ov.querySelector(`[data-lop-tay="${ten}"]`) as HTMLElement | null;
  check('ba tay nắm (tâm · trục x · trục y)', !!tay('tam') && !!tay('trucX') && !!tay('trucY'));
  /* Tâm ở (200,150); trục x dài 0,2 · 400 = 80 px ⇒ (280,150); trục y 0,1 · 400 = 40 px ⇒ (200,190). Tay nắm 16 px lệch −8. */
  const vt = (el: HTMLElement | null) => (el ? [parseFloat(el.style.left) + 8, parseFloat(el.style.top) + 8] : [NaN, NaN]);
  const [tx, ty] = vt(tay('tam'));
  const [ax, ay] = vt(tay('trucX'));
  const [bx, by] = vt(tay('trucY'));
  check('tay nắm đúng chỗ (bán trục theo CẠNH DÀI)', tx === 200 && ty === 150 && Math.abs(ax - 280) < 1e-6 && ay === 150
    && bx === 200 && Math.abs(by - 190) < 1e-6, `${tx},${ty} · ${ax},${ay} · ${bx},${by}`);
  const hopEl = ov.querySelector('[data-lop-chinh-cuc-bo]') as HTMLElement;
  hopEl.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON() {} }) as any;
  const tam = tay('tam')!;
  (tam as any).setPointerCapture = () => {};
  const bam = (type: string, x: number, y: number) => {
    const e = new win.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }) as any;
    Object.defineProperty(e, 'pointerId', { value: 7 });
    tam.dispatchEvent(e);
  };
  await act(async () => { bam('pointerdown', 200, 150); });
  await act(async () => { bam('pointermove', 240, 120); });
  await act(async () => { bam('pointermove', 260, 180); });
  await act(async () => { bam('pointerup', 260, 180); });
  const cuoi = gio[gio.length - 1];
  const tronCuoi = cuoi?.v?.find((l: any) => l.id === 'tron-1');
  check('kéo tâm ⇒ drag … rồi commit', gio.length === 3 && gio[0].phase === 'drag' && cuoi?.phase === 'commit',
    gio.map((x) => x.phase).join(','));
  check('tâm dời đúng quãng kéo (+60 px · +30 px ⇒ +0,15 · +0,1)', !!tronCuoi && Math.abs(tronCuoi.cx - 0.65) < 1e-9
    && Math.abs(tronCuoi.cy - 0.6) < 1e-9, tronCuoi ? `${tronCuoi.cx},${tronCuoi.cy}` : 'không ghi');
  check('lớp khác trong danh sách giữ nguyên', JSON.stringify(cuoi?.v?.[0]) === JSON.stringify(lopKhac));
  await act(async () => { r2.unmount(); });

  console.log(`\n${failed === 0 && passed > 0 ? 'ĐẠT' : 'HỎNG'} ${passed}/${passed + failed} phép`);
  if (failed > 0 || passed === 0) process.exitCode = 1;
}
