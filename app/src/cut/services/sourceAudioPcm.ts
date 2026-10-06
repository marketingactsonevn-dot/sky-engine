/** Bounded source-audio conformer, qualified on native 1× playback.
 * Video elements remain responsible for picture/first-frame delivery; only source audio is owned.
 * Beds/B-roll are not routed here. Never mute a media element unless syncSourceAudio returns true.
 */
import { chuoiAtempo, chuoiDoiCaoDo, kepTocDo } from '../core/tocDo';

export interface PcmAudioRequest {
  /** Source identity AND revision (path/size/mtime or project source generation). */
  key: string;
  inputPath: string;
  sourceTime: number;
  sourceEnd: number;
  rate: number;
  preservePitch: boolean;
  /** Explicit seek generation; continuous picture-clock updates do not increment it. */
  seekGeneration?: number;
}
export interface PcmWindow {
  key: string;
  sourceStart: number;
  sourceEnd: number;
  rate: number;
  duration: number;
}
const WINDOW_SECONDS = 8;
const MAX_BYTES = 16 * 1024 * 1024;

/** Source coordinates are never replaced by timeline seconds. Windows contain <=8 output seconds. */
export function sourceAudioWindow(req: PcmAudioRequest): PcmWindow | null {
  if (!req.key || !req.inputPath || !Number.isFinite(req.sourceTime) || !Number.isFinite(req.sourceEnd)
      || req.sourceTime < 0 || req.sourceEnd <= req.sourceTime) return null;
  const rate = kepTocDo(req.rate);
  const sourceStart = Math.floor((req.sourceTime + 1e-7) / (WINDOW_SECONDS * rate)) * WINDOW_SECONDS * rate;
  const sourceEnd = Math.min(req.sourceEnd, sourceStart + WINDOW_SECONDS * rate);
  return { key: JSON.stringify([req.key, req.inputPath, sourceStart, sourceEnd, rate, req.preservePitch]),
    sourceStart, sourceEnd, rate, duration: (sourceEnd - sourceStart) / rate };
}

/** Input-side accurate seek bounds decoded work. Pitch uses the same FFmpeg chain as export.
 * A short lookahead lets atempo flush real samples before the window is trimmed; padding is
 * reserved for a genuinely short final source. first_pts retains delayed audio against video.
 */
export function sourceAudioArgs(req: PcmAudioRequest, window: PcmWindow, output: string): string[] {
  const n = (v: number) => String(Number(v.toFixed(9)));
  const filters = ['aresample=48000:async=1:first_pts=0', ...(req.preservePitch ? chuoiAtempo(window.rate) : chuoiDoiCaoDo(window.rate)),
    'aresample=48000', `apad=whole_dur=${n(window.duration)}`, `atrim=duration=${n(window.duration)}`, 'asetpts=PTS-STARTPTS'];
  return ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-threads', '1',
    '-ss', n(window.sourceStart), '-t', n(Math.min(req.sourceEnd, window.sourceEnd + 0.25) - window.sourceStart), '-i', req.inputPath,
    '-vn', '-sn', '-dn', '-map', '0:a:0', '-af', filters.join(','),
    '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', output];
}

type Prepared = { window: PcmWindow; buffer: AudioBuffer };
type Voice = Prepared & { node: AudioBufferSourceNode; when: number; offset: number; duration: number };

/** Clock-only controller, injectable AudioContext for deterministic race/seek tests. */
export class PcmWindowPlayer {
  private voice: Voice | null = null;
  private next: Voice | null = null;
  private seekGeneration: number | undefined;
  readonly gain: GainNode;
  readonly analyser: AnalyserNode;
  restarts = 0;
  constructor(readonly context: AudioContext) {
    this.gain = context.createGain();
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 256;
    this.gain.connect(this.analyser).connect(context.destination);
  }
  private stopVoice(voice: Voice | null): void {
    if (!voice) return;
    try { voice.node.stop(); } catch { /* Already ended. */ }
    voice.node.disconnect();
  }
  stop(): void { this.stopVoice(this.voice); this.stopVoice(this.next); this.voice = null; this.next = null; }
  private start(prepared: Prepared, when: number, offset: number): Voice | null {
    const duration = Math.min(prepared.window.duration, prepared.buffer.duration) - offset;
    if (!(duration > 1 / 48000)) return null;
    const node = this.context.createBufferSource();
    node.buffer = prepared.buffer;
    node.connect(this.gain);
    try { node.start(when, offset, duration); }
    catch { node.disconnect(); return null; }
    return { ...prepared, node, when, offset, duration };
  }
  sync(req: PcmAudioRequest, prepared: Prepared, next: Prepared | undefined, gain: number): boolean {
    const c = this.context;
    if (c.state !== 'running') { this.stop(); return false; }
    const window = prepared.window;
    const offset = (req.sourceTime - window.sourceStart) / window.rate;
    if (offset < 0 || offset >= prepared.buffer.duration) { this.stop(); return false; }
    const seekChanged = this.seekGeneration !== req.seekGeneration;
    this.seekGeneration = req.seekGeneration;
    const wanted = Number.isFinite(gain) ? Math.max(0, Math.min(8, gain)) : 0;
    this.gain.gain.setTargetAtTime(wanted, c.currentTime, 0.003);
    // Audio can cross the boundary one picture frame before the media clock. Promote by
    // scheduled time, even if that frame still requests the tail of the preceding window.
    if (this.next && c.currentTime >= this.next.when) {
      this.stopVoice(this.voice); this.voice = this.next; this.next = null;
    }
    const elapsed = this.voice ? c.currentTime - this.voice.when : 0;
    const actual = this.voice ? this.voice.offset + elapsed : 0;
    const voice = this.voice;
    const crossing = voice && !seekChanged && window.sourceEnd === voice.window.sourceStart
      && sourceAudioWindow({ ...req, sourceTime: voice.window.sourceStart })?.key === voice.window.key
      && Math.abs(voice.window.sourceStart + actual * voice.window.rate - req.sourceTime) / voice.window.rate <= 0.10;
    if (crossing) return true;
    if (seekChanged || !this.voice || this.voice.window.key !== window.key || Math.abs(actual - offset) > 0.10
        || elapsed >= this.voice.duration) {
      this.stop();
      this.voice = this.start(prepared, c.currentTime, offset);
      this.restarts += 1;
    }
    if (!this.voice) return false;
    const endAt = this.voice.when + this.voice.duration;
    // Schedule before a window ends; no HTMLMediaElement decoder restart at the boundary.
    if (next && !this.next && next.window.sourceStart === window.sourceEnd && endAt > c.currentTime
        && endAt - c.currentTime < 2) this.next = this.start(next, endAt, 0);
    return true;
  }
  diagnostics(): { sourceTime: number | null; rms: number; restarts: number; window: string | null } {
    const values = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(values);
    const rms = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
    const v = this.next && this.context.currentTime >= this.next.when ? this.next : this.voice;
    return { sourceTime: v ? v.window.sourceStart + (v.offset + this.context.currentTime - v.when) * v.window.rate : null,
      rms, restarts: this.restarts, window: v?.window.key ?? null };
  }
}

let enabled = true;
let owners = 0;
let lifetime = 0;
let releaseGeneration = 0;
let player: PcmWindowPlayer | null = null;
let sequence = 0;
let lastError = '';
const cache = new Map<string, Prepared>();
const pending = new Map<string, Promise<boolean>>();
const failures = new Map<string, number>();
const tasks = new Set<string>();
let cacheBytes = 0;

/** Ngữ cảnh đầu ra DUY NHẤT của máy phát Cắt — PCM và thẻ giữ đường tiếng dùng chung (xem «GIỮ ĐƯỜNG TIẾNG» dưới).
 *  Dựng được cả khi PCM tắt: tiếng khi ấy đi thẻ media, và chính lúc ấy đường tiếng cần được giữ. */
function outputPlayer(): PcmWindowPlayer | null {
  // Ngữ cảnh bị đóng từ ngoài (hệ thống, trình duyệt) không bao giờ chạy lại — bỏ nó, dựng mới.
  if (player && player.context.state === 'closed') { player = null; giuNode = null; }
  if (player) return player;
  if (typeof AudioContext === 'undefined') return null;
  try { player = new PcmWindowPlayer(new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 })); }
  catch (error) { lastError = String(error); }
  return player;
}
function contextPlayer(): PcmWindowPlayer | null {
  return enabled ? outputPlayer() : null;
}
function evict(): void {
  while (cacheBytes > MAX_BYTES || cache.size > 4) {
    const key = cache.keys().next().value as string | undefined;
    if (!key) break;
    const old = cache.get(key)!;
    cacheBytes -= old.buffer.length * old.buffer.numberOfChannels * 4;
    cache.delete(key);
  }
}

export function setSourceAudioEnabled(value: boolean): void {
  if (enabled === value) return;
  enabled = value;
  if (!value) { const giu = dauRa; releaseSourceAudio(true); dauRa = giu; apDauRa(); } // nút giữ không phụ thuộc PCM
}
export function sourceAudioEnabled(): boolean { return enabled; }
// Independent atempo windows shift phase even when duration/pitch are correct. Retimed clips
// retain the established media path until a continuous conformer is measured end to end.
export function sourceAudioRequestSupported(req: PcmAudioRequest): boolean {
  return Math.abs(kepTocDo(req.rate) - 1) < 1e-6;
}

/** A decoded window is already cached for this request: if the picture clock starts now, PCM can own audio at once.
 * Pure lookup — no decode, no output context (P01: the player keeps the media element muted while PCM waits for the
 * picture clock to run, instead of letting it speak for one frame and handing over mid-word). */
export function sourceAudioReady(req: PcmAudioRequest | null): boolean {
  if (!enabled || !req || !sourceAudioRequestSupported(req)) return false;
  const window = sourceAudioWindow(req);
  return !!window && cache.has(window.key);
}

/** PCM is about to own this request: its window is cached or being decoded right now. A failed or absent decode is
 * not «about to» — the player then lets the media element speak instead of holding it muted for nothing. */
export function sourceAudioSapNhan(req: PcmAudioRequest | null): boolean {
  if (!enabled || !req || !sourceAudioRequestSupported(req)) return false;
  const window = sourceAudioWindow(req);
  return !!window && (cache.has(window.key) || pending.has(window.key));
}

/** At most two native decoders in flight; repeated rAF warm requests share one promise. */
export async function prepareSourceAudio(req: PcmAudioRequest): Promise<boolean> {
  if (!enabled || !sourceAudioRequestSupported(req)) return false;
  const window = sourceAudioWindow(req);
  if (!window) return false;
  if (cache.has(window.key)) return true;
  const existing = pending.get(window.key);
  if (existing) return existing;
  if (pending.size >= 2 || (failures.get(window.key) ?? 0) > Date.now()) return false;
  const generation = lifetime;
  const promise = (async () => {
    let core: typeof import('@tauri-apps/api/core') | null = null;
    let output = '';
    const taskId = `source-pcm-${++sequence}`;
    try {
      core = await import('@tauri-apps/api/core');
      const stage = await core.invoke<string>('stage_tieng_dir');
      if (generation !== lifetime || !enabled) return false;
      output = `${stage.replace(/[\\/]+$/, '')}/${taskId}.wav`;
      tasks.add(taskId);
      // run_cut resolves the output FILE SIZE (u64); process failures reject the IPC call.
      const writtenBytes = await core.invoke<number>('run_cut', { taskId, args: sourceAudioArgs(req, window, output) });
      if (generation !== lifetime || !enabled) return false;
      if (!(writtenBytes > 44)) throw new Error('PCM decoder produced no audio payload');
      const response = await fetch(core.convertFileSrc(output));
      if (!response.ok) throw new Error(`PCM read HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 2_000_000) throw new Error('PCM window exceeds the bounded decode size');
      // Decode without starting an output device. The shared playback context starts only on sync.
      const offline = new OfflineAudioContext(2, 1, 48000);
      const buffer = await offline.decodeAudioData(bytes);
      if (generation !== lifetime || !enabled) return false;
      if (buffer.duration > WINDOW_SECONDS + 0.01 || buffer.numberOfChannels > 2) throw new Error('Invalid PCM window');
      cache.set(window.key, { window, buffer });
      cacheBytes += buffer.length * buffer.numberOfChannels * 4;
      evict();
      return true;
    } catch (error) {
      if (generation === lifetime) {
        lastError = String(error);
        failures.set(window.key, Date.now() + 30_000);
        if (failures.size > 16) failures.delete(failures.keys().next().value!);
      }
      return false;
    } finally {
      tasks.delete(taskId);
      if (core && output) void core.invoke('discard_staged_tieng', { path: output }).catch(() => {});
    }
  })();
  pending.set(window.key, promise);
  void promise.finally(() => { if (pending.get(window.key) === promise) pending.delete(window.key); });
  return promise;
}

/** Owns audio only when a valid node is actively scheduled on a running output context. */
export function syncSourceAudio(req: PcmAudioRequest | null, playing: boolean, gain: number): boolean {
  if (!enabled || !playing || !req || !sourceAudioRequestSupported(req)) { player?.stop(); return false; }
  const window = sourceAudioWindow(req);
  if (!window) { player?.stop(); return false; }
  const prepared = cache.get(window.key);
  if (!prepared) { player?.stop(); void prepareSourceAudio(req); return false; }
  // LRU: current audio should not lose its warm buffer to repeated next-source warming.
  cache.delete(window.key); cache.set(window.key, prepared);
  const nextRequest = window.sourceEnd < req.sourceEnd - 1e-6 ? { ...req, sourceTime: window.sourceEnd } : null;
  const nextWindow = nextRequest ? sourceAudioWindow(nextRequest) : null;
  const next = nextWindow ? cache.get(nextWindow.key) : undefined;
  if (nextRequest && window.sourceEnd - req.sourceTime < 3 * window.rate && !next) void prepareSourceAudio(nextRequest);
  const p = contextPlayer();
  if (!p) return false;
  if (p.context.state !== 'running') { void p.context.resume().catch(() => {}); return false; }
  return p.sync(req, prepared, next, gain);
}

/**
 * HÂM ĐẦU RA TRƯỚC MỐI NỐI (P01/E1, 25/09).
 *
 * Trước bản này ngữ cảnh đầu ra được dựng LƯỜI ở lần `syncSourceAudio` đầu có cửa sổ đã giải mã — trên project thật đó
 * là đúng MỐI NỐI đầu tiên sang một clip còn tiếng gốc (clip trước đã tách tiếng ⇒ PCM không phục vụ), và từ 2.8 còn
 * rơi vào SAU lúc thẻ vào bắt đầu chạy (luật chờ hình `pcmChoRef`) — tức giữa lúc WebKit đang khởi phát luồng 4K mới.
 * Biên nhận `chay-do-hieusuat --cut` 2.7/2.8: E1 (lần phát đầu của lượt) ≥ 135 ms ở 19/20 lượt, E2 (cùng mối nối, ngữ
 * cảnh đã chạy) 80–116 ms 20/20; H (sau 3 vòng rời/vào Cut — ngữ cảnh bị ĐÓNG rồi dựng lại) ≥ 130 ms 18/20.
 * Luật: dựng + `resume()` lúc BẤM PHÁT, TRƯỚC `play()` của thẻ hình (khung còn đứng) — `datDauRaPhat`.
 *
 * GIỮ ĐƯỜNG TIẾNG (N72) — NGUỒN IM LẶNG TRÊN CHÍNH NGỮ CẢNH NÀY (sau 2.9). Khe khung ở mối nối nằm trên đường tiếng của
 * thẻ media: thẻ cũ nhả tiếng, thẻ mới nhận, hệ thống dựng lại đường (19/09: khung xem câm 50–69 ms, có tiếng tới ~400 ms;
 * một luồng im lặng chạy song song kéo về 50–83 ms). Luồng ấy từng là một thẻ `<audio>` phát vòng WAV im lặng từ blob URL
 * — và trình phát của nó trong tiến trình GPU XIN KHÚC BLOB TỪ TRANG: bấm phát lần hai, nó xin đúng lúc luồng chính của
 * trang đang trong lời gọi ĐỒNG BỘ sang tiến trình GPU (`play()` của thẻ hình) ⇒ hai bên chờ nhau, trang treo vĩnh viễn
 * (2.9: xếp sau `play()` bằng microtask vẫn treo 1/2 lượt `tocdo:ramp:app`; hoãn 60 ms thì nhạc nền khởi động trễ). Nay
 * luồng im lặng là một `AudioBufferSourceNode` lặp buffer 0 (mẫu thật được ghi, không phải bus «im» — như thẻ cũ phát mẫu
 * 0 ở âm lượng 1; thẻ CÂM thì không giữ được đường) nối thẳng `destination`: không tài nguyên nào phải tải từ trang, không
 * lời gọi nào sang tiến trình khác khi bật/tắt nút. Một chủ cho cả ngữ cảnh lẫn nút giữ — không còn hai vòng đời.
 *
 * VÒNG ĐỜI (một cửa `datDauRaPhat`, effect của VideoPlayer gọi mỗi lần phát/dừng/câm/âm lượng đổi):
 *   · phát, xem trước nghe được, timeline có tiếng ⇒ bật nút giữ; PCM phục vụ được ⇒ hâm; cần một trong hai ⇒ dựng +
 *     `resume()` ngữ cảnh (lần đầu) — TRƯỚC `play()` của thẻ hình;
 *   · dừng / câm / âm lượng 0 ⇒ tắt nút giữ (không giữ thiết bị bằng một luồng khi chẳng có gì phát); ngữ cảnh vẫn chạy
 *     trong Cắt (P01: `resume()` chặn luồng chính 60–360 ms, không trả giá ấy mỗi lần bấm phát);
 *   · rời Cắt ⇒ tắt nút + TẠM NGỪNG ngữ cảnh (`retainSourceAudio`); tắt PCM (chỉ bài đo) ⇒ đóng, lượt phát sau dựng lại.
 */
export const GIU_TIENG_MAC_DINH = true;
let giuBat = GIU_TIENG_MAC_DINH;
let giuNode: AudioBufferSourceNode | null = null;
let giuTu = 0;
let dauRa = { phat: false, pcm: false, giu: false };

function batGiu(c: AudioContext): void {
  if (giuNode) return;
  const buffer = c.createBuffer(1, c.sampleRate, c.sampleRate); // 1 s toàn 0; `loop` ⇒ không bao giờ hết
  const node = c.createBufferSource();
  node.buffer = buffer;
  node.loop = true;
  node.connect(c.destination);
  try { node.start(); } catch (error) { node.disconnect(); lastError = String(error); return; }
  giuNode = node;
  giuTu = c.currentTime;
}
function tatGiu(): void {
  const node = giuNode;
  giuNode = null;
  if (!node) return;
  try { node.stop(); } catch { /* Đã dừng. */ }
  node.disconnect();
}
function apDauRa(): void {
  const canGiu = dauRa.phat && dauRa.giu && giuBat;
  if (!canGiu) tatGiu();
  if (!dauRa.phat || !(canGiu || (dauRa.pcm && enabled))) return;
  const p = outputPlayer();
  if (!p) return;
  if (canGiu) batGiu(p.context);
  if (p.context.state !== 'running') void p.context.resume().catch(() => {});
}

/** Máy phát báo: đang phát không; PCM có clip phục vụ được không; xem trước có tiếng nghe được không (không câm, âm
 *  lượng > 0, timeline có thứ phát ra tiếng). Gọi TRƯỚC `play()` của thẻ hình trong cùng lượt commit. */
export function datDauRaPhat(phat: boolean, opts: { pcm: boolean; nghe: boolean } = { pcm: false, nghe: false }): void {
  dauRa = { phat, pcm: phat && opts.pcm, giu: phat && opts.nghe };
  apDauRa();
}

/** Bài đo A/B (và chỉ nó) lật nút giữ giữa các lượt; áp ngay cho lượt đang phát. */
export function datGiuTieng(on: boolean): void {
  giuBat = on;
  apDauRa();
}

/** Cho bài đo: nút giữ có bật không, có THẬT đang chạy không (nút sống + ngữ cảnh running — đối chứng kích thích). */
export function docGiuTieng(): { bat: boolean; dangChay: boolean; ct: number; dai: number } {
  const c = player?.context;
  const chay = !!giuNode && c?.state === 'running';
  return { bat: giuBat, dangChay: chay, ct: chay && c ? c.currentTime - giuTu : 0, dai: giuNode?.buffer?.duration ?? 0 };
}

/** `dong`: ĐÓNG hẳn ngữ cảnh (tắt đường PCM). Không thì chỉ TẠM NGỪNG nó — xem `retainSourceAudio`. */
function releaseSourceAudio(dong: boolean): void {
  lifetime += 1;
  tatGiu();
  dauRa = { phat: false, pcm: false, giu: false };
  player?.stop();
  const context = player?.context;
  if (dong) {
    player = null;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  } else if (context && context.state !== 'closed') {
    // Cả khi đang 'suspended': một `resume()` còn treo (bấm phát rồi rời Cut ngay) xếp hàng TRƯỚC cú này ⇒ kết thúc ngừng.
    void context.suspend().catch(() => {});
  }
  cache.clear(); cacheBytes = 0; failures.clear(); pending.clear();
  const cancel = [...tasks]; tasks.clear();
  if (cancel.length) void import('@tauri-apps/api/core').then(core => {
    for (const taskId of cancel) void core.invoke('cancel_cut', { taskId }).catch(() => {});
  }).catch(() => {});
}

/** StrictMode replay retains the context; a final unmount releases buffers and owned processes.
 * The output context is SUSPENDED, not closed (P01/E1): leaving Fast Cut and coming back (workspace round-trip) used to
 * build a fresh AudioContext at the first join after remount. One context lives for the page; `suspend()` stops its
 * output device while nobody owns it, the next play start resumes it (`datDauRaPhat`). Disabling PCM still closes. */
export function retainSourceAudio(): () => void {
  owners += 1; releaseGeneration += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true; owners -= 1;
    const generation = ++releaseGeneration;
    queueMicrotask(() => { if (owners === 0 && generation === releaseGeneration) releaseSourceAudio(false); });
  };
}

export function sourceAudioDiagnostics() {
  return { enabled, state: player?.context.state ?? 'absent', giuTieng: !!giuNode, cacheBytes, windows: cache.size,
    pending: pending.size, lastError, ...(player?.diagnostics() ?? { sourceTime: null, rms: 0, restarts: 0, window: null }) };
}
