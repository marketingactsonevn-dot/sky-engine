/**
 * PHÉP ĐO SỐNG — đường sinh ảnh chạy THẬT, từ `sd-cli` tới thanh tiến độ. (mũi A6, 31/08)
 *
 * ==========================================================================================
 * VÌ SAO CÓ FILE NÀY, VÀ VÌ SAO NÓ KHÔNG PHẢI MỘT GATE
 * ==========================================================================================
 * §6-ter của bản bàn giao Codex cũ (đã bỏ) kết bằng một dòng cảnh báo bằng chữ hoa: **CHƯA AI BẤM THỬ
 * NÚT TRONG APP ĐANG CHẠY**. Năm gate `check:sdcpp:*` xanh, `cargo test sdcpp` xanh — nhưng
 * xanh ở đó chỉ nghĩa là **lõi** đúng. Câu hỏi chưa ai trả lời được bằng số là câu này:
 *
 *     khối byte thật của `sd-cli` có làm THANH TIẾN ĐỘ NHÚC NHÍCH THEO BƯỚC không,
 *     hay nó đứng im rồi nhảy phắt lên 100 %?
 *
 * Đây là phép đo, không phải gate: nó **spawn engine thật, nạp ~7 GB trọng số thật, sinh một
 * tấm ảnh thật**, mất vài giây và cần trọng số có mặt trên đĩa. Nhét nó vào `check:tatca` là
 * biến một cổng 3 giây thành một cổng vài phút và làm cả cây đỏ trên máy chưa tải trọng số.
 * Nên nó sống theo lệ `do-*` của repo (`do-muot.ts`, `do-pin.ts`, `do-perf.ts`): chạy tay khi
 * cần một con số, không chạy trong cổng.
 *
 * ==========================================================================================
 * NÓ MÔ PHỎNG ĐÚNG CÁI GÌ
 * ==========================================================================================
 * `src-tauri/src/sdcpp.rs` **không phân tích tiến độ** (quyết định (1) ở đầu file ấy): nó đọc
 * stdout bằng `read(&mut buf)` theo KHỐI và `emit` nguyên khối byte qua sự kiện `sdcpp-tiendo`;
 * `lib/sdcpp/cuaSinhAnh.ts` nuôi thẳng khối ấy vào `BoDocTienDo.nap()`. Tức là giữa engine và
 * thanh tiến độ, tầng Rust là một **ống dẫn trong suốt**.
 *
 * Nên phép đo này thay đúng cái ống ấy bằng `child.stdout.on('data')` của Node — cùng ngữ nghĩa
 * «khối byte đến lúc nào thì đẩy đi lúc ấy» — rồi nuôi vào **CHÍNH** `BoDocTienDo` mà app dùng.
 * Cái nó đo được: mẫu dò có khớp chữ thật của engine không · thanh có nhiều hơn một nhịp không ·
 * thanh có đơn điệu không · có chạm 100 % trước sự kiện xong thật không.
 *
 * Cái nó KHÔNG đo được, phải nói thẳng ra: `invoke`/`listen` của Tauri, và React vẽ ra pixel.
 * Hai thứ ấy chỉ chứng minh được bằng mắt trong một cửa sổ app đang chạy.
 *
 * ==========================================================================================
 * CÁCH CHẠY
 * ==========================================================================================
 *     npm run do:sdcpp:sinh              # sinh một tấm, in từng nhịp thanh tiến độ
 *     npm run do:sdcpp:sinh -- --huy 3   # bấm Huỷ sau 3 giây, rồi đếm tiến trình còn sống (§O)
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BoDocTienDo, type TrangThaiTienDo } from '../../src/lib/sdcpp/tiendo';
import { KHO_CHUNG, DANH_SACH_TRANG } from '../../src/lib/sdcpp/model';

const GOC = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

/** Cùng phép tìm sidecar mà `sdcpp.rs::tim_sd_cli` dùng cho bản dev. */
const SD_CLI = join(GOC, 'src-tauri', 'binaries', 'sd-cli-aarch64-apple-darwin');

/**
 * Ba file, ĐỌC TỪ `model.ts` — không gõ lại tên ở đây. Gõ lại là đẻ bản sao thứ hai của một
 * danh sách đã có gate canh, và bản sao ấy sẽ lệch đúng vào ngày ai đó đổi tên một file.
 */
const BA_FILE = DANH_SACH_TRANG.map((m) => m.ten);

function chetVoi(cau: string): never {
  console.error(`\n✗ ${cau}\n`);
  process.exit(1);
}

async function main() {
  const dsHuy = process.argv.indexOf('--huy');
  const giayHuy = dsHuy >= 0 ? Number(process.argv[dsHuy + 1] ?? '3') : 0;

  if (!existsSync(SD_CLI)) {
    chetVoi(`chưa có sidecar ${SD_CLI} — chạy \`bash app/dong-goi-sdcpp.sh\` (~5 phút, cần cmake)`);
  }
  const thieu = BA_FILE.filter((t) => !existsSync(join(KHO_CHUNG, t)));
  if (thieu.length) chetVoi(`thiếu trọng số trong ${KHO_CHUNG}: ${thieu.join(', ')}`);

  const san = mkdtempSync(join(tmpdir(), 'sky-do-sinh-'));
  const raAnh = join(san, 'do-sinh.png');

  // Đúng vector tham số mà `sdcpp.rs::dung_args` dựng — ba cờ FLUX.2 là hợp đồng thật của
  // `sd-cli`: text encoder qua `--llm` (KHÔNG phải `--t5xxl`), VAE là file đã đổi tên.
  const args = [
    '-M', 'img_gen',
    '--diffusion-model', join(KHO_CHUNG, BA_FILE[0]!),
    '--llm', join(KHO_CHUNG, BA_FILE[1]!),
    '--vae', join(KHO_CHUNG, BA_FILE[2]!),
    '-p', 'a red apple on a white table',
    '-W', '256', '-H', '256',
    '--steps', '4',
    '--seed', '42',
    '--batch-count', '1',
    '-o', raAnh,
  ];

  console.log('\n═══ PHÉP ĐO SỐNG — ĐƯỜNG SINH ẢNH ═══');
  console.log(`engine : ${SD_CLI} (${statSync(SD_CLI).size.toLocaleString('vi-VN')} byte)`);
  console.log(`kho    : ${KHO_CHUNG}`);
  console.log(`đề bài : a red apple on a white table · 256×256 · 4 bước · seed 42\n`);

  const doc = new BoDocTienDo();
  const nhip: TrangThaiTienDo[] = [];
  const t0 = Date.now();
  const giay = () => ((Date.now() - t0) / 1000).toFixed(2).padStart(6);

  const con = spawn(SD_CLI, args, { stdio: ['ignore', 'pipe', 'pipe'] });

  console.log(`${giay()}s  ${veThanh(doc.hienTai())}   ← hiện NGAY khi bấm, không để màn hình câm`);

  // ỐNG DẪN TRONG SUỐT — đúng vai của `sdcpp.rs`: khối byte đến lúc nào thì đẩy đi lúc ấy.
  // KHÔNG cắt theo dòng ở đây; cắt theo dòng chính là cái bẫy `\r` mà `tiendo.ts` sinh ra để chặn.
  con.stdout.on('data', (khoi: Buffer) => {
    for (const tt of doc.nap(khoi.toString('utf8'))) {
      nhip.push(tt);
      console.log(`${giay()}s  ${veThanh(tt)}`);
    }
  });
  con.stderr.on('data', () => {});

  let daHuy = false;
  if (giayHuy > 0) {
    setTimeout(() => {
      daHuy = true;
      console.log(`${giay()}s  ⟵ BẤM HUỶ (giết cả nhóm, đúng lệ \`sdcpp.rs::giet\`)`);
      try { process.kill(-con.pid!, 'SIGKILL'); } catch { /* nhóm đã chết */ }
      try { con.kill('SIGKILL'); } catch { /* con đã chết */ }
    }, giayHuy * 1000);
  }

  const ma: number = await new Promise((ok) => con.on('close', (c) => ok(c ?? -1)));

  if (daHuy) {
    // §O — cú Huỷ phải để lại một máy SẠCH, không một `sd-cli` nào còn giữ ~7 GB RAM.
    await new Promise((r) => setTimeout(r, 2000));
    const con_song = await demTienTrinh();
    console.log(`\nsau huỷ 2 s: ${con_song} tiến trình sd-cli còn sống`);
    console.log(con_song === 0 ? '\n✓ §O SẠCH — huỷ giết được tiến trình con trong 2 giây\n'
                               : '\n✗ §O BẨN — còn tiến trình sống sau khi huỷ\n');
    process.exit(con_song === 0 ? 0 : 1);
  }

  // Chỉ ĐÂY thanh mới được chạm 100 % — luật §N-ter-3, và nó đúng là hợp đồng của `cuaSinhAnh`.
  if (ma === 0 && existsSync(raAnh)) {
    const tt = doc.xong();
    nhip.push(tt);
    console.log(`${giay()}s  ${veThanh(tt)}`);
  }

  console.log('\n─── NGHIỆM THU ───');
  const chay = nhip.filter((n) => n.pha === 'dang-chay');
  const buoc = chay.map((n) => (n as { buoc: number }).buoc);
  const pt = chay.map((n) => (n as { phanTram: number }).phanTram);

  const luat: Array<[boolean, string]> = [
    [ma === 0, `sd-cli thoát 0 (thật: ${ma})`],
    [existsSync(raAnh), `có file ảnh ra (${existsSync(raAnh) ? statSync(raAnh).size.toLocaleString('vi-VN') + ' byte' : 'KHÔNG CÓ'})`],
    // Đây là câu hỏi trung tâm của cả phép đo: NHIỀU HƠN MỘT nhịp ⇒ thanh nhúc nhích theo bước,
    // không phải đứng im rồi nhảy phắt. Một nhịp duy nhất là triệu chứng của đọc-theo-dòng.
    [chay.length > 1, `thanh có ${chay.length} nhịp (>1 ⇒ nhúc nhích theo bước, không nhảy phắt)`],
    [buoc.every((b, i) => i === 0 || b > buoc[i - 1]!), `thanh ĐƠN ĐIỆU: ${buoc.join(' → ')}`],
    // Các dòng nạp tensor của engine cũng có dạng `248/298` nhưng đơn vị là `GB/s` — mẫu dò phải
    // lọc chúng ra, không thì thanh chạy tới 100 % trước khi bước lấy mẫu đầu tiên bắt đầu.
    [pt.every((p) => p <= 99), `chưa xong thì chưa chạm 100 %: ${pt.join('% → ')}%`],
    [nhip.at(-1)?.pha === 'xong', 'nhịp cuối là sự kiện XONG THẬT (100 %)'],
  ];
  let do_ = 0;
  for (const [ok, cau] of luat) {
    console.log(`  ${ok ? '✓' : '✗'} ${cau}`);
    if (!ok) do_++;
  }

  const con_song = await demTienTrinh();
  console.log(`  ${con_song === 0 ? '✓' : '✗'} §O: ${con_song} tiến trình sd-cli còn sống sau lượt`);
  if (con_song !== 0) do_++;

  console.log(do_ === 0 ? `\n✓ ĐƯỜNG SINH ẢNH THÔNG — ${chay.length} nhịp thật, ảnh ra đúng khổ\n`
                        : `\n✗ ${do_} luật hỏng\n`);
  process.exit(do_ === 0 ? 0 : 1);
}

function veThanh(tt: TrangThaiTienDo): string {
  if (tt.pha === 'nap-model') return '[▮▮▮▮ bất định ▮▮▮▮]  đang nạp model (~7 GB, engine câm)';
  if (tt.pha === 'xong') return `[${'█'.repeat(20)}] 100 %  XONG (file đã nằm trên đĩa)`;
  const o = Math.round((tt.phanTram / 100) * 20);
  return `[${'█'.repeat(o)}${'░'.repeat(20 - o)}] ${String(tt.phanTram).padStart(3)} %  bước ${tt.buoc}/${tt.tong} — ${tt.tocDo} ${tt.donVi}`;
}

async function demTienTrinh(): Promise<number> {
  return new Promise((ok) => {
    const p = spawn('pgrep', ['-f', 'sd-cli-aarch64-apple-darwin']);
    let ra = '';
    p.stdout.on('data', (d) => { ra += d; });
    p.on('close', () => ok(ra.trim() ? ra.trim().split('\n').length : 0));
  });
}

void main();
