/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BÀN ĐO BA GIỚI HẠN CÒN LẠI CỦA LỚP DESIGN — CHẠY TRONG CHROME THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Ba giới hạn này được chấp nhận «CÓ SỐ». Chưa ai đo, nên nó vẫn là ba câu
 * đoán. File này biến từng câu thành một con số, và mỗi con số đi kèm ĐỐI CHỨNG DƯƠNG đo cùng
 * lượt cùng máy đo — ra 0 ở đối chứng dương nghĩa là máy đo hỏng, cả lượt phải vứt.
 *
 * VÌ SAO PHẢI LÀ CHROME CHỨ KHÔNG JSDOM: cả ba câu đều là câu về PIXEL. `napFabric.ts` hỏi
 * `coCanvas2D()` trước khi `import('fabric')`, nên dưới jsdom (`getContext` trả `null`) không có
 * một đối tượng Fabric nào để đo. Cùng lý do `check:design:cove:that` phải ra Chrome.
 *
 * BA PHÉP:
 *   D1 · DẢI — ảnh cao hơn trần canvas bị `xuat.ts` chia 2/4/8 dải. Fabric cull đối tượng
 *        NGOÀI khung nhìn theo HỘP BAO (`skipOffscreen`, `FabricObject.render` — fabric
 *        `dist/index.mjs:5853`), mà hộp bao KHÔNG chứa phần bóng/quầng thò ra.
 *   D2 · OPACITY < 1 + SƠN CHỒNG — `_setOpacity` nhân `globalAlpha` TRƯỚC khi vẽ. Có cache:
 *        nội dung hợp thành ở alpha 1 rồi cả cụm nhân opacity (đúng nghĩa CSS `opacity`, tức
 *        đúng bản 2.3 và đúng khung xem hôm nay). Không cache — chính là đường xuất — thì TỪNG
 *        nhát sơn nhân opacity riêng.
 *   D3 · BASELINE 1,13 — `FONT_MULT` (doiTuong.ts) đưa BƯỚC DÒNG của Fabric về khớp CSS, nhưng
 *        dòng CUỐI Fabric bỏ hệ số `lineHeight`. Đo: bắt thẳng `fillText` của Fabric lấy
 *        baseline thật, so với baseline THẬT của một hộp DOM cùng bộ CSS (`textCommonCss`).
 *
 * CHẠY:  npm run do:design:gioihan
 *        (= `DO_CHROME_BIEU="(await import('/src/tukiem/gioiHanDesign.ts')).chay()"` qua người
 *        lái Chrome sẵn có `scripts/retouch/chrome/chay-ban-can.mjs`)
 *
 * File nằm trong `src/` chứ không `scripts/` vì cùng lẽ với `tukiem/coveThat.ts`: nó chỉ chạy
 * khi có người `import()` nó, nên bản cài không tải một byte nào.
 */
import { taoHoLop } from '../components/design/doiTuong';
import { chuanBiTatCa, dongBoDoc, taoTrangThai, xoaTrangThai } from '../components/design/dongBo';
import { napFabric, type FabricMod } from '../components/design/napFabric';
import { xuatLopDesign } from '../components/design/xuat';
import { makeShape, makeText, type DesignDoc, type DesignLayer, type ShapeLayer, type TextLayer } from '../lib/design';
import { textCommonCss, textFontSize } from '../lib/designCss';
import { useDesignStore } from '../store/useDesignStore';

/** Một hàng kết quả. Khoá `loi` có mặt = cả lượt chạy ĐỎ (luật của `chay-ban-can.mjs`). */
export interface Hang {
  phep: string;
  [k: string]: unknown;
}

const lam2 = (n: number): number => Math.round(n * 100) / 100;

/* ================================================================================================
 * MÁY ĐO PIXEL — dùng chung cho D1 và D2
 * ============================================================================================== */

interface Anh {
  d: Uint8ClampedArray;
  w: number;
  h: number;
}

async function anhCuaBlob(blob: Blob, w: number, h: number): Promise<Anh> {
  const bm = await createImageBitmap(blob);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('Không mở được canvas đọc lại PNG.');
  c.drawImage(bm, 0, 0);
  bm.close();
  const d = c.getImageData(0, 0, w, h).data;
  cv.width = 1;
  cv.height = 1;
  return { d, w, h };
}

function anhCuaCanvas(cv: HTMLCanvasElement): Anh {
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('Không mở được canvas đọc lại cảnh.');
  return { d: c.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height };
}

interface Lech {
  /** Số pixel lệch quá `nguong` (đơn vị: kênh ĐÃ NHÂN ALPHA — xem `soAnh`). */
  soPx: number;
  maxDelta: number;
  hangDinhNhat: number;
  yDau: number;
  yCuoi: number;
}

/**
 * ĐẾM PIXEL LỆCH THEO KÊNH **ĐÃ NHÂN ALPHA**, KHÔNG THEO KÊNH THÔ.
 *
 * Bài học của lượt đo đầu 08/09: so thẳng RGBA thô báo `maxDelta 255` ở một vùng mà hồ sơ alpha
 * của CẢ HAI ảnh đều là 1–2/255 — tức một vùng gần như trong suốt hoàn toàn, nơi RGB không có
 * nghĩa (PNG lưu màu KHÔNG nhân alpha; pixel alpha = 1 thì R,G,B là số rác của phép làm tròn và
 * hai lượt vẽ khác nhau cho hai số rác khác nhau). Máy đo ấy báo động về thứ không ai nhìn thấy,
 * và tệ hơn: nó ĐÈ mất tín hiệu thật vì `maxDelta` bị số rác chiếm chỗ.
 *
 * Nhân alpha là đúng câu hỏi: «đặt hai ảnh này lên cùng một nền, mắt có thấy khác không».
 * Ngưỡng 3/255 bỏ sàn làm tròn ±1 của hai đường canvas khác nhau; đối chứng dương ở mỗi phép là
 * chỗ chứng minh ngưỡng ấy KHÔNG nuốt tín hiệu thật.
 */
function soAnh(a: Anh, b: Anh, nguong = 3): Lech {
  if (a.w !== b.w || a.h !== b.h) throw new Error(`Hai ảnh khác khổ: ${a.w}×${a.h} vs ${b.w}×${b.h}`);
  let soPx = 0;
  let maxDelta = 0;
  let hangDinhNhat = -1;
  let dinhNhat = 0;
  let yDau = -1;
  let yCuoi = -1;
  for (let y = 0; y < a.h; y += 1) {
    let hang = 0;
    for (let x = 0; x < a.w; x += 1) {
      const i = (y * a.w + x) * 4;
      const aa = a.d[i + 3];
      const ab = b.d[i + 3];
      const d = Math.max(
        Math.abs((a.d[i] * aa) / 255 - (b.d[i] * ab) / 255),
        Math.abs((a.d[i + 1] * aa) / 255 - (b.d[i + 1] * ab) / 255),
        Math.abs((a.d[i + 2] * aa) / 255 - (b.d[i + 2] * ab) / 255),
        Math.abs(aa - ab),
      );
      if (d > maxDelta) maxDelta = d;
      if (d > nguong) hang += 1;
    }
    if (hang > 0) {
      soPx += hang;
      if (yDau < 0) yDau = y;
      yCuoi = y;
      if (hang > dinhNhat) {
        dinhNhat = hang;
        hangDinhNhat = y;
      }
    }
  }
  return { soPx, maxDelta: Math.round(maxDelta), hangDinhNhat, yDau, yCuoi };
}

/** Alpha TRUNG BÌNH từng hàng trong khoảng y — «quầng còn hay mất» đọc thẳng ra số, không đoán. */
function hoSoAlpha(a: Anh, y0: number, y1: number): string {
  const ra: string[] = [];
  for (let y = y0; y <= y1 && y < a.h; y += 1) {
    let s = 0;
    for (let x = 0; x < a.w; x += 1) s += a.d[(y * a.w + x) * 4 + 3];
    ra.push(String(Math.round(s / a.w)));
  }
  return ra.join(',');
}

/* ================================================================================================
 * TÀI LIỆU MẪU — hình thuần, không nguồn ảnh ngoài (một 404 ở đây là một lượt đo mất)
 * ============================================================================================== */

function hinh(o: {
  size: number;
  dy: number;
  fill?: string;
  opacity?: number;
  quang?: { blur: number };
  bong?: { blur: number; dy: number };
  bongNuoc?: { gap: number; opacity: number };
  net?: number;
  vien?: number;
}): ShapeLayer {
  const l = makeShape('rectangle');
  l.size = o.size;
  l.anchor = 'tc';
  l.dx = 0;
  l.dy = o.dy;
  l.fill = o.fill ?? '#ff5a1f';
  l.opacity = o.opacity ?? 1;
  if (o.net) {
    l.strokeW = o.net;
    l.strokeColor = '#0033ff';
  }
  if (o.quang) l.fx.glow = { on: true, color: '#00ff88', blur: o.quang.blur, opacity: 1 };
  if (o.bong) l.fx.shadow = { on: true, color: '#000000', dx: 0, dy: o.bong.dy, blur: o.bong.blur, opacity: 0.9 };
  if (o.bongNuoc) l.fx.reflection = { on: true, size: 0.6, gap: o.bongNuoc.gap, opacity: o.bongNuoc.opacity };
  if (o.vien) l.fx.border = { on: true, color: '#ffee00', width: o.vien, pos: 'center' };
  return l;
}

function doc(layers: DesignLayer[]): DesignDoc {
  return { layers };
}

/* ================================================================================================
 * D1 · DẢI — bóng/quầng có bị cắt ở đường ghép không
 * ============================================================================================== */

const W1 = 600;
const H1 = 1200;
/** Trần ép xuống để `xuat.ts` phải chia ĐÔI (mỗi dải 600 px) — đường ghép nằm đúng y = 600. */
const TRAN_CHIA = 700;
const TRAN_LIEN = 4096;

async function xuatRa(F: FabricMod, d: DesignDoc, tran: number, w = W1, h = H1): Promise<Anh> {
  const kq = await xuatLopDesign(F, d, w, h, tran);
  return anhCuaBlob(kq.blob, w, h);
}

/**
 * BẢN SAO VÒNG LẶP DẢI CỦA `xuat.ts`, có thêm CÔNG TẮC `cull` — chỉ để chạy ĐỐI CHỨNG ĐỎ.
 *
 * Đường xuất thật đã chốt `skipOffscreen = false` (bản sửa 08/09), nên từ ngoài không còn cách
 * nào hỏi «bỏ bản sửa thì sao». Bản sao này là chỗ hỏi câu đó. Nó được canh bằng hàng D1.2c:
 * chạy bản sao với `cull = false` phải cho ĐÚNG ảnh của đường xuất thật, 0 px lệch — sai một
 * pixel là bản sao đã trôi khỏi mã sản phẩm và mọi số của nó vô giá trị.
 */
async function xuatSao(F: FabricMod, d: DesignDoc, bands: number, cull: boolean): Promise<Anh> {
  const cfg = { perf: F.config.perfLimitSizeTotal, max: F.config.maxCacheSideLimit };
  F.config.perfLimitSizeTotal = Math.max(cfg.perf, W1 * H1 + 4096);
  F.config.maxCacheSideLimit = Math.max(cfg.max, Math.max(W1, H1) + 64);
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W1, height: Math.ceil(H1 / bands) });
  sc.skipOffscreen = cull;
  const tt = taoTrangThai();
  const dich = document.createElement('canvas');
  dich.width = W1;
  dich.height = H1;
  const dc = dich.getContext('2d', { willReadFrequently: true });
  if (!dc) throw new Error('Không mở được canvas ghép dải.');
  try {
    dongBoDoc(taoHoLop(F), sc, d, { w: W1, h: H1 }, 1, tt, { editable: false });
    for (const o of tt.ho.values()) o.set({ objectCaching: false });
    await document.fonts.ready;
    await chuanBiTatCa(tt, 1, TRAN_LIEN, true);
    for (let b = 0; b < bands; b += 1) {
      const top = Math.floor((b * H1) / bands);
      const bottom = Math.floor(((b + 1) * H1) / bands);
      sc.setDimensions({ width: W1, height: bottom - top });
      sc.setViewportTransform([1, 0, 0, 1, 0, -top]);
      sc.renderAll();
      dc.drawImage(sc.lowerCanvasEl, 0, top);
    }
    return anhCuaCanvas(dich);
  } finally {
    F.config.perfLimitSizeTotal = cfg.perf;
    F.config.maxCacheSideLimit = cfg.max;
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
    dich.width = 1;
    dich.height = 1;
  }
}

async function d1Dai(F: FabricMod): Promise<Hang[]> {
  /* Khung sửa = đúng khổ file ⇒ k = 1, không có phép nhân nào chen vào giữa hai lượt so. */
  useDesignStore.getState().setFrame(W1, H1);

  /* Hộp 120×120 (size 0,2 × cạnh ngắn 600), neo trên-giữa, tâm y = 500 ⇒ đáy hộp y = 560.
     Quầng blur 40 ⇒ lề `leBongQuang` = 40×1,5 + 2 = 62 px ⇒ quầng chạm tới y = 622, tức THÒ
     QUA đường ghép y = 600 đúng 22 px. Hộp bao thì dừng ở 560 — Fabric cull theo hộp bao. */
  const cy = 500;
  const dy = cy / H1;
  const dQuang = doc([hinh({ size: 0.2, dy, quang: { blur: 40 } })]);
  const dTron = doc([hinh({ size: 0.2, dy })]);
  const dDoiChung = doc([hinh({ size: 0.2, dy: (cy + 30) / H1, quang: { blur: 40 } })]);

  const bang: Hang[] = [];

  // ── Đối chứng dương: cùng máy đo, một tác động hệ CHẮC CHẮN phản ứng (dời hình 30 px).
  const aQuangLien = await xuatRa(F, dQuang, TRAN_LIEN);
  const aDoiChung = await xuatRa(F, dDoiChung, TRAN_LIEN);
  const dc = soAnh(aQuangLien, aDoiChung);
  bang.push({
    phep: 'D1.0 đối chứng dương · dời hình 30 px, cùng máy đo',
    soPxLech: dc.soPx,
    maxDelta: dc.maxDelta,
    ...(dc.soPx === 0 ? { loi: 'ĐỐI CHỨNG DƯƠNG RA 0 — máy đo hỏng, vứt cả lượt D1' } : {}),
  });

  // ── Đối chứng âm: không hiệu ứng thì chia dải phải khít tuyệt đối.
  const aTronChia = await xuatRa(F, dTron, TRAN_CHIA);
  const t = soAnh(await xuatRa(F, dTron, TRAN_LIEN), aTronChia);
  bang.push({
    phep: 'D1.1 đối chứng âm · không hiệu ứng · 1 dải vs 2 dải',
    soPxLech: t.soPx,
    maxDelta: t.maxDelta,
    ...(t.soPx > 0 ? { loi: `chia dải KHÔNG khít ngay cả khi không hiệu ứng (${t.soPx} px) — máy đo/đường dải sai` } : {}),
  });

  // ── ĐỐI CHỨNG ĐỎ: bản sao vòng lặp dải, CULL BẬT = đúng mã trước bản sửa 08/09.
  const saoCull = await xuatSao(F, dQuang, 2, true);
  const saoKhong = await xuatSao(F, dQuang, 2, false);
  const do1 = soAnh(aQuangLien, saoCull);
  bang.push({
    phep: 'D1.2đ ĐỐI CHỨNG ĐỎ · bỏ bản sửa (skipOffscreen = true) · 1 dải vs 2 dải',
    soPxLech: do1.soPx,
    maxDelta: do1.maxDelta,
    yDau: do1.yDau,
    yCuoi: do1.yCuoi,
    profLien: hoSoAlpha(aQuangLien, 598, 616),
    profCull: hoSoAlpha(saoCull, 598, 616),
    ...(do1.soPx === 0 ? { loi: 'ĐỐI CHỨNG ĐỎ KHÔNG ĐỎ — bản sửa D1 không chặn được gì, xem lại' } : {}),
  });

  // ── Bản sao có khớp đường xuất thật không (canh cho hàng trên có giá trị).
  const aQuangChia = await xuatRa(F, dQuang, TRAN_CHIA);
  const c = soAnh(aQuangChia, saoKhong);
  bang.push({
    phep: 'D1.2c canh bản sao · bản sao (cull tắt) vs đường xuất THẬT, cùng 2 dải',
    soPxLech: c.soPx,
    maxDelta: c.maxDelta,
    ...(c.soPx > 0 ? { loi: `bản sao ĐÃ TRÔI khỏi xuat.ts (${c.soPx} px) — mọi số D1.2đ vô giá trị` } : {}),
  });

  // ── Phép chính, trên ĐƯỜNG XUẤT THẬT sau bản sửa.
  const q = soAnh(aQuangLien, aQuangChia);
  bang.push({
    phep: 'D1.2 ĐO · đường xuất THẬT sau bản sửa · 1 dải vs 2 dải',
    soPxLech: q.soPx,
    maxDelta: q.maxDelta,
    yDau: q.yDau,
    yCuoi: q.yCuoi,
    hangDinhNhat: q.hangDinhNhat,
    ...(q.soPx > 0 ? { loi: `vẫn còn ${q.soPx} px lệch ở đường ghép sau bản sửa` } : {}),
  });

  /* ── CA NẶNG: bóng ĐẶC nằm TRỌN dưới đường ghép ──────────────────────────────────────────
     Hàng D1.2đ ở trên đo cái ĐUÔI quầng nên biên độ nhỏ. Biên độ thật tỉ lệ với thứ thò qua
     mép: hộp đáy y = 598 + bóng `dy` 45 px, blur 25, đục 0,9 ⇒ nguyên cái bóng nằm ở y ≈ 606…
     680, tức TRỌN VẸN bên dưới đường ghép mà hộp bao thì dừng ở 598. Cull = mất cả cái bóng. */
  const dNang = doc([hinh({ size: 0.2, dy: 538 / H1, bong: { blur: 25, dy: 45 } })]);
  const nangLien = await xuatRa(F, dNang, TRAN_LIEN);
  const nangDo = soAnh(nangLien, await xuatSao(F, dNang, 2, true));
  const nangSau = soAnh(nangLien, await xuatRa(F, dNang, TRAN_CHIA));
  bang.push({
    phep: 'D1.2n ca nặng · bóng đặc dy 45 nằm trọn dưới đường ghép',
    do_soPx: nangDo.soPx,
    do_maxDelta: nangDo.maxDelta,
    do_yDau: nangDo.yDau,
    do_yCuoi: nangDo.yCuoi,
    sau_soPx: nangSau.soPx,
    sau_maxDelta: nangSau.maxDelta,
    ...(nangDo.soPx === 0 ? { loi: 'ĐỐI CHỨNG ĐỎ ca nặng KHÔNG ĐỎ — xem lại cách dựng ca' } : {}),
    ...(nangSau.soPx > 0 ? { loi: `ca nặng vẫn lệch ${nangSau.soPx} px sau bản sửa` } : {}),
  });

  /* ── GIÁ CỦA BẢN SỬA ─────────────────────────────────────────────────────────────────────
     Tắt cull nghĩa là mỗi dải dựng lại MỌI đối tượng. Đo thẳng cái giá ấy: cùng tài liệu 7
     lớp, xuất 1 dải vs 8 dải, đọc `encodeMs` (đồng hồ này bao trọn vòng lặp dải + toBlob). */
  const W3 = 400;
  const H3 = 3200;
  useDesignStore.getState().setFrame(W3, H3);
  const bay = doc(
    Array.from({ length: 7 }, (_, i) =>
      hinh({ size: 0.3, dy: (200 + i * 420) / H3, fill: ['#ff5a1f', '#1a9dff', '#22c55e'][i % 3], quang: { blur: 30 }, bong: { blur: 18, dy: 8 } }),
    ),
  );
  const mot = await xuatLopDesign(F, bay, W3, H3, 4096);
  const tam = await xuatLopDesign(F, bay, W3, H3, 420);
  bang.push({
    phep: 'D1.3 giá · 7 lớp có bóng+quầng · 400×3200',
    daiMot_bands: mot.bands,
    daiMot_encodeMs: lam2(mot.encodeMs),
    daiTam_bands: tam.bands,
    daiTam_encodeMs: lam2(tam.encodeMs),
    ...(tam.bands !== 8 ? { loi: `phép giá không chia đủ 8 dải (bands=${tam.bands})` } : {}),
  });

  return bang;
}

/* ================================================================================================
 * D2 · OPACITY < 1 + SƠN CHỒNG — có cache vs không cache
 * ============================================================================================== */

const W2 = 520;
const H2 = 520;

/**
 * Dựng CẢNH một dải theo ĐÚNG MỘT TRONG HAI ĐƯỜNG SẢN PHẨM — đó là chỗ dễ đo sai nhất.
 *
 *   · `duong = 'manHinh'` — KHÔNG đụng `objectCaching`, để nguyên giá trị constructor của lớp,
 *     y như `CanvasSky`/`dongBoDoc` (cả hai không hề đặt cờ này). Nên `SkyChu`/`SkyHinh`/
 *     `SkyAnh`/`SkyLogo` cache, còn `SkyChuCong`/`SkyVe`/`SkyWatermark`/mặt nạ thì KHÔNG.
 *   · `duong = 'file'` — `objectCaching: false` cho mọi lớp, y như `xuat.ts`.
 *
 * BÀI HỌC 08/09, ghi lại để không ai đo lại kiểu cũ: bản đầu của hàm này ÉP `objectCaching = true`
 * cho mọi đối tượng ở nhánh «màn hình». Với chữ cong nó dựng ra một đường thứ ba KHÔNG TỒN TẠI
 * trong app (khung xem không bao giờ cache chữ cong) và báo 9 239 px «màn hình ≠ file» — một cú
 * đỏ về một thứ người dùng không thể gặp. Máy đo phải đo hai đường THẬT, không đo hai cấu hình
 * tiện tay.
 *
 * `boVa = true` trả `needsItsOwnCache()` về `false` trên từng đối tượng = ĐÚNG hành vi trước bản
 * sửa 08/09 **cho những ca đo ở đây**: không ca nào bật bóng/quầng (vế `coBongQuang` của bản cũ)
 * và không ca nào có `clipPath` (vế của Fabric), nên bản cũ cũng trả `false`. Đó là đối chứng đỏ.
 */
async function dungCanh(F: FabricMod, d: DesignDoc, duong: 'manHinh' | 'file', boVa = false): Promise<Anh> {
  const cfg = { perf: F.config.perfLimitSizeTotal, max: F.config.maxCacheSideLimit };
  F.config.perfLimitSizeTotal = Math.max(cfg.perf, W2 * H2 + 4096);
  F.config.maxCacheSideLimit = Math.max(cfg.max, Math.max(W2, H2) + 64);
  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: W2, height: H2 });
  const tt = taoTrangThai();
  try {
    dongBoDoc(taoHoLop(F), sc, d, { w: W2, h: H2 }, 1, tt, { editable: false });
    for (const o of tt.ho.values()) {
      if (duong === 'file') o.set({ objectCaching: false });
      if (boVa) (o as unknown as { needsItsOwnCache: () => boolean }).needsItsOwnCache = () => false;
    }
    await document.fonts.ready;
    await chuanBiTatCa(tt, 1, TRAN_LIEN, true);
    sc.setViewportTransform([1, 0, 0, 1, 0, 0]);
    sc.renderAll();
    return anhCuaCanvas(sc.lowerCanvasEl);
  } finally {
    F.config.perfLimitSizeTotal = cfg.perf;
    F.config.maxCacheSideLimit = cfg.max;
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
}

/** Một ca: màn hình (cache) vs file (không cache), đo CẢ HAI phía — có bản sửa và bỏ bản sửa. */
async function motCap(F: FabricMod, ten: string, d: DesignDoc, doiChungDo = true): Promise<Hang> {
  const manHinh = await dungCanh(F, d, 'manHinh');
  const file = await dungCanh(F, d, 'file');
  const sau = soAnh(manHinh, file);
  const hang: Hang = {
    phep: ten,
    sau_soPx: sau.soPx,
    sau_maxDelta: sau.maxDelta,
  };
  if (doiChungDo) {
    const cu = soAnh(manHinh, await dungCanh(F, d, 'file', true));
    hang.do_soPx = cu.soPx;
    hang.do_maxDelta = cu.maxDelta;
    hang.do_tiLe = lam2((100 * cu.soPx) / (W2 * H2));
    if (cu.soPx === 0) hang.loi = 'ĐỐI CHỨNG ĐỎ KHÔNG ĐỎ — ca này bản sửa không chặn gì, xem lại';
  }
  if (sau.soPx > 0) hang.loi = `${hang.loi ? hang.loi + ' · ' : ''}màn hình ≠ file sau bản sửa: ${sau.soPx} px`;
  return hang;
}

async function d2Cache(F: FabricMod): Promise<Hang[]> {
  useDesignStore.getState().setFrame(W2, H2);
  const nen = (o: Parameters<typeof hinh>[0]): DesignDoc =>
    doc([hinh({ size: 0.8, dy: 0.3, fill: '#1a1aff', opacity: 1 }), hinh(o)]);

  const bang: Hang[] = [];

  /* Đối chứng dương: đổi màu hình trên — cùng máy đo, cùng hàm dựng, hệ chắc chắn phản ứng. */
  const a = await dungCanh(F, nen({ size: 0.4, dy: 0.4, fill: '#ff0000' }), 'file');
  const b = await dungCanh(F, nen({ size: 0.4, dy: 0.4, fill: '#00ff00' }), 'file');
  const dc = soAnh(a, b);
  bang.push({
    phep: 'D2.0 đối chứng dương · đổi màu hình, cùng máy đo',
    sau_soPx: dc.soPx,
    sau_maxDelta: dc.maxDelta,
    ...(dc.soPx === 0 ? { loi: 'ĐỐI CHỨNG DƯƠNG RA 0 — máy đo hỏng, vứt cả lượt D2' } : {}),
  });

  // Hai đối chứng âm: không có gì để chồng, hoặc mờ = 1 ⇒ hai đường phải trùng ở CẢ hai phía.
  bang.push(await motCap(F, 'D2.1 đối chứng âm · opacity 0,5 · không sơn chồng', nen({ size: 0.4, dy: 0.4, opacity: 0.5 }), false));
  bang.push(
    await motCap(F, 'D2.2 đối chứng âm · opacity 1,0 · nét + viền + bóng nước', nen({ size: 0.4, dy: 0.4, opacity: 1, net: 14, vien: 10, bongNuoc: { gap: -60, opacity: 0.9 } }), false),
  );

  // Bốn ca thật — mỗi ca có đối chứng đỏ chạy thật ngay cạnh.
  bang.push(await motCap(F, 'D2.3 ĐO · opacity 0,5 + nét 14 px', nen({ size: 0.4, dy: 0.4, opacity: 0.5, net: 14 })));
  bang.push(await motCap(F, 'D2.4 ĐO · opacity 0,5 + viền 10 px', nen({ size: 0.4, dy: 0.4, opacity: 0.5, vien: 10 })));
  bang.push(
    await motCap(F, 'D2.5 ĐO · opacity 0,5 + bóng nước gap −60 (chồng lên hình)', nen({ size: 0.4, dy: 0.4, opacity: 0.5, bongNuoc: { gap: -60, opacity: 0.9 } })),
  );
  const chu = makeText('SKY');
  chu.anchor = 'cc';
  chu.opacity = 0.5;
  chu.color = '#ffffff';
  chu.bgPill = { on: true, color: '#000000', padX: 24, padY: 12, radius: 12, opacity: 1 };
  bang.push(await motCap(F, 'D2.6 ĐO · chữ opacity 0,5 + nền viên nhộng', doc([hinh({ size: 0.8, dy: 0.1, fill: '#1a1aff' }), chu])));

  // Ca đã được vá từ trước (bóng/quầng): `boVa` KHÔNG dựng lại được bản cũ nên bỏ đối chứng đỏ.
  bang.push(await motCap(F, 'D2.7 chứng · opacity 0,5 + bóng (vá cũ, có từ trước)', nen({ size: 0.4, dy: 0.4, opacity: 0.5, bong: { blur: 20, dy: 14 } }), false));

  /* CHỮ CONG cố ý đứng ngoài phép vá (xem `needsItsOwnCache` của `SkyChuCong`): nó không cache
     ở CẢ hai bên nên không có khe nào. Hàng này là chỗ CHỨNG MINH câu ấy chứ không tin lời. */
  const cong = makeText('SKY ENGINE');
  cong.anchor = 'cc';
  cong.opacity = 0.5;
  cong.curve = 60;
  cong.strokeW = 8;
  cong.strokeColor = '#0033ff';
  cong.color = '#ffffff';
  bang.push(await motCap(F, 'D2.9 chứng · chữ CONG opacity 0,5 + nét 8 px (không vá, cố ý)', doc([hinh({ size: 0.8, dy: 0.1, fill: '#1a1aff' }), cong]), false));

  /* ══ RỦI RO CỦA CHÍNH BẢN SỬA: ÉP CACHE CÓ LÀM MỜ ẢNH KHỔ LỚN KHÔNG ═══════════════════════
     Ép cache = cấp một tấm canvas bằng cả đối tượng Ở KHỔ FILE. Vượt `perfLimitSizeTotal` thì
     Fabric KHÔNG ném — nó lặng lẽ CO tấm cache lại rồi phóng lên, tức ĐỔI một lỗi hợp thành
     tinh vi lấy một vết MỜ nhìn thấy được. Ca xấu nhất: layer phủ trọn khung, có viền (nên
     `sonChong` bật), mờ 0,5, xuất khổ lớn.
     Đối chứng: cùng tài liệu, cùng đường xuất, chỉ nới trần cache lên vô hạn. */
  const KW = 5000;
  const KH = 5000;
  useDesignStore.getState().setFrame(1000, 1000);
  const dKho = doc([hinh({ size: 1, dy: 0.5, fill: '#1a9dff', opacity: 0.5, vien: 10 })]);
  const goc = { perf: F.config.perfLimitSizeTotal, max: F.config.maxCacheSideLimit };
  let anhThat: Anh;
  let anhVoHan: Anh;
  try {
    anhThat = await xuatRa(F, dKho, TRAN_LIEN * 4, KW, KH);
    F.config.perfLimitSizeTotal = 1e12;
    F.config.maxCacheSideLimit = 1e6;
    anhVoHan = await xuatRa(F, dKho, TRAN_LIEN * 4, KW, KH);
  } finally {
    F.config.perfLimitSizeTotal = goc.perf;
    F.config.maxCacheSideLimit = goc.max;
  }
  const mo = soAnh(anhThat, anhVoHan);
  bang.push({
    phep: 'D2.8 rủi ro · xuất 5000×5000 (k=5) · trần cache thật vs vô hạn',
    sau_soPx: mo.soPx,
    sau_maxDelta: mo.maxDelta,
    ketLuan: mo.soPx === 0 ? 'trần thật KHÔNG co cache — không mua vết mờ nào' : 'trần thật ĐANG co cache ⇒ mờ',
  });

  return bang;
}

/* ================================================================================================
 * D3 · BASELINE — Fabric (_fontSizeMult 1,13) vs line-box CSS
 * ============================================================================================== */

const KHUNG3 = 800;

/** Baseline THẬT của từng dòng Fabric: bắt `fillText` trên chính ctx đang vẽ. */
function baselineFabric(F: FabricMod, layer: TextLayer): { b: number[]; cao: number } {
  const cv = document.createElement('canvas');
  cv.width = KHUNG3;
  cv.height = KHUNG3;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('Không mở được canvas đo baseline.');
  const obj = taoHoLop(F).tao(layer, { w: KHUNG3, h: KHUNG3 }, 1, false);
  obj.set({ objectCaching: false });
  const ys = new Set<number>();
  const goc = ctx.fillText.bind(ctx);
  (ctx as CanvasRenderingContext2D).fillText = (t: string, x: number, y: number, mw?: number): void => {
    const m = ctx.getTransform();
    // Không xoay/nghiêng trong phép này ⇒ y tuyệt đối = f + d·y.
    ys.add(Math.round((m.f + m.d * y) * 1000) / 1000);
    if (mw === undefined) goc(t, x, y);
    else goc(t, x, y, mw);
  };
  try {
    obj.render(ctx);
  } finally {
    (ctx as CanvasRenderingContext2D).fillText = goc;
  }
  const cao = (obj as unknown as { height: number }).height;
  obj.dispose();
  cv.width = 1;
  cv.height = 1;
  // Tâm layer nằm ở KHUNG3/2 (neo cc, dx=dy=0) ⇒ quy về hệ CỤC BỘ gốc-tâm.
  return { b: [...ys].sort((p, q) => p - q).map((y) => y - KHUNG3 / 2), cao };
}

/** Baseline THẬT của hộp DOM cùng bộ CSS — mốc là `<span>` inline-block rỗng: đáy nó = baseline. */
function baselineCss(layer: TextLayer, fs: number): { b: number[]; cao: number } {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-20000px;top:0;visibility:hidden';
  const box = document.createElement('div');
  Object.assign(box.style, textCommonCss(layer) as unknown as Record<string, string>);
  box.style.fontSize = `${fs}px`;
  box.style.display = 'inline-block';
  const moc: HTMLElement[] = [];
  layer.content.split('\n').forEach((dong, i) => {
    if (i > 0) box.appendChild(document.createElement('br'));
    const m = document.createElement('span');
    m.style.cssText = 'display:inline-block;width:0;height:0;overflow:hidden';
    box.appendChild(m);
    moc.push(m);
    box.appendChild(document.createTextNode(dong));
  });
  host.appendChild(box);
  document.body.appendChild(host);
  const hb = box.getBoundingClientRect();
  const b = moc.map((m) => m.getBoundingClientRect().bottom - hb.top);
  const cao = hb.height;
  host.remove();
  // Hộp CSS cũng đặt tâm ở tâm layer (bản 2.3 canh giữa theo cùng `layerCenter`).
  return { b: b.map((y) => y - cao / 2), cao };
}

function chuMau(lineHeight: number, font = 'system-ui'): TextLayer {
  const l = makeText('Ág\nÁg\nÁg');
  l.anchor = 'cc';
  l.dx = 0;
  l.dy = 0;
  l.size = 0.5;
  l.font = font;
  l.lineHeight = lineHeight;
  l.letterSpacing = 0;
  l.align = 'left';
  return l;
}

async function d3Baseline(F: FabricMod): Promise<Hang[]> {
  await document.fonts.ready;
  const bang: Hang[] = [];

  const doMot = (lineHeight: number, font = 'system-ui'): { fab: number[]; css: number[]; caoFab: number; caoCss: number; fs: number } => {
    const l = chuMau(lineHeight, font);
    const fs = textFontSize(l, KHUNG3);
    const f = baselineFabric(F, l);
    const c = baselineCss(l, fs);
    return { fab: f.b, css: c.b, caoFab: f.cao, caoCss: c.cao, fs };
  };

  const a = doMot(1.15);
  const b = doMot(2);

  /* Đối chứng dương: nới `lineHeight` 1,15 → 2,00 thì CẢ HAI máy đo phải nhúc nhích. Máy nào
     đứng yên là máy ấy chết, và mọi con số của nó ở dưới là số về cái xác. */
  const nhucFab = Math.abs((b.fab.at(-1) ?? 0) - (a.fab.at(-1) ?? 0));
  const nhucCss = Math.abs((b.css.at(-1) ?? 0) - (a.css.at(-1) ?? 0));
  bang.push({
    phep: 'D3.0 đối chứng dương · lineHeight 1,15 → 2,00',
    dichFabricPx: lam2(nhucFab),
    dichCssPx: lam2(nhucCss),
    ...(nhucFab < 1 || nhucCss < 1 ? { loi: 'một trong hai máy đo baseline ĐỨNG YÊN — vứt cả lượt D3' } : {}),
  });

  /* BA PHÔNG, không một: độ lệch này đi từ chỗ Fabric đặt baseline TRONG line-box, mà chỗ ấy
     phụ thuộc ascent/descent của phông. Một con số đo trên một phông là một giai thoại. */
  const g = doMot(1.15, 'Georgia');
  const m0 = doMot(1.15, 'Courier New');

  for (const [ten, m] of [
    ['D3.1 ĐO · lineHeight 1,15 · system-ui (mặc định makeText)', a],
    ['D3.2 ĐO · lineHeight 2,00 · system-ui', b],
    ['D3.3 ĐO · lineHeight 1,15 · Georgia', g],
    ['D3.4 ĐO · lineHeight 1,15 · Courier New', m0],
  ] as const) {
    const delta = m.fab.map((y, i) => y - (m.css[i] ?? NaN));
    const lonNhat = Math.max(...delta.map((v) => Math.abs(v)));
    bang.push({
      phep: ten,
      fontSizePx: lam2(m.fs),
      caoHopFabric: lam2(m.caoFab),
      caoHopCss: lam2(m.caoCss),
      lechCaoHop: lam2(m.caoFab - m.caoCss),
      buocDongFabric: lam2((m.fab[1] ?? 0) - (m.fab[0] ?? 0)),
      buocDongCss: lam2((m.css[1] ?? 0) - (m.css[0] ?? 0)),
      lechTungDong: delta.map(lam2).join(' / '),
      lechLonNhatPx: lam2(lonNhat),
      lechPhanTramFs: lam2((100 * lonNhat) / m.fs),
    });
  }
  return bang;
}

/* ================================================================================================
 * CỬA VÀO
 * ============================================================================================== */

export async function chay(): Promise<Hang[]> {
  const F = await napFabric();
  if (!F) return [{ phep: 'nạp fabric', loi: 'napFabric() trả null — không có canvas 2D thật' }];
  const bang: Hang[] = [];
  for (const [ten, fn] of [
    ['D1', d1Dai],
    ['D2', d2Cache],
    ['D3', d3Baseline],
  ] as const) {
    try {
      bang.push(...(await fn(F)));
    } catch (e) {
      bang.push({ phep: `${ten} ném`, loi: String((e as Error)?.stack ?? e).slice(0, 500) });
    }
  }
  return bang;
}
