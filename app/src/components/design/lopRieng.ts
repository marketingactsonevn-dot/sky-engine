/**
 * MỘT LAYER (hay một thư mục) RA ẢNH — hai việc của bảng Layer cần pixel: «Xuất PNG» và «Gộp xuống»
 * khi hai layer không gộp vector được. LAYER-PRO.
 *
 * KHÔNG CÓ BỘ VẼ THỨ HAI. Cả hai đi đúng `xuatLopDesign` — đường xuất file của tab (MỘT `_render` của
 * Fabric cho màn hình và file). Doc đưa vào chỉ là một doc NHỎ HƠN: đúng layer/cụm cần dựng, cờ
 * nhóm gỡ ra (đã chọn đúng thứ cần vẽ rồi, mắt thư mục không còn gì để quyết). Tức «PNG của một
 * layer» là từng pixel của layer ấy trong file xuất, không phải một bản dựng lại gần giống.
 *
 * KHỔ: khung sửa đang mở (`useDesignStore.frame`) nhân lên khổ file thật (`guessFrame` +
 * `layerSizeFor` — cùng phép đoán hộp Xuất dùng). Rồi CẮT SÁT vùng có alpha: PNG một logo không
 * được mang theo 90 % khung trong suốt.
 *
 * GỘP RASTER — ảnh gộp đi qua `/import` (`assetLibrary.giuAnhSinh`, R03 24/09) TRƯỚC khi doc đổi: tự-lưu
 * phiên ghi được đường dẫn của nó, mở lại app vẫn còn. Engine không nhận ⇒ không gộp, doc + lịch sử nguyên.
 * Trần cạnh dài 4096 cho bản gộp: đủ nét cho khổ xuất thường, và không để một cú gộp giữ 268 MB RGBA
 * trong RAM ở ảnh 45 MP.
 */
import { giuAnhSinh } from '../../lib/assetLibrary';
import { makeImage, placeAt, type DesignDoc, type DesignLayer, type ImageLayer } from '../../lib/design';
import { gopVeVector, lopDuoi, lyDoKhongGop } from '../../lib/designCay';
import { guessFrame, layerSizeFor, probeCanvasCeiling } from '../../lib/designRender';
import { getLang, translate } from '../../lib/i18n';
import { chotNgay } from '../../store/designGhiLichSu';
import { useDesignStore } from '../../store/useDesignStore';
import { napFabric } from './napFabric';
import { xuatLopDesign } from './xuat';

/** Trần cạnh dài của một bản gộp raster — xem đầu file. */
const TRAN_GOP = 4096;

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — bảng Layer đưa thẳng `message` vào toast. Khoá tiếng Anh, bản VI
 *  ở `i18n.retouch.ts` (khối LAYER-PRO); tên `tr` để `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

interface HopAlpha {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** PNG → canvas cắt sát vùng alpha > 0. Rỗng hoàn toàn ⇒ null. */
async function catSat(blob: Blob): Promise<{ cv: HTMLCanvasElement; hop: HopAlpha } | null> {
  const bm = await createImageBitmap(blob);
  const W = bm.width;
  const H = bm.height;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error(tr('Could not open a 2D canvas to trim the layer.'));
  c.drawImage(bm, 0, 0);
  bm.close();
  const d = c.getImageData(0, 0, W, H).data;
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < H; y += 1) {
    const hang = y * W * 4;
    for (let x = 0; x < W; x += 1) {
      if (d[hang + x * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  if (x1 < 0) {
    cv.width = 1;
    cv.height = 1;
    return null;
  }
  const hop = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  const ra = document.createElement('canvas');
  ra.width = hop.w;
  ra.height = hop.h;
  ra.getContext('2d')?.drawImage(cv, hop.x, hop.y, hop.w, hop.h, 0, 0, hop.w, hop.h);
  cv.width = 1;
  cv.height = 1;
  return { cv: ra, hop };
}

function thanhPng(cv: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error(tr('PNG encoding failed.')))), 'image/png'),
  );
}

/** Khổ file đích cho ảnh đang mở; `tran` = trần cạnh dài (null = đúng khổ file thật). */
function khoDich(photoId: string, tran: number | null): { w: number; h: number } {
  const frame = guessFrame(photoId);
  const khung = useDesignStore.getState().frame;
  const aspect = frame?.aspect ?? (khung && khung.h > 0 ? khung.w / khung.h : 1);
  const full = frame?.fullLongEdge ?? 2560;
  const dai = Math.min(full, tran ?? full, probeCanvasCeiling());
  return layerSizeFor({ aspect, fullLongEdge: dai, exact: frame?.exact ?? false }, dai);
}

/** Gỡ cờ cây: đã chọn đúng thứ cần vẽ, nhóm/khoá không còn gì để quyết trong doc nhỏ. */
function thaCay(l: DesignLayer): DesignLayer {
  return { ...l, groupId: null };
}

/** Tên file an toàn cho mọi hệ — giữ chữ Việt, bỏ ký tự hệ điều hành cấm. */
export function tenFileAnToan(ten: string): string {
  const s = ten.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return s || 'layer';
}

/** Đẩy một blob xuống máy — cùng đường với «Lưu file dự án» (`projectFile.downloadProjectFile`). */
function taiXuong(blob: Blob, ten: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = ten;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * XUẤT PNG — một layer hoặc trọn một thư mục (các layer đang HIỆN trong cây con), ở khổ file thật,
 * cắt sát. Layer bị cắt (clipping) xuất phần CỦA NÓ, không kèm mặt nạ — như «Export As» của Photoshop.
 * Trả tên file đã giao.
 */
export async function xuatPngLop(photoId: string, layers: readonly DesignLayer[], ten: string): Promise<string> {
  const F = await napFabric();
  if (!F) throw new Error(tr('Could not open a 2D canvas for the design layer.'));
  const doc: DesignDoc = {
    layers: layers.map((l) => ({ ...thaCay(l), clipped: layers.length === 1 ? false : l.clipped })),
  };
  const { w, h } = khoDich(photoId, null);
  const png = await xuatLopDesign(F, doc, w, h, probeCanvasCeiling());
  const cat = await catSat(png.blob);
  if (!cat) throw new Error(tr('This layer has no visible pixels — nothing to export.'));
  const blob = await thanhPng(cat.cv);
  cat.cv.width = 1;
  cat.cv.height = 1;
  const file = `${tenFileAnToan(ten)}.png`;
  taiXuong(blob, file);
  return file;
}

/**
 * GỘP RASTER (trên → dưới) thành MỘT layer ảnh đứng đúng chỗ, đúng cỡ — GIỮ NGUYÊN HÌNH ĐANG THẤY (quyết định
 * Boss 24/09, R04). Nung ĐÓNG GÓP THẬT của hai lớp — độ mờ, độ đặc, hiệu ứng, mặt nạ, hoà trộn giữa hai lớp —
 * qua đúng `xuatLopDesign`, MỘT lần; lớp gộp mang độ mờ 1 + hoà trộn Thường (makeImage) nên không có gì bị áp
 * hai lần. Bản cũ nung lớp dưới ở độ mờ 1 rồi CHUYỂN độ mờ/hoà trộn của nó sang lớp gộp (kiểu Merge Down
 * Photoshop) — lớp trên bị mờ theo: đo 24/09, lớp dưới 0,5 ⇒ 9 216 px lõi lệch tới 127/255, lớp dưới 0 ⇒ lớp
 * trên biến mất.
 *
 * Cắt (clipping): lớp trên cắt theo lớp dưới ⇒ nung đúng như đang cắt. Cả hai cùng trong MỘT chuỗi cắt (nền ở
 * dưới cả hai) ⇒ lớp trên thật ra cắt theo NỀN chung, không theo lớp dưới: nung lớp trên KHÔNG cắt, lớp gộp mang
 * cờ cắt của lớp dưới (`thayBangLopGop`) nên tự cắt theo nền ấy. Ca nào không giữ được hình thì
 * `designCay.lyDoKhongGop` đã chặn TRƯỚC khi tới đây.
 *
 * `luu` quyết định `src` của ảnh gộp: mặc định objectURL trần (bàn đo pixel); đường sản phẩm (`gopXuongLop`)
 * đưa `giuAnhSinh` — ghi qua `/import` trước, ném thì không có lớp gộp nào ra đời.
 */
export async function gopRaster(
  photoId: string,
  tren: DesignLayer,
  duoi: DesignLayer,
  luu: (blob: Blob, aspect: number) => Promise<string> = async (b) => URL.createObjectURL(b),
): Promise<ImageLayer> {
  const F = await napFabric();
  if (!F) throw new Error(tr('Could not open a 2D canvas for the design layer.'));
  const khung = useDesignStore.getState().frame;
  if (!khung || khung.w <= 0 || khung.h <= 0) throw new Error(tr('No photo frame is open to merge on.'));
  const chuoi = !!duoi.clipped && !!tren.clipped;
  const doc: DesignDoc = {
    layers: [
      { ...thaCay(duoi), clipped: false },
      { ...thaCay(tren), clipped: chuoi ? false : tren.clipped },
    ],
  };
  const { w, h } = khoDich(photoId, TRAN_GOP);
  const png = await xuatLopDesign(F, doc, w, h, probeCanvasCeiling());
  const cat = await catSat(png.blob);
  if (!cat) throw new Error(tr('These two layers have no visible pixels — nothing to merge.'));
  const k = w / khung.w; // px file / px khung
  const cx = (cat.hop.x + cat.hop.w / 2) / k;
  const cy = (cat.hop.y + cat.hop.h / 2) / k;
  const aspect = cat.hop.w / cat.hop.h;
  const lon = Math.max(cat.hop.w, cat.hop.h) / k;
  let src: string;
  try {
    src = await luu(await thanhPng(cat.cv), aspect);
  } finally {
    cat.cv.width = 1;
    cat.cv.height = 1;
  }
  // Độ mờ/độ đặc/hiệu ứng/hoà trộn của cả hai lớp đã NƯỚNG vào pixel ⇒ lớp gộp đục 100 %, Thường, không hiệu ứng.
  return {
    ...makeImage(src, aspect),
    name: duoi.name,
    radius: 0,
    size: lon / Math.min(khung.w, khung.h),
    ...placeAt(cx, cy, khung.w, khung.h),
  };
}

export interface KetQuaGop {
  tren: string;
  duoi: string;
  /** Đi đường nung (lớp gộp là ảnh) — người gọi nói điều đó trên toast. */
  raster: boolean;
  /** Bước hoàn tác vừa chốt (nút «Hoàn tác» trên toast đi đúng ⌘Z) — null khi ảnh không có trong thư viện. */
  buoc: object | null;
}

/**
 * GỘP XUỐNG — MỘT hành động cho nút, menu chuột phải và mọi lời gọi bằng mã. Thứ tự là cả hợp đồng:
 *   1. `lyDoKhongGop` (cùng câu cửa store hỏi) — không giữ được hình ⇒ ném câu lý do, không đụng gì;
 *   2. vector nếu được, không thì nung + GHI qua `/import` (R03) — ném ⇒ doc và lịch sử nguyên;
 *   3. doc đổi trong lúc nung (hai lớp không còn nguyên tham chiếu) ⇒ bỏ bản nung, không gộp;
 *   4. `mergeDown` thay HAI lớp bằng MỘT trong một lượt `set` ⇒ đúng MỘT bước hoàn tác.
 */
export async function gopXuongLop(photoId: string, trenId: string): Promise<KetQuaGop> {
  const doc0 = useDesignStore.getState().docs[photoId];
  const lyDo = doc0 ? lyDoKhongGop(doc0, trenId) : 'There is no layer directly below to merge into.';
  const tren = doc0?.layers.find((l) => l.id === trenId);
  const duoi = doc0 ? lopDuoi(doc0, trenId) : null;
  if (lyDo || !tren || !duoi) throw new Error(tr(lyDo ?? 'There is no layer directly below to merge into.'));
  const vector = gopVeVector(tren, duoi);
  const luu = (b: Blob, aspect: number): Promise<string> =>
    giuAnhSinh(b, 'merge', aspect).catch((e: unknown) => {
      throw new Error(tr('Could not save the merged image, so nothing was merged ({reason}).', { reason: e instanceof Error ? e.message : String(e) }));
    });
  const gop: DesignLayer = vector ?? (await gopRaster(photoId, tren, duoi, luu));
  const doc1 = useDesignStore.getState().docs[photoId];
  const conNguyen = !!doc1 && doc1.layers.includes(tren) && lopDuoi(doc1, trenId) === duoi && lyDoKhongGop(doc1, trenId) === null;
  if (conNguyen) useDesignStore.getState().mergeDown(photoId, tren.id, duoi.id, gop);
  if (!conNguyen || useDesignStore.getState().docs[photoId] === doc1) {
    // Bản nung chưa vào doc/lịch sử nào ⇒ trả byte lại được; file trên đĩa là bản băm nội dung, vô hại.
    if (!vector && gop.kind === 'image') URL.revokeObjectURL(gop.src);
    throw new Error(tr('The layers changed while merging — nothing was merged. Try again.'));
  }
  return { tren: tren.name, duoi: duoi.name, raster: !vector, buoc: chotNgay() };
}
