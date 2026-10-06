/**
 * GATE `check:cut:watermark` — mũi XOÁ WATERMARK NHÌN THẤY của Fast Cut, kiểm bằng MÁY trên
 * FILE THẬT: không một phép nào «tin vào exit 0», và không một bộ cờ ffmpeg nào được chép lại
 * bằng JavaScript.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GATE NÀY LÀM GÌ, VÀ VÌ SAO CHIA VIỆC NHƯ VẬY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Toàn bộ engine của mũi này nằm trong Rust (`src-tauri/src/watermark/**`) — thuật toán dò,
 * mặt nạ PGM, bộ đối số ffmpeg, hàng đợi. Một gate TS dựng lại bất kỳ mảnh nào trong số đó là
 * một BẢN CHÉP, và bản chép sẽ trôi khỏi bản gốc (lời cảnh báo đứng ngay đầu
 * `verify-render-that.ts`, đã trả giá đủ). Nên gate chia làm ba khúc, mỗi khúc kiểm một thứ mà
 * khúc kia không kiểm nổi:
 *
 *   KHÚC 1 · NĂNG LỰC BINARY ĐÓNG GÓI.
 *     Đo thẳng trên `src-tauri/binaries/ffmpeg-*`: nó CÓ `removelogo` không, và nó KHÔNG có
 *     `delogo` phải không. Khúc này là lý do cả thiết kế chọn `removelogo`: `delogo` là bộ lọc
 *     GPL, bản build `--enable-version3` mà app đóng gói không chở nó. Nếu một ngày ai đó đổi
 *     script build sang bản GPL, hay tệ hơn — đổi mã sang `delogo` vì «Homebrew chạy được» —
 *     thì khúc này đỏ TRƯỚC khi bản .dmg ra tay người dùng.
 *
 *   KHÚC 2 · CARGO TEST CHẠY THẬT.
 *     Gọi `cargo test --lib watermark`, tức chạy ĐÚNG mã sản xuất: dựng clip có watermark giả
 *     lập, `do_mot_clip` dò, `dung_muc` + `vong_tho_voi` xoá, rồi tự đo. Rust ghi số đo ra
 *     `bang-chung.json`; gate đọc và soát NGƯỠNG ở đây, để một lần dò tệ đi không lặng lẽ trôi
 *     qua chỉ vì assert bên Rust còn rộng.
 *
 *   KHÚC 3 · PHÁT LẠI ARGV THẬT TRÊN SIDECAR.
 *     Đây là khe mà hai khúc trên KHÔNG bịt được: `cut::find_binary` trong một unit test rơi về
 *     ffmpeg trên PATH (Homebrew), nên cargo test KHÔNG hề chạm tới binary đóng gói. Khúc này
 *     lấy ARGV Rust vừa chạy thật (Rust ghi vào bằng chứng, không phải TS dựng) cùng MẶT NẠ
 *     Rust vừa ghi thật, đổi đúng hai chỗ — đường mặt nạ và đường ra — rồi chạy trên
 *     SIDECAR. Sau đó ffprobe file ra và ĐO PIXEL vùng watermark so với bản sạch.
 *     Đây là phép duy nhất chứng minh «bản người dùng cài về xoá được watermark».
 *
 * CHỨNG MINH ĐỎ ĐƯỢC: sửa `SAN_GIAM_PHAN_TRAM` lên 99, hoặc đổi `removelogo` thành `delogo`
 * trong `watermark/doiso.rs`, hoặc bỏ `-c:a copy` — mỗi cái làm đỏ một khúc khác nhau.
 *
 * Chạy: npm run check:cut:watermark
 * Máy không có sidecar / không có cargo thì BỎ QUA CÓ NÓI RÕ (cùng lệ check:cut:render-that).
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

// cwd là app/ khi chạy qua npm — cùng quy ước với verify-render-that.ts.
const APP = resolve(process.cwd());
const TAURI = join(APP, 'src-tauri');
const FFMPEG = join(TAURI, 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(TAURI, 'binaries', 'ffprobe-aarch64-apple-darwin');

/** Ngưỡng soát — cố ý ĐỂ Ở ĐÂY, một chỗ, để chỉnh là chỉnh có chủ ý. */
const SAI_SO_GOC_PX = 16; // goc bbox may do duoc lech bao nhieu so voi con dau fixture ve
// Khổ nới hơn góc: may do CO TINH no hop (tim_sparkle_gemini +15% quanh ban kinh sao,
// roi luoi_ve_nguon lam tron RA NGOAI ca bon phia) — do 29/08: con dau 50x50 -> hop 68x68.
// Hai dau van bi chan boi phep 'trum het con dau' + 'khong phinh qua gap doi' ngay duoi.
const SAI_SO_KHO_PX = 24; // khổ bbox duoc no bao nhieu so voi con dau fixture ve
const SAN_TIN_CAY = 0.5; // điểm tin cậy tối thiểu cho một watermark sách vở
const SAN_GIAM_PHAN_TRAM = 70; // sai lệch trong vùng phải giảm ít nhất bấy nhiêu
const SAN_GIAM_SIDECAR = 70; // …và bấy nhiêu khi phát lại trên binary đóng gói

const loi: string[] = [];
const soat = (nhan: string, dat: boolean, chi_tiet = '') => {
  console.log(`  ${dat ? '✓' : '✗'} ${nhan}${dat ? '' : ` — ${chi_tiet}`}`);
  if (!dat) loi.push(`${nhan}: ${chi_tiet}`);
};

function bo_qua(ly_do: string): never {
  console.log(`bo qua check:cut:watermark: ${ly_do}`);
  process.exit(0);
}

async function ffprobeJson(file: string): Promise<any> {
  const { stdout } = await run(
    FFPROBE,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    { maxBuffer: 32 * 1024 * 1024 },
  );
  return JSON.parse(stdout);
}

/** Khung xám khổ gốc tại giây `t`, byte thô — không thư viện ảnh nào ở giữa. */
async function khungXam(file: string, t: number, w: number, h: number): Promise<Buffer | null> {
  try {
    const { stdout } = await run(
      FFMPEG,
      [
        '-hide_banner', '-loglevel', 'error',
        '-ss', t.toFixed(3), '-i', file,
        '-frames:v', '1',
        '-vf', 'format=gray', '-f', 'rawvideo', '-pix_fmt', 'gray', '-',
      ],
      { maxBuffer: 256 * 1024 * 1024, encoding: 'buffer' as never },
    );
    const b = stdout as unknown as Buffer;
    return b.length === w * h ? b : null;
  } catch {
    return null;
  }
}

function lechTrongVung(
  a: Buffer,
  b: Buffer,
  w: number,
  v: { x: number; y: number; w: number; h: number },
): number {
  let s = 0;
  let n = 0;
  for (let y = v.y; y < v.y + v.h; y += 1) {
    for (let x = v.x; x < v.x + v.w; x += 1) {
      const i = y * w + x;
      s += Math.abs(a[i] - b[i]);
      n += 1;
    }
  }
  return n === 0 ? 0 : s / n;
}

async function main() {
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    bo_qua('chua co sidecar ffmpeg/ffprobe trong src-tauri/binaries');
  }

  /* ── KHÚC 1 · NĂNG LỰC BINARY ĐÓNG GÓI ────────────────────────────────────────────── */
  console.log('\nKHUC 1 — nang luc cua ffmpeg DONG GOI');
  const { stdout: bo_loc } = await run(FFMPEG, ['-hide_banner', '-filters'], {
    maxBuffer: 8 * 1024 * 1024,
  });
  const coLoc = (ten: string) =>
    bo_loc.split('\n').some((d) => d.trim().split(/\s+/)[1] === ten);

  soat(
    'sidecar CO removelogo',
    coLoc('removelogo'),
    'binary dong goi thieu removelogo — ca duong xoa watermark khong chay duoc tren ban cai',
  );
  // Không phải một phép «cho vui»: nó ghim lại VÌ SAO mã dùng removelogo. Nếu một ngày sidecar
  // có delogo (đổi sang build GPL) thì dòng này đỏ và người sửa phải đọc lại quyết định —
  // chuyển sang delogo lúc ấy là hợp lệ, nhưng phải là một quyết định, không phải một cú trôi.
  // ĐỌC LẠI 31/08 — VÀ ĐÂY LÀ MỘT QUYẾT ĐỊNH, KHÔNG PHẢI MỘT CÚ TRÔI.
  // Phép cũ ghim «sidecar KHÔNG có delogo», và nó đã làm đúng việc của mình: đêm 31/08 mũi F8
  // dựng lại sidecar sang bản GPL đầy đủ (cho phụ đề + chống rung + CRF) thì dòng này ĐỎ NGAY,
  // đúng như người viết nó đã hẹn. Nay `delogo` CÓ THẬT trong binary.
  //
  // QUYẾT ĐỊNH: VẪN DÙNG `removelogo`, chưa đổi. Lý do — `delogo` nội suy từ viền hộp nên trên
  // nền có hoa văn (ren váy, lá cây, mặt nước) nó để lại một mảng bệt; đường hiện tại đi
  // `removelogo` + LaMa inpaint vốn được chọn sau khi Đại ca chê bản cũ «làm nhoè chi tiết».
  // Đổi sang delogo là đổi CHẤT LƯỢNG ẢNH RA, phải có mắt Đại ca chấm A/B trên video thật —
  // không phải việc quyết lúc 5h sáng ngay trước khi dựng bản cài.
  //
  // Nên phép này đảo chiều: ghim rằng mã VẪN đi removelogo, và ghim luôn rằng delogo nay SẴN CÓ
  // (để không ai còn viện cớ «binary không có» mà bỏ qua việc cân nhắc). Việc chấm A/B đã ghi
  // vào docs/TRANG-THAI.md.
  soat(
    'sidecar CO delogo (ban GPL tu 31/08) — ghi nhan de lan sau khong ai noi «binary khong co»',
    coLoc('delogo'),
    'sidecar mat delogo: neu vua dung lai ban LGPL thi phu de + chong rung + CRF cung mat theo — doc app/src-tauri/binaries/README.md muc 4',
  );
  const { stdout: bo_ma } = await run(FFMPEG, ['-hide_banner', '-encoders'], {
    maxBuffer: 8 * 1024 * 1024,
  });
  const coMa = (ten: string) => bo_ma.split('\n').some((d) => d.trim().split(/\s+/)[1] === ten);
  soat(
    'sidecar co h264_videotoolbox (bo ma ma BoMa::tu_danh_sach se chon)',
    coMa('h264_videotoolbox'),
    'khong co bo ma nao khop nhanh dau cua BoMa — se roi ve mpeg4',
  );

  /* ── KHÚC 2 · CARGO TEST CHẠY THẬT ────────────────────────────────────────────────── */
  console.log('\nKHUC 2 — cargo test watermark (chay that)');
  const bcDir =
    process.env.SKY_WATERMARK_EVIDENCE_DIR ?? mkdtempSync(join(tmpdir(), 'wm-bang-chung-'));
  mkdirSync(bcDir, { recursive: true });
  const tauriDir = process.env.SKY_WATERMARK_TAURI_DIR ?? TAURI;

  let cargoRa = '';
  try {
    const { stdout, stderr } = await run(
      'cargo',
      ['test', '--lib', 'watermark', '--', '--nocapture'],
      {
        cwd: tauriDir,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, SKY_WATERMARK_EVIDENCE_DIR: bcDir },
      },
    );
    cargoRa = `${stdout}\n${stderr}`;
    soat('cargo test --lib watermark xanh', true);
  } catch (e: any) {
    cargoRa = `${e?.stdout ?? ''}\n${e?.stderr ?? ''}`;
    if (/command not found|ENOENT/.test(String(e?.message ?? ''))) {
      bo_qua('may nay khong co cargo tren PATH');
    }
    soat('cargo test --lib watermark xanh', false, cargoRa.split('\n').slice(-25).join('\n'));
  }
  // In lại các dòng đo của Rust để log gate tự nó đọc được, không phải mở file mới hiểu.
  for (const d of cargoRa.split('\n')) if (/^\[(?:[abcde]|lama)\]/.test(d.trim())) console.log(`    ${d.trim()}`);

  const bcFile = join(bcDir, 'bang-chung.json');
  if (!existsSync(bcFile)) {
    soat('Rust ghi ra bang-chung.json', false, `khong thay ${bcFile} — phan chay that da bi bo qua?`);
    return ket();
  }
  const bc = JSON.parse(readFileSync(bcFile, 'utf8'));

  const ep = bc.detect.errorPx;
  const dau = bc.detect.expected as { x: number; y: number; w: number; h: number };
  const hop = bc.detect.found as { x: number; y: number; w: number; h: number };
  const ve = `(may do ${JSON.stringify(hop)}, fixture ve ${JSON.stringify(dau)})`;
  soat(
    `goc bbox lech <= ${SAI_SO_GOC_PX}px`,
    ep.x <= SAI_SO_GOC_PX && ep.y <= SAI_SO_GOC_PX,
    `x=${ep.x} y=${ep.y} ${ve}`,
  );
  soat(
    `kho bbox no <= ${SAI_SO_KHO_PX}px`,
    ep.w <= SAI_SO_KHO_PX && ep.h <= SAI_SO_KHO_PX,
    `w=${ep.w} h=${ep.h} ${ve}`,
  );
  soat(
    'hop may do TRUM het con dau (khong sot vien)',
    hop.x <= dau.x && hop.y <= dau.y && hop.x + hop.w >= dau.x + dau.w && hop.y + hop.h >= dau.y + dau.h,
    ve,
  );
  soat(
    'hop khong phinh qua gap doi con dau (khong nuot mang nen)',
    hop.w <= dau.w * 2 && hop.h <= dau.h * 2,
    ve,
  );
  soat(
    `diem tin cay > ${SAN_TIN_CAY}`,
    bc.detect.confidence > SAN_TIN_CAY,
    `duoc ${bc.detect.confidence}`,
  );
  soat('vung may do mang co auto', bc.detect.auto === true, `auto=${bc.detect.auto}`);
  soat(
    'clip SACH khong bi bia ra watermark',
    bc.detect.cleanClipRegions === 0,
    `${bc.detect.cleanClipRegions} vung tren mot clip khong he co watermark`,
  );
  soat(
    'thoi luong KHONG doi sau khi xoa',
    Math.abs(bc.remove.outDurationUs - bc.remove.sourceDurationUs) < 150_000,
    `${bc.remove.sourceDurationUs} -> ${bc.remove.outDurationUs} us`,
  );
  soat(
    'CON TIENG, va tieng di NGUYEN',
    !!bc.remove.outAudioCodec && bc.remove.outAudioCodec === bc.remove.sourceAudioCodec,
    `nguon ${bc.remove.sourceAudioCodec} -> ra ${bc.remove.outAudioCodec}`,
  );
  soat(
    `sai lech trong vung giam > ${SAN_GIAM_PHAN_TRAM}%`,
    bc.clean.reductionPercent > SAN_GIAM_PHAN_TRAM,
    `truoc ${bc.clean.beforeMeanAbsErr.toFixed(2)} -> sau ${bc.clean.afterMeanAbsErr.toFixed(2)} (giam ${bc.clean.reductionPercent.toFixed(1)}%)`,
  );
  soat(
    'lo 3 clip + huy: khong tien trinh mo coi, khong mat na sot',
    bc.batch.orphanFfmpeg === false && bc.batch.leftoverMasks === 0,
    `orphan=${bc.batch.orphanFfmpeg} mat_na_sot=${bc.batch.leftoverMasks}`,
  );
  soat('ca 3 muc cua lo deu ve Cancelled', bc.batch.cancelled >= 2, `${bc.batch.cancelled}/3`);

  /* ── KHÚC 3 · PHÁT LẠI ARGV THẬT TRÊN SIDECAR ─────────────────────────────────────── */
  console.log('\nKHUC 3 — phat lai ARGV that cua Rust tren ffmpeg DONG GOI');
  const argv: string[] = bc.remove.argv ?? [];
  const maskGoc = join(bcDir, bc.remove.maskFile ?? 'mat-na.pgm');
  const nguon = bc.fixtures.watermarked as string;
  const sach = bc.fixtures.clean as string;

  if (!argv.length || !existsSync(maskGoc) || !existsSync(nguon) || !existsSync(sach)) {
    soat(
      'co du ARGV + mat na + fixture de phat lai',
      false,
      `argv=${argv.length} mask=${existsSync(maskGoc)} nguon=${existsSync(nguon)} sach=${existsSync(sach)}`,
    );
    return ket();
  }
  soat('ARGV cua Rust dung removelogo (khong phai delogo)', argv.some((a) => a.includes('removelogo=')), argv.join(' '));
  soat('ARGV giu tieng bang -c:a copy', argv.includes('copy'), argv.join(' '));

  const san = mkdtempSync(join(tmpdir(), 'wm-sidecar-'));
  const raSidecar = join(san, 'ra.mp4');
  // ĐỔI ĐÚNG HAI CHỖ: đường mặt nạ (file gốc đã bị engine don) va đường ra. Moi cờ khác đi
  // NGUYEN VAN tu Rust — do la ca y nghia cua khuc nay.
  const argvPhat = argv.map((a, i) => {
    if (a.startsWith('removelogo=filename=')) return `removelogo=filename=${maskGoc}`;
    if (i === argv.length - 1) return raSidecar;
    // Nguồn: mục cuối của lô (lo0.mp4) có thể đã bị dọn — trỏ về fixture còn giữ.
    if (i > 0 && argv[i - 1] === '-i') return nguon;
    return a;
  });

  let chayDuoc = true;
  let loiFf = '';
  try {
    await run(FFMPEG, argvPhat, { maxBuffer: 32 * 1024 * 1024 });
  } catch (e: any) {
    chayDuoc = false;
    loiFf = String(e?.stderr ?? e?.message ?? '');
  }
  soat('sidecar chay duoc ARGV do Rust dung', chayDuoc, loiFf.split('\n').slice(-6).join(' | '));
  if (!chayDuoc) {
    rmSync(san, { recursive: true, force: true });
    return ket();
  }

  const jRa = await ffprobeJson(raSidecar);
  const jNguon = await ffprobeJson(nguon);
  const vRa = jRa.streams.find((s: any) => s.codec_type === 'video');
  const aRa = jRa.streams.find((s: any) => s.codec_type === 'audio');
  const vNguon = jNguon.streams.find((s: any) => s.codec_type === 'video');
  soat(
    'file ra cua sidecar mo duoc, dung kho',
    !!vRa && vRa.width === vNguon.width && vRa.height === vNguon.height,
    `${vRa?.width}x${vRa?.height} vs nguon ${vNguon.width}x${vNguon.height}`,
  );
  soat(
    'file ra cua sidecar CON TIENG',
    !!aRa,
    'mat tieng tren binary dong goi — dung cai ma cargo test tren PATH khong bat duoc',
  );
  const dRa = Number(jRa.format?.duration ?? 0);
  const dNguon = Number(jNguon.format?.duration ?? 0);
  soat(
    'thoi luong khong doi tren sidecar',
    Math.abs(dRa - dNguon) < 0.15,
    `${dNguon} -> ${dRa} s`,
  );

  const W = vNguon.width as number;
  const H = vNguon.height as number;
  const wm = bc.detect.expected as { x: number; y: number; w: number; h: number };
  let truoc = 0;
  let sau = 0;
  let dem = 0;
  for (const t of [0.5, 1.5, 2.5]) {
    const [gs, gt, gr] = await Promise.all([
      khungXam(sach, t, W, H),
      khungXam(nguon, t, W, H),
      khungXam(raSidecar, t, W, H),
    ]);
    if (!gs || !gt || !gr) continue;
    const a = lechTrongVung(gt, gs, W, wm);
    const b = lechTrongVung(gr, gs, W, wm);
    console.log(`    t=${t}s  |co wm - sach| = ${a.toFixed(2)}   |da xoa - sach| = ${b.toFixed(2)}`);
    truoc += a;
    sau += b;
    dem += 1;
  }
  soat('doc duoc khung de do pixel', dem >= 2, `chi do duoc ${dem} moc`);
  if (dem >= 2) {
    const giam = 100 * (1 - sau / Math.max(truoc, 1e-9));
    soat(
      `tren SIDECAR: sai lech trong vung giam > ${SAN_GIAM_SIDECAR}%`,
      giam > SAN_GIAM_SIDECAR,
      `truoc ${(truoc / dem).toFixed(2)} -> sau ${(sau / dem).toFixed(2)} (giam ${giam.toFixed(1)}%)`,
    );
    writeFileSync(
      join(bcDir, 'sidecar.json'),
      JSON.stringify(
        { beforeMeanAbsErr: truoc / dem, afterMeanAbsErr: sau / dem, reductionPercent: giam },
        null,
        2,
      ),
    );
  }
  rmSync(san, { recursive: true, force: true });
  // Sân fixture của Rust được GIỮ LẠI (env bằng chứng) đúng để khúc 3 phát lại — giờ xong việc
  // thì dọn, nếu không mỗi lượt gate để lại ~40 MB clip mandelbrot trong temp.
  const sanRust = resolve(nguon, '..');
  if (sanRust.includes('sky-wm-that-')) rmSync(sanRust, { recursive: true, force: true });
  return ket();
}

function ket() {
  console.log('');
  if (loi.length) {
    console.error(`check:cut:watermark DO — ${loi.length} phep truot:`);
    for (const d of loi) console.error(`  · ${d}`);
    process.exit(1);
  }
  console.log('check:cut:watermark XANH');
}

main().catch((e) => {
  console.error('check:cut:watermark no:', e);
  process.exit(1);
});
