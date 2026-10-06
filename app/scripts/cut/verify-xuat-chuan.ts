/**
 * CỔNG ĐƯỜNG XUẤT ĐẠT CHUẨN NHÀ NGHỀ (mũi G, 12/09) — hai luật mà FILE RA phải mang, và cả hai
 * chỉ chứng minh được bằng cách GHI FILE THẬT rồi ĐỌC LẠI TỪ NGOÀI. Không một phép nào ở đây tin
 * vào argv, và không một phép nào tin vào `exit 0`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHẦN A — HEVC VÀO HỌ MP4 PHẢI MANG `-tag:v hvc1`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Muxer mp4 của FFmpeg ghi tag mặc định `hev1`. AVFoundation — lớp mà QuickTime, Finder, Quick
 * Look, Ảnh, Safari VÀ thẻ `<video>` của WKWebView (khung xem trước của chính app này) đều đi
 * qua — KHÔNG mở nổi `hev1`. `ffprobe` đọc file ấy không một lời kêu ca, nên MỘT BẢNG SỐ KHÔNG
 * ĐỦ: phép thử phải là phép thử HÀNH VI, hỏi đúng cái lớp sẽ từ chối.
 *
 * Bàn đo hành vi ở đây là `AVAssetImageGenerator` (Swift, dựng một lần vào thư mục tạm) — đúng
 * lớp mà Quick Look dùng để vẽ ảnh thu nhỏ. `qlmanage` đã bị thử và BỊ LOẠI: trên máy này nó
 * TREO vô hạn trên file `hev1` thay vì trả lời, tức một bàn đo không bao giờ kết luận.
 *
 * ĐỐI CHỨNG ĐỎ (bắt buộc, §7): cùng file ấy dựng lại với cờ `-tag:v` BỊ GỠ phải bị AVFoundation
 * TỪ CHỐI. Không có đối chứng này thì «mở được» có thể chỉ là «máy này mở được mọi thứ».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHẦN B — MỌI MẢNH CỦA MỘT NHÓM GỘP PHẢI CÙNG KHỔ MẪU TIẾNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `mustPrecise` chỉ nói về BỘ NÉN. Mảnh có hiệu ứng tiếng đi qua `aformat` ⇒ 48 kHz stereo;
 * mảnh trơn cùng nhóm đi `-map 0:a:0?` ⇒ giữ khổ mẫu máy quay. `concat -c copy` nối hai thứ ấy
 * và THOÁT 0, không một chữ cảnh báo, rồi giao một file mà tiếng chạy nhanh 8,8 % từ mối nối.
 *
 * ĐỐI CHỨNG ĐỎ: cùng bộ mảnh ấy dựng lại với `normaliseForConcat` BỊ GỠ (đúng mã của hôm qua)
 * phải cho lệch ≥ 0,4 s. Nếu nhánh phá hoại cũng xanh thì bàn đo mù.
 *
 * NGHIỆM THU KHÔNG ĐƯỢC NHÍCH: nhóm ĐỒNG NHẤT (mọi mảnh cùng hạng) và clip lẻ phải cho argv
 * TRÙNG TỪNG BYTE với đường không chuẩn hoá — cổng so từng phần tử.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHẦN C — HỘP CHỨA «GIỐNG NGUỒN» KHÔNG ĐƯỢC GIẾT CẢ LÔ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `outputExtension` lấy đuôi của NGUỒN, nhưng khi clip nén lại thì codec ra do `encodeArgs`
 * chọn chứ không do nguồn. Bảng `duoiRaKhiNenLai` là vật duy nhất biết cặp nào sống được — và
 * cổng này kiểm nó bằng cách CHẠY THẬT cả hai chiều: cặp bảng nói «sống» phải thoát 0, cặp bảng
 * nói «chết» phải thoát ≠ 0. Một bảng chép tay đúng-theo-trí-nhớ sẽ đỏ ở đây.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHẦN E — BỐ CỤC KÊNH (TAY-A3, 26/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nguồn 5.1 nén lại giữ 6 kênh ở 512k (đối chứng đỏ: argv 3.4 192k đo ra ≤ 220 kbps), hạ stereo chỉ khi
 * lô bật `haStereo`, copy không chạm tiếng, ô 14 đổi khi bật; bảng bố cục chạy thật từng hàng.
 *
 * Chạy: npm run check:cut:xuatchuan   (cần sidecar ffmpeg/ffprobe; phần hành vi cần `swiftc`)
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import {
  bitrateAacTheoKenh,
  BITRATE_AAC_THEO_KENH,
  buildBedMixArgs,
  buildConcatArgs,
  buildCutArgs,
  buildNgheThuArgs,
  duoiRaKhiNenLai,
  khoTiengCuaManh,
  parseProbeOutput,
  KHO_MAU_TIENG_CHUNG,
} from '../../src/cut/engine/ffmpegArgs';
import { buildProbeArgs } from './ffprobe-gate';
import { duToanNhomGop } from '../../src/cut/engine/nhomGop';
import type { CutRequest, HwEncoder } from '../../src/cut/engine/ffmpegArgs';
import type { CutTask } from '../../src/cut/engine/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import { batchDigestOf } from '../../src/cut/core/fingerprint';
import { explainCutFailure } from '../../src/cut/services/mediaExportService';

const run = promisify(execFile);

const APP = resolve(process.cwd());
const FFMPEG = process.env.CUT_FFMPEG
  ? resolve(process.env.CUT_FFMPEG)
  : join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = process.env.CUT_FFPROBE
  ? resolve(process.env.CUT_FFPROBE)
  : join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

const work = mkdtempSync(join(tmpdir(), 'xuat-chuan-'));
const stageDir = join(work, 'stage');
mkdirSync(stageDir);

let soPhep = 0;
const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
};

const ffmpeg = (args: string[]) => run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
const ffprobe = (args: string[]) => run(FFPROBE, args, { maxBuffer: 64 * 1024 * 1024 });

/** Một trường của một luồng, đọc từ NGOÀI bằng ffprobe — không đọc lại argv. */
async function truong(file: string, luong: 'v' | 'a', ten: string): Promise<string> {
  const { stdout } = await ffprobe([
    '-v', 'error', '-select_streams', `${luong}:0`,
    '-show_entries', `stream=${ten}`, '-of', 'default=nw=1:nk=1', file,
  ]);
  return stdout.trim();
}

const CAI_DAT: RenderSettings & { encoder: RenderSettings['encoder'] } = {
  encoder: 'h264', quality: 20, overwrite: true,
} as RenderSettings;

function yeuCau(pheDuyet: Partial<CutRequest> & Pick<CutRequest, 'inputPath' | 'outputPath'>): CutRequest {
  return {
    start: 0, end: 2, mode: 'precise',
    settings: { encoder: 'h264', quality: 20, overwrite: true },
    probe: null, hwEncoder: null,
    ...pheDuyet,
  } as CutRequest;
}

async function main() {
  console.log('CỔNG ĐƯỜNG XUẤT ĐẠT CHUẨN — HEVC/hvc1 · khổ mẫu tiếng của nhóm gộp\n');

  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    console.log('bỏ qua: chưa có sidecar ffmpeg/ffprobe');
    return;
  }

  /* ── Nguồn thử: NHỎ và 44 100 Hz, đúng khổ mẫu máy quay hay gặp ─────────────────────────── */
  const SRC = join(work, 'nguon.mp4');
  await ffmpeg([
    '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30:duration=8',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=8',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-shortest', SRC,
  ]);
  const probe = parseProbeOutput((await ffprobe(buildProbeArgs(SRC))).stdout);
  check('nguồn thử đọc được và đúng 44 100 Hz', (await truong(SRC, 'a', 'sample_rate')) === '44100');

  /* ════════════════════════════════════════════════════════════════════════════════════════
     PHẦN A — HEVC PHẢI MANG hvc1
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nA. HEVC vào họ mp4 phải mang -tag:v hvc1');

  const argvCua = (enc: RenderSettings['encoder'], duoi: string, hw: HwEncoder | null) =>
    buildCutArgs(yeuCau({
      inputPath: SRC, outputPath: join(work, `a-${enc}-${hw ?? 'sw'}${duoi}`),
      settings: { encoder: enc, quality: 20, overwrite: true }, probe, hwEncoder: hw,
    }));

  const coTag = (args: string[]) => {
    const i = args.indexOf('-tag:v');
    return i >= 0 && args[i + 1] === 'hvc1';
  };

  check('hevc + .mp4 (phần mềm) ⇒ argv mang -tag:v hvc1', coTag(argvCua('hevc', '.mp4', null)));
  check('hevc + .mp4 (chip) ⇒ argv mang -tag:v hvc1', coTag(argvCua('hevc', '.mp4', 'hevc_videotoolbox')));
  check('hevc + .mov ⇒ argv mang -tag:v hvc1', coTag(argvCua('hevc', '.mov', null)));
  check('hevc + .mkv ⇒ KHÔNG tag (Matroska không có ô tag kiểu mp4)',
    !argvCua('hevc', '.mkv', null).includes('-tag:v'));
  check('h264 + .mp4 ⇒ KHÔNG một byte nào nhích', !argvCua('h264', '.mp4', null).includes('-tag:v'));
  check('h264 chip + .mp4 ⇒ KHÔNG một byte nào nhích',
    !argvCua('h264', '.mp4', 'h264_videotoolbox').includes('-tag:v'));
  check('prores + .mov ⇒ KHÔNG tag (ProRes có tag riêng đã đúng)',
    !argvCua('prores', '.mov', null).includes('-tag:v'));

  /* ── FILE THẬT, đọc lại từ ngoài ───────────────────────────────────────────────────────── */
  const hevcMp4 = join(work, 'hevc-app.mp4');
  const argsHevc = buildCutArgs(yeuCau({
    inputPath: SRC, outputPath: hevcMp4, start: 0, end: 2,
    settings: { encoder: 'hevc', quality: 20, overwrite: true }, probe, hwEncoder: 'hevc_videotoolbox',
  }));
  await ffmpeg(argsHevc);
  check('file HEVC do app dựng mang codec_tag_string=hvc1',
    (await truong(hevcMp4, 'v', 'codec_tag_string')) === 'hvc1',
    await truong(hevcMp4, 'v', 'codec_tag_string'));

  /* ĐỐI CHỨNG ĐỎ — cùng argv, GỠ cờ đi, phải ra `hev1`. */
  const hevcXau = join(work, 'hevc-khong-tag.mp4');
  const argsXau = argsHevc
    .map((a, i) => (a === '-tag:v' || argsHevc[i - 1] === '-tag:v' ? null : a))
    .filter((a): a is string => a !== null)
    .map((a) => (a === hevcMp4 ? hevcXau : a));
  await ffmpeg(argsXau);
  check('ĐỐI CHỨNG ĐỎ: gỡ cờ ⇒ file ra mang hev1 (bàn đo không mù)',
    (await truong(hevcXau, 'v', 'codec_tag_string')) === 'hev1',
    await truong(hevcXau, 'v', 'codec_tag_string'));

  /* ── Tag phải SỐNG SÓT qua concat -c copy (nhóm gộp HEVC) ──────────────────────────────── */
  const hevcMp4b = join(work, 'hevc-app-b.mp4');
  await ffmpeg(buildCutArgs(yeuCau({
    inputPath: SRC, outputPath: hevcMp4b, start: 2, end: 4,
    settings: { encoder: 'hevc', quality: 20, overwrite: true }, probe, hwEncoder: 'hevc_videotoolbox',
  })));
  const dsHevc = join(work, 'ds-hevc.txt');
  writeFileSync(dsHevc, [hevcMp4, hevcMp4b].map((p) => `file '${p}'`).join('\n') + '\n');
  const noiHevc = join(work, 'hevc-noi.mp4');
  await ffmpeg(buildConcatArgs(dsHevc, noiHevc, true));
  check('tag hvc1 sống sót qua concat -c copy của nhóm gộp',
    (await truong(noiHevc, 'v', 'codec_tag_string')) === 'hvc1',
    await truong(noiHevc, 'v', 'codec_tag_string'));

  /* ── PHÉP THỬ HÀNH VI: AVFoundation có mở được không ───────────────────────────────────── */
  const doAv = await dungBanDoAvFoundation();
  if (!doAv) {
    console.log('  · bỏ qua phép thử hành vi AVFoundation: máy này không có `swiftc`');
  } else {
    const tot = await doAv(hevcMp4);
    const xau = await doAv(hevcXau);
    check('AVFoundation (lớp QuickTime · Finder · WKWebView) MỞ ĐƯỢC file của app', tot.startsWith('OK'), tot);
    check('ĐỐI CHỨNG ĐỎ: AVFoundation TỪ CHỐI đúng file ấy khi thiếu tag', xau.startsWith('FAIL'), xau);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     PHẦN B — KHỔ MẪU TIẾNG CHUNG CỦA MỘT NHÓM GỘP
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nB. Mọi mảnh của một nhóm gộp phải cùng khổ mẫu tiếng');

  /* B1 — PHÂN LOẠI THUẦN phải khớp với FILE RA THẬT, từng hình dạng mảnh một. */
  const hinhDang: Array<{ ten: string; addIns: CutRequest['addIns'] }> = [
    { ten: 'trơn', addIns: null },
    { ten: 'khử ồn', addIns: { khuOn: 'vua' } as CutRequest['addIns'] },
    { ten: 'fade tiếng', addIns: { fadeInSec: 0.5 } as CutRequest['addIns'] },
    { ten: 'âm lượng', addIns: { volume: 0.5 } as CutRequest['addIns'] },
    { ten: 'tắt tiếng', addIns: { muteSource: true } as CutRequest['addIns'] },
  ];
  for (const hd of hinhDang) {
    const out = join(work, `b-${hd.ten.replace(/\s/g, '-')}.mp4`);
    await ffmpeg(buildCutArgs(yeuCau({
      inputPath: SRC, outputPath: out, start: 0, end: 2, addIns: hd.addIns, probe,
    })));
    const hang = khoTiengCuaManh(hd.addIns, true);
    const sr = await truong(out, 'a', 'sample_rate');
    const mong = hang === 'khong' ? '' : hang === 'chuan' ? String(KHO_MAU_TIENG_CHUNG.sampleRate) : '44100';
    check(`phân loại «${hang}» của mảnh ${hd.ten} khớp FILE RA (${mong || 'không luồng tiếng'})`,
      sr === mong, `ffprobe đọc ra "${sr}"`);
  }

  /* B2 — NHÓM HỖN HỢP một nguồn: chạy ĐÚNG kế hoạch của `duToanNhomGop` rồi đo file nối. */
  const lechCuaNhom = async (
    ten: string,
    manhAddIns: Array<CutRequest['addIns']>,
    gonormalise: boolean,
  ): Promise<{ lech: number; ma: number; canh: string }> => {
    const sanRieng = join(stageDir, ten);
    mkdirSync(sanRieng, { recursive: true });
    const task: CutTask = {
      id: ten, outputName: `${ten}.mp4`, start: 0, end: 6, mode: 'precise',
      pieces: manhAddIns.map((addIns, i) => ({ start: i * 2, end: i * 2 + 2, mode: 'precise' as const, addIns })),
    } as CutTask;
    const outputPath = join(work, `${ten}.mp4`);
    const keHoach = duToanNhomGop({
      task, sourcePath: SRC, probe, settings: CAI_DAT, stageDir: sanRieng, outputPath, hwEncoder: null,
    });
    for (const manh of keHoach.manh) {
      /* Nhánh --phachoi: dựng lại ĐÚNG mảnh ấy nhưng GỠ `normaliseForConcat`, tức mã của hôm
         qua. Cùng một builder, cùng một nguồn — chỉ khác một trường. */
      const args = gonormalise
        ? manh.args
        : buildCutArgs(yeuCau({
            inputPath: SRC, outputPath: manh.outputPath,
            start: (manh.index) * 2, end: manh.index * 2 + 2,
            addIns: manhAddIns[manh.index], probe,
            settings: { encoder: 'h264', quality: 20, overwrite: true },
          }));
      await ffmpeg(args);
    }
    const ds = join(sanRieng, keHoach.tenFileDanhSach);
    writeFileSync(ds, keHoach.duongManh.map((p) => `file '${p}'`).join('\n') + '\n');
    const cargs = buildConcatArgs(ds, outputPath, true);
    const ket = await ffmpeg(cargs)
      .then((x) => ({ ma: 0, canh: String(x.stderr) }))
      .catch((e: { code?: number; stderr?: string }) => ({ ma: e.code ?? -1, canh: String(e.stderr) }));
    const dv = Number(await truong(outputPath, 'v', 'duration'));
    const da = Number(await truong(outputPath, 'a', 'duration'));
    return { lech: Math.abs(dv - da), ma: ket.ma, canh: ket.canh };
  };

  const MOT_KHUNG = 1 / 30;
  const honHop: Array<CutRequest['addIns']> = [{ khuOn: 'vua' } as CutRequest['addIns'], null, null];

  const xau2 = await lechCuaNhom('phachoi', honHop, false);
  check('ĐỐI CHỨNG ĐỎ: nhóm hỗn hợp KHÔNG chuẩn hoá ⇒ lệch ≥ 0,4 s mà vẫn THOÁT 0',
    xau2.lech >= 0.4 && xau2.ma === 0, `lệch ${xau2.lech.toFixed(3)}s, mã thoát ${xau2.ma}`);

  const tot2 = await lechCuaNhom('honhop', honHop, true);
  check(`nhóm hỗn hợp qua duToanNhomGop ⇒ lệch ≤ 1 khung (${MOT_KHUNG.toFixed(3)}s)`,
    tot2.lech <= MOT_KHUNG, `lệch ${tot2.lech.toFixed(3)}s`);
  console.log(`     · ĐỘ LỚN: phá hoại ${xau2.lech.toFixed(3)}s → đã sửa ${tot2.lech.toFixed(3)}s`);

  const tatTieng = await lechCuaNhom('tattieng',
    [{ muteSource: true } as CutRequest['addIns'], null, null], true);
  check('nhóm lệch vì TẮT TIẾNG một mảnh ⇒ lệch ≤ 1 khung',
    tatTieng.lech <= MOT_KHUNG, `lệch ${tatTieng.lech.toFixed(3)}s`);

  /* B3 — NGHIỆM THU «KHÔNG NHÍCH MỘT BYTE» cho nhóm ĐỒNG NHẤT và clip lẻ. */
  const argvNhom = (manhAddIns: Array<CutRequest['addIns']>) => {
    const task: CutTask = {
      id: 'dongnhat', outputName: 'dongnhat.mp4', start: 0, end: 6, mode: 'precise',
      pieces: manhAddIns.map((addIns, i) => ({ start: i * 2, end: i * 2 + 2, mode: 'precise' as const, addIns })),
    } as CutTask;
    return duToanNhomGop({
      task, sourcePath: SRC, probe, settings: CAI_DAT,
      stageDir: join(stageDir, 'khodo'), outputPath: join(work, 'khodo.mp4'), hwEncoder: null,
    }).manh.map((m) => m.args);
  };

  const doiChieuByte = (ten: string, a: string[][], b: string[][]) => {
    const khac = a.flatMap((args, i) =>
      args.length !== b[i].length || args.some((v, j) => v !== b[i][j])
        ? [`mảnh ${i}: ${args.filter((v, j) => v !== b[i]?.[j]).join(' ')}`]
        : [],
    );
    check(ten, khac.length === 0, khac.join(' | '));
  };

  const troiTron = argvNhom([null, null, null]);
  const mongTron = [0, 1, 2].map((i) =>
    buildCutArgs(yeuCau({
      inputPath: SRC, outputPath: troiTron[i][troiTron[i].length - 1],
      start: i * 2, end: i * 2 + 2, addIns: null, probe,
      settings: { encoder: 'h264', quality: 20, overwrite: true },
    })),
  );
  doiChieuByte('nhóm ĐỒNG NHẤT (mọi mảnh trơn) ⇒ argv trùng từng byte với đường cũ', troiTron, mongTron);

  const troiHieuUng = argvNhom([
    { khuOn: 'vua' } as CutRequest['addIns'],
    { khuOn: 'vua' } as CutRequest['addIns'],
    { khuOn: 'vua' } as CutRequest['addIns'],
  ]);
  const mongHieuUng = [0, 1, 2].map((i) =>
    buildCutArgs(yeuCau({
      inputPath: SRC, outputPath: troiHieuUng[i][troiHieuUng[i].length - 1],
      start: i * 2, end: i * 2 + 2, addIns: { khuOn: 'vua' } as CutRequest['addIns'], probe,
      settings: { encoder: 'h264', quality: 20, overwrite: true },
    })),
  );
  doiChieuByte('nhóm ĐỒNG NHẤT (mọi mảnh khử ồn) ⇒ argv trùng từng byte với đường cũ',
    troiHieuUng, mongHieuUng);

  /* ════════════════════════════════════════════════════════════════════════════════════════
     PHẦN C — HỘP CHỨA «GIỐNG NGUỒN» KHÔNG ĐƯỢC GIẾT CẢ LÔ
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nC. Bộ nén nào chui vừa hộp chứa nào');

  /* C1 — BẢNG THUẦN phải nói đúng cái mà FFmpeg THẬT làm, cả hai chiều. */
  const caContainer: Array<{ enc: RenderSettings['encoder']; duoi: string; song: boolean }> = [
    { enc: 'h264', duoi: 'mp4', song: true },
    { enc: 'h264', duoi: 'mts', song: true },
    { enc: 'h264', duoi: 'wmv', song: true },
    { enc: 'h264', duoi: 'mxf', song: false },
    { enc: 'h264', duoi: 'webm', song: false },
    { enc: 'hevc', duoi: 'mov', song: true },
    { enc: 'hevc', duoi: 'm4v', song: false },
    { enc: 'prores', duoi: 'mov', song: true },
    { enc: 'prores', duoi: 'mp4', song: false },
  ];
  for (const ca of caContainer) {
    const out = join(work, `c-${ca.enc}.${ca.duoi}`);
    const args = buildCutArgs(yeuCau({
      inputPath: SRC, outputPath: out, start: 0, end: 1, probe,
      settings: { encoder: ca.enc, quality: 20, overwrite: true },
    }));
    const ma = await ffmpeg(args).then(() => 0).catch((e: { code?: number }) => e.code ?? -1);
    const byte = existsSync(out) ? statSync(out).size : 0;
    const thuc = ma === 0 && byte > 1000;
    check(`ffmpeg THẬT: ${ca.enc} ra .${ca.duoi} ⇒ ${ca.song ? 'chở được' : 'CHẾT'}`,
      thuc === ca.song, `mã thoát ${ma}, ${byte} byte`);
    const bang = duoiRaKhiNenLai(ca.enc, `.${ca.duoi}`);
    check(`bảng thuần nói đúng về ${ca.enc} + .${ca.duoi}`,
      (bang.duoi === `.${ca.duoi}`) === ca.song,
      `bảng trả "${bang.duoi}" trong khi ffmpeg ${thuc ? 'chở được' : 'chết'}`);
  }

  /* C2 — ĐUÔI HẠ VỀ đâu, và ĐỐI CHỨNG DƯƠNG là đuôi ấy chạy được. */
  check('nguồn .mxf + nén lại ⇒ hạ về .mp4', duoiRaKhiNenLai('h264', '.mxf').duoi === '.mp4');
  check('nguồn .webm + nén lại ⇒ hạ về .mp4', duoiRaKhiNenLai('h264', '.webm').duoi === '.mp4');
  check('ProRes + mọi đuôi mp4 ⇒ hạ về .mov', duoiRaKhiNenLai('prores', '.mp4').duoi === '.mov');
  check('nguồn .mts + nén lại ⇒ GIỮ .mts (không hạ bừa về mp4)',
    duoiRaKhiNenLai('h264', '.mts').duoi === '.mts' && !duoiRaKhiNenLai('h264', '.mts').doi);

  /* C3 — ĐỐI CHỨNG ĐỎ: đuôi mà bảng vừa hạ ĐÚNG LÀ đuôi giết cả lô trên mã hôm qua. */
  const nanNhan = join(work, 'nannhan.mxf');
  const maXau = await ffmpeg(buildCutArgs(yeuCau({
    inputPath: SRC, outputPath: nanNhan, start: 0, end: 1, probe,
    settings: { encoder: 'h264', quality: 20, overwrite: true },
  }))).then(() => 0).catch((e: { code?: number }) => e.code ?? -1);
  const cuu = join(work, 'nannhan.mp4');
  const maTot = await ffmpeg(buildCutArgs(yeuCau({
    inputPath: SRC, outputPath: cuu, start: 0, end: 1, probe,
    settings: { encoder: 'h264', quality: 20, overwrite: true },
  }))).then(() => 0).catch((e: { code?: number }) => e.code ?? -1);
  check('ĐỐI CHỨNG ĐỎ: đúng argv ấy ra .mxf GIẾT lô (≠ 0), ra .mp4 thì sống',
    maXau !== 0 && maTot === 0, `mxf=${maXau}, mp4=${maTot}`);

  /* ════════════════════════════════════════════════════════════════════════════════════════
     PHẦN D — BA CỬA GHI TIẾNG GIAO KHÁCH PHẢI NÓI CÙNG MỘT CON SỐ
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nD. Ba cửa ghi tiếng giao khách nói cùng một con số');

  const capTieng = (args: string[]): string => {
    const i = args.lastIndexOf('-c:a');
    const j = args.lastIndexOf('-b:a');
    return i < 0 || j < 0 ? '(không có)' : `${args[i + 1]}/${args[j + 1]}`;
  };
  const cuaClip = capTieng(buildCutArgs(yeuCau({
    inputPath: SRC, outputPath: join(work, 'd.mp4'), probe,
  })));
  const cuaNgheThu = capTieng(buildNgheThuArgs({
    inputPath: SRC, outputPath: join(work, 'd-nghe.m4a'), start: 0, lengthSec: 2, fx: undefined,
  }));
  const cuaTronBed = capTieng(buildBedMixArgs({
    inputPath: SRC, outputPath: join(work, 'd-bed.mp4'),
    beds: [{ path: SRC, startSec: 0, lengthSec: 2 }] as never,
  }));
  check(`clip · nghe thử · trộn bed cùng một cặp codec/bitrate (${cuaClip})`,
    cuaClip === cuaNgheThu && cuaClip === cuaTronBed,
    `clip=${cuaClip} nghethu=${cuaNgheThu} tronbed=${cuaTronBed}`);
  check('và cặp ấy vẫn đúng 192k — gộp ba bản chép KHÔNG được đổi một byte argv',
    cuaClip === 'aac/192k', cuaClip);

  /* ════════════════════════════════════════════════════════════════════════════════════════
     PHẦN E — BỐ CỤC KÊNH (TAY-A3): giữ bố cục, 5.1 ⇒ 512k, hạ stereo chỉ khi lô bật, copy không chạm
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nE. Bố cục kênh của tiếng giao khách (TAY-A3)');

  /* Tiếng ỒN mỗi kênh (không sine): AAC chỉ tiêu hết bitrate khi có gì để mã, nên bit_rate đọc lại mới
     phân biệt được 512k với 192k. Nguồn mang AAC 384k — con số thứ ba, để «copy giữ nguyên» không thể
     trùng nhầm với bất kỳ số nào đường nén lại ghi. */
  const nguonKenh = async (bocuc: string, n: number, file: string, maTieng: string[]) => {
    const kenh = Array.from({ length: n }, (_, i) => `random(${i})*0.4-0.2`).join('|');
    await ffmpeg([
      '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=30:duration=4',
      '-f', 'lavfi', '-i', `aevalsrc='${kenh}':c=${bocuc}:s=48000:d=4`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', ...maTieng, '-shortest', file,
    ]);
    return parseProbeOutput((await ffprobe(buildProbeArgs(file))).stdout);
  };
  const SRC51 = join(work, 'nguon51.mp4');
  const p51 = await nguonKenh('5.1', 6, SRC51, ['-c:a', 'aac', '-b:a', '384k']);
  const kbps = async (f: string) => Math.round(Number(await truong(f, 'a', 'bit_rate')) / 1000);
  const doDai = async (f: string) => Number(await truong(f, 'a', 'duration'));
  check(`nguồn 5.1 đọc được: ${p51?.audio?.channels} kênh · ${await kbps(SRC51)} kbps`, p51?.audio?.channels === 6);

  const cat51 = (ten: string, them: Partial<CutRequest> = {}) =>
    buildCutArgs(yeuCau({ inputPath: SRC51, outputPath: join(work, ten), probe: p51, start: 0.5, end: 2.5, ...them }));
  const argv51 = cat51('e1.mp4');
  check(`E1 argv 5.1 nén lại: tiếng ${capTieng(argv51)} (bảng: ${bitrateAacTheoKenh(6)}k), không -ac`,
    capTieng(argv51) === 'aac/512k' && !argv51.includes('-ac'), argv51.join(' '));
  await ffmpeg(argv51);
  const e1 = join(work, 'e1.mp4');
  check(`E1 file ra: ${await truong(e1, 'a', 'channels')} kênh · ${await truong(e1, 'a', 'channel_layout')} · ${await kbps(e1)} kbps · ${(await doDai(e1)).toFixed(3)} s`,
    (await truong(e1, 'a', 'channels')) === '6' && (await truong(e1, 'a', 'channel_layout')) === '5.1' &&
      (await kbps(e1)) >= 450 && Math.abs((await doDai(e1)) - 2) <= 0.05);
  /* ĐỐI CHỨNG ĐỎ: đúng argv ấy với con số CŨ (192k — mã 3.4) ⇒ bàn đo phải thấy ≤ 220 kbps. */
  const argvCu = argv51.map((a) => (a === '512k' ? '192k' : a)).map((a) => (a === e1 ? join(work, 'e1-cu.mp4') : a));
  await ffmpeg(argvCu);
  const cu = await kbps(join(work, 'e1-cu.mp4'));
  check(`ĐỐI CHỨNG ĐỎ: argv 3.4 (192k) trên cùng nguồn ⇒ ${cu} kbps ≈ ${Math.round(cu / 6)} kbps/kênh — bàn đo phân biệt được`, cu <= 220);

  const argvHa = cat51('e3.mp4', { settings: { encoder: 'h264', quality: 20, overwrite: true, haStereo: true } });
  await ffmpeg(argvHa);
  const e3 = join(work, 'e3.mp4');
  check(`E3 lô bật hạ stereo: argv ${capTieng(argvHa)} -ac 2 ⇒ ${await truong(e3, 'a', 'channels')} kênh · ${await truong(e3, 'a', 'channel_layout')} · ${(await doDai(e3)).toFixed(3)} s`,
    argvHa.join(' ').includes('-ac 2') && (await truong(e3, 'a', 'channel_layout')) === 'stereo' && Math.abs((await doDai(e3)) - 2) <= 0.05);

  const argvCopy = cat51('e4.mp4', { mode: 'copy', settings: { encoder: 'h264', quality: 20, overwrite: true, haStereo: true } });
  await ffmpeg(argvCopy);
  const e4 = join(work, 'e4.mp4');
  check(`E4 copy + hạ stereo: tiếng KHÔNG chạm (argv không -c:a/-ac) ⇒ ${await truong(e4, 'a', 'channels')} kênh · ${await kbps(e4)} kbps (nguồn ${await kbps(SRC51)})`,
    !argvCopy.includes('-c:a') && !argvCopy.includes('-ac') && (await truong(e4, 'a', 'channels')) === '6' &&
      Math.abs((await kbps(e4)) - (await kbps(SRC51))) <= 40);

  /* CHỮ KÝ RENDER: con dấu lô (ô 14) đổi khi bật hạ stereo, y nguyên khi vắng. */
  const o14 = (s: Partial<RenderSettings>) => batchDigestOf({ ...DEFAULT_RENDER_SETTINGS, ...s } as RenderSettings);
  check('E5 ô 14: bật hạ stereo ⇒ con dấu lô đổi; vắng ⇒ không mang khoá haStereo',
    o14({ haStereo: true }) !== o14({}) && !o14({}).includes('haStereo'));

  /* E6 BẢNG BỐ CỤC: nguồn PCM mỗi bố cục ⇒ file ra giữ số kênh + nhãn, argv mang đúng kbps của bảng.
     `5.1(side)` là đối chứng của cột «nhãn đọc unknown»: số kênh giữ, nhãn mất — bảng nói đúng thế. */
  for (const [bocuc, n, nhan] of [['mono', 1, 'mono'], ['2.1', 3, '2.1'], ['quad', 4, 'quad'], ['5.0', 5, '5.0'],
    ['7.1', 8, '7.1'], ['5.1(side)', 6, 'unknown']] as const) {
    const src = join(work, `bc-${n}-${bocuc.replace(/\W/g, '')}.mov`);
    const p = await nguonKenh(bocuc, n, src, ['-c:a', 'pcm_s16le']);
    const ra = src.replace('.mov', '-ra.mp4');
    const argv = buildCutArgs(yeuCau({ inputPath: src, outputPath: ra, probe: p, start: 0.5, end: 2.5 }));
    await ffmpeg(argv);
    check(`E6 ${bocuc}: argv ${capTieng(argv)} ⇒ ${await truong(ra, 'a', 'channels')} kênh · nhãn ${await truong(ra, 'a', 'channel_layout')}`,
      capTieng(argv) === `aac/${bitrateAacTheoKenh(n)}k` && (await truong(ra, 'a', 'channels')) === String(n) &&
        (await truong(ra, 'a', 'channel_layout')) === nhan);
  }

  /* E7 NGOÀI BẢNG: 5.1.2 (kênh trần) — AAC từ chối ⇒ clip ĐỎ có lời chỉ lối ra (không hạ lén); bật hạ stereo ⇒ sống. */
  {
    const src = join(work, 'bc-512.mov');
    const p = await nguonKenh('5.1.2', 8, src, ['-c:a', 'pcm_s16le']);
    const ra = join(work, 'bc-512-ra.mp4');
    let loi = '';
    try { await ffmpeg(buildCutArgs(yeuCau({ inputPath: src, outputPath: ra, probe: p, start: 0.5, end: 2.5 }))); }
    catch (e) { loi = String((e as { stderr?: string }).stderr ?? e); }
    const loiRo = explainCutFailure(loi, { fileName: 'bc-512-ra.mp4', outputDir: work } as never);
    check('E7 5.1.2 giữ bố cục ⇒ ffmpeg TỪ CHỐI, lời giải thích chỉ «Downmix surround sound to stereo»',
      /unsupported channel layout/i.test(loi) && loiRo.includes('Downmix surround sound to stereo'), loi.slice(0, 200));
    await ffmpeg(buildCutArgs(yeuCau({ inputPath: src, outputPath: ra, probe: p, start: 0.5, end: 2.5,
      settings: { encoder: 'h264', quality: 20, overwrite: true, haStereo: true } })));
    check(`E7 cùng nguồn + hạ stereo ⇒ sống: ${await truong(ra, 'a', 'channels')} kênh · ${await truong(ra, 'a', 'channel_layout')}`,
      (await truong(ra, 'a', 'channel_layout')) === 'stereo');
  }

  /* E8 > 8 KÊNH (fix2): máy thu hiện trường 10/16 kênh, bố cục «unknown» — AAC của sidecar TỪ CHỐI như kênh trần ⇒ clip
     ĐỎ có lời chỉ «Downmix surround sound to stereo» (không có file nào ra theo số kbps xin); bật hạ stereo ⇒ sống. */
  for (const n of [10, 16]) {
    const src = join(work, `bc-${n}c.mov`);
    const p = await nguonKenh(`${n}c`, n, src, ['-c:a', 'pcm_s16le']);
    const ra = join(work, `bc-${n}c-ra.mp4`);
    const argv = buildCutArgs(yeuCau({ inputPath: src, outputPath: ra, probe: p, start: 0.5, end: 2.5 }));
    let loi = '';
    try { await ffmpeg(argv); } catch (e) { loi = String((e as { stderr?: string }).stderr ?? e); }
    const loiRo = explainCutFailure(loi, { fileName: `bc-${n}c-ra.mp4`, outputDir: work } as never);
    /* F2: lời giải thích nói đúng nguyên nhân của nguồn > 8 kênh (trước đó chỉ nói «kênh trần như 5.1.2»). */
    check(`E8 ${n} kênh (nguồn đọc ${p?.audio?.channels}) giữ bố cục, xin trần 8 kênh (${capTieng(argv)}) ⇒ ffmpeg TỪ CHỐI, lời giải thích nói «more than 8 channels» + chỉ «Downmix surround sound to stereo»`,
      p?.audio?.channels === n && capTieng(argv) === `aac/${BITRATE_AAC_THEO_KENH[8]}k` && /unsupported channel layout/i.test(loi) &&
        loiRo.includes('Downmix surround sound to stereo') && loiRo.includes('more than 8 channels'), `${capTieng(argv)} · ${loi.slice(0, 200)}`);
    await ffmpeg(buildCutArgs(yeuCau({ inputPath: src, outputPath: ra, probe: p, start: 0.5, end: 2.5,
      settings: { encoder: 'h264', quality: 20, overwrite: true, haStereo: true } })));
    check(`E8 ${n} kênh + hạ stereo ⇒ sống: ${await truong(ra, 'a', 'channels')} kênh · ${await truong(ra, 'a', 'channel_layout')}`,
      (await truong(ra, 'a', 'channel_layout')) === 'stereo');
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     PHẦN F — F2 (26/09): hiệu ứng tiếng GỐC trên nguồn vòm GIỮ bố cục; trộn ⇒ phải chọn hạ stereo
     ════════════════════════════════════════════════════════════════════════════════════════
     Fixture kênh PHÂN BIỆT: ồn mỗi kênh một biên độ (kênh i = 0,8·2^-i ⇒ cách nhau 6 dB, PCM). Tham chiếu = đường ĐI
     THẲNG cùng nguồn (E1 đã chứng giữ bố cục): mỗi kênh ra phải lệch tham chiếu ĐÚNG hệ số của hiệu ứng (âm lượng 0,8
     ⇒ −1,94 dB; tốc độ 2× ⇒ ~0 dB) — kênh LFE bị AAC lọc thấp như nhau ở cả hai đường nên phép hiệu vẫn đúng.
     Đối chứng đỏ: chèn `pan` đảo FL↔FR vào ĐÚNG argv ấy ⇒ phép tuyến kênh phải đỏ. */
  console.log('\nF. F2 — hiệu ứng tiếng gốc trên nguồn vòm giữ bố cục; trộn ⇒ chặn tới khi chọn hạ stereo');
  {
    const { kenhVomGiuDuoc, lyDoHaVomXuLy, tiengVomPhaiHa } = await import('../../src/cut/engine/ffmpegArgs');
    const src = join(work, 'f2-51.mov');
    const kenhPhanBiet = Array.from({ length: 6 }, (_, i) => `(random(${i})-0.5)*${0.8 / 2 ** i}`).join('|');
    await ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=30:duration=4', '-f', 'lavfi',
      '-i', `aevalsrc='${kenhPhanBiet}':c=5.1:s=48000:d=4`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'pcm_s16le', '-shortest', src]);
    const p = parseProbeOutput((await ffprobe(buildProbeArgs(src))).stdout);
    /** RMS dB từng kênh (astats) — đọc từ FILE RA. */
    const rmsKenh = async (f: string): Promise<number[]> => {
      const { stderr } = await run(FFMPEG, ['-hide_banner', '-i', f, '-af', 'astats=measure_overall=none:measure_perchannel=RMS_level', '-f', 'null', '-'],
        { maxBuffer: 64 * 1024 * 1024 });
      return [...stderr.matchAll(/RMS level dB: (-?[\d.]+|-inf)/g)].map((m) => Number(m[1]));
    };
    const cat = (ten: string, addIns: object | null, them: Partial<CutRequest> = {}) =>
      buildCutArgs(yeuCau({ inputPath: src, outputPath: join(work, ten), probe: p, start: 0.5, end: 2.5, addIns: addIns as never, ...them }));
    const thang = cat('f2-thang.mp4', null);
    await ffmpeg(thang);
    const rThang = await rmsKenh(join(work, 'f2-thang.mp4'));
    check(`F0 tham chiếu đi thẳng: 6 kênh, mức cách nhau ~6 dB (${rThang.map((x) => x.toFixed(1)).join(' · ')})`,
      rThang.length === 6 && rThang[0] - rThang[1] > 5 && rThang[1] - rThang[2] > 5);
    /** Lệch từng kênh so tham chiếu — tuyến kênh giữ ⇔ mọi kênh lệch CÙNG một lượng (±0,35 dB quanh trung vị), và lượng
        ấy đúng `mong` dB khi hiệu ứng có hệ số biết trước (atempo trên ồn trắng hạ đều ~1,1 dB — không biết trước). */
    const tuyen = (r: number[], mong?: number) => {
      if (r.length !== 6) return false;
      const lech = r.map((x, i) => x - rThang[i]);
      const giua = [...lech].sort((a, b) => a - b)[3];
      return lech.every((d) => Math.abs(d - giua) <= 0.35) && (mong === undefined || Math.abs(giua - mong) <= 0.3);
    };

    const argvAm = cat('f2-am.mp4', { volume: 0.8 });
    await ffmpeg(argvAm);
    const fAm = join(work, 'f2-am.mp4');
    const rAm = await rmsKenh(fAm);
    check(`F1 âm lượng 0,8 trên 5.1: argv ${capTieng(argvAm)}, graph không ghim stereo ⇒ ${await truong(fAm, 'a', 'channels')} kênh · ${await truong(fAm, 'a', 'channel_layout')} · ${await kbps(fAm)} kbps`,
      capTieng(argvAm) === 'aac/512k' && argvAm.join(' ').includes('[0:a]') && !argvAm.join(' ').includes('channel_layouts=stereo') &&
        (await truong(fAm, 'a', 'channels')) === '6' && (await truong(fAm, 'a', 'channel_layout')) === '5.1' && (await kbps(fAm)) >= 400);
    check(`F1 tuyến kênh: mỗi kênh lệch tham chiếu −1,94 dB (${rAm.map((x, i) => (x - rThang[i]).toFixed(2)).join(' · ')})`, tuyen(rAm, 20 * Math.log10(0.8)));
    /* ĐỐI CHỨNG ĐỎ: đúng argv ấy + `pan` đảo FL↔FR ⇒ phép tuyến kênh phải bắt. */
    const iFc = argvAm.indexOf('-filter_complex');
    const argvDao = argvAm.map((a, i) => (i === iFc + 1 ? a.replace('[asrc]', ',pan=5.1|c0=c1|c1=c0|c2=c2|c3=c3|c4=c4|c5=c5[asrc]') : a))
      .map((a) => (a === fAm ? join(work, 'f2-dao.mp4') : a));
    await ffmpeg(argvDao);
    const rDao = await rmsKenh(join(work, 'f2-dao.mp4'));
    check(`ĐỐI CHỨNG ĐỎ: đảo FL↔FR ⇒ phép tuyến kênh ĐỎ (${rDao.map((x, i) => (x - rThang[i]).toFixed(2)).join(' · ')})`,
      argvDao.some((a) => a.includes('pan=5.1')) && !tuyen(rDao, 20 * Math.log10(0.8)));

    const argvNhanh = cat('f2-nhanh.mp4', { tocDo: { rate: 2, giuCaoDo: true } });
    await ffmpeg(argvNhanh);
    const fNhanh = join(work, 'f2-nhanh.mp4');
    const rNhanh = await rmsKenh(fNhanh);
    check(`F2 tốc độ 2× trên 5.1: ${await truong(fNhanh, 'a', 'channels')} kênh · ${await truong(fNhanh, 'a', 'channel_layout')} · ${(await doDai(fNhanh)).toFixed(3)} s (mong 1,000) · mọi kênh lệch đều ${rNhanh.map((x, i) => (x - rThang[i]).toFixed(2)).join(' · ')}`,
      (await truong(fNhanh, 'a', 'channel_layout')) === '5.1' && Math.abs((await doDai(fNhanh)) - 1) <= 0.05 && tuyen(rNhanh));
    const argvKhu = cat('f2-khu.mp4', { khuOn: 'nhe', fadeInSec: 0.5, fadeOutSec: 0.5 });
    await ffmpeg(argvKhu);
    const fKhu = join(work, 'f2-khu.mp4');
    check(`F3 khử ồn + fade vào/ra trên 5.1: argv ${capTieng(argvKhu)} ⇒ ${await truong(fKhu, 'a', 'channels')} kênh · ${await truong(fKhu, 'a', 'channel_layout')}`,
      capTieng(argvKhu) === 'aac/512k' && (await truong(fKhu, 'a', 'channel_layout')) === '5.1');

    /* Lô bật hạ stereo ⇒ đúng đường cũ: graph ghim stereo, 192k, không -ac (graph đã hạ). */
    const argvAmHa = cat('f2-am-ha.mp4', { volume: 0.8 }, { settings: { encoder: 'h264', quality: 20, overwrite: true, haStereo: true } });
    await ffmpeg(argvAmHa);
    check(`F4 âm lượng 0,8 + lô bật hạ stereo ⇒ graph ghim stereo, ${capTieng(argvAmHa)} ⇒ ${await truong(join(work, 'f2-am-ha.mp4'), 'a', 'channel_layout')}`,
      argvAmHa.join(' ').includes('channel_layouts=stereo') && capTieng(argvAmHa) === 'aac/192k' &&
        (await truong(join(work, 'f2-am-ha.mp4'), 'a', 'channel_layout')) === 'stereo');

    /* Mono/stereo: argv TRÙNG từng byte giữa «có» và «không có» luật F2 — cùng hiệu ứng, probe 1/2 kênh không bao giờ
       vào nhánh giữ (kenhVomGiuDuoc ⇒ undefined) nên chuỗi còn `channel_layouts=stereo` + 192k như 3.5. */
    const kenh = (n: number) => ({ ...p, audio: { ...p!.audio!, channels: n } }) as typeof p;
    const bytes = [1, 2].every((n) => {
      const a = buildCutArgs(yeuCau({ inputPath: src, outputPath: join(work, 'x.mp4'), probe: kenh(n), start: 0.5, end: 2.5, addIns: { volume: 0.8 } as never }));
      return kenhVomGiuDuoc({ volume: 0.8 } as never, kenh(n), null, false) === undefined && a.join(' ').includes('channel_layouts=stereo') && capTieng(a) === 'aac/192k';
    });
    check('F5 mono/stereo + âm lượng: không vào nhánh giữ, graph ghim stereo 192k như 3.5 (luật audio)', bytes);

    /* Trộn nhạc / tiếng B-roll trên nguồn vòm: KHÔNG giữ được (hai bố cục vào amix) ⇒ lý do `tron`, chặn tới khi bật hạ. */
    const NHAC = { music: [{ path: src, startSec: 0, endSec: 2, volume: 0.5 }] };
    const BROLL_CHUA_HOI = { videos: [{ path: src, startSec: 0, endSec: 2, tieng: 0.5 }] };
    const BROLL_CAM = { videos: [{ path: src, startSec: 0, endSec: 2, tieng: 0.5, coTieng: false }] };
    const S = (ha: boolean) => ({ haStereo: ha ? true : undefined, chuanAmLuong: false });
    check('F6 nhạc trên nguồn 5.1 ⇒ lý do «trộn» (chặn); lô bật hạ ⇒ không lý do',
      lyDoHaVomXuLy({ addIns: NHAC as never }, p, S(false))?.tron === true && lyDoHaVomXuLy({ addIns: NHAC as never }, p, S(true)) === null);
    check('F7 tiếng B-roll CHƯA hỏi ffprobe (dự báo trước dọn sân) ⇒ tính là trộn; đã hỏi mà câm (coTieng false) ⇒ không',
      lyDoHaVomXuLy({ addIns: BROLL_CHUA_HOI as never }, p, S(false))?.tron === true && lyDoHaVomXuLy({ addIns: BROLL_CAM as never }, p, S(false)) === null);
    /* F9 REEL ghép một nguồn 5.1, MỌI mảnh chỉ có hiệu ứng tiếng gốc ⇒ không chuẩn hoá (cùng hạng khổ tiếng), mỗi mảnh
       giữ 5.1 ⇒ `concat -c copy` ra file 6 kênh, tuyến kênh đều −1,94 dB — chạy ĐÚNG kế hoạch của `duToanNhomGop`. */
    {
      const sanReel = join(stageDir, 'f2-reel');
      mkdirSync(sanReel, { recursive: true });
      const task = { id: 'f2reel', outputName: 'f2-reel.mp4', start: 0, end: 2, mode: 'precise',
        pieces: [0, 1].map((i) => ({ start: 0.5 + i, end: 1.5 + i, mode: 'precise' as const, addIns: { volume: 0.8 } })) } as unknown as CutTask;
      const reelRa = join(work, 'f2-reel.mp4');
      const kh = duToanNhomGop({ task, sourcePath: src, probe: p, settings: CAI_DAT, stageDir: sanReel, outputPath: reelRa, hwEncoder: null });
      for (const m of kh.manh) await ffmpeg(m.args);
      const ds = join(sanReel, kh.tenFileDanhSach);
      writeFileSync(ds, kh.duongManh.map((x) => `file '${x}'`).join('\n') + '\n');
      await ffmpeg(buildConcatArgs(ds, reelRa, true));
      const rReel = await rmsKenh(reelRa);
      check(`F9 reel một nguồn 5.1, hai mảnh âm lượng 0,8 ⇒ ${await truong(reelRa, 'a', 'channels')} kênh · ${await truong(reelRa, 'a', 'channel_layout')} · tuyến kênh ${rReel.map((x, i) => (x - rThang[i]).toFixed(2)).join(' · ')}`,
        (await truong(reelRa, 'a', 'channel_layout')) === '5.1' && kh.manh.every((m: { args: string[] }) => m.args.join(' ').includes('-b:a 512k')) &&
          tuyen(rReel, 20 * Math.log10(0.8)) && lyDoHaVomXuLy(task as never, p, S(false)) === null);
    }
    check('F8 hiệu ứng tiếng gốc trên 5.1 ⇒ KHÔNG lý do (giữ được); tiengVomPhaiHa gom đúng một file trộn trong ba',
      lyDoHaVomXuLy({ addIns: { volume: 0.8 } as never }, p, S(false)) === null &&
        tiengVomPhaiHa([{ addIns: { volume: 0.8 } }, { addIns: NHAC }, { addIns: null }] as never[], () => p, S(false)).length === 1);
  }

  console.log(`\n${failures.length === 0 ? '✓ XANH' : '✗ ĐỎ'} — ${soPhep} phép`);
  if (failures.length) {
    failures.forEach((f) => console.log(`  · ${f}`));
    process.exit(1);
  }
}

/**
 * Bàn đo HÀNH VI: dựng một chương trình Swift bé xíu hỏi `AVAssetImageGenerator` giải được khung
 * đầu hay không — ĐÚNG lớp mà Quick Look và QuickTime dùng. Trả `null` khi máy không có `swiftc`
 * (cổng vẫn chạy phần còn lại và NÓI RA là đã bỏ qua, chứ không âm thầm xanh).
 */
async function dungBanDoAvFoundation(): Promise<((file: string) => Promise<string>) | null> {
  try {
    await run('which', ['swiftc']);
  } catch {
    return null;
  }
  const nguon = join(work, 'docav.swift');
  const chuongTrinh = join(work, 'docav');
  writeFileSync(
    nguon,
    [
      'import Foundation',
      'import AVFoundation',
      'let asset = AVURLAsset(url: URL(fileURLWithPath: CommandLine.arguments[1]))',
      'let gen = AVAssetImageGenerator(asset: asset)',
      'do {',
      '  let cg = try gen.copyCGImage(at: CMTime(seconds: 0.5, preferredTimescale: 600), actualTime: nil)',
      '  print("OK \\(cg.width)x\\(cg.height)")',
      '} catch { print("FAIL \\(error.localizedDescription)") }',
      '',
    ].join('\n'),
  );
  try {
    await run('swiftc', ['-O', nguon, '-o', chuongTrinh], { maxBuffer: 32 * 1024 * 1024 });
  } catch {
    return null;
  }
  return async (file: string) => (await run(chuongTrinh, [file], { maxBuffer: 8 * 1024 * 1024 })).stdout.trim();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    rmSync(work, { recursive: true, force: true });
  });
