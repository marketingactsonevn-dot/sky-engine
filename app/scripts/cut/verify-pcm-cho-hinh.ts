/**
 * PCM TIẾNG GỐC CHỜ ĐỒNG HỒ HÌNH CHẠY (P01, 24/09) — `npm run check:cut:swap` (mắt cuối).
 *
 * The bug (measured with a flash/beep bench in Chrome): PCM started speaking AT `play()` / slot flip / seek, at the second
 * of a picture clock that was STILL STOPPED (element still starting), and `PcmWindowPlayer`'s 0.10 s tolerance kept that
 * offset for the whole clip ⇒ original audio AHEAD of the picture by 47–69 ms (3 sources). Rule: PCM starts speaking only
 * after the active element's clock has RUN past the point just set, at that exact second; while waiting the element stays
 * muted (no speaking for one beat and then handing over mid-word).
 *
 * VideoPlayer THẬT + store THẬT trong jsdom (StrictMode); thẻ media, rAF/rVFC, AudioContext, IPC Tauri là đồ giả tối thiểu.
 * Không có lời nào về tai nghe/bản cài — đây là phép ĐỒNG HỒ.
 */
import { moMoiTruong } from './dom-that';

let dat = 0;
let truot = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) { dat += 1; console.log(`  ✓ ${label}`); } else { truot += 1; console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); }
}

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  const g = globalThis as any;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.HTMLMediaElement = win.HTMLMediaElement;

  // ── đồng hồ ảo + rAF/rVFC ảo ─────────────────────────────────────────────────────────────────────
  const perf = globalThis.performance;
  let T = perf.now();
  Object.defineProperty(perf, 'now', { configurable: true, writable: true, value: () => T });
  const hangRaf = new Map<number, (t: number) => void>();
  let soRaf = 0;
  for (const noi of [g, win]) {
    noi.requestAnimationFrame = (cb: (t: number) => void) => { soRaf += 1; hangRaf.set(soRaf, cb); return soRaf; };
    noi.cancelAnimationFrame = (id: number) => { hangRaf.delete(id); };
  }
  type TheAo = { ct: number; paused: boolean; t0: number; ket: boolean; seeking: boolean; vol: number; muted: boolean; rate: number };
  const so = new WeakMap<object, TheAo>();
  const S = (el: object): TheAo => { let v = so.get(el); if (!v) { v = { ct: 0, paused: true, t0: 0, ket: false, seeking: false, vol: 1, muted: false, rate: 1 }; so.set(el, v); } return v; };
  const doc = (v: TheAo) => (v.paused || v.ket ? v.ct : v.ct + ((T - v.t0) / 1000) * v.rate);
  const proto = win.HTMLMediaElement.prototype as any;
  Object.defineProperty(proto, 'currentTime', { configurable: true, get(this: object) { return doc(S(this)); },
    set(this: object, x: number) { const v = S(this); v.ct = x; v.t0 = T; } });
  Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).paused; } });
  Object.defineProperty(proto, 'seeking', { configurable: true, get(this: object) { return S(this).seeking; } });
  Object.defineProperty(proto, 'readyState', { configurable: true, get: () => 4 });
  Object.defineProperty(proto, 'volume', { configurable: true, get(this: object) { return S(this).vol; }, set(this: object, x: number) { S(this).vol = x; } });
  // ④: thẻ đỗ BÒ ở ~0,011× — đồng hồ ảo chạy theo tốc độ (đổi tốc độ = chốt giây hiện tại rồi chạy tiếp ở tốc độ mới).
  Object.defineProperty(proto, 'playbackRate', { configurable: true, get(this: object) { return S(this).rate; },
    set(this: object, x: number) { const v = S(this); v.ct = doc(v); v.t0 = T; v.rate = x; } });
  /** Mọi cú MỞ tiếng (`muted` true → false) trên một thẻ — cú «mở rồi câm lại» ở bàn giao là thứ ③ canh. */
  const moTieng: { el: object; t: number }[] = [];
  Object.defineProperty(proto, 'muted', { configurable: true, get(this: object) { return S(this).muted; },
    set(this: object, x: boolean) { if (S(this).muted && !x) moTieng.push({ el: this, t: T }); S(this).muted = x; } });
  proto.play = function (this: object) { const v = S(this); if (v.paused) { v.ct = doc(v); v.paused = false; v.t0 = T; } return Promise.resolve(); };
  proto.pause = function (this: object) { const v = S(this); if (!v.paused) { v.ct = doc(v); v.paused = true; } };
  proto.load = function () {};
  const rvfc = new Map<object, Array<(n: number, m: unknown) => void>>();
  win.HTMLVideoElement.prototype.requestVideoFrameCallback = function (this: object, cb: (n: number, m: unknown) => void) {
    const l = rvfc.get(this) ?? []; l.push(cb); rvfc.set(this, l); return l.length;
  };
  win.HTMLVideoElement.prototype.cancelVideoFrameCallback = function () {};

  // ── AudioContext ảo: ghi MỌI giọng PCM được mở (when, offset) ─────────────────────────────────────
  const giong: { when: number; offset: number; ctHinh: number; stopped: boolean }[] = [];
  let hinhLucMo = () => NaN;
  let t0Ctx = T;
  /** ③: bật ⇒ đầu ra PCM chưa chạy (`state` ≠ 'running') — PCM chưa nhận được tiếng dù cửa sổ đã hâm. */
  let ctxTreo = false;
  g.AudioContext = class {
    get state() { return ctxTreo ? 'suspended' : 'running'; }
    destination = {}; outputLatency = 0; baseLatency = 0; sampleRate = 48000;
    /* Nút giữ đường tiếng (N72, sau 2.9) dựng buffer im lặng lặp trên CÙNG ngữ cảnh — ghi riêng, không phải giọng PCM. */
    createBuffer(k: number, d: number, r: number) { return { duration: d / r, numberOfChannels: k, length: d }; }
    get currentTime() { return (T - t0Ctx) / 1000; }
    createGain() { return { gain: { value: 1, setTargetAtTime() {} }, connect: (x: unknown) => x, disconnect() {} }; }
    createAnalyser() { return { fftSize: 256, connect: (x: unknown) => x, getFloatTimeDomainData(a: Float32Array) { a.fill(0); } }; }
    createBufferSource() {
      const n = { buffer: null, loop: false, connect() {}, disconnect() {},
        start(when: number, offset: number) { if (this.loop) return; giong.push({ when, offset, ctHinh: hinhLucMo(), stopped: false }); this.rec = giong[giong.length - 1]; },
        stop() { if (this.rec) this.rec.stopped = true; }, rec: null as null | { stopped: boolean } };
      return n;
    }
    resume() { return Promise.resolve(); }
    /* Unmount cuối TẠM NGỪNG ngữ cảnh (không đóng) từ 25/09 — xem `verify-pcm-am-truoc.ts`. */
    suspend() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  };
  win.AudioContext = g.AudioContext;
  // IPC Tauri + đọc WAV + giải mã: đúng ba lệnh đường PCM dùng (cùng khuôn `verify-source-audio-pcm.ts`).
  g.window = win;
  (win as any).__TAURI_INTERNALS__ = {
    async invoke(cmd: string) {
      if (cmd === 'stage_tieng_dir') return '/tmp/pcm-cho-hinh';
      if (cmd === 'run_cut') return 1_536_078;
      if (cmd === 'discard_staged_tieng' || cmd === 'cancel_cut') return null;
      throw new Error(`lệnh lạ ${cmd}`);
    },
    convertFileSrc: (p: string) => `asset:${p}`,
  };
  g.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1_536_078) });
  g.OfflineAudioContext = class { async decodeAudioData() { return { duration: 8, numberOfChannels: 2, length: 384_000 }; } };

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
  const PCM = await import('../../src/cut/services/sourceAudioPcm');

  const NG = { path: '/tmp/pcm-cho-hinh.mp4', name: 'pcm-cho-hinh.mp4', sizeBytes: 30_000_000 };
  const LUONG = { index: 1, codecType: 'audio', codecName: 'aac', sampleRate: 48000, channels: 2 };
  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef(NG);
  st.setProbe({ durationSec: 120, startTimeSec: 0, sizeBytes: NG.sizeBytes, formatName: 'mov,mp4', bitrateBps: 0, streams: [LUONG], audio: LUONG } as never);
  st.setVideoSource('blob:http://localhost/pcm-cho', NG.name, 120);
  useStore.setState({ segments: [{ id: 'cp', startTime: 0, endTime: 120, timelineStart: 0, tag: 'CP', isRetained: true, overlayIds: [], musicIds: [] }] as never,
    musicTracks: [], currentTime: 10 });
  const e = useStore.getState().sources[0];
  const hamOk = await PCM.prepareSourceAudio({ key: `${e.id}:${e.ref.sizeBytes}:${e.url ?? ''}`, inputPath: e.ref.path, sourceTime: 10,
    sourceEnd: 120, rate: 1, preservePitch: true });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
  const vid = () => host.querySelector('video[data-video-role="active"]') as unknown as HTMLVideoElement;
  hinhLucMo = () => (vid() ? vid().currentTime : NaN);
  await act(async () => { vid().currentTime = 10; vid().dispatchEvent(new win.Event('loadeddata')); });
  t0Ctx = T;

  /** Một nhịp màn 16 ms: rAF chạy, rồi thẻ active «trình» một khung (rVFC) mang `mediaTime` = đồng hồ thẻ. */
  const nhip = async (ms = 16) => {
    await act(async () => {
      T += ms;
      const lo = [...hangRaf.values()]; hangRaf.clear();
      for (const cb of lo) cb(T);
      const v = vid();
      const l = rvfc.get(v as object) ?? []; rvfc.set(v as object, []);
      for (const cb of l) cb(T, { mediaTime: v.currentTime, expectedDisplayTime: T + 16 });
    });
  };
  const chay = async (ms: number) => { for (let d = 0; d < ms; d += 16) await nhip(); };

  console.log('\n─── PCM chờ đồng hồ hình chạy (P01)');
  check('dàn cảnh: cửa sổ PCM đã hâm, thẻ active có mặt ở giây 10', hamOk && !!vid() && Math.abs(vid().currentTime - 10) < 1e-6, `ham=${hamOk}`);

  // ① BẤM PHÁT, thẻ khởi phát 80 ms (đồng hồ đứng) — PCM KHÔNG được mở giọng trong lúc ấy.
  const moTruocMot = moTieng.length;
  await act(async () => { useStore.getState().setIsPlaying(true); });
  S(vid() as object).ket = true;
  await chay(80);
  check('① đồng hồ hình còn ĐỨNG 80 ms sau PLAY ⇒ PCM chưa mở giọng nào', giong.length === 0, `${giong.length} giọng, offset ${giong.map((x) => x.offset.toFixed(3)).join(',')}`);
  check('① …và thẻ hình vẫn CÂM trong lúc chờ (PCM sắp nhận tiếng — không để thẻ nói một nhịp rồi trao tay)', vid().muted === true, `muted=${vid().muted}`);
  S(vid() as object).ct = doc(S(vid() as object)); S(vid() as object).t0 = T; S(vid() as object).ket = false;
  await chay(64);
  /** Giây NGUỒN PCM đang phát so với đồng hồ hình NGAY LÚC ĐỌC (cùng giờ ảo) — phép căn chỉnh thật, không qua offset cửa sổ. */
  const lechPcm = () => { const d = PCM.sourceAudioDiagnostics(); return d.sourceTime === null ? NaN : d.sourceTime - vid().currentTime; };
  const l1 = lechPcm();
  check('① đồng hồ hình CHẠY ⇒ PCM mở đúng MỘT giọng, trùng đồng hồ hình (lệch ≤ 1 khung 16 ms)',
    giong.length === 1 && Math.abs(l1) <= 0.017, `${giong.length} giọng · PCM − hình ${(l1 * 1000).toFixed(1)} ms`);
  await chay(300);
  check('① chạy tiếp 0,3 s ⇒ không mở lại giọng (đồng hồ khoẻ)', giong.length === 1, `${giong.length} giọng`);
  const moTrongMot = moTieng.length - moTruocMot;

  // ② SEEK khi đang phát: thẻ đứng trong lúc seek 60 ms ⇒ PCM đợi, rồi mở tại giây ĐÍCH đang chạy.
  const truocSeek = giong.length;
  await act(async () => {
    const v = vid(); const a = S(v as object);
    a.ct = 30; a.t0 = T; a.seeking = true; a.ket = true;
    v.dispatchEvent(new win.Event('seeking'));
  });
  await chay(64);
  const moTrongSeek = giong.slice(truocSeek).filter((x) => !x.stopped).length;
  check('② đang seek (đồng hồ đứng ở đích) ⇒ không giọng PCM nào đang sống được mở trong lúc ấy', moTrongSeek === 0, `${moTrongSeek} giọng mở`);
  await act(async () => { const v = vid(); const a = S(v as object); a.seeking = false; a.ket = false; a.t0 = T; v.dispatchEvent(new win.Event('seeked')); });
  await chay(96);
  const l2 = lechPcm();
  check('② seek đáp và đồng hồ chạy ⇒ PCM mở lại, trùng đồng hồ hình sau đích (lệch ≤ 1 khung)',
    giong.length > truocSeek && vid().currentTime > 30 && Math.abs(l2) <= 0.017,
    `${giong.length - truocSeek} giọng mới · PCM − hình ${(l2 * 1000).toFixed(1)} ms · hình ${vid().currentTime.toFixed(3)}`);

  // ③ CỬA BÀN GIAO: hết chờ hình mà PCM CHƯA nhận (đầu ra chưa chạy) ⇒ thẻ vẫn câm — không «mở rồi câm lại» (trên
  //    WKWebView cú mở tiếng thẻ video đang khởi phát làm khựng hình ở mối nối). Quá trần bàn giao ⇒ thẻ tự nói (PCM hỏng
  //    không được làm mất tiếng). Đầu ra chạy lại ⇒ PCM nhận, thẻ câm. ① (đường thường) cũng không có cú mở tiếng nào.
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await chay(48);
  ctxTreo = true;
  const moTruoc = moTieng.length;
  await act(async () => { useStore.getState().setIsPlaying(true); });
  S(vid() as object).ket = true;
  await chay(80);
  S(vid() as object).ct = doc(S(vid() as object)); S(vid() as object).t0 = T; S(vid() as object).ket = false;
  await chay(160);
  check('③ hết chờ hình, PCM CHƯA nhận (đầu ra chưa chạy) 160 ms ⇒ thẻ hình vẫn CÂM, không mở tiếng lần nào',
    vid().muted === true && moTieng.length === moTruoc, `muted=${vid().muted} · ${moTieng.length - moTruoc} cú mở tiếng`);
  await chay(240);
  check('③ quá trần bàn giao (PCM vẫn chưa nhận) ⇒ thẻ tự nói — PCM hỏng không làm mất tiếng', vid().muted === false, `muted=${vid().muted}`);
  ctxTreo = false;
  await chay(96);
  check('③ đầu ra chạy lại ⇒ PCM nhận tiếng, thẻ câm lại', vid().muted === true && PCM.sourceAudioDiagnostics().sourceTime !== null,
    `muted=${vid().muted}`);
  check('① đường thường (cửa sổ đã hâm, đầu ra chạy) ⇒ KHÔNG một cú mở tiếng nào trên thẻ hình suốt bàn giao', moTrongMot === 0,
    `${moTrongMot} cú mở tiếng`);

  // ④ CHỖ ĐỖ ĐÃ BÒ (sau 3.5, brief F1): cú nhảy cùng nguồn S1[0,12)@0 → S2[20,40)@12 qua khe rỗi. Khe rỗi đỗ ở 20, trình khung
  //    điểm vào, BÒ trước mốc (đồng hồ nó đã QUA 20 vài ms lúc lật). Sau lật đồng hồ thẻ vào ĐỨNG 100 ms (cú đổi tốc độ bò → 1×
  //    chưa ăn) ⇒ PCM KHÔNG được mở giọng: nó chờ đồng hồ chạy qua CHỖ ĐÃ BÒ TỚI, không phải qua điểm vào. Đột biến
  //    `pcmChoRef = tg.prime` (bỏ vế `vao.currentTime`) ⇒ 20,00x > 20 + 1 ms ⇒ mở giọng ngay trong lúc đứng ⇒ ④ đỏ.
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await chay(48);
  const VID = { index: 0, codecType: 'video', codecName: 'h264', fps: 30 };
  await act(async () => {
    useStore.getState().setProbe({ ...useStore.getState().probe!, video: VID } as never);
    const e0 = useStore.getState().sources[0];
    useStore.getState().updateSourceMedia(e0.id, { url: e0.url ?? undefined, probe: { ...e0.probe!, video: VID } as never });
    useStore.setState({ segments: [
      { id: 's1', startTime: 0, endTime: 12, timelineStart: 0, tag: 'S1', isRetained: true, overlayIds: [], musicIds: [] },
      { id: 's2', startTime: 20, endTime: 40, timelineStart: 12, tag: 'S2', isRetained: true, overlayIds: [], musicIds: [] },
    ] as never });
    useStore.getState().setCurrentTime(10.8);
  });
  await chay(48);
  const khe = () => host.querySelector('video[data-video-role="standby"]') as unknown as HTMLVideoElement | null;
  const kheDo = khe();
  const trinhKhe = async (mt: number) => {
    const k = khe(); if (!k) return;
    const l = rvfc.get(k as object) ?? []; rvfc.set(k as object, []);
    await act(async () => { for (const cb of l) cb(T, { mediaTime: mt, expectedDisplayTime: T + 16 }); });
  };
  await trinhKhe(20); // khung điểm vào (pts 20) được TRÌNH lúc ẩn ⇒ đỗ xong, trần bò biết
  check('④ dàn cảnh: khe rỗi cùng nguồn đỗ ĐÚNG điểm vào 20', !!kheDo && Math.abs(kheDo.currentTime - 20) < 1e-6,
    `khe ${kheDo ? kheDo.currentTime : 'không có'}`);
  const hinhTruoc = vid();
  await act(async () => { useStore.getState().setIsPlaying(true); });
  for (let i = 0; i < 90 && vid() === hinhTruoc; i += 1) await nhip();
  const vao = vid();
  const daLat = vao !== hinhTruoc && vao === (kheDo as unknown as HTMLVideoElement);
  const boToi = vao.currentTime;
  const giongTruocLat = giong.filter((x) => !x.stopped).length;
  const giongLucLat = giong.length;
  check('④ lật sang thẻ ĐÃ BÒ: đồng hồ thẻ vào đã qua điểm vào (> 20 + 1 ms) mà vẫn trong nửa khung',
    daLat && boToi > 20 + 1e-3 && boToi < 20 + 1 / 60, `lật=${daLat} đồng hồ ${boToi.toFixed(4)} · giọng sống ${giongTruocLat}`);
  S(vao as object).ct = doc(S(vao as object)); S(vao as object).t0 = T; S(vao as object).ket = true;
  await chay(100);
  const moTrongDung = giong.slice(giongLucLat).length;
  check('④ đồng hồ thẻ vào ĐỨNG 100 ms ở chỗ đã bò ⇒ PCM không mở giọng nào (chờ qua chỗ bò tới, không chỉ qua điểm vào)',
    moTrongDung === 0, `${moTrongDung} giọng mở, offset ${giong.slice(giongLucLat).map((x) => x.offset.toFixed(4)).join(',')}`);
  S(vao as object).ct = doc(S(vao as object)); S(vao as object).t0 = T; S(vao as object).ket = false;
  await chay(96);
  const l4 = lechPcm();
  check('④ đồng hồ chạy ⇒ PCM mở, trùng đồng hồ hình (lệch ≤ 1 khung 16 ms)',
    giong.length > giongLucLat && Math.abs(l4) <= 0.017, `${giong.length - giongLucLat} giọng · PCM − hình ${(l4 * 1000).toFixed(1)} ms`);

  await act(async () => { useStore.getState().setIsPlaying(false); });
  await act(async () => { root.unmount(); });
  console.log(truot ? `\n✗ PCM CHỜ HÌNH: ${truot} phép trượt (${dat} đạt).` : `\n✓ PCM chờ đồng hồ hình chạy — ${dat} phép xanh.`);
  process.exit(truot ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
