/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * MŨI DO-4 · «KHỰNG TAY» — ĐO CÚ KÉO THANH TRƯỢT ZOOM THÀNH SỐ (09/09, trong WKWebView THẬT)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss: «kéo chỉnh slider zoom in zoom out … bị KHỰNG TAY khi kéo».
 *
 * «Khựng tay» KHÁC «ảnh về chậm». Nó nói: nút không đuổi kịp ngón tay — tức LUỒNG CHÍNH bị chặn
 * NGAY TRONG lúc kéo. This page reduces it to three numbers, all measured without asking a single
 * line of `zoom.ts` (§C-47 of `docs/BAY-FAST-CUT.md`):
 *
 *   ① KHE rAF DÀI NHẤT trong cửa sổ kéo — bao lâu màn hình KHÔNG được vẽ lại. Nút là một
 *      `<input type=range>` do trình duyệt vẽ, nên nó không thể nhích trong khe ấy. Đây chính là
 *      «khựng», đơn vị mili-giây.
 *   ② QUÃNG TRƯỢT CỦA NGÓN TAY trong khe ấy, tính bằng PIXEL trên rãnh: ngón tay đi đều
 *      `rộng_rãnh / thời_gian_kéo` px mỗi ms, nên `khe × tốc độ` là khoảng cách mắt thấy nút bị
 *      bỏ lại. Rãnh và thời gian là số ĐO ĐƯỢC (DOM + đồng hồ tường), không phải công thức của app.
 *   ③ THỜI GIAN CHẶN của MỘT sự kiện `input` — bấm giờ quanh `dispatchEvent`. React 18 coi
 *      `input` là sự kiện RỜI RẠC nên nó xả (flush) đồng bộ ngay trong lời gọi ấy: con số này
 *      chính là «cả cây Timeline dựng lại tốn bao lâu, tính trên MỘT lần nhích tay».
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO PHẢI MOUNT `<Timeline>` THẬT, KHÔNG PHẢI `<Filmstrip>` NHƯ `do-mat`
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Giả thuyết đang xét là «ghi store → dựng lại CẢ CÂY Timeline → mới tới lượt nút». Một bàn đo
 * chỉ có `<Filmstrip>` không có cây ấy, nên nó không thể trả lời được câu hỏi. Ở đây là
 * `<Timeline>` THẬT + `useStore` THẬT + `thumbnailService` THẬT + `asset://` THẬT.
 *
 * Trang nằm ngoài `src/` (Vite dev phục vụ `/scripts/tukiem/…` và biến đổi cả `.tsx`), nên KHÔNG
 * phải thêm một dòng nào vào `main.tsx` — cùng cách `do-mat.html` đã làm.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * POSITIVE CONTROLS — A ZERO IN ANY OF THEM DISCARDS THE RUN (§C-39 of `docs/BAY-NATIVE.md`)
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 *   PC-1 NHỊP RẢNH: đếm SONG SONG `requestAnimationFrame` và một vòng `setTimeout(16)` trong 1 s
 *        đứng yên. rAF = 0 ⇒ cửa sổ không được composite ⇒ mọi số ① vô nghĩa. Hai số lệch quá
 *        25 % cũng là chữ ký ấy.
 *   PC-2 MÁY ĐO CÓ NHẠY KHÔNG: chèn một vòng bận 300 ms. Cả hai bộ đếm phải tụt VÀ khe rAF phải
 *        bắt được ≥ 250 ms. Không bắt được ⇒ máy đo mù với đúng thứ nó sinh ra để đo.
 *   PC-3 CÚ KÉO CÓ THẬT KHÔNG: sau lượt kéo, `timelineZoom` phải đổi VÀ bề rộng thẻ clip đọc từ
 *        DOM (`getBoundingClientRect`) phải đổi. Không đổi ⇒ ta vừa đo một cú kéo không tới đâu.
 *   PC-4 CÓ THẬT LÀ ĐANG DỰNG CÂY KHÔNG: đếm số lượt vẽ của `<Timeline>` bằng `MutationObserver`
 *        trên chính DOM của nó — 0 lượt mà zoom vẫn đổi là chữ ký của một phép đo hỏng.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * GIỚI HẠN, NÓI THẲNG
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Sự kiện `input` ở đây do script bắn (`dispatchEvent`), không phải do WebKit sinh từ pointer
 * thật — sự kiện KHÔNG tin cậy không kích hoạt hành vi mặc định của `<input type=range>`. Nên
 * trang tự gán `value` qua setter NGUYÊN THUỶ của `HTMLInputElement.prototype` rồi mới bắn, đúng
 * cách bộ theo dõi giá trị của React nhận ra một cú đổi. Cái KHÔNG mô phỏng được: WebKit gộp
 * `pointermove` (một cú kéo thật bắn nhiều nhất một `input` mỗi khung hình). Nên trang cũng bắn
 * ĐÚNG MỘT `input` mỗi khung — nếu bắn dày hơn thì mọi khe rAF đều dài, và đó là số về BÀN ĐO.
 */
import type { ReactElement } from 'react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { CutWorkspace } from '../../src/cut/CutWorkspace';
import { Timeline } from '../../src/cut/components/Timeline/Timeline';
import { useStore } from '../../src/cut/store/useStore';
import { initUiScale } from '../../src/lib/uiScale';
import type { ProbeResult } from '../../src/cut/core/types';
import '../../src/index.css';

/* ══ DÀN CẢNH ════════════════════════════════════════════════════════════════════════════════ */

/** Bề rộng sân — xấp xỉ pane timeline trên màn 1440. */
const RONG_SAN_PX = 1400;
const CAO_SAN_PX = 460;
/**
 * Số lần bổ đôi mỗi thanh nguồn ⇒ 2^n clip mỗi nguồn. 3 ⇒ 8 clip × 5 nguồn = 40 clip.
 *
 * VÌ SAO PHẢI NHIỀU CLIP: `<Timeline>` ảo hoá theo cửa sổ nhìn, nên ca NẶNG là ca ZOOM XA — lúc
 * ấy mọi thẻ cùng nằm trên màn. Sàn của thanh trượt (`daiThanhZoom`) chính là mức «vừa khung»,
 * tức mức mà TẤT CẢ clip đều hiện. Một dàn cảnh ít clip sẽ đo trượt đúng cái đầu nặng ấy.
 */
const SO_VONG_BO = (() => {
  const q = Number(new URLSearchParams(window.location.search).get('vongbo'));
  return Number.isFinite(q) && q >= 1 && q <= 6 ? Math.round(q) : 3;
})();
/**
 * SỐ KHỐI TRÊN LANE AUDIO cho lượt D — lấp khoảng trống «không có dải nhạc» đã khai 09/09 sáng.
 *
 * TÁM, không phải một: lane Audio của Boss là lane TIẾNG TÁCH RA, tức mỗi clip một khối. Tám là
 * một lane thật sự có việc mà vẫn dưới trần LRU 48 của `khoBaoHinh` (`songService.ts`), nên nếu
 * có tính lại thì đó KHÔNG phải vì cache bị đuổi — nó là một biến số đã bị loại trừ trước khi đo.
 */
const SO_BED = 8;
/** Zoom đứng yên trước khi kéo, và hai đầu của cú kéo. Nằm gọn trong `[sàn … 154]`. */
const ZOOM_DUNG = 100;
const ZOOM_TU = 100;
const ZOOM_DEN = 140;
/** Thời gian một cú kéo, ms. 1,5 s là quãng một ngón tay quét hết rãnh 160 px. */
const MS_KEO = 1500;

const ngu = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });
const lam = (x: number, n = 1): number => Number(x.toFixed(n));

const nhatKy: string[] = [];
function ghi(s: string): void {
  nhatKy.push(s);
  const el = document.getElementById('nhatky');
  if (el) el.textContent = nhatKy.join('\n');
}

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/* ══ ĐỒ NGHỀ ĐO ═══════════════════════════════════════════════════════════════════════════════ */

interface Nhip {
  giay: number;
  raf: number;
  timer: number;
  fpsRaf: number;
  fpsTimer: number;
  kheRafMax: number;
  kheTimerMax: number;
}

/**
 * ĐẾM SONG SONG HAI NHỊP TRONG CÙNG MỘT CỬA SỔ (nguyên văn cơ chế của `do-mat.tsx`).
 *
 * `requestAnimationFrame` follows the compositor; `setTimeout` does not (§C-39 of `docs/BAY-NATIVE.md`).
 * With the window visible the two numbers must match. A mismatch means a broken measuring environment, not a slow app.
 */
function demNhip(ms: number, viecXen?: () => void): Promise<Nhip> {
  return new Promise((res) => {
    const t0 = performance.now();
    let raf = 0;
    let timer = 0;
    let truocRaf = t0;
    let truocTimer = t0;
    let kheRafMax = 0;
    let kheTimerMax = 0;
    let xong = false;

    const vongRaf = (): void => {
      const t = performance.now();
      if (t - truocRaf > kheRafMax) kheRafMax = t - truocRaf;
      truocRaf = t;
      raf += 1;
      if (!xong) requestAnimationFrame(vongRaf);
    };
    const vongTimer = (): void => {
      const t = performance.now();
      if (t - truocTimer > kheTimerMax) kheTimerMax = t - truocTimer;
      truocTimer = t;
      timer += 1;
      if (!xong) window.setTimeout(vongTimer, 16);
    };
    requestAnimationFrame(vongRaf);
    window.setTimeout(vongTimer, 16);
    if (viecXen) window.setTimeout(viecXen, Math.round(ms / 3));
    window.setTimeout(() => {
      xong = true;
      const giay = (performance.now() - t0) / 1000;
      res({
        giay: lam(giay, 3),
        raf,
        timer,
        fpsRaf: lam(raf / giay, 1),
        fpsTimer: lam(timer / giay, 1),
        kheRafMax: lam(kheRafMax),
        kheTimerMax: lam(kheTimerMax),
      });
    }, ms);
  });
}

/** Setter NGUYÊN THUỶ — bỏ qua bộ theo dõi giá trị mà React gắn lên chính node. */
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!
  .set as (this: HTMLInputElement, v: string) => void;

function ptv(a: number[], p: number): number {
  if (a.length === 0) return 0;
  const s = [...a].sort((x, y) => x - y);
  return lam(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))], 2);
}

interface KetKeo {
  /** Cửa sổ đo thật, ms. */
  ms: number;
  /** Số sự kiện `input` bắn được. Ngón tay đi đều, nên số này TỤT khi luồng chính bị chặn. */
  soCu: number;
  nhip: Nhip;
  /** ① Khe dài nhất giữa hai lần màn hình được vẽ trong lúc kéo, ms. */
  kheRafMax: number;
  /** ② Quãng ngón tay trượt trong khe DÀI NHẤT, px trên rãnh — cú khựng tệ nhất. */
  trePxMax: number;
  /** ② Quãng ngón tay trượt giữa hai lần nút nhích được, TRUNG BÌNH — độ thô của cả cú kéo. */
  trePxTb: number;
  /** ③ Thời gian chặn của MỘT sự kiện `input`, ms. */
  chanMax: number;
  chanP50: number;
  chanP90: number;
  chanTong: number;
  /** Tỉ lệ thời gian luồng chính nằm TRONG handler `input`. */
  tiLeChan: number;
  /** PC-4: số lượt DOM của Timeline đổi trong cửa sổ kéo. */
  soLuotDom: number;
  /**
   * PC-3: chứng cứ cú kéo có thật (đọc từ store + từ DOM).
   *
   * Đọc BIÊN ĐỘ trong lúc kéo, không đọc hai đầu: cú kéo ngược đi từ 140 về 100 mà zoom lúc bắt
   * đầu đã là 100 thì hai đầu TRÙNG NHAU và một phép so đầu-cuối sẽ báo «kéo không tới đâu»
   * trong khi thang đo vừa chạy hết một bát độ rưỡi. Lượt đo đầu 09/09 đã sập đúng cái bẫy ấy.
   */
  zoomTruoc: number;
  zoomSau: number;
  zoomMin: number;
  zoomMax: number;
  rongTheMin: number;
  rongTheMax: number;
  rongRanhPx: number;
  /**
   * HAI NHÂN CHỨNG CHO HÀNH VI CŨ, đo trong CHÍNH cú kéo — không phải một phép thử riêng.
   *
   *   `zoomDich` / `zoomSau`  — «giá trị cuối rơi đúng chỗ thả tay». Một bản vá làm mượt bằng
   *      cách hoãn cú ghi store sẽ làm hai số này lệch nhau, và đó là bug tệ hơn cái nó chữa.
   *   `cuonTruoc` / `cuonSau` — «zoom neo quanh một điểm». `neoKhiPhongTo` phải kéo `scrollLeft`
   *      của `.cut-scroll` theo thang đo; đứng nguyên 0 trong khi nội dung rộng ra gấp tám lần
   *      nghĩa là cái neo đã chết.
   */
  zoomDich: number;
  cuonTruoc: number;
  cuonSau: number;
  /** Lượt này đi qua cửa ⌘+lăn: KHÔNG có «chỗ thả tay» nào để so — xem chú thích ở người lái. */
  laLan?: boolean;
}

/**
 * MỘT CÚ KÉO ĐỀU TAY TRÊN RÃNH — và cả ba con số của nó.
 *
 * NGÓN TAY ĐI THEO ĐỒNG HỒ TƯỜNG, không theo số khung đã vẽ: vị trí tại thời điểm `t` là
 * `tu + (den − tu) · t / MS_KEO`. Đó là điều làm cho phép đo trung thực — nếu luồng chính bị
 * chặn 200 ms thì ngón tay vẫn đi tiếp 200 ms ấy, còn nút thì đứng, đúng như tay Boss cảm thấy.
 *
 * Mỗi khung bắn ĐÚNG MỘT `input`, vì WebKit gộp `pointermove` về nhịp khung hình.
 */
async function keoNut(
  nut: HTMLInputElement,
  tu: number,
  den: number,
  msKeo: number,
): Promise<KetKeo> {
  const rongRanh = nut.getBoundingClientRect().width || 160;
  return doCuKeo(msKeo, rongRanh, den, (pha) => {
    const v = Math.round(tu + (den - tu) * pha);
    setValue.call(nut, String(v));
    nut.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * CÚ PINCH TRACKPAD / ⌘+LĂN — CỬA ZOOM THỨ HAI, VÀ BÀN ĐO CHƯA TỪNG CHẠM VÀO NÓ
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cửa này KHÁC thanh trượt ở ba chỗ, và cả ba đều đo được:
 *   ⓐ nó KHÔNG bị `daiThanhZoom` kẹp ở `ZOOM_KHUNG_HINH = 154` — nó đi tới trần STORE là 200,
 *      tức xa hơn thanh trượt tới 46 đơn vị = thang đo gấp **11,6 lần**;
 *   ⓑ mỗi sự kiện ghi HAI store (`useCongCu.datNeoZoomConTro` rồi `setTimelineZoom`), còn thanh
 *      trượt ghi một; và effect neo trong `Timeline` ghi `useCongCu` lần thứ ba để xoá neo;
 *   ⓒ handler ĐỌC BỐ CỤC (`getBoundingClientRect` + `scrollLeft`) ngay sau lượt ghi trước.
 * `WheelEvent` do script bắn vẫn đi đúng đường ấy: listener là `addEventListener('wheel')` trên
 * `window`, không phải một handler React, nên «sự kiện không tin cậy» không bị bỏ qua — chỉ
 * `preventDefault` là vô hại.
 *
 * `deltaY` LẺ CÓ CHỦ Ý: `buocZoomTheoLan` phân biệt bánh xe với pinch bằng đúng
 * `floor(deltaY) !== ceil(deltaY)`. Ta bắn pinch, vì đó là thứ tay Boss làm trên trackpad.
 */
async function keoLan(
  muc: HTMLElement,
  msKeo: number,
  huong: (pha: number) => number,
): Promise<KetKeo> {
  const r = muc.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const k = await doCuKeo(msKeo, r.width || 1200, useStore.getState().timelineZoom, (pha) => {
    const dy = huong(pha);
    if (dy === 0) return;
    muc.dispatchEvent(new WheelEvent('wheel', {
      deltaY: dy,
      ctrlKey: true,
      clientX: x,
      clientY: y,
      bubbles: true,
      cancelable: true,
    }));
  });
  /* `zoomDich` là «chỗ ngón tay rời rãnh» — một khái niệm CỦA THANH TRƯỢT. Cửa ⌘+lăn không có
     rãnh, nên phép so ấy phải VẮNG chứ không được thay bằng một con số cho có. */
  return { ...k, zoomDich: k.zoomSau, laLan: true };
}

/** Thân chung của một cú kéo — chỉ khác nhau ở CÁCH bắn một nhịp. */
async function doCuKeo(
  msKeo: number,
  rongRanh: number,
  zoomDich: number,
  banMot: (pha: number) => void,
): Promise<KetKeo> {
  const pxMoiMs = rongRanh / msKeo;

  const cuon = (): number =>
    document.querySelector<HTMLElement>('.cut-scroll')?.scrollLeft ?? -1;
  const cuonTruoc = cuon();
  const zoomTruoc = useStore.getState().timelineZoom;
  const zoomThay: number[] = [zoomTruoc];
  const rongThay: number[] = [];
  const doThe = (): void => {
    const the = document.querySelector<HTMLElement>('[data-seg-id]');
    if (the) rongThay.push(the.getBoundingClientRect().width);
  };
  doThe();

  let soLuotDom = 0;
  const mo = new MutationObserver(() => { soLuotDom += 1; });
  const san = document.getElementById('san');
  if (san) mo.observe(san, { attributes: true, childList: true, subtree: true });

  const chan: number[] = [];
  let dang = true;
  const banMotKhung = (): void => {
    if (!dang) return;
    const t = performance.now();
    const pha = Math.min(1, (t - tBatDau) / msKeo);
    const t0 = performance.now();
    banMot(pha);
    chan.push(performance.now() - t0);
    /* ĐỌC SAU KHI BẤM GIỜ, không trong. `getBoundingClientRect` ép một lượt layout — lượt mà
       trình duyệt dù sao cũng phải chạy trước cú vẽ kế tiếp, và nó có mặt y hệt nhau ở cả ba cửa
       sổ A/B/C nên không làm lệch phép so. Nó nằm ngoài `chan` để con số ③ chỉ nói về handler. */
    zoomThay.push(useStore.getState().timelineZoom);
    doThe();
    requestAnimationFrame(banMotKhung);
  };

  const tBatDau = performance.now();
  requestAnimationFrame(banMotKhung);
  const nhip = await demNhip(msKeo);
  dang = false;
  /* NHỊP CUỐI Ở ĐÚNG CHỖ THẢ TAY, VÀ NÓ NẰM NGOÀI CỬA SỔ ĐO.
     Vòng bắn đi theo rAF nên nhịp cuối cùng rơi vào một `pha` bất kỳ (đo được: 0,99 ở lượt D1
     ngày 09/09 ⇒ zoom dừng ở 139 thay vì 140, và phép «giá trị cuối rơi đúng chỗ thả tay» đỏ vì
     một lý do thuộc về BÀN ĐO chứ không thuộc về app). Một ngón tay thật thì cú `input` cuối
     luôn ở đúng chỗ nó rời rãnh. Nhịp này KHÔNG được tính vào `chan` và bắn SAU khi `demNhip` đã
     đóng cửa sổ, nên nó không đụng tới ① hay ③. */
  banMot(1);
  mo.disconnect();
  await ngu(80);

  doThe();
  zoomThay.push(useStore.getState().timelineZoom);
  const tong = chan.reduce((s, x) => s + x, 0);
  return {
    ms: msKeo,
    soCu: chan.length,
    nhip,
    kheRafMax: nhip.kheRafMax,
    trePxMax: lam(nhip.kheRafMax * pxMoiMs, 2),
    trePxTb: lam((msKeo / Math.max(1, chan.length)) * pxMoiMs, 2),
    chanMax: lam(Math.max(0, ...chan), 2),
    chanP50: ptv(chan, 50),
    chanP90: ptv(chan, 90),
    chanTong: lam(tong, 1),
    tiLeChan: lam(tong / msKeo, 3),
    soLuotDom,
    zoomTruoc,
    zoomSau: useStore.getState().timelineZoom,
    zoomMin: Math.min(...zoomThay),
    zoomMax: Math.max(...zoomThay),
    rongTheMin: rongThay.length ? lam(Math.min(...rongThay), 2) : 0,
    rongTheMax: rongThay.length ? lam(Math.max(...rongThay), 2) : 0,
    rongRanhPx: lam(rongRanh, 1),
    zoomDich,
    cuonTruoc: lam(cuonTruoc, 1),
    cuonSau: lam(cuon(), 1),
  };
}

/* ══ DÀN CẢNH TRONG STORE ═════════════════════════════════════════════════════════════════════ */

interface NhanhDo { nhanh: string; path: string; tiLe?: number; laAm?: boolean; giay?: number }

function probeGia(dai: number, w: number, h: number): ProbeResult {
  const v = { index: 0, codecType: 'video' as const, codecName: 'h264', width: w, height: h, fps: 30 };
  return {
    durationSec: dai,
    startTimeSec: 0,
    sizeBytes: 0,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [v],
    video: v,
  };
}

/**
 * XẾP `SO_BED` KHỐI LÊN LANE AUDIO, phủ kín dự án — hình của một lane tiếng tách ra.
 *
 * `url` / `path` quyết định lượt này CÓ hay KHÔNG có sóng, và nó không đi qua một cờ nào của bàn
 * đo mà đi qua đúng cửa app dùng (`songTuChoiCuaBed` trong `Timeline.tsx`):
 *   · trỏ vào FILE NHẠC (không phải một nguồn đang nạp) ⇒ `lyDoKhongSong(true, …)` = null ⇒ VẼ;
 *   · trỏ vào URL của một NGUỒN VIDEO mà probe khai không có luồng tiếng ⇒ `'khong-tieng'` ⇒
 *     KHÔNG vẽ, mà khối, hàng thông tin, bố cục và số lượt render thì y hệt.
 * Nên D2 là một đối chứng của CHÍNH đường dây app, không phải một nhánh riêng của bàn đo.
 */
function xepBed(url: string, path: string | undefined, tongGiay: number, daiNguonSec: number): void {
  const dai = tongGiay / SO_BED;
  for (let i = 0; i < SO_BED; i += 1) {
    useStore.getState().addMusicTrack({
      id: `do-nut-bed-${i}`,
      title: `Bed ${i + 1} · AUDIO`,
      audioUrl: url,
      sourcePath: path,
      startTime: i * dai,
      duration: dai,
      /* MỖI KHỐI MỘT CỬA SỔ KHÁC CỦA FILE. Cùng cửa sổ thì bốn con số của khoá bao hình trùng
         nhau và tám khối dùng chung MỘT mục cache — tức bàn đo tự tay xoá mất thứ nó đo. */
      sourceOffsetSec: (i * dai) % Math.max(1, daiNguonSec - dai),
      sourceDurationSec: daiNguonSec,
      volume: 0.8,
      isMuted: false,
      fadeInSec: 0,
      fadeOutSec: 0,
    });
  }
}

/** Gỡ sạch lane Audio — giữa hai lượt D phải không còn khối nào của lượt trước. */
function donBed(): void {
  for (const m of [...useStore.getState().musicTracks]) useStore.getState().deleteMusicTrack(m.id);
}

/** PC-5: đếm nét sóng THẬT đang nằm trong DOM — hỏi DOM, không hỏi store. */
function demSong(): { soBangSong: number; soPath: number } {
  const bang = document.querySelectorAll('[data-audio-bangsong]');
  let soPath = 0;
  for (const b of bang) soPath += b.querySelectorAll('svg path').length;
  return { soBangSong: bang.length, soPath };
}

/* ══ VỎ REACT ═════════════════════════════════════════════════════════════════════════════════ */

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * `?vo=cutws` — LẤP KHOẢNG TRỐNG THỨ NHẤT ĐÃ KHAI 09/09 SÁNG («không mount `<App>`»)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Không mount `<App>` mà mount `<CutWorkspace>`, và đó là một lựa chọn CÓ SỐ ĐO ĐỨNG SAU chứ
 * không phải một cách đi tắt: thứ mà lượt kéo zoom cần từ tầng trên `<Timeline>` nằm TRỌN trong
 * `CutWorkspace` — nó là chỗ DUY NHẤT gọi `useKeyboardShortcuts({ enabled, timelinePaneRef })`,
 * tức là chỗ duy nhất treo listener `wheel` cho ⌘+lăn / pinch trackpad. Mount `<App>` thêm vào
 * đó Header, Rail, Album, ba workspace khác và một lượt `restoreCutSession` chạy ffprobe — toàn
 * những thứ KHÔNG nghe `timelineZoom`, nhưng đủ để một lượt đo hỏng vì lý do không liên quan.
 *
 * NÓI THẲNG PHẦN CÒN THIẾU: bàn này vì thế vẫn KHÔNG phủ Header/Rail. Nếu một ngày cái giật hoá
 * ra đến từ đó thì đây là chỗ phải nới, và `vo=` đã chừa sẵn cửa.
 */
const VO = new URLSearchParams(window.location.search).get('vo') ?? 'timeline';

function Goc(): ReactElement {
  const [san, datSan] = useState(false);
  useEffect(() => { datSan(true); }, []);
  if (!san) return <div />;
  return VO === 'cutws' ? <CutWorkspace header={null} overlays={null} /> : <Timeline />;
}

/* ══ LƯỢT ĐO ══════════════════════════════════════════════════════════════════════════════════ */

/**
 * ĐỐI CHỨNG ĐỎ — CHẠY THẬT, KHÔNG PHẢI MỘT CÂU HỨA.
 *
 * `?phachoi=<ms>` cắm một vòng bận `<ms>` vào ĐÚNG chỗ mà một lượt dựng cây nặng sẽ nằm: một
 * người nghe store, chạy ĐỒNG BỘ bên trong cú `set` của `setTimelineZoom`, tức bên trong lời gọi
 * `dispatchEvent('input')`. Đây là mô hình chính xác của bệnh «khựng tay»: mỗi lần nhích tay là
 * một khối việc chặn luồng chính. Cổng phải ĐỎ ở chế độ này; xanh ở đây nghĩa là ngưỡng của cổng
 * không canh gì cả.
 */
function camPhaHoai(ms: number): () => void {
  let zoomCu = useStore.getState().timelineZoom;
  return useStore.subscribe((s) => {
    if (s.timelineZoom === zoomCu) return;
    zoomCu = s.timelineZoom;
    const het = performance.now() + ms;
    while (performance.now() < het) { /* đốt — đây là đối chứng đỏ */ }
  });
}

/**
 * ĐỐI CHỨNG ĐỎ THỨ HAI — DỰNG LẠI ĐÚNG HÌNH DẠNG CON BUG THẬT, KHÔNG PHẢI MỘT VÒNG BẬN CHUNG.
 *
 * `?phachoi=veanh` bọc `drawImage` sao cho lần vẽ ĐẦU TIÊN của mỗi phần tử `<video>` chặn luồng
 * chính 1000 ms — nguyên văn cái mà mũi VẼ-ẢNH đo được trước bản vá 09/09 (năm nguồn chênh nhau
 * chín lần số pixel mà đều tốn 1001–1006 ms ⇒ một ĐỒNG HỒ CHỜ của WebKit, không phải công việc
 * nặng). Cú vẽ ấy nằm trong hàng chờ ô ảnh, tức NGOÀI handler `input` — nên nó KHÔNG làm số ③
 * xấu đi, nó chỉ giết khe rAF. Đó chính là lý do cổng này phải hỏi CẢ ① lẫn ③: một mình ③ sẽ để
 * lọt đúng con bug Boss báo.
 *
 * It touches NO line of `thumbnailService.ts` — the patch wraps it from OUTSIDE, the same way `doNhipThumb`
 * plants its sensor (the ruler must be independent of the object: §C-47 of `docs/BAY-FAST-CUT.md`).
 */
function camPhaHoaiVeAnh(): () => void {
  const goc = CanvasRenderingContext2D.prototype.drawImage;
  const daVe = new WeakSet<object>();
  CanvasRenderingContext2D.prototype.drawImage = function bocVe(
    this: CanvasRenderingContext2D,
    ...args: unknown[]
  ) {
    const nguon = args[0] as object | undefined;
    if (nguon instanceof HTMLVideoElement && !daVe.has(nguon)) {
      daVe.add(nguon);
      const het = performance.now() + 1000;
      while (performance.now() < het) { /* đốt — đồng hồ chờ ~1 s của WebKit, dựng lại */ }
    }
    return (goc as (...a: unknown[]) => unknown).apply(this, args);
  } as typeof goc;
  return () => { CanvasRenderingContext2D.prototype.drawImage = goc; };
}

async function chay(): Promise<void> {
  const core = await tauriCore();
  const cauHinh = await core.invoke<{ fixtures?: unknown; ban?: string; release?: boolean }>(
    'tu_kiem_cau_hinh',
  );
  const dsTatCa = (Array.isArray(cauHinh?.fixtures) ? cauHinh.fixtures : []) as NhanhDo[];
  const ds = dsTatCa.filter((x) => !x.laAm);
  const fNhac = dsTatCa.find((x) => x.laAm) ?? null;
  if (ds.length < 1) throw new Error('không có fixture nào');

  const kq: Record<string, unknown> = {
    ok: true,
    moiTruong: {
      ban: cauHinh?.ban ?? '?',
      release: Boolean(cauHinh?.release),
      man: `${window.innerWidth}×${window.innerHeight}`,
      dpr: window.devicePixelRatio,
      hien: document.visibilityState,
      ua: navigator.userAgent,
    },
  };

  /* ── 1 · NẠP NGUỒN QUA ĐÚNG ĐƯỜNG STORE CỦA APP ─────────────────────────────────────────── */
  useStore.getState().clearAll();
  const khai: Record<string, unknown>[] = [];
  for (let i = 0; i < ds.length; i += 1) {
    const p = ds[i].path;
    const ten = p.split('/').pop() || `nguon-${i}.mp4`;
    const url = core.convertFileSrc(p);
    // Độ dài và khổ đọc từ TÊN FILE fixture (`<nhánh>-<W>x<H>.mp4`, 20 s — xem người lái), nên
    // trang đo KHÔNG cần engine Python. `probe` chỉ nuôi thước và tỉ lệ khung của dải.
    const m = /-(\d+)x(\d+)\.mp4$/.exec(ten);
    const w = m ? Number(m[1]) : 1920;
    const h = m ? Number(m[2]) : 1080;
    const dai = 20;
    const probe = probeGia(dai, w, h);
    if (i === 0) {
      useStore.getState().setSourceRef({ path: p, name: ten, sizeBytes: 0 } as never);
      useStore.getState().setProbe(probe);
      useStore.getState().setVideoSource(url, ten, dai);
      useStore.getState().loadSourceClip(ten, dai);
    } else {
      const id = useStore.getState().addSourceEntry({ path: p, name: ten, sizeBytes: 0 } as never);
      if (!id) throw new Error(`addSourceEntry từ chối ${p}`);
      useStore.getState().loadSourceClip(ten, dai, { append: true, sourceId: id });
      useStore.getState().updateSourceMedia(id, { probe, url });
    }
    khai.push({ ten, khung: `${w}×${h}`, dai });
  }

  /* ── 2 · BỔ MỖI THANH THÀNH 2^SO_VONG_BO CLIP ───────────────────────────────────────────── */
  for (let vong = 0; vong < SO_VONG_BO; vong += 1) {
    const bars = useStore.getState().segments.filter((s) => !s.isGroup);
    for (const s of bars) {
      const dai = s.endTime - s.startTime;
      if (dai < 2) continue;
      useStore.getState().splitSegmentAt(s.id, s.timelineStart + dai / 2);
    }
  }
  const soClip = useStore.getState().segments.length;
  ghi(`dàn cảnh: ${ds.length} nguồn · ${soClip} clip`);

  /* ── 3 · MOUNT `<Timeline>` THẬT ─────────────────────────────────────────────────────────── */
  const host = document.getElementById('san')!;
  /* Vỏ CutWorkspace tự chia khung theo chiều cao thật (preview trên, timeline dưới) — ép nó vào
     một hộp 1400×460 là đo một bố cục không ai dùng. Vỏ `timeline` thì giữ NGUYÊN khổ cũ, vì mọi
     con số mốc của 09/09 đo trên đúng khổ ấy. */
  host.style.width = VO === 'cutws' ? `${window.innerWidth}px` : `${RONG_SAN_PX}px`;
  host.style.height = VO === 'cutws' ? `${window.innerHeight}px` : `${CAO_SAN_PX}px`;
  createRoot(host).render(<StrictMode><Goc /></StrictMode>);
  for (let i = 0; i < 300 && host.querySelectorAll('*').length < 20; i += 1) await ngu(10);
  await ngu(VO === 'cutws' ? 2500 : 1200);

  /* Luật «tự vừa khung» ghi đè zoom một nhịp sau khi tư liệu vào — đặt lại tới khi nó đứng yên. */
  const datZoom = async (z: number): Promise<void> => {
    for (let i = 0; i < 14; i += 1) {
      if (useStore.getState().timelineZoom !== z) useStore.getState().setTimelineZoom(z);
      await ngu(180);
      if (useStore.getState().timelineZoom === z && i >= 3) break;
    }
  };
  await datZoom(ZOOM_DUNG);
  /* ĐẦU ĐỌC RA GIỮA DỰ ÁN — không phải trang trí. `neoKhiPhongTo` neo vào ĐẦU ĐỌC khi nó nằm
     trong khung; để nó ở giây 0 thì `scrollLeft` giữ nguyên 0 suốt cú kéo và nhân chứng «zoom có
     neo không» không nói được gì. Ở giây 50/100 thì mỗi cú đổi thang đo phải kéo `scrollLeft`
     theo — đó là thứ đọc được từ DOM. */
  useStore.getState().setCurrentTime(50);
  // Để hàng chờ ô ảnh lặng hẳn: ta đo cú KÉO, không đo lượt lấp dải lần đầu.
  await ngu(3000);

  /* Vỏ `cutws` có NHIỀU `<input type=range>` (âm lượng dải nhạc, tỉ lệ…). Lượt chạy đầu 09/09
     lấy cái ĐẦU TIÊN và đo trúng một thanh khác: zoom đứng yên 100…100 suốt cả ba cửa sổ A/B/D.
     PC-3 bắt được — nhưng chỉ sau khi đã tốn cả lượt chạy. Nay `Timeline.tsx` mang dấu
     `data-zoom-slider`, và bàn đo HỎI ĐÍCH DANH. */
  const nut = host.querySelector<HTMLInputElement>('input[data-zoom-slider]');
  if (!nut) throw new Error('không tìm thấy `input[data-zoom-slider]` của thanh zoom');
  ghi(`nút zoom: rãnh ${nut.getBoundingClientRect().width.toFixed(1)} px · dải ${nut.min}…${nut.max}`);

  /* ── ĐỐI CHỨNG DƯƠNG PC-1 / PC-2 ─────────────────────────────────────────────────────────── */
  const nhipRanh = await demNhip(1000);
  ghi(`PC-1 nhịp rảnh: rAF ${nhipRanh.fpsRaf}/s · timer ${nhipRanh.fpsTimer}/s · khe ${nhipRanh.kheRafMax} ms`);
  const nhipBan = await demNhip(1000, () => {
    const het = performance.now() + 300;
    while (performance.now() < het) { /* đốt */ }
  });
  ghi(`PC-2 chèn 300 ms bận: rAF ${nhipBan.fpsRaf}/s · khe ${nhipBan.kheRafMax} ms`);

  /* ── ĐỐI CHỨNG ĐỎ (chỉ khi được gọi tên) ─────────────────────────────────────────────────── */
  const kieuPhaHoai = new URLSearchParams(window.location.search).get('phachoi') || '';
  const msPhaHoai = Number(kieuPhaHoai) || 0;
  let goPhaHoai: (() => void) | null = null;
  if (kieuPhaHoai === 'veanh') {
    goPhaHoai = camPhaHoaiVeAnh();
    ghi('⚠ ĐỐI CHỨNG ĐỎ «veanh»: cú drawImage đầu của mỗi <video> chặn 1000 ms');
  } else if (msPhaHoai > 0) {
    goPhaHoai = camPhaHoai(msPhaHoai);
    ghi(`⚠ ĐỐI CHỨNG ĐỎ: cắm ${msPhaHoai} ms vòng bận vào mỗi cú đổi zoom`);
  }
  kq.phaHoai = kieuPhaHoai;
  kq.phaHoaiMs = msPhaHoai;

  /* ── ĐO A · KÉO NÚT VỚI ĐỦ TƯ LIỆU (CA CỦA BOSS) ────────────────────────────────────────── */
  const keoCoTuLieu = await keoNut(nut, ZOOM_TU, ZOOM_DEN, MS_KEO);
  ghi(`A· kéo CÓ tư liệu: khe ${keoCoTuLieu.kheRafMax} ms · trễ ${keoCoTuLieu.trePxMax} px`
    + ` · chặn/cú p50 ${keoCoTuLieu.chanP50} max ${keoCoTuLieu.chanMax} ms`);

  await datZoom(ZOOM_DUNG);
  await ngu(2500);

  /* ── ĐO B · KÉO NGƯỢC (ZOOM RA) — chiều kia của cùng cú kéo ─────────────────────────────── */
  const keoNguoc = await keoNut(nut, ZOOM_DEN, ZOOM_TU, MS_KEO);
  ghi(`B· kéo ngược: khe ${keoNguoc.kheRafMax} ms · trễ ${keoNguoc.trePxMax} px`
    + ` · chặn/cú p50 ${keoNguoc.chanP50} max ${keoNguoc.chanMax} ms`);

  /* ── ĐO E · CÙNG NHỊP TAY, NHƯNG QUA CỬA ⌘+LĂN / PINCH ─────────────────────────────────────
     CHỈ chạy ở vỏ `cutws`: listener `wheel` treo trong `useKeyboardShortcuts`, mà hook ấy được
     gọi từ `CutWorkspace` chứ không từ `<Timeline>`. Ở vỏ cũ nó không tồn tại — và chính chỗ đó
     là khoảng trống, không phải một lượt đo bị bỏ.

     BẮN ĐÚNG MỘT SỰ KIỆN MỖI KHUNG, y hệt lượt thanh trượt. Đây là điều kiện của phép so: bắn
     dày hơn thì mọi khe rAF đều dài và con số ấy nói về bàn đo (chú thích đầu file). Nên hiệu
     E − A KHÔNG phải «pinch bắn nhiều sự kiện hơn» — nó là giá của ĐƯỜNG ĐI, ở cùng một nhịp. */
  let keoLen: KetKeo | null = null;
  let keoDao: KetKeo | null = null;
  if (VO === 'cutws') {
    const cuonEl = host.querySelector<HTMLElement>('.cut-scroll');
    if (!cuonEl) throw new Error('vỏ cutws không có `.cut-scroll` để bắn wheel');
    await datZoom(ZOOM_DUNG);
    await ngu(1500);
    /* E1 — NGÓN TAY ĐI MỘT CHIỀU, KHÔNG DỪNG. `deltaY` lẻ = chữ ký pinch (`buocZoomTheoLan`);
       −2,5 cho ra bước +0,469 đơn vị, mà hàm ấy làm tròn mọi bước dưới 1 lên `sign` ⇒ ĐÚNG +1
       đơn vị mỗi khung. 90 khung ⇒ zoom bò từ 100 tới ~190: XA HƠN HẲN trần 154 của thanh
       trượt, và đó không phải một cách bày ca xấu — đó là dải mà cửa này THẬT SỰ cho đi tới. */
    keoLen = await keoLan(cuonEl, MS_KEO, () => -2.5);
    ghi(`E1· pinch một chiều: zoom ${keoLen.zoomTruoc}→${keoLen.zoomSau} · khe ${keoLen.kheRafMax} ms`
      + ` · chặn/cú p50 ${keoLen.chanP50} p90 ${keoLen.chanP90} max ${keoLen.chanMax} ms`);

    await datZoom(ZOOM_DUNG);
    await ngu(2500);
    /* E2 — ĐỐI CHỨNG TÁCH BIẾN SỐ: CÙNG cửa, CÙNG nhịp, CÙNG số lần store đổi, chỉ khác THANG
       ĐO không đi đâu cả (đảo chiều mỗi khung ⇒ zoom quanh quẩn 100↔101, bề rộng nội dung đứng
       yên). E1 − E2 = giá của việc ĐI VÀO VÙNG ZOOM SÂU; E2 − A = giá của riêng ĐƯỜNG ĐI. */
    let dao = -2.5;
    keoDao = await keoLan(cuonEl, MS_KEO, () => {
      dao = -dao;
      return dao;
    });
    ghi(`E2· pinch đảo chiều: zoom ${keoDao.zoomTruoc}→${keoDao.zoomSau} · khe ${keoDao.kheRafMax} ms`
      + ` · chặn/cú p50 ${keoDao.chanP50} p90 ${keoDao.chanP90} max ${keoDao.chanMax} ms`);
    await datZoom(ZOOM_DUNG);
    await ngu(1500);
  }

  /* ── ĐO D · CÙNG CÚ KÉO, LANE AUDIO CÓ KHỐI ────────────────────────────────────────────────
     Hai lượt, và thứ tự này có lý do: D1 (có sóng) chạy TRƯỚC D2 (không sóng). Máy nhanh dần
     trong một phiên (bảng đo MiniMax 30/08 đo được 297 → 225 s trên CÙNG một khối việc), nên
     lượt chạy sau được lợi. Đặt lượt «không sóng» ở sau tức là cho ĐỐI CHỨNG cái lợi ấy — hiệu
     D1 − D2 vì thế là ước lượng THẤP của giá dải sóng, không phải ước lượng cao. */
  const tongGiay = ds.length * 20;
  let keoBed: KetKeo | null = null;
  let keoBedTro: KetKeo | null = null;
  let songCo: Record<string, number> | null = null;

  if (fNhac) {
    const urlNhac = core.convertFileSrc(fNhac.path);
    xepBed(urlNhac, fNhac.path, tongGiay, fNhac.giay ?? 180);
    await datZoom(ZOOM_DUNG);
    /* Giải mã CẢ BÀI chạy một lần ở hàng chờ của `songService`; ta đo cú KÉO, không đo lượt giải
       mã đầu. Chờ tới khi có nét sóng thật trong DOM, tối đa 12 s. */
    let dem = demSong();
    for (let i = 0; i < 120 && dem.soPath === 0; i += 1) {
      await ngu(100);
      dem = demSong();
    }
    await ngu(1500);
    dem = demSong();
    ghi(`D· lane audio: ${dem.soBangSong} băng sóng · ${dem.soPath} nét <path>`);
    keoBed = await keoNut(nut, ZOOM_TU, ZOOM_DEN, MS_KEO);
    ghi(`D1· kéo CÓ sóng: khe ${keoBed.kheRafMax} ms · chặn/cú p50 ${keoBed.chanP50}`
      + ` p90 ${keoBed.chanP90} max ${keoBed.chanMax} ms`);

    /* D2 — CÙNG SỐ KHỐI, CÙNG BỀ RỘNG, KHÔNG SÓNG. Bed trỏ vào URL của nguồn video thứ nhất;
       probe giả của nó không khai luồng tiếng nào ⇒ `songTuChoiCuaBed` trả `'khong-tieng'`. */
    donBed();
    await ngu(600);
    const urlTro = core.convertFileSrc(ds[0].path);
    xepBed(urlTro, ds[0].path, tongGiay, 20);
    await datZoom(ZOOM_DUNG);
    await ngu(2500);
    const demTro = demSong();
    ghi(`D2· lane audio KHÔNG sóng: ${demTro.soBangSong} băng · ${demTro.soPath} nét`);
    keoBedTro = await keoNut(nut, ZOOM_TU, ZOOM_DEN, MS_KEO);
    ghi(`D2· kéo KHÔNG sóng: khe ${keoBedTro.kheRafMax} ms · chặn/cú p50 ${keoBedTro.chanP50}`
      + ` p90 ${keoBedTro.chanP90} max ${keoBedTro.chanMax} ms`);
    songCo = { soBangSong: dem.soBangSong, soPath: dem.soPath, soPathTro: demTro.soPath };
    donBed();
    await ngu(400);
  } else {
    ghi('D· KHÔNG có fixture nhạc — bỏ lượt D (người lái phải gửi nó xuống)');
  }

  /* ── ĐO C · CÙNG CÚ KÉO TRÊN TIMELINE TRỐNG — NỀN, để biết giá nào là của CLIP ───────────── */
  useStore.getState().clearAll();
  await ngu(1200);
  await datZoom(ZOOM_DUNG);
  await ngu(600);
  const nut2 = host.querySelector<HTMLInputElement>('input[type="range"]');
  const keoTrong = nut2 ? await keoNut(nut2, ZOOM_TU, ZOOM_DEN, MS_KEO) : null;
  if (keoTrong) {
    ghi(`C· kéo timeline TRỐNG: khe ${keoTrong.kheRafMax} ms · chặn/cú p50 ${keoTrong.chanP50}`
      + ` max ${keoTrong.chanMax} ms`);
  }

  goPhaHoai?.();

  kq.danCanh = {
    soNguon: ds.length,
    soClip,
    soBed: fNhac ? SO_BED : 0,
    bedGiay: fNhac ? lam(tongGiay / SO_BED, 2) : 0,
    nguon: khai,
    RONG_SAN_PX,
    CAO_SAN_PX,
    ZOOM_TU,
    ZOOM_DEN,
    MS_KEO,
  };
  kq.doiChung = { nhipRanh, nhipBan };
  kq.songCo = songCo;
  kq.vo = VO;
  kq.keo = {
    coTuLieu: keoCoTuLieu,
    nguoc: keoNguoc,
    lan: keoLen,
    lanDao: keoDao,
    bed: keoBed,
    bedTro: keoBedTro,
    trong: keoTrong,
  };
  kq.nhatKy = nhatKy;

  await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
}

initUiScale();

window.setTimeout(() => {
  chay().catch(async (e) => {
    const loi = String(e && (e as Error).message ? (e as Error).message : e);
    ghi(`HỎNG: ${loi}`);
    try {
      const core = await tauriCore();
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify({ ok: false, loi, nhatKy }) });
    } catch { /* không nộp được thì log ở trên là tất cả những gì có */ }
  });
}, 400);
