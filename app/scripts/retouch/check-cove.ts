/**
 * GATE «CỌ KHÔNG GIẬT Ở RÌA ẢNH» — `npm run check:retouch:cove` (04/09).
 *
 * ==========================================================================================
 * LỖI ĐẠI CA BÁO (lần thứ HAI)
 * ==========================================================================================
 * «Khi đang dùng brush mà để gần phần rìa canvas chứa ảnh, nó bị giật lung tung, và chuột cũng
 * bị nhảy vị trí. Check lại toàn bộ những chỗ có brush trong các tab Retouch · Reshape ·
 * Background · Design.»
 *
 * Đo lại bằng jsdom thì «giật ở rìa» là BỐN lỗi trên cùng một đường — đường đổi toạ độ con trỏ.
 * Bốn nguyên nhân R1–R4 chép trong khối ghi chú đầu `src/components/canvas/useNetVe.ts`; gate
 * này canh ba cái đo được bằng số:
 *
 *   R1+R2  NEO NỘI SUY LÀ ĐIỂM ĐÃ KẸP + trần nội suy chia đều quãng ⇒ đi ra ngoài rìa rồi quay
 *          vào là nét «bắn ngang qua ảnh»: hai chấm liền kề cách nhau cả trăm pixel.
 *   R3     HAI HỘP TOẠ ĐỘ cho một cú kéo (nét dùng hộp chụp lúc bấm, vòng cọ đo lại mỗi cú move)
 *          ⇒ bố cục nhúc nhích giữa nét là vòng cọ rời khỏi chỗ nét đang mọc.
 *   R4     VÒNG CỌ TẮT khi con trỏ rời phần tử ⇒ rà tới rìa là con trỏ biến mất/đứng hình.
 *   R5     HÌNH HỌC ĐÓNG BĂNG MỘT NỬA (thêm 04/09 TỐI, sau khi Đại ca báo lần thứ hai: bốn
 *          nguyên nhân trên đã sửa mà cọ VẪN giật) ⇒ `Viewer.geometry` tính lại
 *          `left/top/drawW/drawH` giữa nét ⇒ ảnh dịch dưới tay. §B bên dưới canh nó.
 *   R6     HAI ĐƠN VỊ PIXEL cho một khung xem. `CV-10` (05/09) đóng vế LỚP PHỦ; vế KHUNG XEM
 *          từng hở — hình học của `Viewer` là px BỐ CỤC còn con trỏ là
 *          px CLIENT, nên ở `--ui-zoom` ≠ 1 thì Cmd+cuộn không neo được điểm dưới con trỏ, kéo
 *          pan chậm hơn tay 20 %, thả ảnh rơi lệch. §D bên dưới canh cả ba.
 *
 * ==========================================================================================
 * BA LỖ MÙ CỦA BẢN TRƯỚC, VÀ CHỖ VÁ — 04/09 tối
 * ==========================================================================================
 * Gate này từng XANH trong khi lỗi còn nguyên. Ba chỗ nó không nhìn tới, nay đều có mắt:
 *
 *   1 · `getCoalescedEvents` KHÔNG CÓ trong jsdom ⇒ nhánh mở gói của `useNetVe` chưa từng chạy
 *       một dòng. Nay có bản giả ở đầu file + phép `CV-09` mà bản «không mở gói» không qua nổi.
 *   2 · `Viewer` KHÔNG HỀ ĐƯỢC MOUNT ⇒ `left/top/drawW/drawH` là hằng số của gate, còn trong
 *       app chúng là kết quả một `useMemo` tự chạy lại. Nay có §B: `Viewer` thật + lớp phủ thật.
 *   3 · Hộp bố cục là một hằng số phẳng ⇒ không đo được câu hỏi thật («khung ảnh có nhúc nhích
 *       không»). Nay `theoStyle` cho hộp đọc theo `style` mà `Viewer` bơm vào lớp phủ.
 *
 * EVIDENCE THAT §B IS NOT EMPTY (run on a separate worktree with the code BEFORE the fix):
 *   ✗ CV-06 — khung ảnh xê dịch 133,33 px giữa nét (100,50 800×600 → 116,67·50 666,7×500)
 *   ✗ CV-07 — nét lệch 60,00 px so với hệ toạ độ lúc bấm
 * Trên mã đã sửa cả hai về 0,00 px.
 *
 * ==========================================================================================
 * BỐN LỚP PHỦ, MỘT BỘ PHÉP — VÌ SAO (§A)
 * ==========================================================================================
 * Lần trước sửa một chỗ và quên ba chỗ. Nên bộ phép ở đây chạy BỐN LẦN, trên bốn component
 * THẬT (không phải bản dựng lại):
 *
 *   Chỉnh chân dung  `HealOverlay`     (cọ vá — `useBrushStroke`)
 *   Bóp mặt          `LiquifyOverlay`  (tay nắn — `useLiquifyStroke`)
 *   Chỉnh nền        `MaskOverlay`     (cọ mặt nạ — `useBrushStroke`)
 *   Thiết kế         `PaintSurface`    (bút vẽ của `DesignOverlay`)
 *
 * ==========================================================================================
 * ĐỐI CHỨNG ÂM — VÌ SAO GATE NÀY KHÔNG PHẢI MỘT PHÉP THỬ RỖNG
 * ==========================================================================================
 * `CV-00` chạy lại NGUYÊN THUẬT TOÁN CŨ (chép từ `useBrushStroke.append` bản trước 04/09) trên
 * đúng chuỗi con trỏ mà `CV-01` dùng, và ĐÒI nó phải HỎNG. Nếu một ngày ai đó nới ngưỡng cho
 * gate xanh dễ hơn thì `CV-00` đỏ ngay — nó chứng minh chuỗi con trỏ này THẬT SỰ bắt được lỗi.
 *
 * jsdom KHÔNG CÓ LAYOUT: `getBoundingClientRect()` trả toàn số 0. Gate tự khai một hộp
 * (`HOP`) cho mọi phần tử và DỜI hộp ấy giữa nét ở `CV-02` — đó chính là «bố cục đổi giữa lúc
 * kéo» mà R3 nói tới, mô phỏng được chính xác vì mọi lớp phủ đều chỉ biết bố cục qua hàm này.
 *
 * Chạy qua run-vite (component kéo theo store + i18n + token):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-cove.ts
 */
import { aiDangGiuCapture, moMoiTruong, xoaNhatKyCapture } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
g.localStorage = g.window.localStorage;

/* ── HỘP BỐ CỤC GIẢ ─────────────────────────────────────────────────────────────────────────
   Khung ảnh 800×600 đặt tại (100, 50) trên màn. Mọi phần tử trả về cùng một hộp — §A chỉ có
   MỘT lớp phủ trên cây mỗi lần chạy, nên không cần phân biệt. `HOP` là biến ĐỔI ĐƯỢC: `CV-02`
   dời nó giữa nét để giả lập panel co giãn / thanh cuộn hiện ra.

   `theoStyle` (bật ở §B) làm hộp ĐỌC THEO `style` của chính phần tử — `left/top/width/height`
   mà `Viewer` bơm vào lớp phủ. Chỉ khi ấy mới đo được câu hỏi thật của Đại ca: «khung ảnh có
   nhúc nhích dưới tay đang vẽ không». Ở §A thì không: ở đó không có `Viewer` để bơm số. */
const W = 800;
const H = 600;
const HOP = { left: 100, top: 50 };
let theoStyle = false;

/* ── THANG GIAO DIỆN (`zoom: var(--ui-zoom)` trên `:root`) — xem CV-10 ───────────────────────
   `index.css` phóng CẢ APP bằng CSS `zoom`, và Đại ca chạy ở 0,8–0,9. Dưới `zoom`,
   `getBoundingClientRect()` và `clientX/clientY` nói px CLIENT (ĐÃ nhân thang), còn mọi con số
   BÊN TRONG `<svg>` (`cx`, `cy`, `width`, `left/top` của style) là px BỐ CỤC (CHƯA nhân).

   SỐ ĐO THẬT, trình duyệt thật, 05/09, localhost:5174, tab Thiết kế, `--ui-zoom` 0,8:
       `<svg>` khai 544 × 680 px bố cục  →  hộp client 435,2 × 544 tại (224 · 76,8)
   Nên hộp giả ở đây NHÂN cả bốn số với `thang`, đúng như trình duyệt làm. Mặc định 1 ⇒ mọi phép
   thử cũ không đổi một chữ số. */
let thang = 1;
win.Element.prototype.getBoundingClientRect = function (this: any) {
  let left = HOP.left;
  let top = HOP.top;
  let width = W;
  let height = H;
  if (theoStyle) {
    const st = this.style;
    left += Number.parseFloat(st?.left || '0') || 0;
    top += Number.parseFloat(st?.top || '0') || 0;
    width = Number.parseFloat(st?.width || '') || W;
    height = Number.parseFloat(st?.height || '') || H;
  }
  left *= thang;
  top *= thang;
  width *= thang;
  height *= thang;
  return {
    left, top, right: left + width, bottom: top + height,
    width, height, x: left, y: top, toJSON: () => ({}),
  };
};

/* ── KHỔ TỜ GIẤY (`contentRef.clientWidth/Height`) ───────────────────────────────────────────
   jsdom trả 0 cho mọi `clientWidth`, và `Viewer.geometry` thoát sớm khi `box.w <= 0` — tức là
   KHÔNG có lớp phủ nào được gắn và §B sẽ thành một phép thử rỗng. Hai getter này là toàn bộ
   phần "bố cục" mà `Viewer` cần, và `TO_GIAY` đổi được để §B co panel lại GIỮA một nét. */
const TO_GIAY = { w: 800, h: 600 };
for (const ten of ['clientWidth', 'clientHeight'] as const) {
  Object.defineProperty(win.Element.prototype, ten, {
    configurable: true,
    get(): number {
      return ten === 'clientWidth' ? TO_GIAY.w : TO_GIAY.h;
    },
  });
}

/* ── RESIZEOBSERVER CÓ DÂY GIẬT ──────────────────────────────────────────────────────────────
   Bản trong `dom-that.ts` là lớp rỗng — đúng cho gate không quan tâm bố cục, nhưng ở đây nó
   khoá mất chính đường gây lỗi: `Viewer` chỉ biết tờ giấy đổi cỡ QUA observer này. `giatDay` là
   dây giật, §B kéo nó giữa nét để giả lập panel co giãn.

   Giật dây là bắn cho MỌI observer đang sống, không riêng cái của `Viewer`: `DesignOverlay`
   cũng dựng một observer (đo lớp chữ) và nó nằm trên cùng cây. Bản tin mang cả `target` lẫn
   `contentRect` nên bên nào đọc trường của bên ấy — bên kia bỏ qua vì `data-measure-id` vắng. */
const moiQuanSat = new Set<(ds: any[]) => void>();
win.ResizeObserver = class ResizeObserverGiat {
  private cb: (ds: any[]) => void;
  constructor(cb: any) { this.cb = cb; moiQuanSat.add(cb); }
  observe() {}
  unobserve() {}
  disconnect() { moiQuanSat.delete(this.cb); }
};
(globalThis as any).ResizeObserver = win.ResizeObserver;

/** Giật dây: báo cho mọi observer rằng tờ giấy nay rộng `w` × cao `h`. */
function giatDay(w: number, h: number): void {
  const tin = [{ target: win.document.body, contentRect: { width: w, height: h } }];
  for (const cb of [...moiQuanSat]) cb(tin);
}

/* ── GÓI SỰ KIỆN ĐÃ GỘP ──────────────────────────────────────────────────────────────────────
   jsdom KHÔNG có `getCoalescedEvents`, nên nhánh mở gói của `useNetVe` (nơi mọi mẫu phần cứng
   của một cú kéo nhanh đi qua) chưa từng chạy một dòng nào trong gate — đúng lỗ hổng mũi điều
   tra 04/09 tối chỉ ra. Bản giả này trả về mảng gắn ở `__goi` nếu có, không thì chính nó; đủ
   đúng vì `winMove` chỉ đọc `clientX`/`clientY`/`timeStamp` của từng mẫu. */
win.PointerEvent.prototype.getCoalescedEvents = function (this: any) {
  return this.__goi ?? [this];
};

const loi: string[] = [];
const bao = (ma: string, dat: boolean, chiTiet: string) => {
  console.log(`${dat ? '  ✓' : '  ✗'} ${ma} — ${chiTiet}`);
  if (!dat) loi.push(`${ma}: ${chiTiet}`);
};

/* ── CHUỖI CON TRỎ DÙNG CHUNG ───────────────────────────────────────────────────────────────
   Kéo từ GIỮA ảnh sang trái, VƯỢT mép trái 260 px, đi dọc lên trên 300 px ở NGOÀI ảnh, rồi
   quay vào. Đây đúng thao tác Đại ca tả: «để cọ gần phần rìa canvas». Bước 24 px là bước tay
   thật của trackpad ở 120 Hz. */
type Diem = { x: number; y: number };
function chanDiRia(): { ra: Diem[]; ngoai: Diem[]; vao: Diem[] } {
  const ra: Diem[] = [];
  const ngoai: Diem[] = [];
  const vao: Diem[] = [];
  for (let x = 400; x >= -260; x -= 24) ra.push({ x, y: 300 });   // ra khỏi mép TRÁI
  for (let y = 300; y >= -12; y -= 24) ngoai.push({ x: -260, y }); // đi dọc NGOÀI ảnh
  for (let x = -260; x <= 220; x += 24) vao.push({ x, y: 0 });     // quay VÀO, mép TRÊN
  return { ra, ngoai, vao };
}
function duongDiRia(): Diem[] {
  const { ra, ngoai, vao } = chanDiRia();
  return [...ra, ...ngoai, ...vao];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CV-00 · ĐỐI CHỨNG ÂM — thuật toán CŨ phải HỎNG trên chính chuỗi này
   ══════════════════════════════════════════════════════════════════════════════════════════ */
function thuatToanCu(gapPx: number): number[] {
  /* Chép nguyên `useBrushStroke.append` bản trước 04/09: neo là chấm ĐÃ KẸP, và nội suy chia
     đều quãng cho `n = min(64, dist/gap)`. */
  const d: number[] = [];
  const push = (qx: number, qy: number) => {
    d.push(Math.min(1, Math.max(0, qx / W)), Math.min(1, Math.max(0, qy / H)));
  };
  for (const p of duongDiRia()) {
    if (d.length >= 2) {
      const lx = d[d.length - 2] * W;
      const ly = d[d.length - 1] * H;
      const dist = Math.hypot(p.x - lx, p.y - ly);
      if (dist < gapPx) continue;
      const n = Math.min(64, Math.floor(dist / gapPx));
      for (let k = 1; k <= n; k += 1) push(lx + ((p.x - lx) * k) / n, ly + ((p.y - ly) * k) / n);
    } else {
      push(p.x, p.y);
    }
  }
  return d;
}

function buocLonNhat(pts: number[]): number {
  let max = 0;
  for (let i = 2; i + 1 < pts.length; i += 2) {
    max = Math.max(max, Math.hypot((pts[i] - pts[i - 2]) * W, (pts[i + 1] - pts[i - 1]) * H));
  }
  return max;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỘ PHÉP CHO MỘT LỚP PHỦ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface CaThu {
  ten: string;
  /** Dựng cây, trả về `<svg>` của lớp phủ và hàm đọc nét đã chốt (cặp x,y tỉ lệ 0..1). */
  dung: (root: any) => Promise<{ svg: Element; docNet: () => number[]; gapPx: number }>;
}

async function chay(ca: CaThu, createRoot: any, act: any) {
  console.log(`\n── ${ca.ten} ─────────────────────────────────────────────`);
  const { chieuVaoKhung } = await import('../../src/components/canvas/useNetVe');
  const { dangVeNet, datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');
  void chieuVaoKhung;
  datLaiKhoaKhungXem();
  HOP.left = 100;
  HOP.top = 50;
  xoaNhatKyCapture();

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const { svg, docNet, gapPx } = await ca.dung(root);

  const suKien = (type: string, x: number, y: number, them: any = {}) => {
    const e = new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win,
      pointerId: 1, button: type === 'pointerup' ? 0 : 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: HOP.left + x, clientY: HOP.top + y, ...them,
    });
    return e;
  };
  const dat = (el: Element, type: string, x: number, y: number, them: any = {}) => {
    el.dispatchEvent(suKien(type, x, y, them));
  };

  /* ── CV-03 · CAPTURE: pointerdown phải chiếm con trỏ ─────────────────────────────────── */
  await act(async () => { dat(svg, 'pointerdown', 400, 300); });
  bao('CV-03', aiDangGiuCapture(1) === svg,
    `pointerdown gọi setPointerCapture trên chính lớp phủ (đang giữ: ${aiDangGiuCapture(1) ? 'có' : 'KHÔNG'})`);

  /* ── CV-05 · KHOÁ KHUNG XEM trong lúc vẽ ────────────────────────────────────────────── */
  bao('CV-05a', dangVeNet() === true, 'đang vẽ ⇒ Viewer bị khoá zoom/pan');

  /* ── CV-01 · KÉO RA NGOÀI RÌA RỒI QUAY VÀO ──────────────────────────────────────────── */
  const { ra, ngoai, vao } = chanDiRia();
  /* Gửi vào `document.body` — NGOÀI lớp phủ. Nhận được move ở đây là bằng chứng đường con trỏ
     không phụ thuộc vào việc con trỏ còn nằm trên phần tử hay không (R4/nghi can #1). */
  const di = async (ds: Array<{ x: number; y: number }>, tu = 0) => {
    for (let i = tu; i < ds.length; i += 1) {
      const p = ds[i];
      await act(async () => { dat(win.document.body, 'pointermove', p.x, p.y); });
    }
  };
  await di(ra, 1);

  /* ── CV-04 · VÒNG CỌ KHÔNG TẮT khi rời phần tử giữa nét ─────────────────────────────────
     Trình duyệt bắn `pointerleave` ngay lúc con trỏ vượt mép — đúng chỗ Đại ca tả «chuột nhảy
     vị trí». Kiểm NGAY tại đây (giữa chặng ngoài rìa) chứ không sau khi đã quay vào: nét phải
     chạy tiếp qua cú `pointerleave` ấy chứ không phải hồi lại sau. */
  await act(async () => { dat(svg, 'pointerleave', -260, 300); });
  await di(ngoai);
  const conVongCo = svg.querySelectorAll('circle, line').length > 0;
  bao('CV-04', conVongCo, 'rời phần tử giữa nét: vòng cọ/con trỏ vẫn còn trên lớp phủ (R4)');

  await di(vao);
  await act(async () => { dat(win.document.body, 'pointerup', 220, 0); });
  bao('CV-05b', dangVeNet() === false, 'nhả tay ⇒ Viewer được trả lại zoom/pan');

  const net = docNet();
  bao('CV-01a', net.length >= 8, `nét chốt được ${net.length / 2} chấm`);

  let raNgoaiBien = 0;
  for (let i = 0; i + 1 < net.length; i += 2) {
    if (net[i] < -1e-9 || net[i] > 1 + 1e-9 || net[i + 1] < -1e-9 || net[i + 1] > 1 + 1e-9) raNgoaiBien += 1;
  }
  bao('CV-01b', raNgoaiBien === 0, `chấm nằm ngoài biên ảnh: ${raNgoaiBien} (phải là 0)`);

  /* Ngưỡng = bước rải + 1 px dung sai làm tròn (toạ độ lưu ở 1e-4 của cạnh ⇒ ≤ 0,08 px). Phép
     chiếu lên hình chữ nhật KHÔNG làm hai điểm xa nhau thêm, nên bước sau khi chiếu ≤ bước rải. */
  const nguong = gapPx + 1;
  const buoc = buocLonNhat(net);
  bao('CV-01c', buoc <= nguong,
    `bước lớn nhất giữa hai chấm liền kề = ${buoc.toFixed(1)} px (ngưỡng ${nguong.toFixed(1)} px)`);

  /* ── CV-02 · BỐ CỤC DỊCH 20 PX GIỮA NÉT ⇒ toạ độ KHÔNG dịch theo ──────────────────────
     Nét NẰM NGANG ở y = 300 (hệ khung ảnh lúc bấm xuống), kéo từ x = 400 về x = 160. Giữa
     chừng, hộp của lớp phủ dời (+20, +20) — panel co lại, thanh cuộn hiện ra, khung ảnh tự căn
     giữa lại. Con trỏ ĐỨNG NGUYÊN trên MÀN HÌNH ở mỗi mốc (nên toạ độ gửi đi phải trừ lại 20).
     Lớp phủ nào đo lại `getBoundingClientRect()` giữa nét sẽ ghi các chấm sau đó ở y = 280 —
     lệch đúng 20 px, và đó chính là «chuột nhảy vị trí». */
  await act(async () => { dat(svg, 'pointerdown', 400, 300); });
  await act(async () => { dat(win.document.body, 'pointermove', 340, 300); });
  await act(async () => { dat(win.document.body, 'pointermove', 280, 300); });
  HOP.left += 20;
  HOP.top += 20;
  await act(async () => { dat(win.document.body, 'pointermove', 220 - 20, 300 - 20); });
  await act(async () => { dat(win.document.body, 'pointermove', 160 - 20, 300 - 20); });
  await act(async () => { dat(win.document.body, 'pointerup', 160 - 20, 300 - 20); });
  const sau = docNet();
  let lech = 0;
  for (let i = 0; i + 1 < sau.length; i += 2) lech = Math.max(lech, Math.abs(sau[i + 1] * H - 300));
  bao('CV-02', sau.length >= 4 && lech < 1.5,
    `bố cục dời 20 px giữa nét: chấm lệch tối đa ${lech.toFixed(2)} px so với hệ toạ độ lúc bấm (${sau.length / 2} chấm) (R3)`);

  /* ── CV-09 · MỞ GÓI `getCoalescedEvents` ────────────────────────────────────────────────
     Chuột/bút báo 500–1000 Hz, trình duyệt gộp còn MỘT sự kiện mỗi khung hình và cất các mẫu
     thật trong gói. jsdom không có API này nên nhánh mở gói (`useNetVe.winMove`) chưa từng chạy
     trong gate — nay có bản giả ở đầu file.

     Gói hình RĂNG CƯA, và mẫu CUỐI trùng đúng vị trí neo: không mở gói thì quãng đường đo được
     bằng 0 ⇒ nét chỉ có mỗi chấm đặt tay xuống. Mở gói thì cùng một sự kiện ấy cho ra 400 px
     đường đi. Một phép thử mà bản «không mở gói» KHÔNG THỂ đi qua. */
  const goi = [
    { clientX: HOP.left + 400, clientY: HOP.top + 200, timeStamp: 10 },
    { clientX: HOP.left + 400, clientY: HOP.top + 300, timeStamp: 20 },
    { clientX: HOP.left + 400, clientY: HOP.top + 200, timeStamp: 30 },
    { clientX: HOP.left + 400, clientY: HOP.top + 300, timeStamp: 40 },
  ];
  await act(async () => { dat(svg, 'pointerdown', 400, 300); });
  await act(async () => {
    const e = suKien('pointermove', 400, 300);
    (e as any).__goi = goi;
    win.document.body.dispatchEvent(e);
  });
  await act(async () => { dat(win.document.body, 'pointerup', 400, 300); });
  const goiNet = docNet();
  bao('CV-09', goiNet.length >= 8,
    `một sự kiện mang gói 4 mẫu răng cưa ⇒ nét nhận ${goiNet.length} số (không mở gói thì chỉ có chấm đầu)`);

  /* ══ CV-10 · THANG GIAO DIỆN — TÂM VÒNG CỌ PHẢI NẰM ĐÚNG DƯỚI CON TRỎ ════════════════════
     LỖI ĐẠI CA BÁO LẦN THỨ BA (05/09), nguyên văn: «giữ chuột và vẽ out ra ngoài thì vòng cọ
     VẪN CÒN nhưng LỆCH TOẠ ĐỘ với chuột, nó hiện cả vòng tròn brush VÀ cả chuột, chuột bị lệch
     XUỐNG DƯỚI» — trong ảnh gửi kèm, khoảng lệch chừng 100–110 px.

     Đây KHÔNG phải R3/R5 (hộp cũ giữa nét): hộp vẫn đúng, chỉ SAI ĐƠN VỊ. `xThat = clientX −
     hop.left` là px CLIENT, còn `cx` của vòng cọ là px BỐ CỤC — dưới `zoom` 0,8 hai thang ấy
     lệch nhau đúng 25 %, và khoảng lệch LỚN DẦN theo khoảng cách tới góc trái-trên của ảnh.
     Vì `cursor: none` giấu mũi tên trong lòng ảnh nên người vẽ không thấy gì cả; ra khỏi mép
     là mũi tên hệ thống hiện lại và cái lệch lộ ra — đúng chữ của Đại ca.

     ĐO THẬT 05/09 (Chrome, localhost:5174, tab Thiết kế, `--ui-zoom` 0,8, khung ảnh 544×680
     px bố cục tại client (224 · 76,8)), MÃ TRƯỚC KHI SỬA:
         clientY  97 → tâm vòng cọ vẽ ra ở y  93,0   lệch   −4,0 px
         clientY 277 → tâm vòng cọ vẽ ra ở y 237,0   lệch  −40,0 px
         clientY 619 (sát mép dưới) →       y 473,6*  lệch −108,4 px   ← đúng con số Đại ca tả
         clientY 681 (ngoài mép 60 px) →    y 523,2*  lệch −120,8 px
     (*) hai dòng cuối đo trên `<svg>` dựng lại kiểu `left/top` của `MaskOverlay` trong CÙNG
     trang ấy: RA ĐÚNG TỪNG SỐ như mặt vẽ `inset-0` của Design ⇒ hai kiểu lớp phủ có CÙNG hình
     học, `inset-0` KHÔNG phải thủ phạm. Vì thế phép này chạy cho cả bốn lớp phủ như nhau.

     Phép thử hỏi đúng một câu, bằng px MÀN HÌNH: tâm vòng cọ vẽ ra có trùng `clientX/clientY`
     của sự kiện không (≤ 1 px) — cả lúc RÊ (chưa bấm) lẫn lúc ĐANG KÉO RA NGOÀI mép ảnh. */
  thang = 0.8;
  const datC = (el: Element, type: string, cx: number, cy: number) => {
    el.dispatchEvent(new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win,
      pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: cx, clientY: cy,
    }));
  };
  /* Tâm vòng cọ ĐỌC TỪ DOM: `<g>` con TRỰC TIẾP đầu tiên của `<svg>` có `<circle>` — cả bốn lớp
     phủ đều vẽ con trỏ bằng `BrushCursor`/bản chép của nó ở đó, còn nội dung nét thì nằm trong
     `<svg>` lồng của `KhungCatNet` nên không lẫn được. */
  const tamVongCo = (): { cx: number; cy: number } | null => {
    for (const con of Array.from(svg.children) as Element[]) {
      if (con.tagName.toLowerCase() !== 'g') continue;
      const c = con.querySelector('circle');
      if (c) return { cx: Number(c.getAttribute('cx')), cy: Number(c.getAttribute('cy')) };
    }
    return null;
  };
  /* NHẢ MỘT KHUNG HÌNH TRƯỚC KHI ĐỌC DOM (08/09).
     Vòng cọ nay đi theo NHỊP MÀN HÌNH (`datConTroTheoNhip` trong `canvas/useNetVe.ts`: 100 cú
     `pointermove` giữa hai khung ⇒ 0 lượt render thay vì 100). Nên đọc `<circle>` ngay sau
     `dispatchEvent` là đọc TRƯỚC lượt sơn của khung ấy — một trạng thái mà trong trình duyệt
     không mắt nào nhìn thấy, vì rAF chạy TRƯỚC khi màn hình sơn. `rAF` của gate này là
     `setTimeout(…, 0)` còn `act()` chỉ vét microtask, nên phải nhường đúng một nhịp macrotask.
     ĐÂY LÀ SỬA MÁY ĐO CHO GIỐNG TRÌNH DUYỆT, KHÔNG PHẢI NỚI NGƯỠNG: dung sai vẫn nguyên 1 px,
     và cả bốn lớp phủ vẫn phải ra lệch 0,0 px như trước. */
  const nhaKhung = async () => {
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };
  const soVongCo = async (ma: string, xBoCuc: number, yBoCuc: number, dangKeo: boolean) => {
    const cx = (HOP.left + xBoCuc) * thang;
    const cy = (HOP.top + yBoCuc) * thang;
    await act(async () => { datC(dangKeo ? win.document.body : svg, 'pointermove', cx, cy); });
    await nhaKhung();
    const r = svg.getBoundingClientRect();
    const tam = tamVongCo();
    /* Tâm vẽ ra trên MÀN HÌNH = góc hộp (px client) + toạ độ trong SVG × thang. */
    const lx = tam ? r.left + tam.cx * thang - cx : Number.NaN;
    const ly = tam ? r.top + tam.cy * thang - cy : Number.NaN;
    bao(ma, tam !== null && Math.abs(lx) <= 1 && Math.abs(ly) <= 1,
      `--ui-zoom 0,8 · con trỏ ở (${xBoCuc}, ${yBoCuc}) px bố cục${dangKeo ? ' (ĐANG KÉO, ngoài mép ảnh)' : ' (rê, chưa bấm)'}`
      + `: tâm vòng cọ lệch (${lx.toFixed(1)}, ${ly.toFixed(1)}) px so với con trỏ`);
  };
  await soVongCo('CV-10a', 400, 560, false);
  await act(async () => { datC(svg, 'pointerdown', (HOP.left + 400) * thang, (HOP.top + 300) * thang); });
  await soVongCo('CV-10b', 400, 660, true);
  await act(async () => { datC(win.document.body, 'pointerup', (HOP.left + 400) * thang, (HOP.top + 660) * thang); });
  thang = 1;

  await act(async () => { root.unmount(); });
  host.remove();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   §B · CV-06/07/08 — `Viewer` THẬT, và bố cục đổi GIỮA MỘT NÉT
   ══════════════════════════════════════════════════════════════════════════════════════════
   §A ở trên gắn lớp phủ TRỰC TIẾP với `left/top/drawW/drawH` là hằng số của gate. Nhưng trong
   app KHÔNG ai truyền hằng số cho chúng: bốn số ấy đến từ `Viewer.geometry`, một `useMemo` tính
   lại mỗi khi tờ giấy đổi cỡ (ResizeObserver) hay khổ ảnh đổi (`natural`). Đó chính là đường
   Đại ca báo lần thứ hai — «kéo vẽ ra gần rìa thì con trỏ CỦA MÁY nhảy vị trí» — và §A mù hẳn
   với nó vì `Viewer` không hề được mount.

   Ở đây `Viewer` chạy thật, cùng `MaskOverlay` thật, rồi GIỮA một nét ta:
     · giật dây ResizeObserver: tờ giấy 800×600 → 700×500 (panel phải co ra / cửa sổ hẹp lại)
     · đổi khổ tài liệu: 800×600 → 640×480 (ảnh vừa nạp xong, đổi khổ canvas)
   Con trỏ ĐỨNG NGUYÊN trên màn hình suốt lúc ấy. Ba câu hỏi:
     CV-06  khung ảnh có nhúc nhích không (left/top/width/height của chính lớp phủ)
     CV-07  toạ độ nét có dịch theo không
     CV-08  nhấc tay rồi thì hình học có TAN BĂNG không — đóng băng mà quên mở là một lỗi khác,
            nặng hơn: khổ ảnh sai vĩnh viễn cho tới lượt render tình cờ tiếp theo.
   ══════════════════════════════════════════════════════════════════════════════════════════ */
async function chayViewerThat(React: any, createRoot: any, act: any) {
  console.log('\n── Viewer THẬT + Chỉnh nền · MaskOverlay ─────────────────────────────');
  const { datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');
  const { Viewer } = await import('../../src/components/Viewer');
  datLaiKhoaKhungXem();
  HOP.left = 100;
  HOP.top = 50;
  TO_GIAY.w = 800;
  TO_GIAY.h = 600;
  theoStyle = true;
  xoaNhatKyCapture();

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  let net: number[] = [];
  const ve = async (khoW: number, khoH: number) => {
    await act(async () => {
      root.render(React.createElement(Viewer, {
        canvas: { w: khoW, h: khoH, background: { type: 'white' } },
        maskGroup: 'sharpen',
        maskRadius: 0.05,
        maskErase: false,
        maskStrokes: [],
        onMaskStrokesChange: (next: any[]) => { net = next[next.length - 1]?.points ?? []; },
      }));
    });
  };
  await ve(800, 600);

  const svg = win.document.querySelector('svg[role="application"]') as any;
  if (!svg) {
    bao('CV-06', false, 'KHÔNG gắn được MaskOverlay dưới Viewer thật — phép thử §B rỗng');
    await act(async () => { root.unmount(); });
    host.remove();
    theoStyle = false;
    return;
  }

  const doHop = () => {
    const r = svg.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height };
  };
  const truoc = doHop();

  const dat = (el: Element, type: string, x: number, y: number) => {
    el.dispatchEvent(new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win,
      pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: HOP.left + x, clientY: HOP.top + y,
    }));
  };

  /* Nét NẰM NGANG ở y = 300 trong hệ khung ảnh lúc bấm xuống. */
  await act(async () => { dat(svg, 'pointerdown', 400, 300); });
  await act(async () => { dat(win.document.body, 'pointermove', 340, 300); });
  await act(async () => { dat(win.document.body, 'pointermove', 280, 300); });

  /* ── BỐ CỤC ĐỔI GIỮA NÉT — hai đường một lúc, đúng như đời thật ─────────────────────── */
  TO_GIAY.w = 700;
  TO_GIAY.h = 500;
  await act(async () => { giatDay(700, 500); });
  await ve(640, 480);

  const giua = doHop();
  const nhuc = Math.max(
    Math.abs(giua.left - truoc.left), Math.abs(giua.top - truoc.top),
    Math.abs(giua.w - truoc.w), Math.abs(giua.h - truoc.h),
  );
  bao('CV-06', nhuc < 0.5,
    `tờ giấy 800×600→700×500 và khổ tài liệu 800×600→640×480 GIỮA nét: khung ảnh xê dịch ${nhuc.toFixed(2)} px `
    + `(${truoc.left},${truoc.top} ${truoc.w}×${truoc.h} → ${giua.left},${giua.top} ${giua.w.toFixed(1)}×${giua.h.toFixed(1)})`);

  await act(async () => { dat(win.document.body, 'pointermove', 220, 300); });
  await act(async () => { dat(win.document.body, 'pointermove', 160, 300); });
  await act(async () => { dat(win.document.body, 'pointerup', 160, 300); });

  /* Toạ độ lưu là tỉ lệ 0..1 của khung LÚC BẤM XUỐNG (800×600) — nhân lại đúng hai số đó. */
  let lech = 0;
  for (let i = 0; i + 1 < net.length; i += 2) lech = Math.max(lech, Math.abs(net[i + 1] * H - 300));
  bao('CV-07', net.length >= 8 && lech < 1.5,
    `nét ${net.length / 2} chấm, lệch tối đa ${lech.toFixed(2)} px so với hệ toạ độ lúc bấm`);

  /* ── CV-08 · TAN BĂNG ────────────────────────────────────────────────────────────────── */
  const sau = doHop();
  const mong = { w: 666.7, h: 500 };   // fit = min(700/640, 500/480) = 1,0417
  bao('CV-08', Math.abs(sau.w - mong.w) < 1.5 && Math.abs(sau.h - mong.h) < 1.5,
    `nhấc tay ⇒ hình học tính lại theo bố cục mới: ${sau.w.toFixed(1)}×${sau.h.toFixed(1)} (mong ${mong.w}×${mong.h})`);

  await act(async () => { root.unmount(); });
  host.remove();
  theoStyle = false;
  TO_GIAY.w = 800;
  TO_GIAY.h = 600;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   §C · CV-20…24 — CỌ TRÊN ẢNH ĐÃ CẮT (RT-03, 06/09)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Đại ca báo: *«Crop ảnh sang size khác → bật brush thì ảnh quay về khung gốc… Đảm bảo toạ độ
   nét, mask và kết quả chỉnh vẫn đúng khi có crop; không chỉ cắt phần hiển thị mà để brush vẽ
   lệch trên ảnh gốc.»*

   Nét trong cây tham số sống ở hệ ảnh CHƯA CẮT (bước hình học chạy CUỐI `pipeline.apply`), còn
   khung xem nay hiện ảnh ĐÃ CẮT. `Viewer` chiếu hai chiều ở mép lớp phủ (xem `lib/khungNet.ts`).
   §C đo đúng câu hỏi «nét có nằm đúng nơi con trỏ không» bằng CON TRỎ THẬT trên `Viewer` THẬT:

     canvas 800×600, tờ giấy 800×600  ⇒  drawW/drawH = 800×600, khung xem đúng bằng ảnh đã cắt
     hộp cắt {x .2, y .1, w .5, h .4} ⇒  con trỏ giữa khung = (0,2+0,5×0,5 ; 0,1+0,4×0,5)
                                       = (0,45 ; 0,30) trong hệ ẢNH GỐC

   CV-22 LÀ ĐỐI CHỨNG ĐỎ và nó không phải hình thức: bỏ `hopNet` đi thì CÙNG cú bấm cho (0,50 ;
   0,50) — lệch 0,05 và 0,20, tức 40 px và 120 px trên khung này. Đó đúng là «brush vẽ lệch trên
   ảnh gốc» mà Đại ca cấm.
   ══════════════════════════════════════════════════════════════════════════════════════════ */
async function chayCropCo(React: any, createRoot: any, act: any) {
  console.log('\n── Viewer THẬT + hộp cắt · toạ độ nét (RT-03) ────────────────────');
  const { datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');
  const { Viewer } = await import('../../src/components/Viewer');
  const { chieuNet, heSoBanKinh, netRa, netVe } = await import('../../src/lib/khungNet');
  datLaiKhoaKhungXem();
  HOP.left = 100;
  HOP.top = 50;
  TO_GIAY.w = 800;
  TO_GIAY.h = 600;
  theoStyle = true;
  xoaNhatKyCapture();

  /* ── CV-20 · PHẠM VI CHIẾU ĐƯỢC — bảng thuần, không DOM ───────────────────────────────
     06/09 TỐI: bảng này ĐỔI VẾ. Bản sáng chỉ chiếu được `rect` thuần; nay cả năm bước của
     `geometry.apply` đều dựng được ma trận, và chỉ hai công tắc BÁM MẶT còn trả `null` — vì
     chúng cần một phép đo khuôn mặt mà app không có (xem đầu `lib/khungNet.ts`). */
  const KHO = { w: 800, h: 600 };
  const hopThuan = chieuNet({ rect: [0.2, 0.1, 0.5, 0.4] }, KHO);
  const okBang =
    hopThuan !== null && hopThuan.ra.w === 400 && hopThuan.ra.h === 240
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], angle: 3 }, KHO) !== null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], quarter_turns: 1 }, KHO) !== null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], flip_h: true }, KHO) !== null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], perspective_v: 20 }, KHO) !== null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], eye_alignment: true }, KHO) === null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], subject_locate: true }, KHO) === null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4] }, null) === null      // chưa biết khổ ⇒ không đoán
    && chieuNet({ rect: [0, 0, 1, 1] }, KHO)?.ra.w === 800
    && chieuNet({ rect: [0.2, 0.1, 0, 0.4] }, KHO)?.ra.w === 800;   // hộp hỏng ⇒ suy giảm, không chia 0
  bao('CV-20', okBang,
    'phạm vi chiếu: rect · xoay nấc · lật · xoay tự do · phối cảnh DỰNG ĐƯỢC ma trận · '
    + 'eye/subject/khổ-chưa-biết TRẢ null · rect hỏng suy giảm về toàn khung');

  /* ── CV-21 · vòng tròn khép kín của phép chiếu (thuần) ──────────────────────────────── */
  const hop = hopThuan!;
  const kRThuan = heSoBanKinh(hop);
  const goc = [{ radius: 0.05, points: [0.45, 0.3, 0.3, 0.22], enabled: true }];
  let lechVong = 0;
  for (const ca of [{ rect: [0.2, 0.1, 0.5, 0.4] }, { flip_h: true, rect: [0.2, 0.1, 0.5, 0.4] },
    { quarter_turns: 1, angle: 7, rect: [0.2, 0.1, 0.5, 0.4] }, { perspective_v: 60 }]) {
    const c = chieuNet(ca as any, KHO)!;
    const lai = netVe(netRa(goc as any, c), c) as any[];
    lechVong = Math.max(lechVong, Math.abs(lai[0].radius - 0.05));
    for (let i = 0; i < 4; i += 1) lechVong = Math.max(lechVong, Math.abs(lai[0].points[i] - goc[0].points[i]));
  }
  bao('CV-21', lechVong < 1e-12,
    `đi rồi về trên 4 phép biến đổi (kể cả phối cảnh): lệch tối đa ${lechVong.toExponential(1)} `
    + `(kR rect thuần = ${kRThuan.toFixed(3)})`);

  /* ── CV-22/23/24 · CON TRỎ THẬT trên `Viewer` thật ──────────────────────────────────── */
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  let netCuoi: any = null;
  let rPxDoc = 0;

  const ve = async (chieu: any) => {
    await act(async () => {
      root.render(React.createElement(Viewer, {
        canvas: { w: 800, h: 600, background: { type: 'white' } },
        chieu,
        maskGroup: 'sharpen',
        maskRadius: 0.05,
        maskErase: false,
        maskStrokes: [],
        onMaskStrokesChange: (next: any[]) => { netCuoi = next[next.length - 1] ?? null; },
      }));
    });
  };

  const dat = (el: Element, type: string, x: number, y: number) => {
    el.dispatchEvent(new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win,
      pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: HOP.left + x, clientY: HOP.top + y,
    }));
  };

  /** Bấm-nhả ĐÚNG MỘT CHẤM ở giữa khung xem. Một chấm là đủ: câu hỏi là «chấm rơi vào đâu». */
  const chamGiua = async (chieu: any) => {
    netCuoi = null;
    await ve(chieu);
    const svg = win.document.querySelector('svg[role="application"]') as any;
    if (!svg) return null;
    /* Bán kính vòng cọ trên MÀN — `<circle>` của `BrushCursor`, bán kính lớn nhất trong nhóm. */
    await act(async () => { dat(svg, 'pointerdown', 400, 300); });
    rPxDoc = Math.max(0, ...[...svg.querySelectorAll('circle')].map((c: any) => Number(c.getAttribute('r')) || 0));
    await act(async () => { dat(win.document.body, 'pointerup', 400, 300); });
    return netCuoi;
  };

  const coCrop = await chamGiua(chieuNet({ rect: [0.2, 0.1, 0.5, 0.4] }, KHO));
  const dx = coCrop ? Math.abs(coCrop.points[0] - 0.45) : Number.NaN;
  const dy = coCrop ? Math.abs(coCrop.points[1] - 0.30) : Number.NaN;
  bao('CV-22', coCrop !== null && dx < 2e-4 && dy < 2e-4,
    `hộp cắt {.2 .1 .5 .4}, con trỏ giữa khung ⇒ chấm ở (${coCrop?.points[0]}, ${coCrop?.points[1]}) `
    + `— mong (0.45, 0.3), lệch (${dx.toFixed(5)}, ${dy.toFixed(5)})`);
  bao('CV-23', coCrop !== null && Math.abs(coCrop.radius - 0.05) < 1e-6 && Math.abs(rPxDoc - 80) < 1.5,
    `bán kính lưu lại đúng hệ ảnh gốc (${coCrop?.radius}) và vòng cọ trên màn ${rPxDoc.toFixed(1)} px `
    + '(mong 0.05 và 80 px — cạnh dài ảnh gốc = 800/0,5 = 1600 px màn)');

  const khongCrop = await chamGiua(null);
  const lechDoiChung = khongCrop
    ? Math.hypot(khongCrop.points[0] - 0.45, khongCrop.points[1] - 0.30)
    : Number.NaN;
  bao('CV-24', khongCrop !== null
    && Math.abs(khongCrop.points[0] - 0.5) < 2e-4 && Math.abs(khongCrop.points[1] - 0.5) < 2e-4
    && lechDoiChung > 0.05,
    `ĐỐI CHỨNG ĐỎ — bỏ phép chiếu thì CÙNG cú bấm cho (${khongCrop?.points[0]}, ${khongCrop?.points[1]}), `
    + `lệch ${lechDoiChung.toFixed(3)} (≈ ${(lechDoiChung * 800).toFixed(0)} px) so với chỗ con trỏ thật sự chỉ`);

  /* ── CV-25…28 · CÙNG CÚ BẤM ẤY, TRÊN BỐN PHÉP BIẾN ĐỔI CÒN LẠI (06/09 tối) ──────────────
     Đây là phần audit §17.5 A đòi và bản sáng chưa có. Con số MONG ĐỢI không do app tự tính —
     nó lấy từ chính engine, `numpy.linalg.inv(geometry.point_matrix((600,800), CropParams(…)))`
     áp lên tâm khung ra, in ra ngày 06/09. Nếu app tự sinh con số mong đợi thì phép kiểm chỉ
     chứng minh app đồng ý với chính nó. */
  const MONG: Array<{ ma: string; ten: string; crop: any; diem: [number, number] }> = [
    { ma: 'CV-25', ten: 'lật ngang + hộp cắt', crop: { flip_h: true, rect: [0.2, 0.1, 0.5, 0.4] }, diem: [0.54875, 0.3] },
    { ma: 'CV-26', ten: 'xoay nấc 90° + hộp cắt', crop: { quarter_turns: 1, rect: [0.2, 0.1, 0.5, 0.4] }, diem: [0.3, 0.548333] },
    { ma: 'CV-27', ten: 'xoay tự do 7° + hộp cắt', crop: { angle: 7, rect: [0.2, 0.1, 0.5, 0.4] }, diem: [0.472963, 0.321778] },
    { ma: 'CV-28', ten: 'phối cảnh dọc +60', crop: { perspective_v: 60 }, diem: [0.5, 0.421935] },
  ];
  for (const m of MONG) {
    const net = await chamGiua(chieuNet(m.crop, KHO));
    const ex = net ? Math.abs(net.points[0] - m.diem[0]) : Number.NaN;
    const ey = net ? Math.abs(net.points[1] - m.diem[1]) : Number.NaN;
    bao(m.ma, net !== null && ex < 2e-4 && ey < 2e-4,
      `${m.ten}: con trỏ giữa khung ⇒ chấm ở (${net?.points[0]?.toFixed(6)}, ${net?.points[1]?.toFixed(6)}) `
      + `— engine nói (${m.diem[0]}, ${m.diem[1]}), lệch (${ex.toFixed(6)}, ${ey.toFixed(6)})`);
  }

  await act(async () => { root.unmount(); });
  host.remove();
  theoStyle = false;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   §D · CV-11…13 — MỘT KHUNG XEM, MỘT ĐƠN VỊ PIXEL
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cùng gốc bệnh với CV-10, nhưng ở tầng KHÁC. CV-10 hỏi LỚP PHỦ («vòng cọ có nằm dưới con trỏ
   không»); §D hỏi CHÍNH KHUNG XEM. `Viewer` trộn hai thang pixel ở BA đường vào:

     CV-11  Cmd+cuộn   `event.clientX − rect.left` (px CLIENT) đem chia `geo.drawW` (px BỐ CỤC)
     CV-12  kéo pan    hiệu hai `clientX` (px CLIENT) cộng thẳng vào `pan` (px BỐ CỤC)
     CV-13  thả ảnh    `clientX − rect.left − geo.left` — trừ hai số khác đơn vị

   VÌ SAO CỔNG CŨ MÙ: §A/§B/§C chạy ở `thang` = 1, nơi hai thang trùng nhau từng chữ số. Boss
   chạy `--ui-zoom` 0,8–0,9 (`lib/uiScale.ts` mở dải 0,7…1,3) và chỉ ở đó lỗi mới lộ. Hộp giả
   đầu file ĐÃ mô phỏng đúng CSS `zoom` từ hôm CV-10 (nhân `thang` cho `getBoundingClientRect`,
   giữ nguyên `clientWidth`) — §D chỉ thêm sự kiện và phép đo.

   PHÉP ĐO LÀ PX MÀN HÌNH: «điểm ảnh dưới con trỏ có còn nằm dưới con trỏ không», ngưỡng ≤ 1 px
   — đúng câu hỏi mắt người hỏi, y kiểu CV-10.

   ĐỐI CHỨNG ĐỎ — CHẠY THẬT 08/09, mã trước khi vá (thay ba phép chia trong `Viewer` bằng
   `k = 1`):
       ✗ CV-11b  điểm ảnh dưới con trỏ trôi (34,8 · 26,1) px màn hình khi Cmd+cuộn ở 0,8
       ✗ CV-12   kéo tay (100 · 60) px màn hình ⇒ ảnh chỉ đi (80,0 · 48,0) px — chậm hơn tay 20 %
       ✗ CV-13   thả ảnh ở (0,900 · 0,900) của tấm ⇒ lớp rơi vào (0,720 · 0,720) — lệch 144 px ảnh
   Trên mã đã vá cả ba về 0,0. CV-11a (CÙNG phép đo ở `--ui-zoom` = 1) XANH ở CẢ HAI bản — nó
   đứng đây để chứng minh bản vá không đụng một chữ số nào của người dùng mức 1.
   ══════════════════════════════════════════════════════════════════════════════════════════ */
async function chayThangKhungXem(React: any, createRoot: any, act: any) {
  console.log('\n── Viewer THẬT + --ui-zoom · một đơn vị pixel (N4) ────────────────');
  const { datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');
  const { Viewer } = await import('../../src/components/Viewer');
  const { ANCHORS } = await import('../../src/lib/design');
  const { useStore } = await import('../../src/store/useStore');
  const { useDesignStore } = await import('../../src/store/useDesignStore');
  const { initDropRouter } = await import('../../src/lib/dropRouter');

  datLaiKhoaKhungXem();
  HOP.left = 100;
  HOP.top = 50;
  TO_GIAY.w = 800;
  TO_GIAY.h = 600;
  theoStyle = true;
  xoaNhatKyCapture();

  /* Mount SẠCH cho mỗi thang: `zoom`/`pan` là state TRONG `Viewer` (`useMaybeControlled`), dùng
     lại một cây đã cuộn là mang số cũ sang phép sau. `MaskOverlay` có mặt vì `<svg>` của nó là
     phần tử mang `style` hình học — thứ DUY NHẤT trong cây phản ánh `left/top/drawW/drawH`, và
     `theoStyle` đọc đúng bốn số ấy. Cú bấm pan bắn thẳng vào `contentRef` nên lớp phủ không
     xen vào. */
  const dungCay = async (thangMoi: number) => {
    thang = thangMoi;
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(Viewer, {
        canvas: { w: 800, h: 600, background: { type: 'white' } },
        maskGroup: 'sharpen',
        maskRadius: 0.05,
        maskErase: false,
        maskStrokes: [],
        onMaskStrokesChange: () => {},
      }));
    });
    const goc = host.firstElementChild as any;            // rootRef — tờ giấy, nơi gắn listener wheel
    const vung = goc?.querySelector('.inset-4') as any;   // contentRef — vùng đặt ảnh, chủ của pan
    const anh = host.querySelector('svg[role="application"]') as any;  // mang style hình học
    return { host, root, goc, vung, anh };
  };

  /* ── CV-11 · CMD+CUỘN PHẢI NEO ĐÚNG ĐIỂM ẢNH DƯỚI CON TRỎ ────────────────────────────────
     Con trỏ đặt ở (0,9 · 0,9) của tấm ảnh — CỐ Ý không đặt ở mép: ở mép thì `pan` chạm biên kẹp
     và phép đo sẽ xanh nhờ cú kẹp chứ không nhờ phép chia. Một nấc cuộn = e^(120×0,0022) ≈ 1,30×. */
  const neoZoom = async (ma: string, thangMoi: number) => {
    const cay = await dungCay(thangMoi);
    const r0 = cay.anh.getBoundingClientRect();
    const cx = r0.left + 0.9 * r0.width;
    const cy = r0.top + 0.9 * r0.height;
    await act(async () => {
      cay.goc.dispatchEvent(new win.WheelEvent('wheel', {
        bubbles: true, cancelable: true, view: win,
        clientX: cx, clientY: cy, deltaY: -120, deltaMode: 0, metaKey: true,
      }));
    });
    const r1 = cay.anh.getBoundingClientRect();
    const phong = r1.width / r0.width;
    const lx = Math.abs((cx - r1.left) / r1.width - 0.9) * r1.width;
    const ly = Math.abs((cy - r1.top) / r1.height - 0.9) * r1.height;
    bao(ma, phong > 1.2 && lx <= 1 && ly <= 1,
      `--ui-zoom ${String(thangMoi).replace('.', ',')} · Cmd+cuộn tại điểm (0,9 · 0,9) của tấm ảnh, `
      + `mức phóng 1,00 → ${phong.toFixed(2)}×: điểm ảnh ấy trôi (${lx.toFixed(1)} · ${ly.toFixed(1)}) px màn hình`);
    return cay;
  };

  const mot = await neoZoom('CV-11a', 1);
  await act(async () => { mot.root.unmount(); });
  mot.host.remove();

  const z = await neoZoom('CV-11b', 0.8);

  /* ── CV-12 · KÉO PAN: ẢNH ĐI ĐÚNG BẰNG TAY, ĐO TRÊN MÀN HÌNH ────────────────────────────
     Dùng lại chính cây vừa cuộn của CV-11b (đang ở 1,30× nên `maxX/maxY` > 0 và pan mới mở).
     Kéo (+100 · +60) px MÀN HÌNH ⇒ ảnh phải dịch đúng (+100 · +60) px MÀN HÌNH. Cú bấm bắn vào
     `contentRef` chứ không vào lớp phủ: đây là cú kéo NỀN, không phải một nét vẽ. */
  {
    const truoc = z.anh.getBoundingClientRect();
    const rv = z.vung.getBoundingClientRect();
    const x0 = rv.left + 0.5 * rv.width;
    const y0 = rv.top + 0.5 * rv.height;
    const keo = (type: string, dx: number, dy: number) => {
      z.vung.dispatchEvent(new win.PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true, view: win,
        pointerId: 7, button: 0, buttons: type === 'pointerup' ? 0 : 1,
        clientX: x0 + dx, clientY: y0 + dy,
      }));
    };
    await act(async () => { keo('pointerdown', 0, 0); });
    await act(async () => { keo('pointermove', 100, 60); });
    await act(async () => { keo('pointerup', 100, 60); });
    const sau = z.anh.getBoundingClientRect();
    const dx = sau.left - truoc.left;
    const dy = sau.top - truoc.top;
    bao('CV-12', Math.abs(dx - 100) <= 1 && Math.abs(dy - 60) <= 1,
      `--ui-zoom 0,8 · kéo pan (+100 · +60) px màn hình ⇒ ảnh dịch (${dx.toFixed(1)} · ${dy.toFixed(1)}) px màn hình`);
  }

  await act(async () => { z.root.unmount(); });
  z.host.remove();

  /* ── CV-13 · THẢ ẢNH VÀO CANVAS RƠI ĐÚNG CHỖ CON TRỎ ────────────────────────────────────
     Đi qua ĐÚNG đường của app: router web (`initDropRouter` → `initWeb`) → vùng
     `retouch-photos` mà chính `Viewer` đăng ký → `dropOntoCanvas` → `placeAt` → store Thiết kế.
     Ba thứ jsdom không có được giả NGAY TẠI ĐÂY và trả nguyên ở cuối khối — hit-test
     (`elementFromPoint`), `URL.createObjectURL`, và `Image` (jsdom không nạp ảnh nên `onload`
     không bao giờ nổ). Không cái nào đụng vào phép tính đang đo: `u`/`v` tính XONG trước khi
     `dropOntoCanvas` chờ tấm ảnh đầu tiên.
     `placeAt` trả (anchor, dx, dy) với `dx = u − ax`, nên `u = ax + dx` — đọc ngược lại được
     đúng điểm thả, không phụ thuộc khổ khung. */
  {
    const { host, root, vung } = await dungCay(0.8);
    /* Nuốt nốt lượt đo của `DesignOverlay` (đi qua rAF ⇒ rơi ra ngoài `act` của cú render) —
       không có nhịp này thì React in một cảnh báo dài chen ngang bảng kết quả. */
    await act(async () => { await new Promise((ok) => { setTimeout(ok, 5); }); });
    const anhCu = (win as any).Image;
    const urlCu = (win as any).URL.createObjectURL;
    const diemCu = (win.document as any).elementFromPoint;
    class AnhGia {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 200;
      naturalHeight = 100;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
      get src() { return ''; }
    }
    (win as any).Image = AnhGia;
    (globalThis as any).Image = AnhGia;
    (win as any).URL.createObjectURL = () => 'blob:cv13';
    (globalThis as any).URL.createObjectURL = () => 'blob:cv13';
    (win.document as any).elementFromPoint = () => vung;

    await act(async () => { useStore.setState({ photoId: 'cv13' } as any); });
    const thaoRouter = await initDropRouter(() => null);

    const r = vung.getBoundingClientRect();
    const cx = r.left + 0.9 * r.width;
    const cy = r.top + 0.9 * r.height;
    const tep = new win.File([new Uint8Array([1])], 'roi.png', { type: 'image/png' });
    const e: any = new win.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', {
      value: { types: ['Files'], files: [tep], getData: () => '' },
    });
    Object.defineProperty(e, 'clientX', { value: cx });
    Object.defineProperty(e, 'clientY', { value: cy });
    /* CỜ `act` TẮT TRONG ĐÚNG CÚ THẢ NÀY. `initWeb.onDrop` gọi `void zone.onDrop(...)` — một
       promise TRÔI, không ai await được từ ngoài — nên lượt `addLayer` rơi ra ngoài mọi phạm vi
       `act` và React in một cảnh báo dài giữa bảng kết quả. Tắt cờ rồi bật lại là cách duy nhất
       không phải sửa mã app cho vừa cổng. React vẫn render đủ: phép đo bên dưới đọc STORE, và
       `flushSync` của lượt cập nhật đã chạy xong trước khi hết 20 ms. */
    g.IS_REACT_ACT_ENVIRONMENT = false;
    win.document.dispatchEvent(e);
    await new Promise((ok) => { setTimeout(ok, 20); });
    g.IS_REACT_ACT_ENVIRONMENT = true;

    const lop: any[] = (useDesignStore.getState() as any).docs?.cv13?.layers ?? [];
    const cuoi = lop[lop.length - 1];
    const neo = cuoi ? (ANCHORS as any)[cuoi.anchor] : null;
    const u = neo ? neo.ax + cuoi.dx : Number.NaN;
    const v = neo ? neo.ay + cuoi.dy : Number.NaN;
    bao('CV-13', lop.length === 1 && Math.abs(u - 0.9) < 2e-3 && Math.abs(v - 0.9) < 2e-3,
      '--ui-zoom 0,8 · thả một ảnh tại điểm (0,900 · 0,900) của tấm ⇒ lớp đặt ở '
      + `(${Number.isFinite(u) ? u.toFixed(3) : '—'} · ${Number.isFinite(v) ? v.toFixed(3) : '—'}) `
      + `— ${lop.length} lớp trên canvas`);

    thaoRouter();
    (win.document as any).elementFromPoint = diemCu;
    (win as any).URL.createObjectURL = urlCu;
    (globalThis as any).URL.createObjectURL = urlCu;
    (win as any).Image = anhCu;
    (globalThis as any).Image = anhCu;
    await act(async () => { root.unmount(); });
    host.remove();
  }

  thang = 1;
  theoStyle = false;
  TO_GIAY.w = 800;
  TO_GIAY.h = 600;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẠY
   ══════════════════════════════════════════════════════════════════════════════════════════ */
export async function main() {
  const React = (await import('react')).default;
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');

  console.log('\n══ GATE CỌ KHÔNG GIẬT Ở RÌA — check:retouch:cove ══');

  /* CV-00 · đối chứng âm: thuật toán CŨ phải hỏng trên chính chuỗi con trỏ này. */
  const gapCu = Math.max(4, 0.05 * Math.max(W, H)) * 0.45;   // r = 5% cạnh dài, mật độ 45%
  const netCu = thuatToanCu(gapCu);
  const buocCu = buocLonNhat(netCu);
  bao('CV-00', buocCu > gapCu + 1,
    `thuật toán CŨ trên cùng chuỗi: bước lớn nhất ${buocCu.toFixed(1)} px > ngưỡng ${(gapCu + 1).toFixed(1)} px — chuỗi này THẬT SỰ bắt được lỗi`);

  const { HealOverlay } = await import('../../src/components/HealOverlay');
  const { LiquifyOverlay } = await import('../../src/components/LiquifyOverlay');
  const { MaskOverlay } = await import('../../src/components/MaskOverlay');
  const { PaintSurface } = await import('../../src/components/DesignOverlay');
  const { BUILTIN_KITS } = await import('../../src/lib/brushKit');

  const R = 0.05;                       // bán kính cọ, tỉ lệ cạnh dài
  const gapPx = Math.max(4, R * Math.max(W, H)) * 0.45;

  await chay({
    ten: 'Chỉnh chân dung · HealOverlay (cọ vá)',
    async dung(root) {
      let net: number[] = [];
      await act(async () => {
        root.render(React.createElement(HealOverlay, {
          left: 0, top: 0, drawW: W, drawH: H, tool: 'quick', radius: R,
          source: null, onSourceChange: () => {},
          strokes: [], onChange: (next: any[]) => { net = next[next.length - 1]?.points ?? []; },
        }));
      });
      return { svg: win.document.querySelector('svg[role="application"]')!, docNet: () => net, gapPx };
    },
  }, createRoot, act);

  await chay({
    ten: 'Bóp mặt · LiquifyOverlay (tay nắn)',
    async dung(root) {
      let net: number[] = [];
      await act(async () => {
        root.render(React.createElement(LiquifyOverlay, {
          left: 0, top: 0, drawW: W, drawH: H, mode: 'push', radius: R, strength: 50,
          strokes: [], onChange: (next: any[]) => { net = next[next.length - 1]?.points ?? []; },
        }));
      });
      const { useToolStore } = await import('../../src/store/useToolStore');
      /* `Flow` TẮT trong lúc đo: đồng hồ của nó nhả thêm dấu TẠI CHỖ theo thời gian, và số dấu
         ấy trôi theo tải máy — đúng thứ luật `check:muot` cấm đưa vào phép đo. Bước rải theo
         ĐƯỜNG ĐI (thứ gate này canh) không phụ thuộc `Flow`. */
      await act(async () => { useToolStore.setState({ liquifyFlow: 0, liquifySpacing: 0.45 }); });
      return { svg: win.document.querySelector('svg[role="application"]')!, docNet: () => net, gapPx };
    },
  }, createRoot, act);

  await chay({
    ten: 'Chỉnh nền · MaskOverlay (cọ mặt nạ)',
    async dung(root) {
      let net: number[] = [];
      await act(async () => {
        root.render(React.createElement(MaskOverlay, {
          left: 0, top: 0, drawW: W, drawH: H, group: 'sharpen', radius: R, erase: false,
          strokes: [], onChange: (next: any[]) => { net = next[next.length - 1]?.points ?? []; },
        }));
      });
      return { svg: win.document.querySelector('svg[role="application"]')!, docNet: () => net, gapPx };
    },
  }, createRoot, act);

  await chay({
    ten: 'Thiết kế · PaintSurface (bút vẽ)',
    async dung(root) {
      let net: number[] = [];
      const minSide = Math.min(W, H);
      await act(async () => {
        root.render(React.createElement(PaintSurface, {
          drawW: W, drawH: H, minSide,
          brush: { on: true, mode: 'paint', tip: 'round', r: (R * Math.max(W, H)) / minSide, color: '#1570ef', opacity: 1, soft: 0.6 },
          kit: BUILTIN_KITS[0], targetId: 'L1', blockedLabel: null,
          onDraft: () => {}, onCommit: (_id: string, s: any) => { net = s.pts; },
        }));
      });
      return {
        svg: win.document.querySelector('svg[role="application"]')!,
        docNet: () => net,
        /* Bút vẽ KHÔNG rải dấu theo mật độ stamp — nó LỌC THƯA mọi mẫu phần cứng dưới `step`
           px. Nên bước lớn nhất của nó là bước TAY (24 px của chuỗi), không phải `gapPx`; ngưỡng
           lấy đúng bước tay. Điều gate canh ở đây là chấm không ra ngoài biên và không lệch khi
           bố cục dời — hai thứ bút vẽ cũng từng sai. */
        gapPx: 24,
      };
    },
  }, createRoot, act);

  await chayViewerThat(React, createRoot, act);
  await chayCropCo(React, createRoot, act);
  await chayThangKhungXem(React, createRoot, act);

  console.log(`\n══ ${loi.length === 0 ? 'XANH — cả bốn lớp phủ đi chung một đường con trỏ, và Viewer đóng băng hình học trong nét' : `ĐỎ (${loi.length})`} ══`);
  for (const e of loi) console.log(`   · ${e}`);
  if (loi.length > 0) process.exitCode = 1;
}
