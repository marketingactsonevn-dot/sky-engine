#!/usr/bin/env node
/**
 * GATE BUNDLE RIÊNG CỦA MINIMAX — `npm run check:minimax:bundle`.
 *
 * MEANINGFUL ONLY AFTER `tauri build` (exempt like `check:bundle` in check-tatca.mjs: running before
 * the .app exists is a false red). `desktop:dmg` calls it at the right moment; the full `check:bundle`
 * already contains these checks — this separate leaf gate gives ONE command that answers «is the
 * MiniMax engine in the installer healthy?» without running all 8 sidecars.
 *
 * Four checks (+ 1b):
 *   1. `sky-h3-bridge` CÓ MẶT + THỰC THI ĐƯỢC + nói đúng protocol (ready → shutdown exit 0);
 *   1b. DANH TÍNH: UUID Mach-O = bản ghim trong repo + chữ ký strict (đường không sinh — M1);
 *   2. license MIT của h3-metal theo bundle (Resources/h3/LICENSE);
 *   3. tài nguyên runtime h3 có mặt (h3_shaders.metal — h3 mở theo CWD);
 *   4. KHÔNG một đường nào trong .app đuôi .safetensors/.gguf, KHÔNG thư mục FL2VA/Ref2VA/
 *      MiniMax-H3 (luật V1: cấm THƯ MỤC thẳng tay, không xét «file nhỏ vô hại»).
 *
 * Đường .app: SKY_APP_PATH (sân build scratchpad — cùng cửa check-bundle.mjs/make-dmg.sh)
 * hoặc target/release/bundle/macos trong repo.
 */
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP_OVERRIDE = process.env.SKY_APP_PATH;
const BUNDLE = APP_OVERRIDE
  ? dirname(APP_OVERRIDE)
  : join(APP_DIR, 'src-tauri', 'target', 'release', 'bundle', 'macos');

if (!existsSync(BUNDLE)) {
  console.error('✗ Chưa có bản build nào — chạy npm run desktop:build trước (hoặc đặt SKY_APP_PATH).');
  process.exit(1);
}
const app = APP_OVERRIDE
  ? APP_OVERRIDE.split('/').filter(Boolean).pop()
  : readdirSync(BUNDLE).find((n) => n.endsWith('.app'));
if (!app || !existsSync(join(BUNDLE, app))) {
  console.error(`✗ Không thấy .app nào trong ${BUNDLE}`);
  process.exit(1);
}
const appRoot = join(BUNDLE, app);
const macos = join(appRoot, 'Contents', 'MacOS');
const h3Res = join(appRoot, 'Contents', 'Resources', 'h3');

let bad = 0;

/* ── 1 · bridge có mặt + executable + CHẠY thật ────────────────────────────────────────────── */
const bridge = join(macos, 'sky-h3-bridge');
if (!existsSync(bridge)) {
  console.error('✗ sky-h3-bridge KHÔNG có trong Contents/MacOS — MiniMax chết ENGINE_MISSING.');
  bad += 1;
} else {
  try {
    accessSync(bridge, constants.X_OK);
    const r = spawnSync(bridge, [], {
      encoding: 'utf8',
      timeout: 30_000,
      input: '{"v":1,"id":"bundle-mm","cmd":"shutdown"}\n',
    });
    const dongDau = String(r.stdout ?? '').split('\n')[0] ?? '';
    if (r.status === 0 && /"type":"ready"/.test(dongDau)) {
      console.log(`  ✓ sky-h3-bridge chạy được, chào đúng protocol — ${dongDau.slice(0, 60)}…`);
    } else {
      console.error(`✗ sky-h3-bridge không chạy được (exit=${r.status}): ${String(r.stderr).split('\n')[0]}`);
      bad += 1;
    }
  } catch {
    console.error('✗ sky-h3-bridge có mặt nhưng KHÔNG executable (mất bit +x khi stage).');
    bad += 1;
  }
}

/* ── 1b · DANH TÍNH bridge đóng gói (M1, 26/09) — đường KHÔNG SINH ───────────────────────────────
   Tauri ký lại sidecar lúc đóng gói nên băm file đổi; LC_UUID của Mach-O (linker băm từ nội dung) thì
   không. UUID bridge trong .app PHẢI trùng bản dựng đã ghim trong repo (`binaries/sky-h3-bridge-…`,
   dựng từ pin `vendor/h3-metal/BRIDGE-BUILD-INFO.txt`) + chữ ký strict hợp lệ. Đối chứng âm: trỏ phép
   này vào một Mach-O khác (ffmpeg) ⇒ UUID lệch ⇒ đỏ. */
const uuidCua = (p) =>
  /UUID: ([0-9A-F-]{36})/.exec(spawnSync('/usr/bin/dwarfdump', ['--uuid', p], { encoding: 'utf8' }).stdout ?? '')?.[1] ?? null;
const mauBridge = join(APP_DIR, 'src-tauri', 'binaries', 'sky-h3-bridge-aarch64-apple-darwin');
if (existsSync(bridge)) {
  const [uGoi, uMau] = [uuidCua(bridge), existsSync(mauBridge) ? uuidCua(mauBridge) : null];
  const ky = spawnSync('/usr/bin/codesign', ['--verify', '--strict', bridge], { encoding: 'utf8' });
  if (uGoi !== null && uGoi === uMau && ky.status === 0) {
    console.log(`  ✓ danh tính sky-h3-bridge: UUID ${uGoi} = bản ghim trong repo · chữ ký strict hợp lệ`);
  } else {
    console.error(`✗ danh tính sky-h3-bridge: UUID gói ${uGoi} · repo ${uMau} · codesign mã ${ky.status} ${String(ky.stderr).trim().slice(0, 120)}`);
    bad += 1;
  }
}

/* ── 2 + 3 · license + tài nguyên runtime ──────────────────────────────────────────────────── */
if (existsSync(join(h3Res, 'LICENSE'))) {
  console.log('  ✓ Resources/h3/LICENSE (MIT h3-metal) theo bundle');
} else {
  console.error('✗ Thiếu Resources/h3/LICENSE — h3-metal là MIT, notice PHẢI theo bundle.');
  bad += 1;
}
if (existsSync(join(h3Res, 'h3_shaders.metal'))) {
  console.log('  ✓ Resources/h3/h3_shaders.metal có mặt');
} else {
  console.error('✗ Thiếu Resources/h3/h3_shaders.metal — h3 mở shader theo CWD, thiếu là generate chết.');
  bad += 1;
}

/* ── 4 · KHÔNG MODEL WEIGHTS TRONG .APP ────────────────────────────────────────────────────── */
const CAM = [/\.safetensors$/i, /\.gguf$/i];
const CAM_DIR = new Set(['FL2VA', 'Ref2VA', 'MiniMax-H3']);
const laVi = [];
for (const f of readdirSync(appRoot, { recursive: true })) {
  const ten = String(f);
  const goc = ten.split('/').pop() ?? ten;
  if (CAM.some((m) => m.test(goc)) || ten.split('/').some((phan) => CAM_DIR.has(phan))) laVi.push(ten);
}
if (laVi.length > 0) {
  console.error(`✗ MODEL WEIGHTS TRONG .APP (cấm tuyệt đối): ${laVi.slice(0, 3).join(', ')}${laVi.length > 3 ? '…' : ''}`);
  bad += 1;
} else {
  console.log('  ✓ 0 file .safetensors/.gguf, 0 thư mục FL2VA/Ref2VA/MiniMax-H3 trong .app');
}

if (bad > 0) {
  console.error(`✗ TRƯỢT — ${bad} phép đỏ`);
  process.exit(1);
}
console.log('✓ ĐẠT — 5/5 phép thử');
console.log('PASS MINIMAX_BUNDLE_ENGINE_ONLY');
