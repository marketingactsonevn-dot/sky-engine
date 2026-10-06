/**
 * HAI KỊCH BẢN NGÂN SÁCH FAST CUT KHÔNG CẦN BẢN CÀI (HM-KT-11) — gắn vào bàn đo `do-muot.ts`:
 *
 *   npm run do:muot:cut -- --check                    (A–G như cũ, rồi H + I, chấm ngân sách ⇒ vượt thì thoát 1)
 *   npm run do:muot:cut -- --check --chi-ngansach     (chỉ H + I — vài giây, không dựng Timeline jsdom)
 *
 *   H · dựng argv 500 clip — `buildExportScript` (plan → task → `buildCutArgs` từng clip, CÙNG hàm thuần đường
 *       Render/script dùng). Hồi quy nó canh: ai đó làm việc dựng argv thành O(n²) hay chép cả dự án mỗi clip.
 *   I · cắt copy 4 s của một clip 4K — argv của `buildCutArgs` (chế độ copy) chạy bằng ffmpeg SIDECAR thật của app.
 *       Nguồn 4K dựng tại chỗ bằng ffmpeg dev (sidecar LGPL không có libx264 — cùng lẽ `verify-cut.ts`); thiếu
 *       ffmpeg dev hoặc sidecar ⇒ ⊘ MỘT PHẦN, không đỏ.
 *
 * Bảng ngân sách ở `scripts/tukiem/nganSach.mjs` (khoá `mayCut`) — một chỗ cho mọi bảng JS.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SIDECAR_FFMPEG = join(APP, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const SIDECAR_FFPROBE = join(APP, 'src-tauri/binaries/ffprobe-aarch64-apple-darwin');
const N_ARGV = 500;
const CLIP_SEC = 4;

const trungVi = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** H — `lan` lượt bấm giờ (sau 2 lượt nóng máy), trả trung vị ms + số task/argv để thấy nó đo đúng thứ. */
export async function doArgv500(lan = 5): Promise<{ msTrungVi: number; mau: number[]; task: number; dong: number; taiMa: number }> {
  const { buildExportScript } = await import('../../src/cut/services/mediaExportService');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const source = { path: '/tmp/nguon-4k.mp4', name: 'nguon-4k.mp4', sizeBytes: 1 };
  /* Cùng hình clip với phần B–F của `do-muot.ts`: track đặc, mỗi clip 4 s. Mỗi clip thứ ba đi PRECISE (tái mã hoá)
     để argv có cả nhánh bộ lọc lẫn nhánh copy — một bảng toàn copy đo thiếu một nửa hàm. */
  const segments = Array.from({ length: N_ARGV }, (_, i) => ({
    id: `seg-${i}`, tag: `Clip ${String(i + 1).padStart(3, '0')}`, product: '-',
    startTime: i * CLIP_SEC, endTime: i * CLIP_SEC + CLIP_SEC, timelineStart: i * CLIP_SEC,
    isRetained: true, color: '#4f46e5', overlayIds: [], musicIds: [],
    ...(i % 3 === 0 ? { cutMode: 'precise' } : {}),
  }));
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' };
  /* ĐỐI CHỨNG DƯƠNG: `SKY_NGANSACH_TRE_MS=<ms>` chèn một lượt chờ đồng bộ vào MỖI lượt dựng — dòng H phải ĐỎ
     (cùng tên biến với đối chứng của engine). Mặc định 0 = không chèn. */
  const tre = Number(process.env.SKY_NGANSACH_TRE_MS) || 0;
  const cho = (ms: number) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
  const mot = () => { cho(tre); return buildExportScript({ source, segments: segments as never, settings, flavour: 'sh' }); };
  let ra = mot();
  mot();
  const mau: number[] = [];
  for (let i = 0; i < lan; i += 1) {
    const t0 = performance.now();
    ra = mot();
    mau.push(performance.now() - t0);
  }
  return { msTrungVi: +trungVi(mau).toFixed(2), mau: mau.map((x) => +x.toFixed(1)), task: ra.plan.items.length,
    dong: ra.contents.split('\n').filter((l) => l.includes('ffmpeg')).length, taiMa: ra.plan.reencodeCount };
}

/** I — null khi thiếu công cụ (người gọi in ⊘ MỘT PHẦN). */
export async function doCatCopy4k(lan = 3): Promise<{ msTrungVi: number; mau: number[] } | { boQua: string }> {
  const dev = spawnSync('ffmpeg', ['-hide_banner', '-version'], { encoding: 'utf8' });
  if (dev.status !== 0) return { boQua: 'không có ffmpeg dev trên PATH để dựng nguồn 4K' };
  if (!existsSync(SIDECAR_FFMPEG) || !existsSync(SIDECAR_FFPROBE)) return { boQua: 'chưa có ffmpeg/ffprobe sidecar' };
  const { buildCutArgs, parseProbeOutput } = await import('../../src/cut/engine/ffmpegArgs');
  const san = mkdtempSync(join(tmpdir(), 'sky-ngansach-4k-'));
  try {
    const nguon = join(san, 'nguon-4k.mp4');
    // 12 s 3840×2160 30 fps, GOP 1 s + tiếng — dựng MỘT lần, không bấm giờ.
    execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=3840x2160:rate=30:duration=12',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-keyint_min', '30', '-sc_threshold', '0',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nguon], { stdio: 'ignore' });
    const probe = parseProbeOutput(execFileSync(SIDECAR_FFPROBE,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', nguon], { encoding: 'utf8' }));
    const mau: number[] = [];
    for (let i = 0; i < lan + 1; i += 1) {
      const args = buildCutArgs({ inputPath: nguon, outputPath: join(san, `ra-${i}.mp4`), start: 4, end: 8, mode: 'copy',
        settings: { encoder: 'auto', quality: 20, overwrite: true }, probe } as never);
      const t0 = performance.now();
      execFileSync(SIDECAR_FFMPEG, args, { stdio: 'ignore' });
      if (i > 0) mau.push(performance.now() - t0);        // lượt đầu nóng đĩa đệm — không bấm giờ
    }
    return { msTrungVi: +trungVi(mau).toFixed(1), mau: mau.map((x) => +x.toFixed(1)) };
  } finally {
    rmSync(san, { recursive: true, force: true });
  }
}

/** Chạy H + I, chấm theo bảng `mayCut`; trả số dòng vượt/thiếu (0 khi máy bận — dòng thời gian không chấm). */
export async function chamNganSachCut(): Promise<number> {
  // @ts-expect-error — module .mjs không khai kiểu; chỉ dùng bốn hàm thuần.
  const ns = await import('../tukiem/nganSach.mjs');
  const { ban, moTa } = ns.mayBan();
  console.log(`\n── NGÂN SÁCH FAST CUT (HM-KT-11) · ${moTa}${ban ? ' · MÁY BẬN' : ''}`);
  const h = await doArgv500();
  console.log(`  H argv ${h.task} clip (${h.taiMa} tái mã hoá): trung vị ${h.msTrungVi} ms · mẫu ${h.mau.join(', ')} · ${h.dong} dòng ffmpeg`);
  if (h.task !== N_ARGV || h.taiMa === 0) throw new Error(`H đo sai thứ: ${h.task} task, ${h.taiMa} tái mã hoá (cần ${N_ARGV}, > 0)`);
  const i = await doCatCopy4k();
  if ('boQua' in i) console.log(`⊘ BỎ QUA MỘT PHẦN — I cắt copy 4K: ${i.boQua}`);
  else console.log(`  I cắt copy 4K: trung vị ${i.msTrungVi} ms · mẫu ${i.mau.join(', ')}`);
  if (ban && process.env.SKY_NGANSACH_BO_KIEM_TAI !== '1') {
    console.log(`⊘ BỎ QUA MỘT PHẦN — máy bận (${moTa}): số in ra, KHÔNG chấm (SKY_NGANSACH_BO_KIEM_TAI=1 để ép)`);
    return 0;
  }
  const kq = { buoc: { H_argv500: { msTrungVi: h.msTrungVi }, ...('boQua' in i ? {} : { I_catCopy4k: { msTrungVi: i.msTrungVi } }) } };
  const dong = ns.danhGia(kq, 'mayCut').filter((d: { khoa: string; trangThai: string }) =>
    !('boQua' in i && d.khoa.startsWith('I_')));
  return ns.inBangNganSach(dong, 'mayCut');
}
