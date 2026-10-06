/**
 * GATE «KHỚP TÔNG THEO ẢNH MẪU» — phần APP của HM-RT-18 (24/09/2026). Phần engine (tự khớp ⇒ đường thẳng, tìm lại
 * đường đã biết, vòng hiệu chỉnh, mặt nạ chủ thể, đầu neo, route + cờ) là `engine/tests/test_khop_tong.py`; cả hai đi
 * chung lệnh `npm run check:retouch:matchtone`.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-khop-tong.ts
 *
 *   MT-01  CỬA GHI MỘT BƯỚC (`useStore.applyToneMatch`) — một bước undo nhãn «tone match» (bảng sử: «Khớp tông»); chỉ
 *          `curve.rgb` + `curve.mode` đổi (ba đường kênh + bốn thanh tham số giữ nguyên); trùng ⇒ không bước; đổi ảnh
 *          ⇒ không ghi; điểm hỏng ⇒ không ghi. ĐỐI CHỨNG: ghi qua `mergeParams` (như `applyLevels`) làm RƠI điểm.
 *   MT-02  LƯỢT KHỚP (`chayKhopTong`) — body đúng (hai path, hai params khuôn `phanMauTat`, khổ nét); ghi; `thang` ⇒ lời
 *          nhắn «đã khớp»; 404 ⇒ «mất mẫu»; engine im ⇒ «im», không ghi; `ok: false` (phân bố suy biến, W04) ⇒ lời nhắn
 *          riêng, không ghi; hai cú dồn ⇒ chỉ cú sau. Lượt C (25/09): `khac-noi-dung` ⇒ lời nhắn riêng, không ghi;
 *          `giam` (độ tin < 1) ⇒ ghi một bước + lời nhắn «khớp nhẹ tay», ⌘Z/⇧⌘Z đúng một bước.
 *   MT-03  LƯU PHIÊN → MỞ giữ đường cong nhiều điểm + chế độ (điểm máy ghi phải sống qua lần mở lại app).
 *   MT-04  PANEL THẬT (`ColorPanel`) — hàng «Khớp tông theo ảnh mẫu» cuối nhóm Curves; ô chọn liệt kê ảnh của phiên;
 *          nút MỜ kèm lý do khi chưa chọn mẫu / ảnh đang mở là mẫu / engine thiếu cờ; bấm ⇒ gửi đúng route.
 *   MT-05  KHÔNG DỰNG LẠI KHI KÉO: 60 lần ghi thanh (khung kéo) ⇒ hàng dựng lại 0 lần. ĐỐI CHỨNG: một hàng đọc thẳng
 *          `s.photos` (cách viết đầu tiên) dựng lại 60 lần.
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

/* ── ENGINE GIẢ — `/tone/match` trả theo HÀNG ĐỢI; phép thử tự quyết lúc nào xong (và mã trạng thái). */
type Hua = { url: string; body: any; xong: (kq: any, status?: number) => void };
const hangDoi: Hua[] = [];
g.fetch = async (url: string, init?: any) => {
  const u = String(url);
  let body: any = {};
  let status = 200;
  if (u.includes('/tone/match')) {
    const guiDi = JSON.parse(init?.body ?? '{}');
    [body, status] = await new Promise<[any, number]>((xong) => hangDoi.push({ url: u, body: guiDi, xong: (kq, st = 200) => xong([kq, st]) }));
  } else if (u.includes('/health')) {
    body = { ok: true, features: ['toneMatch'] };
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
const DIEM = [0, 0.02, 0.2549, 0.2, 0.5, 0.56, 0.7843, 0.83, 1, 0.97];

export async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const T = await import('../../src/lib/types');
  const { buildRetouchSessionDoc, parseRetouchSessionDoc } = await import('../../src/lib/sessionPersist');
  const { useStore } = await import('../../src/store/useStore');
  const { phanMauTat } = await import('../../src/store/tat');
  const { chayKhopTong, useKhopTong } = await import('../../src/store/khopTong');
  const { stepLabel } = await import('../../src/components/HistoryPanel');
  const { setLang, translate } = await import('../../src/lib/i18n');
  setLang('vi');

  console.log('\n══ GATE KHỚP TÔNG THEO ẢNH MẪU — HM-RT-18 (app) ══');
  const S = () => useStore.getState();
  const K = () => useKhopTong.getState();
  const cv = () => S().photos[S().photoId as string].params.curve;

  await act(async () => {
    S().removeAllPhotos();
    S().addPhotos(['/m/mau.jpg', '/m/dich.jpg']);
    S().selectPhoto('/m/dich.jpg');
  });
  const traKhiCo = async (kq: any, status = 200) => {
    for (let i = 0; i < 300 && !hangDoi.length; i += 1) await cho(1);
    const h = hangDoi.shift();
    h?.xong(kq, status);
    await cho(0);
    return h;
  };

  /* ── MT-01 · cửa ghi một bước ─────────────────────────────────────────────────────────── */
  await act(async () => { S().setParam('curve.para_lights' as any, 12, 'commit'); S().setParam('curve.b' as any, [0, 0.05, 1, 1] as any, 'commit'); });
  const n0 = S().history.length;
  const truocKenh = { r: cv().r, g: cv().g, b: cv().b, para: cv().para_lights };
  await act(async () => { S().applyToneMatch('/m/dich.jpg', { rgb: DIEM, mode: 'filmlike' }); });
  const buoc = S().history[S().historyIndex];
  check('MT-01a ghi = MỘT bước undo «tone match» (bảng sử: «Khớp tông»); rgb + mode đúng số máy trả',
    S().history.length === n0 + 1 && buoc?.label === 'tone match' && J(cv().rgb) === J(DIEM) && cv().mode === 'filmlike'
      && stepLabel((s, v) => translate('vi', s, v), 'tone match') === 'Khớp tông', `${n0}→${S().history.length} · ${J(cv().rgb)}`);
  check('MT-01b ba đường kênh + thanh tham số giữ nguyên',
    J({ r: cv().r, g: cv().g, b: cv().b, para: cv().para_lights }) === J(truocKenh), J(cv().b));
  await act(async () => {
    S().applyToneMatch('/m/dich.jpg', { rgb: DIEM, mode: 'filmlike' });
    S().applyToneMatch('/m/mau.jpg', { rgb: [0, 0.1, 1, 0.9], mode: 'filmlike' });
    S().applyToneMatch('/m/dich.jpg', { rgb: [0, 0.1, 1], mode: 'filmlike' });
    S().applyToneMatch('/m/dich.jpg', { rgb: [0.3], mode: 'filmlike' });
  });
  check('MT-01c trùng ⇒ không bước; ảnh đã rời ⇒ không ghi; điểm lẻ / < 2 điểm ⇒ không ghi',
    S().history.length === n0 + 1 && J(cv().rgb) === J(DIEM));
  const quaMerge = T.mergeParams({ curve: { ...cv(), rgb: DIEM } }).curve.rgb;
  check('MT-01d ĐỐI CHỨNG: ghi qua `mergeParams` làm RƠI điểm máy sinh (chỉ nhận mảng cùng độ dài mặc định)',
    J(quaMerge) !== J(DIEM), J(quaMerge));
  await act(async () => { S().undo(); });
  check('MT-01e ⌘Z ⇒ đường RGB + chế độ về như trước', J(cv().rgb) === J(T.defaultParams().curve.rgb) && cv().mode === 'standard');

  /* ── MT-02 · lượt khớp ─────────────────────────────────────────────────────────────────── */
  await act(async () => { S().setParam('color.exposure' as any, 0.4, 'commit'); });
  await act(async () => { useKhopTong.setState({ mau: '/m/mau.jpg', note: null, ban: false }); });
  hangDoi.length = 0;
  const dich = S().photos['/m/dich.jpg'];
  const mau = S().photos['/m/mau.jpg'];
  const c1 = chayKhopTong();
  check('MT-02a đang chờ ⇒ `ban`', K().ban === true);
  const h1 = await traKhiCo({ ok: true, curve: { rgb: DIEM, mode: 'filmlike' }, thang: false, diem: 5,
    saiSo: { truoc: 9, sau: 0.6 }, matNa: { dich: 'phien', mau: 'phan-vung' }, nguon: 'phien' });
  await act(async () => { await c1; });
  check('MT-02b body: path đích + params đích (khuôn phanMauTat), refPath + refParams của ảnh mẫu, khổ nét',
    Boolean(h1 && h1.url.endsWith('/tone/match') && h1.body.path === dich.path && h1.body.refPath === mau.path
      && h1.body.maxSize === S().previewNonce && J(h1.body.params) === J(phanMauTat(dich.params))
      && J(h1.body.refParams) === J(phanMauTat(mau.params)) && !('local' in h1.body.params)),
    J(h1 && Object.keys(h1.body)));
  check('MT-02c ghi điểm + chế độ, hết `ban`, không lời nhắn', J(cv().rgb) === J(DIEM) && cv().mode === 'filmlike' && !K().ban && K().note === null);
  const c2 = chayKhopTong();
  await traKhiCo({ ok: true, curve: { rgb: [0, 0, 1, 1], mode: 'filmlike' }, thang: true, diem: 2, saiSo: { truoc: 0, sau: 0 }, matNa: {}, nguon: 'phien' });
  await act(async () => { await c2; });
  check('MT-02d `thang` ⇒ lời nhắn «đã khớp» (và đường về thẳng — đúng số máy trả)', K().note?.ma === 'da-khop' && J(cv().rgb) === '[0,0,1,1]');
  const n2 = S().history.length;
  const c3 = chayKhopTong();
  await traKhiCo({ error: 'khong.jpg' }, 404);
  await act(async () => { await c3; });
  check('MT-02e 404 ⇒ lời nhắn «mất mẫu», KHÔNG ghi', K().note?.ma === 'mat-mau' && S().history.length === n2);
  const c4 = chayKhopTong();
  await traKhiCo({ error: 'x' }, 500);
  await act(async () => { await c4; });
  check('MT-02f engine lỗi ⇒ «im», KHÔNG ghi, hết `ban`', K().note?.ma === 'im' && S().history.length === n2 && !K().ban);
  /* W04 (24/09): phân bố suy biến — engine trả `ok: false` (ảnh mẫu / ảnh đích gần một màu). ĐỐI CHỨNG trước sửa: app
     gọi `applyToneMatch(photo.id, undefined)` rồi im — không lời nhắn nào nói vì sao nút «Khớp» không làm gì. */
  const rgbTruocSuyBien = J(cv().rgb);
  for (const lyDo of ['mau-suy-bien', 'dich-suy-bien'] as const) {
    const c = chayKhopTong();
    await traKhiCo({ ok: false, lyDo });
    await act(async () => { await c; });
    const { loiKhopTong } = await import('../../src/components/panels/KhopTongHang');
    const cau = K().note ? loiKhopTong(K().note!) : null;
    check(`MT-02i ${lyDo} ⇒ lời nhắn riêng (VI có bản dịch), KHÔNG ghi, hết \`ban\``,
      K().note?.ma === lyDo && S().history.length === n2 && J(cv().rgb) === rgbTruocSuyBien && !K().ban
        && cau?.tone === 'warn' && translate('vi', cau.text) !== cau.text, `${K().note?.ma} · ${cau && translate('vi', cau.text)}`);
  }
  /* LƯỢT C (25/09): hai ảnh khác NỘI DUNG — engine từ chối (`ok:false, lyDo:'khac-noi-dung'`). ĐỐI CHỨNG trước sửa: app
     gộp mọi `ok:false` lạ vào «ảnh mẫu một tông» — câu sai (ảnh mẫu không hề một tông). */
  {
    const c = chayKhopTong();
    await traKhiCo({ ok: false, lyDo: 'khac-noi-dung', duThua: 14.2 });
    await act(async () => { await c; });
    const { loiKhopTong } = await import('../../src/components/panels/KhopTongHang');
    const cau = K().note ? loiKhopTong(K().note!) : null;
    check('MT-02j khac-noi-dung ⇒ lời nhắn RIÊNG (VI có bản dịch), KHÔNG ghi, hết `ban`',
      K().note?.ma === 'khac-noi-dung' && S().history.length === n2 && J(cv().rgb) === rgbTruocSuyBien && !K().ban
        && cau?.tone === 'warn' && translate('vi', cau.text) !== cau.text && /nội dung/.test(translate('vi', cau.text)),
      `${K().note?.ma} · ${cau && translate('vi', cau.text)}`);
  }
  /* «Khớp nhẹ tay» (độ tin < 1): VẪN ghi một bước, kèm lời nhắn info; ⌘Z lùi đúng bước ấy. ĐỐI CHỨNG trước sửa: ghi mà
     im — người dùng không biết đường cong vừa đổi đã bị giảm lực. */
  {
    const nTruoc = S().history.length;
    const rgbTruoc = J(cv().rgb);
    const c = chayKhopTong();
    await traKhiCo({ ok: true, curve: { rgb: [0, 0, 0.5, 0.53, 1, 1], mode: 'filmlike' }, thang: false, diem: 3,
      saiSo: { truoc: 6, sau: 3 }, doTin: 0.45, giam: true, duThua: 8.7, matNa: {}, nguon: 'phien' });
    await act(async () => { await c; });
    const { loiKhopTong } = await import('../../src/components/panels/KhopTongHang');
    const cau = K().note ? loiKhopTong(K().note!) : null;
    check('MT-02k giam ⇒ GHI một bước + lời nhắn «khớp nhẹ tay» (info, VI có bản dịch)',
      K().note?.ma === 'da-giam' && S().history.length === nTruoc + 1 && cv().rgb[3] === 0.53 && cau?.tone === 'info'
        && translate('vi', cau.text) !== cau.text, `${K().note?.ma} · ${cau && translate('vi', cau.text)}`);
    await act(async () => { S().undo(); });
    check('MT-02l ⌘Z sau «khớp nhẹ tay» ⇒ đường RGB về đúng như trước', J(cv().rgb) === rgbTruoc, J(cv().rgb));
    await act(async () => { S().redo(); });
    check('MT-02m ⇧⌘Z ⇒ đường vừa khớp trở lại (bước undo đúng một)', cv().rgb[3] === 0.53, J(cv().rgb));
  }
  const c5 = chayKhopTong();
  const c6 = chayKhopTong();
  for (let i = 0; i < 300 && hangDoi.length < 2; i += 1) await cho(1);
  const [cu, sau] = [hangDoi.shift()!, hangDoi.shift()!];
  sau.xong({ ok: true, curve: { rgb: [0, 0, 0.5, 0.6, 1, 1], mode: 'filmlike' }, thang: false, diem: 3, saiSo: { truoc: 1, sau: 0 }, matNa: {}, nguon: 'phien' });
  await cho(0);
  cu.xong({ ok: true, curve: { rgb: [0, 0, 0.5, 0.4, 1, 1], mode: 'filmlike' }, thang: false, diem: 3, saiSo: { truoc: 1, sau: 0 }, matNa: {}, nguon: 'phien' });
  await act(async () => { await c5; await c6; });
  check('MT-02g hai cú dồn ⇒ chỉ cú SAU được ghi', cv().rgb[3] === 0.6, J(cv().rgb));
  await act(async () => { useKhopTong.setState({ mau: '/m/dich.jpg' }); });
  hangDoi.length = 0;
  await act(async () => { await chayKhopTong(); });
  check('MT-02h ảnh đang mở LÀ ảnh mẫu ⇒ không gửi gì', hangDoi.length === 0);

  /* ── MT-03 · lưu phiên → mở ────────────────────────────────────────────────────────────── */
  const pp = T.defaultParams();
  pp.curve.rgb = [...DIEM];
  pp.curve.mode = 'filmlike';
  const doc = buildRetouchSessionDoc({
    photos: { '/m/a.jpg': { id: '/m/a.jpg', path: '/m/a.jpg', params: pp, rating: 0, cull: 'none' } as any },
    photoIds: ['/m/a.jpg'], photoId: '/m/a.jpg', selectedIds: [], section: 'color',
  });
  const ve = parseRetouchSessionDoc(JSON.stringify(doc)).photos[0].params as any;
  check('MT-03 lưu phiên → mở: đường RGB 5 điểm + «Kiểu phim» còn nguyên', J(ve.curve.rgb) === J(DIEM) && ve.curve.mode === 'filmlike',
    J(ve.curve.rgb));
  /* Lượt C (25/09): đường máy ghi giờ có tới 8 điểm lẻ 4 chữ số (khớp có chặn + trộn độ tin) — lưu phiên → mở phải giữ
     y nguyên, cả khi ảnh đang ở chế độ «Độ sáng» (chế độ người dùng chọn được giữ). */
  const DIEM8 = [0, 0.0312, 0.1333, 0.1611, 0.302, 0.3647, 0.4471, 0.5302, 0.6, 0.6893, 0.7412, 0.8315, 0.8706, 0.9225, 1, 0.9812];
  const pp8 = T.defaultParams();
  pp8.curve.rgb = [...DIEM8];
  pp8.curve.mode = 'luminance';
  const doc8 = buildRetouchSessionDoc({
    photos: { '/m/b.jpg': { id: '/m/b.jpg', path: '/m/b.jpg', params: pp8, rating: 0, cull: 'none' } as any },
    photoIds: ['/m/b.jpg'], photoId: '/m/b.jpg', selectedIds: [], section: 'color',
  });
  const ve8 = parseRetouchSessionDoc(JSON.stringify(doc8)).photos[0].params as any;
  check('MT-03b lưu phiên → mở: đường 8 điểm (khớp có chặn) + «Độ sáng» còn nguyên', J(ve8.curve.rgb) === J(DIEM8)
    && ve8.curve.mode === 'luminance', J(ve8.curve.rgb));

  /* ── MT-04 · panel thật ───────────────────────────────────────────────────────────────── */
  const { ColorPanel } = await import('../../src/components/panels/ColorPanel');
  let params: any = T.defaultParams();
  const ctx = {
    get: (p: string) => T.readParam(params, p as any),
    set: (p: string, v: any) => { params = T.writeParam(params, p as any, v); },
    openGroups: { curve: true },
  };
  let host = win.document.createElement('div');
  win.document.body.appendChild(host);
  let root = createRoot(host);
  const ve2 = async () => { await act(async () => { root.render(React.createElement(ColorPanel, ctx as any)); }); };
  const dungLai = async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    host = win.document.createElement('div');
    win.document.body.appendChild(host);
    root = createRoot(host);
    await ve2();
    await act(async () => { await cho(0); });
    await ve2();
  };
  await act(async () => {
    useStore.setState({ health: { ok: true, features: ['toneMatch'] } as any });
    useKhopTong.setState({ mau: null, note: null, ban: false });
  });
  await dungLai();
  const hang = () => host.querySelector('#group-body-curve [data-khop-tong]') as HTMLElement | null;
  const oChon = () => hang()?.querySelector('select') as HTMLSelectElement | null;
  const nut = () => hang()?.querySelector('button[data-khop-tong-nut]') as HTMLButtonElement | null;
  check('MT-04a hàng «Khớp tông theo ảnh mẫu» nằm trong thân nhóm Curves, SAU hàng «Chế độ»',
    !!hang() && (hang()?.textContent ?? '').includes('Khớp tông theo ảnh mẫu')
      && (host.querySelector('#group-body-curve')?.textContent ?? '').indexOf('Chế độ') < (host.querySelector('#group-body-curve')?.textContent ?? '').indexOf('Khớp tông theo ảnh mẫu'));
  check('MT-04b ô chọn liệt kê ảnh của phiên (kèm dòng «Chọn ảnh mẫu…»)',
    J([...(oChon()?.options ?? [])].map((o) => o.value)) === J(['', '/m/mau.jpg', '/m/dich.jpg']), J([...(oChon()?.options ?? [])].map((o) => o.text)));
  check('MT-04c chưa chọn mẫu ⇒ nút «Khớp» MỜ, lý do «Chọn ảnh mẫu trước»', !!nut()?.disabled && nut()?.title === 'Chọn ảnh mẫu trước', nut()?.title ?? '');
  await act(async () => {
    const sel = oChon()!;
    sel.value = '/m/mau.jpg';
    sel.dispatchEvent(new win.Event('change', { bubbles: true }));
  });
  check('MT-04d chọn ảnh mẫu ⇒ store giữ, nút SÁNG', K().mau === '/m/mau.jpg' && nut()?.disabled === false, nut()?.title ?? '');
  hangDoi.length = 0;
  await act(async () => { nut()?.click(); });
  for (let i = 0; i < 300 && !hangDoi.length; i += 1) await cho(1);
  check('MT-04e bấm «Khớp» ⇒ gửi `/tone/match` với ảnh mẫu đã chọn', hangDoi.length === 1 && hangDoi[0].body.refPath === '/m/mau.jpg');
  await traKhiCo({ ok: true, curve: { rgb: DIEM, mode: 'filmlike' }, thang: true, diem: 5, saiSo: { truoc: 0, sau: 0 }, matNa: {}, nguon: 'phien' });
  await act(async () => { await cho(0); });
  check('MT-04f lời nhắn «đã khớp» hiện dưới hàng', (hang()?.querySelector('[data-khop-tong-nhan]')?.textContent ?? '').includes('đã khớp'));
  await act(async () => { useKhopTong.setState({ mau: '/m/dich.jpg' }); });
  check('MT-04g ảnh đang mở là ảnh mẫu ⇒ nút MỜ kèm lý do', !!nut()?.disabled && /ảnh mẫu/.test(nut()?.title ?? ''), nut()?.title ?? '');
  await act(async () => { useStore.setState({ health: { ok: true, features: [] } as any }); });
  await dungLai();
  check('MT-04h engine thiếu cờ toneMatch ⇒ ô chọn + nút MỜ, lý do «engine cũ hơn»',
    !!oChon()?.disabled && !!nut()?.disabled && /cũ hơn|older/.test(nut()?.title ?? ''), nut()?.title ?? '');
  await act(async () => { root.unmount(); });

  /* ── MT-05 · không dựng lại khi kéo ───────────────────────────────────────────────────── */
  const { KhopTongHang } = await import('../../src/components/panels/KhopTongHang');
  let dem = 0;
  let demDoi = 0;
  const DoiChung = () => { useStore((s: any) => s.photos); return null; };
  const host3 = win.document.createElement('div');
  win.document.body.appendChild(host3);
  const root3 = createRoot(host3);
  await act(async () => {
    root3.render(React.createElement(React.Fragment, null,
      React.createElement(React.Profiler, { id: 'kt', onRender: () => { dem += 1; } }, React.createElement(KhopTongHang, {})),
      React.createElement(React.Profiler, { id: 'dc', onRender: () => { demDoi += 1; } }, React.createElement(DoiChung))));
  });
  dem = 0;
  demDoi = 0;
  for (let i = 1; i <= 60; i += 1) {
    await act(async () => { S().setParam('color.exposure' as any, 0.01 * i, 'drag'); });
  }
  check('MT-05 60 khung kéo thanh ⇒ hàng khớp tông dựng lại 0 lần (đối chứng đọc `s.photos`: 60)', dem === 0 && demDoi === 60,
    `hàng ${dem} · đối chứng ${demDoi}`);
  await act(async () => { root3.unmount(); });

  console.log(`\n  ${passed} đạt · ${failed} hỏng`);
  if (failed) throw new Error(`check:retouch:matchtone — ${failed} phép hỏng`);
}
