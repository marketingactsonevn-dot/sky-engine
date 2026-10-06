/**
 * `npm run minimax:do-preset` — CÔNG CỤ ĐO PRESET CHO ĐẠI CA TỰ BẤM.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ TRẢ LỜI ĐÚNG MỘT CÂU HỎI MÀ MÃ NGUỒN KHÔNG TRẢ LỜI ĐƯỢC:
 * «trên MÁY NÀY, ở KHỔ NÀY, mỗi mức chất lượng mất bao nhiêu giây và ăn bao nhiêu RAM?»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Ba bộ số trong `src/minimax/core/presets.ts` là MẶC ĐỊNH CÔNG BỐ của engine — chúng đúng vì
 * `h3.h` nói thế, không cần đo để biết. Nhưng «đúng» không trả lời được «bao lâu», mà «bao lâu»
 * mới là thứ quyết định app dùng có sướng hay không. Sổ đo hiện có (`preset-bench.ts`) chỉ có số
 * ở 864×480 · 39 khung — KHÔNG phải khổ app dùng, và cột giây của nó còn nhiễm trôi trong phiên.
 * Công cụ này đo ở đúng khổ sản xuất, có đối chứng, rồi in ra một bảng điền thẳng được vào
 * `BENCH_B` của sổ ấy.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO NÓ MẶC ĐỊNH CHẠY KHÔ, VÀ VÌ SAO ĐÓ KHÔNG PHẢI SỰ RỤT RÈ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Máy này là máy SẢN XUẤT. Một lượt đo chiếm GPU 100%, và một loạt ba mức thì chiếm rất lâu —
 * sáng 30/08 một loạt như thế đã ăn hơn hai tiếng và làm Đại ca không dùng được máy. Lệnh đứng:
 * «việc test là của tôi, không phải của bạn».
 *
 * Nên: KHÔNG cờ nào ⇒ CHẠY KHÔ. Nó in ra đúng những lệnh sẽ chạy, đúng thứ tự, rồi thoát —
 * không một byte nào chạm GPU. Muốn chạy thật phải gõ thêm `--that`, một cách CÓ Ý THỨC.
 * Người viết công cụ này chưa từng chạy nó thật một lần nào; mọi con số dưới đây sẽ là con số
 * đầu tiên, và nó là của Đại ca.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁCH DÙNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   npm run minimax:do-preset                    ← chạy khô: xem sẽ chạy gì, không đốt GPU
 *   npm run minimax:do-preset -- --that          ← chạy thật, ba mức, khổ 1344×768 · 124 khung
 *   npm run minimax:do-preset -- --that --muc draft,balanced
 *   npm run minimax:do-preset -- --that --khung 243        (10 giây — đắt hơn NHIỀU)
 *   npm run minimax:do-preset -- --that --doi-chung        (thêm lượt CHẠY LẠI mức đầu ở cuối)
 *
 * Cờ khác: `--anh <đường dẫn>` ảnh khung đầu (mặc định: tự tìm trong scratchpad) ·
 *          `--kho <đường dẫn>` kho model · `--ra <thư mục>` nơi đổ video · `--h3 <đường dẫn>`
 *          binary h3 · `--prompt "<chữ>"`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐN ĐIỀU PHẢI BIẾT TRƯỚC KHI TIN BẢNG NÓ IN RA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ① SỐ ĐO TRÔI TRONG PHIÊN, và trôi đủ để ĐẢO CHIỀU kết luận. Đo được ngày 30/08: `video VAE
 *    decoder` làm đúng cùng một khối việc ở mọi lượt mà ba lượt liên tiếp cho 297,6 → 256,8 →
 *    225,0 giây — máy nhanh dần khi nó rảnh dần. Vì thế `--doi-chung` chạy LẠI mức đầu tiên ở
 *    cuối loạt: hai con số của cùng một cấu hình cho biết phiên đo trôi bao nhiêu, và mọi so
 *    sánh nhỏ hơn khoảng trôi ấy là so sánh vô nghĩa.
 * ② ĐÓNG HẾT thứ khác trước khi bấm. Trình duyệt, Final Cut, một lượt render Fast Cut đang
 *    chạy — mỗi thứ đều ăn vào cùng một GPU và làm bảng nói dối.
 * ③ Nó đo bằng CLI `h3`, không qua cầu. Ba chỗ lệch đã soi và cả ba vô hại cho cột giây — chép
 *    ở đầu `preset-bench.ts`, đọc một lần rồi khỏi lo.
 * ④ CỘT GIÂY KHÔNG PHẢI LỜI HỨA cho người dùng cuối. Nó là số của MỘT máy, MỘT prompt, MỘT ảnh
 *    đầu vào. App KHÔNG được hiện con số nào suy ra từ đây thành «còn khoảng N phút».
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ASPECT_SIZES, PRESETS } from '../../src/minimax/core/presets';
import { isTemporalShape } from '../../src/minimax/core/timing';
import type { MiniMaxPreset } from '../../src/minimax/core/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = resolve(APP, '..');

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC CỜ — thuần, không đụng đĩa, để phần dưới chỉ còn một đường đi
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const MUC_HOP_LE: readonly MiniMaxPreset[] = ['draft', 'balanced', 'high'];

interface Cau {
  that: boolean;
  muc: MiniMaxPreset[];
  khung: number;
  rong: number;
  cao: number;
  doiChung: boolean;
  anh: string | null;
  kho: string;
  ra: string;
  h3: string;
  prompt: string;
}

function docCo(argv: readonly string[]): Cau {
  const lay = (ten: string): string | null => {
    const i = argv.indexOf(`--${ten}`);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
  };
  const co = (ten: string): boolean => argv.includes(`--${ten}`);

  const mucRaw = lay('muc');
  const muc = mucRaw
    ? mucRaw.split(',').map((s) => s.trim()).filter((s): s is MiniMaxPreset => (MUC_HOP_LE as readonly string[]).includes(s))
    : [...MUC_HOP_LE];

  const khungRaw = lay('khung');
  // Khổ mặc định = ĐÚNG khổ app dùng nhiều nhất: 16:9 (1344×768) · 124 khung (5 giây).
  const size = ASPECT_SIZES['16:9'];
  return {
    that: co('that'),
    muc,
    khung: khungRaw ? Number(khungRaw) : 124,
    rong: size.width,
    cao: size.height,
    doiChung: co('doi-chung'),
    anh: lay('anh'),
    kho: lay('kho') ?? '/Users/Shared/AI_LIBRARY/SKY_Engine/MiniMax-H3',
    ra: lay('ra') ?? join(REPO, 'scratchpad-wf', 'do-preset'),
    h3: lay('h3') ?? join(homedir(), 'Library', 'Caches', 'SKYEngine', 'h3-metal', 'src', 'h3'),
    // Prompt CỐ ĐỊNH và tả một cảnh có CHUYỂN ĐỘNG RÕ: một prompt tĩnh làm mọi mức trông
    // giống nhau, và khi ấy bảng không phân biệt được gì. Đổi prompt là đổi cả bảng — nếu đổi
    // thì phải đo lại TẤT CẢ các hàng, không chỉ hàng mới.
    prompt:
      lay('prompt') ??
      'a close portrait of a woman turning her head slowly toward the camera, soft window light, shallow depth of field',
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DỰNG LOẠT LƯỢT ĐO
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface Luot {
  nhan: string;
  muc: MiniMaxPreset;
  steps: number;
  ditLayers: number;
  denoiseReuse: number;
  raFile: string;
  /** Lượt CHẠY LẠI mức đầu ở cuối loạt — dùng để đo TRÔI TRONG PHIÊN, không phải một mức mới. */
  laDoiChung: boolean;
}

function dungLoat(c: Cau): Luot[] {
  const loat: Luot[] = c.muc.map((m) => ({
    nhan: m,
    muc: m,
    steps: PRESETS[m].steps,
    ditLayers: PRESETS[m].ditLayers,
    denoiseReuse: PRESETS[m].denoiseReuse,
    raFile: join(c.ra, `${m}-${c.rong}x${c.cao}-${c.khung}f.mp4`),
    laDoiChung: false,
  }));
  if (c.doiChung && loat.length > 0) {
    const dau = loat[0];
    loat.push({ ...dau, nhan: `${dau.muc} (chạy lại)`, raFile: dau.raFile.replace(/\.mp4$/, '-lai.mp4'), laDoiChung: true });
  }
  return loat;
}

function dungArgv(c: Cau, l: Luot): string[] {
  const a = [
    '--profile',
    '-d', c.kho,
    '-p', c.prompt,
    '--width', String(c.rong),
    '--height', String(c.cao),
    '--frames', String(c.khung),
    '--steps', String(l.steps),
    '--layers', String(l.ditLayers),
    '--reuse', String(l.denoiseReuse),
    '--seed', '42', // seed CỐ ĐỊNH — khác seed là khác video, so nhau vô nghĩa
    '-o', l.raFile,
  ];
  if (c.anh) a.splice(6, 0, '--first-frame', c.anh);
  return a;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC NHẬT KÝ `--profile`
   ══════════════════════════════════════════════════════════════════════════════════════════
   Khuôn dòng, nguyên văn `h3_gpu.m:190-194`:
       h3 profile: <nhãn 24 ký tự> <pha 14 ký tự> wall=%8.3fs encode=… peak=%7.3fGiB …
   Ta chỉ cần ba thứ: giây denoise (nhãn có «DiT»), giây giải mã video, và đỉnh bộ nhớ GPU. */

interface DocDuoc {
  denoiseS: number;
  vaeDecodeS: number;
  peakGib: number;
}

export function docProfile(nhatKy: string): DocDuoc {
  let denoiseS = 0;
  let vaeDecodeS = 0;
  let peakGib = 0;
  for (const dong of nhatKy.split('\n')) {
    if (!dong.startsWith('h3 profile:')) continue;
    const wall = /wall=\s*([\d.]+)s/.exec(dong);
    const peak = /peak=\s*([\d.]+)GiB/.exec(dong);
    if (peak) peakGib = Math.max(peakGib, Number(peak[1]));
    if (!wall) continue;
    const giay = Number(wall[1]);
    // CỘNG DỒN chứ không lấy max, và cộng dồn là AN TOÀN chứ không phải cẩu thả. Engine có
    // HAI nhãn denoise ở hai đường thực thi thay thế nhau — `h3_dit.c:2783` phát «GPU Euler
    // denoise», `h3_dit.c:2982` phát «Euler denoise» — và mỗi lượt chỉ đi MỘT đường, nên cộng
    // hai nhãn không đội số. Còn nếu một đường phát mốc NHIỀU LẦN trong một lượt thì lấy max
    // sẽ báo thiếu, im lặng, và không ai kiểm được bằng mắt. Cộng dồn đúng ở cả hai ca.
    if (/Euler denoise/.test(dong)) denoiseS += giay;
    else if (/video VAE decoder/.test(dong)) vaeDecodeS += giay;
  }
  return { denoiseS, vaeDecodeS, peakGib };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẠY MỘT LƯỢT — có theo dõi RAM, có đường huỷ SẠCH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface KetQua extends DocDuoc {
  luot: Luot;
  wallS: number;
  rssGb: number;
  ma: number | null;
}

/** Tiến trình con đang sống — SIGINT đọc biến này để giết đúng nó. §O: không để mồ côi. */
let dangChay: ChildProcess | null = null;
let daNgat = false;

function chayMot(c: Cau, l: Luot): Promise<KetQua> {
  return new Promise((xong) => {
    const t0 = Date.now();
    const con = spawn(c.h3, dungArgv(c, l), { stdio: ['ignore', 'inherit', 'pipe'] });
    dangChay = con;
    let nhatKy = '';
    con.stderr?.on('data', (b: Buffer) => {
      const s = b.toString();
      nhatKy += s;
      process.stderr.write(s); // để Đại ca thấy tiến độ thật, không phải một dấu nháy câm
    });

    // RAM ĐỈNH bằng `ps` mỗi giây. Đây là RSS của TIẾN TRÌNH, khác với `peak=` của nhật ký
    // (đỉnh cấp phát Metal). Hai con số nói hai chuyện và cả hai đều đáng biết: RSS là thứ làm
    // máy bắt đầu nén bộ nhớ, `peak=` là thứ làm engine tự chết.
    let rssKb = 0;
    const dongHo = setInterval(() => {
      if (con.pid === undefined) return;
      const ps = spawn('ps', ['-o', 'rss=', '-p', String(con.pid)], { stdio: ['ignore', 'pipe', 'ignore'] });
      ps.stdout.on('data', (b: Buffer) => {
        const v = Number(b.toString().trim());
        if (Number.isFinite(v)) rssKb = Math.max(rssKb, v);
      });
    }, 1000);

    con.on('close', (ma) => {
      clearInterval(dongHo);
      dangChay = null;
      xong({
        luot: l,
        wallS: (Date.now() - t0) / 1000,
        rssGb: rssKb / (1024 * 1024),
        ma,
        ...docProfile(nhatKy),
      });
    });
  });
}

/* Ctrl-C PHẢI CẮT SẠCH (§O: cuối lượt `pgrep` không còn gì). Một lượt h3 bỏ mặc sẽ tiếp tục ăn
   GPU 100% sau khi terminal đã đóng — đúng thứ làm Đại ca không dùng được máy sáng 30/08.
   SIGTERM trước để engine kịp đóng Metal context; nếu 5 giây nữa còn sống thì SIGKILL. */
process.on('SIGINT', () => {
  daNgat = true;
  console.error('\n\n⏹  Ctrl-C — đang cắt lượt đang chạy…');
  const con = dangChay;
  if (con && con.pid !== undefined) {
    try { process.kill(con.pid, 'SIGTERM'); } catch { /* đã chết rồi thì thôi */ }
    setTimeout(() => {
      try { if (con.pid !== undefined) process.kill(con.pid, 'SIGKILL'); } catch { /* xong rồi */ }
      console.error('   đã cắt. Kiểm lại bằng: pgrep -fl h3');
      process.exit(130);
    }, 5000);
  } else {
    process.exit(130);
  }
});

/* ══════════════════════════════════════════════════════════════════════════════════════════
   IN BẢNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function g(x: number): string {
  return x.toFixed(1).replace('.', ',');
}

function inBang(kq: readonly KetQua[]): void {
  console.log('\n══════════════════════════════════════════════════════════════════════════════════');
  console.log('BẢNG ĐO — giây tường · giây denoise · giây giải mã video · RAM đỉnh');
  console.log('══════════════════════════════════════════════════════════════════════════════════');
  const cot = ['mức', 'bước', 'lớp', 'reuse', 'tổng (s)', 'denoise (s)', 'VAE (s)', 'RSS (GB)', 'GPU đỉnh (GiB)'];
  console.log(cot.map((c, i) => (i === 0 ? c.padEnd(18) : c.padStart(14))).join(''));
  for (const r of kq) {
    console.log(
      [
        r.luot.nhan.padEnd(18),
        String(r.luot.steps).padStart(14),
        String(r.luot.ditLayers).padStart(14),
        String(r.luot.denoiseReuse).padStart(14),
        g(r.wallS).padStart(14),
        g(r.denoiseS).padStart(14),
        g(r.vaeDecodeS).padStart(14),
        g(r.rssGb).padStart(14),
        g(r.peakGib).padStart(14),
      ].join(''),
    );
  }
  console.log('\nVideo ra — MỞ RA XEM BẰNG MẮT, đừng chỉ đọc số (SSIM không bắt được «bố cục đổi»):');
  for (const r of kq) console.log(`  ${r.luot.nhan.padEnd(18)} ${r.luot.raFile}`);

  const lai = kq.find((r) => r.luot.laDoiChung);
  const dau = kq.find((r) => !r.luot.laDoiChung && lai !== undefined && r.luot.muc === lai.luot.muc);
  if (lai && dau) {
    const lech = Math.abs(lai.wallS - dau.wallS);
    const pt = dau.wallS > 0 ? (lech / dau.wallS) * 100 : 0;
    console.log('\n── TRÔI TRONG PHIÊN (cùng một cấu hình, đo đầu và cuối loạt) ─────────────────');
    console.log(`   ${g(dau.wallS)} s  →  ${g(lai.wallS)} s   ⇒ lệch ${g(pt)} %`);
    console.log('   ⚠️  MỌI khác biệt NHỎ HƠN con số này giữa hai mức là nhiễu, không phải kết quả.');
  }
  console.log('\nĐiền vào `BENCH_B` trong `app/scripts/minimax/preset-bench.ts` rồi chạy');
  console.log('`npm run check:minimax:preset-bench` — gate sẽ soi khuôn của từng hàng.\n');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THÂN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

async function than(): Promise<void> {
  const c = docCo(process.argv.slice(2));

  // Ảnh khung đầu: tìm hộ trong scratchpad nếu Đại ca không đưa. KHÔNG bắt buộc — không có ảnh
  // thì lượt đo là T2V thuần, vẫn so được với nhau (miễn là CẢ LOẠT cùng kiểu).
  if (c.anh === null) {
    const thu = join(REPO, 'scratchpad-wf');
    if (existsSync(thu)) {
      for (const d of readdirSync(thu)) {
        const ung = join(thu, d, `frame0-${c.rong}.png`);
        if (existsSync(ung) && statSync(ung).isFile()) { c.anh = ung; break; }
      }
    }
  }

  const loat = dungLoat(c);
  const soLuot = loat.length;

  console.log('══════════════════════════════════════════════════════════════════════════════════');
  console.log('ĐO PRESET MINIMAX — h3 CLI, pin đang ghim');
  console.log('══════════════════════════════════════════════════════════════════════════════════');
  console.log(`  khổ            ${c.rong} × ${c.cao}`);
  console.log(`  số khung       ${c.khung}${isTemporalShape(c.khung) ? '' : '   ⚠️ KHÔNG đúng khuôn 5+17n — engine sẽ tự làm tròn, số ghi vào sổ sẽ SAI'}`);
  console.log(`  kho model      ${c.kho}`);
  console.log(`  binary h3      ${c.h3}`);
  console.log(`  ảnh khung đầu  ${c.anh ?? '(không có — lượt T2V thuần)'}`);
  console.log(`  thư mục ra     ${c.ra}`);
  console.log(`  số lượt        ${soLuot}`);
  console.log('');
  console.log('  ⚠️  MỖI LƯỢT CHIẾM GPU 100%. Không ai đo đường cong ấy trên máy này nên KHÔNG có');
  console.log('      con số phút nào để hứa — chỉ biết một loạt tương tự sáng 30/08 đã chạy HƠN');
  console.log('      HAI TIẾNG và làm máy không dùng được việc khác trong suốt thời gian ấy.');
  console.log('      Đóng hết thứ khác trước khi bấm. Ctrl-C cắt sạch, không để tiến trình mồ côi.');
  console.log('');

  console.log('── CÁC LỆNH SẼ CHẠY, ĐÚNG THỨ TỰ ───────────────────────────────────────────────');
  for (const l of loat) {
    console.log(`\n  # ${l.nhan}${l.laDoiChung ? '  ← lượt đối chứng, đo TRÔI TRONG PHIÊN' : ''}`);
    console.log(`  ${[c.h3, ...dungArgv(c, l)].map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a)).join(' ')}`);
  }
  console.log('');

  if (!c.that) {
    console.log('══════════════════════════════════════════════════════════════════════════════════');
    console.log('CHẠY KHÔ — KHÔNG một byte nào chạm GPU. Không lượt nào đã chạy.');
    console.log('Muốn chạy thật:  npm run minimax:do-preset -- --that');
    console.log('Nên thêm         --doi-chung   để biết phiên đo trôi bao nhiêu (đọc đầu file).');
    console.log('══════════════════════════════════════════════════════════════════════════════════');
    return;
  }

  // ── Từ đây là chạy thật. Soát điều kiện TRƯỚC khi đốt giây nào. ────────────────────────
  const thieu: string[] = [];
  if (!existsSync(c.h3)) thieu.push(`không thấy binary h3 tại ${c.h3} (dựng bằng: bash app/dong-goi-h3.sh)`);
  if (!existsSync(c.kho)) thieu.push(`không thấy kho model tại ${c.kho}`);
  if (c.anh !== null && !existsSync(c.anh)) thieu.push(`không thấy ảnh khung đầu tại ${c.anh}`);
  if (!isTemporalShape(c.khung)) thieu.push(`số khung ${c.khung} không đúng khuôn 5+17n — chọn 124, 243 hoặc 362`);
  if (thieu.length > 0) {
    console.error('✗ KHÔNG CHẠY ĐƯỢC:');
    for (const t of thieu) console.error(`   · ${t}`);
    process.exit(1);
  }
  mkdirSync(c.ra, { recursive: true });

  const kq: KetQua[] = [];
  for (let i = 0; i < loat.length; i++) {
    if (daNgat) break;
    const l = loat[i];
    console.log(`\n▶ [${i + 1}/${soLuot}] ${l.nhan} — ${l.steps} bước · ${l.ditLayers} lớp · reuse ${l.denoiseReuse}`);
    const r = await chayMot(c, l);
    if (r.ma !== 0) {
      // MỘT LƯỢT CHẾT KHÔNG PHẢI LÝ DO CHẠY LẠI CẢ LOẠT. In ra rồi đi tiếp: bảng thiếu một hàng
      // vẫn đọc được, còn chạy lại là đốt thêm hàng chục phút GPU cho một thứ có thể chết lại.
      console.error(`   ✗ lượt này thoát với mã ${r.ma} — bỏ qua, loạt vẫn đi tiếp`);
      continue;
    }
    kq.push(r);
  }

  if (kq.length === 0) {
    console.error('\n✗ Không lượt nào chạy xong — không có bảng để in.');
    process.exit(1);
  }
  inBang(kq);
}

/* CHỈ CHẠY KHI CHÍNH FILE NÀY LÀ ĐIỂM VÀO. Gate `check:minimax:do-preset` nhập `docProfile` từ
   đây để thử bộ đọc nhật ký; không có cửa này thì mỗi lần gate nhập là công cụ tự chạy một lượt
   theo argv CỦA GATE — vô hại hôm nay (mặc định khô) nhưng đúng loại bẫy chỉ nổ vào ngày ai đó
   đổi mặc định. Một hàm `main` phải có cửa của nó. */
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  void than();
}
