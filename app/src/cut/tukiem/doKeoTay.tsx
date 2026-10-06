/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * DỰNG LẠI «KÉO DẢI TIẾNG BẰNG TAY RỒI BẤM PLAY» — TRONG WEBVIEW THẬT (08/09, Boss báo lần TƯ)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Nguyên văn Boss: «khi detach audio và di chuyển vị trí khác, và bấm play, âm thanh ko di chuyển
 * theo thanh audio mà chỉ phát đúng vị trí gốc».
 *
 * ═══ VÌ SAO CẦN MỘT KỊCH BẢN NỮA, TRONG KHI ĐÃ CÓ `doBed.tsx` ════════════════════════════════
 * `doBed` stages the drag with `updateMusicTrack({ startTime })` — it WRITES THE RESULT straight into
 * the store and skips the whole human path: `MusicClip.handleMove` → `beginHistoryDrag` (3 px
 * threshold, `beginHistoryTransaction`) → `snapItem` (magnet) → `clampStart(maxStartSec)` →
 * `patch()`. Four earlier fixes were green in `doBed` while Boss still saw the bug, so the blind spot
 * CANNOT lie inside what `doBed` measures. This is `docs/BAY-FAST-CUT.md` §C-47 exactly: a ruler
 * built from the code path it measures cannot catch that path's bugs.
 *
 * Trang này đi ĐÚNG đường Boss đi:
 *   · mount `<Timeline>` THẬT cạnh `<VideoPlayer>` THẬT (cùng một cây React, cùng một store);
 *   · tách tiếng bằng `tachAmThanh` — đúng hàm mục menu trên thẻ clip gọi;
 *   · KÉO bằng `pointerdown`/`pointermove`/`pointerup` THẬT bắn vào ĐÚNG khối trên lane Audio;
 *   · rồi bấm play và hỏi hai câu của Boss.
 *
 * ═══ CÂY THƯỚC PHẢI ĐỘC LẬP VỚI `mocNhac()` — NẾU KHÔNG THÌ ĐO CHÍNH MÌNH ════════════════════
 * Thước ở đây KHÔNG gọi `mocNhac`, và cố ý cũng không đọc `track.startTime` để phán. Nó đọc HAI
 * thứ mà Boss thật sự có:
 *   ① MẮT — `el.style.left` của khối trên lane, tức đúng pixel Boss nhìn thấy. Thang px→giây lấy
 *      từ CHÍNH khối ấy (`widthPx / duration`), không lấy từ `zoomToPixelsPerSecond`, nên nếu
 *      một ngày công thức zoom đổi thì thước này vẫn đúng.
 *   ② TAI — trạng thái DOM THẬT của thẻ `<audio>`: `paused`, `muted`, `volume`, và `currentTime`
 *      có NHÍCH không. «Nghe được» ở đây nghĩa là bốn ô ấy cùng nói có; không ô nào trong bốn ô
 *      ấy do mã đang bị nghi tính ra.
 *
 * ═══ HÌNH HỌC, VÀ VÌ SAO ĐÚNG BA MỐC ẤY ══════════════════════════════════════════════════════
 *   nguồn [10 → 25) ⇒ clip C1 ở thước [0 → 15)      ← chỗ tách tiếng
 *   nguồn [30 → 60) ⇒ clip C2 ở thước [15 → 45)     ← chỉ để thước còn HÌNH ở bên phải
 *   tách ⇒ bed [0 → 15), `sourceOffsetSec = 10`
 *   KÉO TAY +8 s   ⇒ bed [8 → 23)
 *
 * Ba mốc, và mỗi mốc trả lời một câu KHÁC NHAU (đây là chỗ mọi gate cũ chỉ hỏi một câu):
 *   · `cuaSoCu`  t = 3  — trong cửa sổ CŨ, NGOÀI cửa sổ mới. Trước kéo: PHẢI nghe. Sau kéo: PHẢI IM.
 *   · `chungCa`  t = 12 — trong CẢ HAI. Trước kéo ct ≈ 22; sau kéo ct ≈ 14. HIỆU phải là −8 s.
 *   · `cuaSoMoi` t = 20 — ngoài cửa sổ cũ, TRONG cửa sổ mới. Trước kéo: PHẢI IM. Sau kéo: PHẢI nghe.
 *
 * Ba mốc «trước kéo» KHÔNG phải phần thừa — chúng là ĐỐI CHỨNG DƯƠNG của cả lượt đo. Nếu
 * `cuaSoCu-truoc` ra IM thì máy đo hỏng (không phân biệt được nghe/không nghe) và cả bảng số
 * phải vứt, chứ không được đọc thành «app im tiếng».
 *
 * ═══ MỘT MIẾNG ĐỆM CỦA HARNESS, NÓI RA CHỨ KHÔNG GIẤU ════════════════════════════════════════
 * `beginPointerDrag` gọi `element.setPointerCapture(pointerId)`. Với một `PointerEvent` DỰNG BẰNG
 * TAY thì pointerId ấy không phải một con trỏ đang hoạt động, và WebKit ném `NotFoundError` —
 * cú kéo chết ngay ở dòng đầu, và ta sẽ chẩn đoán nhầm thành «kéo không ăn». Nên trang này bọc
 * ba hàm capture bằng try/catch TRONG SUỐT LƯỢT ĐO rồi trả lại nguyên trạng. Nó KHÔNG đổi một
 * dòng nào của đường tính toán đang bị nghi (`handleMove`, `snapItem`, `clampStart`, `patch`);
 * `soLoiCapture` được nộp ra để người đọc biết miếng đệm có phải làm việc hay không.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { Timeline } from '../components/Timeline/Timeline';
import { VideoPlayer } from '../components/VideoPlayer';
import { engine, sourcePlaybackUrl } from '../engine';
import { trichTiengRa } from '../engine/native';
import { sourceAudioDiagnostics } from '../services/sourceAudioPcm';
import { capNhatTachTieng } from '../store/tachTieng';
import { useStore } from '../store/useStore';
import type { SourceRef } from '../engine/types';
import type { VideoSegment } from '../types';

interface NhanhDo {
  nhanh: string;
  path: string;
}

interface CauHinhTuKiem {
  fixtures: NhanhDo[] | unknown;
}

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

const so = (v: number | undefined | null): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(3)) : null;

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/* ─────────────────────────────────────────────────────────────────────────────────────────────
 * MIẾNG ĐỆM POINTER CAPTURE — xem khối đầu file.
 * ───────────────────────────────────────────────────────────────────────────────────────────── */
let soLoiCapture = 0;
/** Hàm trả lại nguyên trạng ba hàm capture — xem `damPointerCapture`. */
let nhaDam: (() => void) | null = null;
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
    try { set.call(this, id); } catch { soLoiCapture++; }
  };
  proto.releasePointerCapture = function (id: number) {
    try { nha.call(this, id); } catch { soLoiCapture++; }
  };
  proto.hasPointerCapture = function (id: number) {
    try { return co.call(this, id); } catch { soLoiCapture++; return false; }
  };
  return () => {
    proto.setPointerCapture = set;
    proto.releasePointerCapture = nha;
    proto.hasPointerCapture = co;
  };
}

/** Một sự kiện con trỏ THẬT ở toạ độ client — cùng hình dạng chuột người dùng bắn ra. */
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
    buttons: nut,
    button: 0,
  });
}

/** Một mốc lấy mẫu: CHỈ trạng thái DOM thật + playhead store. Không một số nào của `mocNhac`. */
interface Mau {
  t: number;
  ct: number | null;
  paused: boolean | null;
  muted: boolean | null;
  volume: number | null;
  rs: number | null;
  loi: number | null;
  videoMuted: boolean | null;
  videoCt: number | null;
  playhead: number;
  /**
   * CHỦ TIẾNG GỐC THỨ HAI (R09, 24/09): đường PCM cầm tiếng gốc (WebAudio có giọng đang lên lịch trên context đang
   * chạy — `sourceAudioDiagnostics`) thì `VideoPlayer` CỐ Ý câm thẻ `<video>`. Không ghi cột này thì ⑦ đọc «thẻ câm»
   * trên clip chưa tách thành lỗi. `pcmRms` chỉ để in.
   */
  pcmOwns: boolean;
  pcmRms: number | null;
}

/** Phán quyết của một pha, rút ra từ dãy mẫu — vẫn không đụng `mocNhac`. */
interface PhanPha {
  ten: string;
  playheadDat: number;
  /** Trái khối trên lane, tính bằng GIÂY, đọc từ `style.left` ÷ thang px→giây của chính khối. */
  traiKhoiGiay: number | null;
  /** `startTime` trong store — chỉ để ĐỐI CHIẾU với `traiKhoiGiay`, không dùng để phán. */
  startTimeStore: number | null;
  soMau: number;
  /** Mẫu cuối cùng — trạng thái đã đứng. */
  ctCuoi: number | null;
  /** `<video>` có câm không tại mẫu cuối — clip đã tách tiếng thì PHẢI câm, nếu không thì tiếng
   *  gốc vẫn ra loa ở ĐÚNG VỊ TRÍ CŨ và tai nghe đúng lời Boss. */
  videoMuted: boolean | null;
  /** `ct` có nhích trong cửa sổ đo không (giây/giây). ~1 = đang chạy thật. */
  nhip: number | null;
  ngheDuoc: boolean;
  viSaoIm: string | null;
  mau: Mau[];
}

export async function chayDoKeoTay(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[KEOTAY] không nộp được kết quả', e);
    }
  };
  try {
    nhaDam = damPointerCapture();
    const kq = await doThat(core);
    await nop(kq);
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? e.stack || e.message : e) });
  } finally {
    nhaDam?.();
  }
}

/* HÌNH HỌC CỦA KỊCH BẢN — xem khối đầu file. */
const C1_VAO = 10;
const C1_RA = 25;
const C2_VAO = 30;
const C2_RA = 60;
const KEO_GIAY = 8;
const MOC_CUA_SO_CU = 3;
const MOC_CHUNG = 12;
const MOC_CUA_SO_MOI = 20;

async function doThat(core: typeof import('@tauri-apps/api/core')): Promise<unknown> {
  const cauHinh = await core.invoke<CauHinhTuKiem>('tu_kiem_cau_hinh');
  const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
  const fixture = ds[0];
  if (!fixture?.path) return { ok: false, loi: 'SKY_SELFTEST_FIXTURE không có nhánh nào có `path`' };

  /* ── 1 · NẠP NGUỒN QUA ĐÚNG ĐƯỜNG APP NẠP (`asset://`, không blob, không file://) ────────── */
  const ten = fixture.path.split('/').pop() || 'fixture.mp4';
  const nguon: SourceRef = { path: fixture.path, name: ten, sizeBytes: 0 } as SourceRef;
  const [url, probe] = await Promise.all([
    sourcePlaybackUrl(nguon).catch(() => null),
    engine.probe(nguon).catch(() => null),
  ]);
  if (!url) return { ok: false, loi: `không dựng được URL phát cho ${fixture.path}` };
  if (!probe?.audio) return { ok: false, loi: 'fixture KHÔNG có luồng audio — `tachAmThanh` sẽ từ chối ở CỬA 3' };
  if ((probe.durationSec ?? 0) < C2_RA) {
    return { ok: false, loi: `fixture dài ${probe.durationSec}s — kịch bản cần ≥ ${C2_RA}s` };
  }

  const st = useStore.getState();
  st.clearAll();
  st.setVideoSource(url, ten, probe.durationSec ?? 0);
  st.setSourceRef(nguon);
  st.setProbe(probe);
  /* SỔ NGUỒN PHẢI CÓ THẬT — `doBed.tsx` đã trả giá đúng chỗ này (05/09) và ghi lại: kịch bản đi
     tắt bằng mỗi `setVideoSource` thì `sources` RỖNG, và mọi chỗ hỏi «dải này có phải tiếng tách
     ra không» (`laTiengTachRa`, Timeline, `useTachTiengTuDong`) trả lời SAI. Ở đây ta đi đúng
     cửa app đi: `addSourceEntry` rồi `updateSourceMedia`, và clip mang `sourceId` — nếu không thì
     `sourceOf()` trả null và `tachAmThanh` rơi về nhánh dự phòng, tức đo một đường khác. */
  const nguonId = st.addSourceEntry(nguon);
  if (nguonId) useStore.getState().updateSourceMedia(nguonId, { probe, url });

  const clip = (id: string, tag: string, vao: number, ra: number, tl: number): VideoSegment => ({
    id,
    sourceId: nguonId ?? undefined,
    startTime: vao,
    endTime: ra,
    timelineStart: tl,
    tag,
    isRetained: true,
    overlayIds: [],
    musicIds: [],
  } as unknown as VideoSegment);

  const c1 = clip('keotay-c1', 'C1', C1_VAO, C1_RA, 0);
  const c2 = clip('keotay-c2', 'C2', C2_VAO, C2_RA, C1_RA - C1_VAO);
  useStore.setState({ segments: [c1, c2], musicTracks: [], currentTime: 0 } as never);

  /* ── 2 · MOUNT `<VideoPlayer>` + `<Timeline>` THẬT ───────────────────────────────────────── */
  const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
  host.style.width = '1400px';
  host.style.height = '900px';
  const root = createRoot(host);
  root.render(
    React.createElement(
      React.StrictMode, null, React.createElement(
      'div',
      { style: { width: '1400px' } },
      React.createElement('div', { style: { height: '420px' }, key: 'p' }, React.createElement(VideoPlayer)),
      React.createElement('div', { style: { height: '420px' }, key: 't' }, React.createElement(Timeline)),
    )),
  );

  const bed = (): HTMLAudioElement | null => host.querySelector('audio');
  const khung = (): HTMLVideoElement | null =>
    host.querySelector<HTMLVideoElement>('video[data-video-role="active"]');

  // Chờ `<video>` có metadata — bấm play trước lúc ấy là đo cú khởi động chứ không đo món nợ.
  const choT0 = performance.now();
  let rsHinh = 0;
  while (performance.now() - choT0 < 20_000) {
    const v = khung();
    rsHinh = v?.readyState ?? 0;
    if (v && rsHinh >= 1) break;
    await ngu(100);
  }
  /* ZOOM: mặc định của store là 40, và `zoomToPixelsPerSecond(40) = 0,68 px/s` — ở thang ấy dải
     15 s rộng 10 px, tức khối bị SÀN `Math.max(40, …)` của `widthPx` nuốt và mọi phép đo px→giây
     dựng trên bề rộng khối đều sai (đã đo hụt đúng một lượt vì chỗ này). 103 ⇒ ~20 px/s: dải 15 s
     rộng 300 px (xa sàn 40), cả thước 45 s rộng 900 px nên vẫn lọt khung 1400 px KHÔNG phải cuộn,
     và cú kéo 8 s là 160 px — quá ngưỡng 3 px của `beginHistoryDrag` cả năm chục lần. */
  useStore.getState().setTimelineZoom(103);
  await ngu(600);

  /* ── 3 · TÁCH TIẾNG — ĐÚNG HÀM MỤC MENU TRÊN THẺ CLIP GỌI ───────────────────────────────── */
  const daTach = useStore.getState().tachAmThanh(c1.id);
  const bedTrack0 = useStore.getState().musicTracks[0] ?? null;
  const bedId = bedTrack0?.id ?? null;
  if (!daTach || !bedId) {
    return { ok: false, loi: `tachAmThanh trả ${daTach}, musicTracks = ${useStore.getState().musicTracks.length}` };
  }

  /* ── 3b · TRÍCH TIẾNG RA `.m4a` — cùng hàm `useTachTiengTuDong` gọi (ta không mount workspace) */
  let tachLoi: string | null = null;
  const tachT0 = performance.now();
  try {
    const stN = useStore.getState();
    const dauNguon = stN.sources.length
      ? stN.sources.map((e) => ({ url: e.url, path: e.ref.path }))
      : [{ url: stN.videoUrl, path: stN.sourceRef?.path ?? null }];
    await capNhatTachTieng(
      useStore.getState().musicTracks,
      dauNguon,
      (yc) => trichTiengRa({
        taskId: yc.taskId,
        musicId: yc.musicId,
        inputPath: yc.inputPath,
        codecTieng: probe.audio?.codecName ?? null,
      }),
      useStore.getState().datUrlPhatThuNhac,
    );
  } catch (e) {
    tachLoi = e instanceof Error ? e.message : String(e);
  }
  const tachMs = Math.round(performance.now() - tachT0);
  await ngu(600);

  /* ── 4 · KHỐI TRÊN LANE — và THANG px→giây lấy từ CHÍNH nó ──────────────────────────────── */
  const khoi = (): HTMLElement | null =>
    host.querySelector<HTMLElement>(`[data-music-id="${bedId}"]`);
  let el = khoi();
  const choKhoiT0 = performance.now();
  while (!el && performance.now() - choKhoiT0 < 5000) {
    await ngu(100);
    el = khoi();
  }
  if (!el) return { ok: false, loi: 'không tìm thấy khối [data-music-id] trên lane Audio' };

  const bedTrack = () => useStore.getState().musicTracks.find((m) => m.id === bedId) ?? null;
  const doDaiBed = bedTrack()?.duration ?? 0;
  const rongPx = parseFloat(el.style.width);
  const leftPx = (): number => {
    const e2 = khoi();
    return e2 ? parseFloat(e2.style.left) : Number.NaN;
  };

  /* ═══ THANG px→giây: TỰ HIỆU CHUẨN, KHÔNG SUY TỪ CÔNG THỨC ZOOM ════════════════════════════
   *
   * Lượt đo đầu tiên (08/09) lấy thang bằng `widthPx / duration` và ra 2,67 px/s trong khi thang
   * thật là 0,68 — vì `widthPx = Math.max(40, duration × pps)` đang nằm ở SÀN 40. Cả bảng số của
   * lượt ấy sai theo, và phép «hình vs store» đỏ OAN. Một cây thước đọc trúng cái sàn của chính
   * mình thì không phải cây thước.
   *
   * Nên thang được đo bằng HAI ĐIỂM: đặt dải ở 0, đọc `style.left`; đặt ở 10 s, đọc lại; hiệu
   * chia cho 10. Nó vẫn thuần DOM (không hỏi `zoomToPixelsPerSecond`, không hỏi `MAX_TIMELINE_
   * WIDTH_PX`), và nó KHÔNG dùng đường đang bị nghi: `updateMusicTrack` ở đây là bước HIỆU CHUẨN
   * chạy TRƯỚC cú kéo, không phải bản diễn của cú kéo — cú kéo vẫn đi trọn đường tay người.
   */
  const HC = 10;
  const hcL0 = leftPx();
  useStore.getState().updateMusicTrack(bedId, { startTime: HC });
  await ngu(250);
  const hcL1 = leftPx();
  useStore.getState().updateMusicTrack(bedId, { startTime: 0 });
  await ngu(250);
  const hcL2 = leftPx();
  const pps = (hcL1 - hcL0) / HC;
  const hieuChuan = { l0: so(hcL0), l10: so(hcL1), veLai0: so(hcL2), pps: so(pps) };
  if (!(pps > 5)) {
    return { ok: false, loi: `thang px→giây vô nghĩa: ${JSON.stringify(hieuChuan)}` };
  }
  if (!(rongPx > 60)) {
    return { ok: false, loi: `khối rộng ${rongPx} px — quá gần SÀN 40 của widthPx, thang không tin được` };
  }

  const traiGiay = (): number | null => {
    const e2 = khoi();
    if (!e2) return null;
    const v = parseFloat(e2.style.left);
    return Number.isFinite(v) ? Number((v / pps).toFixed(3)) : null;
  };

  /* ── 5 · MỘT PHA ĐO: đặt playhead → chờ đỗ → PLAY → lấy mẫu → PAUSE ─────────────────────── */
  const doMotPha = async (tenPha: string, moc: number): Promise<PhanPha> => {
    useStore.getState().setIsPlaying(false);
    await ngu(250);
    useStore.getState().setCurrentTime(moc);
    /* 900 ms: effect «đỗ sẵn bed khi transport đang DỪNG» hoãn `AUDIO_EDIT_SETTLE_MS` rồi cú seek
       còn phải đi hết một vòng WebKit (đo 05/09: 100–260 ms trên `asset://`). Cùng con số
       `doBed.tsx` đã phải học. */
    await ngu(900);
    useStore.getState().setIsPlaying(true);
    /* 1200 ms bỏ đi: dốc spin-up của thẻ `<audio>` trong WKWebView (đo 05/09: 0,19–0,35 s, và
       cú seek `asset://` thêm 0,1–0,26 s). Lấy mẫu trên dốc là đo cái khác. */
    await ngu(1200);
    const mau: Mau[] = [];
    const t0 = performance.now();
    for (let i = 0; i < 14; i++) {
      const a = bed();
      const v = khung();
      mau.push({
        t: Math.round(performance.now() - t0),
        ct: so(a?.currentTime),
        paused: a ? a.paused : null,
        muted: a ? a.muted : null,
        volume: so(a?.volume),
        rs: a ? a.readyState : null,
        loi: a?.error ? a.error.code : null,
        videoMuted: v ? v.muted : null,
        videoCt: so(v?.currentTime),
        playhead: Number(useStore.getState().currentTime.toFixed(3)),
        ...(() => {
          const d = sourceAudioDiagnostics();
          return { pcmOwns: d.state === 'running' && d.window !== null, pcmRms: so(d.rms) };
        })(),
      });
      await ngu(100);
    }
    useStore.getState().setIsPlaying(false);

    const dau = mau[0];
    const cuoi = mau[mau.length - 1];
    const dt = (cuoi.t - dau.t) / 1000;
    const nhip = dau.ct !== null && cuoi.ct !== null && dt > 0
      ? Number(((cuoi.ct - dau.ct) / dt).toFixed(3))
      : null;
    /* «NGHE ĐƯỢC» — bốn ô DOM cùng nói có, và không ô nào do mã đang bị nghi tính ra.
       `nhip > 0,5` là câu «đồng hồ có nhích thật», thứ duy nhất phân biệt được một element đã
       `play()` mà WebKit chưa cho ra mẫu nào. */
    const chayThat = mau.filter((m) => m.paused === false).length >= 10;
    const khongCam = mau.every((m) => m.muted === false && (m.volume ?? 0) > 0.01);
    const ngheDuoc = chayThat && khongCam && (nhip ?? 0) > 0.5;
    const viSaoIm = ngheDuoc
      ? null
      : !chayThat
        ? 'element DỪNG (paused)'
        : !khongCam
          ? `element CÂM (muted=${cuoi.muted}, volume=${cuoi.volume})`
          : `đồng hồ KHÔNG nhích (nhịp ${nhip})`;

    return {
      ten: tenPha,
      playheadDat: moc,
      traiKhoiGiay: traiGiay(),
      startTimeStore: so(bedTrack()?.startTime),
      soMau: mau.length,
      ctCuoi: cuoi.ct,
      videoMuted: cuoi.videoMuted,
      nhip,
      ngheDuoc,
      viSaoIm,
      mau,
    };
  };

  /* ── 6 · BA PHA ĐỐI CHỨNG DƯƠNG (TRƯỚC khi kéo) ─────────────────────────────────────────── */
  const truoc: PhanPha[] = [];
  truoc.push(await doMotPha('cuaSoCu-truoc', MOC_CUA_SO_CU));
  truoc.push(await doMotPha('chungCa-truoc', MOC_CHUNG));
  truoc.push(await doMotPha('cuaSoMoi-truoc', MOC_CUA_SO_MOI));

  /* ── 7 · CÚ KÉO BẰNG TAY THẬT ───────────────────────────────────────────────────────────── */

  /**
   * Diễn một cú kéo NGANG bằng con trỏ thật trên khối, quãng `giay` giây (âm = sang trái).
   *
   * `moiBuoc` chạy giữa hai `pointermove` — chỗ MÀN B chụp mẫu NGAY TRONG lúc tay còn đang kéo,
   * thứ không màn nào trước đây làm được vì cú kéo trước đây là một dòng `updateMusicTrack`.
   */
  const keoTay = async (
    giay: number,
    moiBuoc?: (i: number) => void,
  ): Promise<Record<string, unknown>> => {
    const e = khoi();
    if (!e) return { loi: 'khối biến mất trước cú kéo' };
    const h = e.getBoundingClientRect();
    /* Nắm ở GIỮA khối, tránh hai mép 8 px (`handleTrimLeft`/`handleTrimRight` bắt ở đó). */
    const gx = h.left + h.width / 2;
    const gy = h.top + h.height / 2;
    const tren = document.elementFromPoint(gx, gy);
    const px = giay * pps;
    const BUOC = 24;
    const traiT = traiGiay();
    const stT = so(bedTrack()?.startTime);
    const vet: Array<{ i: number; traiGiay: number | null; startTime: number | null }> = [];
    e.dispatchEvent(pe('pointerdown', gx, gy, 1));
    await ngu(30);
    for (let i = 1; i <= BUOC; i++) {
      e.dispatchEvent(pe('pointermove', gx + (px * i) / BUOC, gy, 1));
      await ngu(16);
      moiBuoc?.(i);
      if (i % 6 === 0 || i === BUOC) vet.push({ i, traiGiay: traiGiay(), startTime: so(bedTrack()?.startTime) });
    }
    e.dispatchEvent(pe('pointerup', gx + px, gy, 0));
    await ngu(400);
    return {
      quangPx: Number(px.toFixed(1)),
      quangGiayMongDoi: giay,
      diemNam: { x: Math.round(gx), y: Math.round(gy) },
      trenDiemLaKhoi: tren === e || e.contains(tren),
      traiTruocKeo: traiT,
      traiSauKeo: traiGiay(),
      startTimeTruocKeo: stT,
      startTimeSauKeo: so(bedTrack()?.startTime),
      veTungBuoc: vet,
    };
  };

  useStore.getState().setIsPlaying(false);
  await ngu(300);
  const keoA = await keoTay(KEO_GIAY);
  if (keoA.loi) return { ok: false, loi: String(keoA.loi) };
  const trenDiem = keoA.trenDiemLaKhoi;
  const quangPx = keoA.quangPx as number;
  const x0 = (keoA.diemNam as { x: number }).x;
  const y0 = (keoA.diemNam as { y: number }).y;
  const veTungBuoc = keoA.veTungBuoc;
  const traiTruocKeo = keoA.traiTruocKeo as number | null;
  const stTruocKeo = keoA.startTimeTruocKeo as number | null;
  const traiSauKeo = keoA.traiSauKeo as number | null;
  const stSauKeo = keoA.startTimeSauKeo as number | null;

  /* ── 8 · BA PHA SAU KHI KÉO — ĐÚNG HAI CÂU CỦA BOSS ─────────────────────────────────────── */
  const sau: PhanPha[] = [];
  sau.push(await doMotPha('cuaSoCu-sau', MOC_CUA_SO_CU));
  sau.push(await doMotPha('chungCa-sau', MOC_CHUNG));
  sau.push(await doMotPha('cuaSoMoi-sau', MOC_CUA_SO_MOI));

  /* ── 9 · MÀN B · KÉO TRONG LÚC ĐANG PHÁT — ca CHƯA AI PHỦ ───────────────────────────────
   *
   * Ba pha trên đều kéo lúc transport ĐANG DỪNG, và ở ca ấy `AudioBed` có hẳn một effect riêng
   * («đỗ sẵn bed khi transport đang DỪNG») dọn hộ. Ca này KHÔNG có effect ấy — nó chỉ có vòng
   * rAF, `run.suaLuc` + `AUDIO_EDIT_SETTLE_MS`, và cầu chì `AUDIO_RESYNC_SEC` (2 s). Nếu một
   * trong ba thứ ấy đọc một BẢN CHỤP cũ của dải thì đây là chỗ nó lộ ra, không phải ở trên.
   *
   * Dải đang ở [8 → 23). Đặt playhead 10, PHÁT, rồi kéo SANG TRÁI 6 s ⇒ [2 → 17). Playhead vẫn
   * nằm trong dải suốt cả cử chỉ (không có mốc nào rơi ra ngoài để lẫn «im vì ngoài cửa sổ»),
   * nên câu hỏi còn lại đúng một câu: đầu đọc có nhảy theo không.
   *
   * MONG ĐỢI tính theo HÌNH, không theo `mocNhac`: `ct ≈ sourceOffsetSec + (playhead − left)`.
   * `sourceOffsetSec` là hằng của dải (10), cú kéo không đụng tới nó. */
  useStore.getState().setIsPlaying(false);
  await ngu(300);
  useStore.getState().setCurrentTime(10);
  await ngu(900);
  useStore.getState().setIsPlaying(true);
  await ngu(1400);
  const offB = bedTrack()?.sourceOffsetSec ?? 0;
  const mauB: Array<Record<string, unknown>> = [];
  const chupB = (nhan: string): void => {
    const a = bed();
    const tr = traiGiay();
    const ph = useStore.getState().currentTime;
    const mong = tr === null ? null : offB + (ph - tr);
    mauB.push({
      nhan,
      playhead: Number(ph.toFixed(3)),
      trai: tr,
      ct: so(a?.currentTime),
      mong: so(mong),
      lech: a && mong !== null ? so(a.currentTime - mong) : null,
      paused: a ? a.paused : null,
      muted: a ? a.muted : null,
      volume: so(a?.volume),
    });
  };
  chupB('truoc-keo');
  const keoB = await keoTay(-6, (i) => { if (i % 8 === 0) chupB(`dang-keo-${i}`); });
  /* 1400 ms sau khi buông: `AUDIO_EDIT_SETTLE_MS` (150) + một cú seek `asset://` (100–260 ms) +
     chỗ thở cho `AUDIO_RESYNC_COOLDOWN_MS`. Đo sớm hơn là đo sự sốt ruột của chính phép đo. */
  await ngu(1400);
  for (let i = 0; i < 8; i++) { chupB(`sau-keo-${i}`); await ngu(120); }
  useStore.getState().setIsPlaying(false);

  /* ── 10 · MÀN C · BẤM «TÁCH ÂM THANH» LẦN THỨ HAI TRÊN CÙNG MỘT CLIP ────────────────────
   *
   * CỬA 4 của `tachAmThanh` (useStore.ts) chống đúng ca này — «bấm hai lần mà đẻ hai dải chồng
   * nhau là tiếng to gấp đôi». Nó nhận ra «đã tách rồi» bằng BA vế:
   *     musicIds chứa m.id   &&   m.audioUrl === url   &&   |m.sourceOffsetSec − seg.startTime| < 0,001
   *
   * Vế GIỮA đọc `audioUrl` — mà từ mũi TÁCH-THẬT (05/09) `datUrlPhatThuNhac` ĐỔI `audioUrl` sang
   * bản trích `.m4a` ngay sau khi ffmpeg xong. Từ giây ấy `m.audioUrl !== url` với MỌI dải đã
   * tách, nên CỬA 4 không còn nhận ra ai nữa. Đây là phép hỏi thẳng: bấm lần hai, có đẻ ra dải
   * thứ hai ở ĐÚNG VỊ TRÍ GỐC không.
   *
   * Nếu CÓ: trên thước có hai dải cùng một tiếng — một cái Boss vừa kéo đi, một cái nằm nguyên
   * chỗ cũ — và tai nghe đúng chữ «tiếng không đi theo thanh audio, vẫn phát ở vị trí gốc».
   */
  const soDaiTruocC = useStore.getState().musicTracks.length;
  const daTachLan2 = useStore.getState().tachAmThanh(c1.id);
  await ngu(300);
  const dsSauC = useStore.getState().musicTracks;
  const manC = {
    soDaiTruoc: soDaiTruocC,
    daTachLan2,
    soDaiSau: dsSauC.length,
    dsDai: dsSauC.map((m) => ({
      id: m.id,
      startTime: so(m.startTime),
      duration: so(m.duration),
      sourceOffsetSec: so(m.sourceOffsetSec),
      urlLaBanTrich: m.audioUrl !== url,
    })),
  };

  /* ── 11 · MÀN D · CỬA 4 CHẶT HƠN KHÔNG ĐƯỢC CHẶN NHẦM CLIP KHÁC ────────────────────────
   *
   * Bản sửa CỬA 4 đổi vế giữa từ `audioUrl === url` sang `laTiengTachRa` — mà `laTiengTachRa`
   * nói CÓ với MỌI dải trỏ vào cùng một NGUỒN, không riêng dải của clip này. Nếu hai vế còn lại
   * (`musicIds` của chính clip, và `sourceOffsetSec` khớp điểm vào) mà hụt thì bản sửa sẽ chặn
   * nhầm: tách tiếng clip C2 — CÙNG nguồn, KHÁC điểm vào — sẽ bị từ chối, tức mất chức năng.
   * Phép này là cái phanh cho chính bản sửa, nên nó phải nằm ngay đây chứ không ở một file khác. */
  const soTruocD = useStore.getState().musicTracks.length;
  const daTachC2 = useStore.getState().tachAmThanh(c2.id);
  await ngu(200);
  const manD = {
    daTachC2,
    soDaiTruoc: soTruocD,
    soDaiSau: useStore.getState().musicTracks.length,
  };

  const cuoiSt = useStore.getState();
  const bedCuoi = cuoiSt.musicTracks[0] ?? null;
  root.unmount();

  return {
    ok: true,
    kichBan: 'keotay',
    moiTruong: {
      ua: navigator.userAgent,
      webkit: /AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent),
      url: location.href,
      giaoThuc: (() => { try { return new URL(url, location.href).protocol; } catch { return '?'; } })(),
      rsHinhTruocKhiPhat: rsHinh,
      probeDuration: so(probe.durationSec),
      probeCodecTieng: probe.audio?.codecName ?? null,
      soLoiCapture,
    },
    tach: {
      daTach,
      tachMs,
      tachLoi,
      clipIsMuted: cuoiSt.segments.find((s) => s.id === c1.id)?.isMuted ?? null,
      bedDauTien: bedTrack0 ? {
        startTime: so(bedTrack0.startTime),
        duration: so(bedTrack0.duration),
        sourceOffsetSec: so(bedTrack0.sourceOffsetSec),
      } : null,
      urlBedCuoi: bedCuoi?.audioUrl === url ? '(VẪN LÀ FILE VIDEO)' : '(bản trích riêng)',
    },
    thang: { ppsDoDuoc: Number(pps.toFixed(4)), rongPx, doDaiBed: so(doDaiBed), hieuChuan },
    keo: {
      quangPx: Number(quangPx.toFixed(1)),
      quangGiayMongDoi: KEO_GIAY,
      diemNam: { x: Math.round(x0), y: Math.round(y0) },
      trenDiemLaKhoi: trenDiem,
      traiTruocKeo,
      traiSauKeo,
      startTimeTruocKeo: stTruocKeo,
      startTimeSauKeo: stSauKeo,
      veTungBuoc,
    },
    pha: { truoc, sau },
    manB: { keo: keoB, mau: mauB, sourceOffsetSec: so(offB) },
    manC,
    manD,
  };
}
