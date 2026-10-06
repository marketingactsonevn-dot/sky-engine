/**
 * GATE «B-ROLL WEBVIEW KHÔNG GIẢI MÃ ĐƯỢC THÌ MÀN HÌNH PHẢI NÓI RA» — mũi C49, 12/09.
 *
 * ╔═ BỆNH ĐÃ ĐO, KHÔNG PHẢI SUY LUẬN ════════════════════════════════════════════════════════╗
 * Bộ chọn B-roll MỜI sáu đuôi (`media_filter` ở src-tauri/src/cut.rs: mp4 · mov · m4v · webm ·
 * mkv · avi). Đo 12/09 bằng **WKWebView THẬT** (chương trình Swift dựng riêng — cùng động cơ của
 * bản cài, KHÔNG phải Chromium), file dựng bằng **chính ffmpeg sidecar đóng gói**:
 *
 *     t.mp4 · t.mov · t.m4v      → `loadeddata`, readyState 4, 320×240, dur 2 s, ~24 ms  ← ĐỐI CHỨNG DƯƠNG
 *     t.mkv (h264 BÊN TRONG)     → `error`, code 4 (MEDIA_ERR_SRC_NOT_SUPPORTED), 16 ms
 *     t.avi (mpeg4 VÀ cả h264)   → `error`, code 4, 25 ms
 *     t.mkv ĐỔI TÊN thành .mp4   → `error`, code 4  ⇒ WebKit đọc VỎ, không đọc ĐUÔI
 *     `<img src=t.mp4>`          → `load`, naturalWidth 320   (ô xem nhỏ của Inspector)
 *     `<img src=t.mkv>`          → `error`                    (ô ấy thành biểu tượng vỡ)
 *     canPlayType('video/x-matroska') = ""   NHƯNG   canPlayType('video/x-msvideo') = "maybe"
 *         ⇒ canPlayType BỎ SÓT đúng cái .avi mà thẻ <video> từ chối nạp. Không dùng nó làm bằng.
 *
 * Và ở PHÍA FILE RA, cùng lượt đo, cùng sidecar: nền đen 320×240 + B-roll đỏ, một lượt vỏ `.mkv`
 * một lượt vỏ `.avi` → pixel giữa khung tại giây 2 = `fe0000` cho CẢ HAI. **FFmpeg nung được.**
 *
 * Nên bản vá KHÔNG phải là thu hẹp danh sách đuôi (cắt đi là mất một khả năng CÓ THẬT), và cũng
 * không phải dựng bản xem trước bằng ffmpeg (đo: chuyển mã 30 s 1080p = 1,8 s bằng
 * h264_videotoolbox — một tiến trình nền nữa phải có người đóng, cho một thứ chỉ cần MỘT CÂU
 * CHỮ là hết nói dối). Bản vá là: **màn hình nói ra**.
 *
 * ╔═ GATE NÀY CANH GÌ ═══════════════════════════════════════════════════════════════════════╗
 *   A · ĐỐI CHỨNG ĐỎ/XANH trên chính `theBrollCho`: thẻ do mã SẢN XUẤT dựng phải đánh thức vòng
 *       vẽ khi `error` nổ; thẻ dựng theo MÃ CŨ (chỉ `onloadeddata`/`onseeked` — dựng lại ngay
 *       trong gate) phải KHÔNG. Vế thứ hai là bằng chứng bàn đo không mù.
 *   B · HÀNH VI THẬT của khung xem (jsdom + store thật + ngòi bút 2D giả có sổ): B-roll `.mp4`
 *       ⇒ có `drawImage`, KHÔNG có nhãn; B-roll `.mkv` ⇒ KHÔNG `drawImage`, CÓ nhãn
 *       `[data-broll-chua-ve]` và nhãn ấy phải mang đúng câu chữ, kèm tên file ở `title`.
 *   C · Ô XEM NHỎ của Inspector: `<img>` hỏng ⇒ mọc dòng `[data-broll-o-xem-hong]`, và ô ảnh vỡ
 *       BIẾN MẤT. Không hỏng ⇒ không dòng nào mọc (đối chứng dương).
 *   D · FFMPEG NUNG THẬT qua ĐÚNG argv sản xuất (`buildCutArgs`), B-roll vỏ `.mkv` rồi vỏ `.avi`
 *       → đọc pixel file ra. Đây là vế «đừng cắt đuôi»: ngày nào nó còn xanh thì ngày ấy việc
 *       thu hẹp `media_filter` còn là một mất mát đo được.
 *
 * Chạy: npx tsx scripts/cut/verify-broll-xemtruoc.ts
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { moMoiTruong } from './dom-that';

const run = promisify(execFile);
let dat = 0;
const truot: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) {
    dat += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    truot.push(ten);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
};

const FFMPEG = resolve(process.cwd(), 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const CUT_RS = resolve(process.cwd(), 'src-tauri/src/cut.rs');
const STAGE_W = 800;
const STAGE_H = 460;
const A_NGUON = { path: '/tmp/nguon-broll.mp4', name: 'nguon-broll.mp4', sizeBytes: 111 };

/** Câu chữ DUY NHẤT của mũi này — cùng khoá ở cả VideoPlayer lẫn OverlayInspector. */
const CAU =
  'Bản xem trước của trình duyệt không giải mã được — vẫn cắt được bằng FFmpeg';

async function main(): Promise<void> {
  console.log('\n═══ B-ROLL: vỏ webview không giải mã được thì khung xem phải NÓI RA (C49)\n');

  const { win } = moMoiTruong();

  /* ── BÀN ĐO: thẻ <video> cư xử ĐÚNG NHƯ WKWebView đã đo ở đầu file ────────────────────────
     jsdom không giải mã gì cả, nên nếu không dựng cái bàn này thì mọi thẻ đều «chưa sẵn sàng»
     và gate sẽ xanh cho cả mã hỏng lẫn mã lành — đúng nghĩa một bàn đo mù. Luật của bàn: đuôi
     `.mkv`/`.avi` → `error` code 4 (như WebKit); còn lại → `loadeddata` + khổ thật. */
  const moTaSrcVideo = Object.getOwnPropertyDescriptor(win.HTMLMediaElement.prototype, 'src')!;
  for (const [ten, lay] of [
    ['error', (t: any) => t.__loi ?? null],
    ['readyState', (t: any) => (t.__sanSang ? 4 : 0)],
    ['videoWidth', (t: any) => (t.__sanSang ? 320 : 0)],
    ['videoHeight', (t: any) => (t.__sanSang ? 240 : 0)],
    ['duration', (t: any) => (t.__sanSang ? 2 : NaN)],
    ['paused', (t: any) => t.__dungHinh !== false],
  ] as const) {
    Object.defineProperty(win.HTMLVideoElement.prototype, ten, {
      configurable: true,
      get(this: any) {
        return lay(this);
      },
    });
  }
  win.HTMLMediaElement.prototype.play = function (this: any) {
    this.__dungHinh = false;
    return Promise.resolve();
  };
  win.HTMLMediaElement.prototype.pause = function (this: any) {
    this.__dungHinh = true;
  };
  win.HTMLMediaElement.prototype.load = function () {};
  Object.defineProperty(win.HTMLMediaElement.prototype, 'src', {
    configurable: true,
    get(this: any) {
      return moTaSrcVideo.get!.call(this);
    },
    set(this: any, v: string) {
      // Thẻ đang có nguồn mà đổi nguồn ⇒ WebKit bắn `emptied` (thuật toán nạp media, bước 5).
      const coNguonCu = Boolean(moTaSrcVideo.get!.call(this));
      moTaSrcVideo.set!.call(this, v);
      if (coNguonCu) this.dispatchEvent(new win.Event('emptied'));
      this.__loi = null;
      this.__sanSang = false;
      const vo = /\.(mkv|avi)(\?|$)/i.test(v);
      setTimeout(() => {
        if (vo) {
          // Đúng con số WKWebView trả: MEDIA_ERR_SRC_NOT_SUPPORTED.
          this.__loi = { code: 4, message: '' };
          this.dispatchEvent(new win.Event('error'));
        } else {
          this.__sanSang = true;
          this.dispatchEvent(new win.Event('loadeddata'));
        }
      }, 5);
    },
  });

  // Hộp của sân khấu + ngòi bút 2D giả có sổ — cùng công thức verify-overlay-stage mục V.
  const gocRect = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.hasAttribute?.('data-stage-area')) {
      return { left: 0, top: 0, x: 0, y: 0, right: STAGE_W, bottom: STAGE_H, width: STAGE_W, height: STAGE_H, toJSON() {} } as DOMRect;
    }
    const w = parseFloat(this.style?.width || '');
    const h = parseFloat(this.style?.height || '');
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { left: 0, top: 0, x: 0, y: 0, right: w, bottom: h, width: w, height: h, toJSON() {} } as DOMRect;
    }
    return gocRect.call(this);
  };
  const hopCanvas = { w: 0, h: 0 };
  for (const [thuoc, khoa] of [['clientWidth', 'w'], ['clientHeight', 'h']] as const) {
    Object.defineProperty(win.HTMLElement.prototype, thuoc, {
      configurable: true,
      get(this: HTMLElement) {
        return this.tagName === 'CANVAS' ? hopCanvas[khoa] : 0;
      },
    });
  }
  /** Sổ của ngòi bút: mỗi cú `drawImage` ghi lại nó vẽ THẺ GÌ. */
  const daVe: string[] = [];
  win.HTMLCanvasElement.prototype.getContext = function (this: any, loai: string) {
    if (loai !== '2d') return null;
    const self = this;
    const but: any = {
      canvas: self,
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, rotate() {},
      fillRect() {}, fillText() {}, strokeText() {}, roundRect() {}, fill() {}, moveTo() {},
      lineTo() {}, closePath() {}, arc() {}, clearRect() {}, setLineDash() {},
      drawImage(nguon: any) {
        daVe.push(String(nguon?.tagName ?? '?').toLowerCase());
      },
      measureText: (chuoi: string) => ({ width: chuoi.length * 10 }),
      set font(_v: string) {}, get font() { return '10px sans-serif'; },
      globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineJoin: 'round',
      textAlign: 'left', textBaseline: 'alphabetic',
      shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    };
    return but;
  } as never;
  win.Element.prototype.scrollIntoView = function () {};

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const VP = await import('../../src/cut/components/VideoPlayer');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const nhip = async (ms = 60) => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
  };

  // ── A · ĐỐI CHỨNG ĐỎ/XANH NGAY TRÊN `theBrollCho` ───────────────────────────────────────
  console.log('─── A · đường lỗi của thẻ B-roll (đối chứng đỏ chạy mỗi lượt)');
  {
    let danhThucMoi = 0;
    const cache = new Map<string, HTMLVideoElement>();
    const elMoi = VP.theBrollCho(cache, 'ov-a', 'file:///x/b.mkv', () => {
      danhThucMoi += 1;
    });
    await new Promise((r) => setTimeout(r, 20));
    check('mã SẢN XUẤT: thẻ `.mkv` đỏ ⇒ vòng vẽ ĐƯỢC đánh thức', danhThucMoi > 0, `${danhThucMoi} lần`);
    check('`brollHongGiaiMa` đọc đúng `el.error` (code 4 như WKWebView trả)',
      VP.brollHongGiaiMa(elMoi) && elMoi.error?.code === 4, JSON.stringify(elMoi.error));

    /* ĐỐI CHỨNG ĐỎ — dựng lại ĐÚNG thẻ của mã CŨ (11/09): chỉ hai handler, không `onerror`.
       Nếu bàn đo này mù thì vế dưới cũng sẽ đếm > 0 và gate tự tố cáo mình. */
    let danhThucCu = 0;
    const elCu = win.document.createElement('video');
    elCu.muted = true;
    elCu.onloadeddata = () => { danhThucCu += 1; };
    elCu.onseeked = () => { danhThucCu += 1; };
    elCu.src = 'file:///x/b.mkv';
    await new Promise((r) => setTimeout(r, 20));
    check('ĐỐI CHỨNG ĐỎ — thẻ theo mã CŨ (không `onerror`): vòng vẽ KHÔNG bao giờ được đánh thức',
      danhThucCu === 0 && (elCu as HTMLVideoElement).error?.code === 4, `${danhThucCu} lần`);

    // Đối chứng dương của chính bàn đo: vỏ `.mp4` phải nạp được, không được đỏ.
    let danhThucMp4 = 0;
    const elMp4 = VP.theBrollCho(new Map(), 'ov-a2', 'file:///x/b.mp4', () => { danhThucMp4 += 1; });
    await new Promise((r) => setTimeout(r, 20));
    check('ĐỐI CHỨNG DƯƠNG — vỏ `.mp4` nạp được: không đỏ, khung sẵn sàng vẽ',
      !VP.brollHongGiaiMa(elMp4) && danhThucMp4 > 0 && elMp4.videoWidth === 320);
  }

  // ── B · KHUNG XEM: có nhãn hay không, có vẽ hay không ───────────────────────────────────
  console.log('\n─── B · khung xem (jsdom + store thật + ngòi bút 2D có sổ)');
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  const dungCanh = async (duoi: string, id: string) => {
    await act(async () => {
      const st = useStore.getState();
      st.clearAll();
      st.setSourceRef(A_NGUON as never);
      st.loadSourceClip(A_NGUON.name, 100);
      st.setVideoSource('blob:http://localhost/V', A_NGUON.name, 100);
      st.setCurrentTime(1);
      st.addOverlay({
        id, type: 'video', text: `canh-quay.${duoi}`, contentUrl: `file:///x/canh-quay.${duoi}`,
        sourcePath: `/x/canh-quay.${duoi}`, startTime: 0, duration: 10, sourceInSec: 0,
        positionX: 50, positionY: 50, heightPercent: 18, opacity: 1,
      } as never);
    });
  };

  await dungCanh('mp4', 'ov-mp4');
  hopCanvas.w = 0;
  hopCanvas.h = 0;
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(VP.VideoPlayer)));
  });
  const stage = host.querySelector('[data-overlay-stage]') as HTMLElement | null;
  check('sân khấu lên DOM', Boolean(stage));
  if (stage) {
    hopCanvas.w = Math.round(parseFloat(stage.style.width)) || STAGE_W;
    hopCanvas.h = Math.round(parseFloat(stage.style.height)) || STAGE_H;
  }
  daVe.length = 0;
  await nhip(120);
  check('B-roll `.mp4`: CÓ vẽ thẻ <video> lên khung xem', daVe.includes('video'), daVe.join(',') || '(không vẽ gì)');
  check('B-roll `.mp4`: KHÔNG mọc nhãn — không nói cái không có',
    host.querySelector('[data-broll-chua-ve]') === null);

  await dungCanh('mkv', 'ov-mkv');
  daVe.length = 0;
  await nhip(120);
  const nhan = host.querySelector('[data-broll-chua-ve]') as HTMLElement | null;
  check('B-roll `.mkv`: KHÔNG vẽ thẻ <video> nào (webview từ chối vỏ này)', !daVe.includes('video'), daVe.join(','));
  check('B-roll `.mkv`: CÓ nhãn `[data-broll-chua-ve]` dưới mép sân khấu', Boolean(nhan));
  check('nhãn nói ĐÚNG hai vế: xem trước không được VÀ FFmpeg vẫn cắt được',
    (nhan?.textContent ?? '').includes(CAU), (nhan?.textContent ?? '').slice(0, 90));
  check('nhãn gọi ĐÚNG TÊN đoạn hỏng (bàn dựng có thể có bốn đoạn B-roll)',
    (nhan?.querySelector('span')?.getAttribute('title') ?? '').includes('canh-quay.mkv'),
    nhan?.querySelector('span')?.getAttribute('title') ?? '(không có title)');

  // Đổi lại sang .mp4 trên CÙNG lớp phủ: nhãn phải TẮT — sổ không được kẹt một câu cũ.
  await act(async () => {
    useStore.getState().updateOverlay('ov-mkv', {
      contentUrl: 'file:///x/canh-quay.mp4', text: 'canh-quay.mp4',
    } as never);
  });
  await nhip(140);
  check('đổi file `.mkv` → `.mp4` trên cùng lớp phủ: nhãn TẮT (không kẹt câu cũ)',
    host.querySelector('[data-broll-chua-ve]') === null);

  await act(async () => {
    root.unmount();
  });

  /* ── E · CHỈ VẼ THẺ ĐÃ TRÌNH KHUNG (13/09, gate `check:cut:fc2:app`) ─────────────────────────
     ĐO TRÊN BẢN CÀI (WKWebView, sân chẩn đoán, không phải jsdom): thẻ B-roll vừa `loadeddata` +
     `seeked` báo `readyState 4`, vòng vẽ gọi `drawImage` NGAY — lượt vẽ ấy KHOÁ LUỒNG CHÍNH 1 001 ms
     và KHÔNG ra một pixel; khung đầu tiên chỉ được TRÌNH (rVFC) sau đó, và không ai đánh thức vòng
     vẽ lần nữa ⇒ khung xem trống tới khi người dựng kéo đầu đọc. Chờ rVFC trước khi vẽ: lượt dài
     nhất 7 ms, B-roll hiện sau ~30 ms. jsdom không có rVFC nên bàn này dựng một bản GIẢ đúng hợp
     đồng (hẹn → trình khung → gọi lại) — nó đo HỢP ĐỒNG của vòng vẽ, còn pixel và mili-giây thật
     là việc của gate `.app`. */
  console.log('\n─── E · chỉ vẽ thẻ B-roll đã TRÌNH khung (rVFC)');
  {
    /* Hai khe <video> CHÍNH của player cũng hẹn rVFC (chúng nằm TRONG DOM); thẻ B-roll thì không bao
       giờ được gắn vào DOM — `isConnected` là cái tách hai loại, nên mọi phép đếm dưới đây chỉ đếm thẻ
       B-roll. */
    const hen = new Map<number, { el: HTMLVideoElement; cb: (t: number, m: { mediaTime: number }) => void }>();
    const henBroll = () => [...hen.values()].filter((h) => !h.el.isConnected).length;
    let soHen = 0;
    let soHuy = 0;
    const proto = win.HTMLVideoElement.prototype as any;
    proto.requestVideoFrameCallback = function (cb: (t: number, m: { mediaTime: number }) => void) {
      soHen += 1;
      hen.set(soHen, { el: this, cb });
      return soHen;
    };
    proto.cancelVideoFrameCallback = function (id: number) {
      const h = hen.get(id);
      if (h && hen.delete(id) && !h.el.isConnected) soHuy += 1;
    };
    /** WebKit trình một khung cho MỌI thẻ đang hẹn — gọi lại từng lời hẹn đúng một lần. */
    const trinhKhung = () => {
      const ds = [...hen.values()];
      hen.clear();
      for (const h of ds) h.cb(0, { mediaTime: 1 });
    };
    const hostE = win.document.createElement('div');
    win.document.body.appendChild(hostE);
    const rootE = createRoot(hostE);
    await dungCanh('mp4', 'ov-e');
    await act(async () => {
      rootE.render(React.createElement(React.StrictMode, null, React.createElement(VP.VideoPlayer)));
    });
    const stageE = hostE.querySelector('[data-overlay-stage]') as HTMLElement | null;
    if (stageE) {
      hopCanvas.w = Math.round(parseFloat(stageE.style.width)) || STAGE_W;
      hopCanvas.h = Math.round(parseFloat(stageE.style.height)) || STAGE_H;
    }
    daVe.length = 0;
    await nhip(120);
    check('thẻ đã `readyState 4` nhưng CHƯA trình khung ⇒ KHÔNG `drawImage` (WKWebView: lượt ấy khoá luồng chính 1 s)',
      !daVe.includes('video') && henBroll() === 1, `vẽ: ${daVe.join(',') || '(không)'} · hẹn rVFC của thẻ B-roll: ${henBroll()}`);
    await act(async () => {
      trinhKhung();
    });
    await nhip(60);
    check('rVFC báo khung ĐÃ TRÌNH ⇒ vòng vẽ được đánh thức và vẽ thẻ', daVe.includes('video'), daVe.join(',') || '(không vẽ gì)');
    check('…và hẹn tiếp khung sau (đúng một lời hẹn đang chờ cho thẻ ấy)', henBroll() === 1, String(henBroll()));

    /* THẺ ĐANG PHÁT KHÔNG ĐƯỢC ĐÁNH THỨC VÒNG VẼ MỖI KHUNG (soát chéo 13/09): phát rồi ẩn player
       (chế độ watermark) ⇒ vòng vẽ bỏ cuộc trước khi dừng thẻ; đánh thức ở mọi khung là một rAF + một
       lượt vẽ hụt cho từng khung. Khung đầu tiên và khung khi thẻ ĐANG DỪNG (tua) thì vẫn đánh thức. */
    const theE = [...hen.values()].find((h) => !h.el.isConnected)?.el;
    await act(async () => {
      void theE?.play();
    });
    daVe.length = 0;
    await act(async () => {
      trinhKhung();
    });
    await nhip(60);
    check('thẻ B-roll ĐANG PHÁT trình khung mới ⇒ KHÔNG đánh thức vòng vẽ đang ngủ', !!theE && !theE.paused && !daVe.includes('video'), `vẽ: ${daVe.join(',') || '(không)'}`);
    await act(async () => {
      theE?.pause();
    });
    await act(async () => {
      trinhKhung();
    });
    await nhip(60);
    check('[đối chứng dương] cùng thẻ ấy ĐANG DỪNG trình khung mới (tua) ⇒ CÓ đánh thức và vẽ', !!theE && theE.paused && daVe.includes('video'), `vẽ: ${daVe.join(',') || '(không)'}`);

    // Đổi file trên CÙNG lớp phủ: `emptied` ⇒ khung cũ không còn là bằng chứng.
    await act(async () => {
      useStore.getState().updateOverlay('ov-e', { contentUrl: 'file:///x/canh-khac.mp4', text: 'canh-khac.mp4' } as never);
    });
    daVe.length = 0;
    await nhip(120);
    check('đổi file ⇒ quên khung cũ: nguồn mới `readyState 4` mà chưa trình khung thì KHÔNG vẽ', !daVe.includes('video'), daVe.join(','));
    await act(async () => {
      trinhKhung();
    });
    await nhip(60);
    check('…khung của nguồn MỚI trình ⇒ vẽ lại', daVe.includes('video'), daVe.join(',') || '(không vẽ gì)');

    // Xoá lớp ⇒ thẻ bị thả ⇒ lời hẹn rVFC phải bị HUỶ, không nằm lại trên một thẻ đã gỡ nguồn.
    const huyTruoc = soHuy;
    await act(async () => {
      useStore.getState().deleteOverlay('ov-e');
    });
    await nhip(60);
    check('xoá lớp ⇒ lời hẹn rVFC của thẻ bị HUỶ', soHuy - huyTruoc === 1 && henBroll() === 0, `huỷ ${soHuy - huyTruoc} · còn ${henBroll()}`);
    await act(async () => {
      rootE.unmount();
    });
    hostE.remove();
    delete proto.requestVideoFrameCallback;
    delete proto.cancelVideoFrameCallback;
  }

  // ── C · Ô XEM NHỎ CỦA INSPECTOR ─────────────────────────────────────────────────────────
  console.log('\n─── C · ô xem nhỏ trong bảng Nội dung');
  {
    const hostI = win.document.createElement('div');
    win.document.body.appendChild(hostI);
    const rootI = createRoot(hostI);
    await act(async () => {
      const st = useStore.getState();
      st.clearAll();
      st.setSourceRef(A_NGUON as never);
      st.loadSourceClip(A_NGUON.name, 100);
      st.addOverlay({
        id: 'ov-i', type: 'video', text: 'canh-quay.mkv', contentUrl: 'file:///x/canh-quay.mkv',
        sourcePath: '/x/canh-quay.mkv', startTime: 0, duration: 10, sourceInSec: 0,
        positionX: 50, positionY: 50, heightPercent: 18, opacity: 1,
      } as never);
      st.setSelectedOverlayId('ov-i');
    });
    await act(async () => {
      rootI.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector)));
    });
    await nhip(30);
    const oXem = hostI.querySelector('[data-overlay-nhom="noidung"] img') as HTMLImageElement | null;
    check('ĐỐI CHỨNG DƯƠNG — chưa hỏng thì có ô xem nhỏ và KHÔNG có dòng báo',
      Boolean(oXem) && hostI.querySelector('[data-broll-o-xem-hong]') === null);
    await act(async () => {
      oXem?.dispatchEvent(new win.Event('error'));
    });
    await nhip(20);
    const dong = hostI.querySelector('[data-broll-o-xem-hong]') as HTMLElement | null;
    check('ô xem nhỏ hỏng ⇒ MỌC một dòng nói ra, đúng câu chữ của nhãn sân khấu',
      (dong?.textContent ?? '').includes(CAU), dong?.textContent ?? '(không có dòng nào)');
    check('ô ảnh VỠ biến mất — không để một biểu tượng hỏng thay cho một câu',
      hostI.querySelector('[data-overlay-nhom="noidung"] img') === null);
    check('tên file vẫn còn đó — người dựng phải biết đoạn nào',
      (hostI.querySelector('[data-overlay-nhom="noidung"]')?.textContent ?? '').includes('canh-quay.mkv'));
    await act(async () => {
      rootI.unmount();
    });
  }

  // ── D · FFMPEG NUNG THẬT VỎ .mkv VÀ .avi (vế «đừng cắt đuôi») ───────────────────────────
  console.log('\n─── D · ffmpeg nung thật (qua ĐÚNG argv sản xuất)');
  if (!existsSync(FFMPEG)) {
    check('có sidecar ffmpeg', false, FFMPEG);
  } else {
    const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
    const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
    const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/brollxem', mode: 'precise', encoder: 'h264', quality: 26 };
    const work = mkdtempSync(join(tmpdir(), 'sky-brollxem-'));
    try {
      const nen = join(work, 'nen.mp4');
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=4',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nen]);
      for (const duoi of ['mkv', 'avi']) {
        const bro = join(work, `bro.${duoi}`);
        await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
          '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=30:d=4',
          '-c:v', 'libx264', '-pix_fmt', 'yuv420p', bro]);
        const ra = join(work, `ra-${duoi}.mp4`);
        const argv = buildCutArgs({
          inputPath: nen, outputPath: ra, start: 0, end: 4, mode: 'precise',
          settings: settings as never, probe: null,
          addIns: { videos: [{ path: bro, startSec: 1, endSec: 3, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30 }] } as never,
        } as never);
        await run(FFMPEG, argv);
        const { stdout } = (await run(FFMPEG,
          ['-hide_banner', '-loglevel', 'error', '-ss', '2', '-i', ra, '-frames:v', '1',
            '-vf', 'format=rgb24,crop=1:1:160:120', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
          { encoding: 'buffer' } as never)) as unknown as { stdout: Buffer };
        const [r, g, b] = [stdout[0], stdout[1], stdout[2]];
        check(`vỏ .${duoi}: ffmpeg NUNG ĐƯỢC vào file ra (pixel giữa khung t=2 → rgb(${r},${g},${b}), phải ĐỎ)`,
          r > 200 && g < 60 && b < 60, `rgb(${r},${g},${b})`);
      }
      /* Vế thứ hai của cùng một sự thật: bộ chọn vẫn phải MỜI hai vỏ ấy. Đây KHÔNG phải một
         phép thử trang trí — nó là cái chốt giữ cho người sau khỏi «chữa» mũi này bằng cách
         xoá hai đuôi khỏi hộp chọn, tức vứt một khả năng mà hai phép ngay trên vừa đo được. */
      const rs = readFileSync(CUT_RS, 'utf8');
      const dong = rs.split('\n').find((l) => l.includes('"video" => Some(("Video"')) ?? '';
      check('bộ chọn B-roll VẪN mời `mkv` và `avi` (ffmpeg nung được ⇒ cắt đi là mất khả năng thật)',
        dong.includes('"mkv"') && dong.includes('"avi"'), dong.trim().slice(0, 120));
    } catch (e) {
      check('khối render thật chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 500));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  console.log('');
  if (truot.length > 0) {
    console.log(`✗ B-ROLL XEM TRƯỚC: ${truot.length} phép trượt (${dat} đạt) — ${truot.join(' · ')}`);
    process.exit(1);
  }
  console.log(`✓ B-roll xem trước — ${dat} phép: đường lỗi của thẻ (kèm đối chứng đỏ) · nhãn trên sân khấu · ô xem nhỏ của Inspector · ffmpeg nung thật vỏ .mkv/.avi.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
