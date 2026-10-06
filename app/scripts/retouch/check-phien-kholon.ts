/**
 * GATE «TỰ-LƯU PHIÊN Ở THƯ VIỆN LỚN» — mũi RB §6D (28/08): 2000+ ảnh, autosave không được
 * thành điểm nghẽn, file phiên không được phình siêu tuyến, đóng/mở phải khôi phục đủ trường,
 * asset mất phải có đường báo tên.
 *
 *   npm run check:phien:kholon
 *
 * VÌ SAO GATE NÀY TỒN TẠI, TÁCH KHỎI check:phien: check:phien canh LUẬT (khung hiển thị = 0
 * serialize, một chỉnh = 1 lượt ghi) trên 30 ảnh — đủ để bắt sai LOGIC nhưng không nói gì về
 * CỠ. Mà chính cỡ mới là chỗ autosave chết: mọi chi phí của nó (build doc + stringify + so
 * chữ ký) tỉ lệ theo SỐ ẢNH chứ không theo việc người dùng làm, nên một hồi quy «mỗi khung
 * thêm một stringify» trên 30 ảnh là vài trăm µs không ai thấy, trên 2000 ảnh (~11 MB JSON)
 * là jank từng giây một. Gate này dựng phiên 2000 ảnh metadata GIẢ (không cần ảnh thật —
 * fetch/thumb đều đóng giả) rồi canh sáu cửa của §6D:
 *
 *   KL-01  Khôi phục phiên 2000 ảnh (đóng/mở lại): đếm TRƯỜNG — đủ 2000 ảnh, params/rating/
 *          cull/buoiId/selectedIds/photoId/section sống nguyên qua stringify → parse → restore.
 *   KL-02  Asset mất: path chết phải mang `error.kind='unreadable'` (đường báo sẵn có) chứ
 *          không im lặng biến mất; ảnh lành quanh nó vẫn có thumb.
 *   KL-03  Khung hiển thị ở cỡ 2000 → 0 serialize, 0 ghi (luật PH-01 phải đứng vững ở cỡ thật).
 *   KL-04  MỘT chỉnh thật ở cỡ 2000 → đúng 1 serialize + 1 ghi; payload parse được, savedAt
 *          (ghép chuỗi) không làm hỏng JSON ~11 MB.
 *   KL-05  Kích thước file phiên KHÔNG siêu tuyến: đo bytes ở 500/1000/2000, bytes/ảnh ở 2000
 *          không được vượt 110% bytes/ảnh ở 500 (đo 28/08: ~5,6 KB/ảnh phẳng ở cả ba cỡ).
 *
 * NO MILLISECOND CHECKS (§P-9 of `docs/BAY-CHUNG.md`) — it only counts serialisations/writes and
 * measures BYTES; timings are printed for reference and never decide red/green.
 */
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();
const g: any = globalThis;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;

/* ── CẦU TAURI GIẢ: như check-phien-dem — ghi vào sổ thay vì đĩa ───────────────────────────── */
interface LuotGhi { fileName: string; contents: string }
const soGhi: LuotGhi[] = [];
(g.window as any).__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: any) => {
    if (cmd === 'plugin:path|resolve_directory') return '/tmp/phien-kholon/appdata';
    if (cmd === 'plugin:path|join') return (args?.paths ?? []).join('/');
    if (cmd === 'save_text_file') {
      soGhi.push({ fileName: String(args?.fileName ?? ''), contents: String(args?.contents ?? '') });
      return null;
    }
    if (cmd === 'read_text_file') throw new Error('khong co file — phien moi');
    throw new Error(`lenh la: ${cmd}`);
  },
  transformCallback: (cb: any) => cb,
  unregisterCallback: () => {},
  convertFileSrc: (p: string) => `asset://${p}`,
};

/* ── SPY serialize (cùng phép với check:phien) ─────────────────────────────────────────────── */
let demRetouchDoc = 0;
const stringifyGoc = JSON.stringify.bind(JSON);
(JSON as any).stringify = (v: any, ...rest: any[]) => {
  if (v && typeof v === 'object' && !Array.isArray(v) && v.format === 'retouch-session') demRetouchDoc += 1;
  return stringifyGoc(v, ...rest);
};

/* Engine giả. Path chứa «mat-goc» là ảnh ĐÃ MẤT FILE: /thumb với nó phải hỏng — đó chính là
   cách một asset mất lộ mặt trong app thật (imread trả None → 404). */
g.fetch = async (url: string, init?: any) => {
  if (String(url).includes('/thumb') && String(init?.body ?? '').includes('mat-goc')) {
    throw new Error('Không đọc được ảnh: file đã mất');
  }
  return {
    ok: true, status: 200, statusText: 'OK',
    headers: { get: () => null },
    blob: async () => ({ size: 0, type: 'image/jpeg' }),
    json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
    text: async () => '',
    arrayBuffer: async () => new ArrayBuffer(0),
    body: null,
  };
};
g.window.fetch = g.fetch;
let demUrl = 0;
g.URL.createObjectURL = () => `blob:kholon/${(demUrl += 1)}`;
g.URL.revokeObjectURL = () => {};
win.URL.createObjectURL = g.URL.createObjectURL;
win.URL.revokeObjectURL = g.URL.revokeObjectURL;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

const nghi = () => new Promise((r) => setTimeout(r, 0));
const nguMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, lan = 20000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) { if (dk()) return true; await nghi(); }
  return dk();
}
const quaNhipLuu = async () => { await nguMs(1300); await nghi(); await nghi(); };

/** Đếm LÁ của một cây params — thước «đếm trường» của KL-01. */
function demLa(v: unknown): number {
  if (Array.isArray(v)) return 1;
  if (typeof v === 'object' && v !== null) {
    let n = 0;
    for (const k of Object.keys(v as Record<string, unknown>)) n += demLa((v as Record<string, unknown>)[k]);
    return n;
  }
  return 1;
}

const N = 2000;
const SO_MAT = 8; // 8 tấm mất file rải trong 2000

export async function main() {
  const { useStore, initRetouchSessionPersistence } = await import('../../src/store/useStore');
  const {
    buildRetouchSessionDoc, parseRetouchSessionDoc, dapSavedAt, RETOUCH_SESSION_FILE,
  } = await import('../../src/lib/sessionPersist');
  const { mergeParams } = await import('../../src/lib/types');
  const st = () => useStore.getState() as any;
  const ghiCua = (fileName: string) => soGhi.filter((x) => x.fileName === fileName);
  const xoaSo = () => { soGhi.length = 0; demRetouchDoc = 0; };

  /* ── DỰNG DOC 2000 ẢNH METADATA GIẢ — như một file phiên thật để «mở lại» ─────────────── */
  const params = mergeParams({});
  const duong = (k: number) =>
    (k % Math.floor(N / SO_MAT) === 7 ? `/kho/mat-goc-IMG_${String(k).padStart(4, '0')}.JPG`
      : `/kho/IMG_${String(k).padStart(4, '0')}.JPG`);
  const docGoc = {
    format: 'retouch-session' as const,
    version: 1 as const,
    photos: Array.from({ length: N }, (_, k) => ({
      path: duong(k),
      params: k === 42 ? { ...params, color: { ...params.color, exposure: 0.33 } } : params,
      rating: (k % 6) as 0 | 1 | 2 | 3 | 4 | 5,
      cull: (k % 5 === 0 ? 'pick' : k % 7 === 0 ? 'reject' : 'none') as 'pick' | 'reject' | 'none',
      ...(k === 7 ? { buoiId: 'buoi-cuoi-an-binh' } : {}),
    })),
    photoId: duong(42),
    selectedIds: [duong(1), duong(42), duong(1999)],
    section: 'portrait' as const,
  };

  /* ── KL-01 · đóng/mở lại: stringify → parse → restore, ĐẾM TRƯỜNG ─────────────────────── */
  console.log(`KL-01 · khôi phục phiên ${N} ảnh: stringify → parse → restoreSession, đếm trường`);
  {
    const t0 = performance.now();
    const chu = stringifyGoc(docGoc);
    const doc = parseRetouchSessionDoc(chu);
    console.log(`    · file phiên ${(chu.length / 1024 / 1024).toFixed(1)} MB, parse ${(performance.now() - t0).toFixed(0)} ms (tham khảo)`);
    check(`parse giữ đủ ${N} ảnh`, doc.photos.length === N, `${doc.photos.length}`);
    check('parse giữ photoId/section/selectedIds', doc.photoId === duong(42) && doc.section === 'portrait' && doc.selectedIds.length === 3);
    check('parse giữ buoiId của ảnh có nhãn buổi', doc.photos[7]?.buoiId === 'buoi-cuoi-an-binh');
    check('parse giữ rating + cull từng ảnh (mẫu 3 tấm)',
      doc.photos[5].rating === 5 && doc.photos[5].cull === 'pick' && doc.photos[14].cull === 'reject');
    const laGoc = demLa(docGoc.photos[42].params);
    const laParse = demLa(doc.photos[42].params);
    check('đếm trường params: parse không rơi lá nào', laParse >= laGoc, `${laParse}/${laGoc} lá`);
    check('giá trị chỉnh tay sống qua vòng file', (doc.photos[42].params as any).color.exposure === 0.33);

    initRetouchSessionPersistence();
    st().restoreSession(doc);
    check(`restoreSession dựng đủ ${N} ảnh vào store`, st().photoIds.length === N, `${st().photoIds.length}`);
    check('store giữ photoId + section + selectedIds', st().photoId === duong(42) && st().section === 'portrait' && st().selectedIds.length === 3);
    check('store giữ params đã chỉnh (đếm qua giá trị)', st().photos[duong(42)].params.color.exposure === 0.33);
    check('store giữ rating/cull/buoiId (mẫu)',
      st().photos[duong(5)].rating === 5 && st().photos[duong(7)].buoiId === 'buoi-cuoi-an-binh');
  }

  /* ── KL-02 · asset mất: có án «unreadable» đúng tấm, ảnh lành vẫn có thumb ────────────── */
  console.log('KL-02 · asset mất → error.kind=unreadable đúng tấm, không im lặng');
  {
    const idMat = st().photoIds.filter((id: string) => id.includes('mat-goc'));
    await cho(() => idMat.every((id: string) => st().photos[id].error != null || st().photos[id].thumbUrl));
    await cho(() => st().photos[duong(0)].thumbUrl != null);
    check(`đủ ${SO_MAT} tấm mất file trong sân thử`, idMat.length === SO_MAT, `${idMat.length}`);
    check('MỌI tấm mất file mang error.kind=unreadable',
      idMat.every((id: string) => st().photos[id].error?.kind === 'unreadable'));
    check('ảnh lành ngay cạnh vẫn có thumbnail (lỗi không lây)', !!st().photos[duong(0)].thumbUrl);
  }

  /* ── KL-03 · luật «khung hiển thị = 0 serialize» phải đứng vững ở cỡ 2000 ─────────────── */
  console.log(`KL-03 · 12 khung hiển thị ở cỡ ${N} → 0 serialize, 0 ghi`);
  {
    await cho(() => Object.values(st().photos).every((p: any) => p.thumbUrl != null || p.error != null), 60000);
    await cho(() => ghiCua(RETOUCH_SESSION_FILE).length >= 1, 8000); // lượt ghi đầu đời của restore
    await quaNhipLuu();
    xoaSo();
    const id = st().photoId;
    for (let i = 0; i < 12; i += 1) {
      st()._applyAfter(id, `blob:kholon/khung-${i}`, 1, 5, true);
      await nghi();
    }
    await quaNhipLuu();
    check('0 lượt serialize doc retouch', demRetouchDoc === 0, `${demRetouchDoc} lượt`);
    check('0 lượt ghi đĩa', soGhi.length === 0, `${soGhi.length} lượt`);
  }

  /* ── KL-04 · một chỉnh thật ở cỡ 2000 = 1 serialize + 1 ghi, payload ~11 MB vẫn lành ──── */
  console.log(`KL-04 · một chỉnh thật ở cỡ ${N} → 1 serialize · 1 ghi · payload parse được`);
  {
    xoaSo();
    for (let i = 0; i < 8; i += 1) { st().setParam('color.exposure', 0.05 * i, 'drag'); await nghi(); }
    st().setParam('color.exposure', 0.57, 'commit');
    await quaNhipLuu();
    const ghi = ghiCua(RETOUCH_SESSION_FILE);
    check('đúng 1 lượt serialize cho cả cú kéo 8 tick', demRetouchDoc === 1, `${demRetouchDoc} lượt`);
    check('đúng 1 lượt ghi đĩa', ghi.length === 1, `${ghi.length} lượt`);
    if (ghi.length === 1) {
      let ok = false; let exposure = NaN; let savedAt: unknown = null; let soAnh = 0;
      try {
        const doc = parseRetouchSessionDoc(ghi[0].contents);
        soAnh = doc.photos.length;
        exposure = Number((doc.photos.find((x) => x.path === st().photos[st().photoId].path)?.params as any)?.color?.exposure);
        savedAt = JSON.parse(ghi[0].contents).savedAt;
        ok = true;
      } catch { ok = false; }
      check(`payload ${N} ảnh parse được, mang giá trị vừa chỉnh`, ok && soAnh === N && exposure === 0.57, `exposure=${exposure}`);
      check('savedAt (đắp bằng ghép chuỗi) không làm hỏng JSON lớn', typeof savedAt === 'string' && savedAt !== '');
    } else {
      check(`payload ${N} ảnh parse được, mang giá trị vừa chỉnh`, false, 'không có đúng 1 lượt ghi để soi');
      check('savedAt (đắp bằng ghép chuỗi) không làm hỏng JSON lớn', false, 'không có đúng 1 lượt ghi để soi');
    }
  }

  /* ── KL-05 · bytes/ảnh phải PHẲNG theo cỡ thư viện: 500 → 1000 → 2000 ─────────────────── */
  console.log('KL-05 · kích thước file phiên không siêu tuyến (đo bytes ở 500/1000/2000)');
  {
    const s = st();
    const doCo = (n: number) => {
      const ids = s.photoIds.slice(0, n);
      const doc = buildRetouchSessionDoc({
        photos: s.photos, photoIds: ids, photoId: null, selectedIds: [], section: 'color',
      });
      return dapSavedAt(stringifyGoc(doc), new Date().toISOString()).length;
    };
    const b500 = doCo(500);
    const b1000 = doCo(1000);
    const b2000 = doCo(2000);
    const tren = (b: number, n: number) => b / n;
    console.log(`    · ${(b500 / 1024).toFixed(0)} KB @500 · ${(b1000 / 1024).toFixed(0)} KB @1000 · ${(b2000 / 1024).toFixed(0)} KB @2000 (${tren(b2000, 2000).toFixed(0)} B/ảnh)`);
    check('bytes/ảnh @2000 ≤ 110% bytes/ảnh @500 (không siêu tuyến)',
      tren(b2000, 2000) <= 1.1 * tren(b500, 500),
      `${tren(b2000, 2000).toFixed(0)} so ${tren(b500, 500).toFixed(0)} B/ảnh`);
    check('bytes/ảnh @1000 ≤ 110% bytes/ảnh @500', tren(b1000, 1000) <= 1.1 * tren(b500, 500));
    const parsed = JSON.parse(dapSavedAt(stringifyGoc(buildRetouchSessionDoc({
      photos: s.photos, photoIds: s.photoIds.slice(0, 3), photoId: null, selectedIds: [], section: 'color',
    })), '2026-08-28T00:00:00.000Z'));
    check('dapSavedAt trên doc dựng từ store vẫn ra JSON lành', parsed.savedAt === '2026-08-28T00:00:00.000Z');
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:phien:kholon ĐỎ — ${failed} ca hỏng`);
}
