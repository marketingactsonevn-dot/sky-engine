/**
 * GATE «LÀM NÉT KHỬ NHOÈ (RL) + NGƯỠNG + KHỐNG CHẾ QUẦNG» PHÍA APP — `npm run check:retouch:sharpen:rld:app`
 * (HM-RT-20).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-sharpen-rld.ts
 *
 * Nửa engine (trùng bit bản trước, MTF50 phục hồi, trùng skimage, chia ô, xem = xuất, Session/xuất) là
 * `engine/tests/test_sharpen_rld.py` qua `check:retouch:sharpen:rld`. Nửa này canh LỜI HỨA của giao diện và HỢP
 * ĐỒNG DÂY, trên `ColorPanel` THẬT (tab Màu), nhóm «Làm nét» mở sẵn:
 *
 *   LR-1  engine KHÔNG khai `sharpenRld` ⇒ nhóm có đúng bốn hàng cũ (giấu, không mờ)
 *   LR-2  ĐỐI CHỨNG CHÉO: có cờ khác (`nrWavelet`, `lamNetXuat`, `healVan`) mà thiếu `sharpenRld` ⇒ vẫn giấu
 *   LR-3  có cờ ⇒ «Cách làm nét» đứng ĐẦU nhóm, bốn thanh cũ giữ thứ tự, «Ngưỡng» + «Khống chế quầng» cuối; hai
 *         đoạn «Chuẩn · Khử nhoè», «Chuẩn» lõm khi params mặc định; KHÔNG có dòng «soi 1:1»; quầng SỐNG
 *   LR-4  bấm «Khử nhoè» ⇒ ghi `sharpen.method = 'rld'`; dòng «soi ở 1:1» mọc ngay dưới hàng chọn; thanh «Khống
 *         chế quầng» MỜ; lời rê chuột của Bán kính / Chi tiết đổi sang nghĩa giải chập
 *   LR-5  kéo «Ngưỡng» ⇒ ghi `sharpen.threshold`; về «Chuẩn» rồi kéo «Khống chế quầng» ⇒ ghi `sharpen.halo`
 *   LR-6  nút Đặt lại nhóm trả BA trường mới về mặc định (một nguồn mặc định: bảng hàng)
 *   LR-7  dây: TEMPLATE mang `method: 'usm'` + `threshold: 0` + `halo: 0`; preset cũ thiếu ba khoá ⇒ điền mặc định
 *         ⇒ công thức rỗng VẪN là identity; `toPlainParams` gửi ba khoá ngay sau `masking`
 *   LR-8  hai cờ cùng bật (`nrWavelet` + `sharpenRld`) ⇒ hai biến thể ghép được: Khử nhiễu sáu hàng, Làm nét bảy
 *
 * CAN GO RED: on the code before HM-RT-20 there is no flag/row/field ⇒ LR-3…LR-8 red.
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
  const t = (s: string, v?: Record<string, string>) => translate('vi', s, v);
  const { ColorPanel } = await import('../../src/components/panels/ColorPanel');
  const T = await import('../../src/lib/types');
  setLang('vi');

  console.log('\n══ GATE LÀM NÉT KHỬ NHOÈ + NGƯỠNG + QUẦNG (app) — check:retouch:sharpen:rld:app ══');

  let params: Record<string, unknown> = {};
  const ctx = {
    get: (p: string) => params[p],
    set: (p: string, v: unknown) => { params[p] = v; },
    openGroups: { sharpen: true, 'noise.reduce': true },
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
  const nhom = (id = 'sharpen') => host.querySelector(`#group-body-${id.replace('.', '\\.')}`) as HTMLElement | null;
  /* Nhãn các hàng theo thứ tự DOM: slider = `aria-label` của `<input type=range>`; hàng chọn = chữ trên dải đoạn;
     dòng trạng thái «soi 1:1» = thuộc tính `data-lam-net-soi`. */
  const nhanHang = (id = 'sharpen'): string[] => {
    const body = nhom(id);
    if (!body) return [];
    return Array.from(body.children).map((row) => {
      if ((row as HTMLElement).dataset?.lamNetSoi || row.querySelector('[data-lam-net-soi]')) return '«soi 1:1»';
      const r = row.querySelector('input[type="range"]') as HTMLInputElement | null;
      if (r) return r.getAttribute('aria-label') ?? '?';
      const span = row.querySelector('span.truncate');
      return span?.textContent ?? '?';
    });
  };
  const CU = [t('Amount'), t('Radius'), t('Detail'), t('Masking')];
  const CACH = t('Sharpen Method');
  const doan = (): HTMLButtonElement[] => {
    const hang = Array.from(nhom()?.children ?? []).find((row) => row.querySelector('span.truncate')?.textContent === CACH);
    return Array.from(hang?.querySelectorAll('button[aria-pressed]') ?? []) as HTMLButtonElement[];
  };
  const thanh = (nhan: string) => nhom()?.querySelector(`input[type="range"][aria-label="${nhan}"]`) as HTMLInputElement | null;
  const titleCua = (nhan: string): string => {
    const hang = Array.from(nhom()?.children ?? []).find((row) => row.querySelector(`input[type="range"][aria-label="${nhan}"]`));
    return (hang?.querySelector('span.truncate') as HTMLElement | null)?.title ?? '';
  };
  const keo = async (r: HTMLInputElement | null, v: string) => {
    if (!r) return;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(r, v);
      r.dispatchEvent(new win.Event('input', { bubbles: true }));
      r.dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true, key: 'ArrowRight' }));
    });
  };

  console.log('LR-1 · vắng cờ ⇒ giấu');
  features = [];
  await dungLai();
  check('nhóm «Làm nét» mở và dựng được', !!nhom(), nhanHang().join(' · '));
  check('đúng BỐN hàng cũ', JSON.stringify(nhanHang()) === JSON.stringify(CU), nhanHang().join(' · '));

  console.log('LR-2 · đối chứng chéo');
  features = [T.NR_WAVELET_FEATURE, 'lamNetXuat', 'healVan'];
  await dungLai();
  check('có cờ khác mà thiếu sharpenRld ⇒ vẫn bốn hàng', JSON.stringify(nhanHang()) === JSON.stringify(CU),
    nhanHang().join(' · '));

  console.log('LR-3 · có cờ ⇒ ba hàng mới');
  features = [T.SHARPEN_RLD_FEATURE];
  await dungLai();
  const moi = [CACH, ...CU, t('Threshold'), t('Halo Control')];
  check('«Cách làm nét» đầu nhóm, bốn thanh cũ giữ thứ tự, Ngưỡng + Khống chế quầng cuối',
    JSON.stringify(nhanHang()) === JSON.stringify(moi), nhanHang().join(' · '));
  check('hai đoạn «Chuẩn · Khử nhoè»', doan().map((b) => b.textContent).join('|') === 'Chuẩn|Khử nhoè',
    doan().map((b) => b.textContent).join('|'));
  check('params mặc định ⇒ «Chuẩn» lõm', doan()[0]?.getAttribute('aria-pressed') === 'true');
  check('chưa có dòng «soi 1:1»', !host.querySelector('[data-lam-net-soi]'));
  check('«Khống chế quầng» sống ở cách Chuẩn', !!thanh(t('Halo Control')) && !thanh(t('Halo Control'))!.disabled);
  const titleBk = titleCua(t('Radius'));

  console.log('LR-4 · bấm «Khử nhoè»');
  if (doan()[1]) await act(async () => { doan()[1].click(); });
  check('ghi sharpen.method = rld', params['sharpen.method'] === 'rld', String(params['sharpen.method']));
  await render();
  check('…«Khử nhoè» lõm xuống', doan()[1]?.getAttribute('aria-pressed') === 'true');
  const sau = nhanHang();
  check('dòng «soi ở 1:1» mọc ngay dưới hàng chọn', sau[0] === CACH && sau[1] === '«soi 1:1»' && sau.length === 8,
    sau.join(' · '));
  const dong = host.querySelector('[data-lam-net-soi]')?.textContent ?? '';
  check('dòng nói thật: điểm ảnh gốc + nút 1:1', dong.includes('1:1') && dong.includes('ảnh gốc'), dong);
  check('«Khống chế quầng» MỜ khi Khử nhoè', !!thanh(t('Halo Control'))?.disabled);
  check('Bán kính đổi lời rê chuột sang «vết nhoè ống kính»', titleCua(t('Radius')) !== titleBk
    && titleCua(t('Radius')).includes('ống kính'), titleCua(t('Radius')));
  check('Chi tiết đổi lời rê chuột sang «số lượt»', titleCua(t('Detail')).includes('lượt'), titleCua(t('Detail')));

  console.log('LR-5 · kéo hai thanh mới');
  await keo(thanh(t('Threshold')), '35');
  check('kéo Ngưỡng tới 35 ⇒ ghi sharpen.threshold = 35', Number(params['sharpen.threshold']) === 35,
    String(params['sharpen.threshold']));
  params['sharpen.method'] = 'usm';
  await render();
  await keo(thanh(t('Halo Control')), '85');
  check('về Chuẩn, kéo Khống chế quầng tới 85 ⇒ ghi sharpen.halo = 85', Number(params['sharpen.halo']) === 85,
    String(params['sharpen.halo']));

  console.log('LR-6 · Đặt lại nhóm');
  params['sharpen.method'] = 'rld';
  await render();
  const datLai = host.querySelector(`button[aria-label="${t('Reset {title}', { title: t('Sharpening') })}"]`) as HTMLButtonElement | null;
  check('nhóm có nút Đặt lại', !!datLai, t('Reset {title}', { title: t('Sharpening') }));
  if (datLai) await act(async () => { datLai.click(); });
  check('Đặt lại ⇒ method usm, threshold 0, halo 0',
    params['sharpen.method'] === 'usm' && Number(params['sharpen.threshold']) === 0 && Number(params['sharpen.halo']) === 0,
    JSON.stringify({ m: params['sharpen.method'], t: params['sharpen.threshold'], h: params['sharpen.halo'] }));

  console.log('LR-7 · dây');
  const d = T.defaultParams();
  check('TEMPLATE: method usm + threshold 0 + halo 0',
    d.sharpen.method === 'usm' && d.sharpen.threshold === 0 && d.sharpen.halo === 0, JSON.stringify(d.sharpen));
  const cu = T.mergeParams({ sharpen: { amount: 40, radius: 1.2 } } as any);
  check('preset cũ thiếu ba khoá ⇒ điền mặc định', cu.sharpen.method === 'usm' && cu.sharpen.threshold === 0
    && cu.sharpen.halo === 0);
  check('công thức rỗng lưu từ bản cũ (không có ba khoá) VẪN là identity',
    T.isIdentityParams(T.mergeParams({ sharpen: { amount: 0, radius: 1, detail: 25, masking: 0 } } as any)));
  const plain = T.toPlainParams(T.mergeParams({ sharpen: { method: 'rld', threshold: 20, halo: 60 } } as any))
    .sharpen as Record<string, unknown>;
  check('toPlainParams gửi ba khoá mới', plain.method === 'rld' && plain.threshold === 20 && plain.halo === 60,
    JSON.stringify(plain));
  const khoa = Object.keys(plain);
  check('thứ tự khoá: ba khoá mới ngay sau masking', khoa.join(',') === 'amount,radius,detail,masking,method,threshold,halo',
    khoa.join(','));

  console.log('LR-8 · hai cờ cùng bật');
  params = {};
  features = [T.NR_WAVELET_FEATURE, T.SHARPEN_RLD_FEATURE];
  await dungLai();
  check('Khử nhiễu sáu hàng (HM-RT-22) + Làm nét bảy hàng', nhanHang('noise.reduce').length === 6
    && nhanHang().length === 7, `${nhanHang('noise.reduce').length} · ${nhanHang().length}`);

  await act(async () => { root.unmount(); });
  console.log(`\n${failed === 0 && passed > 0 ? 'ĐẠT' : 'HỎNG'} ${passed}/${passed + failed} phép`);
  if (failed > 0 || passed === 0) process.exitCode = 1;
}
