/**
 * GATE CỬA NẠP NGUỒN TỪ NGOÀI CUT (DL-08, 22/08) — «Mở trong Fast Cut» của Download giao một
 * đường file cho Cut; Cut nhận qua ĐÚNG vùng thả `cut-source` (cùng luật với thả từ Finder).
 *
 * Hai đường vào, một cửa:
 *   · `deliverToZone('cut-source')` (lib/dropRouter — Download gọi, tự thử lại tới khi Cut mount);
 *   · `loadSourcePathIntoCut(path)` (cut/host.ts — cho host): giao ngay nếu vùng có, không thì
 *     vào HÀNG CHỜ, CutWorkspace rút lúc đăng ký vùng (`takePendingSourcePaths`).
 *
 * Phép thử mount CutWorkspace THẬT trong jsdom (store thật), với `loadDroppedPath` đi qua
 * engine web: đường dẫn không phải File nên `droppedSourceRefFromPath` phía web trả null ⇒ Cut
 * nói «That file cannot be read» — gate bắt đúng lời ấy để chứng minh đường đã tới `loadDroppedPath`
 * (trên bản cài, chính hàm ấy probe file thật — luồng đã có sẵn từ thả Finder).
 *
 * HM-AI-01 — MỘT CƠ CHẾ, BA KHÁCH. Hàng chờ theo sự kiện mount dời xuống
 * `lib/moTrongFastCut.ts`; Download (bỏ hẹn giờ 50 ms × 40) và MiniMax (nút «Mở trong Fast Cut»)
 * cùng gọi nó, guard của bên gọi truyền vào làm tham số. Phần 0 đếm tĩnh (một cửa, ranh giới
 * workspace), phần 4 chạy thật ba khách qua CutWorkspace mount lại.
 *
 * Chạy: npx tsx scripts/cut/verify-source-handoff.ts
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { moMoiTruong } from './dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/** Mọi file .ts/.tsx dưới `dir`. */
function duyet(dir: string, out: string[] = []): string[] {
  for (const ten of readdirSync(dir)) {
    const p = join(dir, ten);
    if (statSync(p).isDirectory()) duyet(p, out);
    else if (/\.(ts|tsx)$/.test(ten)) out.push(p);
  }
  return out;
}

async function main() {
  console.log('\n═══ DL-08: giao file từ ngoài vào Cut qua vùng thả cut-source\n');

  // ── 0. Đếm tĩnh (HM-AI-01): MỘT cửa giao cho `cut-source`, và ranh giới workspace còn nguyên ─
  console.log('─── 0. Một cơ chế, không cửa thứ hai');
  const SRC = join(process.cwd(), 'src');
  const boChuThich = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const tatCa = duyet(SRC);
  const goiVung = tatCa.filter((f) => /deliverToZone\(\s*'cut-source'/.test(boChuThich(readFileSync(f, 'utf8'))))
    .map((f) => relative(SRC, f));
  /* Hai vai khác nhau của cùng một lời gọi. CỬA BÀN GIAO (đổi workspace + hàng chờ tới lúc Cut mount)
     cho workspace KHÁC: đúng một, `lib/moTrongFastCut.ts`. Còn nút MỞ VIDEO của chính Cut (HM-AI-05)
     đưa ẢNH đã chọn vào vùng thả của chính nó — Cut đang mount, không đổi workspace, không xếp hàng —
     để «chọn» và «thả» đi chung MỘT luật định tuyến (`onDrop` của CutWorkspace). Chỗ ấy có TÊN ở đây;
     file thứ ba, hay chỗ ấy tự đổi workspace / giữ hàng chờ, đều đỏ. */
  const cuaNgoai = goiVung.filter((f) => !f.startsWith(`cut${sep}`));
  check('cửa bàn giao `deliverToZone(\'cut-source\')` từ ngoài Cut chỉ còn ở lib/moTrongFastCut.ts (không cửa thứ hai, thứ ba)',
    cuaNgoai.length === 1 && cuaNgoai[0] === join('lib', 'moTrongFastCut.ts'), cuaNgoai.join(', ') || 'không file nào');
  const NUT_MO = join('cut', 'hooks', 'useLoadSource.ts');
  const trongCut = goiVung.filter((f) => f.startsWith(`cut${sep}`));
  const thanNutMo = boChuThich(readFileSync(join(SRC, NUT_MO), 'utf8'));
  check('trong Cut chỉ nút MỞ (useLoadSource) đưa ảnh vào vùng của chính nó — và nó không đổi workspace, không giữ hàng chờ',
    trongCut.every((f) => f === NUT_MO) && !/setWorkspace\(|hangCho|takePendingSourcePaths/.test(thanNutMo),
    trongCut.join(', ') || 'không file nào');
  const vuotRanh = tatCa
    .filter((f) => /^(minimax|download)\//.test(relative(SRC, f)))
    .filter((f) => /from\s+['"][^'"]*\/cut\//.test(readFileSync(f, 'utf8')))
    .map((f) => relative(SRC, f));
  check('src/minimax + src/download import `cut/` = 0 (ranh giới workspace)', vuotRanh.length === 0, vuotRanh.join(', '));
  const dlSrc = boChuThich(readFileSync(join(SRC, 'download', 'host.ts'), 'utf8'));
  const thanOpen = dlSrc.slice(dlSrc.indexOf('export function openInFastCut'));
  const thanOpenCat = thanOpen.slice(0, thanOpen.indexOf('\n}\n') + 2);
  check('openInFastCut của Download không còn vòng thử lại bằng hẹn giờ (cửa thứ hai đã gộp)',
    thanOpenCat.length > 40 && !/setTimeout/.test(thanOpenCat) && /moTrongFastCut\(/.test(thanOpenCat)
      && !/FASTCUT_HANDOFF_/.test(dlSrc), thanOpenCat.slice(0, 80));
  const coCuaMiniMax = /moTrongFastCut\(/.test(boChuThich(readFileSync(join(SRC, 'minimax', 'hostShell.ts'), 'utf8')));
  check('MiniMax đi qua CÙNG cơ chế (minimax/hostShell.ts gọi moTrongFastCut)', coCuaMiniMax);
  console.log('');
  const { win } = moMoiTruong();
  // CutWorkspace đo kích thước bằng ResizeObserver/matchMedia — jsdom không có.
  win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  (globalThis as any).ResizeObserver = win.ResizeObserver;
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  (globalThis as any).matchMedia = win.matchMedia;

  (globalThis as any).fetch = async () => new Response('{}', { status: 404 });
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  /* Nạp qua VITE (ssrLoadModule) như verify-shell: `store/useStore.ts` của host đọc
     `import.meta.env.DEV` lúc import, tsx không có biến đó. MỌI module của app phải đi cùng một
     trình nạp để dropRouter/host/store là MỘT thể hiện (registry vùng thả là Map cấp module). */
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const { deliverToZone } = await vite.ssrLoadModule('/src/lib/dropRouter.ts');
  const host = await vite.ssrLoadModule('/src/cut/host.ts');
  const hostStore = (await vite.ssrLoadModule('/src/store/useStore.ts')).useStore;
  const cutStore = (await vite.ssrLoadModule('/src/cut/store/useStore.ts')).useStore;

  // Toast của host là nơi Cut «nói» — gom lại để đọc.
  const toasts: string[] = [];
  const goc = hostStore.getState().pushToast;
  hostStore.setState({ pushToast: ((tone: string, text: string, o?: unknown) => { toasts.push(`${tone}:${text}`); return goc(tone as never, text, o as never); }) as never });

  // ── 1. Trước khi Cut mount: không ai nhận ⇒ xếp hàng, workspace đã chuyển ──────────────
  console.log('─── 1. Trước khi Cut mount');
  check('deliverToZone(cut-source) chưa có vùng ⇒ false', deliverToZone('cut-source', { paths: ['/tmp/a.mp4'], files: [], text: null }) === false);
  const r1 = host.loadSourcePathIntoCut('/tmp/tai-ve.mp4');
  check('loadSourcePathIntoCut ⇒ delivered=false, workspace = cut', r1.delivered === false && hostStore.getState().workspace === 'cut', JSON.stringify({ r1, ws: hostStore.getState().workspace }));
  host.loadSourcePathIntoCut('/tmp/tai-ve.mp4'); // gọi đúp không nhân đôi
  const peek = host.takePendingSourcePaths();
  check('hàng chờ giữ đúng 1 đường (không nhân đôi) và rút thì sạch', peek.length === 1 && peek[0] === '/tmp/tai-ve.mp4' && host.takePendingSourcePaths().length === 0, JSON.stringify(peek));
  host.loadSourcePathIntoCut('/tmp/tai-ve.mp4'); // xếp lại để CutWorkspace rút lúc mount

  // ── 2. Mount CutWorkspace thật ⇒ vùng đăng ký, hàng chờ được rút và đi tới loadDroppedPath ─
  console.log('\n─── 2. Mount CutWorkspace');
  cutStore.getState().clearAll();
  const { CutWorkspace } = await vite.ssrLoadModule('/src/cut/CutWorkspace.tsx');
  const mount = win.document.createElement('div');
  win.document.body.appendChild(mount);
  const root = createRoot(mount);
  await act(async () => {
    root.render(React.createElement(CutWorkspace));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  check('hàng chờ đã được rút lúc mount', host.takePendingSourcePaths().length === 0);
  const daNoi = toasts.some((x) => /cannot be read|không đọc được/.test(x));
  check('đường file trong hàng chờ đã tới loadDroppedPath (bản web nói «cannot be read»)', daNoi, toasts.join(' | '));

  // ── 3. Cut đã mount ⇒ giao thẳng, không xếp hàng; đường của Download (deliverToZone) cũng tới ─
  console.log('\n─── 3. Sau khi mount');
  toasts.length = 0;
  const r2 = host.loadSourcePathIntoCut('/tmp/tai-ve-2.mp4');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  check('loadSourcePathIntoCut ⇒ delivered=true, hàng chờ rỗng', r2.delivered === true && host.takePendingSourcePaths().length === 0);
  check('…và tới loadDroppedPath', toasts.some((x) => /cannot be read|không đọc được/.test(x)), toasts.join(' | '));
  toasts.length = 0;
  check('deliverToZone(cut-source) như Download gọi ⇒ true', deliverToZone('cut-source', { paths: ['/tmp/tai-ve-3.mp4'], files: [], text: null }) === true);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  check('…và tới loadDroppedPath', toasts.some((x) => /cannot be read|không đọc được/.test(x)), toasts.join(' | '));
  /* MŨI D (27/08): MỘT cú thả mang NHIỀU đường dẫn — vùng cut-source phải nạp TỪNG file, không
     được dừng ở paths[0]. Bản web không đọc được path thật nên mỗi file là một câu «cannot be
     read» — ĐẾM đủ 3 câu là bằng chứng vòng lặp đi hết lô (lớp bug «chỉ nhận 1» bị chặn ở đây). */
  toasts.length = 0;
  deliverToZone('cut-source', { paths: ['/tmp/lo-1.mp4', '/tmp/lo-2.mov', '/tmp/lo-3.mkv'], files: [], text: null });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  const soCauBaoLoi = toasts.filter((x) => /cannot be read|không đọc được/.test(x)).length;
  check('thả 3 đường dẫn MỘT cú ⇒ cả 3 file đều được nạp thử (3 câu báo, không phải 1)', soCauBaoLoi === 3, `đếm được ${soCauBaoLoi} — ${toasts.join(' | ')}`);

  toasts.length = 0;
  deliverToZone('cut-source', { paths: ['/tmp/bai-hat.m4a'], files: [], text: null });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
  check('file không phải video (m4a) ⇒ Cut từ chối CÓ LỜI', toasts.some((x) => /not a video file|không phải file video/.test(x)), toasts.join(' | '));

  await act(async () => {
    root.unmount();
  });
  check('unmount ⇒ vùng gỡ, giao lại thì xếp hàng', host.loadSourcePathIntoCut('/tmp/x.mp4').delivered === false && host.takePendingSourcePaths().length === 1);

  // ── 4. Ba khách, một hàng chờ (HM-AI-01) ───────────────────────────────────────────────────
  console.log('\n─── 4. Download (có guard) và MiniMax cùng một hàng chờ');
  const dlHost = await vite.ssrLoadModule('/src/download/host.ts');
  const dlStore = (await vite.ssrLoadModule('/src/download/store/useStore.ts')).useStore;
  const mmShell = await vite.ssrLoadModule('/src/minimax/hostShell.ts');

  // 4a. Guard của bên gọi: Download còn mục chờ ⇒ không rời, nói lý do, KHÔNG xếp hàng.
  hostStore.getState().setWorkspace('download');
  dlStore.setState({ waitingIds: ['dang-cho'] });
  toasts.length = 0;
  dlHost.openInFastCut('/tmp/bi-chan.mp4');
  check('Download còn việc ⇒ guard chặn: vẫn ở download, toast nói lý do, hàng chờ trống',
    hostStore.getState().workspace === 'download'
      && toasts.some((x) => /still running|tải dở/.test(x))
      && host.takePendingSourcePaths().length === 0,
    JSON.stringify({ ws: hostStore.getState().workspace, toasts }));
  dlStore.setState({ waitingIds: [] });

  // 4b. Download rảnh + MiniMax, Cut chưa mount ⇒ cả hai vào CÙNG hàng chờ (không nhân đôi).
  dlHost.openInFastCut('/tmp/tai-xong.mp4');
  check('Download rảnh ⇒ sang cut', hostStore.getState().workspace === 'cut');
  hostStore.getState().setWorkspace('minimax');
  mmShell.moVideoTrongFastCut('/tmp/H3_canh-1.mp4');
  mmShell.moVideoTrongFastCut('/tmp/H3_canh-1.mp4');
  check('MiniMax ⇒ sang cut (rời MiniMax giữa lượt sinh là được phép — không guard)',
    hostStore.getState().workspace === 'cut');

  // 4c. Mount lại ⇒ rút đúng hai file, theo thứ tự bấm, đi tới loadDroppedPath.
  toasts.length = 0;
  const root2 = createRoot(mount);
  await act(async () => {
    root2.render(React.createElement(CutWorkspace));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  const baoLoi2 = toasts.filter((x) => /cannot be read|không đọc được/.test(x));
  check('mount ⇒ hàng chờ rút sạch, hai file (Download + MiniMax, không nhân đôi) tới loadDroppedPath',
    host.takePendingSourcePaths().length === 0 && baoLoi2.length === 2, toasts.join(' | '));
  toasts.length = 0;
  mmShell.moVideoTrongFastCut('/tmp/H3_canh-2.mp4');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  check('Cut đang mở ⇒ MiniMax giao thẳng, không xếp hàng',
    host.takePendingSourcePaths().length === 0 && toasts.some((x) => /cannot be read|không đọc được/.test(x)),
    toasts.join(' | '));
  await act(async () => {
    root2.unmount();
  });

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ĐỎ: ${failures.length} phép thử hỏng\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ XANH: cửa nạp nguồn từ ngoài vào Cut đi đúng vùng thả cut-source.');
  await vite.close();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
