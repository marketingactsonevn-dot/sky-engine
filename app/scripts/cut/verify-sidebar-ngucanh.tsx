/**
 * GATE `check:cut:sidebar` — CỘT PHẢI THEO NGỮ CẢNH (mũi FC-SIDEBAR, 29/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỆNH ĐẠI CA BÁO TRÊN BẢN CÀI 3.5 THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «bên side bar đâu cần phải lúc nào cũng hiện ra mất cái này, tôi cần xem làm gì, tôi có thể
 * trực tiếp chọn hay edit trên timeline đc mà, nên bên side bar có thể add thêm các bảng điều
 * chỉnh của watermark hay highlight build khi đc chọn sẽ hợp lý hơn».
 *
 * Ảnh chụp: cột phải LUÔN hiện «Chưa ghi gì» + «Chi tiết dự án» + «SOURCES (6)» + «Đoạn đang
 * dùng (GIỮ) 6/6» — 380 px bề ngang, mọi lúc, phần lớn là bản sao của chính timeline.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ⚠ GATE NÀY KHÔNG ĐO PIXEL — KHAI TRƯỚC, THEO §I-bis mục 16
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * jsdom KHÔNG chạy layout: `getBoundingClientRect()` trả 0. Nên không một phép nào dưới đây
 * phát biểu «cột nhả ra đúng bấy nhiêu pixel». Việc chia ba tầng:
 *
 *   · TẦNG A — LUẬT NGỮ CẢNH + CÁI NHỚ, chạy trên `src/cut/sidebarNguCanh.ts`, hàm THUẦN. Đây
 *     là chỗ ĐỎ ĐƯỢC của mũi này: bản 3.5 không có hàm nào để hỏi «ngữ cảnh nào thắng» — luật
 *     ấy không tồn tại — và cột thì mở cứng (`useState(false)`), không nhớ gì qua lần chạy.
 *   · TẦNG B — NỘI DUNG PANEL, chạy trên DOM thật (jsdom) với store thật đã gieo. «Cột có in
 *     lại danh sách nguồn / danh sách clip không» là câu hỏi về CHỮ TRONG DOM, không về hình
 *     dạng, nên jsdom trả lời đủ. Đây là phép chống TÁI PHÁT: ai cắm lại hai danh sách ấy vào
 *     bản tóm tắt là đỏ.
 *   · TẦNG C — HÌNH DẠNG đo trên TRÌNH DUYỆT THẬT, ghi lại ở đây làm hồ sơ (§I-bis-15):
 *
 *     Bản dựng tĩnh của chính commit này, Chrome, cửa sổ 1440×900, `--ui-zoom` 1,0:
 *       · mặc định (kho trống)            → KHÔNG có <aside>, sân khấu 1428,00 px, valuenow 0
 *       · thả nguồn ⇒ ngữ cảnh `clip`     → <aside> 380,00 px, sân khấu 1048,00 px, nhãn «CLIP»
 *         → 1428,00 − 1048,00 = 380,00 = ĐÚNG bề ngang cột nhả ra, không dư không thiếu
 *       · bấm gập trong lúc đang ở ngữ cảnh clip → aside biến mất, sân khấu 1428,00, kho ghi '1'
 *       · bấm bung → aside 380,00 trở lại, kho ghi '0'
 *       · reload với kho '0' → mở sẵn (aside 380,00 / sân khấu 1048,00)
 *       · reload với kho '1' → gập sẵn (sân khấu 1428,00) — VÀ thả nguồn thì TỰ BUNG, kho VẪN
 *         là '1' (cú tự bung không ghi đè ý muốn)
 *       · bấm «DỰNG HIGHLIGHT» → nhãn cột đổi «HIGHLIGHT», nội dung đổi sang tư liệu;
 *         đóng hộp thoại → quay lại «CLIP»
 *       · bấm «XOÁ WATERMARK» → nhãn «WATERMARK», nội dung là tham số xoá đang có hiệu lực
 *       · xoá hết clip → nhãn «DỰ ÁN», đúng năm hàng tóm tắt
 *       · MỌI trạng thái trên: `scrollWidth === innerWidth` (không tràn ngang), và
 *         `aside.scrollWidth === aside.clientWidth` (cột không tràn ngang bên trong)
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỢT SIDEBAR-ĐẸP (29/08) — TẦNG C ĐO LẠI, VÀ NÓI RÕ TẦNG A/B KHÔNG ĐO PIXEL
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca: «thông tin trùng nhau thì gom lại sao cho gọn nhưng vẫn ĐẸP». Mũi này bày lại cột
 * chứ không xoá chữ, nên phép mới nằm ở TẦNG B và chúng hỏi HÌNH DẠNG CÂY DOM: mấy dải chỉ số,
 * mỗi dải mấy ô, còn sót nhãn HOA của bảng thưa cũ không, tiêu đề có phải chuỗi CAPS trần
 * không. **KHÔNG PHÉP NÀO Ở TẦNG A HAY B ĐO MỘT PIXEL** — jsdom trả 0 cho mọi hình chữ nhật,
 * và một gate nói dối về điều đó còn tệ hơn không có gate.
 *
 * REAL pixel sizes, measured on headless Chrome 141, `deviceScaleFactor` 2, `prefers-color-scheme:
 * light`, column open, store seeded with 12 clips + 6 sources:
 *
 *   cửa sổ 1512×950 và 1280×800, CẢ HAI cho cùng chiều cao thẻ:
 *     · ngữ cảnh DỰ ÁN      thẻ 280 px · 1 dải 2 ô · 0 hàng nhãn–giá trị   (trước: 277 px, 5 hàng)
 *     · ngữ cảnh CLIP       thẻ 274 px · 1 dải 3 ô · 0 hàng
 *     · ngữ cảnh HIGHLIGHT  thẻ 200 px · 1 dải 2 ô · 1 hàng
 *     · ngữ cảnh WATERMARK  thẻ 252 px · 1 dải 2 ô · 3 hàng                (trước: 6 hàng)
 *   · cột vẫn đúng 4 khối con ở mọi ngữ cảnh (nhãn đầu cột · thẻ · callout lý do · ZOOM)
 *   · `documentElement.scrollWidth === innerWidth` và `aside.scrollWidth === aside.clientWidth`
 *     ở CẢ TÁM ô đo ⇒ không tràn ngang ở cả hai cỡ cửa sổ
 *   · kéo cột hẹp HẾT CỠ (200 px, bằng phím mũi tên trên chính tay kéo): vẫn không tràn ngang,
 *     dải ba ô co còn 26,7 px mỗi ô và CẮT ĐUÔI chứ không đẩy cột — bề ngang ấy là mức tối
 *     thiểu của tay kéo, không phải bề ngang ai dùng thật (mặc định 380).
 *
 * Chạy: npm run check:cut:sidebar
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong } from './dom-that';

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

const { win } = moMoiTruong();

/** Clip gieo sẵn — TÊN PHẢI ĐỘC NHẤT để phép «panel tóm tắt không in lại danh sách clip» soi được. */
function clipGia(i: number) {
  return {
    id: `seg-${i}`,
    startTime: i * 10,
    endTime: i * 10 + 6,
    timelineStart: i * 10,
    tag: `CLIP-DOC-NHAT-${i}`,
    product: `SP-DOC-NHAT-${i}`,
    isRetained: true,
  };
}

/** Nguồn gieo sẵn — cũng tên độc nhất, cùng lý do. */
function nguonGia(i: number) {
  return {
    id: `src-${i}`,
    ref: { path: `/tmp/NGUON-DOC-NHAT-${i}.mp4`, name: `NGUON-DOC-NHAT-${i}.mp4`, sizeBytes: 10 },
    probe: {
      durationSec: 60,
      startTimeSec: 0,
      sizeBytes: 10,
      formatName: 'mov,mp4',
      bitrateBps: 0,
      streams: [],
    },
  };
}

async function main(): Promise<void> {
  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG A · LUẬT NGỮ CẢNH + CÁI NHỚ (thuần)
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ A · Luật ngữ cảnh và cái nhớ (thuần)\n');
  const { createServer } = await import('vite');
  /* `fileURLToPath`, KHÔNG phải `.pathname`: đường dẫn kho có dấu cách («Code App») và
     `.pathname` trả về bản %20 mà vite không mở được. */
  const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const vite = await createServer({
    configFile: false,
    root: APP,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
  });

  const nc = await vite.ssrLoadModule('/src/cut/sidebarNguCanh.ts');
  const { nguCanhSidebar, sidebarPhaiBung, gapHieuLuc, docSidebarGap, ghiSidebarGap } = nc;

  const KHONG = { watermarkMo: false, highlightMo: false, overlayId: null, nhacId: null, clipId: null };

  check('không có gì đang làm ⇒ `tomTat`', nguCanhSidebar(KHONG) === 'tomTat', nguCanhSidebar(KHONG));
  check(
    'chọn clip ⇒ `clip`',
    nguCanhSidebar({ ...KHONG, clipId: 'seg-1' }) === 'clip',
  );
  check(
    'chọn overlay THẮNG chọn clip ⇒ `overlay` (overlay bao giờ cũng nằm TRÊN một clip)',
    nguCanhSidebar({ ...KHONG, clipId: 'seg-1', overlayId: 'ov-1' }) === 'overlay',
  );
  check(
    'mở highlight THẮNG cả overlay lẫn clip ⇒ `highlight`',
    nguCanhSidebar({ watermarkMo: false, highlightMo: true, overlayId: 'ov-1', clipId: 'seg-1' }) ===
      'highlight',
  );
  check(
    'mở watermark THẮNG tất cả ⇒ `watermark`',
    nguCanhSidebar({ watermarkMo: true, highlightMo: true, overlayId: 'ov-1', clipId: 'seg-1' }) ===
      'watermark',
  );

  /* 04/09 (chiều): dải NHẠC trên timeline cũng là một việc đang làm — chọn nó là mở «Nhạc»,
     y như chọn clip mở «Clip». Ba lựa chọn (overlay · nhạc · clip) loại trừ nhau trong store, nên
     thứ tự giữa chúng chỉ là luật phòng thủ: nhạc đứng trên clip, dưới overlay. */
  check('chọn dải nhạc ⇒ `nhac`', nguCanhSidebar({ ...KHONG, nhacId: 'm-1' }) === 'nhac', nguCanhSidebar({ ...KHONG, nhacId: 'm-1' }));
  check('nhạc THẮNG clip (phòng thủ khi cả hai còn sót)', nguCanhSidebar({ ...KHONG, nhacId: 'm-1', clipId: 'seg-1' }) === 'nhac');
  check('overlay THẮNG nhạc', nguCanhSidebar({ ...KHONG, nhacId: 'm-1', overlayId: 'ov-1' }) === 'overlay');
  check(
    'năm ngữ cảnh CÓ VIỆC đều đòi bung',
    (['watermark', 'highlight', 'overlay', 'nhac', 'clip'] as const).every((x) => sidebarPhaiBung(x)),
  );
  check('riêng `tomTat` KHÔNG đòi bung — đây là cả yêu cầu của Đại ca', !sidebarPhaiBung('tomTat'));

  check('nhớ GẬP + không ngữ cảnh ⇒ gập', gapHieuLuc(true, false) === true);
  check('nhớ GẬP + có ngữ cảnh ⇒ BUNG (tự mở)', gapHieuLuc(true, true) === false);
  check('nhớ BUNG + không ngữ cảnh ⇒ bung', gapHieuLuc(false, false) === false);
  check('nhớ BUNG + có ngữ cảnh ⇒ bung', gapHieuLuc(false, true) === false);

  /* — Cái nhớ. `localStorage` của jsdom là kho thật, nên đây là round-trip thật. — */
  win.localStorage.removeItem('fastcut.sidebarGap.v1');
  check('kho TRỐNG ⇒ MẶC ĐỊNH GẬP (lệnh của Đại ca: đừng chiếm chỗ khi không cần)', docSidebarGap() === true);
  ghiSidebarGap(false);
  check('ghi «bung» rồi đọc lại ⇒ bung', docSidebarGap() === false);
  check('…và nó nằm đúng khoá `fastcut.sidebarGap.v1`', win.localStorage.getItem('fastcut.sidebarGap.v1') === '0');
  ghiSidebarGap(true);
  check('ghi «gập» rồi đọc lại ⇒ gập', docSidebarGap() === true);
  win.localStorage.setItem('fastcut.sidebarGap.v1', 'rac-tay-sua');
  check('giá trị RÁC ⇒ rơi về mặc định, không đoán', docSidebarGap() === true);
  win.localStorage.removeItem('fastcut.sidebarGap.v1');

  /* Kho BỊ CHẶN (cửa sổ ẩn danh / webview cấm site data): `localStorage` NÉM chứ không trả null.
     Đây là ca đã làm sập các tính năng khác của app trước đây, nên nó phải có phép riêng. */
  {
    const that = Object.getOwnPropertyDescriptor(win, 'localStorage');
    Object.defineProperty(win, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError: site data blocked');
      },
    });
    let nem = false;
    let ketQua: unknown = null;
    try {
      ketQua = docSidebarGap();
      ghiSidebarGap(false);
    } catch {
      nem = true;
    }
    if (that) Object.defineProperty(win, 'localStorage', that);
    check('kho bị CHẶN ⇒ không ném, và rơi về mặc định GẬP', !nem && ketQua === true);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG B · NỘI DUNG PANEL trên DOM thật — phép CHỐNG TÁI PHÁT
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ B · Nội dung panel (DOM thật, store thật)\n');
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const tomTatMod = await vite.ssrLoadModule('/src/cut/components/BangTomTatDuAn.tsx');
  const clipMod = await vite.ssrLoadModule('/src/cut/components/BangThuocTinhClip.tsx');

  const SO_CLIP = 6;
  const SO_NGUON = 6;
  useStore.getState().clearAll();
  useStore.setState({
    segments: Array.from({ length: SO_CLIP }, (_, i) => clipGia(i + 1)),
    sources: Array.from({ length: SO_NGUON }, (_, i) => nguonGia(i + 1)),
    videoName: 'NGUON-DOC-NHAT-1.mp4',
    videoDuration: 600,
    selectedSegmentId: null,
    /* Thư mục xuất phải có TÊN ĐỘC NHẤT: từ đợt SIDEBAR-ĐẸP nó là chữ đọc được trong khối gập
       «Đường dẫn» chứ không còn trốn trong tooltip của chấm «?», và phép dưới soi đúng chuỗi này. */
    cutSettings: { ...useStore.getState().cutSettings, outputDir: '/tmp/RA-DOC-NHAT' },
  });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  await act(async () => {
    root.render(React.createElement(tomTatMod.BangTomTatDuAn));
  });
  {
    const chu = host.textContent ?? '';
    /* HAI PHÉP CHỐNG TÁI PHÁT. Đây là hai khối Đại ca bảo bỏ vì timeline đã làm rồi; ai cắm
       lại chúng vào bản tóm tắt là gate này đỏ, không phải đợi một vòng dùng thử nữa. */
    const tenClipLot = Array.from({ length: SO_CLIP }, (_, i) => `CLIP-DOC-NHAT-${i + 1}`).filter((n) =>
      chu.includes(n),
    );
    check(
      'bản tóm tắt KHÔNG in lại một tên clip nào (Card «Active Segments» đã bỏ)',
      tenClipLot.length === 0,
      tenClipLot.join(', '),
    );
    const tenNguonLot = Array.from({ length: SO_NGUON }, (_, i) => `NGUON-DOC-NHAT-${i + 1}.mp4`).filter(
      (n) => chu.includes(n),
    );
    /* HAI LẦN, KHÔNG PHẢI MỘT — và đây là con số ĐÚNG kể từ đợt SIDEBAR-ĐẸP (29/08). Tên nguồn
       đang xem giờ ở HAI vai khác nhau: tiêu đề thẻ (bị `truncate`, là DANH TÍNH) và dòng trong
       khối gập «Đường dẫn» (`break-all`, là ĐƯỜNG DẪN ĐẦY ĐỦ). Cái sau sinh ra chính vì cái
       trước cắt đuôi. Điều gate này canh vẫn y nguyên: KHÔNG được in lại DANH SÁCH sáu nguồn —
       năm cái tên kia không được xuất hiện lần nào. */
    check(
      'bản tóm tắt chỉ nói tên nguồn ĐANG XEM, KHÔNG in lại danh sách 6 nguồn',
      tenNguonLot.length === 1,
      tenNguonLot.join(', '),
    );
    check(
      '…và nó vẫn nói CÓ MẤY nguồn đang mở',
      chu.includes(`${SO_NGUON} source(s) open`),
      chu.slice(0, 200),
    );
    /* Và nó vẫn phải NÓI ĐỦ những con số timeline không nói. */
    check('bản tóm tắt vẫn nói số file trong hàng đợi', chu.includes('files queued'), chu.slice(0, 200));
    check('bản tóm tắt vẫn nói độ dài master', chu.includes('0:10:00'), chu.slice(0, 300));
    check(
      'bản tóm tắt vẫn nói tình trạng ghi đĩa',
      chu.includes('Nothing written to disk yet'),
      chu.slice(0, 300),
    );
    check(
      'bản tóm tắt vẫn nói THƯ MỤC XUẤT thành CHỮ (không chỉ trong tooltip)',
      chu.includes('/tmp/RA-DOC-NHAT'),
      chu.slice(0, 400),
    );

    /* ══════════════════════════════════════════════════════════════════════════════════════
       ĐỢT SIDEBAR-ĐẸP (29/08) — BẤT BIẾN VỀ CẤU TRÚC BÀY BIỆN
       ══════════════════════════════════════════════════════════════════════════════════════
       ⚠ KHÔNG MỘT PHÉP NÀO DƯỚI ĐÂY ĐO PIXEL. jsdom trả 0 cho mọi `getBoundingClientRect()`,
       nên «đẹp» không hỏi được ở đây. Cái hỏi được là HÌNH DẠNG CÂY DOM: có bao nhiêu dải chỉ
       số, mỗi dải mấy ô, còn sót hàng nhãn–giá trị nào không, tiêu đề có phải chuỗi CAPS trần
       không. Con số pixel thật nằm ở TẦNG C trong chú thích đầu file, đo trên Chrome thật. */
    const dai = host.querySelectorAll('[data-dai-chi-so]');
    check('thẻ Dự án có ĐÚNG MỘT dải chỉ số', dai.length === 1, String(dai.length));
    /* 04/09: BA ô — hàng đợi · thời lượng ra · số nguồn đang mở. */
    check('…và dải ấy có ĐÚNG BA ô (hàng đợi · thời lượng ra · nguồn)',
      dai[0]?.children.length === 3, String(dai[0]?.children.length));

    /* CHỐNG TÁI PHÁT BẢNG NHÃN–GIÁ TRỊ THƯA. Năm nhãn HOA này là đúng cái Đại ca chỉ mặt
       («thông tin thì đủ nhưng nhìn rời rạc, nhãn viết HOA nhỏ xíu, khoảng trắng chết»). Ai
       dựng lại chúng trong bản tóm tắt là gate đỏ. */
    const nhanCu = ['QUEUE:', 'OUTPUT LENGTH:', 'SOURCE:', 'LENGTH:', 'WRITTEN:'].filter((n) =>
      chu.includes(n),
    );
    check('KHÔNG còn nhãn HOA nào của bảng thưa cũ trong thẻ Dự án', nhanCu.length === 0,
      nhanCu.join(' · '));

    /* TIÊU ĐỀ LÀ DANH TÍNH, KHÔNG PHẢI TÊN LOẠI. Nhãn trên đầu cột đã in «PROJECT»; thẻ in lại
       chữ ấy là một chữ trùng nằm ngay trên một chữ trùng. */
    const tieuDe = host.querySelector('.text-title');
    check('tiêu đề thẻ là TÊN FILE MASTER, không phải chữ «Project»',
      tieuDe?.textContent === 'NGUON-DOC-NHAT-1.mp4', tieuDe?.textContent ?? '(không có)');
    check('…và nó KHÔNG phải một chuỗi CAPS trần (caps set solid — §6 luật giao diện)',
      (tieuDe?.textContent ?? '') !== (tieuDe?.textContent ?? '').toUpperCase() ||
        tieuDe?.className.includes('tracking-caps') === true,
      tieuDe?.className ?? '');

    /* Ranh giới an toàn + chấm «?»: hai thứ `check:chu` (TXT-03) và `check:uxui` (UX-06) cũng
       canh từ phía khác. Canh ở đây nữa vì đợt này DỜI CHỖ chúng, và một cú dời sai thì hai
       gate kia chỉ đỏ khi chạy cả app — chậm hơn nhiều. */
    /* Hai biến thể của cùng một câu (có clip / chưa có clip) khác nhau ở chữ đầu — «Nothing…»
       vs «…nothing…» — nên phép soi phần ĐUÔI chung, thứ không đổi giữa hai nhánh. */
    check('câu ranh giới an toàn vẫn là CHỮ THẤY ĐƯỢC trong thẻ',
      chu.includes('touches the disk until RENDER.'), chu.slice(0, 400));
    check('chấm «?» của sự thật về đĩa vẫn còn',
      host.querySelector('button[aria-label="About what is on disk"]') !== null);
  }

  /* — Bảng thuộc tính clip: nơi ở mới của việc ĐỔI TÊN — */
  await act(async () => {
    root.render(React.createElement(clipMod.BangThuocTinhClip));
  });
  check('chưa chọn clip nào ⇒ bảng thuộc tính TRẢ NULL (không chiếm chỗ)', host.textContent === '');

  useStore.setState({ selectedSegmentId: 'seg-3' });
  await act(async () => {
    root.render(React.createElement(clipMod.BangThuocTinhClip));
  });
  {
    /* 05/09 (lỗi 2.7 «danh tính clip lặp bốn lần»): ô Name thường trực KHÔNG còn — tiêu đề bảng
       là một NÚT mang tên clip, bấm vào mới ra ô nhập. Phép thử đi đúng đường người dùng đi. */
    const nutTen = host.querySelector('[data-clip-ten]') as HTMLButtonElement | null;
    check('chọn clip ⇒ tiêu đề là NÚT đổi tên mang ĐÚNG tên clip ấy (danh tính in một lần)',
      nutTen?.textContent === 'CLIP-DOC-NHAT-3', nutTen?.textContent ?? '(không có)');
    check('…và KHÔNG còn ô nhập tên nào thường trực trước khi bấm', host.querySelector('input[type="text"]') === null);
    await act(async () => {
      nutTen!.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    });
    const o = host.querySelector('input[type="text"]') as HTMLInputElement | null;
    check('bấm tiêu đề ⇒ ô tên hiện tại chỗ, mang ĐÚNG tên clip ấy', o?.value === 'CLIP-DOC-NHAT-3', o?.value);

    /* ĐỔI TÊN — đường thật: gõ rồi rời ô. Đây là việc DUY NHẤT mà Card «Active Segments» đã xoá
       từng làm mà timeline không làm, nên nó phải có phép thử riêng chứng minh nó không mất. */
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(o, 'TEN-MOI-DAI-CA-DAT');
      o!.dispatchEvent(new win.Event('input', { bubbles: true }));
    });
    await act(async () => {
      /* `focusout`, KHÔNG phải `blur`: React nối `onBlur` vào sự kiện LAN ĐƯỢC là `focusout`
         (từ React 17 mọi listener nằm ở gốc cây, mà `blur` thì không lan). Dispatch `blur` là
         dispatch một sự kiện không ai nghe — phép thử sẽ xanh giả. */
      o!.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true }));
    });
    const sau = useStore.getState().segments.find((s: { id: string }) => s.id === 'seg-3');
    check('gõ tên mới rồi rời ô ⇒ store ĐỔI TAG (đổi tên clip không mất theo cột cũ)',
      sau?.tag === 'TEN-MOI-DAI-CA-DAT', sau?.tag);
    check('…và hai mốc cắt KHÔNG bị đụng tới (đổi tên là đổi NHÃN)',
      sau?.startTime === 30 && sau?.endTime === 36, `${sau?.startTime}–${sau?.endTime}`);

    /* Rời ô là ĐÓNG chế độ sửa: tiêu đề trở lại là nút, và nút in tên MỚI. */
    check('rời ô ⇒ ô nhập đóng, tiêu đề in tên mới',
      host.querySelector('input[type="text"]') === null &&
        (host.querySelector('[data-clip-ten]') as HTMLElement | null)?.textContent === 'TEN-MOI-DAI-CA-DAT',
      (host.querySelector('[data-clip-ten]') as HTMLElement | null)?.textContent ?? '(không có)');

    /* Tên RỖNG không được ghi — cùng luật với thẻ clip trên timeline. Mở lại ô (ô cũ đã tháo khỏi
       cây — gõ vào một node rời là gõ vào không khí, phép thử sẽ xanh giả). */
    await act(async () => {
      (host.querySelector('[data-clip-ten]') as HTMLButtonElement | null)?.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    });
    const o2 = host.querySelector('input[type="text"]') as HTMLInputElement | null;
    check('bấm tiêu đề lần nữa ⇒ ô nhập mở lại với tên hiện tại', o2?.value === 'TEN-MOI-DAI-CA-DAT', o2?.value);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(o2, '   ');
      o2!.dispatchEvent(new win.Event('input', { bubbles: true }));
    });
    await act(async () => {
      /* `focusout`, KHÔNG phải `blur`: React nối `onBlur` vào sự kiện LAN ĐƯỢC là `focusout`
         (từ React 17 mọi listener nằm ở gốc cây, mà `blur` thì không lan). Dispatch `blur` là
         dispatch một sự kiện không ai nghe — phép thử sẽ xanh giả. */
      o2!.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true }));
    });
    const sau2 = useStore.getState().segments.find((s: { id: string }) => s.id === 'seg-3');
    check('tên RỖNG KHÔNG được ghi — clip giữ nguyên tên cũ', sau2?.tag === 'TEN-MOI-DAI-CA-DAT', sau2?.tag);
  }

  /* — Bảng clip: cùng khuôn ba tầng, dải chỉ số BA ô (vào · ra · dài) — */
  {
    const dai = host.querySelectorAll('[data-dai-chi-so]');
    check('bảng clip cũng có ĐÚNG MỘT dải chỉ số (cùng ngôn ngữ thị giác với thẻ Dự án)',
      dai.length === 1, String(dai.length));
    check('…và dải của clip có BA ô: hai mốc nguồn + độ dài',
      dai[0]?.children.length === 3, String(dai[0]?.children.length));
    const chu = host.textContent ?? '';
    const nhanCu = ['IN:', 'OUT:', 'DURATION:', 'PRODUCT:'].filter((n) => chu.includes(n));
    check('KHÔNG còn hàng nhãn HOA nào của bảng clip cũ', nhanCu.length === 0, nhanCu.join(' · '));
    const tieuDe = host.querySelector('.text-title');
    check('tiêu đề bảng clip là TÊN CLIP, không phải chữ «Clip»',
      tieuDe?.textContent === 'TEN-MOI-DAI-CA-DAT', tieuDe?.textContent ?? '(không có)');
  }

  /* — Công tắc GIỮ/BỎ của đúng clip đang chọn — */
  {
    const nut = host.querySelector('[data-clip-keep-toggle]') as HTMLButtonElement | null;
    check('bảng có công tắc GIỮ cho clip đang chọn', Boolean(nut));
    await act(async () => {
      nut!.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    });
    const sau = useStore.getState().segments.find((s: { id: string }) => s.id === 'seg-3');
    check('bấm công tắc ⇒ clip đổi trạng thái GIỮ', sau?.isRetained === false, String(sau?.isRetained));
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     ĐỢT NHÓM RÕ (04/09 sáng) — «Panel Clip nhìn vẫn rối, khó phân biệt từng mục»
     ══════════════════════════════════════════════════════════════════════════════════════════
     Ảnh Đại ca chụp bản 2.0: tiêu đề section và nhãn trường CÙNG một token 11 px xám, giữa các
     section không có ranh giới. Vẫn KHÔNG đo pixel — đây là HÌNH DẠNG CÂY DOM: mấy nhóm, thứ tự
     nào, mỗi nhóm có nền chìm không, tiêu đề nhóm có mang token KHÁC nhãn trường không, và header
     Phụ đề có còn nhét nút chính vào cùng hàng với tiêu đề (cái đã cắt «Sub…» ở 420 px) không. */
  {
    const nhom = Array.from(host.querySelectorAll('[data-clip-nhom]')) as HTMLElement[];
    const thuTu = nhom.map((n) => n.getAttribute('data-clip-nhom'));
    /* 04/09 (mũi DA) — BỐN → NĂM nhóm. «da» chèn GIỮA «hình» và «màu», không phải cuối: đó là
       đúng thứ tự chuỗi lọc `planAddIns` (chống rung → mịn da → chỉnh màu → LUT), và thứ tự ấy có
       lý do vật lý — mặt nạ da đọc Cb/Cr của khung CHƯA nhuộm nên mọi phép dịch màu phải nằm sau.
       Dời «da» xuống sau «màu» là bảng kể sai đường đi của hình. */
    /* 10/09 (FC-1): thêm nhóm TỐC ĐỘ sau tiếng, trước hình — sáu nhóm.
       11/09 (FC-4 nửa hai): thêm nhóm MẶT NẠ sau tốc độ, trước hình — BẢY nhóm. Vị trí ấy theo
       đúng thứ tự chuỗi lọc như mọi nhóm khác: mặt nạ cắt HÌNH, đứng sau màu của clip và trước
       chữ/logo, nên trong bảng nó đứng cạnh nhóm hình chứ không rơi xuống cuối.
       24/09 (HM-FC-07): thêm nhóm GIỮ KHUNG ngay sau tốc độ. Cùng loại với tốc độ (đổi bề dài
       trên thước mà không đụng in/out nguồn), và `tpad` đứng đầu chuỗi hình, trước biến đổi/mặt nạ/màu. */
    /* 24/09 (HM-FC-12): nhóm HIỆU ỨNG (khung HM-KT-07, dựng từ sổ `cut/hieuUng/`) hiện từ khi sổ có hiệu ứng
       thật (tối góc, hạt). Đứng giữa «da» và «màu» chứ không sau màu dù file ra chạy nó SAU LUT:
       «màu» là nhóm co giãn duy nhất và phải đứng cuối (`LUAT-GIAO-DIEN-WS.md` §Q9); chấm «?» của nhóm nói thứ tự thật.
       HM-FC-07 và HM-FC-12 mỗi mục thêm một nhóm ⇒ MƯỜI nhóm. */
    check('bảng clip chia ĐÚNG MƯỜI nhóm: danh tính · tiếng · tốc độ · giữ khung · biến đổi · mặt nạ · hình · da · hiệu ứng · màu, theo thứ tự ấy',
      thuTu.join(' → ') === 'clip → tieng → tocdo → giukhung → biendoi → matna → hinh → da → hieuung → mau', thuTu.join(' → '));
    check('không nhóm nào lồng trong nhóm khác',
      host.querySelector('[data-clip-nhom] [data-clip-nhom]') === null);
    /* Ranh giới nhóm là TONE STEP (`bg-sunken`) + bo góc thẻ — không hairline (luật §4). */
    const thieuNen = nhom.filter((n) => !/\bbg-sunken\b/.test(n.className) || !/\brounded-card\b/.test(n.className) || !/\bp-3\b/.test(n.className));
    check('mỗi nhóm là một khối chìm `bg-sunken rounded-card p-3`', thieuNen.length === 0,
      thieuNen.map((n) => n.getAttribute('data-clip-nhom')).join(', '));
    const thanBang = nhom[0]?.parentElement;
    check('12 px GIỮA nhóm (`gap-3` ở thân) · 8 px TRONG nhóm (`gap-2`)',
      /\bgap-3\b/.test(thanBang?.className ?? '') && nhom.every((n) => /\bgap-2\b/.test(n.className)),
      thanBang?.className ?? '');
    /* Tiêu đề nhóm phải KHÁC nhãn trường: body-md mực đậm chứ không phải label-lc xám. */
    for (const [ten, chu] of [['tieng', 'Audio'], ['tocdo', 'Speed'], ['giukhung', 'Freeze frame'], ['matna', 'Mask'], ['hinh', 'Picture'], ['da', 'Skin'], ['hieuung', 'Effects'], ['mau', 'Colour']] as const) {
      const khoi = host.querySelector(`[data-clip-nhom="${ten}"]`);
      const tieuDe = khoi?.firstElementChild as HTMLElement | null;
      check(`nhóm «${chu}» mở bằng tiêu đề \`text-body-md text-ink\` (không phải label-lc xám của nhãn trường)`,
        tieuDe !== null && /\btext-body-md\b/.test(tieuDe.className) && /\btext-ink\b/.test(tieuDe.className) &&
          !/\btext-label-lc\b/.test(tieuDe.className) && (tieuDe.textContent ?? '').startsWith(chu),
        tieuDe?.className ?? '(không có)');
      check(`…và tiêu đề «${chu}» có glyph (svg) đứng trước chữ`, tieuDe?.querySelector('svg') !== null);
    }
    check('nhóm danh tính KHÔNG có tiêu đề (tên clip đã ở header, «Clip» đã ở đầu cột)',
      host.querySelector('[data-clip-nhom="clip"] .text-body-md') === null);
    /* Nhãn trường vẫn là token của primitive — chính cái chênh ấy tạo ra thứ bậc. */
    check('nhãn trường trong nhóm tiếng vẫn `text-label-lc` (Field) — thứ bậc là CHÊNH token, không phải cùng token',
      host.querySelector('[data-clip-nhom="tieng"] label.text-label-lc') !== null);

    /* ── FC-04 (06/09) · ĐƯỜNG GHI CỦA THANH ÂM LƯỢNG CLIP ────────────────────────────────
       Đại ca: «chọn audio, panel setting bên phải có slider tăng/giảm âm lượng nhưng chỉnh
       không hoạt động». Câu ấy có HAI nửa, và gate phải chia đôi để nói được nửa nào hỏng:
       nửa GHI ở đây (thanh có nhận thao tác, có ghi đúng ô của ĐÚNG clip đang chọn không) và
       nửa ÁP ở `check:cut:tachtieng §13` (số ấy có tới `<video>.volume` không). Bản 2.3 đo
       ra: nửa GHI xanh, nửa ÁP đỏ. Thanh nhạc đã có phép này từ 04/09; thanh CLIP thì chưa —
       và một thanh không có phép nào bấm vào là một thanh không ai biết nó còn sống hay không.
       `keyup` chứ không `pointerup`: jsdom không chạy cỗ kéo núm của trình duyệt, mà `Slider`
       raise `onCommit` từ CẢ HAI (đo trong Chrome thật 06/09: thả chuột ra NGOÀI thanh vẫn cho
       `pointerup` trên chính input — trình duyệt giữ con trỏ suốt cú kéo, nên đường ghi không
       phải chỗ hỏng). */
    {
      const { goInput } = await import('./dom-that');
      const thanh = host.querySelector('[data-clip-volume]') as HTMLInputElement | null;
      const clipCua = () =>
        (useStore.getState().segments as Array<Record<string, unknown>>).find((s) => s.id === 'seg-3');
      const clipKhac = () =>
        (useStore.getState().segments as Array<Record<string, unknown>>).find((s) => s.id === 'seg-2');
      check('nhóm Âm thanh có thanh âm lượng [data-clip-volume], là primitive Slider (.ds-range)',
        thanh !== null && thanh.className.includes('ds-range') &&
          thanh.closest('[data-clip-nhom]')?.getAttribute('data-clip-nhom') === 'tieng',
        thanh ? thanh.className : '(không có thanh)');
      check('thang thanh âm lượng clip là 0…200 % (có mức TĂNG, không dừng ở 100)',
        thanh?.min === '0' && thanh?.max === '200', `${thanh?.min}…${thanh?.max}`);
      if (thanh) {
        await act(async () => {
          goInput(win, thanh, '40');
          thanh.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
        });
        check('kéo âm lượng clip về 40 % rồi thả ⇒ store ghi amLuong = 0,4',
          Math.abs(Number(clipCua()?.amLuong) - 0.4) < 1e-9, String(clipCua()?.amLuong));
        check('…và CHỈ clip đang chọn đổi: clip khác vẫn không có ô amLuong',
          clipKhac()?.amLuong === undefined, String(clipKhac()?.amLuong));
        await act(async () => {
          goInput(win, thanh, '0');
          thanh.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
        });
        check('kéo về 0 ⇒ amLuong = 0 (số 0 thật, không phải «vắng»)', clipCua()?.amLuong === 0, String(clipCua()?.amLuong));
        await act(async () => {
          goInput(win, thanh, '150');
          thanh.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
        });
        check('kéo lên 150 % ⇒ amLuong = 1,5 (mức TĂNG ghi được)',
          Math.abs(Number(clipCua()?.amLuong) - 1.5) < 1e-9, String(clipCua()?.amLuong));
        await act(async () => {
          goInput(win, thanh, '100');
          thanh.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
        });
        check('về đúng 100 % ⇒ amLuong = null (không đẻ ra một hiệu ứng ép nén lại — K15 của con dấu)',
          clipCua()?.amLuong === null, String(clipCua()?.amLuong));
      }
    }
    /* 05/09 (lỗi 2.7): ô Name đã rời nhóm danh tính lên chính tiêu đề; nhóm chỉ còn công tắc GIỮ.
       Không chip «#n» / «sẽ nén lại» nào ở header nữa — cả hai vào MỘT dòng phụ mờ. */
    check('công tắc GIỮ nằm trong nhóm danh tính, còn ô tên KHÔNG (nó là tiêu đề)',
      host.querySelector('[data-clip-nhom="clip"] input[type="text"]') === null &&
        host.querySelector('[data-clip-nhom="clip"] [data-clip-keep-toggle]') !== null &&
        host.querySelector('[data-clip-nhom] [data-clip-ten]') === null &&
        host.querySelector('[data-clip-ten]') !== null);
    {
      /* Khu actions của header = anh em kế của khối tiêu đề (khuôn `Card`). Trước 05/09 nó mang
         chip «#3» + chip «sẽ nén lại»; nay chỉ còn chấm «?», hai mẩu kia vào dòng phụ mờ. */
      const hanhDong = host.querySelector('.text-title')?.parentElement?.nextElementSibling;
      const chipThua = Array.from<Element>(hanhDong?.querySelectorAll('span') ?? []).filter((e) => {
        const chu = (e.textContent ?? '').trim();
        return /^#\d+$/.test(chu) || chu.includes('will be re-encoded');
      });
      check('danh tính nói MỘT lần: tên clip xuất hiện đúng một lần, header không còn chip «#n»/«sẽ nén lại»',
        (host.textContent ?? '').split('TEN-MOI-DAI-CA-DAT').length === 2 && chipThua.length === 0,
        `tên ×${(host.textContent ?? '').split('TEN-MOI-DAI-CA-DAT').length - 1} · chip thừa: ${chipThua.map((e) => e.textContent).join(', ') || '0'}`);
      const dongPhu = host.querySelector('.text-title')?.parentElement?.querySelector('.text-caption');
      check('dòng phụ dưới tiêu đề mở bằng «#3» (số trên thẻ lane — cầu nối với cái vừa bấm)',
        (dongPhu?.textContent ?? '').startsWith('#3'), dongPhu?.textContent ?? '(không có)');
    }
    check('chữ HOA nhấn mạnh không quay lại: không nhãn nào trong bảng clip là chuỗi CAPS trần (trừ chip)',
      (Array.from(host.querySelectorAll('label, .text-body-md, .text-label-lc')) as Element[])
        .map((e) => (e.textContent ?? '').trim())
        .filter((c) => c.length >= 3 && c === c.toUpperCase() && c !== c.toLowerCase()).length === 0);
  }

  /* — Thẻ Phụ đề (cùng ngữ cảnh `clip`, đứng ngay dưới): header HAI HÀNG, nút không ở cùng hàng tiêu đề — */
  {
    const pdMod = await vite.ssrLoadModule('/src/cut/components/PhuDeInspector.tsx');
    await act(async () => {
      root.render(React.createElement(pdMod.PhuDeInspector));
    });
    /* `trangThaiBoNghe()` hỏi engine native — trong jsdom nó rơi (đã catch), chip model không hiện;
       phép dưới nói về HÌNH DẠNG header, không về model. */
    const the = host.querySelector('[data-testid="phu-de-inspector"]') as HTMLElement | null;
    check('thẻ Phụ đề vẫn mount với clip thật đang chọn', the !== null);
    check('thẻ Phụ đề KHÔNG dùng header một hàng của Card (không `.text-title` — danh tính đã ở thẻ Clip)',
      the?.querySelector('.text-title') === null);
    check('…và nó bắt đầu bằng `pt-0` để khe tới nhóm cuối thẻ Clip là 12 px', /\bpt-0\b/.test(the?.className ?? ''));
    const nhomNghe = the?.querySelector('[data-phu-de-nhom="nghe"]') as HTMLElement | null;
    check('nhóm «Subtitles» là khối chìm cùng hình với bốn nhóm của thẻ Clip',
      nhomNghe !== null && /\bbg-sunken\b/.test(nhomNghe.className) && /\brounded-card\b/.test(nhomNghe.className));
    const tieuDe = nhomNghe?.firstElementChild as HTMLElement | null;
    check('hàng 1 = tiêu đề nhóm «Subtitles» body-md + chấm «?» dính tiêu đề',
      tieuDe !== null && /\btext-body-md\b/.test(tieuDe.className) && (tieuDe.textContent ?? '').startsWith('Subtitles') &&
        tieuDe.querySelector('button[aria-label="About subtitles"]') !== null,
      tieuDe?.className ?? '(không có)');
    const nut = the?.querySelector('[data-testid="nghe-ra-chu"]') as HTMLElement | null;
    check('nút «Transcribe speech» vẫn còn, là con TRỰC TIẾP của nhóm (hàng riêng), KHÔNG nằm trong hàng tiêu đề',
      nut !== null && nut.parentElement === nhomNghe && !tieuDe?.contains(nut));
    check('…và nó trọn dòng (`w-full`) — không có gì để cắt ở 360 px', /\bw-full\b/.test(nut?.className ?? ''));
    check('chữ trạng thái «Nothing transcribed yet» vẫn là chữ thật trong nhóm, không bị cắt vào tooltip',
      (nhomNghe?.querySelector('[data-phu-de-trang-thai]')?.textContent ?? '') === 'Nothing transcribed yet');
    check('ô ngôn ngữ (`data-phu-de-ngon-ngu`) nằm trong cùng nhóm với nút nghe',
      nhomNghe?.querySelector('[data-phu-de-ngon-ngu]') !== null);
    /* Đối chứng âm cho phép «nút không ở hàng tiêu đề»: header cũ (Card title + actions) thì nút
       nằm trong `.flex.shrink-0` cạnh tiêu đề — mô phỏng lại hình ấy và đòi phép bắt được. */
    {
      const gia = win.document.createElement('div');
      gia.innerHTML = '<section data-x="nhom"><div class="text-body-md">Subtitles<span class="shrink-0"><button data-testid="nut-gia">Transcribe</button></span></div></section>';
      const s = gia.querySelector('[data-x="nhom"]')!;
      const td = s.firstElementChild!;
      const n = gia.querySelector('[data-testid="nut-gia"]')!;
      check('[âm] phép «nút ở hàng riêng» BẮT ĐƯỢC hình header cũ (nút lồng trong hàng tiêu đề)',
        !(n.parentElement === s && !td.contains(n)));
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     MỘT NGÔN NGỮ CHO CẢ BỐN KHE (đợt SIDEBAR-ĐẸP, 29/08)
     ══════════════════════════════════════════════════════════════════════════════════════════
     Đại ca: đổi ngữ cảnh không được thấy «hai app khác nhau». Nên bốn khe phải cùng khuôn: mỗi
     khe ĐÚNG MỘT dải chỉ số, và tiêu đề thẻ là DANH TÍNH chứ không phải tên loại — tên loại đã
     nằm trên nhãn đầu cột rồi. Vẫn KHÔNG đo pixel: đây là hình dạng cây DOM. */
  {
    const wmMod = await vite.ssrLoadModule('/src/cut/components/BangWatermark.tsx');
    await act(async () => {
      root.render(React.createElement(wmMod.BangWatermark));
    });
    const dai = host.querySelectorAll('[data-dai-chi-so]');
    check('khe watermark cũng có ĐÚNG MỘT dải chỉ số', dai.length === 1, String(dai.length));
    const tieuDe = host.querySelector('.text-title')?.textContent ?? '';
    check('tiêu đề khe watermark KHÔNG in lại chữ «Watermark» (nhãn đầu cột đã nói)',
      tieuDe !== 'Watermark' && tieuDe.length > 0, tieuDe);
    check('…và nó không phải chuỗi CAPS trần', tieuDe !== tieuDe.toUpperCase(), tieuDe);
  }
  {
    const hlMod = await vite.ssrLoadModule('/src/cut/components/BangHighlight.tsx');
    await act(async () => {
      root.render(React.createElement(hlMod.BangHighlight));
    });
    const dai = host.querySelectorAll('[data-dai-chi-so]');
    check('khe highlight cũng có ĐÚNG MỘT dải chỉ số', dai.length === 1, String(dai.length));
    const tieuDe = host.querySelector('.text-title')?.textContent ?? '';
    check('tiêu đề khe highlight KHÔNG in lại chữ «Highlight»',
      tieuDe !== 'Highlight' && tieuDe.length > 0, tieuDe);
    check('…và nó không phải chuỗi CAPS trần', tieuDe !== tieuDe.toUpperCase(), tieuDe);
    /* Sự thật cũ của hàng `TRÊN TRACK:` không được mất khi nó tụt xuống tầng chi tiết. */
    /* 04/09: «trên track» là ô thứ ba của dải chỉ số (nhãn chữ thường), không còn hàng StatRow HOA. */
    check('khe highlight vẫn nói cả track có bao nhiêu clip',
      (host.textContent ?? '').includes('on track'), (host.textContent ?? '').slice(0, 200));
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     KHE «NHẠC» (04/09 chiều) — bảng thuộc tính dải nhạc, CÙNG GIẢI PHẪU với bảng Clip
     ══════════════════════════════════════════════════════════════════════════════════════════
     Đại ca: «các panel của layer audio … cũng phải theo; cách thanh slider ở đó đang chưa giống
     UI tổng app». Trước: tắt tiếng + một `<input type="range">` trần 40 px + con số nằm NGAY TRÊN
     dải nhạc của timeline. Nay chúng DỜI vào cột phải, cùng action store; timeline chỉ còn kéo /
     tỉa / hai tay nắm fade. */
  {
    const nhacMod = await vite.ssrLoadModule('/src/cut/components/BangNhac.tsx');
    const { goInput, bamTrai } = await import('./dom-that');
    useStore.setState({
      musicTracks: [{
        id: 'm-1', title: 'bai-hat.mp3', audioUrl: 'blob:nhac-1', sourcePath: '/nhac/bai-hat.mp3',
        startTime: 3, duration: 20, volume: 0.8, isMuted: false, fadeInSec: 1, fadeOutSec: 1,
        sourceOffsetSec: 0, sourceDurationSec: 60,
      }],
      selectedMusicTrackId: null,
    });
    await act(async () => {
      root.render(React.createElement(nhacMod.BangNhac));
    });
    check('chưa chọn dải nhạc nào ⇒ bảng Nhạc TRẢ NULL', host.textContent === '');
    await act(async () => {
      useStore.getState().setSelectedMusicTrackId('m-1');
    });
    const nhacCua = () => (useStore.getState().musicTracks as Array<Record<string, unknown>>).find((m) => m.id === 'm-1');
    const nhom = Array.from(host.querySelectorAll('[data-nhac-nhom]')) as HTMLElement[];
    const thuTu = nhom.map((n) => n.getAttribute('data-nhac-nhom')).join(' → ');
    check('bảng Nhạc chia BA nhóm: tiếng → thời gian → tệp, theo thứ tự ấy', thuTu === 'tieng → thoigian → tep', thuTu);
    check('mỗi nhóm là khối chìm `bg-sunken` (cùng khuôn bảng Clip)', nhom.length === 3 && nhom.every((n) => n.className.includes('bg-sunken')));
    check('tiêu đề bảng là TÊN FILE nhạc (danh tính), không phải chữ «Music»',
      (host.querySelector('.text-title')?.textContent ?? '') === 'bai-hat.mp3', host.querySelector('.text-title')?.textContent ?? '');
    check('bảng Nhạc có ĐÚNG MỘT dải chỉ số (vào · ra · dài)', host.querySelectorAll('[data-dai-chi-so]').length === 1);
    const ranges = Array.from(host.querySelectorAll('input[type="range"]')) as HTMLInputElement[];
    check('thanh âm lượng là primitive Slider (.ds-range), không range trần',
      ranges.length === 1 && ranges[0].className.includes('ds-range') && ranges[0].hasAttribute('data-nhac-volume'),
      `${ranges.length} range`);
    if (ranges[0]) {
      await act(async () => {
        goInput(win, ranges[0], '40');
        ranges[0].dispatchEvent(new win.KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
      });
      check('kéo âm lượng về 40 rồi thả ⇒ store volume = 0,4', Math.abs(Number(nhacCua()?.volume) - 0.4) < 1e-9, String(nhacCua()?.volume));
    }
    const nutTat = host.querySelector('[data-nhac-mute]') as HTMLButtonElement | null;
    check('có công tắc tắt tiếng [data-nhac-mute] trong nhóm tiếng', nutTat !== null && nutTat.closest('[data-nhac-nhom]')?.getAttribute('data-nhac-nhom') === 'tieng');
    if (nutTat) {
      await act(async () => {
        bamTrai(win, nutTat);
      });
      check('bấm tắt tiếng ⇒ isMuted = true (cùng action store với timeline cũ)', nhacCua()?.isMuted === true);
      await act(async () => {
        bamTrai(win, host.querySelector('[data-nhac-mute]') as HTMLButtonElement);
      });
    }
    const oFade = host.querySelector('[data-nhac-fade-in]') as HTMLInputElement | null;
    check('fade vào/ra là Ô SỐ như bảng Clip, không phải select', oFade !== null && oFade.type === 'number' && host.querySelector('[data-nhac-fade-out]') !== null);
    if (oFade) {
      await act(async () => {
        goInput(win, oFade, '3');
        oFade.dispatchEvent(new win.FocusEvent('blur'));
        oFade.dispatchEvent(new win.Event('focusout', { bubbles: true }));
      });
      check('gõ fade vào 3 rồi rời ô ⇒ fadeInSec = 3', nhacCua()?.fadeInSec === 3, String(nhacCua()?.fadeInSec));
    }
    const oRa = host.querySelector('[data-nhac-end]') as HTMLInputElement | null;
    check('nhóm Thời gian có ô bắt đầu / kết thúc / cắt', host.querySelector('[data-nhac-start]') !== null && oRa !== null && host.querySelector('[data-nhac-offset]') !== null);
    if (oRa) {
      await act(async () => {
        goInput(win, oRa, '13');
        oRa.dispatchEvent(new win.FocusEvent('blur'));
        oRa.dispatchEvent(new win.Event('focusout', { bubbles: true }));
      });
      check('gõ kết thúc 13 (bắt đầu 3) ⇒ duration = 10', Math.abs(Number(nhacCua()?.duration) - 10) < 1e-9, String(nhacCua()?.duration));
    }
    check('nhóm Tệp in tên file và có nút Thay nhạc + Xoá', (host.querySelector('[data-nhac-nhom="tep"]')?.textContent ?? '').includes('bai-hat.mp3')
      && host.querySelector('[data-nhac-nhom="tep"] [data-nhac-thay]') !== null && host.querySelector('[data-nhac-nhom="tep"] [data-nhac-xoa]') !== null);
    /* TIMELINE KHÔNG CÒN BỘ ĐIỀU KHIỂN ÂM LƯỢNG TRẦN — đọc nguồn, vì jsdom không dựng được lane. */
    const { readFileSync } = await import('node:fs');
    const timelineSrc = readFileSync(resolve(APP, 'src', 'cut', 'components', 'Timeline', 'Timeline.tsx'), 'utf8');
    check('Timeline.tsx không còn `<input type="range">` âm lượng trên dải nhạc (đã dời vào bảng Nhạc)',
      !timelineSrc.includes("t('Volume for {name}'") && !/type="range"[^>]*accent-brand/s.test(timelineSrc));
    const nutXoa = host.querySelector('[data-nhac-xoa]') as HTMLButtonElement | null;
    if (nutXoa) {
      await act(async () => {
        bamTrai(win, nutXoa);
      });
      check('bấm Xoá ⇒ dải nhạc rời store và bảng trả null', nhacCua() === undefined && host.textContent === '');
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     KHE «OVERLAY» (05/09, feedback R2 mục 1) — CHỌN BẰNG CHUỘT KHÔNG ĐƯỢC NHÁY VIỀN HẸN GIỜ
     ══════════════════════════════════════════════════════════════════════════════════════════
     Đại ca: «khi chọn hoặc chuyển sang một lớp overlay ảnh/chữ, inspector bên phải chớp viền xanh
     … kéo dài 1–2 giây rồi tắt. Bỏ hẳn … không được che bằng timer ngắn hơn.» Nguồn thật: effect
     `[overlayId]` của OverlayInspector (21/08) bật `ring-2 ring-brand` + `data-flash` rồi tắt sau
     900 ms — nổ ở MỌI cú chọn, không riêng nháy đúp trên stage.
     ⚠ jsdom KHÔNG tính CSS và KHÔNG mô phỏng `:focus-visible` (`matches(':focus-visible')` luôn
     false) — nên phép ở đây soi CLASS/ATTRIBUTE trong DOM và SOURCE của luật focus. Số computed
     style thật (boxShadow/outline trên Chrome, trước/sau) đã đo 05/09 (hồ sơ nháp, đã bỏ). */
  {
    const ovMod = await vite.ssrLoadModule('/src/cut/components/OverlayInspector.tsx');
    const { bamTrai, goInput } = await import('./dom-that');
    const VIEN = /\b(?:ring-(?:[1-9]|brand)|outline-brand|outline-\[)/;
    const soiVien = (): string[] => {
      const card = host.querySelector('[data-overlay-inspector]');
      if (!card) return ['(không có card)'];
      return [card, ...card.querySelectorAll('*')]
        .filter((e) => e.hasAttribute('data-flash') || VIEN.test(e.getAttribute('class') ?? ''))
        .map((e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class')}`);
    };
    const TEN_FILE = '33c3b2a7-bc71-482b-8c42-3ddae19f35d1.png';
    const ovGia = (id: string, type: 'image' | 'text', text: string) => ({
      id, type, text, contentUrl: type === 'image' ? 'data:image/png;base64,' : undefined,
      startTime: 0, duration: 5, positionX: 50, positionY: 50, opacity: 1,
    });
    useStore.setState({
      overlays: [ovGia('ov-anh-1', 'image', TEN_FILE), ovGia('ov-chu-1', 'text', 'Xin chao'), ovGia('ov-anh-2', 'image', 'logo-2.png')],
      selectedOverlayId: null,
    });
    /* «Từ inspector khác sang»: bảng Clip đang hiện (clip đang chọn), rồi mới chọn overlay. */
    useStore.setState({ selectedSegmentId: 'seg-2' });
    await act(async () => {
      root.render(React.createElement(clipMod.BangThuocTinhClip));
    });
    await act(async () => {
      root.render(React.createElement(ovMod.OverlayInspector));
    });
    check('chưa chọn overlay nào ⇒ Inspector Overlay TRẢ NULL', host.textContent === '');
    /* Chọn ảnh 1 — đúng action mà cú click trên stage/lane gọi — rồi bấm chuột lên chính card. */
    await act(async () => {
      useStore.getState().setSelectedOverlayId('ov-anh-1');
    });
    const card = host.querySelector('[data-overlay-inspector]') as HTMLElement | null;
    check('chọn overlay ảnh ⇒ card Inspector hiện', card !== null);
    if (card) {
      await act(async () => {
        bamTrai(win, card);
      });
    }
    let vien = soiVien();
    check('NGAY SAU khi chọn bằng chuột: không phần tử nào trong inspector mang ring/outline/data-flash', vien.length === 0, vien.join(' · '));
    for (const id of ['ov-chu-1', 'ov-anh-2', 'ov-chu-1', 'ov-anh-1']) {
      await act(async () => {
        useStore.getState().setSelectedOverlayId(id);
      });
      vien = soiVien();
      check(`chuyển nhanh sang ${id}: vẫn không viền`, vien.length === 0, vien.join(' · '));
    }
    await new Promise((r) => setTimeout(r, 2000));
    vien = soiVien();
    check('SAU 2 s: vẫn không viền (không còn timer nào bật/tắt gì)', vien.length === 0, vien.join(' · '));
    /* Bàn phím: Tab tới ô X ⇒ tiêu điểm trong inspector; ô mang trạng thái focus-visible RIÊNG
       (`focus-visible:border-brand` của primitive Input) và luật `:focus-visible` toàn cục còn nguyên. */
    const oX = host.querySelector('[data-overlay-x]') as HTMLInputElement | null;
    if (oX) {
      await act(async () => {
        oX.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        oX.focus();
      });
    }
    check('Tab bàn phím ⇒ tiêu điểm nằm trong inspector và ô mang `focus-visible:` riêng',
      oX !== null && win.document.activeElement === oX && /\bfocus-visible:/.test(oX.className), oX?.className ?? '(không có ô X)');
    const { readFileSync: docTep } = await import('node:fs');
    const css = docTep(resolve(APP, 'src', 'index.css'), 'utf8');
    check('luật `:focus-visible` toàn cục (outline brand) vẫn còn trong index.css',
      /:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-brand\)/.test(css));
    vien = soiVien();
    check('…và tiêu điểm bàn phím KHÔNG kéo theo ring/outline utility nào trong inspector', vien.length === 0, vien.join(' · '));

    /* TIÊU ĐỀ ĐỌC ĐƯỢC (luật 2.7): «Image 1», không phải tên file UUID; tên file vẫn ở nhóm Nội dung. */
    const tieuDe = () => host.querySelector('.text-title')?.textContent ?? '';
    check('tiêu đề overlay ảnh là «Image 1» (tên đọc được), KHÔNG phải tên file UUID', tieuDe() === 'Image 1', tieuDe());
    check('…tên file đầy đủ vẫn hiện ở nhóm Nội dung', (host.querySelector('[data-overlay-nhom="noidung"]')?.textContent ?? '').includes(TEN_FILE));
    check('…và tooltip thẻ giữ tên file', card?.getAttribute('title') === TEN_FILE, card?.getAttribute('title') ?? '');
    await act(async () => {
      useStore.getState().setSelectedOverlayId('ov-anh-2');
    });
    check('overlay ảnh thứ hai là «Image 2»', tieuDe() === 'Image 2', tieuDe());
    await act(async () => {
      useStore.getState().setSelectedOverlayId('ov-chu-1');
    });
    check('overlay chữ: tiêu đề là chính câu chữ', tieuDe() === 'Xin chao', tieuDe());
    const nutTen = host.querySelector('[data-overlay-ten]') as HTMLButtonElement | null;
    check('tiêu đề là nút bấm-để-đổi-tên [data-overlay-ten], không ô Name thường trực', nutTen !== null && host.querySelector('[data-overlay-ten-o]') === null);
    if (nutTen) {
      await act(async () => {
        bamTrai(win, nutTen);
      });
      const o = host.querySelector('[data-overlay-ten-o]') as HTMLInputElement | null;
      check('bấm tiêu đề ⇒ ô nhập tên hiện, ô TRỐNG (để trống = giữ tên mặc định)', o !== null && o.value === '', o?.value ?? '(không có ô)');
      if (o) {
        await act(async () => {
          goInput(win, o, 'Tieu de mo dau');
        });
        await act(async () => {
          o.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
          o.dispatchEvent(new win.FocusEvent('blur'));
          o.dispatchEvent(new win.Event('focusout', { bubbles: true }));
        });
        const ov = (useStore.getState().overlays as Array<{ id: string; name?: string }>).find((x) => x.id === 'ov-chu-1');
        check('Enter ⇒ store ghi `name`, ô đóng, tiêu đề là tên mới',
          ov?.name === 'Tieu de mo dau' && host.querySelector('[data-overlay-ten-o]') === null && tieuDe() === 'Tieu de mo dau', `${ov?.name} / ${tieuDe()}`);
      }
    }
    /* Dọn trong `act`: Inspector vẫn đang mount (subscribe store) — ghi ngoài act là cảnh báo React. */
    await act(async () => {
      useStore.getState().setSelectedOverlayId(null);
      useStore.setState({ overlays: [], selectedSegmentId: null });
    });
  }

  await vite.close();

  console.log(`\n${hong.length === 0 ? '✓' : '✗'} sidebar theo ngữ cảnh: ${dem} phép thử, ${hong.length} hỏng`);
  if (dem < 40) {
    console.error('✗ ĐỐI CHỨNG ÂM: quá ít phép chạy — chính gate đã hỏng, không phải mã sạch.');
    process.exit(1);
  }
  if (hong.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
