/**
 * GATE «RETOUCH MƯỢT» — hàng đợi ảnh nhỏ + dải phim lô lớn (mũi 2, 26/08).
 *
 *   npm run check:muot
 *
 * Mỗi ca dưới đây là một bug ĐÃ TÁI HIỆN ĐỎ trước khi sửa; gate giữ cho nó không quay lại.
 *
 *   MU-01  Lỗi của LỚP HIỂN THỊ (một subscriber/một component ném trong lúc thumbnail về) bị
 *          `loadThumbs` dán thành `error: unreadable` LÊN CHÍNH TẤM ẢNH — ảnh lành mang cờ «file
 *          hỏng» vĩnh viễn, ô dải phim đỏ, và lô xuất coi nó là ảnh vỡ. `set()` nằm TRONG cùng
 *          khối `try` với lời gọi mạng, nên mọi ngoại lệ đều bị quy cho cái file.
 *   MU-02  Thêm lô ảnh thứ hai đúng lúc hàng đợi vừa cạn: `thumbsRunning` còn bật (ba thợ đã
 *          thoát, `finally` chưa chạy) nên `loadThumbs()` mới bị chối; lô thứ hai KHÔNG BAO GIỜ
 *          có ảnh nhỏ cho tới thao tác kế tiếp. Cắm thẻ nhớ thứ hai là gặp.
 *   MU-03  Mỗi ảnh nhỏ về là MỘT `set()` → một bản sao `photos` cỡ N và một lượt vẽ lại cả dải
 *          phim ⇒ lấp đầy N ảnh là O(N²). Ghi theo LÔ.
 *   MU-04  Ảnh bị gỡ khỏi thư viện trong lúc ảnh nhỏ của nó còn nằm trong lô chờ ghi ⇒ objectURL
 *          đã tạo phải được NHẢ, không rò.
 *   MU-06  Lưới ảnh ẢO HOÁ từ 200 tấm nhưng KHÔNG kéo vị trí cuộn theo ảnh đang mở: bấm ← →
 *          quá vài hàng là ô đang mở ra khỏi DOM — người dùng bấm phím, màn hình không đổi gì,
 *          và tấm mà phím P sắp gắn cờ thì họ không nhìn thấy. Đúng công việc lưới sinh ra để làm.
 *   MU-07  Dải phim thấp cũng vậy (nhẹ hơn: ô còn trong DOM, chỉ nằm ngoài mép cuộn) — `,`/`.`
 *          chạy tới tấm thứ 200 mà dải vẫn đứng ở tấm thứ nhất.
 *   MU-08  FUZZ TẦNG STORE — 1 200 bước thao tác ngẫu nhiên (hạt cố định) trên store thật, soát
 *          năm bất biến sau MỖI bước. Không phải để «tìm bug hôm nay» mà để bước thứ 1 201 của
 *          một đợt sau không lặng lẽ phá một trong năm điều đó.
 *   MU-09  FUZZ TẦNG GIAO DIỆN — bấm ngẫu nhiên MỌI nút đang bật trên <App> thật + bắn phím tắt
 *          + gõ chữ vào ô nhập rồi bắn phím tắt. Bắt được 26/08: mở bảng Lịch sử là cây React
 *          SẬP TRẮNG (`node?.scrollIntoView(...)` — dấu hỏi bảo vệ `node`, không bảo vệ hàm; và
 *          jsdom không có hàm đó). Lỗi người dùng không gặp, nhưng một màn hình mà gate không mở
 *          nổi là một màn hình không ai canh.
 *   MU-05  `Filmstrip` tra «ảnh này có trong lô đang chọn không» bằng `selectedIds.includes()`
 *          ngay trong `photos.map` ⇒ O(N²) mỗi lượt vẽ sau ⌘A (2000 ảnh = 4 triệu phép so).
 *          `GridView` đã dùng `Set` từ 22/08 với đúng ghi chú này — dải phim bị bỏ quên. NÓI
 *          THẲNG: đo đồng hồ thì cú sửa này không nhanh lên thấy được (2000 ô: 181,5 ms khi chọn
 *          hết vs 181,4 ms khi không chọn gì) — nó cắt một số hạng BẬC HAI, không phải tăng tốc.
 *
 * WHY THIS GATE MEASURES NO MILLISECONDS: jsdom timings drift with machine load, and a randomly red
 * gate is worse than no gate (§P-9 of `docs/BAY-CHUNG.md`). It only counts clock-independent
 * things: `set()` calls, live objectURLs, comparisons. The millisecond ruler is `npm run do:muot`.
 */
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;

/* Sổ objectURL: gate đếm «còn sống» = tạo − nhả. Không có DevTools trong jsdom, và đây là con số
   duy nhất nói được «blob có rò không» mà không phải đoán. */
let daTao = 0;
let daNha = 0;
const dangSong = new Set<string>();
g.URL.createObjectURL = () => {
  daTao += 1;
  const u = `blob:muot/${daTao}`;
  dangSong.add(u);
  return u;
};
g.URL.revokeObjectURL = (u: string) => { daNha += 1; dangSong.delete(u); };

/* ENGINE GIẢ: `/thumb` trả Blob rỗng, chặn sau một CỔNG mở được từ bài kiểm để điều khiển thứ tự. */
let moCong: () => void = () => {};
let congThumb: Promise<void> = new Promise((r) => { moCong = r; });
g.fetch = async (url: string) => {
  if (String(url).includes('/thumb')) await congThumb;
  return {
    ok: true, status: 200, statusText: 'OK',
    headers: { get: () => null },
    blob: async () => ({ size: 0, type: 'image/jpeg' }),
    json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
    text: async () => '',
    arrayBuffer: async () => new ArrayBuffer(0),
    body: null,
    url: String(url),
  };
};
g.window.fetch = g.fetch;

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

const nghi = () => new Promise((r) => setTimeout(r, 0));
/** Chờ tới khi `dieuKien` đúng, tối đa `lan` lượt macrotask — không bao giờ chờ theo đồng hồ. */
async function cho(dieuKien: () => boolean, lan = 4000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) {
    if (dieuKien()) return true;
    await nghi();
  }
  return dieuKien();
}

export async function main() {
  const { useStore } = await import('../../src/store/useStore');

  /** Dọn sạch thư viện giữa hai ca — mỗi ca phải bắt đầu từ số 0 của chính nó. */
  const donKho = () => {
    if (useStore.getState().photoIds.length > 0) useStore.getState().removeAllPhotos();
  };
  const duong = (n: number, tien = 'A') =>
    Array.from({ length: n }, (_, i) => `/tmp/muot/${tien}_${String(i).padStart(4, '0')}.JPG`);

  /* ── MU-01 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-01 · lỗi lớp hiển thị KHÔNG được dán thành «file hỏng» lên ảnh');
  {
    donKho();
    moCong(); // cổng mở sẵn cho ca này
    const paths = duong(6, 'HIENTHI');
    /* Một subscriber ném ĐÚNG MỘT LẦN — mô phỏng một component ném lúc React vẽ lại vì thumbnail
       vừa về (zustand gọi listener đồng bộ ngay trong `set()`, y như React với useSyncExternalStore). */
    let conNem = 1;
    const thoi = useStore.subscribe((st: any) => {
      // Chỉ ném ở lượt ghi MANG THUMBNAIL — `addPhotos` cũng là một `set()`, ném ở đó là làm hỏng
      // chính bước dựng bài kiểm chứ không tái hiện được bug.
      if (conNem > 0 && Object.values(st.photos).some((p: any) => p.thumbUrl)) {
        conNem -= 1;
        throw new Error('lop hien thi nem');
      }
    });
    useStore.getState().addPhotos(paths);
    await cho(() => Object.values(useStore.getState().photos).every((p: any) => p.thumbUrl != null));
    thoi();
    const hong = Object.values(useStore.getState().photos).filter((p: any) => p.error?.kind === 'unreadable');
    check(
      'không tấm nào bị dán `unreadable` vì một ngoại lệ của lớp hiển thị',
      hong.length === 0,
      hong.length ? `${hong.length} tấm bị oan: ${(hong[0] as any).name} — ${(hong[0] as any).error.message?.slice(0, 60)}` : '0 tấm bị oan',
    );
    const thieu = Object.values(useStore.getState().photos).filter((p: any) => !p.thumbUrl);
    check('mọi tấm vẫn có ảnh nhỏ (hàng đợi không đứt vì một cú ném)', thieu.length === 0, `${6 - thieu.length}/6 có thumb`);
  }

  /* ── MU-02 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-02 · thêm lô thứ hai đúng lúc hàng đợi vừa cạn');
  {
    donKho();
    daTao = 0; daNha = 0;
    const lo1 = duong(1, 'LO1');
    const lo2 = duong(4, 'LO2');
    /* Bắn `addPhotos(lo2)` trong MỘT microtask hẹn từ bên trong `set()` của tấm cuối lô 1: lúc
       microtask chạy, ba thợ đã thoát (vòng `find` của thợ chạy đồng bộ ngay sau `set`) nhưng
       `finally { thumbsRunning = false }` thì chưa — đúng khe hở của bug. Không dùng đồng hồ. */
    let daBan = false;
    const thoi = useStore.subscribe((s: any) => {
      if (daBan) return;
      if (Object.values(s.photos).some((p: any) => p.thumbUrl)) {
        daBan = true;
        queueMicrotask(() => useStore.getState().addPhotos(lo2));
      }
    });
    useStore.getState().addPhotos(lo1);
    await cho(() => useStore.getState().photoIds.length === 5);
    await cho(() => Object.values(useStore.getState().photos).every((p: any) => p.thumbUrl != null));
    thoi();
    const thieu = Object.values(useStore.getState().photos).filter((p: any) => p.thumbUrl == null);
    check(
      'lô thứ hai vẫn được lấp ảnh nhỏ (hàng đợi không tự khoá lại)',
      thieu.length === 0,
      thieu.length ? `${thieu.length}/5 tấm đứng trơ: ${(thieu[0] as any).name}` : '5/5 có thumb',
    );
  }

  /* ── MU-03 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-03 · ảnh nhỏ ghi theo LÔ, không phải mỗi tấm một lượt ghi store');
  {
    donKho();
    const N = 160;
    let ghi = 0;
    const thoi = useStore.subscribe((a: any, b: any) => { if (a.photos !== b.photos) ghi += 1; });
    useStore.getState().addPhotos(duong(N, 'LO'));
    await cho(() => Object.values(useStore.getState().photos).every((p: any) => p.thumbUrl != null));
    thoi();
    /* Ngưỡng N/4 chứ không phải con số chính xác: kích thước lô là chi tiết cài đặt, thứ gate
       canh là BẬC — «mỗi tấm một lượt ghi» phải chết hẳn. */
    check(
      `lấp ${N} ảnh nhỏ tốn ≤ ${N / 4} lượt ghi \`photos\` (trước: mỗi tấm một lượt)`,
      ghi <= N / 4,
      `${ghi} lượt ghi cho ${N} ảnh`,
    );
    const co = Object.values(useStore.getState().photos).filter((p: any) => p.thumbUrl).length;
    check('gộp lô KHÔNG làm mất tấm nào', co === N, `${co}/${N}`);
  }

  /* ── MU-04 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-04 · ảnh bị gỡ khi ảnh nhỏ còn trong lô chờ ⇒ objectURL phải được nhả');
  {
    donKho();
    // Cổng đóng lại để giữ mọi `/thumb` treo, gỡ ảnh, rồi mới mở.
    congThumb = new Promise((r) => { moCong = r; });
    daTao = 0; daNha = 0;
    const paths = duong(8, 'GO');
    useStore.getState().addPhotos(paths);
    await nghi();
    useStore.getState().removeAllPhotos(); // gỡ sạch trong lúc mọi /thumb còn treo
    moCong();
    await cho(() => daTao > 0 && daNha >= daTao, 400);
    check(
      'mọi objectURL của ảnh đã gỡ đều được nhả (không rò blob)',
      daTao === 0 || daNha >= daTao,
      `tạo ${daTao} · nhả ${daNha} · còn sống ${daTao - daNha}`,
    );
  }

  /* ── MU-05 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-05 · dải phim tra lô-đang-chọn bằng Set, không phải includes() trong vòng lặp');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { Filmstrip } = await import('../../src/components/Filmstrip');
    const N = 400;
    /* Mảng `selectedIds` TỰ ĐẾM: mỗi lần ai đó chạm vào một phần tử là một phép so. `includes`
       trên mảng thật đọc từng ô qua chỉ số, nên một Proxy đếm `get` là cái cân chính xác. */
    let doc = 0;
    const ids = Array.from({ length: N }, (_, i) => `/tmp/muot/SEL_${i}.JPG`);
    const selectedIds = new Proxy(ids, {
      get(t, k) {
        if (typeof k === 'string' && /^\d+$/.test(k)) doc += 1;
        return (t as any)[k];
      },
    }) as string[];
    const photos = ids.map((id) => ({ id, name: id.slice(-12), thumbUrl: null, rating: 0, cull: 'none' as const }));
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host, { onUncaughtError: (e, info) => { console.log('  SẬP TẠI:', String((e as Error)?.message).slice(0, 80), '←', (info.componentStack ?? '').split('\n').filter(Boolean).slice(0, 7).map((d) => d.trim()).join(' ← ')); } });
    await act(async () => {
      root.render(React.createElement(Filmstrip as any, { photos, photoId: ids[0], selectedIds, onSelect: () => {} }));
    });
    /* Ngưỡng 4·N: một lượt duyệt để dựng Set (N) cộng phần dôi cho chip đếm/nút «chọn tất cả».
       Bản `includes` trong vòng lặp cho ~N²/2 = 80 000 với N=400 — cách ngưỡng hai bậc. */
    check(
      `vẽ dải phim ${N} ảnh với ${N} ảnh đang chọn tốn ≤ ${4 * N} lượt đọc \`selectedIds\` (bản cũ ≈ N²/2)`,
      doc <= 4 * N,
      `${doc} lượt đọc`,
    );
    await act(async () => { root.unmount(); });
    host.remove();
  }

  /* ── MU-06 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-06 · lưới ảo hoá phải kéo ảnh đang mở vào tầm nhìn');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { GridView } = await import('../../src/components/GridView');
    const { cuonVaoTam, hangCuaO } = await import('../../src/lib/cuonVaoTam');

    /* Phần THUẦN trước — nó là chỗ luật sống, và jsdom không có layout để kiểm nó qua DOM. */
    check('đã trong tầm → null (không ghi scrollTop, không cắt cú cuộn trackpad)',
      cuonVaoTam(100, 400, 150, 50, 0) === null);
    check('ô nằm TRÊN tầm → cuộn lên đúng mép ô', cuonVaoTam(300, 400, 120, 50, 0) === 120);
    check('ô nằm DƯỚI tầm → cuộn xuống vừa đủ, không quá', cuonVaoTam(0, 400, 900, 50, 0) === 550);
    check('mép đệm được cộng vào cả hai phía', cuonVaoTam(300, 400, 120, 50, 12) === 108);
    check('ô cao hơn khung → căn mép ĐẦU (phần có viền chọn), không căn mép cuối',
      cuonVaoTam(0, 60, 500, 200, 0) === 500);
    check('khung chưa đo được (0) → null, không đoán', cuonVaoTam(0, 0, 500, 50, 0) === null);
    check('không cuộn ra số âm', cuonVaoTam(999, 400, 0, 50, 30) === 0);
    check('hangCuaO: 0 cột (chưa đo bề ngang) → -1, không Infinity', hangCuaO(10, 0) === -1);
    check('hangCuaO: tấm thứ 13 trong lưới 5 cột là hàng 2', hangCuaO(13, 5) === 2);

    /* Rồi tới cửa THẬT: ô đang mở phải có mặt trong DOM sau khi đổi ảnh bằng phím. */
    donKho();
    const st = () => useStore.getState();
    st().addPhotos(duong(800, 'GRID'));
    st().setGridCell(140);
    st().selectPhoto(st().photoIds[0]);

    const proto = win.HTMLElement.prototype;
    const oldW = Object.getOwnPropertyDescriptor(proto, 'clientWidth');
    const oldH = Object.getOwnPropertyDescriptor(proto, 'clientHeight');
    const oldT = Object.getOwnPropertyDescriptor(proto, 'scrollTop');
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return 1280; } });
    Object.defineProperty(proto, 'clientHeight', { configurable: true, get() { return 800; } });
    /* jsdom không có layout nên `scrollTop` luôn đọc ra 0 — mà đây CHÍNH LÀ thứ cần quan sát.
       Thay bằng một ô nhớ thật trên từng phần tử: nơi gọi ghi gì thì đọc lại đúng thứ đó. */
    Object.defineProperty(proto, 'scrollTop', {
      configurable: true,
      get(this: any) { return this.__cuon ?? 0; },
      set(this: any, v: number) { this.__cuon = v; },
    });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host, { onUncaughtError: (e, info) => { console.log('  SẬP TẠI:', String((e as Error)?.message).slice(0, 80), '←', (info.componentStack ?? '').split('\n').filter(Boolean).slice(0, 7).map((d) => d.trim()).join(' ← ')); } });
    await act(async () => { root.render(React.createElement(GridView)); });
    const oDangMo = () => host.querySelector('[aria-pressed="true"]');
    check('mở tấm đầu: ô đang mở nằm trong DOM', oDangMo() !== null);
    /* Nhảy tới tấm thứ 500 — trong lưới 1280px/ô 140 là ~8 cột, tức hàng ~62, xa ngoài tầm. */
    await act(async () => { st().selectPhoto(st().photoIds[500]); });
    const co = oDangMo();
    check(
      'nhảy tới tấm thứ 500: ô đang mở vẫn nằm trong DOM (lưới đã cuộn theo)',
      co !== null,
      co ? (co.getAttribute('aria-label') ?? '') : 'KHÔNG có ô nào aria-pressed=true — ảnh đang mở vô hình',
    );
    /* Đổi cỡ ô: effect «về đầu lô» của cỡ ô chạy TRƯỚC, effect kéo-vào-tầm chạy SAU và thắng —
       đổi cỡ ô là để nhìn kỹ tấm đang xét, không phải để mất chỗ trong lô 800 ảnh. */
    await act(async () => { st().setGridCell(220); });
    check('đổi cỡ ô: ảnh đang mở vẫn trong tầm (không bị đá về đầu lô)',
      oDangMo() !== null, oDangMo() ? (oDangMo()!.getAttribute('aria-label') ?? '') : 'ô đang mở biến mất');
    await act(async () => { st().setGridCell(140); });

    /* Đối chứng âm: chọn lại chính tấm đang mở thì KHÔNG được ghi lại scrollTop (ghi đè là cắt
       cú cuộn tay của người dùng). */
    const khung: any = host.querySelector('[class*="overflow-y-auto"]');
    const truoc = khung ? khung.scrollTop : -1;
    if (khung) khung.scrollTop = truoc + 37; // người dùng tự cuộn nhích một chút
    await act(async () => { st().selectPhoto(st().photoIds[500]); });
    check('chọn lại đúng tấm đang mở → không ghi đè vị trí cuộn tay',
      khung !== null && khung.scrollTop === truoc + 37, khung ? String(khung.scrollTop) : 'không tìm thấy khung');

    await act(async () => { root.unmount(); });
    host.remove();
    if (oldW) Object.defineProperty(proto, 'clientWidth', oldW);
    if (oldH) Object.defineProperty(proto, 'clientHeight', oldH);
    if (oldT) Object.defineProperty(proto, 'scrollTop', oldT); else delete (proto as any).scrollTop;
    donKho();
  }

  /* ── MU-07 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-07 · dải phim thấp kéo ô đang mở vào tầm nhìn');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { Filmstrip } = await import('../../src/components/Filmstrip');
    const N = 300;
    const ids = Array.from({ length: N }, (_, i) => `/tmp/muot/STRIP_${i}.JPG`);
    const photos = ids.map((id) => ({ id, name: id.slice(-14), thumbUrl: null, rating: 0, cull: 'none' as const }));
    /* `scrollIntoView` không có trong jsdom (xem ghi chú cùng tên ở `GridView.tsx`) — cài một
       bản ghi sổ để bài kiểm thấy được component gọi nó lên ĐÚNG ô nào. */
    const daGoi: Element[] = [];
    (win.HTMLElement.prototype as any).scrollIntoView = function (this: Element) { daGoi.push(this); };
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host, { onUncaughtError: (e, info) => { console.log('  SẬP TẠI:', String((e as Error)?.message).slice(0, 80), '←', (info.componentStack ?? '').split('\n').filter(Boolean).slice(0, 7).map((d) => d.trim()).join(' ← ')); } });
    const ve = (photoId: string) =>
      act(() => { root.render(React.createElement(Filmstrip as any, { photos, photoId, selectedIds: [], onSelect: () => {} })); });
    await ve(ids[0]);
    daGoi.length = 0;
    await ve(ids[250]);
    const o = daGoi[daGoi.length - 1] as HTMLElement | undefined;
    check(
      'đổi sang tấm thứ 250: dải phim kéo đúng ô đó vào tầm nhìn',
      !!o && (o.getAttribute('aria-label') ?? o.closest('[aria-label]')?.getAttribute('aria-label') ?? '').includes('STRIP_250'),
      o ? (o.getAttribute('aria-label') ?? '(không có aria-label)') : 'KHÔNG gọi scrollIntoView lần nào',
    );
    daGoi.length = 0;
    await ve(ids[250]); // vẽ lại với CÙNG ảnh đang mở
    check('vẽ lại mà không đổi ảnh → không cuộn lần nữa (đối chứng âm)', daGoi.length === 0, `${daGoi.length} lần`);
    await act(async () => { root.unmount(); });
    host.remove();
    delete (win.HTMLElement.prototype as any).scrollIntoView;
  }

  /* ── MU-08 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-08 · fuzz tầng store: 1 200 bước, năm bất biến soát sau mỗi bước');
  {
    donKho();
    const st = () => useStore.getState() as any;
    const loi: string[] = [];
    /* FIXED SEED + a hand-written generator: `Math.random()` is a randomly red gate waiting to happen
       (§P-9 of `docs/BAY-CHUNG.md`). Same seed ⇒ same action sequence ⇒ a red run reproduces with one command. */
    let hat = 20260826;
    const rnd = () => { hat = (hat * 1103515245 + 12345) & 0x7fffffff; return hat / 0x7fffffff; };
    const lay = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
    const motId = () => { const ids = st().photoIds; return ids.length ? lay(ids) : null; };
    let dem = 0;
    const viec: [string, () => void][] = [
      ['addPhotos', () => st().addPhotos([`/f/${(dem += 1)}_ảnh 🎉 #1.JPG`, `/f/${dem}_b.JPG`])],
      ['addPhotos trùng', () => { const i = motId(); if (i) st().addPhotos([i, i]); }],
      ['selectPhoto', () => { const i = motId(); if (i) st().selectPhoto(i); }],
      ['selectPhotoBy ±', () => st().selectPhotoBy(rnd() < 0.5 ? 1 : -1)],
      ['toggleSelected', () => { const i = motId(); if (i) st().toggleSelected(i, rnd() < 0.5); }],
      ['selectRangeTo', () => { const i = motId(); if (i) st().selectRangeTo(i); }],
      ['selectAllVisible', () => st().selectAllVisible()],
      ['clearSelection', () => st().clearSelection()],
      ['removePhoto', () => { const i = motId(); if (i) st().removePhoto(i); }],
      ['removeSelectedPhotos', () => st().removeSelectedPhotos()],
      ['removeAllPhotos', () => { if (rnd() < 0.2) st().removeAllPhotos(); }],
      ['setParam drag', () => st().setParam('color.exposure', rnd() * 2 - 1, 'drag')],
      ['setParam commit', () => st().setParam('skin.smooth', rnd(), 'commit')],
      ['undo', () => st().undo()],
      ['redo', () => st().redo()],
      ['setSection', () => st().setSection(lay(['color', 'portrait', 'makeup', 'reshape', 'lut', 'bg', 'crop', 'design', 'ai']))],
      ['setStripFilter', () => st().setStripFilter(lay(['all', 'unset', 'pick', 'reject', 'rated', 'edited']))],
      ['setStripSort', () => st().setStripSort(lay(['added', 'name', 'rating']), rnd() < 0.5)],
      ['setCull', () => { const t2 = st().cullTargetIds(); if (t2.length) st().setCull(t2, lay(['none', 'pick', 'reject'])); }],
      ['togglePick', () => { const t2 = st().cullTargetIds(); if (t2.length) st().togglePick(t2); }],
      ['toggleReject', () => { const t2 = st().cullTargetIds(); if (t2.length) st().toggleReject(t2); }],
      ['setRating', () => { const i = motId(); if (i) st().setRating(i, Math.floor(rnd() * 6)); }],
      ['setGridMode', () => st().setGridMode(rnd() < 0.5)],
      ['setStripExpanded', () => st().setStripExpanded(rnd() < 0.5)],
      ['setZoom', () => st().setZoom(rnd() * 8)],
      ['setPan', () => st().setPan({ x: rnd() * 100 - 50, y: rnd() * 100 - 50 })],
      ['startBlankCanvas', () => { if (rnd() < 0.25) st().startBlankCanvas({ w: 1200, h: 1600, background: { kind: 'solid', color: '#ffffff' } }); }],
      ['reloadPhoto', () => { const i = motId(); if (i) st().reloadPhoto(i); }],
      ['setExportOpen', () => st().setExportOpen(rnd() < 0.5)],
      ['pasteEdits', () => st().pasteEdits()],
      ['setViewMode', () => st().setViewMode(lay(['after', 'split', 'ab', 'orig']))],
    ];
    const SO = 1200;
    for (let i = 0; i < SO && loi.length < 6; i += 1) {
      const [ten, f] = lay(viec);
      try { f(); await nghi(); } catch (e) { loi.push(`bước ${i} «${ten}» NÉM: ${e instanceof Error ? e.message : String(e)}`); continue; }
      const x = st();
      const dau = `bước ${i} «${ten}»`;
      if (x.photoId !== null && !x.photos[x.photoId]) loi.push(`${dau}: photoId trỏ vào ảnh không tồn tại`);
      if (Object.keys(x.photos).length !== x.photoIds.length) loi.push(`${dau}: photos(${Object.keys(x.photos).length}) ≠ photoIds(${x.photoIds.length})`);
      if (new Set(x.photoIds).size !== x.photoIds.length) loi.push(`${dau}: photoIds có id trùng`);
      for (const id of x.selectedIds) if (!x.photos[id]) { loi.push(`${dau}: selectedIds giữ một id đã gỡ`); break; }
      if (x.historyIndex < -1 || x.historyIndex > x.history.length) loi.push(`${dau}: historyIndex=${x.historyIndex} ngoài [−1, ${x.history.length}]`);
    }
    check(`${SO} bước ngẫu nhiên (hạt 20260826): năm bất biến của thư viện đứng vững`,
      loi.length === 0, loi.length ? loi.slice(0, 3).join(' | ') : 'không vi phạm');
    donKho();
  }

  /* ── MU-09 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('MU-09 · fuzz tầng giao diện: bấm ngẫu nhiên mọi nút của <App>, cây phải sống');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { bamTrai } = await import('../cut/dom-that');
    const { App } = await import('../../src/App');
    const st = () => useStore.getState() as any;

    donKho();
    moCong();
    st().addPhotos(Array.from({ length: 24 }, (_, k) => `/fz/IMG_${k}_🎉.JPG`));
    // Khai kiểu tường minh: `win` là `any`, nên `host` cũng thành `any` và `querySelectorAll<T>`
    // trở thành «lời gọi không kiểu» — tsc từ chối tham số kiểu ở đó (TS2347).
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host, { onUncaughtError: (e, info) => { console.log('  SẬP TẠI:', String((e as Error)?.message).slice(0, 80), '←', (info.componentStack ?? '').split('\n').filter(Boolean).slice(0, 7).map((d) => d.trim()).join(' ← ')); } });
    await act(async () => { root.render(React.createElement(App)); });
    st().selectPhoto(st().photoIds[0]);
    await act(async () => {});

    let hat = 5;
    const rnd = () => { hat = (hat * 1103515245 + 12345) & 0x7fffffff; return hat / 0x7fffffff; };
    const lay = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];

    /* Nút KHÔNG bấm, mỗi nhóm một lý do vật lý — không phải để né bug:
         · hộp thoại file của hệ điều hành: ở jsdom chúng chỉ ném «không có Tauri»;
         · công tắc đổi workspace: bảng phím và mã của Cut/Download nằm ngoài vùng mũi này, và
           `listen()` không có rào `__TAURI_INTERNALS__` bên Download giết cả tiến trình. */
    const NE = /Add photos|Thêm ảnh|photo folder|thư mục ảnh|Reveal|Hiện trong Finder|Choose|Chọn thư mục|Fast ?Cut|Download|Tải về|Retouch/i;
    const NUT = 'button:not([disabled]), [role="option"], [role="menuitem"]';
    const PHIM = ['z', 'a', 'e', 'o', ',', '.', 'p', 'x', 'u', 'g', 'h', 'f', 'b', 'ArrowLeft', 'ArrowRight', 'Escape', 'Enter', '1', '2', '3', '4', '5', '9'];

    const loi: string[] = [];
    const daBam = new Set<string>();
    /* Vết ba thao tác gần nhất — khi cây sập, tên nút/phím cuối là manh mối duy nhất còn lại. */
    const vet: string[] = [];
    const SO = 400;
    for (let i = 0; i < SO && loi.length < 5; i += 1) {
      const kieu = rnd();
      try {
        if (kieu < 0.55) {
          const nut = [...host.querySelectorAll<HTMLElement>(NUT)].filter(
            (n) => !NE.test(`${n.getAttribute('aria-label') ?? ''} ${n.getAttribute('title') ?? ''} ${n.textContent ?? ''}`),
          );
          if (nut.length === 0) { loi.push(`bước ${i}: không còn nút nào bấm được`); break; }
          const n = lay(nut);
          daBam.add((n.getAttribute('aria-label') ?? n.textContent ?? n.tagName).slice(0, 40));
          vet.push(`bấm «${(n.getAttribute('aria-label') ?? n.textContent ?? n.tagName).slice(0, 40)}»`);
          await act(async () => { bamTrai(win, n); });
        } else if (kieu < 0.85) {
          const k = lay(PHIM);
          vet.push(`phím ${k}`);
          await act(async () => {
            win.dispatchEvent(new win.KeyboardEvent('keydown', {
              key: k,
              code: /^[0-9]$/.test(k) ? `Digit${k}` : k.length === 1 ? `Key${k.toUpperCase()}` : k,
              metaKey: rnd() < 0.3, shiftKey: rnd() < 0.3, bubbles: true, cancelable: true,
            }));
          });
        } else {
          /* CỬA «ĐANG GÕ CHỮ» (RT-01) kiểm bằng thao tác thật, không bằng gọi hàm: tiêu điểm vào
             một ô nhập bất kỳ đang có trên màn hình, bắn phím «3», tab KHÔNG được đổi. */
          const o = [...host.querySelectorAll<HTMLElement>('input[type="text"], input:not([type]), textarea, [contenteditable="true"]')];
          if (o.length) {
            const el = lay(o);
            el.focus();
            const tabTruoc = st().section;
            await act(async () => {
              el.dispatchEvent(new win.KeyboardEvent('keydown', { key: '3', code: 'Digit3', bubbles: true, cancelable: true }));
            });
            if (st().section !== tabTruoc) {
              loi.push(`bước ${i}: gõ «3» trong <${el.tagName}> mà tab đổi ${tabTruoc}→${st().section}`);
            }
          }
        }
      } catch (e) {
        loi.push(`bước ${i} NÉM: ${e instanceof Error ? e.message.slice(0, 110) : String(e)} — vết: ${vet.slice(-4).join(' → ')}`);
      }
      const n = host.querySelectorAll('*').length;
      if (n < 50) { loi.push(`bước ${i}: cây React sập còn ${n} node`); break; }
      if (st().photoId !== null && !st().photos[st().photoId]) loi.push(`bước ${i}: photoId trỏ vào ảnh không tồn tại`);
    }
    check(`${SO} bước bấm/gõ ngẫu nhiên chạm ${daBam.size} nút khác nhau: cây <App> không sập, phím tắt không cướp phím của ô nhập`,
      loi.length === 0, loi.length ? loi.slice(0, 3).join(' | ') : `${daBam.size} nút`);
    await act(async () => { root.unmount(); });
    host.remove();
    donKho();
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:muot ĐỎ — ${failed} ca hỏng`);
}
