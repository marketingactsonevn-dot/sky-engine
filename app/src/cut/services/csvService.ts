/**
 * CSV service — thin adapter over `src/core`.
 *
 * The core parser is RFC 4180 (`""` escapes; a bare `'` is NOT a quote — Vietnamese descriptions,
 * brand names and the studio's own `…RAWSOURCE9'16…` contain one), reads start/end/file-name where
 * the `LogSchema` says (A/B/F from row 3 by default), keeps part/product/detail for the manifest,
 * reports every skipped row with a reason and row number (never drops silently), rejects an
 * unparseable timecode component instead of reading it as 0, and detects the grouping rows that
 * would otherwise double the output. Verified against the real 34-row log by
 * `scripts/cut/check-csv.ts`.
 */

import { parseCsv } from '../core/csv';
import type { ColumnResolution, LogSchema } from '../core/logSchema';
import { formatTimecode } from '../core/timecode';
import { validateSegments } from '../core/validate';
import type { Issue } from '../core/types';
import type { VideoSegment } from '../types';

/** Formats seconds as `H:MM:SS`, optionally with hundredths. */
export function formatSecondsToTimecode(totalSeconds: number, includeMs = false): string {
  return formatTimecode(totalSeconds, includeMs ? 2 : 0);
}

/**
 * Everything the importer needs to show before the operator commits to a render.
 *
 * The old `parseCSVContent` returned only the rows it liked. This returns the rejected rows and the
 * validation issues too, because "31 of 34 rows imported" is information the operator must have —
 * importing 31 silently is how a missing clip reaches the AI server unnoticed.
 */
export interface CSVParseReport {
  segments: VideoSegment[];
  skipped: { rowNumber: number; reason: string }[];
  issues: Issue[];
  rowsExamined: number;
  groupCount: number;
  /** Cột nào đóng vai nào, tìm ở hàng nào — Callout ánh xạ của importer vẽ từ đây. */
  resolution: ColumnResolution;
}

/**
 * `outputDir` is optional because the operator can import a log before choosing where the clips go.
 * When it is known, the validator can also check the Windows whole-path limit, which is the one
 * name problem that cannot be seen from the name alone.
 */
export interface CSVParseOptions {
  outputDir?: string;
  /** Cách đọc cột/hàng (Trung tâm cấu hình → Cột nhật ký quay); thiếu = hợp đồng mặc định. */
  schema?: LogSchema;
  /** fps của master đã probe — chỉ dùng khi log ghi timecode theo khung hình (HH:MM:SS:FF). */
  fps?: number;
}

export function parseCSVLog(csvText: string, options: CSVParseOptions = {}): CSVParseReport {
  const parsed = parseCsv(csvText, { schema: options.schema, fps: options.fps });
  const issues = [
    ...parsed.issues,
    ...validateSegments(parsed.segments, {
      outputDir: options.outputDir,
      resolution: parsed.resolution,
    }),
  ];

  const segments: VideoSegment[] = parsed.segments.map((s) => ({
    id: s.id,
    startTime: s.start,
    endTime: s.end,
    // Timeline layout starts as a mirror of the source; only Magnet and drag move it.
    timelineStart: s.start,
    tag: s.part || s.rawName || `Row ${s.source.rowNumber}`,
    notes: s.detail,
    product: s.product,
    rawFileName: s.rawName,
    csvRow: s.source.rowNumber,
    isGroup: s.role === 'parent',
    childRows: s.childRowNumbers,
    // Grouping rows arrive unticked — exporting them alongside their children would produce
    // roughly twice the source duration in duplicated footage.
    isRetained: s.enabled,
    cutMode: null,
    overlayIds: [],
    musicIds: [],
  }));

  // `entries` (CSVLogEntry[]) từng đi kèm ở đây — không ai đọc, bỏ 04/09.
  return {
    segments,
    skipped: parsed.skipped,
    issues,
    rowsExamined: parsed.rowsExamined,
    groupCount: parsed.segments.filter((s) => s.role === 'parent').length,
    resolution: parsed.resolution,
  };
}
