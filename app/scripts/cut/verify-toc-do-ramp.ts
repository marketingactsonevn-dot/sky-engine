/**
 * GATE: ĐƯỜNG TỐC ĐỘ (speed ramp) — HM-FC-08 (24/09/2026). Chạy: `npm run check:cut:tocdo:ramp`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI GÌ ĐƯỢC CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `TocDoClip.duong = [{x, v}…]` (x = phần bề dài footage trên thước, v = 0,25…4) — sáu preset (Montage · Hero ·
 * Bullet · Jump Cut · Flash In · Flash Out). `rate` = trung bình (diện tích dưới đường) nên mọi phép «clip dài bao
 * nhiêu» đúng sẵn; phép «giây này là khung nào» đi qua `giayNguonTheoDuong`/`giayRaTheoDuong`. Vắng = mọi dự án cũ
 * đúng từng byte cũ. Mười khối:
 *   §A THUẦN — preset, chuẩn hoá (phẳng ⇒ hằng, rác, neo, kẹp), diện tích ↔ nghịch đảo (10 000 ca), chẻ đường tái tạo
 *      ĐÚNG ánh xạ cũ (không quy về trung bình).
 *   §B THƯỚC ↔ NGUỒN — `segmentQueries`/`timeMap` theo đường, kể cả giữ khung; IDENTITY 5 000 clip không ramp so với
 *      CÔNG THỨC CŨ viết lại tại đây.
 *   §C CON DẤU — ô 21 mang đường; preset khác ⇒ con dấu khác; đường phẳng ⇒ con dấu của tốc độ hằng.
 *   §D LUẬT CẬP NHẬT — `toc-do` chuẩn hoá (rate = trung bình, luôn giữ cao độ); `goc-duong-cong` dời đúng L·x.
 *   §E ARGV — retime đường ở ĐẦU nhánh hình, không `setpts=PTS/rate` cuối; cửa sổ lớp phủ / `tpad` theo giờ RA;
 *      tiếng một `atempo` có lệnh; `-t` = S / trung bình. ĐỐI CHỨNG DƯƠNG: đường phẳng v = 1 ⇒ argv TRÙNG BYTE clip
 *      không tốc độ; phẳng v = 2 ⇒ trùng byte clip 2×.
 *   §F FILE RA THẬT (sidecar) — nguồn mã hoá CHỈ SỐ KHUNG + tiếng chirp (tần số tức thời = giây nguồn): sáu preset,
 *      pts khung ra ≡ `giayRaTheoDuong` ±2 ms; độ dài hình/tiếng = ∫1/v ±1 khung; giờ nguồn của tiếng ±45 ms, lệch
 *      trung bình ±25 ms; bao tiếng liền (không hụt/không gai). Đối chứng dương: bàn đo bắt được lệch khi phá.
 *   §G PHỤ ĐỀ — `.ass` dời cue qua đường; lane/khung xem cùng hàm.
 *   §H STORE — preset ghi qua `setSegmentTocDo`; tốc độ hằng bỏ đường; cắt clip ramp ⇒ hai nửa tái tạo ánh xạ; Q/W
 *      giữ phần đường còn lại; tách tiếng clip ramp bị từ chối có lời; một bước undo.
 *   §I FILE DỰ ÁN — lưu/mở giữ đường; rác bị chuẩn hoá; file cũ (chỉ `rate`) y nguyên.
 *   §J GIAO DIỆN + KHUNG XEM — bảng clip thật trên jsdom (bộ chọn «Đường tốc độ», đồ thị, công tắc cao độ khoá);
 *      `tocDoPhatTai` lượng tử (số lần gán `playbackRate` trên đường Hero) và IDENTITY clip không ramp.
 *   §L PHÁT (VideoPlayer THẬT, thẻ giả có đồng hồ theo `playbackRate`) — thước bám `giayThuocTaiNguon(đồng hồ thẻ)` kể cả
 *      khi thẻ phát > 2× mà không báo rVFC (WKWebView, đo bản cài 2.9.0 25/09: thước 0,47× rồi đứng, mối nối bị bỏ qua).
 *      RED ON THE OLD CODE (the previous VideoPlayer): L2 ×3 · L3 ×2 · L5 = 6 checks; controls L1/L4 green on both.
 *
 * RED ON THE OLD CODE: code without `duong`/`chuanDuongTocDo`/the path `setpts` filter ⇒ §A–§J red.
 * PHÁ CỐ Ý — các đối chứng nằm NGAY TRONG gate này, chạy lại được không cần mã cũ:
 *   · §E: đường phẳng v = 1 / v = 2 ⇒ argv trùng BYTE clip không tốc độ / 2× hằng (phép retime lệch một ký tự là đỏ);
 *   · §F: tiếng Hero đi tốc độ HẰNG trung bình 0,8875× (thứ một bản «quy về trung bình» làm) ⇒ bàn đo tiếng phải thấy
 *     lệch > 300 ms; «atempo=2,atempo=0.5» ⇒ méo phổ > 3 dB LSD;
 *   · §K: `SKY_DONG_HO_LECH=1 npm run check:cut:tocdo:ramp` đẩy đầu đọc mảnh nhóm gộp lệch MỘT khung nguồn (`dongHoMau.ts`
 *     `lechPhaThu`) ⇒ các phép đồng hồ §K phải ĐỎ (đo 25/09 sau 3.1: 4 phép §K đỏ, 110 phép còn lại xanh; không đặt
 *     biến ⇒ 114 xanh); argv bỏ mồi siêu âm ⇒ mép sau đoạn chậm lệch > 150 ms;
 *   · §L: mô hình thẻ rVFC khoẻ (L1/L4) là đối chứng xanh của mô hình WKWebView im rVFC > 2× (L2/L3/L5).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { moMoiTruong } from './dom-that';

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
  const td = await import('../../src/cut/core/tocDo');
  const sq = await import('../../src/cut/core/segmentQueries');
  const gk = await import('../../src/cut/core/giuKhung');
  const fp = await import('../../src/cut/core/fingerprint');
  const L = await import('../../src/cut/core/luatCapNhat');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const fa = await import('../../src/cut/engine/ffmpegArgs');
  const { buildCutArgs } = fa;
  const mes = await import('../../src/cut/services/mediaExportService');
  const tm = await import('../../src/cut/store/timeMap');
  const pdl = await import('../../src/cut/core/phuDeLane');
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  type ClipAddIns = import('../../src/cut/engine/types').ClipAddIns;
  type DiemTocDo = import('../../src/cut/core/tocDo').DiemTocDo;

  const mau = (id: string) => td.DUONG_TOC_DO_MAU.find((m) => m.id === id)!.diem;
  const HERO = mau('hero');
  const ramp = (diem: readonly DiemTocDo[]) => td.chuanTocDo({ rate: 1, giuCaoDo: true, duong: diem });
  const clip = (p: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c', startTime: 10, endTime: 20, timelineStart: 5, tag: 'C', isRetained: true, ...p }) as VideoSegment;

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§A — thuần: preset, chuẩn hoá, diện tích ↔ nghịch đảo, chẻ đường');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const tbMongDoi: Record<string, number> = { montage: 1.35, hero: 0.8875, bullet: 2.73, jumpCut: 1.15, flashIn: 1.825, flashOut: 1.825 };
    check('sáu preset đúng thứ tự menu (Montage · Hero · Bullet · Jump Cut · Flash In · Flash Out)',
      td.DUONG_TOC_DO_MAU.map((m) => m.ten).join('|') === 'Montage|Hero|Bullet|Jump Cut|Flash In|Flash Out');
    for (const m of td.DUONG_TOC_DO_MAU) {
      const c = td.chuanDuongTocDo(m.diem);
      check(`preset ${m.ten}: đã chuẩn hoá sẵn (chuẩn hoá lại = chính nó) · trung bình ${td.tbDuong(m.diem).toFixed(4)} · nhận diện lại`,
        JSON.stringify(c) === JSON.stringify(m.diem) && gan(td.tbDuong(m.diem), tbMongDoi[m.id], 1e-12) && td.duongMauCua(c) === m.id);
    }
    check('mọi tốc độ preset trong dải 0,25…4 (cùng dải tốc độ hằng)', td.DUONG_TOC_DO_MAU.every((m) => m.diem.every((p) => p.v >= 0.25 && p.v <= 4)));
    check('đường phẳng ⇒ null (là tốc độ hằng)', td.chuanDuongTocDo([{ x: 0, v: 2 }, { x: 1, v: 2 }]) === null);
    check('rác: không mảng / rỗng / > 16 điểm / không điểm hợp lệ ⇒ null',
      td.chuanDuongTocDo('x') === null && td.chuanDuongTocDo([]) === null
        && td.chuanDuongTocDo(Array.from({ length: 17 }, (_, i) => ({ x: i / 16, v: 1 + (i % 2) }))) === null
        && td.chuanDuongTocDo([{ x: 'a', v: 1 }, { x: 0.5, v: -1 }]) === null);
    check('neo hai đầu + kẹp + xếp + làm tròn 9 chữ số + trùng x giữ điểm SAU',
      JSON.stringify(td.chuanDuongTocDo([{ x: 0.7, v: 9 }, { x: 0.2, v: 0.1 }, { x: 0.7, v: 3 }, { x: 0.4, v: 1.23456789012 }]))
        === JSON.stringify([{ x: 0, v: 0.25 }, { x: 0.2, v: 0.25 }, { x: 0.4, v: 1.23456789 }, { x: 0.7, v: 3 }, { x: 1, v: 3 }]));
    check('chuanTocDo không đường ⇒ ĐÚNG tocDoHangSo (IDENTITY)',
      JSON.stringify(td.chuanTocDo({ rate: 2, giuCaoDo: false })) === JSON.stringify(td.tocDoHangSo(2, false))
        && JSON.stringify(td.chuanTocDo({ rate: 9 })) === JSON.stringify(td.tocDoHangSo(9, true)));
    check('chuanTocDo đường phẳng v = 2 ⇒ tốc độ hằng 2× (không trường duong)',
      JSON.stringify(td.chuanTocDo({ rate: 1, giuCaoDo: true, duong: [{ x: 0, v: 2 }, { x: 1, v: 2 }] })) === '{"rate":2,"giuCaoDo":true}');
    const h = ramp(HERO);
    check('chuanTocDo Hero ⇒ rate = trung bình 0,8875 · giữ cao độ luôn true · đường giữ nguyên',
      gan(h.rate, 0.8875, 1e-12) && h.giuCaoDo === true && td.chuanTocDo({ rate: 1, giuCaoDo: false, duong: HERO }).giuCaoDo === true && h.duong?.length === 5);
    check('chuanTocDo đường hỏng (chuỗi) ⇒ rơi về tốc độ hằng của `rate`', JSON.stringify(td.chuanTocDo({ rate: 2, duong: 'x' })) === JSON.stringify(td.tocDoHangSo(2)));
    check('laTocDoThuong: có đường ⇒ false dù trung bình = 1 (đường tuỳ chỉnh đối xứng)',
      !td.laTocDoThuong(ramp([{ x: 0, v: 0.5 }, { x: 0.5, v: 1.5 }, { x: 1, v: 0.5 }]) as never) && gan(td.tbDuong([{ x: 0, v: 0.5 }, { x: 0.5, v: 1.5 }, { x: 1, v: 0.5 }]), 1));
    check('rateCuaClip: có đường ⇒ tính LẠI từ đường (không tin `rate` lưu); không đường ⇒ kepTocDo(rate)',
      gan(td.rateCuaClip({ tocDo: { rate: 3, giuCaoDo: true, duong: HERO } }), 0.8875) && td.rateCuaClip({ tocDo: { rate: 9, giuCaoDo: true } }) === 4);

    const r = mulberry32(8);
    let lechNgh = 0;
    let lechClip = 0;
    for (let i = 0; i < 10000; i += 1) {
      const m = td.DUONG_TOC_DO_MAU[i % 6].diem;
      const x = r();
      lechNgh = Math.max(lechNgh, Math.abs(td.xTaiTieuThu(m, td.tieuThuTaiX(m, x)) - x));
      const S = 0.5 + r() * 30;
      const t = (r() * 1.4 - 0.2) * (S / td.tbDuong(m));
      lechClip = Math.max(lechClip, Math.abs(td.giayRaTheoDuong(m, S, td.giayNguonTheoDuong(m, S, t)) - t));
    }
    check(`nghịch đảo diện tích: 10 000 ca, lệch x lớn nhất ${lechNgh.toExponential(1)} < 1e-9`, lechNgh < 1e-9);
    check(`giây RA ↔ giây nguồn (kể cả ngoại suy ngoài [0, L]): lệch ${lechClip.toExponential(1)} < 1e-9`, lechClip < 1e-9);
    check('diện tích Hero tới 0,5 = 0,35 + 0,15·(1+0,25)/2 (hình thang, chính xác)', gan(td.tieuThuTaiX(HERO, 0.5), 0.35 + 0.15 * 0.625, 1e-12));
    check('tocDoTaiX Hero: 0,425 ⇒ 0,625 (nội suy thẳng) · 0,5 ⇒ 0,25', gan(td.tocDoTaiX(HERO, 0.425), 0.625, 1e-12) && gan(td.tocDoTaiX(HERO, 0.5), 0.25));

    // Chẻ đường: hai nửa tái tạo ĐÚNG ánh xạ cũ.
    let lechChe = 0;
    for (let i = 0; i < 600; i += 1) {
      const m = td.DUONG_TOC_DO_MAU[i % 6].diem;
      const S = 10;
      const Lc = S / td.tbDuong(m);
      const xc = 0.05 + r() * 0.9;
      const { trai, phai } = td.cheDuongTocDo(m, xc);
      const Str = Lc * td.tieuThuTaiX(m, xc);
      const Sph = S - Str;
      for (let k = 0; k <= 10; k += 1) {
        const t1 = (k / 10) * Lc * xc;
        lechChe = Math.max(lechChe, Math.abs(td.giayNguonTheoDuong(trai, Str, t1) - td.giayNguonTheoDuong(m, S, t1)));
        const t2 = (k / 10) * Lc * (1 - xc);
        lechChe = Math.max(lechChe, Math.abs(Str + td.giayNguonTheoDuong(phai, Sph, t2) - td.giayNguonTheoDuong(m, S, Lc * xc + t2)));
      }
      lechChe = Math.max(lechChe, Math.abs(Str / td.tbDuong(trai) - Lc * xc), Math.abs(Sph / td.tbDuong(phai) - Lc * (1 - xc)));
    }
    check(`chẻ đường (600 nhát, 6 preset): hai nửa tái tạo ánh xạ + độ dài, lệch ${lechChe.toExponential(1)} < 1e-9 (không quy về trung bình)`, lechChe < 1e-9);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§B — thước ↔ nguồn');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const c = clip({ tocDo: ramp(HERO) }); // nguồn [10,20), thước từ 5, dài 10/0,8875
    const Lc = 10 / 0.8875;
    check(`bề dài trên thước = 10 / 0,8875 = ${Lc.toFixed(4)} (exact · segmentDuration · footage)`,
      gan(sq.exactTimelineDuration(c), Lc, 1e-12) && gan(sq.segmentDuration(c), Lc, 1e-12) && gan(sq.doDaiFootageTrenThuoc(c), Lc, 1e-12));
    const t = 5 + Lc * 0.45; // trên dốc xuống (Hero đối xứng: ở đúng 0,5 diện tích trùng trung bình — không phân biệt được)
    check('giayNguonTaiThuoc trên dốc = diện tích dưới đường (10 + L·C(0,45)), KHÔNG phải trung bình',
      gan(sq.giayNguonTaiThuoc(c, t), 10 + Lc * td.tieuThuTaiX(HERO, 0.45), 1e-9) && !gan(sq.giayNguonTaiThuoc(c, t), 10 + Lc * 0.45 * 0.8875, 1e-2));
    check('giayThuocTaiNguon là chiều ngược (nguồn 14,9 ⇔ thước)', gan(sq.giayNguonTaiThuoc(c, sq.giayThuocTaiNguon(c, 14.9)), 14.9, 1e-9));
    check('timeMap.locateTimeline đọc cùng ánh xạ', gan(tm.locateTimeline([c], t, null)?.sourceTime ?? -1, sq.giayNguonTaiThuoc(c, t), 1e-12));
    const cg = clip({ tocDo: ramp(HERO), giuKhung: { dau: 1, cuoi: 2 } });
    check('ramp + giữ khung: dài L + 3; phần giữ đầu đứng ở khung đầu; footage bắt đầu sau 1 s',
      gan(sq.exactTimelineDuration(cg), Lc + 3, 1e-12) && sq.giayNguonTaiThuoc(cg, 5.5) === 10 && gan(sq.giayNguonTaiThuoc(cg, 6 + Lc * 0.5), 10 + Lc * td.tieuThuTaiX(HERO, 0.5), 1e-9));
    check('ramp + giữ cuối: thước sau footage ⇒ khung cuối (endTime − 1 ms)', gan(sq.giayNguonTaiThuoc(cg, 6 + Lc + 0.5), 20 - gk.LUI_KHUNG_CUOI_SEC));
    check('doDaiRaCuaManh (phía engine) = L + giữ', gan(gk.doDaiRaCuaManh({ start: 10, end: 20, addIns: { tocDo: ramp(HERO), giuKhung: { dau: 1 } } }), Lc + 1, 1e-12));

    /* IDENTITY: the OLD formula (before speed paths) rewritten here — never read from the guarded code. */
    const kep = (x: number) => Math.min(Math.max(x, 0.25), 4);
    const r = mulberry32(21);
    let lech = 0;
    for (let i = 0; i < 5000; i += 1) {
      const s = 100 * r();
      const e = s + 0.3 + 20 * r();
      const rate = r() < 0.3 ? 1 : 0.25 + 3.75 * r();
      const giu = r() < 0.3 ? { dau: Math.round(r() * 3000) / 1000, cuoi: Math.round(r() * 3000) / 1000 } : undefined;
      const k = clip({ startTime: s, endTime: e, timelineStart: 50 * r(), tocDo: rate === 1 ? undefined : { rate, giuCaoDo: true }, giuKhung: giu });
      const dau = giu?.dau ?? 0;
      const tt = k.timelineStart + r() * ((e - s) / kep(rate) + dau);
      const cu = !giu ? s + (tt - k.timelineStart) * kep(rate) : null;
      const moi = sq.giayNguonTaiThuoc(k, tt);
      if (cu !== null && moi !== cu) lech += 1;
      if (sq.giayThuocTaiNguon(k, s + 1) !== k.timelineStart + dau + 1 / kep(rate)) lech += 1;
      if (sq.segmentDuration(k) !== Math.max(0.2, (e - s) / kep(rate) + (giu ? giu.dau + giu.cuoi : 0))) lech += 1;
      if (sq.tocDoPhatTai(k, tt) !== kep(rate)) lech += 1;
    }
    check('IDENTITY 5 000 clip không ramp: giayNguonTaiThuoc · giayThuocTaiNguon · segmentDuration · tocDoPhatTai trùng BIT công thức cũ', lech === 0, `${lech} lệch`);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§C — con dấu (ô 21)');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const oi = (s: VideoSegment) => fp.segmentFingerprint(s, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS).split('|');
    const thuong = oi(clip());
    const hero = oi(clip({ tocDo: ramp(HERO) }));
    const bullet = oi(clip({ tocDo: ramp(mau('bullet')) }));
    // Ô 21 tìm theo NỘI DUNG (clip 2× hằng ⇒ «2.000p»), không đếm từ cuối — HEAD đã thêm ô 24 (HDR) sau
    // ô 21 nên «thứ tư từ cuối» của bản WIP trỏ nhầm sang ô 22.
    const i21 = oi(clip({ tocDo: { rate: 2, giuCaoDo: true } })).indexOf('2.000p');
    check('tìm được ô 21 (clip 2× hằng mang «2.000p»)', i21 > 0, String(i21));
    check('ô 21 mang trung bình + điểm đường: «0.887p@0,1;0.35,1;0.5,0.25;0.65,1;1,1» — KHÁC tốc độ hằng cùng trung bình («0.887p»)',
      hero[i21] === '0.887p@0,1;0.35,1;0.5,0.25;0.65,1;1,1' && oi(clip({ tocDo: { rate: 0.8875, giuCaoDo: true } }))[i21] === '0.887p', hero[i21]);
    check('preset khác ⇒ con dấu khác; clip thường rỗng', hero.join('|') !== bullet.join('|') && thuong[i21] === '');
    const phang = td.chuanTocDo({ rate: 1, giuCaoDo: true, duong: [{ x: 0, v: 2 }, { x: 1, v: 2 }] });
    check('đường phẳng 2 ⇒ con dấu TRÙNG clip 2× hằng (không stale oan)', oi(clip({ tocDo: phang })).join('|') === oi(clip({ tocDo: { rate: 2, giuCaoDo: true } })).join('|'));
    check('ramp + giữ khung chung ô 21: «…@…~giu1.000/0.000»', oi(clip({ tocDo: ramp(HERO), giuKhung: { dau: 1 } }))[i21].endsWith('~giu1.000/0.000'));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§D — luật cập nhật');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const cu = clip();
    const moi = L.apLuat(cu, { tocDo: { rate: 3, giuCaoDo: false, duong: HERO } }, { giayNguon: 0 });
    check('toc-do: đường chuẩn hoá, rate = trung bình (không tin 3), giữ cao độ true', gan(moi.tocDo?.rate ?? 0, 0.8875) && moi.tocDo?.giuCaoDo === true && moi.tocDo?.duong?.length === 5);
    const phang = L.apLuat(cu, { tocDo: { rate: 1, giuCaoDo: true, duong: [{ x: 0, v: 1 }, { x: 1, v: 1 }] } }, { giayNguon: 0 });
    check('toc-do: đường phẳng v = 1 ⇒ XOÁ trường (như 1×)', !('tocDo' in phang));
    const kb = clip({ tocDo: ramp(HERO), bienDoi: { duongCong: { x: [{ tSec: 7, giaTri: 40 }, { tSec: 8, giaTri: 60 }] } } as never });
    const nua = L.apLuat(kb, { startTime: 10 + (10 / 0.8875) * td.tieuThuTaiX(HERO, 0.5) }, { giayNguon: null });
    const Lc = 10 / 0.8875;
    check('goc-duong-cong: điểm vào dời tới giữa đường ⇒ mốc lùi đúng L·0,5 (giây RA của khung ấy trên ánh xạ cũ)',
      gan((nua.bienDoi?.duongCong as never as { x: Array<{ tSec: number; giaTri: number }> } | undefined)?.x?.find((m) => m.giaTri === 60)?.tSec ?? -1, 8 - Lc * 0.5, 1e-3),
      JSON.stringify(nua.bienDoi));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§E — argv');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  const argv = (addIns: ClipAddIns | undefined, extra: Record<string, unknown> = {}) =>
    buildCutArgs({ inputPath: '/in.mp4', outputPath: '/out.mp4', start: 10, end: 20, mode: 'copy', settings: { encoder: 'h264', quality: 23, overwrite: true } as never, probe: null, addIns, ...extra } as never);
  {
    const a = argv({ tocDo: ramp(HERO) });
    const s = a.join(' ');
    const fc = a[a.indexOf('-filter_complex') + 1] ?? '';
    check('ramp ⇒ có filtergraph (ép precise, không `-c copy`)', a.includes('-filter_complex') && !s.includes('-c copy'));
    check(`-t = 10 / 0,8875 = ${(10 / 0.8875).toFixed(3)}`, /-t 00:00:11\.26[78]|-t 11\.26[78]/.test(s), s.slice(0, 200));
    check('retime đường NGAY SAU [vbase]: `[vbase]setpts=\'(if(lt(T,…)…)/TB\'[vramp]`',
      fc.startsWith("[0:v]setpts=PTS-STARTPTS[vbase];[vbase]setpts='(if(lt(T,") && fc.includes(")/TB'[vramp]"), fc.slice(0, 160));
    check('KHÔNG còn `setpts=PTS/<rate>` cuối nhánh (tốc độ hằng mới có)', !/setpts=PTS\/[0-9]/.test(fc));
    check('tiếng: aresample 48k → MỒI siêu âm (aeval) → asetnsamples 480 → asendcmd → atempo@skyrampa → asetnsamples → asendcmd → atempo@skyrampb → lọc bỏ mồi (aresample 40k → 48k) (Hero xuống 0,25× ⇒ mắt B hai nấc 1/0,5, đoạn 1× qua hai mắt tempo 1)',
      /\[0:a\]asetpts=PTS-STARTPTS,aresample=48000,aeval=exprs='val\(ch\)\+0\.003\*sin\([^']+\)':c=same,asetnsamples=n=480:p=0,asendcmd=c='[^']+',atempo@skyrampa=tempo=1,asetnsamples=n=480:p=0,asendcmd=c='[^']+',atempo@skyrampb=tempo=1,aresample=40000,aresample=48000,/.test(fc), fc.slice(fc.indexOf('[0:a]'), fc.indexOf('[0:a]') + 400));
    const m = argv({ tocDo: ramp(mau('montage')) }).join(' ');
    check('Montage (0,5…2×) MỘT mắt có lệnh, không mắt thứ hai', m.includes('atempo@skyrampa=tempo=1') && !m.includes('skyrampb') && !m.includes('atempo=0.5'));
    const anh = argv({ tocDo: ramp(HERO), images: [{ path: '/logo.png', startSec: 1, endSec: 2, positionX: 50, positionY: 50, opacity: 1, heightPercent: 20 }] } as never).join(' ');
    const anh2 = argv({ tocDo: { rate: 2, giuCaoDo: true }, images: [{ path: '/logo.png', startSec: 1, endSec: 2, positionX: 50, positionY: 50, opacity: 1, heightPercent: 20 }] } as never).join(' ');
    check('cửa sổ lớp phủ trên clip ramp ở giờ RA (between(t,1,2)); đối chứng 2× hằng vẫn ×rate (between(t,2,4))',
      anh.includes("enable='between(t,1,2)'") && anh2.includes("enable='between(t,2,4)'"));
    const giu = argv({ tocDo: ramp(HERO), giuKhung: { dau: 1, cuoi: 2 } }).join(' ');
    check('ramp + giữ khung: `tpad` theo giây RA (1 / 2, không ×rate), `trim=end=L` sau retime',
      giu.includes('[vramp]trim=end=11.2676,tpad=start_mode=clone:start_duration=1:stop_mode=clone:stop_duration=2[vgiu]'), giu.slice(giu.indexOf('[vramp]'), giu.indexOf('[vramp]') + 120));
    /* ĐỐI CHỨNG DƯƠNG: đường phẳng qua `chuanTocDo` ⇒ argv TRÙNG BYTE clip không ramp. */
    const phang1 = td.chuanTocDo({ rate: 1, giuCaoDo: true, duong: [{ x: 0, v: 1 }, { x: 1, v: 1 }] });
    check('ĐỐI CHỨNG: đường phẳng v = 1 ⇒ argv trùng BYTE clip không tốc độ (`-c copy`)',
      JSON.stringify(argv(td.laTocDoThuong(phang1) ? undefined : { tocDo: phang1 })) === JSON.stringify(argv(undefined)));
    const phang2 = td.chuanTocDo({ rate: 1, giuCaoDo: true, duong: [{ x: 0, v: 2 }, { x: 0.5, v: 2 }, { x: 1, v: 2 }] });
    check('ĐỐI CHỨNG: đường phẳng v = 2 ⇒ argv trùng BYTE clip 2× hằng', JSON.stringify(argv({ tocDo: phang2 })) === JSON.stringify(argv({ tocDo: { rate: 2, giuCaoDo: true } })));
    check('coHieuUngTiengGoc / conGiDeNung nhận ramp (dọn sân hỏng không rơi về copy)', fa.coHieuUngTiengGoc({ tocDo: ramp(HERO) } as never) && fa.conGiDeNung({ tocDo: ramp(HERO) } as never));
    const r = mes.resolveClipAddIns(clip({ tocDo: ramp(HERO) }), { overlays: [], musicTracks: [] } as never);
    check('resolveClipAddIns chuyển nguyên đường xuống engine', r.addIns?.tocDo?.duong?.length === 5 && r.burnsIn);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§F — FILE RA THẬT (sidecar): chỉ số khung + chirp');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    check('có ffmpeg + ffprobe sidecar', false, FFMPEG);
  } else {
    const san = mkdtempSync(join(tmpdir(), 'sky-tocdo-ramp-'));
    try {
      /* Nguồn 12 s 30 fps: ba ô xám mã hoá CHỈ SỐ KHUNG (n mod 16, ⌊n/16⌋ mod 16, ⌊n/256⌋ — mỗi ô 16 mức, chịu được
         nén), ffv1 không mất; tiếng chirp 300→3900 Hz (tần số tức thời 300 + 300·t ⇒ tần số ĐỌC RA giây nguồn — không
         dùng «đồng hồ màu» theo giây của Concat: phân giải 1 s). */
      const nguon = join(san, 'nguon.mkv');
      const r0 = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'lavfi', '-i', "color=c=black:s=192x64:r=30:d=12,format=gray,geq=lum='if(lt(X,64),mod(N,16)*16+8,if(lt(X,128),mod(floor(N/16),16)*16+8,floor(N/256)*16+8))'",
        '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*(300*t+150*t*t))':s=48000:d=12",
        '-c:v', 'ffv1', '-c:a', 'pcm_s16le', nguon], { encoding: 'utf8' });
      check('dựng nguồn 12 s (chỉ số khung + chirp)', r0.status === 0, r0.stderr);
      const soKhung = (raw: Buffer): number[] => {
        const n = Math.floor(raw.length / (192 * 64));
        const ra: number[] = [];
        for (let k = 0; k < n; k += 1) {
          const o = (c: number) => {
            let t = 0;
            for (let y = 16; y < 48; y += 1) for (let x = c * 64 + 16; x < c * 64 + 48; x += 1) t += raw[k * 192 * 64 + y * 192 + x];
            return Math.round((t / (32 * 32) - 8) / 16);
          };
          ra.push(o(0) + 16 * o(1) + 256 * o(2));
        }
        return ra;
      };
      /* Tần số tức thời quanh giây t: đếm điểm qua 0 (nội suy tuyến tính) trong cửa sổ 50 ms. */
      const tanSo = (pcm: Int16Array, t: number): number => {
        const a = Math.max(1, Math.round((t - 0.025) * 48000));
        const b = Math.min(pcm.length - 1, Math.round((t + 0.025) * 48000));
        const qua: number[] = [];
        for (let i = a; i < b; i += 1) {
          const u = pcm[i - 1];
          const v = pcm[i];
          if ((u < 0 && v >= 0) || (u >= 0 && v < 0)) qua.push(i - 1 + u / (u - v));
        }
        return qua.length < 3 ? Number.NaN : (qua.length - 1) / (2 * ((qua[qua.length - 1] - qua[0]) / 48000));
      };
      const doDai = (f: string, s: 'v' | 'a') => Number(spawnSync(FFPROBE, ['-v', 'error', '-select_streams', `${s}:0`, '-show_entries', 'stream=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim());
      const ketQua: string[] = [];
      for (const m of td.DUONG_TOC_DO_MAU) {
        const duong = m.diem;
        const S = 10;
        const Lc = S / td.tbDuong(duong);
        const out = join(san, `${m.id}.mp4`);
        const args = buildCutArgs({ inputPath: nguon, outputPath: out, start: 0, end: S, mode: 'precise', settings: { encoder: 'h264', quality: 20, overwrite: true } as never, probe: { durationSec: 12, video: { width: 192, height: 64, fps: 30 }, audio: { channels: 1, sampleRate: 48000 } } as never, addIns: { tocDo: ramp(duong) } });
        const p = spawnSync(FFMPEG, args, { encoding: 'utf8' });
        if (p.status !== 0) { check(`${m.ten}: render`, false, p.stderr.slice(-300)); continue; }
        const v = doDai(out, 'v');
        const a = doDai(out, 'a');
        const okDai = Math.abs(v - Lc) <= 1 / 30 + 1e-3 && Math.abs(a - Lc) <= 1 / 30 + 1e-3;

        /* pts: chạy CHÍNH filtergraph của argv, thả pts đi thẳng (`passthrough`) để đọc giờ RA từng khung. */
        const fc = args[args.indexOf('-filter_complex') + 1];
        const maps: string[] = [];
        args.forEach((x, i) => { if (x === '-map') maps.push('-map', args[i + 1]); });
        const mk = join(san, `${m.id}.mkv`);
        const q = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-i', nguon, '-filter_complex', fc, ...maps, '-t', Lc.toFixed(6), '-fps_mode', 'passthrough', '-enc_time_base:v', '1:90000', '-c:v', 'ffv1', '-c:a', 'pcm_s16le', mk], { encoding: 'utf8' });
        let lechPts = Number.POSITIVE_INFINITY;
        if (q.status === 0) {
          const raw = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', mk, '-map', '0:v', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 28 }).stdout as Buffer;
          const idx = soKhung(raw);
          const pts = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', mk], { encoding: 'utf8', maxBuffer: 1 << 24 }).stdout.split(/\s+/).filter(Boolean).map(Number);
          lechPts = 0;
          for (let k = 0; k < Math.min(idx.length, pts.length); k += 1) lechPts = Math.max(lechPts, Math.abs(pts[k] - td.giayRaTheoDuong(duong, S, idx[k] / 30)));
        }

        /* Tiếng: giờ nguồn đọc từ tần số chirp của FILE RA, so `giayNguonTheoDuong`, quy ra giây RA (chia tốc độ). */
        const pcmBuf = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', out, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }).stdout as Buffer;
        const pcm = new Int16Array(pcmBuf.buffer, pcmBuf.byteOffset, Math.floor(pcmBuf.length / 2));
        const lech: number[] = [];
        for (let t = 0.15; t < Lc - 0.15; t += Lc / 120) {
          const f = tanSo(pcm, t);
          if (!Number.isFinite(f)) continue;
          lech.push(((f - 300) / 300 - td.giayNguonTheoDuong(duong, S, t)) / td.tocDoTaiX(duong, t / Lc));
        }
        const maxLech = Math.max(...lech.map(Math.abs)) * 1000;
        const tbLech = (lech.reduce((x, y) => x + y, 0) / lech.length) * 1000;
        /* Bao tiếng: RMS mỗi 5 ms giữa file — hụt (pha đứt ở mối, khe) hay gai (tiếng click) đều lộ. */
        const w = 240;
        const rms: number[] = [];
        for (let i = Math.round(0.1 * 48000); i + w < pcm.length - Math.round(0.1 * 48000); i += w) {
          let e = 0;
          for (let j = i; j < i + w; j += 1) e += (pcm[j] / 32768) ** 2;
          rms.push(Math.sqrt(e / w));
        }
        const sx = [...rms].sort((x, y) => x - y);
        const trung = sx[Math.floor(sx.length / 2)];
        const bao = { thap: sx[0] / trung, cao: sx[sx.length - 1] / trung };
        ketQua.push(`${m.id} ${maxLech.toFixed(0)}/${tbLech.toFixed(0)}ms`);
        check(`${m.ten}: dài hình ${v.toFixed(3)} · tiếng ${a.toFixed(3)} ≈ L ${Lc.toFixed(3)} (±1 khung) · pts khung ≡ giayRaTheoDuong lệch ${(lechPts * 1000).toFixed(2)} ms ≤ 2 · tiếng lệch lớn nhất ${maxLech.toFixed(1)} ms ≤ 45, trung bình ${tbLech.toFixed(1)} ms (|·| ≤ 25) · bao ${bao.thap.toFixed(2)}…${bao.cao.toFixed(2)}`,
          okDai && lechPts <= 0.002 && maxLech <= 45 && Math.abs(tbLech) <= 25 && lech.length > 60 && bao.thap >= 0.85 && bao.cao <= 1.15,
          q.stderr?.slice(-200));
      }
      /* CHẤT LƯỢNG đoạn 1× của Hero (x < 0,35 — tốc độ 1): phổ tiếng ra (PCM, trước bộ mã AAC) so phổ NGUỒN cùng giây (LSD, dB, khung 2048
         Hann, dải 60 dB dưới đỉnh). Mắt B hai nấc ⇒ đoạn 1× đi qua hai `atempo` ở tempo 1 (gần trong suốt). ĐỐI
         CHỨNG DƯƠNG: cùng tiếng qua `atempo=2,atempo=0.5` (thiết kế đã bỏ) ⇒ bàn đo phải thấy méo. */
      {
        const fft = (re: Float64Array, im: Float64Array) => {
          const n = re.length;
          for (let i = 1, j = 0; i < n; i += 1) {
            let bit = n >> 1;
            for (; j & bit; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
          }
          for (let len = 2; len <= n; len <<= 1) {
            const g = (-2 * Math.PI) / len;
            for (let i = 0; i < n; i += len) {
              for (let k = 0; k < len / 2; k += 1) {
                const wr = Math.cos(g * k); const wi = Math.sin(g * k);
                const ur = re[i + k]; const ui = im[i + k];
                const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
                const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
                re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
              }
            }
          }
        };
        const pho = (pcm: Int16Array, i0: number): number[] => {
          const W = 2048;
          const re = new Float64Array(W);
          const im = new Float64Array(W);
          for (let i = 0; i < W; i += 1) re[i] = (pcm[i0 + i] / 32768) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (W - 1)));
          fft(re, im);
          return Array.from({ length: W / 2 }, (_, k) => 20 * Math.log10(Math.hypot(re[k], im[k]) + 1e-6));
        };
        const lsd = (a: Int16Array, b: Int16Array, tu: number, den: number): number => {
          const ds: number[] = [];
          for (let i0 = Math.round(tu * 48000); i0 + 2048 < Math.min(den * 48000, a.length, b.length); i0 += 1024) {
            const A = pho(a, i0);
            const B = pho(b, i0);
            const dinh = Math.max(...A);
            let e = 0; let n = 0;
            A.forEach((x, k) => { if (x > dinh - 60) { e += (x - B[k]) ** 2; n += 1; } });
            ds.push(Math.sqrt(e / Math.max(1, n)));
          }
          return ds.reduce((x, y) => x + y, 0) / ds.length;
        };
        const docPcm = (f: string, af?: string): Int16Array => {
          const b = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', f, '-map', '0:a', ...(af ? ['-af', af] : []), '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }).stdout as Buffer;
          return new Int16Array(b.buffer, b.byteOffset, Math.floor(b.length / 2));
        };
        /* Cùng mắt khổ mẫu cuối chuỗi (`AUDIO_MIX_FORMAT` — mono ⇒ stereo −3 dB mỗi kênh) cho cả hai vế: không có nó
           bàn đo đọc lệch MỨC 3 dB thành «méo» (đo 24/09: 3,08 dB giả, 0,65 dB thật). */
        const KHO = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';
        const goc = docPcm(nguon, KHO);
        const hero = docPcm(join(san, 'hero.mkv')); // bản `passthrough` PCM của CHÍNH filtergraph argv — không qua AAC
        const bo = docPcm(nguon, `atempo=2,atempo=0.5,${KHO}`);
        const dHero = lsd(goc, hero, 0.3, 3.6);
        const dBo = lsd(goc, bo, 0.3, 3.6);
        check(`chất lượng đoạn 1× của Hero: méo phổ ${dHero.toFixed(2)} dB LSD ≤ 1,5 (đối chứng dương «atempo=2,atempo=0.5» cùng bàn: ${dBo.toFixed(2)} dB > 3)`, dHero <= 1.5 && dBo > 3);
      }
      /* HM-FC-35 ghi «đường ramp là khuôn đồ thị KHÁC — đo lại trước khi quyết `aresample`»: ramp + NHẠC NỀN (amix)
         + khử ồn, sidecar thật — luồng tiếng ra phải dài đủ L (lỗi Concat: bản mix 2 s ghi thành ~40 ms). */
      {
        const nhac = join(san, 'nhac.wav');
        spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=14', '-ar', '44100', nhac]);
        const out = join(san, 'hero-nhac.mp4');
        const Lc = 10 / 0.8875;
        const args = buildCutArgs({ inputPath: nguon, outputPath: out, start: 0, end: 10, mode: 'precise', settings: { encoder: 'h264', quality: 20, overwrite: true } as never, probe: null,
          addIns: { tocDo: ramp(HERO), khuOn: 'vua', music: [{ path: nhac, startSec: 0, endSec: Lc, volume: 0.5 }] } as never });
        const p = spawnSync(FFMPEG, args, { encoding: 'utf8' });
        const a = doDai(out, 'a');
        check(`ramp + nhạc nền (amix) + khử ồn: tiếng ra ${a.toFixed(3)} s ≈ L ${Lc.toFixed(3)} (±1 khung) — không dính lỗi mix cụt (HM-FC-35), không cần \`aresample\` thêm`,
          p.status === 0 && Math.abs(a - Lc) <= 1 / 30 + 1e-3, p.stderr.slice(-300));
      }
      /* ĐỐI CHỨNG DƯƠNG của bàn đo tiếng: cùng nguồn, cùng Hero, nhưng tiếng đi tốc độ HẰNG trung bình (thứ một
         bản «quy về trung bình» sẽ làm) — bàn đo phải thấy lệch hàng trăm ms. */
      {
        const out = join(san, 'hero-hang.mp4');
        const args = buildCutArgs({ inputPath: nguon, outputPath: out, start: 0, end: 10, mode: 'precise', settings: { encoder: 'h264', quality: 20, overwrite: true } as never, probe: null, addIns: { tocDo: { rate: 0.8875, giuCaoDo: true } } });
        spawnSync(FFMPEG, args, { encoding: 'utf8' });
        const pcmBuf = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', out, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }).stdout as Buffer;
        const pcm = new Int16Array(pcmBuf.buffer, pcmBuf.byteOffset, Math.floor(pcmBuf.length / 2));
        const Lc = 10 / 0.8875;
        let maxL = 0;
        for (let t = 0.15; t < Lc - 0.15; t += Lc / 120) {
          const f = tanSo(pcm, t);
          if (Number.isFinite(f)) maxL = Math.max(maxL, Math.abs(((f - 300) / 300 - td.giayNguonTheoDuong(HERO, 10, t)) / td.tocDoTaiX(HERO, t / Lc)));
        }
        check(`ĐỐI CHỨNG DƯƠNG: tiếng quy về trung bình (0,8875× hằng) ⇒ bàn đo thấy lệch ${(maxL * 1000).toFixed(0)} ms > 300`, maxL > 0.3);
      }
      console.log(`    (lệch tiếng lớn nhất/trung bình: ${ketQua.join(' · ')})`);

      /* §M1 · BẢN DỰNG SẴN CỦA KHUNG XEM (26/09, làn F) — FILE THẬT: `buildBanDungRampArgs` trên cùng nguồn chỉ số khung + chirp,
         đoạn nguồn [1, 11) (cú `-ss` trước `-i` phải chính xác từng khung). Khung THỨ k của bản dựng (1×, 30 fps đều) được
         trình ở giây k/30 ⇒ khung nguồn nó mang phải là khung đường XIN tại đó: giờ RA của khung ấy (`giayRaTheoDuong`) nằm
         trong [k/30 − một khung nguồn ra, k/30 + nửa nhịp] (± 2 ms). Tiếng: cùng trần 45 / 25 ms của §F (cùng chuỗi `atempo`). */
      {
        const { buildBanDungRampArgs } = await import('../../src/cut/services/banDungRamp');
        const kq: string[] = [];
        for (const m of td.DUONG_TOC_DO_MAU) {
          const duong = m.diem;
          const S = 10;
          const DAU = 1;
          const dai = S / td.tbDuong(duong);
          const out = join(san, `ban-dung-${m.id}.mp4`);
          const p = spawnSync(FFMPEG, buildBanDungRampArgs({ inputPath: nguon, outputPath: out, start: DAU, S, dai, duong, fps: 30, coTieng: true }), { encoding: 'utf8' });
          if (p.status !== 0) { check(`§M1 ${m.ten}: dựng bản xem`, false, p.stderr.slice(-300)); continue; }
          const v = doDai(out, 'v');
          const a = doDai(out, 'a');
          const raw = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', out, '-map', '0:v', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 28 }).stdout as Buffer;
          const idx = soKhung(raw);
          let sai = 0;
          let ngoai = 0;
          for (let k = 0; k < idx.length; k += 1) {
            const t = k / 30;
            const e = td.giayRaTheoDuong(duong, S, idx[k] / 30 - DAU) - t;
            const duoi = -1 / (30 * td.tocDoTaiX(duong, Math.min(1, t / dai))) - 0.002;
            if (e < duoi || e > 1 / 60 + 0.002) ngoai += 1;
            sai = Math.max(sai, Math.abs(e));
          }
          const pcmBuf = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', out, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }).stdout as Buffer;
          const pcm = new Int16Array(pcmBuf.buffer, pcmBuf.byteOffset, Math.floor(pcmBuf.length / 2));
          const lech: number[] = [];
          for (let t = 0.15; t < dai - 0.15; t += dai / 120) {
            const f = tanSo(pcm, t);
            if (Number.isFinite(f)) lech.push(((f - 300) / 300 - DAU - td.giayNguonTheoDuong(duong, S, t)) / td.tocDoTaiX(duong, t / dai));
          }
          const maxLech = Math.max(...lech.map(Math.abs)) * 1000;
          const tbLech = (lech.reduce((x, y) => x + y, 0) / lech.length) * 1000;
          kq.push(`${m.id} ${(sai * 1000).toFixed(0)}ms/${maxLech.toFixed(0)}ms`);
          check(`§M1 ${m.ten}: bản xem dài hình ${v.toFixed(3)} · tiếng ${a.toFixed(3)} ≈ ${dai.toFixed(3)} (±1 khung); ${idx.length} khung đều 30 fps, ${ngoai} khung lệch khỏi khung đường xin (0) · lệch lớn nhất ${(sai * 1000).toFixed(1)} ms · tiếng lệch ${maxLech.toFixed(1)} ms ≤ 45 (tb ${tbLech.toFixed(1)}, |·| ≤ 25)`,
            Math.abs(v - dai) <= 1 / 30 + 1e-3 && Math.abs(a - dai) <= 1 / 30 + 0.03 && Math.abs(idx.length - Math.round(dai * 30)) <= 1 && ngoai === 0
              && lech.length > 60 && maxLech <= 45 && Math.abs(tbLech) <= 25);
        }
        console.log(`    (bản xem — lệch khung lớn nhất / lệch tiếng: ${kq.join(' · ')})`);
        /* ĐỐI CHỨNG DƯƠNG của bàn đo khung: bản xem dựng ở tốc độ HẰNG trung bình của Hero (thứ «quy về trung bình» làm) mà
           chấm theo đường Hero ⇒ phải thấy khung lệch. */
        {
          const S = 10;
          const tb = td.tbDuong(HERO);
          const dai = S / tb;
          const out = join(san, 'ban-dung-hang.mp4');
          spawnSync(FFMPEG, buildBanDungRampArgs({ inputPath: nguon, outputPath: out, start: 1, S, dai, duong: [{ x: 0, v: tb }, { x: 1, v: tb }], fps: 30, coTieng: false }), { encoding: 'utf8' });
          const raw = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', out, '-map', '0:v', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 28 }).stdout as Buffer;
          const idx = soKhung(raw);
          let ngoai = 0;
          idx.forEach((n, k) => {
            const e = td.giayRaTheoDuong(HERO, S, n / 30 - 1) - k / 30;
            if (e < -1 / (30 * td.tocDoTaiX(HERO, Math.min(1, k / 30 / dai))) - 0.002 || e > 1 / 60 + 0.002) ngoai += 1;
          });
          check(`§M1 ĐỐI CHỨNG DƯƠNG: bản xem tốc độ hằng trung bình, chấm theo đường Hero ⇒ ${ngoai}/${idx.length} khung lệch (> 100)`, ngoai > 100);
        }
      }
    } finally {
      rmSync(san, { recursive: true, force: true });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§G — phụ đề');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const s = clip({ id: 'p', startTime: 10, endTime: 20, timelineStart: 20, tocDo: ramp(HERO), giuKhung: { dau: 1 }, subtitles: { cues: [{ batDau: 5, ketThuc: 6, chu: 'xin chào' }] } as never });
    const Lc = 10 / 0.8875;
    const raBatDau = 1 + td.giayRaTheoDuong(HERO, 10, 5);
    const raKetThuc = 1 + td.giayRaTheoDuong(HERO, 10, 6);
    const o = pdl.oPhuDeTrongTam([s], 0, 100)[0];
    check(`lane: cue [5,6) nguồn ⇒ thước [${(20 + raBatDau).toFixed(3)}, ${(20 + raKetThuc).toFixed(3)}) qua đường (không chia trung bình)`,
      !!o && gan(o.batDau, 20 + raBatDau, 1e-9) && gan(o.ketThuc, 20 + raKetThuc, 1e-9));
    const k = pdl.khoiTaiGiay(pdl.khoiPhuDeXuatDuoc([s]), 20 + raBatDau + 0.01);
    check('khung xem: `khoiTaiGiay` ra giây nguồn ~5,00x (cùng ánh xạ)', !!k && k.giayTrongClip > 5 && k.giayTrongClip < 5.01);
    check('nút nhảy tới cue (PhuDeInspector) cùng hàm: thuocTuCue(dauCueCuaClip, tocDoCueCua) = ô lane',
      gan(pdl.thuocTuCue(pdl.dauCueCuaClip(s), pdl.tocDoCueCua(s), 5), o?.batDau ?? -1, 1e-12));
    const ghiLai: Array<{ khoa: string; noiDung: string }> = [];
    const plan = { items: [{ segmentId: 'p', tag: 'P', addIns: { phuDe: { soCue: 1 }, giuKhung: { dau: 1 }, tocDo: ramp(HERO) }, addInNotes: [], addInCount: 0, mode: 'precise' }], addInNotes: [] };
    await mes.stagePlanPhuDe(plan as never, new Map([['p', s]]), DEFAULT_RENDER_SETTINGS as never, null, null, async (khoa, noiDung) => { ghiLai.push({ khoa, noiDung }); return '/tmp/p.ass'; });
    const ass = ghiLai[0]?.noiDung ?? '';
    const cs = (x: number) => `0:00:${String(Math.floor(x)).padStart(2, '0')}.${String(Math.round((x % 1) * 100)).padStart(2, '0')}`;
    check(`file: \`.ass\` Dialogue ${cs(raBatDau)} → ${cs(raKetThuc)} (giờ RA; phần giữ đầu cộng 1 s không ×rate) · khoá mang digest đường`,
      ass.includes(`,${cs(raBatDau)},${cs(raKetThuc)},`) && (ghiLai[0]?.khoa ?? '').endsWith(`~${td.digestTocDo(ramp(HERO))}`), `${ghiLai[0]?.khoa} · ${ass.split('\n').find((l) => l.startsWith('Dialogue')) ?? ''}`);
    void Lc;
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
    const a = clip({ id: 'a', startTime: 0, endTime: 10, timelineStart: 0 });
    const b = clip({ id: 'b', startTime: 20, endTime: 25, timelineStart: 10 });
    useStore.setState({ segments: [a, b], musicTracks: [], overlays: [], trackLinkage: false, undoStack: [], redoStack: [] } as never);
    datMagnet(true);
    st().setSegmentTocDo('a', { rate: 1, giuCaoDo: true, duong: HERO });
    const Lc = 10 / 0.8875;
    check('setSegmentTocDo(preset): đường vào store, rate = trung bình; MAGNET dồn clip kế về đuôi mới',
      st().segments[0].tocDo?.duong?.length === 5 && gan(st().segments[0].tocDo?.rate ?? 0, 0.8875) && gan(st().segments[1].timelineStart, Lc, 1e-9), String(st().segments[1].timelineStart));
    st().setSegmentTocDo('a', { rate: 2, giuCaoDo: true });
    check('chọn tốc độ hằng 2× ⇒ BỎ đường (một trường tocDo)', !st().segments[0].tocDo?.duong && st().segments[0].tocDo?.rate === 2);
    st().undo();
    check('undo trả lại đường', st().segments[0].tocDo?.duong?.length === 5);

    // Cắt clip ramp: hai nửa tái tạo ánh xạ.
    const goc = st().segments[0];
    const catTai = Lc * 0.42;
    useStore.setState({ currentTime: catTai, selectedSegmentId: 'a', selectedSegmentIds: ['a'] } as never);
    st().splitSegmentAtCurrentTime();
    const [n1, n2] = st().segments;
    let lechCat = 0;
    for (let k = 0; k <= 40; k += 1) {
      const t = (k / 40) * Lc;
      const nua = t < catTai ? n1 : n2;
      lechCat = Math.max(lechCat, Math.abs(sq.giayNguonTaiThuoc(nua, t) - sq.giayNguonTaiThuoc(goc, t)));
    }
    check(`cắt ở 42 % (giữa dốc xuống): hai nửa mang phần đường riêng, ánh xạ trùng clip gốc (lệch ${lechCat.toExponential(1)}), nửa sau đặt đúng thước`,
      !!n1.tocDo?.duong && !!n2.tocDo?.duong && lechCat < 1e-7 && gan(n2.timelineStart, catTai, 1e-9) && gan(sq.timelineEnd(n2), Lc, 1e-7) && gan(sq.timelineEnd(n1), catTai, 1e-7), `${lechCat}`);
    st().undo();
    useStore.setState({ currentTime: Lc * 0.2 } as never);
    st().splitSegmentAtCurrentTime();
    check('cắt trong đoạn phẳng 1× đầu Hero ⇒ nửa trái KHÔNG mang tocDo (1× xoá trường), nửa phải mang đường',
      !('tocDo' in st().segments[0]) && !!st().segments[1].tocDo?.duong);
    st().undo();

    // Q (xoá bên trái đầu đọc): phần còn lại giữ phần đường của nó.
    useStore.setState({ currentTime: Lc * 0.6 } as never);
    st().xoaMotBenDauDoc('left');
    const conLai = st().segments.find((s) => s.id === 'a')!;
    let lechQ = 0;
    for (let k = 0; k <= 20; k += 1) {
      const t = Lc * 0.6 + (k / 20) * Lc * 0.4;
      // MAGNET bật dồn phần còn lại về đầu track — so theo vị trí TƯƠNG ĐỐI trong clip.
      lechQ = Math.max(lechQ, Math.abs(sq.giayNguonTaiThuoc(conLai, conLai.timelineStart + t - Lc * 0.6) - sq.giayNguonTaiThuoc(goc, t)));
    }
    check(`Q trên clip ramp: phần còn lại giữ ĐÚNG phần đường (lệch ${lechQ.toExponential(1)}) — không kéo giãn cả đường; dài đúng 40 %`,
      lechQ < 1e-7 && gan(sq.exactTimelineDuration(conLai), Lc * 0.4, 1e-7), String(lechQ));
    st().undo();
    check('undo Q (một bước) trả clip gốc', st().segments.length === 2 && JSON.stringify(st().segments[0].tocDo) === JSON.stringify(goc.tocDo));

    loi.length = 0;
    useStore.setState({ sources: [], videoUrl: 'blob:x', sourceRef: { path: '/x.mp4' } } as never);
    const ok = st().tachAmThanh('a');
    check('tách tiếng clip ramp ⇒ TỪ CHỐI có lời (dải tiếng chỉ mang tốc độ hằng)', ok === false && loi.some((k) => k.includes('speed ramp')), loi.join(' | '));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§H2 — Nam châm TẮT + đường MỚI (W03) · sửa tay đường («Tuỳ chỉnh»)');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const a = clip({ id: 'a', startTime: 0, endTime: 10, timelineStart: 0 });
    const b = clip({ id: 'b', startTime: 20, endTime: 25, timelineStart: 10 });
    const dat = (segs: VideoSegment[]) => useStore.setState({ segments: segs, musicTracks: [], overlays: [], trackLinkage: false, undoStack: [], redoStack: [] } as never);
    dat([a, b]);
    datMagnet(false);
    loi.length = 0;
    const truoc = st().segments;
    st().setSegmentTocDo('a', { rate: 1, giuCaoDo: true, duong: HERO }); // TB 0,8875 ⇒ 11,27 s, lấn 1,27 s
    check('Nam châm TẮT + Hero làm clip dài ra lấn clip kế ⇒ TỪ CHỐI: mảng clip y nguyên (cùng tham chiếu), không bước undo, có lời',
      st().segments === truoc && st().undoStack.length === 0 && loi.some((k) => k.startsWith('Magnet is off')), loi.join(' | '));
    st().setSegmentTocDo('a', { rate: 1, giuCaoDo: true, duong: mau('bullet') });
    check('Nam châm TẮT + Bullet (clip NGẮN lại) ⇒ nhận; clip kế KHÔNG dời (khe được phép khi tắt)',
      td.duongMauCua(st().segments[0].tocDo?.duong) === 'bullet' && st().segments[1].timelineStart === 10 && st().undoStack.length === 1);
    loi.length = 0;
    st().setSegmentTocDo('a', { rate: 1, giuCaoDo: true, duong: td.duongTuyChinhMoi(0.25) }); // 0,25 → 0,5 → 0,25: dài ~27 s
    check('Nam châm TẮT: SỬA đường đang có cho dài ra lấn clip kế ⇒ cũng từ chối, giữ Bullet',
      td.duongMauCua(st().segments[0].tocDo?.duong) === 'bullet' && st().undoStack.length === 1 && loi.length === 1);
    dat([a, { ...b, timelineStart: 30 }]);
    st().setSegmentTocDo('a', { rate: 1, giuCaoDo: true, duong: HERO });
    check('Nam châm TẮT + Hero khi SAU clip còn đủ chỗ (clip kế ở 30 s) ⇒ nhận, clip kế đứng yên',
      td.duongMauCua(st().segments[0].tocDo?.duong) === 'hero' && st().segments[1].timelineStart === 30);
    /* TIMELINE §2.2 (chốt 26/09): tốc độ HẰNG cùng luật với đường — nam châm tắt + lấn clip kế ⇒ TỪ CHỐI, không kẹp lặng
       sang tốc độ khác; Ripple chỉ khi gọi CHỦ Ý (`ripple`), dời clip sau đúng phần dài thêm, giữ khe; một bước undo. */
    dat([a, b]);
    loi.length = 0;
    const truocHang = st().segments;
    const traVe = st().setSegmentTocDo('a', { rate: 0.5, giuCaoDo: true });
    check('TIMELINE §2.2: tốc độ HẰNG 0,5× + nam châm tắt lấn clip kế ⇒ TỪ CHỐI: mảng y nguyên (cùng tham chiếu), không undo, lời «10.00 s», trả 10',
      st().segments === truocHang && st().undoStack.length === 0 && !st().segments[0].tocDo && traVe === 10
        && loi.length === 1 && loi[0].startsWith('Magnet is off, so {rate}'), `${traVe} · ${loi.join(' | ')}`);
    st().setSegmentTocDo('a', { rate: 0.95, giuCaoDo: true });
    check('TIMELINE §2.2: 0,95× lấn 0,53 s ⇒ cũng từ chối, KHÔNG kẹp lặng về tốc độ vừa chỗ (clip giữ 1×)',
      st().segments === truocHang && !st().segments[0].tocDo && st().undoStack.length === 0);
    dat([a, { ...b, timelineStart: 12 }, clip({ id: 'c', startTime: 30, endTime: 32, timelineStart: 20 })]);
    check('TIMELINE §2.2 Ripple chủ ý: 0,5× ⇒ nhận; B 12 → 22, C 20 → 30 (dời đúng +10, khe 2 s giữ), một bước undo',
      st().setSegmentTocDo('a', { rate: 0.5, giuCaoDo: true }, undefined, true) === 0 && st().segments[0].tocDo?.rate === 0.5
        && st().segments[1].timelineStart === 22 && st().segments[2].timelineStart === 30 && st().undoStack.length === 1,
      JSON.stringify(st().segments.map((s) => s.timelineStart)));
    st().undo();
    check('… undo trả A về 1×, B/C về 12/20', !st().segments[0].tocDo && st().segments[1].timelineStart === 12 && st().segments[2].timelineStart === 20);
    dat([a, b]);
    check('ĐỐI CHỨNG: 2× (clip NGẮN lại) + nam châm tắt ⇒ nhận, clip kế đứng yên', st().setSegmentTocDo('a', { rate: 2, giuCaoDo: true }) === 0
      && st().segments[0].tocDo?.rate === 2 && st().segments[1].timelineStart === 10);
    // Gộp undo cho phím mũi tên: hai cú sửa cùng `tag` liền nhau ⇒ MỘT bước.
    dat([a, { ...b, timelineStart: 40 }]);
    st().setSegmentTocDo('a', { rate: 1, giuCaoDo: true, duong: td.suaDiemDuong(HERO, 2, { v: 0.3 }) }, 'duong-toc-do-phim');
    st().setSegmentTocDo('a', { rate: 1, giuCaoDo: true, duong: td.suaDiemDuong(HERO, 2, { v: 0.35 }) }, 'duong-toc-do-phim');
    check('hai cú sửa bằng phím cùng tag ⇒ một bước undo; undo về clip 1×',
      st().undoStack.length === 1 && st().segments[0].tocDo?.duong?.[2].v === 0.35 && (st().undo(), !st().segments[0].tocDo));
    datMagnet(true);
  }
  {
    const s1 = td.suaDiemDuong(HERO, 2, { v: 0.5, x: 0.9 });
    check('suaDiemDuong: điểm giữa kẹp giữa hai điểm kề (0,63), v làm tròn 0,01; hai đầu giữ x, v kẹp 0,25…4',
      s1[2].x === 0.63 && s1[2].v === 0.5 && td.suaDiemDuong(HERO, 0, { x: 0.3, v: 9 })[0].x === 0 && td.suaDiemDuong(HERO, 0, { v: 9 })[0].v === 4
        && td.suaDiemDuong(HERO, 4, { v: 0.1 })[4].v === 0.25 && HERO[2].x === 0.5, JSON.stringify(s1[2]));
    const t1 = td.themDiemDuong(HERO, 0.2);
    const day = Array.from({ length: 16 }, (_, i) => ({ x: i / 15, v: i % 2 ? 1 : 2 }));
    check('themDiemDuong: chèn NGAY TRÊN đường (tốc độ tại đó), xếp theo x; sát điểm có sẵn hay đường đầy 16 ⇒ null',
      t1?.length === 6 && t1[1].x === 0.2 && t1[1].v === 1 && td.themDiemDuong(HERO, 0.36) === null && td.themDiemDuong(day, 0.5) === null);
    check('boDiemDuong: bỏ điểm giữa; hai đầu ⇒ null; còn PHẲNG ⇒ chuanTocDo hạ về tốc độ hằng',
      td.boDiemDuong(HERO, 2)?.length === 4 && td.boDiemDuong(HERO, 0) === null && td.boDiemDuong(HERO, 4) === null
        && JSON.stringify(td.chuanTocDo({ rate: 1, duong: td.boDiemDuong(td.duongTuyChinhMoi(2), 1) })) === '{"rate":2,"giuCaoDo":true}');
    check('duongTuyChinhMoi: 2× ⇒ 2 → 1 → 2 · 0,25× ⇒ 0,25 → 0,5 → 0,25 (không bao giờ phẳng)',
      JSON.stringify(td.duongTuyChinhMoi(2).map((p) => p.v)) === '[2,1,2]' && JSON.stringify(td.duongTuyChinhMoi(0.25).map((p) => p.v)) === '[0.25,0.5,0.25]');
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§I — file dự án');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const ps = await import('../../src/cut/services/projectSchema');
    useStore.setState({ segments: [clip({ id: 'a', tocDo: ramp(HERO) }), clip({ id: 'b', timelineStart: 30, tocDo: { rate: 2, giuCaoDo: false } })], sources: [], overlays: [], musicTracks: [] } as never);
    const doc = ps.buildProjectDocument(useStore.getState() as never);
    const lai = ps.parseProjectDocument(JSON.stringify(doc));
    check('lưu → mở: đường sống lại y nguyên; clip 2× không giữ cao độ y nguyên (không mọc `duong`)',
      JSON.stringify(lai.segments[0].tocDo) === JSON.stringify(ramp(HERO)) && JSON.stringify(lai.segments[1].tocDo) === '{"rate":2,"giuCaoDo":false}');
    const raw = JSON.parse(JSON.stringify(doc));
    raw.segments[0].tocDo = { rate: 3, giuCaoDo: false, duong: [{ x: 0.5, v: 0.1 }, { x: 0.2, v: 9 }, { x: 'z', v: 1 }] };
    raw.segments[0].hinhRa = 30;
    raw.segments[1].tocDo = { rate: 1, duong: [{ x: 0, v: 1.5 }, { x: 1, v: 1.5 }] };
    const lai2 = ps.parseProjectDocument(JSON.stringify(raw));
    check('file sửa tay: đường rác bị chuẩn hoá (kẹp, xếp, neo; rate = trung bình, giữ cao độ)',
      JSON.stringify(lai2.segments[0].tocDo?.duong) === '[{"x":0,"v":4},{"x":0.2,"v":4},{"x":0.5,"v":0.25},{"x":1,"v":0.25}]' && lai2.segments[0].tocDo?.giuCaoDo === true
        && gan(lai2.segments[0].tocDo?.rate ?? 0, td.tbDuong(lai2.segments[0].tocDo!.duong!)));
    check('đường phẳng 1,5 trong file ⇒ tốc độ hằng 1,5×', JSON.stringify(lai2.segments[1].tocDo) === '{"rate":1.5,"giuCaoDo":true}');
    check('trần fade hình khi đọc = độ dài RA theo TRUNG BÌNH của đường', gan(lai2.segments[0].hinhRa ?? 0, sq.exactTimelineDuration(lai2.segments[0]), 1e-9));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§J — giao diện (bảng clip thật) + khung xem');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  {
    const { createRoot } = await import('react-dom/client');
    const { BangThuocTinhClip } = await import('../../src/cut/components/BangThuocTinhClip');
    const { setLang } = await import('../../src/lib/i18n');
    setLang('vi');
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      useStore.setState({ segments: [clip({ id: 'a', timelineStart: 0, tocDo: { rate: 2, giuCaoDo: true } })], selectedSegmentId: 'a', selectedSegmentIds: ['a'], sources: [], videoDuration: 60, undoStack: [] } as never);
      datMagnet(false);
    });
    await act(async () => { root.render(React.createElement(BangThuocTinhClip)); });
    const chon = host.querySelector('select[data-clip-toc-do-duong]') as HTMLSelectElement | null;
    const nhom = host.querySelector('[data-clip-nhom="tocdo"]');
    check('nhóm Tốc độ có bộ chọn «Đường tốc độ» (VI) với Không + sáu preset tiếng Việt + Tuỳ chỉnh',
      !!chon && !!nhom?.contains(chon) && (nhom?.textContent ?? '').includes('Đường tốc độ')
        && [...(chon?.options ?? [])].map((o) => o.textContent).join('|') === 'Không|Dồn dập|Anh hùng|Viên đạn|Nhảy cắt|Lướt vào|Lướt ra|Tuỳ chỉnh',
      [...(chon?.options ?? [])].map((o) => o.textContent).join('|'));
    const nutCaoDo = [...host.querySelectorAll('[data-clip-nhom="tocdo"] button[aria-pressed]')].find((b) => (b as HTMLButtonElement).id && host.querySelector(`label[for="${(b as HTMLButtonElement).id}"]`)?.textContent?.includes('Giữ cao độ')) as HTMLButtonElement | undefined;
    check('clip 2× hằng: bộ chọn «Không», chưa có đồ thị; công tắc «Giữ cao độ» BẬT được (đối chứng)', chon?.value === 'none' && !host.querySelector('[data-clip-toc-do-do-thi]') && !!nutCaoDo && !nutCaoDo.disabled,
      nutCaoDo ? `disabled=${nutCaoDo.disabled}` : 'không thấy công tắc');
    if (chon) {
      await act(async () => { chon.value = 'hero'; chon.dispatchEvent(new win.Event('change', { bubbles: true })); });
      const seg = st().segments[0];
      check('chọn «Anh hùng» ⇒ store mang đường Hero; đồ thị + dòng «Trung bình 0.89×» hiện; công tắc giữ cao độ khoá',
        td.duongMauCua(seg.tocDo?.duong) === 'hero' && !!host.querySelector('[data-clip-toc-do-do-thi] svg path')
          && (host.querySelector('[data-clip-toc-do-do-thi]')?.textContent ?? '').includes('Trung bình 0.89×')
          && !!nutCaoDo && (win.document.getElementById(nutCaoDo.id) as HTMLButtonElement | null)?.disabled === true,
        host.querySelector('[data-clip-toc-do-do-thi]')?.textContent ?? 'không đồ thị');
      await act(async () => { chon.value = 'none'; chon.dispatchEvent(new win.Event('change', { bubbles: true })); });
      check('chọn «Không» ⇒ xoá trường tocDo (về 1×), đồ thị biến mất', !('tocDo' in st().segments[0]) && !host.querySelector('[data-clip-toc-do-do-thi]'));
      // «Tuỳ chỉnh» (W03): trên clip 2× ⇒ đường khởi đầu 2 → 1 → 2; ba chấm là thanh trượt; phím sửa + gộp undo.
      await act(async () => { st().setSegmentTocDo('a', { rate: 2, giuCaoDo: true }); useStore.setState({ undoStack: [] } as never); });
      await act(async () => { chon.value = 'custom'; chon.dispatchEvent(new win.Event('change', { bubbles: true })); });
      const cham = () => [...host.querySelectorAll('[data-clip-toc-do-sua] circle[role="slider"]')] as SVGCircleElement[];
      check('chọn «Tuỳ chỉnh» trên clip 2× ⇒ store mang đường 2 → 1 → 2; bộ sửa có 3 chấm (role=slider, nhãn VI); bộ chọn hiện «Tuỳ chỉnh»',
        JSON.stringify(st().segments[0].tocDo?.duong?.map((p) => p.v)) === '[2,1,2]' && cham().length === 3
          && cham()[1].getAttribute('aria-label') === 'Điểm 2 của đường tốc độ' && chon.value === 'custom',
        `${JSON.stringify(st().segments[0].tocDo)} · ${cham().length} chấm`);
      const bam = async (i: number, key: string) => act(async () => { cham()[i].dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true })); });
      await bam(1, 'ArrowDown');
      await bam(1, 'ArrowDown');
      await bam(1, 'ArrowRight');
      const dSua = st().segments[0].tocDo?.duong;
      check('phím ↓ ↓ → trên chấm giữa: 1 → 0,94 → 0,89 (1/12 quãng tám mỗi bấm), x 0,5 → 0,51; ba cú bấm = MỘT bước undo (cộng bước chọn Tuỳ chỉnh = 2)',
        dSua?.[1].v === 0.89 && dSua?.[1].x === 0.51 && st().undoStack.length === 2 && gan(st().segments[0].tocDo?.rate ?? 0, td.tbDuong(dSua!)), `${JSON.stringify(dSua)} · undo ${st().undoStack.length}`);
      /* KÉO bằng chuột: jsdom không có ma trận màn hình ⇒ cắm ma trận ĐƠN VỊ (màn hình = toạ độ viewBox) + DOMPoint tối
         thiểu. Nhấn chấm giữa → rê tới (x 0,3 · 0,5×) → nhả: MỘT lần ghi, MỘT bước undo; lúc rê store chưa đổi. */
      const svgSua = host.querySelector('[data-clip-toc-do-sua]') as unknown as Element & { getScreenCTM: () => unknown };
      const g = globalThis as unknown as { DOMPoint?: unknown };
      const coDomPoint = g.DOMPoint;
      g.DOMPoint = class { x: number; y: number; constructor(x = 0, y = 0) { this.x = x; this.y = y; } matrixTransform() { return { x: this.x, y: this.y }; } };
      svgSua.getScreenCTM = () => ({ inverse: () => ({}) });
      const undoTruocKeo = st().undoStack.length;
      const ptr = (el: Element, type: string, x: number, y: number) => el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
      const xPx = 5 + 0.3 * 230;
      const yPx = 5 + (1 - (Math.log2(0.5) + 2) / 4) * 54;
      await act(async () => { ptr(cham()[1], 'pointerdown', 0, 0); });
      await act(async () => { ptr(svgSua, 'pointermove', xPx, yPx); });
      const giuaKeo = st().segments[0].tocDo?.duong?.[1];
      await act(async () => { ptr(svgSua, 'pointerup', xPx, yPx); });
      const sauKeo = st().segments[0].tocDo?.duong?.[1];
      g.DOMPoint = coDomPoint;
      check('kéo chấm giữa tới (x 0,3 · 0,5×): lúc rê store CHƯA đổi; nhả ⇒ store mang điểm mới, đúng MỘT bước undo',
        giuaKeo?.v === 0.89 && sauKeo?.x === 0.3 && sauKeo?.v === 0.5 && st().undoStack.length === undoTruocKeo + 1,
        `${JSON.stringify(giuaKeo)} → ${JSON.stringify(sauKeo)} · undo ${undoTruocKeo}→${st().undoStack.length}`);
      await bam(1, 'Delete');
      check('Delete chấm giữa ⇒ đường còn phẳng 2 ⇒ về tốc độ HẰNG 2× (không trường duong), bộ sửa biến mất',
        JSON.stringify(st().segments[0].tocDo) === '{"rate":2,"giuCaoDo":true}' && cham().length === 0, JSON.stringify(st().segments[0].tocDo));
    }
    {
      // TIMELINE §2.2 trên bảng thật: bấm 0,5× khi nam châm tắt và B nằm sát ⇒ không đổi gì + dòng «Không đủ chỗ» + nút Ripple.
      await act(async () => {
        useStore.setState({ segments: [clip({ id: 'a', timelineStart: 0, startTime: 0, endTime: 10 }), clip({ id: 'b', timelineStart: 10, startTime: 20, endTime: 25 })],
          selectedSegmentId: 'a', selectedSegmentIds: ['a'], undoStack: [], redoStack: [] } as never);
      });
      const nua = [...host.querySelectorAll('[data-clip-nhom="tocdo"] button')].find((b) => (b.textContent ?? '').trim() === '0.5×') as HTMLButtonElement | undefined;
      const truocBam = st().segments;
      await act(async () => { nua?.click(); });
      const dong = host.querySelector('[data-clip-toc-do-thieu-cho]');
      check('TIMELINE §2.2 bảng thật: 0,5× bị từ chối ⇒ store y nguyên, dòng «Không đủ chỗ … 10.00 s» + nút Ripple',
        !!nua && st().segments === truocBam && (dong?.textContent ?? '').includes('Không đủ chỗ: clip sẽ lấn 10.00 s') && !!host.querySelector('[data-clip-toc-do-ripple]'),
        dong?.textContent ?? 'không có dòng');
      await act(async () => { (host.querySelector('[data-clip-toc-do-ripple]') as HTMLButtonElement | null)?.click(); });
      check('… bấm Ripple ⇒ A 0,5×, B dời 10 → 20, dòng tắt, một bước undo',
        st().segments[0].tocDo?.rate === 0.5 && st().segments[1].timelineStart === 20 && !host.querySelector('[data-clip-toc-do-thieu-cho]') && st().undoStack.length === 1);
      await act(async () => { st().undo(); });
      check('… ⌘Z ⇒ A về 1×, B về 10', !st().segments[0].tocDo && st().segments[1].timelineStart === 10);
    }
    await act(async () => root.unmount());
  }
  {
    const c = clip({ timelineStart: 0, startTime: 0, endTime: 10, tocDo: ramp(HERO) });
    const Lc = 10 / 0.8875;
    const muc = new Set<number>();
    let doi = 0;
    let truoc = Number.NaN;
    for (let t = 0; t < Lc; t += 1 / 60) {
      const v = sq.tocDoPhatTai(c, t);
      muc.add(v);
      if (v !== truoc) doi += 1;
      truoc = v;
    }
    check(`khung xem Hero: ${doi} lần gán playbackRate trên ${Math.round(Lc * 60)} nhịp 60 Hz (≤ 30), ${muc.size} nấc, đáy 0,25 · đầu/cuối 1`,
      doi <= 30 && Math.min(...muc) === 0.25 && sq.tocDoPhatTai(c, 0) === 1 && sq.tocDoPhatTai(c, Lc - 0.01) === 1);
    check('tốc độ thẻ đỗ sẵn / cửa sổ lật: đầu Bullet 3 · đuôi Flash Out 4 · clip hằng = rateCuaClip',
      sq.tocDoDauClip({ tocDo: ramp(mau('bullet')) }) === 3 && sq.tocDoDuoiClip({ tocDo: ramp(mau('flashOut')) }) === 4 && sq.tocDoDauClip({ tocDo: { rate: 2, giuCaoDo: true } }) === 2);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§K — FILE RA THẬT: ramp + giữ khung qua MỐI NỐI của nhóm gộp (đồng hồ màu, HM-KT-12)');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  /* §F đo một clip lẻ. Ở đây clip ramp đi CHÍNH kế hoạch nhóm gộp (cắt → nối `fade` → concat) với phần GIỮ KHUNG
     đầu: mỗi khung của reel phải chiếu đúng giây nguồn — giữ ⇒ khung đầu; ramp ⇒ `giayNguonTheoDuong`; sau mối nối ⇒
     mảnh kế 1× bắt đầu đúng `offset` = doDaiRaCuaManh − d. Tone: mép trong đoạn ramp lệch ≤ 45 ms (trần §F của
     tiếng ramp), mép sau mối nối (1×) ≤ 20 ms (trần 1× của `check:cut:tocdo` khối M). Gốc reel đo như
     `check:cut:chuyencanh` G (concat bỏ edit list ⇒ ~21 ms, ghim ≤ một khung AAC). Phá cố ý: `SKY_DONG_HO_LECH=1`. */
  if (!existsSync(FFMPEG)) {
    check('§K cần sidecar ffmpeg', false, FFMPEG);
  } else {
    const dh = await import('./dongHoMau');
    const ng = await import('../../src/cut/engine/nhomGop');
    const work = mkdtempSync(join(tmpdir(), 'ramp-noi-'));
    try {
      const nguon = join(work, 'dong-ho.mp4');
      dh.taoNguonDongHo(nguon, 12);
      const lech = dh.lechPhaThu();
      const S = 4;
      const giu = 0.5;
      const d = 0.5;
      const addIns = { tocDo: ramp(HERO), giuKhung: { dau: giu } };
      const lenA = gk.doDaiRaCuaManh({ start: 1, end: 5, addIns });
      const L = S / td.tbDuong(HERO);
      check(`độ dài mảnh ramp + giữ chỉ qua doDaiRaCuaManh = giữ + S/TB (${lenA.toFixed(4)} = ${(giu + L).toFixed(4)})`, gan(lenA, giu + L, 1e-12));
      const offset = lenA - d;
      const tong = lenA + 4 - d;
      const san = join(work, 'san');
      mkdirSync(san);
      const raK = join(work, 'reel.mp4');
      const settingsK = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/ra', chuanAmLuong: false, encoder: 'h264' } as never;
      const ke = ng.duToanNhomGop({
        task: { id: 'RK', outputName: 'reel.mp4', start: 1 + lech, end: 10, mode: 'copy', pieces: [
          { start: 1 + lech, end: 5 + lech, mode: 'precise', addIns, chuyenCanhRa: { kieu: 'fade', giay: d } },
          { start: 6 + lech, end: 10, mode: 'copy' },
        ] } as never,
        sourcePath: nguon, probe: null, settings: settingsK, stageDir: san, outputPath: raK,
      } as never);
      let hong = '';
      for (const m of [...ke.manh, ...ke.manhNoi]) {
        const r = spawnSync(FFMPEG, m.args, { encoding: 'utf8' });
        if (r.status !== 0) hong ||= r.stderr.slice(-300);
      }
      const ds = join(work, 'ds.txt');
      writeFileSync(ds, ke.duongManh.map((x: string) => `file '${x}'`).join('\n') + '\n');
      const rn = spawnSync(FFMPEG, ng.argvNoiNhom(ke, ds, raK), { encoding: 'utf8' });
      if (rn.status !== 0) hong ||= rn.stderr.slice(-300);
      check('render kế hoạch nhóm gộp (ramp + giữ + fade → mảnh copy)', hong === '', hong);
      const pr = (entries: string) => spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', entries, '-of', 'csv=p=0', raK], { encoding: 'utf8' }).stdout.trim();
      const goc = Number(pr('stream=start_time'));
      const daiHinh = Number(pr('stream=duration'));
      check(`gốc reel ${(goc * 1000).toFixed(1)} ms ≤ một khung AAC · dài hình ${daiHinh.toFixed(3)} ≈ ${tong.toFixed(3)} (±1 khung)`,
        goc >= 0 && goc <= 1024 / 48000 + 0.001 && Math.abs(daiHinh - tong) <= 1 / 30 + 1e-3);
      const mong = (t0: number): number | null | undefined => {
        const t = t0 - goc;
        if (t < 0 || t >= tong) return undefined;
        if (t < giu) return 1; // giữ khung đầu: khung ĐẦU của đoạn
        if (t < offset) return 1 + td.giayNguonTheoDuong(HERO, S, t - giu);
        if (t < lenA) return undefined; // cửa sổ hoà
        return 6 + (t - offset);
      };
      const k = dh.soKhung(dh.docGiayTungKhung(raK), mong, 0.5);
      check(`đồng hồ — ramp Hero + giữ 0,5 s qua mối nối fade: ${k.soSo}/${k.soKhung} khung so được, ${k.soSai} khung sai giây nguồn`,
        k.soSo >= 0.6 * (tong - d) * dh.DONG_HO_FPS && k.soSai === 0, k.chiTiet);
      const mepDo = dh.docMepTone(raK);
      /* Mép tone TRONG đoạn ramp: giây nguồn 2 (vùng 1× TRƯỚC đoạn chậm) và 4 (vùng 1× SAU đoạn chậm). Mép giây 3
         nằm giữa đoạn 0,25× — ở đó WSOLA trải mép tone ra ~160 ms nên bao tone không phải thước; giờ nguồn trong đoạn
         chậm do chirp của §F đo. */
      const mepRa = (sn: number) => ({ t: goc + giu + td.giayRaTheoDuong(HERO, S, sn - 1), bat: sn % 2 === 1 });
      const truocDoc = dh.soMepTone(mepDo, [mepRa(2)], tong + goc, [[0, goc + giu + 0.03], [mepRa(2).t + 0.3, tong + goc + 1]]);
      check(`đồng hồ — mép tone vùng 1× TRƯỚC đoạn chậm lệch ${truocDoc.lechMaxMs.toFixed(0)} ms (trần ${dh.dungSaiTone(1).toFixed(0)} ms)`,
        truocDoc.ok && truocDoc.lechMaxMs <= dh.dungSaiTone(1), truocDoc.chiTiet);
      /* SAU đoạn chậm: nội dung có KHOẢNG LẶNG làm `atempo` trôi qua từng lệnh tempo — không mồi siêu âm (đối chứng
         dương ngay dưới) mép sớm ~170 ms; có mồi (`PILOT_SIEU_AM`, `core/tocDo.ts`) đo 24/09: 39 ms. Trần = 45 ms của §F. */
      const sauDoc = dh.soMepTone(mepDo, [mepRa(4)], tong + goc, [[0, mepRa(4).t - 0.4], [offset + goc - 0.03, tong + goc + 1]]);
      check(`đồng hồ — mép tone vùng 1× SAU đoạn chậm (nội dung tone + lặng) lệch ${sauDoc.lechMaxMs.toFixed(0)} ms (trần 45 ms của §F)`,
        sauDoc.ok && sauDoc.lechMaxMs <= 45, sauDoc.chiTiet);
      // ĐỐI CHỨNG DƯƠNG: cùng mảnh ramp, bỏ mồi + bộ lọc bỏ mồi khỏi argv ⇒ trôi lớn (thước này thấy được lỗi).
      const outKM = join(work, 'khong-moi.mp4');
      const argvKM = buildCutArgs({ inputPath: nguon, outputPath: outKM, start: 1, end: 5, mode: 'precise', settings: { encoder: 'h264', quality: 26, overwrite: true } as never, probe: null, addIns: { tocDo: ramp(HERO) } })
        .map((x) => x.replace(/aeval=exprs='[^']*':c=same,/, '').replace('aresample=40000,aresample=48000,', ''));
      const rKM = spawnSync(FFMPEG, argvKM, { encoding: 'utf8' });
      const mKM = dh.docMepTone(outKM);
      const eKM = td.giayRaTheoDuong(HERO, S, 3);
      const gKM = mKM.reduce((b, m) => (Math.abs(m.t - eKM) < Math.abs(b - eKM) ? m.t : b), 1e9);
      check(`ĐỐI CHỨNG DƯƠNG: bỏ mồi siêu âm ⇒ mép sau đoạn chậm lệch ${((gKM - eKM) * 1000).toFixed(0)} ms (> 150 ms)`,
        rKM.status === 0 && !argvKM.join(' ').includes('aeval') && Math.abs(gKM - eKM) > 0.15, rKM.stderr?.slice(-200));
      const sauNoi = dh.soMepTone(mepDo, dh.mepToneMong(6, 10, 1, offset + goc), tong + goc, [[0, lenA + goc - 0.03]]);
      check(`đồng hồ — mép tone sau mối nối (mảnh 1×) lệch tối đa ${sauNoi.lechMaxMs.toFixed(0)} ms (trần ${dh.dungSaiTone(1).toFixed(0)} ms)`,
        sauNoi.ok && sauNoi.lechMaxMs <= dh.dungSaiTone(1), sauNoi.chiTiet);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n§L — PHÁT: thước theo ĐỒNG HỒ THẺ qua đường kể cả khi thẻ không trình khung (VideoPlayer THẬT, jsdom)');
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  /* BỆNH ĐO TRÊN BẢN CÀI 2.9.0 (25/09, `check:cut:tocdo:ramp:app` — biên nhận b29/ramp-l2 và b29/ramp-khonggiu):
     clip A nguồn 0→8 với đường [(0 · 1×) (0,3 · 3×) (1 · 1×)] phát từ 0: thẻ chạy ĐÚNG đường (nguồn +3,10 s,
     `playbackRate` lên nấc 1,41 → 2,52) mà thước chỉ tiến 0,706 s trong 1,504 s thật (0,47×) rồi ĐỨNG HẲN; lượt vắt mối
     nối A → B đứng từ nhịp đầu (0 s trong 2 s) và thẻ chạy lố đuôi A sang vùng nguồn đã cắt (9,76 > 8). Cùng lượt, tốc
     độ HẰNG 1× / 2× đúng giờ. Hai lượt khác cấu hình cùng một hình dạng: thước đứng ngay sau nấc ĐẦU TIÊN > 2×
     (2,245 — lượt khonggiu đứng ở 0,793; lượt l2 nhích thêm vài nhịp rồi đứng ở 2,52), không một lỗi cửa sổ nào.
     Nên KHÔNG phải ánh xạ: `giayThuocTaiNguon` là nghịch đảo đúng của `giayNguonTaiThuoc` (§B), và L1 dưới đây chạy
     chính VideoPlayer với rVFC khoẻ: thước bám `giayThuocTaiNguon(đồng hồ thẻ)` từng nhịp.
     GỐC: khi đang phát, thước CHỈ tiến trong callback rVFC (`onFrame` → `publishFromElement`; `timeupdate` tự tắt khi
     có rVFC); `publishFromElement` không có cửa nào chặn ở ca này ⇒ thước đứng = không callback rVFC nào tới: WKWebView không
     gọi rVFC khi thẻ phát > 2× (suy từ hai lượt; trang đo nay đếm rVFC mỗi mốc) trong khi `currentTime` vẫn chạy. Mà
     nấc `playbackRate` lại chỉ đổi khi thước đổi ⇒ khoá chết: thẻ kẹt ở nấc > 2×, thước đứng mãi, mối nối (cũng chỉ
     được hỏi khi thước/khung tới) bị bỏ qua. Tốc độ hằng ≤ 2× không bao giờ chạm cửa này; hằng > 2× thì có (L5).
     MÔ HÌNH ở đây: thẻ giả chạy đồng hồ theo `playbackRate`; `wk` = như WKWebView đo được — đang phát > 2× thì KHÔNG
     báo rVFC (khung đứng sau seek vẫn báo); `khoe` = rVFC mỗi khung 24 fps. Không mô hình nào đụng tới ánh xạ. */
  {
    const { createRoot } = await import('react-dom/client');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
    (globalThis as unknown as { HTMLMediaElement: unknown }).HTMLMediaElement = win.HTMLMediaElement;
    const FPS = 24;
    type TheGia = { ct: number; paused: boolean; rate: number; rs: number; seeking: boolean; khungMoi: boolean; khungDaBao: number;
      cbs: Map<number, (n: number, m: { mediaTime: number }) => void>; dungToi: number };
    /** L6: mỗi cú gán VẮT QUA 2× làm đồng hồ thẻ giả ĐỨNG chừng này ms (0 = tắt) — `soVat2x` đếm cú vắt của thẻ active. */
    let VAT_2X_MS = 0;
    let soVat2x = 0;
    /** L7: số cú gán playbackRate ĐỔI giá trị của thẻ active (mọi nấc, không riêng vắt 2×). */
    let soGan = 0;
    /** L7: nhiễu TẤT ĐỊNH của đồng hồ thẻ giả (±NHIEU, hình sin) — đồng hồ thật của AVFoundation không đều từng nhịp. */
    let NHIEU = 0;
    const trang = new WeakMap<Element, TheGia>();
    const cua = (el: Element): TheGia => {
      let t = trang.get(el);
      if (!t) { t = { ct: 0, paused: true, rate: 1, rs: 0, seeking: false, khungMoi: false, khungDaBao: -1, cbs: new Map(), dungToi: 0 }; trang.set(el, t); }
      return t;
    };
    const proto = win.HTMLMediaElement.prototype;
    let soHandle = 0;
    // Seek của APP: `seeking` ngay, `seeked` ở task sau; khung đứng tại chỗ mới được trình (rVFC báo cả khi dừng).
    Object.defineProperty(proto, 'currentTime', { configurable: true, get(this: Element) { return cua(this).ct; }, set(this: Element, v: number) {
      const t = cua(this);
      t.ct = v;
      t.seeking = true;
      setTimeout(() => { t.seeking = false; t.khungMoi = true; this.dispatchEvent(new win.Event('seeked')); }, 5);
    } });
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: Element) { return cua(this).paused; } });
    Object.defineProperty(proto, 'seeking', { configurable: true, get(this: Element) { return cua(this).seeking; } });
    Object.defineProperty(proto, 'readyState', { configurable: true, get(this: Element) { return cua(this).rs; } });
    Object.defineProperty(proto, 'duration', { configurable: true, get() { return 10; } });
    Object.defineProperty(proto, 'ended', { configurable: true, get(this: Element) { return cua(this).ct >= 10; } });
    Object.defineProperty(proto, 'playbackRate', { configurable: true, get(this: Element) { return cua(this).rate; }, set(this: Element, v: number) {
      const t = cua(this);
      if (v !== t.rate && this.getAttribute('data-video-role') === 'active') soGan += 1;
      if ((t.rate <= 2) !== (v <= 2) && this.getAttribute('data-video-role') === 'active') {
        soVat2x += 1;
        if (VAT_2X_MS > 0) t.dungToi = performance.now() + VAT_2X_MS;
      }
      t.rate = v;
    } });
    proto.play = function (this: Element) { cua(this).paused = false; return Promise.resolve(); };
    proto.pause = function (this: Element) { cua(this).paused = true; };
    proto.load = function () {};
    (proto as unknown as Record<string, unknown>).requestVideoFrameCallback = function (this: Element, cb: (n: number, m: { mediaTime: number }) => void) {
      soHandle += 1; cua(this).cbs.set(soHandle, cb); return soHandle;
    };
    (proto as unknown as Record<string, unknown>).cancelVideoFrameCallback = function (this: Element, h: number) { cua(this).cbs.delete(h); };

    const NGUON = { path: '/tmp/nguon-ramp-10s.mp4', name: 'nguon-ramp-10s.mp4', sizeBytes: 1 };
    const URL_NGUON = 'blob:http://localhost/ramp-10s';
    const DUONG_DO: DiemTocDo[] = [{ x: 0, v: 1 }, { x: 0.3, v: 3 }, { x: 1, v: 1 }]; // đường của trang đo sau pha 3b
    const ngu = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
    const segA = () => st().segments.find((s) => s.id === 'clipA')!;
    const clipDuoi = (tl: number) => st().segments.find((s) => tl >= s.timelineStart && tl < s.timelineStart + sq.segmentDuration(s)) ?? null;

    /** Dựng A (nguồn 0→8, `tocDo`) + B (nguồn 8,5→10 — KHÔNG liền A) như trang đo; `ke` = nam châm BẬT (B khít đuôi A). */
    const dungCanh = (tocDo: { rate: number; giuCaoDo: boolean; duong?: DiemTocDo[] } | null, ke: boolean) => {
      st().clearAll();
      st().setSourceRef(NGUON);
      st().setProbe({ durationSec: 10, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [],
        video: { index: 0, codecType: 'video', codecName: 'h264', fps: FPS } } as never);
      st().setVideoSource(URL_NGUON, NGUON.name, 10);
      st().loadSourceClip(NGUON.name, 10);
      datMagnet(ke);
      st().setSegments([
        { id: 'clipA', startTime: 0, endTime: 8, timelineStart: 0, tag: 'A', isRetained: true },
        { id: 'clipB', startTime: 8.5, endTime: 10, timelineStart: ke ? 8 : 5.333333333333334, tag: 'B', isRetained: true },
      ] as VideoSegment[]);
      // Nam châm tắt + tốc độ làm A lấn B (0,25× ⇒ 32 s) bị TỪ CHỐI (TIMELINE §2.2) ⇒ cảnh dựng chọn Ripple CHỦ Ý.
      if (tocDo) st().setSegmentTocDo('clipA', tocDo, undefined, true);
    };

    /**
     * Phát từ `tu` trong `ms` thật, nhịp ~16 ms: đồng hồ mỗi thẻ đang chạy tiến `dt × playbackRate`; khung mới (24 fps) ⇒
     * rVFC — trừ mô hình `wk` khi thẻ đang PHÁT > 2×. Mẫu mỗi nhịp: thước, đồng hồ thẻ active, nguồn mong theo clip dưới thước.
     * `ngoaiKhung` = số lần thước đổi NGOÀI callback rVFC (đường thường: 0 — thước chỉ đi theo khung được trình).
     */
    const phat = async (moHinh: 'wk' | 'khoe', tu: number, ms: number, napLien = false) => {
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await ngu(20);
      const the = () => host.querySelector('video[data-video-role="active"]') as HTMLVideoElement | null;
      const moiThe = () => (Array.from(host.querySelectorAll('video')) as HTMLVideoElement[]).filter((v) => v.getAttribute('src'));
      const nap = async () => {
        for (const v of moiThe()) {
          if (cua(v).rs >= 4) continue;
          cua(v).rs = 4;
          await act(async () => { v.dispatchEvent(new win.Event('loadedmetadata')); v.dispatchEvent(new win.Event('seeked')); });
        }
      };
      await nap();
      await act(async () => { st().setIsPlaying(false); st().setCurrentTime(tu); });
      await ngu(40);
      await nap(); // khe rỗi (cú nhảy cùng nguồn A → B) nhận metadata ⇒ đỗ ở điểm vào của B
      let trongKhung = false;
      let ngoaiKhung = 0;
      let dem = false;
      const huy = useStore.subscribe((s, p) => { if (dem && s.currentTime !== p.currentTime && !trongKhung) ngoaiKhung += 1; });
      await act(async () => { st().setIsPlaying(true); });
      const mau: { ms: number; tl: number; ct: number; mong: number | null; rate: number; clip: string | null; src: string }[] = [];
      const t0 = performance.now();
      let truoc = t0;
      while (performance.now() - t0 < ms) {
        await ngu(16);
        if (napLien) await nap();   // L8: thẻ nhận `src` giữa lượt (khe rỗi đỗ nguồn kế) có metadata ngay
        const now = performance.now();
        const dt = (now - truoc) / 1000;
        truoc = now;
        for (const v of moiThe()) {
          const t = cua(v);
          if (t.rs < 2 || t.seeking) continue;
          let bao = t.khungMoi;
          t.khungMoi = false;
          if (!t.paused && !(now < t.dungToi)) {
            t.ct = Math.min(10, t.ct + dt * t.rate * (1 + NHIEU * Math.sin(now / 37)));
            const k = Math.floor(t.ct * FPS);
            if (k !== t.khungDaBao && !(moHinh === 'wk' && t.rate > 2)) bao = true;
          }
          if (!bao) continue;
          t.khungDaBao = Math.floor(t.ct * FPS);
          const cbs = [...t.cbs.values()];
          t.cbs.clear();
          trongKhung = true;
          await act(async () => { for (const cb of cbs) cb(now, { mediaTime: t.khungDaBao / FPS }); });
          trongKhung = false;
        }
        dem = true;
        const a = the();
        const tl = st().currentTime;
        const c = clipDuoi(tl);
        if (a) mau.push({ ms: now - t0, tl, ct: cua(a).ct, mong: c ? sq.giayNguonTaiThuoc(c, tl) : null, rate: cua(a).rate, clip: c?.id ?? null, src: a.getAttribute('src') ?? '' });
      }
      huy();
      await act(async () => { st().setIsPlaying(false); });
      await act(async () => root.unmount());
      host.remove();
      const dau = mau[0];
      const cuoi = mau[mau.length - 1];
      const giay = (cuoi.ms - dau.ms) / 1000;
      return {
        mau, ngoaiKhung, giay,
        nhanh: (cuoi.tl - dau.tl) / giay,
        rateThay: [...new Set(mau.map((m) => m.rate))],
        tomTat: mau.filter((_, i) => i % 15 === 0).map((m) => `${m.tl.toFixed(3)}/${m.ct.toFixed(3)}→${m.mong?.toFixed(3) ?? '∅'}@${m.rate.toFixed(2)}`).join(' '),
      };
    };
    /** Lệch lớn nhất |đồng hồ thẻ − nguồn mong tại thước| (bỏ ±`bo` s quanh mốc `moi`). */
    const lechMax = (mau: { tl: number; ct: number; mong: number | null }[], moi = Number.NaN, bo = 0.15) =>
      Math.max(0, ...mau.filter((m) => m.mong !== null && !(Math.abs(m.tl - moi) < bo)).map((m) => Math.abs(m.ct - (m.mong as number))));
    const trongGio = (x: number) => x >= 0.8 && x <= 1.2;
    /** Lệch lớn nhất theo GIÂY THƯỚC: |`giayThuocTaiNguon`(clip dưới thước, đồng hồ thẻ) − thước| — không phụ thuộc tốc độ
     *  (nhịp đăng 66 ms + nhịp đo 16 ms ⇒ ~0,1 s); một ánh xạ nhân tốc độ hai lần thì số này lớn dần theo thời gian. */
    const lechThuoc = (mau: { tl: number; ct: number }[]) =>
      Math.max(0, ...mau.map((m) => { const c = clipDuoi(m.tl); return c ? Math.abs(sq.giayThuocTaiNguon(c, m.ct) - m.tl) : 0; }));

    // L1 · ĐỐI CHỨNG: rVFC khoẻ — thước bám đúng đường qua đồng hồ thẻ (không nhân tốc độ hai lần, không đồng hồ phụ).
    dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, false);
    const khoe = await phat('khoe', 0, 1500);
    check(`L1 · rVFC khoẻ: clip ramp dài ${sq.segmentDuration(segA()).toFixed(3)} s; thước ${khoe.nhanh.toFixed(2)}× giờ thật, trễ sau giayThuocTaiNguon(đồng hồ thẻ) tối đa ${lechThuoc(khoe.mau).toFixed(3)} s thước (≤ 0,15), thước chỉ đổi trong rVFC (${khoe.ngoaiKhung} lần ngoài)`,
      gan(sq.segmentDuration(segA()), 4, 1e-9) && trongGio(khoe.nhanh) && lechThuoc(khoe.mau) <= 0.15 && khoe.ngoaiKhung === 0, khoe.tomTat);

    // L2 · CA ĐO: mô hình WKWebView — nấc > 2× không có rVFC.
    dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, false);
    const wk = await phat('wk', 0, 1500);
    check(`L2 · WKWebView (> 2× không rVFC): thước ${wk.nhanh.toFixed(2)}× giờ thật (0,8…1,2; bản 2.9.0 đo 0,47× rồi đứng)`,
      trongGio(wk.nhanh), wk.tomTat);
    check(`L2 · … lệch nguồn ↔ ánh xạ tại từng nhịp tối đa ${lechMax(wk.mau).toFixed(3)} s (≤ 0,4; bản 2.9.0 đo 1,706)`, lechMax(wk.mau) <= 0.4, wk.tomTat);
    check(`L2 · … nấc playbackRate đi QUA 2× rồi lên tiếp theo đường: [${wk.rateThay.map((r) => r.toFixed(3)).join(', ')}] (có nấc ≥ 2,5)`,
      wk.rateThay.some((r) => r > 2) && Math.max(...wk.rateThay) >= 2.5, wk.tomTat);

    // L3 · vắt mối nối A(ramp) → B (nam châm BẬT, B khít đuôi A ở 4) từ 2,2 trong 2 s — cùng mô hình.
    dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, true);
    const aKet = segA().timelineStart + sq.segmentDuration(segA());
    const noi = await phat('wk', 2.2, 2000);
    const sauNoi = noi.mau.filter((m) => m.tl >= aKet + 0.15);
    check(`L3 · WKWebView, vắt mối nối (A hết ở ${aKet.toFixed(3)}): thước ${noi.nhanh.toFixed(2)}× giờ thật và QUA mối nối (tới ${noi.mau[noi.mau.length - 1].tl.toFixed(3)}; bản 2.9.0 đứng ở 2,24)`,
      gan(aKet, 4, 1e-9) && trongGio(noi.nhanh) && sauNoi.length > 0 && sauNoi.every((m) => m.clip === 'clipB'), noi.tomTat);
    check(`L3 · … sau mối nối thẻ đọc vùng nguồn của B (≥ 8,5), lệch tại từng nhịp (bỏ ±0,15 s quanh mối) tối đa ${lechMax(noi.mau, aKet).toFixed(3)} s (≤ 0,4)`,
      sauNoi.length > 0 && sauNoi.every((m) => m.ct >= 8.5 - 1e-6) && lechMax(noi.mau, aKet) <= 0.4, noi.tomTat);

    // L4 · IDENTITY tốc độ hằng ≤ 2× (cùng mô hình): đường thường y nguyên — thước chỉ đi trong rVFC, kể cả 0,25× (khung
    // cách nhau 167 ms thật: im lặng giữa hai khung KHÔNG phải «thẻ không trình khung»).
    for (const r of [1, 2, 0.25]) {
      dungCanh(r === 1 ? null : { rate: r, giuCaoDo: true }, false);
      const h = await phat('wk', 0, 1200);
      // Thước đi theo KHUNG được trình: ở 0,25× khung cách nhau 1/(24 × 0,25) = 167 ms thật ⇒ trần trễ = một khung ra + 50 ms.
      const tran = Math.max(0.15, 1 / (FPS * r) + 0.05);
      check(`L4 · hằng ${r}×: thước ${h.nhanh.toFixed(2)}× giờ thật, trễ tối đa ${lechThuoc(h.mau).toFixed(3)} s thước (≤ ${tran.toFixed(3)}), đổi ngoài rVFC ${h.ngoaiKhung} lần (phải 0)`,
        trongGio(h.nhanh) && lechThuoc(h.mau) <= tran && h.ngoaiKhung === 0 && h.rateThay.length === 1 && h.rateThay[0] === r, h.tomTat);
    }

    // L5 · cùng mô hình, tốc độ HẰNG 3× (chưa đo trên bản cài — trang đo chỉ có 0,5 / 1 / 2×): thước vẫn phải đi.
    dungCanh({ rate: 3, giuCaoDo: true }, false);
    const ba = await phat('wk', 0, 1200);
    check(`L5 · hằng 3× không rVFC: thước ${ba.nhanh.toFixed(2)}× giờ thật, trễ tối đa ${lechThuoc(ba.mau).toFixed(3)} s thước (≤ 0,2 — nhịp đăng 66 ms sau 100 ms im đầu)`,
      trongGio(ba.nhanh) && lechThuoc(ba.mau) <= 0.2, ba.tomTat);

    /* L6 · VÒNG KÍN TỐC ĐỘ RAMP (26/09): thẻ giả ĐỨNG 100 ms mỗi cú gán vắt 2× — giá đo trên bản cài 3.0 (8 lượt, trung vị
       95 ms đi lên · 104 ms đi xuống). Thước đọc đồng hồ thẻ nên không bao giờ lấy lại phần ấy nếu nấc chỉ theo đường
       (mã trước vòng kín: ~0,93× cả clip); vòng kín đuổi về giờ thật mà KHÔNG được tự tạo thêm cú vắt 2× nào. */
    VAT_2X_MS = 100;
    soVat2x = 0;
    dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, false);
    const kin = await phat('wk', 0, 3900);
    VAT_2X_MS = 0;
    check(`L6 · thẻ đứng 100 ms mỗi cú vắt 2×: thước ${kin.nhanh.toFixed(3)}× giờ thật cả clip ramp (≥ 0,97; mã trước vòng kín ≈ 0,93), vắt 2× ${soVat2x} lần (= 2 — đường chỉ vắt hai lần)`,
      kin.nhanh >= 0.97 && soVat2x === 2, kin.tomTat);

    /* L7 · ĐOẠN BẰNG LỆCH LƯỚI (rà soát cuối 3.2) — MÔ PHỎNG THUẦN trên chính hàm sản phẩm `tocDoPhatGiu`: thước đăng mỗi
       66,7 ms, neo/đứng/lệch như effect của VideoPlayer, mỗi cú gán mất 3 ms đồng hồ thẻ (vắt 2×: 100 ms). 1,5× và 3×
       (Bullet) nằm sát ranh hai nấc ⇒ không trễ thì phần bù lật nấc mỗi lần đăng. Đối chứng dương cùng vòng: `tocDoPhatTai`
       trần (không trễ) phải lật nhiều hơn hẳn — thước thấy được cái nó canh. */
    {
      const moPhong = (duong: DiemTocDo[], giu: boolean) => {
        const seg = { id: 's', startTime: 0, endTime: 10, timelineStart: 0, tocDo: td.chuanTocDo({ rate: 1, duong }) } as never;
        const PUB = 1000 / 15;
        let src = 0, w = 0, q = sq.tocDoPhatTai(seg, 0), dung = 0, next = PUB, n = 0;
        let neo: { tl: number; luc: number; tlT: number; lucT: number } | null = null;
        while (src < 10 && w < 60_000) {
          if (w >= dung) src += q / 1000;
          w += 1;
          if (w < next) continue;
          next += PUB;
          const ct = sq.giayThuocTaiNguon(seg, src);
          let tre = neo ? neo.tl + (w - neo.luc) / 1000 - ct : Number.NaN;
          const dungLau = neo !== null && w - neo.lucT - (ct - neo.tlT) * 1000 > 150;
          if (!neo || dungLau || !(Math.abs(tre) <= 0.3)) { neo = { tl: ct, luc: w, tlT: ct, lucT: w }; tre = 0; } else { neo.tlT = ct; neo.lucT = w; }
          const r = giu ? sq.tocDoPhatGiu(seg, ct, tre, q) : sq.tocDoPhatTai(seg, ct, tre);
          if (r !== q) { n += 1; dung = w + ((q <= 2) !== (r <= 2) ? 100 : 3); q = r; }
        }
        return n;
      };
      const bullet = mau('bullet') as DiemTocDo[];
      for (const [ten, duong, tran] of [['đoạn bằng 1,5×', [{ x: 0, v: 1 }, { x: 0.1, v: 1.5 }, { x: 0.9, v: 1.5 }, { x: 1, v: 1 }], 20],
        ['Bullet 3×', bullet, 18]] as Array<[string, DiemTocDo[], number]>) {
        const coTre = moPhong(duong, true), khongTre = moPhong(duong, false);
        check(`L7 · ${ten}: ${coTre} cú gán có trễ 20 ms (≤ ${tran}) · đối chứng không trễ ${khongTre} (> ${coTre + 5})`, coTre <= tran && khongTre > coTre + 5);
      }
    }

    /* §M2 · BẢN DỰNG SẴN — khoá, nguồn ảo, gương store (26/09, làn F). Thuần trên hàm sản phẩm `services/banDungRamp.ts`. */
    const bd = await import('../../src/cut/services/banDungRamp');
    const { sourceOf } = await import('../../src/cut/store/sources');
    {
      dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, true);
      const a = segA();
      const nguonA = sourceOf(st().sources, a)!;
      const k0 = bd.khoaBanDung(a, nguonA);
      const khoaCua = (p: Partial<VideoSegment>) => bd.khoaBanDung({ ...a, ...p } as VideoSegment, nguonA);
      check('§M2 khoá: clip ramp có khoá; clip không ramp / giữ khung / nguồn web ⇒ không (đường cũ)',
        k0 !== null && khoaCua({ tocDo: undefined }) === null && khoaCua({ giuKhung: { dau: 0.5 } } as never) === null
          && bd.khoaBanDung(a, { ...nguonA, ref: { ...nguonA.ref, path: 'web:1' } }) === null);
      check('§M2 chỉ đường VƯỢT 2× đi bản dựng: Hero (≤ 1×) · Montage (đỉnh đúng 2×) ⇒ đường cũ; Bullet / Jump Cut / Flash ⇒ bản dựng',
        khoaCua({ tocDo: ramp(mau('hero')) }) === null && khoaCua({ tocDo: ramp(mau('montage')) }) === null
          && ['bullet', 'jumpCut', 'flashIn', 'flashOut'].every((id) => khoaCua({ tocDo: ramp(mau(id)) }) !== null));
      check('§M2 khoá: dời trên thước KHÔNG đổi; đổi đường / vào / ra / file nguồn ⇒ đổi',
        khoaCua({ timelineStart: 3 }) === k0 && khoaCua({ startTime: 0.5 }) !== k0 && khoaCua({ endTime: 7.5 }) !== k0
          && khoaCua({ tocDo: td.chuanTocDo({ rate: 1, giuCaoDo: true, duong: HERO }) }) !== k0
          && bd.khoaBanDung(a, { ...nguonA, ref: { ...nguonA.ref, sizeBytes: 2 } }) !== k0);
      const segs0 = st().segments, srcs0 = st().sources;
      const truoc = bd.phatQuaBanDung(segs0, srcs0);
      check('§M2 chưa có bản nào ⇒ bản phát là CHÍNH hai mảng của store (dự án không ramp không tốn gì)', truoc.segments === segs0 && truoc.sources === srcs0);
      bd.__banDungXongThu(a, nguonA, 'blob:http://localhost/ban-dung-A');
      const sau = bd.phatQuaBanDung(segs0, srcs0);
      const aAo = sau.segments.find((s) => s.id === 'clipA')!;
      const bAo = sau.segments.find((s) => s.id === 'clipB')!;
      const ao = sau.sources.find((e) => e.id === 'bdr:clipA');
      const main = st().sources[0]?.id ?? null;
      const tl = 1.3;
      const hit = tm.locateTimeline(sau.segments, tl, main);
      check(`§M2 bản xong ⇒ clip A thành clip 1× của nguồn ảo: cùng chỗ + bề dài thước (${sq.segmentDuration(aAo).toFixed(6)} = ${sq.segmentDuration(a).toFixed(6)}), đồng hồ thẻ = giây thước − đầu clip; B y nguyên; nguồn ảo nối SAU nguồn thật`,
        aAo.sourceId === 'bdr:clipA' && !aAo.tocDo && gan(sq.segmentDuration(aAo), sq.segmentDuration(a), 1e-9) && aAo.timelineStart === a.timelineStart
          && bAo === segs0.find((s) => s.id === 'clipB') && !!ao && ao.url === 'blob:http://localhost/ban-dung-A' && sau.sources[0] === srcs0[0]
          && hit?.sourceKey === 'bdr:clipA' && gan(hit.sourceTime, tl - a.timelineStart, 1e-9)
          && gan(tm.publishTimelineTarget(sau.segments, 2.5, 'bdr:clipA', main, 2.4) ?? NaN, a.timelineStart + 2.5, 1e-9));
      check('§M2 bản phát nhớ theo tham chiếu (cùng mảng ⇒ cùng kết quả, không dựng lại mỗi nhịp)', bd.phatQuaBanDung(segs0, srcs0) === sau);
      bd.datDungBanDung(false);
      const tat = bd.phatQuaBanDung(segs0, srcs0);
      bd.datDungBanDung(true);
      check('§M2 tắt dùng (A/B của trang đo) ⇒ đường cũ', tat.segments === segs0);
      const doiDuong = st().segments.map((s) => (s.id === 'clipA' ? { ...s, tocDo: td.chuanTocDo({ rate: 1, giuCaoDo: true, duong: HERO }) } : s));
      check('§M2 đường đổi mà bản cũ còn trong sổ ⇒ KHÔNG dùng bản lạc khoá (đường cũ tới khi bản mới xong)', bd.phatQuaBanDung(doiDuong, srcs0).segments === doiDuong);
      const dur0 = st().videoDuration;
      st().setPreviewSource('bdr:clipA', { keepPlaying: true });
      const g = st();
      check(`§M2 store: xem nguồn ảo ⇒ URL bản dựng, id ảo; độ dài/tên vẫn của nguồn THẬT (${g.videoDuration} = ${dur0}); sàn seek 0`,
        g.videoUrl === 'blob:http://localhost/ban-dung-A' && g.previewSourceId === 'bdr:clipA' && g.videoDuration === dur0 && g.videoName === NGUON.name
          && (g.probe?.startTimeSec ?? 0) === 0);
      st().setPreviewSource(main!, { keepPlaying: true });
      check('§M2 store: trở về nguồn thật ⇒ URL thật', st().videoUrl === URL_NGUON && st().previewSourceId === main);
      bd.boHetBanDung();
      check('§M2 `boHetBanDung` (đóng dự án) ⇒ sổ rỗng, bản phát về mảng thật', bd.phatQuaBanDung(st().segments, st().sources).segments === st().segments && bd.nguonBanDung('bdr:clipA') === null);
    }

    /* L8 · BẢN DỰNG SẴN TRONG VideoPlayer THẬT (26/09, làn F): cùng cảnh L3 (A ramp [(0·1)(0,3·3)(1·1)] khít B), bản của A
       `xong`. Mô hình thẻ `wk` + thẻ ĐỨNG 100 ms mỗi cú vắt 2× (L6) — nếu khung xem còn đổi nấc thì cú đứng lộ ra. Phải:
       thẻ active trong A là BẢN DỰNG, không một cú gán `playbackRate` nào, không vắt 2×, thước 1× giờ thật và = đầu A + đồng
       hồ thẻ; qua mối nối A → B thẻ về NGUỒN THẬT đọc vùng của B (≥ 8,5). Đối chứng dương cùng lượt: tắt dùng bản ⇒ vắt 2×. */
    {
      VAT_2X_MS = 100;
      dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, true);
      bd.__banDungXongThu(segA(), sourceOf(st().sources, segA())!, 'blob:http://localhost/ban-dung-A');
      soGan = 0;
      soVat2x = 0;
      const kq8 = await phat('wk', 0.2, 4600, true);
      const trongA = kq8.mau.filter((m) => m.tl > 0.35 && m.tl < 3.85);
      const sauB = kq8.mau.filter((m) => m.tl > 4.2);
      const lechA = Math.max(0, ...trongA.map((m) => Math.abs(m.tl - (segA().timelineStart + m.ct))));
      check(`L8 · bản dựng: trong A thẻ active là bản dựng (${trongA.filter((m) => m.src === 'blob:http://localhost/ban-dung-A').length}/${trongA.length} nhịp), ${soGan} cú gán playbackRate, ${soVat2x} cú vắt 2×; thước ${kq8.nhanh.toFixed(3)}× giờ thật; |thước − (đầu A + đồng hồ thẻ)| ≤ ${lechA.toFixed(3)} s (≤ 0,1)`,
        trongA.length > 50 && trongA.every((m) => m.src === 'blob:http://localhost/ban-dung-A' && m.rate === 1) && soGan === 0 && soVat2x === 0
          && kq8.nhanh >= 0.97 && kq8.nhanh <= 1.03 && lechA <= 0.1, kq8.tomTat);
      check(`L8 · … qua mối nối: sau A thẻ về nguồn thật, đọc vùng của B (≥ 8,5) — ${sauB.length} nhịp`,
        sauB.length > 5 && sauB.every((m) => m.src === URL_NGUON && m.ct >= 8.5 - 1e-6 && m.clip === 'clipB'), kq8.tomTat);
      bd.datDungBanDung(false);
      soVat2x = 0;
      dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, true);
      const cu8 = await phat('wk', 0.2, 1500, true);
      bd.datDungBanDung(true);
      bd.boHetBanDung();
      VAT_2X_MS = 0;
      check(`L8 · ĐỐI CHỨNG: tắt dùng bản dựng ⇒ đường cũ vắt 2× (${soVat2x} lần ≥ 1) trên thẻ nguồn`, soVat2x >= 1 && cu8.mau.every((m) => m.src === URL_NGUON), cu8.tomTat);
    }

    /* L9 · ĐANG DỪNG trên clip A: bản dựng xong ⇒ preview sang nguồn ảo NGAY (không đợi bấm phát — đổi lúc phát là một cú
       nạp nguội ở khung đầu); sửa đường (khoá đổi) ⇒ về nguồn thật NGAY, không đứng ở một nguồn ảo không còn clip nào. */
    {
      dungCanh({ rate: 2, giuCaoDo: true, duong: DUONG_DO }, true);
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { st().setIsPlaying(false); st().setCurrentTime(1); });
      await ngu(40);
      const the = () => host.querySelector('video[data-video-role="active"]')?.getAttribute('src') ?? '';
      const main = st().sources[0]?.id ?? null;
      const truocSrc = the();
      await act(async () => { bd.__banDungXongThu(segA(), sourceOf(st().sources, segA())!, 'blob:http://localhost/ban-dung-A'); });
      await ngu(40);
      const sauXong = { id: st().previewSourceId, src: the(), playing: st().isPlaying };
      await act(async () => { st().setSegmentTocDo('clipA', { rate: 2, giuCaoDo: true, duong: HERO }); });
      await ngu(40);
      const sauSua = { id: st().previewSourceId, src: the() };
      bd.boHetBanDung();
      await act(async () => root.unmount());
      host.remove();
      check(`L9 · dừng trên A: bản xong ⇒ preview nguồn ảo (${sauXong.id}, thẻ ${sauXong.src}) mà KHÔNG tự phát; sửa đường ⇒ về nguồn thật (${sauSua.id}, ${sauSua.src})`,
        truocSrc === URL_NGUON && sauXong.id === 'bdr:clipA' && sauXong.src === 'blob:http://localhost/ban-dung-A' && sauXong.playing === false
          && sauSua.id === main && sauSua.src === URL_NGUON);
    }
  }

  console.log(`\n${passed + failed} phép`);
  if (failed > 0) {
    console.error(`✗ check:cut:tocdo:ramp — ${failed} phép ĐỎ`);
    process.exit(1);
  }
  console.log(`✓ check:cut:tocdo:ramp — ${passed} phép XANH`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
