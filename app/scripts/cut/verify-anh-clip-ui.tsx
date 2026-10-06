/**
 * CỔNG: HỘP «ẢNH → CLIP» TRÊN DOM THẬT (HM-AI-05) — nửa giao diện của `check:cut:anhclip`.
 *
 * Nạp `HopClipAnh` qua vite (cùng khuôn `verify-encoder-ui.tsx`), tiếng Việt bật, rồi soi:
 *   · là hộp thoại THẬT (`role=dialog` + `aria-modal` — hợp đồng nhả phím tắt của cả app);
 *   · khung mặc định theo khung xem trước (9:16), khổ ra theo CẠNH NGẮN của video đầu (2160×3840);
 *     bấm 16:9 ⇒ khổ đổi ngay ở chân hộp; ô «Video 1» chỉ có khi có video (đối chứng: dự án trống
 *     ⇒ không có ô ấy, khổ 1080×1920);
 *   · mặc định 4 giây, nền «Mờ»; chuỗi VI đến từ mảnh `i18n.cut.ts`;
 *   · bấm «Tạo» trên bản KHÔNG phải bản cài ⇒ ĐÚNG MỘT câu lỗi nói đúng lý do (lỗi cả máy dừng lô —
 *     bản đầu phát một câu cho MỖI ảnh, nhìn thấy trên khung xem 24/09), KHÔNG nạp nguồn nào, hộp tự
 *     đóng — nút không bao giờ im lặng.
 *
 * Chạy: npx tsx scripts/cut/verify-anh-clip-ui.tsx (nằm trong npm run check:cut:anhclip)
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false,
  root: APP,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
  define: { __APP_VERSION__: '"0.0.0"' },
});
try {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('vi');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { useStore: useHostStore } = await vite.ssrLoadModule('/src/store/useStore.ts');
  const { HopClipAnh } = await vite.ssrLoadModule('/src/cut/components/HopClipAnh.tsx');

  const doc = win.document as Document;
  const nutTheoChu = (chu: string) =>
    [...doc.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === chu) as HTMLButtonElement | undefined;
  const chanHop = () => doc.querySelector('[role="dialog"]')?.textContent ?? '';

  const moHop = async (coVideo: boolean) => {
    useStore.setState({
      previewFraming: '9:16',
      sources: coVideo
        ? [{ id: 'S1', ref: { path: '/v/master.mp4', name: 'master.mp4', sizeBytes: 1 },
            probe: { durationSec: 10, sizeBytes: 1, formatName: 'mov', bitrateBps: 1, streams: [],
              video: { index: 0, codecType: 'video', codecName: 'h264', width: 2160, height: 3840, fps: 30 } },
            url: null }]
        : [],
    });
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host);
    const dong = { n: 0 };
    const nap: string[] = [];
    await act(async () => {
      root.render(React.createElement(HopClipAnh, {
        anh: ['/a/IMG_0001.jpg', '/a/IMG_0002.HEIC'],
        onDong: () => { dong.n += 1; },
        napNguon: async (d: string) => { nap.push(d); },
      }));
    });
    return { root, host, dong, nap };
  };

  console.log('\n─── E · HỘP «ẢNH → CLIP» (DOM thật, tiếng Việt)');
  {
    const { root, host, dong, nap } = await moHop(true);
    const hop = doc.querySelector('[role="dialog"]');
    check('là hộp thoại thật (role=dialog + aria-modal)', !!hop && hop.getAttribute('aria-modal') === 'true');
    check('tiêu đề + phụ đề tiếng Việt', chanHop().includes('Biến ảnh thành clip') && chanHop().includes('2 ảnh'), chanHop().slice(0, 200));
    const oKhung = ['Video 1', '9:16', '16:9', '1:1', '4:5'].map(nutTheoChu);
    check('năm ô khung (có «Video 1» vì dự án có video)', oKhung.every(Boolean));
    check('mặc định theo khung xem trước: 9:16 đang chọn', oKhung[1]?.getAttribute('aria-pressed') === 'true');
    check('khổ ra theo cạnh ngắn video đầu: 2160×3840 · 30 fps', chanHop().includes('2160×3840 · 30 fps'), chanHop());
    await act(async () => { oKhung[2]?.click(); });
    check('bấm 16:9 ⇒ chân hộp đổi ngay 3840×2160', chanHop().includes('3840×2160 · 30 fps'), chanHop());
    const giay = doc.getElementById('clip-anh-giay') as HTMLSelectElement | null;
    check('độ dài mặc định 4 giây', giay?.value === '4' && (giay.selectedOptions[0]?.textContent ?? '') === '4 giây', giay?.value);
    check('nền mặc định «Mờ»', nutTheoChu('Mờ')?.getAttribute('aria-pressed') === 'true' && nutTheoChu('Viền đen')?.getAttribute('aria-pressed') === 'false');
    const nutTao = nutTheoChu('Tạo 2 clip');
    check('nút chính «Tạo 2 clip»', !!nutTao && !nutTao.disabled);

    const toastTruoc = useHostStore.getState().toasts?.length ?? 0;
    await act(async () => { nutTao?.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const toasts = (useHostStore.getState().toasts ?? []) as Array<{ tone?: string; text?: string; message?: string }>;
    const moi = toasts.slice(toastTruoc).map((x) => JSON.stringify(x));
    check('bản không-cài: ĐÚNG MỘT câu lỗi nói đúng lý do (lỗi cả máy dừng lô, không lặp theo số ảnh)',
      moi.filter((x) => x.includes('Photo clips need the desktop app') || x.includes('Clip ảnh cần bản cài')).length === 1, moi.join(' | '));
    check('không nạp nguồn nào khi không dựng được', nap.length === 0, nap.join(','));
    check('hộp tự đóng sau lượt (onDong một lần)', dong.n === 1, String(dong.n));
    await act(async () => root.unmount());
    host.remove();
  }
  {
    const { root, host } = await moHop(false);
    check('đối chứng: dự án trống ⇒ không có ô «Video 1»', !nutTheoChu('Video 1'));
    check('đối chứng: dự án trống ⇒ 1080×1920 · 30 fps', chanHop().includes('1080×1920 · 30 fps'), chanHop());
    await act(async () => root.unmount());
    host.remove();
  }

  console.log('\n─── F · NÚT «MỞ VIDEO» NHẬN ẢNH ⇒ ĐI ĐÚNG CỬA CỦA CÚ THẢ (vùng cut-source)');
  {
    const { registerDropZone } = await vite.ssrLoadModule('/src/lib/dropRouter.ts');
    const { engine } = await vite.ssrLoadModule('/src/cut/engine/index.ts');
    const { useLoadSource } = await vite.ssrLoadModule('/src/cut/hooks/useLoadSource.ts');
    const nhan: string[][] = [];
    const go = registerDropZone('cut-source', { onDrop: ({ paths }: { paths: string[] }) => { nhan.push(paths); } });
    const goc = engine.pickSources;
    engine.pickSources = async () => [
      { path: '/a/IMG_0001.jpg', name: 'IMG_0001.jpg', sizeBytes: 1 },
      { path: '/a/IMG_0002.CR3', name: 'IMG_0002.CR3', sizeBytes: 1 },
    ];
    useStore.setState({ sources: [] });
    let nap: (() => Promise<void>) | null = null;
    const Moc = () => { nap = useLoadSource().loadSource; return null; };
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Moc)); });
    await act(async () => { await nap?.(); });
    check('chọn toàn ảnh ⇒ vùng cut-source nhận ĐÚNG hai đường ảnh, một lần', nhan.length === 1 && nhan[0].join('|') === '/a/IMG_0001.jpg|/a/IMG_0002.CR3', JSON.stringify(nhan));
    check('… và không ảnh nào thành nguồn trực tiếp', useStore.getState().sources.length === 0, String(useStore.getState().sources.length));
    engine.pickSources = goc;
    go();
    await act(async () => root.unmount());
    host.remove();
  }
} finally {
  await vite.close();
}

console.log(`\n${hong.length ? '✗' : '✓'} hộp «Ảnh → clip»: ${dem - hong.length}/${dem} phép xanh`);
if (hong.length) process.exit(1);
