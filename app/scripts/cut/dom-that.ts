/**
 * MÔI TRƯỜNG DOM THẬT CHO GATE (jsdom) + CHUỖI SỰ KIỆN CHUỘT NHƯ TRÌNH DUYỆT THẬT.
 *
 * VÌ SAO PHẢI CÓ FILE NÀY (bài học 20-21/08): «click thật» của trình duyệt KHÔNG phải một sự kiện
 * `click` đơn lẻ mà là cả chuỗi pointerdown → mousedown → pointerup → mouseup → click, và — điểm
 * chết người của bug bảng màu 21/08 — nếu MỘT handler nào đó gọi `setPointerCapture` trong lúc
 * pointerdown thì trình duyệt DỜI pointerup/mouseup về phần tử giữ capture, rồi `click` chỉ nổ ở
 * TỔ TIÊN CHUNG của nơi mousedown và nơi mouseup (luật UI Events). Một test chỉ dispatch `click`
 * thẳng vào nút là một test nói dối: nó không bao giờ thấy được cú click bị nuốt.
 *
 * jsdom không tự làm phần capture-retarget ấy, nên ở đây tự cài `setPointerCapture` có SỔ GHI
 * (`nhatKyCapture`) và chuỗi `bamTrai`/`chuotPhai`/`keoTha` mô phỏng đúng luật trên. Gate nào cần
 * DOM thì import file này TRƯỚC, gọi `moMoiTruong()` TRƯỚC KHI import React/component — import
 * tĩnh bị hoist nên các gate phải dùng `await import(...)` sau khi môi trường đã dựng.
 */

import { JSDOM } from 'jsdom';

export interface MoiTruong {
  dom: JSDOM;
  /** window của jsdom — kiểu `any` có chủ ý: gate cần với vào các constructor sự kiện. */
  win: any;
}

/** Sổ pointer capture: pointerId → phần tử đang giữ. */
const dangGiu = new Map<number, Element>();
/** Mọi cú `setPointerCapture` từ lần `xoaNhatKyCapture()` gần nhất — gate soi để bắt kẻ nuốt click. */
export const nhatKyCapture: Element[] = [];

export function xoaNhatKyCapture(): void {
  dangGiu.clear();
  nhatKyCapture.length = 0;
}

export function aiDangGiuCapture(pointerId = 1): Element | null {
  return dangGiu.get(pointerId) ?? null;
}

export function moMoiTruong(): MoiTruong {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
  });
  const win: any = dom.window;
  const g: any = globalThis;

  // React DOM đọc các global này lúc import — phải có mặt TRƯỚC `await import('react-dom/client')`.
  const ganGlobal = (ten: string, giaTri: unknown) => {
    try {
      g[ten] = giaTri;
    } catch {
      Object.defineProperty(g, ten, { value: giaTri, configurable: true, writable: true });
    }
  };
  ganGlobal('window', win);
  ganGlobal('document', win.document);
  for (const ten of [
    'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLDivElement', 'HTMLCanvasElement',
    // `Image`: vòng vẽ overlay của VideoPlayer gọi `new Image()` TRẦN — không có global này thì
    // gate nào chạm tới nhánh ảnh sẽ sập bằng ReferenceError chứ không phải bằng một phép thử đỏ.
    'HTMLVideoElement', 'HTMLMediaElement', 'HTMLImageElement', 'Image', 'SVGElement', 'Element', 'Node', 'Event', 'EventTarget',
    'HTMLTextAreaElement', 'MouseEvent', 'KeyboardEvent', 'FocusEvent', 'InputEvent', 'CustomEvent', 'UIEvent', 'DOMRect',
    'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage',
    'sessionStorage', 'CSS', 'DocumentFragment', 'Text', 'MutationObserver',
  ]) {
    if (win[ten] !== undefined) ganGlobal(ten, win[ten]);
  }
  // Node ≥ 21 tự có `navigator` (getter) — phải defineProperty đè, gán thường sẽ ném.
  Object.defineProperty(g, 'navigator', { value: win.navigator, configurable: true });

  // jsdom không có PointerEvent — React chỉ cần ĐÚNG TÊN sự kiện + các trường nó đọc.
  if (!win.PointerEvent) {
    win.PointerEvent = class PointerEvent extends win.MouseEvent {
      pointerId: number;
      pointerType: string;
      isPrimary: boolean;
      width = 1;
      height = 1;
      pressure = 0;
      constructor(type: string, init: any = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? 'mouse';
        this.isPrimary = init.isPrimary ?? true;
      }
    };
  }
  ganGlobal('PointerEvent', win.PointerEvent);

  // Pointer capture CÓ SỔ GHI — jsdom 30 có sẵn bản ném lỗi «InvalidPointerId», đè bằng bản
  // hạch toán được để chuỗi bamTrai/keoTha mô phỏng đúng luật retarget của trình duyệt.
  win.Element.prototype.setPointerCapture = function (this: Element, pointerId: number) {
    dangGiu.set(pointerId, this);
    nhatKyCapture.push(this);
  };
  win.Element.prototype.releasePointerCapture = function (this: Element, pointerId: number) {
    if (dangGiu.get(pointerId) === this) dangGiu.delete(pointerId);
  };
  win.Element.prototype.hasPointerCapture = function (this: Element, pointerId: number) {
    return dangGiu.get(pointerId) === this;
  };

  // Canvas: jsdom không có 2D context (và in lỗi ồn ào nếu bị gọi) — thumbnail service tự chịu null.
  win.HTMLCanvasElement.prototype.getContext = () => null;

  if (!win.ResizeObserver) {
    win.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  ganGlobal('ResizeObserver', win.ResizeObserver);
  if (!win.matchMedia) {
    win.matchMedia = (query: string) => ({
      matches: false, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
      dispatchEvent: () => false,
    });
  }
  ganGlobal('matchMedia', win.matchMedia);

  // Cho `act()` của React 19 chạy không cằn nhằn.
  g.IS_REACT_ACT_ENVIRONMENT = true;

  return { dom, win };
}

interface ChiTietBam {
  button?: number;
  buttons?: number;
  pointerId?: number;
  clientX?: number;
  clientY?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

function suKien(win: any, type: string, init: ChiTietBam & { detail?: number }): Event {
  const Ctor = type.startsWith('pointer') || type === 'gotpointercapture' || type === 'lostpointercapture'
    ? win.PointerEvent
    : win.MouseEvent;
  return new Ctor(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: win,
    pointerId: 1,
    ...init,
  });
}

/** Tổ tiên chung gần nhất (bao gồm chính nó) — đúng phần tử mà luật UI Events cho `click` nổ. */
export function toTienChung(a: Element, b: Element): Element {
  let cha: Element | null = a;
  while (cha && !cha.contains(b)) cha = cha.parentElement;
  return cha ?? a.ownerDocument.documentElement;
}

/**
 * MỘT CÚ CLICK TRÁI NHƯ TRÌNH DUYỆT THẬT, kể cả luật pointer capture:
 * pointerdown tại `el` → (nếu có ai chụp capture trong lúc đó) pointerup/mouseup dời về phần tử
 * ấy và `click` nổ ở tổ tiên chung → không thì cả chuỗi nổ tại `el`.
 * Trả về nơi `click` thật sự nổ, để gate in ra được «click rơi vào đâu» khi ĐỎ.
 */
export function bamTrai(win: any, el: Element, chiTiet: ChiTietBam = {}): { clickNoO: Element } {
  const goc: ChiTietBam = { button: 0, buttons: 1, pointerId: 1, ...chiTiet };
  el.dispatchEvent(suKien(win, 'pointerdown', goc));
  const keGiu = aiDangGiuCapture(goc.pointerId);
  // mousedown tương thích nổ ngay sau pointerdown, vẫn tại target gốc.
  el.dispatchEvent(suKien(win, 'mousedown', goc));
  const noiTha = keGiu && keGiu !== el ? keGiu : el;
  noiTha.dispatchEvent(suKien(win, 'pointerup', { ...goc, buttons: 0 }));
  // Trình duyệt tự nhả capture sau pointerup.
  if (keGiu) dangGiu.delete(goc.pointerId ?? 1);
  noiTha.dispatchEvent(suKien(win, 'mouseup', { ...goc, buttons: 0 }));
  const clickNoO = noiTha === el ? el : toTienChung(el, noiTha);
  clickNoO.dispatchEvent(suKien(win, 'click', { ...goc, buttons: 0, detail: 1 }));
  return { clickNoO };
}

/** Chuỗi CHUỘT PHẢI thật: pointerdown(2) → mousedown(2) → contextmenu → pointerup → mouseup. */
export function chuotPhai(win: any, el: Element, chiTiet: ChiTietBam = {}): void {
  const goc: ChiTietBam = { button: 2, buttons: 2, pointerId: 1, ...chiTiet };
  el.dispatchEvent(suKien(win, 'pointerdown', goc));
  el.dispatchEvent(suKien(win, 'mousedown', goc));
  el.dispatchEvent(suKien(win, 'contextmenu', goc));
  el.dispatchEvent(suKien(win, 'pointerup', { ...goc, buttons: 0 }));
  el.dispatchEvent(suKien(win, 'mouseup', { ...goc, buttons: 0 }));
}

/**
 * KÉO-THẢ ngang: pointerdown tại `el`, một chuỗi pointermove tới `denClientX`, rồi pointerup.
 * move/up gửi vào phần tử đang giữ capture nếu có (đúng hành vi trình duyệt sau setPointerCapture),
 * không thì gửi vào chính `el`.
 */
export function keoTha(
  win: any,
  el: Element,
  tuClientX: number,
  denClientX: number,
  buoc = 4,
  // Hàng Y của cả cú kéo (mặc định 0 — các gate cũ kéo trên timeline không cần). Gate stage
  // (M3) cần nó vì hit-test overlay là 2 chiều: Y=0 thì trượt hết mọi overlay.
  clientY = 0,
  // Phím bổ trợ giữ suốt cú kéo (FC-12: Shift = neo tâm khi kéo tay nắm).
  chiTiet: Pick<ChiTietBam, 'shiftKey' | 'ctrlKey' | 'metaKey'> = {},
): void {
  const goc: ChiTietBam = { button: 0, buttons: 1, pointerId: 1, clientX: tuClientX, clientY, ...chiTiet };
  el.dispatchEvent(suKien(win, 'pointerdown', goc));
  el.dispatchEvent(suKien(win, 'mousedown', goc));
  const muc = () => aiDangGiuCapture(1) ?? el;
  const daX = denClientX - tuClientX;
  for (let i = 1; i <= buoc; i++) {
    const x = tuClientX + (daX * i) / buoc;
    muc().dispatchEvent(suKien(win, 'pointermove', { ...goc, clientX: x }));
  }
  const cuoi = muc();
  cuoi.dispatchEvent(suKien(win, 'pointerup', { ...goc, clientX: denClientX, buttons: 0 }));
  dangGiu.delete(1);
  cuoi.dispatchEvent(suKien(win, 'mouseup', { ...goc, clientX: denClientX, buttons: 0 }));
}

/**
 * Gõ giá trị vào một input/textarea do React kiểm soát: setter GỐC của prototype (React ghi đè
 * setter trên instance để theo dõi, gán thẳng `.value` sẽ bị nó nuốt) + sự kiện `input` nổi bọt.
 * Textarea có prototype riêng (HTMLTextAreaElement) — chọn theo tagName, không thì setter của
 * input gọi lên textarea là no-op và gate báo «gõ không ăn» oan.
 */
export function goInput(win: any, input: HTMLInputElement | HTMLTextAreaElement, giaTri: string): void {
  const proto = input.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(input, giaTri);
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
}

/**
 * NHÁY ĐÚP như trình duyệt thật: hai cú bamTrai (detail 1 rồi 2) rồi `dblclick` (detail 2).
 * Trả về `mousedownBiChan`: mousedown THỨ HAI có bị preventDefault không — vì chính cú mousedown
 * thứ hai là lúc trình duyệt bắt đầu BÔI CHỌN CHỮ (select-all cả stage trong bug M3); handler
 * không chặn nó thì jsdom không thấy gì nhưng Chromium bôi xanh cả khung. Gate soi cờ này thay
 * cho Selection API mà jsdom không mô phỏng theo chuột.
 */
export function nhayDup(
  win: any,
  el: Element,
  chiTiet: ChiTietBam = {},
): { clickNoO: Element; mousedownBiChan: boolean } {
  const goc: ChiTietBam = { button: 0, buttons: 1, pointerId: 1, ...chiTiet };
  bamTrai(win, el, goc);
  el.dispatchEvent(suKien(win, 'pointerdown', goc));
  const md = suKien(win, 'mousedown', { ...goc, detail: 2 });
  const mousedownBiChan = !el.dispatchEvent(md);
  const keGiu = aiDangGiuCapture(goc.pointerId);
  const noiTha = keGiu && keGiu !== el ? keGiu : el;
  noiTha.dispatchEvent(suKien(win, 'pointerup', { ...goc, buttons: 0 }));
  if (keGiu) dangGiu.delete(goc.pointerId ?? 1);
  noiTha.dispatchEvent(suKien(win, 'mouseup', { ...goc, buttons: 0 }));
  const clickNoO = noiTha === el ? el : toTienChung(el, noiTha);
  clickNoO.dispatchEvent(suKien(win, 'click', { ...goc, buttons: 0, detail: 2 }));
  clickNoO.dispatchEvent(suKien(win, 'dblclick', { ...goc, buttons: 0, detail: 2 }));
  return { clickNoO, mousedownBiChan };
}

/** Gõ MỘT phím (vd Enter) — keydown + keyup, đủ cho các handler onKeyDown của app. */
export function goPhim(win: any, el: Element, key: string): void {
  el.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  el.dispatchEvent(new win.KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
}
