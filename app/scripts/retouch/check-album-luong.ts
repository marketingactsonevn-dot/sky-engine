/**
 * GATE «LUỒNG ALBUM BẢY BƯỚC CHẠY THẬT» — phần 2 của `npm run check:album`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ MỘT GATE MOUNT MÀN THẬT, KHÔNG CHỈ HÀM THUẦN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `check-album.ts` (101 phép) canh HÌNH HỌC: cm→px, chia trang, canh mặt, parse. Nó xanh suốt
 * từ 23/08 trong khi luồng người dùng CHẾT ở hai chỗ mà không máy nào kêu:
 *   · «Quay lại» trong editor gọi `dongManAlbum` (đóng CẢ màn) — `dongAlbum` (về danh sách) là
 *     0-caller từ lúc sinh ra, nên đã mở một quyển là không bao giờ về được «Tất cả album».
 *   · Bỏ ảnh khỏi ô: `datAnhVaoO(…, null)` có sẵn, không nút không phím nào gọi.
 * Một hàm thuần không thấy được «nút nào gọi hàm nào». Gate này đi ĐÚNG ĐƯỜNG NGƯỜI DÙNG trên
 * `<AlbumScreen>` thật, với đĩa giả (`__TAURI_INTERNALS__.invoke` → `Map`) và engine giả.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẢY BƯỚC = BẢY NHÓM PHÉP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   LU-1  Mở Album: màn trống nói bước tiếp theo, MỘT nút chính, nút «‹» là «Về Retouch».
 *   LU-2  Tạo: hộp dựng → Tạo → VÀO EDITOR NGAY (ô, khay, breadcrumb), file + mục lục đã ghi.
 *   LU-3  Sửa: chọn ô → Delete bỏ ảnh · Enter trên khay đặt ảnh · nút «Bỏ ảnh khỏi ô» sáng/mờ
 *         đúng lúc · thêm/dời phải/xoá trang · sau debounce đĩa có ĐÚNG bản vừa sửa + dòng «Đã lưu».
 *   LU-4  Về danh sách bằng «‹»: `album` null, màn vẫn mở, thẻ mang số trang/ảnh MỚI.
 *   LU-5  Mở lại từ thẻ: nội dung + bố cục Y HỆT bản trước khi rời — kể cả cú sửa NGAY TRƯỚC
 *         khi bấm «‹» (chưa hết debounce): đó là phép chứng minh `chotLuuNgay` chụp bản đúng.
 *   LU-6  Xuất: hộp nói con số, chọn thư mục, lô chạy `/jobs` → `/album/pdf`, kết quả «n trang ·
 *         PDF»; engine thiếu cờ ⇒ lỗi ĐỌC ĐƯỢC trên màn, không im lặng.
 *   LU-7  Escape lùi từng nấc (editor → danh sách → Retouch); xoá album phải HỎI, huỷ thì còn.
 *   LU-8  Shoot: `moBuoiThat` — ảnh đã mở ⇒ chỉ đổi nhãn; có thư mục ⇒ nạp lại; trống ⇒ toast.
 *   LU-9  i18n: khoá mới có bản VI.
 *
 * ĐỎ ĐƯỢC (chạy thật 05/09, ghi trong BAO-CAO của mũi): trả «‹» về `dongManAlbum` ⇒ LU-4/5 đỏ;
 * bỏ `chotLuuNgay` trong `dongAlbum` ⇒ LU-5 «cú sửa cuối» đỏ; gỡ nhánh Delete ⇒ LU-3 đỏ.
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-album-luong.ts
 */
import { bamTrai, goPhim, moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:album-luong';
g.URL.revokeObjectURL = () => {};
/* jsdom không có layout: khung trang đo `getBoundingClientRect` ra 0×0 ⇒ `AlbumPage` không vẽ ô
   nào. Cho MỌI phần tử một hộp 800×600 — gate này đo HÀNH VI (ô nào nhận ảnh), không đo pixel. */
win.HTMLElement.prototype.getBoundingClientRect = function (): any {
  return { x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON() {} };
};

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};
const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/* ── ĐĨA GIẢ: đúng hai lệnh Rust mà `albumPersist.ts` dùng, cộng hai lệnh path của Tauri ────── */
const dia = new Map<string, string>();
const lenhDaGoi: string[] = [];
let thuMucXuatChon: string | string[] | null = '/tmp/xuat';
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: any) => {
    lenhDaGoi.push(cmd);
    if (cmd === 'plugin:path|resolve_directory') return '/tmp/sky';
    if (cmd === 'plugin:path|join') return (args?.paths ?? []).join('/');
    if (cmd === 'save_text_file') {
      dia.set(`${args.directory}/${args.fileName}`, String(args.contents));
      return null;
    }
    if (cmd === 'read_text_file') {
      const v = dia.get(args.path);
      /* NGUYÊN VĂN CÂU CỦA RUST, không phải `'ENOENT'`: `cut.rs:read_text_file_capped` dựng
         `format!("Could not read {}: {e}", …)` với `{e}` là `io::Error`, và đuôi `(os error 2)`
         ấy CHÍNH LÀ thứ `albumPersist.laChuaCoFile` đọc để phân biệt «chưa có file» với «đọc
         không được». Một đĩa giả ném một câu khác là một đĩa giả kiểm sai hợp đồng. */
      if (v === undefined) {
        throw new Error(`Could not read ${args.path}: No such file or directory (os error 2)`);
      }
      return v;
    }
    if (cmd === 'plugin:dialog|open') return thuMucXuatChon;
    return null;
  },
  transformCallback: () => 0,
  unregisterCallback: () => {},
  convertFileSrc: (p: string) => p,
};

/* ── ENGINE GIẢ: đủ cho quét mặt (trả ngay), lô trang (`/jobs` xong sau một vòng poll), PDF ── */
const so: { method: string; url: string; body: any }[] = [];
let coCoPdf = true;
const traLoi = (data: unknown) => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: () => 'application/json' },
  json: async () => data, text: async () => JSON.stringify(data),
  arrayBuffer: async () => new ArrayBuffer(0),
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  body: null, url: 'http://engine',
});
const jobs = new Map<string, { outputs: { output: string }[] }>();
let jobDem = 0;
let vanCham: ((u: string) => boolean) | null = null;
g.fetch = async (url: string, init?: RequestInit) => {
  const u = String(url).replace(/^https?:\/\/[^/]+/, '');
  const method = (init?.method ?? 'GET').toUpperCase();
  let body: any = null;
  try { body = init?.body ? JSON.parse(String(init.body)) : null; } catch { body = null; }
  so.push({ method, url: u, body });
  /* VAN LÀM CHẬM — mặc định tắt. LU-11 bật nó cho `/preview`: engine giả trả tức thì thì mỗi lượt
     xong trước cú lật trang kế tiếp, và cuộc đua mà ca ấy muốn dựng KHÔNG BAO GIỜ xảy ra. Một
     gate xanh vì không dựng nổi tình huống là một gate mù. */
  if (vanCham && vanCham(u)) await new Promise((r) => setTimeout(r, 40));
  if (u.startsWith('/health')) {
    return traLoi({ ok: true, version: '4.0.0', missing: [], features: ['collage', 'canvas', 'jpegChroma', ...(coCoPdf ? ['albumPdf'] : [])] });
  }
  if (u.includes('/render-size')) return traLoi({ width: 6000, height: 4000, exact: true });
  if (u.includes('/landmarks')) return traLoi({ faces: [] });
  if (u.startsWith('/jobs') && method === 'POST') {
    jobDem += 1;
    const id = `j${jobDem}`;
    const dir = body?.settings?.outputDir ?? '/tmp/xuat';
    jobs.set(id, { outputs: (body?.photos ?? []).map((p: any) => ({ output: `${dir}/${p.outName}.jpg` })) });
    return traLoi({ id, state: 'queued', done: 0, total: body?.photos?.length ?? 0, error: null, outputs: [] });
  }
  if (u.startsWith('/jobs/')) {
    const id = u.slice('/jobs/'.length).split(/[?/]/)[0]!;
    const j = jobs.get(id);
    if (!j) return { ...traLoi({ error: 'no such job' }), ok: false, status: 404 };
    return traLoi({ id, state: 'done', done: j.outputs.length, total: j.outputs.length, error: null, outputs: j.outputs });
  }
  if (u.startsWith('/album/pdf')) {
    return traLoi({ path: body?.out ?? '/tmp/xuat/album.pdf', soTrang: body?.trang?.length ?? 0, khoMm: body?.khoMm, dpi: body?.dpi, bytes: 1_850_000 * (body?.trang?.length ?? 1) });
  }
  if (u.startsWith('/reveal')) return traLoi({ ok: true });
  return traLoi({});
};
g.window.fetch = g.fetch;

export async function main(): Promise<void> {
  console.log('\n═══ LUỒNG ALBUM BẢY BƯỚC — tạo → sửa → lưu → về danh sách → mở lại → xuất\n');

  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useAlbumStore } = await import('../../src/store/useAlbumStore');
  const { useStore } = await import('../../src/store/useStore');
  const { AlbumScreen } = await import('../../src/components/album/AlbumScreen');
  const { moBuoiThat } = await import('../../src/components/BuoiChupDialog');
  const i18n = await import('../../src/lib/i18n');
  const t = (s: string, vars?: Record<string, string | number>): string => i18n.translate(i18n.getLang(), s, vars);

  const doc: Document = win.document;
  const hoi = <T extends Element = HTMLElement>(sel: string): T | null => doc.body.querySelector<T>(sel);
  const hoiHet = <T extends Element = HTMLElement>(sel: string): T[] => [...doc.body.querySelectorAll<T>(sel)];
  const nutChu = (chu: string, goc: ParentNode = doc.body): HTMLButtonElement[] =>
    [...goc.querySelectorAll<HTMLButtonElement>('button')].filter((b) => (b.textContent ?? '').trim() === chu);
  const nutNhan = (nhan: string, goc: ParentNode = doc.body): HTMLButtonElement | undefined =>
    [...goc.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.getAttribute('aria-label') ?? '') === nhan);
  const manAlbum = (): HTMLElement | null => hoi('[role="dialog"][aria-modal="true"][class*="top-shell-header"]');
  /** Hộp `DialogShell` có tiêu đề đúng chữ — vỏ portal lên `body`, đứng NGOÀI cây màn album. */
  const hopThoai = (tieuDe: string): HTMLElement | null =>
    hoiHet('[role="dialog"][aria-modal="true"]').find((d) => d !== manAlbum() && (d.textContent ?? '').includes(tieuDe)) ?? null;
  const bam = async (el: Element | null | undefined, ten: string): Promise<boolean> => {
    if (!el) { check(`tìm thấy nút «${ten}»`, false); return false; }
    await act(async () => { bamTrai(win, el); await nghi(20); });
    return true;
  };
  const lang = async (ms = 30): Promise<void> => { await act(async () => { await nghi(ms); }); };
  const st = () => useAlbumStore.getState();
  const bo = (a: ReturnType<typeof st>['album']) =>
    a ? { trang: a.trang.map((x) => ({ layout: x.doc.layoutId, o: x.doc.tiles.map((o) => o.photoId) })) } : null;

  /* Bốn ảnh thật (có path) — không cờ Giữ, không đang chọn ⇒ hộp dựng phải rơi về «Cả thư viện». */
  const ANH = Array.from({ length: 4 }, (_, i) => `/tmp/luong/${i + 1}.jpg`);
  useStore.getState().addPhotos(ANH);

  const host: HTMLElement = doc.createElement('div');
  doc.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(AlbumScreen)); });

  // ── LU-1 · Mở Album ────────────────────────────────────────────────────────────────────────
  console.log('─── LU-1. Mở Album từ Retouch: màn trống nói bước tiếp theo, một nút chính');
  await act(async () => { st().moManAlbum(); await nghi(40); });
  check('màn album mount, là modal thật (nhả bảng phím Retouch)', !!manAlbum());
  check('mục lục đã đọc từ đĩa (rỗng là hợp lệ)', st().daNapDanhSach && st().danhSach.length === 0);
  const trong = hoi('[data-album-trong]');
  check('màn trống nói «có ảnh» (4 ảnh đang mở) chứ không phải câu dạy dài', trong?.getAttribute('data-album-trong') === 'co-anh');
  check('câu bước-tiếp-theo nêu đúng số ảnh', (trong?.textContent ?? '').includes(t('{n} photos are open — an album lays them onto printable pages.', { n: '4' })));
  check('ĐÚNG MỘT nút «Album mới» trên cả màn (không lặp thanh trên + giữa màn)', nutChu(t('New Album')).length === 1, `${nutChu(t('New Album')).length} nút`);
  /* ⚠ LUẬT ĐỔI 07/09 v8 — MÀN ALBUM KHÔNG CÒN THANH TRÊN CỦA RIÊNG NÓ.
     Lệnh Boss: «bỏ luôn phần header của album; nút quay lại chỉ cần hiển thị là icon quay lại nhỏ
     ở kế bên nút tab Album». Nên hai phép cũ ở đây — «nút ‹ ở danh sách là Về Retouch» và «thanh
     trên chỉ có chữ Tất cả album» — nay canh một thứ ĐÃ ĐƯỢC LỆNH GỠ. Chúng được thay bằng phép
     ngược lại, và phép ngược ấy mới là thứ giữ luật mới khỏi bị lặng lẽ hoàn tác.
     Mũi tên quay lại nay sống trong header chung (`App.tsx`), NGOÀI tầm của gate này vì gate chỉ
     dựng `AlbumScreen`; ghi nợ ở `TRANG-THAI` để một mũi sau đo nó ở tầng vỏ app. */
  check('màn album KHÔNG dựng thanh trên của riêng nó (không còn <nav>)', !manAlbum()?.querySelector('nav'));

  // ── LU-2 · Tạo ─────────────────────────────────────────────────────────────────────────────
  console.log('─── LU-2. Tạo album từ ảnh thư viện ⇒ vào editor NGAY, đã ghi đĩa');
  await bam(nutChu(t('New Album'))[0], t('New Album'));
  const hopDung = hopThoai(t('New Album'));
  check('hộp «Album mới» mở (DialogShell)', !!hopDung);
  const nutTao = hopDung ? nutChu(t('Create album'), hopDung)[0] : undefined;
  check('nút Tạo SÁNG vì «Cả thư viện» có 4 ảnh (nguồn rơi về đúng nấc)', !!nutTao && !nutTao.disabled);
  await bam(nutTao, t('Create album'));
  await lang(60);
  const alb1 = st().album;
  check('bấm Tạo ⇒ `album` có mặt, hộp đóng', !!alb1 && !hopThoai(t('New Album')));
  check('editor hiện NGAY: có ô trên trang', hoiHet('[data-album-cell]').length > 0, `${hoiHet('[data-album-cell]').length} ô`);
  check('khay ảnh có đủ 4 tấm', hoiHet('[data-album-khay]').length === 4);
  /* Dải công cụ CẠNH CANVAS thay breadcrumb: tên quyển + «Xuất album» + canh mặt + thước. */
  check('dải công cụ cạnh canvas mang tên quyển và nút «Xuất album»',
    nutChu(t('Export album')).length === 1 && (manAlbum()?.textContent ?? '').includes(alb1?.ten ?? '\u0000'));
  check('không còn breadcrumb «Tất cả album» trong màn album', nutChu(t('All albums')).length === 0);
  const fileAlbum = alb1 ? `/tmp/sky/sessions/album/${alb1.id}.json` : '';
  check('ghi NGAY file quyển + mục lục (không đợi debounce)', dia.has(fileAlbum) && dia.has('/tmp/sky/sessions/album/index.json'));

  // ── LU-3 · Sửa ─────────────────────────────────────────────────────────────────────────────
  console.log('─── LU-3. Thêm/sắp/thay/xoá ảnh bằng khả năng sẵn có, tự lưu sau debounce');
  const o00 = hoi('[data-album-cell="0:0"]');
  await bam(o00, 'ô 0:0');
  check('bấm ô ⇒ ô đang chọn = 0:0', st().oDangChon?.trangIdx === 0 && st().oDangChon?.oIdx === 0);
  const anhO00 = st().album?.trang[0]?.doc.tiles[0]?.photoId ?? null;
  check('ô 0:0 đang có ảnh (album dựng tự động)', !!anhO00);
  const nutBo = nutNhan(t('Remove photo from cell'));
  check('nút «Bỏ ảnh khỏi ô» SÁNG khi ô có ảnh', !!nutBo && !nutBo.disabled);
  await act(async () => { goPhim(win, doc.body, 'Delete'); await nghi(10); });
  check('phím Delete ⇒ ô 0:0 RỖNG (ảnh vẫn trong khay)', st().album?.trang[0]?.doc.tiles[0]?.photoId === null && hoiHet('[data-album-khay]').length === 4);
  check('…và nút «Bỏ ảnh khỏi ô» MỜ đi', !!nutNhan(t('Remove photo from cell'))?.disabled);
  /* 07/09 — cụm «ô đang chọn» tách làm HAI mẩu chữ: số ô đứng riêng bên trái (nó là nhãn của cả
     hàng điều khiển ảnh trong ô, không chỉ của dòng nhắc), rồi tới lời nhắc. Nên gate hỏi HAI
     câu thay vì một — chặt hơn bản cũ, không lỏng hơn: bản cũ mất số ô cũng không ai biết. */
  check('cụm ô đang chọn nói rõ ĐANG Ở Ô NÀO («Ô 1»)', (manAlbum()?.textContent ?? '').includes(t('Cell {n}', { n: '1' })));
  check('dòng nhắc «Ô trống — chọn ảnh trong khay rồi Enter…» hiện ra', (manAlbum()?.textContent ?? '').includes(t('Cell is empty — pick a photo in the tray and press Enter, or drag it in')));
  const khay1 = hoi(`[data-album-khay="${ANH[3]}"]`);
  await act(async () => { if (khay1) goPhim(win, khay1, 'Enter'); await nghi(10); });
  check('Enter trên một ảnh của khay ⇒ ảnh ấy vào ô đang chọn', st().album?.trang[0]?.doc.tiles[0]?.photoId === ANH[3]);
  await bam(nutNhan(t('Remove photo from cell')), t('Remove photo from cell'));
  check('nút «Bỏ ảnh khỏi ô» (đường không-bàn-phím) cũng bỏ được', st().album?.trang[0]?.doc.tiles[0]?.photoId === null);
  await act(async () => { if (khay1) goPhim(win, khay1, 'Enter'); await nghi(10); });
  const soTrangTruoc = st().album?.trang.length ?? 0;
  /* ⚠ KHUÔN ĐỔI 07/09 v9 (lệnh Boss «các nút add page, duplicate page… cần plan design lại kiểu
     khác»). «Thêm trang» nay là một `<Button>` CÓ CHỮ ở chân cột trang — tìm bằng chữ, không bằng
     `aria-label`. Bốn hành động kia rời cụm chung và về TRÊN TỪNG Ô TRANG, nên mỗi trang có nút
     của riêng nó; dải trang là vertical nên «trái/phải» thành «lên/xuống». Chỉ số ô lấy theo thứ
     tự trong DOM — đó cũng chính là điều phép này cần chứng minh: nút của trang 0 sửa trang 0. */
  await bam(nutChu(t('Add page'))[0], t('Add page'));
  check('«Thêm trang» ⇒ +1 trang', st().album?.trang.length === soTrangTruoc + 1);
  const idTrang0 = st().album?.trang[0]?.id;
  await act(async () => { st().chonTrang(0); await nghi(5); });
  const nutTrang = (nhan: string, idx: number): HTMLButtonElement | undefined =>
    (hoiHet(`[aria-label="${nhan}"]`)[idx] as HTMLButtonElement | undefined);
  await bam(nutTrang(t('Move page down'), 0), t('Move page down'));
  check('«Đưa trang xuống sau» ⇒ trang đầu thành trang hai, con trỏ đi theo', st().album?.trang[1]?.id === idTrang0 && st().trangIdx === 1);
  check('nút của trang 2 sáng cả hai chiều (còn trang trước và trang sau)',
    !nutTrang(t('Move page up'), 1)?.disabled && !nutTrang(t('Move page down'), 1)?.disabled);
  await bam(nutTrang(t('Move page up'), 1), t('Move page up'));
  check('đưa lên trước ⇒ về chỗ cũ', st().album?.trang[0]?.id === idTrang0 && st().trangIdx === 0);
  /* Trang RỖNG vừa thêm nằm ngay SAU trang 0 (`themTrang` chèn sau trang đang mở) — xoá đúng nó,
     không xoá trang có ảnh. */
  await act(async () => { st().chonTrang(1); await nghi(5); });
  check('trang 2 là trang rỗng vừa thêm', st().album?.trang[1]?.doc.tiles.every((o) => !o.photoId) === true);
  await bam((hoiHet(`[aria-label="${t('Delete page')}"]`)[1] as HTMLButtonElement | undefined), t('Delete page'));
  check('«Xoá trang» xoá trang rỗng vừa thêm', st().album?.trang.length === soTrangTruoc);
  const soAnhDat = st().album?.trang.reduce((n, x) => n + x.doc.tiles.filter((o) => o.photoId).length, 0) ?? 0;
  check('sau các cú sửa vẫn đủ 4 ô có ảnh', soAnhDat === 4, String(soAnhDat));
  check('trạng thái lưu = «đang chờ» ngay sau cú sửa', ['cho', 'dang-ghi'].includes(st().trangThaiLuu), st().trangThaiLuu);
  check('dòng «Đang lưu…» hiện trên thanh trên', (hoi('[data-album-luu]')?.textContent ?? '') === t('Saving…'));
  await lang(1300);
  const boSauSua = bo(st().album);
  const trenDia = JSON.parse(dia.get(fileAlbum) ?? 'null');
  check('sau debounce, file trên đĩa mang ĐÚNG ô/bố cục vừa sửa', JSON.stringify(bo(trenDia)) === JSON.stringify(boSauSua));
  check('trạng thái lưu = «đã ghi» + dòng «Đã lưu HH:MM»', st().trangThaiLuu === 'da-ghi' && (hoi('[data-album-luu]')?.textContent ?? '').startsWith(t('Saved {time}', { time: '' }).trim()), hoi('[data-album-luu]')?.textContent ?? '');

  // ── LU-4 · Về danh sách ────────────────────────────────────────────────────────────────────
  console.log('─── LU-4. «‹» trong editor về «Tất cả album» — không đóng màn, thẻ mang số mới');
  /* CÚ SỬA NGAY TRƯỚC KHI RỜI (chưa hết debounce) — đây là phép chứng minh `chotLuuNgay` chụp
     đúng bản: bản cũ `.then(() => ghiNgay(get))` đọc lại store SAU `set({album:null})` ⇒ mất. */
  await bam(nutChu(t('Add page'))[0], t('Add page'));
  const boTruocRoi = bo(st().album);
  const soTrangTruocRoi = st().album?.trang.length ?? 0;
  /* ĐI QUA STORE, KHÔNG QUA NÚT (07/09 v8): mũi tên «‹» nay sống ở header chung (`App.tsx`),
     ngoài cây mà gate này dựng. Nút ấy gọi đúng `dongAlbum()`, nên gọi thẳng hàm là đo đúng
     ĐƯỜNG mà nút đi — phần còn thiếu là «cái nút có thật và nối đúng dây», và đó là việc của một
     phép ở tầng vỏ app (ghi nợ). */
  await act(async () => { useAlbumStore.getState().dongAlbum(); });
  await lang(80);
  check('`album` về null, màn vẫn mở', st().album === null && st().dangMo);
  check('danh sách hiện ĐÚNG một thẻ', hoiHet('[data-album-the]').length === 1);
  check('thẻ nói «{p} trang · {n} ảnh» với số MỚI (mục lục đọc lại sau lượt ghi chốt)', (hoi('[data-album-the]')?.textContent ?? '').includes(t('{p} pages · {n} photos', { p: String(soTrangTruocRoi), n: '4' })), hoi('[data-album-the]')?.textContent ?? '');
  /* «Album mới» nay là Ô ĐẦU TIÊN CỦA LƯỚI (lệnh Boss), không phải nút ở thanh trên — vẫn đúng
     MỘT nút trên cả màn, và đó là điều phép này vốn canh. */
  check('«Album mới» là ô đầu lưới, đúng một nút trên cả màn',
    nutChu(t('New Album')).length === 1 && !!manAlbum()?.querySelector('[data-album-them]'));

  // ── LU-5 · Mở lại ──────────────────────────────────────────────────────────────────────────
  console.log('─── LU-5. Mở lại từ thẻ: nội dung + bố cục y hệt, kể cả cú sửa cuối');
  await bam(hoi('[data-album-the] button[title="' + t('Open this album') + '"]'), t('Open this album'));
  await lang(80);
  check('bấm thẻ ⇒ `album` nạp lại từ đĩa, editor hiện', !!st().album && hoiHet('[data-album-cell]').length > 0);
  check('ROUND-TRIP: ô/bố cục sau khi mở lại = trước khi rời (kể cả trang vừa thêm)', JSON.stringify(bo(st().album)) === JSON.stringify(boTruocRoi), `${st().album?.trang.length}/${soTrangTruocRoi} trang`);
  check('cùng id quyển', st().album?.id === alb1?.id);
  /* Mở quyển ⇒ effect canh mặt chạy một lượt `capNhat` (hành vi 23/08) ⇒ một lượt ghi nữa; sau
     debounce trạng thái phải về «đã ghi», và file trên đĩa vẫn cùng ô/bố cục. */
  await lang(1300);
  check('sau lượt canh-mặt-khi-mở, trạng thái lưu về «đã ghi»', st().trangThaiLuu === 'da-ghi', st().trangThaiLuu);
  check('…và đĩa vẫn giữ đúng ô/bố cục', JSON.stringify(bo(JSON.parse(dia.get(fileAlbum) ?? 'null'))) === JSON.stringify(boTruocRoi));

  // ── LU-6 · Xuất ────────────────────────────────────────────────────────────────────────────
  console.log('─── LU-6. Xuất qua đường hiện có: con số trước, tiến trình, kết quả; lỗi đọc được');
  so.length = 0;
  await bam(nutChu(t('Export album'))[0], t('Export album'));
  const hopXuat = hopThoai(t('Export album'));
  check('hộp Xuất mở, dòng phụ là TÊN QUYỂN', !!hopXuat && (hopXuat.textContent ?? '').includes(alb1?.ten ?? '∅'));
  const soTrangXuat = st().album?.trang.filter((x) => x.doc.tiles.some((o) => o.photoId)).length ?? 0;
  /* 05/09 (họ hộp thoại, Q12): con số đứng ở DÒNG TÓM TẮT chân hộp («2 trang · PDF + JPG · ước
     tính …»), không còn là callout «Sẽ ghi 2 trang.» trong thân — phép này soi đúng chỗ mới. */
  check('hộp nói TRƯỚC số trang sẽ ghi (dòng tóm tắt ở chân)', (hopXuat?.textContent ?? '').includes(`${t('{p} pages', { p: soTrangXuat })} · PDF + JPG`));
  await bam(hopXuat ? nutChu(t('Choose…'), hopXuat)[0] : undefined, t('Choose…'));
  await lang(30);
  check('chọn thư mục qua hộp thoại hệ thống (Tauri) ⇒ đường dẫn hiện trong hộp', (hopThoai(t('Export album'))?.textContent ?? '').includes('/tmp/xuat'));
  const nutChayXuat = hopThoai(t('Export album')) ? nutChu(t('Export album'), hopThoai(t('Export album'))!)[0] : undefined;
  check('nút «Xuất album» trong hộp sáng', !!nutChayXuat && !nutChayXuat.disabled);
  await bam(nutChayXuat, t('Export album'));
  await lang(60);
  check('đang chạy: hộp hiện thanh tiến độ + nút Huỷ', !!hopThoai(t('Export album'))?.querySelector('[role="progressbar"]') && !!nutChu(t('Cancel'), hopThoai(t('Export album'))!)[0]);
  await lang(1200);
  const thuTu = so.filter((l) => l.url.startsWith('/jobs') || l.url.startsWith('/album/pdf')).map((l) => `${l.method} ${l.url.split('?')[0]}`);
  check('thứ tự engine: POST /jobs → GET /jobs/:id → POST /album/pdf', thuTu[0] === 'POST /jobs' && thuTu.some((x) => x.startsWith('GET /jobs/')) && thuTu[thuTu.length - 1] === 'POST /album/pdf', thuTu.join(' → '));
  const ketQua = hopThoai(t('Export album'))?.textContent ?? '';
  check('kết quả «n trang · PDF x MB» + nút «Mở thư mục»', ketQua.includes(t('{n} pages · PDF {mb} MB', { n: String(soTrangXuat), mb: (1.85 * soTrangXuat).toFixed(1) })) && !!nutChu(t('Open folder'), hopThoai(t('Export album'))!)[0], ketQua.slice(-80));
  await bam(nutChu(t('Close'), hopThoai(t('Export album'))!)[0], t('Close'));
  // Lỗi rõ: engine thiếu cờ albumPdf ⇒ câu lỗi đọc được trên MÀN, không im lặng.
  coCoPdf = false;
  await bam(nutChu(t('Export album'))[0], t('Export album'));
  await bam(hopThoai(t('Export album')) ? nutChu(t('Choose…'), hopThoai(t('Export album'))!)[0] : undefined, t('Choose…'));
  await lang(30);
  await bam(nutChu(t('Export album'), hopThoai(t('Export album'))!)[0], t('Export album'));
  await lang(1300);
  coCoPdf = true;
  const loiMan = (manAlbum()?.textContent ?? '');
  check('engine thiếu `albumPdf` ⇒ lỗi ĐỌC ĐƯỢC trên màn album (JPG đã ghi, PDF chưa)', loiMan.includes(t('This engine build cannot write album PDFs yet — restart the engine on the current build. The page JPEGs are already on disk.')));
  await bam(nutChu(t('Close'), hopThoai(t('Export album'))!)[0], t('Close'));

  // ── LU-7 · Escape từng nấc + xoá phải hỏi ──────────────────────────────────────────────────
  console.log('─── LU-7. Escape lùi từng nấc; xoá album phải hỏi lại');
  await act(async () => { goPhim(win, doc.body, 'Escape'); await nghi(60); });
  check('Escape trong editor ⇒ về danh sách (màn vẫn mở)', st().album === null && st().dangMo);
  await bam(nutNhan(t('Delete album')), t('Delete album'));
  /* Nút thùng rác là IconButton (chỉ `aria-label`, không chữ); nút xác nhận của ConfirmPopover
     mới mang CHỮ «Xoá album» — nên tìm theo chữ là tìm đúng nút xác nhận. */
  const hopHoi = nutChu(t('Delete album'))[0];
  check('bấm thùng rác ⇒ HỎI LẠI (ConfirmPopover), chưa xoá gì', !!hopHoi && hoiHet('[data-album-the]').length === 1 && st().danhSach.length === 1);
  await bam(nutChu(t('Cancel'))[0], t('Cancel'));
  await lang(40);
  check('Huỷ ⇒ thẻ còn nguyên, hộp hỏi đóng', hoiHet('[data-album-the]').length === 1 && st().danhSach.length === 1 && nutChu(t('Delete album')).length === 0);
  await act(async () => { goPhim(win, doc.body, 'Escape'); await nghi(40); });
  check('Escape ở danh sách ⇒ đóng màn về Retouch', !st().dangMo);
  await act(async () => { st().moManAlbum(); await nghi(40); });
  check('mở lại màn ⇒ vào danh sách (không nhảy thẳng editor vì `album` đã null)', st().dangMo && st().album === null && hoiHet('[data-album-the]').length === 1);
  await bam(nutNhan(t('Delete album')), t('Delete album'));
  const xacNhan = nutChu(t('Delete album'))[0];
  await bam(xacNhan, t('Delete album') + ' (xác nhận)');
  await lang(60);
  check('xác nhận ⇒ thẻ biến mất, mục lục rỗng, file quyển bị ghi rỗng', hoiHet('[data-album-the]').length === 0 && st().danhSach.length === 0 && dia.get(fileAlbum) === '');
  check('danh sách rỗng ⇒ màn trống trở lại với một nút chính', !!hoi('[data-album-trong]') && nutChu(t('New Album')).length === 1);

  // ── LU-8 · Shoot ───────────────────────────────────────────────────────────────────────────
  console.log('─── LU-8. Shoot: bấm một buổi phải dẫn tới ảnh của nó');
  {
    const s = useStore.getState();
    const idA = s.taoBuoi({ tenKhach: 'A', ngayChup: '2026-09-05', ghiChu: '', trangThai: 'chua-chinh', presetMacDinh: null, thuMucGoc: ['/tmp/luong'], anhIds: ANH } as never);
    const idB = s.taoBuoi({ tenKhach: 'B', ngayChup: '2026-09-05', ghiChu: '', trangThai: 'chua-chinh', presetMacDinh: null, thuMucGoc: ['/tmp/b'], anhIds: [] } as never);
    const idC = s.taoBuoi({ tenKhach: 'C', ngayChup: '2026-09-05', ghiChu: '', trangThai: 'chua-chinh', presetMacDinh: null, thuMucGoc: [], anhIds: [] } as never);
    const buoi = (id: string) => useStore.getState().buois.find((b) => b.id === id)!;
    const goiMoThuMuc: string[] = [];
    const onMo = (b: { id: string }) => { goiMoThuMuc.push(b.id); useStore.getState().chonBuoi(b.id); };
    const toastTruoc = useStore.getState().toasts.length;
    moBuoiThat(buoi(idA), onMo, t);
    check('buổi có ảnh ĐANG MỞ ⇒ chỉ đổi nhãn, không nạp lại thư mục', useStore.getState().buoiId === idA && goiMoThuMuc.length === 0);
    moBuoiThat(buoi(idB), onMo, t);
    check('buổi có thư mục gốc mà ảnh chưa mở ⇒ nạp lại thư mục (đường mở-lại của mục 7)', goiMoThuMuc[0] === idB && useStore.getState().buoiId === idB);
    moBuoiThat(buoi(idC), onMo, t);
    const toastMoi = useStore.getState().toasts.slice(toastTruoc);
    check('buổi trống ⇒ đổi nhãn + toast nói bước tiếp theo', useStore.getState().buoiId === idC && goiMoThuMuc.length === 1 && toastMoi.some((x) => x.text.includes('C')), toastMoi.map((x) => x.text).join(' | '));
    useStore.getState().chonBuoi(null);
  }

  /* ── LU-10 · KHỔ ẢNH VÀ CACHE PHẢI HẾT HẠN KHI ẢNH ĐƯỢC CHỈNH (08/09, audit Astra R2-003/004)
     ──────────────────────────────────────────────────────────────────────────────────────────
     Hai lỗi anh em, cùng một gốc «không có số hiệu bản dựng»:
       R2-003 khoá cache ô album gồm `lastRenderMs` — THỜI LƯỢNG render, không phải số hiệu. Sửa
              ảnh bằng lô/dán/undo thì tấm ấy không đi qua khung xem lần nào ⇒ khoá không đổi ⇒ ô
              album giữ hình cũ.
       R2-004 `khoAnh` đo bằng `/render-size` với params RỖNG ⇒ khổ FILE GỐC, trong khi engine dán
              ảnh vào ô theo khổ SAU crop. Ảnh crop đổi tỉ lệ thì xem trước và bản in lệch nhau.
     Cả hai phép dưới đây hỏi cùng một câu ở hai nơi: «ảnh vừa đổi, số cũ có tự hết hạn không». */
  console.log('─── LU-10. Ảnh được chỉnh ⇒ khổ đo lại, khoá cache đổi');
  {
    const idAnh = ANH[0];
    const demDo = () => so.filter((x) => x.url.includes('/render-size')).length;
    const revTruoc = useStore.getState().photos[idAnh]?.renderRev ?? -1;

    /* Quyển đã mở từ LU-1 nên khổ ảnh ĐÃ đo xong — chính vì thế lượt gọi dưới đây phải là một
       lượt RỖNG. Đó là phép đối chứng của LU-10c: nếu nó cũng bắn request thì số đo không bao giờ
       hết hạn đúng lúc, nó hết hạn LUÔN LUÔN, và LU-10d phía dưới xanh vô nghĩa. */
    const demTruoc = demDo();
    await useAlbumStore.getState().doKhoAnh([idAnh]);
    check('LU-10a · chưa đổi gì ⇒ KHÔNG hỏi lại engine', demDo() === demTruoc, `${demTruoc}→${demDo()}`);
    check('LU-10b · số đo hiện có mang số hiệu bản dựng hiện tại',
      useAlbumStore.getState().khoAnh[idAnh]?.rev === revTruoc,
      `${useAlbumStore.getState().khoAnh[idAnh]?.rev} vs ${revTruoc}`);

    // Sửa ảnh bằng ĐÚNG cửa của app (không gán tay vào store).
    useStore.getState().setSection('color');
    useStore.getState().selectPhoto(idAnh);
    useStore.getState().setParam('color.exposure', 12, 'commit');
    const revSau = useStore.getState().photos[idAnh]?.renderRev ?? -1;
    check('LU-10c · sửa ảnh ⇒ renderRev TĂNG', revSau > revTruoc, `${revTruoc}→${revSau}`);

    await useAlbumStore.getState().doKhoAnh([idAnh]);
    check('LU-10d · số đo cũ HẾT HẠN ⇒ hỏi lại engine', demDo() > demTruoc, `${demTruoc}→${demDo()}`);
    const goiMoi = so.filter((x) => x.url.includes('/render-size')).at(-1);
    check('LU-10e · /render-size gửi KÈM params (khổ SAU chỉnh sửa, không phải khổ file gốc)',
      !!goiMoi?.body && typeof goiMoi.body.params === 'object' && goiMoi.body.params !== null
        && Object.keys(goiMoi.body.params).length > 0,
      JSON.stringify(goiMoi?.body?.params).slice(0, 90));
    check('LU-10f · số đo mới mang đúng số hiệu bản dựng mới',
      useAlbumStore.getState().khoAnh[idAnh]?.rev === revSau,
      `${useAlbumStore.getState().khoAnh[idAnh]?.rev} vs ${revSau}`);
  }

  /* ── LU-11 · LẬT TRANG NHANH ⇒ VIỆC CỦA TRANG CŨ BỊ BỎ (08/09, audit Astra P-A) ────────────
     Hàng đợi preview nối đuôi nhau, còn ô thì đến rồi đi. Bản cũ chỉ bỏ KẾT QUẢ lúc unmount
     (`song = false`) chứ không rút VIỆC — nên lật qua N trang là engine vẫn dựng đủ N lượt, và
     trang ĐANG NHÌN xếp sau cùng. Nay việc nào tới lượt mà không còn ô nào cần thì bỏ TRƯỚC khi
     gọi engine.
     Phép đo: đếm `/preview` mà engine giả nhận được, và đếm số việc bị bỏ. Đối chứng ở cuối:
     đứng yên một trang thì KHÔNG việc nào bị bỏ — nếu không, phép trên chỉ đang nói «bỏ tất». */
  console.log('─── LU-11. Lật trang nhanh ⇒ việc preview của trang cũ bị bỏ');
  {
    const { soViecDaBo } = await import('../../src/components/album/AlbumCell');
    const demPreview = () => so.filter((x) => x.url.includes('/preview')).length;

    /* Ca trước để lại màn DANH SÁCH — dựng thẳng một quyển nhiều trang qua `datAlbum`, cùng cửa
       mà hộp «Album mới» đi. Bốn ảnh, bốn trang: mỗi trang một ô, lật là mỗi trang một việc. */
    const { dungAlbum, KHO_DUNG_SAN } = await import('../../src/lib/album');
    const quyen = dungAlbum({
      ten: 'Lật nhanh', buoiId: null,
      kho: KHO_DUNG_SAN[0]!.kho, khoId: KHO_DUNG_SAN[0]!.id,
      traiHaiTrang: false, soTrang: 4,
      anh: ANH.map((id) => ({ photoId: id, w: 1024, h: 1536 })),
    });
    if (quyen) await act(async () => { useAlbumStore.getState().datAlbum(quyen); });
    await act(async () => { await nghi(60); });

    vanCham = (u) => u.includes('/preview');   // dựng cuộc đua — xem «VAN LÀM CHẬM» ở đầu file
    const boTruoc = soViecDaBo();
    const previewTruoc = demPreview();

    // Lật qua mọi trang thật nhanh rồi về trang đầu — không chờ lượt nào xong.
    const soTrang = useAlbumStore.getState().album?.trang.length ?? 0;
    check('quyển có nhiều hơn một trang để lật', soTrang > 1, String(soTrang));
    for (let i = 0; i < soTrang; i += 1) {
      await act(async () => { useAlbumStore.getState().chonTrang(i); });
    }
    await act(async () => { useAlbumStore.getState().chonTrang(0); });
    await act(async () => { await nghi(150); });

    const boSau = soViecDaBo();
    check('LU-11a · có việc bị bỏ vì trang đã rời màn hình', boSau > boTruoc, `${boTruoc}→${boSau}`);
    check('LU-11b · và engine KHÔNG bị hỏi đủ một lượt cho mọi trang đã lướt',
      demPreview() - previewTruoc < soTrang * 3,
      `${demPreview() - previewTruoc} lượt /preview cho ${soTrang} trang`);

    // ĐỐI CHỨNG: đứng yên rồi chờ — không việc nào bị bỏ thêm.
    const boYen = soViecDaBo();
    await act(async () => { await nghi(120); });
    check('LU-11c · ĐỐI CHỨNG — đứng yên thì KHÔNG bỏ thêm việc nào',
      soViecDaBo() === boYen, `${boYen}→${soViecDaBo()}`);
    vanCham = null;
  }

  // ── LU-9 · i18n ────────────────────────────────────────────────────────────────────────────
  console.log('─── LU-9. Khoá mới có bản VI');
  for (const k of ['All albums', 'Back to Retouch', 'Remove photo from cell', 'Move page down', 'Add photos…', 'Saved {time}', 'Album of this shoot…', 'Open an album to arrange its pages, then export the PDF.']) {
    check(`VI «${k}»`, i18n.translate('vi', k) !== k, i18n.translate('vi', k));
  }

  await act(async () => { root.unmount(); });
  console.log('='.repeat(72));
  console.log(`${passed} ✓ · ${failed} ✗`);
  if (passed === 0) { console.log('✗ không chạy phép thử nào — chính gate này đã hỏng'); process.exitCode = 1; return; }
  if (failed) { process.exitCode = 1; throw new Error(`✗ ${failed} phép ĐỎ — luồng album chưa chạy trọn`); }
  console.log('✓ XANH: bảy bước của album đi trọn trên màn thật, và cú sửa cuối không rơi khi rời quyển.');
}
