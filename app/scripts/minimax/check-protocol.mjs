/**
 * GATE `check:minimax:protocol` — hợp đồng JSONL v1 của sky-h3-bridge.
 *
 * Ba tầng soi, không cần compiler hay binary (offline, <1s — đủ chuẩn nằm dưới check:tatca):
 *   1. FIXTURE KHUÔN DÂY: request/event mẫu của plan phải qua validator; khuôn hỏng (thiếu v,
 *      cmd lạ, v không phải số nguyên) phải bị CHẶN — validator ở đây là bản mirror JS của
 *      luật trong h3_adapter.c, và đối chứng âm bảo đảm nó có răng.
 *   2. VALIDATION GENERATE: bội-32, trần pixel 768×1344, frames ≥ 1,
 *      first/last ⊕ references — đúng các ca plan liệt kê.
 *   3. BA NƠI MỘT CHỮ: tên lệnh/sự kiện phải xuất hiện NGUYÊN VĂN trong C (protocol.c/.h) và
 *      Rust (src-tauri/src/minimax/protocol.rs) — grep cấu trúc để «đổi một chữ ở một nơi»
 *      lộ ra ở gate thay vì lộ ra lúc UI câm.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BRIDGE_DIR = join(APP, 'native', 'h3-bridge');
const RUST_PROTOCOL = join(APP, 'src-tauri', 'src', 'minimax', 'protocol.rs');

/* Trần tham chiếu của ENGINE đọc từ CHÍNH hằng C của cầu — gương không chép số lần ba (HM-KT-14).
   Hằng ấy bằng bảng `src/minimax/core/capabilities.ts` và bằng dòng engine: `check:minimax:nangluc`
   giữ. Đọc hỏng ⇒ NaN ⇒ phép 12/13 bên dưới đỏ, không xanh câm. */
const TRAN_THAM_CHIEU = Number(
  readFileSync(join(BRIDGE_DIR, 'h3_adapter.h'), 'utf8').match(/#define\s+SKY_H3_ENGINE_MAX_REFERENCES\s+(\d+)\b/)?.[1],
);

let checks = 0;
const failures = [];
function check(ten, ok, chiTiet = '') {
  checks += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ── Mirror JS của luật parse trong h3_adapter.c ───────────────────────────────────────────── */

export const COMMANDS = ['probe', 'load', 'generate', 'cancel', 'release', 'status', 'shutdown'];
export const EVENTS = ['ready', 'status', 'progress', 'preview', 'done', 'cancelled', 'error'];

/** Khuôn request: v đúng 1 (số NGUYÊN), cmd thuộc bảy lệnh. Trả mã lỗi hoặc null. */
function validateRequestShape(req) {
  if (typeof req !== 'object' || req === null || Array.isArray(req)) return 'BAD_REQUEST';
  if (!Number.isInteger(req.v) || req.v !== 1) return 'BAD_REQUEST';
  if (typeof req.cmd !== 'string' || !COMMANDS.includes(req.cmd)) return 'BAD_REQUEST';
  return null;
}

/** Khuôn event: v=1, type thuộc bảy sự kiện. */
function validateEventShape(evt) {
  if (typeof evt !== 'object' || evt === null) return 'BAD_EVENT';
  if (!Number.isInteger(evt.v) || evt.v !== 1) return 'BAD_EVENT';
  if (typeof evt.type !== 'string' || !EVENTS.includes(evt.type)) return 'BAD_EVENT';
  return null;
}

/** Mirror sky_h3_validate_generate — cùng thứ tự luật, cùng mã (h3_adapter.c). */
function validateGenerate(req) {
  const p = req.params ?? {};
  if (!req.modelRoot) return 'BAD_REQUEST';
  if (!req.prompt) return 'BAD_REQUEST';
  if (!req.outputPath) return 'BAD_REQUEST';
  if (!Number.isInteger(p.width) || p.width <= 0 || p.width % 32 !== 0) return 'INVALID_PARAMS';
  if (!Number.isInteger(p.height) || p.height <= 0 || p.height % 32 !== 0) return 'INVALID_PARAMS';
  if (p.width * p.height > 768 * 1344) return 'INVALID_PARAMS';
  if (!Number.isInteger(p.frames) || p.frames < 1) return 'INVALID_PARAMS';
  if (!Number.isInteger(p.steps) || p.steps < 1) return 'INVALID_PARAMS';
  // ── KHUNG VẼ TRONG — mirror h3_adapter.c (chính nó lại soi gương h3.c:495-512) ──────────
  // BA NƠI MỘT LUẬT, và đây là nơi thứ ba: C chặn thật, `core/presets.ts` chặn sớm cho người
  // dùng, gate này canh cho hai bản kia đừng lệch nhau. Thiếu bản chép ở đây thì thêm luật vào
  // C mà gate vẫn xanh — «răng đã gãy mà đèn vẫn xanh», đúng bẫy 28/08.
  const rw = p.renderWidth ?? 0;
  const rh = p.renderHeight ?? 0;
  if ((rw === 0) !== (rh === 0)) return 'INVALID_PARAMS';
  if (rw !== 0) {
    if (!Number.isInteger(rw) || !Number.isInteger(rh)) return 'INVALID_PARAMS';
    if (rw < 32 || rh < 32 || rw % 32 !== 0 || rh % 32 !== 0) return 'INVALID_PARAMS';
    if (rw > p.width || rh > p.height) return 'INVALID_PARAMS';
    if (rw * p.height !== rh * p.width) return 'INVALID_PARAMS';
  }
  // Trần tham chiếu của ENGINE (h3.c:582) — KHÔNG phải 16 của mảng tĩnh trong cầu.
  if (Array.isArray(p.references) && !(p.references.length <= TRAN_THAM_CHIEU)) return 'INVALID_PARAMS';
  const coAnchor = p.firstFrame != null || p.lastFrame != null;
  if (coAnchor && Array.isArray(p.references) && p.references.length > 0) {
    return 'UNSUPPORTED_MODE_COMBINATION';
  }
  return null;
}

/* ── 1 · Wire-format fixtures (verbatim protocol samples) ──────────────────────────────────── */
console.log('KHUÔN DÂY');
{
  const hopLe = [
    { v: 1, id: '1', cmd: 'probe', modelRoot: '/tmp/model' },
    { v: 1, id: '2', cmd: 'release' },
    { v: 1, id: '3', cmd: 'shutdown' },
  ];
  for (const r of hopLe) check(`request ${r.cmd} hợp lệ`, validateRequestShape(r) === null);

  const suKien = [
    { v: 1, type: 'progress', requestId: 'x', phase: 'denoise', completed: 1, total: 20 },
    { v: 1, type: 'error', requestId: 'x', code: 'H3_GENERATE_FAILED', message: 'failed' },
    { v: 1, type: 'ready', h3Version: '0.1.0-dev', device: 'unprobed' },
    { v: 1, type: 'preview', requestId: 'g', path: '/tmp/p/step-0007.bmp', step: 7, steps: 20 },
    { v: 1, type: 'done', requestId: 'g', outputPath: '/o.mp4', width: 864, height: 480, frames: 56, fps: 24, seed: 42 },
    { v: 1, type: 'cancelled', requestId: 'g' },
    { v: 1, type: 'status', requestId: 's', loaded: false, busy: false, cacheEnabled: true },
  ];
  for (const e of suKien) check(`event ${e.type} hợp lệ`, validateEventShape(e) === null);

  // Ba cửa CHẶN của plan: thiếu v · cmd lạ · v không phải số nguyên.
  check('thiếu v bị chặn', validateRequestShape({ id: '1', cmd: 'probe' }) === 'BAD_REQUEST');
  check('cmd lạ bị chặn', validateRequestShape({ v: 1, id: '1', cmd: 'frobnicate' }) === 'BAD_REQUEST');
  check('v không nguyên bị chặn', validateRequestShape({ v: 1.5, id: '1', cmd: 'probe' }) === 'BAD_REQUEST');
  check('v sai phiên bản bị chặn', validateRequestShape({ v: 2, id: '1', cmd: 'probe' }) === 'BAD_REQUEST');
  check('event type lạ bị chặn', validateEventShape({ v: 1, type: 'log' }) === 'BAD_EVENT');
}

/* ── 2 · Validation generate ───────────────────────────────────────────────────────────────── */
console.log('\nVALIDATION GENERATE');
{
  const mau = {
    v: 1, id: 'g1', cmd: 'generate', modelRoot: '/model', prompt: 'fox', outputPath: '/tmp/out.mp4',
    params: {
      width: 864, height: 480, frames: 56, steps: 20, seed: 42,
      firstFrame: null, lastFrame: null, references: [],
      denoiseReuse: 1, ditLayers: 50, coreReuse: 1,
      tokenReduction: false, ssdStreaming: false, previewDenoise: true,
      renderWidth: 0, renderHeight: 0,
    },
  };
  const bien = (patch) => ({ ...mau, params: { ...mau.params, ...patch } });

  check('request generate mẫu của plan hợp lệ', validateGenerate(mau) === null);
  check('width không bội 32 → INVALID_PARAMS', validateGenerate(bien({ width: 865 })) === 'INVALID_PARAMS');
  check('height không bội 32 → INVALID_PARAMS', validateGenerate(bien({ height: 481 })) === 'INVALID_PARAMS');
  check('width*height > 768*1344 → INVALID_PARAMS', validateGenerate(bien({ width: 1344, height: 800 })) === 'INVALID_PARAMS');
  check('đúng trần 768*1344 vẫn hợp lệ', validateGenerate(bien({ width: 1344, height: 768 })) === null);
  check('frames < 1 → INVALID_PARAMS', validateGenerate(bien({ frames: 0 })) === 'INVALID_PARAMS');
  check(
    'first/last + reference → UNSUPPORTED_MODE_COMBINATION',
    validateGenerate(bien({ firstFrame: '/a.png', references: [{ kind: 'image', path: '/r.png' }] })) ===
      'UNSUPPORTED_MODE_COMBINATION',
  );
  check('chỉ references (Ref2VA) hợp lệ', validateGenerate(bien({ references: [{ kind: 'image', path: '/r.png' }] })) === null);
  check('thiếu prompt → BAD_REQUEST', validateGenerate({ ...mau, prompt: '' }) === 'BAD_REQUEST');

  /* ── Khung vẽ trong: đường lui + bốn luật ────────────────────────────────────────────────
     Bảy phép dưới đây là bảy cách người ta ĐÃ hoặc SẼ gõ sai. Ca đắt nhất là ca `1008`: nó
     là «75% của 1344», nghe hợp lý, và nếu lọt xuống thì engine từ chối SAU KHI ĐÃ NẠP MODEL. */
  const mau169 = bien({ width: 1344, height: 768 });
  const canh = (patch) => ({ ...mau169, params: { ...mau169.params, ...patch } });
  check('khung vẽ trong 0/0 (đường lui) hợp lệ', validateGenerate(canh({})) === null);
  check('nấc hợp lệ 672×384 qua được', validateGenerate(canh({ renderWidth: 672, renderHeight: 384 })) === null);
  check('đúng bằng khung ra 1344×768 qua được', validateGenerate(canh({ renderWidth: 1344, renderHeight: 768 })) === null);
  check('chỉ đặt MỘT trường → INVALID_PARAMS', validateGenerate(canh({ renderWidth: 672 })) === 'INVALID_PARAMS');
  check(
    '«75% của 1344» = 1008 (không bội 32) → INVALID_PARAMS',
    validateGenerate(canh({ renderWidth: 1008, renderHeight: 576 })) === 'INVALID_PARAMS',
  );
  check(
    'bội 32 nhưng SAI tỉ lệ (704×384) → INVALID_PARAMS',
    validateGenerate(canh({ renderWidth: 704, renderHeight: 384 })) === 'INVALID_PARAMS',
  );
  check(
    'lớn hơn khung ra → INVALID_PARAMS',
    validateGenerate(canh({ renderWidth: 1568, renderHeight: 896 })) === 'INVALID_PARAMS',
  );
  check('cạnh < 32 → INVALID_PARAMS', validateGenerate(canh({ renderWidth: 28, renderHeight: 16 })) === 'INVALID_PARAMS');

  /* ── Trần tham chiếu 12 (h3.c:582) — cầu khai mảng 16, engine chỉ nhận 12 ───────────────── */
  const refs = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'image', path: `/r${i}.png` }));
  check(`${TRAN_THAM_CHIEU} tham chiếu vẫn hợp lệ`, validateGenerate(bien({ references: refs(TRAN_THAM_CHIEU) })) === null);
  check(
    `${TRAN_THAM_CHIEU + 1} tham chiếu → INVALID_PARAMS`,
    validateGenerate(bien({ references: refs(TRAN_THAM_CHIEU + 1) })) === 'INVALID_PARAMS',
  );
}

/* ── 2b · Gương C: luật mới phải CÓ MẶT trong h3_adapter.c, không chỉ có ở JS ──────────────── */
console.log('\nGƯƠNG C — luật khung vẽ trong nằm THẬT trong cầu');
{
  const adapter = readFileSync(join(BRIDGE_DIR, 'h3_adapter.c'), 'utf8');
  const adapterH = readFileSync(join(BRIDGE_DIR, 'h3_adapter.h'), 'utf8');
  check('h3_adapter.h khai render_width/render_height', /render_width\s*,\s*render_height/.test(adapterH));
  check('parser C đọc khoá "renderWidth"', adapter.includes('"renderWidth"'));
  check('parser C đọc khoá "renderHeight"', adapter.includes('"renderHeight"'));
  check('C có luật «cùng 0 hoặc cùng khác 0»', /\(req->render_width == 0\) != \(req->render_height == 0\)/.test(adapter));
  check('C có luật bội 32 cho khung vẽ trong', /render_width % 32|render_height % 32/.test(adapter));
  check('C có luật không lớn hơn khung ra', /render_width > req->width|render_height > req->height/.test(adapter));
  check('C có luật NHÂN CHÉO (tỉ lệ chằn chặn, không dung sai)', /render_width \* \(long\)req->height/.test(adapter));
  check('C chở hai trường xuống h3_params', /params->render_width\s*=\s*req->render_width/.test(adapter));
  check(
    'C chặn vượt trần tham chiếu bằng hằng có tên (trần engine h3.c:582)',
    /reference_count > SKY_H3_ENGINE_MAX_REFERENCES\)/.test(adapter) && Number.isInteger(TRAN_THAM_CHIEU),
  );

  const rustSrc2 = readFileSync(RUST_PROTOCOL, 'utf8');
  check('Rust chở renderWidth/renderHeight (camelCase trên dây)', /render_width/.test(rustSrc2) && /render_height/.test(rustSrc2));
}

/* ── 3 · Ba nơi một chữ: C ↔ Rust ↔ gate ───────────────────────────────────────────────────── */
console.log('\nBA NƠI MỘT CHỮ');
{
  const cSrc =
    readFileSync(join(BRIDGE_DIR, 'protocol.c'), 'utf8') +
    readFileSync(join(BRIDGE_DIR, 'protocol.h'), 'utf8') +
    readFileSync(join(BRIDGE_DIR, 'main.c'), 'utf8') +
    readFileSync(join(BRIDGE_DIR, 'h3_adapter.c'), 'utf8');
  for (const cmd of COMMANDS) check(`C có lệnh "${cmd}"`, cSrc.includes(`"${cmd}"`));
  for (const ev of EVENTS) check(`C có sự kiện "${ev}"`, cSrc.includes(`\\"${ev}\\"`) || cSrc.includes(`"${ev}"`));
  check('C khai SKY_H3_PROTOCOL_VERSION 1', /define\s+SKY_H3_PROTOCOL_VERSION\s+1\b/.test(cSrc));
  check('C khai trần dòng SKY_H3_MAX_LINE 1 MiB', /define\s+SKY_H3_MAX_LINE\s+\(1024\s*\*\s*1024\)/.test(cSrc));

  const rustSrc = readFileSync(RUST_PROTOCOL, 'utf8');
  for (const cmd of COMMANDS) check(`Rust có lệnh "${cmd}"`, rustSrc.includes(`"${cmd}"`));
  for (const ev of EVENTS) check(`Rust có sự kiện "${ev}"`, rustSrc.includes(`"${ev}"`));
  check('Rust từ chối v != 1 (có kiểm phiên bản)', /v\s*!=\s*1|PROTOCOL_VERSION/.test(rustSrc));
}

/* ── Đối chứng âm — validator phải có răng ─────────────────────────────────────────────────── */
{
  const truoc = failures.length;
  const im = console.error;
  console.error = () => {};
  check('(cố tình lệch)', validateRequestShape({ v: 1, cmd: 'probe' }) === 'BAD_REQUEST' && false);
  console.error = im;
  const batDuoc = failures.length === truoc + 1;
  if (batDuoc) failures.pop();
  checks -= 1;
  if (!batDuoc) {
    console.error('✗ đối chứng âm KHÔNG bị bắt — bộ so sánh mất răng');
    process.exit(1);
  }
}

console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử`);
if (failures.length > 0) process.exit(1);
console.log('PASS MINIMAX_PROTOCOL_V1');
