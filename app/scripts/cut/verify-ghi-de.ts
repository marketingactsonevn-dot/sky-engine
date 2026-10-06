/**
 * GATE «KHÔNG ĐÈ FILE CỦA NGƯỜI DÙNG» — ASTRA-AUD-001, mũi BỐN LỖI AUDIT 06/09/2026.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO GATE NÀY PHẢI CHẠY FFMPEG THẬT CHỨ KHÔNG CHỈ SO CHUỖI ARGV
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lỗi được audit ghi là «xuất nhóm gộp có thể ghi đè output cuối dù Overwrite existing files
 * đang OFF». Một gate chỉ so argv chứng minh được `-n` CÓ MẶT, nhưng không chứng minh được
 * điều Đại ca thật sự quan tâm: **byte của file cũ còn nguyên**. Hai chuyện ấy đã từng lệch
 * nhau đúng một lần trong repo này — `-n` trên FFmpeg 8.1.2 thoát 0 và app báo «đã xong» (xem
 * khối chú thích `overwrite` trong `buildCutArgs`). Nên ở đây: fixture có SHA-256 biết trước,
 * chạy đúng argv production, rồi băm lại.
 *
 * BA PHẦN:
 *   A · ARGV — `duToanNhomGop` / `argvNoiNhom` / `argvTronNhacDaCan`: chính sách overwrite phải
 *       xuống tới CẢ HAI lượt ghi file cuối, trong khi mảnh và file nối SÂN TẠM vẫn `-y` tuyệt
 *       đối (retry hạ bậc phải đè được mảnh cũ, nếu không concat nối mảnh cũ với mảnh mới).
 *   B · FFMPEG THẬT — nối thường (không nhạc) và lượt trộn cuối (có bed): OFF thì hash không
 *       đổi một bit, ON mới được thay.
 *   C · ĐỐI CHỨNG ĐỎ — dựng lại đúng argv của bản TRƯỚC KHI SỬA (`-y` chép cứng) và chạy nó
 *       lên chính fixture ấy. Nó PHẢI đè mất file. Không có phần C thì phần B chỉ chứng minh
 *       «ffmpeg không đè», chưa chứng minh «gate này bắt được lỗi cũ».
 *
 * MỌI FILE ĐỀU NẰM TRONG `mkdtemp` — gate này không mở, không đọc và không ghi một byte nào
 * trong thư mục xuất hay kho dữ liệu của Đại ca.
 *
 * Chạy: npm run check:cut:ghide   (tự nằm dưới check:tatca; cần sidecar ffmpeg)
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { buildConcatArgs, buildBedMixArgs } from '../../src/cut/engine/ffmpegArgs';
import { argvNoiNhom, argvTronNhacDaCan, duToanNhomGop } from '../../src/cut/engine/nhomGop';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import type { CutTask } from '../../src/cut/engine/types';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

/* Cửa «không có sidecar thì bỏ qua» nằm TRONG file, không nằm trong package.json: câu
   `if test -f …; then … fi` là cú pháp shell POSIX, cmd.exe của Windows không hiểu, và
   `check:windows` bắt đúng chỗ ấy (06/09). Cùng cách `verify-watermark.ts` đã làm từ trước. */
if (!existsSync(FFMPEG)) {
  console.log('bo qua check:cut:ghide: chua co sidecar ffmpeg trong src-tauri/binaries');
  process.exit(0);
}

let passed = 0;
const failures: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.log(`  ✗ ${ten}${chiTiet ? `\n      ${chiTiet}` : ''}`);
  }
}

const work = mkdtempSync(join(tmpdir(), 'sky-ghide-'));
const san = join(work, 'san');
const ra = join(work, 'ra');
mkdirSync(san);
mkdirSync(ra);

const sha = (p: string): string => createHash('sha256').update(readFileSync(p)).digest('hex');

/** Chạy ffmpeg và KHÔNG ném khi nó thoát ≠ 0 — phần B cần đọc cả stderr của lượt bị từ chối. */
async function ffmpeg(args: string[]): Promise<{ ma: number; err: string }> {
  try {
    const { stderr } = await run(FFMPEG, args, { maxBuffer: 32 * 1024 * 1024 });
    return { ma: 0, err: stderr ?? '' };
  } catch (e) {
    const x = e as { code?: number; stderr?: string };
    return { ma: typeof x.code === 'number' ? x.code : 1, err: x.stderr ?? '' };
  }
}

const settings = (overwrite: boolean): RenderSettings => ({
  ...DEFAULT_RENDER_SETTINGS,
  outputDir: ra,
  overwrite,
  chuanAmLuong: false,
  encoder: 'h264',
});

const task = (them: Partial<CutTask> = {}): CutTask => ({
  id: 'G',
  outputName: 'reel.mp4',
  start: 0,
  end: 4,
  mode: 'copy',
  pieces: [
    { start: 0, end: 2, mode: 'copy' },
    { start: 2, end: 4, mode: 'copy' },
  ],
  ...them,
});

const ke = (overwrite: boolean, them: Partial<CutTask> = {}) =>
  duToanNhomGop({
    task: task(them),
    sourcePath: join(san, 'src.mp4'),
    probe: null,
    settings: settings(overwrite),
    stageDir: san,
    outputPath: join(ra, 'reel.mp4'),
    sep: '/',
  });

async function main(): Promise<void> {
  /* ════════════════════════════════════════════════════════════════════════════════════════
     A · ARGV — chính sách xuống tới cả hai builder cuối, sân tạm vẫn `-y`
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── A · ARGV: chính sách overwrite của thư mục xuất');
  {
    const off = ke(false);
    const on = ke(true);

    check('kế hoạch mang theo `ghiDe` của settings', off.ghiDe === false && on.ghiDe === true, `${off.ghiDe}/${on.ghiDe}`);

    // Nhóm KHÔNG nhạc: concat ghi THẲNG ra thư mục xuất ⇒ phải theo công tắc.
    const noiOff = argvNoiNhom(off, join(san, 'list.txt'), join(ra, 'reel.mp4'));
    const noiOn = argvNoiNhom(on, join(san, 'list.txt'), join(ra, 'reel.mp4'));
    check('OFF · concat ra thư mục xuất dùng `-n`', noiOff[0] === '-n', noiOff.slice(0, 3).join(' '));
    check('ON · concat ra thư mục xuất dùng `-y`', noiOn[0] === '-y', noiOn.slice(0, 3).join(' '));
    check('concat vẫn ghi đúng đích cuối', noiOff[noiOff.length - 1] === join(ra, 'reel.mp4'));

    // Nhóm CÓ nhạc: concat ghi vào SÂN TẠM ⇒ luôn `-y` kể cả khi công tắc tắt.
    const bed = [{ path: join(san, 'bed.m4a'), sourceOffsetSec: 0, atSec: 0, lengthSec: 4, volume: 0.5, fadeInSec: 0, fadeOutSec: 0 }];
    const offNhac = ke(false, { bedMix: bed });
    const noiTam = argvNoiNhom(offNhac, join(san, 'list.txt'), join(ra, 'reel.mp4'));
    check('OFF · concat ra SÂN TẠM vẫn `-y` (retry hạ bậc phải đè được)', noiTam[0] === '-y', noiTam.slice(0, 3).join(' '));
    check('đích của lượt nối là file nối trung gian', noiTam[noiTam.length - 1] === offNhac.duongNoi, String(offNhac.duongNoi));

    // Lượt TRỘN CUỐI ghi ra file giao người dùng ⇒ theo công tắc, ở cả bản chưa cân và đã cân.
    check('OFF · lượt trộn cuối dùng `-n`', offNhac.argvTronNhac?.[0] === '-n', offNhac.argvTronNhac?.slice(0, 3).join(' ') ?? 'null');
    check(
      'ON · lượt trộn cuối dùng `-y`',
      ke(true, { bedMix: bed }).argvTronNhac?.[0] === '-y',
      ke(true, { bedMix: bed }).argvTronNhac?.slice(0, 3).join(' ') ?? 'null',
    );

    const offChuan = duToanNhomGop({
      task: task({ bedMix: bed }),
      sourcePath: join(san, 'src.mp4'),
      probe: null,
      settings: { ...settings(false), chuanAmLuong: true },
      stageDir: san,
      outputPath: join(ra, 'reel.mp4'),
      sep: '/',
    });
    const daCan = argvTronNhacDaCan(offChuan, { i: '-20.0', tp: '-1.5', lra: '7.0', thresh: '-30.0', offset: '0.0' });
    check('OFF · lượt GHI sau khi cân âm lượng vẫn `-n`', daCan[0] === '-n', daCan.slice(0, 3).join(' '));
    check('lượt ĐO không mang cờ ghi đè nào (ghi ra `-f null -`)', offChuan.argvDoAmLuong?.[0] === '-hide_banner', offChuan.argvDoAmLuong?.[0] ?? 'null');

    // Mảnh trong sân tạm KHÔNG được đổi theo công tắc — đây là hồi quy đắt nhất nếu làm sai.
    check('OFF · mọi mảnh trong sân tạm vẫn `-y`', off.manh.every((m) => m.args[0] === '-y'), off.manh.map((m) => m.args[0]).join(','));
  }

  if (!existsSync(FFMPEG)) {
    console.log('\n  ⚠ bỏ qua phần B/C: chưa có sidecar ffmpeg');
  } else {
    /* ══════════════════════════════════════════════════════════════════════════════════════
       B · FFMPEG THẬT — fixture có hash biết trước
       ══════════════════════════════════════════════════════════════════════════════════════ */
    console.log('\n─── B · FFmpeg thật: OFF giữ nguyên byte, ON mới được thay');

    // Hai mảnh 1 s cùng tham số codec ⇒ concat -c copy hợp lệ.
    for (const [i, mau] of ['red', 'blue'].entries()) {
      await ffmpeg([
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `color=c=${mau}:s=160x120:r=15:d=1`,
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=1',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
        join(san, `G-00${i}.mp4`),
      ]);
    }
    await ffmpeg([
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000:duration=4',
      '-c:a', 'aac', join(san, 'bed.m4a'),
    ]);
    const listPath = join(san, 'list.txt');
    writeFileSync(listPath, `file '${join(san, 'G-000.mp4')}'\nfile '${join(san, 'G-001.mp4')}'\n`);
    check('fixture mảnh + bed dựng được', existsSync(join(san, 'G-000.mp4')) && existsSync(join(san, 'bed.m4a')));

    /** Đặt lại file «bản cũ của Đại ca» với nội dung cố định ⇒ hash biết trước. */
    const NOI_DUNG_CU = Buffer.from('SKY-ENGINE-BAN-CU-KHONG-DUOC-DE-MAT\n'.repeat(64));
    const HASH_CU = createHash('sha256').update(NOI_DUNG_CU).digest('hex');
    const dat = (p: string): void => writeFileSync(p, NOI_DUNG_CU);

    // ── B1 · nối thường (nhóm không nhạc) ──────────────────────────────────────────────
    const dichNoi = join(ra, 'reel.mp4');
    dat(dichNoi);
    const r1 = await ffmpeg(argvNoiNhom(ke(false), listPath, dichNoi));
    check('OFF · nối thường: file cũ còn NGUYÊN BYTE', sha(dichNoi) === HASH_CU, `hash ${sha(dichNoi).slice(0, 16)}… ≠ ${HASH_CU.slice(0, 16)}…`);
    check('OFF · nối thường: ffmpeg nói rõ "already exists"', /already exists/i.test(r1.err), r1.err.trim().split('\n').slice(-1)[0] ?? '');

    const r2 = await ffmpeg(argvNoiNhom(ke(true), listPath, dichNoi));
    check('ON · nối thường: chạy trót lọt', r2.ma === 0, r2.err.trim().split('\n').slice(-1)[0] ?? '');
    check('ON · nối thường: file ĐÃ được thay', sha(dichNoi) !== HASH_CU && readFileSync(dichNoi).length > NOI_DUNG_CU.length);

    // ── B2 · lượt TRỘN CUỐI (nhóm có nhạc nền) ─────────────────────────────────────────
    const daNoi = join(san, 'G-noi.mp4');
    await ffmpeg(buildConcatArgs(listPath, daNoi, true));
    const dichTron = join(ra, 'reel-nhac.mp4');
    const ngo = {
      inputPath: daNoi,
      outputPath: dichTron,
      beds: [{ path: join(san, 'bed.m4a'), sourceOffsetSec: 0, atSec: 0, lengthSec: 2, volume: 0.5, fadeInSec: 0, fadeOutSec: 0 }],
    };
    dat(dichTron);
    const r3 = await ffmpeg(buildBedMixArgs({ ...ngo, ghiDe: false }));
    check('OFF · trộn nhạc cuối: file cũ còn NGUYÊN BYTE', sha(dichTron) === HASH_CU, `hash ${sha(dichTron).slice(0, 16)}…`);
    check('OFF · trộn nhạc cuối: ffmpeg nói rõ "already exists"', /already exists/i.test(r3.err), r3.err.trim().split('\n').slice(-1)[0] ?? '');

    const r4 = await ffmpeg(buildBedMixArgs({ ...ngo, ghiDe: true }));
    check('ON · trộn nhạc cuối: chạy trót lọt và file ĐÃ được thay', r4.ma === 0 && sha(dichTron) !== HASH_CU, r4.err.trim().split('\n').slice(-1)[0] ?? '');

    /* ══════════════════════════════════════════════════════════════════════════════════════
       C · ĐỐI CHỨNG ĐỎ — argv của bản TRƯỚC KHI SỬA phải đè mất file
       ══════════════════════════════════════════════════════════════════════════════════════ */
    console.log('\n─── C · Đối chứng đỏ: argv cũ (`-y` chép cứng) đè mất file thật');
    {
      const dichDo = join(ra, 'doi-chung.mp4');

      // Bản CŨ của `argvNoiNhom`: `buildConcatArgs(listPath, outputPath)` — không tham số thứ ba.
      dat(dichDo);
      await ffmpeg(buildConcatArgs(listPath, dichDo));
      check(
        'argv nối kiểu cũ ĐÈ MẤT file (⇒ phép B1 thật sự bắt được lỗi)',
        sha(dichDo) !== HASH_CU,
        'argv cũ không đè — phép B1 sẽ xanh giả, phải xem lại gate',
      );

      // Bản CŨ của lượt trộn cuối: `NgoTronCuoi` không có `ghiDe`.
      dat(dichDo);
      await ffmpeg(buildBedMixArgs({ ...ngo, outputPath: dichDo }));
      check(
        'argv trộn cuối kiểu cũ ĐÈ MẤT file (⇒ phép B2 thật sự bắt được lỗi)',
        sha(dichDo) !== HASH_CU,
        'argv cũ không đè — phép B2 sẽ xanh giả, phải xem lại gate',
      );
    }
  }

  console.log('');
  rmSync(work, { recursive: true, force: true });
  if (failures.length) {
    console.log(`✗ ${failures.length} PHÉP THẤT BẠI (trên ${passed + failures.length})`);
    failures.forEach((f) => console.log(`  - ${f}`));
    process.exit(1);
  }
  console.log(`✓ ${passed} phép thử — công tắc Overwrite có hiệu lực trên MỌI lượt ghi file cuối`);
}

main().catch((err) => {
  console.error('\n✗ Lỗi khi chạy gate:', (err as { stderr?: string })?.stderr || (err as Error)?.message || err);
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
});
