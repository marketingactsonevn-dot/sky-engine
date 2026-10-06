/**
 * CỔNG: ẢNH → «CLIP ẢNH» LÀM NGUỒN FAST CUT (HM-AI-05).
 *
 * Một ảnh (engine đã chuẩn hoá: xoay EXIF · ICC → sRGB · hạ khổ) thành MP4 ngắn đúng khung, nền mờ
 * hoặc viền đen, rồi vào thư viện nguồn như mọi video. Cổng canh bốn tầng:
 *
 *   A · THUẦN — đuôi ảnh, khung ra theo video đầu/tỉ lệ, khoá file (`core/clipAnh.ts`).
 *   B · ARGV — `buildAnhClipArgs` (engine/nenMo.ts): đọc ảnh một lần rồi lặp, nền mờ qua ĐÚNG
 *       `chuoiNenMo` dùng chung với nhóm gộp, ma trận BT.709 tường minh, kẹp giây, khổ chẵn.
 *   C · BINARY — sidecar có đủ mắt lọc (§L-9 of `docs/BAY-NATIVE.md`: hỏi `-filters`, không tin trí nhớ).
 *   D · FILE THẬT — khổ/khung/cờ màu đọc bằng ffprobe; dải nền KHÔNG đen ở `mo` và ĐEN ở `den`
 *       (đối chứng dương); ảnh chính ≥ 40 dB so với ảnh gốc hạ khổ, và ĐỐI CHỨNG: cùng clip dựng
 *       bằng ma trận BT.601 mặc định của `scale` phải tụt rõ (bàn đo thấy được lệch ma trận); cắt
 *       CHÍNH XÁC tại mốc bất kỳ lệch ≤ 1 khung, còn cắt COPY trên cùng clip lệch cả giây (lý do
 *       clip ảnh được ghim đường chính xác lúc nạp); và bằng chứng vì sao ảnh phải qua engine:
 *       ffmpeg giải mã `goc_p3.png` KHÁC hẳn `goc_srgb.png` (nó bỏ qua ICC).
 *
 * ĐỎ TRÊN MÃ CŨ: trước mũi này không có `core/clipAnh.ts`, `engine/nenMo.ts` — cổng không nạp nổi.
 *
 * Chạy: npm run check:cut:anhclip   (tầng C–D cần sidecar ffmpeg/ffprobe; không có thì BỎ QUA)
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import {
  CLIP_ANH,
  buildAnhClipArgs,
  chuoiNenMo,
  chuoiVienDen,
} from '../../src/cut/engine/nenMo';
import {
  canhChuanHoa,
  khoMacDinh,
  khoaClipAnh,
  khungClipAnh,
  laDuongAnh,
} from '../../src/cut/core/clipAnh';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const BIN = join(APP, 'src-tauri', 'binaries');
const FFMPEG = process.env.CUT_FFMPEG ? resolve(process.env.CUT_FFMPEG) : join(BIN, 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = process.env.CUT_FFPROBE ? resolve(process.env.CUT_FFPROBE) : join(BIN, 'ffprobe-aarch64-apple-darwin');
const ICC = resolve(APP, '..', 'engine', 'bench', 'icc');

let soPhep = 0;
const failures: string[] = [];
function check(label: string, ok: boolean, detail = ''): void {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── A · THUẦN: đuôi ảnh · khung · khoá');
{
  check('nhận jpg/JPEG/png/heic/cr3/tif', ['a.jpg', 'B.JPEG', 'c.png', 'd.HEIC', 'e.cr3', 'f.tif'].every(laDuongAnh));
  check('không nhận video/nhạc/svg', !['a.mp4', 'b.mov', 'c.mp3', 'd.svg'].some(laDuongAnh));
  const k = (w: number, h: number) => `${w}x${h}`;
  const kh = (kho: Parameters<typeof khungClipAnh>[0], v: Parameters<typeof khungClipAnh>[1]) => {
    const r = khungClipAnh(kho, v);
    return `${k(r.width, r.height)}@${r.fps}`;
  };
  check('chưa có video: 9:16 → 1080x1920@30', kh('9:16', null) === '1080x1920@30', kh('9:16', null));
  check('chưa có video: 16:9 · 1:1 · 4:5', kh('16:9', null) === '1920x1080@30' && kh('1:1', null) === '1080x1080@30' && kh('4:5', null) === '1080x1350@30',
    [kh('16:9', null), kh('1:1', null), kh('4:5', null)].join(' '));
  const master = { width: 2160, height: 3840, fps: 30 };
  check('master 2160x3840: 9:16 theo cạnh ngắn 2160', kh('9:16', master) === '2160x3840@30', kh('9:16', master));
  check('master 2160x3840: 16:9 → 3840x2160, 4:5 → 2160x2700', kh('16:9', master) === '3840x2160@30' && kh('4:5', master) === '2160x2700@30',
    `${kh('16:9', master)} ${kh('4:5', master)}`);
  check('«Video 1» lấy nguyên khổ + fps probe', kh('nguon', { width: 1080, height: 1920, fps: 29.97 }) === '1080x1920@29.97',
    kh('nguon', { width: 1080, height: 1920, fps: 29.97 }));
  check('khổ lẻ về chẵn, trần 3840', kh('nguon', { width: 1081, height: 1921 }) === '1082x1922@30' && kh('nguon', { width: 7680, height: 4320 }) === '3840x2160@30',
    `${kh('nguon', { width: 1081, height: 1921 })} ${kh('nguon', { width: 7680, height: 4320 })}`);
  check('cạnh chuẩn hoá = cạnh dài khung', canhChuanHoa(khungClipAnh('9:16', null)) === 1920 && canhChuanHoa(khungClipAnh('16:9', master)) === 3840);
  check('khung mặc định: theo khung xem trước; SOURCE thì Video 1 / 9:16',
    khoMacDinh('4:5', true) === '4:5' && khoMacDinh('source', true) === 'nguon' && khoMacDinh('source', false) === '9:16');
  const khung = khungClipAnh('9:16', null);
  const goc = khoaClipAnh('/a/anh-1.png', khung, 4, 'mo');
  check('khoá tất định', goc === khoaClipAnh('/a/anh-1.png', khung, 4, 'mo') && /^[0-9a-f]{16}$/.test(goc), goc);
  const khac = [
    khoaClipAnh('/a/anh-2.png', khung, 4, 'mo'),
    khoaClipAnh('/a/anh-1.png', { ...khung, width: 1082 }, 4, 'mo'),
    khoaClipAnh('/a/anh-1.png', { ...khung, fps: 25 }, 4, 'mo'),
    khoaClipAnh('/a/anh-1.png', khung, 5, 'mo'),
    khoaClipAnh('/a/anh-1.png', khung, 4, 'den'),
  ];
  check('đổi ảnh/khổ/fps/giây/nền ⇒ khoá khác (5/5)', khac.every((x) => x !== goc) && new Set(khac).size === 5, khac.join(' '));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── B · ARGV');
{
  const r = { anhPath: '/c/anh.png', outputPath: '/c/clip.mp4', width: 1080, height: 1920, fps: 30, giay: 4, nen: 'mo' as const };
  const a = buildAnhClipArgs(r);
  const iIn = a.indexOf('-i');
  check('-loop 1 -framerate 30 -t 4 đứng TRƯỚC -i ảnh', a.slice(iIn - 6, iIn + 2).join(' ') === '-loop 1 -framerate 30 -t 4 -i /c/anh.png', a.slice(iIn - 6, iIn + 2).join(' '));
  const fc = a[a.indexOf('-filter_complex') + 1] ?? '';
  check('mở đầu bằng đổi màu BT.709 tường minh', fc.startsWith('[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv444p[anh]'), fc);
  check('nền mờ qua ĐÚNG chuoiNenMo (hàm dùng chung với nhóm gộp)', fc.includes(chuoiNenMo('anh', 'khung', 1080, 1920, 'ca').join(';')), fc);
  check('không tiếng, libx264 stillimage, CRF clip ảnh', a.includes('-an') && a.includes('libx264') && a.includes('stillimage') && a[a.indexOf('-crf') + 1] === String(CLIP_ANH.crf));
  check('gắn cờ BT.709 lên KHUNG (setparams), không bằng cờ dòng lệnh bị khung đè',
    fc.endsWith('setsar=1,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[v]') && !a.includes('-color_trc'), fc);
  check('file ra đứng CUỐI, có faststart', a[a.length - 1] === '/c/clip.mp4' && a.includes('+faststart'));
  const den = buildAnhClipArgs({ ...r, nen: 'den' });
  const fcDen = den[den.indexOf('-filter_complex') + 1] ?? '';
  check('viền đen: dùng chuoiVienDen, không gblur', fcDen.includes(chuoiVienDen(1080, 1920)) && !fcDen.includes('gblur'), fcDen);
  const kep = buildAnhClipArgs({ ...r, giay: 0, width: 1081, height: 1919 });
  const kep2 = buildAnhClipArgs({ ...r, giay: 999 });
  check('kẹp giây [0,5; 60] và khổ về chẵn', kep[kep.indexOf('-t') + 1] === '0.5' && kep2[kep2.indexOf('-t') + 1] === '60' &&
    (kep[kep.indexOf('-filter_complex') + 1] ?? '').includes('w=1082:h=1920'), `${kep[kep.indexOf('-t') + 1]} ${kep2[kep2.indexOf('-t') + 1]}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
  console.log('\n─── C/D · ⊘ BỎ QUA — chưa có sidecar ffmpeg/ffprobe');
} else {
  const ff = (args: string[]) => run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
  const fp = (args: string[]) => run(FFPROBE, args, { maxBuffer: 64 * 1024 * 1024 });

  console.log('\n─── C · BINARY có đủ mắt lọc');
  {
    const { stdout } = await ff(['-hide_banner', '-filters']);
    const can = ['split', 'scale', 'crop', 'format', 'gblur', 'lutyuv', 'overlay', 'pad', 'setsar'];
    const thieu = can.filter((f) => !new RegExp(`\\s${f}\\s`).test(stdout));
    check(`sidecar có ${can.length} mắt lọc cần dùng`, thieu.length === 0, `thiếu: ${thieu.join(', ')}`);
    const { stdout: h } = await ff(['-hide_banner', '-h', 'demuxer=image2']);
    check('demuxer image2 có tuỳ chọn -loop', /\bloop\b/.test(h));
  }

  console.log('\n─── D · FILE THẬT');
  const work = mkdtempSync(join(tmpdir(), 'anh-clip-'));
  try {
    // Ảnh «đã chuẩn hoá» tổng hợp: 1600×1200 NGANG, nhiều màu, sáng — vào khung DỌC 1080×1920.
    const anh = join(work, 'anh.png');
    await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1600x1200:rate=1',
      '-frames:v', '1', '-pix_fmt', 'rgb24', anh]);
    const r = { anhPath: anh, width: 1080, height: 1920, fps: 30, giay: 4 };
    const mo = join(work, 'mo.mp4');
    const den = join(work, 'den.mp4');
    const t0 = performance.now();
    await ff(buildAnhClipArgs({ ...r, outputPath: mo, nen: 'mo' }));
    const tMo = performance.now() - t0;
    await ff(buildAnhClipArgs({ ...r, outputPath: den, nen: 'den' }));

    const { stdout: pr } = await fp(['-v', 'error', '-show_entries',
      'stream=codec_type,width,height,pix_fmt,color_space,color_primaries,color_transfer,nb_frames:format=duration',
      '-of', 'json', mo]);
    const j = JSON.parse(pr) as { streams: Array<Record<string, string | number>>; format: { duration: string } };
    const v = j.streams.find((s) => s.codec_type === 'video') ?? {};
    check('khung ra 1080x1920 yuv420p', v.width === 1080 && v.height === 1920 && v.pix_fmt === 'yuv420p', JSON.stringify(v));
    check('cờ màu BT.709 đủ ba ô trong file', v.color_space === 'bt709' && v.color_primaries === 'bt709' && v.color_transfer === 'bt709', JSON.stringify(v));
    check('không luồng tiếng', !j.streams.some((s) => s.codec_type === 'audio'));
    check('4 s × 30 fps = 120 khung', Number(v.nb_frames) === 120 && Math.abs(Number(j.format.duration) - 4) < 0.05,
      `${v.nb_frames} khung · ${j.format.duration} s`);

    const yavg = async (file: string, crop: string) => {
      const { stderr } = await ff(['-hide_banner', '-i', file, '-frames:v', '5', '-vf', `crop=${crop},signalstats,metadata=print:key=lavfi.signalstats.YAVG`, '-f', 'null', '-']);
      const so = [...stderr.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
      return so.length ? so.reduce((x, y) => x + y, 0) / so.length : NaN;
    };
    // Ảnh 4:3 vừa khung dọc ⇒ cao 810, dải trên cao 555. Đo 500 px trên cùng.
    const yDen = await yavg(den, '1080:500:0:0');
    const yMo = await yavg(mo, '1080:500:0:0');
    check(`đối chứng dương — viền đen đo ra ĐEN (YAVG ${yDen.toFixed(1)} < 20)`, yDen < 20, String(yDen));
    check(`nền mờ: dải trên KHÔNG đen (YAVG ${yMo.toFixed(1)} > 20)`, yMo > 20, String(yMo));

    /* ẢNH CHÍNH ≥ 40 dB — kênh Y, tham chiếu là ảnh gốc đổi sang YCbCr BẰNG BT.709 rồi co cùng bộ
       co. Kênh Y (không phải RGB): thẻ màu sắc cạnh của testsrc2 mất ~20 dB ở MÀU chỉ vì 4:2:0, chuyện
       của mọi video chứ không của đường này. Ảnh sắc cạnh (testsrc2) thì lệch MỘT điểm ảnh cũng tụt
       về ~30 dB, nên phép này canh luôn VỊ TRÍ: ảnh 810 cao trong khung 1920 ⇒ (1920−810)/2 = 555, và
       `overlay` trên yuv420 đặt ở hàng CHẴN 554 (cùng luật với `pad` — đo 24/09 trên ảnh thật: lệch
       đúng −1 hàng khi (H−h)/2 lẻ). Kênh Y cũng nhạy với lệch MA TRẬN nên đối chứng dưới đo được. */
    const min = anh;
    const rMin = { ...r, anhPath: min };
    const psnrY = async (clip: string, hang = 556) => {
      const { stderr } = await ff(['-hide_banner', '-ss', '2', '-i', clip, '-i', min, '-lavfi',
        `[0:v]crop=1080:806:0:${hang},format=yuv444p[x];` +
          '[1:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv444p,scale=1080:810,crop=1080:806:0:2[y];[x][y]psnr',
        '-frames:v', '1', '-f', 'null', '-']);
      const m = stderr.match(/ y:(inf|[\d.]+)/);
      return m ? (m[1] === 'inf' ? Infinity : Number(m[1])) : NaN;
    };
    const moMin = join(work, 'mo-min.mp4');
    await ff(buildAnhClipArgs({ ...rMin, outputPath: moMin, nen: 'mo' }));
    const pMo = await psnrY(moMin);
    check(`ảnh chính ≥ 40 dB (kênh Y) so với ảnh gốc hạ khổ (${pMo.toFixed(1)} dB)`, pMo >= 40, String(pMo));
    const pLech = await psnrY(moMin, 557);
    check(`đối chứng: đo lệch MỘT hàng ⇒ tụt dưới 40 (${pLech.toFixed(1)} dB) — phép đo thấy được vị trí`, pLech < 40, String(pLech));
    // ĐỐI CHỨNG: cùng argv nhưng để `scale` đổi màu theo BT.601 mặc định (cờ file vẫn ghi 709).
    const sai = join(work, 'sai-ma-tran.mp4');
    const argvSai = buildAnhClipArgs({ ...rMin, outputPath: sai, nen: 'mo' }).map((x) =>
      x.replace('scale=out_color_matrix=bt709:out_range=tv,', ''));
    await ff(argvSai);
    const pSai = await psnrY(sai);
    check(`đối chứng: bỏ ma trận BT.709 ⇒ tụt rõ (${pSai.toFixed(1)} dB < ${(pMo - 5).toFixed(1)})`, pSai < pMo - 5, String(pSai));

    // CẮT: chính xác lệch ≤ 1 khung; copy lùi về khung khoá (lý do ghim precise lúc nạp).
    const doDai = async (file: string) => {
      const { stdout } = await fp(['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
      return Number(stdout.trim());
    };
    const probeClip = { durationSec: 4, sizeBytes: 1, formatName: 'mov', bitrateBps: 1, streams: [],
      video: { index: 0, codecType: 'video' as const, codecName: 'h264', width: 1080, height: 1920, fps: 30 } };
    let lechMax = 0;
    for (const [a0, b0] of [[0.7, 2.9], [1.33, 3.1], [2.5, 3.9]]) {
      const ra = join(work, `cat-${a0}.mp4`);
      await ff(buildCutArgs({ inputPath: mo, outputPath: ra, start: a0, end: b0, mode: 'precise',
        settings: { encoder: 'h264', quality: 20, overwrite: true }, probe: probeClip }));
      lechMax = Math.max(lechMax, Math.abs((await doDai(ra)) - (b0 - a0)));
    }
    check(`cắt CHÍNH XÁC tại 3 mốc: lệch ≤ 1 khung (max ${(lechMax * 1000).toFixed(0)} ms)`, lechMax <= 1 / 30 + 0.001, String(lechMax));
    const copy = join(work, 'cat-copy.mp4');
    await ff(buildCutArgs({ inputPath: mo, outputPath: copy, start: 1.33, end: 3.1, mode: 'copy',
      settings: { encoder: 'h264', quality: 20, overwrite: true }, probe: probeClip }));
    const lechCopy = Math.abs((await doDai(copy)) - (3.1 - 1.33));
    check(`đối chứng: cắt COPY cùng mốc lệch cả giây (${lechCopy.toFixed(2)} s ≥ 0,5)`, lechCopy >= 0.5, String(lechCopy));

    // VÌ SAO ẢNH PHẢI QUA ENGINE: ffmpeg bỏ qua ICC.
    if (existsSync(join(ICC, 'goc_p3.png'))) {
      const { stderr } = await ff(['-hide_banner', '-i', join(ICC, 'goc_p3.png'), '-i', join(ICC, 'goc_srgb.png'),
        '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-']);
      const m = stderr.match(/average:(inf|[\d.]+)/);
      const p = m ? (m[1] === 'inf' ? Infinity : Number(m[1])) : NaN;
      check(`ffmpeg giải mã goc_p3.png ≠ goc_srgb.png (PSNR ${p.toFixed(1)} dB < 35 — nó bỏ ICC)`, p < 35, String(p));
    }

    console.log(`  · clip 4 s 1080x1920 nền mờ: dựng ${tMo.toFixed(0)} ms · ${(statSync(mo).size / 1024).toFixed(0)} KB; viền đen ${(statSync(den).size / 1024).toFixed(0)} KB`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

console.log(`\n${failures.length ? '✗' : '✓'} check:cut:anhclip — ${soPhep - failures.length}/${soPhep} phép xanh`);
if (failures.length) process.exit(1);
