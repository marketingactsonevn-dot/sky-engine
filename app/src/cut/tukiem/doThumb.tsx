/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * DỰNG LẠI «Ô ẢNH CLIP NGANG HIỆN SAI» — TRONG WEBVIEW THẬT CỦA APP (08/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss báo LẦN THỨ HAI: ô ảnh của clip lấy từ nguồn NGANG trên timeline Fast Cut là một hình chữ
 * nhật ĐEN có một chấm xám nhỏ ở giữa. Bản sửa hình học đêm 07/09 (`thumbW`/`thumbH` theo tỉ lệ
 * nguồn) còn nguyên trong mã mà bệnh vẫn còn — nên nó KHÔNG phải bản chữa cho ca này.
 *
 * MỘT Ô ĐEN CÓ CHẤM XÁM CÓ ĐÚNG HAI CÁCH SINH RA, VÀ CHÚNG CHỮA KHÁC HẲN NHAU:
 *   (a) `<img>` KHÔNG NẠP ĐƯỢC ⇒ WebKit vẽ dấu «ảnh vỡ» trên nền `bg-sunken` (đen). Nghi phạm:
 *       blob: URL bị `URL.revokeObjectURL` trong lúc thẻ vẫn đang bày nó.
 *   (b) KHUNG CHỤP ĐƯỢC THẬT SỰ GẦN ĐEN. Nghi phạm: `coNoiDung` lấy mẫu mỗi 40 pixel với ngưỡng
 *       > 4, nên một khung đen có một đốm sáng nhỏ vẫn lọt.
 *
 * Trang này KHÔNG phán. Nó ĐO — và đo bằng ba cây thước khác nhau cho cùng một ô ảnh, vì mỗi cây
 * chỉ tách được một phần của câu hỏi:
 *   ① `complete` / `naturalWidth` — trình duyệt có giải mã được tấm ảnh không.
 *   ② `fetch(src)` — blob: URL ấy CÒN SỐNG không. Đây là thước DUY NHẤT tách được «đã thu hồi»
 *      khỏi «ảnh hỏng»: một URL đã revoke thì fetch ném, dù `naturalWidth` cũ vẫn còn > 0.
 *   ③ Thống kê pixel của chính tấm ảnh đang bày — trung bình, đỉnh, tỉ lệ điểm gần đen. Đây là
 *      thước duy nhất trả lời (b), và nó phải đọc từ ẢNH ĐANG BÀY chứ không từ canvas của service.
 *
 * DÀN CẢNH THEO ĐÚNG CA CỦA BOSS: NĂM nguồn (ảnh chụp cho thấy «Merge all sources (5)»), TRỘN
 * ngang/dọc, mỗi nguồn cắt thành nhiều clip, và một nguồn cố ý MỞ ĐẦU BẰNG MỘT CÚ FADE TỪ ĐEN —
 * thứ mà `coNoiDung` phải chặn được nếu (b) là đường đúng.
 *
 * PHA HAI — SỨC ÉP LRU. `TRAN_CACHE` = 200 và `ghiCache` đuổi mục CŨ NHẤT bằng `revokeObjectURL`
 * NGAY, mà KHÔNG `baoTin` cho ai. Thẻ đang mounted không được báo ⇒ DOM giữ nguyên `src` đã chết.
 * Pha này đẩy cache vượt trần rồi ĐO LẠI CHÍNH những ô ảnh đang bày ở pha một. Đây là câu hỏi mà
 * `check:cut:thumbnail` (jsdom, MỘT nguồn, không bao giờ chạm trần) chưa bao giờ hỏi.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { Timeline } from '../components/Timeline/Timeline';
import { engine, sourcePlaybackUrl } from '../engine';
import type { SourceRef } from '../engine/types';
import * as thumbs from '../services/thumbnailService';
import { useStore } from '../store/useStore';
import { exactTimelineDuration } from '../core/segmentQueries';

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/** Sổ objectURL — instrument TRƯỚC khi service tạo cái đầu tiên. */
interface SoUrl {
  daTao: number;
  daNha: number;
  dangSong: Set<string>;
  /** URL đã bị thu hồi, giữ lại để đối chiếu với `src` còn nằm trên DOM. */
  daChet: Set<string>;
}

function catSo(): SoUrl {
  const so: SoUrl = { daTao: 0, daNha: 0, dangSong: new Set(), daChet: new Set() };
  const tao = URL.createObjectURL.bind(URL);
  const nha = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (b: Blob | MediaSource): string => {
    const u = tao(b as Blob);
    so.daTao += 1;
    so.dangSong.add(u);
    return u;
  };
  URL.revokeObjectURL = (u: string): void => {
    if (so.dangSong.delete(u)) {
      so.daNha += 1;
      so.daChet.add(u);
    }
    nha(u);
  };
  return so;
}

interface SoiAnh {
  segId: string;
  /** `segment.startTime` — GIÂY TRONG NGUỒN mà ô ảnh này phải trình. */
  giay: number;
  ten: string;
  khungNguon: string;
  tiLeNguon: number;
  o: string;
  tiLeO: number;
  objectFit: string;
  srcLaBlob: boolean;
  /** `true` = URL này đã đi qua `revokeObjectURL` trong chính phiên đo. */
  srcDaThuHoi: boolean;
  complete: boolean;
  naturalW: number;
  naturalH: number;
  /** Kết quả `fetch(src)`: `ok` / `HTTP <mã>` / thông điệp lỗi. */
  fetchNoi: string;
  bytes: number;
  /** Thống kê pixel của CHÍNH tấm ảnh đang bày; `null` khi không đọc được. */
  lumaTb: number | null;
  lumaDinh: number | null;
  tiLeGanDen: number | null;
}

/** Đọc một ô ảnh bằng cả ba cây thước. */
async function soiMotAnh(img: HTMLImageElement, so: SoUrl, ngu2: Map<string, { ten: string; w: number; h: number }>): Promise<SoiAnh> {
  const the = img.closest('[data-seg-id]');
  const segId = the?.getAttribute('data-seg-id') ?? '?';
  const seg = useStore.getState().segments.find((s) => s.id === segId);
  const nguon = seg ? ngu2.get(seg.sourceId ?? '@chinh') : undefined;
  const src = img.getAttribute('src') ?? '';
  /* THƯỚC LÀ ĐIỂM ẢNH ĐANG BÀY, KHÔNG PHẢI CHỮ CSS (R09, 24/09): `parseFloat(img.style.width)` đọc `'100%'` thành 100 —
     mọi ô thành «100×100», tỉ lệ 1,0, và phép hình học của người lái phán trên một con số không phải kích thước. Hộp
     `getBoundingClientRect()` là cỡ THẬT sau layout; người lái có đối chứng ô DỌC ≈ 0,5625 để bắt thước hỏng. */
  const hop = img.getBoundingClientRect();
  const w = hop.width;
  const h = hop.height;

  let fetchNoi = '(chưa hỏi)';
  let bytes = -1;
  if (src) {
    try {
      const r = await fetch(src);
      fetchNoi = r.ok ? 'ok' : `HTTP ${r.status}`;
      if (r.ok) bytes = (await r.blob()).size;
    } catch (e) {
      fetchNoi = `NÉM: ${String(e instanceof Error ? e.message : e)}`;
    }
  } else {
    fetchNoi = '(src rỗng)';
  }

  let lumaTb: number | null = null;
  let lumaDinh: number | null = null;
  let tiLeGanDen: number | null = null;
  if (img.complete && img.naturalWidth > 0) {
    try {
      const c = document.createElement('canvas');
      c.width = Math.min(img.naturalWidth, 160);
      c.height = Math.min(img.naturalHeight, 160);
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let tong = 0;
        let dinh = 0;
        let den = 0;
        const n = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
          const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          tong += l;
          if (l > dinh) dinh = l;
          if (l < 8) den += 1;
        }
        lumaTb = Number((tong / n).toFixed(2));
        lumaDinh = Number(dinh.toFixed(1));
        tiLeGanDen = Number(((den / n) * 100).toFixed(1));
      }
    } catch {
      // canvas nhiễm bẩn — để null, đừng bịa số
    }
  }

  return {
    segId,
    giay: seg ? Number(seg.startTime.toFixed(2)) : -1,
    ten: nguon?.ten ?? '?',
    khungNguon: nguon ? `${nguon.w}×${nguon.h}` : '?',
    tiLeNguon: nguon && nguon.h > 0 ? Number((nguon.w / nguon.h).toFixed(3)) : 0,
    o: `${Math.round(w)}×${Math.round(h)} px (css ${img.style.width || '—'}×${img.style.height || '—'})`,
    tiLeO: Number.isFinite(w) && Number.isFinite(h) && h > 0 ? Number((w / h).toFixed(3)) : 0,
    objectFit: getComputedStyle(img).objectFit,
    srcLaBlob: src.startsWith('blob:'),
    srcDaThuHoi: so.daChet.has(src),
    complete: img.complete,
    naturalW: img.naturalWidth,
    naturalH: img.naturalHeight,
    fetchNoi,
    bytes,
    lumaTb,
    lumaDinh,
    tiLeGanDen,
  };
}

export async function chayDoThumb(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[THUMB] không nộp được kết quả', e);
    }
  };
  try {
    await nop(await doThat(core));
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? e.stack || e.message : e) });
  }
}

interface NhanhDo { nhanh: string; path: string }

async function doThat(core: typeof import('@tauri-apps/api/core')): Promise<Record<string, unknown>> {
  const so = catSo();

  const cauHinh = await core.invoke<{ fixtures?: unknown }>('tu_kiem_cau_hinh');
  const ds = (Array.isArray(cauHinh?.fixtures) ? cauHinh.fixtures : []) as NhanhDo[];
  const hinh = ds.filter((f) => f.nhanh?.startsWith('hinh')).sort((a, b) => a.nhanh.localeCompare(b.nhanh));
  if (hinh.length < 2) return { ok: false, loi: 'cần ít nhất 2 nhánh `hinh*`' };

  /* ── 1 · NẠP NĂM NGUỒN QUA ĐÚNG ĐƯỜNG APP NẠP (useLoadSource) ─────────────────────────── */
  useStore.getState().clearAll();
  const banDoNguon = new Map<string, { ten: string; w: number; h: number }>();
  const nguonKhai: Record<string, unknown>[] = [];
  for (let i = 0; i < hinh.length; i += 1) {
    const p = hinh[i].path;
    const ten = p.split('/').pop() || `nguon-${i}.mp4`;
    const ref: SourceRef = { path: p, name: ten, sizeBytes: 0 } as SourceRef;
    const [url, probe] = await Promise.all([
      sourcePlaybackUrl(ref).catch(() => null),
      engine.probe(ref).catch(() => null),
    ]);
    if (!url) return { ok: false, loi: `không dựng được URL phát cho ${p}` };
    const dai = probe?.durationSec ?? 0;
    if (!(dai > 0)) return { ok: false, loi: `ffprobe không trả độ dài cho ${p}` };
    const w = probe?.video?.width ?? 0;
    const h = probe?.video?.height ?? 0;
    if (i === 0) {
      useStore.getState().setSourceRef(ref);
      useStore.getState().setProbe(probe);
      useStore.getState().setVideoSource(url, ten, dai);
      useStore.getState().loadSourceClip(ten, dai);
      const id0 = useStore.getState().sources[0]?.id ?? '@chinh';
      banDoNguon.set(id0, { ten, w, h });
      banDoNguon.set('@chinh', { ten, w, h });
    } else {
      const id = useStore.getState().addSourceEntry(ref);
      if (!id) return { ok: false, loi: `addSourceEntry từ chối ${p}` };
      useStore.getState().loadSourceClip(ten, dai, { append: true, sourceId: id });
      useStore.getState().updateSourceMedia(id, { probe, url });
      banDoNguon.set(id, { ten, w, h });
    }
    nguonKhai.push({ ten, khung: `${w}×${h}`, dai: Number(dai.toFixed(2)), doc: h > w });
  }

  /* ── 2 · CẮT MỖI THANH NGUỒN THÀNH BỐN CLIP (Boss có «Clip 07», tức đã cắt) ─────────────
     HAI vòng, không ba: nguồn 24 s chia bốn là clip 6 s, ở 48 px/s (zoom 120) thành thẻ 288 px —
     thừa ngưỡng đeo ảnh của nguồn NGANG (200 + (96 − 64) = 232). Ba vòng cho clip 3 s = 144 px,
     dưới ngưỡng, và lượt chạy đầu ra ĐÚNG 0 ô ảnh vì thế. */
  for (let vong = 0; vong < 2; vong += 1) {
    const bars = useStore.getState().segments.filter((s) => !s.isGroup);
    for (const s of bars) {
      const dai = exactTimelineDuration(s);
      if (dai < 4) continue;
      useStore.getState().splitSegmentAt(s.id, s.timelineStart + dai / 2);
    }
  }
  const soClip = useStore.getState().segments.length;

  /* ── 3 · MOUNT `<Timeline>` THẬT ───────────────────────────────────────────────────────── */
  const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
  host.style.width = '1400px';
  host.style.height = '420px';
  const root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await ngu(10);

  /* Zoom sao cho thẻ đủ rộng để đeo ô ảnh: 48 px/s ⇒ một clip 6 s là 288 px, thừa ngưỡng 232
     của nguồn NGANG (200 + (96 − 64)).
     ĐỢI 1,5 s TRƯỚC KHI ĐẶT, RỒI ĐẶT LẠI CHO TỚI KHI NÓ ĐỨNG YÊN: luật «tự vừa khung» (zoom.ts)
     chạy MỘT NHỊP SAU khi tư liệu vào và ghi đè con số của mình — lượt chạy thứ hai của phép đo
     này về zoom 90 (9,8 px/s ⇒ thẻ 59 px) và ra ĐÚNG 0 ô ảnh vì thế. */
  await ngu(1500);
  for (let i = 0; i < 12; i += 1) {
    if (useStore.getState().timelineZoom !== 120) useStore.getState().setTimelineZoom(120);
    await ngu(250);
    if (useStore.getState().timelineZoom === 120 && i >= 4) break;
  }

  /* ── 4 · ĐỢI ẢNH VỀ, RỒI SOI TỪNG Ô — CUỘN QUA CẢ THƯỚC ĐỂ CHẠM ĐỦ NĂM NGUỒN ──────────── */
  const cuon = host.querySelector<HTMLElement>('[data-timeline-scroll]')
    ?? host.querySelector<HTMLElement>('.overflow-x-auto')
    ?? null;

  const soiMotLuot = async (): Promise<SoiAnh[]> => {
    const ra: SoiAnh[] = [];
    const imgs = [...host.querySelectorAll<HTMLImageElement>('[data-seg-id] img')];
    for (const img of imgs) ra.push(await soiMotAnh(img, so, banDoNguon));
    return ra;
  };

  // Đợi lô ảnh đầu ổn định: hàng chờ một luồng, mỗi ô một cú seek.
  for (let i = 0; i < 120; i += 1) {
    await ngu(250);
    const n = host.querySelectorAll('[data-seg-id] img').length;
    const the = host.querySelectorAll('[data-seg-id]').length;
    if (n > 0 && n >= Math.min(the, 3)) break;
  }
  await ngu(1500);

  const pha1: SoiAnh[] = [];
  const buocCuon = cuon ? Math.max(600, Math.floor(cuon.clientWidth * 0.8)) : 0;
  const daThay = new Set<string>();
  for (let b = 0; b < 14; b += 1) {
    for (const r of await soiMotLuot()) {
      if (daThay.has(r.segId)) continue;
      daThay.add(r.segId);
      pha1.push(r);
    }
    if (!cuon) break;
    const truoc = cuon.scrollLeft;
    cuon.scrollLeft = truoc + buocCuon;
    await ngu(900);
    if (cuon.scrollLeft <= truoc + 1) break;
  }
  if (cuon) { cuon.scrollLeft = 0; await ngu(900); }

  /* ── 5 · SỨC ÉP LRU — ĐẨY CACHE VƯỢT TRẦN RỒI ĐO LẠI CHÍNH NHỮNG Ô ĐANG BÀY ───────────── */
  /* GIỮ ZOOM TRƯỚC KHI ÉP. Luật «tự vừa khung» có thể kéo zoom về 90 giữa chừng ⇒ thẻ co còn
     59 px ⇒ `showThumb` tắt ⇒ mọi `<img>` rời DOM, và pha 2 hoá ra hỏi một cái màn hình TRỐNG —
     xanh mà không đo gì. Một lượt chạy 08/09 đã ra đúng cảnh ấy (pha 2: 0/0). */
  for (let i = 0; i < 8; i += 1) {
    if (useStore.getState().timelineZoom !== 120) useStore.getState().setTimelineZoom(120);
    await ngu(200);
  }
  await ngu(600);
  const anhTruocEp = [...host.querySelectorAll<HTMLImageElement>('[data-seg-id] img')];
  const srcTruocEp = anhTruocEp.map((i) => i.getAttribute('src') ?? '');
  const soTruocEp = { daTao: so.daTao, daNha: so.daNha, dangSong: so.dangSong.size };

  const nguon0 = useStore.getState().sources[0];
  const nguonCuoi = useStore.getState().sources[useStore.getState().sources.length - 1];
  const epTren = nguonCuoi?.url && nguonCuoi.ref.path
    ? { url: nguonCuoi.url, path: nguonCuoi.ref.path }
    : null;
  let daEp = 0;
  if (epTren) {
    const tran = thumbs.TRAN_CACHE;
    // Mốc giây LẺ (0,01 s) — mỗi mốc là một khoá cache mới, đúng cách app tự sinh khoá khi người
    // dùng cắt/trim nhiều lần trong một phiên.
    for (let i = 1; i <= tran + 20; i += 1) {
      thumbs.requestThumb(epTren, 0.01 * i, 0);
      daEp += 1;
    }
    // Hàng chờ một luồng: đợi tới khi số URL tạo ra đứng yên, tối đa 90 s.
    let truoc = -1;
    for (let i = 0; i < 360; i += 1) {
      await ngu(250);
      if (so.daTao === truoc && so.daNha > soTruocEp.daNha) break;
      truoc = so.daTao;
    }
  }
  await ngu(800);

  const pha2: SoiAnh[] = [];
  for (let i = 0; i < anhTruocEp.length; i += 1) {
    const img = anhTruocEp[i];
    if (!img.isConnected) continue;
    const r = await soiMotAnh(img, so, banDoNguon);
    pha2.push({ ...r, ten: `${r.ten} (src đổi: ${srcTruocEp[i] !== img.getAttribute('src')})` });
  }

  const demChet = (ds2: SoiAnh[]): number => ds2.filter((r) => r.srcDaThuHoi || r.fetchNoi.startsWith('NÉM') || r.fetchNoi.startsWith('HTTP')).length;
  const demDen = (ds2: SoiAnh[]): number => ds2.filter((r) => r.lumaTb !== null && r.lumaTb < 6).length;

  return {
    ok: true,
    nguon: nguonKhai,
    soClip,
    soThe: host.querySelectorAll('[data-seg-id]').length,
    coCuon: Boolean(cuon),
    zoom: useStore.getState().timelineZoom,
    /* CHẨN ĐOÁN CHO CA «0 ô ảnh»: bề rộng thẻ quyết định `showThumb`. Không có dòng này thì một
       lượt chạy ra 0 ô ảnh không phân biệt được «thẻ quá hẹp» với «service không chụp nổi». */
    theRongPx: [...host.querySelectorAll<HTMLElement>('[data-seg-id]')]
      .slice(0, 8)
      .map((e) => Math.round(e.getBoundingClientRect().width)),
    nguonChinh: nguon0?.ref.name ?? '?',

    /* ── PHA 1: mọi ô ảnh chạm được, ngang lẫn dọc ── */
    pha1SoO: pha1.length,
    pha1SoODaThuHoi: demChet(pha1),
    pha1SoOGanDen: demDen(pha1),
    pha1: pha1,

    /* ── PHA 2: sau sức ép LRU ── */
    epSoKhoaXin: daEp,
    tranCache: thumbs.TRAN_CACHE,
    urlTruocEp: soTruocEp,
    urlSauEp: { daTao: so.daTao, daNha: so.daNha, dangSong: so.dangSong.size },
    pha2SoO: pha2.length,
    pha2SoODaThuHoi: demChet(pha2),
    pha2SoOGanDen: demDen(pha2),
    pha2: pha2,
  };
}
