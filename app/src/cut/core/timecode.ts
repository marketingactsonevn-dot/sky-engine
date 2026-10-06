/**
 * Timecode parsing and formatting.
 *
 * Everything internally is **seconds as a float**. Timecodes only exist at the edges: reading the
 * CSV and rendering to the screen or to an FFmpeg argument.
 *
 * The prototype's parser used `parseFloat(p) || 0` per component, which silently turns any
 * unparseable piece into 0 — so `"abc:30"` became 30 seconds instead of being rejected. Here a
 * malformed timecode returns `null` and the caller has to decide what to do about it, which is how
 * the CSV validator can report the offending row instead of cutting at the wrong place.
 */

/** Result of a parse attempt. `null` means the input was not a timecode at all. */
export type ParsedTime = number | null;

const HMS = /^(\d{1,3}):([0-5]?\d):([0-5]?\d)(?:[.,](\d{1,3}))?$/;
const MS = /^(\d{1,4}):([0-5]?\d)(?:[.,](\d{1,3}))?$/;
const PLAIN_SECONDS = /^(\d+(?:[.,]\d+)?)$/;
const FRAMES = /^(\d+)f$/i;
/** SMPTE-ish `HH:MM:SS:FF` or `HH:MM:SS;FF` (drop-frame). Needs an fps to resolve the frame part. */
const SMPTE = /^(\d{1,3}):([0-5]?\d):([0-5]?\d)[:;](\d{1,3})$/;

export interface ParseOptions {
  /** Needed only for frame-based inputs (`1234f`, or SMPTE `HH:MM:SS:FF`). */
  fps?: number;
}

/**
 * Parses `H:MM:SS`, `HH:MM:SS.mmm`, `MM:SS`, `HH:MM:SS:FF`, plain seconds, or `1234f`.
 * Returns `null` for anything else — including the empty string.
 */
export function parseTimecode(input: string | number, options: ParseOptions = {}): ParsedTime {
  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 0 ? input : null;
  }
  if (typeof input !== 'string') return null;

  // Strip whitespace and any stray BOM / zero-width characters Sheets likes to leave behind.
  const raw = input.replace(/[​-‍﻿]/g, '').trim();
  if (!raw) return null;

  const fps = options.fps && options.fps > 0 ? options.fps : 25;

  const smpte = SMPTE.exec(raw);
  if (smpte) {
    const [, h, m, s, f] = smpte;
    return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(f) / fps;
  }

  const hms = HMS.exec(raw);
  if (hms) {
    const [, h, m, s, frac] = hms;
    return Number(h) * 3600 + Number(m) * 60 + Number(s) + fractionToSeconds(frac);
  }

  const ms = MS.exec(raw);
  if (ms) {
    const [, m, s, frac] = ms;
    return Number(m) * 60 + Number(s) + fractionToSeconds(frac);
  }

  const frames = FRAMES.exec(raw);
  if (frames) return Number(frames[1]) / fps;

  const plain = PLAIN_SECONDS.exec(raw);
  if (plain) return Number(plain[1].replace(',', '.'));

  return null;
}

/** `".5"` → 0.5, `".25"` → 0.25, `"250"` (3 digits) → 0.25. */
function fractionToSeconds(fraction: string | undefined): number {
  if (!fraction) return 0;
  return Number(`0.${fraction}`);
}

/** `5415.5` → `"1:30:15.50"`. Always includes hours so cut points line up in a column. */
export function formatTimecode(seconds: number, decimals = 0): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const pad = (n: number) => String(n).padStart(2, '0');

  // LÀM TRÒN MỘT LẦN trên thang đã nhân, rồi mới tách giờ/phút/giây — bản cũ floor giây TRƯỚC và
  // round phần lẻ SAU, nên 12.999 với decimals=2 ra «0:00:12.100»: phần lẻ tràn lên 100 mà giây
  // không được cộng 1. Ô sửa in/out prefill chuỗi đó rồi commit là điểm cắt dịch gần một giây.
  const scale = 10 ** Math.max(0, decimals);
  const scaled = Math.round(total * scale);
  const whole = Math.floor(scaled / scale);
  const frac = scaled - whole * scale;

  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;

  const base = `${h}:${pad(m)}:${pad(s)}`;
  if (decimals <= 0) return base;
  return `${base}.${String(frac).padStart(decimals, '0')}`;
}

/** `95` → `"1m 35s"`. For durations shown to the user, not for cut points. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return s > 0 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

/**
 * FFmpeg wants a plain number of seconds with millisecond precision. Passing a `H:MM:SS` string
 * works too, but a bare float removes any ambiguity about how ffmpeg interprets the separator.
 */
export function toFFmpegTime(seconds: number): string {
  return (Math.max(0, seconds)).toFixed(3);
}
