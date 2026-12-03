import { moMoiTruong, bamTrai } from '../../scripts/cut/dom-that';

const failures: string[] = [];
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  (globalThis as any).matchMedia = win.matchMedia;
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const { useStore } = await vite.ssrLoadModule('/src/download/store/useStore.ts');
  const { DownloadWorkspace } = await vite.ssrLoadModule('/src/download/DownloadWorkspace.tsx');
  const { DownloadHeaderActions } = await vite.ssrLoadModule('/src/download/components/DownloadHeaderActions.tsx');
  type QueueItem = import('../../src/download/core/types').QueueItem;

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const render = async (node: React.ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };
  const text = () => host.textContent ?? '';
  const q = (sel: string) => host.querySelector(sel) as HTMLElement | null;
  const qa = (sel: string) => [...host.querySelectorAll(sel)] as HTMLElement[];
  const buttons = () => qa('button') as HTMLButtonElement[];
  const byText = (chu: string) => buttons().find((b) => (b.textContent ?? '').trim() === chu);
  const dat = async (patch: Record<string, unknown>) => {
    await act(async () => {
      useStore.setState(patch);
    });
  };

  const goc: QueueItem = {
    id: 'x', url: 'https://www.youtube.com/watch?v=x', source: 'youtube', state: 'ready', percent: null, settings: null,
    title: 'Clip x', formats: [{ formatId: '22', ext: 'mp4', height: 720, vcodec: 'avc1', acodec: 'mp4a' }],
  };

  const clickButton = async (selector: string, label: string) => {
    const button = qa(selector).find(b => b.textContent?.trim().startsWith(label));
    if (!button) throw Error('Missing button: ' + label);
    await act(async () => bamTrai(win, button));
  };
  const view = (label: string) => clickButton('nav button', label);
  const filter = (label: string) => clickButton('.queue-filters button', label);
  const rows = () => q('.transfer-rows')?.textContent ?? '';

  await dat({ items: [], waitingIds: [], batchArmed: false, selectedId: null, history: [] });
  await render(<DownloadWorkspace header={<div data-test-header="" />} />);
  check('Queue offers URL entry and explains playlist limits', !!q('[data-download-o-link]') &&
    text().includes('A playlist or channel link is refused'));
  check('Queue defaults cover quality, destination and extras',
    qa('#transfer-options h3').map(el => el.textContent).join('|') === 'Quality|Save to|Extras');
  check('Empty queue has no live metrics', !q('[data-download-tomtat]') && !q('[data-download-tong]'));
  await clickButton('[aria-controls="transfer-options"]', 'Download options');
  check('Options can be collapsed', !q('#transfer-options'));
  await clickButton('[aria-controls="transfer-options"]', 'Download options');

  const settings = useStore.getState().settings;
  await dat({ items: [
    { ...goc, id: 'a', title: 'Waiting fixture' },
    { ...goc, id: 'b', title: 'Active fixture', state: 'downloading', percent: 40, speedBytesPerSec: 2_500_000, etaSec: 75, settings },
    { ...goc, id: 'c', title: 'Finished fixture', state: 'done', percent: 100, outputPath: '/tmp/c.mp4', settings },
    { ...goc, id: 'd', state: 'probing' },
    { ...goc, id: 'e', title: 'Failed fixture', state: 'failed', error: 'Unavailable' },
  ] });
  check('Live total appears while transferring', !!q('[data-download-tong]'));
  check('Filters count actual states', qa('.queue-filters code').map(el => el.textContent).join() === '5,2,1,1,1');
  await filter('Running');
  check('Running filter shows only the active item', rows().includes('Active fixture') && !rows().includes('Waiting fixture'));
  await filter('Needs attention');
  check('Failed item appears in issues', rows().includes('Failed fixture') && !rows().includes('Active fixture'));
  await view('Network');
  check('Diagnostics own the speed test', !!q('[data-download-speedtest]') && !q('#transfer-options'));
  const metric = (id: string) => q('[data-tile="' + id + '"] [data-tile-so]')?.textContent;
  check('Diagnostics read live counts and throughput', metric('tai') === '1' && metric('cho') === '2' &&
    metric('xong') === '1' && metric('tocdo') === '2.5');
  await dat({ items: useStore.getState().items.filter((i: QueueItem) => i.state === 'done' || i.state === 'failed') });
  check('Idle network has no live speed or ETA', metric('tocdo') === '—' && !q('[data-download-tong]'));
  await dat({ history: Array.from({ length: 8 }, (_, i) => ({ title: 'History ' + i, url: 'https://x/' + i, outputPath: '/tmp/h' + i + '.mp4', at: 100 - i })) });
  await view('Recent downloads');
  check('Full history displays all eight finished paths', qa('[data-history-row]').length === 8 && !!byText('Clear the list'));
  check('History keeps the input available and omits queue settings', !!q('[data-download-o-link]') && !q('#transfer-options'));
  await view('Download queue');
  await filter('Running');
  check('An empty filter has its own message', rows().includes('No transfers in this view'));
  await filter('All');
  check('Navigating back keeps both jobs', rows().includes('Failed fixture') && rows().includes('Finished fixture'));

  /* ═══ 4 · HEADER: nút chỉ vẽ khi có việc ══════════════════════════════════════════════════ */
  console.log('\n4 — header: «Download all» chỉ khi có mục sẵn sàng/đang đọc, «Stop all» chỉ khi có việc chạy');
  const hostH = win.document.createElement('div');
  win.document.body.appendChild(hostH);
  const rootH = createRoot(hostH);
  const renderH = async () => { await act(async () => { rootH.render(<DownloadHeaderActions />); }); };
  /* Nút TẢI TẤT CẢ in khoá `DOWNLOAD_ALL` (chữ hoa, gạch dưới khi chưa dịch) — so bằng chữ thường
     bỏ gạch/khoảng trắng để phép này không phụ thuộc bản dịch EN của khoá ấy. */
  const chuan = (x: string) => x.toLowerCase().replace(/[\s_]+/g, ' ').trim();
  const nutH = (chu: string) => [...hostH.querySelectorAll('button')].find((b) => chuan(b.textContent ?? '').startsWith(chuan(chu))) as HTMLButtonElement | undefined;
  await dat({ items: [], waitingIds: [], batchArmed: false, ytdlp: { ok: true, path: '/x', version: '1', ageDays: 0, stale: false, hasJsRuntime: true } });
  await renderH();
  check('rỗng: KHÔNG «Stop all», KHÔNG «Download all»',
    !nutH('Stop all') && !nutH('Download all'));
  await dat({ items: [{ ...goc, id: 'a', state: 'ready' }] });
  await renderH();
  check('có mục ready: «Download all» hiện, «Stop all» KHÔNG', !!nutH('Download all') && !nutH('Stop all'));
  await dat({ items: [{ ...goc, id: 'b', state: 'downloading', percent: 10, settings: { ...useStore.getState().settings } }] });
  await renderH();
  check('đang tải, không mục ready: «Stop all» hiện (danger), «Download all» KHÔNG', !!nutH('Stop all') && !nutH('Download all')
    && (nutH('Stop all')?.className ?? '').includes('bg-danger-fill'));
  await dat({ items: [{ ...goc, id: 'a', state: 'ready' }, { ...goc, id: 'b', state: 'downloading', percent: 10, settings: { ...useStore.getState().settings } }] });
  await renderH();
  check('vừa ready vừa đang tải: cả hai nút', !!nutH('Stop all') && !!nutH('Download all'));
  await dat({ items: [{ ...goc, id: 'a', state: 'ready' }], ytdlp: { ok: false, path: null, version: null, ageDays: null, stale: false, hasJsRuntime: false } });
  await renderH();
  check('yt-dlp hỏng + có mục: «Download all» VẪN vẽ nhưng MỜ, tooltip nói vì sao (không giấu nút hỏng)',
    nutH('Download all')?.disabled === true && (nutH('Download all')?.getAttribute('title') ?? '').includes('yt-dlp'));
  await act(async () => { rootH.unmount(); });
  hostH.remove();

  await act(async () => { root.unmount(); });
  useStore.setState({ items: [], selectedId: null, history: [] });
  await vite.close();

  console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
  if (failures.length > 0) {
    for (const line of failures) console.error(`  ✗ ${line}`);
    process.exit(1);
  }
  process.exit(0);
}

void main();
