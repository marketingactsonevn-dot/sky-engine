/**
 * GATE: SCRIPT XUẤT RA PHẢI CẮT ĐƯỢC NHÓM GỘP — VÀ CẮT RA ĐÚNG THỨ APP CẮT
 * (mũi SCRIPT, 29/08/2026).
 *
 *   npm run check:cut:scriptgop
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MÓN NỢ GATE NÀY ĐÒI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `buildExportScript` từ chối nhóm gộp từ 24/08 bằng câu «The script cannot cut merged groups
 * yet: {names}». Lời từ chối ấy đúng lúc viết — khi đó `buildScript` bỏ qua `pieces` và sinh
 * MỘT lệnh `-ss…-to` cấp task, ôm trọn khúc footage nằm giữa hai mảnh (4'40" trong ca thật).
 *
 * Rồi đợt 29/08 làm **reel highlight thành một nhóm gộp**. Tính năng mới rơi thẳng vào lời từ
 * chối cũ: Đại ca dựng reel xong, xuất script ra thì script không làm được, và cách duy nhất
 * nó gợi ý là đi gỡ gộp — tức phá chính cái reel.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐ CỤC — BA PHẦN, PHẦN SAU KHÔNG TIN PHẦN TRƯỚC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   §1 KHỚP TỪNG CHỮ (Node thuần): argv mà `engine/script.ts` in ra phải BẰNG argv mà
 *      `engine/native.ts` chạy — cùng token, cùng thứ tự, cùng số lượng — trừ ĐÚNG một thứ hai
 *      môi trường buộc phải khác: chỗ để sân tạm. Kèm phép PHÁ THỬ chứng minh cây thước này đỏ
 *      được.
 *   §2 CÚ PHÁP `.bat` (Node thuần): thoát ký tự, dấu ngăn `\`, CRLF, cách ghi file danh sách,
 *      cách dọn. Nợ Windows đang HOÃN nhưng script vẫn phải viết ĐÚNG.
 *   §3 FILE THẬT (ffmpeg SIDECAR đóng gói): dựng một reel nhỏ (3 mảnh + một nhạc nền), render
 *      bằng ĐƯỜNG APP, xuất script rồi CHẠY chính cái .sh ấy bằng `bash`, và ĐO hai file ra
 *      bằng máy — thời lượng, số mối nối, nhạc liên tục, và framemd5 + mẫu PCM để chứng minh
 *      script không cho ra một thứ KHÁC app. Kèm phép PHÁ THỬ: dựng lại đúng script kiểu CŨ
 *      (một dải liền) và chứng minh cây thước bắt được nó.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * §O — MÁY ĐẠI CA LÀ MÁY SẢN XUẤT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Không tải một byte nào từ mạng: video và nhạc đều do chính ffmpeg sidecar sinh tại chỗ. Mọi
 * thứ nằm trong một thư mục tạm, xoá ở cuối kể cả khi có phép đỏ. Mọi lệnh đều `await` — không
 * tiến trình nền nào sống sót qua gate. `bash` chạy script được cho `PATH` trỏ vào một thư mục
 * shim chứa symlink `ffmpeg` → sidecar, nên gate KHÔNG đụng tới ffmpeg hệ thống (máy này có thể
 * không có) và cũng không cài gì.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO §3 DÙNG CHẾ ĐỘ COPY, KHÔNG PHẢI PRECISE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Script CỐ TÌNH không mang `hwEncoder` (xem khối chú thích trong `engine/script.ts`): nó là
 * văn bản chạy trên một máy khác, nên nó phải rơi về libx264/libx265. Mà sidecar LGPL tới 31/08
 * KHÔNG có libx264 (bản GPL v3 nay thì có) — nên trên bản ấy một reel `precise` chết ở đây vì lý do của MÔI TRƯỜNG chứ
 * không phải vì lỗi. Reel copy là ca THẬT của highlight một-nguồn, chạy được ở cả hai đường, và
 * còn đo thêm được một bất biến nữa: nhóm all-copy phải Ở NGUYÊN all-copy (mảnh copy → concat
 * copy → trộn nhạc `-c:v copy`), tức hình không bị đụng một bit nào — chính là điều framemd5
 * dưới đây chứng minh.
 */
import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { argvNoiNhom, duToanNhomGop } from '../../src/cut/engine/nhomGop';
import { parseProbeOutput } from '../../src/cut/engine/ffmpegArgs';
import { buildProbeArgs } from './ffprobe-gate';
import { buildScript } from '../../src/cut/engine/script';
import type { CutTask } from '../../src/cut/engine/types';
import { buildExportPlan, buildExportScript, toCutTasks } from '../../src/cut/services/mediaExportService';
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

const work = mkdtempSync(join(tmpdir(), 'script-gop-'));

/* §1 và §2 là Node thuần — chúng luôn chạy. §3 cần sidecar ffmpeg, thứ chỉ có sau `npm run
   sidecars`; vắng thì BỎ QUA và NÓI RA, không im lặng cho xanh. Cùng đường mà
   `check:cut:render-that` đi, chỉ khác chỗ đặt điều kiện: ở đây gate vẫn chạy được hai phần ba,
   nên chặn cả gate ngoài package.json là vứt đi 29 phép thử không cần vứt. */
const CO_SIDECAR = existsSync(FFMPEG) && existsSync(FFPROBE);

// ══════════════════════════════════════════════════════════════════════════════════════════
// Bóc một dòng lệnh của script trở lại thành argv
// ══════════════════════════════════════════════════════════════════════════════════════════

/**
 * Bóc dấu nháy POSIX — phép NGƯỢC của `shQuote` trong `engine/script.ts`.
 *
 * Viết tay chứ không `split(' ')`: đường dẫn của Đại ca có khoảng trắng và dấu nháy đơn
 * (`Ảnh Raw demo`, `Cô dâu's`), và một phép tách ngây thơ sẽ biến một token thành hai rồi báo
 * «khớp» hay «lệch» về một thứ không có thật. Đúng ba luật của shell trong dấu nháy đơn: mọi
 * ký tự là văn bản cho tới dấu nháy đóng; `\'` ngoài nháy là một dấu nháy; khoảng trắng ngoài
 * nháy ngăn token.
 */
function tachSh(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let trongNhay = false;
  let daMo = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (trongNhay) {
      if (c === "'") trongNhay = false;
      else cur += c;
      continue;
    }
    if (c === "'") {
      trongNhay = true;
      daMo = true;
      continue;
    }
    if (c === '\\') {
      i += 1;
      cur += line[i] ?? '';
      daMo = true;
      continue;
    }
    if (c === ' ') {
      if (daMo) {
        out.push(cur);
        cur = '';
        daMo = false;
      }
      continue;
    }
    cur += c;
    daMo = true;
  }
  if (daMo) out.push(cur);
  return out;
}

/**
 * Bóc dấu nháy `cmd` — phép NGƯỢC của `batQuote`.
 *
 * Mọi đối số đều nằm trong `"…"` và không đối số nào chứa `"` (`sanitiseFileName` đã lột dấu ấy
 * từ lâu trước khi tới đây), nên một regex là đủ và ĐÚNG. `%%` → `%` là phép ngược của cú nhân
 * đôi mà `batQuote` làm.
 */
function tachBat(line: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) out.push(m[1].replace(/%%/g, '%'));
  return out;
}

/** Các dòng `ffmpeg …` của script, theo đúng thứ tự chúng sẽ chạy. */
function lenhFfmpeg(contents: string, isSh: boolean): string[][] {
  return contents
    .split(isSh ? '\n' : '\r\n')
    .filter((l) => l.startsWith('ffmpeg '))
    .map((l) => (isSh ? tachSh(l.slice(7)) : tachBat(l)));
}

/**
 * So hai danh sách argv TỪNG CHỮ, trả về câu tả chỗ lệch đầu tiên (rỗng = khớp).
 *
 * Trả câu tả thay vì boolean vì một phép «✗ argv lệch» không kèm chỗ lệch là một phép thử bắt
 * người đọc tự đi tìm — và người đọc sẽ tìm nhầm chỗ.
 */
function soArgv(a: string[][], b: string[][]): string {
  if (a.length !== b.length) return `số lệnh: app ${a.length} · script ${b.length}`;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].length !== b[i].length) {
      return `lệnh #${i + 1} số token: app ${a[i].length} · script ${b[i].length}\n    app:    ${a[i].join(' ')}\n    script: ${b[i].join(' ')}`;
    }
    for (let j = 0; j < a[i].length; j += 1) {
      if (a[i][j] !== b[i][j]) {
        return `lệnh #${i + 1} token #${j + 1}: app «${a[i][j]}» · script «${b[i][j]}»`;
      }
    }
  }
  return '';
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// Bộ dữ liệu thử — một nhóm gộp 3 mảnh + một dải nhạc
// ══════════════════════════════════════════════════════════════════════════════════════════

const NHOM = 'reel-1';
const NHAC_ID = 'bed-1';

/** Ba mảnh lấy từ ba chỗ XA NHAU trong nguồn — đúng hình dạng một reel highlight. */
const MOC: Array<[number, number]> = [
  [2, 5],
  [9, 12.5],
  [15, 18],
];

function manhReel(): VideoSegment[] {
  let tl = 0;
  return MOC.map(([s, e], i) => {
    const seg = {
      id: `m${i}`,
      tag: `M${i}`,
      timelineStart: tl,
      startTime: s,
      endTime: e,
      isRetained: true,
      mergeGroupId: NHOM,
      musicIds: [NHAC_ID],
      rawFileName: '',
    } as unknown as VideoSegment;
    tl += e - s;
    return seg;
  });
}

const TONG_GIAY = MOC.reduce((t, [s, e]) => t + (e - s), 0);

function catSettings(outDir: string): RenderSettings {
  return {
    mode: 'copy',
    container: 'mp4',
    outputDir: outDir,
    concurrency: 1,
    overwrite: true,
    encoder: 'h264',
    quality: 20,
    writeManifest: false,
  } as RenderSettings;
}

async function main(): Promise<void> {
  // ════════════════════════════════════════════════════════════════════════════════════════
  console.log('─── §1 · ARGV CỦA SCRIPT PHẢI BẰNG ARGV CỦA APP — TỪNG CHỮ');
  // ════════════════════════════════════════════════════════════════════════════════════════
  const nguonGia = { path: '/Video/Master Cut.mp4', name: 'Master Cut.mp4', sizeBytes: 10 ** 9 };
  const nhacGia: MusicTrack = {
    id: NHAC_ID,
    title: 'bed',
    audioUrl: 'blob:x',
    sourcePath: "/Nhac/O'Neill mix.m4a", // dấu nháy đơn CỐ TÌNH — đó là chỗ quoting hay chết
    startTime: 0,
    duration: TONG_GIAY,
    sourceOffsetSec: 4,
    sourceDurationSec: 120,
    volume: 0.8,
    isMuted: false,
    fadeInSec: 1,
    fadeOutSec: 1.5,
  } as MusicTrack;

  const outDirGia = '/Ra/clips';
  const settingsGia = catSettings(outDirGia);
  const planGia = buildExportPlan({
    segments: manhReel(),
    settings: settingsGia,
    sourceName: nguonGia.name,
    addIns: { overlays: [], musicTracks: [nhacGia] },
    sourceDurationSec: 20,
  });
  check('kế hoạch ra ĐÚNG MỘT file gộp, mang 3 mảnh và 1 dải nhạc',
    planGia.items.length === 1 && planGia.items[0].pieces?.length === 3 && planGia.items[0].bedMix?.length === 1,
    JSON.stringify({ items: planGia.items.length, pieces: planGia.items[0]?.pieces?.length, bed: planGia.items[0]?.bedMix?.length }));

  const taskGia = toCutTasks(planGia)[0];
  const raGia = `${outDirGia}/${taskGia.outputName}`;

  /* ĐƯỜNG APP — đúng những gì `engine/native.ts` sẽ chạy. Sân tạm và tên file danh sách lấy
     đúng khuôn Rust phát ra (`stage_merge_dir` + `stage_concat_list` với bộ đếm 6 chữ số). */
  const sanApp = `/private/var/folders/xx/T/scene-splitter-merge-4242`;
  const dsApp = `${sanApp}/concat-000000.txt`;
  const keApp = duToanNhomGop({
    task: taskGia,
    sourcePath: nguonGia.path,
    probe: null,
    settings: settingsGia,
    stageDir: sanApp,
    outputPath: raGia,
  });
  const argvApp: string[][] = [
    ...keApp.manh.map((m) => m.args),
    argvNoiNhom(keApp, dsApp, raGia),
    ...(keApp.argvTronNhac ? [keApp.argvTronNhac] : []),
  ];
  check('đường app: 3 lệnh cắt + 1 concat + 1 trộn nhạc = 5 lệnh', argvApp.length === 5,
    `${argvApp.length} lệnh`);

  /* ĐƯỜNG SCRIPT — cùng plan, nhưng đi qua `buildExportScript` → `buildScript`. */
  const sh = buildExportScript({
    source: nguonGia,
    segments: manhReel(),
    settings: settingsGia,
    addIns: { overlays: [], musicTracks: [nhacGia] },
    flavour: 'sh',
    sourcePath: nguonGia.path,
  });
  const argvSh = lenhFfmpeg(sh.contents, true);
  check('script .sh sinh ra ĐÚNG 5 lệnh ffmpeg, cùng số với đường app', argvSh.length === 5,
    `${argvSh.length} lệnh:\n${argvSh.map((a) => a.join(' ')).join('\n')}`);

  /* Chuẩn hoá ĐÚNG HAI thứ, và chỉ hai thứ — đó là toàn bộ phần hai môi trường buộc phải khác:
       · thư mục sân tạm (app xin của hệ điều hành, script đặt cạnh clip),
       · tên file danh sách concat (app do Rust đặt kèm bộ đếm, script tự đặt theo safeId).
     Mọi token còn lại — kể cả TÊN từng mảnh và tên file nối — phải trùng nguyên văn. */
  const sanScript = `${outDirGia}/_sky_gop_tmp`;
  const chuanHoa = (argv: string[][], san: string, tenDS: string): string[][] =>
    argv.map((lenh) =>
      lenh.map((t) => t.split(san).join('<SAN>').split(tenDS).join('<DANH-SACH>')),
    );
  const A = chuanHoa(argvApp, sanApp, 'concat-000000.txt');
  const B = chuanHoa(argvSh, sanScript, keApp.tenFileDanhSach);
  const lech = soArgv(A, B);
  check('ARGV KHỚP TỪNG CHỮ giữa đường app và đường script (chỉ chuẩn hoá sân tạm + tên file danh sách)',
    lech === '', lech);

  /* PHÁ THỬ — cây thước phải ĐỎ ĐƯỢC. Không có phép này thì «khớp từng chữ» ở trên có thể chỉ
     là một `soArgv` luôn trả rỗng, và không ai biết. Ba kiểu lệch, ba kiểu hỏng thật:
       · đổi một cờ  → đúng ca «ai đó sửa buildCutArgs một bên»
       · thêm lệnh   → đúng ca «script quên/thừa một thì»
       · đổi thứ tự  → đúng ca «trộn nhạc chạy trước concat» (file ra hỏng, exit 0) */
  {
    const doiCo = A.map((l) => [...l]);
    doiCo[0][doiCo[0].indexOf('copy')] = 'libx264';
    check('phá thử ①: đổi MỘT cờ ⇒ soArgv báo đỏ, và chỉ đúng chỗ ấy',
      soArgv(doiCo, B).includes('libx264'), soArgv(doiCo, B) || '(im lặng — thước hỏng)');
    check('phá thử ②: thiếu một lệnh ⇒ soArgv báo đỏ',
      soArgv(A.slice(0, -1), B).startsWith('số lệnh'), soArgv(A.slice(0, -1), B) || '(im lặng)');
    const daoThu = [...A];
    [daoThu[3], daoThu[4]] = [daoThu[4], daoThu[3]];
    check('phá thử ③: đảo thứ tự concat ↔ trộn nhạc ⇒ soArgv báo đỏ',
      soArgv(daoThu, B) !== '', '(im lặng — thứ tự ba thì không được canh)');
  }

  console.log('\n─── §1b · Hình dạng của chuỗi lệnh: ba thì, đúng chỗ ghi, đúng chỗ dọn');
  check('thì 1 — 3 mảnh ghi vào SÂN TẠM, không ghi thẳng thư mục xuất',
    argvSh.slice(0, 3).every((a) => a[a.length - 1].startsWith(`${sanScript}/`)),
    JSON.stringify(argvSh.slice(0, 3).map((a) => a[a.length - 1])));
  check('thì 1 — mảnh staging luôn `-y` dù cờ Overwrite của người dùng có thế nào',
    argvSh.slice(0, 3).every((a) => a[0] === '-y'), JSON.stringify(argvSh.map((a) => a[0])));
  check('thì 2 — concat demuxer `-safe 0 -c copy`, ghi vào file NỐI trong sân tạm (vì có nhạc)',
    argvSh[3].includes('concat') && argvSh[3].includes('-safe') &&
      argvSh[3][argvSh[3].length - 1] === `${sanScript}/${keApp.safeId}-noi.mp4`,
    argvSh[3].join(' '));
  check('thì 3 — trộn nhạc `-c:v copy`, ĐỌC file nối và GHI ra thư mục xuất (không đọc-ghi cùng file)',
    argvSh[4].includes('-c:v') && argvSh[4][argvSh[4].indexOf('-c:v') + 1] === 'copy' &&
      argvSh[4][argvSh[4].indexOf('-i') + 1] === `${sanScript}/${keApp.safeId}-noi.mp4` &&
      argvSh[4][argvSh[4].length - 1] === raGia,
    argvSh[4].join(' '));
  check('thì 3 — đường dẫn NHẠC có dấu nháy đơn vẫn qua được lớp quoting nguyên vẹn',
    argvSh[4].includes("/Nhac/O'Neill mix.m4a"), argvSh[4].join(' '));
  check('script tự dọn sân tạm ở CUỐI (sau lệnh ffmpeg cuối cùng)',
    sh.contents.indexOf(`rm -rf '${sanScript}'`) > sh.contents.lastIndexOf('ffmpeg '),
    'không thấy dòng dọn, hoặc nó nằm trước lệnh ffmpeg cuối');
  check('file danh sách concat viết bằng TÊN TRẦN (không đường dẫn) — không cần thoát gì cả',
    keApp.dongDanhSach.every((d) => /^file '[A-Za-z0-9_-]+\.[A-Za-z0-9]+'$/.test(d)),
    keApp.dongDanhSach.join(' | '));
  check('heredoc ghi danh sách dùng nhãn ĐÓNG NGOẶC (thân không bị shell bung biến)',
    sh.contents.includes("<<'SKY_CONCAT_LIST'"), 'heredoc không được khoá');
  /* HEADER KHÔNG ĐƯỢC NÓI DỐI VỀ CHI PHÍ. Nhóm all-copy có nhạc chỉ tốn MỘT lần encode AAC cho
     dải nhạc — hình `-c:v copy` từ đầu tới cuối, chạy ở tốc độ đĩa. Khai nó là «re-encoded —
     much slower than the rest» là hứa một đêm cho một việc mười giây, và người đọc sẽ đi pha
     cà phê rồi quay lại thấy xong từ lâu; lần sau họ không tin dòng ấy nữa, kể cả khi nó đúng. */
  check('nhóm all-copy có nhạc KHÔNG bị khai là «Burn-in … re-encoded» (chi phí thật là một lần AAC)',
    !sh.contents.includes('Burn-in:'), sh.contents.split('\n').find((l) => l.includes('Burn-in:')) ?? '');
  check('nhưng lượt trộn nhạc VẪN được nói ra, ngay trên nhóm, kèm câu «video is copied»',
    sh.contents.includes('music:') && sh.contents.includes('video is copied, not re-encoded'),
    'không thấy dòng khai lượt trộn nhạc');
  check('nhóm được khai rõ là ghép từ mấy mảnh',
    sh.contents.includes(`merged: ${MOC.length} piece(s) cut, then joined`), 'không thấy dòng merged:');
  {
    // Header phải khai TỔNG ĐỘ DÀI MẢNH, không phải `end - start` cấp task: hai số ấy chênh
    // nhau đúng bằng khúc footage nằm giữa hai mảnh — 16 s so với 9,5 s ở bộ thử này.
    const dong = sh.contents.split('\n').find((l) => l.includes('Clips:')) ?? '';
    check(`header khai ${(TONG_GIAY / 60).toFixed(1)} phút (tổng MẢNH), không phải ${((MOC[2][1] - MOC[0][0]) / 60).toFixed(1)} phút (đầu→cuối nguồn)`,
      dong.includes(`${(TONG_GIAY / 60).toFixed(1)} minutes`), dong);
  }

  // ════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── §2 · BẢN .bat PHẢI ĐÚNG CÚ PHÁP WINDOWS (nợ Windows HOÃN, script thì không)');
  // ════════════════════════════════════════════════════════════════════════════════════════
  const settingsWin = catSettings('D:\\Ra 100%\\clips');
  const planWin = buildExportPlan({
    segments: manhReel(),
    settings: settingsWin,
    sourceName: nguonGia.name,
    addIns: { overlays: [], musicTracks: [nhacGia] },
    sourceDurationSec: 20,
  });
  const bat = buildExportScript({
    source: { path: 'C:\\Video\\Master Cut.mp4', name: 'Master Cut.mp4', sizeBytes: 10 ** 9 },
    segments: manhReel(),
    settings: settingsWin,
    addIns: { overlays: [], musicTracks: [nhacGia] },
    flavour: 'bat',
    sourcePath: 'C:\\Video\\Master Cut.mp4',
  });
  void planWin;
  const argvBat = lenhFfmpeg(bat.contents, false);
  check('.bat sinh ra ĐÚNG 5 lệnh ffmpeg như .sh', argvBat.length === 5, `${argvBat.length} lệnh`);
  check('.bat xuống dòng bằng CRLF (không thì Notepad thấy một dòng dài)',
    bat.contents.includes('\r\n') && !/[^\r]\n/.test(bat.contents), 'có \\n trần');
  check('.bat: sân tạm dùng dấu ngăn `\\`, nằm trong thư mục xuất',
    argvBat[0][argvBat[0].length - 1].startsWith('D:\\Ra 100%\\clips\\_sky_gop_tmp\\'),
    argvBat[0][argvBat[0].length - 1]);
  check('.bat: dấu `%` trong đường dẫn được NHÂN ĐÔI trong văn bản script (cmd mới đọc ra một dấu)',
    bat.contents.includes('D:\\Ra 100%%\\clips'), 'không thấy %% — cmd sẽ hiểu %\\clips% là một biến');
  check('.bat: KHÔNG có biến môi trường nào lọt vào đường dẫn sân tạm (%TEMP% sẽ thành %%TEMP%%)',
    !bat.contents.includes('%TEMP%') && !bat.contents.includes('%%TEMP%%'), 'có %TEMP% trong script');
  check('.bat: mọi đối số ffmpeg đều nằm trong dấu nháy kép',
    bat.contents.split('\r\n').filter((l) => l.startsWith('ffmpeg ')).every((l) => /^ffmpeg( "[^"]*")+$/.test(l)),
    bat.contents.split('\r\n').filter((l) => l.startsWith('ffmpeg ')).find((l) => !/^ffmpeg( "[^"]*")+$/.test(l)) ?? '');
  check('.bat: tạo sân tạm bằng `if not exist … mkdir`, dọn bằng `rd /s /q`',
    /if not exist "[^"]*_sky_gop_tmp" mkdir "[^"]*_sky_gop_tmp"/.test(bat.contents) &&
      /if exist "[^"]*_sky_gop_tmp" rd \/s \/q "[^"]*_sky_gop_tmp"/.test(bat.contents),
    'thiếu mkdir hoặc rd');
  {
    const ghi = bat.contents.split('\r\n').filter((l) => /^>{1,2} "/.test(l));
    check('.bat: file danh sách ghi bằng redirect ĐẶT TRƯỚC echo (dạng `echo x> f` để lại khoảng trắng thừa)',
      ghi.length === 3 && ghi[0].startsWith('> "') && ghi[1].startsWith('>> "') && ghi[2].startsWith('>> "'),
      ghi.join('\n'));
    check('.bat: thân file danh sách chỉ gồm ký tự an toàn — không có `<>|&^%` nào để cmd nuốt',
      ghi.every((l) => !/[<>|&^%]/.test(l.replace(/^>{1,2} "[^"]*" echo /, ''))),
      ghi.join('\n'));
  }
  {
    // Cùng bộ cờ ffmpeg trên cả hai bản — chỉ khác dấu ngăn và ổ đĩa. So bằng cách bỏ hết phần
    // đường dẫn: một cờ có mặt ở .sh mà vắng ở .bat là hai bản script kể hai chuyện.
    const coCua = (argv: string[][]) =>
      argv.map((l) => l.filter((t) => t.startsWith('-')).join(' '));
    check('.bat và .sh mang ĐÚNG cùng một bộ cờ, đúng thứ tự, trên cả 5 lệnh',
      JSON.stringify(coCua(argvBat)) === JSON.stringify(coCua(argvSh)),
      `${JSON.stringify(coCua(argvBat))}\n${JSON.stringify(coCua(argvSh))}`);
  }

  // ════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── §3 · FILE THẬT: render bằng APP, chạy .sh bằng BASH, so hai file ra');
  // ════════════════════════════════════════════════════════════════════════════════════════
  if (!CO_SIDECAR) {
    console.log('  · BỎ QUA §3: chưa có sidecar ffmpeg/ffprobe (chạy `npm run sidecars` rồi chạy lại).');
    console.log('    §1 và §2 ở trên vẫn là phép thử thật — nhưng KHÔNG có phép nào đo file ra lượt này.');
    return;
  }
  const FPS = 30;
  const srcPath = join(work, 'src.mp4');
  const nhacPath = join(work, 'bed.m4a');

  /* Nguồn tự khai giờ trong TỪNG KHUNG: luma răng cưa 1 giây (16 → 226) + cr theo giây nguyên.
     Cùng cây thước mà `verify-highlight-nhac.ts` đã đo và giải thích: một thang luma trải đều
     20 giây bị encoder làm tròn về số nguyên và cho ra độ phân giải ~4 khung, thô hơn cả thứ nó
     đo. `-g 1` (keyframe mỗi khung) vì reel này cắt copy ở mốc bất kỳ. */
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i',
    `color=c=black:s=320x180:r=${FPS}:d=20,geq=lum='16+210*(T-floor(T))':cb='128':cr='20+9*floor(T)',format=yuv420p`,
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=20',
    '-c:v', 'h264_videotoolbox', '-g', '1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', srcPath],
    { maxBuffer: 1 << 26 });

  /* Nhạc nền: một dải LIÊN TỤC, biên độ không bao giờ về 0 (sóng vuông 60 Hz + sine 660 Hz).
     Cố ý KHÔNG dùng click track ở đây: phép «nhạc liên tục» dưới đây đo khe im lặng, và một
     bản nhạc vốn có khe im lặng giữa hai tiếng click thì phép đo ấy vô nghĩa. */
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*660*t)+0.3*sgn(sin(2*PI*60*t)):d=60:s=48000',
    '-c:a', 'aac', '-b:a', '192k', nhacPath], { maxBuffer: 1 << 26 });

  const probeSrc = parseProbeOutput(
    (await run(FFPROBE, buildProbeArgs(srcPath), { maxBuffer: 1 << 26 })).stdout,
  ) as ProbeResult;
  check('nguồn 20 s / 320×180 / 30 fps dựng được, có tiếng',
    probeSrc.video?.width === 320 && !!probeSrc.audio && Math.abs(probeSrc.durationSec - 20) < 0.2,
    JSON.stringify({ w: probeSrc.video?.width, a: !!probeSrc.audio, d: probeSrc.durationSec }));

  const raApp = join(work, 'ra-app');
  const raScript = join(work, 'ra-script');
  const raCu = join(work, 'ra-cu');
  const sanThat = join(work, 'san-app');
  for (const d of [raApp, raScript, raCu, sanThat]) mkdirSync(d, { recursive: true });

  const bedThat: MusicTrack = {
    id: NHAC_ID, title: 'bed', audioUrl: 'blob:x', sourcePath: nhacPath,
    startTime: 0, duration: TONG_GIAY, sourceOffsetSec: 3, sourceDurationSec: 60,
    volume: 0.8, isMuted: false, fadeInSec: 0.5, fadeOutSec: 0.8,
  } as MusicTrack;
  const thuVien = { overlays: [], musicTracks: [bedThat] };

  const planThat = buildExportPlan({
    segments: manhReel(),
    settings: catSettings(raApp),
    sourceName: 'src.mp4',
    addIns: thuVien,
    sourceDurationSec: 20,
    sources: [{ id: 'MAIN', ref: { path: srcPath, name: 'src.mp4', sizeBytes: 1 }, probe: probeSrc }] as never,
  });
  const taskThat = toCutTasks(planThat)[0];
  check('reel thật: MỘT file ra, 3 mảnh, 1 dải nhạc, mọi mảnh chế độ copy (all-copy ở nguyên all-copy)',
    planThat.items.length === 1 && taskThat.pieces?.length === 3 && taskThat.bedMix?.length === 1 &&
      taskThat.pieces.every((p) => p.mode === 'copy'),
    JSON.stringify(taskThat.pieces?.map((p) => p.mode)));

  // ── (a) ĐƯỜNG APP ─────────────────────────────────────────────────────────────────────
  /* Gọi thẳng `duToanNhomGop` — CHÍNH hàm mà `engine/native.ts` gọi. Trước mũi này gate phải
     CHÉP TAY lại vòng lặp của `runMergedTask` (xem `verify-highlight-nhac.ts` §2.4), và bản chép
     ấy là một chỗ để gate và app kể hai chuyện. Ở đây không còn bản chép nào. */
  const fileRaApp = join(raApp, taskThat.outputName);
  const keThat = duToanNhomGop({
    task: taskThat,
    sourcePath: srcPath,
    probe: probeSrc,
    settings: catSettings(raApp),
    stageDir: sanThat,
    outputPath: fileRaApp,
  });
  for (const m of keThat.manh) await run(FFMPEG, m.args, { maxBuffer: 1 << 26 });
  /* Danh sách concat viết theo kiểu RUST — đường dẫn TUYỆT ĐỐI, `'` thoát thành `'\''`. Script
     viết theo kiểu TÊN TRẦN. Hai file ra bằng nhau ở dưới là bằng chứng hai cách viết ấy tương
     đương, chứ không phải một lời hứa suông. */
  const dsThat = join(sanThat, 'concat-000000.txt');
  writeFileSync(dsThat, keThat.duongManh.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  await run(FFMPEG, argvNoiNhom(keThat, dsThat, fileRaApp), { maxBuffer: 1 << 26 });
  if (keThat.argvTronNhac) await run(FFMPEG, keThat.argvTronNhac, { maxBuffer: 1 << 26 });

  // ── (b) ĐƯỜNG SCRIPT ──────────────────────────────────────────────────────────────────
  const xuat = buildExportScript({
    source: { path: srcPath, name: 'src.mp4', sizeBytes: 1 },
    segments: manhReel(),
    settings: catSettings(raScript),
    probe: probeSrc,
    addIns: thuVien,
    sources: [{ id: 'MAIN', ref: { path: srcPath, name: 'src.mp4', sizeBytes: 1 }, probe: probeSrc }] as never,
    flavour: 'sh',
    sourcePath: srcPath,
  });
  const shPath = join(work, 'cut_clips.sh');
  writeFileSync(shPath, xuat.contents);
  chmodSync(shPath, 0o755);

  /* SHIM — `ffmpeg` trên PATH trỏ vào SIDECAR đóng gói, không vào ffmpeg hệ thống (máy này có
     thể không có, và nếu có thì đó là một build KHÁC — so hai file ra của hai binary khác nhau
     là đo nhầm thứ). §O: không cài gì, không tải gì; một symlink trong thư mục tạm. */
  const shim = join(work, 'shim');
  mkdirSync(shim, { recursive: true });
  symlinkSync(FFMPEG, join(shim, 'ffmpeg'));

  let scriptChay = true;
  let loiScript = '';
  try {
    await run('/bin/bash', [shPath], {
      maxBuffer: 1 << 26,
      env: { ...process.env, PATH: `${shim}:${process.env.PATH ?? ''}` },
    });
  } catch (e) {
    scriptChay = false;
    loiScript = String((e as { stderr?: string }).stderr ?? e).slice(0, 600);
  }
  check('CHẠY THẬT: `bash cut_clips.sh` thoát 0 (đây là phép nghiệm thu Đại ca đặt ra)',
    scriptChay, loiScript);

  const fileRaScript = join(raScript, taskThat.outputName);
  const daDon = await run('/bin/sh', ['-c', `test -d ${JSON.stringify(join(raScript, '_sky_gop_tmp'))} && echo con || echo sach`]);
  check('script DỌN sân tạm sau khi chạy xong — thư mục xuất chỉ còn file giao hàng',
    daDon.stdout.trim() === 'sach', daDon.stdout.trim());

  // ── (c) ĐO HAI FILE RA ────────────────────────────────────────────────────────────────
  const probeApp = parseProbeOutput((await run(FFPROBE, buildProbeArgs(fileRaApp), { maxBuffer: 1 << 26 })).stdout) as ProbeResult;
  const probeScript = parseProbeOutput((await run(FFPROBE, buildProbeArgs(fileRaScript), { maxBuffer: 1 << 26 })).stdout) as ProbeResult;
  const motKhung = 1 / FPS;

  check(`thời lượng: app ${probeApp.durationSec.toFixed(3)} s · script ${probeScript.durationSec.toFixed(3)} s — lệch ${((probeScript.durationSec - probeApp.durationSec) * 1000).toFixed(1)} ms (trần 1 khung)`,
    Math.abs(probeApp.durationSec - probeScript.durationSec) <= motKhung + 1e-3,
    `lệch ${((probeScript.durationSec - probeApp.durationSec) * 1000).toFixed(1)} ms`);
  check(`thời lượng bám kế hoạch ${TONG_GIAY.toFixed(3)} s (trần ${MOC.length} khung — mỗi mối nối một khung)`,
    Math.abs(probeScript.durationSec - TONG_GIAY) <= MOC.length * motKhung + 0.05,
    `script ${probeScript.durationSec.toFixed(3)} s vs ${TONG_GIAY}`);

  /** Số mối nối = số khung mà «giây trong nguồn» KHÔNG chạy tiếp đúng một khung. */
  const demMoiNoi = async (path: string): Promise<number> => {
    const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', path,
      '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'yuv444p', '-'],
      { maxBuffer: 1 << 26, encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
    let dem = 0;
    let truoc: number | null = null;
    for (let i = 0; i + 2 < stdout.length; i += 3) {
      // lum = 16 + 210·(phần lẻ của giây)  ·  cr = 20 + 9·(giây nguyên)
      const t = (stdout[i + 2] - 20) / 9 + (stdout[i] - 16) / 210;
      if (truoc !== null && Math.abs(t - truoc - motKhung) > 0.15) dem += 1;
      truoc = t;
    }
    return dem;
  };
  const noiApp = await demMoiNoi(fileRaApp);
  const noiScript = await demMoiNoi(fileRaScript);
  check(`số mối nối: app ${noiApp} · script ${noiScript} · kỳ vọng ${MOC.length - 1}`,
    noiApp === MOC.length - 1 && noiScript === MOC.length - 1, `app ${noiApp} · script ${noiScript}`);

  /** Mẫu PCM mono 48 kHz của một file, dạng Float32. */
  const docPcm = async (path: string): Promise<Float32Array> => {
    const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', path,
      '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'],
      { maxBuffer: 1 << 28, encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
    return new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.length / 4));
  };
  const pcmApp = await docPcm(fileRaApp);
  const pcmScript = await docPcm(fileRaScript);

  check(`mẫu PCM: app ${pcmApp.length} mẫu · script ${pcmScript.length} mẫu — cùng độ dài`,
    Math.abs(pcmApp.length - pcmScript.length) < 48000 * motKhung, `${pcmApp.length} vs ${pcmScript.length}`);
  {
    const n = Math.min(pcmApp.length, pcmScript.length);
    let maxLech = 0;
    for (let i = 0; i < n; i += 1) maxLech = Math.max(maxLech, Math.abs(pcmApp[i] - pcmScript[i]));
    check(`ÂM THANH của script GIỐNG app tới từng mẫu — lệch tối đa ${maxLech.toExponential(2)} (trần 1e-6)`,
      maxLech <= 1e-6, `lệch tối đa ${maxLech}`);
  }

  /* NHẠC LIÊN TỤC — phép nghiệm thu gốc của đợt HL-NHAC, đo lại trên CẢ HAI đường.
     Bản nhạc thử không bao giờ về 0, nên MỌI khe gần im lặng ở giữa bài đều là một khe do
     encode-lát-theo-mảnh sinh ra (bản 3.5 để lại một khe như thế ở MỖI mối nối).

     ĐO Ở GIỮA, KHÔNG ĐO HAI ĐẦU, và đó không phải là tránh né: hai đầu có fade (0,5 s vào /
     0,8 s ra) nên biên độ Ở ĐÓ vốn phải xuống dưới ngưỡng — tính cả chúng thì con số đo được
     là độ dài của fade chứ không phải của khe, và trần phải nới rộng tới mức không còn bắt
     được khe thật nữa. Bỏ 1 s mỗi đầu ⇒ trần siết còn 5 ms, hẹp hơn hẳn khe của một lần AAC
     priming ở 48 kHz (~21 ms) — tức phép này bắt được ĐÚNG một mối nối hỏng. */
  const kheGiuaBai = (pcm: Float32Array): number => {
    const bo = 48000; // 1 s mỗi đầu
    let dai = 0;
    let max = 0;
    for (let i = bo; i < pcm.length - bo; i += 1) {
      if (Math.abs(pcm[i]) < 0.01) {
        dai += 1;
        if (dai > max) max = dai;
      } else dai = 0;
    }
    return (max / 48000) * 1000;
  };
  const kheApp = kheGiuaBai(pcmApp);
  const kheScript = kheGiuaBai(pcmScript);
  check(`nhạc LIÊN TỤC ở cả hai — khe im lặng dài nhất giữa bài: app ${kheApp.toFixed(2)} ms · script ${kheScript.toFixed(2)} ms (trần 5 ms)`,
    kheApp < 5 && kheScript < 5, `app ${kheApp.toFixed(2)} ms · script ${kheScript.toFixed(2)} ms`);
  /* ĐỐI CHỨNG cho chính cây thước ấy (mẫu-số-0): khoét thẳng một khe 25 ms vào giữa dải mẫu —
     đúng cỡ khe mà một lần AAC priming để lại — và phép trên PHẢI bắt được. Không có dòng này
     thì «0,00 ms» ở trên có thể là một hàm luôn trả 0. */
  {
    const gia = Float32Array.from(pcmScript);
    const dau = Math.round(pcmScript.length / 2);
    for (let i = dau; i < dau + Math.round(0.025 * 48000); i += 1) gia[i] = 0;
    check('ĐỐI CHỨNG: khoét một khe 25 ms vào giữa dải ⇒ phép «nhạc liên tục» ĐỎ',
      kheGiuaBai(gia) >= 5, `thước chỉ thấy ${kheGiuaBai(gia).toFixed(2)} ms — nó không bắt được khe`);
  }

  /* HÌNH KHÔNG BỊ ĐỤNG MỘT BIT — framemd5 của hai file phải trùng từng khung. Đây là phép mạnh
     nhất trong gate này: nó không đo «gần giống», nó đo BẰNG NHAU. Nếu một ngày ai đó bỏ
     `-c:v copy` ở lượt trộn nhạc, hay để script encode lại vì thiếu một cờ, dòng này đỏ trước
     mọi dòng khác. */
  const frameMd5 = async (path: string): Promise<string> => {
    const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', path,
      '-map', '0:v', '-c', 'copy', '-f', 'framemd5', '-'], { maxBuffer: 1 << 26 });
    return stdout.split('\n').filter((l) => l && !l.startsWith('#')).join('\n');
  };
  const md5App = await frameMd5(fileRaApp);
  const md5Script = await frameMd5(fileRaScript);
  check(`HÌNH bằng nhau TỪNG KHUNG giữa app và script (framemd5, ${md5App.split('\n').length} khung)`,
    md5App === md5Script && md5App.length > 0,
    `app ${md5App.split('\n').length} khung · script ${md5Script.split('\n').length} khung`);

  // ── (d) PHÁ THỬ: cây thước ở §3 phải bắt được ĐÚNG lỗi mà lời từ chối 24/08 sinh ra ────
  console.log('\n─── §3b · PHÁ THỬ: dựng lại script kiểu CŨ (một dải liền) và chứng minh thước bắt được');
  {
    /* Đúng thứ `buildScript` sinh ra TRƯỚC 29/08: bỏ `pieces`, cắt một dải từ đầu mảnh đầu tới
       cuối mảnh chót theo NGUỒN. Với bộ thử này là [2, 18) = 16 s thay vì 9,5 s — tức 6,5 giây
       footage không ai chọn, đúng hình dạng của lỗi thật (ca 4'40" của Đại ca). */
    const taskCu: CutTask = {
      id: taskThat.id,
      outputName: taskThat.outputName,
      start: MOC[0][0],
      end: MOC[MOC.length - 1][1],
      mode: 'copy',
      addIns: null,
    };
    const shCu = buildScript({
      sourcePath: srcPath, outputDir: raCu, tasks: [taskCu],
      settings: catSettings(raCu), probe: probeSrc, flavour: 'sh',
    });
    const cuPath = join(work, 'cu.sh');
    writeFileSync(cuPath, shCu);
    await run('/bin/bash', [cuPath], { maxBuffer: 1 << 26, env: { ...process.env, PATH: `${shim}:${process.env.PATH ?? ''}` } });
    const probeCu = parseProbeOutput((await run(FFPROBE, buildProbeArgs(join(raCu, taskThat.outputName)), { maxBuffer: 1 << 26 })).stdout) as ProbeResult;
    const daiCu = MOC[MOC.length - 1][1] - MOC[0][0];
    check(`script kiểu CŨ chạy xong, exit 0, đúng tên file — và ra ${probeCu.durationSec.toFixed(3)} s thay vì ${TONG_GIAY} s`,
      Math.abs(probeCu.durationSec - daiCu) < 0.5, `${probeCu.durationSec}`);
    check('PHÁ THỬ ĐỎ ĐƯỢC: đúng phép «thời lượng bám kế hoạch» ở trên TRƯỢT trên file kiểu cũ',
      !(Math.abs(probeCu.durationSec - TONG_GIAY) <= MOC.length * motKhung + 0.05),
      'phép đo thời lượng KHÔNG bắt được cả một dải thừa 6,5 giây — cây thước hỏng');
    const noiCu = await demMoiNoi(join(raCu, taskThat.outputName));
    check('PHÁ THỬ ĐỎ ĐƯỢC: đúng phép «số mối nối» ở trên TRƯỢT trên file kiểu cũ (dải liền ⇒ 0 mối)',
      noiCu !== MOC.length - 1, `đếm được ${noiCu} mối nối — bằng kỳ vọng, thước không phân biệt được`);
  }
}

main()
  .catch((e) => {
    failed += 1;
    console.log(`\n  ✗ gate ném: ${String((e as { stderr?: string })?.stderr ?? e).slice(0, 1500)}`);
  })
  .finally(() => {
    rmSync(work, { recursive: true, force: true });
    console.log('');
    if (failed > 0) {
      console.log(`✗ Script chưa cắt được nhóm gộp đúng như app: ${failed} phép thử trượt (${passed} đạt).`);
      process.exit(1);
    }
    console.log(
      `✓ Script cắt nhóm gộp ĐÚNG như app — ${passed} phép thử: argv khớp từng chữ, .bat đúng cú ` +
        `pháp Windows, và một reel thật render hai đường ra hình bằng nhau từng khung, nhạc liền mạch.`,
    );
  });
