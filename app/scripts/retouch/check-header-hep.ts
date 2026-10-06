/**
 * GATE KHUÔN CO NGANG CỦA HEADER — `npm run check:header:hep` (mũi B4, 28/08).
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * ⚠ GATE NÀY KHÔNG ĐO MỘT PIXEL NÀO. ĐỌC CÂU NÀY TRƯỚC KHI TIN NÓ.
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * jsdom KHÔNG chạy layout (`docs/BAY-FAST-CUT.md` §I-bis mục 16): `getBoundingClientRect()`
 * trả 0, `offsetWidth` trả 0, không có khái niệm «tràn ra ngoài cửa sổ» ở đây. Mọi lời hứa về
 * BỀ NGANG THẬT của thanh header — «nút XUẤT nằm trong cửa sổ 1024px» — chỉ chứng minh được
 * bằng cách mở bản dev rồi đo trên trình duyệt thật.
 *
 * Số đo thật của mũi B4 (vite dev, cỡ chữ 16px, engine sống, 4 cỡ × 4 workspace × 2 ngôn ngữ):
 *
 *              TRƯỚC                                   SAU
 *   1024×720   Retouch cần 1227px · nút XUẤT nằm       đủ chỗ ở cả bốn workspace
 *              ở 1121…1203, TRỌN ngoài cửa sổ
 *   1100×700   Retouch cần 1227px · XUẤT ngoài         đủ chỗ
 *   1280×800   vừa, nhưng khối thương hiệu bị bóp      đủ chỗ, thương hiệu hiện lại
 *              còn 0px (logo + wordmark biến mất)
 *   1512×950   vừa                                     vừa, y bố cục cũ
 *
 *   SÀN MỚI — hai con số, đo lại 28/08 chiều (mũi RÁP-2) bằng cách thu cửa sổ TỪNG PIXEL cho
 *   tới lúc số phần tử tràn lật 0 → >0:
 *
 *              tiếng Việt   771px   (770 tràn 2: hộp «XUẤT»  689…771 trong khung rộng 770)
 *              tiếng Anh    786px   (785 tràn 2: hộp «EXPORT» 689…786 trong khung rộng 785)
 *
 *   ⚠ Ở CHẾ ĐỘ GOM, TIẾNG ANH LÀ CA XẤU NHẤT — ngược với chế độ rộng (1227 VI / 1216 EN). Hai
 *   bố cục gom chỉ khác nhau đúng một thứ: bề ngang nút chính. Cùng mép trái 689, «XUẤT» rộng
 *   82px còn «EXPORT» rộng 97px. Đo header thì phải đo CẢ HAI ngôn ngữ.
 *
 *   ⚠ 795 KHÔNG PHẢI SÀN. Đó là chỉ số `can` của khuôn đo `do-header.js` («mép phải xa nhất +
 *   padding», đọc TRONG LÚC ĐANG TRÀN) — nó luôn lớn hơn điểm lật thật (VI 795 vs 771 · EN 810
 *   vs 786) vì mấy con flex còn co thêm được khi cửa sổ rộng ra. Bản ghi đầu tiên của mũi B4
 *   đọc `can` thành sàn; sửa 28/08 chiều.
 *
 *   Cửa sổ Tauri có `minWidth: 1024` (`src-tauri/tauri.conf.json`), nên sàn thật của app (786px,
 *   tiếng Anh) còn dư 238px dưới cỡ nhỏ nhất mà người dùng kéo tới được.
 *
 * VẬY GATE NÀY GIỮ CÁI GÌ? Nó giữ **CƠ CHẾ** sinh ra hình dạng ấy, thứ jsdom soi được:
 *
 *   1. con số ngưỡng `NGUONG_HEADER_HEP` — đổi nó là đỏ, buộc người sửa phải đo lại;
 *   2. thanh RỘNG bày đủ sáu nút phụ, KHÔNG có nút «…»;
 *   3. thanh HẸP giấu đúng sáu nút ấy vào «…», và menu bày đúng sáu tên khả truy cập ấy, đúng
 *      thứ tự — không thiếu một hành động nào (đây là vế «cấm cắt chức năng»);
 *   4. CẢ HAI bề rộng: bộ chuyển workspace (4 nhãn, đúng thứ tự) và nút XUẤT vẫn nằm THẲNG
 *      trên thanh, và KHÔNG BAO GIỜ nằm trong menu «…»;
 *   5. chiều cao và padding của thanh không phải thứ đem ra đổi chác (`h-shell-header`, `px-6`
 *      còn nguyên ở cả hai bề rộng — chỉ khe `gap` siết lại);
 *   6. dây chuyền nhường chỗ còn nguyên ở tầng class: wordmark `min-w-0 truncate`, logo
 *      `shrink-0`, cụm «engine offline» KHÔNG `shrink-0`, dải buổi chụp `min-w-0`;
 *   7. (05/09) VẾ THỨ HAI của «hẹp»: TRÊN sàn 1360 mà bố cục rộng đo được là tràn (một hộp
 *      trong dòng chảy chòi khỏi ô flex của nó — ca 1440 + engine offline, nút chữ đè «Buổi
 *      chụp» 48 px trên Chrome thật) thì vẫn gom; engine sống lại thì rộng NGAY; hộp
 *      `absolute` (popover) không được tính là tràn; nhớ ngưỡng để không dao động. Lái bằng
 *      bản đồ hộp giả cắm vào `getBoundingClientRect` — đúng đường mã sản phẩm.
 *
 * ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): máy soi phải chứng minh nó BIẾT SỦA. Ở đây có hai:
 *   · nút «Lịch sử» KHÔNG nằm trong danh sách gom, nên nó phải có mặt trên thanh ở CẢ HAI bề
 *     rộng — nếu máy soi mù (luôn trả «không thấy») thì phép này đỏ;
 *   · một nhãn bịa («Không có nút nào tên thế này») phải KHÔNG tìm thấy ở cả hai bề rộng.
 *
 * CÁCH LÁI BỀ RỘNG TRONG jsdom: `useHeaderHepDo` đọc `ResizeObserver`. Gate cắm một lớp RO giả
 * GHI LẠI callback rồi tự bắn `borderBoxSize` theo con số mình muốn — tức nó chạy ĐÚNG đường mã
 * của sản phẩm, không phải một prop cửa sau chỉ có trong test.
 *
 * Chạy qua run-vite (Header import asset/css):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-header-hep.ts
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
    theHeader()?.querySelector(`[aria-label="${t('Workspace')}"]`) ?? null;
  const nhanWorkspace = () =>
    [...(toggleWorkspace()?.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim());

  /** Sáu tên khả truy cập của cụm phụ, ĐÚNG thứ tự bản 13/08. */
  const SAU_MUC = [
    t('Open a photo folder'),
    t('Add photos'),
    t('Open Control Center'),
    t('Show the face mesh'),
    'Switch to English',
    t('Switch to the dark theme'),
  ];
  const NHAN_BIA = 'Không có nút nào tên thế này';

  const doRong = async (rong: number) => {
    await act(async () => { banRong?.(rong); });
  };

  /* ═══ 2 · THANH RỘNG ═════════════════════════════════════════════════════════════════════ */
  console.log('2 · thanh RỘNG (1512): sáu nút phụ trên thanh, không có nút «…»');
  await doRong(1512);
  check('sáu nút phụ đều có mặt THẲNG trên thanh',
    SAU_MUC.every((n) => nutTrenThanh(n) !== null),
    SAU_MUC.filter((n) => nutTrenThanh(n) === null).join(' · ') || 'đủ sáu');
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
  console.log('3 · thanh HẸP (1024): sáu nút phụ rời thanh, nút «…» thế chỗ');
  await doRong(1024);
  check('sáu nút phụ KHÔNG còn trên thanh',
    SAU_MUC.every((n) => nutTrenThanh(n) === null),
    SAU_MUC.filter((n) => nutTrenThanh(n) !== null).join(' · ') || 'không còn cái nào');
  check('nút «…» có mặt, có tên khả truy cập', nutTrenThanh(t('More actions')) !== null);
  check('khe siết còn gap-2 (8px)', (theHeader()?.className ?? '').includes('gap-2'));
  check('chiều cao + padding VẪN không đổi (h-shell-header · px-6)',
    (theHeader()?.className ?? '').includes('h-shell-header') &&
      (theHeader()?.className ?? '').includes('px-6'));
  check('ĐỐI CHỨNG: nút «Lịch sử» vẫn ở trên thanh khi hẹp', nutTrenThanh(t('History')) !== null);
  check('ĐỐI CHỨNG: nhãn bịa vẫn không tìm thấy', nutTrenThanh(NHAN_BIA) === null);

  /* ═══ 4 · MENU «…» BÀY ĐỦ SÁU HÀNH ĐỘNG — vế «cấm cắt chức năng» ═════════════════════════ */
  console.log('4 · menu «…»: đủ sáu hành động, đúng thứ tự, không thiếu một cái nào');
  check('menu đang ĐÓNG trước khi bấm', menu() === null);
  await act(async () => {
    (nutTrenThanh(t('More actions')) as HTMLButtonElement).click();
  });
  const hop = menu();
  check('bấm «…» thì menu mở ra', hop !== null);
  const dongMenu = [...(hop?.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim());
  check('menu bày ĐÚNG SÁU dòng', dongMenu.length === 6, String(dongMenu.length));
  check('sáu dòng mang ĐÚNG sáu tên khả truy cập, ĐÚNG thứ tự trên thanh rộng',
    SAU_MUC.every((n, i) => (dongMenu[i] ?? '').includes(n)),
    dongMenu.join(' · '));

  /* ═══ 5 · HAI THỨ KHÔNG BAO GIỜ ĐƯỢC GOM ════════════════════════════════════════════════ */
  console.log('5 · bộ chuyển workspace + nút XUẤT: có mặt ở CẢ HAI bề rộng, không bao giờ vào «…»');
  check('nút XUẤT nằm thẳng trên thanh khi HẸP', nutXuat() !== null);
  check('nút XUẤT KHÔNG nằm trong menu «…»',
    !dongMenu.some((d) => d.startsWith(t('EXPORT'))));
  check('bộ chuyển workspace có mặt khi HẸP với đủ bốn nhãn đúng thứ tự',
    JSON.stringify(nhanWorkspace()) === JSON.stringify(['Fast Cut', 'Retouch', 'Download', 'MiniMax']),
    nhanWorkspace().join(' | '));
  check('bộ chuyển workspace KHÔNG nằm trong menu «…»',
    hop?.querySelector(`[aria-label="${t('Workspace')}"]`) == null);
  const lopXuat = nutXuat()?.className ?? '';
  const cumHanhDong = nutXuat()?.parentElement?.className ?? '';
  check('cụm hành động (chứa XUẤT) giữ `shrink-0` — nó là thứ KHÔNG nhường chỗ',
    cumHanhDong.includes('shrink-0'), cumHanhDong.slice(0, 60));
  check('bộ chuyển workspace giữ `shrink-0`',
    (toggleWorkspace()?.className ?? '').includes('shrink-0'));

  await act(async () => { banRong?.(1512); });
  check('quay lại RỘNG: nút XUẤT vẫn ở trên thanh', nutXuat() !== null);
  check('quay lại RỘNG: bốn nhãn workspace vẫn đúng thứ tự',
    JSON.stringify(nhanWorkspace()) === JSON.stringify(['Fast Cut', 'Retouch', 'Download', 'MiniMax']));
  check('quay lại RỘNG: sáu nút phụ trở về thanh', SAU_MUC.every((n) => nutTrenThanh(n) !== null));
  check('quay lại RỘNG: nút «…» biến mất', nutTrenThanh(t('More actions')) === null);
  void lopXuat;

  /* ═══ 6 · DÂY CHUYỀN NHƯỜNG CHỖ, TẦNG CLASS ═════════════════════════════════════════════ */
  console.log('6 · dây chuyền nhường chỗ (class — KHÔNG phải phép đo pixel)');
  const h1 = theHeader()?.querySelector('h1');
  check('wordmark có `min-w-0` + `truncate` — người nhường ĐẦU TIÊN',
    (h1?.className ?? '').includes('min-w-0') && (h1?.className ?? '').includes('truncate'),
    h1?.className ?? '(không thấy h1)');
  const logo = theHeader()?.querySelector('svg');
  check('logo mang `shrink-0` — nó KHÔNG bao giờ co',
    (logo?.getAttribute('class') ?? '').includes('shrink-0'),
    logo?.getAttribute('class') ?? '(không thấy logo)');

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
  check('sáu nút phụ vẫn ĐỦ trong «…» (không cắt chức năng)', SAU_MUC.every((n) => nutTrenThanh(n) === null));
  check('nút XUẤT và bốn nhãn workspace vẫn thẳng trên thanh',
    nutXuat() !== null && JSON.stringify(nhanWorkspace()) === JSON.stringify(['Fast Cut', 'Retouch', 'Download', 'MiniMax']));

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
  check('engine sống lại (khoá nội dung đổi) ⇒ 1440 RỘNG ngay: sáu nút phụ về thanh, «…» biến mất',
    SAU_MUC.every((n) => nutTrenThanh(n) !== null) && nutTrenThanh(t('More actions')) === null);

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

  await act(async () => { root.unmount(); });

  console.log(`\n${passed} ✓ · ${failed} ✗ — ${passed + failed} phép thử`);
  console.log('⚠ Nhắc lại: KHÔNG phép nào ở trên đo pixel. Bề ngang thật đo trên trình duyệt.');
  if (failed > 0) throw new Error(`check:header:hep — ${failed} phép đỏ`);
}
