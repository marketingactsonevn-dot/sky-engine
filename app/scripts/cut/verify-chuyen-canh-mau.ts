/**
 * GATE HM-FC-13 — MƯỜI HAI KIỂU CHUYỂN CẢNH MỚI + Ô XEM MẪU DỰNG BẰNG FFMPEG (24/09).
 * Chạy sau `verify-chuyen-canh.ts` trong `npm run check:cut:chuyencanh`.
 *
 *   A · DANH SÁCH — 22 kiểu: tám tên cũ còn nguyên, 12 tên xfade mới, 2 kiểu riêng («tim», «loesang»);
 *       MỖI tên xfade là tên thật của sidecar (`-h filter=xfade`), kiểu riêng thì KHÔNG trùng tên sidecar
 *       và sidecar có đủ mắt lọc chúng cần; kẹp · store · lưu–mở · con dấu nhóm nhận tên mới.
 *   B · IDENTITY — 20 kiểu xfade qua `chuoiChuyenCanh` = khuôn cũ; `buildXfadeArgs` tám tên cũ trùng TỪNG BYTE.
 *   C · MỘT HÀM CHUỖI — argv ô mẫu mang đúng `chuoiChuyenCanh`; `oMauChuyenCanh.ts`/`chuyenCanhRieng.ts`
 *       không tự gõ `xfade=`; khổ ô theo khổ nhóm.
 *   D · RENDER THẬT TỪNG KIỂU (sidecar): mảnh cắt MỘT lần bằng kế hoạch nhóm thật, mối nối từng kiểu
 *       ⇒ exit 0, dài = tổng − d; ô mẫu từng kiểu ⇒ exit 0, dài = giữ + d + giữ; khung GIỮA ô mẫu vs
 *       khung GIỮA file nối (cùng tiến độ P = 0,5) PSNR ≥ 45 dB. ĐỐI CHỨNG DƯƠNG: cùng phép đo giữa
 *       ô mẫu kiểu X và file nối kiểu Y khác, hay ô P = 0,5 vs file P = 0,2 ⇒ phải tụt xa dưới ngưỡng.
 *   E · NativeEngine THẬT với IPC giả chạy ffmpeg thật: hai tầng cache (khung / video), lượt trùng khoá
 *       chạy MỘT ffmpeg, đổi kiểu không trích lại khung; cuối lô quét sân ⇒ sổ cache đi theo.
 *   G · LÁT B RENDER THẬT: hình học trái tim (giữa cửa sổ tâm = B, góc = A; khung cuối cửa sổ kín B), loé
 *       sáng (đỉnh trắng, hai đầu = A/B), biên thời gian (offset 0, d = lenB, d·fps lẻ) dài bằng mối
 *       `fade` cùng tham số ± 1 khung, ProRes 10-bit không bị ép qua 8-bit ở đường hình chính.
 *   F · BẢNG THUỘC TÍNH THẬT (jsdom + vite): ba nhóm, 22 kiểu; ô mẫu gọi engine với giây NGUỒN đúng
 *       (clip 2×), khổ nhóm, giây đã kẹp; đổi kiểu ⇒ gọi lại; khung xem phát ⇒ ô đứng; bản web
 *       (engine không có phương thức) ⇒ không ô; clip không chuyển cảnh ⇒ không ô, không gọi.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { buildXfadeArgs, chuoiChuyenCanh, matXfade, num } from '../../src/cut/engine/ffmpegArgs';
import { CHUYEN_CANH_RIENG, KIEU_CHUYEN_CANH_RIENG, laKieuRieng } from '../../src/cut/engine/chuyenCanhRieng';
import {
  O_MAU_CHUYEN_CANH,
  buildKhungThamChieuArgs,
  buildOMauChuyenCanhArgs,
  khoOMauChuyenCanh,
} from '../../src/cut/engine/oMauChuyenCanh';
import { KIEU_CHUYEN_CANH } from '../../src/cut/engine/types';
import type { KieuChuyenCanh, KieuXfade } from '../../src/cut/engine/types';
import { kepChuyenCanh } from '../../src/cut/core/chuyenCanh';
import { mergeOrderOf } from '../../src/cut/core/fingerprint';
import { duToanNhomGop } from '../../src/cut/engine/nhomGop';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { ProbeResult, RenderSettings } from '../../src/cut/core/types';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import type { VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
const APP = fileURLToPath(new URL('../..', import.meta.url));
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

let passed = 0;
let failed = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${ten}${chiTiet ? `\n      ${chiTiet}` : ''}`);
  }
}

const TAM_TEN_CU: readonly KieuXfade[] = ['fade', 'dissolve', 'fadeblack', 'fadewhite', 'wipeleft', 'wiperight', 'slideleft', 'slideright'];
const MUOI_HAI_TEN_MOI: readonly string[] = [
  'fadegrays', 'hblur', 'smoothleft', 'smoothright', 'coverleft', 'coverright', 'revealleft', 'revealright',
  'circleopen', 'circleclose', 'radial', 'zoomin',
];
const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/ra', chuanAmLuong: false, encoder: 'h264' };
const NORM = { width: 480, height: 270, fps: 30, withAudio: false };

const clip = (id: string, thuTu: number, dai: number, them: Partial<VideoSegment> = {}): VideoSegment =>
  ({
    id,
    tag: id,
    rawFileName: `${id}.mp4`,
    timelineStart: thuTu * 10,
    startTime: thuTu * 10,
    endTime: thuTu * 10 + dai,
    isRetained: true,
    ...them,
  }) as VideoSegment;

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiA(): Promise<void> {
  console.log('\n─── A · DANH SÁCH 20 kiểu — tên thật của sidecar, qua mọi cửa');
  check('KIEU_CHUYEN_CANH có đúng 22 kiểu, không trùng', KIEU_CHUYEN_CANH.length === 22 && new Set(KIEU_CHUYEN_CANH).size === 22, KIEU_CHUYEN_CANH.join(','));
  check('tám tên cũ ĐỨNG ĐẦU, đúng thứ tự cũ', TAM_TEN_CU.every((k, i) => KIEU_CHUYEN_CANH[i] === k));
  check('mười hai tên xfade mới đều có mặt', MUOI_HAI_TEN_MOI.every((k) => (KIEU_CHUYEN_CANH as readonly string[]).includes(k)));
  check('hai kiểu riêng «tim», «loesang» đứng CUỐI và `laKieuRieng` nhận đúng hai kiểu ấy',
    KIEU_CHUYEN_CANH.slice(-2).join(',') === 'tim,loesang' && KIEU_CHUYEN_CANH.filter(laKieuRieng).join(',') === KIEU_CHUYEN_CANH_RIENG.join(','));

  if (existsSync(FFMPEG)) {
    const { stdout } = await run(FFMPEG, ['-hide_banner', '-h', 'filter=xfade']);
    const coTrongSidecar = new Set(Array.from(stdout.matchAll(/^\s{5}(\w+)\s+-?\d+\s+\.\.FV/gm), (m) => m[1]));
    const tenXfade = KIEU_CHUYEN_CANH.filter((k) => !laKieuRieng(k));
    const thieu = tenXfade.filter((k) => !coTrongSidecar.has(k));
    check(`MỖI tên xfade (${tenXfade.length}) là một kiểu có thật của sidecar (${coTrongSidecar.size} kiểu đọc được)`, coTrongSidecar.size >= 58 && thieu.length === 0, `thiếu: ${thieu.join(',')}`);
    /* ĐỐI CHỨNG DƯƠNG của phép đọc trên: một tên bịa không được lọt. */
    check('[đối chứng] tên bịa «heartshape» KHÔNG có trong danh sách đọc được', !coTrongSidecar.has('heartshape'));
    check('kiểu riêng KHÔNG trùng tên một kiểu xfade của sidecar (không bao giờ bị hiểu nhầm)', KIEU_CHUYEN_CANH_RIENG.every((k) => !coTrongSidecar.has(k)));
    const { stdout: boLoc } = await run(FFMPEG, ['-hide_banner', '-filters']);
    const coLoc = (ten: string) => new RegExp(`^ \\S+ ${ten}\\s`, 'm').test(boLoc);
    const canLoc = ['split', 'trim', 'concat', 'color', 'geq', 'scale', 'maskedmerge', 'xfade'];
    check(`sidecar có đủ mắt lọc hai kiểu riêng cần (${canLoc.join(' · ')})`, canLoc.every(coLoc), canLoc.filter((x) => !coLoc(x)).join(','));
    check('[đối chứng] bộ đọc mắt lọc nói KHÔNG cho mắt bịa «timheart»', !coLoc('timheart'));
  } else console.log('  bỏ qua phép sidecar: chưa có ffmpeg');

  for (const k of MUOI_HAI_TEN_MOI as KieuChuyenCanh[]) {
    const kep = kepChuyenCanh({ kieu: k, giay: 0.5 }, 3, 3);
    if (kep?.kieu !== k || kep.giay !== 0.5) check(`kepChuyenCanh nhận «${k}»`, false, JSON.stringify(kep));
  }
  check('kepChuyenCanh nhận cả 12 tên mới (kẹp như cũ)', MUOI_HAI_TEN_MOI.every((k) => kepChuyenCanh({ kieu: k as KieuChuyenCanh, giay: 9 }, 2, 3)?.giay === 2));
  check('[đối chứng] kepChuyenCanh vẫn từ chối tên bịa', kepChuyenCanh({ kieu: 'heart' as never, giay: 0.5 }, 3, 3) === null);

  const { useStore } = await import('../../src/cut/store/useStore');
  useStore.getState().clearAll();
  useStore.setState({ segments: [clip('A', 0, 6, { mergeGroupId: 'G' }), clip('B', 1, 6, { mergeGroupId: 'G' })] });
  check('store nhận «circleopen» trên clip có clip kế cùng nhóm', useStore.getState().setSegmentTransition('A', { kieu: 'circleopen', giay: 0.5 }) === true);
  check('…và ghi đúng kiểu', useStore.getState().segments[0].chuyenCanhRa?.kieu === 'circleopen');
  check('[đối chứng] store từ chối tên bịa', useStore.getState().setSegmentTransition('A', { kieu: 'heart' as never, giay: 0.5 }) === false);

  const luu = (segs: VideoSegment[]) =>
    JSON.stringify(buildProjectDocument({
      segments: segs, overlays: [], musicTracks: [], tracks: [], cutSettings: DEFAULT_RENDER_SETTINGS, sources: [], autoSnapping: false, mainTrackMagnet: false,
    } as never));
  const mo = parseProjectDocument(luu([
    clip('A', 0, 8, { mergeGroupId: 'G', chuyenCanhRa: { kieu: 'radial', giay: 0.75 } }),
    clip('B', 1, 8, { mergeGroupId: 'G' }),
  ])).segments[0];
  check('lưu → mở giữ nguyên «radial» 0,75 s', mo.chuyenCanhRa?.kieu === 'radial' && mo.chuyenCanhRa?.giay === 0.75, JSON.stringify(mo.chuyenCanhRa));

  const nhom = (kieu: KieuChuyenCanh) => [
    clip('A', 0, 8, { mergeGroupId: 'G', chuyenCanhRa: { kieu, giay: 0.5 } }),
    clip('B', 1, 8, { mergeGroupId: 'G' }),
  ];
  const dauFade = mergeOrderOf(nhom('fade')[0], nhom('fade'));
  const dauZoom = mergeOrderOf(nhom('zoomin')[0], nhom('zoomin'));
  check('con dấu nhóm mang tên kiểu mới (`A~zoomin:0.50`) và KHÁC con dấu `fade`', !!dauZoom?.includes('A~zoomin:0.50') && dauZoom !== dauFade, `${dauFade} | ${dauZoom}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
function khoiB(): void {
  console.log('\n─── B · IDENTITY — kiểu xfade: argv trùng TỪNG BYTE khuôn trước HM-FC-13');
  /* Khuôn cũ chép NGUYÊN VĂN từ `buildXfadeArgs` trước mục này (dòng `const chains = [...]`). */
  const khuonCu = (kieu: string, d: number, offset: number) =>
    `[0:v][1:v]xfade=transition=${kieu}:duration=${num(d)}:offset=${num(offset)}[v]`;
  let lech = 0;
  let dem = 0;
  for (const kieu of TAM_TEN_CU) {
    for (const [d, lenA] of [[1, 3], [0.5, 2.25], [0.333333, 1.5], [5, 2], [0.004, 7.12345]] as const) {
      dem += 1;
      const argv = buildXfadeArgs({ a: 'a.mp4', b: 'b.mp4', kieu, d, lenA, outputPath: 'o.mp4', withAudio: true, settings, normalise: { ...NORM, withAudio: true } });
      const dd = Math.max(0.01, d);
      if (argv[argv.indexOf('-filter_complex') + 1] !== `${khuonCu(kieu, dd, Math.max(0, lenA - dd))};[0:a][1:a]acrossfade=d=${num(dd)}[a]`) lech += 1;
      if (`[0:v][1:v]${matXfade(kieu, dd, Math.max(0, lenA - dd))}[v]` !== khuonCu(kieu, dd, Math.max(0, lenA - dd))) lech += 1;
    }
  }
  check(`${dem} ca (8 kiểu × 5 cặp d/lenA): filter_complex của mối nối trùng từng byte khuôn cũ`, lech === 0, `${lech} ca lệch`);
  const tenXfade = KIEU_CHUYEN_CANH.filter((k): k is KieuXfade => !laKieuRieng(k));
  const lechMoi = tenXfade.filter((k) => JSON.stringify(chuoiChuyenCanh('0:v', '1:v', 'v', k, 0.5, 2.5, { rong: 480, cao: 270, fps: 30 })) !== JSON.stringify([khuonCu(k, 0.5, 2.5)]));
  check(`chuoiChuyenCanh của ${tenXfade.length} kiểu xfade = ĐÚNG một mắt khuôn cũ (không nhánh riêng nào lọt vào)`, lechMoi.length === 0, lechMoi.join(','));
  /* PHỦ KÍN Ở KHUNG CUỐI — tính giải tích trên CHÍNH hằng của `CHUYEN_CANH_RIENG` (cùng phép của biểu thức
     `geq`): khung cuối cửa sổ có q = 1 − 1/(fps·d); bốn góc khung phải nằm trong đường tim ở MỌI tỉ lệ
     khung studio dùng. Không có biên `phuKinTai` thì hai góc DƯỚI của 16:9 hở một khe (f = +0,0007). */
  const trongTim = (x: number, y: number) => (x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0;
  const ho: string[] = [];
  for (const tiLe of [16 / 9, 9 / 16, 1, 4 / 5, 21 / 9]) {
    for (const d of [0.25, 0.5, 1, 2]) {
      const q = 1 - 1 / (30 * d);
      const s = (q * Math.hypot(tiLe, 1)) / 2 / CHUYEN_CANH_RIENG.banKinhTimNhoNhat / CHUYEN_CANH_RIENG.phuKinTai;
      for (const [gx, gy] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        if (!trongTim((gx * tiLe * 0.5) / s, (gy * 0.5) / s + CHUYEN_CANH_RIENG.tamY)) ho.push(`${tiLe.toFixed(2)}·d${d}·(${gx},${gy})`);
      }
    }
  }
  check('tim: khung cuối cửa sổ phủ kín 4 góc ở 5 tỉ lệ khung × d ∈ {0,25; 0,5; 1; 2} s @30 fps (giải tích)', ho.length === 0, ho.join(' '));
  const tim = chuoiChuyenCanh('0:v', '1:v', 'v', 'tim', 0.5, 2.5, { rong: 480, cao: 270, fps: 30 });
  check('«tim» ⇒ đồ thị cửa sổ (split · trim · maskedmerge · concat), KHÔNG `xfade=transition=tim`',
    tim.length > 3 && tim.some((c) => c.includes('maskedmerge')) && tim.at(-1)?.endsWith('concat=n=3:v=1:a=0[v]') === true && !tim.join(';').includes('transition=tim'), tim.join(';'));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
function khoiC(): void {
  console.log('\n─── C · MỘT MẮT LỌC cho mối nối và ô mẫu; khổ ô theo khổ nhóm');
  for (const kieu of ['circleopen', 'fade', 'hblur', 'tim', 'loesang'] as const) {
    const argv = buildOMauChuyenCanhArgs({ khungA: 'a.png', khungB: 'b.png', kieu, giay: 0.75, rong: 480, cao: 270, outputPath: 'o.mp4' });
    const fc = argv[argv.indexOf('-filter_complex') + 1] ?? '';
    const mong = chuoiChuyenCanh('a', 'b', 'v', kieu, 0.75, O_MAU_CHUYEN_CANH.giu, { rong: 480, cao: 270, fps: O_MAU_CHUYEN_CANH.fps }).join(';');
    check(`ô mẫu «${kieu}» mang ĐÚNG chuoiChuyenCanh(kiểu, 0,75, giữ ${O_MAU_CHUYEN_CANH.giu}, khổ ô)`, fc.endsWith(mong), fc);
  }
  const nguon = readFileSync(new URL('../../src/cut/engine/oMauChuyenCanh.ts', import.meta.url), 'utf8');
  check('oMauChuyenCanh.ts KHÔNG tự gõ `xfade=` (chuỗi chỉ đến từ chuoiChuyenCanh)', !/xfade=/.test(nguon) && /chuoiChuyenCanh\(/.test(nguon));
  const nguonRieng = readFileSync(new URL('../../src/cut/engine/chuyenCanhRieng.ts', import.meta.url), 'utf8');
  check('chuyenCanhRieng.ts KHÔNG tự gõ `xfade=` và KHÔNG import ffmpegArgs (đồ nghề truyền vào)',
    !/xfade=/.test(nguonRieng) && !/from '\.\/ffmpegArgs'/.test(nguonRieng) && /cu\.num\(/.test(nguonRieng));
  const argvCu = readFileSync(new URL('../../src/cut/engine/ffmpegArgs.ts', import.meta.url), 'utf8');
  check('ffmpegArgs.ts có ĐÚNG MỘT chỗ gõ `xfade=transition=` (trong matXfade)', (argvCu.match(/xfade=transition=/g) ?? []).length === 1);
  const kho = (w?: number, h?: number) => JSON.stringify(khoOMauChuyenCanh(w, h));
  check('khổ ô: 1920×1080 ⇒ 480×270', kho(1920, 1080) === '{"rong":480,"cao":270}', kho(1920, 1080));
  check('khổ ô: 1080×1920 (dọc) ⇒ chặn cao 360 ⇒ 202×360', kho(1080, 1920) === '{"rong":202,"cao":360}', kho(1080, 1920));
  check('khổ ô: chưa biết khổ ⇒ 16:9 480×270', kho() === '{"rong":480,"cao":270}', kho());
  check('khổ ô: 4:3 lẻ ⇒ số chẵn (480×360)', kho(1440, 1080) === '{"rong":480,"cao":360}', kho(1440, 1080));
  const trich = buildKhungThamChieuArgs({ a: { path: '/n/a.mov', atSec: 1.25 }, b: { path: '/n/b.mov', atSec: 7 }, rong: 480, cao: 270, raA: 'a.png', raB: 'b.png' });
  check('lượt trích: MỘT lệnh, hai -ss trước hai -i, hai đầu ra PNG một khung',
    trich.filter((x) => x === '-i').length === 2 && trich[trich.indexOf('-ss') + 1] === '1.250' && trich.filter((x) => x === '-frames:v').length === 2 && trich.at(-1) === 'b.png', trich.join(' '));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
async function psnr(a: string, taiA: number, b: string, taiB: number): Promise<number> {
  const { stderr } = await run(FFMPEG, [
    '-hide_banner', '-ss', String(taiA), '-i', a, '-ss', String(taiB), '-i', b,
    '-filter_complex', '[0:v]trim=end_frame=1,format=yuv420p[x];[1:v]trim=end_frame=1,format=yuv420p[y];[x][y]psnr',
    '-f', 'null', '-',
  ]);
  const m = /average:(inf|[\d.]+)/.exec(stderr);
  if (!m) return Number.NaN;
  return m[1] === 'inf' ? Infinity : Number(m[1]);
}
const doDai = async (p: string) => Number((await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p])).stdout.trim());

async function khoiD(work: string): Promise<void> {
  console.log('\n─── D · RENDER THẬT từng kiểu — mối nối thật vs ô mẫu, cùng tiến độ');
  /* Hai khung TĨNH có cấu trúc (dải màu + lưới) — tĩnh để khung giữa của mối nối thật (hai đoạn
     «đang chạy») và của ô mẫu (hai khung đứng) là CÙNG một phép tính; lưới để kiểu hình học không
     trùng nhau nhờ may mắn trên một mặt phẳng trơn. */
  const tinhA = join(work, 'tinh-a.png');
  const tinhB = join(work, 'tinh-b.png');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    'gradients=s=480x270:c0=0x1f4e8c:c1=0xf2c14e:x0=0:y0=0:x1=480:y1=270:speed=0:seed=1,drawgrid=w=60:h=45:t=2:c=white@0.5',
    '-frames:v', '1', tinhA]);
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    'gradients=s=480x270:c0=0xd94f70:c1=0x2bb3a3:c2=0xf5f0e6:n=3:x0=480:y0=0:x1=0:y1=270:speed=0:seed=2,drawgrid=w=80:h=54:t=3:c=black@0.4',
    '-frames:v', '1', tinhB]);
  /* Nguồn 4 s: 2 s khung A rồi 2 s khung B, 30 fps, nén KHÔNG MẤT (qp 0) để mọi lệch đo được là của
     đường dựng, không của nguồn. */
  const nguon = join(work, 'nguon.mp4');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', '30', '-t', '2', '-i', tinhA,
    '-loop', '1', '-framerate', '30', '-t', '2', '-i', tinhB, '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]',
    '-map', '[v]', '-c:v', 'libx264', '-qp', '0', '-preset', 'ultrafast', '-g', '30', nguon]);

  const probe: ProbeResult = {
    durationSec: 4, sizeBytes: statSync(nguon).size, formatName: 'mov,mp4', bitrateBps: 0,
    streams: [{ index: 0, codecType: 'video', codecName: 'h264', width: 480, height: 270, fps: 30 }],
    video: { index: 0, codecType: 'video', codecName: 'h264', width: 480, height: 270, fps: 30 },
  };
  const san = join(work, 'san');
  mkdirSync(san, { recursive: true });
  const D = 1;
  const keHoach = (kieu: KieuChuyenCanh) => duToanNhomGop({
    task: { id: 'G', outputName: 'reel.mp4', start: 0, end: 4, mode: 'copy', pieces: [
      { start: 0, end: 2, mode: 'copy', chuyenCanhRa: { kieu, giay: D } },
      { start: 2, end: 4, mode: 'copy' },
    ] },
    sourcePath: nguon, probe, settings, stageDir: san, outputPath: join(work, 'reel.mp4'),
  });

  /* MẢNH CẮT MỘT LẦN — và đó là một phép thử luôn: argv của mảnh KHÔNG phụ thuộc kiểu chuyển cảnh. */
  const k0 = keHoach('fade');
  const manhGiongNhau = KIEU_CHUYEN_CANH.every((k) => JSON.stringify(keHoach(k).manh) === JSON.stringify(k0.manh));
  check('argv của MẢNH không đổi theo kiểu chuyển cảnh (chỉ mối nối đổi)', manhGiongNhau);
  check('kế hoạch nhóm: một mối nối, mảnh chuẩn hoá về 480×270 (khổ nguồn đầu)',
    k0.manhNoi.length === 1 && k0.manh.every((m) => m.args.join(' ').includes('scale=w=480:h=270')), k0.manh[0]?.args.join(' '));
  for (const m of k0.manh) await run(FFMPEG, m.args);

  /* Khung tham chiếu cho ô mẫu: A ở đầu cửa sổ chuyển cảnh (lenA − d = 1 s), B ở cuối (2 + d = 3 s). */
  const khungA = join(work, 'k-a.png');
  const khungB = join(work, 'k-b.png');
  await run(FFMPEG, buildKhungThamChieuArgs({ a: { path: nguon, atSec: 2 - D }, b: { path: nguon, atSec: 2 + D }, rong: 480, cao: 270, raA: khungA, raB: khungB }));
  check('lượt trích ra hai PNG', existsSync(khungA) && existsSync(khungB));

  const KHUNG = 1 / 30;
  const TAI_O = O_MAU_CHUYEN_CANH.giu + D / 2; // P = 0,5 trong ô mẫu
  const TAI_NOI = 2 - D + D / 2; // P = 0,5 trong file nối
  /* HAI PHÉP PSNR, và vì sao phải hai. Mối nối thật nén CRF 20; «dissolve» là nhiễu cứng TỪNG ĐIỂM
     (ngưỡng ngẫu nhiên theo toạ độ) — đúng loại hình H.264 làm mất nhiều nhất, nên PSNR của nó
     tụt vì BỘ NÉN của file ra chứ không vì ô mẫu tính sai. Phép TOÁN (một mắt lọc cho hai đường)
     đo trên bản KHÔNG MẤT của CHÍNH hai argv — chỉ đổi cờ nén (`-crf` → `-qp 0`), filtergraph
     giữ nguyên từng byte. Phép «như Boss thấy» đo trên file nén thật và báo số từng kiểu. */
  const khongMat = (argv: string[], tuCrf: boolean): string[] => {
    const a = argv.slice();
    const i = a.indexOf('-crf');
    if (i >= 0) a.splice(i, 2, '-qp', '0');
    const j = a.indexOf('-preset');
    if (tuCrf && j >= 0) a[j + 1] = 'ultrafast';
    return a;
  };
  const soPsnr: Array<[string, number]> = [];
  const soPsnrNen: Array<[string, number]> = [];
  let hongNoi = 0;
  let hongO = 0;
  const giuLai: Record<string, { noi: string; o: string }> = {};
  for (const kieu of KIEU_CHUYEN_CANH) {
    const ke = keHoach(kieu);
    const noi = join(work, `noi-${kieu}.mp4`);
    const argvNoi = ke.manhNoi[0].args.slice(0, -1).concat(noi);
    try {
      await run(FFMPEG, argvNoi);
    } catch (e) {
      hongNoi += 1;
      check(`mối nối «${kieu}» exit 0`, false, String((e as { stderr?: string }).stderr ?? e).slice(0, 300));
      continue;
    }
    const dNoi = await doDai(noi);
    if (Math.abs(dNoi - (4 - D)) > KHUNG + 0.01) {
      hongNoi += 1;
      check(`mối nối «${kieu}» dài 3 s ± 1 khung`, false, String(dNoi));
    }
    const o = join(work, `o-${kieu}.mp4`);
    try {
      await run(FFMPEG, buildOMauChuyenCanhArgs({ khungA, khungB, kieu, giay: D, rong: 480, cao: 270, outputPath: o }));
    } catch (e) {
      hongO += 1;
      check(`ô mẫu «${kieu}» exit 0`, false, String((e as { stderr?: string }).stderr ?? e).slice(0, 300));
      continue;
    }
    const dO = await doDai(o);
    if (Math.abs(dO - (2 * O_MAU_CHUYEN_CANH.giu + D)) > KHUNG + 0.01) {
      hongO += 1;
      check(`ô mẫu «${kieu}» dài ${2 * O_MAU_CHUYEN_CANH.giu + D} s ± 1 khung`, false, String(dO));
    }
    soPsnrNen.push([kieu, await psnr(o, TAI_O, noi, TAI_NOI)]);
    giuLai[kieu] = { noi, o };
    const noiKm = join(work, `noi-km-${kieu}.mp4`);
    const oKm = join(work, `o-km-${kieu}.mp4`);
    await run(FFMPEG, khongMat(argvNoi.slice(0, -1).concat(noiKm), true));
    await run(FFMPEG, khongMat(buildOMauChuyenCanhArgs({ khungA, khungB, kieu, giay: D, rong: 480, cao: 270, outputPath: oKm }), false));
    soPsnr.push([kieu, await psnr(oKm, TAI_O, noiKm, TAI_NOI)]);
  }
  check(`${KIEU_CHUYEN_CANH.length} mối nối thật: exit 0, dài = 2 + 2 − 1 = 3 s ± 1 khung`, hongNoi === 0);
  check(`${KIEU_CHUYEN_CANH.length} ô mẫu: exit 0, dài = ${O_MAU_CHUYEN_CANH.giu} + 1 + ${O_MAU_CHUYEN_CANH.giu} s ± 1 khung`, hongO === 0);
  const inSo = (ds: Array<[string, number]>) => ds.map(([k, p]) => `${k} ${Number.isFinite(p) ? p.toFixed(1) : p}`).join(' · ');
  const duoi = soPsnr.filter(([, p]) => !(p >= 45));
  console.log(`      PSNR phép TOÁN (không mất) ô mẫu ↔ file nối, P = 0,5: ${inSo(soPsnr)}`);
  check(`MỘT phép toán: khung giữa ô mẫu ≡ khung giữa mối nối, PSNR ≥ 45 dB cho CẢ ${soPsnr.length} kiểu (thấp nhất ${Math.min(...soPsnr.map(([, p]) => p)).toFixed(1)} dB)`,
    soPsnr.length === KIEU_CHUYEN_CANH.length && duoi.length === 0, duoi.map(([k, p]) => `${k} ${p.toFixed(1)}`).join(', '));
  console.log(`      PSNR như file ra thật (nối CRF 20, ô CRF 16): ${inSo(soPsnrNen)}`);
  const duoiNen = soPsnrNen.filter(([k, p]) => k !== 'dissolve' && !(p >= 45));
  check(`như file ra thật: ≥ 45 dB cho ${KIEU_CHUYEN_CANH.length - 1} kiểu (trừ «dissolve» — nhiễu từng điểm, phần thua là của CRF 20 file ra)`,
    soPsnrNen.length === KIEU_CHUYEN_CANH.length && duoiNen.length === 0, duoiNen.map(([k, p]) => `${k} ${p.toFixed(1)}`).join(', '));

  /* ĐỐI CHỨNG DƯƠNG — phép đo không mù: đổi KIỂU hoặc đổi TIẾN ĐỘ là con số phải sập. */
  if (giuLai.circleopen && giuLai.wipeleft && giuLai.radial && giuLai.slideright) {
    const khacKieu1 = await psnr(giuLai.circleopen.o, TAI_O, giuLai.wipeleft.noi, TAI_NOI);
    const khacKieu2 = await psnr(giuLai.radial.o, TAI_O, giuLai.slideright.noi, TAI_NOI);
    const khacTienDo = await psnr(giuLai.circleopen.o, TAI_O, giuLai.circleopen.noi, 2 - D + 0.2 * D);
    console.log(`      đối chứng: circleopen↔wipeleft ${khacKieu1.toFixed(1)} · radial↔slideright ${khacKieu2.toFixed(1)} · circleopen P0,5↔P0,8 ${khacTienDo.toFixed(1)} dB`);
    check('[đối chứng] ô mẫu kiểu X vs file nối kiểu Y khác ⇒ < 30 dB (hai cặp)', khacKieu1 < 30 && khacKieu2 < 30, `${khacKieu1} · ${khacKieu2}`);
    check('[đối chứng] cùng kiểu nhưng lệch tiến độ (0,5 vs 0,8) ⇒ < 30 dB', khacTienDo < 30, String(khacTienDo));
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
/** PSNR của một ô vuông `o` px tại (x, y) giữa khung ở giây `tai` của `video` và ảnh tĩnh `anh`. */
async function psnrManh(video: string, tai: number, anh: string, x: number, y: number, o = 40): Promise<number> {
  const { stderr } = await run(FFMPEG, [
    '-hide_banner', '-ss', String(tai), '-i', video, '-i', anh,
    '-filter_complex', `[0:v]trim=end_frame=1,crop=${o}:${o}:${x}:${y},format=yuv420p[p];[1:v]crop=${o}:${o}:${x}:${y},format=yuv420p[q];[p][q]psnr`,
    '-f', 'null', '-',
  ]);
  const m = /average:(inf|[\d.]+)/.exec(stderr);
  return !m ? Number.NaN : m[1] === 'inf' ? Infinity : Number(m[1]);
}
async function yavg(video: string, tai: number): Promise<number> {
  const { stderr } = await run(FFMPEG, ['-hide_banner', '-ss', String(tai), '-i', video, '-vf', 'trim=end_frame=1,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']);
  return Number(/YAVG=([\d.]+)/.exec(stderr)?.[1] ?? Number.NaN);
}

async function khoiG(work: string): Promise<void> {
  console.log('\n─── G · LÁT B — «tim» và «loesang» trên file nối thật');
  const tinhA = join(work, 'tinh-a.png');
  const tinhB = join(work, 'tinh-b.png');
  const noiTim = join(work, 'noi-tim.mp4');
  const noiLoe = join(work, 'noi-loesang.mp4');
  const KHUNG = 1 / 30;
  /* Mảnh A/B (2 s tĩnh mỗi mảnh) nằm sẵn trong sân của khối D; cửa sổ [1; 2) của file nối. */
  /* Mỗi điểm dò hỏi CẢ HAI ảnh gốc: vùng đó giống ảnh mong đợi (≥ 28 dB — hai lượt nén CRF 20 trên
     đường lưới mảnh) VÀ giống nó hơn hẳn ảnh kia (≥ 10 dB). Góc DƯỚI-trái: ở q = 0,5 thuỳ tim đã chạm
     góc TRÊN (tính tay: f(−1,065; 0,818) < 0) nhưng đáy nhọn còn xa góc dưới. */
  const la = async (video: string, tai: number, x: number, y: number, mong: 'A' | 'B') => {
    const pA = await psnrManh(video, tai, tinhA, x, y);
    const pB = await psnrManh(video, tai, tinhB, x, y);
    const [dung, sai] = mong === 'A' ? [pA, pB] : [pB, pA];
    return { ok: dung >= 28 && dung - sai >= 10, so: `${mong} ${dung.toFixed(1)} / khác ${sai.toFixed(1)} dB` };
  };
  const tam = await la(noiTim, 1.5, 220, 115, 'B');
  const gocDuoi = await la(noiTim, 1.5, 0, 230, 'A');
  check(`tim, giữa cửa sổ: TÂM khung là B (${tam.so}), góc dưới-trái vẫn là A (${gocDuoi.so})`, tam.ok && gocDuoi.ok);
  const cuoi = 2 - KHUNG;
  const gocCuoi = await la(noiTim, cuoi, 0, 0, 'B');
  const gocCuoi2 = await la(noiTim, cuoi, 440, 230, 'B');
  check(`tim, khung CUỐI cửa sổ: tim đã phủ kín — hai góc đối là B (${gocCuoi.so} · ${gocCuoi2.so})`, gocCuoi.ok && gocCuoi2.ok);
  const dau = await la(noiTim, 1, 220, 115, 'A');
  check(`tim, khung ĐẦU cửa sổ: tâm vẫn là A (${dau.so}) — cùng hợp đồng khung đầu của xfade`, dau.ok);

  const yA = await yavg(noiLoe, 0.9);
  const yDinh = await yavg(noiLoe, 1 + 0.35);
  const yB = await yavg(noiLoe, 2.1);
  check(`loé sáng: đỉnh ở 35 % cửa sổ là TRẮNG (YAVG ${yDinh.toFixed(1)} ≥ 225), hai bên là hình (A ${yA.toFixed(1)} · B ${yB.toFixed(1)})`,
    yDinh >= 225 && yA < 200 && yB < 200);
  const loeSau = await la(noiLoe, 2.1, 220, 115, 'B');
  const yCuoi = await yavg(noiLoe, 1.8);
  check(`loé sáng: sau cửa sổ là B nguyên vẹn (${loeSau.so}); ở 80 % cửa sổ đang dịu (YAVG ${yCuoi.toFixed(1)} giữa B ${yB.toFixed(1)} và đỉnh)`,
    loeSau.ok && yCuoi > yB + 5 && yCuoi < yDinh - 5);

  /* BIÊN THỜI GIAN — đồ thị cửa sổ phải dài ĐÚNG như mối `fade` cùng tham số (± 1 khung). */
  const san = join(work, 'san');
  const manhA = join(san, 'G-000.mp4');
  const manhB = join(san, 'G-001.mp4');
  const NORM8 = { width: 480, height: 270, fps: 30, withAudio: false };
  const bienLech: string[] = [];
  for (const [ten, d] of [['offset 0 và d = lenB (hai khúc rỗng)', 2], ['d·fps lẻ (0,35 s = 10,5 khung)', 0.35], ['d ngắn 0,1 s', 0.1]] as const) {
    const dai: Record<string, number> = {};
    for (const kieu of ['fade', 'tim', 'loesang'] as const) {
      const ra = join(work, `bien-${kieu}-${d}.mp4`);
      await run(FFMPEG, buildXfadeArgs({ a: manhA, b: manhB, kieu, d, lenA: 2, outputPath: ra, withAudio: false, settings, normalise: NORM8 }));
      dai[kieu] = await doDai(ra);
    }
    const mong = 4 - d;
    const ok = ['tim', 'loesang'].every((k) => Math.abs(dai[k] - dai.fade) <= KHUNG + 0.005 && Math.abs(dai[k] - mong) <= KHUNG + 0.01);
    if (!ok) bienLech.push(`${ten}: fade ${dai.fade} · tim ${dai.tim} · loesang ${dai.loesang} (mong ${mong})`);
    console.log(`      ${ten}: fade ${dai.fade.toFixed(3)} · tim ${dai.tim.toFixed(3)} · loesang ${dai.loesang.toFixed(3)} s (mong ${mong.toFixed(3)})`);
  }
  check('ba ca biên: «tim»/«loesang» dài bằng mối «fade» cùng tham số ± 1 khung và bằng lenA + lenB − d', bienLech.length === 0, bienLech.join(' | '));

  /* PRORES 10-BIT — đường hình chính KHÔNG được ép qua 8-bit (chỉ mặt nạ/tấm trắng được đổi khổ). */
  const doiXuong = (log: string): string[] =>
    Array.from(log.matchAll(/fmt:(\S+)[^\n]*?-> [^\n]*?fmt:(\S+)/g))
      .filter((m) => /p1[0-6]/.test(m[1]) && !/p1[0-6]/.test(m[2]))
      .map((m) => `${m[1]}→${m[2]}`);
  const p10a = join(work, 'p10-a.mov');
  const p10b = join(work, 'p10-b.mov');
  for (const [vao, ra] of [[manhA, p10a], [manhB, p10b]]) {
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', vao, '-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', ra]);
  }
  const prores = { ...settings, encoder: 'prores' as const };
  const bat10: string[] = [];
  for (const kieu of ['tim', 'loesang', 'circleopen'] as const) {
    const argv = buildXfadeArgs({ a: p10a, b: p10b, kieu, d: 0.5, lenA: 2, outputPath: join(work, `p10-${kieu}.mov`), withAudio: false, settings: prores, normalise: NORM8 });
    const i = argv.indexOf('-loglevel');
    argv[i + 1] = 'verbose';
    const { stderr } = await run(FFMPEG, argv);
    const xuong = doiXuong(stderr);
    if (xuong.length) bat10.push(`${kieu}: ${xuong.join(', ')}`);
  }
  check('ProRes 10-bit: «tim», «loesang» (và circleopen) không đổi khổ điểm ảnh nào từ 10-bit xuống 8-bit', bat10.length === 0, bat10.join(' | '));
  /* ĐỐI CHỨNG DƯƠNG của bộ dò: `overlay` một lớp yuva420p lên nền 10-bit — đo 24/09: ffmpeg ép NỀN xuống yuva420p. */
  const { stderr: logXau } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'verbose', '-i', p10a, '-f', 'lavfi', '-i', 'color=c=white:s=480x270:d=0.2,format=yuva420p',
    '-filter_complex', '[0:v][1:v]overlay[o]', '-map', '[o]', '-frames:v', '2', '-f', 'null', '-']);
  check(`[đối chứng] bộ dò bắt được một đồ thị CÓ ép 10→8-bit (overlay yuva420p): ${doiXuong(logXau).join(', ') || '(không bắt được)'}`, doiXuong(logXau).length > 0);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiE(work: string): Promise<void> {
  console.log('\n─── E · NativeEngine THẬT, IPC giả chạy ffmpeg thật — hai tầng cache');
  const san = join(work, 'san-native');
  mkdirSync(san, { recursive: true });
  const lenh: string[] = [];
  const g = globalThis as { window?: unknown };
  const cu = g.window;
  g.window = {
    __TAURI_INTERNALS__: {
      invoke: async (cmd: string, args: { taskId?: string; args?: string[] }) => {
        lenh.push(cmd === 'run_cut' ? `run_cut:${args.taskId?.split('-').slice(0, 2).join('-')}` : cmd);
        if (cmd === 'stage_merge_dir') return san;
        if (cmd === 'run_cut') {
          await run(FFMPEG, args.args ?? []);
          return 0;
        }
        throw new Error(`lệnh không ngờ tới: ${cmd}`);
      },
      convertFileSrc: (p: string) => `asset://localhost/${p}`,
    },
  };
  try {
    const { NativeEngine } = await import('../../src/cut/engine/native');
    const eng = new NativeEngine();
    const nguon = join(work, 'nguon.mp4');
    const hoi = (kieu: KieuChuyenCanh, giay = 0.5) =>
      eng.xemThuChuyenCanh({ a: { path: nguon, atSec: 1 }, b: { path: nguon, atSec: 3 }, kieu, giay, rong: 480, cao: 270 });
    const chayCut = () => lenh.filter((l) => l.startsWith('run_cut')).length;

    const [u1, u1b] = await Promise.all([hoi('circleopen'), hoi('circleopen')]);
    check('hai lời gọi TRÙNG khoá cùng lúc ⇒ MỘT lượt trích + MỘT lượt dựng (2 ffmpeg, không 4)', chayCut() === 2 && u1 === u1b, lenh.join(' '));
    const duong = (u1 ?? '').replace('asset://localhost/', '');
    check('URL trỏ vào một .mp4 có thật trong sân merge', duong.startsWith(san) && duong.endsWith('.mp4') && existsSync(duong), u1 ?? '');
    const dai = await doDai(duong);
    check(`video ô mẫu dài giữ + d + giữ = ${2 * O_MAU_CHUYEN_CANH.giu + 0.5} s ± 1 khung`, Math.abs(dai - (2 * O_MAU_CHUYEN_CANH.giu + 0.5)) <= 1 / 30 + 0.01, String(dai));
    await hoi('circleopen');
    check('gọi lại cùng kiểu ⇒ 0 ffmpeg (cache video)', chayCut() === 2, lenh.join(' '));
    await hoi('radial');
    check('đổi kiểu ⇒ ĐÚNG 1 ffmpeg (khung đã cache, không đọc lại nguồn)', chayCut() === 3 && lenh.filter((l) => l === 'run_cut:cc-khung').length === 1, lenh.join(' '));
    await hoi('radial', 0.75);
    check('đổi giây ⇒ thêm 1 ffmpeg dựng (khoá gồm giây)', chayCut() === 4, lenh.join(' '));

    const nguonNative = readFileSync(new URL('../../src/cut/engine/native.ts', import.meta.url), 'utf8');
    check('cuối lô: ngay sau `clear_staged_merges` là xoá hai sổ cache ô mẫu',
      /invoke<number>\('clear_staged_merges'\);[\s\S]{0,200}?\}\s*[\s\S]{0,160}?this\.khungOMau\.clear\(\);\s*this\.videoOMau\.clear\(\);/.test(nguonNative));
    /* Lượt hỏng bị rút khỏi sổ: nguồn không có ⇒ ném; gọi lại ⇒ chạy lại (không kẹt lỗi cũ). */
    const truoc = chayCut();
    let nem = 0;
    for (let i = 0; i < 2; i += 1) {
      try {
        await eng.xemThuChuyenCanh({ a: { path: join(work, 'khong-co.mp4'), atSec: 1 }, b: { path: nguon, atSec: 3 }, kieu: 'fade', giay: 0.5, rong: 480, cao: 270 });
      } catch {
        nem += 1;
      }
    }
    check('nguồn hỏng ⇒ ném lỗi (Callout), và lượt hỏng KHÔNG kẹt trong cache (gọi lại chạy lại)', nem === 2 && chayCut() === truoc + 2, `${nem} · ${chayCut() - truoc}`);
  } finally {
    g.window = cu;
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiF(): Promise<void> {
  console.log('\n─── F · BẢNG THUỘC TÍNH THẬT (jsdom + vite) — bộ chọn ba nhóm + ô mẫu');
  const { moMoiTruong } = await import('./dom-that');
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false },
    define: { __APP_VERSION__: '"0.0.0"' },
    /* Cache RA NGOÀI `node_modules/.vite`: trong worktree làn, `node_modules` là liên kết về kho chính. */
    cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-chuyencanh-mau-vite'),
  });
  try {
    const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
    i18n.setLang('en');
    const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
    const { engine } = await vite.ssrLoadModule('/src/cut/engine/index.ts');
    const clipMod = await vite.ssrLoadModule('/src/cut/components/BangThuocTinhClip.tsx');
    const goi: Array<Record<string, unknown>> = [];
    const eng = engine as { xemThuChuyenCanh?: (r: Record<string, unknown>) => Promise<string | null> };
    eng.xemThuChuyenCanh = async (r) => {
      goi.push(r);
      return `blob:mau-${goi.length}`;
    };
    let dung = 0;
    let chay = 0;
    win.HTMLMediaElement.prototype.pause = function pause() { dung += 1; };
    win.HTMLMediaElement.prototype.play = function play() { chay += 1; return Promise.resolve(); };

    const nguon = (id: string, w: number, h: number) => ({
      id, url: null, ref: { path: `/nguon/${id}.mov`, name: `${id}.mov`, sizeBytes: 1 },
      probe: { durationSec: 600, sizeBytes: 1, formatName: 'mov', bitrateBps: 0, streams: [], video: { index: 0, codecType: 'video', codecName: 'h264', width: w, height: h, fps: 30 } },
    });
    useStore.getState().clearAll();
    useStore.setState({
      sources: [nguon('S1', 1920, 1080), nguon('S2', 1080, 1920)],
      segments: [
        /* A ở 2×: đoạn nguồn [100, 110) ⇒ 5 s trên thước. d = 0,5 s RA ⇒ khung A ở giây thước 4,5 của clip
           ⇒ giây NGUỒN 100 + 4,5 × 2 = 109. Viết tay `endTime − d` (quên nhân rate) ra 109,5 — sai. */
        clip('A', 0, 10, { startTime: 100, endTime: 110, timelineStart: 0, sourceId: 'S1', mergeGroupId: 'G', tocDo: { rate: 2, giuCaoDo: true }, chuyenCanhRa: { kieu: 'circleopen', giay: 0.5 } }),
        /* B nguồn khác (dọc) — khổ ô vẫn theo nguồn của clip ĐẦU nhóm (ngang). Khung B = giây nguồn 20 + 0,5. */
        clip('B', 1, 6, { startTime: 20, endTime: 26, timelineStart: 5, sourceId: 'S2', mergeGroupId: 'G' }),
        clip('C', 2, 4, { startTime: 40, endTime: 44, timelineStart: 11, sourceId: 'S1' }),
      ],
      selectedSegmentId: 'A',
      isPlaying: false,
    });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const ve = async () => {
      await act(async () => {
        root.render(React.createElement(React.StrictMode, null, React.createElement(clipMod.BangThuocTinhClip)));
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 320));
      });
    };
    await ve();

    const chon = host.querySelector('[data-clip-transition]') as HTMLSelectElement | null;
    const nhom = chon ? Array.from(chon.querySelectorAll('optgroup')) : [];
    check('bộ chọn có ba nhóm «Blends · Wipes and slides · Shape reveals»',
      nhom.map((g) => g.getAttribute('label')).join('|') === 'Blends|Wipes and slides|Shape reveals', nhom.map((g) => g.getAttribute('label')).join('|'));
    const giaTri = chon ? Array.from(chon.querySelectorAll('option')).map((o) => o.value) : [];
    check('…với «None» + đúng 22 kiểu, mỗi kiểu một lần', giaTri.length === 23 && giaTri[0] === 'none' && new Set(giaTri).size === 23 && KIEU_CHUYEN_CANH.every((k) => giaTri.includes(k)), giaTri.join(','));
    check('«Heart» (tim) nằm nhóm «Shape reveals», «Flash» (loesang) nằm nhóm «Blends»',
      chon?.querySelector('optgroup[label="Shape reveals"] option[value="tim"]')?.textContent === 'Heart' &&
        chon?.querySelector('optgroup[label="Blends"] option[value="loesang"]')?.textContent === 'Flash');
    check('…nhãn là chữ người đọc (không lộ tên ffmpeg «circleopen»)',
      Array.from(chon?.querySelectorAll('option') ?? []).find((o) => o.value === 'circleopen')?.textContent === 'Circle open');

    check('ô mẫu gọi engine ĐÚNG MỘT lần (StrictMode, chờ 250 ms)', goi.length === 1, JSON.stringify(goi));
    const g0 = goi[0] as { a: { path: string; atSec: number }; b: { path: string; atSec: number }; kieu: string; giay: number; rong: number; cao: number } | undefined;
    check('khung A = giây NGUỒN 109 (clip 2×: 100 + (5 − 0,5) × 2), file của nguồn A', g0?.a.path === '/nguon/S1.mov' && Math.abs((g0?.a.atSec ?? 0) - 109) < 1e-9, JSON.stringify(g0?.a));
    check('khung B = giây NGUỒN 20,5 (đầu B + d), file của nguồn B', g0?.b.path === '/nguon/S2.mov' && Math.abs((g0?.b.atSec ?? 0) - 20.5) < 1e-9, JSON.stringify(g0?.b));
    check('kiểu + giây đã kẹp + khổ nhóm (nguồn clip đầu, ngang ⇒ 480×270)', g0?.kieu === 'circleopen' && g0?.giay === 0.5 && g0?.rong === 480 && g0?.cao === 270, JSON.stringify(g0));
    const video = host.querySelector('[data-clip-transition-sample-video]') as HTMLVideoElement | null;
    check('ô hiện <video> lặp, câm, đúng URL engine trả', video?.getAttribute('src') === 'blob:mau-1' && video?.loop === true && video?.muted === true, video?.outerHTML.slice(0, 200) ?? '(không có)');
    check('ô gắn kiểu đang xem (`data-clip-transition-sample`)', host.querySelector('[data-clip-transition-sample="circleopen"]') !== null);

    await act(async () => { useStore.getState().setSegmentTransition('A', { kieu: 'radial', giay: 0.5 }); });
    await ve();
    check('đổi kiểu ⇒ gọi lại với «radial», ô đổi URL', goi.length === 2 && goi[1].kieu === 'radial' && host.querySelector('[data-clip-transition-sample-video]')?.getAttribute('src') === 'blob:mau-2', JSON.stringify(goi.map((x) => x.kieu)));

    const dungTruoc = dung;
    await act(async () => { useStore.setState({ isPlaying: true }); });
    check('khung xem lớn PHÁT ⇒ ô đứng (pause)', dung > dungTruoc, `${dungTruoc} → ${dung}`);
    const chayTruoc = chay;
    await act(async () => { useStore.setState({ isPlaying: false }); });
    check('khung xem dừng ⇒ ô chạy lại (play)', chay > chayTruoc, `${chayTruoc} → ${chay}`);

    /* ĐỐI CHỨNG ÂM: clip không có chuyển cảnh ⇒ không ô, không gọi. */
    await act(async () => { useStore.getState().setSegmentTransition('A', null); });
    const goiTruoc = goi.length;
    await ve();
    check('[đối chứng] bỏ chuyển cảnh ⇒ không ô mẫu, không gọi engine', host.querySelector('[data-clip-transition-sample]') === null && goi.length === goiTruoc);

    /* Bản web: engine không có phương thức ⇒ không ô (không nút giả). */
    await act(async () => { useStore.getState().setSegmentTransition('A', { kieu: 'zoomin', giay: 0.5 }); });
    delete eng.xemThuChuyenCanh;
    await ve();
    check('bản web (engine không có xemThuChuyenCanh) ⇒ không ô mẫu', host.querySelector('[data-clip-transition-sample]') === null);
    await act(async () => { root.unmount(); });
  } finally {
    await vite.close();
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
async function main(): Promise<void> {
  await khoiA();
  khoiB();
  khoiC();
  if (existsSync(FFMPEG) && existsSync(FFPROBE)) {
    const work = mkdtempSync(join(tmpdir(), 'chuyen-canh-mau-'));
    try {
      await khoiD(work);
      await khoiE(work);
      await khoiG(work);
    } catch (e) {
      check('render thật chạy trót lọt', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 600));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  } else console.log('\n  bỏ qua D/E: chưa có sidecar ffmpeg/ffprobe');
  await khoiF();
  console.log('');
  if (failed > 0) {
    console.log(`✗ HM-FC-13: ${failed} phép trượt (${passed} đạt).`);
    process.exit(1);
  }
  console.log(`✓ HM-FC-13 — ${passed} phép: 22 kiểu (20 tên thật của sidecar + «tim», «loesang») · kiểu xfade trùng byte · một hàm chuỗi · render thật + PSNR ô mẫu ↔ file ra · hình học/biên/10-bit của hai kiểu riêng · cache hai tầng · bảng thuộc tính thật.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
