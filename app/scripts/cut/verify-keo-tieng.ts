/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:cut:keotieng` — KÉO DẢI TIẾNG ĐÃ TÁCH: **TAI PHẢI ĐI THEO MẮT** (08/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss báo LẦN THỨ TƯ về cùng một câu: «tách audio ra rồi DI CHUYỂN dải audio sang vị trí khác,
 * bấm play thì tiếng KHÔNG đi theo dải, vẫn phát ở đúng vị trí GỐC». Ba lần trước đã sửa, và ba
 * lần trước đều có gate xanh. Lần này tôi đi tìm chỗ MÙ trước khi đi tìm chỗ hỏng, và tìm ra bốn
 * chỗ. File này bịt hai chỗ nặng nhất.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * MÙ THỨ NHẤT · KHÔNG GATE NÀO ĐI QUA ĐƯỜNG KÉO — CẢ HAI GATE ĐỀU GỌI THẲNG STORE
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `check:cut:tachtieng §10` (jsdom) và `check:cut:bed:app` (WKWebView thật) đều dàn cảnh cú kéo
 * bằng đúng một dòng:
 *
 *     useStore.getState().updateMusicTrack(bedId, { startTime: … })   ← doBed.tsx, §5 và §6
 *
 * Tức chúng đo NỬA SAU (store → thẻ `<audio>`) tới từng mili-giây, và KHÔNG đo một dòng nào của
 * NỬA TRƯỚC — cái nửa quyết định con số nào được ghi:
 *
 *     pointerdown → `beginPointerDrag` (chia `uiZoomOf`) → ngưỡng 3 px của `beginHistoryDrag`
 *       → `snapItem` (hít mép, ngưỡng `SNAP_THRESHOLD_PX / pixelsPerSecond`)
 *       → `clampStart(…, maxStartSec)` → `updateMusicTrack`
 *
 * Năm chặng, không chặng nào có máy canh. Một cú hít mép kéo dải về đúng chỗ cũ, một phép chia
 * `uiZoomOf` sai hệ số, một cái trần `maxStartSec` kẹp ngược — cả ba đều cho ra ĐÚNG triệu chứng
 * Boss tả và cả ba đều lọt qua mọi gate hiện có.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * MÙ THỨ HAI, VÀ ĐÂY LÀ CHỖ NẶNG · THƯỚC ĐO LÀ CÔNG THỨC CỦA CHÍNH MÃ ĐANG ĐO
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `chay-do-bed.mjs` phán bằng `m.bedCt - m.trongFile`, mà `trongFile` do CHÍNH `mocNhac()` bên
 * trong `AudioBed` đẻ ra rồi chuyền ra qua cửa `__skyDoBed`. Cột `mong` của `doBed.tsx` thì chép
 * tay lại đúng ba dòng ấy (`sourceOffsetSec + (currentTime − startTime)`).
 *
 * Nên gate ấy chỉ trả lời được MỘT câu: «thẻ `<audio>` có bám theo công thức không». Nó KHÔNG trả
 * lời được câu Boss hỏi: «tiếng có đi theo cái dải tôi vừa kéo không». Ngày nào công thức đọc
 * nhầm ô — `startTime` ↔ `sourceOffsetSec` là cặp dễ gán chéo nhất của cả Fast Cut, chính
 * `tachAmThanh` viết ra lời cảnh báo ấy — thì thước và vật cùng lệch một kiểu, và bảng số vẫn
 * xanh trọn vẹn.
 *
 * FILE NÀY LẤY THƯỚC TỪ CHỖ KHÁC: **PIXEL TRÊN LANE**. Dải nằm ở đâu thì đọc `style.left` của
 * chính khối ấy trên `<Timeline>` thật, đổi ra giây bằng thang px/giây đo được của lane, rồi ĐÒI
 * thẻ `<audio>` đọc đúng chỗ ấy. Mắt Boss nhìn cái khối; tai Boss nghe cái thẻ. Hai thứ ấy phải
 * khớp nhau, và đó là phép mà không gate nào đang làm.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * MÙ THỨ BA · KHÔNG AI HỎI «CHỖ CŨ CÓ IM KHÔNG»
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `check:cut:tachtieng §6` hỏi «dời dải ⇒ clip VẪN CÂM» (đúng, nhưng đó là câu về `<video>`).
 * `check:cut:bed:app` hỏi «dải đọc đúng chỗ MỚI». Không phép nào đặt đầu đọc vào ĐÚNG cửa sổ CŨ
 * của dải rồi hỏi «có nghe thấy gì ở đây không» — mà đó chính là câu Boss nói ra thành lời. §3
 * dưới đây hỏi đúng câu ấy, cho cả hai nguồn tiếng (`<audio>` của dải và `<video>` của clip).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * MÙ THỨ TƯ · MỌI KỊCH BẢN CHỈ CÓ MỘT DẢI, VÀ NÓ LUÔN LÀ `musicTracks[0]`
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `doBed.tsx` đọc `useStore.getState().musicTracks[0]` ở SÁU chỗ. Dự án của Boss có bed nhạc nền
 * CỘNG dải tiếng tách — nên `[0]` là dải nhạc, không phải dải đang xét. Kịch bản dưới đây luôn
 * đặt một bed nhạc thật ĐỨNG TRƯỚC trong mảng, và mọi phép tra đều theo `id`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CHỖ GATE NÀY CŨNG MÙ — ghi ra để người sau đừng tin quá tay
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * jsdom has NO layout: `getBoundingClientRect()` here is forced by this file, so `uiZoomOf` always
 * returns 1, and a CSS `zoom` factor bug (§P-5 of `docs/BAY-CHUNG.md`, `--ui-zoom`) does NOT
 * show here — only in WKWebView. jsdom also decodes no audio sample: `<audio>` here is a memory cell
 * (§L-10). So this gate guards the drag RULES, while `check:cut:bed:app` guards the REAL latency of
 * the media element — two different questions; keep both.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BA ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT — mỗi dòng là một lượt sửa mã, chạy gate, đọc số, hoàn nguyên
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *   ① `AudioBed` đọc dải như CHƯA HỀ DỜI (`mocNhac({ …track, startTime: 0 }, now)` trong vòng
 *      rAF) — đúng nguyên văn triệu chứng Boss tả              ⇒ 3 đỏ (§2c-1 · §2c · §3a)
 *   ② `MusicClip.handleMove` nuốt cú kéo (`patch({ startTime: initialStart })`)
 *                                                              ⇒ 5 đỏ (§1 · §2b · §2c-1 · §2c · §3a)
 *   ③ CÚ DỜI ĐẨY LUÔN ĐIỂM VÀO FILE — gán chéo cổ điển
 *      (`patch({ startTime, sourceOffsetSec: sourceOffsetSec + (startTime − initialStart) })`):
 *      khối ĐI ĐÚNG trên lane, mà tiếng đứng nguyên theo hình  ⇒ 2 đỏ (§1 · §2a)
 *
 * ⚠️ VÀ ĐÂY LÀ CON SỐ ĐÁNG GIÁ NHẤT CỦA CẢ FILE. Trên ĐÚNG bản phá ③ — bản cho ra chính xác câu
 * Boss nói — hai gate nặng nhất của vùng này đo XANH TRỌN VẸN, đo thật cùng buổi cùng máy:
 *
 *      check:cut:tachtieng   207 phép ·  0 ✗      (jsdom)
 *      check:cut:bed:app      47 phép ·  0 ✗      (WKWebView thật, asset:// thật, arm `nhe`)
 *                            ─────────────────
 *                            254 phép ·  0 ✗   ← trong khi app HỎNG đúng kiểu Boss tả
 *
 * 254 phép xanh không chứng minh được gì về câu hỏi của Boss, vì cả 254 phép đều đứng SAU chỗ
 * hỏng: gate `bed:app` gọi thẳng `updateMusicTrack` nên nó KHÔNG BAO GIỜ chạy tới dòng bị phá,
 * còn cột `mong` của nó thì đọc chính hai ô `startTime`/`sourceOffsetSec` vừa bị gán chéo — nên
 * thước và vật cùng lệch một kiểu và hai bên khớp nhau hoàn hảo. Đây là §L-10 ở dạng thuần nhất:
 * gate xanh + bệnh còn nguyên = gate đang đo SAI CHỖ, không phải mã đúng.
 *
 * Cùng bản phá ③, gate này ĐỎ 2 phép, và câu §2a in ra đúng bằng lời Boss: «nghe 15,000 s ở chỗ
 * cũ nhưng 25,000 s ở chỗ mới (lệch 10,000 s ≈ quãng kéo)».
 *
 * Chạy: npx tsx scripts/cut/verify-keo-tieng.ts
 */

import { keoTha, moMoiTruong } from './dom-that';

import type { ProbeResult, ProbeStream } from '../../src/cut/core/types';
import type { MusicTrack, VideoSegment } from '../../src/cut/types';
import { clipConTiengGoc } from '../../src/cut/types';

const failures: string[] = [];
let passed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (ok) passed += 1;
  else failures.push(label);
};

const LUONG_TIENG: ProbeStream = {
  index: 1,
  codecType: 'audio',
  codecName: 'aac',
} as unknown as ProbeStream;

const probeCoTieng = (durationSec: number, sizeBytes: number): ProbeResult =>
  ({
    durationSec,
    startTimeSec: 0,
    sizeBytes,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [LUONG_TIENG],
    audio: LUONG_TIENG,
  }) as ProbeResult;

const clipMau = (over: Partial<VideoSegment> = {}): VideoSegment =>
  ({
    id: 'seg',
    startTime: 0,
    endTime: 10,
    timelineStart: 0,
    tag: 'C',
    isRetained: true,
    overlayIds: [],
    musicIds: [],
    ...over,
  }) as VideoSegment;

/**
 * SAI SỐ CHO PHÉP CỦA MỘT PHÉP ĐỔI PIXEL → GIÂY.
 *
 * `left` được ghi bằng `${startTime * pps}px` rồi đọc ngược ra, nên vòng đi-về chỉ mất phần thập
 * phân của chuỗi CSS. 0,02 s là sàn giao nhau `MIN_ADD_IN_WINDOW_SEC` của chính exporter — dưới
 * ngưỡng ấy hai bên coi như trùng nhau, nên lấy nó làm trần cho phép so hình học này là dùng
 * đúng con số app đã dùng, không đẻ thêm một ngưỡng thẩm mỹ mới.
 */
const HINH_HOC_SEC = 0.02;

/**
 * SAI SỐ CHO PHÉP KHI SO **QUÃNG DỜI** CỦA THẺ `<audio>` VỚI QUÃNG DỜI CỦA CÁI KHỐI.
 *
 * Phép §2a đo cùng MỘT ĐIỂM của dải ở hai chỗ đậu khác nhau, nên `lead` (lượng ngắm trước, tối
 * đa `AUDIO_START_LEAD_MAX_SEC` = 0,5 s) TRIỆT TIÊU — đó là cả lý do phép ấy so hai lần đo với
 * nhau chứ không so với một số tuyệt đối. Còn lại là một cú `set currentTime` và một nhịp rAF:
 * đo được trên máy này 0,000 s ở cả ba lượt chạy HEAD. 0,05 s là trần rộng, mà vẫn ĐỎ ngay khi
 * cú dời không tới được tai: đối chứng ③ đo ra 10,000 s, tức gấp hai trăm lần trần.
 */
const HIEU_SEC = 0.05;

/** Nhường vòng lặp cho React + rAF + đám timer của `AUDIO_EDIT_SETTLE_MS`. */
type Ngu = (ms: number) => Promise<void>;

async function main() {
  console.log('\n═══ KÉO DẢI TIẾNG ĐÃ TÁCH — TAI ĐI THEO MẮT\n');

  const { win } = moMoiTruong();

  /* jsdom không chạy layout. Ba cái ép dưới đây là ĐIỀU KIỆN để `<Timeline>` tính được
     `pixelsPerSecond` (nó chia bề rộng khung cuộn) — không có chúng thì pps = 0 và cú kéo chia
     cho 0. Chúng KHÔNG mô phỏng CSS `zoom`: `uiZoomOf` = rect/offsetWidth = 1 ở đây, và khối
     chú thích đầu file đã khai rõ đó là chỗ gate này mù. */
  const RECT = { x: 0, y: 0, width: 1200, height: 400, top: 0, left: 0, right: 1200, bottom: 400 };
  win.Element.prototype.getBoundingClientRect = function () {
    return { ...RECT, toJSON: () => RECT };
  };
  for (const ten of ['clientWidth', 'offsetWidth'] as const) {
    Object.defineProperty(win.HTMLElement.prototype, ten, { configurable: true, get: () => 1200 });
  }
  Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 400,
  });
  win.Element.prototype.scrollTo = function () {};
  win.Element.prototype.scrollBy = function () {};

  /* THẺ MEDIA CÓ ĐỒNG HỒ CHẠY THẬT. jsdom cho `currentTime` là một ô nhớ trơ; một bản «nắn» chỉ
     ghi đúng một lần rồi thôi vẫn xanh dưới ô nhớ ấy. Cùng khuôn `verify-tach-tieng §10`. */
  (globalThis as never as { HTMLMediaElement: unknown }).HTMLMediaElement = win.HTMLMediaElement;
  const proto = win.HTMLMediaElement.prototype;
  type So = { ct: number; paused: boolean; vol: number; muted: boolean; t0: number };
  const so = new WeakMap<object, So>();
  const S = (el: object): So => {
    let v = so.get(el);
    if (!v) {
      v = { ct: 0, paused: true, vol: 1, muted: false, t0: 0 };
      so.set(el, v);
    }
    return v;
  };
  Object.defineProperty(proto, 'currentTime', {
    configurable: true,
    get(this: object) {
      const v = S(this);
      return v.paused ? v.ct : v.ct + (performance.now() - v.t0) / 1000;
    },
    set(this: object, x: number) {
      const v = S(this);
      v.ct = x;
      v.t0 = performance.now();
    },
  });
  Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).paused; } });
  Object.defineProperty(proto, 'volume', {
    configurable: true,
    get(this: object) { return S(this).vol; },
    set(this: object, x: number) { S(this).vol = x; },
  });
  Object.defineProperty(proto, 'muted', {
    configurable: true,
    get(this: object) { return S(this).muted; },
    set(this: object, x: boolean) { S(this).muted = x; },
  });
  proto.play = function (this: object) {
    const v = S(this);
    if (v.paused) { v.paused = false; v.t0 = performance.now(); }
    return Promise.resolve();
  };
  proto.pause = function (this: object) {
    const v = S(this);
    if (!v.paused) { v.ct += (performance.now() - v.t0) / 1000; v.paused = true; }
  };
  proto.load = function () {};

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

  /* ── DÀN CẢNH ĐÚNG DỰ ÁN CỦA BOSS, KHÔNG RÚT GỌN ────────────────────────────────────────────
     · nguồn 600 s, hai clip cắt từ HAI ĐOẠN KHÁC NHAU của file — nên `startTime` (trong file) và
       `timelineStart` (trên thước) KHÔNG bằng nhau. Đây là điều kiện để phép gán chéo hai ô ấy
       lộ ra: kịch bản nào đặt clip [0,10) tại thước 0 thì hai ô cùng bằng 0 và mọi phép so đều
       đúng bằng may.
     · MỘT BED NHẠC THẬT đứng TRƯỚC trong mảng — xem «MÙ THỨ TƯ» ở đầu file. */
  const NG = { path: '/tmp/nguon-keo.mp4', name: 'nguon-keo.mp4', sizeBytes: 30_000_000 };
  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef(NG);
  st.setProbe(probeCoTieng(600, 30_000_000));
  st.setVideoSource('blob:http://localhost/keo', NG.name, 600);
  const NHAC: MusicTrack = {
    id: 'nhac-nen',
    title: 'bai.mp3',
    audioUrl: 'blob:http://localhost/nhac',
    sourcePath: '/tmp/bai.mp3',
    startTime: 0,
    duration: 60,
    sourceOffsetSec: 0,
    sourceDurationSec: 180,
    volume: 0.8,
    isMuted: false,
    fadeInSec: 0,
    fadeOutSec: 0,
  } as MusicTrack;
  useStore.setState({
    segments: [
      clipMau({ id: 'c1', startTime: 10, endTime: 20, timelineStart: 0, tag: 'C1' }),
      clipMau({ id: 'c2', startTime: 30, endTime: 40, timelineStart: 10, tag: 'C2' }),
    ] as never,
    musicTracks: [NHAC] as never,
    currentTime: 0,
  });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    /* ═══ MOUNT UNDER `StrictMode` (§C-45 of `docs/BAY-CHUNG.md`) ═════════════════════
       `main.tsx` wraps `<App>` in `React.StrictMode`, so in the REAL app every ref goes through
       mount → UNMOUNT → mount again. A bench mounted in a `Fragment` never runs the unmount, and
       the unmount is where it breaks: `refCuaTrack` sets `cu.muted = true` on detach and nothing in
       `VideoPlayer` sets it back to `false`. In the real app a freshly split audio strip stays MUTED
       FOREVER («tách tiếng ra, không nghe»), while both this bench and `check:cut:bed:app` stay
       GREEN if they mount bare. When a trap is recorded, every other bench with the same pattern
       must be checked too. */
    root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(VideoPlayer),
        React.createElement(Timeline),
      ),
    );
  });

  const ngu: Ngu = async (ms) => {
    await act(async () => {
      await new Promise((r) => win.setTimeout(r, ms));
    });
  };

  await act(async () => {
    useStore.getState().tachAmThanh('c1');
  });
  const bedId = useStore.getState().musicTracks.find((m) => m.id !== NHAC.id)?.id ?? '';
  const dai = () => useStore.getState().musicTracks.find((m) => m.id === bedId)!;
  const khoi = () => host.querySelector(`[data-music-id="${bedId}"]`) as HTMLElement | null;
  const theTieng = () =>
    host.querySelector(`audio[src="${dai().audioUrl}"]`) as unknown as {
      currentTime: number;
      paused: boolean;
      volume: number;
      muted: boolean;
    } | null;
  const theHinh = () =>
    host.querySelector('video[data-video-role="active"]') as unknown as {
      currentTime: number;
      play: () => void;
      muted: boolean;
      volume: number;
    };

  console.log('─── §0 · dàn cảnh');
  check('tách được tiếng của C1, và nó KHÔNG phải musicTracks[0]', Boolean(bedId) && useStore.getState().musicTracks[0]?.id === NHAC.id,
    `bedId=${bedId} · [0]=${useStore.getState().musicTracks[0]?.id}`);
  check('dải tiếng có khối trên lane Audio', Boolean(khoi()), 'không thấy [data-music-id]');
  check('có thẻ <audio> riêng cho dải tiếng trên khung xem trước', Boolean(theTieng()));
  /* PHÉP MỚI 09/09 — câu hỏi rẻ nhất bắt được bệnh đắt nhất. Một thẻ media `muted` thì mọi con
     số khác vẫn đẹp: `volume` đúng, `paused` false, `readyState` 4, không `error`, `play()` không
     ném. Nó là chỗ mù hoàn hảo, và nó chỉ lộ ra sau một lượt GỠ REF — tức chỉ dưới StrictMode. */
  check(
    'thẻ <audio> của dải KHÔNG bị đặt muted sau lượt gắn→gỡ→gắn của StrictMode (§C-51 of docs/BAY-CHUNG.md)',
    theTieng()?.muted === false,
    `muted=${theTieng()?.muted}`,
  );
  if (!bedId || !khoi() || !theTieng()) {
    console.log('\n✗ dàn cảnh hỏng — dừng, mọi số sau sẽ vô nghĩa');
    process.exit(1);
  }

  /* ── THANG PX/GIÂY CỦA LANE, ĐO TỪ CHÍNH LANE ────────────────────────────────────────────────
     Không hỏi component, không hỏi store: đặt dải vào hai mốc đã biết rồi đọc `left` của khối.
     Đây là thứ biến gate này thành một cái thước ĐỘC LẬP — từ đây trở đi, «dải đang ở giây mấy»
     được đọc bằng PIXEL, không bằng `mocNhac`.

     KHÔNG đo bằng `width`: `widthPx = Math.max(40, duration × pps)` có SÀN 40 px, nên ở zoom
     thấp `width / duration` cho ra một con số gấp đôi sự thật. Đo được đúng một lần khi dựng
     gate này: pps thật 1,987 mà `width/duration` nói 4,000, và cú kéo «5 giây» thành 10 giây. */
  const leftCua = () => Number(String(khoi()!.style.left).replace('px', ''));
  await act(async () => { useStore.getState().updateMusicTrack(bedId, { startTime: 0 }); });
  const left0 = leftCua();
  await act(async () => { useStore.getState().updateMusicTrack(bedId, { startTime: 20 }); });
  const left20 = leftCua();
  const pps = (left20 - left0) / 20;
  await act(async () => { useStore.getState().updateMusicTrack(bedId, { startTime: 0 }); });
  /** Giây mà MẮT thấy đầu dải đang nằm — đọc từ pixel của khối, không từ store. */
  const giayTrenLane = (): number => leftCua() / pps;

  const ngheTai = async (t: number): Promise<number> => {
    await act(async () => {
      useStore.getState().setCurrentTime(t);
    });
    /* 400 ms: `AudioBed` đỗ sẵn bed sau `AUDIO_EDIT_SETTLE_MS` kể từ lần `set` cuối, rồi còn một
       nhịp rAF nữa. Đo lúc ĐANG DỪNG là chủ ý — cử chỉ của Boss là «kéo lúc dừng rồi bấm play»,
       nên chỗ bed đang đỗ CHÍNH LÀ trạng thái mà cú play của Boss thừa hưởng. */
    await ngu(400);
    return theTieng()!.currentTime;
  };

  console.log('\n─── §1 · CÚ KÉO THẬT (pointer thật, qua snap + clamp) ghi đúng con số');
  check(`thang lane đo được: ${pps.toFixed(3)} px/giây (dương và hữu hạn)`, Number.isFinite(pps) && pps > 0, `pps=${pps}`);
  const truocKeo = { ...dai() };
  const laneTruoc = giayTrenLane();
  /** Đầu đọc ở GIỮA dải khi dải còn ở chỗ CŨ, và giây trong file mà tai nghe được tại đó. */
  const mocGiuaDaiCu = truocKeo.startTime + truocKeo.duration / 2;
  const ctTruoc = await ngheTai(mocGiuaDaiCu);
  check('trước khi kéo, khối trên lane trùng với store (mắt và máy nói cùng một chỗ)',
    Math.abs(laneTruoc - truocKeo.startTime) <= HINH_HOC_SEC,
    `lane=${laneTruoc.toFixed(3)}s store=${truocKeo.startTime}s`);

  /**
   * Quãng kéo, tính bằng GIÂY của thước — ĐÚNG BẰNG ĐỘ DÀI DẢI, và con số ấy là một điều kiện
   * chứ không phải một lựa chọn thẩm mỹ.
   *
   * Bản đầu của gate này kéo 5 s trên một dải dài 10 s. Cửa sổ cũ [0,10) và cửa sổ mới [5,15)
   * khi ấy CHỒNG NHAU ở [5,10), nên §3 («chỗ cũ phải im») đặt đầu đọc vào giữa cửa sổ cũ là đặt
   * vào chỗ dải MỚI cũng đang phủ — và nó đỏ, đúng ra phải đỏ, vì câu hỏi vô nghĩa. Đo được
   * ngay lượt chạy đầu: `paused=false volume=1` tại giây 5.
   *
   * Kéo đúng một thân dải làm hai cửa sổ RỜI HẲN: cũ [0,10) trên clip C1 (đã câm), mới [10,20)
   * trên clip C2. Từ đó «chỗ cũ có im không» mới là một câu trả lời được — và nó cũng đúng hơn
   * lời Boss: «di chuyển sang VỊ TRÍ KHÁC», không phải nhích một chút.
   */
  const DOI_SEC = 10;
  await act(async () => {
    keoTha(win, khoi()!, 200, 200 + DOI_SEC * pps, 15, 300);
  });
  const sauKeo = { ...dai() };
  const laneSau = giayTrenLane();
  check(`cú kéo ${DOI_SEC} s ghi ĐÚNG ${DOI_SEC} s vào store (không bị hít mép, không bị kẹp)`,
    Math.abs(sauKeo.startTime - truocKeo.startTime - DOI_SEC) <= HINH_HOC_SEC,
    `dời ${(sauKeo.startTime - truocKeo.startTime).toFixed(3)}s`);
  check('khối trên lane ĐI THEO cú kéo (mắt thấy đúng chỗ store ghi)',
    Math.abs(laneSau - sauKeo.startTime) <= HINH_HOC_SEC,
    `lane=${laneSau.toFixed(3)}s store=${sauKeo.startTime.toFixed(3)}s`);
  /* DỜI KHÁC TỈA. Cặp `startTime`/`sourceOffsetSec` là chỗ dễ gán chéo nhất của Fast Cut
     (`tachAmThanh` tự viết ra lời cảnh báo ấy), và gán chéo ở đây cho ra ĐÚNG triệu chứng Boss
     tả: khối đi, tiếng đứng. Phép này đóng đinh cả hai ô còn lại. */
  check('cú DỜI không đụng ĐIỂM VÀO TRONG FILE (`sourceOffsetSec`) — dời khác tỉa',
    (sauKeo.sourceOffsetSec ?? 0) === (truocKeo.sourceOffsetSec ?? 0),
    `${truocKeo.sourceOffsetSec} → ${sauKeo.sourceOffsetSec}`);
  check('cú DỜI không đụng ĐỘ DÀI TRÊN THƯỚC (`duration`)',
    sauKeo.duration === truocKeo.duration, `${truocKeo.duration} → ${sauKeo.duration}`);
  /* ĐỐI CHỨNG ÂM: bed NHẠC không được nhúc nhích. Nếu nó đi theo, thì thứ vừa đo không phải «cú
     kéo trúng dải này» mà là một phép dời cả lane. */
  check('đối chứng — bed NHẠC đứng yên (cú kéo chỉ trúng dải đang cầm)',
    useStore.getState().musicTracks.find((m) => m.id === NHAC.id)?.startTime === NHAC.startTime);

  console.log('\n─── §2 · TAI ĐI THEO MẮT — thẻ <audio> đọc đúng chỗ MẮT thấy khối đang nằm');

  /* ═══ §2a · CÙNG MỘT ĐIỂM CỦA DẢI PHẢI PHÁT CÙNG MỘT TIẾNG, DÙ DẢI ĐỨNG Ở ĐÂU ═══════════════
   *
   * ĐÂY LÀ PHÉP MẠNH NHẤT CỦA CẢ FILE, vì nó không mượn một hằng số nào của app và không mượn
   * `mocNhac`. Đầu đọc trước ở giữa dải khi dải còn ở chỗ CŨ; sau cú kéo, đầu đọc dời đi ĐÚNG
   * quãng dải vừa dời, tức lại rơi vào giữa dải. Cùng một điểm của dải ⇒ phải là cùng một giây
   * trong file. `lead` (tối đa 0,5 s) triệt tiêu vì hai lần đo là cùng một thẻ, cùng trạng thái.
   *
   * VÌ SAO KHÔNG ĐO Ở CÙNG MỘT GIÂY THƯỚC (bản đầu của phép này, đã ĐỎ và đã bỏ): hai cửa sổ
   * cũ/mới RỜI HẲN nhau (xem `DOI_SEC`), nên một đầu đọc chung nằm ngoài ít nhất một trong hai
   * cửa sổ — mà ngoài cửa sổ thì `AudioBed` bỏ qua dải và `currentTime` đứng nguyên. Đo được:
   * hiệu 0,000 s trong khi dải đã dời 10 s — một phép ĐỎ vì câu hỏi sai, không vì mã sai.
   *
   * CÁI NÓ BẮT ĐƯỢC, viết thẳng ra: nếu vòng phát đọc dải như CHƯA HỀ DỜI thì tại đầu đọc mới
   * nó trả `ct_cũ + ${'`DOI_SEC`'}`, tức lệch đúng cả quãng kéo. Đó chính là câu Boss nói. */
  const mocGiuaDaiMoi = mocGiuaDaiCu + DOI_SEC;
  const ctSau = await ngheTai(mocGiuaDaiMoi);
  const lech = ctSau - ctTruoc;
  check(`§2a GIỮA DẢI vẫn là GIỮA DẢI sau khi dời ${DOI_SEC} s — cùng một điểm, cùng một giây trong file`,
    Math.abs(lech) <= HIEU_SEC,
    `nghe ${ctTruoc.toFixed(3)}s ở chỗ cũ nhưng ${ctSau.toFixed(3)}s ở chỗ mới (lệch ${lech.toFixed(3)}s`
    + ` ≈ quãng kéo ${DOI_SEC}s) — TIẾNG KHÔNG ĐI THEO DẢI, đúng lời Boss`);

  /* §2b — PHÉP TUYỆT ĐỐI, thước lấy từ PIXEL. `lead` được TRỪ ĐI bằng con số THẬT đọc qua cửa
     `__skyDoBed` (cùng cách `chay-do-bed.mjs` sửa phép «bed đỗ sẵn» hôm 08/09), không bằng một
     hằng đoán — trừ một hằng đoán là đỏ oan khi bộ học đi tới. */
  type MauBed = { trackId: string; lead: number; now: number; ct: number };
  let leadCuaBed = 0;
  (globalThis as { __skyDoBed?: (m: MauBed) => void }).__skyDoBed = (m) => {
    if (m.trackId === bedId) leadCuaBed = m.lead;
  };
  const mocLech = mocGiuaDaiMoi + 1;
  const ctLech = await ngheTai(mocLech);
  const laneGiay = giayTrenLane();
  const mongTuPixel = (dai().sourceOffsetSec ?? 0) + (mocLech - laneGiay);
  const thuc = ctLech - leadCuaBed;
  check('§2b thẻ <audio> đỗ đúng chỗ mà PIXEL trên lane chỉ tới (đã trừ `lead` đọc thật)',
    Math.abs(thuc - mongTuPixel) <= 0.25,
    `<audio> ở ${thuc.toFixed(3)}s · pixel đòi ${mongTuPixel.toFixed(3)}s · lead ${leadCuaBed.toFixed(3)}s`);

  /* ═══ §2c · CÙNG CÂU HỎI, NHƯNG LÚC ĐANG PHÁT ══════════════════════════════════════════════
   *
   * BẮT BUỘC PHẢI CÓ, và tôi biết chắc vì ĐỐI CHỨNG ĐỎ ĐẦU TIÊN CỦA CHÍNH GATE NÀY ĐÃ TRƯỢT nó.
   * Phá vòng rAF của `AudioBed` (`mocNhac({ …track, startTime: 0 })` — bed đọc như chưa hề dời)
   * thì §2a và §2b VẪN XANH: cả hai đo lúc transport ĐANG DỪNG, mà lúc dừng thì bed do một
   * effect KHÁC đỗ (`AUDIO_EDIT_SETTLE_MS`), và effect ấy còn nguyên. Chỉ §3a đỏ.
   *
   * Đó đúng là bệnh của cả họ gate này: `AudioBed` có HAI đường đặt vị trí cho thẻ `<audio>` —
   * effect «đỗ sẵn khi DỪNG» và vòng rAF khi CHẠY — và một phép chỉ chạm một đường thì bản sửa
   * ở đường kia không có ai canh. Boss bấm PLAY, nên đường rAF mới là đường Boss nghe.
   *
   * Thước vẫn là PIXEL: mong đợi dựng từ `left` của khối trên lane, không từ `mocNhac`. Con số
   * `now` và `ct` lấy CÙNG MỘT KHUNG qua cửa `__skyDoBed`, nên không có sai số «đọc lệch nhịp».
   * Trần 0,6 s là đúng `LECH_TOI_DA` của `check:cut:bed:app` (đo trong WKWebView thật: lệch
   * trung vị 0,05–0,26 s tuỳ pha), chọn lại ở đây để hai gate không cãi nhau về cùng một đại
   * lượng; một cú kéo bị bỏ qua lệch cả quãng kéo (10 s), tức gấp mười sáu lần trần. */
  const mauPhat: Array<{ now: number; ct: number }> = [];
  (globalThis as { __skyDoBed?: (m: MauBed & { now: number; ct: number }) => void }).__skyDoBed = (m) => {
    if (m.trackId === bedId) mauPhat.push({ now: m.now, ct: m.ct });
  };
  const mocPhat = mocGiuaDaiMoi;
  await act(async () => {
    // C2 nằm ở thước [10,20) và đọc file từ giây 30 — đặt đồng hồ element cho khớp mốc thước.
    theHinh().currentTime = 30 + (mocPhat - 10);
    useStore.getState().setCurrentTime(mocPhat);
    useStore.getState().setIsPlaying(true);
  });
  theHinh().play();
  await ngu(600);
  /* PHÉP NHỊ PHÂN TRƯỚC, PHÉP SỐ HỌC SAU — và thứ tự ấy có lý do đo được. Đối chứng đỏ số 1 làm
     phép số học ở dưới đỏ với biên rất mỏng (0,647 s so với trần 0,6 s), vì khi dải bị đọc theo
     canh CŨ thì đầu đọc nằm NGOÀI cửa sổ nghe, thẻ `<audio>` bị `pause()` và `currentTime` ĐỨNG
     — nên cái sai lộ ra dưới dạng «một con số không nhích» chứ không dưới dạng «một con số lệch
     lớn». Phép nhị phân này hỏi thẳng đúng cái ấy, và nó KHÔNG có biên: ở giữa dải mà thẻ đang
     dừng thì Boss không nghe thấy gì, chấm hết. */
  const khiPhat = theTieng()!;
  // Phép nhị phân phải đọc trạng thái TRƯỚC khi transport dừng lại — dời `setIsPlaying(false)`
  // xuống dưới nó là điều kiện của chính phép này (dừng rồi thì thẻ nào cũng `paused`).
  check('§2c-1 ĐANG PHÁT ở GIỮA dải (chỗ MỚI): thẻ <audio> thật sự CHẠY và nghe được',
    khiPhat.paused === false && khiPhat.muted === false && khiPhat.volume > 0,
    `paused=${khiPhat.paused} muted=${khiPhat.muted} volume=${khiPhat.volume}`
    + ' — đầu đọc đang ở giữa dải mà dải câm: bed đang đọc theo canh CŨ');
  await act(async () => {
    useStore.getState().setIsPlaying(false);
  });
  const laneKhiPhat = giayTrenLane();
  const offKhiPhat = dai().sourceOffsetSec ?? 0;
  const lechPhat = mauPhat
    .map((m) => m.ct - (offKhiPhat + (m.now - laneKhiPhat)))
    .sort((a, b) => a - b);
  const tv = lechPhat.length ? lechPhat[Math.floor(lechPhat.length / 2)] : Number.NaN;
  check(`§2c ĐANG PHÁT: thẻ <audio> chạy đúng chỗ PIXEL chỉ tới (|lệch| trung vị ${Math.abs(tv).toFixed(3)}s ≤ 0,6s)`,
    mauPhat.length > 5 && Math.abs(tv) <= 0.6,
    mauPhat.length <= 5
      ? `chỉ ${mauPhat.length} mẫu rAF — vòng phát không chạy, phép này không đo được gì`
      : `lệch trung vị ${tv.toFixed(3)}s qua ${mauPhat.length} mẫu — bed phát theo canh CŨ`);
  (globalThis as { __skyDoBed?: unknown }).__skyDoBed = undefined;

  console.log('\n─── §3 · CHỖ CŨ PHẢI IM — câu Boss nói ra thành lời, chưa gate nào hỏi');
  /* Đầu đọc đặt vào GIỮA cửa sổ CŨ của dải, và lần này TRANSPORT CHẠY: «bấm play thì tiếng vẫn
     phát ở đúng vị trí gốc» là một lời khai về lúc ĐANG PHÁT, nên nó phải được hỏi lúc đang phát.
     Cửa sổ cũ [0,10) nằm trọn trong clip C1, và C1 đã bị `tachAmThanh` làm câm — nên ở đây KHÔNG
     ĐƯỢC có một nguồn tiếng nào: cả `<audio>` của dải lẫn `<video>` của clip. */
  const giuaCuaSoCu = truocKeo.startTime + truocKeo.duration / 2;
  await act(async () => {
    theHinh().currentTime = 10 + giuaCuaSoCu; // giây TRONG FILE của C1 tại mốc ấy
    useStore.getState().setCurrentTime(giuaCuaSoCu);
    useStore.getState().setIsPlaying(true);
  });
  theHinh().play();
  await ngu(500);
  const tieng = theTieng()!;
  check('§3a ở CỬA SỔ CŨ, thẻ <audio> của dải KHÔNG kêu (đã dừng, hoặc âm lượng 0)',
    tieng.paused === true || tieng.muted === true || tieng.volume === 0,
    `paused=${tieng.paused} muted=${tieng.muted} volume=${tieng.volume}`);
  check('§3b ở CỬA SỔ CŨ, <video> của clip vẫn CÂM (tách là LẤY ĐI, không phải sao chép)',
    theHinh().muted === true && theHinh().volume === 0,
    `muted=${theHinh().muted} volume=${theHinh().volume}`);
  /* Ask the FACT, not the FLAG (§C-48 of `docs/BAY-FAST-CUT.md`). Checking `?.isMuted === true`
     stays GREEN while the bug is present: three buttons can flip `isMuted`, and flipping one brings
     the original audio back at the video's position. `tachAmThanh` does not touch `isMuted`; it
     writes `tiengTachSang`, which no button can flip. The two checks below are STRONGER: one asserts
     the structural mark survives the drag, the other asserts the outcome holds EVEN WHEN the mute
     flag is off. */
  const c1Sau = useStore.getState().segments.find((s) => s.id === 'c1');
  check('§3c clip C1 giữ DẤU «tiếng đã dời» sau cả cú kéo (không phải một cái cờ)',
    Boolean(c1Sau?.tiengTachSang), `${c1Sau?.tiengTachSang}`);
  check('§3c-bis clip C1 vẫn KHÔNG có tiếng gốc kể cả khi cờ mute bị tắt',
    !clipConTiengGoc({ ...(c1Sau ?? {}), isMuted: false }));
  /* ĐỐI CHỨNG DƯƠNG — nếu mọi phép «phải im» ở trên xanh vì máy đo hỏng (thẻ nào cũng câm, thẻ
     nào cũng dừng) thì phép này cũng phải xanh, và nó KHÔNG thể xanh nếu máy đo chết: đưa đầu
     đọc sang clip C2 (chưa ai tách tiếng) thì `<video>` PHẢI kêu trở lại. Không có nó, cả §3 có
     thể là một cái đồng hồ đứng đúng hai lần một ngày. */
  await act(async () => {
    theHinh().currentTime = 30 + 5;
    useStore.getState().setCurrentTime(15);
  });
  await ngu(300);
  check('§3d đối chứng DƯƠNG — sang clip C2 (chưa tách) thì <video> kêu trở lại',
    theHinh().muted === false && theHinh().volume > 0,
    `muted=${theHinh().muted} volume=${theHinh().volume} — MÁY ĐO HỎNG: mọi thẻ đều câm, cả §3 vô giá trị`);

  /* ═══ §4 · KÉO **TRONG LÚC ĐANG PHÁT** — chỗ mù của chính file này, bịt lại 08/09 ════════════
   *
   * MỌI phép ở §1–§3 đều kéo lúc transport ĐANG DỪNG rồi mới `setIsPlaying(true)`. Vòng rAF của
   * `AudioBed` có deps `[hasTracks, isPlaying, videoRef]` và cleanup của nó gọi `runs.clear()` —
   * nên MỌI cú play xảy ra SAU cú kéo đều dựng lại map `runs` từ số 0, và mọi thứ vòng rAF nhớ
   * theo track lúc tạo `run` đều được nạp lại bằng giá trị SAU cú kéo. Hệ quả đo được: một lỗi
   * «vòng rAF đọc dải theo bản chụp CŨ giữ trong `run`» hoàn toàn TÀNG HÌNH với §1–§3.
   *
   * Đối chứng đỏ đã chạy thật cho đúng phép này — bản phá gieo vào `AudioBed`: `run` nhớ thêm
   * `canh = {startTime, sourceOffsetSec, duration}` lúc tạo, rồi vòng rAF gọi
   * `mocNhac({ …track, …run.canh }, now)`. Trên bản phá ấy, cùng buổi cùng máy:
   *
   *      check:cut:keotieng  §1–§3   18 phép · 0 ✗   ← MÙ TRỌN VẸN
   *      check:cut:tachtieng §10c              1 ✗   ← gate CŨ lại bắt được (nó dời dải lúc đang phát)
   *      §4 dưới đây                           ✗     ← 34/34 mẫu rAF đọc theo công thức CHẾT
   *                                                     (`off + now`), `nghe=false`, thẻ bị pause
   *                                                     ⇒ giữa dải MỚI mà Boss không nghe thấy gì
   *
   * Tức bản gốc của file này khoe «§2c canh đường rAF — đường Boss nghe» mà không canh được:
   * §2c bắt được lỗi tính SAI MỖI KHUNG, KHÔNG bắt được lỗi NHỚ SAI MỘT LẦN. §4 hỏi đúng câu ấy.
   *
   * Trần vẫn là 0,6 s của §2c — KHÔNG đẻ ngưỡng mới, không nới ngưỡng nào. */
  console.log('\n─── §4 · KÉO TRONG LÚC ĐANG PHÁT — §1–§3 đều kéo lúc dừng nên không ai hỏi câu này');
  await act(async () => {
    useStore.getState().setIsPlaying(false);
    useStore.getState().updateMusicTrack(bedId, { startTime: 0 });
  });
  await ngu(200);
  const mauPhat4: Array<{ now: number; ct: number }> = [];
  (globalThis as { __skyDoBed?: (m: MauBed) => void }).__skyDoBed = (m) => {
    if (m.trackId === bedId) mauPhat4.push({ now: m.now, ct: m.ct });
  };
  /* PLAY TRƯỚC — đây là cả điểm khác biệt: `run` của dải được vòng rAF dựng khi dải còn ở chỗ CŨ. */
  await act(async () => {
    theHinh().currentTime = 10 + mocGiuaDaiCu; // C1 · thước 5 s
    useStore.getState().setCurrentTime(mocGiuaDaiCu);
    useStore.getState().setIsPlaying(true);
  });
  theHinh().play();
  await ngu(400);
  const truocKeoPhat = mauPhat4.length;
  check('§4a `run` của dải ĐÃ được dựng TRƯỚC cú kéo (nếu không, cả §4 không hỏi được gì)',
    truocKeoPhat > 5, `chỉ ${truocKeoPhat} mẫu rAF trước cú kéo`);
  /* KÉO, VẪN ĐANG PHÁT — không dừng, không bấm lại play. */
  await act(async () => { keoTha(win, khoi()!, 200, 200 + DOI_SEC * pps, 15, 300); });
  const stPhat = dai().startTime;
  check(`§4b cú kéo LÚC ĐANG PHÁT vẫn ghi đúng ${DOI_SEC} s vào store`,
    Math.abs(stPhat - DOI_SEC) <= HINH_HOC_SEC, `startTime=${stPhat.toFixed(3)}s`);
  await act(async () => {
    theHinh().currentTime = 30 + mocGiuaDaiCu; // C2 · thước 15 s = giữa dải MỚI
    useStore.getState().setCurrentTime(mocGiuaDaiMoi);
  });
  /* NHƯỜNG ĐÚNG CÁI BUDGET APP TỰ ĐẶT, KHÔNG MỘT LI HƠN — và con số này là chỗ bản đầu của §4
     đã ĐỎ OAN, ghi lại kẻo người sau lặp lại. Một dải vừa bị kéo RA khỏi cửa sổ nghe rồi lại
     vào (giữa cú kéo và cú dời playhead luôn có mấy khung như thế) thì `AudioBed` `pause()` nó,
     và cú `play()` lại xếp hàng sau `PLAY_RETRY_MS` = 1000 ms. Đo trên HEAD sạch: khung đầu sau
     cú kéo `paused=true`, chạy lại trong khoảng 0,2–1,0 s tuỳ lượt. Chấm điểm trước mốc 1 s là
     bắt app phá chính cầu chì của nó. 1200 ms = cầu chì + một nhịp; sau đó mới lấy mẫu.
     ĐỐI CHỨNG ĐỎ cho thấy con số này KHÔNG làm phép mù: trên bản phá «`run` nhớ canh CŨ», dải
     đứng `paused=true`, `ct` đóng băng và `nghe=false` SUỐT CẢ 3 GIÂY theo dõi — 177/177 mẫu
     đọc theo công thức chết. Chờ lâu hơn không cứu được một bản phá thật. */
  await ngu(1200);
  mauPhat4.length = 0;
  await ngu(600);
  const tiengPhat = theTieng()!;
  const lanePhat = giayTrenLane();
  const offPhat = dai().sourceOffsetSec ?? 0;
  /* Phép NHỊ PHÂN trước — cái sai lộ ra dưới dạng «thẻ bị pause», không dưới dạng số lệch. */
  check('§4c sau cú kéo LÚC ĐANG PHÁT, ở GIỮA dải MỚI thẻ <audio> vẫn KÊU',
    tiengPhat.paused === false && tiengPhat.muted === false && tiengPhat.volume > 0,
    `paused=${tiengPhat.paused} muted=${tiengPhat.muted} volume=${tiengPhat.volume}`
    + ' — vòng rAF đang đọc dải theo bản chụp CŨ giữ trong `run`, Boss không nghe thấy gì');
  const lechP = mauPhat4
    .map((m) => m.ct - (offPhat + (m.now - lanePhat)))
    .sort((a, b) => a - b);
  const tvP = lechP.length ? lechP[Math.floor(lechP.length / 2)] : Number.NaN;
  check(`§4d ĐANG PHÁT sau cú kéo: thẻ <audio> đọc đúng chỗ PIXEL chỉ tới (|lệch| trung vị ${Math.abs(tvP).toFixed(3)}s ≤ 0,6s)`,
    mauPhat4.length > 5 && Math.abs(tvP) <= 0.6,
    mauPhat4.length <= 5
      ? `chỉ ${mauPhat4.length} mẫu rAF — vòng phát không chạy, phép này không đo được gì`
      : `lệch trung vị ${tvP.toFixed(3)}s qua ${mauPhat4.length} mẫu — bed phát theo canh CŨ`);
  /* ĐỐI CHỨNG DƯƠNG, BẮT BUỘC. Cùng chỗ đứng, cùng thẻ, cùng cái dải — chỉ khác MỘT điều: cú
     dừng-rồi-play dựng lại `runs`. Nếu §4c/§4d đỏ mà phép này XANH thì kết luận đóng đinh: cú
     kéo không tới được tai CHỪNG NÀO vòng rAF chưa được dựng lại. Nếu phép này cũng đỏ thì máy
     đo hỏng (cảnh dựng sai, thẻ chết) và cả §4 phải vứt, không được đọc thành «app hỏng». */
  await act(async () => { useStore.getState().setIsPlaying(false); });
  await ngu(200);
  mauPhat4.length = 0;
  await act(async () => {
    theHinh().currentTime = 30 + mocGiuaDaiCu;
    useStore.getState().setCurrentTime(mocGiuaDaiMoi);
    useStore.getState().setIsPlaying(true);
  });
  theHinh().play();
  await ngu(600);
  const tiengLai = theTieng()!;
  const lechL = mauPhat4
    .map((m) => m.ct - (offPhat + (m.now - giayTrenLane())))
    .sort((a, b) => a - b);
  const tvL = lechL.length ? lechL[Math.floor(lechL.length / 2)] : Number.NaN;
  check('§4e đối chứng DƯƠNG — dừng rồi PLAY LẠI ở đúng chỗ ấy thì nghe được và đúng chỗ',
    tiengLai.paused === false && tiengLai.volume > 0 && mauPhat4.length > 5 && Math.abs(tvL) <= 0.6,
    `paused=${tiengLai.paused} volume=${tiengLai.volume} lệch=${tvL.toFixed(3)}s qua ${mauPhat4.length} mẫu`
    + ' — MÁY ĐO HỎNG hoặc cảnh dựng sai: cả §4 vô giá trị, đừng đọc thành «app hỏng»');
  (globalThis as { __skyDoBed?: unknown }).__skyDoBed = undefined;

  /* ═══ §5 · NAM CHÂM HÍT DẢI VỀ ĐÚNG MÉP CLIP GỐC — nghi phạm ①, DỰNG LẠI ĐƯỢC 08/09 ═══════════
   *
   * §1–§4 đều kéo **10 giây**, tức xa hơn tầm hít rất nhiều, nên cả bốn mục MÙ TRỌN VẸN với con
   * bug này. Đo được ở đúng cảnh dưới đây (nguồn 600 s vừa khung 1200 px ⇒ 1,987 px/giây ⇒ tầm
   * hít `SNAP_THRESHOLD_PX` 8 px = **4,026 giây**), dải tiếng của C2 đậu đúng [10, 20] tức ĐÚNG
   * hai mép clip chủ:
   *
   *     kéo −7,9 … +7,9 px  → SNAP BẬT: 10,000 s mọi lượt · SNAP TẮT: 6,025 … 13,975 s
   *     kéo +9 px           → SNAP BẬT: 14,529 s = SNAP TẮT (ra ngoài tầm hít thì mới đi được)
   *
   * Một vùng chết ±8 px quanh chỗ cũ, HAI CHIỀU, điểm rơi là CHÍNH XÁC chỗ cũ. Người dựng nhích
   * dải, khối nảy về, bấm play, tiếng ở chỗ cũ — nguyên văn lời Boss. Cơ chế: `collectSnapEdges`
   * gạt món đang cầm theo `id`, nhưng clip chủ đóng góp MỘT CẶP SỐ Y HỆT (`tachAmThanh` đặt
   * `startTime = timelineStart` và `duration = endTime − startTime`), nên nam châm luôn tìm thấy
   * cái bóng của chính cái dải đang kéo.
   *
   * BỐN CÂU, VÀ HAI TRONG BỐN LÀ ĐỐI CHỨNG DƯƠNG — không có chúng thì cả mục này có thể xanh vì
   * máy đo chết (§5c) hoặc xanh vì đã TẮT MẤT NAM CHÂM (§5d), mà tắt nam châm là hỏng một tính
   * năng thật để chữa một con bug. */
  console.log('\n─── §5 · CÚ NHÍCH NGẮN HƠN TẦM HÍT — nam châm không được âm thầm huỷ cú dời');
  const TAM_HIT_SEC = 8 / pps;
  const NHICH_PX = 6; // trong tầm hít 8 px, ngoài ngưỡng cầm 3 px của `beginHistoryDrag`
  const NHICH_SEC = NHICH_PX / pps;
  console.log(`     tầm hít = 8 px / ${pps.toFixed(3)} pps = ${TAM_HIT_SEC.toFixed(3)} s · cú nhích ${NHICH_PX} px = ${NHICH_SEC.toFixed(3)} s`);

  /* Dàn cảnh riêng: dải tiếng của **C2**, đậu [10, 20]. Vì sao không dùng lại dải của C1: mép
     trái của nó là 0, mà 0 còn là mốc «đầu thước» và là mép của bed NHẠC — ba nguồn cùng một
     con số thì không kết luận được mốc nào đã hít. Dải của C2 chỉ trùng mép clip chủ. */
  await act(async () => {
    useStore.getState().setIsPlaying(false);
    useStore.getState().updateMusicTrack(bedId, { startTime: 200 }); // dời dải C1 đi cho khuất
    useStore.getState().setCurrentTime(400); // đầu đọc ĐI XA: playhead cũng là một mốc nam châm
    useStore.getState().tachAmThanh('c2');
  });
  const bed2 = useStore.getState().musicTracks.find((m) => m.id !== NHAC.id && m.id !== bedId);
  const dai2 = () => useStore.getState().musicTracks.find((m) => m.id === bed2!.id)!;
  const khoi2 = () => host.querySelector(`[data-music-id="${bed2!.id}"]`) as HTMLElement | null;
  const the2 = () =>
    host.querySelector(`audio[src="${dai2().audioUrl}"]`) as unknown as { currentTime: number } | null;
  check('§5-0 dàn cảnh: dải tiếng của C2 đậu ĐÚNG hai mép clip chủ [10, 20]',
    Boolean(bed2) && dai2().startTime === 10 && dai2().duration === 10 && Boolean(khoi2()),
    `bed2=${bed2?.id} start=${bed2?.startTime} dur=${bed2?.duration}`);
  if (!bed2 || !khoi2()) {
    console.log('\n✗ dàn cảnh §5 hỏng — dừng');
    process.exit(1);
  }

  /** Kéo dải C2 từ mốc 10 s đi `px` pixel, với SNAP bật/tắt theo yêu cầu. Trả về `startTime`. */
  const nhichBed2 = async (px: number, snap: boolean): Promise<number> => {
    await act(async () => {
      useStore.setState({ autoSnapping: snap } as never);
      useStore.getState().updateMusicTrack(bed2.id, { startTime: 10 });
    });
    await ngu(30);
    await act(async () => {
      keoTha(win, khoi2()!, 300, 300 + px, 15, 300);
    });
    return dai2().startTime;
  };

  /* §5c TRƯỚC §5a có chủ ý: nếu cái máy kéo này không đẩy nổi 6 px thì §5a xanh/đỏ đều vô nghĩa. */
  const nhichKhiTat = await nhichBed2(NHICH_PX, false);
  check(`§5c ĐỐI CHỨNG DƯƠNG — đúng cú kéo ${NHICH_PX} px ấy với SNAP TẮT thì tới nơi (${NHICH_SEC.toFixed(3)} s)`,
    Math.abs(nhichKhiTat - 10 - NHICH_SEC) <= HINH_HOC_SEC,
    `SNAP tắt mà vẫn ra ${nhichKhiTat.toFixed(3)} s — MÁY KÉO HỎNG, cả §5 vô giá trị`);

  const nhichKhiBat = await nhichBed2(NHICH_PX, true);
  check(`§5a cú nhích ${NHICH_PX} px (${NHICH_SEC.toFixed(3)} s < tầm hít ${TAM_HIT_SEC.toFixed(3)} s) KHÔNG bị trả về mép clip gốc`,
    Math.abs(nhichKhiBat - 10 - NHICH_SEC) <= HINH_HOC_SEC,
    `dải về ${nhichKhiBat.toFixed(3)} s (mép clip chủ là 10,000) — nam châm hít vào CÁI BÓNG của`
    + ' chính nó do clip chủ đóng góp, cú dời của người dựng bị huỷ trong im lặng');
  const khoiNhich = Number(String(khoi2()!.style.left).replace('px', '')) / pps;
  check('§5b khối trên lane đi theo cú nhích (mắt thấy đúng chỗ store ghi)',
    Math.abs(khoiNhich - nhichKhiBat) <= HINH_HOC_SEC,
    `lane=${khoiNhich.toFixed(3)}s store=${nhichKhiBat.toFixed(3)}s`);

  /* CHIỀU NGƯỢC LẠI cũng phải đi được — vùng chết đo được là HAI chiều. */
  const nhichLui = await nhichBed2(-NHICH_PX, true);
  check(`§5a-2 cú nhích LÙI ${NHICH_PX} px cũng không bị trả về mép clip gốc`,
    Math.abs(nhichLui - 10 + NHICH_SEC) <= HINH_HOC_SEC,
    `dải về ${nhichLui.toFixed(3)} s thay vì ${(10 - NHICH_SEC).toFixed(3)} s`);

  /* ═══ §5d · NAM CHÂM PHẢI CÒN SỐNG ═════════════════════════════════════════════════════════
   * Đây là đối chứng chống chính bản vá: cách rẻ nhất để làm §5a xanh là tắt nam châm cho lane
   * Audio, và tắt nam châm là **lấy mất một tính năng thật** để chữa một con bug. Kéo dải tới
   * cách mép ĐUÔI bed NHẠC (60 s — một món KHÁC, không phải cái bóng của mình) đúng 3 px, tức
   * trong tầm hít: nó PHẢI dính vào 60,000 chằn chặn. */
  const MEP_HANG_XOM = NHAC.startTime + NHAC.duration; // 60 s — đuôi bed nhạc
  const denGanMep = (MEP_HANG_XOM - 3 / pps - 10) * pps;
  const hitHangXom = await nhichBed2(denGanMep, true);
  check(`§5d ĐỐI CHỨNG — nam châm VẪN HÍT vào hàng xóm thật (đuôi bed nhạc ${MEP_HANG_XOM} s)`,
    Math.abs(hitHangXom - MEP_HANG_XOM) <= HINH_HOC_SEC,
    `kéo tới cách mép 3 px mà dừng ở ${hitHangXom.toFixed(3)} s — BẢN VÁ ĐÃ TẮT NAM CHÂM, đó là`
    + ' lấy mất tính năng chứ không phải chữa lỗi');

  /* ═══ §5e · CÚ KÉO SAU VẪN CĂN LẠI ĐƯỢC VÀO MÉP CLIP CHỦ ═══════════════════════════════════
   * Câu hỏi Boss đặt ra nguyên văn: «dải tiếng đã tách có nên hít vào mép clip GỐC của nó
   * không». CÓ — chỉ là không phải trong chính cú kéo đang mang nó đi. Dải đang đậu ở 60 s (một
   * cú kéo MỚI, mốc 10 s nay là mép của hàng xóm chứ không còn là cái bóng của mình): kéo về
   * cách mép clip C2 đúng 3 px thì phải dính vào 10,000. */
  await act(async () => {
    useStore.setState({ autoSnapping: true } as never);
    useStore.getState().updateMusicTrack(bed2.id, { startTime: MEP_HANG_XOM });
  });
  await ngu(30);
  await act(async () => {
    keoTha(win, khoi2()!, 300, 300 + (10 + 3 / pps - MEP_HANG_XOM) * pps, 15, 300);
  });
  check('§5e cú kéo SAU vẫn căn lại được vào mép clip chủ (10,000 s) — nam châm không mất chức năng',
    Math.abs(dai2().startTime - 10) <= HINH_HOC_SEC,
    `về ${dai2().startTime.toFixed(3)} s thay vì 10,000 — mốc của clip chủ bị rút vĩnh viễn, sai:`
    + ' nó chỉ được vắng mặt trong đúng cú kéo XUẤT PHÁT từ đó');

  /* ═══ §5f · TAI ĐI THEO MẮT SAU MỘT CÚ NHÍCH NGẮN ══════════════════════════════════════════
   * Cùng phép mạnh nhất của §2a, nhưng ở quãng dời NGẮN: cửa sổ cũ và mới CHỒNG nhau nên không
   * hỏi được «chỗ cũ có im không» (bài học đã ghi ở `DOI_SEC`), mà hỏi «cùng một điểm của dải có
   * còn là cùng một giây trong file không».
   *
   * QUÃNG DỜI ĐO ĐƯỢC Ở ĐÂY THƯỜNG **KHÔNG** BẰNG 6 px, VÀ ĐÓ LÀ ĐÚNG — đừng «sửa» cho tròn số.
   * Phép nghe đặt đầu đọc ở 15 s, mà đầu đọc LÀ MỘT MỐC NAM CHÂM THẬT (`collectSnapEdges` đẩy
   * `currentTime` vào bộ mốc từ đầu). Đầu dải rơi ở 13,019 s, cách đầu đọc 1,98 s < tầm hít
   * 4,026 s ⇒ nó hít vào 15,000 và quãng dời thành 5,000 s. Đó là nam châm làm ĐÚNG việc của nó:
   * hút vào một mốc của NGƯỜI KHÁC, không phải cái bóng của chính mình. Nên phép này chấm theo
   * `doiThuc` (quãng dời THẬT đọc lại từ store) chứ không theo `NHICH_SEC` — chấm theo con số
   * mong muốn sẽ biến một hành vi đúng thành một vạch đỏ. */
  await act(async () => {
    useStore.getState().updateMusicTrack(bed2.id, { startTime: 10 });
  });
  await ngu(50);
  const ngheTai2 = async (t: number): Promise<number> => {
    await act(async () => {
      useStore.getState().setCurrentTime(t);
    });
    await ngu(400);
    return the2()!.currentTime;
  };
  const ctNhichTruoc = await ngheTai2(15); // giữa dải, dải còn ở [10, 20]
  await act(async () => {
    keoTha(win, khoi2()!, 300, 300 + NHICH_PX, 15, 300);
  });
  const doiThuc = dai2().startTime - 10;
  const ctNhichSau = await ngheTai2(15 + doiThuc);
  check(`§5f sau cú nhích ${doiThuc.toFixed(3)} s, GIỮA DẢI vẫn là cùng một giây trong file`,
    Math.abs(ctNhichSau - ctNhichTruoc) <= HIEU_SEC,
    `nghe ${ctNhichTruoc.toFixed(3)}s trước, ${ctNhichSau.toFixed(3)}s sau (lệch`
    + ` ${(ctNhichSau - ctNhichTruoc).toFixed(3)}s)`);

  /* ═══ §6 · LINKAGE KÉO THEO DẢI NGƯỜI DỰNG VỪA ĐẶT TAY — nghi phạm ② ════════════════════════
   *
   * `relayout()` (useStore.ts) dời MỌI add-in mà một clip là chủ DUY NHẤT, theo đúng quãng clip
   * ấy vừa đi — kể cả dải tiếng người dựng vừa mang sang chỗ khác. Dải tách ra luôn là add-in
   * chủ-duy-nhất (`tachAmThanh` gắn `musicIds`), nên nó nằm trọn trong tầm của luật ấy.
   *
   * MẶC ĐỊNH `trackLinkage: false` (khởi tạo store, useStore.ts), nên đường mà Boss thật sự chạy là §6a —
   * và §6a KHÔNG có gate nào canh trước hôm nay. §6b là ĐỐI CHỨNG DƯƠNG: nó chứng minh máy đo
   * bắt được cú dời (không có nó, §6a có thể xanh vì `moveSegment` không làm gì cả), và nó GHI
   * LẠI NGUYÊN TRẠNG hành vi khi Boss bật LINKAGE — xem `conLai` của báo cáo. Mũi này KHÔNG đổi
   * hành vi ấy: đổi nó là đổi cách dựng phim, phải để Boss chốt. */
  console.log('\n─── §6 · LINKAGE có kéo theo dải người dựng vừa đặt tay không');
  const DAT_TAY = 300; // dải mang sang một chỗ CHẲNG DÍNH gì tới clip chủ nữa
  const dungClip = async (linkage: boolean, den: number): Promise<{ clip: number; dai: number }> => {
    await act(async () => {
      useStore.setState({ trackLinkage: linkage, mainTrackMagnet: false } as never);
      useStore.getState().updateMusicTrack(bed2.id, { startTime: DAT_TAY });
    });
    await ngu(30);
    await act(async () => {
      useStore.getState().moveSegment('c2', den);
    });
    return {
      clip: useStore.getState().segments.find((s) => s.id === 'c2')!.timelineStart,
      dai: dai2().startTime,
    };
  };
  const tat = await dungClip(false, 40);
  check('§6a LINKAGE TẮT (mặc định) — dời clip chủ 30 s thì dải đặt tay ĐỨNG YÊN',
    Math.abs(tat.dai - DAT_TAY) <= HINH_HOC_SEC && Math.abs(tat.clip - 40) <= HINH_HOC_SEC,
    `clip về ${tat.clip.toFixed(3)}s · dải ${DAT_TAY} → ${tat.dai.toFixed(3)}s`);
  await act(async () => {
    useStore.setState({ segments: useStore.getState().segments.map((s) =>
      s.id === 'c2' ? { ...s, timelineStart: 10 } : s) } as never);
  });
  const bat = await dungClip(true, 40);
  check('§6b ĐỐI CHỨNG DƯƠNG — LINKAGE BẬT thì dải CÓ đi theo clip (máy đo bắt được cú dời)',
    Math.abs(bat.dai - (DAT_TAY + 30)) <= HINH_HOC_SEC,
    `clip về ${bat.clip.toFixed(3)}s mà dải ${DAT_TAY} → ${bat.dai.toFixed(3)}s — MÁY ĐO HỎNG hoặc`
    + ' luật đã đổi: §6a không còn giá trị làm chứng');
  await act(async () => {
    useStore.setState({ trackLinkage: false, mainTrackMagnet: true } as never);
  });

  /* ═══ §7 · DẢI TÁCH TỪ CLIP ĐỔI TỐC ĐỘ (Boss chọn «dải tiếng mang tốc độ») ═════════════════
     Clip c3 2× nguồn [100,140) ở thước [200,220). Tách tiếng ⇒ dải MANG tốc độ. Hai câu hỏi mà
     chỉ component thật trả lời được:
       · TAI: thẻ <audio> đỗ ở ĐÚNG giây file — dời đầu đọc 4 s thước thì thẻ phải dời 8 s file (đo
         bằng HIỆU hai lần đỗ nên `lead` triệt tiêu, cùng lẽ §2a), và thẻ chạy `playbackRate` 2;
       · TAY: tỉa mép trái 10 s thước bằng pointer thật ⇒ điểm vào trong file dời 20 s.
     Mã cũ: dải dài 20 s nguồn chiếm 40 s thước, thẻ dời 4 s, playbackRate 1, tỉa dời điểm vào 10 s. */
  console.log('\n─── §7 · dải tách từ clip 2× — tai đọc file × rate, tay tỉa × rate');
  await act(async () => {
    useStore.setState({ trackLinkage: false, mainTrackMagnet: false } as never);
    useStore.setState({
      segments: [
        ...useStore.getState().segments,
        clipMau({ id: 'c3', startTime: 100, endTime: 140, timelineStart: 200, tag: 'C3', tocDo: { rate: 2, giuCaoDo: true } }),
      ] as never,
    });
  });
  await act(async () => {
    useStore.getState().tachAmThanh('c3');
  });
  const bed3 = useStore.getState().musicTracks.find((m) => m.title.startsWith('C3'))!;
  const dai3 = () => useStore.getState().musicTracks.find((m) => m.id === bed3?.id)!;
  check('§7a dải của C3 (2× nguồn 40 s) dài 20 s trên thước và MANG tốc độ 2×',
    Boolean(bed3) && Math.abs(dai3().duration - 20) <= HINH_HOC_SEC && dai3().tocDo?.rate === 2,
    `duration=${bed3?.duration} tocDo=${JSON.stringify(bed3?.tocDo)}`);
  /* Thẻ <audio> của dải theo THỨ TỰ `musicTracks` (các dải tách cùng nguồn chung một `src`). */
  const theTieng3 = () => {
    const coUrl = useStore.getState().musicTracks.filter((m) => Boolean(m.audioUrl));
    const i = coUrl.findIndex((m) => m.id === bed3?.id);
    return host.querySelectorAll('audio')[i] as unknown as { currentTime: number; playbackRate: number; preservesPitch?: boolean } | undefined;
  };
  if (bed3 && theTieng3()) {
    await act(async () => { useStore.getState().setCurrentTime(202); });
    await ngu(400);
    const ct1 = theTieng3()!.currentTime;
    await act(async () => { useStore.getState().setCurrentTime(206); });
    await ngu(400);
    const ct2 = theTieng3()!.currentTime;
    check('§7b dời đầu đọc 4 s thước ⇒ thẻ <audio> đỗ dời 8 s trong file (bản cũ 4 s)',
      Math.abs(ct2 - ct1 - 8) <= HINH_HOC_SEC, `dời ${(ct2 - ct1).toFixed(3)} s file · ct ${ct1.toFixed(3)} → ${ct2.toFixed(3)}`);
    check('§7c đỗ đúng chỗ: đầu đọc 206 ⇒ giây file ≈ 100 + 6 × 2 = 112 (trong tầm `lead` ≤ 0,5 s × rate)',
      ct2 >= 112 - HINH_HOC_SEC && ct2 <= 112 + 1 + HINH_HOC_SEC, `ct=${ct2.toFixed(3)}`);
    check('§7d thẻ <audio> của dải chạy `playbackRate` 2 và giữ cao độ (bản cũ 1)',
      theTieng3()!.playbackRate === 2 && theTieng3()!.preservesPitch !== false,
      `playbackRate=${theTieng3()!.playbackRate} preservesPitch=${theTieng3()!.preservesPitch}`);
    const nhacKhac = host.querySelectorAll('audio')[0] as unknown as { playbackRate: number };
    check('§7e ĐỐI CHỨNG — thẻ của bed NHẠC thường vẫn `playbackRate` 1', nhacKhac.playbackRate === 1, `playbackRate=${nhacKhac.playbackRate}`);

    await act(async () => { useStore.getState().setCurrentTime(100); });
    const khoi3 = host.querySelector(`[data-music-id="${bed3.id}"]`) as HTMLElement;
    /* CỘT TỈA TRÁI, không phải `.cursor-ew-resize` đầu tiên: tay nắm fade-vào (`TayNamFade`, z-40) đứng
       TRƯỚC nó trong DOM và mang cùng lớp con trỏ — bản đầu của phép này kéo nhầm tay nắm fade. */
    const tayTrai3 = (khoi3 ? Array.from(khoi3.querySelectorAll<HTMLElement>('.cursor-ew-resize')) : [])
      .find((el) => el.classList.contains('w-2') && el.classList.contains('left-0')) ?? null;
    const truoc3 = { ...dai3() };
    if (tayTrai3) {
      await act(async () => {
        keoTha(win, tayTrai3, 400, 400 + 10 * pps, 15, 300);
      });
    }
    const sau3 = dai3();
    check('§7f tỉa mép trái 10 s thước (pointer thật) ⇒ điểm vào trong file dời 20 s, dải còn 10 s thước (bản cũ dời 10 s)',
      Boolean(tayTrai3) && Math.abs(sau3.startTime - truoc3.startTime - 10) <= 0.05
        && Math.abs((sau3.sourceOffsetSec ?? 0) - (truoc3.sourceOffsetSec ?? 0) - 20) <= 0.1
        && Math.abs(sau3.duration - 10) <= 0.05,
      `startTime ${truoc3.startTime}→${sau3.startTime.toFixed(3)} · offset ${truoc3.sourceOffsetSec}→${(sau3.sourceOffsetSec ?? 0).toFixed(3)} · duration ${sau3.duration.toFixed(3)}`);
  }

  await act(async () => {
    useStore.getState().setIsPlaying(false);
  });
  root.unmount();
  host.remove();

  console.log('');
  if (failures.length) {
    console.log(`✗ check:cut:keotieng — ${passed} ✓ · ${failures.length} ✗`);
    for (const f of failures) console.log(`    · ${f}`);
    process.exit(1);
  }
  console.log(`✓ check:cut:keotieng — ${passed} phép, 0 ✗`);
  process.exit(0);
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
