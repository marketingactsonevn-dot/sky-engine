/**
 * CỔNG: Ô «BẢN DỌC 9:16» TRONG HỘP RENDER (HM-AI-22) — phần giao diện của `check:cut:reframe`.
 *
 * DOM thật (jsdom, khuôn `verify-hop-render.tsx`), tiếng Việt:
 *   1. Ô có mặt, nhãn `<label for>` trỏ đúng, mặc định «Giữ khung nguồn (mặc định)», ba mục đúng chữ.
 *   2. Chọn «bám mặt» ⇒ store `cutSettings.banDoc = 'bamMat'` (ĐƯỜNG GHI) + câu cảnh báo cắt logo hiện ra;
 *      đối chứng âm: câu ấy KHÔNG có khi chưa chọn.
 *   3. Chọn «nền mờ» ⇒ `'nenMo'` + câu của nó.
 *   4. Chọn lại mặc định ⇒ khoá bị GỠ (không ghi `'tat'`): `JSON.stringify(cutSettings)` không chứa `banDoc`
 *      — luật F.2: dự án chưa từng bật ghi ra đúng từng byte như trước.
 *   5. Lưu–mở dự án (`buildProjectDocument` → `parseProjectDocument`): bật sống qua một vòng; mặc định không
 *      mang khoá; file sửa tay `'tat'`/rác ⇒ vắng (MỘT dạng cho mặc định).
 *
 * Đối chứng đỏ: mã trước mục này không có ô `#bulk-ban-doc` ⇒ đỏ từ phép 1.
 * Chạy: npm run check:cut:reframe (sau `verify-ban-doc.ts`).
 */
import { moMoiTruong } from './dom-that';
const { dom, win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

async function main(): Promise<void> {
  const g = globalThis as Record<string, unknown>;
  win.Element.prototype.scrollTo = function () {};
  // Ô ảnh của hàng clip gọi `<video>.load()` — jsdom không có; gate này không đo ô ảnh (đó là hoprender).
  win.HTMLMediaElement.prototype.load = function () {};
  win.HTMLElement.prototype.scrollIntoView = function () {};
  win.requestAnimationFrame = ((cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0)) as never;
  win.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as never;
  g.requestAnimationFrame = win.requestAnimationFrame;
  g.cancelAnimationFrame = win.cancelAnimationFrame;

  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
    // Bộ đệm ra thư mục TẠM — `node_modules` của worktree là symlink về kho chính.
    cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-bandoc-ui-vite'),
  });
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('vi');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { BulkRenderModal } = await vite.ssrLoadModule('/src/cut/components/BulkRenderModal.tsx');
  const { DEFAULT_RENDER_SETTINGS } = await vite.ssrLoadModule('/src/cut/core/types.ts');
  const tick = () => new Promise((r) => setTimeout(r, 0));

  const A = { path: '/media/A.mov', name: 'A.mov', sizeBytes: 30_000_000 };
  const probe = {
    durationSec: 600, startTimeSec: 0, sizeBytes: 30_000_000, formatName: 'mov,mp4', bitrateBps: 8_000_000, streams: [],
    video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
    audio: { index: 1, codecType: 'audio', codecName: 'aac' },
  };
  useStore.setState({
    segments: [{ id: 'C1', tag: 'CANH', rawFileName: 'CANH.mp4', sourceId: 'S1', timelineStart: 10, startTime: 10, endTime: 15, isRetained: true }],
    overlays: [], musicTracks: [], sourceRef: A, probe,
    sources: [{ id: 'S1', ref: A, probe, url: 'asset://localhost/A.mov' }],
    videoUrl: 'asset://localhost/A.mov',
    cutSettings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    outputDir: '/tmp/clips', outputDirProposed: false, cutConfirmed: true, ffmpegAvailable: true,
    isBulkRenderOpen: true, issues: [],
  } as never);

  g.IS_REACT_ACT_ENVIRONMENT = true;
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(BulkRenderModal));
  });
  for (let i = 0; i < 50 && !win.document.getElementById('bulk-ban-doc'); i += 1) await tick();

  const o = () => win.document.getElementById('bulk-ban-doc') as HTMLSelectElement | null;
  const chu = () => (win.document.body.textContent ?? '') as string;
  const CAU_BAM = 'Thứ nằm ngoài cửa sổ, như logo ở góc hay dòng phụ đề dài, sẽ bị cắt mất.';
  const CAU_NM = 'Clip ngang nằm trọn giữa khung dọc';

  console.log('\n═══ Ô «Bản dọc 9:16» trong hộp RENDER (tiếng Việt)');
  check('1 · có ô chọn #bulk-ban-doc + <label for> trỏ đúng, nhãn «Bản dọc 9:16»',
    o()?.tagName.toLowerCase() === 'select' &&
      (win.document.querySelector('label[for="bulk-ban-doc"]')?.textContent ?? '').includes('Bản dọc 9:16'),
    `thấy <${o()?.tagName.toLowerCase() ?? 'không có'}>`);
  const nhan = [...(o()?.options ?? [])].map((x) => `${x.value}=${x.textContent}`);
  check('1-bis · mặc định «giữ khung nguồn», ba mục đúng chữ',
    o()?.value === 'tat' && nhan.join('|') === 'tat=Giữ khung nguồn (mặc định)|bamMat=9:16 — bám mặt|nenMo=9:16 — trọn khung, nền mờ',
    nhan.join('|'));
  check('1-ter · đối chứng âm: chưa chọn thì chưa có câu cảnh báo cắt logo', !chu().includes(CAU_BAM));

  const chon = async (v: string) => {
    const sel = o();
    if (!sel) return;
    await act(async () => {
      sel.value = v;
      sel.dispatchEvent(new win.Event('change', { bubbles: true }));
    });
  };
  await chon('bamMat');
  check("2 · chọn bám mặt ⇒ store.cutSettings.banDoc = 'bamMat' (ĐƯỜNG GHI)", useStore.getState().cutSettings.banDoc === 'bamMat',
    JSON.stringify(useStore.getState().cutSettings.banDoc));
  check('2-bis · … và hộp NÓI RA cái giá (logo ở góc bị cắt)', chu().includes(CAU_BAM));
  await chon('nenMo');
  check("3 · chọn nền mờ ⇒ 'nenMo' + câu của nó", useStore.getState().cutSettings.banDoc === 'nenMo' && chu().includes(CAU_NM) && !chu().includes(CAU_BAM));
  await chon('tat');
  const s = useStore.getState().cutSettings;
  check('4 · chọn lại mặc định ⇒ khoá bị GỠ, JSON thiết lập không mang banDoc (F.2)',
    s.banDoc === undefined && !JSON.stringify(s).includes('banDoc'), JSON.stringify(s.banDoc));

  await act(async () => {
    root.unmount();
  });

  // Sau khi gỡ hộp — setState bên dưới không còn ai vẽ lại (khỏi cảnh báo act của React).
  /* Lưu–mở dự án: bật thì sống qua một vòng; mặc định thì file KHÔNG mang khoá; file sửa tay 'tat'/rác ⇒ vắng. */
  const { buildProjectDocument, parseProjectDocument } = await vite.ssrLoadModule('/src/cut/services/projectSchema.ts');
  const tron = (banDoc: unknown) => {
    useStore.setState({ cutSettings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips', ...(banDoc === undefined ? {} : { banDoc }) } } as never);
    return JSON.stringify(buildProjectDocument(useStore.getState()));
  };
  const coBat = parseProjectDocument(tron('bamMat')).cutSettings.banDoc;
  const macDinh = tron(undefined);
  const tay = (v: unknown) => {
    const tho = JSON.parse(macDinh);
    tho.cutSettings.banDoc = v;
    return 'banDoc' in parseProjectDocument(JSON.stringify(tho)).cutSettings;
  };
  check("5 · lưu–mở: 'bamMat' sống qua một vòng; mặc định ⇒ file không mang khoá; sửa tay 'tat'/rác ⇒ vắng",
    coBat === 'bamMat' && !macDinh.includes('banDoc') && !tay('tat') && !tay('doc') && tay('nenMo'),
    JSON.stringify({ coBat, tat: tay('tat'), rac: tay('doc') }));

  host.remove();
  await vite.close();
  dom.window.close();
  console.log(`\n${hong.length === 0 ? '✓' : '✗'} Bản dọc 9:16 (giao diện): ${dem - hong.length}/${dem} phép xanh`);
  process.exit(hong.length === 0 ? 0 : 1);
}

void main();
