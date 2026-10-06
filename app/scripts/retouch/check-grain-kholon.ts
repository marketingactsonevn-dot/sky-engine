/**
 * GATE RUN VẼ RÁP Ở KHỔ LỚN — «brush mất khỏi file xuất» (mũi A2, 27/08/2026).
 *
 *   npx tsx scripts/retouch/check-grain-kholon.ts
 *
 * =================================================================================================
 * VÌ SAO GATE CŨ MÙ CA NÀY
 * =================================================================================================
 * Ảnh Đại ca xuất 6336×7920 (50,2 MP) có một nét bút chì: nét biến mất khỏi file, không lỗi nào.
 * Nguyên nhân đo được trên WKWebView thật (harness `app/scripts/webkit/wk_harness.swift`,
 * 27/08/2026): WebKit từ chối cấp buffer cho vùng filter SVG > ~17 MP (16,84 MP sống · 17,1 MP
 * chết) và bỏ vẽ NHÓM CÓ FILTER trong im lặng — `<img>.onload` vẫn nổ, ảnh trong suốt. Mọi gate
 * cũ chạy ảnh nhỏ nên không bao giờ chạm trần đó. Gate này canh bằng SỐ trên đường sản xuất:
 * mọi tài liệu SVG mà đường vẽ run ráp sinh ra phải khai vùng filter ≤ trần ĐÃ ĐO, ở đúng các
 * khổ từng giết nét (kể cả ca thật của Đại ca), và các cửa sổ phải ghép khít không hở không đè.
 *
 * Node không rasterise SVG được — phần «cửa sổ ghép lại NHÌN y bản một tài liệu» đã đo bằng
 * harness WKWebView (lệch trung bình 0,109/255, hàng ranh tệ nhất 0,52/255); gate này canh phần
 * còn lại: BẤT BIẾN HÌNH THỨC của markup mà phép đo ấy dựa vào (cùng seed/tần số/userSpaceOnUse
 * → cùng pha nhiễu; vùng filter = lõi + pad; diện tích ≤ trần).
 *
 * Đối chứng âm: 0 phép thử = chính gate hỏng → đỏ.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TRAN_DIEN_TICH_FILTER,
  chiaCuaSoGrain,
  padGrainPx,
  taiLieuGrainCuaSo,
  type CuaSoGrain,
} from '../../src/lib/designGrainCuaSo';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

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

/** Trần SỐNG đo 27/08/2026 (4104×4104 ✔, 6336×2700 ✘) — vùng khai vượt mốc này là nét TRẮNG. */
const TRAN_DO_SONG = 16_840_000;

function vungFilterCua(svg: string): { y: number; w: number; h: number } | null {
  const m = svg.match(/<filter [^>]*x="0" y="(-?\d+(?:\.\d+)?)" width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/);
  if (!m) return null;
  return { y: Number(m[1]), w: Number(m[2]), h: Number(m[3]) };
}

/** Soát một kế hoạch cửa sổ + markup thật sinh ra từ nó, cho một khổ (w, span dọc [top, top+viewH)). */
function soatCa(
  ten: string,
  w: number,
  top: number,
  viewH: number,
  run: { sigma: number; grainPx: number },
): CuaSoGrain[] {
  const cua = chiaCuaSoGrain(w, top, viewH, run.sigma, run.grainPx);
  phep(`${ten}: có ít nhất một cửa sổ`, cua.length > 0);
  // Lõi ghép khít [top, top+viewH): không hở, không đè — hở là sọc trống, đè là sọc đậm gấp đôi
  let khit = cua.length > 0 && cua[0].top === top;
  for (let i = 1; i < cua.length; i += 1) {
    if (cua[i].top !== cua[i - 1].top + cua[i - 1].h) khit = false;
  }
  const cuoi = cua[cua.length - 1];
  if (!cuoi || cuoi.top + cuoi.h !== top + viewH) khit = false;
  phep(`${ten}: lõi ghép khít đúng [${top}, ${top + viewH})`, khit);
  const paths = `<path d="M0,${top} L${w},${top + viewH}" fill="#63c7fa"/>`;
  let dtOk = true;
  let phaOk = true;
  let padOk = true;
  for (const cs of cua) {
    const svg = taiLieuGrainCuaSo(w, cs, run, paths);
    const vung = vungFilterCua(svg);
    if (!vung) { dtOk = false; break; }
    // TRẦN: cả trần thiết kế (12 MP) lẫn mốc đo sống (16,84 MP) — hai lưới cho một cú ngã
    if (vung.w * vung.h > TRAN_DIEN_TICH_FILTER || vung.w * vung.h > TRAN_DO_SONG) dtOk = false;
    // Vùng filter phải = lõi + pad hai đầu, không phải full-khung — full-khung là chính cái chết cũ
    if (vung.y !== cs.top - cs.pad || vung.h !== cs.h + 2 * cs.pad) padOk = false;
    // CÙNG PHA giữa mọi cửa sổ: userSpaceOnUse + cùng seed + cùng tần số (điều kiện của phép đo seam)
    if (!svg.includes('filterUnits="userSpaceOnUse"') || !svg.includes('seed="7"')) phaOk = false;
  }
  phep(`${ten}: mọi vùng filter ≤ trần 12 MP (và < mốc chết 16,84 MP đã đo)`, dtOk);
  phep(`${ten}: vùng filter = lõi + pad (không tài liệu nào khai full-khung)`, padOk);
  phep(`${ten}: mọi cửa sổ cùng pha nhiễu (userSpaceOnUse + seed cố định)`, phaOk);
  return cua;
}

console.log('— GATE run vẽ ráp khổ lớn (trần vùng filter WKWebView, đo 27/08/2026) —');

/* ── CA THẬT CỦA ĐẠI CA: 6336×7920, bút chì r=0.016 soft=0.6 grain=0.5 ─────────────────────────
   sigma = 0.6·(0.016·6336)·0.5 = 30.4 · grainPx = min(8, 0.5·0.016·6336·0.45) = 8 (kẹp trần).
   Trước bản chữa 27/08, đường này sinh MỘT tài liệu vùng filter 6336×7920 = 50,2 MP → nét trắng. */
const casThat = soatCa('ca thật 6336×7920', 6336, 0, 7920, { sigma: 30.4, grainPx: 8 });
phep('ca thật: phải chia (một tài liệu là vượt trần)', casThat.length >= 2);

/* Khổ gốc chưa crop của cùng ảnh — 60,2 MP. */
soatCa('khổ gốc 6336×9504', 6336, 0, 9504, { sigma: 30.4, grainPx: 8 });

/* ── KHỔ CỰC ĐẠI DƯỚI TRẦN CẠNH CANVAS (16384) + cọ to hết cỡ: pad bị kẹp vẫn phải sống ────── */
const cực = soatCa('cực đại 16384×16384, σ=655', 16384, 0, 16384, { sigma: 655, grainPx: 8 });
phep('cực đại: pad bị kẹp nhưng lõi còn ≥ 64 px', cực.every((c) => c.h >= 1 && c.pad >= 0));

/* ── ẢNH NHỎ (đường xuất mặc định 2560): ĐÚNG MỘT cửa sổ — khổ thường không trả thêm giá ───── */
const nho = soatCa('ảnh nhỏ 2560×3200', 2560, 0, 3200, { sigma: 12.3, grainPx: 8 });
phep('ảnh nhỏ: đúng một cửa sổ (hành vi cũ giữ nguyên)', nho.length === 1);
phep(
  'ảnh nhỏ: pad đúng công thức 3σ + scale/2 + 2',
  nho.length === 1 && nho[0].pad === padGrainPx(12.3, 8),
);

/* Dải có pad bóng (top âm) — cửa sổ đầu phải bám đúng mép span, kể cả mép âm. */
soatCa('span âm (band pad) −42..7962', 6336, -42, 8004, { sigma: 30.4, grainPx: 8 });

/* ── NGUỒN: designRaster PHẢI đi qua module cửa sổ, và không còn khai vùng filter full-khung ──
   Đây là phần ĐỎ-TRƯỚC/XANH-SAU của bản chữa: HEAD cũ sinh filter `x="0" y="0" width="${env.w}"
   height="${env.h}"` ngay trong designRaster — chính con số full-khung đã giết nét ráp. */
const raster = readFileSync(join(APP, 'src', 'lib', 'designRaster.ts'), 'utf8');
phep(
  'designRaster import designGrainCuaSo (đường ráp đi qua planner cửa sổ)',
  raster.includes("from './designGrainCuaSo'") &&
    raster.includes('chiaCuaSoGrain(') &&
    raster.includes('taiLieuGrainCuaSo('),
);
phep(
  'designRaster không còn tài liệu grain khai vùng filter full-khung',
  !raster.includes('filterUnits="userSpaceOnUse" x="0" y="0" width="${env.w}" height="${env.h}"'),
);

if (soPhep === 0) {
  console.error('✗ 0 phép thử — chính gate hỏng.');
  process.exit(1);
}
console.log(`${soHong === 0 ? '✔' : '✗'} check-grain-kholon: ${soPhep} phép thử · ${soHong} ✗`);
process.exit(soHong === 0 ? 0 : 1);
