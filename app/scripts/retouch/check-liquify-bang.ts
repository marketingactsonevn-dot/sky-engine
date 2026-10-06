/**
 * GATE `check:retouch:bang` — ĐÓNG BĂNG / RÃ BĂNG của «Nắn tay» (RS-02, 18/09), phía GIAO DIỆN.
 *
 * ==========================================================================================
 * NÓ HỎI BỐN CÂU, MỖI CÂU MỘT CHỖ HỎNG IM LẶNG
 * ==========================================================================================
 *  LB-1x · NÉT CHỐT RA CÓ ĐÚNG LÀ NÉT CANH KHÔNG. Cọ thật, con trỏ thật (đường `useNetVe` dùng
 *          chung): cầm `freeze` rồi kéo ⇒ `onChange` nhận một nét `mode: 'freeze'` với
 *          `strength 100 · reverse false · flow 0` DÙ store đang để Amount 25 / Reverse bật /
 *          Flow 60 — engine không đọc ba số ấy ở nét canh, và «Freeze 25» trong preset là một con
 *          số nói dối.
 *  LB-2x · VÙNG BĂNG VẼ RA CÓ ĐÚNG THỨ TỰ KHÔNG. `<mask>` phải phát lại các nét canh theo thứ tự
 *          danh sách — trắng/đen/trắng cho băng → rã → băng — bỏ qua nét nắn và nét đã tắt. Hai
 *          lớp mờ không thứ tự (kiểu `MaskOverlay`) sẽ XANH ở «có vẽ» mà SAI ở «băng lại sau khi
 *          rã».
 *  LB-3x · «GỠ HẾT BĂNG» · UNDO · REDO. `dropGuardStrokes` giữ nguyên nét nắn và thứ tự; qua
 *          store thật thì một commit = một bước ⌘Z, và ⇧⌘Z trả lại.
 *  LB-4x · CÔNG THỨC LƯU CÓ MANG NÉT CANH KHÔNG. `toPlainParams` — thứ đi sang engine và vào
 *          preset — phải còn nguyên `mode: 'freeze'`.
 *
 * ĐỐI CHỨNG DƯƠNG (LB-10): cùng một cú kéo với `push` phải ra một nét `push` mang ĐÚNG Amount /
 * Reverse / Flow của store, và KHÔNG có vùng băng nào trên màn. Thiếu nó thì LB-11 xanh cả khi
 * lớp phủ ghi cứng 100/false/0 cho MỌI kiểu.
 *
 * Chạy qua run-vite (component kéo theo store + i18n + token):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-liquify-bang.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.localStorage = g.window.localStorage;

/* rAF tự cầm — cùng khuôn `check-nhip-ve.ts`: nét nháp chỉ vẽ lại khi ta nhả khung. */
const hangKhung: Array<{ id: number; cb: (t: number) => void }> = [];
let idKhung = 0;
g.window.requestAnimationFrame = (cb: any) => { idKhung += 1; hangKhung.push({ id: idKhung, cb }); return idKhung; };
g.window.cancelAnimationFrame = (id: any) => {
  const i = hangKhung.findIndex((k) => k.id === id);
  if (i >= 0) hangKhung.splice(i, 1);
};
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;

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
win.PointerEvent.prototype.getCoalescedEvents = function (this: any) { return this.__goi ?? [this]; };

/** Con trực tiếp của một phần tử, ĐÃ có kiểu — `win.document` của jsdom là `any` nên `Array.from`
 *  trên nó ra `unknown[]`. */
const conCua = (el: Element): Element[] => Array.from(el.children) as Element[];

const loi: string[] = [];
const bao = (ma: string, dat: boolean, chiTiet: string) => {
  console.log(`${dat ? '  ✓' : '  ✗'} ${ma} — ${chiTiet}`);
  if (!dat) loi.push(`${ma}: ${chiTiet}`);
};

export async function main() {
  const React = (await import('react')).default;
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { LiquifyOverlay } = await import('../../src/components/LiquifyOverlay');
  const { useToolStore } = await import('../../src/store/useToolStore');
  const { useStore } = await import('../../src/store/useStore');
  const { dropGuardStrokes, isGuardMode } = await import('../../src/lib/brushStrokes');
  const { toPlainParams } = await import('../../src/lib/types');
  const { datLaiKhoaKhungXem } = await import('../../src/components/canvas/khoaKhungXem');

  console.log('\n══ GATE ĐÓNG BĂNG / RÃ BĂNG — check:retouch:bang ══');

  /* Ba số CỐ Ý khác mặc định của nét canh, để «ghi đúng 100/false/0» không thể xanh nhờ trùng.
     `Flow` 60 mà phép đo vẫn tất định: cả `push` lẫn cọ băng đều TẮT đồng hồ Flow (lớp phủ đưa
     `flow = 0` xuống bộ thu nét), nên không dấu nào sinh ra theo thời gian thật. */
  await act(async () => {
    useToolStore.setState({
      liquifyFlow: 60, liquifySpacing: 0.45, liquifyStrength: 25, liquifyReverse: true,
    });
  });

  const nhaKhung = async () => {
    const lo = hangKhung.splice(0, hangKhung.length);
    await act(async () => { for (const k of lo) k.cb(1); });
  };
  const dat = (el: Element, type: string, x: number, y: number, dangKeo: boolean) => {
    el.dispatchEvent(new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win,
      pointerId: 1, button: 0, buttons: dangKeo ? 1 : 0,
      clientX: HOP.left + x, clientY: HOP.top + y,
    }));
  };

  /** Gắn lớp phủ thật với `mode` + `strokes` cho trước; trả về chỗ đọc nét chốt + chỗ gỡ. */
  async function gan(mode: string, strokes: any[]) {
    datLaiKhoaKhungXem();
    hangKhung.length = 0;
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const so: { chot: any[] | null } = { chot: null };
    await act(async () => {
      root.render(React.createElement(LiquifyOverlay, {
        left: 0, top: 0, drawW: W, drawH: H, mode: mode as any, radius: 0.05, strength: 25,
        strokes, onChange: (next: any[]) => { so.chot = next; },
      }));
    });
    const svg = host.querySelector('svg[role="application"]') as Element | null;
    return {
      host, svg, so,
      go: async () => { await act(async () => { root.unmount(); }); host.remove(); },
    };
  }

  async function keo(svg: Element) {
    await act(async () => { dat(svg, 'pointerdown', 400, 300, true); });
    for (let i = 1; i <= 20; i += 1) {
      await act(async () => { dat(win.document.body, 'pointermove', 400 - i * 7, 300 + i * 2, true); });
    }
    await nhaKhung();
  }
  async function nha() {
    await act(async () => { dat(win.document.body, 'pointerup', 400 - 20 * 7, 340, false); });
    await nhaKhung();
  }

  let chamPush = -1;

  /* ── LB-10 · ĐỐI CHỨNG DƯƠNG: `push` mang đúng ba số của store, không có vùng băng ───────── */
  {
    const m = await gan('push', []);
    if (!m.svg) { bao('LB-10', false, 'KHÔNG gắn được lớp phủ'); return ketThuc(); }
    await keo(m.svg);
    const bangKhiKeo = m.host.querySelector('[data-liquify-frozen]');
    await nha();
    const net = m.so.chot?.[m.so.chot.length - 1];
    chamPush = net ? net.points.length / 2 : -1;
    bao('LB-10', !!net && net.mode === 'push' && net.strength === 25 && net.reverse === true
      && bangKhiKeo === null,
      `ĐỐI CHỨNG DƯƠNG — cầm push: nét chốt ${JSON.stringify(net && { mode: net.mode, strength: net.strength, reverse: net.reverse, flow: net.flow })}`
      + ` · vùng băng trên màn: ${bangKhiKeo ? 'CÓ' : 'không'}`);
    await m.go();
  }

  /* ── LB-11/12 · cầm `freeze` rồi kéo ─────────────────────────────────────────────────────── */
  {
    const m = await gan('freeze', []);
    await keo(m.svg!);
    /* ĐANG KÉO: vùng băng hiện NGAY (nét sống đứng cuối mặt nạ), và đường mảnh của cọ nắn thì
       không — vẽ cả hai là che vùng băng bằng chính đường đi của nó. */
    const mask = m.host.querySelector('[data-liquify-frozen] mask') as Element | null;
    const hinhSong: Element[] = mask ? conCua(mask).slice(1) : [];
    const mauSong = hinhSong.map((e) => e.getAttribute('stroke') ?? e.getAttribute('fill'));
    const duongManh = (Array.from(m.svg!.querySelectorAll('path')) as Element[])
      .filter((p) => p.getAttribute('stroke-width') === '3').length;
    bao('LB-12', hinhSong.length === 1 && mauSong[0] === '#fff' && duongManh === 0,
      `đang kéo cọ băng ⇒ mặt nạ có ${hinhSong.length} hình sống màu ${mauSong.join(',')} · đường mảnh: ${duongManh}`);
    await nha();
    const net = m.so.chot?.[m.so.chot.length - 1];
    bao('LB-11', !!net && net.mode === 'freeze' && net.strength === 100 && net.reverse === false
      && net.flow === 0 && net.enabled === true && net.radius === 0.05
      && net.points.length / 2 === chamPush && chamPush >= 2,
      `cầm freeze (store: Amount 25 · Reverse BẬT · Flow 60): cùng cú kéo ra ${chamPush} chấm như push — đồng hồ Flow không bơm thêm; nét chốt ${JSON.stringify(net && { mode: net.mode, strength: net.strength, reverse: net.reverse, flow: net.flow, cham: net.points.length / 2 })}`);
    await m.go();
  }

  /* ── LB-2x · mặt nạ phát lại ĐÚNG THỨ TỰ ─────────────────────────────────────────────────── */
  const N = (mode: string, x: number, enabled = true) => ({
    mode, radius: 0.05, strength: 100, enabled, points: [x, 0.4, x + 0.1, 0.5],
    reverse: false, spacing: 0.45, flow: 0,
  });
  const chuoi = [N('freeze', 0.2), N('push', 0.3), N('thaw', 0.25), N('freeze', 0.22),
    N('freeze', 0.6, false)];
  {
    const m = await gan('push', chuoi);
    const vung = m.host.querySelector('[data-liquify-frozen]') as Element | null;
    const mask = (vung?.querySelector('mask') ?? null) as Element | null;
    const con: Element[] = mask ? conCua(mask) : [];
    const nen = con[0];
    const mau = con.slice(1).map((e) => e.getAttribute('stroke') ?? e.getAttribute('fill'));
    bao('LB-20', nen?.tagName.toLowerCase() === 'rect' && nen.getAttribute('fill') === '#000'
      && mau.join(',') === '#fff,#000,#fff',
      `băng → (đẩy) → rã → băng → (băng ĐÃ TẮT) ⇒ mặt nạ: nền ${nen?.getAttribute('fill')} rồi ${mau.join(' → ')}`
      + ` (phải là #fff → #000 → #fff; nét đẩy và nét tắt không được vào)`);
    const to = vung ? conCua(vung).find((e) => e.tagName.toLowerCase() === 'rect') : null;
    const id = mask?.getAttribute('id') ?? '';
    bao('LB-21', !!to && id.length > 0 && !id.includes(':') && to.getAttribute('mask') === `url(#${id})`,
      `lớp màu đổ qua đúng mặt nạ ấy: id «${id}» · mask=«${to?.getAttribute('mask')}»`);
    bao('LB-22', vung?.getAttribute('data-liquify-frozen') === '3'
      && vung?.getAttribute('pointer-events') === 'none',
      `đếm 3 nét canh đang bật · vùng băng không ăn con trỏ (pointer-events=${vung?.getAttribute('pointer-events')})`);
    await m.go();
  }

  /* ── LB-3x · «Gỡ hết băng» + undo/redo qua store thật ────────────────────────────────────── */
  {
    const sach = dropGuardStrokes(chuoi);
    bao('LB-30', sach !== chuoi && sach.length === 1 && sach[0] === chuoi[1]
      && ['freeze', 'thaw'].every(isGuardMode) && !['push', 'erase', 'smooth', ''].some(isGuardMode),
      `gỡ băng: ${chuoi.length} nét → ${sach.length} nét (${sach.map((s) => s.mode).join(',')}), mảng mới, nét nắn giữ nguyên đối tượng`);

    useStore.getState().removeAllPhotos();
    useStore.getState().addPhotos(['/bang/IMG_1.jpg']);
    useStore.getState().selectPhoto(useStore.getState().photoIds[0]);
    const doc = () => ((useStore.getState().photos[useStore.getState().photoIds[0]].params as any)
      .liquify.strokes as any[]).map((s) => s.mode).join(',');
    const ghi = async (v: any[]) => {
      useStore.getState().setParam('liquify.strokes' as any, v as any, 'commit');
      await Promise.resolve();
    };
    await ghi([chuoi[0]]);
    await ghi([chuoi[0], chuoi[1]]);
    await ghi([chuoi[0], chuoi[1], chuoi[2]]);
    const day = doc();
    await ghi(dropGuardStrokes((useStore.getState().photos[useStore.getState().photoIds[0]].params as any).liquify.strokes));
    const sauGo = doc();
    useStore.getState().undo();
    const sauUndo = doc();
    useStore.getState().undo();
    const sauUndo2 = doc();
    useStore.getState().redo();
    useStore.getState().redo();
    const sauRedo = doc();
    bao('LB-31', day === 'freeze,push,thaw' && sauGo === 'push' && sauUndo === 'freeze,push,thaw'
      && sauUndo2 === 'freeze,push' && sauRedo === 'push',
      `«${day}» —gỡ băng→ «${sauGo}» —⌘Z→ «${sauUndo}» —⌘Z→ «${sauUndo2}» —⇧⌘Z×2→ «${sauRedo}»`);

    /* ── LB-40 · công thức đi sang engine / vào preset ───────────────────────────────────── */
    useStore.getState().undo();
    const plain = toPlainParams(useStore.getState().photos[useStore.getState().photoIds[0]].params) as any;
    const luu = JSON.parse(JSON.stringify(plain)).liquify.strokes as any[];
    bao('LB-40', luu.length === 3 && luu[0].mode === 'freeze' && luu[2].mode === 'thaw'
      && luu[0].points.length === 4 && luu[0].radius === 0.05,
      `toPlainParams → JSON → liquify.strokes: ${luu.map((s) => s.mode).join(',')} (điểm + bán kính còn nguyên)`);
    useStore.getState().removeAllPhotos();
  }

  return ketThuc();
}

function ketThuc() {
  console.log('');
  if (loi.length) {
    console.log(`══ ĐỎ — ${loi.length} mục ══`);
    for (const l of loi) console.log(`   · ${l}`);
    throw new Error(`check:retouch:bang — ${loi.length} mục đỏ`);
  }
  console.log('══ XANH — cọ băng chốt đúng nét canh, vùng băng vẽ đúng thứ tự, gỡ băng là một bước undo ══');
}
