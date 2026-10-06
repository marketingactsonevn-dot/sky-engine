/**
 * Turning column F into a filename that every filesystem will actually accept.
 *
 * In the real log, 28 of 34 names contain `:` or `/`. Those are not cosmetic problems:
 *
 *   `/`  is the path separator on macOS and Linux. Writing
 *        "…Thoa kem dưỡng/primer chuẩn bị nền.mp4" does not create a file with a slash in the name —
 *        it fails, or silently writes into a directory called "…Thoa kem dưỡng".
 *   `:`  is illegal on Windows (and is the legacy separator on macOS, which is why Finder still
 *        displays a `:` in a filename as `/`).
 *
 * The user has said they will clean up the CSV rule at source. This module still runs: it is the
 * last line of defence, and it also handles the two problems no CSV convention can prevent —
 * name-length limits and collisions.
 *
 * TWO LENGTH RULES, MEASURING TWO DIFFERENT THINGS
 * ------------------------------------------------
 * They are not variations of one limit and neither one implies the other:
 *
 *   macOS / Linux   255 **bytes** per path component. It is a rule about the FILENAME alone, and it
 *                   counts UTF-8 bytes, so a Vietnamese name is 2–3 bytes per accented character.
 *                   The folder it sits in is irrelevant.
 *   Windows         260 **characters** for the WHOLE PATH — drive, every folder, the separators and
 *                   the filename together — unless long-path support has been switched on, which it
 *                   is not by default. It counts characters, so accents are free, but a deep studio
 *                   folder can consume most of the budget before the filename starts.
 *
 * A name can pass one and fail the other in either direction, so both are modelled: `MAX_NAME_BYTES`
 * below, and `fileNameCharBudget` / `truncateToChars` for the path rule.
 */

/* Lý do đổi tên lên thẳng hàng «đổi tên: …» của hộp Xuất video và Nhập nhật ký (tiếng Việt), nên
   dịch ngay lúc sinh (C-11, 05/09 đêm) — cùng tiền lệ `core/csv.ts`, `core/validate.ts`. Gate
   `verify-path-limit` khoá `setLang('en')` để các phép `includes('Duplicate name')` vẫn đo đúng. */
import { getLang, translate } from '../../lib/i18n';

const RESERVED_WINDOWS = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

/**
 * Characters no filesystem in this workflow tolerates, mapped to a readable stand-in rather than a
 * blanket `_`. `Close-up: Nền` reads better as `Close-up - Nền` than as `Close-up_ Nền`.
 */
const REPLACEMENTS: Array<[RegExp, string]> = [
  [/\s*:\s*/g, ' - '],
  [/\s*\/\s*/g, ' - '],
  [/\s*\\\s*/g, ' - '],
  [/[<>"|?*]/g, ''],
  // Control characters, including the newline a multi-line spreadsheet cell can carry.
  [/[\x00-\x1f\x7f]/g, ' '],
];

/**
 * macOS and most Linux filesystems cap a single path component at 255 **bytes**, not characters.
 * Vietnamese is 2–3 bytes per accented character in UTF-8, so a 136-character name can be 160+
 * bytes. The limit here is deliberately well under 255 to leave room for the extension, a `_2`
 * de-duplication suffix, and any prefix a user adds later.
 */
const MAX_NAME_BYTES = 180;

/**
 * The longest full path Windows will accept without long-path support: `MAX_PATH` is 260 and it
 * INCLUDES the terminating null, so 259 characters are actually usable.
 *
 * **This rule is applied on every platform, not only when the app is running on Windows.** That is a
 * deliberate choice and it costs something, so here is the reasoning:
 *
 *   • The clips are a delivery. They are handed to the AI server and copied onward, and a studio
 *     that cuts on a Mac today opens the same folder from a Windows workstation tomorrow. A name
 *     that is legal only on macOS is not "fine" — it is a failure that has been postponed to the
 *     moment nobody is watching, which is exactly the shape of failure this app exists to prevent.
 *   • Applying it only on Windows would mean the same log, the same folder and the same app produce
 *     two different sets of filenames depending on which machine cut them. The manifest, the
 *     RENDER_LOG and anything downstream keyed on a filename would disagree between the two.
 *   • The cost is small and bounded. The budget is measured against the folder the operator actually
 *     chose, so a normal delivery folder leaves 200+ characters for the name and nothing changes at
 *     all; only a genuinely deep folder shortens anything. And when it does, the operator is told.
 *
 * The honest limitation, stated rather than hidden: the budget can only be measured against the path
 * on THIS machine. `/Volumes/RAID/Clips` is not the length it will be as `D:\Deliveries\...`, so this
 * is a good proxy, not a guarantee about a folder the app has never seen.
 */
const MAX_PATH_CHARS = 259;

/**
 * The shortest stem worth writing. Below this a name is refused instead of truncated.
 *
 * Twelve characters is what it takes to still carry an `01_` index prefix, seven characters of the
 * step name and a `_2` de-duplication suffix at the same time. Shorter than that and the result is
 * neither recognisable as the row it came from nor reliably distinct from its neighbours — at which
 * point a clip written under it is worse than no clip, because it looks like a delivery.
 */
const MIN_STEM_CHARS = 12;

const encoder = new TextEncoder();

export function byteLength(value: string): number {
  return encoder.encode(value).length;
}

/** Truncates on a character boundary so a multi-byte character is never cut in half. */
export function truncateToBytes(value: string, maxBytes: number): string {
  if (byteLength(value) <= maxBytes) return value;

  let result = '';
  let used = 0;
  // Iterate by code point, not by UTF-16 unit, so surrogate pairs survive intact.
  for (const char of value) {
    const size = byteLength(char);
    if (used + size > maxBytes) break;
    result += char;
    used += size;
  }
  return result.trimEnd();
}

/**
 * How many characters are left for the filename once this folder has taken its share of the 260.
 *
 * The budget is `drive + folders + separator + filename + extension`, and the filename is the only
 * part this module may shorten — which is why the check cannot be made without knowing the folder.
 * The number returned covers the WHOLE final name: any `01_` index prefix, the stem, any `_2`
 * de-duplication suffix and the extension.
 *
 * Can come back zero or negative. That is not an error to swallow: it is the folder being too deep
 * to write anything into, and the caller must refuse the clip rather than truncate it to nothing.
 */
export function fileNameCharBudget(outputDir: string): number {
  // A trailing separator belongs to neither side and would otherwise be counted twice — once in the
  // folder and once as the separator added below.
  const dir = outputDir.replace(/[\\/]+$/, '');
  return MAX_PATH_CHARS - dir.length - 1;
}

/**
 * Truncates to at most `maxChars`, counted the way Windows counts a path, without ever cutting
 * inside a character.
 *
 * Three things are being kept whole here, and each has bitten somebody:
 *
 *   1. **Surrogate pairs.** Iterating with `for…of` walks code points, so an emoji in a step name is
 *      never left as half of itself.
 *   2. **Combining marks.** macOS hands filenames back in NFD, where `ề` is a plain `e` followed by
 *      two combining marks. Stopping between the letter and its marks does not produce a shorter
 *      Vietnamese name — it produces a DIFFERENT word, silently. So a cluster that only half fits is
 *      dropped whole.
 *   3. **Trailing dots and spaces.** Legal in the middle of a name and fatal at the end of one on
 *      Windows: the file cannot be opened afterwards. Sanitising already removed them, but a cut can
 *      expose a new one.
 *
 * `maxChars` is measured in UTF-16 code units because that is the unit `MAX_PATH` is enforced in.
 */
export function truncateToChars(value: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  if (value.length <= maxChars) return value;

  let result = '';
  for (const char of value) {
    if (result.length + char.length > maxChars) break;
    result += char;
  }

  // We stopped in the middle of an accented letter: drop its base character too, rather than
  // handing back the unaccented letter as if it had been in the log.
  if (/^\p{M}/u.test(value.slice(result.length))) {
    result = result.replace(/\P{M}\p{M}*$/u, '');
  }

  return result.replace(/[. ]+$/, '');
}

export interface SanitiseResult {
  name: string;
  /** True when anything at all was altered — the UI highlights these rows. */
  changed: boolean;
  reasons: string[];
}

/**
 * Cleans one filename. Does NOT add an extension and does NOT resolve collisions;
 * `buildFileNames` does both, because both need to see the whole list.
 */
export function sanitiseFileName(input: string): SanitiseResult {
  const reasons: string[] = [];
  const original = input;
  let name = input.trim();

  if (!name) {
    return { name: '', changed: original !== '', reasons: ['Empty name'] };
  }

  for (const [pattern, replacement] of REPLACEMENTS) {
    if (pattern.test(name)) {
      const label = pattern.source.includes(':')
        ? 'colon'
        : pattern.source.includes('/')
          ? 'slash'
          : pattern.source.includes('\\\\')
            ? 'backslash'
            : pattern.source.includes('u0000')
              ? 'control character'
              : 'illegal character';
      if (!reasons.includes(`Replaced ${label}`)) reasons.push(`Replaced ${label}`);
      // Reset lastIndex — these are global regexes and `test` advances it.
      pattern.lastIndex = 0;
      name = name.replace(pattern, replacement);
    }
    pattern.lastIndex = 0;
  }

  // Collapse runs of whitespace. Three rows of the real log have a double space.
  if (/\s{2,}/.test(name)) {
    name = name.replace(/\s{2,}/g, ' ');
    reasons.push('Collapsed repeated spaces');
  }

  // A trailing dot or space makes a file unopenable on Windows.
  const trimmed = name.replace(/[. ]+$/g, '').replace(/^[. ]+/g, '');
  if (trimmed !== name) {
    name = trimmed;
    reasons.push('Trimmed leading/trailing dots and spaces');
  }

  if (RESERVED_WINDOWS.has(name.toUpperCase())) {
    name = `${name}_`;
    reasons.push('Clashed with a Windows reserved name');
  }

  if (byteLength(name) > MAX_NAME_BYTES) {
    name = truncateToBytes(name, MAX_NAME_BYTES);
    reasons.push(`Shortened to ${MAX_NAME_BYTES} bytes`);
  }

  if (!name) {
    name = 'clip';
    reasons.push('No usable characters left');
  }

  return { name, changed: name !== original, reasons };
}

export interface NamedSegmentInput {
  id: string;
  rawName: string;
  /** Fallback when the file-name column (F by default) is empty. */
  part?: string;
  start: number;
  /**
   * True for a clip the operator cut by hand, i.e. one no shooting log produced.
   *
   * It changes nothing about the name — it changes what the operator is TOLD about the name. The
   * two fallback notes below are worded in spreadsheet columns, which is the right sentence for a
   * log row and a lie on the manual route, where there is no spreadsheet: every hand-cut clip came
   * back `renamed: true` with "Column F empty - used column C" beside it in the render dialog, on a
   * route where column F cannot exist. A hand-cut clip's name IS its filename, so using it is not an
   * alteration and there is nothing to report.
   *
   * Optional and defaulting to false so that every existing caller — the validator, the CSV
   * importer's preview, the verification scripts — keeps the log wording it already had.
   */
  handCut?: boolean;
}

export interface NamedSegment {
  id: string;
  fileName: string;
  changed: boolean;
  reasons: string[];
  /**
   * Why this clip cannot be written at all, in a sentence the operator can act on, or undefined when
   * it can be. Set only when the output folder is so deep that no usable filename fits in the
   * Windows path limit — every clip in the batch gets the same answer, because it is the folder that
   * is wrong, not the name.
   *
   * A refusal, not a silent shortening: `…/Glossy Eye Bunny/clips/a.mp4` is not a delivery, and the
   * operator moving one folder up is a two-second fix they can only make if they are told.
   */
  refused?: string;
}

/**
 * Result of placing one finished stem inside the path budget, uniquely.
 *
 * Truncation and de-duplication are resolved together, in one loop, because each can undo the other:
 * shortening two different names can make them identical, and the `_2` that separates them again
 * costs two more characters that also have to fit. Doing them in sequence produced either a name
 * over budget or — far worse — two clips resolving to one file, which is the failure this whole
 * module exists to prevent.
 */
function placeStem(
  stem: string,
  ext: string,
  budget: number | null,
  taken: Set<string>,
): { stem: string; truncated: boolean; deduped: boolean } {
  // The extension is not negotiable, so it comes off the top; what is left is the stem's room.
  const room = budget === null ? null : budget - ext.length;

  for (let attempt = 1; ; attempt += 1) {
    const suffix = attempt === 1 ? '' : `_${attempt}`;
    let head = room === null ? stem : truncateToChars(stem, room - suffix.length);
    // Truncation strips trailing dots and spaces, so a name made only of those can empty out.
    if (!head) head = 'clip';

    const candidate = `${head}${suffix}`;
    const key = candidate.toLowerCase();

    if (!taken.has(key)) {
      taken.add(key);
      return { stem: candidate, truncated: head !== stem, deduped: attempt > 1 };
    }

    // Unreachable in practice — `MIN_STEM_CHARS` guarantees room for a four-digit suffix — but an
    // unbounded loop inside the render dialog would hang the app, and a suffixed name is a better
    // answer than a frozen window.
    if (attempt > 9999) {
      taken.add(key);
      return { stem: candidate, truncated: head !== stem, deduped: true };
    }
  }
}

/**
 * Produces the final filename for every segment: sanitised, extension applied, and collisions
 * resolved by appending `_2`, `_3`, …
 *
 * Collisions are real here — rows 5/19/33 of the sample share a naming pattern with their children,
 * and any two rows with the same step name would otherwise silently overwrite each other. Losing a
 * clip to a name clash is the kind of failure nobody notices until the AI server is short a file.
 *
 * `outputDir` is what turns the Windows path rule from unenforceable into enforceable: without it
 * there is no way to know how much of the 260 characters the folder has already spent. Callers that
 * genuinely have no folder yet — the CSV importer's first preview, the validator — leave it out and
 * get the byte rule alone, which is the same behaviour this function has always had.
 */
export function buildFileNames(
  segments: NamedSegmentInput[],
  extension: string,
  options: {
    indexPrefix?: boolean;
    outputDir?: string;
    /**
     * Chữ cột tên file / cột bước THEO SCHEMA đang đọc, để hai câu «Column F empty - used column C»
     * nói đúng cột của file này. Thiếu thì chữ của hợp đồng mặc định (F/C) — mọi người gọi cũ giữ
     * nguyên câu họ đã có.
     */
    columns?: { fileName: string; part: string };
  } = {},
): NamedSegment[] {
  const cotTen = options.columns?.fileName ?? 'F';
  const cotBuoc = options.columns?.part ?? 'C';
  /**
   * Every finished stem, lower-cased, rather than a count of stems seen before de-duplication.
   *
   * The distinction is load-bearing now that truncation exists: a shortened name has to be checked
   * against the names actually taken, including ones a later row would have claimed. Keeping a
   * counter of raw stems could hand `A_2` to a row whose own cleaned name was already `A_2` — two
   * clips, one file. Lower-cased because macOS is case-insensitive by default, so `Intro` and
   * `intro` are the same file there.
   */
  const taken = new Set<string>();
  const ext = extension.startsWith('.') ? extension : `.${extension}`;

  const outputDir = options.outputDir?.trim() ?? '';
  const budget = outputDir ? fileNameCharBudget(outputDir) : null;

  /**
   * The folder itself is too deep for any name — refuse the whole batch, identically, up front.
   *
   * This is the case the operator must never discover half way through a run with fifteen clips
   * already on disk. It is stated once here so every row carries the same sentence and the same fix.
   */
  const refused =
    budget !== null && budget - ext.length < MIN_STEM_CHARS
      ? `The output folder path is ${outputDir.length} characters long, which leaves no room for a ` +
        `filename inside the ${MAX_PATH_CHARS + 1}-character limit Windows puts on a whole path. ` +
        `Choose an output folder closer to the top of the drive, or with shorter folder names, and ` +
        `cut again.`
      : undefined;

  // Index by timeline position so the prefix reflects playback order, not row order.
  const order = new Map(
    [...segments].sort((a, b) => a.start - b.start).map((s, i) => [s.id, i + 1]),
  );

  return segments.map((segment) => {
    const base = segment.rawName || segment.part || '';
    const result = sanitiseFileName(base);

    let stem = result.name;
    const reasons = [...result.reasons];

    if (!segment.rawName && segment.part && !segment.handCut) {
      reasons.push(translate(getLang(), 'Column {name} empty - used column {step}', { name: cotTen, step: cotBuoc }));
    }
    if (!base) {
      stem = `clip_${String(order.get(segment.id) ?? 1).padStart(2, '0')}`;
      reasons.push(
        segment.handCut
          ? translate(getLang(), 'This clip has no name - numbered instead')
          : translate(getLang(), 'Columns {name} and {step} both empty - numbered instead', { name: cotTen, step: cotBuoc }),
      );
    }

    // The index prefix is part of the name the budget has to cover, so it is applied before the
    // path check rather than after it.
    if (options.indexPrefix) {
      stem = `${String(order.get(segment.id) ?? 1).padStart(2, '0')}_${stem}`;
    }

    if (refused) {
      // The name is returned unshortened on purpose: it is the name the log asked for, and the
      // caller is about to refuse the clip rather than write anything under it.
      return {
        id: segment.id,
        fileName: `${stem}${ext}`,
        changed: reasons.length > 0,
        reasons,
        refused,
      };
    }

    const placed = placeStem(stem, ext, budget, taken);

    if (placed.truncated) {
      // Said in the operator's terms — what happened, and what it means for the delivery. This lands
      // on the row in the render dialog and in the CSV importer's preview, before anything is cut,
      // because a clip whose filename no longer matches the shooting log is something they have to
      // agree to rather than find out about.
      reasons.push(
        translate(getLang(), 'Shortened to fit the {limit}-character Windows path limit - this filename no longer matches the shooting log', { limit: MAX_PATH_CHARS + 1 }),
      );
    }
    if (placed.deduped) {
      reasons.push(translate(getLang(), 'Duplicate name - suffix added'));
    }

    return {
      id: segment.id,
      fileName: `${placed.stem}${ext}`,
      changed: reasons.length > 0,
      reasons,
    };
  });
}
