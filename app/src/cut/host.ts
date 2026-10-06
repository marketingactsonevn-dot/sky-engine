/**
 * CẦU NỐI CUT → HOST. Đây là FILE DUY NHẤT trong `src/cut/` được import từ `src/store` của host.
 * (Hai ngoại lệ đã biết và cố ý: mọi component Cut import thẳng `src/lib/i18n` — t()/useT/translate —
 * và bộ primitive `src/components/ui/` qua shim `src/cut/components/ui/`; đó là hai thứ DÙNG CHUNG,
 * không phải cầu nối trạng thái.)
 *
 * Workspace Cut là mã FastCut::Engine chép nguyên (xem `docs/cut/`), và ba thứ nó từng tự lo giờ là
 * việc của app chủ Retouch::Engine — nên gom cả ba vào một chỗ, để phần còn lại của `src/cut/`
 * không biết gì về host, và diff với bản gốc `App Cut Video Engine/src` còn đọc được:
 *
 *   1. THÔNG BÁO. FastCut vẽ một cái pill ở giữa header (`notice`, tự tắt sau 8 s trừ lỗi). Giữa
 *      header của app gộp là toggle workspace, và app chủ đã có khay toast (`ToastViewport`, dưới
 *      thân app, tự tắt sau 6 s, có aria-live). Một app hai kiểu thông báo là hai chỗ để đọc — nên
 *      `notify()` bắn thẳng vào toast của host. `info` → tone `ok` (host không có tone «info»).
 *   2. CONTROL CENTER. FastCut có ngăn kéo riêng (`ControlCenterDrawer`). App chủ có Control Center
 *      chung với mục «Workspace Cut» (`CutSettingsSection`), nên mọi lời gọi «mở Control Center»
 *      từ mã Cut đi qua `openHostControlCenter()`. Cờ `isControlCenterOpen` trong store Cut vẫn
 *      còn (mã cũ bấm vào nó); `CutWorkspace` nghe cờ ấy và chuyển tiếp — xem ở đó.
 *   3. THIẾT LẬP. FastCut chỉ ghi `localStorage` khi bấm SAVE_SETTINGS. App chủ ghi NGAY khi đổi
 *      (ngôn ngữ, cỡ chữ, khổ xuất…), và một app hai lệ lưu là một cái nút SAVE mà nửa app không
 *      cần. `initCutSettings()` phục hồi lúc khởi động (đúng như `main.tsx` của FastCut) và từ đó
 *      TỰ LƯU mỗi khi một trường được ghi nhớ đổi — dồn 300 ms để kéo zoom timeline không ghi
 *      đĩa 60 lần/giây. Khoá localStorage `fastcut.settings.v1` giữ nguyên chỉ để diff với bản gốc
 *      còn đọc được — thiết lập của bản Scene Splitter độc lập KHÔNG mang sang được (WKWebView tách
 *      localStorage theo bundle id: com.studio.scenesplitter ≠ com.actsone.retouchengine; khi dev
 *      theo origin: 5173 ≠ 5174). `mode` (copy/precise) vẫn CỐ Ý không lưu — xem
 *      `services/settingsService.ts` vì sao — và thư mục xuất chỉ-là-đề-xuất cũng không lưu, xem
 *      dưới.
 */
import { useStore as useHostStore } from '../store/useStore';
import { useStore as useCutStore } from './store/useStore';
import { moTrongFastCut, rutHangChoFastCut } from '../lib/moTrongFastCut';
/* Loa từ chối của store Cut (Mũi A): store nói tiếng Anh gốc + params, Ở ĐÂY mới dịch — vì store
   không được ôm i18n của UI, còn host.ts vốn là cầu nối duy nhất nên cắm loa ở đây là đúng cửa. */
import { setNoticeSpeaker } from './store/noticeBridge';
import { ghiDinhDanhBoDo } from './store/dinhDanhBamMat';
import { getLang, translate } from '../lib/i18n';
/* Cầu gọi engine của mũi C — xem `doNhipQuaEngine` dưới. `api.ts` là tầng HOST (nó biết cổng
   engine, biết nút Restart), nên chỗ đúng của lời gọi ấy là file cầu nối này, không phải một
   service trong `src/cut/`. */
import { baseUrl, engineFeatures, segmentStatus } from '../lib/api';
import { docPhanTich, type PhanTichNhac } from './core/nhip';
import type { MatKhung } from './core/kenBurns';
import { docMauMat, type MauMat } from './core/banDoc';
import { docChuoiMatNaNguoi, type ChuoiMatNaNguoi } from './core/matNaNguoi';
import type { GoiYVat } from './core/matNaVat';
import { loadSettings, saveSettings } from './services/settingsService';
import { useCongCu } from './store/congCu';
/* Tự lưu PHIÊN (cut list) — khác với tự lưu THIẾT LẬP ngay dưới: thiết lập vào localStorage,
   phiên vào file appDataDir (to hơn nhiều, xem `lib/sessionPersist.ts`). Bật cùng chỗ cùng đời
   sống với initCutSettings để main.tsx không phải biết thêm một init nữa. */
import { initCutSessionAutosave } from './services/sessionAutosave';

export type NoticeKind = 'info' | 'warn' | 'error';

/**
 * Thông báo của workspace Cut → toast của host. Chuỗi được dịch lúc vẽ (`ToastViewport` gọi `t()`).
 * LỖI thì DÍNH (không tự tắt sau 6 s, bấm mới tắt) — đúng như pill của FastCut: «an error stays
 * until it is dismissed». Info/warn tự tắt như mọi toast khác của host.
 */
export function notify(kind: NoticeKind, text: string, action?: { label: string; onClick: () => void }): void {
  // `action` (`WS-FAST-CUT-TIMELINE.md` §1.2): nút trên toast — vd «Tạo bản cứu» ngay trên lời từ chối mở dự án.
  useHostStore.getState().pushToast(kind === 'info' ? 'ok' : kind, text, { sticky: kind === 'error', ...(action ? { action } : {}) });
}

/** Mở Control Center CHUNG của app (mục «Workspace Cut» nằm trong đó). */
export function openHostControlCenter(): void {
  useHostStore.getState().setControlCenterOpen(true);
}

/** Rời workspace Cut về Retouch mà KHÔNG reload — dùng ở màn crash của Cut (Retouch còn nguyên). */
export function leaveToRetouch(): void {
  useHostStore.getState().setWorkspace('retouch');
}

/**
 * Bấm chip «Xóa watermark · 2/4» trên header (WM-02): về Fast Cut và mở lại KHUNG DUYỆT của
 * đúng lô đang chạy — không dò lại, không xếp hàng lại. `moWatermark` chỉ
 * bật cờ; bảng lô vẽ từ ảnh chụp cấp module của `watermarkService`, nên mở lại là thấy đúng
 * tiến độ đang có.
 */
export function moLaiLoWatermark(): void {
  useHostStore.getState().setWorkspace('cut');
  useCongCu.getState().moWatermark();
}

/** Workspace nào đang hiện — cho cầu nền quyết định chip có thừa không. */
export function workspaceHienTai(): string {
  return useHostStore.getState().workspace;
}

/** Nghe đổi workspace của host. Trả hàm huỷ. */
export function onWorkspaceChange(cb: (w: string) => void): () => void {
  return useHostStore.subscribe((st, truoc) => {
    if (st.workspace !== truoc.workspace) cb(st.workspace);
  });
}

/**
 * NẠP MỘT FILE TRÊN ĐĨA LÀM NGUỒN CUT — cửa cho HOST (DL-08, 22/08; HM-AI-01).
 *
 * Mã được phép import cut/host.ts (App/host store: deep-link, «Open with», khôi phục phiên, bàn
 * tự kiểm…) gọi hàm này; Download và MiniMax — bị §I-7 cấm import `src/cut/**` — gọi thẳng
 * `lib/moTrongFastCut.ts`. Cả hai là MỘT cơ chế (hàng chờ theo sự kiện mount nằm ở đó, không ở
 * đây nữa): cùng vùng thả `cut-source` → `loadDroppedPath` → `routeLoad` (thay nguồn khi trống,
 * NỐI THÊM khi đã có) — không có đường nạp thứ hai để lệch luật định tuyến.
 */
export function loadSourcePathIntoCut(path: string): { delivered: boolean } {
  return { delivered: moTrongFastCut(path) === 'da-giao' };
}

/** CutWorkspace gọi NGAY SAU khi đăng ký vùng `cut-source`: trả và xoá hàng chờ (chung, ở `lib/`). */
export function takePendingSourcePaths(): string[] {
  return rutHangChoFastCut();
}

/**
 * ─── CẦU GỌI ENGINE DUY NHẤT CỦA WORKSPACE CUT (mũi C, 23/08) ───────────────────────────────
 *
 * Cut vốn không nói chuyện với engine Python: nó nói chuyện với ffmpeg qua Rust. «Highlight tự
 * động» là việc đầu tiên cần engine (dò nhịp là STFT + tự tương quan — numpy làm trong 0,45 s
 * cho bài 4 phút, viết tay bằng JS là bản chép tay thứ hai của một thuật toán đã có thư viện).
 * Theo bất biến §I-7 «`src/cut/host.ts` là cầu nối duy nhất», lời gọi ấy đi qua ĐÚNG hàm này —
 * không component nào, không service nào của Cut được tự `fetch` tới engine.
 *
 * Trả về một UNION chứ không ném: ba lý do thất bại dẫn tới BA CÂU khác nhau trên mặt người
 * dựng, và một `catch (e)` ở đầu kia thì chỉ còn một câu. `khongCoCo` (engine cũ, thiếu cờ
 * `doNhip`) đặc biệt phải tách khỏi `loi`: đó là ca «engine chạy tốt, chỉ là bản cũ», và câu
 * đúng cho nó là «cập nhật engine», không phải «có lỗi».
 */
export type KetQuaDoNhip =
  | { ok: true; phanTich: PhanTichNhac }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function doNhipQuaEngine(
  pcm: Float32Array,
  sampleRate: number,
): Promise<KetQuaDoNhip> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  // Hỏi cờ TRƯỚC khi đẩy 21 MB qua socket: engine cũ trả 404 và người dựng chỉ thấy «lỗi» sau
  // khi đã chờ hết một lượt giải mã. `engineFeatures()` trả [] cho mọi thất bại (kể cả engine
  // không trả lời), nên hai nhánh dưới đây phân biệt được đúng hai ca.
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('doNhip')) return { ok: false, lyDo: 'khongCoCo' };

  try {
    const res = await fetch(`${base}/nhip?sr=${Math.round(sampleRate)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      // BODY THÔ, không base64 — cùng khuôn `POST /design/layer`/`/import`. Cắt đúng phần dữ
      // liệu của view: một `Float32Array` cấp phát từ `AudioBuffer` có thể chia chung buffer
      // với kênh khác, và gửi cả buffer là gửi nhầm nhạc của kênh phải sang engine.
      body: pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer,
    });
    if (!res.ok) {
      const chiTiet = await res.text().catch(() => '');
      return { ok: false, lyDo: 'loi', chiTiet: chiTiet || `HTTP ${res.status}` };
    }
    const phanTich = docPhanTich(await res.json());
    if (!phanTich) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    return { ok: true, phanTich };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}

/**
 * CHUẨN HOÁ MỘT ẢNH CHO CLIP ẢNH (HM-AI-05) — cửa engine thứ hai của Cut, cùng khuôn
 * `doNhipQuaEngine` ngay trên: union thay vì ném, và hỏi cờ `anhClip` TRƯỚC để engine cũ ra câu
 * «cập nhật engine» chứ không ra «lỗi».
 *
 * Engine đọc ảnh qua `core.imread` (xoay EXIF · ICC → sRGB · HEIC · RAW), hạ cạnh dài về `canh`,
 * ghi PNG vào `<config>/anh-clip` và trả cả thư mục ấy (`dir`) — MP4 của clip ảnh ghi CẠNH nó, nên
 * nguồn mà dự án trỏ tới sống qua lần mở app sau (sân tạm `scene-splitter-*` thì không).
 */
export type KetQuaChuanHoaAnh =
  /* `chupLuc` (HM-AI-06): EXIF `DateTimeOriginal` nguyên văn của ảnh gốc, `null` khi không có / engine cũ. */
  | { ok: true; path: string; dir: string; width: number; height: number; reused: boolean; chupLuc: string | null }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function chuanHoaAnhQuaEngine(path: string, canh: number): Promise<KetQuaChuanHoaAnh> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('anhClip')) return { ok: false, lyDo: 'khongCoCo' };
  try {
    const res = await fetch(`${base}/anh-clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, canh: Math.round(canh) }),
    });
    if (!res.ok) {
      // Engine trả `{error: "<câu tiếng Việt>"}` — bóc câu ấy ra để toast nói đúng chuyện.
      const tho = await res.text().catch(() => '');
      let chiTiet = tho;
      try {
        const loi = (JSON.parse(tho) as { error?: unknown }).error;
        if (typeof loi === 'string' && loi) chiTiet = loi;
      } catch {
        /* thân không phải JSON — giữ nguyên chữ thô */
      }
      return { ok: false, lyDo: 'loi', chiTiet: chiTiet || `HTTP ${res.status}` };
    }
    const j = (await res.json()) as Record<string, unknown>;
    if (
      typeof j.path !== 'string' || typeof j.dir !== 'string' ||
      typeof j.width !== 'number' || typeof j.height !== 'number'
    ) {
      return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    }
    return {
      ok: true, path: j.path, dir: j.dir, width: j.width, height: j.height, reused: j.reused === true,
      chupLuc: typeof j.chup === 'string' && j.chup ? j.chup : null,
    };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}

/**
 * HỘP MẶT TRÊN MỘT KHUNG CLIP (HM-AI-07) — cửa engine thứ ba của Cut, cùng khuôn hai cửa trên:
 * union thay vì ném, hỏi cờ `matKhung` TRƯỚC. Dò trên khung của CHÍNH file nguồn (MP4 clip ảnh hay video
 * thường) ở giây `giay` giờ nguồn — toạ độ ra là toạ độ khung clip, không phải của ảnh gốc (xem
 * `engine/retouch/mat_khung.py`). Ken Burns dùng nó để neo zoom; thất bại thì preset hướng vào giữa.
 */
export type KetQuaDoMat =
  | { ok: true; mat: MatKhung[] }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function doMatQuaEngine(path: string, giay: number): Promise<KetQuaDoMat> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('matKhung')) return { ok: false, lyDo: 'khongCoCo' };
  try {
    const res = await fetch(`${base}/mat-khung`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, giay: Math.max(0, Number.isFinite(giay) ? giay : 0) }),
    });
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: (await res.text().catch(() => '')) || `HTTP ${res.status}` };
    const j = (await res.json()) as { faces?: unknown };
    if (!Array.isArray(j.faces)) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    const mat: MatKhung[] = [];
    for (const f of j.faces as Array<{ box?: unknown; ipd?: unknown }>) {
      const b = f?.box;
      if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      if (typeof f.ipd !== 'number' || !Number.isFinite(f.ipd)) continue;
      mat.push({ hop: { x0: b[0], y0: b[1], x1: b[2], y1: b[3] }, ipd: f.ipd });
    }
    return { ok: true, mat };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}

/**
 * MẪU MẶT 5 KHUNG/S TRÊN MỘT ĐOẠN NGUỒN (HM-AI-22) — cửa engine thứ tư của Cut, cùng khuôn
 * `doMatQuaEngine`: union, hỏi cờ `matQuyDao` TRƯỚC. `t` của mỗi mẫu tính từ `batDau` (giây nguồn) — đúng
 * đồng hồ mắt `crop` của bản dọc đọc. Engine KHÔNG làm mượt; quỹ đạo dựng ở `core/banDoc.ts`.
 */
export type KetQuaQuyDaoMat =
  | { ok: true; width: number; height: number; mau: MauMat[]; dinhDanh: string | null }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export async function quyDaoMatQuaEngine(path: string, batDau: number, ketThuc: number): Promise<KetQuaQuyDaoMat> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('matQuyDao')) return { ok: false, lyDo: 'khongCoCo' };
  try {
    const res = await fetch(`${base}/mat-quy-dao`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, batDau: Math.max(0, batDau), ketThuc }),
    });
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: (await res.text().catch(() => '')) || `HTTP ${res.status}` };
    const doc = docMauMat(await res.json());
    if (!doc) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    // R06: bộ dò vừa sinh mẫu này là bộ dò phiên đã biết — selector «cắt lại» đọc nó, không hỏi engine.
    ghiDinhDanhBoDo(doc.dinhDanh);
    return { ok: true, ...doc };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}

/**
 * TÁCH NGƯỜI THEO VIDEO (HM-AI-27) — cửa engine thứ năm của Cut, cùng khuôn các cửa trên: union thay
 * vì ném, hỏi cờ `matNaNguoi` TRƯỚC. Khác bốn cửa kia ở chỗ đây là VIỆC DÀI (0,3–0,7 s tính cho mỗi giây
 * video, đo 24/09): engine xếp job vào hàng riêng rồi trả id; cửa này hỏi `GET /mat-na-nguoi/{id}` mỗi
 * `NHIP_HOI_MS` tới khi job về trạng thái cuối (không SSE — một lượt tách là vài chục lần hỏi localhost,
 * và vòng hỏi tự khỏi khi engine khởi động lại: 404 ⇒ «lỗi», không treo). `signal` huỷ ⇒ `DELETE` job.
 */
export type KetQuaTachNguoi =
  | { ok: true; chuoi: ChuoiMatNaNguoi }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi' | 'huy'; chiTiet?: string };

export const NHIP_HOI_MS = 400;

export async function tachNguoiQuaEngine(
  path: string,
  batDau: number,
  ketThuc: number,
  tuy: { onTienDo?: (xong: number, tong: number) => void; signal?: AbortSignal; nhipMs?: number; vat?: GoiYVat } = {},
): Promise<KetQuaTachNguoi> {
  /* BÁM VẬT (HM-AI-15) đi CÙNG cửa: cùng hàng engine, cùng vòng hỏi/huỷ — chỉ khác route, cờ và thân gửi. */
  const route = tuy.vat ? '/mat-na-vat' : '/mat-na-nguoi';
  const co = tuy.vat ? 'matNaVat' : 'matNaNguoi';
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  const features = await engineFeatures();
  if (features.length === 0) return { ok: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes(co)) return { ok: false, lyDo: 'khongCoCo' };
  const cauLoi = async (res: Response): Promise<string> => {
    const tho = await res.text().catch(() => '');
    try {
      const loi = (JSON.parse(tho) as { error?: unknown }).error;
      if (typeof loi === 'string' && loi) return loi;
    } catch {
      /* thân không phải JSON — giữ chữ thô */
    }
    return tho || `HTTP ${res.status}`;
  };
  let id: string;
  try {
    const res = await fetch(`${base}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path,
        batDau: Math.max(0, batDau),
        ketThuc,
        ...(tuy.vat ? { giay: tuy.vat.giay, diem: tuy.vat.diem, nhan: tuy.vat.nhan } : {}),
      }),
    });
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: await cauLoi(res) };
    const j = (await res.json()) as { id?: unknown };
    if (typeof j.id !== 'string' || !j.id) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    id = j.id;
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
  const nhip = Math.max(10, tuy.nhipMs ?? NHIP_HOI_MS);
  for (;;) {
    if (tuy.signal?.aborted) {
      await fetch(`${base}${route}/${id}`, { method: 'DELETE' }).catch(() => undefined);
      return { ok: false, lyDo: 'huy' };
    }
    try {
      const res = await fetch(`${base}${route}/${id}`);
      if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: await cauLoi(res) };
      const j = (await res.json()) as { state?: unknown; done?: unknown; total?: unknown; error?: unknown; outputs?: unknown };
      if (typeof j.done === 'number' && typeof j.total === 'number') tuy.onTienDo?.(j.done, j.total);
      if (j.state === 'done') {
        const chuoi = docChuoiMatNaNguoi(Array.isArray(j.outputs) ? j.outputs[0] : null);
        return chuoi ? { ok: true, chuoi } : { ok: false, lyDo: 'loi', chiTiet: 'shape' };
      }
      if (j.state === 'failed') return { ok: false, lyDo: 'loi', chiTiet: typeof j.error === 'string' ? j.error : '' };
      if (j.state === 'cancelled') return { ok: false, lyDo: 'huy' };
    } catch (e) {
      return { ok: false, lyDo: 'loi', chiTiet: String(e) };
    }
    await new Promise((r) => setTimeout(r, nhip));
  }
}

/**
 * NĂNG LỰC BÁM VẬT (HM-AI-15) — TRUNG THỰC, hai câu hỏi tách rời: engine BIẾT LÀM (cờ `matNaVat`) và máy ĐÃ CÓ
 * trọng số SAM 2.1 (`GET /segment` — trọng số nằm ngoài bản cài, không tự tải). Thiếu một trong hai ⇒ nút «Vật»
 * mờ kèm lý do; không bao giờ một nút bấm được mà chạy ra lỗi.
 */
export type NangLucBamVat =
  | { san: true }
  | { san: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'thieuTrongSo'; chiTiet?: string };

export async function nangLucBamVat(): Promise<NangLucBamVat> {
  const features = await engineFeatures();
  if (features.length === 0) return { san: false, lyDo: 'khongGoiDuoc' };
  if (!features.includes('matNaVat')) return { san: false, lyDo: 'khongCoCo' };
  try {
    const st = await segmentStatus();
    return st.sanSang ? { san: true } : { san: false, lyDo: 'thieuTrongSo', chiTiet: st.thieu.join(', ') };
  } catch (e) {
    return { san: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
}

/** Mặt nạ của KHUNG ĐƯỢC CHẤM (`POST /mat-na-vat/khung`) — PNG RGBA (alpha = vật) dạng data URL, chạy ngay. */
export type KetQuaXemKhungVat =
  | { ok: true; anh: string; dienTich: number; ms: number }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'loi'; chiTiet?: string };

export async function xemKhungVatQuaEngine(path: string, batDau: number, goiY: GoiYVat): Promise<KetQuaXemKhungVat> {
  let base: string;
  try {
    base = await baseUrl();
  } catch (e) {
    return { ok: false, lyDo: 'khongGoiDuoc', chiTiet: String(e) };
  }
  try {
    const res = await fetch(`${base}/mat-na-vat/khung`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, batDau: Math.max(0, batDau), giay: goiY.giay, diem: goiY.diem, nhan: goiY.nhan }),
    });
    const j = (await res.json().catch(() => ({}))) as { anh?: unknown; dienTich?: unknown; ms?: unknown; error?: unknown };
    if (!res.ok) return { ok: false, lyDo: 'loi', chiTiet: typeof j.error === 'string' ? j.error : `HTTP ${res.status}` };
    if (typeof j.anh !== 'string' || !j.anh.startsWith('data:image/png;base64,')) return { ok: false, lyDo: 'loi', chiTiet: 'shape' };
    return { ok: true, anh: j.anh, dienTich: Number(j.dienTich) || 0, ms: Number(j.ms) || 0 };
  } catch (e) {
    return { ok: false, lyDo: 'loi', chiTiet: String(e) };
  }
}

const SAVE_DEBOUNCE_MS = 300;

/**
 * Phục hồi thiết lập đã lưu TRƯỚC lần vẽ đầu tiên, rồi tự lưu mỗi khi đổi. Gọi đúng một lần từ
 * `src/main.tsx` — trước `createRoot`, cùng lý do FastCut làm thế trong `main.tsx` của nó: dưới
 * StrictMode một effect chạy hai lần và khung đầu sẽ hiện thư mục trống rồi mới nhảy sang thư mục
 * đã lưu.
 */
export function initCutSettings(): void {
  // Lời từ chối của store Cut (vd. SPLIT lên thanh nguồn chưa probe) → toast host, dịch tại đây.
  setNoticeSpeaker((kind, text, params) => notify(kind, translate(getLang(), text, params)));

  /* R06: định danh bộ dò quỹ đạo từ `/health` mà host ĐÃ hỏi theo nhịp của nó → store Cut. Engine sống
     lại / thay bản trong phiên ⇒ clip bám mặt đã cắt bằng bộ dò khác (hay rơi về giữa khung) thành «cũ».
     `ghiHealth` chỉ `set` khi câu trả lời đổi, nên tay nghe này không thức dậy mỗi 30 s. */
  ghiDinhDanhBoDo(useHostStore.getState().health?.matQuyDaoDinhDanh);
  useHostStore.subscribe((st, truoc) => {
    if (st.health !== truoc.health) ghiDinhDanhBoDo(st.health?.matQuyDaoDinhDanh);
  });

  const restored = loadSettings();
  if (restored) {
    const store = useCutStore.getState();
    store.setCutSettings(restored.cutSettings);
    store.setSystemConfig({ timelineZoom: restored.timelineZoom });
    store.setTimelineZoom(restored.timelineZoom);
    // Cờ `collectSnapEdges` thật sự đọc là `autoSnapping` — không phải `systemConfig`.
    if (store.autoSnapping !== restored.autoSnapping) store.toggleAutoSnapping();
    // Chip LINK cùng lệ với SNAP (24/08): thói quen thao tác lưu theo MÁY — xem settingsService.
    if (store.trackLinkage !== restored.trackLinkage) store.toggleTrackLinkage();
    // Hít nhịp (HM-FC-05): blob chỉ mang khoá khi TẮT — vắng là bật.
    if (store.hitNhip !== (restored.hitNhip !== false)) store.toggleHitNhip();
    // Cách đọc nhật ký quay (04/09): cùng lệ — thói quen của studio, không của một dự án.
    store.setLogSchema(restored.logSchema);
    // Preset (log schema + màu) là DỮ LIỆU thuần, không có setter riêng nào phải chạy kèm.
    useCutStore.setState({
      logSchemaPresets: restored.logSchemaPresets,
      mauPresets: restored.mauPresets,
    });
  }

  let timer: number | null = null;
  useCutStore.subscribe((state, previous) => {
    if (
      state.cutSettings === previous.cutSettings &&
      state.autoSnapping === previous.autoSnapping &&
      state.hitNhip === previous.hitNhip &&
      state.trackLinkage === previous.trackLinkage &&
      state.timelineZoom === previous.timelineZoom &&
      state.logSchema === previous.logSchema &&
      state.logSchemaPresets === previous.logSchemaPresets &&
      state.mauPresets === previous.mauPresets
    ) {
      return;
    }
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      const latest = useCutStore.getState();
      // `saveSettings` không ném lỗi và tự bỏ qua `mode`; trả false khi localStorage bị chặn —
      // lúc đó thiết lập vẫn sống trong phiên, mất ưu tiên không đáng để làm gì ồn ào.
      // Thư mục xuất chỉ là ĐỀ XUẤT (`<nguồn>/clips`, cờ `outputDirProposed`) thì KHÔNG ghi xuống
      // đĩa: lần mở sau mà nó còn đó, `proposeOutputDir` sẽ nhường nó và clip của buổi quay mới
      // rơi vào thư mục của buổi cũ. Bản FastCut độc lập chỉ lưu khi bấm SAVE nên không gặp.
      saveSettings({
        cutSettings: latest.outputDirProposed
          ? { ...latest.cutSettings, outputDir: '' }
          : latest.cutSettings,
        autoSnapping: latest.autoSnapping,
        trackLinkage: latest.trackLinkage,
        hitNhip: latest.hitNhip,
        timelineZoom: latest.timelineZoom,
        logSchema: latest.logSchema,
        logSchemaPresets: latest.logSchemaPresets,
        mauPresets: latest.mauPresets,
      });
    }, SAVE_DEBOUNCE_MS);
  });

  // PHIÊN (cut list/nguồn/overlay) tự lưu từ đây luôn — subscriber riêng, file riêng, debounce
  // riêng (xem `services/sessionAutosave.ts`). Còn KHÔI PHỤC phiên thì KHÔNG ở đây: nó chạy
  // ffprobe, nên đợi tới lúc workspace Cut thật sự hiện ra (App.tsx gọi `restoreCutSession`).
  initCutSessionAutosave();
}
