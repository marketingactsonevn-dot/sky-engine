/**
 * ╔════════════════════════════════════════════════════════════════════════════════════════╗
 * ║  GIÀN GIÁO DEV — MINIMAX MOCK ADAPTER. NOT A BACKEND.                                   ║
 * ║                                                                                        ║
 * ║  · Exists ONLY to review the MiniMax UI without a model/bridge. Every «state» it pours ║
 * ║    into the store is a prebuilt, deterministic scenario.                               ║
 * ║  · NEVER import this file from production code — `check:minimax:ui-core` greps for it: ║
 * ║    importing mockAdapter outside src/minimax/** + scripts/** turns the gate red.       ║
 * ║  · The only door that RUNS it in the app is `armMockFromLocation()`, locked by Vite's  ║
 * ║    dev flag (`import.meta.env.DEV`), so a production build can never enable it — not   ║
 * ║    even with a hand-typed query param.                                                 ║
 * ╚════════════════════════════════════════════════════════════════════════════════════════╝
 */

import { useStore } from '../store/useStore';
import type { MiniMaxHistoryItem, MiniMaxLibraryItem } from '../core/types';
import { libraryTuNguon } from '../core/history';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DEV FLAG — công tắc tường minh, theo khuôn `import.meta.env.DEV` sẵn có của repo
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Mock chỉ được phép sống dưới Vite dev. Đọc qua `?.` chứ không chấm thẳng vì gate chạy dưới
 * tsx/node — nơi `import.meta.env` không tồn tại — chấm thẳng là chết ngay lúc nạp module
 * (đúng cái bẫy đã ghi ở đầu `cut/services/projectSchema.ts`).
 */
export function isMockEnabled(): boolean {
  const env = (import.meta as { env?: { DEV?: boolean } }).env;
  return env?.DEV === true;
}

/** The nine demo scenarios — a closed union so UI dev lists them all instead of guessing. */
export type MockScenario =
  | 'engineReady'
  | 'modelMissing'
  | 'modelReady'
  | 'idle'
  | 'generating'
  | 'cancelled'
  | 'error'
  | 'completed'
  | 'historyLibrary';

export const MOCK_SCENARIOS: readonly MockScenario[] = Object.freeze([
  'engineReady',
  'modelMissing',
  'modelReady',
  'idle',
  'generating',
  'cancelled',
  'error',
  'completed',
  'historyLibrary',
]);

/**
 * Công tắc dev TƯỜNG MINH: `?mmDemo=<kịch bản>` trên URL dev server, ví dụ
 * `localhost:5173/?mmDemo=generating`. Trả null khi flag tắt, không chạy trong Vite
 * dev, hoặc tham số không thuộc union — KHÔNG có hành vi ngầm nào ngoài đường này.
 */
export function mockScenarioFromLocation(): MockScenario | null {
  if (!isMockEnabled()) return null;
  if (typeof window === 'undefined') return null;
  const tham = new URLSearchParams(window.location.search).get('mmDemo');
  return tham !== null && (MOCK_SCENARIOS as readonly string[]).includes(tham)
    ? (tham as MockScenario)
    : null;
}

/** Đọc query rồi áp kịch bản — chỗ DUY NHẤT UI dev nên gọi (một lần lúc mount workspace). */
export function armMockFromLocation(): MockScenario | null {
  const kichBan = mockScenarioFromLocation();
  if (kichBan !== null) applyMockScenario(kichBan);
  return kichBan;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DỮ LIỆU MẪU — deterministic: id/thời điểm/seed đều CỐ ĐỊNH để duyệt UI hai lần thấy một thứ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export const SAMPLE_HISTORY: readonly MiniMaxHistoryItem[] = [
  {
    id: 'mock-hist-1',
    createdAt: '2026-08-28T09:15:00.000Z',
    mode: 't2v',
    prompt: 'Golden hour drone shot over a rice terrace, mist rolling in',
    outputPath: '/Users/demo/Movies/SKY Engine/MiniMax/terrace-243f.mp4',
    width: 1344,
    height: 768,
    frames: 243,
    fps: 24,
    seed: '42',
    preset: 'balanced',
    memoryMode: 'fast',
    references: [],
  },
  {
    id: 'mock-hist-2',
    createdAt: '2026-08-28T08:40:00.000Z',
    mode: 'reference',
    prompt: 'The character from Picture 1 walks through a neon market',
    outputPath: '/Users/demo/Movies/SKY Engine/MiniMax/market-124f.mp4',
    width: 768,
    height: 1344,
    frames: 124,
    fps: 24,
    seed: '7',
    preset: 'high',
    memoryMode: 'fast',
    references: [{ kind: 'image', displayName: 'nhan-vat.png' }],
  },
];

/**
 * THƯ VIỆN MẪU DỰNG TỪ LỊCH SỬ MẪU, KHÔNG GÕ TAY — sửa 28/08 (mũi FOOTER).
 *
 * BUG ĐÃ CÓ TỪ ĐẦU VÀ CHỈ LỘ RA KHI CÓ NGƯỜI DÙNG THẬT NHÌN: bản gõ tay đặt id là `mock-lib-1`
 * / `mock-lib-2` trong khi lịch sử là `mock-hist-1` / `mock-hist-2`. Nhưng trong app THẬT,
 * `libraryTuNguon` chép NGUYÊN `h.id` sang thẻ thư viện — hai bảng dùng CHUNG một id, và mọi
 * chỗ nối hai bảng lại (thẻ thư viện tra lượt chạy của nó để mời «dùng lại tham số») đều tra
 * theo id. Fixture vi phạm bất biến ấy nên trong bản demo `?mmDemo=historyLibrary`, nút «dùng
 * lại» của MỌI thẻ thư viện đều mờ và tooltip nói «không còn bản ghi lượt chạy» — một lời nói
 * dối do dữ liệu mẫu sinh ra, không phải do mã sai.
 *
 * Nay dựng bằng CHÍNH hàm mà app dùng: fixture không còn cửa nào để lệch khỏi sản phẩm nữa —
 * id, tên file, ngày, kích thước đều suy ra một lượt. `Object.freeze` để một gate lỡ tay ghi
 * vào mảng mẫu thì nổ ngay tại chỗ chứ không đầu độc lượt chạy sau (nó vẫn deterministic:
 * không `Date.now()`, không `Math.random()`).
 */
export const SAMPLE_LIBRARY: readonly MiniMaxLibraryItem[] = Object.freeze(
  libraryTuNguon([...SAMPLE_HISTORY]),
);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ÁP KỊCH BẢN VÀO STORE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Đổ một kịch bản demo vào store — đi qua ACTION THẬT của store ở chỗ đi được (begin/progress/
 * cancel…) để chính máy trạng thái được duyệt cùng UI, chỉ setState thẳng cho phần dữ liệu mẫu
 * (history/library) vì phase này chưa có service nạp chúng.
 *
 * Hàm này KHÔNG tự kiểm dev flag — tách để gate chạy được dưới node. Lớp khoá nằm ở
 * `armMockFromLocation` (cửa duy nhất của UI) + gate grep import.
 *
 * @param generatingPercent chỉ dùng cho kịch bản `generating` — mặc định 40 để thanh tiến
 *        trình demo trông «đang chạy dở» thay vì 0% dễ tưởng là treo.
 */
export function applyMockScenario(scenario: MockScenario, generatingPercent = 40): void {
  const st = useStore.getState();

  // Mỗi kịch bản dựng từ nền sạch — duyệt UI cần trạng thái tinh, không cần cộng dồn.
  st.resetGeneration();
  useStore.setState({ history: [], library: [] });

  switch (scenario) {
    case 'engineReady':
      st.setEngineStatus('ready');
      break;

    case 'modelMissing':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'notInstalled');
      st.setPackageState('ref2va', 'notInstalled');
      break;

    case 'modelReady':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'ready');
      st.setPackageState('ref2va', 'ready');
      break;

    case 'idle':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'ready');
      st.resetGeneration();
      break;

    case 'generating':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'ready');
      st.beginGenerate();
      st.updateProgress(generatingPercent, 'denoise');
      break;

    case 'cancelled':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'ready');
      st.beginGenerate();
      st.updateProgress(generatingPercent, 'denoise');
      st.requestCancel();
      st.markCancelled();
      break;

    case 'error':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'ready');
      st.beginGenerate();
      // MÃ THẬT của bridge C (`native/h3-bridge/main.c`), không phải một mã riêng của mock:
      // một mock nói tiếng khác engine chính là chỗ nhánh `GENERATE_FAILED` chết của
      // `PreviewPanel.errorLabel` trốn được suốt (bug 28/08, mũi BUG-A).
      st.failGenerate('H3_GENERATE_FAILED');
      break;

    case 'completed':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'ready');
      st.beginGenerate();
      st.updateProgress(100, 'decode');
      st.completeGenerate('/Users/demo/Movies/SKY Engine/MiniMax/demo-out.mp4');
      break;

    case 'historyLibrary':
      st.setEngineStatus('ready');
      st.setPackageState('fl2va', 'ready');
      useStore.setState({ history: [...SAMPLE_HISTORY], library: [...SAMPLE_LIBRARY] });
      break;
  }
}
