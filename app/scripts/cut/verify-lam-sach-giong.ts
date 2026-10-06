/**
 * GATE: LÀM SẠCH GIỌNG MC / PHÁT BIỂU — C10 (HM-AI-08 + HM-FC-17), 24/09/2026. Chạy: `npm run check:cut:lamsach`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI GÌ ĐƯỢC CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một dải trên lane Audio được làm sạch bằng cách tạo FILE WAV MỚI (chuỗi lọc ffmpeg dựng sẵn); tiếng gốc
 * không đổi một byte. Sáu khối:
 *   §A ARGV THUẦN — thứ tự chuỗi (sửa xung → khử ồn → đánh bóng → chuẩn âm → trần đỉnh), hai lượt dùng CHUNG
 *      một chuỗi, `afftdn` là đúng nấc «vừa» của clip, đọc số đo `ebur128`, kẹp hệ số, tên file an toàn.
 *   §B IDENTITY + CON DẤU + ĐƯỜNG XUẤT — dải không ý định / có ý định mà chưa có file ⇒ exporter, khung xem và
 *      con dấu y như cũ; có file ⇒ cả ba cùng đổi (exporter `-i` file sạch, con dấu mọc ô `sach=v1`).
 *   §C SỔ + STORE — bấm = một bước undo; file tới KHÔNG vào lịch sử nhưng làm rơi tick CONFIRM; soi lặp không
 *      chạy lại; ⌘Z giữa chừng giết ffmpeg; ⌘⇧Z lấy lại file tức thì; lỗi/huỷ/thử lại; hai dải chung nguồn.
 *   §D DỰ ÁN — lưu/mở giữ ý định, bỏ đường tạm; file cũ không có trường mở ra y nguyên.
 *   §E FILE THẬT (sidecar ffmpeg 8.1.2) — ĐỐI CHỨNG DƯƠNG 20 xung nhân tạo phải hạ ≥ 12 dB ở ≥ 18 xung;
 *      lệch mẫu nguồn↔sạch qua CHÍNH `buildAudioTracksArgs` = 0 trên nguồn MP4 có luồng tiếng bắt đầu ở
 *      0,2 s; độ to −16 ± 1 LUFS; đỉnh ≤ −1,3 dBFS; năng lượng dải xì 5–9 kHz trên chữ «s» giảm.
 *   §F GIAO DIỆN — mục menu + dấu trạng thái (jsdom, giả desktop), chuột phải trên dải mở menu.
 *
 * PHÁ CỐ Ý TRONG GATE (chạy mỗi lượt — thước phải bắt được lỗi thật):
 *   · E1b bỏ `adeclick` khỏi chuỗi ⇒ số xung bắt được phải TỤT (≤ 5/20).
 *   · E2b bỏ mắt gốc thời gian `first_pts=0` ⇒ thước tương quan phải thấy lệch ≈ 0,2 s.
 * PHÁ CỐ Ý CHẠY TAY khi dựng gate (đã hoàn nguyên): cửa xuất bỏ `duongGiongSach` ⇒ B5/B6 đỏ;
 * con dấu bỏ ô `sach=` ⇒ B7 đỏ; bộ đọc dự án giữ `duong` ⇒ D1 đỏ.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { moMoiTruong } from './dom-that';

const run = promisify(execFile);
const APP = resolve(import.meta.dirname, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

// ── Tín hiệu tổng hợp có ĐÁP ÁN (PRNG tất định) ────────────────────────────────────────────────────────────
const SR = 48000;
function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r: () => number): number {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}
interface TinHieu {
  x: Float32Array;
  vitriS: number[];
  vitriTK: number[];
}
/** «Giọng» tổng hợp: hài âm F0 dao động 120–180 Hz qua ba formant + bao âm tiết, chữ «s» (nhiễu 5–9 kHz 120 ms),
 *  phụ âm bật t/k (nhiễu 20 ms), ồn nền. Đủ để đo từng khâu có đáp án; KHÔNG thay tai Boss. */
function giongTongHop(giay: number, seed = 7): TinHieu {
  const r = prng(seed);
  const n = Math.round(giay * SR);
  const x = new Float32Array(n);
  let pha = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    const f0 = 150 + 30 * Math.sin(2 * Math.PI * 0.3 * t) + 15 * Math.sin(2 * Math.PI * 1.7 * t);
    pha += (2 * Math.PI * f0) / SR;
    let v = 0;
    for (let k = 1; k <= 20; k += 1) {
      const fk = k * f0;
      const g = Math.exp(-(((fk - 500) / 400) ** 2)) + 0.6 * Math.exp(-(((fk - 1500) / 600) ** 2)) + 0.3 * Math.exp(-(((fk - 2600) / 700) ** 2));
      v += (g * Math.sin(k * pha)) / k ** 0.3;
    }
    const bao = Math.sin(2 * Math.PI * 3.5 * t) > -0.2 ? 1 : 0.05;
    x[i] = 0.12 * v * bao + 0.004 * gauss(r);
  }
  // «s»: nhiễu trắng qua một bộ lọc thông dải thô (hiệu hai trung bình trượt) — đủ để dồn năng lượng về 5–9 kHz.
  const vitriS: number[] = [];
  for (let p = 0.6; p < giay - 0.5; p += 1.3) vitriS.push(p);
  const L = Math.round(0.12 * SR);
  for (const p of vitriS) {
    const i0 = Math.round(p * SR);
    let a = 0;
    let b = 0;
    for (let j = 0; j < L; j += 1) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (L - 1));
      const z = gauss(r);
      a = 0.35 * a + 0.65 * z; // thấp qua ~ 8 kHz
      b = 0.85 * b + 0.15 * z; // thấp qua ~ 1,3 kHz
      x[i0 + j] += 0.2 * w * (a - b);
    }
  }
  const vitriTK: number[] = [];
  for (let p = 0.35; p < giay - 0.5; p += 0.9) vitriTK.push(p);
  const LT = Math.round(0.02 * SR);
  for (const p of vitriTK) {
    const i0 = Math.round(p * SR);
    for (let j = 0; j < LT; j += 1) x[i0 + j] += 0.12 * gauss(r) * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (LT - 1)));
  }
  return { x, vitriS, vitriTK };
}
function themXung(x: Float32Array, soXung: number, seed = 11): { y: Float32Array; vitri: number[] } {
  const r = prng(seed);
  const y = Float32Array.from(x);
  const vitri: number[] = [];
  for (let k = 0; k < soXung; k += 1) vitri.push(1 + r() * (x.length / SR - 2));
  vitri.sort((a, b) => a - b);
  for (const p of vitri) {
    const i = Math.round(p * SR);
    y[i] += r() > 0.5 ? 0.7 : -0.7;
    y[i + 1] -= 0.35;
  }
  return { y, vitri };
}
function ghiWav(path: string, x: Float32Array): void {
  const n = x.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i += 1) {
    const v = Math.max(-1, Math.min(1, x[i]));
    const s = Math.round(v * 32767);
    buf.writeInt16LE(s, 44 + i * 4);
    buf.writeInt16LE(s, 46 + i * 4);
  }
  writeFileSync(path, buf);
}
/** Đọc kênh trái của một file bất kỳ ra f32 48 kHz (qua ffmpeg), tuỳ chọn một chuỗi lọc trước. */
async function docKenhTrai(path: string, af = 'anull'): Promise<Float32Array> {
  const { stdout } = await run(
    FFMPEG,
    ['-hide_banner', '-loglevel', 'error', '-i', path, '-af', `${af},pan=mono|c0=c0`, '-ar', String(SR), '-f', 'f32le', '-'],
    { encoding: 'buffer', maxBuffer: 1 << 30 },
  );
  const b = stdout as Buffer;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
async function ffmpeg(args: string[]): Promise<string> {
  const { stderr } = await run(FFMPEG, args, { maxBuffer: 1 << 26 });
  return String(stderr);
}
const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-12));

// ── Môi trường DOM (phải dựng TRƯỚC khi import React/store — cùng nếp `verify-duong-am-luong.ts`) ─────────
const { win } = moMoiTruong();
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
win.Element.prototype.scrollTo = function () {};
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

async function main(): Promise<void> {
  const LS = await import('../../src/cut/engine/lamSachGiong');
  const GS = await import('../../src/cut/core/giongSach');
  const { THAM_SO_KHU_ON, buildAudioTracksArgs, buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { planAudioTracks } = await import('../../src/cut/services/audioTracksExport');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { addInsDigestOf, attachedAddInIds } = await import('../../src/cut/core/addInCoverage');
  const { useStore } = await import('../../src/cut/store/useStore');
  const SO = await import('../../src/cut/store/lamSachGiong');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  type MusicTrack = import('../../src/cut/types').MusicTrack;
  type VideoSegment = import('../../src/cut/types').VideoSegment;

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §A · ARGV THUẦN');
  const argDo = LS.buildDoGiongArgs('/nguon/mc.mp4');
  const argGhi = LS.buildLamSachArgs({ inputPath: '/nguon/mc.mp4', outputPath: '/san/x.wav', doTo: -30 });
  const chuoiDo = argDo[argDo.indexOf('-af') + 1];
  const chuoiGhi = argGhi[argGhi.indexOf('-af') + 1];
  const mat = chuoiGhi.split(',').map((m) => m.split('=')[0]);
  const thuTu = ['aresample', 'adeclick', 'adynamicequalizer', 'highpass', 'apad', 'afftdn', 'atrim', 'asetpts', 'deesser', 'equalizer', 'acompressor', 'volume', 'alimiter'];
  const viTri = thuTu.map((ten) => mat.indexOf(ten));
  check('A1 · thứ tự: gốc thời gian → sửa xung → bật hơi → highpass → khử ồn → xì → EQ → nén → khuếch đại → trần đỉnh',
    viTri.every((v, i) => v >= 0 && (i === 0 || v > viTri[i - 1])), mat.join(' → '));
  check('A2 · `alimiter` là mắt CUỐI và bù trễ (`latency=1`) — không có nó file sạch trễ đúng `attack` ms',
    mat[mat.length - 1] === 'alimiter' && /alimiter=[^,]*latency=1/.test(chuoiGhi));
  check('A3 · hai lượt dùng CHUNG một chuỗi (đo đúng thứ sẽ ghi)',
    chuoiDo === `${LS.CHUOI_LAM_SACH.join(',')},ebur128=framelog=quiet` && chuoiGhi.startsWith(LS.CHUOI_LAM_SACH.join(',')));
  check('A4 · khử ồn = ĐÚNG nấc «vừa» của clip (một nguồn sự thật)', LS.CHUOI_LAM_SACH.includes(THAM_SO_KHU_ON.vua));
  check('A5 · mắt ĐẦU là `aresample=48000:first_pts=0` (gốc thời gian + đổi mẫu)', LS.CHUOI_LAM_SACH[0] === 'aresample=48000:first_pts=0');
  check('A6 · chỉ luồng tiếng thứ nhất, bỏ hình: `-vn -sn -dn -map 0:a:0` ở cả hai lượt',
    [argDo, argGhi].every((a) => a.join(' ').includes('-vn -sn -dn -map 0:a:0')));
  check('A7 · lượt đo: `-loglevel info` + `-f null -`; lượt ghi: `-y` + PCM 24 bit ra đúng đường',
    argDo.join(' ').includes('-loglevel info') && argDo.slice(-3).join(' ') === '-f null -' &&
      argGhi.includes('-y') && argGhi.slice(-3).join(' ') === '-c:a pcm_s24le /san/x.wav');
  const TOM_TAT = '[Parsed_ebur128_10 @ 0x1] Summary:\n\n  Integrated loudness:\n    I:         -41.6 LUFS\n    Threshold: -52.0 LUFS\n';
  check('A8 · đọc `I:` CUỐI của bản tóm tắt; câm (−70 / −inf) và chữ rác ⇒ null',
    LS.docDoToGiong(`I: -20.0 LUFS\n${TOM_TAT}`) === -41.6 && LS.docDoToGiong('    I:         -70.0 LUFS') === null &&
      LS.docDoToGiong('I: -inf LUFS') === null && LS.docDoToGiong('rác') === null);
  check('A9 · hệ số: −41,6 ⇒ +25,6 dB · −5 ⇒ −11 · kẹp +30/−20 · null ⇒ 0 (không `volume` trong argv)',
    LS.heSoGiong(-41.6) === 25.6 && LS.heSoGiong(-5) === -11 && LS.heSoGiong(-69) === 30 && LS.heSoGiong(10) === -20 &&
      LS.heSoGiong(null) === 0 && !LS.buildLamSachArgs({ inputPath: 'a', outputPath: 'b', doTo: null }).join(' ').includes('volume='));
  check('A10 · tên file chỉ chữ-số-gạch, mang phiên bản', LS.tenFileGiongSach('music-1 /../x') === 'music-1x.sach-v1.wav');
  check('A11 · bù trễ `afftdn` = sr/40 = 1200 mẫu: đệm đuôi TRƯỚC, cắt đầu SAU, đúng cùng một số',
    LS.CHUOI_LAM_SACH.includes('apad=pad_len=1200') && LS.CHUOI_LAM_SACH.includes('atrim=start_sample=1200') &&
      LS.CHUOI_LAM_SACH.indexOf('apad=pad_len=1200') === LS.CHUOI_LAM_SACH.indexOf(THAM_SO_KHU_ON.vua) - 1 &&
      LS.CHUOI_LAM_SACH.indexOf('atrim=start_sample=1200') === LS.CHUOI_LAM_SACH.indexOf(THAM_SO_KHU_ON.vua) + 1);

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §B · IDENTITY + CON DẤU + ĐƯỜNG XUẤT');
  const GOC: MusicTrack = {
    id: 'mc', title: 'MC · AUDIO', audioUrl: 'asset://tieng/mc.m4a', sourcePath: '/nguon/mc.mp4',
    startTime: 2, duration: 30, sourceOffsetSec: 5, sourceDurationSec: 600, volume: 0.9, isMuted: false,
  };
  const Y_DINH: MusicTrack = { ...GOC, giongSach: { phienBan: GS.PHIEN_BAN_LAM_SACH } };
  const CO_FILE: MusicTrack = { ...GOC, giongSach: { phienBan: GS.PHIEN_BAN_LAM_SACH, duong: '/san/mc.sach-v1.wav', url: 'asset://san/mc.sach-v1.wav' } };
  const CLIP = { id: 'c1', tag: 'c1', rawFileName: 'c1.mp4', timelineStart: 0, startTime: 0, endTime: 40, isRetained: true, musicIds: ['mc'] } as VideoSegment;
  const dauNhac = (m: MusicTrack) => addInsDigestOf(CLIP, attachedAddInIds([CLIP]), [], [m]).music;
  const duongXuat = (m: MusicTrack) =>
    resolveClipAddIns(CLIP, { overlays: [], musicTracks: [m], attachedMusicIds: new Set([m.id]) }).addIns?.music?.[0]?.path;

  check('B1 · không ý định ⇒ exporter `-i` đường gốc (clip lẻ + xuất lane Audio)',
    duongXuat(GOC) === '/nguon/mc.mp4' && planAudioTracks([GOC]).tracks[0].path === '/nguon/mc.mp4');
  check('B2 · không ý định ⇒ khung xem phát `audioUrl` gốc', GS.urlGiongSach(GOC) === null);
  const soO = (m: MusicTrack) => (JSON.parse(`[${dauNhac(m)}]`)[0] as unknown[]).length;
  check('B3 · không ý định ⇒ con dấu nhạc 8 ô như trước (không clip nào stale oan)', soO(GOC) === 8, `${soO(GOC)} ô`);
  check('B4 · CÓ ý định mà CHƯA có file ⇒ xuất, xem, con dấu y như dải gốc (không bao giờ một bên sạch một bên gốc)',
    duongXuat(Y_DINH) === '/nguon/mc.mp4' && GS.urlGiongSach(Y_DINH) === null && dauNhac(Y_DINH) === dauNhac(GOC));
  check('B5 · CÓ file ⇒ clip lẻ trộn từ file sạch', duongXuat(CO_FILE) === '/san/mc.sach-v1.wav', String(duongXuat(CO_FILE)));
  {
    const plan = planAudioTracks([CO_FILE]);
    const argv = buildAudioTracksArgs(plan.tracks, plan.duration, '/ra/a.wav');
    check('B6 · CÓ file ⇒ xuất riêng lane Audio `-i` file sạch, không `-i` nguồn video; offset/tốc độ nguyên',
      argv.includes('/san/mc.sach-v1.wav') && !argv.includes('/nguon/mc.mp4') && plan.tracks[0].sourceOffsetSec === 5);
  }
  check('B7 · CÓ file ⇒ con dấu đổi, mang ô `sach=v1` (clip đã xuất tự stale)',
    dauNhac(CO_FILE) !== dauNhac(GOC) && dauNhac(CO_FILE).includes('"sach=v1"'));
  check('B8 · CÓ file ⇒ khung xem phát file sạch', GS.urlGiongSach(CO_FILE) === 'asset://san/mc.sach-v1.wav');
  check('B9 · con dấu KHÔNG mang đường tạm (mở lại dự án làm lại file ở sân khác ⇒ không stale oan)',
    dauNhac(CO_FILE) === dauNhac({ ...CO_FILE, giongSach: { ...CO_FILE.giongSach!, duong: '/san-khac/y.wav' } }));

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §C · SỔ + STORE');
  const st = () => useStore.getState();
  const dai = (id = 'mc') => st().musicTracks.find((m) => m.id === id)!;
  const datCanh = (ds: MusicTrack[]) => {
    SO.quenHetLamSach();
    useStore.setState({ musicTracks: ds, segments: [], overlays: [], undoStack: [], redoStack: [] } as never);
  };
  const huyDaGoi: string[] = [];
  SO.setHuyLamSach((id) => huyDaGoi.push(id));
  let soLuot = 0;
  const hua: Array<{ yc: { taskId: string; musicId: string; inputPath: string }; xong: (f: { duong: string; url: string }) => void; hong: (e: Error) => void }> = [];
  const chayGia = (yc: { taskId: string; musicId: string; inputPath: string }) => {
    soLuot += 1;
    return new Promise<{ duong: string; url: string }>((xong, hong) => hua.push({ yc, xong, hong }));
  };
  const soi = () => SO.capNhatLamSach(st().musicTracks, chayGia, st().datFileGiongSach);

  datCanh([GOC]);
  st().updateMusicTrack('mc', { giongSach: { phienBan: GS.PHIEN_BAN_LAM_SACH } });
  check('C1 · bấm «Làm sạch giọng» = MỘT bước undo, ghi ý định ngay (không chờ ffmpeg)',
    st().undoStack.length === 1 && dai().giongSach?.phienBan === 1 && !dai().giongSach?.duong);
  const p1 = soi();
  check('C2 · phép soi bắt đầu ĐÚNG một lượt, sổ ở pha `dang`', soLuot === 1 && SO.useLamSachGiong.getState().muc.mc?.pha === 'dang');
  void soi();
  check('C3 · soi lại khi đang chạy ⇒ không chạy lượt thứ hai', soLuot === 1);
  useStore.setState({ cutConfirmed: true, cutCompletedAt: null, segments: [CLIP] } as never);
  hua[0].xong({ duong: '/san/mc.sach-v1.wav', url: 'asset://san/mc.sach-v1.wav' });
  await p1;
  check('C4 · file tới ⇒ gắn `duong`/`url`, KHÔNG thêm bước undo, sổ gỡ mục',
    dai().giongSach?.duong === '/san/mc.sach-v1.wav' && dai().giongSach?.url === 'asset://san/mc.sach-v1.wav' &&
      st().undoStack.length === 1 && !SO.useLamSachGiong.getState().muc.mc);
  check('C5 · file tới ĐỔI file ra ⇒ tick CONFIRM rơi (cùng cửa `confirmationInvalidation`)', st().cutConfirmed === false);
  await soi();
  check('C6 · soi lại khi đã có file ⇒ không chạy gì', soLuot === 1);

  st().undo();
  check('C7 · ⌘Z gỡ ý định ⇒ dải về gốc', !dai().giongSach);
  st().redo();
  check('C8 · ⌘⇧Z trả ý định KÈM file (bản chụp sau cú bấm chưa có file ⇒ soi gắn lại)',
    dai().giongSach?.phienBan === 1);
  await soi();
  check('C9 · …và gắn lại file từ sổ phiên TỨC THÌ, không chạy ffmpeg lần nữa',
    soLuot === 1 && dai().giongSach?.duong === '/san/mc.sach-v1.wav');

  // ⌘Z GIỮA CHỪNG: ffmpeg đang chạy thì phải bị giết.
  datCanh([GOC]);
  st().updateMusicTrack('mc', { giongSach: { phienBan: 1 } });
  const p2 = soi();
  const taskDangChay = SO.useLamSachGiong.getState().muc.mc?.taskId;
  st().undo();
  await soi();
  check('C10 · ⌘Z khi đang làm ⇒ soi GIẾT đúng lượt ấy (không để tiến trình rò), sổ gỡ mục',
    !!taskDangChay && huyDaGoi.includes(taskDangChay) && !SO.useLamSachGiong.getState().muc.mc);
  hua[hua.length - 1].xong({ duong: '/san/mc2.wav', url: 'asset://san/mc2.wav' });
  await p2;
  check('C11 · lượt về muộn sau khi bị huỷ ⇒ KHÔNG gắn vào dải (dải không ý định)', !dai().giongSach);

  // Lỗi, rồi thử lại.
  datCanh([GOC]);
  st().updateMusicTrack('mc', { giongSach: { phienBan: 1 } });
  const p3 = soi();
  hua[hua.length - 1].hong(new Error('ffmpeg exited with status 1'));
  await p3;
  const mucLoi = SO.useLamSachGiong.getState().muc.mc;
  check('C12 · ffmpeg hỏng ⇒ pha `loi` mang câu lỗi; dải vẫn phát/xuất gốc',
    mucLoi?.pha === 'loi' && /status 1/.test(mucLoi.loi ?? '') && GS.duongGiongSach(dai()) === null);
  const truocThuLai = soLuot;
  await soi();
  check('C13 · còn mục lỗi ⇒ soi KHÔNG tự chạy lại (không vòng lặp hỏng vô tận)', soLuot === truocThuLai);
  SO.thuLaiLamSach('mc');
  const p4 = soi();
  check('C14 · «Làm sạch lại» ⇒ gỡ mục + chạy lại đúng một lượt', soLuot === truocThuLai + 1);
  hua[hua.length - 1].hong(new Error('Cancelled'));
  await p4;
  check('C15 · «Cancelled» không phải lỗi ⇒ không để dấu đỏ', !SO.useLamSachGiong.getState().muc.mc);

  // Hai dải cắt từ CÙNG một băng MC.
  datCanh([GOC, { ...GOC, id: 'mc-b', startTime: 40 }]);
  st().updateMusicTrack('mc', { giongSach: { phienBan: 1 } });
  const p5 = soi();
  hua[hua.length - 1].xong({ duong: '/san/chung.wav', url: 'asset://san/chung.wav' });
  await p5;
  const truocB = soLuot;
  st().updateMusicTrack('mc-b', { giongSach: { phienBan: 1 } });
  await soi();
  check('C16 · dải thứ hai CÙNG nguồn ⇒ dùng lại file đã làm, không chạy ffmpeg', soLuot === truocB && dai('mc-b').giongSach?.duong === '/san/chung.wav');
  st().clearAll();
  check('C17 · `clearAll` (sân tiếng bị dọn) ⇒ sổ quên mọi file đã làm', Object.keys(SO.useLamSachGiong.getState().daLam).length === 0);
  SO.setHuyLamSach(null);

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §D · DỰ ÁN');
  {
    datCanh([CO_FILE, GOC.id === 'mc' ? { ...GOC, id: 'nhac' } : GOC]);
    const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(st() as never)));
    const m1 = doc.musicTracks.find((m) => m.id === 'mc');
    const m2 = doc.musicTracks.find((m) => m.id === 'nhac');
    check('D1 · lưu → mở: GIỮ ý định, BỎ đường tạm (`duong`/`url` của phiên trước)',
      JSON.stringify(m1?.giongSach) === JSON.stringify({ phienBan: 1 }), JSON.stringify(m1?.giongSach));
    check('D2 · dải không ý định ⇒ mở ra không mọc trường', m2 !== undefined && !('giongSach' in m2));
    const raw = JSON.parse(JSON.stringify(buildProjectDocument(st() as never)));
    raw.musicTracks[0].giongSach = { phienBan: 'x' };
    raw.musicTracks[1].giongSach = { phienBan: 0 };
    const hong = parseProjectDocument(JSON.stringify(raw));
    check('D3 · file sửa tay (phiên bản rác/0) ⇒ bỏ trường, dự án vẫn mở', hong.musicTracks.every((m) => !m.giongSach));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §E · FILE THẬT (sidecar ffmpeg)');
  const tmp = mkdtempSync(join(tmpdir(), 'lamsach-'));
  try {
    const GIAY = 20;
    const { x, vitriS } = giongTongHop(GIAY);
    const { y, vitri } = themXung(x, 20);
    const sach = join(tmp, 'sach.wav');
    const xung = join(tmp, 'xung.wav');
    ghiWav(sach, x);
    ghiWav(xung, y);

    // Số đo tốc độ: hai lượt THẬT trên bản không xung.
    const t0 = Date.now();
    const doToThat = LS.docDoToGiong(await ffmpeg(LS.buildDoGiongArgs(sach)));
    const raSach = join(tmp, 'ra-sach.wav');
    await ffmpeg(LS.buildLamSachArgs({ inputPath: sach, outputPath: raSach, doTo: doToThat }));
    const giayChay = (Date.now() - t0) / 1000;
    /* Thước xung: KHÔNG khuếch đại (`doTo: null`) cho cả hai bản ⇒ hiệu hai file ra chỉ còn phần xung, và trần
       đỉnh không được «cắt hộ» xung (có khuếch đại thì `alimiter` tự đè xung 0,7 xuống — thước sẽ khen oan một
       chuỗi KHÔNG có `adeclick`; đo ra ở lượt dựng gate: 20/20 khi bỏ `adeclick`). */
    const doTo = null;
    const raSach0 = join(tmp, 'ra-sach0.wav');
    await ffmpeg(LS.buildLamSachArgs({ inputPath: sach, outputPath: raSach0, doTo }));
    const raXung = join(tmp, 'ra-xung.wav');
    await ffmpeg(LS.buildLamSachArgs({ inputPath: xung, outputPath: raXung, doTo }));
    const heSo = 1;
    const demXung = async (argvDoi: (a: string[]) => string[]) => {
      const a1 = join(tmp, `d1-${Math.random()}.wav`);
      const a2 = join(tmp, `d2-${Math.random()}.wav`);
      await ffmpeg(argvDoi(LS.buildLamSachArgs({ inputPath: sach, outputPath: a1, doTo })));
      await ffmpeg(argvDoi(LS.buildLamSachArgs({ inputPath: xung, outputPath: a2, doTo })));
      return [await docKenhTrai(a1), await docKenhTrai(a2)] as const;
    };
    const dem = (o1: Float32Array, o2: Float32Array) => {
      let bat = 0;
      const muc: number[] = [];
      for (const p of vitri) {
        const i = Math.round(p * SR);
        let dinh = 0;
        for (let j = i - 96; j < i + 96; j += 1) dinh = Math.max(dinh, Math.abs(o2[j] - o1[j]));
        const d = db(dinh / (0.7 * heSo));
        muc.push(d);
        if (d <= -12) bat += 1;
      }
      return { bat, trungVi: muc.sort((a, b) => a - b)[muc.length >> 1] };
    };
    const [o1, o2] = [await docKenhTrai(raSach0), await docKenhTrai(raXung)];
    const kq = dem(o1, o2);
    check('E1 · ĐỐI CHỨNG DƯƠNG: 20 xung nhân tạo ⇒ ≥ 18 xung hạ ≥ 12 dB', kq.bat >= 18, `${kq.bat}/20, trung vị ${kq.trungVi.toFixed(1)} dB`);
    const boDeclick = (a: string[]) => a.map((s) => s.replace(',adeclick,', ','));
    check('E1a · (thước phá) chuỗi phá THẬT SỰ không còn `adeclick`',
      !boDeclick(LS.buildLamSachArgs({ inputPath: 'a', outputPath: 'b', doTo: null })).join(' ').includes('adeclick'));
    const [q1, q2] = await demXung(boDeclick);
    const kqPha = dem(q1, q2);
    check('E1b · PHÁ CỐ Ý: bỏ `adeclick` ⇒ thước thấy xung còn nguyên (≤ 5/20)', kqPha.bat <= 5, `${kqPha.bat}/20`);

    // E2 — gốc thời gian qua CHÍNH đường xuất lane Audio.
    const mp4 = join(tmp, 'lech.mp4');
    await ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=160x120:r=25:d=12',
      '-itsoffset', '0.226', '-i', sach, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'ultrafast',
      '-c:a', 'aac', '-b:a', '192k', '-t', '12', mp4]);
    const lamThat = async (outPath: string, doiChuoi?: (s: string) => string) => {
      const doA = LS.buildDoGiongArgs(mp4).map((s) => (doiChuoi ? doiChuoi(s) : s));
      const d = LS.docDoToGiong(await ffmpeg(doA));
      await ffmpeg(LS.buildLamSachArgs({ inputPath: mp4, outputPath: outPath, doTo: d }).map((s) => (doiChuoi ? doiChuoi(s) : s)));
    };
    const wavSach = join(tmp, 'lech-sach.wav');
    await lamThat(wavSach);
    const xuatLat = async (path: string) => {
      const ra = join(tmp, `lat-${Math.random()}.wav`);
      const plan = planAudioTracks([{ ...GOC, sourcePath: path, startTime: 0, duration: 6, sourceOffsetSec: 3, sourceDurationSec: 0 }]);
      await ffmpeg(buildAudioTracksArgs(plan.tracks, plan.duration, ra).map((s) => (s === '-n' ? '-y' : s)));
      return docKenhTrai(ra);
    };
    const lechMau = (a: Float32Array, b: Float32Array) => {
      // Tương quan chéo trên đường bao |x| (trơn 1 ms) — không nhạy với EQ/khuếch đại, nhạy với dời thời gian.
      const bao = (v: Float32Array) => {
        const r = new Float32Array(v.length);
        let s = 0;
        for (let i = 0; i < v.length; i += 1) {
          s += Math.abs(v[i]) - (i >= 48 ? Math.abs(v[i - 48]) : 0);
          r[i] = s;
        }
        return r;
      };
      const A = bao(a);
      const B = bao(b);
      let tot = 0;
      let lech = 0;
      for (let k = -14000; k <= 14000; k += 8) {
        let sum = 0;
        for (let i = 15000; i < A.length - 15000; i += 16) sum += A[i] * B[i + k];
        if (sum > tot) { tot = sum; lech = k; }
      }
      // Tinh chỉnh ±8 mẫu quanh đỉnh thô.
      let lechMin = lech;
      for (let k = lech - 8; k <= lech + 8; k += 1) {
        let sum = 0;
        for (let i = 15000; i < A.length - 15000; i += 4) sum += A[i] * B[i + k];
        if (sum > tot) { tot = sum; lechMin = k; }
      }
      return lechMin;
    };
    const latGoc = await xuatLat(mp4);
    const latSach = await xuatLat(wavSach);
    const l = lechMau(latGoc, latSach);
    check('E2 · lát 3–9 s xuất qua `buildAudioTracksArgs`: file sạch TRÙNG thời điểm nguồn MP4 (tiếng bắt đầu 0,2 s) — lệch ≤ 1 mẫu',
      Math.abs(l) <= 1, `${l} mẫu`);
    const wavPha = join(tmp, 'lech-pha.wav');
    await lamThat(wavPha, (s) => s.replace('aresample=48000:first_pts=0', 'aresample=48000'));
    const lPha = lechMau(latGoc, await xuatLat(wavPha));
    check('E2b · PHÁ CỐ Ý: bỏ `first_pts=0` ⇒ thước thấy lệch ≈ 0,2 s (lệch môi thật)', Math.abs(lPha) > 0.15 * SR, `${lPha} mẫu = ${(lPha / SR).toFixed(3)} s`);
    const wavTre = join(tmp, 'lech-tre.wav');
    await lamThat(wavTre, (s) => s.replace(',atrim=start_sample=1200,asetpts=PTS-STARTPTS', ''));
    const lTre = lechMau(latGoc, await xuatLat(wavTre));
    check('E2c · PHÁ CỐ Ý: bỏ bù trễ `afftdn` ⇒ thước thấy file sạch muộn ≈ 1200 mẫu (25 ms)', Math.abs(lTre - 1200) <= 8, `${lTre} mẫu`);

    /* E2d — TAY-A22 (24/09): nấc «Khử ồn» của CHUỖI TIẾNG GỐC clip (qua CHÍNH `buildCutArgs`) cũng bù trễ `afftdn`.
       Đối chứng = cùng lát, cùng nguồn, KHÔNG khử ồn. Trước bản sửa: +1200 mẫu (25 ms, đo sidecar). */
    const latClip = async (addIns: Record<string, unknown>) => {
      const ra = join(tmp, `clip-${Math.random()}.mp4`);
      await ffmpeg(buildCutArgs({ inputPath: mp4, outputPath: ra, start: 1, end: 7, mode: 'precise',
        settings: { encoder: 'h264', quality: 28, overwrite: true } as never, probe: null, addIns } as never).map((s) => (s === '-n' ? '-y' : s)));
      return docKenhTrai(ra);
    };
    const clipGoc = await latClip({});
    const clipKhu = await latClip({ khuOn: 'vua' });
    const lClip = lechMau(clipGoc, clipKhu);
    check('E2d · clip bật «Khử ồn» (chuỗi tiếng GỐC, `buildCutArgs`) TRÙNG thời điểm clip không khử ồn — lệch ≤ 1 mẫu, cùng độ dài',
      Math.abs(lClip) <= 1 && clipGoc.length === clipKhu.length, `${lClip} mẫu · ${clipGoc.length} vs ${clipKhu.length} mẫu`);

    // E3 — độ to + đỉnh + độ dài.
    const tomTat = await ffmpeg(['-hide_banner', '-nostdin', '-loglevel', 'info', '-i', wavSach, '-af', 'ebur128=framelog=quiet,astats=metadata=0:reset=0', '-f', 'null', '-']);
    const lufs = LS.docDoToGiong(tomTat);
    const dinh = [...tomTat.matchAll(/Peak level dB:\s*(-?[\d.]+|-inf)/g)].map((m) => Number(m[1]));
    const dinhMax = Math.max(...dinh.filter(Number.isFinite));
    check('E3 · độ to tích hợp −16 ± 1 LUFS', lufs !== null && Math.abs(lufs - LS.DICH_LUFS_GIONG) <= 1, `${lufs} LUFS`);
    check('E4 · đỉnh mẫu ≤ −1,3 dBFS (trần −1,5)', dinhMax <= -1.3, `${dinhMax} dBFS`);
    const soMau = (await docKenhTrai(wavSach)).length;
    check('E5 · file sạch phủ TRỌN luồng tiếng kể cả khoảng đệm đầu (0,226 s + 12 s ± 25 ms)',
      Math.abs(soMau / SR - 12) <= 0.03, `${(soMau / SR).toFixed(3)} s`);

    // E6 — xì: năng lượng 5–9 kHz trong các cửa chữ «s», so với dải lời 300–3000 Hz ngoài chữ «s».
    const tiLeXi = async (path: string) => {
      const cao = await docKenhTrai(path, 'highpass=f=5000:poles=2,lowpass=f=9000:poles=2');
      const loi = await docKenhTrai(path, 'highpass=f=300:poles=2,lowpass=f=3000:poles=2');
      let eS = 0;
      for (const p of vitriS) for (let j = Math.round(p * SR); j < Math.round((p + 0.12) * SR); j += 1) eS += cao[j] ** 2;
      let eL = 0;
      for (let j = 0; j < loi.length; j += 1) eL += loi[j] ** 2;
      return 10 * Math.log10(eS / eL);
    };
    const xiTruoc = await tiLeXi(sach);
    const xiSau = await tiLeXi(raSach);
    check('E6 · chữ «s» dịu đi: tỉ lệ năng lượng 5–9 kHz (trên «s») / 300–3000 Hz giảm', xiSau < xiTruoc, `${(xiSau - xiTruoc).toFixed(1)} dB`);
    console.log(`  · (số đo) hai lượt trên ${GIAY} s tiếng: ${giayChay.toFixed(2)} s ⇒ ${(giayChay / GIAY * 60).toFixed(1)} s cho mỗi phút tiếng`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §F · GIAO DIỆN (jsdom)');
  {
    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { MucMenuGiongSach, DauGiongSach } = await import('../../src/cut/components/Timeline/GiongSachKhoi');
    const doi = () => new Promise((r) => setTimeout(r, 20));
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const ve = async (m: MusicTrack) => {
      root.render(React.createElement('div', null, React.createElement(MucMenuGiongSach, { music: m, dong: () => {} }), React.createElement(DauGiongSach, { music: m })));
      await doi();
    };
    datCanh([GOC]);
    await ve(dai());
    check('F1 · bản web (không Tauri) ⇒ KHÔNG có mục «Làm sạch giọng» (không nút giả)', !host.querySelector('[data-giong-sach-menu]'));
    (win as any).__TAURI_INTERNALS__ = {};
    await ve(dai());
    const nut = host.querySelector('[data-giong-sach-menu="lam"]') as HTMLButtonElement | null;
    check('F2 · desktop + dải có file ⇒ có mục «Làm sạch giọng (tạo file WAV mới)»', !!nut && /WAV/.test(nut.textContent ?? ''));
    nut?.click();
    await doi();
    check('F3 · bấm ⇒ ghi ý định, một bước undo', dai().giongSach?.phienBan === 1 && st().undoStack.length === 1);
    SO.useLamSachGiong.setState({ muc: { mc: { pha: 'dang', taskId: 't' } } });
    await ve(dai());
    const dauDang = host.querySelector('[data-giong-sach="dang"]');
    const mucDung = host.querySelector('[data-giong-sach-menu="dung"]');
    check('F4 · đang làm ⇒ dấu «Đang làm sạch giọng…» + mục menu «Dừng»', !!dauDang && !!mucDung);
    (dauDang as HTMLButtonElement).click();
    await doi();
    check('F5 · bấm dấu đang làm ⇒ gỡ ý định (phép soi sẽ giết ffmpeg)', !dai().giongSach);
    SO.useLamSachGiong.setState({ muc: {} });
    useStore.setState({ musicTracks: [CO_FILE] } as never);
    await ve(dai());
    check('F6 · có file ⇒ dấu ✦ tĩnh + mục «Dùng lại giọng gốc»',
      !!host.querySelector('[data-giong-sach="xong"]') && !!host.querySelector('[data-giong-sach-menu="bo"]'));
    root.unmount();
    delete (win as any).__TAURI_INTERNALS__;

    // Chuột phải trên khối audio của `<Timeline>` thật mở menu `•••` tại con trỏ.
    const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
    const host2 = win.document.createElement('div');
    win.document.body.appendChild(host2);
    const root2 = createRoot(host2);
    datCanh([GOC]);
    root2.render(React.createElement(Timeline));
    await doi();
    const khoi = host2.querySelector('[data-music-id="mc"]');
    khoi?.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 200 }));
    await doi();
    const menu = win.document.querySelector('[role="dialog"]');
    check('F7 · chuột phải trên dải ⇒ mở menu của dải (có mục Tắt tiếng / Xoá)',
      !!khoi && !!menu && /Mute this track|Tắt tiếng/.test(menu.textContent ?? ''), menu ? '' : 'không thấy menu');
    root2.unmount();
  }

  console.log(`\n${failed === 0 ? '✅' : '❌'} check:cut:lamsach — ${passed} đạt, ${failed} trượt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
