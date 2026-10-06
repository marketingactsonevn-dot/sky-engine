/**
 * CỔNG: MẪU DỰNG CÓ Ô (HM-AI-25 + HM-FC-26) — `check:cut:mau`, nửa THUẦN + file thật.
 *
 * A · SCHEMA — cờ `oTrong` trên nguồn là trường TUỲ CHỌN: file không có nó parse ra KHÔNG một khoá mới
 *     (IDENTITY của mọi dự án cũ), `buildProjectDocument` không bao giờ ghi nó (store không mang cờ ô),
 *     cờ rác ⇒ vắng (không ném), mẫu đi một vòng JSON giữ nguyên ô.
 * B · Ô + Ô CHỮ + NHẠC — ô xếp theo lần xuất hiện đầu trên timeline; đoạn cần gồm MỌI thứ đọc file ấy
 *     (nhiều clip, dải tiếng đã tách, B-roll lấy từ tư liệu); `{{tên}}` tìm/thay; dải tiếng tách KHÔNG
 *     phải «nhạc nền» để thay.
 * C · IDENTITY (đối chứng dương MẠNH của HM-FC-26) — dự án thật-giả nhiều tính năng → «lưu làm mẫu» →
 *     JSON → «tạo từ mẫu» với CHÍNH tư liệu cũ, điểm vào cũ ⇒ kế hoạch xuất (task) và argv FFmpeg TRÙNG
 *     TỪNG BYTE với dự án gốc (chữ đã điền). Đối chứng dương: điểm vào về 0 ⇒ argv PHẢI lệch.
 * D · GIỮ NHỊP — ba bộ tư liệu khác nhau: mốc cắt trên timeline lệch 0 khung so với mẫu. Đối chứng
 *     dương (bản lấp «ngây thơ» đặt lại độ dài clip theo tư liệu) ⇒ mốc PHẢI lệch.
 * E · CHẶN (lát 1) — thiếu ô · chưa đo · tư liệu ngắn hơn ô (số đúng) · ô chữ trống · bài thay ngắn;
 *     `lapMau` ném khi còn lý do.
 * F · CHI TIẾT LẤP — ô lấp bằng ẢNH ⇒ clip ghim precise, dải tiếng tách bị bỏ + gỡ liên kết; dải tiếng
 *     theo ô dời đúng; nhạc nền thay bài ⇒ bỏ nhịp cũ; `danhDauMau` xoá thư mục xuất.
 * G · THƯ VIỆN — một file JSON: trùng tên (không phân biệt hoa thường) ⇒ ghi đè; mục hỏng bị bỏ; chữ lạ ⇒ ném.
 * H · FILE THẬT (sidecar) — lấp mẫu bằng tư liệu MỚI rồi render hai clip: độ dài đúng từng khung, và
 *     khung đầu là ĐÚNG đoạn tư liệu (dời tương đối) chứ không phải điểm vào cũ (đối chứng). Lát 2: tư liệu
 *     ngắn hơn ô 0,5 s + «Giữ khung cuối» ⇒ clip vẫn đủ khung, 15 khung cuối ĐỨNG ở khung cuối của file.
 * I · LÁT 2 — TƯ LIỆU NGẮN HƠN Ô ⇒ «GIỮ KHUNG CUỐI» (HM-FC-07): `khiNgan` vắng = lát 1 từng byte; chọn giữ
 *     thì clip đọc quá đuôi file cắt ở đuôi + `giuKhung.cuoi` phần thiếu, bề dài trên thước KHÔNG đổi (mốc
 *     lệch 0 khung; đối chứng dương: kẹp đuôi mà không giữ ⇒ mốc lệch), tốc độ 2× chia đúng, giữ đầu/giữ cuối
 *     sẵn có được cộng, dải tiếng tách cắt cùng chỗ; ba lý do không giữ được (quá 10 s · clip bắt đầu sau
 *     đuôi file · B-roll) có SỐ đúng, mỗi lý do kèm đối chứng dương (bản không chặn thì hỏng thế nào);
 *     đi một vòng file dự án + kế hoạch xuất mang `giuKhung`.
 * J · LÁT 2 — CHỮ THAY VỪA KHUNG: lớp đã thay mà chữ mới rộng quá vùng an toàn ⇒ nhận HỘP CHỮ HM-FC-19
 *     (`hopRong` = bề ngang an toàn quanh tâm, `tuCo` = số dòng + 1); bố trí CHUNG (`boTriChuCua`) cho ra
 *     chữ nằm gọn hộp. Chữ vừa / lớp đã có hộp / lớp không thay ⇒ không đụng (tài liệu trùng từng byte).
 * K · LÁT 2 — GÓI MẪU: đóng gói đổi mọi đường tài nguyên sang `tai-nguyen/…`, ô không đổi; đọc gói từ chối
 *     đường thoát thư mục / bản mới hơn / không phải gói; nhập (đổi đường về thư viện máy B) ⇒ không còn
 *     đường tài nguyên nào của máy A; ô, ô chữ, lý do chặn y như mẫu gốc; tên nhập không ghi đè.
 *     H (file thật) chép qua argv `run_cut` thật: ảnh TRÙNG TỪNG BYTE, luồng nhạc/video trùng `streamhash`;
 *     xoá tài nguyên máy A rồi lấp mẫu nhập ⇒ mọi file kế hoạch xuất đọc đều tồn tại dưới thư viện máy B.
 *
 * ĐỎ TRÊN MÃ CŨ: `core/mauDung.ts` chưa có ⇒ không nạp nổi; `MAU_DUNG_PHA=1` dựng lại mô hình Concat
 * (mọi clip của ô về điểm vào 0) ⇒ khối C (4 phép) và H (2 phép) đỏ — 58/64. Khối D XANH cả trong bản
 * phá, và đúng thế: mô hình Concat cũng giữ nhịp (độ dài clip không đổi); cái nó làm sai là ĐỌC SAI
 * ĐOẠN tư liệu, thứ khối H đo ra trên khung thật. Đối chứng dương của D là bản lấp đặt lại độ dài.
 *
 * ĐỎ CỦA LÁT 2: `MAU_GIU_PHA=1` bỏ trường `khiNgan` trước khi gọi (đúng điều mã lát 1 làm — nó không biết
 * trường ấy) ⇒ khối I và phép lát 2 của H đỏ. `MAU_CHU_PHA=1` bỏ bước `vuaChuDaThay` ⇒ khối J đỏ.
 * `MAU_GOI_PHA=1` đóng gói NGUYÊN VĂN mục thư viện (điều app làm trước lát 2 — không có gói nào khác
 * ngoài đường tuyệt đối) ⇒ phép «không còn đường máy A» của K và H đỏ.
 * `MAU_PHANTRAM_PHA=1` chép bằng argv TRƯỚC 25/09 (không ép `image2` dùng đường nguyên văn) ⇒ hai phép
 * «tên/thư mục có `%`» của H đỏ: ảnh `logo%03d.png` cạnh `logo000.png` bị chép NHẦM hàng xóm, và thư mục
 * gói chứa `%03d` làm FFmpeg ghi vào `…000/` không có thật.
 * Phép «ảnh không đọc được ⇒ thoát khác 0» mang đối chứng ngay trong lượt: CÙNG argv bỏ `-xerror` thoát 0.
 *
 * Chạy: npm run check:cut:mau
 */
import { execFile } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

import {
  cacNhacCuaMau,
  cacOChu,
  cacOCuaMau,
  danhDauMau,
  beNgangKhung720,
  docGoiMau,
  docOTrong,
  docThuVienMau,
  doiDuongTaiNguyen,
  dongGoiMau,
  DUOI_GOI_MAU,
  giuCuoiCuaMau,
  hopToiDaChoLop,
  tenMauKhongTrung,
  tenTepAnToan,
  vuaChuDaThay,
  type GoiMau,
  lapMau,
  lyDoChan,
  taiNguyenCuaMau,
  thayOChu,
  themMau,
  THU_VIEN_MAU_RONG,
  trungTenMau,
  xoaMau,
  type DienMau,
  type DienO,
} from '../../src/cut/core/mauDung';
import { buildProjectDocument, parseProjectDocument, type FastCutProject } from '../../src/cut/services/projectSchema';
import { buildExportPlan, toCutTasks, type ExportSourceEntry } from '../../src/cut/services/mediaExportService';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { DEFAULT_RENDER_SETTINGS, type ProbeResult } from '../../src/cut/core/types';
import { rateCuaClip } from '../../src/cut/core/tocDo';
import { exactTimelineDuration } from '../../src/cut/core/segmentQueries';
import { chuanGiuKhung, giayGiuCuoi } from '../../src/cut/core/giuKhung';
import { coChuDinh } from '../../src/cut/core/coChu';
import { boTriChuCua, captionLines, hopRongKhiBat } from '../../src/cut/components/overlayStage';
import { argvChepTaiNguyen } from '../../src/cut/engine/chepTaiNguyen';
import { tracksMacDinh } from '../../src/cut/core/track';
import type { MusicTrack, OverlayItem, VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const PHA = process.env.MAU_DUNG_PHA === '1';
const PHA_GIU = process.env.MAU_GIU_PHA === '1';
/** Chọn «Giữ khung cuối» — bản phá bỏ trường (mã lát 1 không biết nó) ⇒ khối I phải đỏ. */
const voiGiu = (d: DienMau): DienMau => (PHA_GIU ? { ...d, khiNgan: undefined } : { ...d, khiNgan: 'giuKhung' });
const PHA_CHU = process.env.MAU_CHU_PHA === '1';
const PHA_GOI = process.env.MAU_GOI_PHA === '1';
/** argv chép TRƯỚC 25/09 — `image2` đọc `%03d` trong đường như khuôn dãy số. Bản phá + đối chứng dương. */
const argvChepCu = (tu: string, toi: string): string[] =>
  ['-hide_banner', '-nostdin', '-y', '-i', tu, '-map', '0:v?', '-map', '0:a?', '-c', 'copy', '-map_metadata', '0', toi];
const argvChep = process.env.MAU_PHANTRAM_PHA === '1' ? argvChepCu : argvChepTaiNguyen;
/** Số đo chữ của một lớp — CÙNG lambda `taoDuAnTuMau` truyền (thước chung; không canvas ⇒ ước lượng). */
const doChuLop = (ov: OverlayItem) => ({ rong: hopRongKhiBat(ov), soDong: captionLines(ov.text).length });
/** Bước «chữ thay vừa khung» như `taoDuAnTuMau` — bản phá bỏ bước ấy (mã trước lát 2). */
const vuaChu = (mau: FastCutProject, doc: FastCutProject) => (PHA_CHU ? { doc, lop: [] as string[] } : vuaChuDaThay(mau, doc, doChuLop));
/** Đóng gói như `xuatMauRaThuMuc` — bản phá chở NGUYÊN VĂN tài liệu thư viện (đường tuyệt đối máy A). */
const dongGoi = (mau: FastCutProject, ten: string): { goi: GoiMau; chep: { tu: string; toi: string }[] } => {
  const kq = dongGoiMau(mau, ten, '2026-09-24T00:00:00.000Z');
  return PHA_GOI ? { goi: { ...kq.goi, duAn: JSON.stringify(mau) }, chep: kq.chep } : kq;
};

let soPhep = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

/** Bản «phá cố ý»: mô hình Concat (mọi clip của ô đọc từ giây 0 của file mới) — phải làm C/D/H đỏ. */
function lapMauPha(mau: FastCutProject, dien: DienMau): FastCutProject {
  const kq = lapMau(mau, dien).doc;
  const cacO = new Set(cacOCuaMau(mau).map((o) => o.nguonId));
  const idChinh = mau.sources[0]?.id;
  return {
    ...kq,
    segments: kq.segments.map((s) => (!s.isSource && cacO.has(s.sourceId ?? idChinh ?? '')
      ? { ...s, startTime: 0, endTime: s.endTime - s.startTime }
      : s)),
  };
}
const lap = (mau: FastCutProject, dien: DienMau): FastCutProject => (PHA ? lapMauPha(mau, dien) : lapMau(mau, dien).doc);

/* ================================================================================================
 * DỰ ÁN MẪU THẬT-GIẢ — bốn nguồn (ba ô + một intro studio), nhiều tính năng đổi byte file ra
 * ============================================================================================== */

const seg = (p: Partial<VideoSegment> & Pick<VideoSegment, 'id' | 'startTime' | 'endTime' | 'timelineStart'>): VideoSegment => ({
  tag: p.id, isRetained: true, overlayIds: [], musicIds: [], ...p,
});
const probeOf = (dur: number, w = 1080, h = 1920): ProbeResult => ({
  durationSec: dur, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 1, streams: [],
  video: { index: 0, codecType: 'video', codecName: 'h264', width: w, height: h, fps: 30 },
  audio: { index: 1, codecType: 'audio', codecName: 'aac', channels: 2, sampleRate: 48000 },
});

function duAnGoc(): FastCutProject {
  const segments: VideoSegment[] = [
    seg({ id: 'c0', sourceId: 'S4', startTime: 0, endTime: 3, timelineStart: 0, cutMode: 'precise' }),
    // Nguồn CHÍNH (không sourceId) — hai clip trong một nhóm gộp có chuyển cảnh, clip sau 2×.
    seg({ id: 'c1', startTime: 12.5, endTime: 16, timelineStart: 3, mergeGroupId: 'g1', chuyenCanhRa: { kieu: 'fade', giay: 0.5 } }),
    seg({ id: 'c2', startTime: 20, endTime: 22.4, timelineStart: 6.5, mergeGroupId: 'g1', tocDo: { rate: 2, giuCaoDo: true } }),
    // Nguồn B — clip có phụ đề, tiếng đã tách, fade hình; clip thứ hai xa hơn trong file.
    seg({ id: 'c3', sourceId: 'S2', startTime: 4, endTime: 9, timelineStart: 7.7, hinhVao: 0.3, tiengTachSang: 'm-tach',
      musicIds: ['m-tach'], overlayIds: ['t3'], subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'Chào mọi người' }] } }),
    seg({ id: 'c4', sourceId: 'S3', startTime: 0, endTime: 4, timelineStart: 12.7, cutMode: 'precise', overlayIds: ['t2'] }),
    seg({ id: 'c5', sourceId: 'S2', startTime: 30, endTime: 31.5, timelineStart: 16.7, khuOn: 'vua' }),
  ];
  const musicTracks: MusicTrack[] = [
    { id: 'm-bed', title: 'Bai cuoi', audioUrl: '', startTime: 0, duration: 18.2, volume: 0.8, isMuted: false,
      sourcePath: '/music/bed.m4a', sourceDurationSec: 200, bpm: 120, nhip: [0.5, 1, 1.5] },
    { id: 'm-tach', title: 'Clip 03 · AUDIO', audioUrl: '', startTime: 7.7, duration: 5, volume: 1, isMuted: false,
      sourcePath: '/m/b.mov', sourceOffsetSec: 4, sourceDurationSec: 40, bpm: 90, nhip: [1] },
  ];
  const overlays: OverlayItem[] = [
    { id: 't1', type: 'text', text: '{{Tên cô dâu}} & {{Tên chú rể}}', startTime: 0, duration: 3, positionX: 50, positionY: 80, opacity: 1 },
    { id: 't2', type: 'text', text: '{{ Ngày cưới }} · {{Địa điểm}}', startTime: 13, duration: 3, positionX: 50, positionY: 85, opacity: 1 },
    { id: 't3', type: 'text', text: 'SKY Studio', startTime: 7.7, duration: 2, positionX: 50, positionY: 10, opacity: 1 },
    { id: 'b1', type: 'video', sourcePath: '/m/a.mp4', sourceInSec: 25, startTime: 3.5, duration: 2, positionX: 70, positionY: 30, opacity: 1 },
    { id: 'logo', type: 'image', sourcePath: '/studio/logo.png', startTime: 0, duration: 18.2, positionX: 90, positionY: 8, opacity: 0.9 },
  ];
  // Clip ôm lớp phủ nó sở hữu (c1 ôm t1 + b1 + logo) — đúng khuôn liên kết của store.
  segments[1] = { ...segments[1], overlayIds: ['t1', 'b1', 'logo'], musicIds: ['m-bed'] };
  return {
    format: 'fastcut-project',
    version: 4,
    savedAt: '2026-09-24T00:00:00.000Z',
    appVersion: 'x',
    sources: [
      { id: 'S1', path: '/m/a.mp4', name: 'a.mp4', sizeBytes: 100 },
      { id: 'S2', path: '/m/b.mov', name: 'b.mov', sizeBytes: 200 },
      { id: 'S3', path: '/m/anh-clip.mp4', name: 'anh-clip.mp4', sizeBytes: 300 },
      { id: 'S4', path: '/studio/intro.mp4', name: 'intro.mp4', sizeBytes: 400 },
    ],
    csvFileName: '',
    segments,
    overlays,
    musicTracks,
    tracks: tracksMacDinh(),
    cutSettings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/Users/boss/khach-A/clips' },
    autoSnapping: true,
    mainTrackMagnet: false,
    previewFraming: '9:16',
  } as FastCutProject;
}

const CHU = { 'Tên cô dâu': 'Lan', 'Tên chú rể': 'Minh', 'Ngày cưới': '24/09/2026', 'Địa điểm': 'Hà Nội' };
/** Dự án gốc với chữ đã điền tay — thứ IDENTITY phải khớp. */
function duAnGocDaDien(): FastCutProject {
  const d = duAnGoc();
  return { ...d, overlays: d.overlays.map((o) => (o.text ? { ...o, text: thayOChu(o.text, CHU) } : o)) };
}

const O_DA_CHON = [
  { nguonId: 'S1', ten: 'Clip cổng', khung: { width: 1080, height: 1920, fps: 30 } },
  { nguonId: 'S2', ten: 'Clip trao nhẫn' },
  { nguonId: 'S3', ten: 'Ảnh cô dâu', khung: { width: 1080, height: 1920, fps: 30 } },
];

function mauQuaJson(): FastCutProject {
  return parseProjectDocument(JSON.stringify(danhDauMau(duAnGoc(), O_DA_CHON)));
}

/* ================================================================================================
 * A · SCHEMA
 * ============================================================================================== */
console.log('\n─── A · schema: cờ ô là trường tuỳ chọn');
{
  const cu = duAnGoc();
  const cuJson = JSON.stringify(cu);
  const parsed = parseProjectDocument(cuJson);
  check('file không cờ ô ⇒ parse không đẻ khoá `oTrong` nào', parsed.sources.every((s) => !('oTrong' in s)),
    JSON.stringify(parsed.sources));
  check('file không cờ ô ⇒ bốn nguồn parse ra đúng bốn khoá cũ (id/path/name/sizeBytes)',
    parsed.sources.every((s) => Object.keys(s).join(',') === 'id,path,name,sizeBytes'));
  const snap = {
    sourceRef: null,
    sources: cu.sources.map((s) => ({ id: s.id, ref: { path: s.path, name: s.name, sizeBytes: s.sizeBytes }, probe: null, url: null })),
    csvFileName: '', segments: cu.segments, overlays: cu.overlays, musicTracks: cu.musicTracks, tracks: cu.tracks,
    cutSettings: cu.cutSettings, autoSnapping: true, mainTrackMagnet: false, previewFraming: '9:16' as const,
  };
  const built = buildProjectDocument(snap as never);
  check('buildProjectDocument (store) không bao giờ ghi `oTrong`', JSON.stringify(built.sources).indexOf('oTrong') < 0);
  const mau = mauQuaJson();
  check('mẫu đi một vòng JSON giữ ba ô, intro không phải ô',
    mau.sources.filter((s) => s.oTrong).map((s) => s.id).join(',') === 'S1,S2,S3' && !mau.sources[3].oTrong);
  check('khung của ô qua được vòng JSON', mau.sources[0].oTrong?.khung?.width === 1080 && !mau.sources[1].oTrong?.khung);
  check('cờ rác ⇒ vắng (tên rỗng · tên số · mảng · null)',
    [{ ten: '' }, { ten: 5 }, [], null, 'x', { ten: '   ' }].every((r) => docOTrong(r) === null));
  check('khung rác bị bỏ, tên còn', JSON.stringify(docOTrong({ ten: ' Ô 1 ', khung: { width: -1, height: 9, fps: 30 } })) === '{"ten":"Ô 1"}');
  const hongMau = JSON.parse(JSON.stringify(danhDauMau(duAnGoc(), O_DA_CHON)));
  hongMau.sources[1].oTrong = { ten: 42 };
  check('một cờ hỏng không kéo cả file xuống (parse vẫn mở, ô ấy thành nguồn thường)',
    parseProjectDocument(JSON.stringify(hongMau)).sources.filter((s) => s.oTrong).length === 2);
}

/* ================================================================================================
 * B · Ô · Ô CHỮ · NHẠC
 * ============================================================================================== */
console.log('\n─── B · ô, ô chữ, nhạc nền');
{
  const mau = mauQuaJson();
  const o = cacOCuaMau(mau);
  check('ba ô, xếp theo lần xuất hiện đầu trên timeline (S1 ở 3 s · S2 ở 7,7 s · S3 ở 12,7 s)',
    o.map((x) => `${x.thu}:${x.nguonId}`).join(' ') === '1:S1 2:S2 3:S3', o.map((x) => x.nguonId).join());
  const s1 = o[0];
  check('ô S1: đoạn cần gồm hai clip + B-roll lấy từ chính file (12,5 → 27)', s1.canTu === 12.5 && s1.canDen === 27 && s1.doDaiCan === 14.5,
    `${s1.canTu}→${s1.canDen}`);
  const s2 = o[1];
  check('ô S2: đoạn cần gồm hai clip + dải tiếng đã tách (4 → 31,5)', s2.canTu === 4 && s2.canDen === 31.5 && s2.soClip === 2,
    `${s2.canTu}→${s2.canDen} · ${s2.soClip}`);
  check('ô S3 (ảnh): 0 → 4 s', o[2].doDaiCan === 4);
  check('clip của nguồn chính KHÔNG mang sourceId vẫn tính vào ô S1', s1.soClip === 2);
  check('bốn ô chữ, không trùng, bỏ khoảng trắng hai đầu',
    cacOChu(mau).join('|') === 'Tên cô dâu|Tên chú rể|Ngày cưới|Địa điểm', cacOChu(mau).join('|'));
  check('thayOChu: tên không có giá trị giữ nguyên (không nuốt chữ)',
    thayOChu('{{A}} và {{ B }}', { A: 'x' }) === 'x và {{ B }}');
  check('thayOChu: không thoát ký tự (chữ vẽ PNG, không qua drawtext)',
    thayOChu('{{A}}', { A: "O'Neil: 100% \\ {x}" }) === "O'Neil: 100% \\ {x}");
  const nhac = cacNhacCuaMau(mau);
  const tn = taiNguyenCuaMau(mau);
  check('tài nguyên thiết kế = intro (nguồn không phải ô) + logo + nhạc nền; KHÔNG gồm B-roll/dải tiếng đi theo ô',
    tn.map((x) => `${x.loai}:${x.id}`).join() === 'nguon:S4,lop:logo,nhac:m-bed', tn.map((x) => `${x.loai}:${x.id}`).join());
  check('mẫu không ô nào ⇒ mọi file là tài nguyên, MỖI ĐƯỜNG MỘT LẦN (4 nguồn + logo + nhạc nền; B-roll và dải tiếng tách trùng đường nguồn)',
    taiNguyenCuaMau(duAnGoc()).length === 6, String(taiNguyenCuaMau(duAnGoc()).length));
  check('nhạc nền = đúng bài Boss chọn; dải tiếng tách từ tư liệu KHÔNG phải nhạc nền',
    nhac.length === 1 && nhac[0].musicId === 'm-bed' && Math.abs(nhac[0].doDaiCan - 18.2) < 1e-9);
}

/* ================================================================================================
 * C · IDENTITY
 * ============================================================================================== */
const dienCu = (mau: FastCutProject, diemVaoCu = true): DienMau => ({
  o: Object.fromEntries(cacOCuaMau(mau).map((o) => [o.nguonId, {
    duong: o.duongMau, ten: o.tenFileMau, sizeBytes: mau.sources.find((s) => s.id === o.nguonId)!.sizeBytes,
    doDai: 40, ...(diemVaoCu ? { diemVao: o.canTu } : {}),
  } satisfies DienO])),
  chu: CHU,
});

function nguonXuat(doc: FastCutProject, dai: Record<string, number> = {}): ExportSourceEntry[] {
  return doc.sources.map((s) => ({ id: s.id, ref: { path: s.path, name: s.name, sizeBytes: s.sizeBytes }, probe: probeOf(dai[s.id] ?? 40) }));
}
function keHoach(doc: FastCutProject, dai: Record<string, number> = {}) {
  const plan = buildExportPlan({
    segments: doc.segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/out' },
    sourceName: doc.sources[0].name,
    sourceDurationSec: dai[doc.sources[0].id] ?? 40,
    addIns: { overlays: doc.overlays, musicTracks: doc.musicTracks },
    sources: nguonXuat(doc, dai),
  });
  return toCutTasks(plan);
}
function argvCua(doc: FastCutProject, dai: Record<string, number> = {}): string[] {
  return keHoach(doc, dai).filter((t) => !t.pieces).map((t) => buildCutArgs({
    inputPath: t.inputPath ?? doc.sources[0].path,
    outputPath: `/out/${t.outputName}`,
    start: t.start, end: t.end, mode: t.mode,
    settings: DEFAULT_RENDER_SETTINGS,
    probe: t.probe ?? probeOf(40),
    addIns: t.addIns ?? null,
  }).join(' '));
}

console.log('\n─── C · IDENTITY: tạo lại với CHÍNH tư liệu cũ ⇒ trùng từng byte');
{
  const goc = duAnGocDaDien();
  const mau = mauQuaJson();
  const moi = lap(mau, dienCu(mau));
  const tGoc = JSON.stringify(keHoach(goc));
  const tMoi = JSON.stringify(keHoach(moi));
  check(`kế hoạch xuất (${keHoach(goc).length} task, gồm nhóm gộp + phụ đề + tiếng tách) trùng từng byte`, tGoc === tMoi,
    `${tGoc.length} vs ${tMoi.length}`);
  const aGoc = argvCua(goc);
  const aMoi = argvCua(moi);
  check(`argv FFmpeg ${aGoc.length} clip rời trùng từng byte`, aGoc.length >= 3 && aGoc.join('\n') === aMoi.join('\n'),
    aGoc.find((a, i) => a !== aMoi[i]) ?? '');
  /* So với dự án gốc ĐÃ ĐI QUA bộ đọc (bộ đọc chuẩn hoá vài trường — `bienDoi` rỗng, `tiengTachSang` suy lại):
     mẫu cũng đi qua bộ đọc, nên phép so công bằng là parse ↔ parse. */
  const gocDoc = parseProjectDocument(JSON.stringify(goc));
  const khac = (['segments', 'overlays', 'musicTracks'] as const).flatMap((k) =>
    (gocDoc[k] as { id: string }[]).filter((x, i) => JSON.stringify(x) !== JSON.stringify((moi[k] as { id: string }[])[i]))
      .map((x) => `${k}:${x.id} ${JSON.stringify(x)} ≠ ${JSON.stringify((moi[k] as { id: string }[]).find((y) => y.id === x.id))}`));
  check('tài liệu lấp: segments/overlays/musicTracks trùng dự án gốc (chữ đã điền) từng byte JSON', khac.length === 0, khac[0] ?? '');
  check('tài liệu lấp KHÔNG còn cờ ô nào', moi.sources.every((s) => !('oTrong' in s)));
  check('tài liệu lấp KHÔNG mang thư mục xuất của khách trước', moi.cutSettings.outputDir === '');
  const vong = parseProjectDocument(JSON.stringify(moi));
  check('tài liệu lấp là file dự án hợp lệ (parse lại trùng kế hoạch)', JSON.stringify(keHoach(vong)) === tGoc);

  // ĐỐI CHỨNG DƯƠNG: điểm vào về 0 (mô hình Concat cho cả cụm) ⇒ phải lệch.
  const ve0 = lapMau(mau, dienCu(mau, false)).doc;
  const a0 = argvCua(ve0);
  check('đối chứng dương: điểm vào về 0 ⇒ argv LỆCH (bàn so thấy được khác biệt)', a0.join('\n') !== aGoc.join('\n'));
  const c5 = ve0.segments.find((s) => s.id === 'c5')!;
  check('điểm vào 0 dời CẢ CỤM của ô: c3 4→0 thì c5 30→26 (giữ khoảng tương đối)',
    ve0.segments.find((s) => s.id === 'c3')!.startTime === 0 && c5.startTime === 26 && c5.endTime === 27.5,
    `${c5.startTime}→${c5.endTime}`);
}

/* ================================================================================================
 * D · GIỮ NHỊP — ba bộ tư liệu
 * ============================================================================================== */
const FPS = 30;
function mocCat(doc: FastCutProject): number[] {
  return doc.segments
    .filter((s) => !s.isSource)
    .flatMap((s) => [s.timelineStart, s.timelineStart + (s.endTime - s.startTime) / rateCuaClip(s)])
    .map((x) => Math.round(x * FPS * 1000) / 1000);
}
console.log('\n─── D · giữ nhịp: ba bộ tư liệu ⇒ mốc cắt lệch 0 khung');
{
  const mau = mauQuaJson();
  const mocMau = mocCat(mau);
  const boTuLieu: Array<Record<string, { doDai: number; diemVao?: number }>> = [
    { S1: { doDai: 15 }, S2: { doDai: 28 }, S3: { doDai: 4.1 } },
    { S1: { doDai: 60, diemVao: 20 }, S2: { doDai: 90, diemVao: 3.2 }, S3: { doDai: 5 } },
    { S1: { doDai: 14.5 }, S2: { doDai: 27.5 }, S3: { doDai: 4 } },
  ];
  boTuLieu.forEach((bo, i) => {
    const dien: DienMau = {
      o: Object.fromEntries(Object.entries(bo).map(([id, v]) => [id, { duong: `/khach${i}/${id}.mp4`, ten: `${id}.mp4`, sizeBytes: 1, ...v }])),
      chu: CHU,
    };
    const ra = lap(mau, dien);
    const moc = mocCat(ra);
    const lech = Math.max(...moc.map((m, k) => Math.abs(m - mocMau[k])));
    check(`bộ ${i + 1}: ${moc.length / 2} clip, mốc cắt lệch ${lech} khung`, lech === 0);
    // Mọi clip của ô đọc TRONG tư liệu mới.
    const vuot = ra.segments.filter((s) => !s.isSource && s.sourceId !== 'S4' && s.endTime > (bo[s.sourceId ?? 'S1'].doDai + 1e-9) );
    check(`bộ ${i + 1}: không clip nào đọc quá đuôi tư liệu mới`, vuot.length === 0, vuot.map((s) => s.id).join());
  });
  // ĐỐI CHỨNG DƯƠNG: lấp «ngây thơ» đặt lại độ dài clip theo tư liệu ⇒ mốc lệch.
  const ngayTho = { ...mau, segments: mau.segments.map((s) => (s.sourceId === 'S2' ? { ...s, startTime: 0, endTime: 28 } : s)) };
  const lechNT = Math.max(...mocCat(ngayTho).map((m, k) => Math.abs(m - mocMau[k])));
  check(`đối chứng dương: lấp đặt lại độ dài ô ⇒ mốc lệch ${lechNT} khung (> 0)`, lechNT > 0);
}

/* ================================================================================================
 * E · CHẶN
 * ============================================================================================== */
console.log('\n─── E · chặn (lát 1): ô ngắn hơn tư liệu cần ⇒ không tạo');
{
  const mau = mauQuaJson();
  const du: DienMau = {
    o: { S1: { duong: '/n/1.mp4', ten: '1.mp4', sizeBytes: 1, doDai: 20 }, S2: { duong: '/n/2.mp4', ten: '2.mp4', sizeBytes: 1, doDai: 30 },
      S3: { duong: '/n/3.mp4', ten: '3.mp4', sizeBytes: 1, doDai: 4 } },
    chu: CHU,
  };
  check('đủ ô, đủ chữ, đủ dài ⇒ không lý do chặn', lyDoChan(mau, du).length === 0, JSON.stringify(lyDoChan(mau, du)));
  const ngan = lyDoChan(mau, du).length === 0 ? lyDoChan(mau, { ...du, o: { ...du.o, S2: { ...du.o.S2!, doDai: 27 } } }) : [];
  check('tư liệu ngắn hơn ô ⇒ chặn với SỐ ĐÚNG (cần 27,5 · có 27)',
    ngan.length === 1 && ngan[0].loai === 'ngan' && ngan[0].can === 27.5 && ngan[0].co === 27, JSON.stringify(ngan));
  const vao = lyDoChan(mau, { ...du, o: { ...du.o, S1: { ...du.o.S1!, diemVao: 6 } } });
  check('điểm vào tính vào độ dài cần (6 + 14,5 > 20) ⇒ chặn', vao.length === 1 && vao[0].loai === 'ngan' && vao[0].can === 20.5);
  const thieu = lyDoChan(mau, { ...du, o: { S1: du.o.S1 } });
  check('thiếu hai ô ⇒ hai lý do «thieuO», theo thứ tự ô', thieu.map((l) => l.loai + ':' + ('ten' in l ? l.ten : '')).join('|') === 'thieuO:Clip trao nhẫn|thieuO:Ảnh cô dâu');
  const chuaDo = lyDoChan(mau, { ...du, o: { ...du.o, S3: { ...du.o.S3!, doDai: null } } });
  check('probe hỏng ⇒ «chuaDo» (không đoán độ dài)', chuaDo.length === 1 && chuaDo[0].loai === 'chuaDo');
  const trong = lyDoChan(mau, { ...du, chu: { ...CHU, 'Địa điểm': '   ' } });
  check('ô chữ chỉ có khoảng trắng ⇒ chặn', trong.length === 1 && trong[0].loai === 'thieuChu' && trong[0].khoa === 'Địa điểm');
  const nhacNgan = lyDoChan(mau, { ...du, nhac: { 'm-bed': { duong: '/music/khac.mp3', ten: 'khac.mp3', doDai: 12 } } });
  check('bài thay ngắn hơn dải nhạc (12 < 18,2) ⇒ chặn', nhacNgan.length === 1 && nhacNgan[0].loai === 'nhacNgan');
  let nem = false;
  try { lapMau(mau, { ...du, o: {} }); } catch { nem = true; }
  check('lapMau NÉM khi còn lý do chặn (không bao giờ tạo nửa dự án)', nem);
}

/* ================================================================================================
 * F · CHI TIẾT LẤP
 * ============================================================================================== */
console.log('\n─── F · chi tiết lấp');
{
  const mau = mauQuaJson();
  const dien: DienMau = {
    o: {
      S1: { duong: '/n/1.mp4', ten: '1.mp4', sizeBytes: 11, doDai: 20 },
      // Ô S2 (có dải tiếng tách) lấp bằng ẢNH ⇒ clip ảnh không tiếng.
      S2: { duong: '/cfg/anh-clip/clip-x.mp4', ten: 'clip-x.mp4', sizeBytes: 22, doDai: 27.6, laClipAnh: true },
      S3: { duong: '/n/3.mp4', ten: '3.mp4', sizeBytes: 33, doDai: 9, diemVao: 2 },
    },
    chu: { ...CHU, 'Tên cô dâu': '  Lan  ' },
    nhac: { 'm-bed': { duong: '/music/moi.mp3', ten: 'Bai moi.mp3', doDai: 240 } },
  };
  const { doc, boDaiTieng } = lapMau(mau, dien);
  const c3 = doc.segments.find((s) => s.id === 'c3')!;
  check('ô lấp bằng ẢNH: dải tiếng tách bị bỏ và báo ra', boDaiTieng.join() === 'm-tach' && !doc.musicTracks.some((m) => m.id === 'm-tach'));
  check('… và clip gỡ liên kết (không `tiengTachSang`, `musicIds` sạch)', !('tiengTachSang' in c3) && !c3.musicIds?.includes('m-tach'));
  check('… clip ảnh ghim cắt chính xác (clip chưa ghim)', c3.cutMode === 'precise' && doc.segments.find((s) => s.id === 'c5')!.cutMode === 'precise');
  check('phụ đề nghe từ tư liệu cũ bị bỏ khi file đổi', !('subtitles' in c3));
  check('clip ô S3 dời tới điểm vào 2 (0→4 thành 2→6), clip đã ghim giữ nguyên',
    doc.segments.find((s) => s.id === 'c4')!.startTime === 2 && doc.segments.find((s) => s.id === 'c4')!.cutMode === 'precise');
  check('B-roll lấy từ tư liệu S1 đi theo ô (đường mới, 25 → 12,5)',
    doc.overlays.find((o) => o.id === 'b1')!.sourcePath === '/n/1.mp4' && doc.overlays.find((o) => o.id === 'b1')!.sourceInSec === 12.5);
  check('logo (tài nguyên mẫu) và nguồn intro không đổi', doc.overlays.find((o) => o.id === 'logo')!.sourcePath === '/studio/logo.png'
    && doc.sources[3].path === '/studio/intro.mp4');
  check('chữ điền bỏ khoảng trắng hai đầu', doc.overlays.find((o) => o.id === 't1')!.text === 'Lan & Minh');
  check('lớp chữ không có ô chữ giữ NGUYÊN object (không đẻ bản sao)', doc.overlays.find((o) => o.id === 't3') === mau.overlays.find((o) => o.id === 't3'));
  const bed = doc.musicTracks.find((m) => m.id === 'm-bed')!;
  check('nhạc nền thay bài: đường + tên mới, bỏ nhịp của bài cũ, đọc từ đầu bài',
    bed.sourcePath === '/music/moi.mp3' && bed.title === 'Bai moi' && bed.bpm === undefined && bed.nhip === undefined
      && !('sourceOffsetSec' in bed) && bed.sourceDurationSec === 240 && bed.startTime === 0 && bed.duration === 18.2);
  // Dải tiếng theo ô (lấp bằng VIDEO) dời cùng độ dời, bỏ nhịp cũ.
  const doc2 = lapMau(mau, { ...dien, o: { ...dien.o, S2: { duong: '/n/2.mp4', ten: '2.mp4', sizeBytes: 1, doDai: 30, diemVao: 1 } } }).doc;
  const tach = doc2.musicTracks.find((m) => m.id === 'm-tach')!;
  check('dải tiếng tách theo ô video: đường mới, offset 4 → 1 (cùng độ dời clip), bỏ nhịp, dài theo file mới',
    tach.sourcePath === '/n/2.mp4' && tach.sourceOffsetSec === 1 && tach.bpm === undefined && tach.sourceDurationSec === 30,
    JSON.stringify(tach));
  check('… và clip c3 vẫn cầm dải ấy', doc2.segments.find((s) => s.id === 'c3')!.tiengTachSang === 'm-tach');
  check('danhDauMau xoá thư mục xuất, không đụng dự án gốc', danhDauMau(duAnGoc(), O_DA_CHON).cutSettings.outputDir === ''
    && duAnGoc().cutSettings.outputDir === '/Users/boss/khach-A/clips');
  check('nguồn tên ô rỗng không thành ô', !danhDauMau(duAnGoc(), [{ nguonId: 'S1', ten: '  ' }]).sources[0].oTrong);
}

/* ================================================================================================
 * I · LÁT 2 — tư liệu ngắn hơn ô ⇒ «Giữ khung cuối»
 * ============================================================================================== */
console.log('\n─── I · lát 2: tư liệu ngắn hơn ô ⇒ giữ khung cuối (HM-FC-07)');
{
  const mau = mauQuaJson();
  const du: DienMau = {
    o: { S1: { duong: '/n/1.mp4', ten: '1.mp4', sizeBytes: 1, doDai: 20 }, S2: { duong: '/n/2.mp4', ten: '2.mp4', sizeBytes: 1, doDai: 30 },
      S3: { duong: '/n/3.mp4', ten: '3.mp4', sizeBytes: 1, doDai: 4 } },
    chu: CHU,
  };
  const ngan = (id: string, v: Partial<DienO>): DienMau => ({ ...du, o: { ...du.o, [id]: { ...du.o[id]!, ...v } } });
  /** Mốc cắt trên thước ĐỌC BỀ DÀI THẬT (gồm phần giữ) — `mocCat` của khối D không biết giữ khung. */
  const mocThat = (doc: FastCutProject) => doc.segments.filter((x) => !x.isSource)
    .flatMap((x) => [x.timelineStart, x.timelineStart + exactTimelineDuration(x)])
    .map((x) => Math.round(x * FPS * 1000) / 1000);
  const segCua = (doc: FastCutProject, id: string) => doc.segments.find((x) => x.id === id)!;

  // IDENTITY: chọn giữ mà KHÔNG ô nào ngắn ⇒ tài liệu trùng từng byte bản không chọn.
  const khongChon = lapMau(mau, du);
  const coChon = lapMau(mau, { ...du, khiNgan: 'giuKhung' });
  check('chọn «Giữ khung cuối» mà không ô nào ngắn ⇒ tài liệu trùng từng byte, không clip nào giữ',
    JSON.stringify({ ...coChon.doc, savedAt: '' }) === JSON.stringify({ ...khongChon.doc, savedAt: '' }) && coChon.giuCuoi.length === 0);
  check('`khiNgan` vắng ⇒ ô ngắn vẫn CHẶN như lát 1 (lý do «ngan»)',
    lyDoChan(mau, ngan('S2', { doDai: 27 })).map((l) => l.loai).join() === 'ngan');

  // Ô S2 ngắn 0,5 s: c5 (30→31,5 dời −4 ⇒ 26→27,5) đọc quá đuôi 27.
  const d27 = voiGiu(ngan('S2', { doDai: 27 }));
  const l27 = lyDoChan(mau, d27);
  check('giữ khung: ô S2 ngắn 0,5 s ⇒ hết lý do chặn', l27.length === 0, JSON.stringify(l27));
  if (l27.length === 0) {
    const kq = lapMau(mau, d27);
    const c5 = segCua(kq.doc, 'c5');
    check('c5 cắt ở đuôi file (26 → 27) + giữ cuối 0,5 s',
      c5.startTime === 26 && Math.abs(c5.endTime - 27) < 1e-9 && c5.giuKhung?.cuoi === 0.5 && c5.giuKhung?.dau === undefined,
      JSON.stringify({ s: c5.startTime, e: c5.endTime, g: c5.giuKhung }));
    check('bề dài c5 trên thước KHÔNG đổi (1,5 s)', Math.abs(exactTimelineDuration(c5) - 1.5) < 1e-9, String(exactTimelineDuration(c5)));
    check('c3 (không quá đuôi) không giữ gì; kết quả kể đúng một clip giữ', !segCua(kq.doc, 'c3').giuKhung && kq.giuCuoi.join() === 'c5');
    check('giuCuoiCuaMau nói ô S2 giữ 0,5 s (dòng của ô đọc số này)', giuCuoiCuaMau(mau, d27).get('S2') === 0.5 && giuCuoiCuaMau(mau, d27).size === 1);
    const lech = Math.max(...mocThat(kq.doc).map((m, k) => Math.abs(m - mocThat(mau)[k])));
    check(`mốc cắt (bề dài gồm phần giữ) lệch ${lech} khung so với mẫu`, lech === 0);
    // ĐỐI CHỨNG DƯƠNG: kẹp đuôi mà KHÔNG giữ ⇒ clip hụt 0,5 s ⇒ mốc lệch.
    const kep = { ...kq.doc, segments: kq.doc.segments.map((x) => (x.id === 'c5' ? { ...x, giuKhung: undefined } : x)) };
    const lechKep = Math.max(...mocThat(kep).map((m, k) => Math.abs(m - mocThat(mau)[k])));
    check(`đối chứng dương: kẹp đuôi không giữ ⇒ mốc lệch ${lechKep} khung (> 0)`, lechKep > 0);
    // Một vòng file dự án + kế hoạch xuất.
    const vong = parseProjectDocument(JSON.stringify(kq.doc));
    const t5 = keHoach(vong, { S2: 27 }).find((x) => x.id === 'c5');
    check('đi một vòng file dự án giữ `giuKhung`; task c5 mang giữ khung, cắt 26 → 27',
      segCua(vong, 'c5').giuKhung?.cuoi === 0.5 && t5?.addIns?.giuKhung?.cuoi === 0.5 && t5.start === 26 && Math.abs(t5.end - 27) < 1e-9,
      JSON.stringify(t5 && { s: t5.start, e: t5.end, g: t5.addIns?.giuKhung }));
  }
  check('trong dung sai 1 ms (27,4995) ⇒ không giữ gì', lapMau(mau, voiGiu(ngan('S2', { doDai: 27.4995 }))).giuCuoi.length === 0);

  // Tốc độ 2×: c2 (20→22,4, 2×) của ô S1; bỏ B-roll b1 (đọc 25→27) để ô chỉ còn clip.
  const khongBroll: FastCutProject = { ...mau, overlays: mau.overlays.filter((o) => o.id !== 'b1') };
  const d95 = voiGiu(ngan('S1', { doDai: 9.5 }));
  const l95 = lyDoChan(khongBroll, d95);
  if (l95.length === 0) {
    const c2 = segCua(lapMau(khongBroll, d95).doc, 'c2');
    check('clip 2×: thiếu 0,4 s nguồn = 0,2 s thước ⇒ giữ 0,2 s, cắt 7,5 → 9,5, bề dài 1,2 s giữ nguyên',
      c2.giuKhung?.cuoi === 0.2 && Math.abs(c2.endTime - 9.5) < 1e-9 && Math.abs(exactTimelineDuration(c2) - 1.2) < 1e-9,
      JSON.stringify({ e: c2.endTime, g: c2.giuKhung, d: exactTimelineDuration(c2) }));
  } else check('clip 2×: ô S1 ngắn ⇒ giữ được', false, JSON.stringify(l95));

  // Giữ khung sẵn có trong mẫu: cuối cộng thêm, đầu giữ nguyên.
  const coGiu = (g: { dau?: number; cuoi?: number }): FastCutProject =>
    ({ ...mau, segments: mau.segments.map((x) => (x.id === 'c5' ? { ...x, giuKhung: g } : x)) });
  const kqCuoi = lyDoChan(coGiu({ cuoi: 1 }), d27).length === 0 ? segCua(lapMau(coGiu({ cuoi: 1 }), d27).doc, 'c5') : null;
  const kqDau = lyDoChan(coGiu({ dau: 0.4 }), d27).length === 0 ? segCua(lapMau(coGiu({ dau: 0.4 }), d27).doc, 'c5') : null;
  check('mẫu đã giữ cuối 1 s ⇒ 1,5 s; mẫu giữ đầu 0,4 s ⇒ đầu giữ nguyên + cuối 0,5 s',
    kqCuoi?.giuKhung?.cuoi === 1.5 && kqDau?.giuKhung?.dau === 0.4 && kqDau?.giuKhung?.cuoi === 0.5,
    JSON.stringify([kqCuoi?.giuKhung, kqDau?.giuKhung]));

  // Dải tiếng tách của ô cắt cùng chỗ hình bắt đầu đứng (phần giữ im tiếng).
  const chiC3: FastCutProject = { ...mau, segments: mau.segments.filter((x) => x.id !== 'c5') };
  const d6 = voiGiu(ngan('S2', { doDai: 6, diemVao: 3 }));
  if (lyDoChan(chiC3, d6).length === 0) {
    const kq = lapMau(chiC3, d6);
    const c3 = segCua(kq.doc, 'c3');
    const tach = kq.doc.musicTracks.find((m) => m.id === 'm-tach')!;
    check('dải tiếng tách: đọc 3 → 6 (dài 3 s) = đúng phần footage của c3 (5 s thước − 2 s giữ)',
      tach.sourceOffsetSec === 3 && Math.abs(tach.duration - 3) < 1e-9 && c3.giuKhung?.cuoi === 2
        && Math.abs(exactTimelineDuration(c3) - giayGiuCuoi(c3) - tach.duration) < 1e-9 && c3.tiengTachSang === 'm-tach',
      JSON.stringify({ tach: [tach.sourceOffsetSec, tach.duration], g: c3.giuKhung }));
  } else check('dải tiếng tách: ô S2 ngắn ⇒ giữ được', false, JSON.stringify(lyDoChan(chiC3, d6)));

  // Ba lý do KHÔNG giữ được — có số.
  const dai15: FastCutProject = { ...mau, segments: mau.segments.map((x) => (x.id === 'c4' ? { ...x, endTime: 15 } : x)) };
  const bien = lyDoChan(dai15, voiGiu(ngan('S3', { doDai: 5 })));
  const qua = lyDoChan(dai15, voiGiu(ngan('S3', { doDai: 4.99 })));
  check('clip phải giữ đúng 10 s ⇒ được (biên); 10,01 s ⇒ «khongGiuDuoc/quaTran» với số (cần 15, có 4,99)',
    bien.length === 0 && qua.length === 1 && qua[0].loai === 'khongGiuDuoc' && qua[0].vi === 'quaTran' && qua[0].can === 15 && qua[0].co === 4.99,
    JSON.stringify([bien, qua]));
  const ngoai = lyDoChan(mau, voiGiu(ngan('S2', { doDai: 16 })));
  check('clip bắt đầu sau đuôi file (c5 từ giây 26, file 16 s) ⇒ «ngoaiFile»',
    ngoai.length === 1 && ngoai[0].loai === 'khongGiuDuoc' && ngoai[0].vi === 'ngoaiFile', JSON.stringify(ngoai));
  const broll = lyDoChan(mau, voiGiu(ngan('S1', { doDai: 13 })));
  check('B-roll lấy từ tư liệu đọc quá đuôi (12,5 → 14,5 > 13) ⇒ «broll»',
    broll.length === 1 && broll[0].loai === 'khongGiuDuoc' && broll[0].vi === 'broll', JSON.stringify(broll));
  let nem = false;
  try { lapMau(mau, voiGiu(ngan('S2', { doDai: 16 }))); } catch { nem = true; }
  check('lapMau NÉM khi ô ngắn không giữ được', nem);

  // ĐỐI CHỨNG DƯƠNG từng lý do — bản KHÔNG chặn sẽ hỏng thế nào (vì sao mỗi cửa phải có):
  // quaTran: giữ 10,01 s bị `chuanGiuKhung` kẹp về 10 ⇒ clip hụt 0,01 s trên thước ⇒ mốc sau trôi.
  check('đối chứng quaTran: giữ 10,01 s bị kẹp về 10 (mốc sẽ trôi nếu không chặn)', chuanGiuKhung({ cuoi: 10.01 })?.cuoi === 10,
    JSON.stringify(chuanGiuKhung({ cuoi: 10.01 })));
  // ngoaiFile: c5 đọc từ giây 26 mà file chỉ 16 s ⇒ cắt ở đuôi file cho endTime < startTime (clip âm).
  const c5Mau = mau.segments.find((x) => x.id === 'c5')!;
  check('đối chứng ngoaiFile: clip bắt đầu ở 26 s, file 16 s ⇒ cắt ở đuôi cho đoạn nguồn ÂM', Math.min(16, c5Mau.endTime - 4) - (c5Mau.startTime - 4) < 0);
  // broll: lớp B-roll không có trường giữ khung ⇒ 1,5 s cuối của lớp đọc quá đuôi file (không có khung).
  const b1 = mau.overlays.find((x) => x.id === 'b1')!;
  check('đối chứng broll: lớp B-roll 12,5 → 14,5 s trên file 13 s đọc quá đuôi 1,5 s và không có `giuKhung`',
    Math.abs((b1.sourceInSec ?? 0) - 12.5 + b1.duration - 13 - 1.5) < 1e-9 && !('giuKhung' in b1), JSON.stringify(b1));
}

/* ================================================================================================
 * J · LÁT 2 — chữ thay vừa khung (HỘP CHỮ HM-FC-19)
 * ============================================================================================== */
console.log('\n─── J · lát 2: chữ thay vừa khung bằng hộp chữ có sẵn');
{
  const mau = mauQuaJson();
  const dien: DienMau = { o: dienCu(mau).o, chu: CHU };
  const chuDai = { ...CHU, 'Tên cô dâu': 'Nguyễn Thị Phương Thảo', 'Tên chú rể': 'Trần Hoàng Minh Khôi' };
  const beNgang = beNgangKhung720(mau);
  check('khung 9:16 ⇒ bề ngang 405 px@720; tâm 50 % ⇒ hộp an toàn 364,5; tâm 85 % ⇒ 81', beNgang === 405
    && Math.abs(hopToiDaChoLop(50, beNgang) - 364.5) < 1e-9 && Math.abs(hopToiDaChoLop(85, beNgang) - 81) < 1e-9,
    `${beNgang} ${hopToiDaChoLop(50, beNgang)} ${hopToiDaChoLop(85, beNgang)}`);
  // Chữ ngắn vừa khung ⇒ không đụng: tài liệu trùng từng byte bản không có bước này.
  const ngan = lapMau(mau, dien).doc;
  const vuaNgan = vuaChu(mau, ngan);
  check('chữ ngắn («Lan & Minh») vừa khung ⇒ không lớp nào đổi, tài liệu trùng từng byte',
    vuaNgan.lop.length === 0 && JSON.stringify(vuaNgan.doc) === JSON.stringify(ngan));
  // Chữ dài ⇒ t1 nhận hộp; bố trí CHUNG của khung xem/tấm PNG cho ra chữ gọn trong vùng an toàn.
  const dai = lapMau(mau, { ...dien, chu: chuDai }).doc;
  const vuaDai = vuaChu(mau, dai);
  const t1 = vuaDai.doc.overlays.find((o) => o.id === 't1')!;
  const bt = boTriChuCua(t1, t1.text ?? '', coChuDinh(t1));
  const rongRa = bt ? bt.rongNoiDung : hopRongKhiBat(t1);
  check(`tên dài ⇒ chữ ra rộng ${Math.round(rongRa)} px@720 ≤ vùng an toàn 364,5 (không tràn mép)`, rongRa <= 364.5 && !(bt?.tran ?? true),
    JSON.stringify({ hop: t1.hopRong, tuCo: t1.tuCo, bt }));
  check('… bằng HỘP CHỮ có sẵn: hopRong 364, tuCo 2 (một dòng tự gõ + 1), chỉ lớp t1', t1.hopRong === 364 && t1.tuCo === 2
    && vuaDai.lop.join() === 't1', JSON.stringify({ hop: t1.hopRong, tuCo: t1.tuCo, lop: vuaDai.lop }));
  check('… xuống dòng trước khi co: 2 dòng, cỡ ≤ cỡ gốc 24', !!bt && bt.dong.length <= 2 && bt.co <= 24, JSON.stringify(bt));
  // Lớp đã có hộp của người dựng ⇒ bố trí sẵn có tự lo, không đụng.
  const coHop: FastCutProject = { ...mau, overlays: mau.overlays.map((o) => (o.id === 't1' ? { ...o, hopRong: 200, tuCo: 1 as const } : o)) };
  const docCoHop = lapMau(coHop, { ...dien, chu: chuDai }).doc;
  check('lớp đã có hộp (200, co 1 dòng) ⇒ giữ nguyên hộp của người dựng', vuaChu(coHop, docCoHop).doc.overlays.find((o) => o.id === 't1')?.hopRong === 200
    && vuaChu(coHop, docCoHop).lop.length === 0);
  // Lớp KHÔNG có ô chữ (t3 «SKY Studio») dù dài cũng không đụng — chỉ chữ khách mới được gắn hộp.
  const t3Dai: FastCutProject = { ...mau, overlays: mau.overlays.map((o) => (o.id === 't3' ? { ...o, text: 'SKY Studio · Wedding Films · Hà Nội · Sài Gòn · Đà Nẵng' } : o)) };
  check('lớp không có ô chữ (dài sẵn trong mẫu) ⇒ không đụng', vuaChu(t3Dai, lapMau(t3Dai, dien).doc).lop.length === 0);
}

/* ================================================================================================
 * K · LÁT 2 — gói mẫu: xuất/nhập mang theo tài nguyên
 * ============================================================================================== */
console.log('\n─── K · lát 2: gói mẫu mang theo tài nguyên');
{
  const mau = mauQuaJson();
  const { goi, chep } = dongGoi(mau, 'Recap 60s');
  check('đóng gói: ba tài nguyên (intro · logo · nhạc nền), đường đích tương đối trong `tai-nguyen/`',
    chep.map((c) => `${c.tu}>${c.toi}`).join() === '/studio/intro.mp4>tai-nguyen/01-intro.mp4,/studio/logo.png>tai-nguyen/02-logo.png,/music/bed.m4a>tai-nguyen/03-bed.m4a',
    JSON.stringify(chep));
  const doc = docGoiMau(JSON.stringify(goi));
  const mauGoi = parseProjectDocument(doc.duAn);
  check('tài liệu gói đọc lại được; KHÔNG còn đường tài nguyên tuyệt đối nào của máy A',
    !/\/studio\/|\/music\//.test(doc.duAn) && taiNguyenCuaMau(mauGoi).every((t) => t.duong.startsWith('tai-nguyen/')),
    JSON.stringify(taiNguyenCuaMau(mauGoi)));
  // Nhập ở máy B: chép về thư viện máy B, đổi đường.
  const bang = new Map(doc.taiNguyen.map((t) => [t.duong, `/B/mau-dung/tai-nguyen/mau-1/${t.duong.split('/').pop()}`]));
  const nhap = doiDuongTaiNguyen(mauGoi, bang);
  check('nhập: mọi tài nguyên trỏ vào thư viện máy B', taiNguyenCuaMau(nhap).every((t) => t.duong.startsWith('/B/mau-dung/'))
    && taiNguyenCuaMau(nhap).length === 3, JSON.stringify(taiNguyenCuaMau(nhap)));
  check('nhập: ô, ô chữ, nhạc nền, lý do chặn y như mẫu gốc (ô không đổi đường)',
    JSON.stringify(cacOCuaMau(nhap)) === JSON.stringify(cacOCuaMau(mau)) && cacOChu(nhap).join() === cacOChu(mau).join()
      && JSON.stringify(lyDoChan(nhap, dienCu(nhap))) === JSON.stringify(lyDoChan(mau, dienCu(mau))),
    JSON.stringify(cacOCuaMau(nhap).map((o) => o.duongMau)));
  check('nhập: URL phiên của logo/nhạc bị bỏ (bộ mở dự án dựng lại từ đường mới)',
    !('contentUrl' in nhap.overlays.find((o) => o.id === 'logo')!) && nhap.musicTracks.find((m) => m.id === 'm-bed')?.audioUrl === '');
  // Đọc gói từ chối.
  const hong = (x: unknown) => { try { docGoiMau(typeof x === 'string' ? x : JSON.stringify(x)); return ''; } catch (e) { return String((e as Error).message); } };
  check('gói có đường thoát thư mục (`..`, tuyệt đối, gạch ngược) ⇒ từ chối',
    ['tai-nguyen/../../etc/passwd', '/etc/passwd', 'tai-nguyen\\x.png', '../x.png'].every((d) => hong({ ...goi, taiNguyen: [{ duong: d, loai: 'lop' }] }) === 'damaged template package'));
  check('bản gói mới hơn ⇒ «newer»; JSON khác ⇒ «not a template package»; trùng đường ⇒ hỏng',
    hong({ ...goi, version: 2 }) === 'newer template package' && hong('{"format":"fastcut-project"}') === 'not a template package'
      && hong('không phải JSON') === 'not a template package'
      && hong({ ...goi, taiNguyen: [goi.taiNguyen[0], goi.taiNguyen[0]] }) === 'damaged template package');
  check('tên file an toàn: `%` và ký tự lạ thành `_`, giữ dấu tiếng Việt và đuôi', tenTepAnToan('logo 100%.png') === 'logo 100_.png'
    && tenTepAnToan('Nhạc: cưới/2026?.m4a') === 'Nhạc_ cưới_2026_.m4a' && tenTepAnToan('  ') === 'mau', tenTepAnToan('Nhạc: cưới/2026?.m4a'));
  const tv = themMau(themMau(THU_VIEN_MAU_RONG, { id: 'a', ten: 'Recap 60s', luuLuc: '', duAn: '{}' }), { id: 'b', ten: 'Recap 60s (2)', luuLuc: '', duAn: '{}' });
  check('tên nhập trùng ⇒ «(3)» — nhập không ghi đè mẫu nào', tenMauKhongTrung(tv, 'recap 60S') === 'recap 60S (3)' && tenMauKhongTrung(tv, 'Mới') === 'Mới');
}

/* ================================================================================================
 * G · THƯ VIỆN
 * ============================================================================================== */
console.log('\n─── G · thư viện mẫu');
{
  let tv = themMau(THU_VIEN_MAU_RONG, { id: 'a', ten: 'Recap 60s', luuLuc: '1', duAn: '{}' });
  tv = themMau(tv, { id: 'b', ten: 'Reel 9:16', luuLuc: '2', duAn: '{}' });
  tv = themMau(tv, { id: 'c', ten: 'recap 60S', luuLuc: '3', duAn: '{"moi":1}' });
  check('trùng tên (không phân biệt hoa thường) ⇒ ghi đè, mục mới lên đầu', tv.mau.map((m) => m.id).join() === 'c,b');
  check('trungTenMau tìm đúng mục', trungTenMau(tv, ' REEL 9:16 ')?.id === 'b' && trungTenMau(tv, '') === undefined);
  check('xoaMau', xoaMau(tv, 'c').mau.map((m) => m.id).join() === 'b');
  const doc = docThuVienMau(JSON.stringify({ format: 'fastcut-mau-dung', version: 1, mau: [
    { id: 'x', ten: 'ok', luuLuc: 't', duAn: '{}' }, { id: 'x', ten: 'trùng id', duAn: '{}' }, { ten: 'thiếu id', duAn: '{}' }, 7,
    { id: 'y', ten: '', duAn: '{}' }, { id: 'z', ten: 'không duAn' } ] }));
  check('mục hỏng bị bỏ, mục lành còn', doc.mau.map((m) => m.id).join() === 'x');
  let nem = false;
  try { docThuVienMau('{"format":"khac"}'); } catch { nem = true; }
  check('chữ không phải thư viện ⇒ NÉM (người gọi không được coi là trống rồi ghi đè)', nem);
  check('THU_VIEN_MAU_RONG đóng băng (themMau không sửa tại chỗ)', Object.isFrozen(THU_VIEN_MAU_RONG) && THU_VIEN_MAU_RONG.mau.length === 0);
}

/* ================================================================================================
 * H · FILE THẬT
 * ============================================================================================== */
console.log('\n─── H · file thật: lấp bằng tư liệu MỚI rồi render');
if (!existsSync(FFMPEG)) {
  console.log('  ⊘ BỎ QUA — chưa có sidecar ffmpeg');
} else {
  const work = mkdtempSync(join(tmpdir(), 'mau-dung-'));
  const ff = (args: string[]) => run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { maxBuffer: 64 * 1024 * 1024 });
  try {
    // Tư liệu mới của «khách»: testsrc2 (mỗi khung khác nhau) 180×320, 30 fps, có tiếng.
    const moi = (ten: string, giay: number) => {
      const p = join(work, ten);
      return ff(['-f', 'lavfi', '-i', `testsrc2=s=180x320:r=30:d=${giay}`, '-f', 'lavfi', '-i', `sine=f=440:d=${giay}`,
        '-c:v', 'libx264', '-g', '15', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', p]).then(() => p);
    };
    const [p1, p2, p3] = await Promise.all([moi('khach-1.mp4', 15), moi('khach-2.mp4', 28), moi('khach-3.mp4', 5)]);
    // Tài nguyên THIẾT KẾ của mẫu (logo, nhạc nền) — file thật để FFmpeg mở được.
    const logo = join(work, 'logo.png');
    const bedM4a = join(work, 'bed.m4a');
    await ff(['-f', 'lavfi', '-i', 'color=c=white:s=64x64', '-frames:v', '1', logo]);
    await ff(['-f', 'lavfi', '-i', 'sine=f=220:d=20', '-c:a', 'aac', bedM4a]);
    const goc = mauQuaJson();
    const mau: FastCutProject = {
      ...goc,
      overlays: goc.overlays.map((o) => (o.id === 'logo' ? { ...o, sourcePath: logo } : o)),
      musicTracks: goc.musicTracks.map((m) => (m.id === 'm-bed' ? { ...m, sourcePath: bedM4a } : m)),
    };
    const dai = { S1: 15, S2: 28, S3: 5, S4: 3 };
    const doc = lap(mau, {
      o: { S1: { duong: p1, ten: 'khach-1.mp4', sizeBytes: 1, doDai: 15 }, S2: { duong: p2, ten: 'khach-2.mp4', sizeBytes: 1, doDai: 28 },
        S3: { duong: p3, ten: 'khach-3.mp4', sizeBytes: 1, doDai: 5 } },
      chu: CHU,
    });
    const tasks = keHoach(doc, dai);
    const c5 = tasks.find((t) => t.id === 'c5')!;
    const c3 = tasks.find((t) => t.id === 'c3')!;
    const ra5 = join(work, 'c5.mp4');
    const ra3 = join(work, 'c3.mp4');
    const t0 = performance.now();
    for (const [t, ra] of [[c5, ra5], [c3, ra3]] as const) {
      const args = buildCutArgs({ inputPath: t.inputPath!, outputPath: ra, start: t.start, end: t.end, mode: 'precise',
        settings: DEFAULT_RENDER_SETTINGS, probe: probeOf(28, 180, 320), addIns: t.addIns ?? null });
      await run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
    }
    const msRender = performance.now() - t0;
    const doDai = async (p: string) => Number((await run(FFPROBE, ['-v', 'error', '-count_frames', '-select_streams', 'v:0',
      '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', p])).stdout.trim());
    const k5 = await doDai(ra5);
    const k3 = await doDai(ra3);
    check(`c5 render ${k5} khung = 1,5 s × 30 (độ dài ô giữ nguyên)`, k5 === 45, String(k5));
    check(`c3 render ${k3} khung = 5 s × 30`, k3 === 150, String(k3));
    // Khung đầu của c5 phải là giây 26 của tư liệu mới (30 − 4: dời tương đối), KHÔNG phải giây 30 (điểm vào cũ).
    const psnr = async (a: string, ssA: number, b: string, ssB: number) => {
      const { stderr } = await run(FFMPEG, ['-hide_banner', '-ss', String(ssA), '-i', a, '-ss', String(ssB), '-i', b,
        // Nửa dưới-trái: ngoài logo (góc trên-phải, nung theo giao nhau) và ngoài mọi lớp chữ của đoạn này.
        '-lavfi', '[0:v]trim=end_frame=1,setpts=PTS-STARTPTS,crop=90:160:0:160[x];[1:v]trim=end_frame=1,setpts=PTS-STARTPTS,crop=90:160:0:160[y];[x][y]psnr', '-f', 'null', '-']);
      const m = /average:([0-9.]+|inf)/.exec(stderr);
      return m ? (m[1] === 'inf' ? Infinity : Number(m[1])) : NaN;
    };
    const dung = await psnr(ra5, 0, p2, 26);
    const sai = await psnr(ra5, 0, p2, 27);
    check(`khung đầu c5 = giây 26 của tư liệu mới (PSNR ${dung.toFixed(1)} dB ≥ 35)`, dung >= 35, String(dung));
    check(`đối chứng: bàn so phân biệt được một giây lệch (so với giây 27: ${sai.toFixed(1)} dB < 25)`, sai < 25, String(sai));
    console.log(`  · render hai clip precise 180×320 (6,5 s video): ${msRender.toFixed(0)} ms`);

    // LÁT 2 — tư liệu S2 chỉ 27 s (ô cần 27,5): «Giữ khung cuối» ⇒ c5 đọc 26 → 27 rồi đứng 0,5 s.
    const p2n = await moi('khach-2-ngan.mp4', 27);
    const dNgan = voiGiu({
      o: { S1: { duong: p1, ten: 'khach-1.mp4', sizeBytes: 1, doDai: 15 }, S2: { duong: p2n, ten: 'khach-2-ngan.mp4', sizeBytes: 1, doDai: 27 },
        S3: { duong: p3, ten: 'khach-3.mp4', sizeBytes: 1, doDai: 5 } },
      chu: CHU,
    });
    const chanNgan = lyDoChan(mau, dNgan);
    if (chanNgan.length > 0) {
      check('lát 2 file thật: ô S2 ngắn 0,5 s + giữ khung ⇒ tạo được', false, JSON.stringify(chanNgan));
    } else {
      const docN = lapMau(mau, dNgan).doc;
      const t5 = keHoach(docN, { ...dai, S2: 27 }).find((t) => t.id === 'c5')!;
      const ra5n = join(work, 'c5-giu.mp4');
      await run(FFMPEG, buildCutArgs({ inputPath: t5.inputPath!, outputPath: ra5n, start: t5.start, end: t5.end, mode: 'precise',
        settings: DEFAULT_RENDER_SETTINGS, probe: probeOf(27, 180, 320), addIns: t5.addIns ?? null }), { maxBuffer: 64 * 1024 * 1024 });
      const kN = await doDai(ra5n);
      check(`lát 2 file thật: c5 vẫn ${kN} khung = 1,5 s × 30 (nhịp giữ nguyên)`, kN === 45, String(kN));
      // Khung ra thứ k so với khung ra thứ j (cùng file) — vùng nửa dưới-trái như trên.
      const khung = async (a: string, ka: number, b: string, kb: number) => {
        const { stderr } = await run(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi',
          `[0:v]trim=start_frame=${ka}:end_frame=${ka + 1},setpts=PTS-STARTPTS,crop=90:160:0:160[x];` +
          `[1:v]trim=start_frame=${kb}:end_frame=${kb + 1},setpts=PTS-STARTPTS,crop=90:160:0:160[y];[x][y]psnr`, '-f', 'null', '-']);
        const m = /average:([0-9.]+|inf)/.exec(stderr);
        return m ? (m[1] === 'inf' ? Infinity : Number(m[1])) : NaN;
      };
      const dung1 = await khung(ra5n, 44, ra5n, 30);
      const cuoiFile = await khung(ra5n, 44, p2n, 27 * 30 - 1);
      const chay = await khung(ra5n, 29, ra5n, 28);
      check(`lát 2 file thật: 15 khung cuối ĐỨNG (khung 44 vs 30: ${dung1 === Infinity ? 'inf' : dung1.toFixed(1)} dB ≥ 50)`, dung1 >= 50, String(dung1));
      check(`… và đứng ở KHUNG CUỐI của file mới (vs khung 809 của tư liệu: ${cuoiFile === Infinity ? 'inf' : cuoiFile.toFixed(1)} dB ≥ 35)`, cuoiFile >= 35, String(cuoiFile));
      check(`đối chứng: phần footage vẫn chạy (khung 29 vs 28: ${chay.toFixed(1)} dB < 30)`, chay < 30, String(chay));
    }

    // LÁT 2 — GÓI MẪU trên file thật: máy A (thư mục `a/`) → gói (`goi/`) → thư viện máy B (`b/`).
    // Chép bằng ĐÚNG argv mà `run_cut` nhận; thư mục cha tạo trước như `ensure_output_parent` của Rust.
    const chepThat = async (tu: string, toi: string) => {
      mkdirSync(dirname(toi), { recursive: true });
      await run(FFMPEG, argvChep(tu, toi), { maxBuffer: 64 * 1024 * 1024 });
    };
    const bam = async (f: string, luong: string) => (await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', f, '-map', luong,
      '-c', 'copy', '-f', 'streamhash', '-hash', 'md5', '-'], { maxBuffer: 16 * 1024 * 1024 })).stdout.trim();
    const aDir = join(work, 'a');
    mkdirSync(aDir);
    const aLogo = join(aDir, 'logo 100%.png');
    const aBed = join(aDir, 'bed.m4a');
    const aIntro = join(aDir, 'intro.mp4');
    await ff(['-f', 'lavfi', '-i', 'testsrc2=s=64x64', '-frames:v', '1', aLogo]);
    await ff(['-f', 'lavfi', '-i', 'sine=f=330:d=20', '-c:a', 'aac', aBed]);
    await ff(['-f', 'lavfi', '-i', 'testsrc2=s=180x320:r=30:d=3', '-f', 'lavfi', '-i', 'sine=f=550:d=3',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', aIntro]);
    const mauA: FastCutProject = {
      ...mau,
      sources: mau.sources.map((x) => (x.id === 'S4' ? { ...x, path: aIntro } : x)),
      overlays: mau.overlays.map((o) => (o.id === 'logo' ? { ...o, sourcePath: aLogo } : o)),
      musicTracks: mau.musicTracks.map((m) => (m.id === 'm-bed' ? { ...m, sourcePath: aBed } : m)),
    };
    const goiDir = join(work, 'goi', tenTepAnToan('Recap 60s'));
    const { goi, chep } = dongGoi(mauA, 'Recap 60s');
    for (const c of chep) await chepThat(c.tu, join(goiDir, c.toi));
    writeFileSync(join(goiDir, `${tenTepAnToan('Recap 60s')}${DUOI_GOI_MAU}`), JSON.stringify(goi, null, 2));
    // Máy B: đọc gói, chép vào thư viện, đổi đường.
    const docB = docGoiMau(readFileSync(join(goiDir, `Recap 60s${DUOI_GOI_MAU}`), 'utf8'));
    const bDir = join(work, 'b', 'mau-dung', 'tai-nguyen', 'mau-1');
    const bang = new Map<string, string>();
    for (const t of docB.taiNguyen) {
      const toi = join(bDir, t.duong.split('/').pop()!);
      await chepThat(join(goiDir, t.duong), toi);
      bang.set(t.duong, toi);
    }
    const mauB = doiDuongTaiNguyen(parseProjectDocument(docB.duAn), bang);
    const bLogo = join(bDir, '02-logo 100_.png');
    const bBed = join(bDir, '03-bed.m4a');
    const bIntro = join(bDir, '01-intro.mp4');
    check('gói thật: logo PNG tới thư viện máy B TRÙNG TỪNG BYTE (qua gói, hai lần chép)',
      existsSync(bLogo) && readFileSync(bLogo).equals(readFileSync(aLogo)), bLogo);
    check('gói thật: luồng tiếng nhạc nền trùng streamhash', existsSync(bBed) && (await bam(bBed, '0:a')) === (await bam(aBed, '0:a')));
    check('gói thật: luồng hình + tiếng của intro trùng streamhash', existsSync(bIntro)
      && (await bam(bIntro, '0:v')) === (await bam(aIntro, '0:v')) && (await bam(bIntro, '0:a')) === (await bam(aIntro, '0:a')));
    // «Máy khác»: tài nguyên của máy A biến mất. Mẫu nhập vẫn lấp + lên kế hoạch xuất với file có thật.
    for (const f of [aLogo, aBed, aIntro]) unlinkSync(f);
    const jsonB = JSON.stringify(mauB);
    check('mẫu nhập không còn đường nào vào thư mục máy A', !jsonB.includes(aDir), taiNguyenCuaMau(mauB).map((t) => t.duong).join(' | '));
    const docLapB = lapMau(mauB, {
      o: { S1: { duong: p1, ten: 'khach-1.mp4', sizeBytes: 1, doDai: 15 }, S2: { duong: p2, ten: 'khach-2.mp4', sizeBytes: 1, doDai: 28 },
        S3: { duong: p3, ten: 'khach-3.mp4', sizeBytes: 1, doDai: 5 } },
      chu: CHU,
    }).doc;
    const tasksB = keHoach(docLapB, dai);
    const c0 = tasksB.find((t) => t.id === 'c0');
    const logoB = docLapB.overlays.find((o) => o.id === 'logo')?.sourcePath ?? '';
    const bedB = docLapB.musicTracks.find((m) => m.id === 'm-bed')?.sourcePath ?? '';
    check('lấp mẫu nhập: intro (c0), logo, nhạc nền đều đọc file CÓ THẬT trong thư viện máy B',
      !!c0 && c0.inputPath === bIntro && existsSync(c0.inputPath!) && logoB === bLogo && existsSync(logoB) && bedB === bBed && existsSync(bedB),
      JSON.stringify({ c0: c0?.inputPath, logoB, bedB }));
    const argvC0 = c0 ? buildCutArgs({ inputPath: c0.inputPath!, outputPath: join(work, 'c0.mp4'), start: c0.start, end: c0.end, mode: 'precise',
      settings: DEFAULT_RENDER_SETTINGS, probe: probeOf(3, 180, 320), addIns: c0.addIns ?? null }) : [];
    let c0Chay = false;
    try { if (c0) { await run(FFMPEG, argvC0, { maxBuffer: 64 * 1024 * 1024 }); c0Chay = existsSync(join(work, 'c0.mp4')); } } catch { c0Chay = false; }
    check('… và render clip intro từ file thư viện máy B chạy được', c0Chay);

    // TÊN / THƯ MỤC CÓ `%` (25/09, B-T5) — `image2` đọc `%03d` trong ĐƯỜNG như khuôn dãy số ở cả hai đầu.
    const pDir = join(work, 'phan-tram');
    mkdirSync(pDir);
    const doTam = join(pDir, 'do.png');
    const xanhTam = join(pDir, 'xanh.png');
    await ff(['-f', 'lavfi', '-i', 'color=c=red:s=32x32', '-frames:v', '1', doTam]);
    await ff(['-f', 'lavfi', '-i', 'color=c=blue:s=32x32', '-frames:v', '1', xanhTam]);
    const logoPT = join(pDir, 'logo%03d.png'); // tên Boss thật sự đặt
    const keBen = join(pDir, 'logo000.png'); // hàng xóm khớp khuôn
    copyFileSync(doTam, logoPT);
    copyFileSync(xanhTam, keBen);
    const giongByte = (a: string, b: string) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));
    const raPT = join(pDir, 'ra', '01-logo_03d.png');
    let loiPT = '';
    try { await chepThat(logoPT, raPT); } catch (e) { loiPT = String((e as Error).message).split('\n').pop() ?? 'lỗi'; }
    check('ảnh tên `logo%03d.png` (cạnh `logo000.png`) chép ĐÚNG file của nó, trùng từng byte',
      giongByte(raPT, logoPT), loiPT || (giongByte(raPT, keBen) ? 'chép NHẦM logo000.png' : 'khác byte'));
    const raThuMucPT = join(work, 'goi %03d', 'tai-nguyen', '01-logo.png');
    let loiDir = '';
    try { await chepThat(doTam, raThuMucPT); } catch (e) { loiDir = String((e as Error).message).split('\n').filter(Boolean).pop() ?? 'lỗi'; }
    check('thư mục gói tên có `%03d` ⇒ ảnh vẫn ghi đúng đường nguyên văn', giongByte(raThuMucPT, doTam), loiDir || 'không có file');
    check('argv nhạc/video/GIF TRÙNG NGUYÊN argv cũ (demuxer khác từ chối `-pattern_type`; file không phải ảnh image2 không đổi gì)',
      [['/a/bed.m4a', '/b/01-bed.m4a'], ['/a/intro.mp4', '/b/01-intro.mp4'], ['/a/logo.gif', '/b/01-logo.gif']]
        .every(([a, b]) => JSON.stringify(argvChepTaiNguyen(a, b)) === JSON.stringify(argvChepCu(a, b))));
    // Đối chứng dương: argv CŨ chép nhầm hàng xóm, và hỏng ở thư mục `%03d` — hai phép trên đo được khác biệt thật.
    const raCu = join(pDir, 'ra-cu', 'x.png');
    mkdirSync(dirname(raCu), { recursive: true });
    await run(FFMPEG, argvChepCu(logoPT, raCu), { maxBuffer: 16 * 1024 * 1024 }).catch(() => undefined);
    const raCuDir = join(work, 'cu %03d', 'x.png');
    mkdirSync(dirname(raCuDir), { recursive: true });
    const cuDirHong = await run(FFMPEG, argvChepCu(doTam, raCuDir), { maxBuffer: 16 * 1024 * 1024 }).then(() => false, () => true);
    check('đối chứng: argv cũ chép NHẦM `logo000.png` và hỏng ở thư mục `%03d`',
      giongByte(raCu, keBen) && cuDirHong && !existsSync(raCuDir), JSON.stringify({ nham: giongByte(raCu, keBen), cuDirHong }));
    // Ảnh KHÔNG đọc được (quyền 000): `image2 -pattern_type none` mở file lúc ĐỌC GÓI ⇒ không `-xerror` thì thoát 0,
    // không ghi gì, lý do thật mất (soát lane 25/09). Phép này đỏ nếu `-xerror` rơi khỏi nhánh ảnh.
    const khoaTam = join(pDir, 'khoa.png');
    copyFileSync(doTam, khoaTam);
    chmodSync(khoaTam, 0o000);
    try {
      const raKhoa = join(pDir, 'ra-khoa', 'x.png');
      const loiKhoa = await chepThat(khoaTam, raKhoa).then(() => '', (e) => String((e as Error).message));
      check('ảnh không đọc được ⇒ chép THOÁT KHÁC 0 và nói lý do thật (Permission denied), không để file',
        /permission denied/i.test(loiKhoa) && !existsSync(raKhoa), loiKhoa.split('\n').filter(Boolean).pop() ?? 'thoát 0');
      // Đối chứng dương: CÙNG argv bỏ `-xerror` thoát 0 mà không ghi gì — phép trên đo đúng thứ `-xerror` sửa.
      const raKhoa0 = join(pDir, 'ra-khoa0', 'x.png');
      mkdirSync(dirname(raKhoa0), { recursive: true });
      const thoat0 = await run(FFMPEG, argvChepTaiNguyen(khoaTam, raKhoa0).filter((a) => a !== '-xerror'), { maxBuffer: 16 * 1024 * 1024 })
        .then(() => true, () => false);
      check('đối chứng: bỏ `-xerror` thì ảnh không đọc được THOÁT 0 và không có file', thoat0 && !existsSync(raKhoa0), JSON.stringify({ thoat0 }));
    } finally {
      chmodSync(khoaTam, 0o644);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/* ================================================================================================
 * ĐO — thời gian các phép thuần (đường KHÔNG nóng: chạy một lần mỗi lần mở hộp / bấm Tạo)
 * ============================================================================================== */
{
  const mau = mauQuaJson();
  const d = dienCu(mau);
  const N = 2000;
  let t = performance.now();
  for (let i = 0; i < N; i++) lyDoChan(mau, d);
  const usChan = ((performance.now() - t) * 1000) / N;
  t = performance.now();
  for (let i = 0; i < N; i++) lapMau(mau, d);
  const usLap = ((performance.now() - t) * 1000) / N;
  console.log(`\n  · đo: lyDoChan ${usChan.toFixed(1)} µs · lapMau ${usLap.toFixed(1)} µs (dự án 6 clip · 5 lớp · 2 dải, ${N} lượt)`);
}

console.log(`\n${hong.length ? '✗' : '✓'} check:cut:mau — ${soPhep - hong.length}/${soPhep} phép xanh${PHA ? ' (MAU_DUNG_PHA=1: đối chứng đỏ)' : ''}`);
if (hong.length) process.exit(1);
