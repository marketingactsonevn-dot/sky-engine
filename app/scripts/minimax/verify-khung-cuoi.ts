/**
 * GATE «TIẾP CẢNH TỪ KHUNG CUỐI» — `npm run check:minimax:khungcuoi` (HM-AI-01).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * A · ARGV + FILE THẬT — khung trích ra có ĐÚNG là khung cuối không
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chạy CHÍNH hai mảng argv của `fixtures/khung_cuoi_argv.json` (mảng mà cargo test
 * `khungcuoi::tests::doi_so_khop_fixture` ghim vào hai hàm Rust — một nguồn) bằng ffmpeg ĐÓNG KÈM
 * (`src-tauri/binaries`, không mượn bản trên PATH — bài học `WS-MINIMAX.md` §6.5) trên:
 *   · bốn clip dựng cùng bộ mã với h3 (`libx264 -preset fast -crf 18`, 24 fps, yuv420p — đúng
 *     `h3_ffmpeg.c`): 16:9·121 khung có tiếng DÀI HƠN hình (h3 thật cũng thế), 9:16·49, 1:1·8
 *     (ngắn hơn 0,5 s lùi), 16:9·243 (10 s, trần độ dài);
 *   · MỌI video h3 thật tìm thấy ở thư mục xuất mặc định (`~/Movies/SKY Engine/MiniMax/H3_*.mp4`,
 *     tối đa 3; chỉ ĐỌC — đầu ra nằm ở thư mục tạm);
 *   · một bản MPEG-TS của clip 9:16 — ca đường chính ra RỖNG, để soi đường dự phòng.
 * Mốc so: khung N−1 lấy bằng `select=eq(n\,N-1)`, N đếm bằng `ffprobe -count_frames`. Đạt khi
 * PSNR ≥ ngưỡng fixture (50 dB).
 *
 * ĐỐI CHỨNG ĐỎ: argv Pixelle (`-sseof -0.15 … -frames:v 1`) chạy trên cùng các clip PHẢI TRƯỢT
 * ngưỡng ở MỌI clip — clip nào nó cũng qua thì clip ấy không phân biệt được «khung cuối» với
 * «một khung gần cuối», tức phép đo mù ở đó ⇒ đỏ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * B · HÀNH VI TS — `services/tiepCanh.ts` + `applyContinueFromLastFrame`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * jsdom + cửa IPC giả (khuôn `verify-ketcuc.ts`): đặt F2V + khung đầu = PNG, dựng lại tham số
 * lượt cũ bằng ĐÚNG `applyRunAgain`, giữ khung cuối đang đặt, KHÔNG BAO GIỜ gọi `minimax_generate`,
 * khoá khi đang sinh (kể cả lượt bắt đầu giữa lúc trích), hai cú bấm dồn chỉ một lượt trích, lỗi
 * không đụng store.
 *
 * C · Đếm tĩnh: lệnh đăng ký, cargo test ghim fixture có mặt, nút có mặt trên sân khấu.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

/** Dấu «bỏ qua một ca» của `scripts/hop-dong-bo-qua.mjs` — in đúng chữ hợp đồng (file .mjs ấy không
    có khai báo kiểu cho `tsc`; hợp đồng cho phép in thẳng dấu, như thân shell của package.json). */
const boQuaMotPhan = (lyDo: string) => console.log(`⊘ BỎ QUA MỘT PHẦN — ${lyDo}`);

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');
const FX = JSON.parse(doc('scripts', 'minimax', 'fixtures', 'khung_cuoi_argv.json')) as {
  chinh: string[];
  duPhong: string[];
  pixelleDoiChung: string[];
  luiGiay: number;
  nguongPsnrDb: number;
};

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   A · ARGV + FILE THẬT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const BIN = join(APP, 'src-tauri', 'binaries');
const FFMPEG = join(BIN, 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(BIN, 'ffprobe-aarch64-apple-darwin');

const dien = (mau: string[], video: string, ra: string, tu = '') =>
  mau.map((a) => a.replace('{video}', video).replace('{ra}', ra).replace('{tu}', tu));

function ff(args: string[]): { ok: boolean; err: string; ms: number } {
  const t0 = performance.now();
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  return { ok: r.status === 0, err: (r.stderr ?? '').trim(), ms: performance.now() - t0 };
}

function soKhung(video: string): number {
  const out = execFileSync(FFPROBE, [
    '-v', 'error', '-count_frames', '-select_streams', 'v:0',
    '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', video,
  ], { encoding: 'utf8' });
  return Number.parseInt(out.trim(), 10);
}

function thoiLuong(video: string): number {
  const out = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], {
    encoding: 'utf8',
  });
  const s = Number.parseFloat(out.trim());
  return Number.isFinite(s) ? s : 0;
}

function khungThu(video: string, n: number, ra: string): void {
  const r = ff(['-hide_banner', '-loglevel', 'error', '-y', '-i', video, '-vf', `select=eq(n\\,${n})`,
    '-fps_mode', 'passthrough', '-frames:v', '1', ra]);
  if (!r.ok || !existsSync(ra)) throw new Error(`không lấy được khung ${n} của ${video}: ${r.err}`);
}

/** PSNR trung bình giữa hai ảnh; `Infinity` = trùng từng điểm ảnh; `NaN` = không so được. */
function psnr(a: string, b: string): number {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /average:(inf|[\d.]+)/.exec(r.stderr ?? '');
  if (!m) return Number.NaN;
  return m[1] === 'inf' ? Number.POSITIVE_INFINITY : Number.parseFloat(m[1]);
}

const inDb = (x: number) => (x === Number.POSITIVE_INFINITY ? '∞' : Number.isNaN(x) ? 'không so được' : x.toFixed(1));

/** Chạy một mảng argv theo ĐÚNG lối Rust: ghi `.png.part`, có file thì đổi tên. `null` = rỗng/hỏng. */
function trich(mau: string[], video: string, ra: string, tu = ''): { png: string | null; ms: number; err: string } {
  const part = `${ra}.part`;
  rmSync(part, { force: true });
  const r = ff(dien(mau, video, part, tu));
  if (!r.ok || !existsSync(part)) return { png: null, ms: r.ms, err: r.err };
  renameSync(part, ra);
  return { png: ra, ms: r.ms, err: r.err };
}

function phanA(): void {
  console.log('\nA · argv của fixture trên file thật (ffmpeg đóng kèm)');
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    boQuaMotPhan('check:minimax:khungcuoi phần A — chưa có sidecar ffmpeg/ffprobe trong src-tauri/binaries.');
    return;
  }
  const san = mkdtempSync(join(tmpdir(), 'sky-khungcuoi-gate-'));
  try {
    const h3 = (w: number, h: number, n: number, tieng: number | null, ra: string) => {
      const a = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${w}x${h}:rate=24`];
      if (tieng !== null) a.push('-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${tieng}`);
      a.push('-frames:v', String(n), '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p');
      if (tieng !== null) a.push('-c:a', 'aac');
      a.push(ra);
      const r = ff(a);
      if (!r.ok) throw new Error(`không dựng được clip thử: ${r.err}`);
      return ra;
    };
    const clips: Array<{ ten: string; path: string }> = [
      { ten: 'tổng hợp 1344×768·121 khung, tiếng dài hơn hình', path: h3(1344, 768, 121, 5.3, join(san, 'a121.mp4')) },
      { ten: 'tổng hợp 768×1344·49 khung', path: h3(768, 1344, 49, null, join(san, 'b49.mp4')) },
      { ten: 'tổng hợp 960×960·8 khung (ngắn hơn 0,5 s lùi)', path: h3(960, 960, 8, null, join(san, 'c8.mp4')) },
      { ten: 'tổng hợp 1344×768·243 khung (10 s)', path: h3(1344, 768, 243, null, join(san, 'd243.mp4')) },
    ];
    const thuMucThat = join(homedir(), 'Movies', 'SKY Engine', 'MiniMax');
    const that = existsSync(thuMucThat)
      ? readdirSync(thuMucThat).filter((f) => /^H3_.*\.mp4$/.test(f)).sort().slice(0, 3)
      : [];
    for (const f of that) clips.push({ ten: `h3 THẬT ${f}`, path: join(thuMucThat, f) });
    if (that.length === 0) boQuaMotPhan('không có video h3 thật ở ~/Movies/SKY Engine/MiniMax — chỉ đo trên clip tổng hợp.');
    console.log(`  · ${clips.length} clip (${that.length} h3 thật) · ngưỡng ${FX.nguongPsnrDb} dB`);

    const thoiGian: number[] = [];
    clips.forEach((c, i) => {
      const n = soKhung(c.path);
      const ref = join(san, `ref-${i}.png`);
      khungThu(c.path, n - 1, ref);

      const chinh = trich(FX.chinh, c.path, join(san, `chinh-${i}.png`));
      const db = chinh.png === null ? Number.NaN : psnr(chinh.png, ref);
      thoiGian.push(chinh.ms);
      check(`[${c.ten}] đường chính ra ĐÚNG khung N−1 (N=${n})`, db >= FX.nguongPsnrDb,
        `${inDb(db)} dB · ${chinh.ms.toFixed(0)} ms${chinh.png === null ? ` · RỖNG ${chinh.err}` : ''}`);

      const tu = Math.max(thoiLuong(c.path) - FX.luiGiay, 0).toFixed(3);
      const dp = trich(FX.duPhong, c.path, join(san, `dp-${i}.png`), tu);
      const dbDp = dp.png === null ? Number.NaN : psnr(dp.png, ref);
      check(`[${c.ten}] đường dự phòng (-ss ${tu} SAU -i) cũng ra khung N−1`, dbDp >= FX.nguongPsnrDb, `${inDb(dbDp)} dB`);

      /* Argv Pixelle không có `-f image2` nên phải ghi thẳng ra đuôi `.png` (đúng như Pixelle làm). */
      const pixRa = join(san, `pix-${i}.png`);
      const rPix = ff(dien(FX.pixelleDoiChung, c.path, pixRa));
      const pix = { png: rPix.ok && existsSync(pixRa) ? pixRa : null };
      const dbPix = pix.png === null ? Number.NaN : psnr(pix.png, ref);
      let khungPix = '';
      if (pix.png !== null && c.ten.startsWith('h3 THẬT')) {
        for (let k = 1; k <= 6; k += 1) {
          const rk = join(san, `r${i}-${k}.png`);
          khungThu(c.path, n - k, rk);
          if (psnr(pix.png, rk) === Number.POSITIVE_INFINITY) {
            khungPix = ` · argv Pixelle lấy khung N−${k}`;
            break;
          }
        }
      }
      check(`[${c.ten}] ĐỐI CHỨNG ĐỎ: argv Pixelle TRƯỢT ngưỡng (phép đo không mù ở clip này)`,
        !(dbPix >= FX.nguongPsnrDb), `${inDb(dbPix)} dB${khungPix}`);
    });

    /* Ca ĐƯỜNG CHÍNH RỖNG — MPEG-TS có B-frame (đo 24/09: `-sseof` thoát 0 mà không ghi file). */
    const ts = join(san, 'e.ts');
    const rTs = ff(['-hide_banner', '-loglevel', 'error', '-y', '-i', clips[1].path, '-c', 'copy', '-f', 'mpegts', ts]);
    if (rTs.ok) {
      const refTs = join(san, 'ref-ts.png');
      khungThu(ts, soKhung(ts) - 1, refTs);
      const chinhTs = trich(FX.chinh, ts, join(san, 'chinh-ts.png'));
      const tuTs = Math.max(thoiLuong(ts) - FX.luiGiay, 0).toFixed(3);
      const dpTs = trich(FX.duPhong, ts, join(san, 'dp-ts.png'), tuTs);
      const dbTs = dpTs.png === null ? Number.NaN : psnr(dpTs.png, refTs);
      /* Đo kèm (không phải phép): `-ss` đặt TRƯỚC `-i` như đặc tả gợi ý — vì sao Rust đặt SAU. */
      const truoc = ff(['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-ss', tuTs, '-i', ts,
        '-f', 'image2', '-update', '1', '-c:v', 'png', join(san, 'ss-truoc.png')]);
      console.log(`  · MPEG-TS: đường chính ${chinhTs.png === null ? 'RỖNG' : 'có file'} · `
        + `-ss trước -i ${truoc.ok && existsSync(join(san, 'ss-truoc.png')) ? 'có file' : 'RỖNG'}`);
      check('[MPEG-TS] đường dự phòng cứu được ca đường chính rỗng', dbTs >= FX.nguongPsnrDb, `${inDb(dbTs)} dB`);
    } else {
      boQuaMotPhan(`không dựng được bản MPEG-TS: ${rTs.err}`);
    }
    const tb = thoiGian.reduce((a, b) => a + b, 0) / Math.max(thoiGian.length, 1);
    console.log(`  · thời gian đường chính: trung bình ${tb.toFixed(0)} ms, lâu nhất ${Math.max(...thoiGian).toFixed(0)} ms`);
  } finally {
    rmSync(san, { recursive: true, force: true });
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   B · HÀNH VI TS
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const g = globalThis as unknown as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
g.localStorage = dom.window.localStorage;
if (typeof (g.crypto as { randomUUID?: unknown } | undefined)?.randomUUID !== 'function') {
  g.crypto = { randomUUID: () => `id-${Math.random().toString(36).slice(2)}` };
}
const goiLenh: Array<{ cmd: string; arg: Record<string, unknown> }> = [];
const kichBan: Record<string, (arg: Record<string, unknown>) => Promise<unknown>> = {};
const win = dom.window as unknown as Record<string, unknown>;
win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
win.__TAURI_INTERNALS__ = {
  transformCallback: (cb: unknown) => cb,
  invoke: async (cmd: string, arg: Record<string, unknown>) => {
    goiLenh.push({ cmd, arg });
    const f = kichBan[cmd];
    return f ? f(arg) : null;
  },
};

async function phanB(): Promise<void> {
  console.log('\nB · «tiếp cảnh» phía TS');
  const { useStore } = await import('../../src/minimax/store/useStore');
  const { applyRunAgain, durationForFrames } = await import('../../src/minimax/services/reuseRun');
  const { tiepCanh } = await import('../../src/minimax/services/tiepCanh');
  const S = () => useStore.getState();

  const PNG = '/private/var/tmp/sky-h3-khungcuoi/khungcuoi-H3_canh-1.png';
  const item = {
    id: 'lich-su-1',
    createdAt: '2026-09-24T01:00:00.000Z',
    mode: 't2v' as const,
    prompt: 'cô dâu bước ra ban công, nắng chiều',
    outputPath: '/Users/demo/Movies/SKY Engine/MiniMax/H3_canh-1.mp4',
    width: 768,
    height: 1344,
    frames: 121,
    fps: 24 as const,
    seed: '424242',
    preset: 'balanced' as const,
    memoryMode: 'lowMemory' as const,
    references: [],
  };
  const veMacDinh = () => {
    useStore.setState({ genStatus: 'idle' });
    S().setModeTab('t2v');
    S().setPrompt('');
    S().setSeed('');
    S().setPreset('draft');
    S().setMemoryMode('fast');
    S().setAspect('16:9');
    S().setDurationSec(10);
  };
  let giu: ((v: unknown) => void) | null = null;
  kichBan.minimax_extract_last_frame = () => new Promise((r) => {
    giu = r;
  });
  const tha = (v: unknown) => {
    const f = giu as ((x: unknown) => void) | null;
    giu = null;
    f?.(v);
  };
  const nhip = () => new Promise((r) => setTimeout(r, 0));

  /* Mốc: `applyRunAgain` trên store sạch — «tiếp cảnh» phải ra ĐÚNG các trường ấy (một hàm khôi phục). */
  veMacDinh();
  applyRunAgain(item);
  const mau = { prompt: S().prompt, seed: S().seed, preset: S().preset, memoryMode: S().memoryMode, aspect: S().aspect, durationSec: S().durationSec };
  check('IDENTITY: applyRunAgain vẫn dựng lại prompt · seed · chất lượng · bộ nhớ · khổ · độ dài như cũ',
    mau.prompt === item.prompt && mau.seed === '424242' && mau.preset === 'balanced' && mau.memoryMode === 'lowMemory'
      && mau.aspect === '9:16' && mau.durationSec === durationForFrames(item.frames) && S().mode === 't2v' && S().firstFramePath === null,
    JSON.stringify(mau));

  // 1 · Đang sinh ⇒ từ chối, không gọi Rust, store không đổi.
  veMacDinh();
  useStore.setState({ genStatus: 'generating' });
  goiLenh.length = 0;
  const kq1 = await tiepCanh(item);
  check('đang sinh ⇒ BUSY, không gọi Rust, không đổi đầu vào',
    !kq1.ok && kq1.code === 'BUSY' && goiLenh.length === 0 && S().modeTab === 't2v' && S().prompt === '');

  // 2 · Rảnh, đang ở T2V ⇒ F2V + khung đầu = PNG + đúng các trường của applyRunAgain; không tự sinh.
  veMacDinh();
  goiLenh.length = 0;
  const hua2 = tiepCanh(item);
  const kqDon = await tiepCanh(item); // cú bấm thứ hai dồn tới khi lượt đầu còn đang trích
  await nhip();
  tha(PNG);
  const kq2 = await hua2;
  const trich = goiLenh.filter((l) => l.cmd === 'minimax_extract_last_frame');
  check('hai cú bấm dồn ⇒ MỘT lượt trích, cú thứ hai BUSY', trich.length === 1 && !kqDon.ok && kqDon.code === 'BUSY');
  check('Rust nhận ĐÚNG đường video của bản ghi', trich[0]?.arg.path === item.outputPath, JSON.stringify(trich[0]?.arg));
  check('xong ⇒ tab F2V (mode i2v), khung đầu = PNG khung cuối, không khung cuối, không tham chiếu',
    kq2.ok && S().modeTab === 'f2v' && S().mode === 'i2v' && S().firstFramePath === PNG
      && S().lastFramePath === null && S().references.length === 0,
    JSON.stringify({ tab: S().modeTab, first: S().firstFramePath }));
  check('…và tham số lượt cũ trùng ĐÚNG bản applyRunAgain (một hàm khôi phục)',
    S().prompt === mau.prompt && S().seed === mau.seed && S().preset === mau.preset
      && S().memoryMode === mau.memoryMode && S().aspect === mau.aspect && S().durationSec === mau.durationSec);
  check('App KHÔNG tự bấm sinh (không một minimax_generate nào)', !goiLenh.some((l) => l.cmd === 'minimax_generate')
    && S().genStatus === 'idle');

  // 3 · Đang ở F2V có ảnh neo khung cuối ⇒ giữ ảnh neo.
  veMacDinh();
  S().setModeTab('f2v');
  S().setFirstFrame('/anh/cu.jpg');
  S().setLastFrame('/anh/neo-co-dau.jpg');
  const hua3 = tiepCanh({ ...item, mode: 'i2v' });
  await nhip();
  tha(PNG);
  await hua3;
  check('F2V đang có khung cuối (ảnh neo) ⇒ GIỮ ảnh neo, chỉ thay khung đầu',
    S().firstFramePath === PNG && S().lastFramePath === '/anh/neo-co-dau.jpg' && S().wantEndFrame);

  // 4 · Lỗi trích ⇒ mã về tay người gọi, store không đổi.
  veMacDinh();
  kichBan.minimax_extract_last_frame = () => Promise.reject({ code: 'EXTRACT_FAILED', detail: 'x' });
  const kq4 = await tiepCanh(item);
  check('trích hỏng ⇒ {ok:false, EXTRACT_FAILED}, đầu vào nguyên vẹn',
    !kq4.ok && kq4.code === 'EXTRACT_FAILED' && S().modeTab === 't2v' && S().firstFramePath === null && S().prompt === '');

  // 5 · Một lượt sinh bắt đầu GIỮA lúc trích ⇒ không thay đầu vào dưới chân lượt ấy.
  veMacDinh();
  kichBan.minimax_extract_last_frame = () => new Promise((r) => {
    giu = r;
  });
  const hua5 = tiepCanh(item);
  await nhip();
  useStore.setState({ genStatus: 'generating' });
  tha(PNG);
  const kq5 = await hua5;
  check('lượt sinh bắt đầu giữa lúc trích ⇒ BUSY, đầu vào nguyên vẹn',
    !kq5.ok && kq5.code === 'BUSY' && S().firstFramePath === null && S().modeTab === 't2v');
  useStore.setState({ genStatus: 'idle' });

  // 6 · (26/09, nháp theo tab) Đứng ở T2V nhưng NHÁP F2V còn ảnh neo khung cuối ⇒ tiếp cảnh
  //     trả nháp ấy về và GIỮ ảnh neo — bản cũ mất nó vì rời F2V là xoá.
  veMacDinh();
  S().setModeTab('f2v');
  S().setFirstFrame('/anh/cu.jpg');
  S().setLastFrame('/anh/neo-co-dau.jpg');
  S().setModeTab('t2v');
  kichBan.minimax_extract_last_frame = () => Promise.resolve(PNG);
  const kq6 = await tiepCanh(item);
  check('từ T2V, nháp F2V có ảnh neo ⇒ GIỮ ảnh neo, khung đầu = PNG, không tham chiếu',
    kq6.ok && S().modeTab === 'f2v' && S().firstFramePath === PNG
      && S().lastFramePath === '/anh/neo-co-dau.jpg' && S().wantEndFrame && S().references.length === 0,
    JSON.stringify({ first: S().firstFramePath, last: S().lastFramePath }));
  S().setWantEndFrame(false);
  S().setModeTab('t2v');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   C · ĐẾM TĨNH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function phanC(): void {
  console.log('\nC · đếm tĩnh');
  const rs = doc('src-tauri', 'src', 'minimax', 'khungcuoi.rs');
  check('cargo test ghim argv Rust vào fixture có mặt (một nguồn cho «đo được» và «app chạy»)',
    /fn doi_so_khop_fixture/.test(rs) && rs.includes('scripts/minimax/fixtures/khung_cuoi_argv.json'));
  check('Rust chạy qua cut::spawn_and_track, không spawn trần',
    /crate::cut::spawn_and_track\(/.test(rs) && !/Command::new|lenh::lenh\(&ffmpeg\)[\s\S]{0,200}\.spawn\(\)/.test(rs.split('#[cfg(test)]')[0]));
  check('lệnh đăng ký trong generate_handler!',
    doc('src-tauri', 'src', 'lib.rs').includes('minimax::khungcuoi::minimax_extract_last_frame'));
  const pp = doc('src', 'minimax', 'components', 'PreviewPanel.tsx');
  check('sân khấu đã xong có hai nút phụ (Mở trong Fast Cut · Tiếp cảnh), không nút primary mới',
    pp.includes('data-minimax-open-fastcut') && pp.includes('data-minimax-continue-scene')
      && (pp.match(/variant="primary"/g) ?? []).length === 0);
  const svc = doc('src', 'minimax', 'services', 'tiepCanh.ts') + doc('src', 'minimax', 'services', 'reuseRun.ts');
  check('dịch vụ tiếp cảnh không chạm đường sinh (startGenerate / host.generate)',
    !/startGenerate|host\.generate\(/.test(svc));
}

async function main(): Promise<void> {
  console.log('═══ check:minimax:khungcuoi — HM-AI-01 «tiếp cảnh» từ khung cuối');
  phanA();
  await phanB();
  phanC();
  console.log('');
  if (hong.length > 0) {
    console.error(`✗ ĐỎ: ${hong.length}/${dem} phép hỏng`);
    process.exit(1);
  }
  console.log(`✓ XANH: ${dem} phép — khung cuối trích ra trùng khung N−1, đối chứng Pixelle trượt, tiếp cảnh không tự sinh.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
