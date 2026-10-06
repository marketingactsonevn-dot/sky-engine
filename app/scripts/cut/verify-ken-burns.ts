/**
 * CỔNG: KEN BURNS BÁM MẶT + CHUYỂN ĐỘNG MƯỢT DƯỚI ĐIỂM ẢNH (HM-AI-07).
 *
 * A · THUẦN (`core/kenBurns.ts`) — điểm neo đứng yên ở MỌI khung · khung phủ kín với lề ở mọi khung ·
 *     vùng mặt không ra khỏi khung (lưới 7×7 vị trí mặt × ba kiểu × ba biên độ) · lia đúng chiều ·
 *     mặt quá rộng ⇒ lia đổi sang vào gần · xen kẽ · chặn khi có xoay · «áp lại» suy từ mốc (tỉa phải,
 *     tỉa trái qua store thật, đường tay ba mốc thì không hỏi) · áp giữ xoay/độ mờ.
 * B · IDENTITY — argv + stamp of 10 transform cases WITHOUT the `muot` flag match sha256 values pinned from the
 *     code BEFORE this item (pinning with the new code itself would be blind). `muot` on an ineligible case
 *     (static · rotated · blurred) must match too. The stamp changes when `muot` takes effect.
 * C · ARGV đường mượt — MỘT mắt `perspective` cubic/source/frame, đồng hồ `in/fps` (không `t` trần),
 *     mốc ×rate khi clip đổi tốc; ba cửa lùi về đường cũ: thu nhỏ (không phủ kín) · thiếu fps · xoay.
 * D · FILE THẬT (sidecar) — nguồn sáng khắp khung + một ô trắng làm dấu:
 *     1. Lia 11 % trong 3 s: vận tốc tâm dấu mỗi khung so với đường lý tưởng. Đường CŨ phải rung đo được
 *        (RMS > 0,4 px — đối chứng dương: hình nhảy bậc 0/2 px); đường mượt RMS < 0,2 px.
 *     2. Xem thử = xuất: vị trí dấu trên file mượt lệch công thức khung xem (`bienDoiTai`) ≤ 0,75 px.
 *     3. Phủ kín ở khổ 1080×1920: bốn preset (neo ở mép, cả hai đường) — dải 2 px quanh mép không đen;
 *        đối chứng dương: cỡ 100 kèm x lệch phải ⇒ mép trái đen đo được.
 * E · ĐẦU CUỐI VỚI MẶT THẬT (sidecar + engine venv): ảnh `mat_pd.jpg` (fixture công khai, TAY-C9) sát mép trên khung dọc →
 *     clip ảnh (`buildAnhClipArgs`) → engine dò mặt trên MP4 → `dungKenBurns` → render → dò lại khung
 *     cuối: mặt còn nguyên (mép trên hộp > 1 %). ĐỐI CHỨNG: cùng clip zoom neo GIỮA (không mặt) ⇒ đầu bị
 *     cắt (hộp chạm mép hoặc mất mặt).
 *
 * `KEN_BURNS_PHA=1` dựng lại mã cũ ngay trong lượt: bỏ cờ `muot` (D1/D2 đỏ) và bỏ vùng mặt (E đỏ).
 *
 * Chạy: npm run check:cut:kenburns (D/E cần sidecar ffmpeg + engine/.venv; thiếu thì BỎ QUA khối ấy)
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  apKenBurns, apLaiTheoDoDai, BIEN_DO_KEN_BURNS, CO_NEN, dungKenBurns, kieuTheoThu, LE_PHAN_TRAM, lechDoDai,
  lyDoKhongAp, phuKinMoiKhung, vungGiu, type HopChuan, type KieuKenBurns, type MatKhung, type MucBienDo,
} from '../../src/cut/core/kenBurns';
import { bienDoiTai, chuanBienDoi, dauBienDoi, muotHieuLuc, type BienDoiClip } from '../../src/cut/core/bienDoiClip';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { buildAnhClipArgs } from '../../src/cut/engine/nenMo';
import { segmentFingerprint } from '../../src/cut/core/fingerprint';
import { DEFAULT_RENDER_SETTINGS, type ProbeResult } from '../../src/cut/core/types';
import { useStore } from '../../src/cut/store/useStore';
import type { VideoSegment } from '../../src/cut/types';

const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const PY = resolve(APP, '..', 'engine', '.venv', 'bin', 'python');
const ENGINE = resolve(APP, '..', 'engine');
const PHA = process.env.KEN_BURNS_PHA === '1';

let soPhep = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(`${ten}: ${chiTiet}`);
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log('\n─── A · THUẦN');
{
  const mat = (cx: number, cy: number, w = 0.2, h = 0.25, ipd = 0.08): MatKhung =>
    ({ hop: { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 }, ipd });
  check('không mặt ⇒ vùng null', vungGiu([]) === null && vungGiu(undefined) === null);
  const v2 = vungGiu([mat(0.3, 0.4), mat(0.9, 0.9, 0.04, 0.05, 0.02)]);
  check('mặt nhỏ phía sau (IPD < ½) không kéo vùng', !!v2 && v2.x1 < 0.5 && v2.y1 < 0.6, JSON.stringify(v2));
  check('vùng nới LÊN 45 % chiều cao mặt (tóc/khăn voan)', !!v2 && Math.abs(v2.y0 - (0.275 - 0.45 * 0.25)) < 1e-9, JSON.stringify(v2));

  const vao = dungKenBurns({ kieu: 'vao', giay: 4 });
  check(`vào gần không mặt: cỡ ${CO_NEN} → ${CO_NEN + BIEN_DO_KEN_BURNS.vua}, neo giữa`,
    vao.co[0].giaTri === CO_NEN && vao.co[1].giaTri === CO_NEN + 12 && vao.x.every((m) => m.giaTri === 50) && vao.y.every((m) => m.giaTri === 50),
    JSON.stringify(vao));
  check('hai mốc ở 0 và độ dài, kiểu ease', vao.co[0].tSec === 0 && vao.co[1].tSec === 4 && vao.co[0].kieu === 'ease');

  /* Soi một biến đổi ở N khung: phủ kín với lề, vùng giữ trong khung, và (zoom) điểm neo đứng yên. */
  const soi = (b: BienDoiClip | undefined, giay: number, vung: HopChuan | null, neo: { x: number; y: number } | null) => {
    let lePhuKin = Infinity;
    let vungRa = 0;
    let troiNeo = 0;
    for (let k = 0; k <= 60; k += 1) {
      const v = bienDoiTai(b, (giay * k) / 60);
      const s = v.co / 100;
      lePhuKin = Math.min(lePhuKin, 50 * (s - 1) - Math.abs(v.x - 50), 50 * (s - 1) - Math.abs(v.y - 50));
      const X = (u: number) => v.x / 100 + (u - 0.5) * s;
      const Y = (u: number) => v.y / 100 + (u - 0.5) * s;
      if (vung) vungRa = Math.max(vungRa, -X(vung.x0), X(vung.x1) - 1, -Y(vung.y0), Y(vung.y1) - 1);
      if (neo) {
        const X0 = bienDoiTai(b, 0);
        const x0 = X0.x / 100 + (neo.x - 0.5) * (X0.co / 100);
        troiNeo = Math.max(troiNeo, Math.abs(X(neo.x) - x0));
      }
    }
    return { lePhuKin, vungRa, troiNeo };
  };

  // Lưới vị trí mặt × kiểu × biên độ: phủ kín với lề ≥ LE − ε, vùng giữ không ra khỏi khung.
  let caSai = '';
  let soCa = 0;
  let leNhoNhat = Infinity;
  for (const cx of [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92]) {
    for (const cy of [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92]) {
      const vung = vungGiu([mat(cx, cy, 0.16, 0.14)]);
      for (const kieu of ['vao', 'ra', 'truot'] as KieuKenBurns[]) {
        for (const bienDo of ['nhe', 'vua', 'manh'] as MucBienDo[]) {
          for (const huong of [1, -1] as const) {
            soCa += 1;
            const kq = dungKenBurns({ kieu, giay: 5, vung, bienDo, huong });
            const b = apKenBurns(undefined, kq);
            const { lePhuKin, vungRa } = soi(b, 5, vung, null);
            leNhoNhat = Math.min(leNhoNhat, lePhuKin);
            // Vùng giữ đã bị kẹp vào [0,1] ⇒ «ra khỏi khung» chỉ tính phần vượt lề + sai số làm tròn 4 số.
            if (lePhuKin < LE_PHAN_TRAM - 1e-3 || vungRa > (LE_PHAN_TRAM + 0.05) / 100) caSai ||= `${cx},${cy},${kieu},${bienDo},${huong}: lề ${r3(lePhuKin)} vùng ra ${r3(vungRa)}`;
          }
        }
      }
    }
  }
  check(`${soCa} ca (7×7 vị trí mặt × 3 kiểu × 3 biên độ × 2 hướng): phủ kín với lề ≥ ${LE_PHAN_TRAM} % ở 61 khung, vùng mặt không ra khỏi khung`,
    caSai === '', caSai);
  console.log(`      lề nhỏ nhất đo được: ${r3(leNhoNhat)} % cạnh`);

  // Neo đứng yên: mặt ở (0.3, 0.35), vào gần — điểm neo trôi < 0,001 % khung ở mọi khung.
  const vungNeo = vungGiu([mat(0.3, 0.35)]);
  const kqNeo = dungKenBurns({ kieu: 'vao', giay: 4, vung: vungNeo });
  const bNeo = apKenBurns(undefined, kqNeo)!;
  // Suy điểm neo ngược từ hai mốc: X không đổi ⇒ a = ½ − (x1 − x0)/(100·(s1 − s0)).
  const ax = 0.5 - (kqNeo.x[1].giaTri - kqNeo.x[0].giaTri) / (kqNeo.co[1].giaTri - kqNeo.co[0].giaTri);
  const { troiNeo } = soi(bNeo, 4, null, { x: ax, y: 0.5 });
  check('zoom neo mặt: điểm neo đứng yên ở mọi khung (trôi < 1e-5 khung)', troiNeo < 1e-5, String(troiNeo));
  check('zoom neo mặt: neo nằm trong vùng mặt', !!vungNeo && ax >= vungNeo.x0 && ax <= vungNeo.x1, `${ax} ${JSON.stringify(vungNeo)}`);

  const lp = dungKenBurns({ kieu: 'truot', giay: 4, huong: 1 });
  const lt = dungKenBurns({ kieu: 'truot', giay: 4, huong: -1 });
  check('lia phải: x giảm (hình trôi sang trái), cỡ và y đứng yên', lp.x[0].giaTri > lp.x[1].giaTri && lp.co[0].giaTri === lp.co[1].giaTri && lp.y[0].giaTri === lp.y[1].giaTri, JSON.stringify(lp));
  check('lia trái: ngược chiều lia phải', lt.x[0].giaTri === lp.x[1].giaTri && lt.x[1].giaTri === lp.x[0].giaTri);
  const rong = dungKenBurns({ kieu: 'truot', giay: 4, vung: { x0: 0.05, y0: 0.2, x1: 0.93, y1: 0.6 } });
  check('mặt quá rộng để lia ⇒ đổi sang vào gần', rong.kieu === 'vao', rong.kieu);
  const vongXenKe = [0, 1, 2, 3, 4].map((i) => kieuTheoThu('xenKe', i));
  check('xen kẽ: vào · lia → · lùi · lia ← · vào', vongXenKe.map((k) => `${k.kieu}${k.huong}`).join(' ') === 'vao1 truot1 ra1 truot-1 vao1');
  check('một kiểu cho cả lô: hướng lia đổi mỗi ảnh', kieuTheoThu('truot', 0).huong === 1 && kieuTheoThu('truot', 1).huong === -1);

  check('xoay tĩnh ≠ 0 ⇒ chặn kèm lý do', !!lyDoKhongAp({ xoay: 5 }));
  check('xoay có mốc ⇒ chặn', !!lyDoKhongAp({ duongCong: { xoay: [{ tSec: 0, giaTri: 0 }, { tSec: 2, giaTri: 10 }] } }));
  check('không xoay ⇒ áp được', lyDoKhongAp({ x: 40, mo: 0.5 }) === null && lyDoKhongAp(undefined) === null);

  const cu = chuanBienDoi({ mo: 0.8, duongCong: { mo: [{ tSec: 0, giaTri: 1 }, { tSec: 3, giaTri: 0.8 }], x: [{ tSec: 0, giaTri: 10 }, { tSec: 1, giaTri: 20 }, { tSec: 2, giaTri: 30 }] } });
  const moi = apKenBurns(cu, dungKenBurns({ kieu: 'ra', giay: 3 }))!;
  check('áp giữ độ mờ (mốc) + bật muot + THAY kênh x (không trộn mốc cũ)',
    moi.muot === true && moi.duongCong?.mo?.length === 2 && moi.duongCong?.x?.length === 2 && moi.duongCong?.co?.[0].giaTri === CO_NEN + 12,
    JSON.stringify(moi));

  // «Áp lại» qua store thật: tỉa phải, tỉa trái (mốc dời sang giây âm), đường tay ba mốc.
  const clip: VideoSegment = { id: 'kb', startTime: 0, endTime: 4, timelineStart: 0, tag: 'KB', isRetained: true };
  const kb = apKenBurns(undefined, dungKenBurns({ kieu: 'vao', giay: 4 }));
  check('vừa áp: không hỏi áp lại', lechDoDai(kb, 4) === null);
  useStore.setState({ segments: [{ ...clip, bienDoi: kb }], sources: [], videoDuration: 4 });
  useStore.getState().updateSegment('kb', { endTime: 3 });
  let seg = useStore.getState().segments[0];
  const lechPhai = lechDoDai(seg.bienDoi, 3);
  check('tỉa phải 4 → 3 s ⇒ hỏi (mốc 0…4)', !!lechPhai && lechPhai.tu === 0 && lechPhai.den === 4, JSON.stringify(lechPhai));
  const lai = apLaiTheoDoDai(seg.bienDoi, 3);
  check('áp lại ⇒ mốc về [0, 3], giữ giá trị, hết hỏi',
    lechDoDai(lai, 3) === null && lai?.duongCong?.co?.[1].tSec === 3 && lai?.duongCong?.co?.[1].giaTri === CO_NEN + 12 && lai?.muot === true,
    JSON.stringify(lai?.duongCong?.co));
  useStore.setState({ segments: [{ ...clip, bienDoi: kb }] });
  useStore.getState().updateSegment('kb', { startTime: 1 });
  seg = useStore.getState().segments[0];
  const lechTrai = lechDoDai(seg.bienDoi, 3);
  check('tỉa trái 1 s ⇒ hỏi (mốc −1…3)', !!lechTrai && lechTrai.tu === -1 && lechTrai.den === 3, JSON.stringify(lechTrai));
  check('đường tay ba mốc ⇒ không hỏi', lechDoDai(chuanBienDoi({ duongCong: { x: [{ tSec: 0, giaTri: 40 }, { tSec: 1, giaTri: 60 }, { tSec: 5, giaTri: 50 }] } }), 3) === null);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log('\n─── B · IDENTITY (argv + con dấu ghim từ mã TRƯỚC mũi, commit 2f79d17c)');
const probe = {
  durationSec: 4, sizeBytes: 1, formatName: 'mov', bitrateBps: 1, streams: [],
  video: { index: 0, codecType: 'video', codecName: 'h264', width: 1080, height: 1920, fps: 30 },
  audio: { index: 1, codecType: 'audio', codecName: 'aac', sampleRate: 48000, channels: 2 },
} as unknown as ProbeResult;
const CA: Record<string, BienDoiClip> = {
  tinh: { co: 112, x: 55 },
  truot: { co: 112, duongCong: { x: [{ tSec: 0, giaTri: 44.5, kieu: 'ease' }, { tSec: 4, giaTri: 55.5 }] } },
  zoom: { duongCong: { co: [{ tSec: 0, giaTri: 101, kieu: 'ease' }, { tSec: 4, giaTri: 113 }], x: [{ tSec: 0, giaTri: 50.2, kieu: 'ease' }, { tSec: 4, giaTri: 52.6 }], y: [{ tSec: 0, giaTri: 50.15, kieu: 'ease' }, { tSec: 4, giaTri: 51.95 }] } },
  xoay: { co: 80, duongCong: { xoay: [{ tSec: 0, giaTri: 0 }, { tSec: 4, giaTri: 30 }] } },
  mo: { duongCong: { mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0.2 }], x: [{ tSec: 0, giaTri: 40 }, { tSec: 4, giaTri: 60 }] } },
};
/* Hashes printed once with exactly the `argvCua` + `bam` below (same five cases, same probe) on the code before this item. */
const GHIM: Record<string, string> = {
  'tinh@1': 'c4b0501100e5cf64', 'tinh@2': '130a6bd7c7d50efb',
  'truot@1': 'dcef115b852c7032', 'truot@2': '58d1793fb8c04973',
  'zoom@1': '7658839e30e186bf', 'zoom@2': 'b4f43c0c29b20f28',
  'xoay@1': '2c4590bee5b0c7d5', 'xoay@2': '0adab21211f98347',
  'mo@1': '6012172d0c4f15b7', 'mo@2': '0d443b5a09b4a9e5',
};
const argvCua = (b: BienDoiClip | undefined, toc = 1, p: ProbeResult = probe) => buildCutArgs({
  inputPath: '/v/a.mp4', outputPath: '/o/a.mp4', start: 1, end: 5, mode: 'copy',
  settings: { ...DEFAULT_RENDER_SETTINGS, encoder: 'h264' }, probe: p,
  addIns: { bienDoi: chuanBienDoi(b), ...(toc !== 1 ? { tocDo: { rate: toc, giuCaoDo: true } } : {}) },
});
const bam = (a: string[]) => createHash('sha256').update(JSON.stringify(a)).digest('hex').slice(0, 16);
{
  let lech = '';
  for (const [ten, b] of Object.entries(CA)) for (const toc of [1, 2]) if (bam(argvCua(b, toc)) !== GHIM[`${ten}@${toc}`]) lech ||= `${ten}@${toc}`;
  check('10 ca không cờ muot: argv trùng sha ghim từng byte', lech === '', lech);
  let lech2 = '';
  for (const ten of ['tinh', 'xoay', 'mo']) for (const toc of [1, 2]) if (bam(argvCua({ ...CA[ten], muot: true }, toc)) !== GHIM[`${ten}@${toc}`]) lech2 ||= `${ten}@${toc}`;
  check('cờ muot trên ca KHÔNG đủ điều kiện (đứng yên · xoay · độ mờ): argv vẫn trùng ghim', lech2 === '', lech2);
  check('muotHieuLuc: chỉ ca có kênh cỡ/x/y cong, không xoay, không mờ',
    !muotHieuLuc({ ...CA.tinh, muot: true }) && !muotHieuLuc({ ...CA.xoay, muot: true }) && !muotHieuLuc({ ...CA.mo, muot: true })
    && muotHieuLuc({ ...CA.truot, muot: true }) && muotHieuLuc({ ...CA.zoom, muot: true }) && !muotHieuLuc(CA.zoom));
  const khung: VideoSegment = { id: 'c', startTime: 0, endTime: 4, timelineStart: 0, tag: 'C', isRetained: true };
  const dau = (b: BienDoiClip) => segmentFingerprint({ ...khung, bienDoi: chuanBienDoi(b) }, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS);
  check('con dấu: bật muot trên clip có chuyển động ⇒ clip thành cũ', dau(CA.zoom) !== dau({ ...CA.zoom, muot: true }));
  check('con dấu: muot trên clip đứng yên / có xoay ⇒ KHÔNG đổi', dau(CA.tinh) === dau({ ...CA.tinh, muot: true }) && dau(CA.xoay) === dau({ ...CA.xoay, muot: true }));
  check('dauBienDoi không cờ trùng chuỗi cũ', dauBienDoi(chuanBienDoi(CA.tinh)) === '[["x",55],["co",112]]');
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log('\n─── C · ARGV ĐƯỜNG MƯỢT');
{
  const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1] ?? '';
  const g = fc(argvCua({ ...CA.zoom, muot: true }));
  const p = g.match(/perspective=[^;[]*/)?.[0] ?? '';
  check('MỘT mắt perspective cubic · sense=source · eval=frame, không overlay/drawbox', !!p && p.endsWith(':interpolation=cubic:sense=source:eval=frame') && !g.includes('overlay=') && !g.includes('drawbox'), g.slice(0, 300));
  check('đồng hồ (in−1)/30 — `in` đếm từ 1 —, không biến t trần (perspective không có t)', p.includes('((in-1)/30)') && !/\bt\b/.test(p.replace(/lt\(/g, '')), p.slice(0, 200));
  check('nhãn ra vmotion (mắt sau không đổi)', g.includes('[vmotion]'));
  const g2 = fc(argvCua({ ...CA.zoom, muot: true }, 2));
  check('clip 2× tốc: mốc 4 s RA thành 8 s NGUỒN trong biểu thức', g2.includes('lt(((in-1)/30),8)') && !g2.includes('lt(((in-1)/30),4)'), g2.slice(0, 260));
  const thuNho = fc(argvCua({ muot: true, duongCong: { co: [{ tSec: 0, giaTri: 90 }, { tSec: 4, giaTri: 110 }] } }));
  check('thu nhỏ (cỡ 90 → không phủ kín) ⇒ lùi đường cũ có nền đen', thuNho.includes('drawbox') && !thuNho.includes('perspective'));
  check('phuKinMoiKhung bắt được cỡ 90', !phuKinMoiKhung(chuanBienDoi({ duongCong: { co: [{ tSec: 0, giaTri: 90 }, { tSec: 4, giaTri: 110 }] } }), 4, 120));
  const khongFps = fc(argvCua({ ...CA.zoom, muot: true }, 1, { ...probe, video: { ...probe.video!, fps: undefined } } as ProbeResult));
  check('thiếu fps ⇒ lùi đường cũ', khongFps.includes('overlay=') && !khongFps.includes('perspective'));
}

// ───────────────────────────────────────────────────────────────────────────────────────────
const coSidecar = existsSync(FFMPEG);
const W = 540;
const H = 960;
const GIAY = 3;
const FPS = 30;
const dir = mkdtempSync(join(tmpdir(), 'sky-kenburns-'));
try {
  if (!coSidecar) {
    console.log('\n─── D/E · BỎ QUA (không có sidecar ffmpeg)');
  } else {
    console.log('\n─── D · FILE THẬT (sidecar)');
    // Nguồn: nền xám sáng (Y ≈ 140, không chỗ nào đen) + ô trắng 40×40 tâm (270, 400) làm dấu.
    const nguon = join(dir, 'nguon.mp4');
    execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=0x8c8c8c:s=${W}x${H}:r=${FPS}:d=${GIAY}`,
      '-vf', 'drawbox=x=250:y=380:w=40:h=40:color=white:t=fill', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', nguon]);
    const probeThat = { ...probe, durationSec: GIAY, video: { ...probe.video!, width: W, height: H, fps: FPS } } as ProbeResult;
    const render = (ten: string, b: BienDoiClip | undefined, src = nguon, p = probeThat, giay = GIAY) => {
      const ra = join(dir, `${ten}.mp4`);
      const bb = PHA && b ? { ...b, muot: undefined } : b;
      const argv = buildCutArgs({ inputPath: src, outputPath: ra, start: 0, end: giay, mode: 'copy',
        settings: { ...DEFAULT_RENDER_SETTINGS, encoder: 'h264' }, probe: p, addIns: { bienDoi: chuanBienDoi(bb) } });
      const t0 = performance.now();
      execFileSync(FFMPEG, argv.filter((x) => x !== '-stats'), { stdio: 'pipe' });
      return { ra, giay: (performance.now() - t0) / 1000 };
    };
    const khung = (file: string, w = W, h = H) => {
      const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 30 });
      const n = Math.floor(raw.length / (w * h));
      return Array.from({ length: n }, (_, k) => raw.subarray(k * w * h, (k + 1) * w * h));
    };
    /* Tâm dấu: trọng tâm có trọng số (Y − 190)+ — dưới điểm ảnh, không cần OpenCV. */
    const tamDau = (f: Buffer) => {
      let sx = 0;
      let sy = 0;
      let s = 0;
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          const v = f[y * W + x] - 190;
          if (v > 0) { sx += (x + 0.5) * v; sy += (y + 0.5) * v; s += v; }
        }
      }
      return { x: sx / s, y: sy / s };
    };
    const lyTuong = (b: BienDoiClip, k: number) => {
      const v = bienDoiTai(chuanBienDoi(b), k / FPS);
      return { x: W * (v.x / 100 + (270 / W - 0.5) * (v.co / 100)), y: H * (v.y / 100 + (400 / H - 0.5) * (v.co / 100)) };
    };
    const lia: BienDoiClip = { muot: true, duongCong: { co: [{ tSec: 0, giaTri: 112, kieu: 'ease' }, { tSec: GIAY, giaTri: 112 }], x: [{ tSec: 0, giaTri: 44.5, kieu: 'ease' }, { tSec: GIAY, giaTri: 55.5 }], y: [{ tSec: 0, giaTri: 50, kieu: 'ease' }, { tSec: GIAY, giaTri: 50 }] } };
    const doRung = (file: string, b: BienDoiClip) => {
      const f = khung(file);
      const tam = f.map(tamDau);
      let e2 = 0;
      let lechMax = 0;
      for (let k = 0; k < tam.length - 1; k += 1) {
        const a = lyTuong(b, k);
        const c = lyTuong(b, k + 1);
        e2 += ((tam[k + 1].x - tam[k].x) - (c.x - a.x)) ** 2;
      }
      for (let k = 0; k < tam.length; k += 1) lechMax = Math.max(lechMax, Math.hypot(tam[k].x - lyTuong(b, k).x, tam[k].y - lyTuong(b, k).y));
      return { rms: Math.sqrt(e2 / (tam.length - 1)), lechMax, khung: tam.length };
    };
    const cu = render('lia-cu', { ...lia, muot: undefined });
    const muot = render('lia-muot', lia);
    const rCu = doRung(cu.ra, { ...lia, muot: undefined });
    const rMuot = doRung(muot.ra, lia);
    console.log(`      đường cũ: RMS vận tốc ${r3(rCu.rms)} px · lệch vị trí max ${r3(rCu.lechMax)} px · render ${r3(cu.giay)} s`);
    console.log(`      đường mượt: RMS vận tốc ${r3(rMuot.rms)} px · lệch vị trí max ${r3(rMuot.lechMax)} px · render ${r3(muot.giay)} s`);
    check('D1 đối chứng dương: đường CŨ rung đo được (RMS vận tốc > 0,4 px)', rCu.rms > 0.4, String(rCu.rms));
    check('D1 đường mượt: RMS vận tốc < 0,2 px', rMuot.rms < 0.2, String(rMuot.rms));
    check('D2 xem thử = xuất: vị trí dấu lệch công thức khung xem ≤ 0,75 px ở mọi khung', rMuot.lechMax <= 0.75, String(rMuot.lechMax));

    // D3 phủ kín ở khổ THẬT của studio (1080×1920, 2 s) — lề tính theo % cạnh, nên khổ nhỏ không đại
    // diện. Neo ở góc (mặt sát mép) là ca khó nhất cho lề.
    const W3 = 1080;
    const H3 = 1920;
    const G3 = 2;
    const nguon3 = join(dir, 'nguon3.mp4');
    execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=0x8c8c8c:s=${W3}x${H3}:r=${FPS}:d=${G3}`,
      '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', nguon3]);
    const probe3 = { ...probe, durationSec: G3, video: { ...probe.video!, width: W3, height: H3, fps: FPS } } as ProbeResult;
    const vienMin = (file: string) => {
      let m = 255;
      for (const f of khung(file, W3, H3)) {
        for (let x = 0; x < W3; x += 1) m = Math.min(m, f[x], f[W3 + x], f[(H3 - 1) * W3 + x], f[(H3 - 2) * W3 + x]);
        for (let y = 0; y < H3; y += 1) m = Math.min(m, f[y * W3], f[y * W3 + 1], f[y * W3 + W3 - 1], f[y * W3 + W3 - 2]);
      }
      return m;
    };
    const goc: HopChuan = { x0: 0, y0: 0, x1: 0.2, y1: 0.15 };
    const goc2: HopChuan = { x0: 0.8, y0: 0.85, x1: 1, y1: 1 };
    let vienSai = '';
    for (const [ten, kq] of [
      ['vao-goc', dungKenBurns({ kieu: 'vao', giay: G3, vung: goc, bienDo: 'manh' })],
      ['ra-goc2', dungKenBurns({ kieu: 'ra', giay: G3, vung: goc2 })],
      ['lia-phai', dungKenBurns({ kieu: 'truot', giay: G3, huong: 1 })],
      ['lia-trai', dungKenBurns({ kieu: 'truot', giay: G3, huong: -1, bienDo: 'nhe' })],
    ] as const) {
      for (const coMuot of [true, false]) {
        const b = apKenBurns(undefined, kq)!;
        const v = vienMin(render(`${ten}-${coMuot}`, coMuot ? b : { ...b, muot: undefined }, nguon3, probe3, G3).ra);
        if (v < 60) vienSai ||= `${ten} ${coMuot ? 'mượt' : 'cũ'}: Y mép min ${v}`;
      }
    }
    check('D3 bốn preset × hai đường: dải 2 px quanh mép không đen ở mọi khung (Y > 60)', vienSai === '', vienSai);
    const vienDoiChung = vienMin(render('doi-chung', { co: 100, x: 52 }, nguon3, probe3, G3).ra);
    check('D3 đối chứng dương: cỡ 100 kèm x lệch phải ⇒ mép trái đen đo được (Y < 30)', vienDoiChung < 30, String(vienDoiChung));

    // ─────────────────────────────────────────────────────────────────────────────────────
    const coPy = existsSync(PY);
    if (!coPy) {
      console.log('\n─── E · BỎ QUA (không có engine/.venv)');
    } else {
      console.log('\n─── E · ĐẦU CUỐI VỚI MẶT THẬT (engine dò mặt trên MP4 clip ảnh)');
      const anh = join(dir, 'anh.png');
      // mat_pd.jpg 713×1069 ×0,6 dán ở (20, −100) trên nền 720×1280 xám ⇒ mặt cách mép trên ~38 px.
      execFileSync(PY, ['-c', [
        'import cv2, numpy as np, sys',
        `a = cv2.imread(${JSON.stringify(join(ENGINE, 'tests', 'fixtures', 'mat_pd.jpg'))})`,
        'a = cv2.resize(a, (428, 641), interpolation=cv2.INTER_AREA)',
        'n = np.full((1280, 720, 3), 150, np.uint8)',
        'n[0:541, 20:448] = a[100:641]',
        `cv2.imwrite(${JSON.stringify(anh)}, n)`,
      ].join('\n')]);
      const clipAnh = join(dir, 'clip-anh.mp4');
      execFileSync(FFMPEG, buildAnhClipArgs({ anhPath: anh, outputPath: clipAnh, width: 720, height: 1280, fps: FPS, giay: GIAY, nen: 'den' }).filter((x) => x !== '-stats'), { stdio: 'pipe' });
      const doMat = (file: string, giay: number): MatKhung[] => {
        const out = execFileSync(PY, ['-c', [
          'import json, sys',
          `sys.path.insert(0, ${JSON.stringify(ENGINE)})`,
          'from retouch import mat_khung',
          `print("KQ" + json.dumps(mat_khung.do_mat(${JSON.stringify(file)}, ${giay})))`,
        ].join('\n')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        const dong = out.split('\n').find((l) => l.startsWith('KQ')) ?? 'KQ{"faces":[]}';
        const j = JSON.parse(dong.slice(2)) as { faces: Array<{ box: number[]; ipd: number }> };
        return j.faces.map((f) => ({ hop: { x0: f.box[0], y0: f.box[1], x1: f.box[2], y1: f.box[3] }, ipd: f.ipd }));
      };
      const matNguon = doMat(clipAnh, 0);
      check('engine dò được đúng một mặt trên khung MP4 clip ảnh, mép trên sát khung (< 6 %)', matNguon.length === 1 && matNguon[0].hop.y0 < 0.06, JSON.stringify(matNguon));
      const probeAnh = { ...probe, durationSec: GIAY, video: { ...probe.video!, width: 720, height: 1280, fps: FPS } } as ProbeResult;
      const renderAnh = (ten: string, b: BienDoiClip | undefined) => {
        const ra = join(dir, `${ten}.mp4`);
        execFileSync(FFMPEG, buildCutArgs({ inputPath: clipAnh, outputPath: ra, start: 0, end: GIAY, mode: 'copy',
          settings: { ...DEFAULT_RENDER_SETTINGS, encoder: 'h264' }, probe: probeAnh, addIns: { bienDoi: chuanBienDoi(b) } }).filter((x) => x !== '-stats'), { stdio: 'pipe' });
        const cuoi = join(dir, `${ten}-cuoi.png`);
        execFileSync(FFMPEG, ['-y', '-v', 'error', '-sseof', '-0.1', '-i', ra, '-frames:v', '1', cuoi]);
        return cuoi;
      };
      const vung = PHA ? null : vungGiu(matNguon);
      const bamMat = apKenBurns(undefined, dungKenBurns({ kieu: 'vao', giay: GIAY, vung, bienDo: 'manh' }));
      const matCuoi = doMat(renderAnh('kb-mat', bamMat), 0);
      check('E bám mặt (biên độ mạnh): khung cuối còn nguyên mặt, mép trên hộp > 1 %',
        matCuoi.length === 1 && matCuoi[0].hop.y0 > 0.01, JSON.stringify(matCuoi));
      const giua = apKenBurns(undefined, dungKenBurns({ kieu: 'vao', giay: GIAY, vung: null, bienDo: 'manh' }));
      const matGiua = doMat(renderAnh('kb-giua', giua), 0);
      check('E đối chứng dương: zoom neo GIỮA cùng biên độ ⇒ đầu bị cắt (hộp chạm mép trên hoặc mất mặt)',
        matGiua.length === 0 || matGiua[0].hop.y0 <= 0.005, JSON.stringify(matGiua));
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:cut:kenburns — ${soPhep - hong.length}/${soPhep} phép${PHA ? ' (KEN_BURNS_PHA=1: dựng lại mã cũ)' : ''}`);
if (hong.length) {
  for (const h of hong) console.log(`   ✗ ${h}`);
  process.exit(1);
}
