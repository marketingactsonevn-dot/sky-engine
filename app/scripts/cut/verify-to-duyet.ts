/**
 * GATE `check:cut:toduyet` — TỜ DUYỆT KHUNG + ẢNH BÌA NÉ KHUNG ĐEN (HM-FC-25).
 *
 *   npx tsx scripts/cut/verify-to-duyet.ts
 *
 * Canh một tính năng mà lỗi của nó đi thẳng tới KHÁCH: một ảnh bìa đen giao kèm băng cưới, một tờ
 * duyệt lấy 30 khung dồn cả vào đầu clip, hay — tệ nhất — một thư mục giao khách đầy file lạ khi
 * người dựng KHÔNG bật công tắc.
 *
 *   A · THUẦN (`engine/toDuyet.ts`): mốc thử bìa, tên file phụ (cả đường Windows), đọc `pblack`,
 *       luật khung chết, argv lưới/bìa (đường ra là đối số cuối — `spawn_and_track` cần thế), và
 *       HAI SỐ CỦA LUẬT KHUNG ĐEN trùng `blackdetect` của lượt quét cảnh trong cut.rs (một định
 *       nghĩa, không hai).
 *   B · IDENTITY: `RENDER_SETTINGS_DOI_BYTE` khai `false` (không đổi byte clip); mặc định KHÔNG mang
 *       khoá; dự án đọc/ghi giữ đúng khoá khi có, VẮNG khi không; manifest không đổi một ký tự khi
 *       hai khoá mới vắng.
 *   C · SIDECAR THẬT: bốn clip lavfi mã bằng ffmpeg đang ship — `den1s` (1 s đen rồi testsrc2 9 s),
 *       `toanden` (3 s đen), `doc` (dọc 720×1280), `ngan` (0,4 s). Chạy CHÍNH `lamToDuyetAnhBia` với
 *       lệnh IPC giả lập đúng hợp đồng Rust (`run_cut`: đối số cuối là file ra, «already exists» là
 *       lỗi; `do_am_luong`: trả stderr bỏ dòng tiến độ; `probe_source`: argv `probe_argv`). Đo:
 *       bìa `den1s` né giây đen — YAVG > 20 (đặc tả); lưới đủ 30 ô, 3 ô đầu đen (tâm 0,17/0,5/0,83 s)
 *       và 27 ô sáng, ô CUỐI có hình — tức lấy đúng TÂM khoảng (bản đầu có `-ss D/60` đỏ ở đây:
 *       2 ô đen + ô cuối trống); `toanden` KHÔNG có bìa; clip dọc đúng khổ; clip 0,4 s
 *       vẫn ra; `-n` trên file có sẵn thành lỗi được kể, không phải «xong».
 *   D · ENGINE THẬT (`runBulkExport` → `NativeEngine.run` → worker → `giao`): lô 2 clip trên `den1s`.
 *       BẬT ⇒ mỗi clip có `_contact.jpg` + `_poster.jpg`, manifest ghi tên chúng, hàng mang nhãn chặng
 *       `toDuyet`, băng-rôn đếm đúng. TẮT (ĐỐI CHỨNG DƯƠNG của đặc tả) ⇒ thư mục ra chỉ có clip +
 *       manifest.json + RENDER_LOG.txt, không một lệnh `do_am_luong`/`probe_source` nào, và argv cắt
 *       clip TRÙNG TỪNG BYTE với lô BẬT.
 *   E · DÂY DẪN (soi mã): công tắc trong hộp Xuất chỉ ở bản cài, nhãn chặng, băng-rôn, i18n.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Engine native đọc `__TAURI_INTERNALS__` lúc import (isDesktop) — dựng môi trường TRƯỚC mọi import
   động bên dưới. Cùng khuôn verify-quet-canh-ui / verify-render-that. */
import { moMoiTruong } from './dom-that';

const { win } = moMoiTruong();

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const SRC = join(APP, 'src');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok || !detail ? '' : ` — ${detail}`}`);
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * Lệnh IPC giả lập ĐÚNG hợp đồng Rust (cut.rs) — chạy sidecar thật.
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

interface GoiGhiLai {
  cmd: string;
  args: Record<string, unknown>;
}
const SO_GOI: GoiGhiLai[] = [];
let phatTienDo: ((taskId: string) => void) | null = null;

function chay(bin: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((ok) => {
    const con = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    con.stdout.on('data', (b) => (stdout += b));
    con.stderr.on('data', (b) => (stderr += b));
    con.on('close', (code) => ok({ code: code ?? -1, stdout, stderr }));
  });
}

/** Dòng stderr như `spawn_and_track`/`do_am_luong` đọc: tách ở \r và \n, bỏ dòng tiến độ `time=`. */
const dongKhongTienDo = (stderr: string) =>
  stderr
    .split(/[\r\n]/)
    .map((d) => d.trim())
    .filter((d) => d && !d.includes('time='))
    .join('\n');

async function goiThat(cmd: string, args: Record<string, unknown> = {}): Promise<unknown> {
  SO_GOI.push({ cmd, args });
  switch (cmd) {
    case 'probe_source': {
      // `probe_argv` của cut.rs, từng cờ.
      const r = await chay(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', String(args.path)]);
      if (r.code !== 0) throw new Error(`ffprobe failed: ${r.stderr.trim()}`);
      return r.stdout;
    }
    case 'do_am_luong': {
      phatTienDo?.(String(args.taskId));
      const r = await chay(FFMPEG, args.args as string[]);
      const chu = dongKhongTienDo(r.stderr);
      if (r.code !== 0) throw new Error(chu || `ffmpeg exited with status ${r.code}`);
      return chu.length > 8000 ? chu.slice(chu.length - 8000) : chu;
    }
    case 'run_cut': {
      phatTienDo?.(String(args.taskId));
      const argv = args.args as string[];
      const ra = argv[argv.length - 1];
      mkdirSync(dirname(ra), { recursive: true });
      const r = await chay(FFMPEG, argv);
      const duoi = dongKhongTienDo(r.stderr);
      if (r.code !== 0) throw new Error(duoi || `ffmpeg exited with status ${r.code}`);
      // Cùng phép của Rust: `-n` gặp file có sẵn thoát 0 kèm «already exists» ⇒ lỗi, không phải «xong».
      if (duoi.toLowerCase().includes('already exists')) throw new Error(duoi);
      return statSync(ra).size;
    }
    case 'hw_encoders':
      return [];
    case 'save_text_file': {
      const duong = join(String(args.directory), String(args.fileName));
      writeFileSync(duong, String(args.contents));
      return duong;
    }
    case 'plugin:event|listen':
      return 1;
    case 'plugin:event|unlisten':
    case 'cancel_cut':
    case 'clear_staged_merges':
    case 'clear_staged_captions':
      return 0;
    default:
      throw new Error(`lệnh IPC chưa giả lập: ${cmd}`);
  }
}

const CALLBACK = new Map<number, (e: unknown) => void>();
let soCallback = 0;
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
    if (cmd === 'plugin:event|listen' && args.event === 'cut-progress') {
      const cb = CALLBACK.get(args.handler as number);
      // Mỗi lệnh ffmpeg phát một nhịp tiến độ — đủ để nhãn chặng đi tới hàng như trong app.
      phatTienDo = (taskId) => cb?.({ event: 'cut-progress', id: 1, payload: { taskId, outMicroseconds: 0 } });
    }
    return goiThat(cmd, args);
  },
  transformCallback: (cb: (e: unknown) => void) => {
    soCallback += 1;
    CALLBACK.set(soCallback, cb);
    return soCallback;
  },
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
};
win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };

/* ── Đo ảnh ra bằng chính sidecar ─────────────────────────────────────────────────────────────── */

function khoAnh(file: string): { w: number; h: number } {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  });
  const [w, h] = r.stdout.trim().split(',').map(Number);
  return { w, h };
}

/** YAVG (signalstats) của một ảnh — thước của đặc tả «ảnh bìa YAVG > 20». JPEG là dải đủ: đen = 0. */
function yavg(file: string): number {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-vf', 'signalstats,metadata=print', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /lavfi\.signalstats\.YAVG=([\d.]+)/.exec(r.stderr);
  return m ? Number(m[1]) : -1;
}

/** Sáng trung bình (luma thô) của từng ô trong lưới — đọc byte xám của CHÍNH file ra. */
function sangTungO(file: string, cot: number, hang: number, oRong: number, oCao: number, khe: number): number[] {
  const { w, h } = khoAnh(file);
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], {
    maxBuffer: 256 * 1024 * 1024,
  });
  const buf = r.stdout as Buffer;
  const ra: number[] = [];
  for (let j = 0; j < hang; j += 1) {
    for (let i = 0; i < cot; i += 1) {
      const x0 = khe + i * (oRong + khe);
      const y0 = khe + j * (oCao + khe);
      let tong = 0;
      let n = 0;
      for (let y = y0 + 4; y < Math.min(h, y0 + oCao - 4); y += 6) {
        for (let x = x0 + 4; x < Math.min(w, x0 + oRong - 4); x += 6) {
          tong += buf[y * w + x] ?? 0;
          n += 1;
        }
      }
      ra.push(n ? tong / n : 0);
    }
  }
  return ra;
}

async function main(): Promise<void> {
  const toDuyet = await import('../../src/cut/engine/toDuyet');
  const {
    ANH_BIA_CANH_NGAN,
    DEN_NGUONG_LUMA,
    DEN_PHAN_TRAM,
    DEN_PIC_TH,
    DEN_PIX_TH,
    TO_DUYET_COT,
    TO_DUYET_HANG,
    TO_DUYET_KHE,
    TO_DUYET_O_RONG,
    argsAnhBia,
    argsDoKhungDen,
    argsToDuyet,
    docPhanTramDen,
    duongFilePhu,
    laKhungChet,
    lamToDuyetAnhBia,
    mocUngVienAnhBia,
  } = toDuyet;
  const { chuoiKhoHinhRa } = await import('../../src/cut/engine/ffmpegArgs');

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * A · THUẦN
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('A · hàm thuần (engine/toDuyet.ts)');
  const bang = (a: number[]) => a.map((x) => x.toFixed(3)).join(',');
  check('mốc bìa clip 10 s = 0 · 1 · 5', bang(mocUngVienAnhBia(10)) === '0.000,1.000,5.000', bang(mocUngVienAnhBia(10)));
  check('mốc bìa clip 2 s = 0 · ¼ clip · giữa', bang(mocUngVienAnhBia(2)) === '0.000,0.500,1.000', bang(mocUngVienAnhBia(2)));
  check('mốc bìa clip 0,05 s bỏ mốc trùng trong một khung', mocUngVienAnhBia(0.05).length === 1, bang(mocUngVienAnhBia(0.05)));
  check('mốc bìa khi không biết thời lượng = chỉ điểm vào', bang(mocUngVienAnhBia(Number.NaN)) === '0.000');
  const phu = duongFilePhu('/Volumes/GIAO/Dam cuoi/01_Buoc 1.mp4');
  check(
    'tên file phụ = <gốc>_contact.jpg / <gốc>_poster.jpg, cùng thư mục',
    phu.toDuyet === '/Volumes/GIAO/Dam cuoi/01_Buoc 1_contact.jpg' && phu.anhBia === '/Volumes/GIAO/Dam cuoi/01_Buoc 1_poster.jpg',
    JSON.stringify(phu),
  );
  const phuWin = duongFilePhu('D:\\Du an\\clips\\a.b.mov');
  check('đường Windows: tách ở `\\`, chỉ bỏ đuôi CUỐI', phuWin.toDuyet === 'D:\\Du an\\clips\\a.b_contact.jpg', phuWin.toDuyet);
  const dongBf = '[Parsed_blackframe_0 @ 0x7864c30600] frame:0 pblack:100 pts:0 t:0.000000 type:I last_keyframe:0\n[Parsed_blackframe_0 @ 0x7864c30600] frame:1 pblack:3 pts:512 t:0.033333 type:P last_keyframe:0';
  check('đọc pblack của khung ĐẦU (filter xử lý thêm một khung sau -frames:v 1)', docPhanTramDen(dongBf) === 100);
  check('không có dòng blackframe ⇒ null', docPhanTramDen('Input #0, mov...\nStream mapping:') === null);
  check('luật chết: ≥ 98 % đen hay không đo được', laKhungChet(98) && laKhungChet(null) && !laKhungChet(97) && !laKhungChet(0));
  check('ngưỡng luma blackframe = 30 (≡ blackdetect `p ≤ 29` ở dải hẹp)', DEN_NGUONG_LUMA === 30 && DEN_PHAN_TRAM === 98);
  const cutRs = readFileSync(join(APP, 'src-tauri', 'src', 'cut.rs'), 'utf8');
  const bd = /blackdetect=d=[\d.]+:pix_th=([\d.]+):pic_th=([\d.]+)/.exec(cutRs);
  check(
    'MỘT định nghĩa khung đen: pix_th/pic_th trùng blackdetect của lượt quét cảnh (cut.rs)',
    bd !== null && Number(bd[1]) === DEN_PIX_TH && Number(bd[2]) === DEN_PIC_TH,
    bd ? `${bd[1]}/${bd[2]}` : 'không tìm thấy blackdetect trong cut.rs',
  );
  const aLuoi = argsToDuyet('/in/a.mp4', 10, '/out/a_contact.jpg', true);
  check('argv lưới: fps=30/D, ô 320, tile 6x5 có khe', aLuoi.includes('fps=30/10.000000,scale=320:-2,tile=6x5:padding=4:margin=4'), aLuoi.join(' '));
  check('argv lưới: KHÔNG -ss (fps tự lấy tâm khoảng; -ss D/60 là dời hai lần — xem toDuyet.ts)', !aLuoi.includes('-ss'));
  check('argv lưới/bìa: đường ra là đối số CUỐI', aLuoi[aLuoi.length - 1] === '/out/a_contact.jpg' && argsAnhBia('/in/a.mp4', 1, '/out/a_poster.jpg', true).at(-1) === '/out/a_poster.jpg');
  check('argv theo luật đè của clip: ghiDe ⇒ -y, không ⇒ -n', aLuoi[0] === '-y' && argsToDuyet('/in', 10, '/o', false)[0] === '-n' && argsAnhBia('/in', 0, '/o', false)[0] === '-n');
  check('argv bìa: cạnh ngắn ≤ 1080 qua CHÍNH chuoiKhoHinhRa', argsAnhBia('/in', 1, '/o', true).includes(chuoiKhoHinhRa(ANH_BIA_CANH_NGAN)!));
  const aDo = argsDoKhungDen('/in/a.mp4', 1);
  check('argv đo: blackframe amount=0 (in MỌI khung), đích null, không thu nhỏ', aDo.includes('blackframe=amount=0:threshold=30') && aDo.at(-1) === '-' && !aDo.some((x) => x.includes('scale')));

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * B · IDENTITY
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('B · IDENTITY (tắt = như cũ)');
  const { RENDER_SETTINGS_DOI_BYTE } = await import('../../src/cut/core/fingerprint');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  check('con dấu: toDuyetAnhBia khai false (file thêm bên cạnh, clip không đổi byte)', RENDER_SETTINGS_DOI_BYTE.toDuyetAnhBia === false);
  check('mặc định KHÔNG mang khoá (dự án chưa bật ghi ra đúng byte cũ)', !('toDuyetAnhBia' in DEFAULT_RENDER_SETTINGS));
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const mau = JSON.parse(readFileSync(join(APP, 'scripts', 'dinhdang', 'fixtures', 'fastcut-project', 'v4.json'), 'utf8'));
  const docVang = parseProjectDocument(JSON.stringify(mau));
  check('dự án cũ (v4) đọc vào: khoá VẮNG, không phải false', !('toDuyetAnhBia' in docVang.cutSettings));
  const coBat = { ...mau, cutSettings: { ...mau.cutSettings, toDuyetAnhBia: true } };
  const docBat = parseProjectDocument(JSON.stringify(coBat));
  check('dự án bật: đọc lại đúng true (không rơi về mặc định như ba lần trước)', docBat.cutSettings.toDuyetAnhBia === true);
  check(
    'dự án bật: khoá không bị coi là «trường lạ» (đã khai trong KHOA_THIET_LAP)',
    !JSON.stringify((docBat as { truongLa?: unknown }).truongLa ?? {}).includes('toDuyetAnhBia'),
  );
  void buildProjectDocument;
  const { buildManifest } = await import('../../src/cut/engine/script');
  const entry = {
    fileName: 'a.mp4', index: 1, startSec: 0, endSec: 4, durationSec: 4, part: 'P', product: '', detail: '', sourceRow: 2, cutMode: 'copy',
  };
  const boGio = (s: string) => s.replace(/"generatedAt": "[^"]+"/, '"generatedAt": "X"');
  const mfCu = boGio(buildManifest({ sourceName: 's.mp4', sourceDurationSec: 10, entries: [entry] }));
  const mfMoi = boGio(buildManifest({ sourceName: 's.mp4', sourceDurationSec: 10, entries: [{ ...entry, contactSheet: undefined, poster: undefined }] }));
  check('manifest: hai khoá mới vắng ⇒ trùng TỪNG KÝ TỰ bản cũ', mfCu === mfMoi);
  const mfBat = buildManifest({ sourceName: 's.mp4', sourceDurationSec: 10, entries: [{ ...entry, contactSheet: 'a_contact.jpg', poster: 'a_poster.jpg' }] });
  check('manifest: có file ⇒ ghi tên', mfBat.includes('"contactSheet": "a_contact.jpg"') && mfBat.includes('"poster": "a_poster.jpg"'));

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * C · SIDECAR THẬT
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    console.log('C/D · ⊘ BỎ QUA — chưa có sidecar ffmpeg/ffprobe');
  } else {
    console.log('C · sidecar thật (lamToDuyetAnhBia với lệnh IPC giả lập đúng hợp đồng Rust)');
    const tam = mkdtempSync(join(tmpdir(), 'to-duyet-'));
    try {
      const ma = ['-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p'];
      const tao = (ten: string, dau: string[]) => {
        const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...dau, ...ma, join(tam, ten)]);
        if (r.status !== 0) throw new Error(`tạo ${ten}: ${r.stderr}`);
        return join(tam, ten);
      };
      const den1s = tao('den1s.mp4', [
        '-f', 'lavfi', '-i', 'color=c=black:size=1280x720:rate=30:duration=1',
        '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=9',
        '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]',
      ]);
      const toanden = tao('toanden.mp4', ['-f', 'lavfi', '-i', 'color=c=black:size=640x360:rate=30:duration=3']);
      const doc = tao('doc.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=4']);
      const ngan = tao('ngan.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=0.4']);

      const goi = goiThat as <T>(cmd: string, args: Record<string, unknown>) => Promise<T>;

      // ── den1s: bìa né giây đen, lưới lấy tâm khoảng ─────────────────────────────────────────
      const kq1 = await lamToDuyetAnhBia(goi, { taskId: 't1', outputPath: den1s, ghiDe: true });
      const p1 = duongFilePhu(den1s);
      check('den1s: không lỗi', !kq1.loi, JSON.stringify(kq1.loi));
      check('den1s: điểm vào (0 s) đo ra ĐEN 100 % và bị bỏ', kq1.daThu?.[0]?.giay === 0 && kq1.daThu?.[0]?.phanTramDen === 100, JSON.stringify(kq1.daThu));
      check('den1s: bìa là mốc +1 s (mốc sáng đầu tiên), không thử tiếp', kq1.giayAnhBia === 1 && kq1.daThu?.length === 2, JSON.stringify(kq1.daThu));
      const y1 = existsSync(p1.anhBia) ? yavg(p1.anhBia) : -1;
      check(`den1s: ảnh bìa YAVG > 20 (đặc tả) — đo ${y1.toFixed(1)}`, y1 > 20);
      const kb1 = existsSync(p1.anhBia) ? khoAnh(p1.anhBia) : { w: 0, h: 0 };
      check('den1s: bìa giữ khổ 1280×720 (cạnh ngắn 720 ≤ 1080, không phóng to)', kb1.w === 1280 && kb1.h === 720, `${kb1.w}×${kb1.h}`);
      const kl1 = existsSync(p1.toDuyet) ? khoAnh(p1.toDuyet) : { w: 0, h: 0 };
      const oCao = 180;
      check(
        'den1s: lưới đủ khổ 6 × 5 ô 320×180 + khe 4 (1948×924)',
        kl1.w === TO_DUYET_COT * TO_DUYET_O_RONG + (TO_DUYET_COT + 1) * TO_DUYET_KHE && kl1.h === TO_DUYET_HANG * oCao + (TO_DUYET_HANG + 1) * TO_DUYET_KHE,
        `${kl1.w}×${kl1.h}`,
      );
      const sang = existsSync(p1.toDuyet) ? sangTungO(p1.toDuyet, TO_DUYET_COT, TO_DUYET_HANG, TO_DUYET_O_RONG, oCao, TO_DUYET_KHE) : [];
      const soDen = sang.filter((s) => s < 20).length;
      const baDauDen = sang.slice(0, 3).every((s) => s < 20);
      check(
        `den1s: 30 ô CÓ HÌNH, đúng 3 ô đầu đen (tâm 0,17 · 0,5 · 0,83 s < 1 s), ô cuối sáng — đo ${soDen} ô đen`,
        sang.length === 30 && soDen === 3 && baDauDen && (sang[29] ?? 0) > 20,
        sang.map((s) => s.toFixed(0)).join(' '),
      );

      // ── toanden: KHÔNG giao bìa đen ─────────────────────────────────────────────────────────
      const kq2 = await lamToDuyetAnhBia(goi, { taskId: 't2', outputPath: toanden, ghiDe: true });
      const p2 = duongFilePhu(toanden);
      check('toanden: thử đủ 3 mốc, cả 3 đen', kq2.daThu?.length === 3 && kq2.daThu.every((m) => m.phanTramDen === 100), JSON.stringify(kq2.daThu));
      check('toanden: KHÔNG ghi ảnh bìa (khongCoBia) — không file nào trên đĩa', kq2.khongCoBia === true && !kq2.anhBia && !existsSync(p2.anhBia));
      check('toanden: tờ duyệt vẫn ghi (nó kể thật: toàn đen)', kq2.toDuyet !== undefined && existsSync(p2.toDuyet));

      // ── doc: dọc ────────────────────────────────────────────────────────────────────────────
      const kq3 = await lamToDuyetAnhBia(goi, { taskId: 't3', outputPath: doc, ghiDe: true });
      const p3 = duongFilePhu(doc);
      const kb3 = existsSync(p3.anhBia) ? khoAnh(p3.anhBia) : { w: 0, h: 0 };
      const kl3 = existsSync(p3.toDuyet) ? khoAnh(p3.toDuyet) : { w: 0, h: 0 };
      check('doc: bìa ở điểm vào (khung đầu đã sáng), 720×1280', kq3.giayAnhBia === 0 && kb3.w === 720 && kb3.h === 1280, `${kq3.giayAnhBia} ${kb3.w}×${kb3.h}`);
      check('doc: lưới ô dọc 320×568 ⇒ 1948×2864', kl3.w === 1948 && kl3.h === 5 * 568 + 6 * 4, `${kl3.w}×${kl3.h}`);

      // ── ngan: 0,4 s ─────────────────────────────────────────────────────────────────────────
      const kq4 = await lamToDuyetAnhBia(goi, { taskId: 't4', outputPath: ngan, ghiDe: true });
      check('ngan (0,4 s): bìa + lưới vẫn ra, không lỗi', !kq4.loi && kq4.anhBia !== undefined && kq4.toDuyet !== undefined, JSON.stringify(kq4));
      const kl4 = existsSync(duongFilePhu(ngan).toDuyet) ? khoAnh(duongFilePhu(ngan).toDuyet) : { w: 0, h: 0 };
      check('ngan: lưới đủ khổ 6 × 5 (khung nhân đôi, không ô trống)', kl4.w === 1948 && kl4.h === 924, `${kl4.w}×${kl4.h}`);

      // ── -n trên file có sẵn: lỗi được kể, file cũ không đổi ─────────────────────────────────
      const truoc = statSync(p1.toDuyet).mtimeMs;
      const kq5 = await lamToDuyetAnhBia(goi, { taskId: 't5', outputPath: den1s, ghiDe: false });
      check(
        'ghiDe=false + file có sẵn ⇒ hai lỗi «already exists» được kể, không nhận là đã ghi',
        (kq5.loi?.length ?? 0) === 2 && kq5.loi!.every((l) => /already exists/i.test(l)) && !kq5.toDuyet && !kq5.anhBia,
        JSON.stringify(kq5),
      );
      check('ghiDe=false: tờ duyệt cũ không bị đụng', statSync(p1.toDuyet).mtimeMs === truoc);

      // ── huỷ trước khi bắt đầu: không spawn gì ───────────────────────────────────────────────
      const huy = new AbortController();
      huy.abort();
      const truocHuy = SO_GOI.length;
      const kq6 = await lamToDuyetAnhBia(goi, { taskId: 't6', outputPath: den1s, ghiDe: true, signal: huy.signal });
      const lenhSauHuy = SO_GOI.slice(truocHuy).map((g) => g.cmd);
      check(
        'đã bấm STOP ⇒ chỉ đọc thời lượng, không một lượt ffmpeg nào, lỗi «Cancelled» được kể',
        lenhSauHuy.every((c) => c === 'probe_source') && (kq6.loi ?? []).some((l) => /cancel/i.test(l)),
        `${lenhSauHuy.join(',')} ${JSON.stringify(kq6.loi)}`,
      );

      /* ══════════════════════════════════════════════════════════════════════════════════════
       * D · ENGINE THẬT — runBulkExport → NativeEngine.run → worker → giao
       * ══════════════════════════════════════════════════════════════════════════════════════ */
      console.log('D · engine thật (runBulkExport, lô 2 clip), BẬT và TẮT');
      const { runBulkExport } = await import('../../src/cut/services/mediaExportService');
      const { engine } = await import('../../src/cut/engine');
      check('engine chọn là bản native (có __TAURI_INTERNALS__)', engine.capabilities.canCut === true);

      const segs = [
        { id: 'S1', startTime: 0, endTime: 4, isRetained: true, tag: 'Mo dau', product: '', notes: '', csvRow: 2 },
        { id: 'S2', startTime: 4, endTime: 10, isRetained: true, tag: 'Canh chinh', product: '', notes: '', csvRow: 3 },
      ] as unknown as import('../../src/cut/types').VideoSegment[];
      const source = { path: den1s, name: 'den1s.mp4', sizeBytes: statSync(den1s).size };

      const loLan = async (bat: boolean) => {
        const outDir = join(tam, bat ? 'ra-bat' : 'ra-tat');
        mkdirSync(outDir);
        const tu = SO_GOI.length;
        const chang = new Set<string>();
        const settings = {
          ...DEFAULT_RENDER_SETTINGS,
          outputDir: outDir,
          mode: 'copy' as const,
          concurrency: 2,
          chuanAmLuong: false,
          ...(bat ? { toDuyetAnhBia: true } : {}),
        };
        const summary = await runBulkExport({
          source,
          segments: segs,
          settings,
          probe: null,
          onProgress: (p) => {
            if (p.chang) chang.add(`${p.segmentId}:${p.chang}`);
          },
        });
        return { outDir, summary, goi: SO_GOI.slice(tu), chang };
      };

      const bat = await loLan(true);
      const tat = await loLan(false);
      const fileBat = readdirSync(bat.outDir).sort();
      const fileTat = readdirSync(tat.outDir).sort();
      console.log(`    BẬT: ${fileBat.join(' · ')}`);
      console.log(`    TẮT: ${fileTat.join(' · ')}`);
      check('BẬT: 2 clip xong', bat.summary.succeeded === 2, String(bat.summary.succeeded));
      const clipBat = fileBat.filter((f) => f.endsWith('.mp4'));
      check(
        'BẬT: mỗi clip có <gốc>_contact.jpg + <gốc>_poster.jpg cạnh nó',
        clipBat.length === 2 &&
          clipBat.every((c) => fileBat.includes(c.replace(/\.mp4$/, '_contact.jpg')) && fileBat.includes(c.replace(/\.mp4$/, '_poster.jpg'))),
        fileBat.join(','),
      );
      const mfJ = JSON.parse(readFileSync(join(bat.outDir, 'manifest.json'), 'utf8'));
      check(
        'BẬT: manifest.json ghi đúng tên hai file phụ của từng clip',
        mfJ.clips.length === 2 &&
          mfJ.clips.every(
            (c: { fileName: string; contactSheet?: string; poster?: string }) =>
              c.contactSheet === c.fileName.replace(/\.mp4$/, '_contact.jpg') && c.poster === c.fileName.replace(/\.mp4$/, '_poster.jpg'),
          ),
        JSON.stringify(mfJ.clips.map((c: { contactSheet?: string; poster?: string }) => [c.contactSheet, c.poster])),
      );
      check(
        'BẬT: clip mở đầu 1 s đen (S1) nhận bìa ở +1 s — không phải khung đen',
        bat.summary.outcomes.find((o) => o.taskId === 'S1')?.toDuyet?.giayAnhBia === 1,
        JSON.stringify(bat.summary.outcomes.find((o) => o.taskId === 'S1')?.toDuyet),
      );
      check('BẬT: hàng mang nhãn chặng «toDuyet» khi làm file phụ (cả hai clip)', bat.chang.has('S1:toDuyet') && bat.chang.has('S2:toDuyet'), [...bat.chang].join(','));
      check(
        'BẬT: băng-rôn đếm từ file THẬT — 2 tờ duyệt · 2 ảnh bìa · 0 thiếu',
        JSON.stringify(bat.summary.toDuyet) === JSON.stringify({ soToDuyet: 2, soAnhBia: 2, soKhongBia: 0, soLoi: 0 }),
        JSON.stringify(bat.summary.toDuyet),
      );
      const logBat = readFileSync(join(bat.outDir, 'RENDER_LOG.txt'), 'utf8');
      check('BẬT: nhật ký kể mốc bìa và vì sao (mốc 0 s đen 100 %)', /cover image: .*_poster\.jpg \(frame at 1\.00s; tried 0\.00s 100% black, 1\.00s 0% black\)/.test(logBat));

      // ĐỐI CHỨNG DƯƠNG của đặc tả: tắt ⇒ thư mục ra không rác.
      check(
        'TẮT: thư mục ra CHỈ có 2 clip + manifest.json + RENDER_LOG.txt (không file thêm)',
        fileTat.length === 4 && fileTat.filter((f) => f.endsWith('.mp4')).length === 2 && fileTat.includes('manifest.json') && fileTat.includes('RENDER_LOG.txt'),
        fileTat.join(','),
      );
      check('TẮT: không một lệnh do_am_luong / probe_source nào', !tat.goi.some((g) => g.cmd === 'do_am_luong' || g.cmd === 'probe_source'), tat.goi.map((g) => g.cmd).join(','));
      check('TẮT: không nhãn chặng toDuyet, summary không mang toDuyet', tat.chang.size === 0 && tat.summary.toDuyet === undefined);
      const mfTat = readFileSync(join(tat.outDir, 'manifest.json'), 'utf8');
      check('TẮT: manifest không có khoá contactSheet/poster', !mfTat.includes('contactSheet') && !mfTat.includes('"poster"'));
      const logTat = readFileSync(join(tat.outDir, 'RENDER_LOG.txt'), 'utf8');
      check('TẮT: nhật ký không có dòng Contact sheet / cover image', !/Contact sheet|contact sheet:|cover image:/.test(logTat));
      const argvCat = (g: GoiGhiLai[]) =>
        g
          .filter((x) => x.cmd === 'run_cut' && !String((x.args.args as string[]).at(-1)).endsWith('.jpg'))
          .map((x) => (x.args.args as string[]).join(' ').replaceAll(bat.outDir, '<RA>').replaceAll(tat.outDir, '<RA>'))
          .sort();
      const aBat = argvCat(bat.goi);
      const aTat = argvCat(tat.goi);
      check('IDENTITY: argv cắt clip của lô BẬT trùng TỪNG BYTE lô TẮT', aBat.length === 2 && JSON.stringify(aBat) === JSON.stringify(aTat));
    } finally {
      rmSync(tam, { recursive: true, force: true });
    }
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * E · DÂY DẪN
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('E · dây dẫn (soi mã nguồn)');
  const doc2 = (p: string) => readFileSync(join(SRC, p), 'utf8');
  const modal = doc2('cut/components/BulkRenderModal.tsx');
  check('công tắc «Contact sheet + cover image» chỉ khi canCut (bản web không có nút giả)', /\.\.\.\(canCut\s*\?\s*\[\s*\{\s*key: 'toduyet'/.test(modal));
  check('nhãn chặng toDuyet trên hàng đang chạy', modal.includes("entry?.chang === 'toDuyet'") && modal.includes("t('Making contact sheet')"));
  check('băng-rôn cuối lô nối toDuyetNote (cả nhánh xanh lẫn nhánh có clip hỏng)', (modal.match(/manifestNote \+\s*toDuyetNote \+/g) ?? []).length === 2);
  const native = doc2('cut/engine/native.ts');
  check('engine: MỘT cửa giao — không còn outcomes.push ngoài `giao`', (native.match(/outcomes\.push\(/g) ?? []).length === 1 && (native.match(/await giao\(task, outcome\)/g) ?? []).length === 3);
  check('engine: lượt lưới xếp hàng sau cổng exclusive', /hangDoi: exclusive/.test(native));
  const vi = doc2('lib/i18n.cut.ts');
  check('i18n: 7 khoá mới ở mảnh cut', ['Contact sheet + cover image', 'Making contact sheet', 'Contact sheets: {sheets} · cover images: {posters}.'].every((k) => vi.includes(`'${k}'`)));

  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:toduyet — ${passed} đạt, ${failed} trượt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
