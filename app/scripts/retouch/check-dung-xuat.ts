/**
 * GATE «NÚT DỪNG CỦA LÔ XUẤT ⌘E» — `npm run check:xuat:dung` (mũi VIDEOPLAYER, 30/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI BỆNH, ĐỀU TÁI HIỆN ĐƯỢC TRƯỚC KHI VÁ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 1. KHÔNG CÓ NÚT NÀO. `useStore.cancelExport` là MÃ CHẾT kể từ commit sinh ra nó: `grep -rn
 *    cancelExport src` ra 0 lời gọi từ component, `git log -S cancelExport` cho thấy nó chưa
 *    từng được nối. Người dùng bấm ⌘E cho 200 ảnh thì header hiện phần trăm và KHÔNG có đường
 *    nào dừng — trong khi lô của HỘP THOẠI Xuất thì có nút Huỷ ngay trong hộp.
 * 2. NÚT CÓ RỒI VẪN RƠI VÀO KHOẢNG KHÔNG Ở KHOẢNH ĐẦU. `startExport` đặt `job` với `id: ''`
 *    ngay lúc bấm rồi mới đi làm việc chậm (import động `designRender`, tới 3 lượt `/health`
 *    tươi, dựng lớp design cho cả lô, sau cùng mới `POST /jobs`). `cancelExport` bản cũ mở đầu
 *    bằng `if (!job?.id) return;` — tức mọi cú bấm trong khoảnh ấy biến mất không dấu vết. Đây
 *    ĐÚNG hình dạng bug §N6 (`BAY-NATIVE.md`) mà đợt 1 vừa vá cho MiniMax, lần này ở JS.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NĂM PHÉP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   XD-1  DỪNG TRƯỚC KHI CÓ id (engine treo ở `/health`): màn hình phải nói «đang dừng» NGAY,
 *         và khi khúc chậm chạy xong thì lô kết thúc ở trạng thái CUỐI `cancelled` — và
 *         **KHÔNG một `POST /jobs` nào được gửi đi**. Chưa gửi gì thì đường huỷ đúng là đừng gửi.
 *   XD-2  DỪNG ĐÚNG LÚC ĐANG GỬI (treo ở `POST /jobs`): job đã tồn tại bên engine, nên phải có
 *         một `DELETE /jobs/{id}` ĐÚNG id ấy bay đi ngay sau khi id về. Đây là cửa bia mộ số 2.
 *   XD-3  DỪNG SAU KHI CÓ id (đường thường): vẫn phải là một `DELETE` đúng id — không được hồi
 *         quy vì hai cửa mới ở trên.
 *   XD-4  NÚT TRÊN HEADER CÓ THẬT VÀ BẤM ĐƯỢC ở CẢ HAI khoảnh: mount `<Header>` thật, lô chưa
 *         có id ⇒ bấm là `cancelling` bật; lô đã có id ⇒ bấm là `DELETE` bay đi. Và khi không
 *         có lô nào thì nút phải VẮNG (đối chứng âm — một nút Dừng thường trực là một nút chết).
 *   XD-5  BIA MỘ KHÔNG GIẾT LÔ SAU: bấm Dừng khi chẳng có lô nào, rồi xuất một lô mới — lô ấy
 *         phải chạy bình thường. (Bộ đếm lượt, không phải một cờ boolean.)
 *
 * ĐỎ ĐƯỢC: trả `cancelExport` về `if (!job?.id) return;` thì XD-1 đỏ 3 phép và XD-4 đỏ 1 phép.
 *
 * Chạy qua run-vite (store nhập động `designRender`, thứ kéo theo asset/CSS):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-dung-xuat.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.URL.createObjectURL = () => 'blob:dungxuat';
g.URL.revokeObjectURL = () => {};

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/* ── ENGINE GIẢ ────────────────────────────────────────────────────────────────────────────
   Một router nhỏ, hai cái VAN treo được (`vanHealth`, `vanPost`) và một cuốn SỔ mọi lời gọi.
   Van là thứ làm cho phép thử KHÔNG phải một phép đo giờ: khoảnh «chưa có id» được giữ mở đúng
   bằng ý muốn của gate, không phải bằng một `setTimeout` hy vọng chạy kịp. */
interface LoiGoi {
  method: string;
  url: string;
}
const so: LoiGoi[] = [];
let vanHealth: (() => void) | null = null;
let vanPost: (() => void) | null = null;
let idKeTiep = 'job-1';

const traLoi = (data: unknown) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  headers: { get: () => 'application/json' },
  json: async () => data,
  text: async () => JSON.stringify(data),
  arrayBuffer: async () => new ArrayBuffer(0),
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  body: null,
  url: 'http://engine',
});

g.fetch = async (url: string, init?: RequestInit) => {
  const u = String(url);
  const method = (init?.method ?? 'GET').toUpperCase();
  so.push({ method, url: u });

  if (u.includes('/health')) {
    if (vanHealth) await new Promise<void>((r) => (vanHealth = r));
    return traLoi({ ok: true, version: '4.0.0', missing: [], features: ['tiff16', 'outName', 'exifOut', 'canvas', 'collage'] });
  }
  if (u.includes('/jobs') && method === 'POST') {
    if (vanPost) await new Promise<void>((r) => (vanPost = r));
    return traLoi({ id: idKeTiep, state: 'queued', done: 0, total: 1, error: null, outputs: [] });
  }
  if (u.includes('/events')) {
    // Luồng SSE không có thân: store rơi về vòng poll, đúng đường dự phòng thật của nó.
    return traLoi(null);
  }
  if (u.includes('/jobs/') && method === 'DELETE') return traLoi({ cancelled: false });
  if (u.includes('/jobs/')) {
    return traLoi({ id: idKeTiep, state: 'cancelled', done: 0, total: 1, error: null, outputs: [] });
  }
  return traLoi({});
};
g.window.fetch = g.fetch;

const dem = (method: string, phan: string): number =>
  so.filter((l) => l.method === method && l.url.includes(phan)).length;

const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function main(): Promise<void> {
  console.log('\n═══ NÚT DỪNG CỦA LÔ XUẤT ⌘E\n');

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/store/useStore');
  const { Header } = await import('../../src/components/Header');

  const ANH = '/tmp/dungxuat/A.JPG';
  const dungLo = async (): Promise<void> => {
    useStore.setState({ job: null });
    if (!useStore.getState().photos[ANH]) useStore.getState().addPhotos([ANH]);
    /* Định dạng TIFF ⇒ `startExport` bắt buộc hỏi `/health` TƯƠI trước khi gửi job. Đó là khúc
       chậm rẻ nhất để mở khoảnh «đã có job trên màn, chưa có id» — đúng khoảnh của bug. */
    useStore.setState({ exportSettings: { ...useStore.getState().exportSettings, format: 'tiff' } as never });
    await nghi(20);
  };

  // ── XD-1 · Dừng TRƯỚC khi có id ───────────────────────────────────────────────────────────
  console.log('─── XD-1. Dừng trong khoảnh «chưa có id» (engine treo ở /health)');
  {
    await dungLo();
    so.length = 0;
    vanHealth = () => {};
    let xong = false;
    const chay = useStore.getState().startExport([ANH]).then(() => {
      xong = true;
    });
    await nghi(30);
    const job1 = useStore.getState().job;
    check('lô đã lên màn nhưng CHƯA có id (đúng khoảnh của bug)', job1 !== null && job1.id === '', `id="${job1?.id ?? '—'}"`);
    check('chưa gửi POST /jobs nào', dem('POST', '/jobs') === 0, `${dem('POST', '/jobs')}`);

    await useStore.getState().cancelExport();
    check('bấm Dừng ⇒ màn hình nói NGAY «đang dừng»', useStore.getState().job?.cancelling === true);

    // Mở van: khúc chậm chạy tiếp và phải thấy bia mộ.
    (vanHealth as unknown as () => void)();
    vanHealth = null;
    await chay;
    check('khúc chậm chạy xong', xong);
    const job2 = useStore.getState().job;
    check('lô kết thúc ở trạng thái CUỐI «cancelled»', job2?.state === 'cancelled', `state=${job2?.state}`);
    check('KHÔNG một POST /jobs nào bay đi (chưa gửi thì đừng gửi)', dem('POST', '/jobs') === 0, `${dem('POST', '/jobs')}`);
    check('không kẹt ở «đang dừng»', job2?.cancelling === false, `cancelling=${String(job2?.cancelling)}`);
  }

  // ── XD-2 · Dừng ĐÚNG LÚC đang gửi POST /jobs ─────────────────────────────────────────────
  console.log('─── XD-2. Dừng đúng khoảnh `POST /jobs` đang bay (cửa bia mộ số 2)');
  {
    await dungLo();
    so.length = 0;
    idKeTiep = 'job-2';
    vanPost = () => {};
    const chay = useStore.getState().startExport([ANH]);
    await nghi(40);
    check('POST /jobs đã bay, id chưa về', dem('POST', '/jobs') === 1 && useStore.getState().job?.id === '');
    await useStore.getState().cancelExport();
    (vanPost as unknown as () => void)();
    vanPost = null;
    await chay;
    await nghi(30);
    check('DELETE /jobs/job-2 đã bay đi (lô dừng THẬT bên engine)', dem('DELETE', '/jobs/job-2') === 1, `${dem('DELETE', '/jobs/job-2')}`);
    const job = useStore.getState().job;
    check('lô về trạng thái CUỐI', job !== null && (job.state === 'cancelled' || job.state === 'done'), `state=${job?.state}`);
  }

  // ── XD-3 · Dừng SAU khi có id (đường thường, chống hồi quy) ───────────────────────────────
  console.log('─── XD-3. Dừng sau khi đã có id (đường huỷ thường)');
  {
    await dungLo();
    so.length = 0;
    idKeTiep = 'job-3';
    await useStore.getState().startExport([ANH]);
    check('lô đã có id', useStore.getState().job?.id === 'job-3', `id=${useStore.getState().job?.id}`);
    await useStore.getState().cancelExport();
    await nghi(30);
    check('DELETE /jobs/job-3 đã bay đi', dem('DELETE', '/jobs/job-3') === 1, `${dem('DELETE', '/jobs/job-3')}`);
    check('lô về «cancelled»', useStore.getState().job?.state === 'cancelled', `state=${useStore.getState().job?.state}`);
  }

  // ── XD-4 · Nút trên Header ───────────────────────────────────────────────────────────────
  console.log('─── XD-4. Nút Dừng trên header: có mặt, bấm được, và biết vắng mặt');
  {
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const noop = (): void => {};
    const veHeader = async (): Promise<void> => {
      await act(async () => {
        root.render(
          React.createElement(Header, {
            workspace: 'retouch',
            onWorkspaceChange: noop,
            healthState: 'ok',
            health: { ok: true, version: '4.0.0', missing: [] } as never,
            onUndo: noop, onRedo: noop, canUndo: true, canRedo: true,
            onOpenPhotos: noop, onAddPhotos: noop, onStartBlank: noop, onCollage: noop,
            onOpenExportDialog: noop, onExport: noop, onOpenControlCenter: noop,
            onToggleTheme: noop, onToggleFaceOverlay: noop, onClearAll: noop,
            exportCount: 1,
          } as never),
        );
      });
    };
    const nutDung = (): HTMLButtonElement | null =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => (b.getAttribute('aria-label') ?? '').toLowerCase() === 'stop' || (b.getAttribute('aria-label') ?? '') === 'Dừng',
      ) ?? null;

    // (a) ĐỐI CHỨNG ÂM: không có lô nào ⇒ không có nút.
    useStore.setState({ job: null });
    await veHeader();
    check('không có lô đang chạy ⇒ KHÔNG bày nút Dừng', nutDung() === null);

    // (b) Lô CHƯA có id — đúng khoảnh của bug §N6.
    so.length = 0;
    useStore.setState({
      job: {
        id: '', state: 'queued', done: 0, total: 200, error: null, outputs: [],
        currentPath: null, startedAt: Date.now(), transport: 'sse', cancelling: false, frac: 0, stage: null,
      } as never,
    });
    await veHeader();
    const nutA = nutDung();
    check('lô đang chạy (chưa có id) ⇒ nút Dừng có mặt và bấm được', nutA !== null && !nutA.disabled);
    await act(async () => {
      nutA?.click();
    });
    await nghi(20);
    check('bấm nút ⇒ store nhận cú Dừng (cancelling bật)', useStore.getState().job?.cancelling === true);
    await veHeader();
    check('đang dừng ⇒ nút mờ đi, không bấm được lần hai', nutDung()?.disabled === true);

    // (c) Lô ĐÃ có id — bấm là DELETE bay đi.
    so.length = 0;
    idKeTiep = 'job-4';
    useStore.setState({
      job: {
        id: 'job-4', state: 'running', done: 3, total: 200, error: null, outputs: [],
        currentPath: null, startedAt: Date.now(), transport: 'sse', cancelling: false, frac: 0, stage: null,
      } as never,
    });
    await veHeader();
    await act(async () => {
      nutDung()?.click();
    });
    await nghi(30);
    check('bấm nút khi đã có id ⇒ DELETE /jobs/job-4 bay đi', dem('DELETE', '/jobs/job-4') === 1, `${dem('DELETE', '/jobs/job-4')}`);

    await act(async () => {
      root.unmount();
    });
    host.remove();
  }

  // ── XD-5 · Bia mộ của lô trước không giết lô sau ─────────────────────────────────────────
  console.log('─── XD-5. Cú Dừng lạc chỗ không được giết lô kế tiếp');
  {
    useStore.setState({ job: null });
    await useStore.getState().cancelExport(); // không có lô nào: phải là một cú bấm vô hại
    await dungLo();
    so.length = 0;
    idKeTiep = 'job-5';
    await useStore.getState().startExport([ANH]);
    check('lô mới vẫn được gửi đi bình thường', dem('POST', '/jobs') === 1 && useStore.getState().job?.id === 'job-5',
      `POST=${dem('POST', '/jobs')} id=${useStore.getState().job?.id}`);
    check('lô mới KHÔNG bị đánh dấu đang dừng', useStore.getState().job?.cancelling !== true);
    useStore.setState({ job: null });
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:xuat:dung ĐỎ — ${failed} phép hỏng`);
  console.log('✓ XANH: lô ⌘E dừng được ở CẢ HAI khoảnh, và nút Dừng có thật trên header.');
}
