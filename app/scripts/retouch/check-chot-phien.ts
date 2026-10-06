/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * GATE CHỐT PHIÊN — «engine chết KHÔNG được khoá đường GHI của thứ không cần engine» (12/09)
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-chot-phien.ts
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LỖI ĐƯỢC CANH, KỂ BẰNG NGƯỜI
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * Hôm qua Boss mở 300 ảnh trong Retouch ⇒ `sessions/retouch-session.json` CÓ nội dung. Hôm nay
 * sidecar Python không dậy — đúng ca mà SH-12 và nút «Khởi động lại engine» sinh ra để chữa, tức
 * nó đã xảy ra thật. Boss thấy chip đỏ, nhún vai, quay sang làm Fast Cut / Download cả buổi (hai
 * workspace ấy KHÔNG cần engine Python). Trong lúc đó anh mở thanh Buổi chụp, đổi trạng thái một
 * buổi, thêm một buổi mới. Màn hình hiện đủ, không một dòng lỗi. Đóng app. Mở lại: trống trơn.
 *
 * Vì sao: `restoreRetouchSession()` `await whenEngineReady()`, mà bản cũ của hàm ấy chỉ subscribe
 * và chờ — không trần, không đường thoát. Engine chết ⇒ promise treo vĩnh viễn ⇒
 * `.finally(markRetouchRestored)` không chạy ⇒ `retouchRestoreDone` không resolve ⇒
 * `buoiChupPersist.ts` kẹt ở `await` ngay TRƯỚC `daNap = true`, mà `scheduleSave()` mở đầu bằng
 * `if (!daNap) return;`. Cổng ghi sổ buổi chụp KHÔNG BAO GIỜ mở trong cả phiên. Sổ buổi chụp là
 * JSON thuần, không đụng engine một byte — nó không có lý do gì phải chết theo engine.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * NĂM PHÉP, VÀ VÌ SAO ĐÚNG NĂM PHÉP ẤY
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *   CHOT-00  ĐỐI CHỨNG ĐỎ, chạy MỖI LƯỢT. Dựng lại ĐÚNG bản cũ của `whenEngineReady` (subscribe,
 *            không trần) trong chính môi trường này rồi đòi bàn đo kết luận «TREO». Một bàn đo
 *            không phân biệt được promise-treo với promise-đã-xong sẽ cho CHOT-01 xanh dù mã còn
 *            nguyên bệnh — và đó là loại cổng nguy hiểm nhất.
 *   CHOT-01  ENGINE CHẾT + CÓ FILE PHIÊN ⇒ chốt `retouchRestoreDone` vẫn phải mở, trong trần.
 *   CHOT-02  …và cổng GHI sổ buổi chụp phải mở theo: sửa một buổi ⇒ có lượt ghi đĩa THẬT mang
 *            đúng nội dung vừa sửa. Đây là phép nói đúng câu chuyện của Boss.
 *   CHOT-03  ĐỐI CHỨNG DƯƠNG: engine SỐNG thì cũng phải ghi. Nếu dòng này đỏ thì CHOT-02 xanh vì
 *            bàn đo đếm nhầm, không phải vì mã đúng.
 *   CHOT-04  BẤT BIẾN CŨ CÒN NGUYÊN: engine chết thì KHÔNG được dựng lại ảnh. Cái chờ ấy sinh ra
 *            vì `loadThumbs` dán `unreadable` OAN cả lô khi engine chết, và vì `restoreSession`
 *            tự bỏ qua khi thư viện đã có việc (lỗi im lặng 20/08 — 300 ảnh không bao giờ về).
 *            Chữa đường GHI mà mở lại cái bẫy ấy là «chữa xong một NỬA còn tệ hơn chưa chữa».
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moMoiTruong } from '../cut/dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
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
g.URL.createObjectURL = () => 'blob:chot';
g.URL.revokeObjectURL = () => {};

/* ── FILE PHIÊN GIẢ TRÊN «ĐĨA» ────────────────────────────────────────────────────────────────
   `retouch-session.json` PHẢI CÓ NỘI DUNG, và đó là nửa còn lại của kịch bản: file rỗng thì
   `restoreRetouchSession` thoát sớm ở `if (!text) return;` và không bao giờ chạm cái chờ engine.
   Bệnh chỉ hiện ra với một Boss đã làm việc hôm qua. */
const anhGia = (p: string) => ({
  path: p, rating: 0, cull: null, params: {}, buoiId: null,
});
const PHIEN_RETOUCH = JSON.stringify({
  format: 'retouch-session',
  version: 1,
  photos: [anhGia('/tmp/chot/IMG_0001.JPG'), anhGia('/tmp/chot/IMG_0002.JPG')],
  photoId: '/tmp/chot/IMG_0001.JPG',
  selectedIds: [],
  section: 'color',
});
const SO_BUOI = JSON.stringify({
  format: 'buoi-chup',
  version: 1,
  buois: [{
    id: 'buoi-nha-lan', tenKhach: 'Nhà Lan', ngayChup: '2026-09-11', ghiChu: '',
    trangThai: 'chua-chinh', thuMucGoc: [], presetMacDinh: null, khuonXuatId: null,
    exportPrefs: null, cull: {}, taoLuc: 1_757_548_800_000, suaLuc: 1_757_548_800_000,
  }],
  buoiId: null,
});

interface LuotGhi { ten: string; contents: string }
const soGhi: LuotGhi[] = [];
const THU_MUC = '/tmp/chot/appdata/sessions';
const dia = new Map<string, string>([
  [`${THU_MUC}/retouch-session.json`, PHIEN_RETOUCH],
  [`${THU_MUC}/buoi-chup.json`, SO_BUOI],
]);
/* CẦU TAURI GIẢ — đúng BA lệnh mà `sessionPersist.ts` thật sự gọi (`doc_file_phien` để đọc,
   `save_text_file` để ghi, cộng hai lệnh path của plugin). Không mô phỏng thừa: một cây giả rộng
   hơn cái thật là chỗ để gate xanh trên một đường mã không tồn tại. */
(g.window as any).__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: any) => {
    if (cmd === 'plugin:path|resolve_directory') return '/tmp/chot/appdata';
    if (cmd === 'plugin:path|join') return (args?.paths ?? []).join('/');
    if (cmd === 'save_text_file') {
      const ten = `${String(args?.directory ?? '')}/${String(args?.fileName ?? '')}`;
      soGhi.push({ ten, contents: String(args?.contents ?? '') });
      dia.set(ten, String(args?.contents ?? ''));
      return null;
    }
    if (cmd === 'doc_file_phien' || cmd === 'read_text_file') {
      const t = dia.get(String(args?.path ?? ''));
      if (t === undefined) throw new Error(`khong co file: ${String(args?.path ?? '')}`);
      return t;
    }
    /* `<Header>` nghe `service-failed`/`service-restarted` ngay lúc mount. Trả một id giả là
       đủ: gate này không đo đường ấy, nhưng để nó NÉM thì cây React chết giữa lượt dựng. */
    if (cmd === 'plugin:event|listen') return 1;
    if (cmd === 'plugin:event|unlisten') return null;
    throw new Error(`lenh la: ${cmd}`);
  },
  transformCallback: (cb: any) => cb,
  unregisterCallback: () => {},
  convertFileSrc: (p: string) => `asset://${p}`,
};

/* `@tauri-apps/api/event` gỡ tay nghe qua một global RIÊNG, không qua `__TAURI_INTERNALS__` —
   thiếu nó thì lượt unmount của `<Header>` ném giữa passive effect của React. */
(g.window as any).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };

/* ── ENGINE CHẾT THẬT: cắt `fetch`, không dán nhãn vào store ──────────────────────────────────
   `setState({healthState:'unreachable'})` bị chính vòng /health ghi đè ở nhịp sau, nên nó đo
   nhầm màn. Cắt `fetch` là cắt đúng thứ một engine chết cắt — cùng lệ với `do-pin.ts`. */
let engineChet = true;
g.fetch = async (url: string) => {
  if (engineChet) throw new Error('engine offline (giả)');
  return {
    ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
    blob: async () => ({ size: 0, type: 'image/jpeg' }),
    json: async () =>
      String(url).includes('/presets') ? { presets: [], dir: '/tmp' }
        : String(url).includes('/health') ? { ok: true, app: 'x', version: '0', apiVersion: '0', missing: [], platform: 'test', features: [] }
          : {},
    text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null, url: String(url),
  };
};
g.window.fetch = g.fetch;

const nghi = (ms: number) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

/** Promise đã settle chưa, trong `ms` — bàn đo của CHOT-00/01. */
async function daXong(p: Promise<unknown>, ms: number): Promise<boolean> {
  const moc = Symbol('treo');
  return (await Promise.race([p.then(() => moc, () => moc), nghi(ms).then(() => null)])) === moc;
}

/* TRẦN ĐỌC TỪ NGUỒN, KHÔNG CHÉP TAY (12/09). Bản đầu viết `const TRAN_MS = 20_000` kèm câu
   «Giữ khớp với useStore.ts» — tức một vật mang sự thật THỨ HAI, và nó lệch ngay lượt sau: trần
   thật lên 35 s (phải ≥ `READY_TIMEOUT` 30 s của Rust, xem chú thích tại chỗ khai) và cổng này
   đỏ ba phép trong khi mã hoàn toàn đúng. Nay đọc thẳng con số từ mã. */
const TRAN_MS = (() => {
  const src = readFileSync(join(APP, 'src', 'store', 'useStore.ts'), 'utf8');
  const m = src.match(/const TRAN_CHO_ENGINE_MS = ([\d_]+);/);
  if (!m) throw new Error('không đọc được `TRAN_CHO_ENGINE_MS` từ useStore.ts — cập nhật mốc của cổng');
  return Number(m[1].replace(/_/g, ''));
})();
const BIEN_MS = 6_000;

/* HAI TRẦN CHỜ ENGINE PHẢI CÙNG MỘT CÂU CHUYỆN. Rust `READY_TIMEOUT` là hợp đồng «engine chậm
   nhất trong studio vẫn được coi là sống trong ngần ấy giây». Trần phía TS mà NGẮN HƠN thì nó bỏ
   cuộc trước Rust và nói «engine offline» về một engine đang khởi động đúng luật — đúng con bug
   20/08, nhìn từ phía bên kia. Không có phép này thì hai con số tự do trôi khỏi nhau. */
const GIAY_RUST = (() => {
  const src = readFileSync(join(APP, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  return Number(src.match(/READY_TIMEOUT: Duration = Duration::from_secs\((\d+)\)/)?.[1] ?? NaN);
})();

export async function main(): Promise<void> {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useStore, retouchRestoreDone } = await import('../../src/store/useStore');
  const { App } = await import('../../src/App');
  const st = () => useStore.getState() as any;

  console.log('CHOT-00 · đối chứng đỏ — bàn đo phải phân biệt được promise TREO với promise XONG');
  {
    /* BẢN CŨ DỰNG LẠI NGUYÊN VĂN: subscribe chờ healthState, không trần, không đường thoát.
       Engine đang chết nên nó KHÔNG BAO GIỜ settle — và bàn đo phải nói đúng điều đó. */
    const banCu = new Promise<void>((resolve) => {
      const thoi = useStore.subscribe((s: any) => {
        if (s.healthState === 'ok' || s.healthState === 'degraded') { thoi(); resolve(); }
      });
    });
    check('bản CŨ (không trần) TREO khi engine chết', !(await daXong(banCu, 1500)));
    check('bàn đo nhận ra một promise ĐÃ xong', await daXong(Promise.resolve(), 1500));
  }

  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(App)); });

  console.log(`CHOT-01 · engine chết + có file phiên — chốt phải mở trong trần ${TRAN_MS / 1000} s`);
  const moChot = await daXong(retouchRestoreDone, TRAN_MS + BIEN_MS);
  check('`retouchRestoreDone` resolve dù engine không bao giờ dậy', moChot);

  console.log('CHOT-02 · …và cổng GHI sổ buổi chụp mở theo (đây là câu chuyện của Boss)');
  {
    await act(async () => {});
    await nghi(300);
    const truoc = soGhi.length;
    await act(async () => { st().taoBuoi({ tenKhach: 'Nhà Lan lúc engine chết' }); });
    /* Chờ quá hằng debounce của sổ buổi (400 ms) + một nhịp chuỗi ghi. Không so đồng hồ với
       đồng hồ: ngủ bằng đúng hằng rồi ĐẾM, đúng lệ của `check-phien-dem`. */
    await nghi(1200);
    const moi = soGhi.slice(truoc).filter((w) => w.ten.includes('buoi-chup.json'));
    check('sửa sổ buổi ⇒ CÓ lượt ghi đĩa', moi.length >= 1, `${moi.length} lượt ghi`);
    check(
      'nội dung ghi mang đúng buổi vừa tạo',
      moi.some((w) => w.contents.includes('Nhà Lan lúc engine chết')),
      moi.length ? `${moi[moi.length - 1].contents.length} byte` : '(không có lượt ghi nào)',
    );
  }

  console.log('CHOT-04 · bất biến cũ còn nguyên — engine chết thì KHÔNG dựng lại ảnh');
  check(
    'thư viện vẫn trống (file phiên trên đĩa còn nguyên cho lần mở sau)',
    st().photoIds.length === 0,
    `${st().photoIds.length} ảnh`,
  );
  check(
    'file phiên KHÔNG bị đè bằng một phiên rỗng',
    (dia.get(`${THU_MUC}/retouch-session.json`) ?? '').includes('IMG_0001'),
  );

  console.log('CHOT-03 · đối chứng dương — engine SỐNG thì cũng phải ghi (bàn đo không mù)');
  {
    engineChet = false;
    await act(async () => { await st().checkHealth(); });
    await nghi(300);
    const truoc = soGhi.length;
    await act(async () => { st().taoBuoi({ tenKhach: 'Nhà Lan khi engine sống' }); });
    await nghi(1200);
    const moi = soGhi.slice(truoc).filter((w) => w.ten.includes('buoi-chup.json'));
    check('engine sống ⇒ cũng CÓ lượt ghi đĩa', moi.length >= 1, `${moi.length} lượt ghi`);
  }

  await act(async () => { root.unmount(); });

  check(
    'CP-9 trần chờ engine phía TS PHẢI ≥ `READY_TIMEOUT` của Rust (đọc CẢ HAI từ nguồn)',
    Number.isFinite(GIAY_RUST) && TRAN_MS >= GIAY_RUST * 1000,
    `Rust ${GIAY_RUST} s · TS ${TRAN_MS / 1000} s`,
  );

  console.log('');
  console.log(`  ${passed} ✓ · ${failed} ✗`);
  if (failed > 0) {
    process.exitCode = 1;
    throw new Error(`check:chotphien — ${failed} phép đỏ`);
  }
}
