/**
 * GATE: CẮT THEO BEAT — NHẠC LIỀN MẠCH (mũi HL-NHAC, 29/08/2026).
 *
 *   npm run check:cut:hlnhac
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖI GATE NÀY SINH RA ĐỂ CANH — LỜI ĐẠI CA, VÀ SỐ ĐO CỦA NÓ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «tôi thử add music vào thì nó cũng làm ko tốt, cắt rất lỗi, đáng lẽ nó phải cho cắt video và
 * add vào music dựa trên beat, nhưng nó cắt luôn cả video mà cắt luôn music thì đâu là gì là
 * music.»
 *
 * Đo lại bản 3.5 trước khi sửa, bằng chính `buildExportPlan`:
 *
 *     bản nháp highlight 30 s     →  17 clip rời  →  **17 FILE rời** lúc render
 *     bed nhạc (`musicIds: []`)   →  MỒ CÔI       →  plan: «not attached to any clip, so it is
 *                                                    not mixed in anywhere» — nhạc KHÔNG vào
 *                                                    file nào cả
 *     nếu người dựng tự gắn + tự gộp: 17 mảnh, **17 lát nhạc encode ĐỘC LẬP** rồi concat -c copy
 *
 * Ba con số ấy là ba lỗi khác nhau và gate này canh cả ba, cộng thêm phép nghiệm thu Đại ca đặt
 * ra: mốc chuyển cảnh lệch beat ≤ 1 khung, nhạc trong file ra LIÊN TỤC, tổng thời lượng đúng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐ CỤC — HAI PHẦN, VÀ PHẦN HAI KHÔNG TIN PHẦN MỘT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   §1 THUẦN (Node, không ffmpeg): phép đổi toạ độ `bedChoNhom`, bất biến plan, hình dạng argv.
 *      Mỗi phép có ĐỐI CHỨNG — luật mẫu-số-0 của repo: phép thử không thể trượt thì tệ hơn là
 *      không có phép thử.
 *   §2 FILE THẬT (ffmpeg/ffprobe SIDECAR đóng gói): sinh click track 120 BPM + 3 video, dò nhịp
 *      bằng CHÍNH engine Python (`engine/retouch/nhip.py`), dựng reel, chạy đúng chuỗi lệnh mà
 *      `native.ts` sẽ chạy, rồi ĐO file ra bằng máy — vị trí chuyển cảnh, mẫu PCM, thời lượng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP «CHỨNG MINH ĐỎ ĐƯỢC» LÀ MỘT PHÉP THẬT, KHÔNG PHẢI MỘT LỜI HỨA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * §2 render HAI reel từ CÙNG một bản nháp:
 *
 *     reel MỚI  — nhạc trộn MỘT LẦN sau concat (`bedMix` → `buildBedMixArgs`)
 *     reel CŨ   — nhạc băm theo mảnh (`MusicAddIn` mỗi mảnh, đúng đường bản 3.5 đi)
 *
 * rồi đo CÙNG một thước trên cả hai. Reel cũ phải ĐỎ ở đúng phép «nhạc liên tục» và reel mới
 * phải xanh. Không có cặp ấy thì con số «tương quan 0,99» không nói lên điều gì: một thước
 * không bao giờ chỉ sai là một thước không ai chỉnh lại được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * §O — MÁY ĐẠI CA LÀ MÁY SẢN XUẤT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Không tải một byte nào từ mạng: click track và video đều do chính ffmpeg sidecar sinh ra tại
 * chỗ. Mọi thứ nằm trong một thư mục tạm và bị xoá ở cuối, kể cả khi có phép đỏ. Không tiến
 * trình nền nào sống sót qua gate — mọi lệnh đều `await`.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import {
  bedChoNhom,
  coTiengGoc,
  doDaiFileGop,
  mocTrenFileGop,
  type ManhNhom,
} from '../../src/cut/core/bedNhom';
import {
  chiSoVaoNhac,
  keHoachNhip,
  lechNhipMs,
  luoiNhipDeu,
  nhipToiDaVua,
  raiTheoNhip,
  soNhipChoDoDai,
} from '../../src/cut/core/nhip';
import { doanDaiNhat, dungNhapHighlight, ungVienTuClip } from '../../src/cut/core/chonCanh';
import { buildBedMixArgs, buildCutArgs, buildConcatArgs, parseProbeOutput } from '../../src/cut/engine/ffmpegArgs';
import { buildProbeArgs } from './ffprobe-gate';
import { buildExportPlan, toCutTasks } from '../../src/cut/services/mediaExportService';
import type { MusicTrack, VideoSegment } from '../../src/cut/types';
import type { ProbeResult, RenderSettings } from '../../src/cut/core/types';

const run = promisify(execFile);

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const PYTHON = resolve(APP, '..', 'engine', '.venv', 'bin', 'python');
const NHIP_PY = resolve(APP, '..', 'engine');

const work = mkdtempSync(join(tmpdir(), 'hl-nhac-'));
const outDir = join(work, 'out');
const stageDir = join(work, 'stage');

async function ffmpeg(args: string[]): Promise<void> {
  await run(FFMPEG, args, { maxBuffer: 1 << 26 });
}
async function ffprobeText(args: string[]): Promise<string> {
  const { stdout } = await run(FFPROBE, args, { maxBuffer: 1 << 26 });
  return stdout;
}

/** BPM và tổng thời lượng của bộ thử. 120 BPM ⇒ một nhịp đúng 0,5 s — số tròn để đọc log. */
const BPM = 120;
const NHAC_GIAY = 45;
const FPS = 30;
/** Độ dài đích của reel. Chọn 20 s: đủ nhiều mối nối (≥10) mà render vẫn dưới nửa phút. */
const REEL_GIAY = 20;

// ══════════════════════════════════════════════════════════════════════════════════════════
// §1 — PHẦN THUẦN
// ══════════════════════════════════════════════════════════════════════════════════════════
function phanThuan(): void {
  console.log('\n═══ §1 · THUẦN — phép đổi toạ độ, bất biến plan, hình dạng argv\n');

  console.log('─── 1.1 · timeline → file gộp: khe hở bị NUỐT, và đó là chỗ một phép trừ sẽ sai');
  {
    // Ba mảnh 2 s, có một khe 5 s giữa mảnh 2 và 3 — đúng ca `soCanhBoQua > 0` của highlight.
    const manh: ManhNhom[] = [
      { timelineStart: 0, doDai: 2 },
      { timelineStart: 2, doDai: 2 },
      { timelineStart: 9, doDai: 2 },
    ];
    check('tổng file gộp = tổng độ dài mảnh (6 s), KHÔNG phải nhịp đầu→cuối (11 s)',
      doDaiFileGop(manh) === 6, `ra ${doDaiFileGop(manh)}`);
    check('mốc 9 s trên timeline = 4 s trong file gộp', mocTrenFileGop(manh, 9) === 4,
      `ra ${mocTrenFileGop(manh, 9)}`);
    check('mốc rơi vào KHE (t=6) = đầu mảnh sau (4 s), không phải 6 s',
      mocTrenFileGop(manh, 6) === 4, `ra ${mocTrenFileGop(manh, 6)}`);
    // ĐỐI CHỨNG: nếu ai đó thay hàm bằng `t - manh[0].timelineStart` thì phép ngay trên ra 9 và
    // phép này ra 6 — hai con số khác hẳn. Ghi thẳng con số sai ra đây để lần sau đọc là thấy.
    check('đối chứng — phép trừ thẳng cho 9 s ở mốc trên, tức lệch 5 s',
      9 - manh[0].timelineStart === 9 && mocTrenFileGop(manh, 9) !== 9, 'phép trừ thẳng lại đúng?');
    check('sau mảnh chót ⇒ kẹp về tổng', mocTrenFileGop(manh, 999) === 6, `ra ${mocTrenFileGop(manh, 999)}`);
  }

  console.log('\n─── 1.2 · `bedChoNhom`: ĐÚNG MỘT lát, bao fade của CẢ bed đi cùng lát (nợ N2)');
  {
    const manh: ManhNhom[] = Array.from({ length: 5 }, (_, i) => ({ timelineStart: i * 3, doDai: 3 }));
    const bed = { path: '/m.wav', startTime: 0, duration: 15, volume: 0.8, fadeInSec: 1, fadeOutSec: 2 };
    const d = bedChoNhom(manh, bed)!;
    check('bed phủ trọn nhóm: một dải 0 → 15 s, không lát nào khác',
      d.atSec === 0 && d.lengthSec === 15, JSON.stringify(d));
    check('nhóm chứa cả hai đầu bed ⇒ có fade vào VÀ fade ra', d.fadeInSec === 1 && d.fadeOutSec === 2,
      JSON.stringify(d));

    /* Bed bắt đầu TRƯỚC nhóm: phần đầu bị bỏ bằng cách đẩy con trỏ đọc trong FILE, và fade vào
       KHÔNG bốc hơi — nó chỉ bị CẮT MẤT 4 giây đầu. Bản cũ trả 0 ở chỗ này: nhạc
       vào đột ngột ở mức đầy, đo thật trên file ra lát đầu 1,000 thay vì 0,563. */
    const truoc = bedChoNhom(manh, { ...bed, startTime: -4, duration: 19, sourceOffsetSec: 2 })!;
    check('bed vào sớm 4 s: sourceOffset = 2 + 4 = 6, atSec = 0, fade vào GIỮ NGUYÊN + mang headCut 4 s cho engine cắt',
      truoc.sourceOffsetSec === 6 && truoc.atSec === 0 && truoc.fadeInSec === 1 &&
      truoc.headCutSec === 4 && truoc.fullDurationSec === 19, JSON.stringify(truoc));
    check('đối chứng — bed vào ĐÚNG đầu nhóm thì headCut về 0, không có gì để cắt',
      d.fadeInSec === 1 && (d.headCutSec ?? 0) === 0, JSON.stringify(d));

    // Bed dài hơn nhóm: cắt ĐÚNG MỘT LẦN ở cuối, và fade-ra đi CÙNG dải 60 s chứ không bị xoá.
    const dai = bedChoNhom(manh, { ...bed, duration: 60 })!;
    check('bed dài hơn reel: cắt một lần ở cuối (15 s), fade-ra đi cùng dải 60 s chứ không bị xoá',
      dai.lengthSec === 15 && dai.fadeOutSec === 2 && dai.fullDurationSec === 60, JSON.stringify(dai));

    check('bed nằm hoàn toàn sau nhóm ⇒ null (không bịa một lát rỗng)',
      bedChoNhom(manh, { ...bed, startTime: 100 }) === null, 'trả về khác null');
    check('nhóm rỗng ⇒ null', bedChoNhom([], bed) === null, 'trả về khác null');
    /* Fade dài hơn cả dải là `afade` với `st` âm — FFmpeg nuốt im lặng rồi cho ra dải gần câm.
       Việc KẸP nay là của `musicSteps` (kẹp vào CẢ dải, một chỗ cho cả hai đường), nên hàm thuần
       chuyền nguyên con số người dựng kéo; phép thứ hai đo hẳn argv để cái bẫy vẫn có người canh. */
    const kep = bedChoNhom([{ timelineStart: 0, doDai: 1 }], { ...bed, duration: 1, fadeInSec: 9, fadeOutSec: 9 })!;
    check('fade dài hơn cả bed ⇒ hàm thuần chuyền NGUYÊN 9 s (kẹp là việc của `musicSteps`)',
      kep.fadeInSec === 9 && kep.fadeOutSec === 9 && kep.fullDurationSec === 1, JSON.stringify(kep));
    const argvKep = buildBedMixArgs({ inputPath: '/n.mp4', outputPath: '/r.mp4', beds: [kep] }).join(' ');
    check('… và argv sinh ra KHÔNG có `afade` nào `st` âm (fade bị kẹp về 1 s = cả dải)',
      argvKep.includes('afade=t=in:st=0:d=1') && argvKep.includes('afade=t=out:st=0:d=1') &&
      !/afade=[^ ]*st=-/.test(argvKep), argvKep);
  }

  console.log('\n─── 1.3 · `coTiengGoc`: mảnh TẮT TIẾNG không góp luồng, dù nguồn nó có tiếng');
  {
    const coTieng = { audio: { codec: 'aac' } } as never;
    const cam = { audio: null } as never;
    check('mọi mảnh có tiếng ⇒ giữ tiếng gốc',
      coTiengGoc([{ probe: coTieng }, { probe: coTieng }]) === true, 'trả false');
    check('mọi nguồn CÂM ⇒ không giữ (nếu không, `[0:a]` giết cả lượt render)',
      coTiengGoc([{ probe: cam }, { probe: cam }]) === false, 'trả true');
    check('nửa nhóm câm ⇒ vẫn giữ (file nối vẫn có luồng từ nửa kia)',
      coTiengGoc([{ probe: cam }, { probe: coTieng }]) === true, 'trả false');
    /* CA ĐẺ RA HÀM NÀY: nguồn CÓ tiếng nhưng mọi clip đều tắt tiếng trên timeline ⇒ mảnh cắt
       bằng `-an` ⇒ file nối KHÔNG có luồng nào. Đọc probe mà bỏ qua `muteSource` là trả `true`
       ở đây, và lượt trộn cuối chết vì `[0:a]`. */
    check('nguồn có tiếng nhưng MỌI mảnh `-an` ⇒ không giữ',
      coTiengGoc([
        { probe: coTieng, addIns: { muteSource: true } },
        { probe: coTieng, addIns: { muteSource: true } },
      ]) === false, 'trả true — đọc probe mà bỏ qua muteSource');
    check('đối chứng — cùng bộ mảnh ấy nhưng KHÔNG tắt tiếng thì phải giữ',
      coTiengGoc([{ probe: coTieng }, { probe: coTieng }]) === true, 'trả false');
    check('chưa đo được gì ⇒ coi như CÓ (bỏ mất tiếng thật là lỗi im lặng)',
      coTiengGoc([{ probe: null }, { probe: null }]) === true, 'trả false');
  }

  console.log('\n─── 1.4 · `buildBedMixArgs`: một atrim, một cặp afade, HÌNH stream-copy');
  {
    const beds = [{ path: '/m.wav', sourceOffsetSec: 3, atSec: 0, lengthSec: 20, volume: 0.8, fadeInSec: 1, fadeOutSec: 2 }];
    const argv = buildBedMixArgs({ inputPath: '/noi.mp4', outputPath: '/reel.mp4', beds }).join(' ');
    check('hình copy nguyên bit (-c:v copy), tiếng encode AAC', argv.includes('-c:v copy') && argv.includes('-c:a aac'), argv);
    check('ĐÚNG MỘT atrim trong cả lệnh', (argv.match(/atrim=/g) ?? []).length === 1, argv);
    check('ĐÚNG MỘT afade vào + MỘT afade ra', (argv.match(/afade=t=in/g) ?? []).length === 1 &&
      (argv.match(/afade=t=out/g) ?? []).length === 1, argv);
    check('atrim đọc từ đúng giây 3 tới 23 của file nhạc', argv.includes('atrim=start=3:end=23'), argv);
    check('giữ tiếng gốc ⇒ có [0:a] và amix hai nhánh', argv.includes('[0:a]') && argv.includes('amix=inputs=2'), argv);

    // NGUỒN CÂM: `[0:a]` trong filtergraph là lỗi CỨNG. Reel dựng từ flycam không tiếng là ca
    // thường, nên nhánh này phải hoàn toàn không nhắc tới `[0:a]`.
    const cam = buildBedMixArgs({ inputPath: '/noi.mp4', outputPath: '/reel.mp4', beds, hasSourceAudio: false }).join(' ');
    check('nguồn CÂM: không một chữ [0:a], không amix', !cam.includes('[0:a]') && !cam.includes('amix'), cam);
    check('đối chứng — nhánh giữ tiếng gốc thì CÓ [0:a]', argv.includes('[0:a]'), argv);
    const tat = buildBedMixArgs({ inputPath: '/n.mp4', outputPath: '/r.mp4', beds, muteSource: true }).join(' ');
    check('tắt tiếng gốc: cũng không [0:a]', !tat.includes('[0:a]'), tat);

    /* BẤT BIẾN + CA MỚI. `beds` ngay trên KHÔNG mang `headCutSec`/`fullDurationSec`
       — đúng hình dạng mà mọi người gọi cũ dựng `BedMix` bằng tay (`verify-am-luong`,
       `verify-ghi-de`) — và phép «ĐÚNG MỘT atrim» ở trên là chỗ ghim rằng argv của họ không đổi
       một byte. Bed CÓ hai số ấy thì mọc `atrim` thứ hai: chỗ lát của nhóm được cắt RA KHỎI bao
       fade đã dựng trên cả dải. */
    const bedCat = [{ path: '/m.wav', sourceOffsetSec: 7, atSec: 0, lengthSec: 20, volume: 0.8,
      fadeInSec: 1, fadeOutSec: 2, headCutSec: 4, fullDurationSec: 24 }];
    const argvCat = buildBedMixArgs({ inputPath: '/noi.mp4', outputPath: '/reel.mp4', beds: bedCat }).join(' ');
    check('bed CÓ headCut ⇒ ĐÚNG HAI atrim (một lấy cả dải, một lấy lát của nhóm)',
      (argvCat.match(/atrim=/g) ?? []).length === 2, argvCat);
    check('atrim thứ nhất đọc CẢ dải từ giây 3 = 7 − 4 (sourceOffset đã gồm phần đầu bị nuốt, phải lùi lại)',
      argvCat.includes('atrim=start=3:end=27'), argvCat);
    check('atrim thứ hai lấy lát [4, 24) — SAU khi bao fade đã áp trên cả 24 s',
      argvCat.includes('atrim=start=4:end=24'), argvCat);
    check('fade-ra đo trên CẢ dải: st = 24 − 2 = 22, không phải 20 − 2 = 18',
      argvCat.includes('afade=t=out:st=22:d=2') && !argvCat.includes('afade=t=out:st=18'), argvCat);
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §2 — FILE THẬT
// ══════════════════════════════════════════════════════════════════════════════════════════

/** Dựng bản nháp highlight y hệt `HighlightPanel.dung()` — cùng thứ tự, cùng hàm, cùng hằng. */
function dungReel(tuLieu: VideoSegment[], luoi: number[], nhomId: string, nhacId: string) {
  const kho = ungVienTuClip(tuLieu);
  const b0 = chiSoVaoNhac({ bpm: BPM, tinCay: 1, nhip: luoi, nhipManh: [], thoiLuong: NHAC_GIAY }, 0);
  const soNhip = soNhipChoDoDai(luoi, b0, REEL_GIAY);
  const keHoach = keHoachNhip(soNhip, nhipToiDaVua(luoi, b0, soNhip, doanDaiNhat(kho)));
  const { moc, doDaiCanh } = raiTheoNhip(luoi, b0, keHoach);
  const ketQua = dungNhapHighlight(kho, moc, doDaiCanh, 20260829, { nhomId, nhacId });
  return { ...ketQua, b0, moc, doDaiCanh };
}

/** Mẫu PCM mono f32 của một file, đọc qua ffmpeg. Trả Float32Array — không nén, không đoán. */
async function docPcm(path: string, sr: number): Promise<Float32Array> {
  const raw = join(work, `pcm-${Math.random().toString(36).slice(2)}.f32`);
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-i', path, '-vn', '-ac', '1',
    '-ar', String(sr), '-f', 'f32le', raw]);
  const buf = readFileSync(raw);
  rmSync(raw, { force: true });
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
}

/** RMS của một cửa sổ [tu, den) giây. Thước duy nhất của phép «nhạc có bị hở ở mối nối không». */
function rms(pcm: Float32Array, sr: number, tu: number, den: number): number {
  const i0 = Math.max(0, Math.round(tu * sr));
  const i1 = Math.min(pcm.length, Math.round(den * sr));
  if (i1 <= i0) return 0;
  let tong = 0;
  for (let i = i0; i < i1; i += 1) tong += pcm[i] * pcm[i];
  return Math.sqrt(tong / (i1 - i0));
}

/** Một khung của file ra, đã giải mã ngược ra «nguồn nào, giây thứ mấy» — xem §2.1. */
interface KhungDoc {
  /** Giây trong FILE RA. */
  tRa: number;
  /** Giây trong NGUỒN: phần nguyên từ VAVG, phần lẻ từ YAVG. */
  tNguon: number;
  /** Số hiệu nguồn, suy từ UAVG (chỉ số trong `CB_NGUON`); −1 khi không khớp nguồn nào. */
  nguon: number;
}

/**
 * Đọc TỪNG KHUNG của file ra bằng `signalstats` — không dò chuyển cảnh, không đoán.
 *
 * `metadata=print` in ra một khối cho mỗi khung; ta chỉ lấy `pts_time`, `YAVG`, `UAVG`. Đây là
 * phép đo, và nó đo được tới cỡ 1 ms (nhiễu encode ~0,005 YAVG ÷ 7 đơn vị/giây).
 */
async function docKhung(path: string, cbNguon: readonly number[]): Promise<KhungDoc[]> {
  const { stdout } = await run(
    FFMPEG,
    ['-hide_banner', '-loglevel', 'error', '-i', path, '-vf', 'signalstats,metadata=print:file=-',
      '-an', '-f', 'null', '-'],
    { maxBuffer: 1 << 27 },
  );
  const ra: KhungDoc[] = [];
  let tRa = 0;
  let y = Number.NaN;
  let u = Number.NaN;
  let v = Number.NaN;
  const day = () => {
    if (Number.isFinite(y) && Number.isFinite(u) && Number.isFinite(v)) {
      let gan = -1;
      let tot = 12; // nửa khoảng cách nhỏ nhất giữa hai cb nguồn (110−60 = 50) — dư an toàn
      cbNguon.forEach((cb, i) => {
        const d = Math.abs(u - cb);
        if (d < tot) { tot = d; gan = i; }
      });
      ra.push({ tRa, tNguon: Math.round((v - 20) / 7) + (y - 16) / 210, nguon: gan });
    }
  };
  for (const dong of stdout.split('\n')) {
    const m = /^frame:\d+\s+pts:\S+\s+pts_time:([0-9.]+)/.exec(dong);
    if (m) { day(); tRa = Number.parseFloat(m[1]); y = Number.NaN; u = Number.NaN; v = Number.NaN; continue; }
    const my = /YAVG=([0-9.]+)/.exec(dong);
    if (my) { y = Number.parseFloat(my[1]); continue; }
    const mu = /UAVG=([0-9.]+)/.exec(dong);
    if (mu) { u = Number.parseFloat(mu[1]); continue; }
    const mv = /VAVG=([0-9.]+)/.exec(dong);
    if (mv) v = Number.parseFloat(mv[1]);
  }
  day();
  return ra;
}

/** Số hiệu nguồn nằm ở kênh `cb` — xem khối chú thích ở §2.1. */
const CB_NGUON = [60, 110, 200] as const;

async function phanFileThat(): Promise<void> {
  console.log('\n═══ §2 · FILE THẬT — sidecar ffmpeg sinh nguồn, dò nhịp bằng engine, render, ĐO\n');

  console.log('─── 2.1 · Sinh click track 120 BPM + 3 video nguồn (mỗi nguồn một màu)');
  const nhacPath = join(work, 'click120.wav');
  /* Click track: nền 110 Hz + xung 1400 Hz tắt dần mỗi 0,5 s — CÙNG công thức mà `nhip.py` ghi
     trong khối «nghiệm thu đầu-cuối» của nó, nên con số dò được ở dưới so được với số đo cũ. */
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
    `aevalsrc='0.25*sin(2*PI*110*t)+0.75*sin(2*PI*1400*t)*exp(-40*mod(t,${60 / BPM}))':d=${NHAC_GIAY}:s=48000`,
    '-ac', '1', nhacPath]);

  /* ══════════════════════════════════════════════════════════════════════════════════════
     NGUỒN TỰ KHAI MÌNH LÀ AI VÀ ĐANG Ở GIÂY THỨ MẤY — VÌ SAO KHÔNG DÙNG `select=gt(scene,…)`
     ══════════════════════════════════════════════════════════════════════════════════════
     Thử trước bằng dò-chuyển-cảnh: 3 nguồn màu phẳng, 10 mối nối, ffmpeg chỉ tìm ra **1** cú
     chuyển cảnh — hai mảnh liên tiếp lấy từ CÙNG một nguồn màu phẳng thì không có gì để dò.
     Một thước không nhìn thấy 9/10 mối nối là một thước nói dối theo hướng có lợi.

     Nên nguồn được dựng để KHUNG HÌNH TỰ KHAI ba điều, mỗi điều một kênh màu:

         cb  = số hiệu nguồn            (60 / 110 / 200 — cách nhau đủ xa để không lẫn)
         cr  = 20 + 7·floor(T)          giây NGUYÊN của nguồn
         lum = 16 + 210·(T − floor(T))  phần LẺ của giây

     Vì sao phải tách hai kênh cho một con số: bản đầu dùng MỘT thang `lum = 10 + 7·T` trải 30
     giây lên 219 mức luma, và encoder làm tròn luma của khung phẳng về SỐ NGUYÊN ⇒ độ phân
     giải của phép đo là 1/7 s = **143 ms ≈ 4,3 khung**. Đo được đúng −70,8 ms lặp lại ở nhiều
     mảnh — không phải cú cắt sai, mà là CÂY THƯỚC quá thô, và một cây thước thô hơn thứ nó đo
     thì mọi con số nó in ra đều vô nghĩa. Thang răng cưa 1 giây cho 210 mức ⇒ độ phân giải
     **4,8 ms ≈ 0,14 khung**, nhỏ hơn hẳn cái trần 1 khung mà phép nghiệm thu đặt ra. */
  const nguon: Array<{ path: string; name: string; dur: number }> = [];
  for (let i = 0; i < 3; i += 1) {
    const path = join(work, `src${i}.mp4`);
    /* Keyframe MỖI KHUNG (`-g 1`): reel này cắt ở mốc nhịp bất kỳ, và với copy-cut một GOP dài
       làm clip mở sớm tới cả giây — sai số ấy là sai số của chế độ cắt, không phải của nhạc, và
       trộn hai thứ vào một phép đo là cách chắc chắn nhất để không hiểu con số nào cả. */
    await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i',
      `color=c=black:s=320x180:r=${FPS}:d=30,` +
      `geq=lum='16+210*(T-floor(T))':cb='${CB_NGUON[i]}':cr='20+7*floor(T)',format=yuv420p`,
      '-f', 'lavfi', '-i', `sine=frequency=${300 + i * 200}:duration=30`,
      /* `h264_videotoolbox`: sidecar đóng gói 29/08 KHÔNG có libx264 (kiểm bằng `ffmpeg -encoders`;
         bản GPL v3 từ 31/08 thì có) — dùng encoder có trên CẢ HAI bản, chứ không giả định. */
      '-c:v', 'h264_videotoolbox', '-g', '1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path]);
    nguon.push({ path, name: `src${i}.mp4`, dur: 30 });
  }

  const probes = new Map<string, ProbeResult>();
  for (const s of nguon) probes.set(s.path, parseProbeOutput(await ffprobeText(buildProbeArgs(s.path)))!);
  check('3 nguồn 320×180@30 mở được, đều có tiếng',
    [...probes.values()].every((p) => p.video?.width === 320 && !!p.audio), JSON.stringify([...probes.values()].map((p) => p.video?.width)));

  console.log('\n─── 2.2 · Dò nhịp bằng CHÍNH engine (`engine/retouch/nhip.py`), không bằng lưới bịa');
  const pcmNhac = join(work, 'nhac-22050.f32');
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-i', nhacPath, '-ac', '1', '-ar', '22050', '-f', 'f32le', pcmNhac]);
  let luoi: number[] = [];
  let bpmDo = 0;
  let tinCay = 0;
  try {
    const py = `
import sys, json, numpy as np
sys.path.insert(0, ${JSON.stringify(NHIP_PY)})
from retouch.nhip import phan_tich
x = np.fromfile(${JSON.stringify(pcmNhac)}, dtype=np.float32)
print(json.dumps(phan_tich(x, 22050)))
`;
    const { stdout } = await run(PYTHON, ['-c', py], { maxBuffer: 1 << 26 });
    const kq = JSON.parse(stdout) as { bpm: number; tinCay: number; nhip: number[] };
    bpmDo = kq.bpm;
    tinCay = kq.tinCay;
    luoi = kq.nhip;
  } catch (e) {
    console.log(`  · engine không dò được (${String(e).slice(0, 80)}) — lùi về lưới đều 120 BPM.`);
  }
  if (luoi.length < 8) {
    /* SUY GIẢM, KHÔNG SẬP — đúng đường mà app đi khi engine chưa dậy (ô gõ tay BPM). Nói ra ở
       log để không ai đọc nhầm một lượt xanh của nhánh lùi thành một lượt xanh của nhánh chính. */
    luoi = luoiNhipDeu(BPM, 0, NHAC_GIAY);
    console.log('  · dùng lưới ĐỀU gõ tay (nhánh lùi) — phép dưới vẫn đo được, chỉ không nói gì về engine.');
  } else {
    check(`engine dò ra ${bpmDo.toFixed(3)} BPM (thật ${BPM}), tinCay ${tinCay.toFixed(3)}`,
      Math.abs(bpmDo - BPM) < 0.5 && tinCay > 0.5, `bpm=${bpmDo} tinCay=${tinCay}`);
    const lech = luoi.map((t) => Math.abs(t - Math.round(t / (60 / BPM)) * (60 / BPM)) * 1000);
    check('mốc engine dò lệch mốc THẬT ≤ 25 ms trên toàn bài',
      Math.max(...lech) <= 25, `lệch tối đa ${Math.max(...lech).toFixed(1)} ms`);
  }

  console.log('\n─── 2.3 · Dựng reel: một nhóm gộp, một bed — và ĐO kế hoạch xuất');
  const tuLieu: VideoSegment[] = nguon.map((_s, i) => ({
    id: `src-${i}`, tag: `Nguon ${i}`, sourceId: i === 0 ? undefined : `S${i}`,
    startTime: 0, endTime: 30, timelineStart: i * 30, isRetained: true,
  })) as VideoSegment[];
  const nhomId = 'gop-hl';
  const nhacId = 'music-hl';
  const reel = dungReel(tuLieu, luoi, nhomId, nhacId);
  check(`bản nháp có ${reel.clips.length} cảnh, tổng ${reel.tongDoDai.toFixed(3)} s`,
    reel.clips.length >= 6 && reel.tongDoDai > 0, JSON.stringify(reel.clips.length));
  check('mọi clip cùng MỘT nhóm gộp (⇒ MỘT file ra, không phải N mẩu rời)',
    reel.clips.every((c) => c.mergeGroupId === nhomId), 'có clip lạc nhóm');
  check('mọi clip mang bed (⇒ bed KHÔNG mồ côi, lỗi «nhạc không vào file nào» đã chết)',
    reel.clips.every((c) => (c.musicIds ?? []).includes(nhacId)), 'có clip không gắn nhạc');

  const bed: MusicTrack = {
    id: nhacId, title: 'click120', audioUrl: 'blob:x', sourcePath: nhacPath,
    startTime: 0, duration: reel.tongDoDai, sourceOffsetSec: luoi[reel.b0], sourceDurationSec: NHAC_GIAY,
    volume: 0.8, isMuted: false, fadeInSec: 1, fadeOutSec: 1.5,
  };
  const settings: RenderSettings = {
    mode: 'precise', container: 'mp4', outputDir: outDir, concurrency: 1, overwrite: true,
    encoder: 'h264', quality: 20, writeManifest: false,
  } as RenderSettings;
  const sources = nguon.map((s, i) => ({
    id: i === 0 ? 'MAIN' : `S${i}`,
    ref: { path: s.path, name: s.name, sizeBytes: 1 },
    probe: probes.get(s.path)!,
  }));
  const plan = buildExportPlan({
    segments: reel.clips, settings, sourceName: nguon[0].name,
    addIns: { overlays: [], musicTracks: [bed] },
    sourceDurationSec: 30, sources: sources as never,
  });
  check('kế hoạch ra ĐÚNG MỘT file (bản 3.5 ra 17 file rời)', plan.items.length === 1, `${plan.items.length} file`);
  const item = plan.items[0];
  check(`nhóm mang ${item.pieces?.length} mảnh, và KHÔNG mảnh nào mang lát nhạc riêng`,
    (item.pieces?.length ?? 0) >= 6 && (item.pieces ?? []).every((p) => (p.addIns?.music?.length ?? 0) === 0),
    JSON.stringify((item.pieces ?? []).map((p) => p.addIns?.music?.length)));
  check('nhóm mang ĐÚNG MỘT dải nhạc, dài đúng tổng reel, bắt đầu ở giây 0',
    item.bedMix?.length === 1 && Math.abs(item.bedMix[0].lengthSec - reel.tongDoDai) < 1e-6 && item.bedMix[0].atSec === 0,
    JSON.stringify(item.bedMix));
  // Ghi chú kế hoạch nay DỊCH tại chỗ (C-11, 05/09 đêm) — soi cả hai thứ tiếng để phép không xanh giả.
  check('không còn câu «not attached to any clip» / «chưa gắn vào clip nào» nào trong ghi chú',
    !plan.addInNotes.some((n) => n.includes('not attached to any clip') || n.includes('chưa gắn vào clip nào')), plan.addInNotes.join(' | '));

  console.log('\n─── 2.4 · Chạy ĐÚNG chuỗi lệnh của native.ts (cắt mảnh → concat → trộn cuối)');
  const tasks = toCutTasks(plan);
  const task = tasks[0];
  check('CutTask mang bedMix xuống engine', (task.bedMix?.length ?? 0) === 1, JSON.stringify(task.bedMix));

  /* CHÉP NGUYÊN VĂN đường `runMergedTask` — cùng tiền lệ verify-render-that.ts: đổi bên native.ts
     thì PHẢI đổi ở đây, vì hai bản kể hai chuyện là gate nói dối. */
  const chayNhom = async (id: string, beds: typeof task.bedMix, tenRa: string): Promise<string> => {
    const pieces = task.pieces!;
    const mustPrecise = true; // nhóm xuyên nguồn ⇒ ép precise cả nhóm (luật đã có)
    const manhPaths: string[] = [];
    for (const [i, piece] of pieces.entries()) {
      const outputPath = join(stageDir, `${id}-${String(i).padStart(3, '0')}.mp4`);
      await ffmpeg(buildCutArgs({
        inputPath: piece.inputPath ?? nguon[0].path, outputPath,
        start: piece.start, end: piece.end, mode: mustPrecise ? 'precise' : piece.mode,
        settings: { ...settings, overwrite: true }, probe: piece.probe ?? probes.get(nguon[0].path)!,
        /* CÙNG encoder cho MỌI mảnh của cả hai reel — quy tắc đồng nhất của concat copy
           (native.ts). Sidecar 29/08 không có libx264 (bản GPL v3 từ 31/08 thì có), nên hwEncoder là
           đường chạy được trên cả hai bản, và cũng đúng thứ `resolveHwEncoder` trả về trên máy Apple Silicon. */
        addIns: piece.addIns, hwEncoder: 'h264_videotoolbox',
      }));
      manhPaths.push(outputPath);
    }
    const listPath = join(stageDir, `${id}.txt`);
    writeFileSync(listPath, manhPaths.map((p) => `file '${p}'`).join('\n'));
    const raPath = join(outDir, tenRa);
    if (!beds || beds.length === 0) {
      await ffmpeg(buildConcatArgs(listPath, raPath));
      return raPath;
    }
    const noiPath = join(stageDir, `${id}-noi.mp4`);
    await ffmpeg(buildConcatArgs(listPath, noiPath));
    await ffmpeg(buildBedMixArgs({ inputPath: noiPath, outputPath: raPath, beds, hasSourceAudio: true }));
    return raPath;
  };

  const reelMoi = await chayNhom('moi', task.bedMix, 'reel-moi.mp4');

  /* REEL CŨ — đường bản 3.5 đi: nhạc băm theo MẢNH. Dựng bằng cách gọi lại plan với chính
     `resolveClipAddIns` cũ (bed cấp mảnh), tức đúng cái mã đã chạy trên máy Đại ca. */
  const planCu = buildExportPlan({
    segments: reel.clips.map((c) => ({ ...c, mergeGroupId: undefined })),
    settings, sourceName: nguon[0].name,
    addIns: { overlays: [], musicTracks: [bed] }, sourceDurationSec: 30, sources: sources as never,
  });
  check('ĐỐI CHỨNG dựng được: bỏ nhóm gộp ⇒ plan quay lại N file rời như bản 3.5',
    planCu.items.length === reel.clips.length, `${planCu.items.length} file`);
  const tasksCu = toCutTasks(planCu);
  const manhCu: string[] = [];
  for (const [i, tk] of tasksCu.entries()) {
    const outputPath = join(stageDir, `cu-${String(i).padStart(3, '0')}.mp4`);
    await ffmpeg(buildCutArgs({
      inputPath: tk.inputPath ?? nguon[0].path, outputPath, start: tk.start, end: tk.end,
      mode: 'precise', settings: { ...settings, overwrite: true },
      probe: tk.probe ?? probes.get(nguon[0].path)!, addIns: tk.addIns, hwEncoder: 'h264_videotoolbox',
    }));
    manhCu.push(outputPath);
  }
  const listCu = join(stageDir, 'cu.txt');
  writeFileSync(listCu, manhCu.map((p) => `file '${p}'`).join('\n'));
  const reelCu = join(outDir, 'reel-cu.mp4');
  await ffmpeg(buildConcatArgs(listCu, reelCu));

  console.log('\n─── 2.5 · ĐO FILE RA — (a) chuyển cảnh đúng nhịp · (b) nhạc liền mạch · (c) thời lượng');

  // ── (c) thời lượng ────────────────────────────────────────────────────────────────────────
  const probeMoi = parseProbeOutput(await ffprobeText(buildProbeArgs(reelMoi)))!;
  const probeNoi = parseProbeOutput(await ffprobeText(buildProbeArgs(join(stageDir, 'moi-noi.mp4'))))!;
  const motKhung = 1 / FPS;
  const soMoi = reel.clips.length - 1;
  /* TRẦN: 1 khung MỖI MỐI NỐI — cùng quy ước với `verify-render-that.ts`, và có căn cứ: mỗi mảnh
     precise đóng gói tròn số khung của riêng nó, nên sai số cộng dồn theo số mối chứ không phải
     một hằng số. Con số ĐO ĐƯỢC in thẳng vào nhãn: một hồi quy làm nó phình lên sẽ thấy ngay cả
     khi vẫn dưới trần. */
  const lechTong = Math.abs(probeMoi.durationSec - reel.tongDoDai);
  check(`(c) tổng ${probeMoi.durationSec.toFixed(3)} s vs kế hoạch ${reel.tongDoDai.toFixed(3)} s — lệch ${(lechTong * 1000).toFixed(1)} ms (trần ${soMoi} khung)`,
    lechTong <= soMoi * motKhung + 1e-3, `lệch ${(lechTong * 1000).toFixed(1)} ms`);
  /* BẤT BIẾN RIÊNG CỦA LƯỢT TRỘN CUỐI: nó `-c:v copy`, nên KHÔNG được đổi thời lượng hình một
     khung nào. Đây là phép canh «ai đó bỏ -c:v copy đi cho tiện» — thứ tsc không bao giờ thấy. */
  check(`(c) lượt trộn nhạc KHÔNG đụng tới hình: ${probeNoi.durationSec.toFixed(3)} s → ${probeMoi.durationSec.toFixed(3)} s`,
    Math.abs(probeMoi.durationSec - probeNoi.durationSec) <= motKhung + 1e-3,
    `lệch ${((probeMoi.durationSec - probeNoi.durationSec) * 1000).toFixed(1)} ms`);

  // ── (a) chuyển cảnh rơi đúng nhịp ─────────────────────────────────────────────────────────
  /* Mốc chuyển cảnh KỲ VỌNG trong file ra = tổng dồn độ dài các cảnh. Mỗi mốc ấy sinh từ chính
     mảng `nhip[]` (hiệu hai phần tử), nên phép này đo hai thứ cùng lúc: ffmpeg có thật sự cắt ở
     đó không, VÀ chỗ đó có nằm trên lưới nhịp không. */
  const mocKyVong: number[] = [];
  {
    let t = 0;
    for (const c of reel.clips.slice(0, -1)) {
      t += c.endTime - c.startTime;
      mocKyVong.push(t);
    }
  }
  const khung = await docKhung(reelMoi, CB_NGUON);
  check(`(a) đọc được ${khung.length} khung của reel, mỗi khung tự khai nguồn + giây gốc`,
    khung.length >= Math.floor(reel.tongDoDai * FPS) - 2, `${khung.length} khung`);
  /* MỐI NỐI = khung mà «giây trong nguồn» KHÔNG chạy tiếp đúng một khung, hoặc nguồn đổi. Ngưỡng
     0,15 s = 4,5 khung: rộng hơn hẳn nhiễu encode (~1 ms) và hẹp hơn hẳn khoảng cách hai cảnh
     (≥ 2 nhịp = 1 s), nên nó không thể bắt nhầm theo cả hai hướng. */
  const mocDo: number[] = [];
  for (let i = 1; i < khung.length; i += 1) {
    const doiNguon = khung[i].nguon !== khung[i - 1].nguon;
    const nhay = Math.abs(khung[i].tNguon - khung[i - 1].tNguon - motKhung) > 0.15;
    if (doiNguon || nhay) mocDo.push(khung[i].tRa);
  }
  check(`(a) đếm được ĐÚNG ${mocDo.length} mối nối, kỳ vọng ${mocKyVong.length}`,
    mocDo.length === mocKyVong.length, `đo ${mocDo.length} / kỳ vọng ${mocKyVong.length}`);
  let lechKhungMax = 0;
  for (const m of mocKyVong) {
    const gan = mocDo.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a), Number.POSITIVE_INFINITY);
    lechKhungMax = Math.max(lechKhungMax, Math.abs(gan - m) / motKhung);
  }
  check(`(a) mọi mối nối trong FILE RA lệch mốc nhịp ≤ 1 khung (đo ${lechKhungMax.toFixed(2)} khung)`,
    lechKhungMax <= 1.0, `lệch tối đa ${lechKhungMax.toFixed(2)} khung`);
  /* VÀ MẢNH ĐÚNG CHỖ CẮT: khung đầu mỗi mảnh phải khai đúng `startTime` của clip. Không có phép
     này thì «10 mối nối đúng chỗ» vẫn tương thích với một file ghép nhầm thứ tự mảnh. */
  {
    /* Khung ĐẦU của mỗi mảnh lấy từ chính các mối nối vừa ĐO, không từ tổng dồn kế hoạch: tổng
       dồn lệch dần theo số mối (44 ms trên 10 mối — xem phép (c) ngay trên), và tra khung theo
       một trục đã lệch là đo sai số của phép tra chứ không phải sai số của cú cắt. */
    const dauRa = [khung[0].tRa, ...mocDo];
    let lechVao = 0;
    let saiNguon = 0;
    for (const [i, c] of reel.clips.entries()) {
      if (i >= dauRa.length) break;
      const k = khung.find((f) => f.tRa >= dauRa[i] - 1e-9) ?? khung[0];
      lechVao = Math.max(lechVao, Math.abs(k.tNguon - c.startTime));
      const nguonMong = c.sourceId ? Number.parseInt(c.sourceId.slice(1), 10) : 0;
      if (k.nguon !== nguonMong) saiNguon += 1;
    }
    /* TRẦN 1 KHUNG, và nó là trần ĐÚNG chứ không phải trần rộng rãi: một mốc nhịp rơi vào giữa
       hai khung thì khung đầu tiên thật sự tồn tại là khung SAU nó — đo được toàn bộ sai số nằm
       trong [0; +29 ms], tức luôn LÀM TRÒN LÊN, đúng hành vi của một cú cắt frame-exact. Lệch âm
       (mảnh mở SỚM hơn mốc) sẽ đỏ, và đó chính là dấu hiệu của một cú copy-cut nhảy về keyframe. */
    check(`(a) mỗi mảnh mở đúng chỗ cắt trong nguồn (lệch tối đa ${(lechVao * 1000).toFixed(0)} ms ≤ 1 khung)`,
      lechVao <= motKhung + 1e-3, `lệch ${(lechVao * 1000).toFixed(0)} ms`);
    /* Thứ tự mảnh trong file gộp: mảnh thứ i phải đến từ ĐÚNG nguồn của clip thứ i. Không có
       phép này thì «10 mối nối đúng chỗ» vẫn tương thích với một file ghép lộn thứ tự. */
    check('(a) mảnh thứ i trong file ra đến từ ĐÚNG nguồn của cảnh thứ i',
      saiNguon === 0, `${saiNguon} mảnh sai nguồn`);
  }
  const lechNhac = mocKyVong.map((m) => lechNhipMs(luoi, m + luoi[reel.b0]));
  check(`(a) mọi mốc cắt nằm TRÊN lưới nhịp (lệch tối đa ${Math.max(...lechNhac).toFixed(3)} ms)`,
    Math.max(...lechNhac) <= 1e-6, `lệch ${Math.max(...lechNhac)} ms`);
  check('đối chứng — thước lệch-nhịp có thật sự đo: dời mốc 0,12 s thì nó phải kêu',
    lechNhipMs(luoi, mocKyVong[0] + luoi[reel.b0] + 0.12) > 50,
    `thước im lặng: ${lechNhipMs(luoi, mocKyVong[0] + luoi[reel.b0] + 0.12)}`);

  // ── (b) nhạc liền mạch ────────────────────────────────────────────────────────────────────
  const SR = 48000;
  const pcmMoi = await docPcm(reelMoi, SR);
  const pcmCu = await docPcm(reelCu, SR);

  /* THƯỚC: RMS trong một cửa sổ ±25 ms quanh MỖI mối nối, chia cho RMS nền của cả bài. Một dải
     nhạc liên tục cho tỉ số quanh 1; một mối nối có khe priming AAC cho tỉ số tụt hẳn. Cửa sổ
     25 ms vì đó là cỡ của khe priming (1024 mẫu ở 48 kHz ≈ 21 ms) — hẹp hơn thì bắt trượt, rộng
     hơn thì khe bị pha loãng vào phần có tiếng và biến mất khỏi con số. */
  const nen = rms(pcmMoi, SR, 2, reel.tongDoDai - 3);
  const doHo = (pcm: Float32Array) => {
    let thapNhat = Number.POSITIVE_INFINITY;
    const nenRieng = rms(pcm, SR, 2, reel.tongDoDai - 3) || 1e-9;
    for (const m of mocKyVong) thapNhat = Math.min(thapNhat, rms(pcm, SR, m - 0.025, m + 0.025) / nenRieng);
    return thapNhat;
  };
  const hoMoi = doHo(pcmMoi);
  const hoCu = doHo(pcmCu);
  console.log(`  · RMS nền reel mới ${nen.toFixed(4)} — hõm sâu nhất ở mối nối: MỚI ${hoMoi.toFixed(3)} · CŨ ${hoCu.toFixed(3)}`);
  check(`(b) reel MỚI: không mối nối nào hụt tiếng (hõm sâu nhất ${hoMoi.toFixed(3)} ≥ 0,5 lần nền)`,
    hoMoi >= 0.5, `hõm ${hoMoi.toFixed(3)}`);
  check(`ĐỐI CHỨNG ĐỎ — reel CŨ (nhạc băm theo mảnh) hụt tiếng ở mối nối rõ hơn hẳn (${hoCu.toFixed(3)} < ${hoMoi.toFixed(3)})`,
    hoCu < hoMoi, `cũ ${hoCu.toFixed(3)} vs mới ${hoMoi.toFixed(3)} — thước không phân biệt được hai đường`);

  /* THƯỚC THỨ HAI, độc lập với thước trên: so MẪU với chính file nhạc gốc. Nhạc trong reel phải
     là nhạc gốc × 0,8 (volume), lệch nhau đúng hai đoạn fade. Đo bằng tương quan chuẩn hoá trên
     khúc GIỮA (bỏ 3 s đầu và 3 s cuối để tránh vùng fade). Reel mới trộn cả tiếng gốc của video
     nên tương quan không thể bằng 1 — nhưng nó phải cao hơn hẳn reel cũ, và đó là điều cần đo. */
  const goc = await docPcm(nhacPath, SR);
  const tuongQuan = (pcm: Float32Array, tu: number, den: number): number => {
    const i0 = Math.round(tu * SR);
    const i1 = Math.min(Math.round(den * SR), pcm.length, goc.length - Math.round(luoi[reel.b0] * SR));
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = i0; i < i1; i += 1) {
      const a = pcm[i];
      const b = goc[i + Math.round(luoi[reel.b0] * SR)];
      sxy += a * b; sxx += a * a; syy += b * b;
    }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  };
  const rMoi = tuongQuan(pcmMoi, 3, reel.tongDoDai - 3);
  const rCu = tuongQuan(pcmCu, 3, reel.tongDoDai - 3);
  console.log(`  · tương quan với nhạc GỐC trên khúc giữa: MỚI ${rMoi.toFixed(4)} · CŨ ${rCu.toFixed(4)}`);
  check(`(b) reel MỚI khớp nhạc gốc theo MẪU (r = ${rMoi.toFixed(4)} ≥ 0,80)`, rMoi >= 0.8, `r=${rMoi.toFixed(4)}`);
  check(`ĐỐI CHỨNG ĐỎ — reel CŨ lệch pha nhạc gốc rõ rệt (r = ${rCu.toFixed(4)} < ${rMoi.toFixed(4)})`,
    rCu < rMoi - 0.02, `cũ ${rCu.toFixed(4)} vs mới ${rMoi.toFixed(4)}`);
}


// ══════════════════════════════════════════════════════════════════════════════════════════
// §3 · TAY NẮM FADE CỦA DẢI NHẠC — KÉO XONG PHẢI NGHE THẤY (lỗi ③ của Đại ca, 04/09 chiều)
// ══════════════════════════════════════════════════════════════════════════════════════════
// Nguyên văn: «Layer audio có núm đầu và cuối để kéo chỉnh tăng/giảm mượt âm lượng, nhưng khi
// kéo không có tác động đến âm lượng thực tế.»
//
// KHẢO SÁT 04/09 CHIỀU ĐI HẾT BỐN CHẶNG, VÀ CHỈ MỘT CHẶNG SAI. Ba chặng sau chỗ vẽ đều đúng và
// §3 này ghim cả ba lại để chúng đừng lặng lẽ hỏng: cú kéo ghi vào store qua `updateMusicTrack`
// (A1), `musicSteps` dựng `afade` đúng số giây (A2), và file ra thật sự nhỏ tiếng ở hai đầu (B).
// Chặng SAI là chặng ĐẦU — chỗ lane đọc con số ra để vẽ: `MusicClip` mặc định `?? 1` trong khi
// `musicSteps`, `fadeGain` của khung xem trước, bảng «Nhạc» và con dấu đều mặc định `?? 0`. Bed
// không có trường fade (mọi dự án lưu trước hôm có fade) do đó được VẼ một dốc 1 giây mà file ra
// và tai nghe không có fade nào — hình hứa nhiều hơn tiếng. Phép A0 canh đúng chỗ ấy.
//
// ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (sửa vào mã rồi hoàn nguyên):
//   · trả `?? 1` vào `MusicClip`                        ⇒ A0 đỏ
//   · bỏ `patch(...)` khỏi `handleFadeIn`               ⇒ A1 + A2 đỏ
//   · bỏ hai dòng `afade` khỏi `musicSteps`             ⇒ A2 + B đỏ
async function fadeThat(): Promise<void> {
  console.log('\n─── §3 · fade của dải nhạc: kéo → store → argv → BIÊN ĐỘ file ra (lỗi ③)');

  // ── A · CỬA VÀO: tay nắm trên lane, chuột thật, store thật ────────────────────────────────
  const { moMoiTruong, keoTha } = await import('./dom-that');
  const { win } = moMoiTruong();
  const g: any = globalThis;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  win.HTMLMediaElement.prototype.pause = () => {};
  win.HTMLMediaElement.prototype.load = () => {};
  g.HTMLMediaElement = win.HTMLMediaElement;
  win.Element.prototype.scrollTo = function () {};
  win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
  win.cancelAnimationFrame = (id: any) => clearTimeout(id);
  g.requestAnimationFrame = win.requestAnimationFrame;
  g.cancelAnimationFrame = win.cancelAnimationFrame;
  Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
  Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { zoomToPixelsPerSecond } = await import('../../src/cut/components/Timeline/zoom');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');

  const tick = () => new Promise((r) => setTimeout(r, 0));
  const nhip = async () => { await tick(); await tick(); };

  const NG = { path: join(work, 'v-fade.mp4'), name: 'v-fade.mp4', sizeBytes: 1 };
  const CLIP_GIAY = 20;
  const NHAC = join(work, 'nhac-fade.wav');

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();

  const dungBan = async (fade: { fadeInSec?: number; fadeOutSec?: number }) => {
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe({ durationSec: CLIP_GIAY, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never);
    const sourceId = useStore.getState().sources[0].id;
    useStore.setState({
      segments: [{
        id: 'clip-1', tag: 'Clip 1', startTime: 0, endTime: CLIP_GIAY, timelineStart: 0,
        isRetained: true, overlayIds: [], musicIds: ['bed-1'], isSource: false, sourceId,
      }] as never,
      musicTracks: [{
        id: 'bed-1', title: 'nhac-fade.wav', audioUrl: 'blob:nhac-fade', sourcePath: NHAC,
        startTime: 0, duration: CLIP_GIAY, sourceOffsetSec: 0, sourceDurationSec: CLIP_GIAY,
        volume: 1, isMuted: false, ...fade,
      }] as never,
      undoStack: [], redoStack: [],
    });
    await nhip();
    for (let i = 0; i < 4 && useStore.getState().timelineZoom !== 100; i += 1) {
      useStore.getState().setTimelineZoom(100);
      await nhip();
    }
    return zoomToPixelsPerSecond(useStore.getState().timelineZoom);
  };

  const bed = () => useStore.getState().musicTracks[0] as any;
  const nub = (o: 'in' | 'out') => host.querySelector(`[data-fade-handle="${o}"]`) as HTMLElement | null;
  const soTrenNub = (o: 'in' | 'out') => Number(nub(o)?.getAttribute('aria-valuenow') ?? NaN);

  /* A0 · BED KHÔNG CÓ TRƯỜNG FADE — ca thường ngày, không phải ca hiếm: `projectSchema` chỉ gán
     khi số hợp lệ, nên mọi dự án lưu trước hôm có fade mở lại đều thế. Lane phải đọc CÙNG mặc
     định với người sẽ nung ra file, tức 0 giây. */
  await dungBan({});
  check('A0 · bed KHÔNG có trường fade ⇒ lane vẽ 0 s, y như thứ `musicSteps` sẽ làm (không hứa suông)',
    soTrenNub('in') === 0 && soTrenNub('out') === 0,
    `nub vẽ vào ${soTrenNub('in')} s / ra ${soTrenNub('out')} s`);

  /* A1 · KÉO THẬT. Chuỗi pointerdown → pointermove → pointerup của `dom-that`, đúng luật
     pointer-capture của trình duyệt. Kéo tay nắm VÀO sang phải 2 s và tay nắm RA sang trái 3 s. */
  const pps = await dungBan({ fadeInSec: 1, fadeOutSec: 1 });
  check('A1 · dàn cảnh: hai tay nắm fade có mặt trên dải nhạc', Boolean(nub('in')) && Boolean(nub('out')), 'không thấy [data-fade-handle]');
  keoTha(win, nub('in')!, 100, 100 + 2 * pps);
  await nhip();
  keoTha(win, nub('out')!, 500, 500 - 3 * pps);
  await nhip();
  const fadeVao = bed().fadeInSec;
  const fadeRa = bed().fadeOutSec;
  check('A1b · kéo tay nắm VÀO +2 s ⇒ store ghi 3 s (bắt nấc 0,25 s)', Math.abs(fadeVao - 3) < 1e-6, `fadeInSec = ${fadeVao}`);
  check('A1c · kéo tay nắm RA +3 s ⇒ store ghi 4 s', Math.abs(fadeRa - 4) < 1e-6, `fadeOutSec = ${fadeRa}`);

  /* A2 · CÙNG CON SỐ ẤY PHẢI ĐI TIẾP VÀO ARGV. Đọc từ STORE THẬT sau cú kéo, không dựng lại một
     bed bằng tay — một bed dựng tay chỉ chứng minh `musicSteps` chạy được, không chứng minh cú
     kéo nối được vào nó. */
  const segNay = useStore.getState().segments[0];
  const kq: any = resolveClipAddIns(segNay, {
    overlays: [], musicTracks: useStore.getState().musicTracks,
    attachedOverlayIds: new Set<string>(), attachedMusicIds: new Set(['bed-1']),
  } as never);
  const argvFade = buildCutArgs({
    inputPath: NG.path, outputPath: join(outDir, 'fade-co.mp4'), start: 0, end: CLIP_GIAY,
    mode: 'precise', settings: { mode: 'precise', container: 'mp4', outputDir: outDir, concurrency: 1, overwrite: true, encoder: 'h264', quality: 20, writeManifest: false } as never,
    addIns: kq.addIns, hwEncoder: 'h264_videotoolbox',
  } as never).join(' ');
  check(`A2 · argv mang \`afade=t=in:st=0:d=${fadeVao}\` — đúng số giây vừa kéo`,
    argvFade.includes(`afade=t=in:st=0:d=${fadeVao}`), argvFade.slice(argvFade.indexOf('afade') - 40, argvFade.indexOf('afade') + 90));
  check(`A2b · và \`afade=t=out\` bắt đầu ở ${CLIP_GIAY - fadeRa} s, dài ${fadeRa} s`,
    argvFade.includes(`afade=t=out:st=${CLIP_GIAY - fadeRa}:d=${fadeRa}`), argvFade.slice(argvFade.lastIndexOf('afade') - 10, argvFade.lastIndexOf('afade') + 60));

  root.unmount();
  host.remove();

  // ── B · CỬA RA: RENDER THẬT rồi ĐO BIÊN ĐỘ. Không tin argv, đo file. ──────────────────────
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', `color=c=blue:s=320x240:r=${FPS}:d=${CLIP_GIAY}`, '-f', 'lavfi',
    '-i', `anullsrc=r=48000:cl=stereo:d=${CLIP_GIAY}`,
    '-c:v', 'h264_videotoolbox', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', NG.path]);
  /* Sóng sin biên độ HẰNG — thước duy nhất đọc được «hai đầu có bị vuốt nhỏ không» mà không phải
     đoán: mọi chênh lệch RMS giữa đầu/đuôi và khúc giữa là do `afade`, không do nội dung nhạc. */
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', `sine=f=440:r=48000:d=${CLIP_GIAY}`, NHAC]);

  const SR = 8000;
  const renderVoiFade = async (vao: number, ra: number, ten: string): Promise<Float32Array> => {
    const seg: any = { id: 'clip-1', tag: 'Clip 1', startTime: 0, endTime: CLIP_GIAY, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: ['bed-1'], isSource: false };
    const track: any = { id: 'bed-1', title: 'n.wav', audioUrl: 'blob:n', sourcePath: NHAC, startTime: 0, duration: CLIP_GIAY, sourceOffsetSec: 0, sourceDurationSec: CLIP_GIAY, volume: 1, isMuted: false, fadeInSec: vao, fadeOutSec: ra };
    const r: any = resolveClipAddIns(seg, { overlays: [], musicTracks: [track], attachedOverlayIds: new Set<string>(), attachedMusicIds: new Set(['bed-1']) } as never);
    const ra_ = join(outDir, ten);
    await ffmpeg(buildCutArgs({
      inputPath: NG.path, outputPath: ra_, start: 0, end: CLIP_GIAY, mode: 'precise',
      settings: { mode: 'precise', container: 'mp4', outputDir: outDir, concurrency: 1, overwrite: true, encoder: 'h264', quality: 20, writeManifest: false } as never,
      addIns: r.addIns, hwEncoder: 'h264_videotoolbox',
    } as never));
    return docPcm(ra_, SR);
  };

  const pcmPhang = await renderVoiFade(0, 0, 'fade-khong.mp4');
  const pcmFade = await renderVoiFade(fadeVao, fadeRa, 'fade-co.mp4');
  const dauPhang = rms(pcmPhang, SR, 0.2, 0.4);
  const dauFade = rms(pcmFade, SR, 0.2, 0.4);
  const giuaFade = rms(pcmFade, SR, CLIP_GIAY / 2 - 0.5, CLIP_GIAY / 2 + 0.5);
  const cuoiFade = rms(pcmFade, SR, CLIP_GIAY - 0.5, CLIP_GIAY - 0.2);
  console.log(`  · RMS: không fade đầu ${dauPhang.toFixed(4)} · có fade đầu ${dauFade.toFixed(4)} giữa ${giuaFade.toFixed(4)} đuôi ${cuoiFade.toFixed(4)}`);

  check(`B1 · fade vào ${fadeVao} s làm 0,2–0,4 s ĐẦU nhỏ đi ≥ 5 lần (${dauPhang.toFixed(4)} → ${dauFade.toFixed(4)})`,
    dauFade * 5 < dauPhang, `đầu phẳng ${dauPhang.toFixed(4)} vs đầu fade ${dauFade.toFixed(4)}`);
  check(`B2 · fade ra ${fadeRa} s làm 0,3 s CUỐI nhỏ đi ≥ 5 lần so với khúc giữa (${giuaFade.toFixed(4)} → ${cuoiFade.toFixed(4)})`,
    cuoiFade * 5 < giuaFade, `giữa ${giuaFade.toFixed(4)} vs đuôi ${cuoiFade.toFixed(4)}`);
  /* ĐỐI CHỨNG NGƯỢC: khúc GIỮA không được đụng tới — một «fade» hoá ra là vặn nhỏ cả dải thì hai
     phép trên vẫn xanh mà nhạc thì hỏng. */
  const giuaPhang = rms(pcmPhang, SR, CLIP_GIAY / 2 - 0.5, CLIP_GIAY / 2 + 0.5);
  check(`B3 · [đối chứng ngược] khúc GIỮA không đổi (${giuaPhang.toFixed(4)} vs ${giuaFade.toFixed(4)})`,
    Math.abs(giuaFade - giuaPhang) < giuaPhang * 0.05, `${giuaPhang.toFixed(4)} → ${giuaFade.toFixed(4)}`);
  /* Và bed KHÔNG fade thì file ra không được có `afade` nào — nửa còn lại của A0. */
  check('B4 · bed không fade ⇒ đầu file vẫn to đúng bằng khúc giữa (không có afade lén)',
    Math.abs(dauPhang - giuaPhang) < giuaPhang * 0.05, `đầu ${dauPhang.toFixed(4)} vs giữa ${giuaPhang.toFixed(4)}`);
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §4 · BED ĐÃ DỜI + CÓ FADE — RENDER THẬT, ĐO BẰNG ffmpeg (mũi AUDIO-3, 04/09 tối)
// ══════════════════════════════════════════════════════════════════════════════════════════
// §3 ở trên đo fade THẬT — nhưng trên một bed `startTime: 0` dài đúng bằng clip, tức bed NẰM KHÍT
// CLIP. Đó là ca duy nhất mà hai công thức (khung xem trước · exporter) tình cờ khớp nhau, và là
// lý do vùng này hỏng đi hỏng lại: Đại ca DỜI dải rồi mới nghe, còn gate thì không bao giờ dời.
//
// §4 dời bed 3 giây rồi render thật, và đo BA điều trên chính file ra:
//   ① TIẾNG NẰM ĐÚNG CHỖ  — một tiếng bíp 1 s ở giây 5 của file phải rơi vào giây 8 của file ra;
//   ② DỐC ĐÚNG ĐƯỜNG      — RMS theo lát khớp bao fade `core/nhacMoc` trong sai số 8%;
//   ③ FADE KHÔNG BỐC HƠI  — đuôi bed thò khỏi clip vẫn phải nghe thấy dốc đi xuống.
//
// ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (hoàn nguyên `resolveClipAddIns` về luật nhị phân cũ «clip có chứa
// đuôi dải không ⇒ mới cho fade-ra»): ③ ĐỎ với RMS 19,0–20,0 s phẳng lì 0,0883 — đúng bằng khúc
// giữa, tức file giao cho khách không có một phần nghìn giây fade nào trong khi lane vẫn vẽ
// gradient và khung xem trước vẫn vuốt nhỏ.
async function bedDoiThat(): Promise<void> {
  console.log('\n─── §4 · bed ĐÃ DỜI + fade: render thật, đo chỗ nằm và dốc (lỗi ① + ② 04/09 tối)');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { mocNhac } = await import('../../src/cut/core/nhacMoc');

  const CLIP = 20;
  const DOI = 3;
  const NG = join(work, 'v-doi.mp4');
  const NHAC = join(work, 'nhac-doi.wav');

  // Video 20 s, không tiếng gốc cần thiết cho phép này (clip sẽ bị câm vì «tách tiếng»).
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', `color=c=blue:s=320x240:r=${FPS}:d=${CLIP}`, '-f', 'lavfi',
    '-i', `anullsrc=r=48000:cl=stereo:d=${CLIP}`,
    '-c:v', 'h264_videotoolbox', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', NG]);
  /* DẢI ĐO ĐƯỢC: sóng sin biên độ HẰNG suốt 20 s (đo dốc fade), cộng một tiếng BÍP 1 kHz to gấp
     ba ở đúng giây 5..6 của FILE (đo «tiếng nằm đúng chỗ»). Hai thước độc lập trên một file. */
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `sine=f=220:r=48000:d=${CLIP}`,
    '-f', 'lavfi', '-i', 'sine=f=1000:r=48000:d=1',
    '-filter_complex', '[1:a]adelay=5000,volume=3[bip];[0:a][bip]amix=inputs=2:normalize=0[a]',
    '-map', '[a]', NHAC]);

  const bed = {
    id: 'bed-doi', title: 'nhac-doi.wav', audioUrl: 'blob:nhac-doi', sourcePath: NHAC,
    startTime: DOI, duration: CLIP, sourceOffsetSec: 0, sourceDurationSec: CLIP,
    volume: 1, isMuted: false, fadeInSec: 2, fadeOutSec: 4,
  };
  const seg = {
    id: 'clip-1', tag: 'Clip 1', startTime: 0, endTime: CLIP, timelineStart: 0,
    isRetained: true, overlayIds: [], musicIds: ['bed-doi'], isSource: false, isMuted: true,
  };
  const r = resolveClipAddIns(seg as never, {
    overlays: [], musicTracks: [bed], attachedOverlayIds: new Set<string>(),
    attachedMusicIds: new Set(['bed-doi']),
  } as never) as never as { addIns: { music?: { fadeOutSec?: number }[] } };
  check('§4a fade-RA của bed dời (đuôi thò khỏi clip) KHÔNG bị xoá trước khi tới engine',
    (r.addIns.music?.[0]?.fadeOutSec ?? 0) === 4, `fadeOutSec = ${r.addIns.music?.[0]?.fadeOutSec}`);

  const OUT = join(outDir, 'bed-doi.mp4');
  await ffmpeg(buildCutArgs({
    inputPath: NG, outputPath: OUT, start: 0, end: CLIP, mode: 'precise',
    settings: { mode: 'precise', container: 'mp4', outputDir: outDir, concurrency: 1, overwrite: true, encoder: 'h264', quality: 20, writeManifest: false } as never,
    addIns: (r as never as { addIns: unknown }).addIns, hwEncoder: 'h264_videotoolbox',
  } as never));

  const SR = 8000;
  const pcm = await docPcm(OUT, SR);

  /* ① TIẾNG NẰM ĐÚNG CHỖ. Bíp ở giây 5 CỦA FILE nhạc, bed dời 3 s ⇒ phải nằm ở giây 8 CỦA FILE
     RA. Đo bằng cách quét cửa sổ 1 s và tìm đỉnh — không tra một chỗ đã biết, để một file lệch
     đi cũng chỉ ra được nó lệch bao nhiêu. */
  let dinh = -1;
  let dinhRms = 0;
  for (let t = 0; t <= CLIP - 1; t += 0.1) {
    const v = rms(pcm, SR, t, t + 1);
    if (v > dinhRms) { dinhRms = v; dinh = t; }
  }
  check(`§4b tiếng BÍP của giây 5 trong file nhạc rơi đúng giây ${5 + DOI} của file ra (đo ${dinh.toFixed(1)} s)`,
    Math.abs(dinh - (5 + DOI)) <= 0.2, `đỉnh ở ${dinh.toFixed(1)} s, đáng lẽ ${5 + DOI} s`);

  /* ② DỐC ĐÚNG ĐƯỜNG. So RMS từng lát 0,5 s với bao fade mà `core/nhacMoc` hứa — cùng hàm khung
     xem trước dùng để vặn `element.volume`. Chuẩn hoá theo lát giữa (bao fade = 1) để phép đo
     không phụ thuộc mức tuyệt đối của sóng sin. Bỏ vùng có bíp (7,5–9,5 s). */
  const chuan = rms(pcm, SR, 12, 12.5);
  let lechMax = 0;
  let lat = 0;
  const dong: string[] = [];
  for (let t = DOI + 0.25; t + 0.5 <= CLIP; t += 0.5) {
    if (t >= 7.4 && t <= 9.6) continue;
    const do_ = rms(pcm, SR, t, t + 0.5) / (chuan || 1e-9);
    const hua = mocNhac(bed, t + 0.25).amLuong;
    lat += 1;
    lechMax = Math.max(lechMax, Math.abs(do_ - hua));
    if (t < DOI + 2.5 || t > CLIP - 2) dong.push(`${t.toFixed(2)}→${do_.toFixed(3)}/${hua.toFixed(3)}`);
  }
  console.log(`  · đo/hứa ở hai đầu: ${dong.join(' ')}`);
  check(`§4c RMS file ra bám bao fade của \`core/nhacMoc\` tại ${lat} lát (lệch tối đa ${lechMax.toFixed(3)} ≤ 0,08)`,
    lechMax <= 0.08, `lệch ${lechMax.toFixed(3)}`);

  /* ③ ĐUÔI PHẢI ĐI XUỐNG. Bed dời 3 s nên fade-ra (bắt đầu ở giây 19 trên thước) chỉ vào được
     một góc trong clip — và chính cái góc ấy là thứ bản cũ xoá trắng. Đo hẳn hai lát cuối. */
  const lat19 = rms(pcm, SR, 19, 19.5) / (chuan || 1e-9);
  const lat195 = rms(pcm, SR, 19.5, 20) / (chuan || 1e-9);
  console.log(`  · hai lát cuối (chuẩn hoá): 19,0–19,5 s = ${lat19.toFixed(3)} · 19,5–20,0 s = ${lat195.toFixed(3)}`);
  check(`§4d đuôi ĐI XUỐNG thật: 19,5–20 s (${lat195.toFixed(3)}) < 19–19,5 s (${lat19.toFixed(3)}) < 0,99 — bản cũ cho 1,000 phẳng lì`,
    lat195 < lat19 - 0.02 && lat19 < 0.99, `${lat19.toFixed(3)} → ${lat195.toFixed(3)}`);
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §5 · BED CỦA NHÓM GỘP RƠI NGOÀI NHÓM — RENDER THẬT ĐƯỜNG NHÓM
// ══════════════════════════════════════════════════════════════════════════════════════════
// §4 canh đường CLIP (`resolveClipAddIns` → `buildCutArgs`). Đường NHÓM GỘP đi lối khác hẳn —
// `bedChoNhom` → `buildBedMixArgs` — và tới sáng 08/09 nó vẫn giữ luật nhị phân cũ mà 04/09 đã
// bỏ cho đường clip: «nhóm không chứa đầu bed ⇒ fadeIn 0 · không chứa cuối bed ⇒ fadeOut 0».
// Hai ca ấy KHÔNG hiếm — mọi nhóm có chuyển cảnh, và mọi nhóm highlight bỏ trống một ô nhịp
// (`dungNhapHighlight`), đều làm đuôi bed thò ra ngoài nhóm.
//
// §5 dựng một nhóm HAI mảnh có KHE HỞ 3 s (tổng file ra 10 s < 13 s bề rộng bed) rồi render
// THẬT qua đúng ba lệnh của `nhomGop.ts` (cắt mảnh → concat → trộn cuối), và đo trên file ra:
//   §5a ĐUÔI   — bed thò khỏi nhóm ở CUỐI: 5 s cuối phải trôi 1,000 → 0,375 theo `baoFade`;
//   §5b ĐẦU    — bed vào TRƯỚC nhóm: 4 s đầu phải leo 0,500 → 1,000, không vào đột ngột;
//   §5c CHỖ NẰM— bíp giây 5 của file nhạc phải rơi đúng giây 1 của file ra (đã cắt đầu 4 s),
//                kèm đối chứng cộng-đôi `sourceOffsetSec`: lệch 4 s là bíp biến mất khỏi file;
//   §5d BẤT BIẾN— nhóm khít bed ⇒ `headCutSec` 0 và argv vẫn ĐÚNG MỘT `atrim` như hôm qua.
//
// ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (mã `bedNhom.ts` bản cũ, luật nhị phân, 08/09):
//   §5a-1 · §5b-1 · §5d-1 ĐỎ (hàm thuần trả `fadeOutSec: 0`, `fadeInSec: 0`, không `headCutSec`)
//   §5a-2 ĐỎ — 6 lát cuối phẳng lì 0,999/1,000/1,001/1,000/1,000/1,000 trong khi bao fade hứa
//              0,750 → 0,438; lệch tối đa **0,563** (trần 0,08). Nhạc bị CHÉM ngang ở cuối reel.
//   §5b-2 ĐỎ — lát đầu 0,999 trong khi bao fade hứa 0,563; lệch tối đa **0,436**. Nhạc vào đột
//              ngột ở mức đầy, 4 giây dốc lên người dựng vừa kéo bị xoá trắng.
//   Tổng: 5 phép đỏ trên mã bản cũ, 69 xanh.
//   (§5c và §5d XANH cả trước lẫn sau — chúng canh «bản sửa không làm hỏng thứ đang chạy».)
async function bedNhomThat(): Promise<void> {
  console.log('\n─── §5 · bed nhóm gộp rơi NGOÀI nhóm: render thật đường nhóm (nợ N2, 08/09)');
  const { baoFade } = await import('../../src/cut/core/nhacMoc');

  const NG = join(work, 'v-nhom.mp4');
  const NHAC = join(work, 'nhac-nhom.wav');
  const SR = 8000;
  const setNhom: RenderSettings = {
    mode: 'precise', container: 'mp4', outputDir: outDir, concurrency: 1, overwrite: true,
    encoder: 'h264', quality: 20, writeManifest: false,
  } as RenderSettings;

  // Nguồn 15 s — hai mảnh của nhóm cắt ra từ đây, hình không mang thông tin nào cần đo.
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', `color=c=green:s=320x240:r=${FPS}:d=15`, '-f', 'lavfi',
    '-i', 'anullsrc=r=48000:cl=stereo:d=15',
    '-c:v', 'h264_videotoolbox', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', NG]);
  /* NHẠC 20 s: nền sin 220 Hz biên độ HẰNG 0,25 (đo dốc fade) + một bíp 1 kHz biên độ 0,7 ở
     đúng giây 5..6 của FILE (đo chỗ nằm). Biên độ cộng lại 0,95 — CỐ Ý dưới 1,0: một file nhạc
     bị kẹp đỉnh làm RMS của khúc bíp tụt xuống ngang khúc nền, và phép tìm đỉnh §5c sẽ chỉ vào
     một chỗ bất kỳ mà vẫn «xanh». */
  await ffmpeg(['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'sine=f=220:r=48000:d=20',
    '-f', 'lavfi', '-i', 'sine=f=1000:r=48000:d=1',
    '-filter_complex',
    '[0:a]volume=0.25[nen];[1:a]adelay=5000,volume=0.7[bip];[nen][bip]amix=inputs=2:normalize=0[a]',
    '-map', '[a]', NHAC]);

  /* CHÉP NGUYÊN VĂN ba lệnh của `nhomGop.ts` — cùng tiền lệ `chayNhom` ở §2.4: đổi bên engine
     thì PHẢI đổi ở đây, vì hai bản kể hai chuyện là gate nói dối. */
  const chayNhom5 = async (manh: readonly ManhNhom[], beds: unknown[], ten: string): Promise<string> => {
    const manhPaths: string[] = [];
    for (const [i, m] of manh.entries()) {
      const p = join(stageDir, `${ten}-${i}.mp4`);
      await ffmpeg(buildCutArgs({
        inputPath: NG, outputPath: p, start: m.timelineStart, end: m.timelineStart + m.doDai,
        mode: 'precise', settings: setNhom, hwEncoder: 'h264_videotoolbox',
      } as never));
      manhPaths.push(p);
    }
    const listPath = join(stageDir, `${ten}.txt`);
    writeFileSync(listPath, manhPaths.map((p) => `file '${p}'`).join('\n'));
    const noiPath = join(stageDir, `${ten}-noi.mp4`);
    await ffmpeg(buildConcatArgs(listPath, noiPath));
    const raPath = join(outDir, `${ten}.mp4`);
    await ffmpeg(buildBedMixArgs({
      inputPath: noiPath, outputPath: raPath, beds: beds as never, hasSourceAudio: true,
    }));
    return raPath;
  };

  /* NHÓM CÓ KHE HỞ 3 s: hai mảnh 5 s vẽ ở 0 và 8 trên thước ⇒ file ra dài 10 s, không phải 13.
     Đây đúng ca `soCanhBoQua > 0` của highlight, và cũng là hình dạng mà một nhóm có chuyển
     cảnh tạo ra (mảnh kế bắt đầu sớm hơn ⇒ tổng file ra ngắn hơn bề rộng trên thước). */
  const manhKhe: ManhNhom[] = [
    { timelineStart: 0, doDai: 5 },
    { timelineStart: 8, doDai: 5 },
  ];

  // ── §5a · ĐUÔI BED THÒ KHỎI NHÓM ────────────────────────────────────────────────────────
  const bedDuoi = { path: NHAC, startTime: 0, duration: 13, volume: 1, fadeInSec: 0, fadeOutSec: 8 };
  const dDuoi = bedChoNhom(manhKhe, bedDuoi)! as never as Record<string, number | undefined>;
  check('§5a-1 bed rộng 13 s trên nhóm ra 10 s: lát đúng 10 s, fade-RA 8 s KHÔNG bốc hơi, bao fade dựng trên cả 13 s',
    dDuoi.lengthSec === 10 && dDuoi.fadeOutSec === 8 && dDuoi.fullDurationSec === 13,
    JSON.stringify(dDuoi));

  const raDuoi = await chayNhom5(manhKhe, [dDuoi], 'nhom-duoi');
  const pcmDuoi = await docPcm(raDuoi, SR);
  const chuanDuoi = rms(pcmDuoi, SR, 1, 1.5);
  let lechDuoi = 0;
  let latDuoi = 0;
  const dongDuoi: string[] = [];
  for (let t = 0.25; t + 0.5 <= 10; t += 0.5) {
    if (t >= 4.4 && t <= 6.6) continue; // vùng có bíp — thước khác, không phải thước dốc
    const do_ = rms(pcmDuoi, SR, t, t + 0.5) / (chuanDuoi || 1e-9);
    const hua = baoFade(bedDuoi, t + 0.25);
    latDuoi += 1;
    lechDuoi = Math.max(lechDuoi, Math.abs(do_ - hua));
    if (t > 6.6) dongDuoi.push(`${t.toFixed(2)}→${do_.toFixed(3)}/${hua.toFixed(3)}`);
  }
  console.log(`  · §5a đo/hứa 5 lát cuối: ${dongDuoi.join(' ')}`);
  check(`§5a-2 RMS file ra bám bao fade tại ${latDuoi} lát (lệch tối đa ${lechDuoi.toFixed(3)} ≤ 0,08) — bản cũ phẳng lì 1,000, đo được lệch 0,563`,
    lechDuoi <= 0.08, `lệch ${lechDuoi.toFixed(3)}`);

  // ── §5b + §5c · ĐẦU BED NẰM TRƯỚC NHÓM ──────────────────────────────────────────────────
  /* Bed vẽ từ −4 s: nhóm nuốt mất 4 giây ĐẦU của nó. Bao fade vào 8 s dựng trên CẢ dải 17 s,
     nên khung đầu của file ra phải ở 4/8 = 0,500 rồi leo lên 1,000 sau 4 giây nữa. */
  const bedDau = { path: NHAC, startTime: -4, duration: 17, volume: 1, fadeInSec: 8, fadeOutSec: 0 };
  const dDau = bedChoNhom(manhKhe, bedDau)! as never as Record<string, number | undefined>;
  check('§5b-1 bed vào sớm 4 s: đọc từ giây 4 của file nhạc, fade-VÀO 8 s giữ nguyên, mang headCut 4 s cho engine cắt',
    dDau.sourceOffsetSec === 4 && dDau.atSec === 0 && dDau.lengthSec === 10 &&
    dDau.fadeInSec === 8 && dDau.headCutSec === 4 && dDau.fullDurationSec === 17,
    JSON.stringify(dDau));

  const raDau = await chayNhom5(manhKhe, [dDau], 'nhom-dau');
  const pcmDau = await docPcm(raDau, SR);
  const chuanDau = rms(pcmDau, SR, 6, 6.5);
  let lechDau = 0;
  let latDau = 0;
  const dongDau: string[] = [];
  for (let t = 0.25; t + 0.5 <= 10; t += 0.5) {
    if (t > 0.4 && t < 2.25) continue; // bíp rơi vào giây 1..2 của file ra — bỏ, đo ở §5c
    const do_ = rms(pcmDau, SR, t, t + 0.5) / (chuanDau || 1e-9);
    const hua = baoFade(bedDau, t + 0.25 + 4);
    latDau += 1;
    lechDau = Math.max(lechDau, Math.abs(do_ - hua));
    if (t < 4) dongDau.push(`${t.toFixed(2)}→${do_.toFixed(3)}/${hua.toFixed(3)}`);
  }
  console.log(`  · §5b đo/hứa mấy lát đầu: ${dongDau.join(' ')}`);
  check(`§5b-2 RMS file ra bám bao fade tại ${latDau} lát (lệch tối đa ${lechDau.toFixed(3)} ≤ 0,08) — bản cũ phẳng lì 1,000, đo được lệch 0,436`,
    lechDau <= 0.08, `lệch ${lechDau.toFixed(3)}`);

  /* §5c CHỖ NẰM — phép DUY NHẤT bắt được lỗi cộng đôi. `bedChoNhom` cộng `boDau` vào
     `sourceOffsetSec`, còn `musicSteps` lùi lại `− headCutSec`; hai phép phải triệt tiêu đúng.
     Quên một vế là cả dải nhạc dịch đi 4 giây — sai IM LẶNG, không exit code nào tố giác. */
  const dinhCua = (pcm: Float32Array): number => {
    let dinh = -1;
    let dinhRms = 0;
    for (let t = 0; t <= 9; t += 0.1) {
      const v = rms(pcm, SR, t, t + 1);
      if (v > dinhRms) { dinhRms = v; dinh = t; }
    }
    return dinh;
  };
  const dinhDau = dinhCua(pcmDau);
  check(`§5c bíp giây 5 của file nhạc rơi đúng giây 1 của file ra (5 − 4 s bị nhóm nuốt) — đo ${dinhDau.toFixed(1)} s`,
    Math.abs(dinhDau - 1) <= 0.2, `đỉnh ở ${dinhDau.toFixed(1)} s, đáng lẽ 1,0 s`);
  /* ĐỐI CHỨNG cho chính phép trên: cộng đôi `boDau` (offset 8 thay vì 4) ⇒ engine đọc
     music[8..18], bíp NẰM NGOÀI lát và phép tìm đỉnh phải chỉ đi chỗ khác. Không có đối chứng
     này thì «đỉnh ở 1,0 s» chỉ chứng minh phép đo chạy được, không chứng minh nó biết sai. */
  const raDoi = await chayNhom5(manhKhe, [{ ...dDau, sourceOffsetSec: 8 }], 'nhom-cong-doi');
  const dinhDoi = dinhCua(await docPcm(raDoi, SR));
  check(`§5c-đc cộng đôi 4 s ⇒ bíp biến mất khỏi file ra, đỉnh nhảy đi chỗ khác (đo ${dinhDoi.toFixed(1)} s)`,
    Math.abs(dinhDoi - 1) > 0.2, `đỉnh vẫn ở ${dinhDoi.toFixed(1)} s — phép §5c không biết sai`);

  // ── §5d · BẤT BIẾN: nhóm khít bed thì KHÔNG một byte argv nào đổi ────────────────────────
  const manhKhit: ManhNhom[] = [
    { timelineStart: 0, doDai: 5 },
    { timelineStart: 5, doDai: 5 },
  ];
  const dKhit = bedChoNhom(manhKhit, {
    path: '/m.wav', startTime: 0, duration: 10, volume: 0.8, fadeInSec: 1, fadeOutSec: 2,
  })! as never as Record<string, number | undefined>;
  check('§5d-1 nhóm không khe, bed khít trọn ⇒ headCut 0 và bao fade dài đúng bằng lát',
    (dKhit.headCutSec ?? 0) === 0 && dKhit.fullDurationSec === 10 &&
    dKhit.fadeInSec === 1 && dKhit.fadeOutSec === 2, JSON.stringify(dKhit));
  const argvKhit = buildBedMixArgs({
    inputPath: '/noi.mp4', outputPath: '/reel.mp4', beds: [dKhit] as never,
  }).join(' ');
  check('§5d-2 [bất biến] ca thường vẫn ĐÚNG MỘT atrim — bản sửa không đụng một byte nào của nó',
    (argvKhit.match(/atrim=/g) ?? []).length === 1, argvKhit);
}

/* ═══ §1.6 · DỰNG LẠI KHI BED CŨ NẰM TRÊN HÀNG TIẾNG KHOÁ (R05, 24/09) — ĐÚNG MỘT PHÉP ════════════════════
   «Dựng lại» = xoá bed lượt trước + thêm bed mới. Khoá hàng tiếng chặn cú xoá ở cửa store, nên nếu lượt dựng cứ
   đi tiếp là HAI bed cùng phát (đo 24/09) — thứ gate này sinh ra để chống: nhạc phải là MỘT dải. Phép chạy cả
   hai vế trong một: hàng KHOÁ ⇒ từ chối TRỌN (1 bed cũ, clip cũ, undo +0); hàng MỞ ⇒ thay (đúng 1 bed, là bed mới). */
async function dungLaiHangKhoa(): Promise<void> {
  console.log('\n─── 1.6 · dựng lại khi bed lượt trước nằm trên hàng tiếng KHOÁ (R05)');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { tracksMacDinh, TRACK_TIENG } = await import('../../src/cut/core/track');
  const st = () => useStore.getState();
  const bed = (id: string): MusicTrack => ({
    id, title: 'n.wav', audioUrl: 'blob:n', sourcePath: '/tmp/hl/n.wav', startTime: 0, duration: 8,
    sourceOffsetSec: 0, sourceDurationSec: 60, volume: 0.8, isMuted: false, fadeInSec: 0, fadeOutSec: 0,
  });
  const clip = (id: string, t0: number) =>
    ({ id, startTime: t0, endTime: t0 + 4, timelineStart: t0, tag: id, isRetained: true, overlayIds: [], musicIds: [] }) as VideoSegment;
  const lan = (khoa: boolean) => {
    st().clearAll();
    useStore.setState({
      segments: [clip('cu', 0)], musicTracks: [bed('bed-cu')], undoStack: [], redoStack: [],
      tracks: tracksMacDinh().map((tr) => (khoa && tr.id === TRACK_TIENG ? { ...tr, locked: true } : tr)),
    } as never);
    const u0 = st().undoStack.length;
    const ra = st().thayBanDungHighlight({ bedCu: 'bed-cu', clips: [clip('h1', 0), clip('h2', 4)], bed: bed('bed-moi') });
    return { ra, beds: st().musicTracks.map((m) => m.id), clips: st().segments.map((c) => c.id), undo: st().undoStack.length - u0 };
  };
  const k = lan(true);
  const m = lan(false);
  check('§1.6 hàng KHOÁ ⇒ từ chối trọn (1 bed cũ · clip cũ · undo +0); hàng MỞ ⇒ thay, ĐÚNG MỘT bed (bed mới), undo +1',
    k.ra === 'bedCuKhoa' && k.beds.join() === 'bed-cu' && k.clips.join() === 'cu' && k.undo === 0
      && m.ra === 'ok' && m.beds.join() === 'bed-moi' && m.clips.join() === 'h1,h2' && m.undo === 1,
    JSON.stringify({ khoa: k, mo: m }));
  st().clearAll();
}

async function main(): Promise<void> {
  console.log('\n═══ GATE HL-NHAC: cắt theo beat, nhạc là MỘT dải liền mạch ═══');
  phanThuan();
  await dungLaiHangKhoa();
  try {
    await run(FFMPEG, ['-version'], { maxBuffer: 1 << 20 });
    const { mkdirSync } = await import('node:fs');
    mkdirSync(outDir, { recursive: true });
    mkdirSync(stageDir, { recursive: true });
    await phanFileThat();
    await fadeThat();
    await bedDoiThat();
    await bedNhomThat();
  } catch (e) {
    // Sidecar vắng mặt là một câu trả lời hợp lệ trên máy chưa build; nói ra và ĐỎ, không im.
    failed += 1;
    console.log(`  ✗ §2 không chạy được — ${String(e).slice(0, 300)}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failed} phép đỏ\n`);
  process.exit(failed === 0 ? 0 : 1);
}

void main();
