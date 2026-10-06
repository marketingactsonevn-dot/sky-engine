/**
 * GATE «MỊN DA ĐA TẦNG» PHÍA APP — `npm run check:retouch:cbdl:app` (HM-RT-21, 24/09).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-min-da-da-tang.ts
 *
 * Nửa engine (trùng bit bản trước, đốm giảm mà vân còn, cổng giữ cạnh + phá cố ý, chỉ trong da, ba cặp tầng, bất
 * biến độ phân giải, khoá đoạn chân dung) là `engine/tests/test_cbdl.py` qua `check:retouch:cbdl`. Nửa này canh LỜI
 * HỨA của giao diện và HỢP ĐỒNG DÂY, trên `PortraitPanel` THẬT, nhóm «Skin Retouching»:
 *
 *   MD-1  engine KHÔNG khai `skinCbdl` ⇒ nhóm giữ nguyên hàng cũ, thanh đầu là «Tách tần số» (giấu, không mờ)
 *   MD-2  ĐỐI CHỨNG CHÉO: có cờ khác (`sharpenRld`, `healVan`) mà thiếu `skinCbdl` ⇒ vẫn giấu
 *   MD-3  có cờ ⇒ «Cách làm mịn» đứng ĐẦU nhóm, hai đoạn «Tách tần số · Đa tầng», «Tách tần số» lõm khi params mặc
 *         định; thanh chính giữ nhãn «Tách tần số» và hai thanh con High/Low
 *   MD-4  bấm «Đa tầng» ⇒ ghi `skin.smooth_method = 'cbdl'`; thanh chính đổi nhãn «Làm mịn đa tầng» (CÙNG đường
 *         `skin.freq_sep`), ba thanh con «Vân mịn · Đốm & thâm · Loang lớn» thay High/Low
 *   MD-5  kéo «Đốm & thâm» ⇒ ghi `skin.cbdl_mid`; kéo thanh chính ⇒ ghi `skin.freq_sep` (một nguồn sự thật)
 *   MD-6  dây: TEMPLATE mang `freqsep` + 0/70/30; preset cũ thiếu bốn khoá ⇒ điền mặc định ⇒ công thức rỗng VẪN
 *         identity; `toPlainParams` gửi bốn khoá
 *   MD-7  lưu phiên → mở giữ «Đa tầng» + ba cặp tầng (W05, 24/09)
 *
 * CAN GO RED: on the code before HM-RT-21 there is no flag/row/field ⇒ MD-3…MD-6 red.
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
  const { setLang, translate } = await import('../../src/lib/i18n');
  const t = (s: string) => translate('vi', s);
  const { PortraitPanel } = await import('../../src/components/panels/PortraitPanel');
  const T = await import('../../src/lib/types');
  setLang('vi');

  console.log('\n══ GATE MỊN DA ĐA TẦNG (app) — check:retouch:cbdl:app ══');

  const params: Record<string, unknown> = {};
  const ctx = {
    get: (p: string) => params[p],
    set: (p: string, v: unknown) => { params[p] = v; },
    openGroups: { skin: true },
  };
  let host = win.document.createElement('div');
  win.document.body.appendChild(host);
  let root = createRoot(host);
  const render = () => act(async () => { root.render(React.createElement(PortraitPanel, ctx as any)); });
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
  const nhom = () => host.querySelector('#group-body-skin') as HTMLElement | null;
  /** Nhãn mọi thanh trong nhóm theo thứ tự DOM (kể cả thanh con) + chữ của hàng chọn. */
  const nhanHang = (): string[] => {
    const body = nhom();
    if (!body) return [];
    const out: string[] = [];
    body.querySelectorAll('input[type="range"], span.truncate').forEach((el) => {
      if (el.tagName === 'INPUT') out.push(el.getAttribute('aria-label') ?? '?');
      else if (el.textContent === t('Smoothing Method')) out.push(el.textContent);
    });
    return out;
  };
  const CACH = t('Smoothing Method');
  const doan = (): HTMLButtonElement[] => {
    const hang = Array.from(nhom()?.children ?? []).find((row) => row.querySelector('span.truncate')?.textContent === CACH);
    return Array.from(hang?.querySelectorAll('button[aria-pressed]') ?? []) as HTMLButtonElement[];
  };
  const thanh = (nhan: string) => nhom()?.querySelector(`input[type="range"][aria-label="${nhan}"]`) as HTMLInputElement | null;
  const keo = async (r: HTMLInputElement | null, v: string) => {
    if (!r) return;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(r, v);
      r.dispatchEvent(new win.Event('input', { bubbles: true }));
      r.dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true, key: 'ArrowRight' }));
    });
  };
  const FS = t('Frequency Separation');

  console.log('MD-1 · vắng cờ ⇒ giấu');
  features = [];
  await dungLai();
  const cu = nhanHang();
  check('nhóm «Skin Retouching» mở và dựng được', !!nhom() && cu.length > 0, cu.join(' · '));
  check('không có hàng «Cách làm mịn», thanh đầu là «Tách tần số»', !cu.includes(CACH) && cu[0] === FS, cu.join(' · '));

  console.log('MD-2 · đối chứng chéo');
  features = [T.SHARPEN_RLD_FEATURE, 'healVan'];
  await dungLai();
  check('có cờ khác mà thiếu skinCbdl ⇒ vẫn giấu', JSON.stringify(nhanHang()) === JSON.stringify(cu), nhanHang().join(' · '));

  console.log('MD-3 · có cờ ⇒ hàng chọn đầu nhóm');
  features = [T.SKIN_CBDL_FEATURE];
  await dungLai();
  const co = nhanHang();
  check('«Cách làm mịn» đứng đầu, sau đó đúng các hàng cũ', JSON.stringify(co) === JSON.stringify([CACH, ...cu]),
    co.join(' · '));
  check('hai đoạn «Tách tần số · Đa tầng»', doan().map((b) => b.textContent).join('|') === `${FS}|${t('Multi-scale')}`,
    doan().map((b) => b.textContent).join('|'));
  check('params mặc định ⇒ «Tách tần số» lõm', doan()[0]?.getAttribute('aria-pressed') === 'true');
  check('thanh con High/Low còn ở cách Tách tần số', !!thanh(t('High Frequency')) && !!thanh(t('Low Frequency')));

  console.log('MD-4 · bấm «Đa tầng»');
  if (doan()[1]) await act(async () => { doan()[1].click(); });
  check('ghi skin.smooth_method = cbdl', params['skin.smooth_method'] === 'cbdl', String(params['skin.smooth_method']));
  await render();
  check('…«Đa tầng» lõm xuống', doan()[1]?.getAttribute('aria-pressed') === 'true');
  const sau = nhanHang();
  const ba = [t('Fine Texture'), t('Blotches'), t('Broad Unevenness')];
  check('thanh chính đổi nhãn «Làm mịn đa tầng», ba thanh con ngay dưới',
    sau[0] === CACH && sau[1] === t('Multi-scale Smoothing') && JSON.stringify(sau.slice(2, 5)) === JSON.stringify(ba),
    sau.join(' · '));
  check('High/Low Frequency nhường chỗ', !thanh(t('High Frequency')) && !thanh(t('Low Frequency')));
  check('các hàng sau (Textured Smoothing…) giữ nguyên', JSON.stringify(sau.slice(5)) === JSON.stringify(cu.slice(3)),
    `${sau.slice(5).join(' · ')} ≟ ${cu.slice(3).join(' · ')}`);

  console.log('MD-5 · kéo thanh');
  await keo(thanh(t('Blotches')), '85');
  check('kéo «Đốm & thâm» tới 85 ⇒ ghi skin.cbdl_mid = 85', Number(params['skin.cbdl_mid']) === 85,
    String(params['skin.cbdl_mid']));
  await keo(thanh(t('Multi-scale Smoothing')), '40');
  check('kéo thanh chính ⇒ ghi skin.freq_sep (cùng đường)', Number(params['skin.freq_sep']) === 40,
    String(params['skin.freq_sep']));

  console.log('MD-6 · dây');
  const d = T.defaultParams();
  check('TEMPLATE: freqsep + 0/70/30',
    d.skin.smooth_method === 'freqsep' && d.skin.cbdl_fine === 0 && d.skin.cbdl_mid === 70 && d.skin.cbdl_coarse === 30,
    JSON.stringify({ m: d.skin.smooth_method, f: d.skin.cbdl_fine, t: d.skin.cbdl_mid, c: d.skin.cbdl_coarse }));
  const cuP = T.mergeParams({ skin: { freq_sep: 45 } } as any);
  check('preset cũ thiếu bốn khoá ⇒ điền mặc định', cuP.skin.smooth_method === 'freqsep' && cuP.skin.cbdl_mid === 70);
  check('công thức rỗng lưu từ bản cũ VẪN là identity', T.isIdentityParams(T.mergeParams({ skin: { freq_sep: 0 } } as any)));
  const plain = T.toPlainParams(T.mergeParams({ skin: { smooth_method: 'cbdl', cbdl_fine: 10, cbdl_mid: 90, cbdl_coarse: 5 } } as any))
    .skin as Record<string, unknown>;
  check('toPlainParams gửi bốn khoá', plain.smooth_method === 'cbdl' && plain.cbdl_fine === 10 && plain.cbdl_mid === 90
    && plain.cbdl_coarse === 5, JSON.stringify(plain).slice(0, 160));

  /* MD-7 (W05, 24/09) — KHÔI PHỤC PHIÊN: «Đa tầng» + ba cặp tầng sống qua lưu phiên → mở (cùng cửa MT-03 của khớp
     tông). Thiếu thì mở lại app là ảnh quay về «Tách tần số» mà thanh vẫn ở số cũ — ảnh xuất khác ảnh đã duyệt. */
  const { buildRetouchSessionDoc, parseRetouchSessionDoc } = await import('../../src/lib/sessionPersist');
  const pp = T.mergeParams({ skin: { freq_sep: 55, smooth_method: 'cbdl', cbdl_fine: 5, cbdl_mid: 80, cbdl_coarse: 20 } } as any);
  const docPhien = buildRetouchSessionDoc({
    photos: { '/m/a.jpg': { id: '/m/a.jpg', path: '/m/a.jpg', params: pp, rating: 0, cull: 'none' } as any },
    photoIds: ['/m/a.jpg'], photoId: '/m/a.jpg', selectedIds: [], section: 'portrait',
  } as any);
  const ve = (parseRetouchSessionDoc(JSON.stringify(docPhien)).photos[0].params as any).skin;
  check('MD-7 lưu phiên → mở: «Đa tầng» + 5/80/20 + freq_sep 55 còn nguyên',
    ve.smooth_method === 'cbdl' && ve.cbdl_fine === 5 && ve.cbdl_mid === 80 && ve.cbdl_coarse === 20 && ve.freq_sep === 55,
    JSON.stringify({ m: ve.smooth_method, f: ve.cbdl_fine, t: ve.cbdl_mid, c: ve.cbdl_coarse, s: ve.freq_sep }));

  await act(async () => { root.unmount(); });
  console.log(`\n${failed === 0 ? '✓' : '✗'} check:retouch:cbdl:app — ${passed}/${passed + failed} phép`);
  if (failed > 0) process.exitCode = 1;
}
