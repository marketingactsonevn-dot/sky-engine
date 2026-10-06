/**
 * GATE `check:retouch:luat-exif` — HM-RT-26: luật EXIF → preset tự áp khi nhập ảnh.
 *
 *   npm run check:retouch:luat-exif   (phần engine `engine/tests/test_exif_raw.py` chạy TRƯỚC, rồi file này)
 *
 * A · luật thuần (`lib/luatExif.ts`) — chứa/không phân biệt hoa thường · NFC↔NFD của thư mục tiếng Việt (có đối
 *     chứng dương: so thô thì trượt) · `re:` + regex hỏng không ném · seri TRÙNG hẳn · khoảng số · chỉ thư mục
 *     cha · CHỒNG theo thứ tự (cùng tab: luật sau thắng) · luật tắt/không preset/preset treo/tab không áp được ·
 *     đọc khoan dung · `apKeHoach` = MỘT đường với `applyTabPreset`.
 * B · store (engine GIẢ đếm từng `/exif`) — IDENTITY: không luật ⇒ 0 lượt `/exif`, params mặc định, không bước
 *     undo · có luật ⇒ đúng preset từng ảnh, MỘT bước undo cho cả lượt nhập, ⌘Z gỡ hết/⌘⇧Z áp lại · chỉ ảnh
 *     CHƯA ai chỉnh (đụng thanh lúc EXIF đang bay ⇒ bỏ ảnh đó) · engine không cờ `exifLo` / `/exif` hỏng ⇒ luật
 *     thư mục vẫn chạy, luật máy không đoán · chia lô 200 · phiên ghi/đọc tên luật · localStorage khoan dung.
 * C · giao diện — Config Hub Retouch › Mặc định có mục `luat-exif`: thêm · đặt tên · chọn preset · tắt · dời ·
 *     xoá hai nhịp · «Lấy từ ảnh đang mở»; chip «Luật: …» trên khung xem chỉ khi ảnh còn `dirty`; nhãn bước
 *     «exif rules» trong bảng Lịch sử.
 *
 * D · file thật — EXIF 4 RAW mẫu + mọi ảnh `Demo/` đọc bằng `retouch.exif.read`, đi qua store: 3 luật mẫu (seri máy
 *     phụ · ISO ≥ 3200 · thư mục tiếng Việt) ⇒ 100% ảnh đúng preset, ảnh máy chính không nhận preset máy phụ.
 *
 * NO MILLISECOND ASSERTIONS (§P-9 of `docs/BAY-CHUNG.md`): timings are only PRINTED.
 */
import { moMoiTruong, bamTrai, goInput } from '../cut/dom-that';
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
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:luat';
g.URL.revokeObjectURL = () => {};

/* ── ENGINE GIẢ ─────────────────────────────────────────────────────────────────────────────────── */
const goiExif: string[][] = [];
let coExifLo = true;
let hongExif = false;
let giuExif: Promise<void> | null = null;
let exifTheo: Record<string, any> = {};
let presetsGia: any[] = [];
const traJson = (status: number, body: unknown) => ({
  ok: status < 400, status, statusText: status < 400 ? 'OK' : 'ERR', headers: { get: () => null },
  json: async () => body, text: async () => JSON.stringify(body), blob: async () => ({ size: 1, type: 'image/jpeg' }),
  arrayBuffer: async () => new ArrayBuffer(0), body: null,
});
g.fetch = async (url: any, init?: any) => {
  const u = String(url);
  if (u.endsWith('/exif')) {
    const body = JSON.parse(String(init?.body ?? '{}'));
    goiExif.push(body.paths);
    if (giuExif) await giuExif;
    if (hongExif) return traJson(500, { error: 'hỏng' });
    return traJson(200, { items: body.paths.map((p: string) => ({ path: p, exif: exifTheo[p] ?? {} })) });
  }
  if (u.endsWith('/presets')) return traJson(200, { presets: presetsGia, dir: '/tmp/presets' });
  if (u.endsWith('/health')) return traJson(200, { ok: true, features: coExifLo ? ['exifLo'] : [], missing: [] });
  if (u.endsWith('/thumb')) return traJson(200, {});
  return traJson(404, { error: 'không có' });
};
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}
const nghi = () => new Promise((r) => setTimeout(r, 0));
async function cho(dk: () => boolean, lan = 3000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) { if (dk()) return true; await nghi(); }
  return dk();
}
const J = (x: unknown) => JSON.stringify(x);

export async function main() {
  const T = await import('../../src/lib/types');
  const L = await import('../../src/lib/luatExif');
  const { useStore } = await import('../../src/store/useStore');
  const { useLuatExifStore } = await import('../../src/store/useLuatExifStore');
  const sp = await import('../../src/lib/sessionPersist');
  const { setBaseUrl } = await import('../../src/lib/api');
  setBaseUrl('http://127.0.0.1:9');
  const st = () => useStore.getState();
  const lu = () => useLuatExifStore.getState();

  /* Bốn preset thật theo đúng khuôn `pickSectionValues` — cùng thứ nút «Lưu preset» của tab ghi. */
  const voi = (sua: (p: any) => void) => { const p = T.defaultParams(); sua(p); return p; };
  const P_PHU = { id: 'color/can-may-phu.json', name: 'Cân máy phụ', section: 'color', created: '', values: T.pickSectionValues(voi((p) => { p.color.temperature = 14; p.color.tint = -6; }), 'color') };
  const P_NHIEU = { id: 'color/khu-nhieu.json', name: 'Khử nhiễu', section: 'color', created: '', values: T.pickSectionValues(voi((p) => { p.noise.luminance = 40; }), 'color') };
  const P_DA = { id: 'portrait/min-da.json', name: 'Mịn da', section: 'portrait', created: '', values: T.pickSectionValues(voi((p) => { p.skin.skin_softening = 30; }), 'portrait') };
  const P_LUT = { id: 'lut/nang.json', name: 'Nắng', section: 'lut', created: '', values: T.pickSectionValues(voi((p) => { p.color.lut_path = '/luts/nang.cube'; p.color.lut_amount = 70; }), 'lut') };
  const P_DESIGN = { id: 'design/x.json', name: 'X', section: 'design', created: '', values: {} };
  presetsGia = [P_PHU, P_NHIEU, P_DA, P_LUT, P_DESIGN];

  const NGOAI_NFD = 'Ngoại cảnh'.normalize('NFD');
  const luat = (id: string, ten: string, dk: any, presetIds: string[], bat = true) => ({ id, ten, bat, dieuKien: dk, presetIds });
  const R_PHU = luat('phu', 'Máy phụ', { seri: '052011000679' }, [P_PHU.id]);
  const R_ISO = luat('iso', 'ISO cao', { isoTu: 3200 }, [P_NHIEU.id, P_DA.id]);
  const R_NGOAI = luat('ngoai', 'Ngoại cảnh', { thuMuc: 'ngoại cảnh' }, [P_LUT.id]);

  /* ═══ A · LUẬT THUẦN ═════════════════════════════════════════════════════════════════════════ */
  console.log('A · luật thuần');
  {
    const k = (dk: any, ex: any, duong = '/anh/a.jpg') => L.luatKhop(luat('x', 'x', dk, ['p']), ex, duong);
    check('A1 máy: CHỨA, không phân biệt hoa thường', k({ mayAnh: 'r5M2' }, { camera: 'Canon EOS R5m2' }) && !k({ mayAnh: 'R6' }, { camera: 'Canon EOS R5m2' }));
    const duongNfd = `/Volumes/The/${NGOAI_NFD}/IMG_1.CR3`;
    check('A2 thư mục tiếng Việt NFD (macOS) khớp luật gõ NFC', k({ thuMuc: 'Ngoại cảnh' }, {}, duongNfd));
    check('A2′ ĐỐI CHỨNG: so thô không chuẩn hoá thì TRƯỢT (lý do phải NFC)', !duongNfd.toLowerCase().includes('ngoại cảnh'));
    check('A3 `re:` là regex không phân biệt hoa thường', k({ mayAnh: 're:^canon eos r5' }, { camera: 'Canon EOS R5m2' }) && !k({ mayAnh: 're:^eos' }, { camera: 'Canon EOS R5m2' }));
    let nem = false;
    try { k({ mayAnh: 're:([' }, { camera: 'Canon' }); } catch { nem = true; }
    check('A3′ regex hỏng ⇒ không khớp, không ném', !nem && !k({ mayAnh: 're:([' }, { camera: '([' }) && L.regexCua('re:([') === null);
    check('A4 seri TRÙNG hẳn (1234 ≠ 51234), bỏ khoảng trắng', !k({ seri: '1234' }, { serial: '51234' }) && k({ seri: ' 51234 ' }, { serial: '51234' }) && !k({ seri: '51234' }, {}));
    check('A5 khoảng ISO ≥ 3200: 3200 ✓ · 6400 ✓ · 1600 ✗ · thiếu ISO ✗',
      k({ isoTu: 3200 }, { iso: 3200 }) && k({ isoTu: 3200 }, { iso: 6400 }) && !k({ isoTu: 3200 }, { iso: 1600 }) && !k({ isoTu: 3200 }, {}));
    check('A5′ khoảng f 1.2–2.8 và tiêu cự ≤ 50', k({ fTu: 1.2, fDen: 2.8 }, { aperture: 2.8 }) && !k({ fTu: 1.2, fDen: 2.8 }, { aperture: 4 })
      && k({ tieuCuDen: 50 }, { focal_mm: 35 }) && !k({ tieuCuDen: 50 }, { focal_mm: 85 }));
    check('A6 thư mục so với THƯ MỤC CHA, không với tên file', !k({ thuMuc: 'Ngoại cảnh' }, {}, '/anh/Ngoại cảnh.jpg'));
    check('A6′ luật không điều kiện ⇒ khớp mọi ảnh', k({}, {}));

    const ex = { serial: '052011000679', iso: 6400 };
    const duong = `/the/${NGOAI_NFD}/a.jpg`;
    const kh = L.keHoachLuat([R_PHU, R_ISO, R_NGOAI], presetsGia, ex, duong);
    const theoTab = Object.fromEntries(kh.buoc.map((b) => [b.section, b.presetId]));
    check('A7 CHỒNG: cùng tab Màu luật SAU thắng (ISO cao đè Máy phụ), khác tab cộng dồn',
      theoTab.color === P_NHIEU.id && theoTab.portrait === P_DA.id && theoTab.lut === P_LUT.id && kh.buoc.length === 3, J(theoTab));
    check('A7′ chip chỉ kể luật CÒN góp ít nhất một tab', J(kh.tenLuat) === J(['ISO cao', 'Ngoại cảnh']), J(kh.tenLuat));
    const kh2 = L.keHoachLuat([R_ISO, R_PHU], presetsGia, ex, duong);
    check('A7″ đảo thứ tự ⇒ Máy phụ thắng tab Màu', kh2.buoc.find((b) => b.section === 'color')?.presetId === P_PHU.id);
    const kh3 = L.keHoachLuat([
      { ...R_PHU, bat: false },
      luat('rong', 'Rỗng', {}, []),
      luat('treo', 'Treo', {}, ['color/da-xoa.json', P_DESIGN.id]),
    ], presetsGia, ex, duong);
    check('A8 luật tắt / không preset / preset treo / tab không áp được ⇒ không bước nào', kh3.buoc.length === 0 && kh3.tenLuat.length === 0);

    const tay = T.applySectionValues(T.applySectionValues(T.defaultParams(), 'color', P_NHIEU.values), 'portrait', P_DA.values);
    const ap = L.apKeHoach(T.defaultParams(), kh.buoc.filter((b) => b.section !== 'lut'));
    check('A9 apKeHoach = chuỗi applySectionValues (một đường với preset tab)', T.paramsEqual(ap, tay));

    const loc = L.locDsLuat([null, 5, { id: 'a', ten: '  A ', dieuKien: { isoTu: 'x', seri: 12, thuMuc: 'T' }, presetIds: ['p', 'p', 3] }, { id: 'a' }, { ten: 'không id' }]);
    check('A10 đọc khoan dung: mục hỏng/trùng id bị bỏ, số lạ ⇒ null, preset trùng gộp, `bat` mặc định bật',
      loc.length === 1 && loc[0].bat && loc[0].dieuKien.isoTu === null && loc[0].dieuKien.seri === undefined
      && loc[0].dieuKien.thuMuc === 'T' && J(loc[0].presetIds) === J(['p']), J(loc));
    check('A10′ trần 50 luật', L.locDsLuat(Array.from({ length: 80 }, (_, i) => ({ id: `r${i}` }))).length === L.TOI_DA_LUAT);
    check('A10″ không phải mảng ⇒ []', L.locDsLuat({ a: 1 }).length === 0 && L.locDsLuat('x').length === 0);
  }

  /* ═══ B · STORE ══════════════════════════════════════════════════════════════════════════════ */
  console.log('B · store');
  await st().checkHealth();
  await st().loadPresets();
  const lamSach = () => {
    useStore.setState({ photos: {}, photoIds: [], photoId: null, selectedIds: [], history: [], historyIndex: -1 });
    goiExif.length = 0;
  };
  const cacAnh = (n: number, thuMuc = '/the/Studio') => Array.from({ length: n }, (_, i) => `${thuMuc}/IMG_${String(i).padStart(4, '0')}.JPG`);
  const TIMEOUT = 4000;
  {
    // B1 · IDENTITY — không luật
    lu().datDs([]);
    lamSach();
    const ds = cacAnh(3);
    st().addPhotos(ds);
    for (let i = 0; i < 30; i += 1) await nghi();
    const photos = ds.map((p) => st().photos[p]);
    check('B1 IDENTITY: không luật ⇒ 0 lượt /exif, params mặc định, 0 bước undo, không trường luatExif',
      goiExif.length === 0 && st().history.length === 0 && photos.every((p) => T.paramsEqual(p.params, T.defaultParams()) && !('luatExif' in p) && !p.dirty),
      `exif=${goiExif.length} · lịch sử=${st().history.length}`);
    // Luật TẮT hoặc thiếu preset cũng là «không luật hiệu lực».
    lu().datDs([{ ...R_PHU, bat: false }, luat('rong', 'Rỗng', {}, [])]);
    st().addPhotos(cacAnh(2, '/the/Khac'));
    for (let i = 0; i < 30; i += 1) await nghi();
    check('B1′ luật tắt / chưa chọn preset ⇒ vẫn 0 lượt /exif', goiExif.length === 0);
    // Chỉ luật THƯ MỤC còn bật (luật seri bị tắt) ⇒ không cần EXIF ⇒ không hỏi engine, vẫn áp được.
    lamSach();
    lu().datDs([{ ...R_PHU, bat: false }, R_NGOAI]);
    const a = `/the/${NGOAI_NFD}/Q_0001.JPG`;
    exifTheo = { [a]: { serial: '052011000679' } };
    st().addPhotos([a]);
    await cho(() => st().history.length > 0, TIMEOUT);
    check('B1″ chỉ luật thư mục còn bật ⇒ 0 lượt /exif, luật thư mục áp, luật tắt không áp',
      goiExif.length === 0 && J(st().photos[a].luatExif) === J(['Ngoại cảnh']) && st().photos[a].params.color.temperature === 0,
      `exif=${goiExif.length} · ${J(st().photos[a].luatExif)}`);
  }
  {
    // B2 · có luật — hai thân máy, ISO, thư mục
    lamSach();
    lu().datDs([R_PHU, R_ISO, R_NGOAI]);
    const pChinh = '/the/Studio/C_0001.JPG';
    const pPhu = '/the/Studio/P_0001.JPG';
    const pIso = '/the/Studio/C_0002.JPG';
    const pNgoai = `/the/${NGOAI_NFD}/C_0003.JPG`;
    const pPhuNgoaiIso = `/the/${NGOAI_NFD}/P_0002.JPG`;
    const pKhongExif = '/the/Studio/scan.png';
    exifTheo = {
      [pChinh]: { camera: 'Canon EOS R5m2', serial: '155802403200', iso: 1250 },
      [pPhu]: { camera: 'Canon EOS-1D X Mark II', serial: '052011000679', iso: 250 },
      [pIso]: { camera: 'Canon EOS R5m2', serial: '155802403200', iso: 6400 },
      [pNgoai]: { camera: 'Canon EOS R5m2', serial: '155802403200', iso: 400 },
      [pPhuNgoaiIso]: { camera: 'Canon EOS-1D X Mark II', serial: '052011000679', iso: 3200 },
    };
    const ds = [pChinh, pPhu, pIso, pNgoai, pPhuNgoaiIso, pKhongExif];
    st().addPhotos(ds);
    useStore.setState({ photoId: pPhu });
    const xong = await cho(() => st().history.length > 0, TIMEOUT);
    const mong: Record<string, any> = {
      [pChinh]: T.defaultParams(),
      [pPhu]: T.applySectionValues(T.defaultParams(), 'color', P_PHU.values),
      [pIso]: T.applySectionValues(T.applySectionValues(T.defaultParams(), 'color', P_NHIEU.values), 'portrait', P_DA.values),
      [pNgoai]: T.applySectionValues(T.defaultParams(), 'lut', P_LUT.values),
      [pPhuNgoaiIso]: T.applySectionValues(T.applySectionValues(T.applySectionValues(T.defaultParams(), 'color', P_NHIEU.values), 'portrait', P_DA.values), 'lut', P_LUT.values),
      [pKhongExif]: T.defaultParams(),
    };
    const dung = ds.filter((p) => T.paramsEqual(st().photos[p].params, mong[p]));
    check('B2 mỗi ảnh nhận ĐÚNG bộ preset theo luật (6/6, gồm ảnh không EXIF và ảnh không khớp giữ mặc định)',
      xong && dung.length === ds.length, `${dung.length}/${ds.length}`);
    check('B2′ MỘT lượt /exif cho đúng 6 ảnh vừa nhập', goiExif.length === 1 && J(goiExif[0]) === J(ds), J(goiExif.map((x) => x.length)));
    const h = st().history;
    const buocLuat = h.filter((e: any) => e.label === 'exif rules');
    check('B2″ MỘT bước undo «exif rules» mang đúng 4 ảnh đã đổi', buocLuat.length === 1 && buocLuat[0].batch?.length === 4, `${h.map((e: any) => `${e.label}:${e.batch?.length ?? 1}`).join(' ')}`);
    check('B2‴ tên luật ghi đúng ảnh, ảnh không đổi không mang trường',
      J(st().photos[pPhu].luatExif) === J(['Máy phụ']) && J(st().photos[pPhuNgoaiIso].luatExif) === J(['ISO cao', 'Ngoại cảnh'])
      && st().photos[pChinh].luatExif === undefined && st().photos[pKhongExif].luatExif === undefined,
      J(ds.map((p) => st().photos[p].luatExif ?? null)));
    // ⌘Z / ⌘⇧Z
    st().undo();
    const veMacDinh = ds.every((p) => T.paramsEqual(st().photos[p].params, T.defaultParams()) && !st().photos[p].dirty);
    check('B3 ⌘Z gỡ luật khỏi CẢ lượt nhập (mọi ảnh về mặc định, `dirty` tắt ⇒ chip tắt)', veMacDinh);
    st().redo();
    check('B3′ ⌘⇧Z áp lại đúng', ds.every((p) => T.paramsEqual(st().photos[p].params, mong[p])));
    // Ảnh đã có trong phiên nạp lại ⇒ không làm gì
    goiExif.length = 0;
    st().addPhotos([pPhu]);
    for (let i = 0; i < 30; i += 1) await nghi();
    check('B4 nạp lại ảnh đã có trong phiên ⇒ 0 lượt /exif, không bước mới', goiExif.length === 0 && st().history.filter((e: any) => e.label === 'exif rules').length === 1);
  }
  {
    // B4′ · đụng thanh trên ảnh lúc EXIF còn đang bay ⇒ ảnh đó bị bỏ
    lamSach();
    lu().datDs([R_PHU]);
    const a = '/the/Studio/P_0100.JPG';
    const b = '/the/Studio/P_0101.JPG';
    exifTheo = { [a]: { serial: '052011000679' }, [b]: { serial: '052011000679' } };
    let mo!: () => void;
    giuExif = new Promise<void>((r) => { mo = r; });
    st().addPhotos([a, b]);
    await cho(() => goiExif.length === 1, TIMEOUT);
    useStore.setState({ photoId: a });
    st().setParam('color.exposure', 0.5, 'commit');
    await nghi();
    mo();
    giuExif = null;
    await cho(() => st().history.some((e: any) => e.label === 'exif rules'), TIMEOUT);
    check('B4″ ảnh bị chỉnh tay trong lúc chờ EXIF ⇒ KHÔNG bị luật đè; ảnh kia vẫn nhận',
      st().photos[a].params.color.exposure === 0.5 && st().photos[a].params.color.temperature === 0 && !st().photos[a].luatExif
      && st().photos[b].params.color.temperature === 14,
      `a.temp=${st().photos[a].params.color.temperature} b.temp=${st().photos[b].params.color.temperature}`);
  }
  {
    // B5 · engine không cờ `exifLo` ⇒ không hỏi; luật thư mục vẫn chạy
    lamSach();
    coExifLo = false;
    await st().checkHealth();
    lu().datDs([R_PHU, R_NGOAI]);
    const a = `/the/${NGOAI_NFD}/P_0200.JPG`;
    exifTheo = { [a]: { serial: '052011000679' } };
    st().addPhotos([a]);
    await cho(() => st().history.length > 0, TIMEOUT);
    check('B5 engine cũ (không `exifLo`) ⇒ 0 lượt /exif; luật THƯ MỤC vẫn áp, luật seri không đoán',
      goiExif.length === 0 && J(st().photos[a].luatExif) === J(['Ngoại cảnh']) && st().photos[a].params.color.temperature === 0);
    coExifLo = true;
    await st().checkHealth();
    // B6 · /exif hỏng
    lamSach();
    hongExif = true;
    const b = `/the/${NGOAI_NFD}/P_0201.JPG`;
    exifTheo = { [b]: { serial: '052011000679' } };
    st().addPhotos([b]);
    await cho(() => st().history.length > 0, TIMEOUT);
    check('B6 /exif trả 500 ⇒ không ném, luật thư mục vẫn áp, luật seri không khớp',
      goiExif.length === 1 && J(st().photos[b].luatExif) === J(['Ngoại cảnh']) && st().photos[b].params.color.temperature === 0);
    hongExif = false;
  }
  {
    // B7 · chia lô 200
    lamSach();
    lu().datDs([R_PHU]);
    exifTheo = {};
    const ds = cacAnh(450, '/the/Lon');
    for (const p of ds.slice(0, 10)) exifTheo[p] = { serial: '052011000679' };
    const t0 = performance.now();
    st().addPhotos(ds);
    await cho(() => st().history.length > 0, TIMEOUT * 3);
    const ms = performance.now() - t0;
    check('B7 450 ảnh ⇒ 3 lượt /exif (200·200·50), đúng thứ tự, 10 ảnh khớp', J(goiExif.map((x) => x.length)) === J([200, 200, 50])
      && J(goiExif.flat()) === J(ds) && Object.values(st().photos).filter((p: any) => p.luatExif).length === 10,
      `${J(goiExif.map((x) => x.length))} · ${ms.toFixed(0)} ms (engine giả, gồm loadThumbs)`);
  }
  {
    // B8 · phiên ghi/đọc
    lamSach();
    lu().datDs([R_PHU]);
    const a = '/the/Studio/P_0300.JPG';
    exifTheo = { [a]: { serial: '052011000679' } };
    st().addPhotos([a]);
    await cho(() => st().history.length > 0, TIMEOUT);
    const doc = sp.buildRetouchSessionDoc(st());
    const lai = sp.parseRetouchSessionDoc(J(doc));
    check('B8 phiên ghi/đọc giữ tên luật; không có seri/EXIF nào trong file phiên',
      J(lai.photos[0].luatExif) === J(['Máy phụ']) && !/serial|052011000679|"exif"/.test(J(doc)), J(lai.photos[0].luatExif));
    const cu = JSON.parse(J(doc));
    delete cu.photos[0].luatExif;
    const rac = JSON.parse(J(doc));
    rac.photos[0].luatExif = 'không phải mảng';
    check('B8′ file cũ (không khoá) đọc được; khoá sai kiểu ⇒ bỏ trường, không bỏ ảnh',
      sp.parseRetouchSessionDoc(J(cu)).photos[0].luatExif === undefined && sp.parseRetouchSessionDoc(J(rac)).photos.length === 1
      && sp.parseRetouchSessionDoc(J(rac)).photos[0].luatExif === undefined);
    lamSach();
    st().restoreSession(lai as any);
    check('B8″ khôi phục phiên ⇒ Photo.luatExif trở lại', J(st().photos[a]?.luatExif) === J(['Máy phụ']));
    // B9 · localStorage
    lu().datDs([R_PHU, R_ISO]);
    const raw = g.localStorage.getItem(L.LUAT_EXIF_KEY);
    check('B9 danh sách luật ghi localStorage và đọc lại đúng', J(L.docLuatExif()) === J(lu().ds) && !!raw);
    g.localStorage.setItem(L.LUAT_EXIF_KEY, '{hỏng');
    check('B9′ bản ghi hỏng ⇒ [] (hành vi cũ), không ném', L.docLuatExif().length === 0);
    lu().doiCho('iso', -1);
    check('B9″ dời luật lên ⇒ thứ tự đổi và ghi xuống', J(L.docLuatExif().map((l) => l.id)) === J(['iso', 'phu']));
  }
  {
    // B10 · giá phần app: lập kế hoạch + áp cho 300 ảnh (không tính mạng)
    const ds = [R_PHU, R_ISO, R_NGOAI];
    const t0 = performance.now();
    for (let i = 0; i < 300; i += 1) {
      const kh = L.keHoachLuat(ds, presetsGia, { serial: i % 2 ? '052011000679' : 'x', iso: i % 3 ? 400 : 6400 }, `/the/${i % 5 ? 'Studio' : NGOAI_NFD}/a${i}.jpg`);
      L.apKeHoach(T.defaultParams(), kh.buoc);
    }
    console.log(`  · B10 kế hoạch + áp 300 ảnh: ${(performance.now() - t0).toFixed(1)} ms (in ra, không khẳng định)`);
  }

  /* ═══ D · FILE THẬT — cách đo của đặc tả: 3 luật mẫu trên ảnh của 2 thân máy ═════════════════════
     EXIF đọc bằng CHÍNH `retouch.exif.read` (hàm route `/exif` gọi) trên 4 RAW mẫu (`engine/bench/raw`) + mọi
     ảnh trong `Demo/` (R5m2 seri 155802403200 · 1D X II seri 052011000679 · ảnh không EXIF), rồi đi QUA STORE
     (`addPhotos` → `apLuatExifKhiNhap`) như lúc Boss kéo thả. Kỳ vọng dựng ĐỘC LẬP bằng vị từ thẳng trên số liệu
     (seri ===, ISO ≥ 3200, đường dẫn NFC chứa tên thư mục) — không gọi `luatKhop`. Thư mục «Ảnh Raw demo» là tên
     tiếng Việt THẬT trên đĩa — đo 24/09 nó ở dạng NFC, nên nhánh NFD chỉ được phủ bằng chuỗi tổng hợp ở A2.
     Chỉ CÓ MỘT thân R5m2 trong kho mẫu: «hai thân CÙNG đời khác seri» chỉ phủ ở B2 (EXIF giả). Thiếu file ⇒ ĐỎ. */
  console.log('D · file thật');
  {
    const { execFileSync } = await import('node:child_process');
    const path = await import('node:path');
    const engine = path.resolve(process.cwd(), '../engine');
    const maPy = [
      'import json, os, sys',
      'sys.path.insert(0, sys.argv[1])',
      'from retouch import exif',
      'goc = os.path.join(os.path.dirname(sys.argv[1]), "Demo")',
      'ds = [os.path.join(sys.argv[1], "bench", "raw", t) for t in ("canon_m50.CR3", "canon40d.CR2", "nikon.NEF", "sony_a7m3.ARW")]',
      'for d, _, fs in os.walk(goc, followlinks=True):',
      '    ds += [os.path.join(d, f) for f in sorted(fs) if f.lower().endswith((".jpg", ".jpeg", ".png", ".tif", ".tiff"))]',
      'print(json.dumps([{"path": p, "exif": exif.read(p)} for p in ds if os.path.isfile(p)]))',
    ].join('\n');
    let that: { path: string; exif: any }[] = [];
    try {
      that = JSON.parse(execFileSync(path.join(engine, '.venv/bin/python'), ['-c', maPy, engine], { encoding: 'utf8', maxBuffer: 1 << 24 }));
    } catch (e) {
      check('D0 đọc EXIF file thật qua engine/.venv', false, String(e).slice(0, 200));
    }
    const R_THU_MUC = luat('raw-demo', 'Thư mục demo', { thuMuc: 'Ảnh Raw demo' }, [P_LUT.id]);
    lamSach();
    lu().datDs([R_PHU, R_ISO, R_THU_MUC]);
    exifTheo = Object.fromEntries(that.map((x) => [x.path, x.exif]));
    const ds = that.map((x) => x.path);
    st().addPhotos(ds);
    await cho(() => st().history.some((e: any) => e.label === 'exif rules'), TIMEOUT * 3);
    const nfc = (x: string) => x.normalize('NFC').toLowerCase();
    let dung = 0;
    const dem = { phu: 0, iso: 0, thuMuc: 0, chinhR5: 0, chinhR5NhanPhu: 0 };
    for (const x of that) {
      const laPhu = x.exif.serial === '052011000679';
      const isoCao = typeof x.exif.iso === 'number' && x.exif.iso >= 3200;
      const trongThuMuc = nfc(x.path.slice(0, x.path.lastIndexOf('/'))).includes(nfc('Ảnh Raw demo'));
      let mongDoi = T.defaultParams();
      if (isoCao) mongDoi = T.applySectionValues(T.applySectionValues(mongDoi, 'color', P_NHIEU.values), 'portrait', P_DA.values);
      else if (laPhu) mongDoi = T.applySectionValues(mongDoi, 'color', P_PHU.values);
      if (trongThuMuc) mongDoi = T.applySectionValues(mongDoi, 'lut', P_LUT.values);
      if (T.paramsEqual(st().photos[x.path]?.params, mongDoi)) dung += 1;
      dem.phu += laPhu ? 1 : 0; dem.iso += isoCao ? 1 : 0; dem.thuMuc += trongThuMuc ? 1 : 0;
      if (x.exif.serial === '155802403200') {
        dem.chinhR5 += 1;
        if (st().photos[x.path]?.params.color.temperature === 14) dem.chinhR5NhanPhu += 1;
      }
    }
    check('D1 mọi ảnh thật nhận ĐÚNG bộ preset của 3 luật mẫu (100%)', that.length >= 80 && dung === that.length,
      `${dung}/${that.length} · máy phụ ${dem.phu} · ISO≥3200 ${dem.iso} · thư mục ${dem.thuMuc}`);
    check('D2 hai thân máy: ảnh máy chính (R5m2) KHÔNG nhận preset máy phụ; máy phụ + ISO + thư mục đều có ≥ 1 ảnh khớp',
      dem.chinhR5 >= 50 && dem.chinhR5NhanPhu === 0 && dem.phu >= 1 && dem.iso >= 1 && dem.thuMuc >= 50,
      `R5m2 ${dem.chinhR5} ảnh, nhận nhầm ${dem.chinhR5NhanPhu}`);
    check('D3 một lượt nhập thật = MỘT bước undo', st().history.filter((e: any) => e.label === 'exif rules').length === 1);
  }

  /* ═══ C · GIAO DIỆN ══════════════════════════════════════════════════════════════════════════ */
  console.log('C · giao diện');
  const React = await import('react');
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { ControlCenter } = await import('../../src/components/ControlCenter');
  const { ChipLuatExif } = await import('../../src/components/ChipLuatExif');
  const { setLang, getLang } = await import('../../src/lib/i18n');
  const langGoc = getLang();
  await act(async () => { setLang('vi'); });
  lu().datDs([]);
  lamSach();
  const anh = '/the/Studio/P_0400.JPG';
  exifTheo = { [anh]: { camera: 'Canon EOS-1D X Mark II', serial: '052011000679', lens: 'RF100mm F2.8 L MACRO IS USM' } };
  st().addPhotos([anh]);
  useStore.setState({ photoId: anh });
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(ControlCenter as any, { open: true, onClose: () => {}, workspace: 'retouch', ipd: 100, onSaved: () => {} }));
  });
  const nutTheoChu = (chu: string) => [...host.querySelectorAll('button')].find((b: any) => (b.textContent ?? '').trim() === chu) as HTMLButtonElement | undefined;
  const tabMacDinh = nutTheoChu('Mặc định');
  await act(async () => { tabMacDinh?.click(); });
  const muc = host.querySelector('[data-hub-muc="luat-exif"]');
  check('C1 Config Hub Retouch › Mặc định có mục «Tự áp preset khi nhập ảnh»', !!tabMacDinh && !!muc && (muc.textContent ?? '').includes('Tự áp preset khi nhập ảnh'));
  const nutThem = host.querySelector('[data-them-luat]') as HTMLButtonElement | null;
  await act(async () => { if (nutThem) bamTrai(win, nutThem); });
  await act(async () => { await nghi(); });
  check('C2 «Thêm luật» ⇒ một luật + form mở sẵn', lu().ds.length === 1 && !!host.querySelector(`[data-luat-form="${lu().ds[0]?.id}"]`), J(lu().ds));
  const id = lu().ds[0]?.id ?? '';
  const oTen = host.querySelector(`#luat-ten-${id}`) as HTMLInputElement | null;
  await act(async () => {
    if (oTen) { goInput(win, oTen, 'Máy phụ 1DX'); oTen.dispatchEvent(new win.FocusEvent('blur', { bubbles: false })); oTen.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true })); }
  });
  check('C3 gõ tên + rời ô ⇒ tên ghi vào store (không ghi từng phím)', lu().ds[0]?.ten === 'Máy phụ 1DX', lu().ds[0]?.ten);
  const nutLay = nutTheoChu('Lấy từ ảnh đang mở');
  await act(async () => { if (nutLay) bamTrai(win, nutLay); });
  await cho(() => !!lu().ds[0]?.dieuKien.seri, 200);
  await act(async () => { await nghi(); });
  check('C4 «Lấy từ ảnh đang mở» điền máy · seri · ống từ /exif của ảnh đang mở',
    !!nutLay && lu().ds[0]?.dieuKien.seri === '052011000679' && lu().ds[0]?.dieuKien.mayAnh === 'Canon EOS-1D X Mark II'
    && lu().ds[0]?.dieuKien.ongKinh === 'RF100mm F2.8 L MACRO IS USM', J(lu().ds[0]?.dieuKien));
  const chonMau = host.querySelector('select[aria-label="Điều chỉnh màu"]') as HTMLSelectElement | null
    ?? ([...host.querySelectorAll(`[data-luat-form="${id}"] select`)][0] as HTMLSelectElement | undefined) ?? null;
  await act(async () => {
    if (chonMau) {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(chonMau, P_PHU.id);
      chonMau.dispatchEvent(new win.Event('change', { bubbles: true }));
    }
  });
  check('C5 chọn preset tab Màu ⇒ luật có hiệu lực (presetIds)', J(lu().ds[0]?.presetIds) === J([P_PHU.id]), J(lu().ds[0]?.presetIds));
  const nutBat = host.querySelector(`[data-luat-id="${id}"] button[aria-pressed]`) as HTMLButtonElement | null;
  await act(async () => { if (nutBat) bamTrai(win, nutBat); });
  check('C6 công tắc tắt luật', lu().ds[0]?.bat === false);
  await act(async () => { if (nutBat) bamTrai(win, nutBat); });
  const nutXoa = host.querySelector(`[data-luat-id="${id}"] button[aria-label="Xoá luật"]`) as HTMLButtonElement | null;
  await act(async () => { if (nutXoa) bamTrai(win, nutXoa); });
  check('C7 xoá hai nhịp: bấm Xoá mới HỎI, luật còn nguyên', lu().ds.length === 1 && (host.textContent ?? '').includes('Xoá luật «Máy phụ 1DX»?'));
  const nutXacNhan = [...host.querySelectorAll('button')].find((b: any) => (b.textContent ?? '').trim() === 'Xoá') as HTMLButtonElement | undefined;
  await act(async () => { if (nutXacNhan) bamTrai(win, nutXacNhan); });
  check('C7′ xác nhận ⇒ luật bị xoá', lu().ds.length === 0);
  await act(async () => { root.unmount(); });

  // Chip trên khung xem
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  useStore.setState((s: any) => ({ photos: { ...s.photos, [anh]: { ...s.photos[anh], luatExif: ['Máy phụ', 'Ngoại cảnh'], dirty: true } } }));
  await act(async () => { root2.render(React.createElement(ChipLuatExif as any)); });
  const chip = host2.querySelector('[data-chip-luat-exif]');
  check('C8 chip «Luật: Máy phụ +1» khi ảnh mang luật và còn dirty; tooltip kể đủ tên',
    !!chip && (chip.textContent ?? '').includes('Luật: Máy phụ +1') && (chip.getAttribute('title') ?? '').includes('Máy phụ · Ngoại cảnh'),
    chip?.textContent ?? '(không có)');
  await act(async () => { useStore.setState((s: any) => ({ photos: { ...s.photos, [anh]: { ...s.photos[anh], dirty: false } } })); });
  check('C8′ ⌘Z về mặc định (`dirty` tắt) ⇒ chip tắt', !host2.querySelector('[data-chip-luat-exif]'));
  await act(async () => { root2.unmount(); });

  // Bảng Lịch sử: bước lô «exif rules» có nhãn người đọc được (không rơi xuống humanize tiếng Anh).
  const { stepLabel } = await import('../../src/components/HistoryPanel');
  const { translate } = await import('../../src/lib/i18n');
  const nhan = stepLabel((s, v) => translate('vi', s, v), 'exif rules');
  check('C9 bảng Lịch sử gọi bước «exif rules» là «Luật tự áp khi nhập»', nhan === 'Luật tự áp khi nhập', nhan);

  await act(async () => { setLang(langGoc); });
  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:retouch:luat-exif ĐỎ — ${failed} phép hỏng`);
}
