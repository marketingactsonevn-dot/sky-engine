/**
 * GATE `check:cut:quetcanh:ui` — NÚT «GỢI Ý CẮT» + MỐC TRÊN THƯỚC CHẠY THẬT (HM-FC-21).
 *
 *   npx tsx scripts/cut/verify-quet-canh-ui.ts
 *
 * `check:cut:quetcanh` canh LUẬT, Rust và đường áp trên store. Gate này canh DÂY: nút thật
 * (`Timeline/NutGoiYCat.tsx`) trong jsdom → bấm «Quét» → service thật (`goiYCatService`) → lượt quét
 * thật của dải highlight (`quetService`) → wrapper IPC thật (`nativeQuetRanhCanh`) → hộp nói đúng số →
 * mốc hiện trên thước (`MocGoiYCat` thật) → bấm «Chẻ theo cảnh» → store mang 5 mảnh. Chỉ một thứ là
 * giả: `window.__TAURI_INTERNALS__.invoke` — lệnh `quet_ranh_canh` trả CHÍNH bản chụp
 * `fixtures/quet-canh/canh.json` mà `cargo test quet_ranh_canh_lavfi_that` sinh ra trên ffmpeg thật.
 *
 * Năm cảnh:
 *   1. Chưa quét: nút hiện (desktop · chưa CSV · có nguồn), hộp nói việc nó làm, KHÔNG gọi IPC nào.
 *   2. Quét → đúng MỘT lời `quet_ranh_canh` trên ĐÚNG đường file → hộp «1 scene cut(s) · 2 black
 *      stretch(es)», chip đếm 3 trên nút; thước vẽ 1 vạch cắt ở 7 s (700 px ở 100 px/s) + 2 dải đen.
 *   3. «Chẻ theo cảnh» ⇒ 5 mảnh, 2 mảnh đen bỏ tick, hộp nói «Made 4 cut(s) and unticked 2…»; ⌘Z về 1.
 *   4. Huỷ giữa chừng: `cancel_cut` với ĐÚNG taskId của lượt quét; bảng gợi ý cũ KHÔNG đổi; hộp nói «cancelled».
 *   5. Có CSV ⇒ nút biến mất (không đụng đường cắt CSV).
 *   6. W02 — clip đã «Nghe ra chữ» (băng mang `vungLoi`, cắt 7 s rơi giữa lời 5,31–7,36 s): thước vẽ mốc 7 s MỜ
 *      (`cat-loi`, 0 vạch `cat`), hộp nói «1 of the scene cuts fall inside speech», «Chẻ theo cảnh» ra 4 mảnh và
 *      câu «Left 1 cut(s) inside speech whole.»; bấm lại ⇒ không chẻ, không mục lịch sử, câu «Nothing was split…»;
 *      gỡ `vungLoi` ⇒ thước về đúng vạch thường (đối chứng); bảng chỉ còn cắt giữa lời ⇒ nút TẮT, gỡ lời ⇒ bật.
 */
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moMoiTruong } from './dom-that';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

const CANH = JSON.parse(readFileSync(join(HERE, 'fixtures', 'quet-canh', 'canh.json'), 'utf8'));
const DUONG = '/Volumes/THE/canh.mp4';
const SO_GOI: Array<{ cmd: string; args: Record<string, unknown> }> = [];
/** Lượt quét treo tới khi bị huỷ (cảnh 4). */
let treo: { taskId: string; nha: (e: Error) => void } | null = null;
let cheDoTreo = false;

const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
    SO_GOI.push({ cmd, args });
    switch (cmd) {
      case 'quet_ranh_canh':
        if (cheDoTreo) {
          return new Promise((_ok, loi) => {
            treo = { taskId: args.taskId as string, nha: loi };
          });
        }
        return CANH;
      case 'cancel_cut':
        if (treo && treo.taskId === args.taskId) treo.nha(new Error('Cancelled'));
        return null;
      default:
        return null;
    }
  },
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
  transformCallback: () => 0,
};

// `listen('cut-progress')` của wrapper thật gỡ đăng ký qua plugin sự kiện khi lượt quét xong.
win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };

const cho = async (n = 8): Promise<void> => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0));
};

async function main(): Promise<void> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: APP,
    logLevel: 'error',
    appType: 'custom',
    // `ws: false`: không mở cổng HMR 24678 — nhiều làn chạy gate song song thì cổng ấy đã có chủ.
    server: { middlewareMode: true, hmr: false, ws: false },
    define: { __APP_VERSION__: '"0.0.0"' },
    // Kho gom dependency RIÊNG (ở worktree, `node_modules` là symlink chỉ-đọc về kho chính) — cùng lẽ
    // `SKY_VITE_CACHE` của `vite.config.ts`; không đặt thì vite ghi vào `node_modules/.vite` dùng chung.
    cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-quetcanh-ui-vite'),
  });
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const engineMod = await vite.ssrLoadModule('/src/cut/engine/index.ts');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { useGoiYCat } = await vite.ssrLoadModule('/src/cut/store/goiYCat.ts');
  const { NutGoiYCat } = await vite.ssrLoadModule('/src/cut/components/Timeline/NutGoiYCat.tsx');
  const { MocGoiYCat } = await vite.ssrLoadModule('/src/cut/components/Timeline/MocGoiYCat.tsx');

  check('môi trường giả là DESKTOP (isDesktop) — không thì cả gate đo nhánh web', engineMod.isDesktop === true);

  useStore.setState({
    sources: [{ id: 'n1', ref: { path: DUONG, name: 'canh.mp4', sizeBytes: 1 }, probe: { durationSec: 9.52 }, url: null }],
    segments: [
      { id: 'src-1', startTime: 0, endTime: 9.52, timelineStart: 0, tag: 'canh.mp4', isSource: true, isRetained: false, color: '#475467', cutMode: null, overlayIds: [], musicIds: [] },
    ],
    csvFileName: '',
    undoStack: [],
    redoStack: [],
  });

  const nutChinh = (): HTMLButtonElement | null => win.document.querySelector('button[data-goi-y-cat]');
  const hop = (): HTMLElement | null => win.document.querySelector('[data-goi-y-cat-hop]');
  const nut = (chu: string): HTMLButtonElement | undefined =>
    ([...win.document.querySelectorAll('button')] as HTMLButtonElement[]).find((b) => (b.textContent ?? '').trim() === chu);
  const vachCat = (): HTMLElement[] => [...win.document.querySelectorAll('[data-moc-goi-y="cat"]')] as HTMLElement[];
  const daiDen = (): HTMLElement[] => [...win.document.querySelectorAll('[data-moc-goi-y="den"]')] as HTMLElement[];

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      React.createElement(
        'div',
        null,
        React.createElement(NutGoiYCat),
        React.createElement('div', { 'data-cut-ruler': '' }, React.createElement(MocGoiYCat, { pixelsPerSecond: 100 })),
      ),
    );
  });

  /* ── 1 · chưa quét ─────────────────────────────────────────────────────────────────────── */
  console.log('\n─── 1 · chưa quét');
  check('nút «Cut suggestions» hiện trên thanh (desktop · chưa CSV · có nguồn)', (nutChinh()?.textContent ?? '').includes('Cut suggestions'));
  check('thước chưa có mốc nào', vachCat().length === 0 && daiDen().length === 0);
  await act(async () => {
    nutChinh()?.click();
    await cho();
  });
  check('bấm nút ⇒ hộp mở, nói việc nó làm, có nút «Scan»', (hop()?.textContent ?? '').includes('Find scene changes and black frames') && nut('Scan') !== undefined);
  check('mở hộp KHÔNG gọi IPC nào (không quét ngầm)', SO_GOI.length === 0, JSON.stringify(SO_GOI.map((g) => g.cmd)));

  /* ── 2 · quét ──────────────────────────────────────────────────────────────────────────── */
  console.log('\n─── 2 · quét');
  await act(async () => {
    nut('Scan')?.click();
    await cho(20);
  });
  const goiQuet = SO_GOI.filter((g) => g.cmd === 'quet_ranh_canh');
  check('đúng MỘT lời quet_ranh_canh, trên ĐÚNG đường file', goiQuet.length === 1 && goiQuet[0].args.path === DUONG, JSON.stringify(goiQuet.map((g) => g.args)));
  check('hộp nói «1 scene cut(s) · 2 black stretch(es)»', (hop()?.textContent ?? '').includes('1 scene cut(s) · 2 black stretch(es)'), hop()?.textContent ?? '(không hộp)');
  check('chip đếm 3 trên nút', (nutChinh()?.textContent ?? '').includes('3'), nutChinh()?.textContent ?? '');
  check('thước: 1 vạch cắt ở 700 px (7 s × 100 px/s)', vachCat().length === 1 && vachCat()[0].style.left === '700px', vachCat().map((v) => v.style.left).join(','));
  check(
    'thước: 2 dải đen [300,400) và [900, 952)',
    daiDen().length === 2 && daiDen()[0].style.left === '300px' && daiDen()[0].style.width === '100px' && daiDen()[1].style.left === '900px',
    daiDen().map((v) => `${v.style.left}/${v.style.width}`).join(','),
  );

  /* ── 3 · chẻ theo cảnh ─────────────────────────────────────────────────────────────────── */
  console.log('\n─── 3 · «Split at scene cuts»');
  await act(async () => {
    nut('Split at scene cuts')?.click();
    await cho();
  });
  const segs = useStore.getState().segments as Array<{ startTime: number; isRetained: boolean }>;
  check('5 mảnh, mảnh đen bỏ tick', segs.length === 5 && JSON.stringify(segs.map((s) => s.isRetained)) === '[true,false,true,true,false]', JSON.stringify(segs.map((s) => [s.startTime, s.isRetained])));
  check('hộp nói «Made 4 cut(s) and unticked 2 black piece(s)»', (hop()?.textContent ?? '').includes('Made 4 cut(s) and unticked 2 black piece(s)'), hop()?.textContent ?? '');
  // Mốc đã thành MÉP CLIP thì thước thôi vẽ vạch (mép clip đã là mốc nam châm — `mocTrenTimeline` bỏ mốc
  // sát mép < 40 ms); dải đen vẫn nằm đó vì mảnh đen vẫn còn trên timeline, chỉ bỏ tick.
  check('sau khi chẻ: vạch cắt 7 s biến thành mép clip (0 vạch), 2 dải đen còn', vachCat().length === 0 && daiDen().length === 2, `${vachCat().length} vạch · ${daiDen().length} dải`);
  await act(async () => {
    useStore.getState().undo();
    await cho();
  });
  check('⌘Z một lần ⇒ về thanh master', useStore.getState().segments.length === 1 && useStore.getState().segments[0].isSource === true);

  /* ── 4 · huỷ giữa chừng ────────────────────────────────────────────────────────────────── */
  console.log('\n─── 4 · huỷ giữa chừng');
  const bangTruoc = useGoiYCat.getState().theoDuong;
  cheDoTreo = true;
  SO_GOI.length = 0;
  await act(async () => {
    nut('Scan again')?.click();
    await cho();
  });
  check('đang quét: hộp có thanh tiến độ + nút «Cancel»', (hop()?.textContent ?? '').includes('Scanning') && nut('Cancel') !== undefined, hop()?.textContent ?? '');
  const taskId = SO_GOI.find((g) => g.cmd === 'quet_ranh_canh')?.args.taskId;
  await act(async () => {
    nut('Cancel')?.click();
    await cho(20);
  });
  const huy = SO_GOI.filter((g) => g.cmd === 'cancel_cut');
  check('«Cancel» gọi cancel_cut với ĐÚNG taskId của lượt quét', huy.length >= 1 && huy[0].args.taskId === taskId, JSON.stringify(huy.map((g) => g.args)));
  check('lượt huỷ KHÔNG đổi bảng gợi ý cũ (cùng tham chiếu)', useGoiYCat.getState().theoDuong === bangTruoc);
  check('hộp nói «cancelled»', (hop()?.textContent ?? '').includes('The scan was cancelled'), hop()?.textContent ?? '');
  cheDoTreo = false;

  /* ── 5 · có CSV ⇒ không nút ────────────────────────────────────────────────────────────── */
  console.log('\n─── 5 · có CSV');
  await act(async () => {
    useStore.setState({ csvFileName: 'nhat-ky.csv' });
    await cho();
  });
  check('đã có CSV ⇒ nút biến mất', nutChinh() === null);
  // Đối chứng: gỡ CSV thì nút về — phép trên không đo một nút đã chết từ trước.
  await act(async () => {
    useStore.setState({ csvFileName: '' });
    await cho();
  });
  check('đối chứng — gỡ CSV thì nút hiện lại', nutChinh() !== null);

  /* ── 6 · W02: cắt giữa lời ───────────────────────────────────────────────────────────── */
  console.log('\n─── 6 · W02 cắt giữa lời (băng phụ đề mang vungLoi)');
  const vachLoi = (): HTMLElement[] => [...win.document.querySelectorAll('[data-moc-goi-y="cat-loi"]')] as HTMLElement[];
  const clipNghe = (vungLoi?: unknown) => ({
    id: 'c1', startTime: 0, endTime: 9.52, timelineStart: 0, tag: 'c1', sourceId: 'n1', isRetained: true, color: '#7a5af8',
    cutMode: null, overlayIds: [], musicIds: [],
    subtitles: { cues: [{ batDau: 5.4, ketThuc: 7.3, chu: 'cô dâu là' }], ...(vungLoi ? { vungLoi } : {}) },
  });
  const VUNG_LOI = { tu: 0, den: 9.52, vung: [[0.03, 3.2], [5.31, 7.36], [9.47, 9.52]] };
  await act(async () => {
    useStore.setState({ segments: [clipNghe(VUNG_LOI)], undoStack: [], redoStack: [] });
    await cho();
  });
  check('thước: mốc 7 s vẽ MỜ (1 vạch cat-loi ở 700 px, 0 vạch cat thường)', vachLoi().length === 1 && vachLoi()[0].style.left === '700px' && vachCat().length === 0, `${vachLoi().length} mờ · ${vachCat().length} thường`);
  check('vạch mờ khác vạch thường (bg-warn-ink/40)', (vachLoi()[0]?.className ?? '').includes('bg-warn-ink/40'));
  check(
    'hộp nói «1 of the scene cuts fall inside speech» (dòng đếm riêng)',
    (win.document.querySelector('[data-goi-y-cat-loi]')?.textContent ?? '').includes('1 of the scene cuts fall inside speech'),
    hop()?.textContent ?? '',
  );
  await act(async () => {
    nut('Split at scene cuts')?.click();
    await cho();
  });
  const segsLoi = useStore.getState().segments as Array<{ startTime: number; isRetained: boolean }>;
  check('«Chẻ theo cảnh» KHÔNG chẻ 7 s: 4 mảnh [0,3,4,9]', segsLoi.length === 4 && JSON.stringify(segsLoi.map((x) => x.startTime)) === '[0,3,4,9]', JSON.stringify(segsLoi.map((x) => [x.startTime, x.isRetained])));
  check(
    'hộp nói «Made 3 cut(s)… Left 1 cut(s) inside speech whole.»',
    (hop()?.textContent ?? '').includes('Made 3 cut(s) and unticked 2 black piece(s)') && (hop()?.textContent ?? '').includes('Left 1 cut(s) inside speech whole.'),
    hop()?.textContent ?? '',
  );
  // Bấm LẠI: mốc ngoài lời đã là mép clip, chỉ còn cắt giữa lời ⇒ không chẻ gì, không mục lịch sử, câu nói thật lý do.
  const lichSuTruoc = useStore.getState().undoStack.length;
  await act(async () => {
    nut('Split at scene cuts')?.click();
    await cho();
  });
  check(
    'bấm lại «Chẻ theo cảnh» ⇒ vẫn 4 mảnh, không thêm mục lịch sử, hộp nói «Nothing was split - the 1 remaining cut(s) fall inside speech.»',
    useStore.getState().segments.length === 4 &&
      useStore.getState().undoStack.length === lichSuTruoc &&
      (hop()?.textContent ?? '').includes('Nothing was split - the 1 remaining cut(s) fall inside speech.'),
    `${useStore.getState().segments.length} mảnh · lịch sử ${lichSuTruoc} → ${useStore.getState().undoStack.length} · ${hop()?.textContent ?? ''}`,
  );
  await act(async () => {
    useStore.getState().undo();
    await cho();
  });
  await act(async () => {
    useStore.setState({ segments: [clipNghe()], undoStack: [], redoStack: [] });
    await cho();
  });
  // Câu kết quả của lượt áp trước (`tin`) còn trong hộp — soi đúng DÒNG ĐẾM `data-goi-y-cat-loi`, không cả hộp.
  const dongLoi = () => win.document.querySelector('[data-goi-y-cat-loi]');
  check(
    'đối chứng — băng KHÔNG vungLoi ⇒ mốc 7 s về vạch thường, không vạch mờ, hộp không còn dòng «inside speech»',
    vachCat().length === 1 && vachLoi().length === 0 && dongLoi() === null,
    `${vachCat().length} thường · ${vachLoi().length} mờ · dòng: ${dongLoi()?.textContent ?? '(không)'}`,
  );
  // Nút tắt khi MỌI mốc còn lại đều giữa lời: bảng chỉ có cắt 7 s (không đoạn đen) — đối chứng không vungLoi ⇒ bật.
  const bangQuet = useGoiYCat.getState().theoDuong;
  const goiYGoc = bangQuet.get(DUONG);
  await act(async () => {
    useGoiYCat.setState({ theoDuong: new Map([[DUONG, { ...goiYGoc, den: [], dauDen: 0, duoiDen: null }]]) });
    useStore.setState({ segments: [clipNghe(VUNG_LOI)], undoStack: [], redoStack: [] });
    await cho();
  });
  const tatKhiChiLoi = nut('Split at scene cuts')?.disabled === true;
  await act(async () => {
    useStore.setState({ segments: [clipNghe()], undoStack: [], redoStack: [] });
    await cho();
  });
  check(
    'chỉ còn cắt giữa lời ⇒ «Split at scene cuts» TẮT; gỡ vungLoi (đối chứng) ⇒ bật lại',
    tatKhiChiLoi && nut('Split at scene cuts')?.disabled === false,
    `giữa lời: disabled=${String(tatKhiChiLoi)} · không lời: disabled=${String(nut('Split at scene cuts')?.disabled)}`,
  );
  await act(async () => {
    useGoiYCat.setState({ theoDuong: bangQuet });
    await cho();
  });

  await act(async () => {
    root.unmount();
  });
  await vite.close();

  console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:cut:quetcanh:ui — ${dem} phép thử, ${hong.length} hỏng.`);
  if (hong.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
