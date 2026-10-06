/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * BẢN DỰNG SẴN CỦA CLIP RAMP (26/09, làn F) — khung xem phát clip có ĐƯỜNG tốc độ ở 1× trên một file đã retime
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * GỐC BỆNH (đo trên bản cài, `check:cut:tocdo:ramp:app`): khung xem phát clip ramp bằng cách đổi `playbackRate` của thẻ
 * <video> theo đường. Mỗi cú gán VẮT QUA 2× làm AVFoundation đứng ~95–104 ms (JS không sửa được), và ở > 2× WebKit không
 * giao khung nào qua rVFC (3× hằng: 0 khung / 1,5 s). Vòng kín của 3.2 chỉ trả lại GIỜ sau cú đứng (tempo nhích ≤ 12 %),
 * không trả lại HÌNH. Không lượng tử/neo nào gỡ được: cú đứng là giá của chính phép đổi nấc.
 *
 * ĐƯỜNG THAY: dựng sẵn ĐÚNG đoạn nguồn của clip qua CHÍNH chuỗi retime của lượt xuất — `setpts` của đường
 * (`bieuThucGiayRaDuong`) cho hình, `chuoiAtempoDuong` (giữ cao độ, mồi siêu âm, lệnh tempo) cho tiếng — thành một file
 * tốc độ HẰNG 1×. Khung xem coi file ấy là MỘT NGUỒN ẢO: clip ramp thành clip 1× của nguồn ảo (`phatQuaBanDung`), nên
 * cả bộ máy khe rỗi / mối nối / thước đọc đồng hồ thẻ chạy y như với mọi clip 1× — không một cú đổi `playbackRate` nào,
 * không vắt 2×, không vòng kín. Xem thử và file ra dùng một chuỗi lọc ⇒ không lệch nhau.
 *
 * LUẬT CỦA BẢN DỰNG (điều kiện của brief, mỗi điều một chỗ):
 *   · KHOÁ VÔ HIỆU (`khoaBanDung`): đường dẫn + cỡ + URL nguồn, đoạn nguồn, đường, fps. Đổi bất kỳ ⇒ bản cũ bị huỷ/xoá,
 *     clip rơi về đường cũ tới khi bản mới xong. Dời clip trên thước KHÔNG đổi khoá (nội dung không đổi).
 *   · HUỶ: lượt đang dựng của khoá cũ nhận `cancel_cut`; kết quả về muộn của khoá cũ bị bỏ và file bị xoá.
 *   · CHẶN DUNG LƯỢNG: ≤ `TRAN_BAN` bản cùng lúc, clip ≤ `TRAN_GIAY_RA` s trên thước, cạnh dài ≤ `CANH_DAI` px; file nằm
 *     trong sân tiếng của tiến trình (`stage_tieng_dir` — sống suốt phiên, `discard_staged_tieng` xoá từng file, đóng dự
 *     án/thoát app quét cả sân: `boHetBanDung` cùng chỗ).
 *   · TRẠNG THÁI THẬT: `trangThaiBanDung` = `dang` | `xong` | `hong`; chưa `xong` ⇒ khung xem phát đường cũ (đổi nấc
 *     `playbackRate`) — không đợi, không giả.
 *   · KHÔNG DỰNG (đường cũ): đường không vượt 2× (`vuot2x`), clip giữ khung đầu/cuối, nguồn HDR/10-bit (bản 8-bit không
 *     tone-map sẽ lệch màu), bản web.
 */
import type { VideoSegment } from '../types';
import type { SourceEntry } from '../store/sources';
import { sourceOf } from '../store/sources';
import { giayGiuCuoi, giayGiuDau } from '../core/giuKhung';
import { doDaiDoanNguon, exactTimelineDuration } from '../core/segmentQueries';
import { bieuThucGiayRaDuong, chuoiAtempoDuong, type DiemTocDo } from '../core/tocDo';
import { toFFmpegTime } from '../core/timecode';

/** Tiền tố id của nguồn ảo — `sourceId` của clip ramp khi khung xem phát bản dựng sẵn. */
export const TIEN_TO_BAN_DUNG = 'bdr:';
/** ponytail: trần cứng 6 bản / 60 s mỗi clip; ưu tiên theo thứ tự thước — cần hơn thì LRU theo đầu đọc. */
const TRAN_BAN = 6;
const TRAN_GIAY_RA = 60;
const CANH_DAI = 1920;
/** Gộp các lần sửa liền tay (kéo chấm, phím mũi tên) thành một lượt dựng. */
const TRE_DUNG_MS = 350;
/** Đổi chuỗi lọc/mã hoá ⇒ tăng số này: mọi khoá cũ vô hiệu. */
const PHIEN_BAN_DUNG = 1;

export type TrangThaiBanDung = 'dang' | 'xong' | 'hong';

interface Ban {
  segId: string;
  khoa: string;
  trangThai: TrangThaiBanDung;
  taskId: string;
  path: string;
  /** Bề dài footage trên thước (= bề dài clip nguồn ảo, 1×). */
  dai: number;
  /** Nguồn ảo khi `xong`. */
  entry: SourceEntry | null;
  loi?: string;
  msDung?: number;
}

const ban = new Map<string, Ban>();
let phien = 0;
let dem = 0;
let tatDung = false;
const nghe = new Set<() => void>();
function bao(): void {
  phien += 1;
  for (const f of nghe) f();
}
export function dangKyBanDung(f: () => void): () => void {
  nghe.add(f);
  return () => { nghe.delete(f); };
}
export function phienBanDung(): number {
  return phien;
}
export function trangThaiBanDung(segId: string): TrangThaiBanDung | null {
  return ban.get(segId)?.trangThai ?? null;
}
/** Tự kiểm: tắt/bật việc DÙNG bản dựng (lượt dựng vẫn chạy) — A/B «đường cũ» ↔ «bản dựng» trong cùng một lượt đo. */
export function datDungBanDung(bat: boolean): void {
  if (tatDung === !bat) return;
  tatDung = !bat;
  bao();
}

const hdr = (entry: SourceEntry): boolean => {
  const v = entry.probe?.video;
  return /arib-std-b67|smpte2084/.test(v?.colorTransfer ?? '') || (v?.bitDepth ?? 8) > 8;
};

/**
 * Đường VƯỢT 2× — chỉ những đường ấy đi bản dựng. Đường ≤ 2× thì đường cũ trình khung đủ (rVFC chạy, nấc thường 3 ms) còn bản
 * dựng lại đổi mối nối LIỀN NGUỒN kề nó (clip tách đôi rồi ramp nửa sau) thành một cú lật khe ~0,1 s (lượt native 26/09: mối
 * nối bản dựng → B bước trễ 82–165 ms). Dùng bản dựng đúng chỗ AVFoundation không trình được.
 */
export const vuot2x = (duong: readonly DiemTocDo[]): boolean => duong.some((p) => p.v > 2);

/** Khoá vô hiệu của bản dựng — `null` = clip không đi bản dựng (đường cũ). */
export function khoaBanDung(seg: VideoSegment, entry: SourceEntry | null): string | null {
  const duong = seg.tocDo?.duong;
  if (!duong || !vuot2x(duong) || seg.isSource || seg.isGroup || !entry?.url || entry.ref.path.startsWith('web:')) return null;
  if (giayGiuDau(seg) > 0 || giayGiuCuoi(seg) > 0 || hdr(entry)) return null;
  if (!(exactTimelineDuration(seg) <= TRAN_GIAY_RA)) return null;
  return JSON.stringify([PHIEN_BAN_DUNG, entry.ref.path, entry.ref.sizeBytes, entry.url, seg.startTime, seg.endTime, duong, entry.probe?.video?.fps ?? null]);
}

/**
 * ARGV của bản dựng: đoạn nguồn [start, start + S) → retime theo đường (hình `setpts`, tiếng `atempo` — CHÍNH hai hàm
 * của `ffmpegArgs.ts`) → fps nguồn (khung đều, 1×) → cạnh dài ≤ `CANH_DAI`. Nhóm khung nhỏ (½ giây) để seek trong bản dựng
 * rẻ. `-t` = bề dài trên thước: khung nguồn quá đuôi được `setpts` ngoại suy rồi bị cắt ở đây, như lượt xuất.
 */
export function buildBanDungRampArgs(r: {
  inputPath: string; outputPath: string; start: number; S: number; dai: number;
  duong: readonly DiemTocDo[]; fps: number; coTieng: boolean;
}): string[] {
  const fps = Number(r.fps.toFixed(6));
  const hinh = `[0:v]setpts=PTS-STARTPTS,setpts='(${bieuThucGiayRaDuong(r.duong, r.S)})/TB',fps=${fps},`
    + `scale=w='min(${CANH_DAI},iw)':h='min(${CANH_DAI},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p[v]`;
  const tieng = r.coTieng ? `;[0:a]${['asetpts=PTS-STARTPTS', ...chuoiAtempoDuong(r.duong, r.S)].join(',')}[a]` : '';
  return [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-ss', toFFmpegTime(Math.max(0, r.start)), '-i', r.inputPath,
    '-filter_complex', hinh + tieng,
    '-map', '[v]', ...(r.coTieng ? ['-map', '[a]'] : []),
    '-t', toFFmpegTime(r.dai),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-g', String(Math.max(1, Math.round(fps / 2))),
    ...(r.coTieng ? ['-c:a', 'aac', '-b:a', '192k'] : ['-an']),
    '-movflags', '+faststart', r.outputPath,
  ];
}

/* ── Nguồn ảo cho khung xem ──────────────────────────────────────────────────────────────────── */

let nho: { segments: readonly VideoSegment[]; sources: readonly SourceEntry[]; phien: number; kq: { segments: VideoSegment[]; sources: SourceEntry[] } } | null = null;

/**
 * Mảng clip + nguồn MÀ KHUNG XEM PHÁT: clip ramp có bản dựng `xong` (đúng khoá) ⇒ clip 1× của nguồn ảo, cùng id, cùng chỗ
 * và bề dài trên thước. Không bản nào dùng được ⇒ trả CHÍNH hai mảng vào (dự án không ramp: không tốn gì, không đổi gì).
 */
export function phatQuaBanDung(segments: VideoSegment[], sources: SourceEntry[]): { segments: VideoSegment[]; sources: SourceEntry[] } {
  if (nho && nho.segments === segments && nho.sources === sources && nho.phien === phien) return nho.kq;
  let kq = { segments, sources };
  if (!tatDung && ban.size > 0) {
    const ao: SourceEntry[] = [];
    const moi = segments.map((s) => {
      const b = ban.get(s.id);
      if (!b || b.trangThai !== 'xong' || !b.entry || khoaBanDung(s, sourceOf(sources, s)) !== b.khoa) return s;
      ao.push(b.entry);
      return { ...s, sourceId: b.entry.id, startTime: 0, endTime: b.dai, tocDo: undefined };
    });
    if (ao.length > 0) kq = { segments: moi, sources: [...sources, ...ao] };
  }
  nho = { segments, sources, phien, kq };
  return kq;
}

/** Nguồn ảo theo id (cho `setPreviewSource` của store). */
export function nguonBanDung(id: string): SourceEntry | null {
  if (!id.startsWith(TIEN_TO_BAN_DUNG)) return null;
  const b = ban.get(id.slice(TIEN_TO_BAN_DUNG.length));
  return b?.trangThai === 'xong' ? b.entry : null;
}

/** Tự kiểm: khung `mt` trên thẻ `url` là của bản dựng nào ⇒ giây thước (tuyến tính). */
export function thuocCuaProxy(url: string, mt: number, segments?: readonly VideoSegment[]): { tl: number; clip: string } | null {
  if (!url) return null;
  const u = decodeURIComponent(url);
  for (const b of ban.values()) {
    if (!b.entry?.url || decodeURIComponent(b.entry.url) !== u) continue;
    const s = segments?.find((x) => x.id === b.segId);
    return s ? { tl: s.timelineStart + mt, clip: b.segId } : null;
  }
  return null;
}

/* ── Dựng / huỷ ──────────────────────────────────────────────────────────────────────────────── */

type Core = typeof import('@tauri-apps/api/core');
const core = (): Promise<Core> => import(/* @vite-ignore */ '@tauri-apps/api/core');
const coTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function xoa(b: Ban): void {
  if (b.trangThai === 'dang') void core().then((c) => c.invoke('cancel_cut', { taskId: b.taskId })).catch(() => {});
  if (b.path) void core().then((c) => c.invoke('discard_staged_tieng', { path: b.path })).catch(() => {});
}

let hen: ReturnType<typeof setTimeout> | null = null;
let cho: { segments: VideoSegment[]; sources: SourceEntry[] } | null = null;
let dangChay = false;

/** Đối chiếu clip ramp hiện có với sổ bản dựng (gộp `TRE_DUNG_MS`): huỷ bản lạc khoá, xếp lượt dựng bản thiếu. */
export function dongBoBanDung(segments: VideoSegment[], sources: SourceEntry[]): void {
  if (!coTauri()) return;
  cho = { segments, sources };
  if (hen) clearTimeout(hen);
  hen = setTimeout(() => { hen = null; doiChieu(); }, TRE_DUNG_MS);
}

function canDung(): Map<string, { seg: VideoSegment; entry: SourceEntry; khoa: string }> {
  const can = new Map<string, { seg: VideoSegment; entry: SourceEntry; khoa: string }>();
  if (!cho) return can;
  for (const seg of cho.segments) {
    if (can.size >= TRAN_BAN) break;
    const entry = sourceOf(cho.sources, seg);
    const khoa = entry ? khoaBanDung(seg, entry) : null;
    if (entry && khoa) can.set(seg.id, { seg, entry, khoa });
  }
  return can;
}

function doiChieu(): void {
  const can = canDung();
  let doi = false;
  for (const [id, b] of ban) {
    if (can.get(id)?.khoa === b.khoa) continue;
    ban.delete(id);
    xoa(b);
    doi = true;
  }
  if (doi) bao();
  void chayLuot();
}

async function chayLuot(): Promise<void> {
  if (dangChay) return;
  dangChay = true;
  try {
    for (;;) {
      const viec = [...canDung().values()].find((c) => !ban.has(c.seg.id));
      if (!viec) return;
      await dung(viec.seg, viec.entry, viec.khoa);
    }
  } finally {
    dangChay = false;
  }
}

async function dung(seg: VideoSegment, entry: SourceEntry, khoa: string): Promise<void> {
  const duong = seg.tocDo?.duong;
  if (!duong) return;
  const b: Ban = { segId: seg.id, khoa, trangThai: 'dang', taskId: `ban-dung-ramp-${++dem}`, path: '', dai: exactTimelineDuration(seg), entry: null };
  ban.set(seg.id, b);
  bao();
  const t0 = performance.now();
  try {
    const c = await core();
    const san = await c.invoke<string>('stage_tieng_dir');
    if (ban.get(seg.id) !== b) return;
    b.path = `${san.replace(/[\\/]+$/, '')}/${b.taskId}.mp4`;
    await c.invoke<number>('run_cut', {
      taskId: b.taskId,
      args: buildBanDungRampArgs({
        inputPath: entry.ref.path, outputPath: b.path, start: seg.startTime, S: doDaiDoanNguon(seg), dai: b.dai,
        duong, fps: entry.probe?.video?.fps || 30, coTieng: !!entry.probe?.audio,
      }),
    });
    if (ban.get(seg.id) !== b) return;   // khoá đổi giữa lượt — `doiChieu` đã huỷ/xoá
    const probe = entry.probe ? { ...entry.probe, durationSec: b.dai, startTimeSec: 0 } : null;
    b.entry = { id: TIEN_TO_BAN_DUNG + seg.id, ref: { ...entry.ref, path: b.path }, probe, url: c.convertFileSrc(b.path) };
    b.trangThai = 'xong';
    b.msDung = Math.round(performance.now() - t0);
  } catch (e) {
    if (ban.get(seg.id) !== b) return;
    b.trangThai = 'hong';
    b.loi = String(e).slice(0, 200);
  } finally {
    // Lạc khoá giữa lượt (`doiChieu` đã rút khỏi sổ): file — nếu kịp ghi — là của không ai.
    if (ban.get(seg.id) !== b && b.path) void core().then((c) => c.invoke('discard_staged_tieng', { path: b.path })).catch(() => {});
  }
  bao();
}

/** Tự kiểm: ms dựng + lỗi của bản dựng một clip. */
export function soBanDung(segId: string): { trangThai: TrangThaiBanDung; msDung?: number; loi?: string } | null {
  const b = ban.get(segId);
  return b ? { trangThai: b.trangThai, msDung: b.msDung, loi: b.loi } : null;
}

/** Đóng dự án / `clearAll` (cùng lúc sân tiếng bị quét): bỏ hết — huỷ lượt đang dựng, quên mọi bản. */
export function boHetBanDung(): void {
  if (hen) { clearTimeout(hen); hen = null; }
  cho = null;
  if (ban.size === 0) return;
  for (const b of ban.values()) if (b.trangThai === 'dang') void core().then((c) => c.invoke('cancel_cut', { taskId: b.taskId })).catch(() => {});
  ban.clear();
  bao();
}

/** GATE (`check:cut:tocdo:ramp` §M/L8): ghi một bản `xong` như `dung` ghi — không ffmpeg, không Tauri. */
export function __banDungXongThu(seg: VideoSegment, entry: SourceEntry, url: string): void {
  const khoa = khoaBanDung(seg, entry);
  if (!khoa) throw new Error(`clip ${seg.id} không đi bản dựng`);
  const dai = exactTimelineDuration(seg);
  const path = `ban-dung-thu-${seg.id}.mp4`; // tên trần: bản thử không chạm đĩa (không nền nào có «/tmp»)
  ban.set(seg.id, {
    segId: seg.id, khoa, trangThai: 'xong', taskId: `thu-${seg.id}`, path, dai,
    entry: { id: TIEN_TO_BAN_DUNG + seg.id, ref: { ...entry.ref, path }, probe: entry.probe ? { ...entry.probe, durationSec: dai, startTimeSec: 0 } : null, url },
  });
  bao();
}
