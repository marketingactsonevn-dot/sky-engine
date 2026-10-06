/**
 * Proves the planner refuses a clip that starts past the end of the source.
 *
 * Why this needs its own proof rather than a code review: the failure it guards is invisible. A
 * copy cut whose start is beyond the file exits ZERO and writes a valid clip containing the END of
 * the master — right filename, plays fine, wrong scene. Nothing downstream can detect it. So the
 * only evidence that the guard works is watching the planner drop the row, and watching FFmpeg do
 * the damage when it does not.
 *
 * **Section 3 is the reason this file was rewritten.** For one release the guard worked and the
 * batch walked round it: `runBulkExport` built its own plan and forgot `sourceDurationSec`, so the
 * dialog showed 21 clips and the queue cut 31. This gate stayed green throughout, because it called
 * `buildExportPlan` and supplied the argument itself — it was testing the guard, not the caller. It
 * now goes through `planBulkExport`, which IS the batch's planning step, and follows the result
 * through `toCutTasks` to the tasks the engine spawns.
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { buildExportPlan, planBulkExport, toCutTasks } from '../../src/cut/services/mediaExportService';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { useStore } from '../../src/cut/store/useStore';
import type { VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
const work = mkdtempSync(join(tmpdir(), 'past-end-'));

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

const SOURCE_DURATION = 8;

function segment(id: string, start: number, end: number): VideoSegment {
  return {
    id,
    startTime: start,
    endTime: end,
    timelineStart: start,
    tag: id,
    rawFileName: id,
    isRetained: true,
    cutMode: null,
    overlayIds: [],
    musicIds: [],
  };
}

async function main() {
  console.log('\n═══ RÀO CHẮN: DÒNG VƯỢT QUÁ ĐỘ DÀI VIDEO\n');

  // ── 1. Prove the danger is real, with FFmpeg, before proving the guard ──────
  console.log('─── Chứng minh mối nguy có thật');
  const source = join(work, 'source.mp4');
  await run('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `testsrc=size=320x240:rate=30:duration=${SOURCE_DURATION}`,
    '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv420p',
    source,
  ]);

  const rogue = join(work, 'rogue.mp4');
  const rogueArgs = buildCutArgs({
    inputPath: source,
    outputPath: rogue,
    // 20s into an 8s file. A shooting log written against a longer master does exactly this.
    start: 20,
    end: 25,
    mode: 'copy',
    settings: DEFAULT_RENDER_SETTINGS,
    probe: null,
  });

  let exitCode = 0;
  try {
    await run('ffmpeg', rogueArgs);
  } catch (error) {
    exitCode = (error as { code?: number }).code ?? 1;
  }

  const wrote = existsSync(rogue) ? statSync(rogue).size : 0;
  check(
    'FFmpeg KHÔNG báo lỗi khi cắt ngoài phạm vi file',
    exitCode === 0,
    `exit ${exitCode} — nếu FFmpeg báo lỗi thì rào chắn này không còn cần thiết`,
  );
  console.log(`     → exit ${exitCode}, ghi ra ${wrote} byte (một file "hợp lệ" chứa cảnh SAI)`);

  // ── 2. The guard ───────────────────────────────────────────────────────────
  console.log('\n─── Rào chắn trong kế hoạch xuất');

  const segments = [
    segment('ok_clip', 1, 4),
    segment('past_end', 20, 25),
    segment('overruns_end', 6, 30),
  ];

  const guarded = buildExportPlan({
    segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: work },
    sourceName: 'source.mp4',
    sourceDurationSec: SOURCE_DURATION,
  });

  const planned = guarded.items.map((i) => i.segmentId);
  const dropped = guarded.excluded.map((e) => e.segmentId);

  check('clip hợp lệ vẫn được xuất', planned.includes('ok_clip'), planned.join(','));
  check('clip bắt đầu sau khi video kết thúc BỊ LOẠI', dropped.includes('past_end'), `còn trong kế hoạch: ${planned.join(',')}`);
  check(
    'clip chỉ tràn phần đuôi thì VẪN xuất (FFmpeg tự dừng ở cuối file)',
    planned.includes('overruns_end'),
    'loại nhầm một clip cắt được',
  );

  const reason = guarded.excluded.find((e) => e.segmentId === 'past_end')?.reason ?? '';
  check(
    'lý do loại nói rõ hậu quả, không chỉ nói "không hợp lệ"',
    reason.includes('past the end') && reason.includes('end of the master'),
    reason || '(không có lý do)',
  );
  console.log(`     → "${reason}"`);

  // ── 3. THE PATH THE BATCH ACTUALLY WALKS ───────────────────────────────────
  //
  // Section 2 hands `sourceDurationSec` to the planner itself. That is exactly what let the real
  // regression through: the batch had its own planning call, and that one forgot the argument. So
  // this section supplies only what a CALLER supplies — a probe on the request — and asks the
  // batch's own planning step what it is about to cut.
  console.log('\n─── Đúng đường mà mẻ render thật đi qua (planBulkExport → toCutTasks)');

  const sourceRef = { path: source, name: 'source.mp4', sizeBytes: statSync(source).size };
  const batchPlan = planBulkExport({
    source: sourceRef,
    segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: work },
    // The ONLY place the duration appears in this request. If the batch stops reading it, this fails.
    probe: {
      durationSec: SOURCE_DURATION,
      sizeBytes: sourceRef.sizeBytes,
      formatName: 'mov,mp4,m4a',
      bitrateBps: 0,
      streams: [],
    },
  });

  const batchIds = batchPlan.items.map((i) => i.segmentId);
  check(
    'mẻ render tự lập kế hoạch cũng loại dòng vượt quá',
    !batchIds.includes('past_end'),
    `hàng đợi thật: ${batchIds.join(',')} — mẻ render đang cắt nhiều hơn số đã báo cho người dùng`,
  );
  check(
    'số clip trong hàng đợi khớp số clip đã báo',
    batchPlan.items.length === guarded.items.length,
    `hàng đợi ${batchPlan.items.length}, đã báo ${guarded.items.length}`,
  );

  // …and on to the tasks, because those are what become ffmpeg command lines.
  const tasks = toCutTasks(batchPlan);
  const rogueTask = tasks.find((t) => t.start >= SOURCE_DURATION);
  check(
    'không lệnh cắt nào bắt đầu sau khi video kết thúc',
    rogueTask === undefined,
    rogueTask ? `${rogueTask.outputName} bắt đầu ở ${rogueTask.start}s` : '',
  );

  // ── 4. The store must not repair a past-end row by moving it ───────────────
  //
  // The other half of the same failure, and the one that damages the LOG rather than the delivery.
  // The studio's log is a 1:05:00 shoot and the file they load is 35:29, so ten rows begin past the
  // end. Clamping such a row folded it onto [end − 0.2s, end]: a correctly named 0.2-second clip of
  // the wrong footage, with a plausible timecode still on the card.
  console.log('\n─── Kho dữ liệu: dòng vượt quá KHÔNG bị kéo về cuối file');

  useStore.getState().setSegments([segment('past_end_row', 3024, 3144)]);
  useStore.setState({ videoDuration: 2129 });
  useStore.getState().retimeSegment('past_end_row', 3024, 3100);

  const row = useStore.getState().segments[0];
  check(
    'sửa giờ trên dòng vượt quá không ghi đè log',
    row.startTime === 3024 && row.endTime === 3144,
    `bị viết lại thành ${row.startTime.toFixed(2)}–${row.endTime.toFixed(2)}`,
  );
  console.log(`     → dòng giữ nguyên ${row.startTime}s–${row.endTime}s (video chỉ dài 2129s)`);

  // The guard must refuse, not freeze: a retime landing inside the file still has to work.
  useStore.getState().retimeSegment('past_end_row', 100, 130);
  const moved = useStore.getState().segments[0];
  check(
    'nhưng vẫn sửa được sang khoảng nằm trong file',
    Math.abs(moved.startTime - 100) < 0.001 && Math.abs(moved.endTime - 130) < 0.001,
    `ra ${moved.startTime}–${moved.endTime}`,
  );

  // ── 5. Unknown duration must not break a fragmented master ─────────────────
  console.log('\n─── Khi không đo được độ dài (file ghép, master phân mảnh)');
  const unknown = buildExportPlan({
    segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: work },
    sourceName: 'source.mp4',
    sourceDurationSec: 0,
  });
  check(
    'không đo được độ dài thì KHÔNG loại gì cả',
    unknown.items.length === 3,
    `${unknown.items.length}/3 — rào chắn đang loại nhầm khi chưa biết độ dài`,
  );

  const unknownBatch = planBulkExport({
    source: sourceRef,
    segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: work },
    probe: null,
  });
  check(
    'mẻ render không probe được cũng không loại nhầm',
    unknownBatch.items.length === 3,
    `${unknownBatch.items.length}/3`,
  );

  console.log('');
  if (failures.length) {
    console.log(`✗ ${failures.length} KIỂM TRA THẤT BẠI`);
    rmSync(work, { recursive: true, force: true });
    process.exit(1);
  }
  console.log('✓ Rào chắn hoạt động đúng');
  rmSync(work, { recursive: true, force: true });
}

main().catch((err) => {
  console.error('\n✗ Lỗi:', err?.stderr || err?.message || err);
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
});
