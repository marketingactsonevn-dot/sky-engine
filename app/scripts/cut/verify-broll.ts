/**
 * GATE B-ROLL — `npm run check:cut:broll` (FC-2 mũi B7, 11/09).
 *
 * Mũi này hứa năm điều, mỗi điều là một khối dưới đây:
 *   A · ĐỌC — luật GIAO NHAU (một đoạn trải ba clip thì cả ba clip đều nung), và mép cắt đầu
 *       cộng đúng vào `sourceInSec` để clip thứ hai ĐỌC TIẾP chứ không phát lại từ đầu.
 *   B · LƯU-MỞ — `sourceInSec` sống qua một vòng ghi/đọc dự án.
 *   C · CON DẤU — ô mới CHỈ mọc cho họ `video`; overlay ảnh/chữ giữ chuỗi cũ TỪNG BYTE.
 *   D · ARGV — `-i` đứng SAU caption, chỉ số nhạc/anullsrc dịch theo, thứ tự mắt lọc đúng, và
 *       clip KHÔNG B-roll cho argv trùng từng byte với trước khi có tính năng.
 *   E · RENDER THẬT — B-roll hiện ĐÚNG GIÂY, biến mất ngoài cửa sổ, và trên clip 2× nó vẫn chạy
 *       1× (phép bù `setpts=(PTS-STARTPTS)*rate`).
 *       Từ HM-KT-12 (24/09) thêm B-roll ĐỒNG HỒ MÀU: MỌI khung trong cửa sổ phải chiếu đúng giây B-roll
 *       (mép đọc, B-roll 2×, nền 2×), ngoài cửa sổ không có mã.
 *
 * Khối E là khối duy nhất trả lời được câu «B-roll có thật sự vào file không» — bốn khối trên chỉ
 * chứng minh app nói đúng ý mình.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { segmentFingerprint } from '../../src/cut/core/fingerprint';
import { addInsDigestOf } from '../../src/cut/core/addInCoverage';
import { resolveClipAddIns } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { useStore } from '../../src/cut/store/useStore';
import type { OverlayItem, VideoSegment } from '../../src/cut/types';
import { DONG_HO_FPS, docGiayTungKhung, lechPhaThu, soKhung, taoNguonDongHo } from './dongHoMau';

const run = promisify(execFile);
let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};

const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/broll', mode: 'precise', encoder: 'h264', quality: 26 };
const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
  ({ id: 'c1', startTime: 0, endTime: 4, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them });
const broll = (them: Partial<OverlayItem> = {}): OverlayItem =>
  ({ id: 'ov1', type: 'video', startTime: 0, duration: 4, positionX: 50, positionY: 50, opacity: 1,
     sourcePath: '/tmp/broll.mp4', contentUrl: 'asset://broll.mp4', ...them });

console.log('─── A · ĐỌC: luật giao nhau + mép cắt đầu');
{
  const ov = broll({ startTime: 2, duration: 9, sourceInSec: 5 });
  const thuVien = { overlays: [ov], musicTracks: [], attachedOverlayIds: new Set(['ov1']) };
  // Ba clip liền nhau 4 s: đoạn phủ từ giây 2 tới giây 11, tức chạm cả ba.
  const ba = [0, 4, 8].map((t) =>
    resolveClipAddIns(clip({ id: `c${t}`, timelineStart: t, startTime: 0, endTime: 4 }), thuVien));
  check('đoạn trải ba clip ⇒ CẢ BA clip đều nung (không chỉ clip sở hữu)',
    ba.every((r) => (r.addIns?.videos?.length ?? 0) === 1), ba.map((r) => r.addIns?.videos?.length ?? 0).join(','));
  const doc = ba.map((r) => r.addIns?.videos?.[0]?.sourceInSec ?? 0);
  check('mép cắt đầu cộng dồn: clip 1 đọc từ 5 s, clip 2 từ 7 s, clip 3 từ 11 s (đọc TIẾP, không phát lại)',
    doc[0] === 5 && doc[1] === 7 && doc[2] === 11, doc.join(' · '));
  const cuaSo = ba.map((r) => [r.addIns?.videos?.[0]?.startSec, r.addIns?.videos?.[0]?.endSec]);
  check('cửa sổ trên từng clip đúng: [2,4] · [0,4] · [0,3]',
    JSON.stringify(cuaSo) === JSON.stringify([[2, 4], [0, 4], [0, 3]]), JSON.stringify(cuaSo));

  // Cùng ba clip ấy nhưng clip GIỮA chạy 2×: mép đọc của clip 3 KHÔNG được đổi, vì B-roll chạy 1×.
  const nhanh = resolveClipAddIns(clip({ id: 'c8', timelineStart: 8, startTime: 0, endTime: 4, tocDo: { rate: 2, giuCaoDo: true } }), thuVien);
  check('clip nhanh 2× KHÔNG làm mép đọc nhảy (B-roll chạy 1×, không bị cuốn theo tốc độ)',
    nhanh.addIns?.videos?.[0]?.sourceInSec === 11, String(nhanh.addIns?.videos?.[0]?.sourceInSec));

  const moCoi = resolveClipAddIns(clip(), { overlays: [broll()], musicTracks: [], attachedOverlayIds: new Set<string>() });
  check('đoạn MỒ CÔI (không gắn clip nào) vẫn KHÔNG nung — giữ hợp đồng NO_CLIP',
    (moCoi.addIns?.videos?.length ?? 0) === 0);
  const khongDuong = resolveClipAddIns(clip(), { overlays: [broll({ sourcePath: undefined, contentUrl: 'blob:x' })], musicTracks: [], attachedOverlayIds: new Set(['ov1']) });
  check('đoạn không có đường dẫn thật ⇒ không nung, VÀ có một câu giải thích',
    (khongDuong.addIns?.videos?.length ?? 0) === 0 && khongDuong.notes.length === 1, khongDuong.notes.join('|'));
  check('có B-roll ⇒ `burnsIn` = true (clip không copy được nữa)',
    resolveClipAddIns(clip(), thuVien).burnsIn === true);

  /* ĐỜI LUẬT CỠ ĐI QUA BIÊN ĐỌC (13/09). Preview đọc `luatCo` thẳng từ store; exporter chỉ thấy
     nó nếu `resolveClipAddIns` chép sang add-in. Quên một dòng chép là preview phủ kín khung còn file
     ra kẹp 35 % — đúng kiểu nói dối mà luật cỡ mới sinh ra để chấm dứt. Hỏi CẢ HAI họ (ảnh đi một
     nhánh riêng trong hàm ấy), và đối chứng lớp đời 1: khoá phải VẮNG để argv cũ y từng byte. */
  const moiB = resolveClipAddIns(clip(), { overlays: [broll({ luatCo: 2, heightPercent: 177.8 })], musicTracks: [], attachedOverlayIds: new Set(['ov1']) });
  const moiA = resolveClipAddIns(clip(), { overlays: [broll({ type: 'image', sourcePath: '/tmp/a.png', luatCo: 2, heightPercent: 177.8 })], musicTracks: [], attachedOverlayIds: new Set(['ov1']) });
  const cuB = resolveClipAddIns(clip(), thuVien);
  check('lớp ĐỜI 2 (B-roll và ảnh) ⇒ add-in mang `luatCo: 2` và cỡ 177,8 % sang exporter',
    moiB.addIns?.videos?.[0]?.luatCo === 2 && moiB.addIns?.videos?.[0]?.heightPercent === 177.8 && moiA.addIns?.images?.[0]?.luatCo === 2,
    JSON.stringify([moiB.addIns?.videos?.[0], moiA.addIns?.images?.[0]]));
  const dongB = resolveClipAddIns(clip(), { overlays: [broll({ luatCo: 2, duongCong: { co: [{ tSec: 0, giaTri: 20 }, { tSec: 3, giaTri: 60 }] } })], musicTracks: [], attachedOverlayIds: new Set(['ov1']) });
  const phangB = resolveClipAddIns(clip(), { overlays: [broll({ luatCo: 2, duongCong: { co: [{ tSec: 0, giaTri: 30 }, { tSec: 3, giaTri: 30 }] } })], musicTracks: [], attachedOverlayIds: new Set(['ov1']) });
  check('cờ `coDong` (của CẢ lớp) đi sang exporter khi kênh cỡ có đường cong; đường phẳng / không đường ⇒ không cờ',
    dongB.addIns?.videos?.[0]?.coDong === true && !('coDong' in (phangB.addIns?.videos?.[0] ?? {})) && !('coDong' in (moiB.addIns?.videos?.[0] ?? {})),
    JSON.stringify([dongB.addIns?.videos?.[0]?.coDong, phangB.addIns?.videos?.[0]?.coDong]));
  check('[đối chứng] lớp ĐỜI 1 ⇒ add-in KHÔNG có khoá `luatCo` (argv cũ y từng byte)',
    !!cuB.addIns?.videos?.[0] && !('luatCo' in (cuB.addIns?.videos?.[0] ?? {})), JSON.stringify(cuB.addIns?.videos?.[0]));
}

{
  const ov = broll({ startTime: 2, duration: 4, sourceInSec: 5, tocDo: { rate: 2, giuCaoDo: true } });
  const resolved = resolveClipAddIns(clip({ timelineStart: 4 }), { overlays: [ov], musicTracks: [], attachedOverlayIds: new Set(['ov1']) });
  check('B-roll 2× cắt qua clip kế: đọc từ 9 s, giữ tốc độ riêng',
    resolved.addIns?.videos?.[0]?.sourceInSec === 9 && resolved.addIns?.videos?.[0]?.tocDo?.rate === 2);
  useStore.getState().clearAll();
  useStore.setState({ overlays: [ov] });
  useStore.getState().updateOverlay(ov.id, { startTime: 3, duration: 3 });
  check('tỉa trái B-roll 2×: 1 s timeline ăn 2 s nguồn', useStore.getState().overlays[0]?.sourceInSec === 7);
  const restored = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  check('tốc độ B-roll sống qua lưu/mở', restored.overlays[0]?.tocDo?.rate === 2);
}

console.log('\n─── B · LƯU-MỞ');
{
  useStore.getState().clearAll();
  useStore.setState({ overlays: [broll({ sourceInSec: 12.5, heightPercent: 40, rotationDeg: 15 })] } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  const ov = doc.overlays[0];
  check('B-roll sống sót một vòng lưu-mở, đủ kiểu + mép đọc + cỡ + góc xoay',
    ov?.type === 'video' && ov.sourceInSec === 12.5 && ov.heightPercent === 40 && ov.rotationDeg === 15,
    JSON.stringify(ov));
  const bay = parseProjectDocument(JSON.stringify({
    ...JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState()))),
    overlays: [{ ...broll(), sourceInSec: -9 }],
  }));
  check('file sửa tay ghi mép đọc ÂM ⇒ kẹp về 0 lúc ĐỌC, không lúc render', bay.overlays[0]?.sourceInSec === 0,
    String(bay.overlays[0]?.sourceInSec));
}

console.log('\n─── C · CON DẤU: ô mới chỉ mọc cho họ `video`');
{
  const seg = clip();
  const gan = { overlays: new Set(['ov1']), music: new Set<string>() };
  const dau = (ovs: OverlayItem[]) => addInsDigestOf(seg, gan, ovs, []).overlays;
  const anh: OverlayItem = { id: 'ov1', type: 'image', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1 };
  check('overlay ẢNH: chuỗi vẫn đúng 16 ô — không một dự án cũ nào stale vì mũi này',
    JSON.parse(dau([anh])).length === 16, dau([anh]));
  const b0 = dau([broll({ sourceInSec: 0 })]);
  const b5 = dau([broll({ sourceInSec: 5 })]);
  check('B-roll mép đọc 0 ⇒ vẫn 16 ô (mặc định không nối ô thừa)', JSON.parse(b0).length === 16, b0);
  check('B-roll mép đọc 5 ⇒ 17 ô, và chuỗi ĐỔI (kéo mép trái làm clip stale)',
    JSON.parse(b5).length === 17 && b0 !== b5, b5);
  const RONG = { overlays: '', music: '' };
  const f0 = segmentFingerprint(seg, undefined, addInsDigestOf(seg, gan, [broll({ sourceInSec: 0 })], []), settings);
  const f5 = segmentFingerprint(seg, undefined, addInsDigestOf(seg, gan, [broll({ sourceInSec: 5 })], []), settings);
  check('con dấu clip đổi theo mép đọc', f0 !== f5);
  check('clip không add-in nào vẫn cho hai chuỗi rỗng', addInsDigestOf(seg, { overlays: new Set(), music: new Set() }, [], []).overlays === RONG.overlays);
}

console.log('\n─── D · ARGV');
{
  const fc = (addIns: object | null, them: object = {}) => {
    const argv = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: null, addIns: addIns as never, ...them } as never);
    return { argv, fc: argv[argv.indexOf('-filter_complex') + 1] ?? '' };
  };
  const V = { path: '/tmp/b.mp4', startSec: 1, endSec: 3, positionX: 50, positionY: 50, opacity: 1 };

  check('clip KHÔNG B-roll ⇒ argv trùng TỪNG BYTE với trước khi có tính năng (mảng rỗng cũng vậy)',
    JSON.stringify(fc({ videos: [] }).argv) === JSON.stringify(fc(null).argv));
  check('B-roll không có đường dẫn ⇒ bỏ im lặng, argv vẫn trùng từng byte',
    JSON.stringify(fc({ videos: [{ ...V, path: '' }] }).argv) === JSON.stringify(fc(null).argv));

  const mot = fc({ videos: [V] });
  check('`-i` của B-roll được nạp', mot.argv.includes('/tmp/b.mp4'));
  check('bốn mắt đúng thứ tự: trim → setpts → scale/format → overlay',
    /\[1:v\]trim=start=0:end=2,setpts=PTS-STARTPTS\+1\/TB,.*format=rgba\[obr0\]/.test(mot.fc), mot.fc);
  check('cửa sổ `enable` đúng giây', /\[obr0\]overlay=.*enable='between\(t,1,3\)'\[vbr0\]/.test(mot.fc), mot.fc);

  // THỨ TỰ `-i`: ảnh → caption → B-roll. Nhạc và anullsrc phải dịch theo, không được gõ tay.
  const ba = fc({
    images: [{ path: '/tmp/i.png', startSec: 0, endSec: 1, positionX: 10, positionY: 10, opacity: 1 }],
    text: [{ text: 'x', pngPath: '/tmp/t.png', startSec: 0, endSec: 1, positionX: 50, positionY: 50, fontSize: 24, color: '#fff', opacity: 1 }],
    videos: [V],
    music: [{ path: '/tmp/m.mp3', startSec: 0, endSec: 2, volume: 0.5 }],
  });
  const thuTu = ba.argv.filter((_x, i) => ba.argv[i - 1] === '-i');
  check('thứ tự `-i`: nguồn → ảnh → caption → B-roll → nhạc',
    JSON.stringify(thuTu) === JSON.stringify(['/tmp/in.mp4', '/tmp/i.png', '/tmp/t.png', '/tmp/b.mp4', '/tmp/m.mp3']), thuTu.join(' '));
  check('B-roll đọc `[3:v]` và nhạc đọc `[4:a]` — chỉ số dịch theo, không gõ tay',
    ba.fc.includes('[3:v]trim=') && ba.fc.includes('[4:a]'), ba.fc);
  const iImg = ba.fc.indexOf('[oimg0]overlay');
  const iBr = ba.fc.indexOf('[obr0]overlay');
  /* Add-in KHÔNG mang `thuTu` (mảng đã xếp theo họ) ⇒ thứ tự họ cũ. Thứ tự chồng theo mảng — kể cả
     B-roll nằm DƯỚI ảnh — do `check:cut:zorder` canh (HM-FC-01, 24/09). */
  check('không `thuTu` ⇒ thứ tự họ: B-roll ghép SAU ảnh', iImg >= 0 && iBr > iImg, `${iImg} → ${iBr}`);

  const chuan = fc({ videos: [V] }, { normaliseForConcat: { width: 640, height: 480, fps: 30, withAudio: false } });
  check('B-roll đứng TRƯỚC `normalise` (ghép theo khung NGUỒN rồi mới co cả khung)',
    chuan.fc.indexOf('[obr0]overlay') < chuan.fc.indexOf('[vnorm]'), chuan.fc);

  // ─ Phép bù tốc độ ─
  const nhanh = fc({ videos: [{ ...V, startSec: 0, endSec: 2 }], tocDo: { rate: 2, giuCaoDo: true } });
  check('clip 2×: cửa sổ RA [0,2] thành cửa sổ NỀN [0,4]', /enable='between\(t,0,4\)'/.test(nhanh.fc), nhanh.fc);
  check('clip 2×: chỉ ĂN 2 s nội dung B-roll (trim end=2), không phải 4', /trim=start=0:end=2/.test(nhanh.fc), nhanh.fc);
  check('clip 2×: có mắt bù `(PTS-STARTPTS)*2` để B-roll vẫn chạy 1×', /setpts=\(PTS-STARTPTS\)\*2\+0\/TB/.test(nhanh.fc), nhanh.fc);
  check('clip 1×: KHÔNG có mắt nhân nào (không trả một byte cho tính năng không dùng)',
    !/\(PTS-STARTPTS\)\*/.test(mot.fc));
}

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

/** Tên màu gần nhất của một pixel — đủ để đọc «giây thứ mấy của B-roll đang hiện». */
function tenMau(r: number, g: number, b: number): string {
  const bang: Array<[string, number, number, number]> = [
    ['đen', 0, 0, 0], ['đỏ', 255, 0, 0], ['lục', 0, 128, 0], ['lam', 0, 0, 255], ['trắng', 255, 255, 255],
  ];
  let ten = '?';
  let min = Infinity;
  for (const [n, rr, gg, bb] of bang) {
    const d = (r - rr) ** 2 + (g - gg) ** 2 + (b - bb) ** 2;
    if (d < min) { min = d; ten = n; }
  }
  return ten;
}

async function renderThat(): Promise<void> {
  console.log('\n─── E · RENDER THẬT');
  if (!existsSync(FFMPEG)) { check('có sidecar ffmpeg', false, FFMPEG); return; }
  const work = mkdtempSync(join(tmpdir(), 'sky-broll-'));
  try {
    // NỀN đen 320×240, 4 s. B-ROLL 64×64, 4 s, MỖI GIÂY MỘT MÀU — nhờ vậy một pixel ở giữa khung
    // ra trả lời thẳng câu «đang chiếu giây thứ mấy của B-roll», không cần suy luận.
    const nen = join(work, 'nen.mp4');
    // NỀN CÓ TIẾNG, cố ý: nhánh tốc độ dựng `[0:a]…atempo`, và một nguồn CÂM làm cả chuỗi lọc
    // chết với «Stream specifier ':a' matches no streams» — tức khối 3 sẽ đỏ vì fixture, không
    // phải vì mã. Đây đúng thứ mà một bàn dựng thật luôn có.
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=4',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nen]);
    const bro = join(work, 'broll.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=30:d=1',
      '-f', 'lavfi', '-i', 'color=c=green:s=64x64:r=30:d=1',
      '-f', 'lavfi', '-i', 'color=c=blue:s=64x64:r=30:d=1',
      '-f', 'lavfi', '-i', 'color=c=white:s=64x64:r=30:d=1',
      '-filter_complex', '[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0[v]', '-map', '[v]',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', bro]);

    const mau = async (file: string, t: number, x: number, y: number): Promise<string> => {
      const { stdout } = await run(FFMPEG,
        ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file, '-frames:v', '1',
         '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      return tenMau(stdout[0], stdout[1], stdout[2]);
    };
    const dung = async (addIns: object, ten: string): Promise<string> => {
      const ra = join(work, `${ten}.mp4`);
      const argv = buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: 4, mode: 'precise', settings, probe: null, addIns: addIns as never });
      await run(FFMPEG, argv);
      return ra;
    };

    // 1 · Đúng giây, đúng chỗ, và biến mất ngoài cửa sổ.
    const f1 = await dung({ videos: [{ path: bro, startSec: 1, endSec: 3, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30 }] }, 'cuaso');
    const truoc = await mau(f1, 0.5, 160, 120);
    const trong1 = await mau(f1, 1.5, 160, 120);
    const trong2 = await mau(f1, 2.5, 160, 120);
    const sau = await mau(f1, 3.5, 160, 120);
    const ngoaiTam = await mau(f1, 2.0, 20, 20);
    check(`ngoài cửa sổ KHÔNG có B-roll (t=0,5 → ${truoc}; t=3,5 → ${sau})`, truoc === 'đen' && sau === 'đen', `${truoc} · ${sau}`);
    check(`trong cửa sổ CÓ B-roll, và nó chạy theo giờ của chính nó (t=1,5 → ${trong1}; t=2,5 → ${trong2})`,
      trong1 === 'đỏ' && trong2 === 'lục', `${trong1} · ${trong2}`);
    check(`B-roll chỉ chiếm phần giữa khung, góc vẫn là nền (${ngoaiTam})`, ngoaiTam === 'đen', ngoaiTam);

    // 2 · Mép đọc: cùng cửa sổ, đọc từ giây 2 ⇒ phải thấy LAM rồi TRẮNG.
    const f2 = await dung({ videos: [{ path: bro, startSec: 1, endSec: 3, sourceInSec: 2, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30 }] }, 'mepdoc');
    const m1 = await mau(f2, 1.5, 160, 120);
    const m2 = await mau(f2, 2.5, 160, 120);
    check(`mép đọc 2 s ⇒ thấy giây 2 và 3 của file (${m1} · ${m2}), không phải giây 0 và 1`,
      m1 === 'lam' && m2 === 'trắng', `${m1} · ${m2}`);

    // B-roll tự có 2×/0,5× và không bị tốc độ clip nền thay thế.
    for (const [nenRate, brollRate, tai, mong] of [[1, 2, 0.75, 'lục'], [2, 2, 0.75, 'lục'], [1, 0.5, 1.5, 'đỏ']] as const) {
      const out = await dung({ tocDo: { rate: nenRate, giuCaoDo: true }, videos: [{
        path: bro, startSec: 0, endSec: 2, tocDo: { rate: brollRate, giuCaoDo: true },
        positionX: 50, positionY: 50, opacity: 1, heightPercent: 30,
      }] }, `toc-${nenRate}-${brollRate}`);
      const seen = await mau(out, tai, 160, 120);
      check(`B-roll ${brollRate}× / nền ${nenRate}×: pixel tại ${tai}s là ${mong}`, seen === mong, seen);
    }

    const mask = { hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.3, feather: 0 };
    const masked = await dung({ videos: [{ path: bro, startSec: 0, endSec: 2, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30, matNa: mask }] }, 'mask');
    check('mask B-roll giữ tâm đỏ và hé nền đen ở cạnh',
      await mau(masked, 0.5, 160, 120) === 'đỏ' && await mau(masked, 0.5, 181, 141) === 'đen');
    const cubePath = join(work, 'green.cube');
    writeFileSync(cubePath, 'LUT_3D_SIZE 2\n' + '0 1 0\n'.repeat(8));
    const graded = await dung({ videos: [{ path: bro, startSec: 0, endSec: 2, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30,
      lut: { id: 'test', cubePath, cuongDo: 1 } }] }, 'lut');
    check('LUT trực tiếp B-roll đổi pixel đỏ thành lục, nền không đổi',
      await mau(graded, 0.5, 160, 120) === 'lục' && await mau(graded, 0.5, 20, 20) === 'đen');

    // 16/09: mask phải nhân alpha gốc của ảnh, không thay nó bằng alpha mask.
    const logo = join(work, 'half-alpha.png');
    await run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=red@0.5:s=64x64:d=1,format=rgba', '-frames:v', '1', logo]);
    const maskedLogo = await dung({ images: [{ path: logo, startSec: 0, endSec: 4, positionX: 50, positionY: 50, heightPercent: 50, opacity: .5,
      matNa: { hinh: 'elip', x: .5, y: .5, rong: .5, cao: .5, feather: 0 } }] }, 'image-alpha');
    const { stdout: alphaPixel } = await run(FFMPEG, ['-v', 'error', '-ss', '0.5', '-i', maskedLogo, '-frames:v', '1', '-vf', 'format=rgb24,crop=1:1:160:120', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
    check('ảnh mask giữ alpha gốc × opacity (đỏ khoảng 64/255)', alphaPixel[0] > 45 && alphaPixel[0] < 80, String(alphaPixel[0]));
    check('góc ngoài ellipse ảnh vẫn là nền đen', await mau(maskedLogo, .5, 104, 64) === 'đen');

    // 3 · Clip 2×: file ra dài 2 s, và B-roll VẪN chạy 1× — giây 0,5 là ĐỎ, giây 1,5 là LỤC.
    //     Nếu B-roll bị cuốn theo tốc độ thì hai điểm ấy sẽ là LỤC và TRẮNG.
    const f3 = await dung({ tocDo: { rate: 2, giuCaoDo: true }, videos: [{ path: bro, startSec: 0, endSec: 2, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30 }] }, 'nhanh');
    const n1 = await mau(f3, 0.5, 160, 120);
    const n2 = await mau(f3, 1.5, 160, 120);
    check(`clip 2×: B-roll vẫn chạy 1× (t=0,5 → ${n1}; t=1,5 → ${n2}; bị cuốn theo sẽ là lục · trắng)`,
      n1 === 'đỏ' && n2 === 'lục', `${n1} · ${n2}`);

    // 4 · ĐỒNG HỒ MÀU (HM-KT-12): mỗi khung trong cửa sổ phải chiếu ĐÚNG giây của B-roll, không chỉ hai
    //     điểm lấy mẫu như 1–3. B-roll là nguồn tự khai giờ (`dongHoMau.ts`, 4:3 ⇒ hộp 96×72 giữa khung);
    //     bộ đọc lấy trung bình 1/4 giữa hộp ⇒ ngoài cửa sổ là nền đen, đọc về `null`. Phá cố ý:
    //     `SKY_DONG_HO_LECH=1` đẩy mép đọc +1 khung nguồn khi dựng argv ⇒ đỏ.
    const dongHo = join(work, 'dong-ho.mp4');
    taoNguonDongHo(dongHo, 8, { coTieng: false });
    const lech = lechPhaThu();
    const HOP = { x: 0.4625, y: 0.4625, w: 0.075, h: 0.075 };
    const caDongHo = [
      { ten: 'cửa sổ [1,3) mép đọc 2 s', nenRate: 1, brollRate: 1, tu: 1, den: 3, vao: 2, bien: 0.5 },
      { ten: 'B-roll 2× trên nền 1×', nenRate: 1, brollRate: 2, tu: 0, den: 2, vao: 1, bien: 0.5 },
      { ten: 'nền 2× — B-roll vẫn 1×', nenRate: 2, brollRate: 1, tu: 0, den: 2, vao: 0, bien: 2 },
    ] as const;
    for (const c of caDongHo) {
      const out = await dung({ ...(c.nenRate !== 1 ? { tocDo: { rate: c.nenRate, giuCaoDo: true } } : {}), videos: [{
        path: dongHo, startSec: c.tu, endSec: c.den, sourceInSec: c.vao + lech, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30,
        ...(c.brollRate !== 1 ? { tocDo: { rate: c.brollRate, giuCaoDo: true } } : {}),
      }] }, `dh-${c.nenRate}-${c.brollRate}`);
      const daiRa = 4 / c.nenRate;
      const k = soKhung(docGiayTungKhung(out, HOP),
        (t) => (t >= daiRa ? undefined : t >= c.tu && t < c.den ? c.vao + (t - c.tu) * c.brollRate : null), c.bien);
      check(`đồng hồ — ${c.ten}: ${k.soSo}/${k.soKhung} khung so được, ${k.soSai} khung sai giây B-roll`,
        k.soSo >= 0.6 * daiRa * DONG_HO_FPS && k.soSai === 0, k.chiTiet);
    }
  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 600));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

renderThat().then(() => {
  console.log('');
  if (failed > 0) { console.log(`✗ B-ROLL: ${failed} phép trượt (${passed} đạt).`); process.exit(1); }
  console.log(`✓ B-roll — ${passed} phép: luật giao nhau + mép cắt đầu · lưu-mở · con dấu · argv & thứ tự đầu vào · render thật (cửa sổ, mép đọc, bù tốc độ).`);
});
