/**
 * End-to-end proof that the cutting arguments are correct.
 *
 * Generates a synthetic source with a known keyframe interval, runs the *real* argument builder
 * through the *real* ffmpeg, then checks two things that a naive script gets wrong:
 *
 *   1. **Duration.** Asking for 5.000 s must produce 5.000 s. The classic bug is using `-to` after a
 *      pre-input `-ss`, which measures the end from the new timestamp origin and yields a clip far
 *      shorter than requested.
 *   2. **Start frame.** The frame the clip opens on must be the frame the source has at the
 *      expected timestamp — the requested one in `precise` mode, the preceding keyframe in `copy`
 *      mode. Verified by pulling both frames as PNGs and comparing them with ffmpeg's SSIM filter,
 *      so it is a measurement rather than an eyeball.
 *
 *   npx tsx scripts/verify-cut.ts
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import type { ProbeResult } from '../../src/cut/core/types';
import type { HwEncoder } from '../../src/cut/engine/ffmpegArgs';
import { DO_LOI_CAU_TRUC, NGUONG_DA, buildConcatArgs, buildCutArgs, doLoiCauTruc, num, parseKeyframeOutput, parseProbeOutput, reencodesInSoftware, resolveCopyStart } from '../../src/cut/engine/ffmpegArgs';
import { buildKeyframeArgs, buildProbeArgs } from './ffprobe-gate';
import { KHOA_CHINH_MAU } from '../../src/cut/engine/types';
import type { ChinhMau, ClipAddIns, KhoaChinhMau, MinDa } from '../../src/cut/engine/types';
import { vanBanCubeTrangDa } from '../../src/cut/engine/trangDaLut';
import { makeExclusiveGate } from '../../src/cut/engine/native';

const run = promisify(execFile);

/* 17/08: gate từng cắt bằng ffmpeg trên PATH của MÁY DEV — không phải sidecar đóng gói, nên một
   sidecar thiếu năng lực (đã xảy ra thật: bản LGPL đầu không có libmp3lame) vẫn qua gate xanh.
   CUT_FFMPEG/CUT_FFPROBE trỏ binary cần kiểm — `check:cut:args:sidecar` trỏ vào
   src-tauri/binaries. LƯU Ý: video MẪU luôn dựng bằng ffmpeg dev (cần libx264: sidecar LGPL cũ
   không có, bản GPL v3 từ 31/08 thì có); chỉ probe/cut/ssim — những gì bản cài thật sự làm — đi qua binary được trỏ. */
const FFMPEG_BIN = process.env.CUT_FFMPEG ? resolve(process.env.CUT_FFMPEG) : 'ffmpeg';
const FFPROBE_BIN = process.env.CUT_FFPROBE ? resolve(process.env.CUT_FFPROBE) : 'ffprobe';

const FPS = 30;
const GOP = 60; // keyframe every 2 s — typical of camera footage
const SOURCE_SECONDS = 70;

const work = mkdtempSync(join(tmpdir(), 'cut-verify-'));
const source = join(work, 'source.mp4');

const failures: string[] = [];
const check = (label: string, ok: boolean, detail: string) => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
};

async function ffmpeg(args: string[]) {
  return run(FFMPEG_BIN, args, { maxBuffer: 64 * 1024 * 1024 });
}
async function ffprobe(args: string[]) {
  const { stdout } = await run(FFPROBE_BIN, args, { maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}
/** ffmpeg CỦA MÁY DEV — chỉ để dựng video mẫu (libx264) và so SSIM, không phải thứ đang kiểm. */
async function devFfmpeg(args: string[]) {
  return run('ffmpeg', args, { maxBuffer: 64 * 1024 * 1024 });
}

/** Structural similarity between two images. 1.0 = identical. */
async function ssim(a: string, b: string): Promise<number> {
  const { stderr } = await run(
    'ffmpeg', // dev — SSIM là thước đo của gate, không phải năng lực sidecar đang bị kiểm
    ['-hide_banner', '-i', a, '-i', b, '-lavfi', 'ssim', '-f', 'null', '-'],
    { maxBuffer: 16 * 1024 * 1024 },
  ).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));

  const match = /All:\s*([\d.]+)/.exec(stderr ?? '');
  return match ? Number(match[1]) : 0;
}

/**
 * Màu RGB của MỘT pixel trong một ảnh — thước đo cho phép thử overlay xoay.
 *
 * Cắt 1×1 rồi đọc rawvideo: không thư viện ảnh nào phải có mặt, và con số ra là byte thật của
 * file chứ không phải một cú SSIM «gần giống». Dùng ffmpeg DEV vì đây là thước đo của gate, cùng
 * lẽ với `ssim()` ngay trên.
 */
async function pixelAt(image: string, x: number, y: number): Promise<[number, number, number]> {
  /* `encoding: 'buffer'` là BẮT BUỘC: `promisify(execFile)` mặc định trả CHUỖI utf8, và ba byte
     RGB đi qua bộ giải mã utf8 sẽ thành U+FFFD ở mọi giá trị ≥ 0x80 — thước đo im lặng đọc 239
     thành 65533. Ở đây cần đúng byte thô. */
  const { stdout } = await promisify(execFile)('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-i', image,
    '-vf', `crop=1:1:${Math.round(x)}:${Math.round(y)}`,
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ], { encoding: 'buffer', maxBuffer: 1024 });
  return [stdout[0] ?? 0, stdout[1] ?? 0, stdout[2] ?? 0];
}

/** Chuỗi `-filter_complex` của một dãy argv, hay '' khi dãy ấy không có mắt lọc nào. */
function doThiCua(argv: string[]): string {
  const i = argv.indexOf('-filter_complex');
  return i >= 0 ? argv[i + 1] : '';
}

async function frameAt(input: string, time: number, out: string) {
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-ss', time.toFixed(3), '-i', input, '-frames:v', '1', out]);
}

async function durationOf(path: string): Promise<number> {
  const probe = parseProbeOutput(await ffprobe(buildProbeArgs(path)));
  return probe?.durationSec ?? 0;
}

/** The order `hwEncoderCandidates` in `src/engine/native.ts` prefers for H.264. Keep them in step. */
const HW_PREFERENCE: HwEncoder[] = ['h264_videotoolbox', 'h264_nvenc', 'h264_qsv', 'h264_amf'];

/**
 * A hardware encoder this machine can really open, or null for the software path.
 *
 * `h264_videotoolbox` was hardcoded here, which quietly made this gate macOS-only: FFmpeg on Windows
 * has never heard of VideoToolbox, so the PRECISE cut died with "Unknown encoder" and the script
 * exited on the spot — taking the Python argv comparison and the lane-gate checks below it with it,
 * unrun and unreported. The encoder is incidental to what this section proves, which is that `-ss`
 * and `-t` put the clip where it was asked for; that holds on libx264 exactly as well.
 *
 * Being *listed* by `ffmpeg -encoders` is not enough to pick one — see `HW_ENCODER_FAILURE_PATTERNS`
 * in `src/engine/native.ts`: a stock Windows build advertises NVENC, Quick Sync and AMF on every
 * machine whatever card is fitted, and this one lists all three while only AMF can encode. So each
 * candidate is asked to cut half a second through `buildCutArgs` itself — the app's own flags, not a
 * bare `-c:v` — and the first that survives wins. Null is a legitimate answer.
 */
async function resolveHostHwEncoder(probe: ProbeResult | null): Promise<HwEncoder | null> {
  let listing: string;
  try {
    ({ stdout: listing } = await run(FFMPEG_BIN, ['-hide_banner', '-encoders'], { maxBuffer: 16 * 1024 * 1024 }));
  } catch {
    return null;
  }

  // The name is the second whitespace field on each row. Matching the whole listing would also hit
  // some other encoder's *description* mentioning this one.
  const listed = new Set(
    listing.split(/\r?\n/).map((line) => line.trim().split(/\s+/)[1]).filter(Boolean),
  );

  for (const name of HW_PREFERENCE) {
    if (!listed.has(name)) continue;
    const out = join(work, `hwprobe-${name}.mp4`);
    try {
      await ffmpeg(buildCutArgs({
        inputPath: source, outputPath: out, start: 0, end: 0.5, mode: 'precise',
        settings: { encoder: 'h264', quality: 20, overwrite: true }, probe, hwEncoder: name,
      }));
      if (existsSync(out) && statSync(out).size > 0) return name;
    } catch {
      // Advertised, then refused to open. Exactly the case the app falls down the list for.
    }
  }
  return null;
}

async function main() {
  console.log('\n═══ KIỂM CHỨNG ENGINE CẮT\n');
  console.log(`  thư mục tạm: ${work}`);

  // ── Nguồn thử ──────────────────────────────────────────────────────────────
  console.log('\n─── Tạo video mẫu');
  await devFfmpeg([
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `testsrc=size=640x360:rate=${FPS}:duration=${SOURCE_SECONDS}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:duration=${SOURCE_SECONDS}`,
    '-c:v', 'libx264', '-g', String(GOP), '-keyint_min', String(GOP), '-sc_threshold', '0',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source,
  ]);

  const probe = parseProbeOutput(await ffprobe(buildProbeArgs(source)));
  console.log(`  ${SOURCE_SECONDS}s @ ${FPS}fps, keyframe mỗi ${GOP / FPS}s, ${probe?.video?.codecName}`);
  check('ffprobe đọc được nguồn', !!probe && Math.abs(probe.durationSec - SOURCE_SECONDS) < 0.5,
    `đọc ra ${probe?.durationSec}s`);

  // ── Keyframe ───────────────────────────────────────────────────────────────
  console.log('\n─── Dò keyframe quanh điểm cắt 7.0s');
  const kfText = await ffprobe(buildKeyframeArgs(source, 0, 20));
  const keyframes = parseKeyframeOutput(kfText);
  console.log(`  tìm thấy: ${keyframes.slice(0, 8).map((k) => k.toFixed(1)).join(', ')} …`);

  const predicted = resolveCopyStart(7.0, keyframes);
  check('dự đoán keyframe trước 7.0s là 6.0s', Math.abs(predicted.actual - 6.0) < 0.05,
    `dự đoán ${predicted.actual}s`);
  check('dự đoán độ lệch 1.0s', Math.abs(predicted.driftSec - 1.0) < 0.05,
    `dự đoán lệch ${predicted.driftSec}s`);

  // ── Cắt stream-copy ────────────────────────────────────────────────────────
  console.log('\n─── Cắt chế độ COPY: yêu cầu 7.000s → 12.000s (5.000s)');
  const copyOut = join(work, 'copy.mp4');
  const copyArgs = buildCutArgs({
    inputPath: source, outputPath: copyOut, start: 7, end: 12, mode: 'copy',
    settings: { encoder: 'auto', quality: 20, overwrite: true }, probe,
  });
  console.log(`  ffmpeg ${copyArgs.join(' ').replace(work, '…')}`);
  const t0 = Date.now();
  await ffmpeg(copyArgs);
  const copyDur = await durationOf(copyOut);
  console.log(`  xong sau ${Date.now() - t0}ms, độ dài ${copyDur.toFixed(3)}s`);

  // A copy cut cannot start mid-GOP, so it backs up to the keyframe at 6.0 s and the clip is
  // 12.0 − 6.0 = 6.0 s long. What must hold is that it ENDS where it was asked to.
  const expectedCopyDur = 12 - predicted.actual;
  check(`COPY: độ dài ≈ ${expectedCopyDur}s (12.0s − keyframe ${predicted.actual}s)`,
    Math.abs(copyDur - expectedCopyDur) < 0.2, `ra ${copyDur.toFixed(3)}s`);
  check('COPY: kết thúc đúng chỗ yêu cầu (không lố sang 12.1s+)',
    copyDur <= expectedCopyDur + 0.2, `dài ${copyDur.toFixed(3)}s, tức vượt quá mốc 12.0s`);

  const refKf = join(work, 'ref_kf.png');
  const outCopy = join(work, 'out_copy.png');
  await frameAt(source, predicted.actual, refKf);
  await frameAt(copyOut, 0, outCopy);
  const ssimCopy = await ssim(refKf, outCopy);
  check(`COPY: khung đầu khớp nguồn tại ${predicted.actual}s`, ssimCopy > 0.98,
    `SSIM ${ssimCopy.toFixed(4)} (1.0 = giống hệt)`);

  /* ── COPY trên nguồn có start_time > 0 — .MTS/M2TS và .mov điện thoại (sửa 24/08) ─────────
   *
   * `-copyts -ss <viewer> … -to <end>` đọc HAI hệ toạ độ: FFmpeg tự cộng `start_time` của input
   * vào `-ss` (điểm VÀO khớp giờ người xem) nhưng `-to` so trên dấu thời gian GỐC chưa rebase —
   * nguồn start_time > 0 thì ĐUÔI clip ngắn đúng chừng ấy giây, exit 0, không ai thấy cho tới
   * khi khách xem. Mọi phép thử phía trên đều chạy mp4 start_time 0 nên mù ca này; đây là phép
   * thử ĐO ĐỎ TRƯỚC KHI SỬA: chưa bù thì 48 khung (1,6s) thay vì 90 khung (3,0s).
   *
   * Mẫu: remux -c copy sang MPEG-TS (muxer delay chuẩn ⇒ start_time 1,4667s — đo bằng chính
   * sidecar; .MTS/AVCHD thật cũng mang ~1,4s). BỎ audio: mpegts cho hình và tiếng hai mốc
   * start_time lệch nhau ~23ms và seek đầu vào của demuxer không index sẽ nhiễu — phép đo đuôi
   * cần mẫu mà điểm VÀO rơi đúng keyframe (viewer 2,0 = raw 3,4667 = keyframe thứ hai) để con
   * số ra là MỘT con số. `-map 0:a:0?` có dấu «?» nên nguồn câm vẫn hợp lệ như thật.
   */
  console.log('\n─── COPY trên nguồn start_time > 0 (MPEG-TS): đuôi không được cụt');
  const sourceTs = join(work, 'source.ts');
  // Remux bằng ffmpeg dev như mọi video mẫu (-c copy, không cần encoder); probe/cut đi binary được kiểm.
  await devFfmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-i', source, '-an', '-c:v', 'copy', '-f', 'mpegts', sourceTs]);
  const probeTs = parseProbeOutput(await ffprobe(buildProbeArgs(sourceTs)));
  // ĐỐI CHỨNG mẫu-số-0: mẫu phải THẬT SỰ mang start_time > 1s, không thì phép thử dưới vô nghĩa.
  check('mẫu .ts có start_time > 1s (mpegts muxer delay)',
    (probeTs?.startTimeSec ?? 0) > 1, `startTimeSec = ${probeTs?.startTimeSec}`);

  const tsOut = join(work, 'ts-copy.mp4');
  const tsArgs = buildCutArgs({
    inputPath: sourceTs, outputPath: tsOut, start: 2, end: 5, mode: 'copy',
    settings: { encoder: 'auto', quality: 20, overwrite: true }, probe: probeTs,
  });
  console.log(`  ffmpeg ${tsArgs.join(' ').replace(work, '…')}`);
  await ffmpeg(tsArgs);
  const tsDur = await durationOf(tsOut);
  console.log(`  yêu cầu [2,5] giờ-người-xem (3,000s), ra ${tsDur.toFixed(3)}s`);
  check('COPY start_time>0: đủ 3,0s — đuôi KHÔNG bị cắt cụt bằng start_time',
    Math.abs(tsDur - 3.0) < 0.2, `ra ${tsDur.toFixed(3)}s (lỗi cũ đo được 1,600s — thiếu đúng ${probeTs?.startTimeSec}s)`);

  // Companion (badge drift): resolveCopyStart phải so keyframe pts GỐC với giờ người xem + mốc nguồn.
  const kfTs = parseKeyframeOutput(await ffprobe(buildKeyframeArgs(sourceTs, 0, 10)));
  const stTs = probeTs?.startTimeSec ?? 0;
  const duBao = resolveCopyStart(3.0, kfTs, stTs);
  check('resolveCopyStart(3.0, kf gốc, startTime): keyframe trước là viewer 2.0',
    Math.abs(duBao.actual - 2.0) < 0.05, `actual = ${duBao.actual}`);
  check('resolveCopyStart: drift 1.0s theo giờ người xem, không lệch thêm start_time',
    Math.abs(duBao.driftSec - 1.0) < 0.05, `drift = ${duBao.driftSec}`);
  // ĐỐI CHỨNG: quên truyền startTime (lối cũ) thì drift nói dối — phép đo phải NHẠY với tham số.
  const duBaoCu = resolveCopyStart(3.0, kfTs);
  check('đối chứng: thiếu startTime thì drift sai (phép đo có nhạy)',
    Math.abs(duBaoCu.driftSec - 1.0) > 0.3, `drift = ${duBaoCu.driftSec}`);

  // ── Cắt chính xác ──────────────────────────────────────────────────────────
  console.log('\n─── Cắt chế độ PRECISE: yêu cầu 7.000s → 12.000s (5.000s)');
  const hwEncoder = await resolveHostHwEncoder(probe);
  console.log(`  chip nén của máy này: ${hwEncoder ?? 'không có — dùng libx264'}`);
  const preciseOut = join(work, 'precise.mp4');
  const preciseArgs = buildCutArgs({
    inputPath: source, outputPath: preciseOut, start: 7, end: 12, mode: 'precise',
    settings: { encoder: 'h264', quality: 20, overwrite: true }, probe,
    hwEncoder,
  });
  console.log(`  ffmpeg ${preciseArgs.join(' ').replace(work, '…')}`);
  const t1 = Date.now();
  await ffmpeg(preciseArgs);
  const preciseDur = await durationOf(preciseOut);
  console.log(`  xong sau ${Date.now() - t1}ms, độ dài ${preciseDur.toFixed(3)}s`);

  check('PRECISE: độ dài ≈ 5s', Math.abs(preciseDur - 5) < 0.1, `ra ${preciseDur.toFixed(3)}s`);

  const outPrecise = join(work, 'out_precise.png');
  await frameAt(preciseOut, 0, outPrecise);

  /**
   * Which frame the clip opens on, decided by ARGMAX rather than by an absolute score.
   *
   * `ssim > 0.9` was the rule here, and it was two claims wearing one number: that the cut opened on
   * the requested frame, and that the encoder rendered it faithfully. Only the first belongs to this
   * file. On the Mac the two agreed by luck — libx264 and VideoToolbox both clear 0.98 on this
   * pattern — but fidelity is the chip's own property, not evidence about the seek. Measured here on
   * the identical cut: 0.9889 through libx264, 0.8604 through `h264_amf`, and asking AMF for
   * near-lossless (`-qp 10`) moves it only to 0.8625. Nothing was wrong with the clip; the threshold
   * was reading AMD's rendition of a synthetic test pattern as a seek error, and on a Windows machine
   * with an AMD card that is every run.
   *
   * So the seek is proven the way it can be proven on any chip: the opening frame must resemble the
   * source at the requested instant MORE than it resembles the source anywhere else. Both encoders
   * fall off monotonically either side of 7.0 s and peak on it —
   *   libx264   6.0→0.9076  6.5→0.9342  7.0→0.9889  7.5→0.9452  8.0→0.9056
   *   h264_amf  6.0→0.8028  6.5→0.8161  7.0→0.8604  7.5→0.8282  8.0→0.8027
   * — so the ordering is the invariant and the magnitude is not. The floor below is separate, and
   * only catches an output that is not a picture of the source at all.
   */
  const sweep = [6.0, 6.5, 7.0, 7.5, 8.0];
  const scores: { t: number; value: number }[] = [];
  for (const t of sweep) {
    const png = join(work, `ref_${t.toFixed(1)}.png`);
    await frameAt(source, t, png);
    scores.push({ t, value: await ssim(png, outPrecise) });
  }
  console.log(`  khớp khung nguồn: ${scores.map((s) => `${s.t.toFixed(1)}s=${s.value.toFixed(4)}`).join('  ')}`);

  const best = scores.reduce((a, b) => (b.value > a.value ? b : a));
  const atRequested = scores.find((s) => s.t === 7.0)!.value;
  check('PRECISE: khung đầu khớp mốc 7.0s hơn mọi mốc khác', best.t === 7.0,
    `khớp nhất tại ${best.t.toFixed(1)}s (SSIM ${best.value.toFixed(4)}), lẽ ra phải là 7.0s`);
  check('PRECISE: khung đầu đúng là hình ảnh của nguồn', atRequested > 0.7,
    `SSIM ${atRequested.toFixed(4)} tại 7.0s — quá thấp để coi là cùng một cảnh`);

  // Chứng minh hai chế độ thực sự khác nhau — nếu giống hệt thì phép thử vô nghĩa
  const ssimCross = await ssim(outCopy, outPrecise);
  check('COPY và PRECISE bắt đầu ở khung KHÁC nhau', ssimCross < 0.98,
    `SSIM ${ssimCross.toFixed(4)} — hai chế độ cho cùng kết quả, phép thử không phân biệt được`);

  // ── MERGE: cắt 2 mảnh precise rồi nối bằng concat demuxer ──────────────────
  //
  // Đúng đường mà engine/native.ts chạy cho một nhóm gộp: từng mảnh qua buildCutArgs (ở đây
  // ép precise cả nhóm — quy tắc đồng nhất codec), danh sách dạng `file '<path>'`, rồi
  // buildConcatArgs stream-copy. Phép thử là SỐ HỌC trên file thật: tổng độ dài, và file ra
  // mở được (durationOf chính là một cú ffprobe).
  console.log('\n─── MERGE: 7.0→9.0 + 10.0→12.0 nối thành một file 4.0s');
  const pieceA = join(work, 'piece-000.mp4');
  const pieceB = join(work, 'piece-001.mp4');
  for (const [pieceOut, from, to] of [[pieceA, 7, 9], [pieceB, 10, 12]] as const) {
    await ffmpeg(buildCutArgs({
      inputPath: source, outputPath: pieceOut, start: from, end: to, mode: 'precise',
      settings: { encoder: 'h264', quality: 20, overwrite: true }, probe,
      hwEncoder,
    }));
  }
  const listPath = join(work, 'concat.txt');
  writeFileSync(listPath, [pieceA, pieceB].map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const mergedOut = join(work, 'merged.mp4');
  const concatArgs = buildConcatArgs(listPath, mergedOut);
  console.log(`  ffmpeg ${concatArgs.join(' ').replace(work, '…')}`);
  await ffmpeg(concatArgs);
  const mergedDur = await durationOf(mergedOut);
  check('MERGE: độ dài ≈ 4s (2s + 2s)', Math.abs(mergedDur - 4) < 0.2, `ra ${mergedDur.toFixed(3)}s`);
  check('MERGE: concat là stream copy (-c copy) + faststart cho mp4',
    concatArgs.includes('copy') && concatArgs.includes('+faststart'),
    `argv: ${concatArgs.join(' ')}`);
  const outMergedStart = join(work, 'out_merged_start.png');
  await frameAt(mergedOut, 0, outMergedStart);
  const ssimMergedStart = await ssim(outPrecise, outMergedStart);
  check('MERGE: khung đầu là khung đầu của mảnh 1 (mốc 7.0s)', ssimMergedStart > 0.95,
    `SSIM ${ssimMergedStart.toFixed(4)} so với khung đầu bản PRECISE 7.0s`);

  /* ── OVERLAY ẢNH XOAY — bộ lọc `rotate` chạy THẬT, và bốn góc thừa TRONG SUỐT (FC-12 xoay) ──
   *
   * VÌ SAO PHẢI ĐO CHỨ KHÔNG TIN: chính file này ra đời một phần vì `drawtext` — một bộ lọc TUỲ
   * CHỌN mà bản ffmpeg của studio không có, và cả đường caption đã chết trên máy nó được viết
   * cho. `rotate` cũng là một cái tên trong tài liệu cho tới khi có ai chạy nó trên đúng binary
   * mà bản cài dùng. Hai điều được đo ở đây, bằng SỐ trên PIXEL của file ra:
   *   1. lệnh cắt mang chuỗi `rotate=…:c=black@0` được binary NHẬN (clip ra đủ độ dài, mở được);
   *   2. bốn góc thừa mà phép xoay sinh ra là TRONG SUỐT, không phải nền đen — tức `c=black@0` ăn
   *      thật. Sai chỗ này thì mọi logo xoay đều đeo một cái khung đen, và không gate nào khác
   *      trong cây này nhìn thấy.
   * Phép thử: logo đỏ 100×100 đặt giữa khung 640×360, cao 50% khung ⇒ ô 180×180 ở (230,90)–
   * (410,270). Xoay 45° biến ô ấy thành hình thoi; góc (235,95) của ô CŨ nằm NGOÀI hình thoi
   * (toạ độ trong hệ chữ: |x'| ≈ 120 > 90), nên ở đó phải nhìn thấy đúng cái nền của bản đối
   * chứng không overlay. */
  console.log('\n─── OVERLAY ẢNH XOAY: rotate chạy thật, góc thừa trong suốt');
  const logoPng = join(work, 'logo-do.png');
  await devFfmpeg([
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=red:s=100x100:d=1,format=rgba', '-frames:v', '1', logoPng,
  ]);
  const anhBase = {
    path: logoPng,
    positionX: 50,
    positionY: 50,
    opacity: 1,
    heightPercent: 50,
    startSec: 0,
    endSec: 2,
  };
  const yeuCau = (out: string, rotationDeg?: number) => ({
    inputPath: source, outputPath: out, start: 7, end: 9, mode: 'precise' as const,
    settings: { encoder: 'h264' as const, quality: 20, overwrite: true }, probe, hwEncoder,
    addIns: { images: [rotationDeg === undefined ? anhBase : { ...anhBase, rotationDeg }] },
  });
  /* Hai dãy tham số so byte-một phải khác nhau ĐÚNG một chỗ, nên chúng phải cùng đường ra —
     dùng chung một `outputPath` giả cho phép so, rồi mới dựng thật vào hai file riêng. */
  const chungOut = join(work, 'ov-so-sanh.mp4');
  const argThang = buildCutArgs(yeuCau(chungOut));
  const argXoay = buildCutArgs(yeuCau(chungOut, 45));
  check('VẮNG rotationDeg ⇒ chuỗi lọc KHÔNG có mắt xích rotate nào',
    argThang.every((a) => !a.includes('rotate=')), argThang.join(' '));
  check('CÓ rotationDeg ⇒ đúng một mắt xích rotate=…:c=black@0',
    argXoay.filter((a) => a.includes('rotate=a=')).length === 1 && argXoay.join(' ').includes(':c=black@0'),
    argXoay.join(' '));
  check('xoay chỉ đổi ĐÚNG một phần tử argv (chuỗi -filter_complex), không đụng gì khác',
    argThang.length === argXoay.length && argThang.filter((a, i) => a !== argXoay[i]).length === 1,
    `${argThang.filter((a, i) => a !== argXoay[i]).length} phần tử lệch`);

  const doiChungOut = join(work, 'ov-khong.mp4');
  await ffmpeg(buildCutArgs({
    inputPath: source, outputPath: doiChungOut, start: 7, end: 9, mode: 'precise',
    settings: { encoder: 'h264', quality: 20, overwrite: true }, probe, hwEncoder,
  }));
  await ffmpeg(buildCutArgs(yeuCau(join(work, "ov-thang.mp4"))));
  await ffmpeg(buildCutArgs(yeuCau(join(work, "ov-xoay.mp4"), 45)));
  const durXoay = await durationOf(join(work, 'ov-xoay.mp4'));
  check('clip có overlay xoay dựng xong, độ dài ≈ 2s', Math.abs(durXoay - 2) < 0.15, `ra ${durXoay.toFixed(3)}s`);

  const khungKhong = join(work, 'f-khong.png');
  const khungThang = join(work, 'f-thang.png');
  const khungXoay = join(work, 'f-xoay.png');
  await frameAt(doiChungOut, 1, khungKhong);
  await frameAt(join(work, 'ov-thang.mp4'), 1, khungThang);
  await frameAt(join(work, 'ov-xoay.mp4'), 1, khungXoay);

  const doTuoi = (p: [number, number, number]) => p[0] > 150 && p[1] < 100 && p[2] < 100;
  const tamThang = await pixelAt(khungThang, 320, 180);
  const tamXoay = await pixelAt(khungXoay, 320, 180);
  check('tâm khung: logo có mặt ở CẢ hai bản (xoay không làm overlay trôi đi đâu)',
    doTuoi(tamThang) && doTuoi(tamXoay), `thẳng ${tamThang} · xoay ${tamXoay}`);

  const gocThang = await pixelAt(khungThang, 235, 95);
  const gocXoay = await pixelAt(khungXoay, 235, 95);
  const gocKhong = await pixelAt(khungKhong, 235, 95);
  check('góc ô CHƯA xoay là logo ở bản không xoay (điểm đo nằm đúng trong ô)', doTuoi(gocThang), `${gocThang}`);
  const lech = Math.max(...gocXoay.map((v, i) => Math.abs(v - gocKhong[i])));
  check('góc thừa sau khi xoay TRONG SUỐT — thấy đúng nền, không phải nền đen (c=black@0 ăn thật)',
    !doTuoi(gocXoay) && lech <= 16, `xoay ${gocXoay} vs không-overlay ${gocKhong} (lệch ${lech})`);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * CHỈNH MÀU CƠ BẢN — chín núm kiểu CapCut (mũi MÀU, 04/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Ba câu hỏi, và câu thứ nhất là câu nặng nhất:
   *
   *   1. NÚM BẰNG 0 KHÔNG ĐƯỢC SINH RA MỘT BYTE ARGV NÀO. Đường không-chỉnh phải TRÙNG BIT với
   *      hôm qua — không thì cả kho clip đã cắt của Đại ca stale một lượt chỉ vì cập nhật app
   *      (WS-FAST-CUT §4.4 luật 4), và mọi phép so byte của các gate cũ đỏ theo. Đo bằng cách so HAI dãy
   *      argv phần tử-một, không phải bằng «không thấy chữ eq»: một mắt lọc trung tính lọt vào
   *      chỗ khác trong dãy vẫn là một file ra khác byte.
   *   2. MỖI NÚM SINH ĐÚNG MẮT LỌC CỦA NÓ, và chỉ nó. Chín phép tự sinh từ chính bảng
   *      `KHOA_CHINH_MAU`, nên thêm một núm mà quên ánh xạ là gate đỏ ngay, không phải sáu tháng
   *      sau trên một băng đã giao.
   *   3. THỨ TỰ: cụm màu SAU `[vbase]`, TRƯỚC `lut3d`, TRƯỚC `overlay`. LUT là bước «nhìn cuối»
   *      (lý do đầy đủ ở `planAddIns`), và chữ/logo không được ăn màu của hình. Phép nghịch của
   *      phép này là đảo hai khối trong `planAddIns`.
   *
   * Rồi một lượt RENDER THẬT bằng chính binary đang kiểm: một filtergraph đúng cú pháp trên giấy
   * mà ffmpeg từ chối thì mọi phép trên chỉ chứng minh được rằng ta biết tự nói chuyện với mình.
   */
  console.log('\n─── CHỈNH MÀU: 0 ⇒ không một byte argv; mỗi núm một mắt lọc; màu trước LUT trước chữ');
  {
    const mauOut = join(work, 'mau-so-sanh.mp4');
    const yeuCauMau = (mau: ChinhMau | null) => ({
      inputPath: source, outputPath: mauOut, start: 7, end: 9, mode: 'precise' as const,
      settings: { encoder: 'h264' as const, quality: 20, overwrite: true }, probe, hwEncoder,
      addIns: mau ? ({ chinhMau: mau } as ClipAddIns) : null,
    });
    const argTron = buildCutArgs(yeuCauMau(null));
    const moiNum0 = Object.fromEntries(KHOA_CHINH_MAU.map((k) => [k, 0])) as ChinhMau;
    const argKhong0 = buildCutArgs(yeuCauMau(moiNum0));
    check(
      'CHÍN núm bằng 0 ⇒ argv TRÙNG BIT với clip chưa từng nghe tới chỉnh màu',
      argTron.length === argKhong0.length && argTron.every((a, i) => a === argKhong0[i]),
      `lệch ${argTron.filter((a, i) => a !== argKhong0[i]).length} phần tử — ` +
        `[${argKhong0.filter((a, i) => a !== argTron[i]).join(' ')}]`,
    );

    /* Mỗi núm ⇒ ĐÚNG mắt lọc của nó. Bảng ánh xạ ở đây là bản chép ĐỘC LẬP của `mauSteps`, cố ý:
       một phép thử gọi lại chính hàm đang kiểm chỉ chứng minh hàm ấy tất định. */
    const CHO: Record<KhoaChinhMau, RegExp> = {
      phoiSang: /(^|[;,\[\]])eq=[^;,]*brightness=/,
      tuongPhan: /(^|[;,\[\]])eq=[^;,]*contrast=/,
      baoHoa: /(^|[;,\[\]])eq=[^;,]*saturation=/,
      ruc: /vibrance=intensity=/,
      nhietMau: /colortemperature=temperature=/,
      sacAm: /colorchannelmixer=rr=/,
      vungSang: /curves=master=0\/0 [\d.]+\/[\d.]+ 0\.75\//,
      vungToi: /curves=master=0\/0 0\.25\//,
      net: /unsharp=5:5:/,
    };
    /* Vùng sáng và vùng tối CHIA NHAU một mắt `curves`, nên mỗi cái một mình vẫn để lại điểm mặc
       định của cái kia trong chuỗi — đó là đúng, không phải rò rỉ. Mọi cặp núm khác thì không có
       lý do nào để dính nhau. */
    const ANH_EM: Partial<Record<KhoaChinhMau, KhoaChinhMau>> = { vungSang: 'vungToi', vungToi: 'vungSang' };
    for (const khoa of KHOA_CHINH_MAU) {
      const dt = doThiCua(buildCutArgs(yeuCauMau({ [khoa]: khoa === 'net' ? 60 : 40 })));
      const thua = KHOA_CHINH_MAU.filter((k) => k !== khoa && k !== ANH_EM[khoa] && CHO[k].test(dt));
      check(
        `núm ${khoa} ⇒ đúng mắt lọc của nó, và KHÔNG kéo theo mắt lọc của núm khác`,
        CHO[khoa].test(dt) && thua.length === 0,
        `filter_complex = [${dt}]${thua.length ? ` — kéo theo ${thua.join(',')}` : ''}`,
      );
    }

    /* `eq` là MỘT mắt lọc cho cả ba núm nó phục vụ — ba mắt `eq` nối nhau là ba lượt đọc-ghi
       toàn khung cho một phép tính mà một lượt làm xong. */
    const dtBa = doThiCua(buildCutArgs(yeuCauMau({ phoiSang: 20, tuongPhan: -20, baoHoa: 30 })));
    check(
      'phơi sáng + tương phản + bão hoà ⇒ ĐÚNG MỘT mắt lọc `eq`, không phải ba',
      (dtBa.match(/eq=/g) ?? []).length === 1 && /eq=brightness=[^:]+:contrast=[^:]+:saturation=/.test(dtBa),
      `filter_complex = [${dtBa}]`,
    );
    /* Hai núm vùng sáng/tối ⇒ MỘT `curves`, hai điểm trên cùng một đường. Hai mắt `curves` nối
       nhau là hai lần nội suy, và kết quả KHÔNG bằng một lần với cả hai điểm. */
    const dtVung = doThiCua(buildCutArgs(yeuCauMau({ vungSang: -25, vungToi: 25 })));
    check(
      'vùng sáng + vùng tối ⇒ ĐÚNG MỘT mắt lọc `curves`, hai điểm trên một đường',
      (dtVung.match(/curves=/g) ?? []).length === 1 &&
        dtVung.includes('curves=master=0/0 0.25/0.3 0.75/0.7 1/1'),
      `filter_complex = [${dtVung}]`,
    );

    /* NHIỆT MÀU CHẠY NGƯỢC CHIỀU KELVIN — đo được, không đoán: `temperature=3000` cho hình ẤM.
       Núm DƯƠNG là «ấm hơn», nên nó phải HẠ Kelvin xuống dưới 6500. Viết cộng thay vì trừ là núm
       chạy ngược, và nó chạy ngược một cách khó thấy vì 0 vẫn đúng. */
    const kelvin = (v: number) =>
      Number(/colortemperature=temperature=([\d.]+)/.exec(doThiCua(buildCutArgs(yeuCauMau({ nhietMau: v }))))?.[1] ?? '6500');
    check(
      'núm nhiệt DƯƠNG ⇒ Kelvin THẤP hơn 6500 (ấm), núm ÂM ⇒ cao hơn',
      kelvin(100) < 6500 && kelvin(-100) > 6500 && kelvin(100) >= 1000 && kelvin(-100) <= 40000,
      `+100 ⇒ ${kelvin(100)} K · −100 ⇒ ${kelvin(-100)} K`,
    );

    /* THỨ TỰ — cụm màu SAU [vbase], TRƯỚC lut3d, TRƯỚC overlay. */
    const dtThuTu = doThiCua(buildCutArgs({
      ...yeuCauMau({ phoiSang: 20 }),
      addIns: {
        chinhMau: { phoiSang: 20 },
        lut: { id: 'seoul/Peach 01', cuongDo: 1, cubePath: '/tmp/scene-splitter-merge-42/lut_000000.cube' },
        images: [{ ...anhBase, path: logoPng }],
      } as ClipAddIns,
    }));
    check(
      'mẫu khác rỗng: filtergraph có CẢ eq, lut3d LẪN overlay',
      dtThuTu.includes('eq=') && dtThuTu.includes('lut3d=file=') && dtThuTu.includes('overlay='),
      `filter_complex = [${dtThuTu}]`,
    );
    check(
      'cụm màu đứng SAU [vbase] và TRƯỚC lut3d (LUT là bước «nhìn cuối»)',
      dtThuTu.indexOf('[vbase]') >= 0 &&
        dtThuTu.indexOf('eq=') > dtThuTu.indexOf('[vbase]') &&
        dtThuTu.indexOf('eq=') < dtThuTu.indexOf('lut3d=file='),
      `filter_complex = [${dtThuTu}] — nắn một hình đã qua bảng tra là kéo pixel ra khỏi đúng cái ` +
        `dải mà LUT vừa đặt chúng vào`,
    );
    check(
      'cụm màu đứng TRƯỚC overlay (chữ và logo không ăn màu của hình)',
      dtThuTu.indexOf('eq=') < dtThuTu.indexOf('overlay='),
      `filter_complex = [${dtThuTu}] — logo có mã màu thương hiệu cố định sẽ ngả vàng theo núm ` +
        `Nhiệt màu của từng clip`,
    );

    /* RENDER THẬT — chín núm cùng lúc, qua chính binary đang kiểm. */
    const mauThat = join(work, 'mau-that.mp4');
    const chinNum: ChinhMau = {
      phoiSang: 20, tuongPhan: 15, baoHoa: 25, ruc: 30, nhietMau: 40,
      sacAm: -20, vungSang: -15, vungToi: 20, net: 35,
    };
    await ffmpeg(buildCutArgs({ ...yeuCauMau(chinNum), outputPath: mauThat }));
    const durMau = await durationOf(mauThat);
    check('CHÍN núm cùng lúc: ffmpeg thật dựng xong clip, độ dài ≈ 2 s',
      Math.abs(durMau - 2) < 0.15, `ra ${durMau.toFixed(3)} s`);

    /* Và nó thật sự ĐỔI PIXEL — một filtergraph chạy xong mà hình y hệt là một filtergraph
       không làm gì. So với bản đối chứng đã dựng ở khối overlay ngay trên (cùng đoạn 7→9 s). */
    const khungMau = join(work, 'f-mau.png');
    await frameAt(mauThat, 1, khungMau);
    const pxMau = await pixelAt(khungMau, 320, 180);
    const pxGoc = await pixelAt(khungKhong, 320, 180);
    const lechMau = Math.max(...pxMau.map((v, i) => Math.abs(v - pxGoc[i])));
    check('chín núm ĐỔI THẬT pixel giữa khung (không phải một chuỗi lọc chạy suông)',
      lechMau > 8, `màu ${pxMau} vs gốc ${pxGoc} (lệch ${lechMau})`);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * MỊN DA — hai núm, thuần ffmpeg, có mặt nạ (mũi DA, 04/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * NĂM câu hỏi, và câu thứ nhất lại là câu nặng nhất — cùng câu mà cụm chỉnh màu ngay trên phải
   * trả lời, vì nó là lời hứa chung của mọi núm mới: núm bằng 0 KHÔNG được sinh ra một byte argv.
   *
   *   1. HAI núm bằng 0 ⇒ argv TRÙNG BIT với clip chưa từng nghe tới mịn da.
   *   2. Mỗi núm sinh ĐÚNG cụm mắt lọc của nó, và núm «đều màu» một mình KHÔNG được kéo theo cả
   *      nhân làm mịn của núm «mịn» (nó chỉ cần một `gblur` trên hai mặt phẳng màu). Nhân làm mịn
   *      từ 05/09 là port GPUPixel: `avgblur` (hộp) + `blend=difference` + `lut` (kMin) + `maskedmerge`
   *      — KHÔNG còn cỗ tách tần `grainextract`/`lutyuv`/`grainmerge` của 04/09.
   *   3. THỨ TỰ: mịn da SAU `[vbase]`, TRƯỚC `eq`, TRƯỚC `lut3d`, TRƯỚC `overlay`. Đây KHÔNG phải
   *      sở thích — mặt nạ da đọc Cb/Cr của khung CHƯA nhuộm; đặt sau một LUT ngả ấm là nền và
   *      tóc trôi VÀO mặt nạ. Phép nghịch: đảo hai khối trong `planAddIns`.
   *   4. KHÔNG MỘT DẤU PHẨY nào trong giá trị tuỳ chọn của cụm. Dấu phẩy là ký tự TÁCH MẮT LỌC
   *      của filtergraph, và cả file `ffmpegArgs.ts` cảnh báo về đúng họ bẫy ấy (`lut3d=file=`,
   *      `ass=`). Cụm này cố ý dựng bằng `lut` + `blend` thay vì `geq` một phần vì lý do đó — phép
   *      thử này ghim lại lựa chọn ấy, để lần sau ai đó «rút gọn» về `geq=…clip(x,0,1)…` thì đỏ.
   *   5. σ ĐI THEO CHIỀU CAO KHUNG. σ = 12 nghĩa là «≈25 px» trên khung 1920; cố định nó là núm
   *      «mịn 50» cho hai kết quả khác nhau trên 1080p và trên 4K.
   *
   * Rồi một lượt RENDER THẬT — 18 mắt lọc đúng cú pháp trên giấy mà ffmpeg từ chối thì mọi phép
   * trên chỉ chứng minh được rằng ta biết tự nói chuyện với mình. Và một phép thử SỐ HỌC trên
   * chính sáu ngưỡng: mặt nạ phải NHẬN màu da và LOẠI màu tóc.
   */
  console.log('\n─── MỊN DA: 0 ⇒ không một byte argv; mặt nạ nhận da loại tóc; da trước màu trước LUT');
  {
    const daOut = join(work, 'da-so-sanh.mp4');
    const yeuCauDa = (da: MinDa | null) => ({
      inputPath: source, outputPath: daOut, start: 7, end: 9, mode: 'precise' as const,
      settings: { encoder: 'h264' as const, quality: 20, overwrite: true }, probe, hwEncoder,
      addIns: da ? ({ minDa: da } as ClipAddIns) : null,
    });
    const argTronDa = buildCutArgs(yeuCauDa(null));
    const argKhong0Da = buildCutArgs(yeuCauDa({ min: 0, deu: 0 }));
    check(
      'HAI núm bằng 0 ⇒ argv TRÙNG BIT với clip chưa từng nghe tới mịn da',
      argTronDa.length === argKhong0Da.length && argTronDa.every((a, i) => a === argKhong0Da[i]),
      `lệch ${argTronDa.filter((a, i) => a !== argKhong0Da[i]).length} phần tử`,
    );

    const dtMin = doThiCua(buildCutArgs(yeuCauDa({ min: 60 })));
    const dtDeu = doThiCua(buildCutArgs(yeuCauDa({ deu: 60 })));
    check(
      'núm «mịn da» (60) ⇒ nhân GPUPixel: avgblur (hộp) + blend=difference + lut2 (kMin + cửa cấu trúc, Q3) + maskedmerge; KHÔNG còn cỗ tách tần',
      /avgblur=sizeX=\d+:sizeY=\d+/.test(dtMin) && dtMin.includes('blend=all_mode=difference') &&
        /lut2=c0='[\d.]+\/\(1\+\([\d.]+\*x\*x\+[\d.]+\*y\*y\)\/65025\)'/.test(dtMin) && dtMin.includes('maskedmerge') &&
        !dtMin.includes('grainextract') && !dtMin.includes('grainmerge') && !dtMin.includes('lutyuv='),
      `filter_complex = [${dtMin}]`,
    );
    /* Q3 (26/09, thay dốc A5) — CỬA CẤU TRÚC chỉ mở TRÊN mức 50: mọi mức 1…50 mang ĐÚNG chuỗi cũ (split=3 · mắt `lut` hằng
       500 của GPUPixel), không `lut2`/hộp nhỏ (argv trùng từng byte bản 3.4/3.5); mức 51 trở lên `lut2` với độ lợi G(β)
       tăng dần, hộp nhỏ r và hộp R của hiệu hai hộp. Đối chứng: mức 51 PHẢI mang `lut2` (phép không câm). */
    const kMinCua = (m: number) => doThiCua(buildCutArgs(yeuCauDa({ min: m })));
    const lech50 = Array.from({ length: 50 }, (_, i) => i + 1).filter((m) => {
      const dt = kMinCua(m);
      return !dt.includes('/(1+500*val*val/65025)') || dt.includes('lut2=') || dt.includes('_nho]') || !dt.includes('split=3[vda_s0]');
    });
    const gCua = (m: number) => kMinCua(m).match(/lut2=c0='[\d.]+\/\(1\+\(500\*x\*x\+([\d.]+)\*y\*y\)\/65025\)'/)?.[1];
    check('Q3 · mịn 1…50 ⇒ chuỗi cũ: `lut` hằng 500, không cửa cấu trúc (argv trùng bản 3.5); mịn 51 ⇒ `lut2` + hộp nhỏ + hộp của hiệu (đối chứng)',
      lech50.length === 0 && gCua(51) === num(doLoiCauTruc(0.51)) && /avgblur=sizeX=\d+:sizeY=\d+\[\w+_nho\]/.test(kMinCua(51)) &&
        /blend=all_mode=difference,extractplanes=y,avgblur=sizeX=\d+:sizeY=\d+\[\w+_ct\]/.test(kMinCua(51)),
      `lệch ở ${lech50.join(',')} · mức 51 G = ${gCua(51)}`);
    const gs = Array.from({ length: 101 }, (_, m) => doLoiCauTruc(m / 100));
    check(`Q3 · độ lợi cửa cấu trúc tăng ĐƠN ĐIỆU theo mức, 0 tới mức 50, mức 100 = ${num(doLoiCauTruc(1))} (= DO_LOI_CAU_TRUC ${DO_LOI_CAU_TRUC})`,
      gs.every((g, i) => i === 0 || g >= gs[i - 1]) && gs[50] === 0 && gCua(100) === num(DO_LOI_CAU_TRUC) && doLoiCauTruc(1) === DO_LOI_CAU_TRUC,
      `mức 100 trong argv = ${gCua(100)}`);
    check(
      'núm «đều màu da» một mình ⇒ CHỈ `gblur=…:planes=6` + mặt nạ, KHÔNG kéo theo nhân làm mịn',
      /gblur=sigma=[\d.]+:planes=6/.test(dtDeu) && dtDeu.includes('maskedmerge') &&
        !dtDeu.includes('avgblur') && !dtDeu.includes('difference'),
      `filter_complex = [${dtDeu}] — 18 mắt lọc cho một phép mà một mắt làm xong`,
    );
    check(
      'mặt nạ luôn nhân đủ SÁU dốc (ba mặt phẳng × lên/xuống) rồi mới nhân ba mặt phẳng; nhân thêm ĐÚNG MỘT lần với kMin',
      (dtMin.match(/blend=all_mode=multiply/g) ?? []).length === 6 &&
        (dtDeu.match(/blend=all_mode=multiply/g) ?? []).length === 5 &&
        dtMin.includes('mergeplanes=0x001020:yuv444p') && dtMin.includes('extractplanes=y+u+v'),
      `filter_complex = [${dtMin}]`,
    );
    /* NÚM THỨ BA «TRẮNG DA» (05/09): bảng 25³ qua `lut3d=file=` — CHỈ khi đã dọn sân (`cubePath`),
       chưa dọn thì clip chỉ-có-trắng TRÙNG BIT với clip không hiệu ứng (cùng luật «chưa dọn thì
       chưa nung» của LUT màu), và có sân thì mặt nạ nhân hệ số rồi `maskedmerge`. */
    const argTrangChuaSan = buildCutArgs(yeuCauDa({ trang: 60 }));
    check(
      'núm «trắng da» CHƯA dọn sân ⇒ argv TRÙNG BIT với clip không hiệu ứng (không `lut3d=file=<hư không>`)',
      argTronDa.length === argTrangChuaSan.length && argTronDa.every((a, i) => a === argTrangChuaSan[i]),
      `lệch ${argTronDa.filter((a, i) => a !== argTrangChuaSan[i]).length} phần tử`,
    );
    const dtTrang = doThiCua(buildCutArgs(yeuCauDa({ trang: 60, cubePath: '/tmp/scene-splitter-merge-42/trangda_25.cube' } as MinDa)));
    check(
      'núm «trắng da» ĐÃ dọn sân ⇒ lut3d=file=<sân>,format=yuv444p + mặt nạ nhân hệ số + maskedmerge, không avgblur',
      dtTrang.includes('lut3d=file=/tmp/scene-splitter-merge-42/trangda_25.cube,format=yuv444p') &&
        /lut=y='val\*0\.3'/.test(dtTrang) && dtTrang.includes('maskedmerge') && !dtTrang.includes('avgblur'),
      `filter_complex = [${dtTrang}]`,
    );
    const dtBa = doThiCua(buildCutArgs(yeuCauDa({ min: 40, deu: 30, trang: 50, cubePath: '/tmp/scene-splitter-merge-42/trangda_25.cube' } as MinDa)));
    check(
      'ba núm cùng lúc ⇒ thứ tự mịn → đều → trắng, mặt nạ chia đúng ba khách (split=3 sau gblur mặt nạ)',
      dtBa.indexOf('avgblur') < dtBa.indexOf(':planes=6') && dtBa.indexOf(':planes=6') < dtBa.indexOf('lut3d=file=') &&
        /gblur=sigma=[\d.]+,split=3/.test(dtBa) && (dtBa.match(/maskedmerge/g) ?? []).length === 3,
      `filter_complex = [${dtBa}]`,
    );

    /* KHÔNG MỘT DẤU PHẨY trong giá trị tuỳ chọn — xem câu 4 ở khối chú thích trên. Đo bằng cách
       tách filtergraph theo dấu `;` rồi theo dấu `,`: mỗi mảnh phải là MỘT mắt lọc hợp lệ, tức
       khớp `[nhãn]*tên=…`. Một dấu phẩy lọt vào bên trong `lut=y='…'` sẽ cắt biểu thức làm đôi và
       nửa sau không còn là tên mắt lọc nào. */
    const manh = dtMin.split(';').flatMap((c) => c.split(','));
    const hong = manh.filter((m) => !/^(\[[^\]]+\])*[a-z0-9_]+(=.*)?(\[[^\]]+\])*$/.test(m.trim()));
    check(
      'không một DẤU PHẨY nào lọt vào giá trị tuỳ chọn (bẫy escape hai lần của filtergraph)',
      hong.length === 0,
      `mảnh không đọc được thành mắt lọc: [${hong.join('] [')}]`,
    );

    /* σ VÀ BÁN KÍNH HỘP ĐI THEO CHIỀU CAO KHUNG — cùng núm, hai khổ, hai bộ số. */
    const sigmaCua = (h: number) => {
      const p = probe ? { ...probe, video: probe.video ? { ...probe.video, height: h } : probe.video } : probe;
      const dt = doThiCua(buildCutArgs({ ...yeuCauDa({ min: 60 }), probe: p }));
      return [...(dt.match(/gblur=sigma=([\d.]+)/g) ?? []), ...(dt.match(/avgblur=sizeX=\d+/g) ?? [])].join(' ');
    };
    check(
      'σ và bán kính hộp đi theo CHIỀU CAO khung: 1920 (R = 12) và 960 (R = 6) cho hai bộ số khác nhau',
      sigmaCua(1920) !== sigmaCua(960) && sigmaCua(1920).includes('avgblur=sizeX=12') && sigmaCua(960).includes('avgblur=sizeX=6'),
      `1920 ⇒ [${sigmaCua(1920)}] · 960 ⇒ [${sigmaCua(960)}]`,
    );

    /* THỨ TỰ — da SAU [vbase], TRƯỚC eq, TRƯỚC lut3d, TRƯỚC overlay. */
    const dtThuTuDa = doThiCua(buildCutArgs({
      ...yeuCauDa({ min: 50 }),
      addIns: {
        minDa: { min: 50 },
        chinhMau: { phoiSang: 20 },
        lut: { id: 'seoul/Peach 01', cuongDo: 1, cubePath: '/tmp/scene-splitter-merge-42/lut_000000.cube' },
        images: [{ ...anhBase, path: logoPng }],
      } as ClipAddIns,
    }));
    const viTriDa = dtThuTuDa.indexOf('maskedmerge');
    check(
      'cụm da đứng SAU [vbase] và TRƯỚC eq / lut3d / overlay (mặt nạ đọc Cb/Cr của hình CHƯA nhuộm)',
      viTriDa > dtThuTuDa.indexOf('[vbase]') &&
        viTriDa < dtThuTuDa.indexOf('eq=') &&
        viTriDa < dtThuTuDa.indexOf('lut3d=file=') &&
        viTriDa < dtThuTuDa.indexOf('overlay='),
      `filter_complex = [${dtThuTuDa}] — một LUT ngả ấm đẩy Cr cả khung lên, nền và tóc trôi VÀO ` +
        `mặt nạ da và cái núm ngừng hoạt động đúng trên những clip đã cân màu`,
    );

    /* SÁU NGƯỠNG PHẢI CÒN NHẬN RA DA. Phép thử SỐ HỌC trên chính `NGUONG_DA` — không qua ffmpeg,
       nên nó đỏ ngay ở giây đầu nếu ai đó chỉnh một ngưỡng quá tay. Ba mẫu YCbCr lấy từ trung vị
       ĐO ĐƯỢC trên clip chân dung thật (xem bảng trong `ffmpegArgs.ts`). */
    const doc = ([chan, dinh]: readonly [number, number], val: number) =>
      Math.max(0, Math.min(255, (val - chan) * (255 / (dinh - chan))));
    const matNa = (y: number, cb: number, cr: number) =>
      (doc(NGUONG_DA.yLen, y) / 255) * (doc(NGUONG_DA.yXuong, y) / 255) *
      (doc(NGUONG_DA.cbLen, cb) / 255) * (doc(NGUONG_DA.cbXuong, cb) / 255) *
      (doc(NGUONG_DA.crLen, cr) / 255) * (doc(NGUONG_DA.crXuong, cr) / 255);
    const mDa = matNa(194, 117, 152);      // trung vị vùng DA
    const mToc = matNa(34, 125, 136);      // trung vị vùng TÓC sẫm
    const mNen = matNa(229, 131, 137);     // trung vị vùng NỀN sáng của phòng chụp
    check(
      'mặt nạ NHẬN màu da (> 0,9) và LOẠI cả tóc lẫn nền (< 0,05)',
      mDa > 0.9 && mToc < 0.05 && mNen < 0.05,
      `da ${mDa.toFixed(3)} · tóc ${mToc.toFixed(3)} · nền ${mNen.toFixed(3)}`,
    );
    /* Và nó phải nhận CẢ DA SẪM MÀU — một mặt nạ chỉ chạy cho da sáng là một tính năng chỉ chạy
       cho một nửa số người. Y = 85 là vùng da sẫm dưới ánh sáng bình thường. */
    check(
      'mặt nạ nhận cả DA SẪM MÀU (Y = 85), không chỉ da sáng',
      matNa(85, 117, 152) > 0.9,
      `da sẫm ${matNa(85, 117, 152).toFixed(3)} — dốc dưới của Y đang cắt mất một nửa số người`,
    );

    /* RENDER THẬT — cả BA núm cùng lúc, qua chính binary đang kiểm, với bảng trắng da ghi thật
       từ `vanBanCubeTrangDa()` (đúng văn bản mà `donSanTrangDa` ghi). ~30 mắt lọc là ~30 chỗ để
       một nhãn trùng hay một định dạng không khớp làm ffmpeg từ chối cả clip. */
    const cubeTrang = join(work, 'trangda_25.cube');
    writeFileSync(cubeTrang, vanBanCubeTrangDa());
    const daThat = join(work, 'da-that.mp4');
    await ffmpeg(buildCutArgs({ ...yeuCauDa({ min: 70, deu: 40, trang: 50, cubePath: cubeTrang } as MinDa), outputPath: daThat }));
    const durDa = await durationOf(daThat);
    check('BA núm cùng lúc (mịn + đều + trắng qua bảng thật): ffmpeg thật dựng xong clip, độ dài ≈ 2 s',
      Math.abs(durDa - 2) < 0.15, `ra ${durDa.toFixed(3)} s`);
  }

  /* ── TIẾNG ĐỔI TỐC ĐỘ + NHẠC NỀN: `amix` sau nhánh `atempo` không được làm cụt tiếng (HM-FC-35) ──
   *
   * Concat (AGPL — chỉ đọc ghi chú, không chép mã: `concat-media/src/audio.rs:286-324`) ghi một lỗi
   * có thật ở đường libav TRONG TIẾN TRÌNH của họ: nhánh `atempo` trộn với nhánh thường qua `amix`
   * ra dấu thời gian AV_NOPTS_VALUE, muxer vứt gói, bản mix 2 s thành ~40 ms — và exit 0. Họ vá
   * bằng `aresample` sau `amix`.
   *
   * SKY gọi CLI. Đo 24/09 bằng chính các hàm dựng argv (sidecar 8.1.2 + ffmpeg 9.0.1; 14 ca: 0,25×…
   * 2,5×, số lẻ 1,37×, `asetrate`, hai nhạc + `adelay`, nguồn mono 44,1 kHz, khử ồn + fade, dải mang
   * tốc độ, `buildBedMixArgs`, `buildAudioTracksArgs`): KHÔNG dựng lại được — mọi ca đủ độ dài tới
   * một gói AAC, 0 khe giữa hai gói; `ashowinfo` sau `amix` 0 NOPTS, pts liền từng mẫu. Hai lý do
   * cấu trúc: `atempo` của 8.1.2 chỉ nhận khổ xen kẽ nên `AUDIO_MIX_FORMAT` (fltp) đứng ngay sau nó
   * luôn kéo theo một bộ `aresample` TỰ CHÈN; và CLI tự đánh pts cho khung tiếng không dấu trước khi
   * mã hoá. Vì thế argv KHÔNG thêm `aresample` (thêm là đổi argv mọi clip có nhạc ⇒ stale hàng loạt)
   * — phép này canh cho ngày đổi sidecar hay đổi chuỗi tiếng mà lỗi ấy lọt vào.
   *
   * Nguồn STEREO 48 kHz (khổ máy quay, trùng `AUDIO_MIX_FORMAT`): không có bộ đổi khổ nào tự chèn
   * TRƯỚC `atempo` để che lỗi. Hai thước qua binary đang kiểm: độ dài luồng tiếng (ffprobe) VÀ số
   * mẫu giải mã được (`astats`) — dấu thời gian nói dối thì số mẫu không. Đối chứng dương hai vế:
   * ca 1× phải đủ; cùng argv 1,5× CỐ Ý cụt 40 ms ngay sau `amix` phải bị chính hai thước ấy bắt.
   * 30 s ra là đủ (lỗi Concat lộ từ bản mix 2 s); ca 60 s và các khổ khác nằm ở bảng đo 24/09.
   */
  console.log('\n─── TIẾNG ĐỔI TỐC ĐỘ + NHẠC NỀN: `amix` sau `atempo` không cụt tiếng (HM-FC-35)');
  {
    const nguonTieng = join(work, 'tieng-stereo48.mp4');
    await devFfmpeg([
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=30:duration=46',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=46,aformat=channel_layouts=stereo',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nguonTieng,
    ]);
    const nhacNen = join(work, 'nhac-nen.m4a');
    await devFfmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
      'sine=frequency=660:sample_rate=44100:duration=32,aformat=channel_layouts=stereo', '-c:a', 'aac', nhacNen]);
    const probeTieng = parseProbeOutput(await ffprobe(buildProbeArgs(nguonTieng)));

    const doTieng = async (file: string) => {
      const a = Number((await ffprobe(['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', file])).trim());
      const { stderr } = await ffmpeg(['-hide_banner', '-i', file, '-map', '0:a:0',
        '-af', 'astats=measure_perchannel=none:measure_overall=Number_of_samples', '-f', 'null', '-']);
      return { a, mau: Number(/Number of samples: (\d+)/.exec(stderr)?.[1] ?? Number.NaN) / 48000 };
    };
    const tronNhac = (ten: string, end: number, tocDo: { rate: number; giuCaoDo: boolean } | null) => {
      const ra = end / (tocDo?.rate ?? 1);
      const outputPath = join(work, `${ten}.mp4`);
      const argv = buildCutArgs({
        inputPath: nguonTieng, outputPath, start: 0, end, mode: 'precise',
        settings: { encoder: 'h264', quality: 28, overwrite: true }, probe: probeTieng, hwEncoder,
        addIns: { ...(tocDo ? { tocDo } : {}), music: [{ path: nhacNen, startSec: 0, endSec: ra, volume: 0.5 }] },
      });
      return { argv, outputPath, ra };
    };
    // 0,06 s = một gói AAC (1024 mẫu ≈ 21 ms) đệm đuôi + biên; lỗi Concat là thiếu cả bản mix.
    const khop = (s: { a: number; mau: number }, ra: number) => Math.abs(s.a - ra) < 0.06 && Math.abs(s.mau - ra) < 0.06;
    const ghi = (s: { a: number; mau: number }, ra: number) =>
      `kỳ vọng ${ra.toFixed(3)} s · luồng tiếng ${s.a.toFixed(3)} s · mẫu giải mã ${s.mau.toFixed(3)} s`;

    const c1 = tronNhac('tieng-1x', 30, null);
    await ffmpeg(c1.argv);
    const s1 = await doTieng(c1.outputPath);
    check(`ĐỐI CHỨNG 1× + nhạc 30 s: tiếng đủ — ${ghi(s1, c1.ra)}`, khop(s1, c1.ra), ghi(s1, c1.ra));

    const c15 = tronNhac('tieng-1.5x', 45, { rate: 1.5, giuCaoDo: true });
    const doThi15 = doThiCua(c15.argv);
    check('argv 1,5× thật sự trộn nhánh `atempo=1.5` với nhạc qua `amix` (ca đo đúng thứ nó nói)',
      doThi15.includes('atempo=1.5') && doThi15.includes('amix=inputs=2'), doThi15);
    await ffmpeg(c15.argv);
    const s15 = await doTieng(c15.outputPath);
    check(`1,5× giữ cao độ + nhạc 30 s: tiếng KHÔNG cụt — ${ghi(s15, c15.ra)}`, khop(s15, c15.ra),
      `${ghi(s15, c15.ra)} (Concat: bản mix 2 s thành ~40 ms)`);

    const c25 = tronNhac('tieng-2.5x', 45, { rate: 2.5, giuCaoDo: true });
    await ffmpeg(c25.argv);
    const s25 = await doTieng(c25.outputPath);
    check(`2,5× (hai mắt \`atempo=2,atempo=1.25\` nối nhau) + nhạc: tiếng KHÔNG cụt — ${ghi(s25, c25.ra)}`,
      doThiCua(c25.argv).includes('atempo=2,atempo=1.25') && khop(s25, c25.ra), `${ghi(s25, c25.ra)} · ${doThiCua(c25.argv)}`);

    // ĐỐI CHỨNG DƯƠNG của thước: cùng argv 1,5×, cụt 40 ms NGAY SAU `amix` — đúng chỗ, đúng độ lớn Concat báo.
    const cutPath = join(work, 'tieng-co-y-cut.mp4');
    const argvCut = c15.argv.map((x, i) =>
      i === c15.argv.length - 1 ? cutPath : x.replace('normalize=0[amix]', 'normalize=0,atrim=duration=0.04[amix]'));
    await ffmpeg(argvCut);
    const sCut = await doTieng(cutPath);
    check(`đối chứng: cùng argv cố ý cụt 40 ms sau \`amix\` thì hai thước BẮT được (phép đo có nhạy) — ${ghi(sCut, c15.ra)}`,
      !khop(sCut, c15.ra) && sCut.a < 0.1 && sCut.mau < 0.1, ghi(sCut, c15.ra));
  }

  // ── Đối chiếu với bản Python ────────────────────────────────────────────────
  //
  // The render engine exists twice: here in TypeScript, and in Python under server/, so the same
  // cut can run on a company server. Two implementations of one contract drift silently — the
  // failure would be a batch cut correctly by the desktop app and incorrectly by the server, with
  // nothing to say which one was wrong.
  //
  // scripts/cut/fixtures/argv_cases.json (chép từ App Cut Video Engine/server/tests/fixtures) is the shared contract. The Python suite already asserts
  // itself against it. This asserts THIS side against the same file, so neither implementation is
  // ever the reference for the other: they are both measured against one recorded expectation, and
  // a change to either that is not reflected in the fixture fails here.
  console.log('\n─── Đối chiếu tham số với bản Python (scripts/cut/fixtures/argv_cases.json (chép từ App Cut Video Engine/server/tests/fixtures))');

  const fixturePath = join(process.cwd(), 'scripts', 'cut', 'fixtures', 'argv_cases.json');
  if (!existsSync(fixturePath)) {
    // Not a failure: the source zip ships without server/, and the cut itself is already proven
    // above. Silence would be wrong though — a missing gate must be visible, not assumed passed.
    console.log('  ⚠ không tìm thấy fixture — bỏ qua đối chiếu (bản Python không có trong cây này)');
  } else {
    const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as {
      cases: { name: string; request: unknown; expectedArgv: string[] }[];
      probeArgs: {
        probe: { path: string; expectedArgv: string[] };
        keyframes: { path: string; windowStart: number; windowLength: number; expectedArgv: string[] };
      };
    };

    /* Argv khám nguồn / dò keyframe mà app chạy là của Rust (`cut.rs`, cargo test
       `argv_probe_va_keyframe_khop_fixture` ghim vào CÙNG mục `probeArgs`). Đồ nghề ffprobe của gate
       (`ffprobe-gate.ts`) phải khớp mục ấy — nếu không, mọi phép ffprobe thật ở trên đang đo một
       argv khác cái app chạy. */
    const { probe: fxProbe, keyframes: fxKf } = fixture.probeArgs;
    check('argv ffprobe của gate khớp fixture probeArgs (cùng kỳ vọng mà cargo test ghim cho Rust)',
      JSON.stringify(buildProbeArgs(fxProbe.path)) === JSON.stringify(fxProbe.expectedArgv) &&
        JSON.stringify(buildKeyframeArgs(fxKf.path, fxKf.windowStart, fxKf.windowLength)) === JSON.stringify(fxKf.expectedArgv),
      `${buildKeyframeArgs(fxKf.path, fxKf.windowStart, fxKf.windowLength).join(' ')}`);

    let mismatched = 0;
    for (const testCase of fixture.cases) {
      const actual = buildCutArgs(testCase.request as Parameters<typeof buildCutArgs>[0]);
      if (JSON.stringify(actual) !== JSON.stringify(testCase.expectedArgv)) {
        mismatched += 1;
        if (mismatched <= 3) {
          console.log(`  ✗ ${testCase.name}`);
          console.log(`      mong đợi: ${testCase.expectedArgv.join(' ')}`);
          console.log(`      thực tế:  ${actual.join(' ')}`);
        }
      }
    }

    check(
      `${fixture.cases.length} tổ hợp tham số khớp bản Python`,
      mismatched === 0,
      `${mismatched}/${fixture.cases.length} lệch — chạy lại server/tests/fixtures/generate_argv_cases.ts nếu thay đổi là cố ý`,
    );
  }

  // ── Hàng đợi một làn cho việc nén bằng CPU ─────────────────────────────────
  //
  // The desktop engine runs copies in parallel and software re-encodes one at a time — libx264
  // already saturates every core, so a second lane splits the throughput and adds ~35% to the
  // batch. That gate is scheduling code inside the render path: if it ever fails to release, the
  // batch does not slow down, it HANGS, with no error and a progress bar that stops. Cheap to
  // prove, so it is proved rather than reasoned about.
  console.log('\n─── Hàng đợi một làn cho các clip nén bằng CPU');

  // Which clips the gate applies to. Measured on the studio's master with this same builder:
  // libx264 -preset medium 98.9s for 60s of source (0.61x realtime); h264_videotoolbox 33.0s
  // (1.82x). So mislabelling a clip here is worth 3x on the slowest path in the app.
  const base = {
    inputPath: source,
    outputPath: join(work, 'gate.mp4'),
    start: 1,
    end: 3,
    settings: { encoder: 'auto' as const, quality: 20, overwrite: true },
    probe,
  };
  check(
    'cắt sao chép KHÔNG bị xếp hàng (không nén gì cả)',
    !reencodesInSoftware({ ...base, mode: 'copy' }),
    'stream copy đang bị coi là nén bằng CPU',
  );
  check(
    'nén bằng libx264 thì BỊ xếp hàng',
    reencodesInSoftware({ ...base, mode: 'precise' }),
    'một mẻ FRAME EXACT sẽ chạy song song và chậm thêm ~35%',
  );
  check(
    'nén bằng chip video thì KHÔNG bị xếp hàng',
    // A pure-logic assertion, so it keeps a name to reason about on a machine that has no chip at
    // all — otherwise `hwEncoder: null` would make this restate the libx264 case above it.
    !reencodesInSoftware({ ...base, mode: 'precise', hwEncoder: hwEncoder ?? 'h264_videotoolbox' }),
    'đang xếp hàng cả loại nén không tốn CPU',
  );

  const gate = makeExclusiveGate();
  const order: string[] = [];
  const task = (name: string, ms: number) => () =>
    new Promise<void>((resolve) => {
      order.push(`${name}:start`);
      setTimeout(() => {
        order.push(`${name}:end`);
        resolve();
      }, ms);
    });

  // Started together; the gate must still run them one after another.
  await Promise.all([gate(task('A', 40)), gate(task('B', 10)), gate(task('C', 10))]);
  check(
    'các tác vụ chạy lần lượt, không chồng lên nhau',
    order.join(',') === 'A:start,A:end,B:start,B:end,C:start,C:end',
    order.join(','),
  );

  // A task that throws must release the slot, or every clip behind it waits for ever.
  const failing = gate(() => Promise.reject(new Error('boom'))).catch(() => 'rejected');
  check('lỗi vẫn nhả chỗ cho tác vụ sau', (await failing) === 'rejected', 'không nhả');

  let followedOn = false;
  await Promise.race([
    gate(async () => {
      followedOn = true;
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('gate deadlocked')), 2000)),
  ]);
  check('tác vụ sau một lỗi vẫn chạy được', followedOn, 'hàng đợi bị kẹt sau khi một clip lỗi');

  // ── Kết ────────────────────────────────────────────────────────────────────
  console.log('');
  if (failures.length) {
    console.log(`✗ ${failures.length} KIỂM TRA THẤT BẠI`);
    failures.forEach((f) => console.log(`  - ${f}`));
    rmSync(work, { recursive: true, force: true });
    process.exit(1);
  }
  console.log('✓ Engine cắt hoạt động đúng ở cả hai chế độ');
  rmSync(work, { recursive: true, force: true });
}

main().catch((err) => {
  console.error('\n✗ Lỗi khi chạy kiểm chứng:', err?.stderr || err?.message || err);
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
});
