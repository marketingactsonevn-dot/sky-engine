#!/usr/bin/env node
/**
 * GATE `check:download:speedtest:app` — ĐO TỐC ĐỘ INTERNET THẬT TRONG BẢN `.app` (DL-01, gói D, 10/09).
 *
 * Lái bản `.app` đã ký qua `SKY_SELFTEST` với kịch bản `?kichban=speedtest` (xem đầu
 * `src/tukiem/doSpeedtest.tsx`): engine `@cloudflare/speedtest` chạy trong iframe cùng gốc qua
 * CSP thật của Tauri tới speed.cloudflare.com. CẦN MẠNG — không mạng thì đỏ, đúng sự thật.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-speedtest.mjs [--giu]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:download:speedtest:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-speedtest-${process.pid}`);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 170;

function chet(msg) {
  throw new Error(msg);
}
function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_BED_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:download:speedtest:app', { bien: ['SKY_BED_BIN'],
      goiY: 'gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:cut:bed:app).' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:download:speedtest:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  const raJson = join(SAN, 'ket-qua-speedtest.json');
  console.log(`▸ binary   ${bin}`);
  let con = null;
  const loi = [];
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=speedtest',
      SKY_SELFTEST_FIXTURE: '[]',
      SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10),
    };
    console.log(`▸ chạy     SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=speedtest (hạn ${HAN_GIAY} s, cần mạng)`);
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));
    const batDau = Date.now();
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, 'check:download:speedtest:app', (k) => k.buoc, () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    if (bang(kq, loi.join(''))) process.exitCode = 1;
  } finally {
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
    else console.log(`▸ giữ sân  ${SAN}`);
  }
}

function bang(kq, log) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => {
    console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`);
    if (!ok) hong += 1;
  };
  const b = kq.buoc ?? {};
  if (b.loi) {
    console.error(log);
    P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]);
  }
  P('app mount được <App> thật trong WKWebView', b.mount === true, kq.moiTruong?.url ?? '');
  console.log('  — 1 · idle');
  P('thẻ «Internet speed» có mặt trong cột tuỳ chọn', b.theCo === true);
  P('idle: KHÔNG iframe engine, pha idle, ba «—»', b.idleKhongIframe === true && b.idlePha === 'idle' && b.idleBaGach === true, `pha=${b.idlePha}`);
  console.log('  — 2 · đo THẬT qua CSP của bản cài tới speed.cloudflare.com');
  P('bấm Run test ⇒ ĐÚNG MỘT iframe /speedtest.html mọc', b.iframeMoc === true && String(b.iframeSrc ?? '').endsWith('/speedtest.html'), b.iframeSrc ?? '');
  P('pha tới download (engine đi qua latency); nút thành «Stop»; mẫu băng thông thật đã về', b.thayDownload === true && b.nutLucChay === 'Stop' && b.mauDownKhiChay >= 0, `nút=${b.nutLucChay} mẫu=${b.mauDownKhiChay}`);
  P(`xong trong ${b.giayLuot} s (≤ 45), pha cuối completed`, b.xong === true && b.phaCuoi === 'completed', `pha=${b.phaCuoi} thứ tự=${JSON.stringify(b.phaThay)}`);
  const k = b.ketQua ?? {};
  P(`ba số THẬT > 0: ↓ ${k.down} Mbps · ↑ ${k.up} Mbps · ping ${k.ping} ms; mẫu ↓${k.mauDown} ↑${k.mauUp}`, k.down > 0 && k.up > 0 && k.ping > 0 && k.mauDown >= 2, JSON.stringify(k));
  /* Engine báo `onResultsChange({type})` theo từng LƯỢT kết quả, và nó xen kẽ download/upload giữa
     các nấc byte (đo thật 10/09: download → latency → download → upload → download → upload). Thẻ
     nói đúng pha engine đang đo — nên phép này đòi ĐỦ ba pha + kết ở completed, không đòi một thứ
     tự mà engine không hứa. */
  const thay = Array.isArray(b.phaThay) ? b.phaThay : [];
  P('đủ ba pha latency · download · upload, kết ở completed (engine xen kẽ nấc byte — không đòi thứ tự cứng)',
    ['latency', 'download', 'upload'].every((x) => thay.includes(x)) && thay[thay.length - 1] === 'completed', JSON.stringify(thay));
  console.log('  — 3 · sau khi xong');
  P('iframe được gỡ (engine không sống sau lượt)', b.iframeGoSauXong === true);
  P(`resource timing của TRANG CHÍNH không bị engine xoá (${JSON.stringify(b.timingTrangChinh)}: sau ≥ trước)`, Array.isArray(b.timingTrangChinh) && b.timingTrangChinh[1] >= b.timingTrangChinh[0]);
  P('nút thành «Test again», dòng «Measured …», có sparkline từ mẫu thật', b.nutSauXong === 'Test again' && String(b.dongTrangThai ?? '').startsWith('Measured') && b.sparkline >= 1, `${b.nutSauXong} · ${b.dongTrangThai} · spark=${b.sparkline}`);
  console.log('  — 4 · Stop giữa chừng');
  P(`Stop ⇒ iframe biến khỏi cây trong ${b.stopTreMs} ms (< 300), pha cancelled, nút «Test again»`, b.stopGoIframe === true && b.stopTreMs < 300 && b.stopPha === 'cancelled' && b.stopNut === 'Test again', `pha=${b.stopPha} nút=${b.stopNut}`);
  console.log('  — 5 · đổi workspace khi đang đo');
  P('rời Download ⇒ iframe gỡ (request thật dừng), pha cancelled', b.roiWsGoIframe === true && b.roiWsPha === 'cancelled', `pha=${b.roiWsPha}`);
  P('quay lại ⇒ thẻ còn, trạng thái gần nhất giữ (không tự chạy lại)', b.veWsTheCo === true && b.veWsGiuPha === true);
  console.log('  — 6 · ba lượt Run/Stop liền');
  P('mỗi lượt đúng một iframe, cuối cùng không iframe mồ côi', b.baLuotToiDaIframe === 1 && b.baLuotConIframe === 0, `max=${b.baLuotToiDaIframe} còn=${b.baLuotConIframe}`);
  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ speedtest:app — engine thật qua CSP thật, iframe gỡ khi xong/Stop/rời workspace: đủ bằng chứng trên .app'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}

main().catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
