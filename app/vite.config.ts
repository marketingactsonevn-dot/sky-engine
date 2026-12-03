import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { soatPublic } from './scripts/public-sach.mjs';
import { timKhoLut } from './scripts/tim-kho-lut.mjs';

// The single source of the version number, exactly as FastCut does it. The header badge and the
// About panel must never carry two hand-written strings that disagree with package.json.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/**
 * GỐC KHO LUT ĐƯỢC ĐI TÌM, KHÔNG ĐƯỢC GÕ (31/08).
 *
 * Trước lượt này `src/lib/lutLibrary.ts` mang một đường tuyệt đối của máy dev, và chú thích của
 * chính nó kể rằng bản trước của cái đường ấy đã làm CẢ TAB LUT chết im lặng khi repo dời chỗ.
 * Nay con số duy nhất còn lại là chỗ FILE NÀY đang nằm: `timKhoLut` đi ngược lên từ `app/` tới
 * khi thấy một `vendor/luts` có thật. Dời repo ⇒ vite chạy lại ⇒ đường tự đúng, không ai sửa gì.
 *
 * Đây là câu trả lời cho ĐỜI DEV (cả `npm run dev` trên trình duyệt lẫn `tauri dev`). Hai đời còn
 * lại có nguồn sự thật riêng, tốt hơn, và cả hai đều ĐÈ giá trị này lúc chạy:
 *   · bản `.app` đã đóng gói → lệnh Rust `lut_root` (`src-tauri/src/cut.rs`) trả
 *     `Contents/Resources/luts`; `src/lib/khoLut.ts` gọi nó ngay lúc app dậy.
 *   · phiên Retouch có engine → `/health` khai `lutRoot` (`engine/server/service.py` `_lut_root`).
 * Xem sơ đồ đầy đủ ở đầu `src/lib/lutLibrary.ts`.
 */
const LUT_ROOT_MAC_DINH = timKhoLut(fileURLToPath(new URL('.', import.meta.url)));

/**
 * `public/` ĐƯỢC CHÉP NGUYÊN VÀO BẢN CÀI — nên `vite build` từ chối khi ở đó có thứ git không theo
 * dõi (file đo tạm, liên kết mềm bàn cân quên dọn). Luật ở đầu `scripts/public-sach.mjs`; gate
 * tĩnh cùng luật là `check:public` trong `check:tatca`.
 */
function chanRacPublic(): Plugin {
  return {
    name: 'sky-chan-rac-public',
    apply: 'build',
    buildStart() {
      const loi = soatPublic(fileURLToPath(new URL('.', import.meta.url)));
      if (loi === null) {
        const vi = 'không đọc được danh sách git của public/ (không có git, hoặc dựng ngoài repo mà thiếu SKY_REPO)';
        // Lượt dựng BẢN CÀI (có SKY_GIT_HASH, docs/PHAT-HANH.md §3) không được bỏ qua phép này: đó là đường
        // duy nhất `public/` đi vào binary.
        if (process.env.SKY_GIT_HASH) this.error(`${vi} — đặt SKY_REPO=<gốc repo> cho lượt dựng ngoài repo`);
        else this.warn(`${vi} — bỏ qua phép «public/ chỉ chứa file git theo dõi»`);
      } else if (loi.length > 0) {
        this.error(
          `app/public/ có ${loi.length} mục git không theo dõi sẽ chui vào bản cài: ` +
            loi.map((x) => `public/${x.duong} (${x.vi})`).join(', '),
        );
      }
    },
  };
}

// The desktop bundle is distributed offline with its fonts and their OFL notices.
function fontNotices(): Plugin {
  return {
    name: 'sky-font-notices',
    generateBundle() {
      for (const [family, pkg] of [['Be-Vietnam-Pro', '@fontsource/be-vietnam-pro'], ['JetBrains-Mono', '@fontsource-variable/jetbrains-mono']]) {
        const license = readFileSync(new URL('./node_modules/' + pkg + '/LICENSE', import.meta.url), 'utf8');
        this.emitFile({ type: 'asset', fileName: 'licenses/' + family + '-OFL.txt', source: license });
      }
    },
  };
}

export default defineConfig({
  /**
   * A SEPARATE DEPENDENCY-OPTIMIZE CACHE PER DRIVER — closes `docs/BAY-NATIVE.md` §C-35 by
   * structure, not by a reminder.
   *
   * Two `vite` processes sharing `node_modules/.vite`: one's dependency optimisation FORCES the other
   * to reload the page mid-run — the gate being measured dies and reports a FALSE RED. A trap guarded
   * only by memory keeps biting.
   *
   * Each driver sets its own `SKY_VITE_CACHE` (keyed by port), so the two caches never touch. Unset ⇒
   * the old default, so Boss's dev build behaves exactly as before.
   */
  cacheDir: process.env.SKY_VITE_CACHE || undefined,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __LUT_DEFAULT_ROOT__: JSON.stringify(LUT_ROOT_MAC_DINH),
  },
  plugins: [react(), tailwindcss(), chanRacPublic(), fontNotices()],
  server: {
    /**
     * THE SAME NUMBER AS `devUrl` IN src-tauri/tauri.conf.json, AND IT HAS TO STAY THAT WAY.
     *
     * FastCut shipped this mismatched once: vite defaulted to 3000 while the desktop shell waited
     * on 5173, so `npm run tauri dev` printed "Waiting for your frontend dev server..." for ever
     * with a perfectly good server one port away.
     *
     * 5174 rather than 5173 is deliberate: FastCut::Engine and Retouch::Engine are developed side
     * by side today and will be merged later. Two dev servers fighting over one port with
     * `strictPort` on is a refusal to start, which is at least a message — but there is no reason
     * to make the operator read it.
     *
     * ĐỔI SỐ Ở ĐÂY THÌ PHẢI ĐỔI KÈM `devUrl` trong src-tauri/tauri.conf.json và `port` trong
     * .claude/launch.json — ba chỗ, không phải một (thử đổi sang 3000 ngày 03/08/2026 rồi hoàn
     * nguyên; ghi lại đây để lần sau khỏi dò).
     *
     * `strictPort` matters as much as the number. With it false a busy port makes vite quietly
     * move up one and produce exactly the same silent hang.
     */
    port: Number(process.env.PORT) || 5174,
    strictPort: true,
  },
  build: {
    // Tauri targets a known-modern webview, and the browser build only needs current browsers.
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    /* HAI TRANG (10/09, gói D): `index.html` là app; `speedtest.html` là trang rỗng chạy engine đo
       tốc độ trong một iframe cùng gốc — nơi DUY NHẤT import `@cloudflare/speedtest`, để
       `performance.clearResourceTimings()` của engine không đụng timing của app và gỡ iframe là
       huỷ thật mọi request (xem `src/download/speedtest/trongKhung.ts`). Vite dev phục vụ file này
       sẵn; build thì phải khai vào đây, không thì bản cài thiếu trang. */
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        speedtest: fileURLToPath(new URL('./speedtest.html', import.meta.url)),
      },
    },
  },
  // Tauri's dev server watches src-tauri itself; excluding it stops a rebuild loop.
  envPrefix: ['VITE_', 'TAURI_'],
});
