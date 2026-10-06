/**
 * WORKSPACE CUT — thân app của FastCut::Engine.
 *
 * Bố cục thanh pipeline · sân khấu video · sidebar co giãn · timeline co giãn KHÔNG chui vào
 * `Shell` của Retouch (rail 64 · panel 360 · dải phim 72 là hình học của một app chỉnh ảnh;
 * timeline cần 240–550 px và sidebar 200–600 px kéo được), mà tự vẽ thân của mình dưới Header CHUNG:
 *
 *   · Header chung đến qua prop `header` (đã cắm `CutHeaderActions` + `CutBrandStatus`); thanh
 *     `<PipelineBar>` nằm ngay đầu thân, cùng bốn handler của nó (nạp nguồn ở
 *     `hooks/useLoadSource.ts`, ba cái còn lại ở đây).
 *   · Cờ `isControlCenterOpen` của store Cut được nghe và chuyển tiếp sang Control Center CHUNG
 *     (`host.openHostControlCenter`) — mục «Workspace Cut» nằm đó.
 *   · Cỡ giao diện đi từ `lib/uiScale.ts`, cùng Shift+Cộng / Shift+Trừ với các workspace khác; Cut
 *     chỉ nghe thay đổi để tính lại hình học timeline.
 *   · Overlay dùng chung của host (Control Center · toast) đến qua prop `overlays`, vẽ SAU CÙNG.
 *
 * CỘT PHẢI THEO NGỮ CẢNH: mặc định GẬP, tự bung khi có việc đang làm, và nội dung đổi theo việc
 * ấy — tham số watermark, tham số highlight, thuộc tính overlay, thuộc tính clip, hoặc bản tóm tắt
 * dự án gọn. Luật ngữ cảnh + cái nhớ ở `sidebarNguCanh.ts`; các nội dung ở `components/Bang*.tsx`
 * và `components/OverlayInspector.tsx`; chỗ cắm là khối `nguCanh === …` trong thân `<aside>` dưới.
 *
 * KHÔNG có rail icon bên trái: nó lặp lại các bước mà thanh pipeline đã hiện, và hai đường điều
 * hướng cho một hành trình chỉ bắt người dựng đoán đâu là đường thật.
 *
 * Năm bất biến của vỏ:
 *
 *  1. Cây được bọc error boundary. Một cú throw lúc render mà không ai bắt là tab trắng, không đường
 *     về, và cut list nhập từ log — chỉ sống trong bộ nhớ — mất theo. Master fragmented-MP4 báo
 *     `Infinity` cho độ dài là đúng loại nguồn làm việc ấy qua vòng thước của Timeline.
 *  2. Mọi lượt đọc store đi qua một selector hẹp. `useStore()` trần đăng ký cả object state, và
 *     zustand v5 trả object mới mỗi `set`, nên lúc phát (khoảng bốn lượt ghi mỗi giây) cả vỏ này và
 *     mọi thẻ timeline sẽ vẽ lại.
 *  3. STATUS và số liệu thời lượng suy từ cái nguồn thật sự giao được, không từ việc có tên file.
 *  4. Hai tay kéo là separator thật — focus được, phím mũi tên được, có nhãn — timeline không bao
 *     giờ co dưới nội dung của chính nó, và gốc app không `select-none` để copy được timecode, tên
 *     file.
 *  5. BỐ CỤC ĐO, KHÔNG DÀNH SẴN: cả hai clamp đọc hộp thật trên DOM, nên đúng ở mọi mức zoom và
 *     không phải đếm lại khi thanh phía trên đổi kiểu. Xem `paneBudgetPx`.
 */

import {
  Component,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { getLang, translate, useT } from '../lib/i18n';
import { getUiScale, onUiScaleChange } from '../lib/uiScale';
import { ShellNganProvider, useShellNganDo } from '../hooks/useShellNgan';
import { mocKeoThaDaCai, registerDropZone } from '../lib/dropRouter';

/** Đuôi video mà cú thả nhận — CÙNG bộ mà `engine.pickSources()` mở trong hộp thoại hệ thống.
 *  Lệch nhau là thả được thứ mà nút SOURCE không cho chọn (hoặc ngược lại), và người dùng phải
 *  tự đoán vì sao hai cửa vào cùng một chỗ lại nhận khác nhau. */
const VIDEO_DROP_EXT = /\.(mp4|mov|mkv|mxf|m4v|avi|mts|m2ts)$/i;
import { PipelineBar } from './components/PipelineBar';
import { Button, Callout, Card, IconButton, RESIZE_GRIP_PX, ResizeGrip, Toolbar } from './components/ui';
import { cn } from './components/ui/cn';
import { VideoPlayer } from './components/VideoPlayer';
import { OverlayInspector } from './components/OverlayInspector';
import { BangLopDieuChinh } from './components/BangLopDieuChinh';
import { PhuDeInspector } from './components/PhuDeInspector';
/* Các nội dung của khe `contextPanel` ở cột phải. Mỗi file một component, không nhận prop, tự đọc
   store của nó; hợp đồng viết ở đầu `BangWatermark.tsx` và `BangHighlight.tsx`. */
import { BangTomTatDuAn } from './components/BangTomTatDuAn';
import { BangThuocTinhClip } from './components/BangThuocTinhClip';
import { BangNhac } from './components/BangNhac';
import { BangWatermark } from './components/BangWatermark';
import { BangHighlight } from './components/BangHighlight';
import {
  docSidebarGap,
  gapHieuLuc,
  ghiSidebarGap,
  nguCanhSidebar,
  sidebarPhaiBung,
} from './sidebarNguCanh';
import { Timeline } from './components/Timeline/Timeline';
/* HOÃN TIMELINE DÀI SANG SAU KHUNG HÌNH ĐẦU khi vào workspace này — cả câu
   chuyện đo đạc ở đầu `../components/HoanSauKhungDau.tsx`. Vỏ Cut mount MỚI mỗi lần vào, nên
   nó không cần biết gì về cú đổi: «lượt vẽ đầu của chính mình» đã là đúng khoảnh cần hoãn. */
import { HoanSauKhungDau, NGUONG_CLIP_HOAN } from '../components/HoanSauKhungDau';
import { timelineMinPx, tranTimelinePx, xepHangOverlay } from './components/Timeline/laneMetrics';
import { laTiengTachRa, xepHangAmThanh } from './core/tiengTach';
import { coDongPhuDe } from './core/phuDeLane';
import { CSVImporterModal } from './components/CSVImporterModal';
import { BulkRenderModal } from './components/BulkRenderModal';
import { HopClipAnh } from './components/HopClipAnh';
import { laDuongAnh } from './core/clipAnh';
import { HopNoiLaiNguon } from './components/HopNoiLaiNguon';
import { moBangPhimTat, useBangPhimDangMo } from '../components/phimtat/PhimTatToanApp';
/* «Dựng highlight» KHÔNG phải hộp thoại: `HighlightBar` là một DẢI HÀNH ĐỘNG ngay dưới thẻ khung
   xem trước, cùng cột, không backdrop, để timeline vẫn thấy và vẫn sửa được trong lúc dựng. Tham
   số sâu (BPM tay, lệch pha, âm lượng, fade) ở Config Hub — cùng đường với watermark. Lý do từng
   quyết định nằm ở đầu file ấy. */
import { HighlightBar } from './components/HighlightBar';
/* «Dựng highlight» và «Xoá watermark» mở từ khu điều khiển timeline, cạnh «Bỏ chọn tất cả»
   (`Timeline.tsx`) — một cửa cho một việc. «Xoá watermark» là một CHẾ ĐỘ chiếm đúng thẻ khung xem
   trước (`WatermarkStage`), để vùng máy dò hiện NGAY TRÊN PREVIEW. Lý do từng quyết định nằm ở đầu
   file ấy.

   `initWatermarkService` vẫn cắm tai nghe hàng đợi ngay từ lúc workspace mount, chứ không đợi
   tới lúc mở chế độ: lô chạy trong Rust và phải nghe được cả khi khung duyệt đang đóng. */
import { WatermarkStage } from './components/WatermarkStage';
/* Vỏ của «Xoá watermark» tách làm hai như Highlight — thanh hành động dưới thẻ khung xem
   trước (`WatermarkBar`, cùng khuôn `HighlightBar`) + phần hình trên thẻ khung (`WatermarkStage`).
   Hai công cụ loại trừ nhau (`congCu.congCuSanKhau`), nên hai thanh không bao giờ cùng hiện. */
import { WatermarkBar } from './components/WatermarkBar';
import { useCongCu } from './store/congCu';
import { initWatermarkService, onWatermarkChange } from './services/watermarkService';
import { initWatermarkSwap } from './services/watermarkSwap';
import { tamDungSongKhiNhap } from './services/songService';
import { tamDungThumbnailKhiNhap } from './services/thumbnailService';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useLoadSource } from './hooks/useLoadSource';
import { useTachTiengTuDong } from './hooks/useTachTiengTuDong';
import { useDoDaiBroll } from './hooks/useDoDaiBroll';
import { useLamSachGiongTuDong } from './hooks/useLamSachGiongTuDong';
import { useTachNguoiTuDong } from './hooks/useTachNguoiTuDong';
import { leaveToRetouch, notify, openHostControlCenter, takePendingSourcePaths } from './host';
import { FFMPEG_MISSING_MESSAGE } from './hooks/useRenderBlockedReason';
import { useStore } from './store/useStore';
import { describeSaveOutcome, saveTextFile } from './services/mediaExportService';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Keyboard,
  RotateCcw,
} from 'lucide-react';

/* ─────────────────────────────────────────────────────────────────────────────
   MỘT DÒNG NHẮC KHI MÓC KÉO-THẢ KHÔNG CÀI ĐƯỢC
   ─────────────────────────────────────────────────────────────────────────────
   Móc `performDragOperation:` không cài được thì thả 3 video vào Fast Cut chỉ đúng 1 video vào.
   Luật: một tính năng hỏng phải nói ra được BẰNG THỨ NGƯỜI DÙNG ĐANG NHÌN, không phải bằng log.

   MỘT LẦN MỖI PHIÊN, và biến cờ nằm ở TẦNG MODULE chứ không trong component: Cut mount lại mỗi
   lần đi workspace khác rồi quay về, mà «bản này chỉ nhận 1 video» thì nói một lần là đủ — nhắc
   lại mỗi cú thả là biến một lời khuyên thành một thứ phải bấm bỏ.

   Câu nhắc chỉ nổ khi móc THẬT SỰ không cài được (`mocKeoThaDaCai()` hỏi Rust), nên trên bản
   lành nó không tồn tại. */
let daNhacKeoThaMotFile = false;

async function nhacKeoThaMotFile(): Promise<void> {
  if (daNhacKeoThaMotFile) return;
  if (await mocKeoThaDaCai()) return;
  daNhacKeoThaMotFile = true;
  notify(
    'warn',
    translate(getLang(), 'Drag-and-drop can only take 1 video on this build - use the SOURCE button to open several at once.'),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Layout constants
// ─────────────────────────────────────────────────────────────────────────────

/**
 * BỀ NGANG CỘT PHẢI KHI NÓ BUNG RA.
 *
 * Bảng thuộc tính clip có ô nhập tên và ba hàng timecode, khe watermark có sáu hàng tham số; ở 320
 * thì nhãn và giá trị bắt đầu chen nhau. 380 là chỗ chúng còn thở, và nó chỉ TỐN chỗ khi có việc
 * — cột mặc định GẬP (`sidebarNguCanh.ts`).
 */
const SIDEBAR_DEFAULT_PX = 380;
const SIDEBAR_MIN_PX = 200;
const SIDEBAR_MAX_PX = 600;
/**
 * Dragging the divider past this collapses the sidebar instead of shrinking it further.
 *
 * Equal to the minimum on purpose. A lower collapse point (say 150 against a 200 px minimum) leaves
 * a dead zone: between the two the handler takes the shrink branch and `clampSidebarWidth` pins the
 * width at 200 while the pointer keeps travelling, so the divider detaches from the cursor and
 * neither shrinks nor collapses.
 */
const SIDEBAR_COLLAPSE_PX = SIDEBAR_MIN_PX;

/**
 * SỐ HÀNG lane Audio cho một danh sách dải + danh sách nguồn — cùng phép xếp mà `<Timeline>` vẽ.
 *
 * HÀM ĐẶT TÊN Ở TẦNG MODULE, KHÔNG PHẢI MỘT BIỂU THỨC TRONG SELECTOR, và đó là luật chứ không
 * phải thẩm mỹ: `laTiengTachRa` cần một danh sách `{url, path}`, dựng nó ngay trong thân selector
 * là `(e) => ({ … })` — đúng khuôn object-dựng-tại-chỗ mà `check:selectors` chặn từ sau cú sập
 * React #185. Ở đây selector chỉ còn một lời gọi trả về một SỐ.
 */
function soHangLaneAudio(
  musicTracks: readonly { id: string; startTime: number; duration: number; audioUrl?: string | null; sourcePath?: string | null }[],
  sources: readonly { url: string | null; ref: { path: string } }[],
): number {
  if (musicTracks.length === 0) return 0;
  const dauNguon = sources.map((e) => ({ url: e.url, path: e.ref.path }));
  return xepHangAmThanh(musicTracks, (m) => laTiengTachRa(m, dauNguon)).soHang;
}

/**
 * The shortest the timeline may be — NOT A CONSTANT.
 *
 * The floor exists because a handle dragged down inside an `overflow-hidden` box amputates the
 * Audio track and its `+` button with no scrollbar and no hint that anything was cut off. But the
 * add-in lanes are usually EMPTY — for certain during steps 1 and 2, exactly when the operator is
 * looking at the preview — so they collapse to a labelled strip when nothing is on them
 * (`Timeline/laneMetrics.ts` owns those heights and the arithmetic), and the floor follows what
 * the timeline actually draws.
 *
 * `toolbarPx`: chiều cao THẬT của thanh công cụ timeline do `<Timeline>` đo
 * (`useCongCu.timelineToolbarPx`); 0 = chưa đo ⇒ `timelineMinPx` dùng số dự phòng.
 */
const timelineFloorPx = (soHangOverlay: number, soHangAudio: number, coPhuDe = false, toolbarPx = 0) =>
  timelineMinPx(soHangOverlay, soHangAudio, coPhuDe, toolbarPx);
const TIMELINE_MAX_PX = 550;
const TIMELINE_DEFAULT_PX = 300;
/**
 * The player PANE keeps at least this much height, so the timeline can never swallow the preview.
 *
 * IT IS THE PANE, NOT THE PICTURE. The pane is the whole player card: its padding, the framing bar,
 * any source notice, and the transport row under the stage — measured at 177 CSS px in the running
 * app at 1280x800. 300 is that chrome plus ~120 px of actual picture, the smallest 9:16 frame still
 * worth looking at; 200 would leave a 23 px sliver. The shared app scale may still enlarge a short
 * window, so the measured clamp below gives timeline lanes precedence and keeps their content
 * reachable.
 */
const PLAYER_MIN_PX = 300;
/**
 * Sàn của khung player khi VỎ NGẮN (cửa sổ 11 inch, `useShellNgan`). 220 = 177
 * chrome đo được + ~43 px hình: một dải 9:16 mỏng, nhưng ở cửa sổ 640 px thì 300 cộng sàn timeline
 * 240 cộng header 64 + thanh pipeline 44 + tay kéo 12 đã là 660 — sàn 300 ép timeline dưới sàn của
 * chính nó, và một track Audio bị xén không thanh cuộn tệ hơn một sân khấu thấp.
 */
const PLAYER_MIN_NGAN_PX = 220;

/** The horizontal resize separator's own height. Counted separately: `<main>` contains it.
 *  Đọc thẳng từ primitive `ResizeGrip` — tay cầm là của nó, con số cũng của nó;
 *  chép tay «12» ở đây là hẹn ngày hai bên lệch nhau và clamp timeline trừ sai ngân sách. */
const HANDLE_PX = RESIZE_GRIP_PX;

/**
 * Everything above the stage that the timeline cannot have: header + pipeline bar + the handle.
 *
 * A FALLBACK AND NOTHING ELSE — used for the first frame, before `<main>` has a box to measure; the
 * clamp itself measures (`paneBudgetPx`). It still has to be a safe OVER-estimate: under-reserving
 * is the expensive direction (the stage ends up below its promised floor), while reserving a few
 * pixels the bar does not use only costs the timeline those pixels.
 *
 *   header        64 px   `h-16` with `border-box`, so the hairline is inside the 64.
 *   PipelineBar   92 px   measured 86 px (cards 62 + 12 + 12) in Chrome at 1280 and 1512, plus
 *                         6 px of headroom.
 *   handle        12 px   `RESIZE_GRIP_PX`, the resize separator.
 */
const CHROME_PX = 64 + 92 + HANDLE_PX;
/**
 * Cùng con số ấy khi VỎ NGẮN: thanh pipeline gập các thẻ thành MỘT HÀNG 44 px (`PipelineBar.tsx`,
 * chế độ ngắn). Vẫn chỉ là đường lui cho khung hình đầu — `paneBudgetPx` đo hộp thật ngay sau đó
 * — nhưng đường lui cũng phải đúng chiều: dành chỗ của thanh đầy đủ ở cửa sổ 640 là bảo timeline
 * rằng nó có ít hơn sự thật, và khung hình đầu vẽ sân khấu thấp oan.
 */
const CHROME_NGAN_PX = 64 + 44 + HANDLE_PX;

// App-wide UI scale is owned by `lib/uiScale.ts`. This workspace only mirrors the current value so
// its pixel geometry (timeline clamp and drag conversion) updates in the same commit as the root.

/* Hai tay cầm kéo là `<ResizeGrip>` dùng chung: nó trao delta CỘNG DỒN đã chia `zoom`, nên không
   cần đo mép của gốc; tỉ lệ zoom là `uiZoom` (gương của `lib/uiScale`, chính con số CSS `zoom` đặt
   lên gốc) — đo lại nó bằng rect/offsetWidth là đo lại thứ mình vừa đặt. Bước phím (16, Shift 48)
   cũng ở primitive. */

/**
 * The CSS pixels `<main>` has for the stage, the handle and the timeline together.
 *
 * MEASURED off the real box, because that is the only figure that stays true. `clientHeight` is in
 * the element's OWN CSS pixels - the same units as every constant here - so it needs no zoom
 * correction of its own, and it already has the header and the pipeline bar subtracted by the
 * simple fact of being what was left over. That retires two standing hazards at once: the bar's
 * height no longer has to be re-counted in this file every time it is restyled, and the arithmetic
 * no longer silently means something different once the root is zoomed.
 *
 * The fallback is only for the first frame, before the ref is attached. It divides by the zoom for
 * the same reason: `window.innerHeight` is device pixels and the constants are CSS pixels.
 */
function paneBudgetPx(main: HTMLElement | null, zoom: number, ngan: boolean): number {
  const measured = main?.clientHeight ?? 0;
  if (measured > 0) return measured;
  const viewport = typeof window === 'undefined' ? 900 : window.innerHeight;
  return viewport / zoom - ((ngan ? CHROME_NGAN_PX : CHROME_PX) - HANDLE_PX);
}

/** The tallest the timeline may be before the stage drops under `PLAYER_MIN_PX` (220 khi vỏ ngắn). */
function timelineUpperBound(main: HTMLElement | null, zoom: number, floorPx: number, ngan: boolean): number {
  // On a short window the floor wins: a clipped Audio track is worse than a small stage, because
  // the stage stays usable while the track becomes unreachable.
  /* BA LUẬT ƯU TIÊN nằm ở `laneMetrics.tranTimelinePx` — hàm thuần, gate soi được mà không phải
     dựng vỏ app. Trần CỨNG theo hộp thật đứng trên cả
     sàn lane, vì sàn thắng được sàn khung xem trước nhưng không ai thắng được cái hộp. */
  return tranTimelinePx(
    paneBudgetPx(main, zoom, ngan),
    HANDLE_PX,
    ngan ? PLAYER_MIN_NGAN_PX : PLAYER_MIN_PX,
    floorPx,
    TIMELINE_MAX_PX,
  );
}

function clampTimelineHeight(
  height: number,
  main: HTMLElement | null,
  zoom: number,
  floorPx: number,
  ngan: boolean,
): number {
  return Math.min(timelineUpperBound(main, zoom, floorPx, ngan), Math.max(floorPx, Math.round(height)));
}

function clampSidebarWidth(width: number): number {
  return Math.min(SIDEBAR_MAX_PX, Math.max(SIDEBAR_MIN_PX, Math.round(width)));
}

// ─────────────────────────────────────────────────────────────────────────────
// Error boundary
// ─────────────────────────────────────────────────────────────────────────────

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
  /** Bumped on retry so the recovered sub-tree remounts instead of resuming its broken state. */
  nonce: number;
  /** What became of the rescue file, shown under the button. Null before it is pressed. */
  rescue: string | null;
}

/**
 * Catches a render throw anywhere below it and offers a way out.
 *
 * This is not tidiness. The app holds the only copy of a hand-checked 34-row cut list and the
 * an uncaught render throw is a blank tab, so the operator's only option would be to reload and
 * re-import from scratch. SAVE_CUT_LIST writes that state to disk before anything else is tried.
 */
class AppErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null, nonce: 0, rescue: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Once the fallback replaces the tree, this line is the only trace of what happened.
    console.error('[App] render failed:', error, info.componentStack);
  }

  private handleRetry = (): void => {
    this.setState((state) => ({ error: null, nonce: state.nonce + 1 }));
  };

  /**
   * Dumps the in-memory cut list to JSON. Wrapped in try/catch: this runs on the crash path.
   *
   * The outcome is reported on the panel rather than assumed. This is the app's last-resort save of
   * the only copy of a hand-checked cut list, so it writes through `saveTextFile` (a real file on
   * desktop): an `<a download>` is cancelled by the webview, and a rescue button that discards the
   * work in silence and then offers RELOAD is worse than none.
   */
  private handleRescue = (): void => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `cut-list-recovery-${stamp}.json`;

    try {
      const { segments, videoName, videoDuration, csvFileName } = useStore.getState();
      const payload = {
        savedAt: new Date().toISOString(),
        source: videoName || null,
        sourceDurationSec: videoDuration > 0 ? videoDuration : null,
        csvFileName: csvFileName || null,
        segments,
      };

      this.setState({ rescue: translate(getLang(), 'Saving {fileName}...', { fileName }) });
      void saveTextFile(JSON.stringify(payload, null, 2), fileName, {
        mimeType: 'application/json',
      })
        .then((outcome) => this.setState({ rescue: describeSaveOutcome(outcome, fileName) }))
        .catch((err: unknown) => {
          console.error('[App] could not write the recovery file:', err);
          this.setState({
            rescue: translate(getLang(), '{fileName} could not be saved. Copy the list by hand.', {
              fileName,
            }),
          });
        });
    } catch (err) {
      console.error('[App] could not write the recovery file:', err);
      this.setState({
        rescue: translate(getLang(), '{fileName} could not be saved. Copy the list by hand.', {
          fileName,
        }),
      });
    }
  };

  override render(): ReactNode {
    const { error, nonce, rescue } = this.state;
    if (!error) return <Fragment key={nonce}>{this.props.children}</Fragment>;

    const { segments, cutCompletedAt, cutFingerprints } = useStore.getState();
    const segmentCount = segments.length;
    // Clips a finished batch recorded as written. Zero before the first cut, and the wording below
    // turns on it.
    const clipsWritten = cutCompletedAt === null ? 0 : Object.keys(cutFingerprints).length;
    // Class component: no hook, so the translator is read once per render from the live language.
    const lang = getLang();
    const t = (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars);

    return (
      <div className="flex h-app-shell items-center justify-center bg-canvas p-6 font-sans text-ink">
        <Card padding="lg" className="w-full max-w-xl">
          {/* Dialog title row: the glyph is centred against the title by flex, never nudged.

              NO `border-b`: a rule inside a white <Card> is the construction the design language removed
              everywhere else. `pb-4` keeps the 16px under the title. */}
          <div className="flex items-center gap-2 pb-4">
            <AlertTriangle className="size-4 shrink-0 text-danger" aria-hidden="true" />
            <span className="text-title text-ink">{t('Interface crashed')}</span>
          </div>

          {/* What is on disk is read from the store, not assumed: an unconditional "no clip has been
              exported" after a finished batch tells the operator the opposite of the truth, and can send
              them to re-run a batch over files that already exist. */}
          <p className="mt-4 text-body text-ink-soft">
            {t('The interface stopped rendering.')}{' '}
            {clipsWritten > 0
              ? t(
                  '{count} clip(s) were already written and are still on disk - the crash did not remove them.',
                  { count: clipsWritten },
                )
              : t('Nothing has been written to disk and no clip has been exported.')}{' '}
            {segmentCount > 0
              ? t('Your cut list is still in memory ({count} clips) - save it before reloading.', {
                  count: segmentCount,
                })
              : t('Your cut list is still in memory - save it before reloading.')}
          </p>

          {/* The raw message stays monospaced: it is machine text, read character by character. The
              `text-mono-sm` token carries the family, the 11px size and the tracking together, so it
              cannot come out as sans at the wrong weight the way `font-mono text-[11px]` could. */}
          <pre className="mt-4 max-h-40 overflow-auto rounded-control bg-sunken p-3 text-mono-sm whitespace-pre-wrap text-ink">
            {error.message || String(error)}
          </pre>

          {/* Three 32px buttons at the standard 8px group gap. Icons are passed bare - Button owns
              the glyph size that goes with its height, so no row here can end up mixed. */}
          <Toolbar wrap className="mt-4">
            <Button
              onClick={this.handleRescue}
              disabled={segmentCount === 0}
              className="text-label"
              icon={<Download />}
              title={t('Write the current cut list to a JSON file')}
            >
              {t('SAVE_CUT_LIST')}
            </Button>

            <Button
              variant="primary"
              onClick={this.handleRetry}
              className="text-label"
              icon={<RotateCcw />}
              title={t('Rebuild the interface from the state still in memory')}
            >
              {t('TRY_AGAIN')}
            </Button>

            <Button
              onClick={() => window.location.reload()}
              className="text-label"
              title={t('Reload the application - anything unsaved is lost')}
            >
              {t('RELOAD')}
            </Button>

            {/* Cut sập không có nghĩa Retouch sập — lô ảnh đang chỉnh bên kia vẫn
                nguyên trong store. Màn này không vẽ header (toggle nằm trong CutShell đã chết), nên
                phải có một đường về Retouch KHÔNG reload; RELOAD ở trên là vứt cả phiên Retouch. */}
            <Button
              onClick={leaveToRetouch}
              className="text-label"
              title={t('Go back to the Retouch workspace without reloading - the Retouch session is untouched')}
            >
              {t('BACK_TO_RETOUCH')}
            </Button>
          </Toolbar>

          {/* Where the rescue file went, or why it did not go anywhere. RELOAD is one button away
              and it throws the list away, so "did that work?" cannot be left to guesswork. */}
          {rescue && (
            <Callout tone="info" className="mt-4">
              <span className="break-words">{rescue}</span>
            </Callout>
          )}
        </Card>
      </div>
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Shell
// ─────────────────────────────────────────────────────────────────────────────

interface CutShellProps {
  /** Header CHUNG của app, đã cắm cụm nút và chip trạng thái của Cut — xem `src/App.tsx` của host. */
  header: ReactNode;
}

function CutShell({ header }: CutShellProps) {
  const t = useT();
  /* One narrow selector per field - see note 2 at the top of the file. Only the fields THIS shell
     reads: the project-summary fields live with their panel in `components/BangTomTatDuAn.tsx`. */
  const videoDuration = useStore((s) => s.videoDuration);
  const selectedSegmentId = useStore((s) => s.selectedSegmentId);
  /* Một trong các dấu hiệu ngữ cảnh của cột phải — overlay đang chọn thì bảng
     OVERLAY thắng bảng thuộc tính clip (chọn overlay bao giờ cũng xảy ra TRÊN một clip). */
  const selectedOverlayId = useStore((s) => s.selectedOverlayId);
  /* Ngữ cảnh `nhac`: dải nhạc đang chọn trên lane Audio mở bảng «Nhạc». */
  const selectedMusicTrackId = useStore((s) => s.selectedMusicTrackId);
  // Double-click overlay trên stage đòi mở Inspector — sidebar đang collapse thì phải BUNG,
  // không thì «double-click để sửa» mở ra một bức tường. Trạng thái collapse là useState cục bộ
  // ở dưới nên tín hiệu đi qua store bằng một số đếm (xem overlayInspectNonce trong useStore).
  const overlayInspectNonce = useStore((s) => s.overlayInspectNonce);

  /* Các phép tính của bản tóm tắt dự án (`retainedSegments`, `runtime`, số lỗi/cảnh báo, số file
     đã ghi…) sống trong `components/BangTomTatDuAn.tsx`, không ở đây: ở vỏ thì chúng tính lại MỌI
     LƯỢT `segments` đổi — mọi khung hình của một cú kéo clip — kể cả khi cột phải GẬP. Panel tự đọc
     store thì cột gập là chúng không chạy. */

  /* LỜI PHÁN «VÌ SAO CHƯA RENDER ĐƯỢC» KHÔNG CÒN ĐỌC Ở ĐÂY (mũi B, 29/08).
     Vỏ workspace từng gọi `useRenderBlockedReason()` chỉ để in một `<Callout>` ở đáy cột phải —
     một câu gần trùng từng chữ với dải hướng dẫn của `PipelineBar` cách nó 350–560 px trên cùng
     một màn, và có mặt ở cả năm khe sidebar vì nó đứng ngoài switch `nguCanh`. Số đo và chỗ mà
     câu ấy chuyển về: xem khối «CÁI CALLOUT … ĐÃ ĐI KHỎI CỘT NÀY» trong phần JSX bên dưới.
     Hook vẫn là lời phán DUY NHẤT của cả app — `PipelineBar` và `CutHeaderActions` gọi nó — nên
     thẻ bước 4, dải hướng dẫn và tooltip của nút BẮT ĐẦU RENDER không thể nói lệch nhau. */

  /* ── BỐN HANDLER CỦA THANH PIPELINE ─────────────────────── */
  const { loading, loadSource, loadDropped, loadDroppedPath, checkFfmpeg } = useLoadSource();
  /* ẢNH → CLIP (HM-AI-05): ảnh thả vào vùng nguồn chờ ở đây cho tới khi Boss chọn khung/độ
     dài/nền trong `HopClipAnh`; MP4 dựng xong đi lại đúng cửa `loadDroppedPath` bên dưới. */
  const [anhCho, setAnhCho] = useState<string[] | null>(null);

  /* VÙNG THẢ «cut-source» — thả video vào bất cứ đâu trong Cut là bằng bấm nút SOURCE.
     Lọc đúng bộ đuôi mà `pickSources` mở. MULTI-SOURCE: thả NHIỀU file là nạp
     TUẦN TỰ từng file — `await` từng cú để hai ffprobe không giẫm nhau và thứ tự thanh trên
     timeline đúng thứ tự thả; file đầu thay thế khi chưa có nguồn, còn lại tự nối vào danh
     sách (luật định tuyến nằm trong useLoadSource, không chép ở đây). */
  useEffect(() => {
    const onDrop = ({ paths, files, native }: { paths: string[]; files: File[]; native?: boolean }) => {
      const names = paths.length ? paths : files.map((f) => f.name);
      const keep = names
        .map((n, i) => [n, i] as const)
        .filter(([n]) => VIDEO_DROP_EXT.test(n));
      /* Ảnh chỉ đi được khi có ĐƯỜNG DẪN thật (bản cài): engine đọc ảnh gốc từ đĩa. Bản web chỉ có
         `File` nên ảnh rơi vào câu nhắc cũ như trước. */
      const anhTha = paths.filter((p) => laDuongAnh(p));
      if (anhTha.length) setAnhCho(anhTha);
      if (!keep.length) {
        if (!anhTha.length) {
          notify('warn', translate(getLang(), 'That is not a video file - drop an mp4/mov/mkv, or use the SOURCE button.'));
        }
        return;
      }
      /* KHÔNG ĐỂ MỘT TÍNH NĂNG HỎNG TRƯỢT IM LẶNG. Khi móc gom-path bên Rust không cài được, wry chỉ
         đưa về ĐÚNG MỘT đường dẫn dù thả bao nhiêu video. Nhắc ở ĐÂY vì đây là chỗ người dùng đang
         đứng, và chỉ ở ca có thể là nạn nhân (cú KÉO native về đúng 1 file — hàng chờ của Download không
         mang cờ `native`, và bắn câu này cho một file vừa tải xong là nói sai chuyện); câu nhắc mang
         theo lối đi thật. `void` chứ không `await`: câu nhắc không được làm chậm việc nạp video. */
      if (native && paths.length === 1) void nhacKeoThaMotFile();
      void (async () => {
        /* THẢ N file cũng chỉ MỘT câu tổng — cùng khuôn với `loadSource` chọn nhiều. `quiet` chỉ im tiếng
           câu báo thành công; file hỏng vẫn được toast gọi đúng tên bên trong loader. */
        const quiet = keep.length > 1;
        if (quiet) {
          tamDungThumbnailKhiNhap(true);
          tamDungSongKhiNhap(true);
        }
        try {
          for (const [, index] of keep) {
            if (paths.length) await loadDroppedPath(paths[index], { quiet });
            else await loadDropped(files[index], { quiet });
          }
          if (quiet) {
            notify('info', translate(getLang(), '{n} sources open - cut them by hand in CUSTOM.', {
              n: useStore.getState().sources.length,
            }));
          }
        } finally {
          if (quiet) {
            tamDungThumbnailKhiNhap(false);
            tamDungSongKhiNhap(false);
          }
        }
      })();
    };
    const unregister = registerDropZone('cut-source', { onDrop });
    // DL-08: file được giao TRƯỚC khi Cut mount (host.ts `loadSourcePathIntoCut`) nằm trong hàng
    // chờ — rút ngay lúc vùng thả vừa có, đi cùng một onDrop để luật định tuyến không có bản hai.
    const pending = takePendingSourcePaths();
    if (pending.length) onDrop({ paths: pending, files: [] });
    return unregister;
  }, [loadDropped, loadDroppedPath]);
  const setIsCSVImportOpen = useStore((s) => s.setIsCSVImportOpen);
  const setIsBulkRenderOpen = useStore((s) => s.setIsBulkRenderOpen);
  const updateSourceClipDuration = useStore((s) => s.updateSourceClipDuration);
  const openRenderDialog = useCallback(() => setIsBulkRenderOpen(true), [setIsBulkRenderOpen]);
  /* Cửa vào DUY NHẤT của modal nhập log — guard multi-source đặt ngay đây: >1
     nguồn thì chế độ log tắt, mở modal ra chỉ để APPLY bị store từ chối là một cái bẫy. Đọc
     `getState()` lúc bấm chứ không subscribe: guard không cần re-render ai. */
  const openCsvImport = useCallback(() => {
    if (useStore.getState().sources.length > 1) {
      notify('warn', translate(getLang(),
        'A CSV log matches ONE source - {n} sources are open, so cut by hand in CUSTOM.',
        { n: useStore.getState().sources.length }));
      return;
    }
    setIsCSVImportOpen(true);
  }, [setIsCSVImportOpen]);

  /**
   * FFmpeg availability, said out loud at startup rather than left to a chip nobody reads: the
   * `checkFfmpeg` inside `useLoadSource` writes the answer to the store, and a missing FFmpeg is
   * repeated as a toast (chip NO_FFMPEG trên header là thứ
   * ở lại, toast chỉ là lời báo lúc vào).
   */
  useEffect(() => {
    let cancelled = false;
    void checkFfmpeg().then((ok) => {
      // `translate(getLang())` rather than `t`: a language toggle must not re-run the FFmpeg probe
      // and re-fire this toast, so `t` stays out of the dependency list.
      if (!cancelled && !ok) notify('error', translate(getLang(), FFMPEG_MISSING_MESSAGE));
    });
    return () => {
      cancelled = true;
    };
  }, [checkFfmpeg]);

  /**
   * The second half of "a loaded video always shows up on the timeline". `loadSourceClip` draws the
   * master even when its length is unknown, and the `<video>` element usually measures the file a
   * moment later; `VideoPlayer` puts that number in `videoDuration`, this carries it across so the
   * block stops being a guess. Safe against the cardinal rule: the store refuses this call once any
   * real clip exists.
   */
  useEffect(() => {
    if (videoDuration > 0) updateSourceClipDuration(videoDuration);
  }, [videoDuration, updateSourceClipDuration]);

  /**
   * CONTROL CENTER CHUNG. Vài chỗ trong Cut vẫn bật cờ `isControlCenterOpen` của store Cut; cờ bật
   * lên là chuyển tiếp sang Control Center của host rồi hạ cờ ngay — không có UI nào của Cut đọc
   * cờ này.
   */
  const cutCcOpen = useStore((s) => s.isControlCenterOpen);
  const setCutCcOpen = useStore((s) => s.setIsControlCenterOpen);
  useEffect(() => {
    if (!cutCcOpen) return;
    setCutCcOpen(false);
    openHostControlCenter();
  }, [cutCcOpen, setCutCcOpen]);

  /* `hasDuration` / `hasSource` / `status` cũng đã theo bảy `useMemo` trên sang
     `BangTomTatDuAn.tsx` — ba dòng ấy chỉ nuôi Chip TRẠNG THÁI của cột phải. */

  /** Mirror the one app-wide scale so Cut's geometry remeasures in the same frame. */
  const [uiZoom, setUiZoom] = useState<number>(getUiScale);

  /** The box the stage, the handle and the timeline share; the clamps measure it. */
  const mainRef = useRef<HTMLElement>(null);
  /** The app root, whose painted-to-CSS pixel ratio converts pointer deltas during a drag. */
  const rootRef = useRef<HTMLDivElement>(null);
  /* VỎ NGẮN: gốc workspace tự đo chiều cao; cờ chảy xuống PipelineBar (một hàng
     44 px) qua context và đổi sàn player 300 → 220 ở các clamp dưới. Xem `hooks/useShellNgan.ts`. */
  const ngan = useShellNganDo(rootRef);
  /**
   * The live zoom, for the drag and key handlers.
   *
   * They are deliberately dependency-free - the drag effects add and remove window listeners, and
   * re-running them mid-drag on a state change would drop the gesture - so they read the current
   * value through a ref rather than closing over it.
   */
  const uiZoomRef = useRef<number>(uiZoom);
  /** Cùng lý do với `uiZoomRef`: handler kéo/phím không có dependency, đọc cờ ngắn qua ref. */
  const nganRef = useRef<boolean>(ngan);

  // Resizable Modules State
  const [sidebarWidth, setSidebarWidth] = useState<number>(SIDEBAR_DEFAULT_PX);
  const [isDraggingSidebar, setIsDraggingSidebar] = useState<boolean>(false);

  /* ══ CỘT PHẢI THEO NGỮ CẢNH, KHÔNG CHIẾM CHỖ THƯỜNG TRỰC ═══════════════════════════════════
     Người dựng chọn và sửa trực tiếp trên timeline, nên cột phải chỉ hiện bảng điều chỉnh của việc
     đang làm (watermark, highlight…). Luật đầy đủ + vì sao PHẢI là hai cờ chứ không một:
     `sidebarNguCanh.ts`. Tóm tắt:

       · `gapNhoDuoc`    — Ý MUỐN người dùng, nhớ qua localStorage, MẶC ĐỊNH GẬP.
       · `moTheoNguCanh` — chỉ sống trong phiên: bật khi có việc đang làm (watermark / highlight /
                           overlay / clip), tắt khi về lại bản tóm tắt.
       · Hiệu lực = `gapHieuLuc(...)`. Hết ngữ cảnh ⇒ cột trả về ĐÚNG trạng thái đã nhớ. */
  const [gapNhoDuoc, setGapNhoDuoc] = useState<boolean>(docSidebarGap);
  const [moTheoNguCanh, setMoTheoNguCanh] = useState<boolean>(false);

  /**
   * CỬA GHI DUY NHẤT CHO Ý MUỐN NGƯỜI DÙNG — nút gập/bung, phím mũi tên, cú kéo tay.
   *
   * Việc tự bung theo ngữ cảnh KHÔNG đi qua đây và KHÔNG ghi đĩa: nếu nó ghi thì mở watermark
   * một lần là cột nhớ «luôn mở» mãi mãi.
   */
  const datGapSidebar = useCallback((gapMoi: boolean) => {
    setGapNhoDuoc(gapMoi);
    ghiSidebarGap(gapMoi);
    // Gập bằng tay phải thắng cả ngữ cảnh đang mở, không thì nút bấm mà cột không nhúc nhích.
    if (gapMoi) setMoTheoNguCanh(false);
  }, []);

  // Double-click overlay trên stage: nonce nhích là bung cột để bảng OVERLAY nhìn thấy
  // được. Bỏ qua giá trị 0 khởi tạo — mount lần đầu không phải một cú double-click. Đi qua
  // `moTheoNguCanh` chứ không qua `datGapSidebar`: đây là ngữ cảnh, không phải ý muốn.
  useEffect(() => {
    if (overlayInspectNonce > 0) setMoTheoNguCanh(true);
  }, [overlayInspectNonce]);

  const [timelineHeight, setTimelineHeight] = useState<number>(() =>
    // No ref to measure on the first render, so this takes the reserved-chrome fallback and the
    // observer below corrects it on the first frame that has a real box.
    clampTimelineHeight(TIMELINE_DEFAULT_PX, null, uiZoom, timelineFloorPx(0, 0), ngan),
  );
  const [isDraggingTimeline, setIsDraggingTimeline] = useState<boolean>(false);
  /**
   * The timeline's floor, live. Empty add-in lanes collapse, so this moves when the first overlay or
   * music bed lands and when the last one is removed — see `Timeline/laneMetrics.ts`.
   */
  /* SỐ HÀNG, KHÔNG PHẢI SỐ MÓN: hai lane này cao theo SỐ HÀNG mà `xepHangOverlay` / `xepHangAmThanh`
     xếp ra, nên đếm món là sàn thấp hơn thứ đang vẽ đúng một hàng và làn dưới cùng bị che. Lý lẽ đo
     được ở khối «hai lane co giãn theo số hàng» của `laneMetrics.ts`.
     Selector vẫn trả một SỐ NGUYÊN THUỶ (luật §I-bis-3 / `check:selectors`): phép xếp chạy trong
     selector và chỉ con số đi ra, nên vỏ workspace chỉ vẽ lại khi số HÀNG đổi — không theo từng
     pixel kéo một overlay. */
  /* Mỗi HÀNG chiếm ít nhất một dòng kể cả khi rỗng, nên sàn phải đếm cả chúng — gộp «rỗng thì 0» là
     ba hàng rỗng thu về một dải 32 px và không hàng nào thả vào được. `xepHangOverlay` tự trả 1 khi
     chỉ có một hàng và không lớp nào. */
  /* HAI SELECTOR HẸP RỒI TÍNH NGOÀI — không gộp vào một selector có `.filter` bên trong. Luật ở đầu
     file và `check:selectors` canh: zustand so bằng THAM CHIẾU, nên một mảng dựng tại chỗ trong
     selector là render vô hạn (React #185). Hai selector này trả về chính mảng của store, tham chiếu
     ổn định giữa hai lần `set` không đụng tới chúng. */
  const overlaysChoLane = useStore((s) => s.overlays);
  const tracksChoLane = useStore((s) => s.tracks);
  const soHangOverlay = useMemo(() => {
    let soHangLopPhu = 0;
    for (const tr of tracksChoLane) if (tr.kind === 'overlay') soHangLopPhu += 1;
    // Rỗng VÀ chỉ một hàng ⇒ 0, để lane thu về dải nhãn 32 px.
    if (overlaysChoLane.length === 0 && soHangLopPhu <= 1) return 0;
    return xepHangOverlay(overlaysChoLane, tracksChoLane).soHang;
  }, [overlaysChoLane, tracksChoLane]);
  /* SỐ CLIP, KHÔNG PHẢI DANH SÁCH CLIP — selector hẹp một trường theo đúng luật đầu file (điểm 2):
     đăng ký `s.segments` ở tầng vỏ này là mỗi cú kéo một clip vẽ lại cả workspace. Con số này chỉ
     dùng để mở/đóng cửa hoãn ở dưới, nên nó đổi theo lượt THÊM/BỚT clip, không theo px kéo. */
  const soClip = useStore((s) => s.segments.length);
  const soHangAudio = useStore((s) => soHangLaneAudio(s.musicTracks, s.sources));
  /* HÀNG PHỤ ĐỀ chỉ tồn tại khi có dòng thoại (xem `coPhuDe` ở Timeline.tsx), nên sàn phải biết —
     không thì kéo splitter xuống hết cỡ là hàng ấy bị xén không còn thanh cuộn, đúng cái lỗi
     UI-16 mà `timelineMinPx` sinh ra để chặn. Selector trả về BOOLEAN chứ không mảng: đăng ký
     `s.segments` ở tầng vỏ này là mỗi cú kéo clip vẽ lại cả workspace (luật đầu file, điểm 2). */
  const coPhuDe = useStore((s) => coDongPhuDe(s.segments));
  /* Thanh công cụ timeline rớt hai hàng là sàn phải cao thêm đúng chừng ấy — số đo thật, không hằng. */
  const toolbarPx = useCongCu((s) => s.timelineToolbarPx);
  const timelineFloor = timelineFloorPx(soHangOverlay, soHangAudio, coPhuDe, toolbarPx);
  /** For the handlers that run outside render — a drag and the arrow keys — same reason as `uiZoomRef`. */
  const timelineFloorRef = useRef<number>(timelineFloor);
  useLayoutEffect(() => {
    timelineFloorRef.current = timelineFloor;
  }, [timelineFloor]);

  const [timelineMaxPx, setTimelineMaxPx] = useState<number>(() =>
    timelineUpperBound(null, uiZoom, timelineFloorPx(0, 0), ngan),
  );

  /**
   * The keyboard map is registered here, once, for the whole application.
   *
   * It lives in the shell rather than in the components it drives because a shortcut listener per
   * component double-handles: two window listeners on ArrowRight step the playhead two frames for
   * one press. `useKeyboardShortcuts` owns the only listener and consumes the keys it acts on.
   */
  /* Bảng phím là của APP, nên cờ «đang mở» cũng đọc từ đó thay vì một `useState`
     cục bộ. Xem `useBangPhimDangMo` trong `components/phimtat/PhimTatToanApp.tsx`. */
  const isShortcutsOpen = useBangPhimDangMo();
  /* Hai cờ này KHÔNG phải state cục bộ của workspace: nút bấm ở thanh công cụ
     timeline — một cây con khác — nên cờ sống trong store tí hon `store/congCu.ts`. Lý do đầy
     đủ (và vì sao KHÔNG nhét vào `useStore.ts`) ở đầu file ấy. Selector một trường nguyên thuỷ,
     luật §I-bis-3. */
  const isHighlightOpen = useCongCu((s) => s.highlightMo);
  const isWatermarkOpen = useCongCu((s) => s.watermarkMo);
  const datWatermarkDangChay = useCongCu((s) => s.datWatermarkDangChay);

  /* NGỮ CẢNH ĐANG THẮNG — phải đứng ở ĐÂY, dưới bốn dấu hiệu của nó, không sớm hơn: `nguCanh`
     đọc hai cờ của `useCongCu` ngay trên. Luật ưu tiên + vì sao đúng thứ tự ấy: `sidebarNguCanh.ts`. */
  const nguCanh = nguCanhSidebar({
    watermarkMo: isWatermarkOpen,
    highlightMo: isHighlightOpen,
    overlayId: selectedOverlayId,
    nhacId: selectedMusicTrackId,
    clipId: selectedSegmentId,
  });
  const isSidebarCollapsed = gapHieuLuc(gapNhoDuoc, moTheoNguCanh);

  /* ĐỔI NGỮ CẢNH LÀ BUNG. Effect chỉ chạy khi `nguCanh` ĐỔI, nên bấm gập trong lúc đang chỉnh
     watermark thì cột ở yên đã gập — cho tới việc kế tiếp. Đó là chỗ mà một cờ duy nhất sai. */
  useEffect(() => {
    setMoTheoNguCanh(sidebarPhaiBung(nguCanh));
  }, [nguCanh]);
  /* SỐ MỤC WATERMARK CÒN ĐANG CHẠY — chip trên nút ở thanh timeline.
     Đếm Ở ĐÂY chứ không trong khung duyệt: lô chạy trong Rust và sống lâu hơn khung duyệt, và một
     lô đang ghi file mà không để lại dấu vết nào trên UI là một lô không ai biết. `initWatermarkService`
     cắm tai nghe một lần cho cả đời webview (nó tự bỏ qua lần gọi thứ hai). */
  useEffect(() => {
    initWatermarkService();
    /* Tai nghe THAY NGUỒN BẰNG BẢN SẠCH — sống cùng đời với tai nghe
       hàng đợi ở trên, vì cú thay phải xảy ra cả khi khung duyệt đã đóng (xem watermarkSwap.ts). */
    initWatermarkSwap();
    return onWatermarkChange((anh) =>
      datWatermarkDangChay(
        anh.items.filter((m) => m.status === 'pending' || m.status === 'running').length,
      ),
    );
  }, [datWatermarkDangChay]);
  /* TÁCH TIẾNG THÀNH TÀI SẢN RIÊNG — mọi dải tiếng còn trỏ vào file video
     được trích ra một `.m4a` nhẹ trong sân tạm, và thẻ `<audio>` của khung xem thử đọc file ấy.
     Bao gồm cả dải nạp từ một dự án lưu từ trước: xem `useTachTiengTuDong`. */
  useTachTiengTuDong();
  /* ĐỘ DÀI FILE B-ROLL (HM-FC-31) — lớp lưu bởi bản cũ chưa mang nó thì đo nền khi mở, để thước kẹp được
     mép phải và báo được đoạn đứng hình. Nghe store trực tiếp, không làm workspace render thêm lượt nào. */
  useDoDaiBroll();
  /* Làm sạch giọng (C10): dải mang ý định `giongSach` mà chưa có file ⇒ làm nền. Cùng khuôn ngay trên. */
  useLamSachGiongTuDong();
  // HM-AI-27: mặt nạ «Người» — tách người theo video ở engine, gắn chuỗi bằng cửa trần.
  useTachNguoiTuDong();
  /* Bật chế độ xoá watermark ⇒ DỪNG phát. Khung xem trước bị che, và một video không nhìn thấy
     mà vẫn kêu là thứ người dùng không có cách nào tắt — nút Play nằm ngay dưới lớp vừa che. */
  useEffect(() => {
    if (isWatermarkOpen) useStore.getState().setIsPlaying(false);
  }, [isWatermarkOpen]);

  /** ZOOM_TO_FIT needs the width the timeline is actually drawn in; this box is that width. */
  const timelinePaneRef = useRef<HTMLDivElement>(null);

  /* Nút và phím ⌘/ mở BẢNG CHUNG của app (`components/phimtat/`): mỗi workspace đều có Shortcut và
     mục chỉnh Shortcut, và một bảng cho mọi workspace là một cách gán phím. Sổ phím của Fast Cut đọc
     thẳng `cut/shortcuts/shortcutBindings.ts` qua adapter, nên mọi tổ hợp đã gán ở đây còn nguyên. */
  const showShortcuts = useCallback(() => moBangPhimTat(), []);

  /**
   * Steps 3 (EDIT) and 4 (CUSTOM) have no dialog — both are done on the timeline — so pressing one
   * of those chips has to point somewhere or it is a button that appears to do nothing.
   *
   * The pane owns no scroll of its own in this layout, so the answer is a short outline in the brand
   * blue — the same colour as the live pipeline step — gone in a moment, no state left behind. The
   * timer id is kept so a second press restarts it rather than stacking two.
   */
  const [timelineFlash, setTimelineFlash] = useState<boolean>(false);
  const flashTimerRef = useRef<number | null>(null);

  const focusTimeline = useCallback(() => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setTimelineFlash(true);
    flashTimerRef.current = window.setTimeout(() => {
      setTimelineFlash(false);
      flashTimerRef.current = null;
    }, 1200);
  }, []);

  useEffect(
    () => () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    },
    [],
  );

  /**
   * The optional CUSTOM step: trimming, reordering, music and overlays all happen on the timeline
   * itself. Clicking the chip selects the first clip — so the timeline, the preview and the sidebar
   * all point at the same place — and draws the eye down there. `getState()` rather than
   * subscriptions: this reads the clip list at the moment of the click.
   */
  const handleFocusTimeline = useCallback(() => {
    const state = useStore.getState();
    const clip =
      state.segments.find((s) => !s.isSource && s.isRetained) ??
      state.segments.find((s) => !s.isSource);
    if (clip && !state.selectedSegmentId) {
      state.setSelectedSegmentId(clip.id);
      // `timelineStart`, never `startTime`: `currentTime` is a timeline position.
      state.setCurrentTime(clip.timelineStart);
    }
    focusTimeline();
  }, [focusTimeline]);

  useLayoutEffect(() => {
    uiZoomRef.current = uiZoom;
  }, [uiZoom]);

  useEffect(() => onUiScaleChange(setUiZoom), []);

  /* TIMELINE MẶC ĐỊNH = SÀN KHI VỎ NGẮN. Cờ ngắn chỉ biết được SAU khung hình đầu (gốc phải có
     hộp để đo), nên «mặc định» là: lúc cờ lật sang ngắn thì hạ timeline về sàn một lần — người
     dùng kéo lên lại được. Không lặp ở mọi lượt render: đó sẽ là một tay kéo không kéo được. */
  useLayoutEffect(() => {
    nganRef.current = ngan;
    if (ngan) setTimelineHeight(timelineFloorRef.current);
  }, [ngan]);

  /**
   * The timeline's bounds, recomputed from the box they are actually about.
   *
   * MEASURED AFTER EVERY COMMIT, with a ResizeObserver on top rather than instead. A ResizeObserver
   * alone cannot be the trigger: it is delivered from the rendering lifecycle, and a webview that is
   * not compositing never reaches that step — instrumented in the running app, an observer on a pane
   * recorded ZERO callbacks while the pane went from 139 px to 340 px. The bound would simply stop
   * following the box, and a timeline entitled to more room than exists squeezes the stage under it
   * to nothing. `VideoPlayer` carries the same repair for the same reason.
   *
   * Every input to these three numbers is either state in this component (`uiZoom`, the divider) or
   * a window size, so a layout effect with no dependency array sees all of them, before paint. The
   * three setters take plain numbers and React drops a set to an equal value, so this cannot loop.
   * `uiZoom` is read directly rather than off `uiZoomRef`, which exists for the pointer handlers.
   */
  /* KHÔNG NHẬN GỢI Ý CỦA ESLINT Ở ĐÂY. Luật đòi thêm `[uiZoom, timelineFloor, ngan]`, mà mảng phụ
     thuộc ĐÚNG LÀ THỨ KHỐI NÀY KHÔNG ĐƯỢC CÓ: chỗ này phải đo lại SAU MỖI LẦN COMMIT (xem đoạn ngay
     trên), không phải sau mỗi lần ba con số kia đổi. Đây là 1 trong 3 chỗ duy nhất cả kho được phép
     bịt miệng luật. */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- xem đoạn ngay trên: cố ý KHÔNG có mảng phụ thuộc
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    setTimelineMaxPx(timelineUpperBound(main, uiZoom, timelineFloor, ngan));
    setTimelineHeight((h) => clampTimelineHeight(h, main, uiZoom, timelineFloor, ngan));
  });

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;

    const remeasure = () => {
      setTimelineMaxPx(timelineUpperBound(main, uiZoomRef.current, timelineFloorRef.current, nganRef.current));
      setTimelineHeight((h) => clampTimelineHeight(h, main, uiZoomRef.current, timelineFloorRef.current, nganRef.current));
    };

    const observer = new ResizeObserver(remeasure);
    observer.observe(main);
    window.addEventListener('resize', remeasure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, []);

  useKeyboardShortcuts({
    /* The cheat sheet is a dialog like any other: while it is up the map stands down.
     *
     * «Dựng highlight» KHÔNG tắt bàn phím: nó là một dải không có ô nhập nào (tham số sâu ở Config
     * Hub) và không chắn timeline, nên tắt phím lúc nó mở là lấy lại đúng cái «không modal» vừa trả
     * cho người dựng — kéo, cắt, nghe thử NGAY trong lúc chỉnh bản nháp. */
    enabled: !isShortcutsOpen && !isWatermarkOpen,
    timelinePaneRef,
  });

  /* ══ HAI TAY CẦM KÉO — `<ResizeGrip>` dùng chung ═══════════════════════════════════════════
     Kéo bằng pointer + rAF + đổi cursor `body` là ruột của primitive. Ở đây chỉ có LUẬT CỦA TỪNG
     TAY CẦM: chiều nào là nới, ngưỡng gập của cột phải, clamp nào áp.

     Delta là CỘNG DỒN từ lúc bấm xuống và đã chia zoom (xem `ResizeGrip`): cỡ mới = cỡ lúc bấm ∓
     delta, rồi clamp — tay cầm không trôi khỏi con trỏ sau khi chạm biên. */

  /** Cờ gập ĐÃ GHI trong cú kéo hiện tại — ghi localStorage đúng MỘT LẦN lúc vượt ngưỡng, không
   *  ghi theo từng khung hình (ghi theo từng mousemove là vừa chặn main thread vừa làm
   *  splitter giật dưới tay). */
  const keoGapRef = useRef<boolean>(false);
  const batDauKeoSidebar = useCallback(() => {
    keoGapRef.current = isSidebarCollapsed;
    setIsDraggingSidebar(true);
  }, [isSidebarCollapsed]);
  const keoSidebar = useCallback(
    (delta: number, rongLucBam: number) => {
      // Cột ở BÊN PHẢI: con trỏ đi sang phải (delta dương) là cột hẹp lại. Cột đang gập có
      // `value` = 0, nên kéo sang trái từ trạng thái gập là nới từ 0 — qua ngưỡng mới bung.
      const rongMoi = rongLucBam - delta;
      if (rongMoi < SIDEBAR_COLLAPSE_PX) {
        // Kéo tay là Ý MUỐN, nên nó ghi vào cái nhớ — khác hẳn cú tự bung theo ngữ cảnh.
        if (!keoGapRef.current) {
          keoGapRef.current = true;
          datGapSidebar(true);
        }
      } else {
        if (keoGapRef.current) {
          keoGapRef.current = false;
          datGapSidebar(false);
        }
        setSidebarWidth(clampSidebarWidth(rongMoi));
      }
    },
    [datGapSidebar],
  );
  const ketThucKeoSidebar = useCallback(() => setIsDraggingSidebar(false), []);
  /** Phím có luật RIÊNG (nên không đi qua đường kéo): ← / Home nới cột, và nới một cột ĐANG GẬP
   *  là mở nó ra ngay — khác cú kéo phải qua ngưỡng 200. Home/End = ∓∞, clamp đưa về biên. */
  const buocSidebar = useCallback(
    (delta: number) => {
      if (delta < 0) datGapSidebar(false);
      setSidebarWidth((w) => clampSidebarWidth(w - delta));
    },
    [datGapSidebar],
  );
  const datLaiSidebar = useCallback(() => {
    datGapSidebar(false);
    setSidebarWidth(SIDEBAR_DEFAULT_PX);
  }, [datGapSidebar]);

  // Tay cầm nằm TRÊN timeline: con trỏ đi xuống (delta dương) là timeline thấp đi. Phím ↑/↓ và
  // Home/End đi qua đúng đường này (primitive giả lập một cú kéo ±bước): ↑ = cao thêm, Home = trần.
  const keoTimeline = useCallback((delta: number, caoLucBam: number) => {
    setTimelineHeight(
      clampTimelineHeight(caoLucBam - delta, mainRef.current, uiZoomRef.current, timelineFloorRef.current, nganRef.current),
    );
  }, []);
  const batDauKeoTimeline = useCallback(() => setIsDraggingTimeline(true), []);
  const ketThucKeoTimeline = useCallback(() => setIsDraggingTimeline(false), []);
  const datLaiTimeline = useCallback(() => {
    setTimelineHeight(
      clampTimelineHeight(TIMELINE_DEFAULT_PX, mainRef.current, uiZoomRef.current, timelineFloorRef.current, nganRef.current),
    );
  }, []);

  // Shrinking the window can push a pane past what still fits; re-clamp so no track is cut off and
  // the stage never disappears behind the sidebar. The timeline's own re-clamp lives in the
  // layout effect above, which sees the zoom change as well as the window resize; this keeps the sidebar,
  // whose limit is a width and is not measured by that observer.
  useEffect(() => {
    const handleResize = () => {
      // `clientWidth` is already in the root's own CSS pixels, which is the unit the 360 the stage
      // is promised - and the sidebar width itself - are written in. No conversion needed.
      const rootWidth = rootRef.current?.clientWidth ?? window.innerWidth;
      setSidebarWidth((w) => Math.min(w, Math.max(SIDEBAR_MIN_PX, rootWidth - 360)));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  /* Nhảy playhead tới clip là việc của timeline; đổi tên clip là `updateSegment`, gọi từ
     `components/BangThuocTinhClip.tsx` và từ thẻ clip trên timeline — CÙNG một action, nên hai
     cửa không thể lệch nhau. Vỏ không giữ bản sao thứ hai của track video. */

  return (
    <ShellNganProvider value={ngan}>
    <div
      ref={rootRef}
      // `h-app-shell`, not `h-screen w-screen`: a viewport unit ignores `zoom`, so the shell has to
      // divide by it or the app paints at 80% of the window at 0.8 and overflows it at 1.5.
      className="flex h-app-shell bg-canvas font-sans text-ink overflow-hidden"
      /* THẢ VIDEO VÀO WORKSPACE = BẤM NÚT SOURCE. Cú thả đi qua router chung: `dragDropEnabled` đã
         bật và wry nuốt cú kéo trước cả khi WKWebView thấy, nên handler HTML5 ở đây không bao giờ chạy
         trên bản cài (không có router thì WKWebView mở thẳng file thành «video full app không có đường
         về»). Mốc dưới đây là cách duy nhất router biết con trỏ đang ở trong Cut — xem
         `lib/dropRouter.ts`. */
      data-drop-zone="cut-source"
    >
      {/* `bg-dots`: thân của Retouch là nền CHẤM (`Shell.tsx`, «nền chấm phủ cả
          thân») và các ô là thẻ nổi trên đó; thân Fast Cut vốn phẳng `bg-canvas`. Cùng một cửa sổ, đổi
          workspace mà nền đổi chất là hai app đứng cạnh nhau. Chấm phủ từ thanh pipeline xuống hết
          timeline; các thẻ (bước, sân khấu, sidebar) tự mang nền của chúng như trước, còn bốn ô BỌC (sân khấu,
          sidebar, hai tay kéo) và thanh pipeline bỏ `bg-canvas` để chấm lộ ra — riêng lưới lane của
          timeline giữ nền phẳng vì clip vẽ trên đó cần nền yên. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-dots">
        {/* Header CHUNG của app (điểm 1 ở đầu file), rồi thanh pipeline ngay dưới nó — đúng thứ tự
            và đúng chiều cao (64 + ~106) mà `CHROME_PX` đếm. Bốn handler của thanh nay sống ở đây. */}
        {header}
        <PipelineBar
          onLoadVideo={loadSource}
          onImportLog={openCsvImport}
          onFocusTimeline={handleFocusTimeline}
          onRender={openRenderDialog}
          busy={loading}
        />

        {/* Main Workspace Area. This box IS the timeline clamp's measurement - see `paneBudgetPx`. */}
        <main ref={mainRef} className="flex flex-1 flex-col overflow-hidden relative">
          <div className="flex flex-1 overflow-hidden relative">
            {/* Main Video View Area.

                MỘT BẬC LỀ CHO CẢ VỎ: 12 px NGOÀI thẻ, 16 px TRONG thẻ. Cột này chỉ có `pl-3`; 12 phía trên
                là đệm dưới của thanh pipeline; 12 phía phải là chính tay cầm kéo; 12 phía dưới là tay cầm
                timeline. Mọi khe ngoài thẻ trong vỏ này đều là 12, không có số thứ hai để lệch. */}
            <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden pl-3">
              {/* `relative` LÀ RUỘT, không phải trang trí: `WatermarkStage` neo `absolute inset-0`
                  vào chính thẻ này để vùng máy dò hiện ĐÚNG TRÊN khung xem trước.

                  VÌ SAO `hidden` CHỨ KHÔNG THÁO `VideoPlayer` RA: §I-bis-9 — «đừng sửa media
                  teardown, đừng dựng lại filmstrip». Tháo/lắp lại player mỗi lần bật chế độ xoá
                  watermark là chạy đúng vào đường tháo ấy, và nó từng làm sập webview trên master
                  6,5 GB. Ẩn đi thì không một lần teardown nào xảy ra; đổi lại player mất số đo
                  layout trong lúc ẩn và lấy lại khi hiện — nó vốn đã đo lại bằng ResizeObserver.

                  Video ĐANG PHÁT bị dừng trước khi ẩn: một khung hình không nhìn thấy mà vẫn phát
                  tiếng là thứ không có đường tắt.

                  ĐO THẬT (WebKit của app, cửa sổ 1512): thẻ Card 1173×539 và
                  cái div bọc mới cũng ĐÚNG 1173×539 — thêm một tầng div vào cột flex này KHÔNG
                  đổi một pixel nào của player, và `scrollWidth === innerWidth` (không tràn ngang).
                  Đây là phép phải làm, không phải phép cho vui: jsdom không chạy layout
                  (§I-bis mục 16) nên không gate nào bắt được một tầng div làm sụp chiều cao. */}
              <Card padding="none" className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className={cn('flex min-h-0 flex-1 flex-col', isWatermarkOpen && 'hidden')}>
                  <VideoPlayer />
                </div>
                <WatermarkStage />
              </Card>
              {/* DẢI «Dựng highlight» — em của thẻ khung xem trước, không phải modal. Nó tự trả
                  về `null` khi công cụ đóng, nên lúc ấy cột này y hệt trước từng dòng. */}
              <HighlightBar />
              <WatermarkBar />
            </div>

            {/* Tay cầm kéo cột phải — `<ResizeGrip>` dùng chung.

                Hình dạng chung nằm ở primitive (12 px vùng bắt, viên thuốc `ink-mute` mờ, xanh khi
                rê/focus/kéo, CHỈ đổi màu không đổi cỡ vì tay cầm phình ra là xê dịch mép mà con trỏ đang
                đuổi) — cùng hình với tay cầm danh sách ở các panel Retouch, một kiểu cho cả app. 12 px cũng
                chính là khe sân khấu ↔ cột phải — một bậc lề với mọi khe khác của vỏ.

                Biên thật, không phải biên mơ ước: bề rộng không bao giờ ở giữa 1 và 199, nên
                `aria-valuemin` là 200, còn cột gập báo 0. */}
            <ResizeGrip
              orientation="vertical"
              label={t('Resize sidebar')}
              title={t('Drag to resize the sidebar — double-click to reset')}
              value={isSidebarCollapsed ? 0 : sidebarWidth}
              min={SIDEBAR_MIN_PX}
              max={SIDEBAR_MAX_PX}
              zoom={uiZoom}
              className="z-20"
              onDragStart={batDauKeoSidebar}
              onDrag={keoSidebar}
              onDragEnd={ketThucKeoSidebar}
              onStep={buocSidebar}
              onReset={datLaiSidebar}
            />

            {/*
              CỘT PHẢI — MỘT KHE, NHIỀU NỘI DUNG. Không phải các thẻ trạng thái xếp chồng, và không mở sẵn:
              nó là chỗ cho VIỆC ĐANG LÀM — xem `sidebarNguCanh.ts` và khối `nguCanh === …` ngay dưới.

              KHÔNG `hidden md:flex`: cửa sổ Tauri có `minWidth 1024`, tức `md` (768) không bao giờ xảy ra.
              Cột đóng/mở bằng cờ gập, không bằng bề ngang.
            */}
            {!isSidebarCollapsed && (
              <aside
                style={{ width: `${sidebarWidth}px` }}
                /*
                 * `gap-5` IS 20px BECAUSE THAT IS EXACTLY HOW FAR THE CARD SHADOW REACHES, and this is the one
                 * number in the column that can be derived rather than chosen.
                 *
                 * `--shadow-resting` is `0 14px 32px -10px`: the spread pulls the shadow box in 10px, the offset
                 * pushes it 14px down, and the blur adds half of 32 - so the pool ends 14 + 16 - 10 = 20px below
                 * the card and starts 12px ABOVE its own bottom edge, hidden behind the card. At 12px, eight of
                 * those twenty pixels would land on whatever sits BELOW, where a shadow cannot be seen. 20 is the
                 * first gap that clears it, and it is on the 4px grid. The column holds ONE card (the winning
                 * context's panel), so `gap-5` is the breathing room between the title row and that card.
                 *
                 * NO LEFT BORDER: the boards do not draw edges. The column is separated from the stage by the
                 * 12px grip and by the lift of the cards inside it.
                 *
                 * `pr-3` VÀ CHỈ `pr-3`: 12 tới mép cửa sổ — cùng số với `p-3` của thanh pipeline và `pl-3` của
                 * cột sân khấu. Trên/trái/dưới KHÔNG đệm: 12 phía trên là đệm dưới của thanh pipeline, 12 bên
                 * trái là tay cầm kéo, 12 phía dưới là tay cầm timeline. Bóng thẻ với 6px sang ngang (16 blur −
                 * 10 spread) nên 12 dư chỗ.
                 */
                className={cn(
                  'flex shrink-0 pr-3',
                  isDraggingSidebar ? 'transition-none' : 'transition-[width] duration-150 ease-out',
                )}
              >
                <div
                  data-cut-inspector
                  className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-card bg-surface shadow-resting"
                >
                {/* Sidebar Header & Collapse Toggle. Both controls are 28px, so the row has one
                    height; the caps label takes the caps token, which carries its own tracking.
                    `px-4` = 16 TRONG thẻ: các panel cắm bên dưới đều là `<Card padding="sm">` (16), nên
                    tiêu đề cột và tiêu đề panel thẳng một mép. */}
                <Toolbar grow className="shrink-0 px-4 py-2">
                  {/* No live width here: a number that changes on every pointer move is the loudest thing in
                      the column, and it answers a question nobody asks — the operator drags the divider until
                      the panel looks right. The figure is published on the separator's own `aria-valuenow`, so a
                      screen reader announces it while the sighted reading stays quiet. */}
                  {/* NHÃN NÓI RA CỘT ĐANG LÀ CÁI GÌ, không phải tên của cái hộp: nội dung tự đổi khi người dựng
                      bấm sang việc khác, và một cái nhãn không đổi theo làm người ta tưởng cột bị treo. */}
                  {sidebarWidth >= 260 ? (
                    <span className="min-w-0 truncate text-title text-ink">
                      {nguCanh === 'watermark'
                        ? t('Watermark')
                        : nguCanh === 'highlight'
                          ? t('Highlight')
                          : nguCanh === 'overlay'
                            ? t('Overlay')
                            : nguCanh === 'nhac'
                              ? t('Music')
                              : nguCanh === 'clip'
                                ? t('Clip')
                                : t('Project')}
                    </span>
                  ) : null}
                  <Toolbar className="shrink-0">
                    <IconButton
                      variant="ghost"
                      size="sm"
                      onClick={showShortcuts}
                      title={t('Keyboard shortcuts (press ?)')}
                      aria-label={t('Show keyboard shortcuts')}
                    >
                      <Keyboard />
                    </IconButton>
                    <IconButton
                      variant="ghost"
                      size="sm"
                      onClick={() => datGapSidebar(true)}
                      title={t('Collapse the sidebar')}
                      aria-label={t('Collapse the sidebar')}
                    >
                      <ChevronRight />
                    </IconButton>
                  </Toolbar>
                </Toolbar>

                {/* KHÔNG đệm ở ô cuộn: panel bên trong đã là `<Card padding="sm">` (16 px) — đệm thêm ở đây
                    là 28 px lề trong khi tiêu đề cột ở 12. Một lớp đệm, một con số. */}
                <div data-cut-inspector-content className="min-h-0 flex-1 overflow-y-auto">
                {/* ══ KHE `contextPanel` — MỘT CHỖ CẮM, NHIỀU NỘI DUNG ═══════════════════════════════
                    Luật:

                      · MỖI ngữ cảnh cắm ĐÚNG MỘT component KHÔNG NHẬN PROP, tự đọc store của nó.
                        `CutWorkspace` không biết gì về ruột của watermark hay highlight — nó chỉ
                        biết ngữ cảnh nào đang thắng (`sidebarNguCanh.ts`) và render đúng một cái.
                      · Panel tự đọc store nghĩa là khi cột GẬP, không component nào trong đây mount,
                        nên không phép tính nào của chúng chạy.
                      · Ngữ cảnh `overlay` cắm `OverlayInspector`; nó tự trả null khi không có overlay
                        nào chọn, và ở đây nó cũng chỉ mount khi ĐÃ có.

                    Bản tóm tắt dự án không lặp lại thứ timeline đã nói (danh sách nguồn, danh sách clip
                    GIỮ); đổi tên clip ở `BangThuocTinhClip.tsx`. Xem đầu `BangTomTatDuAn.tsx`. */}
                {nguCanh === 'watermark' ? (
                  <BangWatermark />
                ) : nguCanh === 'highlight' ? (
                  <BangHighlight />
                ) : nguCanh === 'overlay' ? (
                  /* Lớp hiệu chỉnh có BẢNG RIÊNG — nó không có nội dung, vị trí, cỡ
                     hay kiểu chữ để bày, nên nó không đi qua `OverlayInspector`. Cả hai tự đọc
                     store và tự trả null khi không phải phần của mình. */
                  <>
                    <BangLopDieuChinh overlayId={selectedOverlayId ?? ''} />
                    <OverlayInspector />
                  </>
                ) : nguCanh === 'nhac' ? (
                  /* Dải nhạc / tiếng tách ra đang chọn — cùng giải phẫu với bảng Clip. */
                  <BangNhac />
                ) : nguCanh === 'clip' ? (
                  /* Ngữ cảnh `clip` cắm HAI panel chứ không một: thuộc tính clip, rồi bảng phụ đề
                     Phụ đề là THUỘC TÍNH của clip — không phải add-in nổi trên
                     timeline — nên nó thuộc đúng ngữ cảnh này; `PhuDeInspector` tự trả null khi
                     clip đang chọn là một dải nguồn. */
                  <>
                    <BangThuocTinhClip />
                    <PhuDeInspector />
                  </>
                ) : (
                  <BangTomTatDuAn />
                )}
                </div>
                </div>
              </aside>
            )}

            {/* Quick Expand Button if Sidebar Collapsed */}
            {isSidebarCollapsed && (
              <IconButton
                variant="secondary"
                size="sm"
                className="absolute right-1 top-1/2 z-30 -translate-y-1/2 bg-surface shadow-flat"
                onClick={() => datGapSidebar(false)}
                title={t('Expand the sidebar')}
                aria-label={t('Expand the sidebar')}
              >
                <ChevronLeft />
              </IconButton>
            )}
          </div>

          {/* Tay cầm kéo timeline — `<ResizeGrip>` dùng chung.

              Vẫn đúng 12 px cao — `HANDLE_PX` đọc `RESIZE_GRIP_PX` của primitive và lời hứa 300 px
              cho sân khấu dựa vào nó: tay cầm này nằm TRONG hộp mà `paneBudgetPx` đo, nên được trừ
              tay khỏi ngân sách chứ không đo mất. Cùng hình với tay cầm cột phải xoay ngang, và
              cùng hình với tay cầm danh sách ở ba panel Retouch — một kiểu cho cả app. 12 px cũng
              là khe sân khấu ↔ timeline, cùng bậc với mọi khe khác của vỏ.

              `aria-valuemax` là trần HIỆU LỰC, ở cửa sổ thấp nhỏ hơn hẳn TIMELINE_MAX_PX. */}
          <ResizeGrip
            orientation="horizontal"
            label={t('Resize timeline')}
            title={t('Drag to resize the timeline — double-click to reset')}
            value={timelineHeight}
            min={timelineFloor}
            max={timelineMaxPx}
            zoom={uiZoom}
            className="z-20"
            onDragStart={batDauKeoTimeline}
            onDrag={keoTimeline}
            onDragEnd={ketThucKeoTimeline}
            onReset={datLaiTimeline}
          />

          {/* Lower Half: Multi-Track Interactive Timeline (Resizable Height) */}
          <div
            ref={timelinePaneRef}
            style={{ height: `${timelineHeight}px` }}
            className={cn(
              'shrink-0 overflow-hidden',
              isDraggingTimeline ? 'transition-none' : 'transition-[height] duration-150 ease-out',
              timelineFlash && 'outline outline-[2px] outline-offset-[-2px] outline-brand',
            )}
          >
            {/* Ô này có chiều cao RIÊNG (`style={{height: timelineHeight}}`), nên một lượt vẽ chưa
                có timeline không xê dịch một pixel nào của sân khấu bên trên. */}
            <HoanSauKhungDau hoan={soClip > NGUONG_CLIP_HOAN}>
              <Timeline />
            </HoanSauKhungDau>
          </div>
        </main>
      </div>

      {/* Modals của Cut. Ngăn kéo Control Center riêng đã bỏ (điểm 2 ở đầu file). */}
      <CSVImporterModal />
      <BulkRenderModal />
      {anhCho && <HopClipAnh anh={anhCho} onDong={() => setAnhCho(null)} napNguon={loadDroppedPath} />}
      {/* HM-FC-04: hộp «tìm lại file bị thiếu» của hai cửa mở dự án — gắn ở đây để lời mời nối
          lại chỉ hiện khi workspace Cut có mặt (không hộp nào gắn ⇒ mở dự án đi đường cũ). */}
      <HopNoiLaiNguon />

    </div>
    </ShellNganProvider>
  );
}

export interface CutWorkspaceProps {
  /** `<Header>` chung, đã cắm `actions`/`status`/`wordmark` của Cut. */
  header: ReactNode;
  /** Overlay dùng chung của host (Control Center · toast). Vẽ SAU thân và ngoài mọi `overflow`. */
  overlays?: ReactNode;
}

export function CutWorkspace({ header, overlays }: CutWorkspaceProps) {
  // The boundary wraps the shell rather than sitting inside it, so a throw in `CutShell` itself -
  // a bad selector, a store shape change - is caught too. Overlay của host đứng NGOÀI boundary:
  // Cut sập thì Control Center và toast vẫn sống, đúng như bên Retouch.
  return (
    <>
      <AppErrorBoundary>
        <CutShell header={header} />
      </AppErrorBoundary>
      {overlays}
    </>
  );
}
