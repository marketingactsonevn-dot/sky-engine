/**
 * GATE «KHỔ TO LỚN» — MA TRẬN PREVIEW=EXPORT Ở KHỔ THẬT 45–60 MP (mũi MX, 27/08/2026).
 *
 *   npm run check:khotolon
 *   npx tsx scripts/retouch/check-khotolon.ts [--dump-only <file.json>]
 *
 * =================================================================================================
 * VÌ SAO — VÀ VÌ SAO GATE NÀY CÓ HAI NỬA
 * =================================================================================================
 * Bài học 2.8: hai bug P0 («reshape mất ở export» · «brush mất ở export 60 MP») đều ăn theo ĐỘ
 * PHÂN GIẢI — fixture nhỏ mù tuyệt đối. Và hai bug ấy sống ở HAI PHÍA khác nhau của đường ống,
 * nên một harness không đủ:
 *
 *   NỬA TS (file này)      — phía WEBVIEW: nét brush chết ở 60 MP vì WebKit lặng lẽ bỏ vẽ nhóm
 *     SVG có vùng filter > ~17 MP (đo sống 27/08: 16,84 MP sống · 17,1 MP chết). Node không
 *     rasterise được SVG, nên canh bằng SỐ trên đường sản xuất: kế hoạch cửa sổ grain
 *     (`designGrainCuaSo`) tại ĐÚNG các khổ của ma trận này phải cho mọi tài liệu ≤ trần,
 *     ghép khít, cùng pha — và `designRaster` phải còn ĐI QUA planner đó (bỏ nó là tái bug cũ).
 *   NỬA ENGINE (test_khotolon_matran.py) — phía PIPELINE: render preview↔export thật ở
 *     45–60 MP cho cả 3 mode (EDIT PHOTOS · BLANK CANVAS · COLLAGE), ΔE + tâm marker + mực brush.
 *
 * Nửa TS còn ĐỔ SỐ cellRect/tileImageRect (đúng hàm preview collage đang vẽ) ra JSON lúc chạy —
 * nửa engine dùng làm CHUẨN so với file render, nên «preview» trong phép so là mã sống hôm nay,
 * không phải fixture chết của một hôm nào đó.
 *
 * Đối chứng âm: 0 phép thử = chính gate hỏng → đỏ.
 *
 * =================================================================================================
 * BẰNG CHỨNG «ĐỎ ĐƯỢC» — hai mutation tái bug 2.8, đo 27/08/2026 rồi GỠ (cây hiện sạch)
 * =================================================================================================
 *   A. Tái bug brush 60 MP: chiaCuaSoGrain trả MỘT tài liệu full-khung (đúng hành vi trước bản
 *      chữa 27/08) → gate 7 ✗: vùng filter 61,46 MP @60,2 MP · 45,69 MP @44,8 MP · 18,20 MP
 *      @17,6 MP · 15,06 MP @14,7 MP đều vượt trần, 3 ca «phải chia ≥ 2» đỏ. Nhánh «bỏ hẳn
 *      designGrainCuaSo khỏi designRaster» thì hai phép nguồn (import + full-khung) đỏ.
 *   B. Tái bug reshape λ: trong `reshape.warp`, hạ biên độ warp ×0,4 CHỈ khi max(h,w) > 4000
 *      (preview 1600 giữ nguyên — đúng chân dung bug «chỉ hỏng export») → gate 1 ✗ tại phép
 *      «E1 λ: export nằm HẲN về phía preview-CÓ-reshape»: ΔE_res 7,17 > 0,6·ΔE_identity (6,13);
 *      cây sạch đo res=3,09 · identity=11,41 (tỉ số 0,27 — biên an toàn hơn gấp đôi ngưỡng 0,6).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cellRect, tileImageRect } from '../../src/lib/collage';
import type { CollageTile, LayoutCell } from '../../src/lib/collage';
import {
  TRAN_DIEN_TICH_FILTER,
  chiaCuaSoGrain,
  taiLieuGrainCuaSo,
} from '../../src/lib/designGrainCuaSo';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOT = resolve(APP, '..');

let soPhep = 0;
let soHong = 0;
function phep(ten: string, ok: boolean, chiTiet = ''): void {
  soPhep += 1;
  if (ok) {
    console.log(`  ✓ ${ten}`);
  } else {
    soHong += 1;
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỔ SỐ COLLAGE CHO NỬA ENGINE — spec khổ thật, nguồn LỆCH CỠ, đúng họ ca của ma trận
 * ═══════════════════════════════════════════════════════════════════════════════════════════ */

interface CaO {
  rect: LayoutCell;
  fit: 'cover' | 'contain';
  zoom: number;
  offset: { x: number; y: number };
  srcW: number;
  srcH: number;
}

function dumpCollage(): unknown {
  // G1: 8000×6000 = 48 MP. Nguồn cố ý lệch cỡ tứ phía: to hơn ô, nhỏ hơn ô, vuông, tí hon.
  const W = 8000;
  const H = 6000;
  const gutter = 1.5;
  const cells: CaO[] = [
    { rect: { x: 0, y: 0, w: 0.55, h: 0.5 }, fit: 'cover', zoom: 1, offset: { x: 0, y: 0 }, srcW: 3000, srcH: 2000 },
    { rect: { x: 0.55, y: 0, w: 0.45, h: 0.5 }, fit: 'cover', zoom: 1.5, offset: { x: 0.12, y: -0.08 }, srcW: 1400, srcH: 2100 },
    { rect: { x: 0, y: 0.5, w: 0.55, h: 0.5 }, fit: 'contain', zoom: 1, offset: { x: 0, y: 0 }, srcW: 4096, srcH: 4096 },
    { rect: { x: 0.55, y: 0.5, w: 0.45, h: 0.5 }, fit: 'cover', zoom: 1, offset: { x: 0, y: 0 }, srcW: 900, srcH: 600 },
  ];
  const g1 = {
    W,
    H,
    gutter,
    cells: cells.map((c) => {
      const box = cellRect(c.rect, W, H, gutter);
      const img = tileImageRect(
        { photoId: 'p', fit: c.fit, zoom: c.zoom, offset: c.offset } as CollageTile,
        box,
        c.srcW,
        c.srcH,
      );
      return { ...c, box, img };
    }),
  };
  // G2: viền ở khổ thật — preview hiểu «ảnh trong hộp đã lùi viền» (bài h4 03/08).
  const rect2: LayoutCell = { x: 0, y: 0, w: 0.5, h: 0.5 };
  const g2 = { W, H, gutter, borderPct: 2.0, rect: rect2, box: cellRect(rect2, W, H, gutter) };
  return { g1, g2 };
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
 * NỬA TS — BRUSH/FILTER Ở CÁC KHỔ CỦA MA TRẬN (trần WKWebView đo sống 27/08/2026)
 * ═══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trần SỐNG đã đo (4104×4104 ✔ · 6336×2700 ✘): vùng filter vượt mốc này là nét TRẮNG. */
const TRAN_DO_SONG = 16_840_000;

function soatBrushKho(ten: string, w: number, h: number, phaiChia: boolean): void {
  // Cọ bút chì thật của ca Đại ca: sigma = 0.6·(0.016·w)·0.5 · grainPx kẹp trần 8.
  const run = { sigma: 0.6 * (0.016 * w) * 0.5, grainPx: 8 };
  const cua = chiaCuaSoGrain(w, 0, h, run.sigma, run.grainPx);
  const paths = `<path d="M0,0 L${w},${h}" fill="#63c7fa"/>`;
  let khit = cua.length > 0 && cua[0].top === 0;
  for (let i = 1; i < cua.length; i += 1) {
    if (cua[i].top !== cua[i - 1].top + cua[i - 1].h) khit = false;
  }
  if (cua.length === 0 || cua[cua.length - 1].top + cua[cua.length - 1].h !== h) khit = false;
  let dtOk = cua.length > 0;
  let phaOk = true;
  let dtMax = 0;
  for (const cs of cua) {
    const svg = taiLieuGrainCuaSo(w, cs, run, paths);
    const m = svg.match(/<filter [^>]*x="0" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
    if (!m) {
      dtOk = false;
      break;
    }
    const dt = Number(m[2]) * Number(m[3]);
    dtMax = Math.max(dtMax, dt);
    if (dt > TRAN_DIEN_TICH_FILTER || dt > TRAN_DO_SONG) dtOk = false;
    if (!svg.includes('filterUnits="userSpaceOnUse"') || !svg.includes('seed="7"')) phaOk = false;
  }
  phep(`${ten}: lõi cửa sổ ghép khít [0, ${h})`, khit, `${cua.length} cửa sổ`);
  phep(
    `${ten}: mọi vùng filter ≤ trần 12 MP (mốc chết đo sống 16,84 MP)`,
    dtOk,
    `lớn nhất ${(dtMax / 1e6).toFixed(2)} MP`,
  );
  phep(`${ten}: cùng pha nhiễu (userSpaceOnUse + seed cố định)`, phaOk);
  if (phaiChia) {
    // Khổ > trần một tài liệu: KHÔNG chia tức là tái đúng bug «nét trắng 60 MP».
    phep(`${ten}: phải chia ≥ 2 cửa sổ (một tài liệu là vượt trần)`, cua.length >= 2);
  }
}

function nuaTS(): void {
  console.log('— NỬA TS: brush/filter ở các khổ của ma trận —');
  soatBrushKho('brush 60,2 MP (6336×9504 — ca thật Đại ca)', 6336, 9504, true);
  soatBrushKho('brush 44,8 MP (5464×8192 — khổ ảnh demo nửa engine)', 5464, 8192, true);
  soatBrushKho('brush 17,6 MP (4200×4200 — CỐ Ý vượt trần filter cũ 17 MP)', 4200, 4200, true);
  soatBrushKho('brush 14,7 MP (3200×4600 — khổ vừa)', 3200, 4600, false);

  // ĐƯỜNG SẢN XUẤT phải còn đi qua planner: bỏ designGrainCuaSo = tái bug cũ nguyên con.
  const raster = readFileSync(join(APP, 'src', 'lib', 'designRaster.ts'), 'utf8');
  phep(
    'designRaster còn đi qua planner cửa sổ (chiaCuaSoGrain + taiLieuGrainCuaSo)',
    raster.includes("from './designGrainCuaSo'") &&
      raster.includes('chiaCuaSoGrain(') &&
      raster.includes('taiLieuGrainCuaSo('),
  );
  phep(
    'designRaster không khai vùng filter full-khung (chính con số đã giết nét 60 MP)',
    !raster.includes('filterUnits="userSpaceOnUse" x="0" y="0" width="${env.w}" height="${env.h}"'),
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════ */

const dumpOnlyIdx = process.argv.indexOf('--dump-only');
if (dumpOnlyIdx >= 0) {
  // Chế độ phục vụ test python chạy TAY một mình: chỉ đổ số TS rồi thoát.
  const duong = process.argv[dumpOnlyIdx + 1];
  if (!duong) {
    console.error('✗ --dump-only cần đường dẫn file ra');
    process.exit(2);
  }
  writeFileSync(duong, JSON.stringify(dumpCollage(), null, 1));
  console.log(`đã đổ số TS vào ${duong}`);
  process.exit(0);
}

console.log('— GATE khổ to lớn: ma trận preview=export 45–60 MP, cả 3 mode —');
nuaTS();

console.log('— NỬA ENGINE: render thật preview↔export (EDIT PHOTOS · CANVAS · COLLAGE) —');
const dumpPath = join(mkdtempSync(join(tmpdir(), 'khotolon-')), 'dump.json');
writeFileSync(dumpPath, JSON.stringify(dumpCollage(), null, 1));
const py = resolve(ROOT, 'engine', '.venv', 'bin', 'python');
const r = spawnSync(py, [resolve(ROOT, 'engine', 'tests', 'test_khotolon_matran.py'), dumpPath], {
  cwd: resolve(ROOT, 'engine'),
  encoding: 'utf8',
});
process.stdout.write(r.stdout ?? '');
process.stderr.write(r.stderr ?? '');
const ket = (r.stdout ?? '').match(/PY_KETQUA phep=(\d+) hong=(\d+)/);
if (r.status !== 0 || !ket) {
  // Nửa engine đổ vỡ không biên lai — tính là MỘT phép đỏ để con số cuối không nói dối.
  soPhep += ket ? Number(ket[1]) : 1;
  soHong += ket ? Number(ket[2]) : 1;
  if (ket && Number(ket[2]) === 0) soHong += 1; // exit ≠ 0 mà biên lai nói sạch: vẫn đỏ
} else {
  soPhep += Number(ket[1]);
  soHong += Number(ket[2]);
}

if (soPhep === 0) {
  console.error('✗ 0 phép thử — chính gate hỏng.');
  process.exit(1);
}
console.log(`${soHong === 0 ? '✔' : '✗'} check-khotolon: ${soPhep} phép thử · ${soHong} ✗`);
process.exit(soHong === 0 ? 0 : 1);
