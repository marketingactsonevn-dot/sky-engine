/**
 * GATE VỎ WORKSPACE MINIMAX — `npm run check:minimax:ui-shell`.
 *
 *   node scripts/retouch/run-vite.mjs scripts/minimax/verify-ui-shell.ts
 *
 * Đo trên CHÍNH <App> đã mount trong jsdom (khuôn check:uxui — «chữ có trong mã» ≠ «người dùng
 * thấy được»), không mount lẻ từng component. Seven check groups:
 *
 *   1. THỨ TỰ WORKSPACE — toggle header phải là `Fast Cut | Retouch | Download | MiniMax`,
 *      MiniMax stands FOURTH (a hard product rule, not a preference).
 *   2. MOUNT SẠCH — vào MiniMax không một console.error nào; wordmark MINIMAX::ENGINE + cột
 *      Create + preview + tab phụ cùng có mặt.
 *   3. MOCK STATES HIỆN ĐỦ — 6 trạng thái sân khấu preview (Empty · Generating · Preview frame ·
 *      Completed · Error · Cancelled, kể cả cú bấm Huỷ đổi lời NGAY), 7 trạng thái thẻ model,
 *      History/Library có dữ liệu mẫu, Settings/MemoryStatus đứng đúng chỗ.
 *   4. NO «498» — the DOM never offers to download the whole 498 GB repo (strictly forbidden).
 *   5. ONE IPC DOOR / NO MODEL URL — scans src/minimax: invoke(/@tauri-apps may appear ONLY in host.ts
 *      (the one IPC door — its command whitelist is checked in ui-core); no fetch/XHR/WebSocket and no
 *      http URL in any TS file; and no RUNTIME fetch during the gate may touch huggingface/a model host.
 *   6. MOCK KHÔNG SỐNG ĐƯỢC Ở PRODUCTION — cửa duy nhất là `armMockFromLocation` (chỉ
 *      MiniMaxWorkspace gọi), khoá bằng `import.meta.env.DEV`; không có `?mmDemo=` hợp lệ thì
 *      mount là no-op tuyệt đối.
 *   7. BA WORKSPACE CŨ VẪN MOUNT — đổi qua Cut/Download/Retouch sau khi đã ghé MiniMax, mỗi màn
 *      còn nguyên lời chỉ đường của nó, không console.error.
 *   9. CONTROL CENTER THEO WORKSPACE (28/08, điểm 1 của 12 điểm sửa; số 8 là của mũi HEADER
 *      chạy song song — hai mũi đánh số riêng để không giẫm dòng nhau) — mở drawer ở CẢ BỐN
 *      workspace và soi đúng cây drawer: Retouch không mất mục nào, Cut/Download chỉ còn thẻ của
 *      chính mình + mục chung, MiniMax thấy trọn tab Models + tab Settings cũ (và thân MiniMax
 *      KHÔNG còn bản sao thứ hai của hai panel ấy — nhóm 2 canh).
 *
 * MỖI MÁY QUÉT CÓ ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): tiêm một nút «498 GB» giả và một đoạn nguồn
 * có `invoke(`/URL model — máy quét không sủa là gate câm, nguy hơn gate đỏ.
 *
 * Cuối lượt in đúng các dòng PASS mà 00_READ_FIRST đòi cho checkpoint UI review.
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
g.URL.createObjectURL = () => 'blob:minimax-shell';
g.URL.revokeObjectURL = () => {};

/* Engine giả «đứng yên» + SỔ GHI MỌI URL đã fetch: gate này còn phải chứng minh không một
   request runtime nào chạm host model (nhóm 5) — nên fetch không chỉ trả rỗng mà còn ghi sổ. */
const fetchedUrls: string[] = [];
g.fetch = async (url: string) => {
  fetchedUrls.push(String(url));
  return {
    ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
    blob: async () => ({ size: 0, type: 'image/jpeg' }),
    json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
    text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null, url: String(url),
  };
};
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

/* ── MÁY QUÉT NGUỒN — hàm thuần để gate và đối chứng âm dùng CHUNG một thân ────────────────── */

/** Patterns banned in src/minimax. The first two IPC patterns are EXEMPT for exactly one file,
    `host.ts` (the one invoke door — verify-ui-core checks its command whitelist); network/model URLs
    are banned EVEN in host.ts — URLs live in the manifest + Rust, never in TS. */
const MAU_CAM: ReadonlyArray<[RegExp, string]> = [
  [/\binvoke\s*\(/, 'invoke('],
  [/@tauri-apps/, '@tauri-apps'],
  [/\bfetch\s*\(/, 'fetch('],
  [/XMLHttpRequest/, 'XMLHttpRequest'],
  [/new\s+WebSocket/, 'WebSocket'],
  [/https?:\/\//, 'URL http(s)'],
  [/huggingface|hf\.co/i, 'host model'],
];

/** Hai mẫu được miễn cho host.ts — phần mạng/URL vẫn quét đủ. */
const MIEN_CHO_HOST = new Set(['invoke(', '@tauri-apps']);

function quetNguon(noiDung: string, ten: string, laHostTs = false): string[] {
  const loi: string[] = [];
  for (const [mau, nhan] of MAU_CAM) {
    if (laHostTs && MIEN_CHO_HOST.has(nhan)) continue;
    if (mau.test(noiDung)) loi.push(`${ten}: ${nhan}`);
  }
  return loi;
}

export async function main() {
  /* `existsSync` thêm 28/08 (mũi LOGO) — canh bản gốc Đại ca gửi còn nằm trong repo. */
  const { existsSync, readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');

  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useStore: useHostStore } = await import('../../src/store/useStore');
  const { App } = await import('../../src/App');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const { useStore: useMiniMax } = await import('../../src/minimax/store/useStore');
  const { applyMockScenario, mockScenarioFromLocation } = await import('../../src/minimax/services/mockAdapter');
  const t = (s: string) => translate(getLang(), s);

  /* SỔ CONSOLE.ERROR — «mount không console error» phải đo được. Lọc hai loại ồn không phải lỗi
     của app: cảnh báo act() của môi trường test, và «Not implemented» của jsdom. */
  const loiConsole: string[] = [];
  const errGoc = console.error;
  console.error = (...args: unknown[]) => {
    const dong = args.map(String).join(' ');
    if (!/not wrapped in act|Not implemented|testing environment/i.test(dong)) loiConsole.push(dong);
    errGoc(...args);
  };
  const rutLoiConsole = () => loiConsole.splice(0, loiConsole.length);

  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(App)); });
  const st = () => useHostStore.getState() as any;
  const mm = () => useMiniMax.getState();
  const nutTheoChu = (chu: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) => (b.textContent ?? '').trim() === chu);

  /* ── 1 · THỨ TỰ WORKSPACE ────────────────────────────────────────────────────────────────── */
  console.log('1 · toggle header: Fast Cut | Retouch | Download | MiniMax');
  {
    const toggle = host.querySelector(`[aria-label="${t('Workspace')}"]`);
    check('toggle workspace có mặt trên header', !!toggle);
    const nhan = toggle ? [...toggle.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim()) : [];
    check(
      'BỐN segment, đúng thứ tự — MiniMax đứng thứ tư sau Download',
      nhan.join(' | ') === 'Fast Cut | Retouch | Download | MiniMax',
      nhan.join(' | '),
    );
  }

  /* ── 2 · MOUNT MINIMAX SẠCH ──────────────────────────────────────────────────────────────── */
  console.log('2 · vào MiniMax: wordmark + hai cột + không console.error');
  {
    rutLoiConsole();
    st().setWorkspace('minimax');
    await act(async () => {});
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const loi = rutLoiConsole();
    check('mount MiniMax không một console.error nào', loi.length === 0, loi.slice(0, 2).join(' · '));
    const text = host.textContent ?? '';
    check('wordmark MINIMAX::ENGINE trên header', text.includes('MINIMAX::ENGINE'));
    check('cột trái của mũi TRÁI sống (nút GENERATE có mặt)',
      text.includes(t('Generate')) || text.includes(t('Generating…')));
    check('sân khấu preview có mặt (tiêu đề Preview)', text.includes(t('Preview')));
    check('dải RAM + Release Memory đứng thường trực', text.includes(t('Release Memory')));
    /* KỲ VỌNG ĐỔI HAI LẦN, CÙNG MỘT PHÉP — «bốn tab phụ giữa thân» của bản đầu:
         · điểm 9 đưa History + Library xuống DẢI ĐÁY (phép ngay dưới canh);
         · điểm 1 đưa Models + Settings về CONTROL CENTER (nhóm 9d canh trọn ruột hai panel).
       Nên thân KHÔNG CÒN tab phụ nào. Phép này đổi chiều: nó canh hai panel đã THẬT SỰ RỜI thân
       — đo bằng ruột riêng của chúng («Core Video Pack» của Models, «MODEL LOCATION» của
       Settings) chứ không bằng chữ trên nút, vì «Settings» còn là tooltip bánh răng trên header.
       Chỉ đọc chữ nút thì xoá panel mà quên xoá nút vẫn xanh.
       KHÔNG dùng «Core Video Pack» làm dấu: chuỗi ấy còn nằm trong câu cảnh báo thiếu gói của
       `GenerateControls` ở cột Create — dấu phải là thứ CHỈ ModelPanel mới in ra. */
    check('thân KHÔNG còn tab phụ Models/Settings (đã về Control Center — điểm 1)',
      !text.includes('~144 GB') && !text.includes(t('MODEL LOCATION')));
    check('… và cũng không còn thanh chọn tab phụ nào giữa thân',
      !host.querySelector(`[aria-label="${t('Secondary panels')}"]`));
    check('History · Library đã xuống DẢI ĐÁY, còn nguyên chữ + có nút mở rộng',
      text.includes(t('History')) && text.includes(t('Library'))
      && !!host.querySelector('[data-minimax-footer]')
      && !!host.querySelector('[data-minimax-footer-expand]'));
  }

  /* ── 3 · MOCK STATES — sân khấu preview 6 trạng thái ─────────────────────────────────────── */
  console.log('3 · preview: Empty · Generating · Preview frame · Cancel tức thì · Cancelled · Error · Completed');
  {
    applyMockScenario('idle');
    await act(async () => {});
    let text = host.textContent ?? '';
    /* MŨI LAYOUT 28/08 (điểm 8): cụm Create đã sang PHẢI, nên câu chỉ đường đổi «left» → «right».
       Đổi kỳ vọng, KHÔNG bỏ phép: một màn rỗng chỉ sai hướng còn tệ hơn màn rỗng không chỉ gì. */
    check('Empty có lời chỉ đường (trỏ ĐÚNG sang cột phải), không khung trắng',
      text.includes(t('No video yet'))
      && text.includes(t('Pick a mode on the right, describe the video, then press Generate — the result plays here.')));

    applyMockScenario('generating');
    await act(async () => {});
    text = host.textContent ?? '';
    /* ĐỔI KỲ VỌNG 28/08 (mũi MM-UI, vấn đề 7), KHÔNG XOÁ PHÉP — câu hỏi vẫn y nguyên: «mã pha
       của engine có thành chữ người không». Cái đổi là CHỮ NGƯỜI ẤY LÀ GÌ. «Đang khử nhiễu»
       vẫn là từ của đường ống khuếch tán, đúng thứ Đại ca chỉ mặt trên bản cài thật; bảng dịch
       nay nói việc đang xảy ra VỚI VIDEO. Thêm một vế: giữa khung KHÔNG được mang chính chuỗi
       engine (`denoise`) — đó mới là điều phép này đáng canh, và bản cũ không canh. */
    check('Generating: mã pha `denoise` thành chữ người + %, và chuỗi engine không lọt ra màn hình',
      text.includes(t('Drawing the picture…')) && text.includes('40%') && !text.includes('denoise'));
    const coCancel = nutTheoChu(t('Cancel'));
    check('Generating: nút Cancel đứng dưới thanh tiến độ', coCancel.length === 1, `${coCancel.length} nút`);

    mm().setPreviewPath('/tmp/sky-h3-preview/demo-0007.jpg');
    await act(async () => {});
    check('Preview frame: có ảnh mốc khi bridge nhả frame',
      !!host.querySelector(`img[alt="${t('Preview frame of the video being generated')}"]`));

    /* Cancel must respond WITHIN THE CLICK (cancelling is a state of its own). */
    await act(async () => { coCancel[0]?.click(); });
    text = host.textContent ?? '';
    check('bấm Huỷ → «ĐANG HUỶ…» ngay, kèm câu nói thật về output dở',
      text.includes(t('Cancelling…'))
      && text.includes(t('Waiting for the engine to stop — the half-made output will be removed.')));

    applyMockScenario('cancelled');
    await act(async () => {});
    text = host.textContent ?? '';
    check('Cancelled: nói rõ đã dọn output dở + nút làm lại', text.includes(t('Cancelled'))
      && text.includes(t('This run was stopped and its half-made output removed. Nothing was saved.')));

    applyMockScenario('error');
    await act(async () => {});
    text = host.textContent ?? '';
    check('Error: câu tiếng người, không in mã thô làm UI chính',
      text.includes(t('The engine could not finish this video. Nothing was saved.'))
      && !text.includes('GENERATE_FAILED'));

    applyMockScenario('completed');
    await act(async () => {});
    text = host.textContent ?? '';
    const moFile = nutTheoChu(t('Open file'))[0];
    check('Completed: Video ready + đường dẫn output', text.includes(t('Video ready'))
      && text.includes('/Users/demo/Movies/SKY Engine/MiniMax/demo-out.mp4'));
    check('Completed: hành động output có mặt và MỜ có lý do (chưa có file thật)',
      !!moFile && moFile.disabled && (moFile.title ?? '').length > 0);
    /* HM-AI-01 — hai nút PHỤ mới trên sân khấu đã xong: ngoài vỏ Tauri chúng MỜ kèm lý do thật
       (cùng lệ «Open file»), không biến mất; và không nút nào trong số đó là primary. */
    const moCut = host.querySelector<HTMLButtonElement>('[data-minimax-open-fastcut]');
    const tiep = host.querySelector<HTMLButtonElement>('[data-minimax-continue-scene]');
    check('Completed: «Mở trong Fast Cut» (icon, có tên đọc được) + «Tiếp cảnh» có mặt, MỜ có lý do ngoài desktop',
      !!moCut && moCut.disabled && (moCut.title ?? '').length > 0 && moCut.getAttribute('aria-label') === t('Open in Fast Cut')
        && !!tiep && tiep.disabled && (tiep.title ?? '').length > 0 && (tiep.textContent ?? '').includes(t('Continue scene')));
  }

  /* ── 3b · MOCK STATES — thẻ model 7 trạng thái, History/Library/Settings ─────────────────── */
  console.log('3b · Models 7 trạng thái · History/Library mẫu · Settings placeholder');
  {
    /* ĐƯỜNG ĐI TỚI ĐỔI 28/08 (điểm 1), ĐÒI HỎI THÌ KHÔNG: hai panel Models/Settings đã rời thân
       về Control Center, nên nhóm phép này mở drawer TRƯỚC rồi soi y như cũ. Bảy trạng thái thẻ
       model, hai gói, cấm chữ «498» — không phép nào bị bỏ, chỉ đổi chỗ đứng của người soi. */
    st().setControlCenterOpen(true);
    await act(async () => {});
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    applyMockScenario('modelMissing');
    await act(async () => {});
    let text = host.textContent ?? '';
    check('hai thẻ gói đúng tên + cỡ ~144 GB', text.includes(t('Core Video Pack')) && text.includes('FL2VA')
      && text.includes(t('Reference Pack')) && text.includes('Ref2VA')
      && text.split('~144 GB').length - 1 === 2);

    const trangThai: Array<[string, string]> = [
      /* Shared ModelCard vocabulary: UPPERCASE chip, «Not installed» shown as MISSING. */
      ['notInstalled', 'Missing'], ['checking', 'Checking…'], ['downloading', 'Downloading'],
      ['paused', 'Paused'], ['verifying', 'Verifying…'], ['ready', 'Installed'], ['error', 'Error'],
    ];
    const thieu: string[] = [];
    for (const [state, nhan] of trangThai) {
      mm().setPackageState('fl2va', state as never);
      await act(async () => {});
      if (!(host.textContent ?? '').includes(t(nhan))) thieu.push(state);
    }
    check('thẻ FL2VA đi đủ 7 trạng thái, mỗi trạng thái có chip nói tên', thieu.length === 0, thieu.join(', '));

    mm().setPackageState('fl2va', 'downloading');
    await act(async () => {});
    text = host.textContent ?? '';
    check('downloading có Pause/Cancel; notInstalled có nút Tải về primary',
      nutTheoChu(t('Pause')).length === 1 && nutTheoChu(t('Download')).length >= 1);

    /* KHÔNG BAO GIỜ «498» — và đối chứng âm: máy quét phải bắt được nút giả vừa tiêm. */
    const quet498 = () => (host.textContent ?? '').includes('498');
    check('không một chữ «498» nào trên DOM MiniMax', !quet498());
    const gia = win.document.createElement('button');
    gia.textContent = 'Download 498 GB';
    host.appendChild(gia);
    check('đối chứng âm: máy quét bắt nút «498 GB» vừa tiêm', quet498());
    gia.remove();

    /* History/Library từ dữ liệu mẫu deterministic của mockAdapter.
       MŨI LAYOUT 28/08 (điểm 9): hai bảng này KHÔNG còn là tab phụ giữa thân — chúng sống ở DẢI
       ĐÁY (thẻ nhỏ) và trong NGĂN MỞ RỘNG (bảng/lưới đầy đủ). Nên phép cũ giữ nguyên đòi hỏi,
       chỉ đổi ĐƯỜNG ĐI TỚI: chọn nấc ở dải rồi bấm nút mũi tên mở ngăn. */
    /* ĐÓNG drawer trước khi soi dải đáy: nó là mặt CỦA WORKSPACE, người dùng thật không thể vừa
       mở Control Center vừa bấm nấc History — soi ở trạng thái không có thật là soi hộ mã. */
    st().setControlCenterOpen(false);
    await act(async () => {});

    applyMockScenario('historyLibrary');
    await act(async () => {});
    const nutMoRong = () => host.querySelector<HTMLButtonElement>('[data-minimax-footer-expand]');
    const dongNgan = () =>
      act(async () => {
        host.querySelector<HTMLButtonElement>('[data-minimax-drawer-close]')?.click();
      });

    const tabHistory = nutTheoChu(t('History'))[0];
    await act(async () => { tabHistory?.click(); });
    text = host.textContent ?? '';
    check('dải đáy · History: thẻ nhỏ hiện prompt của lượt chạy mẫu',
      text.includes('Golden hour drone shot over a rice terrace, mist rolling in'));
    await act(async () => { nutMoRong()?.click(); });
    text = host.textContent ?? '';
    /* ĐỔI KỲ VỌNG 28/08 (mũi MM-UI, vấn đề 8), KHÔNG XOÁ PHÉP: bảng 9 cột chiếm TRỌN bề ngang
       ngăn (đo được 1440×41 mỗi hàng, 0 thumbnail) đã thành lưới thumbnail. Tám cột ấy KHÔNG bị
       vứt — chúng chuyển vào `title` của thẻ, nên phép giữ nguyên danh sách phải-có, chỉ đổi
       chỗ tra: từ `textContent` sang gom `title` của các thẻ. */
    const tipThe = [...host.querySelectorAll('[data-minimax-library-card] button')]
      .map((b) => b.getAttribute('title') ?? '').join(' ¦ ');
    check('ngăn mở rộng · History: đủ tám cột cũ, nay trong tooltip thẻ (mode·quality·size·length·seed·created·status)',
      [t('Text to Video'), t('Balanced'), '1344×768', '10.1s', t('SEED'), t('Completed')]
        .every((x) => tipThe.toLowerCase().includes(x.toLowerCase()))
      && text.includes('Golden hour drone shot over a rice terrace, mist rolling in'),
      tipThe.slice(0, 160));
    check('ngăn mở rộng · History: hàng mẫu hiện prompt + seed + kích thước thật',
      text.includes('Golden hour drone shot over a rice terrace, mist rolling in')
      && text.includes('1344×768') && text.includes('10.1s'));
    await dongNgan();

    const tabLibrary = nutTheoChu(t('Library'))[0];
    await act(async () => { tabLibrary?.click(); });
    text = host.textContent ?? '';
    check('dải đáy · Library: thẻ nhỏ hiện tên file + thời lượng',
      text.includes('terrace-243f.mp4') && text.includes('10.1s'));
    await act(async () => { nutMoRong()?.click(); });
    text = host.textContent ?? '';
    /* ĐỔI KỲ VỌNG 28/08 (mũi MM-UI, vấn đề 8): bốn hành động nay là `IconButton` trong khay
       hover — có TÊN KHẢ TRUY CẬP, không có nhãn chữ. Đó chính là thứ dọn được cú tràn 89px đo
       được ở bản cũ (clientWidth 232 / scrollWidth 321). Phép giữ nguyên câu hỏi «thẻ có tên
       file + hành động», đổi cách tra sang `aria-label`. */
    /* ĐỔI KỲ VỌNG 26/09: «Thư mục» dời vào menu «…» (cùng «Tiếp cảnh» — thẻ 160 px chỉ chứa năm
       nút). Phép giữ câu hỏi «đủ hành động, gọi được bằng tên»: ba nút trên khay + nút «…». */
    check('ngăn mở rộng · Library: thẻ mẫu có tên file + đủ hành động trên khay (nút biểu tượng có tên khả truy cập)',
      text.includes('terrace-243f.mp4')
      && [t('Use again'), t('Open'), t('More actions'), t('Delete')].every((nhan) =>
        host.querySelector(`[data-minimax-library-card] [aria-label="${nhan}"]`) !== null));
    await dongNgan();

    /* Panel Settings cũ nay là nửa dưới của mục MiniMax trong Control Center (điểm 1) — mở
       drawer thay cho cú bấm tab. Đòi hỏi giữ nguyên từng chữ. */
    st().setControlCenterOpen(true);
    await act(async () => {});
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    text = host.textContent ?? '';
    /* The model location row is live — but this gate runs OUTSIDE the Tauri shell, so the path falls
       back to the default and the change button is DISABLED with the reason «Available in the desktop
       app»; that is the correct browser behaviour, not a placeholder. */
    check('Settings: đường dẫn model (default ngoài vỏ Tauri) + nút đổi MỜ có lý do + nút mở thư mục',
      text.includes('~/Library/Application Support/SKY Engine/Models/MiniMax-H3/')
      && (nutTheoChu(t('Change…'))[0]?.disabled ?? false)
      && nutTheoChu(t('Open folder')).length >= 1);
    st().setControlCenterOpen(false);
    await act(async () => {});
  }

  /* ── 4+5 · KHÔNG IPC THẬT · KHÔNG URL MODEL (nguồn + runtime) ────────────────────────────── */
  console.log('4/5 · quét nguồn src/minimax + sổ fetch runtime');
  {
    const goc = join(process.cwd(), 'src', 'minimax');
    const loi: string[] = [];
    let thayHost = false;
    const di = (dir: string) => {
      for (const ten of readdirSync(dir)) {
        const p = join(dir, ten);
        if (statSync(p).isDirectory()) { di(p); continue; }
        if (!/\.tsx?$/.test(p)) continue;
        const tenTuongDoi = p.slice(goc.length + 1);
        const laHost = tenTuongDoi === 'host.ts'; // the only IPC door
        if (laHost) thayHost = true;
        loi.push(...quetNguon(readFileSync(p, 'utf8'), tenTuongDoi, laHost));
      }
    };
    di(goc);
    check('nguồn src/minimax: invoke(/@tauri-apps CHỈ trong host.ts; không fetch · XHR · WebSocket · URL ở đâu cả',
      loi.length === 0, loi.slice(0, 4).join(' · '));
    check('host.ts có mặt (miễn trừ IPC không trỏ vào một file ma)', thayHost);

    /* Đối chứng âm cho máy quét nguồn — hai mẫu phạm luật phải bị bắt, và lệnh miễn trừ
       host.ts KHÔNG miễn luôn phần URL model. */
    const bat = quetNguon("await invoke('minimax_generate'); const u = 'https://huggingface.co/x';", 'doi-chung');
    check('đối chứng âm: máy quét nguồn bắt invoke( + URL model', bat.length >= 2, bat.join(' · '));
    const batHost = quetNguon("const u = 'https://huggingface.co/x';", 'doi-chung-host', true);
    check('đối chứng âm: miễn trừ host.ts vẫn bắt URL model', batHost.length >= 1, batHost.join(' · '));

    const dinhModel = fetchedUrls.filter((u) => /huggingface|hf\.co|minimax/i.test(u));
    check('runtime: không một fetch nào chạm host model trong suốt gate',
      dinhModel.length === 0, dinhModel.slice(0, 3).join(' · '));
  }

  /* ── 6 · MOCK KHÔNG SỐNG ĐƯỢC Ở PRODUCTION ───────────────────────────────────────────────── */
  console.log('6 · mock: một cửa, khoá DEV, không query thì không kịch bản');
  {
    check('không có ?mmDemo= thì mockScenarioFromLocation trả null (mount là no-op)',
      mockScenarioFromLocation() === null);

    win.history.pushState({}, '', '/?mmDemo=generating');
    check('cửa dev MỞ ĐƯỢC dưới Vite dev khi có query hợp lệ (đối chứng dương)',
      mockScenarioFromLocation() === 'generating');
    win.history.pushState({}, '', '/');

    const nguonMock = readFileSync(join(process.cwd(), 'src', 'minimax', 'services', 'mockAdapter.ts'), 'utf8');
    check('mockAdapter khoá bằng import.meta.env.DEV (build production tắt hẳn)',
      nguonMock.includes('env?.DEV === true'));

    /* Ai được import mockAdapter? Chỉ chính src/minimax (workspace gọi cửa armMockFromLocation)
       — lọt ra src/ ngoài minimax là mock thành production behavior. */
    const keLot: string[] = [];
    const diSrc = (dir: string) => {
      for (const ten of readdirSync(dir)) {
        const p = join(dir, ten);
        if (statSync(p).isDirectory()) { diSrc(p); continue; }
        if (!/\.tsx?$/.test(p) || p.includes(`${join('src', 'minimax')}`)) continue;
        if (readFileSync(p, 'utf8').includes('mockAdapter')) keLot.push(p);
      }
    };
    diSrc(join(process.cwd(), 'src'));
    check('không file nào NGOÀI src/minimax import mockAdapter', keLot.length === 0, keLot.join(' · '));
    const nguonWs = readFileSync(join(process.cwd(), 'src', 'minimax', 'MiniMaxWorkspace.tsx'), 'utf8');
    check('workspace chỉ đi cửa armMockFromLocation, không gọi applyMockScenario thẳng',
      nguonWs.includes('armMockFromLocation') && !nguonWs.includes('applyMockScenario'));
  }

  /* ── 9 · HEADER MINIMAX — Export tách khỏi Generate + icon switcher (mũi HEADER 28/08) ─────
     Điểm 4 và điểm 10 trong 12 điểm sửa của Đại ca. Bốn thứ phải đo được, không cái nào tin
     bằng mắt: (a) chiều cao thanh KHÔNG đổi so với ba workspace cũ — đo bằng chính class cao
     của `<header>`, thứ quyết định 64px; (b) segment MiniMax có icon mà HỘP của nó vẫn y hệt
     ba segment kia; (c) Export + Export Settings đứng TRÊN HEADER và hộp thiết lập mở/đóng
     được; (d) Export mờ thì phải có lý do thật, và ba workspace cũ không mọc nút lạ.
     Đặt TRƯỚC nhóm 7 vì nhóm 7 rời khỏi MiniMax và không quay lại. ─────────────────────────── */
  console.log('9 · header MiniMax: chiều cao · icon switcher · Export · Export Settings');
  {
    const theHeader = () => host.querySelector('header');
    const nutTrongHeader = () => [...(theHeader()?.querySelectorAll('button') ?? [])];
    const nutBatDauBang = (chu: string) =>
      nutTrongHeader().find((b) => (b.textContent ?? '').trim().startsWith(chu)) ?? null;

    /* (a) SỐ ĐO CHIỀU CAO — cùng một `<header>` dùng chung cho cả bốn workspace, nên phép đo
       đúng là: class của thẻ đó ở Retouch và ở MiniMax phải GIỐNG HỆT, và phải chứa
       `h-shell-header` (biến `--spacing-shell-header: 64px` trong index.css). jsdom không có
       layout để đo pixel; class cao cứng LÀ con số, và nó là thứ duy nhất có thể đổi nó. */
    st().setWorkspace('retouch');
    await act(async () => {});
    const classHeaderRetouch = theHeader()?.className ?? '';
    /* Chụp luôn class của segment ĐANG ĐƯỢC CHỌN ở đây (Retouch) — dùng làm đối chứng cho hộp
       của segment MiniMax bên dưới. */
    const classSegRetouchDangChon =
      host.querySelector(`[aria-label="${t('Workspace')}"]`)?.querySelectorAll('button')[1]?.className ?? '';
    st().setWorkspace('minimax');
    await act(async () => {});
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const classHeaderMiniMax = theHeader()?.className ?? '';
    check('chiều cao header giữ nguyên: class của <header> ở MiniMax = ở Retouch, và có h-shell-header (64px)',
      classHeaderMiniMax === classHeaderRetouch && classHeaderMiniMax.includes('h-shell-header'),
      `${classHeaderRetouch} | ${classHeaderMiniMax}`);

    /* (b) SWITCHER — bốn nhãn, đúng thứ tự, và CHỈ MiniMax mang icon. */
    const toggle = host.querySelector(`[aria-label="${t('Workspace')}"]`);
    const segs = toggle ? [...toggle.querySelectorAll('button')] : [];
    check('switcher vẫn đúng bốn nhãn, đúng thứ tự (icon không góp chữ vào textContent)',
      segs.map((b) => (b.textContent ?? '').trim()).join(' | ') === 'Fast Cut | Retouch | Download | MiniMax',
      segs.map((b) => (b.textContent ?? '').trim()).join(' | '));
    const svgMoiSeg = segs.map((b) => b.querySelectorAll('svg').length);
    check('CHỈ segment MiniMax có icon — ba workspace cũ vẫn là chữ trần (không đụng thị giác)',
      svgMoiSeg.join(',') === '0,0,0,1', svgMoiSeg.join(','));
    const iconMiniMax = segs[3]?.querySelector('svg');
    check('icon cùng cỡ ô icon của một control 28px (size-3.5 = 14px, không đẩy được segment)',
      (iconMiniMax?.getAttribute('class') ?? '').includes('size-3.5'),
      iconMiniMax?.getAttribute('class') ?? '(không có svg)');
    /* Hộp của segment: so ĐÚNG TRẠNG THÁI VỚI TRẠNG THÁI. Ở màn MiniMax thì segment MiniMax
       đang được chọn còn ba cái kia không, nên so thẳng class của chúng là so hai thứ khác
       nhau. Phép đúng: class segment MiniMax (đang chọn) phải bằng class segment Retouch lúc
       Retouch đang chọn — nếu icon có đụng vào hộp thì đây là chỗ nó lộ ra. */
    check('hộp segment MiniMax (đang chọn) y hệt hộp segment Retouch lúc Retouch đang chọn',
      segs[3]?.className === classSegRetouchDangChon, `${classSegRetouchDangChon} || ${segs[3]?.className}`);
    check('mọi segment vẫn cao 28px + padding 10px của bảng control (h-control-sm px-2.5)',
      segs.every((b) => b.className.includes('h-control-sm') && b.className.includes('px-2.5')));

    /* (b-bis) ICON ẤY LÀ LOGO MINIMAX THẬT, VÀ NÓ ĐỔI MÀU THEO THEME (mũi LOGO, 28/08 chiều).
       Trước bản này chỗ đó là `Sparkles` của lucide — một icon MƯỢN. Ba phép dưới canh đúng ba
       cách hỏng đã lường được, và không phép nào trong số đó là phép về HÌNH DẠNG:

         1. THAY NHẦM LẠI BẰNG ICON KHÁC. Không so `d` từng ký tự (bảo trì logo hợp lệ thì được
            phép sửa `d`), mà so **vân tay cấu trúc** của chính cái logo: đúng MỘT `<path>`, và
            path ấy có ĐÚNG HAI subpath — thanh giữa của logo đứt quãng là chủ ý, xem
            `MiniMaxMark.tsx`. Mọi icon lucide đều trượt phép này.
         2. HARDCODE MÀU TRẮNG. Logo gốc là nét trắng; dán nguyên màu ấy vào thì theme SÁNG
            (nền trắng) làm icon biến mất — hỏng câm, gate cũ không thấy. Phép: nét phải là
            `currentColor`, và nguồn component KHÔNG được chứa một mã màu nào.
         3. VIEWBOX KHÔNG VUÔNG / KHÔNG PHẢI 24. Ô icon 14px là do `size-3.5` × viewBox 24
            vuông; một viewBox chữ nhật lồng vào `size-3.5` sẽ méo hoặc lệch tâm.

       `docs/BAY-FAST-CUT.md` §I-bis mục 16 — NÓI RÕ: jsdom KHÔNG chạy layout, nên đây
       KHÔNG phải phép đo pixel. Chúng ghim
       BẤT BIẾN SINH RA hình dạng (viewBox · currentColor · số subpath · class cỡ). Phép đo
       pixel thật của mũi này là lần render SVG trong trình duyệt rồi so với PNG gốc
       (IoU 0.99264, tâm thanh lệch ≤ 0.075 px) — chép số ở đầu `MiniMaxMark.tsx`, không chạy
       lại được trong jsdom. */
    check('icon MiniMax là LOGO THẬT, không phải icon lucide mượn: đúng 1 <path> có 2 subpath',
      iconMiniMax?.querySelectorAll('path').length === 1
      && (iconMiniMax?.querySelector('path')?.getAttribute('d') ?? '').split('M').length - 1 === 2,
      `path=${iconMiniMax?.querySelectorAll('path').length} · subpath=${
        (iconMiniMax?.querySelector('path')?.getAttribute('d') ?? '').split('M').length - 1}`);
    check('icon đổi màu theo theme: stroke=currentColor, không tô nền, đầu nét bo tròn',
      iconMiniMax?.getAttribute('stroke') === 'currentColor'
      && iconMiniMax?.getAttribute('fill') === 'none'
      && iconMiniMax?.getAttribute('stroke-linecap') === 'round',
      `stroke=${iconMiniMax?.getAttribute('stroke')} fill=${iconMiniMax?.getAttribute('fill')} cap=${iconMiniMax?.getAttribute('stroke-linecap')}`);
    check('viewBox VUÔNG 0 0 24 24 — cùng khuôn lucide nên size-3.5 ra đúng ô 14px',
      iconMiniMax?.getAttribute('viewBox') === '0 0 24 24', iconMiniMax?.getAttribute('viewBox') ?? '(trống)');

    {
      /* Quét NGUỒN: một mã màu cứng trong component là cách duy nhất để ba phép DOM ở trên vẫn
         xanh mà icon vẫn tàng hình ở theme sáng (ví dụ `<path stroke="#fff">` đè lên `<svg>`). */
      const nguonMark = readFileSync(
        join(process.cwd(), 'src', 'minimax', 'components', 'MiniMaxMark.tsx'), 'utf8');
      /* BỎ CHÚ THÍCH TRƯỚC KHI QUÉT. Chính đầu file ấy phải NÓI ra chữ «#fff» để giải thích vì
         sao không được dùng nó — quét cả văn xuôi thì lời cảnh báo tự làm gate đỏ, và người sau
         sẽ chữa bằng cách xoá lời cảnh báo. Chỉ MÃ mới vẽ được màu lên màn hình. */
      const chiMa = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      const MAU_CUNG = /#[0-9a-fA-F]{3,8}\b|\b(?:white|black)\b|\brgba?\(/;
      check('nguồn MiniMaxMark.tsx không hardcode một mã màu nào (trắng gốc là bẫy theme sáng)',
        !MAU_CUNG.test(chiMa(nguonMark)), chiMa(nguonMark).match(MAU_CUNG)?.[0] ?? '');
      /* ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): máy quét màu phải SỦA với một nguồn bẩn giả — và phải
         bỏ qua đúng chuỗi ấy khi nó nằm trong chú thích, nếu không phép trên là phép câm. */
      check('— đối chứng âm: máy quét màu bắt được `stroke="#fff"` tiêm vào phần MÃ',
        MAU_CUNG.test(chiMa('const X = <svg stroke="#fff" />;')));
      check('— đối chứng âm: cùng chuỗi ấy nằm trong CHÚ THÍCH thì không bị tính',
        !MAU_CUNG.test(chiMa('/* đừng viết stroke="#fff" ở đây */\nconst X = 1;')));
      /* Ảnh gốc Đại ca gửi phải còn trong repo: mất nó là mất khả năng ĐO LẠI mọi con số hình
         học của mũi này (xem assets/NGUON.md). */
      check('bản gốc Đại ca gửi còn nằm trong repo để đo lại được',
        existsSync(join(process.cwd(), 'src', 'minimax', 'assets', 'minimax-logo-goc.png')));
    }

    /* (c) EXPORT + EXPORT SETTINGS ĐỨNG TRÊN HEADER, không phải trong thân. */
    const nutXuat = nutBatDauBang(t('EXPORT'));
    const nutThietLap = theHeader()?.querySelector<HTMLButtonElement>(
      `[aria-label="${t('Video export settings')}"]`,
    ) ?? null;
    check('nút EXPORT nằm TRONG <header> của MiniMax', !!nutXuat);
    check('nút Export Settings đứng cạnh nó, cũng trong <header>', !!nutThietLap);
    check('GENERATE vẫn ở THÂN, không bị dời lên header',
      (host.textContent ?? '').includes(t('GENERATE'))
      && !nutTrongHeader().some((b) => (b.textContent ?? '').trim() === t('GENERATE')));

    /* Hộp thiết lập MỞ ĐƯỢC và mang đúng ba thứ có đường thi hành: đường xuất + đổi + mở Finder. */
    await act(async () => { nutThietLap?.click(); });
    const hopThietLap = theHeader()?.querySelector('[role="dialog"]') ?? null;
    const chuTrongHop = hopThietLap?.textContent ?? '';
    check('bấm Export Settings mở panel ngay trên header',
      !!hopThietLap && chuTrongHop.includes(t('OUTPUT FOLDER')));
    check('panel mang đường xuất mặc định + nút Change… + nút Open folder (đúng hai service của tab Settings)',
      chuTrongHop.includes('~/Movies/SKY Engine/MiniMax/')
      && chuTrongHop.includes(t('Change…')) && chuTrongHop.includes(t('Open folder')));
    check('ngoài vỏ Tauri hai nút ấy MỜ kèm lý do thật, không chết câm',
      [...(hopThietLap?.querySelectorAll('button') ?? [])].every(
        (b) => b.disabled && (b.title ?? '').length > 0,
      ));
    await act(async () => { nutThietLap?.click(); });
    check('bấm lần nữa thì panel đóng lại', !(theHeader()?.querySelector('[role="dialog"]')));

    /* (d) EXPORT MỜ PHẢI NÓI VÌ SAO — hai ca khác nhau, hai câu khác nhau. */
    mm().clearHistory();
    await act(async () => {});
    const nutXuatRong = nutBatDauBang(t('EXPORT'));
    check('chưa có video nào: EXPORT mờ + câu chỉ đường «tạo một video trước»',
      !!nutXuatRong && nutXuatRong.disabled
      && (nutXuatRong.title ?? '') === t('Nothing to export yet — generate a video first; Export then hands the finished file to Finder.'),
      nutXuatRong?.title ?? '');
    /* ĐỔI KỲ VỌNG 12/09, KHÔNG XOÁ PHÉP — VÀ PHÉP MỚI CHẶT HƠN PHÉP CŨ.
       Hai phép này vốn ghim con số trên mặt nút («EXPORT0», «EXPORT{n}»). Con số ấy NÓI DỐI:
       nút chỉ đưa ra ĐÚNG MỘT file (bản mới nhất còn trên đĩa), còn chip thì khoe cả thư viện.
       Nay phép đòi mặt nút KHÔNG MANG MỘT CHỮ SỐ NÀO ở cả hai trạng thái — cấm mọi con số mọc
       lại ở ô ấy, chứ không chỉ ghim đúng một con số như bản cũ. */
    check('thư viện rỗng: mặt nút EXPORT không mang một chữ số nào (không có lời hứa «N file»)',
      (nutXuatRong?.textContent ?? '').trim() === t('EXPORT'),
      (nutXuatRong?.textContent ?? '').trim());

    applyMockScenario('historyLibrary');
    await act(async () => {});
    const nutXuatCoVideo = nutBatDauBang(t('EXPORT'));
    const soVideo = mm().library.length;
    check('có video: mặt nút VẪN đúng một chữ «EXPORT», con số ở lại sổ (chip dải đáy)',
      (nutXuatCoVideo?.textContent ?? '').trim() === t('EXPORT')
      && !/\d/.test((nutXuatCoVideo?.textContent ?? '')),
      `${(nutXuatCoVideo?.textContent ?? '').trim()} · library=${soVideo}`);
    /* PHÉP THÊM (mạnh hơn phép cũ): nút phải nêu ĐÍCH DANH cái nó sẽ đưa ra. Gỡ con số đi thì
       `title` trở thành NƠI DUY NHẤT nói nút này trao ra cái gì — nên nó phải được canh, nếu
       không thì lần sau ai đổi đích của `onClick` mà quên tooltip sẽ không ai biết.
       Ở đây phải dựng RIÊNG một `MiniMaxExportBar` trong vỏ Tauri giả: ngoài vỏ, `lyDoTat` luôn
       là câu «chỉ dùng được ở bản desktop» (phép :593 đã canh đúng ca ấy) nên đường bấm-được
       không bao giờ chạy. Dựng riêng chứ không bật cờ cho cả `<App>` đang mount: bật giữa chừng
       là cả bốn workspace đổi đường đi dưới chân mọi phép sau. */
    {
      const { MiniMaxExportBar } = await import('../../src/minimax/components/ExportBar');
      const conTrenDia = mm().library.filter((v) => !mm().missingOutputIds.includes(v.id));
      const oRieng = win.document.createElement('div');
      win.document.body.appendChild(oRieng);
      const rRieng = createRoot(oRieng);
      const coCu = (g.window as any).__TAURI_INTERNALS__;
      // `invoke` chỉ đi khi BẤM; phép này chỉ đọc `title`, nên cửa IPC giả không bao giờ mở.
      (g.window as any).__TAURI_INTERNALS__ = { invoke: async () => { throw new Error('không phép nào được bấm'); } };
      try {
        await act(async () => { rRieng.render(React.createElement(MiniMaxExportBar, {})); });
        const nutThat = ([...oRieng.querySelectorAll('button')] as HTMLButtonElement[])
          .find((b) => (b.textContent ?? '').trim() === t('EXPORT')) ?? null;
        check('trong vỏ desktop, nút EXPORT BẤM ĐƯỢC (đối chứng dương của phép tooltip dưới đây)',
          nutThat !== null && !nutThat.disabled);
        check('… và `title` nêu ĐÍCH DANH tên file sẽ được lộ trong Finder (bản mới nhất còn trên đĩa)',
          conTrenDia.length > 0 && (nutThat?.title ?? '').includes(conTrenDia[0].fileName),
          `${nutThat?.title ?? ''} · mong chứa ${conTrenDia[0]?.fileName ?? '(không có)'}`);
        check('… mặt nút TRONG vỏ desktop cũng không mang chữ số nào',
          (nutThat?.textContent ?? '').trim() === t('EXPORT'), (nutThat?.textContent ?? '').trim());
      } finally {
        await act(async () => { rRieng.unmount(); });
        oRieng.remove();
        if (coCu === undefined) delete (g.window as any).__TAURI_INTERNALS__;
        else (g.window as any).__TAURI_INTERNALS__ = coCu;
      }
    }
    check('bản trình duyệt/gate: EXPORT mờ vì lý do DESKTOP, không phải vì «chưa có video»',
      !!nutXuatCoVideo && nutXuatCoVideo.disabled
      && (nutXuatCoVideo.title ?? '') === t('Available in the desktop app.'),
      nutXuatCoVideo?.title ?? '');

    /* Ba workspace cũ KHÔNG mọc nút lạ: cụm này là của riêng ổ `actions` của MiniMax. */
    const conNutXuatVideo = (ws: string) => {
      st().setWorkspace(ws as never);
      return theHeader()?.querySelector(`[aria-label="${t('Video export settings')}"]`) ?? null;
    };
    for (const ws of ['retouch', 'cut', 'download']) {
      await act(async () => { conNutXuatVideo(ws); });
      await act(async () => {});
      check(`workspace ${ws} không mọc nút Export Settings của MiniMax`,
        !theHeader()?.querySelector(`[aria-label="${t('Video export settings')}"]`));
      check(`workspace ${ws} giữ nguyên chiều cao header (cùng class h-shell-header)`,
        (theHeader()?.className ?? '') === classHeaderRetouch);
    }
    st().setWorkspace('minimax');
    await act(async () => {});
  }

  /* ── 7 · BA WORKSPACE CŨ VẪN MOUNT SAU KHI GHÉ MINIMAX ───────────────────────────────────── */
  console.log('7 · Cut/Download/Retouch còn nguyên lời chỉ đường, không console.error');
  {
    rutLoiConsole();
    st().setWorkspace('cut');
    await act(async () => {});
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    check('Fast Cut mount, stage chỉ đường', (host.textContent ?? '').includes(t('Press LOAD_VIDEO to open the master')));

    st().setWorkspace('download');
    await act(async () => {});
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    check('Download mount, hàng đợi rỗng có lời chào', (host.textContent ?? '').includes(t('Paste a link to start')));

    st().setWorkspace('retouch');
    await act(async () => {});
    check('Retouch mount, màn rỗng mời chọn ảnh', (host.textContent ?? '').includes(t('Drop photos here')));

    const loi = rutLoiConsole();
    check('ba lượt đổi workspace không một console.error nào', loi.length === 0, loi.slice(0, 2).join(' · '));
  }

  /* ── 9 · CONTROL CENTER THEO WORKSPACE (28/08, điểm 1 của 12 điểm sửa) ──────────────────────
     Đại ca: «Download đang dùng Control Center của Retouch». Trước mũi này ControlCenter là MỘT
     bảng chung, nên đứng ở Download bấm bánh răng vẫn nhận đủ lớp phủ khuôn mặt + dịch vụ AI +
     23 nhóm núm chỉnh da. Nhóm phép dưới đây đo ĐÚNG cái đó, ở cả bốn workspace, trên DOM thật
     — «mã có nhánh lọc» ≠ «người dùng thôi thấy mục ấy».

     Đo trong ĐÚNG cây của drawer (`[role="dialog"][aria-label="Control Center"]`) chứ không trên
     cả `host`. Lý do gốc (thân MiniMax còn tab Models song song) đã hết từ lúc mũi RÁP dọn hai
     tab ấy khỏi thân, nhưng cách đo thì GIỮ NGUYÊN: soi cả màn thì ngày nào đó một panel mọc
     lại giữa thân sẽ làm nhóm phép này xanh nhầm — và chính nhóm 2 ở trên canh việc nó không
     mọc lại.

     ĐỐI XỨNG BỐN CHIỀU TỪ 31/08 — SỬA THEO LỆNH MỚI CỦA ĐẠI CA. Bản 28/08 của chính nhóm phép
     này canh một BẤT ĐỐI XỨNG có chủ ý: bên Retouch hai thẻ Cut/Download VẪN CÒN, vì lệnh cũ
     đọc ra vế «Retouch giữ nguyên trải nghiệm hiện tại». Đại ca bác đúng chỗ đó: «bên retouch
     vẫn đang show dư của các workspace khác, fix lại ngay». Nên 9a nay canh chiều NGƯỢC LẠI —
     Retouch không được thấy thẻ của ba workspace kia — và cái nó phải giữ là bộ mục CỦA CHÍNH
     NÓ (lớp phủ · ô tìm núm · hai nút lưu), thứ vẫn không được mất một dòng nào.
     31/08 — thẻ «EXTERNAL AI SERVICES» đã ra khỏi cả bốn workspace cùng lượt gỡ hai đường dịch
     vụ ngoài khỏi tab AI (xem đầu `components/panels/AiPanel.tsx`). Nó không còn là một mục của
     Retouch để mà canh; thay vào đó có một phép MỚI ở 9a đòi nó VẮNG MẶT — thẻ ấy quay lại là
     bốn ô khai khoá API quay lại, trên một tab vừa hứa rằng mọi thứ chạy tại máy.
     Chi tiết + phép thử chuyên trách cho cả bốn workspace: `npm run check:cchub`. */
  console.log('9 · Control Center: mỗi workspace một bộ mục (kể cả Retouch)');
  {
    /* 05/09 (Config Hub design lại, feedback mục 3): drawer có BỐN TAB và chỉ vẽ tab đang mở, nên
       «mục» không còn là tiêu đề thẻ gập. Mỗi mục do ControlCenter dựng mang `data-hub-muc` (một khoá
       ổn định, không phụ thuộc bản dịch); hub CỦA workspace nào ghi ở `data-hub-ws` + wordmark trên
       header. Người soi đi hết các tab (bấm đúng nút trên thanh tab) rồi gom lại — ĐÒI HỎI của từng
       phép giữ nguyên từng chữ, chỉ đổi cách đo. */
    const cc = () => host.querySelector('[role="dialog"][aria-label="Control Center"]');
    const moCC = async (ws: string) => {
      st().setControlCenterOpen(false);
      await act(async () => {});
      st().setWorkspace(ws);
      await act(async () => {});
      st().setControlCenterOpen(true);
      await act(async () => {});
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    };
    const nutTab = () => [...(cc()?.querySelector(`[aria-label="${t('Config Hub sections')}"]`)?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
    /* Đi hết các tab, gom: mục (`data-hub-muc`) · chữ · có ô tìm · có nút restart. */
    const quetTab = async () => {
      const muc = new Set<string>();
      let chu = '';
      let oTim = false;
      let restart = false;
      for (const nut of nutTab()) {
        await act(async () => { nut.click(); });
        for (const el of cc()?.querySelectorAll('[data-hub-muc]') ?? []) muc.add(el.getAttribute('data-hub-muc') ?? '');
        chu += cc()?.textContent ?? '';
        oTim = oTim || !!cc()?.querySelector('input[type="search"]');
        restart = restart || !!cc()?.querySelector(`[aria-label="${t('Restart engine')}"]`);
      }
      return { muc, chu, oTim, restart, soTab: nutTab().length };
    };
    const wordmark = () => cc()?.getAttribute('data-hub-ws') ?? '';
    const OVERLAY = 'face-overlay';
    const DIA = 'storage';
    const AI = 'external-ai';

    /* ── 9a · RETOUCH: ĐÚNG BỘ MỤC CỦA MÌNH, KHÔNG MỘT THẺ NÀO CỦA NGƯỜI KHÁC ────────────── */
    await moCC('retouch');
    check('Retouch: drawer mở được', !!cc());
    let q = await quetTab();
    check('Retouch giữ ĐỦ bộ mục CỦA MÌNH (lớp phủ · đĩa)',
      q.muc.has(OVERLAY) && q.muc.has(DIA),
      [OVERLAY, DIA].filter((m) => !q.muc.has(m)).join(' · ') || 'đủ');
    check('Retouch KHÔNG còn thẻ «DỊCH VỤ AI NGOÀI» (gỡ 31/08 cùng hai đường ngoài của tab AI)',
      !q.muc.has(AI), 'thẻ khai khoá API đã quay lại — đọc lại lời hứa «chạy tại máy» ở AiPanel');
    check('Retouch giữ ô tìm núm + nút «Khôi phục mặc định» + nút «Lưu»',
      q.oTim && q.chu.includes(t('Restore defaults')) && q.chu.includes(t('Save')));
    check('Retouch KHÔNG show thẻ của workspace khác (Cut · Download · MiniMax)',
      wordmark() === 'retouch' && !q.chu.includes('FASTCUT::ENGINE') && !q.chu.includes('DOWNLOAD::ENGINE') && !q.chu.includes('MINIMAX::ENGINE'),
      `LỌT: ${['FASTCUT::ENGINE', 'DOWNLOAD::ENGINE', 'MINIMAX::ENGINE'].filter((m) => q.chu.includes(m)).join(' · ') || 'không thẻ nào'} · data-hub-ws=${wordmark()}`);
    check('Retouch: bốn tab (Engine & model · Mặc định · Nâng cao · Hệ thống)', q.soTab === 4, `${q.soTab} tab`);

    /* ── 9b · CUT ───────────────────────────────────────────────────────────────────────── */
    await moCC('cut');
    q = await quetTab();
    check('Cut: thấy thẻ Cut + mục chung «giải phóng dung lượng»', wordmark() === 'cut' && q.chu.includes('FASTCUT::ENGINE') && q.muc.has(DIA));
    check('Cut: KHÔNG thấy mục thuần Retouch (lớp phủ · ô tìm núm) và không thẻ AI ngoài',
      !q.muc.has(OVERLAY) && !q.muc.has(AI) && !q.oTim);
    check('Cut: KHÔNG thấy thẻ của Download', !q.chu.includes('DOWNLOAD::ENGINE'));
    check('Cut: bốn tab (có Nâng cao — ba khối gập)', q.soTab === 4, `${q.soTab} tab`);

    /* ── 9c · DOWNLOAD — chính ca Đại ca bắt được ───────────────────────────────────────── */
    await moCC('download');
    q = await quetTab();
    check('Download: thấy thẻ Download + mục chung', wordmark() === 'download' && q.chu.includes('DOWNLOAD::ENGINE') && q.muc.has(DIA));
    check('Download: KHÔNG còn rừng mục Retouch (lớp phủ · AI ngoài · ô tìm · «Khôi phục mặc định»)',
      !q.muc.has(OVERLAY) && !q.muc.has(AI) && !q.oTim && !q.chu.includes(t('Restore defaults')));
    check('Download: KHÔNG thấy thẻ của Cut', !q.chu.includes('FASTCUT::ENGINE'));
    check('Download: vẫn còn nút chung «khởi động lại engine» ở chân drawer', q.restart);
    check('Download: ba tab (không có Nâng cao — không để tab trống)', q.soTab === 3, `${q.soTab} tab`);
    {
      /* ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): máy dò đọc `data-hub-muc` — tiêm đúng một mục Retouch vào
         drawer, nó phải SỦA. Máy dò câm nguy hơn gate đỏ. */
      const moi = win.document.createElement('div');
      moi.setAttribute('data-hub-muc', AI);
      cc()?.appendChild(moi);
      const coAI = () => !!cc()?.querySelector(`[data-hub-muc="${AI}"]`);
      check('đối chứng âm: máy dò bắt được mục Retouch vừa tiêm vào drawer Download', coAI());
      moi.remove();
      check('đối chứng âm: gỡ ra thì máy dò im trở lại', !coAI());
    }

    /* ── 9d · MINIMAX — ENGINE_CONFIG_HUB riêng ─────────────────────────────────────────── */
    await moCC('minimax');
    q = await quetTab();
    check('MiniMax: thẻ riêng có mặt và MỞ SẴN (thấy ruột chứ không chỉ thấy tiêu đề)',
      wordmark() === 'minimax' && q.chu.includes('MINIMAX::ENGINE') && q.chu.includes(t('Engine & model')) && q.chu.includes(t('Folders')));
    check('MiniMax: TRỌN tab Models cũ nằm trong drawer (hai gói + chip trạng thái)',
      q.chu.includes(t('Core Video Pack')) && q.chu.includes('FL2VA'));
    check('MiniMax: TRỌN tab Settings cũ nằm trong drawer (model location + output folder)',
      q.chu.includes(t('Model folder')) && q.chu.includes(t('Output folder')));
    check('MiniMax: KHÔNG thấy mục của ba workspace kia',
      !q.muc.has(OVERLAY) && !q.muc.has(AI) && !q.chu.includes('FASTCUT::ENGINE') && !q.chu.includes('DOWNLOAD::ENGINE') && !q.oTim);
    check('MiniMax: mục chung vẫn ở lại (đĩa là đĩa của cả app)', q.muc.has(DIA));
    check('MiniMax: ba tab (không có Nâng cao)', q.soTab === 3, `${q.soTab} tab`);

    st().setControlCenterOpen(false);
    st().setWorkspace('retouch');
    await act(async () => {});
    const loiCC = rutLoiConsole();
    check('bốn lượt mở Control Center không một console.error nào', loiCC.length === 0,
      loiCC.slice(0, 2).join(' · '));
  }

  console.error = errGoc;
  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:minimax:ui-shell ĐỎ — ${failed} ca hỏng`);
  /* Four contract PASS lines. NO_REAL_GENERATION_IPC expired with the mock phase — generate IPC is legal
     through host.ts, and the closed whitelist lives in verify-ui-core; each PASS line is named after what
     it still proves (this gate runs jsdom outside the Tauri shell: every action falls back to a pure state change). */
  console.log('PASS MINIMAX_WORKSPACE_MOUNT');
  console.log('PASS MINIMAX_UI_MOCK_STATES');
  console.log('PASS MINIMAX_NO_MODEL_DOWNLOAD');
  console.log('PASS MINIMAX_GENERATION_IPC_ONE_DOOR');
  console.log('PASS EXISTING_WORKSPACES_REGRESSION');
  console.log('PASS CONTROL_CENTER_PER_WORKSPACE');
}
