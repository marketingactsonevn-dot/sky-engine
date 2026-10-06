/**
 * GATE CHẾ ĐỘ HOÀ TRỘN LỚP PHỦ — `npm run check:cut:hoatron` (HM-FC-11).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỜI HỨA ĐANG ĐƯỢC CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lớp ảnh/B-roll chọn Screen · Linear Dodge (Add) · Lighten · Multiply · Darken · Overlay · Soft Light
 * thì KHUNG XEM (CSS `mix-blend-mode` trên tầng canvas — `components/tangHoaTron.ts`) và FILE RA (`lut2`
 * + alpha của lớp — `engine/chuoiHoaTron.ts`) ra CÙNG một hình, theo công thức W3C Compositing. Normal
 * (vắng) không trả một byte argv nào.
 *
 * BẢY KHỐI:
 *   A · CÔNG THỨC (sidecar) — `lut2` với `bieuThucLut2` ≡ `tronKenh8` trên ĐỦ 65 536 cặp (nền, lớp), bảy
 *       chế độ. Đối chứng dương: `blend=all_mode=softlight` của `vf_blend` KHÁC soft light W3C (phép so
 *       nhìn thấy được chỗ lệch — và đó là lý do không dùng `blend`).
 *   B · IDENTITY — vắng / `'normal'` / tên lạ ⇒ add-in không mang `hoaTron`, argv trùng TỪNG BYTE; chữ và
 *       lớp hiệu chỉnh không bao giờ mang chế độ; có chế độ ⇒ `-i` y nguyên, chỉ `-filter_complex` đổi.
 *   C · CON DẤU — Normal/vắng ⇒ y nguyên; Screen ≠ vắng; Screen ≠ Multiply; chữ mang chế độ ⇒ y nguyên.
 *   D · RENDER THẬT — store → planBulkExport → toCutTasks → buildCutArgs (argv production) → sidecar, đọc
 *       khung RGB ngay sau filtergraph (chưa qua x264): mỗi chế độ khớp tham chiếu W3C tính từ khung nền
 *       không lớp; vùng αs = 0 trùng từng byte với khung không lớp; Multiply lớp trong suốt ⇒ cả khung trùng
 *       từng byte (đối chứng 2 của đặc tả); độ mờ 60 %; B-roll Screen; hiệu ứng có thật (khác Normal xa).
 *   E · KHUNG XEM (Chrome thật) — trang `chrome/do-hoa-tron.html`: nền = đúng byte RGB của khung không lớp,
 *       lớp vẽ bằng `TangHoaTron` THẬT theo trình tự vòng vẽ app; Chrome tự ghép `mix-blend-mode`; chụp
 *       `Page.captureScreenshot` và so với khung ffmpeg của khối D. Đối chứng dương: vẽ Normal mà so với
 *       file Screen ⇒ phải tụt dưới ngưỡng.
 *   F · DÂY DẪN — khung xem, đường xuất, con dấu, vế đọc dự án và inspector cùng hỏi `core/hoaTron.ts`.
 *   G · INSPECTOR + LƯU-MỞ — `OverlayInspector` THẬT (React trên jsdom): chọn Screen ghi store (một bước undo),
 *       về Normal thì trường VẮNG, ⌘Z trả lại; chữ và lớp hiệu chỉnh không có ô (nút chết); chế độ sống qua lưu-mở,
 *       rác trong file sửa tay bị bỏ lúc đọc.
 *
 * Khối A/D/E cần sidecar (⊘ khi thiếu); E cần Chrome (⊘ MỘT PHẦN khi thiếu).
 * Chạy: npm run check:cut:hoatron
 */

/* `__TAURI_INTERNALS__` phải có TRƯỚC khi nạp engine — `isDesktop` tính lúc import (khuôn verify-zorder). */
import { moMoiTruong } from './dom-that';
/* `Event`/`EventTarget` GỐC của node — jsdom thay hai global này, và WebSocket (undici) của khối E ném
   «must be an instance of Event» khi nhận sự kiện của jsdom. Giữ bản gốc để trả lại trong lúc nói CDP. */
const EVENT_NODE = { Event: globalThis.Event, EventTarget: globalThis.EventTarget };
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import type { ExportSourceEntry } from '../../src/cut/services/mediaExportService';
import type { CutTask } from '../../src/cut/engine';
import type { ProbeResult } from '../../src/cut/core/types';
import type { OverlayItem, VideoSegment } from '../../src/cut/types';
import { CAC_HOA_TRON, bieuThucLut2, tronKenh8, type HoaTron } from '../../src/cut/core/hoaTron';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const KHO = resolve(APP, '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const CHROME_THEO_HE: Record<string, string> = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? '';
const CHAN_DUNG = join(KHO, 'Asset Use For Testing', 'Test Image00001.png');

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
  else { failures.push(ten); console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const vn = (x: number, so = 2): string => (Number.isFinite(x) ? x.toFixed(so).replace('.', ',') : '∞');

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỠNG
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * dB tối thiểu (kênh TỆ NHẤT R/G/B) giữa khung ffmpeg và tham chiếu W3C / khung xem Chrome.
 *
 * Đặc tả kỳ vọng ≥ 40 dB (ước lượng). Trần vật lý: khung ra là yuv420p — mắt `overlay` cuối trộn αs ở YUV
 * và sắc độ bị lấy mẫu 2×2, trong khi tham chiếu và Chrome trộn TỪNG pixel RGB; chính lớp Normal (đường
 * cũ, không đụng) cũng chỉ đạt ~50 dB so với tham chiếu từng pixel. Đo 24/09 (nền chân dung thật, lớp light
 * leak nền đen, 7 chế độ + độ mờ 60 % + B-roll): kênh TỆ NHẤT 40,4–46,8 dB (kênh B của darken/lighten/
 * overlay — mép sắc độ của vệt màu bão hoà); kênh R/G 42–53 dB.
 * Ngưỡng 38 dB — dưới số tệ nhất ~2,4 dB (nhiễu làm tròn), trên mọi lỗi thô đã ĐO (24/09): mã cũ (lớp
 * luôn Normal) 5,7–24,9 dB · phá cố ý «bỏ `alphamerge`» (lớp trộn cả vùng trong suốt) 17,3–31,6 dB · phá cố
 * ý «tầng khung xem luôn `normal`» 6,6–24,9 dB · đối chứng dương khối E Normal↔Screen 8 dB, Screen↔Multiply 7 dB.
 */
const NGUONG_DB = 38;
/**
 * Khung xem Chrome so với tham chiếu W3C từng pixel (KHÔNG qua 4:2:0): phép trộn của bộ ghép phải là ĐÚNG công
 * thức `tronKenh8` — lệch còn lại chỉ là làm tròn 8-bit của canvas nhân sẵn alpha.
 */
const NGUONG_CONG_THUC_DB = 45;
/** Khung ra phải KHÁC khung Normal sâu hơn độ lệch tham chiếu ít nhất chừng này dB (hiệu ứng có thật). */
const HIEU_UNG_TOI_THIEU_DB = 6;

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỒ NGHỀ ẢNH
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

interface Psnr { r: number; g: number; b: number; min: number }
function psnrRgb(a: Uint8Array, b: Uint8Array, soPx: number, chiCot?: { tu: number; den: number; rong: number }): Psnr {
  const tong = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < soPx; i += 1) {
    if (chiCot) {
      const x = i % chiCot.rong;
      if (x < chiCot.tu || x >= chiCot.den) continue;
    }
    n += 1;
    for (let k = 0; k < 3; k += 1) {
      const d = a[i * 3 + k] - b[i * 3 + k];
      tong[k] += d * d;
    }
  }
  const db = tong.map((s) => (s === 0 ? Infinity : 10 * Math.log10((255 * 255) / (s / Math.max(1, n)))));
  return { r: db[0], g: db[1], b: db[2], min: Math.min(...db) };
}
const inPsnr = (p: Psnr): string => `R ${vn(p.r)} · G ${vn(p.g)} · B ${vn(p.b)} dB`;

async function ffBuf(args: string[]): Promise<Buffer> {
  const { stdout } = (await run(FFMPEG, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args],
    { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 } as never)) as unknown as { stdout: Buffer };
  return stdout;
}

/** Ghi RGBA thô thành PNG (khuôn `solidPng` của verify-zorder — gate không cần thư viện ảnh). */
async function rgbaThanhPng(duong: string, w: number, h: number, rgba: Uint8Array): Promise<void> {
  const raw = `${duong}.raw`;
  writeFileSync(raw, rgba);
  await ffBuf(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', raw, '-frames:v', '1', duong]);
  rmSync(raw);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · CÔNG THỨC — lut2 của sidecar ≡ tronKenh8, đủ 65 536 cặp
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiA(work: string): Promise<void> {
  console.log('─── A · Công thức: `lut2` (bieuThucLut2) ≡ `tronKenh8` trên đủ 256×256 cặp (nền x, lớp y)');
  const N = 256;
  const nen = new Uint8Array(N * N * 3);
  const lop = new Uint8Array(N * N * 3);
  // gbrp thô: ba mặt phẳng liền nhau, mặt nào cũng mang cùng giá trị ⇒ so được cả ba kênh.
  for (let p = 0; p < 3; p += 1) {
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        nen[p * N * N + y * N + x] = x;
        lop[p * N * N + y * N + x] = y;
      }
    }
  }
  const fNen = join(work, 'a-nen.gbrp');
  const fLop = join(work, 'a-lop.gbrp');
  writeFileSync(fNen, nen);
  writeFileSync(fLop, lop);
  const vao = ['-f', 'rawvideo', '-pix_fmt', 'gbrp', '-s', `${N}x${N}`, '-i', fNen, '-f', 'rawvideo', '-pix_fmt', 'gbrp', '-s', `${N}x${N}`, '-i', fLop];
  const soLech = (ra: Buffer, m: HoaTron): { lech: number; vd: string } => {
    let lech = 0;
    let vd = '';
    for (let p = 0; p < 3; p += 1) {
      for (let y = 0; y < N; y += 1) {
        for (let x = 0; x < N; x += 1) {
          const mong = tronKenh8(m, x, y);
          const co = ra[p * N * N + y * N + x];
          if (co !== mong) {
            lech += 1;
            if (!vd) vd = `(nền ${x}, lớp ${y}) ffmpeg ${co} ≠ JS ${mong}`;
          }
        }
      }
    }
    return { lech, vd };
  };
  for (const m of CAC_HOA_TRON) {
    const bt = bieuThucLut2(m);
    const ra = await ffBuf([...vao, '-filter_complex', `[0:v][1:v]lut2=c0='${bt}':c1='${bt}':c2='${bt}'[o]`, '-map', '[o]', '-f', 'rawvideo', '-pix_fmt', 'gbrp', '-']);
    const { lech, vd } = soLech(ra, m);
    check(`${m}: 3 × 65 536 ô, lệch ${lech}`, ra.length === 3 * N * N && lech === 0, vd || `ra ${ra.length} byte`);
  }
  // Đối chứng dương: `vf_blend` softlight — nền là đầu vào thứ nhất (A), lớp thứ hai (B).
  const blendSoft = await ffBuf([...vao, '-filter_complex', '[0:v][1:v]blend=all_mode=softlight[o]', '-map', '[o]', '-f', 'rawvideo', '-pix_fmt', 'gbrp', '-']);
  const dcSoft = soLech(blendSoft, 'soft-light');
  check(`đối chứng dương: \`blend=all_mode=softlight\` KHÁC soft light W3C (${dcSoft.lech} ô lệch) — phép so nhìn thấy chỗ sai`,
    dcSoft.lech > 1000, dcSoft.vd);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · IDENTITY
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiB(): Promise<void> {
  console.log('─── B · Identity: Normal không trả một byte argv nào; chế độ chỉ đổi filtergraph');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp', container: 'mp4' as const, encoder: 'h264' as const };

  const seg = { id: 'c1', tag: 'c1', startTime: 0, endTime: 4, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [] } as unknown as VideoSegment;
  const ov = (id: string, type: OverlayItem['type'], them: Record<string, unknown> = {}): OverlayItem => ({
    id, type, startTime: 0.5, duration: 2, positionX: 40, positionY: 60, opacity: 0.8,
    ...(type === 'text' ? { text: id, fontSize: 40 } : type === 'adjust' ? { mau: { phoiSang: 20 } } : { sourcePath: `/tmp/${id}.${type === 'image' ? 'png' : 'mp4'}` }),
    ...them,
  } as unknown as OverlayItem);
  const addIns = (mang: OverlayItem[]) => resolveClipAddIns(seg, {
    overlays: mang, musicTracks: [], attachedOverlayIds: new Set(mang.map((o) => o.id)), attachedMusicIds: new Set(),
  }).addIns!;
  const argv = (a: object) => buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: null, addIns: a as never });
  const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1] ?? '';
  const dsI = (a: string[]) => a.filter((_x, i) => a[i - 1] === '-i');

  for (const type of ['image', 'video'] as const) {
    const ten = type === 'image' ? 'ảnh' : 'B-roll';
    const goc = addIns([ov('L', type)]);
    const mangGoc = type === 'image' ? goc.images : goc.videos;
    check(`${ten} chưa đụng: add-in KHÔNG có khoá \`hoaTron\``, !!mangGoc?.[0] && !('hoaTron' in mangGoc[0]));
    const aGoc = argv(goc);
    for (const [nhan, gt] of [['undefined', undefined], ["'normal' (file sửa tay)", 'normal'], ["tên lạ 'difference'", 'difference']] as const) {
      const a = addIns([ov('L', type, { hoaTron: gt })]);
      check(`${ten} hoaTron=${nhan} ⇒ argv trùng TỪNG BYTE với lớp chưa đụng`, JSON.stringify(argv(a)) === JSON.stringify(aGoc));
    }
    const sc = addIns([ov('L', type, { hoaTron: 'screen' })]);
    const aSc = argv(sc);
    const mangSc = type === 'image' ? sc.images : sc.videos;
    check(`${ten} Screen ⇒ add-in mang \`hoaTron: 'screen'\``, mangSc?.[0]?.hoaTron === 'screen');
    check(`${ten} Screen ⇒ danh sách \`-i\` Y NGUYÊN, chỉ \`-filter_complex\` đổi`,
      JSON.stringify(dsI(aSc)) === JSON.stringify(dsI(aGoc)) &&
        JSON.stringify(aSc.filter((_x, i) => aSc[i - 1] !== '-filter_complex')) === JSON.stringify(aGoc.filter((_x, i) => aGoc[i - 1] !== '-filter_complex')));
    const nhanLop = type === 'image' ? 'oimg0' : 'obr0';
    const tien = type === 'image' ? 'hti0' : 'htb0';
    check(`${ten} Screen ⇒ filtergraph có \`lut2\` của screen + \`alphamerge\`; lớp chỉ được đặt lên TẤM trong suốt (không còn overlay trực tiếp lên nền)`,
      fc(aSc).includes(`lut2=c0='${bieuThucLut2('screen')}'`) && fc(aSc).includes('alphamerge') &&
        fc(aSc).split(`[${nhanLop}]overlay`).length === 2 && fc(aSc).includes(`[${tien}_k][${nhanLop}]overlay=`), fc(aSc).slice(0, 600));
    /* Add-in dựng TAY mang tên lạ (request ngoài app) ⇒ exporter coi như Normal, không ném. */
    const tay = type === 'image'
      ? { images: [{ path: '/tmp/L.png', startSec: 0.5, endSec: 2.5, positionX: 40, positionY: 60, opacity: 0.8, hoaTron: 'difference' }] }
      : { videos: [{ path: '/tmp/L.mp4', startSec: 0.5, endSec: 2.5, positionX: 40, positionY: 60, opacity: 0.8, hoaTron: 'difference' }] };
    const tayGoc = type === 'image'
      ? { images: [{ path: '/tmp/L.png', startSec: 0.5, endSec: 2.5, positionX: 40, positionY: 60, opacity: 0.8 }] }
      : { videos: [{ path: '/tmp/L.mp4', startSec: 0.5, endSec: 2.5, positionX: 40, positionY: 60, opacity: 0.8 }] };
    check(`${ten} add-in dựng tay mang tên lạ ⇒ exporter coi như Normal (argv trùng)`, JSON.stringify(argv(tay)) === JSON.stringify(argv(tayGoc)));
  }
  // Chữ và lớp hiệu chỉnh KHÔNG có chế độ hoà trộn — kể cả khi file dự án ghi bậy.
  const chu = addIns([ov('T', 'text', { hoaTron: 'screen' })]);
  check('chữ mang hoaTron ⇒ add-in chữ không có khoá, argv trùng với chữ thường',
    !('hoaTron' in (chu.text?.[0] ?? {})) && JSON.stringify(argv(chu)) === JSON.stringify(argv(addIns([ov('T', 'text')]))));
  const dc = addIns([ov('D', 'adjust', { hoaTron: 'multiply' })]);
  check('lớp hiệu chỉnh mang hoaTron ⇒ argv trùng với lớp hiệu chỉnh thường', JSON.stringify(argv(dc)) === JSON.stringify(argv(addIns([ov('D', 'adjust')]))));
  // Thứ tự chồng vẫn là thứ tự mảng: [ảnh Screen, chữ] ⇒ chuỗi hoà trộn của ảnh đứng TRƯỚC mắt overlay của chữ.
  const T = { text: 'x', pngPath: '/tmp/t.png', startSec: 0, endSec: 2, positionX: 50, positionY: 30, fontSize: 24, color: '#fff', opacity: 1 };
  const I = { path: '/tmp/i.png', startSec: 0, endSec: 2, positionX: 20, positionY: 20, opacity: 1, hoaTron: 'screen' };
  const f1 = fc(argv({ text: [{ ...T, thuTu: 1 }], images: [{ ...I, thuTu: 0 }] }));
  const f2 = fc(argv({ text: [{ ...T, thuTu: 0 }], images: [{ ...I, thuTu: 1 }] }));
  check('[ảnh Screen, chữ] ⇒ ảnh trộn trước, chữ ghép SAU (nằm trên)', f1.indexOf('lut2=') < f1.indexOf('[otxt0]overlay'), f1);
  check('[chữ, ảnh Screen] ⇒ chữ ghép trước, ảnh trộn SAU (trộn cả lên chữ)', f2.indexOf('[otxt0]overlay') < f2.indexOf('lut2='), f2);
  // Linear Dodge (Add): nhân alpha trước khi cộng + mặt nạ phủ nhị phân.
  const fAdd = fc(argv({ images: [{ ...I, hoaTron: 'plus-lighter' }] }));
  check('Linear Dodge (Add) ⇒ `premultiply=inplace=1` + mặt nạ phủ `255*gt(val,0)` + lut2 `min(x+y,255)`',
    fAdd.includes('premultiply=inplace=1') && fAdd.includes("lut=c0='255*gt(val,0)'") && fAdd.includes("lut2=c0='min(x+y,255)'"), fAdd);
  const fSc = fc(argv({ images: [I] }));
  check('chế độ tách kênh (Screen) ⇒ KHÔNG premultiply, KHÔNG mặt nạ nhị phân', !fSc.includes('premultiply') && !fSc.includes('gt(val'), fSc);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · CON DẤU
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiC(): Promise<void> {
  console.log('─── C · Con dấu add-in');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const seg = { id: 'c1', tag: 'c1', startTime: 0, endTime: 10, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [] } as unknown as VideoSegment;
  const lop = (type: OverlayItem['type'], hoaTron?: unknown): OverlayItem => ({
    id: 'L', type, startTime: 1, duration: 4, positionX: 50, positionY: 50, opacity: 1,
    ...(type === 'text' ? { text: 'x' } : { sourcePath: '/tmp/L' }),
    ...(hoaTron !== undefined ? { hoaTron } : {}),
  } as unknown as OverlayItem);
  const dau = (o: OverlayItem) => addInsDigestOf(seg, { overlays: new Set(['L']), music: new Set() }, [o], []).overlays;
  for (const type of ['image', 'video'] as const) {
    check(`${type}: vắng ≡ 'normal' ≡ tên lạ ⇒ con dấu Y NGUYÊN (không clip nào stale oan)`,
      dau(lop(type)) === dau(lop(type, 'normal')) && dau(lop(type)) === dau(lop(type, 'difference')));
    check(`${type}: Screen ⇒ con dấu KHÁC vắng (ô \`hoaTron=screen\`)`, dau(lop(type, 'screen')) !== dau(lop(type)) && dau(lop(type, 'screen')).includes('hoaTron=screen'));
    check(`${type}: Screen ≠ Multiply`, dau(lop(type, 'screen')) !== dau(lop(type, 'multiply')));
  }
  check('chữ mang hoaTron ⇒ con dấu y nguyên (chữ không có chế độ)', dau(lop('text', 'screen')) === dau(lop('text')));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * F · DÂY DẪN
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
function khoiF(): void {
  console.log('─── F · Dây dẫn: năm người đọc cùng hỏi core/hoaTron.ts');
  const doc = (rel: string) => readFileSync(join(APP, 'src', 'cut', rel), 'utf8');
  check('khung xem: ngòi của mỗi lớp là `tang.choLop(hoaTronCua(ov))`, phần đuôi là `tang.choDuoi()`',
    doc('components/VideoPlayer.tsx').includes('tang.choLop(hoaTronCua(ov))') && doc('components/VideoPlayer.tsx').includes('tang.choDuoi()'));
  check('file ra: `ghepAnh` + `ghepBroll` gọi `chuoiGhepHoaTron` (2 chỗ)', (doc('engine/ffmpegArgs.ts').match(/chuoiGhepHoaTron\(\{/g) ?? []).length === 2);
  check('file ra: `resolveClipAddIns` ghi qua `hoaTronCua` (ảnh + B-roll)', (doc('services/mediaExportService.ts').match(/hoaTronCua\(overlay\) \? \{ hoaTron/g) ?? []).length === 2);
  check('con dấu: `addInsDigestOf` hỏi `hoaTronCua`', doc('core/addInCoverage.ts').includes('hoaTronCua(ov)'));
  check('mở dự án: vế đọc `docHoaTron`', doc('services/projectSchema.ts').includes('docHoaTron(raw.hoaTron)'));
  check('inspector: ô `data-overlay-hoa-tron` ghi qua `docHoaTron`', doc('components/OverlayInspector.tsx').includes('data-overlay-hoa-tron') && doc('components/OverlayInspector.tsx').includes('docHoaTron(e.target.value)'));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * G · INSPECTOR (React thật trên jsdom) + LƯU-MỞ — phép thử HÀNH VI, không soi chuỗi
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiG(): Promise<void> {
  console.log('─── G · Inspector (React thật, jsdom) + lưu-mở dự án');
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const nhip = async () => { await tick(); await tick(); await tick(); };
  const lop = (id: string, type: OverlayItem['type'], them: Record<string, unknown> = {}): OverlayItem => ({
    id, type, startTime: 0, duration: 4, positionX: 50, positionY: 50, opacity: 1,
    ...(type === 'text' ? { text: id, fontSize: 40 } : type === 'adjust' ? { mau: { phoiSang: 20 } } : { sourcePath: `/tmp/${id}.${type === 'image' ? 'png' : 'mp4'}` }),
    ...them,
  } as unknown as OverlayItem);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const moBang = async (ov: OverlayItem) => {
    useStore.getState().clearAll();
    useStore.setState({ overlays: [ov], selectedOverlayId: ov.id, undoStack: [], redoStack: [] } as never);
    await nhip();
  };
  const o = () => host.querySelector('[data-overlay-hoa-tron]') as HTMLSelectElement | null;
  const chon = async (v: string) => {
    const s = o();
    if (!s) return;
    s.value = v;
    s.dispatchEvent(new win.Event('change', { bubbles: true }));
    await nhip();
  };
  root.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector)));
  await moBang(lop('A', 'image'));
  const nhom = o() ? [...o()!.querySelectorAll('optgroup')].map((g) => `${g.label}:${g.querySelectorAll('option').length}`) : [];
  check('G1 · ảnh ⇒ ô Hoà trộn hiện, đang Normal, 8 lựa chọn (Normal + 7 trong 3 nhóm)',
    o()?.value === 'normal' && o()!.options.length === 8 && nhom.length === 3, `${o()?.options.length ?? 'vắng'} lựa chọn · nhóm ${nhom.join(' · ')}`);
  await chon('screen');
  const a2 = useStore.getState().overlays[0];
  check('G2 · chọn Screen ⇒ store ghi `hoaTron: \'screen\'`, MỘT bước undo, ô hiện Screen',
    a2?.hoaTron === 'screen' && useStore.getState().undoStack.length === 1 && o()?.value === 'screen',
    `${String(a2?.hoaTron)} · undo ${useStore.getState().undoStack.length} · ô ${o()?.value}`);
  /* ⌘Z / ⌘⇧Z trước khi chọn lại Normal: hai lời ghi cùng lớp trong 900 ms GỘP một bước (`recordHistory`,
     tag `overlay:<id>`) — luật chung của mọi ô inspector, không phải của ô này. */
  useStore.getState().undo();
  await nhip();
  check('G3 · ⌘Z ⇒ về Normal, ô đi theo', useStore.getState().overlays[0]?.hoaTron === undefined && o()?.value === 'normal',
    `${String(useStore.getState().overlays[0]?.hoaTron)} · ô ${o()?.value}`);
  useStore.getState().redo();
  await nhip();
  check('G4 · ⌘⇧Z ⇒ Screen trở lại, ô đi theo', useStore.getState().overlays[0]?.hoaTron === 'screen' && o()?.value === 'screen',
    `${String(useStore.getState().overlays[0]?.hoaTron)} · ô ${o()?.value}`);
  await chon('normal');
  const a3 = useStore.getState().overlays[0];
  check('G5 · chọn Normal ⇒ trường VẮNG (JSON lớp không còn khoá) — lớp trở về đúng hình dạng cũ, argv cũ',
    a3?.hoaTron === undefined && !JSON.stringify(a3).includes('hoaTron'), JSON.stringify(a3));
  await moBang(lop('B', 'video', { hoaTron: 'multiply' }));
  check('G6 · B-roll mang Multiply ⇒ ô hiện đúng Multiply', o()?.value === 'multiply', o()?.value ?? 'vắng');
  await moBang(lop('T', 'text'));
  check('G7 · chữ ⇒ KHÔNG có ô Hoà trộn', !o());
  await moBang(lop('D', 'adjust'));
  check('G8 · lớp hiệu chỉnh (cũng đi qua bảng này) ⇒ KHÔNG có ô — ô chọn không tới được file ra là nút chết', !o());
  root.unmount();
  host.remove();

  useStore.getState().clearAll();
  useStore.setState({ overlays: [lop('A', 'image', { hoaTron: 'screen' }), lop('B', 'video', { hoaTron: 'plus-lighter' }), lop('C', 'image')] } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  check('G9 · Screen / Linear Dodge (Add) sống qua một vòng lưu-mở; lớp Normal mở ra KHÔNG mang khoá',
    doc.overlays[0]?.hoaTron === 'screen' && doc.overlays[1]?.hoaTron === 'plus-lighter' && !('hoaTron' in (doc.overlays[2] ?? {})),
    JSON.stringify(doc.overlays.map((x) => x.hoaTron ?? null)));
  const tho = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
  tho.overlays = [
    { ...lop('x1', 'image'), hoaTron: 'normal' },
    { ...lop('x2', 'image'), hoaTron: 'difference' },
    { ...lop('x3', 'video'), hoaTron: 7 },
    { ...lop('x4', 'text'), hoaTron: 'screen' },
    { ...lop('x5', 'adjust'), hoaTron: 'multiply' },
  ];
  const rac = parseProjectDocument(JSON.stringify(tho));
  check('G10 · file sửa tay: `normal` / tên lạ / số / chữ + lớp hiệu chỉnh mang chế độ ⇒ bỏ lúc ĐỌC',
    rac.overlays.length === 5 && rac.overlays.every((x) => !('hoaTron' in x)), JSON.stringify(rac.overlays.map((x) => x.hoaTron ?? null)));
  useStore.getState().clearAll();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · RENDER THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
const W = 640;
const H = 360;
const SO_PX = W * H;
/** Cột dưới mốc này là vùng αs = 0 của lớp (trừ lề 8 px cho phép nội suy sắc độ của bộ đổi RGB). */
const COT_TRONG = 128;

interface KhungDo {
  nen: Uint8Array;
  lopRgba: Uint8Array;
  brollRgb: Uint8Array;
  ra: Map<string, { rgb: Uint8Array; fc: string }>;
  lopPng: string;
}

/** Light leak NỀN ĐEN — ca của Boss: vệt nắng ấm, phần còn lại đen ĐẶC; 128 cột trái trong suốt, 128 cột kế dốc alpha. */
function veLightLeak(): Uint8Array {
  const px = new Uint8Array(SO_PX * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const d2 = (x - 460) ** 2 + (y - 120) ** 2;
      const g = Math.exp(-d2 / (2 * 150 * 150));
      const g2 = Math.exp(-((x - 200) ** 2 + (y - 300) ** 2) / (2 * 70 * 70));
      const i = (y * W + x) * 4;
      px[i] = Math.round(255 * Math.min(1, g * 1.1 + g2 * 0.4));
      px[i + 1] = Math.round(165 * g + 90 * g2);
      px[i + 2] = Math.round(55 * g + 200 * g2);
      px[i + 3] = x < COT_TRONG ? 0 : x < 2 * COT_TRONG ? Math.round(((x - COT_TRONG) / COT_TRONG) * 255) : 255;
    }
  }
  return px;
}

/** Tham chiếu W3C từ khung nền (RGB) + lớp (RGBA thẳng) × độ mờ. */
function thamChieu(nen: Uint8Array, lop: Uint8Array, m: HoaTron | 'normal', doMo: number, lopCoAlpha = true): Uint8Array {
  const ra = new Uint8Array(SO_PX * 3);
  for (let i = 0; i < SO_PX; i += 1) {
    const aGoc = lopCoAlpha ? lop[i * 4 + 3] : 255;
    const a = (aGoc / 255) * doMo;
    for (let k = 0; k < 3; k += 1) {
      const cb = nen[i * 3 + k];
      const cs = lopCoAlpha ? lop[i * 4 + k] : lop[i * 3 + k];
      let v: number;
      if (m === 'normal') v = (1 - a) * cb + a * cs;
      else if (m === 'plus-lighter') v = a > 0 ? Math.min(255, cb + Math.round(cs * a)) : cb;
      else v = (1 - a) * cb + a * tronKenh8(m, cb, cs);
      ra[i * 3 + k] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  return ra;
}

async function khoiD(work: string): Promise<KhungDo | null> {
  console.log('─── D · Render thật: store → planBulkExport → toCutTasks → buildCutArgs → sidecar → khung RGB sau filtergraph');
  const coChanDung = existsSync(CHAN_DUNG);
  const nen = join(work, 'nen.mp4');
  const vaoNen = coChanDung
    ? ['-loop', '1', '-framerate', '30', '-i', CHAN_DUNG]
    : ['-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=30`];
  await ffBuf(['-y', ...vaoNen, '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},format=yuv420p`, '-t', '4',
    '-c:v', 'libx264', '-qp', '0', '-preset', 'ultrafast', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-shortest', nen]);
  console.log(`  (nền: ${coChanDung ? 'chân dung thật «Test Image00001.png»' : 'testsrc2 — thiếu ảnh chân dung'})`);

  const lopRgba = veLightLeak();
  const lopPng = join(work, 'light-leak.png');
  await rgbaThanhPng(lopPng, W, H, lopRgba);
  const trongSuot = join(work, 'trong-suot.png');
  await rgbaThanhPng(trongSuot, W, H, new Uint8Array(SO_PX * 4));
  // B-roll light leak: cùng hình, ĐẶC (video không có alpha) — nền đen thật của file stock.
  const broll = join(work, 'light-leak.mp4');
  await ffBuf(['-y', '-loop', '1', '-framerate', '30', '-i', lopPng, '-t', '4', '-vf', 'format=yuv420p',
    '-c:v', 'libx264', '-qp', '0', '-preset', 'ultrafast', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', broll]);
  const brollRgb = new Uint8Array(await ffBuf(['-i', broll, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']));

  const { parseProbeOutput, buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { buildProbeArgs } = await import('./ffprobe-gate');
  const { stdout: probeText } = await run(FFPROBE, buildProbeArgs(nen), { maxBuffer: 16 * 1024 * 1024 });
  const probe = parseProbeOutput(probeText) as ProbeResult;
  const { useStore } = await import('../../src/cut/store/useStore');
  const { planBulkExport, toCutTasks } = await import('../../src/cut/services/mediaExportService');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const outDir = join(work, 'clips');
  mkdirSync(outDir, { recursive: true });
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: outDir, container: 'mp4' as const, encoder: 'h264' as const, overwrite: true };

  /** Dự án một clip [0,2) mang đúng `mang` lớp — trả khung RGB số 30 (giây 1,0) ngay SAU filtergraph thật. */
  const khung = async (mang: OverlayItem[]): Promise<{ rgb: Uint8Array; fc: string }> => {
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef({ path: nen, name: 'nen.mp4', sizeBytes: 1 });
    st.setProbe(probe);
    st.loadSourceClip('nen.mp4', 4);
    const bar = useStore.getState().segments.find((x) => x.isSource)!;
    useStore.getState().splitSegmentAt(bar.id, 2);
    const clip1 = useStore.getState().segments.find((x) => !x.isSource && x.timelineStart === 0)!;
    for (const ov of mang) {
      useStore.getState().addOverlay(ov);
      useStore.getState().attachOverlayToSegment(clip1.id, ov.id);
    }
    const s = useStore.getState();
    const sources: ExportSourceEntry[] = s.sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe }));
    const plan = planBulkExport({ source: s.sourceRef ?? sources[0]?.ref, segments: s.segments, settings, probe, sources,
      addIns: { overlays: s.overlays, musicTracks: s.musicTracks } } as never);
    const task = toCutTasks(plan).find((t: CutTask) => t.id === clip1.id)!;
    const argv = buildCutArgs({ inputPath: task.inputPath ?? nen, outputPath: join(outDir, task.outputName), start: task.start, end: task.end,
      mode: task.mode, settings, probe: task.probe !== undefined ? task.probe : probe, addIns: task.addIns, hwEncoder: null });
    // Bóc phần VÀO của argv production (mọi thứ trước -filter_complex / -map), nối filtergraph thật + chọn khung 30.
    const cuoiVao = argv.findIndex((a) => a === '-filter_complex' || a === '-map');
    const vao = argv.slice(0, cuoiVao).filter((a) => a !== '-stats');
    const fcGoc = argv[argv.indexOf('-filter_complex') + 1];
    const nhanV = argv.find((a, i) => argv[i - 1] === '-map' && a.startsWith('['));
    const fc = fcGoc && nhanV ? `${fcGoc};${nhanV}select='eq(n,30)'[htdo]` : `[0:v]select='eq(n,30)'[htdo]`;
    const { stdout } = (await run(FFMPEG, [...vao.filter((a) => a !== '-hide_banner'), '-hide_banner', '-nostdin', '-filter_complex', fc, '-map', '[htdo]',
      '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 } as never)) as unknown as { stdout: Buffer };
    return { rgb: new Uint8Array(stdout), fc: fcGoc ?? '' };
  };
  const lopAnh = (hoaTron: HoaTron | undefined, doMo = 1, duong = lopPng): OverlayItem => ({
    id: 'leak', type: 'image', sourcePath: duong, startTime: 0.2, duration: 1.6, positionX: 50, positionY: 50,
    opacity: doMo, heightPercent: 100, luatCo: 2, ...(hoaTron ? { hoaTron } : {}),
  } as unknown as OverlayItem);

  const ra = new Map<string, { rgb: Uint8Array; fc: string }>();
  const f0 = await khung([]);
  check(`khung nền không lớp đọc được (${W}×${H} RGB)`, f0.rgb.length === SO_PX * 3, `${f0.rgb.length} byte`);
  if (f0.rgb.length !== SO_PX * 3) return null;
  const fNormal = await khung([lopAnh(undefined)]);
  ra.set('normal', fNormal);
  const pN = psnrRgb(fNormal.rgb, thamChieu(f0.rgb, lopRgba, 'normal', 1), SO_PX);
  console.log(`  (sàn: Normal — lớp phủ thường — so tham chiếu từng pixel: ${inPsnr(pN)})`);
  check('Normal: filtergraph KHÔNG có `lut2` (đường thường y nguyên)', !fNormal.fc.includes('lut2'));

  for (const m of CAC_HOA_TRON) {
    const f = await khung([lopAnh(m)]);
    ra.set(m, f);
    const p = psnrRgb(f.rgb, thamChieu(f0.rgb, lopRgba, m, 1), SO_PX);
    const pVsNormal = psnrRgb(f.rgb, fNormal.rgb, SO_PX);
    const trong = psnrRgb(f.rgb, f0.rgb, SO_PX, { tu: 0, den: COT_TRONG - 8, rong: W });
    check(`${m}: file ra ≡ tham chiếu W3C ≥ ${NGUONG_DB} dB (${inPsnr(p)})`, f.fc.includes('lut2=') && p.min >= NGUONG_DB);
    check(`${m}: hiệu ứng có thật — khác Normal (${vn(pVsNormal.min)} dB) sâu hơn độ lệch ≥ ${HIEU_UNG_TOI_THIEU_DB} dB`, pVsNormal.min <= p.min - HIEU_UNG_TOI_THIEU_DB);
    check(`${m}: vùng αs = 0 TRÙNG TỪNG BYTE với khung không lớp`, trong.min === Infinity, inPsnr(trong));
  }
  const f06 = await khung([lopAnh('screen', 0.6)]);
  ra.set('screen@0.6', f06);
  const p06 = psnrRgb(f06.rgb, thamChieu(f0.rgb, lopRgba, 'screen', 0.6), SO_PX);
  check(`Screen độ mờ 60 % ≡ tham chiếu (αs·0,6) ≥ ${NGUONG_DB} dB (${inPsnr(p06)})`, p06.min >= NGUONG_DB);
  const fAdd06 = await khung([lopAnh('plus-lighter', 0.6)]);
  ra.set('plus-lighter@0.6', fAdd06);
  const pAdd06 = psnrRgb(fAdd06.rgb, thamChieu(f0.rgb, lopRgba, 'plus-lighter', 0.6), SO_PX);
  check(`Linear Dodge (Add) độ mờ 60 % ≡ min(1, Cb + αs·Cs) ≥ ${NGUONG_DB} dB (${inPsnr(pAdd06)})`, pAdd06.min >= NGUONG_DB);

  // Đối chứng 2 của đặc tả: Multiply với lớp trong suốt hoàn toàn ⇒ khung KHÔNG đổi một byte.
  const fTs = await khung([lopAnh('multiply', 1, trongSuot)]);
  check('đối chứng: Multiply lớp TRONG SUỐT hoàn toàn ⇒ cả khung trùng TỪNG BYTE với khung không lớp',
    fTs.fc.includes('lut2=') && Buffer.compare(Buffer.from(fTs.rgb), Buffer.from(f0.rgb)) === 0, inPsnr(psnrRgb(fTs.rgb, f0.rgb, SO_PX)));

  // B-roll light leak (file stock NỀN ĐEN ĐẶC) Screen — ca dùng thật của Boss.
  const lopBroll = (hoaTron?: HoaTron): OverlayItem => ({
    id: 'leakv', type: 'video', sourcePath: broll, startTime: 0.2, duration: 1.6, positionX: 50, positionY: 50,
    opacity: 1, heightPercent: 100, luatCo: 2, ...(hoaTron ? { hoaTron } : {}),
  } as unknown as OverlayItem);
  const fBr = await khung([lopBroll('screen')]);
  ra.set('broll-screen', fBr);
  const pBr = psnrRgb(fBr.rgb, thamChieu(f0.rgb, brollRgb, 'screen', 1, false), SO_PX);
  const fBrN = await khung([lopBroll()]);
  const pBrN = psnrRgb(fBr.rgb, fBrN.rgb, SO_PX);
  check(`B-roll light leak nền đen, Screen ≡ tham chiếu ≥ ${NGUONG_DB} dB (${inPsnr(pBr)})`, fBr.fc.includes('lut2=') && pBr.min >= NGUONG_DB);
  check(`B-roll Screen: nền đen BIẾN MẤT — khác B-roll Normal (che đen) ${vn(pBrN.min)} dB`, pBrN.min <= pBr.min - HIEU_UNG_TOI_THIEU_DB);
  useStore.getState().clearAll();
  return { nen: f0.rgb, lopRgba, brollRgb, ra, lopPng };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · KHUNG XEM — Chrome thật, `TangHoaTron` thật, `mix-blend-mode` thật
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
async function khoiE(work: string, d: KhungDo): Promise<void> {
  console.log('─── E · Khung xem (Chrome thật): TangHoaTron + mix-blend-mode ≡ file ra');
  if (!CHROME || !existsSync(CHROME)) {
    console.log('⊘ BỎ QUA MỘT PHẦN — không tìm thấy Chrome (đặt `CHROME_BIN`): khối E không chạy');
    return;
  }
  const { moViteBanDo } = await import('../vite-ban-do.mjs');
  const { chonCongMangRoi } = await import('../cong-mang.mjs');
  const donDep: Array<() => unknown> = [];
  const eventJsdom = { Event: globalThis.Event, EventTarget: globalThis.EventTarget };
  Object.assign(globalThis, EVENT_NODE);
  donDep.push(() => Object.assign(globalThis, eventJsdom));
  const nghi = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const cho = async (hoi: () => Promise<boolean>, hanMs: number, ten: string): Promise<void> => {
    const het = Date.now() + hanMs;
    while (Date.now() < het) {
      try { if (await hoi()) return; } catch { /* chưa lên */ }
      await nghi(200);
    }
    throw new Error(`Chờ quá ${hanMs} ms: ${ten}`);
  };
  try {
    const TRANG = 'scripts/cut/chrome/do-hoa-tron.html';
    const { cong, dong } = await moViteBanDo({ goc: APP, congUaThich: Number(process.env.PORT ?? 5401) });
    donDep.push(dong);
    await cho(async () => (await fetch(`http://localhost:${cong}/${TRANG}`)).ok, 120_000, 'vite dev lên');
    /* HÂM NÓNG: xin trước module trang + hai file app nó nạp — lượt đầu vite còn dịch/gom, trang Chrome mở đúng
       lúc ấy từng không bao giờ chạy module (BHT vắng suốt 60 s). Xin trước thì lượt Chrome chỉ đọc bộ nhớ đệm. */
    for (const u of ['scripts/cut/chrome/ban-hoa-tron.ts', 'src/cut/components/tangHoaTron.ts', 'src/cut/core/hoaTron.ts', '@vite/client']) {
      await (await fetch(`http://localhost:${cong}/${u}`)).text();
    }
    const hoSo = mkdtempSync(join(tmpdir(), 'do-hoa-tron-profile-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const cdpPort = await chonCongMangRoi(Number(process.env.CDP_PORT ?? 9401));
    const co = [
      `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${hoSo}`, '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
      '--force-device-scale-factor=1', '--force-color-profile=srgb', '--hide-scrollbars', '--window-size=1280,800', '--headless=new',
    ];
    const chrome = spawn(CHROME, [...co, `http://localhost:${cong}/${TRANG}`], { stdio: ['ignore', 'ignore', 'ignore'], detached: true });
    donDep.push(() => { try { process.kill(-chrome.pid!, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } });

    let wsUrl = '';
    await cho(async () => {
      const ds = (await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json()) as Array<{ type: string; url: string; webSocketDebuggerUrl?: string }>;
      const muc = ds.find((x) => x.type === 'page' && x.url.includes('do-hoa-tron.html'));
      wsUrl = muc?.webSocketDebuggerUrl ?? '';
      return Boolean(wsUrl);
    }, 30_000, 'Chrome mở trang đo');
    const ws = new WebSocket(wsUrl);
    donDep.push(() => ws.close());
    await new Promise<void>((ok, thoi) => {
      ws.addEventListener('open', () => ok(), { once: true });
      ws.addEventListener('error', () => thoi(new Error('WebSocket CDP không mở được')), { once: true });
    });
    let idLenh = 0;
    const dangCho = new Map<number, (m: { error?: unknown; result?: any }) => void>();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && dangCho.has(m.id)) { dangCho.get(m.id)!(m); dangCho.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') console.error('  [ném] ' + String(m.params.exceptionDetails.exception?.description ?? '').slice(0, 600));
    });
    const goi = (method: string, params: object = {}) => new Promise<any>((ok, thoi) => {
      const id = ++idLenh;
      dangCho.set(id, (m) => (m.error ? thoi(new Error(`CDP ${method}: ${JSON.stringify(m.error)}`)) : ok(m)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const tinh = async (bieu: string): Promise<any> => {
      const kq = await goi('Runtime.evaluate', { expression: `(async () => (${bieu}))().then((r) => JSON.stringify(r ?? null))`, awaitPromise: true, returnByValue: true, timeout: 60_000 });
      if (kq.result?.exceptionDetails) throw new Error(JSON.stringify(kq.result.exceptionDetails).slice(0, 1500));
      return JSON.parse(kq.result.result.value);
    };
    await goi('Runtime.enable');
    await goi('Page.enable');
    const choBHT = () => cho(async () => (await goi('Runtime.evaluate', { expression: 'typeof BHT', returnByValue: true })).result?.result?.value === 'object', 60_000, 'module trang đo nạp xong');
    await choBHT();
    await nghi(1500); // vite gom dependency lần đầu ⇒ trang có thể tự nạp lại một lần
    await choBHT();

    const lopB64 = readFileSync(d.lopPng).toString('base64');
    await tinh(`BHT.nap(${JSON.stringify(Buffer.from(d.nen).toString('base64'))}, ${W}, ${H}, ${JSON.stringify(lopB64)})`);
    const chup = async (ten: string): Promise<Uint8Array> => {
      await tinh('BHT.choGhep()');
      const h = await tinh('BHT.hopSan()');
      const r = await goi('Page.captureScreenshot', { format: 'png', clip: { x: h.x, y: h.y, width: h.w, height: h.h, scale: 1 }, captureBeyondViewport: false });
      const png = join(work, `chrome-${ten}.png`);
      writeFileSync(png, Buffer.from(r.result.data, 'base64'));
      return new Uint8Array(await ffBuf(['-i', png, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']));
    };

    const moiCheDo: Array<{ ten: string; cheDo: string; doMo: number }> = [
      { ten: 'normal', cheDo: 'normal', doMo: 1 },
      ...CAC_HOA_TRON.map((m) => ({ ten: m as string, cheDo: m as string, doMo: 1 })),
      { ten: 'screen@0.6', cheDo: 'screen', doMo: 0.6 },
      { ten: 'plus-lighter@0.6', cheDo: 'plus-lighter', doMo: 0.6 },
    ];
    const chupDuoc = new Map<string, Uint8Array>();
    for (const ca of moiCheDo) {
      const kq = await tinh(`BHT.ve(${JSON.stringify(ca.cheDo)}, ${ca.doMo})`);
      const anh = await chup(ca.ten);
      chupDuoc.set(ca.ten, anh);
      const file = d.ra.get(ca.ten);
      if (!file || anh.length !== SO_PX * 3) {
        check(`${ca.ten}: chụp được khung xem ${W}×${H}`, false, `${anh.length} byte`);
        continue;
      }
      const p = psnrRgb(anh, file.rgb, SO_PX);
      // Riêng phép trộn của Chrome so với công thức SKY (từng pixel RGB, không 4:2:0): khung xem theo ĐÚNG W3C.
      const cheDoRef = ca.cheDo === 'normal' ? 'normal' : (ca.cheDo as HoaTron);
      const pRef = psnrRgb(anh, thamChieu(d.nen, d.lopRgba, cheDoRef, ca.doMo), SO_PX);
      check(`${ca.ten}: phép trộn của Chrome ≡ công thức \`tronKenh8\` ≥ ${NGUONG_CONG_THUC_DB} dB (${inPsnr(pRef)})`, pRef.min >= NGUONG_CONG_THUC_DB);
      const tangDung = ca.cheDo === 'normal' ? kq.soTang === 0 : kq.soTang === 1 && kq.tron[0] === ca.cheDo;
      check(`${ca.ten}: khung xem Chrome ≡ file ra ≥ ${NGUONG_DB} dB (${inPsnr(p)}) · tầng ${ca.cheDo === 'normal' ? 'không mở' : `mix-blend-mode:${kq.tron[0]}`}`,
        p.min >= NGUONG_DB && tangDung, JSON.stringify(kq));
    }
    // Đối chứng dương: khung xem Normal so với file Screen phải TỤT dưới ngưỡng — phép so không mù.
    const sNormal = chupDuoc.get('normal');
    const fScreen = d.ra.get('screen');
    if (sNormal && fScreen) {
      const p = psnrRgb(sNormal, fScreen.rgb, SO_PX);
      check(`đối chứng dương: khung xem Normal vs file Screen tụt dưới ngưỡng (${vn(p.min)} dB < ${NGUONG_DB})`, p.min < NGUONG_DB);
    }
    const sScreen = chupDuoc.get('screen');
    const fMul = d.ra.get('multiply');
    if (sScreen && fMul) {
      const p = psnrRgb(sScreen, fMul.rgb, SO_PX);
      check(`đối chứng dương: khung xem Screen vs file Multiply tụt dưới ngưỡng (${vn(p.min)} dB)`, p.min < NGUONG_DB);
    }
    // Công JS của một lượt vẽ: tầng hoà trộn vs Normal (trung vị 200 lượt, 640×360).
    const msN = await tinh('BHT.doCong("normal", 400)');
    const msS = await tinh('BHT.doCong("screen", 400)');
    console.log(`  (công JS trung bình mỗi lượt vẽ 640×360, 400 lượt: Normal ${vn(msN, 4)} ms · Screen ${vn(msS, 4)} ms — phép trộn ở bộ ghép GPU, không ở JS)`);
    await tinh('BHT.ve("normal", 1)');
    const kqTat = await tinh('BHT.ve("normal", 1)');
    check('đổi về Normal ⇒ tầng hoà trộn bị ẩn (không còn canvas mix-blend-mode nào hiện)', kqTat.soTang === 0 && kqTat.tron.length === 0, JSON.stringify(kqTat));
    /* NHỊP KHUNG (chạy tay: `DO_FPS=1`) — luật 32d «gate hiệu năng chạy tay»: số in ra, không phải phép thử.
       Xen kẽ Normal/Screen ba lượt, 1280×720, nền đổi mỗi khung. Chạy SAU mọi phép so pixel (đổi khổ sân khấu). */
    if (process.env.DO_FPS === '1') {
      for (let luot = 0; luot < 3; luot += 1) {
        for (const cd of luot % 2 ? ['screen', 'normal'] : ['normal', 'screen']) {
          const r = await tinh(`BHT.doFps(${JSON.stringify(cd)}, 180, 1280, 720)`);
          console.log(`  (nhịp khung ${cd} 1280×720, lượt ${luot + 1}: TB ${vn(r.tb)} ms · p95 ${vn(r.p95)} ms · ${r.soKhung} khung)`);
        }
      }
      const dc = await tinh('BHT.doFps("screen", 120, 1280, 720, 20)');
      console.log(`  (đối chứng dương — giữ luồng chính bận 20 ms/khung: TB ${vn(dc.tb)} ms · p95 ${vn(dc.p95)} ms ⇒ phép đo thấy khung rớt)`);
    }
  } finally {
    for (const f of donDep.reverse()) {
      try { await f(); } catch { /* dọn tiếp */ }
    }
  }
}

async function main(): Promise<void> {
  console.log('\n═══ CHẾ ĐỘ HOÀ TRỘN LỚP PHỦ: khung xem ≡ file ra ≡ con dấu (HM-FC-11)\n');
  await khoiB();
  await khoiC();
  khoiF();
  await khoiG();
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    console.log('⊘ BỎ QUA MỘT PHẦN — chưa có sidecar ffmpeg/ffprobe: khối A · D · E không chạy');
    return;
  }
  const work = mkdtempSync(join(tmpdir(), 'sky-hoatron-'));
  try {
    await khoiA(work);
    const d = await khoiD(work);
    if (d) await khoiE(work, d);
  } catch (e) {
    check('khối sidecar/Chrome chạy trót lọt', false, String((e as { stderr?: Buffer | string }).stderr ?? (e as Error)?.stack ?? e).slice(0, 1200));
  }
  if (failures.length === 0) rmSync(work, { recursive: true, force: true });
  else console.log(`  (giữ thư mục tạm để mổ: ${work})`);
}

main()
  .then(() => {
    console.log(`\n${failures.length === 0 ? '✓' : '✗'} check:cut:hoatron — ${passed + failures.length} phép, ${failures.length} ✗`);
    process.exitCode = failures.length === 0 ? 0 : 1;
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
