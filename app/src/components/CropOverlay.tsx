/**
 * THE CROP RECTANGLE — tám tay nắm, lưới 1/3, vùng ngoài bị làm tối. Vẽ ĐÈ lên tấm ảnh trong
 * khung xem.
 *
 * ============================================================================================
 * HỘP CẮT ĐO BẰNG TỈ LỆ 0..1 CỦA ẢNH, KHÔNG BAO GIỜ BẰNG PIXEL MÀN HÌNH
 * ============================================================================================
 * Người dùng đóng khung trên proxy 1600px rồi xuất ở 5464px. Nếu component này trả về "cắt từ
 * pixel 240" thì bản xuất cắt lệch 3.4 lần. Nên `rect` vào và ra đều là `[x, y, w, h]` trong
 * 0..1 — đúng hình dạng của `CropParams.rect` bên `params.py`, không cần đổi đơn vị ở chỗ nối.
 *
 * Hình học màn hình đi vào bằng bốn prop `left` / `top` / `drawW` / `drawH` — đúng bốn số mà
 * `Viewer.geometry` đã tính (và `CompareSlider` cũng dùng lại). File này KHÔNG tự đo, không gọi
 * `getBoundingClientRect`, không đọc store, không biết `Viewer` tồn tại: nó là props vào,
 * callback ra, nên cha nào cũng gắn được và test nào cũng dựng được.
 *
 * PHÉP ĐỔI TOẠ ĐỘ, cả file gói gọn trong hai dòng:
 *
 *      dxNorm = (event.clientX - startClientX) / drawW
 *      dyNorm = (event.clientY - startClientY) / drawH
 *
 * `drawW = fitW × zoom`, nên ở zoom 2.0 cùng một quãng chuột 40px chỉ còn là một nửa quãng
 * trong toạ độ ảnh — phóng to đồng nghĩa với chỉnh mịn hơn, miễn phí. PAN KHÔNG XUẤT HIỆN Ở ĐÂY
 * và đó là chủ ý: pan chỉ dịch `left`/`top`, mà `left`/`top` chỉ dùng để VẼ; cú kéo tính bằng
 * HIỆU hai toạ độ con trỏ nên số hạng pan tự triệt tiêu. Đo tuyệt đối (`clientX - left`) thì mỗi
 * lần cha đổi pan giữa chừng là hộp cắt nhảy một cái.
 *
 * ============================================================================================
 * NẰM TRONG LỚP PAN CỦA VIEWER — HAI CHỐT BẮT BUỘC
 * ============================================================================================
 * Lớp `absolute inset-4` của `Viewer` cũng bắt `pointerdown` và cũng gọi `setPointerCapture`.
 * Lệnh sau thắng, nên nếu không chặn thì cú kéo hộp cắt lặng lẽ biến thành cú pan, `pointerup`
 * không bao giờ về tới đây, và trạng thái kéo kẹt lại. Đúng lỗi đã từng khoá cứng cả khung xem
 * ở `CompareSlider` (xem ghi chú dài trong file đó). Hai chốt, cả hai đều cần:
 *
 *   1. `event.stopPropagation()` trong `pointerdown` — chặn nổi bọt.
 *   2. `data-stops-pan=""` trên MỌI phần tử khởi động một cú kéo — `Viewer.handlePanDown` tìm
 *      `closest('[data-stops-pan]')` và bỏ qua cú nhấn đó. Chốt thứ hai vì hậu quả khi trượt
 *      không phải "kéo hỏng" mà là "khung xem chết".
 *
 * Phần nền của lớp phủ thì `pointer-events-none`: bấm ra ngoài hộp cắt vẫn phải pan được ảnh.
 *
 * ============================================================================================
 * ĐIỀU KIỆN CẦN: TẤM ẢNH BÊN DƯỚI PHẢI LÀ KHUNG **CHƯA CẮT**
 * ============================================================================================
 * `rect` là 0..1 của khung SAU khi xoay/lật và TRƯỚC khi cắt — đúng nguyên văn `CropParams` bên
 * `params.py`. Nhưng bước hình học giờ chạy ở CUỐI `pipeline.apply()`, nên `POST /preview` mặc
 * định trả về ảnh ĐÃ CẮT RỒI. Vẽ lớp phủ này lên đó thì hai lỗi xảy ra cùng lúc:
 *
 *   1. Hộp cắt tự nhân đôi. Ảnh trả về đã là 60% khung; hộp 60% vẽ trên đó thành 36% khung gốc,
 *      và mỗi lượt render lại co thêm một lần nữa.
 *   2. KHÔNG CÓ ĐƯỜNG NỚI RỘNG LẠI. Vùng người dùng vừa cắt đi không còn pixel nào trên màn
 *      hình để kéo tay nắm ra ngoài mà lấy lại.
 *
 * Vì thế lớp phủ chỉ được mount khi công cụ Crop đang mở, và trong lúc đó `POST /preview` phải
 * mang cờ `skipCrop: true` — engine đã nhận cờ này (`service.py::_preview` →
 * `pipeline.render_preview(skip_crop=…)`), phía TypeScript còn thiếu. Lightroom làm đúng như
 * vậy: vào chế độ Crop là hiện lại toàn khung. Phần wiring nằm ngoài file này; xem
 * `needsFromOwner` của lần bàn giao này.
 *
 * Hệ quả thứ hai của cùng một điều kiện: khung bên dưới phải ĐÃ xoay/lật (vì `rect` sống trong
 * hệ toạ độ sau xoay). `skip_crop` hiện bỏ qua CẢ bước hình học, kể cả `quarter_turns` — nên khi
 * ảnh có xoay nấc, hộp cắt và ảnh nói hai hệ toạ độ khác nhau. Bản vá một dòng cho `pipeline.py`
 * cũng nằm trong `needsFromOwner`.
 *
 * ============================================================================================
 * CÁI FILE NÀY CỐ Ý KHÔNG LÀM
 * ============================================================================================
 * Không vẽ hộp cắt NGHIÊNG theo `crop.angle`. Một khung xoay cần cả `Viewer` xoay ảnh theo cùng
 * góc, nếu không thì khung và ảnh nói hai chuyện khác nhau. Angle vẫn chỉnh được ở panel; ở đây
 * hộp cắt luôn thẳng trục — thà thiếu một thứ còn hơn vẽ một thứ sai lệch với bản xuất.
 */
import React from 'react';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';
/* `clamp(v, lo, hi)` dùng chung. Ca `lo > hi` TRẢ `hi` — bám mép ảnh quan trọng hơn bám cạnh
   tối thiểu (xem `MIN_SIDE` dưới đây); hợp đồng ấy có văn bản ở đầu `lib/clamp.ts`. */
import { clamp } from '../lib/clamp';
import {
  fitToRatio,
  normalizedRatio,
  parseAspect,
  ratioInRectSpace,
  ratioMatches,
  resize,
  toArray,
  toRect,
  translate,
  type CropRectArray,
  type Rect,
} from '../lib/crop';

/* `Viewer` và `CropPanel` nhập ba cái tên này TỪ ĐÂY (re-export từ `lib/crop`). */
export type { CropRectArray };
export { parseAspect, ratioInRectSpace };

export type CropPhase = 'drag' | 'commit';

export interface CropOverlayProps {
  /**
   * Bốn số của `Viewer.geometry`, tính theo hệ toạ độ của PHẦN TỬ CHA đã định vị (chính là hộp
   * `absolute inset-4` mà `CompareSlider` cũng được gắn vào).
   */
  left: number;
  top: number;
  drawW: number;
  drawH: number;

  /** `params.crop.rect`. Thiếu / hỏng → coi như cả khung `[0, 0, 1, 1]`. */
  rect?: readonly number[] | null;

  /** `params.crop.aspect`. `''` = tự do. `'16:9'`, `'4:5'`… khoá tỉ lệ khi kéo. */
  aspect?: string;

  /**
   * Tỉ lệ khung mà `rect` SỐNG TRONG — khổ ảnh gốc sau `quarter_turns`, lấy từ `photo.meta`.
   *
   * KHÔNG được suy nó từ `drawW/drawH`: hai số đó tả khung ĐANG HIỂN THỊ, và ngay sau khi quay
   * lại tab Crop thì khung đang hiển thị vẫn là bản ĐÃ CẮT (lượt `/preview skipCrop` mới chưa
   * về). Bản trước suy từ drawW/drawH và trả giá đúng một lỗi nhìn thấy được: vào lại tab, lưới
   * an toàn tỉ lệ so `rect` (định nghĩa trên khung GỐC) với tỉ lệ của khung ĐÃ CẮT, kết luận
   * "hộp sai tỉ lệ" rồi tự co hộp thành một vùng nhỏ hơn — "ứng dụng tự tạo một vùng crop mới
   * nhỏ hơn vùng đã crop trước đó".
   *
   * Thiếu prop này (ảnh chưa có meta) thì lưới an toàn tỉ lệ đứng yên — thà không sửa còn hơn
   * sửa bằng một con số sai.
   */
  frameAspect?: number | null;

  /**
   * `'drag'` bắn liên tục trong lúc kéo (cha nên debounce, đừng đẩy vào undo), `'commit'` bắn
   * một lần khi nhả tay — cùng giao ước `phase` với `PanelContext.set`.
   */
  onChange: (rect: CropRectArray, phase: CropPhase) => void;

  disabled?: boolean;
  className?: string;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TAY NẮM — phần DUY NHẤT của hình học còn ở lại đây, vì nó mang chữ và con trỏ của giao diện
   ══════════════════════════════════════════════════════════════════════════════════════════
   Số học của hộp cắt (`resize` · `fitToRatio` · `parseAspect` · `toRect` · `translate` …) đã
   dời sang `lib/crop.ts` ngày 26/08 — thân hàm y nguyên, xem đầu file đó. */

type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** −1 = tay nắm này kéo cạnh trái/trên · +1 = cạnh phải/dưới · 0 = trục này không bị kéo. */
const HANDLES: ReadonlyArray<{ id: HandleId; dx: -1 | 0 | 1; dy: -1 | 0 | 1; cursor: string; label: string }> = [
  { id: 'nw', dx: -1, dy: -1, cursor: 'cursor-nwse-resize', label: 'top left' },
  { id: 'n', dx: 0, dy: -1, cursor: 'cursor-ns-resize', label: 'top' },
  { id: 'ne', dx: 1, dy: -1, cursor: 'cursor-nesw-resize', label: 'top right' },
  { id: 'e', dx: 1, dy: 0, cursor: 'cursor-ew-resize', label: 'right' },
  { id: 'se', dx: 1, dy: 1, cursor: 'cursor-nwse-resize', label: 'bottom right' },
  { id: 's', dx: 0, dy: 1, cursor: 'cursor-ns-resize', label: 'bottom' },
  { id: 'sw', dx: -1, dy: 1, cursor: 'cursor-nesw-resize', label: 'bottom left' },
  { id: 'w', dx: -1, dy: 0, cursor: 'cursor-ew-resize', label: 'left' },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COMPONENT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface DragSession {
  id: number;
  handle: HandleId | 'move';
  clientX: number;
  clientY: number;
  from: Rect;
}

export function CropOverlay({
  left,
  top,
  drawW,
  drawH,
  rect: rectProp,
  aspect = '',
  frameAspect = null,
  onChange,
  disabled = false,
  className,
}: CropOverlayProps) {
  const t = useT();
  const rect = toRect(rectProp);

  /*
   * Khung đang hiển thị có PHẢI khung mà `rect` sống trong không? Sai khác quá 2% nghĩa là
   * stage còn đang hiện bản đã cắt của lượt trước (quay lại tab Crop, chờ `/preview skipCrop`
   * mới về ~600 ms). Trong khoảnh khắc đó mọi thứ của lớp phủ đều nói dối: hộp vẽ sai chỗ,
   * cú kéo đổi toạ độ sai, lưới an toàn tỉ lệ co hộp oan. Ẩn hẳn lớp phủ cho tới khi khung
   * đúng — xem `return null` bên dưới và điều kiện `frameMatches` trong effect tỉ lệ.
   * 2% đủ rộng cho sai số làm tròn proxy (~2e-4) và đủ hẹp để bắt mọi phép cắt thật (hộp cắt
   * nhỏ nhất cũng đổi tỉ lệ khung nhiều hơn thế, trừ phi cắt đúng tỉ lệ gốc — mà lúc đó lớp
   * phủ có hiện sớm cũng vô hại vì hai khung trùng hình dạng).
   */
  const shownAspect = drawH > 0 ? drawW / drawH : 0;
  const frameMatches =
    frameAspect === null || frameAspect <= 0 || shownAspect <= 0
      ? true
      : Math.abs(shownAspect - frameAspect) <= 0.02 * frameAspect;

  /* Tỉ lệ khoá quy về hệ toạ độ của `rect`: ưu tiên khổ THẬT của khung gốc (`frameAspect`);
     thiếu thì mới rơi về khung đang vẽ — chỉ đúng khi khung đang vẽ là khung chưa cắt. */
  const ratioN =
    frameAspect !== null && frameAspect > 0
      ? ratioInRectSpace(parseAspect(aspect), frameAspect)
      : normalizedRatio(parseAspect(aspect), drawW, drawH);

  const drag = React.useRef<DragSession | null>(null);
  /** Giá trị cuối của cú kéo. `pointerup` không mang toạ độ mới nào đáng tin trên mọi trình
   *  duyệt, nên `commit` phát lại đúng thứ khung hình cuối đã vẽ. */
  const latest = React.useRef<Rect>(rect);
  const [dragging, setDragging] = React.useState(false);

  /**
   * Props sống cho handler mức WINDOW (xem `start`): listener đăng ký một lần lúc bấm xuống,
   * nhưng `drawW`/`ratioN`/`onChange` đổi theo từng lượt render trong lúc kéo — đọc qua ref là
   * cách duy nhất để closure không nhìn thấy hình học của khung hình ĐẦU cú kéo.
   */
  const live = React.useRef({ drawW, drawH, ratioN, onChange });
  live.current = { drawW, drawH, ratioN, onChange };

  /*
   * MỘT bộ handler `pointermove`/`pointerup` cho cả chín chỗ kéo — đăng ký ở WINDOW trong lúc
   * kéo (xem khối ghi chú dài trên `move` bên dưới). Hộp và tay nắm chỉ giữ `pointerdown`;
   * `boxRef` còn lại hai việc: xin capture (phần thưởng: kéo được ra ngoài cửa sổ) và thả nó.
   */
  const boxRef = React.useRef<HTMLDivElement>(null);

  /*
   * LƯỚI AN TOÀN, KHÔNG PHẢI ĐƯỜNG CHẠY CHÍNH: một `rect` lệch với `aspect` đang khoá thì sửa
   * lại, một lần.
   *
   * Đường chạy chính giờ nằm ở `CropPanel`: bấm một chip tỉ lệ ghi LUÔN cả `crop.rect` trong
   * cùng một lượt xử lý sự kiện (`maxRectForAspect` của panel). Trước đây thì không, và
   * cái giá đo được là MỘT cú bấm chip tốn HAI bước undo cộng HAI lượt `POST /preview`: chip
   * commit `crop.aspect` (một bước, một lượt vẽ), rồi effect này chạy ở lượt render kế tiếp —
   * quá muộn để `openStep()` của store gộp vào cùng một bước — và commit `crop.rect` (bước thứ
   * hai, lượt vẽ thứ hai). Xem `pushHistory` trong `store/useStore.ts`.
   *
   * Nó vẫn phải tồn tại vì `aspect` và `rect` tới được đây bằng những đường KHÔNG đi qua panel:
   * nạp một preset viết tay, undo/redo về một trạng thái cũ, hoặc đổi sang ảnh có tỉ lệ khung
   * khác. Ngưỡng `RATIO_EPS_REL` là thứ giữ cho nó im lặng khi panel đã làm đúng việc.
   */
  React.useEffect(() => {
    // `frameMatches` chặn đúng cửa sổ nguy hiểm: khung hiển thị còn là bản đã cắt thì mọi phép
    // "sửa cho đúng tỉ lệ" đều dựa trên hình học sai — đứng yên chờ khung thật.
    if (disabled || !frameMatches || ratioN === null || rect.h <= 0 || dragging) return;
    if (ratioMatches(rect, ratioN)) return;
    onChange(toArray(fitToRatio(rect, ratioN)), 'commit');
    // `onChange` cố ý KHÔNG nằm trong deps: cha thường truyền một arrow mới mỗi lượt render, và
    // effect này thì GHI ra ngoài — nghe theo tham chiếu hàm là tự tạo một vòng lặp render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratioN, rect.x, rect.y, rect.w, rect.h, disabled, dragging, frameMatches]);

  /*
   * MOVE/UP SỐNG Ở WINDOW TRONG LÚC KÉO, KHÔNG SỐNG TRÊN HỘP.
   *
   * Bản trước gắn `onPointerMove`/`onPointerUp` lên hộp cắt và trông cậy `setPointerCapture` lái
   * mọi sự kiện về đó. Capture là một LỜI HỨA CÓ ĐIỀU KIỆN: WebKit (Safari, và WKWebView của bản
   * desktop) có lịch sử thất hứa im lặng khi capture được xin cho một phần tử KHÔNG phải target
   * của `pointerdown` — đúng kiểu tay nắm xin capture cho hộp bao. Khi capture không ăn, cú kéo
   * vẫn CHẠY (con trỏ đang nằm trên hộp, sự kiện nổi bọt tới nơi) nên không ai phát hiện — cho
   * tới lúc NHẢ TAY mà con trỏ đang ở ngoài hộp (kéo nhanh, hộp vẽ lại trễ một khung): pointerup
   * đáp xuống lớp pan, `end` không bao giờ chạy, session kẹt, và từ đó hộp bám theo con trỏ
   * KHÔNG CẦN GIỮ CHUỘT — nguyên văn lỗi được báo: "điểm bounding bị dính theo di chuyển của
   * chuột mặc dù đã bỏ tay ra".
   *
   * Listener mức window không có điều kiện nào để thất hứa: nó nhận mọi pointermove/pointerup
   * của cả trang, bất kể hit-test rơi vào đâu, capture sống hay chết. `setPointerCapture` vẫn
   * được xin (trong try/catch) vì nó cho thêm đúng một thứ: sự kiện tiếp tục tới khi con trỏ ra
   * NGOÀI cửa sổ trình duyệt. `blur` của window chốt nốt đường tháo cuối: Cmd+Tab giữa cú kéo
   * thì commit khung hình cuối thay vì kẹt session.
   */
  const move = React.useCallback((event: PointerEvent) => {
    const session = drag.current;
    if (!session || session.id !== event.pointerId) return;
    const { drawW: w, drawH: h, ratioN: ratio, onChange: emit } = live.current;
    if (w <= 0 || h <= 0) return;

    // HAI DÒNG LÀM TOÀN BỘ VIỆC ĐỔI HỆ TOẠ ĐỘ. `drawW` đã gồm zoom, pan tự triệt tiêu vì đây là
    // hiệu hai toạ độ con trỏ.
    const dx = (event.clientX - session.clientX) / w;
    const dy = (event.clientY - session.clientY) / h;
    const from = session.from;

    let next: Rect;
    if (session.handle === 'move') {
      next = translate(from, dx, dy);
    } else {
      const spec = HANDLES.find((entry) => entry.id === session.handle);
      if (!spec) return;
      // Vị trí MỚI của chính cạnh đang kéo, không phải của con trỏ: nhờ vậy điểm nắm không bị
      // nhảy về tâm tay nắm ở khung hình đầu tiên.
      const px = clamp(spec.dx === 1 ? from.x + from.w + dx : from.x + dx, 0, 1);
      const py = clamp(spec.dy === 1 ? from.y + from.h + dy : from.y + dy, 0, 1);
      next = resize(from, spec.dx, spec.dy, px, py, ratio);
    }

    latest.current = next;
    emit(toArray(next), 'drag');
  }, []);

  const end = React.useCallback((event: PointerEvent | null) => {
    const session = drag.current;
    if (!session) return;
    // `null` = tháo không điều kiện (blur, unmount): sự kiện nào tới cũng phải tháo được.
    if (event !== null && session.id !== event.pointerId) return;
    const box = boxRef.current;
    try {
      if (box?.hasPointerCapture(session.id)) box.releasePointerCapture(session.id);
    } catch { /* con trỏ đã chết trước khi kịp thả — không sao, listener window vẫn gỡ */ }
    drag.current = null;
    setDragging(false);
    detachWindow();

    // MỘT CÚ BẤM KHÔNG DI CHUYỂN KHÔNG PHẢI MỘT LẦN CHỈNH. `setParam(phase: 'commit')` đẩy một
    // bước undo và đánh dấu ảnh dirty; nếu `end` cứ ghi vô điều kiện thì mỗi lần người dùng bấm
    // vào ảnh để lấy focus là một bước undo rỗng và một tấm ảnh "đã sửa" mà không sửa gì.
    const r = latest.current;
    const f = session.from;
    if (r.x === f.x && r.y === f.y && r.w === f.w && r.h === f.h) return;
    live.current.onChange(toArray(r), 'commit');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onWinUp = React.useCallback((e: PointerEvent) => end(e), [end]);
  const onWinCancel = React.useCallback((e: PointerEvent) => end(e), [end]);
  const onWinBlur = React.useCallback(() => end(null), [end]);

  function detachWindow() {
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', onWinUp, true);
    window.removeEventListener('pointercancel', onWinCancel, true);
    window.removeEventListener('blur', onWinBlur);
  }

  /* Unmount giữa cú kéo (đổi ảnh bằng phím tắt) thì listener phải đi theo component. */
  React.useEffect(() => () => detachWindow(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (handle: HandleId | 'move') => (event: React.PointerEvent<HTMLElement>) => {
    if (disabled || event.button !== 0 || drawW <= 0 || drawH <= 0) return;
    // Không `preventDefault` thì cú kéo biến thành thao tác kéo-thả ảnh của trình duyệt.
    event.preventDefault();
    // BẮT BUỘC — chốt 1/2 chống lớp pan cướp con trỏ. Xem đầu file.
    event.stopPropagation();
    try {
      (boxRef.current ?? event.currentTarget).setPointerCapture(event.pointerId);
    } catch { /* capture chỉ là phần thưởng (kéo ra ngoài cửa sổ) — đường chính là window. */ }
    drag.current = { id: event.pointerId, handle, clientX: event.clientX, clientY: event.clientY, from: rect };
    latest.current = rect;
    setDragging(true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', onWinUp, true);
    window.addEventListener('pointercancel', onWinCancel, true);
    window.addEventListener('blur', onWinBlur);
  };

  /**
   * Bàn phím là YÊU CẦU, không phải phần thưởng — cùng lý do `CompareSlider` là `role="slider"`
   * thật. Mũi tên dời hộp 1% ảnh, `Shift` 10%; thêm `Alt` thì đổi kích thước bằng cạnh
   * phải/dưới thay vì dời. Không có nó thì với người dùng bàn phím, hộp cắt là hình trang trí.
   */
  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    const step = event.shiftKey ? 0.1 : 0.01;
    const sx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const sy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (sx === 0 && sy === 0) return;
    event.preventDefault();

    const next = event.altKey
      ? resize(rect, sx !== 0 ? 1 : 0, sy !== 0 ? 1 : 0, rect.x + rect.w + sx, rect.y + rect.h + sy, ratioN)
      : translate(rect, sx, sy);
    onChange(toArray(next), 'commit');
  };

  if (drawW <= 0 || drawH <= 0) return null;

  const box = {
    left: `${rect.x * 100}%`,
    top: `${rect.y * 100}%`,
    width: `${rect.w * 100}%`,
    height: `${rect.h * 100}%`,
  };
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  // Khung hiển thị chưa phải khung của `rect` (vừa quay lại tab, chờ render chưa cắt) — không
  // vẽ gì cả: một hộp cắt vẽ trên sai khung là một hộp cắt nói dối. Đặt SAU mọi hook.
  if (!frameMatches) return null;

  return (
    <div
      role="group"
      aria-label={t('Crop rectangle')}
      /* Nền KHÔNG nhận con trỏ: bấm ngoài hộp cắt vẫn phải pan được ảnh. Chỉ ruột hộp và tám
         tay nắm bật `pointer-events` lên. */
      className={cn('pointer-events-none absolute z-10', className)}
      style={{ left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
    >
      {/* ── Vùng bị cắt bỏ, làm tối. Bốn dải chứ không phải một `box-shadow` khổng lồ: dải thì
              không cần `overflow-hidden` ở gốc, và không có `overflow-hidden` thì tay nắm ở mép
              ảnh mới hiện đủ vòng thay vì bị xén một nửa.

              `bg-black/45` là một trong RẤT ÍT chỗ trong app không dùng token màu, và có lý do:
              làm tối phải làm TỐI ở cả hai theme. `bg-ink/45` đảo thành trắng ở dark mode và sẽ
              làm SÁNG phần bị cắt bỏ — đúng ngược nghĩa. ─────────────────────────────────── */}
      <Scrim style={{ left: 0, top: 0, width: '100%', height: box.top }} />
      <Scrim style={{ left: 0, top: `calc(${box.top} + ${box.height})`, width: '100%', bottom: 0 }} />
      <Scrim style={{ left: 0, top: box.top, width: box.left, height: box.height }} />
      <Scrim style={{ left: `calc(${box.left} + ${box.width})`, top: box.top, right: 0, height: box.height }} />

      {/* ── Hộp cắt ─────────────────────────────────────────────────────────────────────── */}
      <div
        ref={boxRef}
        tabIndex={disabled ? -1 : 0}
        /* Câu VI đặt lại được thứ tự bốn con số, nên đi qua `t(…, vars)` chứ không ghép
           template literal (12/09 — trước đó VoiceOver đọc tiếng Anh giữa phiên tiếng Việt). */
        aria-label={t('Crop box, {w} by {h} of the photo, {x} from the left and {y} from the top', {
          w: pct(rect.w), h: pct(rect.h), x: pct(rect.x), y: pct(rect.y),
        })}
        /* Chốt 2/2 chống lớp pan — `Viewer.handlePanDown` tìm đúng thuộc tính này. */
        data-stops-pan=""
        /* CHỈ pointerdown. Move/up/cancel sống ở window trong lúc kéo — gắn thêm ở đây là mỗi
           cú nhúc nhích chuột chạy handler hai lần, tức gấp đôi số `onChange('drag')` trên
           đường vẽ nóng nhất của app. Xem khối ghi chú trên `move`. */
        onPointerDown={start('move')}
        onKeyDown={onKeyDown}
        style={box}
        className={cn(
          'pointer-events-auto absolute touch-none select-none',
          'outline-1 outline-surface focus-visible:outline-2 focus-visible:outline-brand',
          disabled ? 'cursor-default' : dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        {/* Lưới 1/3 — mờ hơn khung, vì nó để CANH chứ không để đọc. Chỉ hai đường mỗi chiều:
            thêm nữa là một tấm lưới, và một tấm lưới che mất khuôn mặt bên dưới nó. */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute top-0 bottom-0 left-1/3 w-px bg-surface/40" />
          <div className="absolute top-0 bottom-0 left-2/3 w-px bg-surface/40" />
          <div className="absolute top-1/3 right-0 left-0 h-px bg-surface/40" />
          <div className="absolute top-2/3 right-0 left-0 h-px bg-surface/40" />
        </div>

        {/* Tám tay nắm. Vùng bấm 24px bọc quanh một vệt 8px — cùng lý do `CompareSlider` cho
            đường kẻ 2px một vùng bấm 16px: mục tiêu chuột là một ngón tay, không phải một sợi
            tóc. Cả tám đều mang `data-stops-pan` vì cả tám đều khởi động một cú kéo.

            CHỈ có `pointerdown`: con trỏ đã bắt vào hộp bao bên ngoài, nên `pointermove` và
            `pointerup` về thẳng hộp. Gắn thêm ở đây là chạy hai lần cho một lần chuột nhúc
            nhích — xem ghi chú ở `boxRef`. */}
        {!disabled &&
          HANDLES.map((handle) => (
            <div
              key={handle.id}
              role="button"
              tabIndex={-1}
              aria-label={t('Drag the {edge} edge of the crop', { edge: t(handle.label) })}
              data-stops-pan=""
              onPointerDown={start(handle.id)}
              style={{
                left: handle.dx === -1 ? '0%' : handle.dx === 1 ? '100%' : '50%',
                top: handle.dy === -1 ? '0%' : handle.dy === 1 ? '100%' : '50%',
              }}
              className={cn(
                'absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center',
                'touch-none select-none',
                handle.cursor,
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  // `shadow-raised` vì tay nắm NỔI trên ảnh — cùng bậc với cái nắm của đường
                  // chia so sánh và cụm zoom ở góc.
                  'block bg-surface shadow-raised',
                  handle.dx !== 0 && handle.dy !== 0 && 'size-2',
                  handle.dx === 0 && 'h-1 w-4',
                  handle.dy === 0 && 'h-4 w-1',
                )}
              />
            </div>
          ))}
      </div>
    </div>
  );
}

/** Một dải của vùng bị cắt bỏ. Không nhận con trỏ — nó chỉ là màu. */
function Scrim({ style }: { style: React.CSSProperties }) {
  return <div aria-hidden="true" className="pointer-events-none absolute bg-black/45" style={style} />;
}
