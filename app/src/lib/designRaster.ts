/**
 * BỘ RASTER CỦA TAB THIẾT KẾ — hai việc, một file (thay khối 05/09/2026).
 *
 *   1. `dungBitmapVe` — nét cọ (layer `paint`) ra bitmap canvas2d: tẩy = `destination-out`, biên mềm
 *      = chiêu shadowBlur, vân ráp (feTurbulence) = tài liệu SVG độc lập qua PLANNER CỬA SỔ
 *      (`designGrainCuaSo`). Khung xem lẫn file xuất cùng gọi hàm này (lớp `SkyVe` trong
 *      `components/design/doiTuong.ts` vẽ đúng bitmap ấy), nên nét trên màn hình và nét trong
 *      file là cùng một hàm — chỉ khác `W×H`.
 *   2. `renderDesignLayerRaster` — cửa vào của đường xuất, chữ ký GIỮ NGUYÊN cho `designRender`
 *      (`buildDesignLayers` / `buildKenhDesignLayers`). Ruột nay là Fabric.js: nạp động, rồi
 *      `components/design/xuat.ts` dựng CHÍNH các đối tượng đang vẽ trên màn hình vào một
 *      `StaticCanvas` ở khổ khung sửa và nhân hệ số khổ qua CTM.
 *
 * ==============================================================================================
 * VÌ SAO KHÔNG CÒN COMPOSITOR PER-LAYER 1 600 DÒNG Ở ĐÂY
 * ==============================================================================================
 * Bản 07/08 sinh ra vì WKWebView không render <svg> lồng foreignObject / <img> data lớn / <mask>:
 * nó mount `<DesignOverlay staticDoc>` (DOM/CSS) rồi trích từng layer sang canvas2d + SVG độc lập —
 * tức HAI bộ vẽ cho một tài liệu, và sổ lỗi ghi đúng cái giá: nền chữ IoU 0,9095, nền emoji/chữ
 * cong là hộp, bù `trak`/baseline hai lần. Nay màn hình cũng vẽ bằng canvas2d (Fabric) nên
 * không còn gì để «trích»: `xuat.ts` chỉ đổi khổ. Ma trận ✔/✘ WKWebView vẫn đúng và vẫn được tôn
 * trọng: chỉ canvas2d + SVG ĐỘC LẬP qua Image (vân ráp), không foreignObject, không <mask>.
 *
 * Gate đọc NGUỒN file này: `check:grain` + `check:khotolon` đòi `from './designGrainCuaSo'`,
 * `chiaCuaSoGrain(` + `taiLieuGrainCuaSo(` và KHÔNG có tài liệu grain khai vùng filter full-khung —
 * chính con số full-khung đã giết nét ở file > 17 MP (27/08).
 */
import { brushWidthPx, strokePathD, type DesignDoc, type PaintLayer, type PaintStroke } from './design';
import { hienThat } from './designCay';
import { extraOf, isVariable, kitRuns, ribbonPathD, type KitRun } from './brushKit';
import { chiaCuaSoGrain, taiLieuGrainCuaSo } from './designGrainCuaSo';
import { hexToRgba } from './designCss';
import { getLang, translate } from './i18n';
import { scrubXmlMarkup } from './xmlSafe';
import { napFabric } from '../components/design/napFabric';
import type { DesignLayerPng } from './designRender';

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — `designRender` chép `message` vào câu lỗi xuất.
 *  Khoá tiếng Anh, bản VI ở `i18n.retouch.ts` (khối câu lỗi vẽ/xuất Thiết kế); tên `tr` để
 *  `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

/**
 * "Tài liệu SVG này SAI, không phải MÁY YẾU" — gặp lớp lỗi này thì DỪNG, đừng thử lại ở khổ
 * khác: nó hỏng y hệt ở mọi khổ. `designRender` re-export cho caller cũ.
 */
export class DesignSvgInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DesignSvgInvalidError';
  }
}

/* ================================================================================================
 * SVG ĐỘC LẬP → Image (vân ráp) — cùng phép chẩn đoán DOMParser để lỗi nói đúng bệnh
 * ============================================================================================== */

function diagnoseSvg(svg: string): string | null {
  try {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const err = doc.querySelector('parsererror');
    if (!err) return null;
    return (err.textContent ?? 'tài liệu SVG không hợp lệ').trim().replace(/\s+/g, ' ').slice(0, 300);
  } catch {
    return null;
  }
}

export async function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  let url: string;
  try {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    throw new DesignSvgInvalidError('markup lớp design chứa một nửa cặp surrogate mồ côi (URIError: URI malformed)');
  }
  const img = new Image();
  img.decoding = 'sync';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => {
      const detail = diagnoseSvg(svg);
      reject(
        detail === null
          ? new Error(
              tr('The browser refused to rasterise an SVG piece of the design layer ({kb} KB).', {
                kb: (svg.length / 1e3).toFixed(0),
              }),
            )
          : new DesignSvgInvalidError(detail),
      );
    };
    img.src = url;
  });
  return img;
}

/* ================================================================================================
 * NÉT CỌ → CANVAS
 * ============================================================================================== */

/** Môi trường một lượt vẽ nét: khổ px đang vẽ + cạnh ngắn (mọi bán kính cọ tính theo nó). */
export interface MoiTruongVe {
  w: number;
  h: number;
  minSide: number;
}

/**
 * Escape giá trị đổ vào attribute bằng nối chuỗi — màu nét là CHUỖI qua tay người dùng, một dấu
 * nháy trong đó là một đường tiêm cắt đứt attribute. Path/opacity/width là số nhà mình sinh.
 */
function escAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Markup các path của một loạt — cho tài liệu cửa sổ vân ráp. */
function runPathsMarkup(run: KitRun, env: MoiTruongVe): string {
  let out = '';
  for (const s of run.strokes) {
    const ink = run.mode === 'erase' ? '#000000' : escAttr(s.color);
    if (isVariable(s)) {
      const d = ribbonPathD(s.pts, extraOf(s).sw ?? [], env.w, env.h, brushWidthPx(s, env.minSide) / 2);
      out += `<path d="${d}" fill="${ink}" fill-opacity="${s.opacity}" stroke="none"/>`;
    } else {
      const d = strokePathD(s.pts, env.w, env.h);
      const cap = s.tip === 'flat' ? 'square' : 'round';
      const join = s.tip === 'flat' ? 'miter' : 'round';
      const miter = s.tip === 'flat' ? ' stroke-miterlimit="2"' : '';
      out +=
        `<path d="${d}" fill="none" stroke="${ink}" stroke-opacity="${s.opacity}" ` +
        `stroke-width="${brushWidthPx(s, env.minSide)}" stroke-linecap="${cap}" stroke-linejoin="${join}"${miter}/>`;
    }
  }
  return out;
}

const path2dCache = new Map<string, Path2D>();
function pathOf(d: string): Path2D {
  let p = path2dCache.get(d);
  if (!p) {
    p = new Path2D(d);
    if (path2dCache.size > 512) path2dCache.clear();
    path2dCache.set(d, p);
  }
  return p;
}

/**
 * Vẽ MỘT loạt nét (không ráp) lên `c`. `s` = thang CTM hiện tại (px cảnh → px thiết bị): bóng
 * của canvas không ăn CTM nên `shadowBlur` và offset «vẽ-xa» phải nhân `s`. Với bitmap thiết bị
 * (`dungBitmapVe`) s = 1; với nét NHÁP vẽ thẳng trong `_render` của Fabric thì s = retina × zoom.
 *
 * Tẩy: `destination-out` TRÊN CHÍNH bitmap của layer — tẩy chỉ khoét layer mình, đúng ngữ nghĩa
 * <mask> cũ. Dạ quang: `multiply`. Biên mềm: hình thật vẽ HẲN ngoài mép trái, bóng kéo về chỗ
 * thật — bóng chính là nét mềm; σ canvas = shadowBlur/2, còn `run.sigma` là stdDeviation của
 * feGaussianBlur ⇒ nhân 2.
 */
export function veLoatNet(c: CanvasRenderingContext2D, run: KitRun, env: MoiTruongVe, s = 1): void {
  const gco: GlobalCompositeOperation = run.mode === 'erase' ? 'destination-out' : run.multiply ? 'multiply' : 'source-over';
  const soft = run.sigma > 0.05;
  for (const st of run.strokes) {
    const ink = run.mode === 'erase' ? '#000000' : st.color;
    const variable = isVariable(st);
    const d = variable
      ? ribbonPathD(st.pts, extraOf(st).sw ?? [], env.w, env.h, brushWidthPx(st, env.minSide) / 2)
      : strokePathD(st.pts, env.w, env.h);
    if (!d) continue;
    c.save();
    c.globalCompositeOperation = gco;
    if (soft) {
      const off = (c.canvas.width + c.canvas.height) / s + env.w + Math.ceil(run.sigma) * 6 + 64;
      c.translate(-off, 0);
      c.shadowColor = hexToRgba(ink, st.opacity);
      c.shadowBlur = run.sigma * 2 * s;
      c.shadowOffsetX = off * s;
      c.shadowOffsetY = 0;
    }
    const p = pathOf(d);
    if (variable) {
      // Chỉ bóng hiện khi mềm — màu thật nằm ở shadowColor; hình vẽ-xa tô đen cho có alpha.
      c.fillStyle = soft ? '#000000' : ink;
      if (!soft) c.globalAlpha *= st.opacity;
      c.fill(p);
    } else {
      c.strokeStyle = soft ? '#000000' : ink;
      if (!soft) c.globalAlpha *= st.opacity;
      c.lineWidth = brushWidthPx(st, env.minSide);
      c.lineCap = st.tip === 'flat' ? 'square' : 'round';
      c.lineJoin = st.tip === 'flat' ? 'miter' : 'round';
      if (st.tip === 'flat') c.miterLimit = 2;
      c.stroke(p);
    }
    c.restore();
  }
}

/** Một dải bitmap của layer vẽ, px THIẾT BỊ: hàng [top, top+h) của bitmap W×H. */
export interface DaiBitmapVe {
  top: number;
  h: number;
  cv: HTMLCanvasElement;
}

interface KeHoachDai {
  env: MoiTruongVe;
  runs: KitRun[];
  dai: Array<{ top: number; h: number; cv: HTMLCanvasElement; c: CanvasRenderingContext2D }>;
}

/** Chia dải + cấp canvas cho một lượt dựng — phần chung của hai đường đồng bộ/bất đồng bộ. */
function keHoachDai(layer: PaintLayer, W: number, H: number, ceiling: number): KeHoachDai {
  const w = Math.max(1, Math.round(W));
  const h = Math.max(1, Math.round(H));
  const env: MoiTruongVe = { w, h, minSide: Math.min(w, h) };
  const runs = kitRuns(layer.strokes, env.minSide);
  const soDai = Math.max(1, Math.ceil(h / Math.max(256, ceiling)));
  const dai: KeHoachDai['dai'] = [];
  for (let b = 0; b < soDai; b += 1) {
    const top = Math.floor((b * h) / soDai);
    const bottom = Math.floor(((b + 1) * h) / soDai);
    const bandH = bottom - top;
    if (bandH <= 0) continue;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = bandH;
    const c = cv.getContext('2d');
    if (!c) throw new Error(tr('Could not open a 2D canvas for the paint layer.'));
    c.translate(0, -top);
    dai.push({ top, h: bandH, cv, c });
  }
  return { env, runs, dai };
}

/**
 * Dựng bitmap ĐỒNG BỘ khi không có loạt ráp — trả `null` nếu có (người gọi rơi sang `dungBitmapVe`).
 * Vì sao có đường đồng bộ: nét vừa CHỐT phải có mặt ngay trong khung hình kế tiếp; bản nháp đã
 * xoá lúc nhả tay, nếu bitmap về muộn một microtask là mất nét trong đúng một khung — nhìn thấy.
 */
export function dungBitmapVeDongBo(layer: PaintLayer, W: number, H: number, ceiling: number): DaiBitmapVe[] | null {
  const kh = keHoachDai(layer, W, H, ceiling);
  if (kh.runs.some((r) => r.grainPx > 0)) return null;
  for (const d of kh.dai) for (const run of kh.runs) veLoatNet(d.c, run, kh.env, 1);
  return kh.dai.map(({ top, h, cv }) => ({ top, h, cv }));
}

/**
 * Dựng bitmap của MỘT layer vẽ ở khổ px thiết bị `W×H` (khung × thang). Chia dải khi `H` vượt
 * `ceiling` (trần canvas webview): mỗi dải một canvas, vẽ độc lập — nét/tẩy đi qua ranh dải đúng
 * vì mọi loạt được vẽ lại trọn vẹn cho từng dải với `translate(0, −top)`.
 *
 * Vân ráp đi qua planner cửa sổ: vùng filter của MỖI tài liệu ≤ trần WebKit (12 MP), lõi ghép
 * khít, cùng pha nhiễu — số đo + lý do ở đầu `designGrainCuaSo.ts`.
 */
export async function dungBitmapVe(layer: PaintLayer, W: number, H: number, ceiling: number): Promise<DaiBitmapVe[]> {
  const kh = keHoachDai(layer, W, H, ceiling);
  const { env, runs } = kh;
  const grainPaths = new Map<number, string>();
  for (let i = 0; i < runs.length; i += 1) {
    if (runs[i].grainPx > 0) grainPaths.set(i, runPathsMarkup(runs[i], env));
  }
  for (const d of kh.dai) {
    const c = d.c;
    for (let i = 0; i < runs.length; i += 1) {
      const run = runs[i];
      const paths = grainPaths.get(i);
      if (paths) {
        c.save();
        c.globalCompositeOperation = run.mode === 'erase' ? 'destination-out' : run.multiply ? 'multiply' : 'source-over';
        /* Lõi ghép khít, không chồng ⇒ vẽ tuần tự cũng đúng cho cả erase lẫn multiply. */
        for (const cs of chiaCuaSoGrain(env.w, d.top, d.h, run.sigma, run.grainPx)) {
          const grain = await loadSvgImage(scrubXmlMarkup(taiLieuGrainCuaSo(env.w, cs, run, paths)));
          c.drawImage(grain, 0, cs.top);
        }
        c.restore();
        continue;
      }
      veLoatNet(c, run, env, 1);
    }
  }
  return kh.dai.map(({ top, h, cv }) => ({ top, h, cv }));
}

/** Nét NHÁP (đang kéo, chưa vào store) vẽ thẳng lên ctx đang mang CTM — không vân ráp (đắt). */
export function veNetNhap(c: CanvasRenderingContext2D, stroke: PaintStroke, env: MoiTruongVe, s: number): void {
  for (const run of kitRuns([stroke], env.minSide)) veLoatNet(c, run, env, s);
}

/* ================================================================================================
 * ĐƯỜNG XUẤT — chữ ký giữ nguyên cho designRender
 * ============================================================================================== */

export async function renderDesignLayerRaster(doc: DesignDoc, w: number, h: number, ceiling: number): Promise<DesignLayerPng> {
  if (!doc.layers.some((l) => hienThat(doc, l))) {
    throw new Error(tr('The design layer is empty — no layer is visible.'));
  }
  const F = await napFabric();
  if (!F) throw new Error(tr('Could not open a 2D canvas for the design layer.'));
  /* Import động: `xuat.ts` kéo cả cây `components/design` (Fabric) — chỉ nạp khi thật sự xuất,
     và cắt vòng import tĩnh designRaster ⇄ doiTuong (SkyVe nhập `dungBitmapVe` từ đây). */
  const { xuatLopDesign } = await import('../components/design/xuat');
  return xuatLopDesign(F, doc, w, h, ceiling);
}
