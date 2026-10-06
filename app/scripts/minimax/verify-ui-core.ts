/**
 * GATE LÁ LÕI MINIMAX — `npm run check:minimax:ui-core`
 *
 *   npx tsx scripts/minimax/verify-ui-core.ts
 *
 * Checks four pure layers (no React, no Tauri, no network):
 *
 *   1. TIMING — temporal pattern `5 + 17n`, two pinned reference points: 10s → 243, 15s → 362.
 *      Con số này mà trôi là preview nói dối độ dài với người dùng.
 *   2. VALIDATION — bội 32, trần 768×1344, duration, seed, và các ca request theo mode.
 *   3. PRESETS — chỉ còn BẤT BIẾN CẤU TRÚC (thứ bậc steps, ba mức phân biệt, số nguyên dương,
 *      hợp đồng của `high`). GIÁ TRỊ ba bộ số nay do `check:minimax:preset-bench` canh, và nó
 *      canh bằng BẢNG ĐO chứ không bằng một con số chép cứng — xem chú thích tại chỗ ở mục
 *      PRESETS dưới, và `src/minimax/core/presetBench.ts`.
 *   4. STORE — bất biến loại trừ First/Last ↔ References ở TẦNG STATE (cả hai chiều, cả lúc
 *      chuyển mode), vòng đời generate, ghi history một cửa.
 *
 * Plus a STRUCTURE layer: the mock adapter must not leak outside src/minimax (grep of imports); IPC
 * goes through ONE door, `minimax/host.ts`, with a closed command whitelist; network/model URLs stay
 * banned in every TS file of src/minimax.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  actualSecondsForFrames,
  DURATION_PRESETS_S,
  frameCountForSeconds,
  isTemporalShape,
  MINIMAX_FPS,
  temporalRoundUp,
} from '../../src/minimax/core/timing';
import {
  MAX_PIXELS,
  validateDuration,
  validateOutputSize,
  validateRenderCanvasRequest,
  validateRequest,
  validateSeed,
} from '../../src/minimax/core/validation';
import {
  ASPECT_ORDER,
  ASPECT_SIZES,
  ENGINE_DEFAULT_DENOISE_REUSE,
  ENGINE_DEFAULT_DIT_LAYERS,
  ENGINE_DEFAULT_STEPS,
  LONG_CLIP_WARN_FRAMES,
  MAX_REFERENCES,
  MODEL_PACKAGES,
  PRESETS,
  isLongClip,
  renderLadder,
  requiredPackageForMode,
  validateRenderCanvas,
} from '../../src/minimax/core/presets';
import type { MiniMaxRequestDraft } from '../../src/minimax/core/types';
import {
  HISTORY_LIMIT,
  modeForTab,
  tabForMode,
  tabHasEngine,
  useStore,
} from '../../src/minimax/store/useStore';
import type { MiniMaxModeTab } from '../../src/minimax/store/useStore';
import {
  applyMockScenario,
  isMockEnabled,
  MOCK_SCENARIOS,
  SAMPLE_HISTORY,
  SAMPLE_LIBRARY,
} from '../../src/minimax/services/mockAdapter';
import { kiemDauVao } from '../../src/minimax/services/kiemDauVao';
import { chonKhoF2V, nhanKhungDauTuRetouch } from '../../src/minimax/services/nhanKhungDau';
import { applyRunAgain } from '../../src/minimax/services/reuseRun';
import { buildHistoryDoc, parseHistoryDoc } from '../../src/minimax/core/history';

const failures: string[] = [];
let checks = 0;

function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

function eq<T>(label: string, actual: T, expected: T): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(label, a === e, `nhận ${a}, mong ${e}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nTIMING — khuôn temporal 5 + 17n, 24 fps');

eq('fps là 24', MINIMAX_FPS, 24);
eq('MỐC SPEC: 10s → 243 frame', frameCountForSeconds(10), 243);
eq('MỐC SPEC: 15s → 362 frame', frameCountForSeconds(15), 362);
eq('5s → 124 frame (5×24=120, làm tròn LÊN khuôn)', frameCountForSeconds(5), 124);
eq('243 frame → 10.125s thật', actualSecondsForFrames(243), 10.125);
check('243 đúng khuôn 5+17n', isTemporalShape(243));
check('244 KHÔNG đúng khuôn', !isTemporalShape(244));
check('4 (dưới đáy khuôn) KHÔNG đúng khuôn', !isTemporalShape(4));
eq('Đã đúng khuôn thì giữ nguyên, không nhảy bậc', temporalRoundUp(243), 243);
eq('Lệch 1 là lên nguyên một bậc 17', temporalRoundUp(244), 260);
eq('Đáy khuôn là 5', temporalRoundUp(0), 5);
check(
  'MỌI mốc duration UI ra frame đúng khuôn',
  DURATION_PRESETS_S.every((s) => isTemporalShape(frameCountForSeconds(s))),
);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nVALIDATION — bội 32, trần pixel, duration, seed');

eq('Trần pixel đúng nguồn 768×1344', MAX_PIXELS, 1_032_192);
eq('1344×768 hợp lệ (điểm thiết kế của model — SÁT trần, không vượt)', validateOutputSize(1344, 768), []);
eq(
  'BẪY 1280×720: trông «chuẩn HD» nhưng 720 không chia hết 32',
  validateOutputSize(1280, 720),
  ['HEIGHT_NOT_MULTIPLE_32'],
);
eq(
  '100×100 trượt CẢ HAI cạnh (không phải bội 32)',
  validateOutputSize(100, 100),
  ['WIDTH_NOT_MULTIPLE_32', 'HEIGHT_NOT_MULTIPLE_32'],
);
eq('1344×800 bội 32 nhưng VƯỢT TRẦN pixel', validateOutputSize(1344, 800), ['PIXELS_OVER_CAP']);
eq('Cạnh 0 quy về lỗi bội 32, không lọt', validateOutputSize(0, 768), ['WIDTH_NOT_MULTIPLE_32']);
eq('Duration 10s hợp lệ', validateDuration(10), []);
eq('Duration 16s vượt trần V1', validateDuration(16), ['DURATION_OUT_OF_RANGE']);
eq('Duration 0.5s dưới sàn', validateDuration(0.5), ['DURATION_OUT_OF_RANGE']);
eq('Seed rỗng = random, hợp lệ', validateSeed(''), []);
eq('Seed chữ số hợp lệ', validateSeed('42'), []);
eq('Seed có chữ cái trượt', validateSeed('4a2'), ['SEED_INVALID']);
eq('Seed 20 chữ số trượt (tràn u64)', validateSeed('12345678901234567890'), ['SEED_INVALID']);

// Bản nháp nền hợp lệ — từng ca dưới chỉ bẻ MỘT thứ để mã lỗi trả về không lẫn nhau.
const nen: MiniMaxRequestDraft = {
  mode: 't2v',
  prompt: 'a cat',
  firstFramePath: null,
  lastFramePath: null,
  references: [],
  width: 1344,
  height: 768,
  durationSec: 10,
  seed: '',
};
const ref = { id: 'r1', kind: 'image' as const, displayName: 'a.png', path: '/a.png' };

eq('t2v đủ điều kiện → không lỗi', validateRequest(nen), []);
eq('Prompt rỗng bị gọi tên', validateRequest({ ...nen, prompt: '   ' }), ['PROMPT_EMPTY']);
eq(
  'i2v thiếu frame đầu',
  validateRequest({ ...nen, mode: 'i2v' }),
  ['FIRST_FRAME_MISSING'],
);
eq(
  'i2v chỉ có frame CUỐI: thiếu Start, nói đích danh',
  validateRequest({ ...nen, mode: 'i2v', lastFramePath: '/z.png' }),
  ['FIRST_FRAME_MISSING', 'LAST_WITHOUT_FIRST'],
);
eq(
  'i2v đủ frame đầu → sạch',
  validateRequest({ ...nen, mode: 'i2v', firstFramePath: '/a.png' }),
  [],
);
eq(
  'reference không có tham chiếu nào',
  validateRequest({ ...nen, mode: 'reference' }),
  ['REFERENCES_EMPTY'],
);
eq(
  'LOẠI TRỪ: anchor + reference trong cùng request là UNSUPPORTED_MODE_COMBINATION',
  validateRequest({ ...nen, mode: 'reference', firstFramePath: '/a.png', references: [ref] }),
  ['UNSUPPORTED_MODE_COMBINATION'],
);
eq(
  'LOẠI TRỪ chiều i2v: có refs lậu cũng cùng mã đó',
  validateRequest({ ...nen, mode: 'i2v', firstFramePath: '/a.png', references: [ref] }),
  ['UNSUPPORTED_MODE_COMBINATION'],
);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nPRESETS — hằng số một chỗ, không trôi');

/* CHỦ CŨ TRẢ VỀ CHỖ CŨ — 30/08, mũi SETUP.
   Sáng 30/08 một mũi đã gỡ phép đóng đinh giá trị khỏi đây, chuyển sang một gate đòi mỗi bộ số
   phải có MỘT LƯỢT SINH THẬT ở khổ sản xuất đứng sau. Lý lẽ ấy đẹp nhưng đặt nhầm chỗ, vì ba
   con số này KHÔNG phải phát minh của app: chúng là MẶC ĐỊNH CÔNG BỐ của engine, đọc thẳng từ
   `h3.h:16-17` và `h3.h:131` (H3_PARAMS_DEFAULT). Một con số có mã nguồn engine đứng sau thì
   không cần một cái đồng hồ bấm giờ đứng sau nữa — và cái gate kia thì KHÔNG THỂ xanh trên máy
   sản xuất của Đại ca, nơi cấm mọi lượt sinh thử.
   Nên ở đây đóng đinh lại GIÁ TRỊ, và đóng đinh cả CÂU GIẢI THÍCH: ai hạ hai trường này về
   `l45 / r2` (đúng cái bẫy bản 4.1 mắc, vì cột tên là «Default» trong bảng README) sẽ phải sửa
   dòng gate và sẽ phải đọc lý do khi sửa. `check:minimax:preset-bench` canh phần còn lại: rằng
   ba bộ số ấy có hàng trong sổ đo, và rằng presets.ts còn dẫn nguồn. */
eq(
  'Draft = mặc định engine ở hai trường không lộ ra UI, 10 bước',
  PRESETS.draft,
  { steps: 10, ditLayers: 50, denoiseReuse: 1 },
);
eq(
  'Balanced = H3_PARAMS_DEFAULT NGUYÊN VĂN (h3.h:16-17 + h3.h:131)',
  PRESETS.balanced,
  { steps: 20, ditLayers: 50, denoiseReuse: 1 },
);
eq(
  'High = mặc định engine, 30 bước (mức chậm nhất, nét nhất)',
  PRESETS.high,
  { steps: 30, ditLayers: 50, denoiseReuse: 1 },
);
check(
  'Thứ bậc steps: draft < balanced < high',
  PRESETS.draft.steps < PRESETS.balanced.steps && PRESETS.balanced.steps < PRESETS.high.steps,
  `draft ${PRESETS.draft.steps} · balanced ${PRESETS.balanced.steps} · high ${PRESETS.high.steps}`,
);
check(
  'Ba bộ số PHÂN BIỆT nhau (ba mức mà trùng số là ba nút nói dối)',
  new Set((['draft', 'balanced', 'high'] as const).map((m) => JSON.stringify(PRESETS[m]))).size === 3,
);
check(
  'Mọi trường preset là số nguyên dương (bridge C từ chối steps < 1)',
  (['draft', 'balanced', 'high'] as const).every((m) =>
    ([PRESETS[m].steps, PRESETS[m].ditLayers, PRESETS[m].denoiseReuse] as const).every(
      (v) => Number.isInteger(v) && v > 0,
    ),
  ),
);
/* KHÔNG MỨC NÀO ĐƯỢC TỰ CHẾ hai trường này — kể cả một mức thêm sau. Viết dạng «mọi mức» chứ
   không dạng ba dòng riêng: thêm mức thứ tư mà quên gate là đúng cách con số cũ lẻn về. */
for (const m of ['draft', 'balanced', 'high'] as const) {
  eq(`${m}: ditLayers = mặc định engine (${ENGINE_DEFAULT_DIT_LAYERS})`, PRESETS[m].ditLayers, ENGINE_DEFAULT_DIT_LAYERS);
  eq(`${m}: denoiseReuse = mặc định engine (${ENGINE_DEFAULT_DENOISE_REUSE})`, PRESETS[m].denoiseReuse, ENGINE_DEFAULT_DENOISE_REUSE);
}
eq('Balanced đứng ĐÚNG số bước mặc định công bố', PRESETS.balanced.steps, ENGINE_DEFAULT_STEPS);

/* ── KHUNG VẼ TRONG — lưới nấc phải là NẤC, không phải phần trăm ──────────────────────────── */
{
  const nac169 = renderLadder(1344, 768);
  eq(
    '16:9 (1344×768) có ĐÚNG sáu nấc hợp lệ — không nhiều hơn, không ít hơn',
    nac169.map((n) => `${n.width}x${n.height}`),
    ['224x128', '448x256', '672x384', '896x512', '1120x640', '1344x768'],
  );
  eq(
    '4:3 (1152×864) có chín nấc, bước 128×96',
    renderLadder(1152, 864).map((n) => `${n.width}x${n.height}`),
    ['128x96', '256x192', '384x288', '512x384', '640x480', '768x576', '896x672', '1024x768', '1152x864'],
  );
  check('1:1 (960×960) — mọi bội 32 hợp lệ, ba mươi nấc', renderLadder(960, 960).length === 30);
  check('Nấc cuối LUÔN là chính khung ra (nếu không thì «không đặt» và «đặt tối đa» khác nhau)',
    ASPECT_ORDER.every((a) => {
      const s2 = ASPECT_SIZES[a];
      const l = renderLadder(s2.width, s2.height);
      return l.length > 0 && l[l.length - 1].width === s2.width && l[l.length - 1].height === s2.height;
    }));
  check('MỌI nấc của MỌI tỉ lệ đều qua được validateRenderCanvas (lưới và luật cùng một sự thật)',
    ASPECT_ORDER.every((a) => {
      const s2 = ASPECT_SIZES[a];
      return renderLadder(s2.width, s2.height).every(
        (n) => validateRenderCanvas(n.width, n.height, s2.width, s2.height) === null,
      );
    }));
  eq('Đường lui 0/0 hợp lệ (và LÀ mặc định)', validateRenderCanvas(0, 0, 1344, 768), null);
  eq('Chỉ đặt một cạnh → PAIR', validateRenderCanvas(672, 0, 1344, 768), 'RENDER_CANVAS_PAIR');
  /* CA ĐẮT NHẤT: «75% của 1344» = 1008. Nghe hợp lý, chia hết cho 16, và nếu lọt xuống thì
     engine từ chối SAU KHI ĐÃ NẠP MODEL — người dùng chờ vài phút rồi ăn H3_GENERATE_FAILED. */
  eq('«75% của 1344» = 1008 → STEP (1008 không chia hết 32)', validateRenderCanvas(1008, 576, 1344, 768), 'RENDER_CANVAS_STEP');
  eq('Bội 32 nhưng sai tỉ lệ (704×384) → ASPECT', validateRenderCanvas(704, 384, 1344, 768), 'RENDER_CANVAS_ASPECT');
  eq('Lớn hơn khung ra → TOO_BIG', validateRenderCanvas(1568, 896, 1344, 768), 'RENDER_CANVAS_TOO_BIG');
  eq('Cạnh < 32 → STEP', validateRenderCanvas(16, 8, 1344, 768), 'RENDER_CANVAS_STEP');
}

/* ── ĐOẠN DÀI + TRẦN THAM CHIẾU ───────────────────────────────────────────────────────────── */
eq('Mốc cảnh báo đoạn dài = 124 khung, tức ĐÚNG 5 giây theo khuôn 5+17n', LONG_CLIP_WARN_FRAMES, frameCountForSeconds(5));
check('124 khung CHƯA cảnh báo (đúng mốc thì im)', !isLongClip(124));
check('125 khung đã cảnh báo', isLongClip(125));
check('362 khung (15 giây, mức cao nhất UI cho chọn) có cảnh báo', isLongClip(frameCountForSeconds(15)));
eq('Trần tham chiếu = 12, ĐÚNG con số engine (h3.c:582), KHÔNG phải 16 của mảng cầu', MAX_REFERENCES, 12);

/* ── HAI SEAM MỚI PHẢI CÓ PHÉP THỬ, KHÔNG ĐƯỢC SỐNG BẰNG NIỀM TIN ──────────────────────────
   Cả hai đều là cửa vừa mở lượt 30/08 mà chưa phép nào đi qua:

   ① `validateRequest` + trần tham chiếu. Con số 12 đã có phép soi ở trên, nhưng đó là soi HẰNG.
      Hằng đúng mà nhánh `if` trong `validateRequest` viết nhầm dấu (`>=` thay vì `>`) thì hằng
      vẫn 12 và gate vẫn xanh — nên phải bắn thật qua cửa, và phải bắn ĐÚNG HAI BÊN của mốc.

   ② `validateRenderCanvasRequest` — hàm bọc đổi `RenderCanvasCode` → `MiniMaxValidationCode`.
      HÔM NAY CHƯA AI GỌI NÓ (chưa có cần gạt khung vẽ trong trên UI, và `MiniMaxRequestDraft`
      chưa mang hai trường ấy). Một hàm không ai gọi VÀ không ai thử là một hàm sẽ mục: ngày
      mở cần gạt, người ta cắm nó vào và tin rằng nó đúng vì «nó có sẵn từ lâu». Phép dưới đây
      là thứ khiến niềm tin ấy có cơ sở — nó đóng đinh CẢ BỐN mã lẫn đường lui 0/0. */
{
  const nRef = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `r${i}`, kind: 'image' as const, displayName: `${i}.png`, path: `/${i}.png`,
    }));
  eq('12 tham chiếu ĐI QUA validateRequest (đúng mốc thì im)',
    validateRequest({ ...nen, mode: 'reference', references: nRef(12) }), []);
  eq('13 tham chiếu bị validateRequest gọi tên (bắn thật qua cửa, không chỉ soi hằng)',
    validateRequest({ ...nen, mode: 'reference', references: nRef(13) }), ['TOO_MANY_REFERENCES']);

  // Hàm bọc: đường lui 0/0 phải RỖNG, và bốn bệnh phải ra đúng bốn mã của UI.
  eq('Bọc · đường lui 0/0 → không lỗi', validateRenderCanvasRequest(0, 0, 1344, 768), []);
  eq('Bọc · chỉ một cạnh → PAIR', validateRenderCanvasRequest(672, 0, 1344, 768), ['RENDER_CANVAS_PAIR']);
  eq('Bọc · 1008 không bội 32 → STEP', validateRenderCanvasRequest(1008, 576, 1344, 768), ['RENDER_CANVAS_STEP']);
  eq('Bọc · lớn hơn khung ra → TOO_BIG', validateRenderCanvasRequest(1568, 896, 1344, 768), ['RENDER_CANVAS_TOO_BIG']);
  eq('Bọc · sai tỉ lệ → ASPECT', validateRenderCanvasRequest(704, 384, 1344, 768), ['RENDER_CANVAS_ASPECT']);
  // Mọi nấc của lưới phải đi qua ĐƯỢC hàm bọc — lưới và cửa UI cùng một sự thật.
  check('Bọc · mọi nấc của renderLadder đều qua cửa UI',
    renderLadder(1344, 768).every((n) => validateRenderCanvasRequest(n.width, n.height, 1344, 768).length === 0));
}
/* CẢNH BÁO ĐOẠN DÀI PHẢI THẬT SỰ ĐƯỢC NỐI VÀO UI, và phải KHÔNG hứa phút.
   Hàm thuần ở trên đúng mà không ai gọi thì cảnh báo không tồn tại — đây là chỗ nối. */
{
  // Đường dẫn tính tại chỗ: hằng `SRC` của file này khai ở CUỐI (mục soi cây nguồn), mà khối
  // preset thì đứng đầu — dùng nó ở đây là chạm một `const` chưa khởi tạo.
  const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
  const gc = readFileSync(join(srcDir, 'minimax', 'components', 'GenerateControls.tsx'), 'utf8');
  check('GenerateControls có hỏi isLongClip (cảnh báo được NỐI vào UI, không phải hàm mồ côi)', /isLongClip\(/.test(gc));
  const i18nSrc = readFileSync(join(srcDir, 'lib', 'i18n.ts'), 'utf8');
  const cau = /'Long clips get expensive fast[^']*':\s*\n?\s*'([^']*)'/.exec(i18nSrc)?.[1] ?? '';
  check('Có bản VI cho câu cảnh báo đoạn dài', cau.length > 0);
  /* CẤM HỨA PHÚT — chưa ai đo đường cong ấy trên máy này, và một con số bịa ra sẽ được người
     dùng lấy làm kế hoạch rồi trách app khi sai. Chỉ được nói XU HƯỚNG. */
  check('Câu cảnh báo KHÔNG mang một con số phút/giờ nào', !/\d+\s*(phút|giờ|minute|hour)/.test(cau), cau);
}
check(
  'MỌI kích thước tỉ lệ đều qua được validateOutputSize',
  ASPECT_ORDER.every((a) => validateOutputSize(ASPECT_SIZES[a].width, ASPECT_SIZES[a].height).length === 0),
);
eq('Đủ 5 tỉ lệ, đúng thứ tự spec', [...ASPECT_ORDER], ['16:9', '9:16', '1:1', '4:3', '3:4']);
{
  /* The RAM mode hint is computed by RUST (`minimax_model_status` → `recommendedMemoryMode`) and the UI only
     reads that field — so the check reads the Rust line itself, never a TS twin (rule: machine ≥ 96 GB ⇒ Fast). */
  const rs = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src-tauri', 'src', 'minimax.rs'), 'utf8');
  check('Rust gợi ý Fast khi RAM ≥ 96 GB, dưới thì Low Memory (spec §9)',
    /recommended_memory_mode:\s*if ram_gb >= 96 \{ "fast" \} else \{ "lowMemory" \}/.test(rs));
}
eq('t2v cần FL2VA', requiredPackageForMode('t2v'), 'fl2va');
eq('i2v cần FL2VA', requiredPackageForMode('i2v'), 'fl2va');
eq('reference cần Ref2VA', requiredPackageForMode('reference'), 'ref2va');
check(
  'Hai gói, KHÔNG có gói «full 498 GB»',
  Object.keys(MODEL_PACKAGES).sort().join(',') === 'fl2va,ref2va',
);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nSTORE — bất biến loại trừ + vòng đời generate');

/** Cả hai bên cùng có hàng là bất biến vỡ — soi sau MỖI bước mutate bên dưới. */
function batBienConNguyen(): boolean {
  const s = useStore.getState();
  const coAnchor = s.firstFramePath !== null || s.lastFramePath !== null;
  return !(coAnchor && s.references.length > 0);
}

{
  const st = useStore.getState();

  // Chiều 1: đang có reference, đặt anchor → khay phải RỖNG.
  st.setMode('reference');
  st.addReference('image', 'a.png', '/a.png');
  eq('Thêm được tham chiếu', useStore.getState().references.length, 1);
  st.setFirstFrame('/first.png');
  eq('Đặt frame đầu XOÁ khay reference', useStore.getState().references.length, 0);
  check('Bất biến còn nguyên sau chiều 1', batBienConNguyen());

  // Chiều 2: đang có anchor, thêm reference → anchor phải null.
  st.addReference('video', 'b.mp4', '/b.mp4');
  eq('Thêm tham chiếu XOÁ frame đầu', useStore.getState().firstFramePath, null);
  eq('… và frame cuối', useStore.getState().lastFramePath, null);
  check('Bất biến còn nguyên sau chiều 2', batBienConNguyen());

  // Chuyển mode: TRƯỜNG ĐANG DÙNG vẫn loại trừ (reference → i2v thì khay rỗng; i2v → reference
  // thì anchor null). ĐỔI KỲ VỌNG 26/09, KHÔNG XOÁ PHÉP: lựa chọn của tab vừa rời nay được CẤT
  // và trả lại khi quay về — phép «bị dọn» giữ nguyên câu hỏi trên trường đang dùng, và thêm
  // phép «trả lại» mà bản cũ (xoá hẳn) không bao giờ qua được.
  st.setMode('i2v');
  eq('Sang i2v: khay reference rời trường đang dùng', useStore.getState().references.length, 0);
  st.setFirstFrame('/first.png');
  st.setLastFrame('/last.png');
  st.setMode('reference');
  eq('Sang reference: frame đầu rời trường đang dùng', useStore.getState().firstFramePath, null);
  eq('… frame cuối cũng vậy', useStore.getState().lastFramePath, null);
  eq('… và khay CẤT lúc rời reference được trả lại', useStore.getState().references.map((r) => r.displayName), ['b.mp4']);
  check('Bất biến còn nguyên khi trả nháp reference', batBienConNguyen());
  st.setMode('i2v');
  eq('Quay lại i2v: hai khung neo + công tắc được trả lại',
    [useStore.getState().firstFramePath, useStore.getState().lastFramePath, useStore.getState().wantEndFrame],
    ['/first.png', '/last.png', true]);
  check('Bất biến còn nguyên khi trả nháp i2v', batBienConNguyen());
  // Dọn cả hai nháp qua mutator THẬT để khối sau bắt đầu từ trống.
  st.setFirstFrame(null);
  st.setWantEndFrame(false);
  st.setMode('reference');
  for (const r of [...useStore.getState().references]) st.removeReference(r.id);
  st.setMode('t2v');
  check('Bất biến còn nguyên sau các cú chuyển mode', batBienConNguyen());
}

{
  // Thứ tự tham chiếu là ngữ nghĩa — moveReference phải sắp đúng và kẹp biên.
  const st = useStore.getState();
  st.setMode('reference');
  st.addReference('image', '1.png', '/1.png');
  st.addReference('image', '2.png', '/2.png');
  st.addReference('image', '3.png', '/3.png');
  const ids = useStore.getState().references.map((r) => r.id);
  st.moveReference(ids[2], 0);
  eq(
    'Kéo Picture 3 lên đầu',
    useStore.getState().references.map((r) => r.displayName),
    ['3.png', '1.png', '2.png'],
  );
  st.moveReference(ids[2], 99);
  eq(
    'Chỉ số quá đuôi bị kẹp về cuối, không nổ',
    useStore.getState().references.map((r) => r.displayName),
    ['1.png', '2.png', '3.png'],
  );
  st.removeReference(ids[0]);
  eq('Xoá đúng một tham chiếu', useStore.getState().references.length, 2);
  st.setMode('t2v');
}

{
  // Vòng đời generate + ghi history MỘT CỬA tại completeGenerate.
  const st = useStore.getState();
  st.setPrompt('a cat surfing');
  st.setDurationSec(10);
  st.setSeed('42');
  st.beginGenerate();
  eq('begin → generating, 0%', useStore.getState().genStatus, 'generating');
  st.updateProgress(55, 'denoise');
  eq('progress cập nhật percent', useStore.getState().genPercent, 55);
  eq('… và phase', useStore.getState().genPhase, 'denoise');
  st.completeGenerate('/out/demo.mp4');
  const sau = useStore.getState();
  eq('complete → completed', sau.genStatus, 'completed');
  eq('outputPath vào state', sau.genOutputPath, '/out/demo.mp4');
  eq('History được ghi NGAY tại complete — một cửa', sau.history.length, 1);
  eq('Bản ghi chụp đúng frame từ duration', sau.history[0].frames, 243);
  eq('… đúng seed', sau.history[0].seed, '42');
  eq('… fps literal 24', sau.history[0].fps, 24);
  eq('… đúng kích thước của tỉ lệ đang chọn', sau.history[0].width, 1344);
  st.updateProgress(10, 'denoise');
  eq('Progress về MUỘN sau completed bị nuốt im lặng', useStore.getState().genPercent, 100);

  // Huỷ là quá trình hai nhịp: cancelling (UI bấm) → cancelled (bridge xác nhận, phase sau).
  st.beginGenerate();
  st.requestCancel();
  eq('requestCancel giữa chừng → cancelling', useStore.getState().genStatus, 'cancelling');
  st.markCancelled();
  eq('markCancelled → cancelled', useStore.getState().genStatus, 'cancelled');
  st.requestCancel();
  eq('requestCancel lúc KHÔNG chạy là no-op', useStore.getState().genStatus, 'cancelled');

  st.beginGenerate();
  st.failGenerate('GENERATE_FAILED');
  eq('fail → error kèm mã thô', useStore.getState().genError, 'GENERATE_FAILED');
  st.resetGeneration();
  eq('reset → idle sạch', useStore.getState().genStatus, 'idle');

  /* ══ BẢN GHI PHẢI TẢ LƯỢT ĐÃ CHẠY, KHÔNG TẢ Ô NHẬP LÚC XONG (lỗi dữ liệu 12/09) ══════════
     Cụm Create KHÔNG khoá trong lúc render (đúng chuẩn Resolve/Premiere: soạn cảnh kế trong
     lúc chờ). Request đã đóng băng từ lúc bấm, nên bản ghi cũng phải đóng băng theo — nếu
     không, đổi tỉ lệ giữa một lượt 15 phút là ghi VĨNH VIỄN xuống đĩa một bản ghi tả một lượt
     chưa từng xảy ra (thẻ vẽ khung dọc cho video ngang, «Dùng lại» dựng lại cấu hình ma).
     Ba phép: một ÂM (đổi giữa lượt), một DƯƠNG (không đổi gì — để phép âm không thể qua bằng
     một hàm trả hằng số), một chặn ĐỘ LỆCH TƯƠNG LAI (bản ghi trùng khít ảnh chụp). */
  {
    st.resetGeneration();
    st.setAspect('16:9');
    st.setDurationSec(10);
    st.setPreset('balanced');
    st.setPrompt('PROMPT A');
    const chup = st.beginGenerate();
    // … Boss soạn cảnh kế trong lúc lượt A còn chạy.
    st.setAspect('9:16');
    st.setDurationSec(5);
    st.setPreset('draft');
    st.setPrompt('PROMPT B');
    st.completeGenerate('/out/luot-A.mp4');
    const banGhi = useStore.getState().history[0];
    eq('ÂM · đổi tỉ lệ giữa lượt: bản ghi giữ KHỔ của lượt đã gửi engine', [banGhi.width, banGhi.height], [1344, 768]);
    eq('ÂM · … giữ số KHUNG của lượt đã gửi (10s → 243), không phải 5s', banGhi.frames, 243);
    eq('ÂM · … giữ MỨC chất lượng đã chạy', banGhi.preset, 'balanced');
    eq('ÂM · … giữ PROMPT đã gửi, không phải câu đang gõ dở cho cảnh sau', banGhi.prompt, 'PROMPT A');
    eq('… và ảnh chụp TAN sau kết cục (lượt sau không ăn ảnh chụp đời trước)',
      useStore.getState().genSnapshot, null);
    eq('BẢN GHI TRÙNG KHÍT ẢNH CHỤP — chặn độ lệch của ngày ai đó thêm một trường',
      [banGhi.mode, banGhi.prompt, banGhi.width, banGhi.height, banGhi.frames, banGhi.preset, banGhi.memoryMode],
      [chup.mode, chup.prompt, chup.width, chup.height, chup.frames, chup.preset, chup.memoryMode]);

    // ĐỐI CHỨNG DƯƠNG: không đụng gì giữa lượt ⇒ bản ghi mang đúng bộ ĐANG chọn (9:16 · 5s ·
    // draft · PROMPT B). Không có nhánh này thì một hàm trả hằng số cũng qua được ba phép trên.
    st.resetGeneration();
    st.beginGenerate();
    st.completeGenerate('/out/luot-B.mp4');
    const banGhiB = useStore.getState().history[0];
    eq('DƯƠNG · không đổi gì giữa lượt: bản ghi mang đúng bộ đang chọn',
      [banGhiB.width, banGhiB.height, banGhiB.frames, banGhiB.preset, banGhiB.prompt],
      [768, 1344, 124, 'draft', 'PROMPT B']);

    // Ca F2V: đổi TAB giữa lượt — bản ghi không được mất hai tên khung (từ 26/09 cụm Create
    // cũng không mất: nháp F2V được cất, xem khối NHÁP THEO TAB).
    st.resetGeneration();
    st.setModeTab('f2v');
    st.setFirstFrame('/anh/dau.png');
    st.setWantEndFrame(true);
    st.setLastFrame('/anh/cuoi.png');
    st.beginGenerate();
    st.setModeTab('t2v');
    st.completeGenerate('/out/luot-F2V.mp4');
    const banGhiF = useStore.getState().history[0];
    eq('F2V · đổi tab giữa lượt: bản ghi vẫn là i2v', banGhiF.mode, 'i2v');
    eq('F2V · … và vẫn còn đủ TÊN hai khung neo',
      [banGhiF.firstFrameName, banGhiF.lastFrameName], ['dau.png', 'cuoi.png']);

    st.resetGeneration();
    st.setModeTab('t2v');
    st.setAspect('16:9');
    st.setDurationSec(10);
    st.setPreset('balanced');
    st.setPrompt('a cat surfing');
    st.clearHistory();
  }

  // Trần history: đổ quá HISTORY_LIMIT lượt, sổ không phình vô hạn.
  for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) {
    st.beginGenerate();
    st.completeGenerate(`/out/${i}.mp4`);
  }
  eq('History bị kẹp ở trần', useStore.getState().history.length, HISTORY_LIMIT);

  // The Library is built FROM history — ONE source, so every view stays in sync.
  eq('Library đồng bộ cùng trần với history (một nguồn)', useStore.getState().library.length, HISTORY_LIMIT);
  eq(
    'Thẻ library mang fileName là basename của outputPath',
    useStore.getState().library[0].fileName,
    `${HISTORY_LIMIT + 4}.mp4`,
  );
  {
    const idDau = useStore.getState().history[0].id;
    useStore.getState().setMissingOutputs([idDau]);
    eq('Danh sách file-mất nhận nguyên khối', useStore.getState().missingOutputIds[0], idDau);
    useStore.getState().removeHistoryItem(idDau);
    eq('removeHistoryItem rút cả history', useStore.getState().history.some((h) => h.id === idDau), false);
    eq('… cả library', useStore.getState().library.some((l) => l.id === idDau), false);
    eq('… cả sổ file-mất (không badge ma)', useStore.getState().missingOutputIds.length, 0);
  }
  st.clearHistory();
  eq('clearHistory dọn sạch', useStore.getState().history.length, 0);
  eq('clearHistory dọn cả library', useStore.getState().library.length, 0);

  // hydrateHistory (đường đọc file lúc mở app) đổ cả hai sổ từ một danh sách đã kiểm.
  useStore.getState().hydrateHistory([
    {
      id: 'hy-1', createdAt: '2026-08-28T04:00:00.000Z', mode: 't2v', prompt: 'x',
      outputPath: '/out/hy.mp4', width: 512, height: 288, frames: 22, fps: 24,
      seed: '42', preset: 'draft', memoryMode: 'fast', references: [],
    },
  ]);
  eq('hydrateHistory đổ history', useStore.getState().history.length, 1);
  eq('… và library cùng id', useStore.getState().library[0].id, 'hy-1');
  st.clearHistory();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nMODE TAB — bốn tab UI ↔ ba mode engine (cột điều khiển, Plan 03 Task 4)');

/*
 * CẬP NHẬT KỲ VỌNG 28/08 — VÌ SAO khối này đổi tên tab mà KHÔNG mất phép nào:
 *
 *  · Điểm 3 Đại ca: hai tab cũ «start» + «startEnd» ứng với CÙNG mode engine `i2v`, nay gộp
 *    thành MỘT tab `f2v`, khung cuối thành công tắc `wantEndFrame` bên trong. Mọi phép cũ vẫn
 *    còn, chỉ đổi chỗ đứng: phép «đổi startEnd → start thì last_frame bị dọn» nay là phép
 *    «TẮT công tắc thì last_frame bị dọn» — cùng một dữ liệu ma bị chặn, cùng một lý do.
 *  · Điểm 5 Đại ca: thêm tab `upscale` KHÔNG có mode engine (`modeForTab` trả null). Bất biến
 *    tổng vì thế nới đúng một ca: ở tab null, `mode` GIỮ NGUYÊN mode engine cuối cùng.
 */
{
  // Ánh xạ tab → mode là hàm MỘT CHỖ — bốn giá trị đóng đinh, lệch một là ModeTabs bày sai UI.
  eq('tab t2v → mode t2v', modeForTab('t2v'), 't2v');
  eq('tab f2v → mode i2v (F2V bao CẢ ca có khung cuối)', modeForTab('f2v'), 'i2v');
  eq('tab reference → mode reference', modeForTab('reference'), 'reference');
  eq('tab upscale → null (CHƯA nối engine, không bịa mode)', modeForTab('upscale'), null);

  eq('tabHasEngine(t2v)', tabHasEngine('t2v'), true);
  eq('tabHasEngine(f2v)', tabHasEngine('f2v'), true);
  eq('tabHasEngine(reference)', tabHasEngine('reference'), true);
  eq('tabHasEngine(upscale) = false → Generate phải mờ', tabHasEngine('upscale'), false);

  // Chiều ngược: mỗi mode engine có ĐÚNG MỘT tab sau khi gộp (không còn phải đoán start hay
  // startEnd) — đây là phép thay cho hai phép `tabForMode` cũ.
  eq('tabForMode(i2v) → f2v (một mode một tab)', tabForMode('i2v'), 'f2v');
  eq('tabForMode(t2v) → t2v', tabForMode('t2v'), 't2v');
  eq('tabForMode(reference) → reference', tabForMode('reference'), 'reference');

  const st = useStore.getState();

  st.setModeTab('t2v');
  eq('setModeTab đồng bộ mode', useStore.getState().mode, 't2v');

  // CHỖ ĐỨNG MỚI của phép «startEnd → start dọn frame cuối»: nay hai ca ở CÙNG tab `f2v`, nên
  // ranh giới là CÔNG TẮC. Tắt công tắc mà giá trị còn nằm lại là một request F2V mang lậu
  // last_frame vô hình — đúng dữ liệu ma mà phép cũ chặn.
  st.setModeTab('f2v');
  st.setFirstFrame('/dau.png');
  st.setLastFrame('/cuoi.png');
  eq('chọn khung cuối thì công tắc TỰ BẬT (không có ô ảnh vô hình)', useStore.getState().wantEndFrame, true);
  st.setWantEndFrame(false);
  eq('tắt công tắc: frame cuối bị dọn', useStore.getState().lastFramePath, null);
  eq('… frame đầu GIỮ NGUYÊN (vẫn thuộc tab F2V)', useStore.getState().firstFramePath, '/dau.png');
  eq('… vẫn ở nguyên tab f2v, không bị nhảy tab', useStore.getState().modeTab, 'f2v');

  // Sang reference: anchor về null; quay về t2v: khay reference về rỗng — cùng luật dọn setMode.
  st.setModeTab('reference');
  eq('f2v → reference: anchor bị dọn', useStore.getState().firstFramePath, null);
  st.addReference('image', 'a.png', '/a.png');
  st.setModeTab('t2v');
  eq('reference → t2v: khay bị dọn', useStore.getState().references.length, 0);

  // Tab Upscale (điểm 5): dọn CẢ HAI bên, và `mode` engine GIỮ NGUYÊN vì tab này không có mode.
  st.setModeTab('f2v');
  st.setFirstFrame('/dau.png');
  st.setLastFrame('/cuoi.png');
  st.setModeTab('upscale');
  eq('f2v → upscale: frame đầu bị dọn', useStore.getState().firstFramePath, null);
  eq('… frame cuối bị dọn', useStore.getState().lastFramePath, null);
  eq('… công tắc khung cuối TẮT', useStore.getState().wantEndFrame, false);
  eq('… mode engine GIỮ NGUYÊN i2v (không bẻ thành giá trị bịa)', useStore.getState().mode, 'i2v');
  st.setModeTab('reference');
  st.addReference('image', 'a.png', '/a.png');
  st.setModeTab('upscale');
  eq('reference → upscale: khay bị dọn', useStore.getState().references.length, 0);

  // setMode (the mock/gate/generate path, NOT through a tab) must keep modeTab in sync too.
  st.setModeTab('f2v');
  st.setFirstFrame('/dau.png');
  st.setLastFrame('/cuoi.png');
  st.setMode('i2v');
  eq('setMode(i2v) khi có last_frame → tab f2v', useStore.getState().modeTab, 'f2v');
  st.setMode('t2v');
  eq('setMode(t2v) → tab t2v', useStore.getState().modeTab, 't2v');
  st.setMode('i2v');
  eq('setMode(i2v) không last_frame → vẫn tab f2v (một mode một tab)', useStore.getState().modeTab, 'f2v');

  // Bất biến tổng: sau MỌI bước ở trên, modeForTab(modeTab) === mode HOẶC là null (tab Upscale,
  // nơi mode engine đứng yên chờ người dùng quay lại).
  const TABS: readonly MiniMaxModeTab[] = ['t2v', 'f2v', 'reference', 'upscale'];
  for (const tab of TABS) {
    const modeTruoc = useStore.getState().mode;
    st.setModeTab(tab);
    const s = useStore.getState();
    const mongDoi = modeForTab(tab);
    check(
      `bất biến modeForTab(modeTab) === mode tại tab ${tab}`,
      mongDoi === null ? s.mode === modeTruoc : s.mode === mongDoi,
    );
  }
  st.setModeTab('t2v');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nNHÁP THEO TAB — đổi tab CẤT/TRẢ lựa chọn; request chỉ mang đầu vào của tab đang gửi (26/09)');

{
  const st = useStore.getState();
  const S = () => useStore.getState();
  st.resetGeneration();
  st.setPrompt('nháp theo tab');
  // Dựng nháp ở CẢ HAI tab có đầu vào riêng. Khay cất từ các khối trên VẪN CÒN (đúng hành vi
  // mới) — dọn qua mutator thật trước để thứ tự so sánh dưới đây là của khối này.
  st.setModeTab('f2v');
  st.setFirstFrame('/nhap/dau.png');
  st.setLastFrame('/nhap/cuoi.png');
  st.setModeTab('reference');
  for (const r of [...S().references]) st.removeReference(r.id);
  st.addReference('image', 'r1.png', '/nhap/r1.png');
  st.addReference('video', 'r2.mp4', '/nhap/r2.mp4');

  st.setModeTab('t2v');
  const d0 = S().requestDraft();
  eq('T2V: request KHÔNG mang khung neo lẫn tham chiếu của hai nháp cất',
    [d0.firstFramePath, d0.lastFramePath, d0.references.length], [null, null, 0]);
  const c0 = S().chupHienTai();
  eq('… ảnh chụp cũng không', [c0.firstFrameName, c0.lastFrameName, c0.references.length], [null, null, 0]);
  eq('… validateRequest của T2V sạch (nháp cất không gây UNSUPPORTED_MODE_COMBINATION)', validateRequest(d0), []);

  st.setModeTab('upscale');
  st.setModeTab('reference');
  eq('Reference: khay trả lại ĐÚNG thứ tự sau hai cú đổi tab (qua cả Upscale)',
    S().references.map((r) => r.path), ['/nhap/r1.png', '/nhap/r2.mp4']);
  const d1 = S().requestDraft();
  eq('… request Reference KHÔNG mang khung neo cất của F2V', [d1.firstFramePath, d1.lastFramePath], [null, null]);
  eq('… và qua validateRequest sạch', validateRequest(d1), []);

  st.setModeTab('f2v');
  eq('F2V: khung đầu · khung cuối · công tắc được trả lại',
    [S().firstFramePath, S().lastFramePath, S().wantEndFrame], ['/nhap/dau.png', '/nhap/cuoi.png', true]);
  const d2 = S().requestDraft();
  eq('… request F2V KHÔNG mang tham chiếu cất', [d2.mode, d2.references.length], ['i2v', 0]);

  // Tắt công tắc rồi đi-về: trả đúng trạng thái lúc rời, không «hồi sinh» khung cuối đã tắt.
  st.setWantEndFrame(false);
  st.setModeTab('t2v');
  st.setModeTab('f2v');
  eq('tắt công tắc rồi đi-về: khung cuối KHÔNG hồi sinh', [S().lastFramePath, S().wantEndFrame], [null, false]);
  st.setLastFrame('/nhap/cuoi.png');

  // Lượt ĐANG CHẠY dùng ảnh chụp bất biến: đổi tab + sửa nháp giữa lượt không đổi request/bản ghi.
  const chup = st.beginGenerate();
  st.setModeTab('reference');
  st.setModeTab('f2v');
  st.setFirstFrame('/nhap/dau-moi.png');
  eq('ảnh chụp của lượt đang chạy giữ khung đầu LÚC BẤM', [chup.firstFrameName, S().genSnapshot?.firstFrameName], ['dau.png', 'dau.png']);
  st.completeGenerate('/out/nhap-theo-tab.mp4');
  eq('… bản ghi lịch sử cũng vậy', [S().history[0].firstFrameName, S().history[0].lastFrameName], ['dau.png', 'cuoi.png']);
  st.resetGeneration();

  // FILE MẤT: gỡ khỏi trường đang dùng LẪN nháp cất, và ghi tên để nói ra.
  st.boDauVaoMat(['/nhap/cuoi.png', '/nhap/r2.mp4']);
  eq('boDauVaoMat: khung cuối mất rời trường đang dùng, khung đầu còn',
    [S().firstFramePath, S().lastFramePath], ['/nhap/dau-moi.png', null]);
  eq('… công tắc khung cuối GIỮ bật (ô trống là lời nhắc chọn lại)', S().wantEndFrame, true);
  eq('… TÊN file mất được ghi để câu báo nói ra', S().dauVaoMat, ['cuoi.png', 'r2.mp4']);
  st.setModeTab('reference');
  eq('… tham chiếu mất cũng rời NHÁP CẤT (không trả lại một file đã mất)',
    S().references.map((r) => r.path), ['/nhap/r1.png']);
  eq('đổi tab xoá câu báo cũ', S().dauVaoMat, []);
  {
    const truoc = S();
    st.boDauVaoMat([]);
    check('đối chứng: boDauVaoMat([]) không đổi state', S() === truoc);
  }

  // `kiemDauVao` (service): hỏi ĐÚNG các đường đang dùng, chỉ đường mất bị gỡ.
  st.addReference('image', 'r3.png', '/nhap/r3.png');
  let daHoi: string[] = [];
  await kiemDauVao(async (paths) => {
    daHoi = paths;
    return paths.map((p) => p !== '/nhap/r3.png');
  });
  eq('kiemDauVao hỏi đúng các đường đang dùng của tab Reference', daHoi, ['/nhap/r1.png', '/nhap/r3.png']);
  eq('… gỡ đúng file mất', [S().references.map((r) => r.path), S().dauVaoMat], [['/nhap/r1.png'], ['r3.png']]);
  await kiemDauVao(async () => {
    throw new Error('IPC hỏng');
  });
  eq('đối chứng: đo hỏng (IPC) KHÔNG gỡ gì — không đo được không phải bằng chứng mất',
    S().references.map((r) => r.path), ['/nhap/r1.png']);
  st.addReference('image', 'r4.png', '/nhap/r4.png');
  eq('chọn file mới xoá câu báo cũ', S().dauVaoMat, []);

  // Dọn cho khối sau.
  for (const r of [...S().references]) st.removeReference(r.id);
  st.setModeTab('f2v');
  st.setFirstFrame(null);
  st.setWantEndFrame(false);
  st.setModeTab('t2v');
  st.setPrompt('a cat surfing');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nMOCK ADAPTER — kịch bản deterministic, flag tắt dưới node');

check(
  'Dev flag TẮT ngoài Vite dev (gate đang chạy dưới node — đúng môi trường production-like)',
  isMockEnabled() === false,
);
eq('Đủ 9 kịch bản của Plan Task 5', MOCK_SCENARIOS.length, 9);

{
  applyMockScenario('modelMissing');
  eq('modelMissing: engine sẵn sàng', useStore.getState().engineStatus, 'ready');
  eq('… FL2VA chưa cài', useStore.getState().fl2vaState, 'notInstalled');

  applyMockScenario('generating');
  eq('generating: đang chạy', useStore.getState().genStatus, 'generating');
  eq('… ở đúng 40% mặc định (deterministic)', useStore.getState().genPercent, 40);
  applyMockScenario('generating', 77);
  eq('… percent tuỳ chọn cũng deterministic', useStore.getState().genPercent, 77);

  applyMockScenario('cancelled');
  eq('cancelled: đúng trạng thái cuối', useStore.getState().genStatus, 'cancelled');

  applyMockScenario('error');
  // Mã của BRIDGE THẬT (`native/h3-bridge/main.c`), không phải một mã riêng của mock — 28/08,
  // mũi BUG-A: mock từng nói `GENERATE_FAILED`, và chính vì thế nhánh `errorLabel` bắt đúng mã
  // ấy xanh mãi trong gate trong khi lượt render hỏng thật rơi xuống câu chung.
  eq('error: mang mã lỗi thô CỦA ENGINE', useStore.getState().genError, 'H3_GENERATE_FAILED');

  applyMockScenario('completed');
  eq('completed: có outputPath demo', useStore.getState().genStatus, 'completed');
  eq('… và ghi đúng 1 dòng history qua cửa thật', useStore.getState().history.length, 1);

  applyMockScenario('historyLibrary');
  eq('historyLibrary: 2 dòng history mẫu', useStore.getState().history.length, 2);
  eq('… 2 thẻ library mẫu', useStore.getState().library.length, 2);
  eq('… id cố định, hai lần chạy một kết quả', useStore.getState().history[0].id, 'mock-hist-1');
  check(
    'Dữ liệu mẫu không lẫn ngày giờ động (Date.now)',
    SAMPLE_HISTORY.every((h) => h.createdAt.endsWith('Z')) &&
      SAMPLE_LIBRARY.every((l) => l.createdAt.endsWith('Z')),
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nCẤU TRÚC — mock không lọt production; IPC một cửa host.ts (Plan 04); không mạng/URL model trong src/minimax');

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', '..', 'src');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const files = walk(SRC);

{
  // Ai đang import mockAdapter? Chỉ src/minimax/** được phép (UI dev của chính workspace).
  // This is the «scaffolding never becomes backend» guard — a structural grep, not memory.
  const importers = files.filter((f) => {
    if (f.endsWith(join('minimax', 'services', 'mockAdapter.ts'))) return false;
    const src = readFileSync(f, 'utf8');
    return /from\s+['"][^'"]*mockAdapter['"]|import\(\s*['"][^'"]*mockAdapter['"]/.test(src);
  });
  const lacLoi = importers.filter((f) => !relative(SRC, f).startsWith('minimax'));
  check(
    'mockAdapter KHÔNG bị import ngoài src/minimax',
    lacLoi.length === 0,
    lacLoi.map((f) => relative(SRC, f)).join(', '),
  );

  // Nguồn mockAdapter phải còn nguyên hai chốt: banner giàn giáo + khoá dev flag.
  const mockSrc = readFileSync(join(SRC, 'minimax', 'services', 'mockAdapter.ts'), 'utf8');
  check('Banner «GIÀN GIÁO DEV» còn trong mockAdapter', mockSrc.includes('GIÀN GIÁO DEV'));
  check(
    'Khoá dev flag còn răng: đọc import.meta.env DEV',
    /import\.meta[\s\S]{0,120}?DEV/.test(mockSrc),
  );
  check(
    'Cửa UI (armMockFromLocation) có hỏi isMockEnabled trước',
    /mockScenarioFromLocation[\s\S]*?isMockEnabled\(\)/.test(mockSrc) ||
      mockSrc.includes('if (!isMockEnabled()) return null'),
  );
}

{
  // Model IPC is real, but still ONE door: only `minimax/host.ts` may touch @tauri-apps/invoke (same
  // invariant as download/engine/native.ts). Every other file keeps the ban; network/URLs are banned
  // EVEN in host.ts — model URLs live in the manifest + Rust, never in TS.
  const minimaxFiles = files.filter((f) => relative(SRC, f).startsWith('minimax'));
  check('Có file MiniMax để soi (walk không mù)', minimaxFiles.length >= 5);
  const CAM_IPC: Array<[RegExp, string]> = [
    [/@tauri-apps/, 'import @tauri-apps'],
    [/\binvoke\s*\(/, 'gọi invoke('],
  ];
  const CAM_MANG: Array<[RegExp, string]> = [
    [/\bfetch\s*\(/, 'gọi fetch('],
    [/XMLHttpRequest|WebSocket/, 'XHR/WebSocket'],
    [/https?:\/\//, 'URL mạng'],
    [/huggingface|hf\.co/i, 'host model'],
  ];
  const laHost = (f: string) => relative(SRC, f) === join('minimax', 'host.ts');
  for (const f of minimaxFiles) {
    const src = readFileSync(f, 'utf8');
    for (const [mau, ten] of laHost(f) ? CAM_MANG : [...CAM_IPC, ...CAM_MANG]) {
      check(`KHÔNG có ${ten} trong ${relative(SRC, f)}`, !mau.test(src));
    }
  }

  // HOST.TS = THE ONLY DOOR, carrying only the approved groups listed below: model manager, generate,
  // history/output, upscale (bundled ffmpeg, NOT through the h3 bridge) and the later additions.
  // Generate commands are legal, but the whitelist stays CLOSED: any extra command turns the gate red,
  // and adding one is a DELIBERATE edit of this gate together with lib.rs — no «convenient» additions.
  const LENH_CHO_PHEP = [
    'minimax_model_status',
    'minimax_download_estimate',
    'minimax_choose_model_root',
    'minimax_set_model_root',
    'minimax_delete_package',
    'minimax_move_model_root',
    'minimax_download_package',
    'minimax_pause_download',
    'minimax_resume_download',
    'minimax_cancel_download',
    'minimax_accept_model_license',
    'minimax_open_model_folder',
    // — generate group —
    'minimax_status',
    'minimax_generate',
    'minimax_cancel_generate',
    'minimax_release_memory',
    'minimax_open_output_folder',
    // — history/library/output group: choose the output folder, probe missing/present files, delete
    // ONE confirmed output video (Rust has its own .mp4 and not-a-live-job guards) —
    'minimax_choose_output_dir',
    'minimax_probe_outputs',
    'minimax_delete_output',
    // — Mũi UPSCALE, nhánh phóng to: khám nguồn bằng ffprobe, chạy ffmpeg, huỷ —
    'minimax_upscale_probe',
    'minimax_upscale_start',
    'minimax_upscale_cancel',
    // HM-AI-30 (24/09): hỏi năng lực phóng to AI — model compact + engine Python.
    'minimax_upscale_ai_san_sang',
    // — HM-AI-01 «tiếp cảnh»: trích khung cuối thật (ffmpeg đóng kèm, minimax/khungcuoi.rs) —
    'minimax_extract_last_frame',
    // — HM-AI-16 hàng chờ nhiều lượt: sổ bền + thợ Rust (minimax/hangcho.rs), mọi lệnh trả cả sổ —
    'minimax_queue_list',
    'minimax_queue_add',
    'minimax_queue_run',
    'minimax_queue_cancel',
    'minimax_queue_remove',
    'minimax_queue_move',
    'minimax_queue_retry',
  ];
  const hostPath = minimaxFiles.find((f) => laHost(f));
  check('minimax/host.ts tồn tại (cầu IPC một cửa của Plan 04)', hostPath !== undefined);
  if (hostPath !== undefined) {
    const hostSrc = readFileSync(hostPath, 'utf8').replace(/\/\/[^\n]*/g, '');
    const goiLenh = [...hostSrc.matchAll(/invoke(?:<[^>]*>)?\(\s*'([a-z_]+)'/g)].map((m) => m[1]);
    check('host.ts có gọi lệnh (regex không mù)', goiLenh.length > 0);
    const ngoaiDanhSach = goiLenh.filter((l) => !LENH_CHO_PHEP.includes(l));
    check(
      'MỌI lệnh trong host.ts thuộc whitelist 32 lệnh (12 model + 5 generate + 3 history/output + 4 phóng to + 1 tiếp cảnh + 7 hàng chờ) — không lệnh lậu',
      ngoaiDanhSach.length === 0,
      ngoaiDanhSach.join(', '),
    );
    const thieuLenh = LENH_CHO_PHEP.filter((l) => !goiLenh.includes(l));
    check('host.ts phủ đủ 32 lệnh (Plan 04 Task 9 + xoá/dời 04/09 + estimate + Plan 05 generate + Plan 06 history/output + mũi UPSCALE + HM-AI-30 phóng to AI + HM-AI-01 tiếp cảnh + HM-AI-16 hàng chờ)', thieuLenh.length === 0, thieuLenh.join(', '));
  }
}

{
  // ── CONTROL COLUMN — five components present, i18n discipline, no h3 flags exposed ──
  const COMPONENTS = ['ModeTabs', 'PromptPanel', 'FrameInputs', 'ReferenceTray', 'GenerateControls'];
  for (const ten of COMPONENTS) {
    const path = join(SRC, 'minimax', 'components', `${ten}.tsx`);
    let src = '';
    try {
      src = readFileSync(path, 'utf8');
    } catch {
      /* thiếu file — hai check dưới tự đỏ với chuỗi rỗng */
    }
    check(`components/${ten}.tsx tồn tại`, src.length > 0);
    // Mọi chữ trên UI đi qua t() — component nào không nhập useT là có chuỗi cứng lọt lưới.
    check(`${ten} dùng useT (chuỗi UI qua t())`, /useT/.test(src));
  }

  // h3 technical flags must not appear in the creative UI — scan the WHOLE minimax tree in one pass.
  const minimaxFiles = files.filter((f) => relative(SRC, f).startsWith('minimax'));
  const loFlag = minimaxFiles.filter((f) =>
    /--reuse|--layers|--ssd-streaming/.test(readFileSync(f, 'utf8')),
  );
  check(
    'KHÔNG lộ cờ h3 thô (--reuse/--layers/--ssd-streaming) trong src/minimax',
    loFlag.length === 0,
    loFlag.map((f) => relative(SRC, f)).join(', '),
  );

  // LOẠI TRỪ HAI CHIỀU trên UI: FrameInputs tự rút khỏi cây ngoài họ i2v, ReferenceTray ngoài
  // reference — bất biến state đã có gate ở trên, đây là chốt «control kia không CÙNG HIỆN».
  const frameSrc = readFileSync(join(SRC, 'minimax', 'components', 'FrameInputs.tsx'), 'utf8');
  const traySrc = readFileSync(join(SRC, 'minimax', 'components', 'ReferenceTray.tsx'), 'utf8');
  // KỲ VỌNG ĐỔI 28/08 (điểm 3): hai tab «start»/«startEnd» đã gộp thành MỘT tab `f2v`, nên cửa
  // gác chỉ còn một điều kiện. Ý nghĩa phép KHÔNG đổi: ngoài họ i2v thì component rút khỏi cây.
  check(
    'FrameInputs gác cửa theo modeTab (return null ngoài tab f2v)',
    /modeTab !== 'f2v'/.test(frameSrc) && frameSrc.includes('return null'),
  );
  // Điểm 3 phần «giữ End Frame BÊN TRONG»: công tắc + ô khung cuối phải nằm trong chính
  // component này, không nằm ở một tab riêng nào nữa.
  check(
    'FrameInputs mang công tắc khung cuối bên trong (không tách tab)',
    frameSrc.includes('wantEndFrame') && frameSrc.includes('setWantEndFrame'),
  );
  // Điểm 2: ô ảnh phải XEM TRƯỚC được — thấy tấm ảnh, không phải đọc tên file.
  check('FrameInputs vẽ ảnh xem trước qua MediaThumb (điểm 2)', frameSrc.includes('<MediaThumb'));
  check('ReferenceTray vẽ ảnh xem trước qua MediaThumb (điểm 2)', traySrc.includes('<MediaThumb'));
  check(
    'ReferenceTray gác cửa theo modeTab (return null ngoài reference)',
    /modeTab !== 'reference'/.test(traySrc) && traySrc.includes('return null'),
  );

  // Khoá i18n của cột trái phải còn trong từ điển — đoạn đánh dấu bị dọn nhầm là UI rơi về
  // tiếng Anh im lặng ở bản Việt.
  const i18nSrc = readFileSync(join(SRC, 'lib', 'i18n.ts'), 'utf8');
  check('i18n còn đoạn «MINIMAX cột trái»', i18nSrc.includes('MINIMAX cột trái'));
  check(
    'i18n còn khoá neo của cột trái (GENERATE · Picture {n})',
    i18nSrc.includes("'GENERATE'") && i18nSrc.includes("'Picture {n}'"),
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nĐỐI CHỨNG ÂM');
{
  const before = failures.length;
  const quiet = console.log;
  console.log = () => {};
  eq('(cố tình lệch)', 1, 2);
  console.log = quiet;
  const caught = failures.length === before + 1;
  if (caught) failures.pop();
  checks -= 1;
  check('Một phép so lệch phải bị bắt', caught, 'bộ so sánh không có răng');
}

// TAY-A10 (quyết định 26/09): «Phóng to cái khác» bỏ nguồn + kết quả cũ, giữ hệ số/bộ phóng và sổ Thư viện;
// «Thử lại»/«Làm lại» (`resetUpscale`) GIỮ nguồn — đối chứng trong cùng phép.
{
  const nguon = { upscaleSourcePath: '/tmp/a.mp4', upscaleSourceWidth: 1920, upscaleSourceHeight: 1080, upscaleSourceDurationUs: 5_000_000,
    upscaleSourceHasAudio: true, upStatus: 'completed' as const, upOutputPath: '/tmp/a-2x.mp4' };
  useStore.setState(nguon);
  const heSo = useStore.getState().upscaleFactor, soThuVien = useStore.getState().upscales.length;
  useStore.getState().resetUpscale();
  check('A10 · «Thử lại» giữ nguồn cũ (đối chứng)', useStore.getState().upscaleSourcePath === '/tmp/a.mp4' && useStore.getState().upOutputPath === null);
  useStore.setState(nguon);
  useStore.getState().phongToKhac();
  const s2 = useStore.getState();
  check('A10 · «Phóng to cái khác» bỏ nguồn, số đo nguồn và kết quả',
    s2.upscaleSourcePath === null && s2.upscaleSourceWidth === null && s2.upscaleSourceDurationUs === null && !s2.upscaleSourceHasAudio
      && s2.upOutputPath === null && s2.upStatus === 'idle', JSON.stringify({ src: s2.upscaleSourcePath, st: s2.upStatus }));
  check('A10 · …giữ hệ số phóng và sổ Thư viện', s2.upscaleFactor === heSo && s2.upscales.length === soThuVien);
}

/* TAY-A9 I3 (26/09) — F2V MẶC ĐỊNH GIỮ CHỦ THỂ, Draft TƯỜNG MINH, LỰA CHỌN CỦA NGƯỜI DÙNG ĐƯỢC GIỮ.
   Mức chất lượng KHÔNG ghi xuống đĩa (chỉ sống trong phiên + bản ghi lịch sử), nên «cài mới/đặt
   lại» = trạng thái đầu của store, và «preset đã chọn» = thứ đi qua đổi tab · cầu Retouch → F2V ·
   «Dùng lại» một bản ghi. App không có mức 6 bước; mức nhanh nhất là Draft 10 bước. */
{
  console.log('\nA9-I3 — mặc định F2V 20 bước, Draft tường minh');
  eq('A9-I3 · cài mới: mức chất lượng = balanced', useStore.getInitialState().preset, 'balanced');
  eq('A9-I3 · … = 20 bước (mức giữ chủ thể F2V, WS-MINIMAX §3.2 điều 2)', PRESETS[useStore.getInitialState().preset].steps, 20);
  const st = useStore.getState();
  st.setPreset('draft');
  st.setModeTab('t2v');
  st.setModeTab('f2v');
  eq('A9-I3 · đổi tab KHÔNG đổi mức người dùng đã chọn', useStore.getState().preset, 'draft');
  nhanKhungDauTuRetouch('/retouch/khach.png', chonKhoF2V(1200, 1600));
  eq('A9-I3 · cầu Retouch → F2V KHÔNG ép về mặc định', useStore.getState().preset, 'draft');
  const goc = SAMPLE_HISTORY[0]!;
  st.setPreset('balanced');
  applyRunAgain({ ...goc, preset: 'draft' });
  eq('A9-I3 · «Dùng lại» bản ghi Draft giữ Draft', useStore.getState().preset, 'draft');
  applyRunAgain({ ...goc, preset: 'high' });
  eq('A9-I3 · … đối chứng: bản ghi High ra High (hàm không trả hằng)', useStore.getState().preset, 'high');
  const banGhi = parseHistoryDoc(buildHistoryDoc([{ ...goc, preset: 'draft' }])).items[0];
  eq('A9-I3 · bản ghi Draft đọc lại từ đĩa vẫn là Draft', banGhi?.preset, 'draft');
  // Dòng giới hạn: chỉ khi F2V + Draft, câu có bản VI trong mảnh i18n, không hứa số khung.
  const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
  const gc = readFileSync(join(srcDir, 'minimax', 'components', 'GenerateControls.tsx'), 'utf8');
  const CAU = 'Fewer steps: the F2V subject can drift from the start frame.';
  check('A9-I3 · dòng giới hạn gắn đúng điều kiện F2V + Draft',
    gc.includes(`hint={modeTab === 'f2v' && preset === 'draft' ? t('${CAU}') : undefined}`));
  const vi = readFileSync(join(srcDir, 'lib', 'i18n.minimax.ts'), 'utf8');
  check('A9-I3 · câu giới hạn có bản VI', vi.includes(`'${CAU}':`));
  check('A9-I3 · câu giới hạn không mang số khung/bước', !/\d+\s*(frame|step)/i.test(CAU));
  st.setPreset('balanced');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
if (failures.length > 0) {
  for (const line of failures) console.error(`  ✗ ${line}`);
  process.exit(1);
}

// Contract PASS lines — printed only when EVERY check is green, and only for this gate's scope
// (mount/regression belongs to verify-ui-shell).
console.log('PASS MINIMAX_UI_MOCK_STATES');
console.log('PASS MINIMAX_NO_MODEL_DOWNLOAD');
// NO_REAL_GENERATION_IPC expired with the mock phase: generate IPC is legal, but ONLY through host.ts
// and ONLY within the closed whitelist above.
console.log('PASS MINIMAX_GENERATION_IPC_ONE_DOOR');
console.log('PASS MINIMAX_UI_CORE');
