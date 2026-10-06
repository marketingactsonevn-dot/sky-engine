/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BÀN ĐO PIXEL CỦA BẢNG LAYER CHUYÊN NGHIỆP (LAYER-PRO) — CHẠY TRONG CHROME THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Phần logic (cây thư mục, khoá, gộp vector, hàng hiển thị) ở gate jsdom `check:design:layerpro`.
 * File này hỏi những câu về PIXEL — `napFabric` cần canvas 2D thật nên phải là Chrome:
 *
 *   P1 · ĐỘ ĐẶC TÁCH KHỎI ĐỘ MỜ: độ đặc 0 + bóng đổ ⇒ bóng NGUYÊN VẸN (0 px lệch ngoài hộp so với độ
 *        đặc 1), nội dung biến mất; ĐỐI CHỨNG DƯƠNG: độ MỜ 0 thì bóng cũng mất.
 *   P2 · ĐỘ ĐẶC NHÂN THEO CỤM: chữ có nét + nền viên nhộng ở độ đặc 0,5 = đúng 0,5 × bản đặc (alpha
 *        đã nhân) — nhân TỪNG NHÁT thì chỗ nét chồng ruột ra alpha ~0,75, máy đo đếm cả chỗ ấy.
 *   P3 · MÀN HÌNH = FILE với độ đặc < 1 trên cả bảy lớp Fabric (cache bật vs tắt).
 *   P4 · MẮT THƯ MỤC: thư mục (lồng) tắt mắt ⇒ file y hệt doc không có các layer ấy; đối chứng dương:
 *        mở mắt thì khác.
 *   P5 · CHÍN CHẾ ĐỘ HOÀ TRỘN MỚI: mỗi mode khác `normal` (dương) và màn hình = file (0 px).
 *   P6 · IDENTITY trong mã mới: `fillOpacity: 1` trên mọi layer ≡ không có field (0 px, hai đường).
 *   P7 · GỘP RASTER: layer gộp vẽ lại ≈ hai layer gốc (IoU vùng phủ, sai lệch trung bình) — đo chất
 *        lượng, không tuyên «như nhau».
 *   P8 · KHOÁ VỊ TRÍ trên đối tượng Fabric: không dời, không tay nắm; thư mục khoá ⇒ không bấm được.
 *   P9 · GỘP XUỐNG GIỮ HÌNH (R02/R04, 24/09) — ma trận 8 ca + đối chứng đục qua đường sản phẩm, so lõi RGBA;
 *        năm họ vỡ hình bị từ chối qua chính hành động ấy. P7 ở trên vẫn là đối chứng đục riêng.
 *   P10 · ẢNH SINH RA SỐNG QUA LẦN MỞ LẠI (R01/R03) — canvas + ảnh thường: một bước hoàn tác, phiên → mở lại →
 *        xuất hai vòng, /import hỏng ⇒ doc nguyên; file dự án không nhúng thứ không phải ảnh.
 *        Cả hai ở `src/tukiem/layerProGop.ts`.
 *
 *   P11 · B-T1 (25/09): bản Chrome của `check:design:gopben:app` — gộp → hoàn tác → gộp, tách nền, PSD, file dự án,
 *        «tắt app» → khôi phục → dựng/xuất lại, file hỏng giữa hai lượt, ảnh nhúng hỏng khi MỞ file dự án. Chứng
 *        minh LOGIC trang đo bản cài trên engine giả — xem đầu `src/tukiem/gopBenGia.ts`.
 *
 * Mỗi phép ghi số; hàng mang khoá `loi` = ĐỎ (luật của `chay-ban-can.mjs`).
 * CHẠY: `npm run check:design:layerpro:that` (người lái `scripts/design/chay-layer-pro.mjs`).
 */
import { taoHoLop } from '../components/design/doiTuong';
import { dongBoDoc, taoTrangThai, xoaTrangThai } from '../components/design/dongBo';
import { gopRaster } from '../components/design/lopRieng';
import { napFabric, type FabricMod } from '../components/design/napFabric';
import { xuatLopDesign } from '../components/design/xuat';
import { BLEND_MODES, makeImage, makePaint, makeShape, makeText, type BlendMode, type DesignDoc, type DesignLayer } from '../lib/design';
import { useDesignStore } from '../store/useDesignStore';
import { p11 } from './gopBenGia';
import { p10, p9 } from './layerProGop';
import { anhTongHop, dung, H, W, type Hang } from './layerProVanTay';

/** Hai ảnh RGBA cùng khổ: số px lệch quá ngưỡng (kênh ĐÃ nhân alpha — cùng luật `gioiHanDesign`). */
function lech(a: Uint8ClampedArray, b: Uint8ClampedArray, vung?: (x: number, y: number) => boolean, nguong = 3): { soPx: number; maxDelta: number } {
  let soPx = 0;
  let maxDelta = 0;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (vung && !vung(x, y)) continue;
      const i = (y * W + x) * 4;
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
  }
  return { soPx, maxDelta: Math.round(maxDelta) };
}

function hinh(extra: Record<string, unknown> = {}): DesignLayer {
  return { ...makeShape('rectangle'), ...extra } as DesignLayer;
}

async function file(F: FabricMod, doc: DesignDoc): Promise<Uint8ClampedArray> {
  useDesignStore.getState().setFrame(W, H);
  const kq = await xuatLopDesign(F, doc, W, H, 4096);
  const bm = await createImageBitmap(kq.blob);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('canvas 2D');
  x.drawImage(bm, 0, 0);
  bm.close();
  return x.getImageData(0, 0, W, H).data;
}

/* ── P1 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p1(F: FabricMod): Promise<Hang[]> {
  // Hình vuông 208 px giữa khung (size 0,4 × 520), bóng rơi xuống 40 px.
  const base = (o: Record<string, unknown>) => {
    const l = hinh({ size: 0.4, fill: '#ff5a1f', ...o });
    l.fx.shadow = { on: true, color: '#000000', dx: 0, dy: 40, blur: 12, opacity: 0.9 };
    return { layers: [l] } as DesignDoc;
  };
  const x0 = 156;
  const x1 = 364;
  const ngoai = (x: number, y: number) => x < x0 - 1 || x > x1 + 1 || y < x0 - 1 || y > x1 + 1;
  const trong = (x: number, y: number) => x > x0 + 2 && x < x1 - 2 && y > x0 + 2 && y < x1 - 2;
  const dac1 = await dung(F, base({}), 'file');
  const dac0 = await dung(F, base({ fillOpacity: 0 }), 'file');
  const mo0 = await dung(F, base({ opacity: 0 }), 'file');
  const bongGiu = lech(dac1, dac0, ngoai);
  const bongMat = lech(dac1, mo0, ngoai);
  // Trong hộp, độ đặc 0: không còn màu cam (chỉ còn bóng đen dưới — R thấp).
  let conCam = 0;
  for (let y = x0 + 3; y < x1 - 2; y += 1) for (let x = x0 + 3; x < x1 - 2; x += 1) {
    const i = (y * W + x) * 4;
    if (dac0[i] > 200 && dac0[i + 3] > 200) conCam += 1;
  }
  const noiDungDoi = lech(dac1, dac0, trong);
  return [
    {
      phep: 'P1 độ đặc 0 + bóng · NGOÀI hộp so với độ đặc 1 (bóng phải nguyên vẹn)',
      soPx: bongGiu.soPx,
      maxDelta: bongGiu.maxDelta,
      ...(bongGiu.soPx > 0 ? { loi: 'độ đặc làm đổi bóng đổ — sai nghĩa Photoshop' } : {}),
    },
    {
      phep: 'P1b đối chứng dương · độ MỜ 0 thì bóng mất (cùng máy đo, cùng vùng)',
      soPx: bongMat.soPx,
      ...(bongMat.soPx === 0 ? { loi: 'ĐỐI CHỨNG DƯƠNG RA 0 — máy đo vùng ngoài mù' } : {}),
    },
    {
      phep: 'P1c độ đặc 0 · TRONG hộp: nội dung đi mất (px còn màu cam đặc)',
      pxConCam: conCam,
      pxDoi: noiDungDoi.soPx,
      ...(conCam > 0 || noiDungDoi.soPx === 0 ? { loi: 'độ đặc 0 mà nội dung vẫn còn' } : {}),
    },
  ];
}

/* ── P2 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p2(F: FabricMod): Promise<Hang[]> {
  const chu = (dac?: number): DesignDoc => {
    const t = makeText('SKY');
    Object.assign(t, { size: 0.7, strokeW: 16, strokeColor: '#0033ff', color: '#ffffff', bgPill: { on: true, color: '#000000', padX: 20, padY: 10, radius: 10, opacity: 0.6 } });
    if (dac !== undefined) t.fillOpacity = dac;
    return { layers: [t] };
  };
  const day = await dung(F, chu(), 'file');
  const nua = await dung(F, chu(0.5), 'file');
  /* So trong LÒNG vùng đặc (điểm và 8 láng giềng đều alpha 255 ở bản đặc): đó là chỗ pill 0,6 bị chữ
     đè và nét chữ đè ruột — nhân theo CỤM ra alpha 0,5 (128), nhân TỪNG NHÁT ra ≥ 0,65 (166). Mép
     hình không tính: ở độ đặc 1 các lớp vẽ vector thẳng, ở độ đặc < 1 đi qua MỘT tấm dấu (P3) — hai
     cách khử răng cưa khác nhau ở mép, không phải chuyện nhân alpha. */
  let soPx = 0;
  let maxD = 0;
  let long = 0;
  const dac255 = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && day[(y * W + x) * 4 + 3] === 255;
  for (let y = 1; y < H - 1; y += 1) {
    for (let x = 1; x < W - 1; x += 1) {
      let trongLong = true;
      for (let dy = -1; dy <= 1 && trongLong; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (!dac255(x + dx, y + dy)) { trongLong = false; break; }
      if (!trongLong) continue;
      long += 1;
      const i = (y * W + x) * 4;
      const k = 0.5;
      const d = Math.max(
        Math.abs(day[i] * k - (nua[i] * nua[i + 3]) / 255),
        Math.abs(day[i + 1] * k - (nua[i + 1] * nua[i + 3]) / 255),
        Math.abs(day[i + 2] * k - (nua[i + 2] * nua[i + 3]) / 255),
        Math.abs(255 * k - nua[i + 3]),
      );
      if (d > maxD) maxD = d;
      if (d > 2) soPx += 1;
    }
  }
  return [
    {
      phep: 'P2 chữ + nét + nền viên nhộng · độ đặc 0,5 ≡ 0,5 × bản đặc trong lòng vùng đặc (nhân theo CỤM)',
      pxLong: long,
      soPxLech: soPx,
      maxDelta: Math.round(maxD),
      ...(soPx > 0 ? { loi: `độ đặc không nhân theo cụm: ${soPx} px lệch` } : {}),
      ...(long < 1000 ? { loi: `ca thử quá ít vùng đặc (${long} px) — phép thử mù` } : {}),
    },
  ];
}

/* ── P3 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p3(F: FabricMod): Promise<Hang[]> {
  const src = await anhTongHop();
  const nen = hinh({ size: 0.95, fill: '#223344' });
  const ca: Array<[string, DesignLayer]> = [];
  const t = makeText('Độ đặc');
  Object.assign(t, { size: 0.6, strokeW: 8, strokeColor: '#ff00aa', fillOpacity: 0.4, bgPill: { on: true, color: '#ffffff', padX: 16, padY: 8, radius: 8, opacity: 0.7 } });
  t.fx.shadow = { on: true, color: '#000000', dx: 5, dy: 8, blur: 12, opacity: 0.8 };
  ca.push(['chữ thẳng', t]);
  const c = makeText('Chữ cong');
  Object.assign(c, { curve: 50, strokeW: 5, strokeColor: '#000000', fillOpacity: 0.4 });
  c.fx.glow = { on: true, color: '#00ffcc', blur: 14, opacity: 0.8 };
  ca.push(['chữ cong', c]);
  for (const pos of ['outside', 'inside', 'center'] as const) {
    const s = hinh({ size: 0.4, strokeW: 6, strokeColor: '#00ff00', fillOpacity: 0.3, rotation: 20 });
    s.fx.border = { on: true, color: '#ffee00', width: 10, pos };
    s.fx.shadow = { on: true, color: '#000000', dx: 0, dy: 12, blur: 10, opacity: 0.7 };
    ca.push([`hình viền ${pos}`, s]);
  }
  const a = makeImage(src, 1.6);
  Object.assign(a, { size: 0.6, radius: 10, fillOpacity: 0.5 });
  a.fx.border = { on: true, color: '#ffffff', width: 6, pos: 'center' };
  ca.push(['ảnh', a]);
  const v = makePaint('Vẽ');
  v.strokes = [{ mode: 'paint', pts: [0.1, 0.5, 0.9, 0.5], r: 0.05, color: '#ffffff', opacity: 1, soft: 0.3, tip: 'round' }];
  v.fillOpacity = 0.35;
  v.fx.shadow = { on: true, color: '#000000', dx: 3, dy: 3, blur: 5, opacity: 0.9 };
  ca.push(['lớp vẽ', v]);
  const wm = { ...makeImage(src, 1.6), kind: 'logo', pad: 0.04, watermark: true, wmGap: 0.3, wmAngle: -30, size: 0.2, fillOpacity: 0.5 } as unknown as DesignLayer;
  ca.push(['watermark', wm]);
  const bang: Hang[] = [];
  for (const [ten, l] of ca) {
    const d: DesignDoc = { layers: [nen, l] };
    const x = lech(await dung(F, d, 'manHinh'), await dung(F, d, 'file'));
    // Cùng tài liệu ở độ đặc 1 — khe màn hình/file SẴN CÓ của hình học ấy (nếu có), để tách phần
    // do độ đặc gây ra khỏi phần của cache Fabric ở toạ độ lẻ nửa pixel.
    const d1: DesignDoc = { layers: [nen, { ...l, fillOpacity: undefined }] };
    const x1 = lech(await dung(F, d1, 'manHinh'), await dung(F, d1, 'file'));
    bang.push({
      phep: `P3 màn hình = file · độ đặc < 1 · ${ten}`,
      soPx: x.soPx,
      maxDelta: x.maxDelta,
      doDac1_soPx: x1.soPx,
      /* Đỏ khi độ đặc MỞ THÊM khe: ảnh ở toạ độ lẻ nửa px có khe cache sẵn (~990 px ở độ đặc 1, đo
         24/09 — có từ trước LAYER-PRO, xem vân tay xuyên phiên bản); độ đặc không được làm nó to ra. */
      ...(x.soPx > x1.soPx ? { loi: `màn hình ≠ file: ${x.soPx} px (độ đặc 1: ${x1.soPx} px)` } : {}),
    });
  }
  return bang;
}

/* ── P4 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p4(F: FabricMod): Promise<Hang[]> {
  const a = hinh({ id: 'a', size: 0.3, dx: -0.2, fill: '#00aaff' });
  const b = hinh({ id: 'b', size: 0.3, dx: 0.2, fill: '#ffaa00', groupId: 'S' });
  const c = hinh({ id: 'c', size: 0.2, dy: 0.25, fill: '#aa00ff', groupId: 'P' });
  const groups = (an: boolean) => [
    { id: 'P', name: 'P', collapsed: false, visible: !an },
    { id: 'S', name: 'S', collapsed: false, parentId: 'P' },
  ];
  const tat = await file(F, { layers: [a, b, c], groups: groups(true) });
  const chiA = await file(F, { layers: [a] });
  const mo = await file(F, { layers: [a, b, c], groups: groups(false) });
  const x = lech(tat, chiA);
  const y = lech(tat, mo);
  return [
    { phep: 'P4 thư mục cha tắt mắt ⇒ FILE y hệt doc chỉ có layer ngoài thư mục (kể cả cháu trong thư mục con)', soPx: x.soPx, ...(x.soPx > 0 ? { loi: `file còn ${x.soPx} px của thư mục ẩn` } : {}) },
    { phep: 'P4b đối chứng dương · mở mắt thư mục thì file khác', soPx: y.soPx, ...(y.soPx === 0 ? { loi: 'ĐỐI CHỨNG DƯƠNG RA 0' } : {}) },
  ];
}

/* ── P5 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p5(F: FabricMod): Promise<Hang[]> {
  const nen = hinh({ size: 0.8, fill: '#3366cc' });
  const nen2 = hinh({ size: 0.4, dx: -0.15, fill: '#ffcc00' });
  const tren = (b: BlendMode) => hinh({ size: 0.5, dx: 0.1, dy: 0.05, fill: '#cc3366', blend: b });
  const chuan = await dung(F, { layers: [nen, nen2, tren('normal')] }, 'file');
  const bang: Hang[] = [];
  const moi = BLEND_MODES.slice(7);
  for (const b of moi) {
    const d: DesignDoc = { layers: [nen, nen2, tren(b)] };
    const m = await dung(F, d, 'manHinh');
    const f = await dung(F, d, 'file');
    const khac = lech(chuan, f);
    const mf = lech(m, f);
    bang.push({
      phep: `P5 hoà trộn ${b}`,
      khacNormal_px: khac.soPx,
      manHinhFile_px: mf.soPx,
      ...(khac.soPx === 0 ? { loi: `${b} vẽ y hệt normal — mode không vào canvas` } : mf.soPx > 0 ? { loi: `màn hình ≠ file ${mf.soPx} px` } : {}),
    });
  }
  bang.push({ phep: 'P5 số mode mới', soMode: moi.length, ...(moi.length !== 9 ? { loi: 'không đủ 9 mode mới' } : {}) });
  return bang;
}

/* ── P6 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p6(F: FabricMod): Promise<Hang[]> {
  const { boCa } = await import('./layerProVanTay');
  const bang: Hang[] = [];
  let tong = 0;
  let soCa = 0;
  for (const { ten, doc } of await boCa()) {
    const coField: DesignDoc = { ...doc, layers: doc.layers.map((l) => ({ ...l, fillOpacity: 1 })) };
    for (const duong of ['manHinh', 'file'] as const) {
      const x = lech(await dung(F, doc, duong), await dung(F, coField, duong), undefined, 0);
      tong += x.soPx;
      soCa += 1;
      if (x.soPx > 0) bang.push({ phep: `P6 ${ten} · ${duong}`, soPx: x.soPx, loi: 'độ đặc 1 ≠ không có field' });
    }
  }
  bang.push({ phep: `P6 IDENTITY trong mã mới · fillOpacity 1 ≡ không field (${soCa} lượt dựng, ngưỡng 0)`, tongPxLech: tong });
  return bang;
}

/* ── P7 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p7(F: FabricMod): Promise<Hang[]> {
  useDesignStore.getState().setFrame(W, H);
  const duoi = hinh({ id: 'duoi', size: 0.4, dx: -0.08, fill: '#1a9dff', rotation: 10 });
  const tren = makeText('Gộp');
  Object.assign(tren, { id: 'tren', size: 0.5, strokeW: 6, strokeColor: '#000000', color: '#ffee00', blend: 'multiply', fillOpacity: 0.8 });
  tren.fx.shadow = { on: true, color: '#000000', dx: 4, dy: 6, blur: 8, opacity: 0.7 };
  const goc = await dung(F, { layers: [duoi, tren] }, 'file');
  const gop = await gopRaster('khong-co-anh', tren, duoi);
  const sau = await dung(F, { layers: [gop] }, 'file');
  let giao = 0;
  let hop = 0;
  let tongD = 0;
  let n = 0;
  for (let i = 3; i < goc.length; i += 4) {
    const a = goc[i] > 8;
    const b = sau[i] > 8;
    if (a && b) giao += 1;
    if (a || b) hop += 1;
    if (a || b) {
      tongD += Math.abs(goc[i] - sau[i]) + Math.abs(goc[i - 3] * goc[i] / 255 - sau[i - 3] * sau[i] / 255);
      n += 1;
    }
  }
  const iou = hop ? giao / hop : 0;
  const tb = n ? tongD / n / 2 : 0;
  URL.revokeObjectURL((gop as { src: string }).src);
  return [
    {
      phep: 'P7 gộp raster (hình + chữ multiply, nét, bóng, độ đặc 0,8) vẽ lại ≈ hai layer gốc',
      iouPhu: Math.round(iou * 10000) / 10000,
      saiTB_255: Math.round(tb * 100) / 100,
      ...(iou < 0.98 || tb > 4 ? { loi: `gộp lệch hình: IoU ${iou.toFixed(4)}, sai TB ${tb.toFixed(2)}/255` } : {}),
    },
  ];
}

/* ── P8 ─────────────────────────────────────────────────────────────────────────────────────── */
async function p8(F: FabricMod): Promise<Hang[]> {
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W, height: H });
  const tt = taoTrangThai();
  try {
    const a = hinh({ id: 'kvt', size: 0.2, lockPos: true });
    const b = hinh({ id: 'kth', size: 0.2, groupId: 'K' });
    const c = hinh({ id: 'thuong', size: 0.2 });
    const doc: DesignDoc = { layers: [a, b, c], groups: [{ id: 'K', name: 'K', collapsed: false, locked: true }] };
    dongBoDoc(taoHoLop(F), sc, doc, { w: W, h: H }, 1, tt, { editable: true });
    const oa = tt.ho.get('kvt') as unknown as { lockMovementX: boolean; hasControls: boolean; evented: boolean };
    const ob = tt.ho.get('kth') as unknown as { evented: boolean; selectable: boolean };
    const oc = tt.ho.get('thuong') as unknown as { lockMovementX: boolean; hasControls: boolean; evented: boolean };
    const ok = oa.lockMovementX && !oa.hasControls && oa.evented && !ob.evented && !ob.selectable && !oc.lockMovementX && oc.hasControls && oc.evented;
    return [
      {
        phep: 'P8 khoá vị trí: bấm chọn được, không dời, không tay nắm · thư mục khoá: không bấm được · layer thường nguyên',
        khoaViTri: `${oa.lockMovementX}/${oa.hasControls}/${oa.evented}`,
        thuMucKhoa: `${ob.evented}/${ob.selectable}`,
        thuong: `${oc.lockMovementX}/${oc.hasControls}/${oc.evented}`,
        ...(ok ? {} : { loi: 'cờ Fabric của khoá sai' }),
      },
    ];
  } finally {
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
}

export async function chay(): Promise<Hang[]> {
  const F = await napFabric();
  if (!F) return [{ phep: 'nạp fabric', loi: 'napFabric() trả null — không có canvas 2D thật' }];
  const bang: Hang[] = [];
  for (const [ten, fn] of [
    ['P1', p1],
    ['P2', p2],
    ['P3', p3],
    ['P4', p4],
    ['P5', p5],
    ['P6', p6],
    ['P7', p7],
    ['P8', p8],
    ['P9', p9],
    ['P10', p10],
    ['P11', (_F: FabricMod) => p11()],
  ] as const) {
    try {
      bang.push(...(await fn(F)));
    } catch (e) {
      bang.push({ phep: `${ten} ném`, loi: String((e as Error)?.stack ?? e).slice(0, 500) });
    }
  }
  return bang;
}
