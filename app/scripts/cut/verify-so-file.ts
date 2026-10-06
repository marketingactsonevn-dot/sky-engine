/**
 * GATE «MỘT ExportUnit — MỘT FILE RA» — `npm run check:cut:sofile` (11/09).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY, VÀ VÌ SAO NÓ PHẢI ĐỨNG TRƯỚC MỌI ĐỢT FC SAU
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Mục tiêu cốt lõi của Fast Cut, ghi bằng một ví dụ bắt buộc: «có 10 clip được chọn
 * xuất; thêm B-roll phủ clip 3–4, adjustment phủ clip 4–6 và speed cho clip 2 thì kết quả vẫn là
 * **10 file**». Mà `buildExportPlan` lặp THẲNG trên `request.segments` và mỗi unit đẩy đúng một
 * `items.push` — nghĩa là bất kỳ ai nhét nội dung của một «track phủ» vào `state.segments` (dù có
 * gắn một trường `trackId` riêng) là biến 10 file thành 14, im lặng.
 *
 * Đây KHÔNG phải rủi ro canh được bằng đọc lại mã: nó phải có một phép thử riêng, và phép ấy phải
 * có ĐỐI CHỨNG NGHỊCH — thêm một segment thứ 11 thì gate PHẢI đỏ, nếu không nó chỉ đang đếm một
 * con số mà nó tự đặt ra.
 */
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { buildExportPlan, countExportUnits } from '../../src/cut/services/mediaExportService';
import type { MusicTrack, OverlayItem, VideoSegment } from '../../src/cut/types';

let passed = 0;
let failed = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
}

const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/sofile', mode: 'copy' };
const clip = (i: number, them: Partial<VideoSegment> = {}): VideoSegment => ({
  id: `c${i}`, startTime: i * 5, endTime: i * 5 + 5, timelineStart: i * 5,
  tag: `Clip ${String(i + 1).padStart(3, '0')}`, isRetained: true, overlayIds: [], musicIds: [], ...them,
});

const muoi = Array.from({ length: 10 }, (_, i) => clip(i));
/* Thanh master (`isSource`) không bao giờ là một file ra, dù cờ KEEP nói gì. Hàng tiêu đề
   (`isGroup`) tới từ bộ nhập CSV với KEEP TẮT — và nếu người dựng tự tay tick nó thì
   `buildExportPlan` CỐ Ý xuất nó (chú thích tại chỗ: «đó là lựa chọn có chủ ý, service không lật
   lại»). Hai dòng dưới đây vì thế đứng ở đúng trạng thái chúng tới. */
const themHaiThuKhongXuat: VideoSegment[] = [
  { ...clip(20), id: 'master', isSource: true, isRetained: true },
  { ...clip(21), id: 'tieude', isGroup: true, isRetained: false },
];

const soFile = (segments: VideoSegment[], overlays: OverlayItem[] = [], musicTracks: MusicTrack[] = []) =>
  buildExportPlan({ segments, settings, sourceName: 'src.mp4', addIns: { overlays, musicTracks }, sourceDurationSec: 200 }).items.length;

console.log('─── MỘT UNIT MỘT FILE, dù có bao nhiêu lớp phủ');
check('10 clip GIỮ ⇒ 10 file', soFile(muoi) === 10, String(soFile(muoi)));
check('10 clip + thanh master ĐÃ TICK + hàng tiêu đề chưa tick ⇒ VẪN 10 file',
  soFile([...muoi, ...themHaiThuKhongXuat]) === 10, String(soFile([...muoi, ...themHaiThuKhongXuat])));
/* GHI LẠI MỘT CHỖ HAI HÀM NÓI HAI SỐ (phát hiện 11/09, chưa sửa — không thuộc phạm vi đêm nay).
   `countExportUnits` LOẠI hàng tiêu đề khỏi phép đếm, còn `buildExportPlan` XUẤT nó khi nó được
   tick. Với dữ liệu tới từ CSV (tiêu đề luôn KEEP tắt) hai số trùng nhau, nên chưa ai gặp; nhưng
   người dựng tự tay tick một hàng tiêu đề thì thanh «QUEUE: N CLIPS» và số file thật lệch một.
   Phép này GHIM hành vi hiện tại để nó không đổi im lặng, và để lần sửa có một chỗ bắt đầu. */
const tieuDeDaTick = [...muoi, { ...clip(21), id: 'tieude', isGroup: true, isRetained: true }];
/* HAI HÀM PHẢI NÓI CÙNG MỘT SỐ (sửa 11/09). Trước đó `countExportUnits` loại hàng tiêu đề còn
   `buildExportPlan` xuất nó khi nó được tick — thanh «QUEUE: N CLIPS» nói N, đĩa ra N + 1. */
check('hàng tiêu đề ĐƯỢC TICK: plan và countExportUnits nói CÙNG một số',
  soFile(tieuDeDaTick) === 11 && countExportUnits(tieuDeDaTick) === 11,
  `${soFile(tieuDeDaTick)} vs ${countExportUnits(tieuDeDaTick)}`);
check('thanh master ĐƯỢC TICK vẫn không phải một file ở CẢ HAI hàm',
  soFile([...muoi, { ...clip(20), id: 'master', isSource: true, isRetained: true }]) === 10
  && countExportUnits([...muoi, { ...clip(20), id: 'master', isSource: true, isRetained: true }]) === 10);

const anh: OverlayItem = { id: 'ov1', type: 'image', sourcePath: '/tmp/logo.png', startTime: 10, duration: 10, positionX: 50, positionY: 50, opacity: 1 };
/* B-ROLL THẬT, thêm 11/09 khi FC-2 mũi B7 làm nó nung được. Tới hôm qua ví dụ §8.2 chỉ chạy được
   với một overlay ẢNH thay chỗ — «B-roll phủ clip 3–4» là câu của brief, và giờ nó là câu chạy
   được. Đây đúng chỗ dễ vỡ nhất: B-roll là thứ CÓ ĐỘ DÀI RIÊNG, nên một ngày nào đó ai đó nhét
   nó vào `state.segments` như một clip thứ 11 thì 10 file thành 11 — im lặng. */
const bro: OverlayItem = { id: 'ov3', type: 'video', sourcePath: '/tmp/broll.mp4', startTime: 10, duration: 10, positionX: 50, positionY: 50, opacity: 1, sourceInSec: 3 };
const lop: OverlayItem = { id: 'ov2', type: 'adjust', startTime: 15, duration: 15, positionX: 50, positionY: 50, opacity: 1, mau: { phoiSang: 20 } };
const bed: MusicTrack = { id: 'm1', title: 'bed', startTime: 20, duration: 15, volume: 1, sourcePath: '/tmp/bed.m4a' } as MusicTrack;
const gan = muoi.map((s, i) => ({
  ...s,
  overlayIds: [
    ...(i >= 2 && i <= 3 ? ['ov1', 'ov3'] : []),
    ...(i >= 3 && i <= 5 ? ['ov2'] : []),
  ],
  musicIds: i >= 4 && i <= 6 ? ['m1'] : [],
  ...(i === 1 ? { tocDo: { rate: 2, giuCaoDo: true } } : {}),
}));
check('10 clip + B-ROLL phủ clip 3–4 + lớp hiệu chỉnh phủ 4–6 + bed nhạc + clip 2 chạy 2× ⇒ VẪN 10 file (ví dụ bắt buộc §8.2, nay chạy đúng từng chữ)',
  soFile(gan, [anh, lop, bro], [bed]) === 10, String(soFile(gan, [anh, lop, bro], [bed])));
/* Và B-roll ấy PHẢI thật sự vào hai file 3 và 4 — «vẫn 10 file» mà không file nào có B-roll thì
   con số đúng vì tính năng không chạy, chứ không phải vì kiến trúc đúng. Đối chứng dương. */
{
  const plan = buildExportPlan({ segments: gan, settings, sourceName: 'src.mp4', addIns: { overlays: [anh, lop, bro], musicTracks: [bed] }, sourceDurationSec: 200 });
  const coBroll = plan.items.map((it, i) => ((it.addIns?.videos?.length ?? 0) > 0 ? i : -1)).filter((i) => i >= 0);
  check('B-roll nung ĐÚNG vào hai file thứ 3 và 4, không file nào khác',
    JSON.stringify(coBroll) === JSON.stringify([2, 3]), JSON.stringify(coBroll));
}

console.log('\n─── ĐỐI CHỨNG NGHỊCH: gate phải ĐỎ khi có thêm một unit');
check('thêm clip thứ 11 ⇒ 11 file (nếu vẫn 10 thì phép trên đang đếm một con số nó tự đặt)',
  soFile([...muoi, clip(10)]) === 11, String(soFile([...muoi, clip(10)])));
check('bỏ tick KEEP một clip ⇒ 9 file', soFile(muoi.map((s, i) => (i === 0 ? { ...s, isRetained: false } : s))) === 9);

console.log('');
if (failed > 0) { console.log(`✗ SỐ FILE RA: ${failed} phép trượt (${passed} đạt).`); process.exit(1); }
console.log(`✓ Một ExportUnit một file — ${passed} phép: 10 vẫn là 10 dù thêm lớp phủ, bed, tốc độ; master/tiêu đề không đếm; hai đối chứng nghịch.`);
