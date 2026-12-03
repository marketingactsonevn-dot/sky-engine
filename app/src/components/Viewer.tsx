/**
 * THE STAGE — `<Viewer>` / `<Stage>`. Ô người dùng nhìn 95% thời gian.
 * Bất biến của đường xem trước: `docs/BAY-RETOUCH.md` §I.
 *
 * ============================================================================================
 * BỐ CỤC: MỘT TRANG GIẤY, MỘT TẤM ẢNH ĐẶT LÊN, BỐN GÓC LÀ ĐIỀU KHIỂN
 * ============================================================================================
 *   root      `bg-dots` — nền chấm phủ kín. LÕM XUỐNG: không bóng, không viền. `index.css` gọi nó
 *             là "a sheet of paper, not a card", và một tờ giấy không đổ bóng lên bàn.
 *   frame     tấm ảnh: bo góc + `shadow-raised`. Nó NỔI trên tờ giấy, nên nó có bóng còn tờ giấy
 *             thì không — đó là toàn bộ thông tin mà hai bậc bóng này mang.
 *   góc       zoom trên-phải, chế độ xem dưới-trái, badge proxy + lỗi preview dưới-phải.
 *             KHÔNG có gì trôi ở giữa khung: giữa khung là chỗ của khuôn mặt đang chỉnh.
 *
 * ============================================================================================
 * BA CHẾ ĐỘ, MỘT CƠ CHẾ — VÀ MỘT CHẾ ĐỘ THỨ TƯ CẦN KHUNG THỨ HAI
 * ============================================================================================
 * `orig` / `split` / `after` không phải ba nhánh render. Cả ba là MỘT con số — vị trí đường chia —
 * đưa vào `clip-path: inset(0 0 0 X%)` trên ảnh after (§1.1):
 *
 *     orig → 100   (after bị cắt hết)      split → vị trí đang kéo      after → 0   (after phủ kín)
 *
 * Hai ảnh luôn nằm sẵn trong DOM ở mọi chế độ. Đổi chế độ vì thế là đổi một chuỗi `clip-path` —
 * không tháo lắp `<img>`, không decode lại, và khi giữ phím `\` để soi ảnh gốc (§7) thì ảnh gốc
 * hiện ra ở khung hình kế tiếp chứ không phải sau một lượt tải.
 *
 * `ab` cần một khung thứ hai: TRÁI ảnh gốc, PHẢI ảnh đã chỉnh. Khung chính vẫn là khung CHỦ (vai
 * after, `clip = 0`) và MỌI hệ toạ độ giữ nguyên: `geometry`, các lớp overlay, ô soi 1:1 đều đọc
 * từ khung đó. Khung before chỉ là MỘT `<img>` thêm vào, dùng CHUNG fitW/fitH/zoom/pan với khung
 * chủ — đồng bộ vì cùng một nguồn số. Phần chia đôi bề ngang nằm gọn trong `geometry` (`paneW` /
 * `abOffset`) — ngoài A/B hai số đó là (box.w, 0) và mọi công thức trở về nguyên bản.
 *
 * ============================================================================================
 * ZOOM / PAN LÀ CHUYỆN CỦA DOM — §3.5
 * ============================================================================================
 * `maxSize` nằm trong khoá cache phiên của engine, nên đổi nó theo zoom là mua thêm ~741 ms và một
 * ô LRU (engine chỉ giữ 4). Zoom ở đây là `transform: scale()`, pan là `translate3d()`.
 *
 * MỘT NGOẠI LỆ: Ô SOI 1:1. Vượt mức mà mỗi pixel màn hình còn một pixel proxy đứng sau thì
 * `scale()` thành cách BỊA (độ nét đo được kém ~5 lần pixel thật, đúng chỗ thợ ảnh soi kỹ nhất).
 * Từ ngưỡng đó, vùng ĐANG NHÌN được thay bằng một ô lấy từ `POST /tile`. Chi tiết và số đo ở
 * `retouch/preview/useTile.ts`; file này chỉ đóng góp hình học và ba dòng JSX.
 *
 * TOÀN BỘ HÌNH HỌC RA TỪ MỘT PHÉP TÍNH, ở `geometry` bên dưới: kích thước khung ảnh sau khi fit,
 * góc trái-trên sau khi pan, và hệ số scale. Lớp phủ chứa đường chia đọc lại đúng ba số đó, nên
 * đường chia không bao giờ lệch khỏi mép ảnh — thứ chắc chắn xảy ra nếu CSS căn giữa một cái còn
 * JavaScript tính cái kia.
 *
 * ============================================================================================
 * TRONG LÚC RENDER: GIỮ NGUYÊN KHUNG CUỐI. KHÔNG LÀM MỜ. — §3.3
 * ============================================================================================
 * §3.3 cấm bốn thứ: "xoá ảnh, làm mờ ảnh, phủ spinner, hiện skeleton". Kéo một preset đầy đủ cho ra
 * ~2 khung/giây, nên BẤT KỲ lớp phủ nào bật/tắt theo từng request đều nhấp nháy ngay trên vùng
 * người dùng đang so bằng mắt — cái nhấp nháy là sự kiện bật/tắt, không phải độ đục.
 *
 * Nên tín hiệu "đang bận" ở đây đúng ba thứ §3.3 cho phép:
 *   1. MỘT CHIP NHỎ ở góc trên-trái stage (chấm brand thở + chữ), CHỈ hiện sau **400 ms** — lớn
 *      hơn mọi đường đi nhanh đã đo (nhóm thanh trượt thường 21–126 ms) nên chúng không làm nó nháy.
 *   2. `aria-busy` + một vùng `aria-live="polite"` cho người dùng bàn phím / trình đọc màn hình.
 *   3. Phiên LẠNH (`warming`, 640 ms – 1 s) là trường hợp DUY NHẤT stage được phép trống, vì lúc đó
 *      chưa có khung hình nào để giữ — và nó nói ra bằng chữ chứ không bằng spinner.
 *
 * ============================================================================================
 * VÌ SAO FILE NÀY NHẬN PROP CHỨ KHÔNG ĐỌC STORE
 * ============================================================================================
 * §1.2 xếp `beforeUrl` / `afterUrl` / `viewMode` / `zoom` / `pan` vào cột Z. Vỏ app nối chúng bằng
 * MỘT selector cho MỘT trường (`useStore((s) => s.zoom)`) rồi truyền xuống — đúng luật "cấm
 * `useStore()` trần" ở §1.2, và giữ cho stage kiểm thử được mà không phải dựng cả store. Mọi prop
 * điều khiển đều nhận dạng controlled-hoặc-không: thiếu handler thì stage tự giữ state, nên nó
 * chạy được ngay cả trước khi store tồn tại.
 *
 * `split` thì KHÔNG bao giờ lên store (§2.1): nó đổi 60 lần/giây và mỗi `set()` của zustand kéo
 * theo một lượt render của panel 360px.
 */

import React from 'react';
import { AlertTriangle, FileWarning, Flag, FlagOff, ImagePlus, ScanFace } from 'lucide-react';
/*
 * Kiểu lấy TỪ `lib/types.ts`, không khai lại ở đây.
 *
 * `ViewMode`, `PreviewState` và `PhotoError` là hình dạng state ở §2.1, và store lưu đúng ba cái
 * đó. Khai lại một bản sao "cho khỏi phụ thuộc" nghe thì gọn, nhưng ngày ai đó thêm một `phase`
 * vào `PreviewState` thì bản sao vẫn biên dịch sạch trong khi stage đã bỏ sót một trạng thái —
 * một khác biệt không có gì báo. Import là cách để compiler bắt hộ.
 */
import type { CanvasBackground, CanvasSpec, CullFlag, LocalMaskStroke, PhotoError, PreviewState, ViewMode } from '../lib/types';
import { Button, Chip, SegmentedControl } from './ui';
import { isTypingTarget } from '../lib/typingTarget';
import { cn } from './ui/cn';
/*
 * THANH CUỘN CHỈ HIỆN KHI ĐANG CUỘN — nạp một lần cho CẢ APP.
 *
 * Import "trần" vì module đó không xuất gì: nó gắn một listener capture trên `document`. Đặt ở đây
 * vì `App.tsx` import `Viewer` tĩnh, nên module chắc chắn chạy lúc app khởi động — side effect chạy
 * lúc nạp module, không phụ thuộc `<Viewer>` có được render hay không.
 */
import './ui/scrollReveal';
import { CompareSlider, SPLIT_FOR_VIEW } from './CompareSlider';
/* HM-RT-14: nguồn so sánh (bước trước / snapshot) cho Chia đôi · A-B — xem `lib/snapshot.ts`. */
import { useKhungSoSanh } from '../store/useSoSanhStore';
import { ChonNguonSoSanh } from './soSanh/ChonNguonSoSanh';
import { ChipLuatExif } from './ChipLuatExif';
import { CropOverlay, type CropRectArray, type CropPhase } from './CropOverlay';
import { DesignOverlay } from './DesignOverlay';
import { SpotOverlay } from './SpotOverlay';
import { WbPickOverlay } from './WbPickOverlay';
import { TatOverlay, type TatTay } from './TatOverlay';
/* PHÉP CHIẾU NÉT KHI ẢNH ĐÃ CẮT (RT-03) — số học thuần, xem đầu `lib/khungNet.ts`. */
import {
  CHIEU_DAY, chamRa, chamVe, heSoBanKinh, laChieuDay, netRa, netVe, raDiem, veDiem,
  type ChieuNet,
} from '../lib/khungNet';
/* Lớp phủ Liquify + Heal — hai import này cùng hai khối JSX bên dưới là chỗ nối duy nhất. */
import { HealOverlay } from './HealOverlay';
import { LiquifyOverlay } from './LiquifyOverlay';
import { MaskOverlay } from './MaskOverlay';
import { VungChonOverlay } from './VungChonOverlay';
import { dangVeNet, soLanNhaKhungXem, theoDoiNhaKhungXem } from './canvas/khoaKhungXem';
import type { HealStrokeAny, HealToolMode } from '../lib/healTools';
import type { LiquifyStroke, LiquifyStrokeMode } from '../lib/brushStrokes';
import { StartPopover } from './StartPopover';
/* COLLAGE — nhánh render thứ ba của stage, sau ảnh đơn và Blank Canvas. Component tự đọc store
   và tự lo hình học (fit/scale riêng bên trong nó); file này chỉ quyết định KHI NÀO nó chiếm
   stage — xem selector `collageOpen` bên dưới. */
import { CollageCanvas } from './CollageCanvas';
import { cropSignature, isCanvas, isCollage, maskLayerAligned } from '../lib/types';
import { FaceOverlay } from './FaceOverlay';
import { RegionXrayOverlay } from './RegionXrayOverlay';
import { TocLongMiOverlay } from './TocLongMiOverlay';
import { BanDoDaiOverlay } from './BanDoDaiOverlay';
import { SoftProofOverlay } from './SoftProofOverlay';
import { LocalAdjOverlay } from './LocalAdjOverlay';
import { useLocalAdjStore } from '../store/localAdj';
import { coLopBat, useTocLongMiStore } from '../store/useTocLongMiStore';
import { useBanDoDaiStore } from '../store/banDoDai';
import { useSoftProof } from '../store/softProof';
import { ChonDomOverlay } from './ChonDomOverlay';
import { useChonDomStore } from '../store/useChonDomStore';
import type { ContourSetJson, LandmarkFace } from '../lib/api';
import type { OverlayLayers } from '../lib/overlayLayers';
import { ZOOM_MIN, ZoomControls, zoomCeil, zoomInFrom, zoomOutFrom } from './ZoomControls';
/* Ô SOI 1:1 — đường request DUY NHẤT mà file này chạm tới, và nó nằm sau một hook riêng chứ
   không phải một lời gọi `api` trần ở đây. Xem khối "ZOOM / PAN LÀ CHUYỆN CỦA DOM" ở đầu file:
   ngoại lệ này tồn tại vì `scale()` hết là cách hiển thị và thành cách bịa, ngay tại ngưỡng mà
   nút «100%» hứa hẹn ngược lại. */
import { useTile } from '../retouch/preview/useTile';
import { useT } from '../lib/i18n';
/* E4 — thả ảnh vào khung trống. Ba import này CHỈ chạy trên nhánh canvas (xem `dropOntoCanvas`);
   khung xem ảnh thường không đụng tới chúng, và không có hook store nào được đăng ký ở đây. */
import { makeImage, placeAt } from '../lib/design';
import { isProjectFile } from '../lib/projectFile';
import { isPsdFile } from '../lib/pick';
import { registerDropZone } from '../lib/dropRouter';
import { useDesignStore } from '../store/useDesignStore';
import { useStore } from '../store/useStore';
import { useToolStore } from '../store/useToolStore';
import { laKhungTam } from '../retouch/preview/usePreviewScheduler';
import { clamp } from '../lib/clamp';
import { LopLutKeo } from './LopLutKeo';
import { LopCanhBaoClip } from './LopCanhBaoClip';
import { LopVungNet } from './LopVungNet';
import { LopDiemDoMau } from './scope/LopDiemDoMau';

export interface Pan {
  x: number;
  y: number;
}

export interface ViewerProps {
  /** objectURL của `/preview { params: {} }`. `null` = chưa có ảnh nào mở. */
  /** Hình học khuôn mặt để vẽ đè. Rỗng/không truyền = không vẽ gì. */
  faces?: LandmarkFace[];
  /** Ranh giới tách nền cho lớp vẽ đè. */
  seg?: Record<string, number[][][]>;
  /** Bốn contour production, cùng thứ tự với `faces`. */
  contours?: (ContourSetJson | null)[];
  /** Mười lớp vẽ đè, bật/tắt riêng. Vắng = không vẽ lớp nào. */
  overlayLayers?: OverlayLayers;
  /** Thanh bóp mặt đang được chạm — tô riêng vùng của nó. */
  activeSlider?: string[];
  beforeUrl?: string | null;
  /** objectURL của `/preview { params }`. `null` khi params còn mặc định — lúc đó before là cả hai. */
  afterUrl?: string | null;
  /** Tên file, hiện trong màn lỗi (§6.4). */
  fileName?: string | null;

  /**
   * BLANK CANVAS (§3) — khi có, stage vẽ một tài liệu KHÔNG có ảnh: nền (trắng/trong suốt/màu)
   * theo `canvas.background`, khổ theo `canvas.{w,h}`, và `DesignOverlay` chạy lên trên như trên
   * một tấm ảnh. KHÔNG có `beforeUrl`/`afterUrl` (canvas không đi qua `/preview`) — hình học lấy
   * thẳng từ `canvas.{w,h}` thay vì đo từ bitmap. `null`/thiếu = chế độ ảnh đơn như cũ.
   */
  canvas?: CanvasSpec | null;

  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;

  /** Bội số của fit; `1` = vừa khung (§2.1). */
  zoom?: number;
  onZoomChange?: (zoom: number) => void;

  pan?: Pan;
  onPanChange?: (pan: Pan) => void;

  previewState?: PreviewState;
  /**
   * Khung đang hiện là BẢN TẠM — engine còn đang vá (LaMa nền) và khung đủ sẽ tự thay vào. Thanh trượt đã
   * rảnh nên KHÔNG phải «bận»; chỉ là một lời khai nhỏ, cùng góc với chip bận, để bản tạm không đóng vai
   * kết quả cuối. Vắng = false.
   */
  refining?: boolean;
  /** Nút `Retry` trên chip "Preview out of date" (§6.5). */
  onRetryPreview?: () => void;
  /**
   * Engine không gọi được (RT-05): nút «Khởi động lại engine» trên chip lỗi. Không truyền (bản
   * web/dev, prototype) thì chip chỉ nói sự thật, không có nút.
   */
  onRestartEngine?: () => void;

  /** `photo.error`. `unreadable` → §6.4 chiếm cả stage. */
  error?: PhotoError | null;

  /**
   * CỜ GIỮ / LOẠI CỦA TẤM ĐANG MỞ — một chip ở góc trên-trái, cạnh «NO FACE».
   *
   * Khung xem PHẢI nói được cờ, không chỉ dải phim: nhịp cull thật là ← → lật ảnh với mắt dán vào
   * khung xem to, và bấm P/X phải thấy cú bấm ăn. Đây cũng là chỗ duy nhất trả lời «tấm này đã xét
   * chưa» khi dải phim đang lọc và tấm đang mở bị lọc khuất.
   *
   * Vắng/`'none'` thì KHÔNG có chip — «chưa xét» là trạng thái của phần lớn ảnh; một chip xám thường
   * trực là nhiễu.
   */
  cull?: CullFlag;

  /**
   * `meta.faces === 0` → không có gì để so sánh: ép về `orig`, tắt Split/After (§6.3).
   * Mặc định suy ra từ việc có `afterUrl` hay không.
   */
  comparable?: boolean;

  /** `photo.meta.width` — dùng cho nút 1:1 (§3.5). Thiếu thì 1:1 tính theo pixel của proxy. */
  sourceWidth?: number | null;
  /**
   * `photo.meta.height`. Đi CÙNG CẶP với `sourceWidth`: hai số đó cho ra hệ số proxy→ảnh thật
   * (`max(w,h) / proxySize`), thứ quyết định mức phóng nào mới THẬT SỰ là 1:1 và ô soi phải xin
   * bao nhiêu pixel. Thiếu một trong hai thì ô soi đứng yên và nút 1:1 lùi về nghĩa cũ.
   */
  sourceHeight?: number | null;
  /** Cạnh dài của proxy, in trên badge. `previewNonce` của store, §4.4. */
  proxySize?: number;

  /* ── Ô SOI 1:1 ────────────────────────────────────────────────────────────────────────────
     Hai prop này là TẤT CẢ những gì `useTile` cần để đi hỏi engine. Truyền xuống chứ không đọc
     store, đúng luật §1.2 của file này. */
  /** Đường dẫn ảnh đang mở. `null` = không xin ô nào. */
  photoPath?: string | null;
  /**
   * Cây params của ảnh — bộ mà ô 1:1 phải được dựng bằng, để cái người dùng soi đúng bằng cái
   * họ sẽ nhận. `null` = tắt hẳn ô soi; vỏ app truyền `null` khi thứ đang hiện KHÔNG do cây
   * params này sinh ra (bản xem trước của tab AI chẳng hạn), vì lúc đó một ô 1:1 dựng từ params
   * sẽ mâu thuẫn với chính tấm ảnh nó đè lên.
   */
  photoParams?: Record<string, unknown> | null;

  /** Màn rỗng §6.2. Không truyền thì hai nút không hiện. */
  onPickPhotos?: () => void;
  /** Không có nút ở màn khởi động; giữ chữ ký để nơi khác (menu/phím tắt) còn đường gọi. */
  onPickFolder?: () => void;
  /**
   * Màn rỗng §1: bấm «Start from Blank» → «Blank Canvas» → mở New Document.
   *
   * ĐIỂM NỐI: luồng New Document do một luồng khác dựng; đây là dây chờ. Thiếu handler thì mục
   * «Blank Canvas» trong popover tự `disabled` — xem `StartPopover`.
   */
  onStartBlankCanvas?: () => void;
  /** Cùng khuôn dây với `onStartBlankCanvas`, cho mục «Collage». */
  onStartCollage?: () => void;
  /**
   * Thả file vào khung xem — màn rỗng ghi "Drop photos here", nên phải có handler thật đằng sau.
   */
  onDropFiles?: (files: File[]) => void;

  /**
   * Cùng việc `onDropFiles` làm, nhưng cho bản CÀI — nơi cú thả về dưới dạng ĐƯỜNG DẪN THẬT.
   *
   * Hai prop chứ không phải một, vì hai lô này đi hai đường khác hẳn: `File[]` phải truyền nội
   * dung lên engine mới có path, còn `string[]` thì đã là path — engine mở thẳng file gốc, không
   * chép một byte nào. Gộp lại thành `File[] | string[]` chỉ đẩy phép rẽ nhánh xuống sâu hơn.
   */
  onDropPaths?: (paths: string[]) => void;

  /**
   * Công cụ Crop đang mở. Khi bật, khung cắt tám tay nắm hiện lên TRÊN ảnh.
   *
   * Vỏ app phải đồng thời yêu cầu `/preview` với `skipCrop: true` — khung cắt cần thấy ảnh CHƯA
   * cắt, nếu không người dùng đang kéo một khung cắt trên một ảnh đã bị cắt rồi và không có cách
   * nào nới rộng lại vùng chọn. Lightroom vào chế độ Crop cũng hiện lại toàn khung.
   */
  cropActive?: boolean;
  cropRect?: readonly number[] | null;
  /**
   * PHÉP CHIẾU giữa ẢNH GỐC và KHUNG ĐANG HIỆN — `null`/vắng = khung xem đúng bằng ảnh gốc.
   *
   * Mọi nét cọ trong cây tham số sống ở hệ ảnh **CHƯA BIẾN ĐỔI** (bước hình học chạy CUỐI chuỗi
   * `pipeline.apply`). Khung xem giữ ảnh ĐÃ BIẾN ĐỔI (không bật về khung gốc dưới tay người vừa
   * cắt), và phép chiếu nằm ở đây: `Viewer` đổi nét sang hệ khung-đang-hiện trước khi trao cho lớp
   * phủ, và đổi ngược lại trước khi trả về vỏ app.
   *
   * Phép chiếu là MỘT MA TRẬN dựng từ đúng chuỗi `geometry.point_matrix` — cắt, xoay nấc, lật, xoay
   * tự do, phối cảnh và mọi tổ hợp.
   *
   * Vỏ app quyết định giá trị này (nó biết `params.crop` và biết lượt `/preview` vừa xin có
   * `skipCrop` hay không); `Viewer` chỉ áp. Xem `lib/khungNet.ts` cho phạm vi chiếu được.
   */
  chieu?: ChieuNet | null;
  /**
   * VÌ SAO khung xem đang hiện ảnh CHƯA BIẾN ĐỔI, để nói ra bằng một chip thay vì im lặng
   * (RT-03 mục 3). `null` = không có gì phải giải thích.
   */
  viSaoKhungGoc?: 'bam-mat' | 'kho-anh' | 'suy-bien' | null;
  /** Chế độ chấm điểm xoá trên phông đang bật (tab Phông nền + nút Pick spots). */
  spotActive?: boolean;
  /** `background.spots` — danh sách phẳng [x,y,r,…]. */
  spots?: readonly number[] | null;
  /** Bán kính điểm sắp chấm, tỉ lệ cạnh dài. */
  spotRadius?: number;
  onSpotsChange?: (spots: number[]) => void;

  /* ── BA CÔNG CỤ VÁ (tab Chân dung) ────────────────────────────────────────────────────────
     Cùng khuôn với bốn prop `spot*` ngay trên: một cờ "đang cầm công cụ", dữ liệu đã làm, tham
     số cọ, và một handler ghi ngược. Vỏ app quyết định khi nào cờ lên (tab nào đang mở, nút nào
     đang bấm); `Viewer` chỉ gắn lớp phủ và không biết gì về store. */
  /** Công cụ vá đang cầm. Không truyền / `undefined` = không cầm gì, lớp phủ không được gắn. */
  healTool?: HealToolMode | null;
  /** Bán kính cọ vá, tỉ lệ cạnh dài. */
  healRadius?: number;
  /** Nguồn của Healing Brush (Alt+bấm), tỉ lệ 0..1. */
  healSource?: { x: number; y: number } | null;
  onHealSourceChange?: (next: { x: number; y: number } | null) => void;
  /** `heal.strokes` — mỗi nét một đối tượng, xoá/tắt riêng được. */
  healStrokes?: readonly HealStrokeAny[] | null;
  onHealStrokesChange?: (next: HealStrokeAny[]) => void;

  /* ── LIQUIFY (tab Bóp mặt, §C3) ───────────────────────────────────────────────────────── */
  liquifyActive?: boolean;
  liquifyMode?: LiquifyStrokeMode;
  liquifyRadius?: number;
  /** −100..100. Dấu đảo chiều `bloat`/`twirl`. */
  liquifyStrength?: number;
  liquifyStrokes?: readonly LiquifyStroke[] | null;
  onLiquifyStrokesChange?: (next: LiquifyStroke[]) => void;

  /* ── CỌ TÔ HIỆU ỨNG CỤC BỘ ────────────────────────────────────────────────────────────────
     Nhóm đang cầm cọ đến từ nút Cọ trên tiêu đề nhóm (Group.tsx → `useToolStore.maskGroup`),
     nét đã vẽ nằm trong `params.local.strokes` — cùng khuôn hai cọ ngay trên. */
  maskGroup?: string | null;
  maskRadius?: number;
  maskErase?: boolean;
  maskStrokes?: readonly LocalMaskStroke[] | null;
  onMaskStrokesChange?: (next: LocalMaskStroke[]) => void;
  /** `[` / `]` trong lớp phủ đổi cỡ cọ — về store qua dây này, store clamp. */
  onMaskRadiusChange?: (r: number) => void;
  /* ── ỐNG HÚT CÂN BẰNG TRẮNG (HM-RT-01, tab Màu) ──────────────────────────────────────────
     Cùng khuôn bốn cây cọ: cờ «đang cầm», tham số (bán kính ô, tỉ lệ cạnh dài ảnh GỐC), và một
     handler nhận điểm ĐÃ CHIẾU về ảnh gốc (0..1). `Viewer` không biết gì về engine hay store. */
  wbPickActive?: boolean;
  wbPickRadius?: number;
  wbPickBusy?: boolean;
  onWbPick?: (p: { x: number; y: number }) => void;
  /* ── KÉO TRỰC TIẾP TRÊN ẢNH — TAT (HM-RT-09, tab Màu) ────────────────────────────────────
     Cùng khuôn ống hút: cờ «đang cầm» + bốn tay cầm nhận điểm ĐÃ CHIẾU về ảnh gốc (0..1).
     `tatNhan` = nhãn bộ đọc màn hình (chuỗi nguồn, lớp phủ tự `t()`). */
  tatActive?: boolean;
  tatNhan?: string;
  /** Hình con trỏ của lớp TAT — «cham» cho ống hút Levels (HM-RT-11). Vắng = kéo dọc. */
  tatConTro?: 'keo' | 'cham';
  onTat?: TatTay;
  /**
   * VÙNG SẼ XOÁ của tab AI (§1.4) — lớp CHỈ ĐỌC, gắn khi tab AI mở kể cả lúc không cầm cọ. Nó tự
   * đọc sổ nét/vật thể của `lib/aiErase.ts`; vỏ app chỉ đưa khổ ảnh + ảnh đang mở.
   */
  aiVung?: { kho: { w: number; h: number }; anh: string | null; dangCamCo: boolean } | null;
  cropAspect?: string;
  /** Khổ khung gốc (sau quarter_turns) mà `cropRect` sống trong — `photo.meta`, không phải khung
   *  đang vẽ. `CropOverlay` cần nó để lưới an toàn tỉ lệ không đo trên khung đã cắt. */
  cropFrameAspect?: number | null;
  onCropChange?: (rect: CropRectArray, phase: CropPhase) => void;
  /** Màn không đọc được §6.4. */
  onSkipPhoto?: () => void;
  onRetryPhoto?: () => void;

  className?: string;
}

/**
 * `transform` CSS đưa hệ ẢNH GỐC lên khung đang hiện — cùng ma trận mà nét cọ đi qua.
 *
 * `matrix3d` chứ không `matrix`: phép sửa phối cảnh là XẠ ẢNH, và một `matrix()` 2D (6 số) không
 * tả nổi nó — hàng thứ ba của homography khác [0,0,1]. CSS thì tả được: cột thứ tư của `matrix3d`
 * mang đúng hai hệ số `g`, `h` ấy, nên trình duyệt làm hộ luôn phép chia cho thành phần thứ ba.
 *
 * Hệ ĐỊA PHƯƠNG của lớp là pixel ảnh gốc ĐÃ NHÂN `s0` (tỉ lệ hiển thị), để số CSS nằm ở cỡ màn
 * hình thay vì cỡ 8192 — cùng một phép biến đổi, chỉ đổi đơn vị hai đầu.
 */
function cssMaTran(chieu: ChieuNet, drawW: number): string {
  const s0 = drawW / Math.max(1, chieu.ra.w);
  const [a, b, c, d, e, f, g, h, i] = chieu.m;
  return `matrix3d(${a}, ${d}, 0, ${g / s0}, ${b}, ${e}, 0, ${h / s0}, `
    + `0, 0, 1, 0, ${c * s0}, ${f * s0}, 0, ${i})`;
}

/** Hằng số ngoài component: `[]` viết thẳng vào default prop là một mảng MỚI mỗi lượt render,
 *  và nó sẽ phá mọi so sánh tham chiếu ở dưới. */
const EMPTY_SLIDERS: string[] = [];

/** Cùng lý do với `EMPTY_SLIDERS`: bộ params của chế độ xem ảnh GỐC — `{}`, đúng thứ `beforeUrl`
 *  đang gửi cho `/preview`. Viết `{}` tại chỗ gọi là một object mới mỗi lượt render, và `useTile`
 *  băm nó thành khoá đệm ⇒ mỗi khung hình là một khoá khác ⇒ dựng lại cả khung 44,8 MP liên tục. */
const EMPTY_PARAMS: Record<string, unknown> = {};

/** Khe hở giữa hai khung ở chế độ A/B. 12px — đủ để mắt đọc ra hai TẤM ẢNH rời nhau (chứ không
 *  phải một tấm bị kẻ vạch), đủ nhỏ để mỗi khung không mất thêm bề ngang vốn đã phải chia đôi. */
const GAP_AB = 12;

/**
 * THANG GIAO DIỆN của một phần tử: bao nhiêu px CLIENT trên mỗi px BỐ CỤC.
 *
 * `index.css` đặt `zoom: var(--ui-zoom, 1)` trên `:root` (`lib/uiScale.ts`, dải 0,7…1,3). Dưới
 * `zoom` thì MỘT khung xem có HAI hệ số đo:
 *   · px BỐ CỤC — `clientWidth`/`clientHeight`, và do đó cả `box` lẫn toàn bộ `geometry`
 *     (`fitW/fitH/drawW/drawH/left/top/maxX/maxY`) dựng ra từ chúng;
 *   · px CLIENT — `getBoundingClientRect()` và `event.clientX/clientY`, ĐÃ nhân thang.
 * Trộn hai thang thì càng xa gốc càng lệch (cùng bài `useNetVe.thangCua`): Cmd+cuộn làm điểm đang
 * soi trôi khỏi con trỏ, pan chậm hơn tay 20 % ở thang 0,8, thả ảnh rơi lệch. Canh bằng CV-11…13
 * trong `scripts/retouch/check-cove.ts` (§D); CV-11a canh chiều ngược: ở `--ui-zoom` = 1 không đổi
 * một chữ số nào.
 *
 * ĐO BẰNG CHÍNH PHẦN TỬ, KHÔNG HỎI `--ui-zoom`: biến CSS có thể bị một tầng khác đè, còn thương
 * số hộp-client / khổ-bố-cục luôn nói đúng thang phần tử NÀY đang chịu. Chưa đo được (bề rộng 0
 * ở lượt render đầu) thì trả 1.
 */
function thangCua(node: HTMLElement, rect: DOMRect): number {
  const boCuc = node.clientWidth;
  if (!(rect.width > 0) || !(boCuc > 0)) return 1;
  return rect.width / boCuc;
}

/**
 * HÌNH HỌC KHUNG XEM — một phép tính, một object, mọi lớp phủ bám vào nó.
 *
 * Có TÊN vì nó còn được GIỮ nguyên object trong một ô `useRef` suốt một nét vẽ (xem «ĐÓNG BĂNG
 * HÌNH HỌC»), và một ô ref thì phải khai kiểu.
 */
interface Geometry {
  fitW: number;
  fitH: number;
  drawW: number;
  drawH: number;
  maxX: number;
  maxY: number;
  paneW: number;
  abOffset: number;
  left: number;
  top: number;
  /** Bội số của fit đang áp cho tấm ảnh — `drawW = fitW × zoom`. */
  zoom: number;
  /**
   * `clip-path` giữ MỖI KHUNG TRONG PANE CỦA NÓ ở chế độ A/B — `null` ngoài A/B và khi ảnh còn
   * nhỏ hơn pane (không có gì tràn thì không dựng một lớp cắt để đấy).
   *
   * Hai khung là hai hộp `absolute` khổ `fitW × fitH` được `scale(zoom)` từ góc trên-trái, nên bề
   * ngang THẬT là `drawW`. Phóng quá 100% thì `drawW > paneW` và hai tấm chồng lên nhau giữa khe.
   *
   * Tính trong HỆ TOẠ ĐỘ RIÊNG của khung (trước `scale`, vì `clip-path` ăn trước transform):
   * mép pane quy về local là `(mépPane − gốcKhung) / zoom`.
   */
  clipPane: string | null;
}

/**
 * Đọc một file ảnh vừa thả thành (objectURL, tỉ lệ) — E4.
 *
 * NỢ: trùng tám dòng với `loadImageFile` trong `panels/DesignPanel.tsx` (hàm bên đó không
 * `export`) — nên đưa cả hai về `lib/design.ts`.
 *
 * `aspect` đo từ CHÍNH tấm ảnh chứ không nhận từ ngoài: hộp layer dựng theo tỉ lệ đó, sai một
 * chút là ảnh bị bóp mà không ai biết vì sao.
 */
function readDroppedImage(file: File): Promise<{ src: string; aspect: number }> {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ src, aspect: img.naturalWidth / Math.max(1, img.naturalHeight) });
    img.onerror = reject;
    img.src = src;
  });
}

/** Đuôi ảnh mà một cú thả trên bản cài được phép biến thành LỚP trên canvas. Cố tình hẹp hơn
 *  `EXTENSIONS` của `lib/pick.ts` (không HEIC/TIFF): ở đây tấm ảnh phải hiện được bằng chính
 *  `<img>` của webview, không có engine đứng giữa để giải mã hộ. */
const CANVAS_DROP_EXT = /\.(png|jpe?g|webp|gif|bmp|svg)$/i;

/**
 * Cùng việc `readDroppedImage` làm, nhưng cho một ĐƯỜNG DẪN THẬT (bản cài).
 *
 * Cú thả trên bản cài không đi qua `File` — wry đọc đường dẫn trong callback kéo-thả của macOS và
 * đưa thẳng chuỗi sang (xem `lib/dropRouter.ts`). Webview từ chối `file://`, nên tấm ảnh vào bằng
 * asset protocol (`assetProtocol.scope` trong tauri.conf đã mở, CSP cho `img-src asset:`).
 */
async function readDroppedPathImage(path: string): Promise<{ src: string; aspect: number }> {
  const { convertFileSrc } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const src = convertFileSrc(path);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ src, aspect: img.naturalWidth / Math.max(1, img.naturalHeight) });
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * NỀN của một Blank Canvas, dựng PHÍA APP (đường HYBRID — engine chỉ ghép lúc xuất).
 *
 *   · white       trắng đặc — TRẮNG THẬT, không theo theme: đây là NỘI DUNG tài liệu, không phải
 *                 vỏ app, nên nó trắng cả ở chế độ tối (đúng như một trang giấy trắng trong
 *                 Photoshop nền tối).
 *   · color       màu người dùng chọn.
 *   · transparent ô caro báo "vùng trong suốt" — bốn `linear-gradient` là công thức bàn cờ CSS
 *                 chuẩn (giống `background.checker_plate` của engine). Ô caro nằm TRONG hộp ảnh đã
 *                 `scale()` nên nó phóng theo zoom; chấp nhận được cho một dấu hiệu "trong suốt".
 */
/** Có ảnh trên stage để một chip trạng thái có chỗ đứng (không hiện chip lên màn rỗng «Drop photos here»). */
function hasPhotoForChip(beforeUrl: string | null, afterUrl: string | null): boolean {
  return beforeUrl !== null || afterUrl !== null;
}

function canvasBackgroundStyle(bg: CanvasBackground): React.CSSProperties {
  if (bg.type === 'color') return { background: bg.color };
  if (bg.type === 'white') return { background: '#ffffff' };
  return {
    backgroundColor: '#ffffff',
    backgroundImage:
      'linear-gradient(45deg,#c9c9c9 25%,transparent 25%),' +
      'linear-gradient(-45deg,#c9c9c9 25%,transparent 25%),' +
      'linear-gradient(45deg,transparent 75%,#c9c9c9 75%),' +
      'linear-gradient(-45deg,transparent 75%,#c9c9c9 75%)',
    backgroundSize: '16px 16px',
    backgroundPosition: '0 0,0 8px,8px -8px,-8px 0',
  };
}

/**
 * Một prop điều khiển nhận cả hai dạng: có handler thì cha làm chủ (store), không có thì stage tự
 * giữ. Nhờ nó `<Viewer beforeUrl={url} />` chạy được ngay, và ngày vỏ app nối store vào thì không
 * dòng nào trong file này phải đổi.
 */
function useMaybeControlled<T>(
  value: T | undefined,
  onChange: ((next: T) => void) | undefined,
  initial: T,
): [T, (next: T) => void] {
  const [inner, setInner] = React.useState<T>(initial);
  const current = value !== undefined ? value : inner;
  const set = React.useCallback(
    (next: T) => {
      if (value === undefined) setInner(next);
      onChange?.(next);
    },
    [value, onChange],
  );
  return [current, set];
}

export function Viewer({
  faces,
  seg,
  contours,
  overlayLayers,
  activeSlider = EMPTY_SLIDERS,
  beforeUrl = null,
  afterUrl = null,
  fileName = null,
  canvas = null,
  viewMode,
  onViewModeChange,
  zoom,
  onZoomChange,
  pan,
  onPanChange,
  previewState = { phase: 'idle' },
  refining = false,
  onRetryPreview,
  onRestartEngine,
  error = null,
  /* Cờ giữ/loại của tấm đang mở — chip báo ở góc trên-trái (UX-11). */
  cull = 'none',
  comparable,
  sourceWidth = null,
  sourceHeight = null,
  proxySize = 1600,
  photoPath = null,
  photoParams = null,
  onPickPhotos,
  onStartBlankCanvas,
  onStartCollage,
  onDropFiles,
  onDropPaths,
  cropActive = false,
  cropRect,
  chieu: chieuProp = null,
  viSaoKhungGoc = null,
  spotActive = false,
  spots,
  spotRadius = 0.015,
  onSpotsChange,
  healTool = null,
  healRadius = 0.012,
  healSource = null,
  onHealSourceChange,
  healStrokes,
  onHealStrokesChange,
  liquifyActive = false,
  liquifyMode = 'push',
  liquifyRadius = 0.08,
  liquifyStrength = 50,
  liquifyStrokes,
  onLiquifyStrokesChange,
  maskGroup = null,
  maskRadius = 0.05,
  maskErase = false,
  maskStrokes,
  onMaskStrokesChange,
  onMaskRadiusChange,
  wbPickActive = false,
  wbPickRadius = 0.005,
  wbPickBusy = false,
  onWbPick,
  tatActive = false,
  tatNhan = 'Drag on the photo to adjust',
  tatConTro,
  onTat,
  aiVung = null,
  cropAspect,
  cropFrameAspect = null,
  onCropChange,
  onSkipPhoto,
  onRetryPhoto,
  className,
}: ViewerProps) {
  /* Mọi chữ trên khung xem đều là chữ NGƯỜI DÙNG THẤY — chip trạng thái, màn hình rỗng, ba nút
     chế độ so sánh. Tiếng Anh là bản gốc, `t()` chỉ đổi lúc render. */
  const t = useT();

  /* COLLAGE ĐANG MỞ? — ngoại lệ CÓ Ý THỨC với luật "file này không đăng ký store": một selector
     trả đúng MỘT boolean là vết đăng ký nhỏ nhất (chỉ đổi khi mở/đóng một tài liệu collage, không
     kéo stage render lại giữa phiên chỉnh). NỢ nhỏ: dời thành prop từ `App.tsx` là một dòng. */
  const collageOpen = useStore((s) => isCollage(s.photoId ? s.photos[s.photoId] : null));

  /* SOI VÙNG — cùng ngoại lệ, cùng lý lẽ với `collageOpen` ngay trên: mỗi selector một trường.
     Riêng `xrayPhoto` chỉ được chọn KHI công tắc bật — params đổi từng frame lúc kéo thanh, và
     một selector trả object photo khi chế độ đang tắt là bắt cả stage vẽ lại vô cớ suốt cú kéo. */
  const sliderXray = useStore((s) => s.sliderXray);
  const xrayNonce = useStore((s) => s.previewNonce);
  const xrayPhoto = useStore((s) =>
    s.sliderXray && s.photoId ? s.photos[s.photoId] ?? null : null,
  );
  /* DÒ TÓC & LÔNG MI — cùng ngoại lệ, cùng khuôn với «Soi vùng» ngay trên: một selector trả MỘT
     boolean từ store riêng, và photo chỉ được chọn KHI có lớp bật. */
  const tocLongMiBat = useTocLongMiStore(coLopBat);
  const tocLongMiPhoto = useStore((s) =>
    tocLongMiBat && s.photoId ? s.photos[s.photoId] ?? null : null,
  );
  /* BẢN ĐỒ DẢI TÔNG (HM-RT-07) — cùng khuôn: MỘT boolean từ store riêng; photo chỉ chọn khi công tắc bật VÀ
     đang ở tab Màu (công tắc nằm trong nhóm «Tông cục bộ»; sang tab khác lớp phủ không được che ảnh). */
  const banDoDaiBat = useBanDoDaiStore((s) => s.bat);
  const banDoDaiPhoto = useStore((s) =>
    banDoDaiBat && s.section === 'color' && s.photoId ? s.photos[s.photoId] ?? null : null,
  );
  /* XEM THỬ IN (HM-RT-35 / W06) — cùng khuôn: MỘT boolean (bật + đã có hồ sơ) từ store riêng; photo chỉ chọn khi bật
     VÀ đang ở tab Màu (hàng điều khiển nằm cuối tab Màu; sang tab khác ảnh mô phỏng không được che ảnh thật). */
  const softProofBat = useSoftProof((s) => s.bat && s.hoSo !== null);
  const softProofPhoto = useStore((s) =>
    softProofBat && s.section === 'color' && s.photoId ? s.photos[s.photoId] ?? null : null,
  );
  /* CHỌN TỪNG ĐỐM — cùng ngoại lệ, cùng khuôn: MỘT boolean từ store riêng, và photo chỉ được chọn
     KHI lớp dấu bật VÀ đang ở tab Chân dung (dấu là công cụ của nhóm «Blemish Removal»; sang tab
     khác thì nó không được chắn chuột của công cụ tab ấy). */
  /* LỚP CHỈNH CỤC BỘ ĐANG CHỌN (HM-RT-08) — cùng khuôn: photo chỉ được chọn KHI có lớp đang chọn VÀ ở tab Màu. */
  const lopCucBoChon = useLocalAdjStore((s) => s.chon);
  const localAdjPhoto = useStore((s) =>
    lopCucBoChon && s.section === 'color' && s.photoId ? s.photos[s.photoId] ?? null : null,
  );
  const chonDomBat = useChonDomStore((s) => s.bat);
  const chonDomPhoto = useStore((s) =>
    chonDomBat && s.section === 'portrait' && s.photoId ? s.photos[s.photoId] ?? null : null,
  );
  /* CHỌN MẶT TRỰC TIẾP KHI TRANG ĐIỂM (G2) — chỉ bật ở tab Makeup trên ảnh nhiều mặt khi
     không có cây cọ/crop nào chiếm chuột; đồng bộ hai chiều với `FaceStrip` qua `useToolStore`. */
  const makeupMode = useStore((s) => s.section === 'makeup');
  const makeupFaceIndex = useToolStore((s) => s.makeupFaceIndex);
  const setMakeupFaceIndex = useToolStore((s) => s.setMakeupFaceIndex);

  const [modeRaw, setMode] = useMaybeControlled<ViewMode>(viewMode, onViewModeChange, 'after');
  const [zoomLevel, setZoom] = useMaybeControlled<number>(zoom, onZoomChange, 1);
  const [panValue, setPan] = useMaybeControlled<Pan>(pan, onPanChange, { x: 0, y: 0 });

  /**
   * Chưa có khung «sau» thì không có gì để so — chế độ bị ép về `orig` chứ không chỉ bị disable.
   * Điều kiện THẬT là «chưa có afterUrl» (đang dựng, engine lỗi, chưa mở ảnh) — KHÔNG phải «không
   * có mặt»: `_applyAfter` gán afterUrl cho mọi preview thành công kể cả ảnh phong cảnh.
   */
  const canCompare = comparable ?? afterUrl !== null;
  const mode: ViewMode = canCompare ? modeRaw : 'orig';
  const noCompareReason = canCompare
    ? ''
    : previewState.phase === 'error'
      ? t('Nothing to compare yet — the preview failed. Press Retry.')
      : beforeUrl
        ? t('Nothing to compare yet — the preview is still rendering')
        : t('Nothing to compare yet — open a photo first');

  /* --- Vị trí đường chia: state CỤC BỘ, không lên store (§2.1) -------------------------------- */
  const [split, setSplit] = React.useState(50);
  const [splitting, setSplitting] = React.useState(false);

  // LƯỚI AN TOÀN, tách biệt với việc sửa `stopPropagation` ở CompareSlider.
  //
  // Trong khi `splitting` bật, một tấm phủ `inset-0 z-40` nằm trên toàn stage. Nếu vì bất kỳ lý
  // do gì mà `pointerup` không về tới divider — mất capture, con trỏ rời cửa sổ, trình duyệt
  // huỷ cú chạm — thì tấm phủ đó nằm lại VĨNH VIỄN và khoá cứng cả khung xem: không bấm được
  // ORIGINAL, AFTER, hay nút zoom nào, và đổi ảnh cũng không cứu được vì Viewer không hề unmount.
  //
  // Một trạng thái giao diện có thể làm hỏng cả app thì bắt buộc phải có đường thoát, kể cả khi
  // nguyên nhân đã biết đã được sửa. Nghe ở giai đoạn CAPTURE trên window nên không thể bị chính
  // tấm phủ đó chặn.
  React.useEffect(() => {
    if (!splitting) return;
    const release = () => setSplitting(false);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    return () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
    };
  }, [splitting]);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     GIỮ PHÍM `\` ĐỂ XEM ẢNH GỐC, THẢ RA VỀ ẢNH ĐÃ CHỈNH — I3
     ══════════════════════════════════════════════════════════════════════════════════════════
     Đường nhanh thứ hai bên cạnh rèm SPLIT.

     Ở ĐÂY CHỨ KHÔNG Ở STORE: giữ phím là trạng thái NGẮN và chỉ điều khiển một chuỗi `clip-path`;
     lên store thì mỗi lần nhấn/nhả là một lượt render cả cây (cùng lý do `split` bị cấm lên store).
     Store `viewMode` KHÔNG bị đụng: thả phím là về đúng chế độ người dùng đã chọn.

     `event.code === 'Backslash'` chứ không `event.key === '\\'`: `key` đổi theo bố cục bàn phím
     (bàn phím Đức cho `#` ở đúng phím đó), `code` là VỊ TRÍ phím nên nó đúng ở mọi bố cục.

     BA CỬA THOÁT, vì một cờ "đang giữ" kẹt bật là ảnh gốc dán cứng trên màn hình và không có
     nút nào gỡ được:
       · `keyup` cùng mã phím        — đường thường
       · `blur` của cửa sổ           — nhả phím trong khi đang ở app khác thì `keyup` không bao
                                       giờ tới
       · ô nhập/hộp thoại modal      — chặn ngay ở `keydown`, cùng ba cửa chặn của `useShortcuts`
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  const [peeking, setPeeking] = React.useState(false);

  React.useEffect(() => {
    // Cửa «đang gõ» dùng chung — range của thanh trượt KHÔNG phải ô nhập (RT-01), xem lib/typingTarget.
    const typing = isTypingTarget;
    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Backslash') return;
      // `repeat` bắn ~30 lần/giây khi giữ phím; không chặn thì mỗi lần là một `setState`.
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (typing(event.target)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      setPeeking(true);
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Backslash') setPeeking(false);
    };
    const release = () => setPeeking(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
    };
  }, []);

  /* Không có ảnh ĐÃ CHỈNH thì không có gì để soi: `mode` vốn đã bị ép về `orig`, và bật cờ ở đó
     chỉ làm nhấp nháy nhãn chế độ xem mà pixel không đổi. */
  const peek = peeking && canCompare;

  /* NGUỒN SO SÁNH (HM-RT-14) — cùng ngoại lệ «selector nhỏ» với `collageOpen`: bên TRÁI của Chia đôi / A-B có thể
     là bước liền trước hoặc một snapshot thay cho ảnh gốc. GỐC và phím giữ `\` vẫn là ảnh gốc (nhãn của chúng hứa
     thế) ⇒ ảnh so sánh là một LỚP THỨ BA giữa hai ảnh cũ, không thay `beforeUrl` — lớp LUT kéo vẫn đọc ảnh gốc làm
     «trước» trong Δf. Nguồn «ảnh gốc» (mặc định) ⇒ `soSanhUrl` null ⇒ DOM y như trước. */
  const khungSoSanh = useKhungSoSanh();
  const soSanhUrl = canCompare && (mode === 'split' || mode === 'ab') ? khungSoSanh.url : null;
  const nhanSoSanh = khungSoSanh.nguon === 'buoc-truoc'
    ? t('PREVIOUS STEP')
    : khungSoSanh.snapshots.find((x) => `snap:${x.id}` === khungSoSanh.nguon)?.ten ?? t('BEFORE');

  /* Ở A/B, peek `\` bị BỎ QUA có chủ ý: ảnh gốc đã hiện thường trực ở khung trái nên "soi ảnh
     gốc" không còn gì để soi thêm — mà nếu để peek ép clip = 100 thì khung PHẢI cũng hoá thành
     ảnh gốc, hai khung giống hệt nhau và chế độ mất nghĩa đúng trong lúc đang giữ phím. */
  const clipLeft =
    mode === 'ab'
      ? SPLIT_FOR_VIEW.ab
      : peek
        ? SPLIT_FOR_VIEW.orig
        : mode === 'split'
          ? split
          : SPLIT_FOR_VIEW[mode];

  /* --- Đo tờ giấy và đo tấm ảnh -------------------------------------------------------------- */
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState({ w: 0, h: 0 });
  const [natural, setNatural] = React.useState<{ w: number; h: number } | null>(null);

  /*
   * ĐO NGAY MỘT LẦN, RỒI MỚI ĐẶT ResizeObserver.
   *
   * `useLayoutEffect` chạy TRƯỚC khung hình đầu tiên, nên ảnh có kích thước đúng ngay ở lượt vẽ đầu
   * thay vì nhấp một cái từ 0. Và nó không thừa: trình duyệt KHÔNG chạy callback của ResizeObserver
   * khi tài liệu không được render (tab ẩn, cửa sổ thu nhỏ), nên một stage chỉ dựa vào observer sẽ
   * mở ra trống trơn ở đúng những lần người dùng quay lại app.
   */
  React.useLayoutEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    /*
     * BÁO CỠ THẬT CHO STORE — thứ quyết định ảnh xem trước NÉT hay MỜ.
     *
     * Khung này là nơi DUY NHẤT biết mình rộng bao nhiêu, và `devicePixelRatio` là thứ biến một
     * con số CSS thành số pixel màn hình thật sự phải lấp. Không có hai thứ đó thì store chỉ
     * biết đoán, và bản trước đoán bằng một hằng số 1600 cho mọi máy — trên màn Retina mở lớn
     * thì đó là phóng 1,44 lần, tức mờ thấy được (xem `previewNonce` bên store).
     *
     * Báo CẢ hai chiều rồi lấy cạnh dài: engine nhận `maxSize` theo cạnh dài, còn ảnh dọc hay
     * ngang thì cạnh nào chạm khung trước là tuỳ tấm.
     */
    const report = (w: number, h: number) => {
      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      useStore.getState().setViewportPx(Math.round(Math.max(w, h) * dpr));
    };
    setBox({ w: node.clientWidth, h: node.clientHeight });
    report(node.clientWidth, node.clientHeight);
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const rect = entry.contentRect;
      setBox({ w: rect.width, h: rect.height });
      report(rect.width, rect.height);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  /*
   * Kích thước thật của proxy, đọc lại mỗi khi URL đổi.
   *
   * Đo theo `afterUrl` TRƯỚC — tấm ảnh đang thật sự hiển thị (đo theo `before` thì crop 1:1 trên ảnh
   * 9:16 bị bóp thành cột). `before` cũng render cùng nhóm crop (xem `cropSignature` bên types.ts)
   * nên hai bitmap cùng khổ và thanh so sánh không nói dối.
   *
   * CỐ Ý KHÔNG reset `natural` về null khi URL đổi. Trong lúc `/preview` của ảnh mới đang bay, giá
   * trị cũ giữ cho khung ảnh đứng yên đúng một khung hình thay vì sập xuống 0 rồi bung ra — tức là
   * đúng luật "không xoá ảnh" ở §3.3, áp cho cả hình học chứ không riêng pixel.
   */
  const measureUrl = afterUrl ?? beforeUrl;
  const canvasW = canvas?.w ?? null;
  const canvasH = canvas?.h ?? null;
  /* KHỔ KHUNG NÉT gần nhất của ảnh đang mở. Khung TẠM của cú kéo Da/Bóp mặt là khung nét THU (~0,62×) —
     đo nó làm `natural` là cả cụm hình học đổi thang theo từng khung kéo: `vuotProxy` bật sai ⇒ `useTile`
     bắn `POST /tile` khổ gốc rồi bỏ dở (giành CPU với khung tương tác và LaMa); nút 100% và trần phóng tụt.
     Khung tạm cùng ảnh, cùng tỉ lệ (sai ≤ 2 px do làm tròn) ⇒ giữ khổ khung nét; khác ⇒ đo như thường. */
  const khungNetRef = React.useRef<{ path: string | null; w: number; h: number } | null>(null);
  React.useEffect(() => {
    // CANVAS: hình học lấy THẲNG từ khổ tài liệu — không có bitmap để đo, và không được đo (canvas
    // không đi qua `/preview`). Nhánh này THẮNG measureUrl vì một canvas không bao giờ có URL.
    if (canvasW !== null && canvasH !== null) {
      setNatural({ w: canvasW, h: canvasH });
      return;
    }
    if (!measureUrl) {
      setNatural(null);
      return;
    }
    let live = true;
    const tam = laKhungTam(measureUrl);
    const probe = new Image();
    probe.onload = () => {
      if (!live) return;
      const w = probe.naturalWidth;
      const h = probe.naturalHeight;
      const net = khungNetRef.current;
      if (tam && net && net.path === photoPath && net.w > w && w > 0 && Math.abs((w * net.h) / net.w - h) <= 2) {
        setNatural((cu) => (cu && cu.w === net.w && cu.h === net.h ? cu : { w: net.w, h: net.h }));
        return;
      }
      if (!tam) khungNetRef.current = { path: photoPath, w, h };
      setNatural({ w, h });
    };
    probe.src = measureUrl;
    return () => {
      live = false;
    };
  }, [measureUrl, canvasW, canvasH, photoPath]);

  /*
   * MỘT phép tính, ba kết quả — khung ảnh, góc trái-trên, hệ số scale. `transform-origin: 0 0` biến
   * `translate(T) scale(S)` thành phép ánh xạ p → T + S·p, nên mép trái của ảnh trên màn hình đúng
   * bằng `left` dưới đây. Lớp phủ đường chia dùng lại chính ba số này.
   */
  /* ══════════════════════════════════════════════════════════════════════════════════════════
     ĐÓNG BĂNG HÌNH HỌC TRONG SUỐT MỘT NÉT VẼ — chốt của bug «cọ giật ở rìa»
     ══════════════════════════════════════════════════════════════════════════════════════════
     `geometry` tính lại `left/top/drawW/drawH` và KẸP LẠI `panValue` mỗi khi `box` đổi
     (ResizeObserver — panel co giãn, cửa sổ đổi cỡ, thanh cuộn hiện ra) hay `natural` đổi. Đường
     này tự chạy, không ai bấm (ba đường bấm tay — `wheel`, `handlePanDown`, `applyZoom` — đã khoá).
     Một lần `box` nhúc nhích giữa nét là cả tấm ảnh dời chỗ VÀ đổi khổ dưới bàn tay đang vẽ.

     Nên: nét vẽ chiếm khung xem thì hình học ĐỨNG YÊN NGUYÊN CỤM — không tính lại, không kẹp
     lại pan, không tự căn giữa. Trả cái đã tính lần cuối trước khi đặt tay xuống, nguyên object,
     nên mọi lớp phủ giữ nguyên `left/top/drawW/drawH` và `useNetVe` (đóng băng cùng bộ số ở
     `hopRef`) nói cùng một hệ toạ độ với chúng.

     TAN BĂNG cần một tiếng gõ cửa: nét kết thúc trong handler mức `window` của lớp phủ CON, và
     React không dựng lại cha khi con đổi state. `soLanNhaKhungXem()` là dep của memo, `theoDoi…`
     là chuông — xem `canvas/khoaKhungXem.ts`. Một nét = đúng một lượt render thêm, lúc nhấc tay. */
  const [lanNhaKhoa, ghiNhanNhaKhoa] = React.useReducer((n: number) => n + 1, soLanNhaKhungXem());
  React.useEffect(() => theoDoiNhaKhungXem(ghiNhanNhaKhoa), []);
  const hinhHocDongBang = React.useRef<Geometry | null>(null);

  const geometry = React.useMemo<Geometry | null>(() => {
    /* Đang có nét ⇒ trả lại ĐÚNG object cũ. Không tính lại rồi so sánh: `panValue` đã bị kẹp
       theo biên MỚI ngay trong phép tính, nên "tính rồi bỏ" vẫn để lọt cú kẹp ấy vào store ở
       lượt sau. Chưa có gì để giữ (nét mở trước khi ảnh đo xong) thì cứ tính như thường. */
    if (dangVeNet() && hinhHocDongBang.current) return hinhHocDongBang.current;
    if (!natural || box.w <= 0 || box.h <= 0) return null;
    /* A/B: hình học tính theo NỬA bề ngang — mỗi khung fit trong pane của nó, và khung CHỦ
       (after) dọn sang pane PHẢI bằng `abOffset`. Ngoài A/B thì `paneW = box.w`, `abOffset = 0`
       và mọi công thức bên dưới trở về đúng nguyên bản — một đường tính, không có nhánh render
       riêng cho A/B. `max(1, …)` chặn pane âm khi cửa sổ bị bóp hẹp hơn cả khe hở. */
    const paneW = mode === 'ab' ? Math.max(1, (box.w - GAP_AB) / 2) : box.w;
    const abOffset = mode === 'ab' ? paneW + GAP_AB : 0;
    const fit = Math.min(paneW / natural.w, box.h / natural.h);
    const fitW = natural.w * fit;
    const fitH = natural.h * fit;
    const drawW = fitW * zoomLevel;
    const drawH = fitH * zoomLevel;
    // Biên pan: ảnh không được kéo rời khỏi khung — ở A/B là rời khỏi PANE của nó. Nhỏ hơn khung
    // thì biên bằng 0, tức là nó khoá đúng giữa và cú kéo không làm gì cả — đúng hơn là để nó
    // trôi ra nền dot.
    const maxX = Math.max(0, (drawW - paneW) / 2);
    const maxY = Math.max(0, (drawH - box.h) / 2);
    const offsetX = clamp(panValue.x, -maxX, maxX);
    const offsetY = clamp(panValue.y, -maxY, maxY);
    const left = abOffset + (paneW - drawW) / 2 + offsetX;
    const top = (box.h - drawH) / 2 + offsetY;
    /* CẮT THEO PANE — xem docstring `clipPane` trong `interface Geometry`. Hai khung lệch nhau
       đúng `abOffset` và pane của chúng cũng lệch đúng `abOffset`, nên phần tràn của cả hai là
       MỘT cặp số: tính một lần, dùng cho cả hai. */
    const treo = Math.max(0, (abOffset - left) / zoomLevel);
    const cheo = Math.max(0, fitW - (abOffset + paneW - left) / zoomLevel);
    const clipPane =
      mode === 'ab' && (treo > 0.5 || cheo > 0.5) ? `inset(0 ${cheo}px 0 ${treo}px)` : null;
    return {
      fitW,
      fitH,
      drawW,
      drawH,
      maxX,
      maxY,
      /* Hai số RIÊNG của A/B, cho khung before và cụm wheel-zoom dùng lại. Ngoài A/B chúng là
         (box.w, 0) nên không chỗ nào phải rẽ nhánh theo chế độ. */
      paneW,
      abOffset,
      /* `left`/`top` là của khung CHỦ (khung after). MỌI lớp overlay (Design/Face/Spot/Heal/
         Liquify/Mask/Crop) và ô soi 1:1 bám ba số này, nên ở A/B chúng bám KHUNG AFTER — và đó
         là hành vi ĐÚNG, không phải thiếu sót: công cụ sửa lên kết quả, không sửa lên ảnh gốc.
         Khung before tự suy vị trí bằng `left - abOffset`, không cần bộ số thứ hai. */
      left,
      top,
      clipPane,
      /* MỨC PHÓNG ĐI CÙNG CỤM. Hai chuỗi `transform` bên dưới từng đọc thẳng `zoomLevel` — một
         số SỐNG nằm ngoài cụm đã đóng băng, nên `⌘+`/`⌘−` hay một `setZoom` còn treo giữa nét
         sẽ phóng tấm ảnh trong khi `drawW/drawH` của mọi lớp phủ đứng yên: ảnh và nét rời nhau
         đúng bằng tỉ lệ ấy. Đọc từ đây thì cả khung xem chỉ có MỘT nguồn số. */
      zoom: zoomLevel,
    };
    /* `lanNhaKhoa` KHÔNG phải dep trang trí (một trong ba chỗ cả kho được phép bịt miệng luật hooks):
       thân memo hỏi `dangVeNet()` — một sổ NGOÀI React (`canvas/khoaKhungXem.ts`). Con đếm này là tín
       hiệu DUY NHẤT cho React biết sổ ấy vừa lật sang «đã nhả»; bỏ nó ra là hình học đóng băng vĩnh
       viễn sau nét vẽ đầu tiên. Xem khối ghi chú ngay trên `useReducer`. */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- xem đoạn ngay trên: dep cố ý cho sổ ngoài React
  }, [natural, box.w, box.h, zoomLevel, panValue.x, panValue.y, mode, lanNhaKhoa]);

  /* Ô GIỮ BẢN ĐÃ TÍNH — đọc lại ở lượt render kế nếu lúc ấy đang có nét. Gán trong lúc render là
     có chủ ý và an toàn: giá trị chép vào bằng đúng giá trị vừa trả ra, nên chạy hai lần (Strict
     Mode) cho cùng một kết quả. Cùng bài với `geometryRef` của cú kéo-thả bên dưới. */
  hinhHocDongBang.current = geometry;

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     PHÉP CHIẾU NÉT CỌ KHI ẢNH ĐÃ CẮT — xem prop `hopNet` và `lib/khungNet.ts`
     ══════════════════════════════════════════════════════════════════════════════════════════
     ĐẶT Ở ĐÂY, KHÔNG ĐẶT TRONG CÁC LỚP PHỦ. Mọi lớp phủ nhận đúng bốn con số `left/top/drawW/drawH` và
     làm việc trong hệ 0..1 của khung ấy — không lớp nào biết «ảnh gốc» là gì. Ở đây thì lớp phủ KHÔNG
     ĐỔI MỘT DÒNG: chỉ dữ liệu vào/ra đổi hệ. Nét nằm ngoài hộp cắt tự rơi ra ngoài `KhungCatNet`.

     `kR` là hệ số của BÁN KÍNH, và nó bắt buộc phải có: `radius` lưu theo cạnh dài ảnh GỐC, còn
     lớp phủ đổi ra pixel bằng cạnh dài khung ĐANG HIỆN. Cắt còn một nửa mà quên hệ số này thì
     vòng cọ trên màn to gấp đôi vệt engine vẽ.

     `useMemo` theo THAM CHIẾU mảng nét: `photo.params` là bất biến (mọi `setParam` trả cây mới),
     nên mảng chỉ đổi khi nét thật sự đổi — không phải mỗi lượt pan/zoom. */
  const chieu = chieuProp ?? CHIEU_DAY;
  const chieuNet = !laChieuDay(chieu);
  /* MỘT hệ số bán kính cho cả khung — vòng cọ trên màn và bán kính ghi xuống PHẢI dùng chung
     một con số, nếu không thì cỡ cọ tự đổi theo chỗ bấm dưới phối cảnh (đo được 0,0500 → 0,0482,
     xem đầu `lib/khungNet.ts`). */
  const kR = heSoBanKinh(chieu);
  /* `chieu` là object dựng lại ở MỖI lượt render, còn `khoaChieu` là danh tính đầy đủ của phép
     chiếu (xem `lib/khungNet.ts`) — nên năm `useMemo` ngay dưới kê `khoaChieu` thay cho `chieu`:
     kê `chieu` là đổi hệ lại toàn bộ nét ở mỗi khung hình pan/zoom. Đó là lý do của cả năm chỉ
     thị bịt miệng bên dưới, viết một lần ở đây thay vì chép năm lần. */
  const khoaChieu = chieu.khoa;
  const spotsHT = React.useMemo(
    () => (chieuNet ? chamRa(spots ?? [], chieu) : [...(spots ?? [])]),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `khoaChieu` thay cho `chieu`, xem ghi chú ngay trên
    [spots, chieuNet, khoaChieu],
  );
  const healHT = React.useMemo(
    () => (chieuNet ? netRa(healStrokes ?? [], chieu) : [...(healStrokes ?? [])]),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `khoaChieu` thay cho `chieu`, xem ghi chú ngay trên
    [healStrokes, chieuNet, khoaChieu],
  );
  const liquifyHT = React.useMemo(
    () => (chieuNet ? netRa(liquifyStrokes ?? [], chieu) : [...(liquifyStrokes ?? [])]),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `khoaChieu` thay cho `chieu`, xem ghi chú ngay trên
    [liquifyStrokes, chieuNet, khoaChieu],
  );
  const maskHT = React.useMemo(
    () => (chieuNet ? netRa(maskStrokes ?? [], chieu) : [...(maskStrokes ?? [])]),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `khoaChieu` thay cho `chieu`, xem ghi chú ngay trên
    [maskStrokes, chieuNet, khoaChieu],
  );
  const healSourceHT = React.useMemo(
    () => {
      if (!chieuNet || !healSource) return healSource;
      const [x, y] = raDiem(chieu, healSource.x, healSource.y);
      return { x, y };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `khoaChieu` thay cho `chieu`, xem ghi chú ngay trên
    [healSource, chieuNet, khoaChieu],
  );

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     Ô SOI 1:1 — hình học của nó, ba con số
     ══════════════════════════════════════════════════════════════════════════════════════════
     Toàn bộ phần "đi hỏi engine" nằm ở `retouch/preview/useTile.ts` (kèm số đo và ba cổng chặn). Ở đây
     chỉ có ba đại lượng mà DUY NHẤT file này biết:

       frameSize   khổ khung ở ĐỘ PHÂN GIẢI THẬT
       viewRect    vùng đang nhìn thấy, chuẩn hoá 0..1 theo khung
       vuotProxy   proxy đã bị kéo giãn chưa — cổng bật/tắt cả tính năng
     ══════════════════════════════════════════════════════════════════════════════════════════ */

  /*
   * Khổ khung THẬT, suy từ chính tấm proxy đang hiện.
   *
   * KHÔNG lấy thẳng `sourceWidth × sourceHeight`: đó là khổ FILE GỐC, còn thứ trên màn hình là
   * khung SAU cắt/xoay và hai con số đó khác nhau ngay khi người dùng đụng tab Crop. `natural`
   * (bitmap proxy) đã là khung sau hình học rồi, nên chỉ cần nhân lại hệ số thu nhỏ mà engine
   * đã dùng — `max(cạnh gốc) / proxySize`. Đo lại trên demo_train_1: 1067×1600 × 5,12 =
   * 5463×8192 so với 5464×8192 thật, lệch 1 px trên 5464 (0,02%) do làm tròn khổ proxy.
   *
   * Con số này chỉ dùng để CHỌN mức phóng và CHẶN ô quá lớn; vị trí đặt ô lấy từ `frameWidth`
   * engine trả về, tức đúng từng pixel. Sai số 1 px ở đây không đi vào hình học của ô.
   */
  const frameSize = React.useMemo(() => {
    if (!natural || !sourceWidth || !sourceHeight) return null;
    const k = Math.max(1, Math.max(sourceWidth, sourceHeight) / Math.max(1, proxySize));
    return { w: Math.round(natural.w * k), h: Math.round(natural.h * k) };
  }, [natural, sourceWidth, sourceHeight, proxySize]);

  /*
   * Vùng ĐANG NHÌN THẤY, chuẩn hoá 0..1 theo khung ảnh.
   *
   * `transform-origin: 0 0` biến `translate(T) scale(S)` thành p → T + S·p (xem `geometry`), nên
   * mép trái ảnh trên màn hình đúng bằng `left` và bề rộng vẽ đúng bằng `drawW`. Giải ngược ra
   * hai mép của tờ giấy là xong — không có phép biến đổi thứ hai nào để mà lệch.
   */
  const viewRect = React.useMemo((): [number, number, number, number] | null => {
    if (!geometry || box.w <= 0 || box.h <= 0) return null;
    const u0 = clamp(-geometry.left / geometry.drawW, 0, 1);
    const u1 = clamp((box.w - geometry.left) / geometry.drawW, 0, 1);
    const v0 = clamp(-geometry.top / geometry.drawH, 0, 1);
    const v1 = clamp((box.h - geometry.top) / geometry.drawH, 0, 1);
    if (u1 <= u0 || v1 <= v0) return null;
    return [u0, v0, u1 - u0, v1 - v0];
  }, [geometry, box.w, box.h]);

  /* Proxy ĐÃ BỊ KÉO GIÃN chưa: bề rộng ảnh đang vẽ trên màn hình vượt số pixel proxy có. Dưới
     ngưỡng này proxy vẫn nói thật và một lần chờ ô là chi phí thuần — xem hai cổng ở `useTile`. */
  const vuotProxy = Boolean(geometry && natural && geometry.drawW > natural.w);

  /* MỨC PHÓNG 1:1 và TRẦN THẬT của tấm ảnh này. `zoom` là bội số của FIT, nên cả hai phụ thuộc
     khổ ảnh lẫn khổ khung — một hằng số 8 ghi cứng chặn đúng những ảnh cần nút này nhất. Xem
     `zoomCeil`. `fitW` KHÔNG phụ thuộc `zoomLevel` nên không có vòng hồi tiếp nào ở đây. */
  const oneToOne = frameSize && geometry ? frameSize.w / geometry.fitW : null;
  const zoomCeiling = zoomCeil(oneToOne);

  /* Ô soi TẮT ở ba chỗ, và cả ba đều vì cùng một lý do: thứ đang hiện KHÔNG phải khung mà `params`
     mô tả, nên một ô 1:1 dựng từ `params` sẽ mâu thuẫn với chính tấm ảnh nó đè lên.
       · canvas trắng   — không có ảnh nguồn nào
       · tab Crop       — preview đang là khung CHƯA cắt (`skipCrop`), ô thì luôn sau cắt
       · chế độ so đôi  — nửa trái là ảnh gốc, ô chỉ có một bộ params
       · chế độ A/B     — cùng lẽ với so đôi: khung trái LÀ ảnh gốc thường trực, còn `viewRect`
                          chỉ mô tả được khung after — một ô nửa đúng nửa sai thì tắt hẳn, như split. */
  const tile = useTile({
    path: photoPath,
    params: viewMode === 'orig' ? EMPTY_PARAMS : photoParams,
    view: viewRect,
    frame: frameSize,
    /* `!collageOpen`: collage không có "khung params" nào để soi 1:1 — mỗi ô một ảnh một bộ
       params riêng. Thực tế `vuotProxy` đã tự tắt (collage không có bitmap đo được) nhưng cổng
       phải NÓI RÕ điều kiện của nó, không dựa vào một hệ quả gián tiếp ở ba tầng trên. */
    enabled: vuotProxy && !canvas && !collageOpen && !cropActive && viewMode !== 'split' && viewMode !== 'ab' && !error,
  });

  /* --- Pan bằng chuột -------------------------------------------------------------------------
     Ba handler gắn trên `contentRef` — hộp BAO CẢ HAI khung ở chế độ A/B — nên kéo pan (và wheel
     bên dưới) chạy y nhau dù con trỏ đang ở khung trái hay phải; biên kẹp lấy từ `geometry`. ---- */
  /* `k` (thang giao diện) CHỐT CÙNG LÚC với điểm bấm, không đo lại mỗi `pointermove` — đúng luật
     `hopRef` của `useNetVe.ts`: đo trong `move` là 120–240 lượt tính bố cục mỗi giây, và mở cửa
     cho bố cục nhúc nhích giữa một cú kéo. Xem `thangCua`: thiếu nó thì ở `--ui-zoom` 0,8 ảnh
     chạy CHẬM HƠN tay đúng 20 % — kéo tay 100 px mà ảnh chỉ đi 80 px. */
  const panRef = React.useRef<{ id: number; x: number; y: number; from: Pan; k: number } | null>(null);
  const [panning, setPanning] = React.useState(false);
  const canPan = geometry !== null && (geometry.maxX > 0.5 || geometry.maxY > 0.5);

  const handlePanDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canPan || event.button !== 0) return;
    /* Chốt thứ hai của khoá khung xem — `[data-stops-pan]` bên dưới chỉ chặn được cú bấm TRÚNG
       lớp phủ, còn cờ này chặn cả cú bấm thứ hai (bút + chuột) trong lúc nét đang chạy. */
    if (dangVeNet()) return;
    // Cú nhấn bắt nguồn từ một control nằm TRONG lớp pan (đường chia so sánh) là của control
    // đó, không phải của pan. `CompareSlider` đã tự chặn nổi bọt; đây là chốt thứ hai, vì hậu
    // quả khi trượt là khoá cứng cả khung xem chứ không phải một cú kéo hỏng.
    if (event.target instanceof Element && event.target.closest('[data-stops-pan]')) return;
    const nut = event.currentTarget;
    nut.setPointerCapture(event.pointerId);
    panRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: panValue,
      k: thangCua(nut, nut.getBoundingClientRect()),
    };
    setPanning(true);
  };

  const handlePanMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = panRef.current;
    if (!drag || drag.id !== event.pointerId || !geometry) return;
    /* Cú kéo pan MỞ TRƯỚC rồi nét vẽ mới bắt đầu (bút vào trong khi ngón cái còn giữ chuột):
       `handlePanDown` đã qua cửa từ lâu, nên cửa phải đứng luôn ở đây. Không `endPan` — nhả tay
       ra vẫn là cú nhả của cú kéo ấy; chỉ ngừng DỜI ẢNH trong lúc còn nét. */
    if (dangVeNet()) return;
    /* Hiệu hai `clientX` là px CLIENT; `pan` và `maxX/maxY` là px BỐ CỤC — chia `drag.k` để ảnh
       đi ĐÚNG bằng tay trên MÀN HÌNH, không nhanh/chậm theo `--ui-zoom`. */
    setPan({
      x: clamp(drag.from.x + (event.clientX - drag.x) / drag.k, -geometry.maxX, geometry.maxX),
      y: clamp(drag.from.y + (event.clientY - drag.y) / drag.k, -geometry.maxY, geometry.maxY),
    });
  };

  const endPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!panRef.current) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    panRef.current = null;
    setPanning(false);
  };

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     BẤM RA NỀN / ESCAPE = BỎ CHỌN Ô COLLAGE
     ══════════════════════════════════════════════════════════════════════════════════════════
     `CollageCanvas` tự bỏ chọn khi bấm trúng nền CỦA TẤM CANVAS, nhưng khoảng trống mắt đọc là «ra
     ngoài» phần lớn nằm NGOÀI tấm canvas (vành nền chấm) — không thuộc cây của `CollageCanvas`. Hai
     cửa thoát này là chuyện của KHUNG XEM, nên sống ở đây.

     ĐỌC STORE BẰNG `getState()`, KHÔNG BẰNG HOOK: file này cố ý giữ vết đăng ký store ở mức nhỏ
     nhất (xem đầu file + `collageOpen`). Một lời gọi tại thời điểm sự kiện không sinh ra đăng ký
     nào — cùng chiêu `dropOntoCanvas` bên dưới đang dùng.

     BA THỨ KHÔNG ĐƯỢC PHÁ, mỗi thứ một điều kiện bên dưới:
       · MỘT CÚ KÉO KHÔNG PHẢI MỘT CÚ BẤM. Kéo pan bắt đầu trên nền thì lúc nhả tay vẫn đang ở
         trên nền — không có ngưỡng thì mỗi lần pan xong là mất luôn ô đang chọn. 3px, đúng con
         số `DRAG_THRESHOLD` mà ô collage dùng để tách bấm khỏi kéo: hai chỗ cùng phân biệt một
         thứ thì không được lệch tay nhau.
       · BẤM VÀO Ô / NÚT NỔI / TAY NẮM / LAYER DESIGN KHÔNG PHẢI "BẤM RA NGOÀI". Nên điều kiện
         viết theo lối KHẲNG ĐỊNH — target phải LÀ chính một trong ba hộp nền — chứ không phải
         "không nằm trong danh sách cấm": một danh sách cấm sẽ thiếu đúng cái được thêm ngày mai.
       · TAB THIẾT KẾ giữ nguyên: ở đó chuột thuộc về layer và `CollageCanvas` cũng CỐ Ý không bỏ
         chọn ô (xem `designMode` bên đó). Hai chỗ phải nói cùng một luật, không thì bấm trong
         canvas và bấm ngoài canvas cho hai kết quả khác nhau ở cùng một tab.
     ══════════════════════════════════════════════════════════════════════════════════════════ */

  /** Ngưỡng px tách BẤM khỏi KÉO — cùng con số với `DRAG_THRESHOLD` của ô collage. */
  const BACKDROP_SLOP = 3;

  /** Bỏ chọn, nhưng chỉ khi ĐANG có ô được chọn: `set()` của zustand luôn dựng một state object
   *  mới kể cả khi giá trị không đổi, và một cú bấm vu vơ trên nền không đáng một lượt đó. */
  const clearCollageTile = React.useCallback(() => {
    const store = useStore.getState();
    if (store.collageActiveTile === null) return;
    if (store.section === 'design') return; // tab Thiết kế: chuột là của layer, xem khối trên
    store.setCollageActiveTile(null);
  }, []);

  /**
   * Cú bấm có rơi vào NỀN không — ba hộp, và chỉ ba hộp:
   *   · `rootRef`    tờ giấy nền chấm (vành 16px quanh vùng đặt ảnh)
   *   · `contentRef` vùng đặt ảnh
   *   · con DUY NHẤT của `contentRef` ở nhánh collage — hộp gốc của `CollageCanvas` (`relative
   *     h-full w-full`). Tấm canvas, lớp chrome và `DesignOverlay` đều là hộp `absolute` NẰM
   *     TRONG nó, nên bấm trúng chính nó nghĩa là bấm vào khoảng trống quanh tấm canvas.
   * Không dùng `closest()` với một danh sách chọn: cây bên trong canvas là của file khác và nó
   * sẽ mọc thêm nút; một điều kiện khẳng định trên ba hộp nền thì không mục theo cây đó.
   */
  const isStageBackdrop = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    if (target === rootRef.current || target === contentRef.current) return true;
    return contentRef.current !== null && target.parentElement === contentRef.current;
  };

  const backdropRef = React.useRef<{ id: number; x: number; y: number } | null>(null);

  const handleBackdropDown = (event: React.PointerEvent<HTMLDivElement>) => {
    backdropRef.current =
      collageOpen && event.button === 0 && isStageBackdrop(event.target)
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
  };

  const handleBackdropUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const down = backdropRef.current;
    backdropRef.current = null;
    if (!down || down.id !== event.pointerId) return;
    if (
      Math.abs(event.clientX - down.x) > BACKDROP_SLOP ||
      Math.abs(event.clientY - down.y) > BACKDROP_SLOP
    ) {
      return; // đó là một cú KÉO (pan), không phải một cú bấm
    }
    // Nhả tay phải CÒN trên nền: nhấn ở nền rồi trượt lên một tay nắm mới nhả là cú bấm của tay
    // nắm đó, không phải của nền.
    if (!isStageBackdrop(event.target)) return;
    clearCollageTile();
  };

  /* ESCAPE — cửa thoát thứ hai, cho người không rời bàn phím. Ba cổng chặn giống hệt khối giữ
     phím `\` ở trên (ô nhập, phím tổ hợp, hộp thoại modal): Escape trong một hộp thoại đang mở
     là để ĐÓNG HỘP THOẠI, và một listener ở window sẽ ăn tranh mất nghĩa đó. */
  React.useEffect(() => {
    if (!collageOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (isTypingTarget(target)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      clearCollageTile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [collageOpen, clearCollageTile]);

  /* --- Zoom ---------------------------------------------------------------------------------- */
  const applyZoom = (next: number) => {
    /* ĐANG CÓ NÉT ⇒ KHUNG XEM ĐỨNG YÊN. Cùng luật với `wheel` và `handlePanDown`: bốn nút của
       cụm zoom, nút «1:1» và nút «Vừa khung» đều đổ về đây, nên một cửa ở đây khoá cả sáu. Bấm
       được zoom giữa nét là chuyện thật: bút vẽ ở tay phải, tay trái vẫn ở chuột/bàn phím. */
    if (dangVeNet()) return;
    // `zoomCeiling`, không phải `ZOOM_MAX`: đo trên app thật với ảnh 44,8 MP trên khung xem
    // 777 px, mức 1:1 nằm ở **15,86× fit** — kẹp vào 8 là làm nút «100%» KHÔNG BAO GIỜ tới được
    // pixel thật, và không có gì báo. Xem `zoomCeil`.
    const level = clamp(next, ZOOM_MIN, zoomCeiling);
    setZoom(level);
    if (level <= ZOOM_MIN) setPan({ x: 0, y: 0 });
  };

  /**
   * 1:1 — §3.5. Đưa mức phóng tới chỗ **một pixel của khung ảnh thật = một pixel CSS**.
   *
   *   · MẪU SỐ là `fitW` (bề rộng ảnh đang vẽ), KHÔNG phải `box.w` (bề rộng tờ giấy): ảnh chân dung
   *     fit theo chiều cao nên chia cho `box.w` là dừng hụt (~65% thật trên khung 1440px, ảnh 2:3).
   *   · TỬ SỐ là `frameSize` quy đổi từ chính tấm proxy đang hiện, KHÔNG phải `sourceWidth` của file
   *     gốc — đúng cả khi ảnh đã cắt/xoay.
   *
   * Tới ngưỡng đó thì vùng đang nhìn được THAY bằng ô 1:1 thật (`useTile`).
   */
  const handleActual = () => {
    if (!geometry) return;
    const target = frameSize
      ? frameSize.w / geometry.fitW
      : natural
        ? natural.w / geometry.fitW
        : 1;
    applyZoom(target);
  };

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     CMD + CUỘN = PHÓNG TO · CUỘN THƯỜNG = DỊCH ẢNH (nếp Photoshop / Figma)
     ══════════════════════════════════════════════════════════════════════════════════════════
     Ba đường, một listener:

       Cmd (hoặc Ctrl)  → phóng to/thu nhỏ, TÂM BÁM CON TRỎ
       cuộn thường      → dịch ảnh lên/xuống
       Shift + cuộn     → dịch ảnh trái/phải (quy ước sẵn có của trình duyệt)

     ── VÌ SAO KHÔNG DÙNG `onWheel` CỦA REACT ─────────────────────────────────────────────────
     React gắn `wheel` ở gốc cây dưới dạng listener THỤ ĐỘNG (passive), và một listener thụ động
     thì `preventDefault()` không có tác dụng — trình duyệt còn ghi một dòng cảnh báo ra console.
     Mất `preventDefault` ở đây là mất đúng thứ quan trọng nhất: Cmd+cuộn sẽ phóng to CẢ GIAO
     DIỆN APP (zoom của trình duyệt) thay vì phóng to tấm ảnh. Nên listener phải gắn tay với
     `{ passive: false }`.

     ── TÂM PHÓNG BÁM CON TRỎ, KHÔNG BÁM GIỮA KHUNG ───────────────────────────────────────────
     `geometry` cho biết ảnh đang vẽ ở đâu, nên điểm dưới con trỏ quy được về toạ độ CHUẨN HOÁ
     của chính tấm ảnh (u, v ∈ 0..1). Sau khi đổi mức phóng, giải ngược ra `pan` sao cho đúng
     điểm (u, v) đó rơi lại vào đúng chỗ con trỏ đang đứng.

     ── HAI CÁI BẪY CỦA `deltaY` ───────────────────────────────────────────────────────────────
       · `deltaMode` — chuột rời thường báo theo DÒNG (`1`) chứ không theo pixel (`0`), và một
         "dòng" là ~16 px. Không quy đổi thì một nấc chuột chỉ nhích ảnh 3 px.
       · Trackpad chụm hai ngón phát ra `wheel` với `ctrlKey = true` (quy ước của trình duyệt),
         nên nhánh phóng to nhận CẢ `metaKey` lẫn `ctrlKey` — chụm ngón cũng phóng ảnh.
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  const rootRef = React.useRef<HTMLDivElement>(null);

  /** Một nấc cuộn đổi mức phóng bao nhiêu. e^(120 × 0,0022) ≈ 1,30 — sát bậc ×1,33 của nút bấm. */
  const ZOOM_PER_PIXEL = 0.0022;

  /** `deltaY` về pixel. `0` = pixel, `1` = dòng (~16 px), `2` = cả trang. */
  const wheelPixels = (delta: number, mode: number, page: number): number =>
    mode === 1 ? delta * 16 : mode === 2 ? delta * page : delta;

  /* Handler viết lại MỖI lượt render nhưng listener chỉ gắn MỘT lần: gắn/gỡ listener theo từng
     lượt render sẽ tháo mất `{ passive: false }` giữa lúc người dùng đang cuộn, và trên trackpad
     thì một chuỗi wheel kéo dài cả giây. Ô `wheelRef` là chỗ duy nhất phải cập nhật. */
  const wheelRef = React.useRef<(event: WheelEvent) => void>(() => {});
  wheelRef.current = (event: WheelEvent) => {
    // Chặn TRƯỚC mọi nhánh rẽ: kể cả khi chưa mở ảnh nào, Cmd+cuộn trên khung xem cũng không
    // được phép phóng to giao diện app.
    event.preventDefault();

    /* ĐANG CÓ NÉT VẼ ⇒ KHUNG XEM ĐỨNG YÊN: ảnh trôi giữa một nét là chấm đã đắp theo hệ toạ độ cũ còn
       chấm mới theo hệ mới («cọ giật ở rìa»). Nét vẽ CHIẾM QUYỀN khung xem; xem
       `components/canvas/khoaKhungXem.ts`. */
    if (dangVeNet()) return;

    const node = contentRef.current;
    const geo = geometry;
    if (!node || !geo) return;

    const dx = wheelPixels(event.deltaX, event.deltaMode, box.w);
    const dy = wheelPixels(event.deltaY, event.deltaMode, box.h);

    if (event.metaKey || event.ctrlKey) {
      const next = clamp(zoomLevel * Math.exp(-dy * ZOOM_PER_PIXEL), ZOOM_MIN, zoomCeiling);
      if (Math.abs(next - zoomLevel) < 1e-4) return;

      /* VỀ PX BỐ CỤC NGAY TẠI ĐÂY. `rect` và `event.clientX/Y` là px CLIENT; mọi số dưới
         đây — `geo.left/top/drawW/drawH/paneW`, `box.w/h`, `maxX/maxY`, và cả `pan` đem đi
         `setPan` — là px BỐ CỤC. Chia `k` một lần ở đầu là cả khối còn lại đúng đơn vị, không
         phải rắc phép chia vào bảy chỗ. Ở `--ui-zoom` = 1 thì `k` = 1 CHÍNH XÁC ⇒ không một
         con số nào đổi; xem `thangCua` cho số đo của cái bẫy này. */
      const rect = node.getBoundingClientRect();
      const k = thangCua(node, rect);
      const cx = (event.clientX - rect.left) / k;
      const cy = (event.clientY - rect.top) / k;
      // A/B: tâm phóng bám khung DƯỚI CON TRỎ. Hai khung dùng chung một `pan` nên chỉ neo chính
      // xác được MỘT khung — chọn khung con trỏ đang đứng trên, vì đó là vùng mắt đang soi; khung
      // kia trôi theo cùng lượng pan. Ranh giới chọn khung lấy giữa khe hở. Ngoài A/B thì
      // `abOffset = 0` → `paneBase = 0`, `frameLeft = geo.left` và công thức trở về nguyên bản.
      const paneBase = geo.abOffset > 0 && cx < geo.paneW + GAP_AB / 2 ? 0 : geo.abOffset;
      const frameLeft = geo.left - geo.abOffset + paneBase;
      // Điểm dưới con trỏ, tính theo chính tấm ảnh. Con trỏ ở ngoài mép ảnh (trên nền chấm) thì
      // u/v nằm ngoài 0..1 — KHÔNG kẹp: phép giải ngược bên dưới vẫn đúng, và kẹp lại sẽ làm ảnh
      // giật một cái khi cuộn ở rìa khung.
      const u = (cx - frameLeft) / geo.drawW;
      const v = (cy - geo.top) / geo.drawH;

      const drawW = geo.fitW * next;
      const drawH = geo.fitH * next;
      // `paneW`, không phải `box.w`: ở A/B biên pan tính theo NỬA khung; ngoài A/B hai số bằng nhau.
      const maxX = Math.max(0, (drawW - geo.paneW) / 2);
      const maxY = Math.max(0, (drawH - box.h) / 2);

      setZoom(next);
      setPan({
        x: clamp(cx - u * drawW - paneBase - (geo.paneW - drawW) / 2, -maxX, maxX),
        y: clamp(cy - v * drawH - (box.h - drawH) / 2, -maxY, maxY),
      });
      return;
    }

    // Shift+cuộn: một số chuột/hệ máy tự đổi `deltaY` thành `deltaX`, một số thì không. Nhận cả
    // hai, nếu không thì Shift+cuộn im lặng không làm gì trên đúng một nửa số máy.
    const moveX = event.shiftKey && dx === 0 ? dy : dx;
    const moveY = event.shiftKey && dx === 0 ? 0 : dy;
    if (moveX === 0 && moveY === 0) return;

    setPan({
      x: clamp(panValue.x - moveX, -geo.maxX, geo.maxX),
      y: clamp(panValue.y - moveY, -geo.maxY, geo.maxY),
    });
  };

  React.useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const handler = (event: WheelEvent) => wheelRef.current(event);
    node.addEventListener('wheel', handler, { passive: false });
    return () => node.removeEventListener('wheel', handler);
  }, []);

  /* --- Tín hiệu "đang bận" (§3.3) ------------------------------------------------------------ */
  const busy = previewState.phase === 'rendering' || previewState.phase === 'warming';
  const since = previewState.phase === 'rendering' ? previewState.since : null;
  const [busyBar, setBusyBar] = React.useState(false);
  // CORE-01: «đang vá» chỉ nói khi KHÔNG bận — một lượt render mới của người dùng thắng (chip bận lo phần ấy).
  const dangVa = refining && !busy;

  React.useEffect(() => {
    if (!busy) {
      setBusyBar(false);
      return;
    }
    // 400 ms, theo SỐ ĐO THẬT (round trip HTTP đầy đủ, proxy 1600px, ảnh nguồn 45 MP, trung vị 5 lần):
    //
    //     identity                21– 23 ms      wrinkle.forehead=50     37– 47 ms
    //     skin.skin_softening=30  56– 80 ms      color.exposure=0.3      73–126 ms
    //     blemish_amount=50           66 ms      reshape.face_l=20      273–313 ms
    //     cả chuỗi, 7 nhóm bật    523–655 ms
    //
    // Ở 400 ms thì toàn bộ nhóm thanh trượt thông thường (21–126 ms) chạy im lặng, và chỉ những
    // lượt render thật sự lâu mới báo.
    const timer = window.setTimeout(() => setBusyBar(true), 400);
    return () => window.clearTimeout(timer);
  }, [busy, since]);

  /* --- Kéo-thả -------------------------------------------------------------------------- */
  // Cờ «đang rê file qua đây» nay do ROUTER bơm vào (`onHover` bên dưới), không còn tự đếm
  // dragenter/dragleave: router chỉ sáng đúng MỘT vùng mỗi lúc nên không có chuyện nhấp nháy
  // khi con trỏ đi qua ranh giới hai phần tử con — cái bẫy mà bộ đếm cũ sinh ra để đỡ.
  const [dropping, setDropping] = React.useState(false);

  /**
   * KÉO ẢNH VÀO KHUNG TRỐNG — E4 ("thả một hay nhiều ảnh đã chỉnh vào canvas để xếp").
   *
   * Thả file lên một TÀI LIỆU CANVAS có nghĩa khác hẳn thả lên khung xem thường:
   *   · ảnh thường → nạp thêm ảnh vào THƯ VIỆN (đường cũ, `onDropFiles` → `importDropped`)
   *   · canvas     → đặt từng ảnh thành một LỚP DESIGN ngay tại chỗ vừa thả
   * Trộn hai đường là một cú thả duy nhất có hai kết quả không đoán trước được, nên nhánh rẽ
   * nằm ở `canvas !== null` chứ không ở một công tắc nào.
   *
   * ĐẶT ĐÚNG CHỖ THẢ, không dồn hết vào giữa: `geometry` đã có sẵn góc trái-trên và khổ vẽ của
   * khung, nên điểm thả quy về toạ độ chuẩn hoá 0..1 rồi qua `placeAt` là ra (anchor, dx, dy).
   * Thả nhiều ảnh một lần thì XẾP SO LE 3% mỗi tấm — chồng khít lên nhau thì tấm thứ hai trở đi
   * biến mất sau tấm đầu và người dùng tưởng chỉ một tấm được thêm.
   *
   * `useStore`/`useDesignStore` đọc bằng `getState()` NGAY TRONG lúc thả, không phải bằng hook:
   * file này cố ý không đăng ký store nào (xem đầu file), và một lần đọc tại thời điểm sự kiện
   * thì không sinh ra đăng ký nào cả.
   */
  const geometryRef = React.useRef(geometry);
  geometryRef.current = geometry;

  /* Nhận một danh sách HÀM NẠP chứ không nhận `File[]`: tấm ảnh tới đây bằng hai đường khác hẳn —
     `File` + objectURL ở bản web, đường dẫn + asset protocol ở bản cài — mà phần ĐẶT LỚP y hệt. Tách
     ở ranh giới "làm sao ra được (src, aspect)" giữ phép xếp so le, `placeAt` và quy tắc
     chọn-tấm-vừa-đặt chỉ có một bản. */
  const dropOntoCanvas = React.useCallback(async (
    loaders: Array<() => Promise<{ src: string; aspect: number }>>,
    clientX: number,
    clientY: number,
  ) => {
    const photoId = useStore.getState().photoId;
    const node = contentRef.current;
    const geo = geometryRef.current;
    if (!photoId || !node) return;

    const design = useDesignStore.getState();
    const frame = design.frame ?? { w: 1000, h: 1000 };

    // Điểm thả trong hệ toạ độ của TẤM ẢNH (0..1). Không có `geometry` (khung chưa đo xong) thì
    // rơi về giữa khung — vẫn đặt được, chỉ là không đúng chỗ con trỏ.
    /* `clientX/Y` và `rect` là px CLIENT, `geo.left/top/drawW/drawH` là px BỐ CỤC ⇒ chia thang giao
       diện TRƯỚC khi trừ `geo.left`. CHỈ chia Ở ĐÂY, bên trong phép trừ toạ độ: hit-test của router
       (`lib/dropRouter.ts` `zoneAt`) dùng `elementFromPoint`, thứ KHÔNG được chia zoom. */
    const rect = node.getBoundingClientRect();
    const k = thangCua(node, rect);
    const u = geo ? clamp(((clientX - rect.left) / k - geo.left) / geo.drawW, 0, 1) : 0.5;
    const v = geo ? clamp(((clientY - rect.top) / k - geo.top) / geo.drawH, 0, 1) : 0.5;

    let placed = 0;
    for (const load of loaders) {
      let loaded: { src: string; aspect: number };
      try {
        loaded = await load();
      } catch {
        continue; // file ảnh hỏng: bỏ qua tấm đó, những tấm còn lại vẫn vào
      }
      const layer = makeImage(loaded.src, loaded.aspect);
      const cascade = placed * 0.03;
      const spot = placeAt(
        clamp(u + cascade, 0, 1) * frame.w,
        clamp(v + cascade, 0, 1) * frame.h,
        frame.w,
        frame.h,
      );
      design.addLayer(photoId, { ...layer, ...spot });
      // Chọn tấm vừa đặt: người dùng thả xong là muốn chỉnh nó ngay, và bảng thuộc tính chỉ
      // hiện layer đang chọn.
      design.select(layer.id);
      placed += 1;
    }
  }, []);

  /* VÙNG THẢ «retouch-photos» — bản đăng ký DUY NHẤT của id này trong cả app.
     Đặt ở ĐÂY chứ không ở App.tsx dù App mới là nơi nạp thư viện: Viewer là mặt phẳng người ta
     THẤY và nhắm vào khi thả, nó giữ cờ `dropping`, và chỉ nó biết cú thả này rơi lên một CANVAS
     đang mở hay lên khung xem thường — hai nghĩa khác hẳn nhau (xem `dropOntoCanvas`). App chỉ
     cấp hai đường ra: `onDropFiles` (bản web) và `onDropPaths` (bản cài).
     Hit-test trượt ra header/panel/dải phim cũng rơi về đúng zone này, vì router lấy nó làm
     vùng mặc định của workspace Retouch. */
  React.useEffect(
    () =>
      registerDropZone('retouch-photos', {
        onHover: setDropping,
        onDrop: ({ paths, files, client }) => {
          if (!canvas) {
            if (paths.length) onDropPaths?.(paths);
            else if (files.length) onDropFiles?.(files);
            return;
          }
          /* FILE DỰ ÁN / PSD thả lên một canvas ĐANG MỞ vẫn phải MỞ được: `dropOntoCanvas` chỉ ăn
             ảnh nên không tách ra là cú thả chết im lặng — không lớp mới, không canvas mới,
             không một lời. Ảnh đi tiếp vào canvas như cũ. */
          if (paths.length) {
            const projects = paths.filter((p) => isProjectFile(p) || isPsdFile(p));
            const images = paths.filter((p) => !isProjectFile(p) && !isPsdFile(p) && CANVAS_DROP_EXT.test(p));
            if (projects.length) onDropPaths?.(projects);
            if (images.length) {
              void dropOntoCanvas(images.map((p) => () => readDroppedPathImage(p)), client.x, client.y);
            }
            return;
          }
          const projects = files.filter((f) => isProjectFile(f.name) || isPsdFile(f.name));
          const images = files.filter(
            (f) => !isProjectFile(f.name) && !isPsdFile(f.name) && f.type.startsWith('image/'),
          );
          if (projects.length) onDropFiles?.(projects);
          if (images.length) {
            void dropOntoCanvas(images.map((f) => () => readDroppedImage(f)), client.x, client.y);
          }
        },
      }),
    [canvas, dropOntoCanvas, onDropFiles, onDropPaths],
  );

  const stale = previewState.phase === 'error';
  /* ENGINE KHÔNG GỌI ĐƯỢC (RT-05) — đọc thẳng `healthState` của store (cùng ngoại lệ với
     `collageOpen` ở trên: một selector, một giá trị nguyên thuỷ, chỉ đổi khi engine sống/chết).
     Hai nguồn gộp một: lượt preview vừa hỏng vì status 0, HOẶC vòng hỏi /health báo chết trong lúc
     người dùng đang đứng yên. Không có đường này thì engine bị kill giữa phiên chỉ hiện «Preview
     out of date · Retry» — bấm Retry mãi vẫn thế, và không ai nói «engine đã tắt». */
  const healthState = useStore((s) => s.healthState);
  const engineDown =
    (stale && previewState.reason === 'unreachable') || (healthState === 'unreachable' && hasPhotoForChip(beforeUrl, afterUrl));
  const staleMessage = stale && !engineDown ? previewState.message : null;
  const warming = previewState.phase === 'warming' && !beforeUrl;
  const unreadable = error?.kind === 'unreadable' ? error : null;
  const timedOut = error?.kind === 'timeout';
  const hasPhoto = beforeUrl !== null || afterUrl !== null;
  // Canvas là NỘI DUNG hợp lệ dù không có bitmap: nó phải rẽ vào nhánh "có nội dung" (vẽ nền +
  // DesignOverlay), KHÔNG rơi vào màn rỗng «Start from Blank». `hasContent` gộp hai đường.
  const hasCanvas = canvas !== null;
  const hasContent = hasPhoto || hasCanvas;

  return (
    <div
      ref={rootRef}
      className={cn(
        // TỜ GIẤY. Lõm xuống: `bg-dots`, không `shadow-*`, không `border`. `overflow-hidden` là thứ
        // giữ chip báo bận nằm TRONG bo góc 20px (§3.3) và cắt ảnh khi zoom.
        'relative h-full w-full overflow-hidden rounded-card bg-dots',
        // Viền chỉ xuất hiện khi đang rê file qua — phản hồi duy nhất cho biết "thả được ở đây".
        dropping && 'outline-2 outline-offset-[-2px] outline-brand',
        className,
      )}
      /* Mốc hit-test của router (`lib/dropRouter.ts`). Trên bản cài không còn sự kiện DOM nào
         cho cú thả, nên thuộc tính này LÀ cách duy nhất router biết vùng nào nằm dưới con trỏ. */
      data-drop-zone="retouch-photos"
      /* Bấm ra NỀN = bỏ chọn ô collage. Gắn ở ROOT chứ không ở vùng đặt ảnh: vành 16px giữa mép
         tờ giấy và tấm ảnh cũng là "ngoài canvas" theo mắt người dùng. Sự kiện của ô/nút/tay nắm
         vẫn nổi lên tới đây — chúng bị loại bằng `isStageBackdrop`, không bằng `stopPropagation`
         rải trong cây của file khác. */
      onPointerDown={handleBackdropDown}
      onPointerUp={handleBackdropUp}
      onPointerCancel={() => {
        backdropRef.current = null;
      }}
      aria-busy={busy || undefined}
    >
      {/* --- CHIP BÁO BẬN: góc trên-trái, bên trong bo góc (§3.3). -------------------------------
          `animate-pulse` trên một chấm nhỏ, chứ không phải một thanh chạy ngang: một keyframe mới
          sẽ phải sống trong `index.css`, và file token không phải của màn hình này. Nhịp thở của
          chấm brand đọc ra là "đang chạy" y hệt, và `@media (prefers-reduced-motion)` ở cuối
          index.css đã lo phần tắt nó cho người cần. */}
      {/* TÍN HIỆU BẬN — nhỏ, nằm ở rìa, KHÔNG cắt ngang ảnh.
          Bản trước là một dải `bg-brand` đặc chạy hết chiều ngang ngay trên mép ảnh, bật/tắt dứt
          khoát. Ở giữa một phiên chỉnh ảnh, thứ nhấp nháy ngay cạnh vùng đang nhìn sẽ kéo mắt ra
          khỏi khuôn mặt — đúng phần mà người dùng đang đánh giá. Nó nằm cùng góc với các chip
          trạng thái khác, để mọi thứ "app đang nói gì đó" tụ về một chỗ. */}
      {busyBar ? (
        <div
          className="absolute top-4 left-4 z-30 flex items-center gap-2 rounded-control bg-surface/85 px-2 py-1 shadow-resting backdrop-blur-sm"
          aria-hidden="true"
        >
          <span className="size-1.5 animate-pulse rounded-full bg-brand" />
          {/* Chip dùng ĐÚNG hai khoá mà câu `aria-live` bên dưới đang đọc (không đẻ khoá mới) — mắt và
              tai nói cùng một câu cho cùng một trạng thái. KHÔNG dùng khoá «Rendering»: i18n.cut.ts
              khai nó là «Đang xuất» và mảnh cut spread SAU base nên thắng. Gate: check:chip:ban.
              (Cố ý KHÔNG viết lời gọi t(…) của khoá ấy trong chú thích: máy quét i18n đếm người đọc
              bằng chuỗi, một lời gọi nằm trong chú thích là một người đọc GIẢ.) */}
          <span className="text-caption text-ink-soft">
            {warming ? t('Analysing the face') : t('Rendering the preview')}
          </span>
        </div>
      ) : dangVa ? (
        /* CORE-01 — «ĐANG VÁ CHI TIẾT»: cùng chỗ, cùng khuôn với chip bận nhưng LẶNG hơn (chấm xám, không nhấp
           nháy): ảnh đã lên và tay đã rảnh, đây chỉ là lời khai rằng khung đủ (LaMa) còn đang tới. */
        <div
          className="absolute top-4 left-4 z-30 flex items-center gap-2 rounded-control bg-surface/85 px-2 py-1 shadow-resting backdrop-blur-sm"
          aria-hidden="true"
          data-dang-va=""
        >
          <span className="size-1.5 rounded-full bg-ink-soft" />
          <span className="text-caption text-ink-soft">{t('Refining details')}</span>
        </div>
      ) : null}

      {/* Câu tường thuật cho trình đọc màn hình. §3.3 yêu cầu `aria-live="polite"`, và nó phải ở
          ngoài mọi nhánh render để đừng bị tháo ra lắp vào cùng lúc nội dung đổi. */}
      <span className="sr-only" aria-live="polite">
        {warming
          ? t('Analysing the face')
          : busy
            ? t('Rendering the preview')
            : stale
              ? t('The preview failed')
              : dangVa
                ? t('Refining details')
                : ''}
      </span>

      {/* --- Vùng đặt ảnh. `inset-4` (16px, đúng lưới 4) là khoảng thở giữa mép tờ giấy và tấm
              ảnh, và chính hộp này — không phải root — là cái `geometry` đo, nên fit tính ra đã
              trừ sẵn khoảng thở thay vì phải nhớ trừ ở ba chỗ. --------------------------------- */}
      <div
        ref={contentRef}
        onPointerDown={handlePanDown}
        onPointerMove={handlePanMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        className={cn(
          'absolute inset-4 touch-none',
          canPan ? (panning ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default',
        )}
      >
        {collageOpen ? (
          /* NHÁNH COLLAGE — chiếm trọn vùng đặt ảnh, ĐI TRƯỚC mọi nhánh khác: một tài liệu
             collage không đi qua `/preview` nên `unreadable`/`warming`/`hasContent` đều nói về
             một tấm ảnh KHÔNG tồn tại ở đây; để chúng thắng là màn khởi động hiện đè lên một
             tài liệu đang mở. Mọi hình học (fit, scale, ô) collage tự lo bên trong — geometry/
             pan/zoom của ảnh thường không bị đụng một dòng nào. */
          <CollageCanvas />
        ) : unreadable ? (
          <StagePlaceholder
            icon={<FileWarning />}
            title={t("Couldn't read this photo")}
            detail={fileName}
            /* Nguyên văn từ server, KHÔNG diễn giải lại (§6.4). */
            message={unreadable.message}
            tone="warn"
            actions={
              <>
                {onSkipPhoto ? (
                  <Button variant="secondary" onClick={onSkipPhoto}>
                    {t('Skip this photo')}
                  </Button>
                ) : null}
                {onRetryPhoto ? (
                  <Button variant="primary" onClick={onRetryPhoto}>
                    {t('Retry')}
                  </Button>
                ) : null}
              </>
            }
          />
        ) : timedOut ? (
          <StagePlaceholder
            icon={<AlertTriangle />}
            title={t('The engine stopped answering')}
            /* Timeout là loại lỗi RIÊNG, không gộp với `unreadable` — hai nguyên nhân khác nhau
               thì hai cách sửa khác nhau (§6.4). */
            message={t('No response after 8 seconds.')}
            tone="warn"
            actions={
              onRetryPhoto ? (
                <Button variant="primary" onClick={onRetryPhoto}>
                  {t('Retry')}
                </Button>
              ) : null
            }
          />
        ) : warming ? (
          /* Phiên LẠNH: trường hợp DUY NHẤT stage được phép trống (§3.3). Một dòng chữ, không
             spinner — 640 ms không đủ dài để cần một cái vòng quay, nhưng đủ dài để cần một lời. */
          <div className="flex h-full w-full items-center justify-center">
            <p className="text-caption text-ink-soft">{t('Analysing the face…')}</p>
          </div>
        ) : !hasContent ? (
          /* MÀN KHỞI ĐỘNG §1. ĐÚNG HAI đường vào ngang hàng: «Choose Photos» (ảnh có sẵn) và «Start from
             Blank» (tài liệu mới, bung ra Collage/Blank Canvas trong popover). Không có nút chọn thư
             mục ở đây — cả thư mục vẫn vào được bằng KÉO-THẢ (`onDropFiles` → `importDropped`).
             Dòng mô tả phải có (mọi `StagePlaceholder` đều có `message`) và nói đúng hai đường ấy. */
          <StagePlaceholder
            icon={<ImagePlus />}
            title={t('Drop photos here')}
            message={t('Choose photos to retouch, or start a new blank document.')}
            tone="neutral"
            actions={
              <div className="flex items-center gap-2">
                {onPickPhotos ? (
                  <Button variant="primary" onClick={onPickPhotos}>
                    {t('Choose Photos')}
                  </Button>
                ) : null}
                <StartPopover onBlankCanvas={onStartBlankCanvas} onCollage={onStartCollage} />
              </div>
            }
          />
        ) : (
          <>
            {/* ── KHUNG BEFORE của chế độ A/B — khung THÊM, không phải khung chủ ────────────────
                Chỉ tồn tại ở `mode === 'ab'`. Cùng fitW/fitH và cùng chuỗi transform với khung
                chủ — MỘT nguồn số nên pan/zoom hai khung đồng bộ mà không có mã đồng bộ hoá nào —
                chỉ dịch sang pane TRÁI bằng `left - abOffset`. Không clip-path, không ô 1:1,
                không overlay: nó là ảnh gốc để ĐỐI CHIẾU, mọi công cụ vẫn sống bên khung after
                (xem chú thích trong `geometry`). */}
            {mode === 'ab' && beforeUrl && geometry ? (
              <div
                className="absolute top-0 left-0 origin-top-left overflow-hidden rounded-control shadow-raised"
                style={{
                  width: `${geometry.fitW}px`,
                  height: `${geometry.fitH}px`,
                  transform: `translate3d(${geometry.left - geometry.abOffset}px, ${geometry.top}px, 0) scale(${geometry.zoom})`,
                  ...(geometry.clipPane ? { clipPath: geometry.clipPane } : {}),
                }}
              >
                <img
                  src={soSanhUrl ?? beforeUrl}
                  alt={soSanhUrl ? nhanSoSanh : t('The photo before retouching')}
                  draggable={false}
                  className="block h-full w-full select-none"
                />
              </div>
            ) : null}

            {/* --- TẤM ẢNH. Bo góc + `shadow-raised`: nó nổi trên tờ giấy. ---------------------- */}
            <div
              className={cn(
                'absolute top-0 left-0 origin-top-left overflow-hidden rounded-control shadow-raised',
                geometry ? 'opacity-100' : 'opacity-0',
              )}
              style={
                geometry
                  ? {
                      width: `${geometry.fitW}px`,
                      height: `${geometry.fitH}px`,
                      transform: `translate3d(${geometry.left}px, ${geometry.top}px, 0) scale(${geometry.zoom})`,
                      ...(geometry.clipPane ? { clipPath: geometry.clipPane } : {}),
                    }
                  : undefined
              }
            >
              {/* NỀN CANVAS (§3). Thay chỗ hai ảnh khi tài liệu là Blank Canvas: trắng/màu đặc,
                  hoặc ô caro cho vùng trong suốt. `DesignOverlay` vẽ lên trên như trên một tấm
                  ảnh — cùng hộp hình học, cùng zoom. */}
              {canvas ? (
                <div className="absolute inset-0" style={canvasBackgroundStyle(canvas.background)} aria-hidden="true" />
              ) : null}
              {/* Cả hai ảnh luôn ở trong DOM. Đổi chế độ chỉ đổi `clip-path` của cái trên. */}
              {beforeUrl ? (
                <img
                  src={beforeUrl}
                  alt={t('The photo before retouching')}
                  draggable={false}
                  className="block h-full w-full select-none"
                />
              ) : null}
              {/* LỚP SO SÁNH (HM-RT-14) — chỉ ở Chia đôi và KHÔNG khi đang giữ `\` (giữ phím = ảnh gốc). Nằm TRÊN ảnh
                  gốc, DƯỚI ảnh after: phần after bị `clip-path` ăn mất để lộ nó ra. */}
              {soSanhUrl && mode === 'split' && !peek ? (
                <img
                  src={soSanhUrl}
                  alt={nhanSoSanh}
                  draggable={false}
                  data-lop-so-sanh=""
                  className="absolute inset-0 block h-full w-full select-none"
                />
              ) : null}
              {afterUrl ? (
                <img
                  src={afterUrl}
                  alt={t('The photo after retouching')}
                  draggable={false}
                  className="absolute inset-0 block h-full w-full select-none"
                  /* §1.1: `clip-path: inset(0 0 0 var(--split))` — ăn mòn từ mép TRÁI, nên trái
                     đường chia là ảnh gốc và phải đường chia là kết quả. */
                  style={{ clipPath: `inset(0 0 0 ${clipLeft}%)` }}
                />
              ) : null}
              {/* KÉO MÀU: canvas WebGL2 đè đúng lên ảnh `after`, chỉ lộ ra SAU một lệnh vẽ thành công trong
                  lúc kéo nhóm màu — `After + Δf(Before)`, xem `lib/lutKeo.ts`. Cùng `clip-path` để A/B
                  kéo chia vẫn đúng; hỏng thì ảnh `after` thật vẫn nằm ngay dưới. */}
              <LopLutKeo afterUrl={afterUrl} clipLeft={clipLeft} />

              {/* ── Ô SOI 1:1 — PIXEL THẬT, ĐÈ LÊN ĐÚNG VÙNG ĐANG NHÌN ────────────────────
                  NẰM TRONG hộp đã `scale()`, khác mọi lớp phủ khác của file này — và đó chính
                  là điều kiện để nó khớp. Hộp này mang hệ toạ độ CHUẨN HOÁ của tấm ảnh (rộng
                  `fitW`, cao `fitH`), nên `left/top/width/height` tính bằng phần trăm đặt ô
                  đúng lên vùng ảnh nó thay thế, ở MỌI mức phóng và MỌI vị trí pan, không cần
                  một phép đổi hệ quy chiếu nào. Các lớp phủ kia phải ở NGOÀI `scale()` vì nét
                  vẽ và tay nắm của chúng không được dày lên theo zoom; ô này thì NGƯỢC LẠI —
                  nó là pixel ảnh, nó PHẢI phóng cùng ảnh.

                  Vẽ SAU hai `<img>` nên nó nằm trên, và chỉ phủ đúng phần nó có dữ liệu thật;
                  phần còn lại của ảnh vẫn là proxy (nằm ngoài màn hình).

                  `aria-hidden`: về mặt nội dung đây vẫn là tấm ảnh ngay bên dưới, chỉ nét hơn.
                  Hai `alt` cho cùng một tấm ảnh là trình đọc màn hình đọc nó hai lần. */}
              {tile.url && tile.rect ? (
                <img
                  src={tile.url}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="absolute block select-none"
                  style={{
                    left: `${tile.rect[0] * 100}%`,
                    top: `${tile.rect[1] * 100}%`,
                    width: `${tile.rect[2] * 100}%`,
                    height: `${tile.rect[3] * 100}%`,
                  }}
                />
              ) : null}
              {/* CẢNH BÁO CHÁY / BẾT: cờ tắt ⇒ `null`, không mount gì. SAU ô 1:1 để nằm trên cùng; trong hộp
                  `scale()` + cùng `clip-path` ⇒ zoom / pan / vạch chia tự khớp. */}
              <LopCanhBaoClip afterUrl={afterUrl} beforeUrl={beforeUrl} clipLeft={clipLeft} />
              {/* SOI VÙNG NÉT (HM-AI-28/RT-17) — cùng khuôn, cờ tắt ⇒ `null`. */}
              <LopVungNet afterUrl={afterUrl} beforeUrl={beforeUrl} clipLeft={clipLeft} />
            </div>

            {/* ── NHÃN A/B — hai chip nhỏ góc trên-trái mỗi khung, chỉ ở chế độ A/B ─────────────
                Ở NGOÀI transform (cùng lý do với mọi overlay: chữ không được phóng theo zoom),
                định vị bằng chính `geometry` nên bám đúng góc khung ở mọi mức pan/zoom.
                `pointer-events-none`: nhãn là chú thích, không được nuốt cú kéo pan. */}
            {mode === 'ab' && geometry ? (
              /* Nhãn BÁM PANE, không bám ảnh, khi ảnh đã tràn: phóng quá 100% thì góc trên-trái của khung
                 nằm ngoài pane và nhãn bám theo nó sẽ bị cắt. Kẹp vào [mépPane+8, mépPane+paneW−rộng−8].
                 `NHAN_AB_W` là bề ngang lớn nhất của chip (chữ AFTER/BEFORE + đệm). */
              (() => {
                /* Nhãn trái là tên snapshot khi so với snapshot (≤ `max-w-40` = 160 px, cắt đuôi) — trần kẹp theo đó. */
                const NHAN_AB_W = soSanhUrl ? 160 : 72;
                const nhanX = (goc: number, mepPane: number): number =>
                  clamp(goc + 8, mepPane + 8, mepPane + geometry.paneW - NHAN_AB_W);
                const nhanY = clamp(geometry.top + 8, 8, Math.max(8, box.h - 32));
                return (
                  <>
                    {beforeUrl ? (
                      <span
                        className="pointer-events-none absolute z-10 max-w-40 truncate rounded-control bg-surface/85 px-2 py-0.5 text-caption text-ink-soft shadow-resting backdrop-blur-sm"
                        style={{
                          left: `${nhanX(geometry.left - geometry.abOffset, 0)}px`,
                          top: `${nhanY}px`,
                        }}
                      >
                        {soSanhUrl ? nhanSoSanh : t('BEFORE')}
                      </span>
                    ) : null}
                    {afterUrl ? (
                      <span
                        className="pointer-events-none absolute z-10 rounded-control bg-surface/85 px-2 py-0.5 text-caption text-ink-soft shadow-resting backdrop-blur-sm"
                        style={{
                          left: `${nhanX(geometry.left, geometry.abOffset)}px`,
                          top: `${nhanY}px`,
                        }}
                      >
                        {t('AFTER')}
                      </span>
                    ) : null}
                  </>
                );
              })()
            ) : null}

            {/* --- Đường chia. NGOÀI transform, nhưng đặt đúng lên hình chữ nhật của ảnh. -------
                Nếu nó nằm trong `scale()`, ở zoom 4× đường kẻ 2px sẽ vẽ ra 8px và cái nắm 28px
                thành 112px. Đặt ra ngoài rồi định vị bằng chính `geometry` là cách duy nhất giữ
                được cả hai: dày đúng 2px ở mọi mức zoom, mà phần trăm vẫn tính trên bề rộng ẢNH
                (đúng hệ quy chiếu của `clip-path`) chứ không phải bề rộng tờ giấy. */}
            {/* KHUNG CẮT. Cùng hộp hình học với đường chia so sánh, vì cả hai đều phải nằm
                ĐÚNG trên hình chữ nhật của ảnh chứ không phải của tờ giấy — và đều phải nằm
                NGOÀI `scale()`, nếu không tay nắm 24px sẽ thành 96px ở zoom 4×. */}
            {/* KHUNG MẶT. Cùng hộp hình học với `CropOverlay` và cùng lý do: phải nằm đúng
                trên hình chữ nhật của ẢNH, và phải ở NGOÀI `scale()` để nét vẽ không dày lên
                theo mức zoom. Vẽ TRƯỚC khung cắt để khi cả hai cùng bật thì tay nắm crop nằm
                trên cùng — nó là thứ đang được thao tác, khung mặt chỉ để tham khảo. */}
            {/* LỚP DESIGN. Cùng hộp hình học và cùng lý do nằm ngoài `scale()` với các lớp
                trên: tay nắm 12px phải là 12px ở mọi mức zoom. Vẽ TRƯỚC khung mặt và khung
                cắt — design là NỘI DUNG của ảnh xuất (ghép sau mọi filter), còn hai lớp kia
                là công cụ; công cụ phải đè lên nội dung. Tự đọc store để biết tab nào đang
                mở (WYSIWYG xuyên tab — chỉ tab Design được chạm). */}
            {geometry ? (
              <DesignOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
              />
            ) : null}

            {geometry && faces?.length ? (
              <FaceOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                faces={faces}
                seg={seg}
                contours={contours}
                layers={overlayLayers}
                activeSlider={activeSlider}
              />
            ) : null}

            {/* CHỌN MẶT TRỰC TIẾP TRÊN ẢNH (Makeup G2) — chỉ khi ở tab Makeup, ảnh có ≥2 khuôn
                mặt và không có cọ/crop chiếm chuột. Lớp ngoài `pointer-events-none` để ngoài khung
                mặt vẫn pan/zoom bình thường; bấm một mặt để chọn riêng, bấm lại để về bộ chung. */}
            {makeupMode && geometry && faces && faces.length >= 2 && mode !== 'orig'
              && !cropActive && !spotActive && !healTool && !liquifyActive && !maskGroup
              && !wbPickActive && !tatActive ? (
              <div
                className="pointer-events-none absolute"
                style={{
                  left: `${geometry.left}px`,
                  top: `${geometry.top}px`,
                  width: `${geometry.drawW}px`,
                  height: `${geometry.drawH}px`,
                }}
              >
                {faces.map((face, index) => {
                  const b = face.bbox;
                  if (!Array.isArray(b) || b.length < 2 || !b[0] || !b[1]) return null;
                  const x0 = clamp(Math.min(b[0][0], b[1][0]), 0, 1);
                  const y0 = clamp(Math.min(b[0][1], b[1][1]), 0, 1);
                  const x1 = clamp(Math.max(b[0][0], b[1][0]), 0, 1);
                  const y1 = clamp(Math.max(b[0][1], b[1][1]), 0, 1);
                  const w = (x1 - x0) * geometry.drawW;
                  const h = (y1 - y0) * geometry.drawH;
                  if (w < 8 || h < 8) return null;
                  const selected = makeupFaceIndex === index;
                  const tip = selected
                    ? t('Editing person {n} — click to return to all faces', { n: index + 1 })
                    : t('Click face to select person {n}', { n: index + 1 });
                  return (
                    <button
                      key={index}
                      type="button"
                      aria-pressed={selected}
                      aria-label={tip}
                      title={tip}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        setMakeupFaceIndex(selected ? null : index);
                      }}
                      className={cn(
                        'pointer-events-auto absolute cursor-pointer rounded-control transition-colors',
                        selected
                          ? 'border-2 border-brand bg-brand/5'
                          : 'border border-dashed border-ink/35 hover:border-brand hover:bg-brand/10',
                      )}
                      style={{
                        left: `${x0 * geometry.drawW}px`,
                        top: `${y0 * geometry.drawH}px`,
                        width: `${w}px`,
                        height: `${h}px`,
                      }}
                    >
                      <span
                        className={cn(
                          'absolute left-1 top-1 rounded-nub px-1 py-0.5 text-caption font-mono shadow-flat',
                          selected ? 'bg-brand text-on-brand' : 'bg-surface/85 text-ink-soft',
                        )}
                      >
                        #{index + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {/* LỚP SOI VÙNG. Cùng hộp hình học, cùng lý do nằm ngoài `scale()` với khung mặt
                ngay trên. Vẽ SAU khung mặt (heatmap là dữ liệu tham khảo đè lên ảnh) và TRƯỚC
                mọi overlay công cụ — công cụ là thứ đang được thao tác nên phải thắng. Canvas
                bị chặn ở đây vì `/reshape/region` `imread` từ path, mà canvas không có path. */}
            {sliderXray && geometry && xrayPhoto && !isCanvas(xrayPhoto) && activeSlider.length ? (
              <RegionXrayOverlay
                photo={xrayPhoto}
                activeKeys={activeSlider}
                box={{
                  left: geometry.left,
                  top: geometry.top,
                  drawW: geometry.drawW,
                  drawH: geometry.drawH,
                }}
                nonce={xrayNonce}
              />
            ) : null}

            {/* LỚP DÁN «DÒ TÓC & LÔNG MI». Cùng hộp hình học, cùng vị trí trong cây và cùng lý do chặn
                canvas với lớp soi vùng ngay trên: `/hair/masks` `imread` từ path.
                CỔNG: `/hair/masks` trả PNG ở khổ ĐÃ RENDER (đã cắt). Khi app đang hiện KHUNG CHƯA CẮT
                (`chieu` null — đang biên tập crop, hoặc phép cắt không chiếu ngược được) mà ảnh CÓ phép
                cắt, hai hệ toạ độ lệch ⇒ ẨN hẳn: một mask lệch nói dối về chỗ engine sẽ vá, và người
                dùng TÔ dựa vào nó. */}
            {tocLongMiBat && geometry && tocLongMiPhoto && !isCanvas(tocLongMiPhoto)
              && maskLayerAligned(tocLongMiPhoto.params, chieuNet) ? (
              <TocLongMiOverlay
                photo={tocLongMiPhoto}
                box={{
                  left: geometry.left,
                  top: geometry.top,
                  drawW: geometry.drawW,
                  drawH: geometry.drawH,
                }}
                nonce={xrayNonce}
              />
            ) : null}

            {/* XEM THỬ IN (HM-RT-35 / W06). Cùng hộp hình học + cùng cổng `maskLayerAligned` với bản đồ dải tông ngay
                dưới: ảnh mô phỏng ở khổ ĐÃ cắt — khung chưa cắt đang hiện thì ẩn chứ không dán lệch. Đứng TRƯỚC lớp
                dải tông để khi bật cả hai thì bản đồ dải vẫn đọc được trên ảnh mô phỏng. */}
            {softProofPhoto && geometry && !isCanvas(softProofPhoto) && mode === 'after'
              && maskLayerAligned(softProofPhoto.params, chieuNet) ? (
              <SoftProofOverlay
                photo={softProofPhoto}
                box={{
                  left: geometry.left,
                  top: geometry.top,
                  drawW: geometry.drawW,
                  drawH: geometry.drawH,
                }}
                nonce={xrayNonce}
              />
            ) : null}

            {/* LỚP PHỦ BẢN ĐỒ DẢI TÔNG (HM-RT-07). Cùng hộp hình học, cùng cổng `maskLayerAligned` với lớp dán
                tóc ngay trên: PNG ở khổ ĐÃ cắt — khung chưa cắt đang hiện thì ẩn chứ không dán lệch. */}
            {banDoDaiPhoto && geometry && !isCanvas(banDoDaiPhoto) && mode === 'after'
              && maskLayerAligned(banDoDaiPhoto.params, chieuNet) ? (
              <BanDoDaiOverlay
                photo={banDoDaiPhoto}
                box={{
                  left: geometry.left,
                  top: geometry.top,
                  drawW: geometry.drawW,
                  drawH: geometry.drawH,
                }}
                nonce={xrayNonce}
              />
            ) : null}

            {/* LỚP DẤU «CHỌN TỪNG ĐỐM». Cùng hộp hình học với hai lớp soi trên, nhưng BẤM ĐƯỢC — nên
                đứng sau chúng và TRƯỚC mọi cây cọ: cầm cọ vá thì cọ thắng. Ứng viên ở hệ ảnh CHƯA
                BIẾN ĐỔI, chiếu bằng đúng `chieu` của các cây cọ. `chieu` vắng mà ảnh CÓ phép cắt và
                khung KHÔNG ở chế độ ảnh-gốc-cho-cọ (`viSaoKhungGoc`) ⇒ truyền `null`, lớp dấu nói ra
                thay vì vẽ lệch. Chỉ ở chế độ xem `after` — dấu chỉ vào kết quả, không vào ảnh gốc. */}
            {chonDomPhoto && geometry && !isCanvas(chonDomPhoto) && !cropActive && mode === 'after'
              && chonDomPhoto.params.blemish.blemish_amount > 0 ? (
              <ChonDomOverlay
                photo={chonDomPhoto}
                box={{
                  left: geometry.left,
                  top: geometry.top,
                  drawW: geometry.drawW,
                  drawH: geometry.drawH,
                }}
                nonce={xrayNonce}
                chieu={chieuProp
                  ?? (viSaoKhungGoc || cropSignature(chonDomPhoto.params) === null ? CHIEU_DAY : null)}
                beforeUrl={beforeUrl}
              />
            ) : null}

            {/* TAY NẮM LỚP CHỈNH CỤC BỘ (HM-RT-08). Cùng hộp hình học, ngoài `scale()`; lớp sống ở ảnh GỐC nên chiếu
                bằng đúng `chieu` của năm cây cọ — cùng biểu thức với lớp dấu chọn đốm ngay trên (không chiếu được ⇒
                null ⇒ lớp tự không vẽ). Chỉ chế độ `after`, không lúc biên tập cắt. */}
            {localAdjPhoto && geometry && !isCanvas(localAdjPhoto) && !cropActive && mode === 'after' ? (
              <LocalAdjOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                layers={localAdjPhoto.params.local.layers ?? []}
                chieu={chieuProp
                  ?? (viSaoKhungGoc || cropSignature(localAdjPhoto.params) === null ? CHIEU_DAY : null)}
              />
            ) : null}

            {/* ĐIỂM ĐO MÀU của bảng scope (HM-RT-02). Cùng hộp hình học, ngoài `scale()`; tự trả `null` khi
                không có bảng scope nào đang mở — xem `scope/LopDiemDoMau.tsx`. Đứng TRƯỚC các lớp cọ: cầm
                cọ thì cọ thắng (hai thứ không cùng bật trong UI hiện tại — bảng scope sống ở tab Màu). */}
            {geometry && afterUrl ? (
              <LopDiemDoMau left={geometry.left} top={geometry.top} drawW={geometry.drawW} drawH={geometry.drawH} />
            ) : null}

            {/* LỚP CHẤM ĐIỂM PHÔNG. Cùng hộp hình học và cùng lý do nằm ngoài `scale()` với
                hai lớp trên. Vẽ TRƯỚC khung cắt trong cây — nếu cả hai cùng bật (không xảy ra
                trong UI hiện tại, hai tab khác nhau) thì tay nắm crop vẫn thắng. */}
            {spotActive && geometry && onSpotsChange ? (
              <SpotOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                spots={spotsHT}
                radius={spotRadius * kR}
                onChange={(next) => onSpotsChange(chieuNet ? chamVe(next, chieu) : next)}
              />
            ) : null}

            {/* LỚP VÁ (Spot Healing · Healing Brush · Patch). Cùng hộp hình học, cùng chỗ đứng
                trong cây, cùng điều kiện gắn với `SpotOverlay` ngay trên: có cờ + có handler thì
                gắn, không thì không tồn tại trong DOM. Đây CHÍNH LÀ đường mà `SpotOverlay` đang
                đi — không có đường thứ hai nào được mở cho hai công cụ này. */}
            {healTool && geometry && onHealStrokesChange ? (
              <HealOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                tool={healTool}
                radius={healRadius * kR}
                source={healSourceHT}
                onSourceChange={(p) => (onHealSourceChange ?? (() => {}))(
                  chieuNet && p
                    ? (([x, y]) => ({ x, y }))(veDiem(chieu, p.x, p.y))
                    : p,
                )}
                strokes={healHT}
                onChange={(next) => onHealStrokesChange(chieuNet ? netVe(next, chieu) : next)}
              />
            ) : null}

            {/* LỚP LIQUIFY. `healTool` và `liquifyActive` không bao giờ cùng bật — hai công cụ
                sống ở hai tab khác nhau và `useHealStore`/`useToolStore` khoá chéo nhau — nhưng
                thứ tự trong cây vẫn được đặt có chủ ý: nếu một ngày nào đó cả hai cùng lên,
                Liquify (thứ đang nắn hình) thắng, không phải một cây rơi vào tay ai tuỳ may. */}
            {liquifyActive && geometry && onLiquifyStrokesChange ? (
              <LiquifyOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                mode={liquifyMode}
                radius={liquifyRadius * kR}
                strength={liquifyStrength}
                strokes={liquifyHT}
                onChange={(next) => onLiquifyStrokesChange(chieuNet ? netVe(next, chieu) : next)}
              />
            ) : null}

            {/* VÙNG SẼ XOÁ của tab AI — chỉ đọc, đứng DƯỚI lớp cọ để cọ vẫn bắt chuột.

                LỚP DUY NHẤT VẼ TRONG HỆ ẢNH GỐC: nó đọc thẳng sổ nét/hộp vật thể của
                `lib/aiErase.ts` (pixel thật của file), nên bốn số `left/top/drawW/drawH` không tả
                được nó. Lớp đi qua ĐÚNG MA TRẬN chiếu bằng một `matrix3d` CSS — cùng phép biến đổi mà
                nét cọ đi qua (đúng cả khi lật/xoay). Vỏ ngoài `overflow-hidden` đúng bằng khung đang
                hiện: cắt trên MÀN đúng với mọi phép xoay. */}
            {aiVung && geometry && !chieuNet ? (
              /* Không biến đổi gì: lớp ngồi ĐÚNG hộp ảnh, không transform, không vỏ — giữ nguyên
                 đường đi cũ cho ca thường nhất. */
              <VungChonOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                cat={null}
                kho={aiVung.kho}
                anh={aiVung.anh}
                dangCamCo={aiVung.dangCamCo}
              />
            ) : null}
            {aiVung && geometry && chieuNet ? (
              <div
                className="pointer-events-none absolute overflow-hidden"
                style={{
                  left: `${geometry.left}px`,
                  top: `${geometry.top}px`,
                  width: `${geometry.drawW}px`,
                  height: `${geometry.drawH}px`,
                }}
                aria-hidden="true"
              >
                <div
                  className="absolute left-0 top-0 h-0 w-0"
                  style={{ transformOrigin: '0 0', transform: cssMaTran(chieu, geometry.drawW) }}
                >
                  <VungChonOverlay
                    left={0}
                    top={0}
                    drawW={chieu.goc.w * (geometry.drawW / chieu.ra.w)}
                    drawH={chieu.goc.h * (geometry.drawW / chieu.ra.w)}
                    cat={null}
                    kho={aiVung.kho}
                    anh={aiVung.anh}
                    dangCamCo={aiVung.dangCamCo}
                  />
                </div>
              </div>
            ) : null}

            {/* LỚP CỌ TÔ HIỆU ỨNG CỤC BỘ. Cùng hộp hình học, cùng điều kiện gắn «có cờ + có
                handler» với ba lớp cọ ngay trên. Ba cọ khoá chéo nhau trong store nên không bao
                giờ có hai lớp cùng sống. */}
            {maskGroup && geometry && onMaskStrokesChange ? (
              <MaskOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                group={maskGroup}
                radius={maskRadius * kR}
                erase={maskErase}
                strokes={maskHT}
                onChange={(next) => onMaskStrokesChange(chieuNet ? netVe(next, chieu) : next)}
                onRadiusChange={onMaskRadiusChange
                  ? (r) => onMaskRadiusChange(r / kR)
                  : undefined}
              />
            ) : null}

            {/* ỐNG HÚT CÂN BẰNG TRẮNG (HM-RT-01). Cùng hộp hình học, cùng điều kiện gắn «có cờ + có
                handler» với các lớp cọ trên, cùng phép chiếu: điểm bấm ở khung đang hiện đi qua
                `veDiem` về ảnh gốc — engine lấy mẫu ở đó, không dựng phép chiếu thứ hai. Store khoá
                chéo ống hút với cọ tô/Liquify nên không bao giờ hai lớp bắt chuột cùng sống. */}
            {wbPickActive && geometry && onWbPick ? (
              <WbPickOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                radius={wbPickRadius * kR}
                busy={wbPickBusy}
                onPick={(p) => onWbPick(chieuNet
                  ? (([x, y]) => ({ x, y }))(veDiem(chieu, p.x, p.y))
                  : p)}
              />
            ) : null}

            {/* KÉO TRỰC TIẾP TRÊN ẢNH (HM-RT-09). Cùng hộp hình học, cùng điều kiện gắn, cùng phép chiếu với
                ống hút ngay trên; store khoá chéo TAT với ống hút/cọ nên hai lớp không cùng sống. */}
            {tatActive && geometry && onTat ? (
              <TatOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                tay={onTat}
                nhan={tatNhan}
                conTro={tatConTro}
                chieu={(p) => (chieuNet ? (([x, y]) => ({ x, y }))(veDiem(chieu, p.x, p.y)) : p)}
              />
            ) : null}

            {cropActive && geometry && onCropChange ? (
              <CropOverlay
                left={geometry.left}
                top={geometry.top}
                drawW={geometry.drawW}
                drawH={geometry.drawH}
                rect={cropRect}
                aspect={cropAspect}
                /* Khổ khung GỐC của `rect` — để lưới an toàn tỉ lệ không đo nhầm trên khung đã
                   cắt còn sót lại trong lúc chờ render mới. Xem ghi chú `frameAspect` bên đó. */
                frameAspect={cropFrameAspect}
                onChange={onCropChange}
              />
            ) : null}

            {/* Đang GIỮ `\` thì ảnh after bị cắt sạch, nên một đường chia đứng giữa khung là một
                cái nắm không còn chia gì cả — giấu nó đi cho tới lúc thả phím. */}
            {mode === 'split' && !peek && geometry && afterUrl ? (
              <div
                className="pointer-events-none absolute"
                style={{
                  left: `${geometry.left}px`,
                  top: `${geometry.top}px`,
                  width: `${geometry.drawW}px`,
                  height: `${geometry.drawH}px`,
                }}
              >
                <CompareSlider
                  value={split}
                  onChange={setSplit}
                  onDraggingChange={setSplitting}
                />
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* --- GÓC TRÊN-PHẢI: zoom, xếp dọc. ------------------------------------------------------ */}
      <div className="absolute top-4 right-4 z-20">
        <ZoomControls
          zoom={zoomLevel}
          disabled={!hasContent || unreadable !== null}
          onZoomIn={() => applyZoom(zoomInFrom(zoomLevel, zoomCeiling))}
          onZoomOut={() => applyZoom(zoomOutFrom(zoomLevel))}
          onFit={() => applyZoom(ZOOM_MIN)}
          onActual={handleActual}
          max={zoomCeiling}
        />
      </div>

      {/* --- GÓC DƯỚI-TRÁI: chế độ xem. ẨN khi đang mở collage: GỐC/CHIA ĐÔI/A-B so sánh MỘT
              tấm ảnh trước-và-sau, còn collage là nhiều ảnh ghép — không có "trước" nào để so,
              bốn nút chỉ còn là bốn lời hứa không giữ được. --------------------------------- */}
      {collageOpen ? null : (
      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-control bg-surface p-1 shadow-raised">
        <SegmentedControl
          size="sm"
          className="text-label"
          /* Đang giữ `\` thì ô sáng phải là ORIGINAL — nhãn chế độ xem là câu trả lời cho "tôi
             đang nhìn cái gì", nên nó phải nói đúng cái đang ở trên màn hình. Đây là hiển thị
             tạm: `mode` (và `viewMode` trong store) không hề đổi, thả phím là về chỗ cũ.
             RIÊNG A/B thì không đổi nhãn: peek bị bỏ qua ở đó (xem `clipLeft`) — pixel không
             đổi thì nhãn cũng không được đổi, cùng một luật "nói đúng cái đang hiện". */
          value={peek && mode !== 'ab' ? 'orig' : mode}
          onChange={setMode}
          options={[
            {
              value: 'orig',
              label: t('ORIGINAL'),
              title: t('The photo as it came off the card — or just hold \\ to peek'),
            },
            {
              value: 'split',
              label: t('SPLIT'),
              title: canCompare
                ? t('Both, either side of a divider you can drag')
                : noCompareReason,
              disabled: !canCompare,
            },
            {
              value: 'ab',
              label: t('A/B'),
              title: canCompare
                ? t('Side by side — before left, after right')
                : noCompareReason,
              disabled: !canCompare,
            },
            {
              value: 'after',
              label: t('AFTER'),
              title: canCompare
                ? t('The retouched result')
                : noCompareReason,
              disabled: !canCompare,
            },
          ]}
        />
        {/* HM-RT-14: «so với…» — chỉ ở hai chế độ có bên TRÁI để đổi. */}
        {canCompare && (mode === 'split' || mode === 'ab') ? <ChonNguonSoSanh khung={khungSoSanh} /> : null}
      </div>
      )}

      {/* --- GÓC DƯỚI-PHẢI: sự thật về những gì đang nhìn. -------------------------------------- */}
      <div className="absolute right-4 bottom-4 z-20 flex flex-col items-end gap-2">
        {/* §6.5: preview lỗi giữa chừng. Ảnh cuối cùng render được VẪN Ở NGUYÊN; cái đổi là một
            chip nói rằng nó đã cũ. Không xoá, không phủ. */}
        {engineDown ? (
          /* Engine chết ≠ preview cũ (bất biến §I-9): câu riêng + nút Khởi động lại, vì Retry ở
             đây chỉ là gõ vào một cánh cửa không có ai. */
          <div
            role="status"
            className="flex max-w-md items-center gap-2 rounded-control bg-surface py-1 pr-1 pl-2 shadow-raised"
            title={t('The engine process is not answering — it may have been killed (out of memory, model crash). Restart it from here or from Control Center.')}
          >
            <span className="flex text-danger [&>svg]:size-3.5" aria-hidden="true">
              <AlertTriangle />
            </span>
            <span className="text-caption text-ink">{t('Engine not responding — the preview cannot update')}</span>
            {onRestartEngine ? (
              <Button variant="ghost" size="sm" onClick={onRestartEngine}>
                {t('Restart engine')}
              </Button>
            ) : null}
          </div>
        ) : stale && !unreadable && !timedOut ? (
          <div
            className="flex max-w-md flex-col gap-0.5 rounded-control bg-surface py-1 pr-1 pl-2 shadow-raised"
            /* Lý do thật của engine (4xx: tham số sai sau nâng cấp; timeout) đi vào tooltip VÀ một dòng
               phụ — `message` trong store phải được vẽ ra. */
            title={staleMessage ?? undefined}
          >
            <div className="flex items-center gap-2">
              <span className="flex text-warn-ink [&>svg]:size-3.5" aria-hidden="true">
                <AlertTriangle />
              </span>
              <span className="text-caption text-ink">{t('Preview out of date')}</span>
              {onRetryPreview ? (
                <Button variant="ghost" size="sm" onClick={onRetryPreview}>
                  {t('Retry')}
                </Button>
              ) : null}
            </div>
            {staleMessage ? (
              <span className="truncate pl-5 text-caption text-ink-soft">{staleMessage}</span>
            ) : null}
          </div>
        ) : null}

        {/* ── §3.5 — BADGE NÓI THẬT VỀ THỨ ĐANG NHÌN. BA TRẠNG THÁI, THEO THỨ TỰ ƯU TIÊN ────
            «PROXY» (đang nhìn bản phóng to) · đang tải ô 1:1 (lần dựng đầu tốn ngang một lần
            Export; §3.3 cấm spinner LÊN ẢNH chứ không cấm chip ở góc) · «1:1».
            «1:1» thắng «PROXY» khi ô đang phủ: lúc đó pixel dưới con trỏ là pixel thật. */}
        {hasPhoto && tile.url && tile.meta && tile.phu ? (
          <Chip
            size="micro"
            tone="neutral"
            className="text-mono-sm"
            title={t('Real pixels from the full-resolution render — the same pipeline the exported file goes through')}
          >
            1:1 {tile.meta.w}×{tile.meta.h}
          </Chip>
        ) : hasPhoto && tile.dangTai ? (
          <Chip
            size="micro"
            tone="amber"
            className="text-mono-sm"
            title={t('The engine is rendering this photo at full resolution — the first tile of a new setting takes the longest')}
          >
            {t('LOADING 1:1…')}
          </Chip>
        ) : hasPhoto && tile.loi ? (
          /* Xin ô hỏng. KHÔNG được im: người dùng vừa bấm «100%» và cái họ nhìn vẫn là bản
             phóng to — nếu badge lùi về «PROXY» thì họ tưởng đó là kết quả đúng của cú bấm. */
          <Chip
            size="micro"
            tone="amber"
            className="text-mono-sm"
            title={t('Could not fetch real pixels — what you see is still the enlarged preview')}
          >
            {t('1:1 UNAVAILABLE')}
          </Chip>
        ) : zoomLevel > 1 && hasPhoto ? (
          <Chip
            size="micro"
            tone="neutral"
            className="text-mono-sm"
            title={t('Enlarged from the {size}px preview — not original pixels', { size: proxySize })}
          >
            PROXY {proxySize}
          </Chip>
        ) : null}

        {/* Không có mặt: đây KHÔNG phải lỗi — `apply()` trả nguyên ảnh và đó là hành vi đúng (§6.3).
            Nên nó là một chip trung tính ở góc, không phải một màn báo lỗi. */}
        {error?.kind === 'no-face' && hasPhoto ? (
          <Chip size="micro" tone="amber" icon={<ScanFace />} title={t('Portrait steps are skipped')}>
            {t('NO FACE')}
          </Chip>
        ) : null}

        {/* CỜ GIỮ / LOẠI (UX-11). Cùng cụm chip góc trên-trái với «NO FACE» — một chỗ duy nhất
            trên khung xem để đọc trạng thái của tấm đang mở. Icon RIÊNG cho từng cờ (cờ đặc /
            cờ gạch) chứ không chỉ đổi tone: luật §6 của bộ giao diện — màu không bao giờ là
            thông tin duy nhất. Chip này chỉ BÁO, không bấm được: hai nút cờ ở dải phim và hai
            phím P/X là cửa ghi, và một cửa ghi thứ ba nằm đè lên ảnh là chỗ bấm nhầm. */}
        {/* KHUNG XEM ĐANG LÀ ẢNH GỐC, VÀ VÌ SAO: bám mắt / bám chủ thể app KHÔNG chiếu ngược được
            (góc và tâm do MediaPipe đo ở khổ chuẩn 1024px, không có trong tay app). Thà nói ra một
            dòng còn hơn để khung nhảy im lặng. Chip, không phải hộp thoại: không chặn việc gì. */}
        {viSaoKhungGoc && hasPhoto ? (
          <Chip
            size="micro"
            tone="amber"
            icon={<ScanFace />}
            title={viSaoKhungGoc === 'bam-mat'
              ? t('Eye Alignment and Subject Locate move the frame using the face the engine measured, and the app cannot reproduce that measurement — so the brush works on the untransformed photo to keep every stroke where you put it. Turn the two switches off to brush on the cropped frame.')
              : viSaoKhungGoc === 'kho-anh'
                ? t('The photo size is not known yet, so the crop cannot be projected — brushing works on the untransformed photo until the preview lands.')
                : t('This crop cannot be inverted (degenerate box or perspective), so the brush works on the untransformed photo to keep every stroke where you put it.')}
          >
            {t('UNCROPPED FOR BRUSH')}
          </Chip>
        ) : null}

        {/* HM-RT-26: luật EXIF đã tự áp lúc nhập — tự đọc store, tự ẩn khi không có gì để nói. */}
        {hasPhoto ? <ChipLuatExif /> : null}

        {cull !== 'none' && cull !== undefined && hasPhoto ? (
          <Chip
            size="micro"
            tone={cull === 'pick' ? 'blue' : 'red'}
            icon={cull === 'pick' ? <Flag /> : <FlagOff />}
            title={cull === 'pick' ? t('Marked to keep — it will be exported') : t('Marked as a reject — the file on disk is untouched')}
          >
            {cull === 'pick' ? t('KEEP') : t('REJECT')}
          </Chip>
        ) : null}
      </div>

      {/* Khi đang kéo đường chia, khoá con trỏ thành `ew-resize` trên CẢ stage: chuột đi nhanh hơn
          React render và một khung hình có con trỏ nhấp nháy sang `grab` là thứ nhìn thấy được. */}
      {splitting ? (
        <div className="absolute inset-0 z-40 cursor-ew-resize" aria-hidden="true" />
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * `<StagePlaceholder>` — §6.2 / §6.4.
 *
 * MỖI TRẠNG THÁI MANG MỘT GLYPH RIÊNG; màu không bao giờ là thông tin duy nhất (§6). Và khối thông
 * điệp KHÔNG CÓ VIỀN — nó là một mảng nền tint, đúng luật callout ở §6.
 * ============================================================================================== */

interface StagePlaceholderProps {
  icon: React.ReactNode;
  title: string;
  /** Dòng phụ dưới tiêu đề — thường là tên file, ở `text-mono`. */
  detail?: string | null;
  message?: string | null;
  tone: 'neutral' | 'warn' | 'danger';
  actions?: React.ReactNode;
}

const ICON_TONES: Record<StagePlaceholderProps['tone'], string> = {
  neutral: 'text-ink-mute',
  warn: 'text-warn-ink',
  danger: 'text-danger',
};

function StagePlaceholder({ icon, title, detail, message, tone, actions }: StagePlaceholderProps) {
  const t = useT();
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="studio-placeholder flex max-w-96 flex-col items-center gap-3 text-center">
        {/* Cỡ glyph đặt trên bọc ngoài bằng `[&>svg]`, không đặt lên icon — cùng cách mọi primitive
            trong `components/ui` làm, nên chỗ gọi vẫn truyền icon TRẦN. */}
        <span className={cn('flex [&>svg]:size-10', ICON_TONES[tone])} aria-hidden="true">
          {icon}
        </span>
        <div className="flex flex-col gap-1">
          {/* Câu, không phải CHỮ HOA. `Card.tsx` đặt luật: caps để dành cho rail và nhãn nhóm; và
              `tracking-caps` chỉ hợp lệ trên chuỗi vốn đã viết hoa (xem index.css). §6.4 phác thảo
              tiêu đề này bằng caps, nhưng luật của hệ thống chữ là thứ áp cho cả app. */}
          <p className="text-title text-ink">{title}</p>
          {detail ? <p className="text-mono text-ink-soft">{detail}</p> : null}
        </div>
        {message ? (
          <details className="max-w-full text-caption text-ink-soft">
            <summary className="cursor-pointer">{t('Technical details')}</summary>
            <p className="mt-2 break-words text-left">{message}</p>
          </details>
        ) : null}
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
