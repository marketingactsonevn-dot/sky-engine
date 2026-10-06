/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BÀN ĐO PIXEL — NGHIÊNG + PHỐI CẢNH (BIEN-DOI) — CHẠY TRONG CHROME THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Phần thuần (phép chiếu, kéo mép, lưới + hít, canh/chia đều, store, lịch sử) ở gate jsdom
 * `check:design:biendoi`. File này hỏi câu về PIXEL — cần canvas 2D thật và Fabric thật:
 *
 *   T1 · IDENTITY trong mã mới: field biến đổi ở giá trị trung tính (skew 0, phối cảnh bốn góc 0) ≡
 *        không field — 0 px, năm lớp Fabric × hai đường (khung xem có cache / file không cache).
 *   T2 · MÀN HÌNH = FILE khi NGHIÊNG: năm lớp × hai góc. Khe so với khe CÓ SẴN của chính lớp ấy khi XOAY
 *        cùng độ lớn (khe lấy mẫu lại của cache Fabric — bẫy 5 LAYER-PRO, không phải của nghiêng).
 *   T3 · MÀN HÌNH = FILE khi PHỐI CẢNH: năm lớp × hai tứ giác (cả hai đường đi qua CÙNG bộ chiếu).
 *   T4 · HÌNH HỌC phối cảnh: hình chữ nhật đặc chiếu lên tứ giác ⇒ IoU vùng phủ với tứ giác LÝ TƯỞNG (tô
 *        bằng path canvas) ≥ 0,99; góc rơi đúng chỗ (điểm trong góc đặc, ngoài góc trống).
 *        ĐỐI CHỨNG DƯƠNG: phối cảnh LỆCH một góc 10 % ⇒ IoU tụt rõ.
 *   T5 · CHẤT LƯỢNG lấy mẫu: ảnh dốc màu tuyến tính (R = u, G = v) chiếu phối cảnh ⇒ màu mỗi px so với màu
 *        LÝ THUYẾT tại điểm chiếu ngược (u, v): sai trung bình (mức 0–255) + PSNR. ĐỐI CHỨNG DƯƠNG: bỏ phối
 *        cảnh (vẽ thẳng) mà vẫn so với lý thuyết ⇒ sai lớn.
 *   T6 · HÌNH HỌC nghiêng: hình chữ nhật skewX 30° ⇒ IoU với hình bình hành lý tưởng ≥ 0,99.
 *   T7 · NỀN CLIPPING có phối cảnh: lớp bị cắt chỉ hiện trong tứ giác của nền (ngoài tứ giác, trong hộp cũ ⇒
 *        trống).
 *   T8 · THỜI GIAN một lượt chiếu (hộp 400² / 800² cảnh, thang 1 và 2) — chỉ chạy khi cache bẩn.
 *   T9 · ĐƯỜNG NÓNG kéo: 40 hình thường vs 40 hình nghiêng + phối cảnh, dời MỘT hình mỗi khung — cache giữ
 *        (phối cảnh không bị chiếu lại khi chỉ đổi vị trí).
 *   T10 · BẤM TRÚNG theo tứ giác thật: điểm trong phần phối cảnh kéo RA ngoài hộp ⇒ trúng; góc hộp bao của
 *        hình nghiêng (ngoài hình bình hành) ⇒ trượt. ĐỐI CHỨNG: lớp không biến đổi ⇒ hộp như cũ.
 *
 * Mỗi phép ghi số; hàng mang khoá `loi` = ĐỎ (luật của `chay-ban-can.mjs`).
 * CHẠY: `npm run check:design:biendoi:that` (người lái `scripts/design/chay-bien-doi.mjs`).
 */
import { taoHoLop } from '../components/design/doiTuong';
import { dongBoDoc, taoTrangThai, xoaTrangThai } from '../components/design/dongBo';
import { napFabric, type FabricMod } from '../components/design/napFabric';
import { veQuaPhoiCanh } from '../components/design/phoiCanh';
import { makeEmoji, makeImage, makeShape, makeText, type DesignDoc, type DesignLayer } from '../lib/design';
import { apMaTran, gocPhoiCanh, maTranPhoiCanh, nghichDao, PHOI_CANH_0, type PhoiCanh } from '../lib/designBienDoi';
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

/** IoU hai vùng phủ (alpha ≥ 128). */
function iou(a: Anh, b: Anh): number {
  let giao = 0;
  let hop = 0;
  for (let i = 3; i < a.length; i += 4) {
    const x = a[i] >= 128;
    const y = b[i] >= 128;
    if (x && y) giao += 1;
    if (x || y) hop += 1;
  }
  return hop ? giao / hop : 1;
}

const mot = (l: DesignLayer): DesignDoc => ({ layers: [l] });

function hinh(o: Record<string, unknown> = {}): DesignLayer {
  return { ...makeShape('rectangle'), fill: '#1e6bff', ...o } as DesignLayer;
}

async function anhDoc(n: number): Promise<string> {
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const x = c.getContext('2d');
  if (!x) throw new Error('canvas 2D');
  const img = x.createImageData(n, n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 4;
      img.data[k] = Math.round(((i + 0.5) / n) * 255);
      img.data[k + 1] = Math.round(((j + 0.5) / n) * 255);
      img.data[k + 2] = 128;
      img.data[k + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

/** Tô một đa giác (toạ độ cảnh) trên canvas W×H — vùng phủ LÝ TƯỞNG để so. */
function toDaGiac(pts: Array<{ x: number; y: number }>): Anh {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('canvas 2D');
  x.fillStyle = '#000';
  x.beginPath();
  pts.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)));
  x.closePath();
  x.fill();
  return x.getImageData(0, 0, W, H).data;
}

const PC_A: PhoiCanh = { tl: { x: 0.15, y: 0.05 }, tr: { x: -0.1, y: -0.1 }, br: { x: 0.05, y: 0.1 }, bl: { x: -0.05, y: 0 } };
const PC_B: PhoiCanh = { ...PHOI_CANH_0, tl: { x: 0.25, y: 0 }, tr: { x: -0.25, y: 0 } };

function cacLop(anh: string): Array<[string, (o: Record<string, unknown>) => DesignLayer]> {
  return [
    ['chữ', (o) => ({ ...makeText('SKY'), size: 0.6, color: '#1e6bff', ...o }) as DesignLayer],
    ['chữ cong', (o) => ({ ...makeText('Chữ cong'), size: 0.6, curve: 50, color: '#1e6bff', ...o }) as DesignLayer],
    ['emoji', (o) => ({ ...makeEmoji('🌸'), size: 0.35, ...o }) as DesignLayer],
    ['hình + nét + bóng', (o) => { const l = hinh({ size: 0.4, strokeW: 6, strokeColor: '#00aa00', ...o }); l.fx.shadow.on = true; return l; }],
    ['ảnh', (o) => ({ ...makeImage(anh, 1.4), size: 0.5, ...o }) as DesignLayer],
  ];
}

/* ── T1 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t1(F: FabricMod, anh: string): Promise<Hang[]> {
  const out: Hang[] = [];
  for (const [ten, tao] of cacLop(anh)) {
    for (const duong of ['manHinh', 'file'] as const) {
      const a = await dung(F, mot(tao({})), duong);
      const b = await dung(F, mot(tao({ skewX: 0, skewY: 0, phoiCanh: PHOI_CANH_0 })), duong);
      const d = soLech(a, b, 0);
      out.push({ phep: `T1 IDENTITY · ${ten} · ${duong} · biến đổi trung tính ≡ không field`, soPx: d.soPx, ...(d.soPx ? { loi: 'field trung tính vẫn đổi pixel' } : {}) });
    }
  }
  return out;
}

/* ── T2 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t2(F: FabricMod, anh: string): Promise<Hang[]> {
  const out: Hang[] = [];
  for (const [ten, tao] of cacLop(anh)) {
    for (const goc of [20, -35]) {
      const nghieng = tao({ skewX: goc, skewY: goc / 4 });
      const xoay = tao({ rotation: goc });
      const a = await dung(F, mot(nghieng), 'manHinh');
      const b = await dung(F, mot(nghieng), 'file');
      const d = soLech(a, b);
      const xa = await dung(F, mot(xoay), 'manHinh');
      const xb = await dung(F, mot(xoay), 'file');
      const kheXoay = soLech(xa, xb).soPx;
      const iouXoay = iou(xa, xb);
      const doi = soLech(a, await dung(F, mot(tao({})), 'manHinh')).soPx;
      const I = iou(a, b);
      /* Trần: khe lấy mẫu lại của cache Fabric có sẵn ở phép XOAY cùng lớp + 1 % phủ; IoU vùng phủ không kém
         IoU của phép xoay quá 0,005 và ≥ 0,99 khi phép xoay đạt (chữ mảnh: IoU ngưỡng 128 nhạy mép). */
      const tran = kheXoay + Math.ceil(phu(a) * 0.01);
      const iouSan = Math.min(0.99, iouXoay - 0.005);
      out.push({
        phep: `T2 màn hình = file · ${ten} · nghiêng ${goc}°/${goc / 4}°`,
        khePx: d.soPx,
        maxDelta: d.maxDelta,
        kheXoayCungGoc: kheXoay,
        iouPhu: Math.round(I * 10000) / 10000,
        iouXoay: Math.round(iouXoay * 10000) / 10000,
        doiSoVoiThang: doi,
        ...(d.soPx > tran || I < iouSan ? { loi: `khe ${d.soPx} > trần ${tran} hoặc IoU ${I.toFixed(4)} < ${iouSan.toFixed(4)}` } : {}),
        ...(doi === 0 ? { loi: 'ĐỐI CHỨNG: nghiêng mà ảnh không đổi' } : {}),
      });
    }
  }
  return out;
}

/* ── T3 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t3(F: FabricMod, anh: string): Promise<Hang[]> {
  const out: Hang[] = [];
  for (const [ten, tao] of cacLop(anh)) {
    for (const [tenPc, pc] of [['tứ giác A', PC_A], ['hình thang B', PC_B]] as const) {
      for (const rot of [0, 15]) {
        const l = tao({ phoiCanh: pc, rotation: rot });
        const a = await dung(F, mot(l), 'manHinh');
        const b = await dung(F, mot(l), 'file');
        const d = soLech(a, b);
        const I = iou(a, b);
        const doi = soLech(a, await dung(F, mot(tao({ rotation: rot })), 'manHinh')).soPx;
        const ga = await dung(F, mot(tao({ rotation: rot })), 'manHinh');
        const gb = await dung(F, mot(tao({ rotation: rot })), 'file');
        const kheGoc = soLech(ga, gb).soPx;
        const iouSan = Math.min(0.99, iou(ga, gb) - 0.005);
        const tran = kheGoc + Math.ceil(phu(a) * 0.01);
        out.push({
          phep: `T3 màn hình = file · ${ten} · ${tenPc} · xoay ${rot}°`,
          khePx: d.soPx,
          maxDelta: d.maxDelta,
          kheCoSan: kheGoc,
          iouPhu: Math.round(I * 10000) / 10000,
          doiSoVoiThang: doi,
          ...(d.soPx > tran || I < iouSan ? { loi: `khe ${d.soPx} > trần ${tran} hoặc IoU ${I.toFixed(4)} < ${iouSan.toFixed(4)}` } : {}),
          ...(doi === 0 ? { loi: 'ĐỐI CHỨNG: phối cảnh mà ảnh không đổi' } : {}),
        });
      }
    }
  }
  return out;
}

/* ── T4 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t4(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const size = 0.5;
  const w = size * Math.min(W, H);
  for (const [ten, pc] of [['tứ giác A', PC_A], ['hình thang B', PC_B]] as const) {
    const l = hinh({ size, phoiCanh: pc });
    const a = await dung(F, mot(l), 'file');
    const q = gocPhoiCanh(pc, w, w).map((p) => ({ x: p.x + W / 2, y: p.y + H / 2 }));
    const I = iou(a, toDaGiac(q));
    // Góc đúng chỗ: điểm lùi 3 px vào trong tứ giác (về tâm) phải đặc; lùi 3 px ra ngoài phải trống.
    let gocDung = 0;
    for (const p of q) {
      const vx = W / 2 - p.x;
      const vy = H / 2 - p.y;
      const n = Math.hypot(vx, vy);
      const trong = { x: Math.round(p.x + (vx / n) * 3), y: Math.round(p.y + (vy / n) * 3) };
      const ngoai = { x: Math.round(p.x - (vx / n) * 3), y: Math.round(p.y - (vy / n) * 3) };
      if (a[(trong.y * W + trong.x) * 4 + 3] >= 200 && a[(ngoai.y * W + ngoai.x) * 4 + 3] <= 40) gocDung += 1;
    }
    // ĐỐI CHỨNG DƯƠNG: tứ giác lý tưởng LỆCH một góc 10 % cạnh ⇒ IoU phải tụt rõ.
    const lech = { ...pc, br: { x: pc.br.x + 0.1, y: pc.br.y + 0.1 } };
    const qL = gocPhoiCanh(lech, w, w).map((p) => ({ x: p.x + W / 2, y: p.y + H / 2 }));
    const IL = iou(a, toDaGiac(qL));
    out.push({
      phep: `T4 hình học phối cảnh · ${ten} · IoU với tứ giác lý tưởng`,
      iou: Math.round(I * 10000) / 10000,
      gocDung: `${gocDung}/4`,
      iouDoiChungLech: Math.round(IL * 10000) / 10000,
      ...(I < 0.99 || gocDung < 4 ? { loi: `IoU ${I.toFixed(4)} hoặc góc ${gocDung}/4` } : {}),
      ...(IL > I - 0.02 ? { loi: 'ĐỐI CHỨNG: lệch góc mà IoU không tụt' } : {}),
    });
  }
  return out;
}

/* ── T5 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t5(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const src = await anhDoc(256);
  const size = 0.5;
  const w = size * Math.min(W, H);
  const pc = PC_A;
  const inv = nghichDao(maTranPhoiCanh(pc, w, w))!;
  const soSanh = (a: Anh): { sai: number; psnr: number; n: number } => {
    let tong = 0;
    let tong2 = 0;
    let n = 0;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 4;
        if (a[k + 3] < 255) continue; // chỉ lòng đặc (mép khử răng cưa có alpha < 1)
        const p = apMaTran(inv, i + 0.5 - W / 2, j + 0.5 - H / 2);
        const u = (p.x + w / 2) / w;
        const v = (p.y + w / 2) / w;
        if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) continue;
        const dr = a[k] - u * 255;
        const dg = a[k + 1] - v * 255;
        tong += (Math.abs(dr) + Math.abs(dg)) / 2;
        tong2 += (dr * dr + dg * dg) / 2;
        n += 1;
      }
    }
    const mse = n ? tong2 / n : 0;
    return { sai: n ? tong / n : 0, psnr: mse > 0 ? 10 * Math.log10((255 * 255) / mse) : 99, n };
  };
  const coPc = await dung(F, mot({ ...makeImage(src, 1), size, phoiCanh: pc } as DesignLayer), 'file');
  const coPcMan = await dung(F, mot({ ...makeImage(src, 1), size, phoiCanh: pc } as DesignLayer), 'manHinh');
  const khongPc = await dung(F, mot({ ...makeImage(src, 1), size } as DesignLayer), 'file');
  const r1 = soSanh(coPc);
  const r1m = soSanh(coPcMan);
  const r0 = soSanh(khongPc);
  out.push({
    phep: 'T5 chất lượng lấy mẫu · ảnh dốc màu chiếu phối cảnh · so màu lý thuyết (file)',
    saiTB: Math.round(r1.sai * 100) / 100,
    psnr_dB: Math.round(r1.psnr * 10) / 10,
    soPx: r1.n,
    ...(r1.sai > 2.5 || r1.psnr < 38 ? { loi: `sai TB ${r1.sai.toFixed(2)} hoặc PSNR ${r1.psnr.toFixed(1)} dB` } : {}),
  });
  out.push({
    phep: 'T5 chất lượng lấy mẫu · khung xem (cache)',
    saiTB: Math.round(r1m.sai * 100) / 100,
    psnr_dB: Math.round(r1m.psnr * 10) / 10,
    ...(r1m.sai > 2.5 ? { loi: `sai TB ${r1m.sai.toFixed(2)}` } : {}),
  });
  out.push({
    phep: 'T5b ĐỐI CHỨNG DƯƠNG · bỏ phối cảnh (vẽ thẳng) mà so với lý thuyết phối cảnh',
    saiTB: Math.round(r0.sai * 100) / 100,
    psnr_dB: Math.round(r0.psnr * 10) / 10,
    ...(r0.sai < r1.sai * 4 ? { loi: 'ĐỐI CHỨNG: thước không phân biệt có/không phối cảnh' } : {}),
  });
  return out;
}

/* ── T6 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t6(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const size = 0.4;
  const w = size * Math.min(W, H);
  for (const [sx, sy] of [[30, 0], [0, -20], [25, 10]]) {
    const l = hinh({ size, skewX: sx, skewY: sy });
    const a = await dung(F, mot(l), 'file');
    const tx = Math.tan((sx * Math.PI) / 180);
    const ty = Math.tan((sy * Math.PI) / 180);
    // R·Kx·Ky với R = I: (x, y) ↦ (x(1 + tx·ty) + y·tx, x·ty + y).
    const q = [[-w / 2, -w / 2], [w / 2, -w / 2], [w / 2, w / 2], [-w / 2, w / 2]].map(([x, y]) => ({ x: W / 2 + x * (1 + tx * ty) + y * tx, y: H / 2 + x * ty + y }));
    const I = iou(a, toDaGiac(q));
    out.push({ phep: `T6 hình học nghiêng · skewX ${sx}° skewY ${sy}° · IoU với hình bình hành lý tưởng`, iou: Math.round(I * 10000) / 10000, ...(I < 0.99 ? { loi: `IoU ${I.toFixed(4)}` } : {}) });
  }
  return out;
}

/* ── T7 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t7(F: FabricMod): Promise<Hang[]> {
  const size = 0.5;
  const w = size * Math.min(W, H);
  const nen = hinh({ id: 'nen', size, fill: '#ffffff', phoiCanh: PC_B });
  const bi = hinh({ id: 'bi', size: 0.9, fill: '#ff0000', clipped: true });
  const out: Hang[] = [];
  for (const duong of ['manHinh', 'file'] as const) {
    const a = await dung(F, { layers: [nen, bi] }, duong);
    // PC_B: hai góc trên dời vào 25 % ⇒ điểm (tâm-x ± 0,4w, đỉnh +4 px) nằm TRONG hộp cũ nhưng NGOÀI hình thang.
    const x = Math.round(W / 2 - 0.4 * w);
    const y = Math.round(H / 2 - w / 2 + 4);
    const ngoai = a[(y * W + x) * 4 + 3];
    const tam = a[((H / 2) * W + W / 2) * 4];
    out.push({
      phep: `T7 nền clipping có phối cảnh · ${duong} · lớp bị cắt chỉ hiện trong hình thang`,
      alphaNgoaiHinhThang: ngoai,
      doTaiTam: tam,
      ...(ngoai > 10 || tam < 200 ? { loi: `ngoài α ${ngoai} / tâm R ${tam}` } : {}),
    });
  }
  return out;
}

/* ── T8 ─────────────────────────────────────────────────────────────────────────────────────── */
function t8(): Hang[] {
  const out: Hang[] = [];
  for (const canh of [400, 800]) {
    for (const s of [1, 2]) {
      const c = document.createElement('canvas');
      c.width = Math.ceil(canh * 1.6 * s);
      c.height = Math.ceil(canh * 1.6 * s);
      const x = c.getContext('2d', { willReadFrequently: true });
      if (!x) continue;
      const mau: number[] = [];
      for (let lan = 0; lan < 5; lan++) {
        x.setTransform(s, 0, 0, s, (c.width / 2), (c.height / 2));
        const t0 = performance.now();
        veQuaPhoiCanh(x, PC_A, canh, canh, 10, (cc) => {
          cc.fillStyle = '#1e6bff';
          cc.fillRect(-canh / 2, -canh / 2, canh, canh);
        });
        x.getImageData(0, 0, 1, 1);
        mau.push(performance.now() - t0);
      }
      mau.sort((a, b) => a - b);
      out.push({ phep: `T8 thời gian một lượt chiếu · hộp ${canh}² cảnh · thang ${s}`, trungVi_ms: Math.round(mau[2] * 10) / 10, min_ms: Math.round(mau[0] * 10) / 10 });
      c.width = 1;
      c.height = 1;
    }
  }
  return out;
}

/* ── T9 ─────────────────────────────────────────────────────────────────────────────────────── */
async function t9(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  for (const [ten, extra] of [['thường', {}], ['nghiêng + phối cảnh', { skewX: 15, phoiCanh: PC_A }]] as const) {
    const layers: DesignLayer[] = [];
    for (let i = 0; i < 40; i += 1) layers.push(hinh({ id: `p${i}`, size: 0.1, dx: (i % 8) / 10 - 0.35, dy: Math.floor(i / 8) / 10 - 0.2, ...extra }));
    let doc: DesignDoc = { layers };
    const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W, height: H });
    const tt = taoTrangThai();
    const lop = taoHoLop(F);
    try {
      dongBoDoc(lop, sc, doc, { w: W, h: H }, 1, tt, { editable: true });
      sc.renderAll();
      const N = 200;
      const mau: number[] = [];
      for (let vong = 0; vong < 5; vong += 1) {
        const t0 = performance.now();
        for (let i = 0; i < N; i += 1) {
          const k = i % 40;
          doc = { layers: doc.layers.map((l, j) => (j === k ? { ...l, dx: l.dx + 0.0005 } : l)) };
          dongBoDoc(lop, sc, doc, { w: W, h: H }, 1, tt, { editable: true });
          sc.renderAll();
        }
        sc.getContext().getImageData(0, 0, 1, 1);
        mau.push(((performance.now() - t0) / N) * 1000);
      }
      mau.sort((a, b) => a - b);
      out.push({ phep: `T9 khung kéo · 40 hình ${ten} · dongBoDoc + renderAll µs/khung (trung vị 5 × 200)`, trungVi_us: Math.round(mau[2]), min_us: Math.round(mau[0]) });
    } finally {
      xoaTrangThai(tt);
      void sc.dispose().catch(() => undefined);
    }
  }
  const [thuong, bd] = out;
  if (thuong && bd && (bd.trungVi_us as number) > (thuong.trungVi_us as number) * 3 + 200) {
    bd.loi = 'khung kéo lớp biến đổi chậm hơn 3× — cache không giữ (phối cảnh bị chiếu lại mỗi khung?)';
  }
  return out;
}

/* ── T10 ────────────────────────────────────────────────────────────────────────────────────── */
function t10(F: FabricMod): Hang[] {
  const out: Hang[] = [];
  const size = 0.4;
  const w = size * Math.min(W, H);
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W, height: H });
  const tt = taoTrangThai();
  try {
    const keoRa: PhoiCanh = { ...PHOI_CANH_0, tr: { x: 0.3, y: -0.2 } };
    const doc: DesignDoc = {
      layers: [
        hinh({ id: 'pc', size, phoiCanh: keoRa }),
        hinh({ id: 'ng', size, skewX: 30, dy: 0 }),
        hinh({ id: 'thuong', size }),
      ],
    };
    dongBoDoc(taoHoLop(F), sc, doc, { w: W, h: H }, 1, tt, { editable: true });
    const o = (id: string) => tt.ho.get(id) as unknown as { containsPoint(p: { x: number; y: number }): boolean };
    const P = (x: number, y: number) => new F.Point(W / 2 + x, H / 2 + y);
    // Góc tr kéo ra (+0,3w, −0,2w): điểm (w/2 + 0,2w, −w/2 − 0,1w) nằm trong tứ giác, ngoài hộp cũ.
    const trungNgoaiHop = o('pc').containsPoint(P(w / 2 + 0.2 * w, -w / 2 - 0.1 * w));
    // Nghiêng x 30°: mép trên dời −w/2·tan30 ⇒ góc trên-PHẢI của hộp bao (w/2 + w/2·tan30·0,9, −w/2 + 2) nằm ngoài hình bình hành.
    const t30 = Math.tan(Math.PI / 6);
    const truotGocBao = !o('ng').containsPoint(P(w / 2 + (w / 2) * t30 * 0.9, -w / 2 + 2));
    const trungLongBinhHanh = o('ng').containsPoint(P(-w / 2 - (w / 2) * t30 * 0.5, -w / 2 + 4));
    const thuongNhuCu = o('thuong').containsPoint(P(w / 2 - 1, -w / 2 + 1)) && !o('thuong').containsPoint(P(w / 2 + 3, 0));
    out.push({
      phep: 'T10 bấm trúng theo tứ giác thật (phối cảnh kéo ra · góc hộp bao của hình nghiêng · lớp thường như cũ)',
      trungNgoaiHop,
      truotGocBao,
      trungLongBinhHanh,
      thuongNhuCu,
      ...(!trungNgoaiHop || !truotGocBao || !trungLongBinhHanh || !thuongNhuCu ? { loi: 'vùng bấm không theo tứ giác' } : {}),
    });
  } finally {
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
  return out;
}

export async function chay(): Promise<Hang[]> {
  const F = await napFabric();
  if (!F) return [{ phep: 'nạp fabric', loi: 'napFabric() trả null — không có canvas 2D thật' }];
  const anh = await anhDoc(128);
  const bang: Hang[] = [];
  const buoc: Array<[string, () => Promise<Hang[]> | Hang[]]> = [
    ['T1', () => t1(F, anh)],
    ['T2', () => t2(F, anh)],
    ['T3', () => t3(F, anh)],
    ['T4', () => t4(F)],
    ['T5', () => t5(F)],
    ['T6', () => t6(F)],
    ['T7', () => t7(F)],
    ['T8', () => t8()],
    ['T9', () => t9(F)],
    ['T10', () => t10(F)],
  ];
  for (const [ten, f] of buoc) {
    try {
      bang.push(...(await f()));
    } catch (e) {
      bang.push({ phep: ten, loi: String((e as Error)?.stack ?? e).slice(0, 400) });
    }
  }
  return bang;
}
