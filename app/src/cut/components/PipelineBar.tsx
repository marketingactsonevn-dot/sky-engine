import { useWorkspaceCommands } from '../../shell/workspaceCommands';
/**
 * The four steps of the job, in the order the operator actually works.
 *
 *   1  SOURCE   open the long recording; it lands on the timeline as one bar
 *   2  LOG      import the shooting log; the bar is replaced by the log's clips — NOTHING IS CUT
 *   3  CUSTOM   cut the bar up by hand, and reshape whatever is on the timeline — NOTHING IS CUT
 *   4  RENDER   the one and only step that writes files
 *
 * TWO ROUTES TO CLIPS, AND THE LOG IS ONLY ONE OF THEM. Step 3 used to be
 * `hasClips ? 'optional' : 'locked'`, so a video with no spreadsheet lit exactly one card — LOG —
 * and the manual route sat behind a lock reading "Import the log first". There was no way in from
 * here at all, which is the fault the operator reported: they do not always have a log, and cutting
 * by hand is not a fallback, it is the other half of the job.
 *
 * So with a source open and the timeline still empty, LOG AND CUSTOM ARE BOTH LIVE — same tint,
 * same lift, same blue edge, one verb each (IMPORT_CSV, SPLIT_BY_HAND) — and the strip underneath
 * names both ("Step 2 or 3 · LOG or CUSTOM") and says in words that only one of the two is needed.
 * Two lit doors is the true drawing of a fork. One lit door and one lock was a lie about what the
 * app can do.
 *
 * NEITHER IS TAGGED "OPTIONAL" WHILE THE TIMELINE IS EMPTY, and that is deliberate: you may skip
 * either one, but not both, because a clip has to come from somewhere. The OPTIONAL tag arrives on
 * CUSTOM the moment clips exist, which is when skipping it genuinely costs nothing — and LOG, if it
 * was the route not taken, is then tagged SKIPPED rather than left looking like unfinished work or
 * ticked DONE for an import that never happened.
 *
 * WHY THIS SHAPE. The bar used to read SOURCE → LOG → CONFIRM → CUT → CUSTOM, which cut the clips
 * before the customise step and then re-cut whatever had changed. The operator's own words about
 * that ordering: "I cannot tell whether anything has actually been cut at this point, because
 * importing the CSV already divided it into segments." They were right, and it is a design fault,
 * not a misreading — the timeline showed the master sliced into 31 pieces and nothing on screen said
 * those pieces were only a plan. So:
 *
 *   • steps 2 and 3 both say, in words, that nothing is written yet;
 *   • RENDER is the last step and is described as the only one that writes files;
 *   • CONFIRM is no longer a step of its own. It still exists — it is the tick inside the render
 *     dialog, which is the only screen that resolves and displays exactly what would be written, so
 *     a separate confirm step was a second, divergent description of the same list.
 *
 * "Re-cut only what changed" survives as a SECOND PASS of step 4, not as a step: once files exist,
 * RENDER counts the clips edited since and offers to write just those.
 *
 * WHY EDIT AND CUSTOM ARE ONE STEP NOW. They were two, and both were optional, both pointed at the
 * timeline, and both were reached by the same click. Two chips for one destination is two chances to
 * think you have missed something. One CUSTOM step covers both jobs — reshaping the clips and
 * hanging add-ins on them — and that is also what the operator asked for.
 *
 * ONCE CLIPS EXIST, step 3 is OPTIONAL and is drawn as optional — the LEAST lifted of the cards you
 * can press, and carrying an OPTIONAL tag — because a pipeline that looks like four gates trains
 * people to click through gates they do not need. A step is only drawn optional when skipping it
 * costs nothing, which is exactly why it is NOT drawn that way at the fork above. It keeps its
 * number either way, because the strip underneath says "Step 3 · CUSTOM" and a badge that disagreed
 * with the strip would be worse than a number nobody has to tick off. It stays clickable: clicking
 * it selects the first clip and points at the timeline, where that work is done.
 *
 * FOUR CARDS, FOUR HEIGHTS OFF THE PAGE. That is the whole of how the states are told apart now —
 * there is not a border anywhere in this file. Live step `shadow-raised`, done `shadow-resting`,
 * optional `shadow-flat`, locked nothing at all because it is BELOW the page rather than on it.
 * Two of the four used to draw no shadow whatsoever, which is why the bar read as painted-on
 * rectangles: half of a row cannot float if half of it is flat, and the eye reads the flat half as
 * the real plane. Measured on the running app, live and done differ by 16px of blur and locked is
 * the only card of the four that casts nothing.
 *
 * EVERY STEP DOES ITS OWN JOB. The header has no action buttons any more, so this bar is the only
 * way into the file picker and the CSV importer: step 1 opens the source picker, step 2 opens the
 * importer, step 4 opens the render dialog. Step 3 is the single exception and cannot be otherwise
 * — SPLIT, the trim handles and the rename box are ON the clips — so it takes the operator there
 * and its line has to name those three by hand, because nobody guesses a hover-revealed pencil.
 *
 * Nothing is greyed out in silence. A locked step's own line says what unlocks it, and the full
 * sentence for every step — including the reason RENDER is refusing — is the card's own `title`.
 *
 * DẢI «STEP n · … + câu giải thích» DƯỚI BỐN THẺ ĐÃ BỎ, VÀ CHIP «NO FILE WRITTEN YET» CŨNG BỎ
 * (mũi VỎ, 04/09). Lệnh Đại ca sau khi xem bản 2.0: «mấy cái status như STEP 1 · SOURCE “Open the
 * long video…” hay NO FILE WRITTEN YET không cần để ở đây, tốn diện tích — chuyển sang chỗ khác và
 * làm gọn hơn, hoặc bỏ luôn vì trùng thông tin chỗ khác đã có». Đo lại thì đúng là trùng:
 *   · dòng STEP chép lại câu của thẻ đang sáng — thẻ ấy đã mang câu ngắn trên mặt và câu đầy đủ
 *     trong `title` (tooltip + mô tả cho trình đọc màn hình); dải chỉ là bản in thứ ba;
 *   · chip «chưa ghi file» — thẻ RENDER đã nói điều ấy bằng thì tương lai («Write N file(s) into
 *     …» / «No clips yet — nothing to write») và đổi sang «N file(s) in …» khi đã ghi; bản tóm tắt
 *     dự án ở cột phải còn một dòng «Nothing written to disk yet» nữa.
 * Thanh nay CAO 86 px (bốn thẻ 62 + 12 đệm trên dưới) thay vì 106 — 20 px trả cho sân khấu và
 * timeline. Gate `check:uxui` UX-06 và `check:chu` đã chốt lại hợp đồng theo chỗ ở mới của hai lời
 * hứa ấy (thẻ RENDER + `title` của thẻ đang sáng), không xoá phép nào.
 */

import React from 'react';
import { Check, FileSpreadsheet, Loader2, Lock, Scissors, Video, Wand2 } from 'lucide-react';
import { lopPhuHienThi, nhacNgheDuoc } from '../core/track';
import { useStore } from '../store/useStore';
import { pendingSegments } from '../core/fingerprint';
import { dinhDanhBamMat } from '../core/banDoc';
import { useDinhDanhBamMat } from '../store/dinhDanhBamMat';
import { engine } from '../engine';
import { formatDuration } from '../core/timecode';
import { useRenderBlockedReason } from '../hooks/useRenderBlockedReason';
import { useT } from '../../lib/i18n';
import { countExportUnits } from '../services/mediaExportService';

type PipelineStep = 1 | 2 | 3 | 4;

/** The last step's number, in one place: the strip's fallback and its tint both key off it. */
const RENDER_STEP: PipelineStep = 4;

/**
 * `optional` is the state the old bar had no word for.
 *
 * `done` and `locked` describe a gate; an optional step is neither. It is available, it is never
 * owed, and it must not look like unfinished work sitting between the operator and the render.
 *
 * `active` is deliberately allowed on TWO steps at once, and on exactly one occasion: a source is
 * open, the timeline is empty, and LOG and CUSTOM are two ways of doing the same job. Nothing here
 * assumes there is only one live step — see `liveSteps` below.
 */
type StepState = 'done' | 'active' | 'optional' | 'locked';

interface StepSpec {
  n: PipelineStep;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  state: StepState;
  /** The line inside the chip. Short: the chip truncates. */
  detail: string;
  /** The whole sentence, for the strip under the bar and for the chip's tooltip. */
  instruction: string;
}

export const PipelineBar: React.FC<{
  onLoadVideo: () => void;
  onImportLog: () => void;
  /** Step 3: take the operator to the timeline, where trims, reordering and add-ins all happen. */
  onFocusTimeline: () => void;
  onRender: () => void;
  busy?: boolean;
}> = ({ onLoadVideo, onImportLog, onFocusTimeline, onRender, busy = false }) => {
  const t = useT();
  // `sourceRef` alone. `|| videoDuration > 0` ticked step 1 green for a project that sets a duration
  // and no source at all.
  const hasSource = useStore((s) => Boolean(s.sourceRef));
  const videoName = useStore((s) => s.videoName);
  const videoDuration = useStore((s) => s.videoDuration);
  const segments = useStore((s) => s.segments);
  const csvFileName = useStore((s) => s.csvFileName);
  /**
   * Did a shooting log put these clips here, or did the operator cut them by hand?
   *
   * `csvImportedAt` and not `csvFileName`: the importer defaults that name to an empty string, so a
   * log picked from somewhere that yields no filename would read as hand-cut. This flag decides
   * whether step 2 says DONE or SKIPPED, and a step claiming an import that never happened is the
   * one thing it must not get wrong. Cleared with the rest of the log in `clearAll`.
   */
  const logImported = useStore((s) => s.csvImportedAt !== null);
  /** Mũi M: >1 nguồn ⇒ bước LOG khoá (lệnh gốc c) — selector trả SỐ, luật check-selectors. */
  const sourceCount = useStore((s) => s.sources.length);
  const issues = useStore((s) => s.issues);
  const outputDir = useStore((s) => s.cutSettings.outputDir);
  const renderPhase = useStore((s) => s.renderPhase);
  const renderJobs = useStore((s) => s.renderJobs);
  const cutFingerprints = useStore((s) => s.cutFingerprints);
  const cutCompletedAt = useStore((s) => s.cutCompletedAt);
  const overlayCount = useStore((s) => s.overlays.length);
  const musicCount = useStore((s) => s.musicTracks.length);
  // Mũi O: pendingSegments cần cả NỘI DUNG add-in (fingerprint nhúng digest theo luật giao nhau).
  // Tham chiếu mảng sẵn có trong store — hợp luật check-selectors.
  const overlays = useStore((s) => s.overlays);
  const musicTracks = useStore((s) => s.musicTracks);
  const tracks = useStore((s) => s.tracks);
  // Ô 14 (30/08): pendingSegments cần cả thiết lập toàn lô. Object CÓ SẴN trong store (không dựng
  // mới trong selector) nên hợp luật check-selectors.
  const cutSettings = useStore((s) => s.cutSettings);
  // R06: bộ dò quỹ đạo phiên đang biết — chuỗi có sẵn, không gọi engine (lô bám mặt mới đọc tới).
  const boDoBamMat = useDinhDanhBamMat((s) => s.boDo);
  const dinhDanhHienTai = dinhDanhBamMat(boDoBamMat);

  /** The same verdict the header and sidebar render buttons use, so no two can disagree. */
  const renderBlockedReason = useRenderBlockedReason();

  const clips = segments.filter((s) => !s.isSource);
  const keepCount = countExportUnits(segments);
  const errorCount = issues.filter((i) => i.level === 'error').length;
  const hasClips = clips.length > 0;

  /**
   * THE FORK: a master is open and there is nothing on the timeline but the bar itself.
   *
   * The only moment two steps are live at once, and the one this whole rework exists for. Both ways
   * out of it produce the same thing — clips — so neither may be drawn as owed and neither may be
   * drawn as locked.
   */
  const atFork = hasSource && !hasClips;

  /**
   * Clips exist and no log produced them: the manual route was taken.
   *
   * Which makes step 2 SKIPPED rather than DONE. It is still pressable — importing a log later is a
   * real thing to want — but `applyCsvImport` REPLACES the whole segment list, so the hand-cut clips
   * would go, and the step's own sentence has to say so before it is pressed rather than after.
   */
  const handCut = hasClips && !logImported;

  /**
   * Mũi M — «CHỈ CUT TAY»: nhiều nguồn đang mở thì nhật ký CSV hết đường vào (timecode của một
   * log chỉ khớp MỘT file). Log ĐÃ nhập từ trước vẫn là DONE — clip từ CSV giữ nguyên, chỉ
   * không nhập thêm được; ba tầng cùng canh: chip này, guard openCsvImport, và applyCsvImport.
   */
  const multiSource = sourceCount > 1;
  const logLockedByMulti = multiSource && !logImported;

  const filesWritten = countExportUnits(
    segments.filter((segment) => cutFingerprints[segment.id] !== undefined),
  );
  const anythingWritten = cutCompletedAt !== null && filesWritten > 0;
  const staleCount = countExportUnits(
    pendingSegments(segments, cutFingerprints, lopPhuHienThi(overlays, tracks), nhacNgheDuoc(musicTracks, tracks), cutSettings, dinhDanhHienTai),
  );
  const rendering = renderPhase === 'preparing' || renderPhase === 'running';
  const jobsDone = renderJobs.filter((j) => j.status === 'done').length;

  const addInCount = overlayCount + musicCount;
  const canCut = engine.capabilities.canCut;

  /**
   * What stops the render step from being pressable, or null.
   *
   * Not simply `renderBlockedReason`: on a build that cannot run FFmpeg the dialog still produces a
   * runnable script, which is that build's real output, so the step stays live there — but a script
   * with no master to cut from is not output, hence the source check ahead of it, worded exactly as
   * the shared hook words it. A batch already running is never blocked: the chip is how the operator
   * gets back to the progress and the STOP button.
   */
  const renderStopper = !hasSource
    ? t('Load the master video first - there is nothing to cut from.')
    : canCut && !rendering
      ? renderBlockedReason
      : null;

  /**
   * Every line here is written as a colleague leaning over your shoulder.
   *
   * Not "LOG · 31 rows" but "the video splits into clips, nothing is written yet" — the person using
   * this shoots and edits video and has never read a status code. Where a step has already happened,
   * the line says what it produced instead of what to do.
   */
  const steps: StepSpec[] = [
    {
      n: 1,
      label: t('Source'),
      Icon: Video,
      state: hasSource ? 'done' : 'active',
      detail: hasSource
        ? // Mũi M: nhiều nguồn thì con số đứng trước cái tên — «đang mở mấy file» là điều bước
          // này phải nói được ngay trên chip. Đợt 2 (mũi TEXT2, 29/08): rút về trạng thái ngắn —
          // tên file đang preview đã hiện ngay trên khung phát, chip không cần nhắc lại.
          multiSource
          ? t('{n} sources open', { n: sourceCount })
          : // A loaded file whose length is still unknown says so rather than showing nothing: that
            // gap is the difference between "measuring" and "this file cannot be read".
            videoDuration > 0
            ? `${videoName} · ${formatDuration(videoDuration)}`
            : t('{name} · length not known yet', { name: videoName })
        : t('Open the long video you want to cut up'),
      instruction: hasSource
        ? t('{name} is on the timeline as one bar. It is untouched — nothing is ever written back to it.', {
            name: videoName,
          })
        : // MỘT CÂU DÀI HƠN CHIP, VÀ CÂU CHIP LÀ TIỀN TỐ CỦA NÓ — đó là hình dạng bắt buộc, không
          // phải một lựa chọn văn phong. Đợt TEXT2 (29/08 sáng) rút câu này xuống ĐÚNG BẰNG câu
          // trên chip, nên màn trống hiện y hệt một dòng ở hai chỗ cách nhau 20 px: thẻ NGUỒN nói
          // «Mở video dài bạn muốn cắt», rồi dải ngay dưới chép lại nguyên văn. Đó chính là thứ
          // Đại ca gọi tên chiều 29/08 — «thông tin trùng nhau thì gom lại».
          //
          // Không gom được bằng cách XOÁ một trong hai: gate `check:uxui` (UX-06) đếm chuỗi ấy
          // phải xuất hiện ≥2 lần trên màn Cut rỗng, và nó đếm như thế để CHỨNG MINH chip trạng
          // thái còn sống chứ không chỉ còn dải. Cách gom đúng vì thế là làm cho hai dòng KHÁC
          // NHAU VỀ TẦNG: chip nói trạng thái, dải nói trạng thái RỒI mở rộng ra điều chip không
          // có chỗ nói. Câu dài mở đầu bằng đúng câu ngắn, nên phép đếm của gate vẫn ra 2.
          t(
            'Open the long video you want to cut up — it lands on the timeline as one bar, and nothing is ever written back to it.',
          ),
    },
    {
      n: 2,
      label: t('Log'),
      Icon: FileSpreadsheet,
      // `hasClips` is checked before `hasSource`: importing the log first is reachable (the importer
      // has no video precondition), and a step that has plainly been taken must not read LOCKED.
      // At the fork it is `active` — offered, not owed; the words are what say it is skippable, and
      // the CUSTOM card lit beside it is what proves it.
      // `logLockedByMulti` đứng TRƯỚC mọi nhánh: nhiều nguồn thì đường log đóng bất kể fork.
      state: logLockedByMulti
        ? 'locked'
        : handCut ? 'optional' : hasClips ? 'done' : atFork ? 'active' : 'locked',
      detail: logLockedByMulti
        ? t('A CSV log matches ONE source - {n} are open', { n: sourceCount })
        : // Đợt 2 (mũi TEXT2, 29/08): chip chỉ còn TRẠNG THÁI — «Skipped» đã có tag nói, «planned
          // from …» là phần giảng, cả hai câu đầy đủ vẫn sống nguyên ở `instruction` bên dưới.
          handCut
        ? t('{count} clip(s) cut by hand', { count: clips.length })
        : hasClips
          ? t('{count} clip(s)', { count: clips.length })
          : !hasSource
            ? // KHOÁ VÌ CÙNG MỘT LẼ VỚI BƯỚC 3, NHƯNG KHÔNG ĐƯỢC VIẾT CÙNG MỘT CÂU (29/08).
              // Hai thẻ đứng cạnh nhau cùng ghi «Mở video trước» là đúng hai lần một chữ — chính
              // thứ Đại ca gọi là thông tin trùng nhau. Nên mỗi thẻ nói TÊN CON ĐƯỜNG của nó
              // trước rồi mới tới điều kiện: đọc ngang một dải là thấy sẵn ngã ba sắp tới, thay
              // vì hai ô xám giống hệt nhau.
              t('Log route · open the video first')
            : // WHAT THIS ROUTE IS FOR, not what it does: the operator either has a log for today's
              // shoot or they do not, and that one fact picks the route.
              t('Have a log? The fast route'),
      instruction: logLockedByMulti
        ? t(
            'A CSV log matches ONE source - {n} sources are open, so cut by hand in CUSTOM.',
            { n: sourceCount },
          )
        : handCut
        ? t(
            "You skipped the log and cut {count} clip(s) by hand. You can still import one, but it replaces your clips with the log's — UNDO brings yours back. Nothing has been written to disk either way.",
            { count: clips.length },
          )
        : hasClips
          ? t(
              '{count} clip(s) planned from {log}, {keep} ticked to keep{errors}. These are marks on the timeline, not files — nothing has been cut.',
              {
                count: clips.length,
                log: csvFileName || t('the log'),
                keep: keepCount,
                errors:
                  errorCount > 0 ? t(', {count} row(s) need fixing', { count: errorCount }) : '',
              },
            )
          : !hasSource
            ? t(
                'Open the video first — the log is a list of timecodes and there is nothing to measure them against yet.',
              )
            : // THE FORK SENTENCE, and the strip shows it: this is the only card of the two whose
              // line is read out in full there, so it has to teach both routes, not just its own.
              t(
                'Two ways to get clips, and you only need one. With a shooting log, import it here and the whole video splits into clips in one go — the fast route. Without one, skip this step and cut by hand in CUSTOM. Neither writes a file.',
              ),
    },
    {
      n: 3,
      label: t('Custom'),
      Icon: Wand2,
      // Reachable from the moment there is anything on the timeline to work on — a source bar is
      // enough, because splitting that bar IS the manual route. `hasClips` first so that a log
      // imported before any video (which the importer allows) still leaves this step available.
      state: hasClips ? 'optional' : atFork ? 'active' : 'locked',
      // ONE STEP, TWO JOBS, AND THE LINE HAS TO NAME BOTH — reshaping the clips and hanging add-ins
      // on them. When add-ins exist the count replaces the invitation, because what is attached is
      // the more useful thing to see; the trimming half is then carried by the full sentence below.
      detail: !hasClips
        ? atFork
          ? // Đợt 2 (mũi TEXT2, 29/08): chip chỉ đặt tên con đường; nút SPLIT và cách đi nằm ở
            // `instruction` — câu đầy đủ vẫn nguyên bên dưới.
            t('No log? Cut it by hand')
          : // Nửa kia của cặp ngay trên: cùng một điều kiện, hai con đường khác nhau.
            t('Hand-cut route · open the video first')
        : addInCount > 0
          ? t('{overlays} overlay(s), {tracks} music track(s) attached', {
              overlays: overlayCount,
              tracks: musicCount,
            })
          : // Đợt 2: bốn việc của bước này thành bốn danh từ — «Optional» đã có tag nói.
            t('Split · trim · rename · music'),
      instruction: !hasClips
        ? atFork
          ? t(
              'No log needed. Park the playhead where a clip should end and press SPLIT on the timeline; drag a clip edge to move where it starts or ends; rename each piece with the pencil beside its name — once it is split it is a clip, not the master. Nothing is written to disk.',
            )
          : t('Open the video first — there is nothing to cut up yet.')
        : addInCount > 0
          ? t(
              '{overlays} overlay(s) and {tracks} music track(s) are attached, and you can still split, rename, trim, reorder or delete clips on the timeline. All of it is applied when you render, not before.',
              { overlays: overlayCount, tracks: musicCount },
            )
          : t(
              'Optional. On the timeline below: press SPLIT to cut the clip under the playhead in two, drag a clip edge to make it longer or shorter, rename a clip with the pencil beside its name, drag it to reorder it or delete it — and drop music on the Audio track or an image on the Overlay track. Still nothing written.',
            ),
    },
    {
      n: RENDER_STEP,
      label: t('Render'),
      Icon: Scissors,
      state: !hasClips || renderStopper
        ? 'locked'
        : // Files exist and every clip on the timeline matches one: the job is finished. Anything
          // edited since puts this step back to live, which is the second pass.
          anythingWritten && staleCount === 0
          ? 'done'
          : 'active',
      detail: !hasClips
        ? // NOT "Import the log first" any more: that was this bar telling the operator the log was
          // the only way to fill the timeline, on the one card that cannot be pressed to fix it.
          t('No clips yet — nothing to write')
        : rendering
          ? t('Writing files now — {done} of {total} done', {
              done: jobsDone,
              total: renderJobs.length,
            })
          : // The stopper first: a locked chip has to say what locked it, and "save a script" is not
            // that. Below it, the two builds' normal descriptions of the same step.
            renderStopper
            ? renderStopper
            : !canCut
              ? t('Save a script and run it where FFmpeg is installed')
              : anythingWritten
                ? staleCount === 0
                  ? t('{count} file(s) in {folder}', {
                      count: filesWritten,
                      folder: outputDir || t('the output folder'),
                    })
                  : t('{count} file(s) changed since — write just those again', {
                      count: staleCount,
                    })
                : t('Write {count} file(s) into {folder}', {
                    count: keepCount,
                    folder: outputDir || t('a folder you choose'),
                  }),
      instruction: !hasClips
        ? t(
            'Nothing to write yet: the timeline has no clips on it. Import a shooting log, or press SPLIT on the timeline to cut them by hand — then come back here, because this is the only step that writes a file.',
          )
        : rendering
          ? t(
              'Writing files now: {done} of {total} clip(s) done. STOP is at the top of the window, beside RENDERING, and inside the render dialog.',
              { done: jobsDone, total: renderJobs.length },
            )
          : renderStopper
            ? renderStopper
            : // EXPORT_SCRIPT lives INSIDE the render dialog, and only there — the header button of
              // that name has been removed, so sending the operator to it would be sending them to
              // a control that no longer exists.
              !canCut
              ? t(
                  'This build cannot run FFmpeg. Open this step and use EXPORT_SCRIPT in the render dialog to save the cuts as a file, then run it on a machine that has FFmpeg.',
                )
              : anythingWritten
                ? staleCount === 0
                  ? t(
                      'Finished: {count} file(s) are in {folder}. Everything on the timeline matches what is on disk.',
                      { count: filesWritten, folder: outputDir || t('the output folder') },
                    )
                  : t(
                      '{count} output file(s) have changed since the last render. Render again writes only those — the other files stay as they are.',
                      { count: staleCount },
                    )
                : t(
                    'This is the only step that writes files. Check the list, press CONFIRM_LIST, and it writes {count} file(s) into {folder}; the source files are not changed.',
                    { count: keepCount, folder: outputDir || t('a folder you choose') },
                  ),
    },
  ];

  /**
   * One handler per step, in the same order. Each one DOES the step rather than pointing at it:
   * the picker, the CSV importer and the render dialog are all opened from here, because the header
   * that used to carry those buttons no longer has any.
   */
  const handlers: Array<() => void> = [onLoadVideo, onImportLog, onFocusTimeline, onRender];

  /**
   * Which step is "current" for ARIA: the live step, or the FIRST of them at the fork.
   *
   * The fallback is RENDER — no step is live exactly when the job is finished or when RENDER is
   * refusing, and in both of those RENDER's card is the one whose sentence matters.
   *
   * At the fork two steps are live, and LOG wins on purpose: its sentence is the one written to
   * describe BOTH routes. CUSTOM's own sentence, the how-to for the manual route, stays on
   * CUSTOM's tooltip where it belongs.
   */
  const liveSteps = steps.filter((s) => s.state === 'active');
  const focus = liveSteps[0] ?? steps[steps.length - 1];

  const commandPaths = ['/source.open', '/log.import', '/timeline.edit', '/render.open'];
  useWorkspaceCommands(steps.map((step, index) => ({
    label: step.label, path: commandPaths[index], run: handlers[index], available: !busy && step.state !== 'locked',
  })));
  return (
    <nav aria-label={t('Cut pipeline')} className="studio-pipeline workflow-commands">
      {steps.map((spec, index) => {
        const locked = spec.state === 'locked';
        return <button key={spec.n} type="button" disabled={locked || busy} title={spec.instruction}
          data-state={spec.state} onClick={handlers[index]} aria-current={spec.state === 'active' && spec.n === focus.n ? 'step' : undefined}>
          <spec.Icon aria-hidden="true" /><span><strong>{spec.label}</strong><small>{spec.detail}</small></span>
          {spec.n === RENDER_STEP && rendering ? <Loader2 aria-hidden="true" className="animate-spin" /> : locked ? <Lock aria-hidden="true" /> : spec.state === 'done' ? <Check aria-hidden="true" /> : null}
        </button>;
      })}
    </nav>
  );
};
