/**
 * DÒNG HÀNG ĐỢI + BẢNG FORMAT TRÊN DOM THẬT (jsdom) — bắt ba lỗi giao diện đã xảy ra 22/08.
 *
 *   npx tsx scripts/download/check-row.ts
 *
 *   DL-05  mục DONE có log phải LỘ nút «Xem log» + chip «⚠ N» khi log có dòng WARNING — bản cũ
 *          chỉ vẽ nút khi `failed || logOpen` mà `logOpen` chỉ bật được từ chính nút ấy (vòng
 *          phụ thuộc), nên mọi cảnh báo của yt-dlp lúc tải xong vô hình.
 *   DL-03  bảng format: dòng TRỘN SẴN đứng trước dòng CHỈ HÌNH, và dòng chỉ hình có chip chữ.
 *   DL-07  stage `converting` → nhãn CONVERTING, không phải MERGING/DOWNLOADING.
 *   DL-08  nút «Mở trong Fast Cut»: bật với .mp4, mờ với .mp3.
 *   DL-02  (10/09) nút «Tải lại» trên dòng done: hộp dùng lại thang chọn, giá trị đầu = bản chụp,
 *          xác nhận gọi store đúng MỘT lần dù bấm đúp; dòng «Kept from the last run».
 *
 * Dựng môi trường bằng `scripts/cut/dom-that.ts` (cùng jsdom của repo) — import động SAU khi mở
 * môi trường, vì React DOM đọc `window`/`document` lúc import.
 */
import { moMoiTruong, bamTrai } from '../../scripts/cut/dom-that';

const failures: string[] = [];
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  (globalThis as any).matchMedia = win.matchMedia;
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  /* Nạp mã app qua VITE (ssrLoadModule) như `scripts/cut/verify-source-handoff.ts`: QueueItemRow
     → host.ts → store của host, mà store ấy đọc `import.meta.env.DEV` lúc import — tsx không có
     biến đó. Vite cũng là trình nạp duy nhất cho cả `react` để component và `act` là MỘT React. */
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en'); // khoá = câu tiếng Anh; so chuỗi không phụ thuộc bản dịch
  const { useStore } = await vite.ssrLoadModule('/src/download/store/useStore.ts');
  const { QueueItemRow } = await vite.ssrLoadModule('/src/download/components/QueueItemRow.tsx');
  /* Câu lỗi lấy TỪ CHÍNH module app, không chép chuỗi sang đây: hai bản chép của một câu là hai
     thứ sẽ lệch, và lúc lệch thì phép thử xanh trong khi nút thật không mọc. */
  const { COOKIES_NEED_FULL_DISK_ACCESS, NEEDS_SIGN_IN_COOKIES_OFF, NEEDS_SIGN_IN_COOKIES_ON } =
    await vite.ssrLoadModule('/src/download/core/explainError.ts');
  const { FormatList } = await vite.ssrLoadModule('/src/download/components/FormatList.tsx');
  type QueueItem = import('../../src/download/core/types').QueueItem;

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const render = async (node: React.ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };
  const text = () => host.textContent ?? '';
  const buttons = () => [...host.querySelectorAll('button')] as HTMLButtonElement[];
  const byLabel = (label: string) => buttons().find((b) => b.getAttribute('aria-label') === label);

  const base: QueueItem = {
    id: 'i1',
    url: 'https://www.youtube.com/watch?v=x',
    source: 'youtube',
    state: 'done',
    percent: 100,
    settings: null,
    title: 'Video thử',
    outputPath: '/Users/me/Downloads/Video thử.mp4',
  };

  console.log('\nDL-05 — mục DONE lộ log + chip cảnh báo');
  const WARN = 'WARNING: [youtube] x: mweb client https formats require a GVS PO Token which was not provided.';
  await render(<QueueItemRow item={{ ...base, logTail: ['[youtube] x: Downloading webpage', WARN] }} />);
  /* 08/09 (lệnh Boss): nút log là một ICON trong cụm trailing, cạnh «Hiện trong Finder», và log
     hiện trong POPOVER — không còn một hàng chữ riêng dưới tên video. Gate đổi theo DÁNG MỚI mà
     giữ nguyên bốn câu hỏi cũ: có nút không · bấm có ra log không · chip cảnh báo · không log thì
     không vẽ nút. Tìm bằng `aria-label` thay vì `textContent` vì nút nay không có chữ. */
  check('có nút log trên mục DONE', !!byLabel('Show the raw log'));
  check('…và nó là một ICON trong cụm, không phải một hàng chữ riêng',
    (byLabel('Show the raw log')?.textContent ?? '') === '',
    JSON.stringify(byLabel('Show the raw log')?.textContent));
  check('chip «1 WARNING(S)» hiện trên dòng', text().includes('1 WARNING(S)'), text().slice(0, 200));
  {
    const btn = byLabel('Show the raw log')!;
    check('trước khi bấm: log CHƯA hiện', !text().includes('GVS PO Token'));
    await act(async () => {
      bamTrai(win, btn);
    });
    check('bấm nút → popover mở, thấy nguyên văn dòng WARNING', text().includes('GVS PO Token'));
    check('…và nút khai `aria-expanded` để trình đọc màn hình biết',
      byLabel('Show the raw log')?.getAttribute('aria-expanded') === 'true',
      String(byLabel('Show the raw log')?.getAttribute('aria-expanded')));
  }
  await render(<QueueItemRow item={{ ...base, id: 'i2', logTail: ['[download] 100%'] }} />);
  check('log không có WARNING → KHÔNG có chip cảnh báo', !text().includes('WARNING(S)'));
  await render(<QueueItemRow item={{ ...base, id: 'i3' }} />);
  check('không có log → KHÔNG vẽ nút log', !byLabel('Show the raw log'));

  /* ── DL-13 · THUMBNAIL PHẢI GIÚP NHẬN RA CLIP (08/09, audit Astra §4.2) ────────────────────
     Khung 16:10 ngang cố định là ĐÚNG (dòng không được nhảy chiều cao theo tỉ lệ từng video),
     nhưng `object-cover` trên khung ấy cắt mất gần hết một video DỌC — thứ studio này tải nhiều
     nhất. Và tên video dài bị `truncate` mà `tooltip` lại là URL, tức thứ duy nhất bị giấu thì
     không đọc lại được ở đâu. Hai phép dưới ghim cả hai. */
  console.log('\nDL-13 — thumbnail và tên đầy đủ (§4.2)');
  {
    const dai = 'Một cái tên video rất dài để chắc chắn nó bị cắt trong cột hẹp của hàng đợi';
    await render(<QueueItemRow item={{ ...base, id: 'i13', title: dai, thumbnailUrl: 'https://x/t.jpg' }} />);
    const anh = host.querySelector('img') as HTMLImageElement | null;
    check('có thumbnail', !!anh);
    check('thumbnail dùng object-contain (ảnh DỌC không bị cắt còn một lát)',
      (anh?.className ?? '').includes('object-contain'), anh?.className ?? '');
    check('…và khung vẫn CỐ ĐỊNH 16:10 (dòng không nhảy chiều cao)',
      (anh?.className ?? '').includes('h-10') && (anh?.className ?? '').includes('w-16'),
      anh?.className ?? '');
    const coTitle = [...host.querySelectorAll('[title]')]
      .some((e) => (e.getAttribute('title') ?? '').includes(dai));
    check('tên đầy đủ đọc lại được khi hover (không chỉ có URL)', coTitle,
      [...host.querySelectorAll('[title]')].map((e) => e.getAttribute('title')).join(' | ').slice(0, 120));
  }

  console.log('\nDL-08 — nút «Mở trong Fast Cut»');
  await render(<QueueItemRow item={{ ...base, id: 'i4' }} />);
  check('.mp4 → nút Open in Fast Cut BẬT', byLabel('Open in Fast Cut')?.disabled === false);
  await render(<QueueItemRow item={{ ...base, id: 'i5', outputPath: '/Users/me/Downloads/a.mp3' }} />);
  check('.mp3 → nút Open in Fast Cut MỜ (disabled), vẫn có mặt', byLabel('Open in Fast Cut')?.disabled === true);
  await render(<QueueItemRow item={{ ...base, id: 'i6', outputPath: undefined }} />);
  check('không có outputPath → nút mờ, không ẩn (§I-10)', byLabel('Open in Fast Cut')?.disabled === true);
  /* 24/08: .webm là file HÌNH (VP9 trộn sẵn lọt nhánh lui `b`) mà Cut không nhận — nút mờ là
     đúng, nhưng tooltip phải nói theo ĐỊNH DẠNG. Bản cũ gọi nó là «Audio files» — manh mối sai
     hoàn toàn cho người đang cầm một file video không mở được. */
  await render(<QueueItemRow item={{ ...base, id: 'i7', outputPath: '/Users/me/Downloads/vp9.webm' }} />);
  {
    const nutCut = byLabel('Open in Fast Cut');
    check('.webm → nút Open in Fast Cut MỜ (Cut không nhận webm)', nutCut?.disabled === true);
    check('.webm → tooltip nói theo định dạng, KHÔNG gọi nhầm là file tiếng',
      /format/i.test(nutCut?.getAttribute('title') ?? '') && !/audio/i.test(nutCut?.getAttribute('title') ?? ''),
      `title=${nutCut?.getAttribute('title')}`);
  }

  console.log('\nDL-07 — nhãn giai đoạn');
  await render(<QueueItemRow item={{ ...base, id: 'i7', state: 'merging', stage: 'converting', percent: null }} />);
  check('merging + converting → «CONVERTING»', text().includes('CONVERTING') && !text().includes('MERGING'));
  await render(<QueueItemRow item={{ ...base, id: 'i8', state: 'merging', stage: 'merging', percent: null }} />);
  check('merging + merging → «MERGING»', text().includes('MERGING'));

  console.log('\nDL-10 — mục ĐANG TẢI phải kể tiến độ bằng số, không phải một dòng câm');
  /* Mũi F3 27/08: pha LOADING của Download chưa ai đo — check-hang-cho đo hàng đợi, các ca trên
     đo DONE/FAILED/MERGING. Hai ca dưới ghim hợp đồng hiển thị của một mục `downloading`:
     (1) biết phần trăm → %, thanh tiến độ CÓ SỐ, tốc độ, thời gian còn lại, byte đã/tổng,
         và nút Huỷ — đủ để người dùng quyết «chờ hay thôi» mà không phải đoán;
     (2) KHÔNG biết phần trăm (livestream/HLS không khai) → vệt chạy vô định + chữ DOWNLOADING,
         không ghim 0% (ghim 0% là nói dối rằng app đang treo — chú thích ngay trong Row). */
  await render(<QueueItemRow item={{
    ...base, id: 'i9', state: 'downloading', percent: 42.4,
    /* Thang 1000 (formatBytes.ts — so số với Finder), không phải 1024: 2 500 000 = «2.5 MB/s». */
    speedBytesPerSec: 2_500_000, etaSec: 75,
    downloadedBytes: 400_000_000, totalBytes: 950_000_000,
  }} />);
  check('đang tải có %: chip trạng thái in «42%»', text().includes('42%'), text().slice(0, 200));
  check('thanh tiến độ CÓ SỐ (aria «Download progress»), không phải vệt vô định',
    !!host.querySelector('[aria-label="Download progress"]') &&
    !host.querySelector('[aria-label="Downloading — no percentage available"]'));
  check('dòng mono kể tốc độ («2.5 MB/s»)', /2[.,]5\s*MB\/s/.test(text()), text().slice(0, 250));
  check('…và thời gian còn lại («1:15 left»)', text().includes('1:15'), text().slice(0, 250));
  check('…và byte đã/tổng («400 MB / 950 MB»)', /400\s*MB\s*\/\s*950\s*MB/.test(text()), text().slice(0, 250));
  check('có nút Huỷ ngay trên dòng đang tải', !!byLabel('Cancel this download'));
  await render(<QueueItemRow item={{ ...base, id: 'i10', state: 'downloading', percent: null }} />);
  check('đang tải KHÔNG %: chữ «Downloading» + vệt chạy vô định, không ghim 0%',
    text().includes('Downloading') &&
    !!host.querySelector('[aria-label="Downloading — no percentage available"]') &&
    !text().includes('0%'));

  console.log('\nDL-09 — chip cookie + nút mở cài đặt');
  /* Chip cookie theo BẢN CHỤP của mục (`item.settings`) khi mục đã chạy, theo thiết lập hiện thời
     khi chưa — cùng luật đọc với chip chất lượng ngay cạnh. Phép thử dựng cả hai cửa, vì cửa
     «chưa chạy» đi qua store còn cửa «đã chạy» thì không. */
  const SNAP = {
    outputDir: '/Users/me/Downloads', quality: 'best', audioFormat: 'mp3', subtitles: false,
    autoSubtitles: false, subtitleLangs: 'vi,en,ko', thumbnail: false, idInFileName: false,
  } as const;

  await act(async () => {
    useStore.setState({ settings: { ...SNAP, cookieBrowser: 'off' } });
  });
  await render(<QueueItemRow item={{ ...base, id: 'c1', state: 'ready', percent: null }} />);
  check('cookie TẮT → KHÔNG có chip nào của nhóm cookie', !/SAFARI|CHROME|FIREFOX/.test(text()), text().slice(0, 200));

  await act(async () => {
    useStore.setState({ settings: { ...SNAP, cookieBrowser: 'safari' } });
  });
  await render(<QueueItemRow item={{ ...base, id: 'c2', state: 'ready', percent: null }} />);
  check('cookie BẬT, mục CHƯA chạy → chip theo thiết lập hiện thời («SAFARI»)', text().includes('SAFARI'), text().slice(0, 250));

  /* Bản chụp THẮNG thiết lập hiện thời: người dùng tắt công tắc lúc mục đang tải thì dòng ấy vẫn
     đang chạy VỚI cookie, và chip phải nói sự thật về lượt đang chạy chứ không về ô vừa bấm. */
  await render(
    <QueueItemRow item={{ ...base, id: 'c3', state: 'downloading', percent: 10, settings: { ...SNAP, cookieBrowser: 'chrome' } }} />,
  );
  check('bản chụp THẮNG thiết lập hiện thời («CHROME», không phải «SAFARI»)',
    text().includes('CHROME') && !text().includes('SAFARI'), text().slice(0, 250));
  await render(
    <QueueItemRow item={{ ...base, id: 'c4', state: 'done', settings: { ...SNAP, cookieBrowser: 'off' } }} />,
  );
  check('mục đã chạy KHÔNG cookie → không chip, dù công tắc chung đang bật',
    !/SAFARI|CHROME|FIREFOX/.test(text()), text().slice(0, 250));

  /* Nút «Mở cài đặt» chỉ mọc trên đúng những câu lỗi mà cài đặt cookie chữa được — không mọc trên
     một lỗi mạng, và KHÔNG mọc trên câu «đã bật cookie mà vẫn trượt» (cài đặt không chữa được ca
     ấy; thứ phải làm là đi đăng nhập trong trình duyệt). */
  const openLabel = 'Open the Download settings';
  const hasOpen = () => buttons().some((b) => b.textContent === openLabel);
  await act(async () => {
    useStore.setState({ settings: { ...SNAP, cookieBrowser: 'off' } });
  });
  await render(
    <QueueItemRow item={{ ...base, id: 'c5', state: 'failed', error: NEEDS_SIGN_IN_COOKIES_OFF }} />,
  );
  check('lỗi «cần đăng nhập, cookie đang tắt» → CÓ nút mở cài đặt', hasOpen());
  await render(
    <QueueItemRow item={{ ...base, id: 'c6', state: 'failed', error: COOKIES_NEED_FULL_DISK_ACCESS }} />,
  );
  check('lỗi Full Disk Access → CÓ nút mở cài đặt', hasOpen());
  await render(
    <QueueItemRow item={{ ...base, id: 'c7', state: 'failed', error: NEEDS_SIGN_IN_COOKIES_ON }} />,
  );
  check('lỗi «cookie đã bật mà vẫn trượt» → KHÔNG có nút (cài đặt không chữa được ca này)', !hasOpen());
  await render(
    <QueueItemRow item={{ ...base, id: 'c8', state: 'failed', error: 'The connection failed — check the network and try again.' }} />,
  );
  check('lỗi mạng → KHÔNG có nút mở cài đặt', !hasOpen());

  /* ── ĐÃ TẢI, NHƯNG KHÔNG BẰNG COOKIE (29/08) ────────────────────────────────────────────
     Dòng này là ca mà bản 3.7 không hề có: mục THÀNH CÔNG mà vẫn phải nói ra một điều. Ba thứ
     phải cùng đúng trên một dòng, và cả ba đều dễ rơi rụng khi ai đó dọn lại phần render:
       · dòng nhắc có mặt và có TÊN trình duyệt (không phải một câu chung chung «cookie lỗi»)
       · chip COOKIE KHÔNG mọc — lượt ấy không cầm cookie nào, chip là một lời nói dối
       · nút «Mở cài đặt» CÓ mọc, dù mục không failed nên không có `item.error` nào để bắt */
  await render(
    <QueueItemRow item={{ ...base, id: 'c9', state: 'done', settings: { ...SNAP, cookieBrowser: 'off' }, cookieFallback: 'firefox' }} />,
  );
  check('rơi về → dòng nhắc nói rõ ĐÃ TẢI MÀ KHÔNG DÙNG COOKIE, kèm tên trình duyệt',
    /firefox/i.test(text()) && /without them|không dùng cookie/i.test(text()), text().slice(0, 400));
  /* Chip in tên VIẾT HOA (`cookieBrowser.toUpperCase()`), dòng nhắc in tên chữ thường (tham số
     `{browser}` giữ nguyên đối số yt-dlp) — nên «có FIREFOX viết hoa trong text» phân biệt được
     chip với dòng nhắc mà không cần dò cây DOM. */
  check('rơi về → KHÔNG mọc chip COOKIE (lượt ấy không cầm cookie nào)',
    !/SAFARI|CHROME|FIREFOX/.test(text()), text().slice(0, 300));
  check('rơi về → CÓ nút mở cài đặt, dù mục KHÔNG failed', hasOpen());

  await act(async () => {
    useStore.setState({ settings: { ...SNAP, cookieBrowser: 'off' } });
  });


  /* ── DL-02 · NÚT «TẢI LẠI» TRÊN DÒNG DONE (10/09, gói B, brief §4.4) ──────────────────────
     Nút phải THẤY ĐƯỢC trên mọi dòng done, cùng cụm mở file / Finder; bấm ra một hộp dùng lại hai
     thang chọn của cột tuỳ chọn + thư mục; giá trị ban đầu là BẢN CHỤP lượt đã chạy (MP3); xác
     nhận gọi `redownloadItem` ĐÚNG MỘT LẦN dù bấm đúp; dòng «Kept from the last run» hiện khi có
     `lanTruoc`. Store ở đây bị thay bằng gián điệp — máy trạng thái thật đo ở `check-hang-cho` CA H. */
  console.log('\nDL-02 — nút Tải lại trên dòng DONE');
  {
    const goi: { id: string; chon: unknown }[] = [];
    const thatRedownload = useStore.getState().redownloadItem;
    useStore.setState({ redownloadItem: (id: string, chon: unknown) => { goi.push({ id, chon }); return goi.length === 1; } });
    const SNAP = { ...useStore.getState().settings, quality: 'audio', audioFormat: 'mp3', outputDir: '/Users/me/Music' };
    await render(<QueueItemRow item={{ ...base, id: 'r1', outputPath: '/Users/me/Music/a.mp3', settings: SNAP }} />);
    const nutTaiLai = byLabel('Re-download');
    check('dòng DONE có nút «Re-download», tooltip nói file cũ giữ nguyên', !!nutTaiLai && (nutTaiLai.getAttribute('title') ?? '').includes('the finished file stays'));
    /* ↻ bọc trong `PopoverAnchor` (một vỏ để bung hộp) nên cha trực tiếp khác nút Finder — «cùng cụm»
       = cụm trailing chứa nút Finder cũng chứa ↻, và ↻ đứng SAU Finder, TRƯỚC nút X. */
    const cumFinder = byLabel('Show the file in Finder')?.parentElement ?? null;
    const thuTu = cumFinder ? [...cumFinder.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')) : [];
    check('…nút đứng CÙNG cụm với «Show the file in Finder», sau Finder và trước X', !!nutTaiLai && !!cumFinder && cumFinder.contains(nutTaiLai)
      && thuTu.indexOf('Show the file in Finder') < thuTu.indexOf('Re-download') && thuTu.indexOf('Re-download') < thuTu.indexOf('Remove this item from the list'),
      thuTu.join(' → '));
    check('trước khi bấm: KHÔNG có hộp', !host.querySelector('[data-download-tailai]'));
    await act(async () => { bamTrai(win, nutTaiLai!); });
    const hop = () => host.querySelector('[data-download-tailai]') as HTMLElement | null;
    check('bấm ⇒ hộp mở, có tên mục', !!hop() && (hop()?.textContent ?? '').includes('Video thử'));
    const trongHop = () => [...(hop()?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
    const oMp3 = trongHop().find((b) => (b.textContent ?? '').trim() === 'MP3');
    check('giá trị ban đầu = BẢN CHỤP lượt đã chạy: ô MP3 đang chọn', oMp3?.getAttribute('aria-pressed') === 'true' || oMp3?.getAttribute('aria-checked') === 'true' || oMp3?.getAttribute('aria-selected') === 'true',
      `${oMp3?.getAttribute('aria-pressed')}/${oMp3?.getAttribute('aria-checked')}/${oMp3?.getAttribute('aria-selected')}`);
    check('thư mục ban đầu = thư mục lượt đã chạy', (hop()?.textContent ?? '').includes('/Users/me/Music'));
    check('chưa xác nhận thì CHƯA gọi store (không tự chạy bằng thiết lập cũ)', goi.length === 0);
    const oBest = trongHop().find((b) => (b.textContent ?? '').trim() === 'Best')!;
    await act(async () => { bamTrai(win, oBest); });
    const batDau = trongHop().find((b) => (b.textContent ?? '').includes('Start the re-download'))!;
    check('có nút «Start the re-download», là nút chính (bg-brand)', !!batDau && batDau.className.includes('bg-brand'));
    await act(async () => { bamTrai(win, batDau); });
    await act(async () => { if (host.contains(batDau)) bamTrai(win, batDau); });
    check('xác nhận (bấm đúp) ⇒ store được gọi ĐÚNG MỘT lần với Video/best + thư mục', goi.length === 1
      && (goi[0].chon as any).quality === 'best' && (goi[0].chon as any).outputDir === '/Users/me/Music', JSON.stringify(goi));
    check('…và hộp đóng', !hop());
    check('cú bấm trong hộp KHÔNG đổi mục đang chọn của hàng đợi', useStore.getState().selectedId === null, String(useStore.getState().selectedId));
    useStore.setState({ redownloadItem: thatRedownload });

    await render(<QueueItemRow item={{ ...base, id: 'r2', state: 'downloading', percent: 10, settings: { ...SNAP, quality: 'best' },
      lanTruoc: { outputPath: '/Users/me/Music/a.mp3', nhan: 'MP3' } }} />);
    check('mục có `lanTruoc` ⇒ dòng «Kept from the last run: MP3 · a.mp3»', text().includes('Kept from the last run') && text().includes('a.mp3'));
    check('…dòng ấy có nút mở Finder tới file cũ', !!byLabel('Show the previous file in Finder'));
    await render(<QueueItemRow item={{ ...base, id: 'r3', state: 'ready', taiLai: { quality: '720', audioFormat: 'mp3', outputDir: '/Users/me/Music' } }} />);
    check('mục ready mang bộ chọn tải lại ⇒ chip chất lượng đọc theo bộ chọn (720p), không theo thiết lập chung', text().includes('720p'));
    check('mục KHÔNG done ⇒ không có nút «Re-download»', !byLabel('Re-download'));
  }

  console.log('\nDL-03 — bảng format');
  await act(async () => {
    useStore.setState({
    selectedId: 'f1',
    items: [
      {
        ...base,
        id: 'f1',
        state: 'ready',
        formats: [
          { formatId: '313', ext: 'webm', height: 2160, tbr: 9000, vcodec: 'vp9', acodec: 'none' },
          { formatId: '140', ext: 'm4a', tbr: 129, vcodec: 'none', acodec: 'mp4a' },
          { formatId: '22', ext: 'mp4', height: 720, tbr: 1500, vcodec: 'avc1', acodec: 'mp4a' },
        ],
      },
    ],
    });
  });
  await render(<FormatList />);
  const rows = buttons().map((b) => b.textContent ?? '');
  check(`dòng đầu sau «Automatic» là #22 (trộn sẵn), không phải #313 — thứ tự: ${rows.map((r) => r.match(/#\d+/)?.[0] ?? 'auto').join(' → ')}`,
    rows[1]?.includes('#22') && rows[2]?.includes('#313') && rows[3]?.includes('#140'));
  check('dòng #313 mang chip «NO AUDIO · merged»', rows[2]?.includes('NO AUDIO · merged') === true);
  check('dòng #140 mang chip «AUDIO ONLY»', rows[3]?.includes('AUDIO ONLY') === true);
  check('dòng #22 KHÔNG mang chip nào', !rows[1]?.includes('NO AUDIO') && !rows[1]?.includes('AUDIO ONLY'));

  /* ── DL-C14 · CỘT DUNG LƯỢNG KHÔNG ĐƯỢC IN ƯỚC LƯỢNG CỦA MỘT LỰA CHỌN KHÁC (12/09) ─────────
     Con số `~…` đến từ lượt probe, và lượt probe hỏi yt-dlp bằng `-f` của mức LÚC ẤY. Boss đổi
     mức sau đó thì con số cũ không mô tả gì cả: đo 12/09 trên aqz-KE-bpKQ, cỡ của mức «Tốt nhất»
     là 722 647 490 B còn mức 480p tải 38 478 640 B và Chỉ âm thanh 10 202 210 B — sai 18,8 và
     70,8 lần. Mục nhớ nhãn nó đo cho (`uocNhan`); dòng chỉ in khi hai nhãn còn khớp.

     BA PHÉP, VÀ PHÉP ĐẦU LÀ ĐỐI CHỨNG DƯƠNG: nếu nhãn khớp mà vẫn không thấy chữ «~723 MB» thì
     hai phép sau xanh một cách vô nghĩa (dòng có thể không in cỡ vì một lý do khác hẳn). */
  console.log('\nDL-C14 — cột dung lượng chỉ in ước lượng của ĐÚNG lựa chọn đang hiện');
  {
    const uoc: QueueItem = {
      ...base, id: 'uoc1', state: 'ready', percent: null, settings: null,
      outputPath: undefined, totalBytes: 722_647_490,
    };
    const datMuc = async (quality: string) => {
      // setState của store PHẢI nằm trong act: nó làm mọi dòng đang gắn vẽ lại.
      await act(async () => {
        useStore.setState({ settings: { ...useStore.getState().settings, quality } });
      });
    };
    await datMuc('best');
    await render(<QueueItemRow item={{ ...uoc, uocNhan: 'MAX' }} />);
    check('ĐỐI CHỨNG DƯƠNG · nhãn khớp (MAX ↔ mức Tốt nhất) ⇒ dòng IN «~723 MB»',
      text().includes('~723 MB'), text().slice(0, 240));

    await datMuc('480');
    await render(<QueueItemRow item={{ ...uoc, id: 'uoc2', uocNhan: 'MAX' }} />);
    check('Boss đổi sang 480p ⇒ dòng KHÔNG in con số cũ (723 MB cho một file 38 MB là nói dối 18,8 lần)',
      !text().includes('723 MB'), text().slice(0, 240));

    await datMuc('audio');
    await render(<QueueItemRow item={{ ...uoc, id: 'uoc3', uocNhan: 'MAX' }} />);
    check('Boss đổi sang Chỉ âm thanh ⇒ vẫn KHÔNG in (sai 70,8 lần)',
      !text().includes('723 MB'), text().slice(0, 240));

    await datMuc('best');
    await render(<QueueItemRow item={{ ...uoc, id: 'uoc4', uocNhan: 'MAX', formatId: '135' }} />);
    check('chỉ tay một format ⇒ ước lượng của mức chung KHÔNG được dùng lại',
      !text().includes('723 MB'), text().slice(0, 240));

    await render(<QueueItemRow item={{ ...base, id: 'uoc5', totalBytes: 38_478_640 }} />);
    check('mục ĐÃ XONG (`uocNhan` vắng — số đến từ sự kiện tiến độ) vẫn in cỡ thật',
      text().includes('38.5 MB'), text().slice(0, 240));
    /* 17/09 — cỡ THẬT hay ƯỚC: xong mà còn nhãn ước lượng (`uocNhan`) nghĩa là chưa ai stat file
       ⇒ vẫn in «~»; xong với `outputBytes` từ Rust (store xoá `uocNhan`) ⇒ in số trần. */
    await datMuc('best');
    await render(<QueueItemRow item={{ ...base, id: 'uoc6', totalBytes: 38_478_640, uocNhan: 'MAX' }} />);
    check('ĐÃ XONG nhưng số còn là ƯỚC LƯỢNG (`uocNhan` còn) ⇒ vẫn in «~38.5 MB»',
      text().includes('~38.5 MB'), text().slice(0, 240));
    await render(<QueueItemRow item={{ ...base, id: 'uoc7', totalBytes: 38_478_640 }} />);
    check('ĐÃ XONG với cỡ thật ⇒ in «38.5 MB» KHÔNG có «~»',
      text().includes('38.5 MB') && !text().includes('~38.5 MB'), text().slice(0, 240));
  }

  console.log('\nDL-C15 — lỗi thư mục đích có nút «Chọn thư mục khác…» ngay trên dòng');
  {
    const { OUTPUT_DIR_DENIED, OUTPUT_DIR_READONLY, OUTPUT_DIR_FULL, OUTPUT_DIR_GONE } =
      await vite.ssrLoadModule('/src/download/core/explainError.ts');
    for (const [ten, loi] of [['cấm ghi', OUTPUT_DIR_DENIED], ['chỉ đọc', OUTPUT_DIR_READONLY], ['ổ đầy', OUTPUT_DIR_FULL], ['biến mất', OUTPUT_DIR_GONE]] as const) {
      await render(<QueueItemRow item={{ ...base, id: `tm-${ten}`, state: 'failed', percent: null, outputPath: undefined, error: loi }} />);
      check(`lỗi thư mục «${ten}» ⇒ có nút chọn thư mục khác`, !!host.querySelector('[data-download-chon-thu-muc]'), text().slice(0, 160));
    }
    await render(<QueueItemRow item={{ ...base, id: 'tm-khac', state: 'failed', percent: null, outputPath: undefined, error: 'HTTP Error 403' }} />);
    check('lỗi KHÁC ⇒ KHÔNG có nút chọn thư mục (nút chỉ mọc ở bệnh nó chữa được)', !host.querySelector('[data-download-chon-thu-muc]'));
  }

  await act(async () => {
    root.unmount();
  });
  useStore.setState({ items: [], selectedId: null });
  await vite.close();

  console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
  if (failures.length > 0) {
    for (const line of failures) console.error(`  ✗ ${line}`);
    process.exit(1);
  }
}

void main();
