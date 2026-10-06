/**
 * CHỐT SAU KHI BUILD: mọi sidecar TRONG bản .app phải THẬT SỰ CHẠY ĐƯỢC.
 *
 * Vì sao phải có (18/08 — Đại ca báo «tab download lỗi»): `tauri build` KÝ LẠI mọi binary
 * trong `Contents/MacOS/` và mặc định bật cờ **hardened runtime**. yt-dlp bản macOS là một gói
 * PyInstaller: lúc chạy nó bung `Python.framework` ra /tmp rồi `dlopen`. Dưới hardened runtime,
 * macOS từ chối nạp thư viện có chữ ký khác Team ID với tiến trình:
 *
 *     Failed to load Python shared library … different Team IDs
 *
 * Hậu quả ĐO ĐƯỢC: y hệt binary đó ở `binaries/` chạy ra `2026.07.04`, còn bản trong bản cài
 * chết ngay — chip đỏ NO_YTDLP, mọi lượt tải thất bại. Không một gate nào cũ bắt được, vì tất cả
 * đều kiểm binary NGUỒN chứ không kiểm binary ĐÃ ĐÓNG GÓI.
 *
 * Chốt này chạy SAU build (`npm run check:bundle`) và gọi thẳng từng sidecar trong .app.
 * «Có file» không phải «chạy được» — đó là toàn bộ bài học ở đây.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/* SKY_APP_PATH (21/08): cùng cửa với make-dmg.sh — máy dev này bị hệ giết cả cp -R lẫn rsync
   1,5 GB khi chép .app về cây repo, nên .app ở lại sân build scratchpad và gate phải tới đó mà
   kiểm. Không đặt biến thì đường repo như cũ. */
const APP_OVERRIDE = process.env.SKY_APP_PATH;
const BUNDLE = APP_OVERRIDE
  ? dirname(APP_OVERRIDE)
  : join(APP_DIR, 'src-tauri', 'target', 'release', 'bundle', 'macos');

if (!existsSync(BUNDLE)) {
  console.error('✗ Chưa có bản build nào ở target/release/bundle/macos — chạy: npm run desktop:build');
  process.exit(1);
}
const app = APP_OVERRIDE
  ? APP_OVERRIDE.split('/').filter(Boolean).pop()
  : readdirSync(BUNDLE).find((n) => n.endsWith('.app'));
if (!app || !existsSync(join(BUNDLE, app))) {
  console.error(`✗ Không thấy .app nào trong ${BUNDLE}`);
  process.exit(1);
}
const macos = join(BUNDLE, app, 'Contents', 'MacOS');
const LLAMA_LOCK = JSON.parse(readFileSync(join(APP_DIR, 'src-tauri', 'binaries', 'llama-server.lock.json'), 'utf8'));

/** Mỗi sidecar: tên file trong bundle + cờ hỏi phiên bản + chuỗi phải thấy trong output. */
const SIDECARS = [
  { bin: 'yt-dlp', args: ['--version'], want: /^\d{4}\.\d{2}\.\d{2}/m },
  { bin: 'deno', args: ['--version'], want: /^deno \d/m },
  { bin: 'ffmpeg', args: ['-hide_banner', '-version'], want: /^ffmpeg version/m },
  { bin: 'ffprobe', args: ['-hide_banner', '-version'], want: /^ffprobe version/m },
  // 04/09: hai sidecar AI cũng phải CHẠY ĐƯỢC từ trong .app đã ký — lỗi 5.9 «sd-cli missing in bundle»
  // lọt qua vì gate chỉ soi file nguồn trong binaries/, không soi bản trong bundle.
  { bin: 'whisper-cli', args: ['--help'], want: /usage|options/i, choPhepMaThoat: true },
  { bin: 'sd-cli', args: ['--help'], want: /usage|options/i, choPhepMaThoat: true },
  // 26/09 (TAY-B8): bộ chạy Chữ AI phải là ĐÚNG bản ghim — `--version` tự khai build + commit, so với
  // sổ `llama-server.lock.json` (bản trong .app không băm được: Tauri ký lại lúc đóng gói — băm NGUỒN ở dưới).
  (() => {
    const s = LLAMA_LOCK;
    const ghim = `(build ${s.tag.replace(/^b/, '')}, commit ${s.commit.slice(0, 7)})`;
    return { bin: 'llama-server', args: ['--version'], want: new RegExp(`^version: .* ${ghim.replace(/[()]/g, '\\$&')}$`, 'm'), choPhepMaThoat: true };
  })(),
];

let bad = 0;
for (const { bin, args, want, choPhepMaThoat } of SIDECARS) {
  const path = join(macos, bin);
  if (!existsSync(path)) {
    console.error(`✗ ${bin}: KHÔNG có trong ${app}/Contents/MacOS`);
    bad += 1;
    continue;
  }
  try {
    let out;
    try {
      if (choPhepMaThoat) {
        /* whisper-cli / sd-cli in hướng dẫn ra STDERR (thoát 0 hay ≠ 0 tuỳ bản). `execFileSync` khi
           lệnh THÀNH CÔNG chỉ trả stdout ⇒ chuỗi rỗng ⇒ đỏ oan (2.0, 04/09). `spawnSync` cho cả hai
           luồng ở mọi mã thoát — cùng bài học yt-dlp bên dưới. */
        const r = spawnSync(path, args, { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] });
        if (r.error) throw r.error;
        out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
      } else {
        out = execFileSync(path, args, { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] });
      }
    } catch (loi) {
      // `--help` của whisper-cli/sd-cli in hướng dẫn rồi thoát mã ≠ 0 — chạy được là đủ, đọc cả stderr.
      if (!choPhepMaThoat || loi?.code === 'ENOENT' || /EACCES|Killed|signal/i.test(String(loi?.message))) throw loi;
      out = `${loi.stdout ?? ''}\n${loi.stderr ?? ''}`;
    }
    if (!want.test(out)) {
      console.error(`✗ ${bin}: chạy được nhưng trả lời lạ — ${out.split('\n')[0]}`);
      bad += 1;
    } else {
      console.log(`  ✓ ${bin} — ${(out.split('\n').find((l) => want.test(l)) ?? '').slice(0, 60)}`);
    }
  } catch (error) {
    const msg = String(error?.stderr || error?.message || error).split('\n')[0];
    console.error(`✗ ${bin}: KHÔNG CHẠY ĐƯỢC trong bản cài — ${msg}`);
    if (/Team ID|code signature|library/i.test(msg)) {
      console.error('   → dấu hiệu của hardened runtime ký đè lên sidecar.');
      console.error('     Kiểm `bundle.macOS.hardenedRuntime` trong tauri.conf.json phải là false');
      console.error('     (hoặc ký kèm entitlement com.apple.security.cs.disable-library-validation).');
    }
    bad += 1;
  }
}

/* PLUGIN yt-dlp PHẢI ĐƯỢC NẠP THẬT (18/08). Chép file vào bundle chưa đủ: sai một tầng thư mục
   là yt-dlp im lặng bỏ qua («Plugin directories: none») và TikTok chết lại như cũ, không một lời
   cảnh báo nào. Hỏi thẳng yt-dlp xem nó có thấy plugin không. */
/* PLUGIN yt-dlp PHẢI ĐƯỢC NẠP THẬT. Chép file vào bundle chưa đủ: sai một tầng thư mục là yt-dlp
   im lặng bỏ qua («Plugin directories: none») và TikTok chết lại như cũ, không một lời cảnh báo.
   Hỏi thẳng yt-dlp bằng `-v`.

   DÙNG `spawnSync` CHỨ KHÔNG `execFileSync`: dòng `[debug] Extractor Plugins:` đi ra STDERR, mà
   `execFileSync` khi lệnh THÀNH CÔNG chỉ trả về stdout — bản đầu của chốt này vì thế báo đỏ oan
   trên một bundle hoàn toàn đúng. `spawnSync` cho cả hai luồng ở mọi mã thoát. */
{
  // Plugin nằm ở Contents/Resources (KHÔNG phải MacOS — file .py trong MacOS làm codesign từ chối
  // ký cả app). App thật nạp nó bằng `--plugin-dirs` do Rust thêm vào; ở đây mô phỏng đúng thế.
  const pluginDir = join(macos, '..', 'Resources', 'yt-dlp-plugins');
  if (!existsSync(pluginDir)) {
    console.error(`✗ Thiếu ${pluginDir} — TikTok sẽ chết «Unexpected response».`);
    bad += 1;
  }
  const r = spawnSync(
    join(macos, 'yt-dlp'),
    ['-v', '--plugin-dirs', pluginDir, '--simulate', '--playlist-items', '0', 'https://www.tiktok.com/@tiktok'],
    { encoding: 'utf8', timeout: 60_000 },
  );
  const log = String(r.stdout ?? '') + String(r.stderr ?? '');
  if (/Extractor Plugins:.*no-impersonate/i.test(log)) {
    console.log('  ✓ plugin no-impersonate (TikTokIE) được nạp');
  } else {
    console.error('✗ yt-dlp KHÔNG nạp plugin no-impersonate — TikTok sẽ chết «Unexpected response».');
    console.error('   → kiểm Contents/Resources/yt-dlp-plugins/skyengine/yt_dlp_plugins/extractor/');
    console.error('     (đủ BA tầng; thiếu tầng <gói> là yt-dlp bỏ qua im lặng)');
    bad += 1;
  }
}

/* llama-server NGUỒN mà `externalBin` chép vào .app phải trùng sổ ghim: sha256 + cỡ (review 26/09). `--version`
   ở trên chỉ là lời tự khai — số build là cờ cmake, nên một bản dựng tay cùng commit mà khác cờ (GGML_NATIVE,
   OpenSSL Homebrew, UI tải từ HF) vẫn qua. */
for (const [ten, sha] of Object.entries(LLAMA_LOCK.sha256)) {
  const f = join(APP_DIR, 'src-tauri', 'binaries', ten);
  const co = existsSync(f) ? statSync(f).size : -1;
  const bam = co < 0 ? '' : createHash('sha256').update(readFileSync(f)).digest('hex');
  if (co !== LLAMA_LOCK.kich_thuoc[ten] || bam !== sha) {
    console.error(`✗ binaries/${ten} LỆCH sổ ghim (cỡ ${co}/${LLAMA_LOCK.kich_thuoc[ten]} · sha256 ${bam.slice(0, 12) || '—'}/${sha.slice(0, 12)}) — dựng lại bằng app/dong-goi-llama.sh.`);
    bad += 1;
  } else console.log(`  ✓ binaries/${ten} trùng sổ ghim (sha256 ${sha.slice(0, 12)}…)`);
}

/* Bản vá ghim của llama-server (L1, 27/09) phải là ĐÚNG file sổ đã băm cùng binary — sửa bản vá mà không dựng lại
   thì sổ và binary nói hai chuyện khác nhau. */
for (const [ten, sha] of Object.entries(LLAMA_LOCK.ban_va ?? {})) {
  const f = join(APP_DIR, 'src-tauri', 'binaries', ten);
  const bam = existsSync(f) ? createHash('sha256').update(readFileSync(f)).digest('hex') : '';
  if (bam !== sha) {
    console.error(`✗ binaries/${ten} LỆCH sổ ghim (sha256 ${bam.slice(0, 12) || '—'}/${sha.slice(0, 12)}) — dựng lại bằng app/dong-goi-llama.sh.`);
    bad += 1;
  } else console.log(`  ✓ bản vá ${ten} trùng sổ ghim (sha256 ${sha.slice(0, 12)}…)`);
}
if (!LLAMA_LOCK.ban_va) {
  console.error('✗ sổ ghim llama-server thiếu «ban_va» — binary dựng không có bản vá bỏ đọc config.ini.');
  bad += 1;
}

/* llama-server TRONG .app (L1, 27/09) — ba điều script dựng đã kiểm trên bản dựng, lặp lại trên CHÍNH bản đóng gói
   (Tauri ký lại lúc đóng gói — «bản dựng đúng» chưa phải «bản trong .app đúng»):
     1. chỉ liên kết thư viện hệ thống (`otool -L`: /System/Library/, /usr/lib/) — một dylib Homebrew là máy khách chết;
     2. minos (LC_BUILD_VERSION) ≤ LSMinimumSystemVersion của app — cao hơn là máy đời cũ mở app được mà ✦ chết;
     3. KHÔNG đọc config.ini: đặt config ở đường người dùng (XDG tạm — CÙNG hàm đọc /etc/llama.cpp/config.ini, thứ
        không đặt được khi không có root) ⇒ không được có dòng «using config file». Đối chứng: b11191 chưa vá in dòng ấy. */
{
  const bo = join(macos, 'llama-server');
  if (existsSync(bo)) {
    const otool = (co) => spawnSync('/usr/bin/otool', [co, bo], { encoding: 'utf8', timeout: 30_000 });
    const lk = otool('-L');
    const ngoai = String(lk.stdout ?? '').split('\n').slice(1).map((l) => l.trim()).filter((l) => l && !/^(\/System\/Library\/|\/usr\/lib\/)/.test(l));
    if (lk.status !== 0 || ngoai.length) {
      console.error(`✗ llama-server trong .app liên kết thư viện NGOÀI hệ thống: ${lk.status !== 0 ? `otool lỗi ${lk.status}` : ngoai.join(' | ')}`);
      bad += 1;
    } else console.log('  ✓ llama-server trong .app: chỉ thư viện hệ thống (otool -L)');
    const minos = /LC_BUILD_VERSION[\s\S]*?\n\s*minos (\S+)/.exec(String(otool('-l').stdout ?? ''))?.[1] ?? '';
    const plistMin = String(spawnSync('/usr/bin/defaults', ['read', join(BUNDLE, app, 'Contents', 'Info.plist'), 'LSMinimumSystemVersion'], { encoding: 'utf8' }).stdout).trim();
    const so = (v) => v.split('.').map(Number).concat(0, 0).slice(0, 3);
    const [a, b] = [so(minos), so(plistMin)];
    const khongCaoHon = minos !== '' && plistMin !== '' && (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) <= 0;
    if (!khongCaoHon) {
      console.error(`✗ llama-server trong .app: minos ${minos || '(không đọc được)'} > LSMinimumSystemVersion ${plistMin || '?'}`);
      bad += 1;
    } else console.log(`  ✓ llama-server trong .app: minos ${minos} ≤ LSMinimumSystemVersion ${plistMin}`);
    const cfg = mkdtempSync(join(tmpdir(), 'sky-llama-cfg-'));
    mkdirSync(join(cfg, 'llama.cpp'));
    writeFileSync(join(cfg, 'llama.cpp', 'config.ini'), 'n-gpu-layers = 1\n');
    const r = spawnSync(bo, ['--version'], { encoding: 'utf8', timeout: 30_000, env: { XDG_CONFIG_HOME: cfg } });
    rmSync(cfg, { recursive: true, force: true });
    if (/using config file/.test(`${r.stdout ?? ''}${r.stderr ?? ''}`) || r.error) {
      console.error(`✗ llama-server trong .app ĐỌC config.ini (bản vá bỏ đọc config không có hiệu lực)${r.error ? ` — ${r.error.message}` : ''}`);
      bad += 1;
    } else console.log('  ✓ llama-server trong .app: không đọc config.ini (/etc + người dùng)');
  }
}

// llama.cpp là MIT (+ nlohmann/json, cpp-httplib MIT): notice PHẢI theo bản cài (TAY-B8).
{
  const lic = join(macos, '..', 'Resources', 'llama', 'LICENSE');
  if (!existsSync(lic) || !/MIT License/.test(readFileSync(lic, 'utf8'))) {
    console.error('✗ Thiếu Resources/llama/LICENSE (MIT của llama.cpp) — chạy app/dong-goi-llama.sh rồi dựng lại.');
    bad += 1;
  } else console.log('  ✓ license MIT của llama.cpp theo bundle');
}

// ffmpeg trong bản cài phải có LAME, không thì «chỉ lấy âm thanh → MP3» chết ở bước cuối.
try {
  const enc = execFileSync(join(macos, 'ffmpeg'), ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 30_000 });
  if (!/libmp3lame/.test(enc)) {
    console.error('✗ ffmpeg trong bản cài KHÔNG có libmp3lame — tải MP3 sẽ gãy sau khi tải xong.');
    bad += 1;
  } else {
    console.log('  ✓ ffmpeg có libmp3lame');
  }
} catch {
  /* đã báo ở vòng trên */
}

/* KHO LUT PHẢI ĐI THEO BẢN CÀI (19/08): trước đây lutLibrary trỏ đường tuyệt đối máy dev —
   mang sang máy khác là tab LUT chết im lặng + macOS hỏi quyền thư mục. Nay vendor/luts được
   bundle vào Resources/luts và engine khai qua /health; chốt này đếm .cube cho khớp kho gốc. */
{
  /* MODEL VAD SILERO (04/09): whisper chạy với `--vad` mặc định — thiếu file này là bản cài nghe
     nhạc ra chữ bịa (chính lỗi Đại ca báo). ≥ 800 KB vì model thật 885 098 byte. */
  const vadModel = join(macos, '..', 'Resources', 'whisper', 'ggml-silero-v6.2.0.bin');
  if (!existsSync(vadModel) || statSync(vadModel).size < 800_000) {
    console.error('✗ Thiếu Resources/whisper/ggml-silero-v6.2.0.bin (model VAD) — phụ đề sẽ bịa chữ trên nhạc.');
    bad += 1;
  } else console.log(`✓ model VAD Silero ${statSync(vadModel).size} byte`);
  const lutDir = join(macos, '..', 'Resources', 'luts');
  if (!existsSync(lutDir)) {
    console.error('✗ Thiếu Resources/luts — tab LUT sẽ trống trên máy cài.');
    bad += 1;
  } else {
    const demCube = (dir) => readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.cube')).length;
    const trongBundle = demCube(lutDir);
    const trongRepo = demCube(join(APP_DIR, '..', 'vendor', 'luts'));
    if (trongBundle !== trongRepo) {
      console.error(`✗ Kho LUT trong bản cài lệch kho gốc: ${trongBundle}/${trongRepo} file .cube.`);
      bad += 1;
    } else {
      console.log(`  ✓ kho LUT: ${trongBundle} file .cube`);
    }
  }
}

/* MINIMAX ENGINE IN THE INSTALLER: sky-h3-bridge must actually RUN (being present is not enough —
   see the yt-dlp lesson at the top of this file), the shader resources and the MIT licence must
   ship in the bundle, and NOT ONE byte of model weights may enter the .app. */
{
  const bridge = join(macos, 'sky-h3-bridge');
  if (!existsSync(bridge)) {
    console.error('✗ sky-h3-bridge: KHÔNG có trong Contents/MacOS — MiniMax sẽ chết ENGINE_MISSING.');
    bad += 1;
  } else {
    // Bridge chào bằng đúng MỘT dòng ready rồi thoát 0 khi shutdown — kiểm cả chạy được lẫn protocol.
    const r = spawnSync(bridge, [], {
      encoding: 'utf8',
      timeout: 30_000,
      input: '{"v":1,"id":"bundle","cmd":"shutdown"}\n',
    });
    const dongDau = String(r.stdout ?? '').split('\n')[0] ?? '';
    if (r.status === 0 && /"type":"ready"/.test(dongDau)) {
      console.log(`  ✓ sky-h3-bridge — ${dongDau.slice(0, 70)}`);
    } else {
      console.error(`✗ sky-h3-bridge KHÔNG CHẠY ĐƯỢC trong bản cài (exit=${r.status}) — ${String(r.stderr).split('\n')[0]}`);
      bad += 1;
    }
  }
  const h3Res = join(macos, '..', 'Resources', 'h3');
  if (!existsSync(join(h3Res, 'h3_shaders.metal'))) {
    console.error('✗ Thiếu Resources/h3/h3_shaders.metal — h3 mở shader theo CWD, thiếu là generate chết.');
    bad += 1;
  } else {
    console.log('  ✓ Resources/h3/h3_shaders.metal có mặt');
  }
  if (!existsSync(join(h3Res, 'LICENSE'))) {
    console.error('✗ Thiếu Resources/h3/LICENSE — h3-metal là MIT, notice phải theo bundle (spec §15).');
    bad += 1;
  } else {
    console.log('  ✓ license MIT của h3-metal theo bundle');
  }
  // KHÔNG MODEL TRONG .APP: một file weights lọt vào là DMG thành model installer 144 GB.
  const appRoot = join(BUNDLE, app);
  const CAM = [/\.safetensors$/i, /\.gguf$/i];
  // `MiniMax-H3` is the default model-store FOLDER name: a careless stage that copies the whole
  // store into Resources is caught even if the files inside were renamed.
  const CAM_DIR = new Set(['FL2VA', 'Ref2VA', 'MiniMax-H3']);
  const laVi = [];
  for (const f of readdirSync(appRoot, { recursive: true })) {
    const ten = String(f);
    const goc = ten.split('/').pop() ?? ten;
    if (CAM.some((m) => m.test(goc)) || ten.split('/').some((phan) => CAM_DIR.has(phan))) {
      laVi.push(ten);
    }
  }
  if (laVi.length > 0) {
    console.error(`✗ MODEL WEIGHTS TRONG .APP (cấm tuyệt đối): ${laVi.slice(0, 3).join(', ')}${laVi.length > 3 ? '…' : ''}`);
    bad += 1;
  } else {
    console.log('  ✓ không một file model (safetensors/gguf/FL2VA/Ref2VA/MiniMax-H3) nào trong .app');
  }
}

/* ENGINE BÊN TRONG .APP PHẢI KHỚP MÃ.
   `check-engine-payload.mjs` canh rất chặt cặp `engine/` ↔ `src-tauri/engine-payload/`, nhưng nó
   chạy ở `beforeBuildCommand`, tức TRƯỚC lượt build. Cái đi tới tay người dùng lại là một BẢN SAO
   THỨ HAI: Tauri chép engine-payload vào `Contents/Resources/engine` tại thời điểm đóng gói. Giữa
   hai bản sao ấy chưa có phép nào — đúng cái khe mà lỗi 03/08 đã chui qua một lần, chỉ lùi ra sau
   một bước.
   ĐO ĐƯỢC HÔM NAY, không phải suy luận: `.app` đang nằm trong `target/` mang `server/service.py`
   ghi `VERSION = "2.7.0"` trong khi gói ghi `1.2.0` — CÙNG CỠ 220 361 byte, khác đúng một dòng.
   Một lượt `npm run check:bundle` trước bản vá này nghiệm thu nó mà không kêu một tiếng.
   KHÔNG viết lại phép so: mượn nguyên cổng cũ qua cửa `CHECK_PAYLOAD_ROOT` (đã có sẵn cho
   fixture đối chứng). Nhờ vậy nó thừa hưởng luôn cả phép `.venv` — danh sách gói Python hai
   chiều, dòng ghim bootstrap.py, hình dạng mồi — cho bản sao trong .app.
   CÂU CHỮA Ở ĐÂY KHÁC câu mặc định của cổng cũ, và khác có chủ đích: cổng cũ bảo chạy
   `dong-goi-engine.sh`, đúng cho nó nhưng SAI NỬA VỜI ở đây — gói lại mà không dựng lại .app thì
   `Contents/Resources/engine` vẫn y nguyên bản cũ. */
{
  const engineTrongApp = join(BUNDLE, app, 'Contents', 'Resources', 'engine');
  if (!existsSync(join(engineTrongApp, 'server', 'serve.py'))) {
    console.error('✗ .app KHÔNG có Contents/Resources/engine/server/serve.py — bản cài là cái vỏ rỗng, mở lên là chip đỏ backend.');
    bad += 1;
  } else {
    // ~1,3 s cho 1,25 GB trên máy này (đo 08/09) — bên cạnh `codesign --deep --strict` vốn đã
    // quét 1,5 GB ngay dưới, phần thêm này không đáng kể.
    const r = spawnSync(process.execPath, [join(APP_DIR, 'scripts', 'check-engine-payload.mjs')], {
      encoding: 'utf8',
      timeout: 300_000,
      env: { ...process.env, CHECK_PAYLOAD_ROOT: engineTrongApp },
    });
    if (r.status !== 0) {
      console.error('✗ engine TRONG .app LỆCH so với mã engine — bản cài chạy mã/thư viện cũ:');
      console.error(`${(r.stdout ?? '') + (r.stderr ?? '')}`.trimEnd());
      console.error('  Chữa: DỰNG LẠI .app  (npm run desktop:build)  — chỉ chạy dong-goi-engine.sh là');
      console.error('  KHÔNG đủ: Contents/Resources/engine là bản sao chụp tại lượt build trước.');
      bad += 1;
    } else {
      console.log('  ✓ engine trong .app khớp TỪNG BYTE với mã (kèm .venv: danh sách gói + mồi)');
    }
  }
}

/* ĐƯỜNG MÁY KHÁCH — CHỮ KÝ + GATEKEEPER + macOS TỐI THIỂU (SH-04 / SH-05, 22/08).
   Bốn bản DMG đã phát mà chưa ai mở dưới đúng điều kiện máy khách (§K12 tự nhận). Chốt này đo
   đúng ba thứ macOS sẽ đo khi người dùng bấm đúp:
     1. codesign --deep --strict phải XANH (seal nguyên — .pyc lọt vào là đỏ, xem make-dmg).
     2. spctl (Gatekeeper): app ad-hoc (TeamIdentifier=not set) thì «rejected» là KỲ VỌNG — in ra
        để ai đọc log cũng biết máy khách sẽ gặp hộp «could not verify», và HUONG DAN trong DMG
        (nguồn: app/src-tauri/huong-dan-ban-cai.html) phải dạy đường «Privacy & Security → Open Anyway». Có Developer ID (TeamIdentifier set) thì bắt buộc
        «accepted» — lúc đó rejected nghĩa là notarize hỏng, ĐỎ.
     3. LSMinimumSystemVersion ≥ 13.3: CSS build (Tailwind 4: @property, color-mix) cần WebKit của
        Safari 16.4 = macOS 13.3; khai 10.15 là máy Monterey mở được app nhưng giao diện mất màu. */
{
  const appPath = join(BUNDLE, app);
  const chay = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 120_000 });
  const cs = chay('/usr/bin/codesign', ['-v', '--deep', '--strict', appPath]);
  if (cs.status !== 0) {
    console.error(`✗ codesign --deep --strict ĐỎ: ${String(cs.stderr).trim().split('\n')[0]}`);
    bad += 1;
  } else {
    console.log('  ✓ codesign --deep --strict nguyên seal');
  }
  const dv = String(chay('/usr/bin/codesign', ['-dvv', appPath]).stderr);
  const adhoc = /Signature=adhoc/.test(dv) || /flags=0x2\(adhoc\)/.test(dv);
  const team = (dv.match(/TeamIdentifier=(.+)/) || [])[1]?.trim();
  const sp = chay('/usr/sbin/spctl', ['-a', '-t', 'exec', '-vv', appPath]);
  const verdict = /accepted/.test(String(sp.stderr) + String(sp.stdout)) ? 'accepted' : 'rejected';
  if (adhoc || !team || team === 'not set') {
    console.log(`  ⚠ ký AD-HOC (TeamIdentifier=${team ?? '?'}) — Gatekeeper: ${verdict}.`);
    console.log('    Máy khách macOS 15+ sẽ thấy «Apple could not verify…» → System Settings → Privacy & Security → Open Anyway');
    console.log('    (HUONG DAN trong DMG, mục «Lần mở đầu tiên» — nguồn app/src-tauri/huong-dan-ban-cai.html — phải dạy đúng đường này; chuột-phải → Mở KHÔNG còn tác dụng từ macOS 15).');
  } else if (verdict !== 'accepted') {
    console.error(`✗ App ký Developer ID (${team}) nhưng Gatekeeper ${verdict} — notarize/staple hỏng.`);
    bad += 1;
  } else {
    console.log(`  ✓ Gatekeeper accepted (TeamIdentifier=${team})`);
  }
  const plist = join(appPath, 'Contents', 'Info.plist');
  const min = String(chay('/usr/bin/defaults', ['read', plist, 'LSMinimumSystemVersion']).stdout).trim();
  const [mj = 0, mn = 0] = min.split('.').map(Number);
  if (mj > 13 || (mj === 13 && mn >= 3)) {
    console.log(`  ✓ LSMinimumSystemVersion ${min} (≥ 13.3 — WebKit đủ cho Tailwind 4)`);
  } else {
    console.error(`✗ LSMinimumSystemVersion = ${min || '(trống)'} — phải ≥ 13.3 (tauri.conf.json bundle.macOS.minimumSystemVersion).`);
    bad += 1;
  }
}

if (bad > 0) {
  console.error(`\n✗ ${bad} lỗi TRONG BẢN CÀI — đừng phát hành bản này.`);
  process.exit(1);
}
console.log('✓ Mọi sidecar trong bản cài đều chạy thật; chữ ký + macOS tối thiểu đã kiểm.');
