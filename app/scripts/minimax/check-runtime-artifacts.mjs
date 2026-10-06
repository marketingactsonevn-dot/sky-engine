#!/usr/bin/env node
/**
 * GATE RUNTIME ARTIFACTS + CHÍNH SÁCH LOG MINIMAX — `npm run check:minimax:runtime`
 * (privacy-safe logs + evidence of crash isolation).
 *
 * Ba mảng, mỗi phép đều PHẢI đỏ được (đã phá thử bằng mutation lúc dựng):
 *
 *   A. PRIVACY — prompt đầy đủ và path media riêng tư KHÔNG rời khỏi máy:
 *      · `vongdoi.rs::danh_sach_goi_log` LOẠI `minimax-history.json` khỏi gói log SH-11
 *        (file đó chứa prompt đầy đủ), và cargo test của nó có dựng đúng file này làm mồi;
 *      · «ba-nơi-một-chữ»: tên file trong core/history.ts (nguồn) = historyService (người ghi)
 *        = vongdoi.rs (người loại) — lệch một chỗ là hàng rào thủng không đèn nào đỏ;
 *      · KHÔNG một println!/eprintln! nào bên Rust minimax in prompt/first_frame/last_frame
 *        (prompt đi vào STDIN của bridge là hợp đồng — vào STDERR/console là rò).
 *
 *   B. CÁCH LY CRASH — bridge chết không kéo app theo, không mồ côi:
 *      · cargo test của bridge.rs còn nguyên bộ ba: construct-không-spawn ·
 *        kill-cứng → BRIDGE_DIED → hồi sinh · dòng rác → BRIDGE_PROTOCOL_BROKEN;
 *      · gate lifecycle (chạy BINARY THẬT, 14 phép) vẫn đăng ký trong package.json —
 *        gate này là người canh «bộ chứng cứ crash còn tồn tại», lifecycle là người chạy nó;
 *      · RunEvent::Exit gọi runtime.shutdown() (không orphan khi thoát app).
 *
 *   C. DỌN DẸP — minimaxTemp không bao giờ giải vào kho model (test âm bên dondep.rs còn đó).
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (p) => readFileSync(join(APP, p), 'utf8');

let dem = 0;
let hong = 0;
const check = (ten, ok, chiTiet = '') => {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong += 1;
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
};

/* ── A · PRIVACY ───────────────────────────────────────────────────────────────────────────── */
const vongdoi = doc('src-tauri/src/vongdoi.rs');
{
  // Filter phải nằm TRONG thân danh_sach_goi_log (trước hàm kế tiếp), không phải một chuỗi trôi nổi.
  const than = vongdoi.slice(vongdoi.indexOf('pub fn danh_sach_goi_log'), vongdoi.indexOf('pub fn ten_goi_log'));
  check(
    'danh_sach_goi_log LOẠI minimax-history.json + minimax-queue.json khỏi gói log (prompt đầy đủ không rời máy)',
    // Bóc chú thích `//` rồi mới dò: câu kể trong chú thích nhắc tên file không phải là bộ lọc. Bộ lọc
    // được phép trải nhiều dòng (`.filter(|p| { !matches!(…, Some("a" | "b")) })`).
    ['minimax-history.json', 'minimax-queue.json'].every((ten) =>
      new RegExp(`\\.filter\\(\\|p\\|[^;]{0,240}?"${ten.replace('.', '\\.')}"`).test(than.replace(/\/\/.*$/gm, ''))),
  );
  check(
    'cargo test gói log có dựng minimax-history.json làm MỒI (phép loại trừ có đối chứng)',
    /goi_log_chi_lay_json_sessions[\s\S]{0,900}minimax-history\.json/.test(vongdoi),
  );

  // ── SỔ NHẬT KÝ H3 (thêm 28/08, mũi H3) — nó nằm CẠNH engine.log, tức cạnh thứ `bundle_logs`
  // gom đi gửi. Che ở NGUỒN thì không có ngày nào «thêm một dòng vào danh sách gói» thành rò
  // prompt của khách. Ba phép: có che, che ĐÚNG hai thứ, và không ai ghi thẳng dòng lệnh thô.
  const nhatky = doc('src-tauri/src/minimax/nhatky.rs');
  const bridgeRs = doc('src-tauri/src/minimax/bridge.rs');
  check('sổ nhật ký H3 có cửa che giấu (che_giau) cho dòng lệnh', nhatky.includes('pub fn che_giau'));
  check(
    'che_giau xoá prompt (giữ độ dài) và cắt đường media về tên file',
    /fn che_giau[\s\S]{0,2000}ký tự/.test(nhatky) && /fn che_giau[\s\S]{0,2600}file_name/.test(nhatky),
  );
  check(
    'bridge.rs KHÔNG ghi thẳng dòng lệnh vào sổ — mọi đường đều qua che_giau',
    bridgeRs.includes('nhatky::che_giau(') && !/nhatky::ghi\("CMD ", dong/.test(bridgeRs),
  );
  check(
    'cargo test đóng đinh: prompt không lọt sổ mà số kỹ thuật vẫn còn',
    /che_giau_prompt_va_duong_media[\s\S]{0,2500}ssdStreaming/.test(nhatky),
  );
  check(
    'sổ H3 KHÔNG nằm trong danh sách bundle_logs (prompt không rời máy dù đã che)',
    !vongdoi.includes('minimax-h3-'),
  );

  const historyCore = doc('src/minimax/core/history.ts');
  const historyService = doc('src/minimax/services/historyService.ts');
  check(
    'ba-nơi-một-chữ: tên file history khớp core/history.ts ↔ historyService ↔ vongdoi.rs',
    historyCore.includes("HISTORY_FILE_NAME = 'minimax-history.json'") &&
      historyService.includes('HISTORY_FILE_NAME') &&
      vongdoi.includes('"minimax-history.json"'),
  );
  check(
    'bản ghi history KHÔNG mang path tham chiếu (chỉ kind + displayName — soi tại nguồn store)',
    doc('src/minimax/store/useStore.ts').includes('kind: r.kind, displayName: r.displayName'),
  );

  // Mọi lệnh in console bên Rust minimax: không dòng nào chứa prompt/first_frame/last_frame.
  const rustMinimax = ['src-tauri/src/minimax.rs', 'src-tauri/src/minimax/bridge.rs', 'src-tauri/src/minimax/download.rs', 'src-tauri/src/minimax/protocol.rs', 'src-tauri/src/minimax/models.rs', 'src-tauri/src/minimax/paths.rs']
    .filter((p) => existsSync(join(APP, p)))
    .map((p) => [p, doc(p)]);
  check('đọc được ≥5 file Rust minimax (regex không mù)', rustMinimax.length >= 5);
  for (const [p, src] of rustMinimax) {
    const inRo = [...src.matchAll(/(?:eprintln!|println!)\s*\(([^;]*)\)/g)].filter((m) =>
      /\bprompt\b|first_frame|last_frame|references/.test(m[1]),
    );
    check(`không println!/eprintln! nào in prompt/media path trong ${p.split('/').pop()}`, inRo.length === 0, inRo.map((m) => m[0].slice(0, 60)).join(' · '));
  }
}

/* ── B · CÁCH LY CRASH ─────────────────────────────────────────────────────────────────────── */
{
  const bridge = doc('src-tauri/src/minimax/bridge.rs');
  for (const [ten, mau] of [
    ['construct KHÔNG spawn (bridge chỉ sống khi bấm nút)', /fn construct_khong_spawn/],
    ['kill cứng → BRIDGE_DIED → app sống → hồi sinh được', /BRIDGE_DIED/],
    ['dòng rác/JSON hỏng → BRIDGE_PROTOCOL_BROKEN (không panic)', /BRIDGE_PROTOCOL_BROKEN/],
    ['giết cả NHÓM tiến trình (h3 spawn ffmpeg con — không mồ côi cháu)', /process_group\(0\)/],
  ]) {
    check(`bridge.rs còn bằng chứng: ${ten}`, mau.test(bridge));
  }

  const pkg = JSON.parse(doc('package.json'));
  check(
    'gate lifecycle (bridge THẬT: ready → lỗi → không chết phiên → EOF thoát 0) còn đăng ký',
    typeof pkg.scripts['check:minimax:lifecycle'] === 'string' && pkg.scripts['check:minimax:lifecycle'].includes('check-lifecycle.mjs'),
  );

  const lib = doc('src-tauri/src/lib.rs');
  // Khớp nhánh `if let tauri::RunEvent::Exit = event` THẬT (không phải câu nhắc trong doc);
  // cửa sổ 2000 ký tự vì trước rt.shutdown() còn ba khối kill của Cut/Download/TaiModel.
  const viTriExit = lib.indexOf('RunEvent::Exit = event');
  check(
    'RunEvent::Exit gọi runtime MiniMax shutdown (thoát app không để bridge mồ côi)',
    viTriExit >= 0 && /MiniMaxRuntime[\s\S]{0,200}\.shutdown\(\)/.test(lib.slice(viTriExit, viTriExit + 3000)),
  );
}

/* ── C · DỌN DẸP AN TOÀN ───────────────────────────────────────────────────────────────────── */
{
  const dondep = doc('src-tauri/src/dondep.rs');
  check('dondep.rs có khoá minimaxTemp (sân preview mồ côi)', dondep.includes('"minimaxTemp"'));
  check(
    'test âm «minimaxTemp không chạm kho model» còn đó (safetensors + .part làm mồi)',
    /minimax_temp_khong_cham_kho_model[\s\S]{0,1200}\.safetensors/.test(dondep),
  );
  check(
    'minimaxTemp nằm trong vòng test vùng cấm chung (không giải vào presets/imported/library/models)',
    /khoa_duoc_don_khong_bao_gio_tro_vao_vung_cam[\s\S]{0,600}minimaxTemp/.test(dondep),
  );
}

if (hong > 0) {
  console.error(`✗ TRƯỢT — ${dem - hong}/${dem} phép thử`);
  process.exit(1);
}
console.log(`✓ ĐẠT — ${dem}/${dem} phép thử`);
console.log('PASS MINIMAX_LOG_PRIVACY');
console.log('PASS MINIMAX_CRASH_ISOLATION_EVIDENCE');
