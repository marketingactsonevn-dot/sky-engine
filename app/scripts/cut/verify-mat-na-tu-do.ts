/**
 * GATE MẶT NẠ TỰ DO (BEZIER) CỦA CLIP — nối vào `npm run check:cut:matna` (HM-FC-24).
 *
 * LỜI HỨA: hình thứ năm `tuDo` của hệ mặt nạ clip (FC-4) — điểm neo + tay cầm, sửa trên khung xem — đi
 * MỘT phép raster (`rasterCheTuDo`, core/matNaTuDo.ts) cho cả khung xem lẫn file ra; mép mềm đo bằng
 * khoảng cách nên đều hai phía và không nuốt vật mảnh; bốn hình cũ và clip không mặt nạ không đổi một byte.
 *
 * TÁM KHỐI (mỗi khối nạp mô-đun của mình bằng `import()` động, nên trên MÃ CŨ khối nào thiếu mô-đun thì
 * ĐỎ riêng khối ấy thay vì sập cả gate — đếm được «mã gốc đỏ bao nhiêu phép»):
 *   A · HÌNH HỌC THUẦN — chuẩn hoá, rơi về elip, chèn điểm không đổi hình, xoá/đổi góc, dựng từ hình cũ.
 *   B · RASTER / MÉP MỀM — mép 50 % đúng chỗ ±1 px, 10–90 % đều hai phía ±1 px ở ba khổ; dải mép ≈ gblur
 *       σ = feather·H của bốn hình cũ; đảo; mép ngoài khung vẫn làm mềm pixel sát mép; đo thời gian.
 *   C · LƯU-MỞ — điểm sống qua vòng lưu-mở; lớp phủ mang `tuDo` bị bỏ lúc đọc.
 *   D · CON DẤU — dời điểm ⇒ đổi; hộp bao ⇒ không; bốn hình cũ: chuỗi y từng ký tự như trước.
 *   E · ARGV — thiếu PNG ⇒ argv trùng từng byte với «không mặt nạ»; có PNG ⇒ `-i` đứng sau B-roll, trước
 *       nhạc, chỉ số nhạc dời đúng một; chuỗi đứng sau màu, trước phụ đề.
 *   F · DỌN SÂN — `stagePlanMatNaTuDo`: điền PNG theo khổ CỦA CLIP (cả mảnh nhóm gộp); hỏng ⇒ mất mặt nạ +
 *       một câu + quay về copy; lô không có tự do ⇒ không đụng đĩa; lô dọn sân caption khi có tấm che.
 *   G · RENDER THẬT (sidecar) — số khung, pixel giữ hình trùng nguồn, dải mép theo công thức, sắc độ
 *       KHÔNG phai, IoU khung xem ↔ file ra ≥ 0,99 ở ba khổ, vạch 4 px (tâm ≥ 50 % ở mọi feather, gblur
 *       tụt dần), PNG lệch khổ vẫn khớp, seek giữa file.
 *   H · TAY NẮM + BẢNG (React thật trên jsdom) — «Tự do» dựng điểm từ hình đang có; kéo điểm/tay cầm,
 *       bấm đường chèn điểm, ⌥-bấm xoá, bấm đôi đổi góc, Esc huỷ, một bước undo mỗi cú.
 *   I · KHUNG XEM — `VeCheTuDo` tô CHÍNH tấm che của đường xuất (alpha = che, RGB đen) đúng khung.
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';

import type { MatNa } from '../../src/cut/core/matNa';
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
const vn = (x: number, so = 2): string => (Number.isFinite(x) ? x.toFixed(so).replace('.', ',') : '∞');
/** Khối sập (mã cũ thiếu mô-đun…) = MỘT phép đỏ mang tên khối, rồi gate đi tiếp. */
async function khoi(ten: string, fn: () => Promise<void>): Promise<void> {
  console.log(`\n─── ${ten}`);
  try {
    await fn();
  } catch (e) {
    check(`${ten} chạy được`, false, String((e as { stderr?: string }).stderr ?? (e as Error)?.message ?? e).slice(0, 300));
  }
}

const ELIP: MatNa = { hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.25, feather: 0 };
/** Chữ nhật tự do trục thẳng: mép THẬT biết chính xác ⇒ đo được mép 50 %/10 %/90 %. */
const hcnTuDo = (x0: number, y0: number, x1: number, y1: number, feather: number, dao = false): MatNa => ({
  hinh: 'tuDo', x: (x0 + x1) / 2, y: (y0 + y1) / 2, rong: (x1 - x0) / 2, cao: (y1 - y0) / 2, feather,
  ...(dao ? { dao: true } : {}),
  diem: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }],
});
const settings = async (): Promise<RenderSettings> => {
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  return { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/matna', mode: 'precise', encoder: 'h264', quality: 26 };
};

/** PNG RGBA 8-bit (lọc 0) — cùng dạng canvas `convertToBlob` ghi: R = G = B = che, A = 255. */
function pngXam(che: Uint8ClampedArray, w: number, h: number): Buffer {
  const hang = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    hang[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 4 + 1) + 1 + x * 4;
      hang[o] = hang[o + 1] = hang[o + 2] = che[y * w + x];
      hang[o + 3] = 255;
    }
  }
  const khuc = (loai: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(loai, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), khuc('IHDR', ihdr), khuc('IDAT', deflateSync(hang)), khuc('IEND', Buffer.alloc(0))]);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('A · HÌNH HỌC THUẦN', async () => {
  const { matNaCuaClip } = await import('../../src/cut/core/matNa');
  const T = await import('../../src/cut/core/matNaTuDo');
  const bon = T.diemTuHinh({ hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.25 });
  const m = matNaCuaClip({ ...ELIP, hinh: 'tuDo', diem: bon });
  check('A1 · `tuDo` + 4 điểm ⇒ giữ hình `tuDo`, đủ 4 điểm', m?.hinh === 'tuDo' && m.diem?.length === 4, `${m?.hinh} · ${m?.diem?.length}`);
  const hai = matNaCuaClip({ ...ELIP, hinh: 'tuDo', diem: bon.slice(0, 2) });
  check('A2 · `tuDo` < 3 điểm ⇒ rơi về elip CÙNG hộp (không ném, không nuốt im)', hai?.hinh === 'elip' && hai.rong === 0.3 && !hai.diem, JSON.stringify(hai));
  const rac = matNaCuaClip({ ...ELIP, hinh: 'tuDo', diem: [{ x: 5, y: 0 }, { x: 'a', y: 1 }, { x: 0.2, y: NaN }, { x: 0.1, y: 0.9, raX: 9 }, { x: 0.9, y: 0.9 }] } as never);
  check('A3 · điểm rác bị bỏ, số ngoài miền bị kẹp (neo −1…2, tay ±2)', rac?.hinh === 'tuDo' && rac.diem?.length === 3 && rac.diem[0].x === 2 && rac.diem[1].raX === 2,
    JSON.stringify(rac?.diem));
  const nhieu = matNaCuaClip({ ...ELIP, hinh: 'tuDo', diem: Array.from({ length: 500 }, (_, i) => ({ x: Math.cos(i) / 3 + 0.5, y: Math.sin(i) / 3 + 0.5 })) });
  check(`A4 · trần ${T.SO_DIEM_TOI_DA} điểm (file sửa tay 500 điểm)`, nhieu?.diem?.length === T.SO_DIEM_TOI_DA, String(nhieu?.diem?.length));
  const a = T.rasterMatNaTuDo({ diem: bon, feather: 0 }, 400, 300);
  const chen = T.chenDiemTuDo(bon, 1, 0.37);
  const b = T.rasterMatNaTuDo({ diem: chen, feather: 0 }, 400, 300);
  let lech = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) lech++;
  check('A5 · chèn điểm (de Casteljau) KHÔNG đổi hình: 0 px lệch ở 400×300, thêm đúng 1 điểm', lech === 0 && chen.length === 5, `${lech} px lệch · ${chen.length} điểm`);
  check('A6 · xoá điểm: 5 ⇒ 4; còn 3 thì từ chối', T.xoaDiemTuDo(chen, 2).length === 4 && T.xoaDiemTuDo(bon.slice(0, 3), 0).length === 3);
  const goc = T.doiGocTuDo(bon, 0);
  const muot = T.doiGocTuDo(goc, 0);
  check('A7 · bấm đôi: điểm mượt ⇒ góc nhọn (không tay cầm) ⇒ mượt lại (hai tay cầm thẳng hàng)',
    !goc[0].raX && !goc[0].vaoX && !!muot[0].raX && Math.abs((muot[0].raY ?? 0) * (muot[0].vaoX ?? 0) - (muot[0].raX ?? 0) * (muot[0].vaoY ?? 0)) < 1e-12);
  // Elip Bezier (KAPPA) ↔ elip giải tích: IoU trên lưới 1000×1000.
  const N = 1000;
  const r = T.rasterMatNaTuDo({ diem: T.diemTuHinh({ hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.3 }), feather: 0 }, N, N);
  let giao = 0, hop = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const trong = ((x + 0.5) / N - 0.5) ** 2 + ((y + 0.5) / N - 0.5) ** 2 <= 0.09;
    const co = r[y * N + x] > 127;
    if (trong && co) giao++;
    if (trong || co) hop++;
  }
  check('A8 · đổi elip ⇒ tự do: bốn điểm Bezier trùng elip giải tích (IoU ≥ 0,999) — mặt nạ không nhảy', giao / hop >= 0.999, `IoU ${vn(giao / hop, 5)}`);
  const hcn = T.rasterMatNaTuDo({ diem: T.diemTuHinh({ hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 0.25, cao: 0.25 }), feather: 0 }, 400, 400);
  let dem = 0;
  for (let i = 0; i < hcn.length; i++) if (hcn[i] === 255) dem++;
  check('A9 · đổi chữ nhật ⇒ tự do: đúng 200×200 px trong (tâm pixel, mép nửa mở)', dem === 200 * 200, String(dem));
  const hb = T.hopBaoTuDo(bon);
  check('A10 · hộp bao đi theo điểm (bản app cũ mở ra elip ĐÚNG chỗ)',
    Math.abs(hb.x - 0.5) < 1e-9 && Math.abs(hb.y - 0.5) < 1e-9 && Math.abs(hb.rong - 0.3) < 1e-9 && Math.abs(hb.cao - 0.25) < 1e-9, JSON.stringify(hb));
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('B · RASTER / MÉP MỀM', async () => {
  const T = await import('../../src/cut/core/matNaTuDo');
  /** Dò mép theo một hàng ngang: vị trí (px, tâm pixel) nơi alpha cắt qua `muc`, nội suy tuyến tính. */
  const cat = (a: Uint8ClampedArray, w: number, y: number, x0: number, x1: number, muc: number): number => {
    const buoc = x1 > x0 ? 1 : -1;
    for (let x = x0; x !== x1; x += buoc) {
      const v0 = a[y * w + x], v1 = a[y * w + x + buoc];
      if ((v0 - muc) * (v1 - muc) <= 0 && v0 !== v1) return x + 0.5 + (buoc * (v0 - muc)) / (v0 - v1);
    }
    return NaN;
  };
  for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]] as const) {
    const f = 0.02;
    const m = hcnTuDo(0.25, 0.3, 0.75, 0.7, f);
    const a = T.rasterMatNaTuDo(m, w, h);
    const y = Math.floor(h / 2);
    const mepPhai = 0.75 * w, mepTrai = 0.25 * w;
    const p50 = cat(a, w, y, Math.floor(w / 2), w - 1, 127.5), p10 = cat(a, w, y, Math.floor(w / 2), w - 1, 25.5), p90 = cat(a, w, y, Math.floor(w / 2), w - 1, 229.5);
    const t50 = cat(a, w, y, Math.floor(w / 2), 0, 127.5);
    const deu = Math.abs((p10 - p50) - (p50 - p90));
    check(`B1 · ${w}×${h}: mép 50 % đúng mép thật ±1 px (phải ${vn(p50 - mepPhai)} · trái ${vn(t50 - mepTrai)}), 10–90 % đều hai phía ±1 px (lệch ${vn(deu)})`,
      Math.abs(p50 - mepPhai) <= 1 && Math.abs(t50 - mepTrai) <= 1 && deu <= 1);
    const sigma = f * h;
    const rong = p10 - p90;
    check(`B2 · ${w}×${h}: dải 10–90 % = ${vn(rong, 1)} px ≈ gblur σ=${vn(sigma, 1)} (2,56σ = ${vn(2.563 * sigma, 1)}) ±5 % — cùng cảm giác núm Feather với bốn hình cũ`,
      Math.abs(rong / (2.563 * sigma) - 1) <= 0.05);
  }
  const nho = T.rasterMatNaTuDo(hcnTuDo(0.25, 0.3, 0.75, 0.7, 0.02), 480, 270);
  const lon = T.rasterMatNaTuDo(hcnTuDo(0.25, 0.3, 0.75, 0.7, 0.02), 1920, 1080);
  let maxLech = 0;
  for (let x = 240; x < 480; x++) maxLech = Math.max(maxLech, Math.abs(nho[135 * 480 + x] - lon[540 * 1920 + x * 4 + 2]));
  check('B3 · feather theo TỈ LỆ chiều cao: hàng giữa 480×270 ≈ 1920×1080 lấy mẫu lại (≤ 12/255)', maxLech <= 12, `${maxLech}/255`);
  const t = T.rasterMatNaTuDo(hcnTuDo(0.2, 0.2, 0.6, 0.8, 0.03), 320, 240);
  const d = T.rasterMatNaTuDo(hcnTuDo(0.2, 0.2, 0.6, 0.8, 0.03, true), 320, 240);
  let tong = true;
  for (let i = 0; i < t.length; i++) if (t[i] + d[i] !== 255) { tong = false; break; }
  check('B4 · ĐẢO: alpha + alpha đảo = 255 ở mọi pixel', tong);
  const sac = T.rasterMatNaTuDo(hcnTuDo(0.2, 0.2, 0.6, 0.8, 0), 320, 240);
  check('B5 · feather 0 ⇒ chỉ 0 và 255 (không dải mép)', sac.every((v) => v === 0 || v === 255));
  /* Mép TRÁI nằm NGOÀI khung 2 px: pixel cột 0 cách mép thật 2,5 px ⇒ alpha = smoothstep(0,5 + 2,5/(2R)). */
  const W = 1920, H = 1080, f = 0.02, R = T.HE_SO_DAI_MEP * f * H;
  const ngoai = T.rasterMatNaTuDo(hcnTuDo(-2 / W, 0.2, 0.6, 0.8, f), W, H);
  const u = 0.5 + 2.5 / (2 * R);
  const kyVong = 255 * u * u * (3 - 2 * u);
  const cot0 = ngoai[540 * W];
  check(`B6 · mép nằm NGOÀI khung vẫn làm mềm pixel sát mép: cột 0 = ${cot0} ≈ ${vn(kyVong, 0)} (±3) — không «vành khung sáng rực»`,
    Math.abs(cot0 - kyVong) <= 3);
  const tg = (fn: () => void, lan = 5) => { const ds: number[] = []; for (let i = 0; i < lan; i++) { const t0 = performance.now(); fn(); ds.push(performance.now() - t0); } return ds.sort((x, y) => x - y)[Math.floor(lan / 2)]; };
  const diem = T.diemTuHinh({ hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.25 });
  const t1080 = tg(() => T.rasterMatNaTuDo({ diem, feather: 0.02 }, 1920, 1080), 3);
  const tXem = tg(() => T.rasterMatNaTuDo({ diem, feather: 0.02 }, 768, 432));
  check(`B7 · thời gian (trung vị): tấm che 1920×1080 ${vn(t1080, 1)} ms (một lần/clip lúc dọn sân, trần 600) · khung xem 768×432 ${vn(tXem, 1)} ms (một lần/nhịp kéo, trần 40)`,
    t1080 < 600 && tXem < 40);
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('C · LƯU-MỞ', async () => {
  const { useStore } = await import('../../src/cut/store/useStore');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const T = await import('../../src/cut/core/matNaTuDo');
  const diem = T.chenDiemTuDo(T.diemTuHinh({ hinh: 'elip', x: 0.4, y: 0.5, rong: 0.2, cao: 0.3 }), 0, 0.3);
  const clip = { id: 'c1', startTime: 0, endTime: 2, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [] };
  useStore.getState().clearAll();
  useStore.setState({
    segments: [{ ...clip, matNa: { hinh: 'tuDo', x: 0.4, y: 0.5, rong: 0.2, cao: 0.3, feather: 0.03, dao: true, diem } }],
    overlays: [
      { id: 'o1', type: 'image', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1, sourcePath: '/tmp/a.png', matNa: { hinh: 'tuDo', x: 0.5, y: 0.5, rong: 0.3, cao: 0.3, feather: 0, diem } },
      { id: 'o2', type: 'image', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1, sourcePath: '/tmp/b.png', matNa: { ...ELIP } },
    ],
  } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  const m = doc.segments[0].matNa;
  check('C1 · mặt nạ tự do sống qua lưu-mở: hình, feather, đảo, ĐỦ 5 điểm từng số', m?.hinh === 'tuDo' && m.feather === 0.03 && m.dao === true &&
    JSON.stringify(m.diem) === JSON.stringify(diem), JSON.stringify(m).slice(0, 120));
  check('C2 · lớp PHỦ mang `tuDo` sống qua lưu-mở đủ điểm Bezier; lớp phủ elip giữ nguyên',
    doc.overlays.find((o) => o.id === 'o1')?.matNa?.hinh === 'tuDo' &&
    JSON.stringify(doc.overlays.find((o) => o.id === 'o1')?.matNa?.diem) === JSON.stringify(diem) &&
    doc.overlays.find((o) => o.id === 'o2')?.matNa?.hinh === 'elip');
  useStore.getState().clearAll();
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('D · CON DẤU', async () => {
  const { digestMatNa } = await import('../../src/cut/core/matNa');
  const { segmentFingerprint } = await import('../../src/cut/core/fingerprint');
  const T = await import('../../src/cut/core/matNaTuDo');
  const s = await settings();
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c1', startTime: 0, endTime: 2, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them }) as VideoSegment;
  const dau = (seg: VideoSegment) => segmentFingerprint(seg, undefined, { overlays: '', music: '' }, s);
  const diem = T.diemTuHinh({ hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.25 });
  const tuDo: MatNa = { ...ELIP, hinh: 'tuDo', diem };
  const dich = diem.map((p, i) => (i === 2 ? { ...p, x: p.x + 0.001 } : p));
  check('D1 · thêm mặt nạ tự do ⇒ con dấu đổi', dau(clip()) !== dau(clip({ matNa: tuDo })));
  check('D2 · dời MỘT điểm 0,001 ⇒ con dấu đổi', dau(clip({ matNa: tuDo })) !== dau(clip({ matNa: { ...tuDo, diem: dich } })));
  check('D3 · chỉ hộp bao x/y/rộng/cao đổi (không đổi một pixel) ⇒ con dấu Y NGUYÊN',
    dau(clip({ matNa: tuDo })) === dau(clip({ matNa: { ...tuDo, x: 0.1, rong: 0.05 } })));
  check('D4 · đảo / feather ⇒ con dấu đổi', dau(clip({ matNa: tuDo })) !== dau(clip({ matNa: { ...tuDo, dao: true } })) &&
    dau(clip({ matNa: tuDo })) !== dau(clip({ matNa: { ...tuDo, feather: 0.01 } })));
  /* IDENTITY: chuỗi của bốn hình cũ viết TAY ở đây theo công thức trước HM-FC-24 — không so với chính hàm. */
  const cu = [
    [ELIP, 'elip:0.5000,0.5000,0.3000,0.2500,0.0000,0.0000'],
    [{ ...ELIP, hinh: 'boGoc', boGoc: 0.4, feather: 0.03, dao: true }, 'boGoc:0.5000,0.5000,0.3000,0.2500,0.4000,0.0300,dao'],
    [{ ...ELIP, hinh: 'tuyenTinh', x: 0.3 }, 'tuyenTinh:0.3000,0.5000,0.3000,0.2500,0.0000,0.0000'],
  ] as const;
  check('D5 · bốn hình cũ: chuỗi con dấu y TỪNG KÝ TỰ như trước (clip cũ không stale oan)', cu.every(([m, k]) => digestMatNa(m as MatNa) === k),
    cu.map(([m]) => digestMatNa(m as MatNa)).join(' | '));
  check('D6 · clip không mặt nạ ⇒ ô rỗng', digestMatNa(undefined) === '');
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('E · ARGV', async () => {
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const T = await import('../../src/cut/core/matNaTuDo');
  const s = await settings();
  const tuDo: MatNa = { ...ELIP, hinh: 'tuDo', diem: T.diemTuHinh(ELIP) };
  const argv = (addIns: object) => buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 2, mode: 'precise', settings: s, probe: null, addIns: addIns as never });
  const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1] ?? '';
  check('E1 · tự do CHƯA có PNG (đường script / bản web) ⇒ argv trùng TỪNG BYTE với clip không mặt nạ',
    JSON.stringify(argv({ matNa: tuDo })) === JSON.stringify(argv({})));
  const broll = { path: '/tmp/b.mp4', startSec: 0, endSec: 2, positionX: 50, positionY: 50, heightPercent: 50, opacity: 1 };
  const nhac = { path: '/tmp/m.mp3', startSec: 0, endSec: 2, volume: 1 };
  const coPng = argv({ matNa: { ...tuDo, pngPath: '/tmp/che.png' }, videos: [broll], music: [nhac] });
  const khongPng = argv({ videos: [broll], music: [nhac] });
  const iPng = coPng.indexOf('/tmp/che.png'), iB = coPng.indexOf('/tmp/b.mp4'), iM = coPng.indexOf('/tmp/m.mp3');
  check('E2 · `-i` tấm che đứng SAU B-roll, TRƯỚC nhạc', iB > 0 && iPng > iB && iM > iPng && coPng[iPng - 1] === '-i', `${iB} < ${iPng} < ${iM}`);
  check('E3 · chuỗi đọc đúng chỉ số của tấm che: `[2:v]format=gray` (nguồn 0 · B-roll 1 · che 2)', fc(coPng).includes('[2:v]format=gray[mn_p]'), fc(coPng).slice(0, 200));
  check('E4 · nhạc dời ĐÚNG một chỉ số (`[3:a]` thay `[2:a]`), không chỗ nào khác của chuỗi tiếng đổi',
    fc(coPng).includes('[3:a]') && !fc(coPng).includes('[2:a]') && fc(khongPng).includes('[2:a]') &&
    fc(coPng).slice(fc(coPng).indexOf('[3:a]')) === fc(khongPng).slice(fc(khongPng).indexOf('[2:a]')).replace('[2:a]', '[3:a]'));
  const sauMau = fc(argv({ chinhMau: { phoiSang: 20 }, matNa: { ...tuDo, pngPath: '/tmp/che.png' }, phuDe: { soCue: 1, assPath: '/tmp/a.ass' } }));
  const iMau = sauMau.indexOf('[vmau]'), iMn = sauMau.indexOf('mn_phu'), iAss = sauMau.indexOf('ass=');
  check('E5 · thứ tự chuỗi lọc: màu → MẶT NẠ TỰ DO → phụ đề (cùng chỗ bốn hình cũ)', iMau >= 0 && iMn > iMau && iAss > iMn, `${iMau} → ${iMn} → ${iAss}`);
  const cu = fc(argv({ matNa: { ...ELIP, pngPath: '/tmp/che.png' } }));
  check('E6 · bốn hình cũ KHÔNG đọc `pngPath` (không `-i`, tấm che `geq`) — CÙNG chuỗi ghép với tự do',
    !argv({ matNa: { ...ELIP, pngPath: '/tmp/che.png' } }).includes('/tmp/che.png') && cu.includes("geq=lum='") &&
    cu.slice(cu.lastIndexOf('[mn_d2]')) === fc(argv({ matNa: { ...tuDo, pngPath: '/tmp/che.png' } })).slice(fc(argv({ matNa: { ...tuDo, pngPath: '/tmp/che.png' } })).lastIndexOf('[mn_d2]')));
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('F · DỌN SÂN', async () => {
  const M = await import('../../src/cut/services/mediaExportService');
  const S = await import('../../src/cut/services/matNaTuDoStage');
  const T = await import('../../src/cut/core/matNaTuDo');
  const tuDo: MatNa = { ...ELIP, hinh: 'tuDo', diem: T.diemTuHinh(ELIP) };
  const probe = (w: number, h: number) => ({ durationSec: 10, sizeBytes: 1, formatName: 'mov', bitrateBps: 0, streams: [], video: { index: 0, codecType: 'video', codecName: 'h264', width: w, height: h } }) as ProbeResult;
  const muc = (id: string, addIns: object | null, p: ProbeResult | null, mode: 'copy' | 'precise' = 'precise', them: object = {}) =>
    ({ segmentId: id, tag: id, start: 0, end: 2, durationSec: 2, fileName: `${id}.mp4`, mode, addIns, addInCount: addIns ? 1 : 0, addInNotes: [], probe: p, ...them }) as never;
  const plan = {
    items: [
      muc('A', { matNa: tuDo }, probe(3840, 2160)),
      muc('B', { matNa: ELIP }, probe(1920, 1080)),
      muc('G', null, null, 'precise', { pieces: [{ segmentId: 'g1', start: 0, end: 1, mode: 'precise', addIns: { matNa: tuDo }, probe: probe(1080, 1920) }, { segmentId: 'g2', start: 1, end: 2, mode: 'copy', addIns: null }] }),
    ],
    excluded: [], copyCount: 0, reencodeCount: 3, addInClipCount: 3, addInNotes: [], totalSeconds: 6,
  } as never as Parameters<typeof M.stagePlanMatNaTuDo>[0];
  const goi: string[] = [];
  const staged = await M.stagePlanMatNaTuDo(plan, new Map(), 'copy', null, async (m, p) => { const k = S.khoTamChe(p); goi.push(`${m.hinh}@${k.w}x${k.h}`); return `/tmp/che-${goi.length}.png`; });
  const it = (plan as never as { items: { addIns: { matNa?: { pngPath?: string } } | null; pieces?: { addIns: { matNa?: { pngPath?: string } } | null }[] }[] }).items;
  check('F1 · clip tự do nhận `matNa.pngPath`, vẽ ở khổ CỦA CHÍNH clip (3840×2160)', it[0].addIns?.matNa?.pngPath === '/tmp/che-1.png' && goi[0] === 'tuDo@3840x2160', goi.join(' · '));
  check('F2 · clip elip KHÔNG đi qua dọn sân (không PNG)', !it[1].addIns?.matNa?.pngPath && goi.length === 2);
  check('F3 · mảnh nhóm gộp cũng nhận PNG, vẽ theo `piece.probe` (1080×1920)', it[2].pieces?.[0].addIns?.matNa?.pngPath === '/tmp/che-2.png' && goi[1] === 'tuDo@1080x1920');
  check('F4 · có ít nhất một tấm che ⇒ trả `true` (người gọi dọn sân caption cuối lô)', staged === true);
  const plan2 = { items: [muc('X', { matNa: tuDo }, probe(640, 360))], excluded: [], copyCount: 0, reencodeCount: 1, addInClipCount: 1, addInNotes: [], totalSeconds: 2 } as never as Parameters<typeof M.stagePlanMatNaTuDo>[0];
  const st2 = await M.stagePlanMatNaTuDo(plan2, new Map(), 'copy', null, async () => { throw new Error('đĩa đầy'); });
  const x = (plan2 as never as { items: { addIns: unknown; mode: string; addInNotes: string[] }[]; copyCount: number }).items[0];
  check('F5 · vẽ/ghi hỏng ⇒ clip MẤT mặt nạ, một câu mang tên clip + lý do, quay về `-c copy`, số đếm lô tính lại',
    x.addIns === null && x.mode === 'copy' && x.addInNotes.some((n) => n.includes('X') && n.includes('đĩa đầy')) && (plan2 as never as { copyCount: number }).copyCount === 1 && st2 === false,
    `${JSON.stringify(x.addIns)} · ${x.mode} · ${x.addInNotes.join(' / ')}`);
  let dung = 0;
  const plan3 = { items: [muc('Y', { matNa: ELIP }, null)], excluded: [], copyCount: 0, reencodeCount: 1, addInClipCount: 1, addInNotes: [], totalSeconds: 2 } as never as Parameters<typeof M.stagePlanMatNaTuDo>[0];
  const st3 = await M.stagePlanMatNaTuDo(plan3, new Map(), 'copy', null, async () => { dung++; return ''; });
  check('F6 · lô không có mặt nạ tự do ⇒ không chạm đĩa, trả `false`', dung === 0 && st3 === false);
  check('F7 · khổ tấm che: probe 8192×4320 ⇒ co về trần 4096×2160; probe vắng ⇒ 1920×1080',
    JSON.stringify(S.khoTamChe(probe(8192, 4320))) === JSON.stringify({ w: 4096, h: 2160 }) && JSON.stringify(S.khoTamChe(null)) === JSON.stringify({ w: 1920, h: 1080 }));
  const nguon = readFileSync(join(APP, 'src/cut/services/mediaExportService.ts'), 'utf8');
  check('F8 · `runBulkExport` gọi dọn sân tấm che TRƯỚC `onPlan` và dọn sân caption khi có tấm che',
    /stagedMatNa = await stagePlanMatNaTuDo\([^)]*\);[\s\S]*request\.onPlan\?\.\(plan\)/.test(nguon) && nguon.includes('if (stagedCaptions || stagedMatNa) await clearStagedCaptions()'));
  // F9 · mặt nạ tự do (`tuDo`) trên lớp điều chỉnh & ảnh overlay đi qua dọn sân + sinh -i đúng trong argv
  {
    const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
    const planLop = {
      items: [
        muc('L', {
          dieuChinh: [{ startSec: 0, endSec: 2, opacity: 1, mau: { phoiSang: 20 }, matNa: tuDo }],
          images: [{ path: '/tmp/logo.png', startSec: 0, endSec: 2, positionX: 50, positionY: 50, opacity: 1, matNa: tuDo }],
        }, probe(1280, 720)),
      ],
      excluded: [], copyCount: 0, reencodeCount: 1, addInClipCount: 1, addInNotes: [], totalSeconds: 2,
    } as never as Parameters<typeof M.stagePlanMatNaTuDo>[0];
    const goiLop: string[] = [];
    const stLop = await M.stagePlanMatNaTuDo(
      planLop,
      new Map(),
      'precise',
      null,
      async () => '/tmp/unused.png',
      async (m, p) => { const k = S.khoTamChe(p); goiLop.push(`${m.hinh}@${k.w}x${k.h}`); return `/tmp/lop-${goiLop.length}.png`; },
    );
    const add = (planLop as never as { items: { addIns: { dieuChinh: { matNa?: { pngPath?: string } }[]; images: { matNa?: { pngPath?: string } }[] } }[] }).items[0].addIns;
    const argv = buildCutArgs({
      inputPath: '/tmp/in.mp4',
      outputPath: '/tmp/out.mp4',
      start: 0,
      end: 2,
      mode: 'precise',
      settings: await settings(),
      addIns: add as never,
    });
    const fc = argv[argv.indexOf('-filter_complex') + 1] ?? '';
    check('F9 · mặt nạ tự do trên lớp điều chỉnh & ảnh overlay nhận pngPath và đi nhánh scale=rw:rh (không rơi vào geq chữ nhật)',
      stLop === true &&
      add.dieuChinh[0].matNa?.pngPath === '/tmp/lop-1.png' &&
      add.images[0].matNa?.pngPath === '/tmp/lop-2.png' &&
      argv.includes('/tmp/lop-1.png') &&
      argv.includes('/tmp/lop-2.png') &&
      fc.includes('[dcMask0_mp][dcMask0_r1]scale=rw:rh') &&
      fc.includes('[imgmask0_mp][imgmask0_r1]scale=rw:rh') &&
      !fc.includes('geq=lum='),
      `${goiLop.join(', ')} · fc=${fc.slice(0, 180)}`);
  }
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('G · RENDER THẬT (sidecar ffmpeg)', async () => {
  if (!existsSync(FFMPEG)) { console.log('  ⊘ bỏ qua (không có sidecar ffmpeg)'); return; }
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const T = await import('../../src/cut/core/matNaTuDo');
  const { CANH_TRAN_XEM } = await import('../../src/cut/components/veCheTuDo');
  const s = await settings();
  const work = mkdtempSync(join(tmpdir(), 'sky-matna-tudo-'));
  try {
    const nguon = async (ten: string, w: number, h: number, mau: string, giay = 1) => {
      const f = join(work, `${ten}.mp4`);
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `${mau}:s=${w}x${h}:r=30:d=${giay}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv420p', f]);
      return f;
    };
    /** Chạy argv production, lấy khung RGB ngay sau filtergraph (bỏ phần mã hoá của argv). */
    const khung = async (src: string, w: number, h: number, addIns: object, start = 0, end = 1, soKhung = 0): Promise<Buffer> => {
      /* Probe THẬT của nguồn (khổ + nhịp) như đường app — gblur của bốn hình cũ tính σ theo `probe.height`;
         thiếu probe nó rơi về 1920 và phép so vạch 4 px sẽ không công bằng. */
      const probe = { durationSec: 3, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [], video: { index: 0, codecType: 'video', codecName: 'h264', width: w, height: h, fps: 30 } } as ProbeResult;
      const a = buildCutArgs({ inputPath: src, outputPath: join(work, 'x.mp4'), start, end, mode: 'precise', settings: s, probe, addIns: addIns as never });
      const iFc = a.indexOf('-filter_complex');
      if (iFc < 0) {
        // Không add-in nào ⇒ không filtergraph: khung đối chiếu là khung GIẢI MÃ của nguồn.
        const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', src, ...(soKhung ? ['-frames:v', String(soKhung)] : []), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer', maxBuffer: 1 << 30, timeout: 120_000 });
        return stdout as unknown as Buffer;
      }
      const ra = ['-y', '-hide_banner', '-loglevel', 'error'];
      // Giữ nguyên các cờ THỜI GIAN của argv production (`-ss` · `-i` · `-t` · `-copyts`): bỏ `-t` là bỏ
      // cái chặn duy nhất của một chuỗi có `loop=-1` (bốn hình cũ) — ffmpeg sẽ chạy mãi.
      for (let i = 0; i < iFc; i++) {
        if (a[i] === '-i' || a[i] === '-ss' || a[i] === '-t') ra.push(a[i], a[i + 1]);
        if (a[i] === '-copyts') ra.push('-copyts');
      }
      const map = a[a.indexOf('-map') + 1];
      ra.push('-filter_complex', a[iFc + 1], '-map', map, ...(a.includes('-to') ? ['-to', a[a.indexOf('-to') + 1]] : []), ...(soKhung ? ['-frames:v', String(soKhung)] : []), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-');
      const { stdout } = await run(FFMPEG, ra, { encoding: 'buffer', maxBuffer: 1 << 30, timeout: 120_000 });
      return stdout as unknown as Buffer;
    };
    const cheFile = (m: MatNa, w: number, h: number, ten = 'che') => {
      const f = join(work, `${ten}-${w}x${h}.png`);
      writeFileSync(f, pngXam(T.rasterCheTuDo(m, w, h), w, h));
      return f;
    };
    const W = 320, H = 240, SO = W * H * 3;
    const trang = await nguon('trang', W, H, 'color=c=white');
    const m = hcnTuDo(0.2, 0.25, 0.7, 0.75, 0.03);
    const png = cheFile(m, W, H);
    const ra = await khung(trang, W, H, { matNa: { ...m, pngPath: png } });
    check(`G1 · số khung ra = số khung vào (30) — tấm che tĩnh không đẻ/nuốt khung`, ra.length === SO * 30, `${ra.length / SO} khung`);
    /* Tấm che đã biết ⇒ công thức: Y = a·235 + (1 − a)·16 (dải hẹp), đọc về RGB ⇒ ≈ a·255. */
    const giu = T.rasterMatNaTuDo(m, W, H);
    let maxL = 0;
    for (let k = 0; k < 30; k += 29) for (let i = 0; i < W * H; i++) maxL = Math.max(maxL, Math.abs(ra[k * SO + i * 3 + 1] - giu[i]));
    check(`G2 · mọi pixel (cả dải mép) = alpha giữ × trắng ±3 ở khung đầu và khung cuối (lệch tối đa ${maxL})`, maxL <= 3);
    const khongMn = await khung(trang, W, H, {}, 0, 1, 1);
    let trongLech = 0;
    for (let i = 0; i < W * H; i++) if (giu[i] === 255) trongLech = Math.max(trongLech, Math.abs(ra[i * 3] - khongMn[i * 3]));
    check(`G3 · vùng giữ trọn (alpha 255) trùng khung KHÔNG mặt nạ (lệch ${trongLech})`, trongLech <= 1);
    /* SẮC ĐỘ — nguồn ĐỎ: trong mặt nạ phải còn đỏ. Trước 24/09 bốn hình cũ (`maskedmerge` với Cb = Cr = 128)
       ra 165·37·37 ở chính phép này; nay chung chuỗi ghép nên elip in ra cùng số (canh ở `verify-mat-na.ts`). */
    const do_ = await nguon('do', W, H, 'color=c=red');
    const raDo = await khung(do_, W, H, { matNa: { ...m, pngPath: cheFile(m, W, H, 'che-do') } }, 0, 1, 1);
    const tam = ((H / 2) * W + W * 0.45) * 3;
    const elipDo = await khung(do_, W, H, { matNa: { ...ELIP, feather: 0 } }, 0, 1, 1);
    const tamE = ((H / 2) * W + W / 2) * 3;
    check(`G4 · SẮC ĐỘ giữ nguyên trong mặt nạ tự do: đỏ ${raDo[tam]}·${raDo[tam + 1]}·${raDo[tam + 2]} (elip cùng nguồn: ${elipDo[tamE]}·${elipDo[tamE + 1]}·${elipDo[tamE + 2]})`,
      raDo[tam] >= 240 && raDo[tam + 1] <= 12 && raDo[tam + 2] <= 12);
    /* IoU khung xem ↔ file ra ở ba khổ: khung xem vẽ tấm che ở ≤ 768 px (VeCheTuDo) rồi phóng lên. */
    const hinh = T.chenDiemTuDo(T.doiGocTuDo(T.diemTuHinh({ hinh: 'elip', x: 0.48, y: 0.52, rong: 0.3, cao: 0.28 }), 1), 2, 0.4);
    for (const [w, h] of [[1280, 720], [720, 1280], [960, 960]] as const) {
      const mm: MatNa = { ...ELIP, hinh: 'tuDo', feather: 0.015, diem: hinh.map((p, i) => (i === 3 ? { ...p, x: p.x - 0.12 } : p)) };
      const src = await nguon(`t${w}`, w, h, 'color=c=white', 0.1);
      const out = await khung(src, w, h, { matNa: { ...mm, pngPath: cheFile(mm, w, h) } }, 0, 0.1, 1);
      const co = Math.min(1, CANH_TRAN_XEM / Math.max(w, h));
      const pw = Math.round(w * co), ph = Math.round(h * co);
      const xem = T.rasterCheTuDo(mm, pw, ph);
      let giao = 0, hop = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const f = out[(y * w + x) * 3 + 1] > 127.5;
        const v = xem[Math.min(ph - 1, Math.floor(((y + 0.5) * ph) / h)) * pw + Math.min(pw - 1, Math.floor(((x + 0.5) * pw) / w))] < 127.5;
        if (f && v) giao++;
        if (f || v) hop++;
      }
      check(`G5 · IoU khung xem (${pw}×${ph}) ↔ file ra (${w}×${h}) = ${vn(giao / hop, 4)} ≥ 0,99`, giao / hop >= 0.99);
    }
    /* Vạch 4 px (tóc, mép voan). Đặc tả dự đoán gblur của bốn hình cũ «làm mất» vạch; ĐO THẬT: `gblur` của
       ffmpeg (IIR một bước — nhân nhọn đỉnh hơn Gauss) còn giữ khá nhiều ở feather thường. Bất biến thật của
       phép khoảng cách: tâm MỌI vật nằm trong mặt nạ có alpha ≥ 50 % dù feather lớn tới đâu (d ≤ 0 ⇒ u ≥ ½),
       còn gblur tụt dần theo feather. Hai mức feather, ghi cả độ lớn. */
    const W2 = 1920, H2 = 1080;
    const src2 = await nguon('t1080', W2, H2, 'color=c=white', 0.1);
    const dinh = (b: Buffer) => { let mx = 0; for (let x = W2 / 2 - 20; x < W2 / 2 + 20; x++) mx = Math.max(mx, b[((H2 / 2) * W2 + x) * 3 + 1]); return mx / 255; };
    const soVach: string[] = [];
    let batBien = true, gblurTut = true, truoc = 1;
    for (const f of [0.02, 0.08]) {
      const vachTuDo = hcnTuDo(0.5 - 2 / W2, 0.2, 0.5 + 2 / W2, 0.8, f);
      const o1 = await khung(src2, W2, H2, { matNa: { ...vachTuDo, pngPath: cheFile(vachTuDo, W2, H2, `vach${f}`) } }, 0, 0.1, 1);
      const o2 = await khung(src2, W2, H2, { matNa: { hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 2 / W2, cao: 0.3, feather: f } }, 0, 0.1, 1);
      soVach.push(`feather ${vn(f)}: tự do ${vn(dinh(o1) * 100, 0)} % · gblur ${vn(dinh(o2) * 100, 0)} %`);
      if (dinh(o1) < 0.5 || dinh(o1) <= dinh(o2)) batBien = false;
      if (dinh(o2) >= truoc) gblurTut = false;
      truoc = dinh(o2);
    }
    check(`G6 · vạch 4 px: tâm vạch ≥ 50 % ở mọi feather và cao hơn gblur cũ; gblur tụt theo feather — ${soVach.join(' | ')}`, batBien && gblurTut);
    /* PNG khác khổ nguồn (nguồn xoay / probe nói dối): `scale=rw:rh` kéo tấm về khung thật. */
    const lech = await khung(trang, W, H, { matNa: { ...m, pngPath: cheFile(m, 1280, 720, 'lech') } }, 0, 1, 1);
    let g2 = 0, h2 = 0;
    for (let i = 0; i < W * H; i++) { const f = lech[i * 3 + 1] > 127.5, v = giu[i] > 127.5; if (f && v) g2++; if (f || v) h2++; }
    check(`G7 · PNG 1280×720 trên nguồn 320×240 vẫn khớp (IoU ${vn(g2 / h2, 4)} ≥ 0,98) — không «Input sizes differ»`, g2 / h2 >= 0.98);
    /* Seek giữa file (fast seek + -copyts của đường precise): mặt nạ có ở MỌI khung. */
    const dai = await nguon('dai', W, H, 'color=c=white', 3);
    const giua = await khung(dai, W, H, { matNa: { ...m, pngPath: png } }, 1, 2.5);
    let khungDen = 0;
    for (let k = 0; k * SO < giua.length; k++) if (giua[k * SO + 3 * (4 * W + 4) + 1] < 20 && giua[k * SO + 3 * ((H / 2) * W + W / 2) + 1] > 230) khungDen++;
    check(`G8 · cắt giữa file 1 → 2,5 s: mặt nạ có ở ${khungDen}/${giua.length / SO} khung`, giua.length > 0 && khungDen === giua.length / SO);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('H · TAY NẮM + BẢNG (React thật, jsdom)', async () => {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { TayNamMatNaTuDo } = await import('../../src/cut/components/TayNamMatNaTuDo');
  const { BangThuocTinhClip } = await import('../../src/cut/components/BangThuocTinhClip');
  const T = await import('../../src/cut/core/matNaTuDo');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const su = (type: string, init: Record<string, unknown>) => new win.PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0, buttons: 1, ...init });
  const nhip = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  const clip = { id: 'c1', startTime: 0, endTime: 4, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [] };

  /* H1–H3 · bảng thuộc tính clip THẬT: ô «Tự do» dựng điểm từ elip đang có. */
  useStore.getState().clearAll();
  useStore.setState({ segments: [{ ...clip, matNa: { ...ELIP } }], selectedSegmentId: 'c1', undoStack: [], redoStack: [] } as never);
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(BangThuocTinhClip))); });
  await nhip();
  const nut = [...host.querySelectorAll('[data-clip-matna-hinh] button')];
  const nutTuDo = nut.find((b) => /Tự do|Freeform/.test(b.getAttribute('aria-label') ?? '')) as HTMLElement | undefined;
  /* HM-AI-27 thêm ô thứ bảy «Người» (tự tách), HM-AI-15 ô thứ tám «Vật» — đếm 8; phép riêng ở `verify-mat-na-nguoi.ts` · `verify-mat-na-vat.ts`. */
  check('H1 · dải chọn hình mặt nạ có đủ TÁM ô glyph mang tên đọc được (aria-label + title), có «Tự do» (ô thứ tám «Vật» — HM-AI-15)',
    !!nutTuDo && nut.length === 8 && nut.every((b) => !!b.getAttribute('aria-label') && b.getAttribute('title') === b.getAttribute('aria-label') && !!b.querySelector('svg')),
    nut.map((b) => b.getAttribute('aria-label')).join('·'));
  if (nutTuDo) await act(async () => { nutTuDo.click(); });
  await nhip();
  const m1 = useStore.getState().segments[0].matNa;
  check('H2 · bấm «Tự do» trên clip đang elip ⇒ `tuDo` với 4 điểm Bezier của CHÍNH elip ấy (không nhảy)',
    m1?.hinh === 'tuDo' && JSON.stringify(m1.diem) === JSON.stringify(T.diemTuHinh(ELIP)), JSON.stringify(m1).slice(0, 100));
  check('H3 · hình tự do: ẩn ô X/Y/rộng/cao, còn Feather + Đảo + một dòng hướng dẫn',
    !host.querySelector('[data-clip-matna-x]') && !host.querySelector('[data-clip-matna-rong]') && !!host.querySelector('[data-clip-matna-feather]') &&
    !!host.querySelector('[data-clip-matna-tudo-goi-y]'));
  await act(async () => { root.unmount(); });

  /* H4–H9 · tay nắm trên khung xem: rect 400×300 tại (50, 20) trên sân khấu; stagePoint = client. */
  const rect = { x: 50, y: 20, width: 400, height: 300 };
  const bon = T.diemTuHinh({ hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 0.25, cao: 0.25 });
  useStore.getState().clearAll();
  useStore.setState({ segments: [{ ...clip, matNa: { ...ELIP, hinh: 'tuDo', diem: bon } }], undoStack: [], redoStack: [] } as never);
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  const ve = async () => {
    const m = useStore.getState().segments[0].matNa!;
    await act(async () => { root2.render(React.createElement(React.StrictMode, null, React.createElement(TayNamMatNaTuDo, { clipId: 'c1', matNa: m, rect, stagePoint: (x: number, y: number) => ({ x, y }) }))); });
  };
  await ve();
  const neo = (i: number) => host2.querySelector(`[data-matna-diem="${i}"]`) as HTMLElement;
  check('H4 · bốn điểm neo đĩa tròn 12 px đúng chỗ (điểm 0 ở 150,95 px sân khấu), chưa có tay cầm',
    host2.querySelectorAll('[data-matna-diem]').length === 4 && neo(0).style.left === '150px' && neo(0).style.top === '95px' && !host2.querySelector('[data-matna-tay]'));
  // Kéo điểm 0 thêm (+40, +30) px.
  await act(async () => {
    neo(0).dispatchEvent(su('pointerdown', { clientX: 150, clientY: 95 }));
    for (let k = 1; k <= 4; k++) win.dispatchEvent(su('pointermove', { clientX: 150 + 10 * k, clientY: 95 + 7.5 * k }));
    win.dispatchEvent(su('pointerup', { clientX: 190, clientY: 125, buttons: 0 }));
  });
  const m2 = useStore.getState().segments[0].matNa!;
  const hb2 = T.hopBaoTuDo(m2.diem!);
  check('H5 · kéo điểm neo (+40,+30) px ⇒ điểm dời đúng (+0,1 · +0,1) tỉ lệ khung, hộp bao tính lại từ điểm, MỘT bước undo',
    Math.abs(m2.diem![0].x - 0.35) < 1e-9 && Math.abs(m2.diem![0].y - 0.35) < 1e-9 && m2.x === hb2.x && m2.cao === hb2.cao && useStore.getState().undoStack.length === 1,
    `${JSON.stringify(m2.diem![0])} · hộp ${JSON.stringify(hb2)} · undo ${useStore.getState().undoStack.length}`);
  await ve();
  // Bấm lên đường viền, giữa cạnh trên (điểm 0 → 1): chèn điểm rồi Esc giữa cú kéo ⇒ huỷ cả cú.
  const duong = host2.querySelector('[data-matna-duong]') as Element;
  const soTruoc = useStore.getState().segments[0].matNa!.diem!.length;
  const p0 = m2.diem![0], p1 = m2.diem![1];
  const gx = 50 + ((p0.x + p1.x) / 2) * 400, gy = 20 + ((p0.y + p1.y) / 2) * 300;
  await act(async () => { duong.dispatchEvent(su('pointerdown', { clientX: gx, clientY: gy })); });
  const soGiua = useStore.getState().segments[0].matNa!.diem!.length;
  await act(async () => { win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  check('H6 · bấm lên đường viền ⇒ chèn điểm (4 ⇒ 5); Esc giữa cú kéo ⇒ huỷ cả cú (về 4)', soTruoc === 4 && soGiua === 5 && useStore.getState().segments[0].matNa!.diem!.length === 4,
    `${soTruoc} → ${soGiua} → ${useStore.getState().segments[0].matNa!.diem!.length}`);
  await act(async () => {
    duong.dispatchEvent(su('pointerdown', { clientX: gx, clientY: gy }));
    win.dispatchEvent(su('pointerup', { clientX: gx, clientY: gy, buttons: 0 }));
  });
  const m3 = useStore.getState().segments[0].matNa!;
  const truoc = T.rasterMatNaTuDo({ diem: m2.diem, feather: 0 }, 400, 300), sau = T.rasterMatNaTuDo({ diem: m3.diem, feather: 0 }, 400, 300);
  let lech = 0; for (let i = 0; i < truoc.length; i++) if (truoc[i] !== sau[i]) lech++;
  check('H7 · bấm-thả trên đường viền ⇒ 5 điểm, hình KHÔNG đổi (0 px lệch)', m3.diem!.length === 5 && lech === 0, `${m3.diem!.length} điểm · ${lech} px`);
  await ve();
  // ⌥-bấm điểm 1 (điểm vừa chèn) ⇒ xoá; bấm đôi điểm 0 ⇒ mượt (có tay cầm).
  await act(async () => { neo(1).dispatchEvent(su('pointerdown', { clientX: 0, clientY: 0, altKey: true })); win.dispatchEvent(su('pointerup', { buttons: 0 })); });
  const m4 = useStore.getState().segments[0].matNa!;
  check('H8 · ⌥-bấm điểm ⇒ xoá (5 ⇒ 4)', m4.diem!.length === 4, String(m4.diem!.length));
  await ve();
  await act(async () => { neo(0).dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true })); });
  await ve();
  const tay = host2.querySelector('[data-matna-tay="0:ra"]') as HTMLElement | null;
  check('H9 · bấm đôi điểm góc ⇒ thành điểm mượt, hiện hai tay cầm 8 px', !!tay && !!host2.querySelector('[data-matna-tay="0:vao"]') && !!host2.querySelector('[data-matna-diem="0"][data-matna-muot]'));
  if (tay) {
    const d0 = useStore.getState().segments[0].matNa!.diem![0];
    const tx = parseFloat(tay.style.left), ty = parseFloat(tay.style.top);
    await act(async () => {
      tay.dispatchEvent(su('pointerdown', { clientX: tx, clientY: ty }));
      win.dispatchEvent(su('pointermove', { clientX: tx + 20, clientY: ty - 10 }));
      win.dispatchEvent(su('pointerup', { clientX: tx + 20, clientY: ty - 10, buttons: 0 }));
    });
    const d1 = useStore.getState().segments[0].matNa!.diem![0];
    const cheo = (d1.raX ?? 0) * 400 * (d1.vaoY ?? 0) * 300 - (d1.raY ?? 0) * 300 * (d1.vaoX ?? 0) * 400;
    const daiVao0 = Math.hypot((d0.vaoX ?? 0) * 400, (d0.vaoY ?? 0) * 300), daiVao1 = Math.hypot((d1.vaoX ?? 0) * 400, (d1.vaoY ?? 0) * 300);
    check('H10 · kéo tay RA ⇒ tay RA đi theo con trỏ; tay VÀO đối xứng (thẳng hàng, giữ độ dài của nó)',
      Math.abs((d1.raX ?? 0) - (d0.raX ?? 0) - 0.05) < 1e-9 && Math.abs(cheo) < 1e-6 && Math.abs(daiVao1 - daiVao0) < 1e-6,
      `raX ${vn(d1.raX ?? 0, 4)} · chéo ${vn(cheo, 8)} · vào ${vn(daiVao0, 3)} → ${vn(daiVao1, 3)}`);
    await ve();
    const tay2 = host2.querySelector('[data-matna-tay="0:ra"]') as HTMLElement;
    const tx2 = parseFloat(tay2.style.left), ty2 = parseFloat(tay2.style.top);
    await act(async () => {
      tay2.dispatchEvent(su('pointerdown', { clientX: tx2, clientY: ty2 }));
      win.dispatchEvent(su('pointermove', { clientX: tx2, clientY: ty2 + 40, altKey: true }));
      win.dispatchEvent(su('pointerup', { clientX: tx2, clientY: ty2 + 40, buttons: 0 }));
    });
    const d2 = useStore.getState().segments[0].matNa!.diem![0];
    check('H11 · giữ ⌥ khi kéo tay cầm ⇒ tay kia ĐỨNG YÊN (góc gãy)', d2.vaoX === d1.vaoX && d2.vaoY === d1.vaoY && d2.raY !== d1.raY);
  } else {
    check('H10 · kéo tay RA (không có tay cầm để kéo)', false);
    check('H11 · giữ ⌥ khi kéo tay cầm', false);
  }
  await act(async () => { root2.unmount(); });
  useStore.getState().clearAll();
  const vp = readFileSync(join(APP, 'src/cut/components/VideoPlayer.tsx'), 'utf8');
  check('H12 · khung xem gắn tay nắm CHỈ khi clip đang chọn nằm dưới đầu phát (`clipXemThuAt`) mang `tuDo` và không lớp phủ nào đang cầm khung',
    /clipXemThuAt\(segments, currentTime\)[\s\S]{0,200}clip\.id !== selectedSegmentId/.test(vp) && vp.includes('{!khungChon && clipMatNaTuDo && ('));
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('I · KHUNG XEM tô CHÍNH tấm che', async () => {
  const { VeCheTuDo, CANH_TRAN_XEM } = await import('../../src/cut/components/veCheTuDo');
  const T = await import('../../src/cut/core/matNaTuDo');
  /* jsdom không có 2D context — dựng một canvas giả ghi lại ImageData và lệnh vẽ. */
  let anhGhi: { data: Uint8ClampedArray; w: number; h: number } | null = null;
  let soLanDung = 0;
  const taoCu = win.document.createElement.bind(win.document);
  win.document.createElement = (ten: string) => {
    const el = taoCu(ten);
    if (ten === 'canvas') {
      (el as { getContext: unknown }).getContext = () => ({
        createImageData: (w: number, h: number) => { soLanDung++; return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
        putImageData: (img: { data: Uint8ClampedArray; width: number; height: number }) => { anhGhi = { data: img.data, w: img.width, h: img.height }; },
      });
    }
    return el;
  };
  const lenh: string[] = [];
  const ctx = { drawImage: (_c: unknown, x: number, y: number, w: number, h: number) => lenh.push(`${x},${y},${w},${h}`) } as never as CanvasRenderingContext2D;
  const m: MatNa = { ...ELIP, hinh: 'tuDo', feather: 0.02, diem: T.diemTuHinh(ELIP) };
  const ve = new VeCheTuDo();
  ve.ve(ctx, m, { x: 10, y: 5, width: 1600, height: 900 });
  ve.ve(ctx, m, { x: 10, y: 5, width: 1600, height: 900 });
  win.document.createElement = taoCu;
  const w = CANH_TRAN_XEM, h = Math.round(900 * (CANH_TRAN_XEM / 1600));
  const che = T.rasterCheTuDo(m, w, h);
  const a = anhGhi as { data: Uint8ClampedArray; w: number; h: number } | null;
  let ok = !!a && a.w === w && a.h === h;
  for (let i = 0; ok && i < che.length; i++) if (a!.data[i * 4 + 3] !== che[i] || a!.data[i * 4] !== 0) ok = false;
  check(`I1 · khung xem vẽ ĐÚNG tấm che của đường xuất ở ${w}×${h} (alpha = che, RGB đen), phóng về khung 1600×900`, ok && lenh[0] === '10,5,1600,900');
  check('I2 · khung thứ hai cùng mặt nạ cùng khổ ⇒ KHÔNG vẽ lại tấm (nhớ theo con dấu + khổ)', soLanDung === 1 && lenh.length === 2, `${soLanDung} lần dựng · ${lenh.length} lần tô`);
});

console.log('');
if (failures.length > 0) {
  console.log(`✗ MẶT NẠ TỰ DO: ${failures.length} phép trượt (${passed} đạt).`);
  process.exit(1);
}
console.log(`✓ Mặt nạ tự do — ${passed} phép: hình học · mép mềm · lưu-mở · con dấu · argv · dọn sân · render thật · tay nắm · khung xem.`);
process.exit(0);
