/**
 * GATE MẶT NẠ CLIP — `npm run check:cut:matna` (FC-4 nửa hai, 11/09).
 *
 * §8.7 hứa bốn điều, và mỗi điều là một khối dưới đây:
 *   A · HÌNH HỌC THUẦN — bốn hình, toạ độ chuẩn hoá 0…1, kẹp về miền dùng được, «không che gì»
 *       phải cho `null` để clip trơn giữ `-c copy`.
 *   B · LƯU-MỞ — mặt nạ sống qua một vòng `buildProjectDocument` → `parseProjectDocument`.
 *   C · CON DẤU — ô 22 rỗng khi vắng (clip cũ không stale oan), đổi khi hình đổi.
 *   D · ARGV — chuỗi lọc đúng thứ tự (SAU màu, TRƯỚC `ass=`), tấm che ghép đúng chiều (engine/chuoiMatNa.ts).
 *   E · RENDER THẬT — pixel TRONG mặt nạ giữ hình, pixel NGOÀI thành đen; đảo thì ngược lại; SẮC ĐỘ bên
 *       trong giữ nguyên ở cả bốn hình (nguồn đỏ — 24/09).
 *
 * Khối E là khối duy nhất trả lời được câu «mặt nạ có thật sự cắt hình không» — bốn khối trên chỉ
 * chứng minh app nói đúng ý mình.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { bieuThucMatNa, digestMatNa, matNaCuaClip, sigmaFeather, veHinhMatNa } from '../../src/cut/core/matNa';
import type { MatNa } from '../../src/cut/core/matNa';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { segmentFingerprint } from '../../src/cut/core/fingerprint';
import type { SegmentAddInsDigest } from '../../src/cut/core/addInCoverage';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { useStore } from '../../src/cut/store/useStore';
import type { VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};

const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/matna', mode: 'precise', encoder: 'h264', quality: 26 };
const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
  ({ id: 'c1', startTime: 0, endTime: 2, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them });
const elip: MatNa = { hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.25, feather: 0 };

console.log('─── A · HÌNH HỌC THUẦN');
{
  check('bốn hình đều dựng được biểu thức, và mỗi hình một biểu thức KHÁC nhau', (() => {
    const bt = (['elip', 'chuNhat', 'boGoc', 'tuyenTinh'] as const).map((hinh) => bieuThucMatNa({ ...elip, hinh, boGoc: 0.25 }));
    return new Set(bt).size === 4 && bt.every((x) => x.startsWith('if(') && x.endsWith(',255,0)'));
  })());
  check('`dao` đảo đúng hai nhánh của `if`', bieuThucMatNa({ ...elip, dao: true }).endsWith(',0,255)'));
  const kep = matNaCuaClip({ ...elip, rong: 9, cao: -1, feather: 5, x: 3, y: -2 });
  check('số ngoài miền bị kẹp lúc ĐỌC, không phải lúc render', !!kep && kep.rong === 1 && kep.cao === 0.005 && kep.feather === 0.5 && kep.x === 1 && kep.y === 0,
    JSON.stringify(kep));
  check('mặt nạ CHỮ NHẬT phủ trọn khung, không đảo ⇒ null (không che gì ⇒ clip giữ -c copy)',
    matNaCuaClip({ hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 0.5, cao: 0.5, feather: 0 }) === null);
  check('cùng mặt nạ ấy nhưng ĐẢO ⇒ KHÔNG null (nó xoá sạch hình, là một lựa chọn thật)',
    matNaCuaClip({ hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 0.5, cao: 0.5, feather: 0, dao: true }) !== null);
  check('feather quy ra pixel theo CHIỀU CAO media: 0,02 trên 1080 ⇒ sigma 21,6', sigmaFeather({ ...elip, feather: 0.02 }, 1080) === 21.6,
    String(sigmaFeather({ ...elip, feather: 0.02 }, 1080)));
  check('feather 0 ⇒ sigma 0 (không dựng gblur)', sigmaFeather(elip, 1080) === 0);
}

console.log('\n─── A-bis · LỚP VẼ XEM THỬ dùng CÙNG hình học với đường xuất');
{
  /* `veHinhMatNa` là bản dịch sang canvas của CHÍNH biểu thức `geq`. Không có phép nào chụp được
     pixel của canvas ở đây (jsdom không có 2D context thật), nên phép này canh thứ canh được:
     mỗi hình gọi ĐÚNG nguyên thuỷ canvas của nó, với đúng tâm và đúng bán kính suy từ `rect`.
     Nó KHÔNG thay được một cú nhìn bằng mắt trên bản dựng — điều đó ghi trong báo cáo. */
  const rect = { x: 0, y: 0, width: 320, height: 240 };
  const goi = (m: MatNa): string[] => {
    const log: string[] = [];
    const ctx = {
      moveTo: () => log.push('moveTo'),
      lineTo: () => log.push('lineTo'),
      rect: (x: number, y: number, w: number, h: number) => log.push(`rect(${x},${y},${w},${h})`),
      ellipse: (cx: number, cy: number, rx: number, ry: number) => log.push(`ellipse(${cx},${cy},${rx},${ry})`),
      roundRect: (x: number, y: number, w: number, h: number, r: number) => log.push(`roundRect(${x},${y},${w},${h},${r})`),
      closePath: () => log.push('closePath'),
    };
    veHinhMatNa(ctx, m, rect);
    return log;
  };
  check('elip ⇒ `ellipse` đúng tâm (160,120) và bán trục (96,60)', goi({ ...elip, rong: 0.3, cao: 0.25 })[0] === 'ellipse(160,120,96,60)', goi(elip)[0]);
  check('chữ nhật ⇒ `rect` quanh tâm', goi({ ...elip, hinh: 'chuNhat' })[0] === 'rect(64,60,192,120)', goi({ ...elip, hinh: 'chuNhat' })[0]);
  check('bo góc ⇒ `roundRect` với bán kính theo NỬA CẠNH NGẮN', goi({ ...elip, hinh: 'boGoc', boGoc: 0.5 })[0] === 'roundRect(64,60,192,120,30)', goi({ ...elip, hinh: 'boGoc', boGoc: 0.5 })[0]);
  check('chia đôi ⇒ nửa TRÁI của mép đứng — cùng vế `lt(X,cx)` của biểu thức geq', goi({ ...elip, hinh: 'tuyenTinh' })[0] === 'rect(0,0,160,240)', goi({ ...elip, hinh: 'tuyenTinh' })[0]);
}

console.log('\n─── B · LƯU-MỞ');
{
  useStore.getState().clearAll();
  useStore.setState({ segments: [clip({ matNa: { ...elip, hinh: 'boGoc', boGoc: 0.4, feather: 0.03, dao: true } })] } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  const m = doc.segments[0].matNa;
  check('mặt nạ sống sót một vòng lưu-mở, đủ sáu trường', !!m && m.hinh === 'boGoc' && m.boGoc === 0.4 && m.feather === 0.03 && m.dao === true && m.rong === 0.3,
    JSON.stringify(m));
  const bay = parseProjectDocument(JSON.stringify({ ...JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState()))), segments: [{ ...clip(), matNa: { hinh: 'lung tung', rong: 'x' } }] }));
  check('file sửa tay: hình lạ ⇒ rơi về elip, số hỏng ⇒ mặc định (không ném, không nuốt im)',
    bay.segments[0].matNa?.hinh === 'elip' && bay.segments[0].matNa?.rong === 0.3, JSON.stringify(bay.segments[0].matNa));
}

console.log('\n─── C · CON DẤU (ô 22)');
{
  {
    /* Lớp xem thử phải hỏi clip SẼ ĐƯỢC GHI — tiêu đề nhóm gộp/thanh nguồn phủ lên clip
       và đứng TRƯỚC trong mảng sẽ thắng `segmentAtTimeline`, mà chúng không mang `matNa`. */
    const { clipXemThuAt, segmentAtTimeline } = await import('../../src/cut/core/segmentQueries');
    const nhom = { id: 'g', startTime: 0, endTime: 10, timelineStart: 0, tag: 'NHÓM', isRetained: true, isGroup: true } as any;
    const nguon = { id: 's', startTime: 0, endTime: 60, timelineStart: 0, tag: 'NGUỒN', isRetained: true, isSource: true } as any;
    const clip = { id: 'c', startTime: 0, endTime: 5, timelineStart: 0, tag: 'A', isRetained: true, matNa: { ...elip } } as any;
    check('ĐỐI CHỨNG: `segmentAtTimeline` trả tiêu đề NHÓM (không có mặt nạ) khi nó đứng trước clip',
      segmentAtTimeline([nhom, clip], 2)?.id === 'g');
    check('lớp xem thử hỏi `clipXemThuAt` ⇒ ra CLIP mang mặt nạ dù nhóm gộp / thanh nguồn phủ lên nó',
      clipXemThuAt([nhom, clip], 2)?.id === 'c' && clipXemThuAt([nguon, clip], 2)?.id === 'c');
    check('…và khi không có clip xuất được nào ở mốc ấy thì vẫn rơi về thanh đang phủ (hành vi cũ)',
      clipXemThuAt([nguon], 30)?.id === 's');
  }
  check('clip KHÔNG mặt nạ ⇒ chuỗi RỖNG (dự án cũ không stale oan)', digestMatNa(undefined) === '' && digestMatNa(null) === '');
  const RONG: SegmentAddInsDigest = { overlays: '', music: '' };
  const dau = (seg: VideoSegment) => segmentFingerprint(seg, undefined, RONG, settings);
  const a = dau(clip());
  const b = dau(clip({ matNa: elip }));
  const c = dau(clip({ matNa: { ...elip, rong: 0.31 } }));
  const d = dau(clip({ matNa: { ...elip, dao: true } }));
  check('thêm mặt nạ ⇒ con dấu ĐỔI', a !== b);
  check('nhích bề rộng 0,30 → 0,31 ⇒ con dấu ĐỔI (không phải cờ boolean)', b !== c);
  check('đảo mặt nạ ⇒ con dấu ĐỔI', b !== d);
  check('clip không mặt nạ cho ĐÚNG con dấu như trước khi có tính năng (ô rỗng)', a.split('|').filter((x) => x === '').length >= 1);
  /* 24/09 (HM-FC-24): chuỗi ghép đổi (sắc độ hết phai) ⇒ clip mặt nạ cắt bằng bản cũ stale MỘT lần —
     hậu tố `@che` ở ô 22 CỦA CLIP. Mặt nạ LỚP PHỦ không đổi bộ dựng ⇒ chuỗi của nó phải y nguyên. */
  const { digestMatNaClip } = await import('../../src/cut/core/matNa');
  check('ô 22 của clip mặt nạ bốn hình mang hậu tố `@che` (stale một lần vì file ra đổi byte)',
    b.includes(`${digestMatNa(elip)}@che`) && digestMatNaClip(elip) === `${digestMatNa(elip)}@che` && digestMatNaClip(undefined) === '');
  const { addInsDigestOf, attachedAddInIds } = await import('../../src/cut/core/addInCoverage');
  const logo = { id: 'L', type: 'image', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1, sourcePath: '/tmp/l.png', matNa: elip } as never;
  const segL = clip({ overlayIds: ['L'] });
  const dauLop = addInsDigestOf(segL, attachedAddInIds([segL]), [logo], []).overlays;
  check('mặt nạ LỚP PHỦ giữ chuỗi cũ (không `@che`) — clip mang logo có mặt nạ không stale oan',
    dauLop.includes(`mask=${digestMatNa(elip)}`) && !dauLop.includes('@che'), dauLop.slice(0, 160));
}

console.log('\n─── D · ARGV');
{
  const fc = (addIns: object) => {
    const argv = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 2, mode: 'precise', settings, probe: null, addIns: addIns as never });
    return argv[argv.indexOf('-filter_complex') + 1] ?? '';
  };
  const mot = fc({ matNa: elip });
  /* 24/09 (HM-FC-24): `maskedmerge` + nền đen mỗi khung ⇒ MỘT phép «tấm che» chung năm hình
     (engine/chuoiMatNa.ts) — lý do đo được ghi ở đầu file ấy (sắc độ phai 50 %, +40 ms/khung 4K). */
  check('ghép đúng chiều: VIDEO là nền của `overlay`, tấm ĐEN mang alpha = che nằm trên', /\[mn_d2\]\[mn_che\]alphamerge\[mn_phu\];\[mn_v\]\[mn_phu\]overlay=0:0\[vmatna\]/.test(mot), mot);
  check('tấm che dựng từ MỘT khung (không geq mỗi khung, không loop vô tận, không nền đen mỗi khung)',
    /\[mn_ref\]trim=end_frame=1,drawbox/.test(mot) && !/loop=/.test(mot) && !/maskedmerge/.test(mot) && (mot.match(/drawbox/g) ?? []).length === 1);
  check('biểu thức che = biểu thức giữ ĐẢO nhánh (cùng `bieuThucMatNa`)', mot.includes(`geq=lum='${bieuThucMatNa({ ...elip, dao: true })}'`));
  check('tấm che là mặt phẳng XÁM dựng trên khung đen một-khung (`[mn_d1]format=gray,geq=`)', /\[mn_d1\]format=gray,geq=lum=/.test(mot));
  check('feather 0 ⇒ KHÔNG có gblur', !/gblur/.test(mot));
  check('feather > 0 ⇒ có gblur với sigma tính theo chiều cao', /gblur=sigma=38.4/.test(fc({ matNa: { ...elip, feather: 0.02 } })));
  const sauMau = fc({ chinhMau: { phoiSang: 20 }, matNa: elip, phuDe: { soCue: 1, assPath: '/tmp/a.ass' } });
  const iMau = sauMau.indexOf('[vmau]');
  const iMatNa = sauMau.indexOf('mn_phu');
  const iAss = sauMau.indexOf('ass=');
  check('thứ tự chuỗi lọc: màu → MẶT NẠ → phụ đề', iMau >= 0 && iMatNa > iMau && iAss > iMatNa, `${iMau} → ${iMatNa} → ${iAss}`);
  check('mặt nạ «không che gì» ⇒ argv trùng TỪNG BYTE với clip không có mặt nạ',
    fc({ matNa: { hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 0.5, cao: 0.5, feather: 0 } }) === fc({}));
}

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

async function renderThat(): Promise<void> {
  console.log('\n─── E · RENDER THẬT: trong mặt nạ giữ hình, ngoài thành đen');
  if (!existsSync(FFMPEG)) { console.log('  · bỏ qua (không có sidecar ffmpeg)'); return; }
  const work = mkdtempSync(join(tmpdir(), 'sky-matna-'));
  try {
    const src = join(work, 'src.mp4');
    // Nguồn TRẮNG PHẲNG: mọi pixel 235 (yuv limited), nên «đen hay không» đọc được bằng một số.
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=320x240:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src]);
    const chay = async (m: MatNa, ten: string): Promise<string> => {
      const ra = join(work, `${ten}.png`);
      const argv = buildCutArgs({ inputPath: src, outputPath: ra, start: 0, end: 1, mode: 'precise', settings, probe: null, addIns: { matNa: m } });
      // Một khung PNG là đủ để đọc pixel; bỏ mọi tuỳ chọn mã hoá video của argv gốc.
      const i = argv.indexOf('-filter_complex');
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', src, '-filter_complex', argv[i + 1], '-map', '[vmatna]', '-frames:v', '1', ra]);
      return ra;
    };
    const doc = async (file: string, x: number, y: number): Promise<number> => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `crop=1:1:${x}:${y},format=gray`, '-f', 'rawvideo', '-']);
      return stdout.charCodeAt(0) & 0xff;
    };
    const trong = await chay({ ...elip, rong: 0.25, cao: 0.25 }, 'elip');
    const giua = await doc(trong, 160, 120);
    const goc = await doc(trong, 8, 8);
    check(`elip: TÂM giữ hình (${giua}) và GÓC thành đen (${goc})`, giua > 180 && goc < 40, `${giua} vs ${goc}`);
    const dao = await chay({ ...elip, rong: 0.25, cao: 0.25, dao: true }, 'dao');
    const giuaDao = await doc(dao, 160, 120);
    const gocDao = await doc(dao, 8, 8);
    check(`ĐẢO: tâm thành đen (${giuaDao}) và góc giữ hình (${gocDao})`, giuaDao < 40 && gocDao > 180, `${giuaDao} vs ${gocDao}`);
    const cn = await chay({ hinh: 'chuNhat', x: 0.25, y: 0.5, rong: 0.2, cao: 0.4, feather: 0 }, 'chunhat');
    check(`chữ nhật lệch trái: điểm (80,120) giữ hình, điểm (280,120) đen`, (await doc(cn, 80, 120)) > 180 && (await doc(cn, 280, 120)) < 40);
    const tt = await chay({ hinh: 'tuyenTinh', x: 0.5, y: 0.5, rong: 0.3, cao: 0.3, feather: 0 }, 'tuyentinh');
    check('tuyến tính: nửa TRÁI giữ hình, nửa PHẢI đen', (await doc(tt, 60, 120)) > 180 && (await doc(tt, 260, 120)) < 40);

    /* SẮC ĐỘ (HM-FC-24): nguồn TRẮNG ở trên chỉ đo được độ sáng. Nguồn ĐỎ: bên TRONG mặt nạ phải
       còn đúng đỏ — khung xem không chạm vào phần trong. Measured on the code before the fix: `maskedmerge`
       with a mask whose Cb = Cr = 128 blends chroma 50 % with the black background ⇒ red 254·0·0 becomes
       165·37·37 in ALL four shapes. */
    const srcDo = join(work, 'do.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=320x240:r=30:d=1', '-c:v', 'libx264', '-qp', '0', '-pix_fmt', 'yuv420p', srcDo]);
    const rgb = async (file: string, x: number, y: number): Promise<number[]> => {
      // `format` TRƯỚC `crop`: cắt 1 px trên yuv420p là mặt phẳng sắc độ rộng 0 ⇒ ffmpeg từ chối.
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-'], { encoding: 'buffer' });
      return [...(stdout as unknown as Buffer)];
    };
    const nguonDo = await rgb(srcDo, 160, 120);
    for (const [hinh, m] of [
      ['elip', { ...elip, rong: 0.25, cao: 0.25, feather: 0.02 }],
      ['chữ nhật', { hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 0.3, cao: 0.3, feather: 0 }],
      ['bo góc', { hinh: 'boGoc', x: 0.5, y: 0.5, rong: 0.3, cao: 0.3, boGoc: 0.5, feather: 0 }],
      ['tuyến tính', { hinh: 'tuyenTinh', x: 0.8, y: 0.5, rong: 0.3, cao: 0.3, feather: 0 }],
    ] as const) {
      const ra = join(work, `do-${hinh}.png`);
      // Probe THẬT (320×240) như đường app: σ gblur tính theo chiều cao nguồn, không theo mặc định 1920.
      const probe = { durationSec: 1, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [], video: { index: 0, codecType: 'video' as const, codecName: 'h264', width: 320, height: 240, fps: 30 } };
      const argv = buildCutArgs({ inputPath: srcDo, outputPath: ra, start: 0, end: 1, mode: 'precise', settings, probe, addIns: { matNa: m as MatNa } });
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', srcDo, '-filter_complex', argv[argv.indexOf('-filter_complex') + 1], '-map', '[vmatna]', '-frames:v', '1', ra]);
      const tam = await rgb(ra, 160, 120);
      const lech = Math.max(...tam.map((v, i) => Math.abs(v - nguonDo[i])));
      check(`${hinh}: SẮC ĐỘ bên trong giữ nguyên — ${tam.join('·')} so với nguồn ${nguonDo.join('·')} (lệch ${lech} ≤ 3)`, lech <= 3);
    }
  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 500));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

renderThat().then(() => {
  console.log('');
  if (failed > 0) { console.log(`✗ MẶT NẠ: ${failed} phép trượt (${passed} đạt).`); process.exit(1); }
  console.log(`✓ Mặt nạ clip — ${passed} phép: hình học thuần · lưu-mở · ô 22 con dấu · thứ tự chuỗi lọc · render thật bốn hình.`);
});
