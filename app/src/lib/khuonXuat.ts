/**
 * KHUÔN XUẤT THEO KÊNH — mục 6 của phiên 2 (hợp đồng dữ liệu 23/08).
 *
 * ============================================================================================
 * VIỆC THẬT CỦA THỢ ẢNH MÀ FILE NÀY CHỮA
 * ============================================================================================
 * Một buổi cưới giao khách hôm nay là NĂM lượt bấm Xuất: web 2048 → đổi khổ → Facebook → đổi
 * khổ + đổi thư mục → Instagram → … Mỗi lượt là một lần engine chạy LẠI toàn bộ pipeline trên
 * ảnh gốc 45 MP (đo: 8–34 s/ảnh). 300 ảnh × 5 kênh theo đường ấy là 1 500 lượt pipeline —
 * 3,3 đến 14 giờ. Cùng bộ ấy chạy MỘT lần rồi ghi năm lần: ~20–35 phút. Con số đó là toàn bộ
 * lý do tồn tại của khái niệm «kênh».
 *
 * ============================================================================================
 * VÌ SAO `watermark` LÀ MỘT `DesignDoc` CHỨ KHÔNG PHẢI MỘT SPEC RIÊNG
 * ============================================================================================
 * `docs/BAY-RETOUCH.md` §C-19 đo hai chuyện trên CÙNG một khối chữ:
 *
 *     đổi BỘ VẼ (DOM/CSS ↔ Canvas2D, cùng khổ)   IoU 0,9492 · mean|Δα| 13,08
 *     đổi KHỔ   (Canvas2D 1600 ↔ 8192)            IoU 0,9864 · mean|Δα|  2,03
 *
 * Tức viết một bộ vẽ watermark thứ hai đắt gấp NĂM lần việc dựng cùng một doc ở khổ khác. Nên
 * kênh mượn nguyên `DesignDoc` của tab Thiết kế: `designRender.renderDesignLayer(doc, w, h)`
 * đã dựng được doc ở BẤT KỲ khổ nào, và layer neo theo tỉ lệ (`ANCHORS` + `dx/dy` phân số) nên
 * CÙNG một doc rơi đúng chỗ ở 2048 lẫn ở 5315.
 *
 * ============================================================================================
 * LƯU Ở LOCALSTORAGE, KHÔNG LƯU VÀO FILE PHIÊN
 * ============================================================================================
 * Cùng lẽ nguyên văn của `lib/exportName.ts`: «khuôn là cấu hình của MÁY và của THÓI QUEN làm
 * việc, không phải thuộc tính của tấm ảnh». Thêm một lẽ nữa của riêng đợt này: khuôn phải sống
 * qua cú «xoá phiên» — người dùng dọn việc dở hôm qua không có nghĩa họ muốn mất luôn bộ kênh
 * giao khách đã dựng cả tháng.
 *
 * Nhỏ đủ để nằm trong trần ~5 MB của WKWebView: watermark chỉ trỏ `path` của asset
 * (`lib/assetLibrary.ts` lưu path chứ không lưu pixel), nên một kho 30 kênh vẫn dưới 30 KB.
 *
 * BỘ DỰNG SẴN KHÔNG BAO GIỜ GHI XUỐNG ĐĨA. Nó sinh từ hằng số trong chính file này, id mang
 * tiền tố `mac-dinh:`. Sửa một bộ dựng sẵn ⇒ NHÂN BẢN ra id mới, bản gốc còn nguyên. Nhờ vậy
 * không bao giờ phải di trú bộ dựng sẵn khi app lên bản mới — và người dùng luôn còn một bộ
 * đúng để quay về.
 */
import type { DesignDoc } from './design';
import type { ExifOut, ExportFormat, JpegChroma, LamNetXuat } from './types';
import { sanitizeFileName } from './exportName';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KIỂU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Cách một kênh ép ảnh vào tỉ lệ khung của mình. */
export type KieuVua = 'cat' | 'vien';

/** Một KÊNH giao hàng: một khổ + một chất lượng + một watermark + một thư mục con. */
export interface Kenh {
  /** `k_<base36 time>_<rand>`; kênh dựng sẵn mang tiền tố `mac-dinh:`. */
  id: string;
  /** «Web 2048», «Facebook», «Instagram 4:5»… */
  ten: string;
  /**
   * Cạnh dài px. `null` = giữ khổ gốc.
   *
   * SAME MEANING and SAME UNIT as the engine's `settings.maxLongEdge` (`_export_long_edge`,
   * pipeline.py): the LONG EDGE, not the width. This trap fired once in measurement: an 8192×5464
   * photo is landscape on disk but carries an EXIF orientation flag, so the engine returns a
   * PORTRAIT 5464×8192.
   */
  canhDai: number | null;
  /**
   * Tỉ lệ khung ép cho kênh (w/h): 0.8 = 4:5, 0.5625 = 9:16, 2/3 = in 30×45. `null` = giữ
   * nguyên tỉ lệ ảnh sau crop.
   *
   * Engine phải công bố cờ `'kenhXuat'` thì trường này mới có tác dụng — engine cũ chỉ THU
   * theo cạnh dài, không CẮT. Hộp thoại Xuất nói thẳng điều đó thay vì im lặng ghi ra một
   * tấm «4:5» đúng cạnh dài mà sai khung.
   */
  tiLe: number | null;
  /** Cắt giữa (bám mặt nếu ảnh có mặt), hay lồng vừa cả khung + viền nền. */
  kieuVua: KieuVua;
  /** Chỉ có nghĩa khi `kieuVua === 'vien'`; `#rrggbb`. */
  mauVien?: string;
  dinhDang: ExportFormat;
  /** 1..100, chỉ có nghĩa với jpg. */
  chatLuong: number;
  /** `null` = engine tự chọn (4:4:4 khi quality ≥ 90). */
  jpegChroma: JpegChroma | null;
  /**
   * MỨC EXIF của kênh (mũi X, 23/08) — xem `ExifOut` ở `lib/types.ts` cho các con số đo được.
   *
   * VÌ SAO LÀ THUỘC TÍNH CỦA KÊNH CHỨ KHÔNG PHẢI CỦA CẢ LÔ: một lô «Giao khách đủ bộ» ghi
   * năm file cho cùng một tấm, và năm file ấy đi năm nơi khác nhau. Bốn file web/social rời
   * khỏi tay studio ⇒ `sach`. File In 30×45 đi thẳng sang lab ⇒ `copy`: thợ in đọc thông số
   * chụp để căn màu, và cắt EXIF của họ là lấy đi một công cụ làm việc để chặn một rò rỉ
   * không tồn tại. Một công tắc chung cho cả lô buộc người dùng chọn sai một trong hai.
   */
  exifOut: ExifOut;
  /**
   * LÀM NÉT ĐẦU RA của kênh (HM-RT-03) — xem `LamNetXuat` ở `lib/types.ts`. Vắng = `'tat'`.
   *
   * Thuộc tính của KÊNH vì cùng lý do `exifOut`: kênh Web 2048 và kênh In 30×45 của cùng một tấm
   * cần hai mức khác nhau. OPTIONAL để kho kênh đã lưu và bộ dựng sẵn không phải khai lại —
   * cả hai ra `'tat'`, tức file trùng bit bản trước (luật Boss: mặc định Tắt).
   */
  lamNetXuat?: LamNetXuat;
  /**
   * Thư mục con dưới `outputDir` của lô: 'Web', 'Facebook', 'In 30x45'. `''` = ghi thẳng gốc.
   * MỘT tầng, đã qua `sanitizeFileName` — không cho `/`, không cho `..`.
   */
  thuMucCon: string;
  /**
   * Watermark/logo của kênh: MỘT `DesignDoc`, không phải một spec thứ hai. Xem đầu file.
   * `null` = kênh sạch.
   */
  watermark: DesignDoc | null;
}

export interface KhuonXuat {
  /** `kx_…`; bộ dựng sẵn mang tiền tố `mac-dinh:`. */
  id: string;
  ten: string;
  /** Thứ tự = thứ tự chạy; tham chiếu `Kenh.id`. */
  kenhIds: string[];
  /** `false` cho bộ dựng sẵn — sửa ⇒ nhân bản. */
  suaDuoc: boolean;
  taoLuc: number;
}

/** Cả kho: kênh và khuôn nằm cạnh nhau vì một kênh dùng chung được cho nhiều khuôn. */
export interface KhoKhuonXuat {
  kenh: Kenh[];
  khuon: KhuonXuat[];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TRẦN — cả ba con số này cũng nằm ở engine, đổi một bên là hai bên lệch
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Trần số kênh trong MỘT khuôn. 8 vì engine kiểm đúng con số này ở `_jobs_post` (khuôn
 * kiểm-SỚM của design/collage/canvas): một khuôn 40 kênh là 12 000 file cho lô 300 ảnh, và
 * người dùng chỉ biết điều đó sau hai mươi phút chờ nếu không có cửa nào chặn.
 */
export const TRAN_KENH_MOI_KHUON = 8;
/** Trần kênh trong cả kho — đây là một dải chip trong hộp thoại, không phải một thư viện. */
export const TRAN_KENH = 40;
/** Trần khuôn trong cả kho, cùng lẽ. */
export const TRAN_KHUON = 20;

/** Ngưỡng CẢNH BÁO số file của một lô. Trên mức này hộp thoại phải nói ra trước khi bấm. */
export const NGUONG_CANH_BAO_FILE = 500;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TỈ LỆ KHUNG — bảng tên, để UI không phải in ra «0.5625»
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Sáu tỉ lệ có tên. Người dùng chọn «4:5», không gõ 0.8 — và một bảng tên là chỗ DUY NHẤT
 * biết 30×45 nghĩa là 2/3 chứ không phải 3/2 (in dọc, cạnh 30 là chiều ngang).
 */
export const TI_LE_CO_TEN: ReadonlyArray<{ ten: string; giaTri: number | null }> = [
  { ten: 'Keep the frame', giaTri: null },
  { ten: '1:1', giaTri: 1 },
  { ten: '4:5', giaTri: 0.8 },
  { ten: '9:16', giaTri: 9 / 16 },
  { ten: '2:3', giaTri: 2 / 3 },
  { ten: '3:2', giaTri: 1.5 },
];

/**
 * Tên đọc được của một tỉ lệ, hoặc con số làm tròn khi nó không có trong bảng.
 *
 * Trả KHOÁ tiếng Anh chứ không phải câu tiếng Việt: đây là một hàm thuần trong `lib/`, không
 * có `t()` trong tầm, và một chuỗi tiếng Việt cứng ở đây là một chuỗi hiện tiếng Việt kể cả
 * khi người dùng đang để giao diện tiếng Anh. Nơi hiển thị bọc `t(...)`. Năm khoá còn lại
 * («1:1», «4:5»…) là ký hiệu số, cùng chữ ở mọi ngôn ngữ — vẫn qua `t()` để không có hai luật.
 */
export function tenTiLe(tiLe: number | null): string {
  if (tiLe === null) return 'Keep the frame';
  const hit = TI_LE_CO_TEN.find((x) => x.giaTri !== null && Math.abs(x.giaTri - tiLe) < 1e-4);
  return hit ? hit.ten : tiLe.toFixed(3);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHỔ FILE CỦA MỘT KÊNH — HÀM THUẦN, PHẢI TRÙNG TỪNG PHÉP VỚI ENGINE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Khổ FILE mà kênh này sẽ ghi ra, cho một khung nguồn `w×h` (khung ĐÃ qua crop/xoay của ảnh).
 *
 * ĐÂY LÀ MỘT BẢN SAO CÓ CHỦ ĐÍCH của `_fit_export_kenh` bên `engine/retouch/pipeline.py`, và
 * bản sao ấy phải trùng TỪNG PHÉP LÀM TRÒN — không phải để đẹp, mà vì hai thứ đọc nó:
 *   · dòng «ước tính n×m file · bao nhiêu GB» trong hộp thoại Xuất;
 *   · khổ dựng lớp watermark của kênh (`design.load_layer` NÉM LỖI khi tỉ lệ lệch > 0,5%).
 * Lệch một pixel ở phép làm tròn là cả lô xuất hỏng giữa chừng với một câu lỗi khó hiểu.
 *
 * Hai bước, đúng thứ tự engine làm: ÉP TỈ LỆ trước, THU theo cạnh dài sau. Đảo lại là thu về
 * 2048 rồi cắt còn 1638 — file ra nhỏ hơn khổ người dùng đã chọn.
 */
export function khoKenh(w: number, h: number, kenh: Pick<Kenh, 'tiLe' | 'kieuVua' | 'canhDai'>): {
  w: number;
  h: number;
} {
  let cw = Math.max(1, Math.round(w));
  let ch = Math.max(1, Math.round(h));
  if (kenh.tiLe !== null && kenh.tiLe > 0) {
    const hienTai = cw / ch;
    if (kenh.kieuVua === 'cat') {
      // CẮT: bỏ bớt cạnh dư. Khung rộng hơn tỉ lệ đích ⇒ hụt chiều ngang, và ngược lại.
      if (hienTai > kenh.tiLe) cw = Math.max(1, Math.round(ch * kenh.tiLe));
      else ch = Math.max(1, Math.round(cw / kenh.tiLe));
    } else {
      // VIỀN: nới khung ra cho đủ tỉ lệ, phần thêm là nền — không mất một pixel ảnh nào.
      if (hienTai > kenh.tiLe) ch = Math.max(1, Math.round(cw / kenh.tiLe));
      else cw = Math.max(1, Math.round(ch * kenh.tiLe));
    }
  }
  const canh = kenh.canhDai;
  if (canh !== null && canh > 0 && Math.max(cw, ch) > canh) {
    const k = canh / Math.max(cw, ch);
    cw = Math.max(1, Math.round(cw * k));
    ch = Math.max(1, Math.round(ch * k));
  }
  return { w: cw, h: ch };
}

/**
 * Cạnh dài LỚN NHẤT của cả bộ kênh — khổ mà pipeline phải chạy MỘT lần.
 *
 * `null` = at least one channel keeps the original size ⇒ run at original size, and `fastResize`
 * must be fully OFF: «Fast» followed by further downscaling to the smaller channels stacks two
 * approximations, outside the accepted quality matrix.
 *
 * CẢNH BÁO PHẢI NÓI RA TRÊN MÀN HÌNH: thêm một kênh IN 30×45 (5315 px ≈ 28 MP) vào bộ toàn
 * kênh web (2560 px ≈ 6,5 MP) làm CẢ BỘ đắt lên ~4,3 lần diện tích. Thêm kênh không bao giờ
 * là «+0», và người dùng phải biết trước khi bấm.
 */
export function canhDaiChay(kenhList: readonly Kenh[]): number | null {
  if (kenhList.length === 0) return null;
  let max = 0;
  for (const k of kenhList) {
    if (k.canhDai === null) return null;
    if (k.canhDai > max) max = k.canhDai;
  }
  return max > 0 ? max : null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THƯ MỤC CON — một tầng, không bao giờ trèo ra ngoài
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Lọc `thuMucCon` về MỘT tầng an toàn.
 *
 * Đi qua `sanitizeFileName` của `exportName.ts` (đã bỏ `\\/:*?"<>|`, ký tự điều khiển và dấu
 * chấm đầu — xem lý do ở đó: một dấu `/` lọt vào là `cv2.imwrite` ghi sang thư mục khác hoặc
 * im lặng không ghi gì) rồi bỏ nốt mọi phần `..`. Engine kiểm lại lần hai ở cửa `POST /jobs`:
 * app lọc là để người dùng THẤY trước, engine kiểm là để không tin app.
 */
export function locThuMucCon(raw: string): string {
  const sach = sanitizeFileName(String(raw ?? ''));
  return sach === '..' || sach === '.' ? '' : sach;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   GỘP WATERMARK — doc của ẢNH + doc của KÊNH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Một doc duy nhất để dựng lớp cho kênh: layer của ẢNH nằm dưới, layer của KÊNH nằm TRÊN.
 *
 * Thứ tự đó là quyết định, không phải mặc định: `layers[0]` là DƯỚI CÙNG (luật z-order của
 * `design.ts`), và logo studio phải nằm trên mọi thứ người dùng đặt cho riêng tấm ảnh — đó
 * chính là nghĩa của «watermark».
 *
 * ID LAYER CỦA KÊNH ĐƯỢC ĐỔI TÊN. Hai doc do hai nơi sinh ra, và `DesignOverlay` khoá React
 * theo `layer.id`: hai layer trùng id trong một doc là một layer biến mất trong im lặng.
 * Tiền tố `kx:` cũng nói cho ai đọc log biết layer ấy đến từ kênh chứ không từ tấm ảnh.
 *
 * Hàm THUẦN, không đụng hai doc vào: `buildDesignLayers` có thể gọi nó nhiều lần cho cùng một
 * doc kênh ở nhiều khổ khác nhau.
 */
export function gopWatermark(
  docAnh: DesignDoc | null | undefined,
  docKenh: DesignDoc | null | undefined,
): DesignDoc | null {
  const lopAnh = docAnh?.layers ?? [];
  const lopKenh = docKenh?.layers ?? [];
  if (lopAnh.length === 0 && lopKenh.length === 0) return null;
  /* `!docKenh` cùng lúc với `lopKenh.length === 0` — hai vế của một câu, viết cả hai để
     TypeScript thu hẹp kiểu ở khối dưới thay vì phải `!`. */
  if (!docKenh || lopKenh.length === 0) return docAnh ?? null;
  const doiTen = lopKenh.map((l) => ({
    ...l,
    id: `kx:${l.id}`,
    groupId: l.groupId ? `kx:${l.groupId}` : l.groupId,
  }));
  const nhom = [
    ...(docAnh?.groups ?? []),
    ...(docKenh.groups ?? []).map((g) => ({ ...g, id: `kx:${g.id}` })),
  ];
  return { layers: [...lopAnh, ...doiTen], ...(nhom.length > 0 ? { groups: nhom } : {}) };
}

/**
 * KHOÁ CACHE của một doc — «hai doc cho ra cùng pixel» quy về cùng một chuỗi.
 *
 * Why: the watermark belongs to the CHANNEL, not the PHOTO, so 300 photos × 5 channels have at
 * most ~15 real layers (one per channel for each frame RATIO in the batch: portrait/landscape/
 * square). Building 1 500 layers naively is ~10 minutes of blocked main thread and ~9 GB over the
 * wire.
 *
 * `JSON.stringify` là đủ và cố ý: doc kênh là vài KB, thứ tự khoá do chính `design.ts` sinh
 * ra nên ổn định giữa hai lần đọc trong CÙNG một phiên — và cache này chỉ sống trong một
 * lượt bấm Xuất, không bao giờ ghi xuống đĩa. Băm ngắn lại chỉ để khoá Map gọn cho log.
 */
export function khoaDoc(doc: DesignDoc): string {
  const s = JSON.stringify(doc);
  let a = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    a ^= s.charCodeAt(i);
    a = Math.imul(a, 0x01000193);
  }
  return `${s.length.toString(36)}-${(a >>> 0).toString(36)}`;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỘ DỰNG SẴN — sinh từ hằng số, KHÔNG BAO GIỜ nằm trong localStorage
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export const TIEN_TO_MAC_DINH = 'mac-dinh:';

/** `true` cho mọi id của bộ dựng sẵn — sửa nó ⇒ nhân bản, không ghi đè. */
export function laMacDinh(id: string): boolean {
  return id.startsWith(TIEN_TO_MAC_DINH);
}

/**
 * Năm kênh dựng sẵn, chọn theo đúng thói quen một studio ảnh cưới giao hàng:
 *
 *   Web 2048     cạnh dài 2048 — trần hiển thị của Facebook/Instagram, nhẹ để gửi Drive.
 *   Facebook     2048 4:5 — khung dọc chiếm nhiều màn hình nhất trên news feed điện thoại.
 *   Instagram    1350 4:5 — đúng khổ IG nén lại, gửi to hơn chỉ để IG nén lần nữa.
 *   Story 9:16   1920 — reel/story toàn màn hình.
 *   In 30×45     5315 px ở 300 dpi, tỉ lệ 2:3 — khổ lab in phổ biến nhất ở VN.
 *
 * The PRINT channel goes LAST because it is the one that raises the cost of the whole set: the
 * user sees it alone on the last row, next to the warning number, not mixed in with the web
 * channels.
 */
const KENH_MAC_DINH: readonly Kenh[] = [
  {
    id: `${TIEN_TO_MAC_DINH}web2048`,
    ten: 'Web 2048',
    canhDai: 2048,
    tiLe: null,
    kieuVua: 'cat',
    dinhDang: 'jpg',
    chatLuong: 92,
    jpegChroma: null,
    exifOut: 'sach',
    thuMucCon: 'Web',
    watermark: null,
  },
  {
    id: `${TIEN_TO_MAC_DINH}facebook`,
    ten: 'Facebook 4:5',
    canhDai: 2048,
    tiLe: 0.8,
    kieuVua: 'cat',
    dinhDang: 'jpg',
    chatLuong: 90,
    jpegChroma: null,
    exifOut: 'sach',
    thuMucCon: 'Facebook',
    watermark: null,
  },
  {
    id: `${TIEN_TO_MAC_DINH}instagram45`,
    ten: 'Instagram 4:5',
    canhDai: 1350,
    tiLe: 0.8,
    kieuVua: 'cat',
    dinhDang: 'jpg',
    chatLuong: 90,
    jpegChroma: null,
    exifOut: 'sach',
    thuMucCon: 'Instagram',
    watermark: null,
  },
  {
    id: `${TIEN_TO_MAC_DINH}story916`,
    ten: 'Story 9:16',
    canhDai: 1920,
    tiLe: 9 / 16,
    kieuVua: 'cat',
    dinhDang: 'jpg',
    chatLuong: 90,
    jpegChroma: null,
    exifOut: 'sach',
    thuMucCon: 'Story',
    watermark: null,
  },
  {
    id: `${TIEN_TO_MAC_DINH}in3045`,
    ten: 'In 30×45',
    canhDai: 5315,
    tiLe: 2 / 3,
    kieuVua: 'cat',
    dinhDang: 'jpg',
    chatLuong: 100,
    jpegChroma: '444',
    exifOut: 'copy',
    thuMucCon: 'In 30x45',
    watermark: null,
  },
];

const KHUON_MAC_DINH: readonly KhuonXuat[] = [
  {
    id: `${TIEN_TO_MAC_DINH}giao-khach`,
    ten: 'Giao khách đủ bộ',
    kenhIds: KENH_MAC_DINH.map((k) => k.id),
    suaDuoc: false,
    taoLuc: 0,
  },
  {
    id: `${TIEN_TO_MAC_DINH}chi-social`,
    ten: 'Chỉ social',
    kenhIds: [
      `${TIEN_TO_MAC_DINH}facebook`,
      `${TIEN_TO_MAC_DINH}instagram45`,
      `${TIEN_TO_MAC_DINH}story916`,
    ],
    suaDuoc: false,
    taoLuc: 0,
  },
  {
    id: `${TIEN_TO_MAC_DINH}chi-web`,
    ten: 'Chỉ web 2048',
    kenhIds: [`${TIEN_TO_MAC_DINH}web2048`],
    suaDuoc: false,
    taoLuc: 0,
  },
];

/** Bản SAO SÂU của bộ dựng sẵn — người gọi sửa tại chỗ không được phép làm bẩn hằng số. */
export function khoMacDinh(): KhoKhuonXuat {
  return {
    kenh: KENH_MAC_DINH.map((k) => ({ ...k })),
    khuon: KHUON_MAC_DINH.map((k) => ({ ...k, kenhIds: [...k.kenhIds] })),
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ID MỚI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function idMoi(tienTo: string): string {
  return `${tienTo}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Một kênh trống, đủ trường hợp lệ — hộp thoại sửa khuôn dựng từ đây. */
export function kenhMoi(ten = 'Kênh mới'): Kenh {
  return {
    id: idMoi('k'),
    ten,
    canhDai: 2048,
    tiLe: null,
    kieuVua: 'cat',
    dinhDang: 'jpg',
    chatLuong: 92,
    jpegChroma: null,
    /* Kênh MỚI mặc định `sach` — một kênh người dùng vừa dựng là một kênh GIAO ĐI (đó là lý
       do duy nhất người ta dựng kênh). Mặc định theo hướng an toàn, và người in đổi sang
       `copy` bằng một cú bấm; ngược lại thì cái sai chỉ lộ ra khi ảnh đã ở ngoài. Đây KHÔNG
       phải chỗ giữ hành vi cũ: hành vi cũ được giữ ở đường xuất MỘT kênh (`exportPrefs`). */
    exifOut: 'sach',
    thuMucCon: locThuMucCon(ten),
    watermark: null,
  };
}

export function khuonMoi(ten = 'Khuôn mới'): KhuonXuat {
  return { id: idMoi('kx'), ten, kenhIds: [], suaDuoc: true, taoLuc: Date.now() };
}

/**
 * NHÂN BẢN một bộ dựng sẵn để sửa. Trả kho MỚI + id khuôn mới.
 *
 * Kênh cũng được nhân bản chứ không dùng lại id `mac-dinh:` — nếu không thì sửa «Facebook»
 * trong bản sao là sửa luôn kênh của bản gốc, tức bản gốc không còn là bản gốc nữa. Đây đúng
 * là cái bẫy mà cả cơ chế «dựng sẵn không ghi đĩa» sinh ra để tránh.
 */
export function nhanBanKhuon(kho: KhoKhuonXuat, khuonId: string): { kho: KhoKhuonXuat; id: string } {
  const goc = kho.khuon.find((k) => k.id === khuonId);
  if (!goc) return { kho, id: khuonId };
  const banDo = new Map<string, string>();
  const kenhThem: Kenh[] = [];
  for (const kid of goc.kenhIds) {
    const k = kho.kenh.find((x) => x.id === kid);
    if (!k) continue;
    const ban = { ...k, id: idMoi('k') };
    banDo.set(kid, ban.id);
    kenhThem.push(ban);
  }
  const moi: KhuonXuat = {
    id: idMoi('kx'),
    ten: `${goc.ten} (bản sao)`,
    /* Chỉ giữ kênh NHÂN BẢN ĐƯỢC: một id treo trong bản gốc (kênh đã bị xoá) chép sang bản
       sao vẫn là một id treo — thà bản sao thiếu một kênh và nói ra, còn hơn mang theo một
       tham chiếu chết mà lần xuất nào cũng lặng lẽ bỏ qua. */
    kenhIds: goc.kenhIds.map((x) => banDo.get(x)).filter((x): x is string => !!x),
    suaDuoc: true,
    taoLuc: Date.now(),
  };
  return {
    kho: { kenh: [...kho.kenh, ...kenhThem], khuon: [...kho.khuon, moi] },
    id: moi.id,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TRA CỨU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Khuôn theo id, hoặc `null`.
 *
 * `null` LÀ MỘT TRẠNG THÁI BÌNH THƯỜNG, không phải một lỗi: buổi chụp lưu ở file còn khuôn
 * lưu ở localStorage, nên chép phiên sang máy khác là id treo ngay. Người gọi phải chạy như
 * hôm nay VÀ nói ra một dòng — không bao giờ ném, không bao giờ tự xoá tham chiếu.
 */
export function timKhuon(kho: KhoKhuonXuat, id: string | null | undefined): KhuonXuat | null {
  if (!id) return null;
  return kho.khuon.find((k) => k.id === id) ?? null;
}

/** Danh sách kênh của một khuôn, ĐÚNG thứ tự chạy. Id treo bị bỏ qua êm. */
export function kenhCuaKhuon(kho: KhoKhuonXuat, khuon: KhuonXuat | null): Kenh[] {
  if (!khuon) return [];
  const tra = new Map(kho.kenh.map((k) => [k.id, k]));
  const ra: Kenh[] = [];
  for (const id of khuon.kenhIds) {
    const k = tra.get(id);
    if (k) ra.push(k);
  }
  return ra;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỌC MỘT BẢN GHI LẠ — hàm THUẦN, theo đúng khuôn `sanitizeExportPrefs`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const DINH_DANG: readonly ExportFormat[] = ['jpg', 'png', 'tiff'];

/** Trần cạnh dài: cùng con số 16384 mà engine đã dùng cho khổ canvas/collage. */
const CANH_DAI_MAX = 16384;

function locKenh(raw: unknown): Kenh | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id : null;
  if (!id) return null; // không có id thì không ai trỏ tới được — bỏ hẳn, đừng bịa một id mới
  const canhDaiThô = typeof o.canhDai === 'number' && Number.isFinite(o.canhDai) ? Math.round(o.canhDai) : null;
  const tiLeThô = typeof o.tiLe === 'number' && Number.isFinite(o.tiLe) && o.tiLe > 0 ? o.tiLe : null;
  const chatLuong =
    typeof o.chatLuong === 'number' && Number.isFinite(o.chatLuong)
      ? Math.min(100, Math.max(1, Math.round(o.chatLuong)))
      : 92;
  return {
    id,
    ten: typeof o.ten === 'string' && o.ten.trim() ? o.ten : id,
    canhDai: canhDaiThô !== null && canhDaiThô > 0 ? Math.min(CANH_DAI_MAX, canhDaiThô) : null,
    tiLe: tiLeThô !== null ? Math.min(10, Math.max(0.1, tiLeThô)) : null,
    kieuVua: o.kieuVua === 'vien' ? 'vien' : 'cat',
    ...(typeof o.mauVien === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.mauVien)
      ? { mauVien: o.mauVien }
      : {}),
    dinhDang: DINH_DANG.includes(o.dinhDang as ExportFormat) ? (o.dinhDang as ExportFormat) : 'jpg',
    chatLuong,
    jpegChroma: o.jpegChroma === '444' || o.jpegChroma === '420' ? o.jpegChroma : null,
    /* BẢN GHI CŨ (trước mũi X) KHÔNG có trường này. Rơi về `copy` chứ KHÔNG phải `sach`: kho
       kênh của người dùng đã tồn tại trước khi tính năng ra đời, và một bản nâng cấp app
       không được lặng lẽ đổi thứ mà những kênh ấy vẫn ghi ra. Bộ dựng sẵn thì `khoMacDinh()`
       LUÔN thắng bản trên đĩa (xem `locKhuonXuat`), nên bốn kênh web/social vẫn về `sach`. */
    exifOut: o.exifOut === 'sach' || o.exifOut === 'strip' ? o.exifOut : 'copy',
    /* HM-RT-03: chỉ giữ hai mức BẬT; vắng/lạ ⇒ bỏ khoá ⇒ `'tat'` (bản ghi cũ trùng bit). */
    ...(o.lamNetXuat === 'web' || o.lamNetXuat === 'in' ? { lamNetXuat: o.lamNetXuat } : {}),
    thuMucCon: typeof o.thuMucCon === 'string' ? locThuMucCon(o.thuMucCon) : '',
    /* Watermark chỉ cần LÀ MỘT DOC CÓ MẢNG LAYERS — không soi từng layer ở đây. `designRender`
       đã tự bỏ qua layer không vẽ được và `hasVisibleDesign` lọc doc rỗng; soi lại ở đây là
       hai bản luật cho cùng một khái niệm, và bản sai luôn là bản không ai nhớ đã viết. */
    watermark:
      o.watermark && typeof o.watermark === 'object' && Array.isArray((o.watermark as DesignDoc).layers)
        ? (o.watermark as DesignDoc)
        : null,
  };
}

function locKhuon(raw: unknown): KhuonXuat | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id : null;
  if (!id) return null;
  const ids = Array.isArray(o.kenhIds)
    ? o.kenhIds.filter((x): x is string => typeof x === 'string').slice(0, TRAN_KENH_MOI_KHUON)
    : [];
  return {
    id,
    ten: typeof o.ten === 'string' && o.ten.trim() ? o.ten : id,
    kenhIds: ids,
    /* Bản ghi trên đĩa LUÔN là bản người dùng tự dựng — bộ dựng sẵn không bao giờ được ghi.
       Nên `suaDuoc` ở đây mặc định TRUE, kể cả khi file nói false: một khuôn trong localStorage
       mà không sửa được là một khuôn người dùng không xoá nổi. */
    suaDuoc: true,
    taoLuc: typeof o.taoLuc === 'number' && Number.isFinite(o.taoLuc) ? o.taoLuc : 0,
  };
}

/**
 * Lọc cả kho về hình hợp lệ. MỘT bản ghi hỏng KHÔNG kéo cả kho xuống — đúng lẽ của
 * `sanitizeExportPrefs`, chỉ khác chỗ ở đây «một bản ghi» là một kênh hay một khuôn chứ không
 * phải một trường.
 *
 * Bộ dựng sẵn LUÔN được ghép vào kết quả và LUÔN thắng bản trùng id trên đĩa: người dùng có
 * thể đã (do một bản cũ, hay do sửa tay) ghi đè một id `mac-dinh:` — lấy bản trên đĩa là mất
 * chính cái bộ đúng để quay về.
 */
export function locKhuonXuat(raw: unknown): KhoKhuonXuat {
  const mac = khoMacDinh();
  if (!raw || typeof raw !== 'object') return mac;
  const o = raw as Record<string, unknown>;
  const kenhNguoiDung = (Array.isArray(o.kenh) ? o.kenh : [])
    .map(locKenh)
    .filter((x): x is Kenh => x !== null && !laMacDinh(x.id))
    .slice(0, TRAN_KENH);
  const khuonNguoiDung = (Array.isArray(o.khuon) ? o.khuon : [])
    .map(locKhuon)
    .filter((x): x is KhuonXuat => x !== null && !laMacDinh(x.id))
    .slice(0, TRAN_KHUON);
  return {
    kenh: [...mac.kenh, ...kenhNguoiDung],
    khuon: [...mac.khuon, ...khuonNguoiDung],
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC / GHI — localStorage, một khoá
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export const KHUON_XUAT_KEY = 'retouch.khuonXuat.v1';

export function taiKhuonXuat(): KhoKhuonXuat {
  try {
    const raw = window.localStorage.getItem(KHUON_XUAT_KEY);
    if (!raw) return khoMacDinh();
    return locKhuonXuat(JSON.parse(raw));
  } catch {
    /* localStorage bị cấm hoặc JSON hỏng — mất nhớ, không mất chức năng. Cùng cách xử của
       `exportPrefs.ts` và `exportName.ts`. */
    return khoMacDinh();
  }
}

/**
 * Ghi kho. CHỈ ghi phần NGƯỜI DÙNG TỰ DỰNG — bộ dựng sẵn sinh lại mỗi lần đọc, ghi nó xuống
 * đĩa là tự tạo ra một bản di trú phải bảo trì ở mọi bản app về sau.
 */
export function luuKhuonXuat(kho: KhoKhuonXuat): void {
  try {
    window.localStorage.setItem(
      KHUON_XUAT_KEY,
      JSON.stringify({
        kenh: kho.kenh.filter((k) => !laMacDinh(k.id)),
        khuon: kho.khuon.filter((k) => !laMacDinh(k.id)),
      }),
    );
  } catch {
    /* như trên — mất persist, không mất chức năng */
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHUÔN DÙNG LẦN GẦN NHẤT — một khoá RIÊNG, và đó là chủ đích
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Vì sao KHÔNG nhờ `retouch.exportPrefs.v1` nhớ hộ, dù `ExportPrefs` đã có trường
 * `khuonXuatId`: `useStore.exportPrefsHienTai()` dựng LẠI cả bản ghi prefs từ `exportSettings`
 * sau MỖI lần đổi thiết lập, và nó không mang trường ấy theo. Nghĩa là ghi khuôn vào prefs
 * rồi kéo một thanh Chất lượng là khuôn bay mất — một trí nhớ hỏng im lặng.
 *
 * `ExportPrefs.khuonXuatId` vẫn giữ nguyên: nó là seam cho BUỔI CHỤP (mục 7) nhớ khuôn của
 * riêng buổi. Khoá dưới đây là trí nhớ của CÁI MÁY, hai thứ khác nhau và không tranh nhau —
 * hộp thoại ưu tiên gợi ý của buổi, không có buổi thì rơi về đây.
 */
export const KHUON_CHON_KEY = 'retouch.khuonXuatChon.v1';

export function taiKhuonDaChon(): string | null {
  try {
    const raw = window.localStorage.getItem(KHUON_CHON_KEY);
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
}

export function luuKhuonDaChon(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(KHUON_CHON_KEY, id);
    else window.localStorage.removeItem(KHUON_CHON_KEY);
  } catch {
    /* mất nhớ, không mất chức năng */
  }
}
