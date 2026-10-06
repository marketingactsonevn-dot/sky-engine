/**
 * GATE «LEVELS XẾP CHỒNG + LEVELS ĐO TỪ ẢNH» — phần APP của HM-RT-11 + HM-RT-10. Phần engine (công thức
 * cũ trùng bit thân cũ, thứ tự bộ kênh → bộ chung, tự cân ba chế độ, ống hút ra xám đúng độ sáng, route) là
 * `engine/tests/test_levels_xep_chong.py`; cả hai đi chung lệnh `npm run check:retouch:levels`.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-levels.ts
 *
 *   LV-01  ĐỔI DẠNG (`chuanHoaLevels`) — dạng cũ `channel` = r/g/b ⇒ năm số về bộ kênh ấy, bộ chung đồng nhất; không
 *          có gì đổi ⇒ ĐÚNG đối tượng cũ; dạng cũ mà bộ kênh cùng tên đã chạm ⇒ để nguyên.
 *   LV-02  GHI LÁ `levels.*` (`writeParam`) trên dạng cũ ⇒ đổi dạng TRƯỚC khi ghi (thanh Gamma của bộ R sửa đúng bộ
 *          đang áp cho R); ghi đường khác không đụng Levels. Dán cộng / chỉnh đồng loạt / chép bảng tab cũng vậy.
 *   LV-03  NẠP PHIÊN / PRESET GIỮ NHÓM CON LỒNG (`mergeParams`) — bộ kênh Levels, dải HSL, bánh xe Grading, màu Makeup
 *          sống qua lưu → mở. ĐỐI CHỨNG: thân `mergeParams` cũ (chép làm thước) làm rơi cả bốn.
 *   LV-04  CỬA GHI MỘT BƯỚC (`useStore.applyLevels`) — một bước undo có nhãn; trùng số ⇒ không bước; đổi ảnh ⇒ không ghi.
 *   LV-05  TỰ CÂN (`chayLevelsTuDong`) — body đúng (params ĐÃ chuẩn hoá, chế độ, khổ nét); ghi cả nhóm; không vùng xám
 *          ⇒ lời nhắn; engine im ⇒ lời nhắn lỗi, không ghi.
 *   LV-06  ỐNG HÚT — cầm = TAT nhóm «levels» (khoá chéo ống hút WB); bấm–nhả ⇒ `/levels/pick` đúng loại điểm; ghi rồi
 *          NHẢ; ok:false ⇒ không ghi, vẫn cầm, lời nhắn; hai cú dồn ⇒ chỉ cú sau.
 *   LV-07  PANEL THẬT (`ColorPanel`) — ô Kênh là trạng thái phiên: RGB hiện bộ chung, R hiện bộ `r`; dạng cũ hiện ở
 *          đúng bộ kênh; dòng «Có bộ riêng ở kênh»; ba ống hút + ba nút tự động MỜ khi engine thiếu cờ; thanh TAT hiện
 *          màu ô ở đầu vào Levels.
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

/* ── ENGINE GIẢ — hai route Levels trả theo HÀNG ĐỢI; phép thử tự quyết lúc nào xong. */
type Hua = { url: string; body: any; xong: (kq: any) => void; hong: (e: any) => void };
const hangDoi: Hua[] = [];
let features: string[] = ['levelsAuto', 'levelsPick', 'tatPick'];
g.fetch = async (url: string, init?: any) => {
  const u = String(url);
  let body: any = {};
  if (u.includes('/levels/')) {
    const guiDi = JSON.parse(init?.body ?? '{}');
    body = await new Promise((xong, hong) => hangDoi.push({ url: u, body: guiDi, xong, hong }));
  } else if (u.includes('/health')) {
    body = { ok: true, features };
  }
  return {
    ok: true, status: 200, statusText: 'OK', headers: { get: () => 'application/json' },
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
const BO = { in_black: 0, in_white: 255, gamma: 1, out_black: 0, out_white: 255 };

/** The earlier `mergeParams` body, copied verbatim as the RULER for control LV-03. */
function mergeParamsCu(T: any, data: unknown): any {
  const out = T.defaultParams();
  if (typeof data !== 'object' || data === null) return out;
  const src = data as Record<string, unknown>;
  for (const gid of T.PARAM_GROUPS) {
    const patch = src[gid];
    if (typeof patch !== 'object' || patch === null) continue;
    const group = out[gid] as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
      if (!(key in group)) continue;
      const current = group[key];
      if (typeof current === 'number' && typeof value === 'number') group[key] = value;
      else if (typeof current === 'boolean' && typeof value === 'boolean') group[key] = value;
      else if (typeof current === 'string' && typeof value === 'string') group[key] = value;
    }
  }
  return out;
}

export async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const T = await import('../../src/lib/types');
  const L = await import('../../src/lib/levelsXepChong');
  const { congSectionValues, lanChinhSua } = await import('../../src/lib/danCong');
  const { THANH_CONG } = await import('../../src/lib/thanhCong.sinh');
  const { buildRetouchSessionDoc, parseRetouchSessionDoc } = await import('../../src/lib/sessionPersist');
  const { useToolStore } = await import('../../src/store/useToolStore');
  const { useStore } = await import('../../src/store/useStore');
  const tat = await import('../../src/store/tat');
  const { chayLevelsTuDong } = await import('../../src/store/levelsTuDong');
  const { stepLabel } = await import('../../src/components/HistoryPanel');
  const { setLang, translate } = await import('../../src/lib/i18n');
  setLang('vi');

  console.log('\n══ GATE LEVELS XẾP CHỒNG + ĐO TỪ ẢNH — HM-RT-11 + HM-RT-10 (app) ══');
  const TS = () => useToolStore.getState();
  const S = () => useStore.getState();
  const cu = (over: any = {}) => ({ ...T.defaultParams().levels, ...over });

  /* ── LV-01 · đổi dạng ───────────────────────────────────────────────────────────────────── */
  const lvCu = cu({ in_black: 12, gamma: 1.4, channel: 'r' });
  const c1 = L.chuanHoaLevels(lvCu);
  check('LV-01a dạng cũ channel=r ⇒ năm số về bộ r, bộ chung đồng nhất, channel rgb',
    c1.channel === 'rgb' && c1.r.in_black === 12 && c1.r.gamma === 1.4 && c1.in_black === 0 && c1.gamma === 1
      && J(c1.g) === J(BO) && J(c1.b) === J(BO), J(c1));
  const c2 = L.chuanHoaLevels(cu({ channel: 'g' }));
  check('LV-01b dạng cũ ĐỒNG NHẤT channel=g ⇒ chỉ đổi channel về rgb', c2.channel === 'rgb' && J(c2.g) === J(BO));
  const moi = T.defaultParams().levels;
  check('LV-01c không có gì đổi ⇒ ĐÚNG đối tượng cũ (không đẻ bước rỗng)', L.chuanHoaLevels(moi) === moi);
  const hai = cu({ in_black: 5, channel: 'b', b: { ...BO, gamma: 1.2 } });
  check('LV-01d dạng cũ mà bộ b cũng đã chạm ⇒ để nguyên (hai bộ nối tiếp không gộp được)', L.chuanHoaLevels(hai) === hai);
  check('LV-01e kênh có bộ riêng ⇒ `kenhDaChinh`', J(L.kenhDaChinh(lvCu)) === '["r"]' && J(L.kenhDaChinh(moi)) === '[]');

  /* ── LV-02 · ghi lá trên dạng cũ ────────────────────────────────────────────────────────── */
  const p0 = { ...T.defaultParams(), levels: lvCu };
  const p1 = T.writeParam(p0, 'levels.r.gamma' as any, 1.1);
  check('LV-02a ghi `levels.r.gamma` trên dạng cũ ⇒ đổi dạng rồi ghi: bộ r {in_black 12, gamma 1.1}, bộ chung đồng nhất',
    p1.levels.channel === 'rgb' && p1.levels.r.in_black === 12 && p1.levels.r.gamma === 1.1 && p1.levels.in_black === 0, J(p1.levels));
  const p2 = T.writeParam(p0, 'color.exposure' as any, 0.3);
  check('LV-02b ghi đường khác ⇒ nhóm Levels giữ NGUYÊN đối tượng (dạng cũ đứng yên, engine đọc đúng)', p2.levels === p0.levels);
  const lan = lanChinhSua(p0, 'levels.r.in_black', 0, 4);
  check('LV-02c chỉnh đồng loạt +4 ở bộ r trên ảnh dạng cũ ⇒ 12 + 4 = 16 (đọc trên dạng chuẩn)',
    lan.levels.r.in_black === 16 && lan.levels.in_black === 0, J(lan.levels.r));
  check('LV-02d chỉnh đồng loạt không đổi gì ⇒ ĐÚNG đối tượng cũ', lanChinhSua(p0, 'levels.r.in_black', 3, 3) === p0);
  const nguon = T.writeParam(T.defaultParams(), 'levels.r.in_black' as any, 6);
  const cong = congSectionValues(p0, 'color', T.pickSectionValues(nguon, 'color'));
  check('LV-02e dán CỘNG bộ r (+6) lên ảnh dạng cũ ⇒ 18 ở bộ r, không chồng bộ thứ hai',
    cong.levels.r.in_black === 18 && cong.levels.in_black === 0 && cong.levels.channel === 'rgb', J(cong.levels));
  const bang = T.pickSectionValues(p0, 'color');
  check('LV-02f chép bảng tab (preset / ⌘C) từ ảnh dạng cũ ⇒ bảng ở dạng chuẩn',
    bang['levels.channel'] === 'rgb' && (bang['levels.r'] as any).in_black === 12 && bang['levels.in_black'] === 0);
  check('LV-02g «thanh cộng được» có đủ 15 thanh của ba bộ kênh (bảng sinh từ panel)',
    (['r', 'g', 'b'] as const).every((k) => L.LEVELS_TRUONG.every((f) => THANH_CONG[`levels.${k}.${f}`])),
    J(THANH_CONG['levels.r.gamma']));
  const tatBody = tat.phanMauTat(p0 as any) as any;
  check('LV-02h params gửi engine (TAT + ống hút) mang Levels dạng chuẩn', tatBody.levels.channel === 'rgb' && tatBody.levels.r.in_black === 12);

  /* ── LV-03 · nạp phiên / preset giữ nhóm con lồng ────────────────────────────────────────── */
  const pp = T.defaultParams();
  pp.levels.r.gamma = 1.25;
  pp.hsl.red.saturation = 33;
  pp.grading.shadows.sat = 44;
  (pp as any).makeup.lips.color = [0.5, 0.2, 0.1];
  const doc = buildRetouchSessionDoc({
    photos: { '/l/a.jpg': { id: '/l/a.jpg', path: '/l/a.jpg', params: pp, rating: 0, cull: 'none' } as any },
    photoIds: ['/l/a.jpg'], photoId: '/l/a.jpg', selectedIds: [], section: 'color',
  });
  const ve = parseRetouchSessionDoc(JSON.stringify(doc)).photos[0].params as any;
  check('LV-03a lưu phiên → mở: bộ r Levels · HSL đỏ · Grading bóng · màu son còn nguyên',
    ve.levels.r.gamma === 1.25 && ve.hsl.red.saturation === 33 && ve.grading.shadows.sat === 44 && J(ve.makeup.lips.color) === '[0.5,0.2,0.1]',
    J({ r: ve.levels.r.gamma, hsl: ve.hsl.red.saturation, gr: ve.grading.shadows.sat, son: ve.makeup.lips.color }));
  const thuoc = mergeParamsCu(T, JSON.parse(JSON.stringify(pp)));
  check('LV-03b ĐỐI CHỨNG: thân mergeParams cũ làm rơi cả bốn (lỗi sống từ 19/08)',
    thuoc.levels.r.gamma === 1 && thuoc.hsl.red.saturation === 0 && thuoc.grading.shadows.sat === 0 && J(thuoc.makeup.lips.color) !== '[0.5,0.2,0.1]');
  const rac = T.mergeParams({ levels: { r: { gamma: 'x', in_black: 7, la: 1 } }, hsl: { red: 5 }, makeup: { lips: { color: [1, 'a', 0] } } }) as any;
  check('LV-03c lá sai kiểu / khoá lạ / mảng hỏng ⇒ bỏ, lá đúng kiểu nhận',
    rac.levels.r.gamma === 1 && rac.levels.r.in_black === 7 && !('la' in rac.levels.r) && J(rac.hsl.red) === J(T.defaultParams().hsl.red)
      && J(rac.makeup.lips.color) === J(T.defaultParams().makeup.lips.color), J(rac.levels.r));

  /* ── dựng ảnh ────────────────────────────────────────────────────────────────────────────── */
  await act(async () => {
    S().removeAllPhotos();
    S().addPhotos(['/l/1.jpg', '/l/2.jpg']);
    S().selectPhoto('/l/1.jpg');
  });
  const lv = () => S().photos[S().photoId as string].params.levels;
  const traKhiCo = async (kq: any, loi = false) => {
    for (let i = 0; i < 300 && !hangDoi.length; i += 1) await cho(1);
    const h = hangDoi.shift();
    if (loi) h?.hong(new Error('engine im')); else h?.xong(kq);
    await cho(0);
    return h;
  };
  const LV_MOI = { ...BO, channel: 'rgb', r: { ...BO, in_black: 9 }, g: { ...BO, in_white: 240 }, b: { ...BO, gamma: 1.1 } };

  /* ── LV-04 · cửa ghi một bước ──────────────────────────────────────────────────────────── */
  /* Lần chỉnh ĐẦU của một ảnh còn ghi thêm mốc «Open photo» — mồi một bước trước khi đếm. */
  await act(async () => { S().setParam('color.exposure' as any, 0.1, 'commit'); });
  const n0 = S().history.length;
  await act(async () => { S().applyLevels('/l/1.jpg', LV_MOI, 'levels auto'); });
  const buoc = S().history[S().historyIndex];
  check('LV-04a ghi cả nhóm = MỘT bước undo nhãn «levels auto» (bảng sử: «Levels tự động»)',
    S().history.length === n0 + 1 && buoc?.label === 'levels auto' && J(lv()) === J(LV_MOI)
      && stepLabel((s, v) => translate('vi', s, v), 'levels auto') === 'Levels tự động', `${n0}→${S().history.length}`);
  await act(async () => { S().applyLevels('/l/1.jpg', LV_MOI, 'levels auto'); S().applyLevels('/l/2.jpg', { ...LV_MOI, in_black: 3 }, 'levels picker'); });
  check('LV-04b trùng số ⇒ không bước; ảnh đã rời ⇒ không ghi', S().history.length === n0 + 1 && lv().in_black === 0);
  await act(async () => { S().undo(); });
  check('LV-04c ⌘Z ⇒ về mặc định', J(lv()) === J(T.defaultParams().levels));
  await act(async () => { S().undo(); });

  /* ── LV-05 · tự cân ────────────────────────────────────────────────────────────────────── */
  await act(async () => { S().setParam('levels.in_black' as any, 5, 'commit'); });
  await act(async () => {
    /* đặt dạng CŨ thẳng vào store (như một phiên / preset trước 24/09) */
    useStore.setState((s: any) => ({ photos: { ...s.photos, '/l/1.jpg': { ...s.photos['/l/1.jpg'], params: { ...s.photos['/l/1.jpg'].params, levels: lvCu } } } }));
  });
  hangDoi.length = 0;
  const cho1 = chayLevelsTuDong('mau_trung_tong');
  const h1 = await traKhiCo({ ok: true, cheDo: 'mau_trung_tong', levels: LV_MOI, matNa: 'phan-vung', nguon: 'phien', trungTinh: false });
  await act(async () => { await cho1; });
  check('LV-05a body: path, chế độ, khổ nét, Levels ĐÃ chuẩn hoá (không gửi nét cọ)',
    Boolean(h1 && h1.url.endsWith('/levels/auto') && h1.body.path === '/l/1.jpg' && h1.body.mode === 'mau_trung_tong'
      && h1.body.maxSize === S().previewNonce && h1.body.params.levels.channel === 'rgb' && h1.body.params.levels.r.in_black === 12
      && !('local' in h1.body.params)), J(h1?.body.params.levels));
  check('LV-05b ghi cả nhóm + lời nhắn «không vùng xám»', J(lv()) === J(LV_MOI) && TS().levelsNote?.ma === 'khong-trung-tinh' && !TS().levelsBan);
  const truoc = S().history.length;
  const cho2 = chayLevelsTuDong('mau');
  await traKhiCo(null, true);
  await act(async () => { await cho2; });
  check('LV-05c engine im ⇒ lời nhắn lỗi, KHÔNG ghi', S().history.length === truoc && TS().levelsNote?.ma === 'im' && !TS().levelsBan);

  /* ── LV-06 · ống hút ───────────────────────────────────────────────────────────────────── */
  tat.datLaiTat();
  hangDoi.length = 0;
  await act(async () => { TS().setWbPick(true); TS().setLevelsOngHut('xam'); });
  check('LV-06a cầm ống hút xám = TAT nhóm levels, nhả ống hút WB (khoá chéo)', TS().tat === 'levels' && TS().levelsOngHut === 'xam' && !TS().wbPick);
  await act(async () => { TS().setLevelsOngHut('den'); });
  check('LV-06b bấm loại khác khi đang cầm ⇒ đổi loại, vẫn cầm; bấm lại đúng loại ⇒ nhả',
    TS().tat === 'levels' && TS().levelsOngHut === 'den' && (TS().setLevelsOngHut('den'), TS().tat === null));
  await act(async () => { TS().setLevelsOngHut('xam'); });
  const n6 = S().history.length;
  tat.tatNhan({ x: 0.4, y: 0.6 }, { hue: false, lum: false });
  check('LV-06c nhấn chưa gửi gì (chấm lúc NHẢ tay)', hangDoi.length === 0);
  tat.tatNha();
  const LV_XAM = { ...LV_MOI, r: { ...LV_MOI.r, gamma: 0.93 } };
  const h6 = await traKhiCo({ ok: true, levels: LV_XAM, canhBao: [], mau: [0.5, 0.45, 0.4], nguon: 'phien' });
  await act(async () => { await cho(0); });
  check('LV-06d nhả ⇒ `/levels/pick` đúng điểm + loại «xam»; ghi MỘT bước «levels picker» rồi NHẢ công cụ',
    Boolean(h6 && h6.url.endsWith('/levels/pick') && h6.body.diem === 'xam' && h6.body.x === 0.4 && h6.body.y === 0.6 && h6.body.r === tat.TAT_R)
      && S().history.length === n6 + 1 && S().history[S().historyIndex]?.label === 'levels picker' && lv().r.gamma === 0.93 && TS().tat === null,
    J(h6?.body && { diem: h6.body.diem, x: h6.body.x }));
  await act(async () => { TS().setLevelsOngHut('xam'); });
  tat.tatNhan({ x: 0.1, y: 0.1 }, { hue: false, lum: false });
  tat.tatNha();
  await traKhiCo({ ok: false, lyDo: 'ngoai-dai' });
  await act(async () => { await cho(0); });
  check('LV-06e ok:false ⇒ không ghi, VẪN cầm, lời nhắn «ngoai-dai»',
    S().history.length === n6 + 1 && TS().tat === 'levels' && TS().levelsNote?.ma === 'ngoai-dai');
  tat.tatNhan({ x: 0.2, y: 0.2 }, { hue: false, lum: false });
  tat.tatNha();
  tat.tatNhan({ x: 0.3, y: 0.3 }, { hue: false, lum: false });
  tat.tatNha();
  for (let i = 0; i < 300 && hangDoi.length < 2; i += 1) await cho(1);
  const [cuT, sauT] = [hangDoi.shift()!, hangDoi.shift()!];
  sauT.xong({ ok: true, levels: { ...LV_XAM, in_black: 2 }, canhBao: [], mau: [0.5, 0.5, 0.5], nguon: 'phien' });
  await cho(0);
  cuT.xong({ ok: true, levels: { ...LV_XAM, in_black: 1 }, canhBao: [], mau: [0.5, 0.5, 0.5], nguon: 'phien' });
  await act(async () => { await cho(0); });
  check('LV-06f hai cú dồn ⇒ chỉ cú SAU được ghi', lv().in_black === 2, String(lv().in_black));

  /* ── LV-07 · panel thật ───────────────────────────────────────────────────────────────── */
  const { ColorPanel } = await import('../../src/components/panels/ColorPanel');
  const { TatBar } = await import('../../src/components/panels/TatNut');
  await act(async () => { TS().setTat(null); TS().setLevelsNote(null); TS().setLevelsKenh('rgb'); });
  let params: any = { ...T.defaultParams(), levels: lvCu };
  const ctx = {
    get: (p: string) => T.readParam(params, p as any),
    set: (p: string, v: any) => { params = T.writeParam(params, p as any, v); },
    openGroups: { levels: true },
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
  await act(async () => { useStore.setState({ health: { ok: true, features: ['levelsAuto', 'levelsPick', 'tatPick'] } as any }); });
  await dungLai();
  const nhom = () => host.querySelector('#group-body-levels') as HTMLElement | null;
  const thanh = (nhan: string) => nhom()?.querySelector(`input[type="range"][aria-label="${nhan}"]`) as HTMLInputElement | null;
  const nutKenh = (chu: string) => [...(nhom()?.querySelectorAll('button[aria-pressed]') ?? [])]
    .find((b) => (b.textContent ?? '').trim() === chu) as HTMLButtonElement | undefined;
  check('LV-07a nhóm Levels dựng được; ô RGB hiện bộ CHUNG của dạng cũ đã chuẩn hoá (Đen đầu vào 0)',
    !!nhom() && thanh('Đen đầu vào')?.value === '0', thanh('Đen đầu vào')?.value ?? '(không có thanh)');
  check('LV-07b dòng «Có bộ riêng ở kênh: R»', (nhom()?.querySelector('[data-levels-kenh-chinh]')?.textContent ?? '').includes('R'),
    nhom()?.querySelector('[data-levels-kenh-chinh]')?.textContent ?? '(không)');
  await act(async () => { nutKenh('R')?.click(); });
  check('LV-07c bấm «R» ⇒ năm thanh hiện bộ r (Đen đầu vào 12 · Gamma 1,4) — trạng thái phiên, params không đổi',
    TS().levelsKenh === 'r' && thanh('Đen đầu vào')?.value === '12' && Number(thanh('Độ gamma')?.value) === 1.4 && params.levels === lvCu,
    `${thanh('Đen đầu vào')?.value} · ${thanh('Độ gamma')?.value}`);
  const ongHut = () => [...host.querySelectorAll('button[data-levels-ong-hut]')] as HTMLButtonElement[];
  const tuDong = () => [...host.querySelectorAll('button[data-levels-auto]')] as HTMLButtonElement[];
  check('LV-07d ba ống hút đen · xám · trắng trên tiêu đề + ba nút tự động (đúng thứ tự engine)',
    J(ongHut().map((b) => b.dataset.levelsOngHut)) === J(L.LEVELS_ONG_HUT) && J(tuDong().map((b) => b.dataset.levelsAuto)) === J(L.LEVELS_AUTO_MODES)
      && ongHut().every((b) => !b.disabled) && tuDong().every((b) => !b.disabled));
  await act(async () => { ongHut()[1].click(); });
  check('LV-07e bấm ống hút xám ⇒ cầm (aria-pressed), thanh TAT hiện hướng dẫn «đặt điểm xám»',
    TS().tat === 'levels' && TS().levelsOngHut === 'xam' && ongHut()[1].getAttribute('aria-pressed') === 'true'
      && (nhom()?.textContent ?? '').includes('Bấm để đặt điểm xám'));
  await act(async () => { TS().setTat(null); });
  await act(async () => { useStore.setState({ health: { ok: true, features: ['tatPick'] } as any }); });
  await dungLai();
  check('LV-07f engine thiếu cờ levelsAuto/levelsPick ⇒ ba ống hút + ba nút MỜ kèm lý do',
    ongHut().every((b) => b.disabled && /cũ hơn|older/.test(b.title)) && tuDong().every((b) => b.disabled));
  await act(async () => { root.unmount(); });

  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  await act(async () => { TS().setLevelsOngHut('trang'); });
  await act(async () => {
    TS().setTatMau({ photoId: S().photoId as string, x: 0.5, y: 0.5,
      kq: { ok: true, truocLevels: [0.9, 0.8, 0.7], truocCurve: { rgb: [0, 0, 0], kenh: [0, 0, 0] }, truocHsl: [0, 0, 0], trongSo: [], dai: null, lab: [], nguon: 'phien', soPixel: 9 } as any });
    root2.render(React.createElement(TatBar, { nhom: 'levels' }));
  });
  check('LV-07g thanh TAT của Levels: màu ô ở đầu vào Levels (R 230 · G 204 · B 179) + «Bấm để đặt điểm trắng»',
    host2.querySelector('[data-tat-levels]')?.getAttribute('data-tat-levels') === '230,204,179'
      && (host2.textContent ?? '').includes('Bấm để đặt điểm trắng'), host2.textContent ?? '');
  await act(async () => { root2.unmount(); TS().setTat(null); });

  console.log(`\n  ${passed} đạt · ${failed} hỏng`);
  if (failed) throw new Error(`check:retouch:levels — ${failed} phép hỏng`);
}
