/**
 * CỔNG: KHỔ HÌNH · FPS · BITRATE MỤC TIÊU CỦA LÔ (C04, 12/09) — ĐỌC FILE THẬT TỪ NGOÀI.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI LỖ NÓ SINH RA ĐỂ BỊT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Trước hôm nay đường xuất của Fast Cut chỉ đổi được bộ nén, ba nấc chất lượng và hộp chứa.
 * Khổ hình và fps đi THẲNG từ nguồn ra (`encodeArgs` chỉ đặt `-r` theo `probe.video.fps`), và
 * không có đường nào ghim một bitrate. Nên câu quen thuộc nhất của khách — «gửi em bản 1080p
 * nhẹ để up Facebook», «H.264 1080p25, tối đa 25 Mbps» — không trả lời được bằng app này: phải
 * mở phần mềm khác hạ khổ, tức file đi qua HAI lượt nén và mất chất lần hai.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO GATE NÀY KHÔNG ĐƯỢC TIN ARGV
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một chuỗi `scale=…` trong argv KHÔNG chứng minh file ra đổi khổ. Ba cách nó im lặng phản bội,
 * cả ba đã gặp thật trong kho này ở những mũi khác:
 *   · dấu phẩy chưa thoát trong biểu thức ⇒ ffmpeg đi tìm một filter tên rỗng (đo 12/09: «No such
 *     filter: ''») — argv «đúng», lô chết;
 *   · mắt lọc dựng xong nhưng `-map` trỏ vào nhãn TRƯỚC nó ⇒ exit 0, file ra nguyên khổ cũ;
 *   · `-r` đặt sau một mắt `fps=` khác ⇒ ffmpeg lặp lại đúng những khung vừa bỏ.
 * Nên mọi phép dưới đây GHI FILE THẬT bằng sidecar rồi ĐỌC LẠI bằng `ffprobe` — khổ hình, fps,
 * bitrate đều là số đọc từ NGOÀI.
 *
 * ĐỐI CHỨNG ĐỎ CHẠY MỖI LƯỢT (luật kho §8): mỗi phép «đo được» đi kèm một nhánh PHÁ HOẠI dựng
 * lại đúng mã của hôm qua — gỡ mắt `scale` ⇒ file ra phải vẫn 4K; gỡ cặp `-r` ⇒ fps phải vẫn 60;
 * bỏ bitrate ⇒ file phải nặng hơn hẳn. Nhánh phá hoại mà cũng «xanh» thì bàn đo mù và cả cổng
 * này vô nghĩa.
 *
 * Chạy: npm run check:cut:khohinh   (cần sidecar ffmpeg/ffprobe; không có thì BỎ QUA)
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';

import {
  buildCutArgs,
  chuoiKhoHinhRa,
  epNenLai,
  parseProbeOutput,
} from '../../src/cut/engine/ffmpegArgs';
import type { CutRequest } from '../../src/cut/engine/ffmpegArgs';
import { buildProbeArgs } from './ffprobe-gate';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = process.env.CUT_FFMPEG
  ? resolve(process.env.CUT_FFMPEG)
  : join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = process.env.CUT_FFPROBE
  ? resolve(process.env.CUT_FFPROBE)
  : join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');

const work = mkdtempSync(join(tmpdir(), 'kho-hinh-'));

let soPhep = 0;
const failures: string[] = [];
function check(label: string, ok: boolean, detail = ''): void {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

const ffmpeg = (args: string[]) => run(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
const ffprobe = (args: string[]) => run(FFPROBE, args, { maxBuffer: 64 * 1024 * 1024 });

/** Khổ hình ĐỌC TỪ NGOÀI — `WxH`. */
async function khoCua(file: string): Promise<string> {
  const { stdout } = await ffprobe([
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file,
  ]);
  return stdout.trim();
}

/** FPS THẬT của file ra — `avg_frame_rate` rút gọn thành số. */
async function fpsCua(file: string): Promise<number> {
  const { stdout } = await ffprobe([
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=avg_frame_rate', '-of', 'default=nw=1:nk=1', file,
  ]);
  const [tu, mau] = stdout.trim().split('/');
  return Number(tu) / Number(mau || 1);
}

/**
 * BITRATE THẬT CỦA LUỒNG HÌNH, Mbps — hỏi `ffprobe` con số của chính luồng hình, không lấy
 * «byte file ÷ giây»: phép chia ấy cộng cả tiếng AAC 192k và phần chỉ mục mp4 vào, tức nó luôn
 * báo cao hơn cái trần mà `-maxrate` hứa, và một cái trần đo bằng thước cong thì không phải trần.
 * Vắng `bit_rate` (vài muxer không ghi) thì mới rơi về phép chia — có còn hơn không.
 */
async function mbpsCua(file: string): Promise<number> {
  const { stdout } = await ffprobe([
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=bit_rate', '-of', 'default=nw=1:nk=1', file,
  ]);
  const khai = Number(stdout.trim());
  if (Number.isFinite(khai) && khai > 0) return khai / 1e6;
  const { stdout: dur } = await ffprobe([
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file,
  ]);
  return (statSync(file).size * 8) / Number(dur.trim()) / 1e6;
}

async function dungNguon(ten: string, kho: string, fps: number, giay: number): Promise<string> {
  const duong = join(work, `${ten}.mp4`);
  await ffmpeg([
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `testsrc2=size=${kho}:rate=${fps}:duration=${giay}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:duration=${giay}`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
    duong,
  ]);
  return duong;
}

function caiDat(patch: Partial<RenderSettings>): RenderSettings {
  return { ...DEFAULT_RENDER_SETTINGS, encoder: 'h264', quality: 20, overwrite: true, ...patch };
}

/**
 * `giay` = ĐỘ DÀI ĐOẠN CẮT, và nó là một tham số chứ không phải hằng vì phép đo bitrate ĐÒI đoạn
 * dài. ĐO 12/09, ghim 2 Mbps trên master 4K: cắt 1 s ra **2,73 Mbps**, 2 s ra **2,27**, 3 s ra
 * **2,10**. Không phải bộ điều tốc sai — đó là bộ đệm VBV: khung đầu tiên của một GOP luôn to,
 * và trên một đoạn 1 giây nó chiếm cả mẫu. Đo cái trần bằng một đoạn 1 giây là dựng một ngưỡng
 * phải nới ra cho vừa đồng hồ, tức đúng thứ luật kho cấm.
 */
async function yeuCau(
  src: string,
  out: string,
  settings: RenderSettings,
  mode: 'copy' | 'precise' = 'precise',
  giay = 1,
): Promise<CutRequest> {
  const probe = parseProbeOutput((await ffprobe(buildProbeArgs(src))).stdout);
  return { inputPath: src, outputPath: out, start: 0, end: giay, mode, settings, probe, hwEncoder: null };
}

async function main(): Promise<void> {
  console.log('CỔNG KHỔ HÌNH · FPS · BITRATE — file thật, đọc lại từ ngoài\n');

  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    console.log('bỏ qua: chưa có sidecar ffmpeg/ffprobe');
    return;
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * A · ARGV TRÙNG TỪNG BYTE cho một lô KHÔNG đụng tới ba ô mới
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Phép ĐẦU TIÊN vì nó là điều kiện sống của cả kho clip đã cắt: mặc định của ba trường mới phải
   * cho ra ĐÚNG argv của hôm qua. Lệch một byte là con dấu lô đổi ⇒ cả 31 clip trên đĩa thành cũ
   * ⇒ Boss phải cắt lại cả băng để nhận đúng những byte cũ.
   */
  console.log('─── A · lô không đụng ba ô mới ⇒ argv TRÙNG TỪNG PHẦN TỬ với đường cũ');
  {
    const cu: CutRequest = {
      inputPath: '/x/in.mp4', outputPath: '/x/ra.mp4', start: 1.5, end: 4.5, mode: 'precise',
      // Đúng hình dạng `settings` của hôm qua: ba trường mới KHÔNG có mặt.
      settings: { encoder: 'h264', quality: 20, overwrite: true },
      probe: null, hwEncoder: null,
    };
    const moi: CutRequest = { ...cu, settings: caiDat({}) };
    const a = buildCutArgs(cu);
    const b = buildCutArgs(moi);
    check('A0 · mẫu khác rỗng (argv dựng được)', a.length > 8, `dài ${a.length}`);
    check(
      'A1 · mặc định «như nguồn» ⇒ argv trùng từng phần tử',
      a.length === b.length && a.every((x, i) => x === b[i]),
      `cũ=[${a.join(' ')}] mới=[${b.join(' ')}]`,
    );
    check(
      'A2 · đường COPY cũng trùng (ba ô null không ép nén lại)',
      buildCutArgs({ ...cu, mode: 'copy' }).join(' ') ===
        buildCutArgs({ ...moi, mode: 'copy' }).join(' '),
      'argv copy lệch',
    );
    check('A3 · phép NGHỊCH: đặt 1080 vào thì argv PHẢI lệch',
      buildCutArgs({ ...moi, settings: caiDat({ khoHinhRa: 1080 }) }).join(' ') !== a.join(' '),
      'đặt khổ mà argv không đổi — mắt lọc không tới được argv');
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * B · KHỔ HÌNH — FILE THẬT, ba hình dạng nguồn + đối chứng đỏ
   * ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── B · khổ hình: master 4K ngang · master 4K DỌC · nguồn 720p (không phóng to)');
  const ngang = await dungNguon('ngang4k', '3840x2160', 30, 4);
  const doc = await dungNguon('doc4k', '2160x3840', 30, 2);
  const nho = await dungNguon('hd720', '1280x720', 30, 2);

  check('B0 · nguồn dựng đúng khổ (mẫu khác rỗng)', (await khoCua(ngang)) === '3840x2160', await khoCua(ngang));

  {
    const out = join(work, 'ngang_1080.mp4');
    await ffmpeg(buildCutArgs(await yeuCau(ngang, out, caiDat({ khoHinhRa: 1080 }))));
    check('B1 · 3840×2160 xin 1080p ⇒ file ra 1920×1080', (await khoCua(out)) === '1920x1080', await khoCua(out));
  }
  {
    const out = join(work, 'doc_1080.mp4');
    await ffmpeg(buildCutArgs(await yeuCau(doc, out, caiDat({ khoHinhRa: 1080 }))));
    /* LUẬT CẠNH NGẮN — chỗ bản đề xuất C04 nói SAI («theo cạnh dài»). Theo cạnh dài thì băng dọc
       của Boss ra 608×1080, nhỏ hơn nửa cái khách chờ. */
    check('B2 · 2160×3840 (DỌC) xin 1080p ⇒ 1080×1920, KHÔNG phải 608×1080',
      (await khoCua(out)) === '1080x1920', await khoCua(out));
  }
  {
    const out = join(work, 'nho_1080.mp4');
    await ffmpeg(buildCutArgs(await yeuCau(nho, out, caiDat({ khoHinhRa: 1080 }))));
    check('B3 · 1280×720 xin 1080p ⇒ vẫn 1280×720 (không bao giờ phóng to)',
      (await khoCua(out)) === '1280x720', await khoCua(out));
  }
  {
    /* ĐỐI CHỨNG ĐỎ: dựng lại ĐÚNG mã của hôm qua — nhánh hình không có mắt `scale` nào. Nếu file
       ra vẫn 1920×1080 thì phép B1 không đo cái nó tưởng, và cả khối B là trang trí. */
    const out = join(work, 'do_khong_scale.mp4');
    const args = buildCutArgs(await yeuCau(ngang, out, caiDat({ khoHinhRa: 1080 })));
    const i = args.indexOf('-filter_complex');
    check('B4-tiền đề · argv CÓ mắt lọc để mà gỡ', i > 0 && args[i + 1].includes('scale='), `fc=${args[i + 1] ?? '∅'}`);
    const pha = [...args];
    pha[i + 1] = '[0:v]setpts=PTS-STARTPTS[vkho]';
    await ffmpeg(pha);
    check('B4 · ĐỐI CHỨNG ĐỎ: gỡ mắt scale ⇒ file ra VẪN 3840×2160 (bàn đo không mù)',
      (await khoCua(out)) === '3840x2160', await khoCua(out));
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * C · FPS — file thật + đối chứng đỏ
   * ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── C · fps: nguồn 60p hạ xuống 25p');
  const nguon60 = await dungNguon('p60', '640x360', 60, 2);
  {
    const out = join(work, 'fps25.mp4');
    await ffmpeg(buildCutArgs(await yeuCau(nguon60, out, caiDat({ fpsRa: 25 }))));
    check('C1 · nguồn 60 fps xin 25 fps ⇒ file ra đúng 25', Math.abs((await fpsCua(out)) - 25) < 0.01,
      String(await fpsCua(out)));
  }
  {
    const out = join(work, 'fps_nguon.mp4');
    await ffmpeg(buildCutArgs(await yeuCau(nguon60, out, caiDat({}))));
    check('C2 · ĐỐI CHỨNG ĐỎ: để «như nguồn» ⇒ file ra VẪN 60 fps', Math.abs((await fpsCua(out)) - 60) < 0.01,
      String(await fpsCua(out)));
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * D · BITRATE MỤC TIÊU — hai chế độ loại trừ nhau
   * ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── D · bitrate: ghim 2 Mbps so với nấc chất lượng');
  {
    const outCrf = join(work, 'crf.mp4');
    const outBr = join(work, 'bitrate.mp4');
    const argCrf = buildCutArgs(await yeuCau(ngang, outCrf, caiDat({ khoHinhRa: 1080 }), 'precise', 3));
    const argBr = buildCutArgs(await yeuCau(ngang, outBr, caiDat({ khoHinhRa: 1080, bitrateRa: 2 }), 'precise', 3));
    check('D0 · hai chế độ LOẠI TRỪ nhau trong argv: có bitrate ⇒ KHÔNG còn -crf',
      argCrf.includes('-crf') && !argBr.includes('-crf') && argBr.includes('-b:v'),
      `crf=[${argCrf.join(' ')}] br=[${argBr.join(' ')}]`);
    await ffmpeg(argCrf);
    await ffmpeg(argBr);
    const mCrf = await mbpsCua(outCrf);
    const mBr = await mbpsCua(outBr);
    console.log(`      · đo được: nấc chất lượng ${mCrf.toFixed(2)} Mbps (${statSync(outCrf).size} B) · ` +
      `ghim 2 Mbps ${mBr.toFixed(2)} Mbps (${statSync(outBr).size} B)`);
    /* TRẦN 1,3× MỤC TIÊU trên đoạn 3 giây — đo được 12/09: 1080p ghim 2 Mbps ra 2,05 Mbps
       (1,02×), 4K ghim 2 Mbps ra 2,10 Mbps (1,05×). Ngưỡng để ở 1,3 chứ không 1,1 vì phần dư là
       bộ đệm VBV của GOP đầu, và nó to nhỏ theo nội dung; ai đo được chặt hơn thì HẠ nó xuống,
       đừng bao giờ nới lên. */
    check('D1 · ghim 2 Mbps ⇒ luồng hình bám trần (≤ 2,6 Mbps = 1,3× mục tiêu)', mBr <= 2.6, `${mBr.toFixed(2)} Mbps`);
    check('D2 · ĐỐI CHỨNG ĐỎ: cùng clip theo nấc chất lượng nặng hơn hẳn (≥ 1,5×)',
      mCrf >= mBr * 1.5, `crf ${mCrf.toFixed(2)} vs bitrate ${mBr.toFixed(2)}`);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * E · ÉP NÉN LẠI — `-c copy` không hạ nổi khổ, và cả app phải nói MỘT câu về chuyện đó
   * ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── E · lô FAST COPY + ba ô mới ⇒ ép nén lại, và mọi tầng nói cùng một câu');
  {
    const out = join(work, 'copy_1080.mp4');
    const args = buildCutArgs(await yeuCau(ngang, out, caiDat({ khoHinhRa: 1080 }), 'copy'));
    check('E1 · lô COPY + khổ 1080 ⇒ argv KHÔNG còn `-c copy`', !args.includes('copy'), args.join(' '));
    await ffmpeg(args);
    check('E2 · và file ra thật sự 1920×1080', (await khoCua(out)) === '1920x1080', await khoCua(out));

    const outB = join(work, 'copy_bitrate.mp4');
    /* BITRATE MỘT MÌNH KHÔNG DỰNG MẮT LỌC NÀO — nên nó là ca dễ lọt nhất: `planAddIns` trả null,
       và nếu `buildCutArgs` chỉ hỏi `plan` thì lô chạy `-c copy` và giao đúng bitrate của nguồn. */
    const argsB = buildCutArgs(await yeuCau(ngang, outB, caiDat({ bitrateRa: 2 }), 'copy', 3));
    check('E3 · lô COPY + CHỈ bitrate (không mắt lọc nào) vẫn bị ép nén lại',
      !argsB.includes('copy') && argsB.includes('-b:v'), argsB.join(' '));
    await ffmpeg(argsB);
    check('E4 · và luồng hình bám trần 2 Mbps (≤ 2,6 — cùng ngưỡng D1, đo trên 4K nguyên khổ)',
      (await mbpsCua(outB)) <= 2.6, `${(await mbpsCua(outB)).toFixed(2)} Mbps`);

    check('E5 · `epNenLai` đúng bảng chân trị (null,null,null = không ép)',
      !epNenLai(caiDat({})) && epNenLai(caiDat({ khoHinhRa: 720 })) && epNenLai(caiDat({ fpsRa: 24 })) &&
        epNenLai(caiDat({ bitrateRa: 4 })), 'bảng chân trị sai');

    /* DÂY DẪN (cùng nếp C-ter của `verify-con-dau`): `tsc` không bắt được kẻ QUÊN nối kế hoạch lô
       vào cùng một câu trả lời — kế hoạch nói «copy» trong khi argv nén lại là đuôi file chọn
       theo luật đường copy, đúng cặp codec×đuôi mà `duoiRaKhiNenLai` đo được là CHẾT. */
    const mes = readFileSync(join(APP, 'src', 'cut', 'services', 'mediaExportService.ts'), 'utf8');
    check('E6 · DÂY DẪN: `resolveCutMode` hỏi `epNenLai` TRƯỚC khi nghe `segment.cutMode`',
      mes.includes("if (epNenLai(caiDatLo)) return 'precise';") &&
        mes.indexOf("if (epNenLai(caiDatLo)) return 'precise';") < mes.indexOf('if (segment.cutMode) return segment.cutMode;'),
      'kế hoạch lô không hỏi epNenLai, hoặc hỏi sau cái ghim của clip');
    check('E7 · DÂY DẪN: đuôi file mặc định của lô cũng tính cả ba ô mới',
      mes.includes("settings.mode === 'precise' || epNenLai(settings)"), 'outputExtension vẫn chỉ hỏi settings.mode');
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * F · CHUỖI FILTER — thoát dấu phẩy, không phóng to, số chẵn
   * ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── F · hình dạng chuỗi filter');
  {
    check('F1 · «như nguồn» ⇒ KHÔNG có chuỗi nào', chuoiKhoHinhRa(null) === null, String(chuoiKhoHinhRa(null)));
    const chuoi = chuoiKhoHinhRa(1080) ?? '';
    check('F2 · mọi dấu phẩy trong biểu thức đều được thoát',
      chuoi.split(',').length - 1 === chuoi.split('\\,').length - 1,
      `còn dấu phẩy trần: ${chuoi}`);
    check('F3 · cạnh còn lại là `-2` (chẵn), không phải `-1`', chuoi.includes('-2') && !chuoi.includes('-1'), chuoi);
    check('F4 · mang sẵn `min(` — không bao giờ phóng to', chuoi.includes('min(1080'), chuoi);
    check('F5 · mang sẵn `trunc(…/2)*2` — cạnh mục tiêu tự về số chẵn', chuoi.includes('/2)*2'), chuoi);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * G · ĐƯỜNG CHIP — vì đó là đường Boss thật sự chạy trên máy này
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Bốn nhánh chip có BỐN núm chất lượng khác nhau và không nhánh nào đọc `-crf`; bitrate thì cả
   * bốn đều đọc `-b:v`. Nhưng «đều đọc» là một câu suy luận, và kho này đã trả giá đúng một lần
   * vì một câu suy luận y hệt: `-global_quality` được gửi cho AMF suốt nhiều tháng mà AMF không
   * bao giờ đọc — không lỗi, không cảnh báo, chỉ là mọi bản render AMD ra ở bitrate mặc định.
   * Nên nhánh chip có mặt ở đây phải được ĐO bằng file thật, không bằng argv.
   *
   * Máy này (Apple silicon) chỉ có `h264_videotoolbox`. Ba chip kia KHÔNG kiểm được ở đây và gate
   * nói thẳng điều đó thay vì giả vờ xanh — xem `khongLam` của mũi này.
   */
  console.log('\n─── G · đường CHIP (h264_videotoolbox) — bitrate mục tiêu có tới được chip không');
  {
    const { stdout: coChip } = await run(FFMPEG, ['-hide_banner', '-encoders'], { maxBuffer: 1 << 26 });
    if (!coChip.includes('h264_videotoolbox')) {
      console.log('  (bỏ qua: máy này không có h264_videotoolbox)');
    } else {
      const outQ = join(work, 'chip_q.mp4');
      const outB = join(work, 'chip_b.mp4');
      const yc = await yeuCau(ngang, outQ, caiDat({ khoHinhRa: 1080 }), 'precise', 3);
      const argQ = buildCutArgs({ ...yc, hwEncoder: 'h264_videotoolbox' });
      const argB = buildCutArgs({
        ...(await yeuCau(ngang, outB, caiDat({ khoHinhRa: 1080, bitrateRa: 2 }), 'precise', 3)),
        hwEncoder: 'h264_videotoolbox',
      });
      check('G0 · chế độ chất lượng trên chip vẫn là `-q:v` (nếp cũ KHÔNG đổi một byte)',
        argQ.includes('-q:v') && !argQ.includes('-b:v'), argQ.join(' '));
      check('G1 · chế độ bitrate trên chip: `-b:v/-maxrate/-bufsize`, KHÔNG còn `-q:v`',
        argB.includes('-b:v') && argB.includes('-maxrate') && argB.includes('-bufsize') && !argB.includes('-q:v'),
        argB.join(' '));
      await ffmpeg(argQ);
      await ffmpeg(argB);
      const mQ = await mbpsCua(outQ);
      const mB = await mbpsCua(outB);
      console.log(`      · đo được trên chip: -q:v 72 ⇒ ${mQ.toFixed(2)} Mbps · ghim 2 Mbps ⇒ ${mB.toFixed(2)} Mbps`);
      check('G2 · chip ĐỌC bitrate: file ra bám trần (≤ 2,6 Mbps)', mB <= 2.6, `${mB.toFixed(2)} Mbps`);
      check('G3 · ĐỐI CHỨNG ĐỎ: cùng clip qua chip theo nấc chất lượng nặng hơn hẳn (≥ 1,5×)',
        mQ >= mB * 1.5, `q:v ${mQ.toFixed(2)} vs bitrate ${mB.toFixed(2)}`);
      check('G4 · và chip vẫn hạ đúng khổ', (await khoCua(outB)) === '1920x1080', await khoCua(outB));
    }
  }

  console.log(
    `\n${failures.length === 0 ? '✓' : '✗'} Khổ hình · fps · bitrate — ${soPhep} phép thử` +
      `${failures.length === 0 ? '' : `, ${failures.length} ĐỎ:\n  - ${failures.join('\n  - ')}`}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    failures.push(String(e));
  })
  .finally(() => {
    rmSync(work, { recursive: true, force: true });
    process.exit(failures.length === 0 ? 0 : 1);
  });
