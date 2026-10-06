/**
 * GATE `check:cut:hoprender` — BỐN LỜI HỨA CỦA FC-07 TRONG HỘP «EXPORT VIDEO».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ORIGINAL ORDER — item FC-07. The four sentences below are VERBATIM and are the ONLY remaining copy
 * (the source feedback file and its Git history are gone), so the gate stands on its own.
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. «Advanced mặc định MỞ SẴN khi vào hộp render; vẫn gập tay được.»
 *   2. «Mỗi clip cần thumbnail nhỏ ĐÚNG clip… phải ứng với source và đoạn cắt, KHÔNG LẶP ảnh
 *      của source khác.»
 *   3. «Gom và rút gọn thông báo; bớt đoạn giải thích dài và badge lặp. Chi tiết kỹ thuật và
 *      log vẫn xem được khi cần.»
 *   4. «Thông tin bình thường và TỐC ĐỘ XỬ LÝ không dùng nền đỏ/nâu đỏ như đang lỗi… Không giấu
 *      cảnh báo quan trọng chỉ để giao diện sạch hơn.»
 *
 * Ảnh S4 là bằng chứng thị giác cho 2·3·4 (ba clip không ô ảnh, mỗi clip hai huy hiệu RE-ENC và
 * «+2», hai khối nâu đỏ cho những thứ không phải lỗi). Lời hứa 1 đến từ chính phản hồi của Đại
 * ca, KHÔNG suy từ ảnh — trong ảnh khối Advanced đang mở sẵn vì đã có người bấm.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI TẦNG, VÀ VÌ SAO PHẢI HAI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   A · DOM THẬT (jsdom + môi trường media giả của `verify-thumbnail.ts`). Mọi thứ VẼ RA ĐƯỢC KHI
 *       CHƯA CHẠY LÔ NÀO đều đo ở đây: khối Advanced, ô ảnh từng hàng, huy hiệu từng hàng, khối
 *       cảnh báo gom. Đây là tầng mạnh — nó đo cái người dùng thấy.
 *   B · QUÉT MÃ NGUỒN có ĐỐI CHỨNG ÂM. Hai khối chỉ tồn tại SAU một lô chạy xong (khối «Measured
 *       speed» và băng-rôn kết quả) không thể dựng trong jsdom mà không phải giả lập cả
 *       `runBulkExport` + ffmpeg — mà `mediaExportService.ts` đang là đất của mũi khác. Nên chúng
 *       được canh bằng máy quét mã, và máy quét ấy TỰ TIÊM một chuỗi phạm luật vào chính mình rồi
 *       ĐÒI nó sủa (luật đối chứng âm của repo — một máy quét câm nguy hơn một phép đỏ).
 *
 * ⚠ KHÔNG PHÁT BIỂU VỀ PIXEL/CHIỀU CAO: jsdom không chạy layout (§I-bis mục 16). Nhóm I vì thế đo
 *   TÊN LỚP (`text-title`, `h-20 w-16`) và CHA CỦA PHẦN TỬ (`data-o-phai`) — hai thứ quyết định
 *   ra pixel — chứ không đo pixel. Real pixel sizes at 1440×900 and 1024×700 were measured once in
 *   real Chrome with real video; they are not part of this gate.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (05-06/09 — ghi lại để không ai phải đo lại)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản lành: **55 xanh / 0 đỏ** (31 của FC-07 + 14 của nhóm H đợt BA CỘT + 10 của nhóm I, vòng 5).
 *
 * Ba phép nghịch của nhóm I đã chạy thật 06/09 (vòng 5):
 *   I-a. Trả tiêu đề cột 1 về `<span className="text-body-md">1 …</span>` của bản 2.6 ⇒ **53/2**,
 *        đỏ I1 + I2 — bậc 2 tụt xuống bằng bậc 3, và ô số rời khỏi đầu mục.
 *   I-b. Trả sân ô ảnh về `h-10 w-14` ⇒ **54/1**, đỏ đúng I3.
 *   I-c. Thêm một chữ «COPY» vào THÂN hàng (huy hiệu in hai chỗ) ⇒ **54/1**, đỏ đúng I4 — vế
 *        «thân hàng sạch huy hiệu» bắt được, dù ổ phải vẫn đúng.
 *
 * Ba phép nghịch của nhóm H đã chạy thật 06/09:
 *   H-a. Cho `dongThongSo` đọc `mainProbe` thay vì probe của chính hàng ⇒ **44/1**, đỏ đúng
 *        H5-nguon, và log in ra «30 fps» ở cả bốn hàng — hàng B.mov 60 fps biến mất.
 *   H-b. Trả lại con số độ dài vào ổ phải của hàng nghỉ ⇒ **44/1**, đỏ H6 («đếm được 2 lần
 *        chuỗi 30s trong hàng»).
 *   H-c. Gỡ `data-luoi-cot` khỏi lưới ⇒ **40/5**, đỏ H1·H2·H3·H7·H8.
 *
 * Bốn phép nghịch của FC-07, số đo nguyên văn (đo lúc bản lành còn 31 phép):
 *   1. Bỏ `defaultOpen` khỏi `<Disclosure id="bulk-advanced">` ⇒ **30/1**, đỏ đúng A2.
 *   2. Cho `nguonOAnh` trả `path` của NGUỒN CHÍNH cho mọi hàng thay vì `item.inputPath` ⇒
 *      **26/5**, đỏ B2·B3·B4·B7·B8, và log in ra đúng bệnh của ảnh S4: bốn hàng ra khoá
 *      `/media/A.mov|10.00 · /media/A.mov|10.00 · …`, hai hàng khác nguồn dùng CHUNG một tấm ảnh.
 *   3. Trả lại `<Chip>` chỉ chứa `+{item.addInCount}` ⇒ **29/2**, đỏ C3 + D2.
 *   4. Trả `bg-warn-tint` vào khối «Measured speed» ⇒ **30/1**, đỏ E1.
 * Ba phép còn lại KHÔNG đỏ theo trong bất kỳ lượt nào — chúng canh chỗ khác, đúng như phải thế.
 *
 * Chạy: npm run check:cut:hoprender
 */

/* Môi trường DOM phải dựng TRƯỚC mọi import React/component — import tĩnh bị hoist, nên phần còn
   lại của file dùng `await import(...)`. Cùng khuôn `verify-thumbnail.ts` / `verify-encoder-ui`. */
import { moMoiTruong } from './dom-that';
const { dom, win } = moMoiTruong();
/* Bản DESKTOP: `isDesktop` tính lúc import engine, và `resolveClipAddIns` từ chối nung add-in
   trên bản web — không có dòng này thì mọi hàng đều `addInCount === 0` và tầng D đo trên hư không. */
win.__TAURI_INTERNALS__ = {};

import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(ten);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * MÔI TRƯỜNG MEDIA GIẢ — chép khuôn `verify-thumbnail.ts` (cùng một dịch vụ, cùng một cái bẫy).
 *
 * `<video>` giả trả metadata sau 8 ms rồi bắn `seeked` sau mỗi cú seek; canvas giả ghi lại URL
 * đã nạp vào chính blob: URL trả ra, nên nhìn `src` của một ô ảnh là biết nó chụp từ FILE NÀO.
 * Đó là cách phép «không lặp ảnh của source khác» đo được mà không cần một byte video thật.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */
function dungMediaGia(): { daTao: () => number; daNha: () => number; conSong: () => number } {
  const proto = win.HTMLMediaElement.prototype as any;
  const assigned = new WeakMap<object, string>();
  const loaded = new WeakMap<object, string>();
  const ready = new WeakMap<object, number>();
  const current = new WeakMap<object, number>();

  Object.defineProperty(proto, 'src', {
    configurable: true,
    get() {
      const raw = assigned.get(this) ?? '';
      return raw ? `http://asset.localhost/${encodeURIComponent(raw)}` : '';
    },
    set(value: string) {
      assigned.set(this, String(value));
    },
  });
  const removeAttributeGoc = proto.removeAttribute;
  proto.removeAttribute = function (name: string) {
    if (name === 'src') assigned.delete(this);
    return removeAttributeGoc.call(this, name);
  };
  Object.defineProperty(proto, 'readyState', {
    configurable: true,
    get() {
      return ready.get(this) ?? 0;
    },
  });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 160 });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 90 });
  Object.defineProperty(proto, 'currentTime', {
    configurable: true,
    get() {
      return current.get(this) ?? 0;
    },
    set(value: number) {
      current.set(this, Number(value));
      setTimeout(() => {
        ready.set(this, win.HTMLMediaElement.HAVE_CURRENT_DATA);
        this.dispatchEvent(new win.Event('seeked'));
      }, 0);
    },
  });
  Object.defineProperty(proto, 'duration', { configurable: true, get: () => 600 });
  proto.pause = function () {};
  proto.load = function () {
    const raw = assigned.get(this) ?? '';
    if (!raw) return;
    setTimeout(() => {
      loaded.set(this, raw);
      ready.set(this, win.HTMLMediaElement.HAVE_METADATA);
      this.dispatchEvent(new win.Event('loadedmetadata'));
    }, 8);
  };

  let khungTu = '';
  const canvasProto = win.HTMLCanvasElement.prototype as any;
  canvasProto.getContext = function () {
    return {
      fillRect() {},
      drawImage(video: object) {
        khungTu = loaded.get(video) ?? '';
      },
      getImageData() {
        return { data: new Uint8ClampedArray([40, 40, 40, 255]) };
      },
    };
  };
  canvasProto.toDataURL = function () {
    return `data:image/jpeg,${encodeURIComponent(khungTu)}`;
  };
  canvasProto.toBlob = function (cb: (b: unknown) => void) {
    cb({ nguon: khungTu });
  };

  let tao = 0;
  let nha = 0;
  const song = new Set<string>();
  const taoUrl = (b: any) => {
    tao += 1;
    const u = `blob:thumb/${tao}/${encodeURIComponent(String(b?.nguon ?? ''))}`;
    song.add(u);
    return u;
  };
  const nhaUrl = (u: string) => {
    if (song.delete(u)) nha += 1;
  };
  win.URL.createObjectURL = taoUrl;
  win.URL.revokeObjectURL = nhaUrl;
  (globalThis as any).URL.createObjectURL = taoUrl;
  (globalThis as any).URL.revokeObjectURL = nhaUrl;
  return { daTao: () => tao, daNha: () => nha, conSong: () => song.size };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * TẦNG B · MÁY QUÉT MÃ NGUỒN (chạy trước — thuần, không cần DOM)
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/** Bóc khối JSX bắt đầu ở `moc` cho tới `het` — đủ để đọc `className` của một khối. */
function khoi(ma: string, moc: string, het: string): string {
  const i = ma.indexOf(moc);
  if (i < 0) return '';
  const j = ma.indexOf(het, i);
  return j < 0 ? ma.slice(i) : ma.slice(i, j);
}

/** Nền cảnh báo/lỗi — hai class DUY NHẤT mang nghĩa «đang có chuyện» ở hệ màu này. */
const NEN_BAO_DONG = /bg-(warn|danger)-tint/;

async function main(): Promise<void> {
  const maModal = readFileSync(join(APP, 'src/cut/components/BulkRenderModal.tsx'), 'utf8');

  console.log('\n═══ B · MÀU THEO ĐÚNG TRẠNG THÁI (quét mã, có đối chứng âm)');

  /* E1 — khối «Measured speed». Nó chỉ tồn tại sau một lô chạy xong nên không dựng được trong
     jsdom; canh bằng mã, và canh đúng cái class nền của chính nó. */
  const khoiTocDo = khoi(maModal, 'data-do-toc-do', '</div>');
  const classTocDo = khoi(maModal, 'runSpeed.speedX !== null && runSpeed.speedX < SLOW_RUN_SPEED_X\n                      ? ', 'ZZZ');
  check(
    'E1-tien-de · tìm thấy khối «Measured speed» qua dấu data-do-toc-do',
    khoiTocDo.length > 0,
    'không có data-do-toc-do trong BulkRenderModal.tsx — dấu neo của phép này đã bị gỡ',
  );
  const nenTocDo = khoi(maModal, '{!rendering && runSpeed &&', 'data-do-toc-do');
  check(
    'E1 · khối TỐC ĐỘ XỬ LÝ không mang nền cảnh báo/lỗi (lệnh FC-07 vế 4)',
    nenTocDo.includes('bg-sunken') && !NEN_BAO_DONG.test(nenTocDo),
    `className của khối: ${(nenTocDo.match(/className=[^\n]*/) ?? ['(không thấy)'])[0]}`,
  );
  check(
    'E1-âm · máy quét thật sự biết sủa (tiêm bg-warn-tint vào chính chuỗi vừa đọc)',
    NEN_BAO_DONG.test(`${nenTocDo} bg-warn-tint`),
    'máy quét không bắt được nền cảnh báo — luật E1 là luật câm',
  );
  check(
    'E1-bis · lượt NÉN LẠI vẫn giữ nguyên câu cảnh báo (không giấu cảnh báo để giao diện sạch)',
    khoiTocDo.includes('text-warn-ink') && khoiTocDo.includes('That is re-encode speed.'),
    'câu «That is re-encode speed…» hoặc mực hổ phách đã biến mất khỏi khối tốc độ',
  );
  void classTocDo;

  /* E2 — băng-rôn kết quả. `ok` từng mượn tone `info`, tức trùng màu với mọi ghi chú thông tin. */
  const dongTone = maModal.match(/const resultTone =\s*\n?\s*result\?\.tone === 'ok' \? '([a-z]+)'/);
  check(
    "E2 · lô XONG không còn mượn tone 'info' của ghi chú thông tin (thành công ≠ thông tin)",
    dongTone !== null && dongTone[1] !== 'info',
    `resultTone cho 'ok' đang là '${dongTone?.[1] ?? '(không đọc được)'}'`,
  );
  check(
    'E2-bis · và vẫn có dấu tích XANH LÁ để «xong» đọc ra được từ xa',
    /result\.tone === 'ok' \? <CheckCircle2 className="text-ok"/.test(maModal),
    'dấu tích xanh của băng-rôn xong đã mất — bốn kết cục lại nhìn giống nhau',
  );

  /* E3 — đuôi kỹ thuật gập lại, nhưng CHỈ đuôi lành tính. */
  check(
    'E3 · đường dẫn manifest/log xuống «Technical details», không nối dài băng-rôn',
    maModal.includes('const chiTiet = [manifestChiTiet, logChiTiet]') &&
      maModal.includes("<Disclosure className=\"mt-2\" summary={t('Technical details')}>"),
    'không tìm thấy đường tách đuôi kỹ thuật của băng-rôn kết quả',
  );
  check(
    'E3-bis · manifest/log GHI HỎNG vẫn ở lại băng-rôn, không bị gập (cảnh báo không được giấu)',
    /manifestNote =\s*[\s\S]{0,600}could NOT be written/.test(maModal) &&
      /logNote = summary\.logError/.test(maModal),
    'câu «could NOT be written» đã rơi xuống khối gập — đúng thứ FC-07 cấm',
  );

  /* C · MỘT ĐƯỜNG THUMBNAIL, KHÔNG PHẢI HAI. */
  console.log('\n═══ C · Ô ẢNH ĐI CHUNG ĐƯỜNG VỚI TIMELINE, KHÔNG ĐẺ ĐƯỜNG THỨ HAI');
  check(
    'C1 · hộp render dùng `useSegmentThumbnail` của services/thumbnailService',
    /import \{ useSegmentThumbnail \} from '\.\.\/services\/thumbnailService'/.test(maModal),
    'không thấy lời gọi vào dịch vụ ô ảnh dùng chung',
  );
  const maKhongChuThich = maModal
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  check(
    'C2 · và KHÔNG tự dựng một pipeline `<video>`/canvas thứ hai trong hộp thoại',
    !/createElement\(\s*'video'\s*\)/.test(maKhongChuThich) &&
      !/\.toDataURL\(/.test(maKhongChuThich) &&
      !/\.toBlob\(/.test(maKhongChuThich),
    'hộp render đang tự chụp khung — hai pipeline cùng giữ master 6,5 GB là con đường cũ dẫn tới sập app',
  );
  check(
    'C3 · huy hiệu «+N» KHÔNG còn đứng riêng (badge lặp trong ảnh S4)',
    !/>\s*\+\{item\.addInCount\}\s*</.test(maKhongChuThich),
    'vẫn còn một <Chip> chỉ chứa +{item.addInCount} — hai huy hiệu kể một chuyện',
  );

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * TẦNG A · DOM THẬT
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  const so = dungMediaGia();

  const g: any = globalThis;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  win.Element.prototype.scrollTo = function () {};
  win.HTMLElement.prototype.scrollIntoView = function () {};
  win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
  win.cancelAnimationFrame = (id: any) => clearTimeout(id);
  g.requestAnimationFrame = win.requestAnimationFrame;
  g.cancelAnimationFrame = win.cancelAnimationFrame;

  /* QUA VITE, KHÔNG QUA `import()` TRẦN: cây import của hộp render chạm tới `src/store/useStore.ts`
     (store Retouch, qua `../host`), file ấy đọc `import.meta.env.DEV` — Node trần ném
     «Cannot read properties of undefined (reading 'DEV')» và gate chết trước phép đầu tiên.
     Cùng cách `verify-encoder-ui.tsx` nạp chính component này. React/ReactDOM vẫn nạp trần: vite
     externalise chúng, nên hai đường trỏ về CÙNG một instance. */
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: APP,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
    /* Bộ đệm vite ra thư mục TẠM: `node_modules` của worktree là symlink về kho chính, và mặc định
       vite ghi `node_modules/.vite` — tức ghi vào kho của người khác (bẫy đã ghi ở check:cut:quetcanh:ui). */
    cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-hoprender-vite'),
  });
  const React = await import('react');
  /* `act` — cú bấm vào một <select> phải chạy trong act() để React kịp vẽ lại trước khi gate đọc
     DOM (khối J dưới). Cùng cách `verify-encoder-ui.tsx` lấy nó. */
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const thumbs = await vite.ssrLoadModule('/src/cut/services/thumbnailService.ts');
  const { BulkRenderModal } = await vite.ssrLoadModule('/src/cut/components/BulkRenderModal.tsx');
  const { DEFAULT_RENDER_SETTINGS } = await vite.ssrLoadModule('/src/cut/core/types.ts');

  const tick = () => new Promise((r) => setTimeout(r, 0));
  const nhip = async () => {
    await tick();
    await tick();
  };

  /* ── DÀN CẢNH: HAI NGUỒN, NĂM CLIP ───────────────────────────────────────────────────────
     Bộ này được chọn để mọi phép dưới đây có chỗ bấu, và mỗi clip trả lời một câu:
       C1 nguồn A @10s   ·  C2 nguồn B @10s  → CÙNG GIÂY, KHÁC NGUỒN. Đây là phép mạnh nhất:
          một cách làm ẩu (lấy nguồn chính cho mọi hàng) sẽ cho hai hàng CÙNG một ô ảnh.
       C3 nguồn A @40s                        → CÙNG NGUỒN, KHÁC GIÂY.
       C3 mang TRÙNG TAG với C1               → một tên phải đổi ⇒ cảnh báo «renamed».
       C4 nguồn A @999s (nguồn dài 600)       → bị plan TỪ CHỐI ⇒ cảnh báo «excluded».
       C5 nguồn A 590→620s                    → đuôi vượt quá nguồn ⇒ cảnh báo «past end».
     Ba loại cảnh báo cùng lúc = đúng cảnh cần để đo lời hứa «gom». */
  const A = { path: '/media/A.mov', name: 'A.mov', sizeBytes: 30_000_000 };
  const B = { path: '/media/B.mov', name: 'B.mov', sizeBytes: 20_000_000 };
  const urlA = 'asset://localhost/A.mov';
  const urlB = 'asset://localhost/B.mov';
  const probe = (fps: number, startTimeSec: number) =>
    ({
      durationSec: 600,
      startTimeSec,
      sizeBytes: 30_000_000,
      formatName: 'mov,mp4',
      bitrateBps: 8_000_000,
      streams: [],
      video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps },
      audio: { index: 1, codecType: 'audio', codecName: 'aac' },
    }) as never;

  const clip = (
    id: string,
    tag: string,
    sourceId: string,
    start: number,
    end: number,
  ): any => ({
    id,
    tag,
    rawFileName: `${tag}.mp4`,
    sourceId,
    timelineStart: start,
    startTime: start,
    endTime: end,
    isRetained: true,
  });

  const BANG = [
    { ...clip('C1', 'CANH_MOT', 'S1', 10, 15), overlayIds: ['ov-1'] },
    clip('C2', 'CANH_HAI', 'S2', 10, 15),
    clip('C3', 'CANH_MOT', 'S1', 40, 45),
    clip('C4', 'CANH_XA', 'S1', 999, 1005),
    clip('C5', 'CANH_DUOI', 'S1', 590, 620),
  ];

  useStore.setState({
    segments: BANG,
    overlays: [
      /* Một lớp phủ ẢNH đè lên C1 — hàng ấy vì thế phải nén lại và mang «+1». Đây là hàng
         trong ảnh S4 từng đeo hai huy hiệu RE-ENC và «+2» cạnh nhau. */
      {
        id: 'ov-1',
        type: 'image',
        contentUrl: 'blob:overlay-logo',
        filePath: '/media/logo.png',
        startTime: 10,
        duration: 5,
        positionX: 50,
        positionY: 20,
        opacity: 1,
      } as never,
    ],
    musicTracks: [],
    sourceRef: A,
    probe: probe(30, 0),
    sources: [
      { id: 'S1', ref: A, probe: probe(30, 0), url: urlA },
      { id: 'S2', ref: B, probe: probe(60, 0.5), url: urlB },
    ],
    videoUrl: urlA,
    cutSettings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    outputDir: '/tmp/clips',
    outputDirProposed: false,
    cutConfirmed: true,
    ffmpegAvailable: true,
    isBulkRenderOpen: true,
    issues: [],
  } as never);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(React.StrictMode, null, React.createElement(BulkRenderModal)));
  /* TÌM TRONG `document`, KHÔNG TRONG `host`: `DialogShell` dựng tấm hộp qua `createPortal` vào
     `document.body`, nên cây con của `host` gần như rỗng. Một gate soi nhầm chỗ ở đây sẽ báo
     «không có hộp thoại» cho một hộp thoại đang vẽ đúng — cùng cửa mà `verify-encoder-ui` đi. */
  const hop = win.document.body;
  for (let i = 0; i < 300 && hop.querySelectorAll('[data-thumb-key]').length < 4; i += 1) await tick();
  await nhip();

  /* ── A · ADVANCED MỞ SẴN ────────────────────────────────────────────────────────────── */
  console.log('\n═══ A · «ADVANCED» MỞ SẴN KHI VÀO HỘP (lệnh FC-07 vế 1)');
  const advanced = () => hop.querySelector('#bulk-advanced') as any;
  check('A1 · hộp render có khối Advanced (#bulk-advanced)', advanced() !== null,
    'không tìm thấy — dấu neo của cả nhóm phép này đã bị gỡ');
  check('A1-bis · nó là một <details> native (bàn phím + find-in-page vẫn với tới)',
    advanced()?.tagName.toLowerCase() === 'details', `thấy <${advanced()?.tagName.toLowerCase()}>`);
  check(
    'A2 · MỞ SẴN ngay lần vẽ đầu — không phải bấm thêm một cú mới thấy setting',
    advanced()?.open === true,
    'khối Advanced đang đóng lúc mở hộp',
  );

  /* A3 — vế thứ hai của lệnh: «vẫn gập tay được». Gập bằng cách đổi `open` rồi bắn `toggle`,
     đúng chuỗi trình duyệt sinh ra khi bấm vào <summary>. Một khối bị ÉP mở (`open` truyền
     cứng) sẽ bật lại ngay ở lượt vẽ kế — đó là điều phép này bắt. */
  const chiTiet = advanced();
  chiTiet.open = false;
  chiTiet.dispatchEvent(new win.Event('toggle'));
  await nhip();
  check(
    'A3 · gập tay được, và React KHÔNG ép nó mở lại (mặc định ≠ khoá cứng)',
    advanced()?.open === false,
    'khối bật lại ngay sau khi gập — nó đang bị truyền `open` cứng chứ không phải `defaultOpen`',
  );
  chiTiet.open = true;
  chiTiet.dispatchEvent(new win.Event('toggle'));
  await nhip();

  /* ── B · Ô ẢNH ĐÚNG SOURCE, ĐÚNG ĐOẠN CẮT ───────────────────────────────────────────── */
  console.log('\n═══ B · MỖI HÀNG MỘT Ô ẢNH ĐÚNG NGUỒN VÀ ĐÚNG ĐOẠN CẮT (lệnh FC-07 vế 2)');
  const oAnh = () => [...hop.querySelectorAll('[data-thumb-key]')] as any[];
  check('B1-tien-de · danh sách xuất vẽ ra đúng 4 hàng (C4 bị plan từ chối)', oAnh().length === 4,
    `đếm được ${oAnh().length} hàng`);

  const khoaCua = (tag: string) => {
    const el = oAnh().find((e) => (e.closest('[class]')?.textContent ?? '').includes(tag));
    return el?.getAttribute('data-thumb-key') ?? '';
  };
  const moiKhoa = oAnh().map((e) => e.getAttribute('data-thumb-key') as string);
  check(
    'B2 · KHÔNG hàng nào dùng chung khoá ô ảnh với hàng khác',
    new Set(moiKhoa).size === moiKhoa.length,
    `khoá: ${moiKhoa.join(' · ')}`,
  );
  check(
    'B3 · khoá của mỗi hàng là (đường dẫn nguồn CỦA HÀNG ẤY | giây vào) — đúng khoá của dịch vụ',
    moiKhoa.includes(thumbs.thumbKey(A.path, 10)) &&
      moiKhoa.includes(thumbs.thumbKey(B.path, 10)) &&
      moiKhoa.includes(thumbs.thumbKey(A.path, 40)) &&
      moiKhoa.includes(thumbs.thumbKey(A.path, 590)),
    `khoá: ${moiKhoa.join(' · ')}`,
  );
  check(
    'B4 · HAI HÀNG CÙNG GIÂY KHÁC NGUỒN cho hai khoá khác nhau (phép «không lặp ảnh của source khác»)',
    thumbs.thumbKey(A.path, 10) !== thumbs.thumbKey(B.path, 10) &&
      moiKhoa.filter((k) => k.startsWith(`${A.path}|`)).length === 3 &&
      moiKhoa.filter((k) => k.startsWith(`${B.path}|`)).length === 1,
    `khoá: ${moiKhoa.join(' · ')}`,
  );
  void khoaCua;

  /* Ảnh về theo hàng đợi bất đồng bộ (đúng như trong app) — đợi, đừng đọc ngay. */
  let anh: any[] = [];
  for (let i = 0; i < 400; i += 1) {
    anh = [...hop.querySelectorAll('[data-thumb-key] img')] as any[];
    if (anh.length >= 4) break;
    await new Promise((r) => setTimeout(r, 5));
  }
  check('B5 · cả 4 hàng đều có <img> thật, không phải chỗ trống', anh.length === 4,
    `mới có ${anh.length}/4 ô ảnh`);
  const src = anh.map((e) => String(e.getAttribute('src')));
  check('B6 · ô ảnh là blob: URL (đường toBlob của dịch vụ, không phải dataURL)',
    src.every((s) => s.startsWith('blob:')), src.join(' · '));
  check('B7 · bốn ô ảnh KHÁC NHAU từng cái một', new Set(src).size === 4, src.join(' · '));
  check(
    'B8 · ô ảnh chụp ĐÚNG FILE của hàng: ba ô từ A.mov, một ô từ B.mov',
    src.filter((s) => s.includes('A.mov')).length === 3 &&
      src.filter((s) => s.includes('B.mov')).length === 1,
    src.join(' · '),
  );

  /* ── D · HUY HIỆU GỘP ───────────────────────────────────────────────────────────────── */
  console.log('\n═══ D · MỘT HUY HIỆU THAY HAI (lệnh FC-07 vế 3: «bớt badge lặp»)');
  const chuTrongHop = (hop.textContent ?? '') as string;
  check(
    'D1 · không còn huy hiệu «+N» đứng riêng cạnh RE-ENC/COPY trên bất kỳ hàng nào',
    !/(?:^|\s)\+\d+(?=\s*(?:\d{2}:|$))/.test(chuTrongHop.replace(/\s+/g, ' ')) ||
      /RE-ENC \+\d|COPY \+\d/.test(chuTrongHop),
    'vẫn thấy một huy hiệu chỉ chứa +N',
  );
  check(
    'D2 · hàng có add-in mang MỘT huy hiệu «RE-ENC +N», không phải hai huy hiệu cạnh nhau',
    /RE-ENC \+\d/.test(chuTrongHop),
    'không thấy chuỗi «RE-ENC +N» nào trong hộp',
  );

  /* ── F · GOM CẢNH BÁO, KHÔNG GIẤU CẢNH BÁO ──────────────────────────────────────────── */
  console.log('\n═══ F · GOM THÔNG BÁO MÀ KHÔNG MẤT MỘT CẢNH BÁO NÀO (vế 3 + vế 4)');
  const hopGom = hop.querySelector('[data-canh-bao-lo]') as any;
  check('F1 · ba loại cảnh báo cũ nay nằm trong ĐÚNG MỘT hộp hổ phách',
    hopGom !== null && hop.querySelectorAll('[data-canh-bao-lo]').length === 1,
    `đếm được ${hop.querySelectorAll('[data-canh-bao-lo]').length} hộp`);
  check(
    'F2 · và không mất mục nào: đủ ba dòng (hàng không xuất được · vượt đuôi nguồn · đổi tên)',
    hopGom?.getAttribute('data-canh-bao-lo') === '3' &&
      /* `<ul>` ĐẦU TIÊN là danh sách tóm tắt; cái thứ hai nằm TRONG khối gập chi tiết, đếm cả
         hai là đếm nhầm một cảnh báo thành hai. */
      hopGom.querySelector('ul')?.children.length === 3,
    `data-canh-bao-lo=${hopGom?.getAttribute('data-canh-bao-lo')}, ${hopGom?.querySelector('ul')?.children.length} dòng`,
  );
  check(
    'F3 · đoạn giải thích dài nằm trong <details> «Technical details», vẫn đọc được khi cần',
    (hopGom?.querySelector('details summary')?.textContent ?? '').includes('Technical details'),
    'không có khối gập chi tiết trong hộp cảnh báo gom',
  );
  check(
    'F4 · khối THÔNG TIN (copy/nén lại/ước tính) mang nền xám, KHÔNG nền cảnh báo',
    (() => {
      const k = hop.querySelector('[data-khoi-tin="taiTrong"]') as any;
      const cls = String(k?.className ?? '');
      return k !== null && cls.includes('bg-sunken') && !NEN_BAO_DONG.test(cls);
    })(),
    `className = ${String((hop.querySelector('[data-khoi-tin="taiTrong"]') as any)?.className ?? '(không có khối)')}`,
  );
  check(
    'F4-âm · máy quét nền cảnh báo biết sủa (đối chứng trên chính chuỗi class ấy)',
    NEN_BAO_DONG.test('rounded-control bg-warn-tint px-3'),
    'luật F4 là luật câm',
  );

  /* ── H · BA CỘT ĐÁNH SỐ, VÀ BỐN TRƯỜNG SỐ MỚI ────────────────────────────────────────
   *
   * LỆNH (06/09, Đại ca, trước khi đóng bản 2.6): «design lại cho 4 pop-up… tôi gửi bạn 4 ảnh
   * re-design demo, tôi thích UX/UI đó và muốn bạn tham khảo để design lại». Ảnh của hộp này
   * chia làm BA CỘT ĐÁNH SỐ — «1. Export settings · 2. Output clips (n) · 3. Summary» — và bày
   * bốn trường số mà hộp cũ không hiện: độ phân giải · số khung · dung lượng mỗi clip · dung
   * lượng cả lô, cộng một huy hiệu độ dài đặt TRÊN ô ảnh và một dòng tóm tắt ở chân hộp.
   *
   * Ba phép mạnh nhất của nhóm này là H5, H6 và H7:
   *   · H5 đo rằng dòng thông số của mỗi hàng đọc probe CỦA CHÍNH NGUỒN HÀNG ẤY — cùng cái bẫy
   *     mà nhóm B đã bắt cho ô ảnh. Sân đo cố tình để B.mov ở 60 fps còn A.mov ở 30: một cách
   *     làm ẩu (lấy probe nguồn chính cho mọi hàng) sẽ cho «30 fps» ở cả bốn hàng.
   *   · H6 đo rằng độ dài clip chỉ in MỘT chỗ. Trước đợt này nó nằm ở ổ phải và biến mất ngay
   *     khi chip DONE chiếm chỗ; nay nó là huy hiệu trên ô ảnh, thấy ở mọi trạng thái.
   *   · H7 đo rằng cột 2 CHỈ CÒN hàng file. Đó là toàn bộ lý do chia ba cột: mỗi cảnh báo mới
   *     xuất hiện trong cột 2 là một lần danh sách file ngắn đi.
   * ──────────────────────────────────────────────────────────────────────────────────────── */
  console.log('\n═══ H · BA CỘT ĐÁNH SỐ + BỐN TRƯỜNG SỐ CỦA MẪU (lệnh 06/09)');
  const luoi = hop.querySelector('[data-luoi-cot]') as any;
  check('H1 · thân hộp là MỘT lưới cột có dấu neo `data-luoi-cot`', luoi !== null,
    'không tìm thấy lưới — dấu neo của cả nhóm phép này đã bị gỡ');
  const cot = luoi ? ([...luoi.children] as any[]) : [];
  check('H2 · lưới có ĐÚNG BA cột (cài đặt · danh sách file · tóm tắt)', cot.length === 3,
    `đếm được ${cot.length} cột`);
  check(
    'H3 · ba cột đánh số 1·2·3 ở tiêu đề — thứ tự đọc nói ra được mà không tốn một dòng chữ',
    cot.length === 3 && cot.every((c, i) => (c.textContent ?? '').trimStart().startsWith(String(i + 1))),
    cot.map((c) => (c.textContent ?? '').trim().slice(0, 18)).join(' | '),
  );

  const oAnhSauNay = () => [...hop.querySelectorAll('[data-thumb-key]')] as any[];
  const badge = [...hop.querySelectorAll('[data-badge-dodai]')] as any[];
  check('H4 · mỗi hàng có huy hiệu ĐỘ DÀI đặt trên ô ảnh (4 hàng ⇒ 4 huy hiệu)',
    badge.length === oAnhSauNay().length && badge.length === 4,
    `${badge.length} huy hiệu / ${oAnhSauNay().length} ô ảnh`);
  check(
    'H4-bis · huy hiệu nằm TRONG ô ảnh, không phải một cột thứ ba cạnh nó',
    badge.every((b) => b.closest('[data-thumb-key]') !== null),
    'có huy hiệu độ dài đứng ngoài ô ảnh',
  );

  const meta = [...hop.querySelectorAll('[data-meta-hang]')].map((e) =>
    ((e as any).textContent ?? '').replace(/\s+/g, ' ').trim(),
  );
  check('H5-tien-de · mỗi hàng có dòng thông số riêng (4 hàng ⇒ 4 dòng)', meta.length === 4,
    `đếm được ${meta.length} dòng: ${meta.join(' | ')}`);
  /* VÒNG 5 ĐỔI CHỖ, KHÔNG ĐỔI VIỆC: dung lượng ước tính rời dòng thông số (nó bị cắt ở cột hẹp)
     và sang ổ phải của hàng — `data-co-hang`. Phép này vì thế hỏi HAI chỗ, và vẫn đòi ĐỦ BỐN
     trường của mẫu: khổ hình · số khung ở dòng phụ, dung lượng ƯỚC TÍNH (dấu ≈) ở ổ phải. */
  const coHang = [...hop.querySelectorAll('[data-co-hang]')].map((e) =>
    ((e as any).textContent ?? '').trim(),
  );
  check(
    'H5 · mỗi hàng có khổ hình + số khung (dòng phụ) VÀ dung lượng ƯỚC TÍNH mang dấu ≈ (ổ phải)',
    meta.length === 4 &&
      meta.every((m) => /1920 × 1080/.test(m) && /fps/.test(m)) &&
      coHang.length === 4 &&
      coHang.every((c) => /≈/.test(c) && /(MB|KB|GB)/.test(c)),
    `${meta.join(' | ')} || ${coHang.join(' | ')}`,
  );
  check(
    'H5-nguon · số khung là của NGUỒN TỪNG HÀNG: ba hàng A.mov 30 fps, một hàng B.mov 60 fps',
    meta.filter((m) => /(^|\D)30 fps/.test(m)).length === 3 &&
      meta.filter((m) => /(^|\D)60 fps/.test(m)).length === 1,
    meta.join(' | '),
  );
  check(
    'H5-âm · máy quét fps biết sủa (đối chứng trên một dòng cố tình sai)',
    ['1920 × 1080 · 30 fps · ≈ 5.0 MB'].filter((m) => /(^|\D)60 fps/.test(m)).length === 0,
    'luật H5-nguon là luật câm',
  );

  /* Độ dài clip chỉ được in MỘT chỗ trên một hàng. Đo bằng chính hàng #4 (30 giây): chuỗi «30s»
     phải xuất hiện đúng một lần TRONG PHẠM VI hàng ấy — nên phải đi lên tới `[data-hang-xuat]`,
     dấu neo của cả hàng, chứ không dò theo className của một lớp bọc bất kỳ. */
  const hangCuaBadge = (chu: string): any =>
    badge.find((b) => (b.textContent ?? '').trim() === chu)?.closest('[data-hang-xuat]') ?? null;
  const hang4 = hangCuaBadge('30s');
  const demTrongHang4 = ((hang4?.textContent ?? '').match(/30s/g) ?? []).length;
  check('H6-tien-de · tìm được hàng của clip 30 giây qua dấu neo `data-hang-xuat`', hang4 !== null,
    'không đi ngược lên được từ huy hiệu tới hàng');
  check(
    'H6 · độ dài clip in ĐÚNG MỘT chỗ trên hàng (huy hiệu ô ảnh), không lặp ở ổ phải',
    demTrongHang4 === 1,
    `đếm được ${demTrongHang4} lần chuỗi «30s» trong hàng`,
  );

  const cot2 = cot[1];
  check(
    'H7 · CỘT 2 CHỈ CÒN HÀNG FILE — khối số, khối cảnh báo gom và khối tốc độ đã sang cột 3',
    cot2 !== undefined &&
      cot2.querySelector('[data-khoi-tin]') === null &&
      cot2.querySelector('[data-canh-bao-lo]') === null &&
      cot2.querySelector('[data-do-toc-do]') === null,
    'vẫn còn một khối không-phải-hàng-file nằm trong cột danh sách',
  );
  const cot3 = cot[2];
  check(
    'H8 · cột 3 mang khối số của lô (nền xám) VÀ khối cảnh báo gom — không mất mục nào khi dời',
    cot3 !== undefined &&
      cot3.querySelector('[data-khoi-tin="taiTrong"]') !== null &&
      cot3.querySelector('[data-canh-bao-lo]') !== null,
    'khối số hoặc khối cảnh báo không có trong cột Tóm tắt',
  );

  const tomTat = hop.querySelector('[data-tom-tat-chan]') as any;
  check(
    'H9 · chân hộp có dòng TÓM TẮT (§Q12 bậc 4) mang số clip + tổng thời lượng + dung lượng ước tính',
    tomTat !== null &&
      /4 clip/.test(tomTat.textContent ?? '') &&
      /45s/.test(tomTat.textContent ?? '') &&
      /≈/.test(tomTat.textContent ?? ''),
    `dòng tóm tắt = ${tomTat?.textContent ?? '(không có)'}`,
  );

  /* ── I · THANG NĂM BẬC ĐI XUỐNG MỘT CHIỀU, VÀ ĐỦ DIỆN TÍCH CHO THỨ PHẢI NHÌN ──────────
   *
   * LỆNH (FEEDBACK…ROUND-5, §2 + §3 UI-01, 06/09): «tiêu đề cột còn NHỎ VÀ NHẸ · thumbnail DỌC
   * quá bé so với card · metadata/badge CHIẾM CHÚ Ý · Summary chưa tạo được TRỌNG TÂM RÕ», và
   * chỉ đạo đè lên cách hiểu cũ: «được điều chỉnh typography và size chữ khi cần để tạo phân
   * cấp hợp lý… không được dùng “giữ size chữ” để bảo vệ một bố cục khó đọc».
   *
   * VÌ SAO NHÓM NÀY ĐO ĐƯỢC CHỨ KHÔNG PHẢI MỘT LỜI KHEN: bốn phép dưới đây đo bốn thứ mà mắt
   * Đại ca đã chỉ đích danh, và mỗi phép đều có một BẢN 2.6 CỤ THỂ để đối chiếu —
   *   I1 đầu mục cột: 2.6 là `text-body-md` (13/500) = ĐÚNG BẰNG tên clip ở cột bên; nay bậc 2.
   *   I3 sân ô ảnh:  2.6 là 40 × 56 ⇒ khung 9:16 chỉ còn 22 × 40 px; nay sân vuông 64.
   *   I4 huy hiệu:   2.6 chảy trong THÂN hàng ngay dưới tên; nay ở ổ phải, canh một mép.
   *   I6 số dẫn đầu: 2.6 là `text-title` = ĐÚNG BẰNG tiêu đề cột trên nó; nay `text-heading`
   *      (18/600 từ 06/09 v6 — token cân lại từ 20, vai không đổi).
   * Ba phép còn lại (I2 · I5 · I7) canh những thứ dễ trôi lại nhất khi ai đó sửa tiếp.
   * ──────────────────────────────────────────────────────────────────────────────────────── */
  console.log('\n═══ I · PHÂN CẤP: ĐẦU MỤC · Ô ẢNH · HUY HIỆU · TRỌNG TÂM (lệnh vòng 5, 06/09)');
  const dauMuc = () => [...hop.querySelectorAll('[data-hop-nhom]')] as any[];
  const dauMucCot = cot.map((c) => c.querySelector('[data-hop-nhom]') as any);
  check(
    'I1 · cả ba đầu mục cột là `DialogHeading` bậc 2 — `text-title` (15/600), KHÔNG `text-body-md`',
    dauMucCot.length === 3 &&
      dauMucCot.every(
        (d) => d !== null && /(^|\s)text-title(\s|$)/.test(String(d.className ?? '')),
      ),
    dauMucCot.map((d) => String(d?.className ?? '(không có đầu mục)')).join(' | '),
  );
  check(
    'I1-âm · máy quét bậc chữ biết sủa (đối chứng trên chính chuỗi class của bản 2.6)',
    !/(^|\s)text-title(\s|$)/.test('flex items-center gap-2 text-body-md text-ink'),
    'luật I1 là luật câm',
  );
  check(
    'I2 · ô số bước 1·2·3 nằm TRONG đầu mục, không phải một chữ số rời cạnh nó',
    dauMucCot.every(
      (d, i) => (d?.textContent ?? '').trimStart().startsWith(String(i + 1)),
    ),
    dauMucCot.map((d) => (d?.textContent ?? '').trim().slice(0, 12)).join(' | '),
  );

  const sanAnh = oAnhSauNay().map((e) => String(e.className ?? ''));
  check(
    'I3 · sân ô ảnh ĐỨNG 64 × 80 (`w-16 h-20`) — 2.6 là `h-10 w-14`, khung dọc chỉ còn 22 × 40',
    sanAnh.length === 4 &&
      sanAnh.every((c) => /(^|\s)h-20(\s|$)/.test(c) && /(^|\s)w-16(\s|$)/.test(c) && !/(^|\s)(h-10|w-14)(\s|$)/.test(c)),
    sanAnh.join(' | '),
  );

  const hang = [...hop.querySelectorAll('[data-hang-xuat]')] as any[];
  /* Ổ PHẢI phải CHỨA huy hiệu, và THÂN HÀNG phải SẠCH huy hiệu — hai vế, vì chỉ vế đầu thì
     một bản «in ở cả hai chỗ» vẫn xanh, mà in hai chỗ chính là bệnh cũ (xem H6). Thân hàng lấy
     qua cha của dòng phụ: đó đúng là ổ nội dung của `ListRow` (tên clip + con), không phải ổ phải. */
  const oPhai = hang.map((h) => h.querySelector('[data-o-phai]') as any);
  const thanHang = hang.map((h) => (h.querySelector('[data-meta-hang]') as any)?.parentElement);
  check(
    'I4 · huy hiệu COPY/RE-ENC của MỌI hàng nằm trong Ổ PHẢI (`data-o-phai`), thân hàng sạch huy hiệu',
    hang.length === 4 &&
      oPhai.every((o) => o !== null && /^(COPY|RE-ENC)/.test((o.textContent ?? '').trim())) &&
      thanHang.every((t: any) => t != null && !/(COPY|RE-ENC|MERGED|MUTED)/.test(t.textContent ?? '')),
    `${oPhai.filter((o) => o && /^(COPY|RE-ENC)/.test((o.textContent ?? '').trim())).length}/${hang.length} hàng có huy hiệu ở ổ phải`,
  );

  const metaHang = hang.map((h) => [...h.querySelectorAll('[data-meta-hang]')]);
  check(
    'I5 · mỗi hàng chỉ còn MỘT dòng phụ, và nó gộp GIỜ + KHỔ + FPS (2.6 là hai dòng chữ)',
    metaHang.length === 4 &&
      metaHang.every(
        (ds) =>
          ds.length === 1 &&
          /\d+:\d{2}:\d{2}.*·.*×.*·.*fps/.test(
            ((ds[0] as any).textContent ?? '').replace(/\s+/g, ' '),
          ),
      ),
    metaHang.map((ds) => ds.length).join('/'),
  );

  const soDan = hop.querySelector('[data-tom-tat-so]') as any;
  check(
    'I6 · số dẫn đầu cột Tóm tắt mang bậc `text-heading` (18/600 sau cân lại v6) — 2.6 là `text-title`, bằng đầu mục',
    soDan !== null &&
      /(^|\s)text-heading(\s|$)/.test(String(soDan.className ?? '')) &&
      soDan.closest('[data-khoi-tin="taiTrong"]') !== null,
    `className = ${String(soDan?.className ?? '(không có số dẫn đầu)')}`,
  );
  check(
    'I7 · đầu mục «Status» cũng lên bậc 2 — 2.6 là `SectionLabel` 10px hoa mờ dưới một dòng 13/500',
    dauMuc().some(
      (d) =>
        /Status|Trạng thái/.test(d.textContent ?? '') &&
        /(^|\s)text-title(\s|$)/.test(String(d.className ?? '')),
    ),
    dauMuc().map((d) => (d.textContent ?? '').trim().slice(0, 14)).join(' | '),
  );

  /* I8 — GOM HỘP HỔ PHÁCH THỨ HAI. «Thứ đắp thêm không tới được file» từng là một `<Callout>`
     RIÊNG đứng cạnh hộp gom; nay là một dòng TRONG hộp gom. Sân đo này không có add-in bị bỏ
     (lớp phủ của C1 nung được), nên phép đo trên DOM sẽ không có chỗ bấu — quét MÃ NGUỒN, kèm
     đối chứng âm trên chính máy quét, theo luật tầng B của file này. */
  const nguonHop = readFileSync(join(APP, 'src/cut/components/BulkRenderModal.tsx'), 'utf8');
  check(
    'I8 · hộp hổ phách riêng của add-in đã gỡ, nội dung thành một dòng trong khối gom',
    !nguonHop.includes("title={t('Some add-ins will not be in the clips')}") &&
      /key: 'addIn'/.test(nguonHop) &&
      /addInNotes\.length > 0/.test(nguonHop),
    'vẫn còn một Callout riêng cho add-in, hoặc dòng gom đã biến mất',
  );
  check(
    'I8-âm · máy quét hộp riêng biết sủa (đối chứng trên chính chuỗi của bản 2.6)',
    "<Callout tone=\"warn\" className=\"mb-3\" title={t('Some add-ins will not be in the clips')}>".includes(
      "title={t('Some add-ins will not be in the clips')}",
    ),
    'luật I8 là luật câm',
  );

  /* ── J · BA Ô XUẤT MỚI: KHỔ HÌNH · FPS · BITRATE (C04, 12/09) ───────────────────────── */
  /*
   * VÌ SAO PHÉP NÀY Ở ĐÂY, cạnh phép bố cục, chứ không nằm trong `check:cut:khohinh`: cổng kia
   * chứng minh ARGV và FILE RA đúng — nó không biết trên màn có cái ô nào để bấm hay không.
   * `RenderSettings.encoder` từng là trường CHỈ ĐƯỢC ĐỌC suốt nhiều tháng đúng vì không ai hỏi
   * câu này. Ba ô mới phải trả lời được: có mặt · nhãn trỏ đúng · mặc định «như nguồn» · và cú
   * bấm ĐI TỚI STORE (đường GHI), không dừng ở JSX.
   */
  console.log('\n═══ J · KHỔ HÌNH · FPS · BITRATE — có ô để bấm, và cú bấm tới được store');
  {
    /* `dom-that` đã bật cờ này lúc dựng môi trường, nhưng React nạp QUA VITE ở gate này đọc một
       scope khác và vẫn kêu «not configured to support act(...)». Bật lại ngay trước khối bấm:
       một dòng cảnh báo lạ giữa bảng phép là thứ làm người đọc ngờ cả cổng. */
    /* LƯU rồi TRẢ LẠI — khối này bật cờ để React nạp qua vite thôi kêu «not configured to
       support act(...)», nhưng dòng 299 CỐ Ý đặt nó `false` cho các khối sau. Bản đầu bật mà
       không trả, nên từ khối G trở đi mọc nguyên một khối cảnh báo React giữa bảng phép —
       một cổng đang sạch bị làm bẩn bởi một cổng khác. Trả lại ở cuối khối. */
    const actCu = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const o = (id: string) => win.document.getElementById(id) as HTMLSelectElement | null;
    for (const [id, ten] of [['bulk-kho-hinh', 'khổ hình'], ['bulk-fps', 'fps'], ['bulk-bitrate', 'bitrate']] as const) {
      check(`J1 · hộp render có ô chọn ${ten} (#${id})`, o(id)?.tagName.toLowerCase() === 'select',
        `thấy <${o(id)?.tagName.toLowerCase() ?? 'không có'}>`);
      check(`J1-bis · nhãn <label for> trỏ đúng vào ô ${ten}`,
        win.document.querySelector(`label[for="${id}"]`) !== null, `không có label cho #${id}`);
    }
    check('J2 · mặc định cả ba ô là «như nguồn» (lô cũ không bị đổi argv)',
      o('bulk-kho-hinh')?.value === 'nguon' && o('bulk-fps')?.value === 'nguon' && o('bulk-bitrate')?.value === 'crf',
      `[${o('bulk-kho-hinh')?.value} · ${o('bulk-fps')?.value} · ${o('bulk-bitrate')?.value}]`);
    check('J2-bis · mỗi ô bày ra ≥ 5 mục (như nguồn + bốn nấc)',
      (o('bulk-kho-hinh')?.options.length ?? 0) >= 5 && (o('bulk-fps')?.options.length ?? 0) >= 5 &&
        (o('bulk-bitrate')?.options.length ?? 0) >= 5,
      'một ô chọn thiếu mục');

    const bam = async (id: string, v: string): Promise<boolean> => {
      const sel = o(id);
      if (!sel) return false;
      await act(async () => {
        sel.value = v;
        sel.dispatchEvent(new win.Event('change', { bubbles: true }));
      });
      return true;
    };
    const truoc = (win.document.body.textContent ?? '') as string;
    check('J3-tiền đề · CHƯA bấm thì chưa có câu cảnh báo ép nén lại (đối chứng âm)',
      !truoc.includes('cannot resize'), 'câu cảnh báo hiện ra khi chưa ai chọn gì');
    const daBam = await bam('bulk-kho-hinh', '1080');
    check('J3-tiền đề-2 · có ô để bấm', daBam, 'không có #bulk-kho-hinh — xem J1');
    check('J3 · bấm «1080p» ⇒ store.cutSettings.khoHinhRa = 1080 (ĐƯỜNG GHI)',
      useStore.getState().cutSettings.khoHinhRa === 1080,
      `store là ${JSON.stringify(useStore.getState().cutSettings.khoHinhRa)}`);
    check('J4 · và hộp NÓI RA rằng lô FAST COPY sẽ bị nén lại (không âm thầm)',
      ((win.document.body.textContent ?? '') as string).includes('cannot resize'),
      'không thấy câu cảnh báo nào — app đang lặng lẽ bỏ tốc độ đĩa');
    await bam('bulk-fps', '25');
    await bam('bulk-bitrate', '8');
    check('J5 · hai ô còn lại cũng ghi được vào store',
      useStore.getState().cutSettings.fpsRa === 25 && useStore.getState().cutSettings.bitrateRa === 8,
      `fps=${useStore.getState().cutSettings.fpsRa} bitrate=${useStore.getState().cutSettings.bitrateRa}`);
    check('J6 · dòng dưới ô bitrate in đúng cờ ARGV sẽ chạy (-b:v 8000k)',
      ((win.document.body.textContent ?? '') as string).includes('-b:v 8000k'),
      'không thấy «-b:v 8000k» — dòng hint không nghe theo ô chọn');
    /* Trả về mặc định để khối G dưới đây đo đúng cái nó vẫn đo. */
    await bam('bulk-kho-hinh', 'nguon');
    await bam('bulk-fps', 'nguon');
    await bam('bulk-bitrate', 'crf');
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = actCu;
  }

  /* ── K · TỜ DUYỆT + ẢNH BÌA (HM-FC-25) ───────────────────────────────────────── */
  console.log('\n═══ K · TỜ DUYỆT KHUNG + ẢNH BÌA — công tắc trong Nâng cao, mặc định tắt, cú bấm tới store');
  {
    const actCu = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const hopKiem = (): HTMLInputElement | null => {
      const nhan = [...(advanced()?.querySelectorAll('label') ?? [])].find((l: any) =>
        (l.textContent ?? '').includes('Contact sheet + cover image'),
      ) as any;
      return (nhan?.querySelector('input[type="checkbox"]') as HTMLInputElement | null) ?? null;
    };
    const CAU = 'Writes <name>_contact.jpg and <name>_poster.jpg';
    check('K1 · công tắc nằm TRONG khối Advanced (bản cài)', hopKiem() !== null, 'không thấy hàng «Contact sheet + cover image»');
    check('K2 · mặc định TẮT, và câu giá tiền chưa hiện (đối chứng âm)',
      hopKiem()?.checked === false && !((win.document.body.textContent ?? '') as string).includes(CAU),
      `checked=${hopKiem()?.checked}`);
    await act(async () => {
      hopKiem()?.click();
    });
    check('K3 · bấm ⇒ store.cutSettings.toDuyetAnhBia = true (ĐƯỜNG GHI)',
      useStore.getState().cutSettings.toDuyetAnhBia === true,
      `store là ${JSON.stringify(useStore.getState().cutSettings.toDuyetAnhBia)}`);
    check('K4 · và hộp NÓI RA tên hai file + cái giá (một lượt đọc thêm mỗi clip)',
      ((win.document.body.textContent ?? '') as string).includes(CAU) &&
        ((win.document.body.textContent ?? '') as string).includes('read once more'),
      'không thấy câu giải thích khi bật');
    await act(async () => {
      hopKiem()?.click();
    });
    check('K5 · bấm lần nữa ⇒ false, câu giải thích biến mất',
      useStore.getState().cutSettings.toDuyetAnhBia === false && !((win.document.body.textContent ?? '') as string).includes(CAU),
      `store là ${JSON.stringify(useStore.getState().cutSettings.toDuyetAnhBia)}`);
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = actCu;
  }

  /* ── L · B-ROLL DÀI QUÁ HẾT FILE (TAY-A24): MỘT dòng gọn + «Sửa» = «Cắt về hết file» ────────────
     Đối chứng âm trước: sân đo không có B-roll ⇒ không dòng nào. Rồi hai lớp: một quá file (file 3 s,
     lớp 5 s), một hợp lệ (file 10 s) ⇒ đúng MỘT dòng đếm 1. «Sửa» ⇒ lớp quá file về 3 s, lớp hợp lệ y
     nguyên, dòng biến mất. Lớp mép đọc đã sau hết file ⇒ còn báo nhưng KHÔNG có «Sửa» (không cắt được). */
  console.log('\n═══ L · B-ROLL DÀI QUÁ HẾT FILE (TAY-A24)');
  {
    const actCu = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const dong = () => hop.querySelectorAll('[data-canh-bao="brollDungHinh"]');
    const nutSua = () => hop.querySelector('[data-canh-bao-sua="brollDungHinh"]') as HTMLElement | null;
    check('L1 · không B-roll quá file ⇒ KHÔNG dòng cảnh báo (đối chứng âm)', dong().length === 0);
    const broll = (id: string, dai: number, fileDai: number, docTu = 0) =>
      ({ id, type: 'video', filePath: `/media/${id}.mov`, contentUrl: 'blob:x', startTime: 10, duration: dai,
        positionX: 50, positionY: 50, opacity: 1, sourceInSec: docTu, sourceDurationSec: fileDai }) as never;
    const lopCu = useStore.getState().overlays;
    await act(async () => {
      useStore.setState({ overlays: [...lopCu, broll('br-qua', 5, 3), broll('br-dung', 5, 10)] } as never);
    });
    await nhip();
    check('L2 · một lớp quá file + một lớp hợp lệ ⇒ ĐÚNG một dòng, đếm 1, có nút «Fix»',
      dong().length === 1 && /^1 B-roll/.test((dong()[0]?.textContent ?? '').trim()) && nutSua() !== null,
      `${dong().length} dòng · «${dong()[0]?.textContent ?? ''}»`);
    await act(async () => {
      nutSua()?.click();
    });
    await nhip();
    const lop = (id: string) => useStore.getState().overlays.find((o: { id: string }) => o.id === id) as { duration: number };
    check('L3 · «Fix» ⇒ lớp quá file cắt về đúng hết file (3 s), lớp hợp lệ y nguyên (5 s), dòng biến mất',
      Math.abs(lop('br-qua').duration - 3) < 1e-6 && lop('br-dung').duration === 5 && dong().length === 0,
      `br-qua ${lop('br-qua').duration} · br-dung ${lop('br-dung').duration} · ${dong().length} dòng`);
    await act(async () => {
      useStore.setState({ overlays: [...lopCu, broll('br-sau', 4, 3, 5)] } as never);
    });
    await nhip();
    check('L4 · mép đọc đã sau hết file ⇒ vẫn báo, KHÔNG có «Fix» (không có khung thật để giữ)',
      dong().length === 1 && nutSua() === null, `${dong().length} dòng · nút ${nutSua() ? 'có' : 'không'}`);
    /* L5 (fix2): lớp quá file nằm trên HÀNG KHOÁ — `updateOverlay` từ chối ở cửa store, nên «Fix» không được hứa. */
    const hangCu = useStore.getState().tracks;
    await act(async () => {
      useStore.setState({
        tracks: [...hangCu, { id: 'ov-khoa', kind: 'overlay', locked: true }],
        overlays: [...lopCu, { ...(broll('br-khoa', 5, 3) as object), trackId: 'ov-khoa' }],
      } as never);
    });
    await nhip();
    check('L5 · lớp quá file trên hàng KHOÁ ⇒ vẫn báo (đếm 1), KHÔNG có «Fix» (store sẽ từ chối)',
      dong().length === 1 && /^1 B-roll/.test((dong()[0]?.textContent ?? '').trim()) && nutSua() === null,
      `${dong().length} dòng · nút ${nutSua() ? 'có' : 'không'}`);
    await act(async () => {
      useStore.setState({ overlays: lopCu, tracks: hangCu } as never);
    });
    await nhip();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = actCu;
  }

  /* ── M · REEL GHÉP CÓ TIẾNG VÒM: lượt cuối ra stereo ⇒ CHẶN tới khi chọn hạ (lane FA → F2 26/09) ───────────
     Chuỗi tiếng KHÔNG đổi (luật audio). M1 đối chiếu `lyDoHaVomReel` với lượt cuối THẬT của `duToanNhomGop` (16 tổ
     hợp), M2 chứng lý do đúng (argv lượt cuối ra stereo 192k), M3–M7 trên DOM: câu CHẶN cạnh nút (`data-ly-do-chan`)
     có đối chứng âm: không reel ghép · chuẩn âm tắt · lô bật «Hạ về stereo» · nguồn stereo ⇒ không chặn. */
  console.log('\n═══ M · REEL GHÉP CÓ TIẾNG VÒM — lượt cuối ra stereo ⇒ CHẶN tới khi chọn hạ (F2)');
  {
    const actCu = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { lyDoHaVomReel } = await vite.ssrLoadModule('/src/cut/engine/ffmpegArgs.ts');
    const { duToanNhomGop } = await vite.ssrLoadModule('/src/cut/engine/nhomGop.ts');
    const kenh = (n: number) => ({ ...(probe(30, 0) as object), audio: { index: 1, codecType: 'audio', codecName: 'aac', channels: n } }) as never;
    const BED = [{ path: '/media/nhac.mp3', atSec: 0, lengthSec: 20, volume: 1 }];
    const lech: string[] = [];
    let argvVom: string[] | null = null;
    for (const n of [2, 6]) for (const coBed of [false, true]) for (const canAm of [false, true]) for (const ha of [false, true]) {
      const task = {
        id: 'g', outputName: 'REEL.mp4', start: 0, end: 20, mode: 'copy',
        pieces: [{ start: 0, end: 10, mode: 'copy', probe: kenh(n) }, { start: 20, end: 30, mode: 'copy', probe: kenh(n) }],
        ...(coBed ? { bedMix: BED } : {}),
      };
      const settings = { ...DEFAULT_RENDER_SETTINGS, chuanAmLuong: canAm, ...(ha ? { haStereo: true } : {}) };
      const kh = duToanNhomGop({ task, sourcePath: '/media/V.mov', probe: null, settings, stageDir: '/san', outputPath: '/ra/REEL.mp4', hwEncoder: null, sep: '/' });
      const ly = lyDoHaVomReel(task, null, settings);
      const mongDoi = n > 2 && !ha && kh.ngoTronCuoi !== null;
      if ((ly !== null) !== mongDoi || (ly !== null && (ly.nhac !== coBed || ly.canAm !== canAm))) lech.push(`${n}k·bed ${coBed}·chuẩn âm ${canAm}·hạ ${ha}`);
      if (n === 6 && coBed && canAm && !ha) argvVom = kh.argvTronNhac;
    }
    check('M1 · 16 tổ hợp (2/6 kênh × nhạc nền × chuẩn âm × hạ stereo): có lý do ⇔ nguồn vòm + lượt cuối THẬT của duToanNhomGop + lô chưa bật hạ',
      lech.length === 0, lech.join(' · '));
    const a = argvVom ?? [];
    check('M2 · câu nói ĐÚNG: argv lượt cuối của reel 5.1 kết `channel_layouts=stereo` + AAC 192k (chuỗi tiếng không đổi)',
      a.some((x) => x.includes('channel_layouts=stereo')) && a.join(' ').includes('-c:a aac -b:a 192k'), a.join(' '));
    const tatTieng = { id: 'g', outputName: 'R.mp4', start: 0, end: 20, mode: 'copy', bedMix: BED,
      pieces: [{ start: 0, end: 10, mode: 'copy', probe: kenh(6), addIns: { muteSource: true } }] };
    check('M2-bis · mảnh vòm đã tắt tiếng ⇒ không lý do (không có tiếng vòm nào bị hạ)',
      lyDoHaVomReel(tatTieng, null, DEFAULT_RENDER_SETTINGS) === null);

    const chu = () => (hop.querySelector('[data-ly-do-chan]')?.textContent ?? '').trim();
    const chanVom = () => chu().startsWith('Surround sound cannot be kept');
    check('M3 · cảnh dựng sẵn (không reel ghép) ⇒ KHÔNG chặn (đối chứng âm)', !chanVom(), `«${chu()}»`);
    const truoc = useStore.getState();
    const V = { path: '/media/V51.mov', name: 'V51.mov', sizeBytes: 10_000_000 };
    const datCanh = async (soKenh: number, caiDat: object) => {
      await act(async () => {
        useStore.setState({
          sources: [...truoc.sources, { id: 'S3', ref: V, probe: kenh(soKenh), url: 'asset://localhost/V51.mov' }],
          segments: [...truoc.segments,
            { ...clip('G1', 'REEL_A', 'S3', 10, 15), mergeGroupId: 'g-vom' },
            { ...clip('G2', 'REEL_B', 'S3', 40, 45), mergeGroupId: 'g-vom' }],
          cutSettings: { ...truoc.cutSettings, ...caiDat },
        } as never);
      });
      await nhip();
    };
    await datCanh(6, { chuanAmLuong: true });
    check('M4 · reel ghép nguồn 5.1 + chuẩn âm lượng BẬT ⇒ CHẶN, đếm 1 file, lý do «loudness-levelled», chỉ công tắc hạ stereo',
      /^Surround sound cannot be kept in 1 file\(s\): a merged reel is loudness-levelled\. Switch on "Downmix surround sound to stereo"/.test(chu()),
      `«${chu()}»`);
    await datCanh(6, { chuanAmLuong: false });
    check('M5 · chuẩn âm TẮT, không nhạc nền ⇒ không lượt cuối ⇒ KHÔNG chặn', !chanVom(), `«${chu()}»`);
    await datCanh(6, { chuanAmLuong: true, haStereo: true });
    check('M6 · lô đã bật «Hạ về stereo» ⇒ KHÔNG chặn (việc hạ đã tường minh)', !chanVom(), `«${chu()}»`);
    await datCanh(2, { chuanAmLuong: true });
    check('M7 · nguồn stereo ⇒ KHÔNG chặn', !chanVom(), `«${chu()}»`);
    await act(async () => {
      useStore.setState({ sources: truoc.sources, segments: truoc.segments, cutSettings: truoc.cutSettings } as never);
    });
    await nhip();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = actCu;
  }

  /* ── N · TIẾNG VÒM QUA FILTERGRAPH (F2 26/09): hiệu ứng tiếng gốc GIỮ bố cục; trộn / reel chuẩn hoá ⇒ CHẶN ────────
     N1 đối chiếu `lyDoHaVomXuLy` với argv THẬT: có lý do ⇔ nguồn vòm, lô chưa bật hạ, và argv kéo `[0:a]` về
     `channel_layouts=stereo` — clip lẻ qua `buildCutArgs`, reel qua mảnh của `duToanNhomGop`; clip vòm chỉ có hiệu ứng
     tiếng gốc (âm lượng · fade · khử ồn · tốc độ) ⇒ argv KHÔNG ghim stereo + AAC 512k + không lý do. N2–N6 trên DOM:
     câu CHẶN cạnh nút; tiếng B-roll bật mà CHƯA hỏi ffprobe vẫn được đếm (dự báo trước lượt dọn sân — F2 (a)). N7:
     `runBulkExport` từ chối CÙNG lô trước mọi sân tạm (đối chứng: bật hạ ⇒ lời từ chối ấy không còn). */
  console.log('\n═══ N · TIẾNG VÒM QUA FILTERGRAPH — hiệu ứng tiếng gốc giữ bố cục; trộn / reel chuẩn hoá ⇒ CHẶN (F2)');
  {
    const actCu = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { lyDoHaVomXuLy, buildCutArgs } = await vite.ssrLoadModule('/src/cut/engine/ffmpegArgs.ts');
    const { duToanNhomGop } = await vite.ssrLoadModule('/src/cut/engine/nhomGop.ts');
    const kenh = (n: number) => ({ ...(probe(30, 0) as object), audio: { index: 1, codecType: 'audio', codecName: 'aac', channels: n } }) as never;
    /** argv kéo tiếng GỐC về stereo: có nhánh `[0:a]` và đồ thị ghim `channel_layouts=stereo`. */
    const haVom = (argv: string[]) => argv.join(' ').includes('[0:a]') && argv.join(' ').includes('channel_layouts=stereo');
    const NHAC = { path: '/media/nhac.mp3', startSec: 0, endSec: 5, volume: 1 };
    const BROLL = { path: '/media/br.mov', startSec: 0, endSec: 5, positionX: 50, positionY: 50, opacity: 1, tieng: 0.5, coTieng: true };
    const HIEU_UNG: Record<string, object | undefined> = {
      tron: undefined, amLuong: { volume: 0.8 }, fade: { fadeInSec: 1 }, khuOn: { khuOn: 'nhe' },
      tocDo: { tocDo: { rate: 2, giuCaoDo: true } }, nhac: { music: [NHAC] }, tiengBroll: { videos: [BROLL] },
      tatTieng: { muteSource: true }, tatTiengCoNhac: { muteSource: true, music: [NHAC] },
    };
    const GIU = ['amLuong', 'fade', 'khuOn', 'tocDo'];
    const lech: string[] = [];
    const S = (ha: boolean) => ({ ...DEFAULT_RENDER_SETTINGS, encoder: 'h264', ...(ha ? { haStereo: true } : {}) });
    let soCaCo = 0;
    let soCaGiu = 0;
    for (const n of [2, 6]) for (const ha of [false, true]) for (const [ten, addIns] of Object.entries(HIEU_UNG)) {
      const argv = buildCutArgs({ inputPath: '/media/V.mov', outputPath: '/ra/c.mp4', start: 10, end: 15, mode: 'precise',
        settings: S(ha), probe: kenh(n), addIns: addIns ?? null, hwEncoder: null });
      const ly = lyDoHaVomXuLy({ addIns }, kenh(n), S(ha));
      const mongDoi = n > 2 && !ha && haVom(argv);
      if (mongDoi) soCaCo += 1;
      if ((ly?.tron ?? false) !== mongDoi || (ly?.chuanHoa ?? false)) lech.push(`clip ${n}k·${ten}·hạ ${ha}`);
      /* Vế GIỮ: vòm + hiệu ứng tiếng gốc + chưa bật hạ ⇒ graph không ghim stereo, bitrate 5.1. */
      if (n === 6 && !ha && GIU.includes(ten)) {
        soCaGiu += 1;
        if (haVom(argv) || !argv.join(' ').includes('-c:a aac -b:a 512k')) lech.push(`clip giữ ${ten}: ${argv.join(' ')}`);
      }
    }
    /* Reel: có lý do ⇔ vòm + chưa hạ + một mảnh argv kéo `[0:a]` về stereo. `caHaiHieuUng` (một nguồn, mọi mảnh cùng
       hạng «chuan», không chuyển cảnh) KHÔNG chuẩn hoá ⇒ mỗi mảnh giữ 5.1 ⇒ không lý do. */
    const MANH: Record<string, (n: number) => object[]> = {
      motNguonTron: (n) => [{ start: 0, end: 5, mode: 'copy', probe: kenh(n) }, { start: 20, end: 25, mode: 'copy', probe: kenh(n) }],
      haiNguon: (n) => [{ start: 0, end: 5, mode: 'copy', probe: kenh(n) }, { start: 20, end: 25, mode: 'copy', probe: kenh(n), inputPath: '/media/W.mov' }],
      chuyenCanh: (n) => [{ start: 0, end: 5, mode: 'copy', probe: kenh(n), chuyenCanhRa: { kieu: 'fade', giay: 0.5 } }, { start: 20, end: 25, mode: 'copy', probe: kenh(n) }],
      lechHieuUng: (n) => [{ start: 0, end: 5, mode: 'copy', probe: kenh(n), addIns: { volume: 0.8 } }, { start: 20, end: 25, mode: 'copy', probe: kenh(n) }],
      caHaiHieuUng: (n) => [{ start: 0, end: 5, mode: 'copy', probe: kenh(n), addIns: { volume: 0.8 } }, { start: 20, end: 25, mode: 'copy', probe: kenh(n), addIns: { fadeInSec: 1 } }],
      haiNguonMotTat: (n) => [{ start: 0, end: 5, mode: 'copy', probe: kenh(n), addIns: { muteSource: true } }, { start: 20, end: 25, mode: 'copy', probe: kenh(n), inputPath: '/media/W.mov' }],
      motManhNhac: (n) => [{ start: 0, end: 5, mode: 'copy', probe: kenh(n), addIns: { music: [NHAC] } }, { start: 20, end: 25, mode: 'copy', probe: kenh(n), addIns: { volume: 0.8 } }],
    };
    let reelGiu = false;
    for (const n of [2, 6]) for (const ha of [false, true]) for (const [ten, pieces] of Object.entries(MANH)) {
      const task = { id: 'g', outputName: 'REEL.mp4', start: 0, end: 10, mode: 'copy', pieces: pieces(n) };
      const kh = duToanNhomGop({ task, sourcePath: '/media/V.mov', probe: null, settings: S(ha), stageDir: '/san', outputPath: '/ra/REEL.mp4', hwEncoder: null, sep: '/' });
      const ly = lyDoHaVomXuLy(task, null, S(ha));
      const mongDoi = n > 2 && !ha && kh.manh.some((m: { args: string[] }) => haVom(m.args));
      if (mongDoi) soCaCo += 1;
      if ((ly !== null) !== mongDoi) lech.push(`reel ${n}k·${ten}·hạ ${ha}: ${JSON.stringify(ly)} ≠ ${mongDoi}`);
      if (n === 6 && !ha && ten === 'caHaiHieuUng') reelGiu = ly === null && kh.manh.every((m: { args: string[] }) => m.args.join(' ').includes('-b:a 512k'));
    }
    check(`N1 · clip lẻ 9 hiệu ứng + reel 7 hình dạng × 2/6 kênh × hạ stereo: lý do ⇔ argv THẬT kéo tiếng vòm về stereo (${soCaCo} ca chặn, ${soCaGiu} ca clip giữ 512k)`,
      lech.length === 0 && soCaCo === 7 && soCaGiu === 4, lech.join(' · '));
    check('N1-bis · reel một nguồn, mọi mảnh có hiệu ứng tiếng gốc ⇒ không chuẩn hoá, mỗi mảnh giữ 5.1 (512k), không chặn', reelGiu);

    const chu = () => (hop.querySelector('[data-ly-do-chan]')?.textContent ?? '').trim();
    const chanVom = () => chu().startsWith('Surround sound cannot be kept');
    const truoc = useStore.getState();
    const V = { path: '/media/V51.mov', name: 'V51.mov', sizeBytes: 10_000_000 };
    const W = { path: '/media/W51.mov', name: 'W51.mov', sizeBytes: 10_000_000 };
    const datCanh = async (segments: object[], caiDat: object = {}, overlays: object[] = []) => {
      await act(async () => {
        useStore.setState({
          sources: [...truoc.sources, { id: 'S3', ref: V, probe: kenh(6), url: 'asset://localhost/V51.mov' },
            { id: 'S4', ref: W, probe: kenh(6), url: 'asset://localhost/W51.mov' }],
          segments: [...truoc.segments, ...segments],
          overlays: [...truoc.overlays, ...overlays],
          cutSettings: { ...truoc.cutSettings, ...caiDat },
        } as never);
      });
      await nhip();
    };
    check('N2-0 · cảnh dựng sẵn (nguồn stereo) ⇒ KHÔNG chặn', !chanVom(), `«${chu()}»`);
    await datCanh([clip('X1', 'VOM_TRON', 'S3', 10, 15)]);
    check('N2 · clip 5.1 KHÔNG hiệu ứng tiếng ⇒ KHÔNG chặn (tiếng đi thẳng, giữ 6 kênh)', !chanVom(), `«${chu()}»`);
    await datCanh([{ ...clip('X1', 'VOM_AM', 'S3', 10, 15), amLuong: 0.8 }]);
    check('N3 · clip 5.1 âm lượng 0,8 ⇒ KHÔNG chặn (giữ bố cục — không suy ý hạ kênh từ việc thêm hiệu ứng)', !chanVom(), `«${chu()}»`);
    const brBat = { id: 'br-tieng', type: 'video', filePath: '/media/br-tieng.mov', contentUrl: 'blob:x', startTime: 10, duration: 5,
      positionX: 50, positionY: 50, opacity: 1, tiengBroll: 0.5 };
    const clipBr = { ...clip('X1', 'VOM_BR', 'S3', 10, 15), overlayIds: ['br-tieng'] };
    await datCanh([clipBr], {}, [brBat]);
    check('N4 · clip 5.1 + B-roll BẬT tiếng, CHƯA hỏi ffprobe ⇒ CHẶN ngay từ dự báo, lý do «music or B-roll sound is mixed in»',
      /^Surround sound cannot be kept in 1 file\(s\): music or B-roll sound is mixed in\./.test(chu()), `«${chu()}»`);
    await datCanh([clipBr], {}, [{ ...brBat, tiengBroll: undefined }]);
    check('N4-bis · cùng B-roll nhưng TẮT tiếng ⇒ KHÔNG chặn (đối chứng âm)', !chanVom(), `«${chu()}»`);
    await datCanh([{ ...clip('X1', 'REEL_V', 'S3', 10, 15), mergeGroupId: 'g-hai' }, { ...clip('X2', 'REEL_W', 'S4', 10, 15), mergeGroupId: 'g-hai' }]);
    check('N5 · reel ghép hai nguồn 5.1, không hiệu ứng ⇒ CHẶN, lý do «even out the sound of their pieces»',
      chanVom() && chu().includes('merged reels even out the sound of their pieces') && !chu().includes('B-roll sound is mixed'), `«${chu()}»`);
    await datCanh([clipBr], { haStereo: true }, [brBat]);
    check('N6 · lô đã bật «Hạ về stereo» ⇒ KHÔNG chặn (việc hạ đã tường minh)', !chanVom(), `«${chu()}»`);

    /* N7 · CỬA CUỐI Ở SERVICE: CÙNG lô ấy qua `runBulkExport` bị từ chối TRƯỚC mọi sân tạm; bật hạ ⇒ lời từ chối ấy
       không còn (lô đi tiếp và có thể vấp chỗ khác của jsdom — chỉ canh rằng không phải lời tiếng vòm). */
    const { runBulkExport } = await vite.ssrLoadModule('/src/cut/services/mediaExportService.ts');
    const loiLo = async (ha: boolean): Promise<string> => {
      const huy = new AbortController();
      huy.abort();
      try {
        await runBulkExport({
          source: V, segments: [clipBr], probe: kenh(6), sources: [{ id: 'S3', ref: V, probe: kenh(6) }],
          settings: { ...useStore.getState().cutSettings, outputDir: '/tmp/clips', haStereo: ha ? true : undefined },
          addIns: { overlays: [brBat], musicTracks: [] }, signal: huy.signal,
        } as never);
        return '';
      } catch (e) {
        return String((e as Error)?.message ?? e);
      }
    };
    const loiChua = await loiLo(false);
    const loiHa = await loiLo(true);
    check('N7 · runBulkExport từ chối lô (5.1 + tiếng B-roll chưa hỏi) bằng lời chỉ «Downmix surround sound to stereo»; bật hạ ⇒ không còn lời ấy',
      /^Surround sound cannot be kept in .*Downmix surround sound to stereo/.test(loiChua) && !/Surround sound cannot be kept/.test(loiHa),
      `chưa: «${loiChua.slice(0, 160)}» · hạ: «${loiHa.slice(0, 160)}»`);
    await act(async () => {
      useStore.setState({ sources: truoc.sources, segments: truoc.segments, overlays: truoc.overlays, cutSettings: truoc.cutSettings } as never);
    });
    await nhip();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = actCu;
  }

  /* ── G · KHÔNG RÒ blob: URL ──────────────────────────────────────────────────────────── */
  console.log('\n═══ G · Ô ẢNH CỦA HỘP RENDER KHÔNG RÒ (cùng luật check:cut:thumbnail)');
  root.unmount();
  host.remove();
  thumbs.clearThumbs();
  await nhip();
  check(
    'G1 · đóng hộp + dọn cache ⇒ mọi blob: URL đã được thu hồi (tạo == nhả)',
    so.daTao() > 0 && so.daTao() === so.daNha() && so.conSong() === 0,
    `tạo ${so.daTao()} · nhả ${so.daNha()} · còn sống ${so.conSong()}`,
  );

  await vite.close();
  dom.window.close();
  console.log(`\n${hong.length === 0 ? '✓' : '✗'} ${dem - hong.length} phép xanh, ${hong.length} phép đỏ`);
  if (hong.length > 0) console.log(`  đỏ: ${hong.join(' · ')}`);
  process.exit(hong.length === 0 ? 0 : 1);
}

void main();
