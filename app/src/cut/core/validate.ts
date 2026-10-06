/**
 * Validation — the step that turns "the render finished" into "the render is correct".
 *
 * Every check here exists because it is a mistake that actually happens in a hand-maintained
 * shooting log, and because the cost of catching it after a 20 GB render is an hour of the studio's
 * time. The real sample file already trips two of them:
 *
 *   • Row 5 declares `Close-up Makeup` ends at 0:25:00, but its own step rows continue to 0:27:30.
 *     The section header was not updated when the steps were extended — off by 2 min 30 s.
 *   • 28 of 34 names in column F contain `:` or `/`.
 *
 * Levels: `error` blocks rendering, `warning` is surfaced but overridable, `info` is a note.
 */

import { translate, getLang } from '../../lib/i18n';
import { lettersOf } from './logSchema';
import type { ColumnResolution } from './logSchema';
import { buildFileNames } from './naming';
import { formatTimecode, formatDuration } from './timecode';
import type { Issue, ProbeResult, Segment } from './types';

/** Translate one human sentence into the current UI language (Node-safe: falls back to Vietnamese). */
const tr = (text: string, vars?: Record<string, string | number>): string =>
  translate(getLang(), text, vars);

export interface ValidateOptions {
  /** When the source has been probed, timings can be checked against the real duration. */
  probe?: ProbeResult | null;
  /** Segments shorter than this are flagged — usually a typo in the log. */
  minDurationSec?: number;
  /**
   * The folder the clips will be written to, when one has been chosen.
   *
   * Only with this can `checkNames` ask the question Windows actually asks — whether the folder,
   * the separators and the filename together fit in 260 characters. Without it the name-length
   * check is the byte rule alone, which is the right rule for macOS and cannot see the Windows
   * failure at all. Left out by callers who genuinely have no folder yet, which is the same
   * behaviour this function has always had.
   */
  outputDir?: string;
  /**
   * Cột nào đóng vai nào (từ `parseCsv`). Câu lỗi in đúng chữ cột của file đang đọc — «cột A và B»
   * là nói dối khi schema đặt bắt đầu ở cột C. Thiếu thì chữ của hợp đồng mặc định (A/B/C/F, hàng 3).
   */
  resolution?: ColumnResolution | null;
}

export function validateSegments(segments: Segment[], options: ValidateOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const minDuration = options.minDurationSec ?? 0.5;
  const cot = lettersOf(options.resolution);

  if (segments.length === 0) {
    issues.push({
      id: 'empty',
      level: 'error',
      title: tr('No rows could be read'),
      detail: tr('The CSV has no valid data rows from row {row} onwards.', { row: cot.dataStartRow }),
      resolution: tr('Check that columns {start} and {end} contain timecodes.', {
        start: cot.start,
        end: cot.end,
      }),
    });
    return issues;
  }

  checkParentConsistency(segments, issues);
  checkExportedTimeline(segments, issues, minDuration, cot);
  checkAgainstSource(segments, issues, options.probe ?? null);
  checkNames(segments, issues, options.outputDir, cot);

  return issues;
}

type ColumnLetters = ReturnType<typeof lettersOf>;

// ─────────────────────────────────────────────────────────────────────────────

/**
 * A section header whose declared end does not match where its steps actually finish.
 *
 * This is the row-5 bug. It matters even though parents are not exported by default: it means the
 * log itself is internally inconsistent, so the person maintaining it should know — and if the user
 * *does* tick the parent on, they would get a clip that stops mid-step.
 */
function checkParentConsistency(segments: Segment[], issues: Issue[]): void {
  const parents = segments.filter((s) => s.role === 'parent');

  for (const parent of parents) {
    const children = segments.filter((s) => parent.childRowNumbers.includes(s.source.rowNumber));
    if (children.length === 0) continue;

    const childEnd = Math.max(...children.map((c) => c.end));
    const drift = childEnd - parent.end;

    if (Math.abs(drift) > 1) {
      issues.push({
        id: `parent-drift-${parent.source.rowNumber}`,
        level: 'warning',
        rowNumber: parent.source.rowNumber,
        segmentId: parent.id,
        title: tr('Row {row} "{part}" does not line up with its own steps', {
          row: parent.source.rowNumber,
          part: parent.part,
        }),
        detail: tr(
          'This row ends at {rowEnd}, but the steps inside it run to {stepsEnd} - a {mismatch} mismatch.',
          {
            rowEnd: formatTimecode(parent.end),
            stepsEnd: formatTimecode(childEnd),
            mismatch: formatDuration(Math.abs(drift)),
          },
        ),
        resolution:
          tr('Grouping rows are not exported, so the output is unaffected. Worth fixing in the CSV though.'),
      });
    }
  }
}

/**
 * Gaps and overlaps between the clips that will actually be exported.
 *
 * A gap means footage nobody labelled — possibly a step the log forgot. An overlap means the same
 * footage lands in two clips, which is usually a copy-paste error in the spreadsheet.
 */
function checkExportedTimeline(
  segments: Segment[],
  issues: Issue[],
  minDuration: number,
  cot: ColumnLetters,
): void {
  const exported = segments
    .filter((s) => s.enabled)
    .sort((a, b) => a.start - b.start);

  if (exported.length === 0) {
    issues.push({
      id: 'none-enabled',
      level: 'error',
      title: tr('Nothing selected to export'),
      detail: tr('Every row is currently unticked.'),
      resolution: tr('Tick at least one clip in the list.'),
    });
    return;
  }

  for (const segment of exported) {
    const duration = segment.end - segment.start;
    if (duration < minDuration) {
      issues.push({
        id: `too-short-${segment.source.rowNumber}`,
        level: 'warning',
        rowNumber: segment.source.rowNumber,
        segmentId: segment.id,
        title: tr('Row {row} is only {seconds} seconds long', {
          row: segment.source.rowNumber,
          seconds: duration.toFixed(2),
        }),
        detail: tr('Unusually short - normally a typo in the timecode.'),
        resolution: tr('Check columns {start} and {end} on this row.', { start: cot.start, end: cot.end }),
      });
    }
  }

  for (let i = 1; i < exported.length; i += 1) {
    const previous = exported[i - 1];
    const current = exported[i];
    const gap = current.start - previous.end;

    // Sub-frame rounding is not a gap.
    if (gap > 0.5) {
      issues.push({
        id: `gap-${previous.source.rowNumber}-${current.source.rowNumber}`,
        level: 'info',
        rowNumber: current.source.rowNumber,
        title: tr('{gap} gap between rows {first} and {second}', {
          gap: formatDuration(gap),
          first: previous.source.rowNumber,
          second: current.source.rowNumber,
        }),
        detail: tr('Nothing covers {from} to {to}.', {
          from: formatTimecode(previous.end),
          to: formatTimecode(current.start),
        }),
        resolution: tr('Fine if that footage is meant to be dropped. Otherwise the log may be missing a step.'),
      });
    } else if (gap < -0.5) {
      issues.push({
        id: `overlap-${previous.source.rowNumber}-${current.source.rowNumber}`,
        level: 'warning',
        rowNumber: current.source.rowNumber,
        segmentId: current.id,
        title: tr('Rows {first} and {second} overlap by {overlap}', {
          first: previous.source.rowNumber,
          second: current.source.rowNumber,
          overlap: formatDuration(-gap),
        }),
        detail: tr('The first ends at {firstEnd} but the next starts at {nextStart}.', {
          firstEnd: formatTimecode(previous.end),
          nextStart: formatTimecode(current.start),
        }),
        resolution: tr('The same footage will appear in two clips. Fix it if that was not intended.'),
      });
    }
  }
}

/** Timings that fall outside the real file. Only possible once the source has been probed. */
function checkAgainstSource(
  segments: Segment[],
  issues: Issue[],
  probe: ProbeResult | null,
): void {
  if (!probe || !probe.durationSec) return;

  const duration = probe.durationSec;

  for (const segment of segments.filter((s) => s.enabled)) {
    if (segment.start >= duration) {
      issues.push({
        id: `past-end-${segment.source.rowNumber}`,
        level: 'error',
        rowNumber: segment.source.rowNumber,
        segmentId: segment.id,
        title: tr('Row {row} starts after the video ends', { row: segment.source.rowNumber }),
        detail: tr('Starts at {start} but the video is only {length} long.', {
          start: formatTimecode(segment.start),
          length: formatTimecode(duration),
        }),
        resolution: tr('This clip cannot be exported. Check the timecode, or the wrong video may be loaded.'),
      });
    } else if (segment.end > duration + 0.5) {
      issues.push({
        id: `clipped-${segment.source.rowNumber}`,
        level: 'warning',
        rowNumber: segment.source.rowNumber,
        segmentId: segment.id,
        title: tr('Row {row} runs past the end of the video', { row: segment.source.rowNumber }),
        detail: tr('Ends at {end} but the video is only {length} long.', {
          end: formatTimecode(segment.end),
          length: formatTimecode(duration),
        }),
        resolution: tr('Will cut to the end of the video ({length}).', { length: formatTimecode(duration) }),
      });
    }
  }

  const exported = segments.filter((s) => s.enabled);
  const covered = exported.reduce((sum, s) => sum + (Math.min(s.end, duration) - s.start), 0);
  const ratio = covered / duration;

  if (ratio > 1.05) {
    issues.push({
      id: 'coverage-over',
      level: 'warning',
      title: tr('Total output is {ratio}x the length of the source', { ratio: ratio.toFixed(2) }),
      detail: tr('Exporting {covered} from a {length} source.', {
        covered: formatDuration(covered),
        length: formatDuration(duration),
      }),
      resolution: tr('Usually caused by having both a grouping row and its steps ticked.'),
    });
  }
}

/** Names that had to be altered, names that would have collided, and names the folder cannot hold. */
function checkNames(
  segments: Segment[],
  issues: Issue[],
  outputDir: string | undefined,
  cot: ColumnLetters,
): void {
  const exported = segments.filter((s) => s.enabled);
  const named = buildFileNames(
    exported.map((s) => ({ id: s.id, rawName: s.rawName, part: s.part, start: s.start })),
    '.mp4',
    { ...(outputDir ? { outputDir } : {}), columns: { fileName: cot.fileName, part: cot.part } },
  );

  const byId = new Map(named.map((n) => [n.id, n]));
  const altered = named.filter((n) => n.changed);
  const collided = named.filter((n) => n.reasons.some((r) => r.includes('Duplicate name')));
  const shortened = named.filter((n) => n.reasons.some((r) => r.includes('Shortened to fit')));

  /**
   * The folder is too deep for any filename at all.
   *
   * Reported once rather than per row, and as an `error`, because it is the folder that is wrong and
   * not the log: every clip in the batch gets the same refusal and the same two-second fix. The
   * render dialog refuses these rows too — this is so the operator meets the problem at import,
   * while they are still choosing where the delivery goes.
   */
  const refusal = named.find((n) => n.refused);
  if (refusal?.refused) {
    issues.push({
      id: 'output-folder-too-deep',
      level: 'error',
      title: tr('The output folder is too deep for the clips to be written'),
      detail: refusal.refused,
      resolution: tr('Pick a folder nearer the top of the drive, then import again.'),
    });
  }

  if (shortened.length > 0) {
    issues.push({
      id: 'names-shortened-for-path-limit',
      level: 'warning',
      title: tr('{count} of {total} filenames had to be shortened to fit the folder', {
        count: shortened.length,
        total: named.length,
      }),
      detail: tr(
        'Windows counts the folder, the separators and the filename together and stops at 260 characters. These names no longer match the shooting log exactly.',
      ),
      resolution: tr(
        'Fine if the delivery only has to be findable. If the names must match the log, choose a folder with a shorter path.',
      ),
    });
  }

  if (altered.length > 0) {
    issues.push({
      id: 'names-sanitised',
      level: 'info',
      title: tr('{count} of {total} filenames were cleaned up', {
        count: altered.length,
        total: named.length,
      }),
      detail: tr(
        'Column {col} contains characters the filesystem rejects, usually ":" and "/". A slash is the folder separator on macOS, so it would break the write entirely.',
        { col: cot.fileName },
      ),
      resolution: tr('Open Details on any clip to see the exact filename it will be given.'),
    });
  }

  for (const collision of collided) {
    const segment = exported.find((s) => s.id === collision.id);
    if (!segment) continue;
    issues.push({
      id: `name-collision-${segment.source.rowNumber}`,
      level: 'warning',
      rowNumber: segment.source.rowNumber,
      segmentId: segment.id,
      title: tr('Row {row} has the same filename as another row', { row: segment.source.rowNumber }),
      detail: tr('Cleaned name: {name}', { name: byId.get(collision.id)?.fileName ?? '' }),
      resolution: tr('A numeric suffix was added so the two clips do not overwrite each other.'),
    });
  }
}

