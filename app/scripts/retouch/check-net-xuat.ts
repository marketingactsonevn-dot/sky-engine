/**
 * GATE «LÀM NÉT ĐẦU RA» PHÍA APP — `npm run check:retouch:xuat:net:app` (HM-RT-03).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-net-xuat.ts
 *
 * Nửa engine (pixel, IDENTITY, đối chứng MTF50) là `engine/tests/test_net_xuat.py` qua
 * `check:retouch:xuat:net`. Nửa này canh LỜI HỨA của giao diện và HỢP ĐỒNG DÂY:
 *
 *   NX-1  vắng cờ engine 'lamNetXuat' ⇒ hộp Xuất KHÔNG có hàng «Làm nét đầu ra» (không hứa suông)
 *   NX-2  có cờ ⇒ hàng mọc, đoạn đang chọn đúng mức, dòng trạng thái nói «chỉ khi xuất khổ nhỏ»
 *   NX-3  «Chất lượng gốc» ⇒ dòng trạng thái nói bước này KHÔNG chạy (không thu nhỏ)
 *   NX-4  bật phóng to AI ⇒ dòng trạng thái nói bước này bị BỎ QUA
 *   NX-5  bấm Xuất với mức In ⇒ `POST /jobs` mang `settings.lamNetXuat: 'in'`
 *   NX-6  mức Tắt ⇒ payload KHÔNG có khoá (trùng TỪNG BYTE bản trước HM-RT-03)
 *   NX-7  prefs nhớ Web mà engine KHÔNG có cờ ⇒ payload không có khoá (đừng gửi cái bị bỏ qua)
 *   NX-8  đường ⌘E (`startExport`) có cờ ⇒ gửi đúng mức
 *   NX-9  đường ⌘E vắng cờ ⇒ bỏ khoá + MỘT toast nói thẳng
 *   NX-10 đường ⌘E mức Tắt ⇒ không khoá
 *   NX-11 `sanitizeExportPrefs`: bản ghi cũ/lạ ⇒ Tắt; mức hợp lệ đi qua
 *   NX-12 `locKhuonXuat`: kênh cũ/lạ ⇒ không khoá (= Tắt); năm kênh dựng sẵn + kênh mới đều Tắt
 *
 * ĐỎ ĐƯỢC (đối chứng, chạy thật 24/09 trên bản `git archive HEAD` trước HM-RT-03): **13/23 đỏ** —
 * NX-2…5, NX-8, NX-9, NX-11, kênh «web» (không hàng, không khoá, không trí nhớ). 10 phép còn lại
 * xanh ở CẢ HAI phía, đúng chủ ý: chúng là phép IDENTITY/mặc định (vắng cờ, mức Tắt, kênh cũ, bộ
 * dựng sẵn) — thứ mã cũ vốn đã đúng và mã mới không được làm sai. 0 phép chạy ⇒ đỏ.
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
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:netxuat';
g.URL.revokeObjectURL = () => {};

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

/* ── ENGINE GIẢ — `coCo` bật/tắt cờ 'lamNetXuat'; mọi `POST /jobs` được chép lại THÂN ─────── */
let coCo = true;
const thanPost: Array<Record<string, any>> = [];
let idKe = 0;
const traLoi = (data: unknown) => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: () => 'application/json' },
  json: async () => data,
  text: async () => JSON.stringify(data),
  arrayBuffer: async () => new ArrayBuffer(0),
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  body: null,
  url: 'http://engine',
});
g.fetch = async (url: string, init?: RequestInit) => {
  const u = String(url);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (u.includes('/health')) {
    return traLoi({
      ok: true, version: '4.0.0', missing: [],
      features: ['tiff16', 'outName', 'exifOut', 'canvas', 'collage', 'jpegChroma', 'kenhXuat', 'upscale',
        ...(coCo ? ['lamNetXuat'] : [])],
    });
  }
  if (u.includes('/upscale')) return traLoi({ sanSang: true, tyLe: [2, 4], kho: '', thieu: [] });
  if (u.includes('/render-size')) return traLoi({ width: 1200, height: 800 });
  if (u.includes('/jobs') && method === 'POST') {
    try { thanPost.push(JSON.parse(String(init?.body ?? '{}'))); } catch { thanPost.push({}); }
    idKe += 1;
    return traLoi({ id: `job-${idKe}`, state: 'queued', done: 0, total: 1, error: null, outputs: [] });
  }
  if (u.includes('/events')) return traLoi(null);
  if (u.includes('/jobs/') && method === 'DELETE') return traLoi({ cancelled: true });
  if (u.includes('/jobs/')) {
    const id = u.split('/jobs/')[1]!.split(/[?/]/)[0]!;
    return traLoi({ id, state: 'done', done: 1, total: 1, error: null, outputs: [] });
  }
  return traLoi({});
};
g.window.fetch = g.fetch;

const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const settingsCuoi = (): Record<string, any> => (thanPost[thanPost.length - 1]?.settings ?? {}) as Record<string, any>;

export async function main(): Promise<void> {
  console.log('\n═══ LÀM NÉT ĐẦU RA — HỘP XUẤT · ĐƯỜNG ⌘E · TRÍ NHỚ (HM-RT-03)\n');

  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { ExportDialog } = await import('../../src/components/ExportDialog');
  const { useStore } = await import('../../src/store/useStore');
  const { sanitizeExportPrefs, DEFAULT_EXPORT_PREFS } = await import('../../src/lib/exportPrefs');
  const { locKhuonXuat, khoMacDinh, kenhMoi } = await import('../../src/lib/khuonXuat');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string): string => translate(getLang(), s);

  const anh = { id: 'p1', path: '/tmp/netxuat/a.jpg', name: 'a.jpg', mp: 44.76 } as never;
  const goc = (host: HTMLElement): HTMLElement =>
    (win.document.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null) ?? host;
  const nutTheoChu = (host: HTMLElement, chu: string): HTMLButtonElement | undefined =>
    [...goc(host).querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === chu);

  /** Mở hộp với một bộ settings, chờ lượt dò cờ + `/upscale` lúc mở xong. */
  const moHop = async (settings: Record<string, unknown>): Promise<{ host: HTMLElement; root: any }> => {
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(ExportDialog, {
        open: true,
        onClose: () => {},
        photos: [anh],
        settings: { format: 'jpg', quality: 95, suffix: '_retouched', size: 'medium', ...settings },
        onSettingsChange: () => {},
      } as never));
    });
    await act(async () => { await nghi(40); });
    return { host, root };
  };
  const dongHop = async (h: { host: HTMLElement; root: any }): Promise<void> => {
    await act(async () => { h.root.unmount(); });
    h.host.remove();
  };
  const coHang = (host: HTMLElement): boolean =>
    [...goc(host).querySelectorAll('label, span')].some((l) => (l.textContent ?? '').trim() === t('Output sharpening'));
  const dongTrangThai = (host: HTMLElement): string[] =>
    [...goc(host).querySelectorAll('p')].map((p) => (p.textContent ?? '').trim());
  const bamXuat = async (host: HTMLElement): Promise<void> => {
    const nut = nutTheoChu(host, t('Export 1 photo'));
    if (!nut) throw new Error('không thấy nút «Export 1 photo»');
    await act(async () => { nut.click(); });
    await act(async () => { await nghi(80); });
  };

  // ── NX-1 ─────────────────────────────────────────────────────────────────────────────────
  console.log('─── NX-1. Vắng cờ engine ⇒ không có hàng');
  {
    coCo = false;
    const h = await moHop({ lamNetXuat: 'web' });
    check('không có hàng «Output sharpening» khi engine không khai cờ', !coHang(h.host));
    await dongHop(h);
  }

  // ── NX-2 · NX-3 · NX-4 ───────────────────────────────────────────────────────────────────
  console.log('─── NX-2…4. Có cờ ⇒ hàng mọc, dòng trạng thái nói đúng ca');
  {
    coCo = true;
    const h = await moHop({ lamNetXuat: 'web' });
    check('hàng «Output sharpening» có mặt', coHang(h.host));
    const web = nutTheoChu(h.host, t('Web'));
    check('đoạn «Web» đang chọn', web?.getAttribute('aria-pressed') === 'true', String(web?.getAttribute('aria-pressed')));
    check('dòng trạng thái: chỉ khi xuất khổ nhỏ, khung xem không có',
      dongTrangThai(h.host).includes(t('Export only, when scaled down — not on the preview')));
    await dongHop(h);

    const full = await moHop({ lamNetXuat: 'web', size: 'full' });
    check('Chất lượng gốc ⇒ nói KHÔNG làm nét (không thu nhỏ)',
      dongTrangThai(full.host).includes(t('Full quality is not scaled down — no output sharpening')));
    await dongHop(full);

    const phong = await moHop({ lamNetXuat: 'in', upscale: 2 });
    check('Phóng to AI ⇒ nói BỎ QUA',
      dongTrangThai(phong.host).includes(t('Skipped: AI upscaling rebuilds detail itself')));
    await dongHop(phong);

    const tat = await moHop({});
    check('Tắt ⇒ không có dòng trạng thái nào của bước này',
      !dongTrangThai(tat.host).some((x) => x === t('Export only, when scaled down — not on the preview')));
    await dongHop(tat);
  }

  // ── NX-5 · NX-6 · NX-7 — payload hộp thoại ───────────────────────────────────────────────
  console.log('─── NX-5…7. Payload `POST /jobs` của hộp thoại');
  {
    coCo = true;
    let h = await moHop({ lamNetXuat: 'in' });
    thanPost.length = 0;
    await bamXuat(h.host);
    check('mức In ⇒ settings.lamNetXuat = "in"', settingsCuoi().lamNetXuat === 'in', JSON.stringify(settingsCuoi().lamNetXuat));
    await dongHop(h);

    h = await moHop({ lamNetXuat: 'tat' });
    thanPost.length = 0;
    await bamXuat(h.host);
    check('mức Tắt ⇒ KHÔNG có khoá lamNetXuat', thanPost.length === 1 && !('lamNetXuat' in settingsCuoi()),
      `post=${thanPost.length} khoá=${Object.keys(settingsCuoi()).join(',')}`);
    await dongHop(h);

    coCo = false;
    h = await moHop({ lamNetXuat: 'web' });
    thanPost.length = 0;
    await bamXuat(h.host);
    check('vắng cờ mà prefs nhớ Web ⇒ KHÔNG gửi khoá', thanPost.length === 1 && !('lamNetXuat' in settingsCuoi()),
      `post=${thanPost.length}`);
    await dongHop(h);
    coCo = true;
  }

  // ── NX-8 · NX-9 · NX-10 — đường ⌘E ──────────────────────────────────────────────────────
  console.log('─── NX-8…10. Đường ⌘E (`startExport`)');
  {
    const ANH = '/tmp/netxuat/B.JPG';
    if (!useStore.getState().photos[ANH]) useStore.getState().addPhotos([ANH]);
    const chay = async (muc: 'tat' | 'web' | 'in'): Promise<void> => {
      useStore.setState({ job: null, toasts: [] } as never);
      useStore.setState({ exportSettings: { ...useStore.getState().exportSettings, lamNetXuat: muc } as never });
      thanPost.length = 0;
      await useStore.getState().startExport([ANH]);
      await nghi(40);
      await useStore.getState().cancelExport().catch(() => {});
    };
    coCo = true;
    await chay('web');
    check('⌘E có cờ ⇒ settings.lamNetXuat = "web"', settingsCuoi().lamNetXuat === 'web', JSON.stringify(settingsCuoi().lamNetXuat));
    coCo = false;
    await chay('in');
    const toasts = (useStore.getState() as any).toasts as Array<{ text: string; tone: string }>;
    check('⌘E vắng cờ ⇒ không gửi khoá', thanPost.length === 1 && !('lamNetXuat' in settingsCuoi()));
    check('⌘E vắng cờ ⇒ một toast nói thẳng',
      toasts.some((x) => x.tone === 'warn' && x.text === translate(getLang(), 'This engine build cannot sharpen for output — the batch is exported without output sharpening.')),
      toasts.map((x) => x.text).join(' | '));
    coCo = true;
    await chay('tat');
    check('⌘E mức Tắt ⇒ không có khoá', thanPost.length === 1 && !('lamNetXuat' in settingsCuoi()));
  }

  // ── NX-11 · NX-12 — trí nhớ ─────────────────────────────────────────────────────────────
  console.log('─── NX-11…12. Trí nhớ: prefs + kho khuôn');
  {
    check('prefs mặc định Tắt', DEFAULT_EXPORT_PREFS.lamNetXuat === 'tat');
    check('prefs bản ghi cũ (thiếu trường) ⇒ Tắt', sanitizeExportPrefs({ format: 'jpg' }).lamNetXuat === 'tat');
    check('prefs giá trị lạ ⇒ Tắt', ['WEB', 'sharp', 3, null].every((v) => sanitizeExportPrefs({ lamNetXuat: v }).lamNetXuat === 'tat'));
    check('prefs «in» đi qua', sanitizeExportPrefs({ lamNetXuat: 'in' }).lamNetXuat === 'in');
    const kho = locKhuonXuat({ kenh: [{ id: 'c1' }, { id: 'c2', lamNetXuat: 'web' }, { id: 'c3', lamNetXuat: 'xx' }, { id: 'c4', lamNetXuat: 'tat' }] });
    const tim = (id: string) => kho.kenh.find((k) => k.id === id);
    check('kênh cũ ⇒ không khoá (= Tắt)', !!tim('c1') && !('lamNetXuat' in tim('c1')!));
    check('kênh «web» đi qua', tim('c2')?.lamNetXuat === 'web');
    check('kênh lạ / «tat» ⇒ bỏ khoá', !('lamNetXuat' in tim('c3')!) && !('lamNetXuat' in tim('c4')!));
    check('năm kênh dựng sẵn đều Tắt (luật Boss B.27)', khoMacDinh().kenh.every((k) => (k.lamNetXuat ?? 'tat') === 'tat'));
    check('kênh MỚI mặc định Tắt', (kenhMoi('Mới').lamNetXuat ?? 'tat') === 'tat');
  }

  console.log('='.repeat(72));
  if (passed + failed === 0) {
    console.log('✗ không chạy phép thử nào — chính gate này đã hỏng');
    process.exitCode = 1;
    return;
  }
  console.log(failed === 0 ? `✓ làm nét đầu ra (app): ${passed} phép thử` : `✗ ${failed}/${passed + failed} phép thử ĐỎ`);
  process.exitCode = failed === 0 ? 0 : 1;
}
