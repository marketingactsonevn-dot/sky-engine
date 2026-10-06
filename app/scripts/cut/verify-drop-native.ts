/**
 * GATE `check:cut:thanative` — ĐƯỜNG KÉO-THẢ NATIVE, TỪ SỰ KIỆN CỦA WRY TỚI SỐ NGUỒN TRÊN TIMELINE.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO GATE NÀY RA ĐỜI — MỘT LỖ NGHIỆM THU, KHÔNG PHẢI MỘT TÍNH NĂNG MỚI (30/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản 3.9 phát hành với móc `performDragOperation:` CÀI ĐƯỢC (bản cài in đúng dòng «đã móc … trên
 * lớp wry::wkwebview…»), và cả «nghiệm thu» của mũi ấy là chính dòng log đó. Cú thả THẬT thì không
 * ai dựng được, nên không ai đo. Đại ca thả 3 file .mp4 vào Fast Cut và nhận:
 *
 *   «That is not a video file - drop an mp4/mov/mkv, or use the SOURCE button.»
 *
 * CĂN NGUYÊN (truy bằng mã, không bằng phỏng đoán): câu ấy nổ ở đúng một chỗ — `CutWorkspace`,
 * nhánh `!keep.length` — và `keep` chỉ rỗng khi `names` rỗng, tức `paths` VÀ `files` cùng rỗng.
 * Đường duy nhất giao một payload như thế là nhánh `dragText` của `initNative`. Nghĩa là wry đưa
 * về `paths: []` cho một cú thả BA FILE, còn `dropRouter` chỉ hỏi kho Rust khi `paths.length > 0`
 * — nên cái kho đầy ba đường dẫn nằm đó không ai mở, và cú thả FILE bị định tuyến thành cú thả CHỮ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GATE NÀY ĐO ĐÚNG ĐƯỜNG ẤY, KHÔNG ĐO MỘT BẢN SAO CỦA NÓ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cắt đúng MỘT cửa: `window.__TAURI_INTERNALS__` (cùng cách `verify-shell` và `check-hang-cho`
 * làm — KHÔNG mock module). Từ cửa đó trở vào là mã THẬT: `@tauri-apps/api/webview` thật dựng
 * `onDragDropEvent`, `dropRouter.initNative` thật định tuyến, `CutWorkspace` thật mount và đăng ký
 * vùng `cut-source`, `useLoadSource` thật nạp. Payload bơm vào là payload MÓC THẬT SINH RA:
 * `paths` của wry + nội dung kho mà lệnh `drag_paths` trả.
 *
 * Bản web không đọc được path thật nên mỗi file là một câu «cannot be read» — ĐẾM số câu ấy là
 * đếm số nguồn Cut đã thử nạp (cùng thước đo mà `verify-source-handoff` đã dùng từ 27/08).
 *
 * ĐỐI CHỨNG ĐỎ (chạy tay khi sửa mã ở đây): trả `dropRouter.ts` về nhánh `if (paths.length)` bọc
 * quanh `dragPaths` ⇒ phép 1 và phép 3 ĐỎ với đúng câu «không phải file video» mà Đại ca thấy.
 *
 * Chạy: npx tsx scripts/cut/verify-drop-native.ts
 */
import { moMoiTruong } from './dom-that';

const failures: string[] = [];
let dem = 0;
const check = (label: string, ok: boolean, detail = '') => {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/** Cú thả đang được dựng: wry đưa gì, kho Rust có gì, `drag_text` trả gì. */
interface CuTha {
  wry: string[];
  kho: string[];
  chu: string | null;
}

async function main() {
  console.log('\n═══ Kéo-thả native: sự kiện wry → kho Rust → vùng cut-source → số nguồn\n');
  const { win } = moMoiTruong();
  win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  (globalThis as any).ResizeObserver = win.ResizeObserver;
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  (globalThis as any).matchMedia = win.matchMedia;
  /* jsdom không có `elementFromPoint`. Trả `null` là ĐÚNG ca thật đáng đo nhất: cú thả trượt mọi
     `data-drop-zone` thì router phải rơi về vùng mặc định của workspace đang mở (luật `zoneFor`). */
  win.document.elementFromPoint = () => null;
  (globalThis as any).fetch = async () => new Response('{}', { status: 404 });

  // ── CỬA IPC GIẢ — đúng một cửa, đặt ở chỗ `@tauri-apps/api` thật sự đi qua ────────────────
  const tayCam = new Map<number, (msg: unknown) => void>();
  const suKienCua = new Map<number, string>();
  let idKe = 1;
  let cu: CuTha = { wry: [], kho: [], chu: null };
  let daHoiKho = 0;
  /* Cửa thứ hai mà `@tauri-apps/api/event` đi qua khi GỠ tai nghe (`event.js::_unlisten`).
     Không có nó thì `unlisten()` cuối gate ném — và một gate xanh rồi ném ở dòng cuối là một
     gate ĐỎ với mã thoát ≠ 0 mà không ai đọc ra vì sao. */
  win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  win.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback(cb: (msg: unknown) => void) {
      const id = idKe++;
      tayCam.set(id, cb);
      return id;
    },
    async invoke(cmd: string, args: any) {
      if (cmd === 'plugin:event|listen') {
        suKienCua.set(args.handler, args.event);
        return args.handler;
      }
      if (cmd === 'plugin:event|unlisten') return null;
      if (cmd === 'drag_paths') {
        // LẤY-LÀ-XOÁ, đúng hợp đồng `keotha::drag_paths`: kho rỗng ⇒ `null`, không phải `[]`.
        daHoiKho += 1;
        const kho = cu.kho;
        cu = { ...cu, kho: [] };
        return kho.length ? kho : null;
      }
      if (cmd === 'drag_text') return cu.chu;
      if (cmd === 'drag_moc_trang_thai') return { daCai: true, lop: 'SkyTest', lyDo: null };
      return null;
    },
  };

  /** Bắn MỘT sự kiện `tauri://drag-drop` y như Tauri bắn. */
  function banTha(paths: string[]): void {
    for (const [id, ten] of suKienCua) {
      if (ten !== 'tauri://drag-drop') continue;
      tayCam.get(id)?.({ event: ten, id, payload: { paths, position: { x: 40, y: 40 } } });
    }
  }

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const router = await vite.ssrLoadModule('/src/lib/dropRouter.ts');
  const hostStore = (await vite.ssrLoadModule('/src/store/useStore.ts')).useStore;
  const cutStore = (await vite.ssrLoadModule('/src/cut/store/useStore.ts')).useStore;
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');

  const toasts: string[] = [];
  const goc = hostStore.getState().pushToast;
  hostStore.setState({
    pushToast: ((tone: string, text: string, o?: unknown) => {
      toasts.push(`${tone}:${text}`);
      return goc(tone as never, text, o as never);
    }) as never,
  });

  // ── 0. Hàm thuần `duongDanTuFileUrl` ────────────────────────────────────────────────────
  console.log('─── 0. file:// → đường dẫn (hàm thuần)');
  check('URL thẳng', router.duongDanTuFileUrl('file:///Users/a/v.mp4') === '/Users/a/v.mp4');
  check('%XX + tiếng Việt giải theo byte',
    router.duongDanTuFileUrl('file:///Users/nguy%E1%BB%85n/vi%20deo.mov') === '/Users/nguyễn/vi deo.mov',
    String(router.duongDanTuFileUrl('file:///Users/nguy%E1%BB%85n/vi%20deo.mov')));
  check('host localhost hợp lệ', router.duongDanTuFileUrl('file://localhost/Users/a/b.mp4') === '/Users/a/b.mp4');
  check('link http KHÔNG phải file', router.duongDanTuFileUrl('https://youtube.com/watch?v=x') === null);
  check('host lạ bị loại', router.duongDanTuFileUrl('file://maykhac.local/Users/a/b.mp4') === null);
  check('%XX hỏng ⇒ null, không đoán', router.duongDanTuFileUrl('file:///Users/a/%GZ.mp4') === null);

  // ── 1. Mount CutWorkspace thật + bật router native ──────────────────────────────────────
  console.log('\n─── 1. Mount CutWorkspace + initDropRouter (đường native)');
  cutStore.getState().clearAll();
  const { CutWorkspace } = await vite.ssrLoadModule('/src/cut/CutWorkspace.tsx');
  const mount = win.document.createElement('div');
  win.document.body.appendChild(mount);
  const root = createRoot(mount);
  await act(async () => {
    root.render(React.createElement(CutWorkspace));
  });
  const goRouter = await router.initDropRouter(() => 'cut-source');
  check('router đã cắm được tai nghe tauri://drag-drop', [...suKienCua.values()].includes('tauri://drag-drop'),
    JSON.stringify([...suKienCua.values()]));

  const nghi = async (ms = 60) => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
  };
  const demDaThu = () => toasts.filter((x) => /cannot be read|không đọc được/.test(x)).length;
  const coCauKhongPhaiVideo = () => toasts.some((x) => /not a video file|không phải file video/.test(x));

  // ── 2. CHÍNH BUG 3.9: wry về TAY KHÔNG, kho có đủ 3 ─────────────────────────────────────
  console.log('\n─── 2. wry trả paths: [] · kho Rust có 3 file (hình dạng bản cài 3.9)');
  toasts.length = 0;
  daHoiKho = 0;
  cu = { wry: [], kho: ['/tmp/kt-1.mp4', '/tmp/kt-2.mov', '/tmp/kt-3.mkv'], chu: 'file:///tmp/kt-1.mp4' };
  banTha([]);
  await nghi();
  check('router HỎI kho kể cả khi wry rỗng', daHoiKho === 1, `hỏi ${daHoiKho} lần`);
  check('Cut thử nạp ĐỦ 3 nguồn (không phải 0)', demDaThu() === 3, `đếm ${demDaThu()} — ${toasts.join(' | ')}`);
  check('KHÔNG có câu «đây không phải file video»', !coCauKhongPhaiVideo(), toasts.join(' | '));

  // ── 3. Hình dạng cũ vẫn phải chạy: wry trả 1, kho có 3 ─────────────────────────────────
  console.log('\n─── 3. wry trả 1 đường · kho có 3 (đừng làm hỏng thứ đang chạy)');
  toasts.length = 0;
  cu = { wry: ['/tmp/kt-1.mp4'], kho: ['/tmp/kt-1.mp4', '/tmp/kt-2.mov', '/tmp/kt-3.mkv'], chu: null };
  banTha(cu.wry);
  await nghi();
  check('kho dài hơn ⇒ dùng kho, đủ 3 nguồn', demDaThu() === 3, `đếm ${demDaThu()} — ${toasts.join(' | ')}`);

  // ── 4. KÉO ĐÚNG MỘT FILE — ca Đại ca vẫn dùng hằng ngày ────────────────────────────────
  console.log('\n─── 4. kéo ĐÚNG 1 file (wry 1 · kho 1)');
  toasts.length = 0;
  cu = { wry: ['/tmp/mot.mp4'], kho: ['/tmp/mot.mp4'], chu: null };
  banTha(cu.wry);
  await nghi();
  check('1 file ⇒ đúng 1 nguồn được thử nạp', demDaThu() === 1, `đếm ${demDaThu()} — ${toasts.join(' | ')}`);
  check('…và KHÔNG có câu «không phải file video»', !coCauKhongPhaiVideo(), toasts.join(' | '));

  // ── 5. MÓC KHÔNG CÀI ĐƯỢC (bản 3.8): kho rỗng, wry rỗng, chỉ còn chuỗi file:// ─────────
  console.log('\n─── 5. móc không cài được ⇒ chỉ còn drag_text = file://…');
  toasts.length = 0;
  cu = { wry: [], kho: [], chu: 'file:///tmp/khong%20moc.mp4' };
  banTha([]);
  await nghi();
  check('chuỗi file:// được hiểu là FILE, không phải link', demDaThu() === 1, `đếm ${demDaThu()} — ${toasts.join(' | ')}`);
  check('…và KHÔNG bị mắng «không phải file video»', !coCauKhongPhaiVideo(), toasts.join(' | '));

  // ── 6. THẢ THỨ KHÔNG PHẢI VIDEO — câu ấy VẪN phải nói ─────────────────────────────────
  console.log('\n─── 6. thả file KHÔNG phải video (đối chứng: câu mắng phải còn)');
  toasts.length = 0;
  cu = { wry: [], kho: ['/tmp/bai-hat.m4a'], chu: null };
  banTha([]);
  await nghi();
  check('m4a ⇒ Cut từ chối CÓ LỜI, đúng câu cũ', coCauKhongPhaiVideo(), toasts.join(' | '));
  check('…và không nạp nguồn nào', demDaThu() === 0, toasts.join(' | '));

  // ── 7. THẢ MỘT ĐƯỜNG LINK — vẫn đi đường chữ ──────────────────────────────────────────
  console.log('\n─── 7. thả một LINK (không phải file)');
  toasts.length = 0;
  cu = { wry: [], kho: [], chu: 'https://www.youtube.com/watch?v=abc' };
  banTha([]);
  await nghi();
  check('link http vào Cut ⇒ vẫn là cú thả CHỮ (Cut mắng đúng câu của nó)', coCauKhongPhaiVideo(), toasts.join(' | '));

  goRouter();
  await act(async () => {
    root.unmount();
  });

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ĐỎ: ${failures.length}/${dem} phép thử hỏng\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`✓ XANH: ${dem} phép thử — đường kéo-thả native mở kho Rust kể cả khi wry về tay không.`);
  await vite.close();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
