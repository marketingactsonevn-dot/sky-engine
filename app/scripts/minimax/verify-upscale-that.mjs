/**
 * GATE CHẠY THẬT CỦA MODE «PHÓNG TO» — `npm run check:minimax:upscale-that`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ GATE NÀY BÊN CẠNH `check:minimax:upscale`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Gate kia soi MÃ NGUỒN: hằng khớp nhau, chuỗi lọc đúng chữ, lệnh đã đăng ký. Nó xanh hết kể
 * cả khi bộ đối số ấy KHÔNG CHẠY ĐƯỢC trên máy thật — và đó không phải giả thuyết:
 *
 *   Bản đầu của `phongto.rs` đặt trần theo bảng Level của chuẩn H.264 (7680×4320) và chọn cứng
 *   `h264_videotoolbox`. Mọi phép soi mã đều xanh. Lượt 4× THẬT đầu tiên (1344×768 → 5376×3072)
 *   chết ngay: «Terminating thread with return code -22 (Invalid argument) · Nothing was written
 *   into output file». Bảng Level của chuẩn không phải trần của bộ mã phần cứng Apple. Chỉ một
 *   lượt encode thật mới nói ra điều đó.
 *
 * Nên gate này KHÔNG soi chữ. Nó dựng một clip thật (có tiếng), chạy ĐÚNG bộ đối số mà
 * `doi_so_phong_to` sinh ra cho cả hai mức, rồi hỏi ffprobe bốn câu:
 *   · khổ ra có ĐÚNG bội số không (2× và 4×, không phải «gần đúng»);
 *   · thời lượng có GIỮ NGUYÊN không (phóng to không được cắt/kéo dài video);
 *   · tiếng có còn không (nguồn có tiếng thì bản ra phải có tiếng);
 *   · file có mở lại được không (moov atom đủ — một file cụt cũng có kích thước).
 * Và một phép thứ năm, quan trọng nhất: HAI MỨC PHẢI RA HAI FILE KHÁC KHỔ — nếu 4× âm thầm rơi
 * về 2× thì mọi phép trên vẫn xanh.
 *
 * BỎ QUA CÓ NÓI RÕ khi máy chưa có sidecar ffmpeg (dev front-end thuần) — cùng lệ
 * `check:cut:render-that`, không đỏ oan; nhưng KHÔNG bao giờ im lặng bỏ qua.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boQuaCaGate } from '../hop-dong-bo-qua.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN = join(APP, 'src-tauri', 'binaries');
const FFMPEG = join(BIN, 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(BIN, 'ffprobe-aarch64-apple-darwin');

if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
  boQuaCaGate('check:minimax:upscale-that — chưa có sidecar ffmpeg/ffprobe trong src-tauri/binaries.');
}

let dem = 0;
const hong = [];
function check(ten, ok, chiTiet = '') {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/**
 * BẢN SAO CỦA `phongto::doi_so_phong_to`, và nó là bản sao CÓ CHỦ ĐÍCH.
 *
 * Gate không gọi được hàm Rust; nhưng nếu nó tự chế một bộ cờ «đại khái giống» thì nó chứng
 * minh cho một đường ống khác với đường ống người dùng chạy. Nên bộ cờ ở đây được giữ khớp
 * từng chữ, và `check:minimax:upscale` (tầng B) soi cả hai đầu — chuỗi lọc, `-n`, `-stats`,
 * tên bộ mã, tag hvc1 — nên một cú sửa lệch bên Rust sẽ đỏ ở đó trước khi kịp lệch ở đây.
 */
function doiSo(nguon, ra, w, h, tieng) {
  const dungH264 = w <= 4096 && h <= 4096;
  const a = [
    '-hide_banner', '-nostdin', '-loglevel', 'error', '-stats', '-n',
    '-i', nguon,
    '-vf', `scale=${w}:${h}:flags=lanczos,unsharp=5:5:0.35:5:5:0.0`,
    '-c:v', dungH264 ? 'h264_videotoolbox' : 'hevc_videotoolbox',
    '-q:v', '75',
    '-pix_fmt', 'yuv420p',
  ];
  if (!dungH264) a.push('-tag:v', 'hvc1');
  if (tieng === 'khong') a.push('-an');
  else if (tieng === 'chep') a.push('-c:a', 'copy');
  else a.push('-c:a', 'aac', '-b:a', '192k');
  a.push('-movflags', '+faststart', ra);
  return a;
}

/** ffprobe → { width, height, duration, hasAudio, vcodec, tag } của file. Ném khi file không mở được. */
function kham(duong) {
  const raw = execFileSync(
    FFPROBE,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', duong],
    { encoding: 'utf8' },
  );
  const d = JSON.parse(raw);
  const v = (d.streams ?? []).find((s) => s.codec_type === 'video');
  const a = (d.streams ?? []).find((s) => s.codec_type === 'audio');
  if (!v) throw new Error(`${duong}: không có luồng hình`);
  return {
    width: v.width,
    height: v.height,
    vcodec: v.codec_name,
    tag: v.codec_tag_string,
    hasAudio: a !== undefined,
    duration: Number(d.format?.duration ?? 0),
  };
}

const san = mkdtempSync(join(tmpdir(), 'sky-upscale-that-'));
try {
  /* ── Clip nguồn: 2 giây, khổ NATIVE 16:9 của H3, CÓ TIẾNG ───────────────────────────────── */
  const nguon = join(san, 'nguon.mp4');
  execFileSync(FFMPEG, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=1344x768:rate=24:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'h264_videotoolbox', '-q:v', '75', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-shortest', nguon,
  ]);
  const g = kham(nguon);
  check('clip nguồn dựng được: 1344×768, 2 s, có tiếng', g.width === 1344 && g.height === 768 && g.hasAudio && Math.abs(g.duration - 2) < 0.1);

  /* ── Hai lượt phóng to THẬT ─────────────────────────────────────────────────────────────── */
  const ket = {};
  for (const [muc, w, h] of [
    [2, 2688, 1536],
    [4, 5376, 3072],
  ]) {
    const ra = join(san, `ra_x${muc}.mp4`);
    const t0 = Date.now();
    execFileSync(FFMPEG, doiSo(nguon, ra, w, h, 'chep'), { stdio: ['ignore', 'ignore', 'pipe'] });
    const giay = ((Date.now() - t0) / 1000).toFixed(2);
    const r = kham(ra);
    ket[muc] = r;
    console.log(`  · ${muc}× xong trong ${giay}s → ${r.vcodec}/${r.tag} ${r.width}×${r.height}, ${statSync(ra).size} byte`);

    check(`${muc}× ra ĐÚNG bội số ${w}×${h}`, r.width === w && r.height === h);
    check(`${muc}× GIỮ NGUYÊN thời lượng (${g.duration.toFixed(2)}s)`, Math.abs(r.duration - g.duration) < 0.1, `ra ${r.duration}`);
    check(`${muc}× GIỮ tiếng của bản gốc`, r.hasAudio);
    check(`${muc}× file mở lại được và không rỗng`, statSync(ra).size > 10_000);
  }

  /* ── Phép quan trọng nhất: 4× KHÔNG được âm thầm rơi về 2× ──────────────────────────────── */
  check(
    'hai mức ra hai khổ KHÁC NHAU (4× không âm thầm rơi về 2×)',
    ket[4].width === ket[2].width * 2 && ket[4].height === ket[2].height * 2,
  );

  /* ── Bộ mã đổi theo khổ, và hevc PHẢI mang tag hvc1 (không thì QuickTime/WebView câm) ────── */
  check('2× (dưới 4096 mỗi cạnh) dùng h264', ket[2].vcodec === 'h264');
  check('4× (vượt 4096) dùng hevc', ket[4].vcodec === 'hevc');
  check('bản hevc mang tag hvc1 — mở được bằng QuickTime/WKWebView', ket[4].tag === 'hvc1');

  /* ── ĐỐI CHỨNG ÂM: bộ đối số CŨ (h264 ở 5376×3072) phải THẬT SỰ chết ────────────────────
     Không có phép này thì hai dòng «đổi bộ mã theo khổ» ở trên chỉ là một lời khai; đây là chỗ
     chứng minh trần 4096 của h264 CÓ THẬT trên máy này, chứ không phải một con số ai đó chép. */
  {
    const raSai = join(san, 'doi_chung_am.mp4');
    let chet = false;
    try {
      execFileSync(
        FFMPEG,
        ['-hide_banner', '-nostdin', '-loglevel', 'error', '-n', '-i', nguon,
          '-vf', 'scale=5376:3072:flags=lanczos', '-c:v', 'h264_videotoolbox', '-q:v', '75',
          '-pix_fmt', 'yuv420p', '-an', raSai],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );
      // Thoát 0 vẫn chưa chắc có file dùng được — ffmpeg từng ghi ra một vỏ rỗng.
      chet = !existsSync(raSai) || statSync(raSai).size < 10_000;
    } catch {
      chet = true;
    }
    check('h264 ở 5376×3072 THẬT SỰ chết → trần 4096 mỗi cạnh là số đo, không phải số chép', chet);
  }
} finally {
  rmSync(san, { recursive: true, force: true });
}

console.log(`\n${hong.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${dem - hong.length}/${dem} phép thử (ffmpeg chạy THẬT)\n`);
if (hong.length > 0) {
  for (const d of hong) console.error(`  ✗ ${d}`);
  process.exit(1);
}
console.log('PASS MINIMAX_UPSCALE_REAL_RUN');
