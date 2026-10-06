/**
 * CỔNG: DỊCH VỤ RECAP CHẠY TRỌN (HM-AI-06) — `services/recap.ts::dungRecap` từ đầu tới cuối, với
 * ffmpeg/ffprobe SIDECAR THẬT sau một Tauri giả (IPC chạy đúng lệnh Rust sẽ chạy: `run_cut` = spawn
 * sidecar với argv y nguyên, `probe_source` = ffprobe `probe_argv`, `stage_concat_list` = ghi danh sách…)
 * và một engine giả qua `fetch` (`/health` · `/anh-clip` · `/mat-khung`). Nửa thứ ba của `check:cut:recap`.
 *
 *   S1 · dựng trọn 6 ảnh (1 ảnh engine đọc không nổi): ảnh lỗi bị BỎ + tổng kết gọi tên, 5 ảnh còn lại xếp
 *        theo GIỜ CHỤP, master đúng tổng khung nằm trong thư mục engine trả, MỘT bước hoàn tác gỡ trọn; tiến
 *        độ đơn điệu, đi đủ năm bước theo thứ tự, không chạm 100 trước khi xong.
 *   S2 · dựng lại y hệt ⇒ DÙNG LẠI master (không một lượt `run_cut` nào), recap thứ hai nối sau recap đầu.
 *   S3 · huỷ giữa lúc dựng khe ⇒ «Cancelled», store không đổi, không thêm bước hoàn tác.
 *   S4 · engine không trả lời ⇒ MỘT câu lỗi cả máy, không `run_cut` nào.
 *
 * Chạy: npx tsx scripts/cut/verify-recap-dichvu.ts (nằm trong npm run check:cut:recap)
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
  console.log('⊘ BỎ QUA — chưa có sidecar ffmpeg/ffprobe');
  process.exit(0);
}

const TAM = mkdtempSync(join(tmpdir(), 'sky-recap-dv-'));
const SAN = join(TAM, 'san');
const CFG = join(TAM, 'cfg', 'anh-clip');
mkdirSync(CFG, { recursive: true });

/* ── Tauri giả: lệnh nào cũng CHẠY THẬT phần đĩa/ffmpeg của nó ── */
const lenh: string[] = [];
let engineSong = true;
let huySau: number | null = null;
let soRunCut = 0;
win.__TAURI_INTERNALS__ = {
  transformCallback: () => 0,
  unregisterCallback: () => {},
  convertFileSrc: (p: string) => `asset://localhost${p}`,
  invoke: async (cmd: string, a: Record<string, unknown> = {}) => {
    lenh.push(cmd);
    switch (cmd) {
      case 'service_url': return 'http://engine.gia';
      case 'stage_merge_dir': mkdirSync(SAN, { recursive: true }); return SAN;
      case 'stage_concat_list': {
        const ds = join(SAN, `concat-${lenh.length}.txt`);
        writeFileSync(ds, (a.paths as string[]).map((p) => `file '${p}'`).join('\n') + '\n');
        return ds;
      }
      case 'run_cut': {
        soRunCut += 1;
        const args = a.args as string[];
        await new Promise<void>((ok, loi) => {
          const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
          let err = '';
          p.stderr.on('data', (d) => { err += d; });
          p.on('close', (c) => (c === 0 ? ok() : loi(new Error(err.slice(-400)))));
        });
        return statSync(args[args.length - 1]).size;
      }
      case 'probe_source': {
        const r = spawnSync(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', a.path as string], { encoding: 'utf8' });
        if (r.status !== 0) throw new Error(r.stderr || 'probe failed');
        return r.stdout;
      }
      case 'source_ref_for_path': {
        const p = a.path as string;
        return existsSync(p) ? { path: p, name: basename(p), sizeBytes: statSync(p).size } : null;
      }
      default: return null;
    }
  },
};

/* ── Engine giả: ảnh vào đã là PNG đúng khổ ⇒ `/anh-clip` trả chính nó (kèm giờ chụp đặt tay) ── */
const GIO: Record<string, string | null> = {};
const goiEngine: string[] = [];
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = new URL(String(url));
  goiEngine.push(u.pathname);
  if (!engineSong) throw new TypeError('fetch failed');
  const tra = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (u.pathname === '/health') return tra(200, { ok: true, features: ['anhClip', 'matKhung', 'doNhip'] });
  const b = JSON.parse(String(init?.body ?? '{}')) as { path: string };
  if (u.pathname === '/anh-clip') {
    if (b.path.includes('hong')) return tra(400, { error: 'Không đọc được ảnh: hong.jpg' });
    return tra(200, { path: b.path, dir: CFG, width: 360, height: 640, reused: false, chup: GIO[b.path] ?? null });
  }
  if (u.pathname === '/mat-khung') return tra(200, { width: 180, height: 320, faces: [] });
  return tra(404, { error: 'không có route' });
}) as typeof fetch;

const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false, root: APP, logLevel: 'error', appType: 'custom',
  cacheDir: mkdtempSync(join(tmpdir(), 'sky-recap-dv-vite-')),
  server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
});
try {
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { dungRecap, NHAN_DUNG_RECAP } = await vite.ssrLoadModule('/src/cut/services/recap.ts');
  const { isDesktop } = await vite.ssrLoadModule('/src/cut/engine/index.ts');
  check('Tauri giả được nhận là bản cài (isDesktop)', isDesktop === true);

  // Sáu «ảnh» 9:16 mỗi tấm một mức xám; giờ chụp NGƯỢC thứ tự thả; ảnh «hong» engine từ chối.
  const anh: string[] = [];
  const gio = ['2026:06:03 15:00:05', '2026:06:03 15:00:04', null, '2026:06:03 15:00:02', '2026:06:03 15:00:01', '2026:06:03 15:00:03'];
  for (let i = 0; i < 6; i++) {
    const p = join(TAM, i === 2 ? 'hong.png' : `anh${i}.png`);
    const y = (40 + i * 30).toString(16).padStart(2, '0');
    spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x${y}${y}${y}:s=360x640`, '-frames:v', '1', p]);
    anh.push(p);
    GIO[p] = gio[i];
  }
  const nhip: number[] = [];
  for (let t = 0.3, k = 0; t < 20; k++) { nhip.push(t); t += 0.5 * (1 + 0.15 * Math.sin((2 * Math.PI * k) / 16)); }
  const phanTich = { bpm: 120, tinCay: 0.7, nhip, nhipManh: nhip.filter((_, i) => i % 4 === 0), thoiLuong: 20 };
  const nhac = { ten: 'bai.mp3', url: 'asset://bai', path: '/n/bai.mp3', phanTich };
  const khung = { width: 180, height: 320, fps: 30 };
  const yeuCau = (tienDo: Array<[number, string]>, daHuy = () => false) => ({
    anh, nhac, theo: 'gioChup' as const, nhipMoiAnh: 'tuDong' as const, khung, nen: 'den' as const, chuyenDong: 'xenKe' as const,
    taskId: `recap-${Date.now()}`, daHuy, onTaskId: () => {}, onTienDo: (p: number, b: string) => { tienDo.push([p, b]); },
  });
  useStore.setState({ sources: [], segments: [], musicTracks: [], overlays: [], undoStack: [], redoStack: [] });

  console.log('\n─── S1 · dựng trọn');
  {
    const tienDo: Array<[number, string]> = [];
    const kq = await dungRecap(yeuCau(tienDo));
    const s = useStore.getState();
    check('ok, 5 ảnh dùng (ảnh engine từ chối bị bỏ)', kq.ok && kq.soAnh === 5, JSON.stringify(kq).slice(0, 300));
    check('tổng kết gọi tên ảnh lỗi', kq.ok && kq.anhLoi.length === 1 && String(kq.anhLoi[0].params?.name) === 'hong.png');
    check('Ken Burns bật nhưng engine không thấy mặt ⇒ coMat 0 (neo giữa, vẫn dựng)', kq.ok && kq.coMat === 0);
    const tag = (s.segments as Array<{ tag: string }>).map((x) => x.tag.split(' · ')[1]);
    check('xếp theo GIỜ CHỤP: anh4 → anh3 → anh5 → anh1 → anh0', tag.join(',') === 'anh4.png,anh3.png,anh5.png,anh1.png,anh0.png', tag.join(','));
    const nguon = s.sources[0];
    check('một nguồn master trong thư mục engine trả (`<config>/anh-clip/recap-<khoá>.mp4`)', s.sources.length === 1
      && nguon.ref.path.startsWith(CFG + '/recap-') && existsSync(nguon.ref.path), nguon?.ref.path);
    const soKhung = Number(spawnSync(FFPROBE, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', nguon.ref.path], { encoding: 'utf8' }).stdout.trim());
    check(`master ${soKhung} khung = probe ${Math.round((nguon.probe?.durationSec ?? 0) * 30)} khung (dịch vụ đã soi độ dài)`, soKhung > 0 && soKhung === Math.round((nguon.probe?.durationSec ?? 0) * 30));
    check('url phát được (asset://) đã gắn vào nguồn', typeof nguon.url === 'string' && nguon.url.startsWith('asset://'));
    check('5 clip · một nhóm gộp · nhạc gắn · precise · Ken Burns mốc', s.segments.length === 5 && new Set(s.segments.map((x: { mergeGroupId?: string }) => x.mergeGroupId)).size === 1
      && s.segments.every((x: { musicIds?: string[]; cutMode?: string; bienDoi?: { muot?: boolean } }) => x.musicIds?.length === 1 && x.cutMode === 'precise' && x.bienDoi?.muot === true)
      && s.musicTracks.length === 1);
    check('lệnh IPC: 5 khe + 1 nối = 6 lượt run_cut, danh sách concat do «Rust» ghi', soRunCut === 6 && lenh.includes('stage_concat_list'), `${soRunCut}`);
    const buoc = [...new Set(tienDo.map((x) => x[1]))];
    check('tiến độ đi đủ năm bước theo thứ tự', buoc.join('>') === 'chuanHoa>dungKhe>noiMaster>doMat>haXuong', buoc.join('>'));
    check('tiến độ đơn điệu, không chạm 100 trước khi xong', tienDo.every((x, i) => i === 0 || x[0] >= tienDo[i - 1][0]) && tienDo.every((x) => x[0] < 100),
      tienDo.map((x) => x[0]).join(','));
    check('nhãn bước hoàn tác «Build recap»', s.historyLabel === NHAN_DUNG_RECAP);
    s.undo();
    const u = useStore.getState();
    check('⌘Z một lần ⇒ không còn nguồn/clip/nhạc', u.sources.length === 0 && u.segments.length === 0 && u.musicTracks.length === 0);
    u.redo();
  }

  console.log('\n─── S2 · dựng lại y hệt ⇒ dùng lại master');
  {
    const truoc = soRunCut;
    const kq = await dungRecap(yeuCau([]));
    const s = useStore.getState();
    check('không một lượt run_cut nào (master cùng khoá, đúng số khung)', kq.ok && soRunCut === truoc, `${soRunCut - truoc}`);
    const g = [...new Set(s.segments.map((x: { mergeGroupId?: string }) => x.mergeGroupId))];
    const cuoi1 = Math.max(...s.segments.filter((x: { mergeGroupId?: string }) => x.mergeGroupId === g[0]).map((x: { timelineStart: number; startTime: number; endTime: number }) => x.timelineStart + x.endTime - x.startTime));
    const dau2 = Math.min(...s.segments.filter((x: { mergeGroupId?: string }) => x.mergeGroupId === g[1]).map((x: { timelineStart: number }) => x.timelineStart));
    check('recap thứ hai là nhóm gộp thứ hai, nối sau đuôi recap đầu', g.length === 2 && Math.abs(dau2 - cuoi1) < 1e-9, `${dau2} vs ${cuoi1}`);
  }

  console.log('\n─── S3 · huỷ giữa chừng');
  {
    // Ép dựng lại khe: đổi nền ⇒ khoá master khác.
    const truocSeg = useStore.getState().segments.length;
    const truocUndo = useStore.getState().undoStack.length;
    const truocRun = soRunCut;
    huySau = truocRun + 2;
    const kq = await dungRecap({ ...yeuCau([], () => huySau !== null && soRunCut >= huySau), nen: 'mo' as const });
    huySau = null;
    const s = useStore.getState();
    check('«Cancelled» sau 2 khe', !kq.ok && kq.loi === 'Cancelled' && soRunCut - truocRun === 2, `${JSON.stringify(kq)} · ${soRunCut - truocRun}`);
    check('store không đổi, không thêm bước hoàn tác', s.segments.length === truocSeg && s.undoStack.length === truocUndo);
  }

  console.log('\n─── S4 · engine không trả lời');
  {
    engineSong = false;
    const truocRun = soRunCut;
    const kq = await dungRecap(yeuCau([]));
    engineSong = true;
    check('MỘT câu lỗi cả máy (engine không trả lời), không run_cut', !kq.ok && /engine is not answering/.test(kq.loi) && soRunCut === truocRun, JSON.stringify(kq));
  }
} finally {
  await vite.close();
  rmSync(TAM, { recursive: true, force: true });
}

console.log(`\n${hong.length === 0 ? '✓' : '✗'} dịch vụ recap chạy trọn: ${dem - hong.length}/${dem} phép`);
if (hong.length) {
  for (const h of hong) console.log(`   ✗ ${h}`);
  process.exitCode = 1;
}
