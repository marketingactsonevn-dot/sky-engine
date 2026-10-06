/**
 * GATE HÀNG CHỜ MINIMAX NHIỀU LƯỢT — `npm run check:minimax:hangcho` (HM-AI-16).
 *
 *   node scripts/retouch/run-vite.mjs scripts/minimax/verify-hang-cho.ts
 *
 * Sổ, thợ, luật xác sống, bia mộ, «lỗi một mục thì đi tiếp» là hàm THUẦN bên Rust và được
 * `cargo test minimax::hangcho` diễn đủ tổ hợp (A ghim các test ấy có mặt). Gate này canh phần
 * còn lại — chỗ hàng chờ chạm những thứ ĐÃ CÓ:
 *
 * A · TĨNH (Rust): MỘT đường sinh — thợ không có đường gọi bridge riêng, `minimax_generate` chỉ
 *     còn là vỏ của `nhan_viec_generate(…, None)`; 7 lệnh đăng ký; thoát app đóng cửa hàng chờ
 *     TRƯỚC khi giết bridge; sink + huỷ cưỡng chế báo hàng chờ SAU khi phát kết cục; thử lại chỉ
 *     là nút của Boss (thợ không tự chạy lại); sổ hàng chờ (có prompt) bị loại khỏi gói log.
 * B · SERVICE (jsdom + cửa IPC giả, khuôn `verify-ketcuc.ts` — service → host.ts → invoke/listen
 *     chạy THẬT, chỉ Rust là giả): IDENTITY yêu cầu của nút Tạo (ghim trường-theo-trường); thêm vào
 *     hàng chờ gửi ĐÚNG yêu cầu nút Tạo sẽ gửi và không đụng sân khấu/bản nháp; sân khấu nhận lượt
 *     thợ giao (thanh %, bản ghi lịch sử viết từ ảnh chụp CỦA MỤC, seed của mục); nhận lặp không
 *     đưa % về 0; kết cục chỉ có trong sổ (Rust từ chối sau khi gán lượt) vẫn đóng sân khấu; lượt
 *     tay bị BUSY vì thợ chen đúng khe không giết màn của lượt thợ (và bản ghi lịch sử vẫn có);
 *     cảnh nối đi đúng khổ của cha, F2V, không khung đầu tay; cha hỏng ⇒ từ chối không gọi Rust.
 * C · UI (React thật trong jsdom): nút ICON phụ cạnh TẠO VIDEO (không phải nút chính thứ hai),
 *     sáng cả khi đang sinh; nấc «Hàng đợi» ở dải đáy vẽ đúng thứ tự sổ, đúng bộ nút theo trạng
 *     thái; ngoài vỏ Tauri thì mờ kèm lý do.
 *
 * ĐỐI CHỨNG: mỗi nhóm có ít nhất một phép «phá thì phải đỏ» chạy tại chỗ (xem các dòng «đối
 * chứng»).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong } from '../cut/dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
g.window.scrollTo = () => {};
g.localStorage = g.window.localStorage;
if (typeof (g.crypto as { randomUUID?: unknown } | undefined)?.randomUUID !== 'function') {
  g.crypto = { randomUUID: () => `id-${Math.random().toString(36).slice(2)}` };
}

/* ── Cửa IPC giả: invoke + listen chạy THẬT qua @tauri-apps/api, chỉ Rust là kịch bản ─────── */
type Handler = (e: { event: string; id: number; payload: unknown }) => void;
const nguoiNghe = new Map<string, Handler[]>();
let idNghe = 1;
const goiLenh: Array<{ cmd: string; arg: Record<string, unknown> }> = [];
const kichBan: Record<string, (arg: Record<string, unknown>) => Promise<unknown>> = {};
const TAURI = {
  transformCallback: (cb: unknown) => cb,
  // Thẻ dải đáy (nấc Thư viện) đổi đường đĩa → asset:// lúc vẽ.
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
  invoke: async (cmd: string, arg: Record<string, unknown>) => {
    if (cmd === 'plugin:event|listen') {
      const ten = arg.event as string;
      const ds = nguoiNghe.get(ten) ?? [];
      ds.push(arg.handler as Handler);
      nguoiNghe.set(ten, ds);
      return idNghe++;
    }
    if (cmd === 'plugin:event|unlisten') return null;
    goiLenh.push({ cmd, arg });
    const f = kichBan[cmd];
    return f ? f(arg) : null;
  },
};
win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
win.__TAURI_INTERNALS__ = TAURI;
const ngoaiVo = () => { delete win.__TAURI_INTERNALS__; };
const trongVo = () => { win.__TAURI_INTERNALS__ = TAURI; };

function phat(kenh: string, payload: unknown): void {
  for (const h of nguoiNghe.get(kenh) ?? []) h({ event: kenh, id: 0, payload });
}
const nhip = (ms = 0) => new Promise((r) => setTimeout(r, ms));

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}
const giong = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   A · TĨNH — Rust
   ══════════════════════════════════════════════════════════════════════════════════════════ */
function phanA(): void {
  console.log('A · Rust: một đường sinh, đăng ký lệnh, thứ tự thoát/báo, không tự chạy lại');
  const hc = doc('src-tauri', 'src', 'minimax', 'hangcho.rs');
  const mm = doc('src-tauri', 'src', 'minimax.rs');
  const lib = doc('src-tauri', 'src', 'lib.rs');
  const vd = doc('src-tauri', 'src', 'vongdoi.rs');
  const hcMa = hc.split('#[cfg(test)]')[0].replace(/\/\/[^\n]*/g, '');

  check('thợ KHÔNG có đường gọi bridge/tiến trình riêng (không bridge.request · ensure_started · Command::new)',
    !/bridge\s*\.\s*request|ensure_started|Command::new|spawn_and_track/.test(hcMa));
  check('thợ giao việc qua ĐÚNG thân của nút Tạo (`CanhTho for AppHandle` → `super::nhan_viec_generate`)',
    /impl CanhTho for AppHandle[\s\S]*?super::nhan_viec_generate\(self, &rt, request, Some\(bao\)\)/.test(hcMa)
      && /canh\.giao\(request, &bao\)/.test(hcMa));
  const vo = /pub fn minimax_generate\([\s\S]*?\n\}/.exec(mm)?.[0] ?? '';
  check('`minimax_generate` chỉ còn là vỏ: `nhan_viec_generate(&app, &runtime, request, None)`',
    /nhan_viec_generate\(&app, &runtime, request, None\)/.test(vo) && vo.split('\n').length <= 8, `${vo.split('\n').length} dòng`);

  const LENH = ['list', 'add', 'run', 'cancel', 'remove', 'move', 'retry'].map((x) => `minimax_queue_${x}`);
  const handler = /generate_handler!\[([\s\S]*?)\]\)/.exec(lib)?.[1]?.replace(/\/\/[^\n]*/g, '') ?? '';
  const thieu = LENH.filter((l) => !handler.includes(`minimax::hangcho::${l}`));
  check('7 lệnh hàng chờ đăng ký trong generate_handler!', thieu.length === 0, thieu.join(', '));

  const shutdown = /pub fn shutdown\(&self\) \{([\s\S]*?)\n    \}/.exec(mm)?.[1] ?? '';
  const iDong = shutdown.indexOf('hang_cho.dong_cua()');
  const iBridge = shutdown.indexOf('bridge.shutdown()');
  check('thoát app: đóng cửa hàng chờ TRƯỚC khi giết bridge (không giao mục kế cho bridge đang chết)',
    iDong >= 0 && iBridge > iDong, `dong_cua@${iDong} · bridge@${iBridge}`);

  const sink = /fn sink_su_kien[\s\S]*?\n\}/.exec(mm)?.[0] ?? '';
  check('sink báo hàng chờ SAU khi phát kết cục lên kênh generate (frontend chốt bản ghi trước)',
    sink.indexOf('hangcho::bao_ket_cuc') > sink.indexOf('app.emit(KENH_GENERATE'), '');
  const cung = /fn chot_huy_cung[\s\S]*?\n\}/.exec(mm)?.[0] ?? '';
  check('huỷ cưỡng chế (watchdog 90 s) cũng báo hàng chờ, sau emit',
    cung.indexOf('hangcho::bao_ket_cuc') > cung.indexOf('app.emit(KENH_GENERATE'));

  const tho = /fn vong_tho[\s\S]*?\n\}/.exec(hcMa)?.[0] ?? '';
  check('thợ KHÔNG tự chạy lại một lượt hỏng (không `thu_lai`/vòng thử trong vòng thợ)',
    tho.length > 0 && !/thu_lai|retry/.test(tho));
  const thuLaiDung = [...hcMa.matchAll(/thu_lai\(/g)].length;
  check('`thu_lai` chỉ được gọi từ lệnh của Boss (`minimax_queue_retry`)', thuLaiDung === 2, `${thuLaiDung} chỗ (khai + lệnh)`);

  check('sổ hàng chờ (chở prompt đầy đủ) bị loại khỏi gói log như lịch sử MiniMax',
    /"minimax-history\.json" \| "minimax-queue\.json"/.test(vd));

  const TEST = [
    'xac_song_luc_nap_thanh_gian_doan_va_hang_tam_dung', 'tuan_tu_mot_luot_mot_luc_dung_thu_tu',
    'bridge_chet_giua_muc_2_thi_muc_2_hong_va_hang_di_tiep', 'canh_noi_doi_cha_xong_roi_lay_video_cua_cha',
    'canh_noi_cua_cha_bi_xoa_hoac_cha_bi_huy', 'ket_cuc_nhan_o_moi_trang_thai', 'huy_bia_mo_va_idempotent',
    'busy_tra_ve_cho_khong_tinh_la_hong', 'doi_cho_chi_giua_cac_muc_dang_cho', 'thu_lai_ve_cuoi_hang_va_xoa_co_luat',
    'them_muc_co_tran_va_cha_phai_ton_tai', 'so_ghi_atomic_doc_lai_va_file_hong_duoc_cat', 'day_wire_dung_chu_host_ts',
    // Vòng thợ THẬT trên luồng riêng với bridge giả (`CanhTho`):
    'vong_tho_bridge_chet_giua_muc_2_hang_di_tiep', 'vong_tho_canh_noi_lay_khung_cuoi_cua_cha_va_busy_khong_tinh_hong',
    'vong_tho_xac_song_trong_phien_roi_ket_cuc_muon_van_thang', 'vong_tho_tam_dung_luot_tay_va_dong_cua',
    'vong_tho_tu_choi_sau_gan_luot_trich_khung_hong_va_huy_luot_dang_chay', 'vong_tho_bia_mo_truoc_khi_co_request_id',
  ];
  const thieuTest = TEST.filter((t) => !new RegExp(`fn ${t}\\(`).test(hc));
  check(`cargo test ghim ${TEST.length} phép (13 luật thuần của sổ + 6 phép vòng thợ thật với bridge giả)`,
    thieuTest.length === 0, thieuTest.join(', '));
  check('mở app thì hàng LUÔN tạm dừng (`chua_xac_song` đặt running = false)',
    /fn chua_xac_song[\s\S]*?so\.running = false/.test(hcMa));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   B · SERVICE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Mục sổ giả, đúng khuôn serde camelCase của `MucHangCho`. */
function mucSo(id: string, state: string, extra: Record<string, unknown> = {}, request?: Record<string, unknown>) {
  return {
    id, createdAt: 1, state, cancelRequested: false,
    request: request ?? {
      mode: 't2v', prompt: `prompt ${id}`, firstFrame: null, lastFrame: null, references: [],
      width: 1344, height: 768, frames: 121, steps: 10, denoiseReuse: 1, ditLayers: 50,
      renderWidth: 0, renderHeight: 0, seed: '', memoryMode: 'fast',
    },
    snapshot: {
      mode: 't2v', prompt: `prompt ${id}`, width: 1344, height: 768, frames: 121, preset: 'balanced',
      memoryMode: 'fast', firstFrameName: null, lastFrameName: null, references: [],
    },
    ...extra,
  };
}

export async function main(): Promise<void> {
  phanA();

  console.log('\nB · service: identity, thêm, sân khấu nhận lượt thợ, kết cục, cảnh nối');
  const gen = await import('../../src/minimax/services/generateService');
  const hcs = await import('../../src/minimax/services/hangChoService');
  const { useStore } = await import('../../src/minimax/store/useStore');
  const { PRESETS } = await import('../../src/minimax/core/presets');
  const S = () => useStore.getState();

  kichBan.minimax_status = async () => ({
    engine: 'ready', bridgeRunning: false, generating: false, physicalRamGb: 128,
    recommendedMemoryMode: 'fast', outputDir: '/tmp/out', pinnedRevision: 'x', bridgePath: '/tmp/b',
  });
  let so: any = { version: 1, running: false, items: [] };
  kichBan.minimax_queue_list = async () => so;
  kichBan.minimax_queue_add = async (a) => {
    const it = a.item as any;
    so = { ...so, items: [...so.items, { ...mucSo(`q${so.items.length + 1}`, 'pending'), request: it.request, snapshot: it.snapshot, ...(it.chainFrom ? { chainFrom: it.chainFrom } : {}) }] };
    return so;
  };
  gen.initGenerateService();
  hcs.initHangChoService();
  await nhip(10);
  check('mở workspace: hỏi sổ Rust một lần + treo tai nghe `minimax://queue`',
    goiLenh.some((l) => l.cmd === 'minimax_queue_list') && (nguoiNghe.get('minimax://queue')?.length ?? 0) === 1);
  hcs.initHangChoService();
  check('init lần hai (StrictMode/mở lại workspace) không treo tai nghe thứ hai',
    (nguoiNghe.get('minimax://queue')?.length ?? 0) === 1);

  /* B1 — IDENTITY yêu cầu của nút Tạo: ghim TRƯỜNG-THEO-TRƯỜNG theo bản trước khi tách hàm. */
  S().setPrompt('dâu rể đi dưới hàng cây');
  S().setSeed('123');
  let reqTao: any = null;
  kichBan.minimax_generate = async (a) => { reqTao = a.request; return { requestId: 'g1-1', outputPath: '/tmp/out/a.mp4', seed: '123' }; };
  await gen.startGenerate();
  const chupTao = S().genSnapshot;
  const p = PRESETS[S().preset];
  const mongDoi = {
    mode: 't2v', prompt: 'dâu rể đi dưới hàng cây', firstFrame: null, lastFrame: null, references: [],
    width: chupTao?.width, height: chupTao?.height, frames: chupTao?.frames,
    steps: p.steps, denoiseReuse: p.denoiseReuse, ditLayers: p.ditLayers,
    renderWidth: 0, renderHeight: 0, seed: '123', memoryMode: S().memoryMode,
  };
  check('IDENTITY: yêu cầu nút Tạo gửi xuống trùng từng trường với bản trước HM-AI-16',
    giong(reqTao, mongDoi), JSON.stringify(reqTao));
  phat('minimax://generate', { type: 'done', requestId: 'g1-1', outputPath: '/tmp/out/a.mp4', seed: 123, elapsedMs: 1 });
  S().resetGeneration();

  /* B2 — thêm vào hàng chờ = đúng yêu cầu nút Tạo sẽ gửi; sân khấu + bản nháp không đổi. */
  goiLenh.length = 0;
  const truocThem = { status: S().genStatus, prompt: S().prompt, seed: S().seed };
  const ma = await hcs.themVaoHangCho(null);
  const lenhThem = goiLenh.find((l) => l.cmd === 'minimax_queue_add');
  const item = lenhThem?.arg.item as any;
  check('«Thêm vào hàng chờ» gửi đúng MỘT lệnh minimax_queue_add, không minimax_generate',
    ma === null && goiLenh.filter((l) => l.cmd === 'minimax_queue_add').length === 1
      && !goiLenh.some((l) => l.cmd === 'minimax_generate'), String(ma));
  check('… yêu cầu cất xuống sổ TRÙNG yêu cầu nút Tạo (một bộ dựng `dungRequest`)',
    giong(item?.request, mongDoi), JSON.stringify(item?.request));
  check('… ảnh chụp đi kèm = `chupHienTai()` (cùng hàm chụp của nút Tạo), chainFrom = null',
    giong(item?.snapshot, S().chupHienTai()) && item?.chainFrom === null);
  check('… sân khấu và bản nháp KHÔNG đổi (Boss gõ tiếp cảnh sau ngay được)',
    S().genStatus === truocThem.status && S().prompt === truocThem.prompt && S().seed === truocThem.seed);
  check('… sổ trả về đã vào store (bản sao chỉ đọc)', S().hangCho?.items.length === 1);

  S().setPrompt('');
  goiLenh.length = 0;
  const maRong = await hcs.themVaoHangCho(null);
  check('bản nháp chưa hợp lệ (prompt trống) ⇒ trả mã PROMPT_EMPTY, KHÔNG gọi Rust',
    maRong === 'PROMPT_EMPTY' && goiLenh.length === 0, String(maRong));
  S().setPrompt('cảnh hai: nhẫn cưới cận cảnh');

  ngoaiVo();
  const maNgoai = await hcs.themVaoHangCho(null);
  trongVo();
  check('ngoài vỏ Tauri ⇒ NOT_DESKTOP (không có hàng chờ giả)', maNgoai === 'NOT_DESKTOP');

  /* B3 — thợ giao lượt: sân khấu nhận như vừa bấm Tạo. */
  const mucChay = mucSo('q7', 'running', { requestId: 'g9-9', seed: '777', startedAt: 5000 });
  (mucChay.snapshot as any).prompt = 'prompt của MỤC (không phải bản nháp)';
  (mucChay.snapshot as any).width = 768;
  (mucChay.snapshot as any).height = 1344;
  phat('minimax://queue', { version: 1, running: true, items: [mucChay] });
  check('thợ giao lượt ⇒ sân khấu sang «đang sinh», ảnh chụp = ảnh chụp CỦA MỤC, seed của mục, mốc của mục',
    S().genStatus === 'generating' && S().genSnapshot?.prompt === 'prompt của MỤC (không phải bản nháp)'
      && S().genSeed === '777' && S().genStartedAt === 5000);
  check('… bản nháp đang soạn KHÔNG bị đụng', S().prompt === 'cảnh hai: nhẫn cưới cận cảnh');
  phat('minimax://generate', { type: 'progress', requestId: 'g9-9', phase: 'denoise', completed: 5, total: 10 });
  const pct = S().genPercent;
  check('tiến độ của requestId thợ giao về được thanh %', pct > 0, `${pct}%`);
  phat('minimax://queue', { version: 1, running: true, items: [{ ...mucChay, cancelRequested: false }] });
  check('sổ phát lại giữa lượt (nhận lặp) KHÔNG đưa % về 0', S().genPercent === pct, `${S().genPercent}%`);
  const soLichSu = S().history.length;
  phat('minimax://generate', { type: 'done', requestId: 'g9-9', outputPath: '/tmp/out/q7.mp4', seed: 777, elapsedMs: 1 });
  const banGhi = S().history[0];
  check('xong ⇒ MỘT bản ghi lịch sử, viết từ ảnh chụp CỦA MỤC (prompt, khổ) + seed của mục',
    S().history.length === soLichSu + 1 && banGhi?.prompt === 'prompt của MỤC (không phải bản nháp)'
      && banGhi?.width === 768 && banGhi?.height === 1344 && banGhi?.seed === '777' && banGhi?.outputPath === '/tmp/out/q7.mp4',
    JSON.stringify({ p: banGhi?.prompt, w: banGhi?.width, s: banGhi?.seed }));
  phat('minimax://queue', { version: 1, running: true, items: [{ ...mucChay, state: 'done', outputPath: '/tmp/out/q7.mp4' }] });
  check('sổ báo «done» SAU event done: không ghi bản ghi thứ hai', S().history.length === soLichSu + 1);

  /* B4 — kết cục chỉ có trong sổ (Rust từ chối sau khi đã gán lượt: bridge không spawn được). */
  const mucHong = mucSo('q8', 'running', { requestId: 'g10-1', seed: '1', startedAt: 6000 });
  phat('minimax://queue', { version: 1, running: true, items: [mucHong] });
  check('lượt thứ hai của đêm được nhận (sân khấu đang «đã xong» cảnh trước)', S().genStatus === 'generating');
  phat('minimax://queue', { version: 1, running: true, items: [{ ...mucHong, state: 'failed', errorCode: 'H3_BRIDGE_MISSING' }] });
  check('sổ nói mục hỏng mà kênh generate im lặng ⇒ sân khấu KHÔNG kẹt «đang sinh»: lỗi đúng mã',
    S().genStatus === 'error' && S().genError === 'H3_BRIDGE_MISSING', `${S().genStatus} ${S().genError}`);
  phat('minimax://generate', { type: 'done', requestId: 'g10-1', outputPath: '/x.mp4', seed: 1, elapsedMs: 1 });
  check('… event lạc của lượt đã chốt bị bỏ (không bản ghi ma)', S().history.length === soLichSu + 1);

  /* B5 — lượt TAY bấm đúng khe thợ vừa nhận việc: Rust trả BUSY cho lượt tay. */
  S().resetGeneration();
  let thaBusy: (() => void) | null = null;
  kichBan.minimax_generate = async () => {
    await new Promise<void>((r) => { thaBusy = r; });
    throw { code: 'BUSY', detail: 'đang có một lượt generate chạy' };
  };
  const tay = gen.startGenerate();
  await nhip(0);
  const mucChen = mucSo('q9', 'running', { requestId: 'g11-1', seed: '9', startedAt: 7000 });
  phat('minimax://queue', { version: 1, running: true, items: [mucChen] });
  (thaBusy as unknown as () => void)();
  await tay;
  check('lượt tay bị BUSY vì thợ chen đúng khe ⇒ sân khấu vẫn là lượt thợ (không «lỗi BUSY» giết màn)',
    S().genStatus === 'generating' && S().genSnapshot?.prompt === 'prompt q9', `${S().genStatus} ${S().genError}`);
  phat('minimax://generate', { type: 'done', requestId: 'g11-1', outputPath: '/tmp/out/q9.mp4', seed: 9, elapsedMs: 1 });
  check('… và lượt thợ xong vẫn có bản ghi lịch sử', S().history[0]?.outputPath === '/tmp/out/q9.mp4');

  /* B6 — nút Dừng trên sân khấu khi đang chạy lượt thợ = đường Dừng thường. */
  const mucDung = mucSo('q10', 'running', { requestId: 'g12-1', seed: '1', startedAt: 8000 });
  phat('minimax://queue', { version: 1, running: true, items: [mucDung] });
  goiLenh.length = 0;
  await gen.cancelRun();
  check('bấm Dừng khi sân khấu đang giữ lượt thợ ⇒ minimax_cancel_generate (đường Dừng thường)',
    goiLenh.some((l) => l.cmd === 'minimax_cancel_generate') && S().genStatus === 'cancelling');
  phat('minimax://generate', { type: 'cancelled', requestId: 'g12-1' });
  check('… engine xác nhận huỷ ⇒ sân khấu «đã huỷ»', S().genStatus === 'cancelled');

  /* B7 — cảnh nối: khổ của cha, F2V, không khung đầu tay; cha hỏng ⇒ từ chối không gọi Rust. */
  so = { version: 1, running: false, items: [mucSo('cha', 'done', { outputPath: '/tmp/out/cha.mp4' }), mucSo('hong', 'failed', { errorCode: 'X' })] };
  hcs.apSo(so);
  S().setModeTab('f2v');
  S().setFirstFrame('/anh/tay.png');
  S().setAspect('9:16');
  goiLenh.length = 0;
  const maNoi = await hcs.themVaoHangCho('cha');
  const itNoi = goiLenh.find((l) => l.cmd === 'minimax_queue_add')?.arg.item as any;
  check('cảnh nối: F2V, KHÔNG mang khung đầu tay (Rust điền khung cuối thật của cha lúc tới lượt)',
    maNoi === null && itNoi?.request.mode === 'i2v' && itNoi?.request.firstFrame === null
      && itNoi?.request.lastFrame === null && itNoi?.request.references.length === 0, String(maNoi));
  check('… đi ĐÚNG khổ của cha dù bản nháp đang 9:16 (h3 kéo giãn khung đầu — khác khổ là méo)',
    itNoi?.request.width === 1344 && itNoi?.request.height === 768
      && itNoi?.snapshot.width === 1344 && itNoi?.snapshot.height === 768 && itNoi?.chainFrom === 'cha',
    `${itNoi?.request.width}×${itNoi?.request.height}`);
  goiLenh.length = 0;
  const maChaHong = await hcs.themVaoHangCho('hong');
  check('nối từ một cảnh đã hỏng ⇒ BAD_CHAIN, không gọi Rust', maChaHong === 'BAD_CHAIN' && goiLenh.length === 0);
  /* Đối chứng âm cho phép «đúng khổ của cha»: bản nháp ĐANG khác khổ cha — nếu phép trên chỉ đọc
     khổ bản nháp thì nó đã đỏ. */
  check('đối chứng: khổ bản nháp hiện tại KHÁC khổ cha (phép trên có phân biệt được)',
    S().requestDraft().width !== 1344);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     C · UI
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nC · UI: nút cạnh TẠO VIDEO, nấc Hàng đợi, ngoài vỏ mờ có lý do');
  const React = await import('react');
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { CreateAction } = await import('../../src/minimax/components/CreateAction');
  const { MiniMaxFooter } = await import('../../src/minimax/components/MiniMaxFooter');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string) => translate(getLang(), s);

  S().resetGeneration();
  S().setModeTab('t2v');
  S().setAspect('16:9');
  S().setPrompt('cảnh ba');
  S().setPackageState('fl2va', 'ready');
  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.Fragment, null,
      React.createElement(CreateAction), React.createElement(MiniMaxFooter)));
  });
  const nutThem = () => host.querySelector<HTMLButtonElement>('[data-minimax-them-hang-cho]');
  const nutChinh = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
    .filter((b) => String(b.className).split(/\s+/).includes('bg-brand'));
  check('nút «Thêm vào hàng chờ» có mặt cạnh TẠO VIDEO, có tên khả truy cập',
    nutThem() !== null && nutThem()?.getAttribute('aria-label') === t('Add to queue'));
  check('… là nút PHỤ: vẫn đúng một nút bg-brand trong chân ghim', nutChinh().length === 1
    && nutChinh()[0]?.hasAttribute('data-minimax-tao') === true, `${nutChinh().length}`);
  check('… đứng CÙNG HÀNG với nút chính (không thêm hàng vào chân ghim)',
    nutThem()?.parentElement === host.querySelector('[data-minimax-tao]')?.parentElement);
  await act(async () => { S().beginGenerate(); });
  check('đang sinh: TẠO VIDEO mờ nhưng «Thêm vào hàng chờ» vẫn sáng (xếp cảnh kế lúc cảnh này chạy)',
    (host.querySelector('[data-minimax-tao]') as HTMLButtonElement | null)?.disabled === true && nutThem()?.disabled === false);
  await act(async () => { S().resetGeneration(); S().setPrompt(''); });
  check('bản nháp chưa hợp lệ ⇒ nút mờ, title nói lý do', nutThem()?.disabled === true
    && (nutThem()?.title ?? '') === t('Write a prompt first.'), nutThem()?.title ?? '');
  await act(async () => { S().setPrompt('cảnh ba'); });
  const { useStore: useHost } = await import('../../src/store/useStore');
  const soToast = useHost.getState().toasts.length;
  goiLenh.length = 0;
  await act(async () => { nutThem()?.click(); await nhip(5); });
  const toastMoi = useHost.getState().toasts.slice(soToast);
  check('bấm nút ⇒ đúng MỘT lệnh minimax_queue_add + toast xác nhận của vỏ app (dải đáy có thể đang ở nấc khác)',
    goiLenh.filter((l) => l.cmd === 'minimax_queue_add').length === 1 && toastMoi.length === 1
      && toastMoi[0]?.tone === 'ok' && toastMoi[0]?.text.startsWith(t('Added to the queue — {n} waiting.').split('{n}')[0]),
    JSON.stringify(toastMoi.map((x) => x.text)));

  /* Dải đáy: nấc Hàng đợi. */
  const nacQueue = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === t('Queue'));
  check('dải đáy có nấc «Hàng đợi»', nacQueue !== undefined);
  so = {
    version: 1, running: true, items: [
      mucSo('a', 'done', { outputPath: '/tmp/out/a.mp4', requestId: 'r-a' }),
      mucSo('b', 'running', { requestId: 'r-b', startedAt: 1 }),
      mucSo('c', 'pending'),
      mucSo('d', 'pending', { chainFrom: 'b' }),
      mucSo('e', 'failed', { errorCode: 'BRIDGE_DIED', requestId: 'r-e' }),
      mucSo('f', 'interrupted', { errorCode: 'INTERRUPTED', requestId: 'r-f' }),
    ],
  };
  await act(async () => { hcs.apSo(so); nacQueue?.click(); });
  const dai = host.querySelector('[data-minimax-strip-queue]');
  check('nấc Hàng đợi: dải vẽ nút Chạy/Tạm dừng + dòng đếm theo trạng thái',
    dai !== null && (dai.textContent ?? '').includes(t('Pause the queue')), dai?.textContent ?? '');
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-minimax-footer-expand]')?.click(); });
  const hang = [...host.querySelectorAll<HTMLElement>('[data-minimax-queue-row]')];
  check('ngăn mở rộng: đúng 6 hàng theo ĐÚNG thứ tự sổ Rust',
    hang.length === 6 && hang.map((h) => h.getAttribute('data-minimax-queue-row')).join(',') === 'done,running,pending,pending,failed,interrupted',
    hang.map((h) => h.getAttribute('data-minimax-queue-row')).join(','));
  check('cảnh nối ghi «nối từ #2»', (hang[3]?.textContent ?? '').includes(t('continues from #{n}').replace('{n}', '2')));
  check('mục hỏng/gián đoạn có nút Thử lại; mục chờ/đang chạy KHÔNG',
    hang[4]?.querySelector('[data-minimax-queue-retry]') !== null && hang[5]?.querySelector('[data-minimax-queue-retry]') !== null
      && hang[1]?.querySelector('[data-minimax-queue-retry]') === null && hang[2]?.querySelector('[data-minimax-queue-retry]') === null);
  check('mục chờ/đang chạy có nút Huỷ; mục đang chạy KHÔNG có nút Xoá',
    hang[1]?.querySelector('[data-minimax-queue-cancel]') !== null && hang[2]?.querySelector('[data-minimax-queue-cancel]') !== null
      && ![...(hang[1]?.querySelectorAll('button') ?? [])].some((b) => b.getAttribute('aria-label') === t('Remove from queue')));
  check('mục gián đoạn nói câu tiếng người (app tắt giữa lượt)',
    (hang[5]?.textContent ?? '').includes(t('The app was closed during this run — the partial video was not kept.')));
  goiLenh.length = 0;
  kichBan.minimax_queue_retry = async () => so;
  await act(async () => { hang[4]?.querySelector<HTMLButtonElement>('[data-minimax-queue-retry]')?.click(); await nhip(0); });
  check('bấm Thử lại ⇒ đúng lệnh minimax_queue_retry với id mục', giong(goiLenh.map((l) => [l.cmd, l.arg.id]), [['minimax_queue_retry', 'e']]),
    JSON.stringify(goiLenh.map((l) => l.cmd)));

  /* Ngoài vỏ: mờ kèm lý do. */
  await act(async () => { root.unmount(); });
  ngoaiVo();
  const host2: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  await act(async () => { root2.render(React.createElement(CreateAction)); });
  const nut2 = host2.querySelector<HTMLButtonElement>('[data-minimax-them-hang-cho]');
  check('ngoài vỏ Tauri: nút mờ, title nói «chỉ chạy trên bản cài»',
    nut2?.disabled === true && nut2?.title === t('The queue runs in the desktop app.'), nut2?.title ?? '');
  await act(async () => { root2.unmount(); });
  trongVo();

  console.log(`\n${dem - hong.length}/${dem} phép`);
  if (hong.length > 0) throw new Error(`check:minimax:hangcho ĐỎ — ${hong.length} phép hỏng`);
  console.log('PASS MINIMAX_QUEUE');
}
