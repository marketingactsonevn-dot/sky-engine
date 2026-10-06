/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * TRẦN SỐ NGUỒN CÓ THẬT KHÔNG — ĐO TRONG WEBVIEW THẬT CỦA APP (08/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss: «app chỉ cho tối đa 6 source, tôi không muốn giới hạn như vậy». Trần ấy là hằng
 * `MAX_SOURCES = 6` trong `store/sources.ts` (nay đã thành `tranNguon()`), và CHÍNH chú thích
 * của nó lúc ấy tự khai là một con số ĐẶT TẠM:
 *   «chưa đo RAM thật (bản web giữ objectURL per-file); desktop chỉ giữ path+probe nên rẻ,
 *    trần thật nằm ở UX danh sách.»
 * Tức chưa ai đo. Trang này đo, TRƯỚC khi ai đó gỡ hay giữ trần.
 *
 * WHY IN THE REAL APP, NOT jsdom. Three of the five figures do not exist outside WKWebView: the
 * WebContent process RSS, how many `<video>` elements WebKit keeps alive at once, and the paint rate
 * while scrolling the timeline. jsdom answers all three on its own (`docs/BAY-FAST-CUT.md` §C-46),
 * so every number it gives is made up.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * BA ĐỐI CHỨNG DƯƠNG — RA 0 Ở BẤT CỨ CÁI NÀO THÌ VỨT CẢ LƯỢT
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *   DC1 · DOES rAF FIRE (`docs/BAY-NATIVE.md` §C-39). A window that is not composited makes
 *         WKWebView freeze `rAF`; every paint-rate figure is then a stopped clock, not a smooth app.
 *   DC2 · MÁY ĐO NHỊP CÓ THẤY MỘT CÚ KẸT KHÔNG. Mỗi lượt đo nhịp cuộn cố ý ĐỐT 150 ms ở khung
 *         thứ 20. Thước không nhìn thấy cú đốt ấy thì nó cũng không nhìn thấy cú kẹt thật.
 *   DC3 · MÁY ĐO RAM CÓ ĐANG NHÌN ĐÚNG TIẾN TRÌNH KHÔNG. Cuối lượt, trang cấp phát 256 MB và
 *         CHẠM từng trang 4 KB (không chạm thì macOS chưa cấp trang thật, RSS không nhúc nhích).
 *         Người lái phải thấy RSS nhảy ≥ 150 MB trong cửa sổ thời gian ấy. Không thấy ⇒ nó đang
 *         đo nhầm tiến trình (WebContent của app Boss đang mở chẳng hạn) ⇒ mọi số RAM là rác.
 *
 * TRANG NÀY CHỈ ĐO. Mọi phán quyết nằm ở `app/scripts/tukiem/chay-do-nguon.mjs`.
 */
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Timeline } from '../components/Timeline/Timeline';
import { engine, sourcePlaybackUrl } from '../engine';
import type { SourceRef } from '../engine/types';
import { tamDungThumbnailKhiNhap } from '../services/thumbnailService';
import { tamDungSongKhiNhap } from '../services/songService';
import { useStore } from '../store/useStore';
import { exactTimelineDuration } from '../core/segmentQueries';

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const khung = (): Promise<number> => new Promise((r) => { requestAnimationFrame(r); });
const lam = (x: number, n = 1): number => Number(x.toFixed(n));

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/** Mốc dừng — đo đầy đủ tại đây. Giữa các mốc chỉ nạp. */
const MOC = [6, 12, 24, 48, 96];

interface NhanhDo { nhanh: string; path: string }

interface NhipCuon {
  soKhung: number;
  p50: number;
  p95: number;
  /** Đỉnh KHÔNG tính khung bị đốt của DC2. */
  dinh: number;
  /** Khung dài hơn 32 ms (dưới 30 fps), không tính khung đốt. */
  khungRoi: number;
  /** DC2 — độ dài đo được của khung bị đốt 150 ms. < 120 ⇒ thước mù. */
  dc2KhungDot: number;
}

interface MocDo {
  n: number;
  /** `Date.now()` lúc chốt mốc — người lái dùng để tra RSS trong chuỗi thời gian của nó. */
  tMoc: number;
  tMocHet: number;
  /** Đường nào đã dùng để thêm nguồn: `addSourceEntry` thật, hay lối vòng qua setState. */
  duong: string;
  soNguon: number;
  soClip: number;
  soThe: number;
  soVideo: number;
  soAnh: number;
  /** Nguồn thứ N: ffprobe + dựng URL phát (I/O thật, không phải giá của store). */
  msIO: number;
  /** Nguồn thứ N: TOÀN BỘ phần ghi store (addSourceEntry + loadSourceClip + updateSourceMedia). */
  msStore: number;
  /** Từ lúc ghi store xong tới khung vẽ thứ hai — giá React commit + layout của timeline. */
  msVeLaiSauKhiThem: number;
  /** Bỏ `<Timeline>` rồi dựng lại từ đầu: giá DỰNG TIMELINE ở N nguồn. */
  msDungLaiTimeline: number;
  nhip: NhipCuon;
}

/** Đo nhịp vẽ khi cuộn — có DC2 gài sẵn ở khung thứ 20. */
async function doNhipCuon(cuon: HTMLElement | null): Promise<NhipCuon> {
  const SO_KHUNG = 90;
  const DOT_TAI = 20;
  const delta: number[] = [];
  let dc2 = 0;
  const rong = cuon ? Math.max(1, cuon.scrollWidth - cuon.clientWidth) : 0;
  const buoc = rong > 0 ? Math.max(4, Math.floor(rong / SO_KHUNG)) : 0;
  let truoc = performance.now();
  for (let i = 0; i < SO_KHUNG; i += 1) {
    await khung();
    const nay = performance.now();
    const d = nay - truoc;
    truoc = nay;
    if (i === DOT_TAI + 1) dc2 = d;
    else if (i > 0) delta.push(d);
    if (cuon && buoc > 0) {
      cuon.scrollLeft = (cuon.scrollLeft + buoc) % (rong + 1);
    }
    /* DC2 — ĐỐT 150 ms Ở LUỒNG CHÍNH. Khung KẾ TIẾP phải dài ra tương ứng; không dài ra nghĩa là
       thước này không nhìn thấy cú kẹt, và mọi số p95 bên dưới là số của một thước mù. */
    if (i === DOT_TAI) {
      const het = performance.now() + 150;
      while (performance.now() < het) { /* đốt có chủ ý */ }
      truoc = performance.now() - 150; // giữ nguyên mốc: khung kế phải gánh cả 150 ms
    }
  }
  const sap = [...delta].sort((a, b) => a - b);
  const q = (p: number): number => (sap.length ? sap[Math.min(sap.length - 1, Math.floor(sap.length * p))] : 0);
  return {
    soKhung: delta.length,
    p50: lam(q(0.5), 2),
    p95: lam(q(0.95), 2),
    dinh: lam(sap.length ? sap[sap.length - 1] : 0, 2),
    khungRoi: delta.filter((d) => d > 32).length,
    dc2KhungDot: lam(dc2, 2),
  };
}

export async function chayDoNguon(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[NGUON] không nộp được kết quả', e);
    }
  };
  try {
    await nop(await doThat(core));
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? e.stack || e.message : e) });
  }
}

async function doThat(core: typeof import('@tauri-apps/api/core')): Promise<Record<string, unknown>> {
  const cauHinh = await core.invoke<{ fixtures?: unknown }>('tu_kiem_cau_hinh');
  const ds = (Array.isArray(cauHinh?.fixtures) ? cauHinh.fixtures : []) as NhanhDo[];
  const hinh = ds.filter((f) => f.nhanh?.startsWith('n')).sort((a, b) => a.nhanh.localeCompare(b.nhanh));
  if (hinh.length < MOC[MOC.length - 1]) {
    return { ok: false, loi: `cần ${MOC[MOC.length - 1]} nhánh fixture, chỉ có ${hinh.length}` };
  }

  /* ── DC1 · does rAF fire (`docs/BAY-NATIVE.md` §C-39) ─────────────────────────────── */
  let demRaf = 0;
  {
    const h = (): void => { demRaf += 1; requestAnimationFrame(h); };
    requestAnimationFrame(h);
    await ngu(500);
  }
  if (demRaf === 0) {
    return { ok: false, loi: 'DC1 ĐỎ: requestAnimationFrame KHÔNG bắn (bẫy #39) — cửa sổ không được composite, mọi số nhịp vẽ phải vứt', demRaf };
  }

  /* ── DC3 · CHẠY TRƯỚC MỌI THỨ, VÀ NÓ LÀ CÚ HIỆU CHUẨN CHỨ KHÔNG CHỈ LÀ MỘT PHÉP KIỂM ──────
     Bài học của lượt đo thứ ba (08/09): trên máy Boss có SẴN một app WebKit khác đang chạy, và
     mọi mẹo đoán «pid nào là của tôi» đều đoán trượt — lượt ấy đọc ra 1250 MB ở 6 nguồn và DC3
     ra −24 MB, tức thước đang nhìn một tiến trình khác. Nên đừng đoán: PHÁT MỘT TÍN HIỆU rồi
     nhận ra tiến trình nào đáp lại. Trang phồng 256 MB và CHẠM từng trang 4 KB (không chạm thì
     macOS chưa cấp trang thật); người lái khoá vào đúng pid nào phình lên theo. Từ đó trở đi
     mọi số RAM đều đọc trên riêng pid ấy. Đối chứng dương và cây thước là MỘT. */
  const tPhongLen = Date.now();
  let bong: Uint8Array | null = new Uint8Array(256 * 1024 * 1024);
  for (let i = 0; i < bong.length; i += 4096) bong[i] = 1;
  await ngu(3000);
  const tPhongHet = Date.now();
  bong = null;
  await ngu(3000);
  const tXep = Date.now();

  /* ── DÀN CẢNH ──────────────────────────────────────────────────────────────────────────── */
  useStore.getState().clearAll();
  /* NỀN <video> TRƯỚC KHI MOUNT. `thumbnailService` giữ MỘT thẻ `<video>` worker singleton gắn
     thẳng vào `document.body` — nó KHÔNG thuộc `<Timeline>` nên không chết theo cú unmount. Đếm
     nền ở đây để phép «có rò không» hỏi đúng câu: SAU khi gỡ có về lại nền không, chứ không phải
     có về 0 không. (Lượt đo đầu 08/09 đỏ đúng vì hỏi sai câu này.) */
  const videoNen = document.querySelectorAll('video').length;
  const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
  host.style.width = '1400px';
  host.style.height = '460px';
  let root: Root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await ngu(10);

  const timCuon = (): HTMLElement | null =>
    host.querySelector<HTMLElement>('[data-timeline-scroll]') ?? host.querySelector<HTMLElement>('.overflow-x-auto');

  const mocs: MocDo[] = [];
  const duongDaDung = new Set<string>();
  let msIO = 0;
  let msStore = 0;
  let msVe = 0;

  /* Nạp nguồn qua ĐÚNG đường app nạp (`useLoadSource.appendFrom`), trừ hai chỗ:
       · không có toast (không có host UI ở trang đo);
       · `addSourceEntry` trả null vì chạm trần thì đi LỐI VÒNG `setState` — đây là phép đo
         «giá của N nguồn», không phải phép đo cái trần. Đường đã dùng được ghi lại trong `duong`
         để người lái biết số này nói về cái gì. */
  const themNguon = async (ref: SourceRef, dauTien: boolean): Promise<string | null> => {
    const t0 = performance.now();
    const [url, probe] = await Promise.all([
      sourcePlaybackUrl(ref).catch(() => null),
      engine.probe(ref).catch(() => null),
    ]);
    msIO = performance.now() - t0;
    const dai = probe?.durationSec ?? 0;
    if (!(dai > 0)) throw new Error(`ffprobe không trả độ dài cho ${ref.path}`);

    const t1 = performance.now();
    let id: string | null;
    if (dauTien) {
      useStore.getState().setSourceRef(ref);
      useStore.getState().setProbe(probe);
      useStore.getState().setVideoSource(url ?? '', ref.name, dai);
      useStore.getState().loadSourceClip(ref.name, dai);
      id = useStore.getState().sources[0]?.id ?? null;
      duongDaDung.add('nguồn đầu (setSourceRef)');
    } else {
      id = useStore.getState().addSourceEntry(ref);
      if (id) {
        duongDaDung.add('addSourceEntry');
      } else {
        /* Chạm trần — LỐI VÒNG. Nhánh này sinh ra cho lượt đo TRƯỚC khi trần được gỡ (08/09):
           phải đo được giá của 96 nguồn mà không cần sửa mã sản phẩm trước, nếu không thì «đo
           trước rồi hãy gỡ» thành «gỡ rồi mới đo». Sau khi trần đã gỡ, nhánh này im — dòng
           `đường nạp đã dùng` trong báo cáo của người lái nói rõ lượt ấy đã đi đường nào.
           Chép đúng thân `addSourceEntry` trừ câu từ chối, KHÔNG gọi
           `recordHistory` (một bước lịch sử ở đây là giá của lịch sử, không phải giá của nguồn;
           mà `addSourceEntry` thật thì CÓ ghi lịch sử — chênh lệch ấy được nói ra ở `duong`). */
        id = `nguon-vong-${useStore.getState().sources.length}`;
        useStore.setState({
          sources: [...useStore.getState().sources, { id, ref, probe: null, url: null }],
        });
        duongDaDung.add('setState (chạm trần tranNguon())');
      }
      useStore.getState().loadSourceClip(ref.name, dai, { append: true, sourceId: id });
      useStore.getState().updateSourceMedia(id, { probe, url });
      if (probe?.durationSec) {
        useStore.getState().updateSourceClipDuration(probe.durationSec, id);
        useStore.getState().promoteLoadedMaster(id);
      }
    }
    msStore = performance.now() - t1;

    const t2 = performance.now();
    await khung();
    await khung();
    msVe = performance.now() - t2;
    return id;
  };

  /* Ô ảnh + sóng TẠM DỪNG trong lúc nạp lô — đúng như `loadSource` của app làm khi chọn nhiều
     file. Bật lại ở mỗi mốc để cảnh cuộn là cảnh THẬT. */
  tamDungThumbnailKhiNhap(true);
  tamDungSongKhiNhap(true);

  const tongMoc = MOC[MOC.length - 1];
  for (let i = 0; i < tongMoc; i += 1) {
    const p = hinh[i].path;
    const ten = p.split('/').pop() || `nguon-${i}.mp4`;
    await themNguon({ path: p, name: ten, sizeBytes: 0 } as SourceRef, i === 0);

    const n = i + 1;
    if (!MOC.includes(n)) continue;

    /* ── MỐC: bật lại ô ảnh/sóng, để yên cho hàng chờ chạy, rồi mới đo ─────────────────── */
    tamDungThumbnailKhiNhap(false);
    tamDungSongKhiNhap(false);
    const tMoc = Date.now();
    await ngu(2500);

    const cuon = timCuon();
    const nhip = await doNhipCuon(cuon);

    /* DỰNG LẠI TIMELINE TỪ ĐẦU — giá của «mở một dự án N nguồn». */
    const t3 = performance.now();
    root.unmount();
    root = createRoot(host);
    root.render(React.createElement(Timeline));
    let msDungLai = -1;
    for (let k = 0; k < 600; k += 1) {
      await khung();
      if (host.querySelectorAll('[data-seg-id]').length > 0) {
        await khung();
        msDungLai = performance.now() - t3;
        break;
      }
    }
    await ngu(800);

    mocs.push({
      n,
      tMoc,
      tMocHet: Date.now(),
      duong: [...duongDaDung].join(' + '),
      soNguon: useStore.getState().sources.length,
      soClip: useStore.getState().segments.length,
      soThe: host.querySelectorAll('[data-seg-id]').length,
      soVideo: document.querySelectorAll('video').length,
      soAnh: host.querySelectorAll('[data-seg-id] img').length,
      msIO: lam(msIO),
      msStore: lam(msStore, 2),
      msVeLaiSauKhiThem: lam(msVe, 2),
      msDungLaiTimeline: lam(msDungLai),
      nhip,
    });

    if (n !== tongMoc) {
      tamDungThumbnailKhiNhap(true);
      tamDungSongKhiNhap(true);
    }
  }

  /* ── SỨC ÉP CUỐI: CẮT MỖI NGUỒN THÀNH BA CLIP ────────────────────────────────────────────
     48+ thanh nguồn là ca «vừa nhập xong». Ca THẬT là sau khi đã cắt: mỗi nguồn vài clip. Cắt
     hai vòng ⇒ mỗi nguồn 3-4 clip, tức vài trăm thẻ trên cùng một timeline. */
  tamDungThumbnailKhiNhap(false);
  tamDungSongKhiNhap(false);
  for (let vong = 0; vong < 2; vong += 1) {
    const bars = useStore.getState().segments.filter((s) => !s.isGroup);
    for (const s of bars) {
      const dai = exactTimelineDuration(s);
      if (dai < 2) continue;
      useStore.getState().splitSegmentAt(s.id, s.timelineStart + dai / 2);
    }
  }
  const tCat = Date.now();
  await ngu(3000);
  const nhipSauCat = await doNhipCuon(timCuon());
  const tCatDung = performance.now();
  root.unmount();
  root = createRoot(host);
  root.render(React.createElement(Timeline));
  let msDungLaiSauCat = -1;
  for (let k = 0; k < 900; k += 1) {
    await khung();
    if (host.querySelectorAll('[data-seg-id]').length > 0) {
      await khung();
      msDungLaiSauCat = performance.now() - tCatDung;
      break;
    }
  }
  await ngu(1500);
  const sauCat = {
    tMoc: tCat,
    tMocHet: Date.now(),
    soNguon: useStore.getState().sources.length,
    soClip: useStore.getState().segments.length,
    soThe: host.querySelectorAll('[data-seg-id]').length,
    soVideo: document.querySelectorAll('video').length,
    msDungLaiTimeline: lam(msDungLaiSauCat),
    nhip: nhipSauCat,
  };

  /* ── RÒ RỈ SAU KHI GỠ ─────────────────────────────────────────────────────────────────── */
  root.unmount();
  await ngu(1200);
  const videoSauGo = document.querySelectorAll('video').length;

  return {
    ok: true,
    demRaf,
    moc: mocs,
    sauCat,
    videoNen,
    videoSauGo,
    dc3: { tPhongLen, tPhongHet, tXep, mb: 256 },
  };
}
