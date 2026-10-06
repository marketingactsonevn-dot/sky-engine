/**
 * GATE `check:cut:hdr` (nửa giao diện) — màu nguồn trên MÀN THẬT (jsdom + React thật + store thật).
 *
 *   U1 · hàng «Dải màu nguồn» đầu nhóm Hình nói đúng file khai gì (HLG → BT.709 khi nén lại; dải tv).
 *   U2 · bấm «Đủ» ghi `daiMau: 'pc'` cho MỌI clip cùng nguồn — KHÔNG chạm clip nguồn khác — trong MỘT bước hoàn tác;
 *        bấm «Theo cờ file» GỠ khoá (không để `null`/`undefined` trôi xuống file dự án).
 *   U3 · hộp RENDER: hàng «giữ 10-bit» khoá khi bộ nén H.264 (và nói vì sao), mở khi HEVC trên VideoToolbox; bật/tắt
 *        ghi/gỡ `giu10bit`; dòng thông số hàng in «HLG → BT.709» (nén lại) và «10-bit».
 *
 * ĐỐI CHỨNG DƯƠNG: trạng thái đầu (chưa bấm) phải KHÔNG có `daiMau` ở clip nào — nếu hàng tự ghi khi mount thì U2 đỏ.
 */
import { moMoiTruong, bamTrai } from './dom-that';
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string) => {
    if (cmd === 'hw_encoders') return ['h264_videotoolbox', 'hevc_videotoolbox', 'libx264', 'libx265'];
    throw new Error(`gate không dựng lệnh Rust '${cmd}'`);
  },
};

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_RENDER_SETTINGS, type ProbeResult, type RenderSettings } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
let soPhep = 0;
const hong: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = '') => {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
};

const video = (p: Partial<ProbeResult['streams'][number]>) => ({ index: 0, codecType: 'video' as const, codecName: 'hevc', width: 2160, height: 3840, fps: 30, ...p });
const PROBE_HLG: ProbeResult = {
  durationSec: 60, sizeBytes: 1, formatName: 'mov', bitrateBps: 1, streams: [],
  video: video({ colorTransfer: 'arib-std-b67', colorPrimaries: 'bt2020', colorSpace: 'bt2020nc', colorRange: 'tv', pixFmt: 'yuv420p10le', bitDepth: 10 }),
};
PROBE_HLG.streams = [PROBE_HLG.video!];
const PROBE_SDR: ProbeResult = { ...PROBE_HLG, video: video({ codecName: 'h264', colorTransfer: 'bt709', colorRange: 'tv', bitDepth: 8 }) };
PROBE_SDR.streams = [PROBE_SDR.video!];

const clip = (id: string, sourceId: string, start: number): VideoSegment =>
  ({ id, sourceId, startTime: start, endTime: start + 4, timelineStart: start, tag: id, isRetained: true }) as VideoSegment;
const BANG = [clip('a1', 'S1', 0), clip('a2', 'S1', 5), clip('a3', 'S1', 10), clip('b1', 'S2', 0)];

async function main() {
  console.log('GATE check:cut:hdr (giao diện) — hàng màu nguồn · công tắc 10-bit\n');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { HangMauNguonClip } = await vite.ssrLoadModule('/src/cut/components/HangMauNguonClip.tsx');
  const { BulkRenderModal } = await vite.ssrLoadModule('/src/cut/components/BulkRenderModal.tsx');

  const S1 = { path: '/tmp/hlg.mov', name: 'hlg.mov', sizeBytes: 1 };
  const S2 = { path: '/tmp/sdr.mp4', name: 'sdr.mp4', sizeBytes: 1 };
  const cai: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips', encoder: 'auto', mode: 'precise' };
  useStore.setState({
    segments: BANG, overlays: [], musicTracks: [], sourceRef: S1, probe: PROBE_HLG,
    sources: [{ id: 'S1', ref: S1, probe: PROBE_HLG, url: null }, { id: 'S2', ref: S2, probe: PROBE_SDR, url: null }],
    cutSettings: cai, outputDir: cai.outputDir, outputDirProposed: false, ffmpegAvailable: true, issues: [],
    selectedSegmentId: 'a1', undoStack: [],
  });

  /* ── U1/U2 · hàng màu nguồn ─────────────────────────────────────────────────────────────── */
  console.log('U1/U2 · hàng «Dải màu nguồn»');
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const Hang = () => {
    const c = useStore((s: { segments: VideoSegment[] }) => s.segments.find((x) => x.id === 'a1'))!;
    return React.createElement(HangMauNguonClip, { clip: c });
  };
  await act(async () => root.render(React.createElement(Hang)));
  const chu = () => host.textContent ?? '';
  check('U1 · nhãn «Source colour range» có mặt', chu().includes('Source colour range'), chu());
  check('U1 · nói nguồn HLG sẽ về BT.709 khi nén lại, copy giữ HDR', chu().includes('HLG HDR source') && chu().includes('fast copy keeps the HDR'), chu());
  check('U1 · nói file khai dải hẹp', chu().includes('limited range (16-235)'), chu());
  check('ĐỐI CHỨNG · mount không tự ghi daiMau', useStore.getState().segments.every((s: VideoSegment) => s.daiMau === undefined));
  const nut = (nhan: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === nhan) as HTMLElement | undefined;
  const truoc = useStore.getState().undoStack.length;
  await act(async () => { bamTrai(win, nut('Full')!); });
  const sau = useStore.getState().segments as VideoSegment[];
  check('U2 · bấm «Full» ⇒ ba clip nguồn HLG mang daiMau=pc', sau.filter((s) => s.sourceId === 'S1').every((s) => s.daiMau === 'pc'), JSON.stringify(sau.map((s) => s.daiMau)));
  check('U2 · clip nguồn SDR KHÔNG bị chạm', sau.find((s) => s.id === 'b1')!.daiMau === undefined);
  check('U2 · MỘT bước hoàn tác', useStore.getState().undoStack.length === truoc + 1, `${truoc} → ${useStore.getState().undoStack.length}`);
  check('U2 · dòng phụ nói «áp cho cả 3 clip», nút Full sáng', chu().includes('all 3 clips') && nut('Full')?.getAttribute('aria-pressed') === 'true', chu());
  await act(async () => { bamTrai(win, nut('As flagged')!); });
  check('U2 · «As flagged» GỠ khoá (không còn khoá daiMau)', (useStore.getState().segments as VideoSegment[]).every((s) => !('daiMau' in s)));
  await act(async () => root.unmount());

  /* ── U3 · hộp RENDER ────────────────────────────────────────────────────────────────────── */
  console.log('\nU3 · hộp RENDER');
  useStore.setState({ isBulkRenderOpen: true, cutConfirmed: true, cutCompletedAt: Date.now(), cutSettings: { ...cai, encoder: 'h264' } });
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  await act(async () => root2.render(React.createElement(BulkRenderModal)));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  /* Hộp thoại vẽ qua portal vào `document.body`, không vào `host2` — tìm trên cả tài liệu. */
  const hop = () => [...win.document.querySelectorAll('label')].find((l) => l.textContent?.includes('Keep 10-bit colour')) as HTMLLabelElement | undefined;
  const oTick = () => hop()?.querySelector('input') as HTMLInputElement | undefined;
  const chuHop = () => win.document.body.textContent ?? '';
  check('U3 · hàng «Keep 10-bit colour (HEVC Main10)» có mặt', !!hop(), chuHop().slice(0, 200));
  check('U3 · H.264 ⇒ hàng KHOÁ + nói vì sao (chọn HEVC)', oTick()?.disabled === true && chuHop().includes('Pick HEVC as the encoder first'), chuHop().slice(0, 300));
  await act(async () => { useStore.getState().setCutSettings({ encoder: 'hevc' }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  check('U3 · HEVC trên VideoToolbox ⇒ hàng MỞ', oTick()?.disabled === false);
  await act(async () => { bamTrai(win, oTick()!); });
  check('U3 · tick ⇒ cutSettings.giu10bit = true', useStore.getState().cutSettings.giu10bit === true);
  const dong = chuHop();
  check('U3 · dòng thông số hàng in «HLG → BT.709» và «10-bit»', dong.includes('HLG → BT.709') && dong.includes('10-bit'), dong.slice(0, 400));
  await act(async () => { bamTrai(win, oTick()!); });
  check('U3 · bỏ tick ⇒ GỠ khoá (giu10bit vắng/undefined, không false)', useStore.getState().cutSettings.giu10bit === undefined);
  await act(async () => root2.unmount());
  await vite.close();

  console.log(`\n${hong.length === 0 ? '✓ XANH' : '✗ ĐỎ'} — check:cut:hdr (giao diện) ${soPhep} phép`);
  if (hong.length) process.exit(1);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
