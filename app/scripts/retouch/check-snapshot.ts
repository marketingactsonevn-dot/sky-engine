/**
 * GATE `check:retouch:snapshot` — HM-RT-14: snapshot có tên + nguồn so sánh «bước trước / snapshot».
 *
 *   npm run check:retouch:snapshot        (run-vite: jsdom + store thật + bộ điều phối thật + component thật)
 *
 * A · luật thuần (`lib/snapshot.ts`) — bước trước đúng qua bước lô / bước cờ / mốc «Open photo», đọc đĩa khoan dung,
 *     nguồn hiệu lực, khung cắt của ảnh so sánh = khung đang hiện.
 * B · store + phiên — hai snapshot đổi qua lại ⇒ params TRÙNG TUYỆT ĐỐI; chụp/tên/xoá không bước undo, không đổi
 *     params; áp = MỘT bước; không vào «Chép chỉnh sửa»; `pipeline_version` riêng của snapshot giữ qua nâng cấp; phiên
 *     ghi/đọc khứ hồi trùng từng lá (cả nét cọ); RAM mỗi snapshot.
 * C · bộ điều phối (engine GIẢ đếm từng `/preview`) — nguồn «ảnh gốc» ⇒ 0 lượt thêm, dây request TRÙNG từng byte với
 *     chế độ «Sau» (IDENTITY); «bước trước» ⇒ ĐÚNG một lượt khung phụ mang params bước trước; MỘT request bay (đỉnh 1);
 *     khung của người dùng CẮT lượt so sánh; ảnh so sánh không bao giờ đè `beforeUrl` (LUT kéo); hỏng không vòng lặp.
 * D · giao diện — khối snapshot trong bảng Lịch sử (chụp, áp, đổi tên Enter/Esc, xoá hai nhịp, nút so sánh) và lớp
 *     so sánh + ô «so với…» trên `Viewer` (nguồn gốc ⇒ DOM không đổi).
 *
 * NO MILLISECOND CHECKS (§P-9 of `docs/BAY-CHUNG.md`): the test holds the gates that set the order;
 * waits are bounded macrotask loops.
 */
import { moMoiTruong, bamTrai, goInput, goPhim } from '../cut/dom-that';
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

/* ── ENGINE GIẢ ─────────────────────────────────────────────────────────────────────────────────
   `cheDo(body)` quyết từng lượt `/preview`: trả NGAY (microtask), GIỮ tới khi bài kiểm mở, hoặc HỎNG (500).
   Lượt bị abort thì reject ngay như fetch thật (không thì `finally` không bao giờ chạy). */
interface Goi { body: any; loai: 'ss' | 'phu' | 'after'; huy: boolean; mo: () => void; hong: () => void }
const goi: Goi[] = [];
let dangTreo = 0;
let dinhTreo = 0;
let cheDo: (b: any, loai: Goi['loai']) => 'ngay' | 'giu' | 'hong' = () => 'ngay';
const META = JSON.stringify({ path: '/tmp/ss/p1.JPG', name: 'p1.JPG', width: 4000, height: 3000, mp: 12, bytes: 1, scale: 0.4, orientation: 1, faces: 0, ms: 5 });
/** Lượt ẢNH SO SÁNH = khung phụ (`khongDem`) mang CẢ cây tham số (có nhóm `color`); B′/Before chỉ mang crop/heal/…. */
const loaiCua = (b: any): Goi['loai'] => (b?.khongDem ? (b.params && 'color' in b.params ? 'ss' : 'phu') : 'after');
let demTag = 0;
g.fetch = (url: any, init?: any) => {
  const u = String(url);
  if (u.includes('/preview') && !u.includes('/preview-lut')) {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const loai = loaiCua(body);
    dangTreo += 1;
    dinhTreo = Math.max(dinhTreo, dangTreo);
    return new Promise((resolve, reject) => {
      let xong = false;
      const tag = `${loai}${++demTag}`;
      const muc: Goi = {
        body, loai, huy: false,
        mo: () => {
          if (xong) return; xong = true; dangTreo -= 1;
          resolve({ ok: true, status: 200, statusText: 'OK', headers: { get: (h: string) => (String(h).toLowerCase() === 'x-retouch-meta' ? META : null) },
            blob: async () => ({ size: 9, type: 'image/jpeg', tag }), json: async () => ({}), text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null });
        },
        hong: () => {
          if (xong) return; xong = true; dangTreo -= 1;
          resolve({ ok: false, status: 500, statusText: 'ERR', headers: { get: () => null }, blob: async () => ({}), json: async () => ({ error: 'hong' }), text: async () => 'hong', arrayBuffer: async () => new ArrayBuffer(0), body: null });
        },
      };
      (init?.signal as AbortSignal | undefined)?.addEventListener('abort', () => {
        if (xong) return; xong = true; dangTreo -= 1; muc.huy = true;
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      });
      goi.push(muc);
      const cd = cheDo(body, loai);
      if (cd === 'ngay') queueMicrotask(muc.mo);
      else if (cd === 'hong') queueMicrotask(muc.hong);
    });
  }
  return Promise.resolve({ ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
    blob: async () => ({ size: 0 }), json: async () => (u.includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
    text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null });
};
g.window.fetch = g.fetch;
const urlTaoRa: string[] = [];
const urlThuHoi: string[] = [];
g.URL.createObjectURL = (b: any) => { const u = `blob:ss/${b?.tag ?? 'khac'}/${urlTaoRa.length}`; urlTaoRa.push(u); return u; };
g.URL.revokeObjectURL = (u: string) => { urlThuHoi.push(u); };
win.URL.createObjectURL = g.URL.createObjectURL;
win.URL.revokeObjectURL = g.URL.revokeObjectURL;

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
/** So sâu KHÔNG phụ thuộc thứ tự khoá (cửa đọc phiên dựng lại cây theo thứ tự TEMPLATE). */
const sapKhoa = (x: any): any => (Array.isArray(x) ? x.map(sapKhoa) : x && typeof x === 'object'
  ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sapKhoa(x[k])])) : x);
const JS = (x: unknown) => JSON.stringify(sapKhoa(x));
/** Đường dẫn lá lệch đầu tiên — để một phép đỏ tự nói lệch Ở ĐÂU. */
function lechDauTien(a: any, b: any, duong = ''): string {
  if (J(a) === J(b)) return '';
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const r = lechDauTien(a[k], b[k], `${duong}.${k}`);
      if (r) return r;
    }
  }
  return `${duong}: ${J(a)?.slice(0, 80)} ≠ ${J(b)?.slice(0, 80)}`;
}
/** Mỗi cú bấm của người dùng là MỘT lượt sự kiện — `openStep` gộp mọi bước trong cùng một microtask. */
const suKien = () => new Promise((r) => setTimeout(r, 0));

export async function main() {
  const sn = await import('../../src/lib/snapshot');
  const T = await import('../../src/lib/types');
  const { useStore, attachPreviewScheduler } = await import('../../src/store/useStore');
  const { useSoSanhStore } = await import('../../src/store/useSoSanhStore');
  const { createPreviewScheduler } = await import('../../src/retouch/preview/usePreviewScheduler');
  const sp = await import('../../src/lib/sessionPersist');
  const { setBaseUrl } = await import('../../src/lib/api');
  setBaseUrl('http://127.0.0.1:9');
  const st = () => useStore.getState();
  const ss = () => useSoSanhStore.getState();

  /* ═════════════════════════════ A · LUẬT THUẦN ═════════════════════════════ */
  console.log('A · luật thuần (lib/snapshot)');
  {
    const P = (exp: number) => { const p = T.defaultParams(); p.color.exposure = exp; return p; };
    const mau = (n: number) => `Snapshot ${n}`;
    const ds1: any[] = [{ id: 'a', ten: 'Snapshot 1', params: P(0), thoiGian: 1 }, { id: 'b', ten: 'Snapshot 3', params: P(0), thoiGian: 2 }];
    check('A1 tên mặc định: n = số lượng + 1, nhảy qua tên đã có', sn.tenMacDinh(ds1, mau) === 'Snapshot 4' && sn.tenMacDinh([], mau) === 'Snapshot 1'
      && sn.tenMacDinh([{ ...ds1[0], ten: 'Snapshot 2' }], mau) === 'Snapshot 3', sn.tenMacDinh(ds1, mau));
    check('A2 chuẩn tên: gộp khoảng trắng, cắt trần 40, rỗng ⇒ ""', sn.chuanTen('  Hàn   Quốc ') === 'Hàn Quốc' && sn.chuanTen('x'.repeat(60)).length === 40 && sn.chuanTen('   ') === '');
    const idA = sn.taoIdSnapshot([], 1000);
    const idB = sn.taoIdSnapshot([{ id: idA } as any], 1000);
    check('A3 id không trùng trong cùng mili giây', idA !== idB, `${idA} · ${idB}`);
    check('A4 đổi tên / xoá id lạ hoặc tên rỗng ⇒ ĐÚNG mảng cũ (không lượt ghi rỗng)',
      sn.doiTenTrongDs(ds1, 'zz', 'x') === ds1 && sn.doiTenTrongDs(ds1, 'a', '  ') === ds1 && sn.doiTenTrongDs(ds1, 'a', 'Snapshot 1') === ds1
      && sn.xoaTrongDs(ds1, 'zz') === ds1 && sn.xoaTrongDs(ds1, 'a').length === 1);

    // Ngăn xếp tổng hợp: ảnh X và Y xen kẽ, một bước lô, một bước cờ, mốc Open photo.
    const E = (photoId: string, before: number, after: number, label = 'color.exposure', extra: any = {}) =>
      ({ photoId, before: P(before), params: P(after), label, ...extra });
    const H: any[] = [
      E('X', 0, 0, 'Open photo'),
      E('X', 0, 0.3),
      E('Y', 0, 0.9),
      { ...E('X', 0.3, 0.5, 'paste edits'), batch: [{ photoId: 'X', before: P(0.3), after: P(0.5) }, { photoId: 'Y', before: P(0.9), after: P(0.5) }] },
      { ...E('X', 0.5, 0.5, 'flag'), cull: [{ photoId: 'X', before: 'none', after: 'pick' }] },
    ];
    const bt = (i: number, id = 'X') => sn.thamSoBuocTruoc(H, i, id)?.color.exposure ?? null;
    check('A5 bước trước = `before` của bước gần nhất đụng ảnh (bỏ bước cờ, đọc phần tử lô, bỏ bước ảnh khác)',
      bt(4) === 0.3 && bt(3) === 0.3 && bt(2) === 0 && bt(1) === 0 && bt(4, 'Y') === 0.9 && bt(2, 'Y') === 0,
      `X@4=${bt(4)} X@3=${bt(3)} X@2=${bt(2)} Y@4=${bt(4, 'Y')}`);
    check('A6 mốc «Open photo» / không có bước ⇒ null (không đoán)', bt(0) === null && sn.thamSoBuocTruoc(H, 4, 'Z') === null && sn.thamSoBuocTruoc([], -1, 'X') === null);
    const photo = { id: 'X', snapshots: [{ id: 's1', ten: 'Hàn', params: P(0.7), thoiGian: 1 }] };
    check('A7 nguồn hiệu lực: snapshot còn ⇒ giữ; đã xoá / ảnh khác ⇒ gốc',
      sn.nguonHieuLuc('snap:s1', photo) === 'snap:s1' && sn.nguonHieuLuc('snap:s2', photo) === 'goc' && sn.nguonHieuLuc('snap:s1', { snapshots: undefined }) === 'goc'
      && sn.nguonHieuLuc('buoc-truoc', null) === 'buoc-truoc');
    check('A8 tham số so sánh: gốc ⇒ null · snapshot ⇒ params của nó · bước trước ⇒ before',
      sn.thamSoSoSanh('goc', photo, H, 4) === null && sn.thamSoSoSanh('snap:s1', photo, H, 4)?.color.exposure === 0.7
      && sn.thamSoSoSanh('buoc-truoc', photo, H, 4)?.color.exposure === 0.3);
    const a = T.toPlainParams(P(0.1)); const b = T.defaultParams(); b.crop.rect = [0.1, 0.1, 0.8, 0.8];
    const pb = T.toPlainParams(b);
    const ghep = sn.plainSoSanh(a, pb);
    check('A9 ảnh so sánh mang KHUNG CẮT của ảnh đang hiện, còn lại là của nguồn', J(ghep.crop) === J(pb.crop) && J(ghep.color) === J(a.color));
    const doc = sn.docSnapshots([
      { id: 'ok', ten: ' Tự  nhiên ', params: { color: { exposure: 0.4 } }, thoiGian: 5 },
      { id: 'ok', ten: 'trùng id', params: {} }, { id: '', ten: 'x', params: {} }, { id: 'k', ten: '', params: {} },
      { id: 'np', ten: 'thiếu params' }, 'rác', null, { id: 't', ten: 'giờ lạ', params: {}, thoiGian: 'x' },
    ], T.mergeParams);
    check('A10 đọc đĩa khoan dung: bỏ phần tử sứt/trùng id, chuẩn tên, điền mặc định', doc.length === 2 && doc[0].ten === 'Tự nhiên'
      && doc[0].params.color.exposure === 0.4 && doc[0].params.color.contrast === 0 && doc[1].thoiGian === 0, J(doc.map((d) => d.id)));
    check('A11 đọc đĩa: quá trần 20 ⇒ cắt · không phải mảng ⇒ []', sn.docSnapshots(Array.from({ length: 30 }, (_, i) => ({ id: `i${i}`, ten: `n${i}`, params: {} })), T.mergeParams).length === 20
      && sn.docSnapshots('x', T.mergeParams).length === 0);
  }

  /* ═════════════════════════════ B · STORE + PHIÊN ═════════════════════════════ */
  console.log('B · store + phiên');
  st().addPhotos(['/tmp/ss/p1.JPG', '/tmp/ss/p2.JPG', '/tmp/ss/p3.JPG']);
  const [p1, p2, p3] = st().photoIds;
  useStore.setState({ photoId: p1 });
  {
    st().setParam('color.exposure', 0.4, 'commit'); await suKien();
    st().setParam('color.contrast', 12, 'commit'); await suKien();
    const vet = () => `${st().history.length}|${st().historyIndex}|${st().photos[p1].renderRev}|${st().photos[p1].dirty}`;
    const pTruoc = st().photos[p1].params;
    const v1 = vet();
    const s1 = st().chupSnapshot('  Tự   nhiên '); await suKien();
    const khongDoi1 = vet() === v1 && st().photos[p1].params === pTruoc;
    const paramsTN = T.cloneParams(st().photos[p1].params);
    st().setParam('color.temperature', 25, 'commit'); await suKien();
    st().setParam('hsl.red.saturation' as any, -30, 'commit'); await suKien();
    const v2 = vet();
    const s2 = st().chupSnapshot(); await suKien();
    const khongDoi2 = vet() === v2;
    const paramsHQ = T.cloneParams(st().photos[p1].params);
    const ds = st().photos[p1].snapshots ?? [];
    check('B1 chụp: tên chuẩn hoá + tên mặc định «Snapshot 2», KHÔNG đẩy bước undo, không đổi params/renderRev/dirty',
      ds.length === 2 && ds[0].ten === 'Tự nhiên' && ds[1].ten === 'Snapshot 2' && khongDoi1 && khongDoi2
      && paramsHQ.hsl.red.saturation === -30, `${ds.map((d) => d.ten).join(' · ')} · ${v1}→${vet()}`);
    check('B2 snapshot là BẢN SAO: đổi params ảnh sau khi chụp không đụng snapshot', J(ds[0].params) === J(paramsTN) && ds[0].params !== st().photos[p1].params);
    // Đổi qua lại 6 lần — params TRÙNG TUYỆT ĐỐI mỗi lần; mỗi lần áp = đúng một bước.
    let dung = true; let buoc = true;
    for (let i = 0; i < 6; i += 1) {
      const id = i % 2 === 0 ? s1! : s2!;
      const truoc = st().history.length;
      st().apSnapshot(id); await suKien();
      const mong = i % 2 === 0 ? paramsTN : paramsHQ;
      if (J(st().photos[p1].params) !== J(mong)) dung = false;
      if (st().history.length !== truoc + 1) buoc = false;
    }
    check('B3 đổi qua lại 6 lần giữa hai snapshot ⇒ params TRÙNG TUYỆT ĐỐI (JSON từng lá)', dung);
    check('B4 mỗi lần áp = ĐÚNG MỘT bước undo, nhãn «snapshot <tên>»', buoc && st().history[st().historyIndex].label === `snapshot ${ds[1].ten}`,
      st().history[st().historyIndex].label);
    const nBuoc = st().history.length;
    st().apSnapshot(s2!); await suKien();
    check('B5 áp snapshot TRÙNG trạng thái hiện tại ⇒ không bước rỗng', st().history.length === nBuoc);
    st().undo(); await suKien();
    check('B6 ⌘Z sau áp ⇒ về đúng trạng thái trước khi áp', J(st().photos[p1].params) === J(paramsTN));
    st().redo(); await suKien();
    const hTen = st().history.length; const pTen = st().photos[p1].params;
    st().doiTenSnapshot(s2!, 'Hàn Quốc');
    st().doiTenSnapshot(s2!, '   ');
    check('B7 đổi tên: không bước undo, không đổi params; tên rỗng bị bỏ qua', st().photos[p1].snapshots![1].ten === 'Hàn Quốc'
      && st().history.length === hTen && st().photos[p1].params === pTen);
    // Chép chỉnh sửa / dán sang ảnh khác: snapshot KHÔNG đi theo.
    st().copyEdits(['color']);
    useStore.setState({ selectedIds: [p2] });
    st().pasteEdits([p2]);
    check('B8 «Chép chỉnh sửa» + dán sang ảnh khác ⇒ ảnh đích KHÔNG có snapshot', !st().photos[p2].snapshots && !('snapshots' in (st().editClipboard as any ?? {})),
      `p2.snapshots=${J(st().photos[p2].snapshots)}`);
    // Pipeline version RIÊNG: ảnh bản cũ → chụp → nâng cấp → áp lại snapshot ⇒ về đúng bản cũ.
    useStore.setState({ photoId: p3 });
    useStore.setState((s: any) => ({ photos: { ...s.photos, [p3]: { ...s.photos[p3], params: { ...s.photos[p3].params, pipeline_version: 1 } } } }));
    st().setParam('color.exposure', 0.2, 'commit'); await suKien();
    const sCu = st().chupSnapshot('Bản cũ');
    st().upgradePipeline(); await suKien();
    const vSau = st().photos[p3].params.pipeline_version;
    check('B9 snapshot giữ pipeline_version RIÊNG qua nâng cấp', st().photos[p3].snapshots![0].params.pipeline_version === 1 && vSau === T.PIPELINE_VERSION_CURRENT,
      `snapshot v${st().photos[p3].snapshots![0].params.pipeline_version} · ảnh v${vSau}`);
    st().apSnapshot(sCu!); await suKien();
    check('B10 áp snapshot bản cũ ⇒ ảnh về đúng bản cũ (trùng từng lá, kể cả pipeline_version) — một bước',
      st().photos[p3].params.pipeline_version === 1 && J(st().photos[p3].params) === J(st().photos[p3].snapshots![0].params));
    st().xoaSnapshot(sCu!);
    check('B11 xoá snapshot cuối ⇒ trường vắng (không để mảng rỗng)', st().photos[p3].snapshots === undefined);
    useStore.setState({ photoId: p1 });

    // Phiên: ghi → chữ → đọc ⇒ trùng từng lá (cả nét cọ).
    const strokes = Array.from({ length: 3 }, (_, i) => ({ mode: 'heal', radius: 0.012, points: [[0.1 * i, 0.2], [0.11 * i, 0.21]], source: [0.3, 0.3] }));
    useStore.setState((s: any) => ({ photos: { ...s.photos, [p1]: { ...s.photos[p1], snapshots: [...s.photos[p1].snapshots, { id: 'cot', ten: 'Có nét', params: { ...T.cloneParams(s.photos[p1].params), heal: { strokes } }, thoiGian: 9 }] } } }));
    const doc = sp.buildRetouchSessionDoc(st());
    const chu = J(doc);
    const lai = sp.parseRetouchSessionDoc(chu);
    const e1 = lai.photos.find((p) => p.path === p1)!;
    check('B12 phiên ghi/đọc khứ hồi: snapshot trùng từng lá (tên, id, giờ, params kể cả nét cọ)',
      JS(e1.snapshots) === JS(st().photos[p1].snapshots), `${e1.snapshots?.length} snapshot${JS(e1.snapshots) === JS(st().photos[p1].snapshots) ? '' : ' · lệch: ' + lechDauTien(sapKhoa(e1.snapshots), sapKhoa(st().photos[p1].snapshots))}`);
    {
      /* B12b — A PRE-EXISTING BUG (reproduced on the older code): the session reader reset every nested SUBGROUP to
         defaults (per-band HSL, selective colour, grading wheels, makeup) — both the main photo and its snapshots
         lost them when the app reopened. */
      const p = T.defaultParams();
      p.hsl.red.saturation = -30; p.selective.reds.cyan = 12; p.grading.shadows.hue = 200; (p.makeup as any).lips.amount = 40;
      (p.makeup as any).lips.color = [0.5, 0.2, 0.3]; p.color.exposure = 0.3;
      const anh: any = { ...T.makePhoto('/tmp/ss/long.JPG'), params: p };
      const d = sp.parseRetouchSessionDoc(J(sp.buildRetouchSessionDoc({ photos: { [anh.id]: anh }, photoIds: [anh.id], photoId: anh.id, selectedIds: [], section: 'color' } as any)));
      const q: any = d.photos[0].params;
      check('B12b phiên giữ NHÓM CON lồng nhau (HSL từng dải · màu chọn lọc · bánh xe grading · son) — lỗi có sẵn đã chữa',
        JS(q) === JS(p), `hsl.red.sat ${q.hsl.red.saturation} · reds.cyan ${q.selective.reds.cyan} · shadows.hue ${q.grading.shadows.hue} · lips ${q.makeup.lips.amount} ${J(q.makeup.lips.color)}`);
      const rac = JSON.parse(J(sp.buildRetouchSessionDoc({ photos: { [anh.id]: anh }, photoIds: [anh.id], photoId: anh.id, selectedIds: [], section: 'color' } as any)));
      rac.photos[0].params.hsl.red = { saturation: 'x', hue: 5, la: 1 }; rac.photos[0].params.grading.shadows = 7;
      const q2: any = sp.parseRetouchSessionDoc(J(rac)).photos[0].params;
      check('B12c nhóm con sai kiểu ⇒ lá ấy về mặc định, khoá lạ bỏ, lá đúng giữ (khoan dung như mergeParams)',
        q2.hsl.red.saturation === 0 && q2.hsl.red.hue === 5 && !('la' in q2.hsl.red) && q2.grading.shadows.hue === 0);
    }
    check('B13 ảnh không snapshot ⇒ file không mọc khoá `snapshots`', !('snapshots' in doc.photos.find((p) => p.path === p2)!));
    const cu = JSON.parse(chu); for (const p of cu.photos) delete p.snapshots;
    check('B14 file CŨ (không có khoá) đọc được, không snapshot', sp.parseRetouchSessionDoc(J(cu)).photos.every((p) => !p.snapshots));
    // restoreSession mang snapshot về.
    const { photos: _p, photoIds: _i } = st();
    useStore.setState({ photos: {}, photoIds: [], photoId: null, selectedIds: [], history: [], historyIndex: -1 });
    st().restoreSession(lai);
    check('B15 khôi phục phiên ⇒ ảnh mang lại đủ snapshot', JS(st().photos[p1]?.snapshots) === JS(e1.snapshots));
    useStore.setState({ photos: _p, photoIds: _i, photoId: p1 });
    // RAM: cỡ JSON một snapshot.
    const coMacDinh = J({ id: 'snap-x', ten: 'Snapshot 1', params: T.defaultParams(), thoiGian: Date.now() }).length;
    const nhieuNet = Array.from({ length: 200 }, (_, i) => ({ mode: 'heal', radius: 0.012, points: Array.from({ length: 12 }, (_, k) => [i / 200, k / 12]), source: [0.5, 0.5] }));
    const coNet = J({ id: 'snap-x', ten: 'Snapshot 1', params: { ...T.defaultParams(), heal: { strokes: nhieuNet } }, thoiGian: Date.now() }).length;
    check('B16 RAM mỗi snapshot < 50 KB (mặc định) — nét cọ nặng ghi số', coMacDinh < 50_000, `mặc định ${(coMacDinh / 1024).toFixed(1)} KB · 200 nét vá ${(coNet / 1024).toFixed(1)} KB`);
  }

  /* ═════════════════════════════ C · BỘ ĐIỀU PHỐI ═════════════════════════════ */
  console.log('C · bộ điều phối /preview');
  const sched = createPreviewScheduler();
  const detach = attachPreviewScheduler(sched);
  const moAnh = async (id: string) => {
    st().selectPhoto(id);
    await cho(() => !!st().photos[id]?.afterUrl && st().previewState.phase === 'idle' && dangTreo === 0);
  };
  const chot = async (path: string, v: any) => {
    const n = goi.length;
    st().setParam(path as any, v, 'commit');
    await cho(() => goi.length > n && dangTreo === 0 && st().previewState.phase === 'idle');
    await cho(() => dangTreo === 0, 50);
  };
  /** Một kịch bản cố định: mở ảnh, hai cú chốt, đổi chế độ xem. Trả dãy body `/preview` (bỏ lượt nền prefetch ảnh khác). */
  const kichBan = async (id: string): Promise<string[]> => {
    const n0 = goi.length;
    await moAnh(id);
    await chot('color.exposure', 0.25);
    await chot('color.contrast', 10);
    st().setViewMode(st().viewMode === 'after' ? 'after' : st().viewMode);
    await chot('color.saturation', 5);
    st().cancelPreview();
    return goi.slice(n0).filter((x) => x.body.path === id).map((x) => J(x.body));
  };
  {
    // C1 IDENTITY: nguồn «ảnh gốc» ở Chia đôi ⇒ dãy request TRÙNG TỪNG BYTE dãy của chế độ «Sau».
    useStore.setState({ photoIds: [p1, p2, p3] });
    ss().setNguon('goc');
    useStore.setState({ history: [], historyIndex: -1 });
    useStore.setState((s: any) => ({ photos: { ...s.photos, [p2]: { ...s.photos[p2], params: T.defaultParams(), afterUrl: null, beforeUrl: null, snapshots: undefined } } }));
    st().setViewMode('after');
    const dAfter = await kichBan(p2);
    useStore.setState((s: any) => ({ photos: { ...s.photos, [p2]: { ...s.photos[p2], params: T.defaultParams(), afterUrl: null, beforeUrl: null } }, history: [], historyIndex: -1 }));
    st().setViewMode('split');
    const dSplit = await kichBan(p2);
    check('C1 IDENTITY: nguồn «ảnh gốc» + Chia đôi ⇒ dãy /preview TRÙNG từng byte chế độ Sau, 0 lượt so sánh',
      J(dAfter) === J(dSplit) && dSplit.every((b) => loaiCua(JSON.parse(b)) !== 'ss'), `${dAfter.length} = ${dSplit.length} request`);
    check('C1b IDENTITY: nguồn gốc ⇒ store so sánh không có ảnh, không «đang dựng»', ss().anh === null && ss().dangDung === false);
  }
  {
    // C2 «bước trước» ở Chia đôi: sau mỗi cú chốt, ĐÚNG MỘT lượt khung phụ mang params bước trước.
    useStore.setState((s: any) => ({ photos: { ...s.photos, [p2]: { ...s.photos[p2], params: T.defaultParams(), afterUrl: null, beforeUrl: null } }, history: [], historyIndex: -1 }));
    st().setViewMode('split');
    dinhTreo = 0;
    await moAnh(p2);
    const n0 = goi.length;
    ss().setNguon('buoc-truoc');
    await chot('color.exposure', 0.3);
    await cho(() => ss().anh?.photoId === p2 && ss().dangDung === false);
    const ssGoi = goi.slice(n0).filter((x) => x.loai === 'ss');
    check('C2 sau cú chốt đầu: ĐÚNG MỘT lượt so sánh, params = bước trước (exposure 0), khung phụ khongDem',
      ssGoi.length === 1 && ssGoi[0].body.params.color.exposure === 0 && ssGoi[0].body.khongDem === true, `${ssGoi.length} lượt · exp ${ssGoi[0]?.body.params.color.exposure}`);
    const beforeCu = st().photos[p2].beforeUrl;
    await chot('color.exposure', 0.6);
    await cho(() => ss().anh?.khoa.includes('"exposure":0.3') === true && !ss().dangDung);
    const ssGoi2 = goi.slice(n0).filter((x) => x.loai === 'ss');
    check('C3 cú chốt thứ hai ⇒ lượt so sánh mới mang exposure 0,3 (trạng thái trước cú chốt)', ssGoi2.length === 2 && ssGoi2[1].body.params.color.exposure === 0.3);
    check('C4 lượt so sánh chỉ bay SAU khung After của cùng cú chốt (nhường khung chính)',
      goi.indexOf(ssGoi2[1]) > goi.findIndex((x, i) => i >= n0 && x.loai === 'after' && x.body.params?.color?.exposure === 0.6));
    check('C5 ảnh so sánh KHÔNG BAO GIỜ đè `photo.beforeUrl` (lớp LUT kéo đọc nó làm «trước»)',
      st().photos[p2].beforeUrl === beforeCu && !String(beforeCu).includes('/ss') && String(ss().anh?.url).includes('/ss'), `${beforeCu} · ${ss().anh?.url}`);
    check('C6 MỘT request bay suốt cả chuỗi (đỉnh = 1)', dinhTreo === 1, `đỉnh ${dinhTreo}`);
    // C6b đổi nguồn / chế độ xem TRONG LÚC một khung của người dùng đang bay ⇒ lượt so sánh XẾP HÀNG, không bay song song.
    cheDo = (_b, loai) => (loai === 'after' ? 'giu' : 'ngay');
    const nb = goi.length;
    st().setParam('color.exposure', 0.65, 'commit');
    await cho(() => goi.slice(nb).some((x) => x.loai === 'after'));
    st().setViewMode('ab');
    await suKien(); await suKien();
    const ssKhiBan = goi.slice(nb).filter((x) => x.loai === 'ss').length;
    cheDo = () => 'ngay';
    goi.slice(nb).find((x) => x.loai === 'after')!.mo();
    await cho(() => goi.slice(nb).some((x) => x.loai === 'ss') && dangTreo === 0 && !ss().dangDung);
    check('C6b đổi chế độ xem khi khung người dùng đang bay ⇒ so sánh chờ tới khi khung ấy về (đỉnh vẫn 1)',
      ssKhiBan === 0 && goi.slice(nb).filter((x) => x.loai === 'ss').length === 1 && dinhTreo === 1, `khi bận ${ssKhiBan} · đỉnh ${dinhTreo}`);
    st().setViewMode('split');
    await cho(() => dangTreo === 0 && !ss().dangDung);
    // C7 khung của người dùng CẮT lượt so sánh đang bay; sau đó so sánh xin lại đúng bước mới.
    cheDo = (_b, loai) => (loai === 'ss' ? 'giu' : 'ngay');
    const n1 = goi.length;
    st().setParam('color.exposure', 0.8, 'commit');
    await cho(() => goi.slice(n1).some((x) => x.loai === 'ss'));
    const dangBay = goi.slice(n1).find((x) => x.loai === 'ss')!;
    st().setParam('color.exposure', 1.0, 'commit');
    await cho(() => dangBay.huy && goi.slice(n1).some((x) => x.loai === 'after' && x.body.params?.color?.exposure === 1));
    check('C7 cú chốt mới CẮT lượt so sánh đang bay (abort), khung của người dùng đi ngay', dangBay.huy === true);
    await cho(() => goi.slice(n1).filter((x) => x.loai === 'ss').length >= 2);
    const moi = goi.slice(n1).filter((x) => x.loai === 'ss').pop()!;
    check('C8 xin lại so sánh cho ĐÚNG bước mới (exposure 0,8), không phải bước đã bị cắt', moi.body.params.color.exposure === 0.8, `${moi.body.params.color.exposure}`);
    moi.mo();
    cheDo = () => 'ngay';
    await cho(() => ss().anh?.khoa.includes('"exposure":0.8') === true);
    check('C9 đỉnh request bay vẫn = 1 khi bị cắt', dinhTreo === 1, `đỉnh ${dinhTreo}`);
    // C10 chế độ «Sau» ⇒ không lượt so sánh; đổi sang A/B ⇒ xin ngay (không chờ render).
    st().setViewMode('after');
    const n2 = goi.length;
    await chot('color.exposure', 0.5);
    check('C10 chế độ «Sau» ⇒ 0 lượt so sánh (bên trái không hiện thì không dựng)', goi.slice(n2).every((x) => x.loai !== 'ss'));
    const n3 = goi.length;
    st().setViewMode('ab');
    await cho(() => goi.slice(n3).some((x) => x.loai === 'ss'));
    check('C11 đổi sang A/B ⇒ xin ảnh so sánh ngay, không cần cú chỉnh nào', goi.slice(n3).filter((x) => x.loai === 'ss').length === 1);
    await cho(() => !ss().dangDung && dangTreo === 0);
    // C12 snapshot làm nguồn: params = snapshot, khung cắt = khung đang hiện.
    const sid = st().chupSnapshot('Hàn');
    useStore.setState((s: any) => ({ photos: { ...s.photos, [p2]: { ...s.photos[p2], snapshots: [{ ...s.photos[p2].snapshots[0], params: { ...s.photos[p2].snapshots[0].params, crop: { ...s.photos[p2].snapshots[0].params.crop, rect: [0.2, 0.2, 0.5, 0.5] } } }] } } }));
    const n4 = goi.length;
    ss().setNguon(`snap:${sid}`);
    await cho(() => goi.slice(n4).some((x) => x.loai === 'ss') && dangTreo === 0);
    const gs = goi.slice(n4).find((x) => x.loai === 'ss')!;
    check('C12 nguồn snapshot ⇒ params của snapshot, KHUNG CẮT của ảnh đang hiện', gs.body.params.color.exposure === 0.5
      && J(gs.body.params.crop) === J(T.toPlainParams(st().photos[p2].params).crop), `exp ${gs.body.params.color.exposure} · rect ${J(gs.body.params.crop?.rect)}`);
    await cho(() => ss().anh?.nguon === `snap:${sid}`);
    check('C13 ảnh so sánh ghi nguồn đã dựng cho (khung xem không hiện ảnh của nguồn khác)', ss().anh?.nguon === `snap:${sid}`);
    // C14 hỏng ⇒ không vòng xin–hỏng; khoá đổi ⇒ thử lại.
    cheDo = (_b, loai) => (loai === 'ss' ? 'hong' : 'ngay');
    ss().setNguon('buoc-truoc');
    const n5 = goi.length;
    await chot('color.exposure', 0.45);
    for (let i = 0; i < 40; i += 1) await nghi();
    const soHong = goi.slice(n5).filter((x) => x.loai === 'ss').length;
    await chot('color.contrast', 20);
    for (let i = 0; i < 40; i += 1) await nghi();
    const soHong2 = goi.slice(n5).filter((x) => x.loai === 'ss').length;
    check('C14 engine hỏng lượt so sánh ⇒ KHÔNG xin lại cùng khoá (không vòng vô tận); bước mới ⇒ thử lại đúng một lượt',
      soHong === 1 && soHong2 === 2, `${soHong} rồi ${soHong2}`);
    cheDo = () => 'ngay';
    // C15 về «ảnh gốc» ⇒ thu hồi URL, không lượt nào nữa.
    await chot('color.contrast', 25);
    await cho(() => ss().anh !== null && !ss().dangDung);
    const urlCu = ss().anh?.url;
    ss().setNguon('goc');
    const n6 = goi.length;
    await chot('color.contrast', 30);
    check('C15 về «ảnh gốc» ⇒ thu hồi objectURL ảnh so sánh, 0 lượt so sánh sau đó',
      ss().anh === null && urlThuHoi.includes(String(urlCu)) && goi.slice(n6).every((x) => x.loai !== 'ss'));
    // C16 gỡ ảnh ⇒ bộ điều phối quên ảnh so sánh của nó.
    ss().setNguon('buoc-truoc');
    await chot('color.contrast', 35);
    await cho(() => ss().anh?.photoId === p2);
    sched.quen!([p2]);
    check('C16 ảnh bị quên (gỡ / rời LRU) ⇒ ảnh so sánh của nó bị thu hồi', ss().anh === null);
    st().cancelPreview();
  }

  /* Tháo bộ điều phối TRƯỚC phần giao diện: D lái `useSoSanhStore` bằng tay, bộ điều phối còn gắn thì nó (đúng luật)
     tự dựng ảnh so sánh thật đè lên ảnh bài kiểm đặt. */
  detach();
  sched.dispose();

  /* ═════════════════════════════ D · GIAO DIỆN ═════════════════════════════ */
  console.log('D · giao diện');
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { HistoryPanel } = await import('../../src/components/HistoryPanel');
  const { Viewer } = await import('../../src/components/Viewer');
  const { setLang, getLang } = await import('../../src/lib/i18n');
  const langGoc = getLang();
  await act(async () => { setLang('vi'); });
  ss().setNguon('goc');
  useStore.setState((s: any) => ({ photoId: p1, photos: { ...s.photos, [p1]: { ...s.photos[p1], snapshots: undefined } } }));
  {
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    let dong = 0;
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(HistoryPanel, { onClose: () => { dong += 1; } }))); });
    const khoi = () => host.querySelector('[data-bang-snapshot]')!;
    const nutChup = () => [...khoi().querySelectorAll('button')].find((b) => b.textContent?.includes('Chụp snapshot')) as HTMLButtonElement;
    check('D1 bảng Lịch sử có khối Snapshot (tiếng Việt) + câu trống', !!khoi() && !!nutChup() && khoi().textContent!.includes('Chưa có snapshot'));
    await act(async () => { bamTrai(win, nutChup()); });
    await act(async () => { bamTrai(win, nutChup()); });
    const hang = () => [...host.querySelectorAll('[data-snapshot-id]')] as HTMLElement[];
    check('D2 bấm «Chụp snapshot» hai lần ⇒ hai hàng «Snapshot 1», «Snapshot 2»', hang().length === 2 && hang()[0].textContent!.includes('Snapshot 1')
      && hang()[1].textContent!.includes('Snapshot 2'));
    // Đổi tên: bút → ô nhập → gõ → Enter.
    await act(async () => { bamTrai(win, hang()[0].querySelector('button[aria-label="Đổi tên snapshot"]')!); });
    const o = hang()[0].querySelector('input') as HTMLInputElement;
    await act(async () => { goInput(win, o, 'Tự nhiên'); });
    await act(async () => { goPhim(win, o, 'Enter'); });
    check('D3 đổi tên tại chỗ: Enter lưu', st().photos[p1].snapshots![0].ten === 'Tự nhiên' && !hang()[0].querySelector('input'));
    await act(async () => { bamTrai(win, hang()[1].querySelector('button[aria-label="Đổi tên snapshot"]')!); });
    const o2 = hang()[1].querySelector('input') as HTMLInputElement;
    await act(async () => { goInput(win, o2, 'Không lưu'); });
    await act(async () => { goPhim(win, o2, 'Escape'); });
    check('D4 Esc huỷ đổi tên và KHÔNG đóng bảng Lịch sử', st().photos[p1].snapshots![1].ten === 'Snapshot 2' && dong === 0, `đóng ${dong} lần`);
    // Áp: bấm tên.
    const hA = st().history.length;
    st().setParam('color.exposure', 0.95, 'commit');
    await act(async () => { bamTrai(win, hang()[0].querySelector('button[title^="Áp snapshot"]')!); });
    check('D5 bấm tên ⇒ áp (một bước «Snapshot: Tự nhiên» trong danh sách bước)', st().history.length === hA + 2
      && host.textContent!.includes('Snapshot: Tự nhiên') && J(st().photos[p1].params) === J(st().photos[p1].snapshots![0].params));
    // So sánh: nút cột đôi ⇒ nguồn = snapshot, chế độ Sau ⇒ Chia đôi.
    st().setViewMode('after');
    await act(async () => { bamTrai(win, hang()[1].querySelector('button[aria-pressed]')!); });
    check('D6 nút so sánh ⇒ nguồn = snapshot ấy, khung xem sang Chia đôi, nút lõm', ss().nguon === `snap:${st().photos[p1].snapshots![1].id}`
      && st().viewMode === 'split' && hang()[1].querySelector('button[aria-pressed="true"]') !== null);
    // Xoá hai nhịp.
    const nutXoa = () => hang()[1].querySelectorAll('button')[3] as HTMLButtonElement;
    await act(async () => { bamTrai(win, nutXoa()); });
    check('D7 xoá nhịp 1 chỉ đổi nút sang «Bấm lần nữa để xoá» (chưa xoá)', hang().length === 2 && nutXoa().getAttribute('aria-label')!.startsWith('Bấm lần nữa'));
    await act(async () => { bamTrai(win, nutXoa()); });
    check('D8 xoá nhịp 2 ⇒ mất hàng; nguồn đang so với nó về «ảnh gốc»', hang().length === 1 && ss().nguon === 'goc');
    await act(async () => { root.unmount(); });
  }
  {
    // Viewer: lớp so sánh + ô «so với…».
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const ve = async (viewMode: string) => {
      await act(async () => {
        root.render(React.createElement(Viewer as any, { previewState: { phase: 'idle' }, beforeUrl: 'blob:goc', afterUrl: 'blob:sau', viewMode, onViewModeChange: () => {} }));
      });
    };
    ss().setNguon('goc');
    await ve('split');
    const htmlGoc = host.innerHTML;
    check('D9 nguồn «ảnh gốc» ⇒ không lớp so sánh; ô «so với…» hiện ở Chia đôi', !host.querySelector('[data-lop-so-sanh]') && !!host.querySelector('select[aria-label="So với"]'));
    await ve('after');
    check('D10 chế độ Sau ⇒ không có ô «so với…»', !host.querySelector('select[aria-label="So với"]'));
    // Bước trước có thật + ảnh so sánh của ảnh đang mở.
    useStore.setState({ photoId: p1 });
    await act(async () => {
      ss().setNguon('buoc-truoc');
      ss()._nhanAnh({ photoId: p1, nguon: 'buoc-truoc', khoa: 'k', url: 'blob:ss/ui/1' });
    });
    await ve('split');
    const lop = host.querySelector('[data-lop-so-sanh]') as HTMLImageElement | null;
    check('D11 «bước trước» + Chia đôi ⇒ lớp so sánh GIỮA ảnh gốc và ảnh sau, ảnh gốc giữ nguyên src',
      !!lop && lop.getAttribute('src') === 'blob:ss/ui/1' && !!host.querySelector('img[src="blob:goc"]')
      && lop.previousElementSibling?.getAttribute('src') === 'blob:goc' && lop.nextElementSibling?.getAttribute('src') === 'blob:sau',
      `lớp=${lop?.getAttribute('src')} · trước=${lop?.previousElementSibling?.getAttribute('src')} · sau=${lop?.nextElementSibling?.getAttribute('src')} · nguồn=${ss().nguon} · ảnh=${J(ss().anh)}`);
    await ve('orig');
    check('D12 chế độ GỐC ⇒ không lớp so sánh (GỐC luôn là ảnh gốc)', !host.querySelector('[data-lop-so-sanh]'));
    await act(async () => { ss()._nhanAnh({ photoId: p1, nguon: 'snap:khac', khoa: 'k2', url: 'blob:ss/ui/2' }); });
    await ve('split');
    check('D13 ảnh dựng cho NGUỒN KHÁC ⇒ không hiện (không dán ảnh của nguồn cũ dưới nhãn nguồn mới)', !host.querySelector('[data-lop-so-sanh]'));
    await act(async () => { ss().setNguon('goc'); });
    await ve('split');
    check('D14 về «ảnh gốc» ⇒ DOM khung xem TRÙNG từng byte lúc đầu', host.innerHTML === htmlGoc);
    await act(async () => { root.unmount(); });
  }
  await act(async () => { setLang(langGoc); });
  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:retouch:snapshot ĐỎ — ${failed} phép hỏng`);
}
