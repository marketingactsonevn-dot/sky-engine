/**
 * XOÁ WATERMARK TRONG FAST CUT — PHẦN THUẦN.
 *
 * File này KHÔNG import React, KHÔNG import Tauri, KHÔNG đụng `window`. Mọi thứ ở đây là dữ liệu
 * và phép biến đổi trên dữ liệu, nên gate chạy được nó dưới Node mà không cần DOM — và, quan
 * trọng hơn, mọi luật của luồng duyệt (dò → xác nhận / chỉnh lại → xác nhận tất cả → hàng đợi)
 * nằm ở ĐÚNG MỘT chỗ thay vì tan vào các handler của component. Component chỉ vẽ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA THỨ Ở ĐÂY LÀ HỢP ĐỒNG VỚI RUST, KHÔNG PHẢI Ý TƯỞNG CỦA TS — ĐỪNG ĐẶT TÊN KHÁC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   · `ThamSoDo` / `ThamSoXoa`  ↔ `src-tauri/src/watermark/thamso.rs` (từng trường một, camelCase
 *     do `serde(rename_all = "camelCase")`). Config Hub bind thẳng vào đây.
 *   · `VungCoLyLich`            ↔ `watermark/dovung.rs`. `vung` được `serde(flatten)` bên Rust,
 *     nên JSON là PHẲNG: `{x,y,w,h,confidence,auto}` — không có tầng `vung` lồng trong JSON.
 *   · `SuKienWatermark`         ↔ enum `SuKien` của `watermark.rs`, tagged bằng `type`.
 *
 * MẶC ĐỊNH Ở ĐÂY LÀ BẢN CHÉP CỦA `thamso.rs`, VÀ NÓ ĐƯỢC CANH BẰNG MÁY. Một bản chép luôn trôi;
 * nên gate `check:cut:watermark:ui` ĐỌC `thamso.rs` bằng chữ và so từng con số với `MAC_DINH_DO`
 * / `MAC_DINH_XOA` dưới đây. Đổi một số bên Rust mà quên bên này là gate đỏ, không phải là một
 * hộp thoại lặng lẽ hiện sai số.
 *
 * KHÔNG KẸP THAM SỐ Ở ĐÂY. Rust kẹp (`ThamSoDo::kep`, `ThamSoXoa::kep`) và Rust là bên chạy —
 * kẹp hai lần bằng hai bộ số là cách chắc nhất để UI hiện một đằng, engine chạy một nẻo (§I-6).
 * TS chỉ khai `min`/`max`/`step` trên ô nhập để người dùng khó gõ bậy; ai gõ bậy được thì Rust
 * kẹp, và giá trị họ thấy vẫn là giá trị họ gõ chứ không phải một con số bị sửa lén.
 */

/* Một import DUY NHẤT, và nó vẫn thuần: `store/sources.ts` là các hàm thuần quanh danh sách
   nguồn (không React, không Tauri). Gọi lại `sourceOf` thay vì chép quy ước «sourceId rỗng =
   nguồn chính» sang đây — hai bản chép của một quy ước là hai chỗ để lệch nhau. */
import { sourceOf, type SourceEntry } from '../store/sources';
import type { VideoSegment } from '../types';
import { exactTimelineDuration, giayNguonTaiThuoc } from './segmentQueries';
import { giayNguonTaiGiayClip, rateCuaClip } from './tocDo';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HỢP ĐỒNG DỮ LIỆU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Kênh sự kiện của hàng đợi — CHÍNH XÁC `watermark::KENH`. */
export const KENH_WATERMARK = 'watermark://queue';

/** Vùng watermark trên khổ NGUỒN (pixel thật của video, không phải pixel màn hình). */
export interface Vung {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Vùng kèm lý lịch: vị trí · cỡ · độ tin cậy · tự dò hay đã chỉnh tay. */
export interface VungCoLyLich extends Vung {
  confidence: number;
  /** `true` = máy tự dò · `false` = người dùng đã kéo tay. Vẽ KHÁC NHAU. */
  auto: boolean;
}

/** Tham số phía DÒ — hợp đồng `thamso.rs::ThamSoDo`. */
export interface ThamSoDo {
  sampleFrames: number;
  analysisWidth: number;
  sensitivity: number;
  minAreaPermille: number;
  maxAreaPercent: number;
  borderBandPercent: number;
  maxRegions: number;
  /** Ngưỡng TỰ BẬT (%): dưới ngưỡng thì vùng nằm ở `suggestions`, UI không tự vẽ hộp. */
  minConfidence: number;
}

/** Tham số phía XOÁ — hợp đồng `thamso.rs::ThamSoXoa`. */
export interface ThamSoXoa {
  paddingPx: number;
  strength: number;
  featherPx: number;
  quality: number;
  keepAudio: boolean;
  /** Nấc chất lượng xoá: `fast` = removelogo (nhanh, có thể nhoè) · `quality` = LaMa inpaint
   *  qua engine Python (mặc định — chuẩn «nền liền lạc»; máy thiếu engine thì Rust tự rơi về
   *  fast, UI không phải làm gì). */
  method: 'fast' | 'quality';
}

/** Bản sao mặc định của `ThamSoDo::default()` — gate so với `thamso.rs`. */
export const MAC_DINH_DO: ThamSoDo = {
  sampleFrames: 12,
  analysisWidth: 320,
  sensitivity: 50,
  minAreaPermille: 1,
  maxAreaPercent: 12,
  borderBandPercent: 35,
  maxRegions: 3,
  minConfidence: 70,
};

/** Bản sao mặc định của `ThamSoXoa::default()` — gate so với `thamso.rs`. */
export const MAC_DINH_XOA: ThamSoXoa = {
  paddingPx: 4,
  strength: 0,
  featherPx: 6,
  quality: 80,
  keepAudio: true,
  // 06/09: Fast, không phải Quality — xem lý do đo được ở `thamso.rs::PhuongPhapXoa`.
  method: 'fast',
};

/**
 * VÙNG THỦ CÔNG của Config Hub (bốn số X / Y / rộng / cao nhập tay).
 *
 * Vì sao nó là một CÔNG TẮC chứ không phải bốn ô luôn có hiệu lực: bốn con số x/y/w/h nằm im
 * trong Config Hub mà lượt nào cũng ăn là một cái bẫy — người dùng chỉnh chúng cho một clip dọc
 * hôm trước, hôm sau dò một clip ngang và không hiểu vì sao hộp nhảy về góc sai. Bật thì nó
 * THAY vùng máy dò (và tính là vùng ĐÃ CHỈNH TAY, `auto: false`), tắt thì bốn ô ấy chỉ là số
 * ghi nhớ.
 */
export interface VungThuCong {
  bat: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MAC_DINH_VUNG_THU_CONG: VungThuCong = { bat: false, x: 0, y: 0, w: 240, h: 60 };

/** Cả khối tham số nâng cao mà Config Hub giữ. */
export interface ThamSoWatermark {
  do: ThamSoDo;
  xoa: ThamSoXoa;
  thuCong: VungThuCong;
}

export const MAC_DINH_THAM_SO: ThamSoWatermark = {
  do: MAC_DINH_DO,
  xoa: MAC_DINH_XOA,
  thuCong: MAC_DINH_VUNG_THU_CONG,
};

/* ── Kết quả một lượt dò (hợp đồng `watermark.rs::KetQuaDoClip`, tagged bằng `status`) ─────── */

export interface KetQuaDoOk {
  status: 'ok';
  sourcePath: string;
  width: number;
  height: number;
  durationUs: number;
  regions: VungCoLyLich[];
  framesAnalysed: number;
  note: string | null;
}

export interface KetQuaDoLoi {
  status: 'error';
  sourcePath: string;
  message: string;
}

export type KetQuaDoClip = KetQuaDoOk | KetQuaDoLoi;

/* ── Hàng đợi (hợp đồng `watermark.rs::TomTatMuc` + `SuKien`) ──────────────────────────────── */

export type TrangThaiMuc = 'pending' | 'running' | 'done' | 'failed' | 'cancelled';

export interface TomTatMuc {
  clipId: string;
  sourcePath: string;
  outputPath: string;
  status: TrangThaiMuc;
  error: string | null;
  bytes: number;
  outUs: number;
  totalUs: number;
  regions: VungCoLyLich[];
}

export type SuKienWatermark =
  | { type: 'queued'; items: TomTatMuc[] }
  | { type: 'started'; clipId: string }
  | { type: 'progress'; clipId: string; outUs: number; totalUs: number; speed: string | null }
  | { type: 'done'; clipId: string; outputPath: string; bytes: number }
  | { type: 'failed'; clipId: string; message: string }
  | { type: 'cancelled'; clipId: string }
  | { type: 'finished'; done: number; failed: number; cancelled: number }
  /* Ba sự kiện MODEL (WM-01/WM-03, 10/09) — worker LaMa bền: đang nạp (~3 s, UI nói «Đang nạp
     model…»), đã sẵn sàng, và đã nhả sau 90 s không việc. Chúng không chạm một mục nào. */
  | { type: 'modelLoading' }
  | { type: 'modelReady'; loadMs: number; pid: number }
  | { type: 'modelUnloaded' };

/** Ảnh chụp cả hàng — hợp đồng `watermark.rs::AnhChupHangCho`. */
export interface AnhChupHangCho {
  items: TomTatMuc[];
  running: boolean;
  /** Model LaMa đang nằm trong RAM (worker rảnh hoặc đang chạy). */
  modelLoaded: boolean;
  /** Đang spawn worker + nạp model — chỉ `true` giữa `modelLoading` và `modelReady`. */
  modelLoading?: boolean;
  /** PID worker rảnh (từ `watermark_queue_status`) hoặc PID vừa sẵn sàng (từ `modelReady`). */
  modelPid?: number | null;
}

export const HANG_CHO_RONG: AnhChupHangCho = { items: [], running: false, modelLoaded: false };

/** Một mục gửi xuống Rust — hợp đồng `watermark.rs::YeuCauMuc`. */
export interface YeuCauMuc {
  clipId: string;
  sourcePath: string;
  outputDir?: string;
  /** MŨI FC-LUỒNG (29/08): `true` = ghi vào sân xem trước của app thay vì thư mục người dùng. */
  staging?: boolean;
  regions: VungCoLyLich[];
}

/**
 * Mẩu tên nhận diện SÂN XEM TRƯỚC của app — hợp đồng CHỮ với `watermark.rs::san_xem_truoc()`
 * (`sky-watermark-clean-<pid>`). UI dùng nó để biết một `outputPath` trong hàng đợi là BẢN
 * XEM TRƯỚC (phải thay vào nguồn + được app dọn) chứ không phải một file của người dùng.
 * Gate `check:cut:watermark:ui` đọc `watermark.rs` bằng chữ và so với hằng này.
 */
export const DAU_SAN_XEM_TRUOC = 'sky-watermark-clean-';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CLIP TRONG LƯỢT DUYỆT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * PHA của một clip trong lượt duyệt — mỗi clip hiện trạng thái dò của riêng nó.
 *
 * Năm pha, và `khongThay` TÁCH HẲN khỏi `hong`: «máy không tìm thấy watermark nào» và «không đọc
 * nổi file» là hai chuyện, dẫn tới hai việc phải làm khác nhau (kéo tay một hộp · chọn file
 * khác). Trộn chúng vào một pha «lỗi» là đúng cái bẫy mà `KetQuaDoClip` bên Rust đã tách ra để
 * tránh — trộn lại ở TS thì công tách kia thành vô nghĩa.
 */
export type PhaClip = 'chuaDo' | 'dangDo' | 'daDo' | 'khongThay' | 'hong' | 'daXacNhan';

export interface ClipWatermark {
  /** `clipId` gửi xuống Rust và là khoá nối event về đúng hàng. */
  id: string;
  path: string;
  name: string;
  /** Phát được trong `<video>`: `asset://` trên desktop. Rỗng = không xem trước được. */
  url: string;
  pha: PhaClip;
  /** Khổ nguồn — 0 khi chưa dò (mọi phép toạ độ phải tự chịu, xem `kepVung`). */
  width: number;
  height: number;
  durationUs: number;
  regions: VungCoLyLich[];
  /** Câu của engine khi không tìm thấy gì, hoặc câu lỗi khi `pha === 'hong'`. */
  ghiChu: string | null;
}

/**
 * NGUỒN NÀO ĐI VÀO MỘT LƯỢT XOÁ WATERMARK — luật của mũi FC-UX (28/08).
 *
 * ĐÂY LÀ CHỖ DUY NHẤT trả lời câu «bấm «Xoá watermark» trên thanh timeline thì dò cái gì», và
 * nó là hàm THUẦN để gate chạy được nó dưới Node mà không dựng cả timeline.
 *
 * HAI CA, VÀ CA THỨ HAI KHÔNG PHẢI LÀ MỘT NÚT CHẾT:
 *   · Có clip đang chọn ⇒ lấy ĐÚNG các FILE NGUỒN mà những clip ấy trỏ vào. Watermark nung vào
 *     cả file chứ không nung vào một khoảng cắt, nên hai clip cắt từ một master là MỘT lượt xoá,
 *     không phải hai — vì thế phải khử trùng lặp, và khử theo `SourceEntry.id` chứ không theo
 *     path (một file được nạp hai lần vẫn là hai entry, nhưng cùng path thì cùng một lượt ffmpeg).
 *   · KHÔNG chọn gì ⇒ lấy MỌI nguồn đã nạp. Đại ca bấm một nút mà nó mờ câm là bug đã báo
 *     (vấn đề 5/6, bản cài 3.3); nút chỉ được mờ khi THẬT SỰ không có gì để làm — tức chưa nạp
 *     nguồn nào. Tooltip nói ra cả hai ca, để hành vi này đọc được chứ không phải đoán được.
 *
 * Thứ tự ra = thứ tự trong `sources`, không phải thứ tự chọn: danh sách clip trong khung duyệt
 * phải trùng thứ tự người dùng nạp file, nếu không thì mỗi lần bấm lại một thứ tự khác.
 */
export interface NguonLuot {
  id: string;
  path: string;
  name: string;
  url: string | null;
}

export function nguonChoLuot(
  sources: readonly SourceEntry[],
  segments: readonly Pick<VideoSegment, 'id' | 'sourceId'>[],
  selectedIds: readonly string[],
): NguonLuot[] {
  const ra = (ds: readonly SourceEntry[]): NguonLuot[] =>
    ds.map((s) => ({ id: s.id, path: s.ref.path, name: s.ref.name, url: s.url }));

  if (sources.length === 0) return [];
  if (selectedIds.length === 0) return ra(sources);

  const muon = new Set(selectedIds);
  const giu = new Set<string>();
  for (const seg of segments) {
    if (!muon.has(seg.id)) continue;
    // `sourceOf` là quy ước multi-source đã có (sourceId rỗng ⇒ nguồn chính); gọi lại nó thay vì
    // chép quy ước sang đây — hai bản chép của một quy ước là hai chỗ để lệch nhau.
    const entry = sourceOf(sources, seg);
    if (entry) giu.add(entry.id);
  }
  // Không clip nào chọn được nguồn (vùng chọn chỉ có overlay/nhạc) ⇒ lùi về «mọi nguồn», cùng lẽ
  // với ca không chọn gì: thà làm nhiều hơn một chút còn hơn im lặng không làm gì.
  if (giu.size === 0) return ra(sources);
  return ra(sources.filter((s) => giu.has(s.id)));
}

/** Dựng clip từ một nguồn đã nạp trong Fast Cut. */
export function clipTuNguon(nguon: {
  id: string;
  path: string;
  name: string;
  url: string | null;
}): ClipWatermark {
  return {
    id: nguon.id,
    path: nguon.path,
    name: nguon.name,
    url: nguon.url ?? '',
    pha: 'chuaDo',
    width: 0,
    height: 0,
    durationUs: 0,
    regions: [],
    ghiChu: null,
  };
}

/**
 * IS THIS PATH THE CLEANED COPY OF AN EARLIER REMOVAL PASS?
 *
 * VÌ SAO CẦN BIẾT. Luồng xem-trước chạy được NHIỀU LƯỢT trên cùng một nguồn: lượt một ghi bản
 * sạch vào sân xem trước, `watermarkSwap` thay `SourceEntry.ref.path` sang bản ấy nhưng GIỮ
 * NGUYÊN TÊN GỐC (`useStore.ts::swapSourceMedia` — cố ý, để timeline không đổi chữ dưới tay
 * người dùng). Nên mở công cụ bấm lần hai, `nguonChoLuot` lấy đúng path ĐÃ THAY và cả lượt dò
 * lẫn lượt xoá chạy trọn trên chính file ĐÃ HẾT DẤU — ở nấc Đẹp là ~186,8 s một clip (số đo
 * 05/09 trên `Test Video00011.mp4`, so với 0,4 s ở nấc Nhanh) cho một việc thường là vô ích.
 * Trước bản này màn hình không có một chữ nào nói ra điều đó.
 *
 * CHỈ NÓI, KHÔNG CHẶN. Lượt hai là ca THẬT khi clip có dấu THỨ HAI (hai logo hai góc, hoặc dấu
 * chỉ hiện nửa sau phim mà lượt một chưa quét tới). Chặn cứng là giết ca ấy, nên hàm này chỉ
 * dùng cho một dòng chữ; `xacNhanVaChay`/`yeuCauChay`/`dung_muc` không đọc nó.
 *
 * NHẬN DIỆN BẰNG CHỮ TRONG PATH, và đó KHÔNG phải chuẩn hạ thấp: `DAU_SAN_XEM_TRUOC` chính là
 * tín hiệu mà `watermarkSwap` đang dùng để QUYẾT ĐỊNH XOÁ FILE khỏi đĩa. Ở đây nó gánh một việc
 * nhẹ hơn hẳn. Bẫy còn lại (một file người dùng tự đặt tên chứa `sky-watermark-clean-`) tốn đúng
 * một dòng chữ thừa, không chặn gì.
 *
 * Hàm THUẦN để gate `check:cut:watermark:ui` gọi được dưới Node mà không dựng cả thanh.
 */
export function laBanSachLuotTruoc(path: string): boolean {
  return path.includes(DAU_SAN_XEM_TRUOC);
}

/** Bao nhiêu clip trong lô đang trỏ vào bản sạch của một lượt trước (0 = lô hoàn toàn mới). */
export function demClipDaSach(clips: readonly ClipWatermark[]): number {
  return clips.reduce((n, c) => (laBanSachLuotTruoc(c.path) ? n + 1 : n), 0);
}

/**
 * MỐC THỜI GIAN (GIÂY) CỦA KHUNG ĐEM RA CHO NGƯỜI DÙNG XEM — mũi FC-PREVIEW (29/08).
 *
 * VÌ SAO HÀM NÀY TỒN TẠI, VÀ VÌ SAO NÓ KHÔNG ĐƯỢC LÀ 0.
 * `<video>` mới nạp đứng ở `currentTime = 0`, và t=0 là ĐÚNG CÁI MỐC MÁY DÒ TỪ CHỐI NHÌN.
 * `dovung.rs::moc_thoi_gian` lấy GIỮA mỗi khoảng chứ không lấy mép, và docstring của nó nói
 * thẳng vì sao: «khung tại t=0 của nhiều file là một khung đen hoặc một khung fade-in». Nên
 * khung xem trước dừng ở t=0 là khung xem trước cho Đại ca nhìn đúng một chỗ mà máy đã cố tình
 * không nhìn — đo được: fixture 1080×1920 của mũi này có 1 s đầu đen tuyền, và khung xem trước
 * bản cũ đo ra luma trung bình 0,00 / cực đại 0 trên trình duyệt thật.
 *
 * CÔNG THỨC LÀ BẢN CHÉP CỦA RUST, VÀ NÓ ĐƯỢC CANH BẰNG MÁY. `dur * (i + 0,5) / n` — cùng
 * `moc_thoi_gian`; gate `check:cut:watermark:ui` (tầng A) đọc `dovung.rs` bằng chữ và so lại,
 * cùng phép với bản chép `thamso.rs`. Ta chọn `i = ⌊n/2⌋`, tức mẫu GIỮA lô: một watermark đứng
 * yên thì có ở mọi mẫu, còn logo mờ dần / bumper đầu-cuối thì mẫu giữa là mẫu đại diện nhất.
 *
 * `n <= 0` hoặc thời lượng không đo được ⇒ trả 0 (không có gì để chia): người gọi phải tự lo
 * ca ấy — xem `WatermarkStage`, nó lùi về thời lượng của CHÍNH thẻ `<video>` trước khi lùi về 0.
 */
export function mocKhungDaiDien(durationUs: number, sampleFrames: number): number {
  if (!Number.isFinite(durationUs) || durationUs <= 0) return 0;
  if (!Number.isFinite(sampleFrames) || sampleFrames <= 0) return 0;
  const n = Math.floor(sampleFrames);
  const i = Math.floor(n / 2);
  return ((durationUs / 1_000_000) * (i + 0.5)) / n;
}

/**
 * SÀN CỦA CÚ MỒI (giây) — mồi đi đâu khi CHƯA ĐO ĐƯỢC THỜI LƯỢNG.
 *
 * ĐO 29/08 TRÊN WKWebView THẬT — và điều kiện đo là cả nửa giá trị của con số này (§B):
 * harness `app/scripts/webkit/wk_harness_media.swift` (WKWebView trong NSWindow thật, macOS 27,
 * nguồn phục vụ qua một custom scheme CÓ `Range:` — cùng hình dạng asset protocol của Tauri,
 * là đường mà `convertFileSrc` thật sự đi trong bản cài), fixture 1080×1920 · 6 s · giây đầu
 * đen tuyền, luma đọc bằng `drawImage(<video>)` vào canvas 270×480:
 *
 *   | cú mồi              | file `start_time` 0    | file `start_time` 0,166 (edit list)  |
 *   |---------------------|------------------------|--------------------------------------|
 *   | không mồi           | `rs 1` · KHÔNG khung   | `rs 1` · KHÔNG khung                 |
 *   | `currentTime = 0`   | `rs 4` · CÓ khung      | `rs 4` · `seeked` · **KHÔNG khung**  |
 *   | `currentTime = 0,25`| `rs 4` · CÓ khung      | `rs 4` · **CÓ khung**                |
 *
 * Ô in đậm là toàn bộ lý do hằng số này tồn tại: WebKit hiểu `currentTime = 0` theo NGHĨA ĐEN,
 * seek vào quãng nằm TRƯỚC mẫu hình đầu tiên của file, rồi vẫn bắn `seeked` và vẫn lên
 * `readyState 4` với khung trống trơn. Chrome KHÔNG lộ ca này — đo cùng lúc, Chrome tự KẸP số 0
 * lên `0,166` và luôn có khung — nên ở `npm run dev` bug này không tồn tại, chỉ bản cài mới có.
 *
 * 0,25 lấy từ nấc đầu của `VideoPlayer.tsx::FIRST_FRAME_NUDGE_SEC` — nấc đã đo là phủ được edit
 * list thường gặp (0,166 của clip điện thoại quay dọc).
 *
 * ⚠ Nâng Tauri / nâng macOS = ĐỔI ĐIỀU KIỆN ĐO. Đo lại bảng trên bằng harness ấy (hai fixture: giây
 * đầu đen, `start_time` 0 và 0,166) trước khi tin lại nó.
 */
export const SAN_MOI_GIAY = 0.25;

/**
 * MỐC MÀ KHUNG XEM TRƯỚC THẬT SỰ MỒI TỚI = `mocKhungDaiDien`, có SÀN.
 *
 * Hai hàm chứ không một, vì chúng trả lời hai câu hỏi khác nhau và chỉ một trong hai là hợp
 * đồng với Rust. `mocKhungDaiDien` là BẢN CHÉP của `dovung.rs::moc_thoi_gian` và phải trả 0 khi
 * không có gì để chia — đổi nó là làm lệch bản chép, và gate tầng A sẽ (đúng) chửi. Còn cái
 * dưới đây là LUẬT CỦA NGƯỜI GỌI: 0 là con số duy nhất đã ĐO ĐƯỢC là không sinh ra khung nào
 * trên WebKit, nên khung xem trước không bao giờ được mồi tới đó.
 *
 * Nó chỉ là chỗ ĐỨNG TẠM. Ngay khi thẻ `<video>` khai được thời lượng (hoặc máy dò trả
 * `durationUs`), mốc đổi và cú mồi thứ hai đưa khung về đúng mẫu GIỮA mà máy dò đã chấm.
 */
export function mocMoiKhung(durationUs: number, sampleFrames: number): number {
  const moc = mocKhungDaiDien(durationUs, sampleFrames);
  return moc > 0 ? moc : SAN_MOI_GIAY;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MŨI WM-UI (29/08) — PLAYHEAD DẪN ĐƯỜNG CHO KHUNG XEM CỦA CHẾ ĐỘ WATERMARK
   ══════════════════════════════════════════════════════════════════════════════════════════
   ĐẠI CA BÁO, BẢN CÀI 3.7 THẬT: «timeline vẫn hiện những clip còn lại nhưng khi lướt timeline
   để xem thì ko xem đc».

   ĐO TRƯỚC KHI SỬA (Chrome thật, 1280×800): rê con
   trỏ trên thước timeline từ giây 2 sang giây 9 thì `store.currentTime` đi từ 0 → **9,011** —
   tức timeline KHÔNG hề bị nuốt sự kiện, nó chạy đúng. Nhưng cùng lúc ấy `[data-wm-video]` vẫn
   là `clipA.mp4` ở `currentTime` **3,25**, và màu trung bình của khung hình trên màn vẫn là
   (219,208,0) — đúng giây 3 của clip A, không đổi một pixel nào.

   Nên bệnh KHÔNG phải «timeline chết». Bệnh là: playhead lái `VideoPlayer`, mà `VideoPlayer`
   đang bị `hidden` sau `WatermarkStage`. Người dựng rê một thứ vẫn chạy, nhìn một thứ không
   nghe nó — trạng thái nửa vời tệ hơn cả khoá hẳn.

   HAI ĐƯỜNG, VÀ CHỌN ĐƯỜNG (1): cho xem được THẬT (khung của chế độ watermark đi theo playhead,
   đổi luôn clip đang duyệt khi con trỏ sang nguồn khác) thay vì (2) làm mờ timeline và nói «đang
   khoá». Lý do: đường (2) lấy đi một thứ Đại ca ĐANG có (timeline vẫn bấm/sửa được trong lúc
   duyệt watermark — đó là cả lý do khung này không phải modal, xem điều 2 đầu `WatermarkStage`),
   còn đường (1) chỉ nối lại thứ vốn đã đứt. Và nó rẻ: khung này VỐN ĐÃ có một cú seek theo mốc
   (`moiKhung`), nên «đi theo playhead» chỉ là đổi CÁI MỐC, không phải thêm một đường điều khiển
   thứ hai cho thẻ <video>.

   Hai hàm dưới đây là toàn bộ phần THUẦN của đường ấy. ══════════════════════════════════════ */

/**
 * Playhead đang đứng trên NGUỒN nào, và ứng với giây thứ mấy CỦA NGUỒN ẤY.
 *
 * `null` khi playhead rơi vào khoảng trống (không clip nào phủ) — lúc ấy không có câu trả lời
 * đúng nào, và đoán bừa một nguồn là kéo Đại ca sang một clip họ không trỏ tới.
 *
 * `sourceOf` vẫn là quy ước multi-source duy nhất (sourceId rỗng ⇒ nguồn chính).
 */
export function nguonDuoiPlayhead(
  sources: readonly SourceEntry[],
  segments: readonly VideoSegment[],
  playheadSec: number,
): { id: string; giaySo: number } | null {
  if (!Number.isFinite(playheadSec)) return null;
  for (const seg of segments) {
    /* GIÂY THƯỚC ↔ GIÂY NGUỒN đi qua `rate`. Bản cũ đo thân clip bằng đoạn nguồn và
       cộng thẳng giây thước vào `startTime`: clip 0,5× nguồn [100,110] dài 20 s trên thước thì đầu
       đọc ở giây 15 ⇒ `null` (khung xem đứng im), clip 2× đầu đọc ở giây 4 ⇒ giây nguồn 104 thay vì
       108. Cùng hai hàm mà mọi phép giao add-in dùng. */
    const dai = exactTimelineDuration(seg);
    if (!(playheadSec >= seg.timelineStart && playheadSec < seg.timelineStart + dai)) continue;
    const entry = sourceOf(sources, seg);
    if (!entry) return null;
    // HM-FC-08: clip có đường tốc độ ⇒ diện tích dưới đường (`giayNguonTaiThuoc`); không ramp ⇒ phép nhân cũ.
    if (seg.tocDo?.duong) return { id: entry.id, giaySo: giayNguonTaiThuoc(seg, playheadSec) };
    return { id: entry.id, giaySo: seg.startTime + giayNguonTaiGiayClip(playheadSec - seg.timelineStart, rateCuaClip(seg)) };
  }
  return null;
}

/** Lùi khỏi mép cuối khi seek: đúng `duration` là mốc SAU mẫu hình cuối, không có khung nào ở đó. */
const LUI_DUOI_GIAY = 0.05;

/**
 * MỐC mà khung xem trước mồi tới khi PLAYHEAD dẫn đường — cùng vai `mocMoiKhung`, khác nguồn số.
 *
 * Hai cái kẹp, và cả hai đều là số ĐÃ ĐO chứ không phải phòng xa:
 *   · SÀN `SAN_MOI_GIAY`: 0 là con số duy nhất đo được là KHÔNG sinh ra khung nào trên WebKit
 *     (bảng đo ngay trên `SAN_MOI_GIAY`), mà playhead đứng ở 0 là trạng thái mặc định của mọi
 *     dự án vừa mở. Không có sàn này thì «rê timeline về đầu» = ô đen câm quay lại.
 *   · TRẦN `dài − LUI_DUOI_GIAY`: rê tới hết đuôi clip là seek đúng vào `duration`.
 * Clip ngắn hơn cả cái sàn (`tran < SAN_MOI_GIAY`) thì trần thắng — sàn không được đẩy mốc ra
 * ngoài file.
 *
 * `daiGiay <= 0` = CHƯA BIẾT thời lượng (thẻ chưa `loadedmetadata`, máy dò chưa trả): chỉ áp sàn.
 */
export function mocTheoPlayhead(giaySo: number, daiGiay: number): number {
  const g = Number.isFinite(giaySo) && giaySo > 0 ? giaySo : 0;
  if (!(daiGiay > 0)) return Math.max(g, SAN_MOI_GIAY);
  const tran = Math.max(0, daiGiay - LUI_DUOI_GIAY);
  return Math.min(Math.max(g, Math.min(SAN_MOI_GIAY, tran)), tran);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÌNH HỌC CỦA HỘP — di chuyển · đổi cỡ · kẹp
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Cạnh nhỏ nhất của một hộp, tính bằng pixel NGUỒN.
 *
 * 8 chứ không phải 2 (trần dưới của `Vung::no_va_kep` bên Rust): 2 px là trần KỸ THUẬT để
 * `removelogo` không từ chối mặt nạ, còn đây là trần NGƯỜI DÙNG — một hộp 2 px trên màn hình là
 * một thứ không ai bấm trúng để kéo lại, tức là một cú kéo lỡ tay biến thành ngõ cụt.
 */
export const CANH_TOI_THIEU_PX = 8;

/** Kẹp một hộp vào trong khung. `kho = 0` (chưa dò) thì trả nguyên hộp — không có gì để kẹp. */
export function kepVung(v: Vung, khoW: number, khoH: number): Vung {
  if (khoW <= 0 || khoH <= 0) return v;
  const w = Math.max(CANH_TOI_THIEU_PX, Math.min(Math.round(v.w), khoW));
  const h = Math.max(CANH_TOI_THIEU_PX, Math.min(Math.round(v.h), khoH));
  const x = Math.max(0, Math.min(Math.round(v.x), khoW - w));
  const y = Math.max(0, Math.min(Math.round(v.y), khoH - h));
  return { x, y, w, h };
}

/** DI CHUYỂN hộp `dx/dy` pixel nguồn, kẹp trong khung. Cỡ hộp KHÔNG đổi. */
export function dichVung(v: Vung, dx: number, dy: number, khoW: number, khoH: number): Vung {
  return kepVung({ ...v, x: v.x + dx, y: v.y + dy }, khoW, khoH);
}

/** Bốn góc kéo được. Bốn góc là đủ cho «di chuyển + đổi cỡ»; cạnh giữa là đồ thừa. */
export type GocKeo = 'tt' | 'tp' | 'dt' | 'dp';

/**
 * ĐỔI CỠ hộp bằng một góc: góc ấy chạy theo con trỏ, góc ĐỐI DIỆN đứng yên.
 *
 * Vì sao phải neo góc đối diện chứ không sửa thẳng `w/h`: kéo tay nắm trên-trái mà chỉ trừ vào
 * `w` là hộp co về phía phải — tức là mép người dùng ĐANG cầm thì đứng im còn mép kia chạy, và
 * cảm giác ấy là «hỏng» chứ không phải «khác». Neo góc đối diện là luật chung của mọi tay nắm
 * trong app (xem tay nắm trim của `SegmentCard`).
 */
export function doiCoVung(
  v: Vung,
  goc: GocKeo,
  dx: number,
  dy: number,
  khoW: number,
  khoH: number,
): Vung {
  // Hai mép đang có, theo toạ độ tuyệt đối.
  let trai = v.x;
  let tren = v.y;
  let phai = v.x + v.w;
  let duoi = v.y + v.h;

  if (goc === 'tt' || goc === 'dt') trai += dx;
  else phai += dx;
  if (goc === 'tt' || goc === 'tp') tren += dy;
  else duoi += dy;

  // Kéo quá tay đến mức lật mép: giữ cạnh tối thiểu thay vì cho ra hộp âm. Mép NEO (mép không
  // bị kéo) là mép đứng yên, nên cạnh tối thiểu được ép về phía mép đang kéo.
  if (phai - trai < CANH_TOI_THIEU_PX) {
    if (goc === 'tt' || goc === 'dt') trai = phai - CANH_TOI_THIEU_PX;
    else phai = trai + CANH_TOI_THIEU_PX;
  }
  if (duoi - tren < CANH_TOI_THIEU_PX) {
    if (goc === 'tt' || goc === 'tp') tren = duoi - CANH_TOI_THIEU_PX;
    else duoi = tren + CANH_TOI_THIEU_PX;
  }
  return kepVung({ x: trai, y: tren, w: phai - trai, h: duoi - tren }, khoW, khoH);
}

/**
 * Đổi một khoảng cách trên MÀN HÌNH thành khoảng cách trên khổ NGUỒN.
 *
 * `beRongVe` là bề rộng THẬT của khung xem trước, đọc bằng `getBoundingClientRect()` lúc bắt đầu
 * cú kéo. Bằng 0 (khung chưa layout — và đó là tình trạng VĨNH VIỄN dưới jsdom, §I-bis mục 16) thì
 * trả 0: cú kéo không làm gì, thay vì chia cho 0 rồi ném `Infinity` vào toạ độ hộp.
 */
export function pxManHinhSangNguon(dPx: number, beRongVe: number, beRongNguon: number): number {
  if (!(beRongVe > 0) || !(beRongNguon > 0)) return 0;
  return (dPx * beRongNguon) / beRongVe;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LUẬT CỦA LƯỢT DUYỆT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Gộp kết quả dò của Rust vào danh sách clip. Clip nào không có kết quả thì GIỮ NGUYÊN. */
export function nhanKetQuaDo(
  clips: readonly ClipWatermark[],
  ketQua: readonly KetQuaDoClip[],
  thuCong: VungThuCong = MAC_DINH_VUNG_THU_CONG,
): ClipWatermark[] {
  const theoPath = new Map<string, KetQuaDoClip>();
  for (const kq of ketQua) theoPath.set(kq.sourcePath, kq);

  return clips.map((c) => {
    const kq = theoPath.get(c.path);
    if (!kq) return c;
    if (kq.status === 'error') {
      return { ...c, pha: 'hong', regions: [], ghiChu: kq.message };
    }
    // VÙNG THỦ CÔNG THẮNG máy dò — và nó mang `auto: false`, vì nó đúng là một con số
    // người dùng gõ ra, không phải một thứ máy tìm được.
    const regions: VungCoLyLich[] = thuCong.bat
      ? [{ ...kepVung(thuCong, kq.width, kq.height), confidence: 1, auto: false }]
      : kq.regions.map((r) => ({ ...r, ...kepVung(r, kq.width, kq.height) }));
    return {
      ...c,
      width: kq.width,
      height: kq.height,
      durationUs: kq.durationUs,
      regions,
      pha: regions.length > 0 ? 'daDo' : 'khongThay',
      ghiChu: regions.length > 0 ? null : kq.note,
    };
  });
}

/**
 * Thay vùng của một clip và ĐÁNH DẤU LÀ CHỈNH TAY.
 *
 * `auto: false` không phải một chi tiết trang trí: preview vẽ hộp tự dò khác hộp đã chỉnh (nét đứt / nét liền), và `TomTatMuc.regions` mang cờ ấy về, nên một lượt chạy ghi lại được nó đã dùng hộp nào.
 * Sửa vùng mà quên hạ cờ là nói dối cả hai chỗ cùng lúc.
 */
export function chinhVung(clip: ClipWatermark, chiSo: number, vung: Vung): ClipWatermark {
  const regions = clip.regions.map((r, i) =>
    i === chiSo ? { ...r, ...kepVung(vung, clip.width, clip.height), auto: false } : r,
  );
  return { ...clip, regions };
}

/**
 * XOÁ MỘT HỘP khỏi clip (mũi FC-LUỒNG, 29/08 — Đại ca không xoá được hộp dư, đây là thiếu sót
 * phải bù). Xoá hộp CUỐI CÙNG của một clip đã dò/đã xác nhận thì clip về pha `khongThay`:
 * đó chính là pha có lối ra «DRAW A BOX», và một clip không còn hộp nào thì KHÔNG được đứng ở
 * `daDo`/`daXacNhan` — hai pha ấy là điều kiện vào hàng của `xacNhanDuoc`/`clipSanSang`.
 */
export function xoaVung(clip: ClipWatermark, chiSo: number): ClipWatermark {
  if (chiSo < 0 || chiSo >= clip.regions.length) return clip;
  const regions = clip.regions.filter((_, i) => i !== chiSo);
  const veKhongThay =
    regions.length === 0 && (clip.pha === 'daDo' || clip.pha === 'daXacNhan');
  return {
    ...clip,
    regions,
    pha: veKhongThay ? 'khongThay' : clip.pha,
    // Hộp dư vừa bị người dùng CHỦ Ý xoá — câu «máy không thấy gì» của lượt dò không còn đúng
    // ngữ cảnh, để null cho Callout dùng câu mặc định mời vẽ tay.
    ghiChu: veKhongThay ? null : clip.ghiChu,
  };
}

/**
 * DỰNG HỘP TỪ MỘT CÚ KÉO VẼ trên khung xem trước (mũi FC-LUỒNG, 29/08 — «kéo vẽ trên vùng
 * trống»). Toạ độ vào là px MÀN HÌNH tương đối với khung (đã trừ góc trên-trái của khung);
 * `veW/veH` là số đo thật của khung lúc bắt đầu kéo.
 *
 * Trả `null` khi: khung chưa layout (jsdom, §I-bis mục 16 — 0 chia là Infinity), hoặc hộp kéo ra
 * nhỏ hơn `CANH_TOI_THIEU_PX` px NGUỒN theo một cạnh — một cú bấm hụt không được đẻ ra một
 * hộp 0 px rồi bắt người dùng đi tìm nó mà xoá.
 */
export function vungTuKeo(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  veW: number,
  veH: number,
  khoW: number,
  khoH: number,
): Vung | null {
  if (!(veW > 0) || !(veH > 0) || !(khoW > 0) || !(khoH > 0)) return null;
  const doiX = (px: number) => (px * khoW) / veW;
  const doiY = (px: number) => (px * khoH) / veH;
  const trai = doiX(Math.min(x0, x1));
  const tren = doiY(Math.min(y0, y1));
  const w = doiX(Math.abs(x1 - x0));
  const h = doiY(Math.abs(y1 - y0));
  if (w < CANH_TOI_THIEU_PX || h < CANH_TOI_THIEU_PX) return null;
  return kepVung({ x: trai, y: tren, w, h }, khoW, khoH);
}

/** Vẽ tay MỘT hộp mới cho clip chưa tìm thấy gì — lối ra của pha `khongThay`. */
export function themVungTay(clip: ClipWatermark, vung: Vung): ClipWatermark {
  const v = kepVung(vung, clip.width, clip.height);
  return {
    ...clip,
    regions: [...clip.regions, { ...v, confidence: 1, auto: false }],
    pha: clip.pha === 'khongThay' ? 'daDo' : clip.pha,
    ghiChu: clip.pha === 'khongThay' ? null : clip.ghiChu,
  };
}

/** Hộp gợi ý khi người dùng phải vẽ tay: dải dưới-phải, chỗ Gemini/Flow đặt watermark. */
export function vungGoiY(width: number, height: number): Vung {
  if (width <= 0 || height <= 0) return { x: 0, y: 0, w: CANH_TOI_THIEU_PX, h: CANH_TOI_THIEU_PX };
  const w = Math.max(CANH_TOI_THIEU_PX, Math.round(width * 0.18));
  const h = Math.max(CANH_TOI_THIEU_PX, Math.round(height * 0.07));
  return kepVung({ x: width - w - Math.round(width * 0.03), y: height - h - Math.round(height * 0.04), w, h }, width, height);
}

/** Clip có xác nhận được không — «xác nhận mà không có vùng» là một ca lỗi. */
export function xacNhanDuoc(clip: ClipWatermark): boolean {
  return clip.regions.length > 0 && (clip.pha === 'daDo' || clip.pha === 'daXacNhan');
}

/** XÁC NHẬN một clip. Clip không có vùng thì KHÔNG đổi pha (nút phải mờ, không phải im lặng). */
export function xacNhan(clip: ClipWatermark): ClipWatermark {
  return xacNhanDuoc(clip) ? { ...clip, pha: 'daXacNhan' } : clip;
}

/**
 * XÁC NHẬN TẤT CẢ — chỉ những clip ĐÃ DÒ RA VÙNG.
 *
 * Clip hỏng và clip không tìm thấy gì đứng NGUYÊN pha của chúng: «xác nhận tất cả» phải là một
 * cú bấm an toàn cho lô 20 clip, và cách duy nhất để nó an toàn là nó không bao giờ tự bịa một
 * vùng cho clip chưa có vùng nào. Trả kèm số clip bị bỏ lại để UI nói ra con số ấy.
 */
export function xacNhanTatCa(clips: readonly ClipWatermark[]): {
  clips: ClipWatermark[];
  daXacNhan: number;
  boLai: number;
} {
  let daXacNhan = 0;
  let boLai = 0;
  const ra = clips.map((c) => {
    if (xacNhanDuoc(c)) {
      daXacNhan += 1;
      return xacNhan(c);
    }
    if (c.pha !== 'chuaDo' && c.pha !== 'dangDo') boLai += 1;
    return c;
  });
  return { clips: ra, daXacNhan, boLai };
}

/** Clip nào sẽ được đưa vào hàng — ĐÚNG những clip đã xác nhận và còn vùng. */
export function clipSanSang(clips: readonly ClipWatermark[]): ClipWatermark[] {
  return clips.filter((c) => c.pha === 'daXacNhan' && c.regions.length > 0);
}

/**
 * Dựng danh sách gửi xuống `watermark_run`.
 *
 * MŨI FC-LUỒNG (29/08): mọi mục mang `staging: true` và KHÔNG mang `outputDir` — bấm CONFIRM
 * không còn ghi file vào thư mục của người dùng nữa. Bản sạch vào SÂN XEM TRƯỚC của app
 * (`san_xem_truoc` bên Rust), rồi `watermarkSwap` thay nó vào nguồn của project để xem ngay
 * trong preview; file THẬT chỉ ghi khi Đại ca bấm START_RENDER như mọi khi.
 */
export function yeuCauChay(clips: readonly ClipWatermark[]): YeuCauMuc[] {
  return clipSanSang(clips).map((c) => ({
    clipId: c.id,
    sourcePath: c.path,
    staging: true,
    regions: c.regions,
  }));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÀNG ĐỢI — MỘT REDUCER, KHÔNG PHẢI BẢY HANDLER
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Gộp MỘT sự kiện của Rust vào ảnh chụp hàng đợi.
 *
 * Vì sao là một hàm thuần chứ không phải bảy `case` nằm trong một `useEffect`: bài học §N1 —
 * máy trạng thái của một việc chạy dài phải nhận kết cục ở MỌI trạng thái nó đang đứng, và cách
 * duy nhất để kiểm điều đó là gọi thẳng hàm với từng thứ tự sự kiện có thể có. Ba luật nằm ở đây:
 *
 *   1. Event của một `clipId` KHÔNG có trong sổ thì BỎ QUA, không tự thêm hàng. Sổ chỉ mọc từ
 *      `queued` (và từ `watermark_queue_status` lúc mở lại) — một hàng mọc ra từ `progress` là
 *      một hàng không có đường ra, `sourcePath` rỗng và không nút nào với tới.
 *   2. `done`/`failed`/`cancelled` là KẾT CỤC: chúng ghi đè bất kể hàng đang ở `pending` hay
 *      `running`. Cú huỷ tới trước khi thợ kịp bốc mục là ca thật, và nó tới ở pha `pending`.
 *   3. `finished` chỉ hạ cờ `running` của CẢ HÀNG. Nó không được đụng vào một hàng nào: hàng nào
 *      chưa có kết cục lúc ấy là một hàng Rust sẽ còn phát tiếp (thợ mới), và tự tay đặt nó
 *      thành `failed` ở đây là bịa.
 */
export function gopSuKien(anh: AnhChupHangCho, ev: SuKienWatermark): AnhChupHangCho {
  const sua = (clipId: string, patch: Partial<TomTatMuc>): AnhChupHangCho => {
    let thay = false;
    const items = anh.items.map((m) => {
      if (m.clipId !== clipId) return m;
      thay = true;
      return { ...m, ...patch };
    });
    return thay ? { ...anh, items } : anh;
  };

  switch (ev.type) {
    case 'queued': {
      // Rust gửi ẢNH CHỤP CẢ HÀNG trong `queued`, không phải phần thêm — nhận nguyên nó là cách
      // duy nhất để hàng của UI và sổ của Rust không trôi khỏi nhau sau vài lô. Trạng thái
      // MODEL thì giữ: một lô mới không đổi chuyện worker đang nạp hay chưa.
      return { ...anh, items: ev.items, running: true };
    }
    case 'started':
      return sua(ev.clipId, { status: 'running', error: null, outUs: 0 });
    case 'progress':
      return sua(ev.clipId, { outUs: ev.outUs, totalUs: ev.totalUs });
    case 'done':
      return sua(ev.clipId, {
        status: 'done',
        error: null,
        outputPath: ev.outputPath,
        bytes: ev.bytes,
      });
    case 'failed':
      return sua(ev.clipId, { status: 'failed', error: ev.message });
    case 'cancelled':
      // Huỷ KHÔNG phải lỗi: xoá luôn câu lỗi cũ nếu có, để UI không vẽ một hàng vừa «đã huỷ»
      // vừa đỏ (§N4 — nút Dừng không được biến thành một cái thẻ hỏng).
      return sua(ev.clipId, { status: 'cancelled', error: null });
    case 'finished':
      return { ...anh, running: false };
    case 'modelLoading':
      return { ...anh, modelLoading: true };
    case 'modelReady':
      return { ...anh, modelLoading: false, modelLoaded: true, modelPid: ev.pid };
    case 'modelUnloaded':
      return { ...anh, modelLoading: false, modelLoaded: false, modelPid: null };
    default:
      return anh;
  }
}

/** Đếm theo trạng thái — dòng tổng của bảng hàng đợi. */
export function demTrangThai(items: readonly TomTatMuc[]): Record<TrangThaiMuc, number> {
  const d: Record<TrangThaiMuc, number> = {
    pending: 0,
    running: 0,
    done: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const m of items) d[m.status] += 1;
  return d;
}

/**
 * Phần trăm của một mục, hoặc `null` khi KHÔNG đo được.
 *
 * `totalUs = 0` là tín hiệu «không đo được thời lượng» của Rust (§I-bis mục 11 của `docs/BAY-FAST-CUT.md`). Trả `null`
 * để UI vẽ thanh KHÔNG XÁC ĐỊNH — chia cho 0 rồi khoe một phần trăm bịa là tệ hơn một thanh chạy
 * vô định.
 */
export function phanTramMuc(m: TomTatMuc): number | null {
  if (m.status === 'done') return 100;
  if (m.status !== 'running') return null;
  if (!(m.totalUs > 0)) return null;
  return Math.max(0, Math.min(100, (m.outUs / m.totalUs) * 100));
}

/** Có mục nào còn thử lại được không (thử lại mục lỗi). */
export function coTheThuLai(items: readonly TomTatMuc[]): boolean {
  return items.some((m) => m.status === 'failed' || m.status === 'cancelled');
}
