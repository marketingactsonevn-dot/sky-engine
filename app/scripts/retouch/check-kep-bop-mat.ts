/**
 * GATE `check:retouch:kep` (TAY-A18, 26/09) — engine kẹp thanh Bóp mặt ⇒ MỘT dòng gọn dưới đúng thanh.
 *
 *   KEP-01  `docKep` đọc đúng hai loại kẹp của `X-Retouch-Meta`: kẹp DẢI (`reshape_normalized_values`) có số
 *           áp dụng thật; kẹp HÌNH HỌC chỉ có lý do/phần trăm. Đối chứng: nhánh flow giữ ~100 % biên độ
 *           (engine vẫn khai `clamp_reason`) ⇒ KHÔNG hiện; `clamp_reason` rỗng ⇒ không hiện.
 *   KEP-02  `ReshapePanel` (StrictMode) — dòng dưới ĐÚNG hàng: «Trái: yêu cầu 150 · áp dụng 100» dưới hàng Face;
 *           lý do hình học dưới thanh vừa chạm, không kèm số thanh nào; không thanh nào khác 0 ⇒ không dòng;
 *           ảnh khác ⇒ không dòng; khung mới không kẹp ⇒ dòng biến mất.
 *   KEP-03  Bộ điều phối THẬT + engine giả: khung LỖI THỜI mang kẹp về SAU (sau `cancelPreview`) KHÔNG được
 *           ghi; khung mới nhất quyết định. Đối chứng dương: khung mới mang kẹp ⇒ có dòng.
 *   KEP-04  (rà soát vòng 1, 26/09) CỔNG AN TOÀN HEAD POSE — `headpose.pose_gate` hạ góc tới 0,20 và chỉ khai ở
 *           `reshape_groups[name=headpose].gate_scale` (`clamp_reason` rỗng, hệ số 1,0 — đúng dạng engine thật, đo
 *           bằng `render_preview` + cổng giả 0,6). ⇒ «Giữ 60% góc xoay đầu…» dưới hàng Head Pose, không số thanh; cổng
 *           ×1,00 ⇒ không dòng; khung mới nhất quyết định (bộ điều phối thật).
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
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;

/* ── ENGINE GIẢ (khuôn `check:dua`): mỗi `/preview` treo trên một cổng, bài kiểm mở theo thứ tự nó chọn ── */
const META = { path: '/tmp/kep/p1.JPG', name: 'p1.JPG', width: 4000, height: 3000, mp: 12, bytes: 1, scale: 0.4, orientation: 1, faces: 1, ms: 5 };
const taoResp = (meta: Record<string, unknown> = {}) => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: (h: string) => (String(h).toLowerCase() === 'x-retouch-meta' ? JSON.stringify({ ...META, ...meta }) : null) },
  blob: async () => ({ size: 9, type: 'image/jpeg' }), json: async () => ({}), text: async () => '',
  arrayBuffer: async () => new ArrayBuffer(0), body: null,
});
const hangGoi: { body: any; mo: (meta?: Record<string, unknown>) => void }[] = [];
g.fetch = (url: any, init?: any) => {
  const u = String(url);
  /* Route phụ trả NGAY (khuôn `check:dua`): một lượt làm ấm treo mãi là giữ luôn ô MỘT-request-đang-bay. */
  if (u.includes('/preview-lut')) return Promise.resolve({ ...taoResp({ n: 33 }), arrayBuffer: async () => new ArrayBuffer(33 * 33 * 33 * 3) });
  if (u.includes('/preview-alpha')) return Promise.resolve({ ...taoResp({ duoc: false, lyDo: 'matte-lanh' }) });
  if (u.includes('/preview-') || u.includes('/lama-wait')) return Promise.resolve(taoResp());
  if (u.includes('/preview')) {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    // Khung PHỤ (before · B′, cờ `khongDem`) về ngay: gate chỉ lái khung After, và một B′ treo giữ ô bay.
    if (body.khongDem) return Promise.resolve(taoResp());
    return new Promise((resolve) => {
      hangGoi.push({ body, mo: (meta) => resolve(taoResp(meta)) });
    });
  }
  return Promise.resolve({ ...taoResp(), json: async () => (u.includes('/presets') ? { presets: [], dir: '/tmp' } : {}) });
};
g.window.fetch = g.fetch;
let demUrl = 0;
g.URL.createObjectURL = () => `blob:kep/${++demUrl}`;
g.URL.revokeObjectURL = () => {};
win.URL.createObjectURL = g.URL.createObjectURL;
win.URL.revokeObjectURL = g.URL.revokeObjectURL;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed += 1; else failed += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`);
}
const nghi = () => new Promise((r) => setTimeout(r, 0));
async function cho(dk: () => boolean, lan = 4000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) { if (dk()) return true; await nghi(); }
  return dk();
}

/* Ba dạng meta engine THẬT sinh (chuỗi lý do chép khuôn `reshape.topology_guard`). */
const KEP_DAI = { reshape_normalized_values: { face_l: { requested: 150, effective: 100, min: -100, max: 100 } } };
const FLOW_100 = { clamp_reason: 'tích phân flow khả nghịch để tạo biên an toàn Jacobian; giữ 99.8% biên độ', reshape_clamp_factor: 0.998, blocked: false, topology_method: 'stationary_velocity_flow' };
const LAMBDA_60 = { clamp_reason: 'co còn 0.60 để khử 27 pixel gấp — DƯỚI ngưỡng cảnh báo 0.8', reshape_clamp_factor: 0.6, blocked: false, topology_method: 'global_clamp_fallback' };
/* Dạng `/preview` THẬT khi cổng Head Pose hạ góc (BCPP_03062026_L3_8, head_yaw 61, cổng giả ×0,6): kẹp hình học im. */
const HP = { name: 'headpose', controls: 0, requested_amplitude: 0.02537, solver: 'tam_giac_dich', tris_visible: 897, gate_bad_area: 0, gate_flip: 0 };
const CONG_60 = { clamp_reason: '', reshape_clamp_factor: 1, blocked: false, reshape_groups: [{ name: 'face_scale', controls: 12 }, { ...HP, gate_scale: 0.6 }] };
const CONG_100 = { ...CONG_60, reshape_groups: [{ ...HP, gate_scale: 1 }] };
const CHAN = { clamp_reason: 'hiệu ứng bị CHẶN: không mức biến dạng nào khả nghịch. Trả ảnh KHÔNG bóp.', reshape_clamp_factor: 0, blocked: true, topology_method: 'blocked_identity' };

export async function main() {
  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { docKep, ghiKepBopMat, datHangCham, useKepBopMat } = await import('../../src/lib/kepBopMat');
  const { ReshapePanel } = await import('../../src/components/panels/ReshapePanel');
  const { useStore, attachPreviewScheduler } = await import('../../src/store/useStore');
  const { createPreviewScheduler } = await import('../../src/retouch/preview/usePreviewScheduler');

  console.log('\n══ GATE KẸP BÓP MẶT RA MÀN HÌNH — check:retouch:kep (TAY-A18) ══');
  console.log('KEP-01 · docKep');
  {
    const d = docKep(KEP_DAI);
    check('kẹp dải ⇒ số yêu cầu / áp dụng THẬT theo path app', d?.dai['reshape.face_l']?.yeuCau === 150 && d?.dai['reshape.face_l']?.apDung === 100 && d?.hinhHoc === null);
    check('đối chứng: flow giữ 99,8 % (engine VẪN khai clamp_reason) ⇒ không kẹp thấy được', docKep(FLOW_100) === null);
    check('λ 0,60 ⇒ giữ 60 %, không có số thanh nào', JSON.stringify(docKep(LAMBDA_60)) === JSON.stringify({ dai: {}, hinhHoc: { chan: false, giu: 60 } }));
    check('chặn ⇒ `chan`', docKep(CHAN)?.hinhHoc?.chan === true);
    check('đối chứng: hệ số 0,6 mà clamp_reason rỗng ⇒ không hiện', docKep({ ...LAMBDA_60, clamp_reason: '' }) === null);
    check('meta sạch ⇒ null', docKep({ faces: 1 }) === null);
    check('KEP-04 · cổng Head Pose ×0,6 (kẹp hình học im) ⇒ giữ 60 % góc, không số thanh, không kẹp hình học',
      JSON.stringify(docKep(CONG_60)) === JSON.stringify({ dai: {}, hinhHoc: null, dau: 60 }), JSON.stringify(docKep(CONG_60)));
    check('KEP-04 · đối chứng: cổng ×1,00 ⇒ không hiện', docKep(CONG_100) === null);
  }

  console.log('KEP-02 · ReshapePanel — dòng dưới đúng hàng');
  const params: Record<string, number> = {};
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const ve = async () => {
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(ReshapePanel as any, {
        tab: 'face', get: (p: string) => params[p], set: (p: string, v: number) => { params[p] = v; },
      })));
    });
  };
  /** Mọi dòng ghi chú kèm nhãn hàng của nó (nhãn = chữ đầu của khối hàng). */
  const dong = () => [...host.querySelectorAll('[data-ghi-chu-hang]')].map((el) => ({
    text: el.textContent ?? '', hang: (el.parentElement?.textContent ?? '').slice(0, 40),
  }));
  await act(async () => { useStore.setState({ photoId: 'p1' } as any); });
  await act(async () => { ghiKepBopMat('p1', KEP_DAI); });
  await ve();
  let ds = dong();
  check('kẹp dải ⇒ ĐÚNG MỘT dòng, dưới hàng Face', ds.length === 1 && ds[0].text === 'Trái: yêu cầu 150 · áp dụng 100' && /Face|Khuôn mặt|Mặt/.test(ds[0].hang), JSON.stringify(ds));

  await act(async () => { ghiKepBopMat('p1', LAMBDA_60); });
  ds = dong();
  check('kẹp hình học, chưa thanh nào khác 0 ⇒ không dòng nào (không thanh nào «bị kẹp» ở tab này)', ds.length === 0, JSON.stringify(ds));
  params['reshape.jaw_length'] = 40;
  await ve();
  ds = dong();
  check('kẹp hình học ⇒ lý do dưới thanh khác 0 đầu tiên, KHÔNG có số thanh', ds.length === 1 && ds[0].text === 'Giữ 60% biên độ bóp mặt để ảnh không bị gấp nếp.' && !/yêu cầu|áp dụng/.test(ds[0].text), JSON.stringify(ds));
  await act(async () => { datHangCham('reshape.jaw_l'); });
  ds = dong();
  check('thanh vừa chạm (Jaw) nhận dòng lý do — vẫn đúng một dòng', ds.length === 1 && /^(Jaw|Hàm|Quai hàm)/.test(ds[0].hang.trim()), JSON.stringify(ds));
  await act(async () => { ghiKepBopMat('p1', CHAN); });
  ds = dong();
  check('bị chặn ⇒ câu chặn, không số', ds.length === 1 && ds[0].text === 'Khung này không bóp mặt: mức nào cũng làm ảnh gấp nếp.', JSON.stringify(ds));
  await act(async () => { ghiKepBopMat('p1', { ...KEP_DAI, ...LAMBDA_60 }); datHangCham('reshape.face_r'); });
  ds = dong();
  check('hai loại cùng một hàng ⇒ vẫn MỘT dòng gọn', ds.length === 1 && ds[0].text === 'Trái: yêu cầu 150 · áp dụng 100 · Giữ 60% biên độ bóp mặt để ảnh không bị gấp nếp.', JSON.stringify(ds));
  await act(async () => { useStore.setState({ photoId: 'p2' } as any); });
  check('ảnh khác đang mở ⇒ không dòng', dong().length === 0);
  await act(async () => { useStore.setState({ photoId: 'p1' } as any); });
  check('quay lại ảnh ⇒ dòng của nó trở lại', dong().length === 1);
  await act(async () => { ghiKepBopMat('p1', FLOW_100); });
  check('khung MỚI NHẤT không kẹp thấy được ⇒ dòng biến mất', dong().length === 0);
  const muaVe = useKepBopMat.getState();
  ghiKepBopMat('p1', FLOW_100);
  check('khung trùng nội dung không đổi trạng thái (không vẽ lại panel)', useKepBopMat.getState() === muaVe);
  params['reshape.head_yaw'] = 30;
  await act(async () => { ghiKepBopMat('p1', CONG_60); });
  await ve();
  ds = dong();
  check('KEP-04 · cổng Head Pose ⇒ ĐÚNG MỘT dòng, dưới hàng Head Pose khác 0, không số thanh',
    ds.length === 1 && ds[0].text === 'Giữ 60% góc xoay đầu để mặt không bị gấp nếp.' && /^(Left \/ Right|Quay trái \/ phải)/.test(ds[0].hang.trim()),
    JSON.stringify(ds));
  await act(async () => { datHangCham('reshape.head_roll'); });
  ds = dong();
  check('KEP-04 · thanh Head Pose vừa chạm (Tilt) nhận dòng', ds.length === 1 && /^(Tilt|Nghiêng)/.test(ds[0].hang.trim()), JSON.stringify(ds));
  await act(async () => { ghiKepBopMat('p1', CONG_100); });
  check('KEP-04 · khung mới cổng ×1,00 ⇒ dòng biến mất', dong().length === 0);
  delete params['reshape.head_yaw'];
  await act(async () => { root.unmount(); });

  console.log('KEP-03 · bộ điều phối thật — khung lỗi thời không ghi, khung mới nhất quyết định');
  useKepBopMat.setState({ photoId: null, kep: null, hang: null });
  const sched = createPreviewScheduler();
  const detach = attachPreviewScheduler(sched);
  const st = () => useStore.getState();
  st().addPhotos(['/tmp/kep/p1.JPG']);
  const p1 = st().photoIds[0];
  st().selectPhoto(p1);
  await cho(() => st().photos[p1]?.beforeUrl !== null && st().previewState.phase === 'idle');
  st().cancelPreview();

  let goc = hangGoi.length;
  st().setParam('reshape.face_l' as any, 50, 'commit');
  await cho(() => hangGoi.length >= goc + 1);
  st().cancelPreview();                        // khung A thành rác
  st().setParam('reshape.face_l' as any, 60, 'commit');
  hangGoi[goc].mo({ ...KEP_DAI, ...LAMBDA_60 }); // A về MUỘN, mang kẹp
  await cho(() => hangGoi.length >= goc + 2);    // A đã xử xong (nhả ô bay) ⇒ B mới được gửi
  check('khung lỗi thời mang kẹp về sau KHÔNG được ghi (đo TRƯỚC khi khung mới về)',
    useKepBopMat.getState().photoId === null && useKepBopMat.getState().kep === null,
    JSON.stringify(useKepBopMat.getState()));
  hangGoi[goc + 1].mo(FLOW_100);                // B mới nhất: không kẹp thấy được
  await cho(() => useKepBopMat.getState().photoId === p1);
  check('khung mới nhất (không kẹp thấy được) quyết định', useKepBopMat.getState().photoId === p1 && useKepBopMat.getState().kep === null);
  st().cancelPreview();

  goc = hangGoi.length;
  st().setParam('reshape.face_l' as any, 70, 'commit');
  await cho(() => hangGoi.length >= goc + 1);
  hangGoi[goc].mo(KEP_DAI);
  const coGhi = await cho(() => useKepBopMat.getState().kep !== null);
  check('đối chứng dương: khung nét mới nhất mang kẹp ⇒ được ghi cho đúng ảnh', coGhi && useKepBopMat.getState().kep?.dai['reshape.face_l']?.apDung === 100);
  st().cancelPreview();

  goc = hangGoi.length;
  st().setParam('reshape.face_l' as any, 80, 'commit');
  await cho(() => hangGoi.length >= goc + 1);
  hangGoi[goc].mo();
  const daXoa = await cho(() => useKepBopMat.getState().kep === null);
  check('khung nét kế không còn kẹp ⇒ trạng thái xoá (không cộng dồn)', daXoa);
  st().cancelPreview();

  goc = hangGoi.length;
  st().setParam('reshape.head_yaw' as any, 40, 'commit');
  await cho(() => hangGoi.length >= goc + 1);
  hangGoi[goc].mo(CONG_60);
  const coCong = await cho(() => useKepBopMat.getState().kep?.dau === 60);
  check('KEP-04 · bộ điều phối thật: khung nét mang cổng Head Pose ⇒ ghi `dau` 60 cho đúng ảnh', coCong && useKepBopMat.getState().photoId === p1);
  st().cancelPreview();
  detach?.();

  console.log(`\n${passed} qua · ${failed} trượt`);
  if (failed) throw new Error(`check:retouch:kep — ${failed} phép trượt`);
}
