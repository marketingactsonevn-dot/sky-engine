/**
 * BỐ CỤC DOWNLOAD TRÊN DOM THẬT (jsdom) — gói B 10/09, brief §4.1 · §4.2; sửa tối 10/09 theo lệnh
 * Boss: BỎ rail trái, dải tóm tắt thành BỐN Ô BENTO «Đang chờ · Đang tải · Đã tải · Tốc độ tải».
 *
 *   npx tsx scripts/download/check-bo-cuc.tsx
 *
 * Gate này canh THỨ CÓ/KHÔNG theo trạng thái — đúng cái brief §4.2 đòi và §I-10 cũ cấm:
 *   · rỗng: ô link · cột tuỳ chọn; KHÔNG dải bento, KHÔNG dải tổng, KHÔNG «Stop all»/«Download
 *     all»; tiêu đề «Paste a link to start»; KHÔNG rail nào (đã bỏ).
 *   · có mục: bốn ô bento với số THẬT (số to `text-display`), tốc độ «—» khi không tải; dải tổng
 *     chỉ khi có mục đang tải; header chỉ vẽ nút có việc.
 *   · cột tuỳ chọn: thứ tự nhóm Quality → Save to → Internet speed → Extras → Formats → Recent;
 *     Recent ≤ 5 + «Show all N» bung tại chỗ + «Show fewer»; Formats ghi rõ mục nào.
 *
 * Bằng chứng NATIVE (kích thước thật, yt-dlp thật) là `check:download:tailai:app` — gate này chỉ
 * nói về DOM, và nói được vì mọi thứ ở đây là cấu trúc, không phải pixel.
 */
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

  /* ═══ 1 · MÀN RỖNG ═══════════════════════════════════════════════════════════════════════ */
  console.log('\n1 — màn rỗng: ba vùng có, dải/nút không việc thì không');
  await dat({ items: [], waitingIds: [], batchArmed: false, selectedId: null, history: [] });
  await render(<DownloadWorkspace header={<div data-test-header="" />} />);
  check('KHÔNG còn rail trái nào (lệnh Boss 10/09 tối: bỏ hẳn)', q('[data-download-rail]') === null && q('nav') === null);
  check('ô link đứng đầu vùng giữa', !!q('[data-download-o-link]'));
  check('KHÔNG dải tóm tắt khi rỗng', q('[data-download-tomtat]') === null);
  check('KHÔNG dải tổng khi rỗng', q('[data-download-tong]') === null);
  check('tiêu đề màn rỗng «Paste a link to start»', text().includes('Paste a link to start'));
  check('ranh giới playlist vẫn nói ở màn rỗng (UX-04)', text().includes('A playlist or channel link is refused'));
  const h3 = () => qa('h3').map((h) => (h.textContent ?? '').trim());
  check('cột tuỳ chọn đúng thứ tự §4.1: Quality → Save to → Internet speed → Extras → Formats → Recent downloads',
    JSON.stringify(h3()) === JSON.stringify(['Quality', 'Save to', 'Internet speed', 'Extras', 'Formats', 'Recent downloads']), h3().join(' → '));
  check('Formats khi chưa chọn mục: meta nói «Select an item»', text().includes('Select an item'));
  check('Quality ghi rõ là MẶC ĐỊNH cho mục chưa bắt đầu (phân biệt với format của mục đang chọn)',
    [...host.querySelectorAll('[title]')].some((e) => (e.getAttribute('title') ?? '').includes('Applies to items that have not started')));

  /* ═══ 2 · CÓ MỤC: dải tóm tắt, dải tổng, badge ════════════════════════════════════════════ */
  console.log('\n2 — có mục: bốn ô bento với số thật, dải tổng chỉ khi đang tải');
  await dat({
    items: [
      { ...goc, id: 'a', state: 'ready' },
      { ...goc, id: 'b', state: 'downloading', percent: 40, speedBytesPerSec: 2_500_000, etaSec: 75, settings: { ...useStore.getState().settings } },
      { ...goc, id: 'c', state: 'done', percent: 100, outputPath: '/Users/me/Downloads/c.mp4', settings: { ...useStore.getState().settings } },
      { ...goc, id: 'd', state: 'probing' },
    ],
  });
  const tomTat = q('[data-download-tomtat]');
  check('dải bento mọc', tomTat !== null);
  const o = (id: string) => tomTat?.querySelector(`[data-tile="${id}"]`) as HTMLElement | null;
  const so = (id: string) => (o(id)?.querySelector('[data-tile-so]')?.textContent ?? '').trim();
  /* THỨ TỰ THEO ẢNH DEMO (đối chiếu lại 11/09): việc ĐANG chạy đứng đầu, rồi mới tới hàng chờ. */
  check('đúng BỐN ô theo thứ tự ảnh demo: Đang tải · Sẵn sàng · Đã tải xong · Tốc độ tổng',
    [...(tomTat?.querySelectorAll('[data-tile]') ?? [])].map((e) => e.getAttribute('data-tile')).join('|') === 'tai|cho|xong|tocdo');
  check('nhãn bốn ô: Active downloads · Ready · Finished · Total speed',
    ['Active downloads', 'Ready', 'Finished', 'Total speed'].every((n) => (tomTat?.textContent ?? '').includes(n)), tomTat?.textContent ?? '');
  check('Sẵn sàng = 2 (ready + probing), phụ chú «1 reading»', so('cho') === '2' && (o('cho')?.textContent ?? '').includes('1 reading'), `${so('cho')} · ${o('cho')?.textContent}`);
  check('Đang tải = 1, phụ chú «of 4»', so('tai') === '1' && (o('tai')?.textContent ?? '').includes('of 4'), o('tai')?.textContent ?? '');
  check('Đã tải xong = 1', so('xong') === '1', so('xong'));
  /* SỐ VÀ ĐƠN VỊ TÁCH LÀM HAI (ảnh demo: «11.9» to, «MB/s» nhỏ) — `[data-tile-so]` giữ ĐÚNG con
     số, đơn vị sang `[data-tile-donvi]`. Phép cũ đòi cả chuỗi «2.5 MB/s» trong một ô. */
  check('Tốc độ tổng = 2.5 + đơn vị MB/s tách riêng + «1:15 left» — số từ store',
    so('tocdo') === '2.5'
    && (o('tocdo')?.querySelector('[data-tile-donvi]')?.textContent ?? '') === 'MB/s'
    && (o('tocdo')?.textContent ?? '').includes('1:15'), o('tocdo')?.textContent ?? '');
  check('số to dùng token `text-display` (một con số lớn duy nhất)', (o('cho')?.querySelector('[data-tile-so]')?.className ?? '').includes('text-display'));
  check('mỗi ô có đĩa icon tròn (bố cục demo), không màu nào đứng một mình', [...(tomTat?.querySelectorAll('[data-tile] svg') ?? [])].length >= 4);
  /* BỐN THẺ RỜI, không phải bốn mảng chìm trong một thẻ — đúng chỗ ảnh demo khác bản 10/09.
     `rounded-card` + `bg-surface` là chữ ký của `Card`; `bg-sunken` là chữ ký của mảng chìm. */
  check('bốn ô là bốn THẺ RỜI (Card `bg-surface`), không phải mảng chìm trong một thẻ',
    [...(tomTat?.querySelectorAll('[data-tile]') ?? [])].every((e) => {
      const cls = String((e as HTMLElement).className ?? '');
      return cls.includes('bg-surface') && cls.includes('rounded-card') && !cls.includes('bg-sunken');
    }), [...(tomTat?.querySelectorAll('[data-tile]') ?? [])].map((e) => String((e as HTMLElement).className)).join(' | '));
  check('dải tổng mọc khi có mục đang tải', q('[data-download-tong]') !== null);
  await dat({ items: [
    { ...goc, id: 'c', state: 'done', percent: 100, outputPath: '/Users/me/Downloads/c.mp4', settings: { ...useStore.getState().settings } },
    { ...goc, id: 'e', state: 'failed', error: 'x' },
  ] });
  check('chỉ còn done/failed: dải bento VẪN có (có mục), dải tổng ẨN (không gì đang tải)',
    q('[data-download-tomtat]') !== null && q('[data-download-tong]') === null);
  check('Tốc độ tổng «—» khi không mục nào tải (không bịa 0 B/s), không đơn vị, không sparkline',
    so('tocdo') === '—' && o('tocdo')?.querySelector('[data-tile-donvi]') === null && q('[data-download-tomtat] [data-download-sparkline]') === null);
  check('Đã tải xong ghi «1 failed» khi có mục lỗi', (o('xong')?.textContent ?? '').includes('1 failed'), o('xong')?.textContent ?? '');
  check('Sẵn sàng = 0 và không đếm nhầm mục đang đọc', so('cho') === '0' && !/reading/.test(o('cho')?.textContent ?? ''));

  /* ═══ 3 · RECENT ≤ 5 + «Show all N» bung tại chỗ ═════════════════════════════════════════ */
  console.log('\n3 — Recent downloads xem nhanh ≤ 5, «Show all 8» bung tại chỗ, «Show fewer» thu lại');
  await dat({ history: Array.from({ length: 8 }, (_, i) => ({ title: `Lịch sử ${i + 1}`, url: `https://x/${i}`, outputPath: `/Users/me/Downloads/h${i}.mp4`, at: 100 - i })) });
  const recent = () => q('[data-download-recent]');
  const soDong = () => recent()?.querySelectorAll('[data-history-row]').length ?? -1;
  check('nhóm Recent có mặt', recent() !== null);
  check('xem nhanh đúng 5 mục, không hơn', soDong() === 5, String(soDong()));
  const xemHet = byText('Show all 8');
  check('có nút «Show all 8», CHƯA có «Clear the list» ở bản ngắn', !!xemHet && !byText('Clear the list'));
  await act(async () => { if (xemHet) bamTrai(win, xemHet); });
  check('bấm ⇒ đủ 8 mục ngay trong nhóm (không đổi vùng giữa), hàng đợi vẫn đó', soDong() === 8 && q('[data-download-lichsu]') === null && text().includes('Download queue'));
  check('bản đầy đủ có «Show fewer» + «Clear the list»', !!byText('Show fewer') && !!byText('Clear the list'));
  await act(async () => { const b = byText('Show fewer'); if (b) bamTrai(win, b); });
  check('«Show fewer» ⇒ về 5 mục', soDong() === 5, String(soDong()));

  /* ═══ 4 · HEADER: nút chỉ vẽ khi có việc ══════════════════════════════════════════════════ */
  console.log('\n4 — header: «Download all» chỉ khi có mục sẵn sàng/đang đọc, «Stop all» chỉ khi có việc chạy');
  const hostH = win.document.createElement('div');
  win.document.body.appendChild(hostH);
  const rootH = createRoot(hostH);
  const renderH = async () => { await act(async () => { rootH.render(<DownloadHeaderActions viewControls={<span data-view="" />} />); }); };
  /* Nút TẢI TẤT CẢ in khoá `DOWNLOAD_ALL` (chữ hoa, gạch dưới khi chưa dịch) — so bằng chữ thường
     bỏ gạch/khoảng trắng để phép này không phụ thuộc bản dịch EN của khoá ấy. */
  const chuan = (x: string) => x.toLowerCase().replace(/[\s_]+/g, ' ').trim();
  const nutH = (chu: string) => [...hostH.querySelectorAll('button')].find((b) => chuan(b.textContent ?? '').startsWith(chuan(chu))) as HTMLButtonElement | undefined;
  await dat({ items: [], waitingIds: [], batchArmed: false, ytdlp: { ok: true, path: '/x', version: '1', ageDays: 0, stale: false, hasJsRuntime: true } });
  await renderH();
  check('rỗng: KHÔNG «Stop all», KHÔNG «Download all», nhưng cụm view controls vẫn đó',
    !nutH('Stop all') && !nutH('Download all') && !!hostH.querySelector('[data-view]'));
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
