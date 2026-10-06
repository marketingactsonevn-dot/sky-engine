/**
 * GATE `check:cut:tocdo` — TỐC ĐỘ CLIP (FC-0 port + FC-1, gói E, 10/09).
 *
 *   npx tsx scripts/cut/verify-toc-do.ts
 *
 *   A · 10 case của OpenCut Classic `retime/__tests__/resolve.test.ts` port sang harness SKY
 *       (hai case «clamp» đổi số theo dải 0,25…4 — ghi rõ trong phép). Hai case của `split.test.ts`
 *       thử một hàm đồng nhất mà app không gọi; luật thật («hai nửa giữ cùng rate») thử ở B qua
 *       `splitSegmentAt` của store.
 *   B · MỘT ánh xạ chung: `segmentDuration` ·
 *       `locateTimeline` · `publishTimelineTarget` cùng đọc `tocDo`; split ở 2× rơi đúng giây nguồn và
 *       hai nửa giữ 2×.
 *   C · Con dấu: ô 21 đổi khi rate đổi, khi giữ/không giữ cao độ; 1× = chuỗi rỗng (clip cũ không stale).
 *   D · Argv: 2× ⇒ precise, `-t` = span/rate, `setpts=PTS/2` ĐỨNG CUỐI nhánh hình, `atempo=2` NGAY SAU
 *       `asetpts`; 0,25× ⇒ hai mắt `atempo=0.5`; tắt giữ cao độ ⇒ `asetrate+aresample`; 1× ⇒ argv y hệt
 *       không có tocDo (đối chứng: không stale, không re-encode oan).
 *   E · Schema: v2 không có `tocDo` mở ra clip 1×; v3 ghi/đọc `tocDo` tròn; rate hỏng bị kẹp; file
 *       nâng cấp lưu với tên gợi ý mang «v3» (không đè im lặng bản cũ).
 *   F · FFMPEG THẬT (sidecar): fixture 4 s → 2× ra ĐÚNG ~2 s (hình + tiếng, ffprobe), 0,5× ra ~8 s,
 *       tắt giữ cao độ vẫn ~2 s; 1× giữ 4 s.
 *   G · ADD-IN GIAO CLIP ĐỔI TỐC ĐỘ (13/09): mọi phép giao đo clip bằng GIÂY RA (`exactTimelineDuration`)
 *       — exporter, cửa sổ xuất, hai bộ đếm badge, con dấu, cửa xem thử lớp hiệu chỉnh, câu «không vào
 *       file nào». Clip 0,5× nguồn 10 s giữ lớp [12, 18] + nhạc [0, 20]; clip 2× không nuốt lớp của clip
 *       kế; clip 1× cho ĐÚNG đoạn nguồn (không stale oan). Đo 13/09 trên sáu chỗ tính cũ
 *       (`endTime − startTime`, chỉ thêm hàm helper để gate chạy được): G + H trượt 16/20 phép; bốn phép
 *       còn xanh là bốn phép không phụ thuộc lỗi (giá trị helper · 1× đúng từng bit · dựng nhạc · đối chứng 1×).
 *   H · FFMPEG THẬT cho G: 0,5× phải sáng lên trong cửa sổ lớp và có nhạc ở nửa sau Y NHƯ đối chứng
 *       dương 1× nguồn 20 s (bản cũ: YAVG 126 = không lớp, nhạc −91 dB).
 *   I · CÒN LẠI của khuôn «độ dài clip = đoạn nguồn» ngoài họ add-in: fade hình (argv ·
 *       xem trước · ô 17), phụ đề (lane · xem trước · kéo ô · nút nhảy đầu đọc — cue là giờ NGUỒN),
 *       watermark dưới đầu đọc, trần `setCurrentTime`, header script, phép kẹp fade khi mở dự án.
 *   J · FFMPEG THẬT cho I: fade hình trên clip 0,5×/2× phải tối đúng giờ RA (bản cũ: 0,5× fade-ra
 *       2 s ĐEN cả nửa sau file, 2× không fade chút nào), xem trước ≡ file; và `ass=` hiện cue [8,9]
 *       ở giây RA [16,18] trên clip 0,5× — đối chứng rằng giờ NGUỒN là hợp đồng đúng của cue.
 *   Trim clip đổi tốc độ nằm ở `check:cut:magnet` (cần SegmentCard thật + chuột thật).
 *   K · (Boss chọn «dải tiếng mang tốc độ») — tách tiếng từ clip đổi tốc độ đẻ dải MANG
 *       `tocDo`: độ dài thước = đoạn nguồn / rate, «một công thức» `nhacMoc` đọc file × rate, đường xuất
 *       (clip lẻ + nhóm gộp) cắt đoạn nguồn rồi `atempo` NGAY SAU `asetpts`, con dấu nhạc, lưu-mở.
 *       Nhạc thường (không `tocDo`) cho argv/con dấu y từng byte như trước.
 *   L · FFMPEG THẬT cho K: nguồn có tiếng TO ở [10,15) và NHỎ ở [15,20). Clip 2× phải to 0–2,5 s rồi
 *       nhỏ 2,5–5 s, clip kề sau phải IM; clip 0,5× to 0–10 rồi nhỏ 10–20; lượt trộn bed của nhóm gộp
 *       cũng vậy. Đối chứng dương 1×. Bản cũ: 2× to suốt 5 s và nhỏ tràn sang clip kề, 0,5× luồng tiếng
 *       chỉ ~10 s trên 20 s hình.
 *   Xem trước (thẻ <audio> playbackRate · vị trí đỗ) và tỉa dải có tốc độ: `check:cut:keotieng` §7.
 *   M · ĐỒNG HỒ MÀU (HM-KT-12, 24/09): nguồn tự khai giờ trên từng khung + tone giây lẻ; clip [3,9) ở
 *       1×/2×/0,5× phải chiếu ĐÚNG giây nguồn từng khung và đặt mép tone đúng (k − 3)/rate. Phá cố ý:
 *       `SKY_DONG_HO_LECH=1 npx tsx scripts/cut/verify-toc-do.ts` ⇒ đỏ.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import * as dh from './dongHoMau';

const APP = resolve(import.meta.dirname, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

const failures: string[] = [];
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}
const gan = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

async function main(): Promise<void> {
  const td = await import('../../src/cut/core/tocDo');
  const sq = await import('../../src/cut/core/segmentQueries');
  const tm = await import('../../src/cut/store/timeMap');
  const fp = await import('../../src/cut/core/fingerprint');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const ps = await import('../../src/cut/services/projectSchema');
  const cov = await import('../../src/cut/core/addInCoverage');
  const mes = await import('../../src/cut/services/mediaExportService');
  const { lopXemThuTaiGiay } = await import('../../src/cut/components/xemThuMau');
  type OverlayItem = import('../../src/cut/types').OverlayItem;
  type MusicTrack = import('../../src/cut/types').MusicTrack;
  type VideoSegment = import('../../src/cut/types').VideoSegment;

  console.log('\nA — 10 case OpenCut Classic retime (SHA cf5e79e), port sang SKY');
  const twoX = { rate: 2, giuCaoDo: true };
  const halfX = { rate: 0.5, giuCaoDo: true };
  check('maps clip time to source time at 2x speed (5 → 10)', td.giayNguonTaiGiayClip(5, twoX.rate) === 10);
  check('maps clip time to source time at 0.5x speed (4 → 2)', td.giayNguonTaiGiayClip(4, halfX.rate) === 2);
  check('returns clip time unchanged when no retime (7 → 7)', td.giayNguonTaiGiayClip(7, td.rateCuaClip(null)) === 7);
  check('inverts source time back to clip time at 2x (10 → 5)', td.giayClipTaiGiayNguon(10, twoX.rate) === 5);
  check('returns effective rate (2 · 1)', td.rateCuaClip({ tocDo: twoX }) === 2 && td.rateCuaClip({}) === 1);
  check('derives timeline duration for a source span (10@2x → 5 · 10@0.5x → 20)', td.doDaiTimelineCuaDoanNguon(10, 2) === 5 && td.doDaiTimelineCuaDoanNguon(10, 0.5) === 20);
  check('clamps invalid rates to 1 (0 · −1 · NaN)', td.giayNguonTaiGiayClip(5, 0) === 5 && td.giayNguonTaiGiayClip(5, -1) === 5 && td.kepTocDo(Number.NaN) === 1);
  check('caps rates above the ceiling — SKY 4× (upstream 5×): 5@100 → 20, span 10@100 → 2.5', td.giayNguonTaiGiayClip(5, 100) === 20 && td.doDaiTimelineCuaDoanNguon(10, 100) === 2.5);
  check('floor — SKY 0.25× (upstream 0.01×): 0.01 → 0.25', td.kepTocDo(0.01) === 0.25);
  check('measures source span at a clip time (5@2x → 10); non-positive → 0', td.giayNguonTaiGiayClip(5, 2) === 10 && td.doDaiTimelineCuaDoanNguon(0, 2) === 0 && td.doDaiTimelineCuaDoanNguon(-1, 2) === 0);
  check('buildConstantRetime → tocDoHangSo: kẹp + giữ cao độ MẶC ĐỊNH true (khác upstream)', JSON.stringify(td.tocDoHangSo(9)) === JSON.stringify({ rate: 4, giuCaoDo: true }));
  check('nấc thanh chọn đúng brief: 0.5 · 1 · 1.5 · 2', JSON.stringify(td.TOC_DO_NAC) === '[0.5,1,1.5,2]');

  console.log('\nB — MỘT ánh xạ chung cho timeline/nguồn');
  const seg = (o: Partial<VideoSegment>): VideoSegment => ({ id: 'x', startTime: 10, endTime: 20, timelineStart: 100, tag: 'x', isRetained: true, ...o });
  const s2 = seg({ tocDo: twoX });
  const s1 = seg({});
  check('segmentDuration: 10 s nguồn ở 2× = 5 s timeline; 1× = 10', sq.segmentDuration(s2) === 5 && sq.segmentDuration(s1) === 10);
  check('timelineEnd theo rate (100 + 5)', sq.timelineEnd(s2) === 105);
  const hit = tm.locateTimeline([s2], 102, null);
  check('locateTimeline.sourceTime = 14 ở 2×', hit !== null && gan(hit.sourceTime, 14));
  check('publishTimelineTarget: nguồn 14 → timeline 102', gan(tm.publishTimelineTarget([s2], 14, '', null) ?? -1, 102));
  check('previewSeekTarget: timeline 104.5 → nguồn 19 (cuối clip)', gan(tm.previewSeekTarget([s2], 104.5, '', null) ?? -1, 19));
  check('ngoài clip: previewSeekTarget trả timeline như cũ (khe trống)', tm.previewSeekTarget([s2], 200, '', null) === 200);
  // split qua store thật
  const { useStore } = await import('../../src/cut/store/useStore');
  useStore.setState({ segments: [s2], selectedSegmentIds: [], selectedSegmentId: null } as never);
  useStore.getState().splitSegmentAt('x', 102);
  const sau = useStore.getState().segments;
  check('split ở timeline 102 (2×) ⇒ hai clip, cắt tại giây 14 NGUỒN, cả hai giữ 2×', sau.length === 2 && gan(sau[0].endTime, 14) && gan(sau[1].startTime, 14) && sau[1].timelineStart === 102 && sau[0].tocDo?.rate === 2 && sau[1].tocDo?.rate === 2, JSON.stringify(sau.map((s) => [s.startTime, s.endTime, s.timelineStart, s.tocDo?.rate])));
  check('hai nửa dài 2 s + 3 s timeline (= 4 + 6 s nguồn)', gan(sq.segmentDuration(sau[0]), 2) && gan(sq.segmentDuration(sau[1]), 3));
  // setSegmentTocDo có history
  useStore.setState({ segments: [s1] } as never);
  useStore.getState().setSegmentTocDo('x', { rate: 3, giuCaoDo: false });
  check('setSegmentTocDo ghi vào clip + kẹp + là một bước undo', useStore.getState().segments[0].tocDo?.rate === 3 && useStore.getState().segments[0].tocDo?.giuCaoDo === false && useStore.getState().historyLabel !== undefined);
  useStore.getState().setSegmentTocDo('x', { rate: 1, giuCaoDo: true });
  check('về 1× ⇒ trường `tocDo` XOÁ khỏi clip (file lưu không mang rác, con dấu về rỗng)', useStore.getState().segments[0].tocDo === undefined);
  useStore.getState().setSegmentTocDo('x', { rate: 99, giuCaoDo: true });
  check('rate 99 bị kẹp về 4', useStore.getState().segments[0].tocDo?.rate === 4);
  useStore.setState({ segments: [] } as never);

  console.log('\nC — con dấu clip: ô 21');
  const dau = (s: VideoSegment) => fp.segmentFingerprint(s, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS);
  check('1× (vắng tocDo) và {rate:1} cùng một con dấu — clip cũ không stale', dau(s1) === dau(seg({ tocDo: { rate: 1, giuCaoDo: true } })));
  check('2× ⇒ con dấu KHÁC 1×', dau(s2) !== dau(s1));
  check('2× giữ cao độ ≠ 2× không giữ (hai file khác byte)', dau(s2) !== dau(seg({ tocDo: { rate: 2, giuCaoDo: false } })));
  check('1.5× ≠ 2×', dau(seg({ tocDo: { rate: 1.5, giuCaoDo: true } })) !== dau(s2));
  /* Số ô KHÔNG chép ở đây (chủ duy nhất: `SO_O` của `verify-con-dau.ts`) — tốc độ dùng ô 21 có sẵn, nên
     clip 2× và clip 1× phải cùng số ô. */
  check('tốc độ KHÔNG mở ô mới (2× cùng số ô với 1×)', dau(s2).split('|').length === dau(s1).split('|').length,
    `${dau(s2).split('|').length} ô ở 2× · ${dau(s1).split('|').length} ô ở 1×`);
  check('ô 21 (tốc độ) đứng ngay trước ô mặt nạ, rồi tới ô thiết lập toàn lô (cuối)',
    dau(s2).split('|')[19] === '2.000p' && dau(s2).split('|')[20] === '', dau(s2).split('|').slice(19).join(' · '));

  console.log('\nD — argv ffmpeg');
  const goc = { inputPath: '/in.mp4', outputPath: '/out.mp4', start: 10, end: 20, mode: 'copy' as const, settings: { encoder: DEFAULT_RENDER_SETTINGS.encoder, quality: DEFAULT_RENDER_SETTINGS.quality, overwrite: true }, probe: null };
  const a1 = buildCutArgs({ ...goc, addIns: null });
  const a1b = buildCutArgs({ ...goc, addIns: { tocDo: { rate: 1, giuCaoDo: true } } });
  check('1× có tocDo ⇒ argv Y HỆT không tocDo (không re-encode oan)', JSON.stringify(a1) === JSON.stringify(a1b), a1b.join(' '));
  const a2 = buildCutArgs({ ...goc, addIns: { tocDo: twoX } });
  const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1] ?? '';
  check('2× ⇒ precise (có -filter_complex, không -c copy)', a2.includes('-filter_complex') && !(a2.includes('-c') && a2[a2.indexOf('-c') + 1] === 'copy'));
  check('2× ⇒ -t = 5 (span 10 / 2)', a2[a2.indexOf('-t') + 1] === '5.000' || a2[a2.indexOf('-t') + 1] === '5', a2[a2.indexOf('-t') + 1]);
  const nhanhHinh = (a: string[]) => fc(a).split(';[0:a]')[0];
  check('nhánh hình: setpts=PTS/2 đứng CUỐI (sau mọi mắt theo giờ nguồn)', /setpts=PTS\/2\[v[a-z]*\]$/.test(nhanhHinh(a2)), nhanhHinh(a2));
  check('nhánh tiếng: atempo=2 NGAY SAU asetpts', /asetpts=PTS-STARTPTS,atempo=2/.test(fc(a2)), fc(a2));
  const a025 = buildCutArgs({ ...goc, addIns: { tocDo: { rate: 0.25, giuCaoDo: true } } });
  check('0.25× ⇒ hai mắt atempo=0.5 (atempo chỉ nhận 0.5…100), -t = 40', (fc(a025).match(/atempo=0\.5/g) ?? []).length === 2 && /^40(\.000)?$/.test(a025[a025.indexOf('-t') + 1]), fc(a025));
  const a2r = buildCutArgs({ ...goc, addIns: { tocDo: { rate: 2, giuCaoDo: false } } });
  check('tắt giữ cao độ ⇒ asetrate=96000,aresample=48000 thay atempo', /asetrate=96000,aresample=48000/.test(fc(a2r)) && !/atempo/.test(fc(a2r)), fc(a2r));
  const a2fade = buildCutArgs({ ...goc, addIns: { tocDo: twoX, moHinh: { raSec: 1 }, fadeOutSec: 1 } });
  /* Phép này từng ghim `st=8,d=2` («giờ NGUỒN vì setpts đứng cuối») — nhưng `fade=` được
     nối SAU `setpts=PTS/rate`, nên nó đọc giờ RA. Đo file thật (khối J): 2× fade-ra 2 s không tối
     chút nào, 0,5× đen cả nửa sau. Phép cũ chỉ so chuỗi với chính giả định sai. */
  check('fade hình 1 s ở 2× ghi theo GIỜ RA (st=4,d=1) vì `fade=` đứng SAU `setpts`; fade tiếng cũng giờ RA (st=4,d=1)', /setpts=PTS\/2\[vspeed\];\[vspeed\]fade=t=out:st=4:d=1/.test(fc(a2fade)) && /afade=t=out:st=4:d=1/.test(fc(a2fade)), fc(a2fade));

  console.log('\nE — schema v4 (FC-4) và đường nâng cấp v2/v3');
  const v2 = JSON.stringify({ format: 'fastcut-project', version: 2, savedAt: '', appVersion: '', sources: [], csvFileName: '', segments: [{ id: 'a', startTime: 0, endTime: 10, timelineStart: 0, tag: 'a', isRetained: true }], overlays: [], musicTracks: [], cutSettings: DEFAULT_RENDER_SETTINGS });
  const d2 = ps.parseProjectDocument(v2);
  check('file v2 (không tocDo) mở được, clip 1×, doc lên v4', d2.version === 4 && d2.segments[0].tocDo === undefined && d2.nangCapTu === 2, JSON.stringify([d2.version, d2.nangCapTu]));
  const v3 = JSON.stringify({ ...JSON.parse(v2), version: 3, segments: [{ id: 'a', startTime: 0, endTime: 10, timelineStart: 0, tag: 'a', isRetained: true, tocDo: { rate: 2, giuCaoDo: false } }, { id: 'b', startTime: 0, endTime: 10, timelineStart: 5, tag: 'b', isRetained: true, tocDo: { rate: 'x', giuCaoDo: true } }] });
  const d3 = ps.parseProjectDocument(v3);
  check('v3: tocDo đọc tròn {2, false}; rate hỏng ⇒ bỏ trường (1×); doc nâng lên v4', d3.segments[0].tocDo?.rate === 2 && d3.segments[0].tocDo?.giuCaoDo === false && d3.segments[1].tocDo === undefined && d3.version === 4 && d3.nangCapTu === 3, JSON.stringify([d3.version, d3.nangCapTu]));
  check('v5 giả ⇒ từ chối bằng lời «bản mới hơn»', (() => { try { ps.parseProjectDocument(JSON.stringify({ ...JSON.parse(v2), version: 5 })); return false; } catch (e) { return /newer|mới hơn/.test(String(e)); } })());
  const { goiTenFileDuAn, PROJECT_DOT_EXT } = ps;
  const tenThuong = goiTenFileDuAn('log.csv');
  const tenNangCap = goiTenFileDuAn('log.csv', 2);
  check('tên gợi ý khi LƯU một dự án vừa nâng cấp mang «v4» — không đè im lặng file v2', tenNangCap !== tenThuong && tenNangCap.includes('v4') && tenNangCap.endsWith(PROJECT_DOT_EXT), tenNangCap);

  console.log('\nG — add-in giao clip đổi tốc độ: độ dài clip là GIÂY RA ở MỌI phép giao (13/09)');
  /* Ba vai: A05 = 0,5× nguồn [0,10] ⇒ thước [0,20]; A2 = 2× nguồn [0,10] ⇒ thước [0,5], theo sau là
     B (1×, BỎ TICK) ở [5,15]. Lớp hiệu chỉnh L ở [12,18] gắn A05; lớp L2 ở [5.5,9.5] gắn B; nhạc M
     ở [0,20] gắn A05. Mọi con số dưới đây bản cũ đều trả sai — xem khối chú thích ở
     `exactTimelineDuration`. */
  const clipG = (id: string, o: Partial<VideoSegment>): VideoSegment => ({ id, startTime: 0, endTime: 10, timelineStart: 0, tag: id, isRetained: true, overlayIds: [], musicIds: [], ...o });
  const lopG = (id: string, startTime: number, duration: number): OverlayItem => ({ id, type: 'adjust', startTime, duration, positionX: 50, positionY: 50, opacity: 1, mau: { phoiSang: 60 } } as OverlayItem);
  const bedG = (id: string, startTime: number, duration: number, sourcePath: string): MusicTrack => ({ id, title: id, audioUrl: '', sourcePath, startTime, duration, volume: 1, isMuted: false } as MusicTrack);
  const thuVien = (segs: VideoSegment[], overlays: OverlayItem[], musicTracks: MusicTrack[]) => {
    const gan = cov.attachedAddInIds(segs);
    return { overlays, musicTracks, attachedOverlayIds: gan.overlays, attachedMusicIds: gan.music };
  };
  const A05 = clipG('A05', { tocDo: halfX, overlayIds: ['L'], musicIds: ['M'] });
  const A2 = clipG('A2', { tocDo: twoX });
  const B = clipG('B', { startTime: 10, endTime: 20, timelineStart: 5, overlayIds: ['L2'], isRetained: false });
  const L = lopG('L', 12, 6);
  const L2 = lopG('L2', 5.5, 4);
  const M = bedG('M', 0, 20, '/tmp/sky-tocdo-nhac.m4a');
  const cua = (w: { startSec: number; endSec: number } | undefined) => (w ? [w.startSec, w.endSec] : null);

  check('exactTimelineDuration: 0,5× nguồn 10 s = 20 · 2× = 5 · đoạn ≤ 0 = 0',
    sq.exactTimelineDuration(A05) === 20 && sq.exactTimelineDuration(A2) === 5 && sq.exactTimelineDuration(clipG('z', { endTime: 0, tocDo: twoX })) === 0);
  const le = [[0.1, 0.3], [3.7, 3.73], [12.345678, 19.0000001], [0, 0.1 + 0.2]];
  check('1× (vắng tocDo lẫn {rate:1}) = ĐÚNG đoạn nguồn từng bit, kể cả clip < sàn vẽ 0,2 s ⇒ con dấu clip 1× không đổi',
    le.every(([a, b]) => sq.exactTimelineDuration(clipG('x', { startTime: a, endTime: b })) === b - a && sq.exactTimelineDuration(clipG('x', { startTime: a, endTime: b, tocDo: { rate: 1, giuCaoDo: true } })) === b - a));
  check('exportWindowsOf: 0,5× ⇒ [[0,20]] · 2× ⇒ [[0,5]] (bản cũ [[0,10]] cả hai)',
    JSON.stringify(cov.exportWindowsOf([A05])) === '[[0,20]]' && JSON.stringify(cov.exportWindowsOf([A2, B])) === '[[0,5]]',
    JSON.stringify([cov.exportWindowsOf([A05]), cov.exportWindowsOf([A2, B])]));

  const r05 = mes.resolveClipAddIns(A05, thuVien([A05], [L], [M]));
  check('0,5×: lớp hiệu chỉnh [12,18] VÀO file với cửa sổ giây RA [12,18] (bản cũ: bị bỏ)',
    JSON.stringify(cua(r05.addIns?.dieuChinh?.[0])) === '[12,18]', JSON.stringify(r05.addIns?.dieuChinh ?? null));
  check('0,5×: nhạc [0,20] phủ CẢ 20 s ra (bản cũ: [0,10] ⇒ câm nửa sau)',
    JSON.stringify(cua(r05.addIns?.music?.[0])) === '[0,20]', JSON.stringify(r05.addIns?.music ?? null));
  const r2 = mes.resolveClipAddIns(A2, thuVien([A2, B], [L2], []));
  check('2×: lớp của clip KẾ [5.5,9.5] KHÔNG lọt vào clip 5 s này', !r2.addIns?.dieuChinh, JSON.stringify(r2.addIns?.dieuChinh));
  const argvA2 = buildCutArgs({ ...goc, start: 0, end: 10, mode: 'precise', addIns: r2.addIns });
  check('2×: argv không còn `enable=between(t,11,19)` — mắt lọc không bao giờ bật mà vẫn đổi file',
    !/between\(t,11,19\)/.test(fc(argvA2)), fc(argvA2));
  const argv05 = buildCutArgs({ ...goc, start: 0, end: 10, mode: 'precise', addIns: r05.addIns });
  check('0,5×: cửa sổ lớp xuống engine theo GIỜ NGUỒN = [12,18] × 0,5 = [6,9] (cuaSoGioNguon)',
    /between\(t,6,9\)/.test(fc(argv05)), (fc(argv05).match(/enable='[^']*'/g) ?? []).join(' '));

  check('badge ENC: countOverlaysCoveringSegment 0,5× = 1 · 2× = 0 (khớp exporter)',
    cov.countOverlaysCoveringSegment(A05, [A05], [L]) === 1 && cov.countOverlaysCoveringSegment(A2, [A2, B], [L2]) === 0);
  check('badge ENC: countMusicCoveringSegment — bed [12,20] trên 0,5× = 1 (bản cũ 0)',
    cov.countMusicCoveringSegment(A05, [A05], [bedG('M', 12, 8, '/tmp/x.m4a')]) === 1);
  const dauOv = (s: VideoSegment, segs: VideoSegment[], ovs: OverlayItem[]) => cov.addInsDigestOf(s, cov.attachedAddInIds(segs), ovs, []).overlays;
  check('con dấu 0,5× mang lớp [12,18] ⇒ sửa lớp làm clip stale (bản cũ: rỗng ⇒ «không có gì đổi»)',
    dauOv(A05, [A05], [L]).includes('"12.000","18.000"'), dauOv(A05, [A05], [L]));
  check('con dấu 2× KHÔNG mang lớp của clip kế (bản cũ: có ⇒ stale oan)', dauOv(A2, [A2, B], [L2]) === '', dauOv(A2, [A2, B], [L2]));
  check('xem thử: t=15 trên clip 0,5× có lớp · t=7 trên clip B bỏ tick sau clip 2× KHÔNG nhuộm',
    lopXemThuTaiGiay([L], [], [A05], 15).length === 1 && lopXemThuTaiGiay([L2], [], [A2, B], 7).length === 0,
    JSON.stringify([lopXemThuTaiGiay([L], [], [A05], 15).length, lopXemThuTaiGiay([L2], [], [A2, B], 7).length]));
  const khongVao = (segs: VideoSegment[], ovs: OverlayItem[]) =>
    mes.buildExportPlan({ segments: segs, settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/sky-tocdo', mode: 'copy' }, sourceName: 'a.mp4', addIns: { overlays: ovs, musicTracks: [] }, sourceDurationSec: 100 })
      .addInNotes.filter((n: string) => /overlap|không giao/i.test(n));
  check('kế hoạch: lớp [12,18] trên 0,5× KHÔNG bị kêu «không giao clip nào» (bản cũ: kêu oan)', khongVao([A05], [L]).length === 0, JSON.stringify(khongVao([A05], [L])));
  check('chiều ngược lại: lớp [5.5,9.5] chỉ nằm trên clip BỎ TICK ⇒ câu ấy PHẢI có (bản cũ: im, vì clip 2× «dài» 10 s)', khongVao([A2, B], [L2]).length === 1, JSON.stringify(khongVao([A2, B], [L2])));

  console.log('\nI — N69: fade hình · phụ đề · watermark · trần đầu đọc · script · mở dự án trên clip đổi tốc độ (13/09)');
  {
    const typesMod = await import('../../src/cut/types');
    const pd = await import('../../src/cut/core/phuDeLane');
    const wm = await import('../../src/cut/core/watermark');
    const { buildScript } = await import('../../src/cut/engine/script');
    const { readFileSync } = await import('node:fs');
    const clipI = (o: Partial<VideoSegment>): VideoSegment => ({ id: 'i', startTime: 0, endTime: 10, timelineStart: 0, tag: 'i', isRetained: true, overlayIds: [], musicIds: [], ...o });

    // — fade hình: argv theo giờ RA
    const argvFade = (end: number, tocDo: { rate: number; giuCaoDo: boolean } | null, moHinh: { vaoSec?: number; raSec?: number }) =>
      fc(buildCutArgs({ ...goc, start: 0, end, mode: 'precise', addIns: { ...(tocDo ? { tocDo } : {}), moHinh } }));
    check('đối chứng 1× nguồn 20 s, fade-ra 2 s ⇒ `fade=t=out:st=18:d=2` (y như trước)', /fade=t=out:st=18:d=2\[vfade\]/.test(argvFade(20, null, { raSec: 2 })), argvFade(20, null, { raSec: 2 }));
    check('0,5× nguồn 10 s (ra 20 s), fade-ra 2 s ⇒ `st=18:d=2` giờ RA (bản cũ st=9:d=1 ⇒ đen từ giây 10)', /fade=t=out:st=18:d=2\[vfade\]/.test(argvFade(10, halfX, { raSec: 2 })), argvFade(10, halfX, { raSec: 2 }));
    check('2× nguồn 10 s (ra 5 s), fade-ra 2 s ⇒ `st=3:d=2` (bản cũ st=6:d=4 ⇒ không bao giờ tối)', /fade=t=out:st=3:d=2\[vfade\]/.test(argvFade(10, twoX, { raSec: 2 })), argvFade(10, twoX, { raSec: 2 }));
    check('2× fade-vào 1 s ⇒ `fade=t=in:st=0:d=1` (bản cũ d=2)', /fade=t=in:st=0:d=1\[vfade\]/.test(argvFade(10, twoX, { vaoSec: 1 })), argvFade(10, twoX, { vaoSec: 1 }));

    // — xem trước fade: cùng số với file ra (giờ thước = giờ RA)
    const toi = (s: VideoSegment, t: number) => typesMod.doToiFadeHinh(s, t);
    check('xem trước 1× nguồn 20 s fade-ra 2 s: 0 · 0,25 · 0,75 tại 17 · 18,5 · 19,5 (đối chứng)',
      gan(toi(clipI({ endTime: 20, hinhRa: 2 }), 17), 0) && gan(toi(clipI({ endTime: 20, hinhRa: 2 }), 18.5), 0.25) && gan(toi(clipI({ endTime: 20, hinhRa: 2 }), 19.5), 0.75));
    const f05 = clipI({ tocDo: halfX, hinhRa: 2 });
    check('xem trước 0,5× fade-ra 2 s: 0 tại 9 và 15, 0,75 tại 19,5 (bản cũ 0,5 · 1 · 1 — đen nửa sau)',
      gan(toi(f05, 9), 0) && gan(toi(f05, 15), 0) && gan(toi(f05, 19.5), 0.75), [9, 15, 19.5].map((t) => toi(f05, t)).join(' · '));
    const f2 = clipI({ tocDo: twoX, hinhRa: 2 });
    check('xem trước 2× fade-ra 2 s: 0,5 tại 4 · 0,95 tại 4,9 (bản cũ 0 · 0 — không fade)',
      gan(toi(f2, 4), 0.5, 1e-9) && gan(toi(f2, 4.9), 0.95, 1e-9), [4, 4.9].map((t) => toi(f2, t)).join(' · '));

    // — ô 17: clip đổi tốc độ có fade hình phải stale MỘT lần (file cũ của nó sai), clip 1× giữ nguyên
    const o17 = (s: VideoSegment) => fp.segmentFingerprint(s, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS).split('|');
    const vi = o17(clipI({ hinhVao: 1, hinhRa: 2 })).indexOf('1.00/2.00');
    check('ô 17 của clip 1× vẫn đúng chuỗi cũ `1.00/2.00` (không stale oan)', vi >= 0, o17(clipI({ hinhVao: 1, hinhRa: 2 })).join('|'));
    const o17Toc = o17(clipI({ hinhVao: 1, hinhRa: 2, tocDo: twoX }))[vi];
    check('ô 17 của clip 2× có fade hình ĐỔI (mang dấu giờ RA) ⇒ file render bằng argv sai trước 13/09 bị đánh stale',
      vi >= 0 && o17Toc !== '1.00/2.00' && o17Toc.startsWith('1.00/2.00'), String(o17Toc));
    check('ô 17 của clip 2× KHÔNG fade vẫn rỗng (tốc độ đã có ô 21 của nó)', o17(clipI({ tocDo: twoX }))[vi] === '', String(o17(clipI({ tocDo: twoX }))[vi]));

    // — phụ đề: cue là giờ NGUỒN (whisper nghe đoạn nguồn, `ass=` đứng trước setpts) ⇒ thước = đầu clip + cue / rate
    const bangI = (cues: Array<[number, number]>) => ({ cues: cues.map(([batDau, ketThuc]) => ({ batDau, ketThuc, chu: 'x' })) }) as VideoSegment['subtitles'];
    const o1 = pd.oPhuDeTrongTam([clipI({ timelineStart: 100, subtitles: bangI([[8, 9]]) })], 0, 1e6);
    check('lane 1×: cue [8,9] ở thước [108,109] (đối chứng)', o1.length === 1 && gan(o1[0].batDau, 108) && gan(o1[0].ketThuc, 109), JSON.stringify(o1.map((o) => [o.batDau, o.ketThuc])));
    const o05 = pd.oPhuDeTrongTam([clipI({ timelineStart: 100, tocDo: halfX, subtitles: bangI([[8, 9], [9.5, 12]]) })], 0, 1e6);
    check('lane 0,5×: cue [8,9] ở thước [116,118]; cue vắt đuôi [9.5,12] cắt tại đuôi clip 120 (bản cũ [108,109] · [109.5,110])',
      o05.length === 2 && gan(o05[0].batDau, 116) && gan(o05[0].ketThuc, 118) && gan(o05[1].batDau, 119) && gan(o05[1].ketThuc, 120), JSON.stringify(o05.map((o) => [o.batDau, o.ketThuc])));
    const o2 = pd.oPhuDeTrongTam([clipI({ timelineStart: 100, tocDo: twoX, subtitles: bangI([[8, 9]]) })], 0, 1e6);
    check('lane 2×: cue [8,9] ở thước [104,104.5]', o2.length === 1 && gan(o2[0].batDau, 104) && gan(o2[0].ketThuc, 104.5), JSON.stringify(o2.map((o) => [o.batDau, o.ketThuc])));
    const k05 = pd.khoiPhuDeXuatDuoc([clipI({ timelineStart: 100, tocDo: halfX, subtitles: bangI([[8, 9]]) })]);
    const t05 = pd.khoiTaiGiay(k05, 117);
    check('xem trước 0,5×: thước 117 ⇒ giây NGUỒN 8,5 trong clip (bản cũ null); thước 120 ⇒ ngoài clip',
      t05 !== null && gan(t05.giayTrongClip, 8.5) && pd.khoiTaiGiay(k05, 120) === null, JSON.stringify(t05));
    const k1 = pd.khoiPhuDeXuatDuoc([clipI({ timelineStart: 100, subtitles: bangI([[8, 9]]) })]);
    check('xem trước 1×: thước 102,5 ⇒ 2,5 (đối chứng, cùng phép của check:cut:phude:nung)', gan(pd.khoiTaiGiay(k1, 102.5)?.giayTrongClip ?? -1, 2.5));
    const doiTruc = typeof (pd as Record<string, unknown>).thuocTuCue === 'function' && typeof (pd as Record<string, unknown>).cueTuThuoc === 'function';
    check('phuDeLane có MỘT cặp đổi trục cue ↔ thước (`thuocTuCue` · `cueTuThuoc`) cho lane, kéo ô và bảng phụ đề', doiTruc);
    if (doiTruc) {
      const { thuocTuCue, cueTuThuoc } = pd as unknown as { thuocTuCue: (d: number, r: number, g: number) => number; cueTuThuoc: (d: number, r: number, g: number) => number };
      check('thuocTuCue/cueTuThuoc: 0,5× đầu clip 100 · cue 8 ⇔ thước 116; 1× đúng từng bit',
        thuocTuCue(100, 0.5, 8) === 116 && cueTuThuoc(100, 0.5, 116) === 8 && thuocTuCue(100, 1, 0.1 + 0.2) === 100 + (0.1 + 0.2) && cueTuThuoc(100, 1, 100.3) === 100.3 - 100);
    }
    const nguonTimeline = readFileSync(new URL('../../src/cut/components/Timeline/Timeline.tsx', import.meta.url), 'utf8');
    const nguonInspector = readFileSync(new URL('../../src/cut/components/PhuDeInspector.tsx', import.meta.url), 'utf8');
    check('kéo ô phụ đề (Timeline.tsx) đổi trục qua `thuocTuCue`/`cueTuThuoc`, không còn cộng thẳng `o.dauClip + cue.batDau`',
      /cueTuThuoc\(/.test(nguonTimeline) && /thuocTuCue\(/.test(nguonTimeline) && !/o\.dauClip \+ cue\.batDau|o\.dauClip \+ goc|hut\.start - o\.dauClip|hut\.value - o\.dauClip/.test(nguonTimeline));
    check('nút mốc của bảng phụ đề (PhuDeInspector.tsx) nhảy đầu đọc qua `thuocTuCue`, không cộng thẳng `c.batDau + segment.timelineStart`',
      /thuocTuCue\(/.test(nguonInspector) && !/c\.batDau \+ segment\.timelineStart/.test(nguonInspector));

    // — watermark: nguồn + giây nguồn dưới đầu đọc
    const nguonWm = [{ id: '', ref: { path: '/a.mp4', name: 'a.mp4', sizeBytes: 1 }, probe: null, url: null }] as never;
    check('watermark 1×: nguồn [100,110] ở thước [0,10], đầu đọc 5 ⇒ giây 105 (đối chứng)', gan(wm.nguonDuoiPlayhead(nguonWm, [clipI({ startTime: 100, endTime: 110 })], 5)?.giaySo ?? -1, 105));
    check('watermark 0,5×: đầu đọc 15 ⇒ giây 107,5 (bản cũ null)', gan(wm.nguonDuoiPlayhead(nguonWm, [clipI({ startTime: 100, endTime: 110, tocDo: halfX })], 15)?.giaySo ?? -1, 107.5), JSON.stringify(wm.nguonDuoiPlayhead(nguonWm, [clipI({ startTime: 100, endTime: 110, tocDo: halfX })], 15)));
    check('watermark 2×: đầu đọc 4 ⇒ giây 108 (bản cũ 104); đầu đọc 6 ⇒ ngoài clip', gan(wm.nguonDuoiPlayhead(nguonWm, [clipI({ startTime: 100, endTime: 110, tocDo: twoX })], 4)?.giaySo ?? -1, 108) && wm.nguonDuoiPlayhead(nguonWm, [clipI({ startTime: 100, endTime: 110, tocDo: twoX })], 6) === null, JSON.stringify(wm.nguonDuoiPlayhead(nguonWm, [clipI({ startTime: 100, endTime: 110, tocDo: twoX })], 4)));

    // — trần đầu đọc
    const { useStore: storeI } = await import('../../src/cut/store/useStore');
    const tran = (segs: VideoSegment[], muon: number) => {
      storeI.setState({ videoDuration: 10, segments: segs, overlays: [], musicTracks: [] } as never);
      storeI.getState().setCurrentTime(muon);
      return storeI.getState().currentTime;
    };
    check('trần đầu đọc: video 10 s, clip 1× kéo ra [15,25] ⇒ tới được 18 (đối chứng)', tran([clipI({ timelineStart: 15 })], 18) === 18);
    check('trần đầu đọc: video 10 s, clip 0,5× dài 20 s ⇒ tới được 18 (bản cũ kẹt 10)', tran([clipI({ tocDo: halfX })], 18) === 18, String(tran([clipI({ tocDo: halfX })], 18)));
    storeI.setState({ segments: [], videoDuration: 0 } as never);

    // — header script: tổng phút = Σ giây RA
    const taskI = (id: string, rate: number | null) => ({ segmentId: id, start: 0, end: 60, mode: 'precise', outputName: `${id}.mp4`, addIns: rate ? { tocDo: { rate, giuCaoDo: true } } : null }) as never;
    const header = (tasks: never[]) => /([0-9.]+) minutes total/.exec(buildScript({ sourcePath: '/in.mp4', outputDir: '/out', tasks, settings: DEFAULT_RENDER_SETTINGS, probe: null, flavour: 'sh' }))?.[1];
    check('script: một clip 1× 60 s ⇒ «1.0 minutes total» (đối chứng)', header([taskI('a', null)]) === '1.0', String(header([taskI('a', null)])));
    check('script: 1× 60 s + 2× nguồn 60 s ⇒ «1.5 minutes total» (bản cũ 2.0 — `native.ts` đã chia rate)', header([taskI('a', null), taskI('b', 2)]) === '1.5', String(header([taskI('a', null), taskI('b', 2)])));

    // — mở dự án: fade kẹp theo độ dài RA (cùng trần bảng thuộc tính `segmentDuration`)
    const docI = JSON.stringify({ format: 'fastcut-project', version: 4, savedAt: '', appVersion: '', sources: [], csvFileName: '', overlays: [], musicTracks: [], cutSettings: DEFAULT_RENDER_SETTINGS,
      segments: [{ id: 'a', startTime: 0, endTime: 10, timelineStart: 0, tag: 'a', isRetained: true, tocDo: { rate: 0.5, giuCaoDo: true }, hinhRa: 15, tiengRa: 15 },
        { id: 'b', startTime: 0, endTime: 10, timelineStart: 20, tag: 'b', isRetained: true, hinhRa: 15, tiengRa: 15 }] });
    const moI = ps.parseProjectDocument(docI);
    check('mở dự án 1× nguồn 10 s: fade 15 s kẹp về 10 (đối chứng)', moI.segments[1].hinhRa === 10 && moI.segments[1].tiengRa === 10, JSON.stringify([moI.segments[1].hinhRa, moI.segments[1].tiengRa]));
    check('mở dự án 0,5× (ra 20 s): fade hình/tiếng 15 s GIỮ 15 như bảng thuộc tính cho phép (bản cũ cắt về 10)', moI.segments[0].hinhRa === 15 && moI.segments[0].tiengRa === 15, JSON.stringify([moI.segments[0].hinhRa, moI.segments[0].tiengRa]));
  }

  console.log('\nK — N70: dải tiếng tách từ clip đổi tốc độ MANG tốc độ (store · nhacMoc · xuất · nhóm gộp · con dấu · lưu-mở)');
  {
    const nm = await import('../../src/cut/core/nhacMoc');
    const bn = await import('../../src/cut/core/bedNhom');
    const { buildBedMixArgs } = await import('../../src/cut/engine/ffmpegArgs');
    const { useStore: storeK } = await import('../../src/cut/store/useStore');
    type MusicTrackK = import('../../src/cut/types').MusicTrack;
    const probeK = { durationSec: 60, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [], audio: { codec: 'aac', channels: 2, sampleRate: 48000 } };
    const clipK = (id: string, o: Partial<VideoSegment>): VideoSegment => ({ id, tag: id, startTime: 10, endTime: 20, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [], sourceId: 'S', ...o });
    /** Dựng store thật, tách tiếng clip A, trả về dải vừa đẻ + clip sau tách. */
    const tachK = (segs: VideoSegment[]) => {
      storeK.setState({
        sources: [{ id: 'S', ref: { path: '/tmp/sky-n70.mp4', name: 'sky-n70.mp4', sizeBytes: 1 }, probe: probeK, url: 'asset://sky-n70.mp4' }] as never,
        segments: segs as never, musicTracks: [], undoStack: [], redoStack: [], videoUrl: 'asset://sky-n70.mp4',
      } as never);
      const ok = storeK.getState().tachAmThanh('A');
      const st = storeK.getState();
      return { ok, bed: st.musicTracks[0] as MusicTrackK | undefined, segs: st.segments as VideoSegment[], tracks: st.musicTracks as MusicTrackK[] };
    };
    const r1 = tachK([clipK('A', {})]);
    check('ĐỐI CHỨNG 1×: tách tiếng clip nguồn [10,20] ⇒ dải dài 10, điểm vào 10, KHÔNG có `tocDo`', r1.ok && r1.bed?.duration === 10 && r1.bed?.sourceOffsetSec === 10 && r1.bed?.tocDo === undefined, JSON.stringify(r1.bed));
    const r2 = tachK([clipK('A', { tocDo: twoX }), clipK('B', { startTime: 30, endTime: 40, timelineStart: 5 })]);
    check('2×: dải dài 5 s trên thước (bằng clip), điểm vào 10, mang `tocDo` 2× giữ cao độ (bản cũ dài 10, không tốc độ)',
      r2.ok && r2.bed?.duration === 5 && r2.bed?.sourceOffsetSec === 10 && r2.bed?.tocDo?.rate === 2 && r2.bed?.tocDo?.giuCaoDo === true, JSON.stringify(r2.bed));
    const r05 = tachK([clipK('A', { tocDo: { rate: 0.5, giuCaoDo: false } })]);
    check('0,5× không giữ cao độ: dải dài 20 s, mang `tocDo` {0.5, false}', r05.ok && r05.bed?.duration === 20 && r05.bed?.tocDo?.rate === 0.5 && r05.bed?.tocDo?.giuCaoDo === false, JSON.stringify(r05.bed));

    // — MỘT CÔNG THỨC: xem trước (mocNhac) ≡ xuất (latNhacTrongClip + mocTuLat)
    const bedK = { startTime: 0, duration: 5, sourceOffsetSec: 10, volume: 1, tocDo: twoX } as never;
    const bed1K = { startTime: 0, duration: 10, sourceOffsetSec: 10, volume: 1 } as never;
    check('mocNhac 1×: giây thước 2,5 ⇒ giây file 12,5 (đối chứng)', gan(nm.mocNhac(bed1K, 2.5).trongFile, 12.5));
    check('mocNhac 2×: giây thước 2,5 ⇒ giây file 15 (bản cũ 12,5); giây 5 ngoài dải', gan(nm.mocNhac(bedK, 2.5).trongFile, 15) && !nm.mocNhac(bedK, 5).nghe, String(nm.mocNhac(bedK, 2.5).trongFile));
    const latK = nm.latNhacTrongClip(bedK, 2, 3);
    check('latNhacTrongClip 2×: clip ở thước [2,5) ⇒ cắt đầu 2 s thước, đọc file từ 14 (bản cũ 12)', latK !== null && gan(latK.catDau, 2) && gan(latK.docTuFile, 14), JSON.stringify(latK));
    const moc9 = [2, 2.7, 3.33, 4.1, 4.9].every((t) => latK !== null && Math.abs(nm.mocTuLat(bedK, latK, 2, t).trongFile - nm.mocNhac(bedK, t).trongFile) < 1e-9);
    check('mocTuLat ≡ mocNhac tại 5 mốc trên dải 2× (cùng phép của check:cut:tachtieng §9)', moc9);

    // — đường xuất clip lẻ
    const thuVienK = (segs: VideoSegment[], tracks: MusicTrackK[]) => {
      const g = cov.attachedAddInIds(segs);
      return { overlays: [], musicTracks: tracks, attachedOverlayIds: g.overlays, attachedMusicIds: g.music };
    };
    const A2 = r2.segs.find((x) => x.id === 'A')!;
    const B2 = r2.segs.find((x) => x.id === 'B')!;
    const muA = mes.resolveClipAddIns(A2, thuVienK(r2.segs, r2.tracks)).addIns?.music?.[0] as { startSec: number; endSec: number; sourceOffsetSec?: number; tocDo?: { rate: number } } | undefined;
    check('xuất 2×: clip A nhận dải cửa sổ [0,5], đọc file từ 10, mang tốc độ 2×', !!muA && gan(muA.startSec, 0) && gan(muA.endSec, 5) && gan(muA.sourceOffsetSec ?? -1, 10) && muA.tocDo?.rate === 2, JSON.stringify(muA));
    const muB = mes.resolveClipAddIns(B2, thuVienK(r2.segs, r2.tracks)).addIns?.music;
    check('xuất 2×: clip B kề sau KHÔNG nhận nửa sau lời thoại của A (bản cũ [0,5] đọc từ 15)', !muB || muB.length === 0, JSON.stringify(muB));
    const argvA2 = fc(buildCutArgs({ ...goc, start: 10, end: 20, mode: 'precise', addIns: mes.resolveClipAddIns(A2, thuVienK(r2.segs, r2.tracks)).addIns }));
    check('argv 2×: nhánh dải cắt ĐOẠN NGUỒN 10…20 rồi `atempo=2` NGAY SAU `asetpts`', /atrim=start=10:end=20,asetpts=PTS-STARTPTS,atempo=2,/.test(argvA2), argvA2);
    const D = clipK('D', { startTime: 50, endTime: 53, timelineStart: 2, sourceId: 'S' });
    const argvD = fc(buildCutArgs({ ...goc, start: 50, end: 53, mode: 'precise', addIns: mes.resolveClipAddIns(D, thuVienK([...r2.segs, D], r2.tracks)).addIns }));
    check('argv 2× dải vắt qua clip ở thước [2,5): cắt nguồn cả dải 10…20 + atempo, rồi lát thước 2…5', /atrim=start=10:end=20,asetpts=PTS-STARTPTS,atempo=2,.*atrim=start=2:end=5/.test(argvD), argvD);
    const argv05r = fc(buildCutArgs({ ...goc, start: 10, end: 20, mode: 'precise', addIns: mes.resolveClipAddIns(r05.segs[0], thuVienK(r05.segs, r05.tracks)).addIns }));
    check('argv 0,5× tắt giữ cao độ: nhánh dải dùng `asetrate` (không atempo), cắt nguồn 10…20', /atrim=start=10:end=20,asetpts=PTS-STARTPTS,aresample=48000,asetrate=24000,aresample=48000/.test(argv05r), argv05r);
    const argv1 = fc(buildCutArgs({ ...goc, start: 10, end: 20, mode: 'precise', addIns: mes.resolveClipAddIns(r1.segs[0], thuVienK(r1.segs, r1.tracks)).addIns }));
    check('ĐỐI CHỨNG 1×: nhánh dải `atrim=start=10:end=20,asetpts=PTS-STARTPTS,aformat` — không mắt tốc độ nào', /atrim=start=10:end=20,asetpts=PTS-STARTPTS,aformat/.test(argv1) && !/atempo|asetrate/.test(argv1.split(';').filter((c) => c.includes('amus')).join(';')), argv1);

    // — nhóm gộp
    const bmK = bn.bedChoNhom([{ timelineStart: 0, doDai: 5 }], { path: '/tmp/n.m4a', startTime: 0, duration: 5, sourceOffsetSec: 10, volume: 1, tocDo: twoX } as never);
    check('nhóm gộp: bedChoNhom giữ tốc độ của dải', !!bmK && (bmK as { tocDo?: { rate: number } }).tocDo?.rate === 2, JSON.stringify(bmK));
    const bmCat = bn.bedChoNhom([{ timelineStart: 2, doDai: 3 }], { path: '/tmp/n.m4a', startTime: 0, duration: 5, sourceOffsetSec: 10, volume: 1, tocDo: twoX } as never);
    check('nhóm gộp: dải bắt đầu trước nhóm 2 s thước ⇒ đọc file từ 14 (bản cũ 12)', !!bmCat && gan(bmCat.sourceOffsetSec, 14), JSON.stringify(bmCat));
    if (bmK) {
      const argvNhom = buildBedMixArgs({ inputPath: '/in.mp4', outputPath: '/out.mp4', beds: [bmK] });
      const fcN = argvNhom[argvNhom.indexOf('-filter_complex') + 1] ?? '';
      check('nhóm gộp: lượt trộn cuối cắt nguồn 10…20 + atempo=2', /atrim=start=10:end=20,asetpts=PTS-STARTPTS,atempo=2,/.test(fcN), fcN);
    }
    const nguonExport = (await import('node:fs')).readFileSync(new URL('../../src/cut/services/mediaExportService.ts', import.meta.url), 'utf8');
    check('mediaExportService chuyền `tocDo` của dải vào bedChoNhom (đọc mã — nhóm gộp không bỏ rơi tốc độ)', /bedChoNhom\([^)]*\{[^}]*tocDo: track\.tocDo/s.test(nguonExport));

    // — con dấu nhạc
    const dauNhac = (segs: VideoSegment[], tracks: MusicTrackK[], id: string) => cov.addInsDigestOf(segs.find((x) => x.id === id)!, cov.attachedAddInIds(segs), [], tracks).music;
    const d1 = dauNhac(r1.segs, r1.tracks, 'A');
    check('con dấu nhạc 1×: bản ghi 8 ô như cũ, không ô tốc độ', JSON.parse(d1).length === 8 && !d1.includes('toc'), d1);
    const d2 = dauNhac(r2.segs, r2.tracks, 'A');
    check('con dấu nhạc 2×: có ô `toc=2.000p` ⇒ đổi tốc độ dải là đổi con dấu', d2.includes('toc=2.000p'), d2);
    const dD = cov.addInsDigestOf(D, cov.attachedAddInIds([...r2.segs, D]), [], r2.tracks).music;
    check('con dấu nhạc 2× trên clip [2,5): ô «đọc file từ» = 14.000 (khớp argv)', dD.includes('"14.000"'), dD);

    // — lưu-mở
    const rawK = JSON.stringify({ format: 'fastcut-project', version: 4, savedAt: '', appVersion: '', sources: [], csvFileName: '', overlays: [], cutSettings: DEFAULT_RENDER_SETTINGS,
      segments: [{ id: 'a', startTime: 0, endTime: 10, timelineStart: 0, tag: 'a', isRetained: true }],
      musicTracks: [
        { id: 'm2', title: 't', audioUrl: '', startTime: 0, duration: 5, volume: 1, isMuted: false, sourceOffsetSec: 10, tocDo: { rate: 2, giuCaoDo: false } },
        { id: 'm1', title: 't', audioUrl: '', startTime: 0, duration: 5, volume: 1, isMuted: false, tocDo: { rate: 1, giuCaoDo: true } },
        { id: 'mx', title: 't', audioUrl: '', startTime: 0, duration: 5, volume: 1, isMuted: false, tocDo: { rate: 'x' } },
      ] });
    const moK = ps.parseProjectDocument(rawK);
    check('lưu-mở: dải mang `tocDo` {2, false} đọc tròn; rate 1 và rate hỏng ⇒ bỏ trường (nhạc thường)',
      moK.musicTracks[0].tocDo?.rate === 2 && moK.musicTracks[0].tocDo?.giuCaoDo === false && moK.musicTracks[1].tocDo === undefined && moK.musicTracks[2].tocDo === undefined,
      JSON.stringify(moK.musicTracks.map((m) => m.tocDo)));
    storeK.setState({ segments: [], musicTracks: [], sources: [] } as never);
  }

  console.log('\nF — ffmpeg sidecar THẬT');
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    check('có ffmpeg + ffprobe sidecar', false, FFMPEG);
  } else {
    const san = mkdtempSync(join(tmpdir(), 'sky-tocdo-'));
    try {
      const nguon = join(san, 'nguon.mp4');
      const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24', '-t', '4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nguon], { encoding: 'utf8' });
      check('dựng fixture 4 s', r.status === 0, r.stderr);
      const doDai = (f: string, stream: 'v' | 'a'): number => {
        const p = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', `${stream}:0`, '-show_entries', 'stream=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' });
        return Number(p.stdout.trim());
      };
      const chay = (ten: string, tocDo: { rate: number; giuCaoDo: boolean } | null) => {
        const out = join(san, `${ten}.mp4`);
        const args = buildCutArgs({ inputPath: nguon, outputPath: out, start: 0, end: 4, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true }, probe: null, addIns: tocDo ? { tocDo } : null });
        const p = spawnSync(FFMPEG, args, { encoding: 'utf8' });
        return { ok: p.status === 0, err: p.stderr.slice(-300), v: doDai(out, 'v'), a: doDai(out, 'a') };
      };
      const k1 = chay('1x', null);
      check(`1×: 4 s → hình ${k1.v.toFixed(2)} s · tiếng ${k1.a.toFixed(2)} s`, k1.ok && Math.abs(k1.v - 4) < 0.15 && Math.abs(k1.a - 4) < 0.15, k1.err);
      const k2 = chay('2x', { rate: 2, giuCaoDo: true });
      check(`2× giữ cao độ: 4 s → hình ${k2.v.toFixed(2)} s · tiếng ${k2.a.toFixed(2)} s (≈ 2)`, k2.ok && Math.abs(k2.v - 2) < 0.15 && Math.abs(k2.a - 2) < 0.15, k2.err);
      const k05 = chay('05x', { rate: 0.5, giuCaoDo: true });
      check(`0.5×: 4 s → hình ${k05.v.toFixed(2)} s · tiếng ${k05.a.toFixed(2)} s (≈ 8)`, k05.ok && Math.abs(k05.v - 8) < 0.2 && Math.abs(k05.a - 8) < 0.2, k05.err);
      const k2r = chay('2xr', { rate: 2, giuCaoDo: false });
      check(`2× KHÔNG giữ cao độ: hình ${k2r.v.toFixed(2)} s · tiếng ${k2r.a.toFixed(2)} s (≈ 2)`, k2r.ok && Math.abs(k2r.v - 2) < 0.15 && Math.abs(k2r.a - 2) < 0.15, k2r.err);
      const k025 = chay('025x', { rate: 0.25, giuCaoDo: true });
      check(`0.25×: → hình ${k025.v.toFixed(2)} s · tiếng ${k025.a.toFixed(2)} s (≈ 16)`, k025.ok && Math.abs(k025.v - 16) < 0.3 && Math.abs(k025.a - 16) < 0.3, k025.err);

      console.log('\nH — ffmpeg THẬT cho G: lớp + nhạc trên clip 0,5× phải ra Y NHƯ đối chứng dương 1×');
      /* Nguồn xám + tiếng CÂM (anullsrc) ⇒ độ sáng chỉ đổi vì lớp, tiếng ra chỉ có nhạc. Đối chứng dương:
         clip 1× nguồn 20 s, cùng lớp [12,18], cùng nhạc [0,20] — chứng minh đồng hồ đo bắt được cả hai
         hiệu ứng, để «0,5× bằng đối chứng» có nghĩa. Bản cũ đo 13/09: 0,5× YAVG 126 (không lớp), nhạc −91 dB. */
      const nhacH = join(san, 'nhac.m4a');
      const rn = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=40', '-c:a', 'aac', nhacH], { encoding: 'utf8' });
      check('dựng file nhạc 40 s', rn.status === 0, rn.stderr);
      const xamCam = (ten: string, dai: number): string => {
        const f = join(san, `${ten}.mp4`);
        const r0 = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=gray:size=320x240:rate=30:duration=${dai}`, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000', '-t', String(dai), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f], { encoding: 'utf8' });
        if (r0.status !== 0) throw new Error(r0.stderr);
        return f;
      };
      const soDo = (out: string) => {
        const yavg = (tu: number, den: number): number => {
          const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'info', '-ss', String(tu), '-t', String(den - tu), '-i', out, '-an', '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-'], { encoding: 'utf8' });
          const so = [...p.stderr.matchAll(/YAVG=([0-9.]+)/g)].map((m) => Number(m[1]));
          return so.reduce((a, b) => a + b, 0) / Math.max(1, so.length);
        };
        const db = (tu: number, den: number): number => {
          const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'info', '-ss', String(tu), '-t', String(den - tu), '-i', out, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
          return Number(/mean_volume: (-?[0-9.]+) dB/.exec(p.stderr)?.[1] ?? Number.NaN);
        };
        return { ngoai: yavg(2, 8), trong: yavg(13, 17), nhacDau: db(1, 9), nhacSau: db(11, 19), dai: doDai(out, 'v') };
      };
      const renderG = (ten: string, s: VideoSegment, dai: number) => {
        const out = join(san, `${ten}.mp4`);
        const addIns = mes.resolveClipAddIns(s, thuVien([s], [L], [bedG('M', 0, 20, nhacH)])).addIns;
        const p = spawnSync(FFMPEG, buildCutArgs({ inputPath: xamCam(`xam-${ten}`, dai), outputPath: out, start: s.startTime, end: s.endTime, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true }, probe: null, addIns }), { encoding: 'utf8' });
        return { ok: p.status === 0, err: p.stderr.slice(-300), ...soDo(out) };
      };
      const d1 = renderG('g-1x', clipG('C1', { endTime: 20, overlayIds: ['L'], musicIds: ['M'] }), 20);
      const d05 = renderG('g-05x', A05, 10);
      const ghi = (d: ReturnType<typeof renderG>) => `dài ${d.dai.toFixed(2)} s · YAVG ngoài ${d.ngoai.toFixed(1)} / trong ${d.trong.toFixed(1)} · nhạc 1–9 ${d.nhacDau.toFixed(1)} dB / 11–19 ${d.nhacSau.toFixed(1)} dB`;
      check(`ĐỐI CHỨNG DƯƠNG 1×: lớp sáng lên và nhạc có cả hai nửa — ${ghi(d1)}`,
        d1.ok && d1.trong > d1.ngoai + 10 && d1.nhacDau > -60 && d1.nhacSau > -60, d1.err);
      check(`0,5× nguồn 10 s (ra ~20 s): lớp [12,18] SÁNG LÊN — ${ghi(d05)}`,
        d05.ok && Math.abs(d05.dai - 20) < 0.2 && d05.trong > d05.ngoai + 10, d05.err);
      check('0,5×: nhạc CÒN ở 11–19 s (bản cũ −91 dB)', d05.nhacSau > -60, String(d05.nhacSau));
      check('0,5× ≈ đối chứng 1×: YAVG trong lệch < 2 · nhạc nửa sau lệch < 1 dB',
        Math.abs(d05.trong - d1.trong) < 2 && Math.abs(d05.nhacSau - d1.nhacSau) < 1, `${d05.trong} vs ${d1.trong} · ${d05.nhacSau} vs ${d1.nhacSau}`);

      console.log('\nJ — ffmpeg THẬT cho I: fade hình giờ RA, xem trước ≡ file; `ass=` hiện cue ở giây RA = cue / rate');
      {
        const typesMod = await import('../../src/cut/types');
        const { sinhAss } = await import('../../src/cut/services/phuDeService');
        const { writeFileSync } = await import('node:fs');
        const xam20 = xamCam('xam-j', 20);
        const yTai = (f: string, t: number, loc = ''): number => {
          const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'info', '-ss', String(t), '-i', f, '-frames:v', '1', '-an', '-vf', `${loc}signalstats,metadata=print:key=lavfi.signalstats.${loc ? 'YMAX' : 'YAVG'}`, '-f', 'null', '-'], { encoding: 'utf8' });
          return Number(new RegExp(`${loc ? 'YMAX' : 'YAVG'}=([0-9.]+)`).exec(p.stderr)?.[1] ?? Number.NaN);
        };
        /* Độ tối đo từ file: xám nguồn YAVG 126, đen 16 (khung ngay SAU mốc — sai số ±1 khung ⇒ ±0,02). */
        const toiFile = (y: number) => Math.min(1, Math.max(0, 1 - (y - 16) / 110));
        const renderFade = (ten: string, s: VideoSegment) => {
          const out = join(san, `${ten}.mp4`);
          const addIns = mes.resolveClipAddIns(s, { overlays: [], musicTracks: [] }).addIns;
          const p = spawnSync(FFMPEG, buildCutArgs({ inputPath: xam20, outputPath: out, start: s.startTime, end: s.endTime, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true }, probe: null, addIns }), { encoding: 'utf8' });
          return { out, ok: p.status === 0, err: p.stderr.slice(-300) };
        };
        const soSanh = (ten: string, s: VideoSegment, mocs: number[]) => {
          const r = renderFade(ten, s);
          const hang = mocs.map((t) => ({ t, file: toiFile(yTai(r.out, t)), xem: typesMod.doToiFadeHinh(s, t) }));
          const lech = Math.max(...hang.map((h) => Math.abs(h.file - h.xem)));
          return { ok: r.ok, err: r.err, lech, ghi: hang.map((h) => `t=${h.t} file ${h.file.toFixed(2)} / xem ${h.xem.toFixed(2)}`).join(' · '), hang };
        };
        const segJ = (o: Partial<VideoSegment>): VideoSegment => ({ id: 'j', startTime: 0, endTime: 10, timelineStart: 0, tag: 'j', isRetained: true, ...o });
        const c1 = soSanh('j-1x-ra2', segJ({ endTime: 20, hinhRa: 2 }), [17, 18.5, 19.5]);
        check(`ĐỐI CHỨNG 1× fade-ra 2 s: xem trước ≡ file (lệch ${c1.lech.toFixed(3)}) — ${c1.ghi}`, c1.ok && c1.lech < 0.08 && c1.hang[2].file > 0.6, c1.err);
        const c05 = soSanh('j-05x-ra2', segJ({ tocDo: halfX, hinhRa: 2 }), [9, 15, 18.5, 19.5]);
        check(`0,5× fade-ra 2 s: file SÁNG tại 9 và 15, tối dần 18–20; xem trước ≡ file (lệch ${c05.lech.toFixed(3)}) — ${c05.ghi}`,
          c05.ok && c05.hang[0].file < 0.05 && c05.hang[1].file < 0.05 && c05.hang[3].file > 0.6 && c05.lech < 0.08, c05.err);
        const c2 = soSanh('j-2x-ra2', segJ({ tocDo: twoX, hinhRa: 2 }), [2.5, 4, 4.75]);
        check(`2× fade-ra 2 s: file TỐI dần 3–5 s; xem trước ≡ file (lệch ${c2.lech.toFixed(3)}) — ${c2.ghi}`,
          c2.ok && c2.hang[0].file < 0.05 && c2.hang[2].file > 0.7 && c2.lech < 0.08, c2.err);
        const c2v = soSanh('j-2x-vao1', segJ({ tocDo: twoX, hinhVao: 1 }), [0.5, 1.5]);
        check(`2× fade-vào 1 s: hết tối sau 1 s giờ RA; xem trước ≡ file (lệch ${c2v.lech.toFixed(3)}) — ${c2v.ghi}`,
          c2v.ok && c2v.hang[1].file < 0.05 && c2v.lech < 0.08, c2v.err);

        const nenToi = join(san, 'nen-toi.mp4');
        const rt = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x202020:size=320x180:rate=30:duration=20', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', nenToi], { encoding: 'utf8' });
        const assJ = join(san, 'j.ass');
        writeFileSync(assJ, sinhAss([{ batDau: 8, ketThuc: 9, chu: 'XIN CHAO' }], { fontSize: 60 }, { rong: 320, cao: 180 }));
        const coChu = (end: number, tocDo: typeof halfX | null, t: number): boolean => {
          const out = join(san, `ass-${end}-${tocDo?.rate ?? 1}.mp4`);
          if (!existsSync(out)) spawnSync(FFMPEG, buildCutArgs({ inputPath: nenToi, outputPath: out, start: 0, end, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true }, probe: null, addIns: { phuDe: { soCue: 1, assPath: assJ }, ...(tocDo ? { tocDo } : {}) } }), { encoding: 'utf8' });
          return yTai(out, t, 'crop=320:60:0:120,') > 150;
        };
        check('ĐỐI CHỨNG 1×: cue [8,9] có chữ ở giây 8,5, không ở 7,5 · 9,5', rt.status === 0 && coChu(20, null, 8.5) && !coChu(20, null, 7.5) && !coChu(20, null, 9.5));
        check('`ass=` trên 0,5×: cue [8,9] giờ NGUỒN hiện ở giây RA [16,18] (có chữ ở 16,5 · 17,5; không ở 8,5 · 18,5) — lane đặt [16,18] mới nói đúng',
          coChu(10, halfX, 16.5) && coChu(10, halfX, 17.5) && !coChu(10, halfX, 8.5) && !coChu(10, halfX, 18.5));
        check('`ass=` trên 2×: cue [8,9] hiện ở giây RA [4,4.5]', coChu(10, twoX, 4.25) && !coChu(10, twoX, 3.5) && !coChu(10, twoX, 4.75));
      }

      console.log('\nL — ffmpeg THẬT cho K: tiếng của dải tách từ clip đổi tốc độ nằm ĐÚNG giây RA, không tràn sang clip kề');
      {
        const { useStore: storeL } = await import('../../src/cut/store/useStore');
        const bn = await import('../../src/cut/core/bedNhom');
        const { buildBedMixArgs } = await import('../../src/cut/engine/ffmpegArgs');
        /* Nguồn 60 s: tiếng TO ở [10,15), NHỎ (×0,1) ở [15,20), IM ở mọi chỗ khác — nên mức tiếng ở
           một giây của file ra nói thẳng dải đang đọc giây nào của nguồn. */
        const nguonL = join(san, 'nguon-l.mp4');
        const rl = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:size=160x90:rate=30:duration=60', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=60,volume=\'if(between(t,10,15),1,if(between(t,15,20),0.1,0))\':eval=frame', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', nguonL], { encoding: 'utf8' });
        check('dựng nguồn L (to [10,15) · nhỏ [15,20) · im chỗ khác)', rl.status === 0, rl.stderr);
        const probeL = { durationSec: 60, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [], audio: { codec: 'aac', channels: 2, sampleRate: 48000 } };
        const dB = (f: string, tu: number, den: number): number => {
          const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'info', '-ss', String(tu), '-t', String(den - tu), '-i', f, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
          return Number(/mean_volume: (-?[0-9.]+) dB/.exec(p.stderr)?.[1] ?? Number.NaN);
        };
        const TO = (v: number) => v > -30;
        const NHO = (v: number) => v < -32 && v > -55;
        const IM = (v: number) => !(v > -60);
        const clipL = (id: string, o: Partial<VideoSegment>): VideoSegment => ({ id, tag: id, startTime: 10, endTime: 20, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [], ...o });
        const ca = (ten: string, rate: typeof twoX | null) => {
          const daiA = 10 / (rate?.rate ?? 1);
          storeL.setState({ sources: [], sourceRef: { path: nguonL, name: 'nguon-l.mp4', sizeBytes: 1 }, probe: probeL, videoUrl: 'asset://nguon-l.mp4', musicTracks: [], undoStack: [], redoStack: [],
            segments: [clipL('A', rate ? { tocDo: rate } : {}), clipL('B', { startTime: 30, endTime: 40, timelineStart: daiA })] } as never);
          storeL.getState().tachAmThanh('A');
          const st = storeL.getState();
          const segs = st.segments as VideoSegment[];
          const g = cov.attachedAddInIds(segs);
          const lib = { overlays: [], musicTracks: st.musicTracks, attachedOverlayIds: g.overlays, attachedMusicIds: g.music };
          const render = (seg: VideoSegment) => {
            const out = join(san, `l-${ten}-${seg.id}.mp4`);
            const p = spawnSync(FFMPEG, buildCutArgs({ inputPath: nguonL, outputPath: out, start: seg.startTime, end: seg.endTime, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true }, probe: probeL as never, addIns: mes.resolveClipAddIns(seg, lib).addIns }), { encoding: 'utf8' });
            return { out, ok: p.status === 0, err: p.stderr.slice(-300) };
          };
          return { a: render(segs.find((x) => x.id === 'A')!), b: render(segs.find((x) => x.id === 'B')!), daiA };
        };
        const c1 = ca('1x', null);
        const c1v = [dB(c1.a.out, 0.5, 4.5), dB(c1.a.out, 5.5, 9.5), dB(c1.b.out, 0.5, 9.5)];
        check(`ĐỐI CHỨNG 1×: A to 0–5 · nhỏ 5–10, B im — ${c1v.map((v) => v.toFixed(1)).join(' · ')} dB`, c1.a.ok && c1.b.ok && TO(c1v[0]) && NHO(c1v[1]) && IM(c1v[2]), c1.a.err + c1.b.err);
        const c2 = ca('2x', twoX);
        const c2v = [dB(c2.a.out, 0.2, 2.3), dB(c2.a.out, 2.7, 4.8), dB(c2.b.out, 0.3, 9.7)];
        check(`2×: A to 0–2,5 · nhỏ 2,5–5 (bản cũ to suốt) — ${c2v[0].toFixed(1)} · ${c2v[1].toFixed(1)} dB`, c2.a.ok && TO(c2v[0]) && NHO(c2v[1]), c2.a.err);
        check(`2×: clip B kề sau IM — không nhận nửa sau lời thoại (bản cũ nhỏ −41 dB) — ${c2v[2].toFixed(1)} dB`, c2.b.ok && IM(c2v[2]), c2.b.err);
        const c05 = ca('05x', { rate: 0.5, giuCaoDo: true });
        const c05v = [dB(c05.a.out, 0.5, 9.5), dB(c05.a.out, 10.5, 19.5)];
        check(`0,5×: A to 0–10 · nhỏ 10–20 (bản cũ câm 10 s cuối) — ${c05v.map((v) => v.toFixed(1)).join(' · ')} dB`, c05.a.ok && TO(c05v[0]) && NHO(c05v[1]), c05.a.err);
        /* Đo 13/09 trên mã cũ: hình vẫn đủ ~20 s, nhưng dải 10 s + `-an` tiếng gốc ⇒ LUỒNG TIẾNG của file
           chỉ dài ~10 s — nửa sau không «nhỏ», nó KHÔNG CÓ MẪU NÀO (volumedetect trả NaN). Phép này đo
           thẳng độ dài luồng tiếng và độ dài hình; bản đầu của nó chỉ đo hình nên xanh cả trên mã cũ. */
        check(`0,5×: file ra đủ 20 s cả hình lẫn TIẾNG (bản cũ luồng tiếng ~10 s) — hình ${doDai(c05.a.out, 'v').toFixed(2)} s · tiếng ${doDai(c05.a.out, 'a').toFixed(2)} s`,
          Math.abs(doDai(c05.a.out, 'v') - 20) < 0.2 && Math.abs(doDai(c05.a.out, 'a') - 20) < 0.2, `${doDai(c05.a.out, 'v')} / ${doDai(c05.a.out, 'a')}`);

        /* Lượt trộn bed của NHÓM GỘP: file đã nối 5 s câm + dải 2× từ bedChoNhom. */
        const cam5 = join(san, 'l-cam5.mp4');
        spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:size=160x90:rate=30:duration=5', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000', '-t', '5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', cam5], { encoding: 'utf8' });
        const bm = bn.bedChoNhom([{ timelineStart: 0, doDai: 5 }], { path: nguonL, startTime: 0, duration: 5, sourceOffsetSec: 10, volume: 1, tocDo: twoX } as never);
        const outN = join(san, 'l-nhom.mp4');
        const pn = bm ? spawnSync(FFMPEG, buildBedMixArgs({ inputPath: cam5, outputPath: outN, beds: [bm] }), { encoding: 'utf8' }) : null;
        const nv = pn?.status === 0 ? [dB(outN, 0.2, 2.3), dB(outN, 2.7, 4.8)] : [Number.NaN, Number.NaN];
        check(`nhóm gộp: lượt trộn bed 2× to 0–2,5 · nhỏ 2,5–5 (bản cũ to suốt) — ${nv.map((v) => v.toFixed(1)).join(' · ')} dB`, pn?.status === 0 && TO(nv[0]) && NHO(nv[1]), pn?.stderr?.slice(-300) ?? 'bedChoNhom null');
        storeL.setState({ segments: [], musicTracks: [], sources: [] } as never);
      }

      console.log('\nM — ĐỒNG HỒ MÀU (HM-KT-12): từng khung và từng mép tone của file ra lấy từ ĐÚNG giây nguồn');
      /* Khối F chỉ đo ĐỘ DÀI — một clip 2× cắt nhầm [1,5) thay vì [0,4) vẫn dài 2 s. Nguồn ở đây tự khai
         giờ (`dongHoMau.ts`: mỗi giây một màu, tone 1 kHz ở giây lẻ); clip [3, 9) qua CHÍNH argv của app ở
         1× · 2× (giữ / không giữ cao độ) · 0,5×. Hình: mọi khung trừ khung sát mép giây phải chiếu giây
         floor(3 + t·rate). Tiếng: mọi mép tone phải rơi ở (k − 3)/rate, lệch ≤ 0,6 khung nguồn trên thước
         ra — nên lệch MỘT khung là đỏ. Đo 24/09: mép tone 1× 0 ms · 2× ≤ 7 ms · 2× không giữ cao độ 0 ms ·
         0,5× ≤ 17 ms; hình 1× và 0,5× khớp mọi khung.
         HÌNH 2× TRỄ 1,5 KHUNG RA (50 ms) so với tiếng: khung ra m chiếu khung nguồn 2m − 3 (đo 24/09) — cách
         ffmpeg bỏ nửa số khung khi dồn 60 → 30 khung/giây giữ lại khung SAU mép muộn hơn lý tưởng; tiếng
         thì đúng mép. Gate chỉ ĐỌC file ra nên không sửa ở đây: hình 2× được biên 2 khung ra (trễ tới 4
         khung nguồn còn xanh, 5 là đỏ); lệch một khung ở 2× do tone bắt. Phá cố ý: `SKY_DONG_HO_LECH=1`
         đẩy điểm vào +1 khung nguồn khi dựng argv ⇒ cả bốn ca phải đỏ. */
      {
        const dongHo = join(san, 'dong-ho.mp4');
        dh.taoNguonDongHo(dongHo, 20);
        const lech = dh.lechPhaThu();
        const caDongHo = [
          ['1×', null, 0.5],
          ['2× giữ cao độ', { rate: 2, giuCaoDo: true }, 2],
          ['2× không giữ cao độ', { rate: 2, giuCaoDo: false }, 2],
          ['0,5×', { rate: 0.5, giuCaoDo: true }, 0.5],
        ] as const;
        for (const [ten, tocDo, bien] of caDongHo) {
          const rate = tocDo?.rate ?? 1;
          const out = join(san, `dh-${rate}-${tocDo?.giuCaoDo ?? 'x'}.mp4`);
          const p = spawnSync(FFMPEG, buildCutArgs({ inputPath: dongHo, outputPath: out, start: 3 + lech, end: 9 + lech, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true }, probe: null, addIns: tocDo ? { tocDo } : null }), { encoding: 'utf8' });
          if (p.status !== 0) { check(`đồng hồ ${ten}: render`, false, p.stderr.slice(-300)); continue; }
          const dai = 6 / rate;
          const k = dh.soKhung(dh.docGiayTungKhung(out), (t) => (t < dai ? 3 + t * rate : undefined), bien);
          check(`đồng hồ ${ten}: ${k.soSo}/${k.soKhung} khung so được, ${k.soSai} khung sai giây nguồn`,
            k.soSo >= 0.6 * dai * dh.DONG_HO_FPS && k.soSai === 0, k.chiTiet);
          const mt = dh.soMepTone(dh.docMepTone(out), dh.mepToneMong(3, 9, rate), dai);
          check(`đồng hồ ${ten}: mép tone lệch tối đa ${mt.lechMaxMs.toFixed(0)} ms (trần ${dh.dungSaiTone(rate).toFixed(0)} ms)`,
            mt.ok && mt.lechMaxMs <= dh.dungSaiTone(rate), mt.chiTiet);
        }
      }
    } finally {
      rmSync(san, { recursive: true, force: true });
    }
  }

  console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
  if (failures.length > 0) {
    for (const line of failures) console.error(`  ✗ ${line}`);
    process.exit(1);
  }
  process.exit(0);
}

void main();
