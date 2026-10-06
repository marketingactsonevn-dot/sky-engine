/**
 * GATE «CUỘN DANH SÁCH LUT KHÔNG GIẬT» — `npm run check:lut:cuon` (mũi LUT, 04/09).
 *
 * LỖI ĐẠI CA BÁO trên bản 2.0: «Ở tab LUT, khi đang kéo cuộn xuống xem LUT trong list thì bị
 * bug giật giật.» Đo lại bằng jsdom (04/09) thì «giật» KHÔNG phải một lỗi mà là HAI, cùng một gốc:
 *
 *   GỐC: tính năng «rê chuột 300 ms = xem cả khung» ghi look xem-thử vào `color.lut_path` — ĐÚNG
 *   TRƯỜNG mà ba thứ khác của panel đọc để biết «dòng nào ĐANG CHỌN»: dấu ✓ + nền tô, hiệu ứng
 *   «cuộn dòng đang chọn vào khung», và «nhóm nào đang mở» của «Show all». Nên một cú rê rồi rời
 *   chuột là hai lần «đổi look đang chọn» dưới mắt cả ba thứ ấy:
 *
 *   CU-01  Rê 300 ms lên dòng 27 (đang cuộn tới đó) → rời chuột → trả lại look cũ ở dòng 3 →
 *          hiệu ứng «cuộn dòng đang chọn vào khung» chạy → `scrollTop` NHẢY VỀ dòng 3 (đo:
 *          1150 → 138). Người dùng đang cuộn xuống thì khung tự kéo ngược lên: đó là «giật».
 *   CU-02  Con trỏ nằm yên trên một dòng rồi lăn chuột: WebKit KHÔNG bắn enter/leave trong lúc
 *          cuộn, nên đồng hồ 300 ms của dòng ấy vẫn điểm GIỮA LÚC cuộn → một `/preview` trọn
 *          khung + biểu đồ đọc lại pixel chạy đè lên nhịp cuộn (đo: 1 lần áp LUT trong 1 s cuộn).
 *   CU-04  «Show all»: xem-thử một look ở nhóm B thì nhóm A (đang mở vì chứa look đã chọn) GẬP
 *          LẠI, rời chuột lại MỞ RA — 39 dòng × 44px biến mất rồi hiện lại NGAY TRÊN khung nhìn,
 *          nội dung dưới con trỏ trượt đi cả nghìn pixel (đo: 52 dòng → 13 → 52).
 *
 * CÁCH SỬA (xem `LutPanel.tsx`, khối «XEM-THỬ KHÔNG PHẢI CHỌN»): «đã chọn» tính từ giá trị TRƯỚC
 * cú rê (`hoverBase`), không từ giá trị đang hiện; cờ đang-cuộn (120 ms sau tiếng `scroll` cuối)
 * chặn không cho đồng hồ rê chạy; hàng được `React.memo` với callback ổn định.
 *
 * VÌ SAO GATE NÀY ĐẾM MÀ KHÔNG ĐO MILLISECOND (luật check:muot): số ms trong jsdom trôi theo tải
 * máy. Ở đây chỉ đếm những thứ đếm được — số lần `set()`, giá trị `scrollTop`, số dòng trong DOM.
 * Các quãng chờ (350 ms, 50 ms) là NGƯỠNG LOGIC của tính năng (300 ms rê, 120 ms lắng cuộn), có
 * biên ≥ 50 ms mỗi phía, không phải phép đo hiệu năng.
 *
 * jsdom KHÔNG CÓ LAYOUT — nên gate tự khai một mô hình bố cục đúng con số thật của panel:
 * dòng 44px + khe 2px, khung cao 280px. Mọi phép «khung có nhảy không» đo trên mô hình ấy, và
 * ĐỐI CHỨNG ÂM (bấm chọn một dòng ngoài khung → khung PHẢI cuộn) chứng minh mô hình + hiệu ứng
 * còn sống, để «không nhảy» không phải vì hiệu ứng đã chết.
 *
 * Chạy qua run-vite (lutLibrary cần `__LUT_DEFAULT_ROOT__`):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-lut-cuon.ts
 */
import { bamTrai, moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:lut-cuon';
g.URL.revokeObjectURL = () => {};

/* Engine giả «không có ô mẫu sống» (`/health` không khai `lutThumbs`): gate này đo RÊ + CUỘN,
   không đo đường ô mẫu — đường ấy đã có `check:retouch:lutthumbs` canh trên engine thật. */
g.fetch = async (url: string) => ({
  ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
  json: async () => (String(url).includes('/health') ? { ok: true, features: [] } : {}),
  text: async () => '', blob: async () => ({ size: 0 }), arrayBuffer: async () => new ArrayBuffer(0),
  body: null, url: String(url),
});
g.window.fetch = g.fetch;

/* ── MÔ HÌNH BỐ CỤC — đúng con số thật của panel ─────────────────────────────────────────────
   Dòng look: nút `p-1` (4px) + ô mẫu `size-9` (36px) = 44px; `<ul>` mang `gap-0.5` = 2px ⇒ bước
   dòng 46px. Khung cuộn: `style.height` = 280 (LIST_H_DEFAULT). `offsetTop` của dòng đo theo
   khung (`relative`), như trình duyệt thật. */
const ROW_H = 44;
const PITCH = 46;
const laDong = (el: any) => typeof el.matches === 'function' && el.matches('li[data-lut-id]');
const khungCua = (el: any) => el.closest('.overflow-y-auto');
Object.defineProperty(win.HTMLElement.prototype, 'offsetTop', {
  configurable: true,
  get() {
    if (!laDong(this)) return 0;
    const box = khungCua(this);
    if (!box) return 0;
    return Array.from(box.querySelectorAll('li[data-lut-id]')).indexOf(this) * PITCH;
  },
});
Object.defineProperty(win.HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get() { return laDong(this) ? ROW_H : 0; },
});
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', {
  configurable: true,
  get() {
    const h = Number.parseInt(this.style?.height ?? '', 10);
    return Number.isFinite(h) ? h : 0;
  },
});

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

/** Sổ mọi cú `set()` panel gửi ra — chính là thứ gate đếm. */
interface Ghi { path: string; value: unknown; phase: string }
const ghi: Ghi[] = [];
const tuLuc = (moc: number) => ghi.slice(moc);
const soAp = (tu: number, duong: string) =>
  tuLuc(tu).filter((w) => w.path === 'color.lut_path' && w.phase === 'drag' && w.value === duong).length;
const soDrag = (tu: number) => tuLuc(tu).filter((w) => w.path === 'color.lut_path' && w.phase === 'drag').length;

let commits = 0;
let msRender = 0;

export async function main() {
  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { LutPanel } = await import('../../src/components/panels/LutPanel');
  const { CURATED_LUTS, LUT_GROUPS, LUT_TOTAL, lutFilePath } = await import('../../src/lib/lutLibrary');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string) => translate(getLang(), s);

  const duong = (i: number) => lutFilePath(CURATED_LUTS[i]);
  /* Dòng «đã chọn thật» suốt bài đo — Fuji 400H, nhóm Negative — New. Tra theo ID chứ không gõ vị trí
     (từng là `3`): 24/09 tám look cưới lên đầu bản tuyển là «#3» thành Golden Hour của nhóm khác. */
  const GOC = CURATED_LUTS.indexOf('film-luts/negative_new/fuji_400h');

  /* Host giữ params như App thật: `set` ghi sổ rồi đổi state ⇒ panel vẽ lại với giá trị mới. */
  function Host() {
    const [params, setParams] = React.useState<Record<string, number | string | boolean>>({
      'color.lut_path': duong(GOC), 'color.lut_amount': 50,
    });
    const get = (p: string) => params[p];
    const set = (p: string, v: number | string | boolean, phase: 'drag' | 'commit') => {
      ghi.push({ path: p, value: v, phase });
      setParams((prev) => ({ ...prev, [p]: v }));
    };
    return React.createElement(
      React.Profiler,
      { id: 'lut', onRender: (_id: string, _p: string, d: number) => { commits += 1; msRender += d; } },
      React.createElement(LutPanel, { get, set, disabled: false, src: null, analysis: null }),
    );
  }

  const host = win.document.createElement('div') as HTMLElement;
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(Host)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

  const cho = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  const khung = (): HTMLElement => host.querySelector('.overflow-y-auto') as HTMLElement;
  const dong = (): HTMLElement[] => Array.from(khung().querySelectorAll('li[data-lut-id]'));
  const nut = (i: number) => dong()[i].querySelector('button') as HTMLElement;
  /* React tổng hợp onPointerEnter/Leave từ `pointerover`/`pointerout` (enter/leave không nổi bọt);
     `relatedTarget: null` = con trỏ đến từ / đi ra ngoài cửa sổ — đủ để React bắn đúng handler. */
  const vao = (el: Element) => act(async () => {
    el.dispatchEvent(new win.PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', relatedTarget: null }));
  });
  const ra = (el: Element) => act(async () => {
    el.dispatchEvent(new win.PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: null }));
  });
  const cuonToi = (top: number) => act(async () => {
    khung().scrollTop = top;
    khung().dispatchEvent(new win.Event('scroll'));
  });

  check(`mount: ${CURATED_LUTS.length} dòng bản tuyển, dòng đã chọn = #${GOC} (Fuji 400H)`,
    GOC >= 0 && dong().length === CURATED_LUTS.length && dong()[GOC].querySelector('[aria-pressed="true"]') !== null);

  /* ── CU-01 · rê 300 ms rồi rời: khung KHÔNG được nhảy về dòng đã chọn ─────────────────── */
  console.log('CU-01 · rê xem-thử rồi rời chuột — scrollTop đứng yên');
  await cuonToi(25 * PITCH); // người dùng đã cuộn xuống dòng 25
  await cho(200); // cờ đang-cuộn (120 ms) hết hạn
  const c1 = commits; const ms1 = msRender;
  let moc = ghi.length;
  await vao(nut(27));
  await cho(350);
  check('rê 300 ms trên dòng 27 ⇒ áp look 27 ở pha drag (tính năng còn sống)', soAp(moc, duong(27)) === 1, `${soAp(moc, duong(27))} lần`);
  check(`trong lúc xem-thử: dấu ✓ vẫn ở dòng ĐÃ CHỌN (#${GOC}), không nhảy sang dòng rê`,
    dong()[GOC].querySelector('[aria-pressed="true"]') !== null && dong()[27].querySelector('[aria-pressed="true"]') === null);
  const truocRoi = khung().scrollTop;
  await ra(nut(27));
  await cho(30);
  check(`rời chuột ⇒ trả lại look #${GOC} ở pha drag`, soAp(moc, duong(GOC)) === 1, `${soAp(moc, duong(GOC))} lần`);
  check('scrollTop SAU cú rê-rời = TRƯỚC (không nhảy về dòng đã chọn)', khung().scrollTop === truocRoi && truocRoi === 25 * PITCH,
    `${truocRoi} → ${khung().scrollTop}`);
  console.log(`    (một vòng rê-rời: ${commits - c1} commit React, ${(msRender - ms1).toFixed(1)} ms render tổng — chỉ để tham khảo)`);

  /* Đối chứng âm: BẤM CHỌN một dòng ngoài khung thì khung PHẢI cuộn tới nó — chứng minh mô hình
     bố cục + hiệu ứng «cuộn dòng đang chọn vào khung» còn sống, «không nhảy» ở trên là thật. */
  await cuonToi(25 * PITCH); // cuộn lại xuống dòng 25 (mã cũ đã kéo khung về 138 ở bước trên)
  await cho(200);
  moc = ghi.length;
  await act(async () => { bamTrai(win, nut(5)); });
  await cho(10);
  check('ĐỐI CHỨNG ÂM: bấm chọn dòng 5 (ngoài khung) ⇒ commit + khung cuộn tới nó',
    tuLuc(moc).some((w) => w.phase === 'commit' && w.value === duong(5)) && khung().scrollTop === 5 * PITCH,
    `scrollTop ${khung().scrollTop}`);
  await act(async () => { bamTrai(win, nut(GOC)); });
  await cho(10);

  /* ── CU-02 · đang cuộn, con trỏ nằm yên trên một dòng ⇒ KHÔNG áp LUT ──────────────────── */
  console.log('CU-02 · lăn chuột 1 s với con trỏ nằm trên một dòng — 0 lần áp LUT');
  moc = ghi.length;
  await vao(nut(10));
  for (let i = 1; i <= 20; i += 1) {
    await cuonToi(GOC * PITCH + i * 10);
    await cho(50); // 20 × 50 ms = 1 s cuộn liên tục, mỗi tiếng `scroll` cách nhau < 120 ms
  }
  check('trong 1 s cuộn: 0 lần áp LUT (trước sửa: 1 — đồng hồ 300 ms điểm giữa lúc cuộn)', soDrag(moc) === 0, `${soDrag(moc)} lần`);
  await ra(nut(10));
  await cho(450); // qua cả 120 ms lắng + 300 ms rê: vẫn không được có gì
  check('rời dòng sau cuộn: không có gì để trả lại ⇒ vẫn 0 cú ghi', soDrag(moc) === 0, `${soDrag(moc)} lần`);
  /* Dương tính: dừng cuộn rồi rê yên ≥ 300 ms thì PHẢI xem-thử — cờ đang-cuộn không được giết tính năng. */
  moc = ghi.length;
  await vao(nut(10));
  await cho(450);
  check('cuộn xong, rê yên 300 ms ⇒ áp LUT đúng 1 lần (cờ đang-cuộn không giết tính năng)', soAp(moc, duong(10)) === 1, `${soAp(moc, duong(10))} lần`);
  await ra(nut(10));
  await cho(30);

  /* ── CU-03 · lướt 40 dòng trong 200 ms ⇒ tối đa 1 lần áp LUT ───────────────────────────── */
  console.log('CU-03 · lướt 40 dòng trong 200 ms — tối đa một lần áp LUT');
  moc = ghi.length;
  for (let i = 0; i < 40; i += 1) {
    if (i > 0) await ra(nut(i - 1));
    await vao(nut(i));
    await cho(5);
  }
  await cho(350);
  check('40 lần enter trong 200 ms ⇒ ≤ 1 lần áp LUT', soDrag(moc) <= 1, `${soDrag(moc)} lần`);
  await ra(nut(39));
  await cho(30);

  /* ── CU-04 · «Show all»: xem-thử KHÔNG được gập/mở nhóm ───────────────────────────────── */
  console.log('CU-04 · Show all — xem-thử một look ở nhóm khác không gập nhóm đang mở');
  /* Nút mang TỔNG kho («Show all (319)») — đọc từ `LUT_TOTAL`, không gõ «311» (24/09: kho thêm tám look cưới). */
  const nutShowAll = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(String(LUT_TOTAL))) as HTMLElement;
  await act(async () => { bamTrai(win, nutShowAll); });
  await cho(10);
  const n0 = dong().length;
  const negNew = LUT_GROUPS.find((x) => x.id === 'negative_new')!;
  const negColor = LUT_GROUPS.find((x) => x.id === 'negative_color')!;
  check('Show all: chỉ nhóm chứa look đã chọn (Negative — New) đang mở', n0 === negNew.files.length, `${n0} dòng`);
  const nutNhom = Array.from(host.querySelectorAll('button[aria-expanded="false"]'))
    .find((b) => b.textContent?.includes(t(negColor.title))) as HTMLElement;
  await act(async () => { bamTrai(win, nutNhom); });
  await cho(10);
  const n1 = dong().length;
  check('bung «Negative — Color» ⇒ 39 + 13 dòng', n1 === negNew.files.length + negColor.files.length, `${n1} dòng`);
  const dongMau = dong().find((li) => li.dataset.lutId?.startsWith(`${negColor.dir}/`))!;
  moc = ghi.length;
  await vao(dongMau.querySelector('button')!);
  await cho(350);
  const n2 = dong().length;
  check('rê 300 ms lên look nhóm Color ⇒ áp LUT 1 lần', soDrag(moc) === 1, `${soDrag(moc)} lần`);
  check('trong lúc xem-thử: nhóm Negative — New KHÔNG gập (số dòng giữ nguyên)', n2 === n1, `${n1} → ${n2} dòng`);
  await ra(dongMau.querySelector('button')!);
  await cho(30);
  check('rời chuột: số dòng vẫn giữ nguyên', dong().length === n1, `${dong().length} dòng`);
  /* Đối chứng âm: BẤM CHỌN thật một look nhóm Color thì nhóm New (mở tự động vì chứa look cũ) gập
     — hành vi cũ, cố ý giữ: chứng minh bộ đếm dòng BẮT ĐƯỢC một cú gập khi nó xảy ra thật. */
  await act(async () => { bamTrai(win, dongMau.querySelector('button')!); });
  await cho(10);
  check('ĐỐI CHỨNG ÂM: bấm chọn thật look nhóm Color ⇒ nhóm New gập, bộ đếm thấy 39 dòng biến mất',
    dong().length === negColor.files.length, `${n1} → ${dong().length} dòng`);

  await act(async () => { root.unmount(); });
  console.log(`\n${failed === 0 ? '✓' : '✗'} gate cuộn LUT: ${passed} đạt, ${failed} hỏng`);
  if (failed > 0) process.exitCode = 1;
}
