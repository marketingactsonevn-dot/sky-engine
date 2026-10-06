/**
 * GATE THỨ TỰ CHỒNG LỚP PHỦ — `npm run check:cut:zorder` (HM-FC-01 · HM-KT-02 · HM-KT-24).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖI GATE NÀY SINH RA ĐỂ BỊT — đo bằng render thật trước khi sửa, không phải đọc mã
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khung xem vẽ chữ · ảnh · B-roll trong MỘT vòng theo thứ tự mảng `state.overlays` (phần tử sau
 * đè phần tử trước). Đường xuất thì chẻ lớp phủ theo HỌ rồi ghép cố định chữ → ảnh → B-roll, nên
 * ca thường ngày nhất của bàn dựng — thả B-roll trước, gõ tên dâu rể SAU — cho khung xem chữ nằm
 * trên còn file giao khách thì B-roll che mất chữ. Không exit code nào khác 0.
 *
 * ĐƯỜNG ĐI — mỗi khúc là mã production, cùng khuôn `verify-render-that.ts`:
 *   store thật → planBulkExport → rasterisePlanCaptions (máy nung tiêm: khối TRẮNG đặc) →
 *   toCutTasks → argv (gương engine/native.ts) → ffmpeg SIDECAR → đọc pixel vùng chồng.
 *
 * NĂM KHỐI:
 *   A · RENDER THẬT — ba cặp họ (B-roll/chữ · ảnh/chữ · B-roll/ảnh) × hai thứ tự mảng, cộng ca ba
 *       lớp và ca lớp hiệu chỉnh. Màu vùng chồng phải là màu của lớp ĐỨNG SAU CÙNG trong mảng —
 *       đúng luật vẽ của khung xem. Đối chứng dương: đảo mảng thì màu vùng chồng phải đảo theo.
 *       Trên mã trước 24/09 khối này ĐỎ 7 phép (4 ca ngược họ + 3 cặp đảo không đảo màu).
 *   B · IDENTITY — mảng đã xếp theo họ (hay chỉ một họ) ⇒ add-in KHÔNG mang `thuTu`, argv trùng
 *       từng byte; mảng ngược họ ⇒ chỉ THỨ TỰ mắt `overlay` đổi, danh sách `-i` và tập mắt lọc y nguyên.
 *   C · CON DẤU (HM-KT-24) — đổi thứ tự hai lớp ĐÈ NHAU ⇒ con dấu khác; không đè nhau ⇒ y nguyên.
 *   D · DÂY DẪN — khung xem, đường xuất và con dấu cùng gọi `core/thuTuLop.ts` (soi mã nguồn: `tsc`
 *       không bắt được một vòng vẽ quay về duyệt mảng trần).
 *   E · NHÓM GỘP — mảnh của nhóm gộp đi qua cùng `planAddIns`: render mảnh thật bằng argv của
 *       `duToanNhomGop` (đúng bộ dựng app dùng), chữ vẫn nằm trên B-roll ở cả hai mảnh.
 *
 * Chạy: npm run check:cut:zorder   (cần sidecar ffmpeg/ffprobe; thiếu thì lui như render-that)
 */

/* `__TAURI_INTERNALS__` phải có TRƯỚC khi nạp engine — `isDesktop` tính lúc import; thiếu nó
   resolveClipAddIns từ chối caption. Cùng khuôn verify-render-that. */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import type { ExportSourceEntry } from '../../src/cut/services/mediaExportService';
import type { RasterisedCaptions } from '../../src/cut/services/textRender';
import type { CutTask, TextAddIn } from '../../src/cut/engine';
import type { HwEncoder } from '../../src/cut/engine/ffmpegArgs';
import type { ProbeResult } from '../../src/cut/core/types';
import type { OverlayItem, VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failures.push(ten); console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};

/* Khổ nhỏ cho nhanh: bốn lần render mỗi giây máy vẫn còn dư. */
const W = 640;
const H = 360;
const MAU = { nen: [128, 128, 128], chu: [255, 255, 255], anh: [0, 0, 255], broll: [255, 0, 0] } as const;
type TenMau = keyof typeof MAU;
function tenMau(r: number, g: number, b: number): TenMau {
  let ten: TenMau = 'nen';
  let min = Infinity;
  for (const [k, [rr, gg, bb]] of Object.entries(MAU) as Array<[TenMau, readonly number[]]>) {
    const d = (r - rr) ** 2 + (g - gg) ** 2 + (b - bb) ** 2;
    if (d < min) { min = d; ten = k; }
  }
  return ten;
}
const HO_MAU: Record<'text' | 'image' | 'video', TenMau> = { text: 'chu', image: 'anh', video: 'broll' };

/** PNG đặc màu — qua rawvideo để gate không cần thư viện ảnh (khuôn render-that). */
async function solidPng(path: string, w: number, h: number, rgba: [number, number, number, number]) {
  const buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i += 1) buf.set(rgba, i * 4);
  const raw = `${path}.raw`;
  writeFileSync(raw, buf);
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', raw, '-frames:v', '1', path]);
  rmSync(raw);
}

async function mauTai(file: string, t: number, x: number, y: number): Promise<TenMau> {
  const { stdout } = (await run(FFMPEG,
    ['-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1',
      '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { encoding: 'buffer' } as never)) as unknown as { stdout: Buffer };
  return tenMau(stdout[0], stdout[1], stdout[2]);
}

async function main(): Promise<void> {
  console.log('\n═══ THỨ TỰ CHỒNG LỚP PHỦ: khung xem ≡ file ra ≡ con dấu\n');
  // Ba khối thuần chạy trước — không cần sidecar, máy nào cũng phải xanh.
  await thuanKhoiB();
  await thuanKhoiC();
  thuanKhoiD();

  if (!existsSync(FFMPEG)) {
    console.log('  ⊘ bỏ qua: chưa có sidecar ffmpeg');
    return;
  }
  const { stdout: encoders } = await run(FFMPEG, ['-hide_banner', '-encoders'], { maxBuffer: 16 * 1024 * 1024 });
  if (!encoders.includes('h264_videotoolbox') && !encoders.includes('libx264')) {
    console.log('  ⊘ bỏ qua: sidecar không có encoder H.264 nào');
    return;
  }
  const hwEncoder: HwEncoder | null = encoders.includes('h264_videotoolbox') ? 'h264_videotoolbox' : null;
  const encodeV = hwEncoder ? ['-c:v', hwEncoder, '-q:v', '60'] : ['-c:v', 'libx264', '-crf', '18'];

  const work = mkdtempSync(join(tmpdir(), 'sky-zorder-'));
  const outDir = join(work, 'clips');
  mkdirSync(outDir);
  try {
    await renderThat(work, outDir, hwEncoder, encodeV);
    await nhomGop(work, hwEncoder);
  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string }).stderr ?? (e as Error)?.stack ?? e).slice(0, 800));
  }
  if (failures.length === 0) rmSync(work, { recursive: true, force: true });
  else console.log(`  (giữ thư mục tạm để mổ: ${work})`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · RENDER THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function renderThat(work: string, outDir: string, hwEncoder: HwEncoder | null, encodeV: string[]): Promise<void> {
  console.log('─── A · Render thật: store → plan → argv production → sidecar → pixel vùng chồng');

  // Nền xám 4 s có tiếng (nhánh tiếng của mọi clip thật), B-roll ĐỎ đặc, ảnh LAM đặc.
  const nen = join(work, 'nen.mp4');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `color=c=0x808080:s=${W}x${H}:r=30:d=4`,
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    ...encodeV, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nen]);
  const broll = join(work, 'broll-do.mp4');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `color=c=red:s=${W}x${H}:r=30:d=4`, ...encodeV, '-pix_fmt', 'yuv420p', broll]);
  const anh = join(work, 'anh-lam.png');
  await solidPng(anh, 100, 100, [0, 0, 255, 255]);

  const { parseProbeOutput, buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { buildProbeArgs } = await import('./ffprobe-gate');
  const { stdout: probeText } = await run(FFPROBE, buildProbeArgs(nen), { maxBuffer: 16 * 1024 * 1024 });
  const probe = parseProbeOutput(probeText) as ProbeResult;
  check(`probe sidecar đọc được nền ${W}×${H}`, probe?.video?.width === W && probe?.video?.height === H);

  const { useStore } = await import('../../src/cut/store/useStore');
  const { planBulkExport, rasterisePlanCaptions, toCutTasks } = await import('../../src/cut/services/mediaExportService');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: outDir, container: 'mp4' as const, encoder: 'h264' as const, overwrite: true };

  /* MÁY NUNG TIÊM — khối TRẮNG đặc 200×80: glyph là việc của webview, còn ở đây chỉ cần «chữ
     nằm ở đâu trong chồng lớp». Cùng khe tiêm mà render-that và caption-scale dùng. */
  const pngChu = join(work, 'chu-trang.png');
  await solidPng(pngChu, 200, 80, [255, 255, 255, 255]);
  const fakeRasterise = async (items: readonly TextAddIn[]): Promise<RasterisedCaptions> =>
    ({ captions: items.map((item) => ({ ...item, pngPath: pngChu })), notes: [] });

  const lop = {
    text: (id: string): OverlayItem => ({ id, type: 'text', text: 'Cô dâu & Chú rể', startTime: 0.2, duration: 1.6,
      positionX: 50, positionY: 50, fontSize: 40, opacity: 1, pill: false } as OverlayItem),
    image: (id: string): OverlayItem => ({ id, type: 'image', sourcePath: anh, startTime: 0.2, duration: 1.6,
      positionX: 50, positionY: 50, opacity: 1 } as unknown as OverlayItem),
    video: (id: string): OverlayItem => ({ id, type: 'video', sourcePath: broll, startTime: 0.2, duration: 1.6,
      positionX: 50, positionY: 50, opacity: 1 } as unknown as OverlayItem),
    /* Lớp hiệu chỉnh phơi sáng mạnh — nó nhuộm HÌNH NỀN, không nhuộm lớp phủ nào, ở cả hai đầu. */
    adjust: (id: string): OverlayItem => ({ id, type: 'adjust', startTime: 0.2, duration: 1.6,
      positionX: 50, positionY: 50, opacity: 1, mau: { phoiSang: 60 } } as unknown as OverlayItem),
  };

  /** Dựng dự án một clip [0,2) mang đúng `mang` lớp phủ theo đúng thứ tự thêm, render, trả file ra. */
  let soLan = 0;
  const dungVaRender = async (mang: OverlayItem[]): Promise<{ file: string; argv: string[] }> => {
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef({ path: nen, name: 'nen.mp4', sizeBytes: 1 });
    st.setProbe(probe);
    st.loadSourceClip('nen.mp4', 4);
    const bar = useStore.getState().segments.find((x) => x.isSource)!;
    useStore.getState().splitSegmentAt(bar.id, 2);
    const clip1 = useStore.getState().segments.find((x) => !x.isSource && x.timelineStart === 0)!;
    // Thêm THEO ĐÚNG THỨ TỰ người dựng bấm: phần tử đầu thêm trước, nằm dưới.
    for (const ov of mang) {
      useStore.getState().addOverlay(ov);
      useStore.getState().attachOverlayToSegment(clip1.id, ov.id);
    }
    const s = useStore.getState();
    const sources: ExportSourceEntry[] = s.sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe }));
    const req = {
      source: s.sourceRef ?? sources[0]?.ref, segments: s.segments, settings,
      probe, sources,
      addIns: { overlays: s.overlays, musicTracks: s.musicTracks },
    } as never;
    const plan = planBulkExport(req);
    const segmentById = new Map((s.segments as VideoSegment[]).map((x) => [x.id, x]));
    await rasterisePlanCaptions(plan, segmentById, settings.mode, H, fakeRasterise);
    const task = toCutTasks(plan).find((t: CutTask) => t.id === clip1.id)!;
    soLan += 1;
    // GƯƠNG engine/native.ts `cutRequest` — cùng phép ánh xạ mà render-that chép.
    const argv = buildCutArgs({
      inputPath: task.inputPath ?? nen,
      outputPath: join(outDir, `ca-${soLan}-${task.outputName}`),
      start: task.start, end: task.end, mode: task.mode, settings,
      probe: task.probe !== undefined ? task.probe : probe,
      addIns: task.addIns, hwEncoder,
    });
    await run(FFMPEG, argv, { maxBuffer: 64 * 1024 * 1024 });
    return { file: argv[argv.length - 1], argv };
  };

  /** Màu mà KHUNG XEM vẽ ở vùng chồng: lớp chữ/ảnh/B-roll đứng SAU CÙNG trong mảng (vòng vẽ VideoPlayer). */
  const mongKhungXem = (mang: OverlayItem[]): TenMau => {
    const tren = [...mang].reverse().find((o) => o.type === 'text' || o.type === 'image' || o.type === 'video');
    return tren ? HO_MAU[tren.type as 'text' | 'image' | 'video'] : 'nen';
  };

  const cacCa: Array<{ ten: string; mang: OverlayItem[] }> = [
    { ten: '[B-roll, chữ] — thả B-roll trước, gõ chữ sau (ca thường ngày)', mang: [lop.video('br'), lop.text('ch')] },
    { ten: '[chữ, B-roll] — đảo mảng (đối chứng dương)', mang: [lop.text('ch'), lop.video('br')] },
    { ten: '[ảnh, chữ]', mang: [lop.image('an'), lop.text('ch')] },
    { ten: '[chữ, ảnh] — đảo mảng', mang: [lop.text('ch'), lop.image('an')] },
    { ten: '[B-roll, ảnh] — logo đặt trên B-roll', mang: [lop.video('br'), lop.image('an')] },
    { ten: '[ảnh, B-roll] — đảo mảng', mang: [lop.image('an'), lop.video('br')] },
    { ten: '[B-roll, ảnh, chữ] — ba lớp, ngược hẳn thứ tự họ', mang: [lop.video('br'), lop.image('an'), lop.text('ch')] },
    { ten: '[chữ, ảnh, B-roll] — ba lớp, trùng thứ tự họ', mang: [lop.text('ch'), lop.image('an'), lop.video('br')] },
  ];
  const ketQua: Array<{ ten: string; mong: TenMau; ra: TenMau }> = [];
  for (const ca of cacCa) {
    const { file } = await dungVaRender(ca.mang);
    const ra = await mauTai(file, 1.0, W / 2, H / 2);
    const mong = mongKhungXem(ca.mang);
    ketQua.push({ ten: ca.ten, mong, ra });
    check(`${ca.ten}: vùng chồng = ${mong} như khung xem (file ra: ${ra})`, ra === mong, `file ra ${ra}, khung xem ${mong}`);
  }
  // Đối chứng dương: từng cặp đảo mảng phải ĐẢO màu vùng chồng. Không đảo ⇒ exporter không đọc thứ tự mảng.
  for (let i = 0; i < 6; i += 2) {
    const a = ketQua[i];
    const b = ketQua[i + 1];
    check(`đảo mảng ⇒ màu vùng chồng đảo (${a.ra} ↔ ${b.ra})`, a.ra !== b.ra, `${a.ten}: ${a.ra} · ${b.ten}: ${b.ra}`);
  }

  /* LỚP HIỆU CHỈNH vs B-ROLL (HM-KT-02 «chưa kiểm được»): lớp hiệu chỉnh đứng TRƯỚC `ass=` và mọi
     overlay ở đường xuất, và ở canvas MÀU dưới canvas lớp phủ ở khung xem — nên dù đứng đâu trong
     mảng nó cũng KHÔNG nhuộm B-roll. Đo cả hai thứ tự: tâm vẫn đỏ; góc (nền) sáng hơn xám gốc. */
  for (const mang of [[lop.video('br'), lop.adjust('dc')], [lop.adjust('dc'), lop.video('br')]]) {
    const { file } = await dungVaRender(mang);
    const tam = await mauTai(file, 1.0, W / 2, H / 2);
    const { stdout: goc } = (await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', '1.000', '-i', file, '-frames:v', '1',
      '-vf', 'format=rgb24,crop=1:1:20:20', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' } as never)) as unknown as { stdout: Buffer };
    const thuTu = mang.map((o) => o.type).join(', ');
    check(`[${thuTu}]: lớp hiệu chỉnh KHÔNG nhuộm B-roll (tâm ${tam}) nhưng có nhuộm nền (góc R=${goc[0]} > 150)`,
      tam === 'broll' && goc[0] > 150, `tâm ${tam}, góc ${goc[0]}`);
  }
  useStore.getState().clearAll();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · IDENTITY — mảng xếp sẵn theo họ không trả một byte nào cho tính năng này
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function thuanKhoiB(): Promise<void> {
  console.log('─── B · Identity: hình dạng add-in và argv khi mảng đã xếp theo họ');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');

  const seg = { id: 'c1', tag: 'c1', startTime: 0, endTime: 4, timelineStart: 0, isRetained: true, overlayIds: [] as string[], musicIds: [] } as unknown as VideoSegment;
  const ov = (id: string, type: 'text' | 'image' | 'video'): OverlayItem => ({
    id, type, startTime: 0.5, duration: 2, positionX: 50, positionY: 50, opacity: 1,
    ...(type === 'text' ? { text: id, fontSize: 40 } : { sourcePath: `/tmp/${id}.${type === 'image' ? 'png' : 'mp4'}` }),
  } as unknown as OverlayItem);
  const addInsCua = (mang: OverlayItem[], ganTheoSoHuu?: string[]) => resolveClipAddIns(
    ganTheoSoHuu ? { ...seg, overlayIds: ganTheoSoHuu } : seg,
    ganTheoSoHuu
      ? { overlays: mang, musicTracks: [] }
      : { overlays: mang, musicTracks: [], attachedOverlayIds: new Set(mang.map((o) => o.id)), attachedMusicIds: new Set() },
  ).addIns!;
  const coThuTu = (a: ReturnType<typeof addInsCua>) =>
    [...(a.text ?? []), ...(a.images ?? []), ...(a.videos ?? [])].some((x) => 'thuTu' in x);

  check('[chữ, ảnh, B-roll] (trùng thứ tự họ) ⇒ không add-in nào mang `thuTu`',
    !coThuTu(addInsCua([ov('t', 'text'), ov('i', 'image'), ov('v', 'video')])));
  check('[ảnh, ảnh] (một họ) ⇒ không mang `thuTu`', !coThuTu(addInsCua([ov('i1', 'image'), ov('i2', 'image')])));
  check('[chữ, chữ, B-roll, B-roll] ⇒ không mang `thuTu`',
    !coThuTu(addInsCua([ov('t1', 'text'), ov('t2', 'text'), ov('v1', 'video'), ov('v2', 'video')])));
  const nguoc = addInsCua([ov('v', 'video'), ov('t', 'text')]);
  check('[B-roll, chữ] ⇒ B-roll hạng 0, chữ hạng 1', nguoc.videos?.[0].thuTu === 0 && nguoc.text?.[0].thuTu === 1,
    JSON.stringify({ v: nguoc.videos?.[0].thuTu, t: nguoc.text?.[0].thuTu }));
  const kep = addInsCua([ov('i1', 'image'), ov('t', 'text'), ov('i2', 'image')]);
  check('[ảnh, chữ, ảnh] ⇒ hạng 0 · 1 · 2 đúng thứ tự mảng (chữ kẹp giữa hai ảnh)',
    kep.images?.[0].thuTu === 0 && kep.text?.[0].thuTu === 1 && kep.images?.[1].thuTu === 2,
    JSON.stringify([kep.images?.map((x) => x.thuTu), kep.text?.map((x) => x.thuTu)]));
  /* Đường không có tập «đã gắn» (gọi thẳng, luật sở hữu): `overlayIds` ghi [chữ, B-roll] nhưng MẢNG
     là [B-roll, chữ] — thứ tự chồng vẫn là thứ tự mảng, không phải thứ tự bấm gắn. */
  const soHuu = addInsCua([ov('v', 'video'), ov('t', 'text')], ['t', 'v']);
  check('luật sở hữu (overlayIds [chữ, B-roll], mảng [B-roll, chữ]) ⇒ thứ tự MẢNG thắng',
    soHuu.videos?.[0].thuTu === 0 && soHuu.text?.[0].thuTu === 1, JSON.stringify({ v: soHuu.videos?.[0].thuTu, t: soHuu.text?.[0].thuTu }));

  // ARGV: cùng request, có/không `thuTu` theo đúng thứ tự họ ⇒ trùng từng byte (vòng ghép mới in
  // đúng chuỗi của ba vòng `forEach` cũ).
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp', container: 'mp4' as const, encoder: 'h264' as const };
  const T = { text: 'x', pngPath: '/tmp/t.png', startSec: 0, endSec: 2, positionX: 50, positionY: 30, fontSize: 24, color: '#fff', opacity: 1 };
  const I = { path: '/tmp/i.png', startSec: 0, endSec: 2, positionX: 20, positionY: 20, opacity: 0.8 };
  const V = { path: '/tmp/b.mp4', startSec: 0.5, endSec: 2, positionX: 70, positionY: 70, opacity: 1 };
  const argv = (addIns: object) => buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: null, addIns: addIns as never });
  const hoCu = argv({ text: [T], images: [I], videos: [V] });
  check('thứ tự họ, có `thuTu` 0·1·2 ≡ không `thuTu` — argv trùng TỪNG BYTE',
    JSON.stringify(argv({ text: [{ ...T, thuTu: 0 }], images: [{ ...I, thuTu: 1 }], videos: [{ ...V, thuTu: 2 }] })) === JSON.stringify(hoCu));
  const lat = argv({ text: [{ ...T, thuTu: 2 }], images: [{ ...I, thuTu: 1 }], videos: [{ ...V, thuTu: 0 }] });
  const dsI = (a: string[]) => a.filter((_x, i) => a[i - 1] === '-i');
  const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1] ?? '';
  check('ngược họ: danh sách `-i` Y NGUYÊN (số hiệu đầu vào không nhích)', JSON.stringify(dsI(lat)) === JSON.stringify(dsI(hoCu)), dsI(lat).join(' '));
  /* Cùng MỘT tập mắt lọc: chuỗi chuẩn bị lớp (`[1:v]…[oimg0]`) y nguyên từng ký tự; mắt `overlay` chỉ
     khác NHÃN nền vào/ra (`[vX][oimg0]overlay=…[vov0]`) — bỏ hai nhãn ấy đi thì cũng y nguyên. */
  const tap = (a: string[]) => fc(a).split(';').map((x) => x.replace(/^\[[^\]]+\](\[o(?:txt|img|br)\d+\]overlay=)/, '$1').replace(/\[v[a-z]*\d*\]$/, '')).sort();
  check('ngược họ: cùng MỘT tập mắt lọc (chuẩn bị lớp y nguyên, mắt overlay chỉ khác nhãn nền), thứ tự nối khác',
    JSON.stringify(tap(lat)) === JSON.stringify(tap(hoCu)) && fc(lat) !== fc(hoCu), `${fc(hoCu)}\n${fc(lat)}`);
  const vt = (a: string, nhan: string) => a.indexOf(`[${nhan}]overlay`);
  check('ngược họ: B-roll ghép TRƯỚC ảnh, ảnh TRƯỚC chữ (chữ nằm trên cùng)',
    vt(fc(lat), 'obr0') < vt(fc(lat), 'oimg0') && vt(fc(lat), 'oimg0') < vt(fc(lat), 'otxt0'), fc(lat));
  check('ngược họ: `ass=` (phụ đề tự động) vẫn đứng TRƯỚC mọi overlay',
    (() => {
      const a = fc(argv({ text: [{ ...T, thuTu: 1 }], videos: [{ ...V, thuTu: 0 }], phuDe: { soCue: 1, assPath: '/tmp/p.ass' } }));
      return a.indexOf('ass=') >= 0 && a.indexOf('ass=') < a.indexOf('[obr0]overlay');
    })());
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · CON DẤU — đổi thứ tự hai lớp ĐÈ NHAU phải làm clip stale (HM-KT-24)
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function thuanKhoiC(): Promise<void> {
  console.log('─── C · Con dấu add-in: thứ tự chồng của lớp đè nhau');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const seg = { id: 'c1', tag: 'c1', startTime: 0, endTime: 10, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [] } as unknown as VideoSegment;
  const lop = (id: string, type: OverlayItem['type'], startTime: number, duration: number): OverlayItem => ({
    id, type, startTime, duration, positionX: 50, positionY: 50, opacity: 1,
    ...(type === 'text' ? { text: id } : type === 'adjust' ? { mau: { phoiSang: 20 } } : { sourcePath: `/tmp/${id}` }),
  } as unknown as OverlayItem);
  const dau = (mang: OverlayItem[]) => addInsDigestOf(seg, { overlays: new Set(mang.map((o) => o.id)), music: new Set() }, mang, []).overlays;

  const a = lop('logoA', 'image', 1, 4);
  const b = lop('logoB', 'image', 2, 4);
  check('hai ảnh CÙNG HỌ đè nhau, đổi thứ tự ⇒ con dấu KHÁC (ca gốc của HM-KT-24)', dau([a, b]) !== dau([b, a]), dau([a, b]));
  const c = lop('logoC', 'image', 6, 2);
  check('hai ảnh KHÔNG đè nhau về thời gian, đổi thứ tự ⇒ con dấu Y NGUYÊN (không stale oan)', dau([a, c]) === dau([c, a]));
  check('clip không có lớp đè nhau ⇒ không bản ghi thứ tự chồng nào (con dấu y như trước 24/09)',
    !dau([a, c]).includes('{') && !dau([a]).includes('{'), dau([a, c]));
  const t = lop('ten', 'text', 1, 4);
  check('chữ + ảnh đè nhau, đổi thứ tự ⇒ con dấu KHÁC', dau([a, t]) !== dau([t, a]));
  const d1 = lop('dc1', 'adjust', 1, 4);
  const d2 = lop('dc2', 'adjust', 2, 4);
  check('hai lớp hiệu chỉnh đè nhau, đổi thứ tự ⇒ con dấu KHÁC (lớp áp nối tiếp theo mảng)', dau([d1, d2]) !== dau([d2, d1]));
  check('lớp hiệu chỉnh vs ảnh (hai chồng riêng) đổi thứ tự ⇒ Y NGUYÊN — lớp hiệu chỉnh luôn dưới',
    dau([d1, a]) === dau([a, d1]));
  check('bản ghi thứ tự chồng nằm SAU phần đã sort (ô cuối, mở bằng `{`)', dau([a, b]).endsWith('}') && dau([a, b]).split('{').length === 2);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · DÂY DẪN — ba người đọc cùng một file `core/thuTuLop.ts`
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
function thuanKhoiD(): void {
  console.log('─── D · Dây dẫn: khung xem · đường xuất · con dấu cùng đọc core/thuTuLop.ts');
  const doc = (rel: string) => readFileSync(join(APP, 'src', 'cut', rel), 'utf8');
  const vp = doc('components/VideoPlayer.tsx');
  check('khung xem: vòng vẽ lớp phủ duyệt `thuTuLopPhu(overlaysRef.current)`',
    vp.includes('for (const ov of thuTuLopPhu(overlaysRef.current))') && !vp.includes('for (const ov of overlaysRef.current)'));
  const fa = doc('engine/ffmpegArgs.ts');
  check('filtergraph: MỘT vòng `thuTuGhepLop(captions, images, videos)`, không còn ba vòng `forEach` theo họ',
    fa.includes('thuTuGhepLop(captions, images, videos)') &&
      !/captions\.forEach\(\(caption, index\)|images\.forEach\(\(image, index\)|videos\.forEach\(\(broll, index\)/.test(fa));
  check('exporter: `resolveClipAddIns` ghi hạng qua `hangChongCuaClip`', doc('services/mediaExportService.ts').includes('hangChongCuaClip(lopChong)'));
  check('con dấu: `addInsDigestOf` nối `banGhiThuTuChong`', doc('core/addInCoverage.ts').includes('banGhiThuTuChong(lopDaGhi)'));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · NHÓM GỘP — mảnh đi qua cùng `planAddIns`
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function nhomGop(work: string, hwEncoder: HwEncoder | null): Promise<void> {
  console.log('─── E · Nhóm gộp: mảnh dựng bằng duToanNhomGop, chữ vẫn trên B-roll ở cả hai mảnh');
  const nen = join(work, 'nen.mp4');
  const broll = join(work, 'broll-do.mp4');
  const stage = join(work, 'san');
  mkdirSync(stage);
  const pngChu = join(work, 'chu-trang.png');
  const { parseProbeOutput } = await import('../../src/cut/engine/ffmpegArgs');
  const { buildProbeArgs } = await import('./ffprobe-gate');
  const { stdout: probeText } = await run(FFPROBE, buildProbeArgs(nen), { maxBuffer: 16 * 1024 * 1024 });
  const probe = parseProbeOutput(probeText) as ProbeResult;
  const { useStore } = await import('../../src/cut/store/useStore');
  const { planBulkExport, rasterisePlanCaptions, toCutTasks } = await import('../../src/cut/services/mediaExportService');
  const { duToanNhomGop } = await import('../../src/cut/engine/nhomGop');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: work, container: 'mp4' as const, encoder: 'h264' as const, overwrite: true };

  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef({ path: nen, name: 'nen.mp4', sizeBytes: 1 });
  st.setProbe(probe);
  st.loadSourceClip('nen.mp4', 4);
  useStore.getState().splitSegmentAt(useStore.getState().segments.find((x) => x.isSource)!.id, 2);
  const [k1, k2] = useStore.getState().segments.map((x) => x.id);
  useStore.getState().toggleSegmentInSelection(k1);
  useStore.getState().toggleSegmentInSelection(k2);
  check('gộp hai clip liền kề cùng nguồn', useStore.getState().mergeSelectedSegments() === true);
  // B-roll thêm trước, chữ sau — vắt qua mối gộp [1, 3).
  for (const ov of [
    { id: 'br', type: 'video', sourcePath: broll, startTime: 1, duration: 2, positionX: 50, positionY: 50, opacity: 1 },
    { id: 'ch', type: 'text', text: 'Cô dâu & Chú rể', startTime: 1, duration: 2, positionX: 50, positionY: 50, fontSize: 40, opacity: 1, pill: false },
  ] as unknown as OverlayItem[]) {
    useStore.getState().addOverlay(ov);
    useStore.getState().attachOverlayToSegment(k1, ov.id);
  }
  const s = useStore.getState();
  const sources: ExportSourceEntry[] = s.sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe }));
  const plan = planBulkExport({ source: s.sourceRef ?? sources[0]?.ref, segments: s.segments, settings, probe, sources, addIns: { overlays: s.overlays, musicTracks: s.musicTracks } } as never);
  await rasterisePlanCaptions(plan, new Map((s.segments as VideoSegment[]).map((x) => [x.id, x])), settings.mode, H,
    async (items: readonly TextAddIn[]) => ({ captions: items.map((it) => ({ ...it, pngPath: pngChu })), notes: [] }));
  const task = toCutTasks(plan).find((t: CutTask) => (t.pieces?.length ?? 0) === 2);
  check('plan có đúng một task gộp hai mảnh', !!task);
  if (!task) return;
  check('mỗi mảnh mang hạng chồng: B-roll 0, chữ 1',
    task.pieces!.every((p) => p.addIns?.videos?.[0]?.thuTu === 0 && p.addIns?.text?.[0]?.thuTu === 1),
    JSON.stringify(task.pieces!.map((p) => [p.addIns?.videos?.[0]?.thuTu, p.addIns?.text?.[0]?.thuTu])));
  const keHoach = duToanNhomGop({ task, sourcePath: nen, probe, settings, stageDir: stage, outputPath: join(work, 'gop.mp4'), hwEncoder });
  for (const m of keHoach.manh) await run(FFMPEG, m.args, { maxBuffer: 64 * 1024 * 1024 });
  const m0 = await mauTai(keHoach.manh[0].outputPath, 1.5, W / 2, H / 2);
  const m1 = await mauTai(keHoach.manh[1].outputPath, 0.5, W / 2, H / 2);
  check(`mảnh 1 (t=1,5) và mảnh 2 (t=0,5): chữ nằm TRÊN B-roll (${m0} · ${m1})`, m0 === 'chu' && m1 === 'chu', `${m0} · ${m1}`);
  useStore.getState().clearAll();
}

main().then(() => {
  console.log('');
  if (failures.length > 0) {
    console.log(`✗ THỨ TỰ CHỒNG: ${failures.length} phép trượt (${passed} đạt).`);
    process.exit(1);
  }
  console.log(`✓ Thứ tự chồng lớp phủ — ${passed} phép: render thật khớp khung xem · identity argv · con dấu thứ tự chồng · dây dẫn · nhóm gộp.`);
  process.exit(0);
}).catch((e) => {
  console.error('\n✗ verify-zorder chết giữa chừng:', e?.stderr || e?.stack || e);
  process.exit(1);
});
