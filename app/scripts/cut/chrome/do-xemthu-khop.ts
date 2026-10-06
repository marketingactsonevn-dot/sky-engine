/**
 * GATE «XEM THỬ ≡ FILE RA» — `npm run check:cut:xemthu:khop` (HM-FC-02 + HM-KT-03).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỜI HỨA ĐANG ĐƯỢC CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `docs/LUAT-GIAO-DIEN.md` §S điều 3 và `WS-FAST-CUT-XUAT.md` §4 hứa: lớp xem thử WebGL2 của khung xem lớn
 * (`src/cut/components/xemThuMau.ts`) khớp file ra ở ≥ 50 dB (mịn 100: 50,5–52,1 · trắng 52,2–53,2 · ba núm
 * 49,9–51,5). Con số ấy là số đo MỘT LƯỢT (hai bàn đo tay 04/09 và 13/09); không gate nào
 * đo lại nó, nên một lần sửa shader, sửa `mauSteps` hay đổi thứ tự `planAddIns` có thể làm «màn hình một
 * màu, file ra một màu» mà không máy nào kêu. Gate này là máy ấy.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁCH ĐO — HAI VẾ ĐỀU LÀ ĐƯỜNG THẬT CỦA APP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  1. KHUNG NGUỒN 1280×720 dựng bằng ffmpeg SIDECAR: nửa trái chân dung thật (`Asset Use For Testing`,
 *     chỉ đọc — vắng thì thay mảng da tổng hợp và in ⊘ MỘT PHẦN), nửa phải `testsrc2` + dải xám 16 mức +
 *     8 ô màu da lấy mẫu từ ảnh chân dung (hạt LUMA để nhánh mịn có vân mà làm). Nén 2 s H.264 BT.709 dải
 *     hẹp HAI bản: 4:4:4 không mất cho vế ảnh, 4:2:0 cho vế `<video>` (lý do ở `dungNguon`). Khổ ≤
 *     `CANH_DAI_TOI_DA` nên khổ xem thử = khổ nguồn: bán kính hộp mịn là số nguyên, không có phép co giãn
 *     nào xen vào phép so.
 *  2. VẾ FILE RA: mỗi ca đi `buildExportPlan` → `stagePlanLuts` → `stagePlanTrangDa` → `buildCutArgs`
 *     (xem `caXemThuKhop.ts`), bóc `-filter_complex` + nhãn `-map`, cho sidecar xuất ĐÚNG MỘT khung ở
 *     giây 1,0 ra RGB24. Thước là khung NGAY SAU filtergraph thật — chưa qua `-pix_fmt yuv420p` + x264
 *     của file mã hoá: hai phép ấy là mất mát của bộ nén, không phải lỗi shader, và xem thử không mô
 *     phỏng chúng (in riêng ở cột «file 4:2:0» cho người đọc biết khoảng cách thật).
 *  3. VẾ XEM THỬ: Chrome headless mở `do-xemthu-khop.html` (vite dev, không canh file — `vite-ban-do.mjs`),
 *     `LopXemThuMau` THẬT vẽ đúng byte RGB ffmpeg giải mã, `readPixels` → RGB24.
 *  4. THƯỚC: `ffmpeg -lavfi psnr` (PSNR theo TỪNG kênh R·G·B — chỉ số chính là kênh TỆ NHẤT) và
 *     `-lavfi ssim` trên Y BT.709 (phụ). Không tự viết SSIM: thước của ffmpeg là thước đã được tin.
 *     ffmpeg của máy dev nếu có (cùng lẽ `verify-cut.ts`: thước không phải thứ đang bị kiểm), không thì
 *     chính sidecar — in ra thước nào.
 *  5. SÀN: ca 0 hiệu ứng = một vòng YCbCr ↔ RGB 8-bit của shader. In ra; mọi ngưỡng phải dưới sàn.
 *  6. HIỆU ỨNG CÓ THẬT: mỗi ca phải làm khung ffmpeg KHÁC nguồn rõ hơn hẳn độ lệch xem thử (xem
 *     `HIEU_UNG_TOI_THIEU_DB`) — một ca mà file ra gần như nguồn thì phép so xem thử ↔ file ra không
 *     chứng minh được gì (luật mẫu-số-0 của kho).
 *  7. TẤT ĐỊNH: vẽ lại ba ca ⇒ trùng từng byte.
 *  8. ĐỐI CHỨNG DƯƠNG (chạy MỖI lượt, không phải tuỳ chọn): các ca có cả núm màu lẫn LUT được vẽ lại
 *     với `phachoi` — LUT TRƯỚC, màu SAU (trang đo nối hai `LopXemThuMau` thật) — và PHẢI tụt dưới
 *     ngưỡng. Phá mà vẫn xanh ⇒ gate đỏ: một gate không thấy được lỗi thứ tự là gate mù.
 *     `--phachoi` ở dòng lệnh thì phá CẢ lượt đo chính ⇒ gate PHẢI thoát khác 0 (phép thử tay).
 *  9. `<video>`: cùng file mp4 cho Chrome tự giải mã, seek 1,0 + `requestVideoFrameCallback`. Lệch ở đây
 *     = shader + bộ giải mã của Chrome. In SÀN GIẢI MÃ và vài ca; ngưỡng riêng, thấp hơn — câu trả lời
 *     cho bản cài (WKWebView + VideoToolbox) là biến thể `:app`.
 * 10. NGUỒN 1080p: đường hằng ngày — khổ xem thử CO về 1280 (R hộp mịn lẻ, σ co). Vế file ra thu về
 *     1280×720 để so; ngưỡng tính từ sàn của chính phép co (`NGUONG_1080_*`).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BIẾN THỂ «:app» của check:cut:xemthu:khop — khoá `check:cut:xemthu:khop:app` (MIEN_TRU)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng ma trận (`caXemThuKhop.ts`), cùng thước, nhưng vế xem thử chạy TRONG `.app` đã ký qua `SKY_SELFTEST`
 * (khuôn `src/cut/tukiem/doMatNa.tsx` + `scripts/tukiem/chay-do-matna.mjs`), tự đếm rAF và từ chối đo khi
 * màn hình khoá (`BAY-NATIVE.md` §L-13). Người lái: `scripts/tukiem/chay-do-xemthu-khop.mjs`, trang
 * `src/cut/tukiem/doXemThuKhop.ts`; khoá nằm trong `MIEN_TRU` và chạy tay theo `docs/PHAT-HANH.md` §4.
 *
 * ⊘ BỎ QUA cả gate (hợp đồng `hop-dong-bo-qua.mjs`) khi thiếu Chrome, thiếu sidecar ffmpeg, hay Chrome
 * không mở được WebGL2. Thiếu LUT trong kho / thiếu ảnh chân dung ⇒ ⊘ MỘT PHẦN, ca còn lại vẫn đo.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { join } from 'node:path';

import { chonCongMangRoi } from '../../cong-mang.mjs';
import { moViteBanDo } from '../../vite-ban-do.mjs';
import { timKhoLut } from '../../tim-kho-lut.mjs';
import { lutFilePath, setLutRoot } from '../../../src/lib/lutLibrary';
import type { ThongSoXemThu } from '../../../src/cut/components/xemThuMau';
import { DAI_CLIP, GIAY_DO, canhCuaCa, giayCuaCa, lutCuaCa, maTranCa, thongSoCuaCa, type CaKhop, type HoCa } from './caXemThuKhop';
import {
  APP, CHAN_DUNG, DAI_MA, FPS, H, HIEU_UNG_TOI_THIEU_DB, HO_R10, KHO, KHO_4K, MIEN_TRU_CA, NGUONG_1080_DUOI_SAN, NGUONG_1080_SAN,
  NGUONG_BAO_HOA, NGUONG_HO, NGUONG_THONG_KE, NGUONG_VIDEO_DB, SIDECAR, THUOC, W, b64File, docMa, docMaFile, doKhop, dungNguon,
  dungNguonR10, ff, khungTai, rmsVung, thatCuaCa, thatCuaCaR10, type SoKhop,
} from './khopXuat';

const PHA_CA_LUOT = process.argv.includes('--phachoi');
/** Lượt dò: chỉ các ca khớp regex (công cụ khi sửa shader). Có đặt ⇒ gate tự ĐỎ ở cuối — không bao giờ là lượt gate. */
const CHI = process.env.XEMTHU_CHI ? new RegExp(process.env.XEMTHU_CHI) : null;


/* ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐIỀU KIỆN TIÊN QUYẾT VẬT LÝ
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

const CHROME_THEO_HE: Record<string, string> = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? '';

if (!existsSync(SIDECAR)) {
  console.log('⊘ BỎ QUA — chưa có sidecar ffmpeg (vế file ra phải do CHÍNH binary đóng gói dựng)');
  process.exit(0);
}
if (!CHROME || !existsSync(CHROME)) {
  console.log('⊘ BỎ QUA — không tìm thấy Chrome (đặt `CHROME_BIN`)');
  process.exit(0);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐO ĐẾM
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

let soPhep = 0;
let soDo = 0;
function P(ten: string, ok: boolean, chiTiet = ''): void {
  soPhep += 1;
  if (!ok) soDo += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
}
const vn = (x: number, so = 2): string => (Number.isFinite(x) ? x.toFixed(so).replace('.', ',') : '∞');


/* ══════════════════════════════════════════════════════════════════════════════════════════
 * VẾ XEM THỬ — Chrome headless + CDP trần (khuôn `retouch/chrome/chay-do-clip.mjs`)
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

const TRANG = 'scripts/cut/chrome/do-xemthu-khop.html';
const nghi = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function cho(hoi: () => Promise<boolean>, hanMs: number, ten: string): Promise<void> {
  const het = Date.now() + hanMs;
  while (Date.now() < het) {
    try {
      if (await hoi()) return;
    } catch {
      /* chưa lên — thử lại */
    }
    await nghi(200);
  }
  throw new Error(`Chờ quá ${hanMs} ms: ${ten}`);
}

interface TrangDo {
  tinh: <T>(bieu: string) => Promise<T>;
  /** Chụp MÀN một hộp (px CSS, DPR 1) — PNG base64. Chỉ Chrome có cửa này (R10: tầng hoà trộn là bộ ghép CSS). */
  chup: (hop: { x: number; y: number; w: number; h: number }) => Promise<string>;
}

async function moTrang(donDep: Array<() => unknown>): Promise<TrangDo> {
  const { cong, dong } = await moViteBanDo({ goc: APP, congUaThich: Number(process.env.XEMTHU_PORT ?? 5402) });
  donDep.push(dong);
  await cho(async () => (await fetch(`http://localhost:${cong}/${TRANG}`)).ok, 120_000, 'vite dev lên');
  const hoSo = mkdtempSync(join(tmpdir(), 'xemthu-khop-profile-'));
  donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
  const cdpPort = await chonCongMangRoi(Number(process.env.XEMTHU_CDP ?? 9352));
  const co = [
    `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${hoSo}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--force-device-scale-factor=1', '--window-size=1400,900',
  ];
  if (!process.env.DO_CHROME_HIEN) co.push('--headless=new');
  const chrome = spawn(CHROME, [...co, `http://localhost:${cong}/${TRANG}`], { stdio: 'ignore', detached: true });
  donDep.push(() => {
    try {
      process.kill(-(chrome.pid as number), 'SIGKILL');
    } catch {
      chrome.kill('SIGKILL');
    }
  });
  let wsUrl = '';
  await cho(async () => {
    const ds = (await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json()) as Array<{ type: string; url: string; webSocketDebuggerUrl?: string }>;
    wsUrl = ds.find((d) => d.type === 'page' && d.url.includes('do-xemthu-khop.html'))?.webSocketDebuggerUrl ?? '';
    return wsUrl !== '';
  }, 30_000, 'Chrome mở trang đo');
  const ws = new WebSocket(wsUrl);
  donDep.push(() => ws.close());
  await new Promise<void>((ok, thoi) => {
    ws.addEventListener('open', () => ok(), { once: true });
    ws.addEventListener('error', () => thoi(new Error('WebSocket CDP không mở được')), { once: true });
  });
  let idLenh = 0;
  const dangCho = new Map<number, (m: { error?: unknown; result?: unknown }) => void>();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && dangCho.has(m.id)) {
      dangCho.get(m.id)!(m);
      dangCho.delete(m.id);
    }
    if (m.method === 'Runtime.exceptionThrown') console.error(`  [trang ném] ${String(m.params.exceptionDetails.exception?.description ?? '').slice(0, 600)}`);
  });
  const goi = (method: string, params: object = {}) =>
    new Promise<{ result?: { result?: { value?: unknown }; exceptionDetails?: unknown } }>((ok, thoi) => {
      const id = (idLenh += 1);
      dangCho.set(id, (m) => (m.error ? thoi(new Error(`CDP ${method}: ${JSON.stringify(m.error)}`)) : ok(m as never)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const tinh = async <T>(bieu: string): Promise<T> => {
    const kq = await goi('Runtime.evaluate', { expression: `(async () => (${bieu}))().then((r) => JSON.stringify(r ?? null))`, awaitPromise: true, returnByValue: true, timeout: 120_000 });
    if (kq.result?.exceptionDetails) throw new Error(JSON.stringify(kq.result.exceptionDetails).slice(0, 1500));
    return JSON.parse(String(kq.result?.result?.value)) as T;
  };
  await goi('Runtime.enable');
  const coKhop = async () => (await goi('Runtime.evaluate', { expression: 'typeof window.KHOP', returnByValue: true })).result?.result?.value === 'object';
  await cho(coKhop, 60_000, 'module trang đo nạp xong');
  /* Vite gom dependency lần đầu ⇒ trang có thể tự nạp lại một lần; chờ yên rồi hỏi lại. */
  await nghi(1500);
  await cho(coKhop, 60_000, 'module trang đo nạp xong (sau lượt gom)');
  const chup = async (hop: { x: number; y: number; w: number; h: number }): Promise<string> => {
    const r = (await goi('Page.captureScreenshot', { format: 'png', clip: { x: hop.x, y: hop.y, width: hop.w, height: hop.h, scale: 1 }, captureBeyondViewport: false })) as unknown as { result?: { data?: string } };
    if (!r.result?.data) throw new Error('Page.captureScreenshot không trả ảnh');
    return r.result.data;
  };
  return { tinh, chup };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */

interface DongKq {
  ca: CaKhop;
  so: SoKhop;
  so420: SoKhop;
  hieuUng: SoKhop;
  nguong: { db: number; ssim: number };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * ⑩ ⑪ ⑫ — NĂM HỌ R10 (24/09): lớp hiệu chỉnh CÓ mặt nạ · B-roll có LUT · lớp hoà trộn · mặt nạ TỰ DO · nguồn 4K
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Vế xem thử là SÂN KHẤU dựng bằng chính các lớp của app (`src/cut/tukiem/sanKhauKhop.ts` — cùng file biến thể `:app`
 * dùng), cảnh của ca từ `canhCuaCa` (cùng dữ liệu ca). Có tầng hoà trộn ⇒ đọc bằng ẢNH CHỤP MÀN (bộ ghép CSS thật);
 * không ⇒ ghép canvas 2D — và một phép đối chứng đòi hai cách đọc trùng nhau trên một ca Normal.
 *   ⑩ vế ẢNH 1280: nền = đúng byte ffmpeg giải mã; B-roll = đúng byte B-roll ở giây FILE của nó. Ngưỡng của họ.
 *   ⑪ TUA LÚC DỪNG: `<video>` thật của clip và B-roll (4:2:0, mang MÃ KHUNG), tua tới giây đo từ PHÍA TRƯỚC và từ PHÍA
 *      SAU khi đang dừng, chờ `seeked` + rVFC, rồi dựng cảnh. Mã khung xem thử phải = mã file ra (tua đúng khung) và
 *      vùng tự nhiên ≥ ngưỡng vế `<video>`; đối chứng đỏ: tua lệch 0,2 s ⇒ mã PHẢI khác.
 *   ⑫ NGUỒN 4K: khổ xem thử CO 3840 → 1280; phán theo sàn của phép co (luật vế 1080p). Có cả một ca tua lúc dừng 4K.
 * Mỗi ca có ĐỐI CHỨNG ĐỎ (`pha`): phá đúng thuộc tính của họ ở vế xem thử ⇒ PHẢI tụt dưới ngưỡng.
 */
interface DongR10 {
  ca: CaKhop;
  so: SoKhop;
}

async function veNamHo(trang: TrangDo, sanh: string, maTranR10: CaKhop[]): Promise<DongR10[]> {
  const bang: DongR10[] = [];
  const nguonRgb = join(sanh, 'nguon.rgb');
  const coSan = await trang.tinh<boolean>(`window.KHOP.moSan(${W}, ${H})`);
  if (!coSan) {
    P('sân khấu R10 mở được WebGL2', false);
    return bang;
  }
  await trang.tinh(`window.KHOP.chiaCubeChoBroll()`);
  await trang.tinh(`window.KHOP.napKhung('nguon', ${JSON.stringify(b64File(nguonRgb))}, ${W}, ${H})`);
  await dungNguonR10(sanh);
  const daNap = new Set<string>();
  const napBroll = async (b: { giayNguon: number; nho: boolean }): Promise<string> => {
    const ten = `${b.nho ? 'brollNho' : 'broll'}@${Math.round(b.giayNguon * 1000)}`;
    if (!daNap.has(ten)) {
      const kho = b.nho ? { w: 640, h: 360 } : { w: W, h: H };
      const f = await khungTai(sanh, b.nho ? 'brollNho444.mp4' : 'broll444.mp4', b.giayNguon, kho);
      await trang.tinh(`window.KHOP.napKhung(${JSON.stringify(ten)}, ${JSON.stringify(b64File(f))}, ${kho.w}, ${kho.h})`);
      daNap.add(ten);
    }
    return ten;
  };
  /** Vẽ một cảnh → file RGB24. Có tầng hoà trộn ⇒ chụp màn (đường app); không ⇒ ghép canvas. */
  const veCanh = async (canh: ReturnType<typeof canhCuaCa>, nen: string, broll: string[], dich: string, epChup = false, epMau = false): Promise<{ soTang: number; loiBroll: number }> => {
    const r = await trang.tinh<{ b64: string; soTang: number; loiBroll: number }>(`window.KHOP.veCanh(${JSON.stringify(canh)}, ${JSON.stringify(nen)}, ${JSON.stringify(broll)}, ${epMau})`);
    if (r.soTang > 0 || epChup) {
      const png = join(sanh, 'chup.png');
      writeFileSync(png, Buffer.from(await trang.chup(await trang.tinh<{ x: number; y: number; w: number; h: number }>('window.KHOP.hopSan()')), 'base64'));
      await ff(SIDECAR, ['-y', '-loglevel', 'error', '-i', png, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', dich]);
    } else {
      writeFileSync(dich, Buffer.from(r.b64, 'base64'));
    }
    return r;
  };

  console.log('\n⑩ NĂM HỌ R10 — vế ẢNH 1280 qua SÂN KHẤU thật (LopXemThuMau · VeCheTuDo · MauBroll · VeMatNaLop · TangHoaTron)');
  const that10 = new Map<string, string>();
  for (const ca of maTranR10.filter((c) => c.kho !== '4k')) {
    const t = await thatCuaCaR10(ca, sanh, { vao: 'nguon444.mp4', broll: 'broll444.mp4', brollNho: 'brollNho444.mp4' });
    if (!t) {
      P(`${ca.ten}: đường xuất dựng được mắt lọc`, false, 'buildExportPlan trả clip KHÔNG add-in — ca không đo được gì');
      continue;
    }
    that10.set(ca.ten, t.ra);
    const canh = canhCuaCa(ca);
    const tenBroll = await Promise.all(canh.broll.map((b) => napBroll(b)));
    const xem = join(sanh, `xem10_${ca.ten}.rgb`);
    const r = await veCanh(canh, 'nguon', tenBroll, xem);
    const [so, hieuUng] = await Promise.all([doKhop(xem, t.ra), doKhop(t.ra, nguonRgb)]);
    const ng = NGUONG_HO[ca.ho];
    bang.push({ ca, so });
    P(`${ca.ten.padEnd(30)} ${vn(so.min)} dB (r ${vn(so.r)} · g ${vn(so.g)} · b ${vn(so.b)}) · SSIM-Y ${vn(so.ssimY, 4)} · bão hoà ${vn(so.baoHoa.min)} · khung ${vn(so.khung.min)}${r.soTang ? ` · ${r.soTang} tầng hoà trộn (ảnh chụp màn)` : ''}`,
      so.min >= ng.db && so.ssimY >= ng.ssim && r.loiBroll === 0,
      `ngưỡng họ ${ca.ho}: ${vn(ng.db, 1)} dB · SSIM ${vn(ng.ssim, 3)}${r.loiBroll ? ` · MauBroll báo ${r.loiBroll} lỗi` : ''}`);
    P(`${ca.ten}: hiệu ứng có thật — file ra khác nguồn ${vn(hieuUng.min)} dB, sâu hơn độ lệch xem thử ≥ ${HIEU_UNG_TOI_THIEU_DB} dB`, hieuUng.min <= so.min - HIEU_UNG_TOI_THIEU_DB);
    if (ca.pha) {
      const xemPha = join(sanh, `xem10pha_${ca.ten}.rgb`);
      await veCanh(canhCuaCa(ca, true), 'nguon', tenBroll, xemPha);
      const soPha = await doKhop(xemPha, t.ra);
      P(`${ca.ten}: đối chứng đỏ «${ca.pha}» ${vn(soPha.min)} dB · SSIM-Y ${vn(soPha.ssimY, 4)} PHẢI dưới ngưỡng`, soPha.min < ng.db || soPha.ssimY < ng.ssim);
    }
  }
  /* Hai cách ĐỌC phải nói cùng một câu: ghép canvas 2D (dùng cho mọi ca Normal, và là cách duy nhất ở WKWebView) ≡ ảnh
     chụp bộ ghép của trình duyệt. Lệch ở đây là cách đọc nói dối, không phải app. */
  const caDoc = maTranR10.find((c) => c.ten === 'br-pip-tren-lop-matna');
  if (caDoc) {
    const canh = canhCuaCa(caDoc);
    const tenBroll = await Promise.all(canh.broll.map((b) => napBroll(b)));
    const a = join(sanh, 'doc_ghep.rgb');
    const b = join(sanh, 'doc_chup.rgb');
    await veCanh(canh, 'nguon', tenBroll, a);
    await veCanh(canh, 'nguon', tenBroll, b, true);
    const so = await doKhop(a, b);
    P(`đối chứng cách đọc: ghép canvas ≡ ảnh chụp bộ ghép (${caDoc.ten}) ${vn(so.khung.min)} dB cả khung ≥ ${vn(NGUONG_HO.lop.db, 1)}`, so.khung.min >= NGUONG_HO.lop.db);
  }

  console.log('\n⑪ TUA LÚC DỪNG — <video> thật (4:2:0, mã khung), tua tới giây đo từ PHÍA TRƯỚC và PHÍA SAU khi đang dừng');
  const caTua = maTranR10.filter((c) => c.tuaDung && c.kho !== '4k');
  let coTua = caTua.length > 0;
  try {
    if (coTua) {
      await trang.tinh(`window.KHOP.napTheVideo('the:clip', ${JSON.stringify(b64File(join(sanh, 'tua.mp4')))})`);
      await trang.tinh(`window.KHOP.napTheVideo('the:broll', ${JSON.stringify(b64File(join(sanh, 'brollTua.mp4')))})`);
      await trang.tinh(`window.KHOP.napTheVideo('the:brollNho', ${JSON.stringify(b64File(join(sanh, 'brollNhoTua.mp4')))})`);
    }
  } catch (e) {
    coTua = false;
    console.log(`⊘ BỎ QUA MỘT PHẦN — Chrome này không giải mã được H.264 trong <video>: ${String((e as Error).message).slice(0, 200)}`);
  }
  const veTua = async (ca: CaKhop, lech: number, huong: 'truoc' | 'sau', dich: string): Promise<{ rvfc: boolean }> => {
    const giay = giayCuaCa(ca) + lech;
    const canh = canhCuaCa(ca, false, giayCuaCa(ca));
    const tu = huong === 'truoc' ? Math.max(0, giay - 0.4) : giay + 0.5;
    const r = await trang.tinh<{ rvfc: boolean }>(`window.KHOP.tuaDung('the:clip', ${giay}, ${tu})`);
    for (const b of canh.broll) await trang.tinh(`window.KHOP.tuaDung('${b.nho ? 'the:brollNho' : 'the:broll'}', ${b.giayNguon + lech}, ${huong === 'truoc' ? Math.max(0, b.giayNguon + lech - 0.4) : b.giayNguon + lech + 0.5})`);
    await veCanh(canh, 'the:clip', canh.broll.map((b) => (b.nho ? 'the:brollNho' : 'the:broll')), dich);
    return r;
  };
  for (const ca of coTua ? caTua : []) {
    const t = await thatCuaCaR10(ca, sanh, { vao: 'tua.mp4', broll: 'brollTua.mp4', brollNho: 'brollNhoTua.mp4', hau: 'v' });
    if (!t) continue;
    const mThat = [DAI_MA.yClip, DAI_MA.yBroll].map((y) => docMaFile(t.ra, y));
    const ngVideo = ca.ho === 'broll' || ca.ho === 'hoaTron' ? Math.min(NGUONG_HO[ca.ho].db, NGUONG_VIDEO_DB) : NGUONG_VIDEO_DB;
    for (const huong of ['truoc', 'sau'] as const) {
      const xem = join(sanh, `tua_${huong}_${ca.ten}.rgb`);
      const r = await veTua(ca, 0, huong, xem);
      const buf = new Uint8Array(readFileSync(xem));
      const mXem = [DAI_MA.yClip, DAI_MA.yBroll].map((y) => docMa(buf, y));
      const docDuoc = mThat.map((m, i) => (m === null ? null : mXem[i] === m));
      const so = await doKhop(xem, t.ra);
      P(`tua ${huong === 'truoc' ? 'TỚI' : 'LÙI'} ${ca.ten.padEnd(24)} mã clip ${mXem[0] ?? '—'}/${mThat[0] ?? '—'} · mã B-roll ${mXem[1] ?? '—'}/${mThat[1] ?? '—'} (xem/file, khung ${Math.round(giayCuaCa(ca) * FPS)}) · ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} · rVFC ${r.rvfc ? 'có' : 'KHÔNG'}`,
        docDuoc.some((x) => x !== null) && docDuoc.every((x) => x !== false) && so.min >= ngVideo,
        `mã phải đọc được ở ≥ 1 dải và trùng file ra; vùng tự nhiên ≥ ${vn(ngVideo, 1)} dB (vế <video>)`);
    }
    const xemLech = join(sanh, `tua_lech_${ca.ten}.rgb`);
    await veTua(ca, 0.2, 'truoc', xemLech);
    const bufLech = new Uint8Array(readFileSync(xemLech));
    const khac = [DAI_MA.yClip, DAI_MA.yBroll].some((y, i) => mThat[i] !== null && docMa(bufLech, y) !== mThat[i]);
    P(`${ca.ten}: đối chứng đỏ — tua LỆCH 0,2 s ⇒ mã khung PHẢI khác file ra`, khac);
  }

  console.log('\n⑫ NGUỒN 4K — khổ xem thử CO 3840×2160 → 1280×720; phán theo SÀN của phép co (luật vế 1080p)');
  const ca4k = maTranR10.filter((c) => c.kho === '4k');
  if (ca4k.length > 0) {
    await trang.tinh(`window.KHOP.napKhung('nguon4k', ${JSON.stringify(b64File(await khungTai(sanh, 'nguon4k.mp4', GIAY_DO, KHO_4K)))}, ${KHO_4K.w}, ${KHO_4K.h})`);
    const thu = `scale=${W}:${H}:flags=bilinear,`;
    /* SÀN của phép co 3:1 — đo TRƯỚC, bất kể bộ lọc ca (`XEMTHU_CHI`): mọi ca 4K phán theo nó. Nền không hiệu ứng: vế file
       ra = khung 4K thu về 1280 bằng swscale (cùng `thu` vế 1080p); vế xem thử = tầng màu RỖNG của `LopXemThuMau` (một vòng
       YCbCr ↔ RGB + phép co của `F_YUV`) — đúng thứ ca «san» của vế chính đo. */
    const raSan = join(sanh, 'r104k_san.rgb');
    await ff(SIDECAR, ['-y', '-loglevel', 'error', '-i', join(sanh, 'nguon4k.mp4'), '-vf', `select='eq(n,${Math.round(GIAY_DO * FPS)})',${thu}format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', raSan]);
    const xemSan = join(sanh, 'xem4k_san.rgb');
    await veCanh({ now: GIAY_DO, thongSo: { mau: null, da: null, lut: null }, clipMatNa: null, broll: [] }, 'nguon4k', [], xemSan, false, true);
    const soSan = await doKhop(xemSan, raSan);
    const san4k = soSan.min;
    P(`4K san (chỉ phép co 3:1) ${vn(soSan.min)} dB · SSIM-Y ${vn(soSan.ssimY, 4)} — sàn của phép co, ≥ ${vn(NGUONG_1080_SAN, 1)} (luật vế 1080p)`, soSan.min >= NGUONG_1080_SAN);
    for (const ca of ca4k) {
      if (ca.ho === 'kho4k' && !ca.clip && !ca.lop) continue; // «4k-san» = sàn, đã đo ở trên
      const t = await thatCuaCaR10(ca, sanh, { vao: 'nguon4k.mp4', kho: KHO_4K, thu, hau: '4k' });
      if (!t) {
        P(`${ca.ten}: đường xuất dựng được mắt lọc`, false);
        continue;
      }
      const xem = join(sanh, `xem4k_${ca.ten}.rgb`);
      await veCanh(canhCuaCa(ca), 'nguon4k', [], xem);
      const so = await doKhop(xem, t.ra);
      bang.push({ ca, so });
      P(`4K ${ca.ten.padEnd(22)} ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} · bão hoà ${vn(so.baoHoa.min)} — ngưỡng sàn − ${vn(NGUONG_1080_DUOI_SAN, 0)} = ${vn(san4k - NGUONG_1080_DUOI_SAN, 1)}`,
        so.min >= san4k - NGUONG_1080_DUOI_SAN);
      if (ca.pha) {
        const xemPha = join(sanh, `xem4kpha_${ca.ten}.rgb`);
        await veCanh(canhCuaCa(ca, true), 'nguon4k', [], xemPha);
        const soPha = await doKhop(xemPha, t.ra);
        P(`${ca.ten}: đối chứng đỏ «${ca.pha}» ${vn(soPha.min)} dB PHẢI dưới ngưỡng ${vn(san4k - NGUONG_1080_DUOI_SAN, 1)}`, soPha.min < san4k - NGUONG_1080_DUOI_SAN);
      }
    }
    /* Tua lúc dừng 4K: `<video>` 4:2:0 3840×2160 thật, mã khung (dải ×3) đọc lại sau phép co. */
    for (const ca of coTua ? ca4k.filter((c) => c.tuaDung) : []) {
      await trang.tinh(`window.KHOP.napTheVideo('the:clip4k', ${JSON.stringify(b64File(join(sanh, 'tua4k.mp4')))})`);
      const t = await thatCuaCaR10(ca, sanh, { vao: 'tua4k.mp4', kho: KHO_4K, thu, hau: '4kv' });
      if (!t) continue;
      const mThat = docMaFile(t.ra, DAI_MA.yClip);
      const r = await trang.tinh<{ rvfc: boolean }>(`window.KHOP.tuaDung('the:clip4k', ${giayCuaCa(ca)}, ${giayCuaCa(ca) - 0.4})`);
      const xem = join(sanh, `tua4k_${ca.ten}.rgb`);
      await veCanh(canhCuaCa(ca), 'the:clip4k', [], xem);
      const mXem = docMa(new Uint8Array(readFileSync(xem)), DAI_MA.yClip);
      const so = await doKhop(xem, t.ra);
      P(`tua TỚI 4K ${ca.ten.padEnd(18)} mã ${mXem ?? '—'}/${mThat ?? '—'} · ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} · rVFC ${r.rvfc ? 'có' : 'KHÔNG'} — ngưỡng sàn 4K − ${vn(NGUONG_1080_DUOI_SAN, 0)}`,
        mThat !== null && mXem === mThat && so.min >= san4k - NGUONG_1080_DUOI_SAN);
    }
  }
  return bang;
}

async function main(): Promise<number> {
  const t0 = Date.now();
  const donDep: Array<() => unknown> = [];
  const sanh = mkdtempSync(join(tmpdir(), 'xemthu-khop-'));
  if (!process.env.XEMTHU_GIU) donDep.push(() => rmSync(sanh, { recursive: true, force: true }));
  else console.log(`  (giữ sân đo: ${sanh})`);
  try {
    setLutRoot(timKhoLut(APP));
    console.log(`check:cut:xemthu:khop — sidecar ${SIDECAR.replace(APP + '/', '')} · thước ${THUOC === 'ffmpeg' ? 'ffmpeg máy dev' : 'sidecar'}${PHA_CA_LUOT ? ' · ⚠️ --phachoi: CẢ LƯỢT bị phá, gate PHẢI đỏ' : ''}`);

    console.log('\n① khung nguồn 1280×720 (chân dung · testsrc2 · 16 mức xám · 8 ô da) → H.264 BT.709 dải hẹp: 4:4:4 không mất (vế ảnh) + 4:2:0 (vế <video>)');
    const chanDungThat = await dungNguon(sanh);
    if (!chanDungThat) console.log(`⊘ BỎ QUA MỘT PHẦN — không có ảnh chân dung (${CHAN_DUNG.replace(KHO + '/', '')}); nửa trái là mảng da tổng hợp`);

    const tatCa = maTranCa();
    const thieuLut = [...new Set(tatCa.flatMap(lutCuaCa))].filter((id) => !existsSync(lutFilePath(id)));
    if (thieuLut.length > 0) console.log(`⊘ BỎ QUA MỘT PHẦN — kho LUT thiếu ${thieuLut.join(', ')}: bỏ các ca dùng chúng`);
    const maTran = tatCa.filter((ca) => !lutCuaCa(ca).some((id) => thieuLut.includes(id)) && (!CHI || CHI.test(ca.ten)));
    if (CHI) console.log(`  (XEMTHU_CHI=${CHI.source}: chỉ ${maTran.length} ca — lượt dò, KHÔNG phải lượt gate)`);

    /* Năm họ R10 đi vế ⑩–⑫ (sân khấu đủ lớp); vế ②/④ cũ chỉ vẽ tầng màu trần nên không nhận chúng. */
    const maTranCu = maTran.filter((ca) => !HO_R10.has(ca.ho));
    const maTranR10 = maTran.filter((ca) => HO_R10.has(ca.ho));
    console.log(`\n② vế FILE RA: ${maTranCu.length} ca qua buildExportPlan → stagePlanLuts/TrangDa → buildCutArgs → sidecar`);
    const that = new Map<string, { ra: string; ra420: string }>();
    for (const ca of maTranCu) {
      if (ca.ho === 'san') {
        that.set(ca.ten, { ra: join(sanh, 'nguon.rgb'), ra420: join(sanh, 'nguon.rgb') });
        continue;
      }
      const t = await thatCuaCa(ca, sanh, 'nguon444.mp4', '');
      P(`${ca.ten}: đường xuất dựng được mắt lọc`, t !== null, 'buildExportPlan trả clip KHÔNG add-in — ca không đo được gì');
      if (t) that.set(ca.ten, t);
    }

    console.log('\n③ vế XEM THỬ: Chrome headless, LopXemThuMau thật');
    const trang = await moTrang(donDep);
    const moi = await trang.tinh<{ webgl2: boolean; renderer: string }>('window.KHOP.moi()');
    if (!moi.webgl2) {
      console.log('⊘ BỎ QUA — Chrome này không mở được WebGL2 (LopXemThuMau.mo trả null)');
      return 0;
    }
    console.log(`  GPU của Chrome: ${moi.renderer}`);
    await trang.tinh(`window.KHOP.napNguon(${JSON.stringify(readFileSync(join(sanh, 'nguon.rgb')).toString('base64'))}, ${W}, ${H})`);
    for (const id of [...new Set(maTran.flatMap(lutCuaCa))]) {
      const co = await trang.tinh<number | null>(`window.KHOP.napCube(${JSON.stringify(id)}, ${JSON.stringify(readFileSync(lutFilePath(id), 'utf8'))})`);
      P(`docCube của app đọc được ${id} (${co ?? '—'}³)`, co !== null);
    }
    const ve = async (ts: ThongSoXemThu, phachoi: boolean, dich: string): Promise<Buffer> => {
      const b = Buffer.from(await trang.tinh<string>(`window.KHOP.ve(${JSON.stringify(ts)}, ${phachoi})`), 'base64');
      writeFileSync(dich, b);
      return b;
    };

    console.log('\n④ SO KHỚP — vùng TỰ NHIÊN: PSNR kênh tệ nhất (r·g·b) + SSIM-Y · vùng BÃO HOÀ (testsrc2) · cả khung · «4:2:0» = file sau yuv420p · «hiệu ứng» = file ra so NGUỒN');
    const bang: DongKq[] = [];
    for (const ca of maTranCu) {
      const t = that.get(ca.ten);
      if (!t) continue;
      const xem = join(sanh, `xem_${ca.ten}.rgb`);
      await ve(thongSoCuaCa(ca), PHA_CA_LUOT, xem);
      if (ca.ho === 'hieuungTk') {
        /* KHỚP THỐNG KÊ (hạt phim): hạt của `noise` không chép được tới từng hạt — so ĐỘ LỆCH CHUẨN của hạt. */
        const nguonRgb = join(sanh, 'nguon.rgb');
        const [rmsFile, rmsXem] = await Promise.all([rmsVung(t.ra, nguonRgb), rmsVung(xem, nguonRgb)]);
        const ts = thongSoCuaCa(ca);
        const pha = { ...ts, hieuUng: (ts.hieuUng ?? []).map((h) => ({ ...h, p: Object.fromEntries(Object.entries(h.p).map(([k, v]) => [k, Math.round(v * NGUONG_THONG_KE.phaHeSo)])) })) };
        const xemPha = join(sanh, `xempha_${ca.ten}.rgb`);
        await ve(pha, PHA_CA_LUOT, xemPha);
        const rmsPha = await rmsVung(xemPha, nguonRgb);
        const lech = rmsXem / rmsFile - 1;
        P(`${ca.ten.padEnd(22)} hạt RMS xem thử ${vn(rmsXem, 3)} ↔ file ra ${vn(rmsFile, 3)} mức (lệch ${vn(lech * 100, 1)} %, ngưỡng ±${vn(NGUONG_THONG_KE.lech * 100, 0)} %) — khớp THỐNG KÊ, không khớp từng hạt`,
          Math.abs(lech) <= NGUONG_THONG_KE.lech && rmsFile >= NGUONG_THONG_KE.coThat);
        P(`${ca.ten}: đối chứng dương — xem thử lượng ×${vn(NGUONG_THONG_KE.phaHeSo, 1)} cho ${vn(rmsPha, 3)} mức, PHẢI trượt ngoài ±${vn(NGUONG_THONG_KE.lech * 100, 0)} %`,
          Math.abs(rmsPha / rmsFile - 1) > NGUONG_THONG_KE.lech);
        continue;
      }
      const [so, so420, hieuUng] = await Promise.all([doKhop(xem, t.ra), doKhop(xem, t.ra420), doKhop(t.ra, join(sanh, 'nguon.rgb'))]);
      const mt = MIEN_TRU_CA[ca.ten];
      const nguong = mt ? { db: mt.db, ssim: mt.ssim ?? NGUONG_HO[ca.ho].ssim } : NGUONG_HO[ca.ho];
      bang.push({ ca, so, so420, hieuUng, nguong });
      P(
        `${ca.ten.padEnd(22)} ${vn(so.min)} dB (r ${vn(so.r)} · g ${vn(so.g)} · b ${vn(so.b)}) · SSIM-Y ${vn(so.ssimY, 4)} · bão hoà ${vn(so.baoHoa.min)} · khung ${vn(so.khung.min)} · 4:2:0 ${vn(so420.min)} · hiệu ứng ${vn(hieuUng.min)}`,
        so.min >= nguong.db && so.ssimY >= nguong.ssim && so.baoHoa.min >= NGUONG_BAO_HOA,
        `ngưỡng ${vn(nguong.db, 1)} dB · SSIM ${vn(nguong.ssim, 3)} · bão hoà ${vn(NGUONG_BAO_HOA, 1)}${mt ? ` (miễn trừ có tên: ${mt.lyDo})` : ''}`,
      );
      if (ca.ho !== 'san') {
        P(`${ca.ten}: hiệu ứng có thật — file ra khác nguồn ${vn(hieuUng.min)} dB, sâu hơn độ lệch xem thử ≥ ${HIEU_UNG_TOI_THIEU_DB} dB`,
          hieuUng.min <= so.min - HIEU_UNG_TOI_THIEU_DB);
      }
    }

    console.log('\n⑤ TẤT ĐỊNH — vẽ lại ba ca, trùng từng byte');
    for (const ten of ['da-ba-num', 'lut-seoul', 'ghep-da+mau+lut']) {
      const ca = maTran.find((c) => c.ten === ten);
      if (!ca) continue;
      const a = await ve(thongSoCuaCa(ca), PHA_CA_LUOT, join(sanh, 'lai_a.rgb'));
      const b = await ve(thongSoCuaCa(ca), PHA_CA_LUOT, join(sanh, 'lai_b.rgb'));
      P(`${ten}: hai lượt vẽ trùng ${a.length} byte`, a.equals(b) && a.length === W * H * 3);
    }

    console.log('\n⑥ ĐỐI CHỨNG DƯƠNG — đảo LUT ↔ màu (hai LopXemThuMau thật nối nhau) PHẢI tụt dưới ngưỡng');
    const doiChung = bang.filter((d) => d.ca.doiChung);
    if (!CHI) P(`có ca đối chứng để phá (${doiChung.length})`, doiChung.length >= 2);
    for (const d of doiChung) {
      const xem = join(sanh, `pha_${d.ca.ten}.rgb`);
      await ve(thongSoCuaCa(d.ca), true, xem);
      const so = await doKhop(xem, that.get(d.ca.ten)!.ra);
      P(`${d.ca.ten}: bản phá ${vn(so.min)} dB < ngưỡng ${vn(d.nguong.db, 1)} (bản đúng ${vn(d.so.min)}) · bão hoà ${vn(so.baoHoa.min)}`, so.min < d.nguong.db);
    }

    console.log('\n⑦ <video> — Chrome tự giải mã cùng file (sàn giải mã, không phải lỗi shader)');
    let coVideo = true;
    try {
      const v = await trang.tinh<{ w: number; h: number; dai: number }>(`window.KHOP.napVideo(${JSON.stringify(readFileSync(join(sanh, 'nguon.mp4')).toString('base64'))})`);
      P(`Chrome giải mã được nguồn H.264 (${v.w}×${v.h}, ${vn(v.dai)} s)`, v.w === W && v.h === H);
    } catch (e) {
      coVideo = false;
      console.log(`⊘ BỎ QUA MỘT PHẦN — Chrome này không giải mã được H.264 trong <video>: ${String((e as Error).message).slice(0, 200)}`);
    }
    if (coVideo) {
      for (const ten of ['san', 'lut-seoul', 'da-min100', 'mau-nhietMau+100', 'ghep-da+mau+lut']) {
        const ca = maTran.find((c) => c.ten === ten);
        if (!ca) continue;
        const r = await trang.tinh<{ b64: string; rvfc: boolean; mediaTime: number | null }>(`window.KHOP.veVideo(${JSON.stringify(thongSoCuaCa(ca))}, ${GIAY_DO})`);
        const xem = join(sanh, `video_${ten}.rgb`);
        writeFileSync(xem, Buffer.from(r.b64, 'base64'));
        const t420 = ca.ho === 'san' ? { ra: join(sanh, 'nguon420.rgb') } : await thatCuaCa(ca, sanh, 'nguon.mp4', 'v');
        const so = await doKhop(xem, t420!.ra);
        P(`<video> ${ten.padEnd(18)} ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} · bão hoà ${vn(so.baoHoa.min)} · rVFC ${r.rvfc ? `có (mediaTime ${vn(r.mediaTime ?? Number.NaN, 3)})` : 'KHÔNG — rơi về seeked'}`, so.min >= NGUONG_VIDEO_DB, `sàn giải mã ${vn(NGUONG_VIDEO_DB, 1)} dB`);
      }
    }

    console.log('\n⑧ CÔNG MỘT LƯỢT VẼ (ms, 1280×720, 60 lượt + ép GPU) — số đo, không phán');
    /* + mọi ca hiệu ứng mới (HM-KT-07): công của khe hiệu ứng = ca `hu-…+mau+lut` trừ `ghep`-kiểu màu+LUT. */
    for (const ten of ['mau-phoiSang+50', 'mau-tuongPhan+50', 'lut-seoul', 'da-ba-num', 'ghep-da+mau+lut', 'lop-mau-50', ...maTran.filter((c) => c.ho === 'hieuung' || c.ho === 'hieuungTk' || c.ten.startsWith('lop-hu-')).map((c) => c.ten)]) {
      const ca = maTran.find((c) => c.ten === ten);
      if (!ca) continue;
      const ms = await trang.tinh<number>(`window.KHOP.doCong(${JSON.stringify(thongSoCuaCa(ca))}, 60)`);
      console.log(`    ${ten.padEnd(20)} ${vn(ms, 2)} ms`);
    }

    console.log('\n⑨ NGUỒN 1080p — đường hằng ngày: khổ xem thử CO về 1280×720 (R hộp mịn lẻ, σ co, lấy mẫu song tuyến)');
    /* Cùng khung, phóng lên 1920×1080 rồi nén 4:4:4 không mất. Vế file ra dựng ở 1080p (probe 1080 ⇒ k của
       mịn da = 0,5625, khác vế chính) rồi THU về 1280×720 để so; lớp xem thử tự co khi `ve()` (khổ > 1280).
       Hai phép co khác nhau (swscale vs lấy mẫu song tuyến của `F_YUV`) nên ca «sàn» ở đây là sàn của CHÍNH
       phép co — in ra, và ngưỡng mỗi ca tính TỪ sàn ấy (`NGUONG_1080_DUOI_SAN`), không từ số tuyệt đối. */
    await ff(SIDECAR, ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', '30', '-i', join(sanh, 'khung.png'), '-t', String(DAI_CLIP),
      '-vf', 'scale=1920:1080:flags=lanczos,scale=out_color_matrix=bt709:out_range=tv,format=yuv444p', '-c:v', 'libx264', '-preset', 'medium',
      '-qp', '0', '-g', '30', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', join(sanh, 'nguon1080.mp4')]);
    await ff(SIDECAR, ['-y', '-loglevel', 'error', '-ss', String(GIAY_DO), '-i', join(sanh, 'nguon1080.mp4'), '-frames:v', '1', '-vf', 'format=rgb24', '-f', 'rawvideo', join(sanh, 'nguon1080.rgb')]);
    await trang.tinh(`window.KHOP.napNguon(${JSON.stringify(readFileSync(join(sanh, 'nguon1080.rgb')).toString('base64'))}, 1920, 1080)`);
    const thu = 'scale=1280:720:flags=bilinear,';
    let san1080 = Number.NaN;
    /* + tối góc / quầng / halation (HM-FC-12): ở 1080p file ra dựng mặt nạ và nhánh quầng trên LƯỚI 1/2 rồi phóng
       (`heSoLuoiMatNa`), xem thử làm đủ khổ xem — các ca này canh phép co-phóng ấy trên đường hằng ngày. */
    for (const ten of ['san', 'mau-phoiSang+50', 'mau-nhietMau+50', 'lut-seoul', 'da-min100', 'da-ba-num', 'lop-mau-50', 'ghep-da+mau+lut', 'hu-toiGoc-min', 'hu-toiGoc+mau+lut', 'hu-quangSang-max', 'hu-halation-max']) {
      const ca = maTran.find((c) => c.ten === ten);
      if (!ca) continue;
      const t = ca.ho === 'san'
        ? await (async () => {
          const ra = join(sanh, 'that1080_san.rgb');
          await ff(SIDECAR, ['-y', '-loglevel', 'error', '-ss', String(GIAY_DO), '-i', join(sanh, 'nguon1080.mp4'), '-frames:v', '1', '-vf', `${thu}format=rgb24`, '-f', 'rawvideo', ra]);
          return { ra };
        })()
        : await thatCuaCa(ca, sanh, 'nguon1080.mp4', '1080', { kho: { w: 1920, h: 1080 }, thu });
      const xem = join(sanh, `xem1080_${ten}.rgb`);
      await ve(thongSoCuaCa(ca), PHA_CA_LUOT, xem);
      const so = await doKhop(xem, t!.ra);
      if (ca.ho === 'san') {
        san1080 = so.min;
        P(`1080p san (chỉ phép co) ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} — sàn của phép co, ≥ ${vn(NGUONG_1080_SAN, 1)}`, so.min >= NGUONG_1080_SAN);
      } else {
        P(`1080p ${ten.padEnd(18)} ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} · bão hoà ${vn(so.baoHoa.min)} — ngưỡng sàn − ${vn(NGUONG_1080_DUOI_SAN, 0)} = ${vn(san1080 - NGUONG_1080_DUOI_SAN, 1)}`,
          so.min >= san1080 - NGUONG_1080_DUOI_SAN);
      }
    }

    const bangR10 = maTranR10.length > 0 ? await veNamHo(trang, sanh, maTranR10) : [];

    /* Tóm tắt theo họ — «dB tối thiểu mỗi họ» (đặc tả HM-FC-02). */
    console.log('\n  dB tối thiểu mỗi họ (vùng tự nhiên, kênh tệ nhất · SSIM-Y tối thiểu · bão hoà tối thiểu):');
    for (const ho of Object.keys(NGUONG_HO) as HoCa[]) {
      const dong: Array<{ ca: CaKhop; so: SoKhop }> = [...bang, ...bangR10].filter((d) => d.ca.ho === ho);
      if (dong.length === 0) continue;
      const mn = dong.reduce((a, d) => (d.so.min < a.so.min ? d : a));
      console.log(`    ${ho.padEnd(5)} ${String(dong.length).padStart(2)} ca · ${vn(mn.so.min)} dB (${mn.ca.ten}) · SSIM-Y ${vn(Math.min(...dong.map((d) => d.so.ssimY)), 4)} · bão hoà ${vn(Math.min(...dong.map((d) => d.so.baoHoa.min)))}`);
    }
    if (CHI) P('lượt dò XEMTHU_CHI không phải lượt gate — bỏ biến ấy để chạy đủ ma trận', false);
    console.log(`\ncheck:cut:xemthu:khop — ${bang.length + bangR10.length} ca · ${soPhep} phép · ${soDo} ✗ · ${vn((Date.now() - t0) / 1000, 1)} s`);
    return soDo;
  } finally {
    for (const f of donDep.reverse()) {
      try {
        await f();
      } catch {
        /* dọn thì không được phép ném */
      }
    }
  }
}

main().then(
  (n) => process.exit(n > 0 ? 1 : 0),
  (e) => {
    console.error(`\n✗ ${(e as Error).stack ?? e}`);
    process.exit(2);
  },
);
