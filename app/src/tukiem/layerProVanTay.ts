/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÂN TAY PIXEL CỦA TAB THIẾT KẾ — đo IDENTITY xuyên phiên bản mã (LAYER-PRO)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Câu hỏi: tài liệu ĐỜI TRƯỚC (không một field mới nào của LAYER-PRO) có vẽ ra ĐÚNG TỪNG BYTE như
 * mã trước LAYER-PRO không — trên CẢ khung xem (cache) lẫn file (không cache)? LAYER-PRO chạm đúng
 * `_render` của bảy lớp Fabric (độ đặc), `dongBo` (mắt/khoá thư mục) và bảng hoà trộn — nên phải đo,
 * không tin.
 *
 * Cách đo: file này CHỈ import những gì đã có TRƯỚC LAYER-PRO (factory `design.ts`, `dongBo`,
 * `doiTuong`, `napFabric`), nên chép nguyên nó sang một bản mã cũ (`git archive` commit trước) là
 * chạy được y hệt. Mỗi ca in SHA-256 của RGBA ở hai đường; hai lượt (mã cũ / mã mới) so từng dòng.
 * Kèm thời gian `dongBoDoc` cho một doc 40 layer (đường nóng lúc kéo layer: mỗi khung một lượt).
 *
 * CHẠY: xem `scripts/design/chay-layer-pro.mjs` (biến `LAYERPRO_BIEU=vantay`).
 */
import { taoHoLop } from '../components/design/doiTuong';
import { chuanBiTatCa, dongBoDoc, taoTrangThai, xoaTrangThai } from '../components/design/dongBo';
import { napFabric, type FabricMod } from '../components/design/napFabric';
import { makeEmoji, makeImage, makeLogo, makePaint, makeShape, makeText, type DesignDoc, type DesignLayer } from '../lib/design';

export interface Hang {
  phep: string;
  [k: string]: unknown;
}

export const W = 520;
export const H = 520;

/** Ảnh nguồn tổng hợp (không phụ thuộc file ngoài): dải màu + chấm + nền trong suốt một góc. */
export async function anhTongHop(): Promise<string> {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 100;
  const x = c.getContext('2d');
  if (!x) throw new Error('Không mở được canvas 2D.');
  const g = x.createLinearGradient(0, 0, 160, 100);
  g.addColorStop(0, '#ff3b30');
  g.addColorStop(0.5, '#34c759');
  g.addColorStop(1, '#0a84ff');
  x.fillStyle = g;
  x.fillRect(0, 0, 160, 100);
  x.clearRect(120, 0, 40, 30);
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.arc(50, 50, 18, 0, Math.PI * 2);
  x.fill();
  return c.toDataURL('image/png');
}

function hinh(extra: Record<string, unknown> = {}): DesignLayer {
  return { ...makeShape('rectangle'), ...extra } as DesignLayer;
}

/** Bộ ca: mọi lớp Fabric + mọi hiệu ứng + clipping + nhóm phẳng — KHÔNG field mới nào. */
export async function boCa(): Promise<Array<{ ten: string; doc: DesignDoc }>> {
  const src = await anhTongHop();
  const ca: Array<{ ten: string; doc: DesignDoc }> = [];

  const nen = hinh({ size: 0.9, fill: '#1a1aff', id: 'nen' });

  const chu = makeText('SKY Thiết kế');
  Object.assign(chu, {
    id: 'chu', size: 0.6, strokeW: 6, strokeColor: '#ff00aa', opacity: 0.7, blend: 'multiply', color: '#ffe066',
    bgPill: { on: true, color: '#000000', padX: 18, padY: 10, radius: 12, opacity: 0.8 },
  });
  chu.fx.shadow = { on: true, color: '#000000', dx: 6, dy: 10, blur: 16, opacity: 0.8 };
  chu.fx.glow = { on: true, color: '#00ffcc', blur: 20, opacity: 0.7 };
  ca.push({ ten: 'chữ · nét + pill + bóng + quầng · mờ 0,7 · multiply', doc: { layers: [nen, chu] } });

  const chuTrong = makeText('Nét trong');
  Object.assign(chuTrong, { id: 'chuTrong', size: 0.5, strokeW: 8, strokePos: 'inside', gradientTo: '#00ff00' });
  ca.push({ ten: 'chữ · nét TRONG + gradient', doc: { layers: [nen, chuTrong] } });

  for (const pos of ['outside', 'inside', 'center'] as const) {
    const s = hinh({ id: `s-${pos}`, size: 0.4, strokeW: 5, strokeColor: '#00ff00', fill: '#ff5a1f', rotation: 15, flipH: true });
    (s as { fx: DesignLayer['fx'] }).fx = { ...s.fx, border: { on: true, color: '#ffee00', width: 9, pos }, reflection: { on: true, size: 0.5, gap: -10, opacity: 0.6 } };
    ca.push({ ten: `hình · viền ${pos} + nét + bóng nước + xoay + lật`, doc: { layers: [nen, s] } });
  }

  const cong = makeText('Chữ cong SKY');
  Object.assign(cong, { id: 'cong', curve: 55, strokeW: 4, strokeColor: '#000000', color: '#ffffff', size: 0.6 });
  cong.fx.shadow = { on: true, color: '#000000', dx: 0, dy: 6, blur: 10, opacity: 0.6 };
  ca.push({ ten: 'chữ cong · nét + bóng', doc: { layers: [nen, cong] } });

  const emo = makeEmoji('🌸');
  Object.assign(emo, { id: 'emo', size: 0.3 });
  emo.fx.border = { on: true, color: '#ffffff', width: 4, pos: 'outside' };
  ca.push({ ten: 'emoji · viền', doc: { layers: [nen, emo] } });

  const ve = makePaint('Vẽ');
  ve.id = 've';
  ve.strokes = [
    { mode: 'paint', pts: [0.1, 0.1, 0.5, 0.4, 0.9, 0.2], r: 0.03, color: '#ffffff', opacity: 0.9, soft: 0.5, tip: 'round' },
    { mode: 'paint', pts: [0.2, 0.8, 0.8, 0.7], r: 0.05, color: '#ff0000', opacity: 1, soft: 0, tip: 'flat' },
    { mode: 'erase', pts: [0.5, 0.1, 0.5, 0.9], r: 0.02, color: '#000000', opacity: 1, soft: 0.2, tip: 'round' },
  ];
  ve.fx.shadow = { on: true, color: '#000000', dx: 4, dy: 4, blur: 6, opacity: 0.7 };
  ca.push({ ten: 'lớp vẽ · tô + tẩy + bóng', doc: { layers: [nen, ve] } });

  const anh = makeImage(src, 1.6);
  Object.assign(anh, { id: 'anh', size: 0.5, radius: 12, crop: { l: 0.1, t: 0, r: 0, b: 0.1 }, flipV: true, opacity: 0.85 });
  anh.fx.border = { on: true, color: '#ffffff', width: 6, pos: 'center' };
  anh.fx.shadow = { on: true, color: '#000000', dx: 0, dy: 12, blur: 20, opacity: 0.5 };
  ca.push({ ten: 'ảnh · bo góc + cắt + lật + viền + bóng · mờ 0,85', doc: { layers: [nen, anh] } });

  /* Ảnh ở toạ độ LẺ NỬA PIXEL (cạnh 312 × 195): khe màn hình/file của cache Fabric — đo ở đây để
     biết khe ấy có TRƯỚC LAYER-PRO hay không (P3 của `layerPro.ts` thấy ~990 px ở độ đặc 1). */
  const anhLe = makeImage(src, 1.6);
  Object.assign(anhLe, { id: 'anhLe', size: 0.6, radius: 10 });
  anhLe.fx.border = { on: true, color: '#ffffff', width: 6, pos: 'center' };
  ca.push({ ten: 'ảnh toạ độ lẻ nửa px · bo góc + viền giữa', doc: { layers: [nen, anhLe] } });

  const logo = makeLogo(src, 1.6, W, H);
  logo.id = 'logo';
  const wm = { ...makeLogo(src, 1.6, W, H), id: 'wm', watermark: true, opacity: 0.3 } as DesignLayer;
  ca.push({ ten: 'logo + watermark', doc: { layers: [nen, logo, wm] } });

  const baseClip = hinh({ id: 'bc', size: 0.5, fill: '#ffffff', shapeId: 'circle' });
  const clipA = { ...makeImage(src, 1.6), id: 'ca', size: 0.7, clipped: true } as DesignLayer;
  const clipT = { ...makeText('CLIP'), id: 'ct', size: 0.5, clipped: true, color: '#000000' } as DesignLayer;
  ca.push({ ten: 'clipping · nền tròn + ảnh + chữ bị cắt', doc: { layers: [nen, baseClip, clipA, clipT] } });

  /* HM-RT-36: nền cắt là ẢNH có vùng trong suốt, bo góc + lật — bản MẶT NẠ của lớp ảnh (`laMatNa`) và
     phần vẽ ảnh vừa tách thành `veAnhCat`. Doc đời trước (không `catTheoHinh`) phải vẫn cắt theo HỘP, trùng bit. */
  const nenAnh = { ...makeImage(src, 1.6), id: 'na', size: 0.55, radius: 12, flipH: true } as DesignLayer;
  const catVaoAnh = { ...makeShape('rectangle'), id: 'cva', size: 0.8, fill: '#ff3b30', clipped: true } as DesignLayer;
  ca.push({ ten: 'clipping · nền là ẢNH (bo góc + lật) · cắt theo hộp', doc: { layers: [nen, nenAnh, catVaoAnh] } });

  const g1 = hinh({ id: 'g1a', size: 0.2, dx: -0.2, groupId: 'g1', fill: '#00ffaa' });
  const g2 = hinh({ id: 'g1b', size: 0.2, dx: 0.2, groupId: 'g1', fill: '#aa00ff', visible: false });
  ca.push({ ten: 'nhóm phẳng · một thành viên tắt mắt', doc: { layers: [nen, g1, g2], groups: [{ id: 'g1', name: '2 layers', collapsed: false }] } });

  return ca;
}

/** Dựng một doc ở khổ W×H theo ĐƯỜNG khung xem (cache bật) hoặc ĐƯỜNG file (cache tắt). */
export async function dung(F: FabricMod, doc: DesignDoc, duong: 'manHinh' | 'file'): Promise<Uint8ClampedArray> {
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W, height: H });
  const tt = taoTrangThai();
  try {
    dongBoDoc(taoHoLop(F), sc, doc, { w: W, h: H }, 1, tt, { editable: false });
    if (duong === 'file') for (const o of tt.ho.values()) o.set({ objectCaching: false });
    await document.fonts.ready;
    await chuanBiTatCa(tt, 1, 4096, true);
    sc.setViewportTransform([1, 0, 0, 1, 0, 0]);
    sc.renderAll();
    const c = sc.lowerCanvasEl.getContext('2d', { willReadFrequently: true });
    if (!c) throw new Error('Không đọc lại được canvas.');
    return c.getImageData(0, 0, W, H).data;
  } finally {
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
}

async function bam(d: Uint8ClampedArray): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', d);
  return Array.from(new Uint8Array(h).slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Thời gian `dongBoDoc` cho doc 40 layer, mỗi lượt đổi vị trí MỘT layer (mô phỏng kéo). */
async function doDongBo(F: FabricMod): Promise<Hang> {
  const layers: DesignLayer[] = [];
  for (let i = 0; i < 40; i += 1) layers.push(hinh({ id: `p${i}`, size: 0.1, dx: (i % 8) / 10 - 0.35, dy: Math.floor(i / 8) / 10 - 0.2 }));
  let doc: DesignDoc = { layers };
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W, height: H });
  const tt = taoTrangThai();
  const lop = taoHoLop(F);
  try {
    dongBoDoc(lop, sc, doc, { w: W, h: H }, 1, tt, { editable: true });
    const N = 3000;
    const mau: number[] = [];
    for (let vong = 0; vong < 5; vong += 1) {
      const t0 = performance.now();
      for (let i = 0; i < N; i += 1) {
        const k = i % 40;
        doc = { layers: doc.layers.map((l, j) => (j === k ? { ...l, dx: l.dx + 0.0001 } : l)) };
        dongBoDoc(lop, sc, doc, { w: W, h: H }, 1, tt, { editable: true });
      }
      mau.push(((performance.now() - t0) / N) * 1000);
    }
    mau.sort((a, b) => a - b);
    return { phep: 'thời gian dongBoDoc · 40 layer · µs/lượt (trung vị 5 vòng × 3000)', trungVi_us: Math.round(mau[2] * 10) / 10, min_us: Math.round(mau[0] * 10) / 10, max_us: Math.round(mau[4] * 10) / 10 };
  } finally {
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
}

export async function chay(): Promise<Hang[]> {
  const F = await napFabric();
  if (!F) return [{ phep: 'nạp fabric', loi: 'napFabric() trả null — không có canvas 2D thật' }];
  const bang: Hang[] = [];
  for (const { ten, doc } of await boCa()) {
    try {
      const a = await dung(F, doc, 'manHinh');
      const b = await dung(F, doc, 'file');
      let phu = 0;
      let khe = 0;
      for (let i = 3; i < a.length; i += 4) {
        if (a[i]) phu += 1;
        const d = Math.max(Math.abs((a[i - 3] * a[i]) / 255 - (b[i - 3] * b[i]) / 255), Math.abs(a[i] - b[i]));
        if (d > 3) khe += 1;
      }
      bang.push({ phep: `vân tay · ${ten}`, manHinh: await bam(a), file: await bam(b), phuPx: phu, kheManHinhFile_px: khe });
    } catch (e) {
      bang.push({ phep: `vân tay · ${ten}`, loi: String((e as Error)?.message ?? e).slice(0, 300) });
    }
  }
  bang.push(await doDongBo(F));
  return bang;
}
