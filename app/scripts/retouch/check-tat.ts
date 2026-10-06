/**
 * GATE «KÉO TRỰC TIẾP TRÊN ẢNH» (TAT) — phần APP của HM-RT-09. Phần engine (trọng số dải = hệ số
 * thật của `hsl()`, 8/8 ô tâm dải, giá trị trước đường cong = số của pipeline, route) là
 * `engine/tests/test_tat.py`; cả hai đi chung lệnh `npm run check:retouch:tat`.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-tat.ts
 *
 *   TAT-01  MỘT CỔNG CỌ — TAT là «cọ của tab Màu» trong `coCuaTab`; khoá chéo hai chiều với ống hút / cọ tô /
 *           Liquify; đổi tab (`nhaCoNgoaiStore`) nhả nó; hai nút HSL ↔ Curves là MỘT công cụ.
 *   TAT-02  VIEWER THẬT + PHÉP CHIẾU — rê trên khung ĐÃ CẮT + LẬT ⇒ điểm gửi đi là điểm ảnh GỐC tính TAY
 *           (không bằng `veDiem`); rời ảnh ⇒ `re(null)`; nhấn giữ ⌘ ⇒ phím chụp đúng; kéo ⇒ độ dời px từ
 *           điểm nhấn; nhả ⇒ `nha` ĐÚNG một lần.
 *   TAT-03  NHỊP RÊ — 20 cú rê dồn ⇒ ≤ 1 request bay, cú kế mang điểm MỚI NHẤT; body chỉ mang bốn nhóm màu +
 *           phiên bản (không nét cọ); kết quả về muộn sau khi rời ảnh không vẽ lại chấm.
 *   TAT-04  HSL — nhấn ⇒ khoá dải của engine (panel nhảy tới dải ấy) ⇒ kéo lên 40 px = +20 Saturation;
 *           ⌘ ⇒ Hue, ⌥ ⇒ Luminance; nhả ⇒ MỘT bước undo, ⌘Z về 0. Ô trung tính / nhấn không kéo ⇒ không ghi,
 *           không bước undo. Nhả TRƯỚC khi mẫu về ⇒ vẫn đúng một bước.
 *   TAT-05  CURVES — tông chưa có điểm ⇒ chèn ĐÚNG trên nét rồi dời; tông gần điểm có sẵn (±0,02) ⇒ dời điểm
 *           ấy, không chèn; kênh R đọc `truocCurve.kenh[0]`. Một bước undo. Kênh RGB đọc `truocCurve.x` khi engine
 *           trả (HM-RT-04 — chế độ «luminance» đọc độ sáng), vắng thì trung bình.
 *   TAT-06  PANEL — nút mờ khi engine không khai `tatPick` / khi mở canvas; bấm ⇒ cầm + thanh hiện dải dưới
 *           con trỏ; `CurveEditor` vẽ chấm ĐÚNG TRÊN NÉT (so với Bézier của chính `<path>` đang vẽ) tại x
 *           của kênh đang hiện; nhả công cụ ⇒ chấm biến mất.
 */
import { moMoiTruong } from '../cut/dom-that';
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
g.localStorage = g.window.localStorage;

/* ── ENGINE GIẢ — `/tat/pick` trả theo HÀNG ĐỢI, phép thử tự quyết lúc nào xong. */
type Hua = { body: any; xong: (kq: any) => void };
const hangDoi: Hua[] = [];
const daGui: any[] = [];
g.fetch = async (url: string, init?: any) => {
  const u = String(url);
  let body: any = {};
  if (u.includes('/tat/pick')) {
    const guiDi = JSON.parse(init?.body ?? '{}');
    daGui.push(guiDi);
    body = await new Promise((xong) => hangDoi.push({ body: guiDi, xong }));
  } else if (u.includes('/health')) {
    body = { ok: true, features: ['tatPick'] };
  }
  return {
    ok: true, status: 200, statusText: 'OK', headers: { get: () => 'application/json' },
    json: async () => body, text: async () => JSON.stringify(body),
    blob: async () => ({ size: 0, type: '' }), arrayBuffer: async () => new ArrayBuffer(0),
    body: null, url: u,
  };
};
g.window.fetch = g.fetch;

const HOP = { left: 100, top: 50 };
const W = 800;
const H = 600;
win.Element.prototype.getBoundingClientRect = function (this: any) {
  const st = this.style;
  const left = HOP.left + (Number.parseFloat(st?.left || '0') || 0);
  const top = HOP.top + (Number.parseFloat(st?.top || '0') || 0);
  const width = Number.parseFloat(st?.width || '') || W;
  const height = Number.parseFloat(st?.height || '') || H;
  return { left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) };
};
for (const ten of ['clientWidth', 'clientHeight'] as const) {
  Object.defineProperty(win.Element.prototype, ten, {
    configurable: true,
    get(): number { return ten === 'clientWidth' ? W : H; },
  });
}
win.PointerEvent.prototype.getCoalescedEvents = function (this: any) { return [this]; };

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};
const cho = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const gan = (a: number, b: number, e = 2e-4) => Math.abs(a - b) < e;

const MAU = (over: any = {}) => ({
  ok: true, truocCurve: { rgb: [0.4, 0.5, 0.6], kenh: [0.3, 0.5, 0.7] }, truocHsl: [0.4, 0.5, 0.6],
  trongSo: [0, 0.8, 0.2, 0, 0, 0, 0, 0], dai: 'orange', lab: [50, 10, 20], nguon: 'phien', soPixel: 29, ms: 0.4, ...over,
});

export async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { coCuaTab, nhaCoNgoaiStore } = await import('../../src/store/nhaCo');
  const { useToolStore } = await import('../../src/store/useToolStore');
  const { useStore } = await import('../../src/store/useStore');
  const tat = await import('../../src/store/tat');
  const { chieuNet } = await import('../../src/lib/khungNet');
  const { Viewer } = await import('../../src/components/Viewer');
  const { TatBar, TatButton } = await import('../../src/components/panels/TatNut');
  const { CurveEditor, giaTriCong, toCurvePoints } = await import('../../src/components/panels/CurveEditor');
  const { datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');

  console.log('\n══ GATE KÉO TRỰC TIẾP TRÊN ẢNH (TAT) — HM-RT-09 (app) ══');
  const T = () => useToolStore.getState();
  const S = () => useStore.getState();

  /* ── TAT-01 · một cổng cọ ─────────────────────────────────────────────────────────────────── */
  const co = (tatOn: boolean) => ({ heal: false, liquify: false, maskGroup: null, bgSpotPick: false, tat: tatOn });
  check('TAT-01a TAT là cọ của tab Màu, KHÔNG của tab khác',
    coCuaTab('color', co(true)) && !coCuaTab('portrait', co(true)) && !coCuaTab('reshape', co(true)) && !coCuaTab('color', co(false)));
  await act(async () => { T().setWbPick(true); T().setMaskGroup('sharpen'); T().setTat('hsl'); });
  const k1 = T().tat === 'hsl' && !T().wbPick && T().maskGroup === null;
  await act(async () => { T().setWbPick(true); });
  const k2 = T().tat === null && T().wbPick;
  await act(async () => { T().setTat('curve'); T().setLiquifyOn(true); });
  const k3 = T().tat === null && T().liquifyOn;
  await act(async () => { T().setLiquifyOn(false); T().setTat('curve'); T().setMaskGroup('sharpen'); });
  const k4 = T().tat === null;
  await act(async () => { T().setMaskGroup(null); T().setTat('hsl'); T().setTat('curve'); });
  const k5 = T().tat === 'curve';
  const nha = nhaCoNgoaiStore();
  check('TAT-01b khoá chéo hai chiều (ống hút · cọ tô · Liquify), HSL ↔ Curves là một công cụ, đổi tab nhả',
    k1 && k2 && k3 && k4 && k5 && nha && T().tat === null, JSON.stringify({ k1, k2, k3, k4, k5, nha }));

  /* ── TAT-02 · Viewer thật + phép chiếu ────────────────────────────────────────────────────── */
  datLaiKhoaKhungXem();
  const KHO = { w: 800, h: 600 };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const nhatKy: any[] = [];
  const tay = {
    re: (p: any) => nhatKy.push(['re', p]),
    nhan: (p: any, phim: any) => nhatKy.push(['nhan', p, phim]),
    keo: (dx: number, dy: number) => nhatKy.push(['keo', dx, dy]),
    nha: () => nhatKy.push(['nha']),
  };
  const ve = async (chieu: any, active = true) => {
    await act(async () => {
      root.render(React.createElement(Viewer, {
        canvas: { w: 800, h: 600, background: { type: 'white' } }, chieu, tatActive: active, onTat: tay,
      } as any));
    });
    return win.document.querySelector('svg[data-tat]') as any;
  };
  const su = (el: Element, type: string, x: number, y: number, them: any = {}) => el.dispatchEvent(new win.PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0,
    buttons: type === 'pointerup' || type === 'pointermove' && !them.giu ? 0 : 1, clientX: HOP.left + x, clientY: HOP.top + y, ...them,
  }));
  let svg = await ve(chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], flip_h: true }, KHO));
  nhatKy.length = 0;
  await act(async () => { su(svg, 'pointermove', 400, 300); });
  await act(async () => { await cho(5); });
  const re1 = [...nhatKy].reverse().find((e) => e[0] === 're');
  /* Hộp cắt {0.2 0.1 0.5 0.4} trên khung 800×600 + lật ngang: giữa khung đang hiện ⇒ (0.54875, 0.3) ảnh gốc —
     cùng phép tính TAY của `check-wb-pick.ts` WB-02a. */
  check('TAT-02a rê giữa khung cắt + lật ⇒ điểm ảnh GỐC (0.54875, 0.3)',
    !!re1?.[1] && gan(re1[1].x, 0.54875) && gan(re1[1].y, 0.3), JSON.stringify(re1));
  await act(async () => { svg.dispatchEvent(new win.PointerEvent('pointerout', { bubbles: true, pointerId: 1, relatedTarget: win.document.body })); });
  await act(async () => { await cho(5); });
  check('TAT-02b rời ảnh ⇒ re(null)', nhatKy[nhatKy.length - 1]?.[0] === 're' && nhatKy[nhatKy.length - 1][1] === null);
  svg = await ve(null);
  nhatKy.length = 0;
  await act(async () => { su(svg, 'pointerdown', 200, 150, { metaKey: true }); });
  await act(async () => { su(win.document.body, 'pointermove', 205, 120, { giu: true, buttons: 1 }); });
  await act(async () => { su(win.document.body, 'pointermove', 210, 90, { giu: true, buttons: 1 }); });
  await act(async () => { su(win.document.body, 'pointerup', 210, 90); });
  const nhan = nhatKy.find((e) => e[0] === 'nhan');
  const keo = nhatKy.filter((e) => e[0] === 'keo');
  check('TAT-02c nhấn (không cắt) ⇒ điểm (0.25, 0.25) + phím ⌘ = Hue chụp lúc nhấn',
    !!nhan && gan(nhan[1].x, 0.25) && gan(nhan[1].y, 0.25) && nhan[2].hue === true && nhan[2].lum === false, JSON.stringify(nhan));
  check('TAT-02d kéo ⇒ độ dời px từ điểm nhấn (cuối: dx 10, dy −60); nhả ⇒ nha ĐÚNG một lần',
    keo.length === 2 && keo[1][1] === 10 && keo[1][2] === -60 && nhatKy.filter((e) => e[0] === 'nha').length === 1,
    JSON.stringify(keo));
  svg = await ve(null, false);
  check('TAT-02e không cầm ⇒ không có lớp bắt chuột', svg === null);
  await act(async () => { root.unmount(); });

  /* ── dựng ảnh cho TAT-03…05 ────────────────────────────────────────────────────────────── */
  await act(async () => {
    S().removeAllPhotos();
    S().addPhotos(['/tat/1.jpg', '/tat/2.jpg']);
    S().selectPhoto('/tat/1.jpg');
  });
  await act(async () => { S().setParam('local.strokes' as any, [{ group: 'sharpen', points: [[0.1, 0.1]], radius: 0.05 }] as any, 'commit'); });
  const tra = (kq: any) => { const h = hangDoi.shift(); h?.xong(kq); return h?.body; };
  /* Request đi qua vài bước async trước khi chạm `fetch` giả — đợi nó VÀO hàng rồi mới trả. */
  const traKhiCo = async (kq: any) => {
    for (let i = 0; i < 200 && !hangDoi.length; i += 1) await cho(1);
    const b = tra(kq);
    await cho(0);
    return b;
  };

  /* ── TAT-03 · nhịp rê ─────────────────────────────────────────────────────────────────── */
  tat.datLaiTat();
  hangDoi.length = 0;
  daGui.length = 0;
  await act(async () => { T().setTat('curve'); });
  for (let i = 0; i < 20; i += 1) tat.tatRe({ x: 0.1 + i * 0.01, y: 0.5 });
  await cho(tat.TAT_NHIP_MS + 20);
  for (let i = 0; i < 10; i += 1) tat.tatRe({ x: 0.6 + i * 0.01, y: 0.4 });
  await cho(tat.TAT_NHIP_MS + 20);
  const bay1 = daGui.length;
  const body1 = daGui[0];
  const khoaBody = body1 ? Object.keys(body1.params).sort().join(',') : '';
  check('TAT-03a 20 cú rê dồn ⇒ 1 request; request đang bay thì cú rê sau KHÔNG bắn thêm',
    bay1 === 1 && gan(body1.x, 0.29) && body1.y === 0.5 && body1.r === tat.TAT_R, `${bay1} lượt · x=${body1?.x}`);
  check('TAT-03a2 body khai khổ nét đang xin (`previewNonce`) — engine tìm đúng phiên để mượn memo',
    body1?.maxSize === S().previewNonce && S().previewNonce > 0, `${body1?.maxSize} / ${S().previewNonce}`);
  check('TAT-03b body chỉ mang bốn nhóm màu + phiên bản (không nét cọ), đúng path',
    khoaBody === 'calibration,color,curve,levels,pipeline_version' && body1.path === '/tat/1.jpg', khoaBody);
  await act(async () => { tra(MAU()); await cho(0); });
  await cho(tat.TAT_NHIP_MS + 20);
  const body2 = daGui[1];
  check('TAT-03c mẫu về ⇒ ghi vào store; cú kế đi SAU đó, mang điểm MỚI NHẤT (0.69, 0.4)',
    T().tatMau?.kq?.ok === true && daGui.length === 2 && gan(body2?.x, 0.69) && body2?.y === 0.4, JSON.stringify(body2 && { x: body2.x, y: body2.y }));
  tat.tatRe(null);
  await act(async () => { tra(MAU({ dai: 'blue' })); await cho(0); });
  check('TAT-03d rời ảnh ⇒ chấm tắt; kết quả về muộn KHÔNG vẽ lại', T().tatMau === null, JSON.stringify(T().tatMau));

  /* ── TAT-04 · HSL ─────────────────────────────────────────────────────────────────────── */
  tat.datLaiTat();
  hangDoi.length = 0;
  await act(async () => { T().setTat('hsl'); T().setHslDai('blue'); });
  const hsl = () => S().photos[S().photoId as string].params.hsl;
  const n0 = S().history.length;
  const i0 = S().historyIndex;
  tat.tatNhan({ x: 0.3, y: 0.3 }, { hue: false, lum: false });
  await act(async () => { await traKhiCo(MAU()); });
  tat.tatKeo(3, -20);
  tat.tatKeo(5, -40);
  const giua = hsl().orange.saturation;
  await act(async () => { tat.tatNha(); await cho(0); });
  const buoc = S().history[S().historyIndex];
  check('TAT-04a nhấn ⇒ khoá dải của engine (panel nhảy tới Orange); kéo lên 40 px ⇒ Saturation +20',
    T().hslDai === 'orange' && giua === 20 && hsl().orange.saturation === 20, JSON.stringify({ dai: T().hslDai, giua }));
  check('TAT-04b nhả ⇒ MỘT bước undo (nhãn = đường dẫn trường)',
    S().history.length === n0 + 1 && S().historyIndex === i0 + 1 && buoc?.label === 'hsl.orange.saturation', `${n0}→${S().history.length} · ${buoc?.label}`);
  await act(async () => { S().undo(); });
  check('TAT-04c ⌘Z ⇒ về 0', hsl().orange.saturation === 0);
  await act(async () => { S().redo(); });
  for (const [phim, truong, dy, muon] of [[{ hue: true, lum: false }, 'hue', 30, -15], [{ hue: false, lum: true }, 'luminance', -300, 100]] as const) {
    tat.tatNhan({ x: 0.3, y: 0.3 }, phim);
    await act(async () => { await traKhiCo(MAU({ dai: 'aqua' })); });
    tat.tatKeo(0, dy);
    await act(async () => { tat.tatNha(); await cho(0); });
    check(`TAT-04d phím ${phim.hue ? '⌘' : '⌥'} ⇒ ${truong} (kéo ${dy} px ⇒ ${muon}, kẹp ±100)`,
      (hsl().aqua as any)[truong] === muon, String((hsl().aqua as any)[truong]));
  }
  const n1 = S().history.length;
  tat.tatNhan({ x: 0.3, y: 0.3 }, { hue: false, lum: false });
  await act(async () => { await traKhiCo(MAU({ dai: null, trongSo: [0, 0, 0, 0, 0, 0, 0, 0] })); });
  tat.tatKeo(0, -50);
  await act(async () => { tat.tatNha(); await cho(0); });
  tat.tatNhan({ x: 0.3, y: 0.3 }, { hue: false, lum: false });
  await act(async () => { await traKhiCo(MAU()); });
  await act(async () => { tat.tatNha(); await cho(0); });
  check('TAT-04e ô trung tính + kéo ⇒ không ghi; nhấn mà không kéo ⇒ không ghi — 0 bước undo',
    S().history.length === n1 && hsl().orange.saturation === 20, `${n1}→${S().history.length}`);
  tat.tatNhan({ x: 0.3, y: 0.3 }, { hue: false, lum: false });
  tat.tatKeo(0, -10);
  await act(async () => { tat.tatNha(); await cho(0); });
  const truocVe = S().history.length;
  await act(async () => { await traKhiCo(MAU({ dai: 'yellow' })); });
  check('TAT-04f nhả TRƯỚC khi mẫu về ⇒ mẫu về vẫn chốt ĐÚNG một bước (Yellow +5)',
    truocVe === n1 && S().history.length === n1 + 1 && hsl().yellow.saturation === 5, `${truocVe}→${S().history.length} · ${hsl().yellow.saturation}`);

  /* ── TAT-05 · Curves ─────────────────────────────────────────────────────────────────── */
  tat.datLaiTat();
  hangDoi.length = 0;
  await act(async () => { T().setTat('curve'); T().setCurveKenh('rgb'); });
  const cong = (k: string) => (S().photos[S().photoId as string].params.curve as any)[k] as number[];
  const n2 = S().history.length;
  tat.tatNhan({ x: 0.5, y: 0.5 }, { hue: false, lum: false });
  await act(async () => { await traKhiCo(MAU()); });
  tat.tatKeo(0, -0.1 * tat.TAT_CONG_PX);
  await act(async () => { tat.tatNha(); await cho(0); });
  const c1 = cong('rgb');
  check('TAT-05a tông 0,5 (trung bình R/G/B trước đường RGB) ⇒ chèn điểm trên nét, kéo lên 0,1 thang ⇒ y 0,6',
    c1.length === 6 && gan(c1[2], 0.5) && gan(c1[3], 0.6) && S().history.length === n2 + 1, JSON.stringify(c1));
  tat.tatNhan({ x: 0.5, y: 0.5 }, { hue: false, lum: false });
  await act(async () => { await traKhiCo(MAU({ truocCurve: { rgb: [0.5, 0.51, 0.52], kenh: [0.3, 0.5, 0.7] } })); });
  tat.tatKeo(0, 0.1 * tat.TAT_CONG_PX);
  await act(async () => { tat.tatNha(); await cho(0); });
  const c2 = cong('rgb');
  check('TAT-05b tông 0,51 cách điểm có sẵn ≤ 0,02 ⇒ DỜI điểm ấy (không chèn), kéo xuống về y 0,5',
    c2.length === 6 && gan(c2[2], 0.5) && gan(c2[3], 0.5), JSON.stringify(c2));
  await act(async () => { T().setCurveKenh('r'); });
  tat.tatNhan({ x: 0.5, y: 0.5 }, { hue: false, lum: false });
  await act(async () => { await traKhiCo(MAU()); });
  tat.tatKeo(0, -0.05 * tat.TAT_CONG_PX);
  await act(async () => { tat.tatNha(); await cho(0); });
  const cr = cong('r');
  check('TAT-05c kênh R đọc `truocCurve.kenh[0]` = 0,3 ⇒ điểm ở x 0,3 trên đường R, đường RGB không đổi',
    cr.length === 6 && gan(cr[2], 0.3) && gan(cr[3], 0.35) && JSON.stringify(cong('rgb')) === JSON.stringify(c2), JSON.stringify(cr));
  await act(async () => { S().undo(); });
  check('TAT-05d ⌘Z lùi đúng cử chỉ vừa rồi (đường R về chéo)', JSON.stringify(cong('r')) === '[0,0,1,1]', JSON.stringify(cong('r')));
  /* TAT-05e (HM-RT-04): chế độ «luminance» áp đường RGB lên ĐỘ SÁNG — engine trả `truocCurve.x` là điểm đường RGB
     đọc; app dùng đúng số ấy (không tự tính lại), engine cũ không trả ⇒ trung bình (TAT-05a). Kênh R/G/B bỏ qua `x`. */
  const kqX = MAU({ truocCurve: { rgb: [0.2, 0.5, 0.9], kenh: [0.3, 0.5, 0.7], x: 0.4617 } }) as any;
  check('TAT-05e `truocCurve.x` thắng trung bình ở kênh RGB; vắng ⇒ trung bình; kênh G đọc `kenh[1]`',
    gan(tat.xTrenCong(kqX, 'rgb'), 0.4617) && gan(tat.xTrenCong(MAU() as any, 'rgb'), 0.5) && gan(tat.xTrenCong(kqX, 'g'), 0.5),
    `${tat.xTrenCong(kqX, 'rgb')} · ${tat.xTrenCong(MAU() as any, 'rgb')}`);
  await act(async () => { T().setCurveKenh('rgb'); });
  const cRgb0 = JSON.stringify(cong('rgb'));
  tat.tatNhan({ x: 0.5, y: 0.5 }, { hue: false, lum: false });
  await act(async () => { await traKhiCo(kqX); });
  tat.tatKeo(0, -0.05 * tat.TAT_CONG_PX);
  await act(async () => { tat.tatNha(); await cho(0); });
  const cxX = cong('rgb');
  check('TAT-05e2 kéo ở chế độ độ sáng ⇒ chèn điểm tại x = `truocCurve.x` (0,4617), không tại trung bình 0,5333',
    cxX.some((v, i) => i % 2 === 0 && gan(v, 0.4617)) && !cxX.some((v, i) => i % 2 === 0 && gan(v, 0.5333, 1e-3)),
    `${cRgb0} → ${JSON.stringify(cxX)}`);
  await act(async () => { S().undo(); });

  /* ── TAT-06 · panel ──────────────────────────────────────────────────────────────────── */
  await act(async () => { T().setTat(null); });
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  const NHAN = { orange: { label: 'Orange', swatch: 'hsl(30, 80%, 50%)' } };
  const dung = async () => {
    await act(async () => {
      root2.render(React.createElement('div', null,
        React.createElement(TatButton, { nhom: 'hsl' }),
        React.createElement(TatButton, { nhom: 'curve' }),
        React.createElement(TatBar, { nhom: 'hsl', nhanDai: NHAN })));
    });
    return [...host2.querySelectorAll('button[data-tat-nut]')] as HTMLButtonElement[];
  };
  await act(async () => { useStore.setState({ health: { ok: true, features: [] } as any }); });
  let nut = await dung();
  const moCu = nut.every((b) => b.disabled && /older|cũ hơn/.test(b.title));
  await act(async () => { useStore.setState({ health: { ok: true, features: ['tatPick'] } as any }); });
  nut = await dung();
  check('TAT-06a engine không khai `tatPick` ⇒ hai nút MỜ kèm lý do; có cờ ⇒ bấm được', moCu && nut.every((b) => !b.disabled));
  await act(async () => { nut[0].click(); });
  await act(async () => { T().setTatMau({ photoId: S().photoId as string, x: 0.5, y: 0.5, kq: MAU() as any }); });
  const dai = host2.querySelector('[data-tat-dai]');
  check('TAT-06b bấm ⇒ cầm (aria-pressed) + thanh hiện dải dưới con trỏ',
    T().tat === 'hsl' && nut[0].getAttribute('aria-pressed') === 'true' && dai?.getAttribute('data-tat-dai') === 'orange'
      && /Orange|Cam/.test(dai?.textContent ?? ''), dai?.textContent ?? '(không)');
  await act(async () => { nut[1].click(); });
  check('TAT-06c bấm nút Curves ⇒ đổi công cụ (một giá trị `tat`), thanh HSL ẩn',
    T().tat === 'curve' && !host2.querySelector('[data-tat-dai]'));
  await act(async () => { root2.unmount(); });

  /* Chấm trên đường cong — CurveEditor THẬT với prop `diemTat`; so với Bézier của chính `<path>` đang vẽ. */
  const host3 = win.document.createElement('div');
  win.document.body.appendChild(host3);
  const root3 = createRoot(host3);
  const diemCong = [0, 0, 0.3, 0.45, 0.7, 0.8, 1, 1];
  await act(async () => {
    root3.render(React.createElement(CurveEditor, {
      value: diemCong, channel: 'rgb', onChannelChange: () => {}, onChange: () => {},
      diemTat: { x: 0.55, vach: [0.5, 0.55, 0.6] },
    } as any));
  });
  const cham = host3.querySelector('[data-cham-tat] circle') as any;
  const duong = [...host3.querySelectorAll('path')].map((p: any) => p.getAttribute('d') as string).find((d) => d && d.includes(' C ')) ?? '';
  /* Đọc Bézier đoạn chứa x = 0,55·256 từ chuỗi `d` rồi giải t (x tuyến tính theo t) — độc lập với `giaTriCong`. */
  const so = duong.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
  let yPath = Number.NaN;
  const X = 0.55 * 256;
  for (let i = 2; i + 5 < so.length; i += 6) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = [so[i - 2], so[i - 1], so[i], so[i + 1], so[i + 2], so[i + 3], so[i + 4], so[i + 5]];
    if (X >= x0 && X <= x3) {
      const t = (X - x0) / (x3 - x0);
      const u = 1 - t;
      yPath = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
      void x1; void x2;
    }
  }
  const cx = Number(cham?.getAttribute('cx'));
  const cy = Number(cham?.getAttribute('cy'));
  const vach = host3.querySelectorAll('[data-cham-tat] line').length;
  check('TAT-06d chấm nằm ĐÚNG trên nét đang vẽ (so Bézier của `<path>`) tại x = 0,55; ba vạch R/G/B ở kênh RGB',
    gan(cx, X, 1e-6) && Number.isFinite(yPath) && Math.abs(cy - yPath) < 1e-6 && vach === 4,
    `cy ${cy.toFixed(4)} · bézier ${yPath.toFixed(4)} · ${vach} vạch`);
  check('TAT-06e `giaTriCong` qua đúng các điểm điều khiển',
    toCurvePoints(diemCong).every((p) => gan(giaTriCong(toCurvePoints(diemCong), p.x), p.y, 1e-9)));
  await act(async () => {
    root3.render(React.createElement(CurveEditor, {
      value: diemCong, channel: 'rgb', onChannelChange: () => {}, onChange: () => {}, diemTat: null,
    } as any));
  });
  check('TAT-06f không mẫu ⇒ không chấm', host3.querySelector('[data-cham-tat]') === null);
  await act(async () => { root3.unmount(); });

  console.log(`\n  ${passed} đạt · ${failed} hỏng`);
  if (failed) throw new Error(`check:retouch:tat — ${failed} phép hỏng`);
}
