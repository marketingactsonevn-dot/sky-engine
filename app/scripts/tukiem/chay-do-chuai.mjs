#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NÚT ✦ GỢI Ý CHỮ AI TRÊN MÁY — CHẠY TRONG BẢN `.app` ĐÃ KÝ (L1, 27/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Lái `?kichban=chuai` (`src/cut/tukiem/doChuAi.tsx`): `ManLapMau` THẬT → `llm_sinh`/`llm_huy` → `llama-server` trong
 * `Contents/MacOS/` → Qwen3-4B của kho Sinh ảnh (CHỈ ĐỌC). Trang đo nút/gợi ý/huỷ; người lái đo thứ trang không thấy:
 * TIẾN TRÌNH. Nó lấy mẫu `ps` mỗi 100 ms, chỉ đếm tiến trình có file thực thi ĐÚNG `<app>/Contents/MacOS/llama-server`
 * (không bao giờ theo tên — app Boss có cùng sidecar), rồi đối chiếu với mốc `Date.now()` trang nộp:
 *   · ĐC+ của thước: phải THẤY ≥ 1 bộ chạy trong lượt A (bấm → gợi ý) — không thấy thì «0 mồ côi» là thước mù ⇒ ⊘;
 *   · khe yên giữa A và B, và 3 s sau khi huỷ xong (app còn sống): 0 bộ chạy;
 *   · sau khi app thoát: 0 bộ chạy (còn thì người lái GIẾT theo pid + đường đúng của sân và phán ✗).
 * Chữ, không video: không đường nào tới MiniMax/h3.
 *
 * CHẠY:  SKY_APP_PATH="…/SKY Engine.app" node scripts/tukiem/chay-do-chuai.mjs [--giu]   (màn MỞ KHOÁ)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import {
  DAU_KHONG_DO_DUOC, KhongDoDuoc, MA_KHONG_DO_DUOC, chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu,
} from './_nguoilai.mjs';

const GATE = 'tukiem:chuai:app';
chanManHinhKhoa(GATE);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 240;

/** Tiến trình bộ chạy CỦA .app này: `[{ pid, pgid }]`. Khớp ĐƯỜNG file thực thi ở đầu dòng lệnh. */
function boChayCuaApp(app) {
  const r = spawnSync('/bin/ps', ['-axww', '-o', 'pid=,pgid=,command='], { encoding: 'utf8', maxBuffer: 32 << 20 });
  const duong = `${app}/Contents/MacOS/llama-server`;
  return String(r.stdout ?? '').split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean)
    .filter((m) => m[3] === duong || m[3].startsWith(`${duong} `)).map((m) => ({ pid: Number(m[1]), pgid: Number(m[2]) }));
}

async function main() {
  const { bin, app } = chonBinary(GATE, { goiY: 'cần bản .app đã ký có sidecar llama-server (PHAT-HANH §3).' });
  const bn = inBienNhan(GATE, 'ban-cai', bin);
  if (!app) throw new Error('cần SKY_APP_PATH (bộ chạy là sidecar TRONG .app)');
  const truoc = boChayCuaApp(app);
  if (truoc.length) throw new KhongDoDuoc(GATE, `đã có ${truoc.length} llama-server của ${app} chạy TRƯỚC lượt đo (pid ${truoc.map((x) => x.pid)})`);

  const san = mkdtempSync(join(tmpdir(), 'sky-chuai-'));
  const raJson = join(san, 'ket-qua-chuai.json');
  const mau = [];
  const log = [];
  let con = null;
  let kq = null;
  let thoatLuc = null;
  try {
    con = soHuu(spawn(bin, [], {
      env: { ...process.env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=chuai', SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 20) },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    }));
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));
    con.on('exit', () => { thoatLuc = Date.now(); });
    const batDau = Date.now();
    let kichHoat = null;
    while (Date.now() - batDau < HAN_GIAY * 1000 && thoatLuc === null) {
      mau.push({ t: Date.now(), ds: boChayCuaApp(app) });
      if (kichHoat === null && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(app); console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
      await new Promise((r) => setTimeout(r, 100));
    }
    await new Promise((r) => setTimeout(r, 1500));
    mau.push({ t: Date.now(), ds: boChayCuaApp(app), sauThoat: true });
    kq = docKetQua(raJson, GATE, (k) => k.nut, () => console.error(log.join('').slice(-3000)));
  } finally {
    giet(con);
    // Bộ chạy đứng đầu nhóm RIÊNG (`lenh_nhom`) — giết nhóm app không giết nó. Còn sót ⇒ giết theo pid ĐÚNG đường của sân.
    for (const x of boChayCuaApp(app)) { try { process.kill(-x.pgid, 'SIGKILL'); } catch { try { process.kill(x.pid, 'SIGKILL'); } catch { /* đã chết */ } } }
    if (GIU || !kq) console.log(`▸ giữ sân ${san}`);
    else rmSync(san, { recursive: true, force: true });
  }
  if (GIU && kq) writeFileSync(join(san, 'mau-ps.json'), JSON.stringify(mau));
  return phan(kq, mau, bn);
}

function phan(kq, mau, bn) {
  let hong = 0;
  const P = (ten, ok, ct = '') => { console.log(`  [${ok ? '✓' : '✗'}] ${ten}${ct ? `  — ${ct}` : ''}`); if (!ok) hong += 1; };
  const dem = (tu, den) => mau.filter((m) => m.t >= tu && m.t <= den);
  const dinh = (ds) => Math.max(0, ...ds.map((m) => m.ds.length));
  const { a = {}, b = {}, c = {} } = kq;
  if (kq.loi) P('kịch bản chạy trọn (không ném)', false, String(kq.loi).split('\n')[0]);
  console.log(`  (IPC llm_san_sang: ${JSON.stringify(kq.sanSang)} · ngôn ngữ ${kq.lang})`);

  console.log('  — A · nút sáng · gợi ý hiện · điền ô');
  P('nút ✦ SÁNG khi bộ chạy + model có mặt (data-llm-ly-do=san-sang, không disabled)', kq.nut?.lyDo === 'san-sang' && kq.nut?.tat === false, JSON.stringify(kq.nut));
  P('bấm ⇒ nút Dừng hiện (đang viết)', a.dung != null, a.dung != null ? `${a.dung - a.bam} ms sau bấm` : 'không thấy');
  P(`gợi ý hiện, không câu lỗi (${a.msToiGoiY ?? '?'} ms bấm → gợi ý)`, (a.goiY?.length ?? 0) >= 1 && !a.loiUi, a.loiUi ?? JSON.stringify(a.goiY));
  P('mọi gợi ý hiện ra qua lại bộ kiểm `kiemGoiYChu` (chữ Việt, không số bịa, ≤ 60 ký tự)', a.kiemLai?.ok === true, `bỏ ${a.kiemLai?.bo}`);
  P('bấm gợi ý đầu ⇒ ô «Tiêu đề» nhận đúng chữ ấy', a.dienVao != null && a.dienVao === a.goiY?.[0], String(a.dienVao));

  console.log('  — B · huỷ giữa lúc nạp');
  P('bấm ✦ lần hai ⇒ nút Dừng hiện', b.dung != null);
  P(`bấm Dừng ⇒ về nghỉ trong ≤ 3 s (${b.msHuyToiNghi ?? '?'} ms)`, b.msHuyToiNghi != null && b.msHuyToiNghi <= 3000);
  P('lượt bị CẮT: không gợi ý, không câu lỗi (Cancelled là huỷ, không phải lỗi)', b.coGoiY === false && !b.loiUi, `gợi ý ${b.coGoiY} · lỗi ${b.loiUi}`);

  console.log('  — tiến trình (mẫu ps 100 ms, đúng đường sidecar của .app)');
  const trongA = dem(a.bam, a.xong ?? a.bam);
  if (!(dinh(trongA) >= 1)) {
    // Lượt A có gợi ý mà thước không thấy bộ chạy nào ⇒ thước mù (⊘). Lượt A không trọn thì đã đỏ ở trên — không đổ cho thước.
    if (a.goiY?.length) throw new KhongDoDuoc(GATE, `thước tiến trình mù: ${trongA.length} mẫu trong lượt A mà không thấy llama-server nào — không phán «0 mồ côi» bằng thước này`);
    P('ĐC+ thước: thấy bộ chạy trong lượt A', false, `lượt A không trọn · ${trongA.length} mẫu`);
  } else P(`ĐC+ thước: thấy bộ chạy trong lượt A (đỉnh ${dinh(trongA)} · ${trongA.filter((m) => m.ds.length).length}/${trongA.length} mẫu)`, true);
  const trongB = dem(b.bam, b.huy ?? b.bam);
  console.log(`  (trong lượt B trước cú huỷ: đỉnh ${dinh(trongB)} bộ chạy · ${trongB.length} mẫu)`);
  // `llm_sinh` trả về SAU khi dừng nhóm bộ chạy (`GacLuot`), gợi ý hiện sau đó ⇒ từ lúc gợi ý hiện (+200 ms) không còn bộ chạy.
  const khe = dem(a.xong + 200, b.bam - 50);
  P(`khe yên giữa A và B: 0 bộ chạy (một tiến trình mỗi lượt) · ${khe.length} mẫu`, khe.length >= 5 && dinh(khe) === 0, `đỉnh ${dinh(khe)}`);
  const sauHuy = dem((b.nghi ?? b.huy ?? 0) + 500, c.den);
  P(`sau huỷ, app còn sống: 0 bộ chạy · ${sauHuy.length} mẫu`, sauHuy.length >= 10 && dinh(sauHuy) === 0, `đỉnh ${dinh(sauHuy)}`);
  const sauThoat = mau.filter((m) => m.sauThoat);
  P('sau khi app thoát: 0 bộ chạy mồ côi', sauThoat.length === 1 && dinh(sauThoat) === 0, JSON.stringify(sauThoat[0]?.ds));

  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ ✦ gợi ý chữ AI: nút sáng · gợi ý hiện + điền ô · huỷ giữa nạp · không bộ chạy mồ côi — trên .app'}${nhanNguoiChay(bn)}`);
  return hong;
}

main().then((hong) => { process.exitCode = hong ? 1 : 0; }).catch((e) => {
  if (e instanceof KhongDoDuoc) { console.log(e.message); process.exitCode = MA_KHONG_DO_DUOC; return; }
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
void DAU_KHONG_DO_DUOC;
