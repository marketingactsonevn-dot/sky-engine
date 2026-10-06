/**
 * GATE «HỒ SƠ ICC ĐÍCH — XEM THỬ IN + PDF ALBUM» — phần APP của HM-RT-35 (W06, 24/09/2026). Phần engine (hồ sơ thật +
 * hỏng, ý đồ, gamut, PDF CMYK + trùng byte khi tắt, route) là `engine/tests/test_album_icc.py`; cả hai đi chung lệnh
 * `npm run check:retouch:album:icc`.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-icc-dich.ts
 *
 *   IC-01  engine thiếu cờ `iccDich` ⇒ hàng «Xem thử in» KHÔNG mọc; có cờ ⇒ mọc, hai công tắc MỜ khi chưa có hồ sơ.
 *   IC-02  trình duyệt dev (không phải bản desktop) ⇒ nút «Chọn…» MỜ kèm lý do (không mở hộp thoại rồi mới báo lỗi).
 *   IC-03  bật xem thử ⇒ `SoftProofOverlay` gửi `/icc/proof` đúng body (path · params phẳng · khổ nét · icc {path, yDo,
 *          bpc}); ảnh mô phỏng + mặt nạ gamut + nhãn «Mô phỏng · <hồ sơ>» hiện; tắt «Cảnh báo ngoài gamut» ⇒ mặt nạ đi.
 *   IC-04  XEM THỬ KHÔNG ĐỔI CÔNG THỨC: bật/tắt, đổi ý đồ, đổi bù đen ⇒ `params` + lịch sử undo giữ nguyên từng byte.
 *   IC-05  công thức đổi mà ảnh mô phỏng mới chưa về ⇒ lớp ẨN (không giữ ảnh của công thức cũ); về ⇒ hiện lại.
 *   IC-06  lỗi engine ⇒ câu lỗi vào store (hàng hiện), không ảnh.
 *   IC-07  PDF: `xuatAlbumPdf` mang `icc` khi có, KHÔNG mang khoá `icc` khi vắng (đường sRGB cũ, body y hệt);
 *          `xuatAlbum` chuyển `opt.icc` sang `YeuCauPdf.icc`.
 *   IC-08  hộp Xuất album: có cờ ⇒ mục «Hồ sơ máy in» trong Nâng cao, hàng Chất lượng vẫn «sRGB» khi chưa chọn;
 *          state hồ sơ của hộp RIÊNG với state xem thử (chọn hồ sơ xem thử không đổi hộp xuất).
 *   IC-09  (W06 25/09) hàng Chất lượng NÓI ĐÚNG thứ PDF mang: chọn hồ sơ thật qua nút «Chọn…» (bản desktop giả —
 *          plugin dialog trả một đường) rồi mở chấm «?»: engine có cờ `iccNhung` ⇒ câu «được nhúng … không phải chứng
 *          nhận màu», KHÔNG còn câu «không được nhúng»; engine cũ không cờ ⇒ giữ câu cũ «không được nhúng».
 */
import { readFileSync } from 'node:fs';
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

type Hua = { url: string; body: any; xong: (kq: any, status?: number) => void };
const hangDoi: Hua[] = [];
const pdfBody: any[] = [];
let coCo = true;
g.fetch = async (url: string, init?: any) => {
  const u = String(url);
  let body: any = {};
  let status = 200;
  if (u.includes('/icc/proof')) {
    const guiDi = JSON.parse(init?.body ?? '{}');
    [body, status] = await new Promise<[any, number]>((xong) => hangDoi.push({ url: u, body: guiDi, xong: (kq, st = 200) => xong([kq, st]) }));
  } else if (u.includes('/album/pdf')) {
    pdfBody.push(JSON.parse(init?.body ?? '{}'));
    body = { path: '/o/a.pdf', soTrang: 1, khoMm: { w: 1, h: 1 }, dpi: 300, bytes: 10, icc: null };
  } else if (u.includes('/icc/profile')) {
    body = { ok: true, hoSo: HO_SO };
  } else if (u.includes('/health')) {
    body = { ok: true, features: coCo ? ['albumPdf', 'iccDich'] : ['albumPdf'] };
  }
  return {
    ok: status < 400, status, statusText: status < 400 ? 'OK' : 'ERR', headers: { get: () => 'application/json' },
    json: async () => body, text: async () => JSON.stringify(body),
    blob: async () => ({ size: 0, type: '' }), arrayBuffer: async () => new ArrayBuffer(0),
    body: null, url: u,
  };
};
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};
const cho = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const J = (x: unknown) => JSON.stringify(x);
const HO_SO = { path: '/icc/Lab.icc', ten: 'Lab Matte CMYK', kenh: 'CMYK' as const, lop: 'prtr', bytes: 1000 };
const KQ = { w: 4, h: 3, jpg: 'QUJD', gamutPng: 'REVG', tiLeNgoai: 0.0425, hoSo: HO_SO, yDo: 'relative', bpc: true };

export async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const T = await import('../../src/lib/types');
  const { useStore } = await import('../../src/store/useStore');
  const { useSoftProof } = await import('../../src/store/softProof');
  const { SoftProofHang } = await import('../../src/components/panels/SoftProofHang');
  const { SoftProofOverlay } = await import('../../src/components/SoftProofOverlay');
  const { setLang } = await import('../../src/lib/i18n');
  setLang('vi');

  console.log('\n══ GATE HỒ SƠ ICC ĐÍCH — HM-RT-35 / W06 (app) ══');
  const S = () => useStore.getState();
  const P = () => useSoftProof.getState();
  await act(async () => {
    S().removeAllPhotos();
    S().addPhotos(['/m/a.jpg']);
    S().selectPhoto('/m/a.jpg');
    useStore.setState({ health: { ok: true, features: [] } as any });
  });

  /* ── IC-01 / IC-02 · hàng ─────────────────────────────────────────────────────────────── */
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(SoftProofHang, {})); });
  check('IC-01a thiếu cờ iccDich ⇒ hàng không mọc', host.querySelector('[data-soft-proof-hang]') === null);
  await act(async () => { useStore.setState({ health: { ok: true, features: ['iccDich'] } as any }); });
  const hang = () => host.querySelector('[data-soft-proof-hang]');
  const bat = () => host.querySelector('[data-soft-proof-bat]') as HTMLButtonElement | null;
  check('IC-01b có cờ ⇒ hàng «Xem thử in» mọc, công tắc MỜ khi chưa có hồ sơ',
    !!hang() && (hang()?.textContent ?? '').includes('Xem thử in') && !!bat()?.disabled);
  const nutChon = host.querySelector('[data-icc-nut]') as HTMLButtonElement | null;
  check('IC-02 trình duyệt dev ⇒ «Chọn…» MỜ kèm lý do (không mở hộp thoại)', !!nutChon?.disabled && /\.icc/.test(nutChon?.title ?? ''),
    nutChon?.title ?? '');

  /* ── IC-03 / IC-04 · bật xem thử ───────────────────────────────────────────────────────── */
  const truocParams = J(S().photos['/m/a.jpg'].params);
  const truocSu = S().history.length;
  await act(async () => { P().datHoSo(HO_SO); });
  await act(async () => { bat()?.click(); });
  check('IC-03a có hồ sơ ⇒ bấm công tắc bật xem thử', P().bat === true && bat()?.getAttribute('aria-checked') === 'true');
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  const box = { left: 0, top: 0, drawW: 400, drawH: 300 };
  const ve = async () => {
    await act(async () => {
      root2.render(React.createElement(SoftProofOverlay, { photo: S().photos['/m/a.jpg'], box, nonce: 1600 }));
    });
  };
  await ve();
  for (let i = 0; i < 400 && !hangDoi.length; i += 1) await act(async () => { await cho(2); });
  const h1 = hangDoi.shift();
  check('IC-03b gửi /icc/proof: path · params phẳng · khổ nét · icc {path, yDo, bpc}',
    !!h1 && h1.body.path === '/m/a.jpg' && h1.body.maxSize === 1600
      && J(h1.body.icc) === J({ path: HO_SO.path, yDo: 'relative', bpc: true })
      && J(h1.body.params) === J(T.toPlainParams(S().photos['/m/a.jpg'].params)), J(h1 && h1.body.icc));
  await act(async () => { h1?.xong(KQ); await cho(0); });
  const anh = () => host2.querySelector('[data-soft-proof-anh]') as HTMLImageElement | null;
  const matNa = () => host2.querySelector('[data-soft-proof-gamut]');
  check('IC-03c ảnh mô phỏng + mặt nạ gamut + nhãn «Mô phỏng · Lab Matte CMYK»',
    !!anh() && (anh()?.getAttribute('src') ?? '').endsWith('QUJD') && !!matNa()
      && (host2.querySelector('[data-soft-proof-nhan]')?.textContent ?? '') === 'Mô phỏng · Lab Matte CMYK',
    host2.querySelector('[data-soft-proof-nhan]')?.textContent ?? '');
  check('IC-03d hàng đọc tỉ lệ ngoài gamut 4,3 %', P().tiLeNgoai === 0.0425
    && (host.querySelector('[data-soft-proof-ti-le]')?.textContent ?? '').includes('4.3'),
    host.querySelector('[data-soft-proof-ti-le]')?.textContent ?? '');
  await act(async () => { (host.querySelector('[data-soft-proof-gamut-bat]') as HTMLButtonElement | null)?.click(); });
  await ve();
  check('IC-03e tắt «Cảnh báo ngoài gamut» ⇒ mặt nạ đi, ảnh mô phỏng còn', !matNa() && !!anh());
  await act(async () => { P().datYDo('perceptual'); P().datBpc(false); });
  await ve();
  for (let i = 0; i < 400 && !hangDoi.length; i += 1) await act(async () => { await cho(2); });
  const h2 = hangDoi.shift();
  check('IC-03f đổi ý đồ + bù đen ⇒ hỏi lại với đúng hai giá trị mới', !!h2 && h2.body.icc.yDo === 'perceptual' && h2.body.icc.bpc === false);
  await act(async () => { h2?.xong({ ...KQ, yDo: 'perceptual', bpc: false }); await cho(0); });
  check('IC-04 bật/tắt/đổi ý đồ/đổi bù đen ⇒ công thức + lịch sử undo không đổi một byte',
    J(S().photos['/m/a.jpg'].params) === truocParams && S().history.length === truocSu);

  /* ── IC-05 · công thức đổi ⇒ không giữ ảnh cũ ─────────────────────────────────────────── */
  await act(async () => { S().setParam('color.exposure' as any, 0.5, 'commit'); });
  await ve();
  check('IC-05a công thức đổi, ảnh mới chưa về ⇒ lớp ẨN', host2.querySelector('[data-soft-proof]') === null);
  for (let i = 0; i < 400 && !hangDoi.length; i += 1) await act(async () => { await cho(2); });
  const h3 = hangDoi.shift();
  check('IC-05b …và hỏi lại với công thức mới', !!h3 && h3.body.params.color.exposure === 0.5);
  await act(async () => { h3?.xong({ ...KQ, jpg: 'TU9J' }); await cho(0); });
  check('IC-05c ảnh mới về ⇒ hiện lại', (anh()?.getAttribute('src') ?? '').endsWith('TU9J'));

  /* ── IC-06 · lỗi engine ──────────────────────────────────────────────────────────────── */
  await act(async () => { S().setParam('color.exposure' as any, 0.6, 'commit'); });
  await ve();
  for (let i = 0; i < 400 && !hangDoi.length; i += 1) await act(async () => { await cho(2); });
  await act(async () => { hangDoi.shift()?.xong({ error: 'hồ sơ «x» dùng hệ màu LAB — không phải hồ sơ in' }, 400); await cho(0); });
  check('IC-06 lỗi 400 ⇒ câu của engine vào hàng, không ảnh', /LAB/.test(P().loi ?? '')
    && /LAB/.test(host.querySelector('[data-soft-proof-loi]')?.textContent ?? '') && host2.querySelector('[data-soft-proof]') === null,
    P().loi ?? '');
  await act(async () => { root2.unmount(); root.unmount(); });

  /* ── IC-07 · PDF ─────────────────────────────────────────────────────────────────────── */
  const { xuatAlbumPdf } = await import('../../src/lib/albumExport');
  const co = { trang: ['/o/t1.jpg'], khoMm: { w: 1, h: 1 }, dpi: 300, out: '/o/a.pdf' };
  await xuatAlbumPdf(co);
  await xuatAlbumPdf({ ...co, icc: { path: HO_SO.path, yDo: 'perceptual', bpc: false } });
  check('IC-07a không hồ sơ ⇒ body KHÔNG có khoá icc (đường sRGB cũ y hệt)', pdfBody.length === 2 && !('icc' in pdfBody[0]));
  check('IC-07b có hồ sơ ⇒ body mang icc {path, yDo, bpc}', J(pdfBody[1].icc) === J({ path: HO_SO.path, yDo: 'perceptual', bpc: false }));
  const nguonXuat = readFileSync(new URL('../../src/lib/albumExport.ts', import.meta.url), 'utf8');
  check('IC-07c `xuatAlbum` chuyển `opt.icc` sang YeuCauPdf (chỉ khi có)', nguonXuat.includes('...(opt.icc ? { icc: opt.icc } : {})'));

  /* ── IC-08 · hộp Xuất album ──────────────────────────────────────────────────────────── */
  const { AlbumExportDialog } = await import('../../src/components/album/AlbumExportDialog');
  const album: any = { id: 'a', ten: 'Quyển thử', kho: { rong: 20, cao: 30 }, traiHaiTrang: false, tranLeMm: 3, dpi: 300,
    trang: [] };
  const host3 = win.document.createElement('div');
  win.document.body.appendChild(host3);
  const root3 = createRoot(host3);
  let loiHop = '';
  try {
    await act(async () => {
      root3.render(React.createElement(AlbumExportDialog, {
        open: true, onClose() {}, album, nguon: {}, thuMucGoiY: '/o', onLoi: (m: string) => { loiHop = m; },
      }));
    });
  } catch (e) {
    loiHop = String(e);
  }
  const txt = win.document.body.textContent ?? '';
  check('IC-08a có cờ ⇒ mục «Hồ sơ máy in» có mặt trong hộp Xuất album',
    !!win.document.querySelector('[data-album-icc]') || txt.includes('Hồ sơ máy in'), loiHop);
  check('IC-08b chưa chọn hồ sơ ⇒ hàng Chất lượng vẫn «sRGB»',
    (win.document.querySelector('[data-album-chat-luong]')?.textContent ?? '').includes('sRGB'));
  check('IC-08c state hộp xuất RIÊNG: hồ sơ xem thử đang chọn không hiện thành hồ sơ xuất',
    P().hoSo?.ten === 'Lab Matte CMYK'
      && !((win.document.querySelector('[data-icc-chon="album"] [data-icc-ten]')?.textContent ?? '').includes('Lab Matte')),
    win.document.querySelector('[data-icc-chon="album"] [data-icc-ten]')?.textContent ?? '(mục ẩn trong Nâng cao)');
  await act(async () => { root3.unmount(); });

  /* ── IC-09 · hàng Chất lượng nói đúng thứ file mang (W06 25/09) ───────────────────────────── */
  // Bản desktop GIẢ: `pickOnePath` đi qua plugin dialog (`invoke('plugin:dialog|open')`) — trả đường hồ sơ; `/icc/profile`
  // của fetch giả trả HO_SO. Gỡ ngay sau phép đo để không đổi môi trường của phép nào khác.
  (win as any).__TAURI_INTERNALS__ = {
    transformCallback: () => 1, unregisterCallback() {},
    async invoke(cmd: string) { return cmd === 'plugin:dialog|open' ? HO_SO.path : null; },
  };
  const CAU_NHUNG = 'hồ sơ ấy được nhúng vào PDF';
  const CAU_CU = 'không được nhúng vào PDF';
  const docCauChatLuong = async (features: string[]) => {
    await act(async () => { useStore.setState({ health: { ok: true, features } as any }); });
    const h = win.document.createElement('div');
    win.document.body.appendChild(h);
    const r = createRoot(h);
    await act(async () => {
      r.render(React.createElement(AlbumExportDialog, {
        open: true, onClose() {}, album, nguon: {}, thuMucGoiY: '/o', onLoi() {},
      }));
    });
    const nut = win.document.querySelector('[data-icc-chon="album"] [data-icc-nut]') as HTMLButtonElement | null;
    await act(async () => { nut?.click(); await cho(10); });
    const tenChon = win.document.querySelector('[data-icc-chon="album"] [data-icc-ten]')?.textContent ?? '';
    const dong = win.document.querySelector('[data-album-chat-luong]')?.textContent ?? '';
    const cham = win.document.querySelector('button[aria-label="Chất lượng"]') as HTMLButtonElement | null;
    await act(async () => { cham?.click(); await cho(0); });
    const chu = win.document.body.textContent ?? '';
    await act(async () => { r.unmount(); });
    h.remove();
    return { tenChon, dong, nhung: chu.includes(CAU_NHUNG), cu: chu.includes(CAU_CU), coNut: !!nut && !nut.disabled };
  };
  const moi = await docCauChatLuong(['albumPdf', 'iccDich', 'iccNhung']);
  check('IC-09a chọn hồ sơ qua «Chọn…» ⇒ hàng Chất lượng mang «PDF CMYK · <hồ sơ>»',
    moi.coNut && moi.tenChon.includes('Lab Matte') && moi.dong.includes('PDF CMYK') && moi.dong.includes('Lab Matte CMYK'),
    `${moi.tenChon} | ${moi.dong}`);
  check('IC-09b cờ iccNhung ⇒ «?» nói hồ sơ ĐƯỢC nhúng + không phải chứng nhận màu; câu «không được nhúng» vắng',
    moi.nhung && !moi.cu);
  const cu = await docCauChatLuong(['albumPdf', 'iccDich']);
  check('IC-09c engine cũ (không iccNhung) ⇒ giữ câu «không được nhúng» (nói đúng file của engine ấy)',
    cu.cu && !cu.nhung && cu.dong.includes('Lab Matte CMYK'));
  delete (win as any).__TAURI_INTERNALS__;

  console.log(`\n  ${passed} đạt · ${failed} hỏng`);
  if (failed) throw new Error(`check:retouch:album:icc — ${failed} phép hỏng`);
}
