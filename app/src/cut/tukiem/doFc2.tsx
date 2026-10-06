/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * FC-2 TRÊN BẢN `.app` — `?kichban=fc2` (11/09 tối)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-fc2.mjs` (gate `check:cut:fc2:app`).
 *
 * Bốn mũi của FC-2 đều đã có cổng jsdom + render thật bằng sidecar, và chúng chứng minh ĐƯỜNG
 * XUẤT đúng. Thứ chúng KHÔNG chứng minh được là LỚP VẼ XEM THỬ — vì jsdom không có
 * `CanvasRenderingContext2D`, không có `<video>` giải mã được, và không có đồng hồ phát thật:
 *
 *   · B-ROLL vẽ bằng `ctx.drawImage(<video>, …)`. jsdom không giải mã một khung nào, nên câu
 *     «đoạn B-roll có thật sự hiện trên khung xem không» chỉ trả lời được ở đây.
 *   · ĐƯỜNG CONG đọc `giaTriKenh` rồi vẽ — nhưng «vẽ ĐÚNG CHỖ» là một con số pixel.
 *   · MÀN CHUYỂN CẢNH là một `fillRect` có `globalAlpha`; bảng màn đo từ ffmpeg thật, và phép
 *     duy nhất đóng vòng là đọc pixel của chính lớp phủ ấy trong WKWebView.
 *
 * Mỗi phép đều có ĐỐI CHỨNG: đo lúc tính năng TẮT, rồi đo lúc BẬT, và đòi hai số khác nhau theo
 * đúng chiều. Một phép chỉ đo lúc bật là một phép không phân biệt được «vẽ đúng» với «vẽ bừa».
 *
 * GATE NÀY ĐỎ TỪ NGÀY SINH TỚI 13/09 — hai lỗi CỦA GATE và một lỗi THẬT CỦA APP, đo trên bản cài:
 *   · Lưới đếm trên CẢ canvas, trong khi mọi nét vẽ bị `ctx.clip` theo `frameRect`. `clearAll()` đưa
 *     khung xem về 9:16, nguồn 16:9 chỉ phủ một dải ⇒ màn chuyển cảnh đục hoàn toàn mà lưới chỉ thấy
 *     133/361 ô. Nay lưới đặt TRONG khung hình mà player khai (`data-khung-hinh`), và phần viền được
 *     đo riêng như một đối chứng âm (màn không được tràn ra ngoài khung).
 *   · Lớp B-roll thêm bằng `addOverlay` chưa gắn clip nào ⇒ vòng vẽ vẽ MỜ 35 % («không vào file») ⇒
 *     alpha 89, không bao giờ qua ngưỡng 150. Nay đo cả hai vế: chưa gắn ⇒ mờ đúng 35 %; gắn (như
 *     `attachToClipUnderPlayhead` của thước làm) ⇒ đủ.
 *   · LỖI APP: thẻ B-roll vừa `loadeddata`/`seeked` báo `readyState 4` nhưng CHƯA trình khung; vòng vẽ
 *     `drawImage` ngay ⇒ lượt ấy khoá luồng chính 1 001 ms, không ra pixel, rồi ngủ ⇒ khung xem trống
 *     tới khi có gì khác đánh thức. Nay đo cả thời gian tới pixel đầu tiên lẫn khe rAF dài nhất.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../App';
import { initUiScale } from '../../lib/uiScale';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore } from '../store/useStore';
import { loadSourcePathIntoCut } from '../host';
import { TRACK_LOP_PHU } from '../core/track';
import type { OverlayItem } from '../types';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs: number, buocMs = 50): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}
async function danhThucCuaSo(): Promise<void> {
  try {
    const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const cs = w.getCurrentWindow();
    await cs.show();
    await cs.unminimize();
    await cs.setFocus();
  } catch {
    /* thiếu quyền thì chỉ mất một lời mời */
  }
}
interface NhanhDo {
  path: string;
  outputDir: string;
  /** Ba file B-roll khác khổ cho phép «thêm lúc đang dừng» lặp lại — xem người lái. */
  brolls?: string[];
  /** File thứ tư, nguội, cho lượt thêm KHÔNG tua (đường `handleAddBroll`). */
  brollKhongTua?: string;
}

/** Khung hình player đang vẽ vào — chính `frameRect` mà vòng vẽ `clip` theo, khai trên canvas lớp phủ. */
function khungHinh(): { x: number; y: number; w: number; h: number } | null {
  const so = (document.querySelector('[data-lop-phu-ve]')?.getAttribute('data-khung-hinh') ?? '').split(' ').map(Number);
  if (so.length !== 4 || so.some((n) => !Number.isFinite(n)) || so[2] < 16 || so[3] < 16) return null;
  return { x: so[0], y: so[1], w: so[2], h: so[3] };
}

/**
 * KHE rAF DÀI NHẤT trong lúc đo — một lượt vẽ khoá luồng chính (WKWebView + `drawImage` lên thẻ chưa
 * trình khung: 1 001 ms) hiện ra ở đây dù canvas trông vẫn đúng. Trả hàm DỪNG, hàm ấy trả số ms.
 */
function batDoKheRaf(): () => { kheRafMax: number; nhipRaf: number } {
  let dung = false;
  let truoc = -1;
  let dai = 0;
  let nhip = 0;
  const lap = (t: number) => {
    if (dung) return;
    nhip += 1;
    if (truoc >= 0) dai = Math.max(dai, t - truoc);
    truoc = t;
    requestAnimationFrame(lap);
  };
  requestAnimationFrame(lap);
  /* `nhipRaf` — webview có VẼ trong lúc đo không. Cửa sổ bị che/ẩn thì WebKit ngưng cả rAF lẫn rVFC:
     mọi lưới đọc 0 ô và khe rAF đọc 0 ms — trông y như lỗi của app (đo 13/09 22:22, một lượt giữa hai
     lượt xanh). Người lái phán riêng ca ấy thay vì để nó giả làm năm phép đỏ. */
  return () => {
    dung = true;
    return { kheRafMax: Math.round(dai), nhipRaf: nhip };
  };
}

/**
 * ĐẾM TRÊN LƯỚI, KHÔNG ĐO MỘT ĐIỂM — cùng lẽ đã ghi ở `doMatNa`: khung hình nằm giữa sân khấu và
 * có viền tuỳ tỉ lệ nguồn, nên một điểm chọn theo tỉ lệ CANVAS có thể rơi ra ngoài khung và phép
 * thử đỏ vì hình học sân khấu chứ không vì tính năng.
 *
 * Trả về: số ô CÓ VẼ GÌ ĐÓ (alpha > 40), và trọng tâm ngang của chúng (0…1). Trọng tâm là thứ
 * phân biệt được «lớp phủ ở bên trái» với «ở bên phải» mà không cần biết khung rộng bao nhiêu.
 */
function doLopPhu(): { veO: number; tongO: number; tamNgang: number; alphaTB: number } | null {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-lop-phu-ve]');
  const k = khungHinh();
  if (!canvas || !k || canvas.width < 16 || canvas.height < 16) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let veO = 0;
  let tongO = 0;
  let tongX = 0;
  let tongAlpha = 0;
  // Lưới 19×19 TRONG khung hình (tâm ô, không chạm mép) — `tamNgang` là toạ độ THEO KHUNG (0…1).
  for (let i = 1; i <= 19; i += 1) {
    for (let j = 1; j <= 19; j += 1) {
      const x = Math.round(k.x + (k.w * i) / 20);
      const y = Math.round(k.y + (k.h * j) / 20);
      const d = ctx.getImageData(Math.min(canvas.width - 1, Math.max(0, x)), Math.min(canvas.height - 1, Math.max(0, y)), 1, 1).data;
      tongO += 1;
      if (d[3] > 40) {
        veO += 1;
        tongX += i / 20;
        tongAlpha += d[3];
      }
    }
  }
  return {
    veO,
    tongO,
    tamNgang: veO > 0 ? Math.round((tongX / veO) * 1000) / 1000 : -1,
    alphaTB: veO > 0 ? Math.round(tongAlpha / veO) : 0,
  };
}

/** Đối chứng âm của phép cắt khung: điểm lưới 19×19 của CẢ canvas nằm NGOÀI khung hình (cách mép ≥ 3 px). */
function doNgoaiKhung(): { veO: number; tongO: number } | null {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-lop-phu-ve]');
  const k = khungHinh();
  const ctx = canvas?.getContext('2d');
  if (!canvas || !k || !ctx) return null;
  let veO = 0;
  let tongO = 0;
  for (let i = 1; i <= 19; i += 1) {
    for (let j = 1; j <= 19; j += 1) {
      const x = Math.round((canvas.width * i) / 20);
      const y = Math.round((canvas.height * j) / 20);
      const trong = x >= k.x - 3 && x <= k.x + k.w + 3 && y >= k.y - 3 && y <= k.y + k.h + 3;
      if (trong) continue;
      tongO += 1;
      if (ctx.getImageData(x, y, 1, 1).data[3] > 40) veO += 1;
    }
  }
  return { veO, tongO };
}

export async function chayDoFc2(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[FC2] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  const loiCuaSo: string[] = [];
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
    const fx = ds[0];
    if (!fx?.path) throw new Error('SKY_SELFTEST_FIXTURE cần `path`');

    window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message}`));
    window.addEventListener('unhandledrejection', (e) =>
      loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`),
    );

    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    await ngu(1_200);

    useStore.getState().clearAll();
    loadSourcePathIntoCut(fx.path);
    const coNguon = await cho(
      () => useStore.getState().sources.length > 0 && useStore.getState().probe !== null,
      15_000,
      150,
    );
    if (!coNguon) throw new Error(`fixture không vào được store Cut sau 15 s (lỗi: ${loiCuaSo.join(' | ') || 'không'})`);
    const probe = useStore.getState().probe;
    const d = probe?.durationSec ?? 0;
    if (!(d > 0)) throw new Error('store thiếu độ dài nguồn');
    const cuoi = Math.min(8, d);
    useStore.getState().setSegments([
      { id: 'A', startTime: 0, endTime: cuoi, timelineStart: 0, tag: 'A', isRetained: true },
    ]);
    await ngu(600);
    buoc.coLopPhu = document.querySelector('[data-lop-phu-ve]') !== null;

    /* ── 1 · B-ROLL: có thật sự hiện trên khung xem không ────────────────────────────────
       ĐỐI CHỨNG: đo TRƯỚC khi thêm (phải trống), rồi sau khi thêm và đợi thẻ <video> có khung. */
    buoc.truocBroll = doLopPhu();
    const broMau: OverlayItem = {
      id: 'mau', type: 'video', contentUrl: '', sourcePath: '', text: '', startTime: 0, duration: cuoi, sourceInSec: 0,
      positionX: 50, positionY: 50, opacity: 1, heightPercent: 40, trackId: TRACK_LOP_PHU,
    };
    /* LẶP LẠI trên ba file khác khổ: mỗi lần một thẻ mới nạp nguội — cuộc đua 13/09 không phải lần nào
       cũng thua, nên một lượt thêm đơn lẻ không phải bằng chứng. Lớp thử được xoá trước lớp kế, và cả loạt chạy TRƯỚC `br1` để canvas trống lúc đo. */
    const thuThem: unknown[] = [];
    for (const [k, duong] of (fx.brolls ?? []).entries()) {
      const id = `br-thu-${k}`;
      const dungKhe = batDoKheRaf();
      const t0 = performance.now();
      useStore.getState().addOverlay({ ...broMau, id, contentUrl: core.convertFileSrc(duong), sourcePath: duong, text: `thu-${k}` });
      useStore.getState().setCurrentTime(1 + (k + 1) * 0.1);
      const co = await cho(() => (doLopPhu()?.veO ?? 0) >= 8, 2_500, 100);
      thuThem.push({
        kho: duong.split('/').pop()?.replace(/^broll-|\.mp4$/g, ''),
        msToiHinh: co ? Math.round(performance.now() - t0) : null,
        o: doLopPhu(),
        ...dungKhe(),
      });
      useStore.getState().deleteOverlay(id);
      await ngu(300);
    }
    /* ĐƯỜNG CỦA THƯỚC (`handleAddBroll`): lớp đặt TẠI đầu đọc, `sourceInSec` 0 ⇒ đích trong file = 0 ⇒
       thẻ KHÔNG tua, không có `seeked`. Chỉ `loadeddata` + khung đầu tiên — phải hiện như ba lượt trên. */
    if (fx.brollKhongTua) {
      const dungKhe = batDoKheRaf();
      const t0 = performance.now();
      const dauDoc = useStore.getState().currentTime;
      useStore.getState().addOverlay({ ...broMau, id: 'br-thu-khongtua', startTime: dauDoc, contentUrl: core.convertFileSrc(fx.brollKhongTua), sourcePath: fx.brollKhongTua, text: 'thu-khongtua' });
      const co = await cho(() => (doLopPhu()?.veO ?? 0) >= 8, 2_500, 100);
      thuThem.push({ kho: 'không tua', msToiHinh: co ? Math.round(performance.now() - t0) : null, o: doLopPhu(), ...dungKhe() });
      useStore.getState().deleteOverlay('br-thu-khongtua');
      await ngu(300);
    }
    buoc.thuThem = thuThem;
    buoc.sauThu = doLopPhu();
    useStore.getState().setCurrentTime(1);
    await ngu(300);

    const bro: OverlayItem = {
      id: 'br1',
      type: 'video',
      contentUrl: useStore.getState().videoUrl ?? '',
      sourcePath: fx.path,
      text: 'broll',
      startTime: 0,
      duration: cuoi,
      sourceInSec: 0,
      positionX: 50,
      positionY: 50,
      opacity: 1,
      heightPercent: 40,
      trackId: TRACK_LOP_PHU,
    };
    buoc.khung = khungHinh();
    const cv = document.querySelector<HTMLCanvasElement>('[data-lop-phu-ve]');
    buoc.canvas = cv ? [cv.width, cv.height] : null;
    const dungDoKhe = batDoKheRaf();
    const t0Them = performance.now();
    useStore.getState().addOverlay(bro);
    useStore.getState().setCurrentTime(1);
    /* Thẻ <video> ẩn phải nạp và TRÌNH một khung trước khi canvas vẽ được nó. Hạn 2,5 s cho cả hai
       việc; lỗi 13/09 là «không bao giờ» (vòng vẽ ngủ sau một lượt vẽ trống), không phải «chậm». */
    const coHinh = await cho(() => (doLopPhu()?.veO ?? 0) >= 8, 2_500, 100);
    buoc.msToiHinh = coHinh ? Math.round(performance.now() - t0Them) : null;
    buoc.sauBroll = doLopPhu();
    const kheBr1 = dungDoKhe();
    buoc.kheRafMax = kheBr1.kheRafMax;
    buoc.nhipRaf = kheBr1.nhipRaf;

    /* GẮN vào clip dưới đầu đọc — đúng việc `attachToClipUnderPlayhead` của thước làm khi người dựng thả
       một lớp. Chưa gắn thì vòng vẽ cố ý vẽ MỜ 35 % («lớp này không vào file»); gắn rồi phải đủ. */
    useStore.getState().attachOverlayToSegment('A', 'br1');
    await ngu(600);
    buoc.sauGan = doLopPhu();

    /* ── 2 · ĐƯỜNG CONG: mốc x đưa lớp phủ từ trái sang phải ────────────────────────────
       Hai số trọng tâm ngang phải KHÁC NHAU theo đúng chiều — đó là phép duy nhất phân biệt
       «đọc đường cong» với «vẽ ở giá trị tĩnh». */
    useStore.getState().updateOverlay('br1', {
      duongCong: { x: [{ tSec: 0, giaTri: 20 }, { tSec: cuoi, giaTri: 80 }] },
    });
    useStore.getState().setCurrentTime(0.2);
    await ngu(900);
    buoc.congDau = doLopPhu();
    useStore.getState().setCurrentTime(Math.max(0.3, cuoi - 0.3));
    await ngu(900);
    buoc.congCuoi = doLopPhu();

    /* ── 3 · HÀNG ẨN: lớp phủ biến khỏi khung xem ───────────────────────────────────────── */
    useStore.getState().datCongTacTrack(TRACK_LOP_PHU, { hidden: true });
    await ngu(900);
    buoc.khiAn = doLopPhu();
    useStore.getState().datCongTacTrack(TRACK_LOP_PHU, { hidden: false });
    await ngu(600);

    /* ── 3b · PHÉP CẮT KHUNG (`ctx.clip`) CÓ MẮT — soát chéo 13/09 ─────────────────────────────
       Màn chuyển cảnh vốn vẽ ĐÚNG bằng khung, nên «0 ô ngoài khung» lúc có màn không nói gì về phép
       cắt. Lớp này VẮT QUA MÉP TRÊN khung (tâm ở 2 % cao): nửa trên của nó rơi vào dải viền — chỉ
       phép cắt mới giữ được dải ấy trống. */
    useStore.getState().updateOverlay('br1', { positionY: 2, duongCong: undefined, positionX: 50 });
    useStore.getState().setCurrentTime(1);
    await ngu(900);
    buoc.vatMepTrong = doLopPhu();
    buoc.vatMepNgoai = doNgoaiKhung();
    useStore.getState().updateOverlay('br1', { positionY: 50 });
    await ngu(300);

    /* ── 4 · MÀN CHUYỂN CẢNH: hai mảnh cùng nhóm gộp, chìm qua đen ──────────────────────
       Đo ở GIỮA cửa sổ (màn đục hoàn toàn ở P = 0,20) và ở NGOÀI cửa sổ (không màn nào). */
    useStore.getState().deleteOverlay('br1');
    await ngu(400);
    const nua = Math.max(1, Math.floor(cuoi / 2));
    useStore.getState().setSegments([
      { id: 'A', startTime: 0, endTime: nua, timelineStart: 0, tag: 'A', isRetained: true, mergeGroupId: 'g1', chuyenCanhRa: { kieu: 'fadeblack', giay: 1 } },
      { id: 'B', startTime: nua, endTime: cuoi, timelineStart: nua, tag: 'B', isRetained: true, mergeGroupId: 'g1' },
    ] as never);
    await ngu(700);
    useStore.getState().setCurrentTime(Math.max(0, nua - 0.8));
    await ngu(900);
    buoc.trongChuyenCanh = doLopPhu();
    buoc.trongChuyenCanhNgoaiKhung = doNgoaiKhung();
    useStore.getState().setCurrentTime(Math.max(0, nua - 2.5));
    await ngu(900);
    buoc.ngoaiChuyenCanh = doLopPhu();
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  }
  buoc.loiCuaSo = loiCuaSo;
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}
