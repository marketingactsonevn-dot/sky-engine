/**
 * GATE `check:lutkeo:lop` (17/09) — ĐƯỜNG LÙI của lớp kéo màu `<LopLutKeo>` (R3, review leader Codex):
 *   · không có WebGL2 ⇒ lớp báo hỏng, canvas KHÔNG lộ, `lutDungDuoc()` = false (scheduler về khung nét)
 *   · có WebGL2 ⇒ làm ấm lúc rảnh báo lành; chỉ sau MỘT LỆNH VẼ THÀNH CÔNG canvas mới lộ
 *   · cặp khối thuộc ảnh nền KHÁC ảnh đang hiện ⇒ không vẽ, không lộ
 *   · công thức thay nền (25/09): hệ số ghép nạp một lần; lệch khổ khung After ⇒ không vẽ, hỏng TẠM
 *   · `webglcontextlost` ⇒ `preventDefault()` (không thế thì không bao giờ có `restored`), ẩn, báo hỏng;
 *     `webglcontextrestored` ⇒ dựng lại, báo lành
 * jsdom không có GPU: GL ở đây là vật GIẢ đếm lệnh — gate canh VÒNG ĐỜI và CỬA HIỂN THỊ, không canh pixel
 * (pixel do `engine/tests/test_lut_keo.py` canh bằng đúng phép tính của shader).
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.requestAnimationFrame = g.window.requestAnimationFrame;

/** URL chứa một chuỗi trong tập này thì `<img>` giả báo LỖI (LOP-6: hỏng tạm rồi lành). */
const anhHong = new Set<string>();
class AnhGia {
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  naturalWidth = 40;
  naturalHeight = 30;
  set src(v: string) { setTimeout(() => ([...anhHong].some((k) => v.includes(k)) ? this.onerror?.() : this.onload?.()), 0); }
}
g.Image = AnhGia;
win.Image = AnhGia as any;

let cheDoGl: 'khong' | 'co' = 'khong';
const dem = { drawArrays: 0, texImage2D: 0, texImage3D: 0, taoCtx: 0 };
let glMat = false;
/** Canvas mà lệnh vẽ GẦN NHẤT rơi vào — context thật mang `.canvas`; context của một canvas đã tháo vẫn vẽ «được». */
let veTrenCanvas: unknown = null;
const taoGlGia = (canvasCuaNo: unknown): any => new Proxy({}, {
  get(_t, ten: string) {
    if (ten === 'canvas') return canvasCuaNo;
    if (ten === 'isContextLost') return () => glMat;
    if (ten === 'getError') return () => 0;
    if (ten === 'getProgramParameter') return () => true;
    if (ten === 'getExtension') return () => null;
    if (ten === 'drawArrays') return () => { dem.drawArrays += 1; veTrenCanvas = canvasCuaNo; };
    if (ten === 'texImage2D') return () => { dem.texImage2D += 1; };
    if (ten === 'texImage3D') return () => { dem.texImage3D += 1; };
    if (ten === 'NO_ERROR') return 0;
    if (/^[A-Z0-9_]+$/.test(ten)) return 1;
    if (/^(create|getUniformLocation)/.test(ten)) return () => ({});
    return () => undefined;
  },
});
win.HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement, kieu: string) {
  if (kieu !== 'webgl2' || cheDoGl === 'khong') return null;
  dem.taoCtx += 1;
  return taoGlGia(this);
} as any;

g.fetch = (url: any) => {
  if (!String(url).includes('/preview-lut')) return Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
  return Promise.resolve({
    ok: true, status: 200, statusText: 'OK',
    headers: { get: (h: string) => (String(h).toLowerCase() === 'x-retouch-meta' ? JSON.stringify({ n: 33, ms: 1 }) : null) },
    arrayBuffer: async () => new ArrayBuffer(33 * 33 * 33 * 3),
  });
};
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); } else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
}
const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs = 2000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < hanMs) { if (dk()) return true; await ngu(10); }
  return dk();
}

async function main(): Promise<void> {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { setBaseUrl } = await import('../../src/lib/api');
  const lk = await import('../../src/lib/lutKeo');
  const { LopLutKeo } = await import('../../src/components/LopLutKeo');
  setBaseUrl('http://127.0.0.1:9');

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const A = 'blob:lop/after-1';
  const B = 'blob:lop/before-1';
  const canvas = () => host.querySelector('canvas') as HTMLCanvasElement | null;
  const xin = (nenAfterUrl = A) => lk.xinLutKeo({ photoId: 'p', nenAfterUrl, nenBeforeUrl: B, heSo: 1, cu: { color: { exposure: 0.4 } }, moi: { color: { exposure: 0.9 } }, khiHong: () => {} });
  let root = createRoot(host);
  const mount = async () => { await act(async () => { root.render(React.createElement(LopLutKeo, { afterUrl: A, clipLeft: 0 })); }); };

  console.log('LOP-1 · KHÔNG có WebGL2: lớp báo hỏng, canvas không lộ, scheduler được báo lùi');
  await mount();
  check('canvas mount ẨN (chưa vẽ gì thì không có gì để lộ)', canvas()?.style.visibility === 'hidden');
  await act(async () => { xin(); await cho(() => lk.lyDoLopHong() !== null); });
  check('không tạo được context ⇒ `lyDoLopHong` nói rõ lý do', lk.lyDoLopHong() === 'khong-co-webgl2', String(lk.lyDoLopHong()));
  check('…`lutDungDuoc()` = false ⇒ scheduler đi đường khung nét', lk.lutDungDuoc() === false);
  check('…canvas vẫn ẨN, sổ LUT rỗng (ảnh `after` thật ở dưới là thứ người dùng thấy)', canvas()?.style.visibility === 'hidden' && lk.docLutKeo() === null);
  await act(async () => { root.unmount(); });

  console.log('LOP-2 · CÓ WebGL2: làm ấm báo lành; vẽ THÀNH CÔNG rồi mới lộ');
  cheDoGl = 'co';
  root = createRoot(host);
  await mount();
  // Báo LÀNH (tạo context, đồng bộ) và NẠP ảnh (sau `onload`, bất đồng bộ) là HAI sự kiện: chờ cả hai, có hạn.
  await act(async () => { await cho(() => lk.lutDungDuoc() && dem.texImage2D > 0, 1500); });
  check('làm ấm lúc rảnh (400 ms) tạo được context ⇒ báo LÀNH, đường LUT mở lại', lk.lutDungDuoc() === true && dem.taoCtx === 1, `taoCtx=${dem.taoCtx}`);
  check('…và đã nạp sẵn ảnh After lên GPU (ảnh «trước màu» chỉ biết khi có bản ghi LUT)', dem.texImage2D === 1, `texImage2D=${dem.texImage2D}`);
  check('…nhưng canvas vẫn ẨN khi chưa có khối nào', canvas()?.style.visibility === 'hidden' && dem.drawArrays === 0);
  await act(async () => { xin(); await cho(() => dem.drawArrays > 0); await ngu(20); });
  check('khối về ⇒ nạp ảnh «trước màu» + HAI khối 3D + MỘT lệnh vẽ ⇒ canvas LỘ', dem.texImage2D === 2 && dem.texImage3D === 2 && dem.drawArrays === 1 && canvas()?.style.visibility === 'visible',
    JSON.stringify({ ...dem, vis: canvas()?.style.visibility }));

  console.log('LOP-3 · cặp khối của ảnh nền KHÁC ảnh đang hiện: không vẽ, không lộ');
  const veTruoc = dem.drawArrays;
  await act(async () => { lk.xoaLutKeo(); await ngu(10); });
  check('xoá LUT ⇒ canvas ẩn lại', canvas()?.style.visibility === 'hidden');
  await act(async () => { xin('blob:lop/after-CU'); await cho(() => lk.docLutKeo() !== null); await ngu(40); });
  check('khối tính cho After CŨ ⇒ KHÔNG vẽ, canvas vẫn ẩn', dem.drawArrays === veTruoc && canvas()?.style.visibility === 'hidden', `vẽ thêm ${dem.drawArrays - veTruoc}`);

  console.log('LOP-4 · mất / có lại context');
  await act(async () => { lk.xoaLutKeo(); xin(); await cho(() => canvas()?.style.visibility === 'visible'); });
  const mat = new win.Event('webglcontextlost', { cancelable: true });
  glMat = true;
  await act(async () => { canvas()!.dispatchEvent(mat); await ngu(10); });
  check('`webglcontextlost` bị preventDefault (không thế thì trình duyệt KHÔNG BAO GIỜ khôi phục)', mat.defaultPrevented === true);
  check('…canvas ẩn NGAY, báo hỏng `mat-context`, sổ LUT rỗng, đường LUT đóng',
    canvas()?.style.visibility === 'hidden' && lk.lyDoLopHong() === 'mat-context' && lk.docLutKeo() === null && lk.lutDungDuoc() === false);
  glMat = false;
  await act(async () => { canvas()!.dispatchEvent(new win.Event('webglcontextrestored')); await ngu(10); });
  check('`webglcontextrestored` ⇒ dựng lại context, báo LÀNH', lk.lutDungDuoc() === true && dem.taoCtx === 2, `taoCtx=${dem.taoCtx}`);
  await act(async () => { xin(); await cho(() => canvas()?.style.visibility === 'visible'); });
  check('…và khối kế vẽ được trên tài nguyên MỚI (ảnh + khối nạp lại)', canvas()?.style.visibility === 'visible' && dem.texImage2D >= 4, JSON.stringify(dem));

  console.log('LOP-5 · After về null rồi có lại (sang ảnh chỉ có Before, Blank Canvas…): MỘT canvas, vẽ rơi đúng canvas đang mount');
  const nutTruoc = canvas();
  const A2 = 'blob:lop/after-2';
  await act(async () => { lk.xoaLutKeo(); root.render(React.createElement(LopLutKeo, { afterUrl: null, clipLeft: 0 })); await ngu(10); });
  check('After = null ⇒ canvas VẪN mount (ẩn) — không tháo thẻ khi instance + context còn sống', canvas() === nutTruoc && canvas()?.style.visibility === 'hidden');
  await act(async () => { root.render(React.createElement(LopLutKeo, { afterUrl: A2, clipLeft: 0 })); await ngu(10); });
  const ctxTruoc5 = dem.taoCtx;
  await act(async () => { xin(A2); await cho(() => canvas()?.style.visibility === 'visible'); });
  check('After mới về ⇒ khối kế vẽ lên ĐÚNG canvas đang mount, không tạo context thứ hai, canvas lộ',
    veTrenCanvas === canvas() && canvas() === nutTruoc && dem.taoCtx === ctxTruoc5 && canvas()?.style.visibility === 'visible',
    JSON.stringify({ dungCanvas: veTrenCanvas === canvas(), cungNut: canvas() === nutTruoc, taoThem: dem.taoCtx - ctxTruoc5, vis: canvas()?.style.visibility }));

  console.log('LOP-6 · ảnh nền KHÔNG nạp được: hỏng TẠM — báo lùi ngay, tự mở lại, lần sau nạp lại chứ không phát lại cú hỏng');
  const BH = 'blob:lop/before-HONG';
  anhHong.add('before-HONG');
  let goiKhiHong = 0;
  const xinHong = () => lk.xinLutKeo({ photoId: 'p', nenAfterUrl: A2, nenBeforeUrl: BH, heSo: 1, cu: { color: { exposure: 0.4 } }, moi: { color: { exposure: 1.1 } }, khiHong: () => { goiKhiHong += 1; } });
  await act(async () => { lk.xoaLutKeo(); await ngu(10); xinHong(); await cho(() => goiKhiHong > 0, 1500); await ngu(20); });
  check('ảnh «trước màu» lỗi ⇒ canvas ẩn, `khiHong` được gọi (scheduler bắn khung nét), đường LUT TẠM đóng',
    goiKhiHong === 1 && canvas()?.style.visibility === 'hidden' && lk.lutDungDuoc() === false, `khiHong=${goiKhiHong} vis=${canvas()?.style.visibility} dungDuoc=${lk.lutDungDuoc()}`);
  check('…nhưng KHÔNG khoá vĩnh viễn: `lyDoLopHong()` vẫn null (chỉ đang nghỉ)', lk.lyDoLopHong() === null, String(lk.lyDoLopHong()));
  anhHong.clear();
  const thatTruoc = performance.now;
  const t0 = performance.now();
  (performance as any).now = () => t0 + 10_000; // tua qua quãng nghỉ
  check('…hết quãng nghỉ ⇒ `lutDungDuoc()` tự về true', lk.lutDungDuoc() === true);
  await act(async () => { xinHong(); await cho(() => canvas()?.style.visibility === 'visible', 1500); });
  (performance as any).now = thatTruoc;
  check('…và CÙNG URL ấy nay nạp lại được ⇒ vẽ, canvas lộ (promise lỗi không bị nhớ lại)', canvas()?.style.visibility === 'visible', `vis=${canvas()?.style.visibility}`);

  console.log('LOP-7 · công thức THAY NỀN (25/09): hệ số ghép lên GPU một lần, lệch khổ khung ⇒ không vẽ, hỏng TẠM');
  {
    const ghep = { w: 40, h: 30, data: new Uint8Array(40 * 30).fill(128) };
    const xinGhep = (alpha: typeof ghep, khiHong = () => {}) => lk.xinLutKeo({ photoId: 'p', nenAfterUrl: A2, nenBeforeUrl: B, heSo: 1, alpha, cu: { color: { exposure: 0.4 } }, moi: { color: { exposure: 0.95 } }, khiHong });
    await act(async () => { lk.xoaLutKeo(); await ngu(10); });
    const tex0 = dem.texImage2D; const ve0 = dem.drawArrays;
    await act(async () => { xinGhep(ghep); await cho(() => dem.drawArrays > ve0 && canvas()?.style.visibility === 'visible', 1500); await ngu(20); });
    check('hệ số ghép ĐÚNG khổ After (40×30) ⇒ nạp MỘT texture hệ số + vẽ ⇒ canvas lộ',
      dem.texImage2D - tex0 >= 1 && dem.drawArrays > ve0 && canvas()?.style.visibility === 'visible', JSON.stringify({ tex: dem.texImage2D - tex0, ve: dem.drawArrays - ve0 }));
    const tex1 = dem.texImage2D;
    await act(async () => { lk.xinLutKeo({ photoId: 'p', nenAfterUrl: A2, nenBeforeUrl: B, heSo: 1, alpha: ghep, cu: { color: { exposure: 0.4 } }, moi: { color: { exposure: 1.0 } }, khiHong: () => {} }); await ngu(60); });
    check('…bước kéo kế CÙNG hệ số ⇒ không nạp lại texture hệ số (chỉ khối mới)', dem.texImage2D === tex1, `nạp thêm ${dem.texImage2D - tex1}`);
    let hong = 0;
    const ve1 = dem.drawArrays;
    await act(async () => { xinGhep({ w: 4, h: 3, data: new Uint8Array(12) }, () => { hong += 1; }); await cho(() => hong > 0, 1500); await ngu(20); });
    check('hệ số LỆCH khổ khung (4×3 ≠ 40×30) ⇒ KHÔNG vẽ, canvas ẩn, `khiHong` gọi, đường LUT nghỉ TẠM (không khoá)',
      dem.drawArrays === ve1 && canvas()?.style.visibility === 'hidden' && hong === 1 && lk.lutDungDuoc() === false && lk.lyDoLopHong() === null,
      JSON.stringify({ ve: dem.drawArrays - ve1, vis: canvas()?.style.visibility, hong, dung: lk.lutDungDuoc(), lyDo: lk.lyDoLopHong() }));
    const that = performance.now; const t7 = performance.now();
    (performance as any).now = () => t7 + 10_000;
    check('…hết quãng nghỉ ⇒ đường LUT tự mở lại', lk.lutDungDuoc() === true);
    (performance as any).now = that;
  }

  await act(async () => { root.unmount(); });
  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:lutkeo:lop ĐỎ — ${failed} ca hỏng`);
}
await main();
