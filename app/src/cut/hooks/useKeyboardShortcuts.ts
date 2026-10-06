/**
 * The application's ONE keyboard map.
 *
 * CapCut's published desktop shortcuts, translated so a Windows keyboard works too: every `Cmd`
 * below is accepted as `Ctrl` as well. Three rules shape this file.
 *
 *  1. ONE LISTENER, and it is now really one. Shortcuts scattered across components double-handle:
 *     `VideoPlayer` grew its own window `keydown` for Space and the arrows, and a second listener
 *     stepping the same playhead moves two frames per press. That listener has been deleted. This
 *     one still registers in the CAPTURE phase and calls `stopPropagation()` on the keys it
 *     consumes, which is cheap insurance rather than a stop-gap now. Escape is deliberately never
 *     CONSUMED here, so the drag-abort, trim-abort and dialog-close listeners keep it — the one
 *     thing this file does on Escape (C-05, 05/09 đêm) is drop the overlay / music selection, without
 *     preventDefault or stopPropagation, so the arrows go back to the playhead.
 *
 *  2. NOTHING FIRES WHILE TYPING. A rename box is a text field, and "b" silently splitting the
 *     timeline while somebody types a clip name is precisely the class of bug that makes an operator
 *     stop trusting the tool. Text entry, any open dialog and the two resize separators all keep
 *     their keys.
 *
 *  3. EVERY KEY REACHES A REAL ACTION. CapCut has keys this app has no equivalent for - splitting
 *     every track at once, detaching audio - and those are deliberately unbound. A key that appears
 *     to do nothing is worse than no key at all, because the operator concludes the shortcut worked.
 *
 * THE CARDINAL RULE HOLDS HERE TOO: only Q and W touch `startTime`/`endTime`, and only because they
 * ARE an explicit trim ("remove the footage on that side of the playhead"). Everything else in this
 * file moves the playhead, the view, or a flag.
 */

import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useStore } from '../store/useStore';
import { displayDuration, exportableSegmentAt } from '../core/segmentQueries';
// Đuôi xa nhất của lane Overlay/Audio — cùng hàm mà thước và trần kẹp REC đọc (lỗi 2.2, 05/09).
import { mocAddInXaNhat } from '../core/addInCoverage';
import { endKeyTarget } from './endOfTimeline';
// FC-12 (22/08): mũi tên dịch overlay đang chọn 1% / Shift 5% — hàm thuần ở file riêng.
import { isNudgeKey, nudgeSelectedOverlay } from './overlayNudge';
import {
  BUOC_ZOOM_NUT,
  MIN_RULER_SEC,
  buocZoomTheoLan,
  zoomToFitSpan,
  zoomToPixelsPerSecond,
} from '../components/Timeline/zoom';
import { uiZoomOf } from '../components/Timeline/laneMetrics';
import { useCongCu } from '../store/congCu';
// Mở/lưu file dự án (15/08). Không đi qua `options` để khỏi sửa chữ ký hook lẫn `CutWorkspace`.
import { requestOpenProject, saveProject } from '../services/projectFile';
import {
  matchShortcutEvent,
  readShortcutBindings,
  SHORTCUTS_CHANGED_EVENT,
} from '../shortcuts/shortcutBindings';

/** Frame rate used only until ffprobe reports the real one - same fallback as the player. */
const FALLBACK_FPS = 30;

/** Shift+Arrow jumps this many frames. Fine enough to land a cut, coarse enough to travel. */
const SHIFT_FRAME_STEP = 10;

/**
 * Fastest REVERSE shuttle. Beyond this the picture is unreadable anyway.
 *
 * Reverse only, since the playback-speed feature was removed: J drives the playhead itself through
 * `runShuttle` and this bounds that loop's own rate. Forward shuttle (L) is ordinary playback at 1x
 * and has no rate to bound - there is nothing left in the app that sets `<video>.playbackRate`.
 */
const MAX_SHUTTLE_RATE = 4;

/**
 * How often a reverse shuttle publishes a new playhead, in ms.
 *
 * The `<video>` element cannot play backwards, so J drives the playhead itself and lets the player
 * seek. Seeking a 6.5 GB master 60 times a second is not scrubbing, it is thrashing; ~15 Hz is the
 * same rate the player publishes at while playing forward.
 */
const SHUTTLE_PUBLISH_MS = 66;

/** Timeline positions closer together than this are the same position. */
const EPSILON_SEC = 1e-3;

// ZOOM_TO_FIT has to reproduce the timeline's own zoom curve, and it used to do that by copying four
// constants out of `Timeline.tsx` — so retuning the curve would have quietly desynced Shift+Z from
// the FIT button. Both now import the one implementation.

export interface KeyboardShortcutOptions {
  /** False while the shell owns a dialog of its own, e.g. the cheat sheet. */
  enabled: boolean;
  /**
   * The box the timeline is drawn in. Its width is what ZOOM_TO_FIT fits to, and Cmd+wheel only
   * zooms while the pointer is inside it.
   */
  timelinePaneRef: RefObject<HTMLElement | null>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Target tests
// ─────────────────────────────────────────────────────────────────────────────

/** A field the operator is typing into. Nothing here may fire over one of these. */
function isTextEntry(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

/**
 * A control the browser itself activates with Space or Enter.
 *
 * Only those two keys defer to it. Excluding buttons wholesale - which the player's listener did -
 * would mean the toggles stopped working the moment the operator clicked MAGNET, because the button
 * keeps focus afterwards.
 */
function isActivatedBySpace(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest('button, a[href], summary, [role="button"]'));
}

/** The two resize handles are arrow/Home/End operable in their own right. */
function isResizeSeparator(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest('[role="separator"]'));
}

/**
 * Whether any modal is up, asked of the DOM rather than of the store.
 *
 * Three dialogs live in three different components, and the store is not a reliable place to ask:
 * each owns its own open flag, one of them in local state this hook could never see. All three
 * render `aria-modal="true"`, so that is the one question that reaches every dialog however it is
 * built - including any added later without this file being told.
 */
function isDialogOpen(): boolean {
  // `[role="dialog"]` thêm 15/08 (app gộp): hộp hỏi «xoá dự án?» của header dùng `PopoverAnchor` của
  // host — `role="dialog"` nhưng CỐ Ý không `aria-modal` (bảng phím của Retouch phải chạy tiếp dưới
  // nó). Không tính nó ở đây thì V/Delete/Q/W bấm trong lúc hộp hỏi đang mở vẫn ăn vào timeline.
  return document.querySelector('[aria-modal="true"], [role="dialog"]') !== null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Timeline geometry
// ─────────────────────────────────────────────────────────────────────────────

type StoreState = ReturnType<typeof useStore.getState>;

/** Real frame duration, from ffprobe. A settings dropdown is not a source of truth. */
function frameSeconds(state: StoreState): number {
  const fps = state.probe?.video?.fps;
  return fps && Number.isFinite(fps) && fps > 0 ? 1 / fps : 1 / FALLBACK_FPS;
}

/**
 * Every clip boundary on the timeline, ascending - what Up/Down step between.
 *
 * Measured with `displayDuration` so a source bar whose probe has not landed is bounded where it is
 * actually drawn, and 0 is always a boundary so Up from the first clip lands on the head.
 */
function cutPoints(state: StoreState): number[] {
  const points = new Set<number>([0]);
  for (const segment of state.segments) {
    points.add(segment.timelineStart);
    points.add(segment.timelineStart + displayDuration(segment));
  }
  return [...points].filter((sec) => Number.isFinite(sec)).sort((a, b) => a - b);
}

/**
 * How long the ruler runs, reproducing `rulerDuration` in `Timeline.tsx`.
 *
 * NỬA ADD-IN GIỜ ĐỌC `mocAddInXaNhat` (05/09, lỗi 2.2): hai vòng `for` chép tay trên
 * `overlays`/`musicTracks` từng đứng ở đây là bản thứ ba của cùng một câu hỏi — và bản thứ hai
 * (`setCurrentTime`) đã lệch thật, kẹp REC lại ở đuôi video trong khi thước vẽ tới đuôi nhạc.
 * Một hàm, ba khách; nửa clip vẫn ở lại đây vì nó đo bằng `displayDuration` (thanh nguồn chưa
 * probe vẽ 60 s) — đúng thứ thước cần và đúng thứ trần kẹp playhead KHÔNG được lấy.
 */
function rulerSpan(state: StoreState): number {
  let end = Number.isFinite(state.videoDuration) && state.videoDuration > 0 ? state.videoDuration : 0;

  for (const segment of state.segments) {
    end = Math.max(end, segment.timelineStart + displayDuration(segment));
  }
  end = Math.max(end, mocAddInXaNhat(state.overlays, state.musicTracks));

  return Math.max(end, MIN_RULER_SEC);
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────────────────────

export function useKeyboardShortcuts(options: KeyboardShortcutOptions): void {
  // The listener is registered once and reads the live options through this, so a new callback
  // identity from the shell does not tear down and rebuild a window listener on every render.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  /**
   * The reverse shuttle, which is a timer and not React state.
   *
   * `pos` is the authority while J is running: reading the store back each tick would make the loop
   * fight the player, whose `seeked` handler publishes its own position a moment later.
   */
  const shuttleRef = useRef({ rate: 0, frame: 0, pos: 0, last: 0, published: 0 });

  const stopShuttle = useCallback(() => {
    const shuttle = shuttleRef.current;
    if (shuttle.frame !== 0) cancelAnimationFrame(shuttle.frame);
    shuttle.frame = 0;
    shuttle.rate = 0;
  }, []);

  useEffect(() => stopShuttle, [stopShuttle]);

  const runShuttle = useCallback(
    (rate: number) => {
      const shuttle = shuttleRef.current;
      const now = performance.now();
      shuttle.rate = rate;
      shuttle.pos = useStore.getState().currentTime;
      shuttle.last = now;
      shuttle.published = now;
      if (shuttle.frame !== 0) return; // Already looping; it picked up the new rate above.

      const tick = (frameNow: number) => {
        const elapsed = (frameNow - shuttle.last) / 1000;
        shuttle.last = frameNow;
        shuttle.pos = Math.max(0, shuttle.pos + shuttle.rate * elapsed);

        if (frameNow - shuttle.published >= SHUTTLE_PUBLISH_MS || shuttle.pos <= 0) {
          shuttle.published = frameNow;
          useStore.getState().setCurrentTime(shuttle.pos);
        }

        // Running off the head of the timeline ends the gesture, the way hitting stop would.
        if (shuttle.pos <= 0) {
          shuttle.frame = 0;
          shuttle.rate = 0;
          return;
        }
        shuttle.frame = requestAnimationFrame(tick);
      };

      shuttle.frame = requestAnimationFrame(tick);
    },
    [],
  );

  // ───────────────────────────────────────────────────────────────────────────
  // Actions
  // ───────────────────────────────────────────────────────────────────────────

  /** Any deliberate move of the playhead cancels a shuttle first, as it does in every editor. */
  const seekTo = useCallback(
    (seconds: number) => {
      stopShuttle();
      const state = useStore.getState();
      state.setIsPlaying(false);
      state.setCurrentTime(seconds);
    },
    [stopShuttle],
  );

  const stepCutPoint = useCallback(
    (direction: -1 | 1) => {
      const state = useStore.getState();
      const points = cutPoints(state);
      const here = state.currentTime;
      const target =
        direction < 0
          ? [...points].reverse().find((sec) => sec < here - EPSILON_SEC)
          : points.find((sec) => sec > here + EPSILON_SEC);
      if (target === undefined) return;
      seekTo(target);
    },
    [seekTo],
  );

  const deleteSelection = useCallback(() => {
    /* DELETE XOÁ CẢ VÙNG CHỌN NHIỀU (mũi THAY-KHỐI 06/09, theo designcombo `use-editor-hotkeys.ts`
       «backspace, delete → core.clip.remove(selectedIds)» và CapCut). Trước đây chỉ xoá
       `selectedSegmentId`: quây năm clip rồi bấm Delete là mất MỘT, bốn cái kia vẫn đứng đó với
       áo «đang chọn» — màn hình hứa một đằng, phím làm một nẻo.

       12/09 — CHUỖI BA BƯỚC ĐI XUỐNG STORE. Thân hàm này từng là «clip → lớp phủ → nhạc» viết
       tay, và nút XOÁ của thanh công cụ timeline lẫn mục XOÁ của menu chuột phải mỗi cửa lại
       viết một bản NGẮN HƠN — ba vật mang cùng một sự thật, và hai trong ba đã trôi. Nghĩa ấy
       nay ở `xoaVungChon()` trong store (gate `fcstate` tầng G soi được mà không phải dựng cả
       CutWorkspace); hook này chỉ bấm chuông. */
    useStore.getState().xoaVungChon();
  }, []);

  /* Q / W — thân chuyển xuống store (`xoaMotBenDauDoc`, HM-KT-13): cùng nếp `xoaVungChon`,
     hook này chỉ bấm chuông. */
  const deleteSide = useCallback((side: 'left' | 'right'): void => {
    useStore.getState().xoaMotBenDauDoc(side);
  }, []);

  const zoomToFit = useCallback(() => {
    const state = useStore.getState();
    const pane = optionsRef.current.timelinePaneRef.current;
    const zoom = zoomToFitSpan(pane?.clientWidth ?? 0, rulerSpan(state));
    if (zoom !== null) state.setTimelineZoom(zoom);
  }, []);

  // ───────────────────────────────────────────────────────────────────────────
  // Registration
  // ───────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    let bindings = readShortcutBindings();
    const refreshBindings = () => {
      bindings = readShortcutBindings();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!optionsRef.current.enabled) return;
      if (isTextEntry(event.target)) return;
      if (isDialogOpen()) {
        // Shuttle lùi là một TIMER, không phải phím giữ — mở dialog mà không dừng nó thì video
        // tua lùi vô hạn sau lưng modal và không phím nào với tới được nữa (mọi phím đều bị
        // nhánh này nuốt). Dừng ở cửa, như dừng khi blur.
        stopShuttle();
        return;
      }

      /** Runs `action`, and takes the key away from any other listener still on `window`. */
      const consume = (action: () => void): void => {
        event.preventDefault();
        event.stopPropagation();
        action();
      };

      if ((event.code === 'Space' || event.code === 'Enter') && isActivatedBySpace(event.target)) return;
      if (
        isResizeSeparator(event.target) &&
        (event.code === 'ArrowLeft' ||
          event.code === 'ArrowRight' ||
          event.code === 'ArrowUp' ||
          event.code === 'ArrowDown' ||
          event.code === 'Home' ||
          event.code === 'End')
      ) {
        return;
      }

      /*
       * NUDGE OVERLAY (FC-12, 22/08): có overlay đang chọn thì bốn mũi tên thuộc về NÓ — dịch
       * 1% khung, Shift 5% — thay vì bước khung/bước điểm cắt. Lý do chọn overlay thắng: người
       * vừa click vào chữ trên stage đang nghĩ về CHỖ của chữ, không phải playhead; bấm Esc/chọn
       * clip là mũi tên trở lại việc cũ. Bấm liên tiếp gộp thành MỘT bước undo nhờ tag
       * `overlay:<id>` của updateOverlay (HISTORY_COALESCE_MS); chạm mép 0/100 thì không ghi gì.
       */
      if (isNudgeKey(event.key) && useStore.getState().selectedOverlayId) {
        return consume(() => {
          nudgeSelectedOverlay(useStore.getState(), event.key, event.shiftKey);
        });
      }

      /*
       * ESCAPE = BỎ CHỌN LỚP PHỦ / NHẠC (C-05, rà 05/09 đêm). Chú thích trên hứa «bấm Esc… là mũi tên
       * trở lại việc cũ» mà mã không làm: người vừa chọn một dòng chữ bị mũi tên «cướp» (dịch overlay
       * thay vì bước khung) và không có phím nào thoát — chỉ còn cách bấm vào chỗ trống. CapCut: Esc
       * bỏ chọn. KHÔNG `consume()`: Escape vẫn đi tiếp tới listener huỷ kéo / huỷ trim / đóng hộp
       * (luật 1 đầu file) — một cú Esc giữa lúc kéo vừa huỷ cú kéo vừa bỏ chọn, vô hại.
       */
      if (event.key === 'Escape') {
        const s = useStore.getState();
        if (s.selectedOverlayId) s.setSelectedOverlayId(null);
        else if (s.selectedMusicTrackId) s.setSelectedMusicTrackId(null);
        return;
      }

      const action = matchShortcutEvent(event, bindings);
      if (!action) return;

      switch (action) {
        case 'toolBlade':
          return consume(() => useStore.getState().setToolMode('blade'));
        case 'toolSelect':
          return consume(() => useStore.getState().setToolMode('select'));

        case 'playPause':
          return consume(() => {
            stopShuttle();
            const state = useStore.getState();
            state.setIsPlaying(!state.isPlaying);
          });

        case 'reverse':
          return consume(() => {
            useStore.getState().setIsPlaying(false);
            const previous = shuttleRef.current.rate;
            const next = previous < 0 ? Math.min(MAX_SHUTTLE_RATE, Math.abs(previous) * 2) : 1;
            runShuttle(-next);
          });

        case 'stop':
          return consume(() => {
            stopShuttle();
            useStore.getState().setIsPlaying(false);
          });

        case 'playForward':
          return consume(() => {
            stopShuttle();
            useStore.getState().setIsPlaying(true);
          });

        case 'previousFrame':
        case 'nextFrame':
        case 'previousTenFrames':
        case 'nextTenFrames': {
          const direction = action === 'previousFrame' || action === 'previousTenFrames' ? -1 : 1;
          const amount = action === 'previousTenFrames' || action === 'nextTenFrames' ? SHIFT_FRAME_STEP : 1;
          return consume(() => {
            const state = useStore.getState();
            const step = frameSeconds(state) * amount;
            seekTo(state.currentTime + direction * step);
          });
        }

        case 'previousCut':
          return consume(() => stepCutPoint(-1));
        case 'nextCut':
          return consume(() => stepCutPoint(1));

        case 'timelineStart':
          return consume(() => seekTo(0));
        case 'timelineEnd':
          return consume(() => {
            const state = useStore.getState();
            // FC-05: cuối TIMELINE (đuôi nội dung mọi track), không phải cuối nguồn đang preview
            // (`videoDuration` là gương) — xem endOfTimeline.ts. `setCurrentTime` còn kẹp lần nữa.
            seekTo(endKeyTarget(state.segments, state.overlays, state.musicTracks, frameSeconds(state)));
          });

        case 'splitAtPlayhead':
          return consume(() => useStore.getState().splitSegmentAtCurrentTime());
        case 'toggleMagnet':
          return consume(() => useStore.getState().toggleMainTrackMagnet());
        case 'toggleHistory':
          return consume(() => {
            const state = useStore.getState();
            state.setIsHistoryOpen(!state.isHistoryOpen);
          });
        case 'toggleSnapping':
          return consume(() => useStore.getState().toggleAutoSnapping());
        case 'toggleLinkage':
          return consume(() => useStore.getState().toggleTrackLinkage());

        case 'toggleKeep':
          return consume(() => {
            const state = useStore.getState();
            /* V ĂN CẢ VÙNG CHỌN — nghĩa ấy nằm trong `toggleSegmentRetain` của store, không ở
               đây: bốn cửa cùng gọi hàm ấy (ô tick trên thẻ, bảng thuộc tính, hộp xác nhận,
               phím này), và sửa ở hook thì ba cửa chuột vẫn nói dối.

               KHÔNG CHỌN GÌ THÌ V RƠI VỀ CLIP DƯỚI ĐẦU PHÁT (mũi CHỌN-VÀ-PHÍM 12/09). Thẻ clip
               không có `tabIndex`/`onKeyDown` và mọi đường `setSelectedSegmentId` đều đi từ
               chuột, nên đi bằng bàn phím (Home rồi ↓ ↓ ↓) xong bấm V là KHÔNG GÌ XẢY RA và app
               không nói tại sao — đúng khuôn «bấm một cái nút không nên tồn tại», chỉ khác là
               cái nút ở đây là một phím. Dùng `exportableSegmentAt` chứ KHÔNG tự viết phép tìm
               clip: `startTime`/`endTime` là giây trong FILE NGUỒN (types.ts), so chúng với
               playhead là chọn nhầm clip ngay khi có offset nguồn; và hàm ấy đã loại sẵn thanh
               master (trải cả file) lẫn hàng nhóm (trùm mọi hàng con) — đánh dấu GIỮ lên hai thứ
               không bao giờ được xuất là màn hình nói dối. */
            const muc =
              state.selectedSegmentId ??
              exportableSegmentAt(state.segments, state.currentTime)?.id ??
              null;
            if (muc) state.toggleSegmentRetain(muc);
          });

        case 'deleteSelection':
          return consume(deleteSelection);
        case 'deleteLeft':
          return consume(() => deleteSide('left'));
        case 'deleteRight':
          return consume(() => deleteSide('right'));
        case 'keepAll':
          return consume(() => useStore.getState().selectAllRetained(true));
        /* ⌘⇧A chọn mọi clip (mũi THAY-KHỐI 06/09, như designcombo `use-editor-hotkeys.ts`
           «command+a → select(Object.keys(clips))» và CapCut). KHÔNG chiếm ⌘A: ⌘A ở đây từ trước
           đã là «đánh dấu GIỮ mọi clip», một quyết định của Đại ca; đổi phím đã quen là một lỗi. */
        case 'selectAllClips':
          return consume(() => useStore.getState().selectAllSegments());
        /* ⌘C / ⌘V (HM-FC-34). KHÔNG `consume` khi không có gì để chép / chưa chép gì: phím ấy phải về
           tay trình duyệt (chép một dòng chữ đang bôi đen trong thông báo) — nuốt nó để không làm gì là
           đúng khuôn «phím hứa suông». Giữ ⌘V (`event.repeat`) KHÔNG đẻ ba mươi bản mỗi giây: một cú
           bấm, một lượt dán, một bước undo. */
        case 'copySelection':
          if (!useStore.getState().chepVungChon()) return;
          event.preventDefault();
          event.stopPropagation();
          return;
        case 'pasteAtPlayhead':
          if (!useStore.getState().boChep) return;
          if (event.repeat) return consume(() => {});
          return consume(() => void useStore.getState().danBoChep());
        case 'undo':
          return consume(() => useStore.getState().undo());
        case 'redo':
          return consume(() => useStore.getState().redo());

        case 'zoomTimelineFit':
          return consume(zoomToFit);
        case 'zoomTimelineIn':
        case 'zoomTimelineOut':
          /* MỘT CÚ BẤM = MỘT NẤC: `event.repeat` bị chặn thẳng. Giữ `=` là ~30 keydown/s ×
             +37,9 % mỗi nấc ⇒ chạm trần thang đo trong dưới một giây, và đó là một cái vòi mới
             bơm `setTimelineZoom` liên tục vào đúng đường đang có nợ MỞ «Zoom jank» (Boss báo
             hai lần). Muốn «giữ để phóng» thì phải đo nhịp trước, có đối chứng dương — không
             phải thêm một vòi rồi hy vọng.
             Nấc đọc từ `BUOC_ZOOM_NUT`, đúng hằng mà hai nút ± trên thanh công cụ đọc: phím và
             nút không bao giờ lệch nấc. KHÔNG gọi `datNeoZoomConTro` — để hiệu ứng neo của
             `Timeline` tự neo vào REC / giữa khung y như năm cửa còn lại. */
          if (event.repeat) return consume(() => {});
          return consume(() => {
            const state = useStore.getState();
            state.setTimelineZoom(
              state.timelineZoom + (action === 'zoomTimelineIn' ? BUOC_ZOOM_NUT : -BUOC_ZOOM_NUT),
            );
          });
        case 'openProject':
          return consume(() => requestOpenProject());
        case 'saveProject':
          return consume(() => void saveProject());

        default:
          return;
      }
    };

    // Capture phase, so `consume()` can take a key away from any bubble-phase listener still on
    // `window`. There is no longer one competing for these keys - `VideoPlayer`'s Space / arrow
    // block is gone - but the phase is kept so a future one cannot double-handle silently. Escape is
    // deliberately never handled here, so the drag-abort, trim-abort and dialog-close listeners
    // elsewhere keep it.
    window.addEventListener(SHORTCUTS_CHANGED_EVENT, refreshBindings);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener(SHORTCUTS_CHANGED_EVENT, refreshBindings);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [
    deleteSelection,
    deleteSide,
    runShuttle,
    seekTo,
    stepCutPoint,
    stopShuttle,
    zoomToFit,
  ]);

  /** Cmd + wheel over the timeline zooms it, the way it does in every NLE. */
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (!optionsRef.current.enabled || isDialogOpen()) return;

      const pane = optionsRef.current.timelinePaneRef.current;
      if (!pane || !pane.contains(event.target as Node)) return;

      // Without this the browser (and the Tauri webview) zooms the whole interface instead.
      event.preventDefault();
      const state = useStore.getState();
      // Bước theo QUÃNG lăn thật (bánh xe ≠ pinch trackpad) — xem `buocZoomTheoLan`; trần một
      // sự kiện = `BUOC_LAN_TOI_DA` = 6, đúng nấc của hai nút ± trên thanh timeline.
      const buoc = buocZoomTheoLan(event.deltaY);
      if (buoc === 0) return;
      /* NEO VÀO CON TRỎ (mũi THAY-KHỐI 06/09, theo designcombo react-video-editor `timeline.tsx`
         handleWheel «zoom-to-point»): ⌘+lăn là cửa DUY NHẤT trong sáu cửa đổi zoom mà con trỏ có
         toạ độ thời gian thật — ghi neo vào store giao diện, `Timeline` đọc một lần trong effect
         neo rồi xoá. Năm cửa còn lại vẫn neo vào REC / giữa khung (xem `neoKhiPhongTo`). Toạ độ
         chia `uiZoomOf` trước khi cộng `scrollLeft`: client là pixel đã nhân zoom giao diện, còn
         `scrollLeft` và pps là pixel layout. */
      const cuon = pane.querySelector<HTMLElement>('.cut-scroll');
      const congCu = useCongCu.getState();
      if (cuon) {
        const rect = cuon.getBoundingClientRect();
        const lechPx = (event.clientX - rect.left) / uiZoomOf(cuon);
        const sec = (lechPx + cuon.scrollLeft) / zoomToPixelsPerSecond(state.timelineZoom);
        congCu.datNeoZoomConTro({ sec, lechPx });
      }
      const truoc = state.timelineZoom;
      state.setTimelineZoom(truoc + buoc);
      // Kẹp ở trần/sàn ⇒ thang đo không đổi ⇒ effect neo không chạy ⇒ tự xoá neo kẻo nó ở lại
      // cho cửa khác (thanh trượt, nút ±) dùng nhầm.
      if (useStore.getState().timelineZoom === truoc) congCu.datNeoZoomConTro(null);
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);
}
