/**
 * THƯỚC ĐO «NHÓM GỘP + LỚP PHỦ TRÊN ĐƯỜNG NÓNG» — BÀN THỨ HAI, KHÔNG PHẢI GATE.
 *
 *   npm run do:muot:gop              (N=500 clip mặc định)
 *   N=1000 npm run do:muot:gop
 *
 * WHY A SEPARATE FILE INSTEAD OF MORE ROWS IN `do-muot.ts`. The old bench shares ONE fixture across
 * A/B/D/D2/E/G. Adding `mergeGroupId` to it changes EVERY row (row B, clip drag, jumped 4.68 → 49.39 ms),
 * so today's numbers could no longer be compared with the recorded baselines. «Give the fixture a
 * mergeGroupId» and «never change old rows» cannot both hold. So the old bench stays BYTE-identical,
 * and this bench builds its own fixture with its own baseline from the first run.
 *
 * BA CÂU HỎI, MỖI CÂU MỘT CẶP CÓ/KHÔNG — mọi hàng đều đi kèm ĐỐI CHỨNG của chính nó, vì con số
 * tuyệt đối của jsdom + React dev không nói lên điều gì; chỉ có HIỆU giữa hai hàng mới nói.
 *
 *   G0 · khong-gop          — cùng fixture, không clip nào có `mergeGroupId`. Đường cơ sở.
 *   G1 · reel-gop           — reel highlight THẬT: 60 clip đầu trong MỘT nhóm (hình mà nút
 *                             «dựng reel» sinh ra). Đây là ca dùng thật, không phải ca tệ nhất.
 *   G2 · MERGE-ALL          — mọi clip trong MỘT nhóm (nút «Merge all sources (n)»). Ca tệ nhất
 *                             mà app sinh ra được, và là mốc chứng minh bản vá.
 *   G3 · cum-3              — gộp theo cụm 3, hình của một script-gộp.
 *   G4 · lop-phu-0 / G5 · lop-phu-100 — `countOverlaysCoveringSegment` chạy trong MỌI thẻ
 *                             không-nguồn mà không có lối ra sớm nào. Fixture của `do-muot.ts`
 *                             KHÔNG có overlay nào, nên bàn cũ đo được đúng 0 ms của đường này.
 *                             Hai hàng này là để CÓ SỐ cho mũi sau, không phải để mũi này sửa.
 *
 * CÙNG MỘT NẾP MÔI TRƯỜNG VỚI `do-muot.ts` (rAF macrotask, `clientWidth` 1400, engine giả) — lý
 * lẽ từng cú vá ghi ở đầu file ấy, đừng chép lại ở đây mà hãy đọc bên đó.
 */
import { moMoiTruong } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;

setTimeout(() => {
  console.log('TIMEOUT');
  process.exit(2);
}, Number(process.env.PERF_TIMEOUT_MS ?? 600_000)).unref?.();

win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
win.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
win.Element.prototype.scrollTo = function () {};

const PANE_W = 1400;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => PANE_W, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

const tick = () => new Promise((r) => setTimeout(r, 0));
const act = async (fn: () => void | Promise<void>) => {
  await fn();
  await tick();
};

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };

export async function main() {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');

  const N = Number(process.env.N ?? 500);
  const CLIP_SEC = 4;
  /** Bao nhiêu clip đầu vào reel highlight — hình mà nút dựng reel thật sự sinh ra. */
  const REEL = Math.min(60, N);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  let commits = 0;
  let actual = 0;
  const onRender = (_id: string, _phase: string, a: number) => {
    commits += 1;
    actual += a;
  };
  const reset = () => {
    commits = 0;
    actual = 0;
  };

  const ghi = (row: Record<string, unknown>) => console.log(JSON.stringify(row));

  await act(async () => {
    root.render(
      React.createElement(React.Profiler, { id: 'gop', onRender }, React.createElement(Timeline)),
    );
  });
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();
  if (host.querySelectorAll('*').length < 20) {
    throw new Error(`Timeline khong mount duoc: chi ${host.querySelectorAll('*').length} node`);
  }

  const s0 = useStore.getState();
  s0.setSourceRef(A);
  s0.setProbe({
    durationSec: N * CLIP_SEC,
    startTimeSec: 0,
    sizeBytes: 1,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [],
  });
  const sourceId = useStore.getState().sources[0].id;

  /** Fixture RIÊNG của bàn này. `kieuGop` quyết định ai mang `mergeGroupId` nào. */
  const dungLo = (kieuGop: 'khong' | 'reel' | 'all' | 'cum3') =>
    Array.from({ length: N }, (_, i) => ({
      id: `seg-${i}`,
      tag: `Clip ${String(i + 1).padStart(3, '0')}`,
      product: '-',
      startTime: i * CLIP_SEC,
      endTime: i * CLIP_SEC + CLIP_SEC,
      timelineStart: i * CLIP_SEC,
      isRetained: true,
      color: '#4f46e5',
      sourceId,
      overlayIds: [],
      musicIds: [],
      ...(kieuGop === 'all'
        ? { mergeGroupId: 'g-all' }
        : kieuGop === 'reel' && i < REEL
          ? { mergeGroupId: 'g-reel' }
          : kieuGop === 'cum3'
            ? { mergeGroupId: `g-${Math.floor(i / 3)}` }
            : {}),
    }));

  /** Đo một thao tác lặp lại, báo TRUNG VỊ — cùng lý lẽ (và cùng mã) với `do-muot.ts`. */
  const doLap = async (
    nhan: string,
    lan: number,
    viec: (i: number) => void,
    am: number,
    them: Record<string, unknown>,
  ) => {
    for (let i = 0; i < am; i += 1) await act(() => viec(i));
    reset();
    const mau: number[] = [];
    for (let i = 0; i < lan; i += 1) {
      const t0 = performance.now();
      await act(() => viec(i));
      mau.push(performance.now() - t0);
    }
    const sx = [...mau].sort((a, b) => a - b);
    ghi({
      do: nhan,
      N,
      msTrungVi: +sx[Math.floor(sx.length / 2)].toFixed(3),
      msP90: +sx[Math.min(sx.length - 1, Math.floor(sx.length * 0.9))].toFixed(3),
      veLaiMoiLuot: +(commits / lan).toFixed(2),
      msReactMoiLuot: +(actual / lan).toFixed(3),
      ...them,
    });
  };

  /** Một lượt: áp fixture, đếm thẻ mounted, rồi rê đầu phát 120 nhịp. */
  const luot = async (nhan: string, kieuGop: 'khong' | 'reel' | 'all' | 'cum3', them: Record<string, unknown> = {}) => {
    const lo = dungLo(kieuGop);
    await act(() => {
      useStore.setState({ segments: lo as never, undoStack: [], redoStack: [] });
    });
    await tick();
    const theMounted = host.querySelectorAll('[data-seg-id]').length;
    const soNhom = new Set(lo.flatMap((s: any) => (s.mergeGroupId ? [s.mergeGroupId] : []))).size;
    await doLap(nhan, 120, (i) => useStore.getState().setCurrentTime((i % 120) * 0.5), 10, {
      theMounted,
      soNhom,
      ...them,
    });
  };

  await luot('G0 scrub-khong-gop', 'khong');
  await luot('G1 scrub-reel-gop', 'reel', { clipTrongReel: REEL });
  await luot('G2 scrub-MERGE-ALL', 'all');
  await luot('G3 scrub-cum-3', 'cum3');

  // ── G4/G5 · lớp phủ: phát hiện KHÁC, đo ở đây để mũi sau có số mà bắt đầu ────────────────
  /* `countOverlaysCoveringSegment`/`countMusicCoveringSegment` chạy trong MỌI thẻ không-nguồn và
     không có lối ra sớm nào — O(số thẻ × số overlay) trên mỗi `set()`. Bàn cũ mù với nó vì
     fixture bên ấy không có overlay nào. Hai hàng dưới là cặp có/không của cùng một fixture. */
  const loSach = dungLo('khong');
  const dungOverlay = (soLuong: number) =>
    Array.from({ length: soLuong }, (_, i) => ({
      id: `ov-${i}`,
      type: 'text' as const,
      text: `Dòng ${i}`,
      startTime: (i % 40) * CLIP_SEC,
      duration: CLIP_SEC * 3,
    }));
  for (const soOverlay of [0, 100]) {
    const ovs = dungOverlay(soOverlay);
    const lo = loSach.map((s, i) => ({
      ...s,
      // Mỗi clip «sở hữu» một overlay để `attachedAddInIds` nhận chúng — đúng cửa mà badge đi qua.
      overlayIds: soOverlay > 0 ? [`ov-${i % soOverlay}`] : [],
    }));
    await act(() => {
      useStore.setState({ segments: lo as never, overlays: ovs as never, undoStack: [], redoStack: [] });
    });
    await tick();
    await doLap(
      `G${soOverlay === 0 ? 4 : 5} scrub-lop-phu-${soOverlay}`,
      120,
      (i) => useStore.getState().setCurrentTime((i % 120) * 0.5),
      10,
      { theMounted: host.querySelectorAll('[data-seg-id]').length, soOverlay },
    );
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
