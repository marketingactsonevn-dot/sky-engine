/**
 * GATE CHUYỂN CẢNH xfade/acrossfade TRONG NHÓM GỘP — `npm run check:cut:chuyencanh` (04/09).
 *
 * Lệnh Đại ca 04/09 01:35 «làm hết transition» đảo quyết định 4 cũ. Cái giá của chuyển cảnh
 * là thứ gate này canh: mỗi mối nối RÚT tổng thời lượng đúng `d`, phá giả định «dài = cuối − đầu»
 * ở tiến độ, bed nhạc, manifest. Bốn nhóm phép:
 *
 *   A · ARGV — `buildXfadeArgs`: có xfade + acrossfade, `offset = lenA − d`, `duration = d`,
 *       không tiếng ⇒ không acrossfade; kiểu lạ không thể lọt qua `chuyenCanhDungDuoc`.
 *   B · KẾ HOẠCH — `duToanNhomGop`: file nối THAY cặp mảnh trong danh sách concat (nối tuần tự
 *       trái→phải cho chuỗi ba mảnh), cả nhóm ép precise + chuẩn hoá, `tongGiay = Σ − Σd`,
 *       mảnh chót bị bỏ; `tongGiayChuyenCanh`, `doDaiFileGop`/`mocTrenFileGop` (bed), plan
 *       `durationSec` và `durationById` đều trừ đúng Σd.
 *   C · STORE — `setSegmentTransition` từ chối clip ngoài nhóm / không có clip kế cùng nhóm, nhận
 *       ca hợp lệ (và kẹp giây vào mảnh ngắn); `null` luôn nhận.
 *   D · RENDER THẬT (chỉ khi có sidecar): hai mảnh lavfi 3 s + 2 s, fade 1 s ⇒ ffprobe đo
 *       4 s ± 1 khung; và cả kế hoạch nhóm (cắt → nối → concat) ⇒ 5 s ± 1 khung.
 *       G (HM-KT-12, 24/09): nhóm gộp trên nguồn ĐỒNG HỒ MÀU — mỗi khung ngoài cửa sổ hoà chiếu đúng
 *       giây nguồn của mảnh mình, mép tone đúng giờ (cả khi mảnh đầu 2×).
 *
 * The negative control was proven by temporarily changing `offset` in nhomGop/ffmpegArgs.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { buildXfadeArgs } from '../../src/cut/engine/ffmpegArgs';
import { KIEU_CHUYEN_CANH } from '../../src/cut/engine/types';
import { P_DOI_HINH, manChuyenCanhTai, xemThuDuoc } from '../../src/cut/core/chuyenCanh';
import { argvNoiNhom, chuyenCanhDungDuoc, duToanNhomGop, tongGiayChuyenCanh } from '../../src/cut/engine/nhomGop';
import type { CutTask } from '../../src/cut/engine/types';
import { bedChoNhom, doDaiFileGop, mocTrenFileGop } from '../../src/cut/core/bedNhom';
import { chuyenCanhCuaClip, mergeOrderOf } from '../../src/cut/core/fingerprint';
import { moiNoiCuaNhom } from '../../src/cut/components/Timeline/moiNoi';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { buildExportPlan } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { useStore } from '../../src/cut/store/useStore';
import type { VideoSegment } from '../../src/cut/types';
import { DONG_HO_FPS, docGiayTungKhung, docMepTone, dungSaiTone, lechPhaThu, mepToneMong, soKhung, soMepTone, taoNguonDongHo } from './dongHoMau';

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

const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/ra', chuanAmLuong: false, encoder: 'h264' };
const NORM = { width: 320, height: 240, fps: 30, withAudio: true };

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
console.log('\n─── A · ARGV của một mối nối');
{
  const argv = buildXfadeArgs({
    a: '/san/g-000.mp4', b: '/san/g-001.mp4', kieu: 'fade', d: 1, lenA: 3,
    outputPath: '/san/g-x000.mp4', withAudio: true, settings, hwEncoder: null, normalise: NORM,
  });
  const fc = argv[argv.indexOf('-filter_complex') + 1] ?? '';
  check('có xfade với đúng kiểu và duration = d', fc.includes('xfade=transition=fade:duration=1:'), fc);
  check('offset = lenA − d = 2', fc.includes(':offset=2[v]'), fc);
  check('có acrossfade d = 1 khi hai bên có tiếng', fc.includes('[0:a][1:a]acrossfade=d=1[a]'), fc);
  check('map [v] và [a], hai -i đúng thứ tự A rồi B',
    argv.indexOf('-i') < argv.lastIndexOf('-i') && argv[argv.indexOf('-i') + 1] === '/san/g-000.mp4' &&
      argv[argv.lastIndexOf('-i') + 1] === '/san/g-001.mp4' && argv.includes('[v]') && argv.includes('[a]'), argv.join(' '));
  check('encode: -r 30 theo profile nhóm + libx264 (không hwEncoder)', argv.includes('libx264') && argv[argv.indexOf('-r') + 1] === '30', argv.join(' '));
  const cam = buildXfadeArgs({ a: 'a', b: 'b', kieu: 'wipeleft', d: 0.5, lenA: 2, outputPath: 'o.mp4', withAudio: false, settings, normalise: { ...NORM, withAudio: false } });
  const fcCam = cam[cam.indexOf('-filter_complex') + 1] ?? '';
  check('không tiếng ⇒ không acrossfade, -an', !fcCam.includes('acrossfade') && cam.includes('-an'), cam.join(' '));
  check('offset không âm khi d = lenA (kẹp)', buildXfadeArgs({ a: 'a', b: 'b', kieu: 'fade', d: 5, lenA: 2, outputPath: 'o.mp4', withAudio: true, settings, normalise: NORM }).join(' ').includes(':offset=0[v]'));

  // Cửa `chuyenCanhDungDuoc`: mảnh chót · kiểu lạ · d kẹp min(lenA, lenB) · d ≤ 0.
  const pieces: NonNullable<CutTask['pieces']> = [
    { start: 0, end: 3, mode: 'copy', chuyenCanhRa: { kieu: 'fade', giay: 5 } },
    { start: 3, end: 5, mode: 'copy', chuyenCanhRa: { kieu: 'zoom' as never, giay: 1 } },
    { start: 5, end: 8, mode: 'copy', chuyenCanhRa: { kieu: 'fade', giay: 1 } },
  ];
  check('d kẹp vào min(lenA, lenB): 5 → 2', chuyenCanhDungDuoc(pieces, 0)?.giay === 2, JSON.stringify(chuyenCanhDungDuoc(pieces, 0)));
  check('kiểu lạ ⇒ null', chuyenCanhDungDuoc(pieces, 1) === null);
  check('mảnh chót ⇒ null', chuyenCanhDungDuoc(pieces, 2) === null);
  check('tổng giây chuyển cảnh = 2', tongGiayChuyenCanh(pieces) === 2, String(tongGiayChuyenCanh(pieces)));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── B · KẾ HOẠCH nhóm gộp — file nối thay cặp mảnh, tổng = Σ − Σd');
{
  const task = (pieces: NonNullable<CutTask['pieces']>): CutTask => ({
    id: 'G', outputName: 'reel.mp4', start: 0, end: 10, mode: 'copy', pieces,
  });
  const ke = (pieces: NonNullable<CutTask['pieces']>) =>
    duToanNhomGop({ task: task(pieces), sourcePath: '/src.mp4', probe: null, settings, stageDir: '/san', outputPath: '/ra/reel.mp4' });

  // Ba mảnh, một chuyển cảnh giữa 0 và 1: concat thấy [x000, 002].
  const k1 = ke([
    { start: 0, end: 3, mode: 'copy', chuyenCanhRa: { kieu: 'fade', giay: 1 } },
    { start: 3, end: 5, mode: 'copy' },
    { start: 5, end: 8, mode: 'copy' },
  ]);
  check('3 mảnh cắt + 1 mối nối', k1.manh.length === 3 && k1.manhNoi.length === 1, `${k1.manh.length}/${k1.manhNoi.length}`);
  check('danh sách concat = [file nối, mảnh 2] — file nối THAY cặp', k1.dongDanhSach.join('|') === "file 'G-x000.mp4'|file 'G-002.mp4'", k1.dongDanhSach.join('|'));
  check('duongManh khớp danh sách', k1.duongManh.join('|') === '/san/G-x000.mp4|/san/G-002.mp4', k1.duongManh.join('|'));
  check('cả nhóm ép precise (mustPrecise) dù mọi mảnh copy', k1.mustPrecise && k1.manh.every((m) => !m.args.includes('copy')));
  check('mảnh được chuẩn hoá (scale/pad/fps) để xfade nhận cùng profile', k1.manh.every((m) => m.args.join(' ').includes('force_original_aspect_ratio')));
  check('tongGiay = 3 + 2 + 3 − 1 = 7', k1.tongGiay === 7, String(k1.tongGiay));
  check('mối nối: doDaiGiay = 3 + 2 − 1 = 4, offset = 2', k1.manhNoi[0].doDaiGiay === 4 && k1.manhNoi[0].args.join(' ').includes(':offset=2[v]'));
  check('mối nối đọc ĐÚNG hai file mảnh 0 và 1', k1.manhNoi[0].args.includes('/san/G-000.mp4') && k1.manhNoi[0].args.includes('/san/G-001.mp4'));
  check('fileTam có cả file nối', k1.fileTam.includes('/san/G-x000.mp4'));

  // Chuỗi A~B~C: hai mối nối TUẦN TỰ, mối nối 2 đọc file nối 1; concat còn MỘT khối.
  const k2 = ke([
    { start: 0, end: 3, mode: 'copy', chuyenCanhRa: { kieu: 'fade', giay: 1 } },
    { start: 3, end: 5, mode: 'copy', chuyenCanhRa: { kieu: 'dissolve', giay: 0.5 } },
    { start: 5, end: 8, mode: 'copy' },
  ]);
  check('chuỗi 3 mảnh ⇒ 2 mối nối, concat còn 1 khối', k2.manhNoi.length === 2 && k2.dongDanhSach.length === 1, `${k2.manhNoi.length}/${k2.dongDanhSach.length}`);
  check('mối nối 2 đọc file của mối nối 1 (trái→phải)', k2.manhNoi[1].args.includes('/san/G-x000.mp4') && k2.manhNoi[1].args.includes('/san/G-002.mp4'));
  check('mối nối 2: lenA = 4 (đã nối) ⇒ offset = 3.5', k2.manhNoi[1].args.join(' ').includes(':offset=3.5[v]'), k2.manhNoi[1].args.join(' '));
  check('tongGiay = 8 − 1.5 = 6.5', Math.abs(k2.tongGiay - 6.5) < 1e-9, String(k2.tongGiay));

  // Mảnh chót mang chuyển cảnh ⇒ bỏ; không chuyển cảnh ⇒ kế hoạch y hệt trước (đối chứng).
  const k3 = ke([{ start: 0, end: 3, mode: 'copy' }, { start: 3, end: 5, mode: 'copy', chuyenCanhRa: { kieu: 'fade', giay: 1 } }]);
  check('chuyển cảnh trên mảnh chót ⇒ 0 mối nối, không ép precise, tongGiay = 5', k3.manhNoi.length === 0 && !k3.mustPrecise && k3.tongGiay === 5);
  const k0 = ke([{ start: 0, end: 3, mode: 'copy' }, { start: 3, end: 5, mode: 'copy' }]);
  check('ĐỐI CHỨNG: không chuyển cảnh ⇒ concat 2 mảnh copy như cũ', k0.dongDanhSach.length === 2 && k0.manhNoi.length === 0 && k0.manh[0].args.includes('copy'));

  // Bed nhạc: mốc sau mối nối lùi đúng d.
  const manh = [{ timelineStart: 0, doDai: 3, chuyenCanhRaGiay: 1 }, { timelineStart: 3, doDai: 2 }];
  check('doDaiFileGop = 3 + 2 − 1 = 4', doDaiFileGop(manh) === 4, String(doDaiFileGop(manh)));
  check('mốc timeline 4 s (1 s vào mảnh 2) ⇒ 3 s trong file ra (lùi 1 s)', mocTrenFileGop(manh, 4) === 3, String(mocTrenFileGop(manh, 4)));
  const bed = bedChoNhom(manh, { path: '/m.wav', startTime: 0, duration: 10, volume: 0.8 });
  check('bed bắc qua nhóm dài đúng 4 s', bed?.lengthSec === 4, JSON.stringify(bed));

  // Plan + con dấu + tiến độ: cùng một số.
  const segs = [
    clip('A', 0, 3, { mergeGroupId: 'G', chuyenCanhRa: { kieu: 'fade', giay: 1 } }),
    clip('B', 1, 2, { mergeGroupId: 'G' }),
    clip('C', 2, 3, { mergeGroupId: 'G' }),
  ];
  const plan = buildExportPlan({ segments: segs, settings, sourceName: 'src.mp4', addIns: { overlays: [], musicTracks: [] }, sourceDurationSec: 100 });
  const item = plan.items[0];
  check('plan: item gộp durationSec = 7, precise, mảnh 0 mang chuyenCanhRa', item?.durationSec === 7 && item?.mode === 'precise' && item?.pieces?.[0].chuyenCanhRa?.kieu === 'fade', JSON.stringify({ d: item?.durationSec, m: item?.mode, p: item?.pieces?.[0].chuyenCanhRa }));
  check('plan: totalSeconds = 7', plan.totalSeconds === 7, String(plan.totalSeconds));
  check('con dấu: roster mang A~fade:1.00 cho mọi thành viên', mergeOrderOf(segs[2], segs)?.includes('A~fade:1.00') === true, mergeOrderOf(segs[2], segs));
  check('chuyenCanhCuaClip: cùng phép kẹp với kế hoạch', chuyenCanhCuaClip(segs[0], segs[1])?.giay === 1 && chuyenCanhCuaClip(segs[2], undefined) === null);
  // Mảnh kế KHÔNG được giữ (KEEP tắt) ⇒ chuyển cảnh sang mảnh giữ kế tiếp — plan và con dấu cùng nhìn thấy.
  const segsBoB = segs.map((s) => (s.id === 'B' ? { ...s, isRetained: false } : s));
  const planBoB = buildExportPlan({ segments: segsBoB, settings, sourceName: 'src.mp4', addIns: { overlays: [], musicTracks: [] }, sourceDurationSec: 100 });
  check('tắt KEEP B ⇒ A nối sang C, durationSec = 3 + 3 − 1 = 5', planBoB.items[0]?.durationSec === 5, String(planBoB.items[0]?.durationSec));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── B-bis · MỐI NỐI: tay cầm chỉ mọc ở chỗ chuyển cảnh dựng được (FC-3, 11/09)');
{
  const g = (id: string, batDau: number, dai: number, them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id, startTime: batDau, endTime: batDau + dai, timelineStart: batDau, tag: id, isRetained: true, overlayIds: [], musicIds: [], ...them });
  const mepPhai = (x: VideoSegment) => x.timelineStart + (x.endTime - x.startTime) / (x.tocDo?.rate ?? 1);
  const nhomBa = [
    g('A', 0, 3, { mergeGroupId: 'G' }),
    g('B', 3, 3, { mergeGroupId: 'G', chuyenCanhRa: { kieu: 'wipeleft', giay: 1 } }),
    g('C', 6, 3, { mergeGroupId: 'G' }),
    g('D', 9, 3),
  ];
  const mn = moiNoiCuaNhom(nhomBa, mepPhai);
  check('nhóm ba thành viên ⇒ đúng HAI mối nối; clip lẻ D không đẻ mối nối nào', mn.length === 2, JSON.stringify(mn.map((x) => `${x.aId}->${x.bId}`)));
  check('mối nối A→B chưa có chuyển cảnh; B→C có wipeleft 1 s', mn[0].kieu === null && mn[1].kieu === 'wipeleft' && mn[1].giayChuyenCanh === 1, JSON.stringify(mn));
  check('mối nối đứng ở MÉP PHẢI của clip trái (3 s và 6 s)', mn[0].giay === 3 && mn[1].giay === 6, JSON.stringify([mn[0].giay, mn[1].giay]));
  check('trần kéo = min hai độ dài RA (3 s)', mn[0].tranGiay === 3 && mn[1].tranGiay === 3);
  // Hai clip KỀ NHAU mà KHÁC nhóm ⇒ không mối nối: xfade nối hai mảnh của MỘT file ra (§8.9).
  const khacNhom = [g('A', 0, 3, { mergeGroupId: 'G' }), g('B', 3, 3, { mergeGroupId: 'H' })];
  check('hai clip kề nhau KHÁC nhóm gộp ⇒ 0 mối nối (không tự gộp hai output)', moiNoiCuaNhom(khacNhom, mepPhai).length === 0);
  check('nhóm một thành viên ⇒ 0 mối nối', moiNoiCuaNhom([g('A', 0, 3, { mergeGroupId: 'G' })], mepPhai).length === 0);
  // Tốc độ: trần phải đo bằng GIÂY RA, cùng lỗ mà `kepChuyenCanh` vừa bịt.
  const nhanh = [
    g('A', 0, 4, { mergeGroupId: 'G', tocDo: { rate: 4, giuCaoDo: true }, chuyenCanhRa: { kieu: 'fade', giay: 3 } }),
    g('B', 1, 4, { mergeGroupId: 'G' }),
  ];
  const mnNhanh = moiNoiCuaNhom(nhanh, mepPhai);
  check('clip 4× (mảnh ra 1 s) ⇒ trần kéo = 1 s, và d = 3 bị kẹp về 1', mnNhanh[0].tranGiay === 1 && mnNhanh[0].giayChuyenCanh === 1, JSON.stringify(mnNhanh[0]));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── C · STORE — guard «clip kế phải cùng nhóm gộp»');
{
  const segs = [
    clip('A', 0, 3, { mergeGroupId: 'G' }),
    clip('B', 1, 2, { mergeGroupId: 'G' }),
    clip('C', 2, 3),
    clip('D', 3, 3, { mergeGroupId: 'H' }),
    clip('E', 4, 3, { mergeGroupId: 'H' }),
  ];
  useStore.setState({ segments: segs });
  const st = () => useStore.getState();
  check('A→B cùng nhóm ⇒ nhận, ghi đúng kiểu', st().setSegmentTransition('A', { kieu: 'wipeleft', giay: 1 }) === true && st().segments.find((s) => s.id === 'A')?.chuyenCanhRa?.kieu === 'wipeleft');
  check('giây kẹp vào mảnh ngắn hơn: 5 → 2', st().setSegmentTransition('A', { kieu: 'fade', giay: 5 }) === true && st().segments.find((s) => s.id === 'A')?.chuyenCanhRa?.giay === 2, JSON.stringify(st().segments.find((s) => s.id === 'A')?.chuyenCanhRa));
  check('B (chót của G, C ngoài nhóm) ⇒ TỪ CHỐI, không đổi gì', st().setSegmentTransition('B', { kieu: 'fade', giay: 1 }) === false && st().segments.find((s) => s.id === 'B')?.chuyenCanhRa === undefined);
  check('C (không thuộc nhóm) ⇒ TỪ CHỐI', st().setSegmentTransition('C', { kieu: 'fade', giay: 1 }) === false);
  check('D→E cùng nhóm H ⇒ nhận', st().setSegmentTransition('D', { kieu: 'slideright', giay: 0.5 }) === true);
  check('kiểu lạ ⇒ TỪ CHỐI', st().setSegmentTransition('D', { kieu: 'zoom' as never, giay: 1 }) === false);
  check('giây 0 ⇒ TỪ CHỐI', st().setSegmentTransition('D', { kieu: 'fade', giay: 0 }) === false);
  check('null ⇒ bỏ, luôn nhận (kể cả clip ngoài nhóm)', st().setSegmentTransition('A', null) === true && st().segments.find((s) => s.id === 'A')?.chuyenCanhRa === null && st().setSegmentTransition('C', null) === true);
  st().setSegmentTransition('D', null);
  st().undo();
  check('có lịch sử: undo trả lại chuyển cảnh của D', st().segments.find((s) => s.id === 'D')?.chuyenCanhRa?.kieu === 'slideright', JSON.stringify(st().segments.find((s) => s.id === 'D')?.chuyenCanhRa));
  st().setSegmentVideoFade('C', { hinhVao: -1, hinhRa: 2 });
  const c = st().segments.find((s) => s.id === 'C');
  check('fade hình qua store: kẹp ≥ 0 (−1 → 0), ra 2 s ghi đúng', c?.hinhVao === 0 && c?.hinhRa === 2, JSON.stringify({ vao: c?.hinhVao, ra: c?.hinhRa }));
  st().setSegmentVideoFade('C', { hinhVao: null });
  check('null ⇒ bỏ fade vào', st().segments.find((s) => s.id === 'C')?.hinhVao === null);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── F · XEM THỬ CHUYỂN CẢNH: tấm màn khớp ffmpeg, và nói thẳng về thứ chưa vẽ được');
{
  /* Bảng màn đo trên chính sidecar của kho (ffmpeg 8.1.2): giải trọng số ba thành phần từ hai
     mặt chroma. Phép ở đây canh rằng mã VẪN khớp bảng ấy — sửa bảng mà quên đo lại là màn hình
     lệch dần khỏi file ra, im lặng. */
  const MOC_DO: ReadonlyArray<readonly [number, number]> = [
    [0, 0], [0.033, 0.127], [0.1, 0.601], [0.167, 0.974], [0.2, 1],
    [0.3, 0.953], [0.5, 0.7], [0.7, 0.358], [0.9, 0.119], [1, 0],
  ];
  let lechMax = 0;
  for (const [p, mong] of MOC_DO) {
    const m = manChuyenCanhTai('fadeblack', p);
    lechMax = Math.max(lechMax, Math.abs((m?.doDuc ?? -1) - mong));
  }
  check(`màn «chìm qua đen» khớp bảng đo ffmpeg ở 10 mốc (lệch lớn nhất ${lechMax.toFixed(4)})`, lechMax < 0.002, String(lechMax));
  check('màn ĐỤC HOÀN TOÀN đúng tại P = 0,20 — chỗ player đổi khe A→B, nên cú khựng bị che',
    (manChuyenCanhTai('fadeblack', P_DOI_HINH)?.doDuc ?? 0) === 1);
  check('hai đầu cửa sổ màn TRONG SUỐT (không thì mối nối có một nháy tối ở ngoài chuyển cảnh)',
    manChuyenCanhTai('fadewhite', 0)?.doDuc === 0 && manChuyenCanhTai('fadewhite', 1)?.doDuc === 0);
  check('«chìm qua trắng» chỉ khác MÀU, bảng trùng khít (đo: trùng ba chữ số trên cả 31 khung)',
    manChuyenCanhTai('fadewhite', 0.5)?.doDuc === manChuyenCanhTai('fadeblack', 0.5)?.doDuc &&
      manChuyenCanhTai('fadewhite', 0.5)?.mau === '#ffffff' && manChuyenCanhTai('fadeblack', 0.5)?.mau === '#000000');
  check('p ngoài [0,1] bị kẹp, không ra NaN', manChuyenCanhTai('fadeblack', -5)?.doDuc === 0 && manChuyenCanhTai('fadeblack', 9)?.doDuc === 0);

  /* ĐỐI CHỨNG ÂM — bốn kiểu đòi HÌNH B phải trả null, và giao diện phải NÓI RA. Trả một tấm màn
     cho `fade` là vẽ sai: đo cho thấy `fade` là hoà tan tuyến tính thật, không có màn nào. */
  /* Mọi kiểu trừ hai kiểu chìm qua màu — đọc từ `KIEU_CHUYEN_CANH` (HM-FC-13 mở thêm 12 tên: danh
     sách chép tay ở đây sẽ bỏ sót đúng những tên mới). */
  for (const k of KIEU_CHUYEN_CANH.filter((x) => x !== 'fadeblack' && x !== 'fadewhite')) {
    check(`«${k}» KHÔNG có tấm màn ⇒ trả null (vẽ sai còn tệ hơn không vẽ)`, manChuyenCanhTai(k, 0.5) === null);
    check(`…và \`xemThuDuoc('${k}')\` nói KHÔNG`, xemThuDuoc(k) === false);
  }
  check('hai kiểu chìm qua màn thì nói CÓ', xemThuDuoc('fadeblack') && xemThuDuoc('fadewhite'));
  check('`xemThuDuoc` và `manChuyenCanhTai` là MỘT luật: có màn ⇔ xem thử được, ở mọi tiến độ',
    KIEU_CHUYEN_CANH.every((k) => [0, 0.2, 0.5, 1].every((p) => (manChuyenCanhTai(k, p) !== null) === xemThuDuoc(k))));

  const nguonVP = readFileSync(new URL('../../src/cut/components/VideoPlayer.tsx', import.meta.url), 'utf8');
  check('khung xem có vẽ màn THẬT (gọi `manChuyenCanhTai` trong vòng vẽ) và có nhãn cho thứ chưa vẽ được',
    /manChuyenCanhTai\(mn\.kieu/.test(nguonVP) && /data-chuyencanh-chua-ve/.test(nguonVP));
  /* Hai câu hỏi «vẽ được không» của VideoPlayer đi qua `xemThuDuoc`, không tự đoán bằng một tiến độ
     ma thuật (`manChuyenCanhTai(mn.kieu, 0.2) !== null`) — bản thứ hai của luật là thứ sẽ lệch. */
  check('VideoPlayer hỏi «vẽ được không» qua `xemThuDuoc`, không qua tiến độ ma thuật',
    (nguonVP.match(/xemThuDuoc\(mn\.kieu\)/g) ?? []).length === 2 && !/manChuyenCanhTai\(mn\.kieu,\s*0\.\d/.test(nguonVP));
  check('canvas được dựng cả khi dự án CHỈ có chuyển cảnh (không lớp phủ, không phụ đề, không fade)',
    /coManChuyenCanh/.test(nguonVP) && /coGiDeVe = hasOverlays[^;]*coManChuyenCanh/.test(nguonVP));
  check('khung xem và THƯỚC đọc CÙNG một hàm mối nối (không hai bản chép)',
    /moiNoiCuaNhom\(segments, drawnEnd\)/.test(nguonVP));
}

console.log('\n─── E · FILE DỰ ÁN — fade hình + chuyển cảnh sống qua một lần lưu, số hỏng bị KẸP');
{
  const luu = (segs: VideoSegment[]) =>
    JSON.stringify(buildProjectDocument({
      segments: segs, overlays: [], musicTracks: [], tracks: [], cutSettings: DEFAULT_RENDER_SETTINGS, sources: [], autoSnapping: false, mainTrackMagnet: false,
    } as never));
  const goc = [
    clip('A', 0, 8, { mergeGroupId: 'G', hinhVao: 0.5, hinhRa: 1, chuyenCanhRa: { kieu: 'slideleft', giay: 0.75 } }),
    clip('B', 1, 8, { mergeGroupId: 'G' }),
  ];
  const mo = parseProjectDocument(luu(goc)).segments[0];
  check('hinhVao/hinhRa/chuyenCanhRa còn nguyên sau lưu → mở',
    mo.hinhVao === 0.5 && mo.hinhRa === 1 && mo.chuyenCanhRa?.kieu === 'slideleft' && mo.chuyenCanhRa?.giay === 0.75, JSON.stringify(mo));
  const hong = JSON.parse(luu(goc));
  hong.segments[0].hinhVao = 500;
  hong.segments[0].hinhRa = -3;
  hong.segments[0].chuyenCanhRa = { kieu: 'zoom', giay: 1 };
  const moHong = parseProjectDocument(JSON.stringify(hong)).segments[0];
  check('fade 500 s trên clip 8 s ⇒ kẹp 8; fade âm ⇒ bỏ; kiểu lạ ⇒ bỏ chuyển cảnh',
    moHong.hinhVao === 8 && moHong.hinhRa === undefined && moHong.chuyenCanhRa === undefined, JSON.stringify(moHong));
  const hong2 = JSON.parse(luu(goc));
  hong2.segments[0].chuyenCanhRa = { kieu: 'fade', giay: 99 };
  check('giây chuyển cảnh 99 trên clip 8 s ⇒ kẹp 8', parseProjectDocument(JSON.stringify(hong2)).segments[0].chuyenCanhRa?.giay === 8);
  const cu = JSON.parse(luu([clip('A', 0, 8)]));
  check('dự án CŨ (không trường mới) ⇒ mở ra không có khoá nào mọc thêm',
    !('hinhVao' in parseProjectDocument(JSON.stringify(cu)).segments[0]) && !('chuyenCanhRa' in parseProjectDocument(JSON.stringify(cu)).segments[0]));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
async function renderThat(): Promise<void> {
  console.log('\n─── D · RENDER THẬT bằng sidecar');
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    console.log('  bỏ qua: chưa có sidecar ffmpeg/ffprobe');
    return;
  }
  const work = mkdtempSync(join(tmpdir(), 'chuyen-canh-'));
  const dur = async (p: string) => Number((await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p])).stdout.trim());
  const KHUNG = 1 / 30;
  try {
    const lavfi = async (out: string, giay: number, mau: string) =>
      run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${mau}:size=320x240:rate=30:duration=${giay}`,
        '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${giay}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out]);
    const a = join(work, 'a.mp4');
    const b = join(work, 'b.mp4');
    await lavfi(a, 3, 'red');
    await lavfi(b, 2, 'blue');
    const out = join(work, 'x.mp4');
    await run(FFMPEG, buildXfadeArgs({ a, b, kieu: 'fade', d: 1, lenA: 3, outputPath: out, withAudio: true, settings, hwEncoder: null, normalise: NORM }));
    const d1 = await dur(out);
    check(`xfade 3 s + 2 s, d = 1 ⇒ file 4 s ± 1 khung (đo ${d1.toFixed(3)})`, Math.abs(d1 - 4) <= KHUNG + 0.01, String(d1));

    // Cả kế hoạch nhóm: nguồn 6 s, hai mảnh [0,3) [3,6), fade 1 s ⇒ 5 s.
    const src = join(work, 'src.mp4');
    await lavfi(src, 6, 'green');
    const san = join(work, 'san');
    const ra = join(work, 'reel.mp4');
    const ke = duToanNhomGop({
      task: { id: 'G', outputName: 'reel.mp4', start: 0, end: 6, mode: 'copy', pieces: [
        { start: 0, end: 3, mode: 'copy', chuyenCanhRa: { kieu: 'wipeleft', giay: 1 } },
        { start: 3, end: 6, mode: 'copy' },
      ] },
      sourcePath: src, probe: null, settings, stageDir: san, outputPath: ra,
    });
    await run('mkdir', ['-p', san]);
    for (const m of ke.manh) await run(FFMPEG, m.args);
    for (const n of ke.manhNoi) await run(FFMPEG, n.args);
    const ds = join(san, 'concat.txt');
    writeFileSync(ds, ke.duongManh.map((p) => `file '${p}'`).join('\n') + '\n');
    await run(FFMPEG, argvNoiNhom(ke, ds, ra));
    const d2 = await dur(ra);
    check(`kế hoạch nhóm cắt→nối→concat ⇒ ${ke.tongGiay} s ± 1 khung (đo ${d2.toFixed(3)})`, Math.abs(d2 - ke.tongGiay) <= KHUNG + 0.01, String(d2));

    /* ═══ E · CHUYỂN CẢNH GẶP TỐC ĐỘ CLIP — lỗ mở ra 10/09, bịt 11/09 ═══════════════════════
       `xfade` đọc `offset = lenA − d` với `lenA` là giây trong FILE RA, nhưng bốn cửa kẹp `d`
       lại đo bằng giây NGUỒN. Trước FC-1 hai số ấy luôn bằng nhau. Với rate ≠ 1 chúng lệch đúng
       `rate` lần, và kế hoạch nói một đằng, đĩa ra một nẻo.

       Ca 1 (ca ĐỎ trước khi sửa): mảnh [0,5) ở 4× ⇒ mảnh ra 1,25 s; đặt d = 2 s.
         · bản cũ: kẹp theo nguồn ⇒ nhận d = 2 ⇒ tongGiay = 1,25 + 5 − 2 = 4,25 s,
           nhưng `offset = max(0, 1,25 − 2) = 0` ⇒ ffmpeg ra 5,00 s. Lệch 0,75 s.
         · bản mới: kẹp theo giây ra ⇒ d = 1,25 ⇒ tongGiay = 5,00 = đĩa.
       Ca 2 (chống hồi quy, xanh ở CẢ hai bản): rate 2× và d nhỏ hơn mảnh ra ⇒ mối nối thường. */
    const chayNhom = async (
      ten: string,
      rate: number,
      giayChuyenCanh: number,
    ): Promise<{ ke: ReturnType<typeof duToanNhomGop>; do: number }> => {
      const sanE = join(work, `san-${ten}`);
      const raE = join(work, `reel-${ten}.mp4`);
      const keE = duToanNhomGop({
        task: {
          id: `G-${ten}`,
          outputName: `reel-${ten}.mp4`,
          start: 0,
          end: 10,
          mode: 'copy',
          pieces: [
            { start: 0, end: 5, mode: 'precise', addIns: { tocDo: { rate, giuCaoDo: true } }, chuyenCanhRa: { kieu: 'fade', giay: giayChuyenCanh } },
            { start: 5, end: 10, mode: 'copy' },
          ],
        },
        sourcePath: src10,
        probe: null,
        settings,
        stageDir: sanE,
        outputPath: raE,
      });
      await run('mkdir', ['-p', sanE]);
      for (const m of keE.manh) await run(FFMPEG, m.args);
      for (const nn of keE.manhNoi) await run(FFMPEG, nn.args);
      const dsE = join(work, `concat-${ten}.txt`);
      writeFileSync(dsE, keE.duongManh.map((x) => `file '${x}'`).join('\n') + '\n');
      await run(FFMPEG, argvNoiNhom(keE, dsE, raE));
      return { ke: keE, do: await dur(raE) };
    };
    const src10 = join(work, 'src10.mp4');
    await lavfi(src10, 10, 'orange');

    const e1 = await chayNhom('4x', 4, 2);
    check(
      `4×: d = 2 s bị kẹp về giây RA (1,25) ⇒ kế hoạch ${e1.ke.tongGiay.toFixed(3)} s = đĩa ${e1.do.toFixed(3)} s ± 1 khung`,
      Math.abs(e1.do - e1.ke.tongGiay) <= KHUNG + 0.05,
      `kế hoạch ${e1.ke.tongGiay} · đĩa ${e1.do}`,
    );
    check(
      '4×: giây chồng ghi trong kế hoạch = 1,25 (giây RA), không phải 2 (giây nguồn)',
      Math.abs(tongGiayChuyenCanh([
        { start: 0, end: 5, mode: 'precise', addIns: { tocDo: { rate: 4, giuCaoDo: true } }, chuyenCanhRa: { kieu: 'fade', giay: 2 } },
        { start: 5, end: 10, mode: 'copy' },
      ]) - 1.25) < 1e-6,
    );

    const e2 = await chayNhom('2x', 2, 1);
    check(
      `2×: mối nối thường (d = 1 < mảnh ra 2,5) ⇒ kế hoạch ${e2.ke.tongGiay.toFixed(3)} s = đĩa ${e2.do.toFixed(3)} s ± 1 khung`,
      Math.abs(e2.do - e2.ke.tongGiay) <= KHUNG + 0.05,
      `kế hoạch ${e2.ke.tongGiay} · đĩa ${e2.do}`,
    );
    const co = await run(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', ra]);
    check('file ra có cả hình lẫn tiếng', co.stdout.includes('video') && co.stdout.includes('audio'), co.stdout);

    /* ═══ G · ĐỒNG HỒ MÀU (HM-KT-12, 24/09) — nhóm gộp lấy ĐÚNG đoạn nguồn quanh mối nối ═══════════
       Ba phép trên đo độ DÀI; một mảnh cắt nhầm đoạn vẫn cho đúng độ dài. Nguồn ở đây tự khai giờ
       (`dongHoMau.ts`: mỗi giây một màu, tone 1 kHz giây lẻ). Hai mảnh [1,5) → [6,10) nối `fade`:
       ngoài cửa sổ hoà, mỗi khung phải chiếu đúng giây nguồn của mảnh mình, mỗi mép tone đúng giờ.
       Ca 2: mảnh đầu 2× ⇒ `offset` tính bằng giây RA (lỗ 10/09 ở khối E) — mảnh sau phải vào đúng
       giây 1,5 của file. Cửa sổ hoà không so (hai nguồn đang trộn). Hình mảnh 2× biên 2 khung ra
       (ffmpeg trễ 1,5 khung khi dồn 60 → 30, xem khối M của `check:cut:tocdo`). Phá cố ý:
       `SKY_DONG_HO_LECH=1` dời mọi mảnh +1 khung nguồn khi dựng kế hoạch ⇒ đỏ.
       GỐC REEL (đo 24/09, lượt tích hợp W01): `argvNoiNhom` nối bằng concat `-c copy`, và concat BỎ edit list của
       AAC ⇒ luồng hình của reel bắt đầu ở 0,021 s còn luồng tiếng mang 1 024 mẫu mồi (21,3 ms câm) từ 0 — CẢ HAI
       luồng cùng trễ 21 ms (hình-tiếng vẫn khớp nhau). Gate đo theo GỐC = `start_time` của luồng hình (ffprobe) và
       GHIM gốc ấy ≤ một khung AAC (22,4 ms) — gốc trôi xa hơn là đỏ. The root cause is P01 debt (export
       joins) and is not fixed in this output-reading gate. */
    const dongHo = join(work, 'dong-ho.mp4');
    taoNguonDongHo(dongHo, 10);
    const lech = lechPhaThu();
    const caDongHo = [
      { ten: '1× nối fade 1 s', rate: 1, d: 1, bien: 0.5 },
      { ten: 'mảnh đầu 2× nối fade 0,5 s', rate: 2, d: 0.5, bien: 2 },
    ] as const;
    for (const c of caDongHo) {
      const sanG = join(work, `san-dh-${c.rate}`);
      const raG = join(work, `reel-dh-${c.rate}.mp4`);
      const keG = duToanNhomGop({
        task: { id: `DH-${c.rate}`, outputName: `reel-dh-${c.rate}.mp4`, start: 1 + lech, end: 10, mode: 'copy', pieces: [
          { start: 1 + lech, end: 5 + lech, mode: 'precise', ...(c.rate !== 1 ? { addIns: { tocDo: { rate: c.rate, giuCaoDo: true } } } : {}), chuyenCanhRa: { kieu: 'fade', giay: c.d } },
          { start: 6 + lech, end: 10, mode: 'copy' },
        ] },
        sourcePath: dongHo, probe: null, settings, stageDir: sanG, outputPath: raG,
      });
      await run('mkdir', ['-p', sanG]);
      for (const m of keG.manh) await run(FFMPEG, m.args);
      for (const nn of keG.manhNoi) await run(FFMPEG, nn.args);
      const dsG = join(work, `concat-dh-${c.rate}.txt`);
      writeFileSync(dsG, keG.duongManh.map((x) => `file '${x}'`).join('\n') + '\n');
      await run(FFMPEG, argvNoiNhom(keG, dsG, raG));
      const lenA = 4 / c.rate;
      const offset = lenA - c.d;
      const tong = lenA + 4 - c.d;
      const pg = await run(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=start_time', '-of', 'csv=p=0', raG]);
      const goc = Number(pg.stdout.trim());
      check(`đồng hồ — ${c.ten}: gốc reel (start_time luồng hình) ${(goc * 1000).toFixed(1)} ms ≤ một khung AAC 22,4 ms`,
        Number.isFinite(goc) && goc >= 0 && goc <= 1024 / 48000 + 0.001, pg.stdout.trim());
      const k = soKhung(docGiayTungKhung(raG), (tt) => {
        const t = tt - goc;
        if (t >= tong) return undefined;
        if (t < 0) return undefined;
        if (t < offset) return 1 + t * c.rate;
        if (t < lenA) return undefined;
        return 6 + (t - offset);
      }, c.bien);
      check(`đồng hồ — ${c.ten}: ${k.soSo}/${k.soKhung} khung so được, ${k.soSai} khung sai giây nguồn`,
        k.soSo >= 0.6 * (tong - c.d) * DONG_HO_FPS && k.soSai === 0, k.chiTiet);
      const mong = [...mepToneMong(1, 5, c.rate, goc), ...mepToneMong(6, 10, 1, offset + goc)];
      const mt = soMepTone(docMepTone(raG), mong, tong + goc, [[0, goc + 0.03], [offset + goc - 0.03, lenA + goc - 0.03]]);
      check(`đồng hồ — ${c.ten}: mép tone ngoài cửa sổ hoà lệch tối đa ${mt.lechMaxMs.toFixed(0)} ms (trần ${dungSaiTone(c.rate).toFixed(0)} ms)`,
        mt.ok && mt.lechMaxMs <= dungSaiTone(c.rate), mt.chiTiet);
    }
  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 600));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

renderThat().then(() => {
  console.log('');
  if (failed > 0) {
    console.log(`✗ CHUYỂN CẢNH: ${failed} phép trượt (${passed} đạt).`);
    process.exit(1);
  }
  console.log(`✓ Chuyển cảnh xfade/acrossfade — ${passed} phép: argv · kế hoạch nối tuần tự · tổng = Σ − Σd (plan/bed/tiến độ/con dấu) · guard store · render thật.`);
});
