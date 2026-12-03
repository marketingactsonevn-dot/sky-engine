/**
 * EXPORT — chọn thư mục và định dạng, gửi job, rồi ĐỨNG NHÌN nó chạy trên ảnh gốc.
 *
 * ============================================================================================
 * MÀN HÌNH NÀY CHỦ YẾU LÀ NÓI CHO NGƯỜI DÙNG BIẾT PHẢI CHỜ BAO LÂU
 * ============================================================================================
 * `preview` chạy trên proxy 1600px (~100 ms). Export nạp ảnh GỐC (tới 44.8 MP) và chạy lại bộ
 * tham số ở `quality="exact"`: vài giây tới ~30 s mỗi ảnh tuỳ preset. Hàng đợi là MỘT LUỒNG
 * (`Jobs._worker`), nên tổng thời gian CỘNG TUYẾN TÍNH theo số ảnh.
 *
 * Nên màn hình không im lặng: ước tính TRƯỚC khi bấm (theo megapixel THẬT của lô), thanh tiến độ
 * theo từng ảnh, tên ảnh đang chạy, số byte đã ghi, và một câu nói thẳng rằng app vẫn đang chạy —
 * người dùng tưởng app treo rồi tắt giữa chừng là hỏng nguyên lô.
 *
 * ============================================================================================
 * BA CÁI BẪY CỦA API
 * ============================================================================================
 * 1. `params` ĐI THEO TỪNG ẢNH, không nằm trong `settings` (`render_file()` đọc
 *    `photo["params"]`). Nhét vào `settings` là xuất ảnh y hệt gốc mà KHÔNG lỗi nào được ném ra.
 * 2. `state`/`total` trong phản hồi 202 là một CUỘC ĐUA (worker thường giành job trước khi
 *    `job.public()` kịp serialize). Chỉ lấy `id`; mọi thứ còn lại để luồng sự kiện nói.
 * 3. Hàng đợi sự kiện chỉ có MỘT NGƯỜI ĐỌC (`queue.Queue.get()`): hai luồng cùng theo một job là
 *    mỗi bên nhận một nửa. File này giữ đúng MỘT `AbortController`, huỷ cái cũ trước khi mở mới.
 *
 * ============================================================================================
 * KHÔNG DÙNG `EventSource`
 * ============================================================================================
 * Service ĐÓNG stream sau khung `done`, còn `EventSource` tự kết nối lại — nó sẽ mở lại stream cho
 * một job đã xong và giữ một luồng server mãi. `lib/api.ts` đọc thân phản hồi bằng tay vì thế.
 *
 * Đường lui khi stream đứt: `GET /jobs/{id}` mỗi giây (`job.public()` đủ dựng lại thanh tiến độ),
 * và chip `POLLING` hiện lên — đã tụt xuống đường dự phòng thì phải nói ra.
 */

import React from 'react';
import { useNhipKhiHien } from '../hooks/useNhipKhiHien';
import { moNhip } from '../lib/nhipKhiHien';
import {
  AlertTriangle,
  Check,
  Flag,
  FolderOpen,
  ImageIcon,
  Info,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  Button, Card, Chip, DialogColumn, DialogColumns, DialogShell, DialogStep, Disclosure, InfoDot,
  Input, PresetCard, PresetGrid, SectionLabel, SegmentedControl,
  SettingRow, Slider, Switch, Toolbar,
} from './ui';
import { cn } from './ui/cn';
import { getLang, translate, useT } from '../lib/i18n';
import {
  cancelJob,
  createJob,
  designLayerSupported,
  engineFeatures,
  EXPORT_STAGE_LABELS,
  exportTileStage,
  health as apiHealth,
  isJobTerminal,
  streamJobEvents,
  syncJob,
  upscaleStatus,
  type DesignLayerRef,
  type JobEvent,
  type JobOutput,
  type JobSkipped,
  type JobState,
} from '../lib/api';
import { setDialogExportRunning } from '../lib/exportRunState';
import { dangChayAlbum } from '../lib/albumRunState';
import { formatBytes } from '../lib/formatBytes';
import { baseName, dirName } from '../lib/pathParts';
import { useStore } from '../store/useStore';
/* Chỉ để phân biệt MÔI TRƯỜNG (vỏ Tauri hay tab trình duyệt), không phải để đọc store: bản
   trình duyệt không lấy được đường dẫn HĐH nên ô thư mục xuất phải là ô gõ tay ở đó. */
import { isDesktop } from '../lib/pick';
import {
  buildDesignLayers,
  buildKenhDesignLayers,
  estimateBytes,
  EXPORT_LONG_EDGE,
  hasVisibleDesign,
  khungXuat,
  outputMp,
  type ExportSizeId,
  type KenhLayerRequest,
} from '../lib/designRender';
/* KHUÔN XUẤT THEO KÊNH (P2-A). Kho sống ở localStorage, hộp thoại này là NGƯỜI ĐỌC/GHI DUY
   NHẤT của nó — không qua store, đúng lệ «màn hình này không đọc store» (ngoại lệ design đã
   có sẵn ở dưới, và nó là ngoại lệ duy nhất). */
import {
  NGUONG_CANH_BAO_FILE,
  canhDaiChay,
  gopWatermark,
  kenhCuaKhuon,
  khoKenh,
  luuKhuonDaChon,
  taiKhuonDaChon,
  taiKhuonXuat,
  tenTiLe,
  timKhuon,
  luuKhuonXuat,
  type Kenh,
  type KhoKhuonXuat,
} from '../lib/khuonXuat';
import { KhuonXuatDialog } from './KhuonXuatDialog';
/* CHỈ KIỂU, không giá trị — lệ «màn hình này không đọc store» giữ nguyên: mục job collage do
   người gọi (App) dựng sẵn và trao vào qua `ExportPhoto.collage`. */
import type { CollageJobItem } from '../lib/collage';
/* Cùng lệ với collage: payload canvas do người gọi dựng từ `canvasJobPayload`, ở đây chỉ kiểu. */
import type { CanvasJobPayload } from '../lib/canvasJob';
/* Ba kiểu dùng chung với store/exportPrefs — một bộ chuỗi, ba nơi đọc. */
import type { ExifOut, ExportFormat, JpegChroma, LamNetXuat } from '../lib/types';
import { useDesignStore } from '../store/useDesignStore';
import {
  DEFAULT_NAME_TEMPLATE,
  NAME_TOKENS,
  loadCustomer,
  loadLastTemplate,
  loadSavedTemplates,
  removeTemplate,
  renderTemplate,
  saveTemplate,
  stemOf,
  storeCustomer,
  storeLastTemplate,
  templateTail,
  type SavedTemplate,
} from '../lib/exportName';

/* ================================================================================================
 * PROPS
 *
 * Lô ảnh do người gọi quyết định (người dùng đổi qua bộ chọn phạm vi `ExportScope`). Màn hình
 * này không đọc store, nên chạy được trước khi store tồn tại và không tranh chấp với ai. Nó chỉ
 * báo ra ngoài tiến độ, để nút Export trên header vẽ được thanh nhỏ của mình.
 * ============================================================================================== */

export interface ExportPhoto {
  id: string;
  path: string;
  name?: string;
  /** Megapixel của ảnh GỐC. Có thì tính được tổng khối lượng công việc; không có thì bỏ qua. */
  mp?: number;
  /**
   * Preset của RIÊNG ảnh này — cùng tài liệu mà `POST /preview` nhận.
   *
   * Kiểu là `object` chứ KHÔNG phải `Record<string, unknown>`, và đó là chủ đích: `RetouchParams`
   * là một interface có trường cụ thể, mà một interface không có index signature thì TypeScript
   * từ chối gán vào `Record<string, unknown>`. Để kiểu chặt hơn ở đây là bắt MỌI người gọi phải
   * ép kiểu — và một chỗ ép kiểu trong mỗi màn hình thì sớm muộn cũng có một chỗ ép sai.
   */
  params?: object;
  /**
   * COLLAGE: HÀM dựng mục job `{collage:{…}}` cho tài liệu này — có mặt = đây là một collage,
   * `path` rỗng và KHÔNG được gửi như ảnh file.
   *
   * Là HÀM vì hai thứ chỉ biết ở LÚC BẤM Xuất: `quality` ('full' khi Chất lượng gốc, 'canvas' cho
   * khổ khác) và params MỚI NHẤT của từng ảnh thành viên. `null` = collage chưa ô nào có ảnh → bỏ
   * khỏi lô. Người gọi (App) đóng gói mọi truy cập store vào trong hàm này.
   *
   * Kết quả mang `w/h` — khổ FILE sẽ ra — cho hai việc: dựng lớp design ở ĐÚNG khổ đó (không thì
   * logo mờ hơn ảnh), và NÓI RA con số ấy dưới ô «Khổ ảnh».
   */
  collage?: (quality: 'canvas' | 'full') => CollageJobItem | null;
  /**
   * CANVAS «Tạo mới từ đầu»: payload `{canvas:{w,h,background}}` dựng sẵn từ `canvasJobPayload` —
   * CÓ MẶT (kể cả `null`) = tài liệu canvas, `path` rỗng, KHÔNG gửi như ảnh file. `null` = spec
   * hỏng/nền không map nổi → bỏ khỏi lô, cùng số phận collage rỗng.
   *
   * GIÁ TRỊ chứ không HÀM như `collage`: khổ + nền nằm nguyên trong spec, không đổi trong lúc hộp
   * mở. Gate cờ 'canvas' của engine vẫn là việc của màn hình này (hỏi `/health` TƯƠI lúc bấm).
   */
  canvas?: CanvasJobPayload | null;
}

export interface ExportSettings {
  /**
   * `'tiff'` = TIFF 16-bit (EN-08) — chỉ hiện khi engine công bố cờ 'tiff16'; engine quy
   * «tiff» → đuôi `.tif` nên bản xem trước tên file dùng `fileExt()` chứ không dán thẳng.
   */
  format: ExportFormat;
  /** Chỉ dùng cho JPG — `cv2.IMWRITE_JPEG_QUALITY`. */
  quality: number;
  /**
   * Chroma JPEG (EN-07): `'444'` in ấn · `'420'` nhẹ file · vắng = engine tự chọn theo quality
   * (≥ 90 → 4:4:4). Công tắc chỉ hiện khi engine có cờ 'jpegChroma'.
   */
  jpegChroma?: JpegChroma;
  /**
   * Mức EXIF của ĐƯỜNG MỘT KÊNH — xem `ExifOut` ở `lib/types.ts`. Mặc định `'copy'`. Đường KHUÔN
   * NHIỀU KÊNH không đọc trường này (mức là của từng kênh, `Kenh.exifOut`). Công tắc chỉ hiện khi
   * engine có cờ 'exifOut'.
   */
  exifOut?: ExifOut;
  /**
   * Đuôi thêm vào sau tên gốc — thứ ĐI DÂY tới `settings.suffix` của engine.
   *
   * GIÁ TRỊ DẪN XUẤT, không phải ô người dùng gõ: nguồn sự thật là `nameTemplate`, và cả hai đường
   * xuất tự tính đuôi tại LÚC GỬI JOB (`start()` ở đây, `startExport` ở `useStore`). Trường này
   * chỉ còn là giá trị khởi tạo store dựng từ khuôn đã lưu — KHÔNG ghi ngược theo từng phím (mỗi
   * lần ghi là một lượt vẽ lại cả cây App).
   */
  suffix: string;
  /**
   * KHUÔN TÊN FILE — `{name}_{customer}_{date}`… Xem `lib/exportName.ts` để biết token nào chạy
   * được với engine hôm nay và token nào còn chờ engine.
   *
   * Optional: bản sinh đôi `ExportSettings` trong `lib/types.ts` chưa có trường này. Vắng ⇒ khuôn
   * đã lưu ở localStorage, rồi `DEFAULT_NAME_TEMPLATE` (= hành vi `_retouched`, trùng bit).
   */
  nameTemplate?: string;
  /** Tên khách cho token `{customer}`. Rỗng thì token đó biến mất khỏi tên file. */
  customer?: string;
  /**
   * "Include design" — ON BY DEFAULT. Off ⇒ a clean photo, no layer built, no cost.
   *
   * Optional vì `ExportSettings` còn một bản sinh đôi trong `lib/types.ts` mà store dùng; để bắt
   * buộc ở đây là App không truyền nổi `s.exportSettings` vào nữa. `?? true` ở mọi chỗ đọc.
   */
  withDesign?: boolean;
  /**
   * Khổ ảnh xuất. `'medium'` (2560) là mặc định — file giao không cần nặng; `'full'` giữ khổ gốc.
   */
  size?: ExportSizeId;
  /**
   * Nút «Nhanh»: chạy pipeline THẲNG ở khổ vừa thay vì chạy khổ gốc rồi thu nhỏ — 10–21× nhanh
   * hơn, khác biệt dưới ngưỡng mắt thấy (ma trận 4 nhóm × 4 ảnh phải đạt mean ≤ 1/255 · p99 ≤
   * 4/255). Chỉ có nghĩa khi `size` khác `'full'` — khổ gốc luôn đi đường đầy đủ.
   */
  fast?: boolean;
  /**
   * PHÓNG TO BẰNG AI (Real-ESRGAN) — `2` | `4`; vắng = không phóng to.
   *
   * CHẠY SAU `size`, KHÔNG THAY NÓ: «Khổ ảnh» chọn khổ engine THU VỀ, «Phóng to» nhân khổ ấy lên
   * («Vừa 2560 + ×4» ra 10 240 px). Dòng chữ dưới hàng nói ra khổ cuối cùng bằng số.
   *
   * Optional vì `ExportSettings` có bản sinh đôi ở `lib/types.ts`; `?? null` ở mọi chỗ đọc.
   */
  upscale?: 2 | 4;
  /**
   * LÀM NÉT ĐẦU RA (HM-RT-03) — `'tat'` | `'web'` | `'in'`; vắng = `'tat'`. Nghĩa + số đo ở
   * `LamNetXuat` (`lib/types.ts`). Chỉ là thiết lập của ĐƯỜNG MỘT KÊNH: lô chạy khuôn thì mức là
   * của từng kênh (`Kenh.lamNetXuat`) — cùng khuôn với `exifOut`. Hàng chỉ mọc khi engine có cờ
   * 'lamNetXuat'.
   */
  lamNetXuat?: LamNetXuat;
}

/**
 * PHẠM VI LÔ XUẤT. Danh sách `photos` vẫn do NGƯỜI GỌI dựng — màn hình này không đọc store — nên
 * bộ chọn phạm vi chỉ là ba nút báo ngược ra ngoài; ai truyền đủ bộ ba
 * `scope`/`onScopeChange`/`scopeCounts` thì hàng chọn mới hiện.
 */
export type ExportScope = 'current' | 'selected' | 'edited';

/** Cái người gọi cần để vẽ tiến độ ở chỗ khác (nút Export trên header). */
export interface ExportProgress {
  id: string;
  state: JobState;
  done: number;
  total: number;
  transport: 'sse' | 'poll';
  /** Tiến độ 0..1 của ảnh ĐANG chạy (khung SSE `tick`) — người vẽ ngoài cộng vào `done` theo
   *  cùng công thức thanh trong hộp: (done + frac)/total. Optional. */
  frac?: number;
  /** Id bước đang chạy — nhãn Việt tra `EXPORT_STAGE_LABELS` bên `lib/api.ts`. */
  stage?: string | null;
  /**
   * SỐ FILE đã ghi (P2-A) — khác `done`, thứ đếm ẢNH. Với khuôn 5 kênh, một ảnh xong là năm
   * file; badge % trên Header vẫn vẽ theo ảnh (đơn vị công việc thật) nhưng nay nói được cả
   * con số mà người dùng đếm trong Finder. Optional: người gọi cũ không phải biết tới nó.
   */
  soFile?: number;
}

export interface ExportDialogProps {
  open: boolean;
  /**
   * Đóng hộp thoại. KHÔNG huỷ job đang chạy — nút `Hide` cũng đi qua đây.
   *
   * NGƯỜI GỌI PHẢI GIỮ COMPONENT NÀY MOUNTED và chỉ bật/tắt `open`. Unmount nó giữa chừng là
   * huỷ luồng sự kiện: job vẫn chạy tiếp trên server, nhưng UI mất dấu và người dùng không còn
   * biết bao giờ xong.
   */
  onClose: () => void;
  photos: readonly ExportPhoto[];
  /** `null` = engine ghi ra ~/Desktop. Phải NÓI RA bằng chữ, không để trống. */
  outputDir?: string | null;
  /** Mở hộp thoại chọn thư mục của hệ điều hành — việc của vỏ Tauri, không phải của webview.
   *  Chỉ truyền ở bản desktop; vắng mặt thì nút «Chọn…» không hiện. */
  onChooseOutputDir?: () => void;
  /** Đổi thư mục xuất từ TRONG hộp thoại: ô gõ tay của bản trình duyệt, và nút × về mặc định
   *  (`null`) ở cả hai bản. Vắng mặt thì cả hai đường đó biến mất, chỉ còn dòng chữ. */
  onOutputDirChange?: (dir: string | null) => void;
  /** Bộ ba phạm vi lô — xem `ExportScope`. Truyền thiếu một cái là hàng chọn không hiện. */
  scope?: ExportScope;
  onScopeChange?: (scope: ExportScope) => void;
  scopeCounts?: Record<ExportScope, number>;
  /**
   * ẢNH ĐẠI DIỆN CỦA TỪNG PHẠM VI — objectURL của `/thumb`, tức ĐÚNG tấm dải phim đang bày.
   *
   * Đi qua PROP vì hộp thoại chỉ cầm `photos` của phạm vi ĐANG chọn, còn `ExportPhoto` mang `path`
   * chứ không mang URL; người gọi đã cầm `photoMap` với `thumbUrl` — không thêm lượt tải nào.
   *
   * VẮNG = KHÔNG CÓ ẢNH, VÀ Ô PHẢI NÓI THẬT THẾ: sân chìm + biểu tượng ảnh mờ, KHÔNG khung ảnh giả.
   * Mảng rỗng cũng vậy — dải phim chưa lấp xong thumb là chuyện thường ở lô vừa mở.
   */
  scopeThumbs?: Partial<Record<ExportScope, readonly string[]>>;

  /**
   * «CHỈ XUẤT ẢNH GIỮ» — một CÔNG TẮC LỌC ĐÈ LÊN phạm vi, không phải phạm vi thứ tư.
   *
   * Phạm vi trả lời «lấy ảnh từ đâu», cờ giữ trả lời «trong đó bỏ ai ra» — gộp làm một thì mất
   * đúng cái cần nhất sau một buổi cull: «mọi ảnh ĐÃ SỬA mà còn giữ».
   *
   * PHÉP LỌC CHẠY Ở NGƯỜI GỌI (`ExportDialogHost`): `photos` truyền vào ĐÃ lọc. Ba prop dưới chỉ là
   * công tắc + hai con số: `keptCount`/`keptTotal` = số GIỮ trong phạm vi / tổng TRƯỚC khi lọc —
   * phải in cả hai, «12» một mình không nói được đã bỏ ra bao nhiêu tấm.
   */
  keptOnly?: boolean;
  onKeptOnlyChange?: (v: boolean) => void;
  keptCount?: number;
  keptTotal?: number;
  settings?: ExportSettings;
  onSettingsChange?: (settings: ExportSettings) => void;
  onProgress?: (progress: ExportProgress | null) => void;
  /** Mở thư mục kết quả trong Finder. Không truyền thì nút không hiện. */
  onRevealPath?: (path: string) => void;
  /** Gọi ngay khi có `id`. NGƯỜI GỌI PHẢI `cancelPreview()` ở đây — xem chú thích dưới. */
  onJobStarted?: (id: string) => void;

  /* ── BUỔI CHỤP — hai prop OPTIONAL (khai ở đây, `App.tsx` truyền); không có buổi chụp thì hộp
     chạy như thường. */

  /**
   * Gợi ý từ BUỔI CHỤP đang mở. Màn hình này vẫn KHÔNG đọc store (bất biến cũ) — App đóng gói
   * mọi truy cập store vào đúng object này.
   *
   * NGƯỜI GỌI PHẢI BỌC TRONG `React.useMemo`: một object literal mới mỗi lần render là phá
   * `React.memo` của `ExportDialogHost`, tức cả hộp thoại vẽ lại theo từng ký tự gõ ở nơi khác.
   */
  goiYBuoi?: {
    tenKhach?: string;
    ngayChup?: string;
    khuonXuatId?: string | null;
    thuMucGoc?: string | null;
  };
  /** Người dùng đổi khuôn TRONG hộp thoại ⇒ buổi nhớ lại. Vắng = không nhớ, chỉ máy nhớ. */
  onKhuonXuatIdChange?: (id: string | null) => void;
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  format: 'jpg',
  quality: 95, // mặc định của service; đổi ở đây là đổi khác engine
  suffix: '_retouched',
  withDesign: true,
  size: 'medium',
  fast: true, // 03/08 — «Nhanh» bật mặc định cho khổ có đích; khổ gốc luôn đi đường đầy đủ
};

/* ================================================================================================
 * SỐ ĐO, KHÔNG PHẢI ƯỚC ĐOÁN
 * ============================================================================================== */

/**
 * Giây MỖI MEGAPIXEL, quy từ bản đo trên ảnh gốc 5464×8192 (44.8 MP): preset nhẹ 5,9–8,2 s,
 * preset bật đủ tầng 32–34 s → 0.18–0.76 s/MP. (Bản đo gốc không còn bản tra — đây là bản duy nhất.)
 *
 * NHÂN VỚI MP THẬT CỦA LÔ chứ không phát một khoảng cứng: con số đo trên ảnh 44.8 MP là lời doạ
 * với lô 12 MP của người khác, và một ước tính sai dạy người dùng bỏ qua mọi ước tính về sau. Vẫn
 * HIỆN RA như một KHOẢNG: mỗi tầng bật thêm là một lần nhân, không phải một hằng số cộng.
 */
const SECONDS_PER_MP_LOW = 0.18;
const SECONDS_PER_MP_HIGH = 0.76;
/**
 * Đường lui khi lô THIẾU meta megapixel (ảnh chưa qua `/analyze`): khoảng đo nguyên con trên
 * ảnh demo 44.8 MP. Thà một khoảng rộng thành thật còn hơn một con số bịa từ megapixel không có.
 */
const SECONDS_PER_PHOTO_LOW = 8;
const SECONDS_PER_PHOTO_HIGH = 34;

/**
 * Bọc `isJobTerminal` của `lib/api` để phần thân màn hình đọc vẫn như cũ (`TERMINAL.has(…)`).
 * Danh sách ba trạng thái nay chỉ còn MỘT bản trong toàn app — xem chú thích ở `isJobTerminal`.
 */
const TERMINAL = { has: (state: JobState | null | undefined) => isJobTerminal(state) };

/**
 * Nhịp ĐỐI CHIẾU với engine trong lúc luồng SSE vẫn đang sống (ms).
 *
 * KHÔNG PHẢI TIMEOUT: nó HỎI `GET /jobs/{id}` rồi áp đúng câu trả lời. Phải có vì engine bản cũ
 * KHÔNG đóng socket SSE sau khung `done` — `streamJobEvents` không bao giờ resolve, và một khung
 * `done` mất là kẹt vĩnh viễn. App phải chạy được với ENGINE CŨ trên máy người dùng.
 *
 * 1 giây: đúng nhịp đường poll dự phòng, nên khi SSE chết thật chỉ đổi cái NHÃN, không đổi nhịp.
 */
const RECONCILE_MS = 1000;
/** Nhịp CÙNG vòng ấy lúc cửa sổ BỊ CHE (§A-13) — giãn, không ngủ; lý do ở chỗ `moNhip`. */
const RECONCILE_CHE_MS = 15_000;

/* ================================================================================================
 * HAI HELPER TRÌNH BÀY, CỐ Ý ĐỂ CỤC BỘ
 *
 * `Callout` và `ProgressBar` của FastCut chưa được port sang `components/ui/`. Chúng sống cục bộ
 * ở đây, KHÔNG có màu / cỡ chữ / bo góc tự chế — tất cả là token. Khi màn hình thứ ba cần đến
 * chúng, port `ui/Callout.tsx` và `ui/ProgressBar.tsx` từ FastCut nguyên văn rồi xoá hai cái này.
 * ============================================================================================== */

type CalloutTone = 'neutral' | 'warn' | 'error';

/** Mỗi trạng thái một glyph riêng — màu sắc không bao giờ là thông tin duy nhất. */
const CALLOUT_TONES: Record<CalloutTone, { box: string; glyph: React.ReactNode }> = {
  neutral: { box: 'bg-sunken text-ink-soft', glyph: <Info /> },
  warn: { box: 'bg-warn-tint text-warn-ink', glyph: <AlertTriangle /> },
  error: { box: 'bg-danger-tint text-danger', glyph: <XCircle /> },
};

function Callout({
  tone = 'neutral',
  children,
  className,
  title,
}: {
  tone?: CalloutTone;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  const spec = CALLOUT_TONES[tone];
  return (
    <div title={title} className={cn('flex gap-2 rounded-control p-3', spec.box, className)}>
      <span className="mt-0.5 inline-flex shrink-0 [&>svg]:size-4" aria-hidden="true">
        {spec.glyph}
      </span>
      <div className="min-w-0 text-caption">{children}</div>
    </div>
  );
}

/**
 * Thanh tiến độ.
 *
 * `bg-brand` là một trong rất ít chỗ màu thương hiệu được dùng ngoài nút chính: đây là thứ duy
 * nhất trên màn hình đang chuyển động, và nó phải bắt được mắt từ bên kia phòng.
 */
function ProgressBar({ value, className }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-control bg-sunken', className)}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-control bg-brand transition-[width] duration-300"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/**
 * NHÃN NGƯỜI của năm token đặt tên. Chip trong hộp Xuất in nhãn này; mã token thật chỉ còn ở
 * `title` («Chèn {name}») và trong ô khuôn. Khoá là chuỗi nguồn, dịch ở chỗ vẽ bằng `t()`. Bảng
 * đóng theo `NAME_TOKENS` — thêm token ở `lib/exportName.ts` mà quên ở đây là lỗi kiểu, không im.
 */
const NHAN_TOKEN: Record<(typeof NAME_TOKENS)[number], string> = {
  '{name}': 'Original name',
  '{customer}': 'Customer name',
  '{date}': 'Date',
  '{time}': 'Time',
  '{seq}': 'Sequence number',
};

/* ================================================================================================
 * CÂY THƯ MỤC XEM TRƯỚC CỦA MỘT KHUÔN (P2-A)
 *
 * Đây là câu trả lời cho câu hỏi duy nhất người dùng có khi bấm một khuôn: «bấm Xuất thì trên
 * đĩa mọc ra cái gì». Một danh sách tên kênh không trả lời được câu đó — thư mục nào, khổ nào,
 * bao nhiêu file, nặng bao nhiêu mới trả lời được, và cả bốn phải đứng CÙNG một chỗ.
 * ============================================================================================== */

function BangKenh({
  rows,
  soAnh,
  tongFile,
}: {
  rows: ReadonlyArray<{
    kenh: Kenh;
    kho: { w: number; h: number } | null;
    mp: number | null;
    bytes: number | null;
  }>;
  soAnh: number;
  tongFile: number;
}) {
  const t = useT();
  /* Gốc cây là Ô THƯ MỤC ngay trên: bảng này treo dưới ô «Lưu vào» nên không in lại đường dẫn —
     các dòng «└» hang thẳng từ ô ấy xuống. */
  return (
    <div className="flex flex-col gap-0.5">
      {rows.map(({ kenh, kho, mp, bytes }) => {
        const thuMuc = kenh.thuMucCon || t('(export folder itself)');
        const ta = [
          kenh.ten,
          kho ? `${kho.w}×${kho.h}` : kenh.canhDai !== null ? `${kenh.canhDai} px` : t('original resolution'),
          kenh.tiLe !== null ? t(tenTiLe(kenh.tiLe)) : null,
          kenh.dinhDang === 'jpg' ? `JPG ${kenh.chatLuong}` : kenh.dinhDang.toUpperCase(),
          mp !== null ? `≈${mp.toFixed(1)} MP` : null,
          bytes !== null ? `≈${formatBytes(bytes)}` : null,
          hasVisibleDesign(kenh.watermark) ? t('watermark') : null,
          /* MỨC EXIF ĐỨNG NGAY TRÊN DÒNG CỦA CHÍNH KÊNH: nó là khác biệt THẬT giữa hai file trong
             cùng lô («Web» không mang seri máy, «In 30×45» thì có). `copy` không in chữ gì — một
             nhãn trên MỌI dòng thì không còn là thông tin. */
          kenh.exifOut === 'sach' ? t('no camera info') : kenh.exifOut === 'strip' ? t('no metadata') : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          /* `title` = TRỌN dòng: ở 1024×700 cột thẻ trái hẹp hơn dòng kênh, `truncate` cắt mất ĐUÔI
             («≈499 KB · kèm watermark · không thông tin máy ảnh») — đúng ba khác biệt khối này sinh
             ra để nói. `title` chứ không xuống dòng: hộp đã chạm trần `max-h-dialog`, wrap là cộng
             thêm ~90px vào cột đang tràn. Cổng canh: `node scripts/retouch/chrome/chay-do-xuat.mjs`
             (vế `catCam`). */
          <p key={kenh.id} title={`└ ${thuMuc}  ${ta}`} className="truncate text-mono-sm text-ink-soft">
            {'└ '}
            <span className="text-ink">{thuMuc}</span>
            {'  '}
            {ta}
          </p>
        );
      })}
      {/* HAI CON SỐ, luôn luôn — «300 ảnh» và «1 500 file» là hai chuyện khác nhau, và người
          dùng đếm file trong Finder chứ không đếm ảnh. */}
      <p className="text-caption text-ink-soft">
        {t('{photos} photos × {channels} channels = {files} files', {
          photos: soAnh,
          channels: rows.length,
          files: tongFile,
        })}
      </p>
    </div>
  );
}

/* ================================================================================================
 * Ô PHẠM VI CÓ ẢNH THẬT — «lô này là những tấm NÀO», trả lời bằng một tấm ảnh chứ bằng một con số
 * ================================================================================================
 * Dựng trên `PresetCard size="photo"` (82px — xem khối «DÁNG `photo`» ở đầu `ui/PresetCard.tsx`):
 * `card` (104px, sân hình 44px) và `PresetTile labelBelow` (100px, ô chữ hai dòng) đều quá cao
 * cho hộp Xuất ở 1024×700 (§Q13). Còn ở đây đúng MỘT việc của người gọi: cờ ảnh vỡ của
 * `objectURL` — chỉ nơi này biết url của mình vừa bị thu hồi hay chưa.
 *
 * BA TRẠNG THÁI, KHÔNG TRẠNG THÁI NÀO ĐƯỢC VẼ GIẢ:
 *   có ảnh + có thumb   →  chính tấm ảnh, `object-cover`, phủ kín sân.
 *   có ảnh, chưa có thumb (dải phim còn đang lấp, hoặc `/thumb` hỏng) → sân chìm + biểu tượng ảnh
 *                          mờ. KHÔNG khung giả, không ô caro giả vờ là một tấm ảnh.
 *   0 ảnh               →  ô TẮT (`disabled`), `title` nói vì sao — luật «không nút giả».
 * `onError` hạ tấm ảnh xuống khi objectURL đã bị thu hồi (ảnh vừa bị gỡ khỏi thư viện trong lúc
 * hộp đang mở): rơi về đúng trạng thái «chưa có thumb», không phải một ô vỡ hình.
 * ============================================================================================== */

function ThePhamVi({
  label, n, thumb, selected, disabled, title, onClick,
}: {
  label: string;
  n: number;
  thumb: string | undefined;
  selected: boolean;
  disabled: boolean;
  title: string;
  onClick: () => void;
}): React.ReactElement {
  const [vo, setVo] = React.useState(false);
  /* Ảnh đổi thì cho tấm mới một cơ hội nữa — cờ vỡ là của MỘT url, không phải của ô. */
  React.useEffect(() => { setVo(false); }, [thumb]);
  return (
    <PresetCard
      size="photo"
      radio                                 /* → role="radio" + aria-checked, đúng như bản gõ tay */
      glyph={<ImageIcon />}                 /* biểu tượng DỰ PHÒNG, chỉ lộ ra khi chưa có thumb */
      label={label}
      value={n}
      title={title}                         /* luôn truyền: không để primitive rơi về mặc định = label */
      selected={selected}
      disabled={disabled}                   /* ô 0 ảnh: MỜ, KHOÁ, vắng khỏi vòng Tab — luật 2.6 */
      onClick={onClick}
    >
      {thumb !== undefined && !vo ? (
        /* `alt=""`: cả ô đã có tên qua nhãn ngay dưới + `title`; một alt nữa là đọc hai lần.
           `onError` hạ tấm ảnh xuống khi objectURL đã bị thu hồi (ảnh vừa bị gỡ khỏi thư viện
           trong lúc hộp đang mở): rơi về đúng trạng thái «chưa có thumb», không phải ô vỡ hình. */
        <img
          src={thumb}
          alt=""
          onError={() => setVo(true)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
    </PresetCard>
  );
}

/* ================================================================================================
 * ĐỊNH DẠNG CHỮ
 * ============================================================================================== */

/**
 * Đuôi file THẬT engine sẽ ghi cho một định dạng — `'tiff'` ra `.tif` (render_file quy về
 * «tif», đuôi 3 ký tự như Photoshop). Bản xem trước tên file phải nói đúng cái sẽ nằm trên đĩa.
 */
function fileExt(format: ExportFormat): string {
  return format === 'tiff' ? 'tif' : format;
}

function formatSeconds(total: number): string {
  const seconds = Math.max(0, Math.round(total));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

// Bản thập phân 1000 dùng chung (`lib/formatBytes`) — Retouch và Download in cùng một con số,
// khớp Finder.

/* `sanitizeSuffix` từng sống ở đây. Nó dời sang `lib/exportName.sanitizeFileName` cùng lúc ô
   "Hậu tố" nhường chỗ cho KHUÔN TÊN FILE (H4): giờ mọi tên đi qua `renderTemplate`, và
   `renderTemplate` lọc ký tự cấm ở đầu ra — một chỗ lọc thay vì hai, và chỗ đó là chỗ biết ĐẦY
   ĐỦ tên file sắp ghi, không chỉ biết một mảnh đuôi. Lý do lọc thì không đổi: `cv2.imwrite` gặp
   một dấu `/` trong tên sẽ ghi sang thư mục khác chứ không từ chối. */

/* ================================================================================================
 * TRẠNG THÁI JOB — cục bộ trong màn hình này
 * ============================================================================================== */

interface LocalJob {
  id: string;
  state: JobState;
  done: number;
  total: number;
  error: string | null;
  outputs: JobOutput[];
  /** Ảnh hỏng bị BỎ QUA — job vẫn `done`, nhưng danh sách này phải lên màn hình. */
  skipped: JobSkipped[];
  /**
   * SỐ FILE và SỐ BYTE đã ghi — đếm RIÊNG, không suy ra từ `outputs.length`: với lô nhiều kênh,
   * `GET /jobs/{id}` chỉ trả 50 entry CUỐI (`Job.outputsTruncated`), bộ đếm theo `outputs.length`
   * sẽ đứng ở 50 trong khi đĩa đã có 1 200 file. Lô một kênh thì hai cách đếm trùng nhau.
   */
  soFile: number;
  byteDaGhi: number;
  /**
   * Tiến độ 0..1 của RIÊNG ảnh đang chạy — khung SSE `phase:"tick"`. Thanh tổng = (done + skipped
   * + frac)/total. Đường poll KHÔNG mang frac — nó đứng yên ở khung cuối và chỉ về 0 khi `done`
   * nhích (thanh không bao giờ chạy lùi). Cùng luật với bản store — hai thanh một công thức.
   */
  frac: number;
  /** Bước đang chạy trong ảnh (id engine, ví dụ `load`/`faces`) — nhãn Việt tra `EXPORT_STAGE_LABELS`. */
  stage: string | null;
  currentPath: string | null;
  startedAt: number;
  transport: 'sse' | 'poll';
}

/**
 * THOÁT KẸT «EXPORTING» — bản sao cơ chế của `useStore.startExport`, cố ý giống hệt: MỘT lần poll
 * trượt không giết job (engine đang nghiền ảnh 45 MP thì lỡ nhịp là thường), nhưng trượt LIÊN TIẾP
 * đủ ngưỡng (~5 giây không một câu trả lời) thì job phải về trạng thái cuối để người dùng thoát ra.
 */
const POLL_MISS_LIMIT = 5;

export function ExportDialog({
  open,
  onClose,
  photos,
  outputDir = null,
  onChooseOutputDir,
  onOutputDirChange,
  scope,
  onScopeChange,
  scopeCounts,
  scopeThumbs,
  keptOnly = false,
  onKeptOnlyChange,
  keptCount = 0,
  keptTotal = 0,
  settings,
  onSettingsChange,
  onProgress,
  onRevealPath,
  onJobStarted,
  goiYBuoi,
  onKhuonXuatIdChange,
}: ExportDialogProps) {
  const t = useT();

  /* Cài đặt: nhận điều khiển từ ngoài nếu người gọi truyền `settings`, ngược lại tự giữ. */
  const [ownSettings, setOwnSettings] = React.useState<ExportSettings>(DEFAULT_EXPORT_SETTINGS);
  const active = settings ?? ownSettings;

  const patchSettings = (patch: Partial<ExportSettings>) => {
    const next = { ...active, ...patch };
    setOwnSettings(next);
    onSettingsChange?.(next);
  };
  /* Bản mới nhất cho các effect/callback chạy SAU một lượt await (dò `/health`): closure lúc
     mount giữ `active`/`patchSettings` cũ — đọc qua ref thì không rơi về thiết lập đã đổi. */
  const activeRef = React.useRef(active);
  activeRef.current = active;
  const patchSettingsRef = React.useRef(patchSettings);
  patchSettingsRef.current = patchSettings;

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     KHUÔN TÊN FILE — H4
     ══════════════════════════════════════════════════════════════════════════════════════════ */

  const template = active.nameTemplate ?? DEFAULT_NAME_TEMPLATE;
  const customer = active.customer ?? '';
  const [saved, setSaved] = React.useState<SavedTemplate[]>(() => loadSavedTemplates());

  /* NẠP KHUÔN ĐÃ LƯU KHI MỞ, chỉ khi cài đặt chưa mang khuôn nào — "lưu khuôn để lô sau dùng
     lại" (H4) nghĩa là mở app ngày hôm sau đã có sẵn nó, chứ không phải phải bấm lại một chip. */
  const loadedRef = React.useRef(false);
  React.useEffect(() => {
    if (!open || loadedRef.current) return;
    loadedRef.current = true;
    if (active.nameTemplate === undefined) {
      patchSettings({ nameTemplate: loadLastTemplate(), customer: loadCustomer() });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy ở lần mở đầu tiên
  }, [open]);

  /* MỐC THỜI GIAN CỦA CẢ LÔ, chốt một lần mỗi lần mở hộp thoại. Gọi `new Date()` ngay trong lúc
     render là bản xem trước đổi số mỗi lượt vẽ lại, và một lô chạy qua nửa đêm sẽ có ảnh mang
     ngày hôm trước lẫn ảnh mang ngày hôm sau. */
  const [batchAt, setBatchAt] = React.useState<Date>(() => new Date());
  React.useEffect(() => {
    if (open) setBatchAt(new Date());
  }, [open]);

  /* Đuôi mà một engine CHỈ-BIẾT-HẬU-TỐ đặt được, hoặc `null` — xem `templateTail`. `null` chỉ
     còn là hàng rào khi engine đang chạy KHÔNG công bố cờ 'outName' (xem `outNameOk` ngay dưới);
     engine có cờ tự đặt tên theo từng ảnh nên mọi khuôn đều hợp lệ và `tail` chỉ là suffix dự
     phòng. */
  const tail = React.useMemo(
    () => templateTail(template, { customer, at: batchAt }),
    [template, customer, batchAt],
  );

  /* Engine đang chạy có đọc `photo["outName"]` không — cờ 'outName' trong `/health.features`.
     Dò MỖI LẦN MỞ chứ không đọc một bản health nào cache sẵn: engine có thể vừa được thay bản
     dưới chân app (bản cũ ⇄ bản mới). Mặc định `false` = rào ĐÓNG: thà bắt sửa khuôn oan một
     nhịp trong lúc dò còn hơn gửi một khuôn vượt-hậu-tố tới engine cũ đang bỏ qua outName —
     lô xuất ra sẽ mang tên khác hẳn bản xem trước. */
  const [outNameOk, setOutNameOk] = React.useState(false);
  /* Cùng một lượt dò cho hai cờ: 'tiff16' (engine ghi được TIFF 16-bit — vắng thì GIẤU lựa chọn
     TIFF và rơi về JPG nếu prefs nhớ «tiff») và 'jpegChroma' (engine đọc `settings.jpegChroma` —
     vắng thì chỉ một dòng ghi chú; hứa một công tắc engine bỏ qua là nói dối). */
  const [tiff16Ok, setTiff16Ok] = React.useState(false);
  const [jpegChromaOk, setJpegChromaOk] = React.useState(false);
  /* Cờ 'kenhXuat' (P2-A): engine đọc `settings.kenh[]`. Vắng cờ ⇒ GIẤU HẲN dải chọn khuôn —
     engine cũ bỏ qua trường lạ và sẽ ghi đúng MỘT file mỗi ảnh theo settings cấp lô, tức giao
     thiếu bốn kênh trong im lặng. Đó là cái tệ nhất trong ba lựa chọn (giấu · hiện mà chặn ·
     hiện mà cho chạy), nên rào ĐÓNG khi thiếu cờ, cùng lệ với 'outName'. */
  const [kenhXuatOk, setKenhXuatOk] = React.useState(false);
  /* Cờ 'exifOut': engine đọc `settings.exifOut` + `settings.kenh[i].exifOut`. Vắng cờ ⇒ GIẤU công
     tắc và nói MỘT CÂU rằng lô vẫn chở thông tin máy ảnh — không chặn xuất (lô không hỏng, chỉ kém
     sạch), nhưng cũng không im để người dùng tin nhầm rằng đã sạch. */
  const [exifOutOk, setExifOutOk] = React.useState(false);
  /* Cờ 'upscale': engine đọc `settings.upscale`. Vắng cờ ⇒ GIẤU hàng «Phóng to» — engine cũ bỏ
     qua trường lạ và giao bộ ảnh khổ cũ TRONG IM LẶNG. */
  const [upscaleOk, setUpscaleOk] = React.useState(false);
  /* Cờ 'lamNetXuat' (HM-RT-03): engine đọc `settings.lamNetXuat` + `kenh[i].lamNetXuat`.
     Vắng cờ ⇒ GIẤU hàng «Làm nét đầu ra» — engine cũ bỏ qua trường lạ và giao ảnh mềm như cũ
     TRONG IM LẶNG, cùng loại hứa suông với `upscale` ngay trên. */
  const [lamNetXuatOk, setLamNetXuatOk] = React.useState(false);
  /* Và một câu HỎI KHÁC hẳn: tỉ lệ nào CÒN TRỌNG SỐ trên đĩa. Cờ nói «engine biết làm», cái này
     nói «bấm được ngay bây giờ» — trọng số nằm ngoài bản cài và Trung tâm cấu hình xoá/dời được
     chúng trong cùng một phiên, nên câu này phải hỏi lại MỖI LẦN MỞ hộp thoại. */
  const [upscaleTyLe, setUpscaleTyLe] = React.useState<(2 | 4)[]>([]);
  const upscaleTyLeRef = React.useRef(upscaleTyLe);
  upscaleTyLeRef.current = upscaleTyLe;
  React.useEffect(() => {
    if (!open) return;
    let live = true;
    void upscaleStatus()
      .then((us) => {
        if (!live) return;
        const co = (us.tyLe ?? []).filter((x): x is 2 | 4 => x === 2 || x === 4);
        setUpscaleTyLe(co);
        /* Prefs nhớ ×4 nhưng trọng số vừa bị xoá ⇒ HẠ VỀ «Không» ngay, không đợi tới lúc bấm Xuất:
           một lựa chọn không còn chạy được thì phải biến mất khỏi màn hình (cùng lệ `tiff16`). */
        const dang = activeRef.current.upscale;
        if (dang && !co.includes(dang)) patchSettingsRef.current({ upscale: undefined });
      })
      // 404 = engine cũ, không có route. `[]` ⇒ hàng «Phóng to» không mọc — không bịa.
      .catch(() => { if (live) setUpscaleTyLe([]); });
    return () => { live = false; };
  }, [open]);
  React.useEffect(() => {
    if (!open) return;
    let live = true;
    void engineFeatures().then((features) => {
      if (!live) return;
      setOutNameOk(features.includes('outName'));
      setTiff16Ok(features.includes('tiff16'));
      setJpegChromaOk(features.includes('jpegChroma'));
      setKenhXuatOk(features.includes('kenhXuat'));
      setExifOutOk(features.includes('exifOut'));
      setUpscaleOk(features.includes('upscale'));
      setLamNetXuatOk(features.includes('lamNetXuat'));
      if (!features.includes('tiff16') && activeRef.current.format === 'tiff') {
        patchSettingsRef.current({ format: 'jpg' });
      }
    });
    return () => {
      live = false;
    };
  }, [open]);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     KHUÔN XUẤT THEO KÊNH — P2-A
     ══════════════════════════════════════════════════════════════════════════════════════════ */

  const [kho, setKho] = React.useState<KhoKhuonXuat>(() => taiKhuonXuat());
  const [khuonId, setKhuonId] = React.useState<string | null>(null);
  const [moKhoDialog, setMoKhoDialog] = React.useState(false);
  /** Kênh mất khuôn: id treo (buổi chép sang máy khác, người dùng xoá khuôn) — phải NÓI RA. */
  const [khuonMat, setKhuonMat] = React.useState(false);

  /* Chọn khuôn lúc MỞ hộp thoại: khuôn BUỔI đã chọn trước, rồi trí nhớ của MÁY. Buổi thắng vì cụ
     thể hơn. `BuoiChup.khuonXuatId` mới tạo là `null` = «buổi CHƯA nói» ⇒ phải rơi xuống trí nhớ
     máy (`??`), không đè thành «không khuôn». «Cố ý bỏ khuôn» không mất: `chonKhuon(null)` ghi
     `null` xuống CẢ HAI kho (`luuKhuonDaChon` + `onKhuonXuatIdChange`). */
  const goiYKhuon = goiYBuoi?.khuonXuatId;
  React.useEffect(() => {
    if (!open) return;
    const kho2 = taiKhuonXuat();
    setKho(kho2);
    const muon = goiYKhuon ?? taiKhuonDaChon();
    setKhuonMat(!!muon && timKhuon(kho2, muon) === null);
    setKhuonId(muon && timKhuon(kho2, muon) ? muon : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chốt ở lần mở
  }, [open]);

  const chonKhuon = (id: string | null) => {
    setKhuonId(id);
    setKhuonMat(false);
    luuKhuonDaChon(id);
    onKhuonXuatIdChange?.(id);
  };

  const ghiKho = (moi: KhoKhuonXuat) => {
    setKho(moi);
    luuKhuonXuat(moi);
  };

  const khuon = timKhuon(kho, khuonId);
  /* `useMemo` với khoá là chính hai thứ quyết định danh sách: một mảng mới mỗi lượt render sẽ
     kéo theo `kenhSizes`/`uocTinh` tính lại, và hộp thoại này render theo TỪNG PHÍM gõ ở ô
     khuôn tên file. */
  const kenhList = React.useMemo(() => kenhCuaKhuon(kho, khuon), [kho, khuon]);
  /** Lô này có thật sự chạy theo kênh không — ba điều kiện, thiếu một là đường cũ trùng bit. */
  const dungKhuon = kenhXuatOk && khuon !== null && kenhList.length > 0;
  /* Cạnh dài mà pipeline phải chạy = LỚN NHẤT của bộ. Đây là chỗ «thêm kênh in làm cả bộ đắt
     lên» thành một con số nhìn thấy được, không phải một lời nói suông. */
  const canhChay = React.useMemo(() => canhDaiChay(kenhList), [kenhList]);
  const kenhListRef = React.useRef(kenhList);
  kenhListRef.current = kenhList;
  const dungKhuonRef = React.useRef(dungKhuon);
  dungKhuonRef.current = dungKhuon;
  /* Qua ref như `outNameOkRef`: `start()` ổn định nhưng phải đọc cờ mới nhất tại LÚC BẤM. */
  const jpegChromaOkRef = React.useRef(jpegChromaOk);
  jpegChromaOkRef.current = jpegChromaOk;
  const exifOutOkRef = React.useRef(exifOutOk);
  exifOutOkRef.current = exifOutOk;
  const lamNetXuatOkRef = React.useRef(lamNetXuatOk);
  lamNetXuatOkRef.current = lamNetXuatOk;
  /* Qua ref cùng lý do với `nameTemplateRef`: `start()` phải ổn định mà vẫn đọc giá trị mới
     nhất tại LÚC BẤM. */
  const outNameOkRef = React.useRef(outNameOk);
  outNameOkRef.current = outNameOk;

  /* Bản xem trước THẬT: `stem` của chính những ảnh trong lô. HAI dòng đủ trả lời «khuôn ra cái
     gì» và «`{seq}` có đếm lên không»; tổng số ảnh thì chân hộp in ngay dưới. */
  const namePreview = React.useMemo(
    () =>
      photos.slice(0, 2).map((photo, index) => {
        const stem = stemOf(photo.name ?? photo.path);
        return {
          // Vế TRÁI là tên file THẬT trên đĩa, kể cả đuôi viết hoa (`.JPG`) — không phải
          // `stem + định dạng xuất`. Bản đầu ghi `demo_train_1.jpg` cho một file tên
          // `demo_train_1.JPG`: một bản xem trước sai ngay ở vế mình không hề đổi.
          from: photo.name ?? baseName(photo.path),
          to: `${renderTemplate(template, { stem, customer, at: batchAt, index })}.${fileExt(active.format)}`,
        };
      }),
    [photos, template, customer, batchAt, active.format],
  );

  /* KHÔNG ghi ngược `tail` vào `settings.suffix` theo từng phím: không ai đọc ô ấy lúc chạy
     (`useStore.startExport` tự tính đuôi từ khuôn), còn mỗi lần ghi là một lượt vẽ lại cả cây App
     — ô «Khuôn tên file» đuổi không kịp ngón tay. Đuôi tính ngay lúc gửi job, từ cùng
     `nameTemplateRef` đã chốt tên từng ảnh — một nguồn, một thời điểm. */

  const applyTemplate = (next: string) => {
    patchSettings({ nameTemplate: next });
    /* CHỈ GHI XUỐNG ĐĨA KHUÔN MÀ ENGINE ĐẶT NỔI.
       Ô này ghi theo TỪNG PHÍM, nên `{name}_{cus` (đang gõ dở) cũng đi qua đây. Lưu bừa thì lần
       mở app sau, nút EXPORT trên header — nó xuất NGAY, không mở hộp thoại nào để hiện callout —
       nhận một khuôn không dùng được và chỉ còn cách từ chối trong im lặng. Lọc ở đây thì thứ
       nằm trên đĩa luôn là một khuôn CHẠY ĐƯỢC, và cửa đó đóng lại. */
    if (templateTail(next, { customer, at: batchAt }) !== null) storeLastTemplate(next);
  };

  /* Ba giá trị này đi vào `start()` — một `useCallback` có danh sách deps rõ ràng. Qua REF chứ
     không qua deps: gõ một ký tự vào ô khuôn sẽ dựng lại `start`, mà `start` là thứ nút Xuất và
     nút "Thử lại các ảnh chưa xong" cùng cầm. Ref giữ `start` ổn định và vẫn luôn đọc được giá
     trị mới nhất tại LÚC BẤM — đúng thứ cần, vì tên file chốt ở lúc gửi job. */
  const nameTemplateRef = React.useRef({ template, customer, at: batchAt });
  nameTemplateRef.current = { template, customer, at: batchAt };

  /* Có ảnh nào trong lô dùng nền TRONG SUỐT không. Đọc từ params của từng ảnh chứ không từ một
     cờ chung — chế độ nền được chọn TỪNG ẢNH, còn format là cài đặt CHUNG cả lô. */
  // `useMemo` chứ không duyệt trần mỗi lượt render: hàng chục lượt render đi qua đây cho mỗi
  // ký tự gõ vào ô khuôn tên, và mỗi lượt lại quét cả lô 40 ảnh cho một câu trả lời không đổi.
  const hasTransparent = React.useMemo(
    () =>
      photos.some(
        (photo) =>
          (photo.params as { background?: { mode?: string } } | undefined)?.background?.mode ===
            'transparent' ||
          // Canvas nền trong suốt đi cùng cửa: JPEG không chở nổi alpha, nên nó cũng phải được
          // đẩy sang PNG như ảnh đã tách nền.
          photo.canvas?.canvas.background.type === 'transparent',
      ),
    [photos],
  );

  /* Tự chuyển sang PNG khi lô có ảnh trong suốt — "khi xuất file sẽ mặc định là file png" là
     yêu cầu nguyên văn. Chỉ ĐẨY MỘT LẦN mỗi lần mở lô (ref canh), không khoá: người dùng vẫn
     chọn lại JPG được, và khi đó engine sẽ tự ép PNG cho RIÊNG những ảnh trong suốt (trả
     `forced_png` trong kết quả) thay vì hỏng im lặng. */
  const pushedPngRef = React.useRef(false);
  React.useEffect(() => {
    if (!hasTransparent) {
      pushedPngRef.current = false;
      return;
    }
    if (!pushedPngRef.current && active.format !== 'png') {
      pushedPngRef.current = true;
      patchSettings({ format: 'png' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ phản ứng theo lô ảnh
  }, [hasTransparent]);

  /* ── LỚP DESIGN ───────────────────────────────────────────────────────────────────────────
     Màn hình này CỐ Ý không đọc store (xem chú thích ở `ExportDialogProps`), và đây là ngoại lệ
     DUY NHẤT, có lý do: doc design nằm ở `useDesignStore` theo `photoId`, còn `ExportPhoto` do
     App dựng thì không mang nó. Không đọc ở đây thì hàng "Kèm design" không bao giờ biết mình
     có việc để làm, và app quay đúng về trạng thái đang phải chữa — đặt logo, bấm Xuất, ra file
     sạch trơn, không một lời nào. Vẽ lại theo mỗi cú kéo layer là rẻ: lúc ấy hộp thoại đang
     đóng và component trả `null` ngay dòng đầu. */
  const docs = useDesignStore((s) => s.docs);
  const designPhotos = React.useMemo(
    () => photos.filter((photo) => hasVisibleDesign(docs[photo.id])),
    [photos, docs],
  );
  const withDesign = (active.withDesign ?? true) && designPhotos.length > 0;
  /* Doc MẪU cho hộp «Sửa khuôn»: thiết kế của ảnh ĐẦU TIÊN trong lô có layer. Đó là nguồn duy
     nhất ở đây — `docs` là ngoại lệ đọc-store duy nhất của màn hình này (xem khối trên), và
     mở thêm một ngoại lệ để hỏi «ảnh nào đang mở» là phá đúng cái lệ ấy. */
  const docMau = designPhotos.length > 0 ? (docs[designPhotos[0]!.id] ?? null) : null;
  const sizeId: ExportSizeId = active.size ?? 'medium';
  /* PIPELINE INPUT SIZE. Single-channel batch: the size the user picked. Multi-channel batch: the
     LARGEST long edge of the set — running ONCE there and downscaling to each channel is the
     accepted path, and it is what turns 3.3–14 hours into 20–35 minutes. A set with an «original
     size» channel ⇒ `null` ⇒ run at original size, and «Fast» turns itself off on the next line:
     «Fast» followed by further downscaling to the smaller channels stacks two approximations,
     outside the accepted quality matrix. */
  const longEdge = dungKhuon ? canhChay : EXPORT_LONG_EDGE[sizeId];
  // «Nhanh» chỉ sống khi có khổ đích — khổ gốc không có gì để chạy thẳng vào. `?? true`: BẬT mặc
  // định (như Lightroom xử lý thẳng ở khổ xuất; ma trận chất lượng 16/16 đã đạt).
  const fastOn = (active.fast ?? true) && longEdge !== null;

  const [job, setJob] = React.useState<LocalJob | null>(null);
  const [starting, setStarting] = React.useState(false);
  /* Gương của chốt bên useStore.startExport: lô ⌘E ngoài header đang bay thì nút Xuất ở đây phải
     TẮT — hai job song song là store mất dấu một trong hai. Selector trả boolean nguyên thuỷ. */
  const headerJobRunning = useStore((s) => !!s.job && !isJobTerminal(s.job.state));
  const [startError, setStartError] = React.useState<string | null>(null);
  /** Tiến độ dựng lớp design — pha TRƯỚC khi job tồn tại, nên nó có thanh riêng. */
  const [layerStep, setLayerStep] = React.useState<{ done: number; total: number } | null>(null);
  /** Engine đang chạy KHÔNG có route `/design/layer` — xem callout, và đừng gửi job. */
  const [designUnsupported, setDesignUnsupported] = React.useState(false);
  /** Ảnh có design mà app không dựng nổi lớp — phải hiện tên, không được nuốt. */
  const [designSkipped, setDesignSkipped] = React.useState<string[]>([]);
  /** Collage bị NHẤC KHỎI LÔ (engine cũ không cờ 'collage') — phải nói tên, không nuốt lặng. */
  const [collageDropped, setCollageDropped] = React.useState<string[]>([]);
  /** Canvas bị nhấc khỏi lô (engine cũ không cờ 'canvas') — cùng luật không-nuốt-lặng ở trên. */
  const [canvasDropped, setCanvasDropped] = React.useState<string[]>([]);
  const [stopping, setStopping] = React.useState(false);
  /** Đồng hồ chỉ chạy khi job chạy — một `setInterval` vĩnh viễn là một lượt render mỗi giây. */
  const [now, setNow] = React.useState(() => Date.now());

  const streamRef = React.useRef<AbortController | null>(null);
  /** Hàm ĐÓNG của vòng poll (xem `moNhip`), không phải id đồng hồ: vòng này tự đổi nhịp theo
   *  `document.visibilityState` nên nó sở hữu cả một tay nghe `visibilitychange` phải gỡ. */
  const pollRef = React.useRef<(() => void) | null>(null);
  /** Số lần poll trượt LIÊN TIẾP của job đang theo — xem `POLL_MISS_LIMIT`. */
  const pollMissesRef = React.useRef(0);
  /** Kết quả lần dò `/health` gần nhất trong chuỗi trượt: engine chết thật thì thoát SỚM. */
  const engineOfflineRef = React.useRef(false);
  const jobRef = React.useRef<LocalJob | null>(null);
  jobRef.current = job;
  /** Id của job đã nhận được khung `done` qua luồng SSE — xem `follow()`. */
  const sawDoneRef = React.useRef<string | null>(null);
  /** Id của job đã hỏi ĐỦ danh sách file (`?full=1`) — hỏi đúng MỘT lần, xem dưới. */
  const daHoiDuRef = React.useRef<string | null>(null);
  /** Lô ảnh đã gửi, giữ lại để "thử lại các ảnh chưa xong" biết `params` của từng ảnh. */
  const batchRef = React.useRef<readonly ExportPhoto[]>([]);
  const liveRef = React.useRef(true);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     BIA MỘ CHO CÚ HUỶ VỀ SỚM — khoảnh «đang khởi động nhưng chưa có job» (§N6 của BAY-NATIVE)
     ══════════════════════════════════════════════════════════════════════════════════════════
     `start()` bật `starting` NGAY lúc bấm rồi làm việc chậm (`/health`, `designLayerSupported()`,
     `khungXuat()`, rasterise lớp design cho CẢ LÔ — hàng chục giây với lô lớn) và chỉ sau cùng mới
     `POST /jobs` để có `id`. Suốt khoảnh ấy `job === null` nên màn TIẾN ĐỘ (nút Huỷ thật) chưa có;
     nút Dừng trên Header chỉ nhìn `s.job` của đường ⌘E. Không có bia mộ thì Huỷ/× chỉ `onClose()`,
     `start()` chạy tiếp và bỏ rơi một job engine đang nghiền máy (`check:xuat:huyhop` canh).

     LUẬT 2 CỦA §N6 — «hai đường huỷ, một bia mộ»: «lệnh đã xuống engine chưa» là DỮ LIỆU — ở đây
     là `id` trả về từ `POST /jobs`. Chưa có id ⇒ cắm bia mộ và để CHÍNH `start()` chốt ở hai cửa:
     trước khi gửi, và sau khi id về — cửa sau đặt SAU khi `follow`/`startPolling` đã mắc, vì
     `stop()` trông cậy vào khung `done` để chốt trạng thái cuối (huỷ sớm là treo «ĐANG DỪNG…»).

     BỘ ĐẾM LƯỢT, KHÔNG PHẢI CỜ BOOLEAN: cú huỷ của lượt TRƯỚC không được giết lượt SAU.
     Ở REF chứ không ở MODULE: nó sống trong MỘT instance component, hai instance không dùng chung. */
  const luotRef = React.useRef(0);
  const huyLuotRef = React.useRef(-1);
  /** Gương của `starting` đọc được từ handler (đóng hộp) mà không kéo `dongHop` render lại. */
  const startingRef = React.useRef(false);
  startingRef.current = starting;
  /** Đã cắm bia mộ cho lượt này chưa — đọc trong `start()` tại mọi cửa `await`. */
  const daHuyLuot = (luot: number): boolean => huyLuotRef.current === luot;
  /** Ném ra để mọi cửa đi chung một đường thoát; `catch` của `start()` nhận diện bằng bia mộ. */
  const DA_HUY = '__DA_HUY__';
  /* `stop` được khai SAU `start` trong file này (và `start` không thể có nó trong deps mà không
     dựng vòng), nên cửa bia mộ số 2 với tới nó qua một ref gán lúc render — cùng mẹo với
     `jobRef`/`nameTemplateRef` ở đây. */
  const stopRef = React.useRef<((id?: string) => Promise<void>) | null>(null);

  const stopPolling = React.useCallback(() => {
    if (pollRef.current !== null) {
      pollRef.current();
      pollRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
      /* BIA MỘ LÚC CHẾT: component này chết là MỌI state theo dõi lô chết theo (đổi workspace
         unmount cả cây Retouch — xem `exportRunState.ts`). Một job gửi đi SAU giây này là một
         job không còn màn hình nào theo dõi và không nút nào huỷ được. `start()` đọc bia mộ ở
         cửa trước khi gửi; còn nếu `POST` đã bay rồi thì nhánh `!liveRef.current` sau
         `createJob` tự `cancelJob` — xem tại chỗ. */
      huyLuotRef.current = luotRef.current;
      streamRef.current?.abort();
      if (pollRef.current !== null) pollRef.current();
    };
  }, []);

  /* --- ĐỐI CHIẾU VỚI ENGINE: MỘT đồng hồ, HAI vai -------------------------------------------
   * Vai «canh chừng» (`transport: 'sse'`) chạy SONG SONG với luồng sự kiện ngay từ lúc job được
   * nhận; vai «dự phòng» (`transport: 'poll'`) là khi luồng đã chết thật — khác nhau đúng cái NHÃN.
   *
   * CANH CHỪNG NGAY TỪ ĐẦU vì engine có thể KHÔNG đóng socket sau khung `done`: chờ «SSE kết thúc»
   * thì nhánh dự phòng không bao giờ chạy, và một khung `done` không tới là hộp kẹt ở "EXPORTING".
   * `GET /jobs/{id}` là NGUỒN CHÂN LÝ chạy nền.
   * ------------------------------------------------------------------------------------------ */
  const startPolling = React.useCallback(
    (id: string, transport: 'sse' | 'poll' = 'poll') => {
      // Chip POLLING là một LỜI KHAI («luồng sự kiện đã chết»), nên nó được bật kể cả khi đồng
      // hồ đã chạy sẵn ở vai canh chừng — và không bao giờ bật bởi chính vai canh chừng.
      if (transport === 'poll') {
        setJob((previous) =>
          previous && previous.id === id ? { ...previous, transport: 'poll' } : previous,
        );
      }
      if (pollRef.current !== null) return;
      // Sổ trượt mở lại từ 0 cho MỖI vòng poll mới — chuỗi trượt của job trước không nói gì
      // về job này.
      pollMissesRef.current = 0;
      engineOfflineRef.current = false;
      /* ── VAI CANH CHỪNG: GIÃN, KHÔNG NGỦ (§A-13) ──────────────────────────────────────────
         Cùng hợp đồng + CHUNG tay cầm `moNhip` với vòng poll của `useStore` (lý do đầy đủ ở đó).
         Vòng duy nhất biết lô đã xong hay engine đã khởi động lại ⇒ GIÃN xuống 15 s khi cửa sổ bị
         che chứ không ngủ; `pollMissesRef` đếm theo LẦN nên ở nhịp giãn rộng tay hơn — lệch về
         phía an toàn. */
      pollRef.current = moNhip(() => {
        void (async () => {
          try {
            const fresh = await syncJob(id);
            if (!liveRef.current) return;
            // Engine vừa trả lời — chuỗi trượt cũ không còn nghĩa gì (cùng lệ với bản store).
            pollMissesRef.current = 0;
            engineOfflineRef.current = false;
            if (fresh === null) {
              /* Engine không còn biết job này. Hàng đợi sống trong RAM của engine, nên đây là
                 câu «engine đã khởi động lại» — một CÂU TRẢ LỜI, không phải một lỗi mạng để
                 thử lại mãi. Đưa màn hình về trạng thái cuối kèm lý do; file đã ghi vẫn nằm
                 nguyên trên đĩa, và người dùng lấy lại được nút Xong. */
              stopPolling();
              setJob((previous) =>
                previous && previous.id === id && !TERMINAL.has(previous.state)
                  ? {
                      ...previous,
                      state: 'failed',
                      currentPath: null,
                      error: t(
                        'The engine no longer knows about this job — it was most likely restarted. Whatever had already been written is still on disk.',
                      ),
                    }
                  : previous,
              );
              return;
            }
            setJob((previous) =>
              previous && previous.id === id
                ? {
                    ...previous,
                    state: fresh.state,
                    done: fresh.done,
                    total: fresh.total || previous.total,
                    error: fresh.error,
                    outputs: fresh.outputs,
                    // Số FILE lấy từ `outputCount` của engine — `outputs` có thể đã bị cắt còn
                    // 50 entry cuối. Engine cũ không có trường ấy ⇒ `outputs.length`, đúng như
                    // trước nay. `Math.max`: hai con số không bao giờ được đi lùi trên màn hình.
                    soFile: Math.max(previous.soFile, fresh.outputCount ?? fresh.outputs.length),
                    byteDaGhi: Math.max(
                      previous.byteDaGhi,
                      // Danh sách bị cắt ⇒ tổng của phần đuôi là một con số SAI (nhỏ hơn thật),
                      // nên giữ số đã cộng dồn từ luồng SSE thay vì tin nó.
                      fresh.outputsTruncated
                        ? previous.byteDaGhi
                        : fresh.outputs.reduce((sum, o) => sum + o.bytes, 0),
                    ),
                    // Danh sách ảnh bị bỏ qua (X3) đi CẢ đường poll: khung SSE `done` có thể
                    // không bao giờ tới, mà callout skipped thì không được phép mất theo.
                    skipped: fresh.skipped ?? previous.skipped,
                    // Job đã dừng thì KHÔNG còn ảnh nào «đang chạy» — để lại tên file cuối là
                    // hộp thoại xong rồi mà vẫn khoe một dòng đang-xử-lý.
                    ...(TERMINAL.has(fresh.state) ? { currentPath: null } : {}),
                    // Poll không mang frac — nó ĐỨNG YÊN ở khung tick cuối, chỉ về 0 khi `done`
                    // nhích hoặc job dừng hẳn (xem docstring `LocalJob.frac`: không bao giờ lùi).
                    ...(fresh.done !== previous.done || TERMINAL.has(fresh.state)
                      ? { frac: 0, stage: null }
                      : {}),
                  }
                : previous,
            );
            if (TERMINAL.has(fresh.state)) {
              stopPolling();
              /* THE FULL FILE LIST, ASKED ONCE AT THE END (P2-A). While running, the engine
                 returns only the last 50 entries so the once-a-second response does not grow to
                 300 KB — enough to draw, wrong to list. Once the job has stopped nobody polls, one
                 300 KB request is cheap, and only then does the user need the full list (open the
                 folder, count files, retry). */
              if (fresh.outputsTruncated && daHoiDuRef.current !== id) {
                daHoiDuRef.current = id;
                void syncJob(id, true)
                  .then((du) => {
                    if (!liveRef.current || !du) return;
                    setJob((previous) =>
                      previous && previous.id === id
                        ? {
                            ...previous,
                            outputs: du.outputs,
                            soFile: du.outputCount ?? du.outputs.length,
                            byteDaGhi: du.outputs.reduce((sum, o) => sum + o.bytes, 0),
                          }
                        : previous,
                    );
                  })
                  .catch(() => {
                    /* Không lấy được danh sách đầy đủ thì màn hình giữ phần đuôi + con số đã
                       cộng dồn — thiếu vài dòng liệt kê, không sai một con số nào. */
                  });
              }
            }
          } catch {
            /* Engine tắt giữa chừng: MỘT lần fetch hỏng không phải một job hỏng — nhưng phải
               VÀO SỔ (X2), vì `catch {}` nuốt không đếm chính là cái đã ghim hộp thoại ở
               "EXPORTING" vĩnh viễn khi engine chết giữa lô. */
            if (!liveRef.current) return;
            pollMissesRef.current += 1;
            if (pollMissesRef.current === 1) {
              /* Dò `/health` NGAY từ lần trượt đầu (5s timeout sẵn trong `health()`): engine
                 chết hẳn thì vài nhịp sau cờ offline bật và nhánh dưới thả người dùng ra SỚM,
                 khỏi đợi đủ ngưỡng. `void` — kết quả về muộn chỉ làm nhịp sau chính xác hơn. */
              void apiHealth()
                .then(() => {
                  engineOfflineRef.current = false;
                })
                .catch(() => {
                  engineOfflineRef.current = true;
                });
            }
            /* `> 1` chứ không `>= 1`: một lần trượt đơn lẻ không giết job kể cả khi cờ offline
               còn ôi từ chuỗi trước — cùng triết lý với bản store. */
            if (
              pollMissesRef.current >= POLL_MISS_LIMIT ||
              (pollMissesRef.current > 1 && engineOfflineRef.current)
            ) {
              stopPolling();
              streamRef.current?.abort();
              streamRef.current = null;
              setJob((previous) =>
                previous && previous.id === id && !TERMINAL.has(previous.state)
                  ? {
                      ...previous,
                      state: 'failed',
                      currentPath: null,
                      /* Câu lỗi phải nói đúng: job phía engine CÓ THỂ vẫn sống — «mất liên
                         lạc» chứ không phải «job hỏng». Trùng từng chữ với bản store. */
                      error: t(
                        'Lost contact with the engine — the job may still be running. Check the engine, then try again.',
                      ),
                    }
                  : previous,
              );
            }
          }
        })();
      }, { msHien: RECONCILE_MS, msChe: RECONCILE_CHE_MS });
    },
    [stopPolling, t],
  );

  /* --- Luồng sự kiện --------------------------------------------------------------------------
   * ĐÚNG MỘT luồng sống tại một thời điểm: hàng đợi bên server chỉ có một người đọc.
   * ------------------------------------------------------------------------------------------ */
  const follow = React.useCallback(
    async (id: string) => {
      streamRef.current?.abort();
      const controller = new AbortController();
      streamRef.current = controller;

      const onEvent = (event: JobEvent) => {
        // Ghi nhận NGAY, ngoài `setJob`: `jobRef` chỉ được gán lúc RENDER, mà luồng kết thúc
        // ngay trong cùng nhịp với khung `done` — đọc `jobRef` ở dưới là đọc ảnh chụp TRƯỚC khi
        // job xong, và hộp thoại bật chip «ĐANG HỎI ĐỊNH KỲ» cho một luồng vừa đóng ĐÚNG CÁCH.
        // Đo được ở ca kiểm sống thứ hai: chip sáng trên một lô đã xuất xong bình thường.
        if (event.type === 'done') sawDoneRef.current = id;
        setJob((previous) => {
          if (!previous || previous.id !== id) return previous;
          switch (event.type) {
            case 'start':
              return { ...previous, state: 'running', total: event.total };
            case 'progress':
              // `phase:"start"` KHÔNG mang `done`/`total` — chỉ `phase:"done"` mới có. Đọc
              // `event.done` ở nhánh này là `undefined` và thanh tiến độ nhảy về 0. Ảnh mới
              // bắt đầu thì frac/stage của ảnh trước hết nghĩa.
              if (event.phase === 'start') {
                return { ...previous, state: 'running', currentPath: event.path, frac: 0, stage: null };
              }
              // `phase:"tick"` chỉ nói về ẢNH ĐANG CHẠY — tuyệt đối không đụng `done`/`outputs`:
              // khung này không mang `done`, rơi xuống nhánh dưới là `done + 1` bốn lần mỗi giây.
              if (event.phase === 'tick') {
                return {
                  ...previous,
                  frac: event.frac ?? previous.frac,
                  stage: event.stage ?? previous.stage,
                };
              }
              // Lô nhiều kênh: MỘT ảnh xong là N file. `event.outputs` mang đủ N; `event.output`
              // (entry đầu) giữ nguyên cho mọi nhánh cũ. Cộng cả hai con số ở đây chứ không
              // đếm lại `outputs.length` ở dưới — xem `LocalJob.soFile`.
              const raFile = event.outputs ?? (event.output ? [event.output] : []);
              return {
                ...previous,
                done: event.done ?? previous.done + 1,
                total: event.total ?? previous.total,
                outputs: raFile.length > 0 ? [...previous.outputs, ...raFile] : previous.outputs,
                soFile: previous.soFile + raFile.length,
                byteDaGhi: previous.byteDaGhi + raFile.reduce((sum, o) => sum + o.bytes, 0),
                // Ảnh này đã xong phần của nó (`done` hoặc `skipped`) — frac về 0 chờ ảnh kế.
                frac: 0,
                stage: null,
                // Khung `skipped` mang ngay mục bị bỏ (X3) — cộng dồn để thanh tổng đếm đúng
                // TRONG lúc chạy; khung `done` cuối và đường poll mang danh sách ĐỦ, thay hẳn.
                ...(event.phase === 'skipped' && event.skipped
                  ? { skipped: [...previous.skipped, event.skipped] }
                  : {}),
              };
            case 'done':
              return {
                ...previous,
                state: event.state,
                error: event.error,
                // Khung `done` mang danh sách ảnh bị bỏ qua (X3) — thiếu trường là engine cũ,
                // giữ nguyên những gì đường poll có thể đã dựng.
                skipped: event.skipped ?? previous.skipped,
                currentPath: null,
              };
            default:
              return previous;
          }
        });
      };

      try {
        await streamJobEvents(id, onEvent, controller.signal);
      } catch {
        /* Rơi xuống nhánh dưới: stream đứt là chuyện của transport, không phải của job. */
      }
      if (!liveRef.current || controller.signal.aborted) return;

      /* Luồng đã hết. Có HAI cách hết, và chỉ một cách đáng báo cho người dùng:
         · đã nhận khung `done` ⇒ engine đóng luồng vì job xong. Bình thường, im lặng. Đồng hồ
           đối chiếu vẫn chạy và sẽ tự dừng ở lượt kế khi thấy trạng thái cuối.
         · CHƯA nhận `done` ⇒ luồng ĐỨT giữa chừng, và những khung đã rơi thì không lấy lại được
           (hàng đợi bên engine đọc-một-lần). Poll là nguồn tin duy nhất từ đây — nói ra bằng
           chip, vì tiến độ sẽ mất tên file đang chạy và nhảy theo nhịp 1 giây. */
      if (sawDoneRef.current === id) return;
      const current = jobRef.current;
      if (current && current.id === id && !TERMINAL.has(current.state)) startPolling(id);
    },
    [startPolling],
  );

  /* --- Gửi job ------------------------------------------------------------------------------ */
  const start = React.useCallback(
    async (batch: readonly ExportPhoto[]) => {
      if (batch.length === 0) return;
      /* CHỐT «MỘT LÔ MỘT LÚC» với lô ALBUM: job album không đi qua `s.job` nên `headerJobRunning`
         không thấy nó — mà hàng đợi engine một luồng sẽ xếp lô này câm sau album, và `_sweep_design`
         giữa hai job dọn mất lớp design vừa nạp. Đọc tại lúc bấm (hàm module), chặn CÓ LỜI. */
      if (dangChayAlbum()) {
        setStartError(t('An export is already running — wait for it to finish, or cancel it first.'));
        return;
      }
      /* ĐUÔI TÊN FILE CHỐT TẠI ĐÂY, không phải qua một effect ghi ngược vào store mỗi phím gõ
         (xem khối «ĐÃ GỠ» ở trên). Cùng `nameTemplateRef` với `outName` bên dưới ⇒ đuôi và tên
         từng ảnh không thể lệch nhau. `null` + engine không cờ 'outName' = khuôn này engine
         đang chạy đặt không nổi; nút Xuất đã khoá vì lý do đó, đây là hàng rào thứ hai cho nút
         «Thử lại các ảnh chưa xong». */
      const { template: tplNow, customer: cusNow, at: atNow } = nameTemplateRef.current;
      const suffixNow = templateTail(tplNow, { customer: cusNow, at: atNow });
      if (suffixNow === null && !outNameOkRef.current) {
        /* Qua `t()` với khoá TIẾNG ANH như mọi câu lỗi anh em. `fill()` chỉ thay biến ĐƯỢC TRUYỀN,
           nên «{seq}»/«{name}» trong câu (placeholder của khuôn, hiện nguyên văn) sống sót. */
        setStartError(
          t(
            'Nothing was exported. The name template «{template}» needs the engine to name each photo (it has {seq}, or does not start with {name}) — the running engine is an older build that can only add a suffix after the original name. Edit it in the “Filename template” box, or restart the engine on the new build.',
            { template: tplNow },
          ),
        );
        return;
      }
      setStartError(null);
      setDesignUnsupported(false);
      setDesignSkipped([]);
      setCollageDropped([]);
      setCanvasDropped([]);
      /* Mở một LƯỢT XUẤT mới: từ giây này cú Huỷ có chỗ để cắm bia mộ (xem khối `luotRef` ở
         đầu component). Tăng số lượt cũng là thứ vô hiệu hoá bia mộ của lượt trước. Đặt SAU
         mọi cửa `return` sớm ở trên — một lượt chưa bắt đầu thì không có gì để huỷ. */
      luotRef.current += 1;
      const luot = luotRef.current;
      /* CỬA BIA MỘ, gọi ở MỌI khe `await` của khúc chậm — không chỉ ngay trước `POST /jobs`.
         Lý do đo được: dựng lớp design cho 200 ảnh là hàng chục giây CPU trên main-thread; một
         cú Huỷ ở ảnh thứ 12 mà vẫn dựng nốt 188 tấm rồi mới «không gửi» là màn hình đứng hình
         thêm nửa phút sau khi người dùng đã bảo dừng. Ném ra để đi chung đường thoát với mọi ca
         dừng-trước-khi-có-job; `catch` đọc lại bia mộ và IM LẶNG thay vì báo lỗi đỏ. */
      const chotHuy = (): void => {
        if (daHuyLuot(luot)) throw new Error(DA_HUY);
      };
      setStarting(true);
      setStopping(false);
      stopPolling();
      // Đóng băng bản chụp params + design docs ngay lúc bấm Xuất (trước mọi `await`) để sửa sau đó
      // không làm lệch lô đang gửi.
      const frozenParams = new Map<string, Record<string, unknown>>(
        batch.map((p) => [p.id, structuredClone((p.params ?? {}) as Record<string, unknown>)]),
      );
      const frozenDocs = structuredClone(docs);
      try {
        /* ── PHA 0: COLLAGE + CANVAS TRONG LÔ ───────────────────────────────────────────────────
           Mỗi collage / canvas thành MỘT mục job `{collage:{…}}` / `{canvas:{…}}` không path. Hai cửa
           nhấc chúng ra thay vì làm hỏng cả job: payload `null` (bỏ im lặng) và engine KHÔNG công bố
           cờ 'collage'/'canvas' (bỏ KÈM LỜI ở callout, ảnh thật vẫn xuất). Dò cờ MỖI LẦN BẤM (engine
           có thể vừa được thay bản) — MỘT lượt `/health` cho cả hai cờ. */
        const collageItems = new Map<string, CollageJobItem>();
        const canvasItems = new Map<string, CanvasJobPayload>();
        // Hỏi collage TRƯỚC canvas — một collage không bao giờ mang `canvas` (App chỉ gắn nó
        // cho canvas thường), nhưng thứ tự này giữ đúng luật «collage cũng là canvas» của store.
        const collagesInBatch = batch.filter((p) => typeof p.collage === 'function');
        const canvasesInBatch = batch.filter(
          (p) => typeof p.collage !== 'function' && p.canvas !== undefined,
        );
        if (collagesInBatch.length > 0 || canvasesInBatch.length > 0) {
          const features = await engineFeatures();
          if (!liveRef.current) return;
          chotHuy();
          if (collagesInBatch.length > 0) {
            if (!features.includes('collage')) {
              setCollageDropped(collagesInBatch.map((p) => p.name ?? 'Collage'));
            } else {
              const quality: 'canvas' | 'full' = sizeId === 'full' ? 'full' : 'canvas';
              for (const p of collagesInBatch) {
                const item = p.collage!(quality);
                if (item) collageItems.set(p.id, item);
              }
            }
          }
          if (canvasesInBatch.length > 0) {
            if (!features.includes('canvas')) {
              setCanvasDropped(canvasesInBatch.map((p) => p.name ?? 'Canvas'));
            } else {
              for (const p of canvasesInBatch) {
                // `null` = spec hỏng/nền không map nổi — bỏ trong im lặng như collage rỗng.
                if (p.canvas) canvasItems.set(p.id, p.canvas);
              }
            }
          }
        }
        const sendBatch = batch.filter((p) =>
          typeof p.collage === 'function'
            ? collageItems.has(p.id)
            : p.canvas !== undefined
              ? canvasItems.has(p.id)
              : true,
        );
        if (sendBatch.length === 0) {
          // Cả lô toàn canvas/collage rỗng hoặc không gửi được — dừng với LỜI, đừng gửi job 0 ảnh.
          setStartError(
            t(
              'Nothing was exported — this batch only had canvases or collages that are still empty, or that this engine build cannot render.',
            ),
          );
          return;
        }

        /* ── PHA 1: DỰNG + NẠP LỚP DESIGN ────────────────────────────────────────────────────
           Trước `createJob`, và nếu pha này hỏng thì KHÔNG có job nào được gửi. Đó là điểm mấu
           chốt của cả đợt: thà không xuất còn hơn xuất ra một lô ảnh thiếu logo mà người dùng
           chỉ phát hiện khi khách hàng hỏi. */
        const designRefs = new Map<string, DesignLayerRef>();
        /* COLLAGE CÓ LỚP DESIGN: collage không có file để hỏi `/render-size`, nhưng khổ đã BIẾT SẴN
           (`collageItems.get(id).w/h`, chính con số engine dựng canvas) ⇒ truyền thẳng qua `size`.
           Thiếu khối này là chữ/logo đặt trên tấm ghép biến mất khỏi file ra, không lời nào. */
        /** photoId → { kenhId → ref } (P2-A). Rỗng trên đường một kênh. */
        const kenhRefs = new Map<string, Record<string, DesignLayerRef>>();
        /* Chốt bộ kênh TẠI LÚC BẤM qua ref, cùng lẽ với `nameTemplateRef`: `start` là một
           `useCallback` ổn định mà bộ kênh có thể vừa đổi trong hộp «Sửa khuôn». */
        const kenhNow: Kenh[] = dungKhuonRef.current ? kenhListRef.current : [];

        /* Khổ FILE của từng ảnh ở từng kênh — chỉ dựng khi có gì để dán. `size` biết sẵn cho
           collage/canvas, đúng như đường một kênh ngay dưới. */
        const buildPhoto = (p: ExportPhoto) => {
          const item = collageItems.get(p.id);
          const cv = canvasItems.get(p.id);
          const size = item
            ? { w: item.w, h: item.h }
            : cv
              ? { w: cv.canvas.w, h: cv.canvas.h }
              : null;
          return {
            id: p.id, path: p.path, name: p.name, mp: p.mp ?? null,
            params: frozenParams.get(p.id) ?? ((p.params ?? {}) as Record<string, unknown>),
            ...(size ? { size } : {}),
          };
        };

        const needDesign = withDesign && kenhNow.length === 0
          ? sendBatch.filter((p) => hasVisibleDesign(frozenDocs[p.id]))
          : [];

        /* ── PHASE 1-bis: PER-CHANNEL WATERMARK (P2-A) ────────────────────────────────────
           Replaces phase 1 when the batch runs from a template: the CHANNEL's doc is merged onto
           the PHOTO's doc (`gopWatermark`), and each (doc, size) pair builds ONE layer even when
           300 photos share it — without that cache a 300×5 batch is 1 500 layers, ~10 minutes of
           blocked main thread and ~9 GB over the wire. */
        if (kenhNow.length > 0) {
          const coWatermark = kenhNow.some((k) => hasVisibleDesign(k.watermark));
          const anhCoDesign = withDesign
            ? sendBatch.filter((p) => hasVisibleDesign(frozenDocs[p.id]))
            : [];
          const canDung = coWatermark ? sendBatch : anhCoDesign;
          if (canDung.length > 0) {
            if (!(await designLayerSupported())) {
              if (!liveRef.current) return;
              chotHuy();
              setDesignUnsupported(true);
              return;
            }
            setLayerStep({ done: 0, total: 1 });
            const khung = await khungXuat(canDung.map(buildPhoto), longEdge);
            if (!liveRef.current) return;
            chotHuy();
            const reqs: KenhLayerRequest[] = [];
            const thieuKhung: string[] = [];
            for (const ph of canDung) {
              const docAnh = withDesign && hasVisibleDesign(frozenDocs[ph.id]) ? frozenDocs[ph.id]! : null;
              const kh = khung.get(ph.id);
              for (const k of kenhNow) {
                const gop = gopWatermark(docAnh, k.watermark);
                if (!hasVisibleDesign(gop)) continue;
                if (!kh) {
                  /* Không biết khung ⇒ không biết TỈ LỆ ⇒ `design.load_layer` sẽ ném lỗi giữa
                     lô. Bỏ ảnh này khỏi phần watermark và NÓI RA — ảnh vẫn xuất, chỉ thiếu
                     logo, và người dùng chỉ cần mở nó lên một lượt. */
                  thieuKhung.push(ph.name ?? baseName(ph.path));
                  break;
                }
                const size = khoKenh(kh.w, kh.h, k);
                reqs.push({ photoId: ph.id, kenhId: k.id, doc: gop!, w: size.w, h: size.h });
              }
            }
            if (reqs.length > 0) {
              const built = await buildKenhDesignLayers(
                reqs,
                (id) => kenhNow.find((k) => k.id === id)?.ten ?? id,
                (done, total) => {
                  if (liveRef.current) setLayerStep({ done, total });
                },
              );
              if (!liveRef.current) return;
              chotHuy();
              for (const [id, rec] of built.refs) kenhRefs.set(id, rec);
            }
            if (thieuKhung.length > 0) {
              setDesignSkipped(
                thieuKhung.map((ten) =>
                  `${ten} — ${t('the frame size is unknown (this photo was never opened)')}`),
              );
            }
          }
        }

        if (needDesign.length > 0) {
          // Hỏi engine TRƯỚC khi dựng: một tấm PNG khổ gốc mất ~0.4 s và 6 MB, dựng xong mới
          // biết engine không nhận là phí đúng chừng ấy nhân số ảnh.
          if (!(await designLayerSupported())) {
            if (!liveRef.current) return;
            chotHuy();
            setDesignUnsupported(true);
            return;
          }
          setLayerStep({ done: 0, total: needDesign.length });
          const built = await buildDesignLayers(
            needDesign.map((p) => {
              const item = collageItems.get(p.id);
              const cv = canvasItems.get(p.id);
              // Khổ BIẾT SẴN: collage lấy khổ canvas cuối (đã nhân hệ số «chất lượng gốc»);
              // canvas lấy đúng w×h của spec — engine dựng nền ở CHÍNH khổ đó và
              // `design.load_layer` kiểm tỉ lệ khung ±0.5%, nên lớp design phải cùng khổ.
              // Ảnh thường: `undefined` ⇒ đường `/render-size` cũ, không đổi một bit.
              const size = item
                ? { w: item.w, h: item.h }
                : cv
                  ? { w: cv.canvas.w, h: cv.canvas.h }
                  : null;
              return {
                id: p.id, path: p.path, name: p.name, mp: p.mp ?? null,
                params: frozenParams.get(p.id) ?? ((p.params ?? {}) as Record<string, unknown>),
                ...(size ? { size } : {}),
              };
            }),
            frozenDocs,
            longEdge,
            (done, total) => {
              if (liveRef.current) setLayerStep({ done, total });
            },
          );
          if (!liveRef.current) return;
          chotHuy();
          for (const [id, ref] of built.refs) designRefs.set(id, ref);
          if (built.skipped.length > 0) {
            setDesignSkipped(
              built.skipped.map((s) => {
                const photo = batch.find((p) => p.id === s.id);
                return `${photo?.name ?? baseName(s.id)} — ${t(s.reason)}`;
              }),
            );
          }
        }
        setLayerStep(null);

        /* ── CỬA BIA MỘ SỐ 1: CHƯA GỬI GÌ CẢ ────────────────────────────────────────────────
           Người dùng đã bấm Huỷ (hay đóng hộp, hay hộp bị unmount) trong lúc ta còn đang hỏi
           `/health` / dựng lớp design. KHÔNG một byte nào tới engine, nên đường huỷ ĐÚNG là:
           không gửi nữa. Gương của cửa cùng tên trong `useStore.startExport`. */
        chotHuy();

        const created = await createJob(
          // `params` ĐI THEO TỪNG ẢNH. Đặt nó vào `settings` là export ra bản gốc, im lặng.
          sendBatch.map((photo, index) => {
            /* Mục COLLAGE: nguyên payload `{collage:{…}}` + outName — KHÔNG path/params, đường
               engine rẽ theo trường `collage`; một path rỗng kèm theo chỉ để imread('') nổ. */
            const collageItem = collageItems.get(photo.id);
            if (collageItem) {
              /* `design` NGANG HÀNG với `collage`, không nằm trong nó: `_design_stage` đọc
                 `photo["design"]` ở mức phần tử job, và `_render_collage_file` gọi nó sau khi
                 canvas đã dựng xong — cùng bước cuối, cùng luật «sau mọi thứ» của ảnh đơn. */
              const collageDesign = designRefs.get(photo.id);
              return {
                ...collageItem.payload,
                outName: renderTemplate(nameTemplateRef.current.template, {
                  /* Tên MỘC, không `stemOf`: nhãn tài liệu («Bìa v1.2») không có đuôi file để
                     cắt — cắt là mất «.2», và quan trọng hơn là LỆCH với đường ⌘E (store dùng
                     `p.name || 'Collage'`): hai nút xuất phải ra CÙNG một tên file. */
                  stem: photo.name || 'Collage',
                  customer: nameTemplateRef.current.customer,
                  at: nameTemplateRef.current.at,
                  index,
                }),
                ...(collageDesign ? { design: collageDesign } : {}),
              };
            }
            /* Mục CANVAS: cùng ba luật với collage — payload nguyên từ `canvasJobPayload`, KHÔNG
               path/params, `design`/`outName` NGANG HÀNG với `canvas` ở mức phần tử job. */
            const canvasItem = canvasItems.get(photo.id);
            if (canvasItem) {
              const canvasDesign = designRefs.get(photo.id);
              return {
                ...canvasItem,
                outName: renderTemplate(nameTemplateRef.current.template, {
                  // Tên MỘC như nhánh collage ngay trên — cùng lý do, cùng bất biến hai-đường.
                  stem: photo.name || 'Canvas',
                  customer: nameTemplateRef.current.customer,
                  at: nameTemplateRef.current.at,
                  index,
                }),
                ...(canvasDesign ? { design: canvasDesign } : {}),
              };
            }
            const design = designRefs.get(photo.id);
            /* LỚP THEO KÊNH (P2-A) — NGANG HÀNG với `design`, không lồng vào: engine đọc
               `photo["designTheoKenh"][kenhId]` ở mức phần tử job và BỎ QUA `design` khi lô
               có kênh (app đã gộp doc của ảnh vào doc của kênh — dán cả hai là logo đúp). */
            const theoKenh = kenhRefs.get(photo.id);
            return {
              path: photo.path,
              params: frozenParams.get(photo.id) ?? ((photo.params ?? {}) as Record<string, unknown>),
              ...(theoKenh ? { designTheoKenh: theoKenh } : {}),
              /* TÊN FILE MONG MUỐN, gửi kèm TỪNG ẢNH (H4). `render_file` ĐÃ đọc
                 `photo["outName"]` (pipeline.py, vùng «H4: TÊN FILE THEO KHUÔN TỪNG ẢNH») và
                 công bố cờ 'outName' trong `/health.features` — nên hàng rào `tail === null`
                 chỉ còn đóng khi cờ đó vắng mặt: engine cũ chưa khởi động lại vẫn dựng tên
                 bằng `settings.suffix`, và một khuôn vượt-hậu-tố gửi tới nó sẽ ra một lô tên
                 khác hẳn bản xem trước. */
              outName: renderTemplate(nameTemplateRef.current.template, {
                stem: stemOf(photo.name ?? photo.path),
                customer: nameTemplateRef.current.customer,
                at: nameTemplateRef.current.at,
                index,
              }),
              ...(design ? { design } : {}),
            };
          }),
          {
            ...(outputDir ? { outputDir } : {}),
            /* KHÔNG BAO GIỜ gửi suffix rỗng. Engine mới đọc `outName` từng ảnh nên suffix chỉ
               là đường lui — nhưng một engine CŨ bỏ qua outName và dựng tên bằng CHÍNH suffix
               này: suffix rỗng khi đó là file xuất TRÙNG TÊN GỐC, và nếu outputDir là chính
               thư mục ảnh thì nó ĐÈ ẢNH GỐC. `_retouched` là lưới đỡ cho ca khuôn vượt-hậu-tố. */
            suffix: suffixNow ?? '_retouched',
            format: active.format,
            ...(active.format === 'jpg' ? { quality: active.quality } : {}),
            // Chroma JPEG (EN-07): chỉ gửi khi người dùng ép hẳn một bên VÀ engine có cờ —
            // vắng thì engine tự 4:4:4 ở quality ≥ 90. CHÉP CÙNG DÒNG với `startExport` (⌘E).
            ...(active.format === 'jpg' && active.jpegChroma && jpegChromaOkRef.current
              ? { jpegChroma: active.jpegChroma }
              : {}),
            /* MỨC EXIF. Chỉ gửi khi KHÁC `copy` và engine có cờ — vắng trường là payload trùng TỪNG
               BYTE, đúng hợp đồng `JobSettings.exifOut`. Gửi cả trên đường NHIỀU KÊNH: ở đó nó là mức
               MẶC ĐỊNH của lô, kênh nào khai riêng thì đè lên (engine `_ghi_theo_kenh`). */
            ...(exifOutOkRef.current && (active.exifOut ?? 'copy') !== 'copy'
              ? { exifOut: active.exifOut }
              : {}),
            /* PHÓNG TO AI. Chỉ gửi khi CÒN TRỌNG SỐ cho đúng tỉ lệ ấy (`upscaleTyLe` = câu trả lời
               của `GET /upscale` lúc mở hộp). Vắng ⇒ payload không có trường. Gửi cả trên đường NHIỀU
               KÊNH: nó là thiết lập của LƯỢT XUẤT (như `maxLongEdge`) — engine áp cho mọi kênh. */
            ...(active.upscale && upscaleTyLeRef.current.includes(active.upscale)
              ? { upscale: active.upscale }
              : {}),
            /* LÀM NÉT ĐẦU RA (HM-RT-03). Chỉ trên ĐƯỜNG MỘT KÊNH, chỉ khi khác `tat` và engine có
               cờ — vắng trường ⇒ payload trùng TỪNG BYTE bản trước. Lô chạy khuôn thì KHÔNG gửi
               mức lô: hàng này bị giấu ở đó, và một mức lô vô hình sẽ lọt xuống mọi kênh không
               khai riêng (engine cho kênh THỪA KẾ lô) — mức là của từng kênh, gửi ở `kenh[]`. */
            ...(lamNetXuatOkRef.current && kenhNow.length === 0 && (active.lamNetXuat ?? 'tat') !== 'tat'
              ? { lamNetXuat: active.lamNetXuat }
              : {}),
            // Công tắc CẢ LÔ. Gửi cả khi bật: `settings.design === false` là đường tắt của
            // `design.wanted()`, còn `true` là lời khẳng định app đã gửi lớp cho ảnh nào cần.
            design: designRefs.size > 0 || kenhRefs.size > 0,
            ...(longEdge !== null ? { maxLongEdge: longEdge } : {}),
            ...(fastOn ? { fastResize: true } : {}),
            /* KHUÔN NHIỀU KÊNH. Có mặt ⇒ engine bỏ qua `format`/`quality`/`jpegChroma` cấp settings
               và lấy của từng kênh; `maxLongEdge` lúc ấy là khổ NẠP của một lượt pipeline (= cạnh dài
               lớn nhất của bộ), không phải khổ file. */
            ...(kenhNow.length > 0
              ? {
                  kenh: kenhNow.map((k) => ({
                    id: k.id,
                    thuMucCon: k.thuMucCon,
                    maxLongEdge: k.canhDai,
                    tiLe: k.tiLe,
                    kieuVua: k.kieuVua,
                    mauVien: k.mauVien ?? null,
                    format: k.dinhDang,
                    quality: k.chatLuong,
                    jpegChroma: k.jpegChroma,
                    // Vắng cờ ⇒ KHÔNG gửi: engine cũ bỏ qua trường lạ, và một trường bị bỏ qua
                    // trông giống hệt một trường đã có tác dụng khi nhìn từ payload.
                    ...(exifOutOkRef.current ? { exifOut: k.exifOut } : {}),
                    // HM-RT-03: chỉ gửi mức BẬT — vắng = `tat` (không có mức lô nào để thừa kế).
                    ...(lamNetXuatOkRef.current && k.lamNetXuat && k.lamNetXuat !== 'tat'
                      ? { lamNetXuat: k.lamNetXuat }
                      : {}),
                  })),
                }
              : {}),
            // HM-KT-05: engine giữ sổ lô bền — app/engine chết giữa lô thì mở lại CHẠY TIẾP được.
            // CHÉP CÙNG DÒNG với `startExport` (⌘E).
            soLo: true,
          },
        );
        /* ── HỘP ĐÃ CHẾT TRONG LÚC `POST` BAY ────────────────────────────────────────────────
           `id` đã về = job TỒN TẠI bên engine và đang nghiến máy, còn component đã chết (state theo
           dõi chết theo, nút Dừng trên Header không với tới) ⇒ huỷ ngay tại đây, không `return` câm.
           Không mâu thuẫn với «Hide» (giữ job chạy): ở đó job đã lên màn hình và người dùng BIẾT;
           ở đây job chưa từng hiện ra một giây nào. */
        if (!liveRef.current) {
          void cancelJob(created.id).catch(() => {});
          return;
        }

        // Lô ĐÃ GỬI (sau khi nhấc collage rỗng/không gửi được), không phải lô được đưa vào —
        // «thử lại các ảnh chưa xong» phải đếm trên đúng những mục engine thật sự nhận.
        batchRef.current = sendBatch;
        // CHỈ lấy `id` từ 202. `state`/`total` ở đó là một cuộc đua với worker.
        setJob({
          id: created.id,
          state: 'queued',
          done: 0,
          total: sendBatch.length,
          error: null,
          outputs: [],
          skipped: [],
          soFile: 0,
          byteDaGhi: 0,
          frac: 0,
          stage: null,
          currentPath: null,
          startedAt: Date.now(),
          transport: 'sse',
        });
        setNow(Date.now());
        // Người gọi phải huỷ preview ở đây: hàng đợi export đang chạy trên ảnh 44.8 MP, để
        // preview tranh CPU với nó là cả hai cùng chậm.
        onJobStarted?.(created.id);
        void follow(created.id);
        // Đồng hồ đối chiếu chạy NGAY, song song với luồng sự kiện — xem `startPolling`. Đây là
        // hàng rào bảo đảm «job kết thúc ở engine ⇒ hộp thoại kết thúc theo», không phụ thuộc
        // vào việc khung `done` có tới nơi hay không.
        startPolling(created.id, 'sse');

        /* ── CỬA BIA MỘ SỐ 2: ĐÃ GỬI RỒI ────────────────────────────────────────────────────
           Cú Huỷ rơi vào khoảnh `await createJob` — job ĐÃ tồn tại, nên đi đường huỷ thường. Đặt SAU
           khi `follow`/`startPolling` đã mắc (`stop()` cần khung `done` để chốt trạng thái cuối).
           Truyền THẲNG `id`: `jobRef` chỉ được gán lúc RENDER, `stop()` không tham số sẽ thấy `null`. */
        if (daHuyLuot(luot)) void stopRef.current?.(created.id);
      } catch (error: unknown) {
        /* CA DỪNG THEO Ý NGƯỜI DÙNG, không phải ca hỏng: `chotHuy()` ném ra đây. Im lặng —
           người vừa bấm Huỷ không cần một dòng đỏ kể lại việc họ vừa làm; màn hình tự về lại
           màn cài đặt vì `starting` tắt trong `finally`. */
        if (daHuyLuot(luot)) return;
        if (!liveRef.current) return;
        setStartError(error instanceof Error ? error.message : String(error));
      } finally {
        if (liveRef.current) {
          setStarting(false);
          setLayerStep(null);
        }
      }
    },
    [
      active.format,
      active.quality,
      /* Thân hàm đọc `active.jpegChroma`, `active.exifOut`, `active.upscale` và `fastOn` để dựng
         payload — thiếu trong mảng phụ thuộc là bấm Xuất sau khi đổi một ô gửi đi bộ cài đặt CŨ, im
         lặng. `check:anh` đo payload chứ không đo closure dựng ra nó. */
      active.jpegChroma,
      active.exifOut,
      active.upscale,
      active.lamNetXuat,
      fastOn,
      docs,
      longEdge,
      // Quality của mục collage đọc thẳng `sizeId` — vào deps để cú bấm sau khi đổi «Khổ ảnh»
      // không dùng một closure cũ còn nhớ khổ trước.
      sizeId,
      withDesign,
      outputDir,
      follow,
      onJobStarted,
      startPolling,
      stopPolling,
      t,
    ],
  );

  /* --- Huỷ -----------------------------------------------------------------------------------
   * Worker chỉ kiểm cờ huỷ GIỮA HAI ẢNH, nên ảnh đang chạy vẫn ghi xong — câu đó phải lên màn hình.
   *
   * LUẬT: NÚT HUỶ KHÔNG BAO GIỜ ĐƯỢC LÀ NÚT CHẾT. `DELETE /jobs/{id}` trả `{cancelled:false}` khi
   * job ĐÃ kết thúc (engine xong, UI còn tưởng đang chạy). Mọi ngả đều dẫn tới trạng thái CUỐI:
   * huỷ được thì chờ khung `done`; job đã xong thì hỏi lại trạng thái thật và áp vào; engine không
   * trả lời thì nói ra và vẫn thả người dùng khỏi màn đang-chạy.
   * ------------------------------------------------------------------------------------------ */
  const stop = React.useCallback(async (idVao?: string) => {
    /* `idVao` là cửa bia mộ số 2 gọi vào: ở đó `setJob` vừa chạy nhưng React CHƯA render, nên
       `jobRef.current` (chỉ gán lúc render) còn `null` và một `stop()` không tham số sẽ `return`
       câm — cú huỷ rơi vào khoảng không đúng một tầng sâu hơn. Nút bấm trên màn hình vẫn gọi
       `stop()` trần và vẫn đọc `jobRef` như cũ. */
    const id = idVao ?? jobRef.current?.id;
    if (!id) return;
    setStopping(true);
    let accepted = false;
    try {
      accepted = (await cancelJob(id)).cancelled;
    } catch {
      /* Job có thể vừa kết thúc trước khi lệnh huỷ tới — không phải lỗi để báo, NHƯNG vẫn phải
         đi tiếp xuống khối đồng bộ bên dưới. `catch {}` rồi `return` là chính chỗ hỏng cũ. */
    }
    // Huỷ được nhận: worker sẽ dừng sau ảnh đang chạy và tự phát khung `done` state=cancelled.
    if (accepted) return;
    try {
      const fresh = await syncJob(id);
      if (!liveRef.current) return;
      setJob((previous) =>
        previous && previous.id === id
          ? fresh
            ? {
                ...previous,
                state: fresh.state,
                done: fresh.done,
                total: fresh.total || previous.total,
                error: fresh.error,
                outputs: fresh.outputs,
                soFile: Math.max(previous.soFile, fresh.outputCount ?? fresh.outputs.length),
                byteDaGhi: Math.max(
                  previous.byteDaGhi,
                  fresh.outputsTruncated
                    ? previous.byteDaGhi
                    : fresh.outputs.reduce((sum, o) => sum + o.bytes, 0),
                ),
                // Giữ luôn danh sách bỏ qua (X3) khi đồng bộ sau lệnh huỷ — cùng lệ đường poll.
                skipped: fresh.skipped ?? previous.skipped,
                currentPath: null,
                // Đồng bộ sau Huỷ thường là trạng thái CUỐI — frac ảnh dở không còn nghĩa.
                frac: 0,
                stage: null,
              }
            : // Engine không còn job này (đã khởi động lại) — người dùng vừa bấm Huỷ, nên
              // "đã huỷ" là câu đúng nhất nói được, và nó là một trạng thái CUỐI.
              { ...previous, state: 'cancelled', currentPath: null, frac: 0, stage: null }
          : previous,
      );
    } catch {
      if (!liveRef.current) return;
      setJob((previous) =>
        previous && previous.id === id && !TERMINAL.has(previous.state)
          ? {
              ...previous,
              state: 'failed',
              currentPath: null,
              error: t(
                'Could not reach the engine to confirm the cancel. Anything already written was left on disk.',
              ),
            }
          : previous,
      );
    }
  }, [t]);
  // Gán lúc RENDER (không qua effect): cửa bia mộ số 2 trong `start()` có thể nổ ngay trong nhịp
  // bấm đầu tiên, trước khi bất cứ effect nào kịp chạy — xem `stopRef` ở đầu component.
  stopRef.current = stop;

  /* --- ĐÓNG HỘP GIỮA KHÚC CHẬM CŨNG LÀ MỘT CÚ DỪNG ------------------------------------------
   * Mọi đường ra khỏi hộp — «Huỷ», dấu ×, Esc, bấm nền — đi qua đây. Trong khoảnh `starting`
   * (chưa có job) chúng phải CẮM BIA MỘ trước khi đóng.
   *
   * ĐÓNG = DỪNG, không «bàn giao cho thanh tiến độ Header»: nút Dừng ⌘E đọc `s.job` của store, còn
   * job này sống trong state CỤC BỘ của hộp (`exportRunState.ts`). Bàn giao thật là dời lô sang
   * `useStore.startExport` — payload khác (không kênh, không khuôn tên của hộp), tức xuất ra bộ
   * file KHÁC thứ vừa cấu hình. Nên: chưa gửi gì thì đừng gửi. Chữ trên nút khớp: khoảnh này ghi
   * «Huỷ»; «Ẩn» chỉ có ở màn TIẾN ĐỘ, nơi lô đã có id.
   */
  const dongHop = React.useCallback(() => {
    if (startingRef.current) huyLuotRef.current = luotRef.current;
    onClose();
  }, [onClose]);

  /* --- Đồng hồ, chỉ khi đang chạy ------------------------------------------------------------ */
  const running = job !== null && !TERMINAL.has(job.state);

  /* --- Công bố «đang có lô chạy» cho vỏ app ---------------------------------------------------
   * Guard đổi workspace của `App.tsx` không nhìn thấy `job` cục bộ này (nó chỉ thấy `s.job` của
   * đường ⌘E) — cờ module `exportRunState` là đường công bố, cùng khuôn `isBatchRunning` bên Cut.
   * Cleanup trả `false` vô điều kiện: nếu component chết trong lúc cờ còn bật (ErrorBoundary,
   * một đường unmount không đi qua guard) thì cửa đổi workspace không được kẹt khoá vĩnh viễn. */
  React.useEffect(() => {
    /* `|| starting`: khúc chậm TRƯỚC khi job có id cũng là «đang có lô chạy». Bỏ vế ấy là hở hai
       cửa: đổi workspace giữa lúc dựng lớp design (cây unmount, `POST /jobs` bay đi thành job KHÔNG
       AI HUỶ ĐƯỢC), và `isDialogExportRunning()` — cửa chặn lô thứ hai của gallery/album/⌘E. */
    setDialogExportRunning(running || starting);
    return () => setDialogExportRunning(false);
  }, [running, starting]);

  /* ĐỒNG HỒ CHỈ ĐỂ VẼ ⇒ NGỦ KHI BỊ CHE (§A-13). `now` chỉ nuôi con số «đã chạy … s»; lô xuất KHÔNG
     treo vào nó (vai canh chừng là vòng poll dưới). Lúc hiện lại `useNhipKhiHien` chạy ngay nên con
     số nhảy đúng, không lùi. */
  useNhipKhiHien(() => setNow(Date.now()), running, { msHien: 1000 });

  React.useEffect(() => {
    if (job && TERMINAL.has(job.state)) {
      stopPolling();
      streamRef.current?.abort();
      streamRef.current = null;
    }
  }, [job, stopPolling]);

  /* Lô kết thúc trong lúc hộp đang ẨN — badge % trên header vừa tắt là hết dấu vết, nên phải có
     MỘT LỜI. Một toast cho một job, khoá theo id; huỷ tay thì thôi. */
  const hiddenToastRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!job || !TERMINAL.has(job.state) || open) return;
    if (hiddenToastRef.current === job.id) return;
    hiddenToastRef.current = job.id;
    const push = useStore.getState().pushToast;
    if (job.state === 'done') {
      push(
        job.skipped.length > 0 ? 'warn' : 'ok',
        job.skipped.length > 0
          ? translate(getLang(), 'Exported {done}/{total} photos — {n} were skipped', {
              done: job.done, total: job.total, n: job.skipped.length,
            })
          : job.soFile === 1
            ? translate(getLang(), 'Exported 1 photo')
            : translate(getLang(), 'Exported {n} photos', { n: job.soFile }),
      );
    } else if (job.state === 'failed') {
      push('error', job.error ?? translate(getLang(), 'The export failed — open the Export dialog for details.'));
    }
  }, [job, open]);

  /* --- Báo tiến độ ra ngoài -------------------------------------------------------------------
   * Qua ref, và chỉ khi ảnh chụp tiến độ thật sự đổi: người gọi hầu như luôn truyền một lambda
   * mới mỗi lần render, và một effect phụ thuộc vào nó là một vòng lặp set-state.
   * ------------------------------------------------------------------------------------------ */
  const progressRef = React.useRef(onProgress);
  progressRef.current = onProgress;

  const jobId = job?.id ?? null;
  const jobState = job?.state ?? null;
  const jobDone = job?.done ?? 0;
  const jobTotal = job?.total ?? 0;
  const jobTransport = job?.transport ?? 'sse';
  const jobFrac = job?.frac ?? 0;
  const jobStage = job?.stage ?? null;
  /* Số FILE đã ghi — nguyên thuỷ, để effect báo tiến độ ở dưới không nhận một object mới mỗi
     lượt render. `outputs.length` chứ không `done`: xem `ExportProgress.soFile`. */
  const jobSoFile = job?.soFile ?? 0;

  /*
   * Đồng hồ cũng nhích theo MỖI TIN TỪ SERVER, không chỉ theo `setInterval`.
   *
   * Trình duyệt bóp `setInterval` xuống một lần mỗi phút khi tab chạy nền, nên một export chạy
   * trong lúc người dùng xem cửa sổ khác sẽ kết thúc với đồng hồ đứng ở "1 s" — đo được đúng
   * như vậy lúc kiểm thử. Mốc thời gian lấy theo tin cuối cùng nhận được thì không phụ thuộc
   * vào việc tab có được vẽ hay không.
   */
  React.useEffect(() => {
    setNow(Date.now());
  }, [jobDone, jobState]);

  React.useEffect(() => {
    progressRef.current?.(
      jobId && jobState
        ? {
            id: jobId,
            state: jobState,
            done: jobDone,
            total: jobTotal,
            transport: jobTransport,
            frac: jobFrac,
            stage: jobStage,
            soFile: jobSoFile,
          }
        : null,
    );
    // `jobFrac` trong deps = effect chạy theo nhịp tick (~4/giây) TRONG lúc export — rẻ: thân hàm
    // là một lời gọi ref.
  }, [jobId, jobState, jobDone, jobTotal, jobTransport, jobFrac, jobStage, jobSoFile]);

  /* --- Đóng bằng Escape ----------------------------------------------------------------------
     KHÔNG có handler ở đây: `DialogShell` giữ sổ ngăn xếp và chỉ hộp TRÊN CÙNG trả lời Escape —
     hộp sửa khuôn mount SAU nên đứng cuối sổ, một cú Escape đóng đúng nó. Cả bốn đường ra (Escape ·
     Huỷ · × · bấm nền) đi qua `dongHop` (là `onClose` vỏ nhận) — §N6-quater: đóng hộp giữa khúc
     `starting` là MỘT CÚ DỪNG. */

  if (!open) return null;

  /* --- Những con số hiện trên màn hình ------------------------------------------------------- */
  const count = photos.length;
  /* Canvas «Tạo mới từ đầu» KHÔNG chạy pipeline retouch — engine chỉ đổ nền rồi dán design,
     đo bằng phần trăm giây. Tách nó khỏi các phép nhân s/MP bên dưới: một lô CHỈ toàn canvas
     mà rơi vào đường lui «8–34 s/ảnh» là một lời doạ sai gấp trăm lần, và đường lui đó kích
     hoạt đúng ở lô ấy vì canvas không bao giờ có meta megapixel. */
  const canvasCount = photos.filter(
    (photo) => typeof photo.collage !== 'function' && photo.canvas !== undefined,
  ).length;
  const pipelineCount = count - canvasCount;
  const knownMp = photos.filter((photo) => typeof photo.mp === 'number');
  const totalMp = knownMp.reduce((sum, photo) => sum + (photo.mp ?? 0), 0);
  /* Qua `t()` — khoá `'{mp} MP total'`; ghép chuỗi Anh trần là màn Việt in «8.0 MP total». */
  const mpText =
    knownMp.length === count && count > 0 ? t('{mp} MP total', { mp: totalMp.toFixed(1) }) : null;

  /* Dòng số dưới ô "Khổ ảnh": px · MP · byte MỖI ẢNH. Lấy megapixel TRUNG BÌNH của lô — tổng
     thì to đến vô nghĩa với lô 40 ảnh, còn con số người ta thực sự hình dung được là "một file
     nặng bao nhiêu". Xem `designRender.outputMp` để biết vì sao giả định 3:2 tái tạo đúng bảng
     đo. */
  const avgMp = knownMp.length > 0 ? totalMp / knownMp.length : null;
  const outMp = outputMp(avgMp, longEdge);
  /* PHÓNG TO ĐI VÀO DÒNG BYTE — `outMp` là megapixel sau khi kẹp theo `longEdge`, KHÔNG mang hệ
     số phóng to; bỏ quên là in byte của một file KHÔNG TỒN TẠI (×2 lệch ~5×, ×4 ~16× vì chi phí
     theo DIỆN TÍCH). Dùng LẠI đúng công thức của `upscaleLine` — hai con số cho cùng một file tính
     bằng hai đường là hai con số sẽ lệch. `collageLine`/`canvasLine` không nhân hệ số này (khổ
     canvas). Còn hở ĐÚNG một ca: lô TRỘN (ảnh thường + collage) thì dòng chân nhân `perFileBytes
     × count` cho cả thành viên collage — ước THỪA, lệch về phía an toàn cho chỗ trống trên đĩa. */
  const upK = active.upscale ?? 1;
  const perFileBytes = estimateBytes(
    outMp === null ? null : outMp * upK * upK,
    active.format,
    active.quality,
  );

  /* ── SỐ CỦA KHUÔN NHIỀU KÊNH (P2-A) ───────────────────────────────────────────────────────
     Khung nguồn giả định 3:2 quy từ megapixel TRUNG BÌNH của lô — CÙNG giả định mà
     `designRender.outputMp` đã dùng để tái tạo đúng bảng đo §7.1, nên hai dòng số trên màn
     hình không nói hai thứ khác nhau. Đây là ƯỚC TÍNH và nó được in ra như ước tính; con số
     THẬT của từng ảnh do `khoKenh(khung thật, kênh)` tính lúc dựng watermark. */
  const nguonGiaDinh =
    avgMp !== null && avgMp > 0
      ? (() => {
          const w = Math.sqrt(avgMp * 1e6 * 1.5);
          return { w, h: w / 1.5 };
        })()
      : null;
  const kenhSo = dungKhuon
    ? kenhList.map((k) => {
        const kt = nguonGiaDinh ? khoKenh(nguonGiaDinh.w, nguonGiaDinh.h, k) : null;
        const mp = kt ? (kt.w * kt.h) / 1e6 : null;
        return {
          kenh: k,
          kho: kt,
          mp,
          bytes: mp !== null ? estimateBytes(mp, k.dinhDang, k.chatLuong) : null,
        };
      })
    : [];
  /* Bao nhiêu kênh của khuôn này KHÔNG chở thông tin máy ảnh. `strip` tính chung với `sach`:
     câu trên màn hình nói về «có rò hay không», và ở phía ấy hai mức là một. */
  const soKenhSach = dungKhuon ? kenhList.filter((k) => k.exifOut !== 'copy').length : 0;
  /* HM-RT-03 — bao nhiêu kênh của khuôn này làm nét đầu ra (cùng lối nói với `soKenhSach`). */
  const soKenhNet = dungKhuon ? kenhList.filter((k) => (k.lamNetXuat ?? 'tat') !== 'tat').length : 0;
  const soFileMoiAnh = dungKhuon ? Math.max(1, kenhList.length) : 1;

  /* ── KHỔ THẬT & ƯỚC LƯỢNG DUNG LƯỢNG CỦA TẤM GHÉP / CANVAS THIẾT KẾ ───────────────────────
     Dòng số trên kia theo luật ẢNH THƯỜNG (`longEdge`/`outputMp`). Collage & canvas KHÔNG chịu
     luật đó: `_render_collage_file` / nhánh canvas không chạy `_fit_export` hay phóng to AI, khổ
     file là đúng w×h đã dựng. Tính riêng kích thước nén ước lượng cho từng tấm bằng `estimateBytes`
     để cả dòng chi tiết lẫn dòng tổng ở chân hộp (kể cả lô thuần canvas hay lô trộn) đều có số
     dung lượng chính xác. Không `useMemo`: khối này nằm sau `if (!open) return null`. */
  const collageOuts = photos
    .map((photo) => photo.collage?.(sizeId === 'full' ? 'full' : 'canvas') ?? null)
    .filter((item): item is CollageJobItem => item !== null);
  const collageBiggest = collageOuts.reduce<CollageJobItem | null>(
    (best, item) => (best === null || item.w * item.h > best.w * best.h ? item : best),
    null,
  );
  const collageTotalBytes = collageOuts.reduce<number>(
    (sum, item) => sum + (estimateBytes((item.w * item.h) / 1e6, active.format, active.quality) ?? 0),
    0,
  );
  const collageBiggestBytes =
    collageBiggest !== null
      ? estimateBytes((collageBiggest.w * collageBiggest.h) / 1e6, active.format, active.quality)
      : null;
  const collageLine =
    collageBiggest === null
      ? null
      : collageOuts.length === 1
        ? [
            t('Collage: {w}×{h} px', { w: collageBiggest.w, h: collageBiggest.h }),
            collageBiggestBytes !== null ? `≈${formatBytes(collageBiggestBytes)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : [
            t('{n} collages · largest {w}×{h} px', {
              n: collageOuts.length,
              w: collageBiggest.w,
              h: collageBiggest.h,
            }),
            collageTotalBytes > 0 ? `≈${formatBytes(collageTotalBytes)}` : null,
          ]
            .filter(Boolean)
            .join(' · ');
  /* Khổ THẬT + ước lượng dung lượng của canvas — cùng lẽ với `collageLine` ngay trên: canvas xuất
     ở ĐÚNG spec w×h, không chịu luật `maxLongEdge`, nên nó tự nói khổ file và cỡ nén của mình. */
  const canvasOuts = photos
    .map((photo) => (typeof photo.collage !== 'function' ? (photo.canvas ?? null) : null))
    .filter((item): item is CanvasJobPayload => item !== null);
  const canvasBiggest = canvasOuts.reduce<CanvasJobPayload | null>(
    (best, item) =>
      best === null || item.canvas.w * item.canvas.h > best.canvas.w * best.canvas.h ? item : best,
    null,
  );
  const canvasTotalBytes = canvasOuts.reduce<number>(
    (sum, item) =>
      sum + (estimateBytes((item.canvas.w * item.canvas.h) / 1e6, active.format, active.quality) ?? 0),
    0,
  );
  const canvasBiggestBytes =
    canvasBiggest !== null
      ? estimateBytes(
          (canvasBiggest.canvas.w * canvasBiggest.canvas.h) / 1e6,
          active.format,
          active.quality,
        )
      : null;
  const canvasLine =
    canvasBiggest === null
      ? null
      : canvasOuts.length === 1
        ? [
            t('Canvas: {w}×{h} px', { w: canvasBiggest.canvas.w, h: canvasBiggest.canvas.h }),
            canvasBiggestBytes !== null ? `≈${formatBytes(canvasBiggestBytes)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : [
            t('{n} canvases · largest {w}×{h} px', {
              n: canvasOuts.length,
              w: canvasBiggest.canvas.w,
              h: canvasBiggest.canvas.h,
            }),
            canvasTotalBytes > 0 ? `≈${formatBytes(canvasTotalBytes)}` : null,
          ]
            .filter(Boolean)
            .join(' · ');
  // Lô TOÀN collage/canvas thì dòng của ảnh thường không nói về file nào cả — bỏ hẳn, đừng
  // đứng cạnh một con số đúng để làm nó khó tin.
  const plainPhotoCount = photos.filter(
    (photo) => typeof photo.collage !== 'function' && photo.canvas === undefined,
  ).length;
  const hasPlainPhoto = plainPhotoCount > 0;
  /* Tổng file & tổng byte: khi dùng khuôn, tấm ghép và canvas bỏ qua khuôn (chỉ ghi 1 file mỗi
     tấm); khi đơn kênh, cộng đúng từng loại để lô thuần canvas có ước lượng và lô trộn không nhân
     nhầm khổ ảnh thường cho canvas/collage. */
  const tongFile = dungKhuon
    ? plainPhotoCount * soFileMoiAnh + collageOuts.length + canvasOuts.length
    : count;
  const tongByte =
    kenhSo.reduce((sum, x) => sum + (x.bytes ?? 0), 0) * plainPhotoCount +
    collageTotalBytes +
    canvasTotalBytes;
  const tongByteDon =
    count > 0 && (plainPhotoCount === 0 || perFileBytes !== null)
      ? (perFileBytes ?? 0) * plainPhotoCount + collageTotalBytes + canvasTotalBytes
      : null;
  /* «ADDING A PRINT CHANNEL MAKES THE WHOLE SET MORE EXPENSIVE», as a number rather than a
     warning in words: running ONCE means running at the set's largest long edge, and cost follows
     AREA. 2560 is the reference of the «Fast» measurement table, so the factor is relative to it. */
  const heSoKho = dungKhuon && canhChay !== null ? Math.max(1, (canhChay / 2560) ** 2) : 1;
  const sizeLine = [
    ...(hasPlainPhoto
      ? [
          longEdge !== null ? `${longEdge} px` : t('original resolution'),
          outMp !== null ? `≈${outMp.toFixed(1)} MP` : null,
          perFileBytes !== null ? `≈${formatBytes(perFileBytes)}/${t('photo')}` : null,
        ]
      : []),
    collageLine,
    canvasLine,
  ]
    .filter(Boolean)
    .join(' · ');

  /* LÀM NÉT ĐẦU RA (HM-RT-03) — dòng nói bước ấy CÓ CHẠY với thiết lập đang chọn hay không. Ba ca
     nó không chạy là ba ca người dùng không đoán được: khổ gốc (không thu thì không có gì để bù),
     phóng to AI (bỏ qua có chủ ý), và — luôn luôn — khung xem (bước này chỉ có trong file). */
  const netLine = (() => {
    const muc = active.lamNetXuat ?? 'tat';
    if (muc === 'tat') return null;
    if (longEdge === null) return t('Full quality is not scaled down — no output sharpening');
    if (active.upscale) return t('Skipped: AI upscaling rebuilds detail itself');
    return t('Export only, when scaled down — not on the preview');
  })();

  /* KHỔ CUỐI + GIÁ PHẢI TRẢ, nói bằng SỐ: ×4 tốn ~12,5 s mỗi megapixel ẢNH VÀO trên CoreML
     (`retouch/upscale.py::MS_MOI_MPX`) — lô 300 ảnh đi từ vài phút lên hàng giờ. `text-warn-ink`:
     cảnh báo thời gian và dung lượng, cùng hạng dòng «ảnh trong suốt sẽ ghi PNG». */
  const upscaleGiaySoiMpx: Record<2 | 4, number> = { 2: 3.0, 4: 12.5 };
  const upscaleLine = (() => {
    const k = active.upscale;
    if (!k) return '';
    const canh = longEdge !== null ? `${longEdge * k} px` : t('{n}× the original resolution', { n: k });
    const mp = outMp !== null ? `≈${(outMp * k * k).toFixed(1)} MP` : null;
    // Thời gian THÊM, không phải tổng — tổng đã có dòng ước tính riêng ngay dưới.
    // CÙNG `outMp` với ước tính chính ngay dưới — hai con số cho cùng một việc mà tính bằng
    // hai công thức là hai con số sẽ lệch, và người đọc không biết tin cái nào.
    const them = outMp !== null
      ? t('+≈{s} per photo', { s: formatSeconds(outMp * upscaleGiaySoiMpx[k]) })
      : null;
    return [canh, mp, them].filter(Boolean).join(' · ');
  })();

  /* Time estimate from the batch's REAL megapixels; a batch without meta falls back to the range
     measured at 44.8 MP — see the note on `SECONDS_PER_MP_*`. «Nhanh» (fast) measured 2.1–3.4 s per
     photo and does NOT scale with MP: it runs directly at export size, so its cost is nearly flat
     per photo. Canvases add their OWN small flat range (background + design only, no pipeline) —
     see `canvasCount`: letting them into the multiplications above would promise half a minute
     for a photo that takes a moment. */
  const estimateLow =
    (fastOn
      ? pipelineCount * 2
      : avgMp !== null
        ? pipelineCount * avgMp * SECONDS_PER_MP_LOW
        : pipelineCount * SECONDS_PER_PHOTO_LOW) +
    canvasCount * 1;
  const estimateHigh =
    (fastOn
      ? pipelineCount * 4
      : avgMp !== null
        ? pipelineCount * avgMp * SECONDS_PER_MP_HIGH
        : pipelineCount * SECONDS_PER_PHOTO_HIGH) +
    canvasCount * 3;

  /* Ước tính CUỐI CÙNG in ra màn hình. Bằng ĐÚNG `estimateLow/High` khi không dùng khuôn
     (`heSoKho === 1`, `tongFile === count`) — một đường, hai ca, không có hai công thức để
     lệch. Phần cộng thêm là chi phí GHI mỗi file phụ: thu + dán watermark + encode, đo
     0,006–0,065 s cho `_fit_export` và ~0,1–0,2 s cho encode một tấm JPEG cỡ web. */
  /* PHÓNG TO cộng vào ước tính CHÍNH: bỏ sót là người dùng đọc «2–4 phút» rồi ngồi một tiếng. Chi
     phí theo khổ ẢNH VÀO bộ phóng to = khổ SAU `_fit_export` (`outMp`), KHÔNG phải `avgMp` (lô 44,8
     MP xuất 2560 px thì nhầm là hứa gấp 26 lần). Cộng cho MỌI file phải ghi (`tongFile`). */
  const upscaleGiay = active.upscale && outMp !== null
    ? outMp * upscaleGiaySoiMpx[active.upscale] * tongFile
    : 0;
  const uocThap = estimateLow * heSoKho + (tongFile - count) * 0.15 + upscaleGiay;
  const uocCao = estimateHigh * heSoKho + (tongFile - count) * 0.4 + upscaleGiay * 1.3;

  /* Byte đã ghi lấy từ SỔ CỘNG DỒN của `LocalJob`, không cộng lại `outputs` — danh sách ấy có
     thể chỉ còn 50 entry cuối ở lô nhiều kênh (xem `Job.outputsTruncated`), và cộng phần đuôi
     là in ra một con số nhỏ hơn sự thật trên đĩa. Lô một kênh: hai cách cho cùng con số. */
  const writtenBytes = job ? job.byteDaGhi : 0;
  const measuredMs = job && job.outputs.length > 0
    ? job.outputs.reduce((sum, output) => sum + output.ms, 0) / job.outputs.length
    : null;
  const elapsed = job ? (now - job.startedAt) / 1000 : 0;
  const remaining = job && measuredMs !== null ? ((job.total - job.done) * measuredMs) / 1000 : null;

  const finishedFolder =
    job && job.outputs.length > 0 ? dirName(job.outputs[job.outputs.length - 1]!.output) : null;
  /* «Còn bao nhiêu ảnh chưa xong» = ĐUÔI CỦA LÔ (worker chạy đúng thứ tự lô), không so path với
     `output.source` — `source` của tấm ghép là chuỗi `"collage"`, so path là mời xuất lại file vừa
     ghi. Số mục ĐÃ XỬ LÝ là `done + skipped.length` (`done` chỉ đếm ảnh thành công). */
  const pendingPhotos = job ? batchRef.current.slice(job.done + job.skipped.length) : [];
  /* Lô cho nút «Thử lại N ảnh bị bỏ qua» (X3): tra ngược danh sách engine kê về những
     `ExportPhoto` đã gửi. Khớp path TRƯỚC (chắc nhất — ảnh file nào cũng có); khớp-tên CHỈ cho
     mục KHÔNG path (collage/canvas): mục có path mà rơi về tên là hai thẻ nhớ cùng buổi chụp
     («/thẻ-1/IMG_0001.JPG» hỏng, «/thẻ-2/IMG_0001.JPG» đã xuất xong) kéo nhầm ảnh ĐÃ GIAO vào
     lô retry, và khuôn tên có {seq} sẽ đè file đúng bằng nội dung ảnh khác. Mục không khớp thì
     đành để ngoài — nút chỉ đếm số khớp được thật. */
  const skippedPhotos =
    job && job.skipped.length > 0
      ? batchRef.current.filter((p) =>
          job.skipped.some(
            (s) =>
              s.path !== undefined && s.path !== ''
                ? s.path === p.path
                : s.name === p.name || (p.path !== '' && s.name === baseName(p.path)),
          ),
        )
      : [];
  /* FILE ĐÃ BỊ ĐỔI TÊN « (n)»: engine đếm «X (2).jpg» khi thư mục ra đã có file trùng tên
     (`_dat_cho_xuat`) và khai qua `JobOutput.nameDeDup` — không nói ra thì người dùng đi tìm «X.jpg»
     trong Finder. Tính ở MỌI trạng thái cuối (lô huỷ giữa chừng vẫn đã ghi file đổi tên); `outputs`
     lúc job dừng đã ĐỦ kể cả khi engine cắt bớt (`syncJob(id, true)`). */
  const daDoiTen = job && !running ? job.outputs.filter((o) => (o.nameDeDup ?? 0) > 1) : [];

  /* DÒNG ƯỚC TÍNH ở CHÂN HỘP, cạnh nút Xuất — đúng chỗ người ta nhìn trước khi bấm; câu «thời gian
     thay đổi theo…» vào chấm «?». */
  /* DÒNG TÓM TẮT Ở CHÂN: «1 ảnh · JPG 95 · 2560 px · ước tính 2 s–4 s» — bao nhiêu · định dạng ·
     khổ · bao lâu. Tổng megapixel vào chấm «?» (dữ kiện của ước tính). Lô theo khuôn: tên khuôn + số
     file thay cho định dạng/khổ (thuộc từng kênh, cây ở thẻ trái đã kê). */
  const uocTinhDong = [
    count === 1 ? t('1 photo') : t('{count} photos', { count }),
    dungKhuon
      ? [
          khuon?.ten,
          `${t('{files} files', { files: tongFile })}${tongByte > 0 ? ` ≈ ${formatBytes(tongByte)}` : ''}`,
        ]
          .filter(Boolean)
          .join(' · ')
      : [
          active.format === 'jpg' ? `JPG ${active.quality}` : active.format.toUpperCase(),
          hasPlainPhoto ? (longEdge !== null ? `${longEdge} px` : t('original resolution')) : null,
          /* SỨC NẶNG CỦA LÔ — BYTE lên dòng chính (thứ người ta cân trước khi ghi vào thẻ nhớ),
             megapixel ở lại chấm «?». Đường khuôn đã có `≈ tongByte` ở nhánh trên. */
          tongByteDon !== null && tongByteDon > 0 ? `≈ ${formatBytes(tongByteDon)}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
    `${t('estimated')} ${formatSeconds(uocThap)}–${formatSeconds(uocCao)}`,
    /* ĐI ĐÂU — vế thứ tư: thân cuộn ở 1024×700 nên nơi đến trôi khỏi tầm mắt đúng lúc sắp bấm.
       Chỉ TÊN THƯ MỤC («có đúng thư mục không»); đường dẫn đầy đủ ở `title` ô «Lưu vào». */
    outputDir ? `→ ${outputDir.replace(/[\\/]+$/, '').split(/[\\/]/).pop()}` : `→ ${t('Desktop')}`,
  ]
    .filter(Boolean)
    .join(' · ');

  /* ── CHÂN HỘP GHIM ─────────────────────────────────────────────────────────────────────────
     Đang CÀI ĐẶT: chân CHUẨN của `DialogShell` (tóm tắt trái · Huỷ + Xuất phải) — cùng hình với
     hộp Tài liệu mới và Ghép ảnh mới. Có JOB: chân TỰ DỰNG vì nút đổi theo trạng thái (Mở thư
     mục · Thử lại · Huỷ/Ẩn · Xong). Chân do vỏ ghim, thân cuộn dưới nó: nút chính không bao giờ
     trôi khỏi tầm mắt ở 1024×700. */
  const tomTat =
    job === null ? (
      <>
        <span className="truncate" title={uocTinhDong}>{uocTinhDong}</span>
        {/* `placement="up"`: chấm ở đáy hộp, dưới nó là mép cửa sổ. */}
        <InfoDot label={t('About the estimate')} placement="up" align="start">
          {[mpText, t('Time varies with photo size and active editing layers.')].filter(Boolean).join(' · ')}
        </InfoDot>
      </>
    ) : undefined;
  const hanhDong =
    job === null ? (
      <>
        <Button onClick={dongHop}>{t('Cancel')}</Button>
        <Button
          variant="primary"
          /* CỠ MẶC ĐỊNH (32px) như mọi nút chân hộp. KHÔNG `text-label` gõ tay: `Button` tự chọn
             tracking theo chuỗi (T10). NHÃN VIẾT CÂU THƯỜNG ở cả hai ngôn ngữ — chuỗi viết hoa làm
             `trackingChoCaps` nới chữ, nút trông «to» hơn nút Huỷ cùng cỡ. */
          icon={<Upload />}
          /* Khuôn vượt-hậu-tố CHỈ khoá nút khi engine không có cờ 'outName' — callout ở thẻ
             trái nói rõ vì sao và cho một cú bấm về khuôn mặc định. */
          disabled={count === 0 || starting || headerJobRunning || (tail === null && !outNameOk)}
          onClick={() => void start(photos)}
        >
          {starting
            ? layerStep !== null
              ? t('Building design…')
              : t('Starting…')
            : count === 1
              ? t('Export 1 photo')
              : t('Export {count} photos', { count })}
        </Button>
      </>
    ) : undefined;
  const chanJob =
    job === null ? undefined : (
      <Toolbar grow wrap>
        <Toolbar wrap>
          {finishedFolder && onRevealPath ? (
            <Button icon={<FolderOpen />} onClick={() => onRevealPath(finishedFolder)}>
              {t('Open folder')}
            </Button>
          ) : null}
          {(job.state === 'failed' || job.state === 'cancelled') && pendingPhotos.length > 0 ? (
            <Button onClick={() => void start(pendingPhotos)}>
              {t('Retry the {n} unfinished', { n: pendingPhotos.length })}
            </Button>
          ) : null}
          {/* «Thử lại N ảnh bị bỏ qua» (X3) — TÁI DÙNG đúng `start()` của nút retry trên:
              lô mới chỉ gồm những mục khớp được với danh sách engine kê (xem `skippedPhotos`).
              Chỉ ở trạng thái `done`: job failed/cancelled đã có nút «chưa xong» ôm phần đuôi,
              hai nút cùng lúc là hai lời mời giẫm chân nhau. */}
          {job.state === 'done' && skippedPhotos.length > 0 ? (
            <Button onClick={() => void start(skippedPhotos)}>
              {t('Retry the {n} skipped', { n: skippedPhotos.length })}
            </Button>
          ) : null}
        </Toolbar>
        <Toolbar>
          {running ? (
            <>
              {/* Đỏ CHỈ khi cú bấm còn phá được thứ gì (luật §Đ): trong lúc `stopping` nút đã khoá và
                  lệnh dừng đã gửi — nó thôi đỏ, chỉ còn là một nút đang bận. */}
              <Button
                variant={stopping ? 'secondary' : 'danger'}
                disabled={stopping}
                onClick={() => void stop()}
              >
                {stopping ? t('Stopping…') : t('Cancel')}
              </Button>
              {/* `Hide` chỉ đóng hộp thoại. Job chạy tiếp, và nút Export trên header vẽ tiếp
                  thanh tiến độ nhờ `onProgress`. */}
              <Button onClick={onClose}>{t('Hide')}</Button>
            </>
          ) : (
            <Button
              variant="primary"
              icon={<Check />}
              onClick={() => {
                setJob(null);
                setStopping(false);
                onClose();
              }}
            >
              {t('Done')}
            </Button>
          )}
        </Toolbar>
      </Toolbar>
    );

  return (
    <>
      <DialogShell
        /* KHỔ HỘP THEO TRẠNG THÁI, bằng hai NẤC của khuôn: màn CÀI ĐẶT `xl` (896, bốn cụm thở được
           ở hai cột); màn TIẾN ĐỘ `md` (512) — một thanh chạy trong hộp 896px là 400px trống. */
        width={job === null ? 'xl' : 'md'}
        /* Phụ đề = MỤC ĐÍCH trong một dòng (bậc «tiêu đề & mục đích» của vòng 2) — chỉ ở màn
           cài đặt; màn tiến độ có tiêu đề trạng thái là đủ. */
        subtitle={job === null ? t('Photos · format · file names') : undefined}
        title={
          /* Tiêu đề nói đúng trạng thái hiện tại. Để nguyên «Đang xuất» trên một job đã xong là
             bắt người dùng đọc phần thân mới biết mình còn phải chờ hay không. */
          job === null
            ? t('Export photos')
            : running
              ? t('Exporting')
              : job.state === 'done'
                ? t('Exported')
                : job.state === 'cancelled'
                  ? t('Cancelled')
                  : t('Export failed')
        }
        aside={
          job && job.transport === 'poll' ? (
            <Chip tone="amber" size="micro" title={t('The event stream dropped; falling back to polling')}>
              {t('POLLING')}
            </Chip>
          ) : null
        }
        onClose={dongHop}
        closeLabel={t('Close')}
        footer={chanJob}
        summary={tomTat}
        actions={hanhDong}
      >
        {job === null ? (
          <>
            {/* ==================== CÀI ĐẶT — BA NHÓM, BA TẤM THẺ ====================
                BA nhóm = BA thẻ, ranh giới là MẶT THẺ chứ không phải một con số khe:
                  THẺ 1 «Ảnh sẽ xuất»       ba ô phạm vi CÓ ẢNH THẬT + công tắc «Chỉ ảnh Giữ».
                  THẺ 2 «Nơi lưu & tên file» thư mục (+ cây kênh khi dùng khuôn) · khuôn tên · chip
                                             chèn · xem trước tên trong một ô CHÌM.
                  THẺ 3 «Tuỳ chọn xuất»      khuôn xuất · định dạng & khổ · phóng to · kèm design ·
                                             Nâng cao.
                  CHÂN  «12 ảnh · JPG 95 · 2560 px · ước tính 24 s–48 s» + Huỷ / Xuất N ảnh.

                KHUNG CỘT LÀ `DialogColumns`/`DialogColumn` CỦA HỆ (§Q12): cùng khe 16, cùng hai ngưỡng
                container 560/820 với các hộp khác. Tỉ lệ 14:13 nghiêng về cột trái để hàng chip token
                tiếng Anh đứng một hàng.
                HAI CỘT CAO BẰNG NHAU (`stretch` + thẻ cuối `grow`): không để lại mảng canvas trần. */}
            <DialogColumns
              wide="@min-[820px]:grid-cols-[minmax(0,14fr)_minmax(0,13fr)]"
              className="items-stretch"
            >
              {/* ── CỘT TRÁI: hai thẻ, «chọn ảnh» rồi «nơi lưu và tên file» ───────────────── */}
              <DialogColumn stretch>
              <Card padding="sm" className="flex flex-col gap-2 rounded-control p-3 shadow-none">
                {/* PHẠM VI LÔ — ba ô `role="radio"` trong `radiogroup` «Ảnh sẽ xuất», ô CÓ ẢNH THẬT
                    (`ThePhamVi`, xem đầu file). Ô 0 tấm MỜ VÀ KHOÁ với `title` nói lý do.
                    Đầu mục mang SỐ CỦA LÔ THẬT (`count`): sau «Chỉ ảnh Giữ», số trong ô phạm vi và
                    số sẽ xuất là hai con số khác nhau. */}
                {scope !== undefined && onScopeChange && scopeCounts ? (
                  <>
                    <DialogStep
                      step={1}
                      actions={
                        count > 0 ? (
                          <Chip size="micro" tone="blue">
                            {t(count === 1 ? '{n} photo' : '{n} photos', { n: count })}
                          </Chip>
                        ) : undefined
                      }
                    >
                      {t('Photos to export')}
                    </DialogStep>
                    <PresetGrid cols={3} role="radiogroup" aria-label={t('Photos to export')}>
                      {([
                        {
                          value: 'current',
                          label: t('Current photo'),
                          n: scopeCounts.current,
                          title:
                            scopeCounts.current === 0
                              ? t('No photo is open')
                              : t('Only the photo open in the viewer'),
                        },
                        {
                          value: 'selected',
                          label: t('Selected'),
                          n: scopeCounts.selected,
                          title:
                            scopeCounts.selected === 0
                              ? t('Nothing is selected in the filmstrip')
                              : t('The photos selected in the filmstrip'),
                        },
                        {
                          value: 'edited',
                          label: t('Edited'),
                          n: scopeCounts.edited,
                          title:
                            scopeCounts.edited === 0
                              ? t('No photo has been edited yet')
                              : t('Every photo that has edits'),
                        },
                      ] as const).map((the) => (
                        <ThePhamVi
                          key={the.value}
                          label={the.label}
                          n={the.n}
                          thumb={scopeThumbs?.[the.value]?.[0]}
                          title={the.title}
                          disabled={the.n === 0}
                          selected={scope === the.value}
                          onClick={() => onScopeChange(the.value)}
                        />
                      ))}
                    </PresetGrid>

                    {/* ── «CHỈ XUẤT ẢNH GIỮ» — bước hai của cùng một câu: «lấy từ đâu» rồi «bỏ ai
                        ra». CẢ HÀNG là một `<button>`, `<Switch>` chỉ VẼ bên trong. SỐ LÀ HAI VẾ,
                        luôn luôn («12 / 300»). TẮT khi phạm vi không có tấm GIỮ nào. Cờ `Flag` =
                        đúng icon dải phim đóng dấu GIỮ. */}
                    {onKeptOnlyChange ? (
                      <button
                        type="button"
                        aria-pressed={keptOnly}
                        title={
                          keptCount === 0
                            ? t('No photo in this batch is marked KEEP')
                            : t('Leave out everything not marked KEEP — the files on disk are untouched either way')
                        }
                        disabled={keptCount === 0 && !keptOnly}
                        onClick={() => onKeptOnlyChange(!keptOnly)}
                        className={cn(
                          'flex min-h-control-sm w-full items-center gap-2 rounded-control text-left transition-colors',
                          'disabled:cursor-not-allowed disabled:opacity-50',
                        )}
                      >
                        <Flag
                          aria-hidden="true"
                          className={cn('size-3.5 shrink-0', keptOnly ? 'fill-current text-brand' : 'text-ink-mute')}
                        />
                        <span className="min-w-0 flex-1 text-body text-ink">
                          {t('Only the photos marked KEEP')}
                        </span>
                        <span className="shrink-0 text-caption tabular-nums text-ink-soft">
                          {t('{n} of {total}', { n: keptCount, total: keptTotal })}
                        </span>
                        <Switch name="" on={keptOnly} />
                      </button>
                    ) : null}
                  </>
                ) : null}
              </Card>

              {/* ── THẺ 2: NƠI LƯU & TÊN FILE ────────────────────────────────────────────────
                  `grow` để thẻ dưới ăn hết phần chiều cao còn thừa của cột khi cột phải cao hơn —
                  chỗ thừa ấy thuộc về một mặt thẻ, không thành một mảng canvas trần. */}
              <Card padding="sm" className="flex grow flex-col gap-3 rounded-control p-3 shadow-none">
                {/* ── LƯU VÀO (không chọn thì xuất ra Desktop) ─────────────────────────────────────
                    Ô đường dẫn đọc-chỉ cùng khuôn `PathField`; bản trình duyệt không có hộp chọn thư
                    mục HĐH nên ô gõ tay giữ nguyên. Nút «Desktop» đặt `null` (engine hiểu null =
                    Desktop), chỉ hiện khi ĐANG lệch mặc định. Cả hàng một chiều cao control `md`. */}
                <DialogStep step={2}>{t('Where to save & file name')}</DialogStep>
                <div className="flex flex-col gap-2">
                  {/* NHÃN «Lưu vào» ĐỨNG TRONG HÀNG (một hàng nhãn riêng là 24px — đúng phần chênh giữa
                      hộp vừa 1024×700 và hộp phải cuộn). Nhãn `shrink-0`, ô đường dẫn `flex-1`. */}
                  <div className="flex items-center gap-2">
                    <SectionLabel size="xs" className="shrink-0">{t('Save to')}</SectionLabel>
                    {isDesktop() || !onOutputDirChange ? (
                      <div
                        className="flex h-control-md min-w-0 flex-1 items-center rounded-control bg-sunken px-3"
                        title={outputDir ?? undefined}
                      >
                        <span
                          className={cn(
                            'min-w-0 flex-1 truncate',
                            outputDir ? 'text-mono text-ink' : 'text-caption text-ink-soft',
                          )}
                        >
                          {outputDir ?? t('Desktop (default)')}
                        </span>
                      </div>
                    ) : (
                      <Input
                        mono
                        className="flex-1"
                        value={outputDir ?? ''}
                        placeholder={t('Desktop (default)')}
                        spellCheck={false}
                        aria-label={t('Output folder')}
                        onChange={(event) =>
                          // Ô rỗng = quay về mặc định (`null`), không phải một thư mục tên rỗng.
                          onOutputDirChange(event.currentTarget.value || null)
                        }
                      />
                    )}
                    {outputDir !== null && onOutputDirChange ? (
                      <Button
                        aria-label={t('Back to the default folder')}
                        title={t('Back to the default folder')}
                        onClick={() => onOutputDirChange(null)}
                      >
                        Desktop
                      </Button>
                    ) : null}
                    {onChooseOutputDir ? (
                      <Button icon={<FolderOpen />} onClick={onChooseOutputDir}>
                        {t('Choose…')}
                      </Button>
                    ) : null}
                  </div>

                  {/* CÂY THƯ MỤC CỦA KHUÔN (P2-A) treo ngay dưới ô thư mục — nó trả lời «bấm Xuất
                      thì trên đĩa mọc ra cái gì», tức nó nói về LƯU ĐÂU, không về khuôn. Bốn dòng
                      nhắc kèm (giá kênh in, khổ gốc, số file, collage) đi cùng cây. */}
                  {dungKhuon ? (
                    <BangKenh rows={kenhSo} soAnh={count} tongFile={tongFile} />
                  ) : null}
                  {dungKhuon && canhChay !== null && canhChay > 3200 ? (
                    <p className="text-caption text-ink-soft">
                      {t(
                        'This set includes a print channel, so every photo is processed at {px} px — the whole batch costs more than a web-only set. Adding a channel is never free.',
                        { px: canhChay },
                      )}
                    </p>
                  ) : null}
                  {dungKhuon && canhChay === null ? (
                    <p className="text-caption text-ink-soft">
                      {t(
                        'One channel keeps the original size, so the batch runs at full resolution and Fast export is off.',
                      )}
                    </p>
                  ) : null}
                  {dungKhuon && tongFile > NGUONG_CANH_BAO_FILE ? (
                    <p className="text-caption text-warn-ink">
                      {t('{files} files will be written. Check the folder has room.', {
                        files: tongFile,
                      })}
                    </p>
                  ) : null}
                  {dungKhuon && (collageOuts.length > 0 || canvasOuts.length > 0) ? (
                    <p className="text-caption text-warn-ink">
                      {t(
                        'Collages and canvases ignore the channels — each is written once, into the export folder itself.',
                      )}
                    </p>
                  ) : null}
                </div>

                {/* ==================== KHUÔN TÊN FILE ====================
                    Khuôn là câu ĐẦY ĐỦ, `templateTail()` tự quy về hậu tố khi engine đặt được —
                    mặc định `{name}_retouched`. «Lưu khuôn này» ở hàng nhãn; chip chèn mang nhãn
                    người, bấm chèn token vào CUỐI khuôn (mã token ở `title`); xem trước trên ẢNH
                    THẬT của lô ngay dưới. Khuôn đã lưu chỉ mọc khi có. */}
                <div className="flex flex-col gap-2">
                  <SectionLabel
                    size="xs"
                    id="export-name-template-label"
                    actions={
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={saved.some((x) => x.pattern === template)}
                        onClick={() => setSaved(saveTemplate(template))}
                      >
                        {t('Save this template')}
                      </Button>
                    }
                  >
                    {t('Filename template')}
                  </SectionLabel>
                  <Input
                    id="export-name-template"
                    mono
                    aria-labelledby="export-name-template-label"
                    value={template}
                    spellCheck={false}
                    onChange={(event) => applyTemplate(event.currentTarget.value)}
                  />
                  {/* HÀNG CHIP CHÈN — MỘT HÀNG: hai hàng chip dưới một ô nhập đọc ra là hai nhóm. Không
                      dấu «+» (vị trí + `title` «Chèn {name}» đã nói đủ), nhãn `text-label-lc`.
                      `flex-wrap` GIỮ LẠI làm lưới an toàn cho bản dịch dài hơn: gãy hàng vẫn hơn chip
                      bị cắt. `data-do-chip` là mỏ neo của máy đo, không phải kiểu dáng. */}
                  <div data-do-chip="" className="flex flex-wrap items-center gap-1">
                    {NAME_TOKENS.map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => applyTemplate(template + token)}
                        title={t('Insert {token}', { token })}
                        className="inline-flex h-control-chip shrink-0 items-center rounded-control bg-sunken px-2 text-label-lc text-ink-soft transition-colors hover:bg-brand-tint hover:text-ink"
                      >
                        {t(NHAN_TOKEN[token])}
                      </button>
                    ))}
                  </div>

                  {template.includes('{customer}') ? (
                    <div className="flex items-center gap-3">
                      <label className="min-w-0 flex-1 text-body text-ink" htmlFor="export-customer">
                        {t('Customer name')}
                      </label>
                      <Input
                        id="export-customer"
                        mono
                        className="w-52 flex-none"
                        value={customer}
                        spellCheck={false}
                        onChange={(event) => {
                          patchSettings({ customer: event.currentTarget.value });
                          storeCustomer(event.currentTarget.value);
                        }}
                      />
                    </div>
                  ) : null}

                  {/* ── XEM TRƯỚC TÊN — MỘT Ô CHÌM, HAI DÒNG, TÊN MỚI LÀ THỨ ĐẬM ─────────────
                      Ô `bg-sunken` (cùng mặt nền ô đường dẫn — «thứ SẼ nằm trên đĩa»), nhãn 10px
                      trong ô; tên GỐC `ink-mute`, mũi tên + TÊN MỚI `text-mono text-ink` (vế người
                      dùng cần kiểm). `title` đọc lại đủ hai vế khi hẹp. HAI dòng đủ thấy `{seq}` đếm
                      lên; tổng số ảnh chân hộp đã in. */}
                  {namePreview.length > 0 ? (
                    /* Nhãn đứng BÊN TRÁI hai dòng, không TRÊN chúng: một hàng nhãn riêng là +16px
                       cho thẻ quyết định chiều cao cả hộp. Ảnh mẫu D4 cũng đặt «Preview:» bên
                       trái. */
                    <div className="flex min-w-0 items-start gap-2 rounded-control bg-sunken px-2 py-1.5">
                      <SectionLabel size="xs" className="shrink-0 pt-1">
                        {t('Name preview')}
                      </SectionLabel>
                      <div className="flex min-w-0 flex-1 flex-col">
                        {/* HAI VẾ CÓ TRẦN RIÊNG, và vế PHẢI là vế được ưu tiên. Bản 2.6 để cả
                            dòng là MỘT chuỗi `truncate`: với một tên file 96 ký tự (buổi chụp đặt
                            tên theo tên khách + ngày + studio) vế TRÁI ăn hết dòng và dấu «→» lẫn
                            tên sẽ ra bị cắt sạch — tức bản xem trước không xem được đúng thứ nó
                            sinh ra để xem. Nay tên gốc trần 40% (`text-mono-sm ink-mute`, bậc 5),
                            tên sẽ ra ăn phần còn lại ở bậc 4 `text-mono text-ink`. `title` vẫn đọc
                            lại đủ cả hai vế. */}
                        {namePreview.map((row) => (
                          <p
                            key={row.from}
                            className="flex min-w-0 items-baseline gap-1.5"
                            title={`${row.from} → ${row.to}`}
                          >
                            <span className="min-w-0 max-w-[40%] truncate text-mono-sm text-ink-mute">
                              {row.from}
                            </span>
                            <span aria-hidden="true" className="shrink-0 text-mono-sm text-ink-mute">→</span>
                            <span className="min-w-0 flex-1 truncate text-mono text-ink">{row.to}</span>
                          </p>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {saved.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-caption text-ink-soft">{t('Saved templates')}</span>
                      {/* Khuôn đã lưu = `PresetCard sm` tự co (`w-auto`), cùng trạng thái chọn với
                          mọi ô mẫu; dấu × xoá là anh em của ô (primitive tự neo). */}
                      {saved.map((item) => (
                        <PresetCard
                          key={item.id}
                          size="sm"
                          className="w-auto pr-6"
                          label={item.pattern}
                          selected={item.pattern === template}
                          onClick={() => applyTemplate(item.pattern)}
                          onRemove={() => setSaved(removeTemplate(item.id))}
                          removeLabel={t('Delete this template')}
                        />
                      ))}
                    </div>
                  ) : null}

                  {/* HÀNG RÀO — CHỈ CÒN CHO ENGINE CŨ (không cờ 'outName'): khuôn vượt-hậu-tố bị
                      chặn kèm lý do. Giọng WARN chứ không error: khuôn không sai, engine chỉ chưa
                      được khởi động lại. */}
                  {tail === null && !outNameOk ? (
                    <Callout tone="warn">
                      <p>
                        {t(
                          'This engine build only adds a suffix after the original name, so the template must start with {name} and cannot use {seq}. Restarting the engine on the current build lifts this.',
                        )}
                      </p>
                      <Button size="sm" className="mt-2" onClick={() => applyTemplate(DEFAULT_NAME_TEMPLATE)}>
                        {t('Back to {name}_retouched')}
                      </Button>
                    </Callout>
                  ) : null}
                </div>
              </Card>
              </DialogColumn>

              {/* ── CỘT PHẢI: THẺ 3 «TUỲ CHỌN XUẤT» ─────────────────────────────────────── */}
              <DialogColumn stretch>
              <Card padding="sm" className="flex grow flex-col gap-4 rounded-control p-3 shadow-none">
                {/* ── KHUÔN XUẤT THEO KÊNH (P2-A) ─────────────────────────────────────────
                    Đứng ĐẦU thẻ vì nó QUYẾT ĐỊNH nhóm ngay dưới: chọn một khuôn là khổ/định
                    dạng/chất lượng thôi thuộc về cả lô và thuộc về TỪNG KÊNH. «Một file mỗi ảnh»
                    là một ô ngang hàng, không phải một nút «tắt». Chỉ hiện khi engine công bố cờ
                    'kenhXuat' — xem `kenhXuatOk`. */}
                <DialogStep step={3}>{t('Export options')}</DialogStep>
                {kenhXuatOk ? (
                  <div className="flex flex-col gap-2">
                    <SectionLabel size="xs">{t('Export template')}</SectionLabel>
                    {/* «Sửa khuôn…» đứng CUỐI hàng chip chứ không ở hàng nhãn: nhãn giữ 14px thay
                        vì phình 28px vì một nút — 14px ấy là phần chênh giữa thẻ «Cách xuất» mở
                        Nâng cao vừa 1024×700 (634) và phải cuộn (648 > trần 644). */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PresetCard
                        size="sm"
                        className="w-auto"
                        label={t('One file per photo')}
                        selected={khuonId === null}
                        onClick={() => chonKhuon(null)}
                      />
                      {kho.khuon.map((x) => (
                        <PresetCard
                          key={x.id}
                          size="sm"
                          className="w-auto"
                          label={x.ten}
                          title={t('{n} channels', { n: x.kenhIds.length })}
                          selected={khuonId === x.id}
                          onClick={() => chonKhuon(x.id)}
                        />
                      ))}
                      <Button size="sm" variant="ghost" onClick={() => setMoKhoDialog(true)}>
                        {t('Edit templates…')}
                      </Button>
                    </div>
                    {/* Id TREO — buổi chụp chép sang máy khác, hoặc khuôn đã bị xoá. Không ném, không
                        tự xoá tham chiếu: chạy như thường VÀ nói ra một dòng. */}
                    {khuonMat ? (
                      <p className="text-caption text-warn-ink">
                        {t('The template this session remembered is no longer on this machine — exporting one file per photo instead.')}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {/* ── ĐỊNH DẠNG & KHỔ ─────────────────────────────────────────────────────
                    Mỗi hàng là một `SettingRow` (nhãn · control · chấm «?» khi có gì đáng giải
                    thích); `px-0` vì hàng đứng trong thẻ có lề riêng. CẢ CỤM đổi thành một dòng
                    nói rõ khi lô chạy theo khuôn: khi ấy mỗi kênh mang bộ của riêng nó — sửa ở
                    «Sửa khuôn…». */}
                <div className="flex flex-col gap-2">
                  <SectionLabel size="xs">{t('Format & size')}</SectionLabel>
                  {dungKhuon ? (
                    <>
                      <Callout tone="neutral">
                        {t('Size, format and quality now come from each channel of the template.')}
                      </Callout>
                      {/* MỘT DÒNG NÓI RÕ: đường khuôn không có công tắc EXIF chung — mức là của từng
                          kênh — nên chỗ này NÓI RA kết quả đã cộng lại. */}
                      {!exifOutOk ? (
                        <p className="text-caption text-warn">
                          {t('This engine build cannot strip camera info — every channel will carry the camera model and serial number. Restart the engine.')}
                        </p>
                      ) : soKenhSach > 0 ? (
                        <p className="text-caption text-ink-soft">
                          {t('{n} of {total} channels drop the camera info (maker note, body and lens serial number, GPS). Change it per channel in “Edit template…”.', {
                            n: soKenhSach,
                            total: kenhList.length,
                          })}
                        </p>
                      ) : (
                        <p className="text-caption text-ink-soft">
                          {t('Every channel keeps the full EXIF of the source photo, camera serial number included. Change it per channel in “Edit template…”.')}
                        </p>
                      )}
                      {/* HM-RT-03 — cùng lối «nói ra kết quả đã cộng lại» với dòng EXIF ngay trên;
                          im lặng khi không kênh nào bật (mặc định), vì khi ấy không có gì để báo. */}
                      {soKenhNet > 0 ? (
                        lamNetXuatOk ? (
                          <p className="text-caption text-ink-soft">
                            {t('{n} of {total} channels sharpen for output. Change it per channel in “Edit template…”.', {
                              n: soKenhNet,
                              total: kenhList.length,
                            })}
                          </p>
                        ) : (
                          <p className="text-caption text-warn">
                            {t('This engine build cannot sharpen for output — those channels export without it. Restart the engine.')}
                          </p>
                        )
                      ) : null}
                    </>
                  ) : (
                    <>
                      <SettingRow
                        label={t('Format')}
                        className="px-0"
                        control={
                          <SegmentedControl<ExportFormat>
                            value={active.format}
                            onChange={(format) => patchSettings({ format })}
                            options={[
                              { value: 'jpg', label: 'JPG', title: t('Smaller files, lossy') },
                              { value: 'png', label: 'PNG', title: t('Lossless, several times larger') },
                              /* TIFF 16-bit chỉ khi engine công bố 'tiff16' — engine cũ không biết «tiff». */
                              ...(tiff16Ok
                                ? [{ value: 'tiff' as const, label: 'TIFF 16-bit', title: t('16-bit lossless for print and retouching, very large files') }]
                                : []),
                            ]}
                          />
                        }
                      />

                      {active.format === 'tiff' ? (
                        <p className="text-caption text-ink-soft">
                          {t('16-bit LZW with sRGB profile — for print labs and further editing. Transparent photos are still written as PNG.')}
                        </p>
                      ) : null}

                      {hasTransparent && active.format !== 'png' ? (
                        <p className="text-caption text-warn-ink">
                          {t(
                            'Some photos use a transparent background. Those will be written as PNG regardless — JPEG cannot carry transparency.',
                          )}
                        </p>
                      ) : null}

                      {/* Chất lượng chỉ tồn tại cho JPG — PNG đi đường `IMWRITE_PNG_COMPRESSION`. */}
                      {active.format === 'jpg' ? (
                        <Slider
                          label={t('Quality')}
                          min={60}
                          max={100}
                          step={1}
                          value={active.quality}
                          onChange={(quality) => patchSettings({ quality })}
                          aria-label={t('JPEG quality')}
                        />
                      ) : null}

                      {/* Dòng số «2560 px · ≈8.7 MP · ≈2.1 MB/ảnh» = GIÁ TRỊ đang có hiệu lực, thường trực
                          (không vào chấm «?»). Đứng DƯỚI hàng, trọn bề ngang — dưới nhãn thì gãy làm
                          hai trong cột thẻ hẹp. */}
                      <SettingRow
                        label={t('Image size')}
                        className="px-0"
                        control={
                          <SegmentedControl<ExportSizeId>
                            value={sizeId}
                            onChange={(size) => patchSettings({ size })}
                            options={[
                              { value: 'medium', label: t('Medium'), title: '2560 px' },
                              { value: 'large', label: t('Large'), title: '3200 px' },
                              { value: 'full', label: t('Full quality'), title: t('Original resolution') },
                            ]}
                          />
                        }
                      />
                      {/* DÒNG SỐ CANH PHẢI, bậc 5 (`text-mono-sm text-ink-mute`): nằm dưới CHÍNH control
                          nó nói về, mờ hơn một bậc — canh trái thì mắt đọc ra một hàng thứ ba. */}
                      {sizeLine ? (
                        <p className="truncate text-right text-mono-sm text-ink-mute" title={sizeLine}>{sizeLine}</p>
                      ) : null}

                      {/* ── PHÓNG TO BẰNG AI — NGAY DƯỚI «Khổ ảnh» vì hai hàng là MỘT phép tính: khổ
                          cuối = khổ ảnh × tỉ lệ. BA CỬA cùng mở thì hàng mới mọc (`upscaleOk` cờ
                          engine · `upscaleTyLe` trọng số trên đĩa · `hasPlainPhoto`). Rỗng trọng số
                          thì một dòng chỉ chỗ tải — giải thích một thứ VẮNG MẶT. */}
                      {upscaleOk && hasPlainPhoto ? (
                        upscaleTyLe.length > 0 ? (
                          <>
                            <SettingRow
                              label={t('AI upscaling')}
                              info={t('Rebuilds detail with Real-ESRGAN — slower, larger files')}
                              className="px-0"
                              control={
                                <SegmentedControl<'off' | '2' | '4'>
                                  value={active.upscale ? (String(active.upscale) as '2' | '4') : 'off'}
                                  onChange={(v) => patchSettings({ upscale: v === 'off' ? undefined : (Number(v) as 2 | 4) })}
                                  options={[
                                    { value: 'off', label: t('Off'), title: t('Export at the size above') },
                                    ...upscaleTyLe.map((s2) => ({
                                      value: String(s2) as '2' | '4',
                                      label: `×${s2}`,
                                      title: t('Rebuilds detail with Real-ESRGAN — slower, larger files'),
                                    })),
                                  ]}
                                />
                              }
                            />
                            {active.upscale ? (
                              /* Cùng vị trí với dòng số của «Khổ ảnh» — chú thích của control ngay
                                 trên, canh phải. Giọng WARN giữ nguyên: nó cảnh báo file to ra. */
                              <p className="truncate text-right text-mono-sm text-warn-ink" title={upscaleLine}>{upscaleLine}</p>
                            ) : null}
                          </>
                        ) : (
                          <p className="text-caption text-ink-soft">
                            {t('AI upscaling ×2/×4 needs a one-time 128 MB download — Config Hub › Retouch.')}
                          </p>
                        )
                      ) : null}

                      {/* ── LÀM NÉT ĐẦU RA (HM-RT-03) — dưới «Khổ ảnh»/«Phóng to» vì cả ba
                          hàng nói về khổ CUỐI của file. Chỉ mọc khi engine có cờ và lô có ảnh
                          thường (collage/canvas không đi `_fit_export`). Lời giảng vào chấm «?»;
                          dòng dưới hàng là TRẠNG THÁI (có chạy hay không), không phải lời giảng. */}
                      {lamNetXuatOk && hasPlainPhoto ? (
                        <>
                          <SettingRow
                            label={t('Output sharpening')}
                            info={t('Restores the crispness lost when a large photo is scaled down to the export size — brightness only, along edges only, so smoothed skin stays smooth. Runs only when the file comes out smaller than the edited photo; the preview never shows it; skipped with AI upscaling.')}
                            className="px-0"
                            control={
                              <SegmentedControl<LamNetXuat>
                                value={active.lamNetXuat ?? 'tat'}
                                onChange={(lamNetXuat) => patchSettings({ lamNetXuat })}
                                options={[
                                  { value: 'tat', label: t('Off') },
                                  { value: 'web', label: t('Web'), title: t('Light, for screens: web, Facebook, Zalo') },
                                  { value: 'in', label: t('For print'), title: t('Stronger, for prints — paper softens fine detail') },
                                ]}
                              />
                            }
                          />
                          {netLine ? (
                            <p className="truncate text-right text-mono-sm text-ink-mute" title={netLine}>{netLine}</p>
                          ) : null}
                        </>
                      ) : null}
                    </>
                  )}

                  {/* ==================== INCLUDE DESIGN ====================
                      Ẩn HẲN khi không ảnh nào trong lô có design: một công tắc không có tác dụng là
                      một công tắc dạy người dùng bỏ qua mọi công tắc. Cùng khuôn hàng với «Chỉ ảnh
                      Giữ» ở thẻ trái: nhãn · hai vế số · công tắc. */}
                  {designPhotos.length > 0 ? (
                    <button
                      type="button"
                      aria-pressed={active.withDesign ?? true}
                      title={
                        designPhotos.length === count
                          ? t('Every photo in this batch has design layers')
                          : t('{n} of {total} photos have design layers', {
                              n: designPhotos.length,
                              total: count,
                            })
                      }
                      onClick={() => patchSettings({ withDesign: !(active.withDesign ?? true) })}
                      className="flex min-h-control-sm w-full items-center gap-3 rounded-control text-left transition-colors"
                    >
                      <span className="min-w-0 flex-1 text-body text-ink">{t('Include design')}</span>
                      <span className="shrink-0 text-caption tabular-nums text-ink-soft">
                        {designPhotos.length}/{count}
                      </span>
                      <Switch name="" on={active.withDesign ?? true} />
                    </button>
                  ) : null}
                </div>

                {/* ==================== NÂNG CAO — CHỈ CÒN MÀU · EXIF · TỐC ĐỘ ====================
                    Ba thứ thật sự phụ/kỹ thuật, đóng mặc định, summary nêu tên ba thứ để không phải
                    mở ra mới biết. Nội dung, cờ engine và luật hiện/ẩn từng hàng giữ NGUYÊN. Tone
                    plain (không khay chìm): thẻ đã là một lớp, khay chìm trong thẻ là lớp thứ hai.
                    Vắng khi lô chạy theo khuôn: các ô này thuộc TỪNG KÊNH, sửa ở «Sửa khuôn…». */}
                {!dungKhuon ? (
                  <Disclosure
                    summary={
                      <span className="flex min-w-0 items-center gap-2">
                        <span>{t('Advanced')}</span>
                        <span className="truncate text-ink-mute">{t('Color · metadata · speed')}</span>
                      </span>
                    }
                  >
                    {/* `gap-0`, không `gap-1`: ba hàng đã tự mang lề (`min-h-control-sm` + `py-1`),
                        và 8px này là phần chênh giữa thẻ mở Nâng cao vừa 1024×700 (trần 644) và
                        phải cuộn 2px. */}
                    <div className="flex flex-col">
                      {/* CHROMA JPEG: engine mặc định 4:4:4 khi quality ≥ 90 (auto). Có cờ 'jpegChroma'
                          thì cho ép hẳn; vắng cờ chỉ ghi chú, không hứa. */}
                      {active.format === 'jpg' && jpegChromaOk ? (
                        <SettingRow
                          label={t('Color detail')}
                          info={[
                            t('Auto — 4:4:4 at quality 90 and above, 4:2:0 below.'),
                            t('4:4:4 — full color, print quality.'),
                            t('4:2:0 — color halved, about 25% smaller files.'),
                          ].join(' ')}
                          className="px-0"
                          control={
                            <SegmentedControl<'auto' | JpegChroma>
                              value={active.jpegChroma ?? 'auto'}
                              onChange={(v) => patchSettings({ jpegChroma: v === 'auto' ? undefined : v })}
                              options={[
                                { value: 'auto', label: t('Auto'), title: t('Auto — 4:4:4 at quality 90 and above, 4:2:0 below.') },
                                { value: '444', label: '4:4:4', title: t('4:4:4 — full color, print quality.') },
                                { value: '420', label: '4:2:0', title: t('4:2:0 — color halved, about 25% smaller files.') },
                              ]}
                            />
                          }
                        />
                      ) : active.format === 'jpg' && active.quality >= 90 ? (
                        <p className="text-caption text-ink-soft">{t('JPEG 4:4:4 — print quality')}</p>
                      ) : null}

                      {/* THÔNG TIN MÁY ẢNH TRONG FILE: MakerNote (vd. Canon) chở số seri thân máy — ảnh
                          giao khách mang theo lên mạng. Mặc định «Nguyên văn» ở đường một kênh. Vắng
                          cờ 'exifOut' KHÔNG giấu cả cụm: một câu nói thẳng là lô vẫn chở EXIF.

                          TIFF THÌ CẢ CỤM BIẾN MẤT: `pipeline._ghi_file_xuat` nhánh `fmt == "tif"` ra
                          về trước dòng `exif = _exif_nguon(...)` — file .tif KHÔNG chở byte EXIF nào
                          ở bất kỳ nấc nào (đo: jpg/png copy 30 920 B, tif 0 B). Để hàng ở lại là hứa
                          «Nguyên văn» cho file không có khối nào, và người chọn «Sạch» tưởng vừa bịt
                          một lỗ rò. Ghi EXIF thật vào IFD của TIFF là việc riêng, chưa làm. */}
                      {active.format === 'tiff' ? null : exifOutOk ? (
                        <SettingRow
                          label={t('Camera info in the file')}
                          info={[
                            `${t('As shot')}: ${t('Copies the whole EXIF block of the source photo — camera serial number included.')}`,
                            `${t('Cleaned')}: ${t('Keeps the capture date, exposure and lens; drops the maker note, the body and lens serial number and GPS.')}`,
                            `${t('Stripped')}: ${t('Drops everything except the colour profile and the orientation flag.')}`,
                          ].join(' ')}
                          className="px-0"
                          control={
                            <SegmentedControl<ExifOut>
                              value={active.exifOut ?? 'copy'}
                              onChange={(exifOut) => patchSettings({ exifOut })}
                              options={[
                                { value: 'copy', label: t('As shot'), title: t('Copies the whole EXIF block of the source photo — camera serial number included.') },
                                { value: 'sach', label: t('Cleaned'), title: t('Keeps the capture date, exposure and lens; drops the maker note, the body and lens serial number and GPS.') },
                                { value: 'strip', label: t('Stripped'), title: t('Drops everything except the colour profile and the orientation flag.') },
                              ]}
                            />
                          }
                        />
                      ) : (
                        <p className="text-caption text-ink-soft">
                          {t('This engine build copies the full EXIF of the source photo, camera serial number included. Restart the engine to be able to drop it.')}
                        </p>
                      )}

                      {/* NÚT «NHANH» (mặc định BẬT): chỉ hiện khi có khổ đích; khổ gốc luôn đi đường đầy
                          đủ. */}
                      {longEdge !== null ? (
                        <SettingRow
                          label={t('Fast export')}
                          info={t(
                            'Processes straight at the export size — measured 10–20× faster. Differences stay below what the eye can see; Full quality always uses the original path.',
                          )}
                          className="px-0"
                          on={fastOn}
                          onToggle={() => patchSettings({ fast: !(active.fast ?? true) })}
                        />
                      ) : null}

                      {/* «Chất lượng gốc» nói bằng số THẬT của lô, giọng trung tính; thiếu meta thì
                          nói chung chung, không bịa số. Ở LẠI thường trực: nó nói lô NÀY nặng bao
                          nhiêu — một trạng thái, không phải một bài giảng. */}
                      {/* Callout chỉ nói hai câu mà `sizeLine` ở «Khổ ảnh» KHÔNG nói — collage và lớp
                          design — và biến mất hẳn khi không có câu nào (không nhắc lại khổ/MP/MB). */}
                      {sizeId === 'full' && (collageBiggest !== null || withDesign) ? (
                        <Callout tone="neutral">
                          {collageBiggest !== null ? (
                            <p>
                              {t(
                                'For a collage, the canvas grows until no tile has to be downsampled.',
                              )}
                            </p>
                          ) : null}
                          {withDesign ? (
                            <p className={collageBiggest !== null ? 'mt-1' : undefined}>
                              {t('The design layer is built at the original size as well.')}
                            </p>
                          ) : null}
                        </Callout>
                      ) : null}
                    </div>
                  </Disclosure>
                ) : null}
              </Card>
              </DialogColumn>
            </DialogColumns>

            {/* ── ENGINE CHƯA BIẾT ĐƯỜNG DESIGN ────────────────────────────────────────────
                Trước nó, app gửi job như thường và ghi ra một lô ảnh không có logo, không một lời
                nào. Hai lối ra, cả hai là QUYẾT ĐỊNH của người dùng: khởi động lại engine, hoặc tự
                tay tắt "Kèm design". */}
            {designUnsupported ? (
              <Callout tone="error">
                <p>
                  {t(
                    'This engine does not have the design route yet — it is running Python from before the design export landed. Nothing was exported.',
                  )}
                </p>
                <p className="mt-1">
                  {t('Restart the engine to load it, or turn "Include design" off to export clean photos.')}
                </p>
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    patchSettings({ withDesign: false });
                    setDesignUnsupported(false);
                  }}
                >
                  {t('Export without design')}
                </Button>
              </Callout>
            ) : null}

            {designSkipped.length > 0 ? (
              <Callout tone="warn">
                <p>{t('These photos will be exported without their design layer:')}</p>
                <ul className="mt-1 list-disc pl-4">
                  {designSkipped.map((line) => (
                    <li key={line} className="text-mono-sm">
                      {line}
                    </li>
                  ))}
                </ul>
              </Callout>
            ) : null}

            {/* Collage bị nhấc khỏi lô vì ENGINE CŨ (không cờ 'collage') — cùng luật «không nuốt
                lặng» với danh sách design ngay trên. */}
            {collageDropped.length > 0 ? (
              <Callout tone="warn">
                <p>
                  {t(
                    'This engine build cannot render collages — restart the engine on the current build. The collage was left out of this batch.',
                  )}
                </p>
                <ul className="mt-1 list-disc pl-4">
                  {collageDropped.map((line) => (
                    <li key={line} className="text-mono-sm">
                      {line}
                    </li>
                  ))}
                </ul>
              </Callout>
            ) : null}

            {/* Canvas bị nhấc khỏi lô vì ENGINE CŨ (không cờ 'canvas') — soi gương callout collage. */}
            {canvasDropped.length > 0 ? (
              <Callout tone="warn">
                <p>
                  {t(
                    'This engine build cannot render canvas documents — restart the engine on the current build. The canvas was left out of this batch.',
                  )}
                </p>
                <ul className="mt-1 list-disc pl-4">
                  {canvasDropped.map((line) => (
                    <li key={line} className="text-mono-sm">
                      {line}
                    </li>
                  ))}
                </ul>
              </Callout>
            ) : null}

            {/* Dựng lớp design là một pha CÓ THỂ THẤY ĐƯỢC ở khổ gốc (0.4 s/ảnh chỉ riêng phần mã
                hoá PNG), xảy ra TRƯỚC khi job tồn tại — nên nó cần thanh riêng. */}
            {layerStep !== null ? (
              <div className="flex flex-col gap-1">
                <ProgressBar
                  value={layerStep.total > 0 ? (layerStep.done / layerStep.total) * 100 : 0}
                />
                <span className="text-caption text-ink-soft">
                  {t('Building design layer {done}/{total}…', {
                    done: layerStep.done + 1 > layerStep.total ? layerStep.total : layerStep.done + 1,
                    total: layerStep.total,
                  })}
                </span>
              </div>
            ) : null}

            {startError !== null ? (
              <Callout tone="error">
                <p>{t('The engine refused the job. Nothing was written.')}</p>
                <p className="mt-1 text-mono-sm">{startError}</p>
              </Callout>
            ) : null}

            {/* ── LÔ RỖNG THÌ PHẢI CÓ ĐƯỜNG RA NGAY TRONG HỘP ──────────────────────────────────
                Lô rỗng mà đang có một tấm mở thì callout mang luôn nút về phạm vi ấy — một cú bấm,
                ngay chỗ mắt đang nhìn. */}
            {count === 0 ? (
              <Callout tone="warn">
                <p>
                  {t('No photos in this batch. Select photos in the filmstrip, or edit one first.')}
                </p>
                {onScopeChange && scopeCounts && scopeCounts.current > 0 && scope !== 'current' ? (
                  <Button size="sm" className="mt-2" onClick={() => onScopeChange('current')}>
                    {t('Export the open photo')}
                  </Button>
                ) : null}
              </Callout>
            ) : null}
          </>
        ) : (
          <>
            {/* ==================== TIẾN ĐỘ ==================== */}
            <div className="flex flex-col gap-2">
              {/* TIẾN ĐỘ THẬT: cộng cả `frac` của ảnh ĐANG chạy từ khung SSE `tick` (lô một ảnh 30 s
                  không đứng 0% rồi nhảy 100%). `skipped` vào tử số vì worker ĐÃ ĐI QUA ảnh đó.
                  Frac chỉ cộng khi CÒN chạy — trạng thái cuối cộng frac ảnh dở là thanh vượt sự
                  thật trên đĩa. Mượt hoá là `transition-[width]` sẵn có của ProgressBar. */}
              <ProgressBar
                value={
                  job.total > 0
                    ? Math.min(
                        100,
                        ((job.done + job.skipped.length + (running ? job.frac : 0)) / job.total) *
                          100,
                      )
                    : 0
                }
              />
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-mono text-ink-soft">
                  {job.done} / {job.total}
                  {/* SỐ FILE đứng cạnh SỐ ẢNH, và chỉ khi hai con số khác nhau (P2-A). Thanh
                      chạy theo ẢNH — đó là đơn vị công việc thật, pipeline chạy một lần cho một
                      ảnh. Nhưng người dùng đếm FILE trong Finder, nên giấu con số kia là để họ
                      tự phát hiện ra một chênh lệch không ai giải thích. */}
                  {soFileMoiAnh > 1
                    ? ` · ${t('{done} of {total} files', {
                        done: job.soFile,
                        total: tongFile,
                      })}`
                    : ''}
                </span>
                <span className="text-mono text-ink-soft">
                  {formatSeconds(elapsed)}
                  {remaining !== null && running
                    ? ` · ${t('~{time} left', { time: formatSeconds(remaining) })}`
                    : ''}
                </span>
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              {/* Tên ảnh đang chạy. Job xong rồi thì dòng này biến mất — một gạch ngang ở chỗ
                  vừa có tên file trông y như một lỗi, trong khi thật ra là đã xong. */}
              {running ? (
                <span className="truncate text-body-md text-ink">
                  {job.currentPath
                    ? baseName(job.currentPath)
                    : job.state === 'queued'
                      ? t('Waiting for the worker…')
                      : /* Đường poll không mang tên file: `job.public()` chỉ có đếm. Nói đúng
                           những gì biết — chip POLLING bên trên đã giải thích vì sao. */
                        t('Rendering at full resolution…')}
                </span>
              ) : null}
              <span className="text-caption text-ink-soft">
                {/* Đếm FILE, không đếm ảnh — đây là dòng nói về thứ nằm trên ĐĨA, và với khuôn
                    nhiều kênh một ảnh là năm file. Lô một kênh: hai con số bằng nhau, chữ cũ
                    không đổi một ký tự. */}
                {job.soFile === 0
                  ? t('Nothing written yet.')
                  : t(job.soFile === 1 ? 'Wrote {n} photo · {size}' : 'Wrote {n} photos · {size}', {
                      n: job.soFile,
                      size: formatBytes(writtenBytes),
                    })}
              </span>
              {running ? (
                <span className="text-caption text-ink-soft">
                  {/* DÒNG PHỤ NÓI BƯỚC ĐANG CHẠY khi engine phát `stage` trong khung tick («Đang dò
                      mặt…»). Stage lạ (engine mới hơn app) hiện MỘC; không có stage (engine cũ)
                      rơi về câu «app KHÔNG treo». Không số cứng: thời gian thật tuỳ khổ ảnh. */}
                  {job.stage
                    ? (() => {
                        const tile = exportTileStage(job.stage);
                        if (tile) return t('Compositing tile {k}/{n}…', tile);
                        const nhan = EXPORT_STAGE_LABELS[job.stage];
                        return nhan ? t(nhan) : job.stage;
                      })()
                    : t('Rendering at full resolution — the app is still running.')}
                </span>
              ) : null}
            </div>

            {stopping && running ? (
              <Callout tone="warn">
                {t(
                  'Stopping. The worker only checks between photos, so the one being written now will still finish and be saved.',
                )}
              </Callout>
            ) : null}

            {job.state === 'done' ? (
              <Callout tone="neutral">
                <p>
                  {t(job.soFile === 1 ? 'Exported {n} photo · {size}' : 'Exported {n} photos · {size}', {
                    n: job.soFile,
                    size: formatBytes(writtenBytes),
                  })}
                </p>
                {finishedFolder ? <p className="mt-1 text-mono-sm">{finishedFolder}</p> : null}
              </Callout>
            ) : null}

            {/* TÊN CUỐI THẬT khi engine phải đếm « (n)» — xem chú thích `daDoiTen` ở trên. Kê
                TÊN chứ không chỉ đếm: tên là thứ người dùng gõ vào ô tìm của Finder. Tối đa 5
                dòng — lô đổi tên cả loạt thì con số + «…và N file nữa» đủ nói, một danh sách
                300 dòng trong hộp 480px là một bức tường. Tone neutral, không warn: không gì
                hỏng và không file nào bị đè — chỉ là tên khác với tên người dùng đang chờ. */}
            {!running && daDoiTen.length > 0 ? (
              <Callout tone="neutral">
                <p>
                  {t('{n} renamed with “ (2)” — the folder already had files with those names', {
                    n: daDoiTen.length,
                  })}
                </p>
                <ul className="mt-1 list-disc pl-4">
                  {/* Key kèm chỉ số, cùng lệ danh sách skipped dưới: danh sách chỉ append. */}
                  {daDoiTen.slice(0, 5).map((o, i) => (
                    <li key={`${i}·${o.output}`} className="text-mono-sm">
                      {baseName(o.output)}
                    </li>
                  ))}
                </ul>
                {daDoiTen.length > 5 ? (
                  <p className="mt-1 text-mono-sm">
                    {t('…and {n} more files', { n: daDoiTen.length - 5 })}
                  </p>
                ) : null}
              </Callout>
            ) : null}

            {/* ẢNH BỊ BỎ QUA — một ảnh hỏng không giết lô, nên «xong» có thể là «xong thiếu»: từng
                ảnh kèm NGUYÊN VĂN câu lỗi của engine. Hiện ở MỌI trạng thái cuối, không riêng `done`. */}
            {!running && job.skipped.length > 0 ? (
              <Callout tone="warn">
                <p>{t('These photos were skipped — the rest of the batch was exported:')}</p>
                <ul className="mt-1 list-disc pl-4">
                  {/* Key kèm chỉ số: hai mục không-path cùng nhãn (hai canvas hỏng cùng khổ)
                      là chuyện có thật, và danh sách này chỉ append — index ổn định. */}
                  {job.skipped.map((item, i) => (
                    <li key={`${i}·${item.name}`} className="text-mono-sm">
                      {item.name} — {item.error}
                    </li>
                  ))}
                </ul>
              </Callout>
            ) : null}

            {job.state === 'cancelled' ? (
              <Callout tone="warn">
                {t(
                  'Cancelled after {done} of {total}. The photos already written are complete and were left in place.',
                  { done: job.done, total: job.total },
                )}
              </Callout>
            ) : null}

            {/* Lỗi hiện NGUYÊN VĂN: "RuntimeError: Không ghi được: /…" nói ra đường dẫn nào
                hỏng, còn "Export thất bại" thì không nói gì cả. */}
            {job.state === 'failed' ? (
              <Callout tone="error">
                <p>{t('The job stopped after {done} of {total}.', { done: job.done, total: job.total })}</p>
                {job.error ? <p className="mt-1 text-mono-sm">{job.error}</p> : null}
              </Callout>
            ) : null}

          </>
        )}
      </DialogShell>

      {/* Hộp sửa khuôn vẫn nằm TRONG cây của hộp Xuất — em ruột của vỏ, không phải con: cả hai
          đều `portal` lên `body` và hộp khuôn khai `layer="top"` (z-60) nên nó nằm TRÊN. Nó không
          phải một cửa thứ hai do App mở: kho khuôn chỉ có một người đọc/ghi, và giữ nó ở đây là
          giữ luôn lời hứa «màn hình Xuất không đọc store». Đóng nó là quay lại đúng lô đang
          chuẩn bị — và sổ ngăn xếp của `DialogShell` bảo đảm Escape chỉ đóng nó, không đóng cả
          hộp Xuất bên dưới. */}
      <KhuonXuatDialog
        open={moKhoDialog}
        onClose={() => setMoKhoDialog(false)}
        kho={kho}
        onKhoChange={ghiKho}
        khuonId={khuonId}
        onKhuonIdChange={chonKhuon}
        docMau={docMau}
      />
    </>
  );
}
