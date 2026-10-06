/**
 * GATE «ỐNG HÚT CÂN BẰNG TRẮNG» — phần APP của HM-RT-01. Phần engine (một công thức
 * gain, trùng bit, vòng kín, không đoán, route) là `engine/tests/test_wb_pick.py`; cả hai đi chung
 * lệnh `npm run check:retouch:wbpick`.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-wb-pick.ts
 *
 *   WB-01  MỘT CỔNG CỌ — ống hút là «cọ của tab Màu» trong `coCuaTab` (để phép cắt không chiếu
 *          ngược được thì khung xem mượn ảnh gốc y như cọ), KHÔNG của tab khác; khoá chéo với cọ tô
 *          và Liquify; đổi tab (`nhaCoNgoaiStore`) nhả nó.
 *   WB-02  VIEWER THẬT + PHÉP CHIẾU — bấm trên khung ĐÃ CẮT + LẬT ⇒ điểm gửi đi là điểm ảnh GỐC tính
 *          bằng tay từ hộp cắt (không bằng chính `veDiem`); đối chứng: điểm thô chưa chiếu lệch xa.
 *          Vòng ô trên màn đúng cỡ (bán kính × kR). Chấm lúc NHẢ tay, không lúc bấm xuống.
 *   WB-03  STORE — engine trả nghiệm ⇒ Nhiệt/Sắc vào hai thanh, MỘT bước undo tên «wb picker»,
 *          không trường nào khác đổi, body gửi đúng path/x/y/r, ống hút tự nhả; ⌘Z lùi đúng bước ấy.
 *   WB-04  «Không đo được» (`ok:false`) ⇒ không ghi, không bước undo, vẫn cầm ống hút, có lời nhắn.
 *   WB-05  Hai cú bấm dồn dập ⇒ chỉ câu trả lời của cú SAU được ghi. Đổi ảnh giữa chừng ⇒ không ghi.
 *   WB-06  PANEL — nút mờ khi engine không khai `wbPick` / khi mở canvas; bấm ⇒ cầm, thanh ba cỡ ô
 *          hiện; cảnh báo `mau-dam` thành `Callout` ở lại sau khi nhả, X thì tắt.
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

/* ── ENGINE GIẢ ─────────────────────────────────────────────────────────────────────────────
   `/wb/pick` trả theo HÀNG ĐỢI mà từng phép thử nạp: mỗi mục là một lời hứa do phép thử tự
   quyết lúc nào xong — đủ để dựng ca «cú bấm trước về SAU cú bấm sau» (WB-05). */
type Hua = { body: any; xong: (kq: any) => void };
const hangDoi: Hua[] = [];
const daGui: any[] = [];
g.fetch = async (url: string, init?: any) => {
  const u = String(url);
  let body: any = {};
  if (u.includes('/wb/pick')) {
    const guiDi = JSON.parse(init?.body ?? '{}');
    daGui.push(guiDi);
    body = await new Promise((xong) => hangDoi.push({ body: guiDi, xong }));
  } else if (u.includes('/health')) {
    body = { ok: true, features: ['wbPick'] };
  }
  return {
    ok: true, status: 200, statusText: 'OK', headers: { get: () => 'application/json' },
    json: async () => body, text: async () => JSON.stringify(body),
    blob: async () => ({ size: 0, type: '' }), arrayBuffer: async () => new ArrayBuffer(0),
    body: null, url: u,
  };
};
g.window.fetch = g.fetch;

/* ── HÌNH HỌC GIẢ (khuôn `check-cove.ts`) — hộp client đọc theo `style` mà `Viewer` bơm vào lớp
   phủ; tờ giấy 800 × 600. */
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

export async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { coCuaTab, nhaCoNgoaiStore } = await import('../../src/store/nhaCo');
  const { useToolStore, WB_PICK_RADIUS } = await import('../../src/store/useToolStore');
  const { useStore } = await import('../../src/store/useStore');
  const { chamOngHut } = await import('../../src/store/ongHutWb');
  const { chieuNet } = await import('../../src/lib/khungNet');
  const { Viewer } = await import('../../src/components/Viewer');
  const { OngHutWbBar, OngHutWbButton, loiOngHut } = await import('../../src/components/panels/OngHutWb');
  const { datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');

  console.log('\n══ GATE ỐNG HÚT CÂN BẰNG TRẮNG — HM-RT-01 (app) ══');
  const T = () => useToolStore.getState();

  /* ── WB-01 · một cổng cọ ─────────────────────────────────────────────────────────────────── */
  const co = (wbPick: boolean, maskGroup: string | null = null) =>
    ({ heal: false, liquify: false, maskGroup, bgSpotPick: false, wbPick });
  check('WB-01a ống hút là cọ của tab Màu, KHÔNG của tab khác',
    coCuaTab('color', co(true)) && !coCuaTab('portrait', co(true)) && !coCuaTab('bg', co(true))
      && !coCuaTab('color', co(false)) && coCuaTab('color', co(false, 'sharpen')));
  await act(async () => { T().setMaskGroup('sharpen'); T().setWbPick(true); });
  const khoa1 = T().wbPick && T().maskGroup === null;
  await act(async () => { T().setMaskGroup('sharpen'); });
  const khoa2 = !T().wbPick && T().maskGroup === 'sharpen';
  await act(async () => { T().setWbPick(true); T().setLiquifyOn(true); });
  const khoa3 = !T().wbPick && T().liquifyOn;
  await act(async () => { T().setLiquifyOn(false); T().setWbPick(true); });
  const nha = nhaCoNgoaiStore();
  check('WB-01b khoá chéo: cầm ống hút nhả cọ tô; cầm cọ tô / Liquify nhả ống hút; đổi tab nhả ống hút',
    khoa1 && khoa2 && khoa3 && nha && !T().wbPick, JSON.stringify({ khoa1, khoa2, khoa3, nha }));

  /* ── WB-02 · Viewer thật + phép chiếu ──────────────────────────────────────────────────── */
  datLaiKhoaKhungXem();
  const KHO = { w: 800, h: 600 };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  let nhan: { x: number; y: number } | null = null;
  const ve = async (chieu: any, active = true) => {
    await act(async () => {
      root.render(React.createElement(Viewer, {
        canvas: { w: 800, h: 600, background: { type: 'white' } },
        chieu,
        wbPickActive: active,
        wbPickRadius: 0.005,
        onWbPick: (p: { x: number; y: number }) => { nhan = p; },
      } as any));
    });
    return win.document.querySelector('svg[data-ong-hut-wb]') as any;
  };
  const su = (el: Element, type: string, x: number, y: number) => el.dispatchEvent(new win.PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0,
    buttons: type === 'pointerup' ? 0 : 1, clientX: HOP.left + x, clientY: HOP.top + y,
  }));
  const bam = async (svg: Element, x: number, y: number, x2 = x) => {
    nhan = null;
    await act(async () => { su(svg, 'pointerdown', x, y); });
    const truocKhiNha = nhan;
    await act(async () => { su(win.document.body, 'pointermove', x2, y); });
    await act(async () => { su(win.document.body, 'pointerup', x2, y); });
    return truocKhiNha;
  };
  /* Hộp cắt {0.2 0.1 0.5 0.4} trên khung 800×600 ⇒ khung ra 400×240, gốc (160, 60) ở hệ ĐÃ LẬT.
     Giữa khung đang hiện (0.5, 0.5) = (200, 120) khung ra ⇒ (360, 180) khung đã lật ⇒ bỏ lật
     x = 799 − 360 = 439 ⇒ ảnh gốc (439/800, 180/600) = (0.54875, 0.3). Tính TAY — không gọi `veDiem`. */
  let svg = await ve(chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], flip_h: true }, KHO));
  const truocNha = svg ? await bam(svg, 400, 300) : 'khong-co-lop';
  const p1 = nhan as { x: number; y: number } | null;
  check('WB-02a cắt + lật: bấm giữa khung ⇒ điểm ảnh GỐC (0.54875, 0.3)',
    !!p1 && Math.abs(p1.x - 0.54875) < 2e-4 && Math.abs(p1.y - 0.3) < 2e-4,
    JSON.stringify(p1));
  check('WB-02b đối chứng: điểm THÔ (0.5, 0.5) lệch điểm đúng > 0.2 — bỏ phép chiếu là chấm sai chỗ',
    !!p1 && Math.hypot(p1.x - 0.5, p1.y - 0.5) > 0.2);
  check('WB-02c chấm lúc NHẢ tay (bấm xuống chưa gửi gì)', truocNha === null, String(truocNha));
  const rVong = svg ? Math.max(0, ...[...svg.querySelectorAll('circle')].map((c: any) => Number(c.getAttribute('r')) || 0)) : 0;
  svg = await ve(chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], flip_h: true }, KHO));
  await act(async () => { su(svg, 'pointermove', 400, 300); });
  const rVong2 = Math.max(0, ...[...svg.querySelectorAll('circle')].map((c: any) => Number(c.getAttribute('r')) || 0));
  /* kR = 800 / 400 = 2 ⇒ bán kính màn = 0.005 × 2 × 800 = 8 px (+0,75 của viền tối). */
  check('WB-02d vòng ô trên màn đúng cỡ: 0,005 × kR 2 × 800 = 8 px', Math.abs(rVong2 - 8.75) < 0.01,
    `r lớn nhất ${rVong2} (lúc bấm: ${rVong})`);
  svg = await ve(null);
  await bam(svg, 200, 150, 240);
  const p2 = nhan as { x: number; y: number } | null;
  check('WB-02e không cắt: chấm ở chỗ NHẢ (kéo 200→240 px) = (0.3, 0.25)',
    !!p2 && Math.abs(p2.x - 0.3) < 2e-4 && Math.abs(p2.y - 0.25) < 2e-4, JSON.stringify(p2));
  svg = await ve(null, false);
  check('WB-02f không cầm ⇒ không có lớp bắt chuột', svg === null);
  await act(async () => { root.unmount(); });

  /* ── WB-03 · store ────────────────────────────────────────────────────────────────────── */
  await act(async () => {
    useStore.getState().removeAllPhotos();
    useStore.getState().addPhotos(['/wb/1.jpg', '/wb/2.jpg']);
    useStore.getState().selectPhoto('/wb/1.jpg');
  });
  const S = () => useStore.getState();
  const mau = () => S().photos[S().photoId as string].params.color;
  await act(async () => { S().setParam('color.exposure', 0.5, 'commit'); });
  await cho();
  const soBuoc0 = S().history.length;
  const idx0 = S().historyIndex;
  await act(async () => { T().setWbPick(true); T().setWbPickSize('lon'); });
  const tra = (kq: any) => { const h = hangDoi.shift(); h?.xong(kq); return h?.body; };
  const OK = { ok: true, temperature: -38.7, tint: 19.6, trungTinh: true, canhBao: [], lab: [60, 3, 6], chroma: 6.7, conLai: 0.004, tiLeGiu: 1, soPixel: 900, ms: 1.2 };
  let p = chamOngHut(0.42, 0.31);
  await cho();
  const gui = tra(OK);
  await act(async () => { await p; });
  const c1 = mau();
  const buoc = S().history[S().historyIndex];
  check('WB-03a Nhiệt/Sắc vào hai thanh, Exposure đã chỉnh giữ nguyên',
    c1.temperature === -38.7 && c1.tint === 19.6 && c1.exposure === 0.5, JSON.stringify({ t: c1.temperature, g: c1.tint, ev: c1.exposure }));
  check('WB-03b MỘT bước undo tên «wb picker»',
    S().historyIndex === idx0 + 1 && S().history.length === soBuoc0 + 1 && buoc?.label === 'wb picker',
    `${soBuoc0}→${S().history.length} · ${buoc?.label}`);
  check('WB-03c body gửi đúng path/x/y/r (r = cỡ «Lớn»)',
    gui?.path === '/wb/1.jpg' && gui?.x === 0.42 && gui?.y === 0.31 && gui?.r === WB_PICK_RADIUS.lon,
    JSON.stringify(gui));
  check('WB-03d có nghiệm ⇒ ống hút tự NHẢ, không còn bận, lời nhắn không có cảnh báo',
    !T().wbPick && !T().wbPickBusy && T().wbPickNote?.photoId === S().photoId && loiOngHut(T().wbPickNote!) === null);
  await act(async () => { S().undo(); });
  check('WB-03e ⌘Z lùi ĐÚNG bước ấy (0/0, Exposure vẫn 0.5)',
    mau().temperature === 0 && mau().tint === 0 && mau().exposure === 0.5);
  await act(async () => { S().redo(); });

  /* ── WB-04 · không đo được ───────────────────────────────────────────────────────────────── */
  await act(async () => { T().setWbPick(true); });
  const soBuoc1 = S().history.length;
  p = chamOngHut(0.1, 0.1);
  await cho();
  tra({ ok: false, lyDo: 'chay-sang', tiLeGiu: 0.05 });
  await act(async () => { await p; });
  const loi4 = T().wbPickNote ? loiOngHut(T().wbPickNote!) : null;
  check('WB-04 ok:false ⇒ không ghi, không bước undo, VẪN cầm, lời nhắn «cháy sáng»',
    mau().temperature === -38.7 && S().history.length === soBuoc1 && T().wbPick
      && loi4?.tone === 'warn' && /blown out/.test(loi4.text), loi4?.text ?? '(không)');

  /* ── WB-05 · dồn dập + đổi ảnh ──────────────────────────────────────────────────────────── */
  const pA = chamOngHut(0.2, 0.2);
  await cho();
  const pB = chamOngHut(0.6, 0.6);
  await cho();
  const hA = hangDoi.shift()!;
  const hB = hangDoi.shift()!;
  hB.xong({ ...OK, temperature: 10, tint: 10 });
  await act(async () => { await pB; });
  hA.xong({ ...OK, temperature: 50, tint: 50 });
  await act(async () => { await pA; });
  check('WB-05a hai cú bấm: câu trả lời của cú TRƯỚC về sau cũng KHÔNG đè cú sau',
    mau().temperature === 10 && mau().tint === 10, JSON.stringify({ t: mau().temperature, g: mau().tint }));
  await act(async () => { T().setWbPick(true); });
  const idAnh1 = S().photoId;
  p = chamOngHut(0.5, 0.5);
  await cho();
  await act(async () => { S().selectPhoto('/wb/2.jpg'); });
  tra({ ...OK, temperature: -70, tint: 70 });
  await act(async () => { await p; });
  const anh1 = S().photos[idAnh1 as string].params.color;
  check('WB-05b đổi ảnh trong lúc chờ ⇒ không ghi vào ảnh nào',
    anh1.temperature === 10 && mau().temperature === 0, JSON.stringify({ a1: anh1.temperature, a2: mau().temperature }));

  /* ── WB-06 · panel ──────────────────────────────────────────────────────────────────────── */
  await act(async () => { S().selectPhoto('/wb/1.jpg'); T().setWbPick(false); T().setWbPickNote(null); });
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  const dung = async () => {
    await act(async () => {
      root2.render(React.createElement('div', null,
        React.createElement(OngHutWbButton, {}),
        React.createElement(OngHutWbBar, {})));
    });
    return host2.querySelector('button[aria-label]') as HTMLButtonElement;
  };
  await act(async () => { useStore.setState({ health: { ok: true, features: [] } as any }); });
  let nut = await dung();
  const moCu = nut.disabled && /older|cũ hơn/.test(nut.title);
  await act(async () => { useStore.setState({ health: { ok: true, features: ['wbPick'] } as any }); });
  nut = await dung();
  check('WB-06a engine không khai `wbPick` ⇒ nút MỜ kèm lý do; có cờ ⇒ bấm được', moCu && !nut.disabled, nut.title.slice(0, 50));
  await act(async () => { nut.click(); });
  const doan = [...host2.querySelectorAll('[role="radio"], button')].map((b) => b.textContent?.trim()).filter(Boolean);
  /* Chữ đọc được cả hai thứ tiếng — môi trường gate chạy tiếng Việt, và đó cũng là phép thử mảnh
     `i18n.retouch.ts` có bản dịch. */
  const baCo = [['Small', 'Nhỏ'], ['Medium', 'Vừa'], ['Large', 'Lớn']];
  check('WB-06b bấm ⇒ cầm (aria-pressed) + thanh ba cỡ ô Nhỏ/Vừa/Lớn',
    T().wbPick && nut.getAttribute('aria-pressed') === 'true'
      && baCo.every((cap) => cap.some((x) => doan.includes(x))), doan.join(','));
  await act(async () => {
    T().setWbPickNote({ photoId: S().photoId as string, kq: { ...OK, trungTinh: false, canhBao: ['mau-dam'] } as any });
    T().setWbPick(false);
  });
  const NUT_X = 'button[aria-label="Dismiss this message"], button[aria-label="Ẩn thông báo này"]';
  const callout = () => [...host2.querySelectorAll('div')].find((d) => /clear colour|có màu rõ/.test(d.textContent ?? '') && d.querySelector(NUT_X));
  const coCanhBao = Boolean(callout());
  const x = host2.querySelector(NUT_X) as HTMLButtonElement | null;
  await act(async () => { x?.click(); });
  check('WB-06c cảnh báo «mau-dam» Ở LẠI sau khi nhả ống hút; X thì tắt',
    coCanhBao && !callout() && T().wbPickNote === null);
  await act(async () => { T().setWbPick(true); });
  await act(async () => {
    useStore.getState().startBlankCanvas({ w: 800, h: 600, background: { type: 'white' } } as any);
  });
  nut = await dung();
  check('WB-06d canvas (không có ảnh) ⇒ nút mờ + đang cầm thì TỰ NHẢ', nut.disabled && !T().wbPick, nut.title);
  await act(async () => { root2.unmount(); });

  console.log(`\n  ${passed} đạt · ${failed} hỏng`);
  if (failed) throw new Error(`check:retouch:wbpick — ${failed} phép hỏng`);
}
