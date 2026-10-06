/**
 * GATE RENDER THẬT (P0 gia cố 27/08) — đường render Fast Cut ĐÓNG GÓI chạy ra FILE, và file được
 * KIỂM bằng máy: ffprobe + giải mã khung + phân tích phổ âm, không một phép nào «tin vào exit 0».
 *
 * VÌ SAO GATE NÀY TỒN TẠI. Trước 27/08 chưa có đường nào render THẬT qua bộ ba
 * store → buildExportPlan → argv → ffmpeg SIDECAR rồi soi file ra:
 *   · verify-cut.ts cắt thật nhưng bằng request DỰNG TAY, không đi qua store/plan;
 *   · verify-caption-scale/multi-source đi qua store + plan thật nhưng DỪNG Ở ARGV;
 *   · các phép «file mở được, overlay đúng chỗ, tiếng đúng nguồn» chưa ai đo trên file thật.
 * Tiền lệ đã trả giá đủ cho lỗ này: drawtext chết trên chính binary studio, `-n` exit-zero,
 * `-to` cụt đuôi theo start_time — toàn những bệnh CHỈ hiện trên file ra của binary thật.
 *
 * ĐƯỜNG ĐI — thật nhất mức tự động hoá được, mỗi khúc là chính mã production:
 *   1. BỘ NGUỒN THẬT: 4 video sinh bằng CHÍNH ffmpeg sidecar đóng gói (1080p30 · 720p60 ·
 *      dọc 1080×1920 · 1080p30 ngắn), mỗi nguồn một tần số tone riêng để «đúng nguồn, đúng thứ
 *      tự» đo được bằng phổ; nguồn A mang HAI tone (440 rồi 660) để thứ tự mảnh TRONG file gộp
 *      cũng đo được. Nền mỗi nguồn một màu phẳng, overlay màu chói — pixel tự khai nó là ai.
 *   2. PROJECT ĐẠI DIỆN qua store THẬT (jsdom, tiền lệ dom-that): nhập lô 4 nguồn, split,
 *      trim, magnet dồn khe, reorder, tắt KEEP một clip, merge 2 clip cùng nguồn, caption
 *      NHIỀU DÒNG vắt qua ranh HAI NGUỒN khác phân giải, caption vắt qua mối nối nhóm gộp,
 *      overlay ảnh, lưu file dự án → parse lại → mở lại → argv phải BẰNG TỪNG BYTE.
 *   3. ARGV NHƯ PRODUCTION: planBulkExport → rasterisePlanCaptions (máy nung tiêm — cùng khe
 *      Mũi M2 của verify-caption-scale — nhưng vẽ PNG THẬT đúng số học khối chữ của
 *      renderCaptionPng) → toCutTasks → ánh xạ task→argv CHÉP NGUYÊN VĂN từ engine/native.ts
 *      (cutRequest + runMergedTask; đổi bên ấy thì PHẢI đổi ở đây — hai bản kể hai chuyện là
 *      gate nói dối) → chạy ffmpeg SIDECAR ra file.
 *   4. KIỂM FILE RA: tồn tại/mở được · duration đúng (±1 khung mỗi mối) · resolution + fps đúng
 *      nguồn · tone đúng nguồn và đúng THỨ TỰ mảnh trong file gộp · clip bỏ tick không ra file ·
 *      overlay hiện đúng cửa sổ thời gian, liền mạch qua ranh nguồn lẫn mối gộp · bề cao khối
 *      chữ đúng tỉ lệ trên HAI phân giải (720 vs 1920) · ảnh overlay đúng cỡ 18% · KHÔNG khung
 *      đen quanh mối gộp · thư mục ra không rác, sân staging dọn sạch.
 *   5. HUỶ GIỮA CHỪNG: kill sidecar đang ghi (mô phỏng cancel_cut) → file dở là RÁC THẬT
 *      (thiếu moov, ffprobe từ chối) — chứng minh cú dọn của Rust là load-bearing; phần dọn
 *      chính nó nằm ở cargo test `a_cancelled_cut_leaves_no_file_behind` (src-tauri/src/cut.rs).
 *
 * This gate does NOT replace human eyes: real text glyphs drawn by the webview (canvas), and pressing
 * RENDER in the packaged app, are user-only checks (`docs/USER-CAN-KIEM-TRA-BANG-TAY.md`).
 *
 * Chạy: npm run check:cut:render-that   (tự nằm trong check:tatca; cần sidecar ffmpeg/ffprobe)
 */

/* window.__TAURI_INTERNALS__ phải có TRƯỚC khi nạp engine — `isDesktop` tính lúc import; thiếu
   nó resolveClipAddIns từ chối caption («browser build cannot write…») và cả lô không có gì để
   nung. Cùng khuôn verify-caption-scale. */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import type { ExportSourceEntry } from '../../src/cut/services/mediaExportService';
import type { RasterisedCaptions } from '../../src/cut/services/textRender';
import type { CutTask, TextAddIn } from '../../src/cut/engine';
import type { HwEncoder } from '../../src/cut/engine/ffmpegArgs';
import type { ProbeResult } from '../../src/cut/core/types';
import type { OverlayItem, VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);

// cwd là app/ khi chạy qua npm — cùng quy ước fixturePath của verify-cut.ts.
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

const work = mkdtempSync(join(tmpdir(), 'render-that-'));
const outDir = join(work, 'clips');
const stageDir = join(work, 'staging'); // gương của stage_merge_dir (Rust) cho task gộp
mkdirSync(outDir);
mkdirSync(stageDir);

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
};

async function ffmpeg(args: string[]) {
  return run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
}
async function ffprobeText(args: string[]): Promise<string> {
  const { stdout } = await run(FFPROBE, args, { maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

/** Khung hình tại giây `t` của file, RGB thô — byte thật của file, không thư viện ảnh nào ở giữa. */
async function frameRgb(file: string, t: number): Promise<Buffer> {
  const { stdout } = await promisify(execFile)(
    FFMPEG,
    ['-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  return stdout as unknown as Buffer;
}
const px = (buf: Buffer, w: number, x: number, y: number): [number, number, number] => {
  const i = (y * w + x) * 3;
  return [buf[i] ?? 0, buf[i + 1] ?? 0, buf[i + 2] ?? 0];
};
/** Sáng trung bình của cả khung (lưới thưa) — thước «không khung đen» ở mối nối. */
function meanLuma(buf: Buffer, w: number, h: number): number {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < h; y += 16) {
    for (let x = 0; x < w; x += 16) {
      const [r, g, b] = px(buf, w, x, y);
      sum += (r + g + b) / 3;
      n += 1;
    }
  }
  return n ? sum / n : 0;
}
/** Dải dọc dài nhất thoả `pred` trên cột `x` — thước bề cao khối chữ/logo trong file ra. */
function vRun(buf: Buffer, w: number, h: number, x: number, pred: (p: [number, number, number]) => boolean): number {
  let best = 0;
  let cur = 0;
  for (let y = 0; y < h; y += 1) {
    if (pred(px(buf, w, x, y))) {
      cur += 1;
      if (cur > best) best = cur;
    } else cur = 0;
  }
  return best;
}
const laXanh = (p: [number, number, number]) => p[1] > 180 && p[0] < 90 && p[2] < 90; // caption
const laHong = (p: [number, number, number]) => p[0] > 180 && p[2] > 180 && p[1] < 90; // logo

/**
 * Tần số trội của một khúc tiếng — Goertzel trên PCM thô do sidecar giải mã, so giữa các ứng
 * viên. Trả về ứng viên mạnh nhất, kèm tỉ lệ trội để phép thử từ chối một phổ mập mờ.
 */
const TONES = [440, 660, 880, 1046, 1318];
async function dominantTone(file: string, t0: number, dur: number): Promise<{ hz: number; ratio: number }> {
  const { stdout } = await promisify(execFile)(
    FFMPEG,
    ['-hide_banner', '-loglevel', 'error', '-ss', t0.toFixed(3), '-t', dur.toFixed(3), '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  const raw = stdout as unknown as Buffer;
  const n = Math.floor(raw.length / 4);
  const goertzel = (freq: number): number => {
    const k = (2 * Math.PI * freq) / 8000;
    const coeff = 2 * Math.cos(k);
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < n; i += 1) {
      s0 = raw.readFloatLE(i * 4) + coeff * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    return s1 * s1 + s2 * s2 - coeff * s1 * s2;
  };
  const powers = TONES.map((hz) => ({ hz, p: goertzel(hz) }));
  powers.sort((a, b) => b.p - a.p);
  const ratio = powers[1].p > 0 ? powers[0].p / powers[1].p : Number.POSITIVE_INFINITY;
  return { hz: powers[0].hz, ratio };
}

/** PNG đặc màu `rgba` cỡ w×h — viết qua rawvideo để không cần thư viện ảnh nào trong gate. */
async function solidPng(path: string, w: number, h: number, rgba: [number, number, number, number]) {
  const buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i += 1) buf.set(rgba, i * 4);
  const rawPath = `${path}.raw`;
  writeFileSync(rawPath, buf);
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', rawPath, '-frames:v', '1', path]);
  rmSync(rawPath);
}

async function main() {
  console.log('\n═══ RENDER THẬT: store → plan → argv production → ffmpeg SIDECAR → kiểm file ra\n');
  console.log(`  thư mục tạm: ${work}`);

  // Đường precise cần chip HOẶC libx264 (sidecar LGPL cũ không có libx264, bản GPL v3 từ 31/08
  // có). Không có cả hai thì nói rõ rồi lui,
  // cùng phép lịch sự của check:cut:args:sidecar (thiếu tiền đề vật lý ≠ gate đỏ).
  const { stdout: encoderList } = await run(FFMPEG, ['-hide_banner', '-encoders'], { maxBuffer: 16 * 1024 * 1024 });
  if (!encoderList.includes('h264_videotoolbox') && !encoderList.includes('libx264')) {
    console.log('  bo qua: sidecar khong co encoder H.264 nao (may nay khong co VideoToolbox)');
    rmSync(work, { recursive: true, force: true });
    return;
  }
  const hwEncoder: HwEncoder | null = encoderList.includes('h264_videotoolbox') ? 'h264_videotoolbox' : null;

  // ── 1. BỘ NGUỒN THẬT — sinh bằng chính sidecar đóng gói ────────────────────────────────────
  console.log('\n─── 1. Sinh 4 nguồn bằng ffmpeg sidecar (nền màu phẳng, tone riêng, keyframe mỗi 1s)');
  const nguon = {
    A: { path: join(work, 'nguon-A.mp4'), name: 'nguon-A.mp4', w: 1920, h: 1080, fps: 30, dur: 8, bg: '0x203050' },
    B: { path: join(work, 'nguon-B.mp4'), name: 'nguon-B.mp4', w: 1280, h: 720, fps: 60, dur: 6, bg: '0x503020' },
    C: { path: join(work, 'nguon-C.mp4'), name: 'nguon-C.mp4', w: 1080, h: 1920, fps: 30, dur: 7, bg: '0x305030' },
    D: { path: join(work, 'nguon-D.mp4'), name: 'nguon-D.mp4', w: 1920, h: 1080, fps: 30, dur: 5, bg: '0x404040' },
  } as const;
  const encodeV = hwEncoder ? ['-c:v', hwEncoder, '-q:v', '60'] : ['-c:v', 'libx264', '-crf', '23'];
  // Nguồn A mang HAI tone nối nhau (440 tới 4s, 660 từ 4s) — thứ tự mảnh trong file GỘP đo bằng phổ.
  await ffmpeg([
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `color=c=${nguon.A.bg}:size=1920x1080:rate=30:duration=8`,
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=660:duration=4',
    '-filter_complex', '[1:a][2:a]concat=n=2:v=0:a=1[a]',
    '-map', '0:v', '-map', '[a]',
    ...encodeV, '-force_key_frames', 'expr:gte(t,n_forced*1)', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-shortest', nguon.A.path,
  ]);
  for (const [key, hz] of [['B', 880], ['C', 1046], ['D', 1318]] as const) {
    const s = nguon[key];
    await ffmpeg([
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `color=c=${s.bg}:size=${s.w}x${s.h}:rate=${s.fps}:duration=${s.dur}`,
      '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=${s.dur}`,
      ...encodeV, '-force_key_frames', 'expr:gte(t,n_forced*1)', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-shortest', s.path,
    ]);
  }
  const logoPath = join(work, 'logo-hong.png');
  await solidPng(logoPath, 100, 100, [255, 0, 255, 255]);

  // Probe THẬT từng nguồn bằng chính sidecar — đúng thứ NativeEngine.probe làm.
  const { parseProbeOutput } = await import('../../src/cut/engine/ffmpegArgs');
  const { buildProbeArgs } = await import('./ffprobe-gate');
  const probes = new Map<string, ProbeResult>();
  for (const s of Object.values(nguon)) {
    const p = parseProbeOutput(await ffprobeText(buildProbeArgs(s.path)));
    check(`probe sidecar đọc được ${s.name} (${s.w}×${s.h}@${s.fps}, ~${s.dur}s)`,
      !!p && Math.abs(p.durationSec - s.dur) < 0.3 && p.video?.width === s.w && p.video?.height === s.h,
      JSON.stringify({ dur: p?.durationSec, w: p?.video?.width, h: p?.video?.height }));
    probes.set(s.path, p!);
  }

  // ── 2. PROJECT ĐẠI DIỆN qua store THẬT ─────────────────────────────────────────────────────
  console.log('\n─── 2. Store thật: nhập lô 4 nguồn · split · trim · magnet · reorder · tắt KEEP · merge · overlay');
  const { useStore } = await import('../../src/cut/store/useStore');
  const {
    planBulkExport, rasterisePlanCaptions, toCutTasks,
  } = await import('../../src/cut/services/mediaExportService');
  const { buildCutArgs, buildConcatArgs, conGiDeNung } = await import('../../src/cut/engine/ffmpegArgs');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const {
    REFERENCE_FRAME_HEIGHT, CAPTION_PAD_X_RATIO, CAPTION_PAD_Y_RATIO,
    captionBlockHeight, captionLines, estimateTextWidth,
  } = await import('../../src/cut/components/overlayStage');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');

  const s0 = useStore.getState();
  s0.clearAll();
  s0.setSourceRef({ path: nguon.A.path, name: nguon.A.name, sizeBytes: 1 });
  s0.setProbe(probes.get(nguon.A.path)!);
  s0.loadSourceClip(nguon.A.name, nguon.A.dur);
  const ids: Record<'B' | 'C' | 'D', string> = { B: '', C: '', D: '' };
  for (const key of ['B', 'C', 'D'] as const) {
    const s = nguon[key];
    const id = useStore.getState().addSourceEntry({ path: s.path, name: s.name, sizeBytes: 1 })!;
    useStore.getState().loadSourceClip(s.name, s.dur, { append: true, sourceId: id });
    useStore.getState().updateSourceMedia(id, { probe: probes.get(s.path)!, url: null });
    ids[key] = id;
  }

  // Chặt mỗi thanh nguồn một nhát → 8 clip. Thanh B nằm ở [8..14) v.v. (nối đuôi theo append).
  const bar = (sourceId: string | undefined) =>
    useStore.getState().segments.find((x) => x.isSource && (sourceId ? x.sourceId === sourceId : !x.sourceId))!;
  useStore.getState().splitSegmentAt(bar(undefined).id, 3);
  useStore.getState().splitSegmentAt(bar(ids.B).id, 11);
  useStore.getState().splitSegmentAt(bar(ids.C).id, 18);
  useStore.getState().splitSegmentAt(bar(ids.D).id, 23);
  const clips = () => useStore.getState().segments.filter((x) => !x.isSource);
  check('8 clip sau 4 nhát cắt, không còn thanh nguồn nào', clips().length === 8 && useStore.getState().segments.length === 8,
    `${clips().length} clip / ${useStore.getState().segments.length} segment`);

  // Đặt tên gọi theo vị trí hiện tại (mảng = timeline sau split).
  const seg = (i: number) => useStore.getState().segments[i];
  const [idA1, idA2, idB1, idB2, idC1, idC2, idD1, idD2] = useStore.getState().segments.map((x) => x.id);

  // TRIM: A2 co từ nguồn [3,8) về [4,6) — để lại KHE 3s trên timeline cho magnet chứng minh mình.
  useStore.getState().retimeSegment(idA2, 4, 6);
  // MAGNET (đang BẬT mặc định): một cú move nhỏ là packTimeline dồn khít mọi khe.
  useStore.getState().moveSegment(idA2, 2.9);
  {
    const tl = Object.fromEntries(useStore.getState().segments.map((x) => [x.id, x.timelineStart]));
    check('magnet dồn khe do trim để lại (B1 tụt từ 8 về 5, D2 về 20)',
      tl[idB1] === 5 && tl[idB2] === 8 && tl[idC1] === 11 && tl[idC2] === 15 && tl[idD1] === 18 && tl[idD2] === 20,
      JSON.stringify(tl));
  }
  // REORDER: A1 ⇄ A2 — file gộp dưới kia phải ra tone 660 TRƯỚC 440, phổ sẽ làm chứng.
  useStore.getState().reorderSegments(0, 1);
  check('reorder + magnet: mảng = timeline, A2 đứng đầu @0, A1 @2',
    seg(0).id === idA2 && seg(0).timelineStart === 0 && seg(1).id === idA1 && seg(1).timelineStart === 2,
    JSON.stringify(useStore.getState().segments.map((x) => [x.tag, x.timelineStart])));

  // TẮT KEEP D2 — clip này KHÔNG được ra file.
  useStore.getState().toggleSegmentRetain(idD2);
  check('D2 bỏ tick', useStore.getState().segments.find((x) => x.id === idD2)!.isRetained === false);

  // MERGE A2+A1 (liền kề, cùng nguồn) — một file gộp 5s, mảnh theo thứ tự timeline ĐÃ đảo.
  useStore.getState().toggleSegmentInSelection(idA2);
  useStore.getState().toggleSegmentInSelection(idA1);
  check('mergeSelectedSegments nhận nhóm liền kề cùng nguồn', useStore.getState().mergeSelectedSegments() === true);

  // OVERLAY — đặt SAU khi layout chốt, cửa sổ tính theo timeline cuối cùng.
  //   chữ 2 dòng vắt qua RANH B|C (720p vs 1080×1920) [9,13) · chữ vắt qua MỐI GỘP [1,3)
  //   · ảnh trên D1 [18.5,19.5).
  const addText = (id: string, text: string, startTime: number, duration: number, posY: number, attachTo: string) => {
    useStore.getState().addOverlay({
      id, type: 'text', text, startTime, duration,
      positionX: 50, positionY: posY, fontSize: 40, opacity: 1, pill: false,
    } as OverlayItem);
    useStore.getState().attachOverlayToSegment(attachTo, id);
  };
  addText('cap-ranh', 'Cô dâu & Chú rể\nngày vui ngày cưới', 9, 4, 30, idB2);
  addText('cap-gop', 'GHÉP', 1, 2, 70, idA2);
  useStore.getState().addOverlay({
    id: 'logo', type: 'image', sourcePath: logoPath, startTime: 18.5, duration: 1,
    positionX: 25, positionY: 25, opacity: 1,
  } as unknown as OverlayItem);
  useStore.getState().attachOverlayToSegment(idD1, 'logo');

  // ── 3. PLAN + ARGV NHƯ PRODUCTION, rồi CHẠY SIDECAR ────────────────────────────────────────
  console.log('\n─── 3. planBulkExport → rasterisePlanCaptions → toCutTasks → argv (gương native.ts) → sidecar');
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: outDir, container: 'mp4' as const, encoder: 'h264' as const, overwrite: false };
  const requestTuStore = () => {
    const st = useStore.getState();
    const sources: ExportSourceEntry[] = st.sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe }));
    return {
      source: sources[0].ref, segments: st.segments, settings,
      probe: sources[0].probe, sources,
      addIns: { overlays: st.overlays, musicTracks: st.musicTracks },
    };
  };

  /**
   * MÁY NUNG TIÊM — cùng khe Mũi M2 mà rasterisePlanCaptions mở cho verify-caption-scale, nhưng
   * vẽ PNG THẬT: khối đặc XANH LÁ đúng SỐ HỌC HỘP của renderCaptionPng (fontSize làm tròn theo
   * scale = frameHeight/720, pad theo hai tỉ lệ, khối = captionBlockHeight) — glyph là việc của
   * webview (canvas), còn KÍCH THƯỚC và VỊ TRÍ khối chữ trên file ra thì đo được ở đây.
   * Cache theo (text, frameHeight) để hai lần plan (trước/sau mở lại dự án) ra CÙNG pngPath —
   * điều kiện cho phép so argv từng byte.
   */
  const pngCache = new Map<string, string>();
  let pngDem = 0;
  const expectedCapBox = (text: string, frameHeight: number) => {
    const scale = frameHeight / REFERENCE_FRAME_HEIGHT;
    const fs = Math.max(1, Math.round(40 * scale));
    const padX = Math.round(fs * CAPTION_PAD_X_RATIO);
    const padY = Math.round(fs * CAPTION_PAD_Y_RATIO);
    const w = Math.ceil(estimateTextWidth(text, fs)) + padX * 2;
    const h = Math.ceil(captionBlockHeight(fs, captionLines(text).length)) + padY * 2;
    return { w, h };
  };
  const fakeRasterise = async (items: readonly TextAddIn[], frameHeight?: number | null): Promise<RasterisedCaptions> => {
    const captions = [];
    for (const item of items) {
      const fh = frameHeight ?? REFERENCE_FRAME_HEIGHT;
      const key = `${item.text}|${fh}`;
      let pngPath = pngCache.get(key);
      if (!pngPath) {
        const { w, h } = expectedCapBox(item.text, fh);
        pngPath = join(work, `cap-${(pngDem += 1)}.png`);
        await solidPng(pngPath, w, h, [0, 255, 0, 255]);
        pngCache.set(key, pngPath);
      }
      captions.push({ ...item, pngPath });
    }
    return { captions, notes: [] };
  };

  const planVaTasks = async () => {
    const req = requestTuStore();
    const plan = planBulkExport(req);
    const segmentById = new Map(req.segments.map((x: VideoSegment) => [x.id, x]));
    await rasterisePlanCaptions(plan, segmentById, settings.mode, req.probe?.video?.height, fakeRasterise);
    return { req, plan, tasks: toCutTasks(plan) };
  };

  const { req, plan, tasks } = await planVaTasks();
  check('plan giữ đúng 6 file (nhóm gộp + B1 B2 C1 C2 D1), D2 bỏ tick không vào',
    plan.items.length === 6 && !plan.items.some((it) => it.segmentId === idD2), JSON.stringify(plan.items.map((i) => i.fileName)));
  const nhom = plan.items.find((it) => it.pieces?.length);
  check('nhóm gộp: 2 mảnh, thứ tự A2 (nguồn [4,6)) rồi A1 (nguồn [0,3))',
    nhom?.pieces?.length === 2 && nhom.pieces[0].start === 4 && nhom.pieces[0].end === 6 && nhom.pieces[1].start === 0 && nhom.pieces[1].end === 3,
    JSON.stringify(nhom?.pieces?.map((p) => [p.start, p.end])));
  check('Mũi M2 trên đường THẬT: caption ranh nung theo 720 (B2) và 1920 (C1), không phải 1080 nguồn chính',
    pngCache.has('Cô dâu & Chú rể\nngày vui ngày cưới|720') && pngCache.has('Cô dâu & Chú rể\nngày vui ngày cưới|1920'),
    JSON.stringify([...pngCache.keys()]));

  /**
   * TASK → ARGV — GƯƠNG NGUYÊN VĂN của engine/native.ts (cutRequest + runMergedTask). Đổi phép
   * ánh xạ bên ấy thì PHẢI đổi ở đây; lệch nhau là gate này đang render một app không tồn tại.
   */
  const mainRef = req.source;
  const mainProbe = req.probe;
  const argvThuong = (task: CutTask) => buildCutArgs({
    inputPath: task.inputPath ?? mainRef.path,
    outputPath: join(outDir, task.outputName),
    start: task.start, end: task.end, mode: task.mode,
    settings,
    probe: task.probe !== undefined ? task.probe : mainProbe,
    addIns: task.addIns, hwEncoder,
  });
  const argvNhom = (task: CutTask): string[][] => {
    const pieces = task.pieces ?? [];
    const stagedSettings = { ...settings, overwrite: true }; // sân tạm của app luôn -y
    const inputCount = new Set(pieces.map((p) => p.inputPath ?? mainRef.path)).size;
    // P8 (04/09): CÙNG predicate với engine/nhomGop.ts — gương phải soi đúng cái app làm. Bản đếm
    // tay ba mảng cũ bỏ sót khử ồn/LUT/chống rung/phụ đề/fade, tức gương và app lệch nhau.
    const ink = (p: NonNullable<CutTask['pieces']>[number]) => conGiDeNung(p.addIns);
    const mustPrecise = inputCount > 1 || pieces.some((p) => p.mode === 'precise' || ink(p));
    const ext = (task.outputName.match(/\.[A-Za-z0-9]+$/) ?? ['.mp4'])[0];
    const safeId = task.id.replace(/[^A-Za-z0-9_-]/g, '_');
    const list: string[][] = pieces.map((piece, i) => buildCutArgs({
      inputPath: piece.inputPath ?? mainRef.path,
      outputPath: join(stageDir, `${safeId}-${String(i).padStart(3, '0')}${ext}`),
      start: piece.start, end: piece.end,
      mode: mustPrecise ? 'precise' : piece.mode,
      settings: stagedSettings,
      probe: piece.probe !== undefined ? piece.probe : mainProbe,
      addIns: piece.addIns, hwEncoder,
    }));
    const listPath = join(stageDir, `${safeId}-concat.txt`);
    writeFileSync(listPath, list.map((argv) => `file '${argv[argv.length - 1].replace(/'/g, "'\\''")}'`).join('\n') + '\n');
    list.push(buildConcatArgs(listPath, join(outDir, task.outputName)));
    return list;
  };
  const argvCuaTask = (task: CutTask): string[][] => (task.pieces?.length ? argvNhom(task) : [argvThuong(task)]);

  const argvTruoc = tasks.map((t) => ({ id: t.id, argv: argvCuaTask(t) }));

  // Soi argv trước khi đốt điện: copy đúng là copy, caption không scale/rotate, cửa sổ enable đúng.
  const argvCua = (segId: string) => argvTruoc.find((x) => x.id === segId)!.argv;
  check('B1 & C2 (không overlay) là stream copy: -c copy, không -filter_complex',
    [idB1, idC2].every((id) => {
      const a = argvCua(id)[0];
      return a.join(' ').includes('-c copy') && !a.includes('-filter_complex');
    }), '');
  {
    const b2 = argvCua(idB2)[0].join(' ');
    const c1 = argvCua(idC1)[0].join(' ');
    check("caption ranh: B2 enable='between(t,1,3)', C1 enable='between(t,0,2)' — hai nửa của MỘT overlay",
      b2.includes("between(t,1,3)") && c1.includes("between(t,0,2)"), `${b2}\n${c1}`);
    check('caption đã raster: KHÔNG scale=, KHÔNG rotate= trong chuỗi lọc',
      !b2.includes('scale=') && !c1.includes('rotate='), '');
    const d1 = argvCua(idD1)[0].join(' ');
    check('logo D1: scale box 35% ngang × 18% cao (672×194) + decrease',
      d1.includes('scale=w=672:h=194:force_original_aspect_ratio=decrease'), d1);
  }
  {
    const cuaNhom = argvCua(nhom!.segmentId);
    check('nhóm gộp: mảnh staging ép -y bất kể Overwrite tắt; lệnh cuối là concat -c copy +faststart',
      cuaNhom.slice(0, -1).every((a) => a[0] === '-y') &&
      cuaNhom[cuaNhom.length - 1].join(' ').includes('-f concat') &&
      cuaNhom[cuaNhom.length - 1].join(' ').includes('-c copy'),
      JSON.stringify(cuaNhom.map((a) => a[0])));
  }

  // LƯU DỰ ÁN → PARSE → MỞ LẠI → plan lại → argv PHẢI BẰNG TỪNG BYTE.
  console.log('\n─── 4. Lưu dự án → mở lại → argv bằng từng byte');
  {
    const st = useStore.getState();
    const doc = buildProjectDocument({
      sources: st.sources, sourceRef: st.sourceRef, csvFileName: st.csvFileName,
      segments: st.segments, overlays: st.overlays, musicTracks: st.musicTracks,
      tracks: st.tracks,
      cutSettings: st.cutSettings, autoSnapping: st.autoSnapping, mainTrackMagnet: st.mainTrackMagnet,
    } as never);
    const text = JSON.stringify(doc, null, 2);
    writeFileSync(join(work, 'du-an.fastcut.json'), text);
    const doc2 = parseProjectDocument(text);
    // Mở lại như applyProjectDocument, trừ khúc probe/URL cần Tauri: nguồn dựng lại với ĐÚNG id,
    // probe tiêm lại từ số đo sidecar (chính thứ engine.probe sẽ trả về trên desktop).
    useStore.getState().clearAll();
    for (const src of doc2.sources) {
      useStore.getState().addSourceEntry({ path: src.path, name: src.name, sizeBytes: src.sizeBytes }, { id: src.id });
      useStore.getState().updateSourceMedia(src.id, { probe: probes.get(src.path) ?? null, url: null });
    }
    useStore.setState({ segments: doc2.segments, overlays: doc2.overlays as OverlayItem[], musicTracks: doc2.musicTracks as never });

    const lai = await planVaTasks();
    const argvSau = lai.tasks.map((t) => ({ id: t.id, argv: argvCuaTask(t) }));
    check('mở lại dự án: cùng số task, argv bằng từng byte (kể cả pngPath cache)',
      JSON.stringify(argvSau) === JSON.stringify(argvTruoc),
      `truoc=${argvTruoc.length} sau=${argvSau.length}`);
  }

  // CHẠY THẬT — tuần tự cho tất định; production chạy lane song song nhưng argv là một.
  console.log('\n─── 5. Chạy sidecar ra file thật');
  const t0 = Date.now();
  for (const { argv } of argvTruoc) {
    for (const a of argv) await ffmpeg(a);
  }
  console.log(`  render xong ${argvTruoc.length} file sau ${Date.now() - t0}ms`);

  // ── 6. KIỂM FILE RA ────────────────────────────────────────────────────────────────────────
  console.log('\n─── 6. Kiểm file ra: duration · khổ hình · fps · tone · overlay · mối nối · rác');
  const fileOf = (segId: string) => join(outDir, plan.items.find((it) => it.segmentId === segId)!.fileName);
  const parse = parseProbeOutput;
  const probeOut = async (segId: string) => parse(await ffprobeText(buildProbeArgs(fileOf(segId))));

  // Tồn tại + duration + khổ hình + fps.
  const doKho = async (segId: string, ten: string, dur: number, w: number, h: number, fps: number, tolSec: number) => {
    const p = await probeOut(segId);
    check(`${ten}: mở được, ${dur}s ±${tolSec}s, ${w}×${h}@${fps}`,
      !!p && Math.abs(p.durationSec - dur) <= tolSec && p.video?.width === w && p.video?.height === h &&
        Math.abs((p.video?.fps ?? 0) - fps) < 0.5,
      JSON.stringify({ dur: p?.durationSec, w: p?.video?.width, h: p?.video?.height, fps: p?.video?.fps }));
    check(`${ten}: CÓ tiếng`, !!p?.audio, JSON.stringify(p?.streams));
  };
  await doKho(nhom!.segmentId, 'file GỘP (A2+A1)', 5, 1920, 1080, 30, 2 / 30 + 0.06);
  await doKho(idB1, 'B1 (copy)', 3, 1280, 720, 60, 0.1);
  await doKho(idB2, 'B2 (caption)', 3, 1280, 720, 60, 1 / 60 + 0.05);
  await doKho(idC1, 'C1 (dọc, caption)', 4, 1080, 1920, 30, 1 / 30 + 0.05);
  await doKho(idC2, 'C2 (copy)', 3, 1080, 1920, 30, 0.1);
  await doKho(idD1, 'D1 (logo)', 2, 1920, 1080, 30, 1 / 30 + 0.05);

  // Clip bỏ tick không ra file; thư mục ra không rác; sân staging dọn được sạch.
  {
    const daGhi = readdirSync(outDir).sort();
    const mongDoi = plan.items.map((it) => it.fileName).sort();
    check('thư mục ra chứa ĐÚNG 6 file của plan — D2 bỏ tick không ra, không file rác/tạm',
      JSON.stringify(daGhi) === JSON.stringify(mongDoi), JSON.stringify({ daGhi, mongDoi }));
    // Sân staging chỉ được chứa đúng đồ nghề của MỘT nhóm gộp (2 mảnh + 1 danh sách concat) —
    // thừa ra là có lệnh nào đó ghi lạc chỗ; rồi dọn như clear_staged_merges dọn cuối batch.
    const trongSan = readdirSync(stageDir).sort();
    check('sân staging đúng 3 file (2 mảnh + concat list), không rác lạc',
      trongSan.length === 3 && trongSan.some((f) => f.endsWith('-concat.txt')),
      JSON.stringify(trongSan));
    rmSync(stageDir, { recursive: true, force: true });
    check('sân staging dọn sạch như clear_staged_merges', !existsSync(stageDir));
  }

  // Tone: đúng nguồn từng file, và THỨ TỰ mảnh trong file gộp (660 trước, 440 sau — reorder đã ăn).
  const doTone = async (segId: string, ten: string, t: number, hz: number) => {
    const { hz: ra, ratio } = await dominantTone(fileOf(segId), t, 0.8);
    check(`${ten}: tone tại ${t}s là ${hz}Hz (trội ≥3×)`, ra === hz && ratio > 3, `ra ${ra}Hz, trội ${ratio.toFixed(1)}×`);
  };
  await doTone(nhom!.segmentId, 'GỘP mảnh 1 = A[4,6)', 0.8, 660);
  await doTone(nhom!.segmentId, 'GỘP mảnh 2 = A[0,3)', 3.2, 440);
  await doTone(idB1, 'B1', 1.5, 880);
  await doTone(idB2, 'B2', 1.5, 880);
  await doTone(idC1, 'C1', 2.0, 1046);
  await doTone(idC2, 'C2', 1.5, 1046);
  await doTone(idD1, 'D1', 1.0, 1318);

  // Overlay: đúng cửa sổ, liền mạch qua RANH hai nguồn, bề cao khối chữ đúng tỉ lệ hai phân giải.
  {
    const B2 = fileOf(idB2);
    const C1 = fileOf(idC1);
    const giua = async (file: string, t: number, w: number, h: number, xPct: number, yPct: number, pred: (p: [number, number, number]) => boolean) => {
      const buf = await frameRgb(file, t);
      return pred(px(buf, w, Math.round((w * xPct) / 100), Math.round((h * yPct) / 100)));
    };
    check('caption ranh: B2 CÓ chữ tại 2.0s, KHÔNG tại 0.5s',
      (await giua(B2, 2.0, 1280, 720, 50, 30, laXanh)) && !(await giua(B2, 0.5, 1280, 720, 50, 30, laXanh)));
    check('caption ranh: C1 CÓ chữ tại 1.0s, KHÔNG tại 2.5s',
      (await giua(C1, 1.0, 1080, 1920, 50, 30, laXanh)) && !(await giua(C1, 2.5, 1080, 1920, 50, 30, laXanh)));
    check('caption LIỀN MẠCH qua ranh B|C: khung cuối B2 (2.9s) và khung đầu C1 (0.05s) cùng có chữ',
      (await giua(B2, 2.9, 1280, 720, 50, 30, laXanh)) && (await giua(C1, 0.05, 1080, 1920, 50, 30, laXanh)));

    // Bề cao khối chữ đo trên PIXEL của file ra, so với số học production ở HAI phân giải.
    const capText = 'Cô dâu & Chú rể\nngày vui ngày cưới';
    const doCao = async (file: string, t: number, w: number, h: number) => {
      const buf = await frameRgb(file, t);
      return vRun(buf, w, h, Math.round(w / 2), laXanh);
    };
    const caoB2 = await doCao(B2, 2.0, 1280, 720);
    const caoC1 = await doCao(C1, 1.0, 1080, 1920);
    const mongB2 = expectedCapBox(capText, 720).h;
    const mongC1 = expectedCapBox(capText, 1920).h;
    const tol = (h: number) => Math.max(4, h * 0.005); // 0,5% cạnh — chuẩn nghiệm thu preview=export
    check(`cỡ chữ nhất quán: B2 đo ${caoB2}px (mong ${mongB2}), C1 đo ${caoC1}px (mong ${mongC1}) — cùng tỉ lệ trên 720 và 1920`,
      Math.abs(caoB2 - mongB2) <= tol(720) && Math.abs(caoC1 - mongC1) <= tol(1920),
      `Δ=${caoB2 - mongB2}/${caoC1 - mongC1}`);

    // Logo D1: đúng cửa sổ, đúng cỡ 18% chiều cao khung.
    const D1 = fileOf(idD1);
    check('logo D1: CÓ tại 1.0s (25%,25%), KHÔNG tại 0.1s',
      (await giua(D1, 1.0, 1920, 1080, 25, 25, laHong)) && !(await giua(D1, 0.1, 1920, 1080, 25, 25, laHong)));
    const bufLogo = await frameRgb(D1, 1.0);
    const caoLogo = vRun(bufLogo, 1920, 1080, Math.round(1920 * 0.25), laHong);
    check(`logo D1 cao ≈ 18% khung (194px ±6)`, Math.abs(caoLogo - 194) <= 6, `đo ${caoLogo}px`);

    // File gộp: caption vắt qua MỐI NỐI + không khung đen quanh mối.
    const GOP = fileOf(nhom!.segmentId);
    check('caption GHÉP vắt qua mối gộp: có ở 1.5s (mảnh 1) và 2.5s (mảnh 2), không ở 0.5s/3.5s',
      (await giua(GOP, 1.5, 1920, 1080, 50, 70, laXanh)) && (await giua(GOP, 2.5, 1920, 1080, 50, 70, laXanh)) &&
      !(await giua(GOP, 0.5, 1920, 1080, 50, 70, laXanh)) && !(await giua(GOP, 3.5, 1920, 1080, 50, 70, laXanh)));
    for (const t of [2 - 1 / 30, 2, 2 + 1 / 30]) {
      const buf = await frameRgb(GOP, t);
      const luma = meanLuma(buf, 1920, 1080);
      check(`mối gộp: khung tại ${t.toFixed(3)}s KHÔNG đen (luma > 25)`, luma > 25, `luma ${luma.toFixed(1)}`);
    }
  }

  // ── 7. HUỶ GIỮA CHỪNG: file dở là rác thật — cú dọn của sổ mộ là load-bearing ─────────────
  console.log('\n─── 7. Kill sidecar giữa chừng (như cancel_cut): file dở phải là RÁC ffprobe từ chối');
  {
    // -re ép ghi theo 1× thời gian thật để cú kill CHẮC CHẮN rơi giữa chừng; +faststart để moov
    // chỉ được ghi lúc kết thúc — đúng hình dạng file mà một cú STOP thật bỏ lại.
    const doDang = join(work, 'bi-huy.mp4');
    const child = spawn(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-re', '-i', nguon.A.path, ...(hwEncoder ? ['-c:v', hwEncoder] : ['-c:v', 'libx264']), '-c:a', 'aac', '-movflags', '+faststart', doDang]);
    await new Promise((r) => setTimeout(r, 1500));
    child.kill('SIGKILL');
    const exit = await new Promise<number | null>((r) => child.on('close', (code) => r(code)));
    check('ffmpeg bị kill thoát ≠ 0 (host không thể tưởng là xong)', exit !== 0, `exit=${exit}`);
    const docDuoc = await ffprobeText(buildProbeArgs(doDang)).then(
      (t) => !!parse(t)?.video,
      () => false,
    );
    check('file dở KHÔNG phải clip đọc được — phải bị discard_partial_output dọn (cargo test cut.rs đã chứng minh cú dọn, chạy xanh hôm nay)',
      docDuoc === false, 'ffprobe lại đọc được file dở?');
  }

  // ── Kết ────────────────────────────────────────────────────────────────────────────────────
  console.log('');
  useStore.getState().clearAll();
  if (failures.length) {
    console.error(`✗ ${failures.length} phép thử render-thật ĐỎ (giữ thư mục tạm để mổ: ${work})`);
    process.exit(1);
  }
  rmSync(work, { recursive: true, force: true });
  console.log('✓ Đường render đóng gói ra FILE ĐÚNG: plan/argv production, overlay vắt ranh + mối gộp, tone đúng nguồn đúng thứ tự, không rác.');
  process.exit(0);
}

main().catch((err) => {
  console.error('\n✗ verify-render-that chết giữa chừng:', err?.stderr || err?.message || err);
  console.error(`  (giữ thư mục tạm để mổ: ${work})`);
  process.exit(1);
});
