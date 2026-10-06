/**
 * GATE MẶT NẠ «NGƯỜI» THEO VIDEO CỦA CLIP — `npm run check:cut:matnanguoi` (HM-AI-27).
 *
 * LỜI HỨA: hình thứ sáu `nguoi` của hệ mặt nạ clip đi theo người bằng CHUỖI PNG engine tách (model selfie
 * sẵn có, 10 mẫu/giây); khung xem và file ra đọc CÙNG chuỗi, qua CÙNG một phép đổi giờ nguồn → số mẫu
 * (`core/matNaNguoi.ts`); «Người» chưa tách xong không đổi một byte argv/con dấu; kết quả async gắn bằng
 * cửa trần (không vào ⌘Z) và tự làm lại khi ⌘Z / tỉa rộng.
 *
 * BẢY KHỐI (mỗi khối nạp mô-đun bằng `import()` động ⇒ trên MÃ CŨ khối thiếu mô-đun ĐỎ riêng, gate đi tiếp):
 *   A · THUẦN — đọc chuỗi, `chiSoMau`, BẤT BIẾN «đường xuất chọn đúng mẫu khung xem chọn» trên lưới dày
 *       giờ bắt đầu clip × giờ trong clip (mô phỏng framesync của `overlay` với `lech` ĐỌC LẠI từ argv).
 *   B · MẶT NẠ CLIP — chuẩn hoá, con dấu (rỗng khi chưa tách), bốn hình cũ không đổi chuỗi, lưu-mở, lớp phủ bỏ.
 *   C · ARGV — chưa tách ⇒ trùng từng byte «không mặt nạ»; có chuỗi ⇒ đầu vào ảnh đúng cờ/đúng chỗ, chỉ số
 *       nhạc dời một, chuỗi lọc sau màu trước phụ đề; đảo / feather / clip bắt đầu trước đoạn.
 *   D · RENDER THẬT (sidecar) — từng khung ra giữ ĐÚNG nửa mà `chiSoMau` nói (0 khung lệch), đảo, sắc độ
 *       không phai, nền đen tuyền, giữ mẫu cuối khi clip dài quá đoạn; khung xem ↔ file ra IoU ≥ 0,98.
 *   E · KHUNG XEM — `VeCheNguoi` xin ĐÚNG mẫu, alpha = 255 − người (đảo: người), chưa về thì mẫu gần nhất,
 *       không dựng lại giữa hai mẫu, nạp trước khi phát, mép mềm σ = feather·cao PNG, sổ ảnh có trần.
 *   F · SỔ TÁCH — ý định ghi một bước undo; chuỗi gắn bằng cửa trần (ngăn undo KHÔNG đổi); đã phủ ⇒ không
 *       hỏi lại; tỉa rộng ⇒ hỏi lại; ⌘Z về bản chưa có chuỗi ⇒ gắn lại từ sổ không hỏi engine; lỗi ⇒ giữ, Thử
 *       lại; gỡ ý định ⇒ huỷ lượt đang chạy; dự án không «Người» ⇒ phép soi thoát ngay.
 *   G · BẢNG CLIP (React thật, jsdom) — ô «Người» thứ bảy; bấm ⇒ `nguoi` feather 0, một bước undo, ẩn ô vị
 *       trí/cỡ; dòng trạng thái đang tách (phần trăm + Dừng) / lỗi (Thử lại) / xong.
 * Phần engine (lưới giờ, làm mượt, bộ nhớ đệm, model thật + đối chứng dương, hàng riêng, route) ở
 * `engine/tests/test_mat_na_nguoi.py` — cùng lệnh npm.
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';

import type { MatNa } from '../../src/cut/core/matNa';
import type { ChuoiMatNaNguoi } from '../../src/cut/core/matNaNguoi';
import type { KetQuaChay, YeuCauTachNguoi } from '../../src/cut/store/tachNguoi';
import type { ProbeResult, RenderSettings } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
  else { failures.push(ten); console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
async function khoi(ten: string, fn: () => Promise<void>): Promise<void> {
  console.log(`\n─── ${ten}`);
  try {
    await fn();
  } catch (e) {
    check(`${ten} chạy được`, false, String((e as { stderr?: string }).stderr ?? (e as Error)?.stack ?? e).slice(0, 400));
  }
}

const ELIP: MatNa = { hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.25, feather: 0 };
const CHUOI = (them: Partial<ChuoiMatNaNguoi> = {}): ChuoiMatNaNguoi =>
  ({ key: 'a1b2c3d4e5f6a7b8c9d0', mau: '/tmp/sky-nguoi/m_%06d.png', fps: 10, batDau: 0.3, ketThuc: 2.3, n: 21, w: 64, h: 36, ...them });
const NGUOI = (them: Partial<MatNa> = {}, chuoi: ChuoiMatNaNguoi | null = CHUOI()): MatNa =>
  ({ ...ELIP, hinh: 'nguoi', ...(chuoi ? { chuoi } : {}), ...them });
const settings = async (): Promise<RenderSettings> => {
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  return { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/matna', mode: 'precise', encoder: 'h264', quality: 26 };
};
const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1] ?? '';

/** PNG XÁM 8-bit một kênh (color type 0) — đúng dạng `cv2.imencode('.png', u8 2D)` của engine ghi. */
function pngXam1(px: Uint8Array, w: number, h: number): Buffer {
  const hang = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    hang[y * (w + 1)] = 0;
    for (let x = 0; x < w; x++) hang[y * (w + 1) + 1 + x] = px[y * w + x];
  }
  const khuc = (loai: string, du: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(du.length);
    const td = Buffer.concat([Buffer.from(loai, 'ascii'), du]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), khuc('IHDR', ihdr), khuc('IDAT', deflateSync(hang)), khuc('IEND', Buffer.alloc(0))]);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('A · THUẦN — hợp đồng chuỗi + MỘT phép đổi giờ', async () => {
  const N = await import('../../src/cut/core/matNaNguoi');
  const { chuoiMatNaNguoi } = await import('../../src/cut/engine/chuoiMatNa');
  const tuEngine = N.docChuoiMatNaNguoi({ v: 1, key: 'a1b2c3d4e5f6a7b8c9d0', dir: '/x/y', mau: '/x/y/m_%06d.png', fps: 10, batDau: 0.3, ketThuc: 2.3, n: 21, width: 64, height: 36, srcWidth: 1280, srcHeight: 720, reused: false });
  check('A1 · manifest engine (`width/height`, `mau`) ⇒ chuỗi `w/h`, bỏ trường thừa (`dir`, `srcWidth`…)', JSON.stringify(tuEngine) === JSON.stringify(CHUOI({ mau: '/x/y/m_%06d.png' })), JSON.stringify(tuEngine));
  check('A2 · dạng file dự án (`w/h`) đọc lại y nguyên', JSON.stringify(N.docChuoiMatNaNguoi(CHUOI())) === JSON.stringify(CHUOI()));
  const rac = [{ ...CHUOI(), key: 'KHÔNG-HEX' }, { ...CHUOI(), mau: '/a/%d/m_%06d.png' }, { ...CHUOI(), mau: '/a/b/c.png' }, { ...CHUOI(), n: 0 }, { ...CHUOI(), ketThuc: 0.3 },
    { ...CHUOI(), fps: 0 }, { ...CHUOI(), batDau: -1 }, null, 'chuoi', { ...CHUOI(), n: 2.5 }];
  check('A3 · chuỗi sai hình dạng (khoá lạ, `%` thừa trong khuôn, khuôn không phải m_%06d.png, n 0/lẻ, đoạn rỗng, fps 0, giờ âm) ⇒ null', rac.every((r) => N.docChuoiMatNaNguoi(r) === null));
  const c = CHUOI();
  const hoi = [[0.3, 0], [0.34, 0], [0.35, 1], [0.0, 0], [0.84, 5], [0.86, 6], [9, 20]] as const;
  check('A4 · `chiSoMau` giữ-GẦN-NHẤT (mẫu k cai quản ±½/fps), kẹp hai đầu', hoi.every(([s, k]) => N.chiSoMau(c, s) === k),
    hoi.map(([s]) => `${s}→${N.chiSoMau(c, s)}`).join(' '));

  /* BẤT BIẾN: đường xuất (đầu vào ảnh `-start_number k0`, `setpts` với `lech` ĐỌC LẠI TỪ CHUỖI LỌC — đúng con
     số ffmpeg thấy, đã làm tròn 4 chữ số) + framesync «mẫu gần nhất ≤ khung» chọn ĐÚNG mẫu `chiSoMau` chọn. */
  let lech = 0, sat = 0, tong = 0;
  for (let s0 = 0; s0 <= 2.6 + 1e-9; s0 += 0.0137) {
    const { startNumber } = N.dauVaoXuat(c, s0);
    const chuoi = chuoiMatNaNguoi(1, 'v', 'r', { feather: 0 }, N.dauVaoXuat(c, s0).lech, 36).join(';');
    const m = /if\(eq\(N,0\),0,T([+-])([0-9.]+)\)/.exec(chuoi);
    const d = m ? (m[1] === '-' ? Number(m[2]) : -Number(m[2])) : NaN;
    for (let t = 0; t <= 1.5; t += 1 / 30) {
      let j = 0;
      for (let jj = 1; startNumber + jj < c.n; jj++) if (jj / c.fps - d <= t + 1e-9) j = jj; else break;
      const xuat = startNumber + j;
      const xem = N.chiSoMau(c, s0 + t);
      tong++;
      if (xuat !== xem) {
        // Chỉ chấp nhận lệch khi giờ nằm SÁT biên mẫu (≤ 0,1 ms — phép làm tròn 4 chữ số của `lech`).
        const bien = Math.abs(((s0 + t - c.batDau) * c.fps + 0.5) % 1);
        if (Math.min(bien, 1 - bien) / c.fps <= 1e-4) sat++; else lech++;
      }
    }
  }
  check(`A5 · đường xuất chọn ĐÚNG mẫu khung xem chọn trên ${tong} cặp (giờ bắt đầu clip × giờ trong clip, cả trước/sau đoạn)`,
    lech === 0, `${lech} lệch · ${sat} sát biên ≤ 0,1 ms`);
  check('A6 · `lech` ∈ [0, 1/fps) khi clip bắt đầu trong đoạn; âm khi bắt đầu trước đoạn (mẫu 0 giữ lâu hơn)',
    [0.3, 0.41, 0.77, 2.2].every((s) => { const l = N.dauVaoXuat(c, s).lech; return l >= 0 && l < 0.1; }) && N.dauVaoXuat(c, 0.1).lech < 0 && N.dauVaoXuat(c, 0.1).startNumber === 0);
  check('A7 · `phuDoan`: tỉa vào trong ⇒ còn phủ; tỉa rộng quá nửa mẫu ⇒ không',
    N.phuDoan(c, 0.3, 2.3) && N.phuDoan(c, 0.26, 2.34) && N.phuDoan(c, 1, 1.5) && !N.phuDoan(c, 0.2, 2.3) && !N.phuDoan(c, 0.3, 2.5));
  check('A8 · đường mẫu theo khuôn engine `m_%06d.png`', N.duongMau(c, 7) === '/tmp/sky-nguoi/m_000007.png' && N.MAU_TEN_KHUNG === 'm_%06d.png');
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('B · MẶT NẠ CLIP — chuẩn hoá · con dấu · lưu-mở', async () => {
  const M = await import('../../src/cut/core/matNa');
  const { segmentFingerprint } = await import('../../src/cut/core/fingerprint');
  const s = await settings();
  const chua = M.matNaCuaClip(NGUOI({}, null));
  check('B1 · «Người» CHƯA tách vẫn là `nguoi` (ý định), không chuỗi', chua?.hinh === 'nguoi' && !chua.chuoi);
  check('B2 · chuỗi hợp lệ giữ; chuỗi rác ⇒ bỏ chuỗi, GIỮ hình (không lặng lẽ thành elip)',
    JSON.stringify(M.matNaCuaClip(NGUOI())?.chuoi) === JSON.stringify(CHUOI()) &&
    (() => { const r = M.matNaCuaClip({ ...NGUOI(), chuoi: { key: 'x' } } as never); return r?.hinh === 'nguoi' && !r.chuoi; })());
  check('B3 · đổi sang hình khác ⇒ chuỗi rơi (chỉ `nguoi` mang chuỗi)', !M.matNaCuaClip({ ...NGUOI(), hinh: 'elip' })?.chuoi);
  const d = M.digestMatNa(NGUOI());
  check('B4 · con dấu: chưa tách ⇒ RỖNG (K15 — chưa đổi một pixel); có chuỗi ⇒ `nguoi:` mang khoá',
    M.digestMatNa(NGUOI({}, null)) === '' && d.startsWith('nguoi:') && d.includes('a1b2c3d4e5f6a7b8c9d0'), d);
  check('B5 · con dấu đổi theo khoá chuỗi · đảo · feather; KHÔNG đổi theo hộp x/y (không vẽ gì)',
    d !== M.digestMatNa(NGUOI({}, CHUOI({ key: 'ffffffffffffffffffff' }))) && d !== M.digestMatNa(NGUOI({ dao: true })) &&
    d !== M.digestMatNa(NGUOI({ feather: 0.01 })) && d === M.digestMatNa(NGUOI({ x: 0.1, rong: 0.05 })));
  check('B6 · ô con dấu CLIP: `nguoi` không mang hậu tố `@che`; elip GIỮ chuỗi cũ từng ký tự',
    M.digestMatNaClip(NGUOI()) === d && M.digestMatNaClip(ELIP) === 'elip:0.5000,0.5000,0.3000,0.2500,0.0000,0.0000@che');
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c1', startTime: 0.3, endTime: 2.3, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them }) as VideoSegment;
  const dau = (seg: VideoSegment) => segmentFingerprint(seg, undefined, { overlays: '', music: '' }, s);
  check('B7 · con dấu clip: «Người» chưa tách = clip không mặt nạ (không stale oan); tách xong ⇒ đổi',
    dau(clip()) === dau(clip({ matNa: NGUOI({}, null) })) && dau(clip()) !== dau(clip({ matNa: NGUOI() })));

  const { useStore } = await import('../../src/cut/store/useStore');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  useStore.getState().clearAll();
  useStore.setState({
    segments: [clip({ matNa: NGUOI({ dao: true, feather: 0.01 }) }), clip({ id: 'c2', matNa: NGUOI({}, null) })],
    overlays: [{ id: 'o1', type: 'image', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1, sourcePath: '/tmp/a.png', matNa: NGUOI() }],
  } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  const m = doc.segments[0].matNa;
  check('B8 · lưu-mở: `nguoi` + chuỗi + đảo + feather sống nguyên; «Người» chưa tách vẫn là ý định',
    m?.hinh === 'nguoi' && JSON.stringify(m.chuoi) === JSON.stringify(CHUOI()) && m.dao === true && m.feather === 0.01 &&
    doc.segments[1].matNa?.hinh === 'nguoi' && !doc.segments[1].matNa?.chuoi, JSON.stringify(m).slice(0, 140));
  check('B9 · lớp PHỦ mang `nguoi` (file sửa tay) ⇒ bỏ lúc đọc (lớp phủ không có giờ nguồn để tra chuỗi)', !doc.overlays[0]?.matNa);
  useStore.getState().clearAll();
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('C · ARGV', async () => {
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const N = await import('../../src/cut/core/matNaNguoi');
  const s = await settings();
  const argv = (addIns: object, start = 0.3, end = 2.3) => buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start, end, mode: 'precise', settings: s, probe: null, addIns: addIns as never });
  check('C1 · «Người» CHƯA tách ⇒ argv trùng TỪNG BYTE với clip không mặt nạ (và với không add-in)',
    JSON.stringify(argv({ matNa: NGUOI({}, null) })) === JSON.stringify(argv({})) &&
    JSON.stringify(buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0.3, end: 2.3, mode: 'copy', settings: s, probe: null, addIns: { matNa: NGUOI({}, null) } as never })) ===
    JSON.stringify(buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0.3, end: 2.3, mode: 'copy', settings: s, probe: null, addIns: {} as never })));
  const broll = { path: '/tmp/b.mp4', startSec: 0, endSec: 2, positionX: 50, positionY: 50, heightPercent: 50, opacity: 1 };
  const nhac = { path: '/tmp/m.mp3', startSec: 0, endSec: 2, volume: 1 };
  const co = argv({ matNa: NGUOI(), videos: [broll], music: [nhac] }, 0.77, 1.9);
  const khong = argv({ videos: [broll], music: [nhac] }, 0.77, 1.9);
  const i = co.indexOf('/tmp/sky-nguoi/m_%06d.png');
  const vao = N.dauVaoXuat(CHUOI(), 0.77);
  check('C2 · đầu vào ảnh: `-framerate 10 -start_number k0 -threads N -i <dir>/m_%06d.png`, SAU B-roll, TRƯỚC nhạc',
    i > 0 && co.slice(i - 7, i).join(' ') === `-framerate 10 -start_number ${vao.startNumber} -threads ${co[i - 2]} -i` &&
    co.indexOf('/tmp/b.mp4') < i - 7 && co.indexOf('/tmp/m.mp3') > i && vao.startNumber === 5, co.slice(i - 7, i + 1).join(' '));
  check(`C3 · chuỗi đọc ĐÚNG chỉ số (nguồn 0 · B-roll 1 · chuỗi 2), dời \`lech\` ${vao.lech} s, giữ người = negate`,
    fc(co).includes(`[2:v]format=gray,settb=AVTB,setpts='if(eq(N,0),0,T-${Number(vao.lech.toFixed(4))})/TB',negate[mn_m]`), fc(co).slice(fc(co).indexOf('[2:v]'), fc(co).indexOf('[2:v]') + 90));
  check('C4 · nhạc dời ĐÚNG một chỉ số (`[3:a]`), đuôi chuỗi tiếng trùng bản không mặt nạ',
    fc(co).includes('[3:a]') && !fc(co).includes('[2:a]') &&
    fc(co).slice(fc(co).indexOf('[3:a]')) === fc(khong).slice(fc(khong).indexOf('[2:a]')).replace('[2:a]', '[3:a]'));
  const thuTu = fc(argv({ chinhMau: { phoiSang: 20 }, matNa: NGUOI(), phuDe: { soCue: 1, assPath: '/tmp/a.ass' } }));
  const iMau = thuTu.indexOf('[vmau]'), iMn = thuTu.indexOf('mn_phu'), iAss = thuTu.indexOf('ass=');
  check('C5 · thứ tự chuỗi lọc: màu → MẶT NẠ NGƯỜI → phụ đề (cùng chỗ năm hình cũ)', iMau >= 0 && iMn > iMau && iAss > iMn, `${iMau} → ${iMn} → ${iAss}`);
  const dao = fc(argv({ matNa: NGUOI({ dao: true, feather: 0.05 }) }));
  check('C6 · đảo ⇒ KHÔNG negate; feather 0,05 ⇒ gblur σ = 0,05 × cao PNG 36 = 1,8 ở KHỔ CHUỖI, trước `scale`',
    !dao.includes('negate') && /\/TB',gblur=sigma=1\.8\[mn_m\];\[mn_m\]\[mn_r\]scale=rw:rh/.test(dao), dao.slice(dao.indexOf('[1:v]'), dao.indexOf('[1:v]') + 120));
  const truoc = argv({ matNa: NGUOI() }, 0.1, 1);
  check('C7 · clip bắt đầu TRƯỚC đoạn đã tách (0,1 s, đoạn từ 0,3) ⇒ `-start_number 0`, `lech` = −0,15 viết thành phép cộng (không `T--`)',
    truoc[truoc.indexOf('-start_number') + 1] === '0' && fc(truoc).includes(',0,T+0.15)/TB') && !fc(truoc).includes('T--'));
  check('C8 · clip copy có «Người» đã tách ⇒ nén lại (mặt nạ dựng mắt lọc)', !argv({ matNa: NGUOI() }).includes('copy'));
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('D · RENDER THẬT (sidecar ffmpeg)', async () => {
  if (!existsSync(FFMPEG)) { console.log('  ⊘ bỏ qua (không có sidecar ffmpeg)'); return; }
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const N = await import('../../src/cut/core/matNaNguoi');
  const { tamCheTuAnhXam } = await import('../../src/cut/components/veCheNguoi');
  const s = await settings();
  const work = mkdtempSync(join(tmpdir(), 'sky-matna-nguoi-'));
  try {
    const W = 320, H = 180, PW = 64, PH = 36, SO = W * H * 3;
    /* Chuỗi 20 mẫu cho đoạn [0,3; 2,2]: mẫu k < 8 «người» ở nửa TRÁI, k ≥ 8 ở nửa PHẢI. */
    const dir = join(work, 'chuoi');
    mkdirSync(dir);
    const nuaTrai = (k: number) => k < 8;
    for (let k = 0; k < 20; k++) {
      const px = new Uint8Array(PW * PH);
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) px[y * PW + x] = (x < PW / 2) === nuaTrai(k) ? 255 : 0;
      writeFileSync(join(dir, `m_${String(k).padStart(6, '0')}.png`), pngXam1(px, PW, PH));
    }
    const chuoi: ChuoiMatNaNguoi = { key: 'abcdefabcdef12345678', mau: join(dir, 'm_%06d.png'), fps: 10, batDau: 0.3, ketThuc: 2.2, n: 20, w: PW, h: PH };
    const src = join(work, 'do.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=red:s=${W}x${H}:r=30:d=3`, '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv420p', src]);
    const probe = { durationSec: 3, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [], video: { index: 0, codecType: 'video', codecName: 'h264', width: W, height: H, fps: 30 } } as ProbeResult;
    /** argv production → khung RGB ngay sau filtergraph (giữ cờ thời gian + cờ đầu vào ảnh). */
    const khung = async (m: MatNa, start: number, end: number): Promise<Buffer> => {
      const a = buildCutArgs({ inputPath: src, outputPath: join(work, 'x.mp4'), start, end, mode: 'precise', settings: s, probe, addIns: { matNa: m } as never });
      const iFc = a.indexOf('-filter_complex');
      const ra = ['-y', '-hide_banner', '-loglevel', 'error'];
      for (let i = 0; i < iFc; i++) {
        if (['-i', '-ss', '-t', '-framerate', '-start_number'].includes(a[i])) ra.push(a[i], a[i + 1]);
      }
      ra.push('-filter_complex', a[iFc + 1], '-map', a[a.indexOf('-map') + 1], '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-');
      const { stdout } = await run(FFMPEG, ra, { encoding: 'buffer', maxBuffer: 1 << 30, timeout: 120_000 });
      return stdout as unknown as Buffer;
    };
    const nuaGiu = (b: Buffer, k: number): 'trai' | 'phai' | '?' => {
      const o = k * SO;
      const L = b[o + ((H / 2) * W + W * 0.25) * 3], R = b[o + ((H / 2) * W + W * 0.75) * 3];
      return L > 200 && R < 30 ? 'trai' : R > 200 && L < 30 ? 'phai' : '?';
    };
    const s0 = 0.43, s1 = 1.43;
    const ra = await khung({ ...ELIP, hinh: 'nguoi', feather: 0, chuoi }, s0, s1);
    const soKhung = ra.length / SO;
    let sai = 0;
    const doi: number[] = [];
    for (let k = 0; k < soKhung; k++) {
      const muon = nuaTrai(N.chiSoMau(chuoi, s0 + k / 30)) ? 'trai' : 'phai';
      const co = nuaGiu(ra, k);
      if (co !== muon) sai++;
      if (k > 0 && nuaGiu(ra, k - 1) !== co) doi.push(k);
    }
    check(`D1 · ${soKhung} khung ra: nửa giữ lại ĐÚNG mẫu \`chiSoMau\` chọn ở MỌI khung (đổi nửa ở khung ${doi.join(',')} = giây nguồn ${doi.map((k) => (s0 + k / 30).toFixed(3)).join(',')}; biên mẫu 7|8 = 1,05)`,
      soKhung === 30 && sai === 0 && doi.length === 1 && Math.abs(s0 + doi[0] / 30 - 1.05) < 1 / 30 + 1e-9, `${sai} khung sai`);
    const o = ((H / 2) * W + W * 0.25) * 3, p = ((H / 2) * W + W * 0.75) * 3;
    check(`D2 · SẮC ĐỘ giữ nguyên ở phần người (${ra[o]}·${ra[o + 1]}·${ra[o + 2]}), nền ĐEN tuyền (${ra[p]}·${ra[p + 1]}·${ra[p + 2]})`,
      ra[o] >= 240 && ra[o + 1] <= 12 && ra[o + 2] <= 12 && ra[p] <= 3 && ra[p + 1] <= 3 && ra[p + 2] <= 3);
    const dao = await khung({ ...ELIP, hinh: 'nguoi', feather: 0, dao: true, chuoi }, s0, s0 + 0.2);
    check('D3 · ĐẢO: phủ đen chính người, giữ nền', nuaGiu(dao, 0) === 'phai' && nuaGiu(dao, 5) === 'phai');
    /* Clip dài QUÁ đoạn đã tách (tỉa rộng mà chưa tách lại): giữ mẫu cuối, không khung nào lộ nguyên hình. */
    const qua = await khung({ ...ELIP, hinh: 'nguoi', feather: 0, chuoi }, 2.0, 2.9);
    let lo = 0;
    for (let k = 0; k < qua.length / SO; k++) if (nuaGiu(qua, k) !== 'phai') lo++;
    check(`D4 · clip chạy quá đuôi đoạn (2,0→2,9 s, đoạn tới 2,2) ⇒ giữ mẫu cuối ở cả ${qua.length / SO} khung`, lo === 0 && qua.length / SO === 27, `${lo} khung lộ`);
    /* Khung xem ↔ file ra: tấm che khung xem (`tamCheTuAnhXam` trên PNG, phóng song tuyến) vs khung ra thật. */
    const tron = new Uint8Array(PW * PH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) tron[y * PW + x] = Math.hypot((x + 0.5 - 30) / 14, (y + 0.5 - 18) / 11) < 1 ? 255 : 0;
    const dir2 = join(work, 'tron');
    mkdirSync(dir2);
    for (let k = 0; k < 3; k++) writeFileSync(join(dir2, `m_${String(k).padStart(6, '0')}.png`), pngXam1(tron, PW, PH));
    const outTron = await khung({ ...ELIP, hinh: 'nguoi', feather: 0, chuoi: { ...chuoi, mau: join(dir2, 'm_%06d.png'), n: 3, ketThuc: 0.5 } }, 0.3, 0.4);
    const rgba = new Uint8ClampedArray(PW * PH * 4);
    for (let i = 0; i < PW * PH; i++) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = tron[i];
    const che = tamCheTuAnhXam(rgba, false);
    const aXem = (x: number, y: number) => {
      const fx = Math.min(PW - 1, Math.max(0, ((x + 0.5) * PW) / W - 0.5)), fy = Math.min(PH - 1, Math.max(0, ((y + 0.5) * PH) / H - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(PW - 1, x0 + 1), y1 = Math.min(PH - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
      const g = (xx: number, yy: number) => che[(yy * PW + xx) * 4 + 3];
      return (g(x0, y0) * (1 - ax) + g(x1, y0) * ax) * (1 - ay) + (g(x0, y1) * (1 - ax) + g(x1, y1) * ax) * ay;
    };
    let giao = 0, hop = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const f = outTron[(y * W + x) * 3] > 127.5;
      const v = aXem(x, y) < 127.5;
      if (f && v) giao++;
      if (f || v) hop++;
    }
    check(`D5 · khung xem ↔ file ra: IoU vùng giữ ${(giao / hop).toFixed(4)} ≥ 0,98 (tấm 64×36 phóng lên 320×180)`, giao / hop >= 0.98);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('E · KHUNG XEM — VeCheNguoi', async () => {
  const { VeCheNguoi, TRAN_ANH } = await import('../../src/cut/components/veCheNguoi');
  const N = await import('../../src/cut/core/matNaNguoi');
  /* Ảnh giả: `src` ghi lại, `onload` bắn bằng tay. Canvas giả: pixel theo ẢNH vừa vẽ (P = 40 + số mẫu). */
  const anh: { src: string; onload: null | (() => void); crossOrigin?: string }[] = [];
  class AnhGia { src = ''; onload: null | (() => void) = null; onerror: null | (() => void) = null; crossOrigin = ''; decoding = ''; constructor() { anh.push(this); } }
  const ImageCu = (globalThis as { Image?: unknown }).Image;
  (globalThis as { Image?: unknown }).Image = AnhGia;
  let soGet = 0;
  const filter: string[] = [];
  let anhCuoi: AnhGia | null = null;
  let duLieuRa: Uint8ClampedArray | null = null;
  const taoCu = win.document.createElement.bind(win.document);
  const docGoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = win.document;
  win.document.createElement = (ten: string) => {
    const el = taoCu(ten);
    if (ten === 'canvas') {
      const ctx = {
        filter: 'none',
        imageSmoothingEnabled: true,
        clearRect: () => undefined,
        drawImage: (img: unknown) => { if (img instanceof AnhGia) anhCuoi = img; if (ctx.filter !== 'none') filter.push(ctx.filter); },
        getImageData: (_x: number, _y: number, w: number, h: number) => {
          soGet++;
          const k = Number(/m_(\d+)\.png/.exec(anhCuoi?.src ?? '')?.[1] ?? -1);
          const d = new Uint8ClampedArray(w * h * 4);
          for (let i = 0; i < w * h; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 40 + k;
          return { data: d, width: w, height: h };
        },
        putImageData: (img: { data: Uint8ClampedArray }) => { duLieuRa = img.data; },
      };
      (el as { getContext: unknown }).getContext = () => ctx;
    }
    return el;
  };
  try {
    const c = CHUOI({ mau: '/cfg/nguoi/m_%06d.png' });
    const lenh: string[] = [];
    const ctx = { drawImage: (_c: unknown, x: number, y: number, w: number, h: number) => lenh.push(`${x},${y},${w},${h}`) } as never as CanvasRenderingContext2D;
    let thuc = 0;
    const ve = new VeCheNguoi(() => { thuc++; }, async (d) => `asset://localhost${d}`);
    const rect = { x: 4, y: 2, width: 640, height: 360 };
    const cho = () => new Promise((r) => setTimeout(r, 0));
    ve.ve(ctx, NGUOI({}, c), rect, 0.84);                  // mẫu 5
    await cho();
    check('E1 · xin ĐÚNG mẫu `chiSoMau` (0,84 s ⇒ m_000005) qua giao thức asset, crossOrigin anonymous; chưa về ⇒ chưa tô',
      anh.length === 1 && anh[0].src === 'asset://localhost/cfg/nguoi/m_000005.png' && anh[0].crossOrigin === 'anonymous' && lenh.length === 0);
    anh[0].onload?.();
    ve.ve(ctx, NGUOI({}, c), rect, 0.84);
    const a = duLieuRa as Uint8ClampedArray | null;
    check('E2 · ảnh về ⇒ đánh thức vòng vẽ; tô tấm che phóng đúng khung; alpha = 255 − người (người = 45 ⇒ 210), RGB đen',
      thuc === 1 && lenh[0] === '4,2,640,360' && !!a && a[3] === 210 && a[0] === 0 && a[1] === 0);
    const truoc = soGet;
    ve.ve(ctx, NGUOI({}, c), rect, 0.86);                  // vẫn mẫu 5 (giữa hai mẫu)
    check('E3 · khung phát giữa hai mẫu ⇒ KHÔNG dựng lại tấm (chỉ tô)', soGet === truoc && lenh.length === 2);
    ve.ve(ctx, NGUOI({ dao: true }, c), rect, 0.84);
    check('E4 · ĐẢO ⇒ alpha = người (45)', (duLieuRa as Uint8ClampedArray | null)?.[3] === 45 && soGet === truoc + 1);
    ve.ve(ctx, NGUOI({}, c), rect, 0.97);                  // mẫu 7 chưa về ⇒ tô mẫu 5
    await cho();
    check('E5 · mẫu kế CHƯA về ⇒ tô mẫu gần nhất ĐÃ về (không để một khung lộ nguyên hình)', lenh.length === 4 && anh.some((x) => x.src.endsWith('m_000007.png')));
    ve.ve(ctx, NGUOI({}, c), rect, 0.97, true);
    await cho();
    const xin = anh.map((x) => Number(/m_(\d+)/.exec(x.src)?.[1]));
    check('E6 · đang PHÁT ⇒ nạp trước 4 mẫu kế (8…11)', [8, 9, 10, 11].every((k) => xin.includes(k)), xin.join(','));
    anh.find((x) => x.src.endsWith('m_000007.png'))?.onload?.();
    filter.length = 0;
    ve.ve(ctx, NGUOI({ feather: 0.05 }, c), rect, 0.97);
    check('E7 · mép mềm σ = feather × cao PNG = 0,05 × 36 = 1,8 px ở khổ PNG (đệm mép trước khi làm mờ)', filter.includes('blur(1.80px)'), filter.join(' '));
    for (let k = 0; k < 90; k++) ve.ve(ctx, NGUOI({}, CHUOI({ mau: '/cfg/nguoi/m_%06d.png', n: 200, ketThuc: 20.3 })), rect, 0.3 + k / 10);
    await cho();
    const conGiu = (ve as never as { so: Map<string, unknown> }).so.size;
    check(`E8 · sổ ảnh có TRẦN ${TRAN_ANH} (xin 90+ mẫu ⇒ giữ ${conGiu})`, conGiu <= TRAN_ANH);
    ve.huy();
    check('E9 · `huy()` buông mọi ảnh', (ve as never as { so: Map<string, unknown> }).so.size === 0);
    void N;
  } finally {
    win.document.createElement = taoCu;
    (globalThis as { Image?: unknown }).Image = ImageCu;
    (globalThis as { document?: unknown }).document = docGoc;
  }
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('F · SỔ TÁCH — ý định, cửa trần, tự làm lại', async () => {
  const { useStore } = await import('../../src/cut/store/useStore');
  const S = await import('../../src/cut/store/tachNguoi');
  const clip = { id: 'c1', startTime: 0.3, endTime: 2.3, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [] };
  useStore.getState().clearAll();
  useStore.setState({ segments: [{ ...clip }, { ...clip, id: 'c2', startTime: 3, endTime: 4 }], undoStack: [], redoStack: [] } as never);
  const goi: YeuCauTachNguoi[] = [];
  let traLoi: (yc: YeuCauTachNguoi) => KetQuaChay = (yc) => ({ chuoi: CHUOI({ batDau: yc.batDau, ketThuc: yc.ketThuc, key: `${goi.length}`.padStart(8, 'a') }) });
  const chay = async (yc: YeuCauTachNguoi, td: (a: number, b: number) => void): Promise<KetQuaChay> => { goi.push(yc); td(3, 20); return traLoi(yc); };
  const soi = () => S.capNhatTachNguoi(useStore.getState().segments, chay, useStore.getState().datChuoiMatNaNguoi, () => '/nguon/a.mp4');

  useStore.getState().setSegmentMatNa('c1', NGUOI({}, null));
  const undo1 = useStore.getState().undoStack.length;
  await soi();
  const m = useStore.getState().segments[0].matNa;
  check('F1 · chọn «Người» = MỘT bước undo; phép soi hỏi engine đúng nguồn + đoạn nguồn của clip', undo1 === 1 && goi.length === 1 &&
    goi[0].path === '/nguon/a.mp4' && goi[0].batDau === 0.3 && goi[0].ketThuc === 2.3, JSON.stringify(goi[0]));
  check('F2 · chuỗi gắn bằng CỬA TRẦN: clip có chuỗi, ngăn undo KHÔNG đổi, sổ trống lại', !!m?.chuoi && useStore.getState().undoStack.length === undo1 &&
    Object.keys(S.useTachNguoi.getState().muc).length === 0);
  await soi();
  check('F3 · đã phủ đoạn ⇒ không hỏi lại', goi.length === 1);
  useStore.getState().updateSegment('c1', { endTime: 2.25 });
  await soi();
  check('F4 · tỉa VÀO trong đoạn ⇒ vẫn phủ, không hỏi lại', goi.length === 1);
  useStore.getState().updateSegment('c1', { endTime: 2.9 });
  await soi();
  check('F5 · tỉa RỘNG ra ngoài đoạn ⇒ hỏi lại đoạn mới', goi.length === 2 && goi[1].ketThuc === 2.9 && useStore.getState().segments[0].matNa?.chuoi?.ketThuc === 2.9);
  // ⌘Z về bản chụp chưa có chuỗi (trước cú tỉa RỘNG: endTime 2.25, chuỗi cũ — vẫn phủ). Về tận bản chưa chọn «Người»:
  while (useStore.getState().undoStack.length > undo1) useStore.getState().undo();
  const truocGoi = goi.length;
  useStore.setState({ segments: useStore.getState().segments.map((sg) => (sg.id === 'c1' ? { ...sg, endTime: 2.3, matNa: NGUOI({}, null) } : sg)) } as never);
  await soi();
  check('F6 · ý định không chuỗi mà sổ phiên ĐÃ có đoạn ấy ⇒ gắn lại TỨC THÌ, không hỏi engine', goi.length === truocGoi && !!useStore.getState().segments[0].matNa?.chuoi);
  traLoi = () => ({ loi: 'Không mở được video: a.mp4' });
  useStore.getState().setSegmentMatNa('c2', NGUOI({}, null));
  await soi();
  const loi = S.useTachNguoi.getState().muc.c2;
  check('F7 · engine hỏng ⇒ mục «lỗi» mang câu của engine; phép soi sau KHÔNG tự hỏi lại', loi?.pha === 'loi' && loi.loi?.includes('a.mp4') === true &&
    (await soi(), goi.filter((g) => g.clipId === 'c2').length === 1));
  traLoi = (yc) => ({ chuoi: CHUOI({ batDau: yc.batDau, ketThuc: yc.ketThuc, key: 'bbbbbbbbbb' }) });
  S.thuLaiTachNguoi('c2');
  await soi();
  check('F8 · «Thử lại» ⇒ gỡ lỗi, hỏi lại, gắn chuỗi', goi.filter((g) => g.clipId === 'c2').length === 2 && !!useStore.getState().segments[1].matNa?.chuoi);
  // Gỡ ý định trong lúc đang chạy ⇒ huỷ lượt.
  const huy: string[] = [];
  S.setHuyTachNguoi((id) => huy.push(id));
  let tha: (() => void) | null = null;
  const chayCham = async (yc: YeuCauTachNguoi): Promise<KetQuaChay> => { await new Promise<void>((r) => { tha = r; }); return { chuoi: CHUOI({ batDau: yc.batDau, ketThuc: yc.ketThuc }) }; };
  useStore.getState().updateSegment('c2', { endTime: 4.8 });
  const dangChay = S.capNhatTachNguoi(useStore.getState().segments, chayCham, useStore.getState().datChuoiMatNaNguoi, () => '/nguon/a.mp4');
  await new Promise((r) => setTimeout(r, 0));
  const task = S.useTachNguoi.getState().muc.c2?.taskId;
  useStore.getState().setSegmentMatNa('c2', null);
  await S.capNhatTachNguoi(useStore.getState().segments, chay, useStore.getState().datChuoiMatNaNguoi, () => '/nguon/a.mp4');
  (tha as (() => void) | null)?.();
  await dangChay;
  check('F9 · gỡ ý định trong lúc đang tách ⇒ HUỶ lượt (không tiến trình rò), kết quả về muộn KHÔNG gắn vào clip',
    !!task && huy.includes(task) && !useStore.getState().segments[1].matNa);
  useStore.getState().setSegmentMatNa('c2', NGUOI({}, null));
  const p2 = S.capNhatTachNguoi(useStore.getState().segments, chayCham, useStore.getState().datChuoiMatNaNguoi, () => '/nguon/b.mp4');
  await new Promise((r) => setTimeout(r, 0));
  S.dungTachNguoi('c2');
  (tha as (() => void) | null)?.();
  await p2;
  check('F10 · «Dừng» ⇒ huỷ + mục «đã dừng»; kết quả lỡ về sau cú Dừng KHÔNG gắn (chỉ vào sổ phiên)',
    S.useTachNguoi.getState().muc.c2?.loi === 'dung' && !useStore.getState().segments[1].matNa?.chuoi);
  S.thuLaiTachNguoi('c2');
  await S.capNhatTachNguoi(useStore.getState().segments, chay, useStore.getState().datChuoiMatNaNguoi, () => '/nguon/b.mp4');
  check('F10b · «Thử lại» sau Dừng ⇒ gắn TỨC THÌ từ sổ phiên, không hỏi engine', !!useStore.getState().segments[1].matNa?.chuoi && goi.length === 4);
  S.setHuyTachNguoi(null);
  // Dự án không có «Người» nào ⇒ phép soi thoát ngay (đường của mọi cú kéo).
  S.quenHetTachNguoi();
  const nhieu = Array.from({ length: 500 }, (_, i) => ({ ...clip, id: `k${i}`, matNa: i % 2 ? { ...ELIP } : undefined })) as VideoSegment[];
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) await S.capNhatTachNguoi(nhieu, chay, () => undefined, () => '/x');
  const us = ((performance.now() - t0) / 200) * 1000;
  check(`F11 · 500 clip không «Người»: phép soi ${us.toFixed(1)} µs/lượt (chạy mỗi lần \`segments\` đổi — cả khi kéo)`, us < 200 && goi.length === 4);
  useStore.getState().clearAll();
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('G · BẢNG CLIP (React thật, jsdom)', async () => {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { useStore } = await import('../../src/cut/store/useStore');
  const S = await import('../../src/cut/store/tachNguoi');
  const { BangThuocTinhClip } = await import('../../src/cut/components/BangThuocTinhClip');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const nhip = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  const clip = { id: 'c1', startTime: 0.3, endTime: 2.3, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [] };
  useStore.getState().clearAll();
  useStore.setState({ segments: [{ ...clip, matNa: { ...ELIP, feather: 0.02 } }], selectedSegmentId: 'c1', undoStack: [], redoStack: [] } as never);
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(BangThuocTinhClip)); });
  await nhip();
  const nut = [...host.querySelectorAll('[data-clip-matna-hinh] button')];
  const nutNguoi = nut.find((b) => /Người|Person/.test(b.getAttribute('aria-label') ?? '')) as HTMLElement | undefined;
  check('G1 · ô thứ BẢY «Người (tự tách)» là glyph có tên đọc được (ô thứ tám «Vật» — HM-AI-15 — đứng SAU nó)', nut.length === 8 && !!nutNguoi && nutNguoi === nut[6] && !!nutNguoi.querySelector('svg') &&
    nutNguoi.getAttribute('title') === nutNguoi.getAttribute('aria-label'), nut.map((b) => b.getAttribute('aria-label')).join('·'));
  if (nutNguoi) await act(async () => { nutNguoi.click(); });
  await nhip();
  const m = useStore.getState().segments[0].matNa;
  check('G2 · bấm ⇒ `nguoi` (ý định, chưa chuỗi), feather về 0, MỘT bước undo', m?.hinh === 'nguoi' && !m.chuoi && m.feather === 0 && useStore.getState().undoStack.length === 1);
  check('G3 · ẩn ô vị trí/cỡ; còn Feather + Đảo; dòng trạng thái «chờ engine»',
    !host.querySelector('[data-clip-matna-x]') && !host.querySelector('[data-clip-matna-rong]') && !!host.querySelector('[data-clip-matna-feather]') &&
    host.querySelector('[data-clip-matna-nguoi]')?.getAttribute('data-clip-matna-nguoi') === 'cho');
  await act(async () => { S.useTachNguoi.setState({ muc: { c1: { pha: 'dang', taskId: 't', xong: 8, tong: 20 } } }); });
  const dang = host.querySelector('[data-clip-matna-nguoi="dang"]');
  check('G4 · đang tách ⇒ «Đang tách người… 40%» + nút Dừng', !!dang && /40%/.test(dang.textContent ?? '') && /Dừng|Stop/.test(dang.textContent ?? ''), dang?.textContent ?? '');
  await act(async () => { S.useTachNguoi.setState({ muc: { c1: { pha: 'loi', taskId: 't', xong: 0, tong: 0, loi: 'khongCoCo' } } }); });
  const loi = host.querySelector('[data-clip-matna-nguoi="loi"]');
  check('G5 · engine cũ ⇒ câu «cần cập nhật engine» + Thử lại', !!loi && /engine/.test(loi.textContent ?? '') && /Thử lại|Try again/.test(loi.textContent ?? ''), loi?.textContent ?? '');
  await act(async () => { S.useTachNguoi.setState({ muc: {} }); useStore.getState().datChuoiMatNaNguoi('c1', CHUOI()); });
  check('G6 · có chuỗi phủ đoạn ⇒ dòng «xong» (cách dùng + Đảo)', host.querySelector('[data-clip-matna-nguoi]')?.getAttribute('data-clip-matna-nguoi') === 'xong');
  await act(async () => { root.unmount(); });
  useStore.getState().clearAll();
});

console.log('');
if (failures.length > 0) {
  console.log(`✗ MẶT NẠ NGƯỜI: ${failures.length} phép trượt (${passed} đạt).`);
  process.exit(1);
}
console.log(`✓ Mặt nạ người — ${passed} phép: hợp đồng giờ · con dấu · lưu-mở · argv · render thật · khung xem · sổ tách · bảng clip.`);
process.exit(0);
