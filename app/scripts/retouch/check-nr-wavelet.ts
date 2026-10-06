/**
 * GATE «KHỬ NHIỄU MÀU WAVELET + KHỬ ĐỐM» PHÍA APP — `npm run check:retouch:nr:wavelet:app` (HM-RT-22).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-nr-wavelet.ts
 *
 * Nửa engine (pixel, trùng bit bản trước, đối chứng nhiễu nặng, xem thử = xuất, điểm xung) là
 * `engine/tests/test_nr_wavelet.py` qua `check:retouch:nr:wavelet`. Nửa này canh LỜI HỨA của giao diện và
 * HỢP ĐỒNG DÂY, trên `ColorPanel` THẬT (tab Màu), nhóm «Khử nhiễu» mở sẵn:
 *
 *   NW-1  engine KHÔNG khai `nrWavelet` ⇒ nhóm có đúng bốn hàng cũ, KHÔNG có hai hàng mới (giấu, không mờ)
 *   NW-2  ĐỐI CHỨNG CHÉO: có cờ khác (`healVan`, `lamNetXuat`) mà thiếu `nrWavelet` ⇒ vẫn giấu
 *   NW-3  có cờ ⇒ «Cách khử màu» + «Khử đốm li ti» mọc NGAY SAU «Chi tiết màu», đúng thứ tự; hai đoạn
 *         Chuẩn · ISO cao, «Chuẩn» đang chọn khi params mặc định
 *   NW-4  thanh Màu ở 0 ⇒ hai đoạn MỜ (đổi cách không đổi pixel nào); Màu 50 ⇒ sống; bấm «ISO cao» ⇒
 *         ghi `noise.chroma_method = 'wavelet'`
 *   NW-5  kéo «Khử đốm li ti» ⇒ ghi `noise.impulse`
 *   NW-6  nút Đặt lại của nhóm trả HAI trường mới về mặc định (một nguồn mặc định: bảng hàng)
 *   NW-7  dây: TEMPLATE mang `chroma_method: 'guided'` + `impulse: 0`; preset cũ thiếu hai khoá ⇒
 *         `mergeParams` điền mặc định ⇒ công thức rỗng VẪN là identity; `toPlainParams` gửi hai khoá
 *
 * CAN GO RED: on the code before HM-RT-22 there is no flag/row/field ⇒ NW-3…NW-7 red.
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

/* ── ENGINE GIẢ — `features` đổi được giữa các bước ─────────────────────────────────────────── */
let features: string[] = [];
g.fetch = async (url: unknown) => {
  if (String(url).includes('/health')) {
    return { ok: true, status: 200, json: async () => ({ ok: true, features }) };
  }
  throw new Error('no network');
};
g.window.fetch = g.fetch;

export async function main(): Promise<void> {
  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { setLang } = await import('../../src/lib/i18n');
  const { ColorPanel } = await import('../../src/components/panels/ColorPanel');
  const T = await import('../../src/lib/types');
  setLang('vi');

  console.log('\n══ GATE KHỬ NHIỄU WAVELET + KHỬ ĐỐM (app) — check:retouch:nr:wavelet:app ══');

  /* ── panel thật, nhóm «Khử nhiễu» mở sẵn (`openGroups` là cửa của store) ─────────────────── */
  let params: Record<string, unknown> = {};
  const ctx = {
    get: (p: string) => params[p],
    set: (p: string, v: unknown) => { params[p] = v; },
    openGroups: { 'noise.reduce': true },
  };
  let host = win.document.createElement('div');
  win.document.body.appendChild(host);
  let root = createRoot(host);
  const render = () => act(async () => { root.render(React.createElement(ColorPanel, ctx as any)); });
  /* `engineFeatures()` chỉ hỏi lúc MOUNT ⇒ đổi cờ = tháo panel rồi dựng lại (đúng như đổi bản engine). */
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
  const nhom = () => host.querySelector('#group-body-noise\\.reduce') as HTMLElement | null;
  /* Nhãn các hàng trong nhóm, theo thứ tự DOM: nhãn slider là `aria-label` của `<input type=range>`,
     nhãn hàng chọn là đoạn chữ đứng trên dải đoạn. */
  const nhanHang = (): string[] => {
    const body = nhom();
    if (!body) return [];
    return Array.from(body.children).map((row) => {
      const r = row.querySelector('input[type="range"]') as HTMLInputElement | null;
      if (r) return r.getAttribute('aria-label') ?? '?';
      const span = row.querySelector('span.truncate');
      return span?.textContent ?? '?';
    });
  };
  const doan = (): HTMLButtonElement[] => {
    const body = nhom();
    if (!body) return [];
    const hang = Array.from(body.children).find((row) => row.querySelector('span.truncate')?.textContent === 'Cách khử màu');
    return Array.from(hang?.querySelectorAll('button[aria-pressed]') ?? []) as HTMLButtonElement[];
  };
  const thanhDom = () => nhom()?.querySelector('input[type="range"][aria-label="Khử đốm li ti"]') as HTMLInputElement | null;

  console.log('NW-1 · vắng cờ ⇒ giấu');
  features = [];
  await dungLai();
  check('nhóm «Khử nhiễu» mở và dựng được', !!nhom(), nhanHang().join(' · '));
  check('đúng BỐN hàng cũ, không có hàng mới', nhanHang().length === 4 && !nhanHang().includes('Cách khử màu')
    && !nhanHang().includes('Khử đốm li ti'), nhanHang().join(' · '));

  console.log('NW-2 · đối chứng chéo');
  features = ['healVan', 'lamNetXuat', 'regionXray'];
  await dungLai();
  check('có cờ khác mà thiếu nrWavelet ⇒ vẫn bốn hàng', nhanHang().length === 4, nhanHang().join(' · '));

  console.log('NW-3 · có cờ ⇒ hai hàng mọc');
  features = [T.NR_WAVELET_FEATURE];
  await dungLai();
  const nhan = nhanHang();
  check('sáu hàng, hai hàng mới đứng NGAY SAU «Chi tiết màu»',
    nhan.length === 6 && nhan[3] === 'Chi tiết màu' && nhan[4] === 'Cách khử màu' && nhan[5] === 'Khử đốm li ti',
    nhan.join(' · '));
  check('hai đoạn «Chuẩn · ISO cao»', doan().map((b) => b.textContent).join('|') === 'Chuẩn|ISO cao',
    doan().map((b) => b.textContent).join('|'));
  check('params mặc định ⇒ «Chuẩn» đang chọn', doan()[0]?.getAttribute('aria-pressed') === 'true');
  check('thanh «Khử đốm li ti» ở 0', thanhDom()?.value === '0', thanhDom()?.value);

  console.log('NW-4 · cách khử màu theo thanh Màu');
  check('Màu = 0 ⇒ hai đoạn MỜ', doan().length === 2 && doan().every((b) => b.disabled));
  params = { 'noise.color': 50 };
  await render();
  check('Màu = 50 ⇒ hai đoạn sống', doan().length === 2 && doan().every((b) => !b.disabled));
  if (doan()[1]) await act(async () => { doan()[1].click(); });
  check('bấm «ISO cao» ⇒ ghi noise.chroma_method = wavelet', params['noise.chroma_method'] === 'wavelet',
    String(params['noise.chroma_method']));
  await render();
  check('…và «ISO cao» lõm xuống', doan()[1]?.getAttribute('aria-pressed') === 'true');

  console.log('NW-5 · kéo «Khử đốm li ti»');
  const r = thanhDom();
  if (r) {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(r, '40');
      r.dispatchEvent(new win.Event('input', { bubbles: true }));
      r.dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true, key: 'ArrowRight' }));
    });
  }
  check('kéo tới 40 ⇒ ghi noise.impulse = 40', Number(params['noise.impulse']) === 40, String(params['noise.impulse']));

  console.log('NW-6 · Đặt lại nhóm');
  await render();
  const datLai = host.querySelector('button[aria-label="Đặt lại Khử nhiễu"]') as HTMLButtonElement | null;
  check('nhóm có nút «Đặt lại Khử nhiễu»', !!datLai);
  if (datLai) await act(async () => { datLai.click(); });
  check('Đặt lại ⇒ chroma_method về guided, impulse về 0, Màu về 0',
    params['noise.chroma_method'] === 'guided' && Number(params['noise.impulse']) === 0 && Number(params['noise.color']) === 0,
    JSON.stringify({ m: params['noise.chroma_method'], i: params['noise.impulse'], c: params['noise.color'] }));

  console.log('NW-7 · dây');
  const d = T.defaultParams();
  check('TEMPLATE: chroma_method guided + impulse 0', d.noise.chroma_method === 'guided' && d.noise.impulse === 0,
    JSON.stringify({ m: d.noise.chroma_method, i: d.noise.impulse }));
  const cu = T.mergeParams({ noise: { color: 30, luminance: 20 } });
  check('preset cũ thiếu hai khoá ⇒ điền mặc định', cu.noise.chroma_method === 'guided' && cu.noise.impulse === 0);
  check('công thức rỗng lưu từ bản cũ (không có hai khoá) VẪN là identity',
    T.isIdentityParams(T.mergeParams({ noise: { luminance: 0, color: 0 } })));
  const moi = T.mergeParams({ noise: { chroma_method: 'wavelet', impulse: 25 } });
  const plain = T.toPlainParams(moi).noise as Record<string, unknown>;
  check('toPlainParams gửi hai khoá mới', plain.chroma_method === 'wavelet' && plain.impulse === 25, JSON.stringify(plain));
  const khoa = Object.keys(plain);
  check('thứ tự khoá: hai khoá mới ngay sau color_detail, trước grain_*',
    khoa.indexOf('chroma_method') === khoa.indexOf('color_detail') + 1 && khoa.indexOf('impulse') === khoa.indexOf('chroma_method') + 1
      && khoa.indexOf('grain_kind') === khoa.indexOf('impulse') + 1, khoa.join(','));

  await act(async () => { root.unmount(); });
  console.log(`\n${failed === 0 && passed > 0 ? 'ĐẠT' : 'HỎNG'} ${passed}/${passed + failed} phép`);
  if (failed > 0 || passed === 0) process.exitCode = 1;
}
