/**
 * GATE: GIỮ KHUNG (freeze) ĐẦU / CUỐI CLIP — HM-FC-07. Chạy: `npm run check:cut:giukhung`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI GÌ ĐƯỢC CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `VideoSegment.giuKhung = { dau?, cuoi? }` (giây, 0…10) đứng hình ở khung đầu / khung cuối; phần giữ IM TIẾNG;
 * lớp phủ, phụ đề, nhạc nằm theo THƯỚC nên chạy tiếp. Vắng = mọi dự án cũ ra đúng từng byte cũ. Chín khối:
 *   §A THUẦN — chuẩn hoá (kẹp 0…10 s, làm tròn ms, 0 ⇒ xoá trường), ô con dấu, độ dài mảnh phía engine.
 *   §B THƯỚC ↔ NGUỒN — bề dài clip, bản đồ hai chiều qua phần giữ, `vungGiuTai`; IDENTITY 5 000 clip không giữ
 *      so với CÔNG THỨC CŨ viết lại tại đây (đông cứng — không đọc lại mã đang canh).
 *   §C CON DẤU — CHUNG ô 21 với tốc độ (`~giu…`), rỗng khi không giữ ⇒ con dấu cũ y nguyên từng ký tự; đổi
 *      số / đổi đầu ⇒ con dấu đổi; `SEGMENT_TRUONG_CON_DAU.giuKhung = 'o'`.
 *   §D LUẬT CẬP NHẬT — `giu-khung`: chuẩn hoá + đường cong NEO footage; `toc-do` đổi nhịp quanh phần giữ.
 *   §E ARGV — IDENTITY (vắng / `{}` / `{dau:0}` / `null` ⇒ trùng từng byte); `tpad` đúng chỗ trong chuỗi
 *      (sau chống rung, trước màu/chữ, trước `setpts=PTS/rate`); `trim` chỉ khi giữ cuối; nhánh tiếng
 *      `afade→atrim→apad→adelay→aformat`; `-t` = tổng; ép precise; fade hình theo tổng; nhóm gộp dùng độ dài có giữ.
 *      Bản dọc bám mặt (HM-AI-22): quỹ đạo `crop` dời `dau × rate` như mọi cửa sổ khác.
 *   §F FILE RA THẬT (sidecar ffmpeg) — clip 3 s giữ cuối 2 s: khung tại 4 s ≡ khung 2,99 s (PSNR > 60 dB), tiếng
 *      phần giữ < −60 dBFS; giữ đầu tương tự; lớp phủ trong phần giữ HIỆN theo thước. Đối chứng dương: phá `trim`
 *      / `atrim` ⇒ đo bắt được footage chạy tiếp; so sai khung ⇒ PSNR rơi.
 *   §G XEM THỬ ≡ FILE — khung file tại giây thước t trùng khung NGUỒN tại `giayNguonTaiThuoc(t)` (khung xem seek
 *      tới đó); fade hình khung xem (`doToiFadeHinh`) khớp độ tối file; phụ đề: khung xem và `.ass` cùng dời.
 *      Dán kịch bản (HM-FC-20) lấy mốc từ đầu phát qua cùng gốc `dauCueCuaClip`.
 *   §H STORE — `setSegmentGiuKhung` (MAGNET dồn, dải tiếng tách dời theo phần giữ đầu, một bước undo) · tách
 *      clip chia phần giữ · cắt/Q/W trong phần giữ bị từ chối · `tachAmThanh` đặt dải sau phần giữ · khung xem
 *      không giật REC ra khỏi phần giữ (`publishTimelineTarget`).
 *   §I FILE DỰ ÁN + GIAO DIỆN — đọc/ghi `giuKhung` (kẹp, bỏ rác, file cũ không có trường); hai ô «Giữ khung»
 *      của bảng clip thật trên jsdom ghi đúng store.
 *   §J PHÁT QUA PHẦN GIỮ — VideoPlayer THẬT (jsdom, HTMLMediaElement vá): giữ đầu ⇒ thẻ DỪNG ở khung đầu, thước
 *      chạy theo đồng hồ, âm lượng thẻ 0, hết giữ ⇒ `play()` từ đúng khung; giữ cuối ⇒ dừng ở khung cuối (12,999)
 *      thay vì nhảy, hết giữ ⇒ nhảy clip kế và phát; PAUSE/PLAY giữa phần giữ; mối nối NGUỒN sau phần giữ (khe rỗi
 *      nạp trong lúc giữ, hết giữ ⇒ preview sang nguồn kế). Đối chứng: clip không giữ ⇒ nhảy thẳng như cũ.
 *   §K THẺ CLIP TRÊN TIMELINE THẬT — tỉa mép phải clip có giữ cuối: thẻ đang kéo không co mất phần giữ, magnet tắt thì
 *      mép VẼ (footage + giữ) dừng ở clip kế; hai ô «đứng hình» (gạch chéo + bông tuyết) đúng bề rộng; băng ảnh và hộp
 *      sóng thụt đúng hai phần giữ (dải phim/sóng là FOOTAGE). Đối chứng: thẻ không giữ ⇒ DOM không thêm thuộc tính.
 *
 * PHÁ CỐ Ý (chạy tay 24/09, đã hoàn nguyên, mỗi lần một chỗ): tắt cửa vào máy giữ (`coClipGiuRef` luôn false) ⇒ §J
 * đỏ 7 phép; `giu: 0` ở cú tỉa của SegmentCard ⇒ §K đỏ 2 phép (thẻ co còn 2,5 s; mép vẽ 7 chồng lên clip kế ở 6);
 * `coGiu` luôn false ở SegmentCard ⇒ §K đỏ 4 phép; gỡ `trim`/`atrim` ⇒ §F bắt footage chạy tiếp (đo trong gate);
 * bỏ phép dời quỹ đạo bản dọc ⇒ §E đỏ 2 phép; `diemBatDauKichBan` về gốc `timelineStart` ⇒ §G đỏ 2.
 *
 * RED ON THE OLD CODE: code without the field/rule/filter ⇒ §A–§I red.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { goInput, moMoiTruong } from './dom-that';
import { docMepTone, taoNguonDongHo } from './dongHoMau';

const APP = resolve(import.meta.dirname, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}
const gan = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  const gk = await import('../../src/cut/core/giuKhung');
  const sq = await import('../../src/cut/core/segmentQueries');
  const td = await import('../../src/cut/core/tocDo');
  const fp = await import('../../src/cut/core/fingerprint');
  const L = await import('../../src/cut/core/luatCapNhat');
  const typesMod = await import('../../src/cut/types');
  const { bienDoiTai } = await import('../../src/cut/core/bienDoiClip');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const fa = await import('../../src/cut/engine/ffmpegArgs');
  const { buildCutArgs } = fa;
  const ng = await import('../../src/cut/engine/nhomGop');
  const mes = await import('../../src/cut/services/mediaExportService');
  const tm = await import('../../src/cut/store/timeMap');
  const pdl = await import('../../src/cut/core/phuDeLane');
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  type ClipAddIns = import('../../src/cut/engine/types').ClipAddIns;

  const clip = (p: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c', startTime: 10, endTime: 13, timelineStart: 5, tag: 'C', isRetained: true, ...p }) as VideoSegment;

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§A — thuần: chuẩn hoá, ô con dấu, độ dài mảnh');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  check('`{dau: 2}` giữ nguyên', JSON.stringify(gk.chuanGiuKhung({ dau: 2 })) === '{"dau":2}');
  check('cả hai 0 ⇒ undefined (xoá trường)', gk.chuanGiuKhung({ dau: 0, cuoi: 0 }) === undefined);
  check('số hỏng / âm ⇒ bỏ đầu ấy; cả hai hỏng ⇒ undefined',
    gk.chuanGiuKhung({ dau: -1, cuoi: Number.NaN }) === undefined && JSON.stringify(gk.chuanGiuKhung({ dau: 'x', cuoi: 1 })) === '{"cuoi":1}');
  check('kẹp trần 10 s mỗi đầu', JSON.stringify(gk.chuanGiuKhung({ dau: 99, cuoi: 10.0004 })) === '{"dau":10,"cuoi":10}');
  check('làm tròn tới ms (adelay nhận ms nguyên)', JSON.stringify(gk.chuanGiuKhung({ cuoi: 1.23456 })) === '{"cuoi":1.235}');
  check('không phải object ⇒ undefined', gk.chuanGiuKhung('2') === undefined && gk.chuanGiuKhung(null) === undefined);
  check('mẩu con dấu (trong ô 21): rỗng khi vắng / 0; «dau/cuoi» 3 chữ số khi có',
    gk.digestGiuKhung(undefined) === '' && gk.digestGiuKhung({ dau: 0 }) === '' && gk.digestGiuKhung({ dau: 2 }) === '2.000/0.000'
      && gk.digestGiuKhung({ dau: 1, cuoi: 0.5 }) === '1.000/0.500');
  check('doDaiRaCuaManh: không giữ = đoạn/rate (1× 10 s · 2× 5 s)',
    gk.doDaiRaCuaManh({ start: 10, end: 20 }) === 10 && gk.doDaiRaCuaManh({ start: 10, end: 20, addIns: { tocDo: { rate: 2 } } }) === 5);
  check('doDaiRaCuaManh: 2× + giữ 1/2 ⇒ 5 + 3 = 8', gk.doDaiRaCuaManh({ start: 10, end: 20, addIns: { tocDo: { rate: 2 }, giuKhung: { dau: 1, cuoi: 2 } } }) === 8);

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§B — thước ↔ nguồn qua phần giữ');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const c = clip({ giuKhung: { dau: 1, cuoi: 2 } }); // footage [10,13) ở thước [6,9); giữ [5,6) và [9,11)
    check('bề dài trên thước = 3 + 1 + 2 = 6 (exact · segmentDuration · timelineEnd 11)',
      sq.exactTimelineDuration(c) === 6 && sq.segmentDuration(c) === 6 && sq.timelineEnd(c) === 11);
    check('doDaiFootageTrenThuoc = 3 (phần tiếng)', sq.doDaiFootageTrenThuoc(c) === 3);
    check('giữ đầu: thước 5,0 / 5,5 / 5,999 ⇒ nguồn 10 (khung đầu)',
      [5, 5.5, 5.999].every((t) => sq.giayNguonTaiThuoc(c, t) === 10));
    check('footage: thước 6 ⇒ 10 · 7,5 ⇒ 11,5 · 8,9 ⇒ 12,9', gan(sq.giayNguonTaiThuoc(c, 6), 10) && gan(sq.giayNguonTaiThuoc(c, 7.5), 11.5) && gan(sq.giayNguonTaiThuoc(c, 8.9), 12.9));
    check('giữ cuối: thước 9 / 10,5 ⇒ nguồn 12,999 (khung cuối, lùi 1 ms khỏi endTime)',
      [9, 10.5].every((t) => gan(sq.giayNguonTaiThuoc(c, t), 13 - gk.LUI_KHUNG_CUOI_SEC)));
    check('ngược: nguồn 10 ⇒ thước 6 · 12 ⇒ 8', gan(sq.giayThuocTaiNguon(c, 10), 6) && gan(sq.giayThuocTaiNguon(c, 12), 8));
    const v1 = sq.vungGiuTai(c, 5.2);
    const v2 = sq.vungGiuTai(c, 9.5);
    check('vungGiuTai: 5,2 ⇒ đầu [5,6) · 9,5 ⇒ cuối [9,11) · 7 / 11 / 4,9 ⇒ null',
      v1?.phan === 'dau' && v1.tu === 5 && v1.den === 6 && v2?.phan === 'cuoi' && v2.tu === 9 && v2.den === 11
        && sq.vungGiuTai(c, 7) === null && sq.vungGiuTai(c, 11) === null && sq.vungGiuTai(c, 4.9) === null);
    const c2 = clip({ startTime: 10, endTime: 16, timelineStart: 0, tocDo: { rate: 2, giuCaoDo: true }, giuKhung: { dau: 1, cuoi: 1 } });
    check('2× + giữ 1/1: dài 3 + 2 = 5; thước 2,5 ⇒ nguồn 13', sq.exactTimelineDuration(c2) === 5 && gan(sq.giayNguonTaiThuoc(c2, 2.5), 13));
    check('segmentAtTimeline thấy clip trong CẢ phần giữ (thước 10,9)', sq.segmentAtTimeline([c], 10.9)?.id === 'c');
    check('timeMap.locateTimeline trong phần giữ ⇒ khung biên', gan(tm.locateTimeline([c], 5.4, null)?.sourceTime ?? -1, 10) && gan(tm.locateTimeline([c], 10, null)?.sourceTime ?? -1, 12.999));
  }
  {
    /* IDENTITY: the OLD formula (before freeze-frame) rewritten here, never read from the guarded code. */
    const rnd = mulberry32(0xf07);
    const MIN = sq.MIN_SEGMENT_SEC;
    let lech = 0;
    let mau = '';
    const RATE = [0.25, 0.5, 1, 1, 1.5, 2, 3, 4];
    for (let i = 0; i < 5000; i += 1) {
      const start = Math.round(rnd() * 3000 * 1000) / 1000;
      const span = Math.round((0.05 + rnd() * 40) * 1000) / 1000;
      const rate = RATE[i % RATE.length];
      const ts = Math.round(rnd() * 5000 * 1000) / 1000;
      const giu = [undefined, null, {}, { dau: 0 }, { cuoi: 0, dau: -3 }][i % 5];
      const s = clip({ startTime: start, endTime: start + span, timelineStart: ts, ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: true } } : {}), ...(giu !== undefined ? { giuKhung: giu as never } : {}) });
      const r = td.rateCuaClip(s);
      const t = ts + rnd() * span / r;
      const srcS = start + rnd() * span;
      const cu = {
        seg: Math.max(MIN, (s.endTime - s.startTime) / r),
        exact: td.doDaiTimelineCuaDoanNguon(s.endTime - s.startTime, r),
        nguon: s.startTime + (t - s.timelineStart) * r,
        thuoc: s.timelineStart + (srcS - s.startTime) / r,
      };
      const moi = { seg: sq.segmentDuration(s), exact: sq.exactTimelineDuration(s), nguon: sq.giayNguonTaiThuoc(s, t), thuoc: sq.giayThuocTaiNguon(s, srcS) };
      if (cu.seg !== moi.seg || cu.exact !== moi.exact || cu.nguon !== moi.nguon || cu.thuoc !== moi.thuoc) {
        lech += 1;
        if (!mau) mau = `${JSON.stringify(s)} cũ ${JSON.stringify(cu)} mới ${JSON.stringify(moi)}`;
      }
    }
    check('IDENTITY 5 000 clip KHÔNG giữ (vắng/null/{}/0/âm): bốn phép thước↔nguồn trùng TỪNG BIT công thức cũ', lech === 0, `${lech} lệch — ${mau}`);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§C — con dấu clip (chung ô 21 với tốc độ)');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const dau = (s: VideoSegment) => fp.segmentFingerprint(s, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS);
    const o = dau(clip()).split('|');
    /* Số ô KHÔNG chép ở đây (chủ duy nhất: `SO_O` của `verify-con-dau.ts`) — hỏi thẳng câu cần hỏi: giữ khung
       có mở ô mới không, bằng cách so số ô của clip giữ khung với clip thường. */
    const oGiu = dau(clip({ giuKhung: { dau: 2 } })).split('|');
    check('giữ khung KHÔNG mở ô mới (số ô clip giữ = clip thường); ô 21 (chỉ số 19) RỖNG khi không giữ và 1×', oGiu.length === o.length && o[19] === '', `${o.length} ô thường · ${oGiu.length} ô khi giữ · [${o.slice(18).join(' · ')}]`);
    check('clip không giữ khung: con dấu Y NHƯ clip mang `giuKhung: {dau:0}` / null / {} (không stale oan)',
      dau(clip()) === dau(clip({ giuKhung: { dau: 0 } })) && dau(clip()) === dau(clip({ giuKhung: null })) && dau(clip()) === dau(clip({ giuKhung: {} })));
    const g2 = dau(clip({ giuKhung: { dau: 2 } }));
    check('giữ đầu 2 s ⇒ ô 21 = «giu2.000/0.000», con dấu khác', g2.split('|')[19] === 'giu2.000/0.000' && g2 !== dau(clip()), g2.split('|')[19]);
    const g2t = dau(clip({ giuKhung: { dau: 2 }, tocDo: { rate: 2, giuCaoDo: true } })).split('|')[19];
    check('2× + giữ đầu 2 ⇒ ô 21 = «2.000p~giu2.000/0.000» (hai phần không nuốt nhau)', g2t === '2.000p~giu2.000/0.000', g2t);
    check('2× KHÔNG giữ ⇒ ô 21 = «2.000p» đúng như trước HM-FC-07', dau(clip({ tocDo: { rate: 2, giuCaoDo: true } })).split('|')[19] === '2.000p');
    check('đổi SỐ (2 → 2,5) ⇒ con dấu khác (không phải cờ boolean)', dau(clip({ giuKhung: { dau: 2.5 } })) !== g2);
    check('đổi ĐẦU (đầu 2 → cuối 2) ⇒ con dấu khác', dau(clip({ giuKhung: { cuoi: 2 } })) !== g2);
    check('SEGMENT_TRUONG_CON_DAU.giuKhung = \'o\'', fp.SEGMENT_TRUONG_CON_DAU.giuKhung === 'o');
    const cho = fp.pendingSegments([clip({ giuKhung: { cuoi: 1 } })], { c: dau(clip()) }, [], [], DEFAULT_RENDER_SETTINGS);
    check('pendingSegments: file cũ (không giữ) + clip nay giữ cuối ⇒ PHẢI cắt lại', cho.length === 1);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§D — luật cập nhật (`giu-khung` + `toc-do` quanh phần giữ)');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const ngs = { giayNguon: 0 };
    const bo = L.apLuat(clip({ giuKhung: { dau: 2 } }), { giuKhung: { dau: 0, cuoi: 0 } }, ngs);
    check('đặt cả hai 0 ⇒ trường bị XOÁ (không mang `{}` rác)', !('giuKhung' in bo));
    const kep = L.apLuat(clip(), { giuKhung: { dau: 12.34567, cuoi: -1 } }, ngs);
    check('đi qua luật ⇒ đã chuẩn hoá (kẹp 10, bỏ âm)', JSON.stringify(kep.giuKhung) === '{"dau":10}');
    const cong = clip({ bienDoi: { x: 50, duongCong: { x: [{ tSec: 1, giaTri: 20 }, { tSec: 2, giaTri: 80 }] } } });
    const them = L.apLuat(cong, { giuKhung: { dau: 1.5 } }, ngs);
    check('thêm giữ đầu 1,5 s ⇒ mốc đường cong lùi 1,5 s (NEO footage): giá trị tại giây ra 2,5 = giá trị cũ tại 1',
      bienDoiTai(them.bienDoi, 2.5).x === bienDoiTai(cong.bienDoi, 1).x && bienDoiTai(them.bienDoi, 3.5).x === 80,
      JSON.stringify(them.bienDoi?.duongCong));
    const bot = L.apLuat(them, { giuKhung: { dau: 0 } }, ngs);
    check('bỏ giữ đầu ⇒ đường cong về đúng chỗ cũ', JSON.stringify(bot.bienDoi) === JSON.stringify(cong.bienDoi), JSON.stringify(bot.bienDoi));
    const cuoi = L.apLuat(cong, { giuKhung: { cuoi: 2 } }, ngs);
    check('giữ CUỐI không dời mốc nào', JSON.stringify(cuoi.bienDoi) === JSON.stringify(cong.bienDoi));
    /* Đổi tốc độ trên clip giữ đầu 1 s: mốc ở giây ra 3 (footage +2 s nguồn) phải vẫn ở footage +2 s nguồn. */
    const cg = clip({ startTime: 10, endTime: 16, giuKhung: { dau: 1, cuoi: 1 }, bienDoi: { x: 50, duongCong: { x: [{ tSec: 0.5, giaTri: 0 }, { tSec: 3, giaTri: 100 }, { tSec: 7.5, giaTri: 30 }] } } });
    const r2 = L.apLuat(cg, { tocDo: { rate: 2, giuCaoDo: true } }, ngs);
    const moc = r2.bienDoi?.duongCong?.x?.map((m) => m.tSec) ?? [];
    check('1× → 2× có giữ: mốc trong phần giữ đầu đứng yên (0,5) · mốc footage 3 → 2 (nguồn +2 s) · mốc giữ cuối 7,5 → 4,5',
      gan(moc[0], 0.5) && gan(moc[1], 2) && gan(moc[2], 4.5), JSON.stringify(moc));
    check('bảng luật: `giu-khung` đứng sau `goc-duong-cong`, trước `toc-do`', L.BANG_LUAT.suy.map((l) => l.ten).join(',') === 'kep-nguon,goc-duong-cong,giu-khung,toc-do');
    const khongGiu = clip({ bienDoi: { x: 50, duongCong: { x: [{ tSec: 1, giaTri: 20 }] } } });
    check('clip KHÔNG giữ + đổi tốc độ: đúng đường cũ (`t × rateCũ/rateMới`)',
      L.apLuat(khongGiu, { tocDo: { rate: 2, giuCaoDo: true } }, ngs).bienDoi?.duongCong?.x?.[0].tSec === 0.5);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§E — argv');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  const goc = { inputPath: '/in.mp4', outputPath: '/out.mp4', start: 10, end: 13, mode: 'precise' as const, settings: { encoder: 'h264', quality: 26, overwrite: true } as never, probe: null };
  const argv = (addIns: ClipAddIns | null, p: Record<string, unknown> = {}) => buildCutArgs({ ...goc, ...p, addIns } as never);
  const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1] ?? '';
  {
    const rnd = mulberry32(0xe07);
    let lech = 0;
    let mau = '';
    const NAC = ['nhe', 'vua', 'manh'] as const;
    for (let i = 0; i < 400; i += 1) {
      const a: ClipAddIns = {};
      if (rnd() < 0.3) a.tocDo = { rate: [0.5, 2, 1.5][i % 3], giuCaoDo: rnd() < 0.5 };
      if (rnd() < 0.3) a.khuOn = NAC[i % 3];
      if (rnd() < 0.3) a.fadeInSec = Math.round(rnd() * 20) / 10;
      if (rnd() < 0.3) a.fadeOutSec = Math.round(rnd() * 20) / 10;
      if (rnd() < 0.3) a.volume = Math.round(rnd() * 20) / 10;
      if (rnd() < 0.3) a.moHinh = { vaoSec: Math.round(rnd() * 10) / 10, raSec: 0.5 };
      if (rnd() < 0.2) a.muteSource = true;
      if (rnd() < 0.2) a.chinhMau = { phoiSang: 12 } as never;
      const mode = rnd() < 0.5 ? 'copy' as const : 'precise' as const;
      const hasA = Object.keys(a).length > 0;
      const base = argv(hasA ? a : null, { mode });
      const bien = [{ ...a, giuKhung: undefined }, { ...a, giuKhung: null }, { ...a, giuKhung: {} }, { ...a, giuKhung: { dau: 0, cuoi: 0 } }];
      for (const b of bien) {
        const x = argv(hasA || b ? (b as ClipAddIns) : null, { mode });
        const y = hasA ? x : argv(null, { mode });
        if (JSON.stringify(hasA ? x : y) !== JSON.stringify(base)) { lech += 1; if (!mau) mau = `${JSON.stringify(a)} ⇒ ${fc(x)} ≠ ${fc(base)}`; }
      }
    }
    check('IDENTITY 400 bộ add-in × 4 cách viết «không giữ» ⇒ argv TRÙNG TỪNG BYTE', lech === 0, `${lech} — ${mau}`);
    check('clip trơn + `giuKhung: {}` ở chế độ copy ⇒ vẫn `-c copy`', argv({ giuKhung: {} }, { mode: 'copy' }).includes('copy'));
  }
  {
    const a = argv({ giuKhung: { cuoi: 2 } }, { mode: 'copy' });
    check('giữ cuối ép precise (không `-c copy`, có filtergraph)', !a.includes('copy') && a.includes('-filter_complex'));
    check('`-t` = 3 + 2 = 5', Number(a[a.indexOf('-t') + 1]) === 5, a[a.indexOf('-t') + 1]);
    check('hình: `trim=end=3,tpad=stop_mode=clone:stop_duration=2`', fc(a).includes('[vbase]trim=end=3,tpad=stop_mode=clone:stop_duration=2[vgiu]'), fc(a));
    check('tiếng: `atrim=end=3,apad=pad_dur=2` rồi aformat', fc(a).includes('asetpts=PTS-STARTPTS,atrim=end=3,apad=pad_dur=2,aformat='), fc(a));
    const d = argv({ giuKhung: { dau: 1.5 } });
    check('giữ đầu: `tpad=start_mode=clone:start_duration=1.5`, KHÔNG trim; tiếng `adelay=1500:all=1,asetpts=N/SR/TB` (pts theo số mẫu — W03); `-t` 4,5',
      fc(d).includes('[vbase]tpad=start_mode=clone:start_duration=1.5[vgiu]') && !fc(d).includes('trim=') && fc(d).includes('adelay=1500:all=1,asetpts=N/SR/TB,aformat=') && Number(d[d.indexOf('-t') + 1]) === 4.5, fc(d));
    const all = argv({ giuKhung: { dau: 1, cuoi: 2 }, tocDo: { rate: 2, giuCaoDo: true }, chongRung: { muc: 'vua', trfPath: '/x.trf' } as never, chinhMau: { phoiSang: 20 } as never, moHinh: { vaoSec: 0.5, raSec: 1 }, fadeInSec: 0.3, fadeOutSec: 0.4 });
    const f = fc(all);
    const vt = (k: string) => f.indexOf(k);
    check('THỨ TỰ hình: ghim đồng hồ < vidstab < tpad < chỉnh màu < setpts=PTS/rate < fade',
      vt('setpts=PTS-STARTPTS') < vt('vidstabtransform') && vt('vidstabtransform') < vt('tpad=') && vt('tpad=') < vt('[vgiu]eq') && vt('[vgiu]eq') > 0
        && vt('tpad=') < vt('setpts=PTS/2') && vt('setpts=PTS/2') < vt('fade=t=in'), f);
    check('2×: phần giữ đo bằng ĐỒNG HỒ NGUỒN (1 s × 2 = 2 · 2 s × 2 = 4), trim theo đoạn nguồn 3',
      f.includes('trim=end=3,tpad=start_mode=clone:start_duration=2:stop_mode=clone:stop_duration=4'), f);
    check('fade hình ra đọc TỔNG (1 + 1,5 + 2 = 4,5): `fade=t=out:st=3.5:d=1`', f.includes('fade=t=out:st=3.5:d=1'), f);
    check('THỨ TỰ tiếng: atempo < afade in < afade out < atrim(1,5) < apad(2) < adelay(1000) < asetpts=N/SR/TB < aformat',
      vt('atempo=2') < vt('afade=t=in') && vt('afade=t=in') < vt('afade=t=out') && vt('afade=t=out') < vt('atrim=end=1.5') && vt('atrim=end=1.5') < vt('apad=pad_dur=2')
        && vt('apad=pad_dur=2') < vt('adelay=1000:all=1') && vt('adelay=1000:all=1') < vt('asetpts=N/SR/TB') && vt('asetpts=N/SR/TB') < vt('aformat=sample_fmts'), f);
    check('`-t` 2× + giữ 1/2 = 1,5 + 3 = 4,5', Number(all[all.indexOf('-t') + 1]) === 4.5, all[all.indexOf('-t') + 1]);
    const cam = argv({ giuKhung: { cuoi: 1 }, muteSource: true });
    check('tắt tiếng + giữ: hình vẫn tpad, tiếng `-an`', fc(cam).includes('tpad=') && cam.includes('-an'));
    const le = argv({ giuKhung: { cuoi: 1 } }, { normaliseForConcat: { width: 320, height: 240, fps: 30, withAudio: true } as never, probe: { audio: null } as never });
    check('mảnh câm trong nhóm gộp: anullsrc `-t` = TỔNG (3 + 1)', /-t 4\.000 (-threads \d+ )?-i anullsrc/.test(le.join(' ')), le.join(' '));
    check('khoTiengCuaManh: có giữ + nguồn có tiếng ⇒ «chuan» (qua filtergraph)', fa.khoTiengCuaManh({ giuKhung: { dau: 1 } }, true) === 'chuan');
    check('conGiDeNung({giuKhung}) = true (dọn sân hỏng không rơi về copy)', fa.conGiDeNung({ giuKhung: { dau: 1 } }) && !fa.conGiDeNung({ giuKhung: {} }));
  }
  {
    const r = mes.resolveClipAddIns(clip({ giuKhung: { dau: 1, cuoi: -2 } }), { overlays: [], musicTracks: [] } as never);
    check('resolveClipAddIns: mang `giuKhung` ĐÃ chuẩn hoá, burnsIn', JSON.stringify(r.addIns?.giuKhung) === '{"dau":1}' && r.burnsIn);
    const r0 = mes.resolveClipAddIns(clip(), { overlays: [], musicTracks: [] } as never);
    check('clip không giữ: addIns không có khoá giuKhung', !r0.addIns || !('giuKhung' in r0.addIns));
    const A = { start: 0, end: 1, chuyenCanhRa: { kieu: 'fade' as const, giay: 2.5 }, addIns: { giuKhung: { cuoi: 2 } } };
    const B = { start: 5, end: 10 };
    check('nhóm gộp: chuyển cảnh 2,5 s sau mảnh 1 s + giữ cuối 2 s ⇒ giữ 2,5 (độ dài mảnh có giữ = 3)', ng.chuyenCanhDungDuoc([A, B] as never, 0)?.giay === 2.5);
    check('đối chứng: cùng mảnh KHÔNG giữ ⇒ kẹp về 1', ng.chuyenCanhDungDuoc([{ ...A, addIns: undefined }, B] as never, 0)?.giay === 1);
  }
  {
    /* BẢN DỌC BÁM MẶT × GIỮ KHUNG (HM-AI-22 gặp HM-FC-07). Quỹ đạo cửa sổ 9:16 là giây FOOTAGE (engine
       lấy mẫu trên đoạn [start, end]); mắt `crop` đứng SAU `tpad` nên đồng hồ của nó đã gồm phần giữ đầu. Phép so
       độc lập với cách cài: giữ đầu `d` ở tốc độ `r` ⇒ biểu thức `crop` PHẢI trùng biểu thức của clip KHÔNG giữ
       mang quỹ đạo dời `d × r`. Đo 24/09 trên mã có cả hai mà chưa dời: cả hai phép «giữ đầu» đỏ — cửa sổ chạy hết quỹ
       đạo trong lúc khung còn đứng. */
    const probeNgang = { video: { width: 1920, height: 1080, fps: 30 }, audio: null } as never;
    const quyDao = [{ tSec: 0, giaTri: 20 }, { tSec: 1, giaTri: 80 }, { tSec: 2.5, giaTri: 35 }];
    const cropCua = (addIns: ClipAddIns) => fc(argv(addIns, { probe: probeNgang, settings: { encoder: 'h264', quality: 26, overwrite: true, banDoc: 'bamMat' } }))
      .split(';').find((c) => c.includes('crop=w=')) ?? '(không có crop)';
    const bo = (c: string) => c.replace(/^\[[^\]]+\]/, '');
    const doi = (d: number) => quyDao.map((m) => ({ ...m, tSec: m.tSec + d }));
    const toc2 = { rate: 2, giuCaoDo: true };
    check('bản dọc + giữ đầu 2 s (1×) ⇒ crop ≡ clip không giữ mang quỹ đạo dời 2 s',
      bo(cropCua({ quyDaoDoc: quyDao, giuKhung: { dau: 2 } })) === bo(cropCua({ quyDaoDoc: doi(2) })), cropCua({ quyDaoDoc: quyDao, giuKhung: { dau: 2 } }));
    check('bản dọc + giữ đầu 1 s ở 2× ⇒ dời 2 s ĐỒNG HỒ NGUỒN (1 × 2)',
      bo(cropCua({ quyDaoDoc: quyDao, giuKhung: { dau: 1, cuoi: 1 }, tocDo: toc2 })) === bo(cropCua({ quyDaoDoc: doi(2), tocDo: toc2 })), cropCua({ quyDaoDoc: quyDao, giuKhung: { dau: 1, cuoi: 1 }, tocDo: toc2 }));
    check('bản dọc + chỉ giữ CUỐI ⇒ quỹ đạo không dời (mốc cuối tự giữ phần đuôi)',
      bo(cropCua({ quyDaoDoc: quyDao, giuKhung: { cuoi: 2 } })) === bo(cropCua({ quyDaoDoc: quyDao })), cropCua({ quyDaoDoc: quyDao, giuKhung: { cuoi: 2 } }));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§F + §G — FILE RA THẬT (sidecar) · xem thử ≡ file');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    check('có ffmpeg + ffprobe sidecar', false, FFMPEG);
  } else {
    const san = mkdtempSync(join(tmpdir(), 'sky-giukhung-'));
    try {
      const nguon = join(san, 'nguon.mp4');
      const r0 = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30', '-t', '10', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nguon], { encoding: 'utf8' });
      check('dựng fixture 10 s (testsrc2 chuyển động + sin 440 Hz)', r0.status === 0, r0.stderr);
      /* KHUNG ĐANG HIỆN tại giây t — ngữ nghĩa của `<video>.currentTime` (khung có pts ≤ t), KHÔNG phải của
         `-ss` (ffmpeg trả khung ĐẦU TIÊN có pts ≥ t). Fixture CFR 30 fps ⇒ khung thứ ⌊t·30⌋; seek tới 1 ms trước
         pts của nó để `-ss` rơi đúng khung ấy. Đo nhầm ngữ nghĩa ở lượt dựng gate: «khung 2,99 s» ra khung
         ĐẦU của phần giữ, và «khung nguồn 4,999» ra khung SAU đoạn cắt (PSNR 16,8 — số giả). */
      const khung = (f: string, t: number): Buffer => {
        const k = Math.floor(t * 30 + 1e-6);
        return spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, k / 30 - 0.001).toFixed(4), '-i', f, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 }).stdout as Buffer;
      };
      const psnr = (a: Buffer, b: Buffer): number => {
        if (a.length === 0 || a.length !== b.length) return Number.NaN;
        let se = 0;
        for (let i = 0; i < a.length; i += 1) { const d = a[i] - b[i]; se += d * d; }
        const mse = se / a.length;
        return mse === 0 ? Number.POSITIVE_INFINITY : 10 * Math.log10((255 * 255) / mse);
      };
      const dB = (f: string, tu: number, den: number): number => {
        const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'info', '-ss', String(tu), '-t', String(den - tu), '-i', f, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
        return Number(/mean_volume: (-?[0-9.]+) dB/.exec(p.stderr)?.[1] ?? Number.NaN);
      };
      const doDai = (f: string, s: 'v' | 'a') => Number(spawnSync(FFPROBE, ['-v', 'error', '-select_streams', `${s}:0`, '-show_entries', 'stream=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim());
      const render = (ten: string, addIns: ClipAddIns, sua?: (a: string[]) => string[], duoi = 'mp4') => {
        const out = join(san, `${ten}.${duoi}`);
        let args = buildCutArgs({ inputPath: nguon, outputPath: out, start: 2, end: 5, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true } as never, probe: null, addIns });
        if (sua) args = sua(args);
        const p = spawnSync(FFMPEG, args, { encoding: 'utf8' });
        return { out, ok: p.status === 0, err: p.stderr.slice(-300) };
      };
      const fmt = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '∞');

      /* ── F1 · clip 3 s [2,5) giữ CUỐI 2 s ── */
      const C = render('cuoi', { giuKhung: { cuoi: 2 } });
      const v = doDai(C.out, 'v');
      const a = doDai(C.out, 'a');
      check(`giữ cuối: file 5 s (hình ${v.toFixed(3)} · tiếng ${a.toFixed(3)})`, C.ok && Math.abs(v - 5) < 0.04 && Math.abs(a - 5) < 0.04, C.err);
      const k299 = khung(C.out, 2.99);
      const p4 = psnr(khung(C.out, 4.0), k299);
      const p49 = psnr(khung(C.out, 4.9), k299);
      const pChay = psnr(khung(C.out, 2.5), k299);
      check(`h264 CRF 26: khung 4,0 s ≈ khung 2,99 s (khung footage cuối): PSNR ${fmt(p4)} dB > 45 · 4,9 s: ${fmt(p49)} dB (x264 mài dần khung tĩnh; đo 24/09: 48,5)`, p4 > 45 && p49 > 45);
      /* Đặc tả đòi > 60 dB: đo trên bản KHÔNG NÉN MẤT (ffv1) để tách phần của mắt lọc khỏi phần của bộ nén. */
      const Cl = render('cuoi-ffv1', { giuKhung: { cuoi: 2 } }, (x) => [...x.slice(0, -1), '-c:v', 'ffv1', x[x.length - 1]], 'mkv');
      const kl = khung(Cl.out, 2.99);
      const pl4 = psnr(khung(Cl.out, 4.0), kl);
      const pl49 = psnr(khung(Cl.out, 4.9), kl);
      check(`ffv1 (không mất): khung 4,0 s / 4,9 s ≡ khung 2,99 s — PSNR ${fmt(pl4)} / ${fmt(pl49)} dB > 60 (tpad nhân bản đúng khung)`, Cl.ok && pl4 > 60 && pl49 > 60, Cl.err);
      const plChay = psnr(khung(Cl.out, 2.9), kl);
      check(`ĐỐI CHỨNG (ffv1): khung footage áp chót 2,9 s vs 2,99 s ⇒ ${fmt(plChay)} dB < 30 (thước phân biệt được hai khung kề)`, plChay < 30);
      check(`ĐỐI CHỨNG DƯƠNG của thước: khung 2,5 s (đang chạy) vs 2,99 s ⇒ PSNR ${fmt(pChay)} dB < 30`, pChay < 30);
      const tiengGiu = dB(C.out, 3.1, 4.9);
      const tiengChay = dB(C.out, 0.2, 2.8);
      check(`tiếng phần giữ ${tiengGiu} dBFS < −60 · footage ${tiengChay} dBFS > −40`, tiengGiu < -60 && tiengChay > -40);
      const Cb = render('cuoi-pha-trim', { giuKhung: { cuoi: 2 } }, (x) => x.map((s) => s.replace('[vbase]trim=end=3,', '[vbase]').replace('atrim=end=3,', '')));
      const pPha = psnr(khung(Cb.out, 4.0), khung(Cb.out, 2.99));
      const tiengPha = dB(Cb.out, 3.1, 4.9);
      check(`PHÁ CỐ Ý — gỡ \`trim\`/\`atrim\`: đuôi chiếu tiếp footage (PSNR ${fmt(pPha)} dB) và có tiếng (${tiengPha} dBFS) ⇒ hai mắt ấy là BẮT BUỘC`,
        Cb.ok && pPha < 30 && tiengPha > -40, Cb.err);

      /* ── F2 · giữ ĐẦU 1,5 s ── */
      const D = render('dau', { giuKhung: { dau: 1.5 } });
      const kd = khung(D.out, 0.1);
      check(`giữ đầu: file 4,5 s (${doDai(D.out, 'v').toFixed(3)})`, D.ok && Math.abs(doDai(D.out, 'v') - 4.5) < 0.04, D.err);
      check(`h264: khung 1,2 s ≈ khung 0,1 s (PSNR ${fmt(psnr(khung(D.out, 1.2), kd))} dB > 45) · khung 2,5 s khác hẳn (${fmt(psnr(khung(D.out, 2.5), kd))} dB < 30)`,
        psnr(khung(D.out, 1.2), kd) > 45 && psnr(khung(D.out, 2.5), kd) < 30);
      const Dl = render('dau-ffv1', { giuKhung: { dau: 1.5 } }, (x) => [...x.slice(0, -1), '-c:v', 'ffv1', x[x.length - 1]], 'mkv');
      const kdl = khung(Dl.out, 1.5); // khung footage ĐẦU
      check(`ffv1: khung 0,1 s / 1,2 s ≡ khung footage đầu 1,5 s — PSNR ${fmt(psnr(khung(Dl.out, 0.1), kdl))} / ${fmt(psnr(khung(Dl.out, 1.2), kdl))} dB > 60; khung 1,6 s đã chạy (${fmt(psnr(khung(Dl.out, 1.6), kdl))} dB < 30)`,
        Dl.ok && psnr(khung(Dl.out, 0.1), kdl) > 60 && psnr(khung(Dl.out, 1.2), kdl) > 60 && psnr(khung(Dl.out, 1.6), kdl) < 30, Dl.err);
      check(`tiếng phần giữ đầu ${dB(D.out, 0.1, 1.4)} dBFS < −60 · sau phần giữ ${dB(D.out, 1.7, 4.3)} dBFS > −40`, dB(D.out, 0.1, 1.4) < -60 && dB(D.out, 1.7, 4.3) > -40);
      /* GIẢI MÃ LIỀN MẪU (W03, 24/09): phép trên SEEK theo pts — nó xanh cả khi phần im KHÔNG có mẫu nào mà chỉ là một
         khe pts. `adelay` của sidecar 8.1.2 phát khung im mang pts NOPTS ⇒ AAC/mp4 gộp phần im vào một gói dài 0,48 s
         và mọi bộ đọc liền mẫu (acrossfade/amix của nhóm gộp, ffmpeg -f f32le) nghe tiếng NGAY từ 0 — mảnh nối sau
         mối nối sớm đúng bằng phần giữ (đo 24/09: −442 ms với giữ 0,5 s). Đọc liền mẫu, không seek: phần giữ phải im. */
      const dbLien = (f: string, tu: number, den: number): number => {
        const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', f, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
        const buf = p.stdout as Buffer;
        const m = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
        let se = 0;
        const a = Math.floor(tu * 16000);
        const b = Math.min(m.length, Math.floor(den * 16000));
        for (let i = a; i < b; i += 1) se += m[i] * m[i];
        return b > a ? 10 * Math.log10(se / (b - a) + 1e-12) : Number.NaN;
      };
      check(`giải mã LIỀN MẪU: phần giữ đầu ${fmt(dbLien(D.out, 0.1, 1.4))} dB < −60 · sau phần giữ ${fmt(dbLien(D.out, 1.7, 4.3))} dB > −40 (mẫu im thật, không phải khe pts)`,
        dbLien(D.out, 0.1, 1.4) < -60 && dbLien(D.out, 1.7, 4.3) > -40);
      /* The sine fixture above does NOT reproduce the bug (it depends on which packet the seek lands in). A colour-clock
         source cut at 1 s does reproduce it on the old code (−9 dB inside the frozen part, first tone edge at 0.042 s
         instead of 0.5 s). */
      const dhNguon = join(san, 'dong-ho.mp4');
      taoNguonDongHo(dhNguon, 8);
      const Dd = buildCutArgs({ inputPath: dhNguon, outputPath: join(san, 'dau-dh.mp4'), start: 1, end: 5, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true } as never, probe: null, addIns: { giuKhung: { dau: 0.5 } } });
      const rDd = spawnSync(FFMPEG, Dd, { encoding: 'utf8' });
      const mepDd = docMepTone(join(san, 'dau-dh.mp4'));
      check(`đồng hồ màu [1,5) giữ đầu 0,5 s: phần giữ liền mẫu ${fmt(dbLien(join(san, 'dau-dh.mp4'), 0.05, 0.45))} dB < −60 · mép tone ĐẦU ↑ ở ${mepDd[0] ? mepDd[0].t.toFixed(3) : '—'} s (mong 0,500 ±0,020)`,
        rDd.status === 0 && dbLien(join(san, 'dau-dh.mp4'), 0.05, 0.45) < -60 && !!mepDd[0] && mepDd[0].bat && Math.abs(mepDd[0].t - 0.5) <= 0.02,
        mepDd.slice(0, 3).map((m) => `${m.bat ? '↑' : '↓'}${m.t.toFixed(3)}`).join(' ') || rDd.stderr.slice(-200));

      /* ── F3 · lớp phủ ảnh [0,2; 1,0] NẰM TRONG phần giữ đầu ⇒ file vẽ nó ở đúng giây thước ── */
      const png = join(san, 'trang.png');
      spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:size=64x64', '-frames:v', '1', png]);
      const I = render('anh', { giuKhung: { dau: 1.5 }, images: [{ path: png, startSec: 0.2, endSec: 1.0, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30 }] });
      const pAnh = psnr(khung(I.out, 0.5), khung(D.out, 0.5));
      const pKhongAnh = psnr(khung(I.out, 1.2), khung(D.out, 1.2));
      check(`lớp phủ trong phần giữ HIỆN ở 0,5 s (khác bản không ảnh: ${fmt(pAnh)} dB < 40) và TẮT ở 1,2 s (≡ bản không ảnh: ${fmt(pKhongAnh)} dB > 45)`,
        I.ok && pAnh < 40 && pKhongAnh > 45, I.err);

      /* ── §G · XEM THỬ ≡ FILE: khung file tại giây thước t = khung NGUỒN tại giayNguonTaiThuoc(t) ── */
      const seg = clip({ startTime: 2, endTime: 5, timelineStart: 0, giuKhung: { dau: 1, cuoi: 1.5 } });
      const G = render('ca-hai', { giuKhung: { dau: 1, cuoi: 1.5 } });
      const hang: string[] = [];
      let tot = true;
      let xau = 0;
      for (const t of [0.3, 0.95, 1.5, 2.6, 3.9, 4.6, 5.4]) {
        const src = sq.giayNguonTaiThuoc(seg, t);
        const dung = psnr(khung(G.out, t), khung(nguon, src));
        const sai = psnr(khung(G.out, t), khung(nguon, 2 + t)); // bản đồ CŨ (không biết phần giữ)
        hang.push(`t=${t}→${src.toFixed(3)} ${fmt(dung)}/${fmt(sai)}`);
        if (!(dung > 30)) tot = false;
        if (Math.abs(src - (2 + t)) > 0.2 && sai < dung - 6) xau += 1;
      }
      check(`7 mốc (giữ đầu · footage · giữ cuối): khung file ≡ khung nguồn tại giayNguonTaiThuoc (PSNR > 30) — ${hang.join(' · ')}`, G.ok && tot, G.err);
      check(`ĐỐI CHỨNG DƯƠNG: bản đồ cũ (nguồn = đầu clip + t) lệch rõ ở ${xau} mốc (≥ 4)`, xau >= 4);

      /* Fade hình: khung xem `doToiFadeHinh` vs độ tối file, trên nguồn XÁM (126 → đen 16). */
      const xam = join(san, 'xam.mp4');
      spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:size=320x240:rate=30:duration=10', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000', '-t', '10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', xam]);
      const yavg = (f: string, t: number) => {
        const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'info', '-ss', String(t), '-i', f, '-frames:v', '1', '-an', '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-'], { encoding: 'utf8' });
        return Number(/YAVG=([0-9.]+)/.exec(p.stderr)?.[1] ?? Number.NaN);
      };
      const sf = clip({ startTime: 2, endTime: 5, timelineStart: 0, giuKhung: { dau: 1, cuoi: 2 }, hinhVao: 1.5, hinhRa: 1.5 });
      const rf = mes.resolveClipAddIns(sf, { overlays: [], musicTracks: [] } as never).addIns;
      const outF = join(san, 'fade.mp4');
      const pf = spawnSync(FFMPEG, buildCutArgs({ inputPath: xam, outputPath: outF, start: 2, end: 5, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true } as never, probe: null, addIns: rf }), { encoding: 'utf8' });
      const hf = [0.3, 1.0, 2.5, 4.8, 5.5].map((t) => ({ t, file: Math.min(1, Math.max(0, 1 - (yavg(outF, t) - 16) / 110)), xem: typesMod.doToiFadeHinh(sf, t) }));
      const lechF = Math.max(...hf.map((h) => Math.abs(h.file - h.xem)));
      check(`fade hình trên clip giữ khung: khung xem ≡ file, lệch tối đa ${lechF.toFixed(3)} < 0,06 — ${hf.map((h) => `t=${h.t} ${h.file.toFixed(2)}/${h.xem.toFixed(2)}`).join(' · ')}`,
        pf.status === 0 && lechF < 0.06, pf.stderr.slice(-200));
    } finally {
      rmSync(san, { recursive: true, force: true });
    }
  }
  {
    /* Phụ đề: khung xem (`khoiTaiGiay` qua `dauCueCuaClip`) và file (`.ass` dời dau × rate) cùng một luật. */
    const s = clip({ id: 'p', startTime: 10, endTime: 16, timelineStart: 20, tocDo: { rate: 2, giuCaoDo: true }, giuKhung: { dau: 1 }, subtitles: { cues: [{ batDau: 0, ketThuc: 2, chu: 'xin chào' }] } as never });
    const khoi = pdl.khoiPhuDeXuatDuoc([s]);
    check('khung xem: cue [0,2) nguồn của clip 2× giữ đầu 1 s nằm ở thước [21, 22) — không hiện trong phần giữ',
      pdl.khoiTaiGiay(khoi, 20.5) === null && pdl.khoiTaiGiay(khoi, 21.2)?.giayTrongClip !== undefined && gan(pdl.khoiTaiGiay(khoi, 21.5)?.giayTrongClip ?? -1, 1));
    const ghiLai: Array<{ khoa: string; noiDung: string }> = [];
    const plan = { items: [{ segmentId: 'p', tag: 'P', addIns: { phuDe: { soCue: 1 }, giuKhung: { dau: 1 }, tocDo: { rate: 2, giuCaoDo: true } }, addInNotes: [], addInCount: 0, mode: 'precise' }], addInNotes: [] };
    await mes.stagePlanPhuDe(plan as never, new Map([['p', s]]), DEFAULT_RENDER_SETTINGS as never, null, null, async (khoa, noiDung) => { ghiLai.push({ khoa, noiDung }); return '/tmp/p.ass'; });
    const ass = ghiLai[0]?.noiDung ?? '';
    check('file: `.ass` dời 2 s đồng hồ nguồn (1 s giữ × 2×) — Dialogue 0:00:02.00 → 0:00:04.00; khoá mang «+2.000»',
      /Dialogue: [^,]*,0:00:02\.00,0:00:04\.00,/.test(ass) && /\+2\.000$/.test(ghiLai[0]?.khoa ?? ''), `${ghiLai[0]?.khoa} · ${ass.split('\n').find((l) => l.startsWith('Dialogue')) ?? ''}`);
    const ghi0: string[] = [];
    const plan0 = { items: [{ segmentId: 'p', tag: 'P', addIns: { phuDe: { soCue: 1 } }, addInNotes: [], addInCount: 0, mode: 'precise' }], addInNotes: [] };
    await mes.stagePlanPhuDe(plan0 as never, new Map([['p', { ...s, giuKhung: undefined, tocDo: undefined }]]), DEFAULT_RENDER_SETTINGS as never, null, null, async (_k, n) => { ghi0.push(n); return '/tmp/q.ass'; });
    check('không giữ: `.ass` giữ nguyên mốc cue (0:00:00.00)', /Dialogue: [^,]*,0:00:00\.00,0:00:02\.00,/.test(ghi0[0] ?? ''));
    /* Dán kịch bản phụ đề (HM-FC-20): mốc bắt đầu lời dán lấy từ ĐẦU PHÁT qua cùng gốc cue
       `dauCueCuaClip` — clip 2× giữ đầu 1 s ở thước 20: đầu phát 22 ⇒ cue nguồn (22 − 21) × 2 = 2. Trên mã
       còn gốc `timelineClipStartOf` (đo 24/09): ra 4 — lời dán lệch 2 s nguồn so với chỗ người dựng đứng. */
    const kb = await import('../../src/cut/core/kichBanPhuDe');
    const d22 = kb.diemBatDauKichBan(s, 22);
    check('dán kịch bản tại đầu phát trên clip giữ đầu: mốc cue = (22 − 21) × 2 = 2 (không phải 4)', d22.tuDauPhat && gan(d22.batDau, 2), JSON.stringify(d22));
    const d205 = kb.diemBatDauKichBan(s, 20.5);
    check('…đầu phát trong PHẦN GIỮ ⇒ lời dán bắt đầu từ đầu clip (cue 0), không âm', !d205.tuDauPhat && d205.batDau === 0, JSON.stringify(d205));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§H — store');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  const React = await import('react');
  const { act } = React;
  const { useStore } = await import('../../src/cut/store/useStore');
  const { setNoticeSpeaker } = await import('../../src/cut/store/noticeBridge');
  const loi: string[] = [];
  setNoticeSpeaker(((_muc: string, key: string) => { loi.push(key); }) as never);
  const st = () => useStore.getState();
  const datMagnet = (bat: boolean) => { if (st().mainTrackMagnet !== bat) st().toggleMainTrackMagnet(); };
  {
    const a = clip({ id: 'a', startTime: 0, endTime: 4, timelineStart: 0, tiengTachSang: 'tt', musicIds: ['tt'] });
    const b = clip({ id: 'b', startTime: 20, endTime: 25, timelineStart: 4 });
    const tt = { id: 'tt', title: 'A · AUDIO', audioUrl: 'x', startTime: 0, duration: 4, volume: 1, isMuted: false, sourceOffsetSec: 0 };
    useStore.setState({ segments: [a, b], musicTracks: [tt], overlays: [], trackLinkage: false, undoStack: [], redoStack: [] } as never);
    datMagnet(true);
    st().setSegmentGiuKhung('a', { dau: 1.5 });
    const [a2, b2] = st().segments;
    check('setSegmentGiuKhung: clip mang `{dau: 1.5}` đã chuẩn hoá', JSON.stringify(a2.giuKhung) === '{"dau":1.5}');
    check('MAGNET bật: clip kế dồn theo bề dài mới (4 → 5,5)', b2.timelineStart === 5.5, String(b2.timelineStart));
    check('dải tiếng ĐÃ TÁCH của clip dời theo phần giữ đầu (0 → 1,5) — lời khớp miệng (bài học audit Concat)', st().musicTracks[0].startTime === 1.5, String(st().musicTracks[0].startTime));
    st().setSegmentGiuKhung('a', { cuoi: 2 });
    check('patch từng đầu: thêm cuối giữ nguyên đầu; dải tiếng KHÔNG dời theo phần giữ cuối',
      JSON.stringify(st().segments[0].giuKhung) === '{"dau":1.5,"cuoi":2}' && st().musicTracks[0].startTime === 1.5 && st().segments[1].timelineStart === 7.5);
    st().undo();
    st().undo();
    check('hai bước undo trả nguyên cả clip, clip kế và dải tiếng',
      !('giuKhung' in st().segments[0]) && st().segments[1].timelineStart === 4 && st().musicTracks[0].startTime === 0);
    const truoc = st().segments;
    st().setSegmentGiuKhung('a', { dau: 0 });
    check('patch không đổi gì (0 trên clip không giữ) ⇒ không ghi lịch sử, không đổi mảng', st().segments === truoc);
  }
  {
    const cu = clip({ id: 'a', startTime: 10, endTime: 16, timelineStart: 0, giuKhung: { dau: 1, cuoi: 2 } }); // thước [0, 9)
    useStore.setState({ segments: [cu], selectedSegmentIds: [], selectedSegmentId: null, undoStack: [] } as never);
    st().splitSegmentAt('a', 4); // footage giây nguồn 13
    const [p1, p2] = st().segments;
    check('tách giữa footage: nửa trước giữ ĐẦU, nửa sau giữ CUỐI; nguồn liền [10,13)+[13,16)',
      st().segments.length === 2 && JSON.stringify(p1.giuKhung) === '{"dau":1}' && JSON.stringify(p2.giuKhung) === '{"cuoi":2}' && p1.endTime === 13 && p2.startTime === 13,
      JSON.stringify(st().segments.map((s) => [s.startTime, s.endTime, s.timelineStart, s.giuKhung])));
    check('hai nửa nối khít trên thước: [0,4) + [4,9) — tổng bề dài giữ nguyên 9', sq.timelineEnd(p1) === 4 && p2.timelineStart === 4 && sq.timelineEnd(p2) === 9);
    useStore.setState({ segments: [cu], undoStack: [] } as never);
    loi.length = 0;
    st().splitSegmentAt('a', 0.6);
    st().splitSegmentAt('a', 8);
    check('cắt TRONG phần giữ (0,6 · 8) ⇒ từ chối, có lời', st().segments.length === 1 && loi.length === 2 && loi[0].startsWith('The playhead is on the frozen part'));
    useStore.setState({ currentTime: 0.6, segments: [cu] } as never);
    st().splitSegmentAtCurrentTime();
    check('nút SPLIT với đầu đọc trong phần giữ ⇒ từ chối', st().segments.length === 1 && loi.length === 3);
    useStore.setState({ currentTime: 8, segments: [cu] } as never);
    st().xoaMotBenDauDoc('right');
    check('W với đầu đọc trong phần giữ cuối ⇒ clip để yên (không cắt footage nào)', JSON.stringify(st().segments[0]) === JSON.stringify(cu));
    useStore.setState({ currentTime: 3, segments: [cu] } as never);
    st().xoaMotBenDauDoc('right');
    const w = st().segments[0];
    check('W trên footage (thước 3 ⇒ nguồn 12) vẫn tỉa đúng: nguồn [10,12)', w.startTime === 10 && w.endTime === 12, JSON.stringify(w));
  }
  {
    const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 3_000_000 };
    const au = { index: 1, codecType: 'audio', codecName: 'aac', channels: 2, sampleRate: 48000 };
    const cu = clip({ id: 'a', startTime: 10, endTime: 16, timelineStart: 100, sourceId: 'nA', giuKhung: { dau: 2, cuoi: 1 } });
    useStore.setState({
      sources: [{ id: 'nA', ref: A, probe: { durationSec: 60, startTimeSec: 0, sizeBytes: 1, formatName: 'mov', bitrateBps: 0, streams: [au], audio: au }, url: 'asset://a.mp4' }] as never,
      segments: [cu], musicTracks: [], undoStack: [], redoStack: [], videoUrl: 'asset://a.mp4',
    } as never);
    const ok = st().tachAmThanh('a');
    const bed = st().musicTracks[0];
    check('tachAmThanh trên clip giữ khung: dải bắt đầu SAU phần giữ đầu (102), dài đúng phần footage (6), điểm vào 10',
      ok && bed?.startTime === 102 && bed?.duration === 6 && bed?.sourceOffsetSec === 10, JSON.stringify(bed));
    useStore.setState({ sources: [], segments: [], musicTracks: [], videoUrl: null } as never);
  }
  {
    const c = clip({ startTime: 10, endTime: 13, timelineStart: 5, giuKhung: { dau: 1, cuoi: 2 } });
    check('khung xem: seek trong phần giữ ⇒ khung biên (previewSeekTarget 5,4 ⇒ 10 · 10 ⇒ 12,999)',
      tm.previewSeekTarget([c], 5.4, '', null) === 10 && gan(tm.previewSeekTarget([c], 10, '', null) ?? -1, 12.999));
    check('`seeked` của khung đứng KHÔNG giật REC ra khỏi phần giữ (đầu 5,4 · cuối 10,3)',
      tm.publishTimelineTarget([c], 10, '', null, 5.4) === 5.4 && tm.publishTimelineTarget([c], 12.999, '', null, 10.3) === 10.3);
    check('ĐỐI CHỨNG: không gợi ý thước ⇒ map về mép footage (6); thẻ ở khung KHÁC ⇒ map thường (11 ⇒ 7)',
      tm.publishTimelineTarget([c], 10, '', null) === 6 && gan(tm.publishTimelineTarget([c], 11, '', null, 5.4) ?? -1, 7));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§I — file dự án + giao diện');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const ps = await import('../../src/cut/services/projectSchema');
    useStore.setState({
      segments: [clip({ id: 'a', giuKhung: { dau: 2, cuoi: 0.5 } }), clip({ id: 'b', timelineStart: 20 })],
      sources: [], overlays: [], musicTracks: [],
    } as never);
    const doc = ps.buildProjectDocument(useStore.getState() as never);
    const lai = ps.parseProjectDocument(JSON.stringify(doc));
    check('lưu → mở: `giuKhung` sống lại y nguyên; clip không giữ không mọc trường',
      JSON.stringify(lai.segments[0].giuKhung) === '{"dau":2,"cuoi":0.5}' && !('giuKhung' in lai.segments[1]));
    const raw = JSON.parse(JSON.stringify(doc));
    raw.segments[0].giuKhung = { dau: 50, cuoi: 'x' };
    raw.segments[1].giuKhung = { dau: -1 };
    raw.segments[1].hinhRa = 4; // clip 3 s: trần fade không giữ = 3
    raw.segments[0].hinhRa = 4; // clip 3 s + giữ 10 s: trần 13 ⇒ giữ 4
    const lai2 = ps.parseProjectDocument(JSON.stringify(raw));
    check('file sửa tay: kẹp 10 s, bỏ rác; `{dau: -1}` ⇒ không trường', JSON.stringify(lai2.segments[0].giuKhung) === '{"dau":10}' && !('giuKhung' in lai2.segments[1]));
    check('trần fade hình khi đọc = độ dài FILE RA (có giữ 4 giữ nguyên · không giữ kẹp về 3)', lai2.segments[0].hinhRa === 4 && lai2.segments[1].hinhRa === 3);
  }
  {
    const { createRoot } = await import('react-dom/client');
    const { BangThuocTinhClip } = await import('../../src/cut/components/BangThuocTinhClip');
    const { setLang } = await import('../../src/lib/i18n');
    setLang('vi');
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      useStore.setState({ segments: [clip({ id: 'a' })], selectedSegmentId: 'a', selectedSegmentIds: ['a'], sources: [], videoDuration: 60, undoStack: [] } as never);
      datMagnet(false);
    });
    await act(async () => { root.render(React.createElement(BangThuocTinhClip)); });
    const nhom = host.querySelector('[data-clip-nhom="giukhung"]');
    check('bảng clip có nhóm «Giữ khung» (tiếng Việt) cạnh nhóm Tốc độ',
      !!nhom && (nhom.textContent ?? '').includes('Giữ khung') && nhom.previousElementSibling?.getAttribute('data-clip-nhom') === 'tocdo',
      nhom?.textContent ?? 'không thấy');
    const oDau = host.querySelector('input[data-clip-giu-dau]') as HTMLInputElement | null;
    const oCuoi = host.querySelector('input[data-clip-giu-cuoi]') as HTMLInputElement | null;
    if (!oDau || !oCuoi) {
      check('thấy hai ô giữ đầu / giữ cuối', false);
    } else {
      await act(async () => { goInput(win, oDau, '2.5'); });
      await act(async () => { oDau.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true })); oDau.blur(); });
      check('gõ «2.5» vào ô giữ đầu (ô kiểu number) rồi rời ô ⇒ store `{dau: 2.5}`', JSON.stringify(st().segments[0].giuKhung) === '{"dau":2.5}', JSON.stringify(st().segments[0]));
      await act(async () => { goInput(win, oCuoi, '99'); });
      await act(async () => { oCuoi.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true })); oCuoi.blur(); });
      check('gõ 99 vào ô giữ cuối ⇒ kẹp 10; ô hiện lại «10»', JSON.stringify(st().segments[0].giuKhung) === '{"dau":2.5,"cuoi":10}' && oCuoi.value === '10', `${JSON.stringify(st().segments[0].giuKhung)} · ô «${oCuoi.value}»`);
      await act(async () => { goInput(win, oDau, ''); });
      await act(async () => { oDau.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true })); oDau.blur(); });
      await act(async () => { goInput(win, oCuoi, '0'); });
      await act(async () => { oCuoi.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true })); oCuoi.blur(); });
      check('xoá trắng ô đầu + 0 ở ô cuối ⇒ trường bị XOÁ khỏi clip', !('giuKhung' in st().segments[0]), JSON.stringify(st().segments[0]));
    }
    await act(async () => root.unmount());
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§J — PHÁT QUA PHẦN GIỮ: VideoPlayer THẬT (jsdom) — hình đứng, thước chạy, im tiếng, rồi phát tiếp');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    /* Vá HTMLMediaElement của jsdom (cùng khuôn `check:cut:swap` / `check:cut:giutieng`): trạng thái dừng/phát
       THẬT theo từng thẻ + sổ `play()`; `currentTime` jsdom giữ như một số thường — đủ để đo «thẻ đứng ở khung nào». */
    const proto = win.HTMLMediaElement.prototype;
    const dangDung = new WeakMap<Element, boolean>();
    const soPlay: Element[] = [];
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: Element) { return dangDung.get(this) ?? true; } });
    proto.play = function (this: HTMLMediaElement) { soPlay.push(this); dangDung.set(this, false); return Promise.resolve(); };
    proto.pause = function (this: HTMLMediaElement) { dangDung.set(this, true); };
    proto.load = function () {};
    const ready = new WeakMap<Element, number>();
    Object.defineProperty(proto, 'readyState', { configurable: true, get(this: Element) { return ready.get(this) ?? 0; } });
    const ban = (el: Element, type: string) => el.dispatchEvent(new win.Event(type));
    const cho = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

    const { createRoot } = await import('react-dom/client');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
    const A = { path: '/tmp/nguon-giu.mp4', name: 'nguon-giu.mp4', sizeBytes: 111 };
    const URL_A = 'blob:http://localhost/giu-A';
    const s0 = useStore.getState();
    s0.clearAll();
    s0.setSourceRef(A);
    s0.setProbe({ durationSec: 60, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never);
    s0.setVideoSource(URL_A, A.name, 60);
    s0.loadSourceClip(A.name, 60);
    /* C1 [0,3)@0 · C2 [10,13)@3 giữ đầu 0,6 + cuối 0,6 ⇒ thước [3, 7.2) · C3 [20,23)@7.2 — một nguồn, khít. */
    const C1 = clip({ id: 'C1', startTime: 0, endTime: 3, timelineStart: 0 });
    const C2 = clip({ id: 'C2', startTime: 10, endTime: 13, timelineStart: 3, giuKhung: { dau: 0.6, cuoi: 0.6 } });
    const C3 = clip({ id: 'C3', startTime: 20, endTime: 23, timelineStart: 7.2 });
    useStore.setState({ segments: [C1, C2, C3], musicTracks: [], overlays: [], selectedSegmentId: null, selectedSegmentIds: [] } as never);
    await act(async () => { useStore.getState().setCurrentTime(1); });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await cho(30);
    const the = () => host.querySelector('video[data-video-role="active"]') as HTMLVideoElement | null;
    const v = the();
    if (!v) {
      check('VideoPlayer mount ra một thẻ video hoạt động', false);
    } else {
      ready.set(v, 4);
      await act(async () => { ban(v, 'loadedmetadata'); ban(v, 'seeked'); });

      /* J1 · GIỮ ĐẦU: đang phát, thước tới đầu C2 (như cú nhảy từ C1) ⇒ hình ĐỨNG ở khung 10, không play(). */
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await cho(20);
      await act(async () => { useStore.getState().setCurrentTime(3); });
      await cho(40);
      const playTruoc = soPlay.length;
      const t1 = useStore.getState().currentTime;
      check(`vào phần giữ đầu: thẻ DỪNG ở khung đầu clip (nguồn ${v.currentTime}) và phần giữ IM (âm lượng thẻ ${v.volume})`,
        v.paused && Math.abs(v.currentTime - 10) < 1e-6 && v.volume === 0 && t1 >= 3 && t1 < 3.6, `paused=${v.paused} t=${t1}`);
      await cho(300);
      const t2 = useStore.getState().currentTime;
      check(`giữa phần giữ: thước VẪN CHẠY theo đồng hồ (3 → ${t2.toFixed(2)}) trong khi thẻ đứng yên (${v.currentTime}), không play()`,
        t2 > t1 + 0.15 && t2 < 3.6 && v.paused && v.currentTime === 10 && soPlay.length === playTruoc, `t=${t2} play+${soPlay.length - playTruoc}`);
      await cho(500);
      const t3 = useStore.getState().currentTime;
      check(`hết phần giữ đầu ⇒ thước qua 3,6 (${t3.toFixed(2)}), thẻ ĐƯỢC play() từ đúng khung 10, tiếng mở lại (âm lượng ${v.volume})`,
        t3 >= 3.6 - 1e-6 && !v.paused && soPlay.length > playTruoc && Math.abs(v.currentTime - 10) < 1e-6 && v.volume > 0, `t=${t3} paused=${v.paused} ct=${v.currentTime}`);

      /* J2 · GIỮ CUỐI: thẻ chạy tới đuôi footage (13) ⇒ vào phần giữ cuối, đứng ở khung cuối (12,999), rồi nhảy C3. */
      v.currentTime = 12.8;
      await act(async () => { ban(v, 'timeupdate'); });
      const t4 = useStore.getState().currentTime;
      check(`footage chạy: thẻ 12,8 ⇒ thước ${t4.toFixed(3)} (= 3 + 0,6 + 2,8)`, Math.abs(t4 - 6.4) < 1e-6, String(t4));
      v.currentTime = 13.0;
      await act(async () => { ban(v, 'timeupdate'); });
      await cho(40);
      const t5 = useStore.getState().currentTime;
      check(`thẻ qua đuôi footage ⇒ vào phần giữ CUỐI: thước ${t5.toFixed(3)} ∈ [6,6; 7,2), thẻ DỪNG ở khung cuối ${v.currentTime}, KHÔNG nhảy sang C3`,
        t5 >= 6.6 - 1e-6 && t5 < 7.2 && v.paused && Math.abs(v.currentTime - 12.999) < 1e-6, `t=${t5} paused=${v.paused} ct=${v.currentTime}`);
      const playTruoc2 = soPlay.length;
      await cho(800);
      const t6 = useStore.getState().currentTime;
      check(`hết phần giữ cuối ⇒ nhảy ĐẦU C3 (thước ${t6.toFixed(2)} ≥ 7,2), thẻ seek tới nguồn 20 (${v.currentTime}) và phát`,
        t6 >= 7.2 - 1e-6 && t6 < 7.5 && Math.abs(v.currentTime - 20) < 0.05 && !v.paused && soPlay.length > playTruoc2, `t=${t6} ct=${v.currentTime} paused=${v.paused}`);

      /* J3 · PAUSE giữa phần giữ nhả máy; PLAY lại giữa phần giữ ⇒ máy nhận từ chỗ thước đứng. */
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { useStore.getState().setCurrentTime(3.2); });
      await cho(40);
      check('dừng + kéo REC vào phần giữ đầu ⇒ khung xem đứng ở khung đầu clip (seek nguồn 10)', Math.abs(v.currentTime - 10) < 1e-6, String(v.currentTime));
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await cho(150);
      const t7 = useStore.getState().currentTime;
      check(`PLAY giữa phần giữ ⇒ máy giữ nhận từ 3,2 (thước ${t7.toFixed(2)}), thẻ vẫn DỪNG`, t7 > 3.2 && t7 < 3.6 && v.paused, `t=${t7} paused=${v.paused}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      const t8 = useStore.getState().currentTime;
      await cho(200);
      check('PAUSE giữa phần giữ ⇒ máy NHẢ: thước đứng yên', Math.abs(useStore.getState().currentTime - t8) < 1e-6, `${t8} → ${useStore.getState().currentTime}`);

      /* J4 · ĐỐI CHỨNG: clip KHÔNG giữ khung ⇒ đường phát y như cũ (thẻ tới đuôi C1 ⇒ nhảy thẳng, play ngay). */
      useStore.setState({ segments: [C1, { ...C2, giuKhung: undefined }, C3] } as never);
      await act(async () => { useStore.getState().setCurrentTime(2.5); });
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await cho(30);
      v.currentTime = 3.0;
      await act(async () => { ban(v, 'timeupdate'); });
      await cho(40);
      const t9 = useStore.getState().currentTime;
      check(`không giữ: thẻ qua đuôi C1 ⇒ thước nhảy thẳng đầu C2 (${t9.toFixed(3)}), thẻ seek nguồn 10 và PHÁT (không đứng)`,
        Math.abs(t9 - 3) < 0.05 && Math.abs(v.currentTime - 10) < 0.05 && !v.paused, `t=${t9} ct=${v.currentTime} paused=${v.paused}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });

      /* J5 · MỐI NỐI NGUỒN sau phần giữ cuối: C2 (nguồn A, giữ cuối) → D (nguồn B). Hết phần giữ ⇒ preview sang B
         (khe rỗi đã nạp B trong lúc giữ; jsdom không có rVFC nên không LẬT được ⇒ đường lui thường) và phát tiếp. */
      const B = { path: '/tmp/nguon-giu-B.mov', name: 'nguon-giu-B.mov', sizeBytes: 222 };
      const URL_B = 'blob:http://localhost/giu-B';
      const idB = useStore.getState().addSourceEntry(B)!;
      useStore.getState().updateSourceMedia(idB, { probe: { durationSec: 40, startTimeSec: 0, sizeBytes: 1, formatName: 'mov', bitrateBps: 0, streams: [] } as never, url: URL_B });
      const D = clip({ id: 'D', startTime: 5, endTime: 8, timelineStart: 7.2, sourceId: idB });
      useStore.setState({ segments: [C1, C2, D] } as never);
      await act(async () => { useStore.getState().setCurrentTime(6.3); });
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await cho(40);
      const vA = the()!;
      vA.currentTime = 12.9;
      await act(async () => { ban(vA, 'timeupdate'); });
      vA.currentTime = 13.0;
      await act(async () => { ban(vA, 'timeupdate'); });
      await cho(40);
      const truoc = useStore.getState();
      check(`nguồn A tới đuôi footage ⇒ máy giữ cuối chạy, preview CÒN ở A (${truoc.videoUrl === URL_A ? 'A' : truoc.videoUrl})`,
        truoc.videoUrl === URL_A && truoc.currentTime >= 6.6 - 1e-6 && truoc.currentTime < 7.2 && vA.paused, `t=${truoc.currentTime}`);
      const kheB = () => (Array.from(host.querySelectorAll('video')) as HTMLVideoElement[]).find((x) => x.getAttribute('src') === URL_B) ?? null;
      const eB = kheB();
      if (eB) { ready.set(eB, 4); await act(async () => { ban(eB, 'loadedmetadata'); ban(eB, 'seeked'); }); }
      check('trong lúc giữ, khe rỗi đã nạp sẵn nguồn B (mối nối nằm ở ĐUÔI phần giữ, không ở đuôi footage)', !!eB);
      await cho(800);
      const sau = useStore.getState();
      const vB = the();
      check(`hết phần giữ ⇒ preview sang B, thước ở đầu D (${sau.currentTime.toFixed(2)}), thẻ B ở nguồn 5 và đang phát`,
        sau.videoUrl === URL_B && sau.currentTime >= 7.2 - 1e-6 && sau.currentTime < 7.6 && !!vB && Math.abs(vB.currentTime - 5) < 0.05 && !vB.paused,
        `url=${sau.videoUrl} t=${sau.currentTime} ct=${vB?.currentTime} paused=${vB?.paused}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
    }
    await act(async () => root.unmount());
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§K — TRIM MÉP PHẢI clip có giữ cuối: Timeline THẬT (jsdom) — thẻ không co, trần hàng xóm gồm phần giữ');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    /* Cùng bộ vá khung nhìn của `check:cut:daorec`: Timeline thật đọc bề rộng khung + cuộn. */
    win.Element.prototype.scrollTo = function () {};
    Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
    Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });
    const { createRoot } = await import('react-dom/client');
    const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
    const { zoomToPixelsPerSecond } = await import('../../src/cut/components/Timeline/zoom');
    const suKienChuot = (w: any, type: string, init: Record<string, unknown>) =>
      new w.PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: w, pointerId: 1, isPrimary: true, ...init });
    const K = { path: '/tmp/nguon-trim-giu.mp4', name: 'nguon-trim-giu.mp4', sizeBytes: 333 };
    /* K1 nguồn [10,13) ở thước 0, GIỮ CUỐI 1 s ⇒ thẻ [0,4) · K2 ở thước 6 ⇒ khe 2 s. Magnet TẮT ⇒ trần hàng xóm. */
    const dung = async () => {
      const s = st();
      s.clearAll();
      s.setSourceRef(K);
      s.setProbe({ durationSec: 60, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never);
      const sourceId = st().sources[0].id;
      useStore.setState({
        segments: [
          clip({ id: 'K1', startTime: 10, endTime: 13, timelineStart: 0, sourceId, giuKhung: { cuoi: 1 } }),
          clip({ id: 'K2', startTime: 30, endTime: 33, timelineStart: 6, sourceId }),
        ],
        musicTracks: [], overlays: [], selectedSegmentId: null, selectedSegmentIds: [], undoStack: [], redoStack: [],
      } as never);
      datMagnet(false);
      for (let i = 0; i < 4 && st().timelineZoom !== 100; i += 1) {
        await act(async () => { st().setTimelineZoom(100); });
      }
      return zoomToPixelsPerSecond(st().timelineZoom);
    };
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Timeline)); });
    const pps = await dung();
    await act(async () => { root.render(React.createElement(Timeline)); });
    const the = () => host.querySelector('[data-seg-id="K1"]') as HTMLElement | null;
    const tayPhai = () => host.querySelector('[data-seg-id="K1"] .right-0.w-2\\.5') as HTMLElement | null;
    const rongPx = () => Number.parseFloat(the()?.style.width ?? 'NaN');
    check(`dàn cảnh: thẻ K1 lúc nghỉ rộng (3 + 1 giữ) × pps = ${(4 * pps).toFixed(1)} px, có tay trim phải`,
      !!tayPhai() && gan(rongPx(), 4 * pps, 0.5), `${rongPx()} px · tay ${!!tayPhai()}`);
    const tay = tayPhai();
    if (tay) {
      /* K1 · kéo mép phải VÀO 0,5 s và CHƯA thả: thẻ vẽ = (2,5 footage + 1 giữ) — thiếu phần giữ là thẻ co thêm 1 s. */
      const x0 = 4 * pps;
      await act(async () => {
        tay.dispatchEvent(suKienChuot(win, 'pointerdown', { button: 0, buttons: 1, clientX: x0, clientY: 8 }));
        tay.dispatchEvent(suKienChuot(win, 'pointermove', { button: 0, buttons: 1, clientX: x0 - 0.25 * pps, clientY: 8 }));
        tay.dispatchEvent(suKienChuot(win, 'pointermove', { button: 0, buttons: 1, clientX: x0 - 0.5 * pps, clientY: 8 }));
      });
      // Thẻ được vẽ lại trong rAF của cú kéo (`paintTrim`), không đồng bộ với `pointermove` — chờ vài khung.
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
      const rongKeo = rongPx();
      check(`đang kéo vào 0,5 s: thẻ rộng ${(rongKeo / pps).toFixed(3)} s = 2,5 footage + 1 giữ (không co mất phần giữ)`,
        gan(rongKeo, 3.5 * pps, 0.5), `${rongKeo} px = ${(rongKeo / pps).toFixed(3)} s`);
      await act(async () => {
        tay.dispatchEvent(suKienChuot(win, 'pointerup', { button: 0, buttons: 0, clientX: x0 - 0.5 * pps, clientY: 8 }));
      });
      const k1 = st().segments.find((s) => s.id === 'K1')!;
      check(`thả: điểm ra nguồn ${k1.endTime.toFixed(3)} ≈ 12,5 (±1 khung), phần giữ còn nguyên`,
        Math.abs(k1.endTime - 12.5) <= 1 / 24 + 1e-6 && JSON.stringify(k1.giuKhung) === '{"cuoi":1}', JSON.stringify(k1));
    }
    /* K2 · MAGNET TẮT, kéo mép phải RA 5 s: mép VẼ (footage + giữ) dừng ở đầu K2 (6), không chồng lên nó. */
    await dung();
    await act(async () => { root.render(React.createElement(Timeline)); });
    const tay2 = tayPhai();
    if (tay2) {
      const x0 = 4 * pps;
      await act(async () => {
        tay2.dispatchEvent(suKienChuot(win, 'pointerdown', { button: 0, buttons: 1, clientX: x0, clientY: 8 }));
        for (let i = 1; i <= 5; i += 1) {
          tay2.dispatchEvent(suKienChuot(win, 'pointermove', { button: 0, buttons: 1, clientX: x0 + i * pps, clientY: 8 }));
        }
        tay2.dispatchEvent(suKienChuot(win, 'pointerup', { button: 0, buttons: 0, clientX: x0 + 5 * pps, clientY: 8 }));
      });
      const k1 = st().segments.find((s) => s.id === 'K1')!;
      const k2 = st().segments.find((s) => s.id === 'K2')!;
      const mepVe = k1.timelineStart + sq.exactTimelineDuration(k1);
      check(`magnet tắt, kéo ra 5 s ⇒ mép vẽ K1 ${mepVe.toFixed(3)} ≤ đầu K2 ${k2.timelineStart} (điểm ra nguồn ${k1.endTime.toFixed(3)} ≤ 15)`,
        mepVe <= k2.timelineStart + 1e-6 && k1.endTime <= 15 + 1e-6 && k1.endTime > 14.9, `K1 ${JSON.stringify(k1)} · K2 @${k2.timelineStart}`);
    } else {
      check('tay trim phải K1 có trên DOM (lượt 2)', false);
    }

    /* K3 · THẺ VẼ PHẦN GIỮ: hai ô đứng hình đúng bề rộng (giây giữ × pps), băng ảnh thụt đúng chừng ấy (dải phim là
       footage); clip KHÔNG giữ ⇒ không ô nào, băng ảnh không mang thuộc tính style (DOM y bản cũ). */
    await dung();
    await act(async () => {
      useStore.setState({
        segments: st().segments.map((s) => (s.id === 'K1' ? { ...s, giuKhung: { dau: 0.5, cuoi: 1 } } : s)),
      } as never);
    });
    await act(async () => { root.render(React.createElement(Timeline)); });
    const oDau = host.querySelector('[data-seg-id="K1"] [data-giu-khung-vung="dau"]') as HTMLElement | null;
    const oCuoi = host.querySelector('[data-seg-id="K1"] [data-giu-khung-vung="cuoi"]') as HTMLElement | null;
    const rong = (el: HTMLElement | null) => Number.parseFloat(el?.style.width ?? 'NaN');
    check(`thẻ K1 (giữ đầu 0,5 · cuối 1): ô đứng hình đầu ${(rong(oDau) / pps).toFixed(3)} s · cuối ${(rong(oCuoi) / pps).toFixed(3)} s, rộng thẻ ${(rongPx() / pps).toFixed(2)} s`,
      gan(rong(oDau), 0.5 * pps, 0.01) && gan(rong(oCuoi), 1 * pps, 0.01) && gan(rongPx(), 4.5 * pps, 0.5) && oDau?.getAttribute('aria-hidden') === 'true',
      `${oDau?.style.width} · ${oCuoi?.style.width}`);
    check('ô đứng hình là HÌNH, không là control: pointer-events-none, không nút bên trong',
      !!oDau && oDau.className.includes('pointer-events-none') && oDau.querySelectorAll('button,input,[role="button"]').length === 0);
    const anh = host.querySelector('[data-seg-id="K1"] [data-clip-anh]') as HTMLElement | null;
    check(`băng ảnh K1 thụt đúng hai phần giữ (dải phim là footage): trái ${anh?.style.paddingLeft} · phải ${anh?.style.paddingRight}`,
      gan(Number.parseFloat(anh?.style.paddingLeft ?? 'NaN'), 0.5 * pps, 0.01) && gan(Number.parseFloat(anh?.style.paddingRight ?? 'NaN'), 1 * pps, 0.01));
    const anh2 = host.querySelector('[data-seg-id="K2"] [data-clip-anh]') as HTMLElement | null;
    check('ĐỐI CHỨNG: thẻ K2 (không giữ) không có ô đứng hình, băng ảnh không mang thuộc tính style',
      host.querySelectorAll('[data-seg-id="K2"] [data-giu-khung-vung]').length === 0 && !!anh2 && !anh2.hasAttribute('style'),
      anh2?.getAttribute('style') ?? '');

    /* K4 · DẢI SÓNG là footage: nguồn CÓ tiếng, thẻ đủ rộng cho hàng sóng (dàn cảnh của `check:cut:tachtieng`:
       SegmentCard THẬT, nguồn khai thẳng vào `sources`, 40 px/s). Hộp sóng thụt đúng hai phần giữ — kéo giãn cả thẻ
       là sóng hứa tiếng trong phần giữ (file ra im) và đỉnh sóng lệch sớm đúng phần giữ đầu. */
    {
      const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');
      const aud = { index: 1, codecType: 'audio', codecName: 'aac' };
      const probe = { durationSec: 60, startTimeSec: 0, sizeBytes: 30_000_000, formatName: 'mov,mp4', bitrateBps: 0, streams: [aud], audio: aud };
      const hopSong = async (seg: VideoSegment) => {
        useStore.setState({
          sources: [{ id: 'nguon-S', ref: { ...K, sizeBytes: 30_000_000 }, probe, url: 'asset://s.mp4' }],
          segments: [seg], musicTracks: [], overlays: [], videoUrl: 'asset://s.mp4',
        } as never);
        const h = win.document.createElement('div');
        win.document.body.appendChild(h);
        const r = createRoot(h);
        await act(async () => {
          r.render(React.createElement(SegmentCard, { segment: seg, index: 0, pixelsPerSecond: 40, viewLeftPx: 0, viewWidthPx: 0 } as never));
        });
        const el = (h.querySelector(`[data-song-clip="${seg.id}"]`) as HTMLElement | null)?.parentElement ?? null;
        const ketQua = el ? { co: true, style: el.getAttribute('style'), left: Number.parseFloat(el.style.left), right: Number.parseFloat(el.style.right) } : { co: false, style: null, left: NaN, right: NaN };
        await act(async () => r.unmount());
        h.remove();
        return ketQua;
      };
      const s1 = await hopSong(clip({ id: 'S1', startTime: 10, endTime: 20, timelineStart: 0, sourceId: 'nguon-S', giuKhung: { dau: 1, cuoi: 2 } }));
      check(`hộp sóng S1 (giữ đầu 1 · cuối 2, 40 px/s) thụt trái ${s1.left} px · phải ${s1.right} px = phần giữ × pps`,
        s1.co && gan(s1.left, 40, 1e-6) && gan(s1.right, 80, 1e-6), s1.co ? String(s1.style) : 'không thấy hàng sóng');
      const s2 = await hopSong(clip({ id: 'S2', startTime: 10, endTime: 20, timelineStart: 0, sourceId: 'nguon-S' }));
      check('ĐỐI CHỨNG: hộp sóng S2 (không giữ) không mang thuộc tính style — sóng ăn trọn thẻ như cũ',
        s2.co && s2.style === null, s2.co ? String(s2.style) : 'không thấy hàng sóng');
    }
    await act(async () => root.unmount());
  }

  console.log(`\n${passed + failed} phép`);
  if (failed > 0) {
    console.error(`✗ check:cut:giukhung — ${failed} phép ĐỎ`);
    process.exit(1);
  }
  console.log(`✓ check:cut:giukhung — ${passed} phép XANH`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

