/**
 * THANH CUỘN CHỈ HIỆN KHI ĐANG CUỘN — lệnh Đại ca 01/08.
 *
 * Nguyên văn: *"hiện tại ở các tab, nếu có thông tin dài nó đều luôn hiện thanh roll ngang hoặc
 * roll thẳng, tôi ko muốn, nó chỉ hiện khi roll"*. Kèm theo: thanh cuộn đó còn làm GÓC DƯỚI của
 * thẻ panel bị vuông.
 *
 * ============================================================================================
 * VÌ SAO PHẢI VIẾT THANH CUỘN RIÊNG, KHÔNG CHỈNH ĐƯỢC BẰNG CSS
 * ============================================================================================
 * macOS có hai kiểu thanh cuộn, và app này rơi vào kiểu xấu:
 *
 *   · Trackpad / "Show scroll bars: When scrolling"  → thanh NỔI, tự ẩn, không chiếm chỗ.
 *   · CHUỘT rời (đúng thứ thợ ảnh dùng cả ngày)      → thanh CỔ ĐIỂN: luôn hiện, VÀ CHIẾM CHỖ.
 *
 * Đo thật trên máy này, cột panel bên phải, trước khi sửa:
 *     offsetWidth − clientWidth = 15 px   (thanh dọc)
 *     offsetHeight − clientHeight = 15 px (thanh ngang)
 * Tức 15 px bề ngang và 15 px bề cao bị một dải xám ăn mất VĨNH VIỄN, và chính dải xám đó vẽ
 * đè lên bo góc 20 px của thẻ — đó là cái "góc dưới bị vuông" trong ảnh Đại ca gửi.
 *
 * CSS KHÔNG cứu được ca này. `scrollbar-color: transparent` chỉ làm nó TÀNG HÌNH chứ vẫn giữ
 * nguyên 15 px chỗ trống, và không có pseudo-class nào của CSS biết "người dùng đang cuộn".
 * Nên cách duy nhất đúng là: tắt hẳn thanh của hệ thống (`scrollbar-width: none` trong
 * `index.css`) rồi TỰ VẼ một thanh nổi, và chỉ cho nó hiện trong lúc có sự kiện cuộn.
 *
 * ============================================================================================
 * BA ĐIỀU KHÔNG ĐƯỢC HỎNG
 * ============================================================================================
 *   1. CUỘN VẪN PHẢI CHẠY. `scrollbar-width: none` không đụng gì tới khả năng cuộn — bánh xe
 *      chuột, trackpad, phím mũi tên, Page Up/Down, `scrollIntoView` đều nguyên vẹn. Thứ mất đi
 *      là hình vẽ, không phải hành vi.
 *   2. THANH VẼ RA KHÔNG ĐƯỢC ĂN CÚ BẤM. Nó là `pointer-events: none` tuyệt đối — kể cả lúc
 *      đang hiện. Một dải 6 px dính chuột nằm đúng mép phải panel sẽ nuốt cú bấm vào thanh
 *      trượt gần nhất, và đó là loại lỗi không ai đoán ra nguyên nhân. Đổi lại: KHÔNG kéo được
 *      cái nắm. Chấp nhận được vì bánh xe chuột và trackpad đều còn.
 *   3. MỘT CẶP THANH CHO CẢ APP, không phải một cặp cho mỗi ô cuộn. Người ta chỉ cuộn được một
 *      ô tại một thời điểm, nên hai thẻ `<div>` dùng lại là đủ; gắn thanh vào từng ô cuộn là
 *      thêm DOM vào cây do React quản, và React sẽ dọn mất chúng ở lượt render sau.
 *
 * Nghe ở giai đoạn CAPTURE trên `document`: sự kiện `scroll` KHÔNG nổi bọt, nên một listener
 * gắn ở `document` theo lối thường sẽ không bao giờ nghe thấy cú cuộn của một `<div>` con.
 */

/** Bao lâu sau nhịp cuộn cuối thì thanh mờ đi. 700 ms ≈ đủ để mắt kịp thấy mình đang ở đâu. */
const HIDE_AFTER_MS = 700;

/** Bề dày thanh. 6 px — mảnh hơn 15 px của hệ thống, vì nó chỉ để BÁO VỊ TRÍ chứ không để cầm. */
const THICK = 6;

/** Cách mép ô cuộn. 3 px giữ cái nắm nằm trong bo góc của thẻ thay vì chạm vào đường cong. */
const EDGE = 3;

/** Chiều dài tối thiểu. Panel dài 3000 px trong ô 650 px cho ra cái nắm 8 px — không thấy gì. */
const MIN_LEN = 28;

interface Bars {
  v: HTMLDivElement;
  h: HTMLDivElement;
}

let bars: Bars | null = null;
let hideTimer = 0;

function makeBar(): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.dataset.scrollReveal = '';
  const s = el.style;
  s.position = 'fixed';
  s.top = '0px';
  s.left = '0px';
  s.width = '0px';
  s.height = '0px';
  /* Trên mọi thứ, kể cả hộp thoại `z-50` — thanh cuộn của một hộp thoại phải nằm trên chính nó. */
  s.zIndex = '2147483000';
  s.pointerEvents = 'none';
  s.borderRadius = '999px';
  s.opacity = '0';
  s.transition = 'opacity 200ms ease';
  s.background = 'var(--sb-thumb, rgba(16, 24, 40, 0.32))';
  document.body.appendChild(el);
  return el;
}

/** Dựng cặp thanh ở lần cuộn ĐẦU TIÊN, không phải lúc nạp module: lúc nạp có thể chưa có `body`. */
function ensureBars(): Bars {
  if (!bars) bars = { v: makeBar(), h: makeBar() };
  return bars;
}

/**
 * `--ui-zoom` (Shift+Cộng / Shift+Trừ) đặt `zoom` lên `<html>`, nên một phần tử `position: fixed`
 * nằm trong đó cũng bị nhân theo, trong khi `getBoundingClientRect()` trả về toạ độ ĐÃ nhân.
 * Chia lại một lần ở đây là chỗ duy nhất phải biết chuyện đó.
 */
function uiZoom(): number {
  const raw = Number.parseFloat(getComputedStyle(document.documentElement).zoom);
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

function hideSoon(): void {
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (!bars) return;
    bars.v.style.opacity = '0';
    bars.h.style.opacity = '0';
  }, HIDE_AFTER_MS);
}

/**
 * Vị trí cuộn của lượt trước, để biết TRỤC NÀO vừa nhúc nhích.
 *
 * Không có nó thì mỗi cú cuộn dọc cũng làm loé cả thanh NGANG, và cột panel bên phải đang dư ra
 * đúng 16 px bề ngang (đo được: `scrollWidth` 376 so với `clientWidth` 360) — tức là một vệt gần
 * kín bề ngang sẽ nháy ở đáy thẻ mỗi lần lăn chuột. Đúng thứ Đại ca vừa bảo bỏ.
 *
 * `WeakMap` chứ không phải `Map`: ô cuộn bị React tháo khỏi cây thì bản ghi tự biến mất, không
 * cần ai dọn. Lượt cuộn ĐẦU TIÊN của một ô chưa có gì để so nên hiện cả hai trục — một lần duy
 * nhất cho mỗi ô, sau đó nó bám đúng trục.
 */
const lastPos = new WeakMap<HTMLElement, { top: number; left: number }>();

/** Vẽ (hoặc giấu) hai cái nắm cho đúng ô cuộn vừa phát ra sự kiện. */
function paint(el: HTMLElement): void {
  const { v, h } = ensureBars();
  const prev = lastPos.get(el);
  const movedY = !prev || prev.top !== el.scrollTop;
  const movedX = !prev || prev.left !== el.scrollLeft;
  lastPos.set(el, { top: el.scrollTop, left: el.scrollLeft });
  const z = uiZoom();
  const rect = el.getBoundingClientRect();
  const cs = getComputedStyle(el);

  /* Vùng NỘI DUNG, không phải hộp viền: `clientWidth/Height` đã trừ viền, nên gốc toạ độ phải
     dịch vào trong đúng bề dày viền, nếu không cái nắm của một ô có viền sẽ lệch ra ngoài. */
  const left = rect.left / z + Number.parseFloat(cs.borderLeftWidth || '0');
  const top = rect.top / z + Number.parseFloat(cs.borderTopWidth || '0');
  const w = el.clientWidth;
  const h0 = el.clientHeight;

  const overY = el.scrollHeight - h0;
  if (movedY && overY > 1 && h0 > 0) {
    const track = h0 - EDGE * 2;
    const len = Math.max(MIN_LEN, Math.min(track, (track * h0) / el.scrollHeight));
    const at = Math.min(1, Math.max(0, el.scrollTop / overY));
    v.style.width = `${THICK}px`;
    v.style.height = `${len}px`;
    v.style.left = `${left + w - EDGE - THICK}px`;
    v.style.top = `${top + EDGE + (track - len) * at}px`;
    v.style.opacity = '1';
  } else {
    v.style.opacity = '0';
  }

  const overX = el.scrollWidth - w;
  if (movedX && overX > 1 && w > 0) {
    const track = w - EDGE * 2;
    const len = Math.max(MIN_LEN, Math.min(track, (track * w) / el.scrollWidth));
    const at = Math.min(1, Math.max(0, el.scrollLeft / overX));
    h.style.height = `${THICK}px`;
    h.style.width = `${len}px`;
    h.style.top = `${top + h0 - EDGE - THICK}px`;
    h.style.left = `${left + EDGE + (track - len) * at}px`;
    h.style.opacity = '1';
  } else {
    h.style.opacity = '0';
  }
}

function onScroll(event: Event): void {
  const target = event.target;
  /* Cuộn cả trang thì `target` là `document`, không phải một phần tử. Vỏ app cao đúng 100vh nên
     ca này gần như không xảy ra, nhưng bỏ sót nó là một `instanceof` trả false rồi im lặng. */
  const el =
    target instanceof HTMLElement
      ? target
      : target === document
        ? document.scrollingElement
        : null;
  if (!(el instanceof HTMLElement)) return;
  paint(el);
  hideSoon();
}

if (typeof document !== 'undefined') {
  document.addEventListener('scroll', onScroll, true);
}
