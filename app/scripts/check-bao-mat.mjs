#!/usr/bin/env node
/**
 * TƯ THẾ BẢO MẬT CỦA BẢN CÀI — `npm run check:baomat`
 *
 * Canh những chỗ mà một lần sửa vô ý là mở cửa cho dữ liệu người dùng hoặc làm bản cài phụ thuộc
 * máy người dựng: phạm vi asset protocol của Tauri (không wildcard toàn máy), script đóng DMG và
 * tải sidecar (đường tuyệt đối, dọn thư mục tạm, không tải URL «latest», so SHA-256), script dựng
 * FFmpeg (không đóng đinh đường máy người viết, không tự cài Homebrew, ký lại sau khi chép), và
 * luật CORS của engine (so khớp đúng gốc, không `startswith`). Phần hành vi CORS chạy thật ở
 * `engine/tests/test_cors_policy.py`, gọi ngay sau file này trong cùng khoá npm.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
let failed = 0;
function check(name, ok) {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}`);
  }
}
const text = (path) => readFileSync(join(APP, path), 'utf8');

console.log('\n═══ check:baomat — tư thế bảo mật của bản cài ═══');

const conf = JSON.parse(text('src-tauri/tauri.conf.json'));
const scope = conf.app?.security?.assetProtocol?.scope ?? [];
// `$TEMP/**` (M-1, 03/09): `std::env::temp_dir()` trên macOS nằm dưới `/var/folders/...`, nơi Fast Cut đọc
// WAV waveform do FFmpeg ghi ra; `/tmp/**` không bao phủ đường ấy. Không phải wildcard toàn máy.
const allowedScope = new Set(['$HOME/**', '$RESOURCE/**', '$TEMP/**', '/tmp/**', '/private/tmp/**', '/Users/Shared/**', '/Volumes/**']);
check('asset protocol không còn wildcard toàn máy "**"', !scope.includes('**'));
check('asset protocol chỉ còn các vùng app thật sự dùng', scope.length > 0 && scope.every((x) => allowedScope.has(x)));

const dmg = text('scripts/make-dmg.sh');
check('make-dmg đọc version bằng đường tuyệt đối từ GOC', /node - "\$GOC\/src-tauri\/tauri\.conf\.json"/.test(dmg));
check('make-dmg dọn cả hai thư mục tạm khi thoát', /trap ['"]rm -rf "\$STAGE" "\$RW_DIR"/.test(dmg));

const ytdlp = text('dong-goi-ytdlp.sh');
check('yt-dlp và Deno không còn tải URL latest', !ytdlp.includes('/latest/download/'));
check('binary hiện có và binary vừa tải đều được so SHA-256', (ytdlp.match(/kiem_hash/g) ?? []).length >= 4);

const dayDu = text('src-tauri/binaries/build-ffmpeg-day-du-macos.sh');
const legacy = text('src-tauri/binaries/build-ffmpeg-lame-macos.sh');
check('hai script FFmpeg không còn đóng đinh đường dẫn máy người viết', !dayDu.includes('/Users/nguyenle/') && !legacy.includes('/Users/nguyenle/'));
check('script FFmpeg cũ không tự ý cài Homebrew', !/\bbrew install\b/.test(legacy));
check('script FFmpeg cũ xoá inode cũ trước khi chép binary', /rm -f "\$REPO\/src-tauri\/binaries\/ffmpeg-\$TARGET"/.test(legacy));
check('script FFmpeg cũ ký ad-hoc lại sau khi chép', /codesign -f -s -/.test(legacy));

const service = resolve(APP, '..', 'engine/server/service.py');
const cors = readFileSync(service, 'utf8');
check('service không còn duyệt CORS bằng startswith', !/origin\.startswith\(/.test(cors));
check('cả response thường và SSE dùng chung allowed_cors_origin', (cors.match(/allowed_cors_origin\(/g) ?? []).length >= 2);

console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failed} phép đỏ\n`);
process.exit(failed === 0 ? 0 : 1);
