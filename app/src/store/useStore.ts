/**
 * STORE CỦA RETOUCH — **một `create()` duy nhất, nhưng KHÔNG phải store duy nhất của app.**
 *
 * Bản trước của dòng này khai «MỘT STORE DUY NHẤT CHO CẢ APP». Sai, và sửa lại 26/08: hôm nay
 * app có **bảy** store zustand. Ranh giới từng cái — biết trước thì khỏi đi tìm state ở nhầm chỗ:
 *
 *   | Store                            | dòng  | giữ cái gì |
 *   |----------------------------------|------:|------------|
 *   | `store/useStore.ts` (file này)   | 4 563 | Retouch: thư viện ảnh · buổi chụp · tham số · preview · export · toast |
 *   | `store/useDesignStore.ts`        |   904 | tab Design: cây layer, vùng chọn, lịch sử hoàn tác |
 *   | `store/useAlbumStore.ts`         |   451 | dựng album in: trang, ô, bố cục |
 *   | `store/useToolStore.ts`          |   202 | công cụ đang cầm + tham số bút (đổi theo con trỏ, xem dưới) |
 *   | `store/useHealStore.ts`          |   100 | nét bút Heal đang vẽ dở |
 *   | `cut/store/useStore.ts`          | 3 073 | Fast Cut — chạm host qua đúng một file `cut/host.ts` |
 *   | `download/store/useStore.ts`     |   727 | Download — chạm host qua `download/host.ts` |
 *
 *   Cột «dòng» ĐO LẠI 27/08 sau khi cả ba mũi dọn đã xong (`wc -l`). Bản đầu tiên của bảng này
 *   viết ngày 26/08 đã lệch bốn ô ngay trong cùng một đợt — file này +65 vì chính khối chú
 *   thích đang đọc, và `cut/store/useStore.ts` −287 vì mũi Cut bóc hàm thuần sang `cut/core/`.
 *   Số dòng RỮA; đừng tin cột này, đo lại bằng một lệnh:
 *
 *       find app/src -name 'use*Store.ts' | xargs wc -l
 *
 *   Dùng `find`, KHÔNG dùng glob hai-dấu-sao. Lý do rất cụ thể và vừa trả giá lúc soát 27/08:
 *   một glob như thế mang hai dấu sao đứng ngay trước dấu gạch chéo, tức là đúng cặp ký tự
 *   ĐÓNG một khối chú thích JSDoc. Viết nó vào đây là cắt cụt cả khối này giữa chừng — nửa sau
 *   biến thành mã, `typecheck` đỏ và kéo theo BẢY gate nữa đỏ cùng lượt.
 *
 *   (`store/designSessionPersist.ts` 232 dòng KHÔNG phải store: nó là tầng đĩa của
 *   `useDesignStore`.) Không state nào của Cut/Download nằm trong file này, và ngược lại —
 *   `docs/WS-RETOUCH.md` §2.1 giữ bản đồ store ở mức kiến trúc.
 *
 * Trong file này thì chia lát bằng comment chứ không bằng nhiều `create()` — cùng khuôn với
 * `App Cut Video Engine/src/store/useStore.ts`, để khi hai app gộp lại thì hai store hợp nhất được
 * chứ không phải viết lại. Việc gộp đã xong 15/08 đúng theo hình đó, và **37 file đang import
 * store này**, nên chẻ nó thành nhiều `create()` là việc rủi ro cao — đừng làm nếu chưa có lệnh.
 *
 * Con số ấy phải ĐO chứ không nhớ (bản 26/08 của dòng này ghi «79 file … 89 nếu tính cả
 * `app/scripts`»; không phép đếm nào dựng lại được hai số đó — cao gấp đôi thực tế, và cao
 * theo chiều làm việc chẻ store trông đáng sợ hơn nó vốn có):
 *
 *     grep -rlE "from '[^']*useStore'" app/src | grep -vE '/cut/|/download/' | wc -l
 *
 * (Lọc bỏ `cut/` và `download/` vì hai nhánh ấy có store riêng cùng tên file — xem bảng trên.
 * Thêm `app/scripts` vào lệnh cũng vẫn ra 37: không script nào import store Retouch.)
 *
 * ============================================================================================
 * BA THỨ CỐ Ý KHÔNG NẰM Ở ĐÂY
 * ============================================================================================
 * Chúng đổi ở tần số của con trỏ chuột, và mọi `set()` của zustand kéo theo một lượt render của
 * panel 360px:
 *
 *   · `split` của `<Stage>`                     → state cục bộ của Stage.
 *   · giá trị đang kéo của `<SliderRow>`        → state cục bộ `local`.
 *   · `AbortController` + bộ đếm thế hệ preview → `useRef` trong `usePreviewScheduler()`.
 *
 * Điểm thứ ba là lý do file này KHÔNG tự gọi `fetch('/preview')`. Bộ điều phối preview sống trong
 * hook, và nó tự ĐĂNG KÝ vào đây qua `attachPreviewScheduler()`. Store chỉ biết "có ai đó lo việc
 * vẽ lại", không biết bằng cách nào — nhờ vậy `requestPreview()` vẫn là một action bình thường
 * với người gọi, mà refs không lọt vào state.
 *
 *   Chỗ mô tả thật của bộ điều phối là đầu `retouch/preview/usePreviewScheduler.ts`.
 *
 * ============================================================================================
 * CÁCH ĐỌC STORE NÀY TỪ MỘT COMPONENT
 * ============================================================================================
 *   const zoom = useStore((s) => s.zoom);       ✅ một selector cho một trường
 *   const { zoom, pan } = useStore();           ❌ zustand v5 trả object mới mỗi `set()`
 *
 * Cái thứ hai làm component render lại theo MỌI tick — kể cả một khung preview của ảnh khác.
 *
 * Action có tiền tố `_` là của `usePreviewScheduler` và của luồng export, không phải của màn hình.
 * Chúng ghi những thứ (objectURL, meta, tiến độ job) mà chỉ bộ điều phối mới biết là đúng lúc.
 */


import { create } from 'zustand';
import {
  ApiError,
  baseUrl as apiBaseUrl,
  cancelJob as apiCancelJob,
  createJob as apiCreateJob,
  chayTiepLoXuat as apiChayTiepLoXuat,
  getTuning as apiGetTuning,
  syncJob as apiSyncJob,
  health as apiHealth,
  upscaleStatus,
  isJobTerminal,
  putTuning as apiPutTuning,
  thumb as apiThumb,
  streamJobEvents,
  landmarks as apiLandmarks,
  faceMatch as apiFaceMatch,
  type FaceMatch,
  analyze as apiAnalyze,
  prepareMatte as apiPrepareMatte,
  designLayerSupported,
  listPresets as apiListPresets,
  savePresetToDisk as apiSavePreset,
  deletePresetOnDisk as apiDeletePreset,
  revertPresetOnDisk as apiRevertPreset,
  renderSize as apiRenderSize,
  revealPath as apiRevealPath,
  docExifLo as apiDocExifLo,
  type ThongSoChup,
} from '../lib/api';
import { baseName, dirName } from '../lib/pathParts';
import { moNhip } from '../lib/nhipKhiHien';
import { loadExportPrefs, saveExportPrefs, type ExportPrefs } from '../lib/exportPrefs';
import { pasteEditsInto, pastedGroupIds, snapshotEdits, type EditClipboard } from '../lib/editClipboard';
import { giaTriTai, laDuongDongLoat, lanChinhSua, nhomDongLoat, taoBoDoLech, type CheDoDan } from '../lib/danCong';
import { chuanTen, doiTenTrongDs, taoIdSnapshot, tenMacDinh, timSnapshot, TOI_DA_SNAPSHOT, xoaTrongDs } from '../lib/snapshot';
import { apKeHoach, canExif, keHoachLuat, luatCoHieuLuc } from '../lib/luatExif';
import { useLuatExifStore } from './useLuatExifStore';

/** Đọc MỘT lần lúc dựng store — hai trường `outputDir`/`exportSettings` khởi tạo từ đây. */
const savedExportPrefs: ExportPrefs = loadExportPrefs();

/** HM-RT-26: số đường một lượt `POST /exif` (engine nhận tối đa 1 000). ~0,2–0,7 ms/tấm ⇒ ≤ 0,2 s/lượt. */
const LO_EXIF = 200;

/**
 * Ghi thiết lập xuất xuống localStorage sau MỖI lần đổi (setOutputDir/setExportSettings).
 * Khuôn tên + tên khách vẫn do exportName.ts giữ (đã có từ H4) — ở đây không lưu lặp.
 * `?? mặc định` vì các trường là optional trên kiểu store; giá trị thật luôn có từ lúc khởi tạo.
 */
function exportPrefsHienTai(s: { outputDir: string | null; exportSettings: ExportSettings }): ExportPrefs {
  const e = s.exportSettings;
  return {
    outputDir: s.outputDir,
    format: e.format,
    quality: e.quality,
    // EN-APP 22/08: chroma JPEG cũng là một lựa chọn «chọn một lần rồi để đó» — nhớ cùng bộ.
    jpegChroma: e.jpegChroma ?? null,
    // Mũi X 23/08: mức EXIF cũng là lựa chọn «chọn một lần rồi để đó» — nhớ cùng bộ.
    exifOut: e.exifOut ?? 'copy',
    size: e.size ?? 'medium',
    fast: e.fast ?? true,
    withDesign: e.withDesign ?? true,
    // 04/09: tỉ lệ phóng to AI cũng là lựa chọn «chọn một lần rồi để đó» — nhớ cùng bộ.
    // `?? null` vì prefs khai `| null` còn settings khai optional: hai cách viết một nghĩa.
    upscale: e.upscale ?? null,
    // HM-RT-03: làm nét đầu ra — cùng lệ «chọn một lần rồi để đó».
    lamNetXuat: e.lamNetXuat ?? 'tat',
  };
}

function persistExportPrefs(s: { outputDir: string | null; exportSettings: ExportSettings }): void {
  saveExportPrefs(exportPrefsHienTai(s));
}

/**
 * BUỔI ĐANG MỞ NHỚ LUÔN THIẾT LẬP XUẤT (mục 7) — trả mảng `buois` MỚI, hay `null` khi không có
 * gì phải ghi (không mở buổi nào, hoặc bộ thiết lập y hệt bản đã nhớ).
 *
 * Trả về thay vì tự `set`: hàm này sống ngoài `create()` nên không có `set` trong tầm, và một
 * hàm thuần-trừ-đầu-vào thì chỗ gọi đọc ra ngay được «có ghi hay không».
 *
 * VÌ SAO BUỔI PHẢI NHỚ RIÊNG DÙ MÁY ĐÃ NHỚ CHUNG: `exportPrefs.v1` là trí nhớ của CÁI MÁY — nó
 * chỉ giữ bộ cuối cùng. Thợ làm xen kẽ hai buổi trong một buổi chiều («Cưới An-Bình» ra thư mục
 * giao khách A, «Kỷ yếu 12A3» ra thư mục B) thì trí nhớ một-ô ấy luôn mang thiết lập của buổi
 * KIA — đúng cái lỗi mà UX-05 đã sửa cho phiên làm việc, chỉ dịch lên một tầng.
 */
function buoisVoiExportPrefs(s: RetouchStore): BuoiChup[] | null {
  if (!s.buoiId) return null;
  const at = s.buois.findIndex((b) => b.id === s.buoiId);
  if (at < 0) return null;
  const prefs = exportPrefsHienTai(s);
  const cu = s.buois[at].exportPrefs;
  if (cu && exportPrefsBang(cu, prefs)) return null;
  const buois = s.buois.slice();
  buois[at] = { ...buois[at], exportPrefs: prefs, suaLuc: Date.now() };
  return buois;
}
import type {
  DesignLayerRef,
  JobEvent,
  JobSkipped,
  LandmarkResult,
  MatteStatus,
  TabPreset,
} from '../lib/api';
/* Canvas trong lô export: `canvasJobPayload` là GIÁ TRỊ (đường ⌘E dùng), `CanvasJobPayload` là
   kiểu. `lib/canvasJob` chỉ import `lib/types` — không có vòng nào quay lại store này. */
import { canvasJobPayload } from '../lib/canvasJob';
import { registerFlushOnClose } from '../lib/flushOnClose';
import type { CanvasJobPayload } from '../lib/canvasJob';
/* Toast của cú áp preset cho cả lô nói bằng ngôn ngữ đang chọn. `lib/i18n` chỉ import React —
   không có vòng nào quay lại store này. */
import { getLang, translate } from '../lib/i18n';
import { setLutRoot } from '../lib/lutLibrary';
import { isDialogExportRunning } from '../lib/exportRunState';
/* CHỈ kiểu, không giá trị: `designRender` mount `<DesignOverlay>` và `DesignOverlay` import
   store này — một import GIÁ TRỊ ở đây là một vòng qua ba module đi ngang qua `create()`.
   `verbatimModuleSyntax` xoá sạch dòng `import type` lúc build nên vòng đó không tồn tại lúc
   chạy; giá trị thì nhập động ngay trong `startExport`. */
import {
  DEFAULT_NAME_TEMPLATE,
  loadCustomer,
  loadLastTemplate,
  renderTemplate,
  stemOf,
  templateTail,
} from '../lib/exportName';
import { DEFAULT_OVERLAY_LAYERS } from '../lib/overlayLayers';
import type { OverlayLayers } from '../lib/overlayLayers';
/* Ba «look» trang điểm một chạm (S6-look, 08/09) — bộ số sống ở `lib/looks.makeup.json`, store
   chỉ là cái tay ghi nó vào params. */
import { MAKEUP_LOOKS, MAKEUP_LOOK_PREFIX } from '../lib/looks.makeup';
import type { MakeupLookId } from '../lib/looks.makeup';
import {
  ALL_GROUPS,
  HISTORY_LIMIT,
  PARAM_GROUPS,
  applySectionValues,
  applySubjectPreset,
  SUBJECT_GROUPS,
  cloneParams,
  defaultGroup,
  defaultParams,
  defaultSectionValues,
  groupOf,
  isCanvas,
  isCollage,
  isIdentityParams,
  isLegacyPipeline,
  makeCanvas,
  makeCollage,
  makePhoto,
  mergeParams,
  paramsEqual,
  pickSectionValues,
  PIPELINE_VERSION_CURRENT,
  PIPELINE_VERSION_MAT_LON_RAW_SAU,
  pipelineVersionOf,
  sectionGroupIds,
  toPlainParams,
  withPipelineVersion,
  writeParam,
} from '../lib/types';
import { useDesignStore } from './useDesignStore';
import { coGoiY, type GoiYLoc } from '../lib/goiYLoc';
/* Nhả năm cây cọ khi đổi tab (RT-02) — danh sách và lý lẽ ở đầu chính file đó. */
import { nhaCoNgoaiStore } from './nhaCo';
import { dropPhotosFromHistory, entryTouches, historyLanding, historyWalk } from '../lib/historyModel';
/* HM-KT-15 — Thiết kế vào ngăn xếp chung: phép đi + trần byte (thuần) và người ghi (có trạng thái). */
import { catTheoByte, designBang, designWalk } from '../lib/designLichSu';
import { ganGhiLichSuDesign, niem as niemLichSuDesign } from './designGhiLichSu';
/* TỰ LƯU PHIÊN (18/08) — store chỉ dùng phần dựng/kiểm tài liệu + ba cửa đĩa. `sessionPersist`
   KHÔNG import ngược store (nó nhận snapshot qua kiểu cấu trúc) nên không có vòng import. */
import {
  buildRetouchSessionDoc,
  canPersistSessions,
  catBanSaoPhien,
  clearSessionFile,
  dapSavedAt,
  docBanDuPhong,
  docFilePhien,
  LoiDocPhien,
  parseRetouchSessionDoc,
  RETOUCH_SESSION_FILE,
  saveSessionFile,
  type RetouchSessionDoc,
  type TruongLaPhienRetouch,
} from '../lib/sessionPersist';
/* BUỔI CHỤP (mục 7, phiên 2) — store giữ state + hành động; hình dạng dữ liệu và mọi phép biến
   đổi thuần nằm ở `lib/buoiChup.ts`, đọc/ghi đĩa nằm ở `lib/buoiChupPersist.ts`. `buoiChup.ts`
   KHÔNG import store (nó nhận `Record<string, {path, cull, buoiId}>` qua kiểu cấu trúc) nên
   không có vòng import. */
import {
  dongBoCullBuoi,
  exportPrefsBang,
  taoBuoiChup,
  timBuoi,
  type BuoiChup,
  type BuoiChupDoc,
  type TaoBuoiInput,
} from '../lib/buoiChup';
/* GALLERY GIAO KHÁCH (mục 8, phiên 3) — cùng lệ với khối ngay trên: store giữ hành động, phép
   biến đổi thuần nằm ở `lib/gallery.ts`. `dangChayGallery` đến từ `lib/galleryRunState.ts` chứ
   KHÔNG từ `lib/galleryXuat.ts`: file kia import `designRender`, mà `designRender` import chính
   store này — nối thẳng là đóng một vòng import (xem đầu `galleryRunState.ts`). */
import { doiChieuLuaChon, type GalleryDoc, type LuaChonKhach } from '../lib/gallery';
import { dangChayGallery } from '../lib/galleryRunState';
// Cùng lẽ với `dangChayGallery` ngay trên: sổ lô album tách file riêng để không đóng vòng import.
import { dangChayAlbum } from '../lib/albumRunState';
import type { DesignSessionCanvas } from '../lib/designSession';
/* CHỈ kiểu — doc của file dự án đi ngang qua `openProject` chứ store này không đọc nội dung nó. */
import type { DesignDoc } from '../lib/design';
/* Collage: `collageJobPayload` là GIÁ TRỊ (đường xuất dùng), `CollageDoc` là kiểu. `lib/collage`
   không import gì của store — không có vòng. */
import { collageJobPayload, fillMissingSourceSizes } from '../lib/collage';
import type { CollageDoc, CollageJobItem, CollagePhotoSource } from '../lib/collage';
import type {
  Analysis,
  CanvasSpec,
  CullFlag,
  CurveMode,
  ExportJob,
  ExportSettings,
  GroupId,
  Health,
  HealthState,
  HistoryCullItem,
  HistoryDesignItem,
  HistoryEntry,
  HistoryItem,
  ParamGroupId,
  ParamPath,
  ParamValue,
  Photo,
  PhotoError,
  PhotoMeta,
  PreviewReason,
  PreviewState,
  Rating,
  RetouchParams,
  SectionId,
  StripFilter,
  StripSort,
  Subject,
  ThemePref,
  Toast,
  ToastTone,
  TuningKnob,
  ViewMode,
  Workspace,
} from '../lib/types';

/* ================================================================================================
 * BỘ ĐIỀU PHỐI PREVIEW — đăng ký từ ngoài vào, không nằm trong state
 * ============================================================================================== */

export interface PreviewScheduler {
  request(reason: PreviewReason): void;
  /** Huỷ request đang bay + xoá hàng đợi + tăng bộ đếm thế hệ. */
  cancel(): void;
  /**
   * CORE-01 (18/09): những ảnh này vừa RỜI phiên (gỡ) hoặc RỜI LRU ba-ảnh của preview — bộ điều phối quên mọi
   * thứ nó giữ theo `photoId` (công thức của khung đang hiện, ảnh «trước màu» B′, sổ phiên nháp đã làm ấm).
   * Trước đó ba sổ ấy chỉ lớn lên: duyệt 300 ảnh là 300 bộ params (kèm nét cọ) nằm lại tới lúc tắt app.
   * Optional: bộ điều phối giả trong các bài kiểm không cần có.
   */
  quen?(photoIds: readonly string[]): void;
}

let scheduler: PreviewScheduler | null = null;

/**
 * `usePreviewScheduler()` gọi hàm này khi mount và gọi hàm trả về khi unmount.
 *
 * Đúng MỘT bộ điều phối được sống. Hai bộ là hai request cùng bay, và §3.1 đã đo: bốn request song
 * song mất 480 ms mỗi cái thay vì 281 ms, vì numpy/OpenCV tự đa luồng và giành nhau cùng số core.
 */
export function attachPreviewScheduler(next: PreviewScheduler): () => void {
  const previous = scheduler;
  scheduler = next;
  return () => {
    if (scheduler === next) scheduler = previous;
  };
}

/* ================================================================================================
 * STATE
 * ============================================================================================== */

/**
 * Job export NHƯ STORE GIỮ — `ExportJob` của `lib/types` cộng `skipped` (hợp đồng engine 07/08:
 * ảnh lỗi bị BỎ QUA chứ không giết lô, và job `done` phải kê được nó bỏ những ai). Nới kiểu TẠI
 * ĐÂY chứ không sửa `lib/types.ts`: file đó đang có luồng khác sửa sống — cùng cảnh với ghi chú
 * `size`/`withDesign` trong `startExport`, lượt sau gộp về một định nghĩa. `skipped` optional
 * nên mọi chỗ dựng/patch job cũ vẫn hợp lệ nguyên xi.
 */
export type StoreExportJob = ExportJob & {
  skipped?: JobSkipped[];
  /** Các photoId nằm trong lô đang chạy (chụp tại lúc xếp hàng) để báo trung thực khi ảnh bị sửa sau đó. */
  queuedIds?: readonly string[];
  /** Các photoId trong lô đã được người dùng chỉnh tiếp sau khi bấm Xuất (mỗi ảnh chỉ cảnh báo một lần). */
  editedAfterQueueIds?: readonly string[];
  /**
   * Tiến độ 0..1 của RIÊNG ảnh đang chạy — khung SSE `phase:"tick"` (07/08 đêm, «thanh tiến
   * trình fake»). Thanh tổng = (done + số skipped + frac)/total. SSE đứt rơi về poll thì giá
   * trị ĐỨNG YÊN ở khung cuối (poll không mang frac) — chỉ được reset về 0 khi `done` nhích,
   * vì lúc đó (done mới + 0) ≥ (done cũ + frac): thanh không bao giờ chạy lùi.
   */
  frac?: number;
  /** Bước đang chạy trong ảnh (`load`/`faces`/…) — cũng chỉ từ khung `tick`, map nhãn Việt ở UI. */
  stage?: string | null;
};

export interface RetouchState {
  // ── hạ tầng ───────────────────────────────────────────────────────────────
  baseUrl: string;
  health: Health | null;
  healthState: HealthState;
  workspace: Workspace;
  theme: ThemePref;

  // ── thư viện ảnh ──────────────────────────────────────────────────────────
  photos: Record<string, Photo>;
  photoIds: string[];
  photoId: string | null;
  selectedIds: string[];

  // ── buổi chụp / khách (mục 7, phiên 2) ────────────────────────────────────
  /**
   * SỔ BUỔI CHỤP. Nguồn đĩa: `sessions/buoi-chup.json` (KHÔNG localStorage — xem đầu
   * `lib/buoiChupPersist.ts`). Mảng rỗng là trạng thái HỢP LỆ và là mặc định của mọi máy chưa
   * bấm «Buổi mới» lần nào.
   *
   * Thứ tự trong mảng là thứ tự SINH RA, không phải thứ tự bày: mọi màn hình sắp lại bằng
   * `sapXepBuoi()` trong `useMemo` của chính nó. Sắp ở đây thì mỗi lần sửa một buổi là cả mảng
   * đổi thứ tự và danh sách nhảy dưới tay người đang bấm.
   */
  buois: BuoiChup[];
  /** Buổi đang mở. `null` = «không buổi» — toàn app chạy y hệt bản trước tính năng này. */
  buoiId: string | null;
  /**
   * GHI CHÚ CỦA KHÁCH cho những ảnh ĐANG MỞ (mục 8, phiên 3) — `photoId → câu khách gõ`.
   *
   * VÌ SAO CÓ MẶT Ở STORE dù `BuoiChup.ghiChuKhach` mới là kho bền: ô ảnh trên dải phim phải vẽ
   * được cái huy hiệu «có ghi chú» ngay cả khi KHÔNG mở buổi nào — mà «không buổi» là đường của
   * phần lớn người dùng. Bản đồ này là thứ giao diện đọc; bản trong buổi là thứ sống qua đêm.
   *
   * Hai bản đồng bộ ở đúng ba chỗ: `napLuaChonKhach` (ghi cả hai), `chonBuoi` và `napBuoiChup`
   * (rót từ buổi ra). Cùng khuôn với `cull` — và cùng lý do phải liệt kê ra ba chỗ ấy: một bản
   * sao không có danh sách chỗ đồng bộ là một bản sao sẽ lệch.
   */
  ghiChuKhach: Record<string, string>;

  // ── UI ────────────────────────────────────────────────────────────────────
  section: SectionId;
  /**
   * Tab Crop có HAI trạng thái: đang biên tập (khung chọn trên ảnh chưa cắt, `skipCrop` bật)
   * và đã APPLY (khung xem hiện đúng kết quả đã cắt, ngay trong tab). Không có nút Apply thì
   * người dùng phải rời tab mới thấy phép cắt của mình — phản hồi nguyên văn: "đang chưa có
   * nút apply xác nhận crop". Vào lại tab luôn mở ở trạng thái biên tập.
   */
  cropEditing: boolean;
  viewMode: ViewMode;
  /**
   * BỘ LỌC + SẮP XẾP + PANEL MỞ RỘNG CỦA DẢI PHIM (lệnh 03/08).
   *
   * Ba khoá đầu KHÔNG đụng vào `photoIds`: thứ tự nạp là dữ liệu, còn đây là CÁCH NHÌN — mọi thứ
   * đọc "danh sách đang bày" phải đi qua `visiblePhotoIds()` ở cuối file, một nguồn duy nhất.
   * Cố ý CHỈ dải phim và phím `,`/`.` đi theo nó; `removePhoto` (chọn ảnh kế) và lô export vẫn
   * chạy trên `photoIds` — lọc dải phim mà làm teo lô xuất là người dùng mất ảnh không lời báo.
   */
  stripFilter: StripFilter;
  stripSort: StripSort;
  /** `false` = chiều xuôi. Với `'added'` xuôi là ĐÚNG thứ tự nạp — trạng thái "chưa ai đụng gì". */
  stripSortDesc: boolean;
  /** Panel lưới ảnh neo trên footer đang mở (nút mũi tên ở cụm trái dải phim). */
  stripExpanded: boolean;
  /**
   * CHẾ ĐỘ LƯỚI (UX-11, phím G) — `true` thì ô khung xem đổi từ MỘT ảnh sang LƯỚI nhiều ảnh.
   *
   * KHÁC HẲN `stripExpanded`: cái kia là một panel kính neo trên footer, phủ TẠM lên khung xem
   * để liếc thư viện rồi đóng lại; cái này THAY khung xem — đúng cặp Grid/Loupe của Lightroom,
   * là nơi người dựng ngồi hàng chục phút để chọn ảnh giữ/loại. Hai thứ vẫn sống chung được
   * nhưng bật lưới thì panel kính tự đóng (xem `setGridMode`) — hai lớp lưới chồng nhau không
   * nói thêm điều gì.
   *
   * KHÔNG vào tự-lưu phiên: đây là chỗ đứng của mắt trong một phút, không phải việc dở. Mở app
   * lại luôn ở khung xem một ảnh — chỗ mà tab tham số bên phải có nghĩa.
   */
  gridMode: boolean;
  /**
   * CỠ Ô LƯỚI, tính bằng px bề ngang tối thiểu của một ô. Bốn nấc, xem `GRID_CELL_SIZES`.
   *
   * Là một SỐ chứ không phải `'sm'|'md'|'lg'`: chính con số này đi vào phép ảo hoá (số cột =
   * hàm của bề ngang khung và cỡ ô), nên để nó là nhãn thì mọi chỗ tính đều phải tra bảng.
   */
  gridCell: number;
  /**
   * Ô COLLAGE ĐANG CHỌN trên canvas (chỉ số trong `doc.tiles`) — `null` = không ô nào.
   *
   * Ở store chứ không cục bộ trong `CollageCanvas`, vì hai nơi cách xa nhau cùng đọc/ghi nó:
   * canvas (bấm ô, kéo ảnh vào ô) và bảng bố cục ở tab Cắt (chỉnh fit/zoom của Ô đang chọn —
   * `editScope: 'cell'`). CỐ Ý KHÔNG bị `selectPhoto` xoá: chọn một ô rồi `selectPhoto(photoId
   * của ô)` là chính nhịp thao tác của collage (câu 5), xoá ở đó là dấu ô tắt ngay sau cú bấm
   * chọn ô.
   */
  collageActiveTile: number | null;
  /** 1 = fit. Zoom là chuyện của DOM: nó KHÔNG gọi `/preview` — §3.5. */
  zoom: number;
  pan: { x: number; y: number };
  groupBypassed: Record<string, boolean>;
  openGroups: Record<string, boolean>;

  // ── preview ───────────────────────────────────────────────────────────────
  previewState: PreviewState;
  /**
   * CORE-01 (18/09) — KHUNG ĐANG HIỆN LÀ BẢN TẠM, engine còn đang vá (LaMa nền) và bộ điều phối còn đang đuổi.
   * Tách khỏi `previewState` có chủ ý: khung tạm ĐÃ lên màn và thanh trượt đã rảnh (`idle` là thật), nhưng nó
   * CHƯA phải kết quả cuối — bản 1.9 không nói điều ấy ở đâu cả, nên mắt người lẫn thước đo đều đọc «xong» sớm
   * 1–3 s. Chỉ `usePreviewScheduler` ghi; tắt khi khung đủ về, khi đổi ảnh/huỷ, khi lỗi, khi quá trần đuổi 30 s.
   */
  previewRefining: boolean;
  /**
   * Khổ ảnh xem trước gửi cho engine, ĐÃ CỘNG một bit chẵn-lẻ làm công tắc đổi khoá phiên.
   *
   * Khoá cache phiên của engine là `(path, max_size)`, nên cộng/trừ 1 là cách rẻ nhất để vứt
   * phiên cũ khi Control Center lưu tuning — xem `invalidateSessions()` và §4.4.
   *
   * ── VÌ SAO KHÔNG CÒN CỐ ĐỊNH 1600 (04/08/2026) ────────────────────────────────────────
   * Bản trước khai đúng kiểu `1600 | 1601`: mọi máy, mọi cỡ cửa sổ đều nhận một tấm 1600 px
   * cạnh dài. Đại ca so với Evoto: «chỉnh xong ảnh vẫn rất nét, còn app tôi thì ko».
   * Đo ra ngay: cửa sổ mở lớn trên màn Retina thì khung xem cao ~1150 px CSS = **2300 pixel
   * THẬT**, mà ảnh chỉ có 1598 — trình duyệt phóng lên 1,44 lần, và không bộ lọc nào cứu được
   * chi tiết đã không được vẽ ra. Đó không phải cảm giác, đó là thiếu pixel.
   *
   * Nay khổ bám theo khung xem thật × `devicePixelRatio` (`setViewportPx`), kẹp trong
   * [`PREVIEW_PX_MIN`, `PREVIEW_PX_MAX`]. Lượt KÉO không có khổ riêng: Da/Bóp mặt vẽ khung TẠM ở
   * khổ tương tác (`khoTuongTac`, mặc định 0,62×), nhóm khác theo bảng đầu `lib/draftTier.ts`.
   */
  previewNonce: number;

  /**
   * Trạng thái dựng mặt nạ tách chủ thể — thứ tab Phông nền hiện thành thanh tiến độ.
   *
   * `null` = không có việc gì đang chạy. Nó KHÔNG nằm trong `previewState` vì đây là một chi
   * phí KHÁC HẲN về bậc: một khung preview mất ~80 ms, còn lần tách chủ thể đầu tiên của mỗi
   * ảnh mất ~9 GIÂY. Gộp chung thì giao diện không phân biệt được "đang vẽ lại" với "đang chạy
   * model", mà đó đúng là thứ người dùng cần phân biệt — họ báo "ban đầu tưởng nó lag ko hoạt
   * động, phải chờ 1 lúc sau nó mới tách nền xong".
   */
  matteState: { path: string; since: number } | null;
  /**
   * Chế độ CHẤM ĐIỂM trên phông đang bật — người dùng bấm vào ảnh để đánh dấu chỗ AI dò sót.
   * Sống ở store vì hai nơi cách xa nhau cùng đọc nó: nút bật nằm trong `BackgroundPanel`,
   * còn lớp bắt cú click nằm trong `Viewer`.
   */
  bgSpotPick: boolean;
  /** Bán kính điểm sắp chấm, theo tỉ lệ cạnh dài ảnh (0.005–0.06). */
  bgSpotRadius: number;
  /**
   * KẾT QUẢ `/matte` THEO TỪNG ẢNH — khoá là đường dẫn file. Hai việc, một bảng:
   *
   *   · hiện LÝ DO khi hỏng (thiếu model, không tìm thấy chủ thể) trong tab Phông nền;
   *   · trả lời câu hỏi mà bộ điều phối `/preview` phải hỏi TRƯỚC MỖI LƯỢT RENDER: "engine đã
   *     có mặt nạ tóc của tấm này chưa?". Chưa hỏi bao giờ = không có khoá; hỏi rồi = có khoá.
   *
   * THEO TỪNG ẢNH chứ không phải một ô duy nhất như bản cũ, vì một ô duy nhất nói dối ở đúng
   * thao tác thường gặp nhất: tách hỏng ảnh A rồi mở ảnh B, tab Phông nền vẫn in nguyên lý do
   * hỏng của A lên B.
   *
   * KHÔNG PHẢI SỰ THẬT TUYỆT ĐỐI, và không cần phải thế: engine chỉ giữ 4 mặt nạ (`_SUBJECT_LIMIT`)
   * nên một mục ở đây có thể đã bị đẩy ra bên kia. Lượt `/preview` kế tiếp khai `matte: "cold"`
   * trong meta và bảng này được sửa lại ngay — xem `usePreviewScheduler`.
   */
  matteResults: Record<string, MatteStatus>;

  // ── khung mặt vẽ đè ───────────────────────────────────────────────────────
  /**
   * Bật lưới khuôn mặt đầy đủ. Mặc định TẮT: nó che mất chính khuôn mặt đang chỉnh, nên chỉ
   * nên bật khi người dùng muốn kiểm tra máy có bắt đúng không.
   */
  faceOverlay: boolean;
  /**
   * Mười lớp vẽ đè, bật/tắt riêng từng cái. Thay cho một công tắc `faceOverlay` duy nhất, vì
   * bốn loại contour trả lời BỐN câu hỏi khác nhau (giải phẫu / biên da thật / chân tóc / phần
   * ước lượng) và bật hết cùng lúc thì hình rối tới mức không đọc được.
   */
  overlayLayers: OverlayLayers;
  /** Hình học đã tải cho ảnh đang mở, hoặc null nếu chưa tải / ảnh không có mặt. */
  faceGeom: LandmarkResult | null;
  /**
   * Thanh bóp mặt con trỏ đang chạm vào. Khác `faceOverlay`: cái này luôn hoạt động, kể cả khi
   * lưới đang tắt, vì "thanh này sắp bóp chỗ nào" là câu hỏi người dùng cần trả lời NGAY lúc
   * định kéo, không phải câu hỏi để bật một chế độ riêng lên mà xem.
   */
  hoverSlider: string[];
  /**
   * «Soi vùng» — bật lên thì hover/kéo một thanh bóp mặt là Viewer hiện heatmap vùng thanh đó
   * nắm + mũi tên hướng kéo (`/reshape/region`). Mặc định TẮT và KHÔNG persist: nó là chế độ
   * soi của phiên làm việc, không phải cấu hình máy.
   */
  sliderXray: boolean;

  // ── undo ──────────────────────────────────────────────────────────────────
  history: HistoryEntry[];
  /** Trỏ vào mục ĐANG được áp dụng; −1 = ngăn xếp rỗng. */
  historyIndex: number;

  // ── tuning / Control Center ───────────────────────────────────────────────
  tuningSchema: TuningKnob[] | null;
  tuningValues: Record<string, number | number[]> | null;
  tuningDirty: boolean;
  tuningState: 'idle' | 'loading' | 'ready' | 'error';
  tuningError: string | null;
  /** Những khoá server đã KẸP khác với giá trị gửi đi — §4.5 phải liệt kê ra. */
  tuningClamped: string[];
  isControlCenterOpen: boolean;
  /** Hộp «Chép chỉnh sửa» (RT-09) — ở store để ⌘⇧C (useShortcuts) mở được mà không xuyên prop qua Header. */
  isCopyEditsOpen: boolean;

  // ── preset của từng tab ───────────────────────────────────────────────────
  /**
   * MỌI preset của MỌI tab, đọc một lần từ `GET /presets` lúc khởi động.
   *
   * Một danh sách chung chứ không phải chín danh sách: mỗi mục tự mang `section` của nó, và mục
   * «Preset» ở cuối mỗi tab lọc ra phần của mình. Chín ô riêng nghĩa là chín chỗ phải nhớ cập
   * nhật sau mỗi lần lưu hay xoá.
   *
   * Nguồn sự thật là ĐĨA, không phải mảng này: mọi lời gọi lưu/xoá đều trả về từ engine rồi mới
   * ghi vào đây. Không có nhánh nào ghi lạc quan trước khi engine xác nhận — một preset hiện lên
   * màn hình mà không có file phía sau sẽ biến mất ở lần tải lại trang, và người dùng chỉ phát
   * hiện ra sau khi đã tin nó.
   */
  presets: TabPreset[];
  /** Các preset vừa bị xoá trong phiên hiện tại (tối đa 5) — cho phép khôi phục ngay bằng một cú bấm. */
  deletedPresets: TabPreset[];
  /**
   * BẢNG CHÉP CHỈNH SỬA (RT-09, 22/08) — ⌘⇧C chụp các tab đã chọn của ảnh đang mở, ⌘⇧V dán lên
   * lô đã chọn. Sống trong store (không phải state cục bộ) vì người chép ở một ảnh rồi đi chọn
   * 50 ảnh khác mới dán — bảng phải sống qua mọi lượt đổi ảnh. Không lưu qua phiên: chỉnh sửa
   * của hôm qua dán nhầm lên lô hôm nay là ca không ai muốn.
   */
  editClipboard: EditClipboard | null;
  /**
   * CHỈNH ĐỒNG THỜI (HM-RT-15 pha 2) — bật thì mỗi cú chỉnh (nhả tay) trên ảnh đang mở LAN
   * sang các ảnh đang chọn: thanh trượt cộng phần chênh của cú kéo, thứ khác gán (`lanChinhSua`).
   * Mặc định TẮT ⇒ `setParam` đi đúng đường cũ từng dòng. Không lưu qua phiên — một chế độ «tay
   * mình đang kéo 40 ảnh» mà tự bật lại sáng hôm sau là cái bẫy. Bật/tắt ở menu chuột phải dải phim;
   * chip trên dải phim nói nó đang bật.
   */
  chinhDongLoat: boolean;
  /** Thư mục engine đang ghi preset — hiện ra ở mục «Preset» để chép sang máy khác. */
  presetsDir: string | null;
  presetsState: 'idle' | 'loading' | 'ready' | 'error';
  presetsError: string | null;

  // ── export ────────────────────────────────────────────────────────────────
  outputDir: string | null;

  exportSettings: ExportSettings;
  job: StoreExportJob | null;
  isExportOpen: boolean;

  toasts: Toast[];
}

/**
 * KẾT QUẢ MỘT LƯỢT NẠP LỰA CHỌN KHÁCH — bốn con số để màn hình nói ra sự thật đầy đủ.
 *
 * Vì sao bốn chứ không một «thành công/thất bại»: bốn tình huống dưới đây xảy ra CÙNG LÚC trong
 * một lượt nạp thật (khách chọn 80 tấm, studio đã xoá 12 tấm khỏi thư viện, 3 tấm vốn đã GIỮ sẵn,
 * 9 tấm có ghi chú) và mỗi con số dẫn tới một hành động khác nhau của người dùng.
 */
export interface KetQuaNapLuaChon {
  /** Số tấm khách chọn mà app vừa gắn cờ GIỮ (đã trừ những tấm vốn đã GIỮ sẵn). */
  daGiu: number;
  /** Tổng số tấm khách chọn. */
  tongChon: number;
  /** Tấm khách chọn nhưng KHÔNG còn trong thư viện đang mở — phải báo bằng số, không im lặng. */
  khongCon: number;
  /** Số ghi chú đã nhận. */
  soGhiChu: number;
}

export interface RetouchActions {
  // hạ tầng
  checkHealth(): Promise<void>;
  retryHealth(): Promise<void>;
  setWorkspace(w: Workspace): void;
  toggleTheme(): void;
  setTheme(t: ThemePref): void;

  // thư viện
  addPhotos(paths: string[]): void;
  /**
   * LUẬT EXIF → PRESET (HM-RT-26) — áp luật cho các ảnh VỪA NHẬP. `addPhotos` tự gọi khi có luật hiệu
   * lực; không luật ⇒ không gọi (0 lượt `/exif` — IDENTITY). Chỉ ảnh CHƯA ai chỉnh (params mặc định,
   * và vẫn đúng tham chiếu lúc nhập khi EXIF về — đụng một thanh trong lúc chờ là ảnh ấy bị bỏ qua).
   * Cả lượt = MỘT bước undo «Luật tự áp». Trả số ảnh đã áp.
   */
  apLuatExifKhiNhap(ids: readonly string[]): Promise<number>;
  /**
   * KHÔI PHỤC PHIÊN đã lưu (18/08) — dựng lại thư viện từ `retouch-session.json` lúc mở app.
   *
   * Chỉ chạy khi thư viện đang TRỐNG: người dùng đã kịp thêm ảnh trong lúc chờ engine dậy thì
   * việc mới thắng, phiên cũ bỏ (tự lưu sẽ ghi đè nó bằng trạng thái mới — «phiên» là trạng thái
   * mới nhất, không phải bản sao lưu). Ảnh có path chết KHÔNG crash: `loadThumbs` dán error
   * `unreadable` sẵn có, `reloadPhoto` là đường thử lại. Gọi từ `initRetouchSessionPersistence`.
   */
  restoreSession(doc: RetouchSessionDoc): void;
  /**
   * BLANK CANVAS (§3.2) — dựng một tài liệu KHÔNG có file trên đĩa, chọn nó, mở tab Design.
   *
   * Đây là "trường hợp N=0 của Collage": một `Photo` `kind:'canvas'`, `path:''`. Nó KHÔNG đi qua
   * bất cứ endpoint engine nào (mọi endpoint `imread` từ path) — app tự dựng+hiển thị, engine chỉ
   * ghép lúc xuất (đường HYBRID như Design). Vì thế `startBlankCanvas` không gọi `/preview`:
   * `requestPreview` tự nhận ra canvas và bỏ qua.
   *
   * Trả về ID của canvas vừa dựng — `openProject` cần nó để đặt doc vào ĐÚNG tài liệu mới,
   * không phải đoán qua `photoId` (thứ có thể đã bị một selectPhoto chen ngang đổi mất).
   */
  startBlankCanvas(spec: CanvasSpec): string;
  /**
   * COLLAGE (03/08) — dựng một tài liệu ghép ảnh từ một `CollageDoc` (hộp thoại tạo đưa sang),
   * chọn nó, mở tab CẮT (bảng bố cục sống ở đó — khác Blank Canvas mở tab Design).
   *
   * Cùng khuôn `startBlankCanvas` từng dòng: id tổng hợp không phải đường dẫn, không `/preview`
   * (collage là canvas — `selectPhoto` tự né mọi cửa engine), trả id để người gọi trỏ đúng tài
   * liệu vừa dựng. `dirty` bật sẵn từ `makeCollage` — collage vào lô «Đã sửa» ngay khi ra đời.
   */
  startCollage(doc: CollageDoc): string;
  /**
   * CỬA GHI DUY NHẤT vào `photos[id].collage` — nhận một hàm biến đổi bất biến (doc cũ → doc
   * mới), tự bật `dirty`. KHÔNG `requestPreview`: collage không có đường `/preview` (app tự vẽ
   * canvas), xin một lượt render là xin cho ảnh KHÁC đang mở đâu đó vẽ lại vô cớ.
   */
  updateCollage(id: string, up: (d: CollageDoc) => CollageDoc): void;
  /** Chọn/bỏ chọn một Ô collage trên canvas — xem doc `collageActiveTile`. */
  setCollageActiveTile(i: number | null): void;
  /**
   * MỞ MỘT FILE DỰ ÁN `.retouchdesign` (đã parse) — dựng canvas đúng khổ+nền rồi đặt trọn doc
   * design vào. Hai store một cú: thiếu vế sau là mở file ra một canvas TRẮNG TINH và người dùng
   * tưởng file hỏng, trong khi doc nằm đó không ai gắn vào.
   */
  openProject(spec: CanvasSpec, doc: DesignDoc): void;
  /**
   * Dựng lại canvas/collage của phiên trước — VỚI ID CHO SẴN (20/08).
   *
   * VÌ SAO KHÔNG DÙNG LẠI `startBlankCanvas`/`startCollage`: hai hàm ấy sinh id mới bằng
   * `Date.now()`, mà `useDesignStore.docs` khoá theo id CŨ và `CollageTile.photoId` cũng trỏ
   * theo khoá cũ — sinh id mới là khôi phục ra một canvas trắng với một doc mồ côi nằm cạnh.
   * Nó cũng KHÔNG đổi `section`: khôi phục là đặt lại hiện trường, không phải một cú bấm nút
   * (`retouch-session.json` đã nhớ tab rồi, và tab ấy phải thắng).
   */
  restoreDesignSession(entries: readonly DesignSessionCanvas[], photoId: string | null): void;
  loadThumbs(): Promise<void>;
  removePhoto(id: string): void;
  /**
   * Bỏ MỌI ảnh ra khỏi phiên — về đúng màn hình lúc mới mở app.
   *
   * Cùng ngữ nghĩa `removePhoto` và cùng lời hứa: **file trên đĩa không bị đụng tới** (quyết
   * định #3 01/08). Không phải vòng lặp gọi `removePhoto` từng ảnh — làm thế là N lượt ghi
   * store, N lần `selectPhoto` ảnh kế (mỗi lần một lượt `/preview` cho một ảnh sắp bị xoá ở
   * vòng sau), và lô 300 ảnh thì đó là 300 lượt vẽ lại cả cây.
   */
  removeAllPhotos(): void;
  /**
   * Bỏ những ảnh ĐANG CHỌN ra khỏi phiên — cùng lời hứa với `removePhoto`: file trên đĩa không
   * bị đụng tới.
   *
   * Một lượt ghi cho cả lô, cùng lý do với `removeAllPhotos`: gọi `removePhoto` N lần là N lượt
   * vẽ lại cả cây, và mỗi lần nó lại tự mở một ảnh kế — có thể chính là ảnh sẽ bị xoá ở vòng
   * sau, tức một lượt `/preview` ném đi.
   */
  removeSelectedPhotos(): void;
  /** Bỏ đánh dấu chọn, không đụng ảnh nào. */
  clearSelection(): void;
  selectPhoto(id: string): void;
  reloadPhoto(id: string): void;
  toggleSelected(id: string, additive: boolean): void;
  /** Chọn MỌI ảnh trong `photoIds` thô — kể cả ảnh đang bị bộ lọc dải phim giấu. */
  selectAll(): void;
  /**
   * ⌘A (UX-06, 22/08): chọn mọi ảnh ĐANG HIỆN trên dải phim (sau lọc + sắp xếp) — đúng cái mắt
   * thấy. Đang lọc «Đã gắn cờ» mà ⌘A rồi áp preset cho cả 300 ảnh ẩn là loại lỗi người dùng
   * phát hiện khi đã giao ảnh. Không có ảnh nào hiện thì không làm gì.
   */
  selectAllVisible(): void;
  /**
   * Shift-click (UX-06): chọn DẢI từ ảnh đang mở (`photoId`, mốc như Lightroom) tới `id`, theo
   * thứ tự dải phim ĐANG HIỆN, CỘNG vào lựa chọn hiện có. Không có ảnh mở hoặc một trong hai
   * đầu không nằm trong dải hiện thì rơi về toggle một ô — không bao giờ nuốt cú bấm.
   */
  selectRangeTo(id: string): void;
  setRating(id: string, n: Rating): void;
  /**
   * CỜ GIỮ/LOẠI cho một lô ảnh — MỘT bước undo cho cả lô (UX-11, khuôn RT-06).
   *
   * Nhận MẢNG chứ không nhận một id: thao tác thật của người dùng khi cull là «đánh dấu những
   * tấm đang chọn», và một API nhận một id thì mọi chỗ gọi sẽ tự viết vòng lặp — mỗi vòng lặp
   * là một bước undo nữa. Lô một tấm chỉ là `[id]`.
   *
   * KHÔNG XOÁ FILE NÀO. Đây là nhãn trong phiên; xem `CullFlag` trong `lib/types.ts`.
   */
  setCull(ids: readonly string[], flag: CullFlag): void;
  /** Phím P / nút cờ: bật GIỮ, bấm lại khi cả lô đang GIỮ thì về «chưa xét». */
  togglePick(ids: readonly string[]): void;
  /** Phím X / nút loại: bật LOẠI, bấm lại khi cả lô đang LOẠI thì về «chưa xét». */
  toggleReject(ids: readonly string[]): void;
  /** Lô mà một phím cull nhắm tới: đang chọn thì lô chọn, không thì tấm đang mở (§5.1). */
  cullTargetIds(): string[];
  /**
   * Mở ảnh TRƯỚC / SAU trong filmstrip — cửa duy nhất cho phím tắt `,` và `.` (I7).
   *
   * Ở store chứ không ở hook phím tắt, vì "ảnh kế tiếp là ảnh nào" phải có đúng một câu trả lời.
   * Từ 03/08 câu trả lời đó là `visiblePhotoIds()` — dải phim có lọc + sắp xếp, và `,`/`.` phải
   * bước đúng theo thứ tự đang bày trước mắt, không phải theo `photoIds` thô: cảnh báo cũ ở đây
   * («một bản sao của phép cộng chỉ số… sẽ lệch ngay lần đầu ai đó thêm bộ lọc») đã thành hiện
   * thực, và cách trả nợ là cả hook lẫn dải cùng đọc MỘT selector.
   *
   * KHÔNG vòng lại đầu/cuối: ở ảnh cuối bấm `.` thì đứng yên. Vòng lại là mất dấu vị trí trong
   * một lô 300 ảnh — người dùng bấm nhanh sáu cái rồi không biết mình đang ở đâu.
   */
  selectPhotoBy(delta: number): void;

  /* ── buổi chụp / khách (mục 7, phiên 2) ───────────────────────────────────
     SÁU HÀNH ĐỘNG, MỘT LỜI HỨA: không hành động nào ở đây chạm file trên đĩa. Buổi là NHÃN —
     xoá một buổi là xoá cái nhãn, ảnh nằm nguyên chỗ của nó (xem đầu `lib/buoiChup.ts`). */

  /**
   * Nạp sổ buổi từ đĩa lúc mở app. Gọi từ `initBuoiChupPersistence`, KHÔNG phải từ màn hình.
   *
   * Tự bỏ qua khi trong RAM đã có buổi: người dùng kịp bấm «Buổi mới» trong lúc chờ đọc file thì
   * việc mới thắng — cùng luật với `restoreSession`, và cùng lý do (phiên là trạng thái mới
   * nhất, không phải một bản sao lưu để đè lên hiện tại).
   */
  napBuoiChup(doc: BuoiChupDoc): void;
  /**
   * Dựng một buổi mới, MỞ nó, và (nếu có `anhIds`) dán nhãn cho những ảnh đó. Trả `id` mới.
   *
   * Trả id chứ không để người gọi đọc `buoiId` sau đó: cùng lý do với `startBlankCanvas` — một
   * `chonBuoi` chen ngang giữa hai dòng là người gọi thao tác nhầm lên buổi khác.
   */
  taoBuoi(input: TaoBuoiInput & { anhIds?: readonly string[] }): string;
  /**
   * Sửa một buổi. `patch` chỉ đụng những trường có mặt; `suaLuc` tự cập nhật (nó là thứ quyết
   * định thứ tự của danh sách «nhảy nhanh»). Không đổi được `id`/`taoLuc` — hai thứ đó là danh
   * tính, và một danh tính sửa được thì mọi tham chiếu tới nó đều là phỏng đoán.
   */
  suaBuoi(id: string, patch: Partial<Omit<BuoiChup, 'id' | 'taoLuc' | 'suaLuc'>>): void;
  /**
   * Xoá NHÃN buổi. TUYỆT ĐỐI KHÔNG ĐỤNG ẢNH: file trên đĩa nằm nguyên, và ảnh đang mở cũng
   * KHÔNG bị gỡ khỏi phiên — chỉ rụng cái nhãn `Photo.buoiId`. Đang mở chính buổi đó thì về
   * «không buổi», tức về đúng hành vi của app trước tính năng này.
   */
  xoaBuoi(id: string): void;
  /**
   * Mở một buổi (hoặc `null` = đóng, về «không buổi»).
   *
   * Trước khi rời, cờ cull của buổi cũ được CHỐT vào bản ghi của nó (`dongBoCullBuoi`); sau khi
   * vào, cờ đã nhớ của buổi mới được dán lại lên những ảnh đang mở mang nhãn ấy. Thiếu vế đầu
   * thì đóng buổi A mở buổi B là mất một buổi cull; thiếu vế sau thì mở lại A xong cờ vẫn trắng.
   *
   * KHÔNG tự nạp thư mục và KHÔNG tự áp preset — hai việc đó tốn thời gian thật và phải do người
   * dùng bấm. `BuoiChupBar` mời họ bằng một nút, không làm lén.
   */
  chonBuoi(id: string | null): void;
  /**
   * Dán / gỡ nhãn buổi cho một lô ảnh. `null` = gỡ nhãn («không buổi»).
   *
   * Nhận MẢNG chứ không một id, cùng lý do với `setCull`: thao tác thật là «những tấm đang chọn
   * thuộc buổi này», và một API nhận một id thì mọi chỗ gọi tự viết vòng lặp.
   */
  ganAnhVaoBuoi(ids: readonly string[], buoiId: string | null): void;

  /* ── gallery giao khách (mục 8, phiên 3) ────────────────────────────────── */

  /**
   * NHỚ MỘT GALLERY VỪA XUẤT vào buổi của nó. Không buổi ⇒ không làm gì (và đó là đường hợp lệ:
   * gallery vẫn nằm trên đĩa, chỉ là không có buổi nào để mà ghi tên nó vào).
   */
  nhoGallery(buoiId: string | null, galleryId: string): void;
  /**
   * NẠP LỰA CHỌN CỦA KHÁCH — cửa DUY NHẤT biến một file `.json` / một mã dán thành cờ GIỮ.
   *
   * Ba lời hứa, và cả ba đều là lý do hàm này nằm ở store chứ không ở màn hình:
   *   1. **MỘT bước undo cho cả lô** — đi qua đúng một `setCull(ids,'pick')` (luật RT-06). Người
   *      dùng nạp nhầm file của buổi khác thì một cú ⌘Z trả lại tất cả.
   *   2. **KHÔNG gỡ cờ của ai** — chỉ GẮN `'pick'`. Studio có thể đã tự cull trước khi khách trả
   *      lời, và một lượt «đồng bộ hoá» xoá cờ LOẠI của họ là xoá một buổi làm việc.
   *   3. **Ảnh không tìm thấy phải ĐẾM ĐƯỢC** — trả về số, người gọi hiện ra. Im lặng ở đây là
   *      «bấm Nạp xong không thấy gì xảy ra».
   */
  napLuaChonKhach(doc: GalleryDoc, lua: LuaChonKhach): KetQuaNapLuaChon;

  // UI
  setSection(s: SectionId): void;
  setCropEditing(v: boolean): void;
  setViewMode(v: ViewMode): void;
  setStripFilter(f: StripFilter): void;
  /**
   * GỢI Ý LỌC ẢNH (HM-AI-04) — ghi `Photo.goiY` cho các ảnh có trong `ketQua` (khoá = id ảnh).
   * CHỈ ghi trường ấy: không undo, không `dirty`, không `renderRev`, KHÔNG chạm `cull` — máy gợi ý,
   * Boss quyết. Id không còn trong thư viện (ảnh đã gỡ giữa lô chấm) bị bỏ qua.
   */
  datGoiY(ketQua: Readonly<Record<string, GoiYLoc>>): void;
  /** Bật/tắt chế độ lưới (phím G) — xem `gridMode`. */
  setGridMode(v: boolean): void;
  /** Đổi cỡ ô lưới, px; giá trị được kẹp vào dải `GRID_CELL_SIZES`. */
  setGridCell(px: number): void;
  /** `desc` bỏ trống = giữ nguyên chiều đang có — hàng «đảo chiều» trong popover truyền riêng nó. */
  setStripSort(sort: StripSort, desc?: boolean): void;
  setStripExpanded(v: boolean): void;
  setZoom(z: number): void;
  setPan(p: { x: number; y: number }): void;
  toggleGroupOpen(groupId: string, open?: boolean): void;
  setFaceOverlay(on: boolean): void;
  setBgSpotPick(on: boolean): void;
  setBgSpotRadius(r: number): void;
  /**
   * Bảo đảm mặt nạ tách chủ thể đã sẵn sàng cho ảnh đang mở, rồi vẽ lại.
   *
   * Tự bỏ qua khi engine báo `cached` — không hiện thanh tiến độ cho một thao tác tức thì, và
   * không gọi lại khi người dùng chỉ kéo thanh `spill`.
   */
  ensureMatte(): Promise<void>;
  setOverlayLayers(next: OverlayLayers): void;
  setHoverSlider(keys: string[]): void;
  /** Công tắc «Soi vùng» — xem doc `sliderXray`. */
  setSliderXray(on: boolean): void;
  /** Tải hình học khuôn mặt cho ảnh đang mở. Tự bỏ qua nếu đã có hoặc chưa mở ảnh nào. */
  loadFaceGeom(force?: boolean): Promise<void>;

  // tham số — CỬA DUY NHẤT ghi vào params
  /**
   * `cach` (HM-RT-15 pha 2b) chỉ có nghĩa khi CHỈNH CÙNG LÚC đang bật: `'gan'` = giá trị người dùng
   * nói thẳng (gõ số, nhấp đúp về mặc định) ⇒ mọi ảnh trong nhóm nhận ĐÚNG số ấy; vắng/`'cong'` = cú
   * kéo ⇒ các ảnh kia cộng phần chênh. Tắt chế độ ⇒ bị bỏ qua, đường cũ từng dòng.
   */
  setParam(path: ParamPath, value: ParamValue, phase: 'drag' | 'commit', cach?: CheDoDan): void;
  /**
   * Thanh «—» (HM-RT-15 pha 2b): chế độ chỉnh cùng lúc đang bật, nhóm có ≥ 2 ảnh, và giá trị ở `path`
   * KHÔNG cùng một số trên mọi ảnh của nhóm. Ảnh đang mở so ở mốc ĐÃ CHỐT (trước cú kéo đang chạy) —
   * thanh đang cùng số không nhấp nháy «—» giữa lúc kéo. Đọc lười lúc vẽ, không phải state: không
   * lượt ghi store nào chỉ để thanh biết mình lệch.
   */
  lechNhom(path: string): boolean;
  setSubject(subject: Subject): void;
  applySuggested(): void;
  /**
   * Nút AUTO COLOR: chỉ nạp phần MÀU của đề xuất (cân bằng trắng + phơi sáng), không đụng các
   * nhóm chân dung. Khác `applySuggested` ở đúng chỗ đó — bấm Auto ở tab Màu mà bị kéo luôn 20
   * thanh da/mụn/nếp nhăn là một cú bấm không ai đoán trước được hậu quả.
   *
   * LUÔN đo lại qua `/analyze` thay vì dùng bản cache trong `photo.analysis`: phần đo màu vừa
   * được thêm vào engine, và một bản analysis cũ (đo trước khi engine khởi động lại) sẽ trả về
   * toàn giá trị mặc định — nút bấm xong ảnh đứng im, không ai hiểu vì sao.
   */
  applySuggestedColor(): Promise<void>;
  /**
   * ỐNG HÚT CÂN BẰNG TRẮNG (HM-RT-01): ghi Nhiệt/Sắc engine vừa giải vào hai thanh sẵn có — MỘT
   * bước undo có tên, không chạm trường nào khác. `photoId` là ảnh LÚC BẤM: ảnh đã đổi trong lúc
   * chờ `/wb/pick` thì không ghi (con số đo trên ảnh kia). Lõi gọi ở `store/ongHutWb.ts`.
   */
  applyWhiteBalancePick(photoId: string, temperature: number, tint: number): void;
  /**
   * LEVELS ĐO TỪ ẢNH (HM-RT-10/11): ghi CẢ NHÓM Levels mà engine vừa đo (`/levels/auto` · `/levels/pick`) — MỘT bước
   * undo có tên (`'levels auto'` · `'levels picker'`), không chạm nhóm khác. Nhóm đi qua `mergeParams` (lá đúng
   * kiểu mới nhận). `photoId` là ảnh LÚC BẤM: đổi ảnh trong lúc chờ ⇒ không ghi. Trùng số cũ ⇒ không bước rỗng.
   */
  applyLevels(photoId: string, levels: unknown, label: 'levels auto' | 'levels picker'): void;
  /**
   * KHỚP TÔNG THEO ẢNH MẪU (HM-RT-18): ghi ĐIỂM đường RGB + chế độ áp mà engine vừa sinh (`/tone/match`) — MỘT bước
   * undo «tone match», chỉ hai trường `curve.rgb`/`curve.mode` (ba đường kênh + bốn thanh tham số giữ nguyên).
   * `photoId` là ảnh LÚC BẤM: đổi ảnh trong lúc chờ ⇒ không ghi. Trùng cũ ⇒ không bước rỗng.
   */
  applyToneMatch(photoId: string, curve: { rgb: number[]; mode: string }): void;
  resetGroup(groupId: ParamGroupId): void;
  toggleBypass(groupId: string): void;
  clearAllEdits(): void;
  /**
   * NÂNG CẤP công thức lên phiên bản xử lý HIỆN HÀNH (CORE-01b) — lệnh TƯỜNG MINH duy nhất đổi được
   * `pipeline_version` của một ảnh đã có. Đổi pixel (thứ tự vá mụn trước màu + một nguồn dò mask), nên
   * là MỘT bước undo (lô: một bước lô). `ids` bỏ trống = ảnh đang mở. Trả số ảnh đã nâng.
   *
   * R1 (26/09): ảnh có makeup RIÊNG từng mặt mà luật mặt đổi (bản < 7 → ≥ 7) hỏi engine ghép mặt cũ ↔ mới
   * (`POST /faces/match`) rồi mới nâng — nên hàm là async. Mặt có bộ riêng rơi khỏi danh sách mới / ghép không an toàn /
   * engine không trả lời ⇒ ẢNH ẤY KHÔNG NÂNG (công thức giữ nguyên) + một thông báo gọn. Xem `ghepMakeupTheoMat`.
   */
  upgradePipeline(ids?: readonly string[]): Promise<number>;
  undo(): void;
  redo(): void;
  /**
   * NHẢY THẲNG TỚI MỘT BƯỚC — bảng lịch sử kiểu Photoshop (I6).
   *
   * Ngăn xếp này VỐN đã lưu trạng thái từng bước: mỗi `HistoryEntry` mang một cây `params` đầy
   * đủ đã `cloneParams`, không phải một "delta" phải phát lại từ đầu. Nên nhảy tới bước 3 rồi
   * bước 47 rồi lại bước 3 đều là MỘT phép ghi params, chi phí bằng đúng một lần Undo — không
   * có đường nào phải diễn lại 44 bước ở giữa.
   *
   * Và vì mục lưu THAM SỐ chứ không lưu PIXEL (I6, nguyên văn: "đừng lưu ảnh, lưu THAM SỐ"), 80
   * bước của một ảnh 44.8 MP tốn cỡ trăm KB chứ không phải hàng GB.
   */
  jumpToHistory(index: number): void;
  /**
   * SNAPSHOT CÓ TÊN (HM-RT-14) — xem `lib/snapshot.ts`. Chụp / đổi tên / xoá KHÔNG đẩy bước undo và không
   * đổi `params` (nên không đổi `dirty`/`renderRev`); `apSnapshot` là MỘT bước undo. Chụp trả id mới, hoặc null
   * (không có ảnh, canvas, đủ trần).
   */
  chupSnapshot(ten?: string): string | null;
  doiTenSnapshot(id: string, ten: string): void;
  xoaSnapshot(id: string): void;
  apSnapshot(id: string): void;

  /* ── preset của từng tab ──────────────────────────────────────────────────
     Năm hàm, một cơ chế. Xem khối ghi chú dài ở phần cài đặt bên dưới. */
  loadPresets(): Promise<void>;
  /** Lưu MỌI thanh trượt của một tab thành một preset mang tên người dùng gõ. */
  saveTabPreset(section: SectionId, name: string): Promise<boolean>;
  /** Áp một preset lên ẢNH ĐANG MỞ — một bước undo, chỉ đụng các nhóm của tab đó. */
  applyTabPreset(id: string): void;
  /**
   * G4 — áp một preset lên MỌI ảnh đang chọn ở dải phim. MỘT bước undo cho cả lô (RT-06).
   *
   * `ids` (tuỳ, mục 7 phiên 2) — áp lên MỘT LÔ CHỈ ĐỊNH thay vì lô đang chọn. Có vì lời mời «áp
   * preset mặc định của buổi» nhắm đúng những tấm VỪA NẠP: đường duy nhất khác là ghi đè
   * `selectedIds` rồi trả lại, mà `selectedIds` là thứ quyết định LÔ XUẤT — mượn tạm nó để làm
   * một việc khác là một cửa sổ mà một cú ⌘E chen vào sẽ xuất nhầm lô. Vắng `ids` ⇒ hành vi cũ,
   * từng bit.
   */
  applyTabPresetToSelected(id: string, ids?: readonly string[]): void;
  /**
   * S6-look (08/09) — ÁP MỘT «LOOK» TRANG ĐIỂM: một cú bấm, một bước undo.
   *
   * `faceIndex` là NGƯỜI đang được chọn ở dải mặt của `MakeupPanel` (`null` = bộ CHUNG áp mọi
   * mặt). Không phải một tham số cho đủ bộ: bấm Dạ tiệc khi đang tinh chỉnh riêng «Người 2» mà
   * look rơi vào bộ chung là trang điểm nhầm người — và người dùng chỉ phát hiện ra sau khi đã
   * kéo thêm mười thanh trên tấm sai.
   *
   * KHÁC `applyTabPreset` ở một chỗ quyết định: look GHI ĐÈ TỪNG ĐƯỜNG, không thay cả tab.
   * `applySectionValues` (đường của preset) ghi TOÀN BỘ trường của tab, khoá nào vắng thì rơi về
   * mặc định TEMPLATE — dùng nó ở đây thì mỗi cú bấm look sẽ xoá luôn nhuộm tóc, lens, và bật
   * lại `makeup.enabled` mà người dùng vừa tắt để so sánh. Đó là hợp đồng ĐÚNG của preset («áp
   * preset X luôn cho ra đúng X») và SAI của look.
   */
  applyMakeupLook(lookId: MakeupLookId, faceIndex: number | null): void;
  /**
   * Chụp `sections` của ảnh đang mở vào bảng chép (RT-09). Không có ảnh/tab nào thì không làm gì.
   * `cheDo` (HM-RT-15) = cách dán mặc định của bảng — hộp Chép chọn; vắng = gán như cũ.
   */
  copyEdits(sections: readonly SectionId[], cheDo?: CheDoDan): void;
  /**
   * Dán bảng chép — MỘT bước undo dạng lô (cùng khuôn `applyTabPresetToSelected`/RT-06); ảnh đã
   * đúng giá trị thì bỏ qua. Trả về số ảnh đã đổi để người gọi nói lại bằng toast.
   *
   * Targets (Boss order: «sync colour across the whole batch»):
   *   · `'selected'` (default): every selected photo — with no selection, the open photo (RT-09).
   *   · `'visible'`: EVERY photo shown in the filmstrip under the current filter/sort
   *     (`visiblePhotoIds` — the same source as ⌘A), NOT the whole library: a photo filtered out is
   *     one the user said «leave alone for now». The numbers are copied EXACTLY, with no per-photo
   *     skin-tone matching — the UI must say so: photos shot in different light will still differ.
   *   · an id array (HM-RT-15): an EXPLICIT target — the filmstrip context menu (right-clicking a
   *     photo outside the selection pastes to that photo only, as in Finder/Lightroom).
   *
   * `cheDo` (HM-RT-15): `'gan'` | `'cong'` — vắng thì theo `editClipboard.cheDo` (hộp Chép đã chọn),
   * bảng chép cũ không có trường ấy thì gán. Nhãn bước và toast nói rõ «cộng» — nhầm cộng với gán
   * là sai cả lô, nên chữ trên màn không được để hai thao tác trông như một.
   */
  pasteEdits(target?: 'selected' | 'visible' | readonly string[], cheDo?: CheDoDan): number;
  /** Bật/tắt chỉnh đồng thời (HM-RT-15 pha 2) — xem `chinhDongLoat`. */
  setChinhDongLoat(on: boolean): void;
  deleteTabPreset(id: string): Promise<void>;
  /** Khôi phục một preset vừa bị xoá trong phiên hiện tại (ghi lại file gốc lên đĩa). */
  restoreDeletedPreset(id: string): Promise<boolean>;
  /** Ẩn dòng gợi ý khôi phục của preset vừa xoá. */
  dismissDeletedPreset(id: string): void;
  /**
   * HM-KT-19 — quay preset `id` về bản `ban` trong sổ lịch sử của nó. Engine GHI MỘT BẢN MỚI (bản
   * đang dùng còn nguyên trong sổ); ở đây chỉ thay preset trong danh sách + toast. KHÔNG áp lên
   * ảnh nào — cùng luật «bấm tên preset mới là áp» của `applyTabPreset`.
   */
  revertTabPreset(id: string, ban: number): Promise<boolean>;
  /** Trả MỌI thanh trượt của MỘT tab về mặc định gốc. Không đụng tab khác. */
  resetSection(section: SectionId): void;

  loadPreset(file: File): Promise<void>;

  // preview
  requestPreview(reason: PreviewReason): void;
  cancelPreview(): void;
  invalidateSessions(): void;
  /** Khung xem báo cỡ THẬT của nó (px thiết bị, cạnh dài) để chọn khổ ảnh xem trước. */
  setViewportPx(longEdgeDevicePx: number): void;

  // tuning
  loadTuning(): Promise<void>;
  setTuningValue(key: string, value: number | number[]): void;
  saveTuning(): Promise<void>;
  resetTuningKnob(key: string): void;
  resetAllTuning(): void;
  setControlCenterOpen(open: boolean): void;
  setCopyEditsOpen(open: boolean): void;

  // export
  setOutputDir(dir: string | null): void;
  setExportSettings(patch: Partial<ExportSettings>): void;
  setExportOpen(open: boolean): void;
  startExport(photoIds: string[]): Promise<void>;
  /**
   * CHẠY TIẾP một lô xuất dở mà engine giữ sổ (HM-KT-05 + HM-RT-16) — engine dựng phần còn lại
   * từ params ĐÃ ĐÓNG BĂNG, store chỉ theo dõi nó như một lô ⌘E (chip header, toast xong).
   * Trả `false` khi không chạy (đang có lô khác, hoặc engine báo không còn gì để làm).
   */
  chayTiepLoXuat(id: string, conLai: number): Promise<boolean>;
  /** Thân THEO DÕI một job xuất đã có id — chung cho ⌘E và chạy tiếp. Chỉ store gọi. */
  theoDoiLoXuat(id: string, luot: number): void;
  cancelExport(): Promise<void>;
  /**
   * Bỏ kết quả của lô xuất gần nhất khỏi màn hình.
   *
   * Có vì `Header` giờ vẽ `job.error` ra một chip đỏ: một chip đỏ không tắt được sẽ nằm lại trên
   * thanh header suốt phiên làm việc sau MỘT lần xuất hỏng, và thứ luôn đỏ thì thôi mang nghĩa.
   * Chỉ được gọi khi job ĐÃ KẾT THÚC — bỏ một job đang chạy khỏi state là mất luôn đường theo dõi
   * nó, nên hàm này tự từ chối trường hợp đó thay vì tin người gọi.
   */
  dismissJob(): void;

  // toast
  /**
   * `sticky` (15/08, cho workspace Cut): toast KHÔNG tự tắt sau 6 s — chỉ tắt khi bấm.
   * MẶC ĐỊNH THEO TONE (UX-09, 22/08): `error` DÍNH, `ok`/`warn` tan sau 6 s. Trước đây mọi tone
   * đều tan trừ khi người gọi nhớ truyền `{sticky:true}` — 0/9 chỗ gọi lỗi của Retouch nhớ, nên
   * lỗi nhập ảnh/lưu preset/xuất lô biến mất khi thợ rời mắt 6 giây. Truyền `sticky:false` để
   * một lỗi nhẹ vẫn tự tan.
   * `action` (RT-11): nút hành động trên toast — xem `Toast.action` ở lib/types.ts.
   * `detail` (05/09): dòng phụ mờ dưới câu chính — xem `Toast.detail`.
   */
  pushToast(
    tone: ToastTone,
    text: string,
    opts?: { sticky?: boolean; action?: Toast['action']; detail?: string },
  ): string;
  dismissToast(id: string): void;

  // ── nội bộ: chỉ `usePreviewScheduler` và luồng export gọi ─────────────────
  _setPreviewState(next: PreviewState): void;
  /** CORE-01: xem `previewRefining`. Cùng giá trị thì không ghi (không kéo ai vẽ lại). */
  _setPreviewRefining(on: boolean): void;
  _applyBefore(photoId: string, url: string, meta: PhotoMeta, faces: number, ms: number, cropSig: string | null): void;
  /**
   * `settle` = đồng thời đặt `previewState` về idle trong CÙNG lượt ghi (PF-03). Bộ điều phối từng
   * gọi `_applyAfter` rồi `_setPreviewState(idle)` liền sau — zustand không gộp hai `set()` cùng
   * tick thành một commit React (đo Profiler 22/08: 2 set = 2 lượt vẽ cả cây), nên một khung
   * preview tốn 3 lượt vẽ thay vì 2.
   */
  _applyAfter(photoId: string, url: string, faces: number, ms: number, settle?: boolean): void;
  _setPhotoError(photoId: string, error: PhotoError | null): void;
  /**
   * Ghi lại điều engine vừa nói về mặt nạ của MỘT ảnh. `null` = "quên đi, không còn biết nữa"
   * — dùng khi `/preview` khai `matte: "cold"` cho một ảnh ta tưởng đã có.
   */
  _noteMatte(path: string, status: MatteStatus | null): void;
  _applyAnalysis(photoId: string, analysis: Analysis): void;
}

export type RetouchStore = RetouchState & RetouchActions;

/* ================================================================================================
 * HÀM THUẦN DÙNG CHUNG
 * ============================================================================================== */

/**
 * BỐN NẤC CỠ Ô LƯỚI, px bề ngang tối thiểu của một ô (UX-11).
 *
 * Bốn nấc rời chứ không phải một thanh trượt liên tục: cỡ ô là thứ người dùng đặt một lần rồi
 * quên, và một thanh trượt ở đó mời người ta chỉnh 137px — một con số vừa ngoài lưới 4px của
 * `LUAT-GIAO-DIEN` vừa chẳng hơn gì 140. Bốn con số đều chia hết cho 4 và đều là bội của 20:
 * 100 (liếc cả buổi chụp), 140 (mặc định — bằng đúng `minmax(140px,…)` của panel lưới có sẵn ở
 * dải phim, hai cách nhìn cùng một khổ ô), 200, 280 (soi mặt trước khi loại).
 */
export const GRID_CELL_SIZES: readonly number[] = [100, 140, 200, 280];

/**
 * Ảnh này có gì để xuất không.
 *
 * `dirty` = "ảnh xuất ra sẽ KHÁC ảnh gốc", chứ không phải "người dùng đã chạm vào slider". Chọn
 * một chip Subject cũng làm ảnh khác đi, và một lô export bỏ sót những ảnh đó là bỏ sót đúng thứ
 * người dùng vừa làm.
 */
function computeDirty(params: RetouchParams): boolean {
  return !isIdentityParams(params);
}

/**
 * KHỔ ẢNH NHỎ XIN ENGINE — theo mật độ điểm ảnh thật: ô dải thư viện ~90 px CSS có 180 px thật trên
 * Retina, xin 160 là trình duyệt phải phóng ⇒ mờ. Màn thường xin 160, Retina 320; trần 512 vì
 * `service.py:_thumb()` tự kẹp ở đó. Cần hạ thì hạ TRẦN — đừng quay lại một số cố định.
 */
const THUMB_PX = Math.min(512, Math.round(160 * Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)));

/** Chốt chặn cho `loadThumbs`, để hai lần gọi không chạy song song trên cùng hàng đợi. */
let thumbsRunning = false;
/**
 * BẢN CÔNG THỨC mà ô dải phim của từng ảnh đã được xin với (`/thumb` + `pipeline_version`, rà soát vòng 1 26/09).
 * RAW bản ≥ 7 giải mã khác bản 1–6 (vai sáng nén), nên nâng cấp / ⌘Z nâng cấp / áp snapshot khác bản phải xin lại ô
 * (`xinLaiThumb`). Lệch bản mà ảnh không phải RAW thì engine trả đúng byte cũ — chỉ tốn một lượt `/thumb` rẻ.
 */
const thumbBan = new Map<string, number>();
/**
 * «CÓ AI XIN THÊM TRONG LÚC ĐANG CHẠY KHÔNG» — vá khe hở MU-02.
 *
 * Ba thợ của `loadThumbs` thoát ngay khi hàng cạn, nhưng `thumbsRunning` chỉ tắt ở `finally`,
 * tức muộn hơn ít nhất một microtask. Một `addPhotos` rơi đúng khe đó bị chối («đang chạy rồi»)
 * trong khi thực ra không còn thợ nào để nhặt lô mới. Cờ này để lời chối ấy vẫn để lại dấu.
 */
let thumbsAgain = false;

/**
 * SỐ ẢNH NHỎ GOM MỘT LƯỢT GHI, và khoảng chờ tối đa của đuôi lô (ms).
 *
 * 16 là điểm cân: mỗi lượt ghi `photos` là một bản sao cỡ N + một lượt vẽ lại cả dải phim, nên
 * ít lượt ghi thì rẻ; nhưng lô càng to thì ô ảnh nhỏ càng hiện thành từng mảng lớn, và ở tốc độ
 * thật (~30 ms/thumb × 3 thợ) 16 tấm là ~160 ms — dưới ngưỡng mắt đọc ra là «khựng».
 * 120 ms cho đuôi lô: thư mục 5 ảnh không bao giờ đủ 16, không có hẹn giờ thì chúng nằm chờ tới
 * khi cả vòng chạy xong.
 */
const LO_THUMB = 16;
const LO_THUMB_MS = 120;

/**
 * Ảnh nhỏ sống tới khi ảnh bị gỡ khỏi thư viện — vòng đời KHÁC before/after. Đừng gộp vào
 * `revokeUrls` (chạy cả lúc chỉ đổi ảnh): dải phim sẽ rỗng dần trong khi làm việc.
 */
function revokeThumb(photo: Photo | undefined): void {
  if (photo?.thumbUrl) URL.revokeObjectURL(photo.thumbUrl);
}

// Chỉ giữ preview của ba ảnh vừa xem; không giữ bitmap của cả thư viện.
const recentPreviewIds: string[] = [];

function revokeUrls(photo: Photo | undefined): void {
  if (!photo) return;
  const urls = new Set([photo.beforeUrl, photo.afterUrl].filter((u): u is string => !!u));
  for (const url of urls) URL.revokeObjectURL(url);
}

function nextId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * ĐI TRÊN NGĂN XẾP UNDO, NHƯNG CHO CỜ GIỮ/LOẠI — bản song sinh của `historyWalk` (lib/historyModel).
 *
 * Cùng MỘT mô hình trước/sau: lùi từ `cur` về `target` là áp `before` của từng bước bị lùi (theo
 * thứ tự ngược, nên bước XA nhất ghi sau cùng và thắng), tiến là áp `after`. Ảnh bị nhiều bước
 * đụng chỉ giữ lần ghi cuối — cùng lý do với `historyWalk`: một lượt `set()` cho cả cú ⌘Z.
 *
 * VÌ SAO KHÔNG NHÉT VÀO `historyWalk`: hàm đó trả `Map<string, RetouchParams>`, và cờ cull không
 * phải params (xem `HistoryEntry.cull`). Ép chung một Map thì kiểu trả về thành union và MỌI chỗ
 * gọi cũ phải phân nhánh. Hàm ở đây đọc đúng một trường `e.cull` — nó không nhân bản một dòng
 * logic nào của bản kia, nó là phép đi cho một tải khác.
 *
 * HÀM THUẦN, export để gate `check:retouch` gọi thẳng mà không phải dựng store.
 */
export function cullWalk(
  history: readonly HistoryEntry[],
  cur: number,
  target: number,
): Map<string, CullFlag> {
  const writes = new Map<string, CullFlag>();
  if (target < cur) {
    for (let i = cur; i > target; i -= 1) {
      for (const it of history[i]?.cull ?? []) writes.set(it.photoId, it.before);
    }
  } else {
    for (let i = cur + 1; i <= target; i += 1) {
      for (const it of history[i]?.cull ?? []) writes.set(it.photoId, it.after);
    }
  }
  return writes;
}

/* ================================================================================================
 * GỘP BƯỚC UNDO — "một thao tác của người dùng" là một LƯỢT XỬ LÝ SỰ KIỆN, không phải một `set()`
 * ============================================================================================== */

/**
 * Cờ "trong lượt này đã có một bước undo được đẩy vào rồi".
 *
 * VÌ SAO CẦN: `Group.reset()` ở `components/panels/Group.tsx` reset một nhóm bằng cách duyệt mảng
 * hàng của chính nhóm đó và gọi `set(path, default, 'commit')` cho TỪNG hàng — đó là thiết kế
 * đúng (mảng hàng là nơi duy nhất biết nhóm UI "Skin Texture" gồm những trường nào), nhưng nó
 * biến một cú bấm thành 8–11 bước undo. Đo được trên nhóm Blemish Removal: 9 lần bấm Undo mới về
 * lại được trạng thái trước khi reset. Cùng lỗi đó làm cặp L/R của `PairSlider` tốn 2 bước cho
 * một cú kéo.
 *
 * CÁCH GỘP: mọi `pushHistory` trong CÙNG một lượt xử lý sự kiện ghi đè lên cùng một mục. Ranh giới
 * là một microtask — trình duyệt vét hàng đợi microtask sau khi handler đồng bộ chạy xong, nên hai
 * cú bấm khác nhau của người dùng KHÔNG BAO GIỜ rơi vào cùng một lượt, còn một vòng `for` trong
 * một handler thì luôn luôn. Không dùng mốc thời gian: "hai commit cách nhau dưới 50 ms" gộp nhầm
 * hai lần bấm nhanh, còn một vòng lặp 11 hàng trên máy chậm thì lại vượt ngưỡng.
 */
let stepOpen = false;

/** MỘT object idle dùng chung — `previewState` giữ nguyên tham chiếu khi đã idle, không kéo ai vẽ lại. */
const PREVIEW_IDLE: PreviewState = { phase: 'idle' };

/** Trạng thái ngay TRƯỚC tick 'drag' đầu tiên của cú kéo đang diễn ra — mốc `before` cho lúc nhả tay. */
let dragBase: { photoId: string; params: RetouchParams } | null = null;

/** Thanh «—» (HM-RT-15 pha 2b) — bộ đo có nhớ + mảng «ảnh khác» của nhóm, xem `lechNhom`. */
const doLech = taoBoDoLech();
let nhomKhac: { photos: unknown; sel: readonly string[]; pid: string | null; khac: RetouchParams[] } | null = null;

function openStep(): boolean {
  const alreadyOpen = stepOpen;
  if (!alreadyOpen) {
    stepOpen = true;
    queueMicrotask(() => {
      stepOpen = false;
    });
  }
  return alreadyOpen;
}

/* ================================================================================================
 * PAN — 120 sự kiện/giây không được thành 120 lượt render của cả app
 * ============================================================================================== */

/**
 * `pointermove` trên trackpad bắn ~120 lần/giây, và mỗi `set()` của zustand là một lượt commit của
 * React. Đo được: 7,4 ms/commit → ~890 ms công việc React cho mỗi giây kéo, trên một máy chỉ có
 * 1000 ms mỗi giây. Gộp về ĐÚNG MỘT lần ghi mỗi khung hình cắt nó xuống một nửa và, quan trọng
 * hơn, đặt lần ghi vào đúng nhịp vẽ thay vì rải ngẫu nhiên giữa hai khung.
 *
 * AN TOÀN vì `Viewer.handlePanMove()` tính vị trí mới từ `drag.from` — mốc chụp lúc `pointerdown` —
 * chứ không đọc lại `pan` của store. Các giá trị giữa chừng là ghi đè thuần: mất một cái không đổi
 * kết quả, chỉ cái CUỐI CÙNG có nghĩa. Giá phải trả là store trễ tối đa một khung (≈16 ms) so với
 * con trỏ; đổi lại `pan` không còn là thứ ai đọc ngay sau khi ghi được nữa — nếu sau này có chỗ
 * cần `getState().pan` đúng tức thì thì nó phải gọi `flushPan()` trước.
 *
 * Đây KHÔNG phải cách sửa đủ: gốc rễ là `App.tsx` đăng ký bằng `useStore()` trần nên mọi `set()`
 * của store đều render lại cả app. Xem ghi chú ở đầu file — cách sửa đúng là một selector cho một
 * trường, và nó nằm trong `App.tsx`.
 */
let panFrame: number | null = null;
let panPending: { x: number; y: number } | null = null;

/** Không có `requestAnimationFrame` (Node, test) thì rơi về ~60 Hz bằng `setTimeout`. */
/**
 * KHỔ ẢNH XEM TRƯỚC — cận dưới, cận trên, và bước chết.
 *
 * `MIN` 1600 giữ nguyên hành vi cũ làm SÀN: không máy nào tệ hơn bản trước.
 *
 * `MAX` 2600 là trần chi phí, chọn theo số đo chứ không theo cảm giác: khung 1600 px tốn ~157 ms
 * cho một khung bóp mặt; phần tính theo pixel tăng gần tuyến tính nên 2600 px (2,6× diện tích)
 * rơi vào khoảng 300–350 ms. Đó là khổ khung NÉT; lúc đang kéo, nhóm kéo sống chỉ trả khổ tương
 * tác 0,62× (bảng đầu `lib/draftTier.ts`). Nới cao hơn nữa thì tấm ảnh
 * nét thêm không ai thấy — mắt đã hết chi tiết ở tỉ lệ 1:1 — mà thời gian chờ sau mỗi nhả tay
 * thì thấy ngay.
 *
 * `STEP` 120 là ngưỡng chết chống rung: kéo mép cửa sổ hay hiện thanh cuộn làm cỡ nhích vài
 * pixel, mà mỗi lần đổi khổ là VỨT phiên engine (khoá cache là `(path, max_size)`) và trả lại
 * 1,7–3,4 giây phiên lạnh. 120 px ≈ 5% của một khung 2400 — dưới mức đó mắt không phân biệt nổi.
 */
const PREVIEW_PX_MIN = 1600;
const PREVIEW_PX_MAX = 2600;
const PREVIEW_PX_STEP = 120;

function clampPreviewPx(px: number): number {
  if (!Number.isFinite(px) || px <= 0) return PREVIEW_PX_MIN;
  // Làm tròn xuống bội của STEP rồi mới kẹp: nhờ vậy hai cửa sổ chênh nhau vài pixel cho ra
  // CÙNG một khổ, tức cùng một phiên engine — hai người dùng cùng máy không đá phiên của nhau.
  const q = Math.floor(px / PREVIEW_PX_STEP) * PREVIEW_PX_STEP;
  return Math.max(PREVIEW_PX_MIN, Math.min(PREVIEW_PX_MAX, q));
}

const schedulePanFrame =
  typeof requestAnimationFrame === 'function'
    ? (fn: () => void): number => requestAnimationFrame(fn)
    : (fn: () => void): number => setTimeout(fn, 16) as unknown as number;

const unschedulePanFrame =
  typeof cancelAnimationFrame === 'function'
    ? (handle: number): void => cancelAnimationFrame(handle)
    : (handle: number): void => clearTimeout(handle as unknown as ReturnType<typeof setTimeout>);

function dropPendingPan(): void {
  if (panFrame !== null) unschedulePanFrame(panFrame);
  panFrame = null;
  panPending = null;
}

/* ================================================================================================
 * GHI KẾT QUẢ /health — VÀ CHỈ GHI KHI CÂU TRẢ LỜI THẬT SỰ ĐỔI (mũi PIN, 30/08)
 * ==============================================================================================
 * ĐO ĐƯỢC TRƯỚC KHI SỬA (`scripts/retouch/do-pin.ts`, cửa sổ rảnh 35 giây, app không ai đụng):
 *
 *     màn                              nhịp/35s   ghi store   VẼ LẠI CẢ VỎ RETOUCH
 *     retouch · 0 ảnh, engine khoẻ         1           1              1
 *
 * Một lượt hỏi `/health` thành công mà KHÔNG có gì đổi vẫn kéo theo một lượt vẽ lại toàn bộ vỏ
 * Retouch. Đường đi: `apiHealth()` trả một object mới tinh mỗi lần (nó là `await res.json()`),
 * `set({ health: h })` nhét object mới ấy vào store, và `health` nằm trong DANH SÁCH TRẮNG của
 * `selectAppState` (`App.tsx`) — nơi chú thích của chính nó nói thẳng *«Thêm một khoá vào đây là
 * nhận rằng mỗi lần nó đổi thì cả cây vẽ lại»*. `useShallow` so THAM CHIẾU, nên `{ok:true,…}`
 * mới mang nội dung y hệt vẫn là "đã đổi".
 *
 * Tức: hai lần vẽ lại toàn cây MỖI PHÚT, suốt phiên, để nói đúng một câu «engine vẫn khoẻ» —
 * câu mà 99,99 % thời gian không đổi một ký tự. Trên máy đang cắm điện thì không ai thấy; trên
 * pin thì đó là CPU thức dậy, layout chạy lại, và màn hình được vẽ lại vì không lý do gì cả.
 *
 * Chữa TẬN GỐC ở đây chứ không ở `App.tsx`: bỏ `health` khỏi danh sách trắng chỉ chuyển cục nợ
 * sang chỗ khác (Header vẫn phải đọc nó), còn `useShallow` sâu hơn thì làm chậm MỌI khoá khác.
 * Đúng chỗ là nguồn: đừng công bố một thay đổi không hề xảy ra.
 *
 * VÌ SAO `JSON.stringify` LÀ ĐỦ VÀ KHÔNG PHẢI MỘT PHÉP SO LƯỜI: `Health` là thứ vừa được
 * `JSON.parse` từ CÙNG một engine, nên thứ tự khoá do engine quyết định và ổn định giữa hai lần
 * hỏi liên tiếp; object bé (dăm trường + hai mảng chuỗi ngắn). Rủi ro duy nhất của phép so này
 * là "báo đổi trong khi không đổi" — tức rơi về đúng hành vi CŨ, không mất tin nào.
 */
function ghiHealth(
  set: (patch: Partial<RetouchState>) => void,
  get: () => RetouchState,
  baseUrl: string,
  health: Health | null,
  healthState: HealthState,
): void {
  const truoc = get();
  if (
    truoc.baseUrl === baseUrl &&
    truoc.healthState === healthState &&
    JSON.stringify(truoc.health ?? null) === JSON.stringify(health ?? null)
  ) {
    return; // KHÔNG `set` ⇒ không ai bị đánh thức
  }
  set({ baseUrl, health, healthState });
}

/* ================================================================================================
 * STORE
 * ============================================================================================== */

/** Luồng sự kiện của job export. Một cái duy nhất, và nó KHÔNG phải state. */
let jobStream: AbortController | null = null;
/** Hàm ĐÓNG của vòng poll (xem `moNhip`), không phải id đồng hồ — vòng này tự đổi nhịp theo
 *  `document.visibilityState` nên nó sở hữu cả một tay nghe `visibilitychange` phải gỡ. */
let jobPoll: (() => void) | null = null;

function stopJobTransport(): void {
  jobStream?.abort();
  jobStream = null;
  if (jobPoll !== null) jobPoll();
  jobPoll = null;
}

/*   Luật 2 của §N6 — «hai đường huỷ, một bia mộ»: «lệnh đã xuống engine chưa» phải là DỮ LIỆU chứ
   không phải suy đoán. Ở đây dữ liệu ấy là `id` (có id = job đã tồn tại bên engine). Chưa có id
   ⇒ cắm bia mộ vào `huyLuotXuat` rồi để CHÍNH `startExport` chốt: nó đọc bia mộ ở hai cửa —
   ngay trước `POST /jobs` (chưa gửi gì thì đừng gửi nữa) và ngay sau khi id về (đã gửi rồi thì
   đi đường huỷ thường). JavaScript chạy một luồng nên không có khe µs như bên Rust: giữa hai
   cửa ấy không ai chen vào giữa được.

   Một BỘ ĐẾM LƯỢT chứ không phải một cờ boolean: cú huỷ của lô TRƯỚC không được phép giết lô
   SAU. Bia mộ chỉ có hiệu lực với đúng số lượt nó được cắm.  */
let luotXuat = 0;
let huyLuotXuat = -1;

/**
 * Khoá của lần tải hình học khuôn mặt gần nhất — `${photoId}:${nonce}`.
 *
 * Để NGOÀI store có chủ ý: nó không phải trạng thái giao diện, không ai vẽ nó ra, và đưa vào
 * store thì mỗi lần ghi là một lượt render của cả cây chỉ để nói "đã tải rồi".
 */
let faceGeomKey = '';

/** Ảnh này có bộ makeup riêng từng mặt (`makeup.faces`) VÀ lần nâng đổi luật mặt (bản < 7 → ≥ 7: «sắp trước, cắt sau»)
 *  ⇒ chỉ số `FaceMakeup.index` phải được ghép lại theo người (R1). Mọi ảnh khác nâng như cũ, không hỏi engine. */
function canGhepMat(params: RetouchParams): boolean {
  return (params.makeup?.faces?.length ?? 0) > 0
    && pipelineVersionOf(params.pipeline_version) < PIPELINE_VERSION_MAT_LON_RAW_SAU
    && PIPELINE_VERSION_CURRENT >= PIPELINE_VERSION_MAT_LON_RAW_SAU;
}

/**
 * R1 (26/09): chỉ số `FaceMakeup.index` là thứ tự trong danh sách mặt CỦA CÔNG THỨC — `makeup.faces` là trường per-face DUY
 * NHẤT mang chỉ số bộ dò (đốm `spots_off`, nét cọ, lớp cục bộ đều theo toạ độ; soát 26/09). Ghép theo `kq` của engine
 * (`retouch/ghep_mat.py`: tâm hai mống mắt lệch ≤ 0,25 IPD, đơn ánh, không ứng viên thứ hai trong 0,5 IPD):
 *   · entry trơ ở CẢ HAI luật (chỉ số rác/âm/ngoài cả hai danh sách — `makeup.for_face` không khớp mặt nào) ⇒ giữ nguyên;
 *   · entry trơ ở luật cũ mà sẽ trúng một mặt ở luật mới ⇒ KHÔNG nâng (không tự dưng áp bộ riêng cho một người);
 *   · mặt cũ rơi khỏi danh sách mới («mat») / ghép không an toàn («mo_ho») ⇒ KHÔNG nâng;
 *   · còn lại đổi `index` sang mặt mới — thứ tự entry giữ nguyên ⇒ luật «entry đầu thắng» giữ nguyên.
 */
function ghepMakeupTheoMat(params: RetouchParams, kq: FaceMatch): RetouchParams | 'mat' | 'mo_ho' {
  const faces = params.makeup.faces;
  const ra: typeof faces = [];
  for (const e of faces) {
    const i = Number(e?.index);
    if (!Number.isInteger(i) || i < 0 || (i >= kq.cu && i >= kq.moi)) { ra.push(e); continue; }
    if (i >= kq.cu) return 'mo_ho';
    const j = kq.ghep[i];
    if (j === null || j === undefined) return kq.lyDo[i] === 'mat' ? 'mat' : 'mo_ho';
    ra.push({ ...e, index: j });
  }
  return { ...params, makeup: { ...params.makeup, faces: ra } };
}

export const useStore = create<RetouchStore>()((set, get) => {
  /** Ảnh đang mở, hoặc undefined. Dùng nội bộ — component thì đọc bằng selector. */
  const current = (): Photo | undefined => {
    const { photoId, photos } = get();
    return photoId ? photos[photoId] : undefined;
  };

  /** Ghi params của một ảnh + tính lại `dirty`. Không đụng tới history và không gọi preview. */
  const putParams = (photoId: string, params: RetouchParams): void => {
    let editedQueuedName: string | null = null;
    set((s) => {
      const photo = s.photos[photoId];
      if (!photo) return s;
      const inFlight = s.job;
      const hitQueue =
        inFlight !== null &&
        !isJobTerminal(inFlight.state) &&
        inFlight.queuedIds?.includes(photoId) === true &&
        !inFlight.editedAfterQueueIds?.includes(photoId);
      if (hitQueue) editedQueuedName = photo.name;
      return {
        photos: {
          ...s.photos,
          // `renderRev` — xem docstring của nó ở `lib/types.ts` (audit R2-003).
          [photoId]: { ...photo, params, dirty: computeDirty(params), renderRev: photo.renderRev + 1 },
        },
        ...(hitQueue && inFlight
          ? {
              job: {
                ...inFlight,
                editedAfterQueueIds: [...(inFlight.editedAfterQueueIds ?? []), photoId],
              },
            }
          : {}),
      };
    });
    if (editedQueuedName) {
      get().pushToast(
        'warn',
        translate(
          getLang(),
          '«{name}» was edited after queueing — the running export uses the earlier version.',
          { name: editedQueuedName },
        ),
      );
    }
  };

  /** Ô dải phim của các ảnh vừa đổi params mà LỆCH bản công thức đã xin ô (`thumbBan`) ⇒ xin lại, THAY khi ô mới về
   *  (ô cũ đứng yên tới lúc ấy — không nháy ô trống). Chưa có ô / ô hỏng ⇒ vòng `loadThumbs` tự xin đúng bản. */
  const xinLaiThumb = (ids: Iterable<string>): void => {
    for (const id of ids) {
      const p = get().photos[id];
      if (!p?.thumbUrl || isCanvas(p)) continue;
      const ban = pipelineVersionOf(p.params.pipeline_version);
      if (thumbBan.get(id) === ban) continue;
      thumbBan.set(id, ban);
      void apiThumb(p.path, THUMB_PX, ban).then((blob) => {
        const q = get().photos[id];
        if (!q?.thumbUrl || thumbBan.get(id) !== ban) return; // ảnh đã gỡ / bản đổi tiếp ⇒ lượt sau lo
        const url = URL.createObjectURL(blob);
        URL.revokeObjectURL(q.thumbUrl);
        set((s) => ({ photos: { ...s.photos, [id]: { ...s.photos[id], thumbUrl: url } } }));
      }, () => { if (thumbBan.get(id) === ban) thumbBan.delete(id); }); // hỏng ⇒ giữ ô cũ, lần đổi kế xin lại
    }
  };

  /**
   * Đẩy MỘT bước vào ngăn xếp undo.
   *
   * `before` là bắt buộc, không suy ra được: mục đầu tiên của một ảnh cần một mốc để lùi về, và
   * mốc đó là trạng thái TRƯỚC thay đổi. Thiếu nó thì undo bước đầu tiên không có chỗ nào để đi,
   * và người dùng mất luôn khả năng quay lại ảnh chưa chỉnh.
   *
   * Kéo một slider từ 0 tới 55 phải là MỘT bước undo, không phải 55 — nên chỉ `phase: 'commit'`
   * mới tới được đây.
   *
   * Và reset một nhóm 8 hàng phải là MỘT bước undo, không phải 8 — nên lời gọi thứ hai trở đi
   * TRONG CÙNG một lượt xử lý sự kiện GHI ĐÈ mục vừa đẩy thay vì đẩy thêm mục mới. Xem `openStep`.
   */
  const pushHistory = (
    photoId: string,
    before: RetouchParams,
    after: RetouchParams,
    label: string,
  ): void => {
    /* Bước Thiết kế đang chờ chốt đi TRƯỚC (HM-KT-15): nó xảy ra trước cú commit này. */
    niemLichSuDesign();
    const merge = openStep();
    set((s) => {
      // Gộp vào mục vừa đẩy trong cùng lượt. Cửa `photoId` là bắt buộc: `applyHistory()` có thể
      // đổi sang ảnh khác giữa chừng, và ghi đè params của ảnh A lên một mục của ảnh B là hỏng
      // ngăn xếp undo theo cách không sửa được. Cửa `design`: không gộp params vào một bước Thiết
      // kế — nhánh params của bước ấy bị `applyHistory` trung hoà, gộp vào là mất lượt lùi params.
      const head = merge ? s.history[s.historyIndex] : undefined;
      if (head && head.photoId === photoId && !head.design) {
        const history = s.history.slice();
        // Nhãn lấy của lời gọi CUỐI, vì mục này giờ mô tả trạng thái cuối: `Group.reset()` gọi
        // `onResetGroup` sau vòng lặp, nên bước đọc ra là "reset blemish" chứ không phải tên
        // của trường lá cuối cùng trong nhóm.
        // Giữ `before` của mục đang mở: lượt gộp chỉ đổi trạng thái SAU, mốc lùi là của lời gọi đầu.
        // Mục đang mở là bước LÔ (chỉnh cùng lúc, HM-RT-15): `historyWalk` đọc `after` của từng
        // phần tử lô chứ không đọc `params` — phần tử của ảnh chủ phải nhận cùng trạng thái sau.
        const batch = head.batch?.map((it) => (it.photoId === photoId ? { ...it, after: cloneParams(after) } : it));
        history[s.historyIndex] = { ...head, params: cloneParams(after), label, ...(batch ? { batch } : {}) };
        return { history };
      }

      // Cắt bỏ nhánh redo: một thao tác mới sau khi undo làm nhánh cũ không còn với tới được.
      const trimmed = s.history.slice(0, s.historyIndex + 1);
      if (!trimmed.some((e) => e.photoId === photoId)) {
        // Nhãn bằng TIẾNG ANH vì `lib/i18n.ts` lấy chính câu tiếng Anh làm khoá tra: một nhãn
        // tiếng Việt viết cứng ở đây thì bảng lịch sử KHÔNG dịch được sang tiếng Anh (nó không
        // có khoá nào để tra), tức là công tắc ngôn ngữ bỏ sót đúng dòng đầu tiên của mọi ảnh.
        const base = cloneParams(before);
        trimmed.push({ photoId, params: base, before: base, label: 'Open photo' });
      }
      trimmed.push({ photoId, params: cloneParams(after), before: cloneParams(before), label });
      const overflow = Math.max(0, trimmed.length - HISTORY_LIMIT);
      return {
        history: overflow ? trimmed.slice(overflow) : trimmed,
        historyIndex: (overflow ? trimmed.length - overflow : trimmed.length) - 1,
      };
    });
  };

  /** Đổi tên bước undo đang mở, không đụng tới params. Dùng cho `resetGroup` — xem ở đó. */
  const relabelStep = (label: string): void => {
    set((s) => {
      const entry = s.history[s.historyIndex];
      if (!entry) return s;
      const history = s.history.slice();
      history[s.historyIndex] = { ...entry, label };
      return { history };
    });
  };

  /**
   * Đi từ bước đang đứng tới bước `index` — dùng chung cho undo, redo và bảng lịch sử.
   *
   * Áp `before`/`params` của TỪNG bước đi qua (xem `lib/historyModel.ts`), gộp thành MỘT lượt ghi
   * store dù lô có 120 ảnh — mỗi `set()` là một lượt vẽ cả cây, 120 lượt cho một cú ⌘Z là thứ
   * người dùng thấy bằng mắt.
   */
  const applyHistory = (index: number): void => {
    const { history, historyIndex: cur, photoId } = get();
    if (index < 0 || index >= history.length || index === cur) return;
    /* BƯỚC GẮN CỜ KHÔNG ĐƯỢC GHI PARAMS (UX-11) — và đây là một bẫy đã suy ra được trước khi nó
       cắn. `HistoryEntry` bắt `params`/`before` phải có mặt, nên một bước cull thuần phải điền
       hai trường ấy bằng params HIỆN TẠI của ảnh chủ. `historyWalk` không biết chuyện đó và sẽ
       ghi cái ảnh chụp ấy trở lại — vô hại 99% lần, nhưng chết đúng chuỗi này: kéo thanh trượt
       (params đã đổi, chưa commit) → bấm X (bước cull chụp params GIỮA CHỪNG) → nhả tay (bước
       commit) → ⌘Z hai lần. Lần ⌘Z thứ hai sẽ dán params giữa chừng đè lên params trước khi kéo.

       Cách chữa KHÔNG đụng `lib/historyModel.ts` (file dùng chung, mũi khác đang giữ): đưa cho
       `historyWalk` một BẢN SAO TẠM của ngăn xếp trong đó mỗi bước cull mang `batch: []` — nhánh
       lô của nó lặp qua không phần tử nào, tức bước cull góp đúng 0 lượt ghi params. Bản sao chỉ
       sống trong lời gọi này, KHÔNG vào store: `dropPhotosFromHistory` vẫn thấy hình dạng thật
       (một bước `batch: []` thật sẽ bị nó xoá sạch mỗi lần gỡ một tấm ảnh bất kỳ). */
    /* Bước THIẾT KẾ (HM-KT-15) cùng khuôn bước cull: `params`/`before` của nó chỉ là chỗ đứng
       (params ảnh chủ LÚC ĐẨY) — ghi ngược lại là dán params cũ đè lên params hiện tại. */
    const forParams = history.map((e) => (e.cull || e.design ? { ...e, batch: [] } : e));
    const writes = historyWalk(forParams, cur, index);
    const cullWrites = cullWalk(history, cur, index);
    const designWrites = designWalk(history, cur, index);
    set((s) => {
      let photos = s.photos;
      for (const [id, params] of writes) {
        const photo = photos[id];
        if (!photo) continue;
        const next = cloneParams(params);
        photos = { ...photos, [id]: { ...photo, params: next, dirty: computeDirty(next), renderRev: photo.renderRev + 1 } };
      }
      for (const [id, flag] of cullWrites) {
        const photo = photos[id];
        if (!photo || photo.cull === flag) continue;
        photos = { ...photos, [id]: { ...photo, cull: flag } };
      }
      /* ⌘Z MỘT BƯỚC CULL PHẢI GỠ CẢ CỜ ĐÃ NHỚ TRONG BUỔI (mục 7). Thiếu dòng này thì hoàn tác
         trả cờ trên màn hình về cũ nhưng bản ghi buổi vẫn giữ cờ đã gỡ — và lần sau mở lại buổi,
         `addPhotos` dán nó trở lại: một cú Undo bị máy âm thầm làm ngược. Không có cull nào bị
         ghi (⌘Z một bước params thường) thì `dongBoCullBuoi` trả đúng tham chiếu cũ, không tốn
         một phép sao chép. */
      const buois = cullWrites.size > 0 ? dongBoCullBuoi(s.buois, s.buoiId, photos) : s.buois;
      return buois === s.buois
        ? { photos, historyIndex: index }
        : { photos, historyIndex: index, buois: [...buois] };
    });
    xinLaiThumb(writes.keys()); // ⌘Z / ⌘⇧Z qua một bước nâng cấp đổi bản công thức ⇒ ô dải phim theo
    if (designWrites.size) {
      /* Chỉ ảnh còn trong thư viện: một bước lô «Áp cho mọi ảnh» có thể mang ảnh đã gỡ — dựng lại
         doc cho nó là đẻ ma (đúng lỗi 20/08 mà `dropDocs` sinh ra để chặn). */
      const photos = get().photos;
      for (const id of [...designWrites.keys()]) if (!photos[id]) designWrites.delete(id);
      useDesignStore.getState().apTuLichSu(designWrites);
    }
    const landing = historyLanding(history, cur, index);
    if (photoId && writes.has(photoId)) {
      // Ảnh đang mở vừa đổi: vẽ lại tại chỗ, KHÔNG nhảy ảnh — với một bước lô thì ảnh đang mở là
      // thứ người dùng cần thấy về cũ, không phải tấm cuối lô (lỗi RT-06 cũ).
      get().requestPreview({ kind: 'commit', changed: ALL_GROUPS });
    } else if (landing && landing.photoId !== photoId) {
      // Bước vừa đi qua thuộc về ảnh khác: mở ảnh đó ra, nếu không thì người dùng thấy một nút
      // Undo "không làm gì cả" trong khi nó vừa đổi một ảnh họ không nhìn thấy.
      get().selectPhoto(landing.photoId);
    }
  };

  /**
   * Đẩy MỘT bước cho CẢ LÔ — áp preset cho N ảnh đã chọn là một thao tác, không phải N.
   * Ảnh chủ = ảnh đang mở nếu nó thuộc lô (⌘Z sau đó vẽ lại đúng tấm đang nhìn), không thì ảnh
   * đầu lô. Cắt nhánh redo + trần 80 bước y như `pushHistory`; lô KHÔNG gộp vào bước đang mở.
   */
  /**
   * Đẩy MỘT bước cho một thao tác GẮN CỜ (UX-11) — một cú bấm X trên 40 ảnh là một bước, không 40.
   *
   * Ảnh chủ chọn theo đúng luật của `pushBatchHistory`: ảnh đang mở nếu nó thuộc lô (⌘Z sau đó
   * không nhảy khung xem đi đâu), không thì ảnh đầu lô — bảng lịch sử và `entryTouches` cần một
   * ảnh để trỏ vào.
   *
   * `params`/`before` = params HIỆN TẠI của ảnh chủ, KHÔNG clone: bước này không nói gì về tham
   * số, và `applyHistory` đã trung hoà nhánh params của bước cull (xem ghi chú ở đó) nên hai
   * trường này chỉ còn là chỗ đứng cho hợp đồng kiểu. Clone một cây 5,6 KB để làm chỗ đứng thì
   * 300 cú bấm cờ là 1,7 MB rác.
   *
   * KHÔNG gộp vào bước đang mở (`openStep`): gắn cờ không phải một cú kéo có nhiều tick.
   */
  const pushCullHistory = (items: readonly HistoryCullItem[], label: string): void => {
    if (items.length === 0) return;
    niemLichSuDesign();
    set((s) => {
      const head = items.find((it) => it.photoId === s.photoId) ?? items[0];
      const anchor = s.photos[head.photoId];
      if (!anchor) return s;
      const trimmed = s.history.slice(0, s.historyIndex + 1);
      /* MỐC «Open photo» — CÙNG một dòng với `pushHistory`, và nó không phải phép sao chép cho
         đẹp đội hình. `undo()` chặn ở `historyIndex <= 0` vì chỉ số 0 theo lệ là MỐC, không phải
         một bước. Thiếu vế này thì cú gắn cờ ĐẦU TIÊN của một thư viện vừa nạp rơi vào chỉ số 0
         và ⌘Z im lặng không làm gì — đo được: nạp 6 ảnh, chọn 3, bấm Loại, ⌘Z → cờ vẫn nguyên.
         Ca thường gặp nhất của cả tính năng này (cull là việc ĐẦU TIÊN của một buổi chụp) lại
         đúng là ca duy nhất hỏng. */
      if (!trimmed.some((e) => e.photoId === head.photoId)) {
        const base = cloneParams(anchor.params);
        trimmed.push({ photoId: head.photoId, params: base, before: base, label: 'Open photo' });
      }
      trimmed.push({
        photoId: head.photoId,
        params: anchor.params,
        before: anchor.params,
        label,
        cull: items,
      });
      const overflow = Math.max(0, trimmed.length - HISTORY_LIMIT);
      return {
        history: overflow ? trimmed.slice(overflow) : trimmed,
        historyIndex: (overflow ? trimmed.length - overflow : trimmed.length) - 1,
      };
    });
  };

  /*
   * `gop` (HM-RT-15 pha 2): lượt gọi thứ hai trở đi TRONG CÙNG một lượt xử lý sự kiện gộp vào bước
   * lô vừa đẩy — đúng luật `openStep` của `pushHistory`, cho bước lô. Cần vì một hàng thanh có thể
   * ghi hai khoá trong một cú nhả (Thickness ghi `brow_thick_lo_*` rồi đi ké `brow_thick_up_*`):
   * không gộp là một cú kéo thành hai bước ⌘Z. `before` của mỗi ảnh giữ của lời gọi ĐẦU. Lời gọi
   * đầu có thể là một bước THƯỜNG (khoá thứ nhất không đổi ảnh nào khác — đã kịch dải) ⇒ bước ấy
   * được nâng thành bước lô một phần tử rồi gộp; chiều ngược lại do `pushHistory` lo.
   */
  const pushBatchHistory = (items: readonly HistoryItem[], label: string, gop = false): void => {
    if (items.length === 0) return;
    /* Bước Thiết kế đang chờ chốt đi TRƯỚC (HM-KT-15) — cùng thứ tự `pushHistory`. */
    niemLichSuDesign();
    const merge = gop && openStep();
    set((s) => {
      const mo = merge ? s.history[s.historyIndex] : undefined;
      if (mo && !mo.cull && mo.photoId === items[0].photoId) {
        const goc = mo.batch ?? [{ photoId: mo.photoId, before: mo.before, after: mo.params }];
        const theoAnh = new Map(goc.map((it) => [it.photoId, it] as const));
        for (const it of items) {
          const cu = theoAnh.get(it.photoId);
          theoAnh.set(it.photoId, cu ? { photoId: it.photoId, before: cu.before, after: it.after } : it);
        }
        const batch = [...theoAnh.values()];
        const chu = theoAnh.get(mo.photoId)!;
        const history = s.history.slice();
        history[s.historyIndex] = { ...mo, params: chu.after, label, batch };
        return { history };
      }
      const head = items.find((it) => it.photoId === s.photoId) ?? items[0];
      const trimmed = s.history.slice(0, s.historyIndex + 1);
      /* MỐC «Open photo» (HM-RT-15, đo 24/09 trên mã cũ): thiếu dòng này thì một bước lô là việc
         ĐẦU TIÊN của phiên (mở 3 ảnh → chọn 2 → ⌘⇧V) rơi vào chỉ số 0, và `undo()` chặn ở
         `historyIndex <= 0` — ⌘Z im lặng, hai ảnh giữ nguyên số vừa dán. Cùng bệnh với
         `pushCullHistory` ngay trên; thuốc HẸP hơn có chủ ý: chỉ đặt mốc khi ngăn xếp RỖNG (đúng ca
         chỉ số 0) — ngăn xếp đã có bước thì bước lô chưa bao giờ hỏng, và thêm một hàng «Open
         photo» ở đó là đổi bảng lịch sử của mọi lượt dán cũ. */
      if (trimmed.length === 0) {
        const base = cloneParams(head.before);
        trimmed.push({ photoId: head.photoId, params: base, before: base, label: 'Open photo' });
      }
      trimmed.push({ photoId: head.photoId, params: head.after, before: head.before, label, batch: items });
      const overflow = Math.max(0, trimmed.length - HISTORY_LIMIT);
      return {
        history: overflow ? trimmed.slice(overflow) : trimmed,
        historyIndex: (overflow ? trimmed.length - overflow : trimmed.length) - 1,
      };
    });
  };

  /**
   * ĐẨY MỘT BƯỚC THIẾT KẾ (HM-KT-15) — cửa của người ghi `store/designGhiLichSu.ts`.
   *
   * Ảnh chủ = ảnh đang mở nếu bước đụng nó, hoặc nếu bước đụng NHIỀU ảnh («Áp cho mọi ảnh» từ ảnh
   * đang mở — ⌘Z sau đó không được nhảy khung xem sang ảnh khác); còn lại là ảnh của bước. Mốc
   * «Open photo» + cắt nhánh làm lại + trần 80 y như `pushHistory`/`pushCullHistory`; thêm TRẦN
   * BYTE phần Thiết kế (`catTheoByte` — chỉ đếm cái riêng lịch sử giữ). `params`/`before` KHÔNG
   * clone (chỗ đứng, cùng lẽ bước cull). Ảnh không có trong thư viện ⇒ không đẩy (gate chỉ dựng
   * store Thiết kế không bị đẻ bước ma).
   */
  const pushDesignHistory = (items: HistoryDesignItem[], label: string): HistoryEntry | null => {
    let pushed: HistoryEntry | null = null;
    set((s) => {
      const dang = s.photoId;
      const headId =
        dang && s.photos[dang] && (items.length > 1 || items.some((it) => it.photoId === dang))
          ? dang
          : items[0].photoId;
      const anchor = s.photos[headId];
      if (!anchor) return s;
      const trimmed = s.history.slice(0, s.historyIndex + 1);
      if (!trimmed.some((e) => e.photoId === headId)) {
        const base = cloneParams(anchor.params);
        trimmed.push({ photoId: headId, params: base, before: base, label: 'Open photo' });
      }
      pushed = { photoId: headId, params: anchor.params, before: anchor.params, label, design: items };
      trimmed.push(pushed);
      const overflow = Math.max(0, trimmed.length - HISTORY_LIMIT);
      const capped = overflow ? trimmed.slice(overflow) : trimmed;
      const { history, bo } = catTheoByte(capped, capped.length - 1, useDesignStore.getState().docs);
      return { history: history as HistoryEntry[], historyIndex: capped.length - 1 - bo };
    });
    return pushed;
  };

  /**
   * GỘP vào bước Thiết kế đang mở (gõ chữ liền mạch) — chỉ khi nó còn là bước ĐANG ĐỨNG và phần
   * mới NỐI TIẾP đúng nó (after cũ === before mới, cùng tập ảnh). Gộp xong mà về lại doc trước
   * bước (gõ rồi xoá về chữ cũ) ⇒ gỡ bước ('bo') — một bước không đổi gì không được đứng đó.
   */
  const mergeDesignHistory = (
    buoc: object,
    items: HistoryDesignItem[],
    label: string,
  ): HistoryEntry | 'bo' | null => {
    const s = get();
    const e = s.history[s.historyIndex];
    if (!e || e !== buoc || !e.design || e.design.length !== items.length) return null;
    const next: HistoryDesignItem[] = [];
    for (const it of items) {
      const h = e.design.find((x) => x.photoId === it.photoId);
      if (!h || h.after !== it.before) return null;
      next.push({ photoId: it.photoId, before: h.before, after: it.after });
    }
    if (next.every((it) => designBang(it.before, it.after))) {
      set({ history: s.history.slice(0, s.historyIndex), historyIndex: s.historyIndex - 1 });
      return 'bo';
    }
    const merged: HistoryEntry = { ...e, label, design: next };
    const history = s.history.slice();
    history[s.historyIndex] = merged;
    set({ history });
    return merged;
  };

  ganGhiLichSuDesign({
    anhDangMo: () => get().photoId,
    day: pushDesignHistory,
    gop: mergeDesignHistory,
  });

  /**
   * Đặt params mới cho ảnh hiện tại như MỘT bước undo, rồi vẽ lại.
   *
   * PHIÊN BẢN XỬ LÝ LÀ CỦA ẢNH, KHÔNG PHẢI CỦA THAO TÁC (CORE-01b, xem khối 1b `lib/types.ts`). Mọi
   * lời gọi dưới đây — xoá hết (`defaultParams()` = bản mới), nạp preset từ file, AI edit (engine dựng
   * gợi ý bằng `RetouchParams()` = bản cũ), chip chủ thể, look… — đều GIỮ bản của ảnh đang mở. Cửa
   * này là chỗ DUY NHẤT canh việc đó, nên không nơi gọi nào phải tự nhớ. Muốn đổi bản thì đi
   * `upgradePipeline` — lệnh duy nhất được vượt cửa này.
   */
  const commitParams = (params: RetouchParams, label: string, changed: ReadonlySet<GroupId>): void => {
    const photo = current();
    if (!photo) return;
    const before = photo.params;
    params = withPipelineVersion(params, before.pipeline_version);
    putParams(photo.id, params);
    pushHistory(photo.id, before, params, label);
    get().requestPreview({ kind: 'commit', changed });
  };

  return {
    /* ── state ─────────────────────────────────────────────────────────────── */
    baseUrl: '',
    health: null,
    healthState: 'checking',
    workspace: 'retouch',
    theme: 'system',

    photos: {},
    photoIds: [],
    photoId: null,
    selectedIds: [],

    /* SỔ BUỔI khởi đầu RỖNG, kể cả khi trên đĩa đã có file: đọc file là việc bất đồng bộ của
       `initBuoiChupPersistence`, và một store dựng xong đã «có sẵn» dữ liệu đĩa là một lời nói
       dối về thứ tự khởi động (cùng lẽ với `photos: {}` ngay trên). */
    buois: [],
    buoiId: null,
    /* Ghi chú khách khởi đầu RỖNG vì cùng lý do trên: nó được rót ra từ buổi sau khi sổ đã đọc
       xong (`napBuoiChup`), chứ không có sẵn lúc dựng store. */
    ghiChuKhach: {},

    /* TAB MỞ ĐẦU = TAB ĐẦU TIÊN CỦA RAIL ("Tab mặc định khi mở app = tab đầu tiên (Adjustment
       Color)"). Trước đây là 'portrait' — lệch với thứ tự rail, nên mở app
       lên là con trỏ đã nhảy xuống ô thứ hai mà không ai bấm.

       KHÔNG có persist ở store này (không dùng `persist` middleware, không đọc localStorage cho
       `section`), nên giá trị này là thứ DUY NHẤT quyết định tab lúc khởi động — không có phiên
       cũ nào ghi đè được. */
    section: 'color',
    cropEditing: true,
    viewMode: 'after',
    stripFilter: 'all',
    stripSort: 'added',
    stripSortDesc: false,
    gridMode: false,
    gridCell: GRID_CELL_SIZES[1],
    stripExpanded: false,
    collageActiveTile: null,
    zoom: 1,
    pan: { x: 0, y: 0 },
    groupBypassed: {},
    openGroups: {},

    previewState: { phase: 'idle' },
    previewRefining: false,
    matteState: null,
    matteResults: {},
    bgSpotPick: false,
    bgSpotRadius: 0.015,
    previewNonce: 1600,

    faceOverlay: false,
    overlayLayers: DEFAULT_OVERLAY_LAYERS,
    faceGeom: null,
    hoverSlider: [],
    sliderXray: false,

    history: [],
    historyIndex: -1,

    tuningSchema: null,
    tuningValues: null,
    tuningDirty: false,
    tuningState: 'idle',
    tuningError: null,
    tuningClamped: [],
    isControlCenterOpen: false,
    isCopyEditsOpen: false,

    presets: [],
    deletedPresets: [],
    editClipboard: null,
    chinhDongLoat: false,
    presetsDir: null,
    presetsState: 'idle',
    presetsError: null,

    /* THƯ MỤC ĐÍCH + KHỔ/ĐỊNH DẠNG/CHẤT LƯỢNG/NHANH/KÈM DESIGN NHỚ QUA PHIÊN (UX-05 + RT-08,
       22/08): đọc từ `retouch.exportPrefs.v1`. Trước đây `outputDir: null` cứng ⇒ sáng hôm sau
       ⌘E xuất thẳng ra Desktop dù hôm qua đã chọn «Giao khách/Album A». `outputDir` phục hồi ở
       đây là ĐƯỜNG DẪN CHƯA KIỂM — App hỏi engine lúc /health ok lần đầu, mất thì về null kèm
       toast (xem `verifyRestoredOutputDir` trong App.tsx). */
    outputDir: savedExportPrefs.outputDir,
    /* `suffix` KHỞI TẠO TỪ KHUÔN TÊN ĐÃ LƯU (H4), không phải hằng `_retouched`.
       Nút EXPORT trên header xuất NGAY, không mở hộp thoại — nên nếu chỉ hộp thoại biết khuôn
       thì mở app lên bấm thẳng Export sẽ ra tên file của phiên trước, khác hẳn cái người dùng đã
       đặt. Khuôn mặc định `{name}_retouched` quy về đúng `_retouched`, nên máy chưa lưu gì thì
       giá trị này trùng bit với bản cũ. Khuôn mà engine chưa đặt nổi (có `{seq}`…) trả `null` —
       giữ nguyên `_retouched` ở đây và để `startExport` từ chối kèm lý do, xem ở đó. */
    exportSettings: {
      format: savedExportPrefs.format,
      quality: savedExportPrefs.quality,
      ...(savedExportPrefs.jpegChroma ? { jpegChroma: savedExportPrefs.jpegChroma } : {}),
      exifOut: savedExportPrefs.exifOut ?? 'copy',
      size: savedExportPrefs.size,
      fast: savedExportPrefs.fast,
      withDesign: savedExportPrefs.withDesign,
      /* Bản ghi cũ ⇒ `null` ⇒ KHÔNG có khoá ⇒ payload trùng bit bản trước đợt này. Hộp thoại
         Xuất tự hạ về «Không» nếu tỉ lệ đã nhớ không còn trọng số trên đĩa. */
      ...(savedExportPrefs.upscale ? { upscale: savedExportPrefs.upscale } : {}),
      /* HM-RT-03: bản ghi cũ ⇒ `'tat'` ⇒ không có khoá ⇒ payload trùng bit bản trước. */
      ...(savedExportPrefs.lamNetXuat && savedExportPrefs.lamNetXuat !== 'tat'
        ? { lamNetXuat: savedExportPrefs.lamNetXuat }
        : {}),
      suffix:
        templateTail(loadLastTemplate(), { customer: loadCustomer(), at: new Date() }) ?? '_retouched',
    },
    job: null,
    isExportOpen: false,

    toasts: [],

    /* ── hạ tầng ───────────────────────────────────────────────────────────── */

    /**
     * Ba trạng thái, không phải hai.
     *
     * `degraded` (HTTP 200 nhưng `ok:false`) và `unreachable` (fetch ném lỗi) cần hai màn khác
     * nhau: cái đầu biết mình thiếu gì và sửa được, cái sau thì không biết gì cả — và đoán bừa
     * lúc đó là nói dối. §6.1.
     */
    async checkHealth() {
      // KHÔNG lùi về 'checking' khi đã có một phán quyết: vòng hỏi 2 s lúc engine chết (xem
      // `startHealthWatch`) mà mỗi lượt lại nháy 'checking' → 'unreachable' là chip header và
      // banner engine-down chớp tắt hai lần mỗi giây. 'checking' chỉ là trạng thái khởi đầu.
      try {
        const [base, h] = await Promise.all([apiBaseUrl(), apiHealth()]);
        // Kho LUT do engine khai — nguồn duy nhất đúng trên MỌI máy (bản cài lẫn dev).
        setLutRoot(h.lutRoot);
        ghiHealth(set, get, base, h, h.ok ? 'ok' : 'degraded');
      } catch (error) {
        const base = await apiBaseUrl().catch(() => '');
        ghiHealth(
          set,
          get,
          base,
          null,
          error instanceof ApiError && error.status > 0 ? 'degraded' : 'unreachable',
        );
      }
    },

    retryHealth() {
      return get().checkHealth();
    },

    setWorkspace(w) {
      set({ workspace: w });
    },

    toggleTheme() {
      // Phải giải 'system' ra giá trị ĐANG HIỂN THỊ trước khi lật. So thẳng `theme === 'dark'`
      // là sai: đang ở 'system' lúc hệ thống để tối thì nó đặt thành 'dark' — màn hình vốn đã
      // tối, nên bấm nút không thấy gì đổi và nút trông như hỏng.
      const pref = get().theme;
      const shown =
        pref === 'system'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : pref;
      set({ theme: shown === 'dark' ? 'light' : 'dark' });
    },

    setTheme(t) {
      set({ theme: t });
    },

    /* ── thư viện ──────────────────────────────────────────────────────────── */

    /** Thêm vào danh sách và KHÔNG tải gì. Ảnh chỉ được render khi `selectPhoto()` mở nó ra. */
    addPhotos(paths) {
      const moi: string[] = [];
      set((s) => {
        const photos = { ...s.photos };
        const ids = [...s.photoIds];
        /* BUỔI ĐANG MỞ NHẬN LUÔN ẢNH MỚI (mục 7). Đang làm buổi «Cưới An-Bình» mà cắm thẻ thứ
           hai thì lô ảnh ấy thuộc về chính buổi đó — bắt người dùng bấm «gán vào buổi» sau mỗi
           lần nạp là đúng cái thao tác lặp mà tính năng này sinh ra để bỏ đi. Không mở buổi nào
           thì `buoi` là `null` và hai dòng dưới không làm gì — hành vi cũ, từng bit.

           VÀ ẢNH MỚI THỪA HƯỞNG CỜ CULL ĐÃ NHỚ CỦA BUỔI: đây là vế làm cho «đóng buổi A, mở
           buổi B, hôm sau quay lại A» không mất một buổi cull. Bản đồ khoá theo ĐƯỜNG DẪN nên
           nó sống qua cả việc xoá phiên. */
        const buoi = timBuoi(s.buois, s.buoiId);
        for (const path of paths) {
          if (photos[path]) continue;
          const photo = makePhoto(path);
          if (buoi) {
            photo.buoiId = buoi.id;
            photo.cull = buoi.cull[path] ?? 'none';
          }
          photos[path] = photo;
          ids.push(path);
          moi.push(path);
        }
        return { photos, photoIds: ids };
      });
      void get().loadThumbs();
      // HM-RT-26: chỉ khi có luật hiệu lực — danh sách rỗng (mặc định) là đúng đường cũ, không một lượt hỏi.
      if (moi.length > 0 && useLuatExifStore.getState().ds.some(luatCoHieuLuc)) void get().apLuatExifKhiNhap(moi);
    },

    async apLuatExifKhiNhap(ids) {
      const ds = useLuatExifStore.getState().ds.filter(luatCoHieuLuc);
      if (ds.length === 0 || ids.length === 0) return 0;
      /* «params lúc nhập» giữ bằng THAM CHIẾU: EXIF về sau vài trăm ms, và người dùng có thể đã kéo
         thanh trên ảnh đầu tiên — mọi `commit` dựng object mới, nên `!==` là «đã bị đụng», O(1). */
      const goc = new Map<string, RetouchParams>();
      for (const id of ids) {
        const p = get().photos[id];
        if (p && !isCanvas(p) && p.path && !p.dirty) goc.set(id, p.params);
      }
      if (goc.size === 0) return 0;
      if (get().presetsState !== 'ready') await get().loadPresets();
      const presets = get().presets;
      const exifTheo = new Map<string, ThongSoChup>();
      if (ds.some(canExif)) {
        const co = get().health?.features ?? (await apiHealth().then((h) => h.features ?? []).catch(() => [] as string[]));
        if (co.includes('exifLo')) {
          const duong = [...goc.keys()].map((id) => get().photos[id]?.path).filter((x): x is string => Boolean(x));
          for (let i = 0; i < duong.length; i += LO_EXIF) {
            try {
              const { items } = await apiDocExifLo(duong.slice(i, i + LO_EXIF));
              for (const it of items) exifTheo.set(it.path, it.exif ?? {});
            } catch {
              /* engine hỏng giữa chừng: luật cần EXIF không khớp ảnh của lô này (không đoán) */
            }
          }
        }
      }
      const items: HistoryItem[] = [];
      const tenTheoAnh = new Map<string, string[]>();
      const changed = new Set<GroupId>();
      let currentChanged = false;
      for (const [id, truoc] of goc) {
        const p = get().photos[id];
        if (!p || p.params !== truoc) continue;
        const kh = keHoachLuat(ds, presets, exifTheo.get(p.path) ?? {}, p.path);
        if (kh.buoc.length === 0) continue;
        const sau = apKeHoach(truoc, kh.buoc);
        if (paramsEqual(sau, truoc)) continue;
        items.push({ photoId: id, before: truoc, after: sau });
        tenTheoAnh.set(id, kh.tenLuat);
        for (const b of kh.buoc) for (const g of sectionGroupIds(b.section)) changed.add(g);
        if (id === get().photoId) currentChanged = true;
      }
      if (items.length === 0) return 0;
      set((s) => {
        let photos = s.photos;
        for (const it of items) {
          const photo = photos[it.photoId];
          if (!photo) continue;
          photos = {
            ...photos,
            [it.photoId]: { ...photo, params: it.after, dirty: computeDirty(it.after), renderRev: photo.renderRev + 1, luatExif: tenTheoAnh.get(it.photoId) },
          };
        }
        return { photos };
      });
      pushBatchHistory(items, 'exif rules');
      if (currentChanged) get().requestPreview({ kind: 'commit', changed });
      get().pushToast(
        'ok',
        translate(getLang(), items.length === 1 ? 'Auto rules applied to {n} photo' : 'Auto rules applied to {n} photos', { n: items.length }),
      );
      return items.length;
    },

    restoreSession(doc) {
      const current = get();
      // Thư viện đã có việc mới (người dùng thêm ảnh trong lúc chờ engine) — việc mới thắng.
      if (current.photoIds.length > 0 || current.photoId) return;

      const photos: Record<string, Photo> = {};
      const ids: string[] = [];
      for (const entry of doc.photos) {
        if (photos[entry.path]) continue;
        // Dựng bằng `makePhoto` như `addPhotos` để mọi trường dựng-lại-được (meta, analysis,
        // preview URL…) về đúng trạng thái «chưa tải» — rồi đắp phần KHÔNG dựng lại được lên.
        const photo = makePhoto(entry.path);
        /* PHIÊN BẢN XỬ LÝ CHUẨN HOÁ NGAY CỬA (CORE-01b): `parseRetouchSessionDoc` đã làm việc này qua
           `mergeParams`, nhưng cửa này còn nhận tài liệu dựng sẵn (thước đo, test) — và một ảnh mà
           `params.pipeline_version` là `undefined` thì «bản cũ» chỉ đúng nhờ mọi nơi đọc cùng tự quy
           về 1. Một bất biến giữ ở một cửa rẻ hơn nhờ vào N nơi đọc cùng nhớ. */
        photo.params = withPipelineVersion(entry.params, entry.params.pipeline_version);
        photo.rating = entry.rating;
        // Cờ giữ/loại (UX-11) — `parseRetouchSessionDoc` đã quy cả `flagged` của file cũ về đây.
        photo.cull = entry.cull;
        /* Nhãn buổi chụp (mục 7). KHÔNG kiểm «buổi này có thật không» ở đây: sổ buổi nằm ở FILE
           KHÁC và có thể chưa đọc xong. Một id treo chỉ làm tấm ảnh không lọt vào phép gom cull
           của buổi nào — không màn trắng, không ném; xem `BuoiChup.khuonXuatId` để biết vì sao
           id treo là chuyện bình thường ở app này. */
        if (entry.buoiId) photo.buoiId = entry.buoiId;
        // Gợi ý lọc ảnh (HM-AI-04) — nhãn của máy, `parseRetouchSessionDoc` đã kiểm qua `docGoiY`.
        if (entry.goiY) photo.goiY = entry.goiY;
        // HM-RT-14: snapshot có tên — `parseRetouchSessionDoc` đã kiểm từng phần tử (khoan dung).
        if (entry.snapshots?.length) photo.snapshots = entry.snapshots;
        // HM-RT-26: tên luật EXIF đã tự áp lúc nhập — chỉ để chip trên khung xem còn nói được sau khi mở lại.
        if (entry.luatExif?.length) photo.luatExif = entry.luatExif;
        // `dirty` không lưu mà TÍNH LẠI — nó là hàm thuần của params, lưu là hai nguồn sự thật.
        photo.dirty = computeDirty(entry.params);
        photos[entry.path] = photo;
        ids.push(entry.path);
      }
      if (ids.length === 0) return;

      set({
        photos,
        photoIds: ids,
        selectedIds: doc.selectedIds.filter((id) => photos[id]),
        // `set` thẳng thay vì `setSection` — cùng lẽ với `startBlankCanvas`: khôi phục là đặt lại
        // hiện trường, không phải một cú bấm tab mới nên không kéo theo side-effect của cú bấm.
        section: doc.section,
      });
      // Path chết → `/thumb` hỏng → error `unreadable` (đường sẵn có), filmstrip vẽ đúng trạng
      // thái lỗi thay vì crash; nút Thử lại (`reloadPhoto`) là đường cứu.
      void get().loadThumbs();
      // Mở lại đúng ảnh đang xem. Ảnh chết thì `/preview` 500 → `usePreviewScheduler` tự dán
      // `unreadable` — cùng đường với một ảnh hỏng mở bằng tay.
      if (doc.photoId && photos[doc.photoId]) get().selectPhoto(doc.photoId);
    },

    /**
     * Dựng một BLANK CANVAS và mở nó — §3.2.
     *
     * `id = 'canvas:<timestamp>'`: một khoá KHÔNG phải đường dẫn đĩa (canvas không có file), nhưng
     * vẫn là khoá hợp lệ trong `photos`/`photoIds` nên `Filmstrip`, `selectPhoto`, undo… đọc được
     * y như một ảnh. `Date.now()` đủ độc nhất cho thao tác người-bấm-nút; hai canvas trong cùng
     * một mili-giây là chuyện không xảy ra.
     *
     * KHÔNG tải thumb (loadThumbs tự bỏ qua canvas), KHÔNG `/preview`. Đặt tab về `design` NGAY —
     * canvas trống thì 6 tab pixel/mặt vô nghĩa, và Design là thứ DUY NHẤT có việc để làm; để tab
     * ở `color` là mở ra một panel trơ.
     *
     * `useDesignStore.setFrame(w,h)`: đặt khung thiết kế theo khổ canvas để panel Design (căn mép,
     * lề logo) có ngay một khung ĐÚNG TỈ LỆ trước khi `DesignOverlay` mount và đo lại theo px màn
     * hình. Chỉ TỈ LỆ của frame có nghĩa lâu dài (doc `useDesignStore.frame`), nên đặt px-tài-liệu
     * rồi để overlay ghi đè px-màn-hình cùng tỉ lệ là vô hại — nó chỉ chặn một khung hình dùng
     * nhầm tỉ lệ của ẢNH TRƯỚC.
     */
    startBlankCanvas(spec) {
      const id = `canvas:${Date.now()}`;
      set((s) => ({
        photos: { ...s.photos, [id]: makeCanvas(id, spec) },
        photoIds: [...s.photoIds, id],
      }));
      // Khung thiết kế theo khổ canvas — xem docstring. Đặt TRƯỚC selectPhoto để panel Design mở
      // ra đã có khung đúng.
      useDesignStore.getState().setFrame(spec.w, spec.h);
      // Tab Design tự bật (§3, việc 3). `set` trực tiếp thay vì `setSection` để không kéo theo
      // `cropEditing: true` — canvas không vào tab Crop.
      set({ section: 'design' });
      get().selectPhoto(id);
      return id;
    },

    openProject(spec, doc) {
      const id = get().startBlankCanvas(spec);
      // Doc vào bằng cửa setDoc (migrate + xoá selection/ngăn xếp cũ) — không ghi thẳng `docs`.
      useDesignStore.getState().setDoc(id, doc);
    },

    restoreDesignSession(entries, photoId) {
      if (entries.length === 0) return;
      const have = get().photos;
      const add: Record<string, Photo> = {};
      const ids: string[] = [];
      for (const e of entries) {
        /* Id đã có mặt thì bỏ qua: (i) StrictMode gọi effect mount hai lần, (ii) hai canvas dựng
           trong CÙNG một mili-giây mang trùng `canvas:<timestamp>` (xác suất bé nhưng khôi phục
           hàng loạt làm nó tăng). Đè lên một tài liệu đang mở là mất việc, nên thà bỏ qua. */
        if (have[e.id] || add[e.id]) continue;
        add[e.id] = e.collage ? makeCollage(e.id, e.collage) : makeCanvas(e.id, e.canvas);
        ids.push(e.id);
      }
      if (ids.length === 0) return;
      set((s) => ({ photos: { ...s.photos, ...add }, photoIds: [...s.photoIds, ...ids] }));
      /* Chỉ mở lại canvas khi CHƯA có tài liệu nào đang mở: `restoreRetouchSession` chạy trước
         và có thể đã mở đúng tấm ảnh của phiên trước — cướp khung xem của nó là đảo ý người dùng.
         `selectPhoto` nhận canvas an toàn (đường `startBlankCanvas` đã đi mòn): không `/preview`,
         không `/landmarks`. */
      if (photoId && add[photoId] && !get().photoId) get().selectPhoto(photoId);
    },

    /**
     * Dựng một COLLAGE và mở nó — chép khuôn `startBlankCanvas` có chủ đích, xem doc ở
     * `RetouchActions`. `id = 'collage:<timestamp>'` cùng lẽ với `'canvas:<timestamp>'`.
     */
    startCollage(doc) {
      const id = `collage:${Date.now()}`;
      set((s) => ({
        photos: { ...s.photos, [id]: makeCollage(id, doc) },
        photoIds: [...s.photoIds, id],
        // Tài liệu MỚI thì chưa ô nào được chọn — dấu ô của collage trước không được lây sang.
        collageActiveTile: null,
      }));
      // Tab CẮT chứ không Design: bảng bố cục collage sống ở đó (chốt 03/08). `set` trực tiếp
      // thay vì `setSection` để không kéo theo `cropEditing: true` — cùng lý do startBlankCanvas
      // né nó: tài liệu canvas không vào chế độ biên tập crop.
      set({ section: 'crop' });
      // `selectPhoto` nhận canvas an toàn (đường startBlankCanvas đã đi mòn): đứng `idle`,
      // không `/preview`, không `/landmarks`.
      get().selectPhoto(id);
      return id;
    },

    updateCollage(id, up) {
      const photo = get().photos[id];
      // Cửa tự vệ: gọi lên một id đã bị xoá (undo/removePhoto chen ngang) hay lên một ảnh
      // thường là bỏ qua trong im lặng — người gọi không phải tự hỏi trước.
      if (!photo?.collage) return;
      set((s) => {
        const cur = s.photos[id];
        if (!cur?.collage) return s;
        const next = up(cur.collage);
        if (next === cur.collage) return s;
        return {
          photos: {
            ...s.photos,
            // Bất biến, và `dirty` bật theo TỪNG lần ghi: mọi chỉnh sửa collage đều là thứ sẽ
            // thấy trong file xuất, nên nó phải giữ tài liệu ở lô «Đã sửa».
            [id]: { ...cur, collage: next, dirty: true },
          },
        };
      });
      // KHÔNG requestPreview — collage không có đường /preview, xem doc ở RetouchActions.
    },

    setCollageActiveTile(i) {
      set({ collageActiveTile: i });
    },

    removePhoto(id) {
      const { photos, photoIds, photoId } = get();
      const photo = photos[id];
      if (!photo) return;
      // Báo cho hai mạch tự-lưu: đây là một cú XOÁ chủ động (xem `noteDeliberateRemoval`).
      noteDeliberateRemoval();
      revokeUrls(photo);
      revokeThumb(photo);
      const ids = photoIds.filter((x) => x !== id);
      const rest = { ...photos };
      delete rest[id];
      set((s) => ({
        photos: rest,
        photoIds: ids,
        selectedIds: s.selectedIds.filter((x) => x !== id),
        /* Con trỏ trừ đúng SỐ BƯỚC biến mất nằm trước-hoặc-tại nó rồi mới kẹp (17/08) — phép
           tính sống ở `lib/historyModel.ts`, dùng chung với removeSelectedPhotos bên dưới. */
        ...dropPhotosFromHistory(s.history, s.historyIndex, new Set([id])),
      }));
      /* Doc thiết kế của ảnh này đi theo ảnh (20/08). Trước đây nó ở lại RAM tới lúc tắt app —
         và tệ hơn: nạp lại đúng đường dẫn ấy là doc cũ bật lên như chưa từng bị gỡ. */
      useDesignStore.getState().dropDocs([id]);
      scheduler?.quen?.([id]); // CORE-01: sổ theo `photoId` của bộ điều phối đi theo ảnh
      if (photoId === id) {
        scheduler?.cancel();
        set({ photoId: null, previewState: { phase: 'idle' } });
        const next = ids[0];
        if (next) get().selectPhoto(next);
      }
    },

    removeAllPhotos() {
      const { photos, photoIds } = get();
      if (photoIds.length === 0) return;
      /* «Xoá hết» là cú xoá chủ động RÕ NHẤT — chính nó cho phép nhánh wipe file phiên chạy,
         và (đúng ý thiết kế từ 18/08) tự huỷ luôn lượt khôi phục đang chờ engine. */
      noteDeliberateRemoval();
      /* THU HỒI TRƯỚC KHI XOÁ KHOÁ. Mỗi ảnh giữ tới ba objectURL (thumb + trước + sau); bỏ
         `photos` đi mà không revoke là rò đúng ngần ấy bộ nhớ ảnh cho tới khi tắt app — và
         với lô 300 ảnh thì đó là nguyên một lô ảnh nháp nằm lại trong RAM. */
      for (const id of photoIds) {
        revokeUrls(photos[id]);
        revokeThumb(photos[id]);
      }
      scheduler?.cancel();
      scheduler?.quen?.(photoIds); // CORE-01: sổ theo `photoId` của bộ điều phối đi theo ảnh
      set({
        photos: {},
        photoIds: [],
        photoId: null,
        selectedIds: [],
        /* Lịch sử khoá theo `photoId`, nên không còn ảnh là không còn bước nào có nghĩa. Giữ
           lại là để Hoàn tác trỏ vào những ảnh đã biến mất. `-1` = chưa đứng ở bước nào, đúng
           giá trị `applyHistory` dùng cho ngăn xếp rỗng. */
        history: [],
        historyIndex: -1,
        previewState: { phase: 'idle' },
        /* Hình học khuôn mặt là của ẢNH ĐANG MỞ (`analysis` thì nằm trong từng `Photo`, đi
           theo ảnh nên không phải dọn). Bỏ ảnh mà giữ lưới mặt là lớp phủ của tấm vừa xoá
           còn nằm lại trên một màn hình trống. */
        faceGeom: null,
      });
      /* «Xoá hết» phải xoá HẾT (20/08). Trước đợt này `useDesignStore` không bị đụng: gỡ 300 ảnh
         xong, 300 doc thiết kế — kèm mọi nét cọ — vẫn nằm trong RAM tới lúc tắt app. `clearAll`
         giữ lại bộ cọ và công tắc hiện/ẩn design: đó là thiết lập của công cụ, không phải tài liệu. */
      useDesignStore.getState().clearAll();
      /* Và bảo engine NHẢ RAM. Đây mới là phần «nặng máy» thật: hồ sơ đo trong `pipeline.py` ghi
         ~90,6 MB mỗi phiên cho ô memo, tới 6 phiên cùng lúc, cộng khung soi 1:1 có thể ~1 GB.
         Trước 20/08 app không có cách nào yêu cầu điều đó ngoài việc lưu lại bảng núm.
         Nạp động + nuốt lỗi: dọn dẹp thất bại (engine chưa dậy, bản trình duyệt) không được biến
         một cú «Xoá hết» thành công thành một toast lỗi. */
      void import('../lib/storage')
        .then((m) => m.storagePurge('engineRam'))
        .catch(() => {});
    },

    removeSelectedPhotos() {
      const { photos, photoIds, selectedIds, photoId } = get();
      const doomed = new Set(selectedIds.filter((id) => photos[id]));
      if (doomed.size === 0) return;
      // Cùng lẽ với `removePhoto`: cú xoá chủ động phải tự xưng danh với mạch tự-lưu.
      noteDeliberateRemoval();
      for (const id of doomed) {
        revokeUrls(photos[id]);
        revokeThumb(photos[id]);
      }
      const ids = photoIds.filter((id) => !doomed.has(id));
      const rest: Record<string, Photo> = {};
      for (const id of ids) rest[id] = photos[id]!;
      set({
        photos: rest,
        photoIds: ids,
        selectedIds: [],
        /* Ngăn xếp ngắn đi thì con trỏ phải theo — kẹp vào cuối, và `-1` khi rỗng. Bước lô chỉ
           rụng những ảnh bị xoá, ảnh còn sống trong lô giữ nguyên bước — xem `dropPhotosFromHistory`. */
        ...dropPhotosFromHistory(get().history, get().historyIndex, doomed),
      });
      // Doc thiết kế của cả lô đi theo lô — cùng lẽ với `removePhoto`.
      useDesignStore.getState().dropDocs([...doomed]);
      scheduler?.quen?.([...doomed]); // CORE-01: sổ theo `photoId` của bộ điều phối đi theo ảnh
      /* Ảnh ĐANG MỞ nằm trong lô vừa xoá thì phải mở tấm khác — không thì khung xem giữ nguyên
         một tấm không còn trong thư viện, và mọi thao tác tiếp theo ghi vào một ảnh ma. */
      if (photoId !== null && doomed.has(photoId)) {
        scheduler?.cancel();
        set({ photoId: null, previewState: { phase: 'idle' }, faceGeom: null });
        const next = ids[0];
        if (next) get().selectPhoto(next);
      }
    },

    clearSelection() {
      if (get().selectedIds.length === 0) return;
      set({ selectedIds: [] });
    },

    /**
     * Chuỗi mở một ảnh — §3.4.
     *
     * Thứ tự ở đây là bắt buộc: huỷ mọi thứ đang bay TRƯỚC khi đổi `photoId`, vì bộ điều phối
     * chặn kết quả cũ bằng cách so `job.photoId` với ảnh hiện tại, và một response về đúng vào
     * khe giữa hai lệnh sẽ được vẽ lên ảnh mới.
     *
     * Revoke URL của ảnh CŨ ngay tại đây: mỗi `/preview` là ~292 KB, và một phiên duyệt 200 ảnh
     * giữ lại hết là app ăn sạch RAM.
     */
    /**
     * Tải ảnh nhỏ cho mọi ảnh chưa có, tuần tự và ở nền.
     *
     * Tuần tự vì engine chỉ có MỘT worker: bắn bốn mươi request cùng lúc là chúng xếp hàng y
     * hệt, nhưng lần `/preview` của ảnh người dùng vừa mở thì bị kẹt sau tất cả — kéo slider
     * đứng hình trong khi filmstrip đang tự lấp đầy.
     */
    async loadThumbs() {
      /* HÀNG ĐỢI ĐANG CHẠY THÌ CHỈ GIƠ CỜ, KHÔNG BỎ ĐI TAY KHÔNG (MU-02, 26/08).
         Bản cũ `return` thẳng với lời hứa «vòng đang chạy sẽ gặp ảnh vừa thêm». Lời hứa đó THỦNG
         đúng một khe: ba thợ thoát khi `find` không còn gì, nhưng `thumbsRunning` chỉ tắt ở
         `finally` — sau ít nhất một microtask. Cắm thẻ nhớ thứ hai rơi vào khe đó là cả lô mới
         đứng ô xám VĨNH VIỄN (tới thao tác kế tiếp gọi lại hàm này). Cờ dưới đây biến khe hở
         thành một vòng nữa của chính vòng lặp. */
      if (thumbsRunning) { thumbsAgain = true; return; }
      thumbsRunning = true;
      try {
        /* ── GHI THEO LÔ (MU-03) ────────────────────────────────────────────────────────────
           Mỗi ảnh nhỏ về mà ghi một `set()` riêng thì lô N ảnh tốn N bản sao của cả bản đồ
           `photos` (mỗi bản N khoá) VÀ N lượt vẽ lại cả dải phim — tức O(N²). Đo 26/08 trên
           <App> thật trong jsdom: N=2000 mất 23,8 s cho riêng việc lấp thumbnail.
           Gom `LO_THUMB` tấm rồi ghi một lượt. Cái giá: dải phim hiện thành từng cụm 16 ô thay
           vì từng ô — với 3 thợ × ~30 ms/thumb là ~160 ms một cụm, mắt đọc ra là «mượt», không
           phải «giật». */
        const cho = new Map<string, [string, number]>(); // id → [objectURL đã tạo, bản công thức đã xin], chưa ghi vào store
        let henFlush: ReturnType<typeof setTimeout> | null = null;

        /**
         * Ghi vào store mà KHÔNG để lớp hiển thị giết cả hàng đợi (MU-01).
         *
         * zustand thay state TRƯỚC rồi mới gọi listener, nên một listener ném (một component
         * ném lúc React vẽ lại vì thumbnail vừa về) không làm hỏng dữ liệu — nó chỉ cắt ngang
         * chuỗi thông báo, và lượt ghi kế tiếp sẽ thông báo lại. Cái nó KHÔNG được phép làm là
         * dừng vòng tải hoặc bị ghi thành «file hỏng» lên một tấm ảnh lành.
         */
        const ghiAnToan = (fn: (s: RetouchStore) => Partial<RetouchStore>): void => {
          try {
            set(fn);
          } catch (loi) {
            console.error('[thumb] lớp hiển thị ném khi ảnh nhỏ về — dữ liệu vẫn đúng, đi tiếp', loi);
          }
        };

        const doLo = (): void => {
          if (henFlush !== null) { clearTimeout(henFlush); henFlush = null; }
          if (cho.size === 0) return;
          const lo = [...cho];
          cho.clear();
          ghiAnToan((s) => {
            const photos = { ...s.photos };
            let doi = false;
            for (const [id, [url, ban]] of lo) {
              if (!photos[id]) {
                /* Ảnh bị gỡ trong lúc nằm chờ trong lô — nhả blob ngay tại đây, đúng chỗ duy
                   nhất biết được nó đã mồ côi (MU-04). */
                URL.revokeObjectURL(url);
                continue;
              }
              /* R2 (26/09): bản công thức đổi trong lúc ô ĐẦU TIÊN còn bay/nằm lô (nâng cấp, ⌘Z) — `xinLaiThumb` bỏ qua
                 ảnh chưa có ô, nên chỗ ghi này là cửa duy nhất: vứt ô lệch bản, `thumbUrl` còn null ⇒ vòng ngoài xin lại. */
              if (pipelineVersionOf(photos[id].params.pipeline_version) !== ban) {
                URL.revokeObjectURL(url);
                continue;
              }
              thumbBan.set(id, ban);
              photos[id] = { ...photos[id], thumbUrl: url };
              doi = true;
            }
            return doi ? { photos } : s;
          });
        };

        const xepLo = (id: string, url: string, ban: number): void => {
          cho.set(id, [url, ban]);
          if (cho.size >= LO_THUMB) { doLo(); return; }
          /* Đuôi lô: engine chậm hoặc thư mục chỉ có 5 ảnh thì không bao giờ đủ 16 — một hẹn giờ
             ngắn giữ cho những tấm cuối không nằm chờ quá lâu. `setTimeout` là macrotask nên nó
             KHÔNG chen vào giữa một chuỗi microtask (đó là lý do gate MU-03 đếm được số lượt ghi
             ổn định thay vì trôi theo tải máy). */
          if (henFlush === null) henFlush = setTimeout(doLo, LO_THUMB_MS);
        };

        /* BA THỢ SONG SONG, KHÔNG PHẢI MỘT (03/08 — «import nhanh hơn»). Server là
           ThreadingHTTPServer và `/thumb` giải nén ở 1/8 ngay trong libjpeg, nên nghẽn nằm ở
           chỗ app xếp hàng TỪNG ảnh một: lô 40 ảnh là 40 lượt khứ hồi nối đuôi. Ba thợ rút
           thời gian lấp đầy dải phim còn ~1/3 mà không bõ công tranh CPU với preview (thumb
           rẻ); nhiều hơn nữa thì bắt đầu giành libjpeg với chính `/preview` của ảnh đang mở.
           `inFlight` để hai thợ không cùng nhặt một ảnh. */
        const inFlight = new Set<string>();
        /* CON TRỎ CHUNG cho ba thợ. Bản cũ gọi `photoIds.find(...)` từ đầu mảng cho MỖI tấm —
           lô 2000 ảnh là 2000 lượt quét ~2000 phần tử cho mỗi thợ. Con trỏ chỉ tiến; hết mảng
           thì quay đầu ĐÚNG MỘT LẦN để nhặt nốt những tấm đã bị bỏ qua vì đang `inFlight` hoặc
           vì `reloadPhoto` xoá dấu giữa chừng. */
        let con = 0;
        const nhat = (): string | null => {
          const { photos, photoIds } = get();
          for (let quay = 0; quay < 2; quay += 1) {
            while (con < photoIds.length) {
              const id = photoIds[con];
              con += 1;
              const p = photos[id];
              // Canvas không có file → `/thumb` sẽ `imread('')` và hỏng; bỏ qua nó, nếu không
              // vòng lặp còn ghi cả một `error: unreadable` OAN lên một tài liệu hợp lệ.
              //
              // `thumbUrl == null` chứ KHÔNG phải `!thumbUrl`: nhánh lỗi bên dưới ghi `''` làm
              // dấu «đã thử và hỏng», mà `!''` vẫn là true — bản cũ nhặt lại đúng ảnh hỏng đó
              // mãi mãi, mỗi vòng một lượt HTTP chết.
              if (p && p.thumbUrl == null && !isCanvas(p) && !inFlight.has(id) && !cho.has(id)) return id;
            }
            con = 0;
          }
          return null;
        };

        const worker = async () => {
        for (;;) {
          const next = nhat();
          if (!next) return;
          const anh = get().photos[next];
          if (anh === undefined) continue; // ảnh vừa bị gỡ giữa hai dòng — không phải lỗi file
          const { path } = anh;
          const ban = pipelineVersionOf(anh.params.pipeline_version);
          inFlight.add(next);
          let url: string | null = null;
          try {
            url = URL.createObjectURL(await apiThumb(path, THUMB_PX, ban));
          } catch (error) {
            /* CHỈ NHÁNH NÀY MỚI ĐƯỢC ĐỔ LỖI CHO CÁI FILE — và đó là toàn bộ lý do khối `try`
               được thu hẹp lại còn đúng lời gọi mạng (MU-01, 26/08). Bản cũ bọc cả `set()`, nên
               MỘT ngoại lệ của LỚP HIỂN THỊ (zustand gọi listener đồng bộ trong `set()`; React
               vẽ lại ngay tại đó qua useSyncExternalStore) bị ghi thành
               `error:{kind:'unreadable'}` lên một tấm ảnh hoàn toàn lành: ô dải phim đỏ, tooltip
               nói «không đọc được», và lô xuất coi nó là ảnh vỡ. Đo được: lấp 300 thumbnail
               trong harness làm React vượt trần cập nhật lồng nhau đúng một lần, và đúng một
               tấm ảnh lành mang án. Một lỗi vẽ lại không được phép đổi nghĩa của dữ liệu.

               Vẫn phải bắt: thiếu nó thì cả hàng tải ảnh nhỏ ĐỨT ở tấm hỏng đầu tiên. */
            inFlight.delete(next);
            if (!get().photos[next]) continue; // ảnh bị gỡ trong lúc `/thumb` còn bay
            ghiAnToan((s) => ({
              photos: {
                ...s.photos,
                [next]: {
                  ...s.photos[next],
                  thumbUrl: '',
                  error: s.photos[next].error ?? {
                    kind: 'unreadable',
                    message: error instanceof Error ? error.message : String(error),
                  },
                },
              },
            }));
            continue;
          }
          /* Xếp vào lô NGOÀI `try` ở trên: từ đây trở xuống mọi ngoại lệ là của lớp hiển thị,
             và nó phải nổi lên chứ không được biến thành một nhãn «file hỏng». `inFlight` nhả
             ngay — chỗ giữ tấm này khỏi bị nhặt lại giờ là `cho` (xem `nhat`). */
          inFlight.delete(next);
          xepLo(next, url, ban);
        }
        };
        /* VÒNG NGOÀI: chạy lại khi có ảnh mới xin vào lúc ba thợ vừa tan (cờ `thumbsAgain`) hoặc
           khi vẫn còn tấm chưa có thumb (một `reloadPhoto` chen ngang). Trần 64 vòng là lưới an
           toàn cứng — một vòng lặp nền không bao giờ được phép quay mãi. */
        for (let vong = 0; vong < 64; vong += 1) {
          thumbsAgain = false;
          con = 0;
          await Promise.all([worker(), worker(), worker()]);
          doLo(); // đuôi lô: ghi nốt những tấm chưa đủ LO_THUMB
          const { photos, photoIds } = get();
          const conThieu = photoIds.some((id) => {
            const p = photos[id];
            return !!p && p.thumbUrl == null && !isCanvas(p);
          });
          if (!thumbsAgain && !conThieu) break;
        }
      } finally {
        thumbsRunning = false;
      }
    },

    selectPhoto(id) {
      const { photos } = get();
      if (!photos[id]) return;
      // Canvas KHÔNG có file: không `/preview` để "warm", không hình học khuôn mặt. Nó đứng
      // `idle` với khung do app tự dựng (Viewer đọc `photo.canvas`), engine không hề bị gọi.
      const canvas = isCanvas(photos[id]);

      scheduler?.cancel();

      const recent = [id, ...recentPreviewIds.filter((key) => key !== id && photos[key])].slice(0, 3);
      recentPreviewIds.splice(0, recentPreviewIds.length, ...recent);
      const keep = new Set(recent);
      // Thumb có quyền sở hữu riêng; chỉ thu hồi before/after của ảnh ra khỏi LRU.
      const evicted = Object.values(photos).filter((p) => !keep.has(p.id) && (p.beforeUrl || p.afterUrl));
      if (evicted.length) {
        for (const p of evicted) revokeUrls(p);
        // CORE-01: `afterUrl` của chúng vừa mất ⇒ «công thức của khung đang hiện» + ảnh B′ giữ theo ảnh hết nghĩa.
        scheduler?.quen?.(evicted.map((p) => p.id));
        set((s) => {
          const next = { ...s.photos };
          for (const p of evicted) next[p.id] = { ...next[p.id], beforeUrl: null, beforeCropSig: null, afterUrl: null };
          return { photos: next };
        });
      }

      // Một khung `setPan` còn treo từ cú kéo trên ảnh CŨ sẽ đáp xuống sau lệnh `set` bên dưới và
      // đẩy ảnh mới lệch khỏi giữa khung. Bỏ nó đi trước, không phải sau.
      dropPendingPan();

      set({
        photoId: id,
        // Ảnh mới có kích thước khác; giữ lại zoom của ảnh trước là đưa người dùng tới một góc
        // khung hình họ không chọn.
        zoom: 1,
        pan: { x: 0, y: 0 },
        // Canvas đứng `idle` (không có gì để warm); ảnh thật vào `warming` như cũ.
        previewState: canvas ? { phase: 'idle' } : photos[id].afterUrl
          ? { phase: 'rendering', since: performance.now() } : { phase: 'warming' },
        // XOÁ hình học khuôn mặt của ảnh CŨ. Không xoá thì khung mặt tấm trước nằm nguyên trên
        // tấm mới cho tới khi tải xong — và một khung mặt lệch hẳn khỏi mặt trông y hệt "AI dò
        // sai", đúng cái mà lớp hiển thị này sinh ra để loại trừ.
        faceGeom: null,
        hoverSlider: [],
      });
      // Canvas né MỌI cửa engine: không `/preview`, không `/landmarks`. Đường HYBRID — app dựng,
      // engine chỉ ghép lúc xuất.
      if (canvas) return;
      get().requestPreview({ kind: 'open', photoId: id });
      if (get().faceOverlay) void get().loadFaceGeom(true);
    },

    /** Nút "Thử lại" của §6.4 / §6.5: xoá lỗi và dựng lại từ đầu. */
    reloadPhoto(id) {
      const photo = get().photos[id];
      if (!photo) return;
      set((s) => ({ photos: { ...s.photos, [id]: { ...photo, error: null } } }));
      if (get().photoId === id) {
        scheduler?.cancel();
        set({ previewState: { phase: 'warming' } });
        get().requestPreview({ kind: 'open', photoId: id });
      }
    },

    toggleSelected(id, additive) {
      set((s) => {
        if (!additive) return { selectedIds: s.selectedIds.includes(id) ? [] : [id] };
        return {
          selectedIds: s.selectedIds.includes(id)
            ? s.selectedIds.filter((x) => x !== id)
            : [...s.selectedIds, id],
        };
      });
    },

    selectAll() {
      set((s) => ({ selectedIds: [...s.photoIds] }));
    },

    selectAllVisible() {
      const ids = visiblePhotoIds(get());
      if (ids.length === 0) return;
      set({ selectedIds: ids });
    },

    selectRangeTo(id) {
      const s = get();
      const visible = visiblePhotoIds(s);
      const from = s.photoId ? visible.indexOf(s.photoId) : -1;
      const to = visible.indexOf(id);
      if (from < 0 || to < 0) {
        get().toggleSelected(id, true);
        return;
      }
      const [lo, hi] = from <= to ? [from, to] : [to, from];
      const range = visible.slice(lo, hi + 1);
      // Giữ thứ tự đã chọn trước, nối thêm phần dải chưa có — không xáo lựa chọn cũ của người dùng.
      const have = new Set(s.selectedIds);
      const added = range.filter((x) => !have.has(x));
      if (added.length === 0) return;
      set({ selectedIds: [...s.selectedIds, ...added] });
    },

    setRating(id, n) {
      set((s) => {
        const photo = s.photos[id];
        if (!photo) return s;
        return { photos: { ...s.photos, [id]: { ...photo, rating: n } } };
      });
    },

    /**
     * GẮN CỜ GIỮ/LOẠI CHO MỘT HOẶC N ẢNH — MỘT BƯỚC UNDO (UX-11, khuôn RT-06).
     *
     * KHÔNG ĐỤNG ĐĨA. Cả hàm này chỉ ghi một chuỗi vào `photo.cull`; không `fs`, không `unlink`,
     * không một lời gọi engine nào. «Loại» là nhãn «đừng xuất tấm này», và câu đó phải đúng cả
     * khi người dùng bấm X ba trăm lần.
     *
     * Ảnh ĐÃ Ở ĐÚNG CỜ thì bị bỏ qua — không đẻ ra một mục lịch sử rỗng (cùng luật với
     * `applyTabPresetToSelected`: «ảnh nào đã ở đúng giá trị của preset thì bỏ qua»). Cả lô
     * không đổi gì ⇒ không một bước undo nào được đẩy, `historyIndex` đứng yên.
     *
     * MỘT LƯỢT `set()` cho cả lô, dù lô 300 ảnh: mỗi `set` là một lượt vẽ cây, và 300 lượt cho
     * một cú bấm X là thứ nhìn thấy được.
     */
    setCull(ids, flag) {
      const s0 = get();
      const items: HistoryCullItem[] = [];
      for (const id of ids) {
        const photo = s0.photos[id];
        if (!photo || photo.cull === flag) continue;
        items.push({ photoId: id, before: photo.cull, after: flag });
      }
      if (items.length === 0) return;
      set((s) => {
        let photos = s.photos;
        for (const it of items) {
          const photo = photos[it.photoId];
          if (!photo) continue;
          photos = { ...photos, [it.photoId]: { ...photo, cull: it.after } };
        }
        /* CHỐT NGAY VÀO BUỔI ĐANG MỞ (mục 7), trong CÙNG lượt ghi — không đợi nhịp tự-lưu.
           `dongBoCullBuoi` trả lại đúng tham chiếu cũ khi không có gì đổi (không mở buổi nào,
           hoặc lô này không thuộc buổi đang mở), nên đường «không buổi» không tốn một phép sao
           chép nào và mọi selector đọc `buois` không vẽ lại. */
        const buois = dongBoCullBuoi(s.buois, s.buoiId, photos);
        return buois === s.buois ? { photos } : { photos, buois: [...buois] };
      });
      /* Nhãn bằng TIẾNG ANH — cùng lý do với mọi nhãn trong `pushHistory`: khoá tra của i18n
         chính là câu tiếng Anh, một nhãn tiếng Việt viết cứng thì bảng lịch sử không dịch
         ngược sang tiếng Anh được. */
      pushCullHistory(
        items,
        flag === 'pick' ? 'Keep photos' : flag === 'reject' ? 'Reject photos' : 'Clear the flag',
      );
    },

    /**
     * Phím P / nút cờ trên dải: bật cờ GIỮ, bấm lại khi đang GIỮ thì về «chưa xét».
     *
     * Bấm P trên một tấm đang LOẠI thì nó thành GIỮ (không phải về «chưa xét» rồi phải bấm lần
     * nữa): người dùng bấm P là đang nói «tấm này giữ», không phải «đảo trạng thái».
     */
    togglePick(ids) {
      const s = get();
      const all = ids.length > 0 && ids.every((id) => s.photos[id]?.cull === 'pick');
      get().setCull(ids, all ? 'none' : 'pick');
    },

    /** Phím X / nút loại — đối xứng hoàn toàn với `togglePick`. */
    toggleReject(ids) {
      const s = get();
      const all = ids.length > 0 && ids.every((id) => s.photos[id]?.cull === 'reject');
      get().setCull(ids, all ? 'none' : 'reject');
    },

    /**
     * LÔ MÀ PHÍM CULL NHẮM TỚI — đang chọn thì lô chọn, không chọn gì thì tấm đang mở.
     *
     * Đúng luật §5.1 mà cả app đã dùng cho preset lô và cho nút Xuất (`exportBatchIds`): người
     * dùng chọn 40 tấm rồi bấm X là muốn loại 40 tấm, không phải loại tấm đang mở. Một cửa duy
     * nhất để phím tắt, nút trên dải và nút trong lưới không bao giờ nhắm ba lô khác nhau.
     */
    cullTargetIds() {
      const s = get();
      if (s.selectedIds.length > 0) return s.selectedIds;
      return s.photoId ? [s.photoId] : [];
    },

    selectPhotoBy(delta) {
      // ĐI TRÊN DANH SÁCH ĐANG BÀY, không phải `photoIds` thô — xem docstring ở RetouchActions.
      // Đang lọc «cắm cờ» mà `.` nhảy sang một tấm không cờ (vì nó đứng kế trong thứ tự nạp)
      // thì phím và mắt nói hai chuyện khác nhau.
      const s = get();
      const ids = visiblePhotoIds(s);
      if (ids.length === 0) return; // lọc đến rỗng: không có gì để bước sang
      // Chưa mở gì thì `,`/`.` mở ảnh ĐẦU (delta > 0) hay ảnh CUỐI (delta < 0) — bấm một phím
      // điều hướng trên một app vừa nạp ảnh mà không có gì xảy ra là một phím trông như hỏng.
      if (!s.photoId) {
        get().selectPhoto(delta >= 0 ? ids[0] : ids[ids.length - 1]);
        return;
      }
      const at = ids.indexOf(s.photoId);
      if (at < 0) {
        // Ảnh đang mở KHÔNG nằm trong danh sách lọc (mở xong mới bật lọc). Hành vi CHỌN ĐƠN GIẢN:
        // về "phần tử gần nhất" theo chiều bấm — `.` vào ảnh ĐẦU, `,` vào ảnh CUỐI của danh sách
        // đang bày. "Gần nhất" theo khoảng cách thật không định nghĩa nổi khi dải đang sắp theo
        // tên/sao (vị trí nạp và vị trí bày là hai hệ toạ độ khác nhau), nên chọn quy tắc mà
        // người dùng đoán được sau một lần bấm.
        get().selectPhoto(delta >= 0 ? ids[0] : ids[ids.length - 1]);
        return;
      }
      const next = at + delta;
      if (next < 0 || next >= ids.length) return; // hết dải: đứng yên, không vòng lại
      get().selectPhoto(ids[next]);
    },

    /* ── BUỔI CHỤP / KHÁCH (mục 7, phiên 2) ─────────────────────────────────────────────────
       KHÔNG MỘT DÒNG NÀO Ở ĐÂY CHẠM ĐĨA. Cả sáu hành động chỉ ghi chuỗi vào state; ghi file là
       việc của `lib/buoiChupPersist.ts`, và xoá một buổi tuyệt đối không xoá một tấm ảnh nào. */

    napBuoiChup(doc) {
      // Người dùng đã kịp tạo buổi trong lúc chờ đọc file — việc mới thắng (luật `restoreSession`).
      if (get().buois.length > 0) return;
      /* GHI CHÚ KHÁCH của buổi đang mở rót thẳng ra store ngay tại đây (mục 8): `chonBuoi` không
         chạy trên đường khởi động — `buoiId` được đặt thẳng ở dòng dưới — nên thiếu vế này là mở
         app lên thấy cờ GIỮ của khách mà không thấy một ghi chú nào, tới khi bấm sang buổi khác
         rồi bấm về mới hiện. Đúng loại lệch mà một danh sách «ba chỗ đồng bộ» sinh ra để chặn. */
      const buoi = timBuoi(doc.buois, doc.buoiId);
      set({ buois: doc.buois, buoiId: doc.buoiId, ghiChuKhach: { ...(buoi?.ghiChuKhach ?? {}) } });
    },

    taoBuoi(input) {
      const buoi = taoBuoiChup(input);
      set((s) => {
        let photos = s.photos;
        for (const id of input.anhIds ?? []) {
          const photo = photos[id];
          if (!photo || photo.buoiId === buoi.id) continue;
          photos = { ...photos, [id]: { ...photo, buoiId: buoi.id } };
        }
        /* Cờ cull của lô vừa gán được chốt NGAY vào bản ghi buổi, không đợi nhịp tự-lưu: người
           dùng cull xong 300 tấm rồi mới bấm «gộp thành một buổi» là ca dùng thật, và mất công
           ấy vì một cú tắt app trong 800 ms debounce là không chấp nhận được. */
        const buois = [...dongBoCullBuoi([...s.buois, buoi], buoi.id, photos)];
        return { photos, buois, buoiId: buoi.id };
      });
      return buoi.id;
    },

    suaBuoi(id, patch) {
      set((s) => {
        const at = s.buois.findIndex((b) => b.id === id);
        if (at < 0) return s;
        const buois = s.buois.slice();
        buois[at] = { ...buois[at], ...patch, id, taoLuc: buois[at].taoLuc, suaLuc: Date.now() };
        return { buois };
      });
    },

    xoaBuoi(id) {
      set((s) => {
        if (!s.buois.some((b) => b.id === id)) return s;
        /* GỠ NHÃN KHỎI ẢNH, GIỮ ẢNH. Không `removePhoto`, không `revokeUrls`, không một lời gọi
           engine nào — sau cú này thư viện vẫn đủ từng tấm, chỉ là chúng thôi thuộc về buổi nào.
           `delete` chứ không gán `null`: «không buổi» có đúng MỘT cách biểu diễn là vắng mặt
           (xem docstring `Photo.buoiId`). */
        let photos = s.photos;
        for (const [pid, photo] of Object.entries(s.photos)) {
          if (photo.buoiId !== id) continue;
          const { buoiId: _bo, ...conLai } = photo;
          photos = { ...photos, [pid]: conLai };
        }
        return {
          photos,
          buois: s.buois.filter((b) => b.id !== id),
          buoiId: s.buoiId === id ? null : s.buoiId,
          /* Xoá buổi ĐANG MỞ = đóng nó — thì huy hiệu ghi chú khách của nó cũng phải rời dải
             phim, y như nhánh đóng-về-null của `chonBuoi` (bản ghi bền vừa bị xoá, bày tiếp là
             bày ghi chú của một buổi không còn tồn tại). Xoá buổi KHÔNG mở thì KHÔNG đụng: bản
             đồ lúc ấy đang giữ ghi chú của buổi đang mở. */
          ...(s.buoiId === id ? { ghiChuKhach: {} } : null),
        };
      });
    },

    chonBuoi(id) {
      set((s) => {
        if (s.buoiId === id) return s;
        // Chốt cờ cull của buổi ĐANG RỜI trước đã — sau lượt `set` này không còn cách nào biết
        // những cờ ấy thuộc về buổi nào.
        const buois = dongBoCullBuoi(s.buois, s.buoiId, s.photos);
        const buoi = timBuoi(buois, id);
        /* Và dán lại cờ đã nhớ của buổi VÀO những ảnh đang mở mang nhãn ấy. Đường đi thật: mở
           app → phiên khôi phục ảnh kèm cờ của chính nó (hai nguồn vốn đã khớp, nên vế này là
           một phép SỬA CHỮA im lặng); hoặc chuyển qua lại giữa hai buổi trong cùng một phiên. */
        let photos = s.photos;
        if (buoi) {
          for (const [pid, photo] of Object.entries(s.photos)) {
            if (photo.buoiId !== buoi.id || !photo.path) continue;
            const flag = buoi.cull[photo.path] ?? 'none';
            if (photo.cull === flag) continue;
            photos = { ...photos, [pid]: { ...photo, cull: flag } };
          }
        }
        return {
          photos,
          buois: buois === s.buois ? s.buois : [...buois],
          buoiId: buoi ? buoi.id : null,
          /* Ghi chú khách đi theo BUỔI, đúng như cờ cull ngay trên: đóng buổi A mở buổi B thì
             huy hiệu ghi chú của A phải biến khỏi dải phim, không được dính lại. Đóng hẳn
             (`id === null`) ⇒ bản đồ rỗng. */
          ghiChuKhach: { ...(buoi?.ghiChuKhach ?? {}) },
        };
      });

      /* THIẾT LẬP XUẤT CỦA BUỔI THẮNG TRÍ NHỚ CỦA MÁY — nhưng chỉ khi buổi có nhớ gì (`null` =
         «theo prefs chung», và một buổi vừa tạo thì đúng là chưa nhớ gì). Đi qua hai action công
         khai chứ không `set` thẳng: `setOutputDir`/`setExportSettings` còn phải ghi
         `exportPrefs.v1` xuống localStorage — cửa hông sẽ làm hai trí nhớ lệch nhau. Vòng ghi
         ngược vào buổi tự tắt: `buoisVoiExportPrefs` thấy giá trị y hệt nên trả `null`. */
      const buoi = timBuoi(get().buois, id);
      const prefs = buoi?.exportPrefs;
      if (!prefs) return;
      get().setOutputDir(prefs.outputDir);
      get().setExportSettings({
        format: prefs.format,
        quality: prefs.quality,
        size: prefs.size,
        fast: prefs.fast,
        withDesign: prefs.withDesign,
        /* `jpegChroma` là optional trên `ExportSettings` («vắng = engine tự chọn») nhưng là
           `| null` trên `ExportPrefs` — hai cách viết CÙNG một nghĩa. Phải ghi cả ca «buổi này
           không ghim chroma»: bỏ khoá đi (`?? undefined`) chứ không bỏ cả dòng, vì `patch` là
           một phép GỘP — bỏ dòng là giữ nguyên 4:4:4 của buổi trước trên một buổi không ghim gì.
           `null` thì không dùng được, trường này không khai `null`. */
        jpegChroma: prefs.jpegChroma ?? undefined,
        /* Buổi ghi TRƯỚC mũi X không có trường này ⇒ `copy` (hành vi cũ), chứ không phải «giữ
           nguyên mức của buổi vừa đóng» — mở một buổi cũ mà thừa hưởng `sach` của buổi trước
           là đổi nội dung file mà không ai bấm gì. */
        exifOut: prefs.exifOut ?? 'copy',
        /* HM-RT-03 — cùng lẽ `exifOut`: buổi ghi trước đợt này ⇒ `tat`, không thừa hưởng buổi trước. */
        lamNetXuat: prefs.lamNetXuat ?? 'tat',
      });
    },

    ganAnhVaoBuoi(ids, buoiId) {
      set((s) => {
        // `null` = gỡ nhãn. Gán vào một buổi không tồn tại thì KHÔNG làm gì — thà không đổi còn
        // hơn dán một nhãn treo mà không màn hình nào giải thích được.
        if (buoiId !== null && !s.buois.some((b) => b.id === buoiId)) return s;
        let photos = s.photos;
        let doi = false;
        for (const id of ids) {
          const photo = photos[id];
          if (!photo || (photo.buoiId ?? null) === buoiId) continue;
          doi = true;
          if (buoiId === null) {
            const { buoiId: _bo, ...conLai } = photo;
            photos = { ...photos, [id]: conLai };
          } else {
            photos = { ...photos, [id]: { ...photo, buoiId } };
          }
        }
        if (!doi) return s;
        const buois = dongBoCullBuoi(s.buois, buoiId, photos);
        return { photos, buois: buois === s.buois ? s.buois : [...buois] };
      });
    },

    /* ── GALLERY GIAO KHÁCH (mục 8, phiên 3) ────────────────────────────────────────────────
       Hai hành động, và cả hai đều KHÔNG chạm đĩa — cùng lời hứa với khối buổi chụp ngay trên.
       Ghi `sessions/gallery/*.json` là việc của `lib/galleryPersist.ts`, ghi `buoi-chup.json` là
       việc của `lib/buoiChupPersist.ts` (nó tự thấy `buois` đổi và hẹn giờ ghi). */

    nhoGallery(buoiId, galleryId) {
      if (!buoiId || !galleryId) return;
      set((s) => {
        const at = s.buois.findIndex((b) => b.id === buoiId);
        if (at < 0) return s;
        const cu = s.buois[at]!;
        const ds = cu.galleryIds ?? [];
        if (ds.includes(galleryId)) return s;
        const buois = s.buois.slice();
        // NỐI ĐUÔI, không chèn đầu: «mới nhất là cuối» là quy ước mà hộp «nạp lựa chọn» đọc.
        buois[at] = { ...cu, galleryIds: [...ds, galleryId], suaLuc: Date.now() };
        return { buois };
      });
    },

    napLuaChonKhach(doc, lua) {
      const s0 = get();
      const { photoIds, ghiChu } = doiChieuLuaChon(doc, lua);

      /* Ảnh CÒN trong thư viện đang mở mới gắn cờ được. Số còn lại KHÔNG bị nuốt: nó đi ra ngoài
         bằng `khongCon` và màn hình phải in ra («12/80 tấm không còn trong thư viện»). Đó là ca
         dùng thật: studio dọn bớt ảnh hỏng trước khi gửi gallery, rồi hai tuần sau nạp lại. */
      const co = photoIds.filter((id) => Boolean(s0.photos[id]));
      const khongCon = photoIds.length - co.length;

      // Đếm TRƯỚC khi gắn: sau `setCull` thì mọi tấm đều `'pick'` và không còn cách nào biết tấm
      // nào vừa đổi. Con số này là thứ người dùng đối chiếu với «khách chọn bao nhiêu tấm».
      const daGiu = co.reduce((n, id) => (s0.photos[id]?.cull === 'pick' ? n : n + 1), 0);

      // MỘT lượt, một bước undo (luật RT-06). Lô rỗng thì `setCull` tự thoát, không đẩy bước nào.
      if (co.length > 0) {
        get().setCull(co, 'pick');
        /* `setCull` chỉ CHỐT vào sổ của buổi ĐANG MỞ — mà đường dùng thật của chính hàm này là
           chéo buổi: file trả lời đến sau hai tuần, lúc studio đang mở buổi khác (vì thế
           `timGalleryKhop` mới quét cả sổ). Không chốt thêm vào sổ của CHÍNH buổi của gallery
           thì cờ chỉ sống trong RAM, và cú `chonBuoi` mở lại buổi ấy dán đè cờ CŨ từ sổ lên —
           lặng lẽ xoá đúng lựa chọn vừa nạp. Gương của khối ghi chú ngay dưới (nó đã route theo
           `doc.buoiId` từ đầu). Buổi của gallery ĐANG mở thì `setCull` đã chốt rồi — bỏ qua. */
        const buoiCuaGallery = doc.buoiId;
        if (buoiCuaGallery && buoiCuaGallery !== get().buoiId) {
          set((s) => {
            const buois = dongBoCullBuoi(s.buois, buoiCuaGallery, s.photos);
            return buois === s.buois ? s : { buois: [...buois] };
          });
        }
      }

      /* GHI CHÚ vào CẢ HAI kho, trong cùng một lượt `set`:
           · `ghiChuKhach` của store — thứ dải phim đọc để vẽ huy hiệu, sống kể cả khi không buổi;
           · `BuoiChup.ghiChuKhach` — thứ sống qua đêm.
         GỘP chứ không THAY: khách gửi hai đợt (chọn thêm sau khi xem lại) là chuyện thường, và
         đợt sau không được xoá ghi chú của đợt trước. */
      const soGhiChu = Object.keys(ghiChu).length;
      if (soGhiChu > 0) {
        set((s) => {
          const gop = { ...s.ghiChuKhach, ...ghiChu };
          const buoiId = doc.buoiId ?? s.buoiId;
          const at = buoiId ? s.buois.findIndex((b) => b.id === buoiId) : -1;
          if (at < 0) return { ghiChuKhach: gop };
          const cu = s.buois[at]!;
          /* Khoá của bản trong BUỔI là ĐƯỜNG DẪN (xem docstring `BuoiChup.ghiChuKhach`); hôm nay
             `Photo.id === path` nên phép tra dưới đây trả lại đúng chuỗi ấy, nhưng viết tường
             minh để ngày `id` đổi thì chỗ này đỏ chứ không lệch âm thầm. */
          const theoPath: Record<string, string> = { ...(cu.ghiChuKhach ?? {}) };
          for (const [pid, chu] of Object.entries(ghiChu)) {
            const path = s.photos[pid]?.path || pid;
            theoPath[path] = chu;
          }
          const buois = s.buois.slice();
          buois[at] = { ...cu, ghiChuKhach: theoPath, suaLuc: Date.now() };
          return { ghiChuKhach: gop, buois };
        });
      }

      return { daGiu, tongChon: lua.chon.length, khongCon, soGhiChu };
    },

    /* ── UI ────────────────────────────────────────────────────────────────── */

    setSection(s) {
      /* ĐỔI TAB LÀ NHẢ CỌ (RT-02, 06/09) — lệnh nguyên văn: *«Khi chuyển sang tab khác, tự
         thoát brush/tool đang hoạt động ở tab cũ»*, cho đủ năm cây cọ. Danh sách năm cây và
         bằng chứng vì sao việc này cũng chữa luôn «crop trông như không áp dụng» nằm ở đầu
         `store/nhaCo.ts` — đừng chép lại danh sách đó vào đây.

         GIỮ NÉT ĐÃ VẼ: `nhaCoNgoaiStore()` chỉ chạm trạng thái phiên, không đụng
         `params.*.strokes` / `background.spots` / layer Design / sổ nét tab AI.

         `bgSpotPick` nhả ngay trong lượt `set` dưới đây thay vì trong `nhaCoNgoaiStore` — nó
         sống trong CHÍNH store này, nên gộp vào một lượt ghi là một lượt render, một lượt
         notify, thay vì hai.

         KHÔNG chặn khi `s === section`: bấm lại đúng tab đang mở là một cú bấm không đổi tab,
         và nhả cọ ở đó là cướp cây cọ khỏi tay người đang vẽ. */
      if (s !== get().section) nhaCoNgoaiStore();
      // Vào tab Crop luôn mở ở trạng thái BIÊN TẬP — người dùng tới đây là để nhìn thấy khung
      // chọn, không phải để nhìn kết quả đã chốt của lần trước.
      set((st) => (s === st.section
        ? { section: s, cropEditing: true }
        : { section: s, cropEditing: true, bgSpotPick: false }));
    },

    setCropEditing(v) {
      set({ cropEditing: v });
    },

    /** Đổi chế độ xem KHÔNG gọi `/preview` — cả hai ảnh đã nằm sẵn trong `<img>`. */
    setViewMode(v) {
      set({ viewMode: v });
    },

    /* Ba action dải phim: ghi thuần, không kéo theo preview — lọc/sắp/mở panel chỉ đổi CÁCH BÀY
       danh sách, không đổi một pixel nào của ảnh đang mở. */
    setStripFilter(f) {
      set({ stripFilter: f });
    },

    datGoiY(ketQua) {
      set((s) => {
        let photos: Record<string, Photo> | null = null;
        for (const [id, goiY] of Object.entries(ketQua)) {
          const p = s.photos[id];
          if (!p || p.goiY === goiY) continue;
          (photos ??= { ...s.photos })[id] = { ...p, goiY };
        }
        return photos ? { photos } : s;
      });
    },

    setStripSort(sort, desc) {
      set((s) => ({ stripSort: sort, stripSortDesc: desc ?? s.stripSortDesc }));
    },

    setStripExpanded(v) {
      set({ stripExpanded: v });
    },

    /**
     * Bật/tắt lưới. Bật thì ĐÓNG panel kính của dải phim: hai lưới chồng lên nhau, cái trên mờ
     * và cắt mất cái dưới — và phím Escape của panel sẽ nuốt cú Escape người dùng định dùng cho
     * việc khác. Tắt lưới KHÔNG mở lại panel: nó đã đóng, mở lại là đoán ý.
     */
    setGridMode(v) {
      set(v ? { gridMode: true, stripExpanded: false } : { gridMode: false });
    },

    setGridCell(px) {
      /* Kẹp vào dải nấc thật thay vì tin số gọi vào: một `gridCell` 0 hay âm làm phép chia cột
         của lớp ảo hoá ra Infinity — lưới cố render vô số hàng và tab treo. */
      const lo = GRID_CELL_SIZES[0];
      const hi = GRID_CELL_SIZES[GRID_CELL_SIZES.length - 1];
      set({ gridCell: Math.max(lo, Math.min(hi, Math.round(px))) });
    },

    /**
     * Zoom cũng KHÔNG gọi `/preview`: `maxSize` là một phần khoá cache phiên — §3.5.
     *
     * TRẦN ĐÃ BỎ KHỎI ĐÂY, và đó là một lỗi đo được chứ không phải dọn dẹp. Dòng cũ kẹp cứng
     * `Math.min(8, …)`. Nhưng `zoom` là BỘI SỐ CỦA FIT, nên mức 1:1 phụ thuộc khổ ảnh và khổ
     * khung: ảnh 5464×8192 trên khung xem 777px cho mức 1:1 ở **15,9×**. Tức nút «100%» tính
     * đúng 15,9 rồi bị dòng này lặng lẽ kẹp về 8 — người dùng bấm «về pixel thật» và dừng ở
     * một nửa đường, không có gì báo.
     *
     * Đây là kiểu lỗi «hai chỗ cùng kẹp, một chỗ bị quên» mà file này đã dính vài lần. Trần
     * THẬT chỉ tính được ở nơi biết hình học — `Viewer.zoomCeiling` (xem `zoomCeil` trong
     * `ZoomControls.tsx`), và mọi đường vào zoom đều đi qua `applyZoom` ở đó. Việc còn lại của
     * store là chặn giá trị vô nghĩa: nhỏ hơn fit, hoặc NaN từ một phép chia cho 0 ở đâu đó.
     */
    setZoom(z) {
      set({ zoom: Number.isFinite(z) ? Math.max(1, z) : 1 });
    },

    /**
     * MỘT lần ghi store mỗi khung hình, không phải một lần mỗi `pointermove` — xem `panPending`.
     * Giá trị cuối cùng luôn tới nơi; chỉ những giá trị giữa chừng của cùng một khung bị bỏ.
     */
    setPan(p) {
      const now = get().pan;
      if (now.x === p.x && now.y === p.y && panPending === null) return;
      panPending = p;
      if (panFrame !== null) return;
      panFrame = schedulePanFrame(() => {
        panFrame = null;
        const pending = panPending;
        panPending = null;
        if (pending) set({ pan: pending });
      });
    },

    setOverlayLayers(next) {
      set({ overlayLayers: next });
      // Bật bất kỳ lớp nào cũng cần hình học; tải luôn thay vì đợi người dùng bật công tắc
      // tổng — họ vừa nói rõ họ muốn thấy lớp nào.
      if (Object.values(next).some(Boolean)) void get().loadFaceGeom();
    },

    setFaceOverlay(on) {
      set({ faceOverlay: on });
      if (on) void get().loadFaceGeom();
    },

    setHoverSlider(keys) {
      // pointerenter/leave bắn dày; so nội dung rồi mới ghi, nếu không mỗi lần rê chuột qua một
      // hàng là một lượt render của cả cây panel.
      const cur = get().hoverSlider;
      if (cur.length === keys.length && cur.every((k, i) => k === keys[i])) return;
      set({ hoverSlider: keys });
      if (keys.length) void get().loadFaceGeom();
    },

    setSliderXray(on) {
      set({ sliderXray: on });
    },

    async loadFaceGeom(force = false) {
      const s0 = get();
      const photo = s0.photoId ? s0.photos[s0.photoId] : undefined;
      if (!photo) return;
      // Canvas không có pixel/mặt → `/landmarks` sẽ `imread('')`. Không mặt thì không có gì để vẽ.
      if (isCanvas(photo)) return;
      // Khoá theo (ảnh, nonce): `nonce` đổi khi Control Center lưu tuning, và tuning đổi thì
      // `oval_points` có thể đổi theo, tức viền mặt phải dựng lại.
      // R2 (26/09): + bản công thức — luật mặt (bản ≥ 7 «sắp trước, cắt sau») quyết THỨ TỰ mặt mà dải chip Makeup đọc
      // cùng chỉ số với `FaceMakeup.index`; nâng cấp / ⌘Z nâng cấp phải xin lại, không giữ danh sách của luật kia.
      const key = `${photo.id}:${s0.previewNonce}:${pipelineVersionOf(photo.params.pipeline_version)}`;
      if (!force && faceGeomKey === key && s0.faceGeom) return;
      faceGeomKey = key;
      try {
        const g = await apiLandmarks(photo.path, toPlainParams(photo.params), s0.previewNonce);
        // Ảnh / bản công thức có thể đã đổi trong lúc chờ — chỉ lượt hỏi CÒN là lượt mới nhất được ghi.
        if (get().photoId === photo.id && faceGeomKey === key) set({ faceGeom: g });
      } catch {
        // Lớp vẽ đè hỏng KHÔNG được làm hỏng việc chỉnh ảnh. Im lặng bỏ qua.
        if (get().photoId === photo.id && faceGeomKey === key) set({ faceGeom: null });
      }
    },

    toggleGroupOpen(groupId, open) {
      // GHI GIÁ TRỊ PANEL TRUYỀN VÀO, đừng tự lật lại.
      //
      // `openGroups` khởi tạo rỗng `{}`, còn `Group.tsx:564` đọc `openGroups[id] ?? openLocal`.
      // Với một nhóm mặc định MỞ, store không có entry, nên `!s.openGroups[id]` = `!undefined`
      // = `true` — tức lần bấm đầu ghi lại ĐÚNG trạng thái đang có, và vì store thắng
      // `openLocal` nên nhóm không đóng được. Phải bấm hai lần. Lỗi này chạm được ở mọi nhóm
      // `defaultOpen` trong cả năm panel.
      //
      // `Group.tsx:571` đã truyền sẵn `next` đúng; chỉ cần dùng nó.
      set((s) => ({
        openGroups: {
          ...s.openGroups,
          [groupId]: open ?? !(s.openGroups[groupId] ?? true),
        },
      }));
    },

    /* ── tham số ───────────────────────────────────────────────────────────── */

    /**
     * CỬA DUY NHẤT ghi vào `params`, và là nơi quyết định `/preview` chạy kiểu gì — §2.3.
     *
     * `phase: 'drag'` (pointer đang xuống) chỉ vẽ lại; `phase: 'commit'` (nhả chuột, bàn phím, gõ
     * số) mới sinh một bước undo.
     */
    setParam(path, value, phase, cach) {
      const photo = current();
      if (!photo) return;
      const before = photo.params;
      const params = writeParam(before, path, value);
      putParams(photo.id, params);

      const changed: ReadonlySet<GroupId> = new Set<GroupId>([groupOf(path)]);
      if (phase === 'commit') {
        // MỐC LÙI LÀ TRẠNG THÁI TRƯỚC CÚ KÉO, không phải tick kéo cuối. Mỗi tick 'drag' đã ghi
        // thẳng vào `photos` nên tới lúc nhả tay `photo.params` đã mang giá trị cuối — lấy nó làm
        // `before` thì ⌘Z «lùi» về đúng chỗ vừa nhả (đo 22/08: kéo 0→0.5, undo vẫn 0.5). Tệ nhất
        // là lần chỉnh ĐẦU của một ảnh: mốc «Open photo» cũng bị ghi bằng giá trị đã kéo, và
        // ảnh gốc không còn bước nào để về.
        const base = dragBase && dragBase.photoId === photo.id ? dragBase.params : before;
        dragBase = null;
        /* CHỈNH ĐỒNG THỜI (HM-RT-15 pha 2): tắt ⇒ `lan` rỗng ⇒ đúng đường cũ. Bật ⇒ cú chỉnh LAN
           sang các ảnh đang chọn LÚC NHẢ TAY (không lúc kéo: kéo chỉ vẽ ảnh đang mở, 40 ảnh kia
           không có khung xem nào cần vẽ). Ảnh không đổi gì (đã đúng số, đã kịch dải) không vào bước. */
        const lan = get().chinhDongLoat && laDuongDongLoat(path)
          ? nhomDongLoat(get().selectedIds, photo.id).slice(1)
          : [];
        const items: HistoryItem[] = [];
        if (lan.length > 0) {
          const truoc = giaTriTai(base, path);
          const sau = giaTriTai(params, path);
          for (const id of lan) {
            const other = get().photos[id];
            if (!other) continue;
            const next = lanChinhSua(other.params, path, truoc, sau, cach);
            if (next !== other.params) items.push({ photoId: id, before: other.params, after: next });
          }
        }
        if (items.length === 0) {
          pushHistory(photo.id, base, params, path);
        } else {
          set((s) => {
            let photos = s.photos;
            for (const it of items) {
              const p = photos[it.photoId];
              if (!p) continue;
              photos = { ...photos, [it.photoId]: { ...p, params: it.after, dirty: computeDirty(it.after), renderRev: p.renderRev + 1 } };
            }
            return { photos };
          });
          pushBatchHistory([{ photoId: photo.id, before: base, after: params }, ...items], path, true);
        }
        get().requestPreview({ kind: 'commit', changed });
      } else {
        if (!dragBase || dragBase.photoId !== photo.id) dragBase = { photoId: photo.id, params: before };
        get().requestPreview({ kind: 'drag', changed });
      }
    },

    setBgSpotPick(on) {
      set({ bgSpotPick: on });
    },
    setBgSpotRadius(r) {
      set({ bgSpotRadius: Math.min(0.06, Math.max(0.005, r)) });
    },

    async ensureMatte() {
      const photo = current();
      if (!photo) return;
      // Canvas không có ảnh để tách chủ thể — tab Background bị tắt trên canvas nên đường này
      // gần như không tới, nhưng guard để `/matte` không bao giờ `imread('')`.
      if (isCanvas(photo)) return;
      // Đã có một lần đang chạy cho ĐÚNG ảnh này thì thôi: người dùng bấm Color rồi bấm Image
      // trong hai giây là hai lần gọi, mà engine cache theo đường dẫn nên lần hai vô ích.
      if (get().matteState?.path === photo.path) return;
      // Đã tách xong tấm này rồi thì cũng thôi — một vòng HTTP nữa chỉ để nghe engine nói
      // "cached", trong khi bộ điều phối `/preview` gọi hàm này ở MỌI lượt render cần mặt nạ.
      if (get().matteResults[photo.path]?.ready) return;

      set({ matteState: { path: photo.path, since: Date.now() } });
      let result: MatteStatus;
      try {
        result = await apiPrepareMatte(photo.path);
      } catch (err) {
        result = { ready: false, cached: false, ms: 0, reason: String(err) };
      }
      // Ảnh có thể đã đổi trong lúc chờ chín giây. Kết quả vẫn được ghi vào ĐÚNG khoá của nó
      // (chín giây đã trả rồi, vứt đi là bắt trả lại lần nữa), nhưng thanh tiến độ và lượt vẽ
      // lại thì chỉ thuộc về lượt còn đang sở hữu `matteState`.
      const mine = get().matteState?.path === photo.path;
      set((s) => ({
        matteResults: { ...s.matteResults, [photo.path]: result },
        matteState: mine ? null : s.matteState,
      }));
      if (!mine || current()?.id !== photo.id) return;
      // XIN VẼ LẠI DÙ TÁCH HỎNG. Lượt render châm ngòi cho lời gọi này đang bị bộ điều phối giữ
      // ở pha `rendering` để chờ mặt nạ (xem `usePreviewScheduler`). Chỉ vẽ lại khi `ready` thì
      // ca tách hỏng để app quay mãi một thanh bận không bao giờ tắt — và chính lý do hỏng nằm
      // ngay dưới đó trong tab, không ai đọc được vì tưởng máy vẫn đang chạy.
      get().requestPreview({ kind: 'commit', changed: new Set<GroupId>(['background']) });
    },

    async applySuggestedColor() {
      const photo = current();
      if (!photo) return;
      if (isCanvas(photo)) return; // không ảnh → `/analyze` vô nghĩa (tab Color vốn đã bị tắt)
      let suggested = photo.analysis?.suggested;
      try {
        const fresh = await apiAnalyze(photo.path);
        if (fresh?.suggested) suggested = fresh.suggested;
      } catch {
        /* engine không trả lời thì dùng bản cache — còn hơn một nút chết im */
      }
      // `suggested.params` là `Record<string, unknown>` phía API — ép về đúng ba trường cần,
      // và kiểm `typeof` từng cái: engine cũ (trước khi có phần đo màu) trả về thiếu trường,
      // và một `undefined` ghi thẳng vào params sẽ làm `to_json` phía engine ném lỗi.
      const sc = (suggested?.params as { color?: Record<string, unknown> } | undefined)?.color;
      if (!sc) return;
      // Ảnh có thể đã đổi trong lúc chờ /analyze (~300ms + tải ảnh).
      if (current()?.id !== photo.id) return;
      const params = cloneParams(current()!.params);
      // CHỈ ba trường mà phần đo màu thật sự lấp: chép cả nhóm `color` sẽ RESET những thanh
      // người dùng đã chỉnh (contrast, dehaze…) về mặc định — Auto không được phép phá tay họ.
      if (typeof sc.temperature === 'number') params.color.temperature = sc.temperature;
      if (typeof sc.tint === 'number') params.color.tint = sc.tint;
      if (typeof sc.exposure === 'number') params.color.exposure = sc.exposure;
      commitParams(params, 'auto color', new Set<GroupId>(['color']));
    },

    applyWhiteBalancePick(photoId, temperature, tint) {
      const photo = current();
      if (!photo || photo.id !== photoId || isCanvas(photo)) return;
      const params = cloneParams(photo.params);
      params.color.temperature = temperature;
      params.color.tint = tint;
      commitParams(params, 'wb picker', new Set<GroupId>(['color']));
    },

    applyLevels(photoId, levels, label) {
      const photo = current();
      if (!photo || photo.id !== photoId || isCanvas(photo)) return;
      const params = cloneParams(photo.params);
      params.levels = mergeParams({ levels }).levels;
      if (paramsEqual(params, photo.params)) return;
      commitParams(params, label, new Set<GroupId>(['levels']));
    },

    applyToneMatch(photoId, curve) {
      const photo = current();
      if (!photo || photo.id !== photoId || isCanvas(photo)) return;
      /* KHÔNG qua `mergeParams`: nó chỉ nhận mảng CÙNG ĐỘ DÀI với mặc định (2 điểm) — điểm khớp tông sẽ rơi im lặng.
         Điểm: số hữu hạn kẹp 0..1, chẵn phần tử, ≥ 2 điểm; chế độ: chuỗi engine trả (chỉ trong `tonecurve.CURVE_MODES`
         — gate `check:retouch:matchtone` ghim), bộ đọc engine coi giá trị lạ là «standard». */
      const rgb = curve.rgb.filter((v) => Number.isFinite(v)).map((v) => Math.min(1, Math.max(0, v)));
      if (rgb.length < 4 || rgb.length % 2 !== 0 || typeof curve.mode !== 'string') return;
      const params = cloneParams(photo.params);
      params.curve = { ...params.curve, rgb, mode: curve.mode as CurveMode };
      if (paramsEqual(params, photo.params)) return;
      commitParams(params, 'tone match', new Set<GroupId>(['curve']));
    },

    /**
     * Chọn một chip Subject: CHỈ các nhóm chân dung (`SUBJECT_GROUPS`) về preset của chủ thể; heal /
     * liquify / mask / crop / màu / LUT / phông GIỮ NGUYÊN (UX-02, 22/08). Bản cũ ghi đè cả cây
     * bằng `presetFor(subject)` — mất sạch nét vá tay không hỏi. Engine không đọc `subject` ở
     * đâu ngoài preset, nên `changed` chỉ cần đúng các nhóm vừa đổi.
     */
    setSubject(subject) {
      const photo = current();
      if (!photo) return;
      commitParams(
        applySubjectPreset(photo.params, subject),
        `subject=${subject}`,
        new Set<GroupId>(SUBJECT_GROUPS),
      );
    },

    /** Nút AI_EDIT: nạp `analysis.suggested.params`. Là điểm bắt đầu, không phải câu trả lời. */
    applySuggested() {
      const photo = current();
      const suggested = photo?.analysis?.suggested;
      if (!photo || !suggested) return;
      const params = mergeParams(suggested.params);
      if (suggested.subject) params.subject = suggested.subject as Subject;
      commitParams(params, 'AI edit', ALL_GROUPS);
    },

    /**
     * Mọi trường trong nhóm về mặc định — và mặc định KHÔNG phải lúc nào cũng là 0.
     * `skin.high_frequency` về 10, `low_frequency` về 50, hai núm sculpt về 80. Xem `types.ts`.
     *
     * HAI NHÁNH, vì hàm này có hai loại người gọi và họ nói hai thứ tiếng khác nhau:
     *
     *  · Panel (`Group.reset()` → `onResetGroup`): nó ĐÃ reset xong trước khi gọi tới đây, bằng
     *    mảng hàng của chính nhóm UI đó. Việc còn lại chỉ là đặt tên cho bước undo vừa được gộp.
     *    Reset LẠI ở đây thì sai cả hai đường, và cả hai đều đo được: id nhóm UI `'texture'` /
     *    `'color.wb'` / `'reshape.eyes'` không phải `ParamGroupId` nên `defaultGroup()` trả về
     *    `undefined` và ghi một khoá rác vào cây params; còn id `'skin'` thì RỘNG HƠN nhóm UI
     *    "Skin Retouching" — nó nuốt luôn `skin.texture`, `skin.clarity`, `skin.grain_match`,
     *    tức là bấm reset nhóm Skin xoá sạch cả nhóm "Skin Texture" bên dưới.
     *
     *  · Người gọi khác (phím tắt, script) với một `ParamGroupId` thật: reset cả nhóm tham số,
     *    một bước undo.
     */
    resetGroup(groupId) {
      const photo = current();
      if (!photo) return;

      if (stepOpen) {
        relabelStep(`reset ${groupId}`);
        return;
      }
      // Không phải nhóm tham số thì không có mặc định để ghi. Im lặng bỏ qua thay vì ghi
      // `undefined` — một khoá rác trong `photo.params` sống sót qua cả preset lẫn undo.
      if (!(PARAM_GROUPS as readonly string[]).includes(groupId)) return;

      const params = { ...photo.params, [groupId]: defaultGroup(groupId) } as RetouchParams;
      commitParams(params, `reset ${groupId}`, new Set<GroupId>([groupId]));
    },

    /**
     * Ẩn/hiện một nhóm: gửi preview với nhóm này ở mặc định, KHÔNG xoá giá trị của người dùng.
     * Phép thay thế nằm ở `withBypass()` trên đường ra dây — xem `snapshot()` bên `usePreviewScheduler`.
     */
    toggleBypass(groupId) {
      set((s) => ({ groupBypassed: { ...s.groupBypassed, [groupId]: !s.groupBypassed[groupId] } }));
      get().requestPreview({ kind: 'commit', changed: new Set<GroupId>([groupId as GroupId]) });
    },

    clearAllEdits() {
      commitParams(defaultParams(), 'clear all', ALL_GROUPS);
    },

    async upgradePipeline(ids) {
      const s0 = get();
      const targets = ids ?? (s0.photoId ? [s0.photoId] : []);
      /* R1: hỏi engine ghép mặt cho những ảnh cần (thường không ảnh nào ⇒ không `await` nào, nâng ngay trong lượt gọi).
         TUẦN TỰ: mỗi lượt đọc ảnh ở khổ dò mặt (RAW: một lượt giải mã) — lô lớn không được dội engine cùng lúc. */
      const ghep = new Map<string, FaceMatch | null>();
      for (const photoId of targets) {
        const p = get().photos[photoId];
        if (!p || isCanvas(p) || !isLegacyPipeline(p.params) || !canGhepMat(p.params)) continue;
        try {
          ghep.set(photoId, await apiFaceMatch(p.path, pipelineVersionOf(p.params.pipeline_version), PIPELINE_VERSION_CURRENT));
        } catch {
          ghep.set(photoId, null); // engine cũ (404) / lỗi ⇒ không biết ai là ai ⇒ không nâng ảnh này
        }
      }
      const items: HistoryItem[] = [];
      const chan: ('mat' | 'mo_ho' | 'loi')[] = [];
      let currentChanged = false;
      for (const photoId of targets) {
        /* Params HIỆN TẠI (người dùng có thể đã chỉnh trong lúc chờ engine): kết quả ghép là của TẤM ẢNH + hai luật mặt,
           không phụ thuộc thanh trượt ⇒ áp lên params lúc này vẫn đúng. */
        const photo = get().photos[photoId];
        if (!photo || isCanvas(photo) || !isLegacyPipeline(photo.params)) continue;
        /* VƯỢT `commitParams` CÓ CHỦ Ý — cửa ấy giữ bản cũ của ảnh, và đây là lệnh duy nhất được đổi nó. */
        let after = withPipelineVersion(photo.params, PIPELINE_VERSION_CURRENT);
        if (canGhepMat(photo.params)) {
          const kq = ghep.get(photoId);
          const r = kq ? ghepMakeupTheoMat(after, kq) : 'loi';
          if (typeof r === 'string') { chan.push(r); continue; }
          after = r;
        }
        items.push({ photoId, before: photo.params, after });
        if (photoId === get().photoId) currentChanged = true;
      }
      if (chan.length) {
        const t = (k: string, v?: Record<string, string | number>) => translate(getLang(), k, v);
        get().pushToast('warn', chan.length > 1
          ? t('{n} photos not upgraded: faces with their own makeup could not be carried over safely.', { n: chan.length })
          : chan[0] === 'mat' ? t('Not upgraded: a face with its own makeup is not among the 4 faces the new processing keeps.')
          : chan[0] === 'mo_ho' ? t('Not upgraded: a face with its own makeup could not be matched safely in the new processing.')
          : t('Not upgraded: could not check which face has its own makeup. Try again.'));
      }
      if (items.length === 0) return 0;
      set((s) => {
        let photos = s.photos;
        for (const it of items) {
          const photo = photos[it.photoId];
          if (!photo) continue;
          photos = { ...photos, [it.photoId]: { ...photo, params: it.after, dirty: computeDirty(it.after), renderRev: photo.renderRev + 1 } };
        }
        return { photos };
      });
      /* Một ảnh ⇒ bước thường (nhãn đọc được trên bảng sử); nhiều ảnh ⇒ MỘT bước lô, cùng khuôn RT-06. */
      if (items.length === 1) pushHistory(items[0].photoId, items[0].before, items[0].after, 'upgrade pipeline');
      else pushBatchHistory(items, 'upgrade pipeline');
      xinLaiThumb(items.map((it) => it.photoId)); // RAW bản 7 giải mã khác ⇒ ô dải phim xin lại theo bản mới
      /* Cả chuỗi có thể đổi (thứ tự vá mụn + nguồn dò mask của mọi stage chân dung) ⇒ ALL_GROUPS. */
      if (currentChanged) get().requestPreview({ kind: 'commit', changed: ALL_GROUPS });
      return items.length;
    },

    /* Ba cửa đi trên ngăn xếp NIÊM bước Thiết kế đang chờ TRƯỚC khi đọc con trỏ (HM-KT-15): ⌘Z
       ngay sau một nét/cú kéo phải lùi đúng nét/cú kéo ấy, không lùi bước trước nó. */
    undo() {
      niemLichSuDesign();
      const { historyIndex } = get();
      if (historyIndex <= 0) return;
      applyHistory(historyIndex - 1);
    },

    redo() {
      niemLichSuDesign();
      const { history, historyIndex } = get();
      if (historyIndex >= history.length - 1) return;
      applyHistory(historyIndex + 1);
    },

    jumpToHistory(index) {
      niemLichSuDesign();
      const { history, historyIndex } = get();
      if (index < 0 || index >= history.length) return;
      if (index === historyIndex) return; // bấm vào bước ĐANG đứng: không vẽ lại cho không gì cả
      applyHistory(index);
    },

    /* ── SNAPSHOT CÓ TÊN (HM-RT-14) ── ghi `Photo.snapshots` bằng một `set` trần: không `putParams` (không đổi
       params ⇒ không `renderRev`, không `dirty`), không `pushHistory`. Tự lưu phiên nghe trường này. */
    chupSnapshot(ten) {
      const photo = current();
      if (!photo || isCanvas(photo)) return null;
      const ds = photo.snapshots ?? [];
      if (ds.length >= TOI_DA_SNAPSHOT) {
        get().pushToast('warn', translate(getLang(), 'This photo already has {n} snapshots — delete one first.', { n: TOI_DA_SNAPSHOT }));
        return null;
      }
      const thoiGian = Date.now();
      const snap = {
        id: taoIdSnapshot(ds, thoiGian),
        ten: chuanTen(ten ?? '') || tenMacDinh(ds, (n) => translate(getLang(), 'Snapshot {n}', { n })),
        params: cloneParams(photo.params),
        thoiGian,
      };
      set((s) => {
        const p = s.photos[photo.id];
        return p ? { photos: { ...s.photos, [photo.id]: { ...p, snapshots: [...(p.snapshots ?? []), snap] } } } : s;
      });
      return snap.id;
    },

    doiTenSnapshot(id, ten) {
      const photo = current();
      if (!photo?.snapshots) return;
      const ds = doiTenTrongDs(photo.snapshots, id, ten);
      if (ds === photo.snapshots) return;
      set((s) => ({ photos: { ...s.photos, [photo.id]: { ...s.photos[photo.id], snapshots: ds } } }));
    },

    xoaSnapshot(id) {
      const photo = current();
      if (!photo?.snapshots) return;
      const ds = xoaTrongDs(photo.snapshots, id);
      if (ds === photo.snapshots) return;
      set((s) => ({ photos: { ...s.photos, [photo.id]: { ...s.photos[photo.id], snapshots: ds.length ? ds : undefined } } }));
    },

    /* ÁP = trả ảnh về ĐÚNG bộ tham số đã chụp, MỘT bước undo. VƯỢT `commitParams` có chủ ý — cùng lệ
       `upgradePipeline`: cửa ấy giữ `pipeline_version` của ảnh, còn snapshot mang bản RIÊNG của nó (đặc tả: «snapshot
       recipe cũ phải giữ pipeline_version riêng») — áp nó giống một cú ⌘Z về đúng trạng thái ấy, kể cả phiên bản xử
       lý. Đã trùng từng lá ⇒ không đẩy bước rỗng. */
    apSnapshot(id) {
      const photo = current();
      const snap = photo ? timSnapshot(photo.snapshots, id) : undefined;
      if (!photo || !snap) return;
      if (JSON.stringify(photo.params) === JSON.stringify(snap.params)) return;
      const next = cloneParams(snap.params);
      putParams(photo.id, next);
      xinLaiThumb([photo.id]); // snapshot mang bản công thức RIÊNG
      pushHistory(photo.id, photo.params, next, `snapshot ${snap.ten}`);
      get().requestPreview({ kind: 'commit', changed: ALL_GROUPS });
    },

    /* ── preset của từng tab ───────────────────────────────────────────────────
     *
     * MỘT PRESET = MỘT TAB, KHÔNG PHẢI CẢ CÂY THAM SỐ.
     * Bản trước lưu cả `toPlainParams(photo.params)` — mọi nhóm, mọi tab — và đẩy ra một file
     * .json trong thư mục Downloads. Hai chỗ sai, chủ dự án chỉ đích danh cả hai:
     *
     *   1. "khi bấm save nó đang tải 1 file .json về máy => sai => ko cần". Một preset phải CÓ
     *      SẴN trong app ở lần mở sau, nên nó là file trong thư mục của app (`GET|POST|DELETE
     *      /presets` bên engine), không phải file trong Downloads.
     *   2. Preset của cả cây tham số thì bấm một preset màu cũng kéo theo mọi thanh bóp mặt (nay 71
     *      thanh của `anatomy.SPEC` + 3 trường góc đầu, đếm 24/09).
     *      Preset giờ nằm ở MỤC CUỐI của chính tab nó, và chỉ mang phạm vi của tab đó —
     *      `SECTION_SCOPE` bên `lib/types.ts` là bảng phạm vi duy nhất.
     *
     * ÁP CHO ẢNH ĐANG MỞ (chốt của chủ dự án), MỘT BƯỚC UNDO. Bấm tên preset KHÔNG BAO GIỜ áp
     * cho cả lô — trộn hai việc vào một cú bấm là một cú bấm không đoán trước được hậu quả.
     * Việc áp cho cả lô (G4, đợt 2) là một NÚT RIÊNG chỉ hiện khi đã chọn ≥2 ảnh ở dải phim —
     * xem `applyTabPresetToSelected` ngay dưới `applyTabPreset`.
     */

    async loadPresets() {
      set({ presetsState: 'loading', presetsError: null });
      try {
        const { presets, dir } = await apiListPresets();
        set({ presets, presetsDir: dir, presetsState: 'ready', presetsError: null });
      } catch (error) {
        // Engine cũ (chưa khởi động lại sau khi thêm route) trả 404. Nói ra chứ không im: mục
        // «Preset» rỗng vì engine chưa có đường ghi thì phải đọc được khác với "chưa lưu cái nào".
        const msg = error instanceof Error ? error.message : String(error);
        set({ presets: [], presetsState: 'error', presetsError: msg });
      }
    },

    async saveTabPreset(section, name) {
      const photo = current();
      const clean = name.trim();
      if (!photo || !clean) return false;
      try {
        const { preset } = await apiSavePreset(section, clean, pickSectionValues(photo.params, section));
        set((s) => ({
          // Cùng id = lưu đè lên chính nó (cùng tên, cùng tab). Thay tại chỗ chứ không nối thêm,
          // nếu không thì lưu đè hai lần là ba dòng giống hệt nhau trong danh sách.
          presets: [...s.presets.filter((p) => p.id !== preset.id), preset],
        }));
        get().pushToast('ok', translate(getLang(), 'Saved preset {name}', { name: clean }));
        return true;
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
        return false;
      }
    },

    applyTabPreset(id) {
      const photo = current();
      const preset = get().presets.find((p) => p.id === id);
      if (!photo || !preset) return;
      const section = preset.section as SectionId;
      const next = applySectionValues(photo.params, section, preset.values);
      if (paramsEqual(next, photo.params)) return; // bấm lại đúng preset đang dùng: không làm gì
      // CHỈ các nhóm của tab này vào `changed`. Đưa `ALL_GROUPS` vào đây thì engine dựng lại cả
      // chuỗi (kể cả 9 giây tách nền) cho một cú bấm chỉ đổi vài thanh màu.
      commitParams(next, `Preset ${preset.name}`, new Set<GroupId>(sectionGroupIds(section)));
    },

    /**
     * G4 · MỘT CÚ BẤM ÁP CẢ BỘ CHO CẢ LÔ — ghi params của preset vào TỪNG ảnh đã chọn.
     *
     * Đi đúng đường của từng ảnh, không đi đường tắt:
     *   · `putParams` + `pushHistory` cho MỖI ảnh ⇒ mỗi ảnh một bước «Preset X» trong lịch sử,
     *     và ảnh nào chưa có bước nào thì `pushHistory` tự chèn mốc «Open photo» — nên Hoàn tác
     *     đưa ĐÚNG ảnh đó về trạng thái ngay trước cú bấm, từng ảnh một.
     *   · Ảnh nào ĐÃ ở đúng giá trị của preset thì bỏ qua — không đẻ ra một bước undo rỗng.
     *   · KHÔNG đụng file gốc trên đĩa: chỉ ghi params trong store, y như kéo thanh trượt.
     *     Ảnh đang mở vẽ lại ngay; các ảnh còn lại nhận thanh trượt mới khi mở tới.
     */
    applyTabPresetToSelected(id, ids) {
      const preset = get().presets.find((p) => p.id === id);
      if (!preset) return;
      const targets = ids ?? get().selectedIds;
      if (targets.length === 0) return;
      const section = preset.section as SectionId;
      const items: HistoryItem[] = [];
      let currentChanged = false;
      for (const photoId of targets) {
        const photo = get().photos[photoId];
        if (!photo) continue;
        const next = applySectionValues(photo.params, section, preset.values);
        if (paramsEqual(next, photo.params)) continue;
        items.push({ photoId, before: photo.params, after: next });
        if (photoId === get().photoId) currentChanged = true;
      }
      // MỘT lượt ghi cho cả lô + MỘT bước undo dạng lô (RT-06). Bản cũ putParams + pushHistory
      // từng ảnh: 120 lượt vẽ cả cây, 120 (+120 mốc «Open photo») bước rời đẩy bay sạch lịch sử
      // 80 bước của ảnh vừa chỉnh tay, và ⌘Z chỉ gỡ MỘT ảnh rồi nhảy khung xem sang tấm cuối lô.
      set((s) => {
        let photos = s.photos;
        for (const it of items) {
          const photo = photos[it.photoId];
          if (!photo) continue;
          photos = { ...photos, [it.photoId]: { ...photo, params: it.after, dirty: computeDirty(it.after), renderRev: photo.renderRev + 1 } };
        }
        return { photos };
      });
      pushBatchHistory(items, `Preset ${preset.name}`);
      const applied = items.length;
      // Chỉ ảnh đang mở mới có bản xem trước để vẽ lại — và chỉ khi chính nó vừa đổi.
      if (currentChanged) {
        get().requestPreview({ kind: 'commit', changed: new Set<GroupId>(sectionGroupIds(section)) });
      }
      if (applied > 0) {
        get().pushToast(
          'ok',
          translate(
            getLang(),
            applied === 1 ? 'Preset «{name}» applied to {n} photo' : 'Preset «{name}» applied to {n} photos',
            { name: preset.name, n: applied },
          ),
        );
      }
    },

    /**
     * S6-look (08/09) — MỘT CÚ BẤM = MỘT BỘ SỐ ĐÔNG CỨNG, MỘT BƯỚC UNDO.
     *
     * BA QUYẾT ĐỊNH ĐÁNG GIẢI THÍCH, MỖI CÁI CHẶN MỘT LỖI ĐO ĐƯỢC:
     *
     * 1. GHI TỪNG ĐƯỜNG bằng `writeParam`, KHÔNG đi qua `applySectionValues`. Hàm kia là hàm của
     *    PRESET và hợp đồng của nó là «áp preset X luôn cho ra đúng X» — nó ghi MỌI trường của
     *    tab, khoá nào vắng thì rơi về mặc định TEMPLATE. Với look thì hợp đồng ấy sai: bảng số
     *    look cố ý KHÔNG có `hair`/`lens`/`enabled`, nên đi đường preset là mỗi cú bấm Dạ tiệc
     *    xoá luôn màu nhuộm tóc, xoá lens, và bật lại công tắc so-sánh mà người dùng vừa tắt.
     *    (Thêm một cái bẫy nữa cùng chỗ: `sectionFieldPaths('makeup')` sinh ra đường HAI đoạn —
     *    `makeup.lips`, cả nhánh — nên một bảng `values` khoá BA đoạn `makeup.lips.amount` truyền
     *    vào đó sẽ bị bỏ qua sạch và cú bấm biến thành «đặt lại tab makeup». Im lặng, không lỗi.)
     *
     * 2. `faceIndex` ĐI THEO NGƯỜI ĐANG CHỌN, và entry riêng được tạo NGAY TRONG cùng một lượt
     *    ghi. `MakeupPanel` có đường riêng của nó (`useFaceScopedCtx` + `copySharedSet`) nhưng
     *    đường ấy tạo entry bằng một `ctx.set(..., 'commit')` RỜI — tức hai bước undo cho một cú
     *    bấm, và bước thứ nhất là một bước «không thấy gì đổi». Ở đây cả hai việc nằm trong một
     *    `next` duy nhất. Bộ riêng chép NGUYÊN bộ chung rồi bỏ khoá `faces`: `from_dict` bên
     *    engine không phân biệt được «khoá vắng» với «khoá bằng mặc định», nên một bản vá thưa
     *    sẽ mất đúng những chỗ người dùng cố ý đặt về 0.
     *
     * 3. BẤM LẠI ĐÚNG LOOK ĐANG DÙNG THÌ KHÔNG LÀM GÌ (`paramsEqual`) — cùng lệ với
     *    `applyTabPreset` và `resetSection`. Một bước Hoàn tác không hoàn tác gì là một bước
     *    người dùng bấm mà không hiểu vì sao.
     */
    applyMakeupLook(lookId, faceIndex) {
      const photo = current();
      if (!photo) return;
      const look = MAKEUP_LOOKS.find((l) => l.id === lookId);
      if (!look) return;

      let next = photo.params;
      let prefix: string = MAKEUP_LOOK_PREFIX;

      if (faceIndex !== null) {
        const sets = Array.isArray(next.makeup.faces) ? next.makeup.faces : [];
        let slot = sets.findIndex((f) => Number(f?.index) === faceIndex);
        if (slot < 0) {
          const entry = structuredClone(next.makeup) as unknown as Record<string, unknown>;
          delete entry.faces;
          entry.index = faceIndex;
          slot = sets.length;
          next = writeParam(next, 'makeup.faces', [...sets, entry] as unknown as ParamValue);
        }
        prefix = `makeup.faces.${slot}.`;
      }

      for (const [path, value] of Object.entries(look.values)) {
        /* Khoá không mang tiền tố `makeup.` thì BỎ QUA thay vì ghép bừa: ghép bừa sinh ra một
           đường rác kiểu `makeup.faces.0.color.exposure` và `writeParam` sẽ đẻ ra nhánh ấy —
           ghi vào hư không, im lặng. Cổng `check:look` phép 1 mới là chỗ làm cho khoá sai ĐỎ. */
        if (!path.startsWith(MAKEUP_LOOK_PREFIX)) continue;
        next = writeParam(next, (prefix + path.slice(MAKEUP_LOOK_PREFIX.length)) as ParamPath, value);
      }

      if (paramsEqual(next, photo.params)) return;
      /* Nhãn mang TÊN ANH của look (`Look Evening`) chứ không phải mã: `HistoryPanel` dịch nhãn
         bước qua từ điển, và ba khoá `Natural`/`Office`/`Evening` đã có bản Việt trong mảnh
         `i18n.retouch.ts`. Chỉ nhóm `makeup` vào `changed` — một cú bấm look không có lý do gì
         bắt engine dựng lại cả chuỗi (kể cả 9 giây tách nền). */
      commitParams(next, `Look ${look.label}`, new Set<GroupId>(['makeup']));
    },

    copyEdits(sections, cheDo = 'gan') {
      const photo = current();
      if (!photo) return;
      const clip = snapshotEdits(photo.params, sections, photo.name, cheDo);
      if (clip.sections.length === 0) return;
      set({ editClipboard: { ...clip, sourceId: photo.id } });
      get().pushToast(
        'ok',
        translate(
          getLang(),
          cheDo === 'cong'
            ? 'Copied to ADD on top: edits from {name} ({n} tabs) — select photos and press ⌘⇧V'
            : 'Copied edits from {name} ({n} tabs) — select photos and press ⌘⇧V',
          { name: photo.name, n: clip.sections.length },
        ),
      );
    },

    pasteEdits(target = 'selected', cheDo) {
      const clip = get().editClipboard;
      if (!clip) {
        get().pushToast('warn', translate(getLang(), 'Nothing to paste — copy edits first (⌘⇧C).'));
        return 0;
      }
      const s0 = get();
      /* Đích «cả lô» (V5): đọc qua `visiblePhotoIds` — MỘT nguồn thứ tự/lọc duy nhất của dải
         phim (lệnh 03/08) — chứ không tự lọc lại ở đây; ba bản sao của phép lọc là ba dịp cho
         ba kết quả. Ảnh nguồn nằm trong lô cũng không sao: nó đã đúng bộ số nên rơi vào nhánh
         `paramsEqual` bên dưới, không sinh một mục undo rỗng. */
      const cong = (cheDo ?? clip.cheDo ?? 'gan') === 'cong';
      const dich =
        typeof target !== 'string'
          ? target
          : target === 'visible'
          ? visiblePhotoIds(s0)
          : s0.selectedIds.length > 0
            ? s0.selectedIds
            : s0.photoId
              ? [s0.photoId]
              : [];
      /* ẢNH NGUỒN KHÔNG NHẬN PHẦN CỘNG (HM-RT-15): chỉnh sửa riêng của nó CHÍNH LÀ phần chênh vừa
         chép — cộng lên nó là nhân đôi («Cộng thêm cho cả lô» mà lô có ảnh mẫu thì ảnh mẫu thành
         +0,6 EV). Gán thì vẫn như cũ (ảnh nguồn rơi vào nhánh `paramsEqual`). */
      const boNguon = cong && clip.sourceId !== undefined && dich.includes(clip.sourceId);
      const targets = boNguon ? dich.filter((id) => id !== clip.sourceId) : dich;
      if (boNguon && targets.length === 0) {
        get().pushToast(
          'warn',
          translate(getLang(), '{name} is the photo these edits were copied from — it already has them.', {
            name: clip.sourceName,
          }),
        );
        return 0;
      }
      if (targets.length === 0) return 0;
      const items: HistoryItem[] = [];
      let currentChanged = false;
      for (const photoId of targets) {
        const photo = get().photos[photoId];
        if (!photo) continue;
        const next = pasteEditsInto(photo.params, clip, cong ? 'cong' : 'gan');
        if (paramsEqual(next, photo.params)) continue;
        items.push({ photoId, before: photo.params, after: next });
        if (photoId === get().photoId) currentChanged = true;
      }
      // Cùng khuôn RT-06: một lượt ghi + một bước undo lô, xem `applyTabPresetToSelected`.
      set((s) => {
        let photos = s.photos;
        for (const it of items) {
          const photo = photos[it.photoId];
          if (!photo) continue;
          photos = { ...photos, [it.photoId]: { ...photo, params: it.after, dirty: computeDirty(it.after), renderRev: photo.renderRev + 1 } };
        }
        return { photos };
      });
      /* Nhãn riêng cho từng đích — HistoryPanel dịch theo nhãn thô, và «Đồng bộ chỉnh sửa»
         với «Dán chỉnh sửa» là hai thao tác người dùng phân biệt được bằng mắt trên bảng sử. */
      pushBatchHistory(items, (target === 'visible' ? 'sync edits' : 'paste edits') + (cong ? ' add' : ''));
      if (currentChanged) get().requestPreview({ kind: 'commit', changed: pastedGroupIds(clip) });
      const applied = items.length;
      /* Toast của đích «cả lô» NHẮC LẠI câu nói thẳng của nút (Đại ca chốt §1 câu 13: chép y
         hệt, không khớp tông da) — tooltip chỉ ai rê chuột mới thấy, toast thì mọi người thấy. */
      get().pushToast(
        'ok',
        cong
          ? applied === 0
            ? translate(getLang(), 'Nothing changed — the copied edits add nothing to these photos.')
            : applied === 1
              ? translate(getLang(), 'Added the copied edits on top of 1 photo — each keeps its own edits')
              : translate(getLang(), 'Added the copied edits on top of {n} photos — each keeps its own edits', { n: applied })
          : target === 'visible'
          ? applied === 0
            ? translate(getLang(), 'Every photo on the filmstrip already matches the copied edits.')
            : translate(
                getLang(),
                'Synced edits to {n} photos — photos shot under different lighting will still look different.',
                { n: applied },
              )
          : applied === 0
            ? translate(getLang(), 'Selected photos already match the copied edits.')
            : applied === 1
              ? translate(getLang(), 'Pasted edits to 1 photo')
              : translate(getLang(), 'Pasted edits to {n} photos', { n: applied }),
      );
      return applied;
    },

    async deleteTabPreset(id) {
      const target = get().presets.find((p) => p.id === id);
      try {
        await apiDeletePreset(id);
        set((s) => ({
          presets: s.presets.filter((p) => p.id !== id),
          deletedPresets: target
            ? [structuredClone(target), ...s.deletedPresets.filter((p) => p.id !== id)].slice(0, 5)
            : s.deletedPresets,
        }));
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
      }
    },

    async restoreDeletedPreset(id) {
      const target = get().deletedPresets.find((p) => p.id === id);
      if (!target) return false;
      try {
        const { preset } = await apiSavePreset(target.section as SectionId, target.name, target.values);
        set((s) => ({
          presets: [...s.presets.filter((p) => p.id !== preset.id), preset],
          deletedPresets: s.deletedPresets.filter((p) => p.id !== id),
        }));
        get().pushToast('ok', translate(getLang(), 'Restored preset «{name}»', { name: preset.name }));
        return true;
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
        return false;
      }
    },

    dismissDeletedPreset(id) {
      set((s) => ({ deletedPresets: s.deletedPresets.filter((p) => p.id !== id) }));
    },

    async revertTabPreset(id, ban) {
      try {
        const { preset } = await apiRevertPreset(id, ban);
        // Thay TẠI CHỖ theo id (giữ thứ tự danh sách) — preset vừa bị xoá thì nối lại vào cuối.
        set((s) => ({
          presets: s.presets.some((p) => p.id === preset.id)
            ? s.presets.map((p) => (p.id === preset.id ? preset : p))
            : [...s.presets, preset],
        }));
        get().pushToast('ok', translate(getLang(), 'Preset «{name}» is back to version {n}', {
          name: preset.name,
          n: ban,
        }));
        return true;
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
        return false;
      }
    },

    /**
     * Đặt lại MỘT TAB về mặc định gốc của app — không phải "xoá mọi chỉnh sửa".
     *
     * Mặc định lấy từ `TEMPLATE` qua `defaultSectionValues()`, tức CÙNG một bảng mà từng nút
     * reset của từng nhóm đọc. Không có bảng số thứ hai nào ở đây để lệch với nó.
     */
    resetSection(section) {
      const photo = current();
      if (!photo) return;
      const next = applySectionValues(photo.params, section, defaultSectionValues(section));
      /* TAB ĐÃ Ở MẶC ĐỊNH THÌ KHÔNG LÀM GÌ CẢ — không bước undo, không lượt vẽ lại.
         Giao diện đã tắt nút trong trạng thái đó, nên nhánh này không nhìn thấy được; nó tồn tại
         để câu "reset khi mọi thanh đã ở mặc định thì không có gì đổi" đúng theo nghĩa ĐO ĐƯỢC.
         Đo được lần đầu: params trùng từng ký tự mà ngăn xếp undo vẫn dài thêm một mục rỗng —
         một bước Hoàn tác không hoàn tác gì là một bước người dùng bấm mà không hiểu vì sao. */
      if (paramsEqual(next, photo.params)) return;
      /* Chữ r THƯỜNG (17/08): stepLabel của HistoryPanel bắt 'reset ' — 'Reset color' hoa rơi
         xuống humanize() và hiện tiếng Anh dù bản dịch «Đặt lại {group}» nằm sẵn trong từ điển. */
      commitParams(next, `reset ${section}`, new Set<GroupId>(sectionGroupIds(section)));
    },

    async loadPreset(file) {
      const photo = current();
      if (!photo) return;
      try {
        const params = mergeParams(JSON.parse(await file.text()));
        commitParams(params, `preset ${file.name}`, ALL_GROUPS);
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
      }
    },


    /* ── preview ───────────────────────────────────────────────────────────── */

    requestPreview(reason) {
      // LƯỚI AN TOÀN TRUNG TÂM cho canvas. Mọi endpoint engine `imread` từ `path`, mà canvas
      // không có path — nên một lượt `/preview` cho canvas kiểu gì cũng hỏng. Chặn Ở ĐÂY, một
      // chỗ, thay vì bắt từng nơi gọi `requestPreview` phải tự nhớ kiểm: `setParam` (design
      // layer đổi), effect `uncroppedFrame` của App, nút Retry… đều đi qua cửa này.
      const target =
        reason.kind === 'open' ? get().photos[reason.photoId] : (get().photoId ? get().photos[get().photoId!] : undefined);
      if (isCanvas(target)) return;
      scheduler?.request(reason);
    },

    cancelPreview() {
      scheduler?.cancel();
      if (get().previewState.phase !== 'error') set({ previewState: { phase: 'idle' } });
    },

    /**
     * MINT MỘT PHIÊN ENGINE MỚI BẰNG CÁCH ĐỔI KHOÁ CACHE — §4.4.
     *
     * `Session.__init__` chụp tuning MỘT LẦN lúc dựng phiên, và không có endpoint nào xoá phiên.
     * Sau `PUT /tuning`, các phiên đang sống vẫn chạy tuning cũ: người dùng vặn núm, bấm Lưu, và
     * preview không đổi gì — một lỗi im lặng hoàn hảo.
     *
     * Khoá phiên là `(path, max_size)`, nên lật 1600 ↔ 1601 là một phiên hoàn toàn mới. Chênh một
     * pixel trên cạnh dài thì không ai nhìn thấy. Cái giá là một phiên lạnh (640 ms) — chấp nhận
     * được vì lưu tuning là thao tác hiếm.
     *
     * BỎ ĐƯỢC THỦ THUẬT NÀY khi `_tuning_put` gọi `pipeline._SESSIONS.clear()` — xem §9 mục 1.
     */
    invalidateSessions() {
      /* §I-3 (17/08): KHÔNG revoke/null URL đang treo trên stage — làm thế là ảnh đang xem
         biến mất trong lúc chờ phiên lạnh 640ms+ («lưu Control Center là màn hình trắng»).
         Chỉ lật bit chẵn-lẻ; khoá cache phía scheduler có previewNonce nên mọi khung (cả
         before) bị buộc refetch, và _applyBefore/_applyAfter thay-rồi-revoke URL cũ khi
         khung mới VỀ TỚI — ảnh cũ ở lại trên stage đúng tới giây đó. */
      set((s) => ({ previewNonce: s.previewNonce ^ 1 }));
    },

    setViewportPx(longEdgeDevicePx) {
      const want = clampPreviewPx(longEdgeDevicePx);
      const cur = get().previewNonce;
      // Giữ nguyên bit chẵn-lẻ đang có: đổi nó ở đây là vứt phiên engine mà chẳng vì lý do gì.
      const next = want + (cur & 1);
      if (next === cur) return;
      // Ngưỡng chết: cửa sổ nhích vài pixel (kéo mép, hiện thanh cuộn) không đáng vứt cả phiên
      // engine — mỗi phiên lạnh là 1,7–3,4 giây. Chỉ đổi khi lệch đủ nhiều để MẮT thấy.
      if (Math.abs(next - cur) < PREVIEW_PX_STEP) return;
      set({ previewNonce: next });
      get().requestPreview({ kind: 'tuning' });
    },

    /* ── tuning ────────────────────────────────────────────────────────────── */

    async loadTuning() {
      set({ tuningState: 'loading', tuningError: null });
      try {
        const { schema, values } = await apiGetTuning();
        set({
          tuningSchema: schema,
          tuningValues: values,
          tuningDirty: false,
          tuningClamped: [],
          tuningState: 'ready',
        });
      } catch (error) {
        set({
          tuningState: 'error',
          tuningError: error instanceof Error ? error.message : String(error),
        });
      }
    },

    setTuningValue(key, value) {
      set((s) => ({
        tuningValues: { ...(s.tuningValues ?? {}), [key]: value },
        tuningDirty: true,
      }));
    },

    /**
     * BẮT BUỘC nhận lại `values` từ server và KHÔNG giữ giá trị optimistic.
     * `EngineTuning.from_dict` kẹp mọi giá trị vào [lo, hi] và làm tròn `mls_grid` thành int —
     * giữ giá trị mình gửi đi là UI hiện một đằng, engine chạy một nẻo.
     */
    async saveTuning() {
      const sent = get().tuningValues;
      if (!sent) return;
      try {
        const { values } = await apiPutTuning(sent);
        const clamped = Object.keys(values).filter(
          (k) => k in sent && JSON.stringify(values[k]) !== JSON.stringify(sent[k]),
        );
        set({ tuningValues: values, tuningDirty: false, tuningClamped: clamped, tuningError: null });
        get().invalidateSessions();
        get().requestPreview({ kind: 'tuning' });
      } catch (error) {
        set({ tuningError: error instanceof Error ? error.message : String(error) });
      }
    },

    resetTuningKnob(key) {
      const knob = get().tuningSchema?.find((k) => k.key === key);
      if (!knob) return;
      get().setTuningValue(key, knob.default);
    },

    resetAllTuning() {
      const schema = get().tuningSchema;
      if (!schema) return;
      const values: Record<string, number | number[]> = {};
      for (const knob of schema) values[knob.key] = knob.default;
      set({ tuningValues: values, tuningDirty: true });
    },

    setCopyEditsOpen(open) {
      set({ isCopyEditsOpen: open });
    },

    setChinhDongLoat(on) {
      if (get().chinhDongLoat !== on) set({ chinhDongLoat: on });
    },

    lechNhom(path) {
      const s = get();
      if (!s.chinhDongLoat || !s.photoId) return false;
      const mo = s.photos[s.photoId];
      if (!mo) return false;
      /* Mảng «ảnh khác» dựng lại MỘT lần cho mỗi bộ (photos, selectedIds, photoId) — cả trăm thanh
         của một lượt vẽ panel dùng chung, nên bộ đo chỉ so tham chiếu từng ảnh một lần. */
      if (!nhomKhac || nhomKhac.photos !== s.photos || nhomKhac.sel !== s.selectedIds || nhomKhac.pid !== s.photoId) {
        const khac: RetouchParams[] = [];
        for (const id of nhomDongLoat(s.selectedIds, s.photoId).slice(1)) {
          const p = s.photos[id];
          if (p) khac.push(p.params);
        }
        nhomKhac = { photos: s.photos, sel: s.selectedIds, pid: s.photoId, khac };
      }
      const chot = dragBase && dragBase.photoId === mo.id ? dragBase.params : mo.params;
      return doLech(chot, nhomKhac.khac, path);
    },

    setControlCenterOpen(open) {
      set({ isControlCenterOpen: open });
      if (open && get().tuningState === 'idle') void get().loadTuning();
    },

    /* ── export ────────────────────────────────────────────────────────────── */

    setOutputDir(dir) {
      set({ outputDir: dir });
      persistExportPrefs(get());
      const buoisMoi = buoisVoiExportPrefs(get());
      if (buoisMoi) set({ buois: buoisMoi });
    },

    setExportSettings(patch) {
      set((s) => ({ exportSettings: { ...s.exportSettings, ...patch } }));
      persistExportPrefs(get());
      const buoisMoi = buoisVoiExportPrefs(get());
      if (buoisMoi) set({ buois: buoisMoi });
    },

    setExportOpen(open) {
      set({ isExportOpen: open });
    },

    /**
     * `params` ĐI THEO TỪNG ẢNH, `settings` là của cả lô.
     *
     * `render_file(photo, settings)` đọc `photo["params"]`, KHÔNG đọc `settings.params`. Nhét
     * params vào `settings` là xuất ra n ảnh y hệt ảnh gốc mà không một lỗi nào được ném ra — chỗ
     * dễ sai nhất trong toàn bộ API (§5.3).
     */
    async startExport(photoIds) {
      const { photos, exportSettings, outputDir } = get();
      /* CHỐT MỘT JOB MỘT LÚC (17/08): store chỉ giữ MỘT `job` — ⌘E lần hai đè mất theo dõi lô
         đang bay (stopJobTransport() cắt SSE cũ, lô cũ thành vô hình dù engine vẫn ghi file).
         Hộp thoại Xuất đang chạy cũng vậy — hai đường xuất, một cửa chốt. */
      {
        const inFlight = get().job;
        /* `dangChayGallery()` là vế THỨ BA (mục 8, phiên 3), và nó không thừa: hàng đợi retouch
           của engine chỉ có MỘT luồng, nên lô thứ hai XẾP HÀNG — mà giữa hai lô,
           `Jobs._sweep_design` xoá sạch thư mục lớp design. Lô gallery có watermark đang chờ sẽ
           đi tìm những file vừa bị lô trước dọn, và hỏng ở giữa chừng.
           `dangChayAlbum()` là vế THỨ TƯ (24/08), cùng đúng lý do ấy: lô album cũng đi qua
           `POST /jobs` một-luồng, ⌘E giữa lô album là xếp hàng câm sau lưng 30 trang 19,5 MP. */
        if ((inFlight && !isJobTerminal(inFlight.state)) || isDialogExportRunning() || dangChayGallery() || dangChayAlbum()) {
          get().pushToast(
            'warn',
            translate(getLang(), 'An export is already running — wait for it to finish, or cancel it first.'),
          );
          return;
        }
      }
      /* ── RƠI VỀ TẤM ĐANG MỞ (07/08 đêm — «nút export nhanh bên ngoài không hoạt động») ────
         Luật §5.1 (`exportBatchIds` bên App.tsx): đang chọn thì lô chọn, không thì mọi ảnh
         `dirty`. Với một tài liệu canvas/collage SẠCH đang mở, cả hai vế đếm 0 → nút header
         nhận lô rỗng — mà người đang NHÌN một tài liệu bấm XUẤT nghĩa là muốn xuất NÓ. Vá ở
         CỬA NÀY chứ không ở `exportBatchIds`: file App.tsx ngoài phạm vi đợt 2, và mọi đường
         gọi (nút header, ⌘E) đều đổ về đây — Header đếm hiển thị theo CÙNG luật rơi này. */
      const wanted =
        photoIds.length > 0 ? photoIds : get().photoId !== null ? [get().photoId as string] : [];
      const batch = wanted
        .map((id) => photos[id])
        // CANVAS Ở LẠI LÔ TỪ 07/08 (trước đây bị lọc ở đây và «bấm XUẤT không có gì xảy ra»):
        // engine bản mới có mục job `{canvas:{…}}` không path (`canvasJobPayload`), cùng khuôn
        // với mục `collage` của 03/08. Tài liệu nào KHÔNG gửi được — engine cũ thiếu cờ
        // 'canvas'/'collage', collage rỗng, spec canvas hỏng — thì các khối gate trong `try`
        // bên dưới nhấc ra sau, KÈM LỜI; ở cửa này chỉ chặn ảnh đã biết là không đọc được.
        .filter((p): p is Photo => !!p && p.error?.kind !== 'unreadable');
      /* Rơi trong IM LẶNG là lỗi (17/08): badge header đếm đủ mà job thiếu ảnh, người dùng
         đối chiếu hai con số mà không ai nói tại sao. Một câu, một lần, ngay tại cửa. */
      if (wanted.length - batch.length > 0) {
        get().pushToast(
          'warn',
          translate(getLang(), '{n} unreadable photos were left out of this export.', {
            n: wanted.length - batch.length,
          }),
        );
      }
      if (batch.length === 0) {
        /* KHÔNG CÒN RETURN CÂM (07/08 đêm): nút header bấm được mà không một pixel đổi là lỗi
           Đại ca báo nguyên văn. Hai lý do tới được đây, mỗi lý do một câu — người dùng phải
           biết mình cần làm gì tiếp, không phải đoán. */
        get().pushToast(
          'warn',
          wanted.length === 0
            ? translate(getLang(), 'Nothing to export — open a photo, or select photos in the filmstrip.')
            : translate(getLang(), 'Nothing to export — the photos in this batch cannot be read.'),
        );
        return;
      }

      // Đóng băng params + design docs NGAY tại thời điểm bấm Xuất (trước mọi `await`) để các
      // chỉnh sửa phát sinh trong lúc chờ health/dựng lớp không làm lệch bản chụp đã xếp hàng.
      const frozenParams = new Map<string, Record<string, unknown>>(
        batch.map((p) => [p.id, structuredClone(toPlainParams(p.params))]),
      );
      const frozenDocs = structuredClone(useDesignStore.getState().docs);

      stopJobTransport();
      /* Mở một LƯỢT XUẤT mới: từ giây này cú Dừng có chỗ để cắm bia mộ (xem khối `luotXuat`
         ở đầu file). Tăng số lượt cũng là thứ vô hiệu hoá bia mộ của lô trước. */
      luotXuat += 1;
      const luot = luotXuat;
      set({
        job: {
          id: '',
          // `state` trong phản hồi 202 KHÔNG chắc là 'queued' — worker thường giành được job trước
          // khi `job.public()` kịp serialize. Khởi tạo tại đây và để sự kiện `start` ghi đè; đọc
          // `total` từ 202 là một cuộc đua đôi khi thắng đôi khi thua.
          state: 'queued',
          done: 0,
          total: batch.length,
          error: null,
          outputs: [],
          currentPath: null,
          startedAt: Date.now(),
          transport: 'sse',
          cancelling: false,
          frac: 0,
          stage: null,
          queuedIds: batch.map((p) => p.id),
          editedAfterQueueIds: [],
        },
      });

      let id: string;
      try {
        /* ── LỚP DESIGN CHO ĐƯỜNG XUẤT NHANH ──────────────────────────────────────────────
           App có HAI nút xuất: hộp thoại Xuất, và nút Export trên header đi thẳng qua đây.
           Nối design vào đúng một nút là dời cái lỗi "ảnh xuất không có design" sang nút kia
           chứ không chữa nó — nên cả hai gọi CÙNG `buildDesignLayers`.

           `import()` ĐỘNG, không phải import tĩnh ở đầu file: `designRender` mount
           `<DesignOverlay>` mà `DesignOverlay` lại import store này, tức một vòng import tĩnh
           qua ba module. ESM chịu được vòng, nhưng vòng đi qua một `create()` ở thân module
           thì thứ tự khởi tạo quyết định store có tồn tại lúc module kia đọc hay không — một
           quả bom hẹn giờ theo thứ tự bundler. Nhập lúc CHẠY thì mọi module đã sẵn sàng.

           Khác hộp thoại một điểm CÓ CHỦ Ý: đường nhanh không có chỗ nào để hiện callout, nên
           engine chưa có route `/design/layer` thì nó KHÔNG âm thầm xuất bản sạch — nó dừng
           với đúng câu đó trong `job.error`, và người dùng mở hộp thoại Xuất để xử lý. */
        const dr = await import('../lib/designRender');
        /* `size` và `withDesign` sống trên `ExportSettings` của `ExportDialog`; bản sinh đôi
           trong `lib/types.ts` mà store khai kiểu theo thì chưa có hai trường ấy (file đó đang
           có luồng khác sửa sống, không đụng vào trong đợt này). Ép kiểu tại chỗ đọc, và ghi
           lại đây để lượt sau gộp hai định nghĩa làm một. */
        // Từ 22/08 `lib/types.ts` đã khai đủ size/withDesign/fast/nameTemplate/customer (UX-05).
        const tuned = exportSettings;
        const longEdge = dr.EXPORT_LONG_EDGE[tuned.size ?? 'medium'];

        /* ── KHUÔN TÊN FILE TRÊN ĐƯỜNG XUẤT NHANH (H4) ────────────────────────────────────
           Hộp thoại Xuất có thể chưa từng được mở trong phiên này, nên khuôn lấy từ
           `exportSettings` TRƯỚC, rồi mới tới bản đã lưu ở localStorage. Cả hai đường phải ra
           CÙNG một tên file — hai nút xuất mà đặt tên khác nhau là loại lỗi người dùng chỉ phát
           hiện khi đã giao ảnh cho khách.

           `tail === null` nay chỉ DỪNG khi engine đang chạy KHÔNG công bố cờ 'outName' ở
           /health — engine có cờ tự đặt tên theo từng ảnh nên mọi khuôn đều hợp lệ. CÙNG điều
           kiện với hộp thoại Xuất (nó dò `engineFeatures()` lúc mở): hai đường xuất phải cùng
           hành vi, lệch nhau là loại lỗi người dùng chỉ thấy khi đã giao ảnh. Ca bị chặn dừng
           với đúng câu lý do trong `job.error` — đường nhanh không có chỗ hiện callout — và
           người dùng mở hộp thoại Xuất để xử lý. */
        const nameTemplate = tuned.nameTemplate ?? loadLastTemplate() ?? DEFAULT_NAME_TEMPLATE;
        const customer = tuned.customer ?? loadCustomer();
        const batchAt = new Date();
        const tail = templateTail(nameTemplate, { customer, at: batchAt });
        if (tail === null) {
          /* Hỏi TƯƠI `/health` chứ không đọc `get().health`: bản trong store là ảnh chụp lúc
             khởi động app, còn engine có thể vừa được thay bản dưới chân nó. Lỗi kết nối rơi
             về `[]` = coi như engine cũ — rào đóng, thà chặn oan còn hơn gửi một khuôn
             vượt-hậu-tố tới engine đang bỏ qua `outName`. */
          const features = await apiHealth()
            .then((h) => h.features ?? [])
            .catch(() => [] as string[]);
          if (!features.includes('outName')) {
            throw new Error(
              `Khuôn tên file "${nameTemplate}" cần engine đặt tên theo từng ảnh (có {seq}, hoặc không mở đầu bằng {name}) — ` +
                'engine đang chạy là bản cũ chỉ thêm được hậu tố sau tên gốc. Không xuất gì cả; ' +
                'khởi động lại engine bản mới, hoặc mở hộp thoại Xuất để đổi khuôn.',
            );
          }
        }

        /* ── TIFF 16-BIT TRÊN ĐƯỜNG NHANH (22/08, EN-APP) ───────────────────────────────────
           Hộp thoại Xuất chỉ HIỆN lựa chọn TIFF khi engine công bố cờ 'tiff16', nhưng prefs
           đã nhớ 'tiff' từ lần trước có thể gặp engine CŨ dưới chân ở lần ⌘E này (khởi động
           lại engine bản khác, máy khác). Gửi 'tiff' cho engine không biết là nó ghi đuôi lạ
           hoặc hỏng job — nên hỏi /health TƯƠI (cùng lẽ khối 'outName'): thiếu cờ thì RƠI VỀ
           JPG kèm một câu, chứ không chặn cả lô chỉ vì định dạng. */
        let formatGui = exportSettings.format;
        if (formatGui === 'tiff') {
          const features = await apiHealth()
            .then((h) => h.features ?? [])
            .catch(() => [] as string[]);
          if (!features.includes('tiff16')) {
            formatGui = 'jpg';
            get().pushToast(
              'warn',
              translate(getLang(), 'This engine cannot write 16-bit TIFF — exporting as JPEG instead.'),
            );
          }
        }

        /* ── MỨC EXIF TRÊN ĐƯỜNG NHANH (mũi X, 23/08) ──────────────────────────────────────
           Cùng khuôn với khối 'tiff16' ngay trên, và cùng lý do: prefs đã nhớ 'sach' từ lần
           trước có thể gặp một engine CŨ dưới chân ở lần ⌘E này. Engine cũ BỎ QUA trường lạ
           và chép EXIF nguyên văn — tức lô ấy vẫn mang số seri máy trong khi người dùng tin là
           đã gỡ. Thiếu cờ thì RƠI VỀ `copy` kèm MỘT CÂU nói thẳng, chứ không chặn cả lô: cái
           họ cần biết là «lô này chưa sạch», không phải «không xuất được». */
        let exifGui = exportSettings.exifOut ?? 'copy';
        if (exifGui !== 'copy') {
          const features = await apiHealth()
            .then((h) => h.features ?? [])
            .catch(() => [] as string[]);
          if (!features.includes('exifOut')) {
            exifGui = 'copy';
            get().pushToast(
              'warn',
              translate(
                getLang(),
                'This engine build cannot strip camera info — the exported photos still carry the camera model and serial number.',
              ),
            );
          }
        }

        /* ── PHÓNG TO AI TRÊN ĐƯỜNG NHANH (04/09) ──────────────────────────────────────────
           Cùng khuôn hai khối trên. Hai lớp gate, vì chúng trả lời hai câu khác nhau: cờ
           'upscale' nói ENGINE BIẾT LÀM, còn `GET /upscale` nói TRỌNG SỐ CÒN TRÊN ĐĨA — Đại ca
           xoá trọng số trong Trung tâm cấu hình xong bấm ⌘E là rơi đúng vào khe giữa hai câu
           ấy. Thiếu bất kỳ vế nào thì BỎ trường + một câu nói thẳng, không chặn cả lô: người
           dùng cần biết «lô này không phóng to», không phải «không xuất được». */
        let upscaleGui = exportSettings.upscale ?? null;
        if (upscaleGui) {
          const [features, us] = await Promise.all([
            apiHealth().then((h) => h.features ?? []).catch(() => [] as string[]),
            upscaleStatus().catch(() => null),
          ]);
          if (!features.includes('upscale') || !us?.tyLe?.includes(upscaleGui)) {
            upscaleGui = null;
            get().pushToast(
              'warn',
              translate(
                getLang(),
                'AI upscaling is off for this batch — the weights are not on disk. Download them in Config Hub › Retouch.',
              ),
            );
          }
        }

        /* ── LÀM NÉT ĐẦU RA TRÊN ĐƯỜNG NHANH (HM-RT-03) ─────────────────────────────
           Cùng khuôn khối EXIF ở trên: prefs nhớ «Web» có thể gặp engine CŨ dưới chân ở lần ⌘E
           này, và engine cũ bỏ qua trường lạ — lô ra mềm như cũ trong khi người dùng tin là đã
           làm nét. Thiếu cờ thì BỎ trường + một câu nói thẳng, không chặn cả lô. */
        let lamNetGui = exportSettings.lamNetXuat ?? 'tat';
        if (lamNetGui !== 'tat') {
          const features = await apiHealth()
            .then((h) => h.features ?? [])
            .catch(() => [] as string[]);
          if (!features.includes('lamNetXuat')) {
            lamNetGui = 'tat';
            get().pushToast(
              'warn',
              translate(getLang(), 'This engine build cannot sharpen for output — the batch is exported without output sharpening.'),
            );
          }
        }

        /* ── COLLAGE TRONG LÔ (03/08) ─────────────────────────────────────────────────────
           Mỗi collage thành MỘT mục job `{collage:{…}}` không path. Hai cửa nhấc nó ra khỏi lô
           thay vì để nó làm hỏng cả job:
             · payload `null` — chưa ô nào có ảnh: không có gì để dựng, bỏ trong im lặng (cùng
               số phận với canvas thường);
             · engine KHÔNG công bố cờ 'collage' — bản cũ chưa biết mục này, gửi tới là hỏng
               nguyên job; bỏ kèm toast nói rõ vì sao, các ảnh thật vẫn xuất.
           Hỏi `/health` TƯƠI chứ không đọc `get().health` — cùng lẽ với khối 'outName' trên. */
        const collageItems = new Map<string, CollageJobItem>();
        if (batch.some((p) => isCollage(p))) {
          // Câu 16: mặc định dựng ở KHỔ CANVAS; «Chất lượng gốc» (size 'full') mới dựng mỗi
          // ảnh ở khổ gốc rồi ghép — và phóng canvas cho không ô nào bị thu (`collageOutputSize`).
          const quality: 'canvas' | 'full' = (tuned.size ?? 'medium') === 'full' ? 'full' : 'canvas';
          const features = await apiHealth()
            .then((h) => h.features ?? [])
            .catch(() => [] as string[]);
          if (!features.includes('collage')) {
            get().pushToast(
              'warn',
              translate(
                getLang(),
                'This engine build cannot render collages — restart the engine on the current build. The collage was left out of this batch.',
              ),
            );
          } else {
            // Nguồn ảnh cho các ô: chỉ những ảnh các collage TRONG LÔ thật sự trỏ tới —
            // `toPlainParams` cho cả thư viện 300 ảnh là công ném đi.
            const sources: Record<string, CollagePhotoSource | undefined> = {};
            for (const p of batch) {
              if (!isCollage(p) || !p.collage) continue;
              for (const tile of p.collage.tiles) {
                if (!tile.photoId || sources[tile.photoId]) continue;
                const src = photos[tile.photoId];
                if (src && !isCanvas(src)) {
                  sources[tile.photoId] = {
                    path: src.path,
                    params: toPlainParams(src.params),
                    // Khổ FILE GỐC (`meta.width/height` — `scale` mới là hệ số proxy): đây là
                    // số đo duy nhất để biết một ô có đang bị giảm mẫu hay không.
                    srcW: src.meta?.width ?? null,
                    srcH: src.meta?.height ?? null,
                  };
                }
              }
            }
            /* Khổ ảnh gốc còn thiếu thì hỏi engine TRƯỚC khi tính hệ số «Chất lượng gốc» —
               xem `fillMissingSourceSizes`. Đặt ngoài vòng lặp collage để mỗi ảnh chỉ hỏi
               một lần dù nhiều collage cùng dùng nó. */
            if (quality === 'full') {
              await fillMissingSourceSizes(sources, (path) => apiRenderSize(path, {}));
            }
            for (const p of batch) {
              if (!isCollage(p) || !p.collage) continue;
              const item = collageJobPayload(p.collage, sources, quality);
              if (item) collageItems.set(p.id, item);
            }
          }
        }
        /* ── CANVAS TRONG LÔ (07/08) ──────────────────────────────────────────────────────
           Mỗi tài liệu «Tạo mới từ đầu» thành MỘT mục job `{canvas:{w,h,background}}` không
           path — soi gương khối collage ngay trên, hai cửa nhấc nó ra thay vì để nó hỏng job:
             · engine KHÔNG công bố cờ 'canvas' — bản cũ gặp mục không path là hỏng nguyên
               job; bỏ kèm toast nói rõ vì sao, các ảnh thật vẫn xuất;
             · payload `null` — spec thiếu/khổ không ra số (file dự án hỏng): không có gì để
               dựng, cùng số phận im lặng với collage toàn ô rỗng.
           Hỏi `/health` TƯƠI chứ không đọc `get().health` — cùng lẽ với hai khối trên. */
        const canvasItems = new Map<string, CanvasJobPayload>();
        if (batch.some((p) => isCanvas(p) && !isCollage(p))) {
          const features = await apiHealth()
            .then((h) => h.features ?? [])
            .catch(() => [] as string[]);
          if (!features.includes('canvas')) {
            get().pushToast(
              'warn',
              translate(
                getLang(),
                'This engine build cannot render canvas documents yet — restart the engine on the new build. Canvas documents were left out of this batch.',
              ),
            );
          } else {
            for (const p of batch) {
              if (!isCanvas(p) || isCollage(p)) continue;
              const item = canvasJobPayload(p);
              if (item) canvasItems.set(p.id, item);
            }
          }
        }

        // Collage hỏi `collageItems`, canvas thường hỏi `canvasItems` — thứ tự hỏi QUAN TRỌNG:
        // collage cũng là `isCanvas`, hỏi canvas trước là mọi collage rơi nhầm cửa.
        const jobBatch = batch.filter((p) =>
          isCollage(p) ? collageItems.has(p.id) : !isCanvas(p) || canvasItems.has(p.id),
        );
        if (jobBatch.length === 0) {
          // Cả lô chỉ toàn collage/canvas rỗng hoặc không gửi được — dừng với LỜI, đừng gửi
          // một job 0 ảnh. Cùng khoá dịch với hộp thoại Xuất: hai đường một lời.
          throw new Error(
            translate(
              getLang(),
              'Nothing was exported — this batch only had canvases or collages that are still empty, or that this engine build cannot render.',
            ),
          );
        }

        const design = new Map<string, DesignLayerRef>();
        const docs = frozenDocs;
        /* COLLAGE NAY Ở TRONG (03/08 chiều — lỗi Đại ca báo). Trước đây tấm ghép bị loại vì
           `buildDesignLayers` cần `path` để hỏi engine khổ xuất; nay khổ ấy đã BIẾT SẴN —
           `collageItems.get(id).w/h`, chính con số engine dựng canvas — nên truyền qua `size`.
           Sửa Ở CẢ HAI đường xuất trong cùng một nhịp: nối một nút là dời lỗi sang nút kia. */
        const wantDesign =
          tuned.withDesign === false
            ? []
            : jobBatch.filter((p) => docs[p.id]?.layers.some((l) => l.visible));
        if (wantDesign.length > 0) {
          if (!(await designLayerSupported())) {
            throw new Error(
              translate(
                getLang(),
                'This engine build has no design compositing route yet (it was not restarted after the update). Nothing was exported — open the Export dialog to choose: restart the engine, or export without design.',
              ),
            );
          }
          const built = await dr.buildDesignLayers(
            wantDesign.map((p) => {
              const item = collageItems.get(p.id);
              const cv = canvasItems.get(p.id);
              // Khổ BIẾT SẴN: collage lấy khổ đã nhân hệ số «chất lượng gốc»; canvas lấy đúng
              // w×h của spec — engine dựng nền ở CHÍNH khổ đó và `design.load_layer` kiểm tỉ
              // lệ khung ±0.5%, nên lớp design phải cùng khổ chứ không đi đường `/render-size`
              // (canvas không có path để hỏi).
              const size = item
                ? { w: item.w, h: item.h }
                : cv
                  ? { w: cv.canvas.w, h: cv.canvas.h }
                  : null;
              return {
                id: p.id, path: p.path, name: p.name, mp: p.meta?.mp ?? null,
                params: frozenParams.get(p.id) ?? toPlainParams(p.params),
                // Ảnh thường: `undefined` ⇒ đường `/render-size` cũ, không đổi một bit.
                ...(size ? { size } : {}),
              };
            }),
            docs,
            longEdge,
          );
          for (const [pid, ref] of built.refs) design.set(pid, ref);
          for (const s of built.skipped) {
            get().pushToast(
              'warn',
              translate(getLang(), '{name}: {reason} — exported without design', {
                name: s.id.split(/[\/]/).pop() ?? s.id,
                reason: translate(getLang(), s.reason),
              }),
            );
          }
        }

        /* ── CỬA BIA MỘ SỐ 1: CHƯA GỬI GÌ CẢ ────────────────────────────────────────────────
           Người dùng đã bấm Dừng trong lúc ta còn đang hỏi `/health` / dựng lớp design. Không
           một byte nào tới engine, nên đường huỷ ĐÚNG là: không gửi nữa. Ném ra để đi chung
           đường thoát với mọi ca dừng-trước-khi-có-job bên dưới — nhưng ca này KHÔNG phải lỗi,
           nên `catch` đọc lại bia mộ và ghi 'cancelled' thay vì 'failed'. */
        if (huyLuotXuat === luot) throw new Error('__DA_HUY__');

        const created = await apiCreateJob(
          jobBatch.map((p, index) => {
            // Tên mong muốn cho TỪNG ảnh — engine đọc từ 02/08 (H4) và công bố cờ 'outName'
            // ở /health. Khuôn vượt-hậu-tố chỉ đi tới được đây SAU khi cờ đó đã được kiểm ở
            // khối trên; engine cũ (không cờ) vẫn bị `templateTail` chặn như trước.
            // Collage/canvas không có path — stem lấy từ TÊN, không phải từ một path rỗng.
            const outName = renderTemplate(nameTemplate, {
              stem: isCollage(p) ? p.name || 'Collage' : isCanvas(p) ? p.name || 'Canvas' : stemOf(p.path),
              customer,
              at: batchAt,
              index,
            });
            const item = collageItems.get(p.id);
            const cv = canvasItems.get(p.id);
            const ref = design.get(p.id);
            // Mục collage: NGUYÊN payload từ `collageJobPayload` + outName, KHÔNG kèm path/params
            // — đường engine rẽ theo trường `collage`, một path rỗng đi kèm chỉ để imread('') nổ.
            // `design` NGANG HÀNG với `collage` (không nằm trong): `_design_stage` đọc
            // `photo["design"]` ở mức phần tử job, và `_render_collage_file` gọi nó sau khi canvas
            // đã dựng — cùng bước cuối, cùng luật «sau mọi thứ» của ảnh đơn.
            if (item) return { ...item.payload, outName, ...(ref ? { design: ref } : {}) };
            // Mục canvas: cùng cả ba luật trên với collage — payload nguyên, không path/params,
            // `design`/`outName` ngang hàng với `canvas`.
            if (cv) return { ...cv, outName, ...(ref ? { design: ref } : {}) };
            return {
              path: p.path,
              params: frozenParams.get(p.id) ?? toPlainParams(p.params),
              outName,
              ...(ref ? { design: ref } : {}),
            };
          }),
          {
            ...(outputDir ? { outputDir } : {}),
            // Đuôi DẪN XUẤT từ khuôn, không phải ô người dùng gõ — xem khối khuôn tên ở trên.
            // KHÔNG BAO GIỜ suffix rỗng: một engine cũ bỏ qua `outName` sẽ dựng tên bằng chính
            // suffix này — rỗng là file xuất TRÙNG TÊN GỐC, và outputDir trỏ vào chính thư mục
            // ảnh là ĐÈ ẢNH GỐC. `_retouched` là lưới đỡ cho ca khuôn vượt-hậu-tố.
            suffix: tail ?? '_retouched',
            format: formatGui,
            quality: exportSettings.quality,
            // EN-APP 22/08: chỉ gửi khi người dùng ép hẳn một bên; vắng = engine tự chọn
            // theo quality. Engine cũ bỏ qua trường lạ nên không cần gate.
            ...(formatGui === 'jpg' && exportSettings.jpegChroma
              ? { jpegChroma: exportSettings.jpegChroma }
              : {}),
            // Mũi X: chỉ gửi khi KHÁC `copy` — vắng trường = hành vi cũ, payload trùng byte.
            ...(exifGui !== 'copy' ? { exifOut: exifGui } : {}),
            // 04/09: phóng to AI trên đường ⌘E. Chỉ gửi khi engine CÓ CỜ và có tỉ lệ — engine
            // cũ bỏ qua trường lạ và giao ảnh khổ cũ TRONG IM LẶNG, đúng loại nói dối mà khối
            // `exifGui` ngay trên tồn tại để chặn. Thiếu cờ thì bỏ trường + một câu nói thẳng.
            ...(upscaleGui ? { upscale: upscaleGui } : {}),
            // HM-RT-03: chỉ gửi khi khác `tat` — vắng trường = hành vi cũ, payload trùng byte.
            ...(lamNetGui !== 'tat' ? { lamNetXuat: lamNetGui } : {}),
            design: design.size > 0,
            ...(longEdge !== null ? { maxLongEdge: longEdge } : {}),
            // CHÉP CÙNG DÒNG với hộp thoại Xuất — hai nút xuất phải cho CÙNG một file.
            // `?? true`: từ 03/08 «Nhanh» BẬT mặc định cho khổ có đích (lệnh Đại ca «export
            // nhanh như Lightroom» thay mặc-định-TẮT của 02/08 — Lightroom cũng xử lý thẳng ở
            // khổ xuất). Khổ gốc (`longEdge === null`) vẫn luôn đi đường đầy đủ.
            ...(longEdge !== null && (tuned.fast ?? true) ? { fastResize: true } : {}),
            // HM-KT-05: engine giữ sổ lô bền — app/engine chết giữa lô thì mở lại CHẠY TIẾP được.
            soLo: true,
          },
        );
        id = created.id;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        /* CA DỪNG THEO Ý NGƯỜI DÙNG, không phải ca hỏng: cửa bia mộ số 1 ở trên ném ra đây.
           Trạng thái CUỐI là 'cancelled', im lặng — người vừa bấm Dừng không cần một toast đỏ
           kể lại việc họ vừa làm. Không có gì để dọn bên engine: chưa gửi job nào. */
        if (huyLuotXuat === luot) {
          set((s) => ({
            job: s.job ? { ...s.job, state: 'cancelled', cancelling: false, currentPath: null } : null,
          }));
          return;
        }
        set((s) => ({
          job: s.job ? { ...s.job, state: 'failed', error: reason } : null,
        }));
        /* TOAST KÈM job.error, không thay nó (07/08 đêm): lỗi ném TRƯỚC khi job tồn tại —
           gate khuôn tên, gate design, lô toàn canvas rỗng, POST hỏng — trước đây chỉ nằm
           trong `job.error`, mà hộp thoại Xuất thì ĐÓNG trên đường ⌘E: chip đỏ ở header là
           thứ duy nhất vẽ nó và đủ nhỏ để không ai thấy. Toast là kênh nói NGAY; chip đỏ giữ
           nguyên vai «đọc lại đầy đủ + bấm để tắt». */
        get().pushToast('error', reason);
        return;
      }

      get().theoDoiLoXuat(id, luot);
    },

    /* THEO DÕI MỘT LÔ ĐÃ CÓ ID — tách khỏi `startExport` (HM-KT-05) để lô CHẠY TIẾP đi
       ĐÚNG một đường đồng hồ/SSE/toast với ⌘E: hai bản của cơ chế thoát kẹt là hai bản sẽ lệch.
       Thân dưới đây nguyên văn phần đuôi cũ của `startExport`. */
    theoDoiLoXuat(id, luot) {
      set((s) => ({ job: s.job ? { ...s.job, id } : s.job }));
      // Hàng đợi export chạy trên ảnh 44.8 MP. Để preview tranh CPU với nó là cả hai cùng chậm.
      get().cancelPreview();

      const patch = (fn: (job: StoreExportJob) => StoreExportJob): void =>
        set((s) => (s.job && s.job.id === id ? { job: fn(s.job) } : s));

      /**
       * TOAST «ảnh bị bỏ qua» — MỘT lần cho một job, dù tin đến từ SSE hay poll (hai vai cùng
       * chạy, xem `reconcile`, và một cái tin nói hai lần là người dùng đếm ra hai lô hỏng).
       * Chi tiết từng ảnh là việc của callout trong hộp thoại Xuất (đợt sau); toast chỉ nói con
       * số để cú ⌘E không im lặng nuốt ảnh.
       */
      let finishTold = false;
      const toastSkipped = (): void => {
        if (finishTold) return;
        const job = get().job;
        if (!job || job.id !== id) return;
        finishTold = true;
        /* Lô ⌘E chạy KHÔNG hộp thoại — XONG cũng phải có lời (17/08), không chỉ khi có ảnh bị
           bỏ. Một lần cho một job, dù tin đến từ SSE hay poll (hai vai cùng chạy).

           NÓI RA THƯ MỤC + NÚT «MỞ THƯ MỤC» (RT-11, 22/08): đường ⌘E không có hộp thoại, nên
           trước đây «Đã xuất 12 ảnh» là câu duy nhất — rơi vào Desktop hay Album A thì người
           dùng tự đi tìm. Thư mục lấy từ ĐƯỜNG DẪN FILE ENGINE TRẢ VỀ, không phải `outputDir`
           của store: null ở store là engine tự chọn ~/Desktop, chỉ file ghi thật mới nói đúng.
           Nút mở Finder qua `POST /reveal` như hộp thoại; engine cũ không có route thì chép
           đường dẫn vào clipboard — nút không bao giờ chết câm. */
        const lastOut = job.outputs.length > 0 ? job.outputs[job.outputs.length - 1]!.output : null;
        const folder = lastOut ? dirName(lastOut) : null;
        const action = folder
          ? {
              label: 'Open folder',
              onClick: () => {
                void apiRevealPath(folder).catch(() => {
                  void navigator.clipboard?.writeText(folder);
                  get().pushToast('ok', translate(getLang(), 'Path copied to clipboard.'));
                });
              },
            }
          : undefined;
        const where = folder ? baseName(folder) : '';
        /* REL 27/08 — chống ghi-đè chéo lô: engine đổi tên « (2)» khi thư mục ra đã có file
           trùng tên (xem `_dat_cho_xuat`). Phải NÓI RA ở đây: người dùng đi tìm «ANH.jpg»
           trong khi file thật tên «ANH (2).jpg» là một biến thể của lỗi «Blank canvas» —
           export báo xong mà không thấy ảnh mình chờ. */
        const soDoiTen = job.outputs.filter((o) => (o.nameDeDup ?? 0) > 1).length;
        /* 05/09 (mục 1.5): câu chính CHỈ nói kết quả; «đổi tên» và «bị bỏ qua» xuống DÒNG PHỤ
           của toast (`detail`), nối bằng « · » khi có cả hai. Trước, ba mệnh đề nối « — » trên
           cùng một cỡ chữ làm cái toast thành một đoạn văn ba dòng. Chữ ngắn hơn hẳn bản cũ
           vì đây là dòng đọc lướt — bản đầy đủ («…không file nào bị đè», tên từng file) vẫn ở
           hộp thoại Xuất, nơi người dùng đứng nhìn cả lô. */
        const chiTiet = [
          job.skipped?.length
            ? translate(getLang(), '{n} skipped', { n: job.skipped.length })
            : '',
          soDoiTen > 0
            ? translate(getLang(), '{n} renamed “ (2)” — same name was already in the folder', { n: soDoiTen })
            : '',
        ].filter(Boolean).join(' · ');
        const detail = chiTiet || undefined;
        if (job.skipped?.length) {
          get().pushToast(
            'warn',
            folder
              ? translate(getLang(), 'Exported {done}/{total} photos → {dir}', {
                  done: job.outputs.length,
                  total: job.total,
                  dir: where,
                })
              : translate(getLang(), 'Exported {done}/{total} photos', {
                  done: job.outputs.length,
                  total: job.total,
                }),
            { action, detail },
          );
        } else {
          get().pushToast(
            'ok',
            job.outputs.length === 1
              ? translate(getLang(), 'Exported 1 photo to «{dir}»', { dir: where })
              : translate(getLang(), 'Exported {n} photos to «{dir}»', { n: job.outputs.length, dir: where }),
            { action, detail },
          );
        }
      };

      const onEvent = (event: JobEvent): void => {
        switch (event.type) {
          case 'start':
            patch((job) => ({ ...job, state: 'running', total: event.total }));
            break;
          case 'progress':
            // `phase:"start"` KHÔNG mang `done`/`total` — đọc `e.done` ở nhánh này là `undefined`
            // và thanh tiến độ nhảy về 0. Ảnh mới bắt đầu thì frac/stage của ảnh trước hết nghĩa.
            if (event.phase === 'start')
              patch((job) => ({ ...job, currentPath: event.path, frac: 0, stage: null }));
            else if (event.phase === 'tick')
              // Tick chỉ nói về ẢNH ĐANG CHẠY — tuyệt đối không đụng `done`/`outputs`: khung
              // này không mang `done`, rơi vào nhánh dưới là `done + 1` bốn lần mỗi giây.
              patch((job) => ({ ...job, frac: event.frac ?? job.frac, stage: event.stage ?? job.stage }));
            else
              patch((job) => ({
                ...job,
                done: event.done ?? job.done + 1,
                outputs: event.output ? [...job.outputs, event.output] : job.outputs,
                // `done`/`skipped` = ảnh này đã XONG phần của nó — frac quay về 0 chờ ảnh kế.
                frac: 0,
                stage: null,
                ...(event.phase === 'skipped' && event.skipped
                  ? { skipped: [...(job.skipped ?? []), event.skipped] }
                  : {}),
              }));
            break;
          case 'done':
            patch((job) => ({
              ...job,
              state: event.state,
              error: event.error,
              ...(event.skipped?.length ? { skipped: event.skipped } : {}),
            }));
            if (event.state === 'done') toastSkipped();
            stopJobTransport();
            break;
        }
      };

      /**
       * ĐỐI CHIẾU VỚI ENGINE — MỘT đồng hồ, HAI vai. Bản sao của cơ chế trong `ExportDialog`
       * (xem chú thích dài ở `startPolling` bên đó), cố ý giống hệt: hai nút xuất mà thoát hiểm
       * khác nhau là loại lỗi chỉ lộ ra ở đúng cái nút người dùng đang bấm.
       *
       * `job.events` là một `queue.Queue` và handler lấy ra bằng `get()` — đọc một lần là mất,
       * nên mở lại luồng sau khi đứt KHÔNG lấy lại được sự kiện đã rơi. `GET /jobs/{id}` thì
       * dựng lại được toàn bộ thanh tiến độ từ trạng thái thật.
       *
       * VAI CANH CHỪNG chạy ngay từ đầu, song song với luồng sự kiện (lỗi 03/08: khung `done`
       * không tới, mà engine cũng không đóng socket, nên nhánh «luồng hết → poll» không bao giờ
       * chạy — kẹt vĩnh viễn). VAI DỰ PHÒNG chỉ khác ở cái nhãn `transport: 'poll'`.
       */
      /**
       * THOÁT KẸT «EXPORTING» (07/08 — lỗi tái hiện được: engine chết giữa lô mà UI chờ vĩnh
       * viễn, vì mọi lần poll trượt đều bị nuốt không đếm). MỘT lần trượt vẫn không giết job —
       * triết lý cũ giữ nguyên, engine đang nghiền một tấm 45 MP thì poll lỡ nhịp là chuyện
       * thường. Cái mới là TRƯỢT LIÊN TIẾP có sổ: đủ `POLL_MISS_LIMIT` lần (poll mỗi giây, tức
       * ~5 giây không một câu trả lời nào) thì job phải được đưa về trạng thái cuối để người
       * dùng thoát ra — job phía engine có thể vẫn sống, và câu lỗi phải nói đúng điều đó chứ
       * không được nói «job hỏng».
       */
      const POLL_MISS_LIMIT = 5;
      let pollMisses = 0;
      //: `unreachable` XÁC NHẬN TƯƠI trong chuỗi trượt hiện tại (dò ở lần trượt đầu) — nhãn
      //: `healthState` nằm sẵn trong store có thể ôi từ một đợt lỗi cũ, không được tin thẳng.
      let offlineTuoi = false;
      const failLostContact = (): void => {
        stopJobTransport();
        patch((job) =>
          isJobTerminal(job.state)
            ? job
            : {
                ...job,
                state: 'failed',
                currentPath: null,
                error: translate(
                  getLang(),
                  'Lost contact with the engine — the job may still be running. Check the engine, then try again.',
                ),
              },
        );
      };

      const reconcile = (transport: 'sse' | 'poll'): void => {
        if (transport === 'poll') patch((job) => ({ ...job, transport: 'poll' }));
        if (jobPoll !== null) return;
        /* ── VAI CANH CHỪNG: GIÃN, KHÔNG NGỦ (§A-13, 12/09) ────────────────────────────────────────
           Nhịp 15 s lúc cửa sổ bị che. KHÔNG được để nó ngủ hẳn như các đồng hồ chỉ-để-vẽ: đây là vòng
           duy nhất biết lô đã xong / đã hỏng / engine đã khởi động lại, và một lô vẫn đang ghi file
           suốt lúc Boss ⌘Tab sang app khác. Đóng băng nó là đóng băng đúng vai canh chừng — nguy hiểm
           hơn hẳn cái nó chữa.
           SỐ TIẾT KIỆM: một lô 400 ảnh chạy 30 phút sau lưng cửa sổ bị che tiêu 1 800 lượt hỏi engine +
           1 800 lượt `set()` store ở bản cũ; nhịp 15 s đưa nó về 120 — không một điểm ảnh nào của cả
           1 800 lượt kia được vẽ ra.
           SỔ TRƯỢT KHÔNG PHẢI SỬA, và đây là chỗ dễ sai nhất nên nói thẳng: `POLL_MISS_LIMIT` đếm theo
           LẦN, nên ở nhịp 15 s nó thành «75 giây không một câu trả lời» thay vì 5 giây. Lệch ấy đi về
           phía AN TOÀN — `failLostContact()` là cửa THOÁT KẸT cho người đang nhìn màn hình, mà lúc bị
           che thì không có ai nhìn. Cửa sổ hiện lại là `moNhip` hỏi engine NGAY trong cùng nhịp, nên
           phán quyết về trong ~5 giây như cũ. Siết nó theo thời gian sẽ bắn `failLostContact` OAN giữa
           một lô đang chạy ngon — đúng bẫy «chữa xong một NỬA còn tệ hơn chưa chữa». */
        jobPoll = moNhip(() => {
          void apiSyncJob(id)
            .then((j) => {
              pollMisses = 0; // engine vừa trả lời — chuỗi trượt cũ không còn nghĩa gì
              offlineTuoi = false;
              if (j === null) {
                /* Engine không còn biết job này — hàng đợi sống trong RAM của nó, nên đây là
                   câu «engine đã khởi động lại», một CÂU TRẢ LỜI chứ không phải lỗi mạng. Đưa
                   về trạng thái cuối để `dismissJob` mở ra; file đã ghi vẫn nằm trên đĩa. */
                stopJobTransport();
                patch((job) =>
                  isJobTerminal(job.state)
                    ? job
                    : {
                        ...job,
                        state: 'failed',
                        currentPath: null,
                        error: translate(
                          getLang(),
                          'The engine no longer knows about this job — it was most likely restarted. Whatever had already been written is still on disk.',
                        ),
                      },
                );
                return;
              }
              patch((job) => ({
                ...job,
                state: j.state,
                done: j.done,
                total: j.total || job.total,
                error: j.error,
                outputs: j.outputs,
                ...(j.skipped?.length ? { skipped: j.skipped } : {}),
                ...(isJobTerminal(j.state) ? { currentPath: null } : {}),
                /* `job.public()` KHÔNG mang frac — poll để nó ĐỨNG YÊN ở khung tick cuối, chỉ
                   reset khi `done` nhích: (done mới + 0) ≥ (done cũ + frac ≤ 1) nên thanh không
                   bao giờ lùi, còn giữ frac cũ qua một ảnh mới là thanh vượt quá phần đã xong. */
                ...(j.done !== job.done || isJobTerminal(j.state) ? { frac: 0, stage: null } : {}),
              }));
              if (j.state === 'done') toastSkipped();
              if (isJobTerminal(j.state)) stopJobTransport();
            })
            .catch(() => {
              /* Một lần trượt chưa phải lý do để bỏ job — nhưng phải VÀO SỔ, xem khối trên. */
              pollMisses += 1;
              if (pollMisses === 1) {
                /* Dò `/health` TƯƠI cho CHUỖI TRƯỢT NÀY — không tin nhãn `healthState` cũ:
                   nó có thể còn 'unreachable' ôi từ một đợt preview lỗi trước đó và thả người
                   dùng ra sớm oan (cùng lệ với `engineOfflineRef` reset-mỗi-vòng bên hộp
                   thoại Xuất). Kết quả về muộn cũng chỉ làm nhịp sau chính xác hơn. */
                offlineTuoi = false;
                void get()
                  .checkHealth()
                  .then(() => {
                    offlineTuoi = get().healthState === 'unreachable';
                  });
              }
              if (pollMisses >= POLL_MISS_LIMIT || (pollMisses > 1 && offlineTuoi))
                failLostContact();
            });
        }, { msHien: 1000, msChe: 15_000 });
      };

      jobStream = new AbortController();
      // Canh chừng chạy NGAY: hàng rào «engine kết thúc ⇒ UI kết thúc» không được phép phụ thuộc
      // vào việc khung `done` có tới nơi hay không.
      reconcile('sse');
      void streamJobEvents(id, onEvent, jobStream.signal)
        .then(() => {
          // Luồng đóng bình thường sau khung `done`. Nếu job chưa kết thúc thì nó đứt giữa chừng.
          const job = get().job;
          if (job && job.id === id && !isJobTerminal(job.state)) reconcile('poll');
        })
        .catch(() => reconcile('poll'));

      /* ── CỬA BIA MỘ SỐ 2: ĐÃ GỬI RỒI ────────────────────────────────────────────────────
         Cú Dừng rơi vào đúng khoảnh `await apiCreateJob` — job ĐÃ tồn tại bên engine, nên
         đường huỷ đúng là đường huỷ thường, giờ mới có `id` để đi. Đặt Ở ĐÂY chứ không ngay
         sau khi `id` về: `cancelExport` cho một job engine nhận (`cancelled:true`) trông cậy
         vào khung `done` của SSE để chốt trạng thái cuối, mà lúc đó luồng SSE chưa mắc — huỷ
         sớm hai dòng là treo màn «ĐANG DỪNG…» vĩnh viễn, đúng cái bệnh đang chữa mặc áo khác. */
      if (huyLuotXuat === luot) void get().cancelExport();
    },

    async chayTiepLoXuat(id, conLai) {
      /* Cùng cửa chốt MỘT LÔ MỘT LÚC với `startExport` — hàng đợi retouch một luồng, và lô thứ hai
         xếp hàng sau lưng lô gallery/album là để `_sweep_design` dọn mất lớp của nó. */
      const inFlight = get().job;
      if ((inFlight && !isJobTerminal(inFlight.state)) || isDialogExportRunning() || dangChayGallery() || dangChayAlbum()) {
        get().pushToast(
          'warn',
          translate(getLang(), 'An export is already running — wait for it to finish, or cancel it first.'),
        );
        return false;
      }
      stopJobTransport();
      luotXuat += 1;
      const luot = luotXuat;
      set({
        job: {
          id: '',
          state: 'queued',
          done: 0,
          total: conLai,
          error: null,
          outputs: [],
          currentPath: null,
          startedAt: Date.now(),
          transport: 'sse',
          cancelling: false,
          frac: 0,
          stage: null,
        },
      });
      let moi: Awaited<ReturnType<typeof apiChayTiepLoXuat>>;
      try {
        moi = await apiChayTiepLoXuat(id);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        set((s) => ({ job: s.job ? { ...s.job, state: 'failed', error: reason } : null }));
        get().pushToast('error', reason);
        return false;
      }
      if (moi.id === null) {
        // Engine đếm lại theo luật chạy tiếp và thấy mọi ảnh đã xong — không có gì để theo dõi.
        set({ job: null });
        get().pushToast('ok', translate(getLang(), 'Every photo of that export was already written.'));
        return false;
      }
      set((s) => ({ job: s.job ? { ...s.job, total: moi.total || s.job.total } : s.job }));
      get().theoDoiLoXuat(moi.id, luot);
      /* Cú Dừng rơi vào khoảnh chờ POST — cùng cửa bia mộ số 2 của `startExport` (nằm cuối
         `theoDoiLoXuat`), ở đây chỉ cần ghi nhận cú huỷ về sớm. */
      return true;
    },

    dismissJob() {
      const job = get().job;
      if (!job) return;
      if (!isJobTerminal(job.state)) return; // đang chạy: không được bỏ
      stopJobTransport();
      set({ job: null });
    },

    /**
     * NÚT HUỶ KHÔNG BAO GIỜ ĐƯỢC LÀ NÚT CHẾT — cùng luật, cùng lời với `ExportDialog.stop()`.
     *
     * `DELETE /jobs/{id}` trả `{cancelled:false}` khi engine thấy job ĐÃ kết thúc. Bản cũ bỏ qua
     * con số ấy, nên ca 03/08 (engine xong, UI còn tưởng đang chạy) biến thành một nút bấm không
     * làm gì cả. Nay `false` là tín hiệu để ĐỒNG BỘ LẠI, và mọi ngả đều dẫn tới trạng thái cuối.
     */
    async cancelExport() {
      const job = get().job;
      if (!job) return;
      /* ── CÚ HUỶ VỀ SỚM: CHƯA CÓ id ───────────────────────────────────────────────────────
         Bản cũ `return` ở đúng chỗ này, và đó là bug: `startExport` giữ `id: ''` suốt khoảnh
         dựng lớp design + tối đa 3 lượt `/health`, nên với một lô lớn cú bấm Dừng biến mất
         không dấu vết trong khi engine sắp nhận trọn lô. Nay CẮM BIA MỘ và để `startExport`
         chốt ở hai cửa của nó — xem khối `luotXuat` ở đầu file (§N6 của luật).
         Job đã kết thúc thì không có gì để huỷ: giữ nguyên hành vi im lặng cũ. */
      if (isJobTerminal(job.state)) return;
      if (!job.id) {
        huyLuotXuat = luotXuat;
        // Nói NGAY trên màn hình, không đợi `startExport` đi hết khúc chậm của nó.
        set((s) => ({ job: s.job ? { ...s.job, cancelling: true } : null }));
        return;
      }
      const id = job.id;
      // Worker chỉ kiểm cờ huỷ GIỮA HAI ẢNH, nên ảnh đang chạy vẫn ghi xong. Nói rõ điều đó ở UI.
      set((s) => ({ job: s.job ? { ...s.job, cancelling: true } : null }));
      let accepted = false;
      try {
        accepted = (await apiCancelJob(id)).cancelled;
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
      }
      if (accepted) return;      // worker sẽ dừng sau ảnh đang chạy và tự phát khung `done`
      const patch = (fn: (j: StoreExportJob) => StoreExportJob): void =>
        set((s) => (s.job && s.job.id === id ? { job: fn(s.job) } : s));
      try {
        const fresh = await apiSyncJob(id);
        if (fresh === null) {
          // Engine không còn job này (đã khởi động lại). Người dùng vừa bấm Huỷ — "đã huỷ" là
          // câu đúng nhất nói được, và quan trọng hơn: nó là một trạng thái CUỐI.
          stopJobTransport();
          patch((j) => ({ ...j, state: 'cancelled', cancelling: false, currentPath: null }));
          return;
        }
        patch((j) => ({
          ...j,
          state: fresh.state,
          done: fresh.done,
          total: fresh.total || j.total,
          error: fresh.error,
          outputs: fresh.outputs,
          // Giữ luôn danh sách bỏ-qua nếu job kịp kết thúc trước cú Huỷ — callout đợt sau đọc nó.
          ...(fresh.skipped?.length ? { skipped: fresh.skipped } : {}),
          cancelling: false,
          ...(isJobTerminal(fresh.state) ? { currentPath: null } : {}),
        }));
        if (isJobTerminal(fresh.state)) stopJobTransport();
      } catch {
        // Không hỏi được engine: vẫn phải thả người dùng ra khỏi màn hình đang-chạy, kèm lý do.
        stopJobTransport();
        patch((j) =>
          isJobTerminal(j.state)
            ? j
            : {
                ...j,
                state: 'failed',
                cancelling: false,
                currentPath: null,
                error: translate(
                  getLang(),
                  'Could not reach the engine to confirm the cancel. Anything already written was left on disk.',
                ),
              },
        );
      }
    },

    /* ── toast ─────────────────────────────────────────────────────────────── */

    pushToast(tone, text, opts) {
      const id = nextId();
      set((s) => ({
        toasts: [
          ...s.toasts,
          {
            id,
            tone,
            text,
            ...(opts?.action ? { action: opts.action } : {}),
            ...(opts?.detail ? { detail: opts.detail } : {}),
          },
        ],
      }));
      // Lỗi DÍNH theo mặc định — xem chú thích ở chữ ký trong RetouchActions.
      const sticky = opts?.sticky ?? tone === 'error';
      if (!sticky) setTimeout(() => get().dismissToast(id), 6000);
      return id;
    },

    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    /* ── nội bộ (bộ điều phối preview) ─────────────────────────────────────── */

    _setPreviewState(next) {
      // idle → idle là không đổi gì: dùng chung một hằng để tham chiếu giữ nguyên và không ai vẽ lại.
      const prev = get().previewState;
      if (next.phase === 'idle' && prev.phase === 'idle') return;
      set({ previewState: next.phase === 'idle' ? PREVIEW_IDLE : next });
    },

    _setPreviewRefining(on) {
      if (get().previewRefining !== on) set({ previewRefining: on });
    },

    /**
     * Kết quả của `/preview { params: {} }` — ảnh GỐC ở độ phân giải proxy.
     *
     * Revoke URL cũ SAU khi `set`, không phải trước: revoke trước là `<img>` mất `src` giữa chừng
     * và stage chớp trắng một khung hình.
     */
    _applyBefore(photoId, url, meta, faces, ms, cropSig) {
      const photo = get().photos[photoId];
      if (!photo) {
        URL.revokeObjectURL(url);
        return;
      }
      const previousBefore = photo.beforeUrl;
      // Khi params là mặc định, `afterUrl` trỏ CÙNG một objectURL với `beforeUrl`. Thay cái này
      // thì phải kéo theo cái kia, nếu không thì cái cũ không còn ai revoke được nữa.
      const aliased = photo.afterUrl !== null && photo.afterUrl === previousBefore;
      set((s) => ({
        photos: {
          ...s.photos,
          [photoId]: {
            ...s.photos[photoId],
            beforeUrl: url,
            beforeCropSig: cropSig,
            afterUrl: aliased ? url : s.photos[photoId].afterUrl,
            meta,
            faces,
            lastRenderMs: ms,
            error: faces === 0 ? { kind: 'no-face' } : null,
          },
        },
      }));
      if (previousBefore && previousBefore !== url) URL.revokeObjectURL(previousBefore);
    },

    /** Kết quả của `/preview { params }`. Đây là hàm chạy nhiều nhất trong cả app. */
    _applyAfter(photoId, url, faces, ms, settle = false) {
      const photo = get().photos[photoId];
      if (!photo) {
        URL.revokeObjectURL(url);
        if (settle) get()._setPreviewState(PREVIEW_IDLE);
        return;
      }
      const previousAfter = photo.afterUrl;
      set((s) => ({
        ...(settle && s.previewState.phase !== 'idle' ? { previewState: PREVIEW_IDLE } : null),
        photos: {
          ...s.photos,
          [photoId]: {
            ...s.photos[photoId],
            afterUrl: url,
            faces,
            lastRenderMs: ms,
            // RỬA CỜ LỖI, y như `_applyBefore` ngay trên. Một khung hình vừa về tay là BẰNG
            // CHỨNG rằng file đọc được và engine còn sống — hai điều duy nhất mà `unreadable`
            // và `timeout` khẳng định. Giữ lại cờ cũ ở đây là lỗi ĐO ĐƯỢC, không phải lý
            // thuyết: một lượt `/preview` quá hạn 8 giây bật `photo.error = timeout`, rồi
            // hàng chục lượt render THÀNH CÔNG sau đó không xoá nổi nó — ô ảnh nhỏ trong dải
            // phim đỏ suốt phiên, qua cả việc sang ảnh khác rồi quay lại, dù ảnh vẫn mở
            // được và vẫn chỉnh được. Chỉ một lượt `before` mới rửa được, mà `before` thì
            // hiếm khi chạy lại.
            error: faces === 0 ? { kind: 'no-face' } : null,
          },
        },
      }));
      // Không revoke khi nó đang là `beforeUrl` — hai trường trỏ chung một blob ở trường hợp
      // params mặc định, và `<img src=before>` vẫn đang dùng.
      if (previousAfter && previousAfter !== url && previousAfter !== photo.beforeUrl) {
        URL.revokeObjectURL(previousAfter);
      }
    },

    _setPhotoError(photoId, error) {
      set((s) => {
        const photo = s.photos[photoId];
        if (!photo) return s;
        return { photos: { ...s.photos, [photoId]: { ...photo, error } } };
      });
    },

    _noteMatte(path, status) {
      set((s) => {
        if (status === null) {
          if (!(path in s.matteResults)) return s;
          const next = { ...s.matteResults };
          delete next[path];
          return { matteResults: next };
        }
        return { matteResults: { ...s.matteResults, [path]: status } };
      });
    },

    _applyAnalysis(photoId, analysis) {
      set((s) => {
        const photo = s.photos[photoId];
        if (!photo) return s;
        return { photos: { ...s.photos, [photoId]: { ...photo, analysis } } };
      });
    },
  };
});

/* ================================================================================================
 * SELECTOR
 *
 * Hàm thuần lấy state làm đối số, dùng như `useStore(selectCanUndo)`. Để ở đây thay vì rải trong
 * component, vì "ảnh nào hiện trên dải phim" và "ảnh nào được đếm" phải có đúng một câu trả lời.
 * ============================================================================================== */

/**
 * MỘT NGUỒN THỨ TỰ DUY NHẤT CHO DẢI PHIM (lệnh 03/08) — áp `stripFilter` rồi `stripSort` lên
 * `photoIds`. Dải phim thấp, panel lưới mở rộng, và phím `,`/`.` (selectPhotoBy) cùng đọc hàm
 * này; ba bản sao của phép lọc là ba dịp cho ba kết quả.
 *
 * HÀM THUẦN, KHÔNG PHẢI HOOK — và trả về MẢNG MỚI mỗi lần gọi, nên nó chịu chung lời nguyền của
 * `photoHistorySteps` ngay dưới: đưa thẳng vào `useStore(visiblePhotoIds)` là snapshot không bao
 * giờ bằng chính nó và React lặp render vô tận. Gọi nó trong thân component với state đã đăng ký
 * (App đang làm vậy qua `useShallow`), hoặc trong `useMemo`.
 *
 * Nhận `Pick<…>` thay vì cả `RetouchState`: `<App>` đăng ký store qua `useShallow` có ĐỤC LỖ
 * (bỏ `pan`/`isExportOpen`/`exportSettings`), nên một chữ ký đòi trọn `RetouchState` là App
 * không gọi được dù nó thừa dữ liệu. Khai đúng năm khoá cần cũng là lời hứa hàm này không lén
 * đọc thêm gì.
 *
 * Chi tiết đã chốt:
 *   · sort ỔN ĐỊNH — hai phần tử "bằng nhau" giữ nguyên thứ tự NẠP (tie-break bằng chỉ số trong
 *     `photoIds`, không phó mặc cho engine sort của trình duyệt);
 *   · `'added'` không sort gì cả: xuôi trả THẲNG mảng đã lọc (filter 'all' + 'added' xuôi trả
 *     luôn tham chiếu `photoIds` — đường mặc định không tốn một phép sao chép nào);
 *   · `'name'` so `localeCompare` trên tên file; `'rating'` so số; chiều đảo chỉ lật khoá chính,
 *     KHÔNG lật tie-break — đảo chiều sao không được xáo chỗ đám ảnh cùng sao.
 */
export function visiblePhotoIds(
  s: Pick<RetouchState, 'photoIds' | 'photos' | 'stripFilter' | 'stripSort' | 'stripSortDesc'>,
): string[] {
  const ids =
    s.stripFilter === 'all'
      ? s.photoIds
      : s.photoIds.filter((id) => {
          const photo = s.photos[id];
          if (!photo) return false;
          /* Ba nhánh cull (UX-11) đọc ĐÚNG MỘT trường `cull` — không có phép «và/hoặc» nào giữa
             chúng, vì ba trạng thái loại trừ nhau theo kiểu (xem `CullFlag`). */
          if (s.stripFilter === 'unset') return photo.cull === 'none';
          if (s.stripFilter === 'pick') return photo.cull === 'pick';
          if (s.stripFilter === 'reject') return photo.cull === 'reject';
          if (s.stripFilter === 'rated') return photo.rating >= 1; // 'rated' = có ÍT NHẤT 1 sao
          // HM-AI-04 — «Gợi ý xem lại»: tấm có ít nhất một cờ gợi ý (định nghĩa ở `coGoiY`).
          if (s.stripFilter === 'goiY') return coGoiY(photo.goiY);
          return photo.dirty; // 'edited' — cùng định nghĩa với lô export, xem StripFilter
        });
  if (s.stripSort === 'added') {
    return s.stripSortDesc ? [...ids].reverse() : ids;
  }
  /* Chỉ số nạp làm tie-break. Bảng tra một lần thay vì `indexOf` trong comparator — sort một lô
     300 ảnh với indexOf là O(n²·log n) cho mỗi lượt render của App. */
  const loadOrder = new Map(s.photoIds.map((id, i) => [id, i]));
  const dir = s.stripSortDesc ? -1 : 1;
  return [...ids].sort((a, b) => {
    const pa = s.photos[a];
    const pb = s.photos[b];
    const cmp =
      s.stripSort === 'name'
        ? (pa?.name ?? '').localeCompare(pb?.name ?? '')
        : (pa?.rating ?? 0) - (pb?.rating ?? 0);
    if (cmp !== 0) return cmp * dir;
    return (loadOrder.get(a) ?? 0) - (loadOrder.get(b) ?? 0);
  });
}

/**
 * SỐ ĐẾM CHO THANH CHIP LỌC (UX-11) — sáu con số, một lượt duyệt.
 *
 * ĐÂY LÀ MỘT NHÀ MÁY SELECTOR CÓ NHỚ, cùng khuôn (và cùng lý do) với `makeFilmstripSelector`
 * trong `lib/filmstripList.ts`: zustand so kết quả selector bằng THAM CHIẾU, nên một selector
 * trả `{ all, unset, … }` dựng tại chỗ là một object mới mỗi lần chạy ⇒ render vô hạn, đúng lỗi
 * React #185 mà `check:selectors` sinh ra để canh. Ở đây object CŨ được trả lại nguyên khi sáu
 * con số không đổi, nên thanh chip đứng im suốt lúc kéo thanh trượt (`s.photos` đổi tham chiếu
 * mỗi khung preview, nhưng không con số nào trong đây phụ thuộc vào params trừ `edited`).
 *
 * Mỗi nơi dùng phải gọi `makeCullCounts()` một lần cho riêng mình (`React.useState(makeCullCounts)`)
 * — một bộ nhớ dùng chung giữa hai cây là hai cây tranh nhau ghi vào một biến `prev`.
 */
export interface CullCounts {
  all: number;
  unset: number;
  pick: number;
  reject: number;
  edited: number;
  rated: number;
  /** HM-AI-04 — số tấm CÓ gợi ý xem lại (`coGoiY`). */
  goiY: number;
  /** HM-AI-04 — số tấm ĐÃ chấm (có `goiY`, kể cả rỗng cờ). 0 ⇒ popover giấu bộ lọc «Gợi ý». */
  daCham: number;
}

export function makeCullCounts(): (s: RetouchState) => CullCounts {
  let prev: CullCounts = { all: 0, unset: 0, pick: 0, reject: 0, edited: 0, rated: 0, goiY: 0, daCham: 0 };
  return (s) => {
    const next: CullCounts = { all: 0, unset: 0, pick: 0, reject: 0, edited: 0, rated: 0, goiY: 0, daCham: 0 };
    for (const id of s.photoIds) {
      const p = s.photos[id];
      if (!p) continue;
      next.all += 1;
      if (p.cull === 'pick') next.pick += 1;
      else if (p.cull === 'reject') next.reject += 1;
      else next.unset += 1;
      if (p.dirty) next.edited += 1;
      if (p.rating >= 1) next.rated += 1;
      if (p.goiY) next.daCham += 1;
      if (coGoiY(p.goiY)) next.goiY += 1;
    }
    if (
      prev.all === next.all &&
      prev.unset === next.unset &&
      prev.pick === next.pick &&
      prev.reject === next.reject &&
      prev.edited === next.edited &&
      prev.rated === next.rated &&
      prev.goiY === next.goiY &&
      prev.daCham === next.daCham
    ) {
      return prev;
    }
    prev = next;
    return next;
  };
}

/** Số ảnh mang cờ `flag` trong một lô id — dùng cho ô đếm «chỉ ảnh GIỮ» của hộp Xuất. */
export function countCull(
  photos: Record<string, Photo>,
  ids: readonly string[],
  flag: CullFlag,
): number {
  let n = 0;
  for (const id of ids) if (photos[id]?.cull === flag) n += 1;
  return n;
}

/**
 * Các bước lịch sử CỦA ẢNH ĐANG MỞ, kèm chỉ số THẬT trong `history` — bảng lịch sử (I6) đọc cái
 * này.
 *
 * Vì sao phải trả kèm chỉ số thật: ngăn xếp là MỘT dãy chung cho cả phiên (mỗi mục mang
 * `photoId` riêng), còn bảng thì chỉ được hiện bước của ảnh đang mở — hiện cả bước của tấm khác
 * là một danh sách không ai đọc được. Lọc xong thì vị trí trong mảng đã lọc KHÔNG còn là chỉ số
 * `jumpToHistory` cần; trả cặp (index, entry) là cách duy nhất để cú bấm không nhảy nhầm bước.
 *
 * VÌ SAO NÓ NHẬN HAI THAM SỐ THAY VÌ NHẬN `RetouchState` NHƯ MỌI SELECTOR KHÁC Ở ĐÂY — đây là
 * một lỗi đã sờ được, không phải một sở thích: viết nó thành `useStore(selectPhotoHistory)` thì
 * mỗi lượt gọi trả về một MẢNG MỚI, và zustand v5 chạy trên `useSyncExternalStore` nên React so
 * snapshot bằng `Object.is` → snapshot không bao giờ bằng chính nó → vòng render vô tận. Đo
 * được nguyên văn trong console: *"The result of getSnapshot should be cached to avoid an
 * infinite loop"*, và màn hình đen sạch. Mọi selector khác trong file này an toàn vì chúng trả
 * về giá trị nguyên thuỷ hoặc một tham chiếu có sẵn trong state.
 *
 * Cách dùng đúng: đăng ký hai trường ỔN ĐỊNH (`history`, `photoId`) rồi gọi hàm này trong
 * `React.useMemo` — xem `HistoryPanel`.
 */
export function photoHistorySteps(
  history: readonly HistoryEntry[],
  photoId: string | null,
): { index: number; entry: HistoryEntry }[] {
  if (!photoId) return [];
  const out: { index: number; entry: HistoryEntry }[] = [];
  for (let i = 0; i < history.length; i += 1) {
    if (entryTouches(history[i], photoId)) out.push({ index: i, entry: history[i] });
  }
  return out;
}

/**
 * VÒNG HỎI /health CỦA STORE (RT-05, 22/08) — MỘT nguồn sự thật về engine cho cả Retouch.
 *
 * Trước: `store.healthState` được `checkHealth()` ghi nhưng không ai đọc; Header tự chạy vòng hỏi
 * riêng (`useLiveHealth`) nên chip V2.0 đỏ lên theo nhịp của nó, còn khung xem, bộ điều phối
 * preview và banner engine-down không ai biết gì. Nay <App> bật vòng này và truyền
 * `health`/`healthState` xuống Header; bộ điều phối gọi `checkHealth()` ngay khi một lượt
 * `/preview` không gọi được → mọi nơi đỏ cùng một nhịp.
 *
 * 30/08 (mũi PIN): vòng riêng của Header đã bị GỠ HẲN — nó chết từ lâu mà không ai nhận ra, vì
 * cả bốn chỗ dựng `<Header>` đều truyền prop. Đây nay là vòng hỏi `/health` DUY NHẤT của app.
 *
 * Nhịp dẫn xuất từ trạng thái: ok → 30 s, còn lại → 2 s (đang hỏng thì phải thấy engine dậy sớm).
 * Trả về hàm dừng; gọi lại trong khi đang chạy thì chỉ có một vòng (đếm người dùng).
 */
let healthWatchers = 0;
let healthTimer: ReturnType<typeof setTimeout> | null = null;
/** Đang có một lượt hỏi bay trên đường — chặn hai chuỗi chạy song song khi cửa sổ hiện/ẩn liên tục. */
let healthDangHoi = false;
/** `Date.now()` của lượt hỏi gần nhất — sàn chống dội cho cú "vừa hiện lại thì hỏi ngay". */
let healthLanCuoi = 0;

/**
 * VÒNG HỎI NGỦ KHI CỬA SỔ BỊ CHE (mũi PIN, 30/08).
 *
 * ĐO ĐƯỢC TRƯỚC KHI SỬA (`scripts/retouch/do-pin.ts`, cửa sổ rảnh 4 giây):
 *
 *     màn                                    nhịp/4s
 *     retouch · CỬA SỔ BỊ CHE                   0 *   (nhịp 30 s — cửa sổ 4 s không bắt kịp)
 *     retouch · ENGINE CHẾT                     2
 *     retouch · ENGINE CHẾT + CỬA SỔ BỊ CHE     2     ← che cửa sổ KHÔNG tiết kiệm được gì
 *
 * Dòng cuối là cả vấn đề: người dùng chuyển sang app khác, màn hình SKY Engine bị che hoàn toàn,
 * và app vẫn gõ cửa engine **ba mươi lần mỗi phút** — mỗi lần một request HTTP, một lượt
 * `JSON.parse`, một lượt store nghĩ. Không một điểm ảnh nào của kết quả ấy được vẽ ra: cái chip
 * duy nhất hiển thị nó đang nằm sau cửa sổ Chrome.
 *
 * WKWebView trên macOS KHÔNG dừng `setTimeout` khi cửa sổ bị che (nó chỉ ghìm nhịp ở vài ca), nên
 * chuyện này phải do app tự lo. `visibilitychange` là cửa đúng: WebKit đặt `document.hidden` khi
 * cửa sổ bị thu nhỏ hoặc bị che khuất hoàn toàn — chính là lúc câu trả lời không có chỗ hiển thị.
 *
 * VÀ NÓ KHÔNG ĐƯỢC LÀM UX TỆ ĐI, nên: vừa hiện lại là hỏi NGAY (không đợi hết nhịp 30 s), có sàn
 * chống dội 2 giây cho ai gạt qua gạt lại. Người dùng quay về app luôn thấy một câu trả lời tươi
 * hơn bản cũ, chứ không cũ hơn.
 */
function healthBiChe(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function healthHenNhip(): void {
  if (healthWatchers === 0 || healthTimer !== null || healthBiChe()) return;
  const delay = useStore.getState().healthState === 'ok' ? 30_000 : 2_000;
  healthTimer = setTimeout(() => {
    healthTimer = null;
    healthHoiNgay();
  }, delay);
}

function healthHoiNgay(): void {
  if (healthWatchers === 0 || healthDangHoi) return;
  healthDangHoi = true;
  healthLanCuoi = Date.now();
  void useStore
    .getState()
    .checkHealth()
    .finally(() => {
      healthDangHoi = false;
      healthHenNhip();
    });
}

/** Sàn chống dội cho cú "vừa hiện lại": gạt cửa sổ qua lại không được thành một tràng request. */
const HEALTH_SAN_MS = 2_000;

function healthDoiHien(): void {
  if (healthWatchers === 0) return;
  if (healthBiChe()) {
    // NGỦ: huỷ cái hẹn đang treo. Không cần nhớ gì — `healthHenNhip` dựng lại nó lúc hiện lại.
    if (healthTimer !== null) {
      clearTimeout(healthTimer);
      healthTimer = null;
    }
    return;
  }
  if (Date.now() - healthLanCuoi >= HEALTH_SAN_MS) healthHoiNgay();
  else healthHenNhip();
}

export function startHealthWatch(): () => void {
  healthWatchers += 1;
  if (healthWatchers === 1) {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', healthDoiHien);
    }
    healthHenNhip();
  }
  return () => {
    healthWatchers = Math.max(0, healthWatchers - 1);
    if (healthWatchers === 0) {
      if (healthTimer !== null) {
        clearTimeout(healthTimer);
        healthTimer = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', healthDoiHien);
      }
    }
  };
}

export function selectCanUndo(s: RetouchState): boolean {
  return s.historyIndex > 0;
}

export function selectCanRedo(s: RetouchState): boolean {
  return s.historyIndex >= 0 && s.historyIndex < s.history.length - 1;
}

/* ================================================================================================
 * TỰ LƯU PHIÊN RETOUCH (18/08) — ghi `retouch-session.json` mỗi khi việc đổi, khôi phục lúc mở app
 * ==============================================================================================
 * Đứng NGOÀI store (khuôn `initCutSettings` của `cut/host.ts`): subscribe + debounce là hạ tầng,
 * không phải action ai gọi được. Guard module-level để StrictMode mount effect hai lần không
 * subscribe đôi / khôi phục đôi.
 */

/** Debounce ghi. Chậm hơn 300 ms của thiết lập Cut vì mỗi lần dựng doc là stringify cả lô ảnh. */
const RETOUCH_SAVE_DEBOUNCE_MS = 800;

let retouchPersistInited = false;
let retouchSaveTimer: number | null = null;
/** Chuỗi doc ĐÃ ghi lần trước — `photos` đổi tham chiếu mỗi khung `/preview` nhưng nội dung đáng
 *  lưu thường không; thiếu phép so này là SSD ăn cả MB mỗi nhịp debounce suốt lúc kéo slider. */
let retouchLastWritten: string | null = null;
/**
 * Người dùng vừa CHỦ ĐỘNG XOÁ (removePhoto / removeSelectedPhotos / removeAllPhotos) và cú xoá
 * đó chưa được lượt ghi nào xử lý. Đây là cờ DO CHÍNH ACTION XOÁ ĐẶT, không suy từ trạng thái —
 * bài học audit 20/08: bản trước suy «dirty» từ «photoIds đổi tham chiếu», nên THÊM việc mới
 * (addPhotos, Blank Canvas) trong lúc engine chưa dậy cũng bật cờ, và vì thư viện lúc đó chưa
 * kịp khôi phục nên doc dựng ra rỗng → nhánh clear chạy oan: `retouch-session.json` 300 ảnh của
 * hôm qua bị xoá vĩnh viễn chỉ vì người dùng kéo ảnh vào sớm vài giây. Chỉ hành động xoá thật
 * mới được phép nói «thư viện trống là do tôi». Cờ design cùng khuôn, cho `designSessionPersist`.
 */
let retouchDeliberateClear = false;
let designDeliberateClear = false;
/**
 * TRƯỜNG LẠ của phiên vừa khôi phục (HM-KT-04) — khoá mà bản này không biết (của một bản cài mới
 * hơn dùng chung thư mục phiên), đắp lại ở mỗi lượt ghi theo `path`. Ở ngoài store: không UI nào
 * đọc, không undo nào chụp. Bỏ khi người dùng chủ động xoá sạch thư viện.
 */
let truongLaPhienRetouch: TruongLaPhienRetouch | undefined;

/** Ba action xoá gọi hàm này — một cú xoá là tin cho CẢ HAI mạch tự-lưu (ảnh gỡ đi kéo theo
 *  doc thiết kế của nó qua `dropDocs`/`clearAll`, nên phía design cũng phải biết). */
function noteDeliberateRemoval(): void {
  retouchDeliberateClear = true;
  designDeliberateClear = true;
}

/** `designSessionPersist` tiêu thụ cờ design: đọc MỘT lần rồi tự hạ, để một cú xoá cũ không
 *  sống dai sang các lượt ghi sau (mỗi lượt ghi phải tự quyết bằng cú xoá của chính nhịp đó). */
export function consumeDesignDeliberateClear(): boolean {
  const value = designDeliberateClear;
  designDeliberateClear = false;
  return value;
}
/** Phiên trên đĩa đã bị người dùng chủ động xoá (removeAll) — bản khôi phục đang chờ phải huỷ. */
let retouchSessionCleared = false;
/** Ghi nối đuôi, không chồng: hai lần invoke song song có thể đáp xuống đĩa sai thứ tự. */
let retouchWriteChain: Promise<void> = Promise.resolve();

function scheduleRetouchSave(): void {
  if (retouchSaveTimer !== null) window.clearTimeout(retouchSaveTimer);
  retouchSaveTimer = window.setTimeout(() => {
    retouchSaveTimer = null;
    retouchWriteChain = retouchWriteChain.then(writeRetouchSessionNow);
  }, RETOUCH_SAVE_DEBOUNCE_MS);
}

/**
 * NỘI DUNG ĐÁNG LƯU của thư viện có đổi giữa hai bản ghi store không — nhìn ĐÚNG năm trường mà
 * `buildRetouchSessionDoc` đọc từ mỗi ảnh (path · params · rating · cull · buoiId), so bằng
 * tham chiếu/giá trị (mũi P, 28/08).
 *
 * VÌ SAO PHẢI CÓ: `photos` đổi THAM CHIẾU ở mọi khung `/preview`, mọi thumbnail, mọi lượt
 * analyze/matte — còn nội dung đáng lưu thì không. Bản cũ chỉ chặn được ở tầng CHỮ KÝ, tức mỗi
 * nhịp debounce sau một khung hiển thị vẫn dựng + `JSON.stringify` TRỌN doc (~5,6 KB/ảnh — thư
 * viện 300 ảnh ≈ 1,7 MB) trên main thread, chỉ để so rồi vứt. Đo bằng gate `check:phien` PH-01:
 * 12 khung hiển thị → 1 lượt build+serialize trước khi sửa, 0 sau. Vòng so ở đây là O(số ảnh)
 * phép so tham chiếu — rẻ hơn một lượt stringify cùng thư viện nhiều bậc.
 *
 * `params` so THAM CHIẾU là đủ: mọi đường ghi params (putParams, applyHistory, restoreSession,
 * preset, paste, reset…) đều tạo object mới; còn các trường hiển thị (afterUrl/beforeUrl/thumbUrl/
 * meta/faces/analysis/error/dirty…) đổi bao nhiêu cũng không lọt — chúng không nằm trong năm
 * trường được so. Ảnh THÊM/BỚT đi đường `photoIds` đổi tham chiếu, người gọi đã canh riêng.
 */
function retouchNoiDungDoi(
  truoc: Record<string, Photo>,
  sau: Record<string, Photo>,
  ids: readonly string[],
): boolean {
  for (const id of ids) {
    const a = truoc[id];
    const b = sau[id];
    if (a === b) continue;
    if (!a || !b) return true;
    if (a.params !== b.params || a.rating !== b.rating || a.cull !== b.cull || a.buoiId !== b.buoiId || a.path !== b.path ||
        a.snapshots !== b.snapshots || a.luatExif !== b.luatExif) {
      return true;
    }
  }
  return false;
}

async function writeRetouchSessionNow(): Promise<void> {
  const doc = buildRetouchSessionDoc(useStore.getState(), truongLaPhienRetouch);
  /* Tiêu thụ cờ xoá NGAY ĐẦU, bất kể rẽ nhánh nào: một cú xoá không làm trống thư viện (gỡ 1
     trong 5 ảnh) đi đường ghi thường và cờ phải hạ theo — để nó lửng lơ là một trạng thái trống
     VỀ SAU (vốn không do xoá) mượn được cú xoá cũ mà wipe oan. */
  const deliberate = retouchDeliberateClear;
  retouchDeliberateClear = false;
  if (doc.photos.length === 0) {
    /* Thư viện trống. CHỈ xoá bản lưu khi trống là kết quả của một HÀNH ĐỘNG XOÁ chủ động —
       «clear là xoá luôn bản lưu», đúng nghĩa đen. Mọi đường khác dẫn tới doc rỗng (mở app chờ
       engine dậy mà đã addPhotos/Blank Canvas — ảnh chưa khôi phục, canvas thì không serialize
       vào doc này) tuyệt đối KHÔNG được đụng file: phiên hôm qua vẫn nằm đó chờ được dựng lại. */
    if (deliberate) {
      retouchSessionCleared = true;
      retouchLastWritten = '';
      truongLaPhienRetouch = undefined;
      await clearSessionFile(RETOUCH_SESSION_FILE);
    }
    return;
  }
  const signature = JSON.stringify(doc);
  if (signature === retouchLastWritten) return;
  // `savedAt` đắp vào LÚC GHI chứ không nằm trong doc — nằm trong là chữ ký đổi mỗi lần dựng
  // và phép so phía trên thành vô dụng. Đắp bằng GHÉP vào chuỗi chữ ký sẵn có chứ không
  // stringify trọn doc lần hai — xem `dapSavedAt` (mũi P: một lượt ghi = MỘT lượt serialize).
  const ok = await saveSessionFile(
    RETOUCH_SESSION_FILE,
    dapSavedAt(signature, new Date().toISOString()),
  );
  if (ok) {
    retouchSessionCleared = false;
    retouchLastWritten = signature;
  }
}

/**
 * TRẦN CHỜ ENGINE (12/09) — `true` = engine đã dậy, `false` = HẾT TRẦN.
 *
 * VÌ SAO PHẢI CÓ TRẦN, VÀ VÌ SAO LỜI BIỆN HỘ CŨ CHỈ ĐÚNG MỘT NỬA. Bản cũ chỉ subscribe và chờ,
 * không `setTimeout`, không đường thoát; chú thích tại chỗ biện hộ «engine không dậy thì promise
 * treo — đúng ý: không có gì để khôi phục vào một app không chạy được». Vế ấy ĐÚNG cho ẢNH
 * Retouch. Nhưng cái promise này không chỉ gác đường ĐỌC, nó gác luôn đường GHI của hai thứ
 * KHÔNG đụng engine một byte:
 *
 *   `restoreRetouchSession()` treo ⇒ `.finally(markRetouchRestored)` không bao giờ chạy ⇒
 *   `retouchRestoreDone` không bao giờ resolve ⇒ `buoiChupPersist.ts` kẹt ở `await` ngay TRƯỚC
 *   `daNap = true`, mà `scheduleSave()` mở đầu bằng `if (!daNap) return;`.
 *
 * Tức: engine Python không dậy (đúng ca mà SH-12 và nút «Khởi động lại engine» sinh ra để chữa,
 * nên nó đã xảy ra thật) + có file phiên cũ ⇒ Boss quay sang làm Fast Cut / Download cả buổi,
 * mở thanh Buổi chụp, đổi trạng thái buổi, thêm buổi mới; màn hình hiện đủ, không một dòng lỗi.
 * Đóng app, mở lại: sạch trơn. Cổng ghi sổ buổi chụp CHƯA BAO GIỜ mở. Cùng đường với phiên
 * Thiết kế (`designSessionPersist.ts` cũng chờ chốt ấy) — vẽ trong webview, không cần engine.
 *
 * TRẦN 35 GIÂY, và con số ấy có lý do hai đầu. Đầu dưới là `READY_TIMEOUT` 30 s của Rust (khối ⚠️
 * ngay dưới — bản đầu đặt 20 s, ngắn hơn Rust, và báo «engine offline» oan trên máy chậm).
 * Đầu kia, mỗi giây trần thêm là một giây cổng ghi sổ buổi chụp còn
 * đóng và mọi sửa đổi trong khoảng ấy sẽ bị `napBuoiChup(doc)` đè bằng nội dung file; nên KHÔNG
 * nới nó ra cho «chắc ăn».
 *
 * HẾT TRẦN THÌ KHÔNG resolve-rồi-đi-tiếp: người gọi phải BỎ lượt dựng ảnh (đó là cả lý do cái
 * chờ này tồn tại — `loadThumbs` dán `unreadable` OAN cả lô khi engine chết), nhưng vẫn phải
 * chạy tiếp xuống `.finally` để mở chốt cho hai người đang đợi. File phiên trên đĩa còn nguyên
 * cho lần mở sau, đúng như bản cũ hứa.
 */
/* ⚠️ TRẦN NÀY PHẢI LỚN HƠN `READY_TIMEOUT` CỦA RUST — sửa 12/09, và đây là một bài học đắt.
   `app/src-tauri/src/lib.rs` khai `READY_TIMEOUT = 30 s`, và chú thích ngay trên nó nói nguyên
   văn vì sao: «A shorter timeout would report a working engine as broken on the slowest machine
   in the studio, which is the machine most likely to be running an export overnight.»
   Bản đầu của mũi này đặt 20 s — NGẮN HƠN — nên trên chính cái máy chậm ấy, phía TS bỏ cuộc
   trong khi engine vẫn đang khởi động đúng luật, và nói «engine offline». Tức là mở lại ĐÚNG con
   bug 20/08 mà Rust đã bịt, chỉ là từ phía bên kia.
   35 s = 30 s của Rust + 5 s biên cho vòng IPC và một nhịp vẽ. Ai muốn hạ nó thì phải hạ
   `READY_TIMEOUT` TRƯỚC. Cổng `check:chotphien` so hai con số này mỗi lượt. */
const TRAN_CHO_ENGINE_MS = 35_000;

function whenEngineReady(tranMs = TRAN_CHO_ENGINE_MS): Promise<boolean> {
  const ready = (state: HealthState) => state === 'ok' || state === 'degraded';
  if (ready(useStore.getState().healthState)) return Promise.resolve(true);
  return new Promise((resolve) => {
    /* Dọn CẢ HAI đầu ở mỗi đường ra: một `subscribe` sống sót là một tay nghe store vĩnh viễn,
       một `setTimeout` sống sót là một cái hẹn treo mà PIN-01 đếm được. */
    let xong = false;
    const dong = (kq: boolean) => {
      if (xong) return;
      xong = true;
      unsubscribe();
      window.clearTimeout(hen);
      resolve(kq);
    };
    const hen = window.setTimeout(() => dong(false), tranMs);
    const unsubscribe = useStore.subscribe((state) => {
      if (ready(state.healthState)) dong(true);
    });
  });
}

/**
 * CHỐT THỨ TỰ KHÔI PHỤC (20/08) — resolve khi lượt khôi phục Retouch đã xong, dù thành hay bại.
 *
 * VÌ SAO PHẢI CÓ: `restoreSession` tự bỏ qua khi `photoIds.length > 0`. Phiên thiết kế mà dựng
 * canvas TRƯỚC thì thư viện «đã có việc mới» và 300 ảnh của phiên trước KHÔNG BAO GIỜ về — một
 * lỗi im lặng tuyệt đối, không exception, chỉ là thiếu ảnh. Và tile collage trỏ `photoId` là
 * đường dẫn ảnh thường, nên ảnh cũng phải có mặt trước thì ô mới không rỗng.
 *
 * Không bao giờ reject: người chờ chỉ cần biết «tới lượt tôi rồi».
 */
let markRetouchRestored: () => void = () => {};
export const retouchRestoreDone: Promise<void> = new Promise<void>((resolve) => {
  markRetouchRestored = resolve;
});

async function restoreRetouchSession(): Promise<void> {
  // Đọc file NGAY (trước khi chờ engine): nội dung nằm an toàn trong RAM, kể cả khi một nhịp
  // tự-lưu nào đó đụng vào file trong lúc chờ.
  /* ĐỌC KHÔNG ĐƯỢC ≠ CHƯA CÓ (12/09): file CÓ trên đĩa mà đọc không nổi phải nói ra, không thì
     Boss thấy trống trơn và kết luận mất việc trong khi JSON vẫn nằm nguyên đó. */
  const { text, loi } = await docFilePhien(RETOUCH_SESSION_FILE);
  if (loi) {
    useStore.getState().pushToast(
      'warn',
      translate(getLang(), 'Could not restore the last session: {error}', { error: loi }),
    );
    return;
  }
  if (!text) return; // chưa có phiên / bản web — bỏ qua êm, không một tiếng động

  let doc: RetouchSessionDoc;
  let tuDuPhong = false;
  try {
    doc = parseRetouchSessionDoc(text);
  } catch (error) {
    /* BẢN MỚI HƠN (HM-KT-04): cất nguyên văn sang một tên riêng TRƯỚC khi nhịp tự-lưu kịp đè
       tên chính, rồi mới nói — cùng luật với phiên Fast Cut (`restoreCutSession`). */
    if (error instanceof LoiDocPhien && error.banMoiHon !== undefined) {
      const tenCat = `retouch-session-ban-v${error.banMoiHon}.json`;
      const duongCat = await catBanSaoPhien(tenCat, text);
      useStore.getState().pushToast(
        'warn',
        translate(getLang(), 'The last Retouch session was saved by a newer version of the app (format {version}). This version did not open it and will not overwrite it - it was kept at {path}.', {
          version: error.banMoiHon,
          path: duongCat ?? tenCat,
        }),
      );
      return;
    }
    // File hỏng (JSON cụt vì sập giữa lần ghi, sửa tay…): ngã sang bản dự phòng `.prev` (một thế hệ
    // trước, HM-KT-04); dự phòng cũng hỏng thì = «không có phiên» + MỘT câu toast — tuyệt đối
    // không màn trắng. Câu lỗi đã dịch sẵn từ parse.
    const duPhong = await docBanDuPhong(RETOUCH_SESSION_FILE);
    let docDuPhong: RetouchSessionDoc | null = null;
    if (duPhong) {
      try {
        docDuPhong = parseRetouchSessionDoc(duPhong);
      } catch {
        docDuPhong = null;
      }
    }
    if (!docDuPhong) {
      useStore.getState().pushToast(
        'warn',
        translate(getLang(), 'Could not restore the last session: {error}', {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return;
    }
    doc = docDuPhong;
    tuDuPhong = true;
  }
  if (doc.photos.length === 0) return;

  if (!(await whenEngineReady())) {
    /* HẾT TRẦN — NÓI RA. Bản cũ im lặng tuyệt đối ở đây (promise treo), và im lặng ấy là cái
       đắt nhất: Boss không biết phiên cũ chưa về, cũng không biết sổ buổi chụp đang không được
       ghi. Hai khoá i18n đã có sẵn, không đẻ khoá mới. */
    useStore.getState().pushToast(
      'warn',
      translate(getLang(), 'Could not restore the last session: {error}', {
        error: translate(getLang(), 'engine offline'),
      }),
    );
    return;
  }
  // Người dùng vừa removeAll trong lúc chờ engine — họ đã nói «bỏ», không dựng lại nữa.
  if (retouchSessionCleared) return;
  const thuVienTrong = useStore.getState().photoIds.length === 0 && !useStore.getState().photoId;
  useStore.getState().restoreSession(doc); // tự bỏ qua nếu thư viện đã có việc mới
  if (thuVienTrong) {
    // Túi trường lạ đi theo đúng phiên VỪA dựng lại — phiên bị bỏ qua thì túi của nó cũng bỏ.
    truongLaPhienRetouch = doc.truongLa;
    if (tuDuPhong) {
      useStore.getState().pushToast(
        'warn',
        translate(getLang(), 'The last session file was damaged - restored the copy saved just before it. The last few seconds of work may be missing.'),
      );
    }
  }
}

/**
 * Gọi MỘT lần từ effect mount của `App` (sau khi `usePreviewScheduler` đã đứng — `restoreSession`
 * có thể `selectPhoto`, và selectPhoto cần scheduler để xin `/preview`).
 */
export function initRetouchSessionPersistence(): void {
  if (retouchPersistInited || !canPersistSessions()) return;
  retouchPersistInited = true;

  useStore.subscribe((state, previous) => {
    const libraryChanged = state.photos !== previous.photos || state.photoIds !== previous.photoIds;
    if (
      !libraryChanged &&
      state.photoId === previous.photoId &&
      state.selectedIds === previous.selectedIds &&
      state.section === previous.section
    ) {
      return;
    }
    /* KHUNG HIỂN THỊ KHÔNG PHẢI VIỆC ĐỂ LƯU (mũi P, 28/08): chỉ `photos` đổi tham chiếu mà cả
       năm trường đáng lưu của mọi ảnh còn nguyên (khung /preview về, thumbnail về, analyze về…)
       thì KHÔNG hẹn lượt ghi nào — bản cũ để lọt tới tận writeRetouchSessionNow và trả một lượt
       build + stringify trọn thư viện mỗi nhịp debounce chỉ để so chữ ký rồi vứt. */
    if (
      state.photoIds === previous.photoIds &&
      state.photoId === previous.photoId &&
      state.selectedIds === previous.selectedIds &&
      state.section === previous.section &&
      !retouchNoiDungDoi(previous.photos, state.photos, state.photoIds)
    ) {
      return;
    }
    /* KHÔNG bật cờ xoá ở đây dù `libraryChanged` — subscribe chỉ biết «tham chiếu đổi», không
       phân biệt được thêm với bớt; cờ xoá do chính ba action xoá đặt (xem `noteDeliberateRemoval`). */
    scheduleRetouchSave();
  });

  /* Chốt lúc rời app: đang còn một nhịp debounce treo mà cửa sổ ẩn đi (⌘H, Cmd+Q, đổi app) thì
     ghi NGAY — không thì thao tác của ~0,8 s cuối tan theo tiến trình. `onCloseRequested` cần mở
     thêm quyền `core:window:allow-close` trong capabilities (file ngoài vùng đợt này) nên chưa
     làm; visibilitychange bắt được phần lớn đường thoát thật của macOS. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || retouchSaveTimer === null) return;
    window.clearTimeout(retouchSaveTimer);
    retouchSaveTimer = null;
    retouchWriteChain = retouchWriteChain.then(writeRetouchSessionNow);
  });

  /* ⌘Q đi cửa riêng (20/08, trả nợ ghi ở chú thích trên): chặn cú đóng, ghi nốt nhịp debounce
     đang treo VÀ đợi cú ghi đang bay chạm đĩa, rồi cửa sổ mới được chết. */
  registerFlushOnClose(async () => {
    if (retouchSaveTimer !== null) {
      window.clearTimeout(retouchSaveTimer);
      retouchSaveTimer = null;
      retouchWriteChain = retouchWriteChain.then(writeRetouchSessionNow);
    }
    await retouchWriteChain;
  });

  /* `.finally` chứ không `.then`: mọi đường ra của khôi phục (không có file, file hỏng, engine
     không bao giờ dậy nên treo mãi… ) đều phải mở cổng cho phiên thiết kế — trừ đường treo, và
     đường treo là ĐÚNG Ý: không có gì để khôi phục vào một app không chạy được. */
  /* `.catch` TRƯỚC `.finally`, và thứ tự ấy là cả bản vá (12/09): `.finally` KHÔNG bắt reject —
     nó chạy tay dọn rồi ném tiếp. Mọi đường ném BÊN TRONG `restoreRetouchSession` đã được bọc,
     trừ đúng một chỗ: `useStore.getState().restoreSession(doc)` ở cuối. Chỗ ấy ném là một
     `unhandledrejection` câm, và người dùng chỉ thấy thư viện trống. */
  void restoreRetouchSession()
    .catch((e) => {
      useStore.getState().pushToast(
        'warn',
        translate(getLang(), 'Could not restore the last session: {error}', {
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    })
    .finally(markRetouchRestored);

  /* Phiên CANVAS/COLLAGE/THIẾT KẾ đi cùng nhịp mount này (20/08). Nạp ĐỘNG chứ không import
     tĩnh: `designSessionPersist` phải đọc chính store này, và một vòng import tĩnh giữa hai file
     là thứ Vite giải theo thứ tự khó đoán — đúng loại lỗi «store rỗng lúc khởi động» tốn cả buổi
     để lần. Đi qua đây thay vì `App.tsx` vì vỏ app không thuộc vùng sửa của đợt này, và chỗ này
     đã là nơi duy nhất khai sinh hạ tầng tự-lưu. */
  /* A FAILED CHUNK LOAD MUST SAY SO. This is the ONLY promise chain that creates the whole Design
     session autosave. Two ways it throws: the dynamic `import()` fails (the `designSessionPersist-*.js`
     chunk no longer matches its hash after an app update — WKWebView keeps the previous session's module
     cache), or `initDesignSessionPersistence()` throws synchronously. Either way an unhandled rejected
     Promise: `telemetryKhoiDong` listens to `unhandledrejection` so it reaches the LOG, but the screen
     says nothing — and from then on no brush stroke is saved; a whole day's work reopens empty. Same
     class as `docs/BAY-CHUNG.md` §C-51 (a `catch` must speak). Reuse the EXISTING i18n key; do not
     add a new one. */
  void import('./designSessionPersist')
    .then((m) => m.initDesignSessionPersistence())
    .catch((e) => {
      useStore.getState().pushToast(
        'warn',
        translate(getLang(), 'Could not restore the last session: {error}', {
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    });
}

/**
 * Móc gỡ lỗi, CHỈ có ở bản dev.
 *
 * Vite gắn hậu tố `?t=` vào URL module mỗi lần hot-reload, nên `import('/src/store/useStore.ts')`
 * từ console có thể nạp một BẢN SAO của store thay vì bản mà app đang dùng — đọc ra state rỗng
 * trong khi màn hình đầy dữ liệu. Một tham chiếu cố định trên `window` loại hẳn khả năng đó.
 */
if (import.meta.env?.DEV) {
  (window as unknown as { __RETOUCH_STORE__: typeof useStore }).__RETOUCH_STORE__ = useStore;
}
