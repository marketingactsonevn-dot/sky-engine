/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO DẢI TIẾNG TÁCH RA — TRONG WEBVIEW THẬT CỦA APP (04/09 tối, mũi BED-APP)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO FILE NÀY TỒN TẠI. Đại ca báo BA LẦN cùng một chuyện: «tách tiếng → kéo dải audio sang
 * chỗ khác (kéo lúc ĐANG DỪNG) → bấm play ⇒ tiếng vẫn như chưa dời», kèm một câu chưa ai từng đo:
 * «phải bấm thêm nút unmute nữa mới nghe». Ba lần ấy đều có một gate jsdom nói XANH.
 *
 * GATE JSDOM KHÔNG ĐỦ, và lý do rất cụ thể: jsdom coi `HTMLMediaElement.currentTime` là một Ô
 * NHỚ — gán xong là đọc lại ra đúng số vừa gán. Đường THẬT không thế: gán `currentTime` trên một
 * `asset://` là một cú SEEK BẤT ĐỒNG BỘ cần Range request và CÓ QUYỀN TỪ CHỐI; `play()` có quyền
 * bị chính sách autoplay từ chối; `readyState` có quyền đứng ở 1; `error` có quyền khác null.
 * Không cái nào trong bốn cái ấy tồn tại trong jsdom.
 *
 * (04/09 bed tách ra còn trỏ vào CHÍNH file video — `tachAmThanh` gán `audioUrl = url` của nguồn
 * — nên bốn cái trên phải chịu một `asset://` nhiều trăm MB. Từ 05/09, mũi TÁCH-THẬT trích tiếng
 * ra một `.m4a` vài MB và bed đọc file ấy; bước 4b dưới đây CHẠY chính lượt trích ấy, nên kịch
 * bản này đo đúng đường hôm nay chứ không đo một đường đã chết.)
 *
 * NÊN PHÉP ĐO PHẢI CHẠY TRONG CHÍNH WEBVIEW MÀ ĐẠI CA NHÌN. Đường đi đã có sẵn tiền lệ từ 29/08
 * (`src-tauri/src/tukiem.rs`, gate `check:tukiem:app`): `SKY_SELFTEST=1` ⇒ app KHÔNG mở giao
 * diện, nó lái webview `main` sang một trang đo rồi nộp JSON qua lệnh `tu_kiem_ket_qua`. Mũi này
 * chỉ thêm đúng một biến — `SKY_SELFTEST_TRANG` — để trang đo có thể là CHÍNH `index.html` của
 * app (`/index.html?kichban=bed`), vì thứ cần đo là `VideoPlayer` THẬT + store THẬT, không phải
 * một `<video>` trần như `public/tu-kiem.js`.
 *
 * ═══ KỊCH BẢN — ĐÚNG CHUỖI CỬ CHỈ CỦA ĐẠI CA, KHÔNG RÚT GỌN MỘT BƯỚC NÀO ══════════════════════
 *   1. nạp nguồn qua ĐÚNG đường app nạp (`sourcePlaybackUrl` → `convertFileSrc` → `asset://`,
 *      rồi `engine.probe`) — không blob, không `file://`;
 *   2. một clip [10 s → 20 s) đặt ở đầu thước;
 *   3. LƯỢT ĐỐI CHỨNG: playhead 2, play 2 s — bed chưa dời, mong `bed.currentTime ≈ 12`;
 *   4. `tachAmThanh` ⇒ bed sinh ra, clip mang `tiengTachSang = bed.id` (từ 08/09 KHÔNG đụng `isMuted`);
 *   5. PAUSE, rồi `updateMusicTrack(bed, { startTime: 3 })` — đúng thứ cú kéo ghi vào store;
 *   6. playhead 5, PLAY, đo mỗi 100 ms trong 3 s.
 *      Mong: `bed.currentTime ≈ 10 + (5 − 3) = 12`, `audible = true`, ra tiếng.
 *
 * ═══ CÁI ĐƯỢC ĐO, VÀ VÌ SAO ĐÚNG NHỮNG Ô ẤY ════════════════════════════════════════════════
 * `audible = !track.isMuted && !masterRef.muted && moc.nghe` sống trọn trong vòng rAF của
 * `AudioBed`. Đo từ ngoài chỉ thấy HẬU QUẢ (bed câm) chứ không thấy VẾ NÀO sai — nên `VideoPlayer`
 * mở một cửa đo (`globalThis.__skyDoBed`, xem `MauDoBed` ở đó) trả về cả ba vế lẫn `drift`. Mỗi
 * mốc 100 ms chụp: mẫu rAF mới nhất + trạng thái DOM thật của `<audio>` và `<video>`.
 *
 * KHÔNG `console.log`: stdout của một app GUI trên macOS đi vào hư không, và người gọi cần một
 * file để `JSON.parse` — cùng lý lẽ với `tu_kiem_ket_qua` ở `tukiem.rs`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { VideoPlayer } from '../components/VideoPlayer';
import type { MauDoBed } from '../components/VideoPlayer';
import { engine, sourcePlaybackUrl } from '../engine';
import { trichTiengRa } from '../engine/native';
import { capNhatTachTieng, useTachTieng } from '../store/tachTieng';
import { useStore } from '../store/useStore';
import { datGiuTieng, docGiuTieng } from '../services/sourceAudioPcm';
import type { SourceRef } from '../engine/types';
import type { VideoSegment } from '../types';

/** Một nhánh đo, do `SKY_SELFTEST_FIXTURE` giao — cùng khuôn với `chay-tu-kiem.mjs`. */
interface NhanhDo {
  nhanh: string;
  path: string;
  /** `--giutieng=0|1` của người lái: lật nút giữ đường tiếng (N72) cho cả lượt — vắng ⇒ mặc định bản phát hành. */
  giuTieng?: boolean;
}

interface CauHinhTuKiem {
  fixtures: NhanhDo[] | unknown;
  hanGiay?: number;
  han_giay?: number;
  ban?: string;
  release?: boolean;
}

/** Một mốc 100 ms: mẫu trong vòng rAF + trạng thái DOM thật tại đúng lúc ấy. */
interface Moc {
  /** Tên lượt đo — `truoc-khi-doi` hay `sau-khi-doi`. */
  nhanh: string;
  /** ms kể từ lúc bấm play của lượt đang đo. */
  t: number;
  /** Mong đợi số học của `bed.currentTime` tại mốc này, tính từ store (không từ element). */
  mong: number | null;
  /* SỐ MẪU rAF ĐÃ NHẬN TÍNH TỚI MỐC NÀY (09/09) — con số rẽ đôi mọi phép suy về pha ĐỨNG.
     Không có nó thì `audible`/`nghe`/`amLuong` của một vòng lặp ĐÃ CHẾT trông y hệt của một
     vòng lặp đang chạy: `mauCuoi` chỉ là mẫu CUỐI, nó không tự khai mình bao nhiêu tuổi. Bài
     học 09/09: bed chạy tiếp 34 s sau khi hình dừng mà MỌI vế trong bảng đều nói «bình thường»,
     và không suy ra được vì thiếu đúng con số này. */
  soMau: number;
  bedCt: number | null;
  bedPaused: boolean | null;
  bedMuted: boolean | null;
  bedVolume: number | null;
  bedRs: number | null;
  bedSeeking: boolean | null;
  bedLoi: number | null;
  bedNetwork: number | null;
  bedSeekable: string | null;
  bedBuffered: string | null;
  /**
   * Lượng NGẮM TRƯỚC bed đang mang tại mốc này, và lượt khởi động đã chốt xong cửa sổ đo chưa
   * (`AUDIO_START_LEAD_MAX_SEC` / `AUDIO_SETTLE_WINDOW_MS` bên VideoPlayer).
   *
   * VÌ SAO PHẢI CHÉP RA ĐÂY. Trước hôm nay bảng số bên ngoài chỉ SUY được
   * `lead` từ cột «lệch đầu» của mỗi pha, và phép suy ấy chỉ đúng khi mốc đầu pha tình cờ rơi
   * trúng lúc bed đã đỗ mà chưa spin-up xong — tức một con số đúng vì may. Nó lại là con số cả
   * bản sửa bộ học lead đứng hay ngã trên đó, nên nó phải được ĐỌC THẲNG. Và phép «bed đỗ sẵn đúng chỗ»
   * phải trừ đi ĐÚNG `bedLead` này chứ không trừ một hằng đoán, kẻo bản sửa làm nó đỏ oan.
   */
  bedLead: number | null;
  bedSettled: boolean | null;
  audible: boolean | null;
  trackMuted: boolean | null;
  masterMuted: boolean | null;
  masterVolume: number | null;
  nghe: boolean | null;
  trongFile: number | null;
  amLuong: number | null;
  videoMuted: boolean | null;
  videoVolume: number | null;
  videoCt: number | null;
  videoPaused: boolean | null;
  videoRs: number | null;
  storePlayhead: number;
}

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** `TimeRanges` → chuỗi đọc được. `null` khi element chưa có gì để nói. */
function dai(r: TimeRanges | null | undefined): string | null {
  if (!r || r.length === 0) return null;
  const phan: string[] = [];
  for (let i = 0; i < r.length; i++) phan.push(`${r.start(i).toFixed(2)}–${r.end(i).toFixed(2)}`);
  return phan.join(', ');
}

const so = (v: number | undefined | null): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(3)) : null;

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/**
 * HỎI THẲNG `asset://`: nó có phục vụ HTTP Range không.
 *
 * VÌ SAO PHẢI HỎI, VÀ VÌ SAO HỎI Ở ĐÂY. Giả thuyết đắt nhất của mũi 05/09: bed tách ra trỏ vào
 * CHÍNH file video, nên một cú `currentTime = 13` là bắt `<audio>` TUA trong một file 551 MB /
 * 28,5 Mbps. Nếu `asset://` không phục vụ Range, cú tua ấy phải kéo từ byte 0 — seek treo, bed
 * câm, đúng lời Đại ca. Suy từ `seekable` thì chỉ là suy; một `fetch` kèm `Range: bytes=100-199`
 * là câu trả lời có/không, đọc thẳng từ chính handler đang chạy.
 *
 * `accept-ranges` CỐ Ý không được phán: nó không nằm trong danh sách header an toàn của CORS, và
 * handler của Tauri chỉ khai `Access-Control-Expose-Headers: content-range` — nên JS KHÔNG đọc
 * được `accept-ranges` dù nó có được gửi. Bằng chứng nằm ở `status === 206`, `content-range`, và
 * số byte thật sự nhận về (phải đúng 100).
 */
async function hoiRange(u: string): Promise<Record<string, unknown>> {
  try {
    const r = await fetch(u, { headers: { Range: 'bytes=100-199' } });
    const than = await r.arrayBuffer();
    return {
      status: r.status,
      contentRange: r.headers.get('content-range'),
      contentLength: r.headers.get('content-length'),
      soByte: than.byteLength,
      loi: null,
    };
  } catch (e) {
    return { status: null, contentRange: null, contentLength: null, soByte: null, loi: String(e) };
  }
}

/**
 * CHẠY. Trả về khi đã nộp JSON — sau đó Rust tự thoát tiến trình (120 ms, xem `ghi_va_thoat`).
 *
 * Mọi lỗi đều được NỘP chứ không ném ra ngoài: một trang đo chết câm là người gọi ngồi chờ hết
 * hạn rồi chẩn đoán «hết giờ» — sai hoàn toàn, và đó đúng là cái bẫy `tukiem.rs` đã kể.
 */
export async function chayDoBed(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      // Không còn đường nào khác để kêu; devtools của bản dev vẫn đọc được câu này.
      console.error('[BED-PROBE] không nộp được kết quả', e);
    }
  };

  try {
    const kq = await doThat(core);
    await nop(kq);
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? e.stack || e.message : e) });
  }
}

async function doThat(core: typeof import('@tauri-apps/api/core')): Promise<unknown> {
  const cauHinh = await core.invoke<CauHinhTuKiem>('tu_kiem_cau_hinh');
  const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
  const fixture = ds[0];
  if (!fixture?.path) {
    return { ok: false, loi: 'SKY_SELFTEST_FIXTURE không có nhánh nào có `path`' };
  }
  if (typeof fixture.giuTieng === 'boolean') datGiuTieng(fixture.giuTieng);

  /* ── 1 · NẠP NGUỒN QUA ĐÚNG ĐƯỜNG APP NẠP ────────────────────────────────────────────────
     `sourcePlaybackUrl` là hàm mà `useLoadSource` và `restoreSource` cùng gọi; nó đi
     `convertFileSrc` ⇒ `asset://`. Một `file://` hay một blob ở đây là đo một app khác. */
  const ten = fixture.path.split('/').pop() || 'fixture.mp4';
  const nguon: SourceRef = { path: fixture.path, name: ten, sizeBytes: 0 } as SourceRef;
  const [url, probe] = await Promise.all([
    sourcePlaybackUrl(nguon).catch(() => null),
    engine.probe(nguon).catch(() => null),
  ]);
  if (!url) return { ok: false, loi: `không dựng được URL phát cho ${fixture.path}` };

  const st = useStore.getState();
  st.clearAll();
  st.setVideoSource(url, ten, probe?.durationSec ?? 0);
  st.setSourceRef(nguon);
  st.setProbe(probe);

  const CLIP_VAO = 10;
  // Clip dài theo file: cùng một kịch bản phải chạy được trên fixture 30 s lẫn fixture 300 s.
  const CLIP_RA = Math.min(Math.max(20, (probe?.durationSec ?? 20) - 2), CLIP_VAO + 40);
  const clip = {
    id: 'bed-probe-c1',
    startTime: CLIP_VAO,
    endTime: CLIP_RA,
    timelineStart: 0,
    tag: 'C1',
    isRetained: true,
    overlayIds: [],
    musicIds: [],
  } as unknown as VideoSegment;
  useStore.setState({ segments: [clip], musicTracks: [], currentTime: 0 } as never);

  /* ── 2 · MOUNT `VideoPlayer` THẬT ────────────────────────────────────────────────────────
     Không mount cả `<App>`: workspace switcher, header, panel… không đóng góp gì cho câu hỏi
     này mà lại kéo theo engine Python (thứ chế độ tự kiểm cố ý KHÔNG dựng, §K12). `VideoPlayer`
     là chủ sở hữu DUY NHẤT của `<audio>` bed và của vòng rAF đang bị nghi. */
  const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
  host.style.width = '960px';
  host.style.height = '600px';
  const root = createRoot(host);
  root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));

  const bed = (): HTMLAudioElement | null => host.querySelector('audio');
  const khung = (): HTMLVideoElement | null =>
    host.querySelector<HTMLVideoElement>('video[data-video-role="active"]');

  // Chờ `<video>` có metadata: bấm play trước lúc ấy là đo cú khởi động của element chứ không đo
  // món nợ. Hạn 20 s — một `asset://` cục bộ mà quá thế thì bản thân điều đó là phát hiện.
  const batDauCho = performance.now();
  let rsHinh = 0;
  while (performance.now() - batDauCho < 20_000) {
    const v = khung();
    rsHinh = v?.readyState ?? 0;
    if (v && rsHinh >= 1) break;
    await ngu(100);
  }

  /* ── 3 · CỬA ĐO: nhận mẫu rAF mới nhất của bed ───────────────────────────────────────────── */
  let mauCuoi: MauDoBed | null = null;
  let soMau = 0;
  (globalThis as { __skyDoBed?: (m: MauDoBed) => void }).__skyDoBed = (m) => {
    mauCuoi = m;
    soMau++;
  };

  const chup = (nhanh: string, t: number, mong: number | null): Moc => {
    const a = bed();
    const v = khung();
    const m = mauCuoi;
    return {
      nhanh,
      t,
      mong: mong === null ? null : Number(mong.toFixed(3)),
      bedCt: so(a?.currentTime),
      bedPaused: a ? a.paused : null,
      bedMuted: a ? a.muted : null,
      bedVolume: so(a?.volume),
      bedRs: a ? a.readyState : null,
      bedSeeking: a ? a.seeking : null,
      bedLoi: a?.error ? a.error.code : null,
      bedNetwork: a ? a.networkState : null,
      bedSeekable: dai(a?.seekable),
      bedBuffered: dai(a?.buffered),
      bedLead: m ? so(m.lead) : null,
      bedSettled: m ? m.settled : null,
      audible: m ? m.audible : null,
      trackMuted: m ? m.trackMuted : null,
      masterMuted: m ? m.masterMuted : null,
      masterVolume: m ? so(m.masterVolume) : null,
      nghe: m ? m.nghe : null,
      trongFile: m ? so(m.trongFile) : null,
      amLuong: m ? so(m.amLuong) : null,
      videoMuted: v ? v.muted : null,
      videoVolume: so(v?.volume),
      videoCt: so(v?.currentTime),
      videoPaused: v ? v.paused : null,
      videoRs: v ? v.readyState : null,
      soMau,
      storePlayhead: Number(useStore.getState().currentTime.toFixed(3)),
    };
  };

  /** Đo `soMoc` mốc cách nhau 100 ms; `mong` tính lại mỗi mốc theo store (dải có thể đã dời). */
  const dayMoc = async (soMoc: number, ten2: string): Promise<Moc[]> => {
    const ra: Moc[] = [];
    const t0 = performance.now();
    for (let i = 0; i < soMoc; i++) {
      const s = useStore.getState();
      const track = s.musicTracks[0];
      const mong = track
        ? (track.sourceOffsetSec ?? 0) + (s.currentTime - track.startTime)
        : null;
      ra.push(chup(ten2, Math.round(performance.now() - t0), mong));
      await ngu(100);
    }
    return ra;
  };

  /** `bed.currentTime` mà số học của store đang đòi NGAY BÂY GIỜ — dùng cho mốc lúc đang DỪNG. */
  const mongBayGio = (): number | null => {
    const s = useStore.getState();
    const track = s.musicTracks[0];
    return track ? (track.sourceOffsetSec ?? 0) + (s.currentTime - track.startTime) : null;
  };

  /* ── 3b · MỐC LÚC ĐANG DỪNG ──────────────────────────────────────────────────────────────────
     Bốn dãy `dayMoc` bên dưới chỉ chụp lúc ĐANG PHÁT, nên chúng không trả lời được câu hỏi mà
     một file 551 MB đặt ra: thẻ `<audio>` biết gì về tài nguyên TRƯỚC khi ai bấm play? `seekable`
     rỗng = `asset://` không phục vụ Range ⇒ mọi cú `currentTime =` sau đó là vô ích, và triệu
     chứng của nó (bed câm, bed đứng chỗ cũ) TRÔNG GIỐNG HỆT bệnh đang đi tìm. Ba mốc tĩnh này là
     chỗ phân biệt hai chuyện ấy, và chúng phải được chụp TRƯỚC cú `play()` đầu tiên. */
  const tinh: Record<string, Moc> = {};
  tinh.sauMount = chup('sau-mount', 0, null);

  /* ── 4 · LƯỢT ĐỐI CHỨNG — bed CHƯA dời. Nó đỏ thì mọi số dưới vô nghĩa. ───────────────────── */
  const daTach = useStore.getState().tachAmThanh(clip.id);
  const bedTrack = useStore.getState().musicTracks[0] ?? null;
  const bedId = bedTrack?.id ?? null;

  /* ── 4b · TRÍCH TIẾNG RA TÀI SẢN RIÊNG (mũi TÁCH-THẬT, 05/09) ────────────────────────────────
   *
   * ĐÂY LÀ CHỖ CẢ MŨI NÀY ĐƯỢC NGHIỆM THU, nên nó phải chạy trong CHÍNH kịch bản này chứ không
   * ở một phép thử riêng. Kịch bản này mount `VideoPlayer` chứ không mount `CutWorkspace` — mà
   * cái hook chạy lượt trích (`useTachTiengTuDong`) sống ở `CutWorkspace`. Nên ở đây ta gọi
   * THẲNG cùng một hàm mà hook ấy gọi (`capNhatTachTieng` + `trichTiengRa`): cùng argv, cùng sân
   * tạm, cùng cửa ghi `audioUrl`. Không phải một đường mã thứ hai — chỉ thiếu cái vỏ React.
   *
   * ĐO Ở ĐÂY, KHÔNG ĐO Ở NGOÀI: người gọi (`chay-do-bed.mjs`) không nhìn được vào sân tạm sau
   * khi app thoát (`RunEvent::Exit` dọn nó), nên con số «mất bao lâu · nặng bao nhiêu» phải được
   * chụp từ bên trong. Cỡ file đo bằng một cú `fetch` chính `asset://` ấy — cùng giao thức thẻ
   * `<audio>` dùng, nên nó đồng thời là phép chứng minh URL kia THẬT SỰ đọc được.
   */
  const tachT0 = performance.now();
  let tachLoi: string | null = null;
  let daKhoiDong: string[] = [];
  let nguonDaSoi: Array<{ url: string | null; path: string | null }> = [];
  try {
    /* DANH SÁCH NGUỒN CỦA KỊCH BẢN NÀY, và vì sao nó cần một nhánh rơi. App thật nạp nguồn qua
       `useLoadSource` ⇒ `addSourceEntry` ⇒ `sources` có phần tử, và mọi chỗ hỏi «dải này có phải tiếng
       tách ra không» (Timeline, `useTachTiengTuDong`) đọc `sources`. Kịch bản này CỐ Ý đi tắt —
       nó chỉ `setVideoSource` + `setSourceRef` để khỏi kéo theo cả workspace (xem bước 2) — nên
       `sources` rỗng, và một `dauNguon` rỗng làm `canTrichTieng` trả false với MỌI dải: lượt
       trích không chạy, và bảng số bên dưới lặng lẽ đo lại kiến trúc cũ. Đo được đúng một lần,
       05/09, ở chính chỗ này. */
    const stN = useStore.getState();
    const dauNguon = stN.sources.length
      ? stN.sources.map((e) => ({ url: e.url, path: e.ref.path }))
      : [{ url: stN.videoUrl, path: stN.sourceRef?.path ?? null }];
    nguonDaSoi = dauNguon;
    daKhoiDong = await capNhatTachTieng(
      useStore.getState().musicTracks,
      dauNguon,
      (yc) =>
        trichTiengRa({
          taskId: yc.taskId,
          musicId: yc.musicId,
          inputPath: yc.inputPath,
          codecTieng: probe?.audio?.codecName ?? null,
        }),
      useStore.getState().datUrlPhatThuNhac,
    );
  } catch (e) {
    tachLoi = e instanceof Error ? e.message : String(e);
  }
  const tachMs = Math.round(performance.now() - tachT0);
  const mucTach = bedId ? useTachTieng.getState().muc[bedId] : undefined;
  const urlSauTach = useStore.getState().musicTracks[0]?.audioUrl ?? null;
  let tachByte: number | null = null;
  if (urlSauTach && urlSauTach !== url) {
    try {
      tachByte = (await (await fetch(urlSauTach)).blob()).size;
    } catch {
      tachByte = null;
    }
  }

  await ngu(300);

  /* SỔ SỰ KIỆN CỦA CHÍNH THẺ `<audio>`. `bedCt` mỗi 100 ms nói bed ĐANG Ở ĐÂU; sổ này nói VÌ SAO
     — một cú `currentTime =` bị nuốt không sinh `seeking`, một lần khựng sinh `waiting`/`stalled`,
     một cú `play()` bị từ chối sinh `pause` ngay sau `play`. Ba câu hỏi jsdom không trả lời được. */
  const suKien: Array<{ ten: string; t: number; ct: number | null; rs: number }> = [];
  const bedEl = bed();
  const t00 = performance.now();
  if (bedEl) {
    for (const ten of ['loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'play',
      'playing', 'pause', 'seeking', 'seeked', 'waiting', 'stalled', 'suspend', 'error',
      'ended', 'ratechange', 'emptied', 'abort'] as const) {
      bedEl.addEventListener(ten, () => {
        // Trần 400: một sổ vô hạn là một JSON không `JSON.parse` nổi, và 400 đã dư cho 8 giây.
        if (suKien.length < 400) {
          suKien.push({
            ten,
            t: Math.round(performance.now() - t00),
            ct: so(bedEl.currentTime),
            rs: bedEl.readyState,
          });
        }
      });
    }
  }

  tinh.sauTach = chup('sau-tach', 0, mongBayGio());

  useStore.getState().setCurrentTime(2);
  await ngu(300);
  tinh.truocPlayDauTien = chup('truoc-play-dau-tien', 0, mongBayGio());
  useStore.getState().setIsPlaying(true);
  const truoc = await dayMoc(25, 'truoc-khi-doi');

  /* ── 5 · CHUỖI CỦA ĐẠI CA: PAUSE → KÉO +3 s → PLAY ──────────────────────────────────────────
     Cú kéo được diễn NHƯ TAY NGƯỜI: `MusicClip.handleMove` gọi `updateMusicTrack` MỖI
     `pointermove`, không phải một lần lúc buông. Gate jsdom trước đây gọi đúng một lần — và đúng
     một lần là ca DỄ NHẤT, vì `AUDIO_EDIT_SETTLE_MS` chỉ phải nuốt một cú. */
  useStore.getState().setIsPlaying(false);
  await ngu(250);
  const keo = async (tu: number, den: number, buoc: number): Promise<void> => {
    for (let i = 1; i <= buoc; i++) {
      if (bedId) useStore.getState().updateMusicTrack(bedId, { startTime: tu + ((den - tu) * i) / buoc });
      await ngu(16);
    }
  };
  await keo(0, 3, 18);
  await ngu(150);
  useStore.getState().setCurrentTime(5);
  await ngu(300);
  useStore.getState().setIsPlaying(true);
  const sau = await dayMoc(40, 'sau-khi-doi');

  /* ── 6 · KÉO XA, ĐANG DỪNG, RỒI ĐẶT PLAYHEAD ĐÚNG GIỮA DẢI ─────────────────────────────────
     «để playhead ở chỗ có audio cũng không nghe» — câu ấy chỉ kiểm được khi playhead nằm HẲN
     trong dải sau khi dời, chứ không phải sát mép. Dải [12, 12+dài) ⇒ playhead 15. */
  useStore.getState().setIsPlaying(false);
  await ngu(250);
  await keo(3, 12, 24);
  await ngu(150);
  useStore.getState().setCurrentTime(15);
  /* 300 ms KHÔNG đủ để phán mốc này: effect «đỗ sẵn bed khi transport đang DỪNG» hoãn
     `AUDIO_EDIT_SETTLE_MS` sau lần `set` cuối, rồi cú seek còn phải đi hết một vòng WebKit.
     Trên `asset://` 551 MB đo được 100–260 ms cho một cú seek (fixture 120 MB: 3–40 ms), nên
     hạn ở đây lấy 900 ms — rộng gấp ba cái chậm nhất đo được, mà vẫn ĐỎ nếu bed không hề đỗ. */
  await ngu(900);
  tinh.sauKeoDangDung = chup('sau-keo-dang-dung', 0, mongBayGio());
  useStore.getState().setIsPlaying(true);
  const xa = await dayMoc(40, 'keo-xa');

  /* ── 7 · CHẠY DÀI 15 s — SAI SỐ CÓ ĐỨNG YÊN HAY NÓ LỚN DẦN? ───────────────────────────────
     Đây là câu hỏi tách «lệch một phần tư giây» khỏi «lệch vài giây». `AUDIO_RESYNC_SEC = 2`
     nghĩa là mọi sai số dưới 2 GIÂY không bao giờ được nắn: nếu sai số lớn dần thì tai sẽ nghe
     đúng chữ «phát ở chỗ cũ» rất lâu trước khi cầu chì 2 s chịu mở. Ba giây đo là không đủ để
     phân biệt hai chuyện ấy — nên phải có lượt này.

     PAUSE → PLAY → CHỜ CHỐT, THÊM 08/09. Trước hôm nay lượt này chạy TIẾP lượt của
     pha `keo-xa` — không có cú bấm play nào chen giữa — nên nó là lượt khởi động THỨ BA, và cả
     15 giây của nó đo đúng cái `lead` mà pha trước đã dùng. Hai lý do phải đổi, cả hai đều là
     số đo chứ không phải ý thích:

     ① BỘ HỌC ĐI NỬA BƯỚC MỖI LƯỢT (`AUDIO_START_LEAD_DAMPING = 0,5`, cầu chì chống bù quá tay
       từ 31/08), nên nó cần BỐN lượt để đóng 15/16 khoảng cách. Đo được 08/09 trên arm NẶNG
       (4K · 28 Mbps), sau bản sửa bộ học: lead 0,000 → 0,093 → 0,199 → 0,276 trong khi độ trễ thật
       đo được là 0,175 → 0,294 → 0,344 s — nó LỚN LÊN khi bắt đầu có cú seek lúc bấm play (cú
       seek `asset://` tự nó tốn 100–260 ms, xem `SEEKABLE_HUT_TOI_DA` bên chay-do-bed.mjs).
       Ở lượt thứ ba lead mới đuổi tới 0,199 trong khi đích đã là 0,344: còn 0,145 s. Lượt thứ
       TƯ dùng lead 0,276 và đóng nốt. Đo cái gì thì phải đo cho đủ vòng của cái ấy.
     ② CHỜ 1,3 s TRƯỚC KHI LẤY MẪU: cửa sổ đo của bộ học là 250 + 800 ms. Không chờ thì 10 mốc
       đầu của pha rơi TRÊN DỐC spin-up, và phép `sai số KHÔNG lớn dần` (`LON_DAN_TOI_DA`) so
       mốc đầu với mốc cuối sẽ so một mốc dốc với một mốc phẳng — đỏ hay xanh đều là ngẫu nhiên.

     KHÔNG phải nới ngưỡng: `LECH_TOI_DA`, `LON_DAN_TOI_DA`, `LECH_SAU_HOC_TOI_DA` không đổi một
     con số. Cái đổi là kịch bản đo đủ số vòng mà chính nó đang phán. Đối chứng: với bản học
     MỘT MẪU (bản cũ), lượt thứ tư KHÔNG cứu được gì — `lead` bản ấy kẹt ở 0,047 và còn đi
     lùi, nên pha này vẫn đỏ. Đã chạy thật 08/09. */
  useStore.getState().setIsPlaying(false);
  /* 900 ms, KHÔNG phải 250 — cùng lý do đã ghi ở mốc `sau-keo-dang-dung` bên trên: effect «đỗ
     sẵn bed» hoãn `AUDIO_EDIT_SETTLE_MS` (150 ms) rồi cú seek còn phải đi hết một vòng WebKit,
     đo được 100–260 ms trên `asset://`. Bấm play trước khi cú đỗ ấy ĐÁP là bắt element khởi
     động từ một chỗ nó chưa tới — và cái giá ấy lớn dần theo `lead`, vì lead càng lớn thì cú
     seek càng xa. ĐO ĐƯỢC 08/09 trên arm NẶNG: chờ 250 ms ⇒ pha này lệch −0,180 s trong khi
     pha `keo-xa` ngay trước đó (chờ 900 ms) chỉ lệch −0,048 s. Đây là kịch bản đo tự bắn vào
     chân mình, không phải bệnh của mã. */
  await ngu(900);
  useStore.getState().setIsPlaying(true);
  await ngu(1300);
  const dai15 = await dayMoc(150, 'chay-dai');

  useStore.getState().setIsPlaying(false);

  // A detached bed at 3×/4× must keep playing beyond the last picture.
  // Arithmetic below is independent of production mocNhac, so a shared mapping bug cannot pass.
  const tocDoDuoi: { rate: number; mau: Moc[] }[] = [];
  const trackGoc = useStore.getState().musicTracks[0];
  if (trackGoc) {
    for (const rate of [3, 4]) {
      const st = useStore.getState();
      st.updateMusicTrack(trackGoc.id, {
        startTime: 12, duration: 10, sourceOffsetSec: 0,
        tocDo: { rate, giuCaoDo: true }, fadeInSec: 0, fadeOutSec: 0,
        volume: 1, isMuted: false,
      });
      st.setCurrentTime(13);
      await ngu(700);
      useStore.getState().setIsPlaying(true);
      const mau: Moc[] = [];
      const t0 = performance.now();
      for (let i = 0; i < 45; i++) {
        const now = useStore.getState().currentTime;
        mau.push(chup(`duoi-${rate}x`, Math.round(performance.now() - t0), (now - 12) * rate));
        await ngu(100);
      }
      useStore.getState().setIsPlaying(false);
      tocDoDuoi.push({ rate, mau });
      await ngu(150);
    }
    useStore.getState().updateMusicTrack(trackGoc.id, trackGoc);
  }

  /* ══ PHA THÊM · N BED CÙNG LÚC — TRẦN THẺ MEDIA CỦA WEBKIT (09/09) ═══════════════════════════
     Bật bằng `SKY_BED_NHIEU=<n>`; vắng biến thì KHÔNG một dòng nào dưới đây chạy, nên hợp đồng
     của gate không đổi một phép.
     VÌ SAO HỎI CÂU NÀY. Boss bỏ trần «tối đa 6 nguồn» hôm 09/09, và ngay sau đó báo «tách audio
     ra khỏi video thì ko nghe đc âm thanh». Mọi phép đo một-bed ở trên đều XANH, kể cả trên
     chính file 4K của Boss — nên vế còn lại là SỐ LƯỢNG: WebKit giới hạn số thẻ media phát được
     đồng thời, và khi chạm trần thì `play()` bị từ chối IM LẶNG (không `error`, không ngoại lệ,
     chỉ là một Promise reject). Triệu chứng của một bed bị từ chối đúng bằng lời Boss: khối vẫn
     vẽ, sóng vẫn hiện, không nghe gì.
     PHÉP ĐO: đẻ N bed trỏ vào CHÍNH file đang mở, cùng cửa sổ thước, rồi đếm bao nhiêu thẻ thật
     sự rời khỏi `paused`. Đối chứng dương nằm ngay trong phép: bed thứ nhất PHẢI chạy — nếu cả N
     đều đứng thì hỏng bàn đo, không phải phát hiện. */
  /* Số bed lấy từ CHÍNH nhánh fixture (`SKY_SELFTEST_FIXTURE=[{…,"nhieu":8}]`), không phải một
     lệnh Rust mới: thêm một trường vào `tu_kiem_cau_hinh` là đổi hợp đồng của MỌI kịch bản tự
     kiểm để phục vụ đúng một phép đo. */
  const NHIEU = Number((fixture as { nhieu?: number }).nhieu ?? 0);
  let nhieu: unknown = null;
  if (NHIEU > 1) {
    const st2 = useStore.getState();
    const goc = st2.musicTracks[0];
    const dsBed = Array.from({ length: NHIEU }, (_, i) => ({
      ...goc,
      id: `bed-nhieu-${i}`,
      title: `BED ${i}`,
      startTime: 0,
      duration: 40,
      sourceOffsetSec: 10,
      isMuted: false,
      volume: 1,
    }));
    useStore.setState({ musicTracks: dsBed, currentTime: 5 } as never);
    await ngu(1200);
    useStore.getState().setIsPlaying(true);
    await ngu(3000);
    const the = [...host.querySelectorAll('audio')] as HTMLAudioElement[];
    nhieu = {
      xin: NHIEU,
      theCoMat: the.length,
      dangChay: the.filter((a) => !a.paused).length,
      coLoi: the.filter((a) => a.error).length,
      rs: the.map((a) => a.readyState),
      ct: the.map((a) => Number(a.currentTime.toFixed(2))),
      paused: the.map((a) => a.paused),
    };
    useStore.getState().setIsPlaying(false);
  }

  const cuoi = useStore.getState();
  const bedCuoi = cuoi.musicTracks[0] ?? null;

  delete (globalThis as { __skyDoBed?: unknown }).__skyDoBed;
  root.unmount();

  return {
    ok: true,
    kichBan: 'bed',
    tocDoDuoi,
    moiTruong: {
      giuTieng: docGiuTieng().bat,
      ua: navigator.userAgent,
      webkit: /AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent),
      url: location.href,
      giaoThuc: (() => {
        try {
          return new URL(cuoi.videoUrl || url, location.href).protocol;
        } catch {
          return '?';
        }
      })(),
      srcNguon: url,
      duongDan: fixture.path,
      probeCoTieng: probe ? Boolean(probe.audio) : null,
      probeDuration: probe?.durationSec ?? null,
      rsHinhTruocKhiPhat: rsHinh,
      soMauRaf: soMau,
      /* Xem `hoiRange`. Hỏi SAU cả kịch bản: nếu handler có chết vì cú nạp media thì đây là chỗ
         nó lộ ra, chứ hỏi lúc trang còn trắng thì hỏi một handler chưa làm gì cả. */
      range: await hoiRange(url),
      nhieu,
    },
    tach: {
      daTach,
      clipIsMuted: cuoi.segments[0]?.isMuted ?? null,
      /* Detach is the STRUCTURAL fact `tiengTachSang`; it never touches `isMuted` (`docs/BAY-FAST-CUT.md` §C-48). */
      clipTiengTachSang: cuoi.segments[0]?.tiengTachSang ?? null,
      bed: bedTrack
        ? {
            id: bedTrack.id,
            audioUrl: bedTrack.audioUrl,
            startTime: bedTrack.startTime,
            duration: bedTrack.duration,
            sourceOffsetSec: bedTrack.sourceOffsetSec ?? null,
            volume: bedTrack.volume,
            isMuted: bedTrack.isMuted,
          }
        : null,
      bedSauKhiDoi: bedCuoi ? { startTime: bedCuoi.startTime, isMuted: bedCuoi.isMuted } : null,
      /* SỐ NGHIỆM THU của mũi TÁCH-THẬT — xem khối 4b. `urlNguon` để gate so được hai vế: bản
         trích PHẢI khác URL của file video, nếu bằng nhau nghĩa là lượt trích không hề xảy ra và
         cả bảng số dưới đang đo lại đúng đường cũ. */
      trich: {
        pha: mucTach?.pha ?? null,
        ms: tachMs,
        byte: tachByte,
        duong: mucTach?.duong ?? null,
        loi: tachLoi ?? mucTach?.loi ?? null,
        urlNguon: url,
        urlBed: urlSauTach,
        /* Chẩn đoán: «đã khởi động lượt nào» tách «trích hỏng» khỏi «phép soi không thấy dải nào»
           — xem giá trị trả về của `capNhatTachTieng`. `nguon`/`bedSourcePath` là hai vế của
           chính câu hỏi ấy, in ra để khỏi phải đoán. */
        daKhoiDong,
        nguon: nguonDaSoi,
        bedSourcePath: bedTrack?.sourcePath ?? null,
      },
    },
    /* CỬ CHỈ ĐÃ DIỄN — gate cần chúng để tính «nếu cú kéo bị bỏ qua thì bed sẽ đọc tới đâu»,
       tức để phân biệt «đi theo cú dời» với «vẫn phát chỗ cũ». Không suy từ số cuối được: sau
       lượt `xa` thì `startTime` chỉ còn nhớ mốc cuối cùng. */
    keo: { sau: 3, xa: 12, clipVao: CLIP_VAO, clipRa: CLIP_RA },
    moc: { truoc, sau, xa, dai15 },
    /* Mốc lúc ĐANG DỪNG — xem khối 3b. Tách khỏi `moc` vì gate phán chúng bằng luật khác:
       ở đây `bedPaused = true` là ĐÚNG, còn trong `moc` thì đó là dấu hiệu bed chết. */
    tinh,
    suKien,
  };
}
