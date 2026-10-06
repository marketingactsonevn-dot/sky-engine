/**
 * GATE `check:cut:hdr` — MÀU NGUỒN: HDR→BT.709 (HM-FC-15) · ghi đè dải màu (HM-FC-36) · giữ 10-bit (HM-FC-16).
 *
 * Studio chưa gửi clip HDR thật (quyết định 15 của Boss) ⇒ mọi nguồn ở đây DỰNG bằng sidecar: cảnh SDR BT.709
 * biết trước từng mã màu, đổi sang HLG/PQ BT.2020 10-bit theo BT.2408 (trắng SDR = 203 nit = HLG 75 %), gắn cờ
 * như iPhone. Nhờ vậy «đúng» có một đáp án tuyệt đối: map ngược phải ra lại đúng mã của cảnh SDR gốc.
 *
 *   A · IDENTITY — nguồn SDR (probe THẬT, có cờ bt709), lô không bật 10-bit, clip không ghi đè ⇒ argv trùng từng
 *       byte argv dựng từ probe KHÔNG có ô màu (tức đúng mã hôm qua). Đường `-c copy` của nguồn HDR cũng trùng.
 *   B · HÌNH DẠNG ARGV — chỗ đứng (ngay sau `setpts`, trước chống rung/da/màu/LUT), ba cửa mở (precise · lô ép
 *       nén · hiệu ứng khác), ghi đè dải ép nén lại, danh sách trắng chặn metadata lạ, lượt đo chống rung cùng
 *       miền, 10-bit chỉ trên HEVC + VideoToolbox, mối nối chuyển cảnh cùng độ sâu với mảnh.
 *   C · FFMPEG THẬT, HDR — bốn ô màu phẳng (xám · da · xanh trời · tối) qua HLG và PQ: argv của app phải trả lại
 *       mã gốc ±2; ĐỐI CHỨNG DƯƠNG: argv mã cũ (probe không ô màu) phải lệch ≥ 10 mã ở ô da. Dải HLG 0→100 %:
 *       vai sáng phải đơn điệu và còn ≥ 8 mức phân biệt phía trên trắng tham chiếu (cắt phẳng chỉ còn 2).
 *   D · FFMPEG THẬT, DẢI — file khai tv mà nội dung full, file khai pc mà nội dung tv: ghi đè phải ra 16…235 và
 *       cờ không phải pc; ĐỐI CHỨNG DƯƠNG: mã cũ giữ nguyên lỗi (0…255 hay cờ pc).
 *   E · FFMPEG THẬT, 10-BIT (cần chip VideoToolbox) — dải 64 mức 10-bit: bật ⇒ Main10 còn ≥ 60 mức; tắt ⇒ 8-bit
 *       (đối chứng dương, ~17 mức). HLG + 10-bit ⇒ ra BT.709 Main10.
 *   F · CON DẤU + ĐỊNH DẠNG — ô 24 (ghi đè), ô 14 (`giu10bit`), vắng/lạ = rỗng; probe đọc đúng ô màu.
 *
 * PHÁ CỐ Ý: `HDR_PHA=1` lột ô màu khỏi mọi probe và bỏ ghi đè trước khi dựng argv (đúng hình dạng mã cũ) ⇒
 * khối C/D PHẢI đỏ. Chạy: `npm run check:cut:hdr` (cần sidecar ffmpeg/ffprobe; khối E cần VideoToolbox).
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import {
  buildCutArgs,
  buildDoRungArgs,
  buildXfadeArgs,
  buildXemThuMauArgs,
  parseProbeOutput,
  type CutRequest,
  type HwEncoder,
} from '../../src/cut/engine/ffmpegArgs';
import {
  THAM_SO_TONEMAP,
  chuoiMauNguon,
  daiMauHopLe,
  muoiBitHieuLuc,
  nhanMauNguon,
  tinHieuHdr,
} from '../../src/cut/engine/mauNguon';
import { batchDigestOf, segmentFingerprint } from '../../src/cut/core/fingerprint';
import { buildExportPlan, resolveClipAddIns } from '../../src/cut/services/mediaExportService';
import { DEFAULT_RENDER_SETTINGS, type ProbeResult, type RenderSettings } from '../../src/cut/core/types';
import { segmentNeedsReencode, type VideoSegment } from '../../src/cut/types';
import { buildProbeArgs } from './ffprobe-gate';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const PHA = process.env.HDR_PHA === '1';
const work = mkdtempSync(join(tmpdir(), 'cut-hdr-'));

let soPhep = 0;
const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
};

const ffmpeg = (args: string[]) => run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
const ffprobe = (args: string[]) => run(FFPROBE, args, { maxBuffer: 64 * 1024 * 1024 });

/** Probe «mã cũ»: parser hôm qua không đọc ô màu nào — lột đúng sáu khoá ấy. */
function khongOMau(p: ProbeResult | null): ProbeResult | null {
  if (!p) return p;
  const lot = <T extends object>(s: T): T => {
    const { colorTransfer: _a, colorPrimaries: _b, colorSpace: _c, colorRange: _d, pixFmt: _e, bitDepth: _f, ...con } =
      s as T & Record<string, unknown>;
    return con as T;
  };
  const streams = p.streams.map(lot);
  return { ...p, streams, video: streams.find((s) => s.codecType === 'video'), audio: p.audio };
}

async function docProbe(file: string): Promise<ProbeResult> {
  const p = parseProbeOutput((await ffprobe(buildProbeArgs(file))).stdout);
  if (!p) throw new Error(`probe hỏng: ${file}`);
  return p;
}

/** argv của app — `HDR_PHA=1` ép hình dạng mã cũ (probe không ô màu, không ghi đè). */
function argvApp(req: CutRequest): string[] {
  if (!PHA) return buildCutArgs(req);
  const addIns = req.addIns ? { ...req.addIns } : null;
  if (addIns) delete addIns.daiMau;
  return buildCutArgs({ ...req, probe: khongOMau(req.probe ?? null), addIns });
}

const CAI: CutRequest['settings'] = { encoder: 'h264', quality: 20, overwrite: true };
function yeuCau(p: Partial<CutRequest> & Pick<CutRequest, 'inputPath' | 'outputPath'>): CutRequest {
  return { start: 0, end: 1, mode: 'precise', settings: CAI, probe: null, hwEncoder: null, ...p } as CutRequest;
}

const fc = (args: string[]) => args[args.indexOf('-filter_complex') + 1] ?? '';
const giuaSau = (args: string[], co: string) => args[args.indexOf(co) + 1];

/* ── Nguồn dựng ──────────────────────────────────────────────────────────────────────────── */
const MAU_O = ['0x808080', '0xD8A58A', '0x5A8CC8', '0x303030'] as const; // xám · da · xanh trời · tối
const TEN_O = ['xám', 'da', 'xanh trời', 'tối'] as const;
const BON_O =
  MAU_O.map((c, i) => `color=c=${c}:s=160x240:r=30:d=1[o${i}]`).join(';') +
  ';[o0][o1][o2][o3]hstack=4,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
const CO_709 = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];

async function dungSdr(file: string) {
  await ffmpeg(['-y', '-v', 'error', '-filter_complex', BON_O, '-c:v', 'libx264', '-crf', '0', '-preset', 'ultrafast', ...CO_709, file]);
}
/** SDR → HDR BT.2020 10-bit theo BT.2408 (`npl=203` ở mắt ra: trắng SDR = HLG 75 %, đo 24/09 = mã 721/1023). */
async function dungHdr(src: string, file: string, trc: 'arib-std-b67' | 'smpte2084') {
  await ffmpeg([
    '-y', '-v', 'error', '-i', src,
    '-vf', `zscale=t=linear,format=gbrpf32le,zscale=p=bt2020,zscale=t=${trc}:m=bt2020nc:r=limited:npl=203,format=yuv420p10le`,
    '-c:v', 'libx264', '-crf', '0', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p10le',
    '-color_primaries', 'bt2020', '-color_trc', trc, '-colorspace', 'bt2020nc', '-color_range', 'tv', file,
  ]);
}

/** Trung bình Y/U/V giữa bốn ô (vùng 80×120 giữa ô, tránh mép chroma 4:2:0). */
async function bonO(file: string): Promise<number[][]> {
  const kq: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const { stderr } = await ffmpeg([
      '-v', 'info', '-i', file, '-frames:v', '1',
      '-vf', `crop=80:120:${i * 160 + 40}:60,signalstats,metadata=print`, '-f', 'null', '-',
    ]);
    const lay = (k: string) => Number(new RegExp(`lavfi\\.signalstats\\.${k}=([0-9.]+)`).exec(stderr)?.[1] ?? NaN);
    kq.push([lay('YAVG'), lay('UAVG'), lay('VAVG')]);
  }
  return kq;
}
const lechMax = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

/** Hàng Y của khung đầu dưới dạng mã 16-bit (so SỐ MỨC phân biệt, không so giá trị). */
async function hangY(file: string, w: number, y: number): Promise<number[]> {
  const { stdout } = await run(FFMPEG, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `crop=${w}:2:0:${y},format=gray16le`, '-f', 'rawvideo', '-'], {
    encoding: 'buffer', maxBuffer: 64 * 1024 * 1024,
  } as never) as unknown as { stdout: Buffer };
  const out: number[] = [];
  for (let i = 0; i < w; i += 1) out.push(stdout.readUInt16LE(i * 2));
  return out;
}
/** Hàng Y 8-bit thô của khung đầu (định dạng gốc, không đổi dải) — min/max mức đen/trắng. */
async function hangYTho(file: string): Promise<{ min: number; max: number }> {
  const { stdout } = await run(FFMPEG, ['-v', 'error', '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-'], {
    encoding: 'buffer', maxBuffer: 64 * 1024 * 1024,
  } as never) as unknown as { stdout: Buffer };
  const row = [...stdout.subarray(0, 256)];
  return { min: Math.min(...row), max: Math.max(...row) };
}
async function oLuong(file: string, ten: string): Promise<string> {
  const { stdout } = await ffprobe(['-v', 'error', '-select_streams', 'v:0', '-show_entries', `stream=${ten}`, '-of', 'default=nw=1:nk=1', file]);
  return stdout.trim();
}

async function main() {
  console.log(`GATE check:cut:hdr — màu nguồn (HDR→709 · ghi đè dải · 10-bit)${PHA ? '  [HDR_PHA=1: hình dạng MÃ CŨ]' : ''}\n`);
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    console.log('✗ thiếu sidecar ffmpeg/ffprobe');
    process.exit(1);
  }

  const SDR = join(work, 'sdr.mp4');
  const HLG = join(work, 'hlg.mp4');
  const PQ = join(work, 'pq.mp4');
  await dungSdr(SDR);
  await dungHdr(SDR, HLG, 'arib-std-b67');
  await dungHdr(SDR, PQ, 'smpte2084');
  const pSdr = await docProbe(SDR);
  const pHlg = await docProbe(HLG);
  const pPq = await docProbe(PQ);

  /* ══ F (đọc probe trước — mọi khối sau đứng trên nó) ═══════════════════════════════════ */
  console.log('F · probe đọc ô màu');
  check('HLG: transfer arib-std-b67 · bt2020 · bt2020nc · tv · 10-bit',
    pHlg.video?.colorTransfer === 'arib-std-b67' && pHlg.video?.colorPrimaries === 'bt2020' &&
      pHlg.video?.colorSpace === 'bt2020nc' && pHlg.video?.colorRange === 'tv' && pHlg.video?.bitDepth === 10,
    JSON.stringify(pHlg.video));
  check('SDR: bt709 · 8-bit', pSdr.video?.colorTransfer === 'bt709' && pSdr.video?.bitDepth === 8, JSON.stringify(pSdr.video));
  check('nhãn giao diện: HLG · PQ · SDR = null', nhanMauNguon(pHlg.video) === 'HLG' && nhanMauNguon(pPq.video) === 'PQ' && nhanMauNguon(pSdr.video) === null);
  const hevcNa = parseProbeOutput(JSON.stringify({
    format: { duration: '1' },
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'hevc', pix_fmt: 'yuv420p10le', bits_per_raw_sample: 'N/A', color_transfer: 'unknown', color_range: 'tv' },
      { index: 1, codec_type: 'audio', codec_name: 'aac', pix_fmt: 'yuv420p10le' },
    ],
  }));
  check('HEVC `bits_per_raw_sample=N/A` ⇒ 10-bit suy từ pix_fmt', hevcNa?.video?.bitDepth === 10, String(hevcNa?.video?.bitDepth));
  check('`unknown` KHÔNG thành khoá (không khai ≠ SDR chắc chắn)', hevcNa?.video?.colorTransfer === undefined && hevcNa?.video?.colorRange === 'tv');
  check('luồng tiếng không mang ô màu', hevcNa?.audio !== undefined && !('pixFmt' in (hevcNa?.audio ?? {})) && !('bitDepth' in (hevcNa?.audio ?? {})));
  const cu = parseProbeOutput(JSON.stringify({ format: { duration: '1' }, streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', width: 8, height: 8 }] }));
  check('probe không khai màu ⇒ object y hệt hôm qua (không khoá màu nào)',
    !!cu?.video && ['colorTransfer', 'colorPrimaries', 'colorSpace', 'colorRange', 'pixFmt', 'bitDepth'].every((k) => !(k in cu.video!)));

  /* ══ A · IDENTITY ═══════════════════════════════════════════════════════════════════════ */
  console.log('\nA · IDENTITY (argv trùng từng byte hôm qua)');
  const ra = join(work, 'ra.mp4');
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  const caCase: Array<[string, Partial<CutRequest>]> = [
    ['precise trơn', {}],
    ['precise + chỉnh màu', { addIns: { chinhMau: { phoiSang: 20 } } }],
    ['copy trơn', { mode: 'copy' }],
    ['copy + khử ồn', { mode: 'copy', addIns: { khuOn: 'vua' } }],
    ['hạ khổ 1080', { settings: { ...CAI, khoHinhRa: 1080 } }],
    ['hevc chip, lô KHÔNG bật 10-bit', { settings: { ...CAI, encoder: 'hevc' }, hwEncoder: 'hevc_videotoolbox' }],
    ['hevc chip, giu10bit=false', { settings: { ...CAI, encoder: 'hevc', giu10bit: false }, hwEncoder: 'hevc_videotoolbox' }],
    ['h264 chip + giu10bit (chỉ HEVC mới có 10-bit)', { settings: { ...CAI, giu10bit: true }, hwEncoder: 'h264_videotoolbox' }],
    ['hevc PHẦN MỀM + giu10bit (libx265 sidecar 8-bit)', { settings: { ...CAI, encoder: 'hevc', giu10bit: true } }],
  ];
  for (const [ten, p] of caCase) {
    const moi = buildCutArgs(yeuCau({ inputPath: SDR, outputPath: ra, probe: pSdr, ...p }));
    const cuArgv = buildCutArgs(yeuCau({ inputPath: SDR, outputPath: ra, probe: khongOMau(pSdr), ...p, settings: { ...(p.settings ?? CAI), giu10bit: undefined } }));
    check(`SDR · ${ten}`, same(moi, cuArgv), `${moi.join(' ')}\n      ≠ ${cuArgv.join(' ')}`);
  }
  for (const p of [pHlg, pPq]) {
    const moi = buildCutArgs(yeuCau({ inputPath: HLG, outputPath: ra, probe: p, mode: 'copy' }));
    const cuArgv = buildCutArgs(yeuCau({ inputPath: HLG, outputPath: ra, probe: khongOMau(p), mode: 'copy' }));
    check(`${nhanMauNguon(p.video)} · copy trơn ⇒ đường stream copy KHÔNG đổi (HDR một mình không ép nén)`, same(moi, cuArgv) && moi.includes('copy'));
  }
  const trf = '/tmp/x.trf';
  check('SDR · lượt đo chống rung trùng byte',
    same(buildDoRungArgs(yeuCau({ inputPath: SDR, outputPath: ra, probe: pSdr, addIns: { chongRung: { muc: 'vua', trfPath: trf } } }))!,
      buildDoRungArgs(yeuCau({ inputPath: SDR, outputPath: ra, probe: null, addIns: { chongRung: { muc: 'vua', trfPath: trf } } }))!));
  const seg = (p: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 's1', startTime: 0, endTime: 4, timelineStart: 0, tag: 'A', isRetained: true, ...p }) as VideoSegment;
  check('clip không ghi đè ⇒ resolveClipAddIns trả null (giữ copy)', resolveClipAddIns(seg()).addIns === null);
  check('clip không ghi đè ⇒ segmentNeedsReencode = false', !segmentNeedsReencode(seg()));
  check('giá trị lạ / null ⇒ không ghi đè', daiMauHopLe('full') === null && daiMauHopLe(null) === null && daiMauHopLe('tv') === 'tv');
  check('chuoiMauNguon(SDR, không ghi đè) = null', chuoiMauNguon({ video: pSdr.video }) === null);

  /* ══ B · HÌNH DẠNG ARGV ═════════════════════════════════════════════════════════════════ */
  console.log('\nB · hình dạng argv');
  const aHlg = buildCutArgs(yeuCau({ inputPath: HLG, outputPath: ra, probe: pHlg }));
  const g = fc(aHlg);
  check('HLG precise ⇒ `[0:v]setpts=PTS-STARTPTS,zscale=tin=arib-std-b67…` đầu đồ thị',
    g.startsWith('[0:v]setpts=PTS-STARTPTS,zscale=tin=arib-std-b67:pin=bt2020:min=bt2020nc:rin=limited:t=linear:p=bt709:npl=203,format=gbrpf32le,'), g);
  check('tonemap mobius 0.8 · desat=0 · đỉnh 1000/203', g.includes(THAM_SO_TONEMAP) && THAM_SO_TONEMAP === 'tonemap=tonemap=mobius:param=0.8:desat=0:peak=4.9261');
  check('đuôi chuỗi: về BT.709 dải hẹp, 8-bit, vẫn nhãn [vbase]', g.includes('zscale=t=bt709:m=bt709:r=limited,format=yuv420p[vbase]'), g);
  const aDu = buildCutArgs(yeuCau({
    inputPath: HLG, outputPath: ra, probe: pHlg,
    addIns: { chongRung: { muc: 'vua', trfPath: trf }, minDa: { min: 40 }, chinhMau: { phoiSang: 10 }, lut: { id: 'x', cuongDo: 1, cubePath: '/tmp/x.cube' } },
  }));
  const gDu = fc(aDu);
  const viTri = (s: string) => gDu.indexOf(s);
  check('thứ tự: màu nguồn < chống rung < mịn da < chỉnh màu < LUT',
    viTri('zscale=tin=') < viTri('vidstabtransform') && viTri('vidstabtransform') < viTri('[vda]') &&
      viTri('[vda]') < viTri('[vmau]') && viTri('[vmau]') < viTri('lut3d'), gDu.slice(0, 400));
  /* Nguồn CÓ tiếng (khử ồn chỉ mở cửa khi có luồng tiếng) — luồng giả chỉ để `planAddIns` biết. */
  const pHlgTieng: ProbeResult = { ...pHlg, audio: { index: 1, codecType: 'audio', codecName: 'aac' } };
  const aNhac = buildCutArgs(yeuCau({ inputPath: HLG, outputPath: ra, probe: pHlgTieng, mode: 'copy', addIns: { khuOn: 'vua' } }));
  const aNhacSdr = buildCutArgs(yeuCau({ inputPath: HLG, outputPath: ra, probe: khongOMau(pHlgTieng), mode: 'copy', addIns: { khuOn: 'vua' } }));
  check('HLG copy + CHỈ khử ồn ⇒ nén lại VÀ nhánh hình qua màu nguồn (không để HLG vào vỏ 709)',
    fc(aNhac).includes('[0:v]setpts=PTS-STARTPTS,zscale=tin=arib-std-b67') && !aNhac.includes('copy') && !aNhac.includes('0:v:0'), aNhac.join(' '));
  check('…còn nguồn SDR cùng hiệu ứng ⇒ nhánh hình vẫn `-map 0:v:0` như hôm qua', aNhacSdr.includes('0:v:0') && !fc(aNhacSdr).includes('zscale'), aNhacSdr.join(' '));
  const aKho = buildCutArgs(yeuCau({ inputPath: HLG, outputPath: ra, probe: pHlg, mode: 'copy', settings: { ...CAI, bitrateRa: 8 } }));
  check('HLG copy + lô ghim bitrate (epNenLai) ⇒ map', fc(aKho).includes('zscale=tin=arib-std-b67'), aKho.join(' '));
  const aPq = buildCutArgs(yeuCau({ inputPath: PQ, outputPath: ra, probe: pPq }));
  check('PQ precise ⇒ tin=smpte2084', fc(aPq).includes('zscale=tin=smpte2084:pin=bt2020'), fc(aPq));
  const gam = chuoiMauNguon({ video: { index: 0, codecType: 'video', codecName: 'hevc', colorTransfer: 'bt2020-10', colorPrimaries: 'bt2020', colorSpace: 'bt2020nc' } });
  check('BT.2020 SDR ⇒ đổi gam, KHÔNG tonemap', gam === 'zscale=tin=bt2020-10:pin=bt2020:min=bt2020nc:t=bt709:p=bt709:m=bt709:r=limited,format=yuv420p', String(gam));
  const doc = chuoiMauNguon({ video: { index: 0, codecType: 'video', codecName: 'h264', colorTransfer: 'arib-std-b67', colorPrimaries: 'bt709:x,drawtext=text=a', colorSpace: "bt709'[x]" } });
  check('metadata lạ KHÔNG lọt vào filtergraph (danh sách trắng)', !!doc && !doc.includes('drawtext') && !doc.includes("'") && !doc.includes('pin=') && !doc.includes('min='), String(doc));

  const aDai = buildCutArgs(yeuCau({ inputPath: SDR, outputPath: ra, probe: pSdr, mode: 'copy', addIns: { daiMau: 'pc' } }));
  check('ghi đè dải trên clip copy ⇒ ÉP nén lại + `zscale=rin=full:r=limited,format=yuv420p`',
    fc(aDai).startsWith('[0:v]setpts=PTS-STARTPTS,zscale=rin=full:r=limited,format=yuv420p[vbase]') && !aDai.includes('copy'), aDai.join(' '));
  check('ghi đè tv trên HDR ⇒ `rin=limited` (ghi đè thắng cờ file)',
    (chuoiMauNguon({ video: { ...pHlg.video!, colorRange: 'pc' }, daiMau: 'tv' }) ?? '').includes('rin=limited'));
  /* Đường lô THẬT: kế hoạch xuất (lô FAST COPY) → argv. */
  const keHoach = buildExportPlan({
    segments: [seg({ id: 'k1', daiMau: 'pc' }), seg({ id: 'k2', startTime: 5, endTime: 9, timelineStart: 5, tag: 'B' })],
    settings: { ...DEFAULT_RENDER_SETTINGS, mode: 'copy' }, sourceName: 'nguon.mp4', addIns: { overlays: [], musicTracks: [] }, sourceDurationSec: 20,
  });
  const [k1, k2] = keHoach.items;
  check('kế hoạch lô copy: clip ghi đè ⇒ precise + lý do «source colour range», clip kia giữ copy',
    k1.mode === 'precise' && (k1.reencodeReason ?? '').includes('source colour range') && k1.addIns?.daiMau === 'pc' && k2.mode === 'copy',
    JSON.stringify({ m1: k1.mode, r: k1.reencodeReason, m2: k2.mode }));
  const argvK1 = buildCutArgs({ inputPath: SDR, outputPath: ra, start: k1.start, end: k1.end, mode: k1.mode, settings: CAI, probe: pSdr, addIns: k1.addIns });
  check('kế hoạch → argv: `zscale=rin=full:r=limited` đầu chuỗi', fc(argvK1).startsWith('[0:v]setpts=PTS-STARTPTS,zscale=rin=full:r=limited'), fc(argvK1));
  check('clip ghi đè ⇒ resolveClipAddIns mang daiMau + segmentNeedsReencode',
    resolveClipAddIns(seg({ daiMau: 'pc' })).addIns?.daiMau === 'pc' && segmentNeedsReencode(seg({ daiMau: 'tv' })));

  const mauMau = { inputPath: HLG, outputPath: '/tmp/o.png', atSec: 0.5, lut: null, mau: { phoiSang: 10 } };
  const oMauCu = buildXemThuMauArgs(mauMau);
  check('ô mẫu màu: vắng mauNguon ⇒ argv trùng byte (null cũng vậy)', same(oMauCu, buildXemThuMauArgs({ ...mauMau, mauNguon: null })));
  const oMauHdr = fc(buildXemThuMauArgs({ ...mauMau, mauNguon: chuoiMauNguon({ video: pHlg.video }) }));
  check('ô mẫu màu nguồn HDR: `[0:v]<màu nguồn>[vsrc]` rồi chỉnh màu đọc [vsrc] (cùng chỗ đứng với lượt render)',
    oMauHdr.startsWith('[0:v]zscale=tin=arib-std-b67') && oMauHdr.includes('[vsrc];[vsrc]'), oMauHdr);

  const rung = buildDoRungArgs(yeuCau({ inputPath: HLG, outputPath: ra, probe: pHlg, addIns: { chongRung: { muc: 'vua', trfPath: trf } } }))!;
  check('lượt đo chống rung đọc CÙNG miền (chuỗi màu nguồn trước vidstabdetect)',
    giuaSau(rung, '-vf').startsWith('zscale=tin=arib-std-b67') && giuaSau(rung, '-vf').includes(',vidstabdetect='), giuaSau(rung, '-vf'));

  const cai10: CutRequest['settings'] = { ...CAI, encoder: 'hevc', giu10bit: true };
  const a10 = buildCutArgs(yeuCau({ inputPath: HLG, outputPath: join(work, 'o.mp4'), probe: pHlg, settings: cai10, hwEncoder: 'hevc_videotoolbox' }));
  check('10-bit: `-profile:v main10 -pix_fmt p010le`, không còn `-pix_fmt yuv420p`',
    giuaSau(a10, '-profile:v') === 'main10' && giuaSau(a10, '-pix_fmt') === 'p010le' && a10.filter((a) => a === '-pix_fmt').length === 1, a10.join(' '));
  check('10-bit + HDR ⇒ đuôi chuỗi `format=yuv420p10le`', fc(a10).includes('r=limited,format=yuv420p10le[vbase]'), fc(a10));
  check('muoiBitHieuLuc: chỉ HEVC + hevc_videotoolbox + bật',
    muoiBitHieuLuc(cai10, 'hevc_videotoolbox') && !muoiBitHieuLuc(cai10, null) && !muoiBitHieuLuc(cai10, 'hevc_nvenc') &&
      !muoiBitHieuLuc({ ...cai10, encoder: 'h264' }, 'hevc_videotoolbox') && !muoiBitHieuLuc({ ...cai10, giu10bit: undefined }, 'hevc_videotoolbox'));
  const xf = buildXfadeArgs({
    a: '/a.mp4', b: '/b.mp4', kieu: 'fade', d: 0.5, lenA: 2, outputPath: '/x.mp4', withAudio: false,
    settings: { ...DEFAULT_RENDER_SETTINGS, encoder: 'hevc', giu10bit: true }, hwEncoder: 'hevc_videotoolbox',
    normalise: { width: 320, height: 240, fps: 30, withAudio: false },
  });
  check('mối nối chuyển cảnh CÙNG độ sâu với mảnh (Main10) — concat không nối hai định dạng', giuaSau(xf, '-pix_fmt') === 'p010le', xf.join(' '));

  /* ══ C · FFMPEG THẬT — HDR ══════════════════════════════════════════════════════════════ */
  console.log('\nC · ffmpeg thật — HDR về BT.709');
  const goc = await bonO(SDR);
  for (const [ten, src, p] of [['HLG', HLG, pHlg], ['PQ', PQ, pPq]] as const) {
    const moi = join(work, `moi-${ten}.mp4`);
    const cuF = join(work, `cu-${ten}.mp4`);
    await ffmpeg(argvApp(yeuCau({ inputPath: src, outputPath: moi, probe: p })));
    await ffmpeg(buildCutArgs(yeuCau({ inputPath: src, outputPath: cuF, probe: khongOMau(p) })));
    const m = await bonO(moi);
    const c = await bonO(cuF);
    const lechMoi = m.map((v, i) => lechMax(v, goc[i]));
    const lechCu = c.map((v, i) => lechMax(v, goc[i]));
    check(`${ten}: bốn ô trả lại mã SDR gốc ±2 (${TEN_O.map((t, i) => `${t} ${lechMoi[i].toFixed(1)}`).join(' · ')})`,
      lechMoi.every((d) => d <= 2), `lệch ${lechMoi.map((d) => d.toFixed(1)).join('/')}`);
    check(`${ten}: ĐỐI CHỨNG DƯƠNG — argv mã cũ lệch ≥ 10 mã ở ô da (đo ${lechCu[1].toFixed(1)})`, lechCu[1] >= 10, `chỉ ${lechCu[1].toFixed(1)}`);
    const trc = await oLuong(moi, 'color_transfer');
    const pri = await oLuong(moi, 'color_primaries');
    check(`${ten}: file ra gắn cờ bt709 / bt709 (không còn cờ HDR trong vỏ 8-bit)`, trc === 'bt709' && pri === 'bt709', `${trc}/${pri}`);
  }
  // Vai sáng: dải HLG 0 → 100 % (10-bit), qua CHÍNH chuỗi của app.
  const DAI = join(work, 'dai-hlg.mp4');
  await ffmpeg([
    '-y', '-v', 'error', '-f', 'lavfi', '-i',
    /* `setparams` BẮT BUỘC: khung lavfi không mang cờ, và FFmpeg 8 lấy cờ của KHUNG thay cho `-color_trc` của
       bộ nén — thiếu dòng này file ra chỉ còn `bt2020nc`, không transfer (đo 24/09). */
    "nullsrc=s=1024x16:r=30:d=1,format=yuv420p10le,geq=lum='64+X*876/1023':cb=512:cr=512,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc:range=tv",
    '-c:v', 'libx264', '-crf', '0', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p10le',
    '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', '-color_range', 'tv', DAI,
  ]);
  const DAI_RA = join(work, 'dai-ra.mkv');
  const pDai = await docProbe(DAI);
  check('dải HLG thử mang cờ HLG thật (probe)', tinHieuHdr(pDai.video) === 'hlg', JSON.stringify(pDai.video));
  const argvDai = argvApp(yeuCau({ inputPath: DAI, outputPath: DAI_RA, probe: pDai }));
  // Lossless để đếm mức: thay bộ nén của argv bằng ffv1 (chuỗi lọc giữ nguyên từng byte).
  const iC = argvDai.indexOf('-c:v');
  const argvDaiLl = [...argvDai.slice(0, iC), '-c:v', 'ffv1', '-an', DAI_RA];
  await ffmpeg(argvDaiLl);
  const hang = await hangY(DAI_RA, 1024, 6);
  const tren = hang.slice(Math.round(0.75 * 1023));
  const donDieu = hang.every((v, i) => i === 0 || v >= hang[i - 1]);
  check(`vai sáng HLG: đơn điệu, còn ${new Set(tren).size} mức phân biệt phía trên trắng tham chiếu (≥ 8; cắt phẳng = 2)`,
    donDieu && new Set(tren).size >= 8, `đơn điệu=${donDieu} mức=${new Set(tren).size}`);

  /* ══ D · FFMPEG THẬT — GHI ĐÈ DẢI ═══════════════════════════════════════════════════════ */
  console.log('\nD · ffmpeg thật — ghi đè dải màu');
  const A_TV_FULL = join(work, 'a-tv-full.mp4');
  const B_PC_TV = join(work, 'b-pc-tv.mp4');
  await ffmpeg(['-y', '-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=s=256x16:r=30:d=1,format=yuv420p,geq=lum=X:cb=128:cr=128,setparams=range=tv',
    '-c:v', 'libx264', '-crf', '0', '-preset', 'ultrafast', '-color_range', 'tv', A_TV_FULL]);
  await ffmpeg(['-y', '-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=s=256x16:r=30:d=1,format=yuv420p,geq=lum=16+X*219/255:cb=128:cr=128,setparams=range=pc',
    '-c:v', 'libx264', '-crf', '0', '-preset', 'ultrafast', '-color_range', 'pc', B_PC_TV]);
  for (const [ten, src, dai] of [['khai tv, nội dung 0…255', A_TV_FULL, 'pc'], ['khai pc, nội dung 16…235', B_PC_TV, 'tv']] as const) {
    const p = await docProbe(src);
    const moi = join(work, `dai-moi-${dai}.mp4`);
    const cuF = join(work, `dai-cu-${dai}.mp4`);
    await ffmpeg(argvApp(yeuCau({ inputPath: src, outputPath: moi, probe: p, mode: 'copy', addIns: { daiMau: dai } })));
    await ffmpeg(buildCutArgs(yeuCau({ inputPath: src, outputPath: cuF, probe: khongOMau(p) })));
    const m = await hangYTho(moi);
    const c = await hangYTho(cuF);
    const coM = await oLuong(moi, 'color_range');
    const coC = await oLuong(cuF, 'color_range');
    check(`${ten} + ghi đè «${dai}» ⇒ đen ${m.min} · trắng ${m.max} trong 16±1…235±1, cờ «${coM}» ≠ pc`,
      Math.abs(m.min - 16) <= 1 && Math.abs(m.max - 235) <= 1 && coM !== 'pc', `${m.min}…${m.max} cờ ${coM}`);
    const loiCu = dai === 'pc' ? c.min <= 4 : coC === 'pc';
    check(`${ten}: ĐỐI CHỨNG DƯƠNG — mã cũ giữ lỗi (${dai === 'pc' ? `đen ${c.min} dưới 16` : `cờ ${coC}, bạc màu`})`, loiCu, `${c.min}…${c.max} cờ ${coC}`);
  }

  /* ══ E · FFMPEG THẬT — 10-BIT (VideoToolbox) ════════════════════════════════════════════ */
  console.log('\nE · ffmpeg thật — giữ 10-bit (HEVC Main10, VideoToolbox)');
  const chip = await ffmpeg(['-hide_banner', '-encoders']).then((r) => r.stdout.includes('hevc_videotoolbox')).catch(() => false);
  if (!chip) {
    console.log('  · bỏ qua: sidecar không có hevc_videotoolbox');
  } else {
    const GRAD = join(work, 'grad10.mp4');
    await ffmpeg(['-y', '-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=s=512x64:r=30:d=1,format=yuv420p10le,geq=lum=300+X/8:cb=512:cr=512',
      '-c:v', 'libx264', '-crf', '0', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p10le', ...CO_709, GRAD]);
    const pG = await docProbe(GRAD);
    const hw: HwEncoder = 'hevc_videotoolbox';
    const r10 = join(work, 'g10.mp4');
    const r8 = join(work, 'g8.mp4');
    await ffmpeg(buildCutArgs(yeuCau({ inputPath: GRAD, outputPath: r10, probe: pG, settings: cai10, hwEncoder: hw })));
    await ffmpeg(buildCutArgs(yeuCau({ inputPath: GRAD, outputPath: r8, probe: pG, settings: { ...cai10, giu10bit: undefined }, hwEncoder: hw })));
    const n10 = new Set((await hangY(r10, 512, 32))).size;
    const n8 = new Set((await hangY(r8, 512, 32))).size;
    const prof = await oLuong(r10, 'profile');
    check(`bật 10-bit ⇒ ${prof} · dải trời còn ${n10} mức (≥ 60)`, prof === 'Main 10' && n10 >= 60, `${prof} ${n10}`);
    check(`ĐỐI CHỨNG DƯƠNG — tắt ⇒ 8-bit còn ${n8} mức (≤ 20)`, n8 <= 20, String(n8));
    check('file Main10 mang hvc1 (mở được trên Apple)', (await oLuong(r10, 'codec_tag_string')) === 'hvc1');
    const h10 = join(work, 'hlg10.mp4');
    await ffmpeg(buildCutArgs(yeuCau({ inputPath: HLG, outputPath: h10, probe: pHlg, settings: cai10, hwEncoder: hw })));
    const t10 = [await oLuong(h10, 'profile'), await oLuong(h10, 'color_transfer'), await oLuong(h10, 'color_primaries')].join('/');
    check(`HLG + 10-bit ⇒ ${t10}`, t10 === 'Main 10/bt709/bt709', t10);
  }

  /* ══ F · CON DẤU ════════════════════════════════════════════════════════════════════════ */
  console.log('\nF · con dấu');
  const dau = (s: VideoSegment) => segmentFingerprint(s, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS);
  check('ô 24: vắng = null = giá trị lạ (không stale oan)',
    dau(seg()) === dau(seg({ daiMau: null })) && dau(seg()) === dau(seg({ daiMau: 'full' as never })));
  check('ô 24: tv ≠ pc ≠ vắng', new Set([dau(seg()), dau(seg({ daiMau: 'tv' })), dau(seg({ daiMau: 'pc' }))]).size === 3);
  check('ô 24 nằm NGAY TRƯỚC ô thiết lập lô', dau(seg({ daiMau: 'pc' })).split('|').at(-2) === 'pc');
  const lo = (x: Partial<RenderSettings>) => batchDigestOf({ ...DEFAULT_RENDER_SETTINGS, ...x });
  check('ô 14: bật giu10bit ⇒ con dấu lô đổi', lo({ giu10bit: true }) !== lo({}));
  check('hỏi nguồn: tinHieuHdr', tinHieuHdr(pHlg.video) === 'hlg' && tinHieuHdr(pSdr.video) === null && tinHieuHdr(pPq.video) === 'pq');

  rmSync(work, { recursive: true, force: true });
  console.log(`\n${failures.length === 0 ? '✓ XANH' : '✗ ĐỎ'} — check:cut:hdr ${soPhep} phép${PHA ? ' (HDR_PHA=1)' : ''}`);
  if (failures.length) {
    for (const f of failures) console.log(`  ✗ ${f.split('\n')[0]}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
});
