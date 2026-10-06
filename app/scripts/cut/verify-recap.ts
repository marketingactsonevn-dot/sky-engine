/**
 * GATE RECAP TỰ RẢI ẢNH THEO NHỊP (HM-AI-06) — `core/recap.ts`
 * + phần store của `services/recap.ts`.
 *
 *   A · THỨ TỰ ẢNH — giờ chụp EXIF (sắp ổn định, ảnh không giờ dính theo ảnh đứng trước), thứ tự chọn.
 *   B · CHIA NHỊP — tự động theo CẶP nhịp lấp kín bài, trần 8, thừa ảnh ⇒ báo `boQua`; số cố định.
 *   C · KẾ HOẠCH + MA TRẬN 3 buổi (60/150/300 ảnh) × 3 bài (nhanh/chậm/rubato): mọi mốc cắt là PHẦN TỬ của
 *       lưới dò (không nhân BPM); mốc trên FILE RA (mô phỏng đúng luật `-t` của sidecar) lệch nhịp ≤ ½ khung.
 *       ĐỐI CHỨNG DƯƠNG ①: lưới nhân BPM trên bài rubato trượt pha hàng trăm ms. ②: độ dài clip = hiệu hai
 *       mốc nhịp (cách bản nháp highlight) ⇒ file ra trôi nhiều khung ở cuối.
 *   D · HẠ XUỐNG — clip nối liền, một nhóm gộp, nhạc gắn, cắt chính xác, đọc trong khe (không lấn ảnh bên),
 *       Ken Burns xen kẽ ghi mốc (C14); IDENTITY: tắt chuyển động ⇒ không `bienDoi`.
 *   E · STORE THẬT — `haRecapVaoStore`: MỘT bước hoàn tác «Build recap» gỡ trọn nguồn + clip + nhạc; làm lại.
 *   F · FILE THẬT (sidecar) — 10 ảnh: master dài ĐÚNG tổng khung; dựng qua `buildExportPlan` → `toCutTasks`
 *       → `duToanNhomGop` → ffmpeg; cú đổi ảnh trên file ra rơi ĐÚNG khung kế hoạch (≤ 1 khung). ĐỐI CHỨNG:
 *       độ dài = hiệu mốc nhịp ⇒ cú đổi ảnh cuối trôi > 1 khung.
 *
 * `RECAP_PHA=1` = phá cố ý: `giayChoKhung` trả hiệu mốc nhịp (cách cũ) ⇒ C-trên-file-ra và F phải ĐỎ.
 * Chạy: npm run check:cut:recap
 */
import { moMoiTruong } from './dom-that';
moMoiTruong();

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import {
  boCucMaster,
  chiaNhip,
  cuaSoGiay,
  giayChoKhung,
  giayKhe,
  haRecap,
  keHoachRecap,
  khoaGioChup,
  luoiRecap,
  xepThuTuAnh,
  DU_KHE_GIAY,
  TRAN_NHIP_MOT_ANH,
  type KeHoachRecap,
} from '../../src/cut/core/recap';
import type { PhanTichNhac } from '../../src/cut/core/nhip';
import { buildAnhClipArgs } from '../../src/cut/engine/nenMo';
import { toFFmpegTime } from '../../src/cut/core/timecode';
import type { VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const PHA = process.env.RECAP_PHA === '1';

let soPhep = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

/** Clip hạ xuống — bản phá cố ý đặt độ dài = hiệu mốc nhịp rồi nối liền lại (như `dungNhapHighlight`). */
function haTheoPha(ke: KeHoachRecap, clips: VideoSegment[]): VideoSegment[] {
  if (!PHA) return clips;
  let t = clips[0]?.timelineStart ?? 0;
  return clips.map((c, i) => {
    const d = ke.bien[i + 1] - ke.bien[i];
    const moi = { ...c, endTime: c.startTime + d, timelineStart: t };
    t += d;
    return moi;
  });
}

/**
 * LUẬT `-t` CỦA SIDECAR (đo 24/09, ffmpeg 8.1.2, 30 fps): `-t 1.250`→38 khung · `-t 1.266`→38 · `-t 1.267`→39
 * ⇒ số khung = số k với k/fps < T, T là chuỗi 3 chữ số (`toFFmpegTime`). Tính bằng số nguyên cho fps nguyên.
 */
function khungRaCuaT(giay: number, fps: number): number {
  const ms = Math.round(Number(toFFmpegTime(giay)) * 1000);
  return Math.ceil((ms * fps) / 1000 - 1e-9);
}

/* ─────────────────────────────── lưới nhịp tổng hợp ─────────────────────────────── */
function baiDeu(bpm: number, T: number, pha = 0.2): PhanTichNhac {
  const nhip: number[] = [];
  for (let k = 0; ; k++) {
    // Bài «đều» vẫn sinh bằng CỘNG DỒN chu kỳ (như một bộ dò trả về) — không phải k × chu kỳ.
    const t = k === 0 ? pha : nhip[k - 1] + 60 / bpm;
    if (t >= T) break;
    nhip.push(t);
  }
  return { bpm, tinCay: 0.95, nhip, nhipManh: nhip.filter((_, i) => i % 4 === 0), thoiLuong: T };
}
/** Rubato: nhịp dài/ngắn dần ±18 % quanh 84 BPM theo câu nhạc 32 nhịp. */
function baiRubato(T: number): PhanTichNhac {
  const nhip: number[] = [];
  let t = 0.35;
  for (let k = 0; t < T; k++) {
    nhip.push(t);
    t += (60 / 84) * (1 + 0.18 * Math.sin((2 * Math.PI * k) / 32));
  }
  const bpm = 60 / ((nhip.at(-1)! - nhip[0]) / (nhip.length - 1));
  return { bpm, tinCay: 0.42, nhip, nhipManh: nhip.filter((_, i) => i % 4 === 0), thoiLuong: T };
}

/* ═══════════════════════════════ A ═══════════════════════════════ */
console.log('\n─── A · thứ tự ảnh');
{
  check('khoá giờ chụp EXIF «2026:06:03 15:47:04» ⇒ 20260603154704', khoaGioChup('2026:06:03 15:47:04') === '20260603154704');
  check('giờ chụp toàn số 0 (máy chưa đặt giờ) / rác / không phải chuỗi ⇒ null',
    khoaGioChup('0000:00:00 00:00:00') === null && khoaGioChup('hôm qua') === null && khoaGioChup(42) === null);
  const a = (ten: string, chup?: string) => ({ duong: `/p/${ten}`, ten, chupLuc: chup ?? null });
  const ds = [
    a('c.jpg', '2026:06:03 12:00:00'),
    a('x.png'),                                  // không giờ — dính theo c
    a('a.jpg', '2026:06:03 09:00:00'),
    a('b1.jpg', '2026:06:03 10:00:00'),
    a('b2.jpg', '2026:06:03 10:00:00'),          // cùng giây với b1 — giữ thứ tự chọn
  ];
  const { anh, khongGio } = xepThuTuAnh(ds, 'gioChup');
  check('giờ chụp: a → b1 → b2 → c → x (ổn định; ảnh không giờ đi theo ảnh đứng trước nó)',
    anh.map((x) => x.ten).join(',') === 'a.jpg,b1.jpg,b2.jpg,c.jpg,x.png', anh.map((x) => x.ten).join(','));
  check('đếm ảnh không giờ = 1 (UI nói ra)', khongGio === 1);
  check('thứ tự chọn: y nguyên', xepThuTuAnh(ds, 'thuTuChon').anh.map((x) => x.ten).join(',') === 'c.jpg,x.png,a.jpg,b1.jpg,b2.jpg');
  const dauKhongGio = [a('z.png'), a('q.jpg', '2026:01:01 00:00:01'), a('p.jpg', '2025:12:31 23:59:59')];
  check('cụm dẫn đầu không giờ đứng đầu; phần còn lại theo giờ',
    xepThuTuAnh(dauKhongGio, 'gioChup').anh.map((x) => x.ten).join(',') === 'z.png,p.jpg,q.jpg');
  const khongAi = [a('2.png'), a('1.png')];
  check('không ảnh nào có giờ ⇒ giữ thứ tự chọn (không đảo ngẫu nhiên)', xepThuTuAnh(khongAi, 'gioChup').anh[0].ten === '2.png');
}

/* ═══════════════════════════════ B ═══════════════════════════════ */
console.log('\n─── B · chia nhịp');
{
  const t = chiaNhip(10, 64, 'tuDong');
  check('tự động 10 ảnh / 64 nhịp: mỗi ảnh 6 hoặc 8 nhịp (chẵn), tổng 64', t.nhip.every((k) => k % 2 === 0 && k >= 6 && k <= 8)
    && t.nhip.reduce((s, k) => s + k, 0) === 64 && t.boQua === 0, JSON.stringify(t));
  const lech = t.nhip.map((k, i) => (k === 8 ? i : -1)).filter((i) => i >= 0);
  check('cặp dư rải đều (không dồn cả vào đầu hay cuối)', lech.length === 2 && lech[0] >= 2 && lech[1] >= 6, JSON.stringify(lech));
  const le = chiaNhip(10, 65, 'tuDong');
  check('nhịp lẻ còn thừa ⇒ bỏ đúng một nhịp (không có ảnh 3/5 nhịp)', le.nhip.reduce((s, k) => s + k, 0) === 64 && le.nhip.every((k) => k % 2 === 0));
  const tran = chiaNhip(5, 200, 'tuDong');
  check(`bài dài hơn nhiều ⇒ trần ${TRAN_NHIP_MOT_ANH} nhịp mỗi ảnh (recap ngắn hơn bài)`, tran.nhip.every((k) => k === TRAN_NHIP_MOT_ANH));
  const thua = chiaNhip(100, 120, 'tuDong');
  check('thừa ảnh: 100 ảnh / 120 nhịp ⇒ 60 ảnh × 2 nhịp, bỏ qua 40 (nói ra)', thua.nhip.length === 60 && thua.boQua === 40 && thua.nhip.every((k) => k === 2));
  const co = chiaNhip(10, 30, 4);
  check('cố định 4 nhịp: 10 ảnh / 30 nhịp ⇒ 7 ảnh, bỏ 3', co.nhip.length === 7 && co.boQua === 3 && co.nhip.every((k) => k === 4));
  check('không đủ 2 nhịp ⇒ rỗng, bỏ hết', chiaNhip(3, 1, 'tuDong').nhip.length === 0 && chiaNhip(3, 1, 'tuDong').boQua === 3);
}

/* ═══════════════════════════════ C ═══════════════════════════════ */
console.log('\n─── C · kế hoạch + ma trận 3 buổi × 3 bài (mốc trên file ra ≤ ½ khung; đối chứng dương)');
const FPS = 30;
/** Clip THẬT của kế hoạch (qua `haRecap`, không chuyển động) — bản phá thay độ dài như trên. */
function clipCua(ke: KeHoachRecap, luoi: readonly number[]): VideoSegment[] {
  const { khe, du } = boCucMaster(ke);
  return haTheoPha(ke, haRecap({
    ke, khe, du, anh: khe.map((_, i) => ({ duong: `/p/${i}.png`, ten: `${i}` })), nguonId: 'M', t0: 0, nhomId: 'g', nhacId: 'm',
    chuyenDong: 'khong', bienDo: 'vua',
    nhac: { tieuDe: '', audioUrl: '', doDaiBai: 300, amLuong: 1, fadeVao: 0, fadeRa: 0, bpm: 0, luoi },
  }).clips);
}
/** Mốc cắt TRÊN FILE RA (khung) — cộng số khung mỗi clip ra theo đúng luật `-t` của sidecar. */
function mocFileRa(ke: KeHoachRecap, clips: readonly VideoSegment[]): number[] {
  const ra = [0];
  clips.forEach((c, i) => ra.push(ra[i] + khungRaCuaT(c.endTime - c.startTime, ke.fps)));
  return ra;
}
{
  const bai: Array<[string, PhanTichNhac]> = [
    ['nhanh 128 BPM', baiDeu(128, 300)],
    ['chậm 72 BPM', baiDeu(72, 300)],
    ['rubato ~84 BPM ±18 %', baiRubato(300)],
  ];
  const bang: string[] = [];
  let lechMaxFile = 0;
  let lechMaxHl = 0;
  let troiMax = 0;
  let moiMocTrongLuoi = true;
  for (const [ten, pt] of bai) {
    const { luoi, b0 } = luoiRecap(pt);
    for (const soAnh of [60, 150, 300]) {
      const ke = keHoachRecap(luoi, b0, soAnh, 'tuDong', FPS)!;
      const tapLuoi = new Set(luoi);
      if (!ke.bien.every((x) => tapLuoi.has(x))) moiMocTrongLuoi = false;
      const clips = clipCua(ke, luoi);
      const moc = mocFileRa(ke, clips);
      const lech = Math.max(...moc.map((k, i) => Math.abs(k / FPS - ke.bien[i]) * FPS));
      lechMaxFile = Math.max(lechMaxFile, lech);
      // Khung xem vẽ clip ở `timelineStart`: mốc timeline so với mốc trên file ra.
      const troi = Math.max(...clips.map((c, i) => Math.abs(c.timelineStart + c.endTime - c.startTime - moc[i + 1] / FPS) * FPS));
      troiMax = Math.max(troiMax, troi);
      // Đối chứng ②: độ dài = hiệu mốc nhịp (bản nháp highlight) — tính bằng cùng luật `-t`.
      let pos = 0;
      let hl = 0;
      for (let i = 0; i + 1 < ke.bien.length; i++) {
        pos += khungRaCuaT(ke.bien[i + 1] - ke.bien[i], FPS);
        hl = Math.max(hl, Math.abs(pos / FPS - ke.bien[i + 1]) * FPS);
      }
      lechMaxHl = Math.max(lechMaxHl, hl);
      bang.push(`${ten.padEnd(22)} ${String(soAnh).padStart(3)} ảnh ⇒ dùng ${String(ke.nhipMoiAnh.length).padStart(3)} · bỏ ${String(ke.boQua).padStart(3)} · ${ke.bien.at(-1)!.toFixed(1).padStart(6)} s · lệch file ra ${lech.toFixed(2)} khung · timeline↔file ${(troi / FPS * 1000).toFixed(1)} ms · kiểu highlight ${hl.toFixed(1)} khung`);
    }
  }
  bang.forEach((d) => console.log(`      ${d}`));
  check('mọi mốc cắt của 9 kế hoạch là PHẦN TỬ của lưới dò (không phép nhân BPM nào)', moiMocTrongLuoi);
  check(`mốc cắt trên FILE RA lệch nhịp ≤ ½ khung ở cả 9 ca (max ${lechMaxFile.toFixed(3)} khung)`, lechMaxFile <= 0.5 + 1e-6, lechMaxFile.toFixed(3));
  check(`ĐỐI CHỨNG ②: độ dài = hiệu mốc nhịp ⇒ trôi > 1 khung (max ${lechMaxHl.toFixed(1)} khung)`, lechMaxHl > 1, lechMaxHl.toFixed(2));
  check(`khung xem (timeline) lệch file ra ≤ 1,5 khung ở cả 9 ca (max ${(troiMax / FPS * 1000).toFixed(1)} ms) — bù dồn trong cửa sổ «đúng số khung»`,
    troiMax <= 1.5, troiMax.toFixed(3));

  // Đối chứng ①: lưới nhân BPM trên bài rubato — trượt pha so với nhịp thật.
  const rb = baiRubato(300);
  const chuKy = 60 / rb.bpm;
  let truot = 0;
  for (let k = 0; k < rb.nhip.length; k++) truot = Math.max(truot, Math.abs(rb.nhip[0] + k * chuKy - rb.nhip[k]));
  const deu = baiDeu(128, 300);
  let truotDeu = 0;
  for (let k = 0; k < deu.nhip.length; k++) truotDeu = Math.max(truotDeu, Math.abs(deu.nhip[0] + k * (60 / 128) - deu.nhip[k]));
  console.log(`      lưới nhân BPM: rubato trượt ${(truot * 1000).toFixed(0)} ms · bài đều ${(truotDeu * 1000).toFixed(3)} ms`);
  check('ĐỐI CHỨNG ①: lưới nhân BPM trượt pha > 100 ms trên bài rubato (và ~0 trên bài đều)', truot > 0.1 && truotDeu < 0.001,
    `${truot} / ${truotDeu}`);

  const { luoi, b0 } = luoiRecap(baiDeu(120, 20, 0.3));
  check('lưới recap = [0, …nhịp…, cuối bài]; b0 = nhịp mạnh đầu', luoi[0] === 0 && luoi.at(-1) === 20 && Math.abs(luoi[b0] - 0.3) < 1e-9);
  const ke = keHoachRecap(luoi, b0, 6, 'tuDong', FPS)!;
  check('ảnh đầu phủ cả intro (từ giây 0) tới nhịp thứ k sau nhịp mạnh đầu; ảnh cuối ôm tới hết bài khi đã dùng hết nhịp',
    ke.bien[0] === 0 && Math.abs(ke.bien[1] - (0.3 + ke.nhipMoiAnh[0] * 0.5)) < 1e-9 && ke.denHetBai && ke.bien.at(-1) === 20,
    JSON.stringify(ke.bien));
  const ngan = keHoachRecap(luoi, b0, 4, 'tuDong', FPS)!;
  check('bài dài hơn trần 8 nhịp × số ảnh ⇒ recap dừng ở nhịp, KHÔNG kéo ảnh cuối tới hết bài', !ngan.denHetBai && ngan.bien.at(-1)! < 20);
  check('bài quá ngắn (1 nhịp) ⇒ null', keHoachRecap([0, 0.5, 1], 1, 3, 'tuDong', FPS) === null);
  // ĐOẠN NHẠC (Nhạc vào → Nhạc ra): lưới bắt đầu ở điểm vào, mốc là hiệu hai phần tử lưới, dải nhạc đọc từ điểm vào.
  const rb60 = baiRubato(60);
  const { luoi: lk, b0: bk } = luoiRecap(rb60, { vao: 10, ra: 40 });
  check('đoạn 10→40 s: lưới = [10, …nhịp trong đoạn…, 40], nhịp mạnh đầu ≥ 10', lk[0] === 10 && lk.at(-1) === 40
    && lk.slice(1, -1).every((x) => x > 10 && x < 40) && lk[bk] >= 10 && rb60.nhipManh.includes(lk[bk]));
  const kk = keHoachRecap(lk, bk, 6, 'tuDong', FPS)!;
  check('mốc cắt + điểm vào là phần tử lưới (không nhân BPM), recap ≤ 30 s', kk.bien.every((x) => lk.includes(x + 10)) && kk.bien.at(-1)! <= 30 + 1e-9);
  const { khe: kh2, du: du2 } = boCucMaster(kk);
  const bed = haRecap({ ke: kk, khe: kh2, du: du2, anh: kh2.map((_, i) => ({ duong: `${i}`, ten: `${i}` })), nguonId: 'M', t0: 0, nhomId: 'g', nhacId: 'm',
    chuyenDong: 'khong', bienDo: 'vua', nhac: { tieuDe: '', audioUrl: '', doDaiBai: 60, amLuong: 1, fadeVao: 0, fadeRa: 0, bpm: rb60.bpm, luoi: lk } }).nhac;
  check('dải nhạc đọc từ ĐIỂM VÀO (sourceOffsetSec = 10)', bed.sourceOffsetSec === 10, String(bed.sourceOffsetSec));
  check('đoạn hỏng (vào ≥ ra, NaN) ⇒ cả bài', luoiRecap(rb60, { vao: 30, ra: 20 }).luoi[0] === 0 && luoiRecap(rb60, { vao: NaN, ra: 5 }).luoi.at(-1) === 60);
  check('giayChoKhung ra ĐÚNG số khung ở 24/25/30/60 fps cho 1…400 khung (luật `-t`)',
    [24, 25, 30, 60].every((f) => Array.from({ length: 400 }, (_, i) => i + 1).every((n) => khungRaCuaT(giayChoKhung(n, f), f) === n)));
  check('mọi độ dài trong cửa sổ cuaSoGiay (lo, giữa, hi) cũng ra ĐÚNG số khung ở 24/25/30/60 fps',
    [24, 25, 30, 60].every((f) => Array.from({ length: 400 }, (_, i) => i + 1).every((n) => {
      const { lo, hi } = cuaSoGiay(n, f);
      return [lo, (lo + hi) / 2, hi].every((d) => khungRaCuaT(d, f) === n);
    })));
  check('ĐỐI CHỨNG: đặt đúng n/fps thì ~⅓ số ca ở 30 fps ra THỪA một khung',
    Array.from({ length: 300 }, (_, i) => i + 1).filter((n) => khungRaCuaT(n / 30, 30) !== n).length > 50);
}

/* ═══════════════════════════════ D ═══════════════════════════════ */
console.log('\n─── D · hạ xuống timeline');
function haMau(chuyenDong: 'khong' | 'xenKe', t0 = 12, coMat = true) {
  const pt = baiRubato(40);
  const { luoi, b0 } = luoiRecap(pt);
  const ke = keHoachRecap(luoi, b0, 8, 'tuDong', FPS)!;
  const { khe, du } = boCucMaster(ke);
  const anh = Array.from({ length: ke.nhipMoiAnh.length }, (_, i) => ({ duong: `/png/${i}.png`, ten: `IMG_${i}.jpg` }));
  const ha = haRecap({
    ke, khe, du, anh, nguonId: 'M', t0, nhomId: 'recap_x', nhacId: 'music_x', chuyenDong, bienDo: 'vua',
    vung: anh.map((_, i) => (coMat && i === 1 ? { x0: 0.7, y0: 0.1, x1: 0.95, y1: 0.3 } : null)),
    nhac: { tieuDe: 'bai.mp3', audioUrl: 'asset://bai', duong: '/n/bai.mp3', doDaiBai: 40, amLuong: 0.8, fadeVao: 0.5, fadeRa: 2, bpm: pt.bpm, luoi },
  });
  return { ke, khe, du, ha };
}
{
  const { ke, khe, du, ha } = haMau('xenKe');
  const c = ha.clips;
  check(`${c.length} clip, nối liền từ t0 = 12 (không khe, không chồng)`, c[0].timelineStart === 12
    && c.every((x, i) => i === 0 || Math.abs(x.timelineStart - (c[i - 1].timelineStart + c[i - 1].endTime - c[i - 1].startTime)) < 1e-9));
  check('một nhóm gộp · nhạc gắn mọi clip · cắt chính xác · đúng nguồn master',
    c.every((x) => x.mergeGroupId === 'recap_x' && x.musicIds?.[0] === 'music_x' && x.cutMode === 'precise' && x.sourceId === 'M' && x.isRetained));
  const fps = ke.fps;
  check('mỗi clip đọc TRONG khe của chính ảnh ấy, sau đủ phần dư đầu, đuôi còn gần trọn phần dư cuối (không lấn ảnh bên cạnh)',
    c.every((x, i) => x.startTime >= (khe[i].dau + du) / fps - 1e-3 && x.startTime <= (khe[i].dau + du) / fps
      && x.endTime <= (khe[i].dau + khe[i].soKhung - du) / fps + 1e-3 && x.endTime < (khe[i].dau + khe[i].soKhung) / fps));
  check(`dư mỗi đầu khe = ${DU_KHE_GIAY} s (${du} khung) — chỗ kéo mép`, du === Math.round(DU_KHE_GIAY * fps));
  check('dải nhạc: từ t0, dài đúng tổng clip, đọc từ giây 0 của bài, lưới = lưới đang dùng',
    ha.nhac.startTime === 12 && Math.abs(ha.nhac.duration - ha.doDai) < 1e-9 && ha.nhac.sourceOffsetSec === 0 && ha.nhac.nhip!.length > 10);
  const kieu = c.slice(0, 4).map((x) => {
    const co = x.bienDoi?.duongCong?.co ?? [];
    const xx = x.bienDoi?.duongCong?.x ?? [];
    return co.length === 2 && co[1].giaTri > co[0].giaTri ? 'vao' : co.length === 2 && co[1].giaTri < co[0].giaTri ? 'ra'
      : xx.length === 2 ? (xx[1].giaTri < xx[0].giaTri ? 'lia→' : 'lia←') : '?';
  });
  check('Ken Burns xen kẽ ghi MỐC: vào · lia → · lùi · lia ← (cờ mượt bật)', kieu.join(',') === 'vao,lia→,ra,lia←'
    && c.every((x) => x.bienDoi?.muot === true), kieu.join(','));
  check('mốc Ken Burns trải đúng độ dài clip (≤ 1 ms — mốc làm tròn mili-giây)', c.every((x) => Math.abs((x.bienDoi?.duongCong?.co?.[1]?.tSec ?? 0) - (x.endTime - x.startTime)) < 1e-3));
  const coMat = JSON.stringify(c[1].bienDoi?.duongCong?.x);
  const khongMat = JSON.stringify(haMau('xenKe', 12, false).ha.clips[1].bienDoi?.duongCong?.x);
  check('vùng mặt engine đi vào mốc: cùng ảnh có mặt lệch phải ⇒ đường lia KHÁC ảnh không mặt', coMat !== khongMat, coMat);
  const tat = haMau('khong').ha.clips;
  check('IDENTITY: tắt chuyển động ⇒ clip KHÔNG mang bienDoi', tat.every((x) => x.bienDoi === undefined));
  check('mở/kết: ảnh đầu hiện dần 0,5 s, ảnh cuối tối dần 2 s = đúng hai số fade của dải nhạc; mối nối bên trong cắt thẳng',
    c[0].hinhVao === 0.5 && c.at(-1)!.hinhRa === 2 && c.slice(1).every((x) => !x.hinhVao) && c.slice(0, -1).every((x) => !x.hinhRa)
    && c.every((x) => !x.chuyenCanhRa), `${c[0].hinhVao}/${c.at(-1)!.hinhRa}`);
}

/* ═══════════════════════════════ E ═══════════════════════════════ */
console.log('\n─── E · store thật: MỘT bước hoàn tác');
{
  // Store + dịch vụ nạp qua vite SSR (cùng khuôn các gate UI): chúng đọc `import.meta.env`.
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    cacheDir: mkdtempSync(join(tmpdir(), 'sky-recap-vite-')),
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { haRecapVaoStore, NHAN_DUNG_RECAP } = await vite.ssrLoadModule('/src/cut/services/recap.ts');
  await vite.close();
  const pt = baiRubato(30);
  const { luoi, b0 } = luoiRecap(pt);
  const ke = keHoachRecap(luoi, b0, 6, 'tuDong', FPS)!;
  const { khe, du, tongKhung } = boCucMaster(ke);
  const anh = Array.from({ length: ke.nhipMoiAnh.length }, (_, i) => ({ duong: `/png/${i}.png`, ten: `IMG_${i}.jpg`, goc: `/Anh/Buoi/IMG_${i}.jpg` }));
  const probe = {
    durationSec: tongKhung / FPS, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 1, streams: [],
    video: { index: 0, codecType: 'video', codecName: 'h264', width: 180, height: 320, fps: FPS },
  } as never;
  const truocSeg = useStore.getState().segments.length;
  const kq = haRecapVaoStore({
    ref: { path: '/cfg/anh-clip/recap-1.mp4', name: 'recap-1.mp4', sizeBytes: 1 }, url: 'asset://recap', probe,
    anh, ke, khe, du, chuyenDong: 'xenKe', nhac: { ten: 'bai.mp3', url: 'asset://bai', path: '/n/bai.mp3', phanTich: pt }, luoi,
  });
  const s1 = useStore.getState();
  check('dựng: 1 nguồn + clip + 1 dải nhạc, nhãn «Build recap»', kq.ok && s1.sources.length === 1
    && s1.segments.length === truocSeg + ke.nhipMoiAnh.length && s1.musicTracks.length === 1 && s1.historyLabel === NHAN_DUNG_RECAP,
    `${s1.sources.length}/${s1.segments.length}/${s1.musicTracks.length}/${s1.historyLabel}`);
  check('nguồn master có probe + url (khung xem phát được ngay)', s1.sources[0].probe?.durationSec === tongKhung / FPS && s1.sources[0].url === 'asset://recap');
  check('thư mục xuất đề xuất cạnh ẢNH (không trong thư mục dữ liệu app)', s1.outputDir === '/Anh/Buoi/clips', s1.outputDir);
  const soBuoc = s1.undoStack.length;
  s1.undo();
  const s2 = useStore.getState();
  check('⌘Z MỘT lần ⇒ không còn nguồn, clip, nhạc nào của recap', s2.sources.length === 0 && s2.segments.length === truocSeg && s2.musicTracks.length === 0,
    `${s2.sources.length}/${s2.segments.length}/${s2.musicTracks.length}`);
  check('đúng một bước hoàn tác được thêm', s2.undoStack.length === soBuoc - 1);
  s2.redo();
  const s3 = useStore.getState();
  check('làm lại ⇒ recap trở về nguyên vẹn', s3.sources.length === 1 && s3.segments.length === truocSeg + ke.nhipMoiAnh.length && s3.musicTracks.length === 1);
  // Lượt thứ hai nối SAU đuôi nội dung, không đè.
  const kq2 = haRecapVaoStore({
    ref: { path: '/cfg/anh-clip/recap-2.mp4', name: 'recap-2.mp4', sizeBytes: 1 }, url: 'asset://recap2', probe,
    anh, ke, khe, du, chuyenDong: 'khong', nhac: { ten: 'bai.mp3', url: 'asset://bai', path: '/n/bai.mp3', phanTich: pt }, luoi,
  });
  const s4 = useStore.getState();
  const cuoi1 = Math.max(...(s3.segments as VideoSegment[]).map((x) => x.timelineStart + x.endTime - x.startTime));
  const dau2 = Math.min(...(s4.segments as VideoSegment[]).filter((x) => x.sourceId === s4.sources[1]?.id).map((x) => x.timelineStart));
  check('recap thứ hai nối sau đuôi recap đầu (hai nhóm gộp, hai nguồn)', kq2.ok && s4.sources.length === 2 && Math.abs(dau2 - cuoi1) < 1e-9,
    `${dau2} vs ${cuoi1}`);
}

/* ═══════════════════════════════ F ═══════════════════════════════ */
console.log('\n─── F · file thật: master + xuất qua đường xuất nhóm gộp');
if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
  console.log('  ⊘ BỎ QUA — chưa có sidecar ffmpeg/ffprobe');
} else {
  const { buildExportPlan, toCutTasks } = await import('../../src/cut/services/mediaExportService');
  const { argvNoiNhom, duToanNhomGop } = await import('../../src/cut/engine/nhomGop');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const tam = mkdtempSync(join(tmpdir(), 'sky-recap-'));
  try {
    const W = 180;
    const H = 320;
    const N = 10;
    // Mười «ảnh» mỗi tấm một mức xám riêng (dò được cú đổi ảnh bằng độ sáng khung), khổ khác nhau.
    const png: string[] = [];
    for (let i = 0; i < N; i++) {
      const p = join(tam, `anh${i}.png`);
      const y = 20 + i * 22;
      // Ảnh 9:16 phủ kín khung (không viền đen kéo độ sáng trung bình về gần nhau); ảnh cuối ngang để
      // đường «contain» vẫn được chạm.
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
        `color=c=0x${y.toString(16).padStart(2, '0').repeat(3)}:s=${i === N - 1 ? '640x360' : '360x640'}`, '-frames:v', '1', p]);
      png.push(p);
    }
    const pt = baiRubato(26);
    const { luoi, b0 } = luoiRecap(pt);
    const ke = keHoachRecap(luoi, b0, N, 'tuDong', FPS)!;
    const { khe, du, tongKhung } = boCucMaster(ke);
    const san = join(tam, 'san');
    mkdirSync(san);
    const manh: string[] = [];
    let dungKhung = true;
    for (let i = 0; i < khe.length; i++) {
      const ra = join(san, `recap-${i}.mp4`);
      await run(FFMPEG, buildAnhClipArgs({ anhPath: png[i], outputPath: ra, width: W, height: H, fps: FPS, giay: giayKhe(khe[i].soKhung, FPS), nen: 'den' }));
      const { stdout } = await run(FFPROBE, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', ra]);
      if (Number(stdout.trim()) !== khe[i].soKhung) dungKhung = false;
      manh.push(ra);
    }
    check(`${khe.length} mảnh khe ra ĐÚNG số khung kế hoạch (-t đầu vào = soKhung/fps)`, dungKhung);
    const list = join(san, 'ds.txt');
    writeFileSync(list, manh.map((p) => `file '${p}'`).join('\n') + '\n');
    const master = join(tam, 'recap.mp4');
    const { buildConcatArgs } = await import('../../src/cut/engine/ffmpegArgs');
    await run(FFMPEG, buildConcatArgs(list, master));
    const { stdout: md } = await run(FFPROBE, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-show_entries', 'format=duration', '-of', 'json', master]);
    const mj = JSON.parse(md) as { streams: Array<{ nb_read_frames: string }>; format: { duration: string } };
    check(`master nối copy: ${mj.streams[0].nb_read_frames} khung = tổng khe ${tongKhung}, dài ${mj.format.duration} s`,
      Number(mj.streams[0].nb_read_frames) === tongKhung && Math.abs(Number(mj.format.duration) - tongKhung / FPS) < 0.5 / FPS);

    // Hạ xuống rồi xuất bằng ĐÚNG đường xuất nhóm gộp.
    const ha = haRecap({
      ke, khe, du, anh: png.map((p, i) => ({ duong: p, ten: `anh${i}` })), nguonId: 'M', t0: 0, nhomId: 'g', nhacId: 'm',
      chuyenDong: 'khong', bienDo: 'vua',
      nhac: { tieuDe: 'x', audioUrl: '', doDaiBai: 26, amLuong: 1, fadeVao: 0, fadeRa: 0, bpm: pt.bpm, luoi },
    });
    // Không bed (không có file nhạc) — lượt trộn nhạc là `-c:v copy`, không đổi một khung hình nào.
    const clips = haTheoPha(ke, ha.clips.map((c) => ({ ...c, musicIds: [] })));
    const probe = {
      durationSec: tongKhung / FPS, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 1, streams: [],
      video: { index: 0, codecType: 'video', codecName: 'h264', width: W, height: H, fps: FPS },
    } as never;
    const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: tam };
    const plan = buildExportPlan({
      segments: clips, settings, sourceName: 'recap.mp4', sourceDurationSec: tongKhung / FPS,
      addIns: { overlays: [], musicTracks: [] },
      sources: [{ id: 'M', ref: { path: master, name: 'recap.mp4', sizeBytes: 1 }, probe }],
    });
    const task = toCutTasks(plan).find((t) => t.pieces?.length);
    check('kế hoạch xuất: MỘT task gộp mang đủ mảnh', !!task && task.pieces!.length === khe.length, String(task?.pieces?.length));
    if (task) {
      const san2 = join(tam, 'san2');
      mkdirSync(san2);
      const reel = join(tam, 'reel.mp4');
      const kh = duToanNhomGop({ task, sourcePath: master, probe, settings, stageDir: san2, outputPath: reel });
      for (const m of kh.manh) await run(FFMPEG, m.args);
      const ds2 = join(san2, 'ds.txt');
      writeFileSync(ds2, kh.duongManh.map((p) => `file '${p}'`).join('\n') + '\n');
      await run(FFMPEG, argvNoiNhom(kh, ds2, reel));
      // Độ sáng từng khung (1×1 xám) ⇒ chỗ đổi ảnh.
      const raw = join(tam, 'y.raw');
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', reel, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', raw]);
      const y = readFileSync(raw);
      const doi: number[] = [];
      for (let k = 1; k < y.length; k++) if (Math.abs(y[k] - y[k - 1]) > 8) doi.push(k);
      const ky = ke.khung.slice(1, -1);
      const lech = ky.map((k, i) => Math.abs((doi[i] ?? -1e9) - k));
      const lechMax = Math.max(...lech);
      console.log(`      khung đổi ảnh trên file ra: ${doi.join(' ')}\n      khung kế hoạch (nhịp):      ${ky.join(' ')}`);
      check(`file ra ${y.length} khung = mốc cuối kế hoạch ${ke.khung.at(-1)}`, y.length === ke.khung.at(-1), String(y.length));
      check(`${ky.length} cú đổi ảnh trên file ra rơi đúng nhịp ≤ 1 khung (max ${lechMax})`, doi.length === ky.length && lechMax <= 1,
        `${doi.length}/${ky.length} · ${lech.join(',')}`);
    }
  } finally {
    rmSync(tam, { recursive: true, force: true });
  }
}

console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:cut:recap — ${soPhep - hong.length}/${soPhep} phép${PHA ? ' (RECAP_PHA=1)' : ''}`);
if (hong.length) {
  for (const h of hong) console.log(`   ✗ ${h}`);
  process.exit(1);
}
process.exit(0);
