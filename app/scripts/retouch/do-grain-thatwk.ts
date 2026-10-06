/**
 * DỰNG BỘ NGHIỆM THU WKWebView CHO RUN RÁP KHỔ LỚN — mũi A2 27/08/2026.
 *
 *   npx tsx scripts/retouch/do-grain-thatwk.ts <file-html-ra> [duong-dan-session]
 *
 * KHÔNG phải gate (WKWebView không sống trong CI node) — đây là bộ ĐO tay, chạy qua
 * `app/scripts/webkit/wk_harness.swift`. Nó lấy ĐÚNG nét bút chì thật của Đại ca từ
 * design-session.json, dựng hai bộ tài liệu SVG bằng CHÍNH các hàm sản xuất:
 *
 *   · CŨ  — một tài liệu, vùng filter full-khung 6336×7920 (đường designRaster trước 27/08);
 *   · MỚI — các cửa sổ `chiaCuaSoGrain` + `taiLieuGrainCuaSo` (đường designRaster hiện tại);
 *
 * rồi file HTML sinh ra vẽ cả hai lên canvas 6336×7920 và đo alpha dọc theo nét. Kỳ vọng:
 * CŨ 0 điểm có mực (đúng bệnh «brush mất») · MỚI đủ mực dọc nét. Kết quả lần đo 27/08/2026
 * trên máy Đại ca: `cu = 0/24 maxA=0` · `moi = 24/24 maxA=197` (5 cửa sổ, σ=30.4, grainPx=8).
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { brushWidthPx, type PaintStroke } from '../../src/lib/design';
import { extraOf, isVariable, kitRuns, ribbonPathD } from '../../src/lib/brushKit';
import { chiaCuaSoGrain, taiLieuGrainCuaSo } from '../../src/lib/designGrainCuaSo';

const W = 6336;
const H = 7920;
const MIN_SIDE = Math.min(W, H);

const outPath = process.argv[2] ?? '/tmp/wk_grain_that.html';
const sessionPath =
  process.argv[3] ??
  `${process.env.HOME}/Library/Application Support/com.actsone.retouchengine/sessions/design-session.json`;

const session = JSON.parse(readFileSync(sessionPath, 'utf8')) as {
  docs: Record<string, { layers: Array<{ kind: string; strokes?: PaintStroke[] }> }>;
};
const doc = Object.values(session.docs).find((d) => d.layers.some((l) => l.kind === 'paint'));
if (!doc) throw new Error('Session không có layer paint nào — cần đúng session thật của Đại ca.');
const strokes = doc.layers.find((l) => l.kind === 'paint')!.strokes!;

const runs = kitRuns(strokes, MIN_SIDE);
const run = runs.find((r) => r.grainPx > 0);
if (!run) throw new Error('Nét trong session không phải run ráp (grainPx = 0) — bộ đo này vô nghĩa.');

// Chép nhánh variable của runPathsMarkup (designRaster) — 3 dòng, số liệu đi qua CHUNG brushKit.
let paths = '';
for (const s of run.strokes) {
  const d = isVariable(s)
    ? ribbonPathD(s.pts, extraOf(s).sw ?? [], W, H, brushWidthPx(s, MIN_SIDE) / 2)
    : '';
  paths += `<path d="${d}" fill="${s.color}" fill-opacity="${s.opacity}" stroke="none"/>`;
}

// CŨ: đúng cấu trúc grainRunBody trước 27/08 — vùng filter full-khung.
const soft = run.sigma > 0.05;
const blur = soft ? `<feGaussianBlur in="pkSpeckled" stdDeviation="${run.sigma}"/>` : '';
const cu =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
  `<filter id="f" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">` +
  `<feTurbulence type="fractalNoise" baseFrequency="0.057" numOctaves="3" seed="7" result="pkNoise"/>` +
  `<feDisplacementMap in="SourceGraphic" in2="pkNoise" scale="${run.grainPx}" xChannelSelector="R" yChannelSelector="G" result="pkRough"/>` +
  `<feComponentTransfer in="pkNoise" result="pkGrain"><feFuncA type="linear" slope="0.45" intercept="0.55"/></feComponentTransfer>` +
  `<feComposite in="pkRough" in2="pkGrain" operator="in" result="pkSpeckled"/>` +
  blur +
  `</filter><g filter="url(#f)">${paths}</g></svg>`;

// MỚI: đúng đường sản xuất hiện tại.
const moi = chiaCuaSoGrain(W, 0, H, run.sigma, run.grainPx).map((cs) => ({
  top: cs.top,
  svg: taiLieuGrainCuaSo(W, cs, run, paths),
}));

// Điểm đo: đi dọc polyline của nét thật (bỏ hai đầu), toạ độ chuẩn hoá → px khung.
const pts = run.strokes[0].pts;
const probes: Array<[number, number]> = [];
const buoc = Math.max(2, 2 * Math.floor(pts.length / 2 / 25)); // ~24 điểm rải đều dọc polyline
for (let i = 4; i < pts.length - 4 && probes.length < 24; i += buoc) {
  const x = Math.round(pts[i] * W);
  const y = Math.round(pts[i + 1] * H);
  if (x >= 0 && x < W && y >= 0 && y < H) probes.push([x, y]); // điểm ngoài khung (nét vẽ lố mép) bỏ qua
}

const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>WK_GRAIN_THAT</title></head><body><script>
const CU = ${JSON.stringify(cu)};
const MOI = ${JSON.stringify(moi)};
const PROBES = ${JSON.stringify(probes)};
function loadImg(svg) {
  return new Promise((resolve) => {
    const img = new Image(); img.decoding = 'sync';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
(async () => {
  const out = {};
  async function demMuc(ve) {
    const cv = document.createElement('canvas'); cv.width = ${W}; cv.height = ${H};
    const cx = cv.getContext('2d');
    await ve(cx);
    let hits = 0, maxA = 0;
    for (const [X, Y] of PROBES) {
      const a = cx.getImageData(X, Y, 1, 1).data[3];
      if (a > 8) hits++;
      if (a > maxA) maxA = a;
    }
    cv.width = 1; cv.height = 1;
    return hits + '/' + PROBES.length + ' maxA=' + maxA;
  }
  out.cu = await demMuc(async (cx) => {
    const img = await loadImg(CU);
    if (img) cx.drawImage(img, 0, 0);
  });
  out.moi = await demMuc(async (cx) => {
    for (const w of MOI) {
      const img = await loadImg(w.svg);
      if (!img) { out.moiErr = 'onerror @' + w.top; continue; }
      cx.drawImage(img, 0, w.top);
    }
  });
  const s = JSON.stringify(out);
  document.title = 'WK_DONE';
  if (window.webkit && webkit.messageHandlers && webkit.messageHandlers.out)
    webkit.messageHandlers.out.postMessage(s);
  document.body.textContent = s;
})();
</script></body></html>`;
writeFileSync(outPath, html);
console.log(
  `✔ đã ghi ${outPath} — run sigma=${run.sigma} grainPx=${run.grainPx}, ${moi.length} cửa sổ, ${probes.length} điểm đo`,
);
