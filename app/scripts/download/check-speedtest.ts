/**
 * GATE `check:download:speedtest` — DL-01 Tốc độ Internet (gói D, 10/09): adapter + sổ nguồn + thẻ.
 *
 *   npx tsx scripts/download/check-speedtest.ts
 *
 * Ba phần, ba loại bằng chứng:
 *   A · MÁY TRẠNG THÁI của adapter với KHUNG GIẢ (không mạng, không engine): idle không dựng
 *       khung; start hai lần = một khung; pha đi latency → download → upload; cancel gỡ khung và
 *       callback cũ rơi vào thinh không; kết quả một phần; đơn vị `bps / 1_000_000`; hết hạn 40 s
 *       (tiêm 60 ms) ⇒ partial; nhịp UI ≤ 4/s; trần mẫu; 20 lượt liền không tăng người nghe/khung;
 *       dispose gỡ sạch.
 *   B · SỔ NGUỒN + CẤU HÌNH đọc từ đĩa: pin CHÍNH XÁC `1.14.0` trong package.json, LICENSE MIT của
 *       Cloudflare nằm cạnh, GHI-NGUON khai đúng số bản, engine chỉ được import ở `trongKhung.ts`,
 *       cấu hình không log lên Cloudflare/không cookie/không TURN/autoStart false, tổng byte lịch đo
 *       ≤ 128 MiB, CSP mở đúng host, `speedtest.html` có mặt và nằm trong rollup input, không file
 *       nào ngoài engine đọc resource timing.
 *   C · THẺ trên DOM thật (jsdom, Vite ssr): «—» ×3 + «Run test» lúc idle; «Stop» + câu pha lúc
 *       chạy; số + «Test again» + sparkline khi xong; lỗi một metric không đổ cả thẻ.
 *
 * Bằng chứng MẠNG THẬT + WKWebView là `check:download:speedtest:app` (sau `tauri build`).
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { moMoiTruong, bamTrai } from '../../scripts/cut/dom-that';

const APP = resolve(import.meta.dirname, '..', '..');
const failures: string[] = [];
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}
const nhip = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

/** Khung giả: ghi lại mọi cú `chay`/`huy`, cho gate tự tay bắn callback. */
function taoKhungGia(so: { tao: number; huy: number; cb: import('../../src/download/speedtest/cauHinhDo').CallbackKhung | null }) {
  return () => {
    so.tao += 1;
    return {
      chay: (cb: import('../../src/download/speedtest/cauHinhDo').CallbackKhung) => {
        so.cb = cb;
      },
      huy: () => {
        so.huy += 1;
      },
    };
  };
}

async function phanA(): Promise<void> {
  console.log('\nA — adapter với khung giả');
  const { taoSpeedtestAdapter } = await import('../../src/download/speedtest/adapter');
  const { bpsSangMbps } = await import('../../src/download/speedtest/cauHinhDo');

  const so = { tao: 0, huy: 0, cb: null as import('../../src/download/speedtest/cauHinhDo').CallbackKhung | null };
  /* Hạn tiêm 150 ms (không phải 60): các phép giữa lượt đầu có nhịp chờ cộng dồn ~70 ms, và với hạn
     60 ms lượt ấy HẾT HẠN giữa chừng một cách im lặng — nhìn không ra vì hết hạn trước 13/09 không đổi
     số nào mà các phép kia đọc. */
  const ad = taoSpeedtestAdapter({ taoKhung: taoKhungGia(so), hanMs: 150, nhipMs: 20 });
  const phat: string[] = [];
  const huyNghe = ad.subscribe((tt) => phat.push(tt.phase));

  check('idle: KHÔNG dựng khung, không request', so.tao === 0 && ad.trangThai().phase === 'idle');
  check('idle: ba metric là null (chưa đo), không phải 0', ad.trangThai().downloadMbps === null && ad.trangThai().uploadMbps === null && ad.trangThai().pingMs === null);

  const id1 = ad.start();
  const id2 = ad.start();
  check('start ⇒ đúng MỘT khung; start lần hai khi đang chạy trả cùng mã lượt, không dựng khung thứ hai', so.tao === 1 && id1 === id2 && id1 === 1);
  check('pha đầu là latency', ad.trangThai().phase === 'latency');
  so.cb!.onPha('download');
  so.cb!.onMau('download', 87_500_000);
  so.cb!.onMau('download', 90_000_000);
  check('pha download + mẫu vào (Mbps = bps/1e6: 87.5, 90)', ad.trangThai().phase === 'download' && JSON.stringify(ad.trangThai().mauDown) === '[87.5,90]', JSON.stringify(ad.trangThai().mauDown));
  check('đổi đơn vị đúng: 87 500 000 bps → 87.5 Mbps (không phải 83.4 MiB, không phải 10.9 MB/s)', bpsSangMbps(87_500_000) === 87.5 && bpsSangMbps(1_048_576) === 1);
  // nhịp UI: bắn 30 mẫu trong 1 tick ⇒ người nghe nhận ≤ 2 lần (một tức thì + một theo nhịp)
  const truoc = phat.length;
  for (let i = 0; i < 30; i += 1) so.cb!.onMau('download', 50_000_000 + i);
  await nhip(40);
  check('30 mẫu trong một tick ⇒ ≤ 2 lần phát tới UI (nhịp ≤ 4/s)', phat.length - truoc <= 2, `${phat.length - truoc}`);
  /* SỐ CHẠY TRONG LÚC ĐO (13/09 — Boss: «ko hiển thị tiến trình thông số khi đang test mà chỉ hiện
     kết quả cuối»). Engine báo tạm tính giữa lượt; adapter phải chuyển nó lên NGAY (không đợi
     onXong) và KHÔNG được đổ nó vào ba trường số chốt. */
  const { tienDoLuot } = await import('../../src/download/speedtest/cauHinhDo');
  check('[tái hiện 13/09] giữa pha download, trước bản vá ba số đều null ⇒ thẻ đứng «—» suốt 40 s', ad.trangThai().downloadMbps === null);
  so.cb!.onTamTinh({ download: 62_500_000, latency: 14.26, soDiem: { latency: 20, download: 3, upload: 0 } });
  await nhip(30);
  const tSong = ad.trangThai();
  check('onTamTinh giữa lượt ⇒ tamDownMbps 62.5 + tamPingMs 14.3 hiện NGAY; số CHỐT vẫn null', tSong.tamDownMbps === 62.5 && tSong.tamPingMs === 14.3 && tSong.downloadMbps === null && tSong.pingMs === null, JSON.stringify(tSong));
  const tdMuon = 0.1 + 0.45 * (3 / 8);
  check(`tiến độ suy từ LỊCH ĐO: ping đủ + 3/8 điểm tải xuống ⇒ ${tdMuon.toFixed(4)}`, Math.abs(tSong.tienDo - tdMuon) < 1e-9, String(tSong.tienDo));
  check('chặng đã qua tính là ĐỦ dù engine bỏ nấc lớn (đường chậm): sang upload với 5/8 điểm xuống ⇒ ≥ 0,55', tienDoLuot('upload', { latency: 20, download: 5, upload: 0 }) >= 0.55);
  so.cb!.onPha('upload');
  /* KHÔNG LÙI — ca THẬT (soát chéo 13/09): bản đầu thử «điểm TẢI XUỐNG 8 → 2» trong pha tải lên, mà
     ở pha ấy chặng tải xuống luôn tính đủ ⇒ 0,55 dù có phép chặn hay không (gỡ `Math.max` vẫn xanh).
     Ca lùi được thật là điểm TẢI LÊN giảm trong CHÍNH pha tải lên: 3 ⇒ 0,7429, 1 ⇒ 0,6143. */
  so.cb!.onTamTinh({ download: 88_000_000, upload: 9_000_000, soDiem: { latency: 20, download: 8, upload: 3 } });
  await nhip(30);
  const tdSau3 = ad.trangThai().tienDo;
  so.cb!.onTamTinh({ download: 88_000_000, upload: 9_000_000, soDiem: { latency: 20, download: 8, upload: 1 } });
  await nhip(30);
  check(`tiến độ KHÔNG LÙI khi điểm tải lên báo 3 rồi 1 trong cùng pha (${tdSau3.toFixed(4)} → ${ad.trangThai().tienDo.toFixed(4)}; không chặn thì 0,6143)`,
    Math.abs(tdSau3 - (0.55 + 0.45 * 3 / 7)) < 1e-9 && ad.trangThai().tienDo >= tdSau3, String(ad.trangThai().tienDo));
  check('[đối chứng] đúng dãy ấy mà tính trần không chặn thì LÙI thật (0,6143 < 0,7429) — phép trên đo được',
    tienDoLuot('upload', { latency: 20, download: 8, upload: 1 }) < tienDoLuot('upload', { latency: 20, download: 8, upload: 3 }));
  so.cb!.onMau('upload', 20_000_000);
  so.cb!.onXong({ download: 88_000_000, upload: 21_000_000, latency: 12.34 }, { down: [80_000_000, 88_000_000], up: [20_000_000, 21_000_000] });
  const t1 = ad.trangThai();
  check('xong ⇒ tiến độ 1', t1.tienDo === 1, String(t1.tienDo));
  check('onXong ⇒ completed, số cuối từ TỔNG KẾT engine (88 · 21 · 12.3), không phải mẫu đỉnh', t1.phase === 'completed' && t1.downloadMbps === 88 && t1.uploadMbps === 21 && t1.pingMs === 12.3, JSON.stringify(t1));
  check('doLuc được ghi khi xong; mẫu sparkline là mẫu engine (2 + 2)', t1.doLuc !== null && t1.mauDown.length === 2 && t1.mauUp.length === 2);
  check('xong ⇒ khung bị gỡ (huy = 1)', so.huy === 1);

  // callback CŨ sau khi xong/lượt mới: rơi vào thinh không
  const cbCu = so.cb!;
  ad.start();
  cbCu.onPha('upload');
  cbCu.onXong({ download: 1_000_000 }, { down: [], up: [] });
  check('callback của lượt CŨ không đụng lượt mới (vẫn latency của lượt 2)', ad.trangThai().phase === 'latency' && ad.trangThai().runId === 2 && ad.trangThai().downloadMbps === null);
  // cancel giữa download: giữ metric đã có? (chưa có tổng kết ⇒ null), pha cancelled, khung gỡ
  so.cb!.onPha('download');
  so.cb!.onMau('download', 10_000_000);
  ad.cancel();
  check('cancel ⇒ cancelled + khung gỡ (huy = 2) + mã lượt tăng (callback cũ chết)', ad.trangThai().phase === 'cancelled' && so.huy === 2 && ad.trangThai().runId === 3);
  const cbHuy = so.cb!;
  cbHuy.onXong({ download: 5_000_000, upload: 5_000_000, latency: 5 }, { down: [], up: [] });
  check('onXong đến SAU cancel bị bỏ — vẫn cancelled, không số nào mọc', ad.trangThai().phase === 'cancelled' && ad.trangThai().downloadMbps === null);
  check('cancel khi không chạy là no-op', (ad.cancel(), ad.trangThai().phase === 'cancelled' && so.huy === 2));

  // kết quả một phần: upload lỗi
  ad.start();
  so.cb!.onPha('download');
  so.cb!.onPha('upload');
  so.cb!.onLoi('upload blocked');
  so.cb!.onXong({ download: 30_000_000, latency: 20 }, { down: [30_000_000], up: [] });
  const t2 = ad.trangThai();
  check('upload lỗi ⇒ partial: Download 30 + Ping 20 còn, Upload null + loi.upload', t2.phase === 'partial' && t2.downloadMbps === 30 && t2.pingMs === 20 && t2.uploadMbps === null && t2.loi.upload === 'upload blocked', JSON.stringify(t2));
  // không metric nào ⇒ error
  ad.start();
  so.cb!.onLoi('offline');
  so.cb!.onXong({}, { down: [], up: [] });
  check('không metric nào ⇒ error, loi.latency ghi câu lỗi', ad.trangThai().phase === 'error' && ad.trangThai().loi.latency === 'offline');
  // hết hạn
  ad.start();
  so.cb!.onPha('download');
  await nhip(220);
  check('hết hạn (tiêm 150 ms) ⇒ khung gỡ, error (chưa có metric), loi = timeout', ad.trangThai().phase === 'error' && ad.trangThai().loi.download === 'timeout' && so.cb !== null);
  /* HẾT HẠN / LỖI KẾT NỐI GIỮ SỐ CỦA CHẶNG ĐÃ QUA (soát chéo 13/09). Engine lỗi kết nối là tự dừng và
     KHÔNG BAO GIỜ báo xong (`dist/speedtest.js` onConnectionError ⇒ `#failed`, `pause()`), nên trước
     bản vá thẻ đếm giây suông tới 40 s rồi xoá luôn Ping 14 ms đang hiện. */
  const taHet = ad.start();
  so.cb!.onTamTinh({ latency: 14, soDiem: { latency: 20, download: 0, upload: 0 } });
  so.cb!.onPha('download');
  so.cb!.onTamTinh({ latency: 14, download: 62_500_000, soDiem: { latency: 20, download: 3, upload: 0 } });
  await nhip(220);
  const tHet = ad.trangThai();
  check('hết hạn giữa pha tải xuống ⇒ partial: Ping 14 (chặng ĐÃ QUA lên số chốt), Tải xuống không lên (chặng chưa trọn, loi timeout), Tải lên not-measured',
    tHet.runId === taHet && tHet.phase === 'partial' && tHet.pingMs === 14 && tHet.downloadMbps === null && tHet.loi.download === 'timeout' && tHet.loi.upload === 'not-measured', JSON.stringify(tHet));
  const taLoi = ad.start();
  so.cb!.onTamTinh({ latency: 20, soDiem: { latency: 20, download: 0, upload: 0 } });
  so.cb!.onPha('download');
  so.cb!.onTamTinh({ latency: 20, download: 40_000_000, soDiem: { latency: 20, download: 8, upload: 0 } });
  so.cb!.onPha('upload');
  const huyTruocLoi = so.huy;
  so.cb!.onLoi('HTTP 429');
  const tLoi = ad.trangThai();
  check('lỗi kết nối pha tải lên ⇒ CHỐT NGAY (không đợi 40 s): partial, Ping 20 + Tải xuống 40 lên số chốt, loi.upload = câu lỗi thật, khung gỡ',
    tLoi.runId === taLoi && tLoi.phase === 'partial' && tLoi.pingMs === 20 && tLoi.downloadMbps === 40 && tLoi.uploadMbps === null && tLoi.loi.upload === 'HTTP 429' && so.huy === huyTruocLoi + 1, JSON.stringify(tLoi));
  // trần mẫu
  ad.start();
  so.cb!.onPha('download');
  for (let i = 0; i < 200; i += 1) so.cb!.onMau('download', 1_000_000 * (i + 1));
  await nhip(30);
  check('trần mẫu sparkline (60) — 200 mẫu chỉ giữ 60 mẫu cuối', ad.trangThai().mauDown.length === 60 && ad.trangThai().mauDown[59] === 200);
  ad.cancel();
  // 20 lượt liền
  const taoTruoc = so.tao;
  const huyTruoc = so.huy;
  for (let i = 0; i < 20; i += 1) {
    ad.start();
    so.cb!.onPha('download');
    if (i % 2) ad.cancel();
    else so.cb!.onXong({ download: 1_000_000, upload: 1_000_000, latency: 1 }, { down: [], up: [] });
  }
  check('20 lượt liền: mỗi lượt đúng một khung, mỗi khung được gỡ (không rò)', so.tao - taoTruoc === 20 && so.huy - huyTruoc === 20, `tạo ${so.tao - taoTruoc} huỷ ${so.huy - huyTruoc}`);
  ad.dispose();
  const phatTruoc = phat.length;
  ad.start();
  check('dispose ⇒ người nghe cũ không còn nhận gì (subscriber đã gỡ)', phat.length === phatTruoc);
  ad.dispose();
  huyNghe();
}

function phanB(): void {
  console.log('\nB — sổ nguồn, cấu hình, CSP, hai trang');
  const pkg = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
  check('package.json ghim CHÍNH XÁC @cloudflare/speedtest 1.14.0 (không ^ ~)', pkg.dependencies['@cloudflare/speedtest'] === '1.14.0', String(pkg.dependencies['@cloudflare/speedtest']));
  const goc = join(APP, 'src', 'download', 'speedtest');
  const ghi = readFileSync(join(goc, 'GHI-NGUON.md'), 'utf8');
  check('GHI-NGUON.md khai đúng số bản 1.14.0 và ô «Giấy phép» = MIT', ghi.includes('**1.14.0**') && /\| \*\*Giấy phép\*\* \| \*\*MIT\*\*/.test(ghi));
  const lic = existsSync(join(goc, 'LICENSE-cloudflare-speedtest')) ? readFileSync(join(goc, 'LICENSE-cloudflare-speedtest'), 'utf8') : '';
  check('LICENSE của Cloudflare nằm cạnh mã, đúng chữ «MIT License» + «Cloudflare»', lic.startsWith('MIT License') && lic.includes('Cloudflare'));
  const licGoi = readFileSync(join(APP, 'node_modules', '@cloudflare', 'speedtest', 'LICENSE'), 'utf8');
  check('bản LICENSE chép = bản trong gói đã cài (không chép tay sai)', lic.trim() === licGoi.trim());
  const verGoi = JSON.parse(readFileSync(join(APP, 'node_modules', '@cloudflare', 'speedtest', 'package.json'), 'utf8')).version;
  check('gói đã cài đúng 1.14.0', verGoi === '1.14.0', verGoi);

  // engine chỉ import ở trongKhung.ts; resource timing không ai đọc ngoài engine
  const src = join(APP, 'src');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(n)) files.push(p);
    }
  };
  walk(src);
  const importEngine = files.filter((f) => readFileSync(f, 'utf8').includes("from '@cloudflare/speedtest'"));
  check('engine chỉ được import ở ĐÚNG một file: speedtest/trongKhung.ts', importEngine.length === 1 && importEngine[0].endsWith('trongKhung.ts'), importEngine.join(', '));
  /* `src/tukiem/` là KỊCH BẢN ĐO của bản .app (nó cố ý đếm resource timing của trang chính để chứng
     minh engine không xoá) — không phải mã app, nên đứng ngoài phép này. */
  const docTiming = files.filter((f) => !f.includes('/tukiem/') && /getEntriesByType\(|clearResourceTimings|getEntriesByName\(/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')));
  check('không file nào của app đọc/xoá resource timing (engine xoá timing trong iframe của nó, app không mất gì)', docTiming.length === 0, docTiming.join(', '));

  // cấu hình
  const ch = readFileSync(join(goc, 'cauHinhDo.ts'), 'utf8');
  check('autoStart: false — chỉ chạy khi người dùng bấm', /autoStart:\s*false/.test(ch));
  check('logAimApiUrl: null + logMeasurementApiUrl: null — KHÔNG gửi kết quả lên Cloudflare', /logAimApiUrl:\s*null/.test(ch) && /logMeasurementApiUrl:\s*null/.test(ch));
  check('includeCredentials: false — không cookie', /includeCredentials:\s*false/.test(ch));
  check('không bước packetLoss / TURN', !/packetLoss|turnServer/.test(ch.replace(/\/\*[\s\S]*?\*\//g, '')));
  return;
}

/**
 * LỊCH ĐO CÓ ĐỦ LỚN ĐỂ KHÔNG NÓI DỐI KHÔNG (DL-C15, 12/09) — ba phép, tách hàm để `--phachoi=lichcu`
 * chạy lại đúng ba phép ấy trên LỊCH CŨ và bắt buộc phải thấy đỏ.
 *
 * Vì sao luật (1) là luật bắt được bug chứ không phải luật (2): lịch cũ (0,1/1/10 MB) THOẢ luật (2)
 * — p90 của nó rơi đúng vào dải mẫu 10 MB — mà vẫn đọc thấp một nửa, vì chính nấc 10 MB còn nằm
 * trong slow-start. Một bàn đo chỉ canh luật (2) là một bàn đo mù.
 */
async function soiLichDo(lich?: import('../../src/download/speedtest/cauHinhDo').BuocDo[]): Promise<void> {
  const { LICH_DO, NAC_XUONG_TOI_THIEU, nacLonNhat, p90RoiVaoNacLon, TRAN_BYTE, tongByteLichDo } =
    await import('../../src/download/speedtest/cauHinhDo');
  const l = lich ?? LICH_DO;
  const tong = tongByteLichDo(l);
  check(`tổng payload lịch đo ${(tong / 1e6).toFixed(1)} MB ≤ 128 MiB`, tong <= TRAN_BYTE, String(tong));
  const nac = nacLonNhat(l, 'download');
  check(
    `nấc tải xuống lớn nhất ${((nac ?? 0) / 1e6).toFixed(1)} MB ≥ 25 MB — nhỏ hơn là đo trong slow-start`,
    nac !== null && nac >= NAC_XUONG_TOI_THIEU,
    `đo 12/09 trên đường ≥ 371 Mbps: gói 10 MB đọc 132–210 Mbps, gói 25 MB đọc 231–371 Mbps`,
  );
  for (const chieu of ['download', 'upload'] as const) {
    check(
      `p90 chiều ${chieu} rơi vào dải mẫu của nấc lớn nhất (0.9·(n−1) ≥ n−k)`,
      p90RoiVaoNacLon(l, chieu) === true,
      'đổ thêm mẫu bé vào lịch là kéo p90 tụt về vùng mẫu chưa ra khỏi slow-start',
    );
  }
}

async function phanB2(): Promise<void> {
  const { LICH_DO, HAN_LUOT_MS, NHIP_UI_MS, TRAN_BYTE } = await import('../../src/download/speedtest/cauHinhDo');
  void TRAN_BYTE;
  await soiLichDo();
  check('trần lượt 40 s, nhịp UI 250 ms (≤ 4/s)', HAN_LUOT_MS === 40_000 && NHIP_UI_MS === 250);
  check('lịch có đủ ba pha latency · download · upload', ['latency', 'download', 'upload'].every((t) => LICH_DO.some((b) => b.type === t)));
  const conf = JSON.parse(readFileSync(join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const csp: string = conf.app?.security?.csp ?? '';
  check('CSP connect-src mở đúng host https://speed.cloudflare.com (không mở https: chung)', /connect-src[^;]*https:\/\/speed\.cloudflare\.com/.test(csp) && !/connect-src[^;]*\shttps:\s/.test(csp), csp);
  check('speedtest.html có mặt và chỉ nạp module trongKhung.ts', existsSync(join(APP, 'speedtest.html')) && readFileSync(join(APP, 'speedtest.html'), 'utf8').includes('/src/download/speedtest/trongKhung.ts'));
  const vite = readFileSync(join(APP, 'vite.config.ts'), 'utf8');
  check('vite.config.ts khai speedtest.html vào rollup input (bản build có trang thứ hai)', /rollupOptions[\s\S]*speedtest\.html/.test(vite));
  const khung = readFileSync(join(APP, 'src', 'download', 'speedtest', 'khungIframe.ts'), 'utf8');
  check('khung iframe: sandbox allow-scripts allow-same-origin, ẩn, huỷ = gỡ khỏi cây', khung.includes("'sandbox', 'allow-scripts allow-same-origin'") && khung.includes('el.remove()'));
}

async function phanC(): Promise<void> {
  console.log('\nC — thẻ trên DOM thật');
  const { win } = moMoiTruong();
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  (globalThis as any).matchMedia = win.matchMedia;
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const { InternetSpeedCard } = await vite.ssrLoadModule('/src/download/components/InternetSpeedCard.tsx');
  const { _datAdapterChoPhepThu } = await vite.ssrLoadModule('/src/download/speedtest/useSpeedtest.ts');
  const { taoSpeedtestAdapter } = await vite.ssrLoadModule('/src/download/speedtest/adapter.ts');
  const so = { tao: 0, huy: 0, cb: null as any };
  const ad = taoSpeedtestAdapter({ taoKhung: taoKhungGia(so), hanMs: 5_000, nhipMs: 10 });
  const tra = _datAdapterChoPhepThu(ad);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const render = async () => { await act(async () => { root.render(React.createElement(InternetSpeedCard)); }); };
  const text = () => host.textContent ?? '';
  const nut = () => [...host.querySelectorAll('button')].find((b) => /Run test|Stop|Test again/.test(b.textContent ?? '')) as HTMLButtonElement | undefined;
  await render();
  check('idle: ba «—», nút «Run test», dòng «Not measured yet»', (text().match(/—/g) ?? []).length === 3 && nut()?.textContent?.includes('Run test') === true && text().includes('Not measured yet'), text().slice(0, 200));
  check('idle: có chấm «?» nói phép đo dùng lưu lượng + phụ thuộc server', !!host.querySelector('button[aria-expanded]'));
  check('idle: KHÔNG sparkline (không có mẫu)', host.querySelector('[data-download-sparkline]') === null);
  await act(async () => { bamTrai(win, nut()!); });
  check('bấm Run test ⇒ khung dựng (1), nút thành «Stop», câu «Measuring ping…»', so.tao === 1 && nut()?.textContent?.includes('Stop') === true && text().includes('Measuring ping'), text().slice(0, 200));
  await act(async () => { so.cb.onPha('download'); so.cb.onMau('download', 50_000_000); so.cb.onMau('download', 60_000_000); });
  await act(async () => { await nhip(30); });
  check('pha download: câu «Measuring download…» + sparkline từ 2 mẫu thật', text().includes('Measuring download') && host.querySelector('[data-download-sparkline]') !== null);
  await act(async () => { so.cb.onTamTinh({ download: 62_500_000, latency: 14, soDiem: { latency: 20, download: 3, upload: 0 } }); });
  await act(async () => { await nhip(30); });
  const song = host.querySelector('[data-download-speed-song]');
  const oDown = host.querySelector('[data-download-speed-o="Download"] [data-download-speed-so]');
  check('[Boss 13/09] ĐANG ĐO: đồng hồ hiện số sống 62.5 và ô Download hiện số tạm tính (đánh dấu tạm tính, không phải «—»)',
    song?.textContent === '62.5' && oDown?.textContent === '62.5' && oDown?.hasAttribute('data-tam-tinh') === true, `${song?.textContent} · ${oDown?.textContent}`);
  const thanh = host.querySelector('[role="progressbar"]');
  check('ĐANG ĐO: thanh tiến độ cả lượt có mặt với aria-valuenow = 27 (ping đủ + 3/8 tải xuống)', thanh?.getAttribute('aria-valuenow') === '27', String(thanh?.getAttribute('aria-valuenow')));
  check('ĐANG ĐO: dòng trạng thái đếm giây của lượt', /Measuring download… · \d+ s/.test(text()), text().slice(-80));
  await act(async () => { bamTrai(win, nut()!); });
  check('bấm Stop ⇒ khung gỡ, «Stopped», nút thành «Test again»', so.huy === 1 && text().includes('Stopped') && nut()?.textContent?.includes('Test again') === true, text().slice(0, 200));
  await act(async () => { bamTrai(win, nut()!); });
  await act(async () => { so.cb.onPha('download'); so.cb.onPha('upload'); so.cb.onLoi('upload blocked'); so.cb.onXong({ download: 88_000_000, latency: 12 }, { down: [80_000_000, 88_000_000], up: [] }); });
  await act(async () => { await nhip(30); });
  check('xong một phần: Download 88 Mbps + Ping 12 ms, Upload «Could not measure», dòng «Partly measured»', text().includes('88') && text().includes('12') && (text().match(/Could not measure/g) ?? []).length === 1 && text().includes('Partly measured'), text().slice(0, 300));
  check('xong: số trong ô là số CHỐT — không còn dấu tạm tính', host.querySelector('[data-download-speed-o="Download"] [data-tam-tinh]') === null && host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow') === '100');
  check('ô Upload lỗi KHÔNG biến cả thẻ thành khối đỏ (không class danger ở gốc thẻ)', !(host.querySelector('[data-download-speedtest]')?.className ?? '').includes('danger'));
  check('thẻ khai data-phase để gate .app đọc', host.querySelector('[data-download-speedtest]')?.getAttribute('data-phase') === 'partial');
  /* ĐỒNG HỒ SAU KHI LƯỢT DỪNG (soát chéo 13/09): bản đầu ghi «Download · Measuring…» sau Stop, sau lỗi,
     và sau kết quả một phần hỏng tải xuống. */
  const dongHo = () => host.querySelector('[data-download-speed-dongho]')?.textContent ?? '';
  await act(async () => { bamTrai(win, nut()!); });
  await act(async () => { bamTrai(win, nut()!); });
  check('Stop khi đang đo ping ⇒ đồng hồ KHÔNG ghi «Measuring…»', !dongHo().includes('Measuring') && text().includes('Stopped'), dongHo());
  await act(async () => { bamTrai(win, nut()!); });
  await act(async () => { so.cb.onLoi('offline'); });
  await act(async () => { await nhip(30); });
  check('lỗi kết nối lúc đo ping ⇒ đồng hồ ghi «Could not measure», không «Measuring…», dòng trạng thái không đếm giây', dongHo().includes('Could not measure') && !dongHo().includes('Measuring') && !/ · \d+ s/.test(text()), `${dongHo()} | ${text().slice(-60)}`);
  /* CUNG CHỈ NÓI BĂNG THÔNG — CẢ SAU KHI LƯỢT DỪNG (soát lại 13/09). Lượt dừng giữa chừng cho đồng hồ
     hiện metric đầu tiên có số; chỉ ping có số thì đồng hồ nói «Ping 14 ms». Bản trước hỏi cửa «không
     tô cung» bằng PHA của lượt (`phase === 'latency'`) — mà lúc ấy pha đã là 'cancelled'/'partial',
     nên 14 ms đi qua thang Mbps log và tô 39 % cung (đo: stroke-dasharray 39.20). */
  const cungTo = () => host.querySelector('[data-download-speed-dongho] path.text-brand');
  const chayToiDownload = async (soTam: Record<string, unknown>) => {
    await act(async () => { bamTrai(win, nut()!); });
    await act(async () => { so.cb.onTamTinh(soTam); so.cb.onPha('download'); });
    await act(async () => { await nhip(30); });
  };
  await chayToiDownload({ latency: 14, soDiem: { latency: 20, download: 0, upload: 0 } });
  await act(async () => { bamTrai(win, nut()!); });
  check('Stop đầu chặng tải xuống, chỉ ping có số ⇒ đồng hồ «Ping 14 ms» và KHÔNG tô cung Mbps',
    dongHo().includes('Ping') && dongHo().includes('14') && cungTo() === null, `${dongHo()} · cung ${cungTo()?.getAttribute('stroke-dasharray')}`);
  await chayToiDownload({ latency: 14, soDiem: { latency: 20, download: 0, upload: 0 } });
  await act(async () => { so.cb.onLoi('Connection failed'); });
  await act(async () => { await nhip(30); });
  check('lỗi kết nối đầu chặng tải xuống ⇒ ping lên số chốt, đồng hồ «Ping 14 ms», KHÔNG tô cung',
    dongHo().includes('Ping') && dongHo().includes('14') && cungTo() === null, `${dongHo()} · cung ${cungTo()?.getAttribute('stroke-dasharray')}`);
  await chayToiDownload({ download: 62_500_000, latency: 14, soDiem: { latency: 20, download: 3, upload: 0 } });
  await act(async () => { bamTrai(win, nut()!); });
  check('[đối chứng dương] Stop khi tải xuống ĐÃ có số 62.5 ⇒ đồng hồ nói Download và CÓ tô cung (phép trên không mù)',
    dongHo().includes('Download') && cungTo() !== null, `${dongHo()} · cung ${cungTo()?.getAttribute('stroke-dasharray')}`);
  await act(async () => { root.unmount(); });
  tra();
  await vite.close();
}

/** LỊCH CŨ (trước 12/09) — nguyên văn, chỉ sống ở đây để làm đối chứng đỏ. */
const LICH_CU = [
  { type: 'latency', numPackets: 20 },
  { type: 'download', bytes: 1e5, count: 8 },
  { type: 'download', bytes: 1e6, count: 6 },
  { type: 'download', bytes: 1e7, count: 4 },
  { type: 'upload', bytes: 1e5, count: 8 },
  { type: 'upload', bytes: 1e6, count: 6 },
  { type: 'upload', bytes: 1e7, count: 3 },
] as import('../../src/download/speedtest/cauHinhDo').BuocDo[];

/** `npx tsx scripts/download/check-speedtest.ts --phachoi=lichcu` — bàn đo phải ĐỎ trên lịch cũ. */
async function phaChoi(): Promise<never> {
  console.log('\nĐỐI CHỨNG ĐỎ — soi LỊCH CŨ (dừng ở gói 10 MB), bàn đo phải bắt được');
  await soiLichDo(LICH_CU);
  const batDuoc = failures.some((f) => f.includes('nấc tải xuống lớn nhất'));
  if (!batDuoc) {
    console.error('✗ ĐỐI CHỨNG --phachoi=lichcu KHÔNG làm cổng đỏ ở luật nấc lớn nhất — bàn đo MÙ');
    process.exit(1);
  }
  console.log(`✓ đối chứng --phachoi=lichcu: cổng ĐỎ đúng luật ấy — ${failures.length}/${checks} phép trượt`);
  process.exit(0);
}

async function main(): Promise<void> {
  if (process.argv.includes('--phachoi=lichcu')) await phaChoi();
  await phanA();
  phanB();
  await phanB2();
  await phanC();
  console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
  if (failures.length > 0) {
    for (const line of failures) console.error(`  ✗ ${line}`);
    process.exit(1);
  }
  process.exit(0);
}

void main();
