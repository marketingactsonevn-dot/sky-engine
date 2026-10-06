/**
 * CHÉP PLUGIN yt-dlp VÀO CẠNH BINARY CỦA BẢN DEV.
 *
 * yt-dlp tự dò thư mục `yt-dlp-plugins/` nằm cạnh executable — không cần cờ, nên `ytdlpArgs.ts`
 * giữ nguyên là hàm THUẦN (nó chạy trong webview, không có `node:fs`, và gate so từng chuỗi args).
 * Bản cài được `bundle.macOS.files` lo; bản dev thì `tauri dev` chỉ chép mỗi externalBin sang
 * `target/debug/`, nên script này chép nốt phần plugin. Chạy tự động trong `npm run desktop`.
 */
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(APP, 'src-tauri', 'plugins', 'yt-dlp-plugins');
if (!existsSync(SRC)) {
  console.error(`✗ Không thấy nguồn plugin: ${SRC}`);
  process.exit(1);
}
let n = 0;
for (const target of ['debug', 'release']) {
  const dir = join(APP, 'src-tauri', 'target', target);
  if (!existsSync(dir)) continue;
  const dest = join(dir, 'yt-dlp-plugins');
  mkdirSync(dest, { recursive: true });
  cpSync(SRC, dest, { recursive: true });
  console.log(`  ✓ ${target}/yt-dlp-plugins`);
  n += 1;
}
console.log(n ? '✓ Plugin yt-dlp đã cạnh binary dev.' : '… chưa có target/ nào — bỏ qua (chạy lại sau khi build).');
