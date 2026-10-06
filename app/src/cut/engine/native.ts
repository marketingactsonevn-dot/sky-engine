/**
 * Desktop engine — talks to the Rust side, which spawns a real FFmpeg.
 *
 * Every Tauri import is dynamic. The same bundle is served as the plain web build, and a static
 * `import '@tauri-apps/api'` there would fail at load time and take the whole app down before the
 * user ever sees the notice explaining that the browser build cannot cut a file this size.
 */

import { doDaiRaCuaManh } from '../core/giuKhung';
import {
  buildCutArgs,
  docSoDoAmLuong,
  buildDoRungArgs,
  buildNgheThuArgs,
  buildXemThuMauArgs,
  parseKeyframeOutput,
  parseProbeOutput,
  reencodesInSoftware,
} from './ffmpegArgs';
/* Dọn sân `.cube`. Ô mẫu màu và lượt render dùng CHUNG hàm này, nên chúng dùng chung cả
   cái sổ nhớ-theo-phiên của nó: bấm qua lại giữa mấy màu không chép lại cùng một file. */
import { donSanLut } from '../services/lutStage';
/* Trích tiếng: cùng nếp — argv và luật codec ở services, chạy ở đây. */
import { buildTachTiengArgs, coTheSaoChep, tenFileTieng } from '../services/tachTiengService';
import { buildDoGiongArgs, buildLamSachArgs, docDoToGiong, tenFileGiongSach } from './lamSachGiong';
/* Bộ nghe: argv dựng bên services như mọi argv khác — xem khối ARGV ở cuối phuDeService. */
import {
  buildDoNangLuongArgs,
  buildNgheArgs,
  buildTachWavArgs,
  buildVadRiengArgs,
  docNangLuong,
  docSrt,
  docTinCayJson,
  imLangHoanToan,
  locAoGiac,
  THONG_BAO_BO_AO_GIAC,
  THONG_BAO_KHONG_LOI_NOI,
} from '../services/phuDeService';
import type { CuePhuDe, KetQuaNghe, NangLuongTieng, TenRieng, TrangThaiBoNghe, TuPhuDe } from '../services/phuDeService';
/* HM-FC-18: mốc từng từ — đọc `t_dtw` của `.json` + bảng đổi giờ VAD trong stderr (hàm thuần, core). */
import { docBangVad, docMocTuJson } from '../core/phuDeTheoTu';
import { docVungLoi, locTheoVungLoi, vungLoiNguonTuLuotNghe } from '../core/vungLoi';
import { argvNoiNhom, argvTronNhacDaCan, duToanNhomGop, tongGiayChuyenCanh } from './nhomGop';
/* Tờ duyệt + ảnh bìa (HM-FC-25): argv + luật chọn bìa ở file thuần, ở đây chỉ nối vào lô. */
import { lamToDuyetAnhBia } from './toDuyet';
/* Ô xem mẫu chuyển cảnh (HM-FC-13): argv thuần ở file riêng, ở đây chỉ chạy + cache. */
import { buildKhungThamChieuArgs, buildOMauChuyenCanhArgs } from './oMauChuyenCanh';
import type { CutRequest, HwEncoder } from './ffmpegArgs';
import type {
  ChinhMau,
  CutOutcome,
  CutTask,
  Engine,
  EngineCapabilities,
  KieuChuyenCanh,
  MediaKind,
  MediaRef,
  RunOptions,
  SourceAudioFx,
  SourceRef,
} from './types';
import type { ProbeResult, RenderSettings } from '../core/types';
import type { UngVienTho } from '../core/noiLaiNguon';
import type { RanhCanhTho } from '../core/ranhCanh';

/** True when running inside the Tauri shell rather than a browser tab. */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type ListenFn = (event: string, handler: (e: { payload: unknown }) => void) => Promise<() => void>;
type ConvertFn = (path: string, protocol?: string) => string;

let invokeRef: InvokeFn | null = null;
let listenRef: ListenFn | null = null;
let convertRef: ConvertFn | null = null;

async function tauri(): Promise<{ invoke: InvokeFn; listen: ListenFn; convert: ConvertFn }> {
  if (!invokeRef || !listenRef || !convertRef) {
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const event = await import(/* @vite-ignore */ '@tauri-apps/api/event');
    invokeRef = core.invoke as InvokeFn;
    listenRef = event.listen as unknown as ListenFn;
    convertRef = core.convertFileSrc as ConvertFn;
  }
  return { invoke: invokeRef, listen: listenRef, convert: convertRef };
}

interface NativeProgressPayload {
  taskId: string;
  outMicroseconds?: number;
  speed?: string;
}

/**
 * The host's hardware encoders, asked for once and remembered.
 *
 * Cached because the answer cannot change while the app is open and the question costs a
 * subprocess. A rejected query caches an empty list rather than retrying on every batch: a machine
 * whose FFmpeg cannot be asked is a machine that will re-encode in software, and asking again per
 * clip would add a spawn to each one to be told the same thing.
 */
let hwEncoderList: Promise<string[]> | null = null;

function hostHwEncoders(): Promise<string[]> {
  hwEncoderList ??= tauri()
    .then(({ invoke }) => invoke<string[]>('hw_encoders'))
    .catch(() => []);
  return hwEncoderList;
}

/**
 * The hardware encoder to use for this batch, or null for libx264/libx265.
 *
 * **This is the single biggest speed decision the desktop app makes.** On a 60 s sample of the
 * studio's master, libx264 ran at 0.73x realtime (633% CPU) against h264_videotoolbox at 1.83x —
 * over a real 31-clip batch, 50m42s against 20m15s.
 *
 * ProRes is excluded because it is not an H.264/HEVC family at all: `encodeArgs` picks `prores_ks`
 * first and would ignore anything passed here, so asking would be misleading.
 */
export async function resolveHwEncoder(
  encoder: RenderSettings['encoder'],
): Promise<HwEncoder | null> {
  return (await hwEncoderCandidates(encoder))[0] ?? null;
}

/**
 * Binary này có encoder PHẦN MỀM cho họ đang cần không — `hw_encoders` báo cả libx264/libx265
 * (khi có). Sidecar LGPL tới 31/08 KHÔNG có chúng, bản GPL v3 đóng gói từ 31/08 thì CÓ (`app/src-tauri/binaries/README.md`) —
 * nên HỎI binary, đừng đoán theo bản: đường lùi «hết chip thì libx264» trên một bản thiếu
 * chúng là một cú retry chắc chắn chết bằng «Unknown encoder 'libx264'» — tệ hơn cả không lùi,
 * vì nó đốt thêm một lượt encode CHỈ để in ra một câu không ai hiểu.
 */
export async function softwareEncoderAvailable(hevc: boolean): Promise<boolean> {
  const available = await hostHwEncoders();
  return available.includes(hevc ? 'libx265' : 'libx264');
}

/**
 * Every hardware encoder this host might manage, best first — not just the winner.
 *
 * The batch needs the whole ordered list rather than the top of it, because being *listed* by
 * `ffmpeg -encoders` and being *usable* are different claims on Windows. See
 * `HW_ENCODER_FAILURE_PATTERNS`: an Intel-only laptop reports NVENC as available, and a run that
 * only ever knew the first name would drop straight to libx264 and spend an extra half hour on a
 * batch that Quick Sync would have taken in its stride.
 *
 * The order is a preference, and the important pair is NVIDIA ahead of Intel: a discrete NVENC
 * engine comfortably outruns integrated Quick Sync, and a desktop with both is a desktop that
 * should be using the card. VideoToolbox leads because on the machine where it exists it is the
 * only right answer, and on Windows it is never listed, so it costs nothing to leave it first.
 */
export async function hwEncoderCandidates(
  encoder: RenderSettings['encoder'],
): Promise<HwEncoder[]> {
  if (encoder === 'prores') return [];
  const available = await hostHwEncoders();
  if (available.length === 0) return [];

  // HEVC only when the operator asked for HEVC; everything else is H.264, which is what `auto`
  // and `h264` both mean to `encodeArgs`.
  // Both rows are the same four chips in the same order: an HEVC row that stopped after NVIDIA would
  // leave an Intel or AMD Windows machine with no hardware encoder at all, falling silently to
  // `libx265 -preset medium`, the slowest path this app has.
  const wanted: HwEncoder[] =
    encoder === 'hevc'
      ? ['hevc_videotoolbox', 'hevc_nvenc', 'hevc_qsv', 'hevc_amf']
      : ['h264_videotoolbox', 'h264_nvenc', 'h264_qsv', 'h264_amf'];

  return wanted.filter((name) => available.includes(name));
}

/**
 * FFmpeg messages that mean **the chip is not usable on this machine**, not "this clip is bad".
 *
 * This list exists because `ffmpeg -encoders` answers the wrong question. It lists what the binary
 * was COMPILED with, not what the machine can OPEN. On a Mac the two are the same thing —
 * VideoToolbox is compiled in and the chip is always there. On Windows they routinely differ: the
 * standard public FFmpeg builds ship NVENC, Quick Sync and AMF compiled in on every copy, so a
 * laptop with nothing but an Intel iGPU still reports `h264_nvenc` as available, `resolveHwEncoder`
 * picks it because NVIDIA outranks Intel, and the encoder then fails to open at run time. Add the
 * ordinary Windows cases on top — a driver older than the build, a GPU disabled to save battery, a
 * Remote Desktop session with no display device for Quick Sync to bind to, an AMD runtime DLL that
 * comes with the Adrenalin driver rather than with FFmpeg — and the machine that cannot really
 * encode in hardware is the common one, not the exception.
 *
 * Without a fallback that costs all 31 clips, each spawning FFmpeg to be told the same thing.
 *
 * Matched as anchored patterns rather than loose substrings on purpose: FFmpeg quotes the input and
 * output paths in its errors, and a studio folder such as `D:\CAMF\` contains "amf".
 */
const HW_ENCODER_FAILURE_PATTERNS: RegExp[] = [
  // FFmpeg tags an encoder's own diagnostics with the encoder's name —
  // "[h264_nvenc @ 0x…] No capable devices found" — so one pattern covers every cause and every
  // wording, across builds and locales, without this file having to know the driver's vocabulary.
  /\b(?:h264|hevc)_(?:nvenc|qsv|amf|videotoolbox)\b/i,
  // What FFmpeg itself prints when an encoder refuses to open, or is not in this build at all.
  /error initializing output stream/i,
  /error while opening encoder/i,
  /unknown encoder/i,
  // Our own arguments rejected by an older build than they assume — `-preset p5` predates nothing
  // on a current build and does not exist on an old one. A software encode uses no such option, so
  // this can only be the hardware branch talking.
  /unable to parse option value/i,
  /option .* not found/i,
  /error setting option/i,
];

function looksLikeHwEncoderFailure(message: string): boolean {
  return HW_ENCODER_FAILURE_PATTERNS.some((pattern) => pattern.test(message));
}

/**
 * A one-at-a-time gate for work that saturates the CPU.
 *
 * Software H.264 already uses every core — 633% CPU on a ten-core machine for a single encode — so a
 * second concurrent encode does not add throughput, it splits it and adds scheduling on top:
 * measured, 105 s of footage took 156.5 s at one lane, 212.4 s at four and 206.0 s at eight. Over
 * the studio's batch that is roughly 55 minutes becoming 75.
 *
 * A gate rather than `lanes = 1`, because a batch is not all one thing. A copy batch with three
 * captioned clips in it must keep all four lanes for the twenty-eight copies — those are bound by
 * the disk and genuinely do go faster in parallel (226 MB/s at one lane, 356 at four) — while the
 * three re-encodes queue behind each other. Clamping the whole batch would have paid 11 seconds on
 * the copies to save nothing.
 */
export function makeExclusiveGate(): <T>(run: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(run: () => Promise<T>): Promise<T> => {
    // The predecessor is only ever awaited for its timing, and it never rejects: the `finally`
    // below resolves the slot whatever the task did.
    const wait = tail;
    let release!: () => void;
    tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    return wait.then(run).finally(release);
  };
}

export class NativeEngine implements Engine {
  readonly capabilities: EngineCapabilities = {
    canCut: true,
    canProbe: true,
    canChooseOutputDir: true,
    maxSourceBytes: Number.POSITIVE_INFINITY,
    label: 'Local FFmpeg',
  };

  async pickSources(): Promise<SourceRef[]> {
    const { invoke } = await tauri();
    return (await invoke<SourceRef[] | null>('pick_sources')) ?? [];
  }

  async pickOutputDir(): Promise<string | null> {
    const { invoke } = await tauri();
    return invoke<string | null>('pick_output_dir');
  }

  /**
   * Native picker for an overlay image or a music file.
   *
   * The reason this exists rather than an `<input type="file">`: inside a Tauri webview that input
   * hands back a `Blob` and an object URL and **no filesystem path at all**, so FFmpeg could never
   * open the asset and burn-in was impossible however the export was written. The Rust dialog
   * returns a real path; `convertFileSrc` turns it into something the overlay lane can preview
   * through the asset protocol, which the webview will load and `file://` it will not.
   */
  async pickMedia(kind: MediaKind): Promise<MediaRef | null> {
    const { invoke, convert } = await tauri();
    const picked = await invoke<SourceRef | null>('pick_media', { kind });
    if (!picked) return null;

    return { ...picked, url: convert(picked.path) };
  }

  async probe(source: SourceRef): Promise<ProbeResult | null> {
    const { invoke } = await tauri();
    const json = await invoke<string>('probe_source', { path: source.path });
    return parseProbeOutput(json);
  }

  /**
   * Hộp chọn file dự án `.fastcut.json`. Qua Rust chứ không qua `<input type=file>`
   * vì cùng lý do với `pickMedia`: trong webview Tauri input ấy trả Blob không có đường dẫn, mà
   * đường dẫn là thứ toast «Project {name} opened» và lần lưu sau cần nhớ.
   */
  async pickProjectFile(): Promise<SourceRef | null> {
    const { invoke } = await tauri();
    return invoke<SourceRef | null>('pick_project_file');
  }

  /** Đọc file chữ qua Rust (`read_text_file`: UTF-8, trần 50 MB, lỗi là một câu đọc được). */
  async readTextFile(path: string): Promise<string> {
    const { invoke } = await tauri();
    return invoke<string>('read_text_file', { path });
  }

  /**
   * NGHE THỬ 10 giây tiếng của một clip. Trả URL phát được, hay `null` khi hỏng.
   *
   * DÙNG LẠI SÂN TẠM CỦA NHÓM GỘP (`stage_merge_dir`) và LỆNH `run_cut` CÓ SẴN — không lệnh Rust
   * mới nào. `run_cut` chỉ là «chạy ffmpeg với đúng argv này rồi báo cỡ file», và sân tạm đã có
   * người dọn (`clear_staged_merges`). Thêm một lệnh Rust nữa là thêm một mục vào hợp đồng IPC,
   * thêm một chỗ để `generate_handler!` quên đăng ký, và thêm một thư mục nữa không ai dọn.
   *
   * TÊN FILE MANG DẤU THỜI GIAN, không phải một tên cố định: webview CACHE theo URL, nên một tên
   * cố định nghĩa là bấm «nghe thử» lần thứ hai sau khi đổi nấc sẽ phát lại đúng mẩu CŨ — bẫy im
   * lặng nhất có thể có ở một nút mà cả giá trị của nó là nghe được cái khác biệt.
   */
  async ngheThuTieng(request: {
    inputPath: string;
    startSec: number;
    lengthSec: number;
    fx: SourceAudioFx | undefined;
  }): Promise<string | null> {
    const { invoke } = await tauri();
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const stageDir = await invoke<string>('stage_merge_dir');
    const outputPath = joinPath(stageDir, `nghe-thu-${Date.now()}.m4a`);
    await invoke<number>('run_cut', {
      taskId: `nghe-thu-${Date.now()}`,
      args: buildNgheThuArgs({
        inputPath: request.inputPath,
        outputPath,
        start: request.startSec,
        lengthSec: request.lengthSec,
        fx: request.fx,
      }),
    });
    return core.convertFileSrc(outputPath);
  }

  /**
   * Ô MẪU MÀU — một khung của clip, đã áp LUT (xem `BangChonMau`).
   *
   * CÙNG BỘ ĐỒ NGHỀ VỚI `ngheThuTieng` NGAY TRÊN, và cố ý: sân tạm của nhóm gộp
   * (`stage_merge_dir`, đã có người dọn) cộng lệnh `run_cut` có sẵn — không lệnh Rust mới nào
   * ngoài `stage_lut_cube`, không thư mục mới nào.
   *
   * TÊN FILE MANG DẤU THỜI GIAN, cùng lý do đã ghi ở `ngheThuTieng`: webview cache theo URL, nên
   * một tên cố định là kéo thanh cường độ rồi thấy ĐÚNG ô mẫu cũ — bẫy im lặng nhất có thể có ở
   * một ô mà cả giá trị của nó là thấy được cái khác biệt.
   *
   * `lutId` null ⇒ ô GỐC (vế so sánh). Không dọn sân, không mắt lọc — chỉ một khung đã thu nhỏ.
   */
  async xemThuMau(request: {
    inputPath: string;
    atSec: number;
    lutId: string | null;
    cuongDo: number;
    mau?: ChinhMau | null;
    mauNguon?: string | null;
  }): Promise<string | null> {
    const { invoke } = await tauri();
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const stageDir = await invoke<string>('stage_merge_dir');
    const dau = Date.now();
    const outputPath = joinPath(stageDir, `o-mau-${dau}.png`);

    const lut =
      request.lutId ?
        {
          id: request.lutId,
          cuongDo: request.cuongDo,
          cubePath: await donSanLut(request.lutId),
        }
      : null;

    await invoke<number>('run_cut', {
      taskId: `o-mau-${dau}`,
      args: buildXemThuMauArgs({
        inputPath: request.inputPath,
        outputPath,
        atSec: request.atSec,
        lut,
        /* Chín núm đi thẳng — không có sân tạm nào để dọn, khác `lut` ngay trên. */
        mau: request.mau ?? null,
        /* Màu nguồn (HM-FC-15/36): ô mẫu đọc nguồn HDR/ghi đè dải đúng như lượt render sẽ đọc. */
        mauNguon: request.mauNguon ?? null,
      }),
    });
    return core.convertFileSrc(outputPath);
  }

  /**
   * HAI TẦNG CACHE của ô mẫu chuyển cảnh (HM-FC-13) — giữ PROMISE, không giữ kết quả, để hai lời
   * gọi trùng khoá (StrictMode, hai lần chọn liền tay) chạy MỘT lượt ffmpeg. File nằm trong sân
   * merge, thứ `run` quét sạch cuối mỗi lô có mảnh gộp ⇒ cùng chỗ ấy xoá hai sổ này (một URL
   * trỏ vào file đã bị quét là ô mẫu đen mà không ai báo lỗi). Lượt hỏng bị rút khỏi sổ để lần sau
   * thử lại.
   */
  private readonly khungOMau = new Map<string, Promise<{ a: string; b: string }>>();
  private readonly videoOMau = new Map<string, Promise<string>>();

  /** Ô xem mẫu chuyển cảnh — xem `Engine.xemThuChuyenCanh` và `engine/oMauChuyenCanh.ts`. */
  async xemThuChuyenCanh(request: {
    a: { path: string; atSec: number };
    b: { path: string; atSec: number };
    kieu: KieuChuyenCanh;
    giay: number;
    rong: number;
    cao: number;
  }): Promise<string | null> {
    const { invoke } = await tauri();
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const khoaKhung = [request.a.path, request.a.atSec.toFixed(3), request.b.path, request.b.atSec.toFixed(3), request.rong, request.cao].join('|');
    let khung = this.khungOMau.get(khoaKhung);
    if (!khung) {
      khung = (async () => {
        const stageDir = await invoke<string>('stage_merge_dir');
        const dau = `${Date.now()}-${this.khungOMau.size}`;
        const raA = joinPath(stageDir, `cc-khung-${dau}-a.png`);
        const raB = joinPath(stageDir, `cc-khung-${dau}-b.png`);
        await invoke<number>('run_cut', {
          taskId: `cc-khung-${dau}`,
          args: buildKhungThamChieuArgs({ a: request.a, b: request.b, rong: request.rong, cao: request.cao, raA, raB }),
        });
        return { a: raA, b: raB };
      })();
      this.khungOMau.set(khoaKhung, khung);
      khung.catch(() => this.khungOMau.delete(khoaKhung));
    }
    const khoaVideo = `${khoaKhung}|${request.kieu}|${request.giay.toFixed(3)}`;
    let video = this.videoOMau.get(khoaVideo);
    if (!video) {
      const khungDaCo = khung;
      video = (async () => {
        const { a, b } = await khungDaCo;
        const stageDir = await invoke<string>('stage_merge_dir');
        /* Tên mang dấu thời gian — cùng lẽ `xemThuMau`: webview cache theo URL. */
        const dau = `${Date.now()}-${this.videoOMau.size}`;
        const ra = joinPath(stageDir, `cc-mau-${dau}.mp4`);
        await invoke<number>('run_cut', {
          taskId: `cc-mau-${dau}`,
          args: buildOMauChuyenCanhArgs({ khungA: a, khungB: b, kieu: request.kieu, giay: request.giay, rong: request.rong, cao: request.cao, outputPath: ra }),
        });
        return core.convertFileSrc(ra);
      })();
      this.videoOMau.set(khoaVideo, video);
      video.catch(() => this.videoOMau.delete(khoaVideo));
    }
    return video;
  }

  async keyframesNear(source: SourceRef, atSeconds: number, windowSec: number): Promise<number[]> {
    const { invoke } = await tauri();
    // Look backwards as well as forwards: the keyframe that matters is the one BEFORE the cut.
    const from = Math.max(0, atSeconds - windowSec);
    const text = await invoke<string>('keyframes_near', {
      path: source.path,
      start: from,
      window: windowSec * 2,
    });
    return parseKeyframeOutput(text);
  }


  async run(options: RunOptions): Promise<CutOutcome[]> {
    const { invoke, listen } = await tauri();
    const { source, tasks, settings, probe, onProgress, onTaskDone, signal } = options;

    const durationById = new Map(
      tasks.map((t) => [
        t.id,
        Math.max(
          0.001,
          t.pieces?.length
            ? // Σ mảnh − Σ giây chồng của chuyển cảnh: thanh tiến độ đo theo file ra thật.
              t.pieces.reduce((sum, piece) => sum + doDaiRaCuaManh(piece), 0) - tongGiayChuyenCanh(t.pieces)
            : doDaiRaCuaManh(t), // + giữ khung (HM-FC-07) — cùng một phép với file ra
        ),
      ]),
    );
    /**
     * Giây đã cắt XONG của các mảnh trước, theo task gộp — cộng vào outSeconds của listener để
     * thanh tiến độ không tụt về 0 mỗi lần sang mảnh mới. Pha concat báo lại trọn thời lượng
     * nên offset + concat vượt tổng — Math.min(99, …) ở dưới đã chặn trần sẵn.
     */
    const mergeDoneSeconds = new Map<string, number>();

    /**
     * CHẶNG ĐANG CHẠY của một task, khi nó không phải là «đang cắt»: `canTieng` (lượt ĐO của chuẩn
     * âm lượng) hay `doRung` (lượt ĐO của chống rung). Lượt đo âm lượng đọc HẾT reel mà không ghi một
     * byte nào, nên thanh tiến độ chạy lại từ đầu; lượt đo rung làm clip trông như cắt chậm gấp mấy
     * lần. Nhãn chặng là câu trả lời, và nó phải đi kèm CHÍNH sự kiện tiến độ chứ không phải một state
     * riêng chạy song song — hai nguồn thật là hai nguồn lệch pha.
     */
    const changTheoTask = new Map<string, 'canTieng' | 'doRung' | 'toDuyet'>();

    /*
     * ══════════════════════════════════════════════════════════════════════════════════════
     * CHỐNG RUNG HAI LƯỢT — hai sổ, và mỗi sổ chữa một bệnh riêng
     * ══════════════════════════════════════════════════════════════════════════════════════
     * `daDoRung` — những `.trf` đã đo XONG trong lô này. Không có nó thì đường hạ bậc encoder
     * (`afterFailure`) sẽ đo LẠI trọn clip mỗi lần thử một chip khác: ba lần thử là ba lượt đọc
     * toàn clip để ra đúng cùng một file. Khoá theo ĐƯỜNG `.trf` chứ không theo taskId, vì mảnh
     * của một nhóm gộp có đường riêng nhưng dùng CHUNG taskId.
     *
     * `dangDoRung` — task nào đang ở LƯỢT ĐO ngay lúc này, để chia thanh tiến độ: lượt ĐO tốn ≈ 55 %
     * công việc (0,90 s đo so với 0,70 s cắt trên cùng clip, xem `THAM_SO_CHONG_RUNG`), nên lượt đo
     * chạy thanh từ 0 → 55 và lượt cắt từ 55 → 100 — thanh KHÔNG tụt về 0 giữa chừng, thứ trông y
     * như app treo rồi chạy lại. Nhãn chặng `doRung` (xem `changTheoTask`) nói ra lượt nào đang chạy.
     */
    const daDoRung = new Set<string>();
    const dangDoRung = new Set<string>();
    /** Task đã ĐO XONG (khoá theo taskId) — nửa còn lại của phép chia thang tiến độ. */
    const daDoXongTask = new Set<string>();

    // Asked once per batch, and before the progress listener is registered so a failure here cannot
    // leak it. Every clip in a run is therefore encoded the same way — until one of them proves it
    // cannot be, which is what the two mutable variables below are for.
    //
    // `ffmpeg -encoders` reports what the binary was built with, not what this machine can open,
    // and on Windows those are frequently different answers. See `HW_ENCODER_FAILURE_PATTERNS`: the
    // first clip that fails on a chip moves the batch to the next one, and to libx264/libx265 when
    // the list is spent. `cutRequest` reads `hwEncoder` at build time, so every task still in the
    // queue picks the change up without being told.
    const hwCandidates = await hwEncoderCandidates(settings.encoder);
    let hwIndex = 0;
    let hwEncoder: HwEncoder | null = hwCandidates[0] ?? null;

    const unlisten = await listen('cut-progress', (event) => {
      const payload = event.payload as NativeProgressPayload;
      if (!payload?.taskId) return;

      const total = durationById.get(payload.taskId) ?? 1;
      const outSeconds =
        (payload.outMicroseconds ?? 0) / 1_000_000 + (mergeDoneSeconds.get(payload.taskId) ?? 0);

      /* Xem `dangDoRung` ở trên: lượt ĐO chiếm 0…55 của thang, lượt CẮT chiếm 55…100. Task
         không chống rung đi đường cũ, byte-for-byte cùng con số như khi không có chống rung. */
      const tho = (outSeconds / total) * 100;
      const percent = dangDoRung.has(payload.taskId)
        ? Math.round(tho * 0.55)
        : daDoXongTask.has(payload.taskId)
          ? 55 + Math.round(tho * 0.45)
          : Math.round(tho);

      onProgress?.({
        taskId: payload.taskId,
        percent: Math.min(99, percent),
        outSeconds,
        speed: payload.speed,
        // Nhãn chặng đi KÈM sự kiện tiến độ — xem `changTheoTask`.
        chang: changTheoTask.get(payload.taskId),
      });
    });

    const outcomes: CutOutcome[] = [];

    /**
     * LƯỢT ĐO — lượt ffmpeg thứ nhất của một clip bật chống rung. Không có gì để làm nếu clip
     * không bật, và đó là ca thường: hàm trả về ngay.
     *
     * ĐI QUA `run_cut` VỚI CÙNG `task.id`, đúng như ba lệnh của nhóm gộp đã làm. Đó không phải
     * tiện tay: nhờ vậy nút STOP của hàng ấy giết được lượt đo (sổ Running của Rust khoá theo
     * taskId), thanh tiến độ vẫn chạy, và bia mộ vẫn ghi đúng một lần cho một clip. Một lệnh
     * Rust riêng cho lượt đo là một tiến trình ffmpeg mà nút STOP không với tới — và lượt đo là
     * lượt DÀI NHẤT của clip, tức đúng cái người ta muốn dừng nhất.
     *
     * ĐO MỘT LẦN CHO MỖI `.trf`: đường hạ bậc encoder (`afterFailure`) gọi lại hàm này, và đo
     * lại trọn clip để ghi ra đúng cùng một file là đốt thời gian dài nhất của clip lần thứ hai.
     * Khoá theo ĐƯỜNG chứ không theo taskId — mảnh của một nhóm gộp dùng chung taskId.
     *
     * KHÔNG BẮT LỖI Ở ĐÂY. Lượt đo hỏng là clip chưa có `.trf`, và cắt tiếp là nạp một file
     * không tồn tại — ffmpeg bỏ cả clip với một câu khó hiểu hơn nhiều. Ném lên để worker bắt,
     * để `afterFailure` phân loại, và để hàng của clip ấy hiện đúng câu lỗi thật.
     */
    const doRungTruoc = async (task: CutTask, request: CutRequest): Promise<void> => {
      const args = buildDoRungArgs(request);
      if (!args) return;
      const trf = request.addIns?.chongRung?.trfPath;
      if (trf && daDoRung.has(trf)) return;

      if (signal?.aborted) throw new Error('Cancelled');
      dangDoRung.add(task.id);
      // Nhãn chặng «đang đo rung» đi kèm sự kiện tiến độ — không có nó, hàng của clip
      // trông như đang cắt chậm gấp 4,6 lần mà không ai giải thích.
      changTheoTask.set(task.id, 'doRung');
      try {
        await invoke<number>('run_cut', { taskId: task.id, args });
      } finally {
        dangDoRung.delete(task.id);
        changTheoTask.delete(task.id);
      }
      daDoXongTask.add(task.id);
      if (trf) daDoRung.add(trf);
    };

    const cutRequest = (task: CutTask) => ({
      // Task nào mang nguồn riêng thì cắt từ nguồn ấy, với probe của CHÍNH nó;
      // RunOptions.source/probe chỉ còn là fallback của nguồn chính — caller cũ nguyên vẹn.
      inputPath: task.inputPath ?? source.path,
      outputPath: joinPath(settings.outputDir, task.outputName),
      start: task.start,
      end: task.end,
      mode: task.mode,
      settings,
      probe: task.probe !== undefined ? task.probe : probe,
      addIns: task.addIns,
      hwEncoder,
    });

    try {
      // Measured on the studio's own master, 21 clips / 6.53 GB, stream copy, best of five runs:
      // 1 lane 29.57s · 2 lanes 20.07s · 3 lanes 18.70s · 4 lanes 18.78s · 8 lanes 17.59s. A copy
      // never decodes a frame, so this is the disk talking, and it climbs steeply to three or four
      // lanes (226 → 356 MB/s) before flattening.
      //
      // Concurrency is still not the lever, and it is worth being plain about which is: every lane
      // count above cuts this batch in under thirty seconds, while choosing FRAME EXACT over FAST
      // COPY costs about fifty minutes.
      const lanes = Math.max(1, Math.min(settings.concurrency, tasks.length));
      const queue = [...tasks];

      // Software re-encodes take this one at a time; copies and hardware encodes do not touch it.
      const exclusive = makeExclusiveGate();

      /**
       * GIAO một kết quả — MỘT cửa cho cả ba chỗ worker báo xong (task gộp, task thường, đường hạ bậc).
       *
       * Tờ duyệt + ảnh bìa (HM-FC-25) chạy Ở ĐÂY, TRƯỚC `onTaskDone`: hàng của clip còn «đang chạy»
       * với nhãn chặng `toDuyet`, nút STOP còn với tới (cùng `task.id`), và khi hàng xanh thì hai file
       * phụ đã nằm cạnh clip. Công tắc tắt (mặc định), clip hỏng, hay đã bấm STOP ⇒ đi thẳng như cũ —
       * không một lệnh IPC nào thêm. `lamToDuyetAnhBia` không bao giờ ném: clip đã đúng trên đĩa thì
       * một tờ duyệt hỏng không được biến nó thành hàng đỏ. Lượt lưới (giải mã trọn file ra) xếp
       * hàng sau cổng `exclusive` — bốn lượt giải mã 4K song song là ~5 GB RAM (đo 24/09: 1,3 GB mỗi lượt).
       */
      const giao = async (task: CutTask, outcome: CutOutcome): Promise<void> => {
        let cuoi = outcome;
        if (outcome.ok && outcome.outputPath && settings.toDuyetAnhBia === true && !signal?.aborted) {
          changTheoTask.set(task.id, 'toDuyet');
          try {
            const toDuyet = await lamToDuyetAnhBia(invoke, {
              taskId: task.id,
              outputPath: outcome.outputPath,
              ghiDe: settings.overwrite,
              hangDoi: exclusive,
              signal,
            });
            cuoi = { ...outcome, toDuyet };
          } finally {
            changTheoTask.delete(task.id);
          }
        }
        outcomes.push(cuoi);
        onTaskDone?.(cuoi);
      };

      /**
       * Task GỘP — ba thì: cắt từng mảnh vào sân tạm của Rust, nối bằng concat demuxer, và (khi nhóm
       * có nhạc) trộn MỘT dải nhạc liền mạch lên file đã nối. Mọi lệnh đều đi qua `run_cut` với CÙNG
       * task.id, nên progress, cancel và sổ Running giữ nguyên hợp đồng; bấm STOP giữa mảnh nào là mảnh
       * đó chết và cả task gộp fail «Cancelled» (khe giữa hai mảnh có một cửa sổ race vài ms — cancel
       * rơi đúng khe đó thì mảnh kế nuốt bia mộ, nhưng vòng kiểm `signal?.aborted` trước từng mảnh đỡ
       * cho đường STOP cả batch).
       *
       * «CHẠY GÌ» KHÔNG Ở ĐÂY: luật đồng nhất codec, sân tạm luôn `-y`, cách đặt tên mảnh/file nối và
       * cả ba bộ argv nằm ở `engine/nhomGop.ts` — hàm THUẦN, không `invoke`, nên `engine/script.ts`
       * dùng lại ĐÚNG bộ ấy để sinh .sh/.bat. Hàm dưới đây chỉ có phần KHÔNG thuần: xin sân tạm, chạy,
       * đếm tiến độ, canh cờ dừng.
       */
      const runMergedTask = async (
        task: CutTask,
      ): Promise<{ outputPath: string; sizeBytes: number; ghiChu?: string }> => {
        /* Hỏi TRƯỚC khi xin sân tạm: `duToanNhomGop` cũng ném câu này, nhưng lúc ấy thư mục đã
           được tạo ra cho một task không bao giờ dùng tới nó. */
        if (!task.pieces?.length) throw new Error('A merged task arrived with no pieces.');
        /*
         * CHỐT ENCODER MỘT LẦN CHO TRỌN NHÓM — đọc trước await đầu tiên, cùng tick
         * với chỗ worker chụp `attempted`. `hwEncoder` là biến let của CẢ BATCH và afterFailure
         * của lane KHÁC có quyền hạ bậc nó giữa chừng; đọc lại nó cho từng mảnh là một nhóm
         * mustPrecise ra nửa videotoolbox nửa libx264 trong CÙNG danh sách concat copy — tham số
         * codec khác nhau ở mối nối, đúng thứ luật đồng nhất cấm. Nhóm này mà chết vì chính
         * encoder ấy thì afterFailure cắt lại TRỌN chuỗi, và lần gọi lại chốt giá trị MỚI.
         */
        const groupEncoder = hwEncoder;
        const stageDir = await invoke<string>('stage_merge_dir');
        const outputPath = joinPath(settings.outputDir, task.outputName);
        const keHoach = duToanNhomGop({
          task,
          sourcePath: source.path,
          probe,
          settings,
          stageDir,
          outputPath,
          hwEncoder: groupEncoder,
        });

        let doneSec = 0;
        mergeDoneSeconds.set(task.id, 0);

        for (const manh of keHoach.manh) {
          if (signal?.aborted) throw new Error('Cancelled');
          const runPiece = () => {
            // Cùng chốt với runCut của task thường — xem chú thích tại đó.
            if (signal?.aborted) throw new Error('Cancelled');
            return invoke<number>('run_cut', { taskId: task.id, args: manh.args });
          };
          if (manh.encodePhanMem) {
            await exclusive(runPiece);
          } else {
            await runPiece();
          }
          doneSec += manh.doDaiGiay;
          mergeDoneSeconds.set(task.id, doneSec);
        }

        /* ── PHA 1b · MỐI NỐI CHUYỂN CẢNH — TUẦN TỰ, sau khi MỌI mảnh đã cắt ──────────
           Mối nối thứ hai của một chuỗi đọc file ra của mối nối thứ nhất, nên không được chạy
           song song và không được chen vào giữa các mảnh. Luôn là một lượt nén lại ⇒ qua cổng
           `exclusive` khi encode bằng CPU, cùng luật với mảnh. Tiến độ: trần Math.min(99) ở
           listener đã chặn phần vượt — cùng cách pha concat vẫn làm. */
        for (const noi of keHoach.manhNoi) {
          if (signal?.aborted) throw new Error('Cancelled');
          const runNoi = () => {
            if (signal?.aborted) throw new Error('Cancelled');
            return invoke<number>('run_cut', { taskId: task.id, args: noi.args });
          };
          if (noi.encodePhanMem) await exclusive(runNoi);
          else await runNoi();
        }

        if (signal?.aborted) throw new Error('Cancelled');
        /* Danh sách concat do RUST ghi, với đường dẫn TUYỆT ĐỐI: command ấy nhận dữ liệu từ
           front end nên phải kiểm «mọi mảnh nằm trong sân tạm», một phép chỉ làm được trên
           đường tuyệt đối. Đường script tự ghi danh sách bằng TÊN TRẦN — cùng bộ file, hai cách
           viết, lý do đầy đủ ở `KeHoachNhomGop.dongDanhSach`. */
        const listPath = await invoke<string>('stage_concat_list', { paths: keHoach.duongManh });

        /* ── LƯỢT TRỘN NHẠC CUỐI ─────────────────────────────────────────────────────────────────
           Nhạc KHÔNG đi theo từng mảnh: N lát nhạc encode độc lập rồi `concat -c copy` nối lại là N khe
           im lặng do AAC priming ở N mối nối, exit code vẫn 0.

           Nhóm nào có `bedMix` thì `duToanNhomGop` trả về `duongNoi` khác null: thì (2) nối vào SÂN TẠM
           — không nhạc, nên vẫn stream-copy được nếu vốn là copy; thì (3) MỘT lệnh cuối trộn dải nhạc
           liền mạch lên file đã nối, `-c:v copy`. Hình không bị đụng một bit.

           Vì sao thì (2) ghi vào sân tạm chứ không ghi thẳng: nếu ghi ra thư mục xuất rồi trộn đè lên
           chính nó, FFmpeg đọc và ghi cùng một file — file ra hỏng, và người dựng mất cả bản không nhạc
           lẫn bản có nhạc.

           `-c:v copy` nghĩa là không decode frame nào, nên KHÔNG qua cổng `exclusive` — cùng lẽ với
           chính lệnh concat. */
        const sizeNoi = await invoke<number>('run_cut', {
          taskId: task.id,
          args: argvNoiNhom(keHoach, listPath, outputPath),
        });
        if (keHoach.argvTronNhac === null) return { outputPath, sizeBytes: sizeNoi };

        /* ── CHUẨN ÂM LƯỢNG CẢ BĂNG — LƯỢT ĐO ────────────────────────────────────────────────────
           Lượt này đọc HẾT reel đã nối (cộng nhạc nền, đúng đồ thị lọc mà lượt ghi sẽ dùng) và không
           ghi một byte nào; số đo của nó đi thẳng vào lượt ghi dưới đây với `linear=true`.

           Vì sao không gộp làm một lượt: một lượt `loudnorm` chạy chế độ ĐỘNG — trên đoạn im lặng dài
           trước khi organ vào, nó bơm tiếng ồn nền lên rồi thụt xuống. Nghe rõ, và KHÔNG con số nghiệm
           thu nào tố giác.

           CÁI GIÁ: reel phải được đọc hai lần. Chặng «Đang cân tiếng» dưới đây là chỗ nói ra điều đó —
           không có nó thì thanh tiến độ tụt về đầu một lần nữa và app trông như treo. */
        let argvCuoi = keHoach.argvTronNhac;
        let ghiChu: string | undefined;
        if (keHoach.argvDoAmLuong) {
          if (signal?.aborted) throw new Error('Cancelled');
          changTheoTask.set(task.id, 'canTieng');
          try {
            const chu = await invoke<string>('do_am_luong', {
              taskId: task.id,
              args: keHoach.argvDoAmLuong,
            });
            const soDo = docSoDoAmLuong(chu);
            if (soDo) {
              argvCuoi = argvTronNhacDaCan(keHoach, soDo);
            } else {
              // Reel im lặng hoàn toàn cho `input_i = "-inf"`. Nạp `-inf` vào lượt hai là ffmpeg
              // từ chối cả lệnh và mất luôn file ra — nên bỏ chặng chuẩn âm, giao file, và
              // NÓI RA. Im lặng ở đây là giao một băng không chuẩn mà bảo là đã chuẩn.
              ghiChu =
                'The loudness pass could not read a usable level from this reel (it may be ' +
                'silent), so the reel was written without levelling.';
            }
          } catch (err) {
            const cau = err instanceof Error ? err.message : String(err);
            // Huỷ tay thì đi đúng đường huỷ; mọi lỗi khác của LƯỢT ĐO không được phép giết cả
            // reel — lượt ghi vẫn chạy được, chỉ là không chuẩn âm.
            if (signal?.aborted || /cancel/i.test(cau)) throw err;
            ghiChu = `The loudness measuring pass failed (${cau}), so the reel was written without levelling.`;
          } finally {
            changTheoTask.delete(task.id);
          }
        }

        if (signal?.aborted) throw new Error('Cancelled');
        const sizeBytes = await invoke<number>('run_cut', {
          taskId: task.id,
          args: argvCuoi,
        });
        return { outputPath, sizeBytes, ghiChu };
      };


      /**
       * What to do with a clip that failed — which, when a hardware encoder is in play, is not
       * always "report it and move on".
       *
       * A chip FFmpeg lists but the machine cannot open fails on the first frame, instantly, and
       * would fail identically on all thirty-one clips. So the first such failure steps the batch
       * down: to the next chip on the list, and to libx264/libx265 once the list is spent. The
       * operator gets a slow batch instead of an empty output folder, which is the difference
       * between a shoot that ships late and one that does not ship at all.
       *
       * The step-down is per batch, not per clip. `hwEncoder` and `hwIndex` belong to the run, so a
       * chip that has been ruled out is never asked again by any later clip.
       *
       * Stepping through the list rather than going straight to software is the point on Windows.
       * The public FFmpeg builds carry NVENC, Quick Sync and AMF on every copy, so an Intel-only
       * laptop picks NVENC, fails, and would pay an extra half hour in libx264 with a perfectly good
       * Quick Sync encoder sitting one line further down.
       *
       * Each retry is gated by the same rule the main path uses — `reencodesInSoftware` — so the
       * attempt that lands on libx264 queues behind the other software encodes instead of running
       * four abreast and losing more time than the fallback saved.
       *
       * **It says so when it works.** A step-down that succeeds returns `note` on the outcome, and
       * the render dialog turns that into a line the operator reads — otherwise the only trace is the
       * batch running three times slower than the dialog promised.
       */
      const afterFailure = async (
        task: CutTask,
        attempted: HwEncoder | null,
        error: unknown,
        startedAt: number,
      ): Promise<CutOutcome> => {
        let message = describeError(error);
        const ruledOut: HwEncoder[] = [];

        // The condition is on `attempted` — the encoder THIS clip just used — and not on the
        // batch-wide `hwEncoder`. That distinction is load-bearing: with four lanes, one of them can
        // walk the whole list to software while another is still holding a fresh NVENC failure, and
        // keying on the shared variable made that second clip give up without ever trying libx264.
        // Keying on its own last attempt, a clip stops only once it has failed in software, which is
        // the only failure that is really the clip's.
        //
        // A cancelled task fails with "Cancelled", which matches none of the patterns — so pressing
        // STOP never spends a software encode proving the chip was fine.
        while (attempted && !signal?.aborted && looksLikeHwEncoderFailure(message)) {
          // Only the lane whose attempt is still the batch's current setting moves the list on.
          // Without this, four lanes failing on NVENC in the same instant would step past Quick
          // Sync and AMF and land everyone in libx264.
          if (hwEncoder === attempted) {
            ruledOut.push(hwEncoder);
            hwIndex += 1;
            hwEncoder = hwCandidates[hwIndex] ?? null;
          }
          // null here means the list is spent and this attempt is the software one, which is why
          // the loop is guaranteed to end: the next condition check sees a null `attempted`.
          attempted = hwEncoder;

          if (attempted === null) {
            // Bậc cuối là libx264/libx265 — bản GPL v3 đóng gói (31/08) có, bản LGPL cũ thì không.
            // Thử một encoder không tồn tại là chết chắc bằng «Unknown encoder», đốt thêm một
            // lượt spawn chỉ để in một câu khó hiểu. Kiểm trước; thiếu thì dừng clip này với
            // một câu tiếng người — các clip khác vẫn chạy tiếp trên chip như thường.
            const request = cutRequest(task);
            const hevc = request.settings.encoder === 'hevc';
            if (!(await softwareEncoderAvailable(hevc))) {
              return {
                taskId: task.id,
                ok: false,
                errorMessage:
                  `The video chip could not start on this clip` +
                  (ruledOut.length ? ` (${ruledOut.join(', ')} refused)` : '') +
                  `, and this build's FFmpeg carries no software ${hevc ? 'H.265' : 'H.264'} ` +
                  // «Try PRORES» dẫn tới một lượt chạy được vì `outputExtension` tự hạ về .mov theo bảng
                  // codec↔container đã đo (ProRes vào .mp4 là thoát 234, file 0 byte); nói thẳng cái đuôi ra
                  // để không ai ngạc nhiên.
                  `encoder to fall back on. Try PRORES for this clip (it is written as .mov, ` +
                  `which is the only container ProRes muxes into), a lower resolution, ` +
                  `or KEYFRAME FAST (no re-encode).`,
                elapsedMs: Date.now() - startedAt,
              };
            }
          }

          try {
            if (task.pieces?.length) {
              // Cùng cú cắt lại như task thường, chỉ khác hình dạng: chạy lại TRỌN chuỗi mảnh
              // với hwEncoder hiện hành — runMergedTask tự chốt encoder mới cho cả nhóm, và
              // mảnh cũ trong sân tạm CHẮC CHẮN bị -y ghi đè vì staging ép overwrite bất kể
              // settings người dùng (xem `stagedSettings` trong engine/nhomGop.ts). Ghi chú hạ bậc dùng chung
              // khuôn câu với nhánh dưới.
              const merged = await runMergedTask(task);
              return {
                taskId: task.id,
                ok: true,
                outputPath: merged.outputPath,
                sizeBytes: merged.sizeBytes,
                elapsedMs: Date.now() - startedAt,
                // Hai ghi chú có thể cùng đúng một lúc (hạ bậc encoder VÀ lượt đo hỏng) — nối
                // lại, đừng để cái sau nuốt cái trước.
                note: [
                  ruledOut.length
                    ? `${ruledOut.join(' and ')} could not start on this machine, so this clip was ` +
                      `encoded with ${attempted ?? 'the CPU'} instead. It is correct, just slower.`
                    : `This clip was encoded with ${attempted ?? 'the CPU'} after the video chip ` +
                      `refused to start. It is correct, just slower.`,
                  merged.ghiChu,
                ]
                  .filter(Boolean)
                  .join(' '),
              };
            }
            const request = cutRequest(task);
            /* Lượt đo đã xong ở lần thử trước và `.trf` vẫn nằm nguyên trong sân tạm, nên lời
               gọi này là một phép no-op rẻ tiền (sổ `daDoRung` chặn). Vẫn gọi chứ không bỏ:
               đường hạ bậc cũng tới đây từ một lần thử CHẾT TRƯỚC KHI đo xong. */
            await doRungTruoc(task, request);
            const run = () => {
              // STOP rơi đúng lúc đang XẾP HÀNG sau cổng exclusive: cancel đã chạy cho clip
              // chưa-spawn (no-op) và gate vừa nhả — không kiểm cờ ở đây là một FFmpeg MỚI spawn
              // SAU cú bấm dừng và re-encode trọn clip. Ném 'Cancelled' để đi đúng nhánh dừng-tay.
              if (signal?.aborted) throw new Error('Cancelled');
              return invoke<number>('run_cut', { taskId: task.id, args: buildCutArgs(request) });
            };
            const size = reencodesInSoftware(request) ? await exclusive(run) : await run();
            return {
              taskId: task.id,
              ok: true,
              outputPath: request.outputPath,
              sizeBytes: size,
              elapsedMs: Date.now() - startedAt,
              // The clip is fine; the machine is not what the app thought it was. `ruledOut` can be
              // empty here — another lane may have moved the batch on already, in which case this
              // clip simply followed it — so the sentence is built rather than assumed.
              note: ruledOut.length
                ? `${ruledOut.join(' and ')} could not start on this machine, so this clip was ` +
                  `encoded with ${attempted ?? 'the CPU'} instead. It is correct, just slower.`
                : `This clip was encoded with ${attempted ?? 'the CPU'} after the video chip ` +
                  `refused to start. It is correct, just slower.`,
            };
          } catch (retryError) {
            message = describeError(retryError);
          }
        }

        return {
          taskId: task.id,
          ok: false,
          // The last message is the answer — by then no chip is a suspect any more — but the list of
          // the ones that were tried has to travel with it, or the operator has no way to know a
          // hardware path was attempted and abandoned.
          errorMessage: ruledOut.length
            ? `${message}\n(${ruledOut.join(', ')} could not start on this machine and was skipped)`
            : message,
          elapsedMs: Date.now() - startedAt,
        };
      };

      const worker = async () => {
        for (;;) {
          if (signal?.aborted) return;
          const task = queue.shift();
          if (!task) return;

          const startedAt = Date.now();
          // The encoder this attempt will use, read before the request is built — there is no await
          // between here and `cutRequest`, so the two cannot disagree even if another lane steps the
          // batch down in the meantime. `afterFailure` needs to know which chip actually failed.
          const attempted = hwEncoder;

          try {
            /**
             * **Everything that can throw is inside this try, and that placement is the fix.**
             *
             * `buildCutArgs` throws on a task it cannot express. Built above the try, as it was, the
             * throw escaped this worker, rejected the `Promise.all` below, and abandoned every clip
             * still in the queue — one unbuildable row cost the other thirty. It is one failed row
             * now, and the batch carries on.
             */
            if (task.pieces?.length) {
              // Task gộp đi đường riêng nhưng vẫn TRONG try này: mảnh chết vì chip từ chối thì
              // rơi xuống afterFailure và được cắt lại theo đúng thang hạ bậc như task thường.
              const merged = await runMergedTask(task);
              const outcome: CutOutcome = {
                taskId: task.id,
                ok: true,
                outputPath: merged.outputPath,
                sizeBytes: merged.sizeBytes,
                elapsedMs: Date.now() - startedAt,
                // Lượt ĐO của chuẩn âm lượng có thể không đọc được mức nào (reel im lặng) hoặc
                // chết vì một lý do riêng của nó. Reel vẫn ra, nhưng KHÔNG chuẩn — và đó là thứ
                // người dựng phải đọc được, không phải đoán bằng tai.
                note: merged.ghiChu,
              };
              await giao(task, outcome);
              continue;
            }

            const request = cutRequest(task);
            /* LƯỢT ĐO trước lượt CẮT — và TRƯỚC `buildCutArgs` chỉ vì đọc dễ hơn, hai lệnh
               không phụ thuộc nhau. Clip không bật chống rung không tốn gì ở dòng này. */
            await doRungTruoc(task, request);
            const args = buildCutArgs(request);

            // See `makeExclusiveGate`. `reencodesInSoftware` asks the same question `buildCutArgs`
            // answers internally — add-ins force a re-encode whatever the row's mode says — so a
            // captioned clip in a copy batch is gated too.
            const runCut = () => {
              // Cùng chốt với vòng retry ở trên — xem chú thích tại đó.
              if (signal?.aborted) throw new Error('Cancelled');
              return invoke<number>('run_cut', { taskId: task.id, args });
            };
            const size = reencodesInSoftware(request)
              ? await exclusive(runCut)
              : await runCut();

            const outcome: CutOutcome = {
              taskId: task.id,
              ok: true,
              outputPath: request.outputPath,
              sizeBytes: size,
              elapsedMs: Date.now() - startedAt,
            };
            await giao(task, outcome);
          } catch (error) {
            // Not always a failed outcome: see `afterFailure`, which may re-cut this clip in
            // software when the failure was the hardware encoder refusing to start.
            const outcome = await afterFailure(task, attempted, error, startedAt);
            await giao(task, outcome);
          }
        }
      };

      await Promise.all(Array.from({ length: lanes }, worker));
    } finally {
      unlisten();
      // Mảnh gộp là video thật trên đĩa — dọn cuối MỖI batch, không đợi app thoát. Lỗi dọn
      // không được biến batch xong thành batch fail (Rust trả usize, không bao giờ ném; đây
      // chỉ đỡ trường hợp IPC đứt).
      /* Dọn cả khi lô có `.trf` — và KHÔNG phải cho gọn: `.trf` ≈ 99 KB mỗi GIÂY phim, tức một clip
         40 phút để lại ≈ 238 MB trong sân tạm, và một buổi dựng có nhiều lô. Bất biến: render xong ⇒
         sân tạm không còn `.trf`. `daDoRung` khác rỗng nghĩa là lô này thật sự đã ghi ra ít nhất một
         file. */
      if (tasks.some((t) => t.pieces?.length) || daDoRung.size > 0) {
        try {
          await invoke<number>('clear_staged_merges');
        } catch {
          /* dọn hỏng thì để lượt thoát app dọn nốt */
        }
        /* Ô mẫu chuyển cảnh sống trong đúng sân vừa quét — sổ của nó đi theo (HM-FC-13). */
        this.khungOMau.clear();
        this.videoOMau.clear();
      }
    }

    return outcomes;
  }
}

/** Yêu cầu một lượt nghe của `ngheRaChuChiTiet`. */
export interface YeuCauNghe {
  taskId: string;
  inputPath: string;
  startSec: number;
  endSec: number;
  modelPath: string;
  ngonNgu?: string;
  tenRieng?: TenRieng[];
  /** Đường model Silero VAD. Vắng = dùng model kèm app (`TEN_MODEL_VAD`); `null` = tắt VAD (không lọc vùng lời). */
  vadModelPath?: string | null;
  /** HM-FC-18 — ghi mốc từng từ (`-dtw -nfa`) vào `cue.tu`. Vắng = lượt nghe như cũ, argv trùng byte. */
  mocTu?: boolean;
}

/** Tên file model Silero VAD đóng kèm app (`bundle.resources` → `whisper/`). */
export const TEN_MODEL_VAD = 'ggml-silero-v6.2.0.bin';

/**
 * Đường tuyệt đối tới model VAD kèm app — qua `resolveResource` của Tauri (đúng cả bản cài lẫn
 * `tauri dev`, vì tauri-build chép `resources/` vào thư mục tài nguyên ở cả hai). Ngoài vỏ Tauri
 * (bản web, jsdom) trả `null` — không ném, vì chỗ gọi chỉ cần biết «có hay không».
 */
export async function duongModelVad(): Promise<string | null> {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return null;
  try {
    const { resolveResource } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
    return await resolveResource(`whisper/${TEN_MODEL_VAD}`);
  } catch {
    return null;
  }
}

/**
 * NGHE RA CHỮ một clip — bản CHI TIẾT: cue ĐÃ LỌC + con số nói thật (`KetQuaNghe`).
 *
 * Sáu chặng, và chỉ MỘT lệnh Rust là của riêng phụ đề — cùng lẽ tiết kiệm mà `ngheThuTieng` đã
 * ghi (thêm một lệnh Rust là thêm một mục hợp đồng IPC và một thư mục không ai dọn):
 *   [1] sân tạm `stage_merge_dir` (đã có người dọn) — không thư mục mới;
 *   [2] `run_cut` với argv của `buildTachWavArgs` — tách WAV 16 kHz mono, không lệnh mới;
 *   [2b] `do_am_luong` với argv của `buildDoNangLuongArgs` — ffmpeg `volumedetect` đọc WAV, trả
 *        stderr; lệnh này vốn của chặng cân tiếng reel, nó chỉ là «chạy ffmpeg, trả chữ». Băng
 *        CÂM HẲN (`imLangHoanToan`) thì DỪNG Ở ĐÂY: 0 cue + `khongCoLoiNoi`, whisper không được
 *        chạy — cho whisper nghe 60 s im lặng là nó bịa vài dòng outro YouTube;
 *   [3] `nghe_ra_chu` — lệnh Rust của phụ đề, vì đây là tiến trình con KHÁC (whisper-cli) và nó
 *       cần một kênh tiến độ riêng. Nó vẫn vào sổ `cut::Running`. Hai lượt: VAD-riêng lấy vùng lời, rồi nghe
 *       trọn băng không `--vad` (HM-AI-03, chi tiết ở thân hàm);
 *   [4] `read_text_file` — đọc `.srt` whisper vừa ghi, rồi `.json` (`-ojf`) nếu có;
 *   [5] `docSrt` → `locTheoVungLoi` → `locAoGiac` — bỏ cue ngoài vùng lời, lọc rác, lọc ảo giác. Số cue bị bỏ
 *       đi ra theo kết quả (`soCueNgoaiLoi`, `soCueBoAoGiac`).
 *
 * CÙNG MỘT `taskId` cho mọi chặng, cố ý: `cancel_cut(taskId)` khi ấy giết được lượt đang chạy
 * dù nó đang ở chặng nào — MỘT nút Huỷ, không phải ba.
 *
 * MỘT THẾ HỆ HUỶ CHO CẢ VIỆC (R08, 24/09): chỉ chặng ĐẦU (`run_cut`) là chặng mở — nó dọn bia mộ cũ của sổ
 * `cut::Running`. Mọi chặng sau gửi `tiepNoi: true` ⇒ Rust `Running::mo_chang` KHÔNG xoá bia mộ và gặp bia mộ thì
 * trả «Cancelled» mà không spawn; phía JS `chotHuy` so số lần Huỷ sau mỗi chặng. Bản cũ để mỗi chặng xoá bia mộ ở
 * đầu lệnh ⇒ một cú Huỷ rơi vào khe giữa hai chặng bị chặng sau xoá và lượt nghe chạy tới hết
 * (dựng lại: gate `check:cut:phude:huy`).
 *
 * MÃ LƯỢT (R08, 25/09): mọi chặng — kể cả chặng mở `run_cut` — mang `luot` do `chotHuy` cấp; `cancelNativeTask` gửi
 * đúng mã ấy. Rust giữ Ý HUỶ THEO LƯỢT nên cú Huỷ tới Rust TRƯỚC phần mở đầu của chặng mở (lệnh đã gửi, task chưa
 * poll — hai lệnh `async` là hai task tokio, thứ tự không được hứa) cũng dừng việc ngay, không tách WAV.
 *
 * Lượt đo [2b] HỎNG (ffmpeg lỗi, stderr không đọc được) thì VẪN NGHE — nó là lưới phụ, không
 * được phép nuốt băng. Chỉ Huỷ tay mới đi đường huỷ.
 */
export async function ngheRaChuChiTiet(request: YeuCauNghe): Promise<KetQuaNghe> {
  /* Chụp TRƯỚC `await` đầu tiên — cú Huỷ từ đây trở đi thuộc về việc này. */
  const chot = chotHuy(request.taskId);
  try {
    return await ngheMotLuot(request, chot.kiem, chot.luot);
  } finally {
    chot.dong();
  }
}

async function ngheMotLuot(request: YeuCauNghe, kiemHuy: () => void, luot: string): Promise<KetQuaNghe> {
  const { invoke } = await tauri();
  const stageDir = await invoke<string>('stage_merge_dir');
  kiemHuy();
  const dau = Date.now();
  const wavPath = joinPath(stageDir, `nghe-${dau}.wav`);
  const outPrefix = joinPath(stageDir, `nghe-${dau}`);

  await invoke<number>('run_cut', {
    taskId: request.taskId,
    luot,
    args: buildTachWavArgs({
      inputPath: request.inputPath,
      outputPath: wavPath,
      start: request.startSec,
      end: request.endSec,
    }),
  });
  kiemHuy();

  let nangLuong: NangLuongTieng | null = null;
  try {
    const chu = await invoke<string>('do_am_luong', {
      taskId: request.taskId,
      tiepNoi: true,
      luot,
      args: buildDoNangLuongArgs(wavPath),
    });
    nangLuong = docNangLuong(chu);
  } catch (err) {
    if (/cancel/i.test(describeError(err))) throw err;
    nangLuong = null;
  }
  kiemHuy();
  const lyDoRong = { cauMau: 0, lap: 0, tinCayThap: 0 };
  if (imLangHoanToan(nangLuong)) {
    return {
      cues: [],
      srtTho: '',
      khongCoLoiNoi: true,
      nangLuong,
      soCueBoAoGiac: 0,
      lyDoBo: lyDoRong,
      daBo: [],
      thongBao: THONG_BAO_KHONG_LOI_NOI,
      dungVad: false,
    };
  }

  /* VAD Silero MẶC ĐỊNH (model đóng kèm `TEN_MODEL_VAD`; người gọi ép đường khác, hoặc `null` để tắt): đo thật 04/09
     cho thấy chỉ VAD mới cho 0 cue trên nhạc/im lặng. Từ HM-AI-03 (24/09) VAD LỌC chứ không CẮT tiếng:
       [3a] lượt VAD-riêng (`buildVadRiengArgs` — Silero trên CẢ băng, không giải mã) → VÙNG LỜI giờ NGUỒN (`docVungLoi`);
       [3b] lượt nghe TRỌN băng KHÔNG `--vad` → mốc cue và mốc từng từ là giờ nguồn thật, từng ms;
       [3c] bỏ cue không chạm vùng lời (`locTheoVungLoi`) — lớp này chỉ BỎ, không sửa mốc, không sửa chữ.
     Không cắt im lặng rồi gọi đồng hồ đã cắt là giờ nguồn. Mốc từng từ đến từ token của CHÍNH lượt [3b], không suy
     từ vùng VAD. Vùng lời `[]` (Silero nói thật: không có lời) ⇒ 0 cue, không giải mã gì.
     Đường lùi: VAD-riêng chạy được mà không in bảng (`null` — bản whisper-cli khác) ⇒ đường CẮT tiếng cũ (`--vad` ở
     lượt nghe, mốc từ đổi giờ qua `docBangVad`); VAD-riêng HỎNG (thiếu file / whisper-cli không nhận model) hoặc
     lượt `--vad` hỏng ⇒ nghe KHÔNG VAD, `dungVad:false` nói thật (bộ lọc câu mẫu phía sau vẫn còn). */
  const vad: string | undefined =
    request.vadModelPath === undefined ? ((await duongModelVad()) ?? undefined) : (request.vadModelPath ?? undefined);
  kiemHuy();
  const laHuy = (e: unknown) => /huy|cancel/i.test(describeError(e));
  let vung: Array<[number, number]> | null = null;
  let vadHong = false;
  if (vad) {
    try {
      vung = docVungLoi(
        await invoke<string>('nghe_ra_chu', {
          taskId: request.taskId,
          tiepNoi: true,
          luot,
          args: buildVadRiengArgs({ wavPath, modelPath: request.modelPath, vadModelPath: vad }),
        }),
      );
    } catch (e) {
      if (laHuy(e)) throw e;
      vadHong = true;
    }
    kiemHuy();
  }
  /* W02 — vùng lời GIỜ NGUỒN đi theo kết quả (không vứt sau khi lọc cue): gợi ý cắt đọc lại nó, không đo lại. */
  const vungLoiNguon = vung ? vungLoiNguonTuLuotNghe(vung, request.startSec, request.endSec) : null;
  const kemVungLoi = vungLoiNguon ? { vungLoi: vungLoiNguon } : {};
  if (vung && vung.length === 0) {
    return {
      cues: [],
      srtTho: '',
      khongCoLoiNoi: true,
      nangLuong,
      soCueBoAoGiac: 0,
      lyDoBo: lyDoRong,
      daBo: [],
      thongBao: THONG_BAO_KHONG_LOI_NOI,
      dungVad: true,
      locVungLoi: true,
      soCueNgoaiLoi: 0,
      ...kemVungLoi,
    };
  }
  /* `--vad` ở lượt nghe (cắt tiếng) chỉ còn là đường lùi khi VAD-riêng chạy được mà không cho vùng lời. */
  let vadNghe: string | undefined = vung || vadHong ? undefined : vad;
  let dungVad = Boolean(vung) || Boolean(vadNghe);
  const chayNghe = (vadModelPath: string | undefined) =>
    invoke<string>('nghe_ra_chu', {
      taskId: request.taskId,
      tiepNoi: true,
      luot,
      args: buildNgheArgs({
        wavPath,
        modelPath: request.modelPath,
        outPrefix,
        ngonNgu: request.ngonNgu,
        tenRieng: request.tenRieng,
        vadModelPath,
        mocTu: request.mocTu,
      }),
    });
  /* stderr của lượt nghe — HM-FC-18 đọc bảng đổi giờ VAD ở đây khi lượt nghe CẮT tiếng (Rust giữ ĐỦ các dòng
     `vad_segment_info`). */
  let stderrNghe = '';
  try {
    stderrNghe = await chayNghe(vadNghe);
  } catch (e) {
    if (!vadNghe || laHuy(e)) throw e;
    kiemHuy();
    vadNghe = undefined;
    dungVad = false;
    stderrNghe = await chayNghe(undefined);
  }
  kiemHuy();

  const srtTho = await invoke<string>('read_text_file', { path: `${outPrefix}.srt` });
  let tinCay: ((cue: CuePhuDe) => number | undefined) | undefined;
  let mocTu: ((cue: CuePhuDe) => TuPhuDe[] | undefined) | undefined;
  try {
    const jsonTho = await invoke<string>('read_text_file', { path: `${outPrefix}.json` });
    tinCay = docTinCayJson(jsonTho);
    /* Lượt nghe CẮT tiếng mà stderr không mang bảng (bản whisper-cli khác) ⇒ `docBangVad` rỗng ⇒ không cue nào nhận
       mốc từ: mốc lệch cả giây còn tệ hơn chia đều theo ký tự. Lượt nghe không `--vad` (kể cả chế độ lọc vùng lời):
       token đã ở giờ nguồn ⇒ `null`, không đổi giờ. */
    if (request.mocTu) mocTu = docMocTuJson(jsonTho, vadNghe ? docBangVad(stderrNghe) : null);
  } catch {
    /* Không có `.json` (bản whisper-cli khác, hoặc file quá trần) ⇒ bỏ lớp tin cậy, hai lớp kia vẫn chạy. */
  }
  const tho = docSrt(srtTho);
  const theoVung = vung ? locTheoVungLoi(tho, vung) : null;
  const loc = locAoGiac(theoVung ? theoVung.giu : tho, tinCay);
  const cues = mocTu
    ? loc.cues.map((c) => {
        const tu = mocTu?.(c);
        return tu?.length ? { ...c, tu } : c;
      })
    : loc.cues;
  kiemHuy();
  return {
    cues,
    srtTho,
    khongCoLoiNoi: false,
    nangLuong,
    soCueBoAoGiac: loc.soBo,
    lyDoBo: loc.lyDo,
    daBo: loc.daBo,
    thongBao: loc.soBo > 0 ? THONG_BAO_BO_AO_GIAC : null,
    dungVad,
    locVungLoi: Boolean(vung),
    soCueNgoaiLoi: theoVung?.bo.length ?? 0,
    ...kemVungLoi,
  };
}

/** Bộ nghe đã sẵn sàng tới đâu — có binary chưa, model nằm ở đâu, đã tải chưa. */
export async function trangThaiBoNghe(): Promise<TrangThaiBoNghe> {
  const { invoke } = await tauri();
  return invoke<TrangThaiBoNghe>('whisper_status');
}

/**
 * TRÍCH TIẾNG CỦA MỘT NGUỒN RA MỘT FILE NHẸ TRONG SÂN TẠM — đường phát thử của dải tiếng tách ra.
 *
 * Ba dòng, và cố ý không nhiều hơn: một sân tạm đã có lệnh dọn (`stage_tieng_dir`), MỘT lượt
 * `run_cut` với argv do TS dựng (`buildTachTiengArgs`), và một URL phát được. Không lệnh Rust
 * riêng cho việc trích — cùng phép tiết kiệm mà `ngheRaChuChiTiet` đã ghi ở trên: `run_cut` đã
 * mang sẵn tiến độ, nút Huỷ (`cancelNativeTask(taskId)`), và nhánh dọn file cụt khi lượt chết
 * giữa chừng. Thêm một lệnh nữa là thêm một mục hợp đồng IPC và một nhánh huỷ thứ hai để lệch.
 *
 * NHÁNH LÙI KHI `-c:a copy` KHÔNG VÀO ĐƯỢC `.m4a`: `coTheSaoChep` đã hỏi codec trước, nhưng probe
 * có thể vắng (bản web, nguồn chưa probe xong) hoặc nói tên codec mà container vẫn từ chối ở một
 * biến thể lạ. Lượt hai mã hoá lại AAC 192k — chậm hơn, không bao giờ sai. Nó KHÔNG chạy khi
 * người dùng bấm Huỷ: chuỗi «Cancelled» là quy ước chung của `run_cut`, và thử lại một việc vừa
 * bị huỷ là đúng thứ làm nút Huỷ trông như hỏng.
 *
 * Trả về ĐƯỜNG DẪN và URL: URL cho thẻ `<audio>`, đường dẫn ghi vào sổ tách tiếng. File KHÔNG bị
 * xoá khi dải bị xoá (⌘Z còn cần nó — xem `quenTachTieng`); nó sống tới `xoaCaSanTieng` hoặc lượt
 * thoát app (`cut::clear_staged_tieng`).
 */
export async function trichTiengRa(request: {
  taskId: string;
  inputPath: string;
  /** Id của bed — đặt tên file, nên một bed đúng một bản trích. */
  musicId: string;
  /** `probe.audio?.codecName`; vắng thì mã hoá lại. */
  codecTieng?: string | null;
}): Promise<{ duong: string; url: string }> {
  const { invoke, convert } = await tauri();
  const dir = await invoke<string>('stage_tieng_dir');
  const duong = joinPath(dir, tenFileTieng(request.musicId));

  const chay = (saoChep: boolean) =>
    invoke<number>('run_cut', {
      taskId: request.taskId,
      args: buildTachTiengArgs({ inputPath: request.inputPath, outputPath: duong, saoChep }),
    });

  const saoChep = coTheSaoChep(request.codecTieng);
  try {
    await chay(saoChep);
  } catch (err) {
    if (!saoChep || /cancel/i.test(describeError(err))) throw err;
    await chay(false);
  }

  return { duong, url: convert(duong) };
}

/**
 * LÀM SẠCH GIỌNG MỘT NGUỒN RA FILE WAV MỚI TRONG SÂN TIẾNG (C10 · HM-AI-08). Hai lượt, CÙNG `taskId` nên
 * một nút Huỷ (`cancelNativeTask`) giết được lượt nào đang chạy:
 *   1. `do_am_luong` — đo độ to của tiếng ĐÃ qua chuỗi (`buildDoGiongArgs`, đọc bằng `docDoToGiong`);
 *   2. `run_cut`     — ghi file với hệ số khuếch đại + trần đỉnh (`buildLamSachArgs`).
 * Không lệnh Rust mới: hai lệnh ấy đã mang tiến độ, sổ `Running` (thoát app là giết), và `run_cut` tự xoá
 * file cụt khi hỏng/huỷ. Lượt đo hỏng mà KHÔNG phải huỷ ⇒ ném luôn: ghi một file «sạch» không chuẩn âm
 * mà vẫn gắn nhãn sạch là giao một thứ khác với thứ đã hứa.
 *
 * File sống trong sân tiếng tới `xoaCaSanTieng` (đóng dự án) hoặc lượt thoát app — cùng đời bản trích
 * `.m4a`; mở lại dự án thì `useLamSachGiongTuDong` làm lại từ nguồn (chuỗi tất định).
 */
export async function lamSachGiongRa(request: {
  taskId: string;
  inputPath: string;
  /** Id của dải — đặt tên file. */
  musicId: string;
}): Promise<{ duong: string; url: string }> {
  const { invoke, convert } = await tauri();
  const dir = await invoke<string>('stage_tieng_dir');
  const duong = joinPath(dir, tenFileGiongSach(request.musicId));
  const chu = await invoke<string>('do_am_luong', {
    taskId: request.taskId,
    args: buildDoGiongArgs(request.inputPath),
  });
  await invoke<number>('run_cut', {
    taskId: request.taskId,
    args: buildLamSachArgs({ inputPath: request.inputPath, outputPath: duong, doTo: docDoToGiong(chu) }),
  });
  return { duong, url: convert(duong) };
}

/**
 * Dọn CẢ sân tiếng — đóng dự án / `clearAll`. Không bao giờ ném: sân tạm còn được dọn lúc thoát
 * app, nên một cú xoá hỏng không đáng một hộp thoại.
 */
export async function xoaCaSanTieng(): Promise<void> {
  try {
    // Bản dựng sẵn của clip ramp sống trong CÙNG sân (26/09): quên hết trước khi quét, kẻo khung xem trỏ vào file đã xoá.
    (await import('../services/banDungRamp')).boHetBanDung();
    const { invoke } = await tauri();
    await invoke<number>('clear_staged_tieng');
  } catch {
    /* như trên */
  }
}

/**
 * R08 — SỐ LẦN HUỶ theo `taskId`, tăng ĐỒNG BỘ lúc bấm (trước mọi `await`). Một việc logic nhiều chặng
 * (`ngheRaChuChiTiet`) chụp số này lúc mở và so lại sau MỖI chặng: cú Huỷ rơi vào khe mà sổ Rust không thấy
 * (trước chặng đầu, hay giữa hai `await`) vẫn dừng việc, không chặng nào được mở thêm. Việc mới chụp số mới ⇒
 * cú Huỷ cũ không giết oan nó.
 */
const soLanHuy = new Map<string, number>();

/**
 * R08 (25/09) — MÃ LƯỢT đang mở theo `taskId`. `chotHuy` cấp một mã MỚI mỗi việc (không bao giờ dùng lại — tiền tố
 * ngẫu nhiên của phiên trang, nên trang nạp lại cũng không đụng mã cũ còn trong sổ Rust); `cancelNativeTask` đọc nó
 * ĐỒNG BỘ lúc bấm và gửi kèm `cancel_cut`. Rust ghi Ý HUỶ THEO LƯỢT ⇒ chặng mở của đúng lượt ấy tới sau vẫn dừng
 * (`Running::mo_chang`). Việc không đăng ký mã (mọi người gọi `run_cut` khác) ⇒ `cancel_cut` không kèm mã, như cũ.
 */
const luotDangMo = new Map<string, string>();
const PHIEN_LUOT = Math.random().toString(36).slice(2, 10);
let demLuot = 0;

/** Chụp thế hệ huỷ của `taskId` NGAY LÚC GỌI và mở một mã lượt mới. `kiem` ném `Cancelled` nếu đã có cú Huỷ từ đó
 *  tới giờ; `dong` gỡ mã khi việc xong (chỉ khi mã vẫn là của việc này). */
function chotHuy(taskId: string): { kiem: () => void; luot: string; dong: () => void } {
  const theHe = soLanHuy.get(taskId) ?? 0;
  demLuot += 1;
  const luot = `${PHIEN_LUOT}-${demLuot}`;
  luotDangMo.set(taskId, luot);
  return {
    kiem: () => {
      if ((soLanHuy.get(taskId) ?? 0) !== theHe) throw new Error('Cancelled');
    },
    luot,
    dong: () => {
      if (luotDangMo.get(taskId) === luot) luotDangMo.delete(taskId);
    },
  };
}

/** Cancels a running task by id. Exposed separately so the UI can wire a per-row stop button. */
export async function cancelNativeTask(taskId: string): Promise<void> {
  soLanHuy.set(taskId, (soLanHuy.get(taskId) ?? 0) + 1);
  const luot = luotDangMo.get(taskId);
  const { invoke } = await tauri();
  await invoke('cancel_cut', luot ? { taskId, luot } : { taskId });
}

/** Một cửa sổ quét THÔ từ Rust — cùng hình dạng `CuaQuet` của `core/chonCanh.ts` (nơi chuẩn hoá). */
export interface CuaQuetTho {
  t: number;
  dong: number;
  sang: number;
}

/**
 * Quét chuyển động + độ sáng MỘT file nguồn qua `cut.rs::quet_chuyen_dong`.
 *
 * Tiến độ về qua chính sự kiện `cut-progress` (Rust dùng lại đường emit của lượt cắt); lọc theo
 * `taskId` vì sự kiện là kênh chung của mọi ffmpeg đang chạy. Huỷ bằng `cancelNativeTask(taskId)`
 * — lượt quét đăng ký vào cùng sổ `Running` với lượt cắt, không có lệnh huỷ riêng để mà lệch.
 * Lời gọi bị huỷ reject với chuỗi «Cancelled» — caller phân biệt huỷ với lỗi bằng chuỗi ấy,
 * cùng quy ước run_cut.
 */
export async function nativeQuetChuyenDong(
  taskId: string,
  path: string,
  cuaGiay: number,
  onProgress?: (outSeconds: number) => void,
): Promise<CuaQuetTho[]> {
  const { invoke, listen } = await tauri();
  const unlisten = onProgress
    ? await listen('cut-progress', (event) => {
        const payload = event.payload as NativeProgressPayload;
        if (payload?.taskId !== taskId) return;
        onProgress((payload.outMicroseconds ?? 0) / 1_000_000);
      })
    : null;
  try {
    return await invoke<CuaQuetTho[]>('quet_chuyen_dong', { taskId, path, cuaGiay });
  } finally {
    // `finally` vì đường lỗi/huỷ cũng phải tháo tai nghe — một listener mồ côi cứ nhận sự kiện
    // của các lượt CẮT sau và gọi callback của một lượt quét đã chết.
    unlisten?.();
  }
}

/** Kết quả `cut.rs::quet_ranh_canh` — cửa chuyển động (như `quet_chuyen_dong`) + ranh cảnh thô. */
export interface KetQuaQuetRanh {
  cua: CuaQuetTho[];
  /** Luôn có khi gọi qua lệnh này; kiểu cho phép `null` vì Rust khai `Option` (lệnh dùng chung). */
  ranh: RanhCanhTho | null;
}

/**
 * Quét chuyển động + RANH CẢNH + KHUNG ĐEN của một file trong MỘT lượt decode (HM-FC-21 + HM-AI-14)
 * qua `cut.rs::quet_ranh_canh`. Cùng nghi thức với `nativeQuetChuyenDong` ngay trên: tiến độ qua
 * `cut-progress` lọc theo `taskId`, huỷ bằng `cancelNativeTask(taskId)`, bị huỷ thì reject
 * «Cancelled». Quyết định «đâu là cắt cảnh» không ở đây — ở `core/ranhCanh.ts`.
 */
export async function nativeQuetRanhCanh(
  taskId: string,
  path: string,
  cuaGiay: number,
  onProgress?: (outSeconds: number) => void,
): Promise<KetQuaQuetRanh> {
  const { invoke, listen } = await tauri();
  const unlisten = onProgress
    ? await listen('cut-progress', (event) => {
        const payload = event.payload as NativeProgressPayload;
        if (payload?.taskId !== taskId) return;
        onProgress((payload.outMicroseconds ?? 0) / 1_000_000);
      })
    : null;
  try {
    return await invoke<KetQuaQuetRanh>('quet_ranh_canh', { taskId, path, cuaGiay });
  } finally {
    unlisten?.();
  }
}

/** Kết quả một lượt quét thư mục tìm nguồn mất — hình dạng `noilai::KetQuaQuet` (HM-FC-04). */
export interface KetQuaQuetThuMuc {
  ungVien: UngVienTho[];
  soMuc: number;
  chamTran: boolean;
  daHuy: boolean;
  soThuMucLoi: number;
}

/**
 * Những đường nào KHÔNG còn là file (HM-FC-04) — `noilai.rs::loc_file_thieu`, async trên Rust.
 * Rust tự nuốt lỗi của chính nó thành «không thiếu gì»; ở đây lỗi IPC cũng vậy — người gọi mở dự
 * án đúng đường cũ.
 */
export async function nativeLocFileThieu(duong: string[]): Promise<string[]> {
  if (duong.length === 0) return [];
  const { invoke } = await tauri();
  return invoke<string[]>('loc_file_thieu', { duong });
}

/**
 * Quét `thuMuc` nhặt mọi file có tên trong `ten` (HM-FC-04) — `noilai.rs::tim_file_theo_ten`.
 * Huỷ bằng `cancelNativeTask(taskId)`: lượt quét hỏi sổ mộ của cùng sổ `Running`, và trả kết quả
 * dở kèm `daHuy: true` (không reject) để hộp thoại giữ được những gì đã thấy.
 */
export async function nativeTimFileTheoTen(
  taskId: string,
  thuMuc: string,
  ten: string[],
): Promise<KetQuaQuetThuMuc> {
  const { invoke } = await tauri();
  return invoke<KetQuaQuetThuMuc>('tim_file_theo_ten', { taskId, thuMuc, ten });
}

/** Whether the Rust side can find an ffmpeg binary, and which one. */
export async function nativeFfmpegStatus(): Promise<{ ok: boolean; path: string; version: string }> {
  const { invoke } = await tauri();
  return invoke('ffmpeg_status');
}

/** Engines actually available to Remove Watermark on this installed machine. */
export interface WatermarkCapabilities {
  co_ffmpeg: boolean;
  duong_ffmpeg: string;
  co_lama: boolean;
}

export async function nativeWatermarkCapabilities(): Promise<WatermarkCapabilities> {
  const { invoke } = await tauri();
  return invoke('watermark_capabilities');
}

/**
 * Writes a generated text file — the cut script, manifest.json, the crash rescue — to disk.
 *
 * **The webview cannot do this itself, and silently.** The browser path is an object URL on an
 * `<a download>`, and Tauri only honours a download navigation when the app registers a download
 * handler; this one does not, so wry answers it with `Cancel`. Nothing is written, nothing throws,
 * and every caller went on to report success. That is what this command replaces.
 *
 * `directory` writes straight into a known folder with no dialog, which is how manifest.json ends up
 * beside the clips it describes. Omit it and the operator is asked where to put the file.
 *
 * Resolves to the path written, or null when the save dialog was dismissed.
 */
export async function nativeSaveTextFile(
  fileName: string,
  contents: string,
  directory?: string | null,
): Promise<string | null> {
  const { invoke } = await tauri();
  return invoke<string | null>('save_text_file', {
    fileName,
    contents,
    directory: directory ?? null,
  });
}

/**
 * ĐỌC NHẬT KÝ QUAY .XLSX qua Rust (`read_log_xlsx`, calamine).
 *
 * Trả về các hàng của SHEET ĐẦU, mọi ô đã thành CHUỖI đúng như Excel «Lưu thành CSV» sẽ ghi (số
 * nguyên không `.0`, giờ dạng `H:MM:SS`) — để phần còn lại của importer đi ĐÚNG đường `parseCsv`
 * + schema cột như một file .csv, không có nhánh xử lý thứ hai.
 *
 * Nhận ĐƯỜNG DẪN hoặc BYTE: `<input type="file">` trong webview KHÔNG lộ đường dẫn, nên
 * importer đưa byte; picker native (có đường) thì đưa đường. Một lệnh, hai cửa, cùng một bộ
 * chuyển ô — không có bản chép thứ hai ở phía TS.
 */
export async function docXlsx(nguon: string | Uint8Array): Promise<string[][]> {
  const { invoke } = await tauri();
  return typeof nguon === 'string'
    ? invoke<string[][]>('read_log_xlsx', { path: nguon, bytes: null })
    : invoke<string[][]>('read_log_xlsx', { path: null, bytes: Array.from(nguon) });
}

function joinPath(dir: string, name: string): string {
  if (!dir) return name;
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.endsWith(sep) ? `${dir}${name}` : `${dir}${sep}${name}`;
}

function describeError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  return 'Unknown FFmpeg error';
}
