/**
 * GATE «KẾT CỤC CỦA MỘT LƯỢT» — `npm run check:minimax:ketcuc` (mũi SĂN BUG 28/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GATE NÀY CANH MỘT LỜI HỨA: «MỌI LƯỢT ĐỀU CÓ ĐƯỜNG RA, VÀ APP NÓI ĐÚNG NÓ ĐANG LÀM GÌ»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Năm lỗi thật đã tái hiện được ở đây trước khi có bản vá; mỗi lỗi để lại một phép ở lại:
 *
 *   1. Bấm Generate rồi bấm Cancel NGAY → engine dừng thật và phát kết cục TRƯỚC khi lời hồi
 *      đáp `minimax_generate` kịp về → event bị bỏ → màn hình đứng ở «CANCELLING…» VĨNH VIỄN
 *      (Cancel đã mờ, Generate khoá theo `busy`): cả workspace chết tới khi khởi động lại app.
 *      Ba trong năm ca kết cục sập theo đúng đường ấy. → tầng A.
 *   2. Huỷ một gói model đang TẠM DỪNG: Rust dọn `.downloads/<gói>` tại chỗ mà KHÔNG phát
 *      event nào (worker đã thoát) → thẻ vẫn khoe «Tạm dừng · 50 GB đã có» cho một sân đĩa
 *      trống trơn, nút «Tải tiếp» mời nối tiếp một thứ không còn. → tầng D.
 *   3. Bấm Cancel/Pause lần thứ HAI → Rust trả `NO_ACTIVE_DOWNLOAD` (đúng phận sự) → frontend
 *      lật thẻ sang ĐỎ kèm mã thô, lối ra duy nhất là tải lại 134 GB. → tầng D.
 *   4. `errorLabel` bắt `GENERATE_FAILED` trong khi bridge C phát `H3_GENERATE_FAILED` — nhánh
 *      chết trên máy thật, xanh trong gate vì mock nói đúng cái mã sai. → tầng E.
 *   5. Sổ tải model không nhớ kho đã bắt đầu; đổi chỗ chứa lúc gói đang Paused rồi bấm Cancel
 *      là bỏ rơi hàng chục GB `.part` không sổ nào nhớ. → tầng F + G (cargo test).

 * Layer C guards a product promise, not a bug: leaving the workspace in the middle of a render is
 * ALLOWED, so audio must not double and progress must not be lost.
 *
 * CÁCH LÀM: KHÔNG mock module. Cắt đúng cửa mà `@tauri-apps/api` đi qua —
 * `window.__TAURI_INTERNALS__` — nên toàn bộ đường dây chạy THẬT (service → host.ts → invoke,
 * và event đi ngược lại qua `listen`); chỉ có Rust là giả. Cùng khuôn
 * `scripts/download/check-hang-cho.ts`.
 *
 * ⚠ KHÔNG một phép nào ở đây phát biểu về HÌNH DẠNG/pixel — jsdom không chạy layout (§I-bis mục 16).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BÀN ĐIỀU KHIỂN — jsdom + cửa IPC giả. Phải dựng TRƯỚC mọi import của src/.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const g = globalThis as unknown as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
g.localStorage = dom.window.localStorage;
if (typeof (g.crypto as { randomUUID?: unknown } | undefined)?.randomUUID !== 'function') {
  g.crypto = { randomUUID: () => `id-${Math.random().toString(36).slice(2)}` };
}

type Handler = (e: { event: string; id: number; payload: unknown }) => void;
const nguoiNghe = new Map<string, Handler[]>();
let idNghe = 1;
/** Kịch bản Rust: mỗi lệnh một hàm. Lệnh không khai → trả null (đủ cho các lệnh gate không dùng). */
const kichBan: Record<string, (arg: Record<string, unknown>) => Promise<unknown>> = {};

const win = dom.window as unknown as Record<string, unknown>;
win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
win.__TAURI_INTERNALS__ = {
  transformCallback: (cb: unknown) => cb,
  invoke: async (cmd: string, arg: Record<string, unknown>) => {
    if (cmd === 'plugin:event|listen') {
      const ten = arg.event as string;
      const ds = nguoiNghe.get(ten) ?? [];
      ds.push(arg.handler as Handler);
      nguoiNghe.set(ten, ds);
      return idNghe++;
    }
    if (cmd === 'plugin:event|unlisten') return null;
    const f = kichBan[cmd];
    return f ? f(arg) : null;
  },
};

/** Rust phát một event lên webview. */
function phat(kenh: string, payload: unknown): void {
  for (const h of nguoiNghe.get(kenh) ?? []) h({ event: kenh, id: 0, payload });
}
const nhip = (ms = 0) => new Promise((r) => setTimeout(r, ms));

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

export async function main(): Promise<void> {
  const gen = await import('../../src/minimax/services/generateService');
  const ups = await import('../../src/minimax/services/upscaleService');
  const mod = await import('../../src/minimax/services/modelService');
  const { useStore } = await import('../../src/minimax/store/useStore');
  // Bảng nấc vòng đời — xem `src/minimax/core/phases.ts`. Phép C dưới đây hỏi «tiến độ có VỀ
  // được store không», nên nó phải đối chiếu với ĐÚNG phép biến đổi service đang dùng, chứ
  // không phải một con số chép tay của hợp đồng CŨ (xem chú thích tại chỗ).
  const { overallPercent } = await import('../../src/minimax/core/phases');
  const S = () => useStore.getState();

  /* ── Rust giả: `minimax_generate`/`minimax_upscale_start` KHÔNG trả lời ngay. Đây chính là
     khoảnh thật của máy nguội (khám gói model trên đĩa → thăm dò quyền ghi → SPAWN bridge), và
     là khoảnh mà nút Cancel đã sống trên màn hình. Gate mở khoá bằng tay để làm chủ thứ tự. ── */
  let giuKhoa: (() => void) | null = null;
  /** Thả lời hồi đáp IPC đang bị giữ. Bọc trong một hàm chứ không gọi `giuKhoa?.()` thẳng: sau
      một nhánh gán nằm trong closure, tsc thu hẹp biến ngoài về `null` rồi báo «not callable». */
  const moKhoa = (): void => {
    giuKhoa?.();
  };
  let soLuot = 0;
  const idGen = () => `g${soLuot}-100`;
  const idUp = () => `u${soLuot}-100-2`;

  kichBan.minimax_status = async () => ({
    engine: 'ready', bridgeRunning: false, generating: false, physicalRamGb: 128,
    recommendedMemoryMode: 'fast', outputDir: '/tmp/out', pinnedRevision: 'x', bridgePath: '/tmp/b',
  });
  kichBan.minimax_probe_outputs = async (a) => (a.paths as string[]).map(() => true);
  kichBan.minimax_cancel_generate = async () => null;
  kichBan.minimax_upscale_cancel = async () => null;
  kichBan.minimax_generate = async () => {
    const id = idGen();
    await new Promise<void>((r) => { giuKhoa = r; });
    return { requestId: id, outputPath: `/tmp/out/H3_${id}.mp4`, seed: '42' };
  };
  kichBan.minimax_upscale_start = async () => {
    const id = idUp();
    await new Promise<void>((r) => { giuKhoa = r; });
    return {
      taskId: id, outputPath: `/tmp/out/H3_${id}_x2.mp4`, width: 2688, height: 1536,
      sourceWidth: 1344, sourceHeight: 768, durationUs: 6_000_000, hasAudio: false,
    };
  };

  gen.initGenerateService();
  ups.initUpscaleService();
  await nhip(10);
  check('treo được tai nghe hai kênh event qua host.ts',
    (nguoiNghe.get('minimax://generate') ?? []).length === 1 && (nguoiNghe.get('minimax://upscale') ?? []).length === 1);

  S().setMode('t2v');
  S().setPrompt('một con mèo bước qua vũng nước');

  /* ══════════════════════════════════════════════════════════════════════════════════════
     A · GENERATE — KẾT CỤC VỀ TRƯỚC LỜI HỒI ĐÁP IPC, CÓ VÀ KHÔNG CÓ CÚ BẤM HUỶ
     ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nA · MỘT LƯỢT GENERATE LUÔN CÓ ĐƯỜNG RA');

  type KetCuc = 'done' | 'cancelled' | 'error';
  const chayGen = async (ketCuc: KetCuc, huyTruoc: boolean): Promise<string> => {
    soLuot += 1;
    const id = idGen();
    useStore.setState({ genStatus: 'idle' });
    const p = gen.startGenerate();
    await nhip(2);
    if (huyTruoc) await gen.cancelRun();
    phat('minimax://generate',
      ketCuc === 'done'
        ? { type: 'done', requestId: id, outputPath: `/tmp/out/H3_${id}.mp4`, width: 1344, height: 768, frames: 22, fps: 24, seed: 42 }
        : ketCuc === 'error'
          ? { type: 'error', requestId: id, code: 'H3_GENERATE_FAILED', message: 'giả lập' }
          : { type: 'cancelled', requestId: id });
    await nhip(2);
    moKhoa();
    await p;
    await nhip(10);
    return S().genStatus;
  };

  // Chưa bấm huỷ — đường vốn đã đúng, giữ cho khỏi trôi khi ai đó sửa `dangChoKetCuc`.
  check("chưa huỷ · kết cục 'error'     → error", (await chayGen('error', false)) === 'error');
  check("chưa huỷ · kết cục 'done'      → completed", (await chayGen('done', false)) === 'completed');

  // ĐÃ bấm huỷ (trạng thái đang là `cancelling`) — ba ca từng KẸT ở «cancelling» vĩnh viễn.
  for (const [ketCuc, mong] of [['cancelled', 'cancelled'], ['error', 'error'], ['done', 'completed']] as const) {
    const ra = await chayGen(ketCuc, true);
    check(`đã huỷ · kết cục '${ketCuc}'  → ${mong} (không kẹt ở cancelling)`, ra === mong, `ra "${ra}"`);
  }
  check('không ca nào để lại genStatus = cancelling', S().genStatus !== 'cancelling');

  /* ══════════════════════════════════════════════════════════════════════════════════════
     A-bis · BẤM CANCEL TRONG **CỬA SỔ KHỞI ĐỘNG** — bug mũi SĂN BUG 30/08
     ══════════════════════════════════════════════════════════════════════════════════════
     Tầng A ở trên diễn cú huỷ với một Rust giả LUÔN trả `Ok`. Trên máy thật thì không: bản 4.0
     ghi sổ job SAU `bridge.ensure_started`, nên suốt khoảnh khởi động (khám gói model → thăm dò
     quyền ghi → spawn sky-h3-bridge) `minimax_cancel_generate` trả **NO_ACTIVE_JOB** — và nút
     Cancel đã sống trên màn hình từ mili-giây đầu (`PreviewPanel` vẽ nó ngay khi `busy`).
     `cancelRun` nuốt êm mã ấy (đúng phận sự với một cú huỷ MUỘN), nên cú bấm biến mất và lượt
     render chạy tiếp tới `done`: **người dùng đã bấm huỷ mà GPU vẫn đốt pin trọn 15 phút.**

     Đúng cái bẫy mà chính file này ghi ở bài học 4 — «mock nói đúng cái mã sai». Nên tầng này
     diễn kịch bản NGƯỢC LẠI với tầng A: Rust nói NO_ACTIVE_JOB. Vế Rust của bản vá
     (`JobSong.huy`/`da_gui` + `quyet_dinh_huy`) làm cho câu trả lời ấy KHÔNG CÒN XẢY RA được
     trong cửa sổ khởi động — nên phép nguồn ở tầng F và `cargo test` ở tầng G mới là chỗ canh
     nó. Ở đây canh vế JS: khi Rust chốt huỷ đúng cách (Ok + event `cancelled` về TRƯỚC lời hồi
     đáp IPC), màn hình phải ra `cancelled`, và một `done` về muộn KHÔNG được lật ngược nó. */
  console.log('\nA-bis · CANCEL TRONG CỬA SỔ KHỞI ĐỘNG BRIDGE');
  {
    // (1) Hợp đồng MỚI: Rust nhận cú huỷ (Ok) và phát `cancelled` NGAY, trong lúc lời hồi đáp
    //     `minimax_generate` còn trên dây IPC — đúng đường `da_huy_som` của minimax.rs.
    soLuot += 1;
    const id = idGen();
    useStore.setState({ genStatus: 'idle' });
    const p = gen.startGenerate();
    await nhip(2);
    kichBan.minimax_cancel_generate = async () => {
      phat('minimax://generate', { type: 'cancelled', requestId: id });
      return null;
    };
    await gen.cancelRun();
    await nhip(2);
    moKhoa();
    await p;
    await nhip(10);
    check('huỷ trong cửa sổ khởi động → màn hình ra «đã huỷ», không kẹt',
      S().genStatus === 'cancelled', `ra "${S().genStatus}"`);

    // (2) Lượt đã huỷ mà bridge còn kịp bắn `done` (bia mộ cắm sau khi lệnh đã xuống): KHÔNG
    //     được lật màn hình sang «hoàn thành», và KHÔNG được ghi một bản ghi lịch sử.
    const truoc = S().history.length;
    phat('minimax://generate', { type: 'done', requestId: id, outputPath: `/tmp/out/H3_${id}.mp4`, width: 1344, height: 768, frames: 22, fps: 24, seed: 42 });
    await nhip(5);
    check('… và một `done` về muộn không lật ngược cú huỷ',
      S().genStatus === 'cancelled' && S().history.length === truoc,
      `${S().genStatus}, history ${truoc}→${S().history.length}`);

    // (3) NO_ACTIVE_JOB vẫn phải là một câu trả lời VÔ HẠI khi nó đúng nghĩa «không còn việc»
    //     (lượt đã chốt trước cú bấm) — không được lật thẻ sang đỏ.
    kichBan.minimax_cancel_generate = async () => {
      throw { code: 'NO_ACTIVE_JOB', detail: 'không có lượt generate nào đang chạy' };
    };
    await gen.cancelRun();
    await nhip(5);
    check('NO_ACTIVE_JOB khi đã chốt xong: không đỏ, không đổi trạng thái',
      S().genStatus === 'cancelled' && S().genError === null, `${S().genStatus}/${S().genError}`);
    kichBan.minimax_cancel_generate = async () => null; // trả lại kịch bản cho các tầng sau
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
     B · PHÓNG TO — cùng bộ ca, đối chứng cho nhánh vốn đã đúng
     ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nB · MỘT LƯỢT PHÓNG TO LUÔN CÓ ĐƯỜNG RA');
  const chayUp = async (ketCuc: KetCuc, huyTruoc: boolean): Promise<string> => {
    soLuot += 1;
    const id = idUp();
    useStore.setState({ upStatus: 'idle' });
    S().setUpscaleSource('/tmp/in.mp4');
    S().setUpscaleProbe({ width: 1344, height: 768, durationUs: 6_000_000, hasAudio: false });
    const p = ups.startUpscale();
    await nhip(2);
    if (huyTruoc) await ups.cancelUpscale();
    phat('minimax://upscale',
      ketCuc === 'done'
        ? { type: 'done', taskId: id, outputPath: `/tmp/out/H3_${id}_x2.mp4`, width: 2688, height: 1536, bytes: 1024 }
        : ketCuc === 'error'
          ? { type: 'error', taskId: id, code: 'UPSCALE_FAILED', message: 'giả lập' }
          : { type: 'cancelled', taskId: id });
    await nhip(2);
    moKhoa();
    await p;
    await nhip(10);
    return S().upStatus;
  };
  check("chưa huỷ · kết cục 'error'     → error", (await chayUp('error', false)) === 'error');
  check("chưa huỷ · kết cục 'done'      → completed", (await chayUp('done', false)) === 'completed');
  check("đã huỷ · kết cục 'cancelled'   → cancelled", (await chayUp('cancelled', true)) === 'cancelled');
  check('không ca nào để lại upStatus = cancelling/running', S().upStatus !== 'cancelling' && S().upStatus !== 'running');

  /* ══════════════════════════════════════════════════════════════════════════════════════
     C · LEAVING THE WORKSPACE MID-RUN IS ALLOWED, so the gate must prove nothing is lost
     ══════════════════════════════════════════════════════════════════════════════════════
     Bridge H3 sống NGOÀI cây React: `switchWorkspace` cố ý không chặn nhánh minimax (khác Cut/
     Download, nơi unmount là ABORT tiến trình con). Điều đó chỉ đúng nếu ba thứ cùng đúng:
     tai nghe event là SINGLETON cấp module (không chết theo component, và không nhân đôi mỗi
     lần quay lại), tiến độ vẫn về store trong lúc vắng mặt, và kết cục vẫn chốt. Mỗi lần
     `MiniMaxWorkspace` mount là một lượt gọi lại cả bốn `init*` — ở đây diễn đúng chuyện đó. */
  console.log('\nC · RỜI WORKSPACE GIỮA LƯỢT (spec §22)');
  {
    soLuot += 1;
    const id = idGen();
    useStore.setState({ genStatus: 'idle' });
    const p = gen.startGenerate();
    await nhip(2);
    moKhoa();
    await p;
    await nhip(5);

    // Năm lần rời rồi quay lại workspace = năm lượt effect mount gọi lại init*.
    for (let i = 0; i < 5; i += 1) {
      gen.initGenerateService();
      ups.initUpscaleService();
    }
    await nhip(10);
    check('5 lượt rời/vào workspace: KHÔNG nhân thêm tai nghe nào',
      (nguoiNghe.get('minimax://generate') ?? []).length === 1 && (nguoiNghe.get('minimax://upscale') ?? []).length === 1,
      `generate=${(nguoiNghe.get('minimax://generate') ?? []).length} upscale=${(nguoiNghe.get('minimax://upscale') ?? []).length}`);

    // Tiến độ phát ra trong lúc người dùng đang đứng ở workspace khác vẫn phải về store.
    // ĐỔI HỢP ĐỒNG 28/08 (mũi H3): trước đây phép này chờ 70% vì service vẽ «phần trăm CỦA PHA
    // HIỆN TẠI» (7/10 của denoise). Chính cách vẽ ấy là bug Đại ca bắt được — thanh chạm 100%
    // lúc lượt render mới đi được 82% thời gian. Nay service vẽ phần trăm CỦA CẢ VÒNG ĐỜI, nên
    // denoise 7/10 là ~54%: denoise mới chiếm 73% chặng đường, và sau nó còn video VAE decode.
    // Phép này KHÔNG ghim con số (bảng trọng số là số ĐO, được phép đo lại — `check:minimax:phases`
    // mới là nơi canh nó). Nó ghim điều nó sinh ra để hỏi: event có VỀ tới store không. Vẫn đỏ
    // được — cắt đường event lúc vắng mặt thì genPercent đứng 0 trong khi `mong` là 54.
    const mong = overallPercent('denoise', 7, 10, 0);
    phat('minimax://generate', { type: 'progress', requestId: id, phase: 'denoise', completed: 7, total: 10 });
    await nhip(5);
    check('tiến độ vẫn về store khi đang đứng ở workspace khác',
      mong > 0 && S().genPercent === mong && S().genPhase === 'denoise',
      `${S().genPercent}% / ${S().genPhase} (mong ${mong}%)`);

    phat('minimax://generate', { type: 'done', requestId: id, outputPath: `/tmp/out/H3_${id}.mp4`, width: 1344, height: 768, frames: 22, fps: 24, seed: 42 });
    await nhip(5);
    check('lượt chốt xong trong lúc vắng mặt — quay lại thấy «hoàn thành»', S().genStatus === 'completed');
    check('… và bản ghi lịch sử vẫn được ghi', S().history.some((h) => h.outputPath.includes(id)));
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
     D · NHÁNH MODEL — huỷ gói đang TẠM DỪNG, và cú bấm thứ hai
     ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nD · HUỶ MỘT GÓI MODEL — nhánh Rust KHÔNG phát event');
  let phaTai: 'idle' | 'downloading' | 'paused' = 'idle';
  const tienDo = (byte: number) => ({
    package: 'fl2va', currentFile: 'transformer/x.safetensors',
    fileDownloaded: byte, fileTotal: 14e9,
    packageDownloaded: byte, packageTotal: 144e9, filesDone: 10, filesTotal: 82,
  });
  kichBan.minimax_model_status = async () => ({
    modelRoot: '/kho', licenseAccepted: true, repo: 'r', revision: 'v', freeBytes: 900e9,
    // Sau Cancel, sân `.downloads` đã bị Rust dọn — ĐĨA nói «chưa cài», và đĩa là thẩm quyền cuối.
    fl2va: {
      state: phaTai === 'idle' ? 'notInstalled' : 'partial', totalBytes: 144e9,
      verifiedBytes: 0, partialBytes: phaTai === 'idle' ? 0 : 50e9, filesTotal: 82, filesDone: 0,
    },
    ref2va: { state: 'notInstalled', totalBytes: 134e9, verifiedBytes: 0, partialBytes: 0, filesTotal: 80, filesDone: 0 },
  });
  kichBan.minimax_download_package = async () => { phaTai = 'downloading'; return null; };
  kichBan.minimax_pause_download = async () => {
    if (phaTai !== 'downloading') throw { code: 'NO_ACTIVE_DOWNLOAD', detail: 'không có lượt tải đang chạy' };
    phaTai = 'paused';
    return null;
  };
  kichBan.minimax_cancel_download = async () => {
    if (phaTai === 'idle') throw { code: 'NO_ACTIVE_DOWNLOAD', detail: 'không có lượt tải nào để huỷ' };
    phaTai = 'idle';
    return null; // nhánh Paused/Failed của `download.rs::huy` — KHÔNG phát SuKien nào
  };

  mod.initModelService();
  await nhip(20);

  await mod.downloadPackage('fl2va');
  phat('minimax://model-download', { state: 'downloading', progress: tienDo(50e9) });
  await nhip(5);
  await mod.pauseDownload('fl2va');
  phat('minimax://model-download', { state: 'paused', progress: tienDo(50e9) });
  await nhip(5);
  check('sau Pause: thẻ ở mặt «tạm dừng», nhớ 50 GB đã tải',
    S().fl2vaState === 'paused' && S().dlDownloadedBytes === 50e9);

  await mod.cancelDownload('fl2va');
  await nhip(30);
  check('sau Cancel: thẻ về «chưa cài» theo ĐĨA, không còn đứng ở «tạm dừng»',
    S().fl2vaState === 'notInstalled', `ra "${S().fl2vaState}"`);
  check('sau Cancel: sổ job tải được gỡ (dlPackage = null)', S().dlPackage === null);
  check('sau Cancel: byte «đã có» đo lại từ đĩa, về 0', S().fl2vaPresentBytes === 0, `ra ${S().fl2vaPresentBytes}`);
  check('sau Cancel: KHÔNG có mã lỗi nào bám vào thẻ', S().fl2vaErrorCode === null);

  await mod.cancelDownload('fl2va');
  await nhip(20);
  check('bấm Cancel LẦN HAI: NO_ACTIVE_DOWNLOAD là «đã xong», không phải thẻ đỏ',
    S().fl2vaState !== 'error' && S().fl2vaErrorCode === null, `${S().fl2vaState}/${S().fl2vaErrorCode}`);
  await mod.pauseDownload('fl2va');
  await nhip(20);
  check('bấm Pause khi không có lượt nào: cũng không đỏ',
    S().fl2vaState !== 'error' && S().fl2vaErrorCode === null, `${S().fl2vaState}/${S().fl2vaErrorCode}`);

  /* ══════════════════════════════════════════════════════════════════════════════════════
     E · BẢNG MÃ LỖI — mọi mã bridge C phát ra phải có một câu tiếng người RIÊNG
     ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nE · MÃ CỦA ENGINE THẬT ĐỀU CÓ CÂU RIÊNG');
  const preview = doc('src/minimax/components/PreviewPanel.tsx');
  const bridgeC = ['main.c', 'h3_adapter.c', 'protocol.c'].map((f) => doc('native/h3-bridge', f)).join('\n');
  const maBridge = [...new Set([...bridgeC.matchAll(/"([A-Z][A-Z0-9_]{4,})"/g)].map((m) => m[1]))]
    // `NO_ACTIVE_JOB` là câu trả lời cho một cú Cancel muộn — generateService nuốt êm, không vẽ.
    .filter((m) => m !== 'NO_ACTIVE_JOB');
  check(`đọc được bảng mã của bridge C (${maBridge.length} mã: ${maBridge.join(', ')})`, maBridge.length >= 4);
  for (const ma of maBridge) {
    check(`errorLabel có nhánh cho '${ma}'`, preview.includes(`'${ma}'`), 'rơi xuống câu chung «Something went wrong»');
  }
  check("mock nói ĐÚNG mã của engine ('H3_GENERATE_FAILED')",
    doc('src/minimax/services/mockAdapter.ts').includes("failGenerate('H3_GENERATE_FAILED')"),
    'mock nói tiếng khác engine là chỗ một nhánh chết trốn được cả gate');

  /* ══════════════════════════════════════════════════════════════════════════════════════
     F · ĐIỂM DANH NGUỒN — ba lời hứa chỉ đọc được bằng mắt trên mã Rust
     ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nF · ĐIỂM DANH NGUỒN');
  const rsDownload = doc('src-tauri/src/minimax/download.rs');
  const rsMinimax = doc('src-tauri/src/minimax.rs');
  const rsLib = doc('src-tauri/src/lib.rs');
  check('sổ tải model NHỚ kho đã bắt đầu (`SoTai::root`)', /pub root: Option<PathBuf>/.test(rsDownload));
  check('`huy` dọn theo kho đã nhớ, không theo kho hiện hành',
    /so\.root\.clone\(\)[\s\S]{0,200}don_dep_goi\(that\.as_deref\(\)\.unwrap_or\(root\)/.test(rsDownload));
  check('guard đổi chỗ chứa hỏi `dang_do` (gói Paused vẫn là còn dở)',
    /state\.dang_do\(\)/.test(rsMinimax) && !/if state\.is_busy\(\)/.test(rsMinimax));
  check('câu hộp thoại thoát app có nêu MiniMax', /MiniMax/.test(rsLib.split('confirm_quit_if_busy')[1] ?? ''));

  /* Bản vá 30/08 — ba lời hứa của nó chỉ đọc được trên nguồn Rust, và cả ba đều là THỨ TỰ
     (thứ mà không một phép jsdom nào nhìn thấy được). */
  const thanGenerate = rsMinimax.split('pub fn minimax_generate')[1]?.split('pub fn minimax_cancel_generate')[0] ?? '';
  check('`JobSong` mang bia mộ `huy` + cờ `da_gui`',
    /struct JobSong \{[\s\S]*?\bhuy: bool,[\s\S]*?\bda_gui: bool,[\s\S]*?\n\}/.test(rsMinimax));
  // So vị trí LỜI GỌI THẬT (`runtime.bridge.ensure_started(`), không so chuỗi trần: chú thích
  // ngay trên chỗ ghi sổ có nhắc tên hàm, và một phép so chuỗi trần sẽ đọc chú thích là mã.
  const iGhiSo = thanGenerate.indexOf('*job = Some(JobSong');
  const iSpawn = thanGenerate.indexOf('runtime.bridge.ensure_started(');
  check('sổ job ghi TRƯỚC `ensure_started` — cú huỷ về sớm phải tìm được chỗ cắm bia mộ',
    iGhiSo >= 0 && iSpawn >= 0 && iGhiSo < iSpawn,
    `ghi sổ ở ${iGhiSo}, spawn ở ${iSpawn} — ghi sổ sau cú spawn là bug 30/08 quay lại`);
  check('mọi đường thoát sớm sau khi ghi sổ đều đi qua `go_so_va_don` (không để busy ma)',
    (thanGenerate.match(/go_so_va_don\(/g) ?? []).length >= 2);
  check('cú huỷ đi qua `quyet_dinh_huy` — ba đường, không còn NO_ACTIVE_JOB mù',
    /let duong = \{[\s\S]{0,200}quyet_dinh_huy\(&mut so\)/.test(rsMinimax) &&
      /DuongHuy::CamBiaMo => Ok\(\(\)\)/.test(rsMinimax));
  /* TÁI NHẬP MUTEX LÀ MỘT CÚ TREO APP, KHÔNG PHẢI MỘT LỖI BIÊN DỊCH: dạng
     «match <hàm>(&mut runtime.job.lock()…)» giữ MutexGuard tạm sống tới hết câu `match`, và
     nhánh QuaBridge → `huy_qua_bridge` → `chot_huy_cung` khoá lại CHÍNH sổ ấy.
     Quét trên MÃ ĐÃ BỎ CHÚ THÍCH: chính chú thích cảnh báo trong `minimax.rs` chép lại dạng
     cấm ấy làm ví dụ, và một phép quét chuỗi trần đọc lời cảnh báo thành vi phạm (gate này đỏ
     đúng một lượt vì thế — 30/08). */
  const rsMinimaxMa = rsMinimax.replace(/^\s*\/\/.*$/gm, '');
  check('cú huỷ NHẢ khoá sổ trước khi rẽ nhánh (std Mutex không tái nhập)',
    !/match\s+\w+\(&mut runtime\.job\.lock\(\)/.test(rsMinimaxMa),
    'guard tạm sống hết câu match ⇒ nhánh QuaBridge tự khoá chính mình = treo app');

  /* Nhánh PHÓNG TO mắc ĐÚNG một bug ấy ở một khoảnh khác: sổ chỉ có mặt sau **ffprobe** (một
     tiến trình con thật) + phép thăm dò quyền ghi. Vá cùng ngày, cùng khuôn. */
  const rsPhongTo = doc('src-tauri/src/minimax/phongto.rs');
  const thanUpscale = rsPhongTo.split('pub fn minimax_upscale_start')[1]?.split('pub fn minimax_upscale_cancel')[0] ?? '';
  check('phóng to: khoảnh khởi động có bia mộ riêng (`KhoiDongPhongTo`)',
    /struct KhoiDongPhongTo/.test(rsPhongTo) && /fn cam_bia_mo_khoi_dong/.test(rsPhongTo));
  check('phóng to: mở khoảnh khởi động TRƯỚC ffprobe, và có RAII hạ cờ',
    thanUpscale.indexOf('mo_khoi_dong()') >= 0 &&
      thanUpscale.indexOf('mo_khoi_dong()') < thanUpscale.indexOf('probe_source_blocking') &&
      /GacKhoiDong\(&runtime\.upscale\.1/.test(thanUpscale));
  check('phóng to: bia mộ khởi động được rót vào `ViecPhongTo.huy` lúc ghi sổ',
    /huy: huy_som,/.test(thanUpscale) && /chot_khoi_dong\(luot_nay\)/.test(thanUpscale));
  check('phóng to: cú huỷ khi sổ trống thử bia mộ khởi động trước khi kêu NO_ACTIVE_JOB',
    /cam_bia_mo_khoi_dong\(\)[\s\S]{0,120}NO_ACTIVE_JOB/.test(rsPhongTo));

  /* ══════════════════════════════════════════════════════════════════════════════════════
     G · NỬA RUST — `cargo test --lib minimax::download` CHẠY THẬT
     ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nG · CARGO TEST --lib minimax');
  const PHEP_RUST: Array<[string, string]> = [
    ['download', 'may_trang_thai_mot_goi_mot_luc'],
    // Bug 5 của đầu file: huỷ phải dọn kho ĐÃ BẮT ĐẦU, không phải kho hiện hành.
    ['download', 'huy_don_dung_kho_da_bat_dau_chu_khong_kho_hien_hanh'],
    // Bug của mũi SĂN BUG 30/08 (tầng A-bis + F): cú huỷ về sớm phải cắm được bia mộ.
    ['minimax', 'huy_ve_som_cam_bia_mo_chu_khong_truot_vao_khoang_khong'],
    ['minimax', 'go_so_va_don_khong_giam_len_luot_khac'],
    // …và vế PHÓNG TO của cùng bản vá (khoảnh ffprobe).
    ['phongto', 'huy_trong_khoanh_khoi_dong_khong_truot_vao_khoang_khong'],
    ['phongto', 'gac_khoi_dong_ha_co_o_moi_duong_thoat'],
  ];
  for (const [nha, ten] of PHEP_RUST) {
    const nguon = nha === 'download' ? rsDownload : nha === 'phongto' ? rsPhongTo : rsMinimax;
    check(`phép Rust «${ten}» còn là #[test]`, new RegExp(`\\[test\\][\\s\\S]{0,40}fn ${ten}\\(`).test(nguon));
  }
  const env = { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}` };
  // Lọc `minimax` (không còn `minimax::download`): bản vá 30/08 đặt phép của nó ở `minimax::tests`,
  // và một bộ lọc hẹp hơn phạm vi phép cần chạy là đúng cách một phép mới thành phép mồ côi.
  const r = spawnSync('cargo', ['test', '--lib', 'minimax'], {
    cwd: join(APP, 'src-tauri'), env, encoding: 'utf8', timeout: 10 * 60 * 1000,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const ket = out.match(/test result: (ok|FAILED)\. (\d+) passed; (\d+) failed/);
  if (r.error) check(`chạy được cargo (${r.error.message})`, false);
  else if (ket === null) check(`cargo test in dòng kết quả — log cuối:\n${out.split('\n').slice(-8).join('\n')}`, false);
  else {
    check(`cargo test --lib minimax XANH (${ket[2]} đạt, ${ket[3]} trượt)`, ket[1] === 'ok' && Number(ket[3]) === 0);
    check(`chạy đủ ${PHEP_RUST.length} phép trở lên — ${ket[2]}`, Number(ket[2]) >= PHEP_RUST.length);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
     H · ĐỐI CHỨNG ÂM — bộ so sánh có răng
     ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nH · ĐỐI CHỨNG ÂM');
  // Nghi phạm «rò bộ nhớ khi generate nhiều lượt liên tiếp»: ba sổ trong RAM đều phải có TRẦN.
  const { HISTORY_LIMIT } = await import('../../src/minimax/store/useStore');
  for (let i = 0; i < HISTORY_LIMIT + 25; i += 1) {
    useStore.setState({ genStatus: 'generating' });
    S().completeGenerate(`/tmp/out/H3_tran-${i}.mp4`);
  }
  check(`${HISTORY_LIMIT + 25} lượt liên tiếp: history vẫn kẹp ở trần ${HISTORY_LIMIT}`,
    S().history.length === HISTORY_LIMIT, `${S().history.length} bản ghi`);
  check('… và Library dựng lại từ cùng nguồn nên cũng không phình',
    S().library.length <= HISTORY_LIMIT + S().upscales.length, `${S().library.length} thẻ`);
  check('gate bắt được một mã lỗi KHÔNG có nhánh nào', !preview.includes("'MA_KHONG_HE_TON_TAI'"));
  check('gate đã chạy đủ phép (không im lặng xanh)', dem > 25, `mới ${dem}`);

  console.log(`\n${hong.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${dem - hong.length}/${dem} phép thử\n`);
  if (hong.length > 0) {
    for (const d of hong) console.error(`  ✗ ${d}`);
    process.exit(1);
  }
  console.log('PASS MINIMAX_EVERY_RUN_HAS_AN_EXIT');
  console.log('PASS MINIMAX_CANCEL_IS_IDEMPOTENT');
  console.log('PASS MINIMAX_ERROR_CODES_ARE_THE_ENGINE_S');
}

await main();
process.exit(process.exitCode ?? 0);
