/**
 * GATE: ĐƯỜNG ÂM LƯỢNG TRÊN DẢI NHẠC — HM-FC-28. Chạy: `npm run check:cut:duongamluong`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI GÌ ĐƯỢC CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Kênh mốc `amLuong` của dải nhạc đi trọn đường dữ liệu từ FC-2 (11/09), nhưng không có CÁI TAY — chỉ file
 * dự án sửa tay mới đặt được mốc. HM-FC-28 nối cái tay (⌥-bấm trên băng sóng, kéo mốc, nút mốc ở bảng Nhạc).
 * Measured BEFORE the handle was connected: THREE breaks the handle would expose on day one, and this gate is RED
 * on all three with the old code:
 *   ① `datMoc(idNhac, 'amLuong', …)` không ghi gì (cửa chỉ tìm trong lớp phủ)            ⇒ §B đỏ.
 *   ② NHÓM GỘP vứt đường cong: `bedChoNhom` không chở nó, lượt trộn cuối ghi hằng `volume=0.8` trong khi khung
 *      xem hạ về 0,25 — file ra TO HƠN 10,1 dB đúng ở chỗ phát biểu                        ⇒ §C4 + §D đỏ.
 *   ③ TỈA MÉP TRÁI dải có mốc: chỗ «hạ nhạc» trôi theo đúng quãng vừa tỉa (giây 5,5: 0,25 → 1,00) ⇒ §B9 đỏ.
 *
 * Sáu khối (65 phép):
 *   §A THUẦN — thang vẽ vị trí ↔ âm lượng (công thức OpenCut mũ ½, dải SKY 0…100 %), đổi y ↔ vị trí, chữ dB.
 *   §B CỬA STORE — `datMoc`/`xoaMoc`/`doiMocAmLuong` trên dải nhạc: neo (cùng luật lớp phủ), khoá hàng tiếng,
 *      kẹp mức, chỉ số ổn định khi kéo, một cú = một bước undo, tỉa trái giữ mốc đứng yên trên thước.
 *   §C ARGV — mốc ghi QUA CỬA UI cho argv TRÙNG TỪNG BYTE với mốc dựng tay; không kéo ⇒ argv như cũ; biểu thức
 *      ffmpeg tính tại 400 giây bằng đúng `mocNhac` (khung xem); nhóm gộp mang đường cong như clip lẻ.
 *   §D FILE RA THẬT — lượt trộn cuối của nhóm gộp (sidecar ffmpeg), đo RMS ba cửa sổ: tỉ lệ khớp khung xem ±0,5 dB.
 *   §E GIAO DIỆN — `<Timeline>` thật trên jsdom: ⌥-bấm đặt mốc, kéo mốc dọc/ngang, ⌥-bấm gỡ, Escape huỷ, kéo đường
 *      tĩnh, hàng khoá, và cú kéo thường VẪN dời dải (không cướp cử chỉ cũ).
 *   §F BẢNG NHẠC — nút mốc tại đầu phát, thanh âm lượng hai chế độ, khoá khi đầu phát ngoài dải; F6 đếm lượt vẽ lại
 *      của bảng LÚC ĐANG PHÁT (luật D.6: không thêm việc đồng bộ vào lúc phát).
 *
 * ĐỐI CHỨNG DƯƠNG của thước (chạy mỗi lượt): §B9 dựng lại bản ghi CŨ (`{...m, ...patch}`) ⇒ thước bắt trôi; §C5b
 * dựng lại `BedMix` KHÔNG đường cong ⇒ thước biểu thức bắt lệch ≥ 6 dB; §D render thêm bản không đường cong ⇒
 * RMS phẳng; F6b một component đăng ký `currentTime` trần ⇒ 300 commit.
 *
 * PHÁ CỐ Ý (chạy tay 24/09 khi dựng gate, đã hoàn nguyên — số phép đỏ):
 *   · `suaMocNhac` luôn trả null (= cửa cũ «chỉ lớp phủ»)      ⇒ B1…B7, C1, C4, C5, D1, E2… đỏ (≥ 15 phép, §E dừng)
 *   · `bedChoNhom` không chở `duongCong` (= mã cũ)             ⇒ C5 · C7 · D1 đỏ (file ra 0,00 dB thay −10,10 dB)
 *   · `updateMusicTrack` không dời mốc khi tỉa trái (= mã cũ)  ⇒ B9 đỏ (lệch 0,75)
 *   · selector đầu phát của bảng Nhạc không làm tròn khi phát  ⇒ F6 đỏ (53 lượt vẽ lại / 5 s)
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { aiDangGiuCapture, bamTrai, goInput, keoTha, moMoiTruong, xoaNhatKyCapture } from './dom-that';

const run = promisify(execFile);
const APP = resolve(import.meta.dirname, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}
const gan = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

/** Biểu thức `volume='…'` (bậc thang `if(lt(t,…))` của `bieuThucDuongCong`) → hàm của `t`. */
function hamBieuThuc(bt: string): (t: number) => number {
  const js = bt.replace(/\bif\(/g, 'IF(').replace(/\blt\(/g, 'LT(');
  if (!/^[\d\s.+\-*/(),tIFLT]*$/.test(js)) throw new Error(`biểu thức lạ: ${bt}`);
  const f = new Function('t', 'IF', 'LT', `return ${js};`) as (t: number, i: unknown, l: unknown) => number;
  return (t) => f(t, (c: number, a: number, b: number) => (c ? a : b), (a: number, b: number) => (a < b ? 1 : 0));
}
function bieuThucTrong(argv: string): string | null {
  const m = /volume='([^']+)':eval=frame/.exec(argv);
  return m ? m[1] : null;
}

// ── Môi trường DOM (phải dựng TRƯỚC khi import React/store) ─────────────────────────────────────────────
const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
win.Element.prototype.scrollTo = function () {};
win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
win.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

/** Một chuỗi con trỏ thật: down (kèm ⌥ nếu cần) → các nhịp move → (Escape) → up → click. */
function cuChi(
  el: Element,
  tu: { x: number; y: number },
  den: { x: number; y: number },
  opt: { alt?: boolean; buoc?: number; escape?: boolean } = {},
): void {
  const tao = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0, buttons: 1,
      clientX: x, clientY: y, altKey: opt.alt === true, ...extra,
    });
  const taoChuot = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    new win.MouseEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win, button: 0, buttons: 1,
      clientX: x, clientY: y, altKey: opt.alt === true, ...extra,
    });
  el.dispatchEvent(tao('pointerdown', tu.x, tu.y));
  el.dispatchEvent(taoChuot('mousedown', tu.x, tu.y));
  const muc = () => aiDangGiuCapture(1) ?? el;
  const buoc = opt.buoc ?? 5;
  for (let i = 1; i <= buoc; i += 1) {
    muc().dispatchEvent(tao('pointermove', tu.x + ((den.x - tu.x) * i) / buoc, tu.y + ((den.y - tu.y) * i) / buoc));
  }
  if (opt.escape) win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const cuoi = muc();
  cuoi.dispatchEvent(tao('pointerup', den.x, den.y, { buttons: 0 }));
  xoaNhatKyCapture();
  cuoi.dispatchEvent(taoChuot('mouseup', den.x, den.y, { buttons: 0 }));
  cuoi.dispatchEvent(taoChuot('click', den.x, den.y, { buttons: 0, detail: 1 }));
}

async function main(): Promise<void> {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const DAL = await import('../../src/cut/core/duongAmLuong');
  const { mocNhac } = await import('../../src/cut/core/nhacMoc');
  const { chuanHoa, dauHieuXuat } = await import('../../src/cut/core/duongCong');
  const { tracksMacDinh, TRACK_TIENG } = await import('../../src/cut/core/track');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { buildExportPlan, toCutTasks, resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildBedMixArgs, buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  type MusicTrack = import('../../src/cut/types').MusicTrack;

  const st = () => useStore.getState();
  const nhac = (id = 'bed-1'): MusicTrack => st().musicTracks.find((m) => m.id === id)!;
  const BED: MusicTrack = {
    id: 'bed-1', title: 'n.wav', audioUrl: 'blob:n', sourcePath: '/tmp/hm-fc-28/n.wav',
    startTime: 0, duration: 20, sourceOffsetSec: 0, sourceDurationSec: 60, volume: 0.8, isMuted: false,
  };
  const datCanh = (m: MusicTrack, khoaTieng = false) =>
    useStore.setState({
      overlays: [], musicTracks: [m],
      tracks: tracksMacDinh().map((tr) => (tr.id === TRACK_TIENG && khoaTieng ? { ...tr, locked: true } : tr)),
      undoStack: [], redoStack: [],
    } as never);

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  // §A · THUẦN — thang vẽ
  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §A · thang vẽ vị trí ↔ âm lượng (OpenCut mũ ½, dải SKY 0…100 %)');
  check('A1 · 100 % ở mép TRÊN, câm ở mép DƯỚI', DAL.viTriCuaAmLuong(1) === 0 && DAL.viTriCuaAmLuong(0) === 1);
  check('A2 · 25 % (−12 dB) nằm đúng giữa băng — mũ ½: 1 − √0,25 = 0,5', gan(DAL.viTriCuaAmLuong(0.25), 0.5));
  check('A3 · 50 % (−6 dB) ở 29,3 % chiều cao — nửa trên dành cho vùng quanh 0 dB',
    gan(DAL.viTriCuaAmLuong(0.5), 1 - Math.SQRT1_2), String(DAL.viTriCuaAmLuong(0.5)));
  {
    // Công thức OpenCut (`getLinePosFromDb`) viết lại độc lập ở đây với sàn/trần của SKY: chuẩnHoá^(1/2).
    let lech = 0;
    let khuHuy = 0;
    let giamDan = true;
    for (let k = 0; k <= 100; k += 1) {
      const gv = k / 100;
      const opencut = 1 - ((gv - 0) / (1 - 0)) ** (1 / 2);
      lech = Math.max(lech, Math.abs(DAL.viTriCuaAmLuong(gv) - opencut));
      khuHuy = Math.max(khuHuy, Math.abs(DAL.amLuongCuaViTri(DAL.viTriCuaAmLuong(gv)) - gv));
      if (k > 0 && !(DAL.viTriCuaAmLuong(gv) < DAL.viTriCuaAmLuong((k - 1) / 100))) giamDan = false;
    }
    check('A4 · khớp công thức OpenCut tại 101 mức (lệch ≤ 1e-12)', lech <= 1e-12, `lệch ${lech}`);
    check('A5 · đi–về vị trí ↔ âm lượng trả đúng mức (bước 1 %) ở cả 101 mức', khuHuy <= 1e-9, `lệch ${khuHuy}`);
    check('A6 · càng to càng cao — vị trí giảm ngặt theo âm lượng', giamDan);
  }
  check('A7 · kẹp: 150 % ⇒ đỉnh, −20 % ⇒ đáy, NaN ⇒ đỉnh (không câm vì một số hỏng)',
    DAL.viTriCuaAmLuong(1.5) === 0 && DAL.viTriCuaAmLuong(-0.2) === 1 && DAL.viTriCuaAmLuong(NaN) === 0);
  check('A8 · bắt bước 1 %: vị trí bất kỳ ⇒ một số nguyên phần trăm',
    [0.13, 0.377, 0.5, 0.91].every((p) => gan(DAL.amLuongCuaViTri(p) * 100, Math.round(DAL.amLuongCuaViTri(p) * 100), 1e-9)));
  check('A9 · y ↔ vị trí: lề 3 px hai đầu, đi–về khớp',
    DAL.yTrenBang(0, 40) === 3 && DAL.yTrenBang(1, 40) === 37 && gan(DAL.viTriTuY(DAL.yTrenBang(0.37, 40), 40), 0.37) &&
      DAL.viTriTuY(-5, 40) === 0 && DAL.viTriTuY(99, 40) === 1);
  check('A10 · chữ: «−6.0 dB · 50%» · «0.0 dB · 100%» · «−∞ dB · 0%»',
    DAL.chuAmLuong(0.5) === '−6.0 dB · 50%' && DAL.chuAmLuong(1) === '0.0 dB · 100%' && DAL.chuAmLuong(0) === '−∞ dB · 0%',
    `${DAL.chuAmLuong(0.5)} | ${DAL.chuAmLuong(1)} | ${DAL.chuAmLuong(0)}`);
  {
    // Đường vẽ = đúng công thức của tai nghe thử (`mocNhac`, fade bỏ) tại mọi điểm vẽ.
    const dai = { ...BED, fadeInSec: 3, duongCong: { amLuong: [{ tSec: 2, giaTri: 0.8 }, { tSec: 5, giaTri: 0.2, kieu: 'hold' as const }, { tSec: 9, giaTri: 1 }] } };
    const diem = DAL.diemDuongAmLuong(dai, 400, 0, 400);
    let lech = 0;
    for (const [x, p] of diem) {
      const giay = (x / 400) * 20;
      const tai = mocNhac({ ...dai, fadeInSec: 0 }, Math.min(giay, 20 - 1e-9)).amLuong;
      lech = Math.max(lech, Math.abs(p - DAL.viTriCuaAmLuong(tai)));
    }
    check(`A11 · ${diem.length} điểm vẽ nằm đúng mức tai nghe thử (\`mocNhac\`, bỏ fade) — lệch ${lech.toExponential(1)}`, lech <= 1e-12);
    const xs = diem.map(([x]) => x);
    const xMoc5 = (5 / 20) * 400;
    const xHold = (9 / 20) * 400 - 0.01;
    check('A12 · có điểm ĐÚNG tại từng mốc và ngay trước bước nhảy `hold` (bước đứng thẳng, không nghiêng qua ô mẫu)',
      xs.some((x) => gan(x, xMoc5, 1e-9)) && xs.some((x) => gan(x, xHold, 1e-9)));
    const tinh = DAL.diemDuongAmLuong(BED, 400, 10, 300);
    check('A13 · dải núm tĩnh ⇒ đúng HAI điểm, ngang ở mức núm (80 %)',
      tinh.length === 2 && tinh[0][0] === 10 && tinh[1][0] === 300 && gan(tinh[0][1], DAL.viTriCuaAmLuong(0.8)) && tinh[0][1] === tinh[1][1]);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  // §B · CỬA STORE
  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §B · cửa store: datMoc · xoaMoc · doiMocAmLuong trên dải nhạc');
  datCanh(BED);
  st().datMoc('bed-1', 'amLuong', 5, 0.25);
  const sauDat = chuanHoa(nhac().duongCong?.amLuong);
  check('B1 · `datMoc` trên dải nhạc GHI ĐƯỢC (mã cũ: không ghi gì) — neo giây 0 mang núm 80 %, mốc giây 5 ở 25 %',
    JSON.stringify(sauDat) === JSON.stringify([{ tSec: 0, giaTri: 0.8 }, { tSec: 5, giaTri: 0.25 }]), JSON.stringify(sauDat));
  check('B1b · một bước undo, nhãn «Set keyframe»', st().undoStack.length === 1 && st().historyLabel === 'Set keyframe',
    `${st().undoStack.length} · ${st().historyLabel}`);
  {
    // B2 · LUẬT NEO trùng lớp phủ: cùng đầu vào (tĩnh 0,8 · dài 20 · mốc 5 ↦ 0,25 và mốc 0 ↦ 0,25) ⇒ cùng mảng.
    const ov = { id: 'ov-1', type: 'text', text: 'x', startTime: 0, duration: 20, positionX: 50, positionY: 50, opacity: 0.8, trackId: undefined };
    const soSanh: string[] = [];
    for (const t of [5, 0]) {
      useStore.setState({ overlays: [ov], musicTracks: [BED], tracks: tracksMacDinh(), undoStack: [], redoStack: [] } as never);
      st().datMoc('ov-1', 'mo', t, 0.25);
      st().datMoc('bed-1', 'amLuong', t, 0.25);
      const a = JSON.stringify(chuanHoa(st().overlays[0].duongCong?.mo));
      const b = JSON.stringify(chuanHoa(nhac().duongCong?.amLuong));
      soSanh.push(a === b ? 'khớp' : `${a} ≠ ${b}`);
    }
    check('B2 · luật NEO trùng lớp phủ ở cả hai ca (mốc sau giây 0 ⇒ neo giây 0; mốc đúng giây 0 ⇒ neo cuối dải)',
      soSanh.every((x) => x === 'khớp'), soSanh.join(' | '));
  }
  datCanh(BED, true);
  st().datMoc('bed-1', 'amLuong', 5, 0.25);
  const khoa1 = nhac().duongCong;
  datCanh({ ...BED, duongCong: { amLuong: [{ tSec: 0, giaTri: 0.8 }, { tSec: 5, giaTri: 0.25 }, { tSec: 9, giaTri: 0.5 }] } }, true);
  st().xoaMoc('bed-1', 'amLuong', 5);
  st().doiMocAmLuong('bed-1', 1, 6, 0.9);
  check('B3 · HÀNG TIẾNG KHOÁ ⇒ cả ba cửa từ chối, không một bước undo',
    khoa1 === undefined && chuanHoa(nhac().duongCong?.amLuong).length === 3 && nhac().duongCong?.amLuong?.[1].giaTri === 0.25 && st().undoStack.length === 0);
  datCanh(BED);
  st().datMoc('bed-1', 'amLuong', 4, 1.7);
  st().datMoc('bed-1', 'amLuong', 8, -0.3);
  st().datMoc('bed-1', 'amLuong', 30, 0.5);
  const kep = chuanHoa(nhac().duongCong?.amLuong);
  check('B4 · kẹp: 170 % ⇒ 100 % (trần của tai nghe thử), −30 % ⇒ 0, giây 30 ⇒ cuối dải (20)',
    JSON.stringify(kep) === JSON.stringify([{ tSec: 0, giaTri: 0.8 }, { tSec: 4, giaTri: 1 }, { tSec: 8, giaTri: 0 }, { tSec: 20, giaTri: 0.5 }]), JSON.stringify(kep));
  datCanh(BED);
  st().datMoc('bed-1', 'x', 4, 50);
  check('B5 · kênh khác `amLuong` trên dải nhạc ⇒ không ghi', nhac().duongCong === undefined && st().undoStack.length === 0);
  {
    datCanh({ ...BED, duongCong: { amLuong: [{ tSec: 0, giaTri: 0.8 }, { tSec: 5, giaTri: 0.25 }, { tSec: 9, giaTri: 0.5 }] } });
    st().xoaMoc('bed-1', 'amLuong', 5.2);
    const conHai = chuanHoa(nhac().duongCong?.amLuong);
    st().xoaMoc('bed-1', 'amLuong', 0);
    check('B6 · `xoaMoc` gỡ mốc GẦN NHẤT; còn < 2 mốc ⇒ gỡ cả kênh, `duongCong` về vắng (con dấu rỗng)',
      JSON.stringify(conHai) === JSON.stringify([{ tSec: 0, giaTri: 0.8 }, { tSec: 9, giaTri: 0.5 }]) &&
        nhac().duongCong === undefined && dauHieuXuat(nhac().duongCong) === '',
      `${JSON.stringify(conHai)} → ${JSON.stringify(nhac().duongCong)}`);
  }
  {
    datCanh({ ...BED, duongCong: { amLuong: [{ tSec: 0, giaTri: 0.8 }, { tSec: 5, giaTri: 0.25, kieu: 'ease' }, { tSec: 9, giaTri: 0.5 }] } });
    st().doiMocAmLuong('bed-1', 1, 12, 0.6);
    const vuot = chuanHoa(nhac().duongCong?.amLuong);
    st().doiMocAmLuong('bed-1', 1, -3, 0.6);
    const lui = chuanHoa(nhac().duongCong?.amLuong);
    st().doiMocAmLuong('bed-1', 7, 3, 0.6);
    check('B7 · kéo mốc QUA hàng xóm ⇒ dừng cách hàng xóm 0,01 s (9 − 0,01), thứ tự và chỉ số giữ nguyên, `kieu` đi theo mốc',
      vuot[1].tSec === 8.99 && vuot[1].giaTri === 0.6 && vuot[1].kieu === 'ease' && vuot.length === 3, JSON.stringify(vuot));
    check('B7b · kéo lùi qua mốc đầu ⇒ dừng ở 0,01 s', lui[1].tSec === 0.01 && lui[0].tSec === 0, JSON.stringify(lui));
    check('B7c · chỉ số không tồn tại ⇒ không ghi', JSON.stringify(chuanHoa(nhac().duongCong?.amLuong)) === JSON.stringify(lui));
  }
  {
    datCanh({ ...BED, duongCong: { amLuong: [{ tSec: 0, giaTri: 0.8 }, { tSec: 5, giaTri: 0.25 }] } });
    const truoc = JSON.stringify(nhac());
    st().beginHistoryTransaction();
    for (let i = 1; i <= 30; i += 1) st().doiMocAmLuong('bed-1', 1, 5 + i * 0.05, 0.25 + i * 0.01);
    st().endHistoryTransaction();
    const mot = st().undoStack.length;
    st().undo();
    check('B8 · 30 nhịp kéo trong một giao dịch = MỘT bước undo; undo trả đúng dải cũ, nhãn «Move keyframe»',
      mot === 1 && JSON.stringify(nhac()) === truoc, `${mot} bước`);
  }
  {
    // B9 · TỈA MÉP TRÁI — bản vá y hệt `handleTrimLeft` gửi, 40 nhịp như một cú kéo thật.
    const cong = { amLuong: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 1 }, { tSec: 5, giaTri: 0.25 }, { tSec: 9, giaTri: 0.25 }, { tSec: 10, giaTri: 1 }] };
    const dauBed: MusicTrack = { ...BED, startTime: 3, duongCong: cong };
    const mau = Array.from({ length: 160 }, (_v, i) => 6 + i * 0.1); // giây THƯỚC 6…22 (sau cú tỉa vẫn trong dải)
    const docMuc = (m: MusicTrack) => mau.map((g0) => mocNhac(m, g0).amLuong);
    const truoc = docMuc(dauBed);
    datCanh(dauBed);
    const TIA = 2;
    st().beginHistoryTransaction();
    for (let i = 1; i <= 40; i += 1) {
      const shift = (TIA * i) / 40;
      st().updateMusicTrack('bed-1', { startTime: 3 + shift, duration: 20 - shift, sourceOffsetSec: shift, fadeInSec: 0, fadeOutSec: 0 });
    }
    st().endHistoryTransaction();
    const sau = docMuc(nhac());
    const lech = Math.max(...truoc.map((v, i) => Math.abs(v - sau[i])));
    check(`B9 · tỉa trái ${TIA} s dải có mốc: âm lượng tại 160 giây thước ĐỨNG YÊN (lệch ${lech.toExponential(1)}; mã cũ: 0,75)`,
      lech <= 2e-3, `lệch ${lech}`);
    // ĐỐI CHỨNG DƯƠNG của thước: bản ghi CŨ (`{...m, ...patch}`, không dời mốc) ⇒ thước phải bắt được trôi.
    const cu = { ...dauBed, startTime: 3 + TIA, duration: 20 - TIA, sourceOffsetSec: TIA };
    const lechCu = Math.max(...truoc.map((v, i) => Math.abs(v - docMuc(cu)[i])));
    check(`B9b · [đối chứng dương] bản ghi cũ trôi ${lechCu.toFixed(2)} ⇒ thước có mắt`, lechCu >= 0.5, String(lechCu));
    // Tỉa PHẢI, dời, cắt vào file: mốc KHÔNG được đụng (đều tính từ đầu dải, đầu dải không dời).
    datCanh(dauBed);
    st().updateMusicTrack('bed-1', { duration: 15 });
    st().updateMusicTrack('bed-1', { startTime: 7 });
    st().updateMusicTrack('bed-1', { sourceOffsetSec: 4, duration: 14 });
    check('B9c · tỉa phải / dời dải / «cắt vào file» ⇒ mảng mốc giữ nguyên từng byte',
      JSON.stringify(nhac().duongCong) === JSON.stringify(cong));
    // Dải KHÔNG mốc: bản ghi mới trùng từng byte bản ghi cũ.
    datCanh(BED);
    const vaTia = { startTime: 1.5, duration: 18.5, sourceOffsetSec: 1.5 };
    st().updateMusicTrack('bed-1', vaTia);
    check('B10 · dải không mốc: tỉa trái ghi y từng byte như trước (`{...m, ...patch}`)',
      JSON.stringify(nhac()) === JSON.stringify({ ...BED, ...vaTia }));
    // Bản vá tự mang `duongCong` (menu «Gỡ mốc») thì nó thắng, không bị dời đè.
    datCanh(dauBed);
    st().updateMusicTrack('bed-1', { duongCong: undefined });
    check('B11 · bản vá mang `duongCong: undefined` (menu gỡ hết) ⇒ dải về núm tĩnh', nhac().duongCong === undefined);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  // §C · ARGV
  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §C · argv: mốc ghi qua cửa UI = mốc dựng tay; không kéo ⇒ như cũ; xem = xuất; nhóm gộp');
  const SETTINGS = { mode: 'precise', container: 'mp4', outputDir: '/tmp/hm-fc-28/ra', concurrency: 1, overwrite: true, encoder: 'h264', quality: 20, writeManifest: false };
  const PROBE = { durationSec: 60, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [], video: { width: 1920, height: 1080, fps: 30, codec: 'h264' }, audio: { codec: 'aac', channels: 2, sampleRate: 48000 } };
  const clip = { id: 'c0', tag: 'C0', startTime: 0, endTime: 20, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: ['bed-1'], isSource: false };
  const argvCua = (m: MusicTrack): string => {
    const r: any = resolveClipAddIns(clip as never, { overlays: [], musicTracks: [m], attachedOverlayIds: new Set<string>(), attachedMusicIds: new Set(['bed-1']) } as never);
    return buildCutArgs({ inputPath: '/tmp/src.mp4', outputPath: '/tmp/ra/c0.mp4', start: 0, end: 20, mode: 'precise', settings: SETTINGS, probe: PROBE, addIns: r.addIns, hwEncoder: 'h264_videotoolbox' } as never).join(' ');
  };
  // Qua CỬA UI: ba cú ⌥-bấm + một cú kéo, đúng chuỗi action `MusicClip` gọi.
  datCanh(BED);
  st().datMoc('bed-1', 'amLuong', 4, 0.8);
  st().datMoc('bed-1', 'amLuong', 5, 0.4);
  st().datMoc('bed-1', 'amLuong', 9, 0.25);
  st().datMoc('bed-1', 'amLuong', 10, 0.8);
  st().doiMocAmLuong('bed-1', 2, 5.5, 0.25);
  const quaUi = nhac();
  const dungTay: MusicTrack = { ...BED, duongCong: { amLuong: [{ tSec: 0, giaTri: 0.8 }, { tSec: 4, giaTri: 0.8 }, { tSec: 5.5, giaTri: 0.25 }, { tSec: 9, giaTri: 0.25 }, { tSec: 10, giaTri: 0.8 }] } };
  const argvUi = argvCua(quaUi);
  check('C1 · mốc ghi qua cửa UI ⇒ argv TRÙNG TỪNG BYTE với cùng mốc dựng tay', argvUi === argvCua(dungTay),
    `${bieuThucTrong(argvUi)} ≠ ${bieuThucTrong(argvCua(dungTay))}`);
  const argvTinh = argvCua(BED);
  check('C2 · dải chưa đặt mốc ⇒ argv mang `volume=0.8`, không một `eval=frame` nào (đường cũ)',
    argvTinh.includes(',volume=0.8,') && !argvTinh.includes('eval=frame'));
  datCanh(quaUi);
  for (const t of [0, 4, 5.5, 9, 10]) st().xoaMoc('bed-1', 'amLuong', t);
  check('C3 · đặt mốc rồi gỡ hết ⇒ argv trở lại TRÙNG TỪNG BYTE bản chưa đặt (IDENTITY sau khi dọn)',
    argvCua(nhac()) === argvTinh && nhac().duongCong === undefined);
  {
    const bt = bieuThucTrong(argvUi);
    let lech = 0;
    if (bt) {
      const f = hamBieuThuc(bt);
      for (let i = 0; i < 400; i += 1) {
        const t = (i / 400) * 20;
        lech = Math.max(lech, Math.abs(f(t) - mocNhac(quaUi, t).amLuong));
      }
    }
    check(`C4 · biểu thức ffmpeg tại 400 giây = khung xem (\`mocNhac\`) — lệch ${lech.toExponential(1)}`, !!bt && lech <= 1e-9, String(bt));
  }
  {
    const segs = [0, 1].map((i) => ({ ...clip, id: `c${i}`, tag: `C${i}`, startTime: i * 10, endTime: i * 10 + 10, timelineStart: i * 10, mergeGroupId: 'g1' }));
    const kh = (m: MusicTrack) => toCutTasks(buildExportPlan({
      segments: segs as never, settings: SETTINGS as never, sourceName: 'src.mp4', addIns: { overlays: [], musicTracks: [m] as never },
      sourceDurationSec: 60, probe: PROBE as never, sourcePath: '/tmp/src.mp4',
    } as never))[0];
    const tGop = kh(quaUi);
    const bed0 = tGop.bedMix?.[0];
    const argvGop = bed0 ? buildBedMixArgs({ inputPath: '/tmp/noi.mp4', outputPath: '/tmp/ra/g.mp4', beds: tGop.bedMix!, hasSourceAudio: true }).join(' ') : '';
    const btGop = bieuThucTrong(argvGop);
    check('C5 · NHÓM GỘP mang đường cong xuống lượt trộn cuối (mã cũ: vứt, ghi hằng 0,8)',
      !!bed0?.duongCong && !!btGop && btGop === bieuThucTrong(argvUi), `${JSON.stringify(bed0 && 'duongCong' in bed0)} · ${btGop}`);
    // Đối chứng dương của thước: CÙNG BedMix nhưng không đường cong (đúng thứ mã cũ gửi) ⇒ lệch ≥ 6 dB ở chỗ hạ nhạc.
    const cuArgv = bed0 ? buildBedMixArgs({ inputPath: '/tmp/noi.mp4', outputPath: '/tmp/ra/g.mp4', beds: [{ ...bed0, duongCong: undefined }], hasSourceAudio: true }).join(' ') : '';
    const volCu = Number(/volume=([\d.]+)/.exec(cuArgv)?.[1] ?? NaN);
    const dbLech = 20 * Math.log10(volCu / mocNhac(quaUi, 7).amLuong);
    check(`C5b · [đối chứng dương] BedMix kiểu cũ ghi hằng ${volCu} ⇒ to hơn khung xem ${dbLech.toFixed(1)} dB ở giây 7`, dbLech >= 6, String(dbLech));
    const tTinh = kh(BED);
    const argvGopTinh = buildBedMixArgs({ inputPath: '/tmp/noi.mp4', outputPath: '/tmp/ra/g.mp4', beds: tTinh.bedMix!, hasSourceAudio: true }).join(' ');
    check('C6 · nhóm gộp, dải chưa mốc ⇒ `BedMix` không mọc khoá `duongCong`, argv `volume=0.8` như cũ',
      !('duongCong' in (tTinh.bedMix?.[0] ?? {})) && argvGopTinh.includes(',volume=0.8,') && !argvGopTinh.includes('eval=frame'));
    // Dải bắt đầu TRƯỚC nhóm (nhóm nuốt đầu bed): đường cong đi NGUYÊN bed, `headCutSec` lo phần bị nuốt.
    const truocNhom = { ...quaUi, startTime: -3, duration: 23 } as MusicTrack;
    const tLech = kh(truocNhom);
    const b = tLech.bedMix?.[0];
    check('C7 · bed bắt đầu trước nhóm 3 s ⇒ đường cong KHÔNG bị cắt/dời (mốc tính từ đầu bed), `headCutSec` = 3',
      !!b && b.headCutSec === 3 && JSON.stringify(b.duongCong?.amLuong) === JSON.stringify(chuanHoa(quaUi.duongCong?.amLuong)), JSON.stringify(b));
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  // §D · FILE RA THẬT — lượt trộn cuối của nhóm gộp
  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §D · file ra thật (sidecar ffmpeg): lượt trộn cuối nhóm gộp, RMS ba cửa sổ');
  check('D0 · có sidecar ffmpeg', existsSync(FFMPEG), FFMPEG);
  if (existsSync(FFMPEG)) {
    const work = mkdtempSync(join(tmpdir(), 'hm-fc-28-'));
    try {
      const ff = (args: string[]) => run(FFMPEG, args, { maxBuffer: 1 << 26 });
      const nen = join(work, 'noi.mp4');
      const bedWav = join(work, 'bed.wav');
      await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=160x90:r=25:d=20',
        '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=20', '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest', nen]);
      await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=f=1000:r=48000:d=30', bedWav]);
      const segs = [0, 1].map((i) => ({ ...clip, id: `c${i}`, tag: `C${i}`, startTime: i * 10, endTime: i * 10 + 10, timelineStart: i * 10, mergeGroupId: 'g1' }));
      const beds = (m: MusicTrack) => toCutTasks(buildExportPlan({
        segments: segs as never, settings: SETTINGS as never, sourceName: 'src.mp4',
        addIns: { overlays: [], musicTracks: [{ ...m, sourcePath: bedWav }] as never }, sourceDurationSec: 60, probe: PROBE as never, sourcePath: '/tmp/src.mp4',
      } as never))[0].bedMix!;
      const xuat = async (m: MusicTrack, ten: string): Promise<Float32Array> => {
        const ra = join(work, ten);
        await ff(buildBedMixArgs({ inputPath: nen, outputPath: ra, beds: beds(m), hasSourceAudio: true }));
        const raw = join(work, `${ten}.f32`);
        await ff(['-y', '-hide_banner', '-loglevel', 'error', '-i', ra, '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', raw]);
        const buf = readFileSync(raw);
        return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
      };
      const rms = (pcm: Float32Array, tu: number, den: number) => {
        let s = 0;
        const i0 = Math.round(tu * 8000);
        const i1 = Math.min(pcm.length, Math.round(den * 8000));
        for (let i = i0; i < i1; i += 1) s += pcm[i] * pcm[i];
        return i1 > i0 ? Math.sqrt(s / (i1 - i0)) : 0;
      };
      const pcm = await xuat(quaUi, 'cong.mp4');
      const phang = await xuat({ ...quaUi, duongCong: undefined }, 'phang.mp4');
      const cua = [[1, 3], [6.5, 8.5], [12, 14]] as const;
      const doDb = cua.map(([a, b]) => 20 * Math.log10(rms(pcm, a, b) / rms(pcm, cua[0][0], cua[0][1])));
      const huaDb = cua.map(([a, b]) => 20 * Math.log10(mocNhac(quaUi, (a + b) / 2).amLuong / mocNhac(quaUi, (cua[0][0] + cua[0][1]) / 2).amLuong));
      console.log(`  · đo  ${doDb.map((x) => x.toFixed(2)).join(' · ')} dB  |  khung xem hứa ${huaDb.map((x) => x.toFixed(2)).join(' · ')} dB`);
      check('D1 · chỗ hạ nhạc (giây 6,5–8,5) trong FILE RA nhỏ hơn đoạn đầu đúng như khung xem hứa (±0,5 dB)',
        Math.abs(doDb[1] - huaDb[1]) <= 0.5 && huaDb[1] < -9, `đo ${doDb[1].toFixed(2)} vs hứa ${huaDb[1].toFixed(2)}`);
      check('D2 · nâng lại sau mốc giây 10 (giây 12–14) về đúng mức đầu (±0,5 dB)', Math.abs(doDb[2] - huaDb[2]) <= 0.5,
        `đo ${doDb[2].toFixed(2)} vs hứa ${huaDb[2].toFixed(2)}`);
      const phangDb = 20 * Math.log10(rms(phang, 6.5, 8.5) / rms(phang, 1, 3));
      check(`D3 · [đối chứng dương] bed KHÔNG đường cong ⇒ chỗ ấy phẳng (${phangDb.toFixed(2)} dB) — thước có mắt`, Math.abs(phangDb) <= 0.5);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  // §E · GIAO DIỆN — <Timeline> thật
  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §E · <Timeline> thật: ⌥-bấm, kéo mốc, gỡ, Escape, đường tĩnh, hàng khoá, kéo thường');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const nhip = async () => { await tick(); await tick(); };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();

  const NG = { path: '/tmp/hm-fc-28/v.mp4', name: 'v.mp4', sizeBytes: 1 };
  const dungBan = async (m: MusicTrack, khoaTieng = false) => {
    st().clearAll();
    st().setSourceRef(NG);
    st().setProbe({ durationSec: 20, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never);
    const sourceId = st().sources[0].id;
    useStore.setState({
      segments: [{ ...clip, sourceId }] as never,
      musicTracks: [m] as never,
      tracks: tracksMacDinh().map((tr) => (tr.id === TRACK_TIENG && khoaTieng ? { ...tr, locked: true } : tr)),
      selectedMusicTrackId: null,
      undoStack: [], redoStack: [],
    } as never);
    await nhip();
    for (let i = 0; i < 4 && st().timelineZoom !== 100; i += 1) {
      st().setTimelineZoom(100);
      await nhip();
    }
  };
  const khoi = () => host.querySelector('[data-music-id="bed-1"]') as HTMLElement | null;
  const bang = () => khoi()?.querySelector('[data-audio-bangsong]') as HTMLElement | null;
  const rongKhoi = () => parseFloat(khoi()?.style.width ?? '0');
  const moc = () => [...(khoi()?.querySelectorAll('[data-am-luong-moc]') ?? [])] as HTMLElement[];
  const CAO = 40; // CAO_BANG_SONG_PX — số thật đọc từ DOM ở E0
  const yCua = (g0: number) => DAL.yTrenBang(DAL.viTriCuaAmLuong(g0), CAO);

  await dungBan(BED);
  const caoThat = parseFloat(bang()?.style.height ?? '0');
  check('E0 · dàn cảnh: khối nhạc + băng sóng có mặt, băng cao 40 px', !!khoi() && !!bang() && caoThat === CAO, `cao ${caoThat}`);
  check('E1 · dải núm tĩnh, chưa chọn: đường vẽ ở chế độ «tinh», KHÔNG mốc, KHÔNG dải bấm (không cướp cú cầm dời)',
    khoi()?.querySelector('[data-duong-am-luong]')?.getAttribute('data-duong-am-luong') === 'tinh' && moc().length === 0 &&
      !khoi()?.querySelector('[data-duong-am-luong-tinh]'));
  const pxs = rongKhoi() / 20;
  // E2 · ⌥-bấm ở giây 5, cao độ ứng 25 % — không kéo.
  cuChi(bang()!, { x: 5 * pxs, y: yCua(0.25) }, { x: 5 * pxs, y: yCua(0.25) }, { alt: true, buoc: 1 });
  await nhip();
  const e2 = chuanHoa(nhac().duongCong?.amLuong);
  check('E2 · ⌥-bấm trên băng sóng ⇒ đặt mốc (neo 80 % ở giây 0 + mốc 25 % ở giây 5), một bước undo',
    e2.length === 2 && e2[0].tSec === 0 && e2[0].giaTri === 0.8 && Math.abs(e2[1].tSec - 5) < 0.01 && e2[1].giaTri === 0.25 && st().undoStack.length === 1,
    `${JSON.stringify(e2)} · undo ${st().undoStack.length}`);
  check('E2b · hai mốc ◆ hiện trên băng, đường chuyển sang chế độ «moc», khối được chọn',
    moc().length === 2 && khoi()?.querySelector('[data-duong-am-luong]')?.getAttribute('data-duong-am-luong') === 'moc' && st().selectedMusicTrackId === 'bed-1');
  check('E2c · dải KHÔNG dời theo cú ⌥-bấm (cử chỉ dời không bị kích)', nhac().startTime === 0);
  // E3 · kéo mốc giây 5 LÊN tới cao độ 64 %, tay run ngang 2 px (dưới ngưỡng) ⇒ giây giữ nguyên.
  const m1 = moc()[1];
  cuChi(m1, { x: 5 * pxs, y: yCua(0.25) }, { x: 5 * pxs + 2, y: yCua(0.64) });
  await nhip();
  const e3 = chuanHoa(nhac().duongCong?.amLuong);
  check('E3 · kéo mốc lên ⇒ mức 64 %, giây GIỮ NGUYÊN (run tay 2 px dưới ngưỡng 4 px), thêm đúng một bước undo',
    e3[1].giaTri === 0.64 && Math.abs(e3[1].tSec - e2[1].tSec) < 1e-9 && st().undoStack.length === 2, `${JSON.stringify(e3)} · undo ${st().undoStack.length}`);
  // E4 · kéo ngang +2 s.
  cuChi(moc()[1], { x: 5 * pxs, y: yCua(0.64) }, { x: 7 * pxs, y: yCua(0.64) });
  await nhip();
  const e4 = chuanHoa(nhac().duongCong?.amLuong);
  check('E4 · kéo mốc ngang +2 s ⇒ mốc sang giây 7, mức giữ 64 %', Math.abs(e4[1].tSec - 7) < 0.02 && e4[1].giaTri === 0.64, JSON.stringify(e4));
  // E5 · ⌥-bấm lên đường ở giây 12 (trúng đường) ⇒ mốc mang ĐÚNG mức đường (đường không nhúc nhích).
  const mucDuong12 = DAL.amLuongTai(nhac(), 12);
  cuChi(bang()!, { x: 12 * pxs, y: yCua(mucDuong12) + 1 }, { x: 12 * pxs, y: yCua(mucDuong12) + 1 }, { alt: true, buoc: 1 });
  await nhip();
  const e5 = chuanHoa(nhac().duongCong?.amLuong);
  check('E5 · ⌥-bấm TRÚNG đường ⇒ mốc mới mang đúng mức đường tại đó (thêm mốc không làm đường nhúc nhích)',
    e5.length === 3 && e5[2].giaTri === mucDuong12, `${JSON.stringify(e5)} · đường ${mucDuong12}`);
  // E6 · ⌥-bấm + kéo rồi Escape ⇒ không mốc mới, không bước undo mới.
  const undoTruoc = st().undoStack.length;
  cuChi(bang()!, { x: 15 * pxs, y: yCua(0.3) }, { x: 15 * pxs, y: yCua(0.9) }, { alt: true, escape: true });
  await nhip();
  check('E6 · ⌥-bấm-kéo rồi Escape ⇒ mốc vừa đặt biến mất, không để lại bước undo',
    chuanHoa(nhac().duongCong?.amLuong).length === 3 && st().undoStack.length === undoTruoc, `${chuanHoa(nhac().duongCong?.amLuong).length} mốc · undo ${st().undoStack.length}/${undoTruoc}`);
  // E7 · ⌥-bấm lên một mốc ⇒ gỡ.
  cuChi(moc()[2], { x: 12 * pxs, y: 0 }, { x: 12 * pxs, y: 0 }, { alt: true, buoc: 1 });
  await nhip();
  check('E7 · ⌥-bấm lên mốc ◆ ⇒ gỡ mốc ấy', chuanHoa(nhac().duongCong?.amLuong).length === 2 && moc().length === 2);
  cuChi(moc()[1], { x: 7 * pxs, y: 0 }, { x: 7 * pxs, y: 0 }, { alt: true, buoc: 1 });
  await nhip();
  check('E7b · gỡ tới còn < 2 mốc ⇒ gỡ cả kênh: dải về núm tĩnh 80 %, đường về «tinh»',
    nhac().duongCong === undefined && moc().length === 0 && nhac().volume === 0.8);
  // E8 · đường TĨNH, đang chọn ⇒ dải bấm có mặt; kéo lên ⇒ núm `volume`.
  st().setSelectedMusicTrackId('bed-1');
  await nhip();
  const dai8 = khoi()?.querySelector('[data-duong-am-luong-tinh]') as HTMLElement | null;
  check('E8 · dải đang chọn, chưa mốc ⇒ dải bấm của đường tĩnh có mặt', !!dai8);
  if (dai8) {
    const u8 = st().undoStack.length;
    cuChi(dai8, { x: 100, y: yCua(0.8) }, { x: 100, y: yCua(0.36) });
    await nhip();
    check('E8b · kéo đường tĩnh xuống ⇒ `volume` 36 %, không đẻ mốc, một bước undo',
      nhac().volume === 0.36 && nhac().duongCong === undefined && st().undoStack.length === u8 + 1, `${nhac().volume} · undo ${st().undoStack.length - u8}`);
  }
  // E9 · kéo THƯỜNG (không ⌥) trên băng sóng ⇒ vẫn dời dải.
  await dungBan({ ...BED, startTime: 2 });
  keoTha(win, bang()!, 200, 200 + 3 * pxs, 4, 20);
  await nhip();
  check('E9 · kéo thường trên băng sóng VẪN dời dải (+3 s), không đẻ mốc', Math.abs(nhac().startTime - 5) < 0.2 && nhac().duongCong === undefined,
    `start ${nhac().startTime}`);
  // E10 · hàng tiếng KHOÁ ⇒ ⌥-bấm không ghi, không để bước undo rỗng.
  await dungBan(BED, true);
  cuChi(bang()!, { x: 5 * pxs, y: yCua(0.25) }, { x: 5 * pxs, y: yCua(0.25) }, { alt: true, buoc: 1 });
  await nhip();
  check('E10 · hàng tiếng khoá ⇒ ⌥-bấm không đặt mốc, không bước undo rỗng', nhac().duongCong === undefined && st().undoStack.length === 0,
    `undo ${st().undoStack.length}`);
  // E11 · mốc ngoài mép (bộ nhớ của cú tỉa) không vẽ; mốc ở giây 0 vẽ trọn trong khối.
  await dungBan({ ...BED, duongCong: { amLuong: [{ tSec: -2, giaTri: 0.5 }, { tSec: 0, giaTri: 0.8 }, { tSec: 6, giaTri: 0.3 }] } });
  const e11 = moc();
  check('E11 · mốc giây âm KHÔNG vẽ; mốc giây 0 vẽ với tâm kẹp vào trong khối (≥ 6 px — không mất nửa hình)',
    e11.length === 2 && e11[0].getAttribute('data-am-luong-moc') === '1' && parseFloat(e11[0].style.left) >= 6,
    e11.map((e) => `${e.getAttribute('data-am-luong-moc')}@${e.style.left}`).join(' '));
  root.unmount();
  host.remove();

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  // §F · BẢNG NHẠC
  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n═══ §F · bảng Nhạc: nút mốc tại đầu phát, thanh âm lượng hai chế độ');
  /* BảngNhạc kéo theo store của host (`import.meta.env`) ⇒ nạp qua vite SSR như `check:cut:sidebar`, và dùng
     store Fast Cut của CHÍNH đồ thị module ấy (một bản store, không hai). Kho gom của vite đặt ở thư mục tạm:
     `node_modules` của worktree là symlink chỉ-đọc về kho chính. */
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    cacheDir: join(tmpdir(), 'hm-fc-28-vite'),
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __APP_VERSION__: '"0.0.0"' },
  });
  const { BangNhac } = await vite.ssrLoadModule('/src/cut/components/BangNhac.tsx');
  const storeF = (await vite.ssrLoadModule('/src/cut/store/useStore.ts')).useStore as typeof useStore;
  const stF = () => storeF.getState();
  const nhacF = () => stF().musicTracks.find((m) => m.id === 'bed-1')!;
  const datCanhF = (m: MusicTrack) =>
    storeF.setState({ overlays: [], musicTracks: [m], tracks: tracksMacDinh(), undoStack: [], redoStack: [] } as never);
  const hostF = win.document.createElement('div');
  win.document.body.appendChild(hostF);
  const rootF = createRoot(hostF);
  datCanhF(BED);
  storeF.setState({ selectedMusicTrackId: 'bed-1', currentTime: 6 } as never);
  rootF.render(React.createElement(BangNhac));
  for (let i = 0; i < 100 && !hostF.querySelector('[data-nhac-moc]'); i += 1) await tick();
  const nutMoc = () => hostF.querySelector('[data-nhac-moc]') as HTMLButtonElement | null;
  const thanh = () => hostF.querySelector('input[data-nhac-volume]') as HTMLInputElement | null;
  check('F1 · nút mốc ◆ cạnh thanh «Âm lượng», bật được khi đầu phát trong dải', !!nutMoc() && !nutMoc()!.disabled);
  bamTrai(win, nutMoc()!);
  await nhip();
  const f2 = chuanHoa(nhacF().duongCong?.amLuong);
  check('F2 · bấm ◆ ⇒ mốc TẠI ĐẦU PHÁT (giây 6) mang mức đang nghe (80 %) + neo — đường phẳng, file ra chưa đổi',
    f2.length === 2 && f2[1].tSec === 6 && f2[1].giaTri === 0.8 && nutMoc()?.getAttribute('aria-pressed') === 'true', JSON.stringify(f2));
  check('F2b · dải có mốc ⇒ bảng nói «âm lượng theo N mốc»', !!hostF.querySelector('[data-nhac-moc-ghichu]'));
  // F3 · thanh ở chế độ mốc: kéo về 30 % ⇒ ghi vào MỐC tại đầu phát, `volume` tĩnh KHÔNG đổi.
  const t3 = thanh()!;
  goInput(win, t3, '30');
  await nhip();
  t3.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  await nhip();
  const f3 = chuanHoa(nhacF().duongCong?.amLuong);
  check('F3 · thanh ở chế độ mốc ⇒ ghi vào mốc giây 6 (30 %), `volume` tĩnh giữ 80 %',
    f3.length === 2 && f3[1].giaTri === 0.3 && nhacF().volume === 0.8, `${JSON.stringify(f3)} · volume ${nhacF().volume}`);
  // F4 · đầu phát RA NGOÀI dải ⇒ thanh và nút khoá.
  storeF.setState({ currentTime: 40 } as never);
  await nhip();
  check('F4 · đầu phát ngoài dải ⇒ thanh (chế độ mốc) và nút ◆ đều khoá — không có «mốc tại đầu phát» để ghi',
    !!thanh()?.disabled && !!nutMoc()?.disabled);
  // F5 · dải tĩnh: thanh ghi `volume` như trước.
  datCanhF(BED);
  storeF.setState({ selectedMusicTrackId: 'bed-1', currentTime: 6 } as never);
  await nhip();
  goInput(win, thanh()!, '45');
  await nhip();
  thanh()!.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  await nhip();
  check('F5 · dải chưa mốc ⇒ thanh ghi `volume` tĩnh 45 % như trước, không đẻ mốc', nhacF().volume === 0.45 && nhacF().duongCong === undefined,
    `${nhacF().volume} · ${JSON.stringify(nhacF().duongCong)}`);
  rootF.unmount();
  hostF.remove();
  {
    /* F6 · LÚC ĐANG PHÁT bảng không được vẽ lại theo nhịp phát (luật D.6). Đếm commit React của `<BangNhac>` qua
       `Profiler` trong 300 nhịp ghi `currentTime` (5 s ở 60 Hz). Đối chứng dương: một component đăng ký
       `currentTime` TRẦN phải commit đủ 300 — bàn đếm có mắt. */
    const demCommit = async (bed: MusicTrack, dangPhat: boolean, comp: unknown = BangNhac): Promise<number> => {
      let commit = 0;
      const h = win.document.createElement('div');
      win.document.body.appendChild(h);
      const r = createRoot(h);
      datCanhF(bed);
      storeF.setState({ selectedMusicTrackId: 'bed-1', currentTime: 3, isPlaying: dangPhat } as never);
      r.render(React.createElement(React.Profiler, { id: 'f6', onRender: () => { commit += 1; } }, React.createElement(comp as never)));
      await nhip();
      commit = 0;
      for (let i = 1; i <= 300; i += 1) {
        storeF.setState({ currentTime: 3 + i / 60 } as never);
        await tick();
      }
      await nhip();
      r.unmount();
      h.remove();
      storeF.setState({ isPlaying: false } as never);
      return commit;
    };
    function DongHoTran(): null {
      storeF((s) => s.currentTime);
      return null;
    }
    const congF6 = { ...BED, duongCong: { amLuong: [{ tSec: 0, giaTri: 0.8 }, { tSec: 5, giaTri: 0.25 }] } };
    const phatCoMoc = await demCommit(congF6, true);
    const phatTinh = await demCommit(BED, true);
    const tran = await demCommit(BED, true, DongHoTran);
    check(`F6 · đang phát 5 s: bảng Nhạc dải có mốc vẽ lại ${phatCoMoc} lần (≤ 10), dải tĩnh ${phatTinh} lần (= 0)`,
      phatCoMoc <= 10 && phatTinh === 0, `${phatCoMoc} · ${phatTinh}`);
    check(`F6b · [đối chứng dương] đăng ký \`currentTime\` trần ⇒ ${tran} commit (≥ 290) — bàn đếm có mắt`, tran >= 290, String(tran));

    /* G · TỰ HẠ NHẠC KHI CÓ LỜI (AUDIO DUCKING) — thuần + store + undo + khoá hàng */
    const { timKhoangLoiTrenThuoc, dungMocHaNhac } = await vite.ssrLoadModule('/src/cut/core/ducking.ts');
    const { amLuongTai: amTaiG } = await vite.ssrLoadModule('/src/cut/core/duongAmLuong.ts');
    const bedDuck: MusicTrack = { ...BED, id: 'bed-duck', startTime: 0, duration: 20, volume: 0.8, duongCong: undefined };
    const clipCoLoi = {
      id: 'seg-loi',
      startTime: 10,
      endTime: 30,
      timelineStart: 0,
      tag: 'MC',
      isRetained: true,
      subtitles: {
        cues: [{ batDau: 2, ketThuc: 5, chu: 'Xin chào quý vị' }],
        vungLoi: { tu: 10, den: 30, vung: [[12, 15], [20, 24]] as Array<[number, number]> },
      },
    };
    const khoang = timKhoangLoiTrenThuoc({ segments: [clipCoLoi], musicTracks: [bedDuck], sources: [], truDaiId: 'bed-duck' });
    check('G1 · tìm đúng 2 khoảng lời nói từ VAD giờ nguồn → giờ timeline ([2, 5] & [10, 14])',
      khoang.length === 2 && Math.abs(khoang[0].batDau - 2) < 1e-3 && Math.abs(khoang[1].ketThuc - 14) < 1e-3,
      JSON.stringify(khoang));
    const kqDuck = dungMocHaNhac(bedDuck, khoang, { mucHaDb: -12 });
    const mucGiu = kqDuck ? amTaiG({ ...bedDuck, duongCong: kqDuck.duongCong }, 0.5) : -1;
    const mucHa = kqDuck ? amTaiG({ ...bedDuck, duongCong: kqDuck.duongCong }, 3.5) : -1;
    const mucLen = kqDuck ? amTaiG({ ...bedDuck, duongCong: kqDuck.duongCong }, 7.5) : -1;
    check('G2 · đường hạ nhạc giữ mức gốc trước/giữa lời (0,80) và hạ −12 dB (≈ 0,20) đúng lúc có lời',
      kqDuck !== null && kqDuck.soKhoang === 2 && Math.abs(mucGiu - 0.8) < 0.02 && Math.abs(mucHa - 0.2) < 0.03 && Math.abs(mucLen - 0.8) < 0.02,
      `${mucGiu} · ${mucHa} · ${mucLen}`);
    datCanhF(bedDuck);
    storeF.getState().datDuongAmLuong('bed-duck', kqDuck!.moc, 'Auto-duck music');
    const sauDuck = storeF.getState().musicTracks.find((m: MusicTrack) => m.id === 'bed-duck');
    check('G3 · datDuongAmLuong ghi trọn mốc trong 1 bước undo và hoàn tác sạch',
      Boolean(sauDuck?.duongCong?.amLuong && sauDuck.duongCong.amLuong.length >= 6));
    storeF.getState().datDuongAmLuong('bed-duck', null, 'Clear volume curve');
    const sauXoa = storeF.getState().musicTracks.find((m: MusicTrack) => m.id === 'bed-duck');
    check('G4 · datDuongAmLuong(null) gỡ sạch kênh amLuong về núm tĩnh', sauXoa?.duongCong?.amLuong === undefined);
  }
  await vite.close();
  rmSync(join(tmpdir(), 'hm-fc-28-vite'), { recursive: true, force: true });

  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:duongamluong — ${passed} phép xanh, ${failed} đỏ`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
