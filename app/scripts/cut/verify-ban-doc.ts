/**
 * CỔNG: BẢN DỌC 9:16 TỪ FOOTAGE NGANG (HM-AI-22) — `check:cut:reframe`.
 *
 * Thiết lập lô `banDoc` (TUỲ CHỌN, vắng = giữ khung nguồn; quyết định 19): `'nenMo'` đặt cả khung ngang
 * giữa khung dọc trên nền mờ (ĐÚNG `chuoiNenMo`); `'bamMat'` cắt cửa sổ 9:16 cao trọn khung, trượt
 * theo quỹ đạo mặt (engine lấy mẫu 5 khung/s → `dungQuyDaoDoc` làm mượt → mắt `crop` có `x` theo `t`).
 *
 * A · IDENTITY — absent / `'tat'` ⇒ argv MATCHES sha values pinned from the code BEFORE this item (same cases,
 *     same probe — never pinned with the new code). `DEFAULT_RENDER_SETTINGS` does not carry the key.
 * B · KHỔ — bề ngang cửa sổ trùng biểu thức ffmpeg `round(ih*9/32)*2`; nền mờ ra 9:16 theo cạnh ngắn;
 *     nguồn dọc/vuông/không probe ⇒ không áp.
 * C · QUỸ ĐẠO (đặc tả: «tỉ lệ khung mặt nằm trong vùng an toàn; gia tốc tâm crop», đối chứng dương: không
 *     làm mượt thì gia tốc lớn) — mẫu tổng hợp: đứng lắc, trượt chậm, nhảy chỗ, một mẫu lạc, hai người xa,
 *     không mặt, clip dài (trần mốc + sai số rút gọn).
 * D · ARGV + SÂN — crop/nền mờ/ProRes/ép nén/nhóm gộp; `stagePlanBanDoc` với cầu giả (engine vắng ⇒ MỘT
 *     câu, không gọi tiếp; lỗi một clip ⇒ câu gọi tên; clip dọc không gọi engine).
 * E · FILE THẬT (sidecar) — mép cửa sổ trên file ra khớp `mepTraiTai` (cái khung xem sẽ đọc) ở nhiều khung
 *     (đối chứng: lệch 2 px ⇒ PSNR tụt); quỹ đạo 130 mốc render được (đối chứng: bậc thang cùng mốc CHẾT —
 *     vì sao phải là cây); nền mờ ra đúng khổ, dải trên không đen.
 *
 * ĐỐI CHỨNG ĐỎ: mã trước mục này không có `core/banDoc.ts` ⇒ gate không nạp nổi. `REFRAME_PHA=1` dựng lại
 * hành vi cũ trong lượt (lô không mang `banDoc`, quỹ đạo không làm mượt, biểu thức bậc thang) ⇒ đỏ B/C/D/E.
 *
 * Chạy: npm run check:cut:reframe   (khối E cần sidecar ffmpeg; không có thì BỎ QUA khối ấy)
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { buildCutArgs, epNenLai } from '../../src/cut/engine/ffmpegArgs';
import type { CutRequest } from '../../src/cut/engine/ffmpegArgs';
import { duToanNhomGop } from '../../src/cut/engine/nhomGop';
import { chuoiNenMo } from '../../src/cut/engine/nenMo';
import { chuoiBanDoc } from '../../src/cut/engine/banDoc';
import type { CutTask } from '../../src/cut/engine/types';
import {
  QUY_DAO_DOC, banDocApDung, docMauMat, doQuyDao, dungQuyDaoDoc, khoBanDoc, mepTraiTai, ngangCuaSo,
  type MauMat,
} from '../../src/cut/core/banDoc';
import { bieuThucDuongCong, bieuThucDuongCongCay, giaTriTai, type DiemMoc } from '../../src/cut/core/duongCong';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { BanDoc, ProbeResult, RenderSettings } from '../../src/cut/core/types';
import { stagePlanBanDoc, type LayMauMat, type PlanChoBanDoc } from '../../src/cut/services/banDocStage';
import { dinhDanhBamMat } from '../../src/cut/core/banDoc';
import { ghiDinhDanhBoDo, useDinhDanhBamMat } from '../../src/cut/store/dinhDanhBamMat';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = process.env.CUT_FFMPEG
  ? resolve(process.env.CUT_FFMPEG)
  : join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const PHA = process.env.REFRAME_PHA === '1';

let soPhep = 0;
const failures: string[] = [];
function check(label: string, ok: boolean, detail = ''): void {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

/** PHA=1: lô «như mã cũ» — không có khoá `banDoc`. */
const lo = (kieu: BanDoc | undefined, extra: Partial<RenderSettings> = {}): RenderSettings =>
  PHA || kieu === undefined ? { ...DEFAULT_RENDER_SETTINGS, ...extra } : { ...DEFAULT_RENDER_SETTINGS, ...extra, banDoc: kieu };
const quyDao = (mau: readonly MauMat[], w: number, h: number) =>
  dungQuyDaoDoc(mau, { w, h }, PHA ? { lamMuot: false } : {});

const probe = (w: number, h: number) =>
  ({
    durationSec: 20, formatName: 'mov', sizeBytes: 1, bitRate: 1,
    video: { codecName: 'h264', width: w, height: h, fps: 30, pixFmt: 'yuv420p' },
    audio: { codecName: 'aac', sampleRate: 48000, channels: 2 },
  }) as unknown as ProbeResult;
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const fcCua = (args: string[]) => args[args.indexOf('-filter_complex') + 1] ?? '';

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── A · IDENTITY: vắng / tắt trùng sha ghim từ mã trước mục (3591cb6c)');
{
  /* Printed once by a throwaway script that builds exactly these seven cases and hashes them with `sha` below, on the
     old code and on the new code (key absent and `banDoc: 'tat'`); all three runs matched on all seven. */
  const GHIM: Record<string, string> = {
    ngangChinhXac: '9fa1e358a072ca17', ngangCopy: 'a307488426be4ce0', ngangKho1080: '9cccdaafeebf85d1',
    docFps30: '9fa1e358a072ca17', ngangProres: '23b60d436ac41be1', ngangChu: '08813b7ad01290f8',
    nhom: '7201bff4b4eabc7f',
  };
  const caCua = (S: RenderSettings): Record<string, unknown> => {
    const req = (w: number, h: number, mode: 'copy' | 'precise', extra: Partial<RenderSettings> = {}) =>
      ({ inputPath: '/n/v.mp4', outputPath: '/r/o.mp4', start: 1, end: 3, mode, settings: { ...S, ...extra }, probe: probe(w, h) }) as CutRequest;
    return {
      ngangChinhXac: buildCutArgs(req(1920, 1080, 'precise')),
      ngangCopy: buildCutArgs(req(1920, 1080, 'copy')),
      ngangKho1080: buildCutArgs(req(3840, 2160, 'precise', { khoHinhRa: 1080 })),
      docFps30: buildCutArgs(req(1080, 1920, 'precise', { fpsRa: 30 })),
      ngangProres: buildCutArgs(req(1920, 1080, 'precise', { encoder: 'prores' })),
      ngangChu: buildCutArgs({ ...req(1920, 1080, 'precise'), addIns: { bienDoi: { co: 110, x: 50, y: 50, xoay: 0, doMo: 1 } } as never }),
      nhom: duToanNhomGop({
        task: {
          id: 't1', outputName: 'reel.mp4', start: 0, end: 4, mode: 'copy', pieces: [
            { inputPath: '/n/ngang.mp4', start: 0, end: 2, mode: 'copy', probe: probe(1920, 1080) },
            { inputPath: '/n/doc.mp4', start: 1, end: 3, mode: 'copy', probe: probe(1080, 1920) },
          ],
        } as CutTask,
        sourcePath: '/n/ngang.mp4', probe: probe(1920, 1080), settings: S, stageDir: '/san', outputPath: '/r/reel.mp4',
      }).manh.map((m) => m.args),
    };
  };
  check('DEFAULT_RENDER_SETTINGS không mang khoá banDoc (F.2)', !('banDoc' in DEFAULT_RENDER_SETTINGS));
  for (const [ten, S] of [['vắng khoá', { ...DEFAULT_RENDER_SETTINGS }], ["'tat'", { ...DEFAULT_RENDER_SETTINGS, banDoc: 'tat' as const }]] as const) {
    const ca = caCua(S);
    const lech = Object.entries(GHIM).filter(([k, v]) => sha(ca[k]) !== v).map(([k]) => `${k}=${sha(ca[k])}`);
    check(`${ten}: 7 ca trùng sha ghim`, lech.length === 0, lech.join(' '));
  }
  check('epNenLai: vắng/tắt ⇒ không ép nén lại', !epNenLai({}) && !epNenLai({ banDoc: 'tat' }));
  // Đối chứng dương của bảng ghim: bật bám mặt thì sha PHẢI khác (bảng không mù).
  const bat = caCua({ ...DEFAULT_RENDER_SETTINGS, banDoc: 'bamMat' });
  check('đối chứng: bật bám mặt ⇒ ca ngang chính xác + nhóm đổi sha', sha(bat.ngangChinhXac) !== GHIM.ngangChinhXac && sha(bat.nhom) !== GHIM.nhom);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── B · KHỔ');
{
  const k = (kieu: BanDoc, w?: number, h?: number) => {
    const r = khoBanDoc(PHA ? 'tat' : kieu, w, h);
    return r ? `${r.w}x${r.h}` : 'null';
  };
  check('bám mặt 1920×1080 ⇒ 608×1080', k('bamMat', 1920, 1080) === '608x1080', k('bamMat', 1920, 1080));
  check('bám mặt 3840×2160 ⇒ 1216×2160 (không phóng)', k('bamMat', 3840, 2160) === '1216x2160', k('bamMat', 3840, 2160));
  check('nền mờ 1920×1080 ⇒ 1080×1920', k('nenMo', 1920, 1080) === '1080x1920', k('nenMo', 1920, 1080));
  check('nền mờ 3840×2160 ⇒ 2160×3840', k('nenMo', 3840, 2160) === '2160x3840', k('nenMo', 3840, 2160));
  check('nguồn dọc / vuông / không probe ⇒ không áp',
    k('bamMat', 1080, 1920) === 'null' && k('nenMo', 1080, 1080) === 'null' && k('bamMat') === 'null' && !banDocApDung('tat', 1920, 1080));
  // `ngangCuaSo` = biểu thức ffmpeg `round(ih*9/32)*2` — ffmpeg `round` là làm tròn xa 0 ở .5 như Math.round
  // cho số dương; quét mọi chiều cao chẵn 100..4320.
  let lech = 0;
  for (let h = 100; h <= 4320; h += 2) if (ngangCuaSo(h) !== Math.round((h * 9) / 32) * 2 || ngangCuaSo(h) % 2) lech += 1;
  check('ngangCuaSo trùng round(ih*9/32)*2 và chẵn (2 111 chiều cao)', lech === 0, String(lech));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── C · QUỸ ĐẠO (mẫu tổng hợp, 5 mẫu/s, nguồn 1920×1080 ⇒ cửa sổ 608)');
const W = 1920;
const H = 1080;
const mat = (x: number, ipd = 0.03, rong = 0.06): MauMat['mat'][number] => ({
  hop: { x0: x - rong / 2, y0: 0.3, x1: x + rong / 2, y1: 0.5 }, ipd,
});
const chuoi = (giay: number, f: (t: number, i: number) => MauMat['mat']): MauMat[] =>
  Array.from({ length: Math.round(giay * 5) + 1 }, (_, i) => ({ t: i / 5, mat: f(i / 5, i) }));
{
  // 1 · Đứng, lắc đầu ±1,5 % bề ngang (≈ ±29 px): vùng chết giữ cửa sổ ĐỨNG YÊN; thô thì rung.
  const lac = chuoi(10, (_t, i) => [mat(0.5 + (i % 2 ? 0.015 : -0.015))]);
  const muot = doQuyDao(quyDao(lac, W, H), lac, { w: W, h: H }, 30);
  const tho = doQuyDao(dungQuyDaoDoc(lac, { w: W, h: H }, { lamMuot: false }), lac, { w: W, h: H }, 30);
  check(`đứng lắc: cửa sổ đứng yên (gia tốc RMS ${muot.giaTocRms.toFixed(3)} = 0)`, muot.giaTocRms === 0, JSON.stringify(muot));
  check(`đối chứng dương — thô rung (RMS ${tho.giaTocRms.toFixed(2)} > 1 px/khung²)`, tho.giaTocRms > 1, JSON.stringify(tho));

  // 2 · Trượt chậm trái → phải (0,2 → 0,8 trong 8 s): mặt trong vùng an toàn, gia tốc nhỏ.
  const truot = chuoi(8, (t) => [mat(0.2 + (0.6 * t) / 8)]);
  const mt = doQuyDao(quyDao(truot, W, H), truot, { w: W, h: H }, 30);
  check(`trượt chậm: ${(mt.trongVung * 100).toFixed(0)} % mẫu có mặt trong vùng an toàn (≥ 95 %)`, mt.trongVung >= 0.95, JSON.stringify(mt));

  // 3 · Nhảy chỗ (0,2 → 0,8 ở giây 5): thô là một cú giật bậc; mượt trải ra, gia tốc max nhỏ hơn ≥ 10×.
  const nhay = chuoi(10, (t) => [mat(t < 5 ? 0.2 : 0.8)]);
  const mn = doQuyDao(quyDao(nhay, W, H), nhay, { w: W, h: H }, 30);
  const tn = doQuyDao(dungQuyDaoDoc(nhay, { w: W, h: H }, { lamMuot: false }), nhay, { w: W, h: H }, 30);
  check(`nhảy chỗ: gia tốc max ${mn.giaTocMax.toFixed(1)} ≤ thô ${tn.giaTocMax.toFixed(1)} / 10`, mn.giaTocMax * 10 <= tn.giaTocMax, `${mn.giaTocMax} vs ${tn.giaTocMax}`);
  check(`nhảy chỗ: vẫn bám kịp (${(mn.trongVung * 100).toFixed(0)} % ≥ 85 %)`, mn.trongVung >= 0.85, JSON.stringify(mn));

  // 4 · Một mẫu lạc (bộ dò bắt nhầm ở mép phải một khung): trung vị bỏ — cửa sổ không nhích.
  const lac1 = chuoi(6, (_t, i) => [mat(i === 12 ? 0.95 : 0.5)]);
  const q4 = quyDao(lac1, W, H);
  const dich = Math.max(...q4.map((d) => Math.abs(d.giaTri - q4[0].giaTri)));
  check(`một mẫu lạc: cửa sổ nhích ${dich.toFixed(2)} % (= 0)`, dich === 0, JSON.stringify(q4));

  // 5 · Hai người xa nhau (0,15 và 0,85, IPD ngang nhau, thứ tự đảo mỗi khung): bám MỘT người, không đảo qua lại.
  const hai = chuoi(8, (_t, i) => (i % 2 ? [mat(0.15), mat(0.85)] : [mat(0.85), mat(0.15)]));
  const q5 = quyDao(hai, W, H);
  const giaTri = Array.from({ length: 81 }, (_, k) => giaTriTai(q5, k / 10, 50));
  const bienDo = Math.max(...giaTri) - Math.min(...giaTri);
  check(`hai người xa: cửa sổ bám một người (biên độ ${bienDo.toFixed(2)} % ≤ 1)`, bienDo <= 1, giaTri.join(','));

  // 6 · Không mặt nào: giữa khung.
  const trong = chuoi(4, () => []);
  const q6 = dungQuyDaoDoc(trong, { w: W, h: H });
  check('không mặt: cửa sổ giữa khung (50 %)', q6.every((d) => Math.abs(d.giaTri - 50) < 1e-9), JSON.stringify(q6));

  // 7 · Clip dài 10 phút đi lại: số mốc ≤ trần, lệch rút gọn nhỏ (px nguồn).
  let seed = 7;
  const ngau = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let x = 0.5;
  const dai = chuoi(600, () => {
    x = Math.min(0.9, Math.max(0.1, x + (ngau() - 0.5) * 0.02));
    return [mat(x)];
  });
  const q7 = dungQuyDaoDoc(dai, { w: W, h: H });
  const day = dungQuyDaoDoc(dai, { w: W, h: H }, { lamMuot: true, vungChet: QUY_DAO_DOC.vungChet, sigmaGiay: QUY_DAO_DOC.sigmaGiay });
  check(`10 phút: ${q7.length} mốc ≤ trần ${QUY_DAO_DOC.tranMoc}`, q7.length <= QUY_DAO_DOC.tranMoc && q7.length >= 2, String(q7.length));
  check('cùng tham số ⇒ cùng quỹ đạo (tất định)', JSON.stringify(q7) === JSON.stringify(day));

  // 8 · Đọc thân engine: hình dạng sai ⇒ null; mặt hỏng bị bỏ, mẫu vẫn giữ.
  const doc = docMauMat({ width: 1920, height: 1080, mau: [{ t: 0, faces: [{ box: [0.1, 0.1, 0.2, 0.3], ipd: 0.02 }, { box: [1, 2], ipd: 1 }] }, { t: 'x', faces: [] }] });
  check('docMauMat: 1 mẫu, 1 mặt; thân sai ⇒ null',
    doc?.mau.length === 1 && doc.mau[0].mat.length === 1 && docMauMat({ mau: [] }) === null && docMauMat(null) === null, JSON.stringify(doc));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── D · ARGV + SÂN');
{
  const req = (kieu: BanDoc | undefined, w: number, h: number, extra: Partial<CutRequest> = {}, s: Partial<RenderSettings> = {}): CutRequest => ({
    inputPath: '/n/v.mp4', outputPath: '/r/o.mp4', start: 1, end: 5, mode: 'precise',
    settings: lo(kieu, s), probe: probe(w, h), ...extra,
  });
  const moc: DiemMoc[] = [{ tSec: 0, giaTri: 10 }, { tSec: 2, giaTri: 80 }, { tSec: 4, giaTri: 80 }];
  const fcBam = fcCua(buildCutArgs(req('bamMat', 1920, 1080, { addIns: { quyDaoDoc: moc } })));
  check('bám mặt: mắt crop cửa sổ 9:16 cao trọn khung, exact',
    fcBam.includes("crop=w='min(iw,round(ih*9/32)*2)':h='ih':x='(iw-ow)*(") && fcBam.includes(':y=0:exact=1,setsar=1[vdoc]'), fcBam);
  check('… x là biểu thức CÂY của quỹ đạo', fcBam.includes(`(${bieuThucDuongCongCay(moc, 50)})/100'`), fcBam);
  const fcGiua = fcCua(buildCutArgs(req('bamMat', 1920, 1080)));
  check('không quỹ đạo ⇒ cửa sổ giữa khung', fcGiua.includes("x='(iw-ow)*(50)/100'"), fcGiua);
  const fcNm = fcCua(buildCutArgs(req('nenMo', 1920, 1080)));
  const nm = chuoiNenMo('vbase', 'bd_nm', 1080, 1920, 'bd', 'yuv420').join(';');
  check('nền mờ: ĐÚNG chuỗi chuoiNenMo 1080×1920 + setsar', fcNm.includes(nm) && fcNm.includes('[bd_nm]setsar=1[vdoc]'), fcNm);
  const fcPr = fcCua(buildCutArgs(req('nenMo', 1920, 1080, {}, { encoder: 'prores' })));
  check('nền mờ ProRes: khung ghép yuv422p10', fcPr.includes('format=yuv422p10[bd_nm]'), fcPr);
  const docArgs = buildCutArgs(req('bamMat', 1080, 1920));
  check('nguồn dọc: không crop, không nền mờ (nhưng vẫn nén lại)', !fcCua(docArgs).includes('crop=') && !docArgs.includes('copy') && docArgs.includes('-c:v'), docArgs.join(' '));
  check('epNenLai: bám mặt / nền mờ ⇒ ép nén lại cả lô', PHA ? false : epNenLai({ banDoc: 'bamMat' }) && epNenLai({ banDoc: 'nenMo' }));
  const copyNgang = buildCutArgs({ ...req('bamMat', 1920, 1080), mode: 'copy' });
  check('lô copy + bám mặt ⇒ không còn -c copy', !copyNgang.join(' ').includes('-c copy') && fcCua(copyNgang).includes('crop='), copyNgang.join(' '));
  check('chuoiBanDoc tắt/dọc ⇒ null', chuoiBanDoc('tat', 'a', 'b', 1920, 1080, null, 'x') === null && chuoiBanDoc('bamMat', 'a', 'b', 1080, 1920, null, 'x') === null);

  // Nhóm gộp: nguồn đầu ngang ⇒ khổ chuẩn hoá = khổ bản dọc (cùng `khoBanDoc`), mảnh ngang crop TRƯỚC chuẩn hoá.
  const nhom = duToanNhomGop({
    task: {
      id: 't1', outputName: 'reel.mp4', start: 0, end: 4, mode: 'copy', pieces: [
        { inputPath: '/n/ngang.mp4', start: 0, end: 2, mode: 'copy', probe: probe(1920, 1080), addIns: { quyDaoDoc: moc } },
        { inputPath: '/n/doc.mp4', start: 1, end: 3, mode: 'copy', probe: probe(1080, 1920) },
      ],
    } as CutTask,
    sourcePath: '/n/ngang.mp4', probe: probe(1920, 1080), settings: lo('bamMat'), stageDir: '/san', outputPath: '/r/reel.mp4',
  });
  const f0 = fcCua(nhom.manh[0].args);
  const f1 = fcCua(nhom.manh[1].args);
  check('nhóm gộp: chuẩn hoá về 608×1080 (khổ dọc của nguồn đầu)', f0.includes('scale=w=608:h=1080') && f1.includes('scale=w=608:h=1080'), `${f0} || ${f1}`);
  check('nhóm gộp: mảnh ngang crop trước chuẩn hoá, mảnh dọc không crop', f0.indexOf('crop=') > -1 && f0.indexOf('crop=') < f0.indexOf('scale=w=608') && !f1.includes('crop='), f0);

  // Sân: cầu giả đếm lời gọi.
  const plan = (): PlanChoBanDoc => ({
    addInNotes: [],
    items: [
      { tag: 'A', start: 0, end: 4, addIns: null, probe: probe(1920, 1080), addInNotes: [] },
      { tag: 'B', start: 2, end: 6, addIns: null, probe: probe(1080, 1920), addInNotes: [] },
      { tag: 'C', start: 0, end: 4, addIns: { muteSource: true }, addInNotes: [], pieces: [
        { start: 0, end: 2, addIns: null, inputPath: '/n/x.mp4', probe: probe(3840, 2160) },
        { start: 3, end: 5, addIns: null, inputPath: '/n/y.mp4', probe: probe(1080, 1920) },
      ] },
    ],
  });
  const goi: string[] = [];
  const tot: LayMauMat = async (p, a, b) => {
    goi.push(`${p}@${a}-${b}`);
    return { ok: true, width: 1920, height: 1080, mau: chuoi(b - a, (t) => [mat(0.3 + t * 0.05)]) };
  };
  const p1 = plan();
  const n1 = await stagePlanBanDoc(p1, lo('bamMat'), '/n/chinh.mp4', null, tot);
  check(`sân: 2 đích ngang có quỹ đạo, clip dọc không gọi engine (${goi.join(' ')})`,
    n1 === 2 && goi.join(' ') === '/n/chinh.mp4@0-4 /n/x.mp4@0-2' && !!p1.items[0].addIns?.quyDaoDoc?.length &&
    !!p1.items[2].pieces?.[0].addIns?.quyDaoDoc?.length && p1.items[1].addIns === null && p1.addInNotes.length === 0,
    JSON.stringify({ n1, goi }));
  goi.length = 0;
  await stagePlanBanDoc(plan(), lo('nenMo'), '/n/chinh.mp4', null, tot);
  check('sân: lô nền mờ không gọi engine', goi.length === 0, goi.join(' '));
  let soGoi = 0;
  const vang: LayMauMat = async () => ((soGoi += 1), { ok: false, lyDo: 'khongCoCo' });
  const p2 = plan();
  await stagePlanBanDoc(p2, lo('bamMat'), '/n/chinh.mp4', null, vang);
  check('sân: engine cũ ⇒ gọi ĐÚNG một lần, MỘT câu cho cả lô', soGoi === 1 && p2.addInNotes.length === 1 && p2.addInNotes[0].includes('engine'), JSON.stringify({ soGoi, n: p2.addInNotes }));
  const loi: LayMauMat = async (p) => (p.includes('x.mp4') ? { ok: false, lyDo: 'loi', chiTiet: 'hỏng' } : tot(p, 0, 4));
  const p3 = plan();
  await stagePlanBanDoc(p3, lo('bamMat'), '/n/chinh.mp4', null, loi);
  check('sân: lỗi một mảnh ⇒ câu gọi tên clip, clip khác vẫn có quỹ đạo',
    p3.items[2].addInNotes.some((c) => c.includes('"C"') || c.includes('«C»')) && !!p3.items[0].addIns?.quyDaoDoc?.length, JSON.stringify(p3.items[2].addInNotes));

  /* D2 · R06/F4a — ĐỊNH DANH MỖI ITEM mà hộp RENDER đóng vào con dấu. Rơi về giữa khung (engine vắng/cũ, lỗi
     riêng clip) ⇒ RỖNG; bộ dò chạy xong (kể cả «không thấy mặt» — cắt giữa CỐ Ý của bộ dò) ⇒ định danh thật;
     item không có đích ngang ⇒ không mang trường. Mã trước R06 không ghi trường nào ⇒ mọi phép dưới đỏ. */
  const X = 'a1b2c3d4e5f60718';
  const Y = '0f1e2d3c4b5a6978';
  const RONG = dinhDanhBamMat(null);
  const totX: LayMauMat = async (_p, a, b) => ({ ok: true, width: 1920, height: 1080, dinhDanh: X, mau: chuoi(b - a, (t) => [mat(0.3 + t * 0.05)]) });
  const q1 = plan();
  await stagePlanBanDoc(q1, lo('bamMat'), '/n/chinh.mp4', null, totX);
  check('R06 sân: bộ dò chạy xong ⇒ item ngang mang định danh X, clip dọc KHÔNG mang trường',
    q1.items[0].dinhDanhBamMat === dinhDanhBamMat(X) && q1.items[1].dinhDanhBamMat === undefined && q1.items[2].dinhDanhBamMat === dinhDanhBamMat(X),
    JSON.stringify(q1.items.map((i) => i.dinhDanhBamMat)));
  const q2 = plan();
  await stagePlanBanDoc(q2, lo('bamMat'), '/n/chinh.mp4', null, vang);
  check('R06 sân: engine vắng/cũ ⇒ item ngang mang định danh RỖNG (không phải «xong bám mặt»), clip dọc không mang',
    q2.items[0].dinhDanhBamMat === RONG && q2.items[1].dinhDanhBamMat === undefined && q2.items[2].dinhDanhBamMat === RONG,
    JSON.stringify(q2.items.map((i) => i.dinhDanhBamMat)));
  const loiX: LayMauMat = async (p, a, b) => (p.includes('x.mp4') ? { ok: false, lyDo: 'loi', chiTiet: 'hỏng' } : totX(p, a, b));
  const q3 = plan();
  await stagePlanBanDoc(q3, lo('bamMat'), '/n/chinh.mp4', null, loiX);
  check('R06 sân: lỗi riêng MỘT mảnh ⇒ cả item nhóm RỖNG (một file), item khác giữ X',
    q3.items[2].dinhDanhBamMat === RONG && q3.items[0].dinhDanhBamMat === dinhDanhBamMat(X), JSON.stringify(q3.items.map((i) => i.dinhDanhBamMat)));
  const khongMat: LayMauMat = async (_p, a, b) => ({ ok: true, width: 1920, height: 1080, dinhDanh: X, mau: chuoi(b - a, () => []) });
  const q4 = plan();
  await stagePlanBanDoc(q4, lo('bamMat'), '/n/chinh.mp4', null, khongMat);
  check('R06 sân: bộ dò chạy xong mà KHÔNG thấy mặt ⇒ cửa sổ giữa CỐ Ý, định danh X (không phải rơi-về-giữa)',
    (q4.items[0].addIns?.quyDaoDoc ?? []).every((m) => m.giaTri === 50) && q4.items[0].dinhDanhBamMat === dinhDanhBamMat(X),
    JSON.stringify([q4.items[0].addIns?.quyDaoDoc, q4.items[0].dinhDanhBamMat]));
  check('phân biệt 3 trạng thái 9:16 (bám được / không thấy mặt / rơi về giữa) + ghi chú khi không thấy mặt',
    q1.items[0].banDocTrangThai === 'bamDuoc' &&
    q2.items[0].banDocTrangThai === 'roiVeGiua' &&
    q4.items[0].banDocTrangThai === 'khongThayMat' &&
    q4.items[0].addInNotes.some((n) => n.includes('A')),
    JSON.stringify({ q1: q1.items[0].banDocTrangThai, q2: q2.items[0].banDocTrangThai, q4: q4.items[0].banDocTrangThai, notes: q4.items[0].addInNotes }));
  let luot = 0;
  const doiGiua: LayMauMat = async (p, a, b) => ((luot += 1), { ...(await totX(p, a, b)), dinhDanh: luot === 1 ? X : Y } as never);
  const q5: PlanChoBanDoc = { addInNotes: [], items: [{ tag: 'G', start: 0, end: 4, addIns: null, addInNotes: [], pieces: [
    { start: 0, end: 2, addIns: null, probe: probe(1920, 1080) }, { start: 2, end: 4, addIns: null, probe: probe(1920, 1080) }] }] };
  await stagePlanBanDoc(q5, lo('bamMat'), '/n/chinh.mp4', null, doiGiua);
  check('R06 sân: hai mảnh một item ra hai bộ dò (engine thay bản giữa lô) ⇒ RỖNG', q5.items[0].dinhDanhBamMat === RONG,
    String(q5.items[0].dinhDanhBamMat));
  const q6 = plan();
  await stagePlanBanDoc(q6, lo('nenMo'), '/n/chinh.mp4', null, totX);
  check('R06 sân: lô nền mờ (cắt giữa CỐ Ý) ⇒ không item nào mang trường', q6.items.every((i) => i.dinhDanhBamMat === undefined));

  /* R06 — store định danh phiên: DÍNH (engine tắt không xoá điều đã biết), thay bản thì ghi đè, rác bỏ qua. */
  useDinhDanhBamMat.setState({ boDo: null });
  ghiDinhDanhBoDo(X);
  const sauX = useDinhDanhBamMat.getState().boDo;
  ghiDinhDanhBoDo(null);
  ghiDinhDanhBoDo(undefined);
  ghiDinhDanhBoDo('ab|cd1234');
  const sauRac = useDinhDanhBamMat.getState().boDo;
  ghiDinhDanhBoDo(Y);
  check('R06 store: ghi X ⇒ X; health null/rác ⇒ VẪN X (dính); engine thay bản ⇒ Y',
    sauX === X && sauRac === X && useDinhDanhBamMat.getState().boDo === Y, JSON.stringify({ sauX, sauRac, cuoi: useDinhDanhBamMat.getState().boDo }));
  useDinhDanhBamMat.setState({ boDo: null });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── E · FILE THẬT (sidecar)');
if (!existsSync(FFMPEG)) {
  console.log('  ⊘ BỎ QUA — chưa có sidecar ffmpeg');
} else {
  const work = mkdtempSync(join(tmpdir(), 'ban-doc-'));
  const ff = (args: string[]) => run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
  try {
    // Nguồn ngang 640×360, 30 khung/s, 3 s — testsrc2 (chi tiết theo cột: lệch 1–2 px thấy ngay).
    const nguon = join(work, 'ngang.mp4');
    await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=3',
      '-c:v', 'libx264', '-crf', '12', '-g', '30', '-pix_fmt', 'yuv420p', nguon]);
    const P = probe(640, 360);
    const moc: DiemMoc[] = [{ tSec: 0, giaTri: 0 }, { tSec: 1.5, giaTri: 70 }, { tSec: 2.2, giaTri: 100 }, { tSec: 3, giaTri: 40 }];
    const ra = join(work, 'bam.mp4');
    const reqBam: CutRequest = {
      inputPath: nguon, outputPath: ra, start: 0, end: 3, mode: 'precise',
      settings: { ...lo('bamMat'), encoder: 'h264', quality: 12, overwrite: true }, probe: P, addIns: { quyDaoDoc: moc },
    };
    const t0 = performance.now();
    await ff(buildCutArgs(reqBam));
    const tBam = performance.now() - t0;
    const { stdout: kho } = await run(join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin'),
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', ra]);
    check(`bám mặt: file ra ${kho.trim()} (202,360 = cửa sổ 9:16 của nguồn 360 cao)`, kho.trim() === '202,360', kho.trim());

    /* Khung xám thô qua pipe rồi so trong JS. Crop tay đứng SAU `format=gray`: crop trên yuv420p không
       `exact` ép x về số CHẴN — bản đầu của gate so mép 307 với crop tay ở 306 và đo ra 23,3 dB «lệch» ở
       mọi khung x lẻ, trong khi file ra đúng (so thô bằng numpy: 49,2 dB ở x = 307). */
    const khungXam = async (file: string, k: number, crop = '') => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf',
        `select=eq(n\\,${k}),format=gray${crop ? `,${crop}` : ''}`, '-frames:v', '1', '-f', 'rawvideo', '-'],
      { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
      return stdout as unknown as Buffer;
    };
    const psnrKhung = async (k: number, x: number) => {
      const a = await khungXam(ra, k);
      const b = await khungXam(nguon, k, `crop=202:360:${x}:0`);
      if (a.length !== b.length || a.length === 0) return NaN;
      let se = 0;
      for (let i = 0; i < a.length; i += 1) se += (a[i] - b[i]) ** 2;
      const mse = se / a.length;
      return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
    };
    const khungDo = [0, 20, 45, 66, 80];
    const kq: string[] = [];
    let min = Infinity;
    for (const k of khungDo) {
      const x = mepTraiTai(moc, { w: 640, h: 360 }, k / 30);
      const p = await psnrKhung(k, x);
      min = Math.min(min, p);
      kq.push(`k${k}@x${x}:${p === Infinity ? 'inf' : p.toFixed(1)}`);
    }
    check(`xem thử = xuất: mép file ra khớp mepTraiTai ở 5 khung (PSNR min ${min.toFixed(1)} ≥ 40 dB)`, min >= 40, kq.join(' '));
    const lech = await psnrKhung(45, Math.min(438, mepTraiTai(moc, { w: 640, h: 360 }, 1.5) + 2));
    check(`đối chứng dương — lệch 2 px ⇒ PSNR ${lech.toFixed(1)} < 30 dB (bàn đo không mù)`, lech < 30, String(lech));

    // Quỹ đạo 130 mốc: cây render được; bậc thang cùng mốc CHẾT (giới hạn lồng 100 của eval.c).
    const dai: DiemMoc[] = Array.from({ length: 130 }, (_, i) => ({ tSec: (i * 3) / 129, giaTri: 50 + 40 * Math.sin(i / 3) }));
    const raDai = join(work, 'dai.mp4');
    const argsCay = buildCutArgs({ ...reqBam, outputPath: raDai, addIns: { quyDaoDoc: dai } });
    const argsThang = argsCay.map((a) => a.replace(bieuThucDuongCongCay(dai, 50), bieuThucDuongCong(dai, 50)));
    const songKhong = async (args: string[]) => {
      try { await ff(args); return true; } catch { return false; }
    };
    // PHA=1: đường xuất dựng bậc thang như khuôn kênh cũ.
    check('quỹ đạo 130 mốc render được (biểu thức cây)', await songKhong(PHA ? argsThang : argsCay));
    check('đối chứng: cùng 130 mốc dựng bậc thang ⇒ ffmpeg chết (vì sao phải là cây)',
      !(await songKhong(argsThang.map((a) => (a === raDai ? join(work, 'thang.mp4') : a)))));

    // Nền mờ thật: 640×360 ⇒ 360×640, dải trên không đen.
    const raNm = join(work, 'nm.mp4');
    const t1 = performance.now();
    await ff(buildCutArgs({ ...reqBam, outputPath: raNm, settings: { ...lo('nenMo'), encoder: 'h264', quality: 12, overwrite: true }, addIns: null }));
    const tNm = performance.now() - t1;
    const { stdout: khoNm } = await run(join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin'),
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', raNm]);
    const { stderr: yv } = await ff(['-hide_banner', '-i', raNm, '-vf', 'crop=360:200:0:0,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']);
    const so = [...yv.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
    const yavg = so.length ? so.reduce((a, b) => a + b, 0) / so.length : NaN;
    check(`nền mờ: file ra ${khoNm.trim()} (360,640), dải trên YAVG ${yavg.toFixed(1)} > 20`, khoNm.trim() === '360,640' && yavg > 20, `${khoNm.trim()} ${yavg}`);
    console.log(`  · render 3 s 640×360: bám mặt ${tBam.toFixed(0)} ms · nền mờ ${tNm.toFixed(0)} ms`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

console.log(`\n${failures.length ? '✗' : '✓'} check:cut:reframe — ${soPhep - failures.length}/${soPhep} phép xanh${PHA ? ' (REFRAME_PHA=1: đối chứng đỏ)' : ''}`);
if (failures.length) process.exit(1);
