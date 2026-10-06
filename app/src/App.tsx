/**
 * CHỖ NỐI CỦA CẢ APP — và chỗ ở của phần host không thuộc về ai khác.
 *
 * File này KHÔNG mỏng; nó làm bốn việc:
 *
 *   1. **Nối dây.** Phần lớn `App()` là nối props (`ViewerProps`, `HeaderProps`, `FilmstripProps`…),
 *      vì luật của repo là **một selector cho một trường** (`useStore((s) => s.zoom)`) chứ không
 *      `useStore()` trần — xem đầu `components/Viewer.tsx` để biết vì sao KHÔNG được «cho Viewer tự
 *      đọc store cho gọn» (gate `check:selectors` + React #185 làm sập bản cài).
 *   2. **Giữ state mà chỉ host mới biết:** `buoiHop`/`goiYBuoi` (hộp buổi chụp + gợi ý đoán từ
 *      lần mở thư mục vừa rồi), `newDocOpen`, `collageOpen`, `aiPreview`, `systemTheme`.
 *      Chúng không thuộc `useStore` vì không workspace nào khác cần chúng.
 *   3. **Tính toán:** `selectAppState()` (selector gộp dùng `useShallow`) và `read()` (đi cây
 *      `params` theo đường chấm).
 *   4. **Chọn workspace:** đúng một nhánh ở cuối file. Chỉ MỘT workspace mount tại một thời điểm;
 *      state mỗi bên sống trong store riêng nên đổi qua lại không mất gì. Header, Control Center và
 *      khay toast là của chung.
 *
 * Mọi thứ KHÁC sống ở nơi nó thuộc về: cơ chế preview trong `usePreviewScheduler`, dữ liệu
 * trong `store/useStore.ts`, hình thức trong từng component.
 *
 * NỢ: gom các `useCallback`/`useEffect` thành 4–5 hook có tên (`useBuoiChupHost`, `useExportHost`,
 * `useWorkspaceSwitch`, `useCullShortcuts`, `useCollageHost`). Rủi ro CAO, **chưa được duyệt**.
 */
/* ══════════════════════════════════════════════════════════════════════════════════════════
   «§» ANCHOR INDEX — ONE COPY FOR THE WHOLE RETOUCH FRAME (App · Shell · Header · Rail · Viewer ·
   Filmstrip · CompareSlider · ZoomControls · ExportDialog · GalleryDialog · store · api · types ·
   the preview scheduler — each of those files carries one line pointing here)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Every bare «§N» / «§N.M» citation (§1.1, §2.1, §3.3, §3.5, §4.4, §5.1, §6.x, §7, §8.8…) points at
   the original screen spec of the Retouch frame, which no longer exists. The parts still in force
   (UI invariants, measured thresholds) live in the rule files (index: `docs/BAY-VA-BAT-BIEN.md`) under their own sections —
   the old anchor numbers do NOT match them.

   The index — the ONLY map from those anchors to topics:
   §1 component tree (1.1 diagram · 1.2 props/state table) ·
   §2 store (2.1 state shape · 2.2 actions · 2.3 setParam · 2.4 what triggers /preview) ·
   §3 preview mechanism (3.1 real measurements · 3.2 at most ONE request in flight · 3.3 what shows
   while waiting · 3.4 photo-open sequence · 3.5 zoom does NOT call /preview · 3.6 objectURL leaks) ·
   §4 Control Center (4.1…4.5) · §5 export flow (5.1…5.5) · §6 error/empty states (6.1…6.7) ·
   §7 shortcuts · §8 UI ↔ `params.py` mapping table (8.1…8.9) · §9 engine appendix · §10 checklist.

   ⚠ These anchors are topic labels only. Never attach a live doc name to them: an anchor that names
   a rule file (`docs/BAY-*.md`) is graded by `check:anchor` against that file's real headings, and an
   old screen-spec number there is a broken reference.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

import React from 'react';
import { ArrowLeft, BookmarkPlus, BookOpen, RotateCcw } from 'lucide-react';

import { Button, ConfirmPopover, IconButton, NamePopover, PopoverAnchor } from './components/ui';
import { ControlCenter } from './components/ControlCenter';
import { OverlayControls } from './components/OverlayControls';
import { ExportDialog, type ExportScope , type ExportProgress } from './components/ExportDialog';
import { NewDocumentDialog } from './components/NewDocumentDialog';
import { CollageSetupDialog, FALLBACK_FIRST_SIZE } from './components/CollageSetupDialog';
import { PhimTatToanApp } from './components/phimtat/PhimTatToanApp';
import { Filmstrip, type ThumbSelectMode } from './components/Filmstrip';
/* Hoãn dải phim dài sang sau khung hình đầu của cú đổi workspace — lý do + ngưỡng ở đầu
   `components/HoanSauKhungDau.tsx`. */
import { HoanSauKhungDau, NGUONG_ANH_HOAN } from './components/HoanSauKhungDau';
import { CopyEditsDialog } from './components/CopyEditsDialog';
/* BUỔI CHỤP / KHÁCH (mục 7, phiên 2) — dải trên header + hộp thoại. Cả hai TỰ ĐỌC STORE (xem
   đầu `BuoiChupBar.tsx`); `<App>` chỉ giữ «hộp đang mở hay không» và hai thứ chỉ nó biết: gợi ý
   đoán được từ lần mở thư mục vừa rồi, và bộ nạp thư mục `pick`. */
import { BuoiChupBar } from './components/BuoiChupBar';
import { BuoiChupDialog, type CheDoBuoi, type GoiYBuoiMoi } from './components/BuoiChupDialog';
import {
  doanTenKhach,
  homNay,
  ngayTuExif,
  ngayTuTenThuMuc,
  tenThuMuc,
  thuMucChung,
  timBuoi,
  type BuoiChup,
} from './lib/buoiChup';
import { initBuoiChupPersistence } from './lib/buoiChupPersist';
/* ALBUM IN (mục 9, phiên 3) — màn riêng phủ toàn cửa sổ, KHÔNG phải tab thứ mười của Rail và
   cũng không phải workspace thứ tư. Lý do đầy đủ ở đầu `components/album/AlbumScreen.tsx`. */
import { AlbumScreen } from './components/album/AlbumScreen';
import { initAlbumPersistence, useAlbumStore } from './store/useAlbumStore';
import { Header, useHeaderHep } from './components/Header';
import { HeaderViewControls } from './components/HeaderViewControls';
import { Rail } from './components/Rail';
import { GridView } from './components/GridView';
import { Shell } from './components/Shell';
import { ToastViewport } from './components/ToastViewport';
/* WORKSPACE CUT — bốn thứ duy nhất của `src/cut/` mà vỏ app cần biết tên: thân workspace, cụm
   nút header, chip trạng thái header, và mục thiết lập cho Control Center. */
import { CutWorkspace } from './cut/CutWorkspace';
import { CutHeaderActions } from './cut/components/CutHeaderActions';
import { CutBrandStatus } from './cut/components/CutBrandStatus';
import { CutSettingsSection } from './cut/components/CutSettingsSection';
import { isBatchRunning as isCutBatchRunning } from './cut/services/mediaExportService';
// Khôi phục phiên Cut đã tự lưu — gọi khi workspace Cut hiện ra lần đầu (không phải lúc mở app,
// vì nó chạy ffprobe); tự-lưu thì đã bật sẵn từ initCutSettings. Xem cut/services/sessionAutosave.
import { restoreCutSession } from './cut/services/sessionAutosave';
// Workspace DOWNLOAD::ENGINE — bọc yt-dlp. Cùng khuôn nối với Cut: thân tự vẽ dưới Header chung,
// cầu nối store duy nhất là `download/host.ts`.
import { DownloadWorkspace } from './download/DownloadWorkspace';
import { DownloadHeaderActions } from './download/components/DownloadHeaderActions';
import { DownloadSettingsSection } from './download/components/DownloadSettingsSection';
import { isDownloadQueueRunning } from './download/services/queueRunState';
/* Workspace MINIMAX::ENGINE — video AI qua engine native h3-metal. Cùng khuôn nối với
   Cut/Download: thân tự vẽ dưới Header chung, chip trạng thái riêng cắm ổ `status`. */
import { MiniMaxWorkspace } from './minimax/MiniMaxWorkspace';
/* ENGINE_CONFIG_HUB của MiniMax: tab Models + Settings, bơm vào Control Center qua `minimaxSlot`
   — cùng đường với CutSettingsSection / DownloadSettingsSection. */
import { MiniMaxSettingsSection } from './minimax/components/MiniMaxSettingsSection';
/* Cụm nút mép phải của MiniMax — «đưa video ra khỏi app»: thiết lập xuất + EXPORT. Generate
   KHÔNG dời lên đây, xem đầu file ExportBar.tsx. */
import { MiniMaxExportBar } from './minimax/components/ExportBar';
import type { Workspace } from './components/Header';
import { Viewer } from './components/Viewer';
import type { PanelContext } from './components/panels/Group';
import { AiPanel, type AiErasePort } from './components/panels/AiPanel';
import { BackgroundPanel } from './components/panels/BackgroundPanel';
import { ColorPanel } from './components/panels/ColorPanel';
import { CropPanel } from './components/panels/CropPanel';
import { DesignPanel } from './components/panels/DesignPanel';
import { LutPanel } from './components/panels/LutPanel';
import { MakeupPanel } from './components/panels/MakeupPanel';
import { PortraitPanel } from './components/panels/PortraitPanel';
import { ReshapePanel } from './components/panels/ReshapePanel';
import type { OverlayLayers } from './lib/overlayLayers';
import { usePreviewScheduler } from './hooks/usePreviewScheduler';
import { droppedPaths, importDropped, isDesktop, pickFiles, pickFolder } from './lib/pick';
import { setDialogExportSnapshot, setStoreJobRunning } from './lib/exportRunState';
import { LoXuatDoDangHost } from './components/LoXuatDoDangDialog';
/* Sổ sự cố (mục 15) — lô xuất hỏng GIỮA CHỪNG là một trong bốn loại phải hỏi «gửi báo cáo?». */
import { ghiNhanSuCo } from './lib/telemetryRunState';
import { giuAnhCuaDoc } from './lib/assetLibrary';
import { parseProjectFile } from './lib/projectFile';
import { restartEngine } from './lib/api';
import { useShallow } from 'zustand/react/shallow';

import { countCull, initRetouchSessionPersistence, selectCanRedo, selectCanUndo, startHealthWatch, useStore } from './store/useStore';
import type { RetouchStore } from './store/useStore';
import { makeFilmstripSelector } from './lib/filmstripList';
import { useHealStore } from './store/useHealStore';
import { MASK_RADIUS_MAX, MASK_RADIUS_MIN, useToolStore, WB_PICK_RADIUS } from './store/useToolStore';
import { chamOngHutTai } from './store/ongHutWb';
import { TAT_TAY } from './store/tat';
import { useT } from './lib/i18n';
import { apMau } from './lib/mauThuongHieu';
import { cropSignature, hasSubjectGroupEdits, isCanvas, isCollage, isSectionAtDefaults, SECTION_SCOPE, sectionOfMaskGroup, toPlainParams } from './lib/types';
import type { LocalMaskStroke, ParamPath, ParamValue, SectionId } from './lib/types';
import { nhomDongLoat } from './lib/danCong';
/* TAB AI · XOÁ VẬT THỂ. Nét cọ của lối vào này KHÔNG vào `params.local.strokes` — nó là bản
   nháp của MỘT lượt bấm, không phải việc đã làm thuộc về ảnh (lý do ở đầu `lib/aiErase.ts`). Vỏ
   app chỉ cho lớp phủ mượn một `group` riêng và bẻ đường ghi nét sang sổ phiên của file đó. */
import { AI_ERASE_GROUP, datNet, useAiEraseStrokes } from './lib/aiErase';
/* «Cọ nào của tab nào» và «phép cắt này chiếu ngược được không» — hai câu hỏi mà `<App>` và
   `usePreviewScheduler` phải trả lời GIỐNG NHAU. Xem hai file đó. */
import { coCuaTab, khoAnhGoc } from './store/nhaCo';
import { chieuNet, viSaoKhungGoc as viSaoKhungGocCua } from './lib/khungNet';
/* Collage: payload xuất dựng ngay tại host hộp thoại Xuất — cùng một hàm với `startExport`
   bên store, hai đường xuất không được ra hai hình payload. */
import { collageJobPayload } from './lib/collage';
/* Canvas «Tạo mới từ đầu»: cùng lẽ với collage ngay trên — một hàm payload cho cả hai đường
   xuất, host chỉ gói kết quả vào `ExportPhoto.canvas`. */
import { canvasJobPayload } from './lib/canvasJob';
import {
  browseFolder as apiBrowseFolder,
  isJobTerminal,
  pickExportFolder as apiPickFolder,
  renderSize as apiRenderSize,
  preview as apiImageInputPreview,
  aiHopVung as apiAiHopVung,
  aiGhepVung as apiAiGhepVung,
  revealPath as apiRevealPath,
} from './lib/api';
import { paramsKhungDay } from './lib/sdcpp/imageInput';
import { cuaXuatKhungDauThat } from './lib/xuatKhungDau';
import type { CollagePhotoSource } from './lib/collage';
import { PresetSection } from './components/panels/PresetSection';
import { readStrokes } from './lib/brushStrokes';
import type { LiquifyStroke } from './lib/brushStrokes';
import type { HealStrokeAny } from './lib/healTools';

/**
 * `src` chỉ có ColorPanel dùng (để vẽ histogram), nhưng nó được khai ở đây cho MỌI panel: bảng
 * tra phải có một kiểu duy nhất, và tách riêng ColorPanel ra khỏi bảng là đánh đổi một dòng
 * thừa lấy một nhánh `if` ở chỗ render.
 */
type PanelSlotProps = PanelContext & {
  /* Bốn prop dưới chỉ `ReshapePanel` đọc. Khai ở đây vì `PANELS` là một bảng tra chung, nên
     `<Panel>` phải nhận được liên hợp props của MỌI panel — panel không dùng thì bỏ qua. */
  layers?: OverlayLayers;
  onLayersChange?: (next: OverlayLayers) => void;
  hasContourData?: boolean;
  hasFace?: boolean;
  activeSlider?: string[];
  src?: string | null;
  /** ColorPanel dùng cho hàng thông số chụp dưới histogram. */
  analysis?: Record<string, unknown> | null;
  /** PortraitPanel dùng cho dải chip nhóm chủ thể. */
  onSubjectChange?: (subject: string) => void;
  /** Chỉ `PortraitPanel` đọc — các nhóm chân dung đang mang chỉnh tay → hỏi trước khi đổi chip. */
  subjectEditsPending?: boolean;
  /** CropPanel dùng để dựng hộp cắt đúng tỉ lệ ngay lúc bấm chip — khổ ảnh GỐC, trước xoay. */
  imageAspect?: number | null;
  /* Ba prop dưới chỉ `AiPanel` đọc — xem `AiPanelProps`. Panel AI cố ý KHÔNG biết store (cùng
     lẽ với ControlCenter), nên mọi thứ nó cần đi qua props. `onAiPreview`: đường «Xoá vật thể»
     hiện bản vá lên khung xem. */
  onAiPreview?: (url: string | null) => void;
  onOpenControlCenter?: () => void;
  /** Đường «Xoá vật thể» của tab AI — xem `AiErasePort`. */
  aiErase?: AiErasePort;
  /** Đường «Sinh ảnh» → canvas — xem `AiPanelProps`. */
  onSinhAnh?: (duong: string) => void;
  onBoAnhSinh?: (duong: string) => void;
  /* HAI ĐƯỜNG RA CỦA MÀN RỖNG TAB THIẾT KẾ — màn rỗng nào cũng phải chỉ đường ra.
     TÊN LÀ `onPickPhotos` (`pick('files')`), KHÔNG PHẢI `onOpenPhotos`: ở app này `onOpenPhotos`
     là `pick('folder')` — bê nhầm tên là nút «Chọn ảnh» mở nhầm hộp, lệch thầm.
     Tuỳ chọn (`?`) vì `PANELS` ngay dưới là bảng tra CHUNG một kiểu. */
  onPickPhotos?: () => void;
  onStartBlank?: () => void;
};

const PANELS: Record<SectionId, React.ComponentType<PanelSlotProps>> = {
  color: ColorPanel,
  portrait: PortraitPanel,
  makeup: MakeupPanel,
  reshape: ReshapePanel,
  lut: LutPanel,
  bg: BackgroundPanel,
  crop: CropPanel,
  design: DesignPanel,
  ai: AiPanel,
};

const PANEL_TITLE: Record<SectionId, string> = {
  color: 'Color Adjustments',
  portrait: 'Portrait Retouching',
  makeup: 'Makeup',
  reshape: 'Facial Reshape',
  lut: 'Color LUT',
  bg: 'Background Adjustments',
  crop: 'Crop & Rotate',
  design: 'Design',
  ai: 'AI',
};

/**
 * BLANK CANVAS (§3.3 · C.3 ⇒ (b)) — 6 tab bị TẮT trên một canvas trống: Color/Portrait/Makeup/
 * Reshape/LUT/Background đều cần pixel ảnh + khuôn mặt, không có gì để làm trên nền trống. Chỉ
 * Design (nội dung của canvas) và Crop (đổi khổ) còn nghĩa. Giá trị là LÝ DO — Rail đưa vào
 * tooltip; làm MỜ chứ không ẩn để rail không nhảy chỗ khi đổi tài liệu.
 */
const CANVAS_DISABLED_SECTIONS: Partial<Record<SectionId, string>> = {
  color: 'This tool needs a photo',
  portrait: 'This tool needs a photo',
  makeup: 'This tool needs a photo',
  reshape: 'This tool needs a photo',
  lut: 'This tool needs a photo',
  bg: 'This tool needs a photo',
  /* Tab AI gửi PIXEL đi sinh lại; một canvas trống không có pixel nào để gửi. Nó nằm ở nhóm TẮT
     chứ không ở nhóm cảnh báo vì cùng lý do với sáu mục trên: bấm vào cũng không làm được gì. */
  ai: 'This tool needs a photo',
};

/** Đọc một trường lồng nhau bằng đường dẫn kiểu `skin.freq_sep`. */
function read(root: unknown, path: string): ParamValue | undefined {
  let node: unknown = root;
  for (const key of path.split('.')) {
    if (node == null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node as ParamValue | undefined;
}

/**
 * Lớp mỏng DUY NHẤT đăng ký `pan` — và cả trạng thái CẦM CỌ.
 *
 * Tần số con trỏ dừng ở `<Viewer>` thay vì lan ra cả app. Cỡ cọ và cường độ Liquify bắn ~120 sự
 * kiện/giây y hệt `pan`, nên đăng ký ở đây chứ không ở `<App>` (ở `<App>` mỗi lần nhích cọ là một
 * lượt render cả cây, ~7 ms).
 *
 * `photo.params.heal.strokes` / `.liquify.strokes` (việc ĐÃ LÀM, thuộc về ảnh) vẫn đi từ `<App>`
 * xuống bằng props — chúng nằm trong cây params, không phải trạng thái phiên.
 */
type ViewerToolProps = 'pan' | 'onPanChange' | 'zoom' | 'onZoomChange' | 'previewState' | 'refining' | 'spotRadius' | 'activeSlider'
  | 'healTool' | 'healRadius' | 'healSource' | 'onHealSourceChange'
  | 'liquifyActive' | 'liquifyMode' | 'liquifyRadius' | 'liquifyStrength'
  | 'maskGroup' | 'maskRadius' | 'maskErase' | 'onMaskRadiusChange'
  | 'wbPickActive' | 'wbPickRadius' | 'wbPickBusy' | 'onWbPick'
  | 'tatActive' | 'tatNhan' | 'tatConTro' | 'onTat';

function ViewerPan(
  props: Omit<React.ComponentProps<typeof Viewer>, ViewerToolProps>,
): React.ReactElement {
  const pan = useStore((x) => x.pan);
  const setPan = useStore((x) => x.setPan);
  /* Bốn khoá tần số cao nữa cùng lẽ với `pan`: `zoom` (60–120 lần/giây khi chụm ngón),
     `previewState` (2–3 lần mỗi khung preview), `bgSpotRadius` (theo px kéo), `hoverSlider` (theo
     hàng rê chuột). Nằm trong đăng ký của <App> thì mỗi cú đổi vẽ lại Header + Rail + Panel +
     Filmstrip (7–14 ms/lượt) cho một con số chỉ stage đọc. */
  const zoom = useStore((x) => x.zoom);
  const setZoom = useStore((x) => x.setZoom);
  const previewState = useStore((x) => x.previewState);
  const refining = useStore((x) => x.previewRefining); // CORE-01: khung đang hiện là bản tạm, engine còn vá
  const spotRadius = useStore((x) => x.bgSpotRadius);
  /* VÒNG «Slider reach» CHỈ HIỆN KHI ĐÃ BẬT «Hiện lưới khuôn mặt»: `FaceOverlay` cố ý vẽ lớp
     `slider` kể cả khi mọi lớp khác tắt — truyền vô điều kiện là rê chuột qua thanh Bóp mặt cũng hiện
     một vòng nét đứt giữa ảnh, không nút nào tắt được. Selector trả `undefined` khi công tắc tắt để
     hover không kéo stage vẽ lại vô cớ. */
  const activeSlider = useStore((x) => (x.faceOverlay ? x.hoverSlider : undefined));
  /* Tab đang mở — cổng bật/tắt của cả hai lớp phủ. Đọc THẲNG từ store thay vì nhận qua props,
     đúng cách `DesignOverlay` tự hỏi `section` để biết mình có được chạm hay không. */
  const section = useStore((x) => x.section);

  const healTool = useHealStore((x) => x.tool);
  const healRadius = useHealStore((x) => x.radius);
  const healSource = useHealStore((x) => x.source);
  const setHealSource = useHealStore((x) => x.setSource);

  const liquifyOn = useToolStore((x) => x.liquifyOn);
  const liquifyMode = useToolStore((x) => x.liquifyMode);
  const liquifyRadius = useToolStore((x) => x.liquifyRadius);
  const liquifyStrength = useToolStore((x) => x.liquifyStrength);

  const maskGroup = useToolStore((x) => x.maskGroup);
  const maskRadius = useToolStore((x) => x.maskRadius);
  const maskErase = useToolStore((x) => x.maskErase);
  const setMaskRadius = useToolStore((x) => x.setMaskRadius);
  /* Ống hút WB (HM-RT-01) — ba selector nguyên thuỷ, đổi theo cú bấm chứ không theo px kéo. */
  const wbPick = useToolStore((x) => x.wbPick);
  const wbPickSize = useToolStore((x) => x.wbPickSize);
  const wbPickBusy = useToolStore((x) => x.wbPickBusy);
  /* TAT (HM-RT-09) — đổi theo cú bấm nút, không theo px rê (mẫu dưới con trỏ sống ở panel, không ở đây). */
  const tat = useToolStore((x) => x.tat);

  return (
    <Viewer
      {...props}
      pan={pan}
      onPanChange={setPan}
      zoom={zoom}
      onZoomChange={setZoom}
      previewState={previewState}
      refining={refining}
      spotRadius={spotRadius}
      activeSlider={activeSlider}
      /* CỔNG THEO TAB — đúng cơ chế `spotActive={s.section === 'bg' && s.bgSpotPick}` đang dùng
         cho cọ rà phông, không phải một đường mới. Cầm cọ ở tab Chân dung rồi nhảy sang tab Màu
         thì lớp phủ phải biến mất, nếu không nó nuốt mọi cú bấm trên ảnh ở một tab chẳng liên
         quan gì. Và vì hai cổng loại trừ nhau theo TAB, hai lớp phủ không thể cùng sống —
         khoá chéo trong store là lớp thứ hai, không phải lớp duy nhất. */
      healTool={section === 'portrait' && healTool !== 'off' ? healTool : null}
      healRadius={healRadius}
      healSource={healSource}
      onHealSourceChange={setHealSource}
      liquifyActive={section === 'reshape' && liquifyOn}
      liquifyMode={liquifyMode}
      liquifyRadius={liquifyRadius}
      liquifyStrength={liquifyStrength}
      /* Cọ tô hiệu ứng cục bộ — cổng theo tab là ĐỘNG: nhóm đang cầm thuộc tab nào thì lớp phủ
         chỉ sống ở tab đó ('sharpen' ở tab Màu, bốn nhóm da + cọ Bảo vệ ở tab Chân dung). Cùng
         luật «rời tab là lớp phủ biến mất» với hai cọ trên. Bảng tra là `MASK_GROUP_SECTION` —
         CÙNG bảng `nhaCo.coCuaTab` đọc. */
      maskGroup={
        maskGroup !== null
        && (maskGroup === AI_ERASE_GROUP
          /* Cọ của tab AI KHÔNG có `GroupDef` nào và nét của nó không vào cây params —
             cổng riêng, cùng luật «rời tab là lớp phủ biến mất» với ba cọ trên. */
          ? section === 'ai'
          : sectionOfMaskGroup(maskGroup) === section)
          ? maskGroup
          : null
      }
      maskRadius={maskRadius}
      maskErase={maskErase}
      onMaskRadiusChange={setMaskRadius}
      /* Cùng cổng theo tab với các cọ trên: ống hút chỉ sống ở tab Màu. */
      wbPickActive={section === 'color' && wbPick}
      wbPickRadius={WB_PICK_RADIUS[wbPickSize]}
      wbPickBusy={wbPickBusy}
      onWbPick={chamOngHutTai}
      /* Cùng cổng theo tab: kéo trên ảnh chỉ sống ở tab Màu. */
      tatActive={section === 'color' && tat !== null}
      tatNhan={tat === 'curve' ? 'Drag up or down on the photo to move the curve at that tone'
        : tat === 'levels' ? 'Click on the photo to set a Levels point'
          : 'Drag up or down on the photo to change the colour under the cursor'}
      tatConTro={tat === 'levels' ? 'cham' : 'keo'}
      onTat={TAT_TAY}
    />
  );
}

/**
 * HAI CÁI NÚT TRÊN TIÊU ĐỀ MỖI TAB — «Lưu preset» và «Đặt lại tab này».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÚT LƯU KHÔNG CÒN TẢI FILE VỀ MÁY NỮA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản trước bấm Lưu là ngay lập tức đẩy một file .json vào thư mục Downloads — không hỏi tên,
 * không hiện lại trong app. Chủ dự án nói thẳng: "khi bấm save nó đang tải 1 file .json về máy
 * => sai => ko cần". Giờ bấm Lưu mở một hộp nhỏ để gõ tên, xác nhận xong preset xuất hiện ở mục
 * «Preset» cuối chính tab đó và sống trong thư mục preset của app.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÚT ĐẶT LẠI CHỈ ĐỘNG TỚI TAB ĐANG MỞ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÁC HẲN nút «Xoá mọi chỉnh sửa» trên header — cái đó reset cả chín tab. Cái này chỉ trả về
 * mặc định những thanh trượt thuộc tab đang mở, theo `SECTION_SCOPE` bên `lib/types.ts`. Nó
 * TỰ TẮT khi tab đã ở đúng mặc định: một nút bấm được mà bấm xong không có gì đổi là một nút
 * nói dối, và ở đây trạng thái "không còn gì để đặt lại" đo được nên nói ra được.
 *
 * Hộp xác nhận của nó đặt tiêu điểm vào nút HUỶ — bắt buộc, xem `components/ui/ConfirmPopover.tsx`.
 */
function TabHeaderActions({ section, hasPhoto }: { section: SectionId; hasPhoto: boolean }) {
  const t = useT();
  const saveTabPreset = useStore((x) => x.saveTabPreset);
  const resetSection = useStore((x) => x.resetSection);
  const params = useStore((x) => (x.photoId ? (x.photos[x.photoId]?.params ?? null) : null));

  const [open, setOpen] = React.useState<'save' | 'reset' | null>(null);

  /* Tab Design / AI không có trường tham số nào — hai nút này không có gì để lưu và không có gì
     để đặt lại, nên chúng biến mất thay vì đứng đó chờ một cú bấm vô nghĩa. */
  const inScope = SECTION_SCOPE[section].length > 0;
  const atDefaults = params ? isSectionAtDefaults(params, section) : true;

  if (!inScope) return null;

  return (
    <>
      <PopoverAnchor
        popover={
          open === 'save' ? (
            <NamePopover
              title={t('Name this preset')}
              placeholder={t('e.g. Warm studio')}
              saveLabel={t('Save')}
              cancelLabel={t('Cancel')}
              onCancel={() => setOpen(null)}
              onSave={(name) => {
                setOpen(null);
                void saveTabPreset(section, name);
              }}
            />
          ) : null
        }
        onDismiss={() => setOpen(null)}
      >
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('Save preset')}
          title={t('Save every setting in this tab as a named preset')}
          disabled={!hasPhoto}
          onClick={() => setOpen((cur) => (cur === 'save' ? null : 'save'))}
        >
          <BookmarkPlus />
        </IconButton>
      </PopoverAnchor>

      <PopoverAnchor
        popover={
          open === 'reset' ? (
            <ConfirmPopover
              title={t('Reset every setting in this tab?')}
              detail={t('Only this tab goes back to the app defaults. The other tabs are left alone.')}
              confirmLabel={t('Reset tab')}
              cancelLabel={t('Cancel')}
              onCancel={() => setOpen(null)}
              onConfirm={() => {
                setOpen(null);
                resetSection(section);
              }}
            />
          ) : null
        }
        onDismiss={() => setOpen(null)}
      >
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('Reset this tab')}
          title={
            atDefaults
              ? t('This tab is already at the app defaults')
              : t('Put every setting in this tab back to the app defaults')
          }
          disabled={!hasPhoto || atDefaults}
          onClick={() => setOpen((cur) => (cur === 'reset' ? null : 'reset'))}
        >
          <RotateCcw />
        </IconButton>
      </PopoverAnchor>
    </>
  );
}

/**
 * Lô của nút XUẤT nhanh / ⌘E: ảnh đang CHỌN; không chọn gì thì TẤM ĐANG MỞ — không bao giờ rơi về
 * «mọi ảnh đã sửa» (một cú ⌘E vô tình sẽ xuất cả buổi chụp). Muốn xuất nhiều thì chọn nhiều ở dải
 * phim. Hộp thoại Xuất có bộ chọn phạm vi riêng (`ExportScope` trong `<ExportDialogHost>`).
 */
function exportBatchIds(selectedIds: string[], photoId: string | null): string[] {
  // Trả THẲNG `selectedIds` (không sao chép) khi có ảnh chọn: mảng này là tham chiếu ổn định
  // trong store, và `useMemo` của `<ExportDialogHost>` so tham chiếu để khỏi dựng lại lô ảnh.
  if (selectedIds.length) return selectedIds;
  return photoId ? [photoId] : [];
}

/**
 * HỘP THOẠI XUẤT — TỰ ĐỌC TRẠNG THÁI CỦA MÌNH, KHÔNG ĐỂ <App> BƠM XUỐNG.
 *
 * `isExportOpen`/`exportSettings` bơm từ `<App>` thì mở hộp, kéo thanh Chất lượng hay gõ MỘT ký
 * tự vào ô «Khuôn tên file» đều vẽ lại CẢ cây App (đo 41–58 ms/lượt — chữ đuổi không kịp ngón
 * tay). Lớp này đọc thẳng từ store, nên một lần ghi `exportSettings` chỉ vẽ lại đúng nhánh này.
 *
 * `React.memo` là NỬA CÒN LẠI: App vẽ lại vì lý do khác cũng không kéo hộp thoại theo. Component
 * không nhận prop nào chính là để `memo` luôn so bằng.
 *
 * Lệ «màn hình này không đọc store» của `ExportDialog` vẫn giữ — nó thuần prop, test được rời.
 * Chỗ đọc store là lớp nối này, và đó đúng là việc của một lớp nối.
 */
const ExportDialogHost = React.memo(function ExportDialogHost(): React.ReactElement {
  const t = useT();
  const open = useStore((x) => x.isExportOpen);
  const settings = useStore((x) => x.exportSettings);
  const outputDir = useStore((x) => x.outputDir);
  const photoMap = useStore((x) => x.photos);
  const photoIds = useStore((x) => x.photoIds);
  const selectedIds = useStore((x) => x.selectedIds);
  const photoId = useStore((x) => x.photoId);
  /* Action của zustand là tham chiếu CỐ ĐỊNH suốt đời store, nên các lời gọi `useStore` ở trên
     cộng năm ở đây không đắt hơn một: cái nào giá trị không đổi thì không gây render. */
  const setExportOpen = useStore((x) => x.setExportOpen);
  const setExportSettings = useStore((x) => x.setExportSettings);
  const setOutputDir = useStore((x) => x.setOutputDir);
  const pushToast = useStore((x) => x.pushToast);
  const cancelPreview = useStore((x) => x.cancelPreview);

  /* ── PHẠM VI LÔ ──────────────────────────────────────────────────────────────────────────
     State CỤC BỘ của host, không vào store và không vào `exportSettings`: phạm vi là lựa chọn
     của MỘT lần mở hộp thoại, không phải cấu hình sống qua phiên. (`ExportDialogHost` là
     `React.memo` KHÔNG prop, nên state trong thân không phá memo.)
     Mặc định chốt tại LÚC MỞ: đang chọn thì 'selected', không thì 'edited'. */
  const [scope, setScope] = React.useState<ExportScope>('edited');
  const wasOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpenRef.current) {
      setScope(selectedIds.length > 0 ? 'selected' : 'edited');
      setKeptOnly(false); // xem khối «CHỈ XUẤT ẢNH GIỮ» ngay dưới — không nhớ qua lần mở sau
    }
    wasOpenRef.current = open;
  }, [open, selectedIds]);

  const currentIds = React.useMemo(() => {
    const p = photoId ? photoMap[photoId] : undefined;
    // Canvas «Tạo mới từ đầu» vẫn là «Ảnh đang mở»: nó có mục job riêng `{canvas:{…}}` không cần
    // path; engine cũ thiếu cờ 'canvas' thì hộp thoại tự nhấc nó ra KÈM LỜI ở callout.
    return p ? [p.id] : [];
  }, [photoId, photoMap]);
  const editedIds = React.useMemo(
    () => photoIds.filter((id) => photoMap[id]?.dirty),
    [photoIds, photoMap],
  );
  const rawScopeIds = scope === 'current' ? currentIds : scope === 'selected' ? selectedIds : editedIds;
  const scopeCounts = React.useMemo(
    () => ({ current: currentIds.length, selected: selectedIds.length, edited: editedIds.length }),
    [currentIds, selectedIds, editedIds],
  );
  /* ── ẢNH ĐẠI DIỆN CHO BA Ô PHẠM VI ─────────────────────────────────────────────────────────
     Chỉ CHUYỀN TIẾP `thumbUrl` — objectURL của `/thumb` mà dải phim đã tải; KHÔNG tải thêm ảnh nào.
     `thumbUrl` có BA giá trị: `null` = chưa tải, `''` = đã thử và hỏng, chuỗi = ảnh thật. Lọc bằng
     `Boolean` nên hai ca đầu đều ra «chưa có ảnh» và ô vẽ đúng trạng thái ấy, không khung ảnh giả.
     Lấy TỐI ĐA 3 tấm: ô bày một, hai tấm dự phòng khi tấm đầu bị thu hồi giữa chừng. */
  const scopeThumbs = React.useMemo(() => {
    const lay = (ids: readonly string[]): string[] => {
      const ra: string[] = [];
      for (const id of ids) {
        const u = photoMap[id]?.thumbUrl;
        if (u) ra.push(u);
        if (ra.length === 3) break;
      }
      return ra;
    };
    return { current: lay(currentIds), selected: lay(selectedIds), edited: lay(editedIds) };
  }, [currentIds, selectedIds, editedIds, photoMap]);

  /* ── «CHỈ XUẤT ẢNH GIỮ» ─────────────────────────────────────────────────────────────────
     Công tắc CHỒNG lên phạm vi, không phải phạm vi thứ tư — xem `ExportDialogProps.keptOnly`.
     Phép lọc chạy Ở ĐÂY (hộp thoại giữ lệ «không đọc store», chỉ nhận `photos` đã lọc + số đếm).
     TẮT LẠI MỖI LẦN MỞ (cùng effect với `scope`): một công tắc bỏ bớt ảnh khỏi lô mà nhớ từ lần
     trước là lô bị teo âm thầm ở lần xuất sau.
     KHÔNG dính bộ lọc dải phim: `currentIds`/`selectedIds`/`editedIds` đọc `photoIds` thô, nên lọc
     «Loại» ở dải phim không rút tấm nào khỏi lô — chỉ công tắc này đổi được lô. */
  const [keptOnly, setKeptOnly] = React.useState(false);
  const keptCount = React.useMemo(
    () => countCull(photoMap, rawScopeIds, 'pick'),
    [photoMap, rawScopeIds],
  );
  const scopeIds = React.useMemo(
    () => (keptOnly ? rawScopeIds.filter((id) => photoMap[id]?.cull === 'pick') : rawScopeIds),
    [keptOnly, rawScopeIds, photoMap],
  );

  /* ── KHỔ ẢNH GỐC CHO «CHẤT LƯỢNG GỐC» CỦA COLLAGE ────────────────────────────────────────
     Hệ số phóng canvas đọc `photo.meta.width/height`, mà `meta` chỉ có sau một lượt `/preview` của
     chính tấm ảnh — ảnh kéo từ dải phim vào ô thì ô tự xin preview CỠ Ô, không ghi `meta` ⇒ «Chất
     lượng gốc» im lặng ra đúng khổ canvas. Nên hỏi engine `/render-size` (chỉ đọc header) một lượt
     khi hộp thoại MỞ, cho những ảnh còn thiếu. Đường dựng payload là hàm ĐỒNG BỘ, nên chỗ lấp là
     một cache đọc-đồng-bộ chứ không phải một `await`.
     Chính cái Map là state (luôn thay bằng bản MỚI, không sửa tại chỗ): memo payload phụ thuộc THẲNG
     vào nó — không nuôi thêm con đếm «tick» thứ hai cho cùng một sự thật. */
  const [srcSizes, setSrcSizes] = React.useState<ReadonlyMap<string, { w: number; h: number }>>(
    () => new Map(),
  );
  React.useEffect(() => {
    if (!open) return;
    const need = new Set<string>();
    for (const id of scopeIds) {
      const doc = photoMap[id]?.collage;
      if (!doc) continue;
      for (const tile of doc.tiles) {
        const src = tile.photoId ? photoMap[tile.photoId] : null;
        if (!src || isCanvas(src) || !src.path) continue;
        if (src.meta?.width && src.meta.height) continue;
        if (!srcSizes.has(src.path)) need.add(src.path);
      }
    }
    /* `need` rỗng ⇒ thoát NGAY, và đó là cái chặn vòng lặp: lượt chạy lại do chính
       `setSrcSizes` gây ra bao giờ cũng rơi vào nhánh này. */
    if (need.size === 0) return;
    let live = true;
    void Promise.all(
      [...need].map(async (path) => {
        try {
          const r = await apiRenderSize(path, {});
          if (r.width > 0 && r.height > 0) return [path, { w: r.width, h: r.height }] as const;
        } catch {
          /* engine cũ / ảnh không đọc được — ô đó không góp vào hệ số, xem `collageFullScale` */
        }
        return null;
      }),
      // Một lượt vẽ lại để `photos` dựng lại payload với khổ vừa biết; không có nó thì dòng số
      // trong hộp thoại đứng ở con số cũ cho tới khi người dùng chạm vào thứ khác.
    ).then((ketQua) => {
      if (!live) return;
      const moi = ketQua.filter((x): x is NonNullable<typeof x> => x !== null);
      if (moi.length === 0) return;
      setSrcSizes((cu) => {
        const ra = new Map(cu);
        for (const [path, kho] of moi) ra.set(path, kho);
        return ra;
      });
    });
    return () => {
      live = false;
    };
  }, [open, scopeIds, photoMap, srcSizes]);

  /* Dựng mảng ảnh MỘT LẦN cho mỗi lần lô thật sự đổi — mảng mới mỗi lượt render làm hỏng cache
     hai `useMemo` trong hộp thoại (`namePreview`, `designPhotos`) và vô hiệu `React.memo`. */
  const photos = React.useMemo(
    () =>
      scopeIds
        .map((id) => photoMap[id])
        .filter(Boolean)
        .map((p) => ({
          id: p.id,
          path: p.path,
          name: p.name,
          mp: p.meta?.mp,
          // `RetouchParams` là kiểu ĐÓNG (không có index signature), còn ExportDialog chỉ cần
          // một object để gửi thẳng lên `POST /jobs`. Ép kiểu ở đúng ranh giới này thay vì nới
          // lỏng `RetouchParams` — nới ra là mất luôn kiểm tra chính tả tên trường ở mọi nơi khác.
          params: p.params as unknown as Record<string, unknown>,
          /* COLLAGE: hộp thoại cố ý KHÔNG đọc store, nên mục collage mang theo một HÀM dựng
             payload. Chạy tại LÚC BẤM Xuất: `quality` chỉ biết khi bấm, và params các ô phải là
             bản MỚI NHẤT. Trả `null` = collage rỗng, hộp thoại tự bỏ nó khỏi lô. */
          ...(isCollage(p) && p.collage
            ? {
                collage: (quality: 'canvas' | 'full') => {
                  const doc = p.collage!;
                  const sources: Record<string, CollagePhotoSource | undefined> = {};
                  for (const tile of doc.tiles) {
                    if (!tile.photoId || sources[tile.photoId]) continue;
                    const src = photoMap[tile.photoId];
                    if (src && !isCanvas(src)) {
                      sources[tile.photoId] = {
                        path: src.path,
                        params: toPlainParams(src.params),
                        /* Khổ FILE GỐC — `meta` của `/preview` mang `width/height` của ảnh
                           chưa thu (`scale` mới là hệ số proxy). «Chất lượng gốc» đo hệ số
                           phóng canvas trên chính hai số này; ảnh chưa mở lần nào chưa có
                           `meta` và ô đó tự khắc không góp vào hệ số. */
                        srcW: src.meta?.width ?? srcSizes.get(src.path)?.w ?? null,
                        srcH: src.meta?.height ?? srcSizes.get(src.path)?.h ?? null,
                      };
                    }
                  }
                  return collageJobPayload(doc, sources, quality);
                },
              }
            : {}),
          /* CANVAS «Tạo mới từ đầu»: payload dựng SẴN (khổ + nền nằm nguyên trong spec). `null` =
             spec hỏng/nền không map nổi, hộp thoại nhấc mục đó khỏi lô; sự CÓ MẶT của trường (kể
             cả `null`) là dấu «đây là canvas, đừng gửi như ảnh file». */
          ...(isCanvas(p) && !isCollage(p) ? { canvas: canvasJobPayload(p) } : {}),
        })),
    [scopeIds, photoMap, srcSizes],
  );

  const onClose = React.useCallback(() => setExportOpen(false), [setExportOpen]);
  /* Hộp thoại chọn thư mục THẬT của hệ điều hành, ở CẢ HAI bản:
       · desktop: `@tauri-apps/plugin-dialog` (capabilities đã cấp dialog:allow-open);
       · trình duyệt: webview không lấy được đường dẫn tuyệt đối, nên nhờ ENGINE bày hộp thoại
         (`POST /pick-folder`, cờ 'pickFolder'). Huỷ = null. Engine cũ không có cờ thì còn ô gõ tay. */
  const onChooseOutputDir = React.useCallback(() => {
    void (async () => {
      if (isDesktop()) {
        const { open: openDialog } = await import('@tauri-apps/plugin-dialog');
        const dir = await openDialog({ directory: true, multiple: false });
        if (typeof dir === 'string') setOutputDir(dir);
        return;
      }
      try {
        const r = await apiPickFolder();
        if (r.path) setOutputDir(r.path);
      } catch {
        pushToast('error', t('This engine build cannot open a folder picker — type the path instead.'));
      }
    })();
  }, [setOutputDir, pushToast, t]);
  const onRevealPath = React.useCallback(
    (path: string) => {
      /* MỞ FINDER THẬT: webview không tự mở được Finder nên nhờ engine (`POST /reveal`, cờ
         'reveal' ở /health); engine cũ/lỗi thì rơi về copy đường dẫn — nút không bao giờ chết câm. */
      void apiRevealPath(path).catch(() => {
        void navigator.clipboard?.writeText(path);
        pushToast('ok', t('Path copied to clipboard.'));
      });
    },
    [pushToast, t],
  );
  // KHÔNG gọi `startExport` ở đây. `ExportDialog` ĐÃ tự `POST /jobs` rồi mới bắn callback này;
  // gọi thêm `startExport` là POST lần thứ HAI.
  //
  // Hậu quả không phải chậm gấp đôi mà là MẤT DỮ LIỆU: worker của engine chạy một luồng, nên job
  // B xếp sau job A rồi GHI ĐÈ đúng những file job A vừa xuất — cùng thư mục, cùng hậu tố. Và
  // mỗi job mở một luồng sự kiện riêng, nên dialog theo dõi job A trong khi store theo dõi job B.
  //
  // Việc duy nhất cần làm sau khi có id là dừng preview: engine chỉ có một worker, để preview
  // tranh CPU với export là cả hai cùng chậm.
  const onJobStarted = React.useCallback(() => cancelPreview(), [cancelPreview]);

  /* Badge % trên Header cho lô của HỘP THOẠI: bấm «Hide» xong lô vẫn phải thấy được. Chỉ giữ ảnh
     chụp khi job còn chạy — terminal/null là badge tắt (toast kết thúc do chính ExportDialog bắn).
     Callback ổn định; ExportDialog tự lo chỉ gọi khi số thật sự đổi. */
  /* ── GỢI Ý TỪ BUỔI CHỤP SANG HỘP THOẠI XUẤT (`goiYBuoi` / `onKhuonXuatIdChange`) ─────────────
     Hộp thoại giữ lệ «không đọc store»; đây đóng gói và truyền.
     BỐN SELECTOR RỜI, mỗi cái trả một giá trị NGUYÊN THUỶ: một selector trả object là vòng render
     vô hạn (đúng lỗi gate `check:selectors` chặn). */
  const khuonXuatIdCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.khuonXuatId ?? null);
  const tenKhachCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.tenKhach ?? null);
  const ngayChupCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.ngayChup ?? null);
  const thuMucGocCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.thuMucGoc[0] ?? null);
  const suaBuoi = useStore((x) => x.suaBuoi);
  const buoiIdHienTai = useStore((x) => x.buoiId);
  const onKhuonXuatIdChange = React.useCallback(
    (id: string | null) => {
      if (buoiIdHienTai) suaBuoi(buoiIdHienTai, { khuonXuatId: id });
    },
    [buoiIdHienTai, suaBuoi],
  );
  /* `useMemo` BẮT BUỘC: object literal mới mỗi lượt render phá `React.memo` của
     `ExportDialogHost`. Không mở buổi nào ⇒ `undefined`. */
  const goiYBuoi = React.useMemo(
    () =>
      buoiIdHienTai
        ? {
            tenKhach: tenKhachCuaBuoi ?? undefined,
            ngayChup: ngayChupCuaBuoi ?? undefined,
            khuonXuatId: khuonXuatIdCuaBuoi,
            thuMucGoc: thuMucGocCuaBuoi,
          }
        : undefined,
    [buoiIdHienTai, tenKhachCuaBuoi, ngayChupCuaBuoi, khuonXuatIdCuaBuoi, thuMucGocCuaBuoi],
  );

  const onProgress = React.useCallback((progress: ExportProgress | null) => {
    /* Lô của HỘP THOẠI Xuất hỏng (mục 15) — đường xuất thứ hai, và nó KHÔNG đi qua `s.job` của
       store (job sống trong state cục bộ của `ExportDialog`, xem đầu `exportRunState.ts`). Nên
       phải nghe ở đúng đây, không thì lô 300 ảnh hỏng từ hộp thoại là lô duy nhất im lặng.
       `ghiNhanSuCo` tự bỏ qua khi đã có sự cố đang chờ, nên không cần cờ chống lặp thứ hai. */
    if (progress && progress.state === 'failed') {
      ghiNhanSuCo('lo-xuat-hong', { daXong: progress.done, tong: progress.total });
    }
    setDialogExportSnapshot(
      progress && !isJobTerminal(progress.state)
        ? {
            state: progress.state,
            done: progress.done,
            total: progress.total,
            frac: progress.frac ?? 0,
            /* CHUYỀN TIẾP `soFile`: `ExportDialog` tính và bắn nó, `DialogExportSnapshot` khai chỗ
               nhận — chặng này phải chuyền để hợp đồng đã khai là hợp đồng có thật (badge hiện vẽ %
               theo `done`/`total`; ai thêm «… / N file» vào badge sẽ cần nó). */
            soFile: progress.soFile,
          }
        : null,
    );
  }, []);

  return (
    <ExportDialog
      open={open}
      onClose={onClose}
      photos={photos}
      outputDir={outputDir}
      settings={settings}
      onSettingsChange={setExportSettings}
      onChooseOutputDir={onChooseOutputDir}
      onOutputDirChange={setOutputDir}
      onProgress={onProgress}
      scope={scope}
      onScopeChange={setScope}
      scopeCounts={scopeCounts}
      scopeThumbs={scopeThumbs}
      keptOnly={keptOnly}
      onKeptOnlyChange={setKeptOnly}
      keptCount={keptCount}
      keptTotal={rawScopeIds.length}
      onRevealPath={onRevealPath}
      onJobStarted={onJobStarted}
      goiYBuoi={goiYBuoi}
      onKhuonXuatIdChange={onKhuonXuatIdChange}
    />
  );
});

/**
 * DANH SÁCH TRẮNG của <App> — mọi khoá store mà vỏ app đọc khi render, và CHỈ những khoá đó.
 * Thêm một khoá vào đây là nhận rằng mỗi lần nó đổi thì cả cây vẽ lại; thứ đổi theo px kéo
 * (pan/zoom/previewState/hoverSlider/bgSpotRadius…) thì KHÔNG được vào — xem `<ViewerPan>`.
 * `canUndo`/`canRedo` là boolean thay cho cả mảng `history`: bảng lịch sử tự đọc mảng.
 */
function selectAppState(x: RetouchStore) {
  return {
    theme: x.theme,
    workspace: x.workspace,
    photos: x.photos,
    photoIds: x.photoIds,
    photoId: x.photoId,
    selectedIds: x.selectedIds,
    section: x.section,
    cropEditing: x.cropEditing,
    viewMode: x.viewMode,
    faceGeom: x.faceGeom,
    faceOverlay: x.faceOverlay,
    overlayLayers: x.overlayLayers,
    groupBypassed: x.groupBypassed,
    openGroups: x.openGroups,
    isControlCenterOpen: x.isControlCenterOpen,
    isCopyEditsOpen: x.isCopyEditsOpen,
    bgSpotPick: x.bgSpotPick,
    canUndo: selectCanUndo(x),
    canRedo: selectCanRedo(x),
    // Sức khoẻ engine — MỘT nguồn cho header + khung xem (RT-05); đổi theo sống/chết, không theo px.
    health: x.health,
    healthState: x.healthState,
    // action — ổn định theo đời store
    setControlCenterOpen: x.setControlCenterOpen,
    setParam: x.setParam,
    // HM-RT-15 pha 2b — ô «—» của thanh khi chỉnh cùng lúc: cờ chế độ + hàm hỏi lười (không state).
    chinhDongLoat: x.chinhDongLoat,
    lechNhom: x.lechNhom,
    pushToast: x.pushToast,
    invalidateSessions: x.invalidateSessions,
    toggleTheme: x.toggleTheme,
    requestPreview: x.requestPreview,
    checkHealth: x.checkHealth,
    setViewMode: x.setViewMode,
    setOverlayLayers: x.setOverlayLayers,
    selectPhoto: x.selectPhoto,
    undo: x.undo,
    redo: x.redo,
    toggleGroupOpen: x.toggleGroupOpen,
    toggleBypass: x.toggleBypass,
    startExport: x.startExport,
    startCollage: x.startCollage,
    startBlankCanvas: x.startBlankCanvas,
    setWorkspace: x.setWorkspace,
    setSubject: x.setSubject,
    setSection: x.setSection,
    setFaceOverlay: x.setFaceOverlay,
    setExportOpen: x.setExportOpen,
    resetGroup: x.resetGroup,
    removePhoto: x.removePhoto,
    reloadPhoto: x.reloadPhoto,
    loadTuning: x.loadTuning,
    loadPresets: x.loadPresets,
    clearAllEdits: x.clearAllEdits,
  };
}

/**
 * NÚT ALBUM CỦA DẢI BUỔI CHỤP — thành component riêng để nó ĐỌC ĐƯỢC `useHeaderHep()`.
 *
 * `<App>` dựng node này rồi cắm qua ổ `buoiSlot`, nhưng node RENDER bên trong `<header>`, nên
 * hook context phải được gọi ở đây chứ không ở thân `<App>` (ở đó nó luôn trả `false`, vì `<App>`
 * đứng NGOÀI provider).
 *
 * Thanh hẹp thì nút bỏ chữ, giữ icon — 82px xuống 32px, và 50px ấy là một phần của khoản phải
 * nhường để nút XUẤT không rơi ra ngoài ở 1024px (xem `NGUONG_HEADER_HEP` trong `Header.tsx`).
 * Chữ mất đi KHÔNG mất nghĩa: `aria-label` và `title` vẫn nói «Album», nên trình đọc màn hình và
 * người rê chuột đều thấy nguyên. Dùng `<IconButton>` chứ không phải `<Button>` không-children:
 * một nút tròn 32px là hình dạng mà mọi nút chỉ-icon khác trên thanh này đang mang.
 */
function NutAlbum(): React.ReactElement {
  const t = useT();
  const hep = useHeaderHep();
  /* NÚT NÀY LÀ CÔNG TẮC CHẾ ĐỘ, không chỉ là một cửa vào: màn Album phủ dưới header, nên
     `aria-pressed` + nền brand-tint nói «đang ở Album»; bấm lại là về Retouch — cùng đường với nút
     «‹» ở danh sách, và tự lưu đã chốt trước khi rời (`dongManAlbum`). */
  const dangMo = useAlbumStore((s) => s.dangMo);
  const bam = () =>
    dangMo ? useAlbumStore.getState().dongManAlbum() : useAlbumStore.getState().moManAlbum();
  const lop = dangMo ? 'border-brand-line bg-brand-tint text-brand' : undefined;
  const title = dangMo
    ? t('Back to Retouch (Esc)')
    : t('Album — lay the kept photos of the shoot onto printable pages');
  /* MŨI TÊN QUAY LẠI, ĐỨNG KẾ NÚT TAB khi đang trong Album. Hai nấc lùi: đang mở một quyển ⇒ về
     danh sách; đang ở danh sách ⇒ về Retouch — cùng đường mà phím Escape đi. */
  const trongQuyen = useAlbumStore((x) => x.album !== null);
  const nutLui = dangMo ? (
    <IconButton
      variant="ghost"
      aria-label={trongQuyen ? t('All albums') : t('Back to Retouch')}
      title={trongQuyen ? t('Back to all albums (Esc)') : t('Back to Retouch (Esc)')}
      onClick={() =>
        trongQuyen
          ? useAlbumStore.getState().dongAlbum()
          : useAlbumStore.getState().dongManAlbum()
      }
    >
      <ArrowLeft />
    </IconButton>
  ) : null;

  return hep ? (
    <>
    {nutLui}
    <IconButton
      variant="secondary"
      aria-label={t('Album')}
      aria-pressed={dangMo}
      title={title}
      className={lop}
      onClick={bam}
    >
      <BookOpen />
    </IconButton>
    </>
  ) : (
    <>
    {nutLui}
    <Button
      variant="secondary"
      size="sm"
      icon={<BookOpen />}
      aria-pressed={dangMo}
      title={title}
      className={lop}
      onClick={bam}
    >
      {t('Album')}
    </Button>
    </>
  );
}

export function App(): React.ReactElement {
  /* Tên panel, tooltip nút lưu preset và hai toast do <App> tự đẩy — tất cả là chữ người dùng
     thấy, nên đi qua i18n. Toast do STORE đẩy ra thì dịch ở chỗ RENDER toast, xem `Shell`. */
  const t = useT();

  // DANH SÁCH TRẮNG những khoá <App> thật sự đọc — không phải «cả store trừ vài khoá»: cách ấy để
  // mọi khoá mới thêm vào store TỰ ĐỘNG kéo <App> theo (đo 6–12 ms vẽ lại cả cây cho một giá trị
  // chỉ stage đọc). Thứ tần số cao (`pan` ~120 lần/giây, `zoom`, `previewState`…) đi thẳng xuống
  // `<ViewerPan>` bằng selector một trường; `isExportOpen`/`exportSettings` do `<ExportDialogHost>`
  // tự đọc. Action ổn định theo đời store nên nằm chung danh sách không tốn gì.
  const s = useStore(useShallow(selectAppState));
  /* Dải phim: selector CÓ NHỚ — trả đúng mảng cũ khi 9 trường nhận diện của mọi ảnh không đổi,
     để `React.memo(Filmstrip)` bỏ qua cả lượt khi chỉ `params` của tấm đang kéo thay đổi. Xem
     `lib/filmstripList.ts`. Một bộ nhớ cho mỗi <App> (useState lazy), không chia sẻ module-level. */
  const [selectFilmstrip] = React.useState(makeFilmstripSelector);
  const stripPhotos = useStore(selectFilmstrip);
  /* Chế độ lưới (UX-11) — đăng ký RIÊNG một boolean thay vì nhét vào `selectAppState`: nó đổi
     theo một cú bấm phím G, hiếm, và giữ nó ngoài bản đăng ký lớn thì lý do vẽ lại của <App>
     vẫn đọc được từng dòng. */
  const gridMode = useStore((x) => x.gridMode);

  // Theo dõi tùy chọn sáng/tối của HỆ ĐIỀU HÀNH, để chọn 'system' hiển thị đúng icon.
  const [systemTheme, setSystemTheme] = React.useState<'light' | 'dark'>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );
  React.useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSystemTheme(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const activeTheme = s.theme === 'system' ? systemTheme : s.theme;

  // ÁP theme xuống DOM. `index.css` định nghĩa token theo `:root[data-theme='light'|'dark']`,
  // nên nếu KHÔNG có effect này thì không đoạn code nào từng ghi `data-theme` — `toggleTheme`
  // đổi state của store mà chẳng ai đọc, và app kẹt vĩnh viễn ở chế độ tối.
  React.useEffect(() => {
    document.documentElement.dataset.theme = activeTheme;
    // Cho biết trang hỗ trợ cả hai, để thanh cuộn và ô nhập của trình duyệt vẽ theo đúng nền.
    document.documentElement.style.colorScheme = activeTheme;
    /* ÁP LẠI MÀU CHỦ ĐẠO THEO NỀN MỚI. Năm token brand có hai bộ giá trị (nền sáng / nền tối, xem
       `mauThuongHieu.ts`); quên dòng này là bộ của nền cũ dính lại và chữ trên tint đọc không ra. */
    apMau(undefined, activeTheme);
  }, [activeTheme]);

  /* ── BUỔI CHỤP (mục 7) — trạng thái của MỘT lần bấm, để ở <App> ─────────────────────────────
     Cùng khuôn `newDocOpen`/`collageOpen`: hộp thoại luôn mounted, chỉ bật/tắt `open`. Không đẩy
     lên store vì nó không phải trạng thái của TÀI LIỆU (không vào undo, không vào preset). */
  const [buoiHop, setBuoiHop] = React.useState<{ open: boolean; cheDo: CheDoBuoi }>({
    open: false,
    cheDo: 'danh-sach',
  });
  const [goiYBuoi, setGoiYBuoi] = React.useState<GoiYBuoiMoi | null>(null);
  /**
   * LÔ VỪA MỞ TỪ THƯ MỤC — nguyên liệu thô để đoán tên khách và ngày chụp.
   *
   * `useRef` chứ không `useState`: nó chỉ được ĐỌC lúc người dùng bấm «Buổi mới», không có một
   * pixel nào trên màn hình phụ thuộc vào nó, và một `setState` ở cuối mỗi lần nạp ảnh là một
   * lượt vẽ cả cây trả cho không gì cả.
   */
  const loVuaMo = React.useRef<{ goc: string | null; anhIds: string[] } | null>(null);

  /**
   * Mở hộp «Buổi mới» — và ĐOÁN ba thứ ngay tại đây, muộn nhất có thể.
   *
   * Muộn là cố ý: ngày chụp tốt nhất nằm trong EXIF (`analysis.exif.shot_at`), mà `/analyze`
   * chạy sau ~1 s nhàn rỗi kể từ lúc ảnh được mở. Đoán lúc TOAST hiện ra thì gần như luôn trượt
   * EXIF; đoán lúc người dùng bấm nút thì hầu như luôn có. Trượt cả ba nguồn thì rơi về hôm nay
   * — người dùng sửa một ô ngày dễ hơn nhiều so với phát hiện một ngày sai.
   */
  const moBuoiMoi = React.useCallback(() => {
    const store = useStore.getState();
    const lo = loVuaMo.current;
    // Lọc lại theo thư viện HIỆN TẠI: người dùng có thể đã gỡ bớt ảnh giữa lúc nạp và lúc bấm.
    const anhIds = (lo?.anhIds ?? []).filter((id) => store.photos[id]);
    /* Không có lô nào vừa nạp (bấm «Buổi mới» giữa một phiên đã khôi phục từ hôm qua) thì đoán
       thư mục gốc từ CHÍNH những ảnh đang mở. Thiếu vế này thì buổi tạo kiểu ấy không nhớ được
       thư mục nào, và «Mở lại thư mục của buổi» — cả lý do tồn tại của hành vi (d) — không bao
       giờ hiện ra. Ảnh canvas/collage có `path` rỗng nên tự rơi ra ngoài (`thuMucChung` lọc). */
    const goc =
      lo?.goc ??
      thuMucChung((anhIds.length ? anhIds : store.photoIds).map((id) => store.photos[id]?.path ?? ''));
    const ten = goc ? tenThuMuc(goc) : '';
    let shotAt: unknown = null;
    for (const id of anhIds.length ? anhIds : store.photoIds) {
      const exif = store.photos[id]?.analysis?.exif;
      if (exif && typeof exif === 'object') {
        const v = (exif as Record<string, unknown>).shot_at;
        if (typeof v === 'string') {
          shotAt = v;
          break;
        }
      }
    }
    setGoiYBuoi({
      tenKhach: doanTenKhach(ten),
      ngayChup: ngayTuExif(shotAt) ?? ngayTuTenThuMuc(ten) ?? homNay(),
      thuMucGoc: goc ? [goc] : [],
      anhIds,
    });
    setBuoiHop({ open: true, cheDo: 'moi' });
  }, []);

  /**
   * SAU MỖI LÔ ẢNH VỪA NẠP — mời, KHÔNG ÉP (bất biến của cả tính năng).
   *
   * Hai lời mời, cả hai là TOAST CÓ NÚT (`Toast.action`, RT-11), tự tan sau 6 s, không chặn một
   * cú bấm nào:
   *   · chưa mở buổi nào ⇒ «gộp lô này thành một buổi?»
   *   · đang mở một buổi CÓ preset mặc định ⇒ «áp preset ấy cho lô vừa vào?»
   * Không bao giờ cả hai cùng lúc — chúng loại trừ nhau theo định nghĩa.
   *
   * VÌ SAO KHÔNG PHẢI MỘT HỘP THOẠI: mở một thư mục để xem nhanh vài tấm là việc làm mười lần
   * một ngày, và một hộp thoại hỏi tên khách chắn giữa đường mười lần một ngày sẽ bị bấm-Huỷ
   * theo phản xạ trong tuần đầu — sau đó tính năng coi như không tồn tại.
   */
  const moiVeBuoi = React.useCallback(
    (paths: string[]) => {
      const store = useStore.getState();
      const buoi = timBuoi(store.buois, store.buoiId);

      if (!buoi) {
        const goc = thuMucChung(paths);
        loVuaMo.current = { goc, anhIds: paths };
        // Không đoán nổi thư mục (kéo-thả vài file lẻ từ nhiều chỗ) thì vẫn mời — chỉ là phiếu
        // mở ra với ô tên trống. Im lặng ở đây là giấu mất đường vào tính năng.
        store.pushToast(
          'ok',
          goc
            ? t('Opened {n} photos from «{folder}».', { n: paths.length, folder: tenThuMuc(goc) })
            : t('Opened {n} photos.', { n: paths.length }),
          { action: { label: t('Make it a shoot'), onClick: moBuoiMoi } },
        );
        return;
      }

      /* Đang trong một buổi: nhớ thêm thư mục mới vào buổi (thẻ nhớ thứ hai) — im lặng, vì đó là
         thứ người dùng vừa làm chứ không phải một quyết định mới. */
      const goc = thuMucChung(paths);
      if (goc && !buoi.thuMucGoc.includes(goc)) {
        store.suaBuoi(buoi.id, { thuMucGoc: [...buoi.thuMucGoc, goc] });
      }

      const preset = buoi.presetMacDinh
        ? store.presets.find((p) => p.id === buoi.presetMacDinh)
        : undefined;
      if (!preset) return;
      store.pushToast(
        'ok',
        t('{n} photos joined «{shoot}».', { n: paths.length, shoot: buoi.tenKhach || t('Untitled shoot') }),
        {
          action: {
            label: t('Apply «{preset}»', { preset: preset.name }),
            /* Áp lên ĐÚNG lô vừa nạp, không lên `selectedIds` — xem docstring
               `applyTabPresetToSelected`: mượn tạm lựa chọn là mượn tạm cả LÔ XUẤT. */
            onClick: () => useStore.getState().applyTabPresetToSelected(preset.id, paths),
          },
        },
      );
    },
    [t, moBuoiMoi],
  );

  const suaBuoiDangMo = React.useCallback(() => setBuoiHop({ open: true, cheDo: 'sua' }), []);
  const quanLyBuoi = React.useCallback(() => setBuoiHop({ open: true, cheDo: 'danh-sach' }), []);
  const dongBuoiHop = React.useCallback(() => setBuoiHop((v) => ({ ...v, open: false })), []);

  // Mở hộp thoại hệ thống rồi nạp kết quả. Bản trình duyệt phải truyền nội dung từng ảnh nên
  // có thể mất vài giây — báo tiến độ, im lặng ở đây trông y như bấm nút không ăn.
  const pick = React.useCallback(
    // `{ paths }` là lô ĐƯỜNG DẪN của một cú thả trên bản cài — bọc trong object chứ không nhận
    // thẳng `string[]`, vì `Array.isArray` không phân biệt được nó với lô `File[]` của bản web
    // và hai lô đó đi hai đường khác hẳn nhau.
    async (source: 'files' | 'folder' | File[] | { paths: string[] }) => {
      let toast: string | null = null;
      try {
        const load =
          Array.isArray(source)
            ? (p: (d: number, t: number) => void) => importDropped(source, p)
            : typeof source === 'object'
              ? () => droppedPaths(source.paths)
              : source === 'folder'
              ? pickFolder
              : pickFiles;
        /* Đọc store bằng `getState()` chứ không qua `s`: `s` là object mới mỗi khi một khoá đăng ký
           đổi, mà `pick` nằm trong deps của mọi callback đưa xuống dải phim — `pick` đổi là
           `React.memo(Filmstrip)` vô dụng. Callback này giờ ổn định cả đời <App>. */
        const store = useStore.getState();
        const { paths, projects, cancelled, fromSubfolders, truncated } = await load((done, total) => {
          // Chỉ báo MỘT lần, khi biết lô này đủ lớn để phải chờ. Bản desktop không bao giờ gọi
          // vào đây (nó lấy đường dẫn, không truyền nội dung), nên toast này chỉ hiện ở bản dev.
          if (done === 0 && total > 1) toast = store.pushToast('warn', t('Loading {n} photos…', { n: total }));
        });
        if (toast) store.dismissToast(toast);
        if (cancelled) return; // bấm Cancel — không phải lỗi, không báo gì
        if (!paths.length && !projects.length) {
          /* RT-03: «0 ảnh» KHÁC Cancel. Bản cũ cho hai ca đi chung nhánh im lặng, nên chọn/thả một
             thư mục không ảnh là app trông như hỏng — người dùng thử lại ba lần. */
          store.pushToast('warn', t('No photos found there — the folder (and two levels of subfolders) has no JPG/PNG/TIFF/HEIC files.'));
          return;
        }
        if (fromSubfolders) {
          store.pushToast('ok', t('Top level had no photos — gathered {n} photos from {m} subfolders.', { n: paths.length, m: fromSubfolders }));
        }
        if (truncated) {
          store.pushToast('warn', t('That folder holds more than 2000 photos — only the first 2000 were loaded. Open a subfolder for the rest.'));
        }
        if (paths.length) {
          store.addPhotos(paths);
          // `addPhotos` cố tình KHÔNG tải gì. Không mở ảnh đầu ra thì filmstrip đầy ảnh mà khung
          // xem vẫn rỗng, và người dùng tưởng việc nạp đã hỏng.
          if (!useStore.getState().photoId) store.selectPhoto(paths[0]);
          moiVeBuoi(paths);
        }
        // FILE DỰ ÁN `.retouchdesign` — SAU lô ảnh, để canvas vừa mở là thứ đang hiện trên khung
        // (openProject tự chọn nó); từng file một, một file hỏng không chặn các file lành.
        for (const f of projects) {
          try {
            const { spec, doc } = await parseProjectFile(f);
            // R03: ảnh nhúng ghi qua `/import` TRƯỚC khi mở — tự-lưu phiên giữ được chúng qua lần mở lại app.
            // Không ghi được ⇒ không mở (một canvas mà mở lại app là mất ảnh thì đừng dựng ra).
            await giuAnhCuaDoc(doc, 'project').catch((e: unknown) => {
              throw new Error(t('{file} was not opened — its images could not be saved for this session ({reason}).', { file: f.name, reason: e instanceof Error ? e.message : String(e) }));
            });
            store.openProject(spec, doc);
          } catch (e) {
            store.pushToast('error', e instanceof Error ? e.message : String(e));
          }
        }
      } catch (e) {
        const store = useStore.getState();
        if (toast) store.dismissToast(toast);
        store.pushToast('error', e instanceof Error ? e.message : String(e));
      }
    },
    [t, moiVeBuoi],
  );

  /**
   * MỞ LẠI THƯ MỤC CỦA MỘT BUỔI — hành vi đích (d) khi phiên đã bị xoá.
   *
   * `chonBuoi` TRƯỚC rồi mới nạp, và thứ tự đó là cả cơ chế: `addPhotos` dán nhãn buổi ĐANG MỞ
   * lên ảnh mới và dựng lại cờ cull đã nhớ theo đường dẫn (xem `addPhotos` bên store). Nạp trước
   * rồi mới chọn buổi là 300 tấm ảnh không nhãn, cờ trắng — đúng cái mất mát mà buổi chụp sinh
   * ra để chặn.
   */
  const moThuMucBuoi = React.useCallback(
    (buoi: BuoiChup) => {
      useStore.getState().chonBuoi(buoi.id);
      if (buoi.thuMucGoc.length === 0) return;
      void pick({ paths: buoi.thuMucGoc });
    },
    [pick],
  );

  /* CÚ THẢ: router ở `lib/dropRouter.ts` hit-test ra vùng, trượt thì rơi về vùng mặc định của
     workspace (Retouch: `retouch-photos`, do `Viewer` đăng ký). App không nghe drop, chỉ CẤP hai
     đường nạp cho Viewer (`onDropFiles` bản web, `onDropPaths` bản cài) ở chỗ mount bên dưới. */

  // MÀN KHỞI ĐỘNG §1 — «Start from Blank» → «Blank Canvas» → hộp thoại New Document.
  //
  // ĐIỂM NỐI (đã sống, không còn stub): luồng Blank Canvas do một luồng khác dựng —
  // `store.startBlankCanvas(spec)` (tạo một tài liệu canvas KHÔNG có path, tự bật tab Design) và
  // `NewDocumentDialog` (thu KHỔ + NỀN, trả về một `CanvasSpec`). Cả hai đã có, nên «Blank Canvas»
  // MỞ hộp thoại đó; xác nhận trong hộp thoại mới gọi `startBlankCanvas`.
  //
  // Trạng thái mở giữ CỤC BỘ ở App, đúng khuôn `NewDocumentDialog` đã chốt ("người gọi giữ mounted,
  // chỉ bật/tắt open"). Không đẩy lên store: nó là trạng thái của MỘT lần bấm, không phải của tài
  // liệu, nên không vào undo/preset — cùng lẽ với `split` của Viewer.
  const [newDocOpen, setNewDocOpen] = React.useState(false);
  const openNewDocument = React.useCallback(() => setNewDocOpen(true), []);

  // CHÉP CHỈNH SỬA (RT-09): cờ mở nằm ở STORE (không như hai hộp trên) vì ⌘⇧C sống trong
  // useShortcuts — hook đó đọc store, không nhận prop từ App. Hai callback ổn định để
  // `React.memo(Filmstrip)` không vỡ.
  const openCopyEdits = React.useCallback(() => useStore.getState().setCopyEditsOpen(true), []);
  const closeCopyEdits = React.useCallback(() => useStore.getState().setCopyEditsOpen(false), []);
  const copyEditsFromDialog = React.useCallback(
    (sections: SectionId[], cheDo: 'gan' | 'cong') => useStore.getState().copyEdits(sections, cheDo),
    [],
  );

  // COLLAGE — trạng thái của MỘT cú bấm, cục bộ ở App, không vào store/undo. «Collage» trong
  // StartPopover (header + footer) mở nó; xác nhận mới gọi `startCollage(doc)`.
  const [collageOpen, setCollageOpen] = React.useState(false);
  const openCollage = React.useCallback(() => setCollageOpen(true), []);

  /* Callback ỔN ĐỊNH cho dải phim (PF-02) — đọc store bằng `getState()` lúc bấm, không đóng gói `s`. */
  const onStripSelect = React.useCallback((id: string, mode: ThumbSelectMode) => {
    const store = useStore.getState();
    if (mode === 'range') store.selectRangeTo(id);
    else if (mode === 'toggle') store.toggleSelected(id, true);
    else store.selectPhoto(id);
  }, []);
  const addPhotosFromStrip = React.useCallback(() => void pick('files'), [pick]);
  const openFolderFromStrip = React.useCallback(() => void pick('folder'), [pick]);
  const onStripRate = React.useCallback(
    (id: string, n: number) => useStore.getState().setRating(id, n as never),
    [],
  );
  const toggleCompare = React.useCallback(() => {
    const store = useStore.getState();
    store.setViewMode(store.viewMode === 'split' ? 'after' : 'split');
  }, []);

  /* ── CULL (UX-11): hai nút cờ trên dải phim nhắm CÙNG MỘT LÔ với phím P/X ─────────────────
     Đi qua `cullTargetIds()` chứ không qua «tấm đang mở» như nút sao ngay cạnh, và đó là một
     khác biệt cố ý: sao là lời nhận xét về MỘT tấm, cờ giữ/loại là quyết định về một ĐỐNG. Đại
     ca chọn 40 tấm rồi bấm nút cờ mà chỉ một tấm ăn cờ thì phải bấm 40 lần — đúng cái việc mà
     tính năng này sinh ra để bỏ đi. Chip «{n} đang chọn» đứng ngay bên trái hai nút này nên số
     ảnh sắp ăn cờ luôn đọc được trước khi bấm.

     `getState()` trong thân, deps rỗng: hai callback này ổn định CẢ ĐỜI <App> — điều kiện để
     `React.memo(Filmstrip)` còn tác dụng (một arrow viết tại chỗ trong JSX là N ô vẽ lại theo
     mỗi lượt render của App). */
  const togglePickBatch = React.useCallback(() => {
    const store = useStore.getState();
    store.togglePick(store.cullTargetIds());
  }, []);
  const toggleRejectBatch = React.useCallback(() => {
    const store = useStore.getState();
    store.toggleReject(store.cullTargetIds());
  }, []);

  // VÀO / RA MỘT CHẾ ĐỘ CẦN KHUNG CHƯA CẮT thì PHẢI VẼ LẠI.
  //
  // Đây là lần DUY NHẤT một thay đổi giao diện làm đổi pixel: `skipCrop` bật khi đang biên tập
  // crop HOẶC đang cầm cọ rà phông (hai công cụ cần toàn khung — xem `skipCropNow` bên
  // `usePreviewScheduler`). Không có effect này thì bấm APPLY (hay buông cọ) xong khung xem vẫn
  // hiện ảnh CHƯA cắt cho tới khi người dùng đụng vào một thanh trượt nào đó.
  //
  // CHỈ xin render khi ảnh THẬT SỰ có phép cắt: `cropSignature === null` nghĩa là hai chế độ cho ra
  // cùng pixel. `changed: {'crop'}` để `debounceFor()` xếp nó vào đúng nhóm chi phí.
  //
  // PHẢI khớp từng vế với `skipCropNow()` bên `usePreviewScheduler` — lệch nhau là hỏng IM LẶNG.
  // Hai vế khó dùng chung hàm: `coCuaTab()` (`store/nhaCo.ts`) và `hopChieuNet()`
  // (`lib/khungNet.ts`); chỉ vế `section === 'crop' && cropEditing` là chép tay, một dòng ở cả hai.
  // Chỉ đọc HAI giá trị này ở mức `App` (đổi theo cú bấm); cỡ cọ và cường độ (~120 sự kiện/giây)
  // ở lại trong `ViewerPan`.
  const holdingHeal = useHealStore((x) => x.tool) !== 'off';
  const holdingLiquify = useToolStore((x) => x.liquifyOn);
  /* Đọc cả TÊN nhóm chứ không chỉ true/false: nút Cọ trên tiêu đề nhóm cần biết nhóm NÀO đang
     cầm để sáng đúng một nút. Vẫn là giá trị đổi theo cú bấm, không phải theo px kéo. */
  const holdingMaskGroup = useToolStore((x) => x.maskGroup);
  const holdingWbPick = useToolStore((x) => x.wbPick);
  const holdingTat = useToolStore((x) => x.tat) !== null;
  const aiImageFullFrame = useToolStore((x) => x.aiImageFullFrame);
  /* Cỡ cọ — tab AI đọc nó qua `aiErase.radius` để có một thanh trượt nhìn thấy được cho cây cọ
     mà tới nay chỉ đổi cỡ bằng phím `[` `]`. Selector nguyên thuỷ, đúng §I-bis-3. */
  const maskRadius = useToolStore((x) => x.maskRadius);
  /* Nét cọ của tab AI — sổ phiên ngoài React (`lib/aiErase.ts`). Đăng ký ở đây vì `<App>` là
     chỗ duy nhất biết cả cái cọ lẫn cây params, tức chỗ duy nhất bẻ được đường ghi. Một cú đăng
     ký thêm ở tầng này chỉ nổ MỘT lần mỗi nét (lúc nhả tay), không phải mỗi pixel rê chuột. */
  const aiEraseStrokes = useAiEraseStrokes();
  /* COLLAGE KHÔNG CÓ KHUNG CẮT: `cropEditing` khởi tạo true nên mở tab Cắt trên collage là
     `uncroppedFrame` bật oan → DesignOverlay tự ẩn layer (luật khung-chưa-cắt) dù collage
     chẳng có CropOverlay nào. Vế `!collageDoc` gỡ đúng ca đó, ảnh thường giữ nguyên. */
  const collageDoc = isCollage(s.photoId ? s.photos[s.photoId] : null);
  /* PHÉP CHIẾU MÀ APP DỰNG ĐƯỢC cho nét cọ — `null` = không dựng được (chỉ còn bám mắt / bám
     chủ thể, và khi khổ ảnh chưa biết). Xem `lib/khungNet.ts`. Đây là nửa RT-03: dựng được thì
     cọ làm việc NGAY TRÊN khung đã biến đổi và không ai phải nhìn ảnh bật về khung gốc.

     `useMemo` theo THAM CHIẾU `params.crop` (cây params bất biến, mọi `setParam` trả cây mới):
     dựng ma trận là vài chục phép nhân, rẻ, nhưng đối tượng MỚI ở mỗi lượt render sẽ phá sạch
     bốn `useMemo` chiếu nét bên `Viewer` — tức đổi hệ lại toàn bộ nét ở MỖI khung hình pan/zoom. */
  const anhDangMo = s.photoId ? s.photos[s.photoId] : null;
  /* `khoAnhGoc` trả một object MỚI ở mỗi lượt render, nên mảng phụ thuộc buộc phải kê hai con
     số `w`/`h` — và khi ấy thân memo lại đọc cả object, tức mảng phụ thuộc nói một đằng thân
     hàm đọc một nẻo. Nay chính `khoGoc` được giữ ổn định theo hai con số ấy: mảng phụ thuộc kê
     đúng cái thân hàm đọc, mà tham chiếu vẫn chỉ đổi khi khổ ảnh thật sự đổi. */
  const khoGocDo = khoAnhGoc(anhDangMo);
  const khoGocW = khoGocDo?.w ?? null;
  const khoGocH = khoGocDo?.h ?? null;
  const khoGoc = React.useMemo(
    () => (khoGocW !== null && khoGocH !== null ? { w: khoGocW, h: khoGocH } : null),
    [khoGocW, khoGocH],
  );
  const cropCuaAnh = anhDangMo?.params.crop ?? null;
  const chieu = React.useMemo(() => chieuNet(cropCuaAnh, khoGoc), [cropCuaAnh, khoGoc]);
  /* Cọ của TAB ĐANG MỞ (RT-02) — cùng cổng `coCuaTab` mà `skipCropNow()` bên scheduler dùng.
     Ba `holding*` ngay trên vẫn phải là selector THẬT: chúng là thứ làm lượt render này nổ khi
     người dùng cầm/nhả cọ; hàm dưới chỉ diễn giải chúng. */
  const camCoTabNay = coCuaTab(s.section, {
    heal: holdingHeal,
    liquify: holdingLiquify,
    maskGroup: holdingMaskGroup,
    bgSpotPick: s.bgSpotPick,
    wbPick: holdingWbPick,
    tat: holdingTat,
  });
  const uncroppedFrame =
    (s.section === 'ai' && aiImageFullFrame) ||
    (s.section === 'crop' && s.cropEditing && !collageDoc) ||
    (chieu === null && camCoTabNay);
  /* VÌ SAO khung vừa nhảy — chỉ tính khi nó THẬT SỰ nhảy vì phép chiếu (không phải khi người
     dùng tự mở tab Cắt), để chip không nói một câu thừa. */
  const viSaoKhungGoc = chieu === null && camCoTabNay
    ? viSaoKhungGocCua(cropCuaAnh, khoGoc)
    : null;
  const firstRun = React.useRef(true);
  React.useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;    // lần mount đầu đã có sẵn một lượt render, đừng xin thêm
      return;
    }
    const p = s.photoId ? s.photos[s.photoId] : null;
    if (p && cropSignature(p.params) !== null) {
      s.requestPreview({ kind: 'commit', changed: new Set(['crop']) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi cờ khung-chưa-cắt LẬT; `s` là cả cây store, kê nó vào là xin preview ở mọi cú sửa
  }, [uncroppedFrame]);

  // MỘT instance duy nhất, mount ở đây. Nhiều instance là nhiều hàng đợi, và luật "tối đa một
  // request /preview đang bay" vỡ ngay — xem ghi chú đầu `usePreviewScheduler`.
  usePreviewScheduler();

  /** Id lô xuất đã báo sự cố — một lô hỏng kể MỘT lần, dù store đổi thêm trăm lần sau đó. */
  const daBaoJob = React.useRef<string | null>(null);
  // Đưa «job ⌘E đang chạy?» sang host Tauri — cửa hỏi-trước-khi-thoát của lib.rs đọc cờ này
  // (job export sống trong engine Python, Rust không tự thấy). Subscribe ngoài render, boolean
  // dedup bên exportRunState nên mỗi lần đổi trạng thái mới có một lời gọi IPC.
  React.useEffect(
    () =>
      useStore.subscribe((state) => {
        setStoreJobRunning(!!state.job && !isJobTerminal(state.job.state));
        /* LÔ XUẤT HỎNG GIỮA CHỪNG (mục 15). Đứng ở ĐÂY chứ không ở trong store vì store có BA
           chỗ đặt `state: 'failed'` (mất liên lạc · engine quên job · engine trả failed) và cả
           ba đều là cùng một tin với người dùng: «lô đang chạy đã dừng, ảnh dở trên đĩa». Một
           chỗ nghe thì không thể sót một trong ba; ba chỗ gọi thì sẽ sót.
           `daBaoJob` chống báo lặp: subscribe bắn theo MỌI thay đổi của store, không chỉ theo
           trạng thái job. */
        const j = state.job;
        if (j && j.state === 'failed' && daBaoJob.current !== j.id) {
          daBaoJob.current = j.id;
          ghiNhanSuCo('lo-xuat-hong', {
            daXong: j.done,
            tong: j.total,
            ...(j.error ? { loi: j.error } : {}),
          });
        }
      }),
    [],
  );

  React.useEffect(() => {
    void s.checkHealth();
    void s.loadTuning();
    // Preset của chín tab, đọc MỘT lần từ thư mục preset của app. Đây là thứ làm cho preset sống
    // qua việc tắt app mở lại — không có lời gọi này thì file vẫn nằm trên đĩa nhưng app không
    // biết, và mục «Preset» hiện rỗng như thể chưa ai lưu gì.
    void s.loadPresets();
    // Tự lưu + khôi phục PHIÊN Retouch. Đứng SAU `usePreviewScheduler()` phía trên — khôi phục có
    // thể `selectPhoto`, và selectPhoto cần scheduler để xin `/preview`. Hàm tự guard module-level
    // nên StrictMode chạy effect hai lần không lưu/nạp đôi.
    initRetouchSessionPersistence();
    /* Sổ BUỔI CHỤP đi cùng nhịp mount này (mục 7). Đứng SAU `initRetouchSessionPersistence` vì
       nó chờ `retouchRestoreDone` — cái promise chỉ ra đời trong hàm trên. Tự guard
       module-level, nên StrictMode chạy effect hai lần không nạp/ghi đôi. */
    initBuoiChupPersistence();
    /* ALBUM (mục 9, phiên 3) — chỉ cắm hai cái chốt lúc rời app (⌘Q và ⌘H); KHÔNG đọc đĩa ở đây.
       Mục lục album đọc lần đầu lúc người dùng MỞ màn Album (`moManAlbum`): ai không làm album
       thì không trả một lượt đọc đĩa nào, đúng lệ «phiên Cut khôi phục khi Cut hiện ra lần đầu»
       ngay dưới. Tự guard module-level nên StrictMode chạy effect hai lần vẫn vô hại. */
    initAlbumPersistence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Phiên CUT khôi phục khi workspace Cut hiện ra LẦN ĐẦU — không bắt người chỉ dùng Retouch trả
  // giá ffprobe lúc mở app. `restoreCutSession` tự guard (một lần mỗi đời app, chỉ khi store Cut
  // còn trống) nên toggle qua lại hay StrictMode chạy đôi đều vô hại.
  React.useEffect(() => {
    if (s.workspace === 'cut') void restoreCutSession();
  }, [s.workspace]);

  /* Vòng hỏi /health của store chỉ chạy ở Retouch (Cut/Download có chip trạng thái riêng, không
     vẽ engine Python) — xem `startHealthWatch`. */
  React.useEffect(() => (s.workspace === 'retouch' ? startHealthWatch() : undefined), [s.workspace]);

  /* KIỂM THƯ MỤC XUẤT PHỤC HỒI TỪ PHIÊN TRƯỚC. Webview không nhìn được đĩa — thư mục đổi tên/rút
     ổ thì engine mới biết. Hỏi MỘT lần, ở lần /health ok đầu tiên: `/browse` depth 0 trả 404 ⇒ về
     Desktop (null) + toast nói vì sao. Lỗi mạng/engine cũ không có route thì KHÔNG đụng gì — thà
     giữ thư mục cũ còn hơn âm thầm đổi đích vì một lỗi vặt. */
  const outputDirCheckedRef = React.useRef(false);
  React.useEffect(() => {
    if (s.healthState !== 'ok' || outputDirCheckedRef.current) return;
    outputDirCheckedRef.current = true;
    const dir = useStore.getState().outputDir;
    if (!dir) return;
    void apiBrowseFolder(dir, 0).catch((e: unknown) => {
      const status = typeof e === 'object' && e && 'status' in e ? (e as { status?: number }).status : undefined;
      if (status !== 404) return;
      const store = useStore.getState();
      if (store.outputDir !== dir) return; // người dùng đã đổi trong lúc chờ
      store.setOutputDir(null);
      store.pushToast('warn', t('Export folder «{dir}» no longer exists — exports go to Desktop until you pick another.', { dir }));
    });
  }, [s.healthState, t]);

  /* «Khởi động lại engine» từ chip lỗi trên khung xem (RT-05) — cùng đường với nút trong Control
     Center: restart → hỏi lại /health → phiên engine cũ vô hiệu → dựng lại khung đang mở. */
  const restartEngineFromViewer = React.useCallback(async () => {
    const store = useStore.getState();
    const r = await restartEngine();
    if (r === 'busy') {
      store.pushToast('warn', t('An export is still running — wait for it to finish or cancel it before restarting the engine.'));
      return;
    }
    await store.checkHealth();
    if (r === 'up') {
      store.invalidateSessions();
      store.requestPreview({ kind: 'commit', changed: new Set() });
    } else {
      store.pushToast('error', t('The engine did not come back — open Control Center for the reason.'));
    }
  }, [t]);

  const photo = s.photoId ? s.photos[s.photoId] : null;
  const analysis = photo?.analysis ?? null;

  /**
   * BẢN AI ĐANG ĐƯỢC XEM TRÊN KHUNG CHÍNH — bước "áp", KHÔNG PHÁ HUỶ.
   *
   * State CỤC BỘ của `<App>`, không phải của store — một quyết định:
   *   · Ảnh AI là PIXEL MỚI, còn store giữ THAM SỐ; `HistoryEntry` clone `RetouchParams` và không
   *     có chỗ chứa ảnh. Nhét vào store là hỏng nghĩa undo (một phím vừa đổi thanh vừa đổi ảnh).
   *   · Ngoài store thì «áp» không phá huỷ: tham số nguyên vẹn, thôi xem là về đúng ảnh cũ.
   *
   * Gắn kèm `photoId` và so lại lúc đọc, thay vì xoá bằng `useEffect` theo `photoId`: đổi ảnh rồi
   * quay lại là bản AI vẫn còn, không lượt render thừa nào bị xin.
   */
  const [aiPreview, setAiPreview] = React.useState<{ photoId: string; url: string } | null>(null);
  const aiPreviewUrl = aiPreview && aiPreview.photoId === s.photoId ? aiPreview.url : null;

  // Khổ khung mà `crop.rect` sống trong — ảnh GỐC (photo.meta, không phải proxy đang vẽ) sau
  // quarter_turns. `CropOverlay` cần nó để lưới an toàn tỉ lệ không đo nhầm trên khung đã cắt
  // còn hiện tạm khi vừa quay lại tab Crop; `CropPanel` cần bản CHƯA đảo (nó tự đảo theo turns).
  const cropTurns = (() => {
    const raw = photo?.params.crop.quarter_turns;
    return typeof raw === 'number' && Number.isFinite(raw) ? ((Math.round(raw) % 4) + 4) % 4 : 0;
  })();
  const imageAspect =
    photo?.meta && photo.meta.width > 0 && photo.meta.height > 0
      ? photo.meta.width / photo.meta.height
      : null;
  const cropFrameAspect =
    imageAspect !== null ? (cropTurns % 2 === 1 ? 1 / imageAspect : imageAspect) : null;

  const get = React.useCallback<PanelContext['get']>(
    (path) => (photo ? read(photo.params, path) : undefined),
    [photo],
  );
  const set = React.useCallback<PanelContext['set']>(
    (path, value, phase, cach) => s.setParam(path as ParamPath, value, phase, cach),
    [s],
  );
  /* NHÓM CHỈNH CÙNG LÚC (HM-RT-15 pha 2b): chế độ bật + nhóm ≥ 2 ảnh ⇒ panel được hỏi «thanh này có
     lệch trong nhóm không» để hiện «—». Tắt ⇒ `undefined`, mọi thanh vẽ đúng như cũ. Nhóm = đúng tập
     `setParam` lan sang (`nhomDongLoat`). */
  const soAnhNhom = s.chinhDongLoat ? nhomDongLoat(s.selectedIds, s.photoId).length : 0;
  const nhom = React.useMemo<PanelContext['nhom']>(
    () => (soAnhNhom >= 2 ? { soAnh: soAnhNhom, lech: s.lechNhom } : undefined),
    [soAnhNhom, s.lechNhom],
  );

  // Ảnh không có khuôn mặt thì nhóm chân dung KHÔNG bị tắt — người dùng vẫn xem và đặt được
  // giá trị, chỉ là chúng chưa có tác dụng. Tắt đi là giấu mất công việc họ đã làm, và họ sẽ
  // không hiểu vì sao thanh trượt biến mất.
  const noFace = analysis != null && analysis.faces === 0;
  // `makeup` cùng chấm với hai mục kia: mask son/má/mày đều dựng từ landmark, không mặt là
  // không stage nào chạy — nhưng vẫn KHÔNG tắt panel, người dùng vẫn xem được mình đã đặt gì.
  const warnings = noFace
    ? {
        portrait: 'No face detected in this photo',
        makeup: 'No face detected in this photo',
        reshape: 'No face detected in this photo',
      }
    : undefined;

  // BLANK CANVAS: 6 tab pixel/mặt bị tắt. Nếu tab ĐANG mở nằm trong nhóm tắt (đổi từ một ảnh sang
  // canvas khi đang ở tab Color chẳng hạn) thì HIỂN THỊ rơi về Design; `s.section` trong store
  // giữ NGUYÊN để quay lại một ảnh thật vẫn đúng tab cũ. Panel + Rail + tiêu đề đọc
  // `effectiveSection`, còn mọi thứ khác (crop/spot theo `s.section`) vốn đã bị canvas vô hiệu.
  const isCanvasDoc = isCanvas(photo);
  const disabledSections = isCanvasDoc ? CANVAS_DISABLED_SECTIONS : undefined;
  const effectiveSection: SectionId =
    isCanvasDoc && disabledSections?.[s.section] ? 'design' : s.section;

  const Panel = PANELS[effectiveSection];

  // Lô export — cùng một hàm với `<ExportDialogHost>`, xem `exportBatchIds`.
  const exportIds = exportBatchIds(s.selectedIds, s.photoId);

  /* ── DỮ LIỆU MỒI CHO HỘP THOẠI COLLAGE ─────────────────────────────────────────────────
     «Theo ảnh đầu tiên» (câu 8): khổ của ảnh THẬT đầu tiên đã đo được meta; thư viện có ảnh mà
     chưa tấm nào đo → fallback 2048×2560 (vẫn hiện chip — người dùng không phải chờ một lượt
     /preview mới tạo được collage); thư viện rỗng → null, chip ẩn và mặc định rơi về Feed. */
  const collageFirstSize = React.useMemo(() => {
    let hasPhoto = false;
    for (const id of s.photoIds) {
      const p = s.photos[id];
      if (!p || isCanvas(p)) continue;
      hasPhoto = true;
      if (p.meta && p.meta.width > 0 && p.meta.height > 0) {
        return { w: p.meta.width, h: p.meta.height };
      }
    }
    return hasPhoto ? FALLBACK_FIRST_SIZE : null;
  }, [s.photoIds, s.photos]);
  /* Ảnh rót vào ô (câu 3): ĐÚNG thứ tự chọn ở dải phim (`toggleSelected` nối đuôi nên
     `selectedIds` chính LÀ thứ tự chọn), lọc canvas/collage — chỉ ảnh thật vào ô được. */
  const collageSeedIds = React.useMemo(
    () =>
      s.selectedIds.filter((id) => {
        const p = s.photos[id];
        return !!p && !isCanvas(p);
      }),
    [s.selectedIds, s.photos],
  );

  /* ── CHỖ NỐI CÁC WORKSPACE ──────────────────────────────────────────────────────────────────
   * Header là CỦA CHUNG: cùng logo, cùng toggle workspace, cùng ba nút cách-nhìn (Control Center ·
   * VI/EN · sáng/tối). Cut cắm ba ổ: wordmark, chip trạng thái riêng thay chip engine Python, và
   * cụm nút của nó thay cụm Retouch. Ba prop (theme, onToggleTheme, onOpenControlCenter) vẫn truyền
   * vì `useShortcuts` trong Header cho ⌘, đi qua ở Cut. Control Center ở Cut: không lớp phủ khuôn
   * mặt, bơm mục «Workspace Cut» mở sẵn. Bảng phím `?` của Retouch không mount ở Cut — hai bảng
   * cùng nghe một phím là đè nhau. */
  /* ĐỔI WORKSPACE KHI CUT/DOWNLOAD ĐANG CHẠY VIỆC DÀI: TỪ CHỐI, NÓI LÝ DO. Mỗi bên chỉ mount khi
     được chọn, và hộp RENDER của Cut / hàng tải của Download ABORT tiến trình khi unmount — đổi giữa
     chừng là giết lô đang ghi. Chặn ở chính cái toggle rẻ hơn mọi cách «treo» hai cây; toast nói
     đúng vì sao. Bức tranh Fast Cut hiện hành ở `docs/WS-FAST-CUT.md`. */
  const switchWorkspace = (next: Workspace) => {
    if (next === s.workspace) return;
    if (s.workspace === 'cut' && isCutBatchRunning()) {
      s.pushToast('warn', t('A render batch is still writing clips — stop it or let it finish before switching workspace.'));
      return;
    }
    /* RETOUCH ĐANG XUẤT THÌ VẪN ĐƯỢC ĐỔI WORKSPACE: `ExportDialogHost` đứng ở TẦNG APP (xem
       `withExportHost` ngay dưới), ngoài ba nhánh workspace — job chạy trên engine, host vẫn nghe
       SSE, toast kết thúc tới ở mọi workspace. Lô ⌘E (`s.job`) sống trong store nên không cần chặn.
       Cut và Download VẪN chặn khi chính chúng bận (ffmpeg/yt-dlp bị ABORT khi unmount). Guard
       ⌘Q/restart engine: `isDialogExportRunning()`/`setStoreJobRunning`. */
    // The same rule for Download: each workspace mounts only while selected, so switching mid-way
    // loses track of a running download batch. Probes do NOT block — killing a few seconds of
    // metadata reading costs nobody anything.
    if (s.workspace === 'download' && isDownloadQueueRunning()) {
      s.pushToast('warn', t('A download is still running — stop it or let it finish before switching workspace.'));
      return;
    }
    s.setWorkspace(next);
  };

  /* ── WORKSPACE DOWNLOAD — nối y khuôn nhánh 'cut': thân tự vẽ nhận Header chung qua prop,
     Control Center + toast qua `overlays`. Không lớp phủ khuôn mặt, không bảng phím `?` của Retouch. */
  /* HỘP THOẠI XUẤT SỐNG NGOÀI CÁC NHÁNH WORKSPACE. Fragment: host ở chỉ số 0, hộp lô dở ở chỉ số
     1, cây workspace ở chỉ số CUỐI — React so theo vị trí + kiểu, nên đổi nhánh chỉ thay con cuối;
     host cùng state `job`/SSE đi qua nguyên vẹn. Host đứng TRƯỚC cây để trong DOM nó nằm trước khay
     toast (cùng z-50, thứ tự DOM quyết định): toast bắn từ hộp thoại phải nổi TRÊN backdrop. */
  const withExportHost = (tree: React.ReactElement): React.ReactElement => (
    <>
      <ExportDialogHost />
      {/* HM-KT-05: hỏi lô xuất bị ngắt giữa chừng — cùng chỗ đứng ngoài ba nhánh workspace, để
          mở app ở Fast Cut vẫn được hỏi. Không có lô dở ⇒ không một node nào. */}
      <LoXuatDoDangHost />
      {tree}
    </>
  );

  if (s.workspace === 'download') {
    const viewControls = (
      <HeaderViewControls
        theme={activeTheme}
        onToggleTheme={s.toggleTheme}
        onOpenControlCenter={() => s.setControlCenterOpen(true)}
      />
    );
    return withExportHost(
      <DownloadWorkspace
        header={
          <Header
            workspace={s.workspace}
            onWorkspaceChange={switchWorkspace}
            wordmark="DOWNLOAD::ENGINE"
            /* KHÔNG chip tên engine cạnh wordmark: hai workspace kia không có, bốn header phải đọc
               ra là một app. Phiên bản yt-dlp / runtime h3 ở Trung tâm cấu hình, tab «Engine & model». */
            actions={<DownloadHeaderActions viewControls={viewControls} />}
            theme={activeTheme}
            onToggleTheme={s.toggleTheme}
            onOpenControlCenter={() => s.setControlCenterOpen(true)}
          />
        }
        overlays={
          <>
            <ControlCenter
              onEngineRestarted={() => {
                void s.checkHealth();
                s.invalidateSessions();
              }}
              open={s.isControlCenterOpen}
              onClose={() => s.setControlCenterOpen(false)}
              ipd={analysis?.ipd}
              onSaved={() => {
                s.invalidateSessions();
                s.requestPreview({ kind: 'tuning' });
              }}
              /* MỘT WORKSPACE MỘT BỘ MỤC: chỉ bơm slot của workspace đang đứng (bấm bánh răng ở
                 Download không phải cuộn qua các nhóm núm da của Retouch); `workspace` là thứ
                 ControlCenter dùng để lọc phần còn lại (bảng phân loại ở khối props của nó). */
              workspace={s.workspace}
              downloadSlot={<DownloadSettingsSection />}
            />
            {/* BẢNG PHÍM TẮT — có ở CẢ BỐN workspace. Đứng TRƯỚC khay toast (thứ tự DOM): toast phải
                nổi trên mọi hộp. */}
            <PhimTatToanApp />
            <ToastViewport placement="top" />
          </>
        }
      />
    );
  }

  /* ── WORKSPACE MINIMAX — nối y khuôn nhánh 'download'. `switchWorkspace` không guard nhánh này:
     bridge H3 sống ngoài cây React, unmount không giết job. Không lớp phủ khuôn mặt, không bảng
     phím `?` của Retouch. */
  if (s.workspace === 'minimax') {
    const viewControls = (
      <HeaderViewControls
        theme={activeTheme}
        onToggleTheme={s.toggleTheme}
        onOpenControlCenter={() => s.setControlCenterOpen(true)}
      />
    );
    return withExportHost(
      <MiniMaxWorkspace
        header={
          <Header
            workspace={s.workspace}
            onWorkspaceChange={switchWorkspace}
            wordmark="MINIMAX::ENGINE"
            /* KHÔNG chip tên engine cạnh wordmark — xem nhánh Download. */
            /* GENERATE VẪN Ở TRONG THÂN (cần ngữ cảnh prompt/mode); ổ `actions` cầm việc ĐƯA VIDEO
               RA KHỎI APP: ba nút cách-nhìn, vạch ngăn, rồi «thiết lập xuất + EXPORT» sát mép phải.
               Cụm Retouch mặc định (undo/mở ảnh/xoá chỉnh sửa) KHÔNG hiện ở workspace không có ảnh. */
            actions={<MiniMaxExportBar viewControls={viewControls} />}
            theme={activeTheme}
            onToggleTheme={s.toggleTheme}
            onOpenControlCenter={() => s.setControlCenterOpen(true)}
          />
        }
        overlays={
          <>
            <ControlCenter
              onEngineRestarted={() => {
                void s.checkHealth();
                s.invalidateSessions();
              }}
              open={s.isControlCenterOpen}
              onClose={() => s.setControlCenterOpen(false)}
              ipd={analysis?.ipd}
              onSaved={() => {
                s.invalidateSessions();
                s.requestPreview({ kind: 'tuning' });
              }}
              /* ENGINE_CONFIG_HUB CỦA MINIMAX — `MiniMaxSettingsSection` theo khuôn
                 CutSettingsSection / DownloadSettingsSection. Mở sẵn vì là thẻ DUY NHẤT của
                 workspace. Cùng luật một-workspace-một-bộ-mục với nhánh Download. */
              workspace={s.workspace}
              minimaxSlot={<MiniMaxSettingsSection />}
            />
            {/* BẢNG PHÍM TẮT — xem nhánh Download. */}
            <PhimTatToanApp />
            <ToastViewport placement="top" />
          </>
        }
      />
    );
  }

  if (s.workspace === 'cut') {
    const viewControls = (
      <HeaderViewControls
        theme={activeTheme}
        onToggleTheme={s.toggleTheme}
        onOpenControlCenter={() => s.setControlCenterOpen(true)}
      />
    );
    return withExportHost(
      <CutWorkspace
        header={
          <Header
            workspace={s.workspace}
            onWorkspaceChange={switchWorkspace}
            wordmark="FASTCUT::ENGINE"
            status={<CutBrandStatus />}
            actions={<CutHeaderActions viewControls={viewControls} />}
            theme={activeTheme}
            onToggleTheme={s.toggleTheme}
            onOpenControlCenter={() => s.setControlCenterOpen(true)}
          />
        }
        overlays={
          <>
            <ControlCenter
              onEngineRestarted={() => {
                void s.checkHealth();
                s.invalidateSessions();
              }}
              open={s.isControlCenterOpen}
              onClose={() => s.setControlCenterOpen(false)}
              ipd={analysis?.ipd}
              onSaved={() => {
                s.invalidateSessions();
                s.requestPreview({ kind: 'tuning' });
              }}
              /* Một workspace một bộ mục — xem nhánh Download. */
              workspace={s.workspace}
              cutSlot={<CutSettingsSection />}
            />
            {/* BẢNG PHÍM TẮT — xem nhánh Download. */}
            <PhimTatToanApp />
            <ToastViewport placement="top" />
          </>
        }
      />
    );
  }

  return withExportHost(
    <Shell
      header={
        <Header
          workspace={s.workspace}
          onWorkspaceChange={switchWorkspace}
          canUndo={s.canUndo}
          canRedo={s.canRedo}
          onUndo={s.undo}
          onRedo={s.redo}
          exportCount={exportIds.length}
          // Bốn hành động tách bạch. Xem ghi chú `onOpenPhotos` trong `HeaderProps`.
          onOpenPhotos={() => void pick('folder')}
          onAddPhotos={() => void pick('files')}
          onStartBlank={openNewDocument}
          onCollage={openCollage}
          /* Dải «buổi chụp» (mục 7) — chỉ Retouch có; Cut/Download không truyền nên thanh header
             của chúng không đổi một pixel. `<BuoiChupBar>` tự đọc store, nên object literal ở đây
             không phá gì: nó không mang state, chỉ mang bốn callback ổn định. */
          buoiSlot={
            /* NÚT ALBUM ĐỨNG CẠNH DẢI BUỔI CHỤP: một quyển album là sản phẩm cuối của MỘT buổi chụp
               (`AlbumDoc.buoiId`), nên thuộc cụm nói về buổi. Ổ `buoiSlot` vẽ NGAY SAU khối thương
               hiệu, TRƯỚC khoảng co giãn đầu (xem `HeaderProps.buoiSlot`) — thêm nút ở đây không
               xê dịch toggle workspace khỏi giữa thanh. */
            /* `min-w-0`: thiếu nó thì cụm này giữ bề ngang tự nhiên, CO GIÃN THEO DỮ LIỆU (tên khách
               tới 160px + chip ngày) và đẩy nút XUẤT ra ngoài cửa sổ; nay tên buổi cắt bằng ellipsis,
               tooltip giữ bản đầy đủ. */
            <div className="flex min-w-0 items-center gap-2">
              <BuoiChupBar
                onBuoiMoi={moBuoiMoi}
                onSuaBuoi={suaBuoiDangMo}
                onQuanLyBuoi={quanLyBuoi}
                onMoThuMuc={moThuMucBuoi}
              />
              <NutAlbum />
            </div>
          }
          onOpenExportDialog={() => s.setExportOpen(true)}
          onExport={() => void s.startExport(exportIds)}
          onOpenControlCenter={() => s.setControlCenterOpen(true)}
          // Store giữ TÙY CHỌN của người dùng (có cả 'system'), Header cần giá trị ĐANG HIỂN
          // THỊ. Hai thứ khác nhau: chọn 'system' lúc nửa đêm vẫn phải hiện icon mặt trăng.
          theme={s.theme === 'system' ? systemTheme : s.theme}
          onToggleTheme={s.toggleTheme}
          faceOverlay={s.faceOverlay}
          onToggleFaceOverlay={() => s.setFaceOverlay(!s.faceOverlay)}
          onClearAll={s.clearAllEdits}
          // Một nguồn sức khoẻ engine (RT-05): store hỏi /health, header tắt vòng hỏi riêng.
          health={s.health}
          healthState={s.healthState}
        />
      }
      rail={
        <Rail
          section={effectiveSection}
          onSectionChange={s.setSection}
          warnings={warnings}
          disabled={disabledSections}
        />
      }
      /* ── LƯỚI ↔ MỘT ẢNH (UX-11, phím G) ─────────────────────────────────────────────────
         `gridMode` THAY nguyên ô khung xem, không phủ lên nó — đúng cặp Grid/Loupe của
         Lightroom; xem khối ghi chú đầu `components/GridView.tsx`.

         MOUNT THEO ĐIỀU KIỆN, không `hidden`: `<Viewer>` giữ `ResizeObserver`, vòng vẽ overlay
         mặt, và ô soi 1:1 — để nó sống ẩn sau lưới là trả tiền cho cả bộ đó suốt buổi cull.
         Hệ quả đã biết và chấp nhận: đường kéo-thả file vào khung xem (`onDropFiles`) chỉ có ở
         `<Viewer>`, nên đang ở lưới thì thả file vào giữa màn hình không nạp ảnh — hai nút
         «Thêm ảnh» / «Mở thư mục» ở dải phim vẫn ở nguyên chỗ và vẫn là đường chính.

         KHÔNG có gì của lô xuất đi qua đây: lô xuất chạy ở tầng <App> trên `photoIds` thô
         (`exportBatchIds`), nên bật/tắt lưới giữa một lô 300 ảnh không đụng vào lô đó. */
      viewer={gridMode ? (
        <GridView />
      ) : (
        <ViewerPan
          faces={s.faceGeom?.faces}
          seg={s.faceGeom?.seg}
          contours={s.faceGeom?.contours}
          /* Tắt khung mặt = KHÔNG truyền lớp nào (cờ duy nhất là `s.faceOverlay`). */
          overlayLayers={s.faceOverlay ? s.overlayLayers : undefined}
          /* `activeSlider` / `zoom` / `previewState` / `spotRadius` — `<ViewerPan>` tự đọc (PF-01). */
          beforeUrl={photo?.beforeUrl ?? null}
          // Bản AI đang xem GHI ĐÈ ô "sau" của khung xem — nó không ghi đè `photo.afterUrl`, nên
          // chuỗi chỉnh sửa không hề biết chuyện này xảy ra. `beforeUrl` giữ nguyên, nên chế độ
          // so trước/sau và phím GIỮ-để-xem-gốc vẫn so đúng với ảnh thật.
          afterUrl={aiPreviewUrl ?? photo?.afterUrl ?? null}
          // BLANK CANVAS (§3): khi tài liệu là canvas, stage vẽ nền + DesignOverlay thay cho ảnh.
          canvas={photo?.canvas ?? null}
          fileName={photo?.name ?? null}
          viewMode={s.viewMode}
          onViewModeChange={s.setViewMode}
          // `changed` rỗng nghĩa là "vẽ lại đúng cái đang có", không phải "không đổi gì" —
          // đây là nút Retry sau một lần render lỗi, nên không có nhóm nào vừa bị đụng.
          onRetryPreview={() => s.requestPreview({ kind: 'commit', changed: new Set() })}
          onRestartEngine={restartEngineFromViewer}
          comparable={Boolean(photo?.afterUrl)}
          sourceWidth={photo?.meta?.width}
          sourceHeight={photo?.meta?.height}
          /* Ô SOI 1:1 (`POST /tile`). Hai dây này là tất cả những gì khung xem cần để đi xin
             pixel thật thay cho bản proxy phóng to — xem `hooks/useTile.ts`.
             `photoParams` CỐ Ý về `null` khi tab AI đang chiếu bản xem trước của nó: tấm đang
             hiện lúc đó KHÔNG do cây params này sinh ra, nên một ô 1:1 dựng từ params sẽ là một
             tấm ảnh KHÁC đè lên đúng vùng người dùng đang soi — sai còn tệ hơn mờ. */
          photoPath={photo?.path ?? null}
          photoParams={aiPreviewUrl ? null : (photo?.params as unknown as Record<string, unknown> ?? null)}
          // Không truyền hai handler này thì `Viewer` KHÔNG render nút nào cả — màn hình rỗng
          // hiện chữ "Drop photos here" mà bấm vào đâu cũng không được, đúng như đã gặp.
          onPickPhotos={() => void pick('files')}
          onPickFolder={() => void pick('folder')}
          onStartBlankCanvas={openNewDocument}
          onStartCollage={openCollage}
          onDropFiles={(files) => void pick(files)}
          onDropPaths={(paths) => void pick({ paths })}
          // Khung cắt CHỈ hiện khi đang ở tab Crop. Kèm theo đó, `usePreviewScheduler` gửi
          // `skipCrop` để `/preview` trả về khung CHƯA cắt — xem ghi chú `cropActive` ở Viewer.
          spotActive={s.section === 'bg' && s.bgSpotPick}
          spots={photo?.params.background.spots}
          onSpotsChange={(next) => s.setParam('background.spots', next as never, 'commit')}
          /* The two brush tools follow the SAME path as `background.spots` above: finished work
             lives in the params tree (so it joins undo and presets and travels to the engine with
             every other slider), while "which brush is held" lives in the session store and is
             read by `<ViewerPan>`. `heal`/`liquify` are declared in both `TEMPLATE`
             (`lib/types.ts`) and the engine's `params.py`. */
          healStrokes={readStrokes<HealStrokeAny>(read(photo?.params, 'heal.strokes'))}
          onHealStrokesChange={(next) => s.setParam('heal.strokes' as ParamPath, next as never, 'commit')}
          liquifyStrokes={readStrokes<LiquifyStroke>(read(photo?.params, 'liquify.strokes'))}
          onLiquifyStrokesChange={(next) => s.setParam('liquify.strokes' as ParamPath, next as never, 'commit')}
          /* ONE overlay, TWO stores. The local-effect brush writes into the params tree (finished
             work that belongs to the photo); the AI-tab brush writes into the session store of
             `lib/aiErase.ts` (the draft of one click). Branch here instead of building a second
             overlay: `MaskOverlay` is enough, and the AI tab must not bring in another canvas
             library. */
          /* VÙNG SẼ XOÁ của tab AI: lớp chỉ đọc, sống suốt lúc tab AI mở — kể cả khi không cầm cọ.
             Khổ THẬT của ảnh đi cùng vì mặt nạ gọt theo pixel thật, cùng số mà `chayXoa` dùng. */
          aiVung={s.section === 'ai' && photo?.meta?.width && photo?.meta?.height
            ? {
              kho: { w: photo.meta.width, h: photo.meta.height },
              anh: photo.path,
              dangCamCo: holdingMaskGroup === AI_ERASE_GROUP,
            }
            : null}
          maskStrokes={holdingMaskGroup === AI_ERASE_GROUP
            ? aiEraseStrokes
            : readStrokes<LocalMaskStroke>(read(photo?.params, 'local.strokes'))}
          onMaskStrokesChange={(next) => {
            if (holdingMaskGroup === AI_ERASE_GROUP) { datNet(next); return; }
            s.setParam('local.strokes' as ParamPath, next as never, 'commit');
          }}
          cropActive={s.section === 'crop' && s.cropEditing && !collageDoc}
          /* RT-03: khung xem đang hiện phần nào của ảnh gốc. `null` khi lượt `/preview` vừa xin
             mang cờ `skipCrop` (đang biên tập crop, hoặc phép cắt app không chiếu ngược được) —
             lúc ấy ảnh trên màn ĐÚNG là ảnh gốc và không có gì phải chiếu. */
          chieu={uncroppedFrame ? null : chieu}
          viSaoKhungGoc={viSaoKhungGoc}
          cropRect={photo?.params.crop.rect}
          cropAspect={photo?.params.crop.aspect}
          cropFrameAspect={cropFrameAspect}
          onCropChange={(rect, phase) => s.setParam('crop.rect', rect as never, phase)}
          /* CỜ LỖI CỦA CHÍNH TẤM ẢNH (`/thumb` hoặc `/preview` hỏng ⇒ `photo.error`): thiếu sợi dây
             này thì ảnh không đọc được là một khung trống trơn, màn «Couldn't read this photo» cùng
             hai nút Skip/Retry của Viewer không bao giờ hiện. */
          error={photo?.error ?? null}
          /* Cờ giữ/loại (UX-11) — chip báo ở góc trên-trái khung xem; xem `ViewerProps.cull`. */
          cull={photo?.cull ?? 'none'}
          onSkipPhoto={() => s.photoId && s.removePhoto(s.photoId)}
          onRetryPhoto={() => s.photoId && s.reloadPhoto(s.photoId)}
        />
      )}
      // `Shell` phát slot này ra trần, nên NỀN phải do đây cấp. Thiếu `bg-surface` là panel ngồi
      // thẳng trên canvas chấm — chữ và thanh trượt trôi lơ lửng trên nền lưới.
      panel={
        <div className="flex h-full min-h-0 flex-col rounded-card bg-surface shadow-resting">
          <div className="flex items-center gap-1 px-5 pb-3 pt-5">
            <span className="text-title flex-1 text-ink">{t(PANEL_TITLE[effectiveSection])}</span>
            {/* Preset là về THÔNG SỐ CHỈNH, không phải về file — nên nó sống cạnh bảng thông
                số, không nằm trong nhóm nút file trên header. */}
            <TabHeaderActions section={effectiveSection} hasPhoto={Boolean(photo)} />
          </div>
          {/* Mép cuộn giữ phẳng. Dải gradient cũ trông như một lớp shadow bị kẹt dưới panel;
              scrollbar sẵn có đã đủ báo còn nội dung và không phủ lên control cuối. */}
          <div data-cuon-mo className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            <Panel
              // Ảnh ĐÃ chỉnh, không phải ảnh gốc: histogram phải cho thấy kết quả của những
              // thanh trượt ngay bên dưới nó, nếu không thì nó chỉ là một hình trang trí.
              src={photo?.afterUrl ?? photo?.beforeUrl ?? null}
              // `analysis` mang `exif` / `exif_summary` từ `POST /analyze` — ISO, tiêu cự, khẩu,
              // tốc độ, thân máy, ống kính. Không truyền thì hàng thông số dưới histogram rỗng.
              analysis={analysis as unknown as Record<string, unknown> | null}
              // Chọn chip Subject đặt lại CÁC NHÓM CHÂN DUNG theo preset của chủ thể (giữ heal/
              // crop/màu… — UX-02), không phải chỉ ghi trường `subject`. Không truyền handler này
              // thì `PortraitPanel` rơi về `ctx.set('subject', …)` — trường đổi, mà không thanh
              // trượt nào đổi theo, nên chọn "Male" hay "Child" không có tác dụng gì nhìn thấy được.
              onSubjectChange={(next) => s.setSubject(next as never)}
              // Hỏi lại trước khi chip mới xoá chỉnh tay ở nhóm chân dung — xem `PortraitPanel`.
              subjectEditsPending={photo ? hasSubjectGroupEdits(photo.params) : false}
              // Lớp vẽ đè khung mặt — chỉ `ReshapePanel` đọc, các panel khác bỏ qua vì kiểu
              // `PanelSlotProps` cho phép prop dư. Đặt ở đây thay vì thanh công cụ chung: bốn
              // loại contour chỉ có nghĩa khi đang bóp mặt.
              layers={s.overlayLayers}
              onLayersChange={s.setOverlayLayers}
              hasContourData={Boolean(s.faceGeom?.contours?.some(Boolean))}
              hasFace={Boolean(s.faceGeom?.faces?.length)}
              get={get}
              set={set}
              nhom={nhom}
              bypassed={s.groupBypassed}
              onToggleBypass={s.toggleBypass}
              openGroups={s.openGroups}
              onToggleOpen={s.toggleGroupOpen}
              onResetGroup={(g) => s.resetGroup(g as never)}
              /* Nút Cọ trên tiêu đề nhóm: bấm là cầm cọ tô hiệu ứng cho nhóm đó, bấm lại là
                 nhả. Trạng thái nằm ở `useToolStore` (phiên), nét đã vẽ nằm ở `params.local`. */
              onBrush={(g) => {
                const tools = useToolStore.getState();
                tools.setMaskGroup(tools.maskGroup === g ? null : g);
              }}
              brushGroup={holdingMaskGroup}
              rollDeg={analysis?.roll_deg}
              // Chỉ `CropPanel` đọc (nó tự đảo theo quarter_turns): một cú bấm chip tỉ lệ ghi cả
              // aspect + rect trong MỘT bước undo, một lượt render — xem «MỘT CÚ BẤM CHIP» đầu CropPanel.
              imageAspect={imageAspect}
              // Ba prop của riêng `AiPanel`. Panel không biết store (cùng lẽ với ControlCenter), nên
              // cái cọ, cửa hiện bản AI lên khung xem, và đường mở Control Center do vỏ app bơm vào.
              /* Đường «Xoá vật thể»: ảnh đang mở + cái cọ + đường nạp file vừa ghi vào dải phim.
                 `onKept` KHÔNG chọn luôn ảnh mới: người dùng đang đứng ở ảnh gốc để so. */
              aiErase={{
                photoPath: photo?.path ?? null,
                onImageFullFrame: (on) => useToolStore.setState({ aiImageFullFrame: on }),
                captureImageInput: (fullFrame, edge) => {
                  if (!photo || photo.kind === 'canvas' || isCollage(photo)) throw new Error('Open a photo first.');
                  const path = photo.path;
                  const params = paramsKhungDay(photo.params, fullFrame);
                  return async () => {
                    const frame = await apiImageInputPreview(path, params, edge, undefined, fullFrame, true);
                    if (frame.meta.lamaPending === true) throw new Error('The photo is still processing. Wait for the preview, then try again.');
                    return frame.blob;
                  };
                },
                /* HM-AI-09 · «Khổ gốc»: chốt ảnh + params khung đầy đủ NGAY lúc bấm (cùng lẽ snapshot). */
                captureKhoGoc: () => {
                  if (!photo || photo.kind === 'canvas' || isCollage(photo)) throw new Error('Open a photo first.');
                  const path = photo.path;
                  const params = paramsKhungDay(photo.params);
                  return {
                    hop: (strokes, edge) => apiAiHopVung(path, params, strokes, edge),
                    ghep: (req) => apiAiGhepVung(path, params, req),
                  };
                },
                /* «Clip động»: chốt ảnh + params (có cắt/xoay) NGAY lúc bấm — cầu sang MiniMax xuất
                   đúng khung đang thấy dù người dùng kéo tiếp một thanh giữa chừng. */
                captureKhungDauF2V: () => {
                  if (!photo || photo.kind === 'canvas' || isCollage(photo)) throw new Error('Open a photo first.');
                  return cuaXuatKhungDauThat({
                    path: photo.path, params: paramsKhungDay(photo.params, false), ten: photo.name ?? photo.path,
                  });
                },
                photoName: photo?.name ?? null,
                width: photo?.meta?.width ?? null,
                height: photo?.meta?.height ?? null,
                /* Ảnh nhỏ của dải phim — danh sách vật thể cắt ô ảnh từ đây. */
                thumbUrl: photo?.thumbUrl ?? null,
                holding: holdingMaskGroup === AI_ERASE_GROUP,
                onHold: (on) => useToolStore.getState().setMaskGroup(on ? AI_ERASE_GROUP : null),
                onKept: (duong) => useStore.getState().addPhotos([duong]),
                /* CỠ CỌ đi qua port chứ không để panel đọc store (panel AI cố ý không biết
                   store). Đây ĐÚNG là giá trị phím `[` `]` đang đổi — một cây cọ, một con số. */
                radius: maskRadius,
                onRadius: (r) => useToolStore.getState().setMaskRadius(r),
                radiusMin: MASK_RADIUS_MIN,
                radiusMax: MASK_RADIUS_MAX,
              }}
              /* SINH ẢNH → CANVAS: dùng lại đường hiện ảnh sẵn có (dải phim + `selectPhoto`), không vẽ
                 khung ảnh thứ hai. Khác `onKept` ở chỗ CÓ chọn luôn: ảnh vừa sinh không có gốc để so. */
              onSinhAnh={(duong) => {
                const st = useStore.getState();
                st.addPhotos([duong]);
                st.selectPhoto(duong);
              }}
              /* Rút ô khỏi dải phim TRƯỚC khi panel xoá file — `removePhoto` không đụng đĩa
                 (lời hứa của nó), nên việc xoá thật vẫn do `boAnhSinh` làm, đúng một lệnh. */
              onBoAnhSinh={(duong) => useStore.getState().removePhoto(duong)}
              onAiPreview={(url) =>
                setAiPreview(url && s.photoId ? { photoId: s.photoId, url } : null)
              }
              onOpenControlCenter={() => s.setControlCenterOpen(true)}
              /* MÀN RỖNG TAB THIẾT KẾ (R-16): CÙNG hai cửa với màn rỗng của khung xem ngay
                 trên (`onPickPhotos`/`onStartBlankCanvas`, dòng ~1986) — `pick('files')` và
                 hộp Tài liệu mới — chứ KHÔNG đẻ cửa thứ ba. Tám panel kia bỏ qua hai prop này
                 vì `PanelSlotProps` cho phép prop dư. */
              onPickPhotos={() => void pick('files')}
              onStartBlank={openNewDocument}
              disabled={!photo}
            />
            {/* MỤC CUỐI CÙNG CỦA MỌI TAB. Đặt ở đây, sau `<Panel>`, chứ không chép vào từng
                panel: nó nằm trong cùng ô cuộn nên nó thật sự là mục cuối của tab đang mở, mà
                chín panel không panel nào phải biết preset tồn tại. */}
            <PresetSection section={effectiveSection} disabled={!photo} />
          </div>
        </div>
      }
      filmstrip={
        /* Vỏ này KHÔNG dựng thêm một node DOM nào — nó chỉ quyết định dải phim vào ở lượt vẽ thứ
           nhất hay thứ hai của cú đổi workspace. Ô chứa (`.h-shell-filmstrip` trong `Shell.tsx`)
           có chiều cao riêng, nên một lượt vẽ không có dải phim vẫn giữ nguyên bố cục. */
        <HoanSauKhungDau hoan={stripPhotos.length > NGUONG_ANH_HOAN}>
        <Filmstrip
          // MỘT NGUỒN THỨ TỰ DUY NHẤT: dải phim nhận danh sách đã qua lọc + sắp xếp của store
          // (`visiblePhotoIds`), cùng nguồn với phím `,`/`.` và panel lưới. Lô export và
          // `removePhoto` vẫn đi trên `photoIds` thô — lọc dải phim không được đổi lô xuất.
          // `stripFilter`/`stripSort` nằm trong đăng ký `useShallow` của <App>, nên một cú đổi
          // filter vẽ lại cả cây — chấp nhận: đổi theo CÚ BẤM, hiếm, không phải theo px kéo.
          // `stripPhotos` giữ nguyên tham chiếu khi không ô nào đổi (selector có nhớ, PF-02) và
          // mọi callback dưới đây ổn định — đủ để `React.memo(Filmstrip)` bỏ qua lượt vẽ khi kéo
          // thanh trượt. Đừng viết lại một arrow tại chỗ ở đây: một prop đổi là cả N ô vẽ lại.
          photos={stripPhotos}
          photoId={s.photoId}
          selectedIds={s.selectedIds}
          onSelect={onStripSelect}
          onAddPhotos={addPhotosFromStrip}
          // Cùng `pick('folder')` với nút FolderOpen trên header — hai cửa, một hành động.
          onOpenFolder={openFolderFromStrip}
          // Cùng hộp New Document với «Blank Canvas» của màn khởi động và nút ở header — ba
          // cửa, một đường. Xem `openNewDocument`.
          onStartBlank={openNewDocument}
          // Cùng hộp Collage với nút ở header — xem `openCollage`.
          onCollage={openCollage}
          onRate={onStripRate}
          /* Hai nút cờ giữ/loại (UX-11) — lô của chúng là `cullTargetIds()`, xem callback ở trên. */
          onTogglePick={togglePickBatch}
          onToggleReject={toggleRejectBatch}
          comparing={s.viewMode === 'split'}
          onToggleCompare={toggleCompare}
          onCopyEdits={openCopyEdits}
        />
        </HoanSauKhungDau>
      }
      overlays={
        <>
          <ControlCenter
              onEngineRestarted={() => {
                void s.checkHealth();
                s.invalidateSessions();
              }}
            open={s.isControlCenterOpen}
            onClose={() => s.setControlCenterOpen(false)}
            ipd={analysis?.ipd}
            // BẮT BUỘC. Đổi núm thuật toán làm mọi phiên đang mở TRONG ENGINE thành lỗi thời:
            // mask và bản đồ ridge đã cache theo bộ tuning cũ. Không gọi cái này thì người dùng
            // vặn núm, bấm Lưu, và ảnh preview KHÔNG đổi gì — núm trông như hỏng.
            onSaved={() => {
              s.invalidateSessions();
              s.requestPreview({ kind: 'tuning' });
            }}
            // LỚP PHỦ KHUÔN MẶT — chuyển từ tab Reshape vào đây theo yêu cầu. App bơm vì cụm
            // này cần store (overlayLayers/faceGeom), còn ControlCenter thì cố ý không biết
            // store. Cùng props mà ReshapePanel từng truyền, chỉ đổi chỗ ở.
            overlaySlot={
              <OverlayControls
                bare
                value={s.overlayLayers}
                onChange={s.setOverlayLayers}
                hasContourData={Boolean(s.faceGeom?.contours?.some(Boolean))}
                disabled={!photo || !s.faceGeom?.faces?.length}
              />
            }
            // MỘT WORKSPACE MỘT BỘ MỤC — kể cả Retouch: bơm ĐÚNG slot của mình. ControlCenter vẫn tự
            // lọc lần nữa theo `workspace` — hai lớp, vì lớp này dễ quên nhất khi thêm workspace.
            workspace={s.workspace}
          />
          {/* `<ExportDialogHost />` đứng ngoài Shell — xem `withExportHost` ở cuối component. */}
          {/* CHÉP CHỈNH SỬA (RT-09) — cùng khuôn vòng đời với NewDocumentDialog ngay dưới: luôn
              mounted, chỉ bật/tắt `open`; ⌘⇧C và nút trên dải phim mở nó; xác nhận → `copyEdits`. */}
          <CopyEditsDialog
            open={s.isCopyEditsOpen}
            onClose={closeCopyEdits}
            params={photo?.params ?? null}
            sourceName={photo?.name ?? null}
            onCopy={copyEditsFromDialog}
          />
          {/* MÀN KHỞI ĐỘNG §1 / §3 — hộp thoại New Document. Luôn mounted, chỉ bật/tắt `open`
              (đúng khuôn `NewDocumentDialog` đã chốt; nó tự trả `null` khi đóng). «Blank Canvas»
              của StartPopover mở nó; xác nhận → `startBlankCanvas(spec)` dựng canvas rồi tự đóng.
              `currentPhotoSize` cho preset "Bằng ảnh đang mở" — chỉ có khi đang mở một ẢNH thật. */}
          <NewDocumentDialog
            open={newDocOpen}
            onClose={() => setNewDocOpen(false)}
            onCreate={(spec) => {
              s.startBlankCanvas(spec);
              setNewDocOpen(false);
            }}
            currentPhotoSize={
              photo?.meta && photo.meta.width > 0 && photo.meta.height > 0
                ? { w: photo.meta.width, h: photo.meta.height }
                : null
            }
          />
          {/* COLLAGE — cùng vòng đời với NewDocumentDialog ngay trên: luôn mounted, chỉ bật/tắt
              `open`; xác nhận → `startCollage(doc)` dựng tài liệu, chọn nó và mở tab Cắt. */}
          <CollageSetupDialog
            open={collageOpen}
            onClose={() => setCollageOpen(false)}
            onCreate={(doc) => {
              s.startCollage(doc);
              setCollageOpen(false);
            }}
            firstPhotoSize={collageFirstSize}
            selectedPhotoIds={collageSeedIds}
          />
          {/* BUỔI CHỤP (mục 7, phiên 2) — cùng khuôn vòng đời với ba hộp trên: luôn mounted, chỉ
              bật/tắt `open`; nó tự trả `null` khi đóng. Ba cửa mở nó đều nằm trên `<BuoiChupBar>`
              của header, và `cheDo` chỉ quyết định mặt nào hiện ra lúc mở. */}
          <BuoiChupDialog
            open={buoiHop.open}
            cheDo={buoiHop.cheDo}
            onClose={dongBuoiHop}
            goiY={goiYBuoi}
            onMoThuMuc={moThuMucBuoi}
          />
          {/* ALBUM IN (mục 9) — `<AlbumScreen>` tự trả `null` khi đóng, nên nó ở đây không tốn
              gì; mở ra thì nó phủ phần làm việc BÊN DƯỚI header chung. Đứng TRƯỚC
              `<ShortcutsOverlay>` và `<ToastViewport>` một cách cố ý: cả hai ở `z-50` nên bảng
              phím tắt và khay toast vẫn nổi TRÊN màn album — toast «đã xuất xong» mà chui xuống
              dưới thì bằng không có. */}
          <AlbumScreen />
          {/* BẢNG PHÍM TẮT — tự nghe phím trên window, mount ở đây để sống ở MỌI màn hình, kể cả khi
              chưa mở ảnh. Cùng hộp `PhimTatToanApp` với ba workspace kia; xem `lib/phimTat/dangKy.ts`. */}
          <PhimTatToanApp />
          {/* KHAY TOAST — đứng CUỐI danh sách overlay một cách CỐ Ý: cùng z-50 với các dialog,
              nên thứ tự DOM là thứ quyết định ai đè ai. Đứng trước ExportDialog là toast «Đã chép
              đường dẫn» (bắn từ trong chính dialog đó) chui xuống DƯỚI tấm backdrop mờ. */}
          <ToastViewport />
        </>
      }
    />
  );
}
