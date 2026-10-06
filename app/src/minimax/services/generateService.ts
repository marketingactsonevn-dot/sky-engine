/**
 * GENERATE SERVICE — the ONLY caller of host.ts for the generate branch.
 *
 * Cùng tầng bậc với modelService: component → service → host.ts → Rust → sky-h3-bridge.
 * Component không biết tên lệnh; store không biết Promise — service là nơi hai thế giới gặp.
 *
 * OUTSIDE THE TAURI SHELL (the 5174 build, the gates' jsdom, mmDemo): every action falls back to
 * a PURE STATE TRANSITION in the store — the mock behaviour, kept ON PURPOSE so the UI can be
 * reviewed without the engine. Inside the Tauri shell: NO fake path at all — the stage shows only
 * what the bridge says.
 *
 * PHẦN TRĂM TIẾN ĐỘ — ĐỔI 28/08 (mũi H3, ca của Đại ca). Bản cũ vẽ «phần trăm CỦA PHA HIỆN
 * TẠI» với lý lẽ «trọng số đắp từ đoán mò còn tệ hơn». Lý lẽ ấy đúng phần «đoán mò» và sai phần
 * kết luận: hậu quả ĐO ĐƯỢC là thanh chạm **100%** khi lượt render mới đi được 82% thời gian,
 * rồi tụt xuống «audio VAE 14%». Đại ca thấy 100%, thấy một tấm ảnh như đã xong, bấm phát không
 * được, và mười lăm phút sau nhận một câu thất bại. Một thanh nhảy giữa pha không chỉ khó nhìn —
 * nó khiến người dùng tin việc đã xong.
 *
 * Nay trọng số KHÔNG đoán: `core/phases.ts` giữ bảng nấc theo đúng thứ tự h3 chạy, với tỉ lệ lấy
 * từ NHẬT KÝ MỘT LƯỢT THẬT (1344×768 · 124 frame · 10 bước — xem số đo trong file đó). Thanh
 * đơn điệu, không bao giờ chạm 100% trước sự kiện `done`.
 */

import { useStore } from '../store/useStore';
import { PRESETS, RENDER_CANVAS_OFF } from '../core/presets';
import { overallPercent } from '../core/phases';
import { validateRequest } from '../core/validation';
import * as host from '../host';
import type { MiniMaxGenerateEvent, MiniMaxGenerateRequest } from '../host';
import type { MiniMaxGenSnapshot, MiniMaxRequestDraft } from '../core/types';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHỞI ĐỘNG — hỏi engine status + treo tai nghe event, idempotent (khuôn initModelService)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

let daKhoiDong = false;
/** requestId của lượt ĐANG chạy — event mang id lạ (job đời trước, bridge restart) bị bỏ. */
let requestDangChay: string | null = null;
/**
 * Event KẾT CỤC về SỚM hơn lời resolve của lệnh IPC (bridge fail tức thì — model hỏng layout —
 * trong lúc promise generate còn trên dây IPC): chưa biết requestId thì chưa dám vẽ, nhưng
 * vứt là UI kẹt «đang tạo» mãi. Giữ lại MỘT event, startGenerate đối chiếu id rồi phát lại.
 */
let ketCucVeSom: MiniMaxGenerateEvent | null = null;
/** Phần trăm TỔNG của lượt đang chạy — `overallPercent` cần nó để giữ tính đơn điệu. */
let phanTramTruoc = 0;

/**
 * Lượt chạy CÓ THỂ nhận một kết cục ở hai trạng thái, không phải một (bug săn được 28/08).
 *
 * `beginGenerate()` bật `generating` NGAY lúc bấm, còn lời hồi đáp của `minimax_generate` thì
 * về sau cả một khoảnh: lệnh ấy khám gói model trên đĩa, thăm dò quyền ghi, rồi SPAWN
 * sky-h3-bridge — trên máy nguội là hàng trăm mili-giây tới vài giây. Nút **Cancel** sống trong
 * đúng khoảnh đó (`PreviewPanel` vẽ nó ngay khi `busy`), nên người dùng bấm được, và trạng thái
 * lúc kết cục về là `cancelling` chứ không còn là `generating`.
 *
 * Bản trước chỉ cất kết cục khi trạng thái đúng bằng `generating`. Hậu quả đo được: bấm Generate
 * rồi bấm Cancel ngay, engine dừng thật và phát `cancelled` trước khi promise IPC kịp về →
 * `requestDangChay` vẫn `null` nên event bị BỎ, và không còn event nào nữa để cứu. Màn hình đứng
 * ở «CANCELLING…» VĨNH VIỄN: nút Cancel đã mờ, nút Generate cũng khoá theo `busy` — cả workspace
 * chết cho tới khi khởi động lại app. Ba trong năm ca (cancelled/error/done) sập theo đúng đường
 * ấy; gate `check:minimax:ketcuc` diễn lại cả năm. Luật rút ra: `docs/BAY-NATIVE.md` §N1.
 */
function dangChoKetCuc(trangThai: string): boolean {
  return trangThai === 'generating' || trangThai === 'cancelling';
}

export function initGenerateService(): void {
  if (daKhoiDong) return;
  daKhoiDong = true;
  if (!host.isTauri()) return;

  void refreshEngineStatus();
  void host.onGenerateEvent(onEvent);
}

/** Ask the engine state (bridge present? machine RAM?) — called once when the workspace opens. */
export async function refreshEngineStatus(): Promise<void> {
  if (!host.isTauri()) return;
  const st = useStore.getState();
  try {
    const status = await host.engineStatus();
    st.setEngineStatus(status.engine === 'ready' ? 'ready' : 'missing');
    // Current output folder — SettingsPanel shows the real path from Rust.
    st.setOutputDir(status.outputDir);
    // Fast/Low suggestion from machine RAM — ONLY a starting value, and set only while the user
    // has not touched it (memoryMode still holds the store default 'fast').
    if (status.recommendedMemoryMode === 'lowMemory' && useStore.getState().memoryMode === 'fast') {
      st.setMemoryMode('lowMemory');
    }
  } catch (e) {
    // Không hỏi được Rust thì engine coi như thiếu — UI nói thật thay vì đèn xanh bịa.
    console.error('[minimax] minimax_status hỏng:', host.errorCodeOf(e));
    st.setEngineStatus('missing');
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   EVENT BRIDGE → STORE — mỗi nhánh một action, mọi guard trạng thái nằm sẵn trong store
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function onEvent(evt: MiniMaxGenerateEvent): void {
  const st = useStore.getState();
  // Kết cục về trước khi startGenerate kịp biết requestId — giữ lại cho nó đối chiếu (xem
  // chú thích ketCucVeSom). Chỉ khi đang generating: ngoài lượt sống thì đúng là event ma.
  if (
    requestDangChay === null &&
    (evt.type === 'done' || evt.type === 'cancelled' || evt.type === 'error') &&
    dangChoKetCuc(st.genStatus)
  ) {
    ketCucVeSom = evt;
    return;
  }
  switch (evt.type) {
    case 'ready':
      return; // bridge chào — không có gì để vẽ
    case 'status':
      // Nguồn sự thật duy nhất của «model còn trong RAM» (nút Release Memory mở theo đây).
      // `modelBytes` là RAM THẬT của tiến trình bridge (phys_footprint) — xem `memLoadedBytes`.
      st.setMemLoaded(evt.loaded, evt.modelBytes ?? 0);
      return;
    case 'progress': {
      if (evt.requestId !== requestDangChay) return;
      phanTramTruoc = overallPercent(evt.phase, evt.completed, evt.total, phanTramTruoc);
      st.updateProgress(phanTramTruoc, evt.phase);
      return;
    }
    case 'preview': {
      if (evt.requestId !== requestDangChay) return;
      // BMP trên đĩa → asset:// URL webview hiện được; convert là async nên soi lại id sau await.
      void host.toFileSrc(evt.path).then((url) => {
        if (evt.requestId === requestDangChay) useStore.getState().setPreviewPath(url);
      });
      return;
    }
    case 'done': {
      if (evt.requestId !== requestDangChay) return;
      requestDangChay = null;
      // Fast mode keeps the model in RAM after the run; Low Memory keeps nothing significant.
      // A provisional flag so the button responds at once; the REAL number follows through the
      // `status` event Rust requests when the job settles (see `hoi_trang_thai` in minimax.rs) —
      // the old number is never kept.
      st.setMemLoaded(useStore.getState().memoryMode === 'fast');
      st.completeGenerate(evt.outputPath);
      return;
    }
    case 'cancelled': {
      if (evt.requestId !== requestDangChay) return;
      requestDangChay = null;
      st.markCancelled();
      return;
    }
    case 'error': {
      if (evt.requestId !== requestDangChay) return;
      requestDangChay = null;
      console.error(`[minimax] generate lỗi ${evt.code}: ${evt.message}`);
      st.failGenerate(evt.code);
      return;
    }
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ACTIONS — Generate / Cancel / Release Memory / mở output
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Bấm GENERATE. Nút đã tự khoá theo validateRequest + gói model, đây là lưới cuối:
 * draft sai thì đứng yên (không đổi state — nút mờ là lời giải thích, không cần lỗi thứ hai).
 */
export async function startGenerate(): Promise<void> {
  const st = useStore.getState();
  const draft = st.requestDraft();
  if (validateRequest(draft).length > 0) return;

  /* ẢNH CHỤP LÀ MỘT VẬT DUY NHẤT (12/09). `beginGenerate` đóng băng thông số của lượt và TRẢ
     LẠI chính ảnh chụp ấy; request dựng TỪ NÓ, không tính lại `ASPECT_SIZES`/`frameCountForSeconds`
     lần thứ hai. Trước đây service tính một bộ cho request còn store tính một bộ khác cho bản
     ghi — hai vật mang cùng một sự thật, và chúng đã lệch nhau thật (bản ghi sai ghi xuống đĩa
     khi người dùng đổi tỉ lệ giữa lượt). Đóng băng ĐỒNG BỘ ngay lúc bấm, trước mọi `await`:
     nhánh `ketCucVeSom` phát lại event NGAY trong hàm này, nên sau `await` là đã muộn. */
  const chup = st.beginGenerate();
  phanTramTruoc = 0; // lượt mới bắt đầu lại từ 0 — tính đơn điệu chỉ trong PHẠM VI một lượt
  if (!host.isTauri()) return; // ngoài vỏ: máy trạng thái chạy, không byte nào đi đâu (mock cũ)

  const request = dungRequest(chup, draft);
  try {
    ketCucVeSom = null;
    const accepted = await host.generate(request);
    requestDangChay = accepted.requestId;
    // Seed thật (Rust bốc khi ô trống) — history ghi con số tái lập được, không ghi ''.
    useStore.getState().setGenSeed(accepted.seed);
    // Kết cục đã về trong lúc promise còn trên dây? Phát lại cho đúng lượt này. (Ép kiểu vì
    // TS còn giữ narrowing `null` từ trước await — handler event đã có thể ghi đè giữa chừng.)
    const som = ketCucVeSom as MiniMaxGenerateEvent | null;
    ketCucVeSom = null;
    if (som !== null && 'requestId' in som && som.requestId === accepted.requestId) {
      onEvent(som);
    }
  } catch (e) {
    ketCucVeSom = null;
    // HM-AI-16: hàng chờ Rust đã giao một lượt vào đúng khe µs giữa cú bấm và lời từ chối BUSY
    // này, và sân khấu đã NHẬN lượt ấy (`nhanLuotHangCho`). Đánh lỗi lúc này là giết màn của một
    // lượt đang chạy thật — và `completeGenerate` về sau bị chặn ⇒ mất bản ghi lịch sử.
    if (requestDangChay !== null) return;
    useStore.getState().failGenerate(host.errorCodeOf(e));
  }
}

/**
 * ẢNH CHỤP + BẢN NHÁP → YÊU CẦU XUỐNG RUST — MỘT hàm cho nút Tạo lẫn hàng chờ (HM-AI-16).
 * Tách nguyên văn từ `startGenerate` (không đổi một trường): hàng chờ cất đúng cái nút Tạo sẽ gửi,
 * không có bản dựng thứ hai để lệch nhau.
 */
export function dungRequest(chup: MiniMaxGenSnapshot, draft: MiniMaxRequestDraft): MiniMaxGenerateRequest {
  const preset = PRESETS[chup.preset];
  return {
    mode: chup.mode,
    prompt: chup.prompt,
    firstFrame: draft.firstFramePath,
    lastFrame: draft.lastFramePath,
    references: draft.references.map((r) => ({ kind: r.kind, path: r.path })),
    width: chup.width,
    height: chup.height,
    frames: chup.frames,
    steps: preset.steps,
    denoiseReuse: preset.denoiseReuse,
    ditLayers: preset.ditLayers,
    // KHUNG VẼ TRONG chưa có cần gạt trên UI, nên mọi lượt đi bằng ĐƯỜNG LUI 0/0 — engine chạy
    // đúng khung ra, không lệch một byte so với bản trước 30/08. Đường dây đã nối thông tới
    // `h3_params.render_width/height`; ngày nào mở cần gạt thì chỉ đổi ĐÚNG hai dòng này, và
    // giá trị phải lấy từ một nấc của `renderLadder(chup.width, chup.height)` — không phải một
    // phép nhân phần trăm (xem chú thích dài ở `core/presets.ts`).
    renderWidth: RENDER_CANVAS_OFF.width,
    renderHeight: RENDER_CANVAS_OFF.height,
    seed: draft.seed,
    memoryMode: chup.memoryMode,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LƯỢT DO HÀNG CHỜ GIAO (HM-AI-16) — sân khấu NHẬN nó như vừa bấm Tạo
   ══════════════════════════════════════════════════════════════════════════════════════════
   Thợ Rust (`src-tauri/src/minimax/hangcho.rs`) gọi ĐÚNG thân của `minimax_generate`, rồi báo
   requestId lên kênh `minimax://queue` TRƯỚC khi spawn bridge. Hai hàm dưới là cửa DUY NHẤT để
   hàng chờ chạm `requestDangChay` — biến module này vẫn chỉ có một chủ. */

/**
 * Nhận lượt `requestId` vào sân khấu. Idempotent: sổ phát lại nhiều lần trong một lượt (gán lượt,
 * mục khác đổi chỗ…) — lần hai không được đưa thanh % về 0. Trả `true` nếu vừa nhận.
 */
export function nhanLuotHangCho(
  requestId: string,
  chup: MiniMaxGenSnapshot,
  seed: string | null,
  startedAt: number,
): boolean {
  if (requestDangChay === requestId) return false;
  // Một lượt TAY đang giữ sân khấu với requestId khác: Rust không bao giờ chạy hai lượt, nên đây
  // là sổ cũ về muộn — không cướp màn.
  if (requestDangChay !== null) return false;
  requestDangChay = requestId;
  ketCucVeSom = null;
  phanTramTruoc = 0;
  const st = useStore.getState();
  st.nhanLuotHangCho(chup, startedAt);
  if (seed !== null) st.setGenSeed(seed);
  return true;
}

/**
 * Mục của lượt đang giữ sân khấu đã KẾT THÚC trong sổ mà kênh generate không nói gì (Rust từ chối
 * sau khi đã gán lượt: bridge không spawn được, tiền kiểm mux hỏng; hoặc thợ kết án «mất kết
 * cục»). Kết cục thường đi kênh generate TRƯỚC (sink phát rồi mới báo hàng chờ) và đã trả
 * `requestDangChay` về null — khi ấy hàm này không làm gì.
 */
export function ketCucHangCho(
  requestId: string,
  state: 'done' | 'failed' | 'cancelled' | 'interrupted',
  outputPath: string | null,
  errorCode: string | null,
): void {
  if (requestDangChay !== requestId) return;
  requestDangChay = null;
  const st = useStore.getState();
  if (state === 'done' && outputPath !== null) st.completeGenerate(outputPath);
  else if (state === 'cancelled') st.markCancelled();
  else st.failGenerate(errorCode ?? 'OUTCOME_LOST');
}

/** Cancel pressed (cancel tiers 1+2): the UI moves to `cancelling` AT ONCE and the command goes to
    Rust; `cancelled` comes only from the event when the engine really stops. Outside Tauri: the
    mock behaviour. */
export async function cancelRun(): Promise<void> {
  const st = useStore.getState();
  st.requestCancel();
  if (!host.isTauri()) return;
  try {
    await host.cancelGenerate();
  } catch (e) {
    // NO_ACTIVE_JOB = job vừa chốt trước cú bấm — trạng thái thật sẽ đến qua event, nuốt êm.
    console.error('[minimax] cancel hỏng:', host.errorCodeOf(e));
  }
}

/** The Release Memory button — on success the RAM strip returns to «released». */
export async function releaseRam(): Promise<void> {
  const st = useStore.getState();
  if (!host.isTauri()) {
    st.setMemLoaded(false);
    return;
  }
  try {
    await host.releaseMemory();
    // Bridge sẽ phát event status loaded:false — set trước cho nút phản hồi tức thì, event
    // về sau chỉ xác nhận lại cùng giá trị (idempotent). Kèm 0 byte: đã thả thì ô phải về 0
    // ngay, không giữ con số của lúc còn nạp.
    st.setMemLoaded(false, 0);
  } catch (e) {
    console.error('[minimax] release memory hỏng:', host.errorCodeOf(e));
  }
}

/** Mở file video vừa xong trong Finder (Open file → lộ file; Open folder → mở thư mục xuất). */
export async function openOutput(path?: string): Promise<void> {
  if (!host.isTauri()) return;
  try {
    await host.openOutputFolder(path);
  } catch (e) {
    console.error('[minimax] mở Finder hỏng:', host.errorCodeOf(e));
  }
}
