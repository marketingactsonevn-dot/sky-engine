/**
 * IPC GIẢ cho lượt NGHE (`ngheRaChuChiTiet`) — HM-AI-03, 24/09. Dùng chung cho gate `check:cut:phude:vad`.
 *
 * Mỗi lệnh Rust mà lượt nghe gọi được thay bằng một hàm trả KẾT QUẢ ĐÃ CHỤP (stderr/SRT/JSON của whisper-cli
 * thật) — hoặc, với `chayThat`, gọi THẲNG ffmpeg + whisper-cli sidecar của app bằng đúng argv TS dựng (như Rust
 * `run_cut`/`nghe_ra_chu` làm). Ghi lại TỪNG lệnh + đối số (tên file có `Date.now()` được chuẩn hoá) để so
 * đường gọi trước/sau một lần sửa.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

export interface CanhNghe {
  /** SRT whisper ghi khi lượt nghe CÓ `--vad` / KHÔNG `--vad`. */
  srtVad: string;
  srtKhongVad: string;
  /** JSON `-ojf` (tuỳ chọn — vắng ⇒ `read_text_file` ném như khi file không có). */
  jsonVad?: string;
  jsonKhongVad?: string;
  /** stderr của một lượt có `--vad` (các dòng `vad_segment_info`…). */
  stderrVad: string;
  /** Lượt có `--vad` HỎNG (whisper-cli không nhận model) ⇒ ném. */
  vadHong?: boolean;
  /** stdout volumedetect. */
  nangLuong?: string;
}

export interface GoiNghe {
  cmd: string;
  args: Record<string, unknown>;
}

const chuanTen = (x: unknown): unknown =>
  typeof x === 'string'
    ? x.replace(/nghe-\d+/g, 'nghe-N')
    : Array.isArray(x)
      ? x.map(chuanTen)
      : x && typeof x === 'object'
        ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, chuanTen(v)]))
        : x;

/** Cài `__TAURI_INTERNALS__` giả vào `win`. Trả sổ lệnh (đã chuẩn hoá tên file tạm). */
export function caiIpcNgheGia(win: any, canh: () => CanhNghe): GoiNghe[] {
  const so: GoiNghe[] = [];
  let luotCuoiCoVad = false;
  win.__TAURI_INTERNALS__ = {
    transformCallback: () => 0,
    invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
      so.push({ cmd, args: chuanTen(args) as Record<string, unknown> });
      const c = canh();
      switch (cmd) {
        case 'stage_merge_dir':
          return '/san';
        case 'run_cut':
          return 0;
        case 'do_am_luong':
          return c.nangLuong ?? '[Parsed_volumedetect_0 @ 0x1] mean_volume: -19.2 dB\n[Parsed_volumedetect_0 @ 0x1] max_volume: -0.6 dB\n';
        case 'plugin:path|resolve_directory':
          return `/res/${String(args.path)}`;
        case 'nghe_ra_chu': {
          const a = args.args as string[];
          luotCuoiCoVad = a.includes('--vad');
          if (luotCuoiCoVad && c.vadHong) throw new Error('whisper-cli: failed to initialize VAD context (giả)');
          return luotCuoiCoVad ? c.stderrVad : 'whisper_print_timings:    total time =   100.00 ms\n';
        }
        case 'read_text_file': {
          const p = String(args.path);
          if (p.endsWith('.srt')) return luotCuoiCoVad ? c.srtVad : c.srtKhongVad;
          const j = luotCuoiCoVad ? c.jsonVad : c.jsonKhongVad;
          if (p.endsWith('.json') && j !== undefined) return j;
          throw new Error(`không có file ${p}`);
        }
        default:
          return null;
      }
    },
  };
  return so;
}

/**
 * IPC CHẠY THẬT: `run_cut` → ffmpeg sidecar, `do_am_luong` → ffmpeg (trả stderr), `nghe_ra_chu` → whisper-cli
 * sidecar (trả stderr — Rust nối các dòng `vad_segment_info` lên trước đuôi; ở đây trả nguyên stderr, đã chứa
 * chúng), `read_text_file` → đọc đĩa. `sanTam` thay cho `stage_merge_dir`. Sổ lệnh như bản giả.
 */
export function caiIpcNgheThat(win: any, bin: { ffmpeg: string; whisper: string }, sanTam: string): GoiNghe[] {
  const so: GoiNghe[] = [];
  win.__TAURI_INTERNALS__ = {
    transformCallback: () => 0,
    invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
      so.push({ cmd, args: chuanTen(args) as Record<string, unknown> });
      switch (cmd) {
        case 'stage_merge_dir':
          return sanTam;
        case 'run_cut': {
          const r = spawnSync(bin.ffmpeg, args.args as string[], { encoding: 'utf8' });
          if (r.status !== 0) throw new Error(`ffmpeg thoát ${r.status}`);
          return 0;
        }
        case 'do_am_luong':
          return spawnSync(bin.ffmpeg, args.args as string[], { encoding: 'utf8' }).stderr;
        case 'nghe_ra_chu': {
          const r = spawnSync(bin.whisper, args.args as string[], { encoding: 'utf8', maxBuffer: 64 << 20 });
          if (r.status !== 0) throw new Error(`whisper-cli thoát ${r.status}: ${r.stderr.slice(-300)}`);
          return r.stderr;
        }
        case 'read_text_file': {
          const p = String(args.path);
          if (!existsSync(p)) throw new Error(`không có file ${p}`);
          return readFileSync(p, 'utf8');
        }
        default:
          return null;
      }
    },
  };
  return so;
}
