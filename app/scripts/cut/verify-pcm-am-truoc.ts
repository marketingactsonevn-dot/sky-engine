/**
 * ĐẦU RA PCM HÂM LÚC BẤM PHÁT, SỐNG QUA VÒNG RỜI/VÀO CUT (P01/E1, 25/09) — `npm run check:cut:swap`.
 *
 * Số đo (biên nhận `chay-do-hieusuat --cut`, 2.7/2.8): khe khung ở mối nối đầu tiên sang clip còn tiếng gốc cộng thêm
 * ~95 ms ở LẦN PHÁT ĐẦU của một lượt mount (E1 ≥ 135 ms 19/20 lượt; E2 cùng mối nối, ngữ cảnh đã chạy, 80–116 ms 20/20;
 * H sau 3 vòng rời/vào Cut ≥ 130 ms 18/20). Đọc mã: ngữ cảnh đầu ra PCM được dựng LƯỜI tại đúng mối nối ấy (clip trước
 * đã tách tiếng ⇒ PCM chưa từng phục vụ) và bị ĐÓNG khi Cut unmount ⇒ H dựng lại. Luật mới:
 *   ① không có ngữ cảnh nào lúc chưa phát (không mở thiết bị đầu ra khi rỗi);
 *   ⓪ timeline không có clip PCM phục vụ được ⇒ bấm phát cũng không dựng;
 *   ② bấm phát (đầu đọc trên clip ĐÃ TÁCH tiếng, clip còn tiếng gốc nằm sau) ⇒ dựng + `resume()` NGAY, TRƯỚC `play()`
 *      của thẻ hình;
 *   ③ sang clip còn tiếng gốc ⇒ PCM nhận tiếng mà KHÔNG dựng / `resume()` thêm lần nào;
 *   ④ unmount ⇒ TẠM NGỪNG (không đóng); ⑤ mount lại + phát ⇒ CÙNG ngữ cảnh, `resume()` trước `play()`;
 *   ⑥ tắt đường PCM ⇒ ĐÓNG; phát khi PCM tắt ⇒ một ngữ cảnh mới CHỈ cho nút giữ đường tiếng (N72, sau 2.9); bật lại
 *      + phát ⇒ cùng ngữ cảnh ấy — không bao giờ quá MỘT ngữ cảnh chưa đóng.
 *
 * VideoPlayer THẬT + store THẬT trong jsdom (StrictMode); thẻ media, rAF/rVFC, AudioContext, IPC Tauri là đồ giả tối
 * thiểu (cùng khuôn `verify-pcm-cho-hinh.ts`). Đây là phép THỨ TỰ và VÒNG ĐỜI — không có lời nào về giá ms trên WebKit
 * (cái đó là việc của `chay-do-hieusuat --cut`, bước E1/H).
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
  type TheAo = { ct: number; paused: boolean; t0: number; vol: number; muted: boolean };
  const so = new WeakMap<object, TheAo>();
  const S = (el: object): TheAo => { let v = so.get(el); if (!v) { v = { ct: 0, paused: true, t0: 0, vol: 1, muted: false }; so.set(el, v); } return v; };
  const doc = (v: TheAo) => (v.paused ? v.ct : v.ct + (T - v.t0) / 1000);
  /** Sổ THỨ TỰ: dựng / resume / suspend / close ngữ cảnh và `play()` của thẻ VIDEO — ② ⑤ hỏi cái nào đi trước. */
  const nhatKy: string[] = [];
  const proto = win.HTMLMediaElement.prototype as any;
  Object.defineProperty(proto, 'currentTime', { configurable: true, get(this: object) { return doc(S(this)); },
    set(this: object, x: number) { const v = S(this); v.ct = x; v.t0 = T; } });
  Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).paused; } });
  Object.defineProperty(proto, 'seeking', { configurable: true, get: () => false });
  Object.defineProperty(proto, 'readyState', { configurable: true, get: () => 4 });
  Object.defineProperty(proto, 'volume', { configurable: true, get(this: object) { return S(this).vol; }, set(this: object, x: number) { S(this).vol = x; } });
  Object.defineProperty(proto, 'muted', { configurable: true, get(this: object) { return S(this).muted; }, set(this: object, x: boolean) { S(this).muted = x; } });
  proto.play = function (this: object) {
    const v = S(this);
    if (this instanceof win.HTMLVideoElement) nhatKy.push('play');
    if (v.paused) { v.ct = doc(v); v.paused = false; v.t0 = T; }
    return Promise.resolve();
  };
  proto.pause = function (this: object) { const v = S(this); if (!v.paused) { v.ct = doc(v); v.paused = true; } };
  proto.load = function () {};
  const rvfc = new Map<object, Array<(n: number, m: unknown) => void>>();
  win.HTMLVideoElement.prototype.requestVideoFrameCallback = function (this: object, cb: (n: number, m: unknown) => void) {
    const l = rvfc.get(this) ?? []; l.push(cb); rvfc.set(this, l); return l.length;
  };
  win.HTMLVideoElement.prototype.cancelVideoFrameCallback = function () {};

  // ── AudioContext ảo CÓ VÒNG ĐỜI: dựng ở 'suspended' (luật autoplay), resume ⇒ running, suspend, close ───────────────
  const giong: { stopped: boolean }[] = [];
  const giu: { stopped: boolean }[] = [];   // nút giữ đường tiếng (N72) — cùng ngữ cảnh, không phải giọng PCM
  const dsCtx: Array<{ trangThai: string }> = [];
  let quaMotNgucanh = 0;
  const dem = { tao: 0, resume: 0, suspend: 0, close: 0 };
  let t0Ctx = T;
  g.AudioContext = class {
    trangThai = 'suspended';
    destination = {}; outputLatency = 0; baseLatency = 0; sampleRate = 48000;
    /* Nút giữ đường tiếng (N72, sau 2.9) dựng buffer im lặng lặp trên CÙNG ngữ cảnh — ghi riêng, không phải giọng PCM. */
    createBuffer(k: number, d: number, r: number) { return { duration: d / r, numberOfChannels: k, length: d }; }
    constructor() {
      dem.tao += 1; nhatKy.push('tao'); dsCtx.push(this);
      if (dsCtx.filter((c) => c.trangThai !== 'closed').length > 1) quaMotNgucanh += 1;
    }
    get state() { return this.trangThai; }
    get currentTime() { return (T - t0Ctx) / 1000; }
    createGain() { return { gain: { value: 1, setTargetAtTime() {} }, connect: (x: unknown) => x, disconnect() {} }; }
    createAnalyser() { return { fftSize: 256, connect: (x: unknown) => x, getFloatTimeDomainData(a: Float32Array) { a.fill(0); } }; }
    createBufferSource() {
      const n = { buffer: null, loop: false, connect() {}, disconnect() {},
        start() {
          if (this.loop) { giu.push({ stopped: false }); this.rec = giu[giu.length - 1]; return; }
          giong.push({ stopped: false }); this.rec = giong[giong.length - 1];
        },
        stop() { if (this.rec) this.rec.stopped = true; }, rec: null as null | { stopped: boolean } };
      return n;
    }
    resume() { dem.resume += 1; nhatKy.push('resume'); if (this.trangThai !== 'closed') this.trangThai = 'running'; return Promise.resolve(); }
    suspend() { dem.suspend += 1; nhatKy.push('suspend'); if (this.trangThai !== 'closed') this.trangThai = 'suspended'; return Promise.resolve(); }
    close() { dem.close += 1; nhatKy.push('close'); this.trangThai = 'closed'; return Promise.resolve(); }
  };
  win.AudioContext = g.AudioContext;
  g.window = win;
  (win as any).__TAURI_INTERNALS__ = {
    async invoke(cmd: string) {
      if (cmd === 'stage_tieng_dir') return '/tmp/pcm-am-truoc';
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

  const NG = { path: '/tmp/pcm-am-truoc.mp4', name: 'pcm-am-truoc.mp4', sizeBytes: 30_000_000 };
  const LUONG = { index: 1, codecType: 'audio', codecName: 'aac', sampleRate: 48000, channels: 2 };
  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef(NG);
  st.setProbe({ durationSec: 120, startTimeSec: 0, sizeBytes: NG.sizeBytes, formatName: 'mov,mp4', bitrateBps: 0, streams: [LUONG], audio: LUONG } as never);
  st.setVideoSource('blob:http://localhost/pcm-am-truoc', NG.name, 120);
  /* Ca E1 của project thật: clip ĐẦU đã tách tiếng (PCM không phục vụ), clip SAU còn tiếng gốc. `tach2` = đối chứng ⓪. */
  const dong = (tach2: boolean) => [
    { id: 'c1', startTime: 0, endTime: 10, timelineStart: 0, tag: 'C1', isRetained: true, overlayIds: [], musicIds: [], tiengTachSang: 'music_c1' },
    { id: 'c2', startTime: 20, endTime: 40, timelineStart: 10, tag: 'C2', isRetained: true, overlayIds: [], musicIds: [], ...(tach2 ? { tiengTachSang: 'music_c2' } : {}) },
  ];
  useStore.setState({ segments: dong(true) as never, musicTracks: [], currentTime: 2 });
  const e = useStore.getState().sources[0];
  const khoa = `${e.id}:${e.ref.sizeBytes}:${e.url ?? ''}`;
  // Cửa sổ của c2 (nguồn 20,2 s) đã hâm sẵn — ③ hỏi ngữ cảnh, không hỏi bộ giải mã.
  const hamOk = await PCM.prepareSourceAudio({ key: khoa, inputPath: e.ref.path, sourceTime: 20.2, sourceEnd: 120, rate: 1, preservePitch: true });

  let root = createRoot(win.document.createElement('div'));
  let host = win.document.createElement('div');
  const vid = () => host.querySelector('video[data-video-role="active"]') as unknown as HTMLVideoElement;
  const gan = async (giayNguon: number) => {
    host = win.document.createElement('div');
    win.document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { vid().currentTime = giayNguon; vid().dispatchEvent(new win.Event('loadeddata')); });
  };
  const nhip = async (ms = 16) => {
    await act(async () => {
      T += ms;
      const lo = [...hangRaf.values()]; hangRaf.clear();
      for (const cb of lo) cb(T);
      const v = vid();
      if (!v) return;
      const l = rvfc.get(v as object) ?? []; rvfc.set(v as object, []);
      for (const cb of l) cb(T, { mediaTime: v.currentTime, expectedDisplayTime: T + 16 });
    });
  };
  const chay = async (ms: number) => { for (let d = 0; d < ms; d += 16) await nhip(); };
  /** `a` xuất hiện trong sổ TRƯỚC lần `play()` đầu tiên kể từ vị trí `tu`. */
  const truocPlay = (a: string, tu: number) => {
    const doan = nhatKy.slice(tu);
    const iPlay = doan.indexOf('play');
    const iA = doan.indexOf(a);
    return iA >= 0 && (iPlay < 0 || iA < iPlay);
  };

  console.log('\n─── Đầu ra PCM hâm lúc bấm phát, sống qua vòng rời/vào Cut (P01/E1)');
  await gan(2);
  check('dàn cảnh: cửa sổ PCM của clip sau đã hâm; thẻ active có mặt', hamOk && !!vid(), `ham=${hamOk}`);

  // ① ⓪
  check('① mount, chưa phát ⇒ KHÔNG dựng ngữ cảnh đầu ra nào', dem.tao === 0 && PCM.sourceAudioDiagnostics().state === 'absent', `tao=${dem.tao}`);
  await act(async () => { useStore.getState().setIsPlaying(true); });
  await chay(96);
  check('⓪ timeline KHÔNG có clip PCM phục vụ được (cả hai đã tách tiếng) ⇒ bấm phát cũng không dựng', dem.tao === 0, `tao=${dem.tao}`);
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await chay(32);

  // ⓪b (soát 25/09) — clip PCM phục vụ được, nhưng nguồn KHÔNG có luồng tiếng / xem trước đang câm ⇒ không dựng đầu ra
  await act(async () => { useStore.setState({ segments: dong(false) as never, currentTime: 2 }); });
  await chay(32);
  {
    const goc = useStore.getState().sources;
    // Nguồn trong app thật mang probe RIÊNG (`updateSourceMedia`); gắn cho nguồn một probe KHÔNG có luồng tiếng.
    await act(async () => {
      useStore.getState().updateSourceMedia(goc[0].id, { probe: { durationSec: 120, startTimeSec: 0, sizeBytes: NG.sizeBytes, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never });
    });
    await act(async () => { useStore.getState().setIsPlaying(true); });
    await chay(96);
    check('⓪b nguồn KHÔNG có luồng tiếng ⇒ bấm phát không dựng/mở đầu ra PCM (không giữ thiết bị âm thanh vô ích)', dem.tao === 0, `tao=${dem.tao}`);
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await chay(32);
    await act(async () => {
      useStore.getState().updateSourceMedia(goc[0].id, { probe: { durationSec: 120, startTimeSec: 0, sizeBytes: NG.sizeBytes, formatName: 'mov,mp4', bitrateBps: 0, streams: [LUONG], audio: LUONG } as never });
    });
    await chay(32);
  }

  // ②
  await act(async () => { useStore.setState({ segments: dong(false) as never, currentTime: 2 }); });
  await chay(32);
  const moc2 = nhatKy.length;
  await act(async () => { useStore.getState().setIsPlaying(true); });
  await chay(48);
  const dau2 = useStore.getState().currentTime;
  check('② bấm phát trên clip ĐÃ TÁCH (clip còn tiếng gốc nằm sau) ⇒ dựng + resume() NGAY, ngữ cảnh running',
    dem.tao === 1 && dem.resume >= 1 && PCM.sourceAudioDiagnostics().state === 'running' && dau2 < 10,
    `tao=${dem.tao} resume=${dem.resume} state=${PCM.sourceAudioDiagnostics().state} đầu đọc ${dau2.toFixed(3)}`);
  check('② …và cú dựng + resume() đi TRƯỚC play() của thẻ hình (khung còn đứng, không phải ở mối nối)',
    truocPlay('tao', moc2) && truocPlay('resume', moc2), nhatKy.slice(moc2, moc2 + 6).join(' → '));
  check('② chưa tới clip còn tiếng gốc ⇒ chưa giọng PCM nào (nút giữ đường tiếng thì có — N72)', giong.length === 0 && giu.filter((x) => !x.stopped).length === 1,
    `${giong.length} giọng · ${giu.filter((x) => !x.stopped).length} nút giữ`);

  // ③
  const taoTruoc = dem.tao;
  const resumeTruoc = dem.resume;
  await act(async () => { useStore.getState().setCurrentTime(10.2); });
  await chay(240);
  const d3 = PCM.sourceAudioDiagnostics();
  check('③ sang clip còn tiếng gốc ⇒ PCM nhận tiếng (giọng đang lên lịch)', giong.some((x) => !x.stopped) && d3.window !== null,
    `${giong.length} giọng · window ${d3.window ? 'có' : 'không'} · đầu đọc ${useStore.getState().currentTime.toFixed(3)}`);
  check('③ …mà KHÔNG dựng thêm ngữ cảnh và KHÔNG resume() thêm lần nào ở mối nối', dem.tao === taoTruoc && dem.resume === resumeTruoc,
    `tao ${taoTruoc}→${dem.tao} · resume ${resumeTruoc}→${dem.resume}`);

  // ④
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await chay(32);
  await act(async () => { root.unmount(); });
  await new Promise((r) => setTimeout(r, 0));
  check('④ unmount (rời Cut) ⇒ ngữ cảnh TẠM NGỪNG, không đóng', dem.close === 0 && dem.suspend === 1 && PCM.sourceAudioDiagnostics().state === 'suspended',
    `close=${dem.close} suspend=${dem.suspend} state=${PCM.sourceAudioDiagnostics().state}`);
  check('④ …và giọng PCM lẫn nút giữ đã dừng', giong.every((x) => x.stopped) && giu.every((x) => x.stopped), `${giong.filter((x) => !x.stopped).length} giọng · ${giu.filter((x) => !x.stopped).length} giữ còn sống`);

  // ⑤
  await act(async () => { useStore.setState({ currentTime: 2 }); });
  await gan(2);
  await chay(32);
  check('⑤ mount lại, chưa phát ⇒ vẫn TẠM NGỪNG (không tự mở đầu ra)', PCM.sourceAudioDiagnostics().state === 'suspended' && dem.tao === 1,
    `state=${PCM.sourceAudioDiagnostics().state} tao=${dem.tao}`);
  const moc5 = nhatKy.length;
  const resume5 = dem.resume;
  await act(async () => { useStore.getState().setIsPlaying(true); });
  await chay(48);
  check('⑤ phát lại ⇒ CÙNG ngữ cảnh (không dựng mới), resume() trước play()',
    dem.tao === 1 && dem.resume > resume5 && truocPlay('resume', moc5) && PCM.sourceAudioDiagnostics().state === 'running',
    `tao=${dem.tao} resume ${resume5}→${dem.resume} · ${nhatKy.slice(moc5, moc5 + 6).join(' → ')}`);

  // ⑥
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await chay(32);
  PCM.setSourceAudioEnabled(false);
  check('⑥ tắt đường PCM ⇒ ĐÓNG ngữ cảnh', dem.close === 1 && PCM.sourceAudioDiagnostics().state === 'absent',
    `close=${dem.close} state=${PCM.sourceAudioDiagnostics().state}`);
  const giong6 = giong.length;
  await act(async () => { useStore.getState().setIsPlaying(true); });
  await chay(48);
  /* Sau 2.9: nút giữ đường tiếng (N72) ở trên CÙNG ngữ cảnh và KHÔNG phụ thuộc PCM — tắt PCM thì tiếng đi thẻ media, đúng
     lúc cần giữ đường. Bấm phát ⇒ một ngữ cảnh MỚI chỉ mang nút giữ, không giọng PCM nào. */
  check('⑥ …tắt PCM rồi bấm phát ⇒ ngữ cảnh mới CHỈ cho nút giữ đường tiếng, không giọng PCM', dem.tao === 2 && giong.length === giong6
    && giu.some((x) => !x.stopped), `tao=${dem.tao} giọng +${giong.length - giong6} giữ ${giu.filter((x) => !x.stopped).length}`);
  await act(async () => { useStore.getState().setIsPlaying(false); });
  PCM.setSourceAudioEnabled(true);
  await act(async () => { useStore.getState().setIsPlaying(true); });
  await chay(48);
  check('⑥ bật lại + phát ⇒ CÙNG ngữ cảnh ấy (không đóng/dựng thêm), running', dem.tao === 2 && dem.close === 1 && PCM.sourceAudioDiagnostics().state === 'running',
    `tao=${dem.tao} close=${dem.close} state=${PCM.sourceAudioDiagnostics().state}`);
  check('không lúc nào quá MỘT ngữ cảnh chưa đóng', quaMotNgucanh === 0 && dsCtx.filter((c) => c.trangThai !== 'closed').length === 1,
    `${quaMotNgucanh} lần vượt · ${dsCtx.map((c) => c.trangThai).join(',')}`);

  await act(async () => { useStore.getState().setIsPlaying(false); });
  await act(async () => { root.unmount(); });
  console.log(truot ? `\n✗ PCM HÂM TRƯỚC: ${truot} phép trượt (${dat} đạt).` : `\n✓ Đầu ra PCM hâm lúc bấm phát, sống qua vòng rời/vào Cut — ${dat} phép xanh.`);
  process.exit(truot ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
