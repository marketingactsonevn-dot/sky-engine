/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * TẦNG KHUẾCH ĐẠI CỦA KHUNG XEM — `AudioContext` + `GainNode` cho phần DƯ trên 100 % (06/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Phép chia thuần nằm ở `core/khuechDai.ts` (đọc khối ở đầu file ấy trước). Đây là nửa CHẠM
 * TRÌNH DUYỆT, và nó được viết quanh đúng ba cái bẫy đã đo được, không phải quanh một API.
 *
 * ─── BẪY 1 · `createMediaElementSource` LÀ CÚ MỘT CHIỀU ──────────────────────────────────────
 * Gọi được ĐÚNG MỘT LẦN cho mỗi element, và sau đó element KHÔNG BAO GIỜ phát thẳng ra loa nữa
 * (`disconnect()` không trả lại đường cũ — nó chỉ làm cho tiếng đi vào hư không). Nên:
 *   · chỉ đấu khi THẬT SỰ cần, tức `boost > 1`. Dự án không ai kéo quá 100 % thì không một
 *     `AudioContext` nào được dựng — đường tiếng y hệt bản 2.7;
 *   · đấu rồi thì giữ, và mọi mức sau đó đi qua `GainNode` (mức ≤ 100 % ⇒ gain đúng 1,0, trong
 *     suốt — đo được: `volume 0,5 × gain 1` cho đúng một nửa).
 *
 * ─── BẪY 2 · CONTEXT CHƯA CHẠY = MẤT TIẾNG HOÀN TOÀN ────────────────────────────────────────
 * Một `AudioContext` mới sinh có quyền ở trạng thái `suspended` cho tới khi có cử chỉ người
 * dùng. Đấu element vào một context đang ngủ = element im, và không có đường lùi. Nên luật ở đây
 * là: **KHÔNG BAO GIỜ đấu vào một context chưa `running`.** Chưa chạy thì ghi mong muốn vào sổ
 * chờ, xin `resume()`, và đấu ở lần sau — trong lúc ấy `element.volume` vẫn kẹp ở 1,0 y như
 * hôm qua, tức tệ nhất là trở lại đúng hành vi cũ chứ không mất tiếng.
 *
 * ─── BẪY 3 · CORS: MEDIA KHÁC ORIGIN KHÔNG XIN CORS ⇒ ĐỒ THỊ TRẢ VỀ IM LẶNG ─────────────────
 * Đây là bẫy đã có tiền án trong kho: `scripts/tukiem/chay-do-bed.mjs` ghi «`asset://` không kèm
 * `crossorigin` nên `createMediaElementSource` chỉ trả về im lặng». Đo lại 06/09 trong Chrome
 * thật, hai lượt trên cùng một file qua hai origin khác nhau:
 *
 *     `crossOrigin="anonymous"` + máy chủ trả ACAO   →  rms 0,04413   (nghe được)
 *     không thuộc tính, không ACAO                    →  rms 0,00000   (IM HOÀN TOÀN)
 *
 * Hai khe `<video>` của `VideoPlayer` ĐÃ mang `crossOrigin="anonymous"` từ 05/09 (mũi màu, để
 * `texImage2D` không ném `SecurityError`), và giao thức asset của Tauri 2.11 gửi
 * `Access-Control-Allow-Origin` cho mọi phản hồi — nên khe hình đi qua được cửa này.
 * Các thẻ `<audio>` của BED NHẠC và TIẾNG ĐÃ TÁCH thì KHÔNG mang thuộc tính ấy, nên chúng
 * TUYỆT ĐỐI không được đấu vào đồ thị: làm thế là đổi một cái kẹp thành một cái câm. Đó là lý do
 * đo được để mũi này dừng ở khe hình, không phải một sự lười.
 *
 * Giữ nguyên, không đụng một dòng: nút câm, fader master của thanh transport, `core/nhacMoc.ts`,
 * đường trích `.m4a`, mọi cầu chì `AUDIO_*`, `core/phatDuoi.ts`.
 */
import { BOOST_TOI_DA } from '../core/khuechDai';

type CoAudioContext = typeof globalThis & {
  AudioContext?: new (opts?: { latencyHint?: string }) => AudioContext;
  webkitAudioContext?: new (opts?: { latencyHint?: string }) => AudioContext;
};

let ctx: AudioContext | null = null;
/** Đã thử dựng và trượt ⇒ không thử lại ở mỗi khung (`applyMute` chạy theo playhead). */
let batLuc = false;
let owners = 0;
let releaseGeneration = 0;
const nutCuaThe = new WeakMap<HTMLMediaElement, GainNode>();
/** Mức DƯ mới nhất đã YÊU CẦU cho mỗi thẻ — kể cả khi chưa/không đấu được. Cửa đo của gate. */
const mongCuaThe = new WeakMap<HTMLMediaElement, number>();
/** Thẻ muốn khuếch đại nhưng context chưa `running`. Tối đa hai khe, và `thaKhuechDai` dọn. */
const soCho = new Set<HTMLMediaElement>();

function locBoost(boost: number): number {
  if (!Number.isFinite(boost) || boost <= 1) return 1;
  return Math.min(BOOST_TOI_DA, boost);
}

/** Context dùng chung. `null` = không có Web Audio ở môi trường này (Node/jsdom của gate). */
function layCtx(): AudioContext | null {
  if (ctx || batLuc) return ctx;
  const g = globalThis as CoAudioContext;
  const Lop = g.AudioContext ?? g.webkitAudioContext;
  if (typeof Lop !== 'function') {
    batLuc = true;
    return null;
  }
  try {
    /* `interactive`: bộ đệm nhỏ nhất. Đường này chỉ mang tiếng CỦA KHE HÌNH, còn bed nhạc vẫn ra
       loa thẳng — nên độ trễ của đồ thị là một lệch TƯƠNG ĐỐI giữa hai đường, và nó phải nhỏ hơn
       nhiều lần `AUDIO_SETTLE_SEC` (0,25 s) để không cầu chì nào phải nắn. */
    ctx = new Lop({ latencyHint: 'interactive' });
  } catch {
    batLuc = true;
    return null;
  }
  const created = ctx;
  ctx.addEventListener('statechange', () => {
    if (ctx === created && created.state === 'running') for (const el of [...soCho]) dauThe(el);
  });
  return ctx;
}

/** Đấu MỘT thẻ vào đồ thị. Trả `true` khi từ nay thẻ ấy có `GainNode` để lái. */
function dauThe(el: HTMLMediaElement): boolean {
  if (nutCuaThe.has(el)) {
    soCho.delete(el);
    return true;
  }
  const c = layCtx();
  if (!c) return false;
  if (c.state !== 'running') {
    // CHƯA CHẠY THÌ CHƯA ĐẤU (bẫy 2). Xin chạy, ghi sổ chờ, và để `element.volume` kẹp như cũ.
    soCho.add(el);
    void c.resume().catch(() => {});
    return false;
  }
  try {
    const nguon = c.createMediaElementSource(el);
    const nut = c.createGain();
    nut.gain.value = 1;
    nguon.connect(nut).connect(c.destination);
    nutCuaThe.set(el, nut);
    soCho.delete(el);
    const mong = mongCuaThe.get(el);
    if (mong !== undefined) nut.gain.value = locBoost(mong);
    return true;
  } catch {
    // Element đã bị ai đó đấu trước, hoặc trình duyệt từ chối: giữ nguyên đường cũ, không ném.
    soCho.delete(el);
    return false;
  }
}

/**
 * Đặt hệ số DƯ cho một thẻ. `boost <= 1` trên một thẻ chưa đấu là một cú KHÔNG LÀM GÌ CẢ —
 * không context, không node, không rác. Trả `true` khi tầng khuếch đại đang thật sự lái thẻ ấy.
 */
export function datKhuechDai(el: HTMLMediaElement, boost: number): boolean {
  const muon = locBoost(boost);
  mongCuaThe.set(el, muon);
  const daCo = nutCuaThe.get(el);
  if (daCo) {
    if (daCo.gain.value !== muon) daCo.gain.value = muon;
    return true;
  }
  if (muon <= 1) return false;
  if (!dauThe(el)) return false;
  const nut = nutCuaThe.get(el);
  if (nut && nut.gain.value !== muon) nut.gain.value = muon;
  return true;
}

/** Mức DƯ mới nhất đã yêu cầu cho thẻ — cửa đo của gate, không dùng trong đường chạy. */
export function docKhuechDai(el: HTMLMediaElement): number {
  return mongCuaThe.get(el) ?? 1;
}

/**
 * Đóng context và quên mọi thẻ. Gọi lúc `VideoPlayer` tháo: các thẻ `<video>` bị tháo cùng lượt
 * ấy nên không có element nào bị bỏ lại trong trạng thái «đã đấu, context đã đóng» (= câm vĩnh
 * viễn). Lượt mount sau dựng thẻ mới, và mọi thứ bắt đầu lại từ con số không.
 */
export function thaKhuechDai(): void {
  soCho.clear();
  const c = ctx;
  ctx = null;
  batLuc = false;
  if (c && c.state !== 'closed') void c.close().catch(() => {});
}

/** StrictMode replays setup/cleanup on the SAME media elements. Closing their context during
 * that replay permanently silences a connected element: MediaElementSource cannot be rebound.
 * Defer the final release one microtask; a synchronous remount retains the existing graph. */
export function retainAmplifier(): () => void {
  owners += 1;
  releaseGeneration += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    owners -= 1;
    const generation = ++releaseGeneration;
    queueMicrotask(() => {
      if (owners === 0 && generation === releaseGeneration) thaKhuechDai();
    });
  };
}
