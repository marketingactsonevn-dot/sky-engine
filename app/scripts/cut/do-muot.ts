/**
 * THƯỚC ĐO «FAST CUT CHẠY MƯỢT» (mũi A, 26/08) — KHÔNG PHẢI GATE, LÀ THƯỚC ĐO.
 *
 *   npm run do:muot:cut              (N=200 clip mặc định)
 *   N=500 npm run do:muot:cut        (timeline nặng — câu hỏi «500 clip có còn kéo được không»)
 *
 * Sáu con số Đại ca hỏi, đo trên <Timeline> THẬT trong jsdom (không phải mô hình):
 *
 *   A · nạp một nguồn                 (setSourceRef → setProbe → loadSourceClip → vẽ xong)
 *   B · vẽ lại timeline khi kéo clip  (60 nhịp updateSegmentDrag = một giây kéo @60 Hz)
 *   C · dựng 50 thumbnail clip        (phần APP tự chuốc: xếp hàng + rút hàng, KHÔNG tính giải mã)
 *   D · độ trễ scrub playhead         (180 nhịp setCurrentTime = ba giây rê @60 Hz)
 *   E · mở dự án N clip               (buildProjectDocument → JSON → parse → áp lên store → vẽ)
 *   F · timeline N clip có còn kéo được không  (chính B, đọc ở cột msP90)
 *
 * VÌ SAO Ở ĐÂY CHỨ KHÔNG PHẢI TRONG TRÌNH DUYỆT: số tuyệt đối của jsdom + React dev LỚN HƠN
 * WKWebView nhiều lần — thứ có nghĩa là TỈ LỆ trước/sau và ĐỘ DỐC theo N. Chính vì thế file này
 * mang tiền tố `do:` (đo) chứ không `check:` và `check:tatca` cố ý không gọi: một ngưỡng cứng ở
 * đây sẽ đỏ theo tải máy chứ không theo chất lượng mã (cùng lẽ với `scripts/retouch/do-muot.ts`,
 * là file khuôn mà bảng này chép cách bấm giờ).
 *
 * KHUNG NHÌN PHẢI CÓ BỀ RỘNG THẬT. Timeline ảo hoá theo `view.width` đo từ DOM, mà jsdom trả
 * `clientWidth = 0` cho mọi thứ — để nguyên thì `visibleSegments` trả TRỌN mảng và bảng đo nói
 * về một app không tồn tại (không ai chạy Fast Cut với 500 thẻ mounted). Ở dưới có một cú vá
 * `clientWidth`/`scrollLeft` đúng một lần, mô phỏng pane timeline 1400 px.
 *
 * ENGINE GIẢ: không có ffprobe, không có `<video>` giải mã. Ta đang đo phần APP (selector, dựng
 * lại DOM, băm dự án), không đo libavcodec.
 *
 * NGÂN SÁCH (HM-KT-11): `--check` chạy thêm H (dựng argv 500 clip) + I (cắt copy một clip 4K bằng sidecar)
 * sau cùng và chấm bảng `mayCut` của `scripts/tukiem/nganSach.mjs` — vượt thì thoát 1; `--chi-ngansach` chỉ chạy
 * H + I (không dựng Timeline). A–G vẫn chỉ in số: số jsdom không mang ngân sách (lẽ ở đoạn trên). Xem `nganSachCut.ts`.
 */
import { moMoiTruong } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;

/* React 19 cằn nhằn nếu IS_REACT_ACT_ENVIRONMENT bật mà ta không bọc `act()`; ở đây ta cố ý
   KHÔNG dùng act() vì act() gom nhiều commit thành một và làm hỏng đúng con số cần đo. */
g.IS_REACT_ACT_ENVIRONMENT = false;

/* Đồng hồ tự sát: một cú treo (hàng chờ thumbnail không bao giờ rỗng, chẳng hạn) phải chết
   thành mã 2 chứ không ngồi im chiếm CI. */
setTimeout(() => {
  console.log('TIMEOUT');
  process.exit(2);
}, Number(process.env.PERF_TIMEOUT_MS ?? 600_000)).unref?.();

/* rAF của jsdom (pretendToBeVisual) chạy theo đồng hồ 16 ms thật — cả bảng đo sẽ ngồi chờ nó.
   Đổi sang macrotask 0 ms: ta đo CÔNG VIỆC của app, không đo nhịp màn hình. */
win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
win.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;

/* jsdom ném «Not implemented: HTMLMediaElement's pause()» ra console mỗi lần `clearThumbs` buông
   worker `<video>` — 40 dòng ồn che mất bảng đo. Không phải lỗi: worker chỉ cần biến mất. */
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
/* `thumbnailService.choMetadata` đọc hằng `HTMLMediaElement.HAVE_METADATA` từ global — đúng ở
   trình duyệt, không có trong Node. `dom-that.moMoiTruong` cố ý không bắc cầu nó (gate nào cũng
   không cần), nên thước đo tự bắc. */
g.HTMLMediaElement = win.HTMLMediaElement;
/* jsdom không có `Element.scrollTo` — Playhead gọi nó để kéo khung nhìn theo đầu phát, và một
   lần ném ở đó là React gỡ SẠCH cây (bảng đo khi ấy toàn 0 mà vẫn trông như đã chạy). */
win.Element.prototype.scrollTo = function () {};

/** Bề rộng pane timeline mô phỏng — đủ rộng để ảo hoá có việc thật mà làm. */
const PANE_W = 1400;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => PANE_W, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

const tick = () => new Promise((r) => setTimeout(r, 0));
const act = async (fn: () => void | Promise<void>) => {
  await fn();
  await tick();
};

const heapMB = () => +(process.memoryUsage().heapUsed / 1048576).toFixed(1);

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };

export async function main() {
  const kiemNganSach = async () => {
    const hong = await (await import('./nganSachCut')).chamNganSachCut();
    if (hong && process.argv.includes('--check')) process.exitCode = 1;
  };
  if (process.argv.includes('--chi-ngansach')) {
    await kiemNganSach();
    return [];
  }
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');

  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { buildProjectDocument, parseProjectDocument } = await import(
    '../../src/cut/services/projectSchema'
  );
  const thumbs = await import('../../src/cut/services/thumbnailService');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');

  const N = Number(process.env.N ?? 200);
  /** Mỗi clip 4 s, cách nhau đúng 4 s — track đặc, đúng hình một buổi quay đã cắt. */
  const CLIP_SEC = 4;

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

  const rows: Record<string, unknown>[] = [];
  const ghi = (row: Record<string, unknown>) => {
    rows.push(row);
    console.log(JSON.stringify(row));
  };

  const heap0 = heapMB();
  await act(async () => {
    root.render(
      React.createElement(React.Profiler, { id: 'cut', onRender }, React.createElement(Timeline)),
    );
  });

  /* CÂY CHẾT THÌ DỪNG NGAY — một lỗi lúc mount làm React gỡ sạch cây, và mọi phép đo sau đó
     vẫn in ra số (toàn 0) trông y hệt một bảng đo thành công. Bài học của do-muot Retouch.
     WAIT ON A CONDITION, not «one tick»: React 19 splits a commit across several macrotasks, so a
     fixed tick makes this check RANDOMLY RED under machine load — and a randomly red gate is worse
     than no gate (§P-9 of `docs/BAY-CHUNG.md`). */
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();
  if (host.querySelectorAll('*').length < 20) {
    throw new Error(`Timeline khong mount duoc: chi ${host.querySelectorAll('*').length} node`);
  }

  /**
   * ĐO MỘT THAO TÁC LẶP LẠI, BÁO TRUNG VỊ CHỨ KHÔNG BÁO TRUNG BÌNH.
   *
   * Một lượt GC của V8 rơi vào giữa vòng đo đội trung bình lên gấp đôi. Trung vị bỏ qua cú nhảy
   * đó; `msP90` in kèm để không giấu mất phần đuôi — với Fast Cut chính cái đuôi mới là chỗ
   * người dựng thấy giật khi kéo clip. `am` = số lượt chạy nóng máy trước khi bấm giờ.
   */
  const doLap = async (
    nhan: string,
    lan: number,
    viec: (i: number) => void,
    am = 5,
    them: Record<string, unknown> = {},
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
      msTong: +mau.reduce((a, b) => a + b, 0).toFixed(1),
      veLaiMoiLuot: +(commits / lan).toFixed(2),
      msReactMoiLuot: +(actual / lan).toFixed(3),
      ...them,
    });
  };

  // ── A · nạp một nguồn ────────────────────────────────────────────────────────────────────
  reset();
  let t = performance.now();
  await act(() => {
    const s = useStore.getState();
    s.setSourceRef(A);
    s.setProbe({
      durationSec: N * CLIP_SEC,
      startTimeSec: 0,
      sizeBytes: 1,
      formatName: 'mov,mp4',
      bitrateBps: 0,
      streams: [],
    });
    s.loadSourceClip(A.name, N * CLIP_SEC);
  });
  ghi({
    do: 'A nap-nguon',
    N,
    ms: +(performance.now() - t).toFixed(1),
    veLai: commits,
    msReact: +actual.toFixed(1),
    domNodes: host.querySelectorAll('*').length,
  });

  // ── Dựng N clip thật trên track (không đo — đây là bàn dọn cho B..F) ────────────────────
  const sourceId = useStore.getState().sources[0].id;
  const segments = Array.from({ length: N }, (_, i) => ({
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
  }));
  await act(() => {
    useStore.setState({ segments: segments as never, undoStack: [], redoStack: [] });
  });

  const domSauKhiDayClip = host.querySelectorAll('*').length;
  const theMounted = host.querySelectorAll('[data-seg-id]').length;

  /* BAO NHIÊU THẺ THẬT SỰ MOUNTED — con số này quyết định đọc cả bảng dưới thế nào, nên nó phải
     in ra chứ không nằm trong đầu người viết. Zoom mặc định là 40 ⇒ 0,68 px/giây («cả buổi quay
     trên một màn hình», xem `zoom.ts`), nên một track 500 clip × 4 s vẫn chỉ rộng ~1 360 px và
     ẢO HOÁ KHÔNG CẮT ĐƯỢC AI: đúng 500 thẻ nằm trong DOM. Đó không phải lỗi của virtualiser —
     đó là ca dùng thật, và là lý do mọi selector chạy trên mỗi `set()` phải rẻ. */
  ghi({
    do: '· ban-do-khung-nhin',
    N,
    paneW: PANE_W,
    theMounted,
    domNodes: domSauKhiDayClip,
    domMoiThe: +(domSauKhiDayClip / Math.max(1, theMounted)).toFixed(1),
  });

  // ── D · độ trễ scrub playhead (180 nhịp = 3 giây rê @60 Hz) ─────────────────────────────
  await doLap('D scrub-playhead', 180, (i) => useStore.getState().setCurrentTime((i % 120) * 0.5), 10, {
    theMounted,
  });

  // ── D2 · scrub SAU KHI ⌘A chọn cả lô ─────────────────────────────────────────────────────
  /* Đây là ca mà các selector «vùng chọn có liền kề không» chạy trên MỖI `set()`: chọn hết rồi
     rê playhead là cách rẻ nhất để bắt một selector O(n log n) đang nằm trên đường nóng.
     Không có bước chọn-hết thì `selectedSegmentIds` rỗng và phép đo không chạm tới nó. */
  await act(() => {
    useStore.setState({
      selectedSegmentIds: segments.map((s) => s.id),
      selectedSegmentId: segments[0].id,
    });
  });
  await doLap('D2 scrub-sau-chon-het', 120, (i) => useStore.getState().setCurrentTime((i % 120) * 0.5), 10, {
    dangChon: useStore.getState().selectedSegmentIds.length,
  });
  await act(() => {
    useStore.setState({ selectedSegmentIds: [], selectedSegmentId: null });
  });

  // ── B · vẽ lại timeline khi kéo clip (60 nhịp = một giây kéo @60 Hz) ────────────────────
  const giua = segments[Math.floor(N / 2)].id;
  await act(() => useStore.getState().beginSegmentDrag(giua));
  await doLap(
    'B keo-clip',
    60,
    (i) => useStore.getState().updateSegmentDrag(i * 3, Math.floor(N / 2) + (i % 7) - 3),
    5,
  );
  await act(() => useStore.getState().endSegmentDrag(false));

  // ── C · dựng 50 thumbnail clip — phần APP tự chuốc ──────────────────────────────────────
  /* KHÔNG đo giải mã: jsdom không có decoder, và trên máy thật đó là 47 ms/ô của WebKit chứ
     không phải của ta (xem đầu `thumbnailService.ts`). Cái ta sở hữu — và cái duy nhất mã này
     có thể làm chậm — là XẾP HÀNG: `requestThumb` × 50 rồi `cancelPending` × 50 khi thẻ cuộn
     khỏi màn. Đo riêng, đúng con số mà một cấu trúc dữ liệu sai sẽ thổi lên. */
  thumbs.clearThumbs();
  const KHOA = Array.from({ length: 50 }, (_, i) => thumbs.thumbKey(A.path, i * CLIP_SEC));
  let tXep = 0;
  let tRut = 0;
  const VONG = 20;
  for (let v = 0; v < VONG; v++) {
    thumbs.clearThumbs();
    let t0 = performance.now();
    for (let i = 0; i < 50; i++) thumbs.requestThumb({ url: 'blob:x', path: A.path }, i * CLIP_SEC, 0);
    tXep += performance.now() - t0;
    t0 = performance.now();
    thumbs.cancelPending(KHOA);
    tRut += performance.now() - t0;
  }
  thumbs.clearThumbs();
  ghi({
    do: 'C xep-hang-50-thumbnail',
    N: 50,
    msXepHang: +(tXep / VONG).toFixed(3),
    msRutHang: +(tRut / VONG).toFixed(3),
    ghiChu: 'chi phan APP — giai ma khung nam o WebKit',
  });

  // ── E · mở dự án N clip ──────────────────────────────────────────────────────────────────
  /* Đường thật của nút Open trừ đi ffprobe: dựng tài liệu → JSON → parse → áp lên store → vẽ.
     `applyProjectDocument` không gọi được ở đây (nó đợi engine.probe), nhưng ba bước đắt nhất
     — stringify, parse+validate, và lượt vẽ đầu tiên với N thẻ — đều nằm trong này. */
  const st = useStore.getState();
  const doc = buildProjectDocument({
    sourceRef: st.sourceRef,
    sources: st.sources,
    tracks: st.tracks,
    csvFileName: '',
    segments: st.segments,
    overlays: st.overlays,
    musicTracks: st.musicTracks,
    cutSettings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    autoSnapping: st.autoSnapping,
    mainTrackMagnet: st.mainTrackMagnet,
    previewFraming: st.previewFraming,
  });
  const text = JSON.stringify(doc);
  await act(() => {
    useStore.getState().clearAll();
  });
  reset();
  t = performance.now();
  const docParsed = parseProjectDocument(text);
  const msParse = performance.now() - t;
  await act(() => {
    useStore.setState({
      segments: docParsed.segments,
      undoStack: [],
      redoStack: [],
      historyLabel: 'Open project',
    });
  });
  ghi({
    do: 'E mo-du-an',
    N,
    msParse: +msParse.toFixed(1),
    msTong: +(performance.now() - t).toFixed(1),
    coByte: text.length,
    veLai: commits,
    msReact: +actual.toFixed(1),
    theMounted: host.querySelectorAll('[data-seg-id]').length,
  });

  // ── G · RAM + DOM ────────────────────────────────────────────────────────────────────────
  g.gc?.();
  ghi({
    do: 'G ram',
    N,
    heapMB: heapMB(),
    tangMB: +(heapMB() - heap0).toFixed(1),
    domNodes: host.querySelectorAll('*').length,
    domSauKhiDayClip,
  });

  if (process.argv.includes('--check') || process.argv.includes('--ngansach')) await kiemNganSach();
  return rows;
}

/* Chạy thẳng bằng tsx (không qua run-vite như bên Retouch — Cut không có asset import nào cần
   vite dịch). `process.exit` dứt khoát: cây React để lại observer/timer sống nên node không tự
   tắt, và một lượt đo THÀNH CÔNG mà treo tới lúc đồng hồ tự sát nổ sẽ báo hỏng oan. */
main().then(
  () => process.exit(process.exitCode ?? 0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
