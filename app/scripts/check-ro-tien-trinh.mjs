#!/usr/bin/env node
/**
 * BÀN ĐO «BÀN ĐO CÓ BỊ GIẬT ĐỔ KHÔNG, VÀ CÓ ĐỂ LẠI RÁC KHÔNG» — mũi L, 12/09.
 *
 *   node scripts/check-ro-tien-trinh.mjs              → phải XANH sau cú sửa
 *   node scripts/check-ro-tien-trinh.mjs --phachoi    → ĐỐI CHỨNG DƯƠNG, phải ĐỎ
 *
 * ============================================================================================
 * ĐO CÁI GÌ
 * ============================================================================================
 * Chạy gate Chrome `check:retouch:crop:that` MỘT LƯỢT, và trong lúc nó đang đo thì LƯU MỘT FILE
 * trong kho (đúng việc bốn người cùng sửa cây này làm suốt ngày). Rồi hỏi ba câu, mỗi câu một
 * con số:
 *
 *   ① gate có xanh không — mã thoát của nó
 *   ② còn tiến trình nào của gate sống sót không — `pgrep` theo khuôn tên
 *   ③ ba cổng mạng của gate có còn ai giữ không — buộc thử lại từng cổng
 *
 * ============================================================================================
 * ĐỐI CHỨNG DƯƠNG — VÌ SAO PHẢI CÓ `--phachoi`
 * ============================================================================================
 * Luật kho: mọi bàn đo phải có một nhánh DỰNG LẠI ĐÚNG CON BUG, không thì không biết bàn đo mù
 * hay là mã đã lành. Ở đây nhánh ấy đặt `SKY_DO_BAT_HMR=1`, tức bật lại đúng cái canh file + nạp
 * nóng mà cú sửa đã tắt (xem `scripts/vite-ban-do.mjs`). Con bug gốc trở lại nguyên hình:
 *
 *     [vite] (client) page reload scripts/…
 *     CDP Runtime.evaluate lỗi: {"code":-32000,"message":"Inspected target navigated or closed"}
 *
 * Chạy `--phachoi` mà vẫn XANH nghĩa là bàn đo này KHÔNG nhìn thấy con bug — lúc ấy chính bàn đo
 * hỏng, chứ không phải mã lành. Nên nhánh phá hoại XANH cũng là ĐỎ.
 *
 * File bị lưu là CHÍNH FILE NÀY (`utimes`, không đổi một byte nội dung): không đụng `src/`, không
 * để lại gì phải dọn, và vẫn nằm trong gốc mà vite canh.
 */
import { spawn } from 'node:child_process';
import { execFile } from 'node:child_process';
import { utimesSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { congRanh } from './cong-mang.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const TOI = fileURLToPath(import.meta.url);
const PHA_HOI = process.argv.includes('--phachoi');
const chay = promisify(execFile);

/** Cổng quen của `check:retouch:crop:that` (trang + CDP) và của người lái bàn cân. */
const CONG_CANH = [5196, 9330];
/** Khuôn tên của mọi tiến trình mà gate này có quyền đẻ ra. */
const KHUON_TIEN_TRINH = 'chay-ban-can|chay-crop-that|do-chrome-profile';

const ket = [];
const ghi = (ok, ten, chi = '') => {
  ket.push({ ok, ten, chi });
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${chi ? ` — ${chi}` : ''}`);
};

/** Danh sách pid khớp khuôn. `pgrep` không thấy gì thì thoát mã 1 — đó là 0 tiến trình, không lỗi. */
async function pidKhop(khuon) {
  try {
    const { stdout } = await chay('pgrep', ['-f', khuon]);
    return stdout.trim().split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

const nghi = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(
    `▸ đo rò tiến trình / giật đổ bàn đo — ${PHA_HOI ? 'NHÁNH PHÁ HOẠI (phải ĐỎ)' : 'nhánh thật (phải XANH)'}\n`,
  );

  const truoc = await pidKhop(KHUON_TIEN_TRINH);
  console.log(`  (trước: ${truoc.length} tiến trình khớp khuôn — của người khác, không đụng)\n`);

  const t0 = Date.now();
  const con = spawn('npm', ['run', '--silent', 'check:retouch:crop:that'], {
    cwd: APP,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...(PHA_HOI ? { SKY_DO_BAT_HMR: '1' } : {}) },
  });
  let log = '';
  con.stdout.on('data', (b) => { log += b; });
  con.stderr.on('data', (b) => { log += b; });

  /* GIẾT CHA PHẢI GIẾT CON — luật đứng của Boss, và một bàn đo về rò tiến trình mà tự nó rò thì
     còn tệ hơn không có. Ctrl-C lên bàn đo này phải kéo theo cả lượt gate bên dưới. */
  const donCon = () => { try { con.kill('SIGKILL'); } catch { /* con chết rồi */ } };
  for (const dau of ['SIGINT', 'SIGTERM']) {
    process.on(dau, () => { donCon(); process.exit(130); });
  }
  process.on('exit', donCon);

  /* CÚ LƯU FILE. Ba nhịp cách nhau 4 s để chắc chắn có ít nhất một nhịp rơi đúng lúc bảng đo đang
     chạy, dù máy nhanh chậm thế nào. */
  const xong = new Promise((tra) => con.on('close', tra));
  const bam = (async () => {
    for (let i = 0; i < 3; i += 1) {
      await nghi(6000);
      if (con.exitCode !== null) return;
      const gio = new Date();
      utimesSync(TOI, gio, gio);
      console.log(`  … nhịp ${i + 1}: vừa lưu một file trong kho (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  })();

  const ma = await xong;
  await bam;
  const giay = ((Date.now() - t0) / 1000).toFixed(1).replace('.', ',');
  console.log('');

  const xanhGate = ma === 0;
  if (PHA_HOI) {
    ghi(!xanhGate, 'phá hoại · bật lại canh file ⇒ gate PHẢI đỏ', `mã ${ma} · ${giay} s`);
    ghi(
      /navigated or closed|page reload/.test(log),
      'phá hoại · lý do đỏ đúng là trang bị nạp lại giữa lúc đo',
      (log.match(/(Inspected target navigated or closed|page reload [^\n]{0,40})/) ?? ['(không thấy'])[0],
    );
  } else {
    ghi(xanhGate, 'gate xanh DÙ có người lưu file giữa lúc đo', `mã ${ma} · ${giay} s`);
    ghi(
      !/navigated or closed|page reload/.test(log),
      'không một dòng «page reload» nào lọt vào lượt đo',
    );
  }

  /* ② rác tiến trình — chỉ tính cái MỚI so với lúc bắt đầu, không đụng tiến trình của người khác. */
  await nghi(1500);
  const sau = await pidKhop(KHUON_TIEN_TRINH);
  const moi = sau.filter((p) => !truoc.includes(p));
  ghi(moi.length === 0, 'không tiến trình nào của gate sống sót', `${moi.length} pid mới${moi.length ? ` (${moi.join(' ')})` : ''}`);

  /* ③ cổng mạng — phải nhả hết. */
  for (const c of CONG_CANH) {
    ghi(await congRanh(c), `cổng ${c} đã nhả`);
  }

  const do_ = ket.filter((k) => !k.ok);
  console.log(
    `\n${do_.length === 0 ? '✓' : '✗'} check:ro:tientrinh — ${ket.length} phép, ${do_.length} ✗`,
  );
  if (do_.length > 0) {
    console.log('\n─── nguyên văn lượt chạy ───\n' + log.slice(-3000));
  }
  process.exit(do_.length === 0 ? 0 : 1);
}

main();
