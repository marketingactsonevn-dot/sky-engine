/**
 * GATE «TÔNG CỤC BỘ» PHÍA APP — `npm run check:retouch:tonglocal:app` (HM-RT-07).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-tong-cuc-bo.ts
 *
 * Nửa engine (pixel, trùng bit bản trước, bậc thang xám, giữ chi tiết, xem = xuất, bản đồ) là
 * `engine/tests/test_tong_cuc_bo.py` qua `check:retouch:tonglocal`. Nửa này canh LỜI HỨA của giao diện và HỢP ĐỒNG
 * DÂY trên `ColorPanel` THẬT (tab Màu) và `BanDoDaiOverlay` THẬT, engine giả:
 *
 *   TL-1  engine KHÔNG khai `toneLocal` ⇒ không có nhóm «Tông cục bộ» (giấu, không mờ)
 *   TL-2  ĐỐI CHỨNG CHÉO: có cờ khác (`nrWavelet`, `tatPick`) mà thiếu `toneLocal` ⇒ vẫn giấu
 *   TL-3  có cờ ⇒ nhóm mọc NGAY SAU «Presence»; bảy thanh đúng nhãn, đúng thứ tự; công tắc bản đồ ở cuối, đang tắt
 *   TL-4  kéo «Vùng tối cục bộ» ⇒ ghi `color.local_shadows`; kéo «Trắng 0 EV» ⇒ ghi `color.toneeq_0`
 *   TL-5  Đặt lại nhóm ⇒ bảy trường về 0 (một nguồn mặc định: bảng hàng)
 *   TL-6  bấm công tắc ⇒ store bật; có kết quả ⇒ chú giải năm dải «−8 EV · 12%…» đúng màu engine trả; tắt ⇒ xoá
 *   TL-7  dây: TEMPLATE bảy khoá = 0; preset cũ thiếu khoá ⇒ identity; `toPlainParams` gửi; bản khai sinh coi chúng
 *         KHÔNG GIAN ⇒ `laNhomMauLut` cho cú kéo đi khung nét (ĐỐI CHỨNG: kéo `shadows` toàn cục vẫn đi LUT)
 *   TL-8  `BanDoDaiOverlay`: đứng yên ~250 ms rồi hỏi `/tone/bands` đúng path + params + maxSize = nonce; dán PNG
 *         data URL; ghi kết quả vào store
 *
 * CAN GO RED: on the code before HM-RT-07 there is no flag/group/field/overlay ⇒ broken import / TL-3…TL-8 red.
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

/* ── ENGINE GIẢ — `features` đổi được; `/tone/bands` ghi lại thân request ─────────────────────── */
let features: string[] = [];
const hoiBanDo: Array<Record<string, unknown>> = [];
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const KQ = { w: 10, h: 10, png: PNG_1PX, tam: [-8, -6, -4, -2, 0], mau: ['#8b5cf6', '#3b82f6', '#9ca3af', '#facc15', '#ef4444'],
  ti_le: [0.12, 0.2, 0.3, 0.33, 0.05] };
g.fetch = async (url: unknown, init?: any) => {
  const u = String(url);
  if (u.includes('/health')) return { ok: true, status: 200, json: async () => ({ ok: true, features }) };
  if (u.includes('/tone/bands')) {
    hoiBanDo.push(JSON.parse(String(init?.body ?? '{}')));
    return { ok: true, status: 200, json: async () => KQ, text: async () => JSON.stringify(KQ) };
  }
  throw new Error('no network');
};
g.window.fetch = g.fetch;

const NHAN = ['Vùng sáng cục bộ', 'Vùng tối cục bộ', 'Đen −8 EV', 'Tối −6 EV', 'Trung −4 EV', 'Sáng −2 EV', 'Trắng 0 EV'];
const TRUONG = ['local_highlights', 'local_shadows', 'toneeq_m8', 'toneeq_m6', 'toneeq_m4', 'toneeq_m2', 'toneeq_0'];

export async function main(): Promise<void> {
  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { setLang } = await import('../../src/lib/i18n');
  const { ColorPanel } = await import('../../src/components/panels/ColorPanel');
  const { BanDoDaiOverlay } = await import('../../src/components/BanDoDaiOverlay');
  const { useBanDoDaiStore } = await import('../../src/store/banDoDai');
  const { laNhomMauLut } = await import('../../src/lib/lutKeo');
  const { KHAI_CHUOI_MAU } = await import('../../src/lib/khaiLoaiPhep');
  const T = await import('../../src/lib/types');
  setLang('vi');

  console.log('\n══ GATE TÔNG CỤC BỘ (app) — check:retouch:tonglocal:app ══');

  let params: Record<string, unknown> = {};
  const ctx = {
    get: (p: string) => params[p],
    set: (p: string, v: unknown) => { params[p] = v; },
    openGroups: { 'color.presence': true, 'color.local': true },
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
  const nhom = () => host.querySelector('#group-body-color\\.local') as HTMLElement | null;
  const thanh = () => Array.from(nhom()?.querySelectorAll('input[type="range"]') ?? []) as HTMLInputElement[];
  const congTac = () => nhom()?.querySelector('[role="switch"]') as HTMLElement | null;
  const keo = async (r: HTMLInputElement | undefined, v: string) => {
    if (!r) return;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(r, v);
      r.dispatchEvent(new win.Event('input', { bubbles: true }));
      r.dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true, key: 'ArrowRight' }));
    });
  };

  console.log('TL-1 · vắng cờ ⇒ giấu');
  features = [];
  await dungLai();
  check('nhóm Presence dựng được (panel sống)', !!host.querySelector('#group-body-color\\.presence'));
  check('không có nhóm «Tông cục bộ»', !nhom());

  console.log('TL-2 · đối chứng chéo');
  features = ['nrWavelet', 'tatPick', 'wbPick'];
  await dungLai();
  check('cờ khác mà thiếu toneLocal ⇒ vẫn giấu', !nhom());

  console.log('TL-3 · có cờ ⇒ nhóm mọc');
  features = [T.TONE_LOCAL_FEATURE];
  await dungLai();
  const ids = (Array.from(host.querySelectorAll('[id^="group-body-"]')) as Element[]).map((e) => e.id.replace('group-body-', ''));
  const iP = ids.indexOf('color.presence');
  check('nhóm «Tông cục bộ» đứng NGAY SAU Presence', iP >= 0 && ids[iP + 1] === 'color.local', ids.join(' · '));
  const nhan = thanh().map((r) => r.getAttribute('aria-label') ?? '?');
  check('bảy thanh đúng nhãn, đúng thứ tự', JSON.stringify(nhan) === JSON.stringify(NHAN), nhan.join(' · '));
  check('mọi thanh ở 0 khi params mặc định', thanh().every((r) => r.value === '0'), thanh().map((r) => r.value).join(','));
  check('công tắc «Hiện bản đồ dải tông» có mặt, đang tắt',
    !!congTac() && congTac()!.getAttribute('aria-checked') === 'false' && (congTac()!.textContent ?? '').includes('Hiện bản đồ dải tông'),
    congTac()?.textContent ?? 'không thấy');

  console.log('TL-4 · kéo ghi đúng trường');
  await keo(thanh()[1], '45');
  check('kéo «Vùng tối cục bộ» tới 45 ⇒ color.local_shadows = 45', Number(params['color.local_shadows']) === 45,
    String(params['color.local_shadows']));
  await keo(thanh()[6], '-30');
  check('kéo «Trắng 0 EV» tới −30 ⇒ color.toneeq_0 = −30', Number(params['color.toneeq_0']) === -30,
    String(params['color.toneeq_0']));

  console.log('TL-5 · Đặt lại nhóm');
  await render();
  const datLai = host.querySelector('button[aria-label="Đặt lại Tông cục bộ"]') as HTMLButtonElement | null;
  check('nhóm có nút «Đặt lại Tông cục bộ»', !!datLai);
  if (datLai) await act(async () => { datLai.click(); });
  check('Đặt lại ⇒ bảy trường về 0', TRUONG.every((k) => Number(params[`color.${k}`] ?? 0) === 0),
    TRUONG.map((k) => `${k}=${params[`color.${k}`]}`).join(','));

  console.log('TL-6 · công tắc + chú giải');
  await render();
  if (congTac()) await act(async () => { congTac()!.click(); });
  check('bấm công tắc ⇒ store bật', useBanDoDaiStore.getState().bat === true);
  await act(async () => { useBanDoDaiStore.getState().datKetQua(KQ as any); });
  await render();
  const chuGiai = nhom()?.querySelector('[data-chu-giai-dai]');
  const muc = (Array.from(chuGiai?.children ?? []) as Element[]).map((e) => e.textContent ?? '');
  check('chú giải năm dải kèm phần trăm', muc.length === 5 && muc[0] === '−8 EV · 12%' && muc[4] === '0 EV · 5%', muc.join(' | '));
  const cham = chuGiai?.querySelector('span[aria-hidden="true"]') as HTMLElement | null;
  check('màu chấm đọc từ engine (không bảng màu thứ hai)', !!cham && /139|8b5cf6/i.test(cham.style.background), cham?.style.background ?? '');
  if (congTac()) await act(async () => { congTac()!.click(); });
  check('tắt ⇒ store tắt + xoá kết quả', useBanDoDaiStore.getState().bat === false && useBanDoDaiStore.getState().ketQua === null);

  console.log('TL-7 · dây');
  const d = T.defaultParams();
  check('TEMPLATE: bảy khoá = 0', TRUONG.every((k) => (d.color as any)[k] === 0));
  const cu = T.mergeParams({ color: { exposure: 0 } });
  check('preset cũ thiếu bảy khoá ⇒ điền 0 và vẫn identity', TRUONG.every((k) => (cu.color as any)[k] === 0) && T.isIdentityParams(cu));
  const plain = T.toPlainParams(T.mergeParams({ color: { local_shadows: 40, toneeq_m6: -20 } })).color as Record<string, unknown>;
  check('toPlainParams gửi bảy khoá', TRUONG.every((k) => k in plain) && plain.local_shadows === 40 && plain.toneeq_m6 === -20);
  check('bản khai sinh: bảy trường KHÔNG GIAN', TRUONG.every((k) => (KHAI_CHUOI_MAU as any).color[k] === 'khong_gian'));
  const nen = T.toPlainParams(T.defaultParams());
  const keoTcb = T.toPlainParams(T.mergeParams({ color: { local_shadows: 30 } }));
  const keoSh = T.toPlainParams(T.mergeParams({ color: { shadows: 30 } }));
  check('kéo local_shadows ⇒ KHÔNG đi khối LUT (khung nét)', laNhomMauLut(new Set(['color'] as any), nen, keoTcb) === false);
  check('ĐỐI CHỨNG: kéo shadows toàn cục ⇒ vẫn đi khối LUT', laNhomMauLut(new Set(['color'] as any), nen, keoSh) === true);

  await act(async () => { root.unmount(); });

  console.log('TL-8 · lớp phủ');
  const ov = win.document.createElement('div');
  win.document.body.appendChild(ov);
  const r2 = createRoot(ov);
  const photo = { id: 'p1', path: '/anh/mau.jpg', params: T.mergeParams({ color: { exposure: 0.3 } }) } as any;
  await act(async () => {
    r2.render(React.createElement(BanDoDaiOverlay, { photo, box: { left: 1, top: 2, drawW: 300, drawH: 200 }, nonce: 1234 }));
  });
  check('chưa tới 250 ms ⇒ chưa hỏi engine', hoiBanDo.length === 0);
  await act(async () => { await new Promise((ok) => setTimeout(ok, 420)); });
  const body = hoiBanDo[0] ?? {};
  check('hỏi /tone/bands đúng path + maxSize = nonce + params có color',
    hoiBanDo.length === 1 && body.path === '/anh/mau.jpg' && body.maxSize === 1234
      && (body.params as any)?.color?.exposure === 0.3, JSON.stringify(body).slice(0, 160));
  const img = ov.querySelector('[data-ban-do-dai] img') as HTMLImageElement | null;
  check('dán PNG data URL vào hộp hình học', !!img && img.src.startsWith('data:image/png;base64,')
    && (ov.querySelector('[data-ban-do-dai]') as HTMLElement).style.width === '300px');
  check('ghi kết quả vào store (panel đọc chú giải)', useBanDoDaiStore.getState().ketQua?.ti_le[3] === 0.33);
  await act(async () => { r2.unmount(); });

  console.log(`\n${failed === 0 && passed > 0 ? 'ĐẠT' : 'HỎNG'} ${passed}/${passed + failed} phép`);
  if (failed > 0 || passed === 0) process.exitCode = 1;
}
