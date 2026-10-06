/**
 * PHÉP THỬ MẠNG THẬT — sidecar yt-dlp + plugin TikTok có CÒN TẢI ĐƯỢC hay không (22/08).
 *
 *   npm run check:download:live        (cần mạng; ~40–60 s; KHÔNG nằm trong check:download)
 *
 * Vì sao phải có: hai lần YouTube đổi luật trong bốn ngày (18/08 client mặc định 403 → ép mweb;
 * 22/08 mweb chỉ còn 360p) đều lọt qua MỌI gate offline — args đúng bảng, Rust xanh, mà người
 * dùng nhận file 360p. Gate này chạy ĐÚNG args của app qua ĐÚNG sidecar sẽ đóng gói, và kết luận
 * bằng số đo thật: chiều cao format được chọn, byte của file tải về, extractor TikTok qua plugin.
 * Chạy TRƯỚC MỖI LẦN ĐÓNG DMG (cùng lúc với `dong-goi-ytdlp.sh`) và mỗi khi nghi YouTube gãy.
 *
 * Ba phép, mỗi phép một con số:
 *   1. PROBE YouTube (args của `buildProbeArgs`): bảng format phải có dòng ≥ 720p; in các WARNING.
 *   2. CHỌN FORMAT mức 1080 (`buildDownloadArgs` + `--simulate`): height được chọn phải ≥ 720 và
 *      codec không phải vp*, rồi TẢI THẬT một video ngắn (jNQXAC9IVRw, 19 s) vào thư mục tạm và
 *      ffprobe file ra — range-GET 206 trên URL media KHÔNG đủ (22/08: 206 mà tải thật vẫn 403).
 *   3. PROBE TikTok qua `--plugin-dirs`: extractor_key phải là `TikTok` và có height — chứng minh
 *      plugin `tiktok_no_impersonate` còn khớp bản yt-dlp hiện tại (DL-06).
 *   4. COOKIE KHÔNG ĐƯỢC GIẾT LƯỢT TẢI (29/08) — ba ca, mỗi ca TẢI THẬT một file rồi ffprobe.
 *
 * VỀ PHÉP 4, VÀ VÌ SAO NÓ PHẢI CHẠY THẬT CHỨ KHÔNG GIẢ ĐƯỢC. Bug Đại ca báo trên 3.7: cài đặt
 * cookie trỏ Firefox, máy không cài Firefox → yt-dlp chết ở bước đọc cookie TRƯỚC khi chạm tới
 * video, cả hai mục FAILED, hàng đợi 0/2, không một file nào về. `check:download:hangcho` (ca F)
 * đã canh MÁY TRẠNG THÁI của cú rơi về bằng một yt-dlp giả — nhưng cái nó không chứng minh được
 * là chuỗi lỗi THẬT của yt-dlp có còn khớp `isCookieReadFailure` hay không. Câu đó đổi theo từng
 * bản yt-dlp, và ngày nó đổi thì gate giả vẫn xanh trong khi Đại ca lại không tải được gì. Phép
 * 4 đóng đúng khe ấy: nó chạy `--cookies-from-browser` thật, đọc câu thật, rồi tải thật.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDownloadArgs, buildProbeArgs } from '../../src/download/engine/ytdlpArgs';
import { DEFAULT_SETTINGS } from '../../src/download/core/types';
import { isVideoOnlyFormat } from '../../src/download/core/formatKind';
import { isCookieReadFailure } from '../../src/download/core/explainError';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN = join(APP, 'src-tauri', 'binaries');
const YTDLP = join(BIN, 'yt-dlp-aarch64-apple-darwin');
const FFMPEG = join(BIN, 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(BIN, 'ffprobe-aarch64-apple-darwin');
const PLUGINS = join(APP, 'src-tauri', 'plugins', 'yt-dlp-plugins');

const YT_1080 = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'; // 1080p, ổn định từ 2009
const YT_SHORT = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'; // «Me at the zoo», 19 s, 240p
const TIKTOK = 'https://www.tiktok.com/@tiktok/video/7106594312292453675'; // tài khoản chính chủ

const failures: string[] = [];
let checks = 0;
function check(label: string, ok: boolean, detail: string): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

function ytdlp(args: string[], timeoutMs = 120_000) {
  const r = spawnSync(YTDLP, ['--plugin-dirs', PLUGINS, ...args], {
    encoding: 'utf8',
    timeout: timeoutMs,
    env: { ...process.env, PATH: `${BIN}:${process.env.PATH ?? ''}` },
    maxBuffer: 64 * 1024 * 1024,
  });
  const warnings = (r.stderr ?? '').split('\n').filter((l) => l.trim().startsWith('WARNING:'));
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', warnings };
}

for (const [name, p] of [['yt-dlp', YTDLP], ['ffmpeg', FFMPEG], ['ffprobe', FFPROBE]] as const) {
  if (!existsSync(p)) {
    console.error(`✗ thiếu sidecar ${name}: ${p} — chạy bash app/dong-goi-ytdlp.sh / dong-goi-ffmpeg.sh`);
    process.exit(1);
  }
}
const version = ytdlp(['--version'], 60_000).stdout.trim();
console.log(`\nyt-dlp ${version} · plugin ${PLUGINS}`);

/* 1 ── PROBE YouTube ─────────────────────────────────────────────────────────────────── */
console.log('\n1. PROBE YouTube — bảng format');
{
  const r = ytdlp(buildProbeArgs(YT_1080, 'best', { ffmpegPath: FFMPEG }));
  check('probe thoát 0', r.status === 0, r.stderr.split('\n').slice(-3).join(' | '));
  let formats: Array<{ height?: number; vcodec?: string; acodec?: string }> = [];
  try {
    formats = JSON.parse(r.stdout).formats ?? [];
  } catch {
    /* check dưới báo */
  }
  const tall = formats.filter((f) => (f.height ?? 0) >= 720).length;
  const muxed = formats.filter((f) => f.vcodec && f.vcodec !== 'none' && f.acodec && f.acodec !== 'none').length;
  const videoOnly = formats.filter((f) => isVideoOnlyFormat(f)).length;
  check(`bảng có dòng ≥ 720p (${tall}/${formats.length} dòng; trộn sẵn ${muxed}, chỉ hình ${videoOnly})`, tall > 0,
    'chỉ còn format thấp — YouTube đang chặn client hiện tại (xem ghi chú YOUTUBE_CLIENT_ARGS)');
  for (const w of r.warnings) console.log(`    ${w.slice(0, 160)}`);
  check('không có cảnh báo «PO Token … will be skipped»', !r.warnings.some((w) => /po token/i.test(w)),
    'client đang dùng bị YouTube đòi PO Token — bảng format đang thiếu luồng https');
}

/* 2 ── CHỌN FORMAT + TẢI THẬT ────────────────────────────────────────────────────────── */
console.log('\n2. Mức 1080 — format được chọn, rồi tải thật một video ngắn');
{
  const tmp = mkdtempSync(join(tmpdir(), 'sky-dl-live-'));
  const settings = { ...DEFAULT_SETTINGS, quality: '1080' as const, outputDir: tmp };
  const simArgs = [
    ...buildDownloadArgs({ url: YT_1080, formats: undefined }, settings, { ffmpegPath: FFMPEG }),
    '--simulate',
    '--print',
    'LIVE:%(height)s %(vcodec)s %(acodec)s',
  ];
  const sim = ytdlp(simArgs);
  const line = sim.stdout.split('\n').find((l) => l.startsWith('LIVE:')) ?? '';
  const [h, vcodec] = line.replace('LIVE:', '').split(' ');
  check(`mức 1080 chọn ${line.replace('LIVE:', '') || '(không có)'}`, Number(h) >= 720 && !!vcodec && !vcodec.startsWith('vp'),
    sim.stderr.split('\n').filter(Boolean).slice(-2).join(' | '));

  const dl = ytdlp(buildDownloadArgs({ url: YT_SHORT, formats: undefined }, { ...settings, quality: 'best' }, { ffmpegPath: FFMPEG, tempDir: join(tmp, '.tmp') }), 240_000);
  const file = readdirSync(tmp).find((n) => /\.(mp4|webm|mkv)$/i.test(n));
  check('tải thật thoát 0 và có file', dl.status === 0 && !!file, dl.stderr.split('\n').filter(Boolean).slice(-2).join(' | '));
  if (file) {
    const probe = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,height', '-of', 'csv=p=0', join(tmp, file)], { encoding: 'utf8' });
    const hasVideo = /video/.test(probe.stdout);
    const hasAudio = /audio/.test(probe.stdout);
    check(`file có hình + tiếng (${probe.stdout.trim().replace(/\n/g, ' · ')})`, hasVideo && hasAudio, 'file câm hoặc không đọc được');
  }
  rmSync(tmp, { recursive: true, force: true });
}

/* 3 ── TikTok qua plugin ─────────────────────────────────────────────────────────────── */
console.log('\n3. TikTok — plugin tiktok_no_impersonate còn khớp bản yt-dlp');
{
  // WAF của TikTok chấm điểm THEO ĐỢT (§L-1ter): đo 22/08 cùng link 2/3 lượt qua, 1 lượt
  // «Unexpected response». App tự thử lại 2 lượt cách 5 s; gate cũng thử tối đa 3 lượt — trượt cả
  // ba mới là plugin/bản yt-dlp lệch thật, trượt một lượt là thời tiết.
  let key = '';
  let height = 0;
  let lastErr = '';
  let tries = 0;
  while (tries < 3 && height === 0) {
    tries += 1;
    const r = ytdlp([...buildProbeArgs(TIKTOK, 'best', { ffmpegPath: FFMPEG })]);
    try {
      const j = JSON.parse(r.stdout);
      key = j.extractor_key ?? '';
      height = Math.max(0, ...(j.formats ?? []).map((f: { height?: number }) => f.height ?? 0));
    } catch {
      lastErr = r.stderr.split('\n').filter(Boolean).slice(-1).join('') || `extractor_key=${key}`;
    }
    if (height === 0 && tries < 3) {
      console.log(`    lượt ${tries} trượt (${lastErr.slice(0, 90)}…) — đợi 5 s`);
      spawnSync('sleep', ['5']);
    }
  }
  check(`extractor TikTok, khổ cao nhất ${height}p (sau ${tries} lượt)`, key === 'TikTok' && height > 0, lastErr);
}

/* 4 ── COOKIE HỎNG THÌ BỎ COOKIE, KHÔNG BỎ LƯỢT TẢI ─────────────────────────────────── */
console.log('\n4. Cookie — ba ca, ca nào cũng phải ra một file thật');
{
  /**
   * DIỄN LẠI ĐÚNG HAI BƯỚC CỦA STORE, bằng chính hai hàm store dùng.
   *
   * Bước 1 chạy args như thiết lập. Bước 2 chỉ chạy khi `isCookieReadFailure` — CÙNG MỘT HÀM
   * `store/useStore.ts` gọi, không phải một bản chép — nói rằng bệnh nằm ở bộ máy cookie; lúc ấy
   * args được dựng lại với `cookieBrowser: 'off'`, y hệt `argsFor(cookieless)` bên store.
   *
   * Nhờ đi qua `buildDownloadArgs` thật + sidecar thật + mạng thật, phép này bắt được đúng thứ
   * gate giả không bắt được: ngày yt-dlp đổi câu «could not find … cookies database» thành một câu
   * khác, `isCookieReadFailure` trượt, bước 2 không bao giờ chạy, và ca (b) đỏ Ở ĐÂY thay vì đỏ
   * trên máy Đại ca.
   */
  const nhuStore = (cookieBrowser: 'off' | 'safari' | 'chrome' | 'firefox') => {
    const tmp = mkdtempSync(join(tmpdir(), 'sky-dl-cookie-'));
    const args = (b: typeof cookieBrowser) =>
      buildDownloadArgs({ url: YT_SHORT, formats: undefined },
        { ...DEFAULT_SETTINGS, quality: '720' as const, outputDir: tmp, cookieBrowser: b },
        { ffmpegPath: FFMPEG, tempDir: join(tmp, '.tmp') });

    const loiCuoi = (r: { stderr: string }) =>
      (r.stderr ?? '').split('\n').filter((l) => l.startsWith('ERROR:')).slice(-1)[0] ?? '';

    let r = ytdlp(args(cookieBrowser), 240_000);
    let roiVeTu: string | null = null;
    if (r.status !== 0 && cookieBrowser !== 'off' && isCookieReadFailure(loiCuoi(r))) {
      roiVeTu = cookieBrowser;
      r = ytdlp(args('off'), 240_000);
    }

    const file = readdirSync(tmp).find((n) => /\.(mp4|webm|mkv|m4a)$/i.test(n));
    const stream = file
      ? spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', join(tmp, file)],
          { encoding: 'utf8' }).stdout.trim().split('\n').join('+')
      : '';
    const out = { status: r.status, file, stream, loi: loiCuoi(r), roiVeTu };
    rmSync(tmp, { recursive: true, force: true });
    return out;
  };

  /* CA (a) — COOKIE TẮT. ĐƯỜNG NỀN, và nó cũng là phép PHÂN BIỆT HAI LOẠI LỖI: ca này trượt nghĩa
     là YouTube đang chặn vì một lý do KHÔNG dính gì tới cookie (đổi client, chặn IP, video gỡ), và
     hai ca dưới không kết luận được gì — nên chúng bị bỏ qua thay vì báo đỏ oan. */
  const a = nhuStore('off');
  check(`(a) cookie TẮT → file thật [${a.stream || 'không có'}]`,
    a.status === 0 && !!a.file && /video/.test(a.stream), a.loi || 'không ra file');

  if (a.status !== 0) {
    console.log('    ⚠ ca (a) trượt ⇒ YouTube chặn vì lý do KHÔNG liên quan cookie — bỏ qua ca (b) và (c)');
  } else {
    /* CA (b) — CA CỦA ĐẠI CA: trình duyệt KHÔNG có trên máy. Tiền đề phải được chứng minh trước,
       nếu không thì một ngày nào đó máy có Firefox và ca này xanh mà chẳng đo gì cả. */
    const tho = ytdlp(['--cookies-from-browser', 'firefox', '--simulate', YT_SHORT], 90_000);
    const cau = (tho.stderr ?? '').split('\n').find((l) => l.startsWith('ERROR:')) ?? '';
    check(`(b) tiền đề: --cookies-from-browser firefox CHẾT thật [${cau.replace('ERROR:', '').trim().slice(0, 64)}]`,
      tho.status !== 0 && cau !== '', 'máy này đọc được cookie Firefox — ca (b) không còn tái hiện được bug, đổi tên trình duyệt');
    check('(b) …và câu ấy được nhận ra là BỆNH COOKIE, không phải bệnh video',
      isCookieReadFailure(cau), cau);

    const b = nhuStore('firefox');
    check(`(b) app RƠI VỀ và vẫn ra file thật [${b.stream || 'không có'}] (bản 3.7: FAILED, 0/2)`,
      b.roiVeTu === 'firefox' && b.status === 0 && !!b.file && /video/.test(b.stream), b.loi || 'không rơi về / không ra file');

    /* CA (c) — trình duyệt CÓ THẬT. Hai kết cục đều hợp lệ, và phải phân biệt được: đọc được
       cookie (tải thẳng, không rơi về) hoặc đọc không được (Safari + TCC là ca thường gặp khi
       chạy từ Terminal) → rơi về. Cả hai đều PHẢI ra file — đó mới là điều gate này canh. */
    const c = nhuStore('safari');
    check(`(c) cookie trỏ trình duyệt CÓ THẬT → file thật [${c.stream || 'không có'}]${c.roiVeTu ? ' (đã rơi về)' : ' (đọc được cookie)'}`,
      c.status === 0 && !!c.file && /video/.test(c.stream), c.loi || 'không ra file');
  }
}

console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
if (failures.length > 0) {
  for (const line of failures) console.error(`  ✗ ${line}`);
  process.exit(1);
}
