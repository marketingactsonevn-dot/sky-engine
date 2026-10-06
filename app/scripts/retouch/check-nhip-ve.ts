/**
 * GATE «NHỊP VẼ» — `npm run check:retouch:nhipve` (08/09).
 *
 * ==========================================================================================
 * CÂU HỎI GATE NÀY HỎI
 * ==========================================================================================
 * Một cú kéo cọ bắn 120–240 sự kiện `pointermove` mỗi giây (trackpad/bút), còn màn hình chỉ vẽ
 * được 60 khung. Mỗi lần đặt state trong lúc kéo là MỘT lượt render cả cây lớp phủ. Nên câu hỏi
 * đo được là: **giữa hai khung hình, lớp phủ render bao nhiêu lượt?**
 *
 * `SpotOverlay.useBrushStroke` đã tiết chế `setStroke` theo `requestAnimationFrame` từ 04/09
 * (xem khối ghi chú tại `SpotOverlay.tsx`, nơi ghi số đo «khung lặp 7,5 ms so với 7,6 ms ⇒ chi
 * phí ở lớp vẽ, không ở Python»). Nhưng hai đường còn lại thì KHÔNG, và chúng nằm trên đúng
 * nhánh nóng ấy:
 *
 *   · `canvas/useNetVe.ts` — `setConTro` gọi ở MỌI cú `pointermove`, cả lúc đang kéo (nhánh
 *     `winMove`) lẫn lúc rê không bấm (nhánh `onPointerMove`). Bốn lớp phủ dùng chung hook này,
 *     nên một lượt render thừa ở đây là bốn tab cùng trả giá.
 *   · `LiquifyOverlay.stamp` — `setStroke([...d])` gọi cho MỖI dấu nắn, và một cú `pointermove`
 *     rải được nhiều dấu (`raiDau`), nên tay nắn còn tốn hơn một-lượt-một-sự-kiện.
 *
 * ==========================================================================================
 * VÌ SAO ĐẾM LƯỢT RENDER, KHÔNG ĐO MILLISECOND
 * ==========================================================================================
 * Cùng luật đã ghi ở `check-muot.ts`: «số ms trong jsdom trôi theo tải máy — gate đỏ ngẫu nhiên
 * tệ hơn không có gate». Số lượt render thì KHÔNG trôi: nó là một số nguyên, do React quyết
 * định, và nó chính là đại lượng mà bản sửa cắt đi.
 *
 * `requestAnimationFrame` ở đây KHÔNG phải `setTimeout(…, 0)` như các gate khác — nó là một
 * HÀNG ĐỢI TỰ TAY ĐIỀU KHIỂN (`hangKhung` + `nhaKhung`). Chỉ khi tự cầm được cái đồng hồ ấy mới
 * hỏi được đúng câu «GIỮA hai khung»: bắn 100 sự kiện mà không nhả khung nào, rồi đếm.
 *
 * ==========================================================================================
 * ĐỐI CHỨNG DƯƠNG — MÁY ĐO CÓ SỐNG KHÔNG (NV-00, chạy cho TỪNG lớp phủ)
 * ==========================================================================================
 * Một máy đếm hỏng cũng cho ra số 0, và số 0 ở đây trông y hệt «đã tiết chế xong». Nên trước mỗi
 * lượt đo, gate làm MỘT tác động mà React CHẮC CHẮN phải phản ứng — đổi prop `radius` của chính
 * lớp phủ ấy — và đòi máy đếm nhúc nhích. Ra 0 ở đó thì cả lượt đo bị VỨT (ném lỗi), không được
 * nộp. This is §C-39 of `docs/BAY-NATIVE.md`: without a positive control, a measurement's zero
 * describes the INSTRUMENT, not the thing being measured.
 *
 * Đối chứng dương thứ HAI, ở đầu kia: sau khi nhả ĐÚNG MỘT khung, vòng cọ phải nhảy tới ĐÚNG mẫu
 * cuối (≤ 1 px). Tiết chế mà không có nó thì «ít render» chỉ là «đã bỏ mất».
 *
 * ==========================================================================================
 * BẤT BIẾN CHỐNG «TIẾT CHẾ LÀM MẤT CHẤM» (NV-04)
 * ==========================================================================================
 * Nguy cơ thật của mọi phép gom theo khung: bỏ luôn dữ liệu chứ không chỉ bỏ lượt vẽ. Phép thử
 * chạy CÙNG MỘT chuỗi con trỏ hai lần — lần A nhả khung sau MỖI sự kiện, lần B không nhả khung
 * nào cho tới lúc nhả tay — rồi đòi hai mảng chấm chốt được TRÙNG BIT. Bản nháp (`draft.current`
 * / `pts.current`) là nguồn sự thật đồng bộ, nên nếu bản sửa làm đúng thì hai lần phải giống
 * nhau tới từng chữ số; nếu ai đó gom nhầm cả phần LƯU vào rAF thì hai mảng lệch ngay.
 *
 * Ca hiểm nhất nằm ở Bóp mặt: đồng hồ `Flow` gọi `stamp` GIỮA hai cú `pointermove`
 * (`LiquifyOverlay.tsx` ~148-156). `Flow` tắt trong lúc đo (số dấu nó nhả trôi theo tải máy —
 * luật `check-muot.ts`), nhưng bất biến trùng-bit là thứ canh cho đường ấy không mất dấu.
 *
 * ==========================================================================================
 * SỐ ĐO — CHẠY THẬT, CÙNG MÁY, CÙNG LƯỢT (08/09)
 * ==========================================================================================
 * 100 sự kiện `pointermove` giữa HAI lần rAF, lớp phủ thật, `React.Profiler` đếm lượt commit:
 *
 *                              BEFORE                      SAU
 *   Chỉnh chân dung · Heal        kéo 100 · rê 100      kéo 0 · rê 0
 *   Bóp mặt · Liquify             kéo 100 · rê 100      kéo 0 · rê 0
 *   Chỉnh nền · Mask              kéo 100 · rê 100      kéo 0 · rê 0
 *   Thiết kế · PaintSurface       kéo 100 · rê 100      kéo 0 · rê 0
 *
 * NÓI THẲNG CÁI GATE NÀY KHÔNG NÓI: nó chứng minh «cắt được N lượt render», KHÔNG chứng minh
 * «hết giật». Câu «cọ mượt chưa» vẫn phải qua dòng M7 của `TAY-D6` trong
 * `docs/USER-CAN-KIEM-TRA-BANG-TAY.md` — Boss mở Safari `localhost:5174`, rà cọ, nói bằng mắt.
 *
 * Chạy qua run-vite (component kéo theo store + i18n + token):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-nhip-ve.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.localStorage = g.window.localStorage;

/* ── ĐỒNG HỒ KHUNG HÌNH TỰ CẦM ──────────────────────────────────────────────────────────────
   Các gate khác đặt `requestAnimationFrame = setTimeout(cb, 0)`; đủ dùng khi chỉ cần «rồi nó
   cũng chạy». Ở đây thì KHÔNG: câu hỏi là «giữa hai khung có bao nhiêu lượt render», nên khung
   phải nhả bằng tay, đúng lúc ta muốn. `nhaKhung()` chụp hàng đợi rồi mới chạy — callback nào
   đặt thêm khung mới sẽ rơi vào khung SAU, y như trình duyệt. */
const hangKhung: Array<{ id: number; cb: (t: number) => void }> = [];
let idKhung = 0;
g.window.requestAnimationFrame = (cb: any) => {
  idKhung += 1;
  hangKhung.push({ id: idKhung, cb });
  return idKhung;
};
g.window.cancelAnimationFrame = (id: any) => {
  const i = hangKhung.findIndex((k) => k.id === id);
  if (i >= 0) hangKhung.splice(i, 1);
};
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;

/* ── HỘP BỐ CỤC GIẢ ─────────────────────────────────────────────────────────────────────────
   jsdom không có layout: `getBoundingClientRect()` trả toàn số 0. Khung ảnh 800×600 tại
   (100, 50) — cùng con số với `check-cove.ts` để hai gate nói chung một hệ toạ độ. */
const W = 800;
const H = 600;
const HOP = { left: 100, top: 50 };
win.Element.prototype.getBoundingClientRect = function () {
  return {
    left: HOP.left, top: HOP.top, right: HOP.left + W, bottom: HOP.top + H,
    width: W, height: H, x: HOP.left, y: HOP.top, toJSON: () => ({}),
  } as DOMRect;
};
for (const ten of ['clientWidth', 'clientHeight'] as const) {
  Object.defineProperty(win.Element.prototype, ten, {
    configurable: true,
    get(): number { return ten === 'clientWidth' ? W : H; },
  });
}
class RO { observe() {} unobserve() {} disconnect() {} }
win.ResizeObserver = RO as any;
g.ResizeObserver = RO;

/* jsdom không có `getCoalescedEvents` — nhánh mở gói của `useNetVe.winMove` là ĐƯỜNG NÓNG mà
   gate này đo, nên nó phải chạy thật. Bản giả trả về chính sự kiện (một mẫu), đủ đúng vì
   `winMove` chỉ đọc `clientX`/`clientY`/`timeStamp`. */
win.PointerEvent.prototype.getCoalescedEvents = function (this: any) {
  return this.__goi ?? [this];
};

const loi: string[] = [];
const bao = (ma: string, dat: boolean, chiTiet: string) => {
  console.log(`${dat ? '  ✓' : '  ✗'} ${ma} — ${chiTiet}`);
  if (!dat) loi.push(`${ma}: ${chiTiet}`);
};

/** Số sự kiện `pointermove` bắn ra GIỮA hai lần nhả khung. Bước 3 px = tay thật trên trackpad. */
const KEO = 100;

/**
 * NGƯỠNG: số lượt render cho phép trong một loạt KEO sự kiện mà KHÔNG nhả khung nào.
 *
 * Không nhả khung ⇒ đúng nghĩa phải là 0. Cho 2 để không đỏ vì một lượt render do React sắp lại
 * (StrictMode, hiệu ứng dọn dẹp) — vẫn cách con số hỏng (100) tới năm mươi lần, nên đây là dung
 * sai chứ không phải chỗ nới. Sửa dòng này lên gần 100 là tự tay mù mắt cái gate.
 */
const NGUONG = 2;

/*
 * SỔ NÉT CHỐT ĐƯỢC của từng lớp phủ — `onChange`/`onCommit` ghi vào đây.
 *
 * PHẢI XOÁ TRẮNG TRƯỚC MỖI NÉT, và đó không phải chuyện sạch sẽ hình thức: nếu bản sửa đánh
 * rơi hết chấm thì `onCommit` KHÔNG được gọi lần nào (`if (draft.current.length)`), ô này giữ
 * nguyên giá trị của nét TRƯỚC, và phép so trùng-bit sẽ so một mảng với chính nó ⇒ XANH OAN.
 * Bắt được đúng ca đó ngày 08/09 khi chạy đối chứng đỏ: cố tình gom phần LƯU của
 * `LiquifyOverlay.stamp` vào rAF mà NV-L-04 vẫn xanh. `null` = «chưa ai chốt gì cả», khác hẳn
 * mảng rỗng, và khác hẳn nét cũ còn sót.
 */
const soNet: Record<string, number[] | null> = {
  heal: null, liquify: null, mask: null, design: null,
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MỘT LƯỢT ĐO CHO MỘT LỚP PHỦ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface CaThu {
  ten: string;
  ma: string;
  /** Dựng lại cây với bán kính cho trước (đổi bán kính = tác động của ĐỐI CHỨNG DƯƠNG). */
  ve: (root: any, r: number, demTang: () => void) => Promise<void>;
  /** Khoá trong `soNet` — nét chốt được của lớp phủ này. */
  khoa: string;
}

async function chay(ca: CaThu, createRoot: any, act: any) {
  console.log(`\n── ${ca.ten} ─────────────────────────────────────────────`);
  const { datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');
  datLaiKhoaKhungXem();
  hangKhung.length = 0;

  let dem = 0;
  const demTang = () => { dem += 1; };

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await ca.ve(root, 0.05, demTang);
  const svg = win.document.querySelector('svg[role="application"]') as any;
  if (!svg) {
    bao(`${ca.ma}-00`, false, 'KHÔNG gắn được lớp phủ — cả lượt đo này RỖNG');
    await act(async () => { root.unmount(); });
    host.remove();
    return;
  }

  const dat = (el: Element, type: string, x: number, y: number, dangKeo: boolean) => {
    el.dispatchEvent(new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win,
      pointerId: 1, button: 0, buttons: dangKeo ? 1 : 0,
      clientX: HOP.left + x, clientY: HOP.top + y,
    }));
  };
  const nhaKhung = async () => {
    const lo = hangKhung.splice(0, hangKhung.length);
    await act(async () => { for (const k of lo) k.cb(1); });
    return lo.length;
  };

  /* ── NV-00 · ĐỐI CHỨNG DƯƠNG: máy đếm có sống không ───────────────────────────────────
     Đổi `radius` là một tác động mà React KHÔNG THỂ bỏ qua. Máy đếm đứng im ở đây nghĩa là
     `React.Profiler` không bắn (build production, hoặc cây gắn sai chỗ) — và khi ấy MỌI con số
     0 bên dưới là số về CÁI MÁY ĐO chứ không về lớp phủ. Vứt cả lượt. */
  dem = 0;
  await ca.ve(root, 0.08, demTang);
  const demDoiProp = dem;
  bao(`${ca.ma}-00`, demDoiProp >= 1,
    `ĐỐI CHỨNG DƯƠNG — đổi prop bán kính 0,05 → 0,08 ⇒ máy đếm ghi ${demDoiProp} lượt render (phải ≥ 1)`);
  if (demDoiProp < 1) {
    loi.push(`${ca.ma}-00: máy đo hỏng — vứt cả lượt đo của ${ca.ten}`);
    await act(async () => { root.unmount(); });
    host.remove();
    return;
  }
  await ca.ve(root, 0.05, demTang);
  await nhaKhung();

  /* ── NV-01 · ĐANG KÉO: KEO sự kiện, KHÔNG nhả khung nào ────────────────────────────── */
  await act(async () => { dat(svg, 'pointerdown', 400, 300, true); });
  await nhaKhung();
  dem = 0;
  for (let i = 1; i <= KEO; i += 1) {
    await act(async () => { dat(win.document.body, 'pointermove', 400 - i * 3, 300, true); });
  }
  const demKeo = dem;
  bao(`${ca.ma}-01`, demKeo <= NGUONG,
    `ĐANG KÉO — ${KEO} sự kiện pointermove giữa hai khung ⇒ ${demKeo} lượt render `
    + `(ngưỡng ${NGUONG}; không tiết chế thì bằng đúng ${KEO})`);

  /* ── NV-02 · ĐỐI CHỨNG DƯƠNG THỨ HAI: nhả MỘT khung ⇒ vòng cọ nhảy tới ĐÚNG mẫu cuối ──
     Nửa kia của phép đo. NV-01 một mình thì một bản «bỏ luôn không vẽ nữa» cũng xanh. Ở đây đòi
     đúng một khung là hình phải khớp con trỏ trong 1 px — tức tiết chế chỉ dời lượt vẽ sang
     ranh giới khung hình, không đánh rơi vị trí. */
  dem = 0;
  const soKhung = await nhaKhung();
  const demSauKhung = dem;
  const tam = tamVongCo(svg);
  const xCuoi = 400 - KEO * 3;
  const lech = tam ? Math.hypot(tam.cx - xCuoi, tam.cy - 300) : Number.NaN;
  bao(`${ca.ma}-02`, tam !== null && lech <= 1 && demSauKhung >= 1,
    `nhả ${soKhung} khung ⇒ ${demSauKhung} lượt render, tâm vòng cọ ở (${tam?.cx}, ${tam?.cy}) `
    + `— mẫu cuối (${xCuoi}, 300), lệch ${lech.toFixed(2)} px`);

  await act(async () => { dat(win.document.body, 'pointerup', xCuoi, 300, false); });
  await nhaKhung();

  /* ── NV-03 · RÊ KHÔNG BẤM: nhánh `onPointerMove` của phần tử ────────────────────────── */
  dem = 0;
  for (let i = 1; i <= KEO; i += 1) {
    await act(async () => { dat(svg, 'pointermove', 100 + i * 3, 200, false); });
  }
  const demRe = dem;
  bao(`${ca.ma}-03`, demRe <= NGUONG,
    `RÊ KHÔNG BẤM — ${KEO} sự kiện pointermove giữa hai khung ⇒ ${demRe} lượt render `
    + `(ngưỡng ${NGUONG}; không tiết chế thì bằng đúng ${KEO})`);
  await nhaKhung();

  /* ── NV-04 · BẤT BIẾN TRÙNG BIT — tiết chế KHÔNG được làm mất chấm ─────────────────────
     Cùng một chuỗi con trỏ, hai nhịp khung khác hẳn nhau. Mảng chấm chốt được phải giống nhau
     tới từng chữ số: bản nháp là nguồn sự thật đồng bộ, khung hình chỉ quyết định lúc VẼ LẠI. */
  const netVoiKhung = await motNet(true);
  const netKhongKhung = await motNet(false);
  const trungBit = netVoiKhung !== null && netKhongKhung !== null
    && netVoiKhung.length > 0
    && netVoiKhung.length === netKhongKhung.length
    && netVoiKhung.every((v, i) => Object.is(v, netKhongKhung[i]));
  const ta = (n: number[] | null) => (n === null ? 'KHÔNG CHỐT NÉT NÀO' : `${n.length / 2} chấm`);
  bao(`${ca.ma}-04`, trungBit,
    `BẤT BIẾN — cùng chuỗi con trỏ, nhả khung sau MỖI sự kiện vs KHÔNG nhả khung nào: `
    + `${ta(netVoiKhung)} vs ${ta(netKhongKhung)}, trùng bit: ${trungBit ? 'CÓ' : 'KHÔNG'}`);

  async function motNet(nhaTungBuoc: boolean): Promise<number[] | null> {
    /* XOÁ TRẮNG trước khi vẽ — xem khối ghi chú ở `soNet`. */
    soNet[ca.khoa] = null;
    await act(async () => { dat(svg, 'pointerdown', 400, 300, true); });
    if (nhaTungBuoc) await nhaKhung();
    for (let i = 1; i <= 40; i += 1) {
      await act(async () => { dat(win.document.body, 'pointermove', 400 - i * 7, 300 + i * 2, true); });
      if (nhaTungBuoc) await nhaKhung();
    }
    await act(async () => { dat(win.document.body, 'pointerup', 400 - 40 * 7, 300 + 80, false); });
    await nhaKhung();
    const ket = soNet[ca.khoa];
    return ket === null ? null : ket.slice();
  }

  await act(async () => { root.unmount(); });
  host.remove();
  hangKhung.length = 0;
}

/** Tâm vòng cọ ĐỌC TỪ DOM — `<g>` con trực tiếp đầu tiên của `<svg>` có `<circle>`, như CV-10. */
function tamVongCo(svg: Element): { cx: number; cy: number } | null {
  for (const con of Array.from(svg.children) as Element[]) {
    if (con.tagName.toLowerCase() !== 'g') continue;
    const c = con.querySelector('circle');
    if (c) return { cx: Number(c.getAttribute('cx')), cy: Number(c.getAttribute('cy')) };
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẠY — BỐN LỚP PHỦ THẬT, KHÔNG BẢN DỰNG LẠI
   ══════════════════════════════════════════════════════════════════════════════════════════ */
export async function main() {
  const React = (await import('react')).default;
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');

  console.log('\n══ GATE NHỊP VẼ — check:retouch:nhipve ══');
  console.log(`   ${KEO} sự kiện pointermove giữa HAI lần rAF; đếm lượt render bằng React.Profiler.`);

  const { HealOverlay } = await import('../../src/components/HealOverlay');
  const { LiquifyOverlay } = await import('../../src/components/LiquifyOverlay');
  const { MaskOverlay } = await import('../../src/components/MaskOverlay');
  const { PaintSurface } = await import('../../src/components/design/MatVe');
  const { BUILTIN_KITS } = await import('../../src/lib/brushKit');
  const { useToolStore } = await import('../../src/store/useToolStore');

  /** Bọc lớp phủ trong `React.Profiler` — mỗi lần cây con COMMIT là một lượt render đếm được. */
  const boc = (demTang: () => void, con: any) =>
    React.createElement(React.Profiler, { id: 'lop-phu', onRender: demTang }, con);

  await chay({
    ten: 'Chỉnh chân dung · HealOverlay (cọ vá)',
    ma: 'NV-H',
    ve: async (root, r, demTang) => {
      await act(async () => {
        root.render(boc(demTang, React.createElement(HealOverlay, {
          left: 0, top: 0, drawW: W, drawH: H, tool: 'quick', radius: r,
          source: null, onSourceChange: () => {},
          strokes: [], onChange: (next: any[]) => { soNet.heal = next[next.length - 1]?.points ?? []; },
        })));
      });
    },
    khoa: 'heal',
  }, createRoot, act);

  /* `Flow` TẮT trong lúc đo: đồng hồ của nó nhả thêm dấu TẠI CHỖ theo thời gian, và số dấu ấy
     trôi theo tải máy — đúng thứ luật `check-muot.ts` cấm đưa vào phép đo. Cùng lý lẽ, cùng con
     số với `check-cove.ts`. */
  await act(async () => { useToolStore.setState({ liquifyFlow: 0, liquifySpacing: 0.45 }); });
  await chay({
    ten: 'Bóp mặt · LiquifyOverlay (tay nắn)',
    ma: 'NV-L',
    ve: async (root, r, demTang) => {
      await act(async () => {
        root.render(boc(demTang, React.createElement(LiquifyOverlay, {
          left: 0, top: 0, drawW: W, drawH: H, mode: 'push', radius: r, strength: 50,
          strokes: [], onChange: (next: any[]) => { soNet.liquify = next[next.length - 1]?.points ?? []; },
        })));
      });
    },
    khoa: 'liquify',
  }, createRoot, act);

  await chay({
    ten: 'Chỉnh nền · MaskOverlay (cọ mặt nạ)',
    ma: 'NV-M',
    ve: async (root, r, demTang) => {
      await act(async () => {
        root.render(boc(demTang, React.createElement(MaskOverlay, {
          left: 0, top: 0, drawW: W, drawH: H, group: 'sharpen', radius: r, erase: false,
          strokes: [], onChange: (next: any[]) => { soNet.mask = next[next.length - 1]?.points ?? []; },
        })));
      });
    },
    khoa: 'mask',
  }, createRoot, act);

  const minSide = Math.min(W, H);
  await chay({
    ten: 'Thiết kế · PaintSurface (bút vẽ)',
    ma: 'NV-D',
    ve: async (root, r, demTang) => {
      await act(async () => {
        root.render(boc(demTang, React.createElement(PaintSurface, {
          drawW: W, drawH: H, minSide,
          brush: {
            on: true, mode: 'paint', tip: 'round',
            r: (r * Math.max(W, H)) / minSide, color: '#1570ef', opacity: 1, soft: 0.6,
          },
          kit: BUILTIN_KITS[0], targetId: 'L1', blockedLabel: null,
          onDraft: () => {}, onCommit: (_id: string, s: any) => { soNet.design = s.pts; },
        })));
      });
    },
    khoa: 'design',
  }, createRoot, act);

  console.log('');
  if (loi.length) {
    console.log(`══ ĐỎ — ${loi.length} phép hỏng ══`);
    for (const l of loi) console.log(`   · ${l}`);
    throw new Error(`check:retouch:nhipve — ${loi.length} phép hỏng`);
  }
  console.log('══ XANH — bốn lớp phủ đều vẽ lại theo NHỊP MÀN HÌNH, và không đánh rơi chấm nào ══');
}

