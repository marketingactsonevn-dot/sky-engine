#!/usr/bin/env node
/**
 * PHÉP KIỂM `tai-esrgan-video.mjs` KHÔNG MẠNG (review 26/09): model ĐÃ CÀI đúng + một `.dangtai` cũ nằm cạnh (nút
 * tải của app dùng cùng tên) ⇒ script phải băm FILE ĐÃ CÀI, thoát 0, không đụng `.dangtai`. Bản cũ băm `.dangtai`
 * ⇒ «SAI BĂM» oan, thoát 1. Sân giả trong thư mục tạm: catalog `esrgan.rs` giả (url `file://`), kho, HOME.
 *
 * Chạy:  node scripts/minimax/verify-tai-esrgan-video.mjs
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const san = mkdtempSync(join(tmpdir(), 'sky-esrgan-'));
try {
  const kho = join(san, 'kho');
  const script = join(san, 'app/scripts/minimax/tai-esrgan-video.mjs');
  for (const d of [dirname(script), join(san, 'app/src-tauri/src'), kho, join(san, 'home')]) mkdirSync(d, { recursive: true });
  copyFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tai-esrgan-video.mjs'), script);
  const model = Buffer.from('trọng số giả '.repeat(100));
  const sha = createHash('sha256').update(model).digest('hex');
  writeFileSync(join(kho, 'm.onnx'), model);
  writeFileSync(join(kho, 'm.onnx.dangtai'), model.subarray(0, 100)); // bản tải dở của một lượt cũ
  writeFileSync(join(san, 'app/src-tauri/src/esrgan.rs'), `pub const TEN_MODEL_VIDEO: &str = "m.onnx";\n`
    + `const KHO_CHUNG: &str = "${kho}";\n`
    + `ten: "m.onnx", byte: ${model.length}, sha256: "${sha}", url: "file://${join(kho, 'm.onnx')}"\n`);
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, HOME: join(san, 'home') } });
  const cuoi = r.stdout.trim().split('\n').pop() ?? '';
  const ok = r.status === 0 && cuoi.includes(`"sha256":"${sha}"`) && existsSync(join(kho, 'm.onnx.dangtai'));
  console.log(`${ok ? '✓' : '✗'} model đã cài + .dangtai cũ ⇒ băm file đã cài, thoát 0, .dangtai để nguyên (mã ${r.status})`);
  if (!ok) console.log(`${r.stdout}${r.stderr}`);
  process.exitCode = ok ? 0 : 1;
} finally {
  rmSync(san, { recursive: true, force: true });
}
