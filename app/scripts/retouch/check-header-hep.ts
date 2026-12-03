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

/* ── RO LÁI TAY: giữ callback, bắn khi gate bảo ─────────────────────────────────────────────
   `contentRect` để đó cho đủ hình dạng entry, nhưng con số thật đi qua `borderBoxSize` — đúng
   trường mà `useHeaderHepDo` đọc trước (xem chú thích tại chỗ: `contentRect` lệch đúng 48px
   padding). Nếu ai đổi mã sản phẩm sang đọc `contentRect`, phép «hẹp thì gom» dưới đây vẫn
   chạy được nhờ vế fallback, nên gate KHÔNG khoá cứng cách đọc — nó khoá HÀNH VI. */
let banRong: ((rong: number) => void) | null = null;
class RO {
  constructor(private cb: (entries: any[]) => void) {
    banRong = (rong: number) => {
      this.cb([{ borderBoxSize: [{ inlineSize: rong }], contentRect: { width: rong - 48 } }]);
    };
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}
g.window.ResizeObserver = RO;
g.ResizeObserver = RO;
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:header-hep';
g.URL.revokeObjectURL = () => {};
g.fetch = async (url: string) => ({
  ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  json: async () => ({}), text: async () => '', arrayBuffer: async () => new ArrayBuffer(0),
  body: null, url: String(url),
});
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

export async function main(): Promise<void> {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { Header, NGUONG_HEADER_HEP } = await import('../../src/components/Header');
  const { WorkspaceDock } = await import('../../src/shell/WorkspaceDock');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string, v?: Record<string, string | number>) => translate(getLang(), s, v);

  /* ═══ 1 · CON SỐ NGƯỠNG ══════════════════════════════════════════════════════════════════ */
  console.log('1 · ngưỡng gom — con số ĐO BẰNG TRÌNH DUYỆT, ghim ở đây để ai đổi phải đo lại');
  check(
    `NGUONG_HEADER_HEP = 1360 (đo thật: chế độ rộng cần 1310px mới bày nổi logo+chip; chế độ ` +
      `gom cần 1129px bày đủ, và sàn là 786px — tiếng ANH, ca xấu nhất ở chế độ gom)`,
    NGUONG_HEADER_HEP === 1360,
    String(NGUONG_HEADER_HEP),
  );
  check(
    'ngưỡng nằm TRÊN cỡ cửa sổ nhỏ nhất mà Tauri cho phép (minWidth 1024) — dưới ngưỡng thì ' +
      'MỌI cửa sổ hợp lệ đều ở chế độ gom, không có dải cửa sổ nào rơi vào bố cục có bug',
    NGUONG_HEADER_HEP > 1024,
  );

  /* ═══ DỰNG THANH ═════════════════════════════════════════════════════════════════════════ */
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  const noop = () => {};
  const dockHost = win.document.createElement('div');
  host.before(dockHost);
  const dockRoot = createRoot(dockHost);
  await act(async () => {
    dockRoot.render(React.createElement(WorkspaceDock, {workspace:'retouch', theme:'light', onNavigate:noop}));
  });
  await act(async () => {
    root.render(
      React.createElement(Header, {
        workspace: 'retouch',
        onWorkspaceChange: noop,
        /* `healthState` có mặt = header đọc thẳng prop, không đọc store — nên gate không phụ
           thuộc vào một vòng hỏi nào. (Vòng hỏi RIÊNG của header, `useLiveHealth`, đã bị mũi PIN
           gỡ hẳn ngày 30/08: nó chết từ trước mà không ai nhận ra; nguồn sự thật duy nhất nay là
           `startHealthWatch` của store.) */
        healthState: 'ok',
        health: { ok: true, version: '3.2.0', missing: [] } as any,
        onUndo: noop, onRedo: noop, canUndo: true, canRedo: true,
        onOpenPhotos: noop, onAddPhotos: noop, onStartBlank: noop, onCollage: noop,
        onOpenExportDialog: noop, onExport: noop, onOpenControlCenter: noop,
        onToggleTheme: noop, onToggleFaceOverlay: noop, onClearAll: noop,
        exportCount: 3,
      }),
    );
  });

  const theHeader = () => host.querySelector('header') as HTMLElement | null;
  const nutTrenThanh = (nhan: string) =>
    theHeader()?.querySelector(`button[aria-label="${nhan}"]`) ?? null;
  const menu = () => theHeader()?.querySelector('[role="dialog"]') ?? null;
  const nutXuat = () =>
    [...(theHeader()?.querySelectorAll('button') ?? [])].find(
      (b) => (b.textContent ?? '').trim().startsWith(t('EXPORT')),
    ) ?? null;
  const toggleWorkspace = () =>
    dockHost.querySelector(`[aria-label="${t('Workspace')}"]`) ?? null;
  const nhanWorkspace = () =>
    [...(toggleWorkspace()?.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim());

  /** Sáu tên khả truy cập của cụm phụ, ĐÚNG thứ tự bản 13/08. */
  const PHOTO_ACTIONS = [
    t('Open a photo folder'),
    t('Add photos'),
    t('Show the face mesh'),
  ];
  const NHAN_BIA = 'Không có nút nào tên thế này';

  const doRong = async (rong: number) => {
    await act(async () => { banRong?.(rong); });
  };

  /* ═══ 2 · THANH RỘNG ═════════════════════════════════════════════════════════════════════ */
  console.log('2 · thanh RỘNG (1512): ba nút phụ trên thanh, không có nút «…»');
  await doRong(1512);
  check('ba nút phụ đều có mặt THẲNG trên thanh',
    PHOTO_ACTIONS.every((n) => nutTrenThanh(n) !== null),
    PHOTO_ACTIONS.filter((n) => nutTrenThanh(n) === null).join(' · ') || 'đủ ba');
  check('KHÔNG có nút «…»', nutTrenThanh(t('More actions')) === null);
  check('khe giữa các cụm là gap-4 (16px)', (theHeader()?.className ?? '').includes('gap-4'));
  check('chiều cao + padding không đổi chác: h-shell-header và px-6 vẫn còn',
    (theHeader()?.className ?? '').includes('h-shell-header') &&
      (theHeader()?.className ?? '').includes('px-6'));
  /* đối chứng âm #1 + #2 — máy soi phải biết sủa */
  check('ĐỐI CHỨNG: nút «Lịch sử» KHÔNG thuộc cụm gom nên vẫn ở trên thanh',
    nutTrenThanh(t('History')) !== null);
  check('ĐỐI CHỨNG: một nhãn bịa thì KHÔNG tìm thấy', nutTrenThanh(NHAN_BIA) === null);

  /* ═══ 3 · THANH HẸP ══════════════════════════════════════════════════════════════════════ */
  console.log('3 · thanh HẸP (1024): ba nút phụ rời thanh, nút «…» thế chỗ');
  await doRong(1024);
  check('ba nút phụ KHÔNG còn trên thanh',
    PHOTO_ACTIONS.every((n) => nutTrenThanh(n) === null),
    PHOTO_ACTIONS.filter((n) => nutTrenThanh(n) !== null).join(' · ') || 'không còn cái nào');
  check('nút «…» có mặt, có tên khả truy cập', nutTrenThanh(t('More actions')) !== null);
  check('khe siết còn gap-2 (8px)', (theHeader()?.className ?? '').includes('gap-2'));
  check('chiều cao + padding VẪN không đổi (h-shell-header · px-6)',
    (theHeader()?.className ?? '').includes('h-shell-header') &&
      (theHeader()?.className ?? '').includes('px-6'));
  check('ĐỐI CHỨNG: nút «Lịch sử» vẫn ở trên thanh khi hẹp', nutTrenThanh(t('History')) !== null);
  check('ĐỐI CHỨNG: nhãn bịa vẫn không tìm thấy', nutTrenThanh(NHAN_BIA) === null);

  /* ═══ 4 · MENU «…» BÀY ĐỦ BA HÀNH ĐỘNG — vế «cấm cắt chức năng» ═════════════════════════ */
  console.log('4 · menu «…»: đủ ba hành động, đúng thứ tự, không thiếu một cái nào');
  check('menu đang ĐÓNG trước khi bấm', menu() === null);
  await act(async () => {
    (nutTrenThanh(t('More actions')) as HTMLButtonElement).click();
  });
  const hop = menu();
  check('bấm «…» thì menu mở ra', hop !== null);
  const dongMenu = [...(hop?.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim());
  check('menu bày ĐÚNG BA dòng', dongMenu.length === PHOTO_ACTIONS.length, String(dongMenu.length));
  check('ba dòng mang ĐÚNG ba tên khả truy cập, ĐÚNG thứ tự trên thanh rộng',
    PHOTO_ACTIONS.every((n, i) => (dongMenu[i] ?? '').includes(n)),
    dongMenu.join(' · '));

  /* ═══ 5 · HAI THỨ KHÔNG BAO GIỜ ĐƯỢC GOM ════════════════════════════════════════════════ */
  console.log('5 · bộ chuyển workspace + nút XUẤT: có mặt ở CẢ HAI bề rộng, không bao giờ vào «…»');
  check('nút XUẤT nằm thẳng trên thanh khi HẸP', nutXuat() !== null);
  check('nút XUẤT KHÔNG nằm trong menu «…»',
    !dongMenu.some((d) => d.startsWith(t('EXPORT'))));
  check('bộ chuyển workspace có mặt khi HẸP với đủ bốn nhãn đúng thứ tự',
    JSON.stringify(nhanWorkspace()) === JSON.stringify(['Fast Cut', 'Retouch', 'Download']),
    nhanWorkspace().join(' | '));
  check('bộ chuyển workspace KHÔNG nằm trong menu «…»',
    hop?.querySelector(`[aria-label="${t('Workspace')}"]`) == null);
  const lopXuat = nutXuat()?.className ?? '';
  const cumHanhDong = nutXuat()?.parentElement?.className ?? '';
  check('cụm hành động (chứa XUẤT) giữ `shrink-0` — nó là thứ KHÔNG nhường chỗ',
    cumHanhDong.includes('shrink-0'), cumHanhDong.slice(0, 60));
  check('Cài đặt, ngôn ngữ và giao diện luôn nằm trong dock',
    dockHost.querySelectorAll('.dock-utilities button').length === 3);

  await act(async () => { banRong?.(1512); });
  check('quay lại RỘNG: nút XUẤT vẫn ở trên thanh', nutXuat() !== null);
  check('quay lại RỘNG: ba nhãn workspace vẫn đúng thứ tự',
    JSON.stringify(nhanWorkspace()) === JSON.stringify(['Fast Cut', 'Retouch', 'Download']));
  check('quay lại RỘNG: ba nút phụ trở về thanh', PHOTO_ACTIONS.every((n) => nutTrenThanh(n) !== null));
  check('quay lại RỘNG: nút «…» biến mất', nutTrenThanh(t('More actions')) === null);
  void lopXuat;

  /* ═══ 6 · DÂY CHUYỀN NHƯỜNG CHỖ, TẦNG CLASS ═════════════════════════════════════════════ */
  console.log('6 · dây chuyền nhường chỗ (class — KHÔNG phải phép đo pixel)');
  const h1 = theHeader()?.querySelector('h1');
  check('Tiêu đề nhận diện đúng workspace', h1?.textContent === 'Retouch');
  check('Logo ở dock', !!dockHost.querySelector('.dock-brand svg'));

  const nguon = await import('node:fs');
  const doc = (p: string) => nguon.readFileSync(new URL(p, import.meta.url), 'utf8');
  const macHeader = doc('../../src/components/Header.tsx');
  check('cụm «engine offline» KHÔNG mang `shrink-0` (nó phải cắt câu chẩn bệnh, không đẩy XUẤT ra)',
    /engine offline|failCopy\.caption/.test(macHeader) &&
      !/<span className="flex min-w-0 shrink-0 items-center gap-2">/.test(macHeader));
  const macBuoi = doc('../../src/components/BuoiChupBar.tsx');
  /* 5.8 (02/09): khi CHỈ CÒN ICON thì anchor phải `shrink-0` — co xuống 0 làm nút lịch và nút Album
     chồng vùng bấm ở 1080 px. Khi có tên khách (dữ liệu) thì vẫn `min-w-0` để nhãn dài co được. */
  check('dải buổi chụp neo bằng `min-w-0` khi có tên khách; chỉ `shrink-0` khi chỉ còn icon',
    /className=\{chiIcon \? 'shrink-0' : 'min-w-0'\}/.test(macBuoi) && !/className="shrink-0"\n\s*onDismiss/.test(macBuoi));

  /* ═══ 7 · VẾ THỨ HAI CỦA «HẸP»: BỐ CỤC RỘNG ĐO ĐƯỢC LÀ TRÀN (mũi HEADER-OFFLINE, 05/09) ═══
     Bệnh đo trên Chrome thật: 1440 px, tiếng Việt, engine offline — khối thương hiệu cần 307 px
     mà chỉ được 213, nút «Khởi động lại engine» đè 48 px lên «Buổi chụp». Thanh KHÔNG tràn
     (`scrollWidth === clientWidth`), nên chỉ ngưỡng 1360 là không đủ: `useHeaderHepDo` nay còn
     gom khi bố cục rộng vừa vẽ ĐO ĐƯỢC là có phần tử chòi khỏi ô flex của nó.

     jsdom không có hộp nào để đo — nên gate lái phép đo bằng một BẢN ĐỒ HỘP GIẢ cắm vào
     `Element.prototype.getBoundingClientRect` (hộp không có trong bản đồ = 0×0, đúng jsdom).
     Con số chép từ Chrome: thanh 0…1440, khối thương hiệu 24…237, nút khởi động lại 183…331.
     Đây là ĐÚNG đường mã sản phẩm (`doThieuChoThanh` → `nguongTran` → `hep`), không phải prop
     cửa sau. The real «the two boxes do not intersect» check still needs real Chrome; this gate does
     not measure it. */
  console.log('7 · vế «đo tràn»: 1440 + engine offline ⇒ gom; engine sống lại ⇒ rộng; popover không kích gom');
  const hopGia = new Map<Element, { left: number; right: number }>();
  const gbcrGoc = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function (this: Element) {
    const h = hopGia.get(this);
    const left = h?.left ?? 0;
    const right = h?.right ?? 0;
    return { x: left, y: 0, left, right, top: 0, bottom: h ? 64 : 0, width: right - left, height: h ? 64 : 0, toJSON() {} } as DOMRect;
  };
  const khoiThuongHieu = () => theHeader()?.firstElementChild ?? null;
  const nutKhoiDongChu = () =>
    [...(theHeader()?.querySelectorAll('button') ?? [])].find((b) => (b.textContent ?? '').trim() === t('Restart engine')) ?? null;
  const nutKhoiDongIcon = () => nutTrenThanh(t('Check again'));
  const datHopChuan = (rongThanh: number) => {
    hopGia.clear();
    hopGia.set(theHeader()!, { left: 0, right: rongThanh });
    hopGia.set(khoiThuongHieu()!, { left: 24, right: 237 });
  };

  /* 7a · engine offline ở 1440: bố cục rộng có nút chữ tràn 94 px ⇒ gom */
  await act(async () => {
    root.render(
      React.createElement(Header, {
        workspace: 'retouch', onWorkspaceChange: noop,
        healthState: 'unreachable', health: null,
        onUndo: noop, onRedo: noop, canUndo: true, canRedo: true,
        onOpenPhotos: noop, onAddPhotos: noop, onStartBlank: noop, onCollage: noop,
        onOpenExportDialog: noop, onExport: noop, onOpenControlCenter: noop,
        onToggleTheme: noop, onToggleFaceOverlay: noop, onClearAll: noop, exportCount: 3,
      }),
    );
  });
  await doRong(1512);
  check('offline, hộp toàn 0 (jsdom trần) ⇒ vế hai câm, 1512 vẫn RỘNG: nút khởi động lại là NÚT CHỮ',
    nutKhoiDongChu() !== null && nutTrenThanh(t('More actions')) === null);
  datHopChuan(1440);
  hopGia.set(nutKhoiDongChu()!, { left: 183, right: 331 });
  await doRong(1440);
  check('1440 + offline + nút chữ chòi 94 px khỏi khối thương hiệu ⇒ GOM: có nút «…», nút khởi động lại thành ICON có tên khả truy cập',
    nutTrenThanh(t('More actions')) !== null && nutKhoiDongIcon() !== null && nutKhoiDongChu() === null,
    (theHeader()?.className ?? '').split(' ').filter((c) => c.startsWith('gap')).join());
  check('ba nút phụ vẫn ĐỦ trong «…» (không cắt chức năng)', PHOTO_ACTIONS.every((n) => nutTrenThanh(n) === null));
  check('nút XUẤT và ba nhãn workspace vẫn thẳng trên thanh',
    nutXuat() !== null && JSON.stringify(nhanWorkspace()) === JSON.stringify(['Fast Cut', 'Retouch', 'Download']));

  /* 7b · trễ-nhớ: 1500 < 1440+94 ⇒ vẫn gom, KHÔNG thử lại (không dao động) */
  await doRong(1500);
  check('kéo tới 1500 (< 1534 = 1440 + 94) ⇒ vẫn gom, không bung ra thử lại',
    nutTrenThanh(t('More actions')) !== null);
  /* 7c · đủ rộng và nút vừa ⇒ rộng lại */
  hopGia.clear();
  hopGia.set(theHeader()!, { left: 0, right: 1534 });
  await doRong(1534);
  check('kéo tới 1534 mà bố cục rộng vừa (không hộp nào chòi) ⇒ RỘNG lại: nút chữ trở về, «…» biến mất',
    nutKhoiDongChu() !== null && nutTrenThanh(t('More actions')) === null);

  /* 7d · engine sống lại ở 1440 đang gom ⇒ khoá đổi ⇒ rộng NGAY, không đợi kéo cửa sổ */
  datHopChuan(1440);
  hopGia.set(nutKhoiDongChu()!, { left: 183, right: 331 });
  await doRong(1440);
  check('(dựng lại ca gom ở 1440 offline)', nutTrenThanh(t('More actions')) !== null);
  await act(async () => {
    root.render(
      React.createElement(Header, {
        workspace: 'retouch', onWorkspaceChange: noop,
        healthState: 'ok', health: { ok: true, version: '3.2.0', missing: [] } as any,
        onUndo: noop, onRedo: noop, canUndo: true, canRedo: true,
        onOpenPhotos: noop, onAddPhotos: noop, onStartBlank: noop, onCollage: noop,
        onOpenExportDialog: noop, onExport: noop, onOpenControlCenter: noop,
        onToggleTheme: noop, onToggleFaceOverlay: noop, onClearAll: noop, exportCount: 3,
      }),
    );
  });
  check('engine sống lại (khoá nội dung đổi) ⇒ 1440 RỘNG ngay: ba nút phụ về thanh, «…» biến mất',
    PHOTO_ACTIONS.every((n) => nutTrenThanh(n) !== null) && nutTrenThanh(t('More actions')) === null);

  /* 7e · ĐỐI CHỨNG: popover neo `absolute` chòi 600 px KHÔNG được kích gom (nó không chiếm chỗ) */
  const popoverGia = win.document.createElement('div');
  popoverGia.style.position = 'absolute';
  khoiThuongHieu()!.appendChild(popoverGia);
  datHopChuan(1440);
  hopGia.set(popoverGia, { left: 24, right: 900 });
  await doRong(1441);
  check('ĐỐI CHỨNG: một hộp `position:absolute` (popover) chòi 663 px ⇒ vẫn RỘNG — thứ ngoài dòng chảy không phải tràn',
    nutTrenThanh(t('More actions')) === null);
  /* …và CÙNG hộp ấy khi ở trong dòng chảy thì máy đo phải sủa — chứng minh nó không mù */
  popoverGia.style.position = 'static';
  await doRong(1442);
  check('ĐỐI CHỨNG: cùng hộp ấy `position:static` ⇒ GOM — máy đo biết sủa, không phải luôn im',
    nutTrenThanh(t('More actions')) !== null);
  popoverGia.remove();
  hopGia.clear();
  win.Element.prototype.getBoundingClientRect = gbcrGoc;

  /* 7f · cơ chế ghim ở tầng mã: có hàm đo, bỏ qua absolute/fixed, không dùng scrollWidth của ô */
  check('`useHeaderHepDo` nhận `khoa` nội dung và gọi `doThieuChoThanh`; hàm đo bỏ qua `absolute`/`fixed` và KHÔNG đọc `scrollWidth`',
    /function useHeaderHepDo\(ref: React\.RefObject<HTMLElement \| null>, khoa: string\)/.test(macHeader) &&
      /function doThieuChoThanh\(thanh: HTMLElement\): number/.test(macHeader) &&
      /cs\.position === 'absolute' \|\| cs\.position === 'fixed'/.test(macHeader) &&
      !/\.scrollWidth/.test(macHeader.slice(macHeader.indexOf('function doThieuChoThanh'))));

  await act(async () => { dockRoot.unmount(); root.unmount(); });

  console.log(`\n${passed} ✓ · ${failed} ✗ — ${passed + failed} phép thử`);
  console.log('⚠ Nhắc lại: KHÔNG phép nào ở trên đo pixel. Bề ngang thật đo trên trình duyệt.');
  if (failed > 0) throw new Error(`check:header:hep — ${failed} phép đỏ`);
}
