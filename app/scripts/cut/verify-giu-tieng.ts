/**
 * GATE VÒNG ĐỜI «GIỮ ĐƯỜNG TIẾNG» (N72) — nút im lặng trên NGỮ CẢNH ĐẦU RA của `services/sourceAudioPcm.ts` (sau 2.9).
 *
 * Thẻ `<audio>` blob cũ làm trang treo khi bấm phát lần hai (trình phát GPU xin khúc blob từ trang đang kẹt trong lời
 * gọi đồng bộ — §L-5 item 5 of `BAY-NATIVE.md`). Thay bằng một `AudioBufferSourceNode` lặp buffer 0 trên cùng ngữ cảnh với PCM, một
 * chủ vòng đời (`datDauRaPhat`). Phần THỜI GIAN (đường tiếng có THẬT được giữ trên WebKit, treo có hết không) là việc
 * của thước native (`chay-do-hieusuat --moinoi --pcmaudio=0 --giutieng=0|1`, `tocdo:ramp:app`, `bed:app`); gate này canh
 * phần TẤT ĐỊNH:
 *
 *   A. Dịch vụ trần: phát + nghe được ⇒ ĐÚNG MỘT nút, bật ĐỒNG BỘ trong lời báo (không hẹn microtask/giờ), buffer toàn 0,
 *      lặp, nối thẳng `destination`; KHÔNG thẻ `<audio>`, KHÔNG blob URL; phát lại không nút thứ hai; dừng ⇒ nút dừng +
 *      gỡ nối, ngữ cảnh VẪN chạy (P01); câm ⇒ tắt; 25 cặp dồn dập ⇒ không bao giờ hai nút sống; tắt/bật ứng viên giữa
 *      lúc phát; tắt PCM (bài đo) ⇒ nút giữ sống lại trên ngữ cảnh mới, không quá một ngữ cảnh chưa đóng; rời Cắt ⇒ nút
 *      dừng + ngữ cảnh TẠM NGỪNG; ngữ cảnh bị đóng từ ngoài ⇒ lượt sau dựng mới; `resume()` bị từ chối ⇒ không rejection.
 *   B. Qua VideoPlayer THẬT (StrictMode): mount đang dừng ⇒ không gì; phát ⇒ một nút, nút + `resume()` TRƯỚC `play()` của
 *      thẻ hình; dừng ⇒ tắt; 10 cặp dồn dập; unmount khi đang phát ⇒ tắt + tạm ngừng; mount lại khi store còn phát ⇒ một
 *      nút; khi store dừng ⇒ không tự phát; nguồn KHÔNG có luồng tiếng và không nhạc ⇒ không giữ thiết bị.
 *
 * Chạy: npx tsx scripts/cut/verify-giu-tieng.ts   (npm run check:cut:giutieng)
 */
import { moMoiTruong } from './dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

type Nut = { buffer: { duration: number; zero: boolean } | null; loop: boolean; dich: unknown; song: boolean; batLuc: number };

async function main() {
  console.log('\n═══ N72 «giữ đường tiếng»: nút im lặng trên ngữ cảnh đầu ra — một chủ, không blob, không mồ côi\n');
  const { win } = moMoiTruong();
  const g = globalThis as any;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.HTMLMediaElement = win.HTMLMediaElement;
  const proto = win.HTMLMediaElement.prototype as any;

  // ── Sổ THỨ TỰ chung: ngữ cảnh / nút giữ / play() thẻ VIDEO ────────────────────────────────────────────────
  const nhatKy: string[] = [];
  const dangDung = new WeakMap<object, boolean>();
  Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return dangDung.get(this) ?? true; } });
  proto.play = function (this: object) { if (this instanceof win.HTMLVideoElement) nhatKy.push('play'); dangDung.set(this, false); return Promise.resolve(); };
  proto.pause = function (this: object) { dangDung.set(this, true); };
  proto.load = function () {};
  const rejectionLot: unknown[] = [];
  process.on('unhandledRejection', (r) => { rejectionLot.push(r); });
  let blobTao = 0;
  const taoBlobGoc = URL.createObjectURL.bind(URL);
  URL.createObjectURL = ((b: Blob) => { blobTao += 1; return taoBlobGoc(b); }) as typeof URL.createObjectURL;
  let theAudioTao = 0;
  const taoGoc = win.document.createElement.bind(win.document);
  win.document.createElement = (ten: string, ...r: unknown[]) => {
    if (String(ten).toLowerCase() === 'audio') theAudioTao += 1;
    return taoGoc(ten, ...(r as []));
  };

  // ── AudioContext ảo CÓ VÒNG ĐỜI (dựng 'suspended' — luật autoplay) + sổ nút ────────────────────────────────
  const nut: Nut[] = [];
  const dsCtx: Array<{ trangThai: string }> = [];
  let quaMotNguCanh = 0;
  let tuChoiResume: string | null = null;
  const dem = { tao: 0, resume: 0, suspend: 0, close: 0 };
  g.AudioContext = class {
    trangThai = 'suspended';
    sampleRate = 48000;
    destination = { ten: 'destination' };
    constructor() {
      dem.tao += 1; nhatKy.push('tao'); dsCtx.push(this);
      if (dsCtx.filter((c) => c.trangThai !== 'closed').length > 1) quaMotNguCanh += 1;
    }
    get state() { return this.trangThai; }
    get currentTime() { return 0; }
    createGain() { return { gain: { value: 1, setTargetAtTime() {} }, connect: (x: unknown) => x, disconnect() {} }; }
    createAnalyser() { return { fftSize: 256, connect: (x: unknown) => x, getFloatTimeDomainData(a: Float32Array) { a.fill(0); } }; }
    createBuffer(kenh: number, dai: number, tanSo: number) {
      const du = new Float32Array(dai);
      return { duration: dai / tanSo, numberOfChannels: kenh, length: dai, du };
    }
    createBufferSource() {
      const n: any = { buffer: null, loop: false, rec: null as Nut | null,
        connect(d: unknown) { n.dich = d; return d; },
        disconnect() { n.dich = null; if (n.rec) n.rec.dich = null; },
        start() {
          nhatKy.push('nut');
          n.rec = { buffer: n.buffer ? { duration: n.buffer.duration, zero: (n.buffer.du as Float32Array).every((x) => x === 0) } : null,
            loop: n.loop, dich: n.dich, song: true, batLuc: nhatKy.length };
          nut.push(n.rec);
        },
        stop() { if (n.rec) n.rec.song = false; } };
      return n;
    }
    resume() {
      dem.resume += 1; nhatKy.push('resume');
      if (tuChoiResume) { const ten = tuChoiResume; return Promise.reject(Object.assign(new Error(ten), { name: ten })); }
      if (this.trangThai !== 'closed') this.trangThai = 'running';
      return Promise.resolve();
    }
    suspend() { dem.suspend += 1; nhatKy.push('suspend'); if (this.trangThai !== 'closed') this.trangThai = 'suspended'; return Promise.resolve(); }
    close() { dem.close += 1; nhatKy.push('close'); this.trangThai = 'closed'; return Promise.resolve(); }
  };
  win.AudioContext = g.AudioContext;
  const song = () => nut.filter((x) => x.song);
  const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const vuaSoSong = { max: 0 };
  const canhSong = () => { vuaSoSong.max = Math.max(vuaSoSong.max, song().length); };

  const PCM = await import('../../src/cut/services/sourceAudioPcm');
  const NGHE = { pcm: false, nghe: true };

  // ── A. Dịch vụ trần ───────────────────────────────────────────────────────────────────────────────────
  console.log('─── A. dịch vụ trần');
  PCM.datGiuTieng(true);
  check('chưa ai phát ⇒ không ngữ cảnh, không nút', dem.tao === 0 && nut.length === 0 && !PCM.docGiuTieng().dangChay);
  PCM.datDauRaPhat(true, NGHE);
  check('phát (nghe được) ⇒ ĐÚNG MỘT nút bật ĐỒNG BỘ trong lời báo — không hẹn microtask/giờ', song().length === 1 && dem.tao === 1 && dem.resume === 1,
    `nút ${song().length} · tạo ${dem.tao} · resume ${dem.resume}`);
  await ngu(0);
  const n1 = nut[0];
  check('nút: buffer TOÀN 0, lặp, nối THẲNG destination (không qua gain/analyser của PCM)',
    !!n1 && n1.buffer?.zero === true && (n1.buffer?.duration ?? 0) > 0 && n1.loop === true && (n1.dich as { ten?: string })?.ten === 'destination',
    JSON.stringify(n1));
  check('KHÔNG thẻ <audio>, KHÔNG blob URL (không tài nguyên nào tải từ trang)', theAudioTao === 0 && blobTao === 0, `audio ${theAudioTao} · blob ${blobTao}`);
  check('docGiuTieng: bật + đang chạy (ngữ cảnh running)', PCM.docGiuTieng().bat && PCM.docGiuTieng().dangChay, JSON.stringify(PCM.docGiuTieng()));
  PCM.datDauRaPhat(true, NGHE);
  check('báo phát lần nữa khi đang phát ⇒ không nút thứ hai, không resume thừa', nut.length === 1 && dem.resume === 1, `nút ${nut.length} · resume ${dem.resume}`);
  PCM.datDauRaPhat(false);
  check('dừng ⇒ nút DỪNG + gỡ nối', song().length === 0 && n1.dich === null && !PCM.docGiuTieng().dangChay);
  check('… ngữ cảnh VẪN chạy (P01: không trả giá resume() mỗi lần bấm phát)', dem.suspend === 0 && dem.close === 0 && PCM.sourceAudioDiagnostics().state === 'running');
  for (let i = 0; i < 25; i += 1) { PCM.datDauRaPhat(true, NGHE); canhSong(); PCM.datDauRaPhat(false); canhSong(); }
  check('25 cặp phát/dừng dồn dập ⇒ không lúc nào hai nút sống, kết thúc 0; một ngữ cảnh, không resume thêm',
    vuaSoSong.max === 1 && song().length === 0 && dem.tao === 1 && dem.resume === 1, `max ${vuaSoSong.max} · sống ${song().length} · tạo ${dem.tao} · resume ${dem.resume}`);
  PCM.datDauRaPhat(true, NGHE);
  PCM.datDauRaPhat(true, { pcm: false, nghe: false });
  check('đang phát mà xem trước CÂM / âm lượng 0 ⇒ nút tắt', song().length === 0);
  PCM.datDauRaPhat(true, NGHE);
  check('… mở tiếng lại ⇒ một nút', song().length === 1);
  PCM.datGiuTieng(false);
  check('tắt ứng viên giữa lúc phát ⇒ nút tắt ngay', song().length === 0 && PCM.docGiuTieng().bat === false);
  PCM.datDauRaPhat(true, NGHE);
  check('… tắt rồi thì báo phát không bật gì', song().length === 0);
  PCM.datGiuTieng(true);
  check('bật lại khi ĐANG phát ⇒ một nút ngay', song().length === 1);

  // Tắt PCM (chỉ bài đo `--pcmaudio=0`) giữa lúc phát: ngữ cảnh đóng, nút giữ KHÔNG phụ thuộc PCM ⇒ sống lại trên ngữ cảnh mới.
  PCM.setSourceAudioEnabled(false);
  await ngu(0);
  check('tắt PCM giữa lúc phát ⇒ ngữ cảnh cũ ĐÓNG, nút giữ sống lại trên ngữ cảnh MỚI; không quá một ngữ cảnh chưa đóng',
    dem.close === 1 && dem.tao === 2 && song().length === 1 && quaMotNguCanh === 0 && PCM.docGiuTieng().dangChay,
    `close ${dem.close} · tạo ${dem.tao} · sống ${song().length} · ${dsCtx.map((c) => c.trangThai).join(',')}`);
  PCM.setSourceAudioEnabled(true);

  // Rời Cắt: `retainSourceAudio` là chủ của vòng rời/vào.
  const tha = PCM.retainSourceAudio();
  tha();
  await ngu(0);
  check('rời Cắt khi đang phát ⇒ nút dừng + ngữ cảnh TẠM NGỪNG (không đóng)', song().length === 0 && dem.suspend === 1 && dem.close === 1
    && PCM.sourceAudioDiagnostics().state === 'suspended', `sống ${song().length} · suspend ${dem.suspend} · ${PCM.sourceAudioDiagnostics().state}`);
  const r0 = dem.resume;
  PCM.datDauRaPhat(true, NGHE);
  check('quay lại + phát ⇒ CÙNG ngữ cảnh resume(), một nút mới', dem.tao === 2 && dem.resume === r0 + 1 && song().length === 1 && PCM.sourceAudioDiagnostics().state === 'running',
    `tạo ${dem.tao} · resume +${dem.resume - r0} · sống ${song().length}`);
  PCM.datDauRaPhat(false);

  // Ngữ cảnh bị đóng từ ngoài (hệ thống): lượt sau dựng mới.
  dsCtx[dsCtx.length - 1].trangThai = 'closed';
  PCM.datDauRaPhat(true, NGHE);
  check('ngữ cảnh bị đóng từ ngoài ⇒ lượt phát sau dựng ngữ cảnh MỚI + một nút', dem.tao === 3 && song().length === 1 && PCM.docGiuTieng().dangChay, `tạo ${dem.tao} · sống ${song().length}`);
  PCM.datDauRaPhat(false);
  const tha2 = PCM.retainSourceAudio();
  tha2();
  await ngu(0);
  tuChoiResume = 'NotAllowedError';
  PCM.datDauRaPhat(true, NGHE);
  await ngu(5);
  tuChoiResume = null;
  check('resume() bị TỪ CHỐI ⇒ không rejection lọt ra; nút có nhưng docGiuTieng KHÔNG báo chạy (ngữ cảnh chưa running)',
    rejectionLot.length === 0 && !PCM.docGiuTieng().dangChay, `rejection ${rejectionLot.length} · ${JSON.stringify(PCM.docGiuTieng())}`);
  PCM.datDauRaPhat(false);
  PCM.datDauRaPhat(true, NGHE);
  check('… lượt phát sau THỬ LẠI và chạy', PCM.docGiuTieng().dangChay && song().length === 1);
  PCM.datDauRaPhat(false);
  const tha3 = PCM.retainSourceAudio();
  tha3();
  await ngu(0);

  // ── B. Qua VideoPlayer THẬT ───────────────────────────────────────────────────────────────────────────
  console.log('\n─── B. qua VideoPlayer (StrictMode: mount/dừng/đổi workspace)');
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
  const readyOf = new WeakMap<object, number>();
  Object.defineProperty(proto, 'readyState', { get(this: object) { return readyOf.get(this) ?? 0; }, configurable: true });
  const LUONG = { index: 1, codecType: 'audio', codecName: 'aac', sampleRate: 48000, channels: 2 };
  const A = { path: '/tmp/giu-A.mp4', name: 'giu-A.mp4', sizeBytes: 1 };
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.setVideoSource('blob:http://localhost/giuA', A.name, 30);
  s.loadSourceClip(A.name, 30);
  // Clip nguồn chưa cắt (`isSource`) — tiếng thẻ media; probe gắn SAU khi nạp (nạp nguồn xoá probe cũ).
  useStore.getState().setProbe({ durationSec: 30, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [LUONG], audio: LUONG } as never);
  useStore.getState().setIsPlaying(false);
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const gan = async (root: ReturnType<typeof createRoot>) => {
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    const v = host.querySelector('video[data-video-role="active"]');
    if (v) { readyOf.set(v, 4); await act(async () => { v.dispatchEvent(new win.Event('loadedmetadata')); v.dispatchEvent(new win.Event('seeked')); }); }
    await act(async () => { await ngu(20); });
  };
  const nutTruoc = nut.length;
  let root = createRoot(host);
  await gan(root);
  check('mount khi store ĐANG DỪNG ⇒ không nút nào bật (không tự phát)', nut.length === nutTruoc && song().length === 0, `${nut.length - nutTruoc} nút mới`);
  const moc = nhatKy.length;
  await act(async () => { useStore.getState().setIsPlaying(true); });
  await act(async () => { await ngu(5); });
  const doan = nhatKy.slice(moc);
  check('bấm PHÁT ⇒ đúng một nút sống, ngữ cảnh running', song().length === 1 && PCM.sourceAudioDiagnostics().state === 'running', `${song().length} sống`);
  check('… nút + resume() đi TRƯỚC play() của thẻ hình (khung còn đứng)', doan.indexOf('nut') >= 0 && doan.indexOf('resume') >= 0
    && (doan.indexOf('play') < 0 || (doan.indexOf('nut') < doan.indexOf('play') && doan.indexOf('resume') < doan.indexOf('play'))), doan.slice(0, 8).join(' → '));
  await act(async () => { useStore.getState().setIsPlaying(false); });
  check('bấm DỪNG ⇒ nút tắt', song().length === 0);
  vuaSoSong.max = 0;
  for (let i = 0; i < 10; i += 1) {
    await act(async () => { useStore.getState().setIsPlaying(true); });
    canhSong();
    await act(async () => { useStore.getState().setIsPlaying(false); });
    canhSong();
  }
  check('10 cặp PHÁT/DỪNG dồn dập qua máy phát ⇒ không lúc nào hai nút, kết thúc 0', vuaSoSong.max === 1 && song().length === 0, `max ${vuaSoSong.max}`);
  await act(async () => { useStore.getState().setIsPlaying(true); });
  const sus0 = dem.suspend;
  await act(async () => { root.unmount(); }); // đổi workspace: cây Cut bị gỡ, store GIỮ isPlaying
  await ngu(0);
  check('unmount khi ĐANG PHÁT (đổi workspace) ⇒ nút tắt + ngữ cảnh tạm ngừng — không tiếng mồ côi',
    song().length === 0 && dem.suspend === sus0 + 1 && PCM.sourceAudioDiagnostics().state === 'suspended', `${song().length} sống · ${PCM.sourceAudioDiagnostics().state}`);
  root = createRoot(host);
  await gan(root);
  check('quay lại workspace khi store còn PHÁT ⇒ đúng MỘT nút, ngữ cảnh running', song().length === 1 && PCM.sourceAudioDiagnostics().state === 'running', `${song().length}`);
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await act(async () => { root.unmount(); });
  root = createRoot(host);
  await gan(root);
  check('quay lại workspace khi store ĐANG DỪNG ⇒ không tự phát', song().length === 0);
  // Nguồn KHÔNG có luồng tiếng, không nhạc, không lớp phủ ⇒ chẳng có gì phát ra tiếng ⇒ không giữ thiết bị.
  await act(async () => {
    const e = useStore.getState().sources[0];
    useStore.getState().updateSourceMedia(e.id, { probe: { durationSec: 30, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never });
    useStore.setState({ probe: { durationSec: 30, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never });
  });
  await act(async () => { useStore.getState().setIsPlaying(true); });
  await act(async () => { await ngu(5); });
  check('nguồn KHÔNG có luồng tiếng, không nhạc ⇒ bấm phát không bật nút giữ', song().length === 0, `${song().length} sống`);
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await act(async () => { root.unmount(); });
  await ngu(0);
  check('sau cùng: không nút nào sống; không lúc nào quá một ngữ cảnh chưa đóng', song().length === 0 && quaMotNguCanh === 0, `${song().length} · ${quaMotNguCanh}`);
  check('không thẻ <audio> / blob nào trong cả gate; không rejection lọt ra', theAudioTao === 0 && blobTao === 0 && rejectionLot.length === 0,
    `audio ${theAudioTao} · blob ${blobTao} · ${String(rejectionLot[0] ?? '')}`);

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ĐỎ: ${failures.length} phép thử hỏng\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ XANH: nút giữ đường tiếng theo đúng vòng đời máy phát — một chủ, không blob, không tiếng mồ côi, không tự phát.');
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
