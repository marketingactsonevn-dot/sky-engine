/**
 * CỔNG: «RENDER CHANGED» NHẶT BẢN DỌC BÁM MẶT KHI BỘ DÒ ĐỔI (R06) — nối vào `check:cut:reframe`.
 *
 * The bug: a face-tracking batch cut while the engine was absent gets a window fixed at the frame centre, yet
 * its stamp says «done» ⇒ when the engine comes back in the same session RENDER CHANGED finds 0 clips; changing
 * the detector also finds 0 clips.
 * `check:cut:condau` (khối S) canh phần thuần; `check:cut:reframe` canh sân ghi định danh mỗi item. Gate
 * này canh MẮT XÍCH CUỐI trên DOM thật: hộp RENDER đọc định danh phiên từ store (không gọi engine) và nút
 * «Render changed (n)» đổi số khi store ấy đổi — đúng thứ người dựng bấm.
 *
 *   U1  lô bám mặt, 17 clip đóng dấu định danh RỖNG (sân: engine vắng), phiên chưa biết bộ dò ⇒ KHÔNG đòi.
 *   U2  `/health` khai bộ dò X (engine sống lại) ⇒ «Render changed (17)».
 *   U3  cắt lại xong bằng X (đóng dấu X) ⇒ không đòi (dùng lại).
 *   U4  engine thay bộ dò Y ⇒ «Render changed (17)».
 *   U5  ĐỐI CHỨNG K15: lô KHÔNG bám mặt, bộ dò đổi ⇒ không đòi.
 * ĐỐI CHỨNG ĐỎ: mã trước R06 không có store định danh ⇒ gate không nạp nổi; bỏ ô bám mặt khỏi con dấu ⇒ U2/U4 đỏ.
 *
 * Chạy: tsx scripts/cut/verify-ban-doc-condau-ui.tsx
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
/* Bản DESKTOP (cắt được) — không có cửa này thì hộp RENDER chỉ xuất script, không vẽ nút cắt lại.
   Cùng khuôn verify-encoder-ui.tsx. */
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string) => {
    if (cmd === 'hw_encoders') return ['h264_videotoolbox', 'hevc_videotoolbox', 'libx264', 'libx265'];
    throw new Error(`gate không dựng lệnh Rust '${cmd}'`);
  },
};

import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { addInsDigestOf, attachedAddInIds } from '../../src/cut/core/addInCoverage';
import { dinhDanhBamMat } from '../../src/cut/core/banDoc';
import { mergeOrderOf, segmentFingerprint } from '../../src/cut/core/fingerprint';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { ProbeResult, RenderSettings } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SO_CLIP = 17;

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(ten);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

const BANG: VideoSegment[] = Array.from({ length: SO_CLIP }, (_, i) => ({
  id: `C${i + 1}`, tag: `C${i + 1}`, rawFileName: `C${i + 1}.mp4`,
  timelineStart: i * 10, startTime: i * 10, endTime: i * 10 + 8, isRetained: true,
}) as VideoSegment);
const PROBE = {
  durationSec: 600, startTimeSec: 0, sizeBytes: 1_000_000, formatName: 'mov,mp4', bitrateBps: 8_000_000,
  streams: [{ index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 }],
  video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
} as unknown as ProbeResult;
const X = 'a1b2c3d4e5f60718';
const Y = '0f1e2d3c4b5a6978';

/** Con dấu 17 clip — đúng hình dạng hộp RENDER đóng sau lô (định danh của item do sân ghi). */
const dauCua = (st: RenderSettings, dinhDanh: string) => {
  const att = attachedAddInIds(BANG);
  return BANG.map((s) => ({
    id: s.id,
    fingerprint: segmentFingerprint(s, mergeOrderOf(s, BANG), addInsDigestOf(s, att, [], []), st, dinhDanh),
  }));
};

async function main(): Promise<void> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
    cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-bandoc-condau-ui-vite'),
  });
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  // CÙNG thực thể store mà hộp RENDER đọc (đồ thị module của vite), không phải bản import tĩnh.
  const { ghiDinhDanhBoDo, useDinhDanhBamMat } = await vite.ssrLoadModule('/src/cut/store/dinhDanhBamMat.ts');
  const { BulkRenderModal } = await vite.ssrLoadModule('/src/cut/components/BulkRenderModal.tsx');

  const BAM: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips', banDoc: 'bamMat' };
  const nguon = { path: '/tmp/master.mp4', name: 'master.mp4', sizeBytes: 1_000_000 };
  const datLo = (st: RenderSettings, dinhDanh: string) => {
    useStore.setState({
      segments: BANG, overlays: [], musicTracks: [], sourceRef: nguon, probe: PROBE,
      sources: [{ id: 'S1', ref: nguon, probe: PROBE, url: null }],
      cutSettings: st, outputDir: st.outputDir, outputDirProposed: false, cutConfirmed: true,
      cutCompletedAt: Date.now(), ffmpegAvailable: true, isBulkRenderOpen: true, issues: [],
    });
    useStore.getState().markSegmentsCut(dauCua(st, dinhDanh));
  };
  useDinhDanhBamMat.setState({ boDo: null });
  datLo(BAM, dinhDanhBamMat(null));

  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(BulkRenderModal));
  });
  const chu = () => (win.document.body.textContent ?? '') as string;
  const doi = () => /Render changed \((\d+)\)/.exec(chu())?.[1] ?? 'không có nút';
  const ghi = async (v: unknown) => {
    await act(async () => {
      ghiDinhDanhBoDo(v);
    });
  };

  console.log('\n═══ R06 · «Render changed» trên hộp RENDER thật (lô bản dọc bám mặt)');
  check(`U0 · tiền đề: hộp vẽ nút cắt «Render again (${SO_CLIP})» (bản desktop, lô đã cắt)`,
    chu().includes(`Render again (${SO_CLIP})`),
    `không thấy nút cắt — mọi phép «không đòi» dưới đây vô nghĩa · ${chu().slice(-300)}`);
  check('U1 · cắt lúc engine vắng, phiên chưa biết bộ dò ⇒ KHÔNG đòi cắt lại (cắt lại cũng chỉ ra file giữa khung)',
    doi() === 'không có nút', `nút: ${doi()}`);
  await ghi(X);
  check(`U2 · /health khai bộ dò (engine sống lại trong phiên) ⇒ «Render changed (${SO_CLIP})»`,
    doi() === String(SO_CLIP), `nút: ${doi()} — clip rơi-về-giữa vẫn bị coi là «xong bám mặt» (F4a)`);
  await ghi(null);
  check('U2-bis · /health hỏng sau đó (engine tắt) ⇒ định danh DÍNH, vẫn đòi 17', doi() === String(SO_CLIP), `nút: ${doi()}`);

  await act(async () => {
    datLo(BAM, dinhDanhBamMat(X));
  });
  check('U3 · cắt lại xong bằng bộ dò X ⇒ không đòi nữa (dùng lại file)', doi() === 'không có nút', `nút: ${doi()}`);
  await ghi(Y);
  check(`U4 · engine thay bộ dò X → Y ⇒ «Render changed (${SO_CLIP})»`, doi() === String(SO_CLIP),
    `nút: ${doi()} — quỹ đạo khác mà con dấu đứng yên (F4b)`);

  const TAT: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' };
  await act(async () => {
    datLo(TAT, dinhDanhBamMat(Y));
  });
  await ghi(X);
  check('U5 · ĐỐI CHỨNG K15: lô không bám mặt, bộ dò đổi ⇒ không đòi', doi() === 'không có nút', `nút: ${doi()}`);

  await act(async () => root.unmount());
  host.remove();
  await vite.close();
  console.log(`\n${hong.length === 0 ? '✓' : '✗'} R06 «Render changed» bản dọc: ${dem - hong.length}/${dem} phép xanh`);
  process.exit(hong.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
