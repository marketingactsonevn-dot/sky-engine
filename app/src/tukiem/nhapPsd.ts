/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BÀN ĐO PIXEL — NHẬP PSD MẪU ALBUM/THIỆP (HM-RT-36) — CHẠY TRONG CHROME THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Phần thuần (bộ đọc, ánh xạ, báo cáo) ở gate jsdom `check:design:psd`. File này hỏi câu về PIXEL — cần canvas
 * 2D thật và CHÍNH đường vẽ của app:
 *
 *   N1 · IDENTITY trong mã mới: ảnh làm NỀN CẮT với `catTheoHinh: false` ≡ không có khoá (0 px, khung xem + file).
 *        (Xuyên phiên bản: vân tay LAYER-PRO — `LAYERPRO_BIEU=vantay` — có thêm ca «nền cắt là ảnh».)
 *   N2 · CẮT THEO HÌNH: nền là PNG hình tròn nền trong suốt, lớp bị cắt phủ kín hộp ⇒ ngoài hình tròn 0 px lớp bị
 *        cắt; trong hình tròn đủ. ĐỐI CHỨNG DƯƠNG: tắt cờ ⇒ lớp bị cắt tràn cả hộp (đếm được).
 *   N3 · MẪU NHẬP DỰNG LẠI ĐÚNG: PSD tổng hợp 600×400 (nền, khung tròn mép mềm làm nền cắt, ảnh bị cắt, chữ
 *        multiply, lớp có mặt nạ, Fill 50 %, thư mục, lớp/thư mục tắt mắt) ⇒ `chuyenPsd` với BỘ VẼ THẬT
 *        (`psdVe.ts`, PNG thật) ⇒ dựng bằng ĐƯỜNG XUẤT (`renderDesignLayer`) và khung xem ⇒ so với bộ ghép THAM
 *        CHIẾU độc lập (tính từ điểm ảnh giải thẳng từ PSD, công thức W3C). ĐỐI CHỨNG DƯƠNG: cùng doc bỏ cờ cắt
 *        theo hình ⇒ phải lệch lớn.
 *   N4 · PSD THẬT (tuỳ chọn — `PSD_THAT=<file danh sách>` ở người lái): nhập qua đúng cửa app, dựng bằng đường
 *        xuất, so với ẢNH GHÉP của chính Photoshop trên tập «đơn giản».
 *   N5 · THỜI GIAN: mẫu 3000×2000 · 12 lớp 1500×1000 — giải + mã hoá PNG (`chuyenPsd`) và dựng file.
 *
 * Mỗi phép ghi số; hàng mang khoá `loi` = ĐỎ (luật của `chay-ban-can.mjs`).
 * CHẠY: `npm run check:design:psd:that` (người lái `scripts/design/chay-nhap-psd.mjs`).
 */
import { taoHoLop } from '../components/design/doiTuong';
import { chuanBiTatCa, dongBoDoc, taoTrangThai, xoaTrangThai } from '../components/design/dongBo';
import { napFabric, type FabricMod } from '../components/design/napFabric';
import { BO_VE_PSD } from '../components/design/psdVe';
import { makeImage, type DesignDoc, type DesignLayer, type ImageLayer } from '../lib/design';
import { renderDesignLayer } from '../lib/designRender';
import { docPsd, giaiAnhGhep, giaiDiemAnh, giaiMatNa, type BanGhiPsd, type TaiLieuPsd } from '../lib/psd/docPsd';
import { chuyenPsd } from '../lib/psd/nhapPsd';
import { dungCayPsd } from '../lib/psd/psdSangDesign';
import { useDesignStore } from '../store/useDesignStore';
import { dac, doc as docMau, ghiPsd, type LopGhi } from './psdGhi';

interface Hang {
  phep: string;
  [k: string]: unknown;
}

/** Dựng doc ở khổ `w×h` theo đường KHUNG XEM (cache Fabric bật) — cùng khuôn `layerProVanTay.dung`. */
async function dungManHinh(F: FabricMod, d: DesignDoc, w: number, h: number): Promise<Uint8ClampedArray> {
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: w, height: h });
  const tt = taoTrangThai();
  try {
    dongBoDoc(taoHoLop(F), sc, d, { w, h }, 1, tt, { editable: false });
    await chuanBiTatCa(tt, 1, 8192, true);
    sc.setViewportTransform([1, 0, 0, 1, 0, 0]);
    sc.renderAll();
    const c = sc.lowerCanvasEl.getContext('2d', { willReadFrequently: true });
    if (!c) throw new Error('Không đọc lại được canvas.');
    return c.getImageData(0, 0, w, h).data;
  } finally {
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
}

/**
 * Dựng doc bằng ĐƯỜNG XUẤT thật (`renderDesignLayer` → PNG) rồi giải PNG về RGBA thẳng. Khung Thiết kế đặt đúng
 * khổ canvas trước — đúng trạng thái app sau `openProject` (`startBlankCanvas` → `setFrame`); thiếu bước này đường
 * xuất phóng cảnh theo khung CŨ của store và phép so đo phép lấy mẫu lại chứ không đo lượt nhập.
 */
async function dungFile(d: DesignDoc, w: number, h: number): Promise<{ rgba: Uint8ClampedArray; ms: number }> {
  useDesignStore.getState().setFrame(w, h);
  const t0 = performance.now();
  const png = await renderDesignLayer(d, w, h);
  const ms = performance.now() - t0;
  const bmp = await createImageBitmap(png.blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('canvas 2D');
  x.drawImage(bmp, 0, 0);
  bmp.close();
  return { rgba: x.getImageData(0, 0, w, h).data, ms };
}

/** Lệch giữa ảnh RGBA thẳng `a` và ảnh tham chiếu float nhân sẵn `r` (0..1), theo thang /255 trên màu nhân sẵn. */
function lechThamChieu(a: Uint8ClampedArray, r: Float32Array, nguong = 3): { soPx: number; maxDelta: number; phu: number } {
  let soPx = 0;
  let maxDelta = 0;
  let phu = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aa = a[i + 3] / 255;
    let d = Math.abs(aa - r[i + 3]) * 255;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((a[i + c] / 255) * aa - r[i + c]) * 255);
    if (aa > 0 || r[i + 3] > 0) phu += 1;
    if (d > nguong) soPx += 1;
    if (d > maxDelta) maxDelta = d;
  }
  return { soPx, maxDelta: Math.round(maxDelta * 10) / 10, phu };
}

function lechAnh(a: Uint8ClampedArray, b: Uint8ClampedArray, nguong = 0): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aa = a[i + 3];
    const ab = b[i + 3];
    const d = Math.max(
      Math.abs((a[i] * aa) / 255 - (b[i] * ab) / 255),
      Math.abs((a[i + 1] * aa) / 255 - (b[i + 1] * ab) / 255),
      Math.abs((a[i + 2] * aa) / 255 - (b[i + 2] * ab) / 255),
      Math.abs(aa - ab),
    );
    if (d > nguong) n += 1;
  }
  return n;
}

/**
 * BỘ GHÉP THAM CHIẾU — độc lập với Fabric/đường vẽ của app: điểm ảnh giải thẳng từ PSD, công thức W3C
 * (source-over; multiply tách kênh), độ mờ × Fill × độ mờ thư mục, mặt nạ người dùng, cắt theo ALPHA của nền
 * (kể cả mặt nạ nền, KHÔNG độ mờ nền — đúng thứ app vẽ và báo cáo nói ra), mắt lớp + mắt thư mục.
 */
async function ghepThamChieu(t: TaiLieuPsd, boCatTheoHinh = false): Promise<Float32Array> {
  const W = t.rong;
  const H = t.cao;
  const out = new Float32Array(W * H * 4);
  type Nut = ReturnType<typeof dungCayPsd>[number];
  const alphaLop = async (b: BanGhiPsd, rgba: Uint8ClampedArray): Promise<Float32Array> => {
    const al = new Float32Array(W * H);
    const { x: hx, y: hy, w, h } = b.hop;
    const mn = b.matNa && !b.matNa.tat ? await giaiMatNa(t, b) : null;
    for (let y = 0; y < h; y++) {
      const Y = hy + y;
      if (Y < 0 || Y >= H) continue;
      for (let x = 0; x < w; x++) {
        const X = hx + x;
        if (X < 0 || X >= W) continue;
        let a = boCatTheoHinh ? 1 : rgba[(y * w + x) * 4 + 3] / 255;
        if (b.matNa && !b.matNa.tat) {
          const m = b.matNa.hop;
          const px = X - m.x;
          const py = Y - m.y;
          a *= (mn && px >= 0 && py >= 0 && px < m.w && py < m.h ? mn[py * m.w + px] : b.matNa.macDinh) / 255;
        }
        al[Y * W + X] = a;
      }
    }
    return al;
  };
  const ve = async (ds: readonly Nut[], heSo: number, hien: boolean): Promise<void> => {
    let nenAlpha: Float32Array | null = null;
    let nenHien = true;
    for (const n of ds) {
      if (n.loai === 'nhom') {
        const g = n.tam.bg as BanGhiPsd;
        nenAlpha = null;
        await ve(n.tam.con, heSo * (g.doMo / 255), hien && g.hien);
        continue;
      }
      const b = n.bg;
      const rgba = await giaiDiemAnh(t, b);
      if (!rgba) {
        if (!b.cat) nenAlpha = new Float32Array(W * H);
        continue;
      }
      if (!b.cat) {
        nenAlpha = await alphaLop(b, rgba);
        nenHien = b.hien;
      }
      if (!hien || !b.hien || (b.cat && !nenHien)) continue;
      const k = (b.doMo / 255) * (b.doDac / 255) * heSo;
      const nhan = b.hoa === 'mul ';
      const { x: hx, y: hy, w, h } = b.hop;
      const mn = b.matNa && !b.matNa.tat ? await giaiMatNa(t, b) : null;
      for (let y = 0; y < h; y++) {
        const Y = hy + y;
        if (Y < 0 || Y >= H) continue;
        for (let x = 0; x < w; x++) {
          const X = hx + x;
          if (X < 0 || X >= W) continue;
          const i = Y * W + X;
          const s = (y * w + x) * 4;
          let as = (rgba[s + 3] / 255) * k;
          if (b.matNa && !b.matNa.tat) {
            const m = b.matNa.hop;
            const px = X - m.x;
            const py = Y - m.y;
            as *= (mn && px >= 0 && py >= 0 && px < m.w && py < m.h ? mn[py * m.w + px] : b.matNa.macDinh) / 255;
          }
          if (b.cat) as *= nenAlpha ? nenAlpha[i] : 0;
          if (as <= 0) continue;
          const o = i * 4;
          const ab = out[o + 3];
          for (let c = 0; c < 3; c++) {
            const cs = rgba[s + c] / 255;
            const cbP = out[o + c];
            const cb = ab > 0 ? cbP / ab : 0;
            const tron = nhan ? cs * cb : cs;
            out[o + c] = as * (1 - ab) * cs + as * ab * tron + (1 - as) * cbP;
          }
          out[o + 3] = as + ab * (1 - as);
        }
      }
    }
  };
  await ve(dungCayPsd(t.lop), 1, true);
  return out;
}

/** RGBA nền trong suốt với đĩa tròn mép mềm (alpha giảm tuyến tính 6 px ở mép). */
function diaTron(n: number, r: number, mau: [number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2);
      const a = Math.round(Math.max(0, Math.min(1, (r - d) / 6)) * 255);
      out.set([mau[0], mau[1], mau[2], a], (y * n + x) * 4);
    }
  }
  return out;
}

/* ── N1 + N2 ───────────────────────────────────────────────────────────────────────────────── */
async function n12(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const W = 400;
  const H = 300;
  const c = document.createElement('canvas');
  c.width = 200;
  c.height = 200;
  const x = c.getContext('2d');
  if (!x) throw new Error('canvas 2D');
  x.fillStyle = '#1e6bff';
  x.beginPath();
  x.arc(100, 100, 80, 0, Math.PI * 2);
  x.fill();
  const tron = c.toDataURL('image/png');
  const d = document.createElement('canvas');
  d.width = 10;
  d.height = 10;
  const y = d.getContext('2d');
  if (!y) throw new Error('canvas 2D');
  y.fillStyle = '#ff3b30';
  y.fillRect(0, 0, 10, 10);
  const do10 = d.toDataURL('image/png');
  const taoDoc = (co: boolean | undefined): DesignDoc => {
    const nen: ImageLayer = { ...makeImage(tron, 1), id: 'nen', size: 200 / 300, radius: 0 };
    if (co !== undefined) nen.catTheoHinh = co;
    const cat: DesignLayer = { ...makeImage(do10, 1), id: 'cat', size: 200 / 300, radius: 0, clipped: true };
    return { layers: [nen, cat] };
  };
  const dungCa = async (dd: DesignDoc, duong: 'manHinh' | 'file'): Promise<Uint8ClampedArray> =>
    duong === 'manHinh' ? dungManHinh(F, dd, W, H) : (await dungFile(dd, W, H)).rgba;
  for (const duong of ['manHinh', 'file'] as const) {
    const vang = await dungCa(taoDoc(undefined), duong);
    const tat = await dungCa(taoDoc(false), duong);
    const n = lechAnh(vang, tat);
    out.push({ phep: `N1 IDENTITY · ${duong} · nền cắt là ảnh · catTheoHinh:false ≡ không khoá`, soPx: n, ...(n ? { loi: 'khoá tắt vẫn đổi pixel' } : {}) });
  }
  /* N2: đếm điểm ĐỎ (lớp bị cắt) ngoài/trong đĩa bán kính 80 px quanh tâm khung. */
  const dem = (a: Uint8ClampedArray): { ngoai: number; trong: number } => {
    let ngoai = 0;
    let trong = 0;
    for (let yy = 0; yy < H; yy++) {
      for (let xx = 0; xx < W; xx++) {
        const i = (yy * W + xx) * 4;
        const doDo = a[i + 3] > 128 && a[i] > 200 && a[i + 2] < 100;
        if (!doDo) continue;
        const r = Math.hypot(xx + 0.5 - W / 2, yy + 0.5 - H / 2);
        if (r > 81.5) ngoai += 1;
        else if (r < 78.5) trong += 1;
      }
    }
    return { ngoai, trong };
  };
  const trongKy = Math.PI * 78.5 * 78.5;
  const anh: Record<string, Uint8ClampedArray> = {};
  for (const duong of ['manHinh', 'file'] as const) {
    const bat = await dungCa(taoDoc(true), duong);
    anh[duong] = bat;
    const k = dem(bat);
    const ok = k.ngoai === 0 && k.trong > trongKy * 0.97;
    out.push({ phep: `N2 cắt theo HÌNH · ${duong} · lớp bị cắt chỉ trong đĩa`, ngoaiDia_px: k.ngoai, trongDia_px: k.trong, ...(ok ? {} : { loi: 'lớp bị cắt tràn ra ngoài hình của nền (hoặc thiếu trong hình)' }) });
    const hop = dem(await dungCa(taoDoc(undefined), duong));
    const tran = hop.ngoai > 5000;
    out.push({ phep: `N2 ĐỐI CHỨNG DƯƠNG · ${duong} · cắt theo HỘP (doc cũ) ⇒ tràn cả hộp`, ngoaiDia_px: hop.ngoai, ...(tran ? {} : { loi: 'máy đếm không thấy phần tràn — phép N2 mù' }) });
  }
  const khe = lechAnh(anh.manHinh, anh.file, 3);
  out.push({ phep: 'N2 màn hình = file · cắt theo hình', soPx: khe, ...(khe ? { loi: 'khung xem và file vẽ khác nhau' } : {}) });
  return out;
}

/* ── N3 ─────────────────────────────────────────────────────────────────────────────────────── */
async function n3(F: FabricMod): Promise<Hang[]> {
  const out: Hang[] = [];
  const W = 600;
  const H = 400;
  const matNaHoa = new Uint8Array(120 * 120).map((_, i) => Math.round(((i % 120) / 119) * 255));
  const lop: LopGhi[] = [
    { ten: 'Nền giấy', hop: { x: 0, y: 0, w: W, h: H }, rgba: dac(W, H, 250, 244, 236) },
    { ten: 'Khung tròn', hop: { x: 40, y: 60, w: 240, h: 240 }, rgba: diaTron(240, 110, [255, 255, 255]) },
    { ten: 'Ảnh cưới', hop: { x: 20, y: 40, w: 280, h: 280 }, rgba: docMau(280, 280, 5).map((v, i) => (i % 4 === 3 ? 255 : v)) as Uint8ClampedArray, cat: true },
    { ten: 'Tên dâu rể', hop: { x: 320, y: 40, w: 240, h: 60 }, rgba: docMau(240, 60, 7), hoa: 'mul ', doMo: 200 },
    { ten: 'Hoa', hop: { x: 340, y: 140, w: 120, h: 120 }, rgba: diaTron(120, 55, [230, 90, 140]), matNa: { hop: { x: 340, y: 140, w: 120, h: 120 }, xam: matNaHoa } },
    {
      ten: 'Trang trí',
      nhom: {
        con: [
          { ten: 'Dải', hop: { x: 300, y: 300, w: 280, h: 40 }, rgba: docMau(280, 40, 9), doDac: 128 },
          { ten: 'Tắt mắt', hien: false, hop: { x: 0, y: 0, w: 50, h: 50 }, rgba: dac(50, 50, 0, 0, 0) },
        ],
      },
    },
    { ten: 'Thư mục tắt', hien: false, nhom: { con: [{ ten: 'Bên trong', hop: { x: 500, y: 200, w: 80, h: 80 }, rgba: dac(80, 80, 0, 200, 0) }] } },
  ];
  const bytes = await ghiPsd({ rong: W, cao: H, lop });
  const kq = await chuyenPsd({ ten: 'mau-album.psd', bytes }, BO_VE_PSD);
  const t = docPsd(bytes);
  const ref = await ghepThamChieu(t);
  const file = await dungFile(kq.doc, W, H);
  const man = await dungManHinh(F, kq.doc, W, H);
  const lf = lechThamChieu(file.rgba, ref);
  const lm = lechThamChieu(man, ref);
  const bao = kq.baoCao.muc.map((m) => m.ma).join(',') || '—';
  out.push({ phep: 'N3 mẫu nhập · ĐƯỜNG XUẤT = bộ ghép tham chiếu (lệch > 3/255)', soPx: lf.soPx, maxDelta: lf.maxDelta, phuPx: lf.phu, baoCao: bao, ...(lf.soPx > 0 ? { loi: 'mẫu nhập vẽ ra khác PSD' } : {}) });
  out.push({ phep: 'N3 mẫu nhập · KHUNG XEM = bộ ghép tham chiếu (lệch > 3/255)', soPx: lm.soPx, maxDelta: lm.maxDelta, ...(lm.soPx > 0 ? { loi: 'khung xem vẽ mẫu nhập khác PSD' } : {}) });
  const khe = lechAnh(man, file.rgba, 3);
  out.push({ phep: 'N3 màn hình = file (mẫu nhập)', soPx: khe, ...(khe ? { loi: 'khung xem khác file' } : {}) });
  /* ĐỐI CHỨNG DƯƠNG: bỏ cờ cắt theo hình ⇒ ảnh cưới tràn cả hộp 240×240 của khung tròn. */
  const boCo: DesignDoc = { ...kq.doc, layers: kq.doc.layers.map((l) => (l.kind === 'image' ? { ...l, catTheoHinh: undefined } : l)) };
  const lb = lechThamChieu((await dungFile(boCo, W, H)).rgba, ref);
  out.push({ phep: 'N3 ĐỐI CHỨNG DƯƠNG · bỏ cắt theo hình ⇒ phải lệch lớn', soPx: lb.soPx, ...(lb.soPx > 5000 ? {} : { loi: 'máy so không thấy khác biệt — N3 mù' }) });
  const refBoCat = await ghepThamChieu(t, true);
  const lr = lechThamChieu(file.rgba, refBoCat);
  out.push({ phep: 'N3 ĐỐI CHỨNG DƯƠNG · tham chiếu cắt theo HỘP ⇒ phải lệch lớn so với file', soPx: lr.soPx, ...(lr.soPx > 5000 ? {} : { loi: 'tham chiếu không phân biệt được hai kiểu cắt' }) });
  return out;
}

/* ── N4 ─────────────────────────────────────────────────────────────────────────────────────── */
function donGian(t: TaiLieuPsd): string | null {
  for (const b of t.lop) {
    if (b.laDauDong || !b.hien) continue;
    if (b.laNhom) {
      if ((b.hoa !== 'pass' && b.hoa !== 'norm') || b.matNa || b.matNaVector || b.hieuUng.length) return 'thư mục';
      continue;
    }
    if (b.hoa !== 'norm' || b.hieuUng.length || b.loai === 'chinh' || b.loai === 'to' || b.loai === 'vector' || (b.matNaVector && !b.matNaVector.tat)) return 'lớp';
  }
  return null;
}

async function n4(ds: string[]): Promise<Hang[]> {
  const out: Hang[] = [];
  let soSanh = 0;
  let khop = 0;
  let tongPx = 0;
  let tongLech = 0;
  let tongLop = 0;
  let msNhap = 0;
  const lech: string[] = [];
  for (const ten of ds) {
    const r = await fetch(`/__psd_do/${ten}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    const t0 = performance.now();
    let kq;
    try {
      kq = await chuyenPsd({ ten, bytes }, BO_VE_PSD);
    } catch (e) {
      out.push({ phep: `N4 · ${ten}`, khongMo: String(e).slice(0, 120) });
      continue;
    }
    msNhap += performance.now() - t0;
    tongLop += kq.baoCao.soLop;
    const t = docPsd(bytes);
    if (donGian(t) || !t.coVungLop) continue;
    const g = await giaiAnhGhep(t);
    if (!g) continue;
    let trang = true;
    for (let i = 0; i < g.length && trang; i += 4) if (g[i] !== 255 || g[i + 1] !== 255 || g[i + 2] !== 255 || g[i + 3] !== 255) trang = false;
    if (trang) continue;
    const ref = new Float32Array(g.length);
    for (let i = 0; i < g.length; i += 4) {
      const a = g[i + 3] / 255;
      ref[i] = (g[i] / 255) * a;
      ref[i + 1] = (g[i + 1] / 255) * a;
      ref[i + 2] = (g[i + 2] / 255) * a;
      ref[i + 3] = a;
    }
    const file = await dungFile(kq.doc, t.rong, t.cao);
    const l = lechThamChieu(file.rgba, ref, 3);
    soSanh += 1;
    tongPx += l.phu;
    tongLech += l.soPx;
    if (l.soPx <= Math.max(2, l.phu * 0.001)) khop += 1;
    else lech.push(`${ten}:${l.soPx}/${l.phu}`);
  }
  out.push({
    phep: 'N4 PSD THẬT · nhập qua cửa app + dựng bằng đường xuất vs ẢNH GHÉP Photoshop',
    file: ds.length,
    soSanh,
    khop,
    lop: tongLop,
    px: tongPx,
    lechPx: tongLech,
    msNhapTong: Math.round(msNhap),
    lech: lech.slice(0, 6).join(' · ') || '—',
  });
  return out;
}

/* ── N5 ─────────────────────────────────────────────────────────────────────────────────────── */
async function n5(): Promise<Hang[]> {
  const W = 3000;
  const H = 2000;
  const lop: LopGhi[] = [{ ten: 'Nền', hop: { x: 0, y: 0, w: W, h: H }, rgba: dac(W, H, 240, 240, 240) }];
  for (let i = 0; i < 11; i++) lop.push({ ten: `Ảnh ${i + 1}`, hop: { x: (i % 4) * 500, y: Math.floor(i / 4) * 500, w: 1500, h: 1000 }, rgba: docMau(1500, 1000, i + 1) });
  const tGhi = performance.now();
  const bytes = await ghiPsd({ rong: W, cao: H, lop });
  const msGhi = performance.now() - tGhi;
  const t0 = performance.now();
  const kq = await chuyenPsd({ ten: 'lon.psd', bytes }, BO_VE_PSD);
  const msNhap = performance.now() - t0;
  const file = await dungFile(kq.doc, W, H);
  return [
    {
      phep: 'N5 THỜI GIAN · 3000×2000 · 12 lớp (11 × 1500×1000) · PackBits',
      mb: Math.round(bytes.length / 1e5) / 10,
      msGhiTongHop: Math.round(msGhi),
      msDocCauTruc: kq.baoCao.msDoc,
      msGiaiVaMaHoa: Math.round(msNhap),
      msDungFile: Math.round(file.ms),
    },
  ];
}

export async function chay(o: { psdThat?: string[]; boN5?: boolean } = {}): Promise<Hang[]> {
  const F = await napFabric();
  if (!F) return [{ phep: 'nạp fabric', loi: 'napFabric() trả null — không có canvas 2D thật' }];
  const bang: Hang[] = [];
  for (const [ten, f] of [
    ['N1+N2', () => n12(F)],
    ['N3', () => n3(F)],
    ...(o.psdThat?.length ? ([['N4', () => n4(o.psdThat as string[])]] as const) : []),
    ...(o.boN5 ? [] : ([['N5', () => n5()]] as const)),
  ] as Array<[string, () => Promise<Hang[]>]>) {
    try {
      bang.push(...(await f()));
    } catch (e) {
      bang.push({ phep: ten, loi: String((e as Error)?.stack ?? e).slice(0, 400) });
    }
  }
  return bang;
}
