/**
 * GATE «TỰ-LƯU PHIÊN ĐẾM VIỆC» — mũi P (28/08): serialize phiên không được chạy khi không có gì
 * đáng lưu, và một chỉnh thật chỉ được trả ĐÚNG MỘT lượt serialize.
 *
 *   npm run check:phien
 *
 * VÌ SAO GATE NÀY TỒN TẠI (đo trước khi sửa, bench `do-perf-chinh.ts` + spy JSON.stringify):
 * `useStore.photos` đổi THAM CHIẾU ở MỌI khung `/preview`, mọi thumbnail, mọi lượt analyze —
 * và cả hai mạch tự-lưu (retouch + design) nghe theo tham chiếu đó. Trước khi sửa, mỗi nhịp
 * debounce sau một khung hiển thị là MỘT lượt `buildRetouchSessionDoc` + `JSON.stringify` TRỌN
 * thư viện (~5,6 KB/ảnh → 300 ảnh ≈ 1,7 MB) trên main thread, chỉ để so chữ ký rồi vứt; một
 * chỉnh thật thì stringify TRỌN doc HAI lần (một lần làm chữ ký, một lần đắp `savedAt`). Đấy là
 * tiền jank trả đều mỗi giây trong lúc chỉnh sửa, tăng theo CỠ THƯ VIỆN chứ không theo việc gì
 * người dùng nhìn thấy.
 *
 * Sau khi sửa, luật thành:
 *   PH-01  Khung HIỂN THỊ (afterUrl/thumb/meta… — nội dung lưu không đổi) → 0 lượt build/serialize
 *          doc, cả retouch lẫn design.
 *   PH-02  MỘT chỉnh thật (drag 8 tick + commit) → ĐÚNG 1 lượt serialize doc retouch + 1 lượt ghi
 *          đĩa; payload parse lại được, mang đúng giá trị vừa chỉnh và có `savedAt` (đắp bằng
 *          ghép chuỗi, không stringify lần hai — gate này canh luôn tính đúng của phép ghép).
 *   PH-03  rating / cull — nội dung lưu NGOÀI params — vẫn phải kích một lượt ghi (chống cửa lọc
 *          lọc quá tay).
 *   PH-04  design: khung hiển thị → 0 serialize; dựng canvas mới → 1 lượt ghi, payload parse được
 *          và có savedAt.
 *
 * NO MILLISECOND CHECKS (§P-9 of `docs/BAY-CHUNG.md`): it only counts serialisations (spy on
 * JSON.stringify by the doc's `format`) and disk writes (a fake Tauri bridge logs them). The debounce
 * wait is a bounded macrotask loop plus one sleep of exactly the debounce constant — clocks are never compared.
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

/* ── CẦU TAURI GIẢ: đủ cho appDataDir/join + save/read_text_file, ghi vào SỔ ────────────────── */
interface LuotGhi { fileName: string; contents: string }
const soGhi: LuotGhi[] = [];
(g.window as any).__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: any) => {
    if (cmd === 'plugin:path|resolve_directory') return '/tmp/phien-dem/appdata';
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

/* ── SPY serialize: đếm MỌI lượt JSON.stringify lên một doc phiên (theo `format`) ──────────── */
let demRetouchDoc = 0;
let demDesignDoc = 0;
const stringifyGoc = JSON.stringify.bind(JSON);
(JSON as any).stringify = (v: any, ...rest: any[]) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    if (v.format === 'retouch-session') demRetouchDoc += 1;
    else if (v.format === 'design-session') demDesignDoc += 1;
  }
  return stringifyGoc(v, ...rest);
};

/* Engine giả: /thumb, /presets… trả ngay — gate này không đo preview. */
g.fetch = async (url: string) => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: () => null },
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
  text: async () => '',
  arrayBuffer: async () => new ArrayBuffer(0),
  body: null,
});
g.window.fetch = g.fetch;
let demUrl = 0;
g.URL.createObjectURL = () => `blob:phien/${(demUrl += 1)}`;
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
async function cho(dk: () => boolean, lan = 4000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) { if (dk()) return true; await nghi(); }
  return dk();
}
/** Chờ hết MỘT nhịp debounce (800/1000 ms) + phần ghi async nối đuôi. */
const quaNhipLuu = async () => { await nguMs(1300); await nghi(); await nghi(); };

export async function main() {
  const { useStore, initRetouchSessionPersistence } = await import('../../src/store/useStore');
  const { parseRetouchSessionDoc, RETOUCH_SESSION_FILE } = await import('../../src/lib/sessionPersist');
  const { parseDesignSessionDoc, DESIGN_SESSION_FILE } = await import('../../src/lib/designSession');
  const st = () => useStore.getState() as any;

  const ghiCua = (fileName: string) => soGhi.filter((x) => x.fileName === fileName);
  const xoaSo = () => { soGhi.length = 0; demRetouchDoc = 0; demDesignDoc = 0; };

  /* ── DỰNG SÂN: 30 ảnh + 1 canvas + mở ảnh thường, để cả hai mạch có việc thật để canh ─────── */
  initRetouchSessionPersistence();
  st().addPhotos(Array.from({ length: 30 }, (_, k) => `/phien/IMG_${String(k).padStart(3, '0')}.JPG`));
  await cho(() => Object.values(st().photos).every((p: any) => p.thumbUrl != null));
  st().startBlankCanvas({ w: 1200, h: 1600, background: { kind: 'solid', color: '#ffffff' } });
  st().selectPhoto(st().photoIds[0]);
  /* Chờ các lượt ghi ĐẦU ĐỜI của CẢ HAI mạch chạm đĩa rồi mới lên cân — thư viện mới + canvas
     mới là nội dung thật, ghi là đúng. Mạch design nạp bằng dynamic import (qua vite có thể mất
     hơn một nhịp debounce), nên phải chờ THEO SỰ KIỆN «file đã ghi», không chờ theo đồng hồ. */
  await cho(() => ghiCua(RETOUCH_SESSION_FILE).length >= 1, 8000);
  await cho(() => ghiCua(DESIGN_SESSION_FILE).length >= 1, 8000);
  await quaNhipLuu();

  /* ── PH-01 · khung HIỂN THỊ không được kích một lượt serialize nào ────────────────────────── */
  console.log('PH-01 · 12 khung hiển thị (afterUrl đổi, nội dung lưu không đổi) → 0 serialize');
  {
    xoaSo();
    const id = st().photoId;
    for (let i = 0; i < 12; i += 1) {
      st()._applyAfter(id, `blob:phien/khung-${i}`, 1, 5, true);
      await nghi();
    }
    await quaNhipLuu();
    check('0 lượt build/serialize doc RETOUCH cho 12 khung hiển thị', demRetouchDoc === 0, `${demRetouchDoc} lượt`);
    check('0 lượt build/serialize doc DESIGN cho 12 khung hiển thị', demDesignDoc === 0, `${demDesignDoc} lượt`);
    check('0 lượt ghi đĩa', soGhi.length === 0, `${soGhi.length} lượt`);
  }

  /* ── PH-02 · một chỉnh thật = đúng MỘT lượt serialize + MỘT lượt ghi, payload sống ─────────── */
  console.log('PH-02 · kéo 8 tick + commit color.exposure → 1 serialize · 1 ghi · payload parse được');
  {
    xoaSo();
    for (let i = 0; i < 8; i += 1) { st().setParam('color.exposure', 0.05 * i, 'drag'); await nghi(); }
    st().setParam('color.exposure', 0.42, 'commit');
    await quaNhipLuu();
    const ghi = ghiCua(RETOUCH_SESSION_FILE);
    check('đúng 1 lượt serialize doc retouch cho cả cú kéo', demRetouchDoc === 1, `${demRetouchDoc} lượt`);
    check('đúng 1 lượt ghi đĩa', ghi.length === 1, `${ghi.length} lượt`);
    if (ghi.length === 1) {
      let ok = false; let exposure = NaN; let savedAt: unknown = null;
      try {
        const doc = parseRetouchSessionDoc(ghi[0].contents);
        const p = doc.photos.find((x) => x.path === st().photos[st().photoId].path);
        exposure = Number((p?.params as any)?.color?.exposure);
        savedAt = JSON.parse(ghi[0].contents).savedAt;
        ok = true;
      } catch { ok = false; }
      check('payload parse lại được và mang đúng giá trị vừa chỉnh', ok && exposure === 0.42, `exposure=${exposure}`);
      check('payload có savedAt (phép ghép chuỗi không làm hỏng JSON)', typeof savedAt === 'string' && savedAt !== '', String(savedAt));
    } else {
      check('payload parse lại được và mang đúng giá trị vừa chỉnh', false, 'không có đúng 1 lượt ghi để soi');
      check('payload có savedAt (phép ghép chuỗi không làm hỏng JSON)', false, 'không có đúng 1 lượt ghi để soi');
    }
  }

  /* ── PH-03 · nội dung NGOÀI params (rating, cull) vẫn phải được lưu — chống lọc quá tay ────── */
  console.log('PH-03 · rating và cờ giữ/loại vẫn kích một lượt ghi');
  {
    xoaSo();
    st().setRating(st().photoIds[1], 4);
    await quaNhipLuu();
    const ghi1 = ghiCua(RETOUCH_SESSION_FILE);
    check('đổi rating → 1 lượt ghi, payload mang rating mới', (() => {
      if (ghi1.length !== 1) return false;
      try {
        const doc = parseRetouchSessionDoc(ghi1[0].contents);
        return doc.photos.some((x) => x.rating === 4);
      } catch { return false; }
    })(), `${ghi1.length} lượt ghi`);

    xoaSo();
    st().setCull([st().photoIds[2]], 'pick');
    await quaNhipLuu();
    const ghi2 = ghiCua(RETOUCH_SESSION_FILE);
    check('gắn cờ giữ → 1 lượt ghi, payload mang cull=pick', (() => {
      if (ghi2.length !== 1) return false;
      try {
        const doc = parseRetouchSessionDoc(ghi2[0].contents);
        return doc.photos.some((x) => x.cull === 'pick');
      } catch { return false; }
    })(), `${ghi2.length} lượt ghi`);
  }

  /* ── PH-04 · design: khung hiển thị im lặng (đã canh ở PH-01), việc thật thì ghi ───────────── */
  console.log('PH-04 · design: dựng canvas thứ hai → 1 lượt ghi, payload parse được, có savedAt');
  {
    xoaSo();
    st().startBlankCanvas({ w: 800, h: 800, background: { kind: 'solid', color: '#000000' } });
    await quaNhipLuu();
    const ghi = ghiCua(DESIGN_SESSION_FILE);
    check('đúng 1 lượt ghi design-session', ghi.length === 1, `${ghi.length} lượt`);
    if (ghi.length === 1) {
      let ok = false; let soCanvas = 0; let savedAt: unknown = null;
      try {
        const doc = parseDesignSessionDoc(ghi[0].contents);
        soCanvas = doc.canvases.length;
        savedAt = JSON.parse(ghi[0].contents).savedAt;
        ok = true;
      } catch { ok = false; }
      check('payload design parse được, đủ 2 canvas, có savedAt',
        ok && soCanvas === 2 && typeof savedAt === 'string' && savedAt !== '', `canvases=${soCanvas}`);
    } else {
      check('payload design parse được, đủ 2 canvas, có savedAt', false, 'không có đúng 1 lượt ghi để soi');
    }
    /* Đối chứng: chọn lại chính ảnh đang mở (không đổi gì) rồi bắn thêm khung hiển thị —
       design vẫn phải im. */
    xoaSo();
    const idThuong = st().photoIds[0];
    st().selectPhoto(idThuong);
    await quaNhipLuu();
    xoaSo();
    st()._applyAfter(idThuong, 'blob:phien/doi-chung', 1, 5, true);
    await quaNhipLuu();
    check('khung hiển thị sau đó: design vẫn 0 serialize', demDesignDoc === 0, `${demDesignDoc} lượt`);
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:phien ĐỎ — ${failed} ca hỏng`);
}
