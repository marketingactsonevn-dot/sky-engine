/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:retouch:settle` — MÁY «ĐANH LẠI» (`SettleGate`) GIỮ ĐÚNG HỢP ĐỒNG Ở ĐẦU `draftTier.ts`
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ FILE NÀY. `lib/draftTier.ts` khai một bất biến mà hai đường kéo của Retouch dựa vào —
 * kéo adapt-khi-buông (ảnh đứng yên) và kéo đi khung TẠM của tầng tương tác: «dừng tay quá
 * `SETTLE_MS` mà chưa buông thì PHẢI có một lần xin khung nét, và không bao giờ xin giữa cú kéo».
 * Bằng chứng của câu ấy (fuzz 2 000 vệt) từng chỉ nằm trong một báo cáo, không máy nào chạy lại.
 * Gate này chạy lại nó mỗi lượt, trên CHÍNH class `SettleGate` app import — không bản sao.
 *
 * HỢP ĐỒNG ĐƯỢC PHÁT LẠI (đồng hồ ảo, không `setTimeout` thật):
 *   1. MỌI sự kiện kéo cần-đanh-lại lên dây hạn chót `now + SETTLE_MS`.
 *   2. Chỉ một sự kiện kéo MỚI HƠN được dời hạn chót (dời, không xoá); timer CŨ quên clear nổ sớm
 *      thì `due` trả false và KHÔNG tắt máy.
 *   3. Mọi lượt render khung nét (buông/commit, mở ảnh, tuning, chính lượt đanh lại) tắt máy.
 *   4. `setTimeout` được nổ sớm vài ms (trình duyệt kẹp nhịp) — dung sai 5 ms của `due`.
 *   ⇒ Sau sự kiện kéo CUỐI: hoặc một commit đã xin khung nét, hoặc timer nổ đúng `SETTLE_MS` và
 *     xin nó — ĐÚNG MỘT lần; không có trạng thái đứng yên nào mà máy còn lên dây (máy lên dây là
 *     vòng đuổi LaMa và việc idle nhường — `gate.armed()` ở `usePreviewScheduler`).
 *
 * MÔ HÌNH BỘ ĐIỀU PHỐI trong gate chép đúng vài dòng keo của `usePreviewScheduler.request()`:
 * kéo ⇒ `gate.drag(now)` + clear timer cũ + hẹn timer `SETTLE_MS` gọi `gate.due(now) && sharpen()`;
 * `sharpen()` ⇒ `gate.sharp()`. Mục D ghim chính mấy dòng ấy trong mã nguồn scheduler, để mô
 * hình không trôi khỏi app mà gate vẫn xanh.
 *
 * ĐỐI CHỨNG ĐỎ chạy MỖI LƯỢT (mục E): bốn bản `SettleGate` CỐ Ý SAI — dời hạn chót thành «giữ hạn
 * đầu», `due` sớm vẫn tắt máy, `sharp` không tắt máy, bỏ dung sai 5 ms — đi qua đúng bộ kịch bản
 * và fuzz ấy; bản nào lọt là máy soát mù ⇒ gate ĐỎ.
 *
 * Thêm mục A: bộ đọc công tắc `retouch.tuongTac` và khổ khung tạm (`tiLeTuongTacFrom`,
 * `khoTuongTac`), cùng hai vị từ chọn đường kéo (`keoSong`, `adaptOnRelease`) — cùng file thuần.
 *
 * DÙNG:  npm run check:retouch:settle   (Node trần qua tsx — `draftTier.ts` cố ý không import gì)
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SETTLE_MS,
  SettleGate,
  TUONG_TAC_TI_LE,
  adaptOnRelease,
  keoSong,
  khoTuongTac,
  tiLeTuongTacFrom,
} from '../../src/lib/draftTier';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

let so = 0;
let hong = 0;
function bao(ten: string, ok: boolean, chiTiet = ''): void {
  so += 1;
  if (!ok) hong += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok || !chiTiet ? '' : ` — ${chiTiet}`}`);
}

/* ── A · CÔNG TẮC TẦNG TƯƠNG TÁC + VỊ TỪ CHỌN ĐƯỜNG ─────────────────────────────────────────── */
console.log('\n─── A · công tắc `retouch.tuongTac`, khổ khung tạm, vị từ chọn đường kéo');
const CA_TI_LE: [string | null | undefined, number][] = [
  [null, TUONG_TAC_TI_LE], [undefined, TUONG_TAC_TI_LE], ['', TUONG_TAC_TI_LE],
  ['0', 0], ['off', 0], [' OFF ', 0],
  ['0.5', 0.5], ['0.3', 0.3], ['0.95', 0.95],
  ['0.2', TUONG_TAC_TI_LE], ['1', TUONG_TAC_TI_LE], ['abc', TUONG_TAC_TI_LE], ['NaN', TUONG_TAC_TI_LE],
];
for (const [vao, mong] of CA_TI_LE) {
  const ra = tiLeTuongTacFrom(vao);
  bao(`tiLeTuongTacFrom(${JSON.stringify(vao)}) = ${mong}`, ra === mong, `ra ${ra}`);
}
const CA_KHO: [number, number, number][] = [
  [1800, TUONG_TAC_TI_LE, 1116], [1801, TUONG_TAC_TI_LE, 1116], [1000, TUONG_TAC_TI_LE, 720],
  [720, TUONG_TAC_TI_LE, 0], [1800, 0, 0], [1800, 0.5, 900],
];
for (const [nonce, tiLe, mong] of CA_KHO) {
  const ra = khoTuongTac(nonce, tiLe);
  bao(`khoTuongTac(${nonce}, ${tiLe}) = ${mong}${mong ? ' (chẵn, < khổ nét)' : ' (không có tầng tạm)'}`, ra === mong, `ra ${ra}`);
}
bao('keoSong: chỉ Da / Bóp mặt / Makeup ⇒ kéo sống', keoSong(['skin']) && keoSong(['skin', 'reshape']) && keoSong(['makeup']));
bao('keoSong: lẫn một nhóm khác, hoặc rỗng ⇒ không', !keoSong(['skin', 'tone']) && !keoSong([]));
bao('adaptOnRelease: MỘT nhóm adapt trong tập là đủ', adaptOnRelease(['tone']) && adaptOnRelease(['skin', 'wrinkle']));
bao('adaptOnRelease: nhóm kéo sống / màu ⇒ không', !adaptOnRelease(['skin']) && !adaptOnRelease(['color']));

/* ── MÔ HÌNH: bộ điều phối trên đồng hồ ảo ─────────────────────────────────────────────────── */
type MayDanh = Pick<SettleGate, 'drag' | 'sharp' | 'due' | 'armed'>;
type SuKien =
  | { t: number; loai: 'keo'; quenClear?: boolean; som?: number; tre?: number }
  | { t: number; loai: 'buong' }
  | { t: number; loai: 'khac' }; // mở ảnh / tuning — lượt nét không-kéo
interface Xin { t: number; vi: 'danh' | 'commit' | 'khac' }

/** Chạy một vệt sự kiện qua bộ điều phối mô hình; trả mọi lần xin khung nét + trạng thái cuối. */
function phatLai(May: new () => MayDanh, vet: SuKien[]): { xin: Xin[]; kenhCuoi: boolean } {
  const gate = new May();
  const xin: Xin[] = [];
  /** Timer ảo: `huy` = đã clearTimeout. */
  const hen: { luc: number; huy: boolean }[] = [];
  let timerHienTai: { luc: number; huy: boolean } | null = null;
  const sharpen = (t: number): void => { gate.sharp(); xin.push({ t, vi: 'danh' }); };
  const chayTimerToi = (t: number): void => {
    for (;;) {
      const sap = hen.filter((h) => !h.huy && h.luc <= t).sort((a, b) => a.luc - b.luc)[0];
      if (!sap) return;
      sap.huy = true;
      if (gate.due(sap.luc)) sharpen(sap.luc);
    }
  };
  for (const e of [...vet].sort((a, b) => a.t - b.t)) {
    chayTimerToi(e.t - 1e-9);
    if (e.loai === 'keo') {
      gate.drag(e.t);
      if (timerHienTai && !e.quenClear) timerHienTai.huy = true; // clearSettle()
      timerHienTai = { luc: e.t + SETTLE_MS - (e.som ?? 0) + (e.tre ?? 0), huy: false };
      hen.push(timerHienTai);
    } else {
      gate.sharp(); // commit / open / tuning: tự nó là khung nét ⇒ máy về nghỉ
      if (timerHienTai) timerHienTai.huy = true;
      timerHienTai = null;
      xin.push({ t: e.t, vi: e.loai === 'buong' ? 'commit' : 'khac' });
    }
  }
  chayTimerToi(Number.POSITIVE_INFINITY);
  return { xin, kenhCuoi: gate.armed() };
}

/**
 * Soát MỘT vệt theo bất biến. Trả danh sách vi phạm (rỗng = đúng hợp đồng).
 * `treToiDa` = độ trễ lớn nhất một timer được phép nổ muộn trong vệt này.
 */
function soatVet(May: new () => MayDanh, vet: SuKien[], treToiDa: number): string[] {
  const { xin, kenhCuoi } = phatLai(May, vet);
  const loi: string[] = [];
  const keo = vet.filter((e) => e.loai === 'keo').map((e) => e.t).sort((a, b) => a - b);
  const net = vet.filter((e) => e.loai !== 'keo').map((e) => e.t);
  const danh = xin.filter((x) => x.vi === 'danh');
  // I1 — không đanh giữa cú kéo: một lần «đanh lại» ở T thì cú kéo gần nhất trước T đã cách ≥ SETTLE_MS − 5.
  for (const d of danh) {
    const truoc = keo.filter((t) => t <= d.t);
    const cuoi = truoc[truoc.length - 1];
    if (cuoi === undefined || d.t < cuoi + SETTLE_MS - 5) loi.push(`I1 đanh lại ở ${d.t} giữa cú kéo (kéo cuối ${cuoi})`);
  }
  // I2 — dừng tay là có khung nét ĐÚNG MỘT lần: mỗi cú kéo là cú CUỐI của chuỗi (kéo kế sau > SETTLE_MS + trễ)
  // mà không có lượt nét nào xin trong [k, k + SETTLE_MS + trễ] ⇒ phải có đúng một lần đanh lại trong cửa ấy.
  for (let i = 0; i < keo.length; i += 1) {
    const k = keo[i];
    const cuaSo = k + SETTLE_MS + treToiDa;
    if (i + 1 < keo.length && keo[i + 1] <= cuaSo) continue;
    if (net.some((t) => t >= k && t <= cuaSo)) continue;
    const trong = danh.filter((d) => d.t >= k + SETTLE_MS - 5 && d.t <= cuaSo);
    if (trong.length !== 1) loi.push(`I2 kéo cuối ở ${k}: ${trong.length} lần đanh lại trong [${k + SETTLE_MS - 5}, ${cuaSo}]`);
  }
  // I3 — không kẹt: hết vệt, mọi timer đã nổ ⇒ máy không còn lên dây.
  if (kenhCuoi) loi.push('I3 hết vệt mà máy vẫn lên dây (việc idle / vòng đuổi LaMa bị chặn mãi)');
  return loi;
}

/* Kịch bản cố định — mỗi cái nhắm đúng một vế hợp đồng. */
const KICH_BAN: { ten: string; vet: SuKien[]; tre: number }[] = [
  { ten: 'K1 kéo một nấc rồi dừng ⇒ đanh ở +SETTLE_MS', vet: [{ t: 0, loai: 'keo' }], tre: 0 },
  {
    ten: 'K2 chuỗi 11 nấc cách 100 ms ⇒ không đanh giữa chừng, một lần sau nấc cuối',
    vet: Array.from({ length: 11 }, (_, i) => ({ t: i * 100, loai: 'keo' as const })), tre: 0,
  },
  { ten: 'K3 kéo rồi buông ở +100 ⇒ commit xin, timer cũ nổ không xin thêm', vet: [{ t: 0, loai: 'keo' }, { t: 100, loai: 'buong' }], tre: 0 },
  {
    ten: 'K4 timer cũ QUÊN clear nổ ở hạn cũ ⇒ không đanh, không tắt máy; hạn mới vẫn đanh',
    vet: [{ t: 0, loai: 'keo' }, { t: 200, loai: 'keo', quenClear: true }], tre: 0,
  },
  { ten: 'K5 timer nổ SỚM 4 ms (trình duyệt kẹp nhịp) ⇒ vẫn đanh', vet: [{ t: 0, loai: 'keo', som: 4 }], tre: 0 },
  {
    ten: 'K6 mở ảnh / tuning giữa chuỗi ⇒ máy nghỉ; kéo tiếp lên dây lại',
    vet: [{ t: 0, loai: 'keo' }, { t: 120, loai: 'khac' }, { t: 180, loai: 'keo' }], tre: 0,
  },
];

/** PRNG có hạt — vệt ngẫu nhiên lặp lại y hệt mỗi lượt, đỏ thì dựng lại được. */
function mulberry32(hat: number): () => number {
  let a = hat >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SO_VET = 2000;
const TRE_TOI_DA = 30;
function vetNgauNhien(rnd: () => number): SuKien[] {
  const vet: SuKien[] = [];
  let t = 0;
  const n = 1 + Math.floor(rnd() * 40);
  for (let i = 0; i < n; i += 1) {
    // Khoảng cách giữa hai sự kiện trải qua cả hai phía của SETTLE_MS (nấc kéo dồn dập ↔ dừng tay).
    t += Math.floor(rnd() * (SETTLE_MS * 2.4));
    const r = rnd();
    if (r < 0.78) {
      vet.push({
        t, loai: 'keo',
        quenClear: rnd() < 0.1,
        som: rnd() < 0.15 ? Math.floor(rnd() * 5) : 0, // sớm 0–4 ms: trong dung sai
        tre: rnd() < 0.3 ? Math.floor(rnd() * TRE_TOI_DA) : 0,
      });
    } else if (r < 0.92) vet.push({ t, loai: 'buong' });
    else vet.push({ t, loai: 'khac' });
  }
  return vet;
}

/** Toàn bộ bộ soát (kịch bản + fuzz) trên một class máy. Trả số vi phạm + ví dụ đầu. */
function soatMay(May: new () => MayDanh): { viPham: number; viDu: string; theoKichBan: string[][] } {
  const theoKichBan = KICH_BAN.map((k) => soatVet(May, k.vet, k.tre));
  let viPham = theoKichBan.reduce((a, l) => a + l.length, 0);
  let viDu = theoKichBan.flat()[0] ?? '';
  const rnd = mulberry32(0x5e771e);
  for (let i = 0; i < SO_VET; i += 1) {
    const l = soatVet(May, vetNgauNhien(rnd), TRE_TOI_DA);
    if (l.length) {
      viPham += l.length;
      if (!viDu) viDu = `vệt #${i}: ${l[0]}`;
    }
  }
  return { viPham, viDu, theoKichBan };
}

/* ── B · KỊCH BẢN CỐ ĐỊNH trên `SettleGate` thật ─────────────────────────────────────────── */
console.log(`\n─── B · ${KICH_BAN.length} kịch bản cố định (SETTLE_MS = ${SETTLE_MS})`);
const that = soatMay(SettleGate);
KICH_BAN.forEach((k, i) => bao(k.ten, that.theoKichBan[i].length === 0, that.theoKichBan[i].join(' · ')));
{
  // Hai phép đo trực tiếp — máy soát ở trên không được phép xanh vì một lý do rỗng.
  const g = new SettleGate();
  const han = g.drag(1000);
  bao('drag(1000) trả hạn chót tuyệt đối 1000 + SETTLE_MS và lên dây', han === 1000 + SETTLE_MS && g.armed());
  bao('due() trước hạn (ngoài dung sai) ⇒ false và VẪN lên dây', !g.due(han - 6) && g.armed());
  bao('due() đúng hạn ⇒ true MỘT lần rồi nghỉ', g.due(han) && !g.armed() && !g.due(han + 1));
}
{
  const { xin } = phatLai(SettleGate, KICH_BAN[1].vet);
  const danh = xin.filter((x) => x.vi === 'danh').map((x) => x.t);
  bao(`K2 đo tay: đúng một lần đanh, ở ${1000 + SETTLE_MS}`, danh.length === 1 && danh[0] === 1000 + SETTLE_MS, JSON.stringify(danh));
}

/* ── C · FUZZ ─────────────────────────────────────────────────────────────────────────────── */
console.log(`\n─── C · ${SO_VET} vệt ngẫu nhiên (hạt cố định; timer quên clear 10 %, nổ sớm ≤ 4 ms, trễ < ${TRE_TOI_DA} ms)`);
bao(`${SO_VET} vệt: 0 vi phạm I1 (không đanh giữa kéo) · I2 (dừng là đanh đúng một lần) · I3 (không kẹt)`,
  that.viPham === 0, `${that.viPham} vi phạm — đầu tiên: ${that.viDu}`);

/* ── D · MÔ HÌNH KHỚP APP: mấy dòng keo trong `usePreviewScheduler.ts` ────────────────────── */
console.log('\n─── D · keo của bộ điều phối thật khớp mô hình của gate');
{
  const tho = readFileSync(resolve(APP, 'src/retouch/preview/usePreviewScheduler.ts'), 'utf8');
  const ma = tho.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  bao('kéo cần-đanh-lại ⇒ `gate.drag(performance.now())` rồi clear timer cũ rồi hẹn timer SETTLE_MS',
    /gate\.drag\(performance\.now\(\)\);\s*clearSettle\(\);\s*settleTimer = setTimeout\(\(\) => \{[\s\S]{0,200}?\}, SETTLE_MS\);/.test(ma));
  bao('thân timer: `if (gate.due(performance.now())) sharpen();`',
    /settleTimer = setTimeout\(\(\) => \{\s*settleTimer = null;\s*if \(gate\.due\(performance\.now\(\)\)\) sharpen\(\);\s*\}, SETTLE_MS\);/.test(ma));
  bao('`sharpen()` tắt máy (`gate.sharp()`) trước khi xin khung nét',
    /const sharpen = \(\): void => \{[\s\S]{0,400}?gate\.sharp\(\);[\s\S]{0,200}?makeAfterJob\(/.test(ma));
  bao('kéo KHÔNG cần đanh (khung nét realtime) ⇒ `gate.sharp()` + clearSettle',
    /\} else \{\s*gate\.sharp\(\);\s*clearSettle\(\);\s*\}/.test(ma));
  bao('việc nền (vòng đuổi LaMa) nhường khi máy đang lên dây (`gate.armed()`)', /\|\| gate\.armed\(\)\) return;/.test(ma));
}

/* ── E · ĐỐI CHỨNG ĐỎ — bốn bản SettleGate CỐ Ý SAI phải bị bắt ────────────────────────────── */
console.log('\n─── E · đối chứng đỏ: bộ soát phải bắt được từng bản sai');
class GiuHanDau extends SettleGate {
  override drag(now: number): number { return this.armed() ? now : super.drag(now); } // không dời hạn chót
}
class DueSomTatMay extends SettleGate {
  override due(now: number): boolean { const ok = super.due(now); if (!ok) this.sharp(); return ok; } // timer cũ nuốt hạn thật
}
class SharpKhongTat extends SettleGate {
  override sharp(): void { /* quên tắt máy */ }
}
class KhongDungSai extends SettleGate {
  private han: number | null = null;
  override drag(now: number): number { this.han = now + SETTLE_MS; return this.han; }
  override sharp(): void { this.han = null; }
  override due(now: number): boolean { if (this.han === null || now < this.han) return false; this.han = null; return true; }
  override armed(): boolean { return this.han !== null; }
}
for (const [ten, May] of [
  ['giữ hạn chót ĐẦU thay vì dời (vế 2)', GiuHanDau],
  ['timer cũ nổ sớm vẫn tắt máy (vế 2)', DueSomTatMay],
  ['lượt nét không tắt máy (vế 3)', SharpKhongTat],
  ['bỏ dung sai 5 ms của timer nổ sớm (vế 4)', KhongDungSai],
] as const) {
  const kq = soatMay(May);
  bao(`bản sai «${ten}» bị bắt (${kq.viPham} vi phạm)`, kq.viPham > 0, 'bộ soát MÙ với đúng lỗi nó sinh ra để canh');
}

console.log('');
if (hong) {
  console.log(`✗ check:retouch:settle — ${so} phép · ${hong} ✗`);
  process.exit(1);
}
console.log(`✓ check:retouch:settle — ${so} phép · 0 ✗ (${KICH_BAN.length} kịch bản + ${SO_VET} vệt fuzz + 4 đối chứng đỏ)`);
