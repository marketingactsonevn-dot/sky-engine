/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG TỐC ĐỘ «TUỲ CHỈNH» TRÊN BẢN `.app` — `?kichban=tocdoramp` (W03 · TAY-D18 T4, 25/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-tocdo-ramp.mjs` (gate `check:cut:tocdo:ramp:app`).
 *
 * VÌ SAO CẦN BẢN NATIVE khi `check:cut:tocdo:ramp` (jsdom) đã kéo chấm: jsdom không có ma trận màn hình, nên gate ấy
 * CẮM TAY ma trận đơn vị (màn hình = toạ độ viewBox) cùng một `DOMPoint` giả. Thứ nó không chứng minh được là đúng
 * thứ bộ sửa dựa vào: `getScreenCTM()` của SVG sống trong WKWebView (CSS `zoom` của `--ui-zoom`, ô cuộn của cột phải,
 * khung viewBox giữ tỉ lệ chừa lề hai bên) và phép thử trúng (`elementFromPoint`) của WebKit.
 *
 * Trang này mount <App> THẬT (StrictMode, như main.tsx), vào Fast Cut, nạp fixture qua đúng cửa thả file
 * (`loadSourcePathIntoCut`), đặt clip A (nguồn 0→8 s) + clip KỀ B (nguồn 8,5→10 s, thước 8 s), chọn A, rồi:
 *   1. Bộ chọn «Đường tốc độ» → «Tuỳ chỉnh» (sự kiện `change` trên `<select>` thật) ⇒ đồ thị 3 chấm.
 *   2. KÉO chấm giữa bằng PointerEvent ở TOẠ ĐỘ MÀN HÌNH THẬT: toạ độ lấy từ `getScreenCTM()` của SVG sống, mỗi
 *      sự kiện bắn vào phần tử mà `elementFromPoint` trả ở toạ độ ấy (không bắn thẳng vào nút React). Đối chứng
 *      ĐỘC LẬP với ma trận: tâm chấm theo CTM phải trùng tâm `getBoundingClientRect()` của chấm, và điểm đích theo CTM
 *      phải trùng điểm đích tính từ hộp của SVG + luật `xMidYMid meet` (≤ 1,5 px) — nếu WebKit trả CTM lệch (vd.
 *      dưới CSS zoom) thì con trỏ người dùng và phép đổi toạ độ của bộ sửa đi hai ngả, và phép này ĐỎ.
 *      Hỏi: lúc rê store CHƯA đổi mà chấm đã dời (bản nháp); nhả ⇒ điểm tới đích; ĐÚNG MỘT bước undo; một `undo()`
 *      trả đúng đường cũ, một `redo()` trả đường mới.
 *   2b. Nhấp đúp THẬT (`dblclick` ở toạ độ CTM, bắn vào phần tử WebKit trả ở đó) lên đường tại x 0,7 ⇒ thêm chấm, một
 *      bước; nhấp đúp lên chấm mới ⇒ bỏ, một bước, về đúng đường cũ.
 *   3. Nam châm TẮT + kéo chấm giữa XUỐNG 0,25× ⇒ clip dài ra lấn clip B ⇒ TỪ CHỐI: mảng clip cùng tham chiếu,
 *      0 bước undo, toast `warn` mang lời lý do (dịch theo ngôn ngữ đang dùng), đồ thị về đường cũ.
 *      Đối chứng dương cùng nam châm tắt: kéo LÊN 3× (clip ngắn lại) ⇒ nhận, +1 bước, clip B đứng yên.
 *   4. Phát clip ramp từ 0 ~1,5 s thật: thước tiến ≈ giờ thật, nguồn tiến theo ánh xạ của đường
 *      (`giayNguonTaiThuoc`), `playbackRate` của thẻ đổi nấc theo đường. Mỗi mốc ghi rAF/ẩn để người lái
 *      đối chứng nhịp (`kiemNhipMau`) trước khi phán.
 *   4b. Bật nam châm (B dồn khít đuôi A) rồi phát VẮT mối nối A → B: thước không đứng, sau mối nối thẻ đọc đúng
 *      nguồn của B (8,5 s — cố ý KHÔNG liền nguồn A). Cửa sổ đo tới khi thước QUA mối 1,2 s, trần theo ngưỡng 0,8× của
 *      chính phép tốc độ (`THUOC_TOI_THIEU`). Tiếng («tiếng theo hình») KHÔNG đo ở đây — tai Boss (TAY-D18 T4).
 *   4c. ĐỐI CHỨNG DƯƠNG TỐC ĐỘ HẰNG (25/09) — cùng clip A, cùng `phatVaDo`: 1× rồi 2× cố định, rồi trả đường ramp. Lượt
 *      đầy đủ duy nhất của 2.8 đo thước 0,38×/0,46× giờ thật lúc phát ramp, với một app mồ côi chạy song song: đồng hồ
 *      chậm vì MÔI TRƯỜNG hay vì mỗi nấc `playbackRate` của ramp? Hai lượt tốc độ hằng trong CÙNG trang/lượt chạy trả lời.
 *      Người lái in chúng như đối chứng (không thêm phép ✓/✗, ngưỡng cũ giữ nguyên) và xét nhịp mẫu của chúng như pha 4.
 *      (25/09 tối) thêm 3× hằng + số callback rVFC của thẻ active mỗi cửa sổ (`khungRvfc`, `moc[].k`) — kiểm chẩn đoán
 *      «WKWebView không gọi rVFC khi thẻ phát > 2×» của lượt b29 (thước đứng ngay sau nấc đầu > 2×).
 *
 * HẠN CỦA TRANG + NHỊP TIM (25/09): hai lượt chạy lại chạm hạn Rust (`het-gio`, 140 s) mà không ai biết kẹt ở pha nào.
 * Người lái khai `nhipTim` (cổng HTTP cục bộ) và `hanTrangMs`; trang bắn một dòng mỗi pha + mỗi giây (pha · ẩn/hiện ·
 * số nhịp rAF), và quá hạn thì NỘP PHẦN ĐÃ ĐO với dấu `het-gio-trang` (pha đang chạy + mẫu dở) thay vì chết lặng.
 * Mỗi cú gán `playbackRate` (ms đồng bộ) và sự kiện `ratechange` được ghi theo lượt phát — `doiRate[].hutMs` nói thẻ
 * hụt bao nhiêu so với nấc đã gán sau mỗi nấc (câu hỏi «giá mỗi nấc ramp» của khung xem; `dungMs` chỉ là khoảng lấy mẫu).
 *
 * TREO Ở 4c (25/09 chiều) — KHÔNG phải vòng lặp JS. Log hệ thống của hai lượt hiện (l1/l2, `log show`): luồng chính
 * WebContent đứng TRONG `play()` của thẻ video active (phiên media dừng sau `setCurrentSession`, không tới
 * `AudioSession::tryToSetActive` — lời gọi IPC đồng bộ sang tiến trình GPU), ~1 ms sau khi thẻ <audio> «giữ đường
 * tiếng» (N72, blob WAV im lặng — bản trước 3.0, nay là nút WebAudio ở `sourceAudioPcm.ts`) `play()` lại từ giây ~1,97 và trình phát GPU của nó xin
 * khúc blob kế; luồng chính GPU im từ đúng lúc ấy, rồi `WebProcessProxy::didBecomeUnresponsive`. Hai chẩn đoán cho lượt
 * native kế: mỗi `play()` bắn nhịp TRƯỚC (`play>`) và SAU (`play<`) kèm vai thẻ — thiếu `play<` là kẹt trong lời gọi
 * đồng bộ ấy; và `giuTieng` của người lái (`--giutieng=0|1`) lật thẻ giữ tiếng cho cả lượt (A/B — cùng khoá với
 * `chay-do-hieusuat`). Lượt l3 (ẩn suốt, rAF 0) là chuyện khác: WebKit TREO (suspend) tiến trình web của view ẩn.
 *
 * MIẾNG ĐỆM CỦA HARNESS, NÓI RA CHỨ KHÔNG GIẤU (cùng lẽ `doKeoTay.tsx`): `SuaDuongTocDo.batDauKeo` gọi
 * `setPointerCapture(pointerId)`. PointerEvent DỰNG BẰNG TAY không phải một con trỏ đang hoạt động, WebKit ném
 * `NotFoundError` và cú kéo chết ở dòng đầu. Trang bọc ba hàm capture bằng try/catch CHỈ trong lúc kéo rồi trả nguyên
 * trạng; `soLoiCapture` được nộp. Vì không có capture thật, pointermove/up đi vào phần tử dưới con trỏ và nổi bọt lên
 * `<svg>` — đích kéo nằm trong đồ thị nên đường đi y như chuột thật. Chuột THẬT của người dùng không cần miếng đệm.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../App';
import { getLang, translate } from '../../lib/i18n';
import { initUiScale } from '../../lib/uiScale';
import type { Toast } from '../../lib/types';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore } from '../store/useStore';
import { loadSourcePathIntoCut } from '../host';
import { datGiuTieng, docGiuTieng, sourceAudioDiagnostics } from '../services/sourceAudioPcm';
import { datCaoDoBo, datCheDoXacNhanDo } from '../components/VideoPlayer';
import { giayNguonTaiThuoc, giayThuocTaiNguon, segmentDuration, tocDoPhatTai } from '../core/segmentQueries';
import { datDungBanDung, soBanDung, thuocCuaProxy as thuocCuaBanDung, trangThaiBanDung } from '../services/banDungRamp';
import { tbDuong, tocDoTaiX, type DiemTocDo } from '../core/tocDo';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
/* ── HẠN CỦA TRANG (25/09) — `performance.now()` tuyệt đối; người lái khai `hanTrangMs` dưới hạn Rust ── */
const HAN_TRANG_MAC_DINH_MS = 120_000;
let hanTrang = HAN_TRANG_MAC_DINH_MS;
class HetGioTrang extends Error {
  constructor() { super('het-gio-trang'); this.name = 'HetGioTrang'; }
}
/** Mọi chỗ chờ của trang đi qua đây: quá hạn ⇒ NÉM, kịch bản rơi về `catch` và nộp phần đã đo. */
const ngu = (ms: number): Promise<void> => new Promise((r, loi) => {
  if (performance.now() > hanTrang) { loi(new HetGioTrang()); return; }
  setTimeout(r, ms);
});
async function cho(dk: () => boolean, hanMs: number, buocMs = 50): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}
/** Chờ `n` khung vẽ — có trần 120 ms mỗi khung để cửa sổ bị ghìm rAF không treo trang (nhịp được ghi riêng). */
async function khung(n = 1): Promise<void> {
  for (let i = 0; i < n; i += 1) {
    await Promise.race([new Promise<void>((r) => requestAnimationFrame(() => r())), ngu(120)]);
  }
}
async function danhThucCuaSo(): Promise<void> {
  try {
    const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const cs = w.getCurrentWindow();
    await cs.show();
    await cs.unminimize();
    await cs.setFocus();
  } catch {
    /* thiếu quyền thì chỉ mất một lời mời — người lái còn `kichHoatCuaSo` */
  }
}

/* ── SỔ LẬT của máy phát (26/09, làn F1): VideoPlayer đẩy vào `globalThis.__skyNhatKyLat` nếu có (xem `ghiSoLat`) — mỗi
   lượt phát nộp các dòng trong cửa sổ của nó (`lat`): cú lật nào đi đường BÒ (`bo`), cú nào bị từ chối / đường lui. ── */
const soLat: Array<{ t: number; [k: string]: unknown }> = [];
(globalThis as { __skyNhatKyLat?: unknown[] }).__skyNhatKyLat = soLat;

/* ── nhịp rAF tích luỹ cho đối chứng nhịp của người lái (`kiemNhipMau`) ── */
let nhipRaf = 0;
function demRaf(): void {
  nhipRaf += 1;
  requestAnimationFrame(demRaf);
}

/* ── NHỊP TIM + PHA (25/09) — một dòng mỗi pha và mỗi giây tới cổng của người lái; trang không có stdout ── */
let urlNhipTim = '';
function baoNhip(chu: string): void {
  if (!urlNhipTim) return;
  try { void fetch(`${urlNhipTim}?${encodeURIComponent(chu)}`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch { /* chỉ là nhịp tim */ }
}
const trangAn = () => document.visibilityState === 'hidden';
let pha = 'bat-dau';
function vaoPha(ten: string): void {
  pha = ten;
  baoNhip(`pha ${ten} · ${trangAn() ? 'AN' : 'hien'} · raf ${nhipRaf} · ${Math.round(performance.now())} ms`);
}
/** Mẫu mỗi giây CẢ LƯỢT (`kiemNhipMau` của người lái đọc được): t · nhịp rAF tích luỹ · ẩn · pha. */
const nhipGiay: Array<{ t: number; raf: number; an: boolean; pha: string }> = [];
function batNhipGiay(): void {
  const lay = () => {
    const m = { t: Math.round(performance.now()), raf: nhipRaf, an: trangAn(), pha };
    if (nhipGiay.length < 400) nhipGiay.push(m);
    baoNhip(`nhip · ${m.pha} · ${m.an ? 'AN' : 'hien'} · raf ${m.raf} · ${m.t} ms`);
  };
  lay();
  setInterval(lay, 1000);
}

/* ── SỔ ĐỔI TỐC ĐỘ THẺ (25/09): mỗi cú gán `playbackRate` (ms đồng bộ) và mỗi `ratechange` WebKit giao ── */
/* `vai` = `data-video-role` lúc gán: thẻ ĐỖ SẴN của clip kế cũng nhận rate (lúc còn ẩn) — chỉ thẻ `active` là nấc của khung xem. */
const soRate: Array<{ t: number; loai: 'gan' | 'su-kien'; v: number; ms?: number; vai: string }> = [];
function bocRate(): void {
  const mt = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
  if (mt?.set) {
    Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
      configurable: true, get: mt.get,
      set(this: HTMLMediaElement, v: number) {
        const t = performance.now();
        try { mt.set!.call(this, v); } finally {
          if (this instanceof HTMLVideoElement && soRate.length < 2000) soRate.push({ t, loai: 'gan', v, ms: Math.round((performance.now() - t) * 10) / 10, vai: this.dataset.videoRole ?? '?' });
        }
      },
    });
  }
  document.addEventListener('ratechange', (e) => {
    const el = e.target;
    if (el instanceof HTMLVideoElement && soRate.length < 2000) soRate.push({ t: performance.now(), loai: 'su-kien', v: el.playbackRate, vai: el.dataset.videoRole ?? '?' });
  }, true);
}
/* ── SỔ play() (25/09 chiều) — xem «TREO Ở 4c» đầu file. Nhịp `play>` bắn TRƯỚC lời gọi (yêu cầu mạng rời tiến trình
   ngay trong `fetch`, nên nó tới người lái cả khi dòng kế đứng luôn), `play<` SAU khi lời gọi đồng bộ trả về. ── */
const vaiThe = (el: HTMLMediaElement): string => (el instanceof HTMLVideoElement
  ? `video:${el.dataset.videoRole ?? '?'}` : `audio:${el.dataset.vaiTieng ?? '?'}`);
const soPlay: Array<{ t: number; vai: string; ct: number; ms: number }> = [];
function bocPlay(): void {
  const goc = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    const vai = vaiThe(this);
    const ct = Math.round(this.currentTime * 1000) / 1000;
    const t = performance.now();
    baoNhip(`play> ${vai} · ct ${ct} · ${pha} · ${Math.round(t)} ms`);
    try {
      return goc.call(this);
    } finally {
      const ms = Math.round((performance.now() - t) * 10) / 10;
      if (soPlay.length < 400) soPlay.push({ t: Math.round(t), vai, ct, ms });
      baoNhip(`play< ${vai} · ${ms} ms`);
    }
  };
}
/** Lượt phát đang đo — trang quá hạn giữa lượt thì nộp cả mẫu dở. */
let dangDo: { ten: string; moc: unknown[] } | null = null;

/* ── MIẾNG ĐỆM POINTER CAPTURE — xem khối đầu file ── */
let soLoiCapture = 0;
function damPointerCapture(): () => void {
  const proto = Element.prototype as unknown as {
    setPointerCapture: (id: number) => void;
    releasePointerCapture: (id: number) => void;
    hasPointerCapture: (id: number) => boolean;
  };
  const set = proto.setPointerCapture;
  const nha = proto.releasePointerCapture;
  const co = proto.hasPointerCapture;
  proto.setPointerCapture = function (id: number) {
    try { set.call(this, id); } catch { soLoiCapture += 1; }
  };
  proto.releasePointerCapture = function (id: number) {
    try { nha.call(this, id); } catch { soLoiCapture += 1; }
  };
  proto.hasPointerCapture = function (id: number) {
    try { return co.call(this, id); } catch { soLoiCapture += 1; return false; }
  };
  return () => {
    proto.setPointerCapture = set;
    proto.releasePointerCapture = nha;
    proto.hasPointerCapture = co;
  };
}

/** Một PointerEvent chuột ở toạ độ client — cùng hình dạng chuột người dùng bắn ra. */
function pe(loai: string, x: number, y: number, nut: number): PointerEvent {
  return new PointerEvent(loai, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    clientX: x,
    clientY: y,
    screenX: x + window.screenX,
    screenY: y + window.screenY,
    buttons: nut,
    button: 0,
  });
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const r2 = (x: number) => Math.round(x * 100) / 100;
const video = (): HTMLVideoElement | null => document.querySelector<HTMLVideoElement>('video[data-video-role="active"]');
const seg = (id: string) => useStore.getState().segments.find((s) => s.id === id);
const duongA = (): DiemTocDo[] | null => (seg('clipA')?.tocDo?.duong ?? null) as DiemTocDo[] | null;
const svgSua = (): SVGSVGElement | null => document.querySelector<SVGSVGElement>('svg[data-clip-toc-do-sua]');
const chamSua = (): SVGCircleElement[] => [...document.querySelectorAll<SVGCircleElement>('svg[data-clip-toc-do-sua] circle[data-diem-duong]')];

interface Diem { x: number; y: number }

/**
 * Hình học của đồ thị SỐNG, đọc từ DOM chứ không chép hằng số: viewBox (W×H) và lề `LE` lấy từ vạch 1× đứt
 * (x1 = LE, x2 = W − LE, y1 = y của 1×). Trục dọc: log₂ tốc độ, 0,25× đáy … 4× đỉnh (bốn quãng tám trên H − 2·LE)
 * — thang `SuaDuongTocDo` công bố; trang kiểm lại nó trên chính các chấm đang vẽ trước khi kéo (`chamKhopStore`).
 */
function hinhHoc(svg: SVGSVGElement) {
  const vb = svg.viewBox.baseVal;
  const vach = svg.querySelector('line');
  const LE = vach ? vach.x1.baseVal.value : NaN;
  const W = vb.width;
  const H = vb.height;
  const xVb = (x: number) => LE + x * (W - 2 * LE);
  const yVb = (v: number) => LE + (1 - (Math.log2(v) + 2) / 4) * (H - 2 * LE);
  const vach1x = vach ? { x2: vach.x2.baseVal.value, y1: vach.y1.baseVal.value } : null;
  return { W, H, LE, xVb, yVb, vach1x };
}

/** viewBox → client qua ma trận THẬT của SVG sống (đúng phép bộ sửa đảo ngược khi nhận con trỏ). */
function quaCtm(svg: SVGSVGElement, xv: number, yv: number): Diem | null {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(xv, yv).matrixTransform(m);
  return { x: p.x, y: p.y };
}
/** viewBox → client ĐỘC LẬP với CTM: hộp layout của SVG + luật mặc định `xMidYMid meet`. */
function quaHop(svg: SVGSVGElement, W: number, H: number, xv: number, yv: number): Diem {
  const h = svg.getBoundingClientRect();
  const k = Math.min(h.width / W, h.height / H);
  return { x: h.left + (h.width - W * k) / 2 + xv * k, y: h.top + (h.height - H * k) / 2 + yv * k };
}
const lech = (a: Diem | null, b: Diem | null) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : NaN);
const tron = (p: Diem | null) => (p ? { x: r2(p.x), y: r2(p.y) } : null);
const moTaPhanTu = (el: Element | null) => (el ? `${el.tagName.toLowerCase()}${el.getAttribute('data-diem-duong') !== null ? `[diem=${el.getAttribute('data-diem-duong')}]` : ''}${el.hasAttribute('data-clip-toc-do-sua') ? '[sua]' : ''}` : null);

/**
 * KÉO chấm `i` tới (`dich.x`, `dich.v`) bằng chuỗi pointerdown → `buoc` × pointermove → pointerup ở toạ độ client
 * tính từ `getScreenCTM()`. Ghi lại mọi thứ người lái cần để phán, không tự phán.
 */
async function keoCham(i: number, dich: { x: number; v: number }, buoc = 8) {
  const svg = svgSua();
  const cham0 = chamSua()[i];
  if (!svg || !cham0) return { loi: `không thấy đồ thị/chấm ${i} (svg=${!!svg}, ${chamSua().length} chấm)` };
  cham0.scrollIntoView({ block: 'center', inline: 'nearest' });
  await khung(3);
  const hh = hinhHoc(svg);
  const cham = chamSua()[i];
  const cx = cham.cx.baseVal.value;
  const cy = cham.cy.baseVal.value;
  const p0 = quaCtm(svg, cx, cy);
  const hc = cham.getBoundingClientRect();
  const p0Hop: Diem = { x: hc.left + hc.width / 2, y: hc.top + hc.height / 2 };
  const p1 = quaCtm(svg, hh.xVb(dich.x), hh.yVb(dich.v));
  const p1Hop = quaHop(svg, hh.W, hh.H, hh.xVb(dich.x), hh.yVb(dich.v));
  if (!p0 || !p1) return { loi: 'getScreenCTM() trả null trên SVG sống' };
  const trungDau = document.elementFromPoint(p0.x, p0.y);
  const trungDich = document.elementFromPoint(p1.x, p1.y);
  const st0 = useStore.getState();
  const duongTruoc = duongA();
  const undoTruoc = st0.undoStack.length;
  const redoTruoc = st0.redoStack.length;
  const segsTruoc = st0.segments;
  const loiCaptureTruoc = soLoiCapture;
  let giua: { storeDoi: boolean; chamCy: number | null; chamCx: number | null } | null = null;
  const nhaDam = damPointerCapture();
  try {
    (trungDau ?? cham).dispatchEvent(pe('pointerdown', p0.x, p0.y, 1));
    await khung(1);
    for (let k = 1; k <= buoc; k += 1) {
      const x = p0.x + ((p1.x - p0.x) * k) / buoc;
      const y = p0.y + ((p1.y - p0.y) * k) / buoc;
      (document.elementFromPoint(x, y) ?? svg).dispatchEvent(pe('pointermove', x, y, 1));
      await khung(1);
    }
    await khung(2);
    const c = chamSua()[i];
    giua = {
      storeDoi: JSON.stringify(duongA()) !== JSON.stringify(duongTruoc) || useStore.getState().undoStack.length !== undoTruoc,
      chamCx: c ? r3(c.cx.baseVal.value) : null,
      chamCy: c ? r3(c.cy.baseVal.value) : null,
    };
    (document.elementFromPoint(p1.x, p1.y) ?? svg).dispatchEvent(pe('pointerup', p1.x, p1.y, 0));
  } finally {
    nhaDam();
  }
  await khung(3);
  await ngu(120);
  const st1 = useStore.getState();
  const cSau = chamSua()[i];
  return {
    dich,
    hinhHoc: { W: hh.W, H: hh.H, LE: hh.LE, vach1x: hh.vach1x },
    chamTruoc: { cx: r3(cx), cy: r3(cy) },
    /* Hai đường đổi toạ độ độc lập — chúng phải trùng nhau thì «toạ độ màn hình thật» mới có nghĩa. */
    dauCtm: tron(p0),
    dauHopCham: tron(p0Hop),
    lechDauPx: r2(lech(p0, p0Hop)),
    dichCtm: tron(p1),
    dichHopSvg: tron(p1Hop),
    lechDichPx: r2(lech(p1, p1Hop)),
    trungDau: moTaPhanTu(trungDau),
    trungDauLaCham: trungDau === cham,
    trungDich: moTaPhanTu(trungDich),
    trungDichTrongSvg: !!trungDich && svg.contains(trungDich),
    giua,
    chamSau: cSau ? { cx: r3(cSau.cx.baseVal.value), cy: r3(cSau.cy.baseVal.value), ariaNow: cSau.getAttribute('aria-valuenow') } : null,
    duongTruoc,
    duongSau: duongA(),
    undoTruoc,
    undoSau: st1.undoStack.length,
    redoTruoc,
    redoSau: st1.redoStack.length,
    cungThamChieu: st1.segments === segsTruoc,
    nhanHoanTac: st1.historyLabel,
    soLoiCapture: soLoiCapture - loiCaptureTruoc,
    bTimelineStart: seg('clipB')?.timelineStart ?? null,
    aDoDai: seg('clipA') ? r3(segmentDuration(seg('clipA')!)) : null,
  };
}

/** Chấm `i` đang vẽ ở đúng vị trí của đường trong store không (≤ 0,5 đơn vị viewBox). */
function chamKhopStore(): { khop: boolean; chiTiet: string } {
  const svg = svgSua();
  const d = duongA();
  if (!svg || !d) return { khop: false, chiTiet: `svg=${!!svg} duong=${JSON.stringify(d)}` };
  const hh = hinhHoc(svg);
  const cs = chamSua();
  if (cs.length !== d.length) return { khop: false, chiTiet: `${cs.length} chấm / ${d.length} điểm` };
  const sai = cs.map((c, k) => Math.max(Math.abs(c.cx.baseVal.value - hh.xVb(d[k].x)), Math.abs(c.cy.baseVal.value - hh.yVb(d[k].v))));
  return { khop: sai.every((s) => s <= 0.5), chiTiet: sai.map(r3).join(',') };
}

/** Toast mới xuất hiện trong khi chạy `viec` (host store — đúng cái ToastViewport vẽ). */
async function batToast<T>(viec: () => Promise<T>): Promise<{ kq: T; toast: Array<{ tone: string; text: string; trenManHinh: boolean }> }> {
  const daCo = new Set(useHostStore.getState().toasts.map((t: Toast) => t.id));
  const moi: Toast[] = [];
  const huy = useHostStore.subscribe((s) => {
    for (const t of s.toasts) if (!daCo.has(t.id) && !moi.some((m) => m.id === t.id)) moi.push(t);
  });
  let kq: T;
  try {
    kq = await viec();
    await ngu(300);
  } finally {
    huy();
  }
  const chu = document.body.innerText ?? '';
  return { kq, toast: moi.map((t) => ({ tone: t.tone, text: t.text, trenManHinh: chu.includes(t.text.slice(0, 40)) })) };
}

/** Clip (A hay B) nằm dưới giây thước `tl`, hay `null` (khe / ngoài track). */
function clipTai(tl: number) {
  for (const id of ['clipA', 'clipB']) {
    const s = seg(id);
    if (s && tl >= s.timelineStart && tl < s.timelineStart + segmentDuration(s)) return s;
  }
  return null;
}

/**
 * Phát từ giây thước `tuGiay` và lấy mẫu 100 ms trong `msThat`. Cùng khuôn chờ «đang phát THẬT» của `doTocDo.tsx`
 * (cú nhích khung đầu làm thẻ đứng 0,2–0,5 s sau seek) — chỉ mở cửa sổ đo khi nguồn trôi liên tục. Nguồn mong đợi
 * ở mỗi mốc lấy từ ánh xạ của CLIP DƯỚI ĐẦU ĐỌC (`giayNguonTaiThuoc`), nên cùng một phép đọc được cả lượt vắt qua
 * mối nối A → B (nguồn B không liền nguồn A: 8,5 s ≠ 8 s — thẻ không thể «chạy tiếp» mà đúng).
 */
/** Tốc độ thước THẤP NHẤT mà các phép «thước đi giờ thật» nhận (0,8…1,2×) — cửa sổ vắt mối nối dựng từ chính số này. */
const THUOC_TOI_THIEU = 0.8;

async function phatVaDo(msThat: number, tuGiay = 0, quaThuoc: number | null = null) {
  const st = useStore.getState();
  // Nhịp TRƯỚC mỗi cú ghi store (25/09 chiều): lượt treo chỉ còn nói được «đã tới dòng nào» qua cổng nhịp.
  baoNhip(`phat · dung + ve ${tuGiay} · ${pha}`);
  st.setIsPlaying(false);
  st.setCurrentTime(tuGiay);
  await ngu(300);
  baoNhip(`phat · setIsPlaying(true) · ${pha} · giu-tieng ${docGiuTieng().bat ? 'bat' : 'tat'}`);
  useStore.getState().setIsPlaying(true);
  const chay = await cho(() => { const v = video(); return !!v && !v.paused; }, 6_000, 20);
  baoNhip(`phat · the ${chay ? 'da chay' : 'CHUA chay sau 6 s'} · ${pha}`);
  let truoc = video()?.currentTime ?? 0;
  let lienTiep = 0;
  await cho(() => {
    const v = video();
    if (!v || v.seeking) { lienTiep = 0; return false; }
    const ct = v.currentTime;
    lienTiep = ct - truoc > 0.015 ? lienTiep + 1 : 0;
    truoc = ct;
    return lienTiep >= 3;
  }, 6_000, 50);
  const a = seg('clipA');
  const aKet = a ? a.timelineStart + segmentDuration(a) : NaN;
  const t0 = performance.now();
  const moc: Array<{ t: number; raf: number; an: boolean; tl: number; src: number | null; px: boolean; srcMong: number | null; clip: string | null; rate: number | null; rateMong: number | null; P: boolean; S: boolean; k: number; pcm: number | null; pcmRs: number }> = [];
  dangDo = { ten: pha, moc };
  /* ĐẾM rVFC CỦA THẺ ACTIVE (25/09 tối): lượt b29 đo thước ĐỨNG ngay sau nấc đầu tiên > 2× trong khi đồng hồ thẻ chạy
     đúng — chẩn đoán «WKWebView không gọi rVFC khi thẻ phát > 2×» (sửa: effect «THẺ CÂM KHUNG» của VideoPlayer). Số
     callback theo mốc (`k`, cộng dồn) cho lượt native kế XÁC NHẬN hay BÁC chẩn đoán ấy trực tiếp. Thẻ active đổi (lật
     khe ở mối nối) ⇒ mốc 100 ms kế gắn lại lên thẻ mới. */
  let soKhung = 0;
  let theDem: HTMLVideoElement | null = null;
  const doNay = dangDo; // hết cửa sổ (hay cửa sổ KẾ mở) ⇒ chuỗi callback của lượt này tự dừng
  /* KHUNG ĐÃ TRÌNH (26/09, làn F): mỗi callback rVFC ghi giờ trình dự kiến (ms từ t0) + `mediaTime` + URL của thẻ ⇒
     khoảng hở giữa hai khung trình (tệ nhất + p95) và sai số giờ nguồn so với quỹ đạo xin — xem `tomKhungTrinh`. */
  const khungTrinh: KhungTrinh[] = [];
  const chatTruoc = chatLuongThe(video());
  const ganDem = () => {
    const v = video();
    if (!v || v === theDem || typeof v.requestVideoFrameCallback !== 'function') return;
    theDem = v;
    const dem = (_bay: number, meta: VideoFrameCallbackMetadata) => {
      if (theDem !== v || dangDo !== doNay) return;
      soKhung += 1;
      if (khungTrinh.length < 2000) khungTrinh.push({ t: meta.expectedDisplayTime - t0, mt: meta.mediaTime, url: v.currentSrc });
      v.requestVideoFrameCallback(dem);
    };
    v.requestVideoFrameCallback(dem);
  };
  const lay = () => {
    ganDem();
    const v = video();
    const tl = useStore.getState().currentTime;
    const c = clipTai(tl);
    /* Thẻ phát BẢN DỰNG SẴN ⇒ đồng hồ thẻ là giây thước của clip (1×): quy ra giây NGUỒN tương đương để mọi phép «nguồn ≈
       ánh xạ đường» bên dưới đọc cùng một thứ cho cả hai đường. */
    const px = v ? thuocCuaProxy(v.currentSrc, v.currentTime) : null;
    const cPx = px ? seg(px.clip) : null;
    moc.push({
      t: Math.round(performance.now() - t0),
      raf: nhipRaf,
      an: document.visibilityState === 'hidden',
      tl: r3(tl),
      src: v ? r3(px && cPx ? giayNguonTaiThuoc(cPx, px.tl) : v.currentTime) : null,
      px: !!px,
      srcMong: c ? r3(giayNguonTaiThuoc(c, tl)) : null,
      clip: c ? c.id : null,
      rate: v ? v.playbackRate : null,
      rateMong: c ? r3(tocDoPhatTai(c, tl)) : null,
      P: v ? v.paused : true,
      S: v ? v.seeking : false,
      k: soKhung,
      // Tiếng nguồn 1× qua PCM (sau 3.5): giây nguồn PCM đang phát + số lần mở giọng — «tiếng nhảy» ở mối nối đọc từ đây.
      ...(() => { const d = sourceAudioDiagnostics(); return { pcm: d.sourceTime === null ? null : r3(d.sourceTime), pcmRs: d.restarts }; })(),
    });
  };
  lay();
  const nhip = setInterval(lay, 100);
  /* CỬA SỔ VẮT MỐI NỐI (`quaThuoc`, sau 2.9): đo tới khi thước QUA mốc ấy, trần = quãng thước còn lại ÷ THUOC_TOI_THIEU.
     Cửa sổ cố định cũ (2 s bắt đầu ~1,7 s trước mối) chỉ qua được mối khi thước ≥ 0,96× — chặt hơn chính ngưỡng 0,8× của
     phép nó phục vụ (b29c l2: thước 0,90× ĐẠT phép tốc độ mà ĐỎ hai phép «vắt qua / sau mối nối»). Thước chậm hơn 0,8× hay
     ĐỨNG ở mối vẫn không tới mốc trước trần ⇒ các phép ấy vẫn đỏ (đối chứng âm: `--kiem` trên biên nhận thước đứng). */
  const han = quaThuoc === null ? msThat : Math.max(msThat, ((quaThuoc - moc[0].tl) / THUOC_TOI_THIEU) * 1000);
  while (performance.now() - t0 < han) {
    await ngu(50);
    if (quaThuoc !== null && useStore.getState().currentTime >= quaThuoc) break;
  }
  clearInterval(nhip);
  lay();
  const chatSau = chatLuongThe(video());
  const hetMs = moc[moc.length - 1].t;
  useStore.getState().setIsPlaying(false);
  await ngu(200);
  const dau = moc[0];
  const cuoi = moc[moc.length - 1];
  const giayThat = (cuoi.t - dau.t) / 1000;
  const cDau = clipTai(dau.tl);
  const cCuoi = clipTai(cuoi.tl);
  /* Nguồn mong đợi đi hết cửa sổ — chỉ nghĩa khi đầu và cuối cùng một clip (lượt vắt mối nối đọc `lechMocMax`). */
  const nguonMong = cDau && cCuoi && cDau.id === cCuoi.id ? giayNguonTaiThuoc(cDau, cuoi.tl) - giayNguonTaiThuoc(cDau, dau.tl) : null;
  const rateThay = [...new Set(moc.map((m) => m.rate).filter((x): x is number => typeof x === 'number'))].sort((x, y) => x - y);
  /* Lệch nguồn ↔ ánh xạ tại TỪNG mốc (cùng một lúc đọc thước và thẻ). Bỏ mốc ở khe / trong ±0,15 s quanh mối nối
     (thẻ đổi khúc trong một nhịp — phần ấy là việc của `check:cut:phat:app`). */
  const lechMoc = moc
    .filter((m) => m.src !== null && m.srcMong !== null && !(Math.abs(m.tl - aKet) < 0.15))
    .map((m) => Math.abs((m.src as number) - (m.srcMong as number)));
  /* GIÁ MỖI NẤC (25/09): mỗi cú gán `playbackRate` trong cửa sổ đo — `ms` = ms đồng bộ của phép gán.
     `hutMs` (sau 3.1) = thẻ HỤT bao nhiêu so với nấc đã gán, quy ra ms ở nấc mới: (∫q dt − Δnguồn) / q, trên khoảng từ
     mốc cuối TRƯỚC cú gán tới mốc cuối trước cú gán KẾ (hay hết cửa sổ); q = nấc đã gán theo thời gian (bậc thang từ
     `moc[0].rate` qua MỌI cú gán). Các khoảng nối liền nhau ⇒ cộng được. `null` = cú gán kế rơi trong cùng khoảng 100 ms
     (phần ấy tính vào khoảng của nấc kế) hay khoảng vắt mối nối (nguồn hai clip không trừ nhau được).
     `dungMs` = KHOẢNG LẤY MẪU, không phải thời gian thẻ đứng: từ lúc gán tới mốc 100 ms đầu tiên mà nguồn đã tiến (> 5 ms)
     so với mốc cuối trước lúc gán (biên nhận 3.0: @527 → 25 chỉ vì mốc kế ở 552). Giữ khoá cho biên nhận cũ.
     Cùng cửa sổ, cùng phép đọc cho lượt ramp và lượt tốc độ hằng. */
  const tHet = t0 + (cuoi?.t ?? 0) + 1;
  const ganRate = soRate.filter((r) => r.loai === 'gan' && r.vai === 'active' && r.t >= t0 && r.t <= tHet);
  /** ∫q dt (giây nguồn) trên [a, b] ms của cửa sổ — q bậc thang theo các cú gán. */
  const tichQ = (a: number, b: number) => {
    let q = dau.rate ?? 1;
    let tu = a;
    let s = 0;
    for (const r of ganRate) {
      const tc = r.t - t0;
      if (tc >= b) break;
      if (tc > a) { s += q * (tc - tu); tu = tc; }
      q = r.v;
    }
    return (s + q * (b - tu)) / 1000;
  };
  const doiRate = ganRate.slice(0, 40).map((r, i) => {
    const tc = r.t - t0;
    const truocGan = [...moc].reverse().find((m) => m.t <= tc && m.src !== null);
    const tien = truocGan ? moc.find((m) => m.t > tc && m.src !== null && (m.src as number) > (truocGan.src as number) + 0.005) : undefined;
    const tKe = i + 1 < ganRate.length ? ganRate[i + 1].t - t0 : Infinity;
    const cuoiKhoang = [...moc].reverse().find((m) => m.t > tc && m.t <= tKe && m.src !== null);
    const hutMs = truocGan && cuoiKhoang && truocGan.clip === cuoiKhoang.clip
      ? Math.round(((tichQ(truocGan.t, cuoiKhoang.t) - ((cuoiKhoang.src as number) - (truocGan.src as number))) / r.v) * 1000)
      : null;
    return { t: Math.round(tc), v: r3(r.v), ms: r.ms ?? null, hutMs, dungMs: tien ? Math.round(tien.t - tc) : null };
  });
  const suKienRate = soRate.filter((r) => r.loai === 'su-kien' && r.vai === 'active' && r.t >= t0 && r.t <= tHet).length;
  dangDo = null;
  return {
    tuGiay: r3(tuGiay),
    chay,
    giayThat: r3(giayThat),
    dThuoc: r3(cuoi.tl - dau.tl),
    dNguon: dau.src !== null && cuoi.src !== null ? r3(cuoi.src - dau.src) : null,
    dNguonMong: nguonMong === null ? null : r3(nguonMong),
    lechMocMax: lechMoc.length ? r3(Math.max(...lechMoc)) : null,
    soMocDo: lechMoc.length,
    soMocDung: moc.filter((m) => m.P).length,
    rateThay,
    aKet: r3(aKet),
    bDau: seg('clipB')?.timelineStart ?? null,
    clipDau: cDau?.id ?? null,
    clipCuoi: cCuoi?.id ?? null,
    doiRate,
    suKienRate,
    khungRvfc: cuoi.k - dau.k,
    trinh: tomKhungTrinh(khungTrinh, hetMs),
    /* Chỗ đỗ của khe rỗi (`doSeek`/`doCb`) xảy ra TRƯỚC cửa sổ (lúc đặt thước) — lấy lùi 8 s cho riêng hai loại ấy. */
    lat: soLat.filter((e) => e.t >= t0 - ('doSeek' in e || 'doCb' in e ? 8000 : 1000) && e.t <= t0 + hetMs + 50).slice(0, 60)
      .map((e) => ({ ...e, t: Math.round(e.t - t0) })),
    /* Bộ hợp thành tự đếm (không qua luồng chính) — đối chứng cho rVFC; thẻ đổi giữa cửa sổ (lật khe) ⇒ hai số khác thẻ. */
    chatLuong: { truoc: chatTruoc, sau: chatSau },
    moc,
  };
}

interface KhungTrinh { t: number; mt: number; url: string }

const thuocCuaProxy = (url: string, mt: number) => thuocCuaBanDung(url, mt, useStore.getState().segments);

/** `getVideoPlaybackQuality()` của thẻ: [tổng khung, khung rơi] — thiếu API ⇒ null (phép vắng thì nói vắng). */
function chatLuongThe(v: HTMLVideoElement | null): [number, number] | null {
  const f = (v as unknown as { getVideoPlaybackQuality?: () => { totalVideoFrames: number; droppedVideoFrames: number } } | null)?.getVideoPlaybackQuality;
  if (!v || typeof f !== 'function') return null;
  try { const q = f.call(v); return [q.totalVideoFrames, q.droppedVideoFrames]; } catch { return null; }
}

/** Giây THƯỚC của khung `mediaTime` trên thẻ `url`: bản dựng sẵn của clip ramp ⇒ tuyến tính (`thuocCuaProxy`); nguồn gốc ⇒
    clip A/B nào chứa giây nguồn ấy (hai cửa sổ nguồn không chồng: A 0→8, B 8,5→10). */
function thuocCuaKhung(url: string, mt: number): { tl: number; clip: string } | null {
  const px = thuocCuaProxy(url, mt);
  if (px) return px;
  for (const id of ['clipA', 'clipB']) {
    const s = seg(id);
    if (s && mt >= s.startTime - 0.02 && mt < s.endTime + 0.02) return { tl: giayThuocTaiNguon(s, mt), clip: id };
  }
  return null;
}

const phanVi = (xs: number[], p: number): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
};

/**
 * TRÌNH KHUNG CỦA MỘT CỬA SỔ (26/09, làn F) — thứ thước không nói được:
 *   · `hoMs` = khoảng hở giữa hai khung ĐÃ TRÌNH liên tiếp (kể cả từ mở cửa sổ tới khung đầu và từ khung cuối tới hết
 *     cửa sổ — thẻ câm khung cả đoạn > 2× là MỘT khoảng hở dài, không phải «không có mẫu»). Tệ nhất + p95.
 *   · `sai` = quỹ đạo: khung đầu neo (giờ trình, giây thước của khung); khung sau MONG ở giây thước neo + giờ thật đã trôi.
 *     `saiMs` = (giây thước của khung − giây thước mong) × 1000 — âm = hình TRỄ giờ thật. `saiNguon` = cùng phép bằng giây
 *     NGUỒN (giây nguồn của khung − ánh xạ đường tại giây thước mong).
 * rVFC là khung WebKit giao qua `AVPlayerItemVideoOutput`, không phải ảnh chụp màn hình — `chatLuong` là đối chứng của bộ
 * hợp thành.
 */
function tomKhungTrinh(khung: KhungTrinh[], hetMs: number) {
  const ts = khung.map((k) => k.t).filter((t) => t >= 0 && t <= hetMs + 50);
  const moc = [0, ...ts, hetMs];
  const ho = moc.slice(1).map((t, i) => t - moc[i]).filter((d) => d >= 0);
  const anh = khung.map((k) => ({ k, a: thuocCuaKhung(k.url, k.mt) })).filter((x) => x.a !== null) as Array<{ k: KhungTrinh; a: { tl: number; clip: string } }>;
  const neo = anh[0];
  const saiMs: number[] = [];
  const saiNguon: number[] = [];
  for (const { k, a } of anh) {
    const tlMong = neo.a.tl + (k.t - neo.k.t) / 1000;
    saiMs.push((a.tl - tlMong) * 1000);
    const c = clipTai(tlMong);
    const cKhung = seg(a.clip);
    if (c && cKhung) saiNguon.push(giayNguonTaiThuoc(cKhung, a.tl) - giayNguonTaiThuoc(c, tlMong));
  }
  const tuyet = saiMs.map(Math.abs);
  /* THEO CLIP + MỐI NỐI (26/09, lượt native đầu): cú lật khe ở mối nối là giá của MỌI mối nối (`play()` thẻ đỗ sẵn 100–290 ms,
     `BAY-FAST-CUT.md` §D), không phải của đường tốc độ ⇒ tách: hở/sai TRONG từng clip (clip đầu cửa sổ tính cả hở từ lúc mở
     cửa sổ), và ở chỗ khung đổi clip: hở + BƯỚC sai (= trễ cú lật để lại, thước không đuổi). */
  const nhom = new Map<string, number[]>();
  anh.forEach((x, i) => nhom.set(x.a.clip, [...(nhom.get(x.a.clip) ?? []), i]));
  const theoClip: Record<string, { soKhung: number; hoMaxMs: number | null; hoP95Ms: number | null; saiMaxMs: number | null }> = {};
  for (const [clip, idx] of nhom) {
    const hoC = idx.slice(1).map((j, n) => anh[j].k.t - anh[idx[n]].k.t);
    if (idx[0] === 0) hoC.unshift(Math.max(0, anh[0].k.t));
    const sC = idx.map((j) => Math.abs(saiMs[j]));
    theoClip[clip] = {
      soKhung: idx.length,
      hoMaxMs: hoC.length ? Math.round(Math.max(...hoC)) : null,
      hoP95Ms: hoC.length ? Math.round(phanVi(hoC, 0.95) as number) : null,
      saiMaxMs: sC.length ? Math.round(Math.max(...sC)) : null,
    };
  }
  const moiNoi = anh.slice(1).flatMap((x, n) => (x.a.clip === anh[n].a.clip ? [] : [{
    tu: anh[n].a.clip, den: x.a.clip, hoMs: Math.round(x.k.t - anh[n].k.t), buocSaiMs: Math.round(saiMs[n + 1] - saiMs[n]),
  }]));
  /* SAU MỐI NỐI (sau 3.5, làn FP): hở tệ nhất từ khung ra cuối tới hết cửa sổ (cú lật + đoạn clip kế lắng) và sai quỹ đạo
     ĐÃ LẮNG = trung vị `saiMs` của các khung clip kế từ 400 ms sau khung đầu của nó — thời gian mất ở mối nối mà hình KHÔNG đuổi
     lại (âm = hình trễ giờ thật). Trung vị/p95 một mình giấu đúng cú kẹt này. */
  const iKe = moiNoi.length ? anh.findIndex((x, i) => i > 0 && x.a.clip !== anh[i - 1].a.clip) : -1;
  const sauMoiNoi = iKe > 0 ? (() => {
    const hoS = anh.slice(iKe - 1).map((x, n, a) => (n ? x.k.t - a[n - 1].k.t : 0)).slice(1);
    hoS.push(Math.max(0, hetMs - anh[anh.length - 1].k.t));
    const lang = anh.map((x, i) => ({ x, i })).filter(({ x, i }) => i >= iKe && x.a.clip === anh[iKe].a.clip && x.k.t >= anh[iKe].k.t + 400).map(({ i }) => saiMs[i]);
    return { hoMaxMs: Math.round(Math.max(...hoS)), saiLangMs: lang.length ? Math.round(phanVi(lang, 0.5) as number) : null, soKhungLang: lang.length };
  })() : null;
  /* KHUNG CẮT BỎ (sau 3.5): khung đã trình trong cửa sổ mà (thẻ, giây nguồn) không thuộc clip nào — vd phần nguồn 8→8,5 s
     giữa A và B, hay quá đuôi A. Phải là 0: một khung như thế là người xem thấy cảnh không có trong bản dựng. */
  const khungNgoai = khung.filter((k) => k.t >= 0 && k.t <= hetMs + 50 && thuocCuaKhung(k.url, k.mt) === null)
    .slice(0, 8).map((k) => [Math.round(k.t), r3(k.mt)]);
  return {
    theoClip,
    moiNoi,
    sauMoiNoi,
    khungNgoai,
    soKhung: ts.length,
    hoMaxMs: ho.length ? Math.round(Math.max(...ho)) : null,
    hoP95Ms: ho.length ? Math.round(phanVi(ho, 0.95) as number) : null,
    hoTren60: ho.filter((d) => d > 60).length,
    saiMaxMs: tuyet.length ? Math.round(Math.max(...tuyet)) : null,
    saiP95Ms: tuyet.length ? Math.round(phanVi(tuyet, 0.95) as number) : null,
    saiCuoiMs: saiMs.length ? Math.round(saiMs[saiMs.length - 1]) : null,
    saiNguonMax: saiNguon.length ? r3(Math.max(...saiNguon.map(Math.abs))) : null,
    proxy: khung.some((k) => thuocCuaProxy(k.url, k.mt) !== null),
    /* Mẫu thưa cho biên nhận: (ms trình, giây thước khung, sai ms). */
    mau: anh.filter((_, i) => i % 4 === 0).slice(0, 60).map(({ k, a }) => [Math.round(k.t), r3(a.tl), Math.round((a.tl - (neo.a.tl + (k.t - neo.k.t) / 1000)) * 1000)]),
  };
}

/** Chờ bản dựng sẵn của clip A rời trạng thái «đang» (trần 20 s) — nộp trạng thái, ms chờ, ms dựng, lỗi. */
async function choBanDung() {
  const t = performance.now();
  await cho(() => { const tt = trangThaiBanDung('clipA'); return tt === 'xong' || tt === 'hong'; }, 20_000, 50);
  await khung(3);
  return { ...soBanDung('clipA'), msCho: Math.round(performance.now() - t) };
}

/** Nhấp đúp THẬT (sự kiện `dblclick` ở toạ độ client) vào phần tử mà WebKit trả ở toạ độ ấy. */
function nhapDup(p: Diem): Element | null {
  const el = document.elementFromPoint(p.x, p.y);
  el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, composed: true, detail: 2, clientX: p.x, clientY: p.y, button: 0 }));
  return el;
}

export async function chayDoTocDoRamp(): Promise<void> {
  const core = await tauriCore();
  /* NỘP ĐÚNG MỘT LẦN: `tu_kiem_ket_qua` ghi file rồi thoát app — đường thường và đồng hồ dự phòng của hạn trang không
     được nộp chồng nhau. */
  let daNop = false;
  const nop = async (kq: unknown): Promise<void> => {
    if (daNop) return;
    daNop = true;
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[TOCDO-RAMP] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  const loiCuaSo: string[] = [];
  const moiTruong = () => ({ url: location.href, dpr: window.devicePixelRatio, rong: window.innerWidth, cao: window.innerHeight });
  /** Dấu `het-gio-trang` + pha đang chạy + mẫu dở của lượt phát đang đo (nếu có). */
  const danhDauHetGio = (duPhong: boolean) => {
    const sau = Math.round(performance.now());
    buoc.hetGioTrang = { dau: 'het-gio-trang', pha, sauMs: sau, hanMs: hanTrang, duPhong, dangDo };
    buoc.loi = `het-gio-trang: trang dừng ở pha «${pha}» lúc ${(sau / 1000).toFixed(1)} s (hạn trang ${(hanTrang / 1000).toFixed(0)} s)`
      + `${duPhong ? ' — đồng hồ dự phòng: kịch bản kẹt ở một lời hứa không qua `ngu`' : ''} — nộp phần đã đo`;
    buoc.nhipGiay = nhipGiay;
    buoc.loiCuaSo = loiCuaSo;
    buoc.soPlay = soPlay;
    baoNhip(`HET-GIO-TRANG pha ${pha}`);
  };
  requestAnimationFrame(demRaf);
  bocRate();
  bocPlay();
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as Array<{ nhanh: string; path: string; nhipTim?: string; hanTrangMs?: number; giuTieng?: boolean; doXacNhan?: number; caoDoBo?: boolean }>) : [];
    const fx = ds[0];
    urlNhipTim = fx?.nhipTim ?? '';
    if (typeof fx?.hanTrangMs === 'number' && fx.hanTrangMs > 10_000) hanTrang = fx.hanTrangMs;
    // A/B thẻ «giữ đường tiếng» (N72) cho CẢ lượt — cùng khoá `giuTieng` của `doHieuSuat.tsx`; vắng ⇒ mặc định bản phát hành.
    if (typeof fx?.giuTieng === 'boolean') datGiuTieng(fx.giuTieng);
    buoc.giuTieng = { khai: typeof fx?.giuTieng === 'boolean' ? fx.giuTieng : null, bat: docGiuTieng().bat };
    // XÁC NHẬN CHỖ ĐỖ (sau 3.5, `--doxacnhan=0|1|2`) — A/B trên CÙNG bản dựng; vắng ⇒ mặc định bản dựng.
    if (fx?.doXacNhan === 0 || fx?.doXacNhan === 1 || fx?.doXacNhan === 2) datCheDoXacNhanDo(fx.doXacNhan);
    buoc.doXacNhan = fx?.doXacNhan ?? null;
    if (typeof fx?.caoDoBo === 'boolean') datCaoDoBo(fx.caoDoBo); // cao độ lúc bò (`--caodobo=0|1`)
    buoc.caoDoBo = fx?.caoDoBo ?? null;
    batNhipGiay();
    vaoPha('cau-hinh');
    /* Dự phòng: kịch bản kẹt ở một lời hứa KHÔNG đi qua `ngu` (IPC, nạp nguồn…) thì `ngu` không bao giờ được hỏi — đồng
       hồ này nộp phần đã đo 3 s sau hạn, vẫn trước hạn Rust. */
    setTimeout(() => {
      if (daNop) return;
      danhDauHetGio(true);
      void nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: moiTruong() });
    }, Math.max(0, hanTrang - performance.now()) + 3_000);
    if (!fx?.path) throw new Error('SKY_SELFTEST_FIXTURE cần `path`');

    window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message} @ ${String((e.error as Error | undefined)?.stack ?? '').split('\n').slice(0, 6).join(' ⏎ ')}`));
    window.addEventListener('unhandledrejection', (e) => loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));

    /* ── mount <App> THẬT, dưới StrictMode như main.tsx ── */
    vaoPha('mount');
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);
    buoc.soPhanTu = host.querySelectorAll('*').length;
    buoc.uiZoom = getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom').trim() || '1';
    buoc.ngonNgu = getLang();
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    await ngu(1_200);

    /* ── nạp fixture qua ĐÚNG cửa thả file; đặt A (nguồn 0→8) + B KỀ (nguồn 8,5→10) ── */
    vaoPha('nap');
    useStore.getState().clearAll();
    loadSourcePathIntoCut(fx.path);
    const coNguon = await cho(() => useStore.getState().sources.length > 0 && useStore.getState().probe !== null, 15_000, 150);
    if (!coNguon) throw new Error(`fixture không vào được store Cut sau 15 s (lỗi cửa sổ: ${loiCuaSo.join(' | ') || 'không'})`);
    const d = useStore.getState().probe?.durationSec ?? 0;
    buoc.doDaiNguon = r2(d);
    buoc.fpsNguon = useStore.getState().probe?.video?.fps ?? null; // một khung nguồn — trần «sai đã lắng» của mối nối (người lái)
    if (d < 9.9) throw new Error(`fixture ${r2(d)} s — cần ≥ 10 s cho A 0→8 + B 8,5→10`);
    await ngu(400);
    if (!useStore.getState().mainTrackMagnet) useStore.getState().toggleMainTrackMagnet();
    useStore.getState().setSegments([
      { id: 'clipA', startTime: 0, endTime: 8, timelineStart: 0, tag: 'A', isRetained: true },
      // Nguồn B KHÔNG liền nguồn A (8,5 ≠ 8) — lượt phát vắt mối nối phải thấy thẻ đổi khúc, không «chạy tiếp».
      { id: 'clipB', startTime: 8.5, endTime: 10, timelineStart: 8, tag: 'B', isRetained: true },
    ]);
    useStore.getState().setSelectedSegmentId('clipA');
    const coChon = await cho(() => document.querySelector('select[data-clip-toc-do-duong]') !== null, 8_000, 100);
    buoc.batDau = {
      coBoChon: coChon,
      coVideo: video() !== null,
      bTimelineStart: seg('clipB')?.timelineStart ?? null,
      nam: useStore.getState().mainTrackMagnet,
    };
    if (!coChon) throw new Error('bảng clip không bày bộ chọn «Đường tốc độ» sau khi chọn clip A');

    /* ── 1 · «Tuỳ chỉnh» qua <select> thật ── */
    vaoPha('1-tuychinh');
    {
      const chon = document.querySelector<HTMLSelectElement>('select[data-clip-toc-do-duong]')!;
      chon.scrollIntoView({ block: 'center' });
      const undo0 = useStore.getState().undoStack.length;
      chon.value = 'custom';
      chon.dispatchEvent(new Event('change', { bubbles: true }));
      await cho(() => chamSua().length > 0, 5_000, 50);
      await khung(3);
      buoc.tuyChinh = {
        duong: duongA(),
        soCham: chamSua().length,
        giaTriBoChon: chon.value,
        undoThem: useStore.getState().undoStack.length - undo0,
        nhanHoanTac: useStore.getState().historyLabel,
        bTimelineStart: seg('clipB')?.timelineStart ?? null,
        aDoDai: seg('clipA') ? r3(segmentDuration(seg('clipA')!)) : null,
        tbMong: duongA() ? r3(tbDuong(duongA()!)) : null,
        chamKhop: chamKhopStore(),
        nhanCham: chamSua()[1]?.getAttribute('aria-label') ?? null,
      };
    }

    /* ── 2 · KÉO chấm giữa (0,5 · 0,5×) → (0,3 · 2×), nam châm BẬT ── */
    vaoPha('2-keo');
    {
      const k = await keoCham(1, { x: 0.3, v: 2 });
      const sau = duongA();
      const st = useStore.getState();
      st.undo();
      await khung(2);
      const sauUndo = { duong: duongA(), chamKhop: chamKhopStore() };
      useStore.getState().redo();
      await khung(2);
      const sauRedo = { duong: duongA(), chamKhop: chamKhopStore() };
      buoc.keo = { ...k, undoMotLan: sauUndo, redoMotLan: sauRedo, duongSauKeo: sau };
    }

    /* ── 2b · nhấp đúp THẬT: lên đường ở x 0,7 ⇒ thêm chấm (1 bước); lên chấm mới ⇒ bỏ (1 bước), về đúng đường cũ ── */
    vaoPha('2b-nhapdup');
    {
      const svg = svgSua();
      const d0 = duongA();
      if (svg && d0) {
        svg.scrollIntoView({ block: 'center' });
        await khung(3);
        const hh = hinhHoc(svg);
        const pThem = quaCtm(svg, hh.xVb(0.7), hh.yVb(tocDoTaiX(d0, 0.7)));
        const u0 = useStore.getState().undoStack.length;
        const elThem = pThem ? nhapDup(pThem) : null;
        await khung(3);
        const dThem = duongA();
        const them = {
          trung: moTaPhanTu(elThem),
          trongSvg: !!elThem && svg.contains(elThem),
          duong: dThem,
          soCham: chamSua().length,
          undoThem: useStore.getState().undoStack.length - u0,
          chamKhop: chamKhopStore(),
        };
        const iMoi = (dThem ?? []).findIndex((p) => Math.abs(p.x - 0.7) < 0.02);
        const cMoi = iMoi >= 0 ? chamSua()[iMoi] : undefined;
        const pBo = cMoi ? quaCtm(svgSua()!, cMoi.cx.baseVal.value, cMoi.cy.baseVal.value) : null;
        const u1 = useStore.getState().undoStack.length;
        const elBo = pBo ? nhapDup(pBo) : null;
        await khung(3);
        const bo = {
          trung: moTaPhanTu(elBo),
          trungChamMoi: !!cMoi && elBo === cMoi,
          duong: duongA(),
          veDuongCu: JSON.stringify(duongA()) === JSON.stringify(d0),
          soCham: chamSua().length,
          undoThem: useStore.getState().undoStack.length - u1,
        };
        buoc.nhapDup = { duongTruoc: d0, them, bo };
      } else {
        buoc.nhapDup = { loi: `không thấy đồ thị (svg=${!!svg}) hay đường (${JSON.stringify(d0)})` };
      }
    }

    /* ── 3 · Nam châm TẮT: kéo XUỐNG 0,25× (lấn B) ⇒ từ chối; kéo LÊN 3× (ngắn lại) ⇒ nhận ── */
    vaoPha('3-vacham');
    {
      if (useStore.getState().mainTrackMagnet) useStore.getState().toggleMainTrackMagnet();
      await khung(2);
      const khoa = 'Magnet is off, so this speed ramp would run {sec} into the next clip. Nothing was changed - make room after the clip or turn Magnet on.';
      const mau = translate(getLang(), khoa);
      const { kq: tuChoi, toast } = await batToast(() => keoCham(1, { x: 0.3, v: 0.25 }));
      buoc.vaCham = {
        nam: useStore.getState().mainTrackMagnet,
        ...tuChoi,
        toast,
        dauLoiMong: mau.split('{sec}')[0],
        coBanDich: getLang() === 'en' || mau !== khoa,
        chamKhopSauTuChoi: chamKhopStore(),
      };
      const doiChung = await keoCham(1, { x: 0.3, v: 3 });
      buoc.doiChung = { nam: useStore.getState().mainTrackMagnet, ...doiChung, chamKhop: chamKhopStore() };
    }

    /* ── 4 · phát clip ramp từ 0 (nam châm vẫn tắt, B cách A một khe — cửa sổ đo nằm trọn trong A) ── */
    vaoPha('4-phat');
    {
      await ngu(300);
      /* BẢN DỰNG SẴN (26/09, làn F): chờ bản của đường vừa sửa (trạng thái THẬT, trần 20 s), đo; rồi A/B cùng lượt: tắt việc
         dùng bản dựng ⇒ đường cũ (đổi nấc `playbackRate`) trên CÙNG clip, cùng cửa sổ. */
      buoc.banDung = await choBanDung();
      buoc.phat = await phatVaDo(1_500);
      datDungBanDung(false);
      await ngu(300);
      vaoPha('4-phat-cu');
      buoc.phatCu = await phatVaDo(1_500);
      datDungBanDung(true);
    }

    /* ── 4c · ĐỐI CHỨNG DƯƠNG: CÙNG clip A, CÙNG `phatVaDo`, tốc độ HẰNG 1× rồi 2× — rồi trả đường ramp ──────────────
       Nam châm BẬT trước khi đổi tốc độ: A 1× dài 8 s, mà nam châm tắt thì tốc độ hằng không bị chặn va chạm ⇒ A sẽ đè
       B. Bật thì B dồn theo A; trả đường ramp (nam châm vẫn bật) ⇒ B lại khít đuôi A — đúng tiền đề của 4b. */
    vaoPha('4c-doichung');
    {
      const cu = seg('clipA')?.tocDo;
      if (!useStore.getState().mainTrackMagnet) useStore.getState().toggleMainTrackMagnet();
      useStore.getState().setSegmentTocDo('clipA', null);
      await ngu(300);
      vaoPha('4c-doichung-1x');
      const mot = await phatVaDo(1_500);
      useStore.getState().setSegmentTocDo('clipA', { rate: 2, giuCaoDo: cu?.giuCaoDo !== false });
      await ngu(300);
      vaoPha('4c-doichung-2x');
      const hai = await phatVaDo(1_500);
      /* 3× hằng (25/09 tối): nấc > 2× KHÔNG có đường — tách «thước đứng khi thẻ > 2×» khỏi mọi thứ riêng của ramp. */
      useStore.getState().setSegmentTocDo('clipA', { rate: 3, giuCaoDo: cu?.giuCaoDo !== false });
      await ngu(300);
      vaoPha('4c-doichung-3x');
      const ba = await phatVaDo(1_500);
      if (cu) useStore.getState().setSegmentTocDo('clipA', { rate: cu.rate, giuCaoDo: cu.giuCaoDo, ...(cu.duong ? { duong: cu.duong } : {}) });
      await ngu(300);
      buoc.doiChungTocDo = { mot, hai, ba, traDuong: JSON.stringify(duongA()) === JSON.stringify(cu?.duong ?? null), duong: duongA() };
    }

    /* ── 4b · bật nam châm (B dồn khít đuôi A) rồi phát VẮT mối nối A(ramp) → B ── */
    vaoPha('4b-phatmoinoi');
    {
      if (!useStore.getState().mainTrackMagnet) useStore.getState().toggleMainTrackMagnet();
      await ngu(300);
      const a = seg('clipA');
      const aKet = a ? a.timelineStart + segmentDuration(a) : 0;
      /* Bắt đầu 1,8 s trước mối nối: khởi động của thẻ (0,3–1,2 s đo ở `doTocDo`) vẫn để cửa sổ mở TRƯỚC mối nối. Đo tới
         khi thước qua mối 1,2 s (sau 3.5: đủ cho clip B LẮNG — `sauMoiNoi`; bản trước 0,45 s chỉ thấy mẫu đầu) — trần theo
         THUOC_TOI_THIEU; đuôi B (1,5 s) còn xa. */
      buoc.banDungMoiNoi = await choBanDung();
      buoc.phatMoiNoi = await phatVaDo(2_000, Math.max(0, aKet - 1.8), aKet + 1.2);
      datDungBanDung(false);
      await ngu(300);
      vaoPha('4b-phatmoinoi-cu');
      buoc.phatMoiNoiCu = await phatVaDo(2_000, Math.max(0, aKet - 1.8), aKet + 1.2);
      datDungBanDung(true);
    }
  } catch (e) {
    if (e instanceof HetGioTrang) danhDauHetGio(false);
    else buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  }
  vaoPha('nop');
  buoc.loiCuaSo = loiCuaSo;
  buoc.nhipGiay = nhipGiay;
  buoc.soPlay = soPlay;
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: moiTruong() });
}
