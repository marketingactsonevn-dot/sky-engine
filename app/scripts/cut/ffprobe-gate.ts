/**
 * ARGV FFPROBE CHO GATE — khi một gate chạy ffprobe THẬT để đọc file vào/ra hay dò keyframe.
 *
 * App KHÔNG dựng hai argv này bằng TypeScript: lệnh Rust `probe_source` / `keyframes_near`
 * (`src-tauri/src/cut.rs` › `probe_argv` / `keyframes_argv`) tự dựng, và cargo test
 * `argv_probe_va_keyframe_khop_fixture` ghim chúng vào `fixtures/argv_cases.json` › `probeArgs`.
 * Hai hàm dưới là đồ nghề của gate, và `check:cut:args` đối chiếu chúng với CÙNG mục fixture ấy —
 * hai phía đo vào một kỳ vọng, không phía nào làm chuẩn cho phía kia.
 */

/** `ffprobe -print_format json -show_format -show_streams` — đầu vào của `parseProbeOutput`. */
export function buildProbeArgs(inputPath: string): string[] {
  return ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', inputPath];
}

/** Keyframe trong cửa sổ `[windowStart, windowStart + windowLength]` — đầu vào của `parseKeyframeOutput`. */
export function buildKeyframeArgs(inputPath: string, windowStart: number, windowLength: number): string[] {
  const giay = (s: number) => Math.max(0, s).toFixed(3);
  return [
    '-v', 'error',
    '-read_intervals', `${giay(windowStart)}%+${giay(windowLength)}`,
    '-select_streams', 'v:0',
    '-skip_frame', 'nokey',
    '-show_entries', 'frame=pts_time',
    '-print_format', 'csv=p=0',
    inputPath,
  ];
}
