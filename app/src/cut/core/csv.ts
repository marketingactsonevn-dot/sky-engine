/**
 * CSV reading, to the letter of the spec.
 *
 * Cột nào đóng vai nào và dữ liệu bắt đầu ở hàng nào do `LogSchema` quyết (04/09, `logSchema.ts`):
 * mặc định là hợp đồng cũ — hàng 1 tên dự án, hàng 2 tiêu đề, **A** = bắt đầu, **B** = kết thúc,
 * **F** = tên file — và phải cho kết quả byte-identical với trước trên fixture của studio. C/D/E
 * vẫn được đọc — không để đặt tên, mà để `manifest.json` nói cho máy chủ AI biết clip là bước
 * trang điểm nào, sản phẩm nào.
 *
 * The tokenizer is RFC 4180. The prototype's hand-rolled one treated a single quote `'` as a
 * delimiter and had no concept of the `""` escape, so any Vietnamese text containing an apostrophe
 * or a quoted field containing a comma was split into the wrong columns. Four rows of the real
 * sample file are quoted because their description contains a comma.
 */

import { translate, getLang } from '../../lib/i18n';
import { newId } from './id';
import { DEFAULT_LOG_SCHEMA, resolveColumns } from './logSchema';
import type { LogRole, LogSchema } from './logSchema';
import { parseTimecode } from './timecode';
import type { Issue, ParseResult, RawRow, Segment } from './types';

/**
 * Dịch một câu cho NGƯỜI ĐỌC ngay lúc DỰNG chuỗi — cùng khuôn với `validate.ts`, vì issue của
 * hai file này bị `csvService` trộn chung MỘT mảng rồi vẽ thô (`{row.reason}`, `{issue.title}`):
 * câu của validate tới nơi đã là tiếng Việt, câu ở đây mà giữ tiếng Anh là báo cáo nhập CSV
 * lẫn hai thứ tiếng. Khoá đi qua `tr()` phải có trong từ điển VI (`lib/i18n.ts`) — gate
 * `check:i18n` đã được dạy quét dạng `tr('…')` (24/08) nên thiếu khoá là gate đỏ.
 */
const tr = (text: string, vars?: Record<string, string | number>): string =>
  translate(getLang(), text, vars);

// ─────────────────────────────────────────────────────────────────────────────
// Tokenizer
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Splits CSV text into rows of cells, honouring RFC 4180 quoting:
 * a field may be wrapped in `"`, may contain `,` and newlines while quoted, and `""` is a
 * literal quote. Bare `'` is just a character — never a delimiter.
 */
export function tokenizeCsv(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  // Strip a UTF-8 BOM; Sheets adds one and it would otherwise become part of cell A1.
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  // Whatever is left after the last newline is a final row, unless the file ended cleanly.
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * Guesses the delimiter by counting candidates outside quotes on the header row.
 * Sheets exports commas, but a machine with a Vietnamese locale can produce semicolons.
 */
export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
  const candidates = [',', ';', '\t'];

  let best = ',';
  let bestCount = 0;

  for (const candidate of candidates) {
    const count = tokenizeCsv(sample, candidate).reduce(
      (max, row) => Math.max(max, row.length),
      0,
    );
    if (count > bestCount) {
      bestCount = count;
      best = candidate;
    }
  }
  return best;
}

// ─────────────────────────────────────────────────────────────────────────────
// Parse
// ─────────────────────────────────────────────────────────────────────────────

function cell(cells: string[], index: number | null): string {
  return index === null ? '' : (cells[index] ?? '').trim();
}

export interface ParseCsvOptions {
  /** Frames per second, used only if the CSV carries frame-based timecodes. */
  fps?: number;
  /** Cách đọc cột/hàng; thiếu thì hợp đồng hôm nay (`DEFAULT_LOG_SCHEMA`). */
  schema?: LogSchema;
  /** Ép hàng dữ liệu đầu — thắng cả schema. Chỉ gate dùng để chứng minh lỗi cũ. */
  startRow?: number;
}

/**
 * Reads the CSV into segments. Never throws: a malformed row becomes a `skipped` entry with a
 * reason, so the UI can show the user exactly which spreadsheet row to go and fix.
 */
export function parseCsv(text: string, options: ParseCsvOptions = {}): ParseResult {
  const schema = options.schema ?? DEFAULT_LOG_SCHEMA;
  const delimiter = schema.delimiter === 'auto' ? detectDelimiter(text) : schema.delimiter;
  const rows = tokenizeCsv(text, delimiter);
  const resolution = resolveColumns(rows, schema, delimiter);
  const startRow = options.startRow ?? resolution.dataStartRow;
  const col = (role: LogRole) => resolution.roles[role].index;
  const letter = (role: LogRole) => resolution.roles[role].letter;

  const segments: Segment[] = [];
  const issues: Issue[] = [];
  const skipped: { rowNumber: number; reason: string }[] = [];

  // Thiếu cột bắt buộc thì không đọc hàng nào: đọc «đại» cột khác là cắt sai footage với tên đúng.
  if (resolution.missingRequired.length > 0) {
    issues.push({
      id: 'columns-missing',
      level: 'error',
      title: tr('Required column(s) not found: {roles}', {
        roles: resolution.missingRequired.map((r) => tr(ROLE_LABEL[r])).join(', '),
      }),
      detail: resolution.headerRow
        ? tr('The header on row {row} has no column for them, and no fallback position is set.', {
            row: resolution.headerRow,
          })
        : tr('No header row was recognised in the first {count} rows, and no fallback position is set.', {
            count: 5,
          }),
      resolution: tr('Change the log layout in Config Hub, or add a header row to the file.'),
    });
    return { segments, issues, skipped, rowsExamined: 0, resolution };
  }

  if (delimiter !== ',') {
    issues.push({
      id: 'delimiter',
      level: 'info',
      title: tr('Delimiter is not a comma'),
      detail: tr('This file separates columns with "{delim}".', {
        delim: delimiter === '\t' ? 'Tab' : delimiter,
      }),
      resolution: tr('Detected automatically and read correctly.'),
    });
  }

  let rowsExamined = 0;

  for (let index = startRow - 1; index < rows.length; index += 1) {
    const cells = rows[index];
    const rowNumber = index + 1;

    // A completely empty line is padding, not an error worth reporting.
    if (!cells || cells.every((c) => c.trim() === '')) continue;

    rowsExamined += 1;

    const rawStart = cell(cells, col('start'));
    const rawEnd = cell(cells, col('end'));

    if (!rawStart && !rawEnd) {
      skipped.push({
        rowNumber,
        reason: tr('Columns {start} and {end} are both empty', {
          start: letter('start'),
          end: letter('end'),
        }),
      });
      continue;
    }

    const start = parseTimecode(rawStart, { fps: options.fps });
    const end = parseTimecode(rawEnd, { fps: options.fps });

    if (start === null) {
      skipped.push({
        rowNumber,
        reason: tr('Column {col} is not a readable timecode: "{value}"', {
          col: letter('start'),
          value: rawStart,
        }),
      });
      continue;
    }
    if (end === null) {
      skipped.push({
        rowNumber,
        reason: tr('Column {col} is not a readable timecode: "{value}"', {
          col: letter('end'),
          value: rawEnd,
        }),
      });
      continue;
    }
    if (end <= start) {
      skipped.push({
        rowNumber,
        reason: tr('End time ({end}) is not after start time ({start})', {
          end: rawEnd,
          start: rawStart,
        }),
      });
      continue;
    }

    const source: RawRow = { rowNumber, cells: [...cells] };
    const rawName = cell(cells, col('fileName'));
    const part = cell(cells, col('part'));

    if (!rawName) {
      issues.push({
        id: `name-empty-${rowNumber}`,
        level: 'warning',
        rowNumber,
        title: tr('Row {row} has no filename', { row: rowNumber }),
        detail: tr('Column {col} is empty.', { col: letter('fileName') }),
        resolution: part
          ? tr('Will use column {col} ("{part}") as the name instead.', { col: letter('part'), part })
          : tr('Will number the clip instead.'),
      });
    }

    segments.push({
      id: newId(),
      start,
      end,
      rawName,
      part,
      product: cell(cells, col('product')),
      detail: cell(cells, col('detail')),
      role: 'leaf',
      childRowNumbers: [],
      enabled: true,
      cutModeOverride: null,
      source,
    });
  }

  markParents(segments);

  return { segments, issues, skipped, rowsExamined, resolution };
}

/** Tên vai cho người đọc (khoá i18n) — dùng chung với Callout ánh xạ và LogSchemaEditor. */
export const ROLE_LABEL: Record<LogRole, string> = {
  start: 'Start',
  end: 'End',
  part: 'Part',
  product: 'Product',
  detail: 'Detail',
  fileName: 'File name',
};

// ─────────────────────────────────────────────────────────────────────────────
// Parent detection
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Flags rows that are section headers rather than scenes.
 *
 * The real log nests: `Close-up Makeup 0:01:30–0:25:00` is one row, and the thirteen makeup steps
 * inside it are separate rows covering the same footage. Exporting both produces roughly twice the
 * source duration in duplicated files — 126 minutes of output from a 65-minute source in the sample.
 *
 * A row is a parent when at least two other rows start inside it and are each less than half its
 * length. The "half its length" test is what stops two adjacent scenes of similar size from being
 * mistaken for a parent and a child.
 *
 * Parents are marked, not deleted: the UI shows them as collapsible group headers, and the user can
 * still tick one on if they want the long version too.
 */
function markParents(segments: Segment[]): void {
  for (const candidate of segments) {
    const span = candidate.end - candidate.start;

    const children = segments.filter(
      (other) =>
        other !== candidate &&
        other.start >= candidate.start - 0.001 &&
        other.start < candidate.end &&
        other.end - other.start < span / 2,
    );

    if (children.length >= 2) {
      candidate.role = 'parent';
      candidate.enabled = false;
      candidate.childRowNumbers = children.map((c) => c.source.rowNumber);
    } else {
      candidate.role = 'leaf';
      candidate.enabled = true;
      candidate.childRowNumbers = [];
    }
  }
}

/** Segments that will actually be exported, in timeline order. */
export function enabledSegments(segments: Segment[]): Segment[] {
  return segments.filter((s) => s.enabled).sort((a, b) => a.start - b.start);
}
