/**
 * CSV import dialog.
 *
 * Same layout as before — upload bar, paste area, preview table, footer. What changed is what it
 * tells you, because every failure the audit found on this screen was a *silent* one:
 *
 *   CSV-03 / UI-19  The old preview printed only the rows the parser liked, so "31 of 34 imported"
 *                   looked exactly like "34 of 34". Every examined row is still accounted for: read,
 *                   imported, grouping, skipped — and each skipped row is listed with its
 *                   spreadsheet row number and the reason it was refused.
 *   RG-12 / RG-13   Filenames used to be computed inside the render loop, so the operator first saw
 *                   the real name after a multi-hour batch had already written it — by which point a
 *                   collision had overwritten a finished clip. The final on-disk name for every row
 *                   is now shown here, before APPLY, built by the same `buildExportPlan` the render
 *                   uses so the preview cannot disagree with the output. 28 of the studio's 34 names
 *                   contain ':' or '/' and are rewritten; each rewritten row says so on its own line
 *                   in the table.
 *
 * QUIET WHEN FINE, LOUD WHEN NOT. The three running-commentary lines this screen used to print —
 * the column-layout subtitle, the "N row(s) examined from row 3 onwards…" sentence and the "N of N
 * filename(s) rewritten" caption — are gone at the operator's request: on a clean import they
 * restated numbers that were already on screen and made a healthy log look like a report of
 * problems. What they were protecting against is NOT gone, and must not be watered down further —
 * a silent loss here is a clip that never reaches the AI server. The three findings that cost real
 * footage each keep a block of their own that appears ONLY when there is something to say:
 * a skipped row (red, listed by spreadsheet row), a filename collision (amber, listed by name —
 * this used to be a grey half-sentence and is now its own callout) and the log/video mismatch
 * banner. The five counter cards stay for the same reason: they are the arithmetic, and the
 * SKIPPED and GROUP ROWS cards go coloured the moment either is non-zero.
 *   VID-15 / CSV-12 Timecodes were never compared against the real source length, so a row past the
 *                   end of the file rendered a frozen frame and still reported success. Once the
 *                   source has been probed, rows that start or end past it are flagged here.
 *   CSV-09          `readAsText` assumed UTF-8 and had no error handler. Excel's plain
 *                   "CSV (Comma delimited)" on a Vietnamese Windows writes ANSI and "Unicode Text"
 *                   writes UTF-16LE; both used to arrive as U+FFFD soup with no warning at all,
 *                   which quietly corrupted every delivered filename. Encoding is now sniffed and a
 *                   fallback decode is reported.
 *   SM-07 / UI-08   The component subscribed to the whole store and re-parsed the CSV on every
 *                   unrelated store change, even while closed. Narrow selectors + memoised parse.
 *   UI-20           No dialog semantics, no Escape, no backdrop close.
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, HelpCircle, Trash2, Upload } from 'lucide-react';
import { useT } from '../../lib/i18n';
import type { TFunction } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { notify, openHostControlCenter } from '../host';
import { parseCSVLog } from '../services/csvService';
import type { CSVParseReport } from '../services/csvService';
import { decodeCsvBytes } from '../services/csvDecode';
import { docXlsx, isTauri } from '../engine/native';
import { buildExportPlan, isBatchRunning } from '../services/mediaExportService';
import { useDialogKeys } from '../../hooks/useDialogKeys';
import { ROLE_LABEL } from '../core/csv';
import {
  DEFAULT_LOG_SCHEMA,
  LOG_ROLES,
  resolveColumns,
  schemaSampleHeader,
  schemaSampleRow,
} from '../core/logSchema';
import { formatTimecode } from '../core/timecode';
import type { Issue } from '../core/types';
import type { VideoSegment } from '../types';
import { Button, Callout, Card, Chip, DialogShell, Field, Toolbar } from './ui';
import type { ChipTone } from './ui';
// MỘT BẢNG MÀU CHO CẢ HAI ĐƯỜNG VÀO (20/08). Trước đây chỗ này có bảng 5 hex riêng, trong khi
// menu chuột phải trên clip dùng bảng 8 hex của `clipColors.ts` — cùng một timeline hai hệ màu,
// và ô «đang chọn» trong menu không bao giờ sáng cho clip nhập từ CSV vì hex của nó không nằm
// trong bảng tám. Nhập từ log hay cắt tay thì màu cũng phải cùng một họ.
import { clipColorAt } from './Timeline/clipColors';
import { doDaiDoanNguon } from '../core/segmentQueries';

/** Parsing is skipped entirely while the dialog is closed; this stands in for the result. */
const EMPTY_REPORT: CSVParseReport = {
  segments: [],
  skipped: [],
  issues: [],
  rowsExamined: 0,
  groupCount: 0,
  resolution: resolveColumns([], DEFAULT_LOG_SCHEMA),
};

// Đọc byte → chữ (BOM, UTF-16, code page Excel) nằm ở `services/csvDecode.ts` từ 04/09, vì
// LogSchemaEditor («Dò từ file…») phải đọc file y hệt importer.

// ─────────────────────────────────────────────────────────────────────────────
// Cross-checking against the source file
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Hàng chuỗi (từ `read_log_xlsx`) → văn bản CSV RFC 4180: ô có dấu phẩy / nháy kép / xuống dòng
 * được bọc nháy kép, nháy kép bên trong nhân đôi. Sinh ra đúng thứ `tokenizeCsv` đọc, nên XLSX
 * và CSV chỉ khác nhau ở một bước đọc byte — mọi luật cột, lỗi và xem trước dùng chung.
 */
export function rowsToCsv(rows: readonly (readonly string[])[]): string {
  const o = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(o).join(',')).join('\n');
}

/**
 * Rows whose timecodes fall outside the real video.
 *
 * `validateSegments` in the core has this check, but it needs the `ProbeResult` and the core
 * `Segment` shape, and `parseCSVLog` calls it without a probe. Rather than parse twice, the same
 * two rules are applied here to the imported rows. Catching this at import matters: loading a
 * 62-minute merge when the log was written against a 65-minute one used to render three minutes of
 * frozen frame and still report READY.
 */
function checkAgainstSource(
  segments: VideoSegment[],
  durationSec: number,
  t: TFunction,
): Issue[] {
  if (!durationSec) return [];

  const issues: Issue[] = [];

  for (const segment of segments) {
    if (!segment.isRetained) continue;
    const row = segment.csvRow ?? 0;
    // Rows imported from a CSV always carry a row number; a clip created by splitting on the
    // timeline does not, so fall back to its name rather than printing "Row 0".
    const label = row ? t('Row {row}', { row }) : `"${segment.tag}"`;

    if (segment.startTime >= durationSec) {
      issues.push({
        id: `source-past-end-${segment.id}`,
        level: 'error',
        rowNumber: row || undefined,
        segmentId: segment.id,
        title: t('{label} starts after the video ends', { label }),
        detail: t('Starts at {start} but the loaded video is only {duration} long.', {
          start: formatTimecode(segment.startTime),
          duration: formatTimecode(durationSec),
        }),
        resolution: t(
          'Nothing can be cut here. Check the timecode, or the wrong source may be loaded.',
        ),
      });
    } else if (segment.endTime > durationSec + 0.5) {
      issues.push({
        id: `source-clipped-${segment.id}`,
        level: 'warning',
        rowNumber: row || undefined,
        segmentId: segment.id,
        title: t('{label} runs past the end of the video', { label }),
        detail: t('Ends at {end} but the loaded video is only {duration} long.', {
          end: formatTimecode(segment.endTime),
          duration: formatTimecode(durationSec),
        }),
        resolution: t('The clip will stop at {duration} and be shorter than the log says.', {
          duration: formatTimecode(durationSec),
        }),
      });
    }
  }

  return issues;
}

/**
 * The little ERROR / WARNING / INFO badge in front of each issue line.
 *
 * The word is drawn, not just the tint — the level has to survive a monochrome screenshot and a
 * red/green colour blindness, which is the one thing a bare coloured square cannot do. Because the
 * word already carries the meaning, the badge is rendered with `icon={null}` so the red tone's
 * status dot is not repeated next to it.
 *
 * A tone rather than three hand-written class strings: the badge is a <Chip size="micro">, so its
 * height, padding, radius and caps tracking come from the chip table instead of from the
 * `px-1.5 py-0.5 text-[10px]` this used to be.
 */
const LEVEL_TONE: Record<Issue['level'], ChipTone> = {
  error: 'red',
  warning: 'amber',
  info: 'blue',
};

// ─────────────────────────────────────────────────────────────────────────────

export const CSVImporterModal: React.FC = () => {
  const t = useT();
  // One selector per field. A bare `useStore()` subscribes to the whole state object, and since
  // every action returns a new object it re-rendered this dialog on every playhead tick.
  const isCSVImportOpen = useStore((s) => s.isCSVImportOpen);
  const setIsCSVImportOpen = useStore((s) => s.setIsCSVImportOpen);
  const applyCsvImport = useStore((s) => s.applyCsvImport);
  const videoDuration = useStore((s) => s.videoDuration);
  const probeDuration = useStore((s) => s.probe?.durationSec ?? 0);
  /** The picked master's real filename, or undefined until one is open. Decides the extension. */
  const sourceName = useStore((s) => s.sourceRef?.name);
  const cutSettings = useStore((s) => s.cutSettings);
  /** Cách đọc cột/hàng — Trung tâm cấu hình → Cột nhật ký quay. */
  const logSchema = useStore((s) => s.logSchema);
  /** fps của master đã probe, cho log ghi timecode theo khung hình; undefined khi chưa có master. */
  const probeFps = useStore((s) => s.probe?.streams.find((st) => st.codecType === 'video')?.fps);

  /**
   * What APPLY is about to throw away, counted before it does.
   *
   * `applyCsvImport` replaces `segments` wholesale, so every clip made by splitting on the timeline
   * disappears and every logo, caption and bed is detached — attachment lives on the segment, and
   * these are new segments. It also resets the cut fingerprints, so the app forgets which clips are
   * already on disk. None of that was said anywhere: APPLY read identically over an empty project
   * and over 31 reviewed clips with add-ins on them.
   *
   * Two PRIMITIVE selectors plus a `useMemo`, never one selector returning an object. Under zustand
   * v5 a selector that builds a fresh object on every read fails `useSyncExternalStore`'s snapshot
   * comparison forever — "Maximum update depth exceeded", straight into the crash boundary. Proven
   * the hard way while writing this.
   */
  const existingClips = useStore((s) => s.segments.filter((seg) => !seg.isSource).length);
  const existingAddIns = useStore((s) =>
    s.segments.reduce(
      (sum, seg) => sum + (seg.overlayIds?.length ?? 0) + (seg.musicIds?.length ?? 0),
      0,
    ),
  );
  const cutDone = useStore((s) => s.cutCompletedAt !== null);

  const discards = useMemo(
    () =>
      existingClips === 0
        ? null
        : { clips: existingClips, addIns: existingAddIns, cutDone },
    [existingClips, existingAddIns, cutDone],
  );

  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [readError, setReadError] = useState<string | null>(null);
  const [decodeWarning, setDecodeWarning] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsCSVImportOpen(false), [setIsCSVImportOpen]);

  // ffprobe is the truth when we have it; the <video> element's duration is the browser's guess and
  // is 0 until a source is loaded. 0 means "unknown", never "zero-length" — the prototype's
  // `videoDuration || 3600` is what let a 65-minute log be silently trimmed to an hour.
  const sourceDuration = probeDuration || videoDuration || 0;

  // Parsing a 34-row log is cheap, but this used to run on every keystroke *and* on every unrelated
  // store change, including while the dialog was closed.
  // The output folder is passed in so the validator can also check the Windows whole-path limit.
  // It is often empty at this point — the operator may not have picked a folder yet — and an empty
  // folder simply means that one check is skipped, exactly as it was before the folder existed.
  const report = useMemo(
    () =>
      isCSVImportOpen
        ? parseCSVLog(rawText, { outputDir: cutSettings.outputDir, schema: logSchema, fps: probeFps })
        : EMPTY_REPORT,
    [isCSVImportOpen, rawText, cutSettings.outputDir, logSchema, probeFps],
  );

  const sourceIssues = useMemo(
    () => checkAgainstSource(report.segments, sourceDuration, t),
    [report.segments, sourceDuration, t],
  );

  /**
   * The filenames the batch will really write.
   *
   * Deliberately the exporter's own planner rather than a local copy: sanitising, the 180-byte cap
   * and the `_2` de-duplication all have to agree with what FFmpeg is handed, and a second
   * implementation here would drift.
   */
  const plan = useMemo(
    () =>
      buildExportPlan({
        segments: report.segments,
        settings: cutSettings,
        // The picked file's name, not `videoName`. `videoName` is a label — the demo sets it to
        // "DEMO_PROJECT (no source video)" — and the render dialog plans from `sourceRef.name`, so
        // this is what makes the two agree about the extension.
        sourceName: sourceName ?? '',
        // The render dialog's prefix switch lives in `cutSettings` now, so both dialogs plan from
        // one value. It used to be local to the render dialog, and with it on the export wrote
        // `01_NAME.mov` against a preview that said `NAME.mp4`.
        indexPrefix: cutSettings.indexPrefix,
        // So the preview refuses exactly what the render will refuse: a row starting past the end
        // of the source. Without it this dialog would promise a clip the planner later drops.
        sourceDurationSec: sourceDuration,
      }),
    [report.segments, cutSettings, sourceName, sourceDuration],
  );

  /**
   * Whether the extension shown is a fact or a guess.
   *
   * With `container: 'same'` — the default — the extension comes from the master's own filename, and
   * the log is normally imported before the master is loaded. `outputExtension` then falls back to
   * `.mp4`, so this column confidently printed `NAME.mp4` for a batch that would write `NAME.mov`.
   * The names are the whole reason this table exists, so the uncertainty is stated rather than
   * papered over.
   */
  const extensionKnown = cutSettings.container !== 'same' || Boolean(sourceName);

  /**
   * "This log and this video are not the same shoot" — said once, in one sentence, at the moment the
   * two are first put together.
   *
   * **This is the first-order fix for the studio's "31 clips, only 11 rendered".** Their log runs to
   * 1:05:00 and the master they loaded is 35:29, so ten rows describe footage that is not in the
   * file. Every one of those rows already produced its own red line below — but ten red lines about
   * ten row numbers is a list of ten problems, and this is one problem. The operator read it as "the
   * app is fussy", pressed on, and found out at the render dialog, after the plan had silently
   * dropped from 31 to 21.
   *
   * Deliberately names BOTH files and BOTH lengths. Which of the two is wrong is not something the
   * app can know — the log may be for another take, or the master may be a partial export — and
   * guessing would send the operator to fix the wrong one.
   */
  const shootMismatch = useMemo(() => {
    if (!sourceDuration || report.segments.length === 0) return null;
    const pastEnd = report.segments.filter(
      (s) => s.isRetained && s.startTime >= sourceDuration,
    ).length;
    if (pastEnd === 0) return null;

    const logEnd = report.segments.reduce((max, s) => Math.max(max, s.endTime), 0);
    return {
      pastEnd,
      cuttable: report.segments.filter((s) => s.isRetained).length - pastEnd,
      logEnd,
    };
  }, [report.segments, sourceDuration]);

  const planById = useMemo(
    () => new Map(plan.items.map((item) => [item.segmentId, item])),
    [plan],
  );
  const excludedById = useMemo(
    () => new Map(plan.excluded.map((item) => [item.segmentId, item])),
    [plan],
  );

  // Escape closes, Tab stays inside, focus goes back to IMPORT_CSV. [UI-20] Escape was here; the
  // Tab trap was not, so tabbing past APPLY walked straight through to the timeline behind the
  // overlay — the exact symptom the file header claimed was fixed.
  useDialogKeys(isCSVImportOpen, panelRef, close);

  if (!isCSVImportOpen) return null;

  const allIssues = [...report.issues, ...sourceIssues];
  const errors = allIssues.filter((i) => i.level === 'error');
  const warnings = allIssues.filter((i) => i.level === 'warning');
  const infos = allIssues.filter((i) => i.level === 'info');
  const orderedIssues = [...errors, ...warnings, ...infos];

  const exportable = report.segments.filter((s) => s.isRetained);

  /**
   * Two rows that would write the same file.
   *
   * The planner already resolves this — the second one gets a `_2` — so nothing is overwritten and
   * this is not an error. It is still the finding that most often means the LOG is wrong (the same
   * take pasted twice, or a copied row whose column F was never edited), and it used to be the tail
   * of a grey caption that has been removed. It gets its own amber block, naming the files, because
   * "impossible to miss" is the whole reason this screen exists.
   */
  const collisions = plan.items.filter((item) =>
    item.renameReasons.some((reason) => reason.includes('Duplicate name')),
  );
  /** Spreadsheet row number for a plan item, so a collision can be found in Excel. */
  const rowBySegmentId = new Map(report.segments.map((seg) => [seg.id, seg.csvRow]));

  const hasText = rawText.trim().length > 0;

  /** Cột nào đóng vai nào cho file ĐANG dán — chữ cột/hàng trong mọi câu dưới đây lấy từ đây. */
  const resolution = report.resolution;
  const mapping = LOG_ROLES.map(
    (role) =>
      `${t(ROLE_LABEL[role])}→${
        resolution.roles[role].index === null ? t('not used') : resolution.roles[role].letter
      }`,
  ).join(' · ');
  /** Đỏ: thiếu vai bắt buộc (khoá Áp dụng) · vàng: vai bắt buộc khớp theo vị trí · xám: theo tiêu đề. */
  const mappingTone: 'error' | 'warn' | 'neutral' =
    resolution.missingRequired.length > 0
      ? 'error'
      : resolution.positionalRequired.length > 0
        ? 'warn'
        : 'neutral';

  /**
   * The footer hint — the answer to "why did nothing come in", which is the one moment the operator
   * needs the format written down. The row and the column letters are the ones the CURRENT schema
   * resolved to, not a recital of the default. The grouping sentence waits until there is actually a
   * grouping row to explain. Empty means everything is fine, and the block is not rendered at all.
   */
  const footerHint =
    report.segments.length === 0
      ? hasText
        ? t(
            'Nothing importable in this text. Data must start at row {row}, with a timecode in columns {start} and {end}.',
            {
              row: resolution.dataStartRow,
              start: resolution.roles.start.letter,
              end: resolution.roles.end.letter,
            },
          )
        : t('Paste the log or upload the CSV to see what will be imported.')
      : report.groupCount > 0
        ? t('Grouping rows are imported but left unticked so their footage is not exported twice.')
        : '';

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    // Clear the input immediately so re-picking the same file after fixing it in Excel still fires
    // a change event.
    input.value = '';
    if (!file) return;

    setFileName(file.name);
    setReadError(null);
    setDecodeWarning(null);

    /* XLSX (04/09, trả nợ «Không XLSX»): Rust (calamine) đọc sheet đầu thành các hàng
       chuỗi kiểu Excel-CSV; ở đây ghép lại thành CSV RFC 4180 rồi đổ vào `rawText` — từ đó trở đi
       đi ĐÚNG đường parseCsv + schema cột như mọi file .csv. Bản web không có Rust ⇒ nói thẳng. */
    if (/\.xlsx$/i.test(file.name)) {
      if (!isTauri()) {
        setRawText('');
        setReadError(t('XLSX needs the installed app. Save the sheet as CSV first, or paste the rows.'));
        return;
      }
      try {
        const rows = await docXlsx(new Uint8Array(await file.arrayBuffer()));
        const text = rowsToCsv(rows);
        setRawText(text);
        if (text.trim().length === 0) setReadError(t('{name} has no rows on its first sheet.', { name: file.name }));
      } catch (error) {
        setRawText('');
        setReadError(
          t('Could not read {name}: {error}', {
            name: file.name,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const decoded = decodeCsvBytes(new Uint8Array(buffer), t);
      setRawText(decoded.text);

      // A successful decode of the wrong encoding still produces U+FFFD; say so, because the names
      // in this file become the delivered filenames.
      const warning = decoded.text.includes('�')
        ? (decoded.warning ?? '') +
          (decoded.warning ? ' ' : '') +
          t(
            'The decoded text contains replacement characters (U+FFFD), so some accented characters were already lost before the app saw them.',
          )
        : decoded.warning;
      setDecodeWarning(warning);

      if (decoded.text.trim().length === 0) {
        setReadError(t('{name} is empty - nothing was read from it.', { name: file.name }));
      }
    } catch (error) {
      // The old code had no `onerror` at all, so an unreadable file looked like a dead button.
      setRawText('');
      setReadError(
        t('Could not read {name}: {error}', {
          name: file.name,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };

  /**
   * Start over.
   *
   * Everything this dialog shows below the paste area is derived from `rawText` through the two
   * memos, so emptying it empties the preview, the counters, the issue list and the plan in the same
   * render — there is no second copy of the parse to clear. The file name, the read error and the
   * encoding warning are cleared with it because they all describe the text that has just gone;
   * leaving `fileName` behind would label an empty box with the CSV it no longer holds.
   *
   * It does NOT touch the store. Nothing has been applied yet — APPLY is what writes to the project
   * — so this is a local reset, and the timeline behind the dialog is untouched by it.
   */
  const handleClearLog = () => {
    setRawText('');
    setFileName('');
    setReadError(null);
    setDecodeWarning(null);
  };

  const handleApplyCut = () => {
    if (report.segments.length === 0) return;
    // Cùng chốt với loadSource/openProject: thay cut list dưới chân một lô đang ghi là batch
    // xong sẽ đóng dấu «đã cắt» lên các clip MỚI theo fingerprint cũ.
    if (isBatchRunning()) {
      notify('warn', t('A render batch is still writing clips - stop it or let it finish before importing a log.'));
      return;
    }

    // The whole report goes in, not just the segments: the issues and the skipped-row list are kept
    // so the render dialog can show the same warnings again without forcing a re-import. The
    // source-length findings are merged in here because `parseCSVLog` cannot see the probe.
    const applied = applyCsvImport(
      {
        ...report,
        issues: allIssues,
        segments: report.segments.map((segment, idx) => ({
          ...segment,
          color: clipColorAt(idx),
        })),
      },
      fileName,
    );
    /* Mũi M: store là chốt cuối của luật «>1 nguồn thì log tắt» — ai đó thêm nguồn trong lúc
       modal này đang mở (kéo-thả không bị modal chặn) thì APPLY bị từ chối và phải NÓI ra,
       không được đóng modal như thể đã nhập xong. */
    if (!applied) {
      notify('warn', t('A CSV log matches ONE source - {n} sources are open, so cut by hand in CUSTOM.', {
        n: useStore.getState().sources.length,
      }));
      return;
    }
    close();
  };

  return (
    <DialogShell
      ref={panelRef}
      /* Vỏ CHUNG của app (05/09) thay cho bản chép tay: scrim `bg-ink/30` KHÔNG blur (lệnh Đại ca
         04/09 — timeline sau lưng vẫn phải đọc được), đầu và chân GHIM, chỉ THÂN cuộn. Bản cũ cho
         cả tấm `overflow-y-auto`, nên ở cửa sổ 1024×700 hàng nút APPLY cuộn khuất dưới đáy đúng
         lúc người dùng cần nó. `useDialogKeys` ở trên GIỮ NGUYÊN: nó còn một việc mà vỏ không
         làm — bẫy Tab trong hộp (Escape thì vỏ đã nuốt ở pha capture). */
      width="xl"
      title={t('Import shooting log')}
      onClose={close}
      closeLabel={t('Close CSV import')}
      footer={
        /* Câu gợi ý bên TRÁI, Huỷ + nút chính bên PHẢI — khuôn chân hộp của cả app. Khối gợi ý
           biến mất hẳn khi không có gì để nói: một icon «?» cạnh một chuỗi rỗng còn ồn hơn câu
           chữ nó thay thế. */
        <Toolbar grow gap="section">
          {footerHint ? (
            <div className="flex min-w-0 items-center gap-2 text-caption text-ink-soft">
              <HelpCircle className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">{footerHint}</span>
            </div>
          ) : (
            <span />
          )}
          <Toolbar className="shrink-0">
            <Button onClick={close} variant="secondary">
              {t('Cancel')}
            </Button>
            <Button
              onClick={handleApplyCut}
              disabled={report.segments.length === 0 || resolution.missingRequired.length > 0}
              title={
                report.segments.length === 0
                  ? t('No rows could be read from the log')
                  : t('Import {rows} row(s); {ticked} ticked for export', {
                      rows: report.segments.length,
                      ticked: exportable.length,
                    })
              }
              variant="primary"
              icon={<Check />}
            >
              {t('Apply ({count})', { count: exportable.length })}
            </Button>
          </Toolbar>
        </Toolbar>
      }
    >
        {/* Form Body — khe giữa các khối do `gap-4` của vỏ lo; lề dọc 24px cũ đã bỏ. */}
        <div className="flex flex-col gap-4">
          {/* File Upload & Clear bar. Both controls are 32px — the row used to pair a hand-padded
              36px label with a 32px Button. */}
          <Toolbar grow gap="between">
            {/* Still a <label> wrapping the real file input, because that is what opens the picker.
                It is painted with the same tokens as a secondary <Button> rather than made one:
                <Button> renders a <button>, and a button around a file input does not open it. So
                the height, the 12px padding, the 16px glyph and the 8px gap are copied from the
                32px row of the control table by hand. */}
            <label className="inline-flex h-control-md min-w-0 cursor-pointer items-center gap-2 rounded-control border border-hairline bg-surface px-3 text-body-md whitespace-nowrap text-ink transition-colors hover:bg-sunken">
              <Upload className="size-4 shrink-0 text-brand" aria-hidden="true" />
              {/* The chosen file's name is a filename, so it keeps the mono token; the caps
                  placeholder is an action label and takes the caps token's tracking. */}
              <span className={fileName ? 'max-w-[220px] truncate text-mono' : 'truncate text-body-md'}>
                {fileName || t('Upload log (.csv, .xlsx)')}
              </span>
              <input type="file" accept=".csv,.txt,.xlsx" className="hidden" onChange={handleFileUpload} />
            </label>

            {/* Where INSERT_SAMPLE_LOG was. Disabled with nothing to clear, so it can never look
                like a button that did nothing — the paste area and the preview below it are the
                only things it empties, and if they are already empty it says so by being flat. */}
            <Button
              onClick={handleClearLog}
              disabled={!hasText && !fileName && !readError && !decodeWarning}
              variant="secondary"
              icon={<Trash2 />}
              title={t(
                'Empty the paste area and the preview so you can start over. Nothing on the timeline is touched.',
              )}
            >
              {t('Clear log')}
            </Button>
          </Toolbar>

          {/* File could not be read at all */}
          {readError && (
            <Callout tone="error" title={t('File could not be read')}>
              {readError}
            </Callout>
          )}

          {/* Encoding fallback — the text may not be what the spreadsheet said */}
          {decodeWarning && (
            <Callout tone="warn" title={t('Encoding warning')}>
              {decodeWarning}
            </Callout>
          )}

          {/* Raw Text Input Area. <Field> owns the 8px label-to-control gap; the format note sits
              in its `actions` slot, which is hard right of the label exactly where it already was. */}
          <Field
            label={t('Log contents')}
            htmlFor="csv-raw-text"
            actions={
              <span className="text-caption text-ink-soft">
                {t('Timecodes as H:MM:SS, MM:SS or plain seconds')}
              </span>
            }
          >
            {/* Mono here is not decoration: the operator is reading columns of timecodes and
                filenames, and a proportional font makes a misaligned column invisible. */}
            <textarea
              id="csv-raw-text"
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`${schemaSampleHeader(logSchema)}\n${schemaSampleRow(logSchema)}`}
              className="w-full rounded-control border border-hairline bg-surface p-3 text-mono text-ink placeholder:text-ink-mute"
            />
          </Field>

          {/* Ánh xạ cột đang dùng: nói ra cột nào là gì TRƯỚC khi người dùng đọc
              bảng — «đúng tên, sai footage» là lỗi mà bảng xem trước không tự lộ. Vàng khi vai bắt
              buộc chỉ khớp theo vị trí; đỏ (và Áp dụng khoá) khi thiếu. */}
          {hasText && (
            <Callout
              tone={mappingTone}
              size="sm"
              actions={
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    // Ngăn kéo cấu hình nằm dưới scrim của hộp thoại này — đóng hộp rồi mới mở.
                    close();
                    openHostControlCenter();
                  }}
                >
                  {t('Change in Config Hub')}
                </Button>
              }
            >
              <span className="text-mono-sm">
                {resolution.headerRow
                  ? t('Columns from row {row}: {mapping}', { row: resolution.headerRow, mapping })
                  : t('No header row recognised - columns by position: {mapping}', { mapping })}
              </span>
              {mappingTone === 'error' && (
                <span className="mt-1 block">
                  {t('Required column(s) not found: {roles}', {
                    roles: resolution.missingRequired.map((r) => t(ROLE_LABEL[r])).join(', '),
                  })}
                </span>
              )}
              {mappingTone === 'warn' && (
                <span className="mt-1 block">
                  {t('{roles} matched by position, not by a header - check the preview table before applying.', {
                    roles: resolution.positionalRequired.map((r) => t(ROLE_LABEL[r])).join(', '),
                  })}
                </span>
              )}
            </Callout>
          )}

          {/* Row accounting — every examined row is accounted for, none vanish.
              These five stay. The prose sentence that used to repeat them underneath is what the
              operator called chatter, not the arithmetic itself: this is the only place "34 read,
              31 imported" is visible at a glance, and reading it costs no attention when the two
              alarming cells are grey. They go coloured on their own the moment they are not.
              Each cell is a FILL, never an outline — five borders in a row was the busiest thing on
              this screen. THE QUIET FILL IS NOW WHITE, NOT GREY: the dialog moved to `bg-canvas`, so
              a plain tile is a white <Card> floating on paper, which is what its `shadow-resting`
              was always drawing and never had anything to draw against. The three loud tones stay
              exactly as they were — they are the signal, and only they should be coloured.
              `padding="sm"` because the grid is five columns wide inside a dialog and the number is
              what has to fit. */}
          {hasText && (
            <div className="grid grid-cols-5 gap-3 text-center">
              {[
                { label: t('ROWS READ'), value: report.rowsExamined, tone: 'bg-surface' },
                {
                  label: t('IMPORTED'),
                  value: report.segments.length,
                  tone: 'bg-surface',
                },
                {
                  label: t('TO EXPORT'),
                  value: exportable.length,
                  tone: 'bg-brand-tint',
                },
                {
                  label: t('GROUP ROWS'),
                  value: report.groupCount,
                  tone: report.groupCount > 0 ? 'bg-warn-tint' : 'bg-surface',
                },
                {
                  label: t('SKIPPED'),
                  value: report.skipped.length,
                  tone: report.skipped.length > 0 ? 'bg-danger-tint' : 'bg-surface',
                },
              ].map((cell) => (
                /*
                 * `text-title`, not the display token. There are five numbers here and none of them
                 * is THE number on the screen — the display size is reserved for the one headline
                 * figure, and five of them at 28px would be five headlines. The caption under each
                 * is the micro-caps token, which carries the +0.06em these all-caps words need.
                 */
                <Card key={cell.label} padding="sm" className={cell.tone}>
                  <div className="text-title text-ink">{cell.value}</div>
                  <div className="mt-1 text-label-xs text-ink-soft">{cell.label}</div>
                </Card>
              ))}
            </div>
          )}

          {/* The headline the render dialog used to have to deliver: the log and the master do not
              match. Above the per-row list, because it is one problem, not ten. */}
          {shootMismatch && (
            /*
             * The one card on this screen that is allowed to shout, because it is the finding that
             * stops a batch being cut from the wrong master. The shout is the warn tint and a
             * heading one step up — `text-title`, the only size above body on the scale; the
             * `text-base` it was is 16px, which the scale does not have. The `p-4` and the explicit
             * AlertTriangle are gone because Callout already draws both for `warn`.
             *
             * `shadow-resting` AND NOT `shadow-raised`, which is what it carried until the
             * consistency pass. `raised` is the DIALOG tier — 48px of blur at 20px down, the tier
             * this panel's own shell is on — and nothing printed on a sheet can float above the
             * sheet. It was the only element in any of the four dialogs claiming its container's
             * altitude. `resting` puts it level with the white <Card> count tiles beside it, which
             * is where it actually is; the tint and the title do the shouting, as they should. It
             * is still the only Callout on this screen with a shadow at all.
             */
            <Callout
              tone="warn"
              title={
                <span className="text-title">
                  {t('This log and this video are not the same recording')}
                </span>
              }
              className="shadow-resting"
            >
              <p>
                <span className="text-body-md">{fileName || t('The log')}</span>{' '}
                {t('describes a shoot that runs to')}{' '}
                <span className="text-mono">{formatTimecode(shootMismatch.logEnd)}</span>
                {t(', but')}{' '}
                <span className="text-body-md">{sourceName || t('the video that is loaded')}</span>{' '}
                {t('is only')} <span className="text-mono">{formatTimecode(sourceDuration)}</span>{' '}
                {t('long.')}{' '}
                {t(
                  '{pastEnd} of the {total} clip(s) in this log start after the video ends, so there is nothing to cut for them.',
                  {
                    pastEnd: shootMismatch.pastEnd,
                    total: shootMismatch.pastEnd + shootMismatch.cuttable,
                  },
                )}
              </p>
              <p className="mt-2">
                {t(
                  'You can still import: {cuttable} clip(s) will be cut and the other {pastEnd} will be left out, and the render screen will say the same thing again before it writes anything. If that is not what you expect, either this is the wrong log for this video, or the video is a shorter export than the one the log was written against.',
                  { cuttable: shootMismatch.cuttable, pastEnd: shootMismatch.pastEnd },
                )}
              </p>
            </Callout>
          )}

          {/* Rows the parser refused, and why. Every one of them, with its spreadsheet row number */}
          {report.skipped.length > 0 && (
            <Callout
              tone="error"
              title={t('{count} row(s) skipped - these will NOT be cut', {
                count: report.skipped.length,
              })}
            >
              <ul className="max-h-24 space-y-1 overflow-y-auto">
                {report.skipped.map((row) => (
                  <li key={row.rowNumber}>
                    <span className="text-body-md">{t('Row {row}:', { row: row.rowNumber })}</span>{' '}
                    {row.reason}
                  </li>
                ))}
              </ul>
            </Callout>
          )}

          {/* Two rows heading for one filename. Promoted out of the caption that used to carry the
              rename counts: the planner's `_2` means no clip is lost on disk, but a duplicate name
              in column F is nearly always a duplicated ROW in the spreadsheet, and that is a
              mistake worth stopping for. Named files, not a count, so it can be found in Excel. */}
          {collisions.length > 0 && (
            <Callout
              tone="warn"
              title={t('{count} row(s) wanted a file name another row already has', {
                count: collisions.length,
              })}
            >
              <ul className="max-h-24 space-y-1 overflow-y-auto">
                {collisions.map((item) => (
                  <li key={item.segmentId}>
                    <span className="text-body-md">
                      {t('Row {row}:', { row: rowBySegmentId.get(item.segmentId) ?? '' })}
                    </span>{' '}
                    <span className="text-mono break-all">{item.fileName}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2">
                {t(
                  'A suffix was added so nothing is overwritten, and these are the names that will be written. If two rows describe the same clip by mistake, fix column F in the spreadsheet and import again.',
                )}
              </p>
            </Callout>
          )}

          {/* Validation issues — errors, warnings and info, all of them.
              GATED ON `hasText`, WHICH IT WAS NOT BEFORE. Parsing an empty box yields the issue
              "No rows could be read", so simply OPENING the importer greeted the operator with a
              red ERROR block for not yet having pasted anything. It was always wrong; it became the
              first thing on the screen once the explanatory subtitle above it was removed. With no
              text there is nothing to report on, and the footer already says what to do. */}
          {hasText && orderedIssues.length > 0 && (
            <Callout
              tone={errors.length > 0 ? 'error' : warnings.length > 0 ? 'warn' : 'info'}
              title={t('{errors} error(s), {warnings} warning(s), {notes} note(s)', {
                errors: errors.length,
                warnings: warnings.length,
                notes: infos.length,
              })}
            >
              <ul className="max-h-28 space-y-2 overflow-y-auto">
                {orderedIssues.map((issue) => (
                  /* The 20px badge sits inside the 20px first line box of the sentence beside it,
                     so `items-start` lands it optically without the 1px `mt-px` nudge it had. */
                  <li key={issue.id} className="flex items-start gap-2">
                    <Chip
                      size="micro"
                      shape="square"
                      tone={LEVEL_TONE[issue.level]}
                      icon={null}
                      className="uppercase"
                    >
                      {t(issue.level)}
                    </Chip>
                    <span>
                      <span className="text-body-md">{issue.title}</span> - {issue.detail}
                      {issue.resolution && <span className="text-ink-soft"> {issue.resolution}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Callout>
          )}

          {/* No source yet: say so rather than pretend the timecodes have been checked.
              A NOTICE, not an alert. The log is normally imported before the master is picked, so
              this is the ordinary case rather than a fault — `neutral size="sm"` is the quiet block
              the operator asked for. The wording is unchanged and the type is not smaller: the
              render screen still refuses to promise what it has not checked. */}
          {hasText && !sourceDuration && (
            /* No `icon`: the primitive draws the (i) for every tone and sizes it. */
            <Callout tone="neutral" size="sm">
              {t(
                'No source video loaded yet, so timecodes have not been checked against the real file length. Load the merged video and re-check before rendering.',
              )}
            </Callout>
          )}

          {/* Parsed Preview Table — including the exact filename each row will be written to */}
          {report.segments.length > 0 && (
            <div>
              {/* 12px below the heading, the same gap <Card> puts under its own title, so this
                  hand-built section reads as one of the cards rather than as a looser thing. */}
              {/* The "N of N filename(s) rewritten to be legal on disk" caption is gone. It fired on
                  every real import — 28 of the studio's 34 names contain a ':' or a '/' and always
                  will — so it reported the normal case as an event, which is exactly how a screen
                  teaches an operator to stop reading it. Nothing it carried is lost: WHICH rows were
                  rewritten and WHY is still on each row of the table below in warn ink, where it can
                  be checked against the name beside it, and the duplicate-name half of the sentence
                  is now its own amber block above. Only the aggregate went.
                  What survives here is the one part that is not always true: an extension the app is
                  still guessing at. */}
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-title text-ink">
                  {t('Detected clips ({count})', { count: report.segments.length })}
                </h3>
                {!extensionKnown && (
                  <span className="text-caption text-ink-soft">
                    {t('The extension follows the master, which is not loaded yet (shown as .???)')}
                  </span>
                )}
              </div>
              {/* The segment table is a white surface on the canvas sheet, so it is lifted rather
                  than outlined — the same trade <Card> makes. The hairline it used to carry was
                  there because this box sat on a white dialog and a shadow cannot separate white
                  from white; the dialog is canvas now, so the shadow can. */}
              <div className="max-h-56 overflow-auto rounded-card bg-surface shadow-resting">
                <table className="w-full text-left text-body text-ink">
                  {/* Table headers are the caps workhorse token, which brings its own +0.04em —
                      the `tracking-wider` guess it replaces was 0.05em on a 10px size.
                      The sunken head is its own surface against the white rows, so the six
                      hand-drawn `border-b`s under it are one line-work habit fewer. */}
                  <thead className="sticky top-0 bg-sunken text-label text-ink-soft">
                    <tr>
                      <th className="p-3">{t('ROW')}</th>
                      <th className="p-3">{t('START')}</th>
                      <th className="p-3">{t('END')}</th>
                      <th className="p-3">{t('LENGTH')}</th>
                      <th className="p-3">{t('PART')}</th>
                      <th className="p-3">{t('OUTPUT FILE')}</th>
                    </tr>
                  </thead>
                  {/* THE ONE `divide-y` LEFT IN THE APP, AND IT IS DELIBERATE. Every other ruled
                      list lost its rules this round — App.tsx's Project Details stats, the Control
                      Center's SYSTEM stats — because those are four label/value pairs where a rule
                      is decorating a gap. This is 34 rows across six columns and the operator reads
                      it the other way, tracking one row's START / END / LENGTH / PART / OUTPUT FILE
                      across its width to check a cut before importing it. A rule there is a ruler,
                      not a border: it is what stops the eye dropping a line halfway across. The
                      table's own container already gave up its hairline for a shadow above. */}
                  <tbody className="divide-y divide-hairline">
                    {report.segments.map((seg) => {
                      const item = planById.get(seg.id);
                      const excluded = excludedById.get(seg.id);
                      const rowIssue = allIssues.find(
                        (issue) => issue.segmentId === seg.id && issue.level !== 'info',
                      );

                      return (
                        <tr
                          key={seg.id}
                          className={
                            seg.isGroup
                              ? 'bg-warn-tint align-top text-ink-soft'
                              : rowIssue
                                ? 'bg-danger-tint align-top'
                                : 'align-top hover:bg-sunken'
                          }
                        >
                          {/* Row numbers, timecodes, lengths and the output filename are mono: they
                              are compared straight down the column. The PART name is prose. The
                              token carries the family and the 500 weight together, so the
                              `font-mono font-medium` pair these had is one class now. */}
                          <td className="p-3 text-mono text-ink-soft">{seg.csvRow}</td>
                          <td className="p-3 text-mono text-ink">
                            {formatTimecode(seg.startTime)}
                          </td>
                          <td className="p-3 text-mono text-ink">
                            {formatTimecode(seg.endTime)}
                          </td>
                          <td className="p-3 text-mono text-ink">
                            {doDaiDoanNguon(seg).toFixed(1)}s
                          </td>
                          <td className="p-3 text-body-md" title={seg.notes || undefined}>
                            {seg.tag}
                            {seg.isGroup && (
                              <Chip
                                tone="amber"
                                shape="square"
                                className="ml-2 align-middle"
                                title={t(
                                  'A section header that contains other rows. Left unticked so its footage is not exported twice.',
                                )}
                              >
                                {t('[group]')}
                              </Chip>
                            )}
                            {/* The grey second line under a name — that is the caption token. */}
                            {seg.product && seg.product !== '-' && (
                              <span className="mt-1 block text-caption text-ink-soft">
                                {seg.product}
                              </span>
                            )}
                          </td>
                          <td className="max-w-[260px] p-3">
                            {item ? (
                              <>
                                {/* The exact name FFmpeg will write. `break-all` because these run
                                    long and truncating the one thing the operator came here to
                                    check would defeat the purpose. */}
                                <span className="text-mono break-all text-ink">
                                  {extensionKnown
                                    ? item.fileName
                                    : item.fileName.replace(/\.[^.]+$/, '.???')}
                                </span>
                                {item.renamed && (
                                  <span
                                    className="mt-1 block text-caption text-warn-ink"
                                    title={seg.rawFileName}
                                  >
                                    {t('changed: {reasons}', {
                                      reasons: item.renameReasons.join('; '),
                                    })}
                                  </span>
                                )}
                              </>
                            ) : excluded ? (
                              // The triangle carries the meaning as well as the red, so a row that
                              // will not be written still reads as refused in greyscale. The glyph
                              // is centred inside a box one line box tall rather than pushed down
                              // with the 2px `mt-0.5` it had.
                              <span className="flex items-start gap-1.5 text-body-md text-ink">
                                <span className="flex h-5 shrink-0 items-center">
                                  <AlertTriangle
                                    className="size-3.5 text-danger"
                                    aria-hidden="true"
                                  />
                                </span>
                                <span>
                                  {t('not exported - {reason}', { reason: excluded.reason })}
                                </span>
                              </span>
                            ) : (
                              <span className="text-caption text-ink-soft">
                                {t('not exported (unticked)')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* What APPLY replaces. On screen rather than in a `title`, the same rule the render
            dialog's primary note follows: nobody hovers a button to find out what it destroys. */}
        {discards && report.segments.length > 0 && (
          <Callout tone="warn" className="mb-4">
            <span>
              {discards.addIns > 0
                ? t(
                    'APPLY replaces the {clips} clip(s) already on the timeline, and detaches the {addIns} overlay/music attachment(s) on them.',
                    { clips: discards.clips, addIns: discards.addIns },
                  )
                : t('APPLY replaces the {clips} clip(s) already on the timeline.', {
                    clips: discards.clips,
                  })}{' '}
              {t('Clips you made by splitting are lost.')}
              {discards.cutDone
                ? ' ' +
                  t(
                    'The app also forgets which clips are already written, so the next cut offers all of them again.',
                  )
                : ''}{' '}
              {t('Undo (⌘Z) puts it back.')}
            </span>
          </Callout>
        )}

    </DialogShell>
  );
};
