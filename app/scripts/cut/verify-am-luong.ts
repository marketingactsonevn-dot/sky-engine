/**
 * GATE: CHUẨN ÂM LƯỢNG CẢ BĂNG — `loudnorm` HAI LƯỢT (mũi F5, 31/08/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐẠI CA NÊU CÁI GÌ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «hết cảnh mỗi bản giao một mức to nhỏ khác nhau». Thuốc là `loudnorm` HAI LƯỢT: lượt 1 đọc
 * hết reel để ĐO, lượt 2 nạp lại số đo và nắn bằng MỘT hệ số duy nhất (`linear=true`).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA LỖI GATE NÀY SINH RA ĐỂ BẮT, VÀ CHỈ MỘT TRONG BA LÀ NGHE RA ĐƯỢC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. **QUÊN `linear=true`.** Lượt hai chạy chế độ ĐỘNG: trên đoạn im lặng dài trước khi organ
 *      vào, nó bơm tiếng ồn nền lên rồi thụt xuống. `ebur128` đo lại VẪN RA −14 — con số đúng,
 *      băng hỏng. **Không phép đo nào bắt được, chỉ phép argv (§1.2) bắt được.**
 *   2. **HỎNG BỘ NĂM THAM SỐ SỐ ĐO.** Chỉ BỐN cái mang tiền tố `measured_`; cái thứ năm tên là
 *      `offset`. Đo thật 31/08 hai kiểu hỏng: gõ `measured_offset` thì ffmpeg TỪ CHỐI cả lệnh
 *      («Option not found», exit 8 — reel không ra file); còn BỎ QUÊN `offset` thì ffmpeg chạy
 *      êm, exit 0, và kết quả lệch đúng bằng con số ấy. §1.2 canh CẢ HAI: đúng bốn `measured_`
 *      VÀ có `:offset=`.
 *   3. **ĐẶT `loudnorm` TRƯỚC `amix`.** Đo tiếng gốc rồi ghi ra tiếng gốc CỘNG nhạc nền — con số
 *      nói dối. §1.3 ghim thứ tự trong chính chuỗi filter.
 *
 * Cộng một lỗi thứ tư, loại im lặng nhất: **lượt hai chạy KHI CHƯA ĐO** (một lượt trá hình hai
 * lượt). §1.4 đòi: không có số đo thì argv KHÔNG được chứa chữ `loudnorm` nào.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP NGHỊCH ĐÃ CHẠY THẬT (31/08 — luật repo: gate không chứng minh đỏ được là đồ trang trí)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   · Xoá `:linear=true` khỏi `matLoudnorm` (ffmpegArgs.ts) ⇒ gate ĐỎ 2 phép ở §1.2, và §2
 *     (`ebur128`) VẪN XANH — đúng như đoạn trên nói: chỉ argv bắt được lỗi này.
 *   · Đổi `:offset=` thành `:measured_offset=` ⇒ gate ĐỎ 2 phép ở §1.2 (đếm ra 5 `measured_`,
 *     và không còn `:offset=`); §2 thì chết hẳn vì ffmpeg exit 8 — đúng như đoạn trên đo.
 *   · Đổi `I=-14` thành `I=-20` ở nhánh `mang` ⇒ §2 đỏ (đo lại ra −20, ngoài ngưỡng ±0,5).
 *
 * Con số §2 đo được trên máy này: xem cuối log lúc chạy.
 *
 * Chạy: `npm run check:cut:amluong` (trong `app/`).
 */
import { execFile, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chonCongMangRoi } from '../cong-mang.mjs';

import {
  buildBedMixArgs,
  buildDoAmLuongArgs,
  docSoDoAmLuong,
} from '../../src/cut/engine/ffmpegArgs';
import type { NgoTronCuoi, SoDoAmLuong } from '../../src/cut/engine/ffmpegArgs';
import { argvTronNhacDaCan, duToanNhomGop } from '../../src/cut/engine/nhomGop';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { CutTask } from '../../src/cut/engine/types';
import { BOOST_TOI_DA, chiaGain } from '../../src/cut/core/khuechDai';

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

/** Số đo giả — hình dạng đúng như ffmpeg in ra, để §1 không cần chạy ffmpeg. */
const SO_DO_GIA: SoDoAmLuong = {
  i: '-27.31',
  tp: '-9.42',
  lra: '8.10',
  thresh: '-37.55',
  offset: '0.21',
};

function ngo(chuanAm: NgoTronCuoi['chuanAm'], coBed = true): NgoTronCuoi {
  return {
    inputPath: '/san/noi.mp4',
    outputPath: '/ra/reel.mp4',
    beds: coBed
      ? [
          {
            path: '/nhac/a.mp3',
            atSec: 0,
            lengthSec: 30,
            sourceOffsetSec: 0,
            volume: 0.6,
            fadeInSec: 1,
            fadeOutSec: 2,
          },
        ]
      : [],
    hasSourceAudio: true,
    chuanAm,
  };
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §1 — THUẦN: hình dạng argv. Không chạy ffmpeg, nên đây là phần luôn chạy được ở mọi máy.
// ══════════════════════════════════════════════════════════════════════════════════════════
function phanThuan(): void {
  console.log('\n═══ §1 · THUẦN — argv của hai lượt\n');

  console.log('─── 1.1 · LƯỢT ĐO: in JSON, không ghi một byte nào');
  {
    const argv = buildDoAmLuongArgs(ngo({ muc: 'mang' }));
    const chuoi = argv.join(' ');
    check(
      'có `print_format=json` (không có thì lượt 2 không có số để nạp)',
      chuoi.includes('loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json'),
      chuoi,
    );
    /* ĐO THẬT 31/08 với sidecar 8.1.2: cùng lệnh ở `-loglevel error` chạy xong sạch sẽ và KHÔNG
       in một chữ nào — `loudnorm` in bản JSON ở mức INFO. Đây là chỗ ghim lại phát hiện ấy. */
    check(
      'chạy ở `-loglevel info` — ở mức `error` ffmpeg KHÔNG in JSON (đo 31/08)',
      argv[argv.indexOf('-loglevel') + 1] === 'info',
      chuoi,
    );
    check('ghi ra `null`, không ra file', chuoi.endsWith('-f null -'), chuoi);
    check(
      'KHÔNG map hình — lượt đo không cần giải mã một khung nào',
      !chuoi.includes('-map 0:v'),
      chuoi,
    );
    check(
      'KHÔNG có `-c:v copy` / `-c:a aac` — không có gì để mã hoá',
      !chuoi.includes('-c:v') && !chuoi.includes('-c:a'),
      chuoi,
    );
    check('KHÔNG có `-y` (không ghi đè cái gì cả)', !argv.includes('-y'), chuoi);
  }

  console.log('\n─── 1.2 · LƯỢT GHI: `linear=true` + ĐÚNG BỐN `measured_` + `offset`');
  {
    const argv = buildBedMixArgs(ngo({ muc: 'mang', doDuoc: SO_DO_GIA }));
    const chuoi = argv.join(' ');

    // ĐÂY LÀ PHÉP QUAN TRỌNG NHẤT CỦA CẢ GATE. Quên `linear=true` là trả tiền hai lượt để nhận
    // đúng cái hỏng của một lượt, và `ebur128` vẫn ra −14 nên không phép đo nào tố giác.
    check('có `linear=true`', chuoi.includes(':linear=true:'), chuoi);

    const soMeasured = (chuoi.match(/measured_/g) ?? []).length;
    check(
      'ĐÚNG BỐN tham số `measured_` (cái thứ năm tên là `offset`)',
      soMeasured === 4,
      `đếm được ${soMeasured} — ${chuoi}`,
    );
    check(
      'tham số thứ năm là `:offset=`, KHÔNG phải `measured_offset`',
      chuoi.includes(':offset=0.21') && !chuoi.includes('measured_offset'),
      chuoi,
    );
    for (const [ten, gia] of [
      ['measured_I', SO_DO_GIA.i],
      ['measured_TP', SO_DO_GIA.tp],
      ['measured_LRA', SO_DO_GIA.lra],
      ['measured_thresh', SO_DO_GIA.thresh],
    ] as const) {
      check(`${ten} mang ĐÚNG chuỗi lượt đo in ra (${gia})`, chuoi.includes(`${ten}=${gia}`), chuoi);
    }
    check(
      'lượt ghi vẫn `-c:v copy` — hình không đụng một bit nào',
      chuoi.includes('-c:v copy'),
      chuoi,
    );
    check('lượt ghi ghi ra ĐÚNG file đích', argv[argv.length - 1] === '/ra/reel.mp4', chuoi);
  }

  console.log('\n─── 1.3 · `loudnorm` là MẮT CUỐI CÙNG, sau `amix`');
  {
    const chuoi = buildBedMixArgs(ngo({ muc: 'mang', doDuoc: SO_DO_GIA })).join(' ');
    const viTriAmix = chuoi.indexOf('amix=');
    const viTriNorm = chuoi.indexOf('loudnorm=');
    check('đồ thị CÓ `amix` (mẫu-số-0: phép dưới vô nghĩa nếu không)', viTriAmix !== -1, chuoi);
    check(
      '`loudnorm` đứng SAU `amix` — đo một thứ ghi một thứ là con số nói dối',
      viTriAmix !== -1 && viTriNorm > viTriAmix,
      chuoi,
    );
    check(
      'nhãn ra của `loudnorm` là nhãn được `-map` (không có mắt nào sau nó)',
      chuoi.includes('[anorm]') && chuoi.includes('-map [anorm]'),
      chuoi,
    );
    // ĐỐI CHỨNG: cùng đồ thị ấy khi TẮT chuẩn âm thì nhãn map phải quay về `[amix]`.
    const tat = buildBedMixArgs(ngo(null)).join(' ');
    check(
      'đối chứng — tắt chuẩn âm thì map lại là `[amix]`, không còn `anorm`',
      tat.includes('-map [amix]') && !tat.includes('anorm'),
      tat,
    );
  }

  console.log('\n─── 1.4 · CHƯA ĐO thì TUYỆT ĐỐI không có `loudnorm` (một lượt trá hình hai lượt)');
  {
    // `chuanAm` có mà `doDuoc` vắng = đường script và đường lui khi lượt đo hỏng. Một lượt
    // `loudnorm` không số đo là chế độ ĐỘNG — thà không chuẩn còn hơn chuẩn kiểu bơm ồn nền.
    const chuaDo = buildBedMixArgs(ngo({ muc: 'mang' })).join(' ');
    check('bật chuẩn âm nhưng chưa đo ⇒ argv KHÔNG chứa `loudnorm`', !chuaDo.includes('loudnorm'), chuaDo);
    const tat = buildBedMixArgs(ngo(null)).join(' ');
    check(
      'và argv ấy TRÙNG TỪNG BYTE với argv khi tắt hẳn chuẩn âm (không nhích một cờ nào)',
      chuaDo === tat,
      `${chuaDo}\n     ${tat}`,
    );
  }

  console.log('\n─── 1.5 · REEL KHÔNG CÓ NHẠC NỀN vẫn chuẩn được (cửa `beds.length === 0`)');
  {
    // Trước 31/08 `buildBedMixArgs` ném lỗi khi không có bed ⇒ nhóm không nhạc KHÔNG có lượt
    // cuối nào, tức không có chỗ nào cắm `loudnorm`. Đây là chỗ ghim cửa đã nới.
    const doArgv = buildDoAmLuongArgs(ngo({ muc: 'mang' }, false)).join(' ');
    check('không bed + chuẩn âm ⇒ vẫn dựng được LƯỢT ĐO', doArgv.includes('loudnorm='), doArgv);
    check('không bed ⇒ không `amix` (một nguồn âm thì trộn với ai)', !doArgv.includes('amix='), doArgv);
    const ghiArgv = buildBedMixArgs(ngo({ muc: 'mang', doDuoc: SO_DO_GIA }, false)).join(' ');
    check('không bed + có số đo ⇒ vẫn dựng được LƯỢT GHI', ghiArgv.includes('linear=true'), ghiArgv);
    // PHÉP NGHỊCH của chính cửa ấy: không bed VÀ không chuẩn âm thì vẫn phải ném như cũ.
    let nem = false;
    try {
      buildBedMixArgs(ngo(null, false));
    } catch {
      nem = true;
    }
    check('không bed VÀ không chuẩn âm ⇒ vẫn ném như trước 31/08', nem, 'không ném');
    // Và không có một mẫu âm nào (câm + tắt tiếng + không bed) thì cũng phải ném, chứ không
    // dựng `[0:a]` trên file câm — ffmpeg giết cả lệnh và câu lỗi không chỉ vào người gọi.
    let nemCam = false;
    try {
      buildBedMixArgs({ ...ngo({ muc: 'mang' }, false), hasSourceAudio: false });
    } catch {
      nemCam = true;
    }
    check('nguồn CÂM + không bed ⇒ ném, không dựng `[0:a]` trên file không có tiếng', nemCam, 'không ném');
  }

  console.log('\n─── 1.6 · Hai đích, hai chuỗi khác nhau — «cho đổi được» phải đo được');
  {
    const mang = buildDoAmLuongArgs(ngo({ muc: 'mang' })).join(' ');
    const phatsong = buildDoAmLuongArgs(ngo({ muc: 'phatsong' })).join(' ');
    check('đích mạng = `I=-14:TP=-1.5:LRA=11`', mang.includes('loudnorm=I=-14:TP=-1.5:LRA=11'), mang);
    check(
      'đích phát sóng = `I=-23:TP=-1.0:LRA=11` (trần của chính chuẩn R128)',
      phatsong.includes('loudnorm=I=-23:TP=-1.0:LRA=11'),
      phatsong,
    );
    check('hai đích ra hai argv khác nhau', mang !== phatsong, 'hai argv bằng nhau');
  }

  console.log('\n─── 1.7 · DÂY DẪN: ô trong hộp RENDER có thật sự tới được argv không');
  {
    /* CÁI BẪY NÀY CÓ TIỀN SỬ TRONG CHÍNH REPO NÀY (cửa `planAddIns`): hộp kiểm sáng
       lên mà file ra y hệt file cũ. Ở mũi F5 cửa ấy là `duToanNhomGop` — nó mới là chỗ quyết
       định có lượt đo hay không, và §1 phía trên gọi thẳng `buildDoAmLuongArgs` nên KHÔNG canh
       được đoạn dây từ `RenderSettings` xuống. Phép dưới đây đi từ THIẾT LẬP. */
    const task: CutTask = {
      id: 'nhom-1',
      outputName: 'REEL.mp4',
      start: 0,
      end: 20,
      mode: 'copy',
      pieces: [
        { start: 0, end: 10, mode: 'copy' },
        { start: 20, end: 30, mode: 'copy' },
      ],
    };
    const chung = {
      task,
      sourcePath: '/nguon/master.mp4',
      probe: null,
      stageDir: '/san',
      outputPath: '/ra/REEL.mp4',
      hwEncoder: null,
      sep: '/' as const,
    };
    const bat = duToanNhomGop({ ...chung, settings: { ...DEFAULT_RENDER_SETTINGS, chuanAmLuong: true } });
    const tat = duToanNhomGop({ ...chung, settings: { ...DEFAULT_RENDER_SETTINGS, chuanAmLuong: false } });

    check('mặc định của app là BẬT', DEFAULT_RENDER_SETTINGS.chuanAmLuong === true, 'mặc định tắt');
    check('bật ô ⇒ kế hoạch CÓ lượt đo', bat.argvDoAmLuong !== null, 'argvDoAmLuong null');
    check(
      'bật ô trên nhóm KHÔNG nhạc nền ⇒ vẫn nối vào sân tạm rồi ghi ra file đích (không có bước này thì không có chỗ nào cắm loudnorm)',
      bat.duongNoi !== null && bat.argvTronNhac !== null,
      JSON.stringify({ duongNoi: bat.duongNoi, coTron: bat.argvTronNhac !== null }),
    );
    check(
      'file nối trung gian nằm trong danh sách dọn sân tạm (không để lại rác)',
      bat.duongNoi !== null && bat.fileTam.includes(bat.duongNoi),
      JSON.stringify(bat.fileTam),
    );
    // PHÉP NGHỊCH: tắt ô ⇒ nhóm không nhạc quay về đúng hình dạng cũ, concat ghi thẳng ra đích.
    check(
      'PHÉP NGHỊCH — tắt ô ⇒ không lượt đo, không file nối, không lượt cuối nào',
      tat.argvDoAmLuong === null && tat.duongNoi === null && tat.argvTronNhac === null,
      JSON.stringify({ do: tat.argvDoAmLuong, noi: tat.duongNoi }),
    );
    // Và số đo nạp vào phải đi qua ĐÚNG kế hoạch ấy, không dựng lại một đồ thị khác.
    const daCan = argvTronNhacDaCan(bat, SO_DO_GIA).join(' ');
    check(
      'nạp số đo vào kế hoạch ⇒ argv lượt ghi mọc `linear=true` + số đo',
      daCan.includes('linear=true') && daCan.includes('measured_I=-27.31'),
      daCan,
    );
    check(
      'và nó ghi ra ĐÚNG file đích của task, đọc từ file nối trong sân tạm',
      daCan.endsWith('/ra/REEL.mp4') && daCan.includes(String(bat.duongNoi)),
      daCan,
    );
  }

  console.log('\n─── 1.8 · `docSoDoAmLuong`: đọc JSON, và TỪ CHỐI số đo không dùng được');
  {
    const that = `
[Parsed_loudnorm_0 @ 0x7664c1c600]
{
	"input_i" : "-41.75",
	"input_tp" : "-38.05",
	"input_lra" : "0.00",
	"input_thresh" : "-51.75",
	"output_i" : "-14.03",
	"normalization_type" : "dynamic",
	"target_offset" : "0.03"
}
[out#0/null @ 0x7664c1c180] video:0KiB audio:2250KiB
`;
    const doc = docSoDoAmLuong(that);
    check(
      'đọc đúng năm con số từ stderr thật của ffmpeg',
      doc?.i === '-41.75' &&
        doc?.tp === '-38.05' &&
        doc?.lra === '0.00' &&
        doc?.thresh === '-51.75' &&
        doc?.offset === '0.03',
      JSON.stringify(doc),
    );
    /* BĂNG IM LẶNG HOÀN TOÀN cho `-inf`. Nạp `-inf` vào lượt hai là ffmpeg từ chối cả lệnh và
       Đại ca mất luôn file ra — nên hàm phải trả `null` để người gọi bỏ chặng chuẩn âm. */
    check(
      '`-inf` ⇒ null (không nạp bừa vào lượt hai)',
      docSoDoAmLuong(that.replace('"-41.75"', '"-inf"')) === null,
      'trả về khác null',
    );
    check('không có JSON nào ⇒ null', docSoDoAmLuong('ffmpeg version 8.1.2\n') === null, 'khác null');
    check('JSON vỡ ⇒ null', docSoDoAmLuong('{ "input_i" : ') === null, 'khác null');
    check(
      'thiếu `target_offset` ⇒ null (bốn số không đủ, phải đủ năm)',
      docSoDoAmLuong(that.replace('"target_offset" : "0.03"', '"x" : "0.03"')) === null,
      'khác null',
    );
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §2 — CHẠY THẬT: dựng một file có đoạn TO và đoạn NHỎ, chạy hai lượt, đo lại bằng `ebur128`.
// ══════════════════════════════════════════════════════════════════════════════════════════
async function phanThat(): Promise<void> {
  console.log('\n═══ §2 · CHẠY THẬT — hai lượt trên một file có đoạn to đoạn nhỏ\n');

  const work = mkdtempSync(join(tmpdir(), 'am-luong-'));
  const nguon = join(work, 'reel.mp4');
  const ra = join(work, 'ra.mp4');

  try {
    /* BỘ THỬ: 24 s, ba đoạn — 8 s NHỎ (−30 dB), 8 s IM LẶNG, 8 s TO (−6 dB). Đây đúng hình dạng
       băng lễ mà spec mô tả (im lặng dài rồi organ vào), và là bộ thử mà một-lượt xử tệ. Hình là
       `testsrc` 320×180 cho nhẹ: lượt ghi `-c:v copy` nên hình chỉ cần TỒN TẠI. */
    await run(
      FFMPEG,
      [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=15:duration=24',
        '-f', 'lavfi', '-i',
        'sine=frequency=220:duration=24:sample_rate=48000,' +
          'volume=enable=\'lt(t,8)\':volume=0.03,' +
          'volume=enable=\'between(t,8,16)\':volume=0,' +
          'volume=enable=\'gt(t,16)\':volume=0.5',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-shortest', nguon,
      ],
      { maxBuffer: 1 << 26 },
    );

    const ngoThat: NgoTronCuoi = {
      inputPath: nguon,
      outputPath: ra,
      beds: [],
      hasSourceAudio: true,
      chuanAm: { muc: 'mang' },
    };

    // ── LƯỢT 1 ──────────────────────────────────────────────────────────────────────────────
    const bd = Date.now();
    const doArgv = buildDoAmLuongArgs(ngoThat);
    // JSON đi ra STDERR, không stdout — đúng chỗ `do_am_luong` (cut.rs) đọc.
    const { stderr } = await run(FFMPEG, doArgv, { maxBuffer: 1 << 26 }).catch(
      (e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }),
    );
    const giayDo = (Date.now() - bd) / 1000;
    const soDo = docSoDoAmLuong(stderr);
    check(
      'LƯỢT 1 đọc được số đo từ stderr của ffmpeg thật',
      soDo !== null,
      stderr.slice(-400),
    );
    if (!soDo) return;
    console.log(
      `      số đo: I=${soDo.i} TP=${soDo.tp} LRA=${soDo.lra} thresh=${soDo.thresh} offset=${soDo.offset}` +
        ` · lượt đo mất ${giayDo.toFixed(1)} s cho 24 s tiếng`,
    );

    // ── LƯỢT 2 ──────────────────────────────────────────────────────────────────────────────
    await run(FFMPEG, buildBedMixArgs({ ...ngoThat, chuanAm: { muc: 'mang', doDuoc: soDo } }), {
      maxBuffer: 1 << 26,
    });
    check('LƯỢT 2 ghi ra file thật', existsSync(ra), 'không có file ra');

    // ── ĐO LẠI ──────────────────────────────────────────────────────────────────────────────
    const { stderr: bao } = await run(
      FFMPEG,
      ['-hide_banner', '-nostats', '-i', ra, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
      { maxBuffer: 1 << 26 },
    ).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));

    const doI = Number(/I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/.exec(bao.slice(bao.lastIndexOf('Integrated')))?.[1]);
    const doTP = Number(/Peak:\s+(-?\d+(?:\.\d+)?)\s+dBFS/.exec(bao.slice(bao.lastIndexOf('True peak')))?.[1]);
    console.log(`      đo lại file ra: I=${doI} LUFS · true peak=${doTP} dBTP`);

    check(
      'file ra đo lại −14 ± 0,5 LUFS',
      Number.isFinite(doI) && Math.abs(doI - -14) <= 0.5,
      `đo được ${doI}`,
    );
    check('true peak ≤ −1,5 dBTP + 0,3 dung sai của bộ mã hoá AAC', Number.isFinite(doTP) && doTP <= -1.2, `đo được ${doTP}`);

    /* ĐỐI CHỨNG (mẫu-số-0): file NGUỒN phải KHÁC −14 rõ rệt, không thì phép trên không thể
       trượt — nó sẽ xanh kể cả khi cả chặng chuẩn âm bị gỡ bỏ. */
    const { stderr: baoGoc } = await run(
      FFMPEG,
      ['-hide_banner', '-nostats', '-i', nguon, '-af', 'ebur128', '-f', 'null', '-'],
      { maxBuffer: 1 << 26 },
    ).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));
    const gocI = Number(
      /I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/.exec(baoGoc.slice(baoGoc.lastIndexOf('Integrated')))?.[1],
    );
    console.log(`      đối chứng — file nguồn: I=${gocI} LUFS`);
    check(
      'đối chứng — file NGUỒN lệch khỏi −14 hơn 2 LU (nếu không, phép trên không thể trượt)',
      Number.isFinite(gocI) && Math.abs(gocI - -14) > 2,
      `nguồn đã sẵn ${gocI} LUFS`,
    );

    /* ── CÓ NHẠC NỀN: đồ thị `amix` + `loudnorm` phải CHẠY ĐƯỢC THẬT ──────────────────────────
       Phần trên chạy nhánh một nguồn âm. Nhánh có bed là nhánh dài hơn (thêm `[1:a]`, thêm
       `amix`, rồi mới tới `loudnorm`), và một nhãn gõ sai ở đó là ffmpeg chết chứ không phải
       một con số lệch — tức §1 (so chuỗi) KHÔNG bắt được. Đây là chỗ bắt. */
    const nhac = join(work, 'bed.m4a');
    const raNhac = join(work, 'ra-nhac.mp4');
    await run(
      FFMPEG,
      ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
        'sine=frequency=660:duration=24:sample_rate=48000,volume=0.2',
        '-c:a', 'aac', '-b:a', '192k', nhac],
      { maxBuffer: 1 << 26 },
    );
    const ngoNhac: NgoTronCuoi = {
      inputPath: nguon,
      outputPath: raNhac,
      beds: [
        { path: nhac, atSec: 0, lengthSec: 24, sourceOffsetSec: 0, volume: 0.5, fadeInSec: 1, fadeOutSec: 2 },
      ],
      hasSourceAudio: true,
      chuanAm: { muc: 'mang' },
    };
    const { stderr: doNhac } = await run(FFMPEG, buildDoAmLuongArgs(ngoNhac), {
      maxBuffer: 1 << 26,
    }).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));
    const soDoNhac = docSoDoAmLuong(doNhac);
    check('CÓ NHẠC NỀN — lượt đo chạy được qua `amix` và ra số đo', soDoNhac !== null, doNhac.slice(-400));
    if (soDoNhac) {
      await run(
        FFMPEG,
        buildBedMixArgs({ ...ngoNhac, chuanAm: { muc: 'mang', doDuoc: soDoNhac } }),
        { maxBuffer: 1 << 26 },
      );
      const { stderr: baoNhac } = await run(
        FFMPEG,
        ['-hide_banner', '-nostats', '-i', raNhac, '-af', 'ebur128', '-f', 'null', '-'],
        { maxBuffer: 1 << 26 },
      ).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));
      const iNhac = Number(
        /I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/.exec(baoNhac.slice(baoNhac.lastIndexOf('Integrated')))?.[1],
      );
      console.log(`      có nhạc nền — đo lại file ra: I=${iNhac} LUFS`);
      check(
        'CÓ NHẠC NỀN — file ra (tiếng gốc + bed) đo lại −14 ± 0,5 LUFS',
        Number.isFinite(iNhac) && Math.abs(iNhac - -14) <= 0.5,
        `đo được ${iNhac}`,
      );
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §3 — FC-04: ÂM LƯỢNG CỦA MỘT CLIP, ĐO TRÊN FILE XUẤT THẬT (06/09)
// ══════════════════════════════════════════════════════════════════════════════════════════
/**
 * Đại ca: «Âm lượng nghe khi preview VÀ TRONG FILE XUẤT phải đúng theo setting, không chỉ đổi
 * con số trên UI… kiểm một file xuất ngắn.»
 *
 * §1/§2 ở trên nói về `loudnorm` CẢ BĂNG — một chuyện khác hẳn. Đây là con núm «Âm lượng» của
 * MỘT clip trong inspector: `segment.amLuong` → `resolveClipAddIns` → `volume=` → file ra.
 * Nửa NGHE THỬ có gate riêng (`check:cut:tachtieng §13`); nửa FILE RA là đây, và nó đo bằng
 * `ebur128` chứ không đọc argv — argv đúng mà mắt lọc đứng sai chỗ trong đồ thị thì con số vẫn
 * sai, và chỉ phép đo mới tố giác.
 *
 * ĐỐI CHỨNG NẰM NGAY TRONG PHÉP: lượt 100 % và lượt 50 % chạy trên CÙNG một nguồn; hiệu hai số
 * đo phải là 20·log₁₀(0,5) = −6,02 dB. Một bản «sửa» bỏ quên mắt lọc cho ra hiệu 0 dB.
 */
async function phanClip(): Promise<void> {
  console.log('\n═══ §3 · FC-04 — âm lượng MỘT CLIP đi tới file xuất (đo bằng ebur128)\n');

  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const work = mkdtempSync(join(tmpdir(), 'am-luong-clip-'));
  const nguon = join(work, 'clip.mp4');

  try {
    /* Nguồn 6 s, tone 440 Hz mức ĐỀU — mức đều để hiệu hai lượt là hiệu của ĐÚNG hệ số volume,
       không lẫn với gate của `ebur128` trên đoạn im lặng. */
    await run(
      FFMPEG,
      ['-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=15:duration=6',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6:sample_rate=48000,volume=0.5',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-shortest', nguon],
      { maxBuffer: 1 << 26 },
    );

    const doI = async (duong: string): Promise<number> => {
      const { stderr } = await run(
        FFMPEG,
        ['-hide_banner', '-nostats', '-i', duong, '-af', 'ebur128', '-f', 'null', '-'],
        { maxBuffer: 1 << 26 },
      ).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));
      return Number(/I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/.exec(stderr.slice(stderr.lastIndexOf('Integrated')))?.[1]);
    };

    /** Xuất một clip 0…5 s với đúng con số mà inspector ghi vào `segment.amLuong`. */
    const xuat = async (amLuong: number | null, ten: string): Promise<string> => {
      const ra = join(work, ten);
      const segment = {
        id: 'c', startTime: 0, endTime: 5, timelineStart: 0, tag: 'C',
        isRetained: true, overlayIds: [], musicIds: [],
        ...(amLuong === null ? {} : { amLuong }),
      };
      const { addIns } = resolveClipAddIns(segment as never, null);
      await run(
        FFMPEG,
        buildCutArgs({
          inputPath: nguon, outputPath: ra, start: 0, end: 5, mode: 'copy',
          settings: { encoder: 'auto', quality: 20, overwrite: true },
          probe: null, addIns,
        }),
        { maxBuffer: 1 << 26 },
      );
      return ra;
    };

    const raGoc = await xuat(null, 'goc.mp4');
    const raNua = await xuat(0.5, 'nua.mp4');
    check('§3a 100 % và 50 % đều ghi ra file thật', existsSync(raGoc) && existsSync(raNua),
      `${existsSync(raGoc)} / ${existsSync(raNua)}`);
    const iGoc = await doI(raGoc);
    const iNua = await doI(raNua);
    const hieu = iNua - iGoc;
    console.log(`      100 % → I=${iGoc} LUFS · 50 % → I=${iNua} LUFS · hiệu ${hieu.toFixed(2)} dB (lý thuyết −6,02)`);
    check(
      `§3b file xuất ở 50 % nhỏ hơn file 100 % đúng 6,02 dB ± 0,4 (đo được ${hieu.toFixed(2)} dB)`,
      Number.isFinite(hieu) && Math.abs(hieu - -6.02) <= 0.4,
      `hiệu ${hieu}`,
    );

    /* MỨC TĂNG: 150 % phải TO HƠN, +3,52 dB. Đây là nửa mà khung xem thử KHÔNG nói được
       (`HTMLMediaElement.volume` kẹp ở 1,0), nên nếu không đo ở đây thì không đo ở đâu cả. */
    const raTang = await xuat(1.5, 'tang.mp4');
    const iTang = await doI(raTang);
    const hieuTang = iTang - iGoc;
    console.log(`      150 % → I=${iTang} LUFS · hiệu ${hieuTang.toFixed(2)} dB (lý thuyết +3,52)`);
    check(
      `§3c file xuất ở 150 % to hơn đúng 3,52 dB ± 0,4 (đo được ${hieuTang.toFixed(2)} dB)`,
      Number.isFinite(hieuTang) && Math.abs(hieuTang - 3.52) <= 0.4,
      `hiệu ${hieuTang}`,
    );

    /* ĐỐI CHỨNG «chỉ đối tượng được chỉnh đổi»: 100 % KHÔNG được dựng mắt lọc nào — clip phải
       còn nằm trên đường `-c copy`, không thì kéo về mặc định là một lần nén lại vô cớ (K15). */
    const { addIns: khong } = resolveClipAddIns(
      { id: 'c', startTime: 0, endTime: 5, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [] } as never,
      null,
    );
    check('§3d clip chưa chỉnh ⇒ addIns không mang `volume` (giữ đường copy)',
      khong?.volume === undefined, JSON.stringify(khong));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §4 — LUẬT CHIA HAI TẦNG (thuần). Gain > 100 % ở khung xem — audit §17.5-B, 06/09
// ══════════════════════════════════════════════════════════════════════════════════════════
/**
 * Một mức mong muốn (fader preview × âm lượng clip) được chia làm hai: phần thẻ media chịu được
 * (`volThe`, luôn ≤ 1) và phần DƯ cho `GainNode` (`boost`). Bất biến duy nhất, và là toàn bộ lý
 * do `core/khuechDai.ts` tồn tại: **`volThe × boost` phải bằng đúng mức mong muốn**.
 *
 * BA ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (06/09), mỗi cái chặn một đường hỏng riêng:
 *   · thay thân `chiaGain` bằng bản kẹp của vòng 4 (`{ volThe: Math.min(1, mong), boost: 1 }`)
 *     ⇒ **10 ĐỎ**: §4a (1,2 · 1,5 · 2) · §4d · §4f, và §5a/§5c ở cả 150 % lẫn 200 % cộng §5d —
 *     tức khung xem tụt về đúng mức 100 %. Chính xác cái bệnh Đại ca nghe thấy, trong gate.
 *   · bỏ lời gọi `datKhuechDai` trong `applyMute` của `VideoPlayer` ⇒ **2 ĐỎ** ở
 *     `check:cut:tachtieng §13⑨b/⑨c` (mắt xích store → đường áp).
 *   · để khe dự phòng của §5f rò tiếng (`muted: false`) ⇒ **1 ĐỎ**, lệch +4,40 dB.
 */
function phanChiaGain(): void {
  console.log('\n═══ §4 · luật chia hai tầng cho mức > 100 % (thuần)\n');
  const mau = [0, 0.25, 0.5, 0.75, 1, 1.2, 1.5, 2];
  for (const mong of mau) {
    const { volThe, boost } = chiaGain(mong);
    check(
      `§4a mong ${mong} ⇒ volThe ${volThe} × boost ${boost} = ${mong}`,
      Math.abs(volThe * boost - mong) < 1e-9,
      `volThe=${volThe} boost=${boost}`,
    );
  }
  check('§4b mọi mức ≤ 100 % ⇒ boost ĐÚNG BẰNG 1 (không dựng AudioContext nào)',
    mau.filter((m) => m <= 1).every((m) => chiaGain(m).boost === 1), 'có mức ≤1 mà boost ≠ 1');
  check('§4c mức ≤ 100 % giữ NGUYÊN con số của vòng 4 (`clamp(mong,0,1)`)',
    mau.filter((m) => m <= 1).every((m) => chiaGain(m).volThe === m), 'volThe lệch clamp cũ');
  check('§4d mức > 100 % ⇒ thẻ media chạm trần 1 và phần dư sang boost',
    chiaGain(1.5).volThe === 1 && chiaGain(1.5).boost === 1.5, JSON.stringify(chiaGain(1.5)));
  check('§4e 0 ⇒ câm thật (volThe 0) và boost 1, không có cú khuếch đại nào chờ sẵn',
    chiaGain(0).volThe === 0 && chiaGain(0).boost === 1, JSON.stringify(chiaGain(0)));
  check(`§4f số hỏng / âm / vượt trần ⇒ chặn ở ${BOOST_TOI_DA}, không ném`,
    chiaGain(Number.NaN).boost === 1 && chiaGain(-3).volThe === 0
      && chiaGain(99).boost === BOOST_TOI_DA,
    JSON.stringify([chiaGain(Number.NaN), chiaGain(-3), chiaGain(99)]));
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// §5 — NGHE THỬ vs FILE XUẤT: BỐN MỨC, CÙNG MỘT NGUỒN, CẢ HAI ĐO BẰNG `ebur128` (06/09)
// ══════════════════════════════════════════════════════════════════════════════════════════
/**
 * ĐẠI CA ĐÒI «NGHE/ĐO», KHÔNG PHẢI ASSERTION TRONG STORE. §3 ở trên đã đo nửa FILE XUẤT bằng
 * `ebur128`; nửa KHUNG XEM thì tới hôm nay chỉ có phép jsdom đọc `<video>.volume` — một con số,
 * không phải một mẫu tiếng. Mà đúng chỗ ấy là chỗ bệnh sống sót qua cả vòng 4: `volume` ghi đúng
 * 1,0 ở cả 100 % lẫn 150 % nên mọi phép «đọc thuộc tính» đều xanh trong khi hai mức nghe y hệt nhau.
 *
 * NÊN PHÉP NÀY GHI RA MỘT FILE TIẾNG THẬT TỪ CHÍNH ĐỒ THỊ NGHE THỬ, rồi đo nó bằng đúng
 * `ebur128` mà §3 đo file xuất. Trong Chrome thật (cùng cơ chế CDP trần của
 * `scripts/retouch/chrome/chay-ban-can.mjs` — không puppeteer):
 *
 *   `<video crossOrigin=anonymous>` → `createMediaElementSource` → `GainNode` →
 *   `MediaStreamAudioDestinationNode` → `MediaRecorder` → .webm → `ebur128`
 *
 * HAI ORIGIN, CÓ CHỦ Ý: trang ở `localhost:PORT_TRANG`, file ở `127.0.0.1:PORT_FILE` — đúng hình
 * dạng của bản cài (`tauri://localhost` đọc `asset://localhost`). Máy chủ file trả
 * `Access-Control-Allow-Origin` y như giao thức asset của Tauri 2.11. §5e tắt header ấy đi để
 * chứng minh phép đo có thật: không CORS ⇒ đồ thị trả về IM LẶNG, không phải «hơi nhỏ».
 *
 * `volThe`/`boost` của mỗi mức lấy từ CHÍNH `chiaGain` của app, không phải một bản chép tay —
 * nên hoàn tác cú sửa là bảng số này sập, chứ không phải một phép thử phải sửa theo.
 */
const CHROME_THEO_HE: Record<string, string> = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? '';
const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Bốn mức Đại ca nêu, cộng mốc 100 % làm gốc so sánh. dB lý thuyết = 20·log₁₀(mức). */
const BON_MUC = [0.5, 1, 1.5, 2];

async function phanNgheThu(): Promise<void> {
  console.log('\n═══ §5 · bốn mức × (khung xem | file xuất), cùng một nguồn, cùng `ebur128`\n');

  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const work = mkdtempSync(join(tmpdir(), 'am-luong-nghe-'));
  const nguon = join(work, 'tone.mp4');
  const donDep: (() => void)[] = [() => rmSync(work, { recursive: true, force: true })];

  try {
    /* Tone 440 Hz biên độ 0,2: mức 200 % cho 0,4 — còn cách trần 0 dBFS một quãng rộng, nên con
       số ở mức cao là con số của GAIN chứ không phải của một cú xén đỉnh ở bộ mã hoá. */
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=15:duration=12',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12:sample_rate=48000,volume=0.2',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-shortest', nguon], { maxBuffer: 1 << 26 });

    const doI = async (duong: string): Promise<number> => {
      const { stderr } = await run(
        FFMPEG, ['-hide_banner', '-nostats', '-i', duong, '-af', 'ebur128', '-f', 'null', '-'],
        { maxBuffer: 1 << 26 },
      ).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));
      return Number(/I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/
        .exec(stderr.slice(stderr.lastIndexOf('Integrated')))?.[1]);
    };

    // ─── nửa FILE XUẤT: cùng đường `resolveClipAddIns` → `volume=` mà §3 đã dùng ────────────
    const xuat = async (amLuong: number): Promise<number> => {
      const ra = join(work, `xuat-${Math.round(amLuong * 100)}.mp4`);
      const segment = {
        id: 'c', startTime: 1, endTime: 9, timelineStart: 0, tag: 'C',
        isRetained: true, overlayIds: [], musicIds: [],
        ...(amLuong === 1 ? {} : { amLuong }),
      };
      const { addIns } = resolveClipAddIns(segment as never, null);
      await run(FFMPEG, buildCutArgs({
        inputPath: nguon, outputPath: ra, start: 1, end: 9, mode: 'copy',
        settings: { encoder: 'auto', quality: 20, overwrite: true }, probe: null, addIns,
      }), { maxBuffer: 1 << 26 });
      return doI(ra);
    };

    // ─── nửa KHUNG XEM: Chrome thật, hai origin, ghi ra .webm rồi đo ─────────────────────────
    const media = readFileSync(nguon);
    /* BA CỔNG MẠNG HỎI HỆ, KHÔNG NƯỚNG CỨNG (12/09, mũi L).
       A hard-coded port fails whenever someone else holds it (this gate once died inside
       `check:tatca` with `EADDRINUSE 127.0.0.1:5402` while passing alone). A gate that goes red
       because of a neighbour is red at random, and a randomly red gate is worse than no gate
       (§P-9 of `docs/BAY-CHUNG.md`).
       `chonCongMangRoi` giữ nguyên con số quen khi nó rỗi (log vẫn dễ đọc), chỉ khi bận mới xin
       hệ cổng khác. Xem `scripts/cong-mang.mjs`. */
    const cangTrang = await chonCongMangRoi(Number(process.env.AMLUONG_PORT ?? 5402));
    const cangFile = await chonCongMangRoi(cangTrang + 1);
    const cdp = await chonCongMangRoi(Number(process.env.AMLUONG_CDP ?? 9346));
    const mucCuaTrang = BON_MUC.map((m) => ({ ten: String(m), ...chiaGain(m) }));

    const TRANG = `<!doctype html><meta charset=utf8><title>do-am-luong</title><body><script type=module>
const nghi = (ms) => new Promise(r => setTimeout(r, ms));
const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s); };
window.GHI = async (cfg) => {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  await ctx.resume();
  const el = document.createElement('video');
  if (cfg.coCors) el.crossOrigin = 'anonymous';
  el.src = cfg.url;
  document.body.appendChild(el);
  await new Promise((ok, no) => { el.oncanplay = ok;
    el.onerror = () => no(new Error('media ' + (el.error && el.error.code)));
    setTimeout(() => no(new Error('canplay quá hạn')), 20000); });
  const src = ctx.createMediaElementSource(el);
  const gain = ctx.createGain();
  const dest = ctx.createMediaStreamDestination();
  src.connect(gain); gain.connect(dest);
  el.volume = cfg.volThe; el.muted = false; gain.gain.value = cfg.boost;
  await el.play();
  await nghi(400);
  const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
  const manh = []; rec.ondataavailable = (e) => manh.push(e.data);
  const xong = new Promise((r) => { rec.onstop = r; });
  rec.start(); await nghi(cfg.msGhi); rec.stop(); await xong;
  el.pause(); await ctx.close();
  return b64(await new Blob(manh, { type: 'audio/webm' }).arrayBuffer());
};
/* HAI KHE HÌNH, MỘT CONTEXT — đúng hình dạng FC-09 lúc đổi nguồn giữa chừng: khe hoạt động mang
   hệ số, khe dự phòng CÂM nhưng VẪN nằm trong đồ thị (đã đấu thì không rút ra được). */
window.GHI2 = async (cfg) => {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  await ctx.resume();
  const dest = ctx.createMediaStreamDestination();
  const dungKhe = async (khe) => {
    const el = document.createElement('video');
    el.crossOrigin = 'anonymous'; el.src = cfg.url;
    document.body.appendChild(el);
    await new Promise((ok, no) => { el.oncanplay = ok;
      el.onerror = () => no(new Error('media ' + (el.error && el.error.code)));
      setTimeout(() => no(new Error('canplay quá hạn')), 20000); });
    const gain = ctx.createGain();
    ctx.createMediaElementSource(el).connect(gain).connect(dest);
    el.volume = khe.volThe; el.muted = khe.muted; gain.gain.value = khe.boost;
    await el.play();
    return el;
  };
  const els = [];
  for (const khe of cfg.khe) els.push(await dungKhe(khe));
  await nghi(400);
  const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
  const manh = []; rec.ondataavailable = (e) => manh.push(e.data);
  const xong = new Promise((r) => { rec.onstop = r; });
  rec.start(); await nghi(cfg.msGhi); rec.stop(); await xong;
  for (const el of els) el.pause();
  await ctx.close();
  return b64(await new Blob(manh, { type: 'audio/webm' }).arrayBuffer());
};
window.SAN = 1;
</script></body>`;

    const svTrang = createServer((_q, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(TRANG);
    });
    const svFile = createServer((q, res) => {
      // `khong-cors` = ĐỐI CHỨNG §5e: bỏ đúng một header, không đổi gì khác.
      const acao = !String(q.url).includes('khong-cors');
      res.writeHead(200, {
        'content-type': 'video/mp4',
        'content-length': String(media.length),
        'accept-ranges': 'bytes',
        ...(acao ? { 'access-control-allow-origin': '*' } : {}),
      });
      res.end(media);
    });
    await new Promise<void>((r) => { svTrang.listen(cangTrang, '127.0.0.1', r); });
    await new Promise<void>((r) => { svFile.listen(cangFile, '127.0.0.1', r); });
    donDep.push(() => { svTrang.close(); svFile.close(); });

    const hoSo = mkdtempSync(join(tmpdir(), 'am-luong-chrome-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const chrome = spawn(CHROME, [
      `--remote-debugging-port=${cdp}`, `--user-data-dir=${hoSo}`, '--no-first-run',
      '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
      '--disable-component-update', '--disable-sync', '--headless=new',
      /* KHÔNG `--mute-audio`: phép đo lấy mẫu ở `MediaStreamAudioDestinationNode`, nhưng một cờ
         tắt tiếng toàn trình là đúng loại thứ có quyền làm cả bảng số về 0 mà không ai hay. */
      '--autoplay-policy=no-user-gesture-required',
      `http://localhost:${cangTrang}/`,
    ], { stdio: ['ignore', 'ignore', 'ignore'], detached: true });
    donDep.push(() => {
      try { process.kill(-(chrome.pid as number), 'SIGKILL'); } catch { chrome.kill('SIGKILL'); }
    });

    type MucCdp = { type: string; url: string; webSocketDebuggerUrl?: string };
    let muc: MucCdp | undefined;
    for (let i = 0; i < 150 && !muc?.webSocketDebuggerUrl; i += 1) {
      await nghi(200);
      try {
        const ds = (await (await fetch(`http://127.0.0.1:${cdp}/json/list`)).json()) as MucCdp[];
        muc = ds.find((d) => d.type === 'page' && d.url.includes(String(cangTrang)));
      } catch { /* Chrome chưa mở cổng */ }
    }
    if (!muc?.webSocketDebuggerUrl) throw new Error('Chrome không mở trang đo');

    const ws = new WebSocket(muc.webSocketDebuggerUrl);
    donDep.push(() => ws.close());
    await new Promise<void>((ok, no) => {
      ws.addEventListener('open', () => ok(), { once: true });
      ws.addEventListener('error', () => no(new Error('WebSocket CDP không mở được')), { once: true });
    });
    let idLenh = 0;
    const dangCho = new Map<number, (m: Record<string, never>) => void>();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && dangCho.has(m.id)) { dangCho.get(m.id)?.(m); dangCho.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') {
        console.error('  [trang] ' + JSON.stringify(m.params.exceptionDetails).slice(0, 300));
      }
    });
    const goi = (method: string, params: unknown = {}): Promise<Record<string, never>> =>
      new Promise((ok) => {
        const id = ++idLenh;
        dangCho.set(id, ok);
        ws.send(JSON.stringify({ id, method, params }));
      });
    await goi('Runtime.enable');
    for (let i = 0; i < 150; i += 1) {
      const r = await goi('Runtime.evaluate', { expression: 'window.SAN === 1', returnByValue: true });
      if ((r as never as { result: { result: { value: boolean } } }).result.result.value) break;
      await nghi(200);
    }

    /** Ghi một lượt trong Chrome, đổ ra .webm trên đĩa, trả về đường dẫn. */
    const ghi = async (cfg: Record<string, unknown>, ten: string, ham = 'GHI'): Promise<string | null> => {
      const r = await goi('Runtime.evaluate', {
        expression: `window.${ham}(${JSON.stringify(cfg)}).catch(e => 'LOI:' + (e && e.message || e))`,
        awaitPromise: true, returnByValue: true, timeout: 120_000,
      }) as never as { result: { result: { value: string }; exceptionDetails?: unknown } };
      const v = r.result?.result?.value;
      if (typeof v !== 'string' || v.startsWith('LOI:')) {
        console.log(`      (lượt ${ten} không ghi được: ${String(v).slice(0, 120)})`);
        return null;
      }
      const duong = join(work, `${ten}.webm`);
      writeFileSync(duong, Buffer.from(v, 'base64'));
      return duong;
    };

    const url = `http://127.0.0.1:${cangFile}/tone.mp4`;
    const bang: { muc: string; xem: number; xuat: number; lyThuyet: string }[] = [];
    const xemI: Record<string, number> = {};
    const xuatI: Record<string, number> = {};
    for (const m of mucCuaTrang) {
      const f = await ghi({ url, coCors: true, volThe: m.volThe, boost: m.boost, msGhi: 5000 }, `xem-${m.ten}`);
      xemI[m.ten] = f ? await doI(f) : Number.NaN;
      xuatI[m.ten] = await xuat(Number(m.ten));
    }

    console.log('  mức   khung xem (LUFS)   file xuất (LUFS)');
    for (const m of mucCuaTrang) {
      console.log(`  ${(Number(m.ten) * 100).toFixed(0).padStart(4)}%  `
        + `${String(xemI[m.ten]).padStart(10)}        ${String(xuatI[m.ten]).padStart(10)}`
        + `   (volThe ${m.volThe} × boost ${m.boost})`);
    }

    console.log('\n  mức   Δ khung xem   Δ file xuất   lý thuyết');
    for (const m of mucCuaTrang) {
      const lt = 20 * Math.log10(Number(m.ten));
      const dXem = xemI[m.ten] - xemI['1'];
      const dXuat = xuatI[m.ten] - xuatI['1'];
      bang.push({ muc: m.ten, xem: dXem, xuat: dXuat, lyThuyet: lt.toFixed(2) });
      console.log(`  ${(Number(m.ten) * 100).toFixed(0).padStart(4)}%  `
        + `${dXem.toFixed(2).padStart(11)}   ${dXuat.toFixed(2).padStart(11)}   ${lt.toFixed(2).padStart(9)}`);
      check(
        `§5a ${Number(m.ten) * 100} % — KHUNG XEM lệch ${lt.toFixed(2)} dB so 100 % (đo ${dXem.toFixed(2)})`,
        Number.isFinite(dXem) && Math.abs(dXem - lt) <= 0.4, `Δ=${dXem}`,
      );
      check(
        `§5b ${Number(m.ten) * 100} % — FILE XUẤT lệch ${lt.toFixed(2)} dB so 100 % (đo ${dXuat.toFixed(2)})`,
        Number.isFinite(dXuat) && Math.abs(dXuat - lt) <= 0.4, `Δ=${dXuat}`,
      );
      check(
        `§5c ${Number(m.ten) * 100} % — KHUNG XEM và FILE XUẤT khớp nhau trong 0,4 dB `
          + `(lệch ${Math.abs(dXem - dXuat).toFixed(2)})`,
        Number.isFinite(dXem) && Number.isFinite(dXuat) && Math.abs(dXem - dXuat) <= 0.4,
        `xem=${dXem} xuat=${dXuat}`,
      );
    }

    /* §5d — ĐÂY LÀ PHÉP MÀ BẢN 2.7 TRƯỢT: 150 % và 100 % nghe GIỐNG HỆT nhau vì `element.volume`
       kẹp ở 1,0. Tách riêng khỏi §5a để khi nó đỏ thì đọc được ngay là bệnh cũ trở lại. */
    const d150 = xemI['1.5'] - xemI['1'];
    check(
      `§5d 150 % KHÔNG còn nghe y hệt 100 % ở khung xem (chênh ${d150.toFixed(2)} dB, bản 2.7 cho 0,00)`,
      Number.isFinite(d150) && d150 > 2, `Δ=${d150}`,
    );

    /* §5f — ĐỔI NGUỒN GIỮA CHỪNG (FC-09: hai thẻ `<video>`, một context). Khe dự phòng ĐÃ nằm
       trong đồ thị và không rút ra được — `createMediaElementSource` là cú một chiều — nên câu
       hỏi thật là: nó có im không. Ghi cả hai khe vào cùng một điểm ra rồi đo: mức phải bằng
       ĐÚNG lượt 150 % một khe. Khe câm rò tiếng ⇒ hai nguồn cộng lại ⇒ lệch lên ~3 dB và đỏ. */
    const fHaiKhe = await ghi({
      url, msGhi: 5000,
      khe: [
        { volThe: 0, boost: 1, muted: true },   // khe dự phòng: câm, vẫn trong đồ thị
        { volThe: 1, boost: 1.5, muted: false }, // khe hoạt động: 150 %
      ],
    }, 'hai-khe', 'GHI2');
    const iHaiKhe = fHaiKhe ? await doI(fHaiKhe) : Number.NaN;
    const lechKhe = iHaiKhe - xemI['1.5'];
    console.log(`      đổi nguồn giữa chừng: hai khe cùng context ⇒ I=${iHaiKhe} LUFS `
      + `(một khe 150 % là ${xemI['1.5']}, lệch ${lechKhe.toFixed(2)} dB)`);
    check(
      `§5f đổi nguồn giữa chừng — khe dự phòng đã trong đồ thị vẫn CÂM HẲN (lệch ${lechKhe.toFixed(2)} dB)`,
      Number.isFinite(lechKhe) && Math.abs(lechKhe) <= 0.4, `I=${iHaiKhe} vs ${xemI['1.5']}`,
    );

    /* §5e — ĐỐI CHỨNG «phép đo có thật, và bẫy CORS là có thật»: cùng file, cùng đồ thị, bỏ đúng
       một header ⇒ Web Audio trả về IM LẶNG. Đây là lý do đo được để bed nhạc và tiếng đã tách
       (thẻ `<audio>` không mang `crossOrigin`) KHÔNG được đấu vào đồ thị. */
    const fKhong = await ghi(
      { url: `http://127.0.0.1:${cangFile}/khong-cors/tone.mp4`, coCors: false, volThe: 1, boost: 1, msGhi: 3000 },
      'khong-cors',
    );
    const iKhong = fKhong ? await doI(fKhong) : Number.NaN;
    console.log(`      đối chứng CORS: không ACAO ⇒ I=${iKhong} LUFS (có ACAO ở 100 % là ${xemI['1']})`);
    check(
      '§5e media khác origin KHÔNG xin CORS ⇒ đồ thị IM LẶNG (bed nhạc/tiếng tách phải đứng ngoài)',
      !Number.isFinite(iKhong) || iKhong < xemI['1'] - 30, `I=${iKhong}`,
    );
  } finally {
    for (const f of donDep.reverse()) {
      try { f(); } catch { /* dọn thì không được ném */ }
    }
  }
}

phanThuan();
phanChiaGain();

const coSidecar = existsSync(FFMPEG);
if (!coSidecar) {
  console.log('\n═══ §2 · BỎ QUA — chưa có sidecar ffmpeg trên máy này\n');
}
const coChrome = coSidecar && CHROME !== '' && existsSync(CHROME);
if (coSidecar && !coChrome) {
  console.log('\n═══ §5 · BỎ QUA — không tìm thấy Chrome (đặt `CHROME_BIN`)\n');
}

(coSidecar
  ? phanThat().then(phanClip).then(() => (coChrome ? phanNgheThu() : undefined))
  : Promise.resolve()
).then(() => {
  console.log(
    failed === 0
      ? `\n✓ Chuẩn âm lượng cả băng — ${passed} phép thử xanh`
          + (coChrome ? ' (ffmpeg thật + khung xem đo trong Chrome)'
            : coSidecar ? ' (có phần chạy ffmpeg thật; §5 bỏ qua)' : ' (§1/§4 thuần; §2 bỏ qua)')
      : `\n✗ ${failed} phép ĐỎ / ${passed} xanh`,
  );
  process.exit(failed === 0 ? 0 : 1);
});
