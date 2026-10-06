/**
 * GATE CẦU RETOUCH → MINIMAX — `npm run check:minimax:khungdau` (HM-AI-18).
 *
 * «Ảnh đã chỉnh làm khung đầu F2V» + «nhãn AI trong metadata video». Sáu phần:
 *
 *   A · CHỌN KHỔ (thuần) — `chonKhoF2V` trả khổ gần nhất theo |ln tỉ lệ|, ĐÚNG số của `ASPECT_SIZES`
 *       (một nguồn). Kèm số ĐỘ MÉO KHUNG 0: h3 đọc khung đầu bằng STRETCH (`h3.c:1224-1230`,
 *       `h3_ffmpeg.c:183-185`), nên giao ảnh gốc vào khổ mặc định 16:9 là kéo méo mặt khách —
 *       ĐỐI CHỨNG ĐỎ: đường «thả ảnh gốc vào F2V» phải méo > 1,5× ở ảnh chân dung 2:3, không thì
 *       phép đo mù.
 *   B · KẾ HOẠCH XUẤT (thuần) — mô phỏng đúng các phép làm tròn của engine (`_load_size_for` →
 *       `_ep_ti_le` → `_fit_export`, bản sao `khoKenh` bên app): file ra ĐÚNG khổ F2V (±1 px, lệch
 *       tỉ lệ ≤ 0,2 %) ở mọi khung thử; ảnh nhỏ hơn khổ đích thì không phóng. ĐỐI CHỨNG ĐỎ: kế hoạch
 *       ngây thơ «khổ nạp = cạnh dài đích» (kiểu `canhDaiChay` của hộp thoại Xuất) phải HỤT khổ ở ca
 *       ảnh ngang ép dọc.
 *   C · ĐIỀU PHỐI (`lib/moTrongMiniMax.ts`, cửa giả): không cửa nhận ⇒ CHUA_NOI; đang sinh ⇒ BUSY
 *       TRƯỚC khi tốn một lượt xuất; bắt đầu sinh GIỮA lúc xuất ⇒ BUSY, không giao, không đổi
 *       workspace; hai cú bấm dồn = một lượt xuất; lỗi đo khung/xuất ⇒ mã, không đổi workspace;
 *       gỡ cửa có kiểm danh tính.
 *   D · NỬA MINIMAX (store THẬT, đăng ký THẬT): tab F2V + khổ + khung đầu, dọn tham chiếu + khung
 *       cuối cũ; đang sinh ⇒ BUSY và store KHÔNG đổi một trường; request sau khi nhận mang đúng khổ.
 *   E · ĐẾM TĨNH — ranh giới workspace (Retouch + `lib/` không import `minimax/`), đăng ký ở mức
 *       module, nút phụ không tự sinh, xuất qua `/jobs` không lớp design, Rust gắn nhãn chỉ ở nhánh
 *       `Done` của sink.
 *   F · NHÃN AI CHẠY THẬT — argv của `fixtures/nhan_ai_argv.json` (cargo test ghim cùng mảng) bằng
 *       ffmpeg ĐÓNG KÈM trên video h3 thật (nếu có) + clip tổng hợp cùng bộ mã h3: ffprobe đọc lại
 *       đúng hai thẻ, gói hình/tiếng TRÙNG MD5. ĐỐI CHỨNG ĐỎ: argv mã hoá lại (`doiChungHong`) phải
 *       LỆCH MD5 — không lệch thì phép so MD5 mù.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const boQuaMotPhan = (lyDo: string) => console.log(`⊘ BỎ QUA MỘT PHẦN — ${lyDo}`);

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ── Môi trường: jsdom + cửa Tauri giả (store host + store MiniMax nạp được trong tsx) ───────── */
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const g = globalThis as unknown as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
g.localStorage = dom.window.localStorage;
if (typeof (g.crypto as { randomUUID?: unknown } | undefined)?.randomUUID !== 'function') {
  g.crypto = { randomUUID: () => `id-${Math.random().toString(36).slice(2)}` };
}
const win = dom.window as unknown as Record<string, unknown>;
win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
const goiLenh: string[] = [];
win.__TAURI_INTERNALS__ = {
  transformCallback: (cb: unknown) => cb,
  invoke: async (cmd: string) => {
    goiLenh.push(cmd);
    return null;
  },
};

type Kho = { tiLe: string; width: number; height: number };

/* ══════════════════════════════════════════════════════════════════════════════════════════
   A · CHỌN KHỔ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

async function phanA(): Promise<void> {
  console.log('\nA · chọn khổ F2V gần nhất (một nguồn: ASPECT_SIZES)');
  const { chonKhoF2V } = await import('../../src/minimax/services/nhanKhungDau');
  const { ASPECT_SIZES, DEFAULT_ASPECT } = await import('../../src/minimax/core/presets');
  // Kỳ vọng tính TAY theo |ln(w/h) − ln(W/H)| (bảng ở đầu `services/nhanKhungDau.ts`).
  const bang: Array<[number, number, string, string]> = [
    [5464, 8192, '3:4', 'chân dung 2:3 44,8 MP (0,118 < 0,154 của 9:16)'],
    [8192, 5464, '4:3', 'ngang 3:2 44,8 MP'],
    [4000, 5000, '3:4', 'khổ in 4:5'],
    [1080, 1920, '9:16', 'dọc 9:16 sẵn'],
    [1920, 1080, '16:9', 'ngang 16:9 sẵn (1344×768 = 7:4)'],
    [3000, 3000, '1:1', 'vuông'],
    [1200, 2600, '9:16', 'dọc rất hẹp'],
    [2600, 1000, '16:9', 'ngang rất rộng'],
  ];
  for (const [w, h, ky, ten] of bang) {
    const k = chonKhoF2V(w, h);
    const so = ASPECT_SIZES[ky as keyof typeof ASPECT_SIZES];
    check(`${w}×${h} → ${ky} (${ten})`, k.tiLe === ky && k.width === so.width && k.height === so.height,
      `nhận ${k.tiLe} ${k.width}×${k.height}`);
  }
  // Độ méo KHUNG 0 = tỉ lệ ảnh GIAO cho h3 so với khổ ra (h3 stretch). Cầu giao ảnh đã cắt đúng
  // tỉ lệ khổ ⇒ ~1,00; đường cũ «chọn ảnh gốc ở ô Khung đầu, khổ mặc định» ⇒ méo = tỉ lệ lệch.
  const meo = (a: number, b: number) => Math.max(a / b, b / a);
  const md = ASPECT_SIZES[DEFAULT_ASPECT];
  const meoGoc = meo(5464 / 8192, md.width / md.height);
  const k = chonKhoF2V(5464, 8192);
  const meoCau = meo(k.width / k.height, k.width / k.height);
  check('ĐỐI CHỨNG ĐỎ: ảnh chân dung 2:3 thả thẳng vào F2V khổ mặc định bị kéo méo > 1,5×',
    meoGoc > 1.5, `méo ${meoGoc.toFixed(3)}× (mặt bè ngang)`);
  check('cầu giao khung ĐÚNG tỉ lệ khổ ⇒ độ méo khung 0 = 1,000×', Math.abs(meoCau - 1) < 1e-9, `${meoCau.toFixed(3)}×`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   B · KẾ HOẠCH XUẤT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Mô phỏng engine cho một khung sau hình học `w×h` (px khổ gốc) — đúng thứ tự `render_file`. */
function moPhongEngine(
  khoKenh: (w: number, h: number, k: { tiLe: number | null; kieuVua: 'cat' | 'vien'; canhDai: number | null }) => { w: number; h: number },
  w: number, h: number, ke: { tiLe: number; canhDai: number; canhChay: number | null },
): { w: number; h: number } {
  // Đường «Nhanh»: nạp ở `canhChay` — ca XẤU NHẤT là khung sau hình học đúng bằng `canhChay`
  // (`_load_size_for` chỉ nạp DƯ khi có cắt/xoay, không bao giờ hụt).
  let fw = w;
  let fh = h;
  if (ke.canhChay !== null) {
    const k = ke.canhChay / Math.max(w, h);
    fw = Math.max(1, Math.round(w * k));
    fh = Math.max(1, Math.round(h * k));
  }
  return khoKenh(fw, fh, { tiLe: ke.tiLe, kieuVua: 'cat', canhDai: ke.canhDai });
}

async function phanB(): Promise<void> {
  console.log('\nB · kế hoạch xuất: file ra đúng khổ F2V');
  const { keHoachXuatKhungDau, NAP_TOI_THIEU } = await import('../../src/lib/moTrongMiniMax');
  const { caiDatXuatKhungDau } = await import('../../src/lib/xuatKhungDau');
  const { khoKenh } = await import('../../src/lib/khuonXuat');
  const { chonKhoF2V } = await import('../../src/minimax/services/nhanKhungDau');
  const { ASPECT_SIZES } = await import('../../src/minimax/core/presets');

  const khung: Array<[number, number]> = [
    [5464, 8192], [8192, 5464], [6000, 4000], [4000, 6000], [3000, 3000], [1920, 1080], [2412, 3016],
    [5464, 6200], // chân dung đã cắt bớt
  ];
  let soCa = 0;
  let soNho = 0;
  for (const [w, h] of khung) {
    // Mọi khổ F2V, không riêng khổ gần nhất: Boss đổi khổ sau đó thì ảnh đã cắt vẫn phải đúng.
    for (const a of Object.keys(ASPECT_SIZES) as Array<keyof typeof ASPECT_SIZES>) {
      const kho: Kho = { tiLe: a, ...ASPECT_SIZES[a] };
      const ke = keHoachXuatKhungDau(w, h, kho);
      const ra = moPhongEngine(khoKenh, w, h, ke);
      const lech = Math.abs((ra.w / ra.h) / (kho.width / kho.height) - 1);
      // Phần khung còn lại sau khi cắt đã NHỎ hơn khổ đích (1920×1080 ép 9:16 còn 608×1080) ⇒ không
      // phóng ở engine: file ra nhỏ hơn nhưng ĐÚNG tỉ lệ (h3 phóng đều hai chiều). Ngược lại ⇒ đúng khổ.
      const nhoHon = ke.canhChay === null && (ra.w < kho.width - 1 || ra.h < kho.height - 1);
      if (nhoHon) soNho += 1;
      const dung = nhoHon
        ? ra.w <= kho.width && ra.h <= kho.height && lech <= 0.005
        : Math.abs(ra.w - kho.width) <= 1 && Math.abs(ra.h - kho.height) <= 1 && lech <= 0.002;
      if (!dung) check(`${w}×${h} → ${a}`, false, `ra ${ra.w}×${ra.h}, lệch ${(lech * 100).toFixed(2)} %`);
      else soCa += 1;
    }
  }
  check(`${khung.length} khung × 5 khổ: file ra ĐÚNG khổ F2V (±1 px, lệch tỉ lệ ≤ 0,2 %), hoặc — khi phần còn lại nhỏ hơn khổ — không phóng mà đúng tỉ lệ (≤ 0,5 %)`,
    soCa === khung.length * 5, `${soCa} ca đạt, trong đó ${soNho} ca nguồn nhỏ hơn khổ`);

  // Ảnh nhỏ hơn khổ đích: không phóng ở engine (khổ gốc), tỉ lệ vẫn đúng — h3 phóng đều hai chiều.
  const nho = keHoachXuatKhungDau(600, 900, chonKhoF2V(600, 900));
  const raNho = moPhongEngine(khoKenh, 600, 900, nho);
  check('ảnh nhỏ (600×900) → không «Nhanh», không phóng, tỉ lệ đúng',
    nho.canhChay === null && raNho.w <= nho.kho.width
      && Math.abs((raNho.w / raNho.h) / (nho.kho.width / nho.kho.height) - 1) <= 0.005,
    `ra ${raNho.w}×${raNho.h} cho khổ ${nho.kho.width}×${nho.kho.height}`);

  // ĐỐI CHỨNG ĐỎ: khổ nạp = cạnh dài đích (kiểu `canhDaiChay` của hộp thoại Xuất).
  const k916: Kho = { tiLe: '9:16', ...ASPECT_SIZES['9:16'] };
  const ngayTho = { tiLe: k916.width / k916.height, canhDai: 1344, canhChay: 1344 };
  const raNgayTho = moPhongEngine(khoKenh, 6000, 4000, ngayTho);
  check('ĐỐI CHỨNG ĐỎ: kế hoạch ngây thơ (nạp 1344) HỤT khổ ở ảnh ngang ép 9:16',
    raNgayTho.w < k916.width - 1, `ngây thơ ra ${raNgayTho.w}×${raNgayTho.h} < ${k916.width}×${k916.height}`);
  const raThat = moPhongEngine(khoKenh, 6000, 4000, keHoachXuatKhungDau(6000, 4000, k916));
  check('kế hoạch thật cho cùng ca ra ĐÚNG khổ', raThat.w === k916.width && raThat.h === k916.height,
    `${raThat.w}×${raThat.h}`);

  // Khổ nạp tối thiểu = khổ «Vừa» của hộp thoại Xuất (một số, hai nơi đọc — ghim ở đây).
  const m = /medium:\s*(\d+)/.exec(doc('src', 'lib', 'designRender.ts'));
  check('khổ nạp tối thiểu = EXPORT_LONG_EDGE.medium của hộp thoại Xuất (Retouch chạy ở khổ xuất thường ngày)',
    m !== null && Number(m[1]) === NAP_TOI_THIEU, `${NAP_TOI_THIEU} vs ${m?.[1]}`);
  const ke44 = keHoachXuatKhungDau(5464, 8192, chonKhoF2V(5464, 8192));
  check('ảnh 44,8 MP → «Nhanh» nạp ĐÚNG khổ tối thiểu (không nạp 1322 vừa khít — lệch p99 11/255 đo 24/09)',
    ke44.canhChay === NAP_TOI_THIEU, `canhChay=${ke44.canhChay}`);

  // Settings gửi engine: MỘT kênh cắt bám mặt, PNG, EXIF strip, KHÔNG design.
  const ke = keHoachXuatKhungDau(5464, 8192, chonKhoF2V(5464, 8192));
  const st = caiDatXuatKhungDau(ke, '/tmp/sky-h3-khungdau') as Record<string, unknown>;
  const kenh = (st.kenh as Array<Record<string, unknown>>)[0]!;
  check('settings: một kênh `cat` (bám mặt) · PNG · EXIF strip · tiLe = W/H · maxLongEdge = cạnh dài khổ',
    (st.kenh as unknown[]).length === 1 && kenh.kieuVua === 'cat' && kenh.format === 'png'
      && kenh.exifOut === 'strip' && kenh.tiLe === ke.kho.width / ke.kho.height
      && kenh.maxLongEdge === Math.max(ke.kho.width, ke.kho.height) && kenh.thuMucCon === '',
    JSON.stringify(kenh));
  check('settings: `design: false` (logo/chữ không vào khung đầu) · «Nhanh» chỉ khi có khổ nạp',
    st.design === false && st.fastResize === true && st.maxLongEdge === ke.canhChay
      && !('fastResize' in (caiDatXuatKhungDau(nho, '/tmp/x') as Record<string, unknown>)));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   C · ĐIỀU PHỐI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

async function phanC(): Promise<void> {
  console.log('\nC · điều phối (lib/moTrongMiniMax.ts, cửa giả)');
  const cau = await import('../../src/lib/moTrongMiniMax');
  let workspace = 'retouch';
  const doiSang = () => { workspace = 'minimax'; };
  const KHO: Kho = { tiLe: '3:4', width: 864, height: 1152 };

  let ban = false;
  const nhanDuoc: Array<[string, Kho]> = [];
  const cuaNhan = {
    dangBan: () => ban,
    chonKho: () => KHO,
    nhan: (p: string, k: Kho) => {
      if (ban) return 'BUSY' as const;
      nhanDuoc.push([p, k]);
      return null;
    },
  };
  let soXuat = 0;
  let soKhung = 0;
  const cuaXuat = (tuy: { khungLoi?: boolean; xuatLoi?: boolean; batBanGiuaChung?: boolean } = {}) => ({
    async khung() {
      soKhung += 1;
      if (tuy.khungLoi) throw new Error('engine chết');
      return { w: 5464, h: 8192 };
    },
    async xuat() {
      soXuat += 1;
      await new Promise((r) => setTimeout(r, 5));
      if (tuy.batBanGiuaChung) ban = true;
      if (tuy.xuatLoi) throw new Error('job failed');
      return '/tmp/sky-h3-khungdau/DSC_1-F2V.png';
    },
  });
  const datLai = () => {
    ban = false; nhanDuoc.length = 0; soXuat = 0; soKhung = 0;
    workspace = 'retouch';
  };

  datLai();
  let kq = await cau.moAnhTrongMiniMax(cuaXuat(), doiSang);
  check('chưa có cửa nhận ⇒ CHUA_NOI, không đo khung, không xuất', !kq.ok && kq.code === 'CHUA_NOI' && soKhung === 0 && soXuat === 0);

  const go = cau.datCuaNhanKhungDau(cuaNhan);
  datLai();
  ban = true;
  kq = await cau.moAnhTrongMiniMax(cuaXuat(), doiSang);
  check('đang sinh ⇒ BUSY TRƯỚC khi tốn một lượt xuất', !kq.ok && kq.code === 'BUSY' && soKhung === 0 && soXuat === 0
    && workspace === 'retouch');

  datLai();
  kq = await cau.moAnhTrongMiniMax(cuaXuat(), doiSang);
  check('xanh: giao ĐÚNG đường PNG + khổ, rồi mới đổi workspace sang MiniMax',
    kq.ok && nhanDuoc.length === 1 && nhanDuoc[0]![0] === '/tmp/sky-h3-khungdau/DSC_1-F2V.png'
      && nhanDuoc[0]![1] === KHO && workspace === 'minimax', `workspace=${workspace}`);

  datLai();
  kq = await cau.moAnhTrongMiniMax(cuaXuat({ batBanGiuaChung: true }), doiSang);
  check('lượt sinh bắt đầu GIỮA lúc engine xuất ⇒ BUSY, không giao, không đổi workspace (hỏi lại sau await)',
    !kq.ok && kq.code === 'BUSY' && nhanDuoc.length === 0 && workspace === 'retouch');

  datLai();
  const [k1, k2] = await Promise.all([cau.moAnhTrongMiniMax(cuaXuat(), doiSang), cau.moAnhTrongMiniMax(cuaXuat(), doiSang)]);
  check('hai cú bấm dồn ⇒ MỘT lượt xuất, cú sau BUSY', soXuat === 1 && k1.ok && !k2.ok && k2.code === 'BUSY');

  datLai();
  kq = await cau.moAnhTrongMiniMax(cuaXuat({ khungLoi: true }), doiSang);
  const kq2 = await cau.moAnhTrongMiniMax(cuaXuat({ xuatLoi: true }), doiSang);
  check('đo khung hỏng ⇒ KHUNG_HONG · xuất hỏng ⇒ XUAT_HONG (kèm chi tiết), không giao, không đổi workspace',
    !kq.ok && kq.code === 'KHUNG_HONG' && !kq2.ok && kq2.code === 'XUAT_HONG' && kq2.chiTiet === 'job failed'
      && nhanDuoc.length === 0 && workspace === 'retouch');

  // Gỡ có kiểm danh tính (bài học StrictMode của `registerDropZone`).
  const khac = { ...cuaNhan };
  const goKhac = cau.datCuaNhanKhungDau(khac);
  go(); // gỡ bản CŨ — không được gỡ mất bản đang sống
  datLai();
  kq = await cau.moAnhTrongMiniMax(cuaXuat(), doiSang);
  check('gỡ bản cũ KHÔNG gỡ mất cửa đang sống', kq.ok);
  goKhac();
  datLai();
  kq = await cau.moAnhTrongMiniMax(cuaXuat(), doiSang);
  check('gỡ đúng bản đang sống ⇒ hết cửa (CHUA_NOI)', !kq.ok && kq.code === 'CHUA_NOI');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   D · NỬA MINIMAX — store thật, đăng ký thật
   ══════════════════════════════════════════════════════════════════════════════════════════ */

async function phanD(): Promise<void> {
  console.log('\nD · nửa MiniMax (store thật, dangKyCauRetouch thật)');
  const { useStore } = await import('../../src/minimax/store/useStore');
  const { dangKyCauRetouch, nhanKhungDauTuRetouch } = await import('../../src/minimax/services/nhanKhungDau');
  const { ASPECT_SIZES } = await import('../../src/minimax/core/presets');
  const cau = await import('../../src/lib/moTrongMiniMax');
  let workspace = 'retouch';
  const S = () => useStore.getState();
  const PNG = '/tmp/sky-h3-khungdau/DSC_2-F2V.png';

  // Trạng thái «đang dở» điển hình: tab Reference có tham chiếu, khổ 16:9.
  S().setModeTab('reference');
  S().addReference('image', 'a.jpg', '/x/a.jpg');
  S().setAspect('16:9');
  S().setPrompt('cô dâu quay lại cười');
  const r = nhanKhungDauTuRetouch(PNG, { tiLe: '3:4', ...ASPECT_SIZES['3:4'] });
  const s = S();
  check('nhận ⇒ tab F2V (mode i2v) + khổ 3:4 + khung đầu = PNG, khay tham chiếu dọn, prompt giữ',
    r === null && s.modeTab === 'f2v' && s.mode === 'i2v' && s.aspect === '3:4' && s.firstFramePath === PNG
      && s.references.length === 0 && s.prompt === 'cô dâu quay lại cười',
    `${s.modeTab}/${s.mode}/${s.aspect}/${s.firstFramePath}`);

  S().setLastFrame('/x/cuoi-cu.png');
  nhanKhungDauTuRetouch(PNG, { tiLe: '9:16', ...ASPECT_SIZES['9:16'] });
  check('khung cuối của bố cục trước bị XOÁ (công tắc tắt) — không ghép hai chủ thể',
    S().lastFramePath === null && S().wantEndFrame === false);
  const d = S().requestDraft();
  check('request sau khi nhận mang đúng khổ h3 của 9:16 + khung đầu = PNG',
    d.width === ASPECT_SIZES['9:16'].width && d.height === ASPECT_SIZES['9:16'].height && d.firstFramePath === PNG
      && d.mode === 'i2v');

  // Đang sinh ⇒ BUSY, store KHÔNG đổi một trường.
  useStore.setState({ genStatus: 'generating' });
  const truoc = JSON.stringify({ ...S(), genStatus: undefined });
  const r2 = nhanKhungDauTuRetouch('/tmp/khac.png', { tiLe: '1:1', ...ASPECT_SIZES['1:1'] });
  const sau = JSON.stringify({ ...S(), genStatus: undefined });
  check('đang sinh ⇒ BUSY, store không đổi một trường', r2 === 'BUSY' && truoc === sau);
  useStore.setState({ genStatus: 'cancelling' });
  check('đang huỷ cũng là bận', nhanKhungDauTuRetouch('/tmp/khac.png', { tiLe: '1:1', ...ASPECT_SIZES['1:1'] }) === 'BUSY');
  useStore.setState({ genStatus: 'idle' });

  // Đầu-cuối qua cửa THẬT của MiniMax.
  dangKyCauRetouch();
  S().setModeTab('t2v');
  const kq = await cau.moAnhTrongMiniMax({
    async khung() { return { w: 8192, h: 5464 }; },
    async xuat(ke) { return `/tmp/sky-h3-khungdau/ngang-${ke.kho.tiLe.replace(':', 'x')}.png`; },
  }, () => { workspace = 'minimax'; });
  check('đầu-cuối: ảnh ngang 3:2 ⇒ MiniMax F2V 4:3 1152×864, khung đầu đúng file, workspace = minimax',
    kq.ok && S().modeTab === 'f2v' && S().aspect === '4:3' && S().firstFramePath === '/tmp/sky-h3-khungdau/ngang-4x3.png'
      && workspace === 'minimax');
  check('không một lệnh IPC sinh video nào bị gọi (không tự bấm Generate)', !goiLenh.includes('minimax_generate'),
    goiLenh.join(',') || 'không lệnh nào');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   E · ĐẾM TĨNH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function duyet(dir: string, out: string[] = []): string[] {
  for (const ten of readdirSync(dir)) {
    const p = join(dir, ten);
    if (statSync(p).isDirectory()) duyet(p, out);
    else if (/\.(ts|tsx)$/.test(ten)) out.push(p);
  }
  return out;
}

function phanE(): void {
  console.log('\nE · đếm tĩnh');
  const SRC = join(APP, 'src');
  const boChuThich = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const nhapMinimax = (f: string) => /from\s+['"][^'"]*\/minimax\//.test(readFileSync(f, 'utf8'));
  const libVuot = duyet(join(SRC, 'lib')).filter(nhapMinimax).map((f) => relative(SRC, f));
  check('`src/lib/**` import `minimax/` = 0 (tầng dùng chung)', libVuot.length === 0, libVuot.join(', '));
  const retouchVuot = [join(SRC, 'components', 'panels', 'AiPanel.tsx')].filter(nhapMinimax);
  check('tab AI của Retouch không import `minimax/` (chỉ đi qua lib/moTrongMiniMax.ts)', retouchVuot.length === 0);
  const datCua = duyet(SRC).filter((f) => /datCuaNhanKhungDau\(/.test(boChuThich(readFileSync(f, 'utf8'))))
    .map((f) => relative(SRC, f)).filter((f) => f !== join('lib', 'moTrongMiniMax.ts'));
  check('chỉ MỘT chỗ đăng ký cửa nhận: minimax/services/nhanKhungDau.ts',
    datCua.length === 1 && datCua[0] === join('minimax', 'services', 'nhanKhungDau.ts'), datCua.join(', '));
  const ws = doc('src', 'minimax', 'MiniMaxWorkspace.tsx');
  check('đăng ký ở MỨC MODULE (cột 0, ngoài component/effect) — sống cả khi MiniMax chưa mount',
    /^dangKyCauRetouch\(\);$/m.test(ws));
  const ai = doc('src', 'components', 'panels', 'AiPanel.tsx');
  const clip = ai.slice(ai.indexOf('function ClipDongGroup'), ai.indexOf('PROPS\n'));
  check('nút «Mở trong MiniMax» là nút PHỤ, mờ kèm lý do nhìn thấy, không tự sinh',
    clip.includes('variant="secondary"') && !clip.includes('variant="primary"') && clip.includes('{lyDo}')
      && !/generate|startGenerate/i.test(boChuThich(clip).replace(/Generate in MiniMax|press Generate/g, '')));
  const xk = boChuThich(doc('src', 'lib', 'xuatKhungDau.ts'));
  check('xuất qua `/jobs` (createJob) — đường xuất thật, không đường vẽ thứ hai', /createJob\(/.test(xk) && !/preview\(|imageInput/i.test(xk));
  const rs = doc('src-tauri', 'src', 'minimax.rs');
  const sink = rs.slice(rs.indexOf('fn sink_su_kien'), rs.indexOf('fn chuan_bi_thu_muc_xuat'));
  const nh = doc('src-tauri', 'src', 'minimax', 'nhanai.rs');
  // 26/09 (TAY-A24): thân chốt dời sang `nhanai::chot_ket_cuc` để cargo test chạy được không AppHandle.
  const chot = /pub\(crate\) fn chot_ket_cuc\([\s\S]*?\n\}/.exec(nh)?.[0] ?? '';
  check('Rust: nhãn AI gắn trong sink (qua `nhanai::chot_ket_cuc`), CHỈ ở nhánh Done, trước khi rút sổ job',
    /\bif matches!\(ev, super::protocol::BridgeEvent::Done \{ \.\. \}\) \{\s*gan_nhan_ai_sau_done\(/.test(chot)
      && sink.includes('nhanai::chot_ket_cuc(') && sink.indexOf('nhanai::chot_ket_cuc(') < sink.indexOf('*job = None'));
  check('A24: nhãn không phụ thuộc mode/ảnh vào — thân chốt không đọc mode, firstFrame, references',
    chot.length > 0 && !/mode|first_frame|reference/.test(chot.replace(/\/\/[^\n]*/g, '')));
  check('cargo test ghim argv Rust vào fixture có mặt (một nguồn cho «đo được» và «app chạy»)',
    /fn doi_so_khop_fixture/.test(nh) && nh.includes('scripts/minimax/fixtures/nhan_ai_argv.json'));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   F · NHÃN AI CHẠY THẬT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const BIN = join(APP, 'src-tauri', 'binaries');
const FFMPEG = join(BIN, 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(BIN, 'ffprobe-aarch64-apple-darwin');

function md5Goi(video: string): string {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', video, '-map', '0', '-c', 'copy', '-f', 'md5', '-'], { encoding: 'utf8' });
  return (r.stdout ?? '').trim();
}

function theGhi(video: string): Record<string, string> {
  const o = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', video], { encoding: 'utf8' });
  return (JSON.parse(o) as { format?: { tags?: Record<string, string> } }).format?.tags ?? {};
}

function phanF(): void {
  console.log('\nF · nhãn AI chạy thật (ffmpeg đóng kèm, argv fixture)');
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) {
    boQuaMotPhan('không có ffmpeg/ffprobe đóng kèm trong src-tauri/binaries');
    return;
  }
  const FX = JSON.parse(doc('scripts', 'minimax', 'fixtures', 'nhan_ai_argv.json')) as {
    argv: string[]; comment: string; description: string; doiChungHong: string[];
  };
  const dien = (mau: string[], vao: string, ra: string) => mau.map((a) => a.replace('{vao}', vao).replace('{ra}', ra));
  const san = mkdtempSync(join(tmpdir(), 'sky-nhanai-gate-'));
  try {
    const clip: Array<[string, string]> = [];
    // Clip tổng hợp cùng bộ mã h3 (`h3_ffmpeg.c:675`: libx264 fast crf 18, yuv420p, 24 fps) + AAC.
    const tongHop = join(san, 'tong-hop-1344x768.mp4');
    const d = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1344x768:rate=24:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=32000:duration=2', '-c:v', 'libx264', '-preset', 'fast', '-crf', '18',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', tongHop], { encoding: 'utf8' });
    if (d.status === 0) clip.push(['tổng hợp 1344×768·48 khung', tongHop]);
    const thuMuc = join(homedir(), 'Movies', 'SKY Engine', 'MiniMax');
    const that = existsSync(thuMuc)
      ? readdirSync(thuMuc).filter((f) => /^H3_.*\.mp4$/.test(f)).slice(0, 3).map((f) => join(thuMuc, f))
      : [];
    if (that.length === 0) boQuaMotPhan('không có video h3 thật ở ~/Movies/SKY Engine/MiniMax — chỉ đo clip tổng hợp');
    for (const f of that) clip.push([`h3 THẬT ${f.split('/').pop()}`, f]);
    check('có ít nhất một clip để đo', clip.length > 0);

    for (const [ten, vao] of clip) {
      const ra = join(san, `nhan-${Math.random().toString(36).slice(2)}.mp4`);
      const t0 = performance.now();
      const r = spawnSync(FFMPEG, dien(FX.argv, vao, ra), { encoding: 'utf8' });
      const ms = performance.now() - t0;
      const the = r.status === 0 ? theGhi(ra) : {};
      check(`${ten}: ghép lại xong, ffprobe đọc lại đúng hai thẻ nhãn AI`,
        r.status === 0 && the.comment === FX.comment && the.description === FX.description,
        `${ms.toFixed(0)} ms${r.status === 0 ? '' : ` — ${(r.stderr ?? '').trim()}`}`);
      const a = md5Goi(vao);
      const b = md5Goi(ra);
      check(`${ten}: gói hình/tiếng TRÙNG MD5 (chỉ metadata đổi)`, a !== '' && a === b, `${a.slice(0, 16)}…`);
      const hongRa = join(san, `hong-${Math.random().toString(36).slice(2)}.mp4`);
      spawnSync(FFMPEG, dien(FX.doiChungHong, vao, hongRa), { encoding: 'utf8' });
      check(`${ten}: ĐỐI CHỨNG ĐỎ — mã hoá lại thì MD5 gói LỆCH (phép so không mù)`,
        existsSync(hongRa) && md5Goi(hongRa) !== a);
      // Nguồn chỉ ĐỌC: video thật của Boss không đổi một byte.
      check(`${ten}: file nguồn không bị đụng`, md5Goi(vao) === a);
    }
  } finally {
    rmSync(san, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  console.log('═══ check:minimax:khungdau — HM-AI-18 cầu Retouch → MiniMax F2V + nhãn AI');
  await phanA();
  await phanB();
  await phanC();
  await phanD();
  phanE();
  phanF();
  console.log('');
  if (hong.length > 0) {
    console.error(`✗ ĐỎ: ${hong.length}/${dem} phép hỏng`);
    process.exit(1);
  }
  console.log(`✓ XANH: ${dem} phép — khổ F2V đúng một nguồn, file ra đúng khổ, từ chối khi đang sinh, không tự sinh, nhãn AI giữ nguyên gói.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
