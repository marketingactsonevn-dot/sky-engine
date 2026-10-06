/**
 * Exporting the whole batch as a runnable shell script.
 *
 * This is what makes the web build genuinely useful instead of a demo. The browser cannot cut a
 * 6.5 GB file, but it can do everything else — read the log, catch the bad timecodes, resolve the
 * names, work out the exact FFmpeg invocation for all 31 clips — and then hand the user a file they
 * double-click. The result is byte-identical to what the desktop build would have produced,
 * because both call `buildCutArgs` — with the same add-ins. The script used to call it without them
 * and therefore cut the right 31 clips with the logo, the caption and the music bed all missing,
 * which is the one failure mode a "byte-identical" promise cannot survive.
 *
 * It is also the escape hatch on desktop: a studio can keep the script, run it on the edit
 * workstation overnight, or paste it into a render farm.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NHÓM GỘP — TỪ «TỪ CHỐI CÓ LỜI» SANG «LÀM ĐƯỢC» (mũi SCRIPT, 29/08/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Từ 24/08 tới 29/08, `buildExportScript` TỪ CHỐI mọi nhóm gộp. Lời từ chối ấy đúng lúc nó
 * được viết: `buildScript` gọi `buildCutArgs` một lần với `start`/`end` CẤP TASK, mà với nhóm
 * gộp đó là «đầu mảnh đầu → cuối mảnh cuối THEO NGUỒN» — tức một lệnh `-ss…-to` ôm trọn cả
 * khúc footage không ai chọn nằm giữa hai mảnh (đo được 4 phút 40 giây trong ca thật), exit 0,
 * đúng tên file. Từ chối còn hơn nói dối.
 *
 * Nhưng đợt 29/08 làm lời từ chối ấy nuốt luôn một tính năng: **reel highlight LÀ một nhóm
 * gộp**. Đại ca dựng reel xong, bấm EXPORT_SCRIPT, và gặp một câu bảo đi gỡ gộp — tức bảo đi
 * phá chính cái reel vừa dựng.
 *
 * Điều đã đổi để mở được lời từ chối: ba thì của nhóm gộp (cắt mảnh → nối → trộn nhạc một lần)
 * nay là một hàm THUẦN dùng chung, `engine/nhomGop.ts::duToanNhomGop`. `engine/native.ts` chạy
 * bộ argv ấy qua `run_cut`; file này in ĐÚNG bộ argv ấy ra .sh/.bat. Không có bản chép tay thứ
 * hai của bộ cờ ffmpeg, nên lời hứa «byte-identical» vẫn còn nguyên — và gate
 * `scripts/cut/verify-script-nhom-gop.ts` so từng chữ giữa hai đường, rồi CHẠY THẬT cái .sh để
 * đo file ra.
 */

import { buildCutArgs } from './ffmpegArgs';
import { argvNoiNhom, duToanNhomGop, ghepDuong } from './nhomGop';
import type { KeHoachNhomGop } from './nhomGop';
import type { CutTask } from './types';
import type { ProbeResult, RenderSettings } from '../core/types';
import { doDaiRaCuaManh } from '../core/giuKhung';

export type ScriptFlavour = 'sh' | 'bat';

export interface ScriptOptions {
  sourcePath: string;
  outputDir: string;
  tasks: CutTask[];
  settings: RenderSettings;
  probe: ProbeResult | null;
  flavour: ScriptFlavour;
  /** Written into the header so the user knows which log produced this. */
  csvName?: string;
}

/** POSIX single-quote escaping: close, insert an escaped quote, reopen. */
function shQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Windows batch quoting. `%` must be doubled or `cmd` treats it as a variable, and the whole
 * argument is wrapped in double quotes — which is why a `"` inside a filename is stripped by
 * `sanitiseFileName` long before it reaches here.
 */
function batQuote(value: string): string {
  return `"${value.replace(/%/g, '%%')}"`;
}

/**
 * TÊN THƯ MỤC SÂN TẠM CỦA SCRIPT — nằm TRONG thư mục xuất, không phải trong temp của hệ điều
 * hành, và đó là ba quyết định gộp lại:
 *
 *   · **Không dùng `%TEMP%` / `$TMPDIR`.** Trên `.bat`, mọi đối số đi qua `batQuote`, và
 *     `batQuote` NHÂN ĐÔI dấu `%` (đúng, cho một dấu `%` thật trong tên thư mục) — nên một biến
 *     môi trường lọt vào argv sẽ ra `%%TEMP%%` và ffmpeg đi tìm một thư mục tên đúng như thế.
 *     Đường dẫn trong script phải là văn bản NGUYÊN, không có gì để cmd bung ra.
 *   · **Nằm cạnh clip.** Người chạy script thấy ngay chỗ chứa mảnh dở khi có sự cố, và thư mục
 *     xuất là nơi duy nhất script CHẮC CHẮN ghi được — nó vừa `mkdir` xong ở trên.
 *   · **Một tên cố định, dùng chung cho mọi nhóm.** Tên file bên trong đã mang `safeId` của
 *     từng nhóm nên không đụng nhau, và một dòng dọn duy nhất ở cuối là xoá sạch.
 */
const SAN_TAM_SCRIPT = '_sky_gop_tmp';

export function buildScript(options: ScriptOptions): string {
  const { sourcePath, outputDir, tasks, settings, probe, flavour, csvName } = options;
  const isSh = flavour === 'sh';
  const quote = isSh ? shQuote : batQuote;
  const sep = isSh ? '/' : '\\';
  const lines: string[] = [];

  const stageDir = `${outputDir}${outputDir.endsWith(sep) ? '' : sep}${SAN_TAM_SCRIPT}`;

  /**
   * Every clip's arguments, resolved before a single line is written.
   *
   * Up front because the header has to state how many clips carry a burn-in, and that number is not
   * knowable from the tasks alone: `buildCutArgs` is the only thing that decides whether the add-ins
   * produced a filter graph. A clip whose only add-in is a caption produces none here — a script is
   * written before any caption has been rasterised, so none of them carry a `pngPath` yet — and
   * keeps its lossless copy, so counting attachments would over-report. `-filter_complex` in the
   * vector is that decision, read back rather than guessed at.
   *
   * NHÓM GỘP (mũi SCRIPT, 29/08) đi nhánh `duToanNhomGop` — CÙNG hàm thuần mà `engine/native.ts`
   * dùng để chạy nhóm trên desktop, nên bộ cờ ffmpeg chỉ được viết ra MỘT LẦN trong repo. Không
   * chép tay lần thứ hai: hai bản chép tay là hai bản lệch nhau, chỉ còn là câu hỏi khi nào.
   */
  type MucIn =
    | { loai: 'don'; task: CutTask; args: string[]; burnsIn: boolean; giay: number }
    | { loai: 'nhom'; task: CutTask; keHoach: KeHoachNhomGop; burnsIn: boolean; giay: number };

  const built: MucIn[] = tasks.map((task): MucIn => {
    const outputPath = `${outputDir}${sep}${task.outputName}`;
    if (task.pieces?.length) {
      const keHoach = duToanNhomGop({
        task,
        sourcePath,
        probe: probe ?? null,
        /* CHUẨN ÂM LƯỢNG TẮT CỨNG Ở ĐƯỜNG SCRIPT (mũi F5, 31/08) — và tắt ở ĐÂY, chỗ dựng kế
           hoạch, chứ không bỏ qua một argv ở chỗ in.
           Lượt 2 phải nạp năm con số mà lượt 1 in ra stderr dưới dạng JSON; bóc chúng trong shell
           là viết một trình đọc JSON bằng `sed` cho macOS và bằng `for /f` cho Windows — hai bản,
           không bản nào test được ở đây. Và chạy MỘT lượt cho rẻ thì không phải là rẻ hơn mà là
           SAI KHÁC: chế độ động bơm tiếng ồn nền lên trong những đoạn im lặng.
           Tắt ở tầng kế hoạch còn tránh một cái giá câm: bật cờ này trên một nhóm KHÔNG có nhạc
           nền làm kế hoạch mọc thêm một lượt cuối chỉ để mã hoá lại AAC mà không chuẩn được gì.
           Dòng chú thích trong script (dưới) là chỗ nói ra rằng băng này CHƯA cân. */
        settings: { ...settings, chuanAmLuong: false },
        stageDir,
        outputPath,
        sep,
        // hwEncoder cố tình BỎ TRỐNG — cùng lý do với nhánh đơn ngay dưới.
      });
      return {
        loai: 'nhom',
        task,
        keHoach,
        /* «Chậm» của nhóm gộp CHỈ tính mảnh phải nung HÌNH — KHÔNG tính lượt trộn nhạc cuối.
           Lượt ấy là `-c:v copy`: nó encode 30 giây AAC và chép nguyên hình, chạy ở tốc độ đĩa.
           Đếm nó vào «re-encoded — much slower than the rest» là hứa một đêm cho một việc mười
           giây, và một header nói dối về chi phí thì tệ hơn một header không nói gì. Câu về
           lượt trộn nhạc có chỗ riêng của nó, ngay trên từng nhóm. */
        burnsIn: keHoach.manh.some((m) => m.args.includes('-filter_complex')),
        // Thời lượng của nhóm là TỔNG ĐỘ DÀI MẢNH, không phải `end - start` cấp task: với nhóm
        // gộp hai con số ấy chênh nhau đúng bằng khúc footage nằm giữa hai mảnh trong nguồn —
        // tới 4 phút 40 giây trong ca thật, và một header nói dối là một header vô dụng.
        giay: keHoach.tongGiay,
      };
    }
    const args = buildCutArgs({
      // Mũi M: task mang nguồn riêng thì script cắt từ nguồn ấy — options.sourcePath/probe là
      // fallback của nguồn chính, cùng hợp đồng với engine/native.ts.
      inputPath: task.inputPath ?? sourcePath,
      outputPath,
      start: task.start,
      end: task.end,
      mode: task.mode,
      settings,
      probe: task.probe !== undefined ? task.probe : probe,
      addIns: task.addIns,
      /**
       * **No `hwEncoder`, and that omission is deliberate — do not "fix" it.**
       *
       * A re-encode here lands on libx264/libx265, which is slower than the chip and is the only
       * safe choice for a file that leaves this app. The app's own batch can afford to try a
       * hardware encoder because it watches the failure and steps down (`afterFailure` in
       * `native.ts`); a script cannot. It is text. If the chip named in it turns out to be one this
       * machine's FFmpeg lists but cannot open — the ordinary Windows case, where the public builds
       * carry NVENC, Quick Sync and AMF on every copy — then every line of the script fails, one
       * after another, with no fallback and nobody watching.
       *
       * And the script is routinely run somewhere else: that is what it is for. The chip resolved on
       * the machine that EXPORTED it says nothing about the machine that runs it.
       */
    });
    /* GIÂY RA: clip đổi tốc độ ra file dài `(end − start) / rate` — cùng phép mà
       `engine/native.ts` (tổng thời lượng lô) và nhóm gộp ngay trên đã dùng. Bản cũ cộng đoạn NGUỒN:
       1× 60 s + 2× nguồn 60 s thì header ghi «2.0 minutes total» cho 1,5 phút file. */
    return { loai: 'don', task, args, burnsIn: args.includes('-filter_complex'), giay: doDaiRaCuaManh(task) };
  });

  const burnInCount = built.filter((entry) => entry.burnsIn).length;
  const mergedCount = built.filter((entry) => entry.loai === 'nhom').length;
  const totalSeconds = built.reduce((sum, entry) => sum + entry.giay, 0);

  if (isSh) {
    lines.push('#!/usr/bin/env bash');
    // Fail fast, and treat a failure inside a pipe as a failure. Without this the script would
    // cheerfully carry on after ffmpeg dies and report success at the end.
    lines.push('set -euo pipefail');
  } else {
    lines.push('@echo off');
    // Explicitly OFF, and it matters now that caption text reaches this file: with delayed expansion
    // on, cmd eats a `!` inside a quoted argument, so `Wow!` would be burned in as `Wow`. Nothing
    // generated below uses `!var!`, so there is nothing to lose by turning it off — and a console
    // started with `cmd /v:on` would otherwise turn it on behind our back.
    lines.push('setlocal disabledelayedexpansion');
    // UTF-8, or Vietnamese filenames become mojibake in the console and on disk.
    lines.push('chcp 65001 >nul');
  }

  const comment = isSh ? '#' : 'REM';
  lines.push('');
  lines.push(`${comment} ─────────────────────────────────────────────────────────────`);
  lines.push(`${comment}  Scene splitter - generated automatically`);
  if (csvName) lines.push(`${comment}  Log:    ${csvName}`);
  lines.push(`${comment}  Source:  ${sourcePath}`);
  // Mũi M: liệt kê các nguồn PHỤ để người chạy script biết cần đủ mấy file trước khi bấm. Mảnh
  // của nhóm gộp cũng mang nguồn riêng, nên chúng phải được kể ở đây như mọi clip khác.
  const nguonPhu = new Set<string>();
  for (const task of tasks) {
    for (const p of [task.inputPath, ...(task.pieces ?? []).map((m) => m.inputPath)]) {
      if (p && p !== sourcePath) nguonPhu.add(p);
    }
  }
  for (const extra of nguonPhu) {
    lines.push(`${comment}  Source:  ${extra}`);
  }
  lines.push(`${comment}  Clips:   ${tasks.length}  ·  ${(totalSeconds / 60).toFixed(1)} minutes total`);
  lines.push(`${comment}  Mode:    ${settings.mode === 'copy' ? 'stream copy (no quality loss)' : 're-encode (frame exact)'}`);
  if (mergedCount > 0) {
    // Người chạy script phải biết trước là nó sẽ tạo một thư mục và tự xoá: một thư mục lạ mọc
    // ra giữa chừng trong folder giao hàng là thứ khiến người ta bấm Ctrl-C.
    lines.push(
      `${comment}  Merged:  ${mergedCount} file(s) are joined from several pieces - each is cut,`,
    );
    lines.push(`${comment}           concatenated and (when it has music) mixed in one pass.`);
    lines.push(`${comment}           Pieces go to "${SAN_TAM_SCRIPT}" and are deleted at the end.`);
  }
  if (burnInCount > 0) {
    // The one number that decides whether this is a coffee break or an overnight job. A copied clip
    // runs at disk speed; a clip with an overlay, a caption or a music bed has to be decoded,
    // composited and encoded, and that is roughly realtime.
    lines.push(
      `${comment}  Burn-in: ${burnInCount} of ${tasks.length} clip(s) carry an overlay, caption or music`,
    );
    lines.push(`${comment}           and are re-encoded - those are much slower than the rest.`);
  }
  lines.push(`${comment}`);
  lines.push(`${comment}  Requires ffmpeg on your PATH.`);
  lines.push(`${comment}  Check with:  ffmpeg -version`);
  lines.push(`${comment} ─────────────────────────────────────────────────────────────`);
  lines.push('');

  if (isSh) {
    lines.push('if ! command -v ffmpeg >/dev/null 2>&1; then');
    lines.push('  echo "ffmpeg not found. Install it with: brew install ffmpeg" >&2');
    lines.push('  exit 1');
    lines.push('fi');
    lines.push('');
    lines.push(`mkdir -p ${quote(outputDir)}`);
    if (mergedCount > 0) lines.push(`mkdir -p ${quote(stageDir)}`);
  } else {
    lines.push('where ffmpeg >nul 2>nul');
    lines.push('if errorlevel 1 (');
    lines.push('  echo ffmpeg not found. Download it from https://ffmpeg.org/download.html');
    lines.push('  exit /b 1');
    lines.push(')');
    lines.push('');
    lines.push(`if not exist ${quote(outputDir)} mkdir ${quote(outputDir)}`);
    if (mergedCount > 0) lines.push(`if not exist ${quote(stageDir)} mkdir ${quote(stageDir)}`);
  }
  lines.push('');

  built.forEach((entry, index) => {
    const { task } = entry;
    const label = `[${index + 1}/${tasks.length}] ${task.outputName}`;
    lines.push(`${comment} ${label}`);
    // Which clip is the slow one, said on the clip. Someone watching a batch stall on number 12 can
    // then see why without reading the argument vector.
    if (entry.burnsIn) lines.push(`${comment}   re-encode: add-ins burned in`);
    if (entry.loai === 'nhom') {
      lines.push(`${comment}   merged: ${entry.keHoach.manh.length} piece(s) cut, then joined`);
      if (entry.keHoach.argvTronNhac) {
        // Đây là câu chữa đúng lỗi «cắt luôn music»: một dải nhạc, một lần trộn, hình không đụng.
        lines.push(`${comment}   music:  one final pass lays the bed over the whole file (video is copied, not re-encoded)`);
      }
      /* CHUẨN ÂM LƯỢNG KHÔNG ĐI THEO SCRIPT (mũi F5, 31/08) — và nói thẳng ra thay vì im lặng.
         Lượt 2 phải nạp năm con số mà lượt 1 in ra stderr dưới dạng JSON; bóc chúng trong shell
         nghĩa là viết một trình đọc JSON bằng `sed` cho macOS và bằng `for /f` cho Windows, hai
         bản, không bản nào test được ở đây. Bản một lượt thì KHÔNG phải rẻ hơn mà là SAI khác:
         nó chạy chế độ động và bơm tiếng ồn nền lên trong những đoạn im lặng. Nên script giao ra
         băng CHƯA cân, và câu dưới đây là chỗ người đọc biết điều đó. */
      if (settings.chuanAmLuong) {
        lines.push(
          `${comment}   loudness: NOT levelled here - two-pass loudnorm needs the RENDER button in the app`,
        );
      }
    }
    lines.push(isSh ? `echo ${quote(label)}` : `echo ${label.replace(/[<>|&^]/g, '')}`);

    if (entry.loai === 'don') {
      lines.push(`ffmpeg ${entry.args.map(quote).join(' ')}`);
      lines.push('');
      return;
    }

    /* ── NHÓM GỘP: BA THÌ, ĐÚNG THỨ TỰ MÀ APP CHẠY ───────────────────────────────────────────
       Thứ tự và bộ đối số đến từ `duToanNhomGop`, không từ đây — file này chỉ lo phần shell:
       viết file danh sách, và bọc mỗi argv trong đúng một dòng `ffmpeg`. */
    const ke = entry.keHoach;
    const listPath = ghepDuong(stageDir, ke.tenFileDanhSach, sep);
    const outputPath = `${outputDir}${sep}${task.outputName}`;

    for (const manh of ke.manh) {
      lines.push(`ffmpeg ${manh.args.map(quote).join(' ')}`);
    }
    /* MỐI NỐI CHUYỂN CẢNH (04/09) — sau MỌI mảnh, đúng thứ tự `duToanNhomGop` xếp: mối nối sau
       đọc file ra của mối nối trước, nên thứ tự là một phần của bộ argv, không phải của shell. */
    for (const noi of ke.manhNoi) {
      lines.push(
        `${comment}   transition: ${noi.chuyenCanh.kieu} ${noi.chuyenCanh.giay}s between piece ${noi.index + 1} and ${noi.index + 2}`,
      );
      lines.push(`ffmpeg ${noi.args.map(quote).join(' ')}`);
    }

    /* FILE DANH SÁCH CONCAT — nội dung là TÊN TRẦN của các mảnh (lý do ở
       `KeHoachNhomGop.dongDanhSach`), và tên trần ấy chỉ gồm [A-Za-z0-9_-] + đuôi vì
       `duToanNhomGop` tự sinh chúng từ `safeId`. Nhờ thế thân file không có một ký tự nào cần
       thoát ở BẤT KỲ lớp nào — vừa lớp shell, vừa lớp cú pháp của concat demuxer. Đây là lý do
       không dùng đường dẫn đầy đủ ở đây: đường dẫn đầy đủ mang theo dấu nháy, dấu %, khoảng
       trắng của thư mục người dùng chọn, và phải thoát ĐÚNG hai lần khác nhau trên hai shell
       khác nhau — bốn cách sai cho một thứ vốn không cần tồn tại. */
    if (isSh) {
      // Heredoc với dấu ngoặc quanh nhãn ⇒ thân KHÔNG bị bung biến, không bị hiểu `\` là thoát.
      lines.push(`cat > ${quote(listPath)} <<'SKY_CONCAT_LIST'`);
      for (const dong of ke.dongDanhSach) lines.push(dong);
      lines.push('SKY_CONCAT_LIST');
    } else {
      // `>` đặt TRƯỚC `echo`: dạng `echo x> f` để lại một khoảng trắng thừa cuối dòng, còn dạng
      // này thì không. CRLF do `echo` sinh ra là thứ concat demuxer đọc được (đây chính là công
      // thức `(for %%i in (*) do @echo file '%%i') > list.txt` mà cả thế giới Windows đang dùng).
      ke.dongDanhSach.forEach((dong, i) => {
        lines.push(`${i === 0 ? '>' : '>>'} ${quote(listPath)} echo ${dong}`);
      });
    }

    lines.push(`ffmpeg ${argvNoiNhom(ke, listPath, outputPath).map(quote).join(' ')}`);
    if (ke.argvTronNhac) {
      lines.push(`ffmpeg ${ke.argvTronNhac.map(quote).join(' ')}`);
    }
    lines.push('');
  });

  if (mergedCount > 0) {
    /* DỌN SÂN TẠM — ở CUỐI, và chỉ ở cuối.
       Không đặt `trap`/`rd` chạy trên mọi đường thoát: `set -euo pipefail` làm script chết ngay
       tại lệnh hỏng, và khi ấy các mảnh đã cắt là bằng chứng DUY NHẤT để biết nó chết ở mảnh
       nào. Xoá chúng trên đường thất bại là lấy mất đúng thứ người ta cần để sửa. Chạy trót lọt
       thì không còn ai cần chúng nữa, và dòng dưới đây xoá sạch. */
    lines.push(`${comment} Merge scratch - the pieces above are no longer needed.`);
    lines.push(
      isSh
        ? `rm -rf ${quote(stageDir)}`
        : `if exist ${quote(stageDir)} rd /s /q ${quote(stageDir)}`,
    );
    lines.push('');
  }

  if (isSh) {
    lines.push(`echo "Done. ${tasks.length} file(s) in ${outputDir}"`);
  } else {
    lines.push(`echo Done. ${tasks.length} file(s) in ${outputDir}`);
    lines.push('pause');
  }

  // Windows wants CRLF or the whole file is one line in Notepad.
  return lines.join(isSh ? '\n' : '\r\n');
}

/**
 * A machine-readable description of every exported clip.
 *
 * This is the piece the current workflow throws away. Columns C, D and E of the log say which
 * makeup step each clip shows and which product is used — far more than the AI server can infer
 * from a filename. Writing it alongside the clips turns "31 videos in a folder" into a labelled
 * dataset.
 */
export interface ManifestEntry {
  fileName: string;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  part: string;
  product: string;
  detail: string;
  sourceRow: number;
  cutMode: string;
  /** Where the clip really starts once keyframe snapping is taken into account. */
  actualStartSec?: number;
  driftSec?: number;
  /**
   * HM-FC-25 — tên file tờ duyệt khung (`<tên>_contact.jpg`) và ảnh bìa (`<tên>_poster.jpg`) nằm
   * cạnh clip. VẮNG khi công tắc tắt (mặc định) hay file ấy không ghi được — `JSON.stringify` bỏ
   * khoá `undefined`, nên manifest của lô không bật ra đúng từng khoá như trước.
   */
  contactSheet?: string;
  poster?: string;
}

export interface ManifestOptions {
  sourceName: string;
  sourceDurationSec: number;
  csvName?: string;
  entries: ManifestEntry[];
}

export function buildManifest(options: ManifestOptions): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      source: {
        fileName: options.sourceName,
        durationSec: Number(options.sourceDurationSec.toFixed(3)),
      },
      log: options.csvName ?? null,
      clipCount: options.entries.length,
      clips: options.entries.map((entry) => ({
        ...entry,
        startSec: Number(entry.startSec.toFixed(3)),
        endSec: Number(entry.endSec.toFixed(3)),
        durationSec: Number(entry.durationSec.toFixed(3)),
        actualStartSec:
          entry.actualStartSec === undefined ? undefined : Number(entry.actualStartSec.toFixed(3)),
        driftSec: entry.driftSec === undefined ? undefined : Number(entry.driftSec.toFixed(3)),
      })),
    },
    null,
    2,
  );
}
