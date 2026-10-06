/**
 * CỔNG: NỀN MỜ CHO NHÓM GỘP NỐI NGUỒN KHÁC TỈ LỆ (HM-FC-14 · HM-AI-29).
 *
 * Thiết lập lô `nenKhacTiLe`: `'den'` (mặc định, quyết định 19) giữ viền đen của khối chuẩn hoá
 * nhóm gộp; `'mo'` lấp phần trống bằng chính khung ấy phóng phủ kín, làm mờ, tối nhẹ — qua ĐÚNG
 * hàm `chuoiNenMo` (engine/nenMo.ts) mà clip ảnh dùng.
 *
 * A · IDENTITY — `'den'` gives argv BYTE-identical to the string pinned from the code BEFORE this item
 *     (printed on that code and pasted verbatim below). Never pin with the new code — that is blind.
 * B · ARGV `'mo'` — chỉ nhóm NHIỀU NGUỒN nhận nền mờ; nhóm một nguồn (chỉ vì chuyển cảnh) giữ nguyên
 *     argv vì mọi mảnh cùng khổ, trả tiền `gblur` ở đó là phí.
 * C · FILE THẬT (sidecar) — mảnh NGANG trong nhóm DỌC: dải trên/dưới ĐO RA (signalstats YAVG) phải
 *     đen ở `'den'` (đối chứng dương: bàn đo thấy được đen) và KHÔNG đen ở `'mo'`; vùng ảnh chính
 *     của hai đường phải gần trùng (PSNR ≥ 40 dB); mảnh CÙNG tỉ lệ ra khung giải mã TRÙNG khung của
 *     đường viền đen. Kèm số đo thời gian dựng hai đường.
 *
 * ĐỐI CHỨNG ĐỎ: chạy trên mã trước mũi (không có `nenMo`) thì khối B và C đỏ — `'mo'` không đổi gì,
 * dải trên vẫn đen. `NEN_MO_PHA=1` dựng lại đúng mã cũ (bỏ cờ `nenMo`) để thấy nó đỏ mỗi lượt.
 *
 * Chạy: npm run check:cut:nenmo   (khối C cần sidecar ffmpeg; không có thì BỎ QUA khối ấy)
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import type { ConcatNormalisation, CutRequest } from '../../src/cut/engine/ffmpegArgs';
import { duToanNhomGop } from '../../src/cut/engine/nhomGop';
import { NEN_MO, chuoiNenMo } from '../../src/cut/engine/nenMo';
import type { CutTask } from '../../src/cut/engine/types';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { ProbeResult, RenderSettings } from '../../src/cut/core/types';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = process.env.CUT_FFMPEG
  ? resolve(process.env.CUT_FFMPEG)
  : join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const PHA = process.env.NEN_MO_PHA === '1';

let soPhep = 0;
const failures: string[] = [];
function check(label: string, ok: boolean, detail = ''): void {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

/* Hai probe tối thiểu — ĐÚNG hai object đã dùng khi in chuỗi ghim của khối A. */
const probeDoc = {
  durationSec: 20, formatName: 'mov', sizeBytes: 1, bitRate: 1,
  video: { codecName: 'h264', width: 1080, height: 1920, fps: 30, pixFmt: 'yuv420p' },
  audio: { codecName: 'aac', sampleRate: 48000, channels: 2 },
} as unknown as ProbeResult;
const probeNgang = {
  ...probeDoc,
  video: { ...(probeDoc.video as object), width: 1920, height: 1080 },
} as unknown as ProbeResult;

const nhom = (settings: RenderSettings, haiNguon = true) =>
  duToanNhomGop({
    task: {
      id: 't1', outputName: 'reel.mp4', start: 0, end: 4, mode: 'copy',
      pieces: haiNguon
        ? [
            { inputPath: '/n/doc.mp4', start: 0, end: 2, mode: 'copy', probe: probeDoc },
            { inputPath: '/n/ngang.mp4', start: 1, end: 3, mode: 'copy', probe: probeNgang },
          ]
        : [
            { inputPath: '/n/doc.mp4', start: 0, end: 2, mode: 'copy', probe: probeDoc, chuyenCanhRa: { kieu: 'fade', giay: 0.5 } },
            { inputPath: '/n/doc.mp4', start: 3, end: 5, mode: 'copy', probe: probeDoc },
          ],
    } as CutTask,
    sourcePath: '/n/doc.mp4', probe: probeDoc, settings, stageDir: '/san', outputPath: '/ra/reel.mp4',
  });

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── A · IDENTITY: viền đen (mặc định) trùng từng byte mã trước mũi');
const GHIM_MANH = (vao: string, ss: string, ra: string) => JSON.stringify([
  '-y', '-hide_banner', '-loglevel', 'error', '-stats', '-filter_threads', '2', '-filter_complex_threads', '2',
  '-ss', ss, '-threads', '2', '-i', vao, '-t', '2.000', '-filter_complex',
  '[0:v]setpts=PTS-STARTPTS[vbase];[vbase]scale=w=1080:h=1920:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30[vnorm];[0:a]asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[asrc]',
  '-map', '[vnorm]', '-map', '[asrc]', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-r', '30',
  '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-threads', '2', '-movflags', '+faststart', ra,
]);
{
  const ke = nhom(DEFAULT_RENDER_SETTINGS);
  check('mặc định là viền đen', (DEFAULT_RENDER_SETTINGS.nenKhacTiLe ?? 'den') === 'den' && !('nenKhacTiLe' in DEFAULT_RENDER_SETTINGS), String(DEFAULT_RENDER_SETTINGS.nenKhacTiLe));
  check('mảnh 0 (dọc) trùng chuỗi ghim', JSON.stringify(ke.manh[0].args) === GHIM_MANH('/n/doc.mp4', '0.000', '/san/t1-000.mp4'), JSON.stringify(ke.manh[0].args));
  check('mảnh 1 (ngang) trùng chuỗi ghim', JSON.stringify(ke.manh[1].args) === GHIM_MANH('/n/ngang.mp4', '1.000', '/san/t1-001.mp4'), JSON.stringify(ke.manh[1].args));
  const le = buildCutArgs({
    inputPath: '/n/ngang.mp4', outputPath: '/s/p-001.mp4', start: 1, end: 3, mode: 'precise',
    settings: { encoder: 'h264', quality: 20, overwrite: true }, probe: probeNgang,
    normaliseForConcat: { width: 1080, height: 1920, fps: 30, withAudio: true },
  });
  check('buildCutArgs lẻ (normalise không cờ) trùng chuỗi ghim', JSON.stringify(le) === GHIM_MANH('/n/ngang.mp4', '1.000', '/s/p-001.mp4'), JSON.stringify(le));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── B · ARGV nền mờ');
const MO: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, nenKhacTiLe: 'mo' };
{
  const ke = nhom(PHA ? DEFAULT_RENDER_SETTINGS : MO);
  const fc = (i: number) => {
    const a = ke.manh[i].args;
    return a[a.indexOf('-filter_complex') + 1] ?? '';
  };
  const mongDoi = chuoiNenMo('vbase', 'nm_ra', 1080, 1920, 'nm').join(';');
  check('nhóm hai nguồn: mảnh ngang mang ĐÚNG chuỗi của chuoiNenMo', fc(1).includes(mongDoi), fc(1));
  check('… rồi setsar + fps của nhóm như đường cũ', fc(1).includes('[nm_ra]setsar=1,fps=30[vnorm]'), fc(1));
  check('… và không còn pad đen', !fc(1).includes('color=black'), fc(1));
  check('mảnh dọc cũng đi cùng đường (một profile nhóm)', fc(0).includes('gblur='), fc(0));
  // ProRes ghi 4:2:2 10-bit ⇒ khung ghép phải là yuv422p10, không ép ảnh chính qua 4:2:0 8-bit.
  const proRes = nhom(PHA ? { ...DEFAULT_RENDER_SETTINGS, encoder: 'prores' } : { ...MO, encoder: 'prores' });
  const fcPr = proRes.manh[1].args[proRes.manh[1].args.indexOf('-filter_complex') + 1] ?? '';
  check('ProRes: khung ghép yuv422p10 (H.264/HEVC: yuv420)', fcPr.includes('overlay=x=(W-w)/2:y=(H-h)/2:format=yuv422p10[') &&
    fc(1).includes(':format=yuv420[nm_ra]'), fcPr);
  const motNguon = nhom(MO, false);
  const motNguonDen = nhom(DEFAULT_RENDER_SETTINGS, false);
  check('nhóm MỘT nguồn (chỉ chuyển cảnh): nền mờ không đổi một byte',
    JSON.stringify(motNguon.manh.map((m) => m.args)) === JSON.stringify(motNguonDen.manh.map((m) => m.args)));

  // Hàm dùng chung: khổ tấm nhỏ theo cạnh ngắn, nhãn theo tiền tố.
  const tam = (w: number, h: number) => (chuoiNenMo('a', 'b', w, h, 'x')[1].match(/scale=w=(\d+):h=(\d+)/) ?? []).slice(1).join('x');
  check(`tấm nhỏ 1080×1920 → ${NEN_MO.canhNho}×240`, tam(1080, 1920) === '135x240', tam(1080, 1920));
  check('tấm nhỏ 3840×2160 → 240×135 (4K làm mờ trên đúng chừng ấy điểm)', tam(3840, 2160) === '240x135', tam(3840, 2160));
  check('tấm nhỏ 1080×1350 → 135×169', tam(1080, 1350) === '135x169', tam(1080, 1350));
  const haiLan = [...chuoiNenMo('a', 'b', 100, 100, 'p'), ...chuoiNenMo('b', 'c', 100, 100, 'q')].join(';');
  const nhan = [...haiLan.matchAll(/\[([a-z_0-9]+)\]$/gm)];
  check('hai lần gọi, hai tiền tố ⇒ không trùng nhãn ra', new Set(haiLan.match(/\[(p|q)_[a-z0-9]+\]/g)).size === 8, String(nhan.length));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── C · FILE THẬT (sidecar)');
if (!existsSync(FFMPEG)) {
  console.log('  ⊘ BỎ QUA — chưa có sidecar ffmpeg');
} else {
  const work = mkdtempSync(join(tmpdir(), 'nen-mo-'));
  const ff = (args: string[]) => run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
  try {
    // Nguồn ngang 640×360 và nguồn dọc 360×640 — testsrc2 nhiều màu, sáng; có tiếng để đi đúng
    // nhánh withAudio của nhóm.
    const ngang = join(work, 'ngang.mp4');
    const doc = join(work, 'doc.mp4');
    for (const [ra, kho] of [[ngang, '640x360'], [doc, '360x640']] as const) {
      await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${kho}:rate=30:duration=2`,
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2', '-shortest',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', ra]);
    }
    const NORM: ConcatNormalisation = { width: 360, height: 640, fps: 30, withAudio: true };
    const cat = (vao: string, ra: string, nenMo: boolean): CutRequest => ({
      inputPath: vao, outputPath: ra, start: 0, end: 2, mode: 'precise',
      settings: { encoder: 'h264', quality: 20, overwrite: true },
      probe: null,
      normaliseForConcat: nenMo && !PHA ? { ...NORM, nenMo: true } : NORM,
    });
    const doThoiGian = async (req: CutRequest) => {
      const t0 = performance.now();
      await ff(buildCutArgs(req));
      return performance.now() - t0;
    };
    const denRa = join(work, 'den.mp4');
    const moRa = join(work, 'mo.mp4');
    const tDen = await doThoiGian(cat(ngang, denRa, false));
    const tMo = await doThoiGian(cat(ngang, moRa, true));

    /** YAVG trung bình của một vùng crop, đọc bằng signalstats. */
    const yavg = async (file: string, crop: string) => {
      const { stderr } = await ff(['-hide_banner', '-i', file, '-vf', `crop=${crop},signalstats,metadata=print:key=lavfi.signalstats.YAVG`, '-f', 'null', '-']);
      const so = [...stderr.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
      return so.length ? so.reduce((a, b) => a + b, 0) / so.length : NaN;
    };
    // Mảnh 640×360 vào khung 360×640 ⇒ ảnh chính cao 202, dải trên ≈ 219 px. Lấy 180 px trên cùng.
    const denTren = await yavg(denRa, '360:180:0:0');
    const moTren = await yavg(moRa, '360:180:0:0');
    check(`đối chứng dương — viền đen đo ra ĐEN (YAVG ${denTren.toFixed(1)} < 20)`, denTren < 20, String(denTren));
    check(`nền mờ: dải trên KHÔNG đen (YAVG ${moTren.toFixed(1)} > 20)`, moTren > 20, String(moTren));

    const psnr = async (a: string, b: string, crop: string) => {
      const { stderr } = await ff(['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]crop=${crop}[x];[1:v]crop=${crop}[y];[x][y]psnr`, '-f', 'null', '-']);
      const m = stderr.match(/average:(inf|[\d.]+)/);
      return m ? (m[1] === 'inf' ? Infinity : Number(m[1])) : NaN;
    };
    const giua = await psnr(denRa, moRa, '360:190:0:225');
    check(`vùng ảnh chính hai đường gần trùng (PSNR ${giua.toFixed(1)} dB ≥ 40)`, giua >= 40, String(giua));

    // Mảnh CÙNG tỉ lệ: nền bị ảnh chính phủ kín ⇒ khung giải mã phải TRÙNG đường viền đen.
    const denDoc = join(work, 'den-doc.mp4');
    const moDoc = join(work, 'mo-doc.mp4');
    await ff(buildCutArgs(cat(doc, denDoc, false)));
    await ff(buildCutArgs(cat(doc, moDoc, true)));
    const trung = await psnr(denDoc, moDoc, '360:640:0:0');
    check(`mảnh cùng tỉ lệ: nền mờ ra khung TRÙNG viền đen (PSNR ${String(trung)})`, trung === Infinity, String(trung));

    // ProRes thật: đường nền mờ chạy trọn và ra đúng 4:2:2 10-bit.
    const pr = join(work, 'mo-prores.mov');
    await ff(buildCutArgs({ ...cat(ngang, pr, true), settings: { encoder: 'prores', quality: 20, overwrite: true } }));
    const { stdout: prFmt } = await run(join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin'),
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt,width,height', '-of', 'csv=p=0', pr]);
    check(`ProRes nền mờ: file ra ${prFmt.trim()} (yuv422p10le 360x640)`, prFmt.trim() === '360,640,yuv422p10le' || prFmt.trim() === 'yuv422p10le,360,640', prFmt.trim());

    console.log(`  · thời gian dựng mảnh 2 s 360×640: viền đen ${tDen.toFixed(0)} ms · nền mờ ${tMo.toFixed(0)} ms`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

console.log(`\n${failures.length ? '✗' : '✓'} check:cut:nenmo — ${soPhep - failures.length}/${soPhep} phép xanh${PHA ? ' (NEN_MO_PHA=1: đối chứng đỏ)' : ''}`);
if (failures.length) process.exit(1);
