/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BÀN ĐO PIXEL — MẶT NẠ LỚP + HIỆU ỨNG THEO HÌNH (HM-RT-29) — CHẠY TRONG CHROME THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Phần thuần (khoảng cách Euclid, đổi hệ nét, style, nhãn lịch sử) ở gate jsdom `check:design:mask`.
 * File này hỏi câu về PIXEL — cần canvas 2D thật:
 *
 *   M1 · IDENTITY trong mã mới: khoá mới ở trạng thái TẮT (`alphaStroke.on=false`, `mask.on=false`…) ≡
 *        không có khoá (0 px, cả khung xem lẫn file).
 *   M2 · MÀN HÌNH = FILE cho từng hiệu ứng mới + mặt nạ, trên năm lớp Fabric (chữ, chữ cong, emoji,
 *        hình, ảnh), thẳng và xoay. So với KHE CÓ SẴN của chính ca ấy khi tắt hiệu ứng (khe cache Fabric
 *        ở hình xoay — bẫy 5 của LAYER-PRO) — hiệu ứng mới không được nới khe.
 *   M3 · VIỀN THEO HÌNH trên PNG hình tròn: vành đúng N px ±1 theo 16 hướng (cả đường chéo). ĐỐI CHỨNG
 *        DƯƠNG: vành VUÔNG (dãn Chebyshev, cách deque hai lượt của Compositor) cùng máy đo ra chéo ≈ N√2.
 *   M4 · MẶT NẠ: «ẩn hết» ⇒ 0 px phủ; nét ẩn khoét đúng dải; đảo ⇒ phần bù; tắt ⇒ ≡ không mặt nạ; bóng
 *        đổ bị cắt theo mặt nạ.
 *   M5 · ĐỘ ĐẶC 0 + viền theo hình ⇒ chỉ còn cái vành (lòng hình trống).
 *   M6 · PHỦ MÀU · BÓNG TRONG · VÁT NỔI: đổi đúng vùng (lòng hình), không lan ra ngoài.
 *   M7 · NỀN CLIPPING CÓ MẶT NẠ: layer bị cắt biến mất ở chỗ nền bị mặt nạ giấu.
 *   M8 · THỜI GIAN dựng một lượt (ảnh 400×400 cảnh, viền 10 px) ở thang 1 và 2.
 *   M10 · MẶT NẠ TỪ CÁC LỚP ĐANG CHỌN: nền raster dựng bằng `render` Fabric của lớp nguồn ⇒ lớp đích chỉ
 *        còn phần giao (IoU ≥ 0,98), độ mờ của nguồn không vào mặt nạ, màn hình = file.
 *   M9 · KHUNG KÉO (đường nóng): 40 layer thường vs 40 layer có viền + vát + mặt nạ, dời MỘT layer mỗi
 *        khung — cache Fabric phải giữ: layer mới không được dựng lại khi chỉ đổi vị trí.
 *
 * Mỗi phép ghi số; hàng mang khoá `loi` = ĐỎ (luật của `chay-ban-can.mjs`).
 * CHẠY: `npm run check:design:mask:that` (người lái `scripts/design/chay-lop-mat-na.mjs`).
 */
import { napFabric, type FabricMod } from '../components/design/napFabric';
import { makeEmoji, makeImage, makeShape, makeText, type DesignDoc, type DesignLayer } from '../lib/design';
import { khoangCach2, makeAlphaStroke, makeBevel, makeColorOverlay, makeInnerShadow, makeMask } from '../lib/designLopPro';
import { boLopPro } from '../components/design/lopPro';
import { dung, H, W, type Hang } from './layerProVanTay';

type Anh = Uint8ClampedArray;

function soLech(a: Anh, b: Anh, nguong = 3): { soPx: number; maxDelta: number } {
  let soPx = 0;
  let maxDelta = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aa = a[i + 3];
    const ab = b[i + 3];
    const d = Math.max(
      Math.abs((a[i] * aa) / 255 - (b[i] * ab) / 255),
      Math.abs((a[i + 1] * aa) / 255 - (b[i + 1] * ab) / 255),
      Math.abs((a[i + 2] * aa) / 255 - (b[i + 2] * ab) / 255),
      Math.abs(aa - ab),
    );
    if (d > maxDelta) maxDelta = d;
    if (d > nguong) soPx += 1;
  }
  return { soPx, maxDelta: Math.round(maxDelta) };
}

function phu(a: Anh): number {
  let n = 0;
  for (let i = 3; i < a.length; i += 4) if (a[i] > 8) n += 1;
  return n;
}

const px = (a: Anh, x: number, y: number): [number, number, number, number] => {
  const i = (Math.round(y) * W + Math.round(x)) * 4;
  return [a[i], a[i + 1], a[i + 2], a[i + 3]];
};

/** PNG hình tròn bán kính `r` (px nguồn) giữa nền trong suốt `n×n`. */
async function pngTron(n: number, r: number, mau = '#1e6bff'): Promise<string> {
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const x = c.getContext('2d');
  if (!x) throw new Error('canvas 2D');
  x.fillStyle = mau;
  x.beginPath();
  x.arc(n / 2, n / 2, r, 0, Math.PI * 2);
  x.fill();
  return c.toDataURL('image/png');
}

function hinh(o: Record<string, unknown> = {}): DesignLayer {
  return { ...makeShape('rectangle'), fill: '#1e6bff', ...o } as DesignLayer;
}

function mot(l: DesignLayer): DesignDoc {
  return { layers: [l] };
}

/* ── M1 ─────────────────────────────────────────────────────────────────────────────────────── */
async function m1(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const tron = await pngTron(200, 80);
  const ca: Array<[string, () => DesignLayer]> = [
    ['hình xoay + bóng', () => { const l = hinh({ size: 0.4, rotation: 20 }); l.fx.shadow.on = true; return l; }],
    ['chữ + nét', () => ({ ...makeText('SKY'), size: 0.6, strokeW: 6 }) as DesignLayer],
    ['ảnh PNG tròn', () => ({ ...makeImage(tron, 1), size: 0.5 }) as DesignLayer],
  ];
  for (const [ten, tao] of ca) {
    const goc = tao();
    const tat = tao();
    tat.fx = { ...tat.fx, alphaStroke: makeAlphaStroke(), innerShadow: makeInnerShadow(), overlay: makeColorOverlay(), bevel: makeBevel() };
    tat.mask = { ...makeMask('an'), on: false };
    for (const duong of ['manHinh', 'file'] as const) {
      const a = await dung(F, mot(goc), duong);
      const b = await dung(F, mot(tat), duong);
      const d = soLech(a, b, 0);
      out.push({ phep: `M1 IDENTITY · ${ten} · ${duong} · khoá mới TẮT ≡ không khoá`, soPx: d.soPx, ...(d.soPx ? { loi: 'khoá tắt vẫn đổi pixel' } : {}) });
    }
  }
  return out;
}

/* ── M2 ─────────────────────────────────────────────────────────────────────────────────────── */
async function m2(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const tron = await pngTron(200, 80);
  const lop: Array<[string, (rot: number) => DesignLayer]> = [
    ['chữ', (rot) => ({ ...makeText('SKY'), size: 0.6, color: '#1e6bff', rotation: rot }) as DesignLayer],
    ['chữ cong', (rot) => ({ ...makeText('Chữ cong'), size: 0.6, curve: 50, color: '#1e6bff', rotation: rot }) as DesignLayer],
    ['emoji', (rot) => ({ ...makeEmoji('🌸'), size: 0.35, rotation: rot }) as DesignLayer],
    ['hình', (rot) => hinh({ size: 0.4, shapeId: 'star', rotation: rot })],
    ['ảnh PNG tròn', (rot) => ({ ...makeImage(tron, 1), size: 0.5, rotation: rot }) as DesignLayer],
  ];
  const hieuUng: Array<[string, (l: DesignLayer) => void]> = [
    ['viền theo hình ngoài 10', (l) => { l.fx = { ...l.fx, alphaStroke: makeAlphaStroke({ on: true, width: 10, color: '#ffffff' }) }; }],
    ['viền theo hình giữa 8 + bóng', (l) => { l.fx = { ...l.fx, alphaStroke: makeAlphaStroke({ on: true, width: 8, pos: 'center', color: '#ff0000' }), shadow: { ...l.fx.shadow, on: true } }; }],
    ['viền trong 6 + phủ màu', (l) => { l.fx = { ...l.fx, alphaStroke: makeAlphaStroke({ on: true, width: 6, pos: 'inside', color: '#000000' }), overlay: makeColorOverlay({ on: true, color: '#34c759', opacity: 0.7 }) }; }],
    ['bóng trong + vát nổi', (l) => { l.fx = { ...l.fx, innerShadow: makeInnerShadow({ on: true }), bevel: makeBevel({ on: true, size: 10 }) }; }],
    ['mặt nạ ẩn nửa trái (nét mềm)', (l) => {
      const m = makeMask('hien');
      m.net = [{ mode: 'erase', pts: [0.25, -0.2, 0.25, 1.2], r: 0.3, color: '#ffffff', opacity: 1, soft: 0.5, tip: 'round' }];
      l.mask = m;
    }],
  ];
  for (const rot of [0, 20]) {
    for (const [tenL, taoL] of lop) {
      const nen = taoL(rot);
      const kheNen = soLech(await dung(F, mot(nen), 'manHinh'), await dung(F, mot(nen), 'file'));
      for (const [tenH, ap] of hieuUng) {
        const l = taoL(rot);
        ap(l);
        const a = await dung(F, mot(l), 'manHinh');
        const b = await dung(F, mot(l), 'file');
        const d = soLech(a, b);
        const khac = soLech(a, await dung(F, mot(nen), 'manHinh'));
        /* Chuẩn đỏ: thẳng (0°) phải 0 px như mọi đường có cache nguyên lưới; xoay: không nới khe có sẵn
           của CHÍNH lớp ấy quá 1 % phủ (khe ấy là lấy mẫu lại của cache Fabric, không phải của bộ vẽ). */
        const tran = rot === 0 ? kheNen.soPx : kheNen.soPx + Math.ceil(phu(a) * 0.01);
        out.push({
          phep: `M2 màn hình = file · ${tenL} ${rot}° · ${tenH}`,
          khePx: d.soPx,
          maxDelta: d.maxDelta,
          kheCoSan: kheNen.soPx,
          doiSoVoiTat: khac.soPx,
          ...(d.soPx > tran ? { loi: `khe ${d.soPx} px > trần ${tran}` } : {}),
          ...(khac.soPx === 0 ? { loi: 'ĐỐI CHỨNG: hiệu ứng bật mà ảnh không đổi' } : {}),
        });
      }
    }
  }
  return out;
}

/* ── M3 ─────────────────────────────────────────────────────────────────────────────────────── */
/** Bán kính MÉP 50 % theo 16 hướng (tia từ tâm, bước 0,05 px, nội suy song tuyến alpha). */
function doMep(a: Anh, cx: number, cy: number): number[] {
  const ra: number[] = [];
  for (let h = 0; h < 16; h += 1) {
    const g = (h * Math.PI * 2) / 16;
    let r = 0;
    let cuoi = 0;
    for (r = 0; r < 250; r += 0.05) {
      const x = cx + r * Math.cos(g);
      const y = cy + r * Math.sin(g);
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const A = (xx: number, yy: number) => a[(yy * W + xx) * 4 + 3];
      const al = A(x0, y0) * (1 - fx) * (1 - fy) + A(x0 + 1, y0) * fx * (1 - fy) + A(x0, y0 + 1) * (1 - fx) * fy + A(x0 + 1, y0 + 1) * fx * fy;
      if (al >= 128) cuoi = r;
    }
    ra.push(cuoi);
  }
  return ra;
}

/** Bề dày vành theo từng hướng = mép CÓ viền − mép KHÔNG viền của CÙNG hướng (khử méo lưới px của hình). */
function doVanh(a: Anh, goc: number[]): number[] {
  return doMep(a, W / 2, H / 2).map((r, i) => Math.round((r - goc[i]) * 100) / 100);
}

async function m3(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const tron = await pngTron(400, 150);
  // Ảnh 400×400 nguồn, size 0,5 × 520 = 260 px cảnh ⇒ bán kính cảnh 150 × 0,65 = 97,5.
  const goc = { ...makeImage(tron, 1), size: 0.5 } as DesignLayer;
  const trong = await dung(F, mot(goc), 'file');
  const mep0 = doMep(trong, W / 2, H / 2);
  const R0 = mep0.reduce((x, y) => x + y, 0) / mep0.length;
  for (const N of [4, 10, 20]) {
    const l = { ...makeImage(tron, 1), size: 0.5 } as DesignLayer;
    l.fx = { ...l.fx, alphaStroke: makeAlphaStroke({ on: true, width: N, color: '#ffffff' }) };
    for (const duong of ['file', 'manHinh'] as const) {
      const a = await dung(F, mot(l), duong);
      const v = doVanh(a, mep0);
      const lechMax = Math.max(...v.map((x) => Math.abs(x - N)));
      const truc = (v[0] + v[4] + v[8] + v[12]) / 4;
      const cheo = (v[2] + v[6] + v[10] + v[14]) / 4;
      out.push({
        phep: `M3 viền theo hình ${N} px · ${duong} · 16 hướng`,
        R0: Math.round(R0 * 100) / 100,
        min: Math.min(...v),
        max: Math.max(...v),
        truc: Math.round(truc * 100) / 100,
        cheo: Math.round(cheo * 100) / 100,
        ...(lechMax > 1 ? { loi: `vành lệch ${lechMax.toFixed(2)} px khỏi ${N}` } : {}),
      });
    }
  }
  // ĐỐI CHỨNG DƯƠNG: dãn VUÔNG (Chebyshev) 10 px trên cùng alpha — cùng máy đo phải thấy chéo ≈ 10√2.
  {
    const vuong = new Uint8ClampedArray(trong.length);
    const N = 10;
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      let m = 0;
      for (let dy = -N; dy <= N && m < 255; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -N; dx <= N; dx += 1) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          const al = trong[(yy * W + xx) * 4 + 3];
          if (al > m) m = al;
        }
      }
      vuong[(y * W + x) * 4 + 3] = m;
    }
    const v = doVanh(vuong, mep0);
    const cheo = (v[2] + v[6] + v[10] + v[14]) / 4;
    out.push({
      phep: 'M3b đối chứng dương · dãn VUÔNG 10 px (deque hai lượt) · chéo phải ≈ 14,1',
      truc: Math.round(((v[0] + v[4] + v[8] + v[12]) / 4) * 100) / 100,
      cheo: Math.round(cheo * 100) / 100,
      ...(cheo < 12.5 ? { loi: 'máy đo không thấy vành vuông dày ở chéo — mù' } : {}),
    });
  }
  // Khoảng cách Euclid thuần: đĩa bán kính 0 ở tâm ⇒ d² tại (3,4) = 25.
  {
    const Wd = 21;
    const d2 = khoangCach2(Wd, Wd, (i) => i === 10 * Wd + 10);
    out.push({ phep: 'M3c khoangCach2 · (10,10)→(13,14) = 25', d2: d2[14 * Wd + 13], ...(d2[14 * Wd + 13] !== 25 ? { loi: 'EDT sai' } : {}) });
  }
  return out;
}

/* ── M4 ─────────────────────────────────────────────────────────────────────────────────────── */
async function m4(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const base = () => hinh({ size: 0.5 });
  const khong = await dung(F, mot(base()), 'file');
  // «Ẩn hết»
  {
    const l = base();
    l.mask = makeMask('an');
    const a = await dung(F, mot(l), 'file');
    out.push({ phep: 'M4a mặt nạ «ẩn hết» ⇒ không còn px nào', phuPx: phu(a), ...(phu(a) ? { loi: 'ẩn hết mà còn px' } : {}) });
  }
  // Nét ẩn dọc giữa (cứng) — cột giữa hộp mất, hai bên còn.
  const netGiua = { mode: 'erase' as const, pts: [0.5, -0.1, 0.5, 1.1], r: 0.1, color: '#ffffff', opacity: 1, soft: 0, tip: 'round' as const };
  {
    const l = base();
    l.mask = { ...makeMask('hien'), net: [netGiua] };
    const a = await dung(F, mot(l), 'file');
    const giua = px(a, W / 2, H / 2)[3];
    const trai = px(a, W / 2 - 100, H / 2)[3];
    out.push({ phep: 'M4b nét ẩn dọc giữa · giữa α=0, cách 100 px α=255', giua, trai, ...(giua !== 0 || trai !== 255 ? { loi: 'nét ẩn không khoét đúng dải' } : {}) });
    // Đảo ⇒ phần bù.
    const d = base();
    d.mask = { ...makeMask('hien'), net: [netGiua], dao: true };
    const b = await dung(F, mot(d), 'file');
    const giuaD = px(b, W / 2, H / 2)[3];
    const traiD = px(b, W / 2 - 100, H / 2)[3];
    let tong = 0;
    let nPx = 0;
    for (let i = 3; i < a.length; i += 4) {
      if (khong[i] < 255) continue;
      nPx += 1;
      tong += Math.abs(a[i] + b[i] - 255) > 2 ? 1 : 0;
    }
    out.push({ phep: 'M4c đảo ⇒ phần bù (α + α_đảo = 255 trong hình)', giuaD, traiD, pxSai: tong, pxTrongHinh: nPx, ...(giuaD !== 255 || traiD !== 0 || tong > 0 ? { loi: 'đảo không ra phần bù' } : {}) });
  }
  // Tắt ⇒ ≡ không mặt nạ.
  {
    const l = base();
    l.mask = { ...makeMask('an'), on: false };
    const d = soLech(khong, await dung(F, mot(l), 'file'), 0);
    out.push({ phep: 'M4d mặt nạ TẮT ≡ không mặt nạ', soPx: d.soPx, ...(d.soPx ? { loi: 'tắt mà vẫn đổi' } : {}) });
  }
  // Bóng đổ bị cắt theo mặt nạ: hình + bóng rơi xuống, mặt nạ ẩn nửa DƯỚI ⇒ bóng dưới đáy hình mất.
  {
    const l = base();
    l.fx.shadow = { on: true, color: '#000000', dx: 0, dy: 60, blur: 4, opacity: 1 };
    const l2 = { ...l, mask: { ...makeMask('hien'), net: [{ mode: 'erase' as const, pts: [-0.2, 0.9, 1.2, 0.9], r: 0.5, color: '#ffffff', opacity: 1, soft: 0, tip: 'flat' as const }] } } as DesignLayer;
    const a = await dung(F, mot(l), 'file');
    const b = await dung(F, mot(l2), 'file');
    // Dưới đáy hình (hình 260 px giữa ⇒ đáy y = 390), bóng ở y ≈ 420.
    const coBong = px(a, W / 2, 420)[3];
    const hetBong = px(b, W / 2, 420)[3];
    out.push({ phep: 'M4e bóng đổ dựng từ hình ĐÃ nhân mặt nạ', bongKhongMatNa: coBong, bongCoMatNa: hetBong, ...(coBong < 200 || hetBong > 10 ? { loi: 'mặt nạ không cắt bóng' } : {}) });
  }
  return out;
}

/* ── M5 · M6 · M7 ──────────────────────────────────────────────────────────────────────────── */
async function m567(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  // M5: độ đặc 0 + viền 10 ⇒ tâm trống, vành còn.
  {
    const l = hinh({ size: 0.5, fillOpacity: 0 });
    l.fx = { ...l.fx, alphaStroke: makeAlphaStroke({ on: true, width: 10, color: '#ff0000' }) };
    const a = await dung(F, mot(l), 'file');
    const tam = px(a, W / 2, H / 2)[3];
    const vanh = px(a, W / 2 + 130 + 5, H / 2);
    out.push({ phep: 'M5 độ đặc 0 + viền theo hình ⇒ lòng trống, vành đỏ', alphaTam: tam, vanh: vanh.join(','), ...(tam !== 0 || vanh[0] < 240 || vanh[3] < 240 ? { loi: 'độ đặc 0 không chỉ còn vành' } : {}) });
  }
  // M6: phủ màu đỏ lên hình xanh ⇒ lòng đỏ, ngoài không đổi.
  {
    const l = hinh({ size: 0.5 });
    l.fx = { ...l.fx, overlay: makeColorOverlay({ on: true, color: '#ff0000', opacity: 1 }) };
    const a = await dung(F, mot(l), 'file');
    const tam = px(a, W / 2, H / 2);
    const ngoai = phu(a) - phu(await dung(F, mot(hinh({ size: 0.5 })), 'file'));
    out.push({ phep: 'M6a phủ màu · lòng hình thành đỏ, không lan ra ngoài', tam: tam.join(','), pxLan: ngoai, ...(tam[0] < 250 || tam[2] > 5 || ngoai !== 0 ? { loi: 'phủ màu sai vùng' } : {}) });
  }
  {
    const l = hinh({ size: 0.5, fill: '#808080' });
    l.fx = { ...l.fx, innerShadow: makeInnerShadow({ on: true, dx: 8, dy: 8, blur: 8, opacity: 1 }) };
    const a = await dung(F, mot(l), 'file');
    const tl = px(a, W / 2 - 125, H / 2 - 125)[0];
    const br = px(a, W / 2 + 125, H / 2 + 125)[0];
    const tam = px(a, W / 2, H / 2)[0];
    out.push({ phep: 'M6b bóng trong (dời xuống-phải) · góc trên-trái tối, góc dưới-phải + tâm giữ', tl, br, tam, ...(!(tl < 60 && Math.abs(br - 128) < 6 && Math.abs(tam - 128) < 3) ? { loi: 'bóng trong sai chỗ' } : {}) });
  }
  {
    const l = hinh({ size: 0.5, fill: '#808080' });
    l.fx = { ...l.fx, bevel: makeBevel({ on: true, size: 12, angle: 135, depth: 1 }) };
    const a = await dung(F, mot(l), 'file');
    const tl = px(a, W / 2 - 127, H / 2 - 60)[0];
    const br = px(a, W / 2 + 127, H / 2 + 60)[0];
    const tam = px(a, W / 2, H / 2)[0];
    out.push({ phep: 'M6c vát nổi (sáng từ trên-trái) · mép trái sáng, mép phải tối, tâm giữ', mepTrai: tl, mepPhai: br, tam, ...(!(tl > 160 && br < 90 && Math.abs(tam - 128) < 3) ? { loi: 'vát nổi sai hướng' } : {}) });
  }
  // M7: nền clipping có mặt nạ ẩn nửa phải ⇒ layer bị cắt mất nửa phải.
  {
    const nen = hinh({ id: 'nen', size: 0.6, fill: '#ffffff' });
    const cat = hinh({ id: 'cat', size: 0.9, fill: '#ff0000', clipped: true });
    const nenMN = { ...nen, mask: { ...makeMask('hien'), net: [{ mode: 'erase' as const, pts: [0.75, -0.2, 0.75, 1.2], r: 0.26, color: '#ffffff', opacity: 1, soft: 0, tip: 'flat' as const }] } } as DesignLayer;
    const a = await dung(F, { layers: [nen, cat] }, 'file');
    const b = await dung(F, { layers: [nenMN, cat] }, 'file');
    const phaiA = px(a, W / 2 + 120, H / 2);
    const phaiB = px(b, W / 2 + 120, H / 2);
    const traiB = px(b, W / 2 - 120, H / 2);
    out.push({
      phep: 'M7 nền clipping có mặt nạ · bên phải (bị giấu) mất cả lớp bị cắt',
      phaiKhongMN: phaiA.join(','),
      phaiCoMN: phaiB.join(','),
      traiCoMN: traiB.join(','),
      ...(phaiA[3] < 250 || phaiB[3] > 5 || traiB[0] < 250 ? { loi: 'mặt nạ của nền không vào hình cắt' } : {}),
    });
  }
  return out;
}

/* ── M8 ─────────────────────────────────────────────────────────────────────────────────────── */
async function m8(): Promise<Hang[]> {
  const out: Hang[] = [];
  const hop = { x: -200, y: -200, w: 400, h: 400 };
  const ve = (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#1e6bff';
    c.beginPath();
    c.arc(0, 0, 180, 0, Math.PI * 2);
    c.fill();
  };
  for (const s of [1, 2]) {
    for (const [ten, fx] of [
      ['viền theo hình 10', { alphaStroke: makeAlphaStroke({ on: true, width: 10 }) }],
      ['phủ màu + bóng trong + vát', { overlay: makeColorOverlay({ on: true }), innerShadow: makeInnerShadow({ on: true }), bevel: makeBevel({ on: true }) }],
      ['mặt nạ 20 nét', {}],
    ] as const) {
      const lop = makeShape('rectangle');
      const mask = ten === 'mặt nạ 20 nét'
        ? { ...makeMask('hien'), net: Array.from({ length: 20 }, (_, i) => ({ mode: 'erase' as const, pts: [i / 20, 0, i / 20 + 0.05, 1], r: 0.02, color: '#ffffff', opacity: 1, soft: 0.5, tip: 'round' as const })) }
        : undefined;
      const mau: number[] = [];
      for (let lan = 0; lan < 7; lan += 1) {
        const cv = document.createElement('canvas');
        cv.width = 400 * s + 80;
        cv.height = 400 * s + 80;
        const ctx = cv.getContext('2d')!;
        ctx.setTransform(s, 0, 0, s, cv.width / 2, cv.height / 2);
        const t0 = performance.now();
        const pro = boLopPro({ fx: { ...lop.fx, ...fx }, k: 1, hop, le: 2, mask, hopMatNa: hop, nhapMatNa: null, dac: 1, ve });
        pro!.ve(ctx);
        ctx.getImageData(0, 0, 1, 1); // ép GPU xả hàng đợi — không thì chỉ đo phần CPU xếp lệnh
        mau.push(performance.now() - t0);
      }
      mau.sort((a, b) => a - b);
      out.push({ phep: `M8 thời gian một lượt dựng · ${ten} · thang ${s} (${400 * s}² px)`, trungVi_ms: Math.round(mau[3] * 10) / 10, min_ms: Math.round(mau[0] * 10) / 10 });
    }
  }
  return out;
}

/** Bảng gọn ba cột (phép · số · lỗi) — bảng rộng của console.table cắt mất cột. */
function gon(h: Hang): Hang {
  const { phep, loi, ...con } = h as Hang & { loi?: string };
  const so = Object.entries(con)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(' ');
  return { phep, so, ...(loi ? { loi } : {}) };
}

/* ── M9 · KHUNG KÉO: 40 layer, dời MỘT layer mỗi khung — dongBoDoc + renderAll (đường nóng lúc kéo) ── */
async function m9(F: FabricMod): Promise<Hang[]> {
  const { taoHoLop } = await import('../components/design/doiTuong');
  const { dongBoDoc, taoTrangThai, xoaTrangThai } = await import('../components/design/dongBo');
  const out: Hang[] = [];
  for (const pro of [false, true]) {
    const layers: DesignLayer[] = [];
    for (let i = 0; i < 40; i += 1) {
      const l = hinh({ id: `p${i}`, size: 0.1, dx: (i % 8) / 10 - 0.35, dy: Math.floor(i / 8) / 10 - 0.2, shapeId: 'star' });
      if (pro) {
        l.fx = { ...l.fx, alphaStroke: makeAlphaStroke({ on: true, width: 6 }), bevel: makeBevel({ on: true }) };
        l.mask = { ...makeMask('hien'), net: [{ mode: 'erase', pts: [0, 0.5, 1, 0.5], r: 0.1, color: '#ffffff', opacity: 1, soft: 0.5, tip: 'round' }] };
      }
      layers.push(l);
    }
    let doc: DesignDoc = { layers };
    const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W, height: H });
    const tt = taoTrangThai();
    const lop = taoHoLop(F);
    try {
      dongBoDoc(lop, sc, doc, { w: W, h: H }, 1, tt, { editable: true });
      sc.renderAll(); // lượt đầu: dựng cache (đắt với lớp mới — một lần)
      const mau: number[] = [];
      for (let vong = 0; vong < 5; vong += 1) {
        const t0 = performance.now();
        for (let i = 0; i < 100; i += 1) {
          doc = { layers: doc.layers.map((l, j) => (j === 7 ? { ...l, dx: l.dx + 0.0005 } : l)) };
          dongBoDoc(lop, sc, doc, { w: W, h: H }, 1, tt, { editable: true });
          sc.renderAll();
        }
        const c = sc.lowerCanvasEl.getContext('2d');
        c?.getImageData(0, 0, 1, 1); // ép GPU xả hàng đợi trước khi bấm giờ
        mau.push(((performance.now() - t0) / 100) * 1000);
      }
      mau.sort((a, b) => a - b);
      out.push({ phep: `M9 khung kéo · 40 hình${pro ? ' CÓ viền theo hình + vát + mặt nạ' : ' thường'} · µs/khung (dongBoDoc + renderAll)`, trungVi_us: Math.round(mau[2]), min_us: Math.round(mau[0]) });
    } finally {
      xoaTrangThai(tt);
      void sc.dispose().catch(() => undefined);
    }
  }
  return out;
}

/* ── M10 · MẶT NẠ TỪ CÁC LỚP ĐANG CHỌN (nền raster `mask.anh`) ─────────────────────────────── */
async function m10(F: FabricMod): Promise<Hang[]> {
  const { taoHoLop } = await import('../components/design/doiTuong');
  const { dongBoDoc, chuanBiTatCa, taoTrangThai, xoaTrangThai } = await import('../components/design/dongBo');
  const { khaiHoDoiTuong, dungAnhMatNaTuLop } = await import('../components/design/matNaTuChon');
  const out: Hang[] = [];
  // Đích: hình vuông đỏ 0,6 giữa khung, xoay 15°. Nguồn: hình tròn 0,35 lệch phải-xuống.
  const dich = hinh({ id: 'dich', size: 0.6, fill: '#ff0000', rotation: 15 });
  const nguon = hinh({ id: 'nguon', size: 0.35, shapeId: 'circle', fill: '#00ff00', dx: 0.12, dy: 0.1, opacity: 0.4 });
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W, height: H });
  const tt = taoTrangThai();
  let anh: string | null = null;
  const go = khaiHoDoiTuong(() => tt.ho);
  try {
    dongBoDoc(taoHoLop(F), sc, { layers: [dich, nguon] }, { w: W, h: H }, 1, tt, { editable: false });
    await chuanBiTatCa(tt, 1, 4096, true);
    sc.renderAll();
    anh = dungAnhMatNaTuLop('dich', ['nguon']);
  } finally {
    go();
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
  if (!anh) return [{ phep: 'M10 dựng nền mặt nạ từ lớp chọn', loi: 'không ra ảnh' }];
  const coMN = { ...dich, mask: { on: true, nen: 'an' as const, dao: false, net: [], anh } } as DesignLayer;
  const nguonDac = { ...nguon, opacity: 1 } as DesignLayer;
  const a = await dung(F, mot(coMN), 'file');
  const b = await dung(F, mot(coMN), 'manHinh');
  const vong = await dung(F, mot(nguonDac), 'file');
  const vuong = await dung(F, mot(dich), 'file');
  // Kỳ vọng: alpha(a) = alpha(vòng) ∩ alpha(vuông). IoU trên ngưỡng 128.
  let giao = 0;
  let hop = 0;
  for (let i = 3; i < a.length; i += 4) {
    const k = vong[i] >= 128 && vuong[i] >= 128;
    const c = a[i] >= 128;
    if (k && c) giao += 1;
    if (k || c) hop += 1;
  }
  const iou = hop ? giao / hop : 0;
  const d = soLech(a, b);
  out.push({
    phep: 'M10 mặt nạ từ lớp chọn · đích xoay 15° chỉ còn phần giao với hình tròn nguồn (độ mờ nguồn 0,4 không vào mặt nạ)',
    iou: Math.round(iou * 10000) / 10000,
    pxGiao: giao,
    khePx_manHinh_file: d.soPx,
    ...(iou < 0.98 ? { loi: `IoU ${iou.toFixed(4)} < 0,98` } : {}),
    ...(d.soPx > 0 ? { loi: `màn hình ≠ file ${d.soPx} px` } : {}),
  });
  return out;
}

export async function chay(): Promise<Hang[]> {
  const F = await napFabric();
  if (!F) return [{ phep: 'nạp fabric', loi: 'napFabric() trả null — không có canvas 2D thật' }];
  const bang: Hang[] = [];
  for (const [ten, f] of [
    ['M1', () => m1(F)],
    ['M2', () => m2(F)],
    ['M3', () => m3(F)],
    ['M4', () => m4(F)],
    ['M5-7', () => m567(F)],
    ['M8', () => m8()],
    ['M9', () => m9(F)],
    ['M10', () => m10(F)],
  ] as const) {
    try {
      bang.push(...(await f()).map(gon));
    } catch (e) {
      bang.push({ phep: `${ten} ném lỗi`, loi: String((e as Error)?.stack ?? e).slice(0, 400) });
    }
  }
  return bang;
}
